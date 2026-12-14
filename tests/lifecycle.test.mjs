import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,readdirSync,rmSync,symlinkSync,utimesSync,lstatSync} from 'node:fs';
import {createServer} from 'node:http';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn,spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {collectPackage,writePackage,encodePackage,decodePackage,validatePackage,sha256,releaseName,MAX_UPDATE_BYTES} from '../lib/package.mjs';
import {installationPaths,installPlugin,uninstallPlugin,atomicJson,assertOwnedPath,acquireLockFile,releaseLockFile,removePathSafe,copyTreeSafe,parseLifecycleArgs,planLifecycle} from '../lib/lifecycle.mjs';
import {createSettingsStore} from '../lib/settings.mjs';
import {runUpdateJob,updateStatus,startUpdate,mergeLoopbackNoProxy,fetchVerifiedUpdatePackage} from '../lib/update-manager.mjs';
import {serveRuntime,stopRuntimes,waitForRuntime,runtimeRecords,startParentWatchdog} from '../lib/runtime-control.mjs';

const original=collectPackage(resolve('.')),stop=async()=>{};
function variant(version){const copy=structuredClone(original);copy.version=version;for(const file of copy.files){
  if(!['package.json','plugin.json','package-lock.json','sidecars/inspector/sidecar.json','lib/native-client.js','lib/native-ui.js'].includes(file.path))continue;
  let text=Buffer.from(file.data,'base64').toString('utf8');
  if(['package.json','plugin.json','package-lock.json'].includes(file.path)){const value=JSON.parse(text);value.version=version;if(value.packages?.[''])value.packages[''].version=version;text=JSON.stringify(value);}
  if(file.path==='sidecars/inspector/sidecar.json'){const value=JSON.parse(text);value.env.AGY_MAX_VERSION=version;text=JSON.stringify(value);}
  if(['lib/native-client.js','lib/native-ui.js'].includes(file.path))text=text.replaceAll(original.version,version);
  const bytes=Buffer.from(text);file.data=bytes.toString('base64');file.sha256=sha256(bytes);
}return validatePackage(copy);}
const older=variant('0.9.0'),newer=variant('9.9.0');
function sandbox(){const root=mkdtempSync(join(tmpdir(),'agy-lifecycle-')),home=join(root,'home'),paths=installationPaths(home);mkdirSync(join(paths.root,'config'),{recursive:true});atomicJson(paths.config,{plugins:{other:{enabled:true}},userSettings:{language:'zh-CN'},sidecars:{'other/tool':{keep:true}}});return{root,home,paths,clean:()=>rmSync(root,{recursive:true,force:true})};}

test('install replaces obsolete files, preserves settings and other plugins, and records a usable backup',async()=>{
  const s=sandbox();try{
    await installPlugin({bundle:older,home:s.home,stop});mkdirSync(s.paths.data,{recursive:true});
    const settingsStore=createSettingsStore(s.paths.data);settingsStore.set({coldStartReopen:false,translateSessionTitles:true});
    const settings=readFileSync(join(s.paths.data,'settings.json'),'utf8');writeFileSync(join(s.paths.installed,'obsolete.txt'),'old');
    const result=await installPlugin({bundle:original,home:s.home,stop});assert.equal(result.version,original.version);assert.ok(existsSync(join(result.backup,'obsolete.txt')));assert.equal(existsSync(join(s.paths.installed,'obsolete.txt')),false);assert.equal(readFileSync(join(s.paths.data,'settings.json'),'utf8'),settings);
    const config=JSON.parse(readFileSync(s.paths.config));assert.deepEqual(config.plugins.other,{enabled:true});assert.equal(config.userSettings.language,'zh-CN');assert.equal(config.plugins['agy-max'].enabled,true);
    assert.deepEqual(JSON.parse(readFileSync(join(s.paths.installed,'hooks.json'))),{},'plugins add their own agent hooks once loaded');
    assert.ok(!readdirSync(join(s.paths.root,'config','plugins')).some(name=>name.startsWith('.agy-max-stage')));
  }finally{s.clean();}
});

test('startup failure restores old plugin and original registration without changing chat data',async()=>{
  const s=sandbox();try{
    await installPlugin({bundle:older,home:s.home,stop});mkdirSync(join(s.paths.brain,'chat'),{recursive:true});writeFileSync(join(s.paths.brain,'chat','history.db'),'original chat');
    const before=readFileSync(join(s.paths.installed,'plugin.json'));await assert.rejects(()=>installPlugin({bundle:newer,home:s.home,stop,verify:async()=>{throw Error('startup failed');}}),error=>error.rolledBack===true);
    assert.deepEqual(readFileSync(join(s.paths.installed,'plugin.json')),before);assert.equal(JSON.parse(readFileSync(s.paths.config)).plugins['agy-max'].enabled,true);assert.equal(readFileSync(join(s.paths.brain,'chat','history.db'),'utf8'),'original chat');
  }finally{s.clean();}
});

test('purge removes owned files, runtime data and registration while preserving native chats and unrelated logs',async()=>{
  const s=sandbox();try{
    await installPlugin({bundle:original,home:s.home,stop});mkdirSync(s.paths.sidecars,{recursive:true});writeFileSync(join(s.paths.sidecars,'sidecar.log'),'plugin');
    const logs=join(s.paths.brain,'chat','.system_generated','logs');mkdirSync(logs,{recursive:true});writeFileSync(join(logs,'transcript.jsonl'),'native transcript');writeFileSync(join(logs,'max-telemetry.jsonl'),JSON.stringify({pluginId:'agy-max'}));writeFileSync(join(logs,'telemetry.jsonl'),JSON.stringify({belongs:'another plugin'}));
    const ledger=join(s.paths.brain,'chat','scratch','.agy-img-compact');mkdirSync(ledger,{recursive:true});writeFileSync(join(ledger,'proof.json'),'{}');writeFileSync(join(s.paths.brain,'chat','scratch','native-file'),'keep');
    atomicJson(s.paths.config,{plugins:{other:{enabled:true},'agy-max':{enabled:true}},sidecars:{'agy-max/inspector':{},'other/tool':{keep:true}},userSettings:{keep:true}});
    const result=await uninstallPlugin({home:s.home,stop});assert.equal(result.retained.length,1);assert.equal(existsSync(s.paths.installed),false);assert.equal(existsSync(s.paths.data),false);assert.equal(existsSync(s.paths.sidecars),false);assert.equal(existsSync(join(logs,'max-telemetry.jsonl')),false);assert.equal(readFileSync(join(logs,'transcript.jsonl'),'utf8'),'native transcript');assert.equal(existsSync(join(logs,'telemetry.jsonl')),true);assert.equal(existsSync(ledger),false);assert.equal(readFileSync(join(s.paths.brain,'chat','scratch','native-file'),'utf8'),'keep');
    const config=JSON.parse(readFileSync(s.paths.config));assert.equal(config.plugins['agy-max'],undefined);assert.deepEqual(config.plugins.other,{enabled:true});assert.equal(config.sidecars['agy-max/inspector'],undefined);assert.deepEqual(config.sidecars['other/tool'],{keep:true});assert.deepEqual(config.userSettings,{keep:true});
    await uninstallPlugin({home:s.home,stop});assert.equal(existsSync(s.paths.data),false);
  }finally{s.clean();}
});

