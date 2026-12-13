import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { uninstallPlugin,parseLifecycleArgs,planLifecycle } from '../lib/lifecycle.mjs';
try{
  const originalCwd=process.cwd(),args=parseLifecycleArgs(process.argv.slice(2),{uninstall:true});
  if(args.help)console.log('Usage: uninstall [--home <directory>] [--keep-settings] [--skip-agy-fast] [--dry-run] [--json] [--help]');
  else{
    const options={home:args.home===undefined?undefined:resolve(originalCwd,args.home),purge:!args['keep-settings'],skipAgyFast:args['skip-agy-fast']};
    let result;
    if(args['dry-run'])result=planLifecycle({...options,uninstall:true});
    else{
      process.chdir(tmpdir());
      result=await uninstallPlugin(options);
    }
    if(args.json)console.log(JSON.stringify(result));
    else if(result.dryRun)console.log(JSON.stringify(result,null,2));
    else{
      console.log(result.purged?'已卸载并清理插件数据，原生聊天记录已保留。':'已卸载，个人设置已保留。');
      if(result.retained.length)console.log(`保留了 ${result.retained.length} 项文件或目录。`);
      if(result.credentials?.removed)console.log(`已从系统钥匙串删除 ${result.credentials.removed} 项账号凭据、SSH 密码、Colab 远端登录或 AI 密钥。`);
      const credLabel=k=>k==='account'?'账号凭据':k==='ai-provider'?'AI 供应商密钥':k==='colab-signin'?'Colab 远端登录':'SSH 密码';
      for(const f of result.credentials?.failures||[])console.error(`未能从系统钥匙串删除${credLabel(f.kind)} ${f.id}：${f.error}`);
    }
  }
}catch(error){
  if(process.argv.includes('--json'))console.log(JSON.stringify({removed:false,purged:false,error:error.message,credentials:error.credentials}));
  console.error('卸载失败：'+error.message);
  for(const item of error.credentials?.failures||[])console.error(`${item.kind} ${item.id}：${item.error}`);
  process.exitCode=1;
}
