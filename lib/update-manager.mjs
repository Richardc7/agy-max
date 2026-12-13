import { readFileSync,mkdirSync,copyFileSync,existsSync } from 'node:fs';
import { join,dirname,isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir,tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { checkForUpdates,projectInfo } from './updates.mjs';
import { UPDATE_TIMEOUT_MS,atomicJson,installationPaths,assertOwnedPath,installPlugin,acquireLockFile,releaseLockFile,isOperationLockStale,removePathSafe,copyTreeSafe } from './lifecycle.mjs';
import { decodePackage,MAX_UPDATE_BYTES,sha256 } from './package.mjs';
import { createProxyFetcher } from './proxy.mjs';
import { isProcessAlive, waitForRuntime } from './runtime-control.mjs';

const TERMINAL_UPDATE_STATE_TTL_MS=10*60*1000;
const activeUpdateLocks=new Set();
const inFlightUpdateJobs=new Set();
export function updateStatus(home=homedir(),{now=Date.now(),isAlive=isProcessAlive}={}){
  try{
    const paths=installationPaths(home);
    const value=JSON.parse(readFileSync(join(paths.data,'update-state.json'),'utf8'));
    const age=Number.isFinite(value?.at)?now-value.at:Infinity;
    if(['preparing','downloading','verifying','installing'].includes(value?.status)){
      if(age>UPDATE_TIMEOUT_MS)return age>UPDATE_TIMEOUT_MS+TERMINAL_UPDATE_STATE_TTL_MS?{status:'idle'}:{status:'failed',version:value.version};
      if(age>5000&&isOperationLockStale(join(paths.data,'update.lock'),{activeLocks:activeUpdateLocks,now:()=>now,isAlive,ownerRoot:paths.home})){
        return {status:'failed',version:value.version,error:'更新进程异常退出',at:value.at};
      }
      return value;
    }
    if(['completed','failed','rolled-back'].includes(value?.status)&&age>TERMINAL_UPDATE_STATE_TTL_MS)return{status:'idle'};
    return value&&typeof value.status==='string'?value:{status:'idle'};
  }catch{return{status:'idle'};}
}
export function updateState(home,value){const paths=installationPaths(home);assertOwnedPath(paths.home,paths.data);atomicJson(join(paths.data,'update-state.json'),{...value,at:Date.now()});}
function unlock(home,nonce){const paths=installationPaths(home);releaseLockFile(join(paths.data,'update.lock'),nonce,{activeLocks:activeUpdateLocks,ownerRoot:paths.home});}
function lockUpdate(home){
  const paths=installationPaths(home);assertOwnedPath(paths.home,paths.data);mkdirSync(paths.data,{recursive:true});
  return acquireLockFile(join(paths.data,'update.lock'),{busyMessage:'更新正在进行',activeLocks:activeUpdateLocks,ownerRoot:paths.home});
}
export function mergeLoopbackNoProxy(sourceEnv=process.env){
  const required=['localhost','127.0.0.1','::1','[::1]'];
  const env={...sourceEnv},existing=[];
  for(const [key,val] of Object.entries(env)){
    if(key.toLowerCase()==='no_proxy'){
      if(typeof val==='string'&&val.trim()){
        for(const item of val.split(',')){const trimmed=item.trim();if(trimmed)existing.push(trimmed);}
      }
      delete env[key];
    }
  }
  const seen=new Set(existing.map(v=>v.toLowerCase()));
  for(const host of required){if(!seen.has(host)){existing.push(host);seen.add(host);}}
  const value=existing.join(',');
  env.NO_PROXY=value;env.no_proxy=value;
  return env;
}
function launchWorker(script,plan){
  return new Promise((resolve,reject)=>{
    const env={...mergeLoopbackNoProxy(process.env),ELECTRON_RUN_AS_NODE:'1'};delete env.NODE_OPTIONS;
    const child=spawn(process.execPath,[script,plan],{cwd:tmpdir(),env,windowsHide:true,detached:true,stdio:'ignore'});
    child.once('error',reject);child.once('spawn',()=>{child.unref();resolve(child.pid);});
  });
}
let preparing=false;
export async function startUpdate({currentVersion,expectedVersion,home=homedir(),project=projectInfo(),fetcher,launch=launchWorker,hostPid=process.ppid}={}){
  const effectiveFetcher=fetcher||createProxyFetcher({home});
  const state=updateStatus(home);
  if(preparing||['preparing','downloading','verifying','installing'].includes(state.status)&&Date.now()-state.at<UPDATE_TIMEOUT_MS)throw Error('更新正在进行');
  preparing=true;let job,lockNonce;
  try{
    lockNonce=lockUpdate(home);
    const release=await checkForUpdates({currentVersion,home,project,fetcher:effectiveFetcher});
    if(release.status!=='available'||release.version!==expectedVersion)throw Error('版本信息已变化，请重新检查');
    if(!release.canInstall)throw Error('此版本未提供可校验的安装包');
    const paths=installationPaths(home);job=join(paths.data,'jobs',randomUUID());assertOwnedPath(paths.home,job);mkdirSync(join(job,'bootstrap','scripts'),{recursive:true});mkdirSync(join(job,'bootstrap','lib'),{recursive:true});
    const root=dirname(dirname(fileURLToPath(import.meta.url)));
    for(const file of ['package.json','project.json','scripts/update-worker.mjs']){const dest=join(job,'bootstrap',file);mkdirSync(dirname(dest),{recursive:true});copyFileSync(join(root,file),dest);}
    // The helper must not import anything from the install it replaces, so give it the whole runtime library.
    copyTreeSafe(join(root,'lib'),join(job,'bootstrap','lib'));
    copyTreeSafe(join(root,'packages','core'),join(job,'bootstrap','packages','core'));
    const trackedHostPid=Number.isInteger(hostPid)&&hostPid>1?hostPid:0;
    const plan={format:1,home:paths.home,version:release.version,asset:release.asset,job,lockNonce,...(trackedHostPid?{hostPid:trackedHostPid}:{})};atomicJson(join(job,'plan.json'),plan);
    updateState(home,{status:'preparing',version:release.version});const pid=await launch(join(job,'bootstrap','scripts','update-worker.mjs'),join(job,'plan.json'));
    const lock=join(paths.data,'update.lock');try{if(existsSync(lock)){const current=JSON.parse(readFileSync(lock,'utf8'));if(current.nonce===lockNonce){atomicJson(lock,{...current,pid,nonce:lockNonce});if(pid!==process.pid)activeUpdateLocks.delete(lockNonce);}}}catch{}
    return{status:'preparing',version:release.version};
  }catch(error){unlock(home,lockNonce);if(job){assertOwnedPath(join(installationPaths(home).data,'jobs'),job);removePathSafe(job);updateState(home,{status:'failed'});}throw error;}
  finally{preparing=false;}
}

async function download(url,fetcher,maxSize,timeoutMs=45000){
  const value=new URL(url);if(value.protocol!=='https:'||value.hostname!=='github.com'||value.username||value.password)throw Error('更新下载地址无效');
  const response=await fetcher(url,{signal:AbortSignal.timeout(timeoutMs),redirect:'follow'});if(!response.ok)throw Error('下载安装包失败');
  if(response.url){const final=new URL(response.url);if(final.protocol!=='https:'||final.hostname!=='github.com'&&!final.hostname.endsWith('.githubusercontent.com'))throw Error('更新下载跳转地址无效');}
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>maxSize)throw Error('安装包超过大小限制');chunks.push(Buffer.from(chunk));}
  return Buffer.concat(chunks);
}
export async function runUpdateJob(plan,{fetcher,isHostAlive=isProcessAlive,verify=async({paths,version})=>Number.isInteger(plan?.hostPid)&&plan.hostPid>1&&!isHostAlive(plan.hostPid)?{skipped:'host-exited'}:waitForRuntime(join(paths.data,'runtime'),version)}={}){
  const {home,version,asset,job}=plan||{};
  if(plan?.format!==1||typeof home!=='string'||!isAbsolute(home)||!/^\d+\.\d+\.\d+$/.test(version)||!asset?.name||!job)throw Error('更新任务无效');
  const effectiveFetcher=fetcher||createProxyFetcher({home});
  const paths=installationPaths(home);assertOwnedPath(join(paths.data,'jobs'),job);
  if(plan.lockNonce&&inFlightUpdateJobs.has(plan.lockNonce))throw Error('更新正在进行');
  if(plan.lockNonce)inFlightUpdateJobs.add(plan.lockNonce);
  try{
    updateState(home,{status:'downloading',version});
    const {bundle}=await fetchVerifiedUpdatePackage(asset,version,{fetcher:effectiveFetcher,onVerify:()=>updateState(home,{status:'verifying',version})});
    updateState(home,{status:'installing',version});
    const result=await installPlugin({home,bundle,verify});
    updateState(home,{status:'completed',version});return result;
  }catch(error){updateState(home,{status:error.rolledBack?'rolled-back':'failed',version});throw error;}
  finally{if(plan.lockNonce)inFlightUpdateJobs.delete(plan.lockNonce);unlock(home,plan.lockNonce);assertOwnedPath(join(paths.data,'jobs'),job);if(existsSync(job))removePathSafe(job);}
}

export async function fetchVerifiedUpdatePackage(asset,version,{fetcher=fetch,onVerify=()=>{}}={}){
  let expected=asset.sha256;
  if(!expected&&asset.checksumUrl){const content=(await download(asset.checksumUrl,fetcher,4096)).toString('utf8').trim();const match=content.match(/^([a-f0-9]{64})\s+\*?([^\r\n]+)$/i);if(match?.[2]!==asset.name)throw Error('校验文件无效');expected=match[1].toLowerCase();}
  if(!/^[a-f0-9]{64}$/.test(expected||''))throw Error('安装包缺少校验信息');
  // 150 s stays under the 180 s window after which updateStatus reports a stalled job as failed.
  const bytes=await download(asset.url,fetcher,MAX_UPDATE_BYTES,150000);onVerify();
  if(sha256(bytes)!==expected)throw Error('安装包校验失败');
  return {bytes,bundle:decodePackage(bytes,version)};
}