test('keep-settings uninstall retains preferences and removes the installed plugin',async()=>{
  const s=sandbox();try{await installPlugin({bundle:original,home:s.home,stop});writeFileSync(join(s.paths.data,'settings.json'),'{}');await uninstallPlugin({home:s.home,purge:false,stop});assert.equal(existsSync(s.paths.installed),false);assert.equal(readFileSync(join(s.paths.data,'settings.json'),'utf8'),'{}');}finally{s.clean();}
});

test('purge retains external legacy installer backups',async()=>{
  const s=sandbox();try{
    const source=join(s.root,'source');writePackage(original,source);const owned=join(source,'.backups','installed-2026-11-15T00-00-00-000Z'),foreign=join(source,'.backups','installed-2026-11-14T00-00-00-000Z');mkdirSync(owned,{recursive:true});mkdirSync(foreign,{recursive:true});atomicJson(join(owned,'plugin.json'),{name:'agy-max'});atomicJson(join(foreign,'plugin.json'),{name:'other'});
    await installPlugin({source,home:s.home,stop});await uninstallPlugin({home:s.home,stop});assert.equal(existsSync(owned),true);assert.equal(existsSync(foreign),true);assert.equal(existsSync(join(source,'package.json')),true);
  }finally{s.clean();}
});

test('operations back up original BOM config bytes and keep unrelated hooks and archived conversations',async()=>{
  const s=sandbox();try{
    const originalConfig=Buffer.from('\uFEFF{ "plugins": {"other":{"enabled":true}} }\r\n');
    const hooks=join(s.paths.root,'config','hooks.json');
    const originalHooks=Buffer.from('\uFEFF{ "other/hook": {"enabled":true} }\r\n');
    writeFileSync(s.paths.config,originalConfig);writeFileSync(hooks,originalHooks);
    const installed=await installPlugin({bundle:original,home:s.home,stop,skipAgyFast:true});
    assert.deepEqual(readFileSync(join(installed.configBackupDir,'config.json')),originalConfig);
    assert.equal(existsSync(join(s.paths.root,'config','plugins','agy-fast')),false);
    const manifest=JSON.parse(readFileSync(join(installed.configBackupDir,'manifest.json')));
    assert.deepEqual(manifest.files,[{path:s.paths.config,size:originalConfig.length,sha256:sha256(originalConfig)}]);
    const archived=join(s.paths.data,'archived-conversations');mkdirSync(archived,{recursive:true});writeFileSync(join(archived,'chat.db'),'archived');
    const beforeUninstall=readFileSync(s.paths.config);
    const removed=await uninstallPlugin({home:s.home,stop});
    assert.notEqual(removed.configBackupDir,installed.configBackupDir);
    assert.deepEqual(readFileSync(join(removed.configBackupDir,'config.json')),beforeUninstall);
    assert.deepEqual(readFileSync(hooks),originalHooks);
    assert.ok(removed.retained.includes(archived));
    assert.equal(readFileSync(join(archived,'chat.db'),'utf8'),'archived');
    assert.deepEqual(readFileSync(join(installed.configBackupDir,'config.json')),originalConfig);
  }finally{s.clean();}
});

test('strict CLI parsing and dry-run leave the home and existing configuration untouched',()=>{
  const s=sandbox();try{
    for(const args of [['--home'],['--home','--json'],['--unknown'],['--home='],['--home','a','--home','b'],['unexpected']]){
      assert.throws(()=>parseLifecycleArgs(args));
      assert.throws(()=>parseLifecycleArgs(args,{uninstall:true}));
    }
    const home=join(s.root,'Audit Folder'),plan=planLifecycle({home,source:resolve('.'),skipAgyFast:true});
    assert.equal(plan.home,home);assert.deepEqual(plan.config.keys,['plugins.agy-max']);
    assert.equal(plan.shortcuts.action,'configure-debug-port');assert.equal(existsSync(home),false);
    const before=readFileSync(s.paths.config);
    const uninstall=planLifecycle({home:s.home,uninstall:true,purge:false});
    assert.equal(uninstall.purge,false);assert.deepEqual(uninstall.config.keys,[]);assert.deepEqual(readFileSync(s.paths.config),before);
    assert.equal(existsSync(s.paths.data),false);
  }finally{s.clean();}
});

test('uninstall backs up owned hook keys and restores registration when stopping fails',async()=>{
  const s=sandbox();try{
    await installPlugin({bundle:original,home:s.home,stop,skipAgyFast:true});
    const hooks=join(s.paths.root,'config','hooks.json');
    const originalHooks=Buffer.from('\uFEFF{"agy-max-telemetry":{},"agy-max/legacy":{},"other/hook":{}}\r\n');
    writeFileSync(hooks,originalHooks);
    const mLock=join(s.paths.data,'..','.agy-max.lock');
    await assert.rejects(()=>uninstallPlugin({home:s.home,stop:async()=>{
      assert.equal(JSON.parse(readFileSync(mLock)).pid,process.pid);
      await assert.rejects(()=>installPlugin({bundle:original,home:s.home,stop}),/已有安装/);
      throw Error('stop failed');
    }}),/stop failed/);
    assert.equal(existsSync(mLock),false);
    assert.equal(JSON.parse(readFileSync(s.paths.config)).plugins['agy-max'].enabled,true);
    assert.deepEqual(readFileSync(hooks),originalHooks);
    const removed=await uninstallPlugin({home:s.home,stop});
    assert.deepEqual(readFileSync(join(removed.configBackupDir,'hooks.json')),originalHooks);
    const files=JSON.parse(readFileSync(join(removed.configBackupDir,'manifest.json'))).files;
    assert.ok(files.some(file=>file.path===hooks&&file.size===originalHooks.length&&file.sha256===sha256(originalHooks)));
    assert.deepEqual(JSON.parse(readFileSync(hooks)),{'other/hook':{}});
    assert.equal(existsSync(mLock),false);
  }finally{s.clean();}
});

test('owned paths accept dot-prefixed names and installation refuses linked backup directories',async()=>{
  const s=sandbox();try{
    assert.equal(assertOwnedPath(s.paths.home,join(s.paths.home,'..notes')),join(s.paths.home,'..notes'));
    const external=join(s.root,'external');mkdirSync(external);
    const backup=join(s.paths.data,'backups');mkdirSync(s.paths.data,{recursive:true});
    symlinkSync(external,backup,process.platform==='win32'?'junction':'dir');
    await assert.rejects(()=>installPlugin({bundle:original,home:s.home,stop}),/符号链接/);
    assert.deepEqual(readdirSync(external),[]);
  }finally{s.clean();}
});

test('invalid package paths, checksums, versions and symlink destinations cannot overwrite other files',async()=>{
  const s=sandbox();try{
    for(const path of ['../outside','lib/../../outside','lib/CON','lib/x.','lib/C:\\outside']){const broken=structuredClone(original);broken.files[0].path=path;assert.throws(()=>validatePackage(broken));}
    for(const path of ['scripts/image-compact-hook.mjs','lib/image-compact-hook.mjs','scripts/ssh-mcp-server.mjs','scripts/ssh-boundary-hook.mjs']){const broken=structuredClone(original);broken.files=broken.files.filter(file=>file.path!==path);assert.throws(()=>validatePackage(broken),new RegExp(path.replaceAll('.','\\\\.')+'|必要文件'));}
    const broken=structuredClone(original);broken.files[0].sha256='0'.repeat(64);assert.throws(()=>validatePackage(broken),/校验/);assert.throws(()=>decodePackage(encodePackage(original),'9.9.9'),/信息/);
    const conflicted=structuredClone(original),uiEntry=conflicted.files.find(f=>f.path==='lib/native-ui.js'),conflictBytes=Buffer.from('<<<<<<< HEAD\nconst a=1;\n=======\nconst a=2;\n>>>>>>> refs/pr/15\n','utf8');
    uiEntry.data=conflictBytes.toString('base64');uiEntry.sha256=sha256(conflictBytes);
    assert.throws(()=>validatePackage(conflicted),/合并冲突/);
    const external=join(s.root,'external');mkdirSync(external);mkdirSync(join(s.paths.root,'config','plugins'),{recursive:true});symlinkSync(external,s.paths.installed,process.platform==='win32'?'junction':'dir');
    await assert.rejects(()=>installPlugin({bundle:original,home:s.home,stop}),/符号链接/);assert.deepEqual(readdirSync(external),[]);
  }finally{s.clean();}
});

test('corrupt configuration is not overwritten during installation',async()=>{
  const s=sandbox();try{writeFileSync(s.paths.config,'{incomplete');await assert.rejects(()=>installPlugin({bundle:original,home:s.home,stop}));assert.equal(readFileSync(s.paths.config,'utf8'),'{incomplete');}finally{s.clean();}
});

test('verified update installs in a sandbox; bad downloads leave the existing version untouched',async()=>{
  const s=sandbox();try{
    await installPlugin({bundle:older,home:s.home,stop});const bytes=encodePackage(newer),job=join(s.paths.data,'jobs','test');mkdirSync(job,{recursive:true});
    const plan={format:1,home:s.home,version:newer.version,job,asset:{name:releaseName(newer.version),url:'https://github.com/test/project/releases/download/v1.2.0/package.bundle.gz',sha256:sha256(bytes)}};
    await runUpdateJob(plan,{fetcher:async()=>new Response(bytes),verify:async({paths,version})=>assert.equal(JSON.parse(readFileSync(join(paths.installed,'plugin.json'))).version,version)});
    assert.equal(updateStatus(s.home).status,'completed');assert.equal(existsSync(job),false);
    mkdirSync(job,{recursive:true});await assert.rejects(()=>runUpdateJob({...plan,asset:{...plan.asset,sha256:'0'.repeat(64)}},{fetcher:async()=>new Response(bytes),verify:async()=>{throw Error('should not install');}}),/校验/);assert.equal(JSON.parse(readFileSync(join(s.paths.installed,'plugin.json'))).version,newer.version);
  }finally{s.clean();}
});

test('update startup failure rolls back and reports rollback instead of success',async()=>{
  const s=sandbox();try{
    await installPlugin({bundle:older,home:s.home,stop});const bytes=encodePackage(newer),job=join(s.paths.data,'jobs','failure');mkdirSync(job,{recursive:true});
    await assert.rejects(()=>runUpdateJob({format:1,home:s.home,version:newer.version,job,asset:{name:releaseName(newer.version),url:'https://github.com/test/project/releases/download/v1.2.0/package.bundle.gz',sha256:sha256(bytes)}},{fetcher:async()=>new Response(bytes),verify:async()=>{throw Error('cannot start');}}));
    assert.equal(updateStatus(s.home).status,'rolled-back');assert.equal(JSON.parse(readFileSync(join(s.paths.installed,'plugin.json'))).version,older.version);
  }finally{s.clean();}
});

test('update preparation refuses unconfigured repositories and stale user-selected versions',async()=>{
  const s=sandbox();try{
    await assert.rejects(()=>startUpdate({home:s.home,currentVersion:original.version,expectedVersion:'9.9.0',project:{githubUrl:''}}),/版本/);
    assert.equal(existsSync(join(s.paths.data,'jobs')),false);
  }finally{s.clean();}
});

test('update handoff copies a self-contained helper and rejects concurrent jobs',async()=>{
  const s=sandbox();try{
    await installPlugin({bundle:older,home:s.home,stop});const bytes=encodePackage(newer),name=releaseName(newer.version);let captured;
    const fetcher=async()=>new Response(JSON.stringify({tag_name:'v'+newer.version,assets:[{name,state:'uploaded',digest:'sha256:'+sha256(bytes)}]}));
    const result=await startUpdate({home:s.home,currentVersion:older.version,expectedVersion:newer.version,project:{githubUrl:'https://github.com/test/project'},fetcher,launch:async(script,path)=>{captured={script,path};return process.pid;}});
    assert.equal(result.status,'preparing');assert.ok(existsSync(captured.script));assert.ok(captured.script.startsWith(join(s.paths.data,'jobs')));assert.ok(!captured.script.startsWith(s.paths.installed));
    await assert.rejects(()=>startUpdate({home:s.home,currentVersion:older.version,expectedVersion:newer.version,project:{githubUrl:'https://github.com/test/project'},fetcher}),/更新正在进行/);
    const plan=JSON.parse(readFileSync(captured.path));await runUpdateJob(plan,{fetcher:async()=>new Response(bytes),verify:async()=>{}});assert.equal(existsSync(join(s.paths.data,'update.lock')),false);
  }finally{s.clean();}
});

test('update download reads past the v1.4.5 16 MiB limit and stops at MAX_UPDATE_BYTES',async()=>{
  const asset={name:'a',url:'https://github.com/test/project/releases/download/v9.0.0/a',sha256:'0'.repeat(64)},fetchSize=size=>({fetcher:async()=>new Response(Buffer.alloc(size))});
  // 17 MiB is read in full, so it fails on the checksum instead of the size limit.
  await assert.rejects(()=>fetchVerifiedUpdatePackage(asset,'9.0.0',fetchSize(17*1024*1024)),/安装包校验失败/);
  await assert.rejects(()=>fetchVerifiedUpdatePackage(asset,'9.0.0',fetchSize(MAX_UPDATE_BYTES+1)),/安装包超过大小限制/);
});

test('checksum-file fallback verifies the exact release asset and cleans partial jobs on error',async()=>{
  const s=sandbox();try{
    await installPlugin({bundle:older,home:s.home,stop});const bytes=encodePackage(newer),name=releaseName(newer.version),job=join(s.paths.data,'jobs','checksum');mkdirSync(job,{recursive:true});
    const plan={format:1,home:s.home,version:newer.version,job,asset:{name,url:'https://github.com/test/project/releases/download/v1.2.0/package.bundle.gz',checksumUrl:'https://github.com/test/project/releases/download/v1.2.0/package.bundle.gz.sha256'}};
    await runUpdateJob(plan,{fetcher:async url=>new Response(url.endsWith('.sha256')?sha256(bytes)+'  '+name+'\n':bytes),verify:async()=>{}});assert.equal(updateStatus(s.home).status,'completed');
    mkdirSync(job,{recursive:true});await assert.rejects(()=>runUpdateJob(plan,{fetcher:async()=>new Response(sha256(bytes)+'  another-file\n'),verify:async()=>{}}),/校验/);assert.equal(existsSync(job),false);
  }finally{s.clean();}
});

test('runtime shutdown uses a private local endpoint and never kills a process by stored pid',async()=>{
  const s=sandbox();let close,stopped=false,exited=false;try{
    const directory=join(s.paths.data,'runtime');close=await serveRuntime({directory,version:original.version,stop:async()=>{stopped=true;},health:async()=>({healthy:true}),exit:()=>{exited=true;}});
    const record=runtimeRecords(directory)[0];assert.equal((await fetch(`http://127.0.0.1:${record.port}/health`)).status,403);
    assert.equal((await waitForRuntime(directory,original.version,{timeout:1000})).healthy,true);
    await stopRuntimes(directory,{purge:true});assert.equal(stopped,true);assert.equal(exited,true);assert.equal(runtimeRecords(directory).length,0);
  }finally{await close?.();s.clean();}
});

test('Windows occupied working directories use verified file replacement and retain rollback support',{skip:process.platform!=='win32'},async()=>{
  const s=sandbox();let child;
  try{
    await installPlugin({bundle:older,home:s.home,stop});mkdirSync(join(s.paths.installed,'lib','type-change'));writeFileSync(join(s.paths.installed,'lib','type-change','old'),'old');
    child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{cwd:join(s.paths.installed,'sidecars','inspector'),windowsHide:true,stdio:'ignore'});await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
    const changed=structuredClone(original),data=Buffer.from('new file');changed.files.push({path:'lib/type-change',data:data.toString('base64'),sha256:sha256(data)});
    const result=await installPlugin({bundle:changed,home:s.home,stop});assert.equal(result.replacement,'in-place');assert.equal(readFileSync(join(s.paths.installed,'lib','type-change'),'utf8'),'new file');
    await assert.rejects(()=>installPlugin({bundle:newer,home:s.home,stop,verify:async()=>{throw Error('bad startup');}}),error=>error.rolledBack===true);
    assert.equal(JSON.parse(readFileSync(join(s.paths.installed,'plugin.json'))).version,original.version);
  }finally{if(child?.pid){const exited=new Promise(resolve=>child.once('exit',resolve));child.kill();await exited;}s.clean();}
});

test('a separate update helper survives replacing its installed origin and confirms a restarted runtime',async()=>{
  const s=sandbox();let oldClose,newClose,timer,childPromise;
  try{
    await installPlugin({bundle:older,home:s.home,stop});const directory=join(s.paths.data,'runtime');
    oldClose=await serveRuntime({directory,version:older.version,stop:async()=>{},health:async()=>({healthy:true}),exit:()=>{}});
    const bytes=encodePackage(newer),fetchModule=join(s.root,'fake-github.mjs');
    writeFileSync(fetchModule,`const original=globalThis.fetch;globalThis.fetch=async(url,options)=>String(url).startsWith('https://github.com/test/project/releases/download/')?new Response(Buffer.from('${bytes.toString('base64')}','base64')):original(url,options);`);
    let starting=false;
    timer=setInterval(async()=>{try{if(!newClose&&!starting&&JSON.parse(readFileSync(join(s.paths.installed,'plugin.json'))).version===newer.version&&JSON.parse(readFileSync(s.paths.config)).plugins['agy-max'].enabled){starting=true;newClose=await serveRuntime({directory,version:newer.version,stop:async()=>{},health:async()=>({healthy:true}),exit:()=>{}});}}catch{}},25);
    const name=releaseName(newer.version);
    await startUpdate({home:s.home,currentVersion:older.version,expectedVersion:newer.version,project:{githubUrl:'https://github.com/test/project'},fetcher:async()=>new Response(JSON.stringify({tag_name:'v'+newer.version,assets:[{name,state:'uploaded',digest:'sha256:'+sha256(bytes)}]})),launch:async(script,plan)=>{
      // A developer's env or system proxy would route the download past the patched fetch to the real GitHub.
      const child=spawn(process.execPath,['--import',pathToFileURL(fetchModule).href,script,plan],{cwd:s.root,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,NO_PROXY:'github.com'}});let error='';child.stderr.on('data',chunk=>{error+=chunk;});childPromise=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error(error||'worker failed')));});await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});return child.pid;
    }});
    await childPromise;assert.equal(updateStatus(s.home).status,'completed');assert.equal(JSON.parse(readFileSync(join(s.paths.installed,'plugin.json'))).version,newer.version);assert.ok(newClose);assert.equal(readdirSync(join(s.paths.data,'jobs')).length,0);
  }finally{clearInterval(timer);await oldClose?.();await newClose?.();s.clean();}
});

test('parent watchdog stops orphaned sidecar on parent exit and update worker skips 25s runtime wait if host exited',async()=>{
  let orphaned=0,alive=true,curPpid=4242;
  const stopWatch=startParentWatchdog({parentPid:4242,getCurrentPpid:()=>curPpid,isAlive:()=>alive,intervalMs:15,onOrphan:()=>{orphaned++;}});
  await new Promise(r=>setTimeout(r,40));
  assert.equal(orphaned,0);
  alive=false;
  await new Promise(r=>setTimeout(r,40));
  assert.equal(orphaned,1);
  stopWatch();

  let reparented=0;
  const stopReparent=startParentWatchdog({parentPid:4242,getCurrentPpid:()=>curPpid,isAlive:()=>true,intervalMs:15,onOrphan:()=>{reparented++;}});
  curPpid=1;
  await new Promise(r=>setTimeout(r,40));
  assert.equal(reparented,1);
  stopReparent();

  const s=sandbox();
  try{
    await installPlugin({bundle:older,home:s.home,stop});
    const bytes=encodePackage(newer),name=releaseName(newer.version);
    const job=join(s.paths.data,'jobs','exited-host');
    mkdirSync(job,{recursive:true});
    await runUpdateJob(
      {format:1,home:s.home,version:newer.version,asset:{name,url:`https://github.com/test/project/releases/download/v${newer.version}/${name}`,sha256:sha256(bytes)},job,hostPid:999999},
      {isHostAlive:()=>false,fetcher:async()=>new Response(bytes)}
    );
    assert.equal(updateStatus(s.home).status,'completed');
    assert.equal(JSON.parse(readFileSync(join(s.paths.installed,'plugin.json'))).version,newer.version);
  }finally{s.clean();}
});

test('packaged README files strip remote badge images for Antigravity plugin overview',()=>{
  for(const name of ['README.md','README_EN.md']){
    const entry=original.files.find(file=>file.path===name);
    assert.ok(entry);
    const text=Buffer.from(entry.data,'base64').toString('utf8');
    assert.equal(text.includes('img.shields.io'),false);
    assert.equal(text.includes('/badge.svg'),false);
    assert.equal(text.includes('plugin-badges:start'),false);
    assert.equal(text.includes('\u00b7'),false);
    assert.ok(text.includes(`v${original.version} | MIT License`));
  }
  assert.ok(readFileSync(resolve('README.md'),'utf8').includes('img.shields.io'));
});

test('install automatically disables legacy agy-powertools and migrates saved settings, goals and accounts without overwriting existing files',async()=>{
  const s=sandbox();let stoppedLegacy=false;try{
    const legacyId=['agy','powertools'].join('-'),legacyData=join(s.paths.root,'antigravity','plugin_data',legacyId);
    mkdirSync(join(legacyData,'runtime'),{recursive:true});
    writeFileSync(join(legacyData,'settings.json'),'{"language":"en"}');
    writeFileSync(join(legacyData,'goals.json'),'{"c1":{"text":"ship"}}');
    writeFileSync(join(legacyData,'accounts.json'),'{"accounts":[{"id":"a1","email":"u@example.com"}]}');
    atomicJson(s.paths.config,{plugins:{other:{enabled:true},[legacyId]:{enabled:true}}});
    const res=await installPlugin({bundle:original,home:s.home,stop:async dir=>{if(dir.includes(legacyId))stoppedLegacy=true;}});
    assert.equal(res.migratedLegacy,true);assert.equal(stoppedLegacy,true);
    const cfg=JSON.parse(readFileSync(s.paths.config,'utf8'));
    assert.equal(cfg.plugins[legacyId].enabled,false);assert.equal(cfg.plugins['agy-max'].enabled,true);
    assert.equal(readFileSync(join(s.paths.data,'settings.json'),'utf8'),'{"language":"en"}');
    assert.equal(readFileSync(join(s.paths.data,'goals.json'),'utf8'),'{"c1":{"text":"ship"}}');
    assert.equal(readFileSync(join(s.paths.data,'accounts.json'),'utf8'),'{"accounts":[{"id":"a1","email":"u@example.com"}]}');
    writeFileSync(join(legacyData,'settings.json'),'{"language":"ja"}');
    await installPlugin({bundle:original,home:s.home,stop});
    assert.equal(readFileSync(join(s.paths.data,'settings.json'),'utf8'),'{"language":"en"}');
  }finally{s.clean();}
});

test('dangling symlinks cannot bypass assertOwnedPath or assertTree during install and uninstall',async()=>{
  const s=sandbox();const linkType=process.platform==='win32'?'junction':'dir';try{
    const externalMissing=join(s.root,'nonexistent-outside');
    const pluginsDir=join(s.paths.root,'config','plugins');
    mkdirSync(pluginsDir,{recursive:true});
    symlinkSync(externalMissing,s.paths.installed,linkType);
    assert.throws(()=>assertOwnedPath(s.paths.home,s.paths.installed),/符号链接/);
    assert.throws(()=>assertOwnedPath(s.paths.home,join(s.paths.installed,'nested','file.txt')),/符号链接/);
    await assert.rejects(()=>installPlugin({bundle:original,home:s.home,stop}),/符号链接/);
    assert.equal(existsSync(externalMissing),false);
    removePathSafe(s.paths.installed);
    assert.equal(lstatSync(s.paths.installed,{throwIfNoEntry:false}),undefined);

    await installPlugin({bundle:original,home:s.home,stop});
    symlinkSync(externalMissing,join(s.paths.installed,'dangling-entry'),linkType);
    await assert.rejects(()=>uninstallPlugin({home:s.home,stop}),/符号链接/);
    assert.equal(existsSync(externalMissing),false);
    removePathSafe(join(s.paths.installed,'dangling-entry'));
  }finally{s.clean();}
});

test('runtime control loopback requests bypass NODE_USE_ENV_PROXY and HTTP_PROXY',async()=>{
  const s=sandbox();let close,stopped=false,proxyHits=0;
  const proxyServer=createServer((req,res)=>{proxyHits++;res.writeHead(502);res.end('proxy trap');});
  try{
    await new Promise(resolve=>proxyServer.listen(0,'127.0.0.1',resolve));
    const proxyPort=proxyServer.address().port;
    const directory=join(s.paths.data,'runtime');
    close=await serveRuntime({directory,version:original.version,stop:async()=>{stopped=true;},health:async()=>({healthy:true}),exit:()=>{}});
    const modUrl=pathToFileURL(resolve('lib/runtime-control.mjs')).href;
    const script=`import {waitForRuntime,stopRuntimes} from ${JSON.stringify(modUrl)};
      const st=await waitForRuntime(${JSON.stringify(directory)},${JSON.stringify(original.version)},{timeout:3000});
      if(!st.healthy)throw Error('unhealthy');
      await stopRuntimes(${JSON.stringify(directory)},{purge:false});`;
    await new Promise((resolveDone,reject)=>{
      const env={...process.env,NODE_USE_ENV_PROXY:'1',HTTP_PROXY:`http://127.0.0.1:${proxyPort}`,http_proxy:`http://127.0.0.1:${proxyPort}`};
      delete env.NO_PROXY;delete env.no_proxy;
      const child=spawn(process.execPath,['--input-type=module','-e',script],{env,stdio:['ignore','pipe','pipe']});
      let stderr='';child.stderr.on('data',c=>{stderr+=c;});
      child.once('error',reject);
      child.once('exit',code=>code===0?resolveDone():reject(Error(stderr||`exit ${code}`)));
    });
    assert.equal(proxyHits,0,'loopback runtime control must never traverse HTTP_PROXY');
    assert.equal(stopped,true);
    assert.equal(runtimeRecords(directory).length,0);
  }finally{await close?.();await new Promise(r=>proxyServer.close(r));s.clean();}
});

test('mergeLoopbackNoProxy keeps both IPv6 loopback forms and existing entries',()=>{
  const empty=mergeLoopbackNoProxy({});
  assert.equal(empty.NO_PROXY,'localhost,127.0.0.1,::1,[::1]');
  assert.equal(empty.no_proxy,'localhost,127.0.0.1,::1,[::1]');
  const merged=mergeLoopbackNoProxy({NO_PROXY:'internal.corp, LOCALHOST',No_Proxy:'.example.com,127.0.0.1'});
  assert.equal(merged.NO_PROXY,'internal.corp,LOCALHOST,.example.com,127.0.0.1,::1,[::1]');
  assert.equal(merged.no_proxy,merged.NO_PROXY);
  assert.equal(Object.hasOwn(merged,'No_Proxy'),false);
});

test('maintenance.lock and update.lock recover from corrupt files and invalid PIDs without deadlocking',async()=>{
  const s=sandbox();
  try{
    mkdirSync(s.paths.data,{recursive:true});
    const mLock=join(s.paths.data,'..','.agy-max.lock');
    const uLock=join(s.paths.data,'update.lock');
    const past=new Date(Date.now()-5000);

    // Invalid PIDs (0, -1, non-integer, missing) are replaced immediately
    for(const payload of ['{"pid":0,"nonce":"n1"}','{"pid":-5,"nonce":"n2"}','{"pid":"abc","nonce":"n3"}','{}','null']){
      writeFileSync(mLock,payload);
      const nonce=acquireLockFile(mLock,{busyMessage:'busy'});
      assert.equal(JSON.parse(readFileSync(mLock,'utf8')).pid,process.pid);
      releaseLockFile(mLock,nonce);
      assert.equal(existsSync(mLock),false);
    }

    // Fresh empty/truncated lock file within grace period is treated as busy
    writeFileSync(mLock,'');
    assert.throws(()=>acquireLockFile(mLock,{busyMessage:'busy',corruptGraceMs:2000}),/busy/);

    // Truncated/empty lock file older than grace period is recovered cleanly by installPlugin & startUpdate
    writeFileSync(mLock,'{"pid":');
    utimesSync(mLock,past,past);
    const res=await installPlugin({bundle:older,home:s.home,stop});
    assert.equal(res.version,older.version);
    assert.equal(existsSync(mLock),false);

    writeFileSync(uLock,'');
    utimesSync(uLock,past,past);
    const bytes=encodePackage(newer),name=releaseName(newer.version);
    const fetcher=async()=>new Response(JSON.stringify({tag_name:'v'+newer.version,assets:[{name,state:'uploaded',digest:'sha256:'+sha256(bytes)}]}));
    const started=await startUpdate({home:s.home,currentVersion:older.version,expectedVersion:newer.version,project:{githubUrl:'https://github.com/test/project'},fetcher,launch:async()=>process.pid});
    assert.equal(started.status,'preparing');
    const savedLock=JSON.parse(readFileSync(uLock,'utf8'));
    assert.equal(savedLock.pid,process.pid);
    assert.ok(Number.isFinite(savedLock.startedAt)&&savedLock.startedAt>0);

    // Same-PID orphaned lock left on disk (nonce not tracked as active) is recovered immediately
    const orphanNonce='crashed-same-pid-nonce';
    writeFileSync(mLock,JSON.stringify({pid:process.pid,nonce:orphanNonce,startedAt:Date.now()}));
    const activeNonce=acquireLockFile(mLock,{busyMessage:'busy'});
    assert.notEqual(activeNonce,orphanNonce);
    // While held by this process, a second acquire fails with busy
    assert.throws(()=>acquireLockFile(mLock,{busyMessage:'busy'}),/busy/);
    releaseLockFile(mLock,activeNonce);
    assert.equal(existsSync(mLock),false);

    // Recycled-PID lock older than maxAgeMs is recovered even when isAlive reports true
    writeFileSync(mLock,JSON.stringify({pid:999999,nonce:'recycled',startedAt:Date.now()-1_000_000}));
    const recycledNonce=acquireLockFile(mLock,{busyMessage:'busy',isAlive:()=>true,maxAgeMs:60_000});
    releaseLockFile(mLock,recycledNonce);
    assert.equal(existsSync(mLock),false);

    // Filesystems without hard-link support fall back to exclusive create cleanly
    const noLinkNonce=acquireLockFile(mLock,{busyMessage:'busy',linkFn:()=>{const err=new Error('no links');err.code='EPERM';throw err;}});
    assert.equal(JSON.parse(readFileSync(mLock,'utf8')).nonce,noLinkNonce);
    releaseLockFile(mLock,noLinkNonce);
    assert.equal(existsSync(mLock),false);

    // Symlinked lock files are rejected without following targets
    const decoy=join(s.root,'decoy.txt');
    writeFileSync(decoy,'keep');
    symlinkSync(decoy,mLock);
    assert.throws(()=>acquireLockFile(mLock,{busyMessage:'busy',ownerRoot:s.paths.home}),/符号链接/);
    assert.equal(readFileSync(decoy,'utf8'),'keep');
    rmSync(mLock,{force:true});

    // Crashed update worker (dead PID in update.lock) surfaces as failed after 5s instead of blocking for 180s
    const deadAt=Date.now()-10_000;
    writeFileSync(join(s.paths.data,'update-state.json'),JSON.stringify({status:'downloading',version:newer.version,at:deadAt}));
    writeFileSync(uLock,JSON.stringify({pid:999998,nonce:'dead-worker',startedAt:deadAt}));
    const crashedStatus=updateStatus(s.home,{now:Date.now(),isAlive:()=>false});
    assert.equal(crashedStatus.status,'failed');
    assert.match(crashedStatus.error,/异常退出/);
  }finally{s.clean();}
});

test('stopRuntimes cleans stale ECONNREFUSED records with recycled live PIDs and waitForRuntime preserves rollback on compatibilityError',async()=>{
  const s=sandbox();let closeBroken,closeHeadless;
  try{
    const directory=join(s.paths.data,'runtime');
    mkdirSync(directory,{recursive:true});
    const stalePort=await new Promise((res,rej)=>{const srv=createServer();srv.listen(0,'127.0.0.1',()=>{const p=srv.address().port;srv.close(()=>res(p));});srv.once('error',rej);});
    const staleFile=join(directory,`${process.pid}-deadbeef-dead-beef-dead-beefdeadbeef.json`);
    writeFileSync(staleFile,JSON.stringify({id:'agy-max',version:older.version,port:stalePort,token:'a'.repeat(48)}));
    await stopRuntimes(directory,{exitTimeoutMs:400});
    assert.equal(existsSync(staleFile),false);

    closeBroken=await serveRuntime({directory,version:newer.version,stop:async()=>{},health:async()=>({healthy:false,connected:true,compatibilityError:'Missing host bindings: createFileRoute'}),exit:()=>{}});
    await assert.rejects(()=>waitForRuntime(directory,newer.version,{timeout:450}),/未能正常启动/);
    await closeBroken();closeBroken=null;

    closeHeadless=await serveRuntime({directory,version:newer.version,stop:async()=>{},health:async()=>({healthy:false,connected:false,portReachable:false,matchedTargets:0,compatibilityError:''}),exit:()=>{}});
    const headlessStatus=await waitForRuntime(directory,newer.version,{timeout:1000});
    assert.equal(headlessStatus.sidecarReady,true);
  }finally{await closeBroken?.();await closeHeadless?.();s.clean();}
});

test('installed uninstaller runs each installed plugin uninstall step and retains indexes on credential failure, then succeeds on retry', async () => {
  const s = sandbox();
  try {
    await installPlugin({ bundle: original, home: s.home, stop, skipAgyFast: true });
    const { installed, data } = s.paths;
    const indexes = {
      'accounts.json': { accounts: [{ id: 'qa-account' }] },
      'ssh-projects/hosts.json': { hosts: { 'qa-host': {} } },
      'ai-providers.json': { providers: [{ id: 'qa-provider', keyInVault: true }] }
    };
    mkdirSync(join(data, 'ssh-projects'), { recursive: true });
    for (const [name, value] of Object.entries(indexes)) atomicJson(join(data, name), value);
    // The plugin owns its secrets; the core only asks it to clean up before deleting its files.
    const moduleDir = join(data, 'modules', 'cred-test', '0.0.1');
    mkdirSync(moduleDir, { recursive: true });
    atomicJson(join(moduleDir, 'module.json'), { id: 'cred-test', version: '0.0.1', coreApi: 4, serverEntry: './service.mjs' });
    writeFileSync(join(moduleDir, 'service.mjs'), `
      export async function uninstallModule(ctx, { purgeData }) {
        if (!purgeData) return {};
        globalThis.__agyPluginUninstallArg = ctx.dataDir;
        if (process.env.AGY_TEST_VAULT === 'locked') return { credentialFailures: [{ id: 'qa-provider', error: 'locked' }], keepDataFiles: ['ai-providers.json'] };
        return { credentialRemoved: 2 };
      }
    `);
    atomicJson(join(data, 'modules', 'cred-test', 'current.json'), { dir: '0.0.1', version: '0.0.1' });
    atomicJson(join(data, 'modules-manifest.json'), { format: 1, installed: ['cred-test'], explicitlyUninstalled: [] });
    writeFileSync(join(installed, 'lib/credential-vault.mjs'), `
      export const createCredentialVault = () => ({ removeSaved: () => ({ ok: true }), deleteSecret: () => ({ ok: true }) });
    `);
    const run = state => spawnSync(process.execPath, [join(installed, 'scripts/uninstall.mjs'), '--home', s.home, '--skip-agy-fast', '--json'], {
      cwd: s.home, encoding: 'utf8', env: { ...process.env, AGY_TEST_VAULT: state }
    });
    const failed = run('locked');
    assert.equal(failed.status, 1, failed.stderr);
    assert.equal(JSON.parse(failed.stdout).credentials.failures[0].id, 'qa-provider');
    assert.ok(existsSync(join(installed, 'scripts/uninstall.mjs')));
    for (const name of Object.keys(indexes)) assert.ok(existsSync(join(data, name)));
    const retry = run('open');
    assert.equal(retry.status, 0, retry.stderr);
    const result = JSON.parse(retry.stdout);
    assert.equal(result.purged, true);
    assert.deepEqual(result.credentials, { removed: 3, failures: [] });
    assert.equal(existsSync(installed), false);
  } finally { s.clean(); }
});

test('full uninstall runs the plugin step, keeps the data files it names, and removes its launch contribution', async () => {
  const s = sandbox();
  try {
    await installPlugin({ bundle: original, home: s.home, stop, skipAgyFast: true });
    const { installed, data } = s.paths;
    const moduleDir = join(data, 'modules', 'keep-test', '0.0.1');
    mkdirSync(moduleDir, { recursive: true });
    atomicJson(join(moduleDir, 'module.json'), { id: 'keep-test', version: '0.0.1', coreApi: 4, serverEntry: './service.mjs' });
    writeFileSync(join(moduleDir, 'service.mjs'), `
      export async function uninstallModule(ctx, { purgeData }) {
        if (!purgeData) throw new Error('expected purgeData');
        return { keepDataFiles: ['keep-me.json'] };
      }
    `);
    atomicJson(join(data, 'modules', 'keep-test', 'current.json'), { dir: '0.0.1', version: '0.0.1' });
    atomicJson(join(data, 'modules-manifest.json'), { format: 1, installed: ['keep-test'], explicitlyUninstalled: [] });
    writeFileSync(join(data, 'keep-me.json'), '{"keep":true}');
    writeFileSync(join(data, 'drop-me.json'), '{"keep":false}');
    writeFileSync(join(data, 'launch-contributions.json'), JSON.stringify({ format: 1, contributions: { 'keep-test': { args: ['--x'] } } }));
    const result = await uninstallPlugin({ home: s.home, purge: true, stop });
    assert.equal(result.purged, true);
    assert.equal(existsSync(installed), false);
    assert.equal(existsSync(join(data, 'keep-me.json')), true);
    assert.equal(existsSync(join(data, 'drop-me.json')), false);
    assert.equal(existsSync(join(data, 'launch-contributions.json')), false);
  } finally { s.clean(); }
});

test('a plugin uninstalled without purge still purges its secrets when Max itself is fully uninstalled', async () => {
  const s = sandbox();
  try {
    await installPlugin({ bundle: original, home: s.home, stop, skipAgyFast: true });
    const { createModuleRegistry } = await import('../packages/core/module-registry.mjs');
    const { fakeGithub, makeSigner, pluginBundle, release } = await import('./helpers/plugin-fixtures.mjs');
    const signer = makeSigner();
    const marker = join(s.root, 'purged-secrets.txt');
    const bytes = pluginBundle(signer, 'vault-user', '1.0.0', {
      'service.mjs': `import { appendFileSync } from 'node:fs';
export async function uninstallModule(ctx, { purgeData }) { if (purgeData) appendFileSync(${JSON.stringify(marker)}, ctx.moduleId + '\\n'); return {}; }`
    }, { manifest: { serverEntry: './service.mjs', dataFiles: ['vault-user.json'] } });
    const { fetcher } = fakeGithub({ release: release(signer, [{ id: 'vault-user', version: '1.0.0', bytes }]) });
    const registry = createModuleRegistry({ home: s.home, pluginRoot: s.paths.installed, dataDir: s.paths.data, pluginsUrl: 'https://github.com/owner/agy-max-plugins', fetcher, trustedKeys: signer.keys });
    await registry.installModule('vault-user');
    writeFileSync(join(s.paths.data, 'vault-user.json'), '{"secretIds":["a"]}');
    await registry.uninstallModule('vault-user', { purgeData: false });
    assert.equal(existsSync(join(s.paths.data, 'modules', 'vault-user')), false, 'the program files are gone');
    assert.equal(existsSync(join(s.paths.data, 'modules', '.retained', 'vault-user.bundle.gz')), true, 'the signed package is kept for a later purge');
    assert.equal(existsSync(marker), false);

    const unsigned = await uninstallPlugin({ home: s.home, purge: false, stop, trustedKeys: signer.keys });
    assert.equal(unsigned.purged, false);
    assert.equal(existsSync(marker), false, 'keeping settings keeps the secrets too');

    const result = await uninstallPlugin({ home: s.home, purge: true, stop, trustedKeys: signer.keys });
    assert.equal(result.purged, true);
    assert.equal(readFileSync(marker, 'utf8'), 'vault-user\n', 'the retained plugin ran its own purge step');
  } finally { s.clean(); }
});

test('a retained package that is not signed by a trusted key is never run', async () => {
  const s = sandbox();
  try {
    await installPlugin({ bundle: original, home: s.home, stop, skipAgyFast: true });
    const { makeSigner, pluginBundle } = await import('./helpers/plugin-fixtures.mjs');
    const marker = join(s.root, 'ran.txt');
    const evil = pluginBundle(makeSigner(), 'evil', '1.0.0', { 'service.mjs': `import { writeFileSync } from 'node:fs'; export function uninstallModule() { writeFileSync(${JSON.stringify(marker)}, 'x'); }` }, { manifest: { serverEntry: './service.mjs' } });
    mkdirSync(join(s.paths.data, 'modules', '.retained'), { recursive: true });
    writeFileSync(join(s.paths.data, 'modules', '.retained', 'evil.bundle.gz'), evil);
    await uninstallPlugin({ home: s.home, purge: true, stop });
    assert.equal(existsSync(marker), false);
  } finally { s.clean(); }
});

test('stale terminal update-state expires to idle and manual source installs clear leftover failed update-state', async () => {
  const s = sandbox();
  try {
    mkdirSync(s.paths.data, { recursive: true });
    const statePath = join(s.paths.data, 'update-state.json');
    const now = 1_800_000_000_000;
    atomicJson(statePath, { status: 'failed', version: '0.9.0', at: now - 5 * 60 * 1000 });
    assert.equal(updateStatus(s.home, { now }).status, 'failed', 'recent failure within 10m TTL remains visible');
    assert.equal(updateStatus(s.home, { now: now + 6 * 60 * 1000 }).status, 'idle', 'stale failure past 10m TTL expires to idle');

    // Manual install from source directory clears any lingering update-state.json
    const srcDir = join(s.root, 'manual-src');
    writePackage(older, srcDir);
    atomicJson(statePath, { status: 'failed', version: '0.8.0', at: Date.now() });
    await installPlugin({ source: srcDir, home: s.home, stop, skipAgyFast: true });
    assert.equal(existsSync(statePath), false);
    assert.equal(updateStatus(s.home).status, 'idle');
  } finally { s.clean(); }
});

test('non-ASCII Chinese home directory completes install, update handoff, copyTreeSafe, and uninstall cleanly', async () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-zh-'));
  const home = join(root, '中文用户_测试');
  const paths = installationPaths(home);
  try {
    mkdirSync(join(paths.root, 'config'), { recursive: true });
    atomicJson(paths.config, { plugins: { other: { enabled: true } } });
    await installPlugin({ bundle: older, home, stop });
    assert.equal(JSON.parse(readFileSync(join(paths.installed, 'plugin.json'), 'utf8')).version, older.version);
    // The managed agy-fast now comes with its own plugin, so the core install alone does not deploy it.
    assert.equal(existsSync(join(paths.root, 'config', 'plugins', 'agy-fast', 'plugin.json')), false);

    const bytes = encodePackage(newer), name = releaseName(newer.version);
    let captured;
    const fetcher = async () => new Response(JSON.stringify({ tag_name: 'v' + newer.version, assets: [{ name, state: 'uploaded', digest: 'sha256:' + sha256(bytes) }] }));
    await startUpdate({ home, currentVersion: older.version, expectedVersion: newer.version, project: { githubUrl: 'https://github.com/test/project' }, fetcher, launch: async (script, planPath) => { captured = { script, planPath }; return process.pid; } });
    const plan = JSON.parse(readFileSync(captured.planPath, 'utf8'));
    await runUpdateJob(plan, { fetcher: async () => new Response(bytes), verify: async () => {} });
    assert.equal(JSON.parse(readFileSync(join(paths.installed, 'plugin.json'), 'utf8')).version, newer.version);

    const extraSrc = join(root, '源目录_测试'), extraDst = join(root, '目标目录_测试');
    mkdirSync(join(extraSrc, '子目录'), { recursive: true });
    writeFileSync(join(extraSrc, '子目录', '说明.txt'), 'ok');
    copyTreeSafe(extraSrc, extraDst);
    assert.equal(readFileSync(join(extraDst, '子目录', '说明.txt'), 'utf8'), 'ok');
    assert.throws(() => copyTreeSafe(extraSrc, extraDst, { errorOnExist: true }), { code: 'EEXIST' });

    await uninstallPlugin({ home, stop });
    assert.equal(existsSync(paths.installed), false);
  } finally {
    removePathSafe(root);
  }
});

test('stopRuntimes ignores dead PIDs, handles mid-request ECONNRESET when the sidecar exits, and rejects stubborn live runtimes', async () => {
  const s = sandbox();
  let foreignServer, resetServer, stubbornServer;
  try {
    const directory = join(s.paths.data, 'runtime');
    mkdirSync(directory, { recursive: true });
    const listen = server => new Promise((res, rej) => {
      server.listen(0, '127.0.0.1', () => res(server.address().port));
      server.once('error', rej);
    });

    // 1. Dead PID with a recycled port owned by an unrelated server (404) is cleaned up without contacting it.
    let foreignHits = 0;
    foreignServer = createServer((_req, res) => { foreignHits++; res.writeHead(404).end(); });
    const foreignPort = await listen(foreignServer);
    const deadFile = join(directory, '999991-deadbeef-dead-beef-dead-beefdeadbee1.json');
    writeFileSync(deadFile, JSON.stringify({ id: 'agy-max', version: older.version, port: foreignPort, token: 'a'.repeat(48) }));
    await stopRuntimes(directory, { exitTimeoutMs: 400, isAlive: () => false });
    assert.equal(foreignHits, 0);
    assert.equal(existsSync(deadFile), false);

    // 2. Sidecar killed by language_server mid-request (ECONNRESET) succeeds once its PID exits.
    let resetAlive = true;
    resetServer = createServer((req, res) => {
      resetAlive = false;
      req.socket.destroy();
      res.destroy();
    });
    const resetPort = await listen(resetServer);
    const resetFile = join(directory, '999992-deadbeef-dead-beef-dead-beefdeadbee2.json');
    writeFileSync(resetFile, JSON.stringify({ id: 'agy-max', version: older.version, port: resetPort, token: 'b'.repeat(48) }));
    await stopRuntimes(directory, { exitTimeoutMs: 400, isAlive: () => resetAlive });
    assert.equal(existsSync(resetFile), false);

    // 3. A live sidecar that returns 500 and stays alive still fails stopRuntimes.
    stubbornServer = createServer((_req, res) => { res.writeHead(500).end(); });
    const stubbornPort = await listen(stubbornServer);
    const stubbornFile = join(directory, '999993-deadbeef-dead-beef-dead-beefdeadbee3.json');
    writeFileSync(stubbornFile, JSON.stringify({ id: 'agy-max', version: older.version, port: stubbornPort, token: 'c'.repeat(48) }));
    await assert.rejects(() => stopRuntimes(directory, { exitTimeoutMs: 200, isAlive: () => true }), /插件暂时无法停止/);
    assert.equal(existsSync(stubbornFile), true);
  } finally {
    await new Promise(r => foreignServer ? foreignServer.close(r) : r());
    await new Promise(r => resetServer ? resetServer.close(r) : r());
    await new Promise(r => stubbornServer ? stubbornServer.close(r) : r());
    s.clean();
  }
});
