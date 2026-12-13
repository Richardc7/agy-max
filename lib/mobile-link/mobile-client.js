(() => {
  function createMobileAdapter(adapter, bindings = globalThis.__agyNativeBindings || {}) {
    if (!adapter || typeof adapter !== 'object') return null;
    const kit = adapter.kit || {};
    const prim = adapter.pluginPrimitives || {};
    const { I, Wb, HU, Shd, tc } = bindings || {};
    const {
      providers,
      service,
      store,
      capabilities,
      executionState,
      workspaceUri,
      movableProjects,
      conversationDirectory,
      subagents,
      isNestedComposer,
      cancelInvocation,
      updateConversationAnnotations,
      liveContextUsage,
      retrieveUserQuotaSummary
    } = adapter;
    const fiber = adapter.fiber || kit.fiber;
    const conversationProjectId = cid => {
      if (typeof adapter.conversationProjectId === 'function') return adapter.conversationProjectId(cid);
      const pid = conversationDirectory?.()?.byId?.[cid]?.projectId;
      return typeof pid === 'string' ? pid : '';
    };
    const btwTreeSnapshot = () => (typeof adapter.btwTreeSnapshot === 'function' ? adapter.btwTreeSnapshot() : null);
    const archiveBtwConversation = async (cid, archived) => (typeof adapter.archiveBtwConversation === 'function'
      ? adapter.archiveBtwConversation(cid, archived)
      : false);
    const deleteConversations = async ids => {
      if (typeof adapter.deleteConversations === 'function') return adapter.deleteConversations(ids);
      const svc = getService();
      if (typeof svc?.deleteCascadeTrajectory !== 'function') {
        return { ok: false, error: '当前 Antigravity 客户端不支持删除会话' };
      }
      for (const id of Array.isArray(ids) ? ids : []) {
        await svc.deleteCascadeTrajectory({ cascadeId: id });
      }
      return { ok: true };
    };
    const cancelEdit = opts => adapter.cancelEdit?.(opts);
    const refreshSidebarList = () => (typeof adapter.refreshSidebarList === 'function'
      ? adapter.refreshSidebarList()
      : kit.refreshSidebarList?.());
    let localDisposed = false;
    const isDisposed = () => localDisposed || adapter.active === false;
    const validCascadeId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id);
    const folderKey = uri => String(uri || '').trim().replace(/[\\/]+$/, '').replace(/^file:\/\/\/[A-Z]:/i, drive => drive.toLowerCase());
    function normalizeProjectTarget(raw) {
      const val = typeof raw === 'string' ? raw.trim() : '';
      return !val || val === 'standalone' || val === 'outside-of-project' ? 'outside-of-project' : val;
    }
    function extractItemsPlainText(items) {
      if (!Array.isArray(items)) return '';
      return items.map(item => item?.chunk?.case === 'text' ? String(item.chunk.value || '') : '').join('').trim();
    }
    const pageSource = () => document.querySelector('[aria-label="Message input"],[data-agy-original-aria-label="Message input"]')
      || document.querySelector('a[href="/customizations"]')
      || document.querySelector('#root')?.firstElementChild
      || [...(document.body?.children || [])].find(el => el.id !== 'root' && !el.hasAttribute?.('data-agy-powertools-root') && !el.hasAttribute?.('data-agy-optics-el'))
      || document.body?.firstElementChild;
    function activeRouteCascadeId() {
      try { return typeof location !== 'undefined' ? location.pathname?.match(/^\/c\/([a-zA-Z0-9_-]+)/)?.[1] || '' : ''; } catch { return ''; }
    }
    function featureRegistry() {
      return providers(pageSource()).find(p => p.value?.getCache instanceof Map && typeof p.value?.get === 'function')?.value || null;
    }
    const getService = () => {
      if (typeof kit.sendService === 'function') {
        try { return kit.sendService() || null; } catch {}
      }
      if (typeof prim.getService === 'function') return prim.getService();
      let svc = null;
      try { svc = service?.(); } catch {}
      return svc || null;
    };
    const getRequestTemplate = cid => {
      if (typeof kit.lastRequestTemplate === 'function') {
        return (cid ? kit.lastRequestTemplate(cid) : null) || kit.latestRequestTemplate?.() || null;
      }
      return typeof prim.getRequestTemplate === 'function' ? prim.getRequestTemplate(cid) : null;
    };
    const resolveBaseCascadeConfig = () => {
      if (typeof kit.resolveBaseCascadeConfig === 'function') return kit.resolveBaseCascadeConfig();
      return typeof prim.resolveBaseCascadeConfig === 'function' ? prim.resolveBaseCascadeConfig() : null;
    };
    const withHookBypass = (cid, fn) => {
      if (typeof kit.withInternalRequest === 'function') return kit.withInternalRequest(cid, fn);
      if (typeof kit.beginInternalRequest === 'function') {
        const release = kit.beginInternalRequest(cid);
        return Promise.resolve().then(fn).finally(() => release());
      }
      return typeof prim.withHookBypass === 'function' ? prim.withHookBypass(cid, fn) : fn();
    };
    const isBtwConversation = cid => {
      if (!cid) return false;
      const sideOps = kit.getSideChatOps?.();
      if (typeof sideOps?.isSideChat === 'function') return Boolean(sideOps.isSideChat(cid));
      if (typeof prim.isBtwConversation === 'function') return Boolean(prim.isBtwConversation(cid));
      return Boolean(btwTreeSnapshot()?.parentByChild?.[cid]);
    };
    const getContextLimit = () => {
      if (typeof prim.getContextLimit === 'function') return prim.getContextLimit();
      const raw = Number(globalThis.__agyPowertools?.settings?.contextLimit || 0);
      return Number.isFinite(raw) && raw > 0 ? raw : 0;
    };
    const installRequestOverrides = (...args) => (typeof kit.installRequestOverrides === 'function'
      ? kit.installRequestOverrides(...args)
      : (typeof adapter.installRequestOverrides === 'function'
        ? adapter.installRequestOverrides(...args)
        : prim.installRequestOverrides?.(...args)));
    const resolveAgentProvider = (...args) => (typeof kit.resolveAgentProvider === 'function'
      ? kit.resolveAgentProvider(...args)
      : prim.resolveAgentProvider?.(...args)) || null;
    let cachedStorageService = null;
    const persistedSidebarValue = key => {
      if (typeof prim.persistedSidebarValue === 'function') return prim.persistedSidebarValue(key);
      try {
        if (!cachedStorageService) {
          cachedStorageService = providers(pageSource())
            .map(p => p.value?.core?.storageService)
            .find(s => typeof s?.get === 'function') || null;
        }
        const raw = cachedStorageService?.get?.(key);
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return undefined;
      }
    };
    const TAIL_CTX_PROVIDER = '__agy_tail_ctx__';
    const buildTailContextChunk = text => {
      if (typeof prim.buildTailContextChunk === 'function') return prim.buildTailContextChunk(text) || null;
      const body = String(text || '').trim();
      if (!body) return null;
      const schemas = bindings?.commonSchemas || globalThis.__agyNativeBindings?.commonSchemas || (typeof I === 'object' ? I : null);
      const dcInit = { providerLabel: TAIL_CTX_PROVIDER, itemValue: body, itemLabel: '', uri: '', description: '' };
      const dc = (schemas?.DynamicContextScopeItemSchema && typeof Wb === 'function') ? Wb(schemas.DynamicContextScopeItemSchema, dcInit) : dcInit;
      const csiInit = { scopeItem: { case: 'dynamicContext', value: dc } };
      const csi = (schemas?.ContextScopeItemSchema && typeof Wb === 'function') ? Wb(schemas.ContextScopeItemSchema, csiInit) : csiInit;
      const itemSchema = (typeof I === 'object' && I?.TextOrScopeItemSchema) || schemas?.TextOrScopeItemSchema || null;
      const chunkInit = { chunk: { case: 'item', value: csi } };
      return (itemSchema && typeof Wb === 'function') ? Wb(itemSchema, chunkInit) : chunkInit;
    };
    const hydrateMedia = async (media, stepHandler) => {
      if (typeof prim.hydrateMedia === 'function') return prim.hydrateMedia(media, stepHandler);
      return (await Promise.all((media || []).map(async item => {
        if (item?.uri && !(item.payload?.case === 'inlineData' && item.payload.value?.length > 0)) {
          const url = stepHandler?.resolveArtifactUrl?.(item.uri);
          if (url && typeof fetch === 'function') {
            try {
              const res = await fetch(url);
              if (res.ok) {
                const bytes = new Uint8Array(await res.arrayBuffer());
                return { ...item, uri: '', payload: { case: 'inlineData', value: bytes } };
              }
            } catch {}
          }
        }
        return item;
      }))).filter(Boolean);
    };
    const queuedCardState = card => {
      if (typeof prim.queuedCardState === 'function') return prim.queuedCardState(card) || null;
      const rows = [...(card?.querySelectorAll?.('[data-queued-msg-id]') || [])];
      const domIds = rows.map(row => row.dataset?.queuedMsgId ?? row.getAttribute?.('data-queued-msg-id') ?? '');
      for (let node = fiber?.(card); node; node = node.return) {
        for (const candidate of [node, node.alternate]) {
          const props = candidate?.memoizedProps;
          if (props && Array.isArray(props.pendingUserInputs) && typeof props.cascadeId === 'string') {
            const ids = props.pendingUserInputs.map(entry => entry?.msgId);
            if (ids.length === domIds.length && ids.every((id, index) => id === domIds[index])) {
              return { cascadeId: props.cascadeId, entries: props.pendingUserInputs, ids };
            }
          }
        }
      }
      return null;
    };
    const removeQueuedEntry = async (ctx, cid, entry) => {
      if (typeof prim.removeQueuedEntry === 'function') return prim.removeQueuedEntry(ctx, cid, entry);
      const hide = ctx?.opt?.applyOptimisticRemoveQueuedMessage?.(cid, entry?.msgId);
      if (!hide) return { ok: false, reason: 'busy' };
      try {
        if (ctx.opt.cancelUnsentQueuedMessage?.(entry.msgId)) return { ok: true };
        let timer;
        const real = await Promise.race([
          Promise.resolve(ctx.opt.resolveAgentMsgId?.(entry.msgId)).catch(() => null),
          new Promise(resolve => { timer = setTimeout(() => resolve(null), 5000); })
        ]);
        clearTimeout(timer);
        if (!real) throw new Error('queued message is not synced yet');
        await ctx.svc.deleteAgentMessage({ messageId: real, recipient: cid });
        return { ok: true };
      } catch (error) {
        try { hide.dispose?.(); } catch {}
        return { ok: false, reason: 'delete_failed', error: String(error?.message || error) };
      }
    };
    const localQueueLocks = new Set();
    const acquireQueueLock = cid => {
      if (typeof kit.acquireConversationLock === 'function') return kit.acquireConversationLock(cid);
      if (prim.queueReorderBusy instanceof Set) {
        if (prim.queueReorderBusy.has(cid)) return null;
        prim.queueReorderBusy.add(cid);
        let released = false;
        return () => { if (released) return; released = true; prim.queueReorderBusy.delete(cid); };
      }
      if (localQueueLocks.has(cid)) return null;
      localQueueLocks.add(cid);
      let released = false;
      return () => { if (released) return; released = true; localQueueLocks.delete(cid); };
    };

  // --- Mobile Link native primitives (BaoCode mobile bridge) ---
  const MOBILE_MAX_OUTPUT_CHARS=65536;
  const MOBILE_STEP_STATUS_NAMES={0:'unspecified',1:'pending',2:'running',3:'done',5:'cleared',6:'canceled',7:'error',8:'generating',9:'waiting',11:'queued',12:'interrupted'};
  const MOBILE_PERMISSION_PRESETS=[
    {id:'default',label:'Ask for approval',enumValue:2,description:'Ask before running commands or editing outside workspace'},
    {id:'auto',label:'Approve for me',enumValue:6,description:'Automatically decide if commands run'},
    {id:'bypassPermissions',label:'Full access',enumValue:3,caution:true,description:'Run all commands without restrictions'}
  ];
  const MOBILE_PERMISSION_ENUM_TO_ID={1:'default',2:'default',3:'bypassPermissions',4:'auto',6:'auto'};
  const MOBILE_PERMISSION_ID_TO_ENUM={
    use_global:0,global:0,unspecified:0,
    default:2,request_review:2,review:2,ask:2,ask_for_approval:2,
    auto:6,acceptedits:6,accept_edits:6,vetted:6,
    bypasspermissions:3,bypass_permissions:3,full_access:3,fullaccess:3,turbo:3,always:3,dontask:3,dont_ask:3
  };
  const MOBILE_SCOPE_ENUM_TO_ID={1:'once',2:'conversation',3:'workspace',4:'global',5:'project'};
  const MOBILE_STYLE_REMINDER='The user is chatting from a phone. Reply concisely in plain prose when appropriate, and avoid oversized tables or walls of text.';
  let cachedGlobalPermissionPreset='';
  let cachedGlobalPermissionFetchedAt=0;
  let globalPermissionFetchInFlight=null;
  function protoNum(v,fallback=0){
    if(typeof v==='bigint'){const n=Number(v);return Number.isFinite(n)?n:fallback;}
    const n=Number(v);
    return Number.isFinite(n)?n:fallback;
  }
  function protoTimestampMs(ts){
    if(!ts||typeof ts!=='object')return 0;
    const sec=protoNum(ts.seconds,0);
    if(sec<=0)return 0;
    const nanos=protoNum(ts.nanos,0);
    return sec*1000+Math.floor(nanos/1e6);
  }
  function protoDurationSec(dur){
    if(!dur||typeof dur!=='object')return 0;
    const sec=protoNum(dur.seconds,0)+protoNum(dur.nanos,0)/1e9;
    return sec>0?Math.round(sec*100)/100:0;
  }
  function clipMobileText(text,max=MOBILE_MAX_OUTPUT_CHARS){
    const s=String(text??'');
    return s.length>max?s.slice(0,max):s;
  }
  function fileUriToLocalPath(uri=''){
    const raw=String(uri||'').trim();
    if(!raw)return '';
    if(!/^file:\/\//i.test(raw))return raw;
    try{
      let path=decodeURIComponent(raw.replace(/^file:\/\//i,'').split('#')[0].split('?')[0]);
      if(/^\/[A-Za-z]:[\\/]/.test(path))path=path.slice(1);
      return path;
    }catch{
      return raw.replace(/^file:\/\//i,'');
    }
  }
  function localPathToFileUri(pathStr=''){
    const raw=String(pathStr||'').trim();
    if(!raw)return '';
    if(/^file:\/\//i.test(raw))return raw;
    const norm=raw.replace(/\\/g,'/');
    const prefixed=norm.startsWith('/')?norm:`/${norm}`;
    return `file://${encodeURI(prefixed)}`;
  }
  function safeMobileJson(val,depth=0){
    if(val==null||typeof val==='boolean')return val;
    if(typeof val==='number')return Number.isFinite(val)?val:0;
    if(typeof val==='bigint')return protoNum(val,0);
    if(typeof val==='string')return val.length>8192?val.slice(0,8192):val;
    if(typeof Uint8Array!=='undefined'&&val instanceof Uint8Array)return {byteLength:val.length};
    if(depth>3)return Array.isArray(val)?`[Array:${val.length}]`:'[Object]';
    if(Array.isArray(val))return val.slice(0,30).map(item=>safeMobileJson(item,depth+1));
    if(typeof val==='object'){
      const out={};
      let count=0;
      for(const [k,v] of Object.entries(val)){
        if(k==='$typeName'||typeof v==='function'||v===undefined)continue;
        if(++count>30)break;
        out[k]=safeMobileJson(v,depth+1);
      }
      return out;
    }
    return String(val);
  }
  function classifyMobileProvider(modelId='',label=''){
    const text=`${modelId} ${label}`.toLowerCase();
    if(text.includes('orchestrator'))return {provider:'antigravity',providerLabel:'Antigravity'};
    if(text.includes('gemini'))return {provider:'google',providerLabel:'Google'};
    if(text.includes('claude'))return {provider:'anthropic',providerLabel:'Anthropic'};
    if(/gpt|openai|\bo[134]\b/.test(text))return {provider:'openai',providerLabel:'OpenAI'};
    return {provider:'other',providerLabel:'Other'};
  }
  function buildMobileModelCatalog(){
    const st=store()?.getState?.();
    const mcd=st?.userStatus?.cascadeModelConfigData||{};
    const rawConfigs=Array.isArray(mcd.clientModelConfigs)?mcd.clientModelConfigs:[];
    const groupedRaw=mcd.groupedModels&&typeof mcd.groupedModels==='object'?mcd.groupedModels:{};
    const groupKeys=Object.keys(groupedRaw).sort((a,b)=>b.length-a.length);
    const defaultEnum=protoNum(mcd.defaultOverrideModelConfig?.modelOrAlias?.choice?.value,0);
    const allModels=[];
    for(const m of rawConfigs){
      if(!m||typeof m!=='object')continue;
      const label=String(m.label||m.displayName||m.modelId||'').trim();
      const modelId=String(
        (typeof m.modelId==='string'&&m.modelId)
        ||(typeof m.modelOrAlias?.value==='string'&&m.modelOrAlias.value)
        ||(typeof m.model==='string'&&m.model)
        ||(typeof m.id==='string'&&m.id)
        ||label
      ).trim();
      if(!modelId&&!label)continue;
      const enumValue=m.modelOrAlias?.choice?.case==='model'?protoNum(m.modelOrAlias.choice.value,0):0;
      const {provider,providerLabel}=classifyMobileProvider(modelId,label);
      const matchedGroupKey=groupKeys.find(k=>modelId===k||modelId.startsWith(`${k}-`))||'';
      const groupObj=matchedGroupKey?groupedRaw[matchedGroupKey]:null;
      let effort='',effortLabel='';
      if(matchedGroupKey&&modelId.startsWith(`${matchedGroupKey}-`)){
        effort=modelId.slice(matchedGroupKey.length+1);
        const lv=(Array.isArray(groupObj?.supportedThinkingLevels)?groupObj.supportedThinkingLevels:[])
          .find(x=>String(x?.thinkingSuffix||'').toLowerCase()===effort.toLowerCase());
        effortLabel=String(lv?.thinkingDisplayName||effort).trim();
      }
      const contextWindowOptions=Array.isArray(m.contextWindowOptions)
        ?m.contextWindowOptions
          .filter(opt=>opt&&typeof opt.name==='string'&&opt.name.trim())
          .map(opt=>({
            id:opt.name.trim(),
            label:opt.name.trim(),
            description:String(opt.description||'').trim(),
            ...(opt.expensive?{expensive:true}:{})
          }))
        :[];
      const quotaRemaining=m.quotaInfo?.remainingFraction!=null&&Number.isFinite(Number(m.quotaInfo.remainingFraction))
        ?Number(m.quotaInfo.remainingFraction)
        :null;
      allModels.push({
        id:modelId||label,
        modelId:modelId||label,
        label:label||modelId,
        enumValue,
        disabled:Boolean(m.disabled),
        groupId:matchedGroupKey||modelId||label,
        groupLabel:String(groupObj?.displayName||label||modelId).trim(),
        provider,
        providerLabel,
        effort,
        effortLabel,
        tagTitle:String(m.tagTitle||'').trim(),
        description:String(m.tagDescription||m.description||'').trim(),
        supportsImages:Boolean(m.supportsImages),
        isDefault:Boolean(defaultEnum&&enumValue===defaultEnum),
        contextWindowOptions,
        ...(quotaRemaining!=null?{quotaRemaining}:{})
      });
    }
    const models=allModels.filter(m=>!m.disabled).map(({disabled,...rest})=>rest);
    const modelGroups=[];
    for(const [gk,gv] of Object.entries(groupedRaw)){
      if(!gv||typeof gv!=='object')continue;
      const levels=Array.isArray(gv.supportedThinkingLevels)?gv.supportedThinkingLevels:[];
      const efforts=[];
      for(const lv of levels){
        const suffix=String(lv?.thinkingSuffix||'').trim();
        if(!suffix)continue;
        const match=models.find(m=>m.modelId===`${gk}-${suffix}`||(m.groupId===gk&&m.effort.toLowerCase()===suffix.toLowerCase()));
        if(!match)continue;
        efforts.push({
          id:suffix,
          label:String(lv?.thinkingDisplayName||suffix).trim(),
          modelId:match.modelId,
          enumValue:match.enumValue,
          labelFull:match.label
        });
      }
      if(!efforts.length)continue;
      const first=models.find(m=>m.groupId===gk)||models[0];
      modelGroups.push({
        id:gk,
        displayName:String(gv.displayName||gk).trim(),
        provider:first?.provider||'other',
        providerLabel:first?.providerLabel||'Other',
        defaultThinkingSuffix:String(gv.defaultThinkingSuffix||'').trim(),
        efforts
      });
    }
    return {allModels,models,modelGroups,defaultEnum};
  }
  function findModelInCatalog(catalog,query){
    if(!catalog||!Array.isArray(catalog.allModels))return null;
    if(typeof query==='number'&&query>0){
      return catalog.allModels.find(m=>m.enumValue===query)||null;
    }
    const raw=String(query||'').trim();
    if(!raw)return null;
    if(/^\d+$/.test(raw)){
      const num=Number(raw);
      const byNum=catalog.allModels.find(m=>m.enumValue===num);
      if(byNum)return byNum;
    }
    const lower=raw.toLowerCase();
    return catalog.allModels.find(m=>m.modelId.toLowerCase()===lower||m.label.toLowerCase()===lower)
      ||catalog.models.find(m=>m.groupId.toLowerCase()===lower&&m.isDefault)
      ||catalog.models.find(m=>m.groupId.toLowerCase()===lower&&m.effort.toLowerCase()==='high')
      ||catalog.models.find(m=>m.groupId.toLowerCase()===lower)
      ||catalog.allModels.find(m=>m.modelId.toLowerCase().includes(lower)||m.label.toLowerCase().includes(lower))
      ||null;
  }
  function resolveSessionModelSelection(cascadeId,catalog,traj=null){
    const st=store()?.getState?.();
    const ms=st?.modelSelection||{};
    const convoSel=cascadeId?ms?.byConversation?.[cascadeId]:null;
    const defSel=ms?.default||null;
    let modelEnum=protoNum(convoSel?.model,0);
    let contextWindow=typeof convoSel?.contextWindow==='string'?convoSel.contextWindow:'';
    if(!modelEnum&&traj){
      const gens=Array.isArray(traj.generatorMetadata)?traj.generatorMetadata:[];
      for(let i=gens.length-1;i>=0;i--){
        const g=gens[i];
        const pm=protoNum(g?.plannerConfig?.planModel,0);
        const cm=g?.metadata?.case==='chatModel'?protoNum(g.metadata.value?.model,0):0;
        if(pm>0||cm>0){modelEnum=pm||cm;break;}
      }
    }
    if(!modelEnum){
      modelEnum=protoNum(defSel?.model,0)||catalog.defaultEnum||0;
      if(!contextWindow&&typeof defSel?.contextWindow==='string')contextWindow=defSel.contextWindow;
    }
    const matched=findModelInCatalog(catalog,modelEnum)
      ||(convoSel?.customLabel?findModelInCatalog(catalog,convoSel.customLabel):null)
      ||findModelInCatalog(catalog,capabilities()?.model||'')
      ||catalog.models.find(m=>m.isDefault)
      ||catalog.models[0]
      ||null;
    return {
      modelId:matched?.modelId||'',
      label:matched?.label||String(convoSel?.customLabel||capabilities()?.model||''),
      enumValue:matched?.enumValue||modelEnum||0,
      groupId:matched?.groupId||'',
      effort:matched?.effort||'',
      contextWindow,
      contextWindowOptions:matched?.contextWindowOptions||[]
    };
  }
  function settingsPrefStore(){
    try{
      for(const p of providers(pageSource())){
        const v=p?.value;
        if(typeof v?.getState==='function'){
          let st=null;
          try{st=v.getState();}catch{}
          if(st&&typeof st.getPrefValue==='function')return st;
        }
      }
    }catch{}
    return null;
  }
  function isConversationScopedPermissionsEnabled(){
    try{
      const feat=featureRegistry();
      if(feat?.get?.('conversationScopedPermissions')?.enabled!==true)return false;
      const policy=providers(pageSource()).find(p=>p?.value&&typeof p.value==='object'&&'permissionsV2InEffect' in p.value)?.value;
      return policy?policy.permissionsV2InEffect===true:true;
    }catch{return false;}
  }
  function permissionIdFromAutoExec(autoExec){
    const n=protoNum(autoExec,0);
    if(n===3)return 'bypassPermissions';
    if(n===2)return 'auto';
    if(n===1||n===4)return 'default';
    return '';
  }
  function buildPrefPatchForPermission(presetEnum){
    if(presetEnum===3){
      return {enableTerminalSandbox:false,cascadeAutoExecutionPolicy:3,nonWorkspaceFileAccessPolicy:1,permissionPreset:3};
    }
    if(presetEnum===6){
      return {enableTerminalSandbox:true,cascadeAutoExecutionPolicy:2,nonWorkspaceFileAccessPolicy:2,permissionPreset:6};
    }
    if(presetEnum===1){
      return {enableTerminalSandbox:true,cascadeAutoExecutionPolicy:4,nonWorkspaceFileAccessPolicy:2,permissionPreset:1};
    }
    return {enableTerminalSandbox:false,cascadeAutoExecutionPolicy:1,nonWorkspaceFileAccessPolicy:2,permissionPreset:2};
  }
  function readLocalPrefPermissionSync(){
    const pref=settingsPrefStore();
    if(!pref)return '';
    try{
      const explicit=protoNum(pref.getPrefValue('permissionPreset'),0);
      if(MOBILE_PERMISSION_ENUM_TO_ID[explicit])return MOBILE_PERMISSION_ENUM_TO_ID[explicit];
      const autoExec=protoNum(pref.getPrefValue('cascadeAutoExecutionPolicy'),0);
      const fromAuto=permissionIdFromAutoExec(autoExec);
      if(fromAuto)return fromAuto;
    }catch{}
    return '';
  }
  function readProjectPermissionOverride(projectId=''){
    const pid=normalizeProjectTarget(projectId||'');
    if(!pid||pid==='outside-of-project')return '';
    try{
      const pms=providers(pageSource()).find(p=>p.value?.core?.projectManagementService)?.value?.core?.projectManagementService;
      const settings=pms?.getProjectStateProvider?.(pid)?.getState?.()?.project?.settings;
      if(!settings||typeof settings!=='object')return '';
      const pEnum=protoNum(settings.permissionPreset,0);
      if(MOBILE_PERMISSION_ENUM_TO_ID[pEnum])return MOBILE_PERMISSION_ENUM_TO_ID[pEnum];
      return permissionIdFromAutoExec(settings.autoExecutionPolicy);
    }catch{return '';}
  }
  function readEffectivePermission(cascadeId,summary,globalPermission){
    const convEnum=protoNum(summary?.annotations?.permissionPreset,0);
    if(MOBILE_PERMISSION_ENUM_TO_ID[convEnum])return MOBILE_PERMISSION_ENUM_TO_ID[convEnum];
    const pid=summary?.trajectoryMetadata?.projectId||summary?.projectId||(cascadeId?conversationProjectId(cascadeId):'');
    const projPerm=readProjectPermissionOverride(pid);
    if(projPerm)return projPerm;
    return globalPermission||'default';
  }
  function readGlobalPermissionSync(){
    const localPerm=readLocalPrefPermissionSync();
    if(localPerm){
      cachedGlobalPermissionPreset=localPerm;
      cachedGlobalPermissionFetchedAt=Date.now();
      return localPerm;
    }
    const now=Date.now();
    if(cachedGlobalPermissionPreset&&(now-cachedGlobalPermissionFetchedAt)<5000){
      return cachedGlobalPermissionPreset;
    }
    try{
      const stored=persistedSidebarValue('permissionPreset');
      if(typeof stored==='string'){
        const mappedEnum=MOBILE_PERMISSION_ID_TO_ENUM[stored.toLowerCase()];
        const mappedId=mappedEnum!=null?MOBILE_PERMISSION_ENUM_TO_ID[mappedEnum]:'';
        if(mappedId){
          cachedGlobalPermissionPreset=mappedId;
          cachedGlobalPermissionFetchedAt=now;
          return mappedId;
        }
      }
    }catch{}
    if(!globalPermissionFetchInFlight){
      const svc=getService();
      if(typeof svc?.getPermissionSettings==='function'){
        globalPermissionFetchInFlight=Promise.resolve(svc.getPermissionSettings({}))
          .then(res=>{
            const id=MOBILE_PERMISSION_ENUM_TO_ID[protoNum(res?.globalPreset,0)]||'';
            if(id){
              cachedGlobalPermissionPreset=id;
              cachedGlobalPermissionFetchedAt=Date.now();
            }
            return id;
          })
          .catch(()=>'')
          .finally(()=>{globalPermissionFetchInFlight=null;});
      }
    }
    return cachedGlobalPermissionPreset||'default';
  }
  async function ensureGlobalPermissionPreset(svc){
    const localPerm=readLocalPrefPermissionSync();
    if(localPerm){
      cachedGlobalPermissionPreset=localPerm;
      cachedGlobalPermissionFetchedAt=Date.now();
      return localPerm;
    }
    const now=Date.now();
    if(cachedGlobalPermissionPreset&&(now-cachedGlobalPermissionFetchedAt)<5000){
      return cachedGlobalPermissionPreset;
    }
    if(typeof svc?.getPermissionSettings==='function'){
      try{
        const res=await svc.getPermissionSettings({});
        const id=MOBILE_PERMISSION_ENUM_TO_ID[protoNum(res?.globalPreset,0)]||'';
        if(id){
          cachedGlobalPermissionPreset=id;
          cachedGlobalPermissionFetchedAt=Date.now();
          return id;
        }
      }catch{}
    }
    return readGlobalPermissionSync();
  }
  function mobileListWorkspace(){
    const activeId=activeRouteCascadeId();
    const focused=typeof document==='undefined'?true:(document.hasFocus?.()!==false);
    const dir=conversationDirectory(activeId,focused);
    const summaries=store()?.getState?.()?.trajectorySummaries?.summaries||{};
    const cap=capabilities();
    const catalog=buildMobileModelCatalog();
    const globalPermission=readGlobalPermissionSync();
    const rawPinnedProjects=persistedSidebarValue('pinnedProjectIds');
    const pinnedProjectSet=new Set(Array.isArray(rawPinnedProjects)?rawPinnedProjects.filter(x=>typeof x==='string'):[]);
    const branchByProject=new Map();
    const branchByFolder=new Map();
    const conversations=[];
    for(const rec of Object.values(dir.byId||{})){
      if(!rec||rec.archived)continue;
      const summary=summaries?.[rec.id]||null;
      const exec=executionState(rec.id);
      const waiting=Boolean(exec?.live?.waiting||(exec?.waitingStepsCount||0)>0||(Array.isArray(summary?.waitingSteps)&&summary.waitingSteps.length>0));
      const errorText=String(exec?.live?.errorText||exec?.live?.genError||'').trim();
      const failed=Boolean(errorText||summary?.status===5||summary?.hasError);
      const running=isMobileMainSessionOwnRunning(summary,exec);
      const backgroundActive=hasMobileBackgroundActivity(summary,exec);
      const unread=Boolean(rec.unread);
      const pinned=Boolean(summary?.annotations?.pinned);
      const status=waiting?'needsInput':running?'running':'idle';
      const branch=String(summary?.workspaces?.[0]?.branchName||summary?.trajectoryMetadata?.workspaces?.[0]?.branchName||'').trim();
      const localPath=fileUriToLocalPath(rec.workspaceUri||'');
      if(branch){
        if(rec.projectId&&(!branchByProject.has(rec.projectId)||(rec.updatedAtMs||0)>branchByProject.get(rec.projectId).ts)){
          branchByProject.set(rec.projectId,{branch,ts:rec.updatedAtMs||0});
        }
        const fKey=folderKey(rec.workspaceUri||'');
        if(fKey&&(!branchByFolder.has(fKey)||(rec.updatedAtMs||0)>branchByFolder.get(fKey).ts)){
          branchByFolder.set(fKey,{branch,ts:rec.updatedAtMs||0});
        }
      }
      const selModel=resolveSessionModelSelection(rec.id,catalog,null);
      const permission=readEffectivePermission(rec.id,summary,globalPermission);
      const mode=summary?.annotations?.planExecute?'plan':'agent';
      conversations.push({
        id:rec.id,
        cascadeId:rec.id,
        title:rec.title||rec.id.slice(0,8),
        projectId:rec.projectId||'',
        projectName:rec.projectName||'',
        workspaceUri:rec.workspaceUri||'',
        localPath,
        branch,
        status,
        running,
        ...(backgroundActive?{hasBackgroundActivity:true}:{}),
        waiting,
        failed,
        unread,
        pinned,
        viewing:Boolean(rec.viewing),
        updatedAtMs:Number(rec.updatedAtMs)||0,
        model:selModel.label||selModel.modelId||'',
        modelId:selModel.modelId||'',
        modelEnum:selModel.enumValue||0,
        mode,
        permission,
        ...(errorText?{error:errorText}:{})
      });
    }
    conversations.sort((a,b)=>(b.updatedAtMs-a.updatedAtMs)||a.id.localeCompare(b.id));
    const projectMap=new Map();
    for(const proj of movableProjects()){
      const folderUri=String(proj.folderUri||'').trim();
      const fKey=folderKey(folderUri);
      const branch=branchByProject.get(proj.id)?.branch||branchByFolder.get(fKey)?.branch||'';
      projectMap.set(proj.id,{
        id:proj.id,
        name:proj.name,
        folderUri,
        localPath:fileUriToLocalPath(folderUri),
        branch,
        pinned:pinnedProjectSet.has(proj.id),
        kind:proj.kind||'folder'
      });
    }
    for(const proj of dir.projects||[]){
      if(proj.projectId&&!projectMap.has(proj.projectId)){
        const sampleConvo=conversations.find(c=>c.projectId===proj.projectId&&c.workspaceUri);
        const folderUri=sampleConvo?.workspaceUri||'';
        projectMap.set(proj.projectId,{
          id:proj.projectId,
          name:proj.label||proj.projectId,
          folderUri,
          localPath:fileUriToLocalPath(folderUri),
          branch:branchByProject.get(proj.projectId)?.branch||'',
          pinned:pinnedProjectSet.has(proj.projectId),
          kind:folderUri.includes('/ssh-projects/')?'ssh':'folder'
        });
      }
    }
    const activeSel=resolveSessionModelSelection(activeId,catalog,null);
    return {
      ok:true,
      activeCascadeId:activeId||'',
      email:cap.email||'',
      currentModel:activeSel.label||cap.model||'',
      currentModelId:activeSel.modelId||'',
      globalPermission,
      projects:[...projectMap.values()],
      conversations:conversations.slice(0,200),
      models:catalog.models,
      modelGroups:catalog.modelGroups,
      permissionPresets:MOBILE_PERMISSION_PRESETS.map(p=>({...p}))
    };
  }
  function stepNumericIndex(item,fallbackIdx){
    if(typeof HU==='function'){
      const n=Number(HU(item?.metadata));
      if(Number.isInteger(n)&&n>=0)return n;
    }
    const srcIdx=item?.metadata?.sourceTrajectoryStepInfo?.stepIndex;
    if(Number.isInteger(srcIdx)&&srcIdx>=0)return srcIdx;
    if(Number.isInteger(item?.metadata?.index)&&item.metadata.index>=0)return item.metadata.index;
    return fallbackIdx;
  }
  function extractCodeActionDiffLines(diffBlock,maxChars=MOBILE_MAX_OUTPUT_CHARS){
    if(!diffBlock||typeof diffBlock!=='object')return null;
    const rawLines=Array.isArray(diffBlock.lines)?diffBlock.lines
      :(Array.isArray(diffBlock.diffLines)?diffBlock.diffLines:[]);
    if(!rawLines.length)return null;
    const lines=[];
    let totalChars=0;
    for(const ln of rawLines){
      if(lines.length>=400||totalChars>=maxChars)break;
      const text=String(ln?.text??ln?.content??'');
      totalChars+=text.length;
      const rawType=ln?.type;
      let kind='context';
      if(rawType===1||rawType==='DIFF_LINE_TYPE_ADDED'||rawType==='added'||rawType==='add')kind='add';
      else if(rawType===2||rawType==='DIFF_LINE_TYPE_REMOVED'||rawType==='removed'||rawType==='remove'||rawType==='del')kind='remove';
      const entry={type:kind,text};
      if(ln?.lineNumber!=null)entry.lineNumber=protoNum(ln.lineNumber,0);
      else if(ln?.newLineNumber!=null)entry.lineNumber=protoNum(ln.newLineNumber,0);
      else if(ln?.oldLineNumber!=null)entry.lineNumber=protoNum(ln.oldLineNumber,0);
      lines.push(entry);
    }
    return lines.length?lines:null;
  }
  function extractStepUsageFromGenMeta(gen){
    const chat=gen?.metadata?.case==='chatModel'?gen.metadata.value:null;
    const u=chat?.usage||null;
    if(!u)return null;
    return {
      inputTokens:protoNum(u.inputTokens,0),
      outputTokens:protoNum(u.outputTokens,0),
      thinkingOutputTokens:protoNum(u.thinkingOutputTokens,0),
      responseOutputTokens:protoNum(u.responseOutputTokens,0),
      cacheReadTokens:protoNum(u.cacheReadTokens,0),
      cacheWriteTokens:protoNum(u.cacheWriteTokens,0),
      model:protoNum(u.model||chat?.model,0),
      modelDisplayName:String(chat?.modelDisplayName||'').trim()
    };
  }
  function buildMobilePendingInteraction(rawSteps,trajectoryId,summary){
    let targetStep=null;
    let targetStepIndex=-1;
    for(let i=rawSteps.length-1;i>=0;i--){
      const st=rawSteps[i];
      if(st?.requestedInteraction?.interaction?.case&&(st.status===9||st.status==='WAITING')){
        targetStep=st;
        targetStepIndex=stepNumericIndex(st,i);
        break;
      }
    }
    if(!targetStep&&Array.isArray(summary?.waitingSteps)&&summary.waitingSteps.length){
      const ws=summary.waitingSteps[0];
      const wsIdx=Number.isInteger(ws?.stepIndex)?ws.stepIndex:-1;
      if(wsIdx>=0){
        const matched=rawSteps.find((s,idx)=>stepNumericIndex(s,idx)===wsIdx);
        if(matched?.requestedInteraction?.interaction?.case){
          targetStep=matched;
          targetStepIndex=wsIdx;
        }
      }
    }
    if(!targetStep)return null;
    const req=targetStep.requestedInteraction?.interaction||{};
    const iCase=String(req.case||'').trim();
    const spec=req.value||{};
    const stepCase=String(targetStep.step?.case||'');
    const stepVal=targetStep.step?.value||{};
    const requestId=`${trajectoryId}:${targetStepIndex}:${iCase}`;
    const toolName=String(targetStep?.metadata?.toolCall?.name||spec?.resource?.action||stepCase||iCase).trim();
    if(iCase==='askQuestion'){
      const questions=(Array.isArray(spec.questions)?spec.questions:(Array.isArray(stepVal.questions)?stepVal.questions:[])).map(q=>({
        question:String(q?.question||'').trim(),
        isMultiSelect:Boolean(q?.isMultiSelect),
        options:(Array.isArray(q?.options)?q.options:[]).map(o=>({
          id:String(o?.id||o?.text||'').trim(),
          text:String(o?.text||o?.id||'').trim()
        })).filter(o=>o.id||o.text)
      }));
      return {
        requestId,
        trajectoryId,
        stepIndex:targetStepIndex,
        interactionCase:iCase,
        kind:'question',
        title:questions[0]?.question||'Question',
        toolName:toolName||'ask_question',
        questions
      };
    }
    if(iCase==='permission'){
      const action=String(spec.resource?.action||'').trim();
      const target=String(spec.resource?.target||'').trim();
      const reason=String(spec.reason||'').trim();
      const actionDescription=String(spec.actionDescription||'').trim();
      const suggestedPersistPattern=String(spec.suggestedPersistPattern||'').trim();
      const rawScopes=Array.isArray(spec.approvalScopeFilter)?spec.approvalScopeFilter:[];
      const allowedScopes=rawScopes.map(s=>MOBILE_SCOPE_ENUM_TO_ID[protoNum(s,0)]).filter(Boolean);
      const persistBlocked=protoNum(spec.persistSuggestionType,0)===2;
      const allowAlways=!persistBlocked&&(allowedScopes.length===0||allowedScopes.some(s=>s!=='once'));
      const command=stepCase==='runCommand'
        ?String(stepVal.commandLine||stepVal.proposedCommandLine||target||'').trim()
        :(/command|shell|bash|exec/i.test(action)?target:'');
      const cwd=stepCase==='runCommand'?String(stepVal.cwd||'').trim():'';
      return {
        requestId,
        trajectoryId,
        stepIndex:targetStepIndex,
        interactionCase:iCase,
        kind:'approval',
        title:actionDescription||reason||action||toolName||'Permission required',
        toolName:toolName||action||'permission',
        reason,
        action,
        target,
        ...(command?{command}:{}),
        ...(cwd?{cwd}:{}),
        allowAlways,
        ...(allowAlways?{alwaysLabel:suggestedPersistPattern?`Always allow ${suggestedPersistPattern}`:'Always allow'}:{}),
        ...(suggestedPersistPattern?{suggestedPersistPattern}:{}),
        allowedScopes:allowedScopes.length?allowedScopes:['once','conversation','workspace']
      };
    }
    if(iCase==='runCommand'){
      const command=String(stepVal.proposedCommandLine||stepVal.commandLine||spec.proposedCommandLine||'').trim();
      return {
        requestId,
        trajectoryId,
        stepIndex:targetStepIndex,
        interactionCase:iCase,
        kind:'approval',
        title:'Run command',
        toolName:'run_command',
        reason:'',
        action:'run_command',
        target:command,
        command,
        cwd:String(stepVal.cwd||'').trim(),
        allowAlways:false,
        allowedScopes:['once']
      };
    }
    if(iCase==='filePermission'){
      const uri=String(spec.absolutePathUri||stepVal.filePermissionRequest?.absolutePathUri||'').trim();
      const path=fileUriToLocalPath(uri);
      return {
        requestId,
        trajectoryId,
        stepIndex:targetStepIndex,
        interactionCase:iCase,
        kind:'approval',
        title:`File access: ${path||uri}`,
        toolName:toolName||'file_permission',
        reason:protoNum(spec.blockReason,0)===2?'Gitignored file':'Outside workspace',
        action:'file_permission',
        target:uri||path,
        path,
        allowAlways:true,
        alwaysLabel:'Always allow in conversation',
        allowedScopes:['once','conversation','workspace']
      };
    }
    return {
      requestId,
      trajectoryId,
      stepIndex:targetStepIndex,
      interactionCase:iCase,
      kind:'approval',
      title:String(spec.title||spec.message||spec.actionDescription||toolName||iCase).trim(),
      toolName:toolName||iCase,
      reason:String(spec.reason||spec.message||'').trim(),
      action:iCase,
      target:String(spec.url||spec.serverName||spec.toolName||'').trim(),
      allowAlways:false,
      allowedScopes:['once']
    };
  }
  function detectMobilePendingPlan(normalizedSteps){
    let lastUserIdx=-1;
    for(let i=normalizedSteps.length-1;i>=0;i--){
      if(normalizedSteps[i].case==='userInput'){lastUserIdx=i;break;}
    }
    const tail=lastUserIdx>=0?normalizedSteps.slice(lastUserIdx+1):normalizedSteps;
    let candidate=null;
    for(const st of tail){
      if(st.case==='notifyUser'){
        const uris=Array.isArray(st.reviewAbsoluteUris)?st.reviewAbsoluteUris:[];
        if(uris.length&&(st.askForUserFeedback||st.isBlocking||!st.shouldAutoProceed)){
          candidate={
            artifactUri:uris[0],
            summary:st.message||'',
            message:st.message||'',
            stepIndex:st.stepIndex,
            awaiting:true
          };
        }
      }else if(st.case==='codeAction'&&st.isArtifactFile&&st.artifactMetadata?.requestFeedback===true&&st.uri){
        candidate={
          artifactUri:st.uri,
          summary:String(st.artifactMetadata.summary||'').trim(),
          message:String(st.artifactMetadata.summary||'').trim(),
          stepIndex:st.stepIndex,
          awaiting:true
        };
      }
    }
    return candidate;
  }
  function extractGenericRenderInfo(rInfo){
    if(!rInfo||typeof rInfo!=='object')return {title:'',titlePrefix:'',markdown:'',agentRef:null};
    const titlePrefix=String(rInfo.titlePrefix||'').trim();
    const parts=[];
    for(const tp of Array.isArray(rInfo.titleParts)?rInfo.titleParts:[]){
      const p=tp?.part&&typeof tp.part==='object'?tp.part:tp;
      if(!p)continue;
      const v=p.value;
      if(typeof v==='string'&&v.trim())parts.push(v.trim());
      else if(v&&typeof v==='object'){
        const s=String(v.text||v.label||v.name||v.title||v.path||'').trim();
        if(s)parts.push(s);
      }
    }
    const rawTitle=String(rInfo.title||'').trim();
    const title=rawTitle||[titlePrefix,parts.join(' ')].filter(Boolean).join(' ').trim();
    const mdParts=[];
    let agentRef=null;
    if(typeof rInfo.markdown==='string'&&rInfo.markdown.trim())mdParts.push(rInfo.markdown.trim());
    for(const cb of Array.isArray(rInfo.contentBlocks)?rInfo.contentBlocks:[]){
      const blk=cb?.block&&typeof cb.block==='object'?cb.block:cb;
      if(!blk)continue;
      const bCase=String(blk.case||'').trim();
      const bVal=blk.value;
      if(bCase==='agent'&&bVal&&typeof bVal==='object'&&!agentRef){
        const conversationId=String(bVal.conversationId||bVal.cascadeId||'').trim();
        const aTitle=String(bVal.title||'').trim();
        const subtitle=String(bVal.subtitle||'').trim();
        if(conversationId||aTitle)agentRef={conversationId,title:aTitle,subtitle};
      }else if(typeof bVal==='string'&&bVal.trim()){
        mdParts.push(bVal.trim());
      }else if(bVal&&typeof bVal==='object'){
        const s=String(bVal.markdown||bVal.text||bVal.content||bVal.code||'').trim();
        if(s)mdParts.push(s);
      }
    }
    return {title,titlePrefix,markdown:mdParts.join('\n\n'),agentRef};
  }
  function normalizeMobileStep(item,fallbackIdx,genMetaByStepIndex,subagentById,maxOutChars=MOBILE_MAX_OUTPUT_CHARS){
    const stepIndex=stepNumericIndex(item,fallbackIdx);
    const stepCase=String(item?.step?.case||'');
    const val=item?.step?.value||{};
    const status=protoNum(item?.status,0);
    const base={
      stepIndex,
      case:stepCase,
      type:protoNum(item?.type,0),
      status,
      statusName:MOBILE_STEP_STATUS_NAMES[status]||'unknown',
      createdAtMs:protoTimestampMs(item?.metadata?.createdAt),
      startedAtMs:protoTimestampMs(item?.metadata?.startedAt||item?.metadata?.viewableAt),
      completedAtMs:protoTimestampMs(item?.metadata?.completedAt||item?.metadata?.finishedGeneratingAt),
      executionId:String(item?.metadata?.executionId||''),
      generatorModel:protoNum(item?.metadata?.generatorModel,0)
    };
    if(stepCase==='userInput'){
      const items=Array.isArray(val.items)?val.items:[];
      const text=extractItemsPlainText(items)||String(val.userResponse||'').trim();
      const mentions=[];
      for(const it of items){
        const sc=it?.chunk?.case==='item'?it.chunk.value?.scopeItem:null;
        if(sc&&(sc.case==='file'||sc.case==='directory')&&sc.value?.absoluteUri){
          mentions.push({kind:sc.case,uri:String(sc.value.absoluteUri),path:fileUriToLocalPath(sc.value.absoluteUri)});
        }
      }
      const images=(Array.isArray(val.media)?val.media:[]).map(m=>({
        mimeType:String(m?.mimeType||''),
        displayName:String(m?.displayName||m?.description||''),
        uri:String(m?.uri||''),
        sizeBytes:protoNum(m?.intrinsicMetadata?.sizeBytes,m?.payload?.case==='inlineData'?(m.payload.value?.length||0):0)
      })).filter(m=>m.mimeType||m.uri||m.displayName);
      const approvedArtifactUris=(Array.isArray(val.artifactComments)?val.artifactComments:[])
        .filter(c=>protoNum(c?.approvalStatus,0)===1&&c?.artifactUri)
        .map(c=>String(c.artifactUri));
      return {
        ...base,
        text,
        ...(images.length?{images}:{}),
        ...(mentions.length?{mentions}:{}),
        ...(approvedArtifactUris.length?{approvedArtifactUris}:{}),
        clientMessageId:String(val.clientMessageId||''),
        isQueued:Boolean(val.isQueuedMessage)
      };
    }
    if(stepCase==='plannerResponse'){
      const response=String(val.response||'');
      const modifiedResponse=String(val.modifiedResponse||'');
      const toolCalls=(Array.isArray(val.toolCalls)?val.toolCalls:[]).map(tcItem=>({
        id:String(tcItem?.id||''),
        name:String(tcItem?.name||''),
        argumentsJson:clipMobileText(tcItem?.argumentsJson||'',Math.min(16384,maxOutChars))
      }));
      const gen=genMetaByStepIndex.get(stepIndex)||null;
      const usage=gen?extractStepUsageFromGenMeta(gen):null;
      return {
        ...base,
        thinking:String(val.thinking||''),
        thinkingSeconds:protoDurationSec(val.thinkingDuration),
        thinkingRedacted:Boolean(val.thinkingRedacted),
        response,
        modifiedResponse,
        text:modifiedResponse||response,
        toolCalls,
        stopReason:protoNum(val.stopReason,0),
        messageId:String(val.messageId||''),
        ...(usage?{usage}:{})
      };
    }
    if(stepCase==='runCommand'){
      const combined=val.combinedOutput?.full||val.combinedOutput?.truncated||val.combinedOutputSnapshot?.full||val.combinedOutputSnapshot?.truncated||'';
      const fallbackOut=[val.stdoutOutput?.full||val.stdoutOutput?.truncated||val.stdout||'',val.stderrOutput?.full||val.stderrOutput?.truncated||val.stderr||''].filter(Boolean).join('\n');
      const output=clipMobileText(combined||fallbackOut,maxOutChars);
      return {
        ...base,
        commandLine:String(val.commandLine||val.proposedCommandLine||val.command||''),
        proposedCommandLine:String(val.proposedCommandLine||''),
        cwd:String(val.cwd||''),
        shellName:String(val.shellName||''),
        blocking:Boolean(val.blocking),
        isDaemon:Boolean(val.isDaemon),
        exitCode:val.exitCode!=null?protoNum(val.exitCode,0):null,
        userRejected:Boolean(val.userRejected),
        timedOut:Boolean(val.timedOut),
        commandId:String(val.commandId||''),
        terminalId:String(val.terminalId||''),
        output
      };
    }
    if(stepCase==='viewFile'){
      const uri=String(val.absolutePathUri||'');
      return {
        ...base,
        uri,
        path:fileUriToLocalPath(uri),
        startLine:protoNum(val.startLine,0),
        endLine:protoNum(val.endLine,0),
        numLines:protoNum(val.numLines,0),
        numBytes:protoNum(val.numBytes,0),
        isSkillFile:Boolean(val.isSkillFile)
      };
    }
    if(stepCase==='codeAction'){
      const specCase=String(val.actionSpec?.spec?.case||'');
      const specVal=val.actionSpec?.spec?.value||{};
      const editRes=val.actionResult?.result?.case==='edit'?val.actionResult.result.value:null;
      const uri=String(
        editRes?.absoluteUri
        ||editRes?.absolutePathMigrateMeToUri
        ||specVal?.path?.absoluteUri
        ||specVal?.file?.absoluteUri
        ||specVal?.codeContext?.absoluteUri
        ||''
      ).trim();
      const diffLines=extractCodeActionDiffLines(editRes?.diff,maxOutChars);
      const art=val.artifactMetadata&&typeof val.artifactMetadata==='object'?{
        artifactType:protoNum(val.artifactMetadata.artifactType,0),
        summary:String(val.artifactMetadata.summary||''),
        version:protoNum(val.artifactMetadata.version,0),
        requestFeedback:Boolean(val.artifactMetadata.requestFeedback),
        userFacing:val.artifactMetadata.userFacing!==false
      }:null;
      return {
        ...base,
        kind:specCase||'edit',
        uri,
        path:fileUriToLocalPath(uri),
        description:String(val.description||val.codeInstruction||specVal?.instruction||''),
        isArtifactFile:Boolean(val.isArtifactFile),
        ...(art?{artifactMetadata:art}:{}),
        additions:protoNum(val.diffStats?.additions,0),
        deletions:protoNum(val.diffStats?.deletions,0),
        createFile:Boolean(editRes?.createFile||specCase==='createFile'),
        acknowledgementType:protoNum(val.acknowledgementType,0),
        ...(diffLines?{diffLines}:{})
      };
    }
    if(stepCase==='writeToFile'||stepCase==='proposeCode'||stepCase==='fileChange'){
      const uri=String(val.targetFile||val.absolutePathUri||val.fileUri||val.uri||'').trim();
      return {
        ...base,
        uri,
        path:fileUriToLocalPath(uri),
        description:String(val.description||val.instruction||''),
        additions:protoNum(val.diffStats?.additions,0),
        deletions:protoNum(val.diffStats?.deletions,0)
      };
    }
    if(stepCase==='grepSearch'){
      const uri=String(val.searchPathUri||val.searchPath||'');
      const rawMatches=Array.isArray(val.results)?val.results:(Array.isArray(val.matches)?val.matches:[]);
      return {
        ...base,
        query:String(val.query||''),
        uri,
        path:fileUriToLocalPath(uri),
        matchCount:protoNum(val.totalResults,rawMatches.length),
        results:rawMatches.slice(0,30).map(r=>safeMobileJson(r,0))
      };
    }
    if(stepCase==='find'){
      const uri=String(val.searchDirectory||val.searchDirectoryUri||'');
      const rawFiles=Array.isArray(val.files)?val.files:(Array.isArray(val.results)?val.results:[]);
      return {
        ...base,
        pattern:String(val.pattern||''),
        uri,
        path:fileUriToLocalPath(uri),
        results:rawFiles.slice(0,30).map(r=>typeof r==='string'?fileUriToLocalPath(r):safeMobileJson(r,0))
      };
    }
    if(stepCase==='listDirectory'){
      const uri=String(val.directoryPathUri||'');
      const rawRes=Array.isArray(val.results)?val.results:[];
      return {
        ...base,
        uri,
        path:fileUriToLocalPath(uri),
        results:rawRes.slice(0,50).map(r=>({name:String(r?.name||''),isDir:Boolean(r?.isDir),sizeBytes:protoNum(r?.sizeBytes,0)}))
      };
    }
    if(stepCase==='searchWeb'){
      const docs=Array.isArray(val.webDocuments)?val.webDocuments:[];
      return {
        ...base,
        query:String(val.query||''),
        domain:String(val.domain||''),
        summary:clipMobileText(val.summary||'',Math.min(16384,maxOutChars)),
        results:docs.slice(0,10).map(d=>({title:String(d?.title||''),url:String(d?.url||'')}))
      };
    }
    if(stepCase==='readUrlContent'){
      return {
        ...base,
        url:String(val.url||''),
        title:String(val.title||''),
        summary:clipMobileText(val.summary||val.content||'',Math.min(16384,maxOutChars))
      };
    }
    if(stepCase==='mcpTool'){
      const resText=val.result?.case==='resultString'
        ?String(val.result.value||'')
        :(val.result?JSON.stringify(safeMobileJson(val.result,0)):'');
      return {
        ...base,
        serverName:String(val.serverName||''),
        toolName:String(val.toolCall?.name||''),
        argumentsJson:clipMobileText(val.toolCall?.argumentsJson||'',Math.min(16384,maxOutChars)),
        output:clipMobileText(resText,maxOutChars),
        userRejected:Boolean(val.userRejected)
      };
    }
    if(stepCase==='invokeSubagent'){
      const specs=Array.isArray(val.subagents)?val.subagents:[];
      const results=Array.isArray(val.results)?val.results:[];
      const list=specs.map((sp,idx)=>{
        const res=results[idx]||{};
        const cid=String(res.conversationId||'');
        const liveSub=cid?subagentById.get(cid):null;
        return {
          typeName:String(sp?.typeName||''),
          role:String(sp?.role||liveSub?.title||sp?.typeName||'Subagent'),
          prompt:clipMobileText(sp?.initialPrompt||'',2048),
          model:protoNum(sp?.model,0),
          conversationId:cid,
          status:liveSub?.status||(status===3?'done':status===2?'running':'pending'),
          stepCount:liveSub?.stepCount||0
        };
      });
      if(!list.length&&(val.subagentName||val.conversationId)){
        const cid=String(val.conversationId||'');
        const liveSub=cid?subagentById.get(cid):null;
        list.push({
          typeName:String(val.subagentName||''),
          role:String(liveSub?.title||val.subagentName||'Subagent'),
          prompt:clipMobileText(val.prompt||'',2048),
          model:0,
          conversationId:cid,
          status:liveSub?.status||(status===3?'done':'running'),
          stepCount:liveSub?.stepCount||0
        });
      }
      return {...base,taskMode:Boolean(val.taskMode),subagents:list};
    }
    if(stepCase==='notifyUser'){
      return {
        ...base,
        message:String(val.notificationContent||val.message||'').trim(),
        reviewAbsoluteUris:Array.isArray(val.reviewAbsoluteUris)?val.reviewAbsoluteUris.map(String):[],
        isBlocking:Boolean(val.isBlocking),
        shouldAutoProceed:Boolean(val.shouldAutoProceed),
        askForUserFeedback:Boolean(val.askForUserFeedback),
        diffsUri:String(val.diffsUri||'')
      };
    }
    if(stepCase==='askQuestion'){
      return {
        ...base,
        questions:(Array.isArray(val.questions)?val.questions:[]).map(q=>({
          question:String(q?.question||''),
          isMultiSelect:Boolean(q?.isMultiSelect),
          options:(Array.isArray(q?.options)?q.options:[]).map(o=>({id:String(o?.id||''),text:String(o?.text||'')})),
          selectedOptionIds:Array.isArray(q?.selectedOptionIds)?q.selectedOptionIds.map(String):[],
          writeInResponse:String(q?.writeInResponse||''),
          skipped:Boolean(q?.skipped)
        }))
      };
    }
    if(stepCase==='errorMessage'){
      const errObj=val.error||val||{};
      return {
        ...base,
        message:String(errObj.userErrorMessage||errObj.shortError||errObj.message||'').trim(),
        shortError:String(errObj.shortError||'').trim(),
        shouldShowUser:val.shouldShowUser!==false
      };
    }
    if(stepCase==='checkpoint'){
      return {
        ...base,
        checkpointIndex:protoNum(val.checkpointIndex,0),
        sessionSummary:clipMobileText(val.sessionSummary||'',4096),
        userIntent:clipMobileText(val.userIntent||'',2048),
        includedStepIndexStart:protoNum(val.includedStepIndexStart,0),
        includedStepIndexEnd:protoNum(val.includedStepIndexEnd,0)
      };
    }
    if(stepCase==='generic'){
      const rInfo=val.result?.stepRenderInfo||{};
      const extracted=extractGenericRenderInfo(rInfo);
      const toolName=String(item?.metadata?.toolCall?.name||extracted.title||'tool').trim();
      const rawOut=String(val.result?.result||'');
      const md=clipMobileText(extracted.markdown,Math.min(16384,maxOutChars));
      const out=clipMobileText(rawOut||extracted.markdown,maxOutChars);
      return {
        ...base,
        toolName,
        title:extracted.title,
        ...(extracted.titlePrefix?{titlePrefix:extracted.titlePrefix}:{}),
        hidden:Boolean(rInfo.hidden),
        markdown:md,
        output:out,
        args:safeMobileJson(val.args||{},0),
        ...(extracted.agentRef?{agentRef:extracted.agentRef}:{})
      };
    }
    if(stepCase==='systemMessage'){
      return {
        ...base,
        eventType:String(val.eventType||''),
        message:clipMobileText(val.message||'',4096)
      };
    }
    return {
      ...base,
      toolName:String(item?.metadata?.toolCall?.name||stepCase||'step').trim(),
      raw:safeMobileJson(val,0)
    };
  }
  function mergeLiveSliceSteps(baseSteps,agentState){
    const slice=agentState?.trajectorySlice;
    const liveSteps=Array.isArray(slice?.stepsInSlice)?slice.stepsInSlice:null;
    if(!liveSteps||!liveSteps.length)return baseSteps;
    const baseSliceIdx=protoNum(slice?.stepsSlice?.startIndex,0);
    const merged=baseSteps.slice();
    const indexToPos=new Map();
    for(let i=0;i<merged.length;i++)indexToPos.set(stepNumericIndex(merged[i],i),i);
    for(let j=0;j<liveSteps.length;j++){
      const liveItem=liveSteps[j];
      if(!liveItem)continue;
      const idx=stepNumericIndex(liveItem,baseSliceIdx+j);
      const pos=indexToPos.get(idx);
      if(pos===undefined){
        indexToPos.set(idx,merged.length);
        merged.push(liveItem);
      }else{
        const cur=merged[pos];
        const curVal=cur?.step?.value||{};
        const liveVal=liveItem?.step?.value||{};
        const liveRicher=Boolean(
          liveItem.requestedInteraction&&!cur?.requestedInteraction
          ||liveItem.status!==cur?.status
          ||String(liveVal.response||'').length>String(curVal.response||'').length
          ||String(liveVal.thinking||'').length>String(curVal.thinking||'').length
          ||(Array.isArray(liveVal.toolCalls)?liveVal.toolCalls.length:0)>(Array.isArray(curVal.toolCalls)?curVal.toolCalls.length:0)
        );
        if(liveRicher)merged[pos]=liveItem;
      }
    }
    return merged;
  }
  function buildMobileChoices(cascadeId,catalog,selModel,summary,globalPermission){
    const choices=[];
    if(catalog.models.length){
      choices.push({
        kind:'model',
        selected:selModel.modelId||catalog.models[0].modelId,
        options:catalog.models.map(m=>({
          id:m.modelId,
          label:m.label,
          ...(m.description?{description:m.description}:{}),
          group:m.provider,
          groupLabel:m.providerLabel
        }))
      });
    }
    const group=catalog.modelGroups.find(g=>g.id===selModel.groupId);
    if(group&&group.efforts.length>1){
      choices.push({
        kind:'effort',
        selected:selModel.effort||group.defaultThinkingSuffix||group.efforts[0].id,
        options:group.efforts.map(e=>({id:e.id,label:e.label}))
      });
    }
    if(Array.isArray(selModel.contextWindowOptions)&&selModel.contextWindowOptions.length){
      choices.push({
        kind:'context',
        selected:selModel.contextWindow||selModel.contextWindowOptions[0].id,
        options:selModel.contextWindowOptions.map(c=>({
          id:c.id,
          label:c.label,
          ...(c.description?{description:c.description}:{})
        }))
      });
    }
    const effectivePerm=readEffectivePermission(cascadeId,summary,globalPermission);
    choices.push({
      kind:'permission',
      selected:effectivePerm,
      options:MOBILE_PERMISSION_PRESETS.map(p=>({
        id:p.id,
        label:p.label,
        description:p.description,
        ...(p.caution?{caution:true}:{})
      }))
    });
    choices.push({
      kind:'mode',
      selected:summary?.annotations?.planExecute?'plan':'agent',
      options:[
        {id:'agent',label:'Agent',description:'Execute directly and interactively'},
        {id:'plan',label:'Plan & Execute',description:'Draft an implementation plan before executing'}
      ]
    });
    return choices;
  }
  async function mobileReadSession(cascadeId,{window:windowSize,before}={}) {
    if(!validCascadeId(cascadeId))throw new Error('会话 ID 无效');
    const svc=getService();
    if(typeof svc?.getCascadeTrajectory!=='function')throw new Error('当前 Antigravity 客户端暂不支持读取会话轨迹');
    const globalPermission=await ensureGlobalPermissionPreset(svc);
    const data=await svc.getCascadeTrajectory({cascadeId});
    const traj=data?.trajectory||{};
    const trajectoryId=String(traj.trajectoryId||data?.trajectoryId||cascadeId);
    let agentState=resolveAgentProvider(cascadeId)?.getState?.()||null;
    if(!agentState)agentState=await fetchTransientAgentState(svc,cascadeId);
    const rawSteps=mergeLiveSliceSteps(Array.isArray(traj.steps)?traj.steps:[],agentState);
    const genMetas=[
      ...(Array.isArray(traj.generatorMetadata)?traj.generatorMetadata:[]),
      ...(Array.isArray(agentState?.trajectorySlice?.generatorMetadatasInSlice)?agentState.trajectorySlice.generatorMetadatasInSlice:[])
    ];
    const genMetaByStepIndex=new Map();
    for(const gm of genMetas){
      if(!gm||!Array.isArray(gm.stepIndices))continue;
      for(const idx of gm.stepIndices){
        const n=protoNum(idx,-1);
        if(n>=0)genMetaByStepIndex.set(n,gm);
      }
    }
    const subagentList=subagents(cascadeId);
    const subagentById=new Map(subagentList.map(s=>[s.id,s]));
    const normalizedSteps=rawSteps.map((st,idx)=>normalizeMobileStep(st,idx,genMetaByStepIndex,subagentById));
    const summary=store()?.getState?.()?.trajectorySummaries?.summaries?.[cascadeId]||null;
    const exec=executionState(cascadeId);
    const pendingInteraction=buildMobilePendingInteraction(rawSteps,trajectoryId,summary);
    const pendingPlan=pendingInteraction?null:detectMobilePendingPlan(normalizedSteps);
    const waiting=Boolean(pendingInteraction||exec?.live?.waiting||(exec?.waitingStepsCount||0)>0||(Array.isArray(summary?.waitingSteps)&&summary.waitingSteps.length>0));
    const running=isMobileMainSessionOwnRunning(summary,exec,data?.status);
    const backgroundActive=hasMobileBackgroundActivity(summary,exec);
    const status=waiting?'needsInput':running?'running':'idle';
    const lastNorm=normalizedSteps.at(-1)||null;
    const live={
      running,
      waiting,
      status,
      hasBackgroundActivity:backgroundActive,
      lastCase:exec?.live?.lastCase||lastNorm?.case||'',
      lastStatus:exec?.live?.lastStatus??lastNorm?.status??0,
      toolName:exec?.live?.toolName||lastNorm?.toolName||'',
      hasThinking:Boolean(exec?.live?.hasThinking||(lastNorm?.case==='plannerResponse'&&lastNorm.thinking)),
      hasResponse:Boolean(exec?.live?.hasResponse||(lastNorm?.case==='plannerResponse'&&lastNorm.text)),
      startedAtMs:lastNorm?.startedAtMs||lastNorm?.createdAtMs||0,
      progressSig:exec?.live?.progressSig||`${lastNorm?.stepIndex??-1}:${lastNorm?.status??0}:${normalizedSteps.length}`,
      errorText:String(exec?.live?.errorText||exec?.live?.genError||'').trim()
    };
    const catalog=buildMobileModelCatalog();
    const selModel=resolveSessionModelSelection(cascadeId,catalog,traj);
    const choices=buildMobileChoices(cascadeId,catalog,selModel,summary,globalPermission);
    const contextUsage=buildMobileContextUsage(agentState,cascadeId);
    const queueSnap=readMobileQueuedEntries(cascadeId,agentState);
    const queued=queueSnap.readable?queueSnap.entries.map(serializeMobileQueuedEntry):null;
    const rawDiffs=extractRawTrajectoryDiffs(agentState);
    const changes=buildMobileChangesList(cascadeId,rawDiffs);
    const runningBgTasks=await fetchMobileBackgroundTasksForCascade(svc,cascadeId);
    const tasks=buildMobileTasks(cascadeId,agentState,rawSteps,normalizedSteps,subagentList,runningBgTasks);
    let sliced=normalizedSteps;
    if(Number.isInteger(before)){
      sliced=sliced.filter(s=>s.stepIndex<before);
    }
    const totalBeforeWindow=sliced.length;
    if(Number.isInteger(windowSize)&&windowSize>0&&sliced.length>windowSize){
      sliced=sliced.slice(-windowSize);
    }
    const startOffset=totalBeforeWindow-sliced.length;
    return {
      ok:true,
      cascadeId,
      trajectoryId,
      status,
      live,
      totalSteps:normalizedSteps.length,
      startOffset,
      hasEarlier:startOffset>0,
      steps:sliced,
      pendingInteraction,
      pendingPlan,
      choices,
      contextUsage:contextUsage||null,
      queued,
      changes,
      tasks,
      subagents:subagentList
    };
  }
  function decodeMobileBase64(b64=''){
    const clean=String(b64||'').trim().replace(/^data:[^;,]+;base64,/i,'').replace(/\s+/g,'');
    if(!clean)return null;
    if(typeof atob==='function'){
      const bin=atob(clean);
      const out=new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);
      return out;
    }
    if(typeof Buffer==='function'){
      return new Uint8Array(Buffer.from(clean,'base64'));
    }
    return null;
  }
  function buildMobileMediaList(images){
    if(!Array.isArray(images)||!images.length)return [];
    const schemas=globalThis.__agyNativeBindings?.commonSchemas||(typeof I==='object'?I:null);
    const mediaSchema=schemas?.MediaSchema||null;
    const out=[];
    for(let i=0;i<images.length;i++){
      const img=images[i];
      if(!img||typeof img!=='object')continue;
      const mimeType=String(img.type||img.mimeType||'image/png').trim()||'image/png';
      const bytes=img.bytes instanceof Uint8Array?img.bytes:decodeMobileBase64(img.data||img.base64||'');
      if(!bytes||!bytes.length)continue;
      const ext=mimeType.split('/')[1]?.replace(/[^a-z0-9]/gi,'')||'png';
      const name=String(img.name||img.displayName||`image-${i+1}.${ext}`).trim();
      const init={mimeType,description:name,displayName:name,payload:{case:'inlineData',value:bytes}};
      out.push(mediaSchema&&typeof Wb==='function'?Wb(mediaSchema,init):init);
    }
    return out;
  }
  function resolveMobileMentionEntries(mentions,cascadeId){
    if(!Array.isArray(mentions)||!mentions.length)return [];
    const schemas=globalThis.__agyNativeBindings?.commonSchemas||(typeof I==='object'?I:null);
    const itemSchema=(typeof I==='object'&&I?.TextOrScopeItemSchema)||schemas?.TextOrScopeItemSchema||null;
    const csiSchema=schemas?.ContextScopeItemSchema||(typeof I==='object'&&I?.ContextScopeItemSchema)||null;
    const baseWsPath=fileUriToLocalPath(workspaceUri(cascadeId)||'').replace(/\\/g,'/').replace(/\/+$/,'');
    const seenUri=new Set();
    const out=[];
    for(const raw of mentions){
      const isObj=raw&&typeof raw==='object';
      const rawPath=String(isObj?(raw.uri||raw.path||''):raw||'').trim();
      if(!rawPath)continue;
      let uri='';
      if(/^file:\/\//i.test(rawPath))uri=rawPath;
      else if(/^\/|^[A-Za-z]:[\\/]/.test(rawPath))uri=localPathToFileUri(rawPath);
      else if(baseWsPath)uri=localPathToFileUri(`${baseWsPath}/${rawPath.replace(/^\/+/,'')}`);
      if(!uri||seenUri.has(uri))continue;
      seenUri.add(uri);
      const isDir=Boolean(isObj&&(raw.isDirectory||raw.kind==='directory'));
      const kind=isDir?'directory':'file';
      try{
        let csi=null;
        if(typeof Shd==='function'){
          csi=Shd(kind,uri);
        }else if(csiSchema&&typeof Wb==='function'){
          csi=Wb(csiSchema,{scopeItem:{case:kind,value:{absoluteUri:uri}}});
        }
        if(csi){
          const chunkInit={chunk:{case:'item',value:csi}};
          const item=itemSchema&&typeof Wb==='function'?Wb(itemSchema,chunkInit):chunkInit;
          const localPath=fileUriToLocalPath(uri);
          const normLocal=localPath.replace(/\\/g,'/');
          let relPath='';
          if(baseWsPath&&normLocal.startsWith(`${baseWsPath}/`)){
            relPath=normLocal.slice(baseWsPath.length+1);
          }
          const variants=[...new Set([rawPath,localPath,normLocal,relPath].filter(Boolean))];
          out.push({uri,localPath,relPath,rawPath,variants,item});
        }
      }catch{}
    }
    return out;
  }
  function buildMobileMessageItems(prompt,mentions,cascadeId,{mobileStyle=false}={}){
    const itemSchema=(typeof I==='object'&&I?.TextOrScopeItemSchema)||globalThis.__agyNativeBindings?.commonSchemas?.TextOrScopeItemSchema||null;
    const makeText=val=>{
      const init={chunk:{case:'text',value:val}};
      return itemSchema&&typeof Wb==='function'?Wb(itemSchema,init):init;
    };
    const entries=resolveMobileMentionEntries(mentions,cascadeId);
    const items=[];
    if(!prompt){
      for(const e of entries)items.push(e.item);
    }else if(!entries.length){
      items.push(makeText(prompt));
    }else{
      const tokens=[];
      for(const e of entries){
        for(const v of e.variants){
          tokens.push({token:`@"${v}"`,quoted:true,entry:e});
          tokens.push({token:`@${v}`,quoted:false,entry:e});
        }
      }
      tokens.sort((a,b)=>b.token.length-a.token.length);
      const consumed=new Set();
      const boundaryRe=/^$|[\s,.;:!?)\]}>'"，。；：！？】）]/;
      let cursor=0,lastEnd=0;
      while(cursor<prompt.length){
        const atIdx=prompt.indexOf('@',cursor);
        if(atIdx<0)break;
        let hit=null;
        for(const cand of tokens){
          if(!prompt.startsWith(cand.token,atIdx))continue;
          const end=atIdx+cand.token.length;
          if(!cand.quoted){
            const nextCh=prompt[end]||'';
            if(!boundaryRe.test(nextCh))continue;
          }
          hit={entry:cand.entry,start:atIdx,end};
          break;
        }
        if(hit){
          const before=prompt.slice(lastEnd,hit.start);
          if(before)items.push(makeText(before));
          if(!consumed.has(hit.entry.uri)||before.trim().length>0){
            items.push(hit.entry.item);
          }
          consumed.add(hit.entry.uri);
          lastEnd=hit.end;
          cursor=hit.end;
        }else{
          cursor=atIdx+1;
        }
      }
      const tail=prompt.slice(lastEnd);
      if(tail)items.push(makeText(tail));
      const remaining=entries.filter(e=>!consumed.has(e.uri));
      if(remaining.length){
        const lastItem=items[items.length-1];
        if(lastItem?.chunk?.case==='text'&&!/\s$/.test(String(lastItem.chunk.value||''))){
          items.push(makeText(' '));
        }
        for(const e of remaining)items.push(e.item);
      }
    }
    if(mobileStyle&&!/<system-reminder>/i.test(prompt)){
      const hintChunk=buildTailContextChunk(MOBILE_STYLE_REMINDER);
      if(hintChunk)items.push(hintChunk);
    }
    return {items,mentionCount:entries.length};
  }
  function applySelectedModelToCascadeConfig(cfg,cascadeId){
    if(!cfg||typeof cfg!=='object')return cfg;
    const ms=store()?.getState?.()?.modelSelection;
    const sel=ms?.byConversation?.[cascadeId]||ms?.default||null;
    const modelEnum=protoNum(sel?.model,0);
    const ctxWin=typeof sel?.contextWindow==='string'?sel.contextWindow:'';
    if(!modelEnum&&!ctxWin)return cfg;
    try{
      const next=(typeof tc==='function'&&typeof I==='object'&&I?.CascadeConfigSchema)?tc(I.CascadeConfigSchema,cfg):{...cfg};
      if(modelEnum>0){
        next.plannerConfig ||= (typeof Wb==='function'&&typeof I==='object'&&I?.CascadePlannerConfigSchema)?Wb(I.CascadePlannerConfigSchema,{}):{};
        next.plannerConfig.planModel=modelEnum;
        const schemas=globalThis.__agyNativeBindings?.commonSchemas||(typeof I==='object'?I:null);
        const moaInit={choice:{case:'model',value:modelEnum}};
        next.plannerConfig.requestedModel=(schemas?.ModelOrAliasSchema&&typeof Wb==='function')?Wb(schemas.ModelOrAliasSchema,moaInit):moaInit;
      }
      if(ctxWin){
        next.checkpointConfig=(typeof Wb==='function'&&typeof I==='object'&&I?.CheckpointConfigSchema)
          ?Wb(I.CheckpointConfigSchema,{...(next.checkpointConfig||{}),contextWindow:ctxWin})
          :{...(next.checkpointConfig||{}),contextWindow:ctxWin};
      }
      return next;
    }catch{return cfg;}
  }
  async function mobileSendMessage(cascadeId,{text='',images=[],mentions=[],now=false,mobileStyle=false}={}) {
    if(!validCascadeId(cascadeId))return {ok:false,cascadeId:String(cascadeId||''),error:'无效的会话 ID'};
    const prompt=String(text||'').trim();
    const hasImagesInput=Array.isArray(images)&&images.length>0;
    let mediaList=[];
    if(hasImagesInput){
      try{mediaList=buildMobileMediaList(images);}catch(err){
        return {ok:false,cascadeId,error:`图片附件解析失败: ${String(err?.message||err)}`};
      }
      if(!mediaList.length)return {ok:false,cascadeId,error:'图片附件数据为空或格式无效'};
    }
    if(!prompt&&!mediaList.length)return {ok:false,cascadeId,error:'消息内容不能为空'};
    if(now){
      await cancelInvocation(cascadeId);
      if(typeof setTimeout==='function')await new Promise(r=>setTimeout(r,120));
    }
    if(adapter.pendingEdit?.cascadeId===cascadeId)cancelEdit({restoreDraft:true});
    installRequestOverrides();
    const {items,mentionCount}=buildMobileMessageItems(prompt,mentions,cascadeId,{mobileStyle});
    const ctx=resolveMobileContexts(cascadeId,null,{strictChat:false});
    const sendRes=await sendMobileCascadeMessage(ctx,cascadeId,{
      items,
      media:mediaList,
      preferFallbackWithoutTemplate:true,
      unsupportedError:'当前窗口无法发送消息'
    });
    if(!sendRes.ok){
      return {ok:false,cascadeId,error:sendRes.error||'当前窗口无法发送消息'};
    }
    return {ok:true,cascadeId,imageCount:mediaList.length,mentionCount,interrupted:Boolean(now)};
  }
  function buildMobileInteractionProto(interactionCase,spec,stepVal,answer){
    const makeProto=(schemaName,init)=>{
      const schema=typeof I==='object'?I?.[schemaName]:null;
      return schema&&typeof Wb==='function'?Wb(schema,init):init;
    };
    const ans=answer&&typeof answer==='object'?answer:{};
    if(interactionCase==='askQuestion'){
      const cancelled=Boolean(ans.skipped||ans.cancelled);
      const specQuestions=Array.isArray(spec?.questions)?spec.questions:(Array.isArray(stepVal?.questions)?stepVal.questions:[]);
      const picks=Array.isArray(ans.picks)?ans.picks:null;
      const customResponses=Array.isArray(ans.responses)?ans.responses:null;
      const responses=specQuestions.map((q,idx)=>{
        const opts=Array.isArray(q?.options)?q.options:[];
        if(customResponses&&customResponses[idx]){
          const cr=customResponses[idx];
          return makeProto('AskQuestionEntrySchema',{
            question:String(q?.question||''),
            options:opts,
            isMultiSelect:Boolean(q?.isMultiSelect),
            selectedOptionIds:Array.isArray(cr.selectedOptionIds)?cr.selectedOptionIds.map(String):[],
            writeInResponse:String(cr.writeInResponse||''),
            skipped:Boolean(cr.skipped||cancelled)
          });
        }
        const picked=Array.isArray(picks?.[idx])?picks[idx].map(x=>String(x??'').trim()).filter(Boolean):[];
        const selectedOptionIds=[];
        const writeIns=[];
        for(const p of picked){
          const hit=opts.find(o=>String(o?.id||'')===p||String(o?.text||'')===p);
          if(hit&&hit.id)selectedOptionIds.push(String(hit.id));
          else if(hit&&hit.text)selectedOptionIds.push(String(hit.text));
          else writeIns.push(p);
        }
        return makeProto('AskQuestionEntrySchema',{
          question:String(q?.question||''),
          options:opts,
          isMultiSelect:Boolean(q?.isMultiSelect),
          selectedOptionIds,
          writeInResponse:writeIns.join(', '),
          skipped:cancelled||(!selectedOptionIds.length&&!writeIns.length&&Boolean(ans.skipEmpty))
        });
      });
      return {case:'askQuestion',value:makeProto('AskQuestionInteractionSchema',{responses,cancelled})};
    }
    const decision=String(ans.decision||'').trim();
    const decisionLower=decision.toLowerCase();
    const allow=decisionLower?!['deny','reject','cancel','no'].includes(decisionLower):ans.allow!==false;
    const isAlways=['allowalways','allow_always','always','allowsession','allow_session'].includes(decisionLower);
    const isOnce=['allowonce','allow_once','allow','once'].includes(decisionLower);
    const message=String(ans.message||ans.userDenyInstruction||'').trim();
    if(interactionCase==='permission'){
      let scope=0;
      if(allow){
        if(typeof ans.scope==='number')scope=ans.scope;
        else if(ans.scope==='global')scope=4;
        else if(ans.scope==='workspace')scope=3;
        else if(ans.scope==='project')scope=5;
        else if(ans.scope==='conversation'||decisionLower==='allowsession'||decisionLower==='allow_session')scope=2;
        else if(isOnce)scope=1;
        else if(isAlways){
          const filter=Array.isArray(spec?.approvalScopeFilter)?spec.approvalScopeFilter.map(s=>protoNum(s,0)):[];
          if(spec?.persistMatchesConversation)scope=2;
          else if(filter.length)scope=filter.find(s=>s===2||s===3||s===5||s===4)||1;
          else scope=2;
        }else scope=1;
      }
      const init={
        allow,
        scope,
        ...(!allow&&message?{userDenyInstruction:message}:{}),
        ...(typeof ans.editedTarget==='string'&&ans.editedTarget?{editedTarget:ans.editedTarget}:{})
      };
      if(allow&&isAlways&&spec?.suggestedPersistPattern&&protoNum(spec.persistSuggestionType,0)!==2){
        const grantsSchema=globalThis.__agyNativeBindings?.commonSchemas?.PermissionGrantsConfigSchema||null;
        const grantsInit={allow:[String(spec.suggestedPersistPattern)],deny:[],ask:[]};
        init.persistGrants=grantsSchema&&typeof Wb==='function'?Wb(grantsSchema,grantsInit):grantsInit;
      }
      return {case:'permission',value:makeProto('PermissionInteractionSchema',init)};
    }
    if(interactionCase==='runCommand'){
      const proposed=String(stepVal?.proposedCommandLine||stepVal?.commandLine||spec?.proposedCommandLine||'');
      const submitted=String(ans.editedCommand||ans.command||proposed);
      return {case:'runCommand',value:makeProto('CascadeRunCommandInteractionSchema',{confirm:allow,proposedCommandLine:proposed,submittedCommandLine:submitted})};
    }
    if(interactionCase==='filePermission'){
      const scope=allow?(isAlways?2:1):0;
      const uri=String(spec?.absolutePathUri||stepVal?.filePermissionRequest?.absolutePathUri||'');
      return {case:'filePermission',value:makeProto('FilePermissionInteractionSchema',{allow,scope,absolutePathUri:uri})};
    }
    if(interactionCase==='deploy'){
      return {case:'deploy',value:makeProto('CascadeDeployInteractionSchema',{cancel:!allow})};
    }
    if(interactionCase==='elicitation'){
      return {case:'elicitation',value:makeProto('ElicitationInteractionSchema',{action:allow?'accept':'decline',contentJson:String(ans.contentJson||message||'')})};
    }
    const confirmSchemaMap={
      mcp:'CascadeMcpInteractionSchema',
      approvalInteraction:'ApprovalInteractionSchema',
      sendCommandInput:'CascadeSendCommandInputInteractionSchema',
      readUrlContent:'CascadeReadUrlContentInteractionSchema',
      openBrowserUrl:'CascadeOpenBrowserUrlInteractionSchema',
      runExtensionCode:'CascadeRunExtensionCodeInteractionSchema',
      executeBrowserJavascript:'CascadeExecuteBrowserJavaScriptInteractionSchema',
      captureBrowserScreenshot:'CascadeCaptureBrowserScreenshotInteractionSchema',
      clickBrowserPixel:'CascadeClickBrowserPixelInteractionSchema',
      browserAction:'CascadeBrowserActionInteractionSchema',
      openBrowserSetup:'CascadeOpenBrowserSetupInteractionSchema',
      confirmBrowserSetup:'CascadeConfirmBrowserSetupInteractionSchema'
    };
    const schemaName=confirmSchemaMap[interactionCase];
    if(schemaName){
      return {case:interactionCase,value:makeProto(schemaName,{confirm:allow})};
    }
    return null;
  }
  async function mobileAnswerInteraction(cascadeId,{requestId='',answer=null}={}) {
    if(!validCascadeId(cascadeId))return {ok:false,error:'无效的会话 ID'};
    const svc=getService();
    if(typeof svc?.handleCascadeUserInteraction!=='function'){
      return {ok:false,unsupported:true,error:'当前 Antigravity 客户端不支持回复交互审批'};
    }
    if(typeof svc?.getCascadeTrajectory!=='function'){
      return {ok:false,unsupported:true,error:'当前 Antigravity 客户端不支持读取会话轨迹'};
    }
    const data=await svc.getCascadeTrajectory({cascadeId});
    const traj=data?.trajectory||{};
    const trajectoryId=String(traj.trajectoryId||data?.trajectoryId||cascadeId);
    const agentState=resolveAgentProvider(cascadeId)?.getState?.()||null;
    const rawSteps=mergeLiveSliceSteps(Array.isArray(traj.steps)?traj.steps:[],agentState);
    let wantedStepIndex=null;
    const reqParts=String(requestId||'').split(':');
    if(reqParts.length>=2&&/^\d+$/.test(reqParts[1]))wantedStepIndex=Number(reqParts[1]);
    let targetStep=null,targetStepIndex=-1;
    if(wantedStepIndex!=null){
      targetStep=rawSteps.find((s,idx)=>stepNumericIndex(s,idx)===wantedStepIndex)||null;
      if(targetStep)targetStepIndex=wantedStepIndex;
    }
    if(!targetStep){
      for(let i=rawSteps.length-1;i>=0;i--){
        const st=rawSteps[i];
        if(st?.requestedInteraction?.interaction?.case&&(st.status===9||st.status==='WAITING')){
          targetStep=st;
          targetStepIndex=stepNumericIndex(st,i);
          break;
        }
      }
    }
    if(!targetStep||!targetStep.requestedInteraction?.interaction?.case){
      return {ok:false,notFound:true,error:'当前没有等待回复的交互请求'};
    }
    const req=targetStep.requestedInteraction.interaction;
    const interactionCase=String(req.case||'');
    const interactionOneof=buildMobileInteractionProto(interactionCase,req.value||{},targetStep.step?.value||{},answer);
    if(!interactionOneof){
      return {ok:false,unsupported:true,error:`不支持的交互类型: ${interactionCase}`};
    }
    const payloadInit={trajectoryId,stepIndex:targetStepIndex,interaction:interactionOneof};
    const interactionProto=(typeof I==='object'&&I?.CascadeUserInteractionSchema&&typeof Wb==='function')
      ?Wb(I.CascadeUserInteractionSchema,payloadInit)
      :payloadInit;
    const optCtx=providers(pageSource()).find(p=>typeof p.value?.applyOptimisticInteraction==='function')?.value||null;
    let optHandle=null;
    try{optHandle=optCtx?.applyOptimisticInteraction?.(cascadeId,targetStepIndex,trajectoryId)||null;}catch{}
    try{
      await svc.handleCascadeUserInteraction(cascadeId,interactionProto);
      return {ok:true,cascadeId,trajectoryId,stepIndex:targetStepIndex,interactionCase};
    }catch(err){
      try{optHandle?.dispose?.();}catch{}
      return {ok:false,error:String(err?.message||err||'交互回复失败')};
    }
  }
  async function mobileStartPlan(cascadeId,{artifactUri=''}={}) {
    if(!validCascadeId(cascadeId))return {ok:false,error:'无效的会话 ID'};
    const exec=executionState(cascadeId);
    const summary=store()?.getState?.()?.trajectorySummaries?.summaries?.[cascadeId]||null;
    const isWaiting=Boolean(exec?.live?.waiting||(exec?.waitingStepsCount||0)>0||(Array.isArray(summary?.waitingSteps)&&summary.waitingSteps.length>0));
    const isRunning=Boolean(!isWaiting&&isMobileMainSessionOwnRunning(summary,exec));
    if(isRunning)return {ok:false,busy:true,error:'当前会话仍在执行中'};
    let targetUri=String(artifactUri||'').trim();
    if(!targetUri){
      const session=await mobileReadSession(cascadeId);
      targetUri=String(session?.pendingPlan?.artifactUri||'').trim();
    }
    if(!targetUri)return {ok:false,notFound:true,error:'当前没有待确认的计划'};
    const candidates=typeof document!=='undefined'?[
      ...(document.querySelectorAll?.('.surface-composer-card,[data-testid="agent-input-box"],[data-testid="user-input-step"]')||[]),
      pageSource()
    ].filter(Boolean):[];
    for(const el of candidates){
      const list=providers(el);
      const chatCtx=list.find(p=>typeof p.value?.sendMessage==='function')?.value;
      if(!chatCtx)continue;
      const ctxCid=chatCtx.cascadeContext?.state?.conversationId
        ||list.find(p=>typeof p.value?.cascadeId==='string')?.value?.cascadeId
        ||'';
      if(ctxCid===cascadeId){
        const res=await chatCtx.sendMessage({type:3,cascadeId,approvedArtifactUri:targetUri});
        if(res&&res.status==='failed')return {ok:false,error:String(res.error?.message||res.error||'启动计划失败')};
        return {ok:true,cascadeId,artifactUri:targetUri};
      }
    }
    const svc=getService();
    if(typeof svc?.sendUserCascadeMessage!=='function'){
      return {ok:false,unsupported:true,error:'当前 Antigravity 客户端不支持后台启动计划'};
    }
    const schemas=globalThis.__agyNativeBindings?.commonSchemas||(typeof I==='object'?I:null);
    const commentInit={artifactUri:targetUri,scope:{case:'fullFile',value:{}},approvalStatus:1,comment:''};
    const comment=schemas?.ArtifactCommentSchema&&typeof Wb==='function'?Wb(schemas.ArtifactCommentSchema,commentInit):commentInit;
    const tmpl=getRequestTemplate(cascadeId);
    const baseCfg=tmpl?.cascadeConfig||resolveBaseCascadeConfig();
    const cfg=baseCfg?applySelectedModelToCascadeConfig((typeof I==='object'&&I?.CascadeConfigSchema&&typeof Wb==='function')?Wb(I.CascadeConfigSchema,baseCfg):baseCfg,cascadeId):null;
    await svc.sendUserCascadeMessage({
      ...(tmpl?.metadata?{metadata:tmpl.metadata}:{}),
      ...(tmpl?.clientType!=null?{clientType:tmpl.clientType}:{}),
      ...(cfg?{cascadeConfig:cfg}:{}),
      cascadeId,
      items:[],
      media:[],
      artifactComments:[comment]
    });
    return {ok:true,cascadeId,artifactUri:targetUri};
  }
  async function mobileChoose(cascadeId,{kind='',option=''}={}) {
    const k=String(kind||'').trim().toLowerCase();
    const opt=String(option??'').trim();
    const st=store();
    const cid=validCascadeId(cascadeId)?cascadeId:'';
    if(k==='model'){
      if(!st?.dispatch)return {ok:false,unsupported:true,error:'当前客户端不支持切换模型'};
      const catalog=buildMobileModelCatalog();
      const target=findModelInCatalog(catalog,opt);
      if(!target||!target.enumValue)return {ok:false,error:`未找到可用模型: ${opt}`};
      st.dispatch({
        type:'modelSelection/modelPicked',
        payload:{...(cid?{conversationId:cid}:{}),model:target.enumValue}
      });
      return {ok:true,kind:'model',selected:target.modelId,label:target.label,enumValue:target.enumValue};
    }
    if(k==='effort'){
      if(!st?.dispatch)return {ok:false,unsupported:true,error:'当前客户端不支持切换思考强度'};
      const catalog=buildMobileModelCatalog();
      const cur=resolveSessionModelSelection(cid,catalog,null);
      const group=catalog.modelGroups.find(g=>g.id===cur.groupId);
      if(!group||!group.efforts.length)return {ok:false,unsupported:true,error:'当前模型不支持切换思考强度'};
      const lower=opt.toLowerCase();
      const match=group.efforts.find(e=>e.id.toLowerCase()===lower||e.label.toLowerCase()===lower);
      if(!match||!match.enumValue)return {ok:false,error:`不支持的思考强度: ${opt}`};
      st.dispatch({
        type:'modelSelection/modelPicked',
        payload:{...(cid?{conversationId:cid}:{}),model:match.enumValue}
      });
      return {ok:true,kind:'effort',selected:match.id,label:match.label,modelId:match.modelId,enumValue:match.enumValue};
    }
    if(k==='context'){
      const catalog=buildMobileModelCatalog();
      const cur=resolveSessionModelSelection(cid,catalog,null);
      const ctxOpts=Array.isArray(cur.contextWindowOptions)?cur.contextWindowOptions:[];
      const match=ctxOpts.find(c=>c.id.toLowerCase()===opt.toLowerCase()||c.label.toLowerCase()===opt.toLowerCase());
      if(match&&st?.dispatch&&cur.enumValue){
        st.dispatch({
          type:'modelSelection/modelPicked',
          payload:{...(cid?{conversationId:cid}:{}),model:cur.enumValue,contextWindow:match.id}
        });
        return {ok:true,kind:'context',selected:match.id,label:match.label};
      }
      const numVal=Number(opt);
      if([0,256000,500000,524288,1000000].includes(numVal)){
        if(typeof adapter.setContextLimit!=='function'){
          return {ok:false,unsupported:true,error:'当前未安装对话增强插件，暂不支持切换上下文压缩上限'};
        }
        adapter.setContextLimit(numVal);
        return {ok:true,kind:'context',selected:String(numVal),label:numVal?`${Math.round(numVal/1000)}k`:'Default'};
      }
      return {ok:false,unsupported:true,error:'当前模型不支持切换上下文窗口'};
    }
    if(k==='permission'){
      const presetEnum=MOBILE_PERMISSION_ID_TO_ENUM[opt.toLowerCase()];
      if(presetEnum===undefined)return {ok:false,error:`不支持的权限预设: ${opt}`};
      const canonicalId=MOBILE_PERMISSION_ENUM_TO_ID[presetEnum]||(presetEnum===0?readGlobalPermissionSync():opt);
      const convScoped=isConversationScopedPermissionsEnabled();
      const pref=settingsPrefStore();
      const svc=getService();
      if(cid&&(convScoped||(typeof pref?.setPrefValues!=='function'&&typeof svc?.updatePermissionSettings!=='function'))){
        const summary=st?.getState?.()?.trajectorySummaries?.summaries?.[cid]||null;
        const pid=summary?.trajectoryMetadata?.projectId||summary?.projectId||conversationProjectId(cid);
        const inherited=readProjectPermissionOverride(pid)||readGlobalPermissionSync();
        const annEnum=(presetEnum>0&&canonicalId===inherited)?0:presetEnum;
        await updateConversationAnnotations([cid],{permissionPreset:annEnum});
        return {ok:true,kind:'permission',selected:canonicalId,enumValue:presetEnum,scope:'conversation'};
      }
      let wroteGlobal=false;
      if(presetEnum>0&&typeof pref?.setPrefValues==='function'){
        await pref.setPrefValues(buildPrefPatchForPermission(presetEnum));
        wroteGlobal=true;
      }
      if(presetEnum>0&&typeof svc?.updatePermissionSettings==='function'){
        try{
          await svc.updatePermissionSettings({preset:presetEnum});
          wroteGlobal=true;
        }catch(err){
          if(!wroteGlobal)throw err;
        }
      }
      if(!wroteGlobal){
        if(cid){
          await updateConversationAnnotations([cid],{permissionPreset:presetEnum});
          return {ok:true,kind:'permission',selected:canonicalId,enumValue:presetEnum,scope:'conversation'};
        }
        return {ok:false,unsupported:true,error:'当前客户端不支持更新全局权限预设'};
      }
      cachedGlobalPermissionPreset=canonicalId||cachedGlobalPermissionPreset;
      cachedGlobalPermissionFetchedAt=Date.now();
      return {ok:true,kind:'permission',selected:cachedGlobalPermissionPreset||canonicalId,enumValue:presetEnum,scope:'global'};
    }
    if(k==='mode'){
      if(!cid)return {ok:false,error:'缺少有效的会话 ID'};
      const lower=opt.toLowerCase();
      if(!['agent','default','fast','plan','plan_execute'].includes(lower)){
        return {ok:false,unsupported:true,error:`不支持的模式: ${opt}`};
      }
      const planExecute=lower==='plan'||lower==='plan_execute';
      await updateConversationAnnotations([cid],{planExecute});
      return {ok:true,kind:'mode',selected:planExecute?'plan':'agent'};
    }
    return {ok:false,unsupported:true,error:`不支持的切换类型: ${k}`};
  }
  async function mobileMutateSession(cascadeId,action,payload={}) {
    const act=String(action||'').trim();
    const p=payload&&typeof payload==='object'?payload:{};
    if(act==='pinProject'){
      const projectId=String(p.projectId||cascadeId||'').trim();
      if(!projectId)return {ok:false,error:'项目 ID 无效'};
      const pinned=p.pinned!==false;
      const storage=providers(pageSource()).map(x=>x.value?.core?.storageService).find(s=>typeof s?.get==='function'&&typeof s?.store==='function')||null;
      if(!storage)return {ok:false,unsupported:true,error:'当前客户端不支持项目置顶存储'};
      const raw=persistedSidebarValue('pinnedProjectIds');
      const cur=Array.isArray(raw)?raw.filter(x=>typeof x==='string'):[];
      const next=pinned?(cur.includes(projectId)?cur:[...cur,projectId]):cur.filter(id=>id!==projectId);
      await Promise.resolve(storage.store('pinnedProjectIds',JSON.stringify(next)));
      refreshSidebarList();
      return {ok:true,action:'pinProject',projectId,pinned};
    }
    if(!validCascadeId(cascadeId))return {ok:false,error:'会话 ID 无效'};
    if(act==='rename'){
      const title=String(p.title||'').trim();
      if(!title)return {ok:false,error:'标题不能为空'};
      await updateConversationAnnotations([cascadeId],{title});
      return {ok:true,action:'rename',cascadeId,title};
    }
    if(act==='pin'){
      const pinned=p.pinned!==false;
      const summary=store()?.getState?.()?.trajectorySummaries?.summaries?.[cascadeId];
      const hasGroup=Boolean(summary?.annotations?.conversationGroupId);
      const patch=pinned&&hasGroup?{pinned:true,conversationGroupId:''}:{pinned};
      await updateConversationAnnotations([cascadeId],patch);
      return {ok:true,action:'pin',cascadeId,pinned};
    }
    if(act==='archive'){
      const archived=p.archived!==false;
      if(isBtwConversation(cascadeId)){
        await archiveBtwConversation(cascadeId,archived);
        return {ok:true,action:'archive',cascadeId,archived};
      }
      await updateConversationAnnotations([cascadeId],{archived});
      return {ok:true,action:'archive',cascadeId,archived};
    }
    if(act==='delete'){
      const res=await deleteConversations([cascadeId]);
      return {ok:Boolean(res?.ok),action:'delete',cascadeId,deletedCount:res?.deletedCount||0};
    }
    return {ok:false,unsupported:true,error:`不支持的会话操作: ${act}`};
  }
  let cachedMobileStepDecoder=null;
  function resolveMobileStepDecoder(){
    if(cachedMobileStepDecoder)return cachedMobileStepDecoder;
    const out={stepSchema:null,fromBinary:null,agentMessageDecoder:null};
    try{
      const bindings=globalThis.__agyNativeBindings||{};
      if(bindings.I?.StepSchema)out.stepSchema=bindings.I.StepSchema;
      const keys=Object.getOwnPropertyNames(globalThis);
      for(let i=0;i<keys.length;i++){
        const k=keys[i];
        if(k==='window'||k==='self'||k==='top'||k==='parent'||k==='frames'||k==='globalThis')continue;
        let v;
        try{v=globalThis[k];}catch{continue;}
        if(!v)continue;
        const t=typeof v;
        if(t==='object'){
          if(!out.stepSchema){
            try{
              const matchStep=s=>Boolean(s&&typeof s.typeName==='string'&&Array.isArray(s.fields)&&(s.typeName==='gemini_coder.Step'||s.typeName==='exa.gemini_coder_proto.Step'||s.typeName==='exa.cortex_pb.CortexStep'));
              if(matchStep(v))out.stepSchema=v;
              else if(matchStep(v.StepSchema))out.stepSchema=v.StepSchema;
            }catch{}
          }
        }else if(t==='function'){
          if(!out.fromBinary||!out.agentMessageDecoder){
            let src='';
            try{src=Function.prototype.toString.call(v);}catch{continue;}
            if(src.length>0&&src.length<600){
              if(!out.fromBinary&&src.length<260&&src.includes('.byteLength')&&src.includes('.message')&&src.includes('new ')){
                out.fromBinary=v;
              }else if(!out.agentMessageDecoder&&src.includes('stepPayload')&&src.includes('StepSchema')&&src.includes('userInput')){
                out.agentMessageDecoder=v;
              }
            }
          }
        }
        if(out.stepSchema&&out.fromBinary&&out.agentMessageDecoder)break;
      }
    }catch{}
    cachedMobileStepDecoder=out;
    return out;
  }
  function decodeAgentMessageStep(msg){
    if(!msg||typeof msg!=='object')return null;
    if(msg.step&&typeof msg.step==='object'&&Array.isArray(msg.step.items)){
      return {step:msg.step,metadata:msg.metadata||null};
    }
    const payload=msg.payload;
    if(payload?.case==='content'){
      const text=String(payload.value||'');
      return {step:{items:[{chunk:{case:'text',value:text}}],media:[],tags:[]},metadata:null};
    }
    if(payload?.case!=='stepPayload')return null;
    const rawVal=payload.value;
    if(rawVal&&typeof rawVal==='object'&&!(rawVal instanceof Uint8Array)){
      if(rawVal.step?.case==='userInput')return {step:rawVal.step.value,metadata:rawVal.metadata||null};
      if(Array.isArray(rawVal.items))return {step:rawVal,metadata:msg.metadata||null};
      return null;
    }
    if(!(rawVal instanceof Uint8Array)||!rawVal.length)return null;
    const dec=resolveMobileStepDecoder();
    if(dec.fromBinary&&dec.stepSchema){
      try{
        const decoded=dec.fromBinary(dec.stepSchema,rawVal);
        if(decoded?.step?.case==='userInput'){
          return {step:decoded.step.value,metadata:decoded.metadata||null};
        }
      }catch{}
    }
    if(dec.agentMessageDecoder){
      try{
        const userStep=dec.agentMessageDecoder(msg);
        if(userStep&&typeof userStep==='object')return {step:userStep,metadata:null};
      }catch{}
    }
    return null;
  }
  async function fetchTransientAgentState(svc,cascadeId,timeoutMs=350){
    if(isDisposed()||!cascadeId||typeof svc?.createAgentStateProviderForConvo!=='function')return null;
    let provider=null,sub=null,timer=null;
    try{
      provider=svc.createAgentStateProviderForConvo(cascadeId);
      if(!provider||typeof provider.getState!=='function')return null;
      const isPopulated=st=>Boolean(
        st&&(
          st.contextWindowUsage
          ||(Array.isArray(st.trajectorySlice?.stepsInSlice)&&st.trajectorySlice.stepsInSlice.length>0)
          ||(Array.isArray(st.pendingAgentMessages)&&st.pendingAgentMessages.length>0)
          ||(protoNum(st.status,0)>0)
        )
      );
      const initial=provider.getState();
      if(isPopulated(initial))return initial;
      await new Promise(resolve=>{
        let done=false;
        const finish=()=>{if(done)return;done=true;if(timer){clearTimeout(timer);timer=null;}resolve();};
        try{
          if(typeof provider.onDidChange==='function'){
            sub=provider.onDidChange(()=>{
              try{if(isPopulated(provider.getState()))finish();}catch{}
            });
          }
        }catch{}
        timer=setTimeout(finish,timeoutMs);
      });
      return provider.getState?.()||null;
    }catch{
      return null;
    }finally{
      if(timer)clearTimeout(timer);
      try{typeof sub==='function'?sub():sub?.dispose?.();}catch{}
      try{provider?.dispose?.();}catch{}
    }
  }
  function buildMobileContextUsage(agentState,cascadeId){
    const raw=agentState&&(!agentState.conversationId||agentState.conversationId===cascadeId)
      ?agentState.contextWindowUsage
      :null;
    const base=raw||liveContextUsage(cascadeId);
    if(!base)return null;
    const used=protoNum(base.estimatedTokensUsed,-1);
    const maxTokens=protoNum(base.maxContextTokens,0);
    if(used<0||maxTokens<=0)return null;
    const tokenGroups=(Array.isArray(base.tokenGroups)?base.tokenGroups:[])
      .filter(g=>typeof g?.name==='string'&&g.name.trim()&&protoNum(g.numTokens,-1)>=0)
      .map(g=>({
        name:g.name.trim(),
        type:protoNum(g.type,0),
        source:protoNum(g.source,0),
        numTokens:protoNum(g.numTokens,0)
      }));
    let compactAt=null;
    const configuredLimit=getContextLimit();
    if(configuredLimit>0){
      compactAt=configuredLimit;
    }else{
      const cc=getRequestTemplate(cascadeId)?.cascadeConfig?.checkpointConfig
        ||getRequestTemplate('')?.cascadeConfig?.checkpointConfig
        ||null;
      const threshold=protoNum(cc?.tokenThreshold,0)||protoNum(cc?.maxTokenLimit,0);
      if(threshold>0)compactAt=threshold;
    }
    const compactedAtStepIndices=(Array.isArray(agentState?.compactedAtStepIndices)?agentState.compactedAtStepIndices:[])
      .map(n=>protoNum(n,-1))
      .filter(n=>n>=0);
    return {
      estimatedTokensUsed:used,
      maxContextTokens:maxTokens,
      compactAt,
      estimatedAfterCompaction:Boolean(base.estimatedAfterCompaction),
      compactedAtStepIndices,
      tokenGroups
    };
  }
  function findMountedQueuedCard(cascadeId){
    if(typeof document==='undefined'||typeof document.querySelectorAll!=='function')return null;
    const cards=document.querySelectorAll('[data-testid="queued-messages-card"]');
    for(const card of cards){
      const st=queuedCardState(card);
      if(st&&st.cascadeId===cascadeId)return {card,state:st};
    }
    return null;
  }
  function readMobileQueuedEntries(cascadeId,agentState){
    const pendingList=Array.isArray(agentState?.pendingAgentMessages)?agentState.pendingAgentMessages:null;
    const byId=new Map();
    if(pendingList){
      for(const msg of pendingList){
        if(msg?.id)byId.set(String(msg.id),msg);
      }
    }
    const mounted=findMountedQueuedCard(cascadeId);
    if(mounted&&Array.isArray(mounted.state.entries)){
      const entries=[];
      for(const item of mounted.state.entries){
        const msgId=String(item?.msgId||'');
        if(!msgId)continue;
        const step=item?.step||{};
        if(Array.isArray(step.tags)&&step.tags.includes('rewind_request'))continue;
        const rawMsg=byId.get(msgId)||null;
        if(rawMsg?.hideFromUser)continue;
        entries.push({
          msgId,
          step,
          metadata:item?.metadata||null,
          deliveryStrategy:item?.deliveryStrategy!=null?protoNum(item.deliveryStrategy,0):protoNum(rawMsg?.deliveryStrategy,0),
          sentAt:protoTimestampMs(rawMsg?.timestamp)||protoTimestampMs(item?.metadata?.createdAt)||0
        });
      }
      return {readable:true,card:mounted.card,entries};
    }
    if(pendingList){
      const entries=[];
      for(const msg of pendingList){
        if(!msg||msg.hideFromUser)continue;
        const msgId=String(msg.id||'');
        if(!msgId)continue;
        const decoded=decodeAgentMessageStep(msg);
        if(!decoded?.step)continue;
        const step=decoded.step;
        if(Array.isArray(step.tags)&&step.tags.includes('rewind_request'))continue;
        entries.push({
          msgId,
          step,
          metadata:decoded.metadata||null,
          deliveryStrategy:protoNum(msg.deliveryStrategy,0),
          sentAt:protoTimestampMs(msg.timestamp)||protoTimestampMs(decoded.metadata?.createdAt)||0
        });
      }
      return {readable:true,card:null,entries};
    }
    return {readable:false,card:null,entries:[]};
  }
  function serializeMobileQueuedEntry(entry){
    const step=entry?.step||{};
    const items=Array.isArray(step.items)?step.items:[];
    const text=extractItemsPlainText(items);
    const mentions=[];
    for(const it of items){
      const sc=it?.chunk?.case==='item'?it.chunk.value?.scopeItem:null;
      if(sc&&(sc.case==='file'||sc.case==='directory')&&sc.value?.absoluteUri){
        mentions.push({kind:sc.case,uri:String(sc.value.absoluteUri),path:fileUriToLocalPath(sc.value.absoluteUri)});
      }
    }
    const images=(Array.isArray(step.media)?step.media:[]).map(m=>({
      mimeType:String(m?.mimeType||''),
      displayName:String(m?.displayName||m?.description||''),
      uri:String(m?.uri||''),
      sizeBytes:protoNum(m?.intrinsicMetadata?.sizeBytes,m?.payload?.case==='inlineData'?(m.payload.value?.length||0):0)
    })).filter(m=>m.mimeType||m.uri||m.displayName);
    return {
      id:String(entry?.msgId||''),
      text,
      images,
      mentions,
      sentAt:protoNum(entry?.sentAt,0),
      deliveryStrategy:protoNum(entry?.deliveryStrategy,0),
      clientMessageId:String(step.clientMessageId||'')
    };
  }
  function resolveMobileContexts(cascadeId,card=null,{strictChat=true}={}){
    const seen=new Set();
    const roots=[];
    const addRoot=el=>{if(el&&!seen.has(el)){seen.add(el);roots.push(el);}};
    addRoot(card);
    if(typeof document!=='undefined'&&typeof document.querySelectorAll==='function'){
      for(const el of document.querySelectorAll('.surface-composer-card,[data-testid="agent-input-box"],[data-testid="user-input-step"]'))addRoot(el);
    }
    addRoot(pageSource());
    let matchedChat=null,fallbackChat=null,opt=null,svcFromProv=null;
    const isChat=v=>typeof v?.sendMessage==='function'&&(!strictChat||Boolean(v.stepHandler||v.inputBoxRef||v.cascadeContext));
    for(const el of roots){
      const list=providers(el);
      if(!opt){
        opt=list.find(p=>typeof p.value?.applyOptimisticRemoveQueuedMessage==='function'&&typeof p.value?.resolveAgentMsgId==='function'&&typeof p.value?.cancelUnsentQueuedMessage==='function')?.value||null;
      }
      if(!svcFromProv){
        svcFromProv=list.find(p=>typeof p.value?.deleteAgentMessage==='function'||typeof p.value?.getRevertPreview==='function')?.value||null;
      }
      const chat=list.find(p=>isChat(p.value))?.value||null;
      if(chat){
        const ctxCid=chat.cascadeContext?.state?.conversationId
          ||list.find(p=>typeof p.value?.cascadeId==='string')?.value?.cascadeId
          ||'';
        if(ctxCid===cascadeId&&!matchedChat)matchedChat=chat;
        if(!fallbackChat&&!isNestedComposer(el))fallbackChat=chat;
      }
    }
    const svc=svcFromProv||getService();
    return {matchedChat,fallbackChat,opt,svc};
  }
  function resolveMobileCascadeConfigForSend(cascadeId){
    const tmpl=getRequestTemplate(cascadeId);
    try{
      const base=tmpl?.cascadeConfig||resolveBaseCascadeConfig();
      if(!base)return {tmpl,cfg:null};
      const wrapped=(typeof I==='object'&&I?.CascadeConfigSchema&&typeof Wb==='function')?Wb(I.CascadeConfigSchema,base):base;
      return {tmpl,cfg:applySelectedModelToCascadeConfig(wrapped,cascadeId)};
    }catch{
      return {tmpl,cfg:tmpl?.cascadeConfig||null};
    }
  }
  async function sendMobileCascadeMessage(ctx,cascadeId,{
    items=[],
    media=[],
    commentOverrides=null,
    deliveryStrategy,
    tags=null,
    source='',
    resend='',
    bypassHooks=false,
    preferFallbackWithoutTemplate=false,
    unsupportedError='当前窗口无法发送消息'
  }={}){
    const chatPayload={
      type:1,
      cascadeId,
      items,
      media,
      ...(source?{source}:{}),
      ...(resend?{resend}:{}),
      ...(commentOverrides?{commentOverrides}:{}),
      ...(deliveryStrategy!=null?{deliveryStrategy}:{}),
      ...(Array.isArray(tags)&&tags.length?{tags:[...tags]}:{})
    };
    const sendViaChat=async chat=>{
      const res=await chat.sendMessage(chatPayload);
      if(res&&typeof res==='object'&&res.status&&res.status!=='sent'){
        return {ok:false,error:String(res.error?.message||res.status)};
      }
      return {ok:true};
    };
    const execute=async ()=>{
      try{
        if(ctx.matchedChat)return await sendViaChat(ctx.matchedChat);
        const {tmpl,cfg}=resolveMobileCascadeConfigForSend(cascadeId);
        if(preferFallbackWithoutTemplate&&ctx.fallbackChat&&!tmpl?.cascadeConfig&&!tmpl?.metadata){
          return await sendViaChat(ctx.fallbackChat);
        }
        if(typeof ctx.svc?.sendUserCascadeMessage==='function'){
          const rpcPayload={
            ...(tmpl?.metadata?{metadata:tmpl.metadata}:{}),
            ...(tmpl?.clientType!=null?{clientType:tmpl.clientType}:{}),
            ...(cfg?{cascadeConfig:cfg}:{}),
            cascadeId,
            items,
            ...(media.length?{media}:{}),
            ...(commentOverrides?.artifactComments?.length?{artifactComments:commentOverrides.artifactComments}:{}),
            ...(commentOverrides?.fileDiffComments?.length?{fileDiffComments:commentOverrides.fileDiffComments}:{}),
            ...(commentOverrides?.fileComments?.length?{fileComments:commentOverrides.fileComments}:{}),
            ...(deliveryStrategy!=null?{deliveryStrategy}:{}),
            ...(Array.isArray(tags)&&tags.length?{tags:[...tags]}:{})
          };
          if(!preferFallbackWithoutTemplate||rpcPayload.metadata||rpcPayload.cascadeConfig||!ctx.fallbackChat){
            await ctx.svc.sendUserCascadeMessage(rpcPayload);
            return {ok:true};
          }
        }
        if(ctx.fallbackChat)return await sendViaChat(ctx.fallbackChat);
        return {ok:false,unsupported:true,error:unsupportedError};
      }catch(error){
        return {ok:false,error:String(error?.message||error)};
      }
    };
    return bypassHooks?withHookBypass(cascadeId,execute):execute();
  }
  async function deleteMobileQueuedEntry(ctx,cascadeId,entry){
    if(ctx.opt&&typeof ctx.svc?.deleteAgentMessage==='function'){
      return removeQueuedEntry({opt:ctx.opt,svc:ctx.svc},cascadeId,entry);
    }
    if(typeof ctx.svc?.deleteAgentMessage==='function'){
      if(String(entry?.msgId||'').startsWith('opt-')){
        return {ok:false,reason:'not_synced',error:'排队消息尚未同步到服务端'};
      }
      try{
        await ctx.svc.deleteAgentMessage({messageId:entry.msgId,recipient:cascadeId});
        return {ok:true};
      }catch(error){
        return {ok:false,reason:'delete_failed',error:String(error?.message||error)};
      }
    }
    return {ok:false,unsupported:true,reason:'unsupported',error:'当前 Antigravity 客户端不支持删除排队消息'};
  }
  async function dispatchMobileQueuedEntry(ctx,cascadeId,entry,{sendNow=false}={}){
    const step=entry?.step||{};
    return sendMobileCascadeMessage(ctx,cascadeId,{
      items:Array.isArray(step.items)?step.items:[],
      media:Array.isArray(step.media)?step.media:[],
      commentOverrides:{
        artifactComments:Array.isArray(step.artifactComments)?step.artifactComments:[],
        fileDiffComments:Array.isArray(step.fileDiffComments)?step.fileDiffComments:[],
        fileComments:Array.isArray(step.fileComments)?step.fileComments:[]
      },
      deliveryStrategy:sendNow
        ?1
        :(entry?.deliveryStrategy!=null&&entry.deliveryStrategy>0?entry.deliveryStrategy:undefined),
      tags:Array.isArray(step.tags)&&step.tags.length?step.tags:null,
      source:'inlineCard',
      resend:sendNow?'send-now':'reorder',
      bypassHooks:true,
      unsupportedError:'当前窗口无法重新发送排队消息'
    });
  }
  function queuedEntryText(entry){
    try{return String(extractItemsPlainText(entry?.step?.items)||'').slice(0,200);}catch{return '';}
  }
  async function enqueueEntriesWithRetry(entries,enqueueEntry){
    const lost=[];
    for(const entry of entries){
      // Retry in place so a transient error cannot put this message behind the following ones.
      if(!(await enqueueEntry(entry)).ok && !(await enqueueEntry(entry)).ok)lost.push(entry);
    }
    return lost;
  }
  async function reorderQueuedEntriesCore({entries,from,to,removeEntry,enqueueEntry}){
    const low=Math.min(from,to);
    const order=entries.slice();
    order.splice(to,0,order.splice(from,1)[0]);
    const tail=entries.slice(low);
    const next=order.slice(low);
    const removed=[];
    // Remove from the end so that a failure leaves the untouched head in place and the tail restorable in order.
    for(let index=tail.length-1;index>=0;index--){
      const res=await removeEntry(tail[index]);
      if(!res.ok){
        const lost=await enqueueEntriesWithRetry(removed.slice().reverse(),enqueueEntry);
        return {ok:false,reason:res.reason||'delete_failed',error:res.error||'',restored:lost.length===0,lost:lost.length,lostText:lost.map(queuedEntryText)};
      }
      removed.push(tail[index]);
    }
    const lost=await enqueueEntriesWithRetry(next,enqueueEntry);
    return lost.length
      ?{ok:false,reason:'send_failed',restored:false,lost:lost.length,lostText:lost.map(queuedEntryText)}
      :{ok:true,from,to};
  }
  async function mobileManageQueue(cascadeId,action,payload={}){
    if(isDisposed())return {ok:false,unsupported:true,error:'适配器已卸载'};
    if(!validCascadeId(cascadeId))return {ok:false,error:'无效的会话 ID'};
    const act=String(action||'').trim();
    const p=payload&&typeof payload==='object'?payload:{};
    if(!['cancelQueued','sendQueuedNow','moveQueued'].includes(act)){
      return {ok:false,unsupported:true,error:`不支持的队列操作: ${act}`};
    }
    const releaseQueueLock=acquireQueueLock(cascadeId);
    if(!releaseQueueLock){
      return {ok:false,busy:true,reason:'busy',cascadeId,error:'排队消息正在更新，请稍后重试'};
    }
    try{
      const svc=getService();
      let agentState=resolveAgentProvider(cascadeId)?.getState?.()||null;
      if(!agentState)agentState=await fetchTransientAgentState(svc,cascadeId);
      const snap=readMobileQueuedEntries(cascadeId,agentState);
      const ctx=resolveMobileContexts(cascadeId,snap.card);
      const canDelete=Boolean(typeof ctx.svc?.deleteAgentMessage==='function'||ctx.opt);
      const canSend=Boolean(ctx.matchedChat||typeof ctx.svc?.sendUserCascadeMessage==='function'||ctx.fallbackChat);
      if(act==='cancelQueued'){
        const id=String(p.id||'').trim();
        if(!id)return {ok:false,cancelled:false,cascadeId,error:'缺少排队消息 ID'};
        if(!canDelete)return {ok:false,unsupported:true,cancelled:false,cascadeId,id,error:'当前 Antigravity 客户端不支持取消排队消息'};
        const entry=snap.entries.find(e=>e.msgId===id)||null;
        if(snap.readable&&!entry){
          return {ok:false,notFound:true,cancelled:false,cascadeId,id,error:'未找到对应的排队消息'};
        }
        const res=await deleteMobileQueuedEntry(ctx,cascadeId,entry||{msgId:id});
        if(!res.ok){
          return {
            ok:false,
            cancelled:false,
            cascadeId,
            id,
            ...(res.unsupported?{unsupported:true}:{}),
            ...(res.reason==='busy'?{busy:true}:{}),
            error:res.error||res.reason||'取消排队消息失败'
          };
        }
        return {ok:true,cancelled:true,cascadeId,id};
      }
      if(act==='sendQueuedNow'){
        const id=String(p.id||'').trim();
        if(!id)return {ok:false,sent:false,cascadeId,error:'缺少排队消息 ID'};
        if(!snap.readable)return {ok:false,unsupported:true,sent:false,cascadeId,id,error:'当前无法读取该会话的排队消息'};
        if(!canDelete||!canSend)return {ok:false,unsupported:true,sent:false,cascadeId,id,error:'当前 Antigravity 客户端不支持立即发送排队消息'};
        const entry=snap.entries.find(e=>e.msgId===id)||null;
        if(!entry)return {ok:false,notFound:true,sent:false,cascadeId,id,error:'未找到对应的排队消息'};
        const delRes=await deleteMobileQueuedEntry(ctx,cascadeId,entry);
        if(!delRes.ok){
          return {
            ok:false,
            sent:false,
            cascadeId,
            id,
            ...(delRes.unsupported?{unsupported:true}:{}),
            ...(delRes.reason==='busy'?{busy:true}:{}),
            error:delRes.error||delRes.reason||'移除排队消息失败'
          };
        }
        const exec=executionState(cascadeId);
        const summary=store()?.getState?.()?.trajectorySummaries?.summaries?.[cascadeId]||null;
        const isBusy=isMobileMainSessionOwnRunning(summary,exec);
        if(isBusy){
          await cancelInvocation(cascadeId);
          if(typeof setTimeout==='function')await new Promise(r=>setTimeout(r,120));
        }
        const sendRes=await dispatchMobileQueuedEntry(ctx,cascadeId,entry,{sendNow:true});
        if(!sendRes.ok){
          const restoreRes=await dispatchMobileQueuedEntry(ctx,cascadeId,entry,{sendNow:false});
          return {
            ok:false,
            sent:false,
            cascadeId,
            id,
            restored:Boolean(restoreRes.ok),
            error:sendRes.error||'立即发送排队消息失败'
          };
        }
        return {ok:true,sent:true,cascadeId,id};
      }
      // moveQueued
      if(!snap.readable)return {ok:false,unsupported:true,cascadeId,error:'当前无法读取该会话的排队消息'};
      if(!canDelete||!canSend)return {ok:false,unsupported:true,cascadeId,error:'当前 Antigravity 客户端不支持调整排队顺序'};
      const count=snap.entries.length;
      let from=-1;
      if(p.id!=null&&String(p.id).trim()){
        const id=String(p.id).trim();
        from=snap.entries.findIndex(e=>e.msgId===id);
        if(from<0)return {ok:false,notFound:true,cascadeId,id,error:'未找到对应的排队消息'};
      }else if(Number.isInteger(p.from)){
        from=p.from;
      }
      const to=Number.isInteger(p.index)?p.index:(Number.isInteger(p.to)?p.to:-1);
      if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=count||to>=count){
        return {ok:false,reason:'invalid',cascadeId,error:'排队调整位置无效'};
      }
      if(from===to)return {ok:true,noop:true,cascadeId,from,to};
      const moveRes=await reorderQueuedEntriesCore({
        entries:snap.entries,
        from,
        to,
        removeEntry:entry=>deleteMobileQueuedEntry(ctx,cascadeId,entry),
        enqueueEntry:entry=>dispatchMobileQueuedEntry(ctx,cascadeId,entry)
      });
      if(!moveRes.ok){
        return {
          ...moveRes,
          cascadeId,
          ...(moveRes.reason==='busy'?{busy:true}:{}),
          error:moveRes.error||(moveRes.reason==='send_failed'?'部分排队消息重排后回写失败':moveRes.reason||'排队消息重排失败')
        };
      }
      return {ok:true,cascadeId,from,to};
    }finally{
      releaseQueueLock();
    }
  }
  async function mobileRewindPlan(cascadeId,stepIndex){
    if(isDisposed())return {ok:false,unsupported:true,error:'适配器已卸载'};
    if(!validCascadeId(cascadeId))return {ok:false,error:'无效的会话 ID'};
    if(!Number.isInteger(stepIndex)||stepIndex<0)return {ok:false,error:'无效的步骤索引'};
    const revertToStepIndex=stepIndex-1;
    const ctx=resolveMobileContexts(cascadeId);
    const hasHandlerPreview=typeof ctx.matchedChat?.stepHandler?.getRevertPreviews==='function';
    const hasSvcPreview=typeof ctx.svc?.getRevertPreview==='function';
    if(!hasHandlerPreview&&!hasSvcPreview){
      return {ok:false,unsupported:true,cascadeId,stepIndex,error:'当前 Antigravity 客户端不支持回退预览'};
    }
    try{
      const rawPreviews=hasHandlerPreview
        ?await ctx.matchedChat.stepHandler.getRevertPreviews(cascadeId,revertToStepIndex)
        :await ctx.svc.getRevertPreview(cascadeId,revertToStepIndex);
      const files=(Array.isArray(rawPreviews)?rawPreviews:[]).map(item=>{
        const uri=String(item?.fileUri||item?.uri||'').trim();
        const actionNum=protoNum(item?.actionType,0);
        const action=actionNum===2?'create':actionNum===3?'delete':'modify';
        let additions=0,deletions=0;
        const lines=Array.isArray(item?.diff?.lines)?item.diff.lines:[];
        for(const line of lines){
          const lt=protoNum(line?.type,0);
          if(lt===1)additions++;
          else if(lt===2)deletions++;
        }
        return {
          uri,
          path:fileUriToLocalPath(uri||item?.path||''),
          action,
          outcome:'restore',
          additions,
          deletions
        };
      }).filter(f=>f.path||f.uri);
      return {
        ok:true,
        cascadeId,
        stepIndex,
        revertToStepIndex,
        canRevertFiles:true,
        conversationOnlySupported:true,
        files
      };
    }catch(error){
      return {ok:false,cascadeId,stepIndex,error:String(error?.message||error||'获取回退预览失败')};
    }
  }
  async function mobileEditMessage(cascadeId,{stepIndex,text='',images,mentions=[],revertFiles=false,mobileStyle=false}={}){
    if(isDisposed())return {ok:false,unsupported:true,error:'适配器已卸载'};
    if(!validCascadeId(cascadeId))return {ok:false,error:'无效的会话 ID'};
    if(!Number.isInteger(stepIndex)||stepIndex<0)return {ok:false,error:'无效的步骤索引'};
    const ctx=resolveMobileContexts(cascadeId);
    const hasHandlerRevert=typeof ctx.matchedChat?.stepHandler?.revertToIndex==='function';
    const hasSvcRevert=typeof ctx.svc?.revertToCascadeStep==='function';
    if(!hasHandlerRevert&&!hasSvcRevert){
      return {ok:false,unsupported:true,cascadeId,stepIndex,error:'当前 Antigravity 客户端不支持回退编辑历史消息'};
    }
    const canSend=Boolean(ctx.matchedChat||typeof ctx.svc?.sendUserCascadeMessage==='function'||ctx.fallbackChat);
    if(!canSend){
      return {ok:false,unsupported:true,cascadeId,stepIndex,error:'当前窗口无法重新发送编辑后的消息'};
    }
    const prompt=String(text||'').trim();
    let origUserStep=null;
    if(typeof ctx.svc?.getCascadeTrajectory==='function'){
      try{
        const data=await ctx.svc.getCascadeTrajectory({cascadeId});
        const steps=Array.isArray(data?.trajectory?.steps)?data.trajectory.steps:[];
        const hit=steps.find((s,idx)=>stepNumericIndex(s,idx)===stepIndex);
        if(hit?.step?.case==='userInput')origUserStep=hit.step.value||null;
      }catch{}
    }
    let mediaList=[];
    if(Array.isArray(images)){
      if(images.length){
        try{mediaList=buildMobileMediaList(images);}catch(err){
          return {ok:false,cascadeId,stepIndex,error:`图片附件解析失败: ${String(err?.message||err)}`};
        }
        if(!mediaList.length)return {ok:false,cascadeId,stepIndex,error:'图片附件数据为空或格式无效'};
      }
    }else if(images===undefined&&Array.isArray(origUserStep?.media)&&origUserStep.media.length){
      try{
        mediaList=await hydrateMedia(origUserStep.media,ctx.matchedChat?.stepHandler);
      }catch{
        mediaList=origUserStep.media.slice();
      }
    }
    if(!prompt&&!mediaList.length){
      return {ok:false,cascadeId,stepIndex,error:'编辑后的消息内容不能为空'};
    }
    const exec=executionState(cascadeId);
    const summary=store()?.getState?.()?.trajectorySummaries?.summaries?.[cascadeId]||null;
    const isBusy=Boolean(isMobileMainSessionOwnRunning(summary,exec)||exec?.live?.waiting||(exec?.waitingStepsCount||0)>0||(Array.isArray(summary?.waitingSteps)&&summary.waitingSteps.length>0));
    if(isBusy){
      await cancelInvocation(cascadeId);
      if(typeof setTimeout==='function')await new Promise(r=>setTimeout(r,120));
    }
    if(adapter.pendingEdit?.cascadeId===cascadeId)cancelEdit({restoreDraft:true});
    installRequestOverrides();
    const {items,mentionCount}=buildMobileMessageItems(prompt,mentions,cascadeId,{mobileStyle});
    const commentOverrides={
      artifactComments:Array.isArray(origUserStep?.artifactComments)?origUserStep.artifactComments:[],
      fileDiffComments:Array.isArray(origUserStep?.fileDiffComments)?origUserStep.fileDiffComments:[],
      fileComments:Array.isArray(origUserStep?.fileComments)?origUserStep.fileComments:[]
    };
    const revertToStepIndex=stepIndex-1;
    const conversationOnly=!revertFiles;
    let optRevert=null;
    try{optRevert=ctx.opt?.applyOptimisticRevert?.(cascadeId,revertToStepIndex)||null;}catch{}
    try{
      const revertRes=hasHandlerRevert
        ?await ctx.matchedChat.stepHandler.revertToIndex(cascadeId,revertToStepIndex,{conversationOnly})
        :await ctx.svc.revertToCascadeStep(cascadeId,revertToStepIndex,undefined,conversationOnly);
      if(revertRes?.sentAsPrompt){
        try{optRevert?.dispose?.();}catch{}
      }
    }catch(error){
      try{optRevert?.dispose?.();}catch{}
      return {ok:false,cascadeId,stepIndex,revertToStepIndex,error:String(error?.message||error||'回退会话失败')};
    }
    const sendRes=await sendMobileCascadeMessage(ctx,cascadeId,{
      items,
      media:mediaList,
      commentOverrides,
      resend:'edit',
      unsupportedError:'重发消息失败'
    });
    if(!sendRes.ok){
      return {ok:false,cascadeId,stepIndex,revertToStepIndex,reverted:true,error:sendRes.error||'重发消息失败'};
    }
    return {
      ok:true,
      cascadeId,
      replacedStepIndex:stepIndex,
      revertToStepIndex,
      revertedFiles:Boolean(revertFiles),
      imageCount:mediaList.length,
      mentionCount
    };
  }
  function quotaWindowMinutes(win,bucketId=''){
    const raw=String(win||bucketId||'').trim().toLowerCase();
    if(!raw)return null;
    if(raw==='weekly'||raw.includes('week'))return 10080;
    if(raw==='daily'||raw.includes('daily'))return 1440;
    const hm=raw.match(/(\d+)\s*h(?:our)?/);
    if(hm)return Number(hm[1])*60;
    const dm=raw.match(/(\d+)\s*d(?:ay)?/);
    if(dm)return Number(dm[1])*1440;
    const mm=raw.match(/(\d+)\s*m(?:in)?/);
    if(mm)return Number(mm[1]);
    return null;
  }
  function parseQuotaGroupModels(description=''){
    const text=String(description||'');
    const m=text.match(/Models within this group:\s*([^\n]+)/i);
    if(!m)return [];
    return m[1].replace(/\.+\s*$/,'').split(',').map(s=>s.trim()).filter(Boolean);
  }
  function normalizeQuotaBucket(bucket){
    if(!bucket||typeof bucket!=='object')return null;
    const bucketId=String(bucket.bucketId||bucket.id||'').trim();
    const win=String(bucket.window||'').trim();
    const rawFrac=bucket.remaining?.case==='remainingFraction'
      ?Number(bucket.remaining.value)
      :(typeof bucket.remainingFraction==='number'?bucket.remainingFraction:null);
    const remainingFraction=rawFrac!=null&&Number.isFinite(rawFrac)
      ?Math.max(0,Math.min(1,rawFrac))
      :null;
    const left=remainingFraction!=null?Math.round(remainingFraction*100):null;
    const resetMs=protoTimestampMs(bucket.resetTime)||protoNum(bucket.resetTimeMs,0)||null;
    const minutes=quotaWindowMinutes(win,bucketId);
    return {
      bucketId,
      name:String(bucket.displayName||win||bucketId||'').trim(),
      window:win,
      minutes,
      left,
      remainingFraction,
      resets:resetMs,
      disabled:Boolean(bucket.disabled),
      description:String(bucket.description||'').trim()
    };
  }
  async function mobileGetQuota({force=false}={}){
    if(isDisposed())return {ok:false,unsupported:true,error:'适配器已卸载'};
    let cap={};
    try{cap=capabilities()||{};}catch{}
    const account={
      email:String(cap.email||''),
      name:String(cap.name||''),
      plan:String(cap.plan||cap.tier?.name||''),
      planId:String(cap.planId||cap.tier?.id||''),
      subscription:cap.subscription&&typeof cap.subscription==='object'?safeMobileJson(cap.subscription,0):null
    };
    let raw=null;
    try{
      raw=await retrieveUserQuotaSummary(Boolean(force));
    }catch(error){
      const msg=String(error?.message||error||'');
      const unsupported=/unavailable|不支持/i.test(msg);
      return {ok:false,...(unsupported?{unsupported:true}:{}),account,error:msg||'获取账号配额失败'};
    }
    const resp=raw?.response&&typeof raw.response==='object'?raw.response:(raw&&typeof raw==='object'?raw:{});
    const rawGroups=Array.isArray(resp.groups)?resp.groups:[];
    const groups=[];
    for(const g of rawGroups){
      if(!g||typeof g!=='object')continue;
      const displayName=String(g.displayName||g.name||'').trim();
      const description=String(g.description||'').trim();
      const buckets=(Array.isArray(g.buckets)?g.buckets:[]).map(normalizeQuotaBucket).filter(Boolean);
      const firstId=buckets[0]?.bucketId||'';
      const prefixId=firstId.includes('-')?firstId.split('-')[0]:'';
      const id=String(g.id||prefixId||displayName.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'default');
      groups.push({
        id,
        displayName,
        description,
        models:parseQuotaGroupModels(description),
        buckets
      });
    }
    if(!groups.length&&Array.isArray(resp.buckets)&&resp.buckets.length){
      const buckets=resp.buckets.map(normalizeQuotaBucket).filter(Boolean);
      if(buckets.length){
        groups.push({
          id:'default',
          displayName:account.plan||'Quota',
          description:String(resp.description||'').trim(),
          models:[],
          buckets
        });
      }
    }
    return {
      ok:true,
      fetchedAtMs:Date.now(),
      account,
      description:String(resp.description||'').trim(),
      groups
    };
  }
  const keptFileChanges=new Map();
  const mobileTaskMetaByCid=new Map();
  const mobileSubagentCache=new Map();
  const MOBILE_SUBAGENT_MAX_OUTPUT_CHARS=8192;
  let cachedGitDiscardSchema=null;
  function resolveGitDiscardSchema(){
    if(cachedGitDiscardSchema)return cachedGitDiscardSchema;
    try{
      const keys=Object.getOwnPropertyNames(globalThis);
      for(let i=0;i<keys.length;i++){
        const k=keys[i];
        if(k==='window'||k==='self'||k==='top'||k==='parent'||k==='frames'||k==='globalThis')continue;
        let v;
        try{v=globalThis[k];}catch{continue;}
        if(!v||typeof v!=='object')continue;
        try{
          if(v.typeName==='exa.language_server_pb.GitDiscardRequest'&&Array.isArray(v.fields)){
            cachedGitDiscardSchema=v;
            return v;
          }
        }catch{}
      }
    }catch{}
    return null;
  }
  function extractRawTrajectoryDiffs(agentState){
    const sec=Array.isArray(agentState?.accumulatedSections)
      ?agentState.accumulatedSections.find(s=>s?.key==='file_diffs')
      :null;
    if(sec&&Array.isArray(sec.items)&&sec.items.length){
      const fromSec=sec.items.map(it=>it?.renderInfo?.content?.case==='fileDiff'?it.renderInfo.content.value:null).filter(Boolean);
      if(fromSec.length)return fromSec;
    }
    return Array.isArray(agentState?.trajectoryFileDiffs)?agentState.trajectoryFileDiffs:[];
  }
  function diffChangeSignature(d){
    const lastIdx=protoNum(d?.lastTouchedStepIndex,-1);
    const modLen=typeof d?.modifiedContent==='string'?d.modifiedContent.length:0;
    const modTs=protoTimestampMs(d?.lastModifiedAt);
    return `${lastIdx}:${modLen}:${modTs}`;
  }
  function estimateDiffLineCounts(orig,mod){
    if(orig===mod)return {added:0,removed:0,kind:'modified'};
    const splitLines=s=>{
      if(!s)return [];
      const norm=String(s).replace(/\r\n/g,'\n');
      return (norm.endsWith('\n')?norm.slice(0,-1):norm).split('\n');
    };
    const a=splitLines(orig);
    const b=splitLines(mod);
    if(!a.length&&b.length)return {added:b.length,removed:0,kind:'added'};
    if(a.length&&!b.length)return {added:0,removed:a.length,kind:'deleted'};
    let start=0;
    const minLen=Math.min(a.length,b.length);
    while(start<minLen&&a[start]===b[start])start++;
    let endA=a.length-1,endB=b.length-1;
    while(endA>=start&&endB>=start&&a[endA]===b[endB]){endA--;endB--;}
    const freq=new Map();
    for(let i=start;i<=endA;i++)freq.set(a[i],(freq.get(a[i])||0)+1);
    let common=0;
    for(let j=start;j<=endB;j++){
      const c=freq.get(b[j])||0;
      if(c>0){common++;freq.set(b[j],c-1);}
    }
    const removed=Math.max(0,(endA-start+1)-common);
    const added=Math.max(0,(endB-start+1)-common);
    return {added,removed,kind:'modified'};
  }
  function buildMobileChangesList(cascadeId,rawDiffs){
    const keptMap=keptFileChanges.get(cascadeId)||null;
    const out=[];
    for(const d of Array.isArray(rawDiffs)?rawDiffs:[]){
      if(!d||typeof d!=='object')continue;
      if(d.isArtifactFile||d.isKnowledgeFile||d.isNoop)continue;
      const uri=String(d.uri||d.absoluteUri||d.fileUri||'').trim();
      const path=fileUriToLocalPath(uri||d.path||'');
      if(!uri&&!path)continue;
      const key=uri||localPathToFileUri(path);
      const sig=diffChangeSignature(d);
      if(keptMap&&keptMap.get(key)===sig)continue;
      let added=protoNum(d.additions??d.added,-1);
      let removed=protoNum(d.deletions??d.removed,-1);
      let kind=String(d.kind||'').trim();
      if((added<0||removed<0)&&(typeof d.originalContent==='string'||typeof d.modifiedContent==='string')){
        const orig=typeof d.originalContent==='string'?d.originalContent:'';
        const mod=typeof d.modifiedContent==='string'?d.modifiedContent:'';
        if(orig===mod&&d.firstTouchedStepIndex==null&&d.lastTouchedStepIndex==null)continue;
        const est=estimateDiffLineCounts(orig,mod);
        if(added<0)added=est.added;
        if(removed<0)removed=est.removed;
        if(!kind)kind=est.kind;
      }
      out.push({
        uri:key,
        path,
        added:Math.max(0,added<0?0:added),
        removed:Math.max(0,removed<0?0:removed),
        ...(kind&&kind!=='modified'?{kind}:{})
      });
    }
    return out;
  }
  function normalizeChangeTargetUri(rawPath,wsUri=''){
    const raw=String(rawPath||'').trim();
    if(!raw)return '';
    if(/^file:\/\//i.test(raw))return raw;
    if(/^\/|^[A-Za-z]:[\\/]/.test(raw))return localPathToFileUri(raw);
    const base=fileUriToLocalPath(wsUri||'').replace(/\\/g,'/').replace(/\/+$/,'');
    if(!base)return '';
    return localPathToFileUri(`${base}/${raw.replace(/^\/+/,'')}`);
  }
  async function mobileResolveChanges(cascadeId,action,{paths}={}){
    if(isDisposed())return {ok:false,unsupported:true,error:'适配器已卸载'};
    if(!validCascadeId(cascadeId))return {ok:false,error:'无效的会话 ID'};
    const act=String(action||'').trim().toLowerCase();
    if(act!=='keep'&&act!=='undo'){
      return {ok:false,unsupported:true,cascadeId,error:`不支持的变更审阅操作: ${act}`};
    }
    const svc=getService();
    const wsUri=workspaceUri(cascadeId)||'';
    let agentState=resolveAgentProvider(cascadeId)?.getState?.()||null;
    let rawDiffs=extractRawTrajectoryDiffs(agentState);
    if(!rawDiffs.length&&typeof svc?.getTrajectoryFileDiffs==='function'){
      try{
        const diffRes=await svc.getTrajectoryFileDiffs({conversationId:cascadeId});
        const list=Array.isArray(diffRes?.diffs)?diffRes.diffs:(Array.isArray(diffRes?.trajectoryFileDiffs)?diffRes.trajectoryFileDiffs:[]);
        if(list.length)rawDiffs=list;
      }catch{}
    }
    if(!rawDiffs.length&&!agentState){
      agentState=await fetchTransientAgentState(svc,cascadeId);
      rawDiffs=extractRawTrajectoryDiffs(agentState);
    }
    const diffByUri=new Map();
    for(const d of rawDiffs){
      if(!d||d.isArtifactFile||d.isKnowledgeFile||d.isNoop)continue;
      const u=String(d.uri||d.absoluteUri||d.fileUri||'').trim();
      if(u)diffByUri.set(u,d);
    }
    const requestedUris=[];
    const seenUri=new Set();
    const pushUri=u=>{
      const clean=String(u||'').trim();
      if(clean&&!seenUri.has(clean)){seenUri.add(clean);requestedUris.push(clean);}
    };
    if(Array.isArray(paths)&&paths.length){
      for(const p of paths){
        const u=normalizeChangeTargetUri(p,wsUri);
        if(u)pushUri(u);
      }
    }else{
      for(const u of diffByUri.keys())pushUri(u);
    }
    const resolvedPaths=requestedUris.map(u=>fileUriToLocalPath(u));
    if(act==='keep'){
      if(!requestedUris.length){
        return {ok:true,action:'keep',cascadeId,paths:[],resolvedCount:0,alreadyOnDisk:true,noop:true};
      }
      let keptMap=keptFileChanges.get(cascadeId);
      if(!keptMap){keptMap=new Map();keptFileChanges.set(cascadeId,keptMap);}
      for(const u of requestedUris){
        const d=diffByUri.get(u);
        keptMap.set(u,d?diffChangeSignature(d):'manual');
      }
      return {ok:true,action:'keep',cascadeId,paths:resolvedPaths,resolvedCount:resolvedPaths.length,alreadyOnDisk:true};
    }
    // act === 'undo'
    if(!requestedUris.length){
      return {ok:true,action:'undo',cascadeId,paths:[],resolvedCount:0,method:'noop',noop:true};
    }
    const canGitDiscard=Boolean(typeof svc?.gitDiscard==='function'&&wsUri);
    const canWriteRestore=typeof svc?.writeFile==='function';
    if(!canGitDiscard&&!canWriteRestore){
      return {ok:false,unsupported:true,action:'undo',cascadeId,error:'当前 Antigravity 客户端不支持撤销文件变更'};
    }
    let method='';
    let undoneUris=[];
    let gitErr=null;
    if(canGitDiscard){
      try{
        const schema=resolveGitDiscardSchema();
        const reqInit={workspaceUri:wsUri,conversationId:cascadeId,uris:requestedUris,unstagedOnly:true};
        const req=schema&&typeof Wb==='function'?Wb(schema,reqInit):reqInit;
        await svc.gitDiscard(req);
        method='gitDiscard';
        undoneUris=requestedUris.slice();
      }catch(err){
        gitErr=err;
      }
    }
    if(!undoneUris.length&&canWriteRestore){
      const restored=[];
      for(const u of requestedUris){
        const d=diffByUri.get(u);
        if(!d||typeof d.originalContent!=='string'||(d.originalContent===''&&!d.originalContentHash))continue;
        try{
          const enc=typeof TextEncoder!=='undefined'
            ?new TextEncoder().encode(d.originalContent)
            :(typeof Buffer!=='undefined'?new Uint8Array(Buffer.from(d.originalContent,'utf8')):null);
          if(!enc)continue;
          await svc.writeFile({uri:u,content:enc,overwrite:true});
          restored.push(u);
        }catch{}
      }
      if(restored.length){
        method='writeFileRestore';
        undoneUris=restored;
      }
    }
    if(!undoneUris.length){
      if(gitErr){
        return {ok:false,action:'undo',cascadeId,paths:resolvedPaths,error:String(gitErr?.message||gitErr||'撤销文件变更失败')};
      }
      return {ok:false,unsupported:true,action:'undo',cascadeId,paths:resolvedPaths,error:'未找到可安全还原的原始文件内容'};
    }
    const keptMap=keptFileChanges.get(cascadeId);
    if(keptMap){
      for(const u of undoneUris)keptMap.delete(u);
      if(!keptMap.size)keptFileChanges.delete(cascadeId);
    }
    const undonePaths=undoneUris.map(u=>fileUriToLocalPath(u));
    return {ok:true,action:'undo',cascadeId,paths:undonePaths,resolvedCount:undonePaths.length,method};
  }
  async function fetchMobileBackgroundTasksForCascade(svc,cascadeId){
    if(isDisposed()||typeof svc?.listBackgroundTasks!=='function')return [];
    let timer=null;
    try{
      const res=await Promise.race([
        Promise.resolve(svc.listBackgroundTasks({})).catch(()=>null),
        new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1500);})
      ]);
      const list=Array.isArray(res?.tasks)?res.tasks:[];
      return list.filter(item=>String(item?.conversationId||'')===cascadeId);
    }catch{
      return [];
    }finally{
      if(timer)clearTimeout(timer);
    }
  }
  function parseTaskStepIndexFromId(taskId=''){
    const m=/^(?:.*\/)?task-(\d+)$|^step__(\d+)$|^cmd:(\d+)$/.exec(String(taskId||'').trim());
    if(!m)return -1;
    const raw=m[1]??m[2]??m[3];
    const n=Number(raw);
    return Number.isInteger(n)&&n>=0?n:-1;
  }
  function tailMobileOutput(fullText,maxChars=MOBILE_MAX_OUTPUT_CHARS){
    const text=String(fullText??'');
    const offset=text.length;
    const truncated=offset>maxChars;
    return {text:truncated?text.slice(-maxChars):text,offset,truncated};
  }
  function extractRunCommandFullOutput(val){
    if(!val||typeof val!=='object')return '';
    const combined=val.combinedOutput?.full||val.combinedOutput?.truncated||val.combinedOutputSnapshot?.full||val.combinedOutputSnapshot?.truncated||'';
    if(combined)return String(combined);
    const stdout=val.stdoutOutput?.full||val.stdoutOutput?.truncated||val.stdout||val.stdoutBuffer||'';
    const stderr=val.stderrOutput?.full||val.stderrOutput?.truncated||val.stderr||val.stderrBuffer||'';
    return [stdout,stderr].filter(Boolean).join('\n');
  }
  function buildMobileTasks(cascadeId,agentState,rawSteps,normalizedSteps,subagentList,runningBgTasks=[]){
    const tasksById=new Map();
    const byStepIndex=new Map();
    const metaMap=new Map();
    const recordMeta=(id,meta)=>{
      if(!id)return;
      const prev=metaMap.get(id)||{};
      metaMap.set(id,{...prev,...meta});
    };
    const registerBgSnap=(snap,stepObj,isRunning)=>{
      if(!snap||typeof snap!=='object')return;
      const stepIdx=protoNum(snap.stepIndex,-1);
      const id=String(snap.taskId||(stepIdx>=0?`step__${stepIdx}`:'')).trim();
      if(!id)return;
      const toolName=String(snap.toolName||'').trim();
      const kind=(toolName==='run_command'||toolName==='runCommand'||stepObj?.step?.case==='runCommand')
        ?'command'
        :(toolName==='invoke_subagent'?'agent':'other');
      const cmdVal=stepObj?.step?.case==='runCommand'?stepObj.step.value:null;
      const command=String(cmdVal?.commandLine||cmdVal?.proposedCommandLine||'').trim();
      const description=String(snap.description||snap.toolSummary||command||toolName||'Background Task').trim().slice(0,200);
      const summary=String(snap.toolSummary||'').trim();
      const startedAt=protoTimestampMs(snap.startTime)||protoTimestampMs(stepObj?.metadata?.createdAt)||0;
      const logUri=String(snap.logUri||'').trim();
      const task={
        id,
        kind,
        description,
        status:isRunning?'running':'succeeded',
        startedAt,
        ...(stepObj?.metadata?.toolCall?.id?{toolUseId:String(stepObj.metadata.toolCall.id)}:{}),
        ...(command?{command}:{}),
        ...(summary?{summary}:{}),
        output:Boolean(logUri||cmdVal),
        stoppable:Boolean(isRunning&&stepIdx>=0)
      };
      tasksById.set(id,task);
      if(stepIdx>=0)byStepIndex.set(stepIdx,id);
      recordMeta(id,{
        kind,
        stepIndex:stepIdx,
        logUri,
        terminalId:String(cmdVal?.terminalId||''),
        commandId:String(cmdVal?.commandId||'')
      });
    };
    // 1. Live backgroundTasks from agentState + svc.listBackgroundTasks
    for(const item of Array.isArray(agentState?.backgroundTasks)?agentState.backgroundTasks:[]){
      registerBgSnap(item?.taskSnapshot,item?.step,true);
    }
    for(const item of Array.isArray(runningBgTasks)?runningBgTasks:[]){
      if(item?.task)registerBgSnap(item.task,null,true);
    }
    // 2. Completed background_tasks from accumulatedSections
    const bgSec=Array.isArray(agentState?.accumulatedSections)
      ?agentState.accumulatedSections.find(s=>s?.key==='background_tasks')
      :null;
    for(const item of Array.isArray(bgSec?.items)?bgSec.items:[]){
      const id=String(item?.id||'').trim();
      if(!id||tasksById.has(id))continue;
      const info=item?.renderInfo;
      if(!info)continue;
      const tv=info.content?.case==='taskView'?info.content.value:null;
      const logUri=String(tv?.logUri||'').trim();
      const stepIdx=parseTaskStepIndexFromId(id);
      const icon=String(info.icon||'');
      const failed=/error|fail|cancel|close/i.test(icon);
      const desc=String(tv?.header||info.label||'Background Task').trim().slice(0,200);
      const task={
        id,
        kind:'other',
        description:desc,
        status:failed?'failed':'succeeded',
        startedAt:0,
        ...(info.label&&info.label!==desc?{summary:String(info.label).trim()}:{}),
        output:Boolean(logUri),
        stoppable:false
      };
      tasksById.set(id,task);
      if(stepIdx>=0)byStepIndex.set(stepIdx,id);
      recordMeta(id,{kind:'other',stepIndex:stepIdx,logUri});
    }
    // 3. runCommand steps in trajectory (running + completed)
    const rawByIdx=new Map();
    for(let i=0;i<(Array.isArray(rawSteps)?rawSteps.length:0);i++){
      rawByIdx.set(stepNumericIndex(rawSteps[i],i),rawSteps[i]);
    }
    for(const st of Array.isArray(normalizedSteps)?normalizedSteps:[]){
      if(st?.case!=='runCommand')continue;
      const stepIdx=protoNum(st.stepIndex,-1);
      const rawStep=rawByIdx.get(stepIdx)||null;
      const cmdLine=String(st.commandLine||st.proposedCommandLine||'').trim();
      const toolUseId=String(rawStep?.metadata?.toolCall?.id||'').trim();
      const isRunning=[1,2,8,9,11].includes(st.status);
      const isFailed=!isRunning&&(st.status===6||st.status===7||st.status===12||st.userRejected||st.timedOut||(st.exitCode!=null&&st.exitCode!==0));
      const status=isRunning?'running':isFailed?'failed':'succeeded';
      const summary=isRunning
        ?'Running'
        :(st.timedOut?'Timed out':st.userRejected?'Rejected':(st.exitCode!=null?`exit ${st.exitCode}`:''));
      const existingId=stepIdx>=0?byStepIndex.get(stepIdx):null;
      if(existingId&&tasksById.has(existingId)){
        const cur=tasksById.get(existingId);
        cur.kind='command';
        if(cmdLine&&!cur.command)cur.command=cmdLine;
        if(toolUseId&&!cur.toolUseId)cur.toolUseId=toolUseId;
        if(st.startedAtMs&&!cur.startedAt)cur.startedAt=st.startedAtMs;
        if(st.output)cur.output=true;
        if(summary&&!cur.summary)cur.summary=summary;
        recordMeta(existingId,{kind:'command',stepIndex:stepIdx,terminalId:st.terminalId||'',commandId:st.commandId||''});
        continue;
      }
      const id=String(st.commandId||(stepIdx>=0?`cmd:${stepIdx}`:'')).trim();
      if(!id)continue;
      const task={
        id,
        kind:'command',
        description:(cmdLine||'Command').slice(0,200),
        status,
        startedAt:st.startedAtMs||st.createdAtMs||0,
        ...(toolUseId?{toolUseId}:{}),
        ...(cmdLine?{command:cmdLine}:{}),
        ...(summary?{summary}:{}),
        output:Boolean(st.output||st.commandId||st.terminalId||st.status===2||st.status===3||st.status===7),
        stoppable:Boolean(isRunning&&(stepIdx>=0||st.terminalId))
      };
      tasksById.set(id,task);
      if(stepIdx>=0)byStepIndex.set(stepIdx,id);
      recordMeta(id,{kind:'command',stepIndex:stepIdx,terminalId:st.terminalId||'',commandId:st.commandId||''});
    }
    // 4. Subagent tasks (strictly aligned: toolUseId === sub.id === AgentItem.id)
    const allSummaries=store()?.getState?.()?.trajectorySummaries?.summaries||{};
    for(const sub of Array.isArray(subagentList)?subagentList:[]){
      const id=String(sub?.id||'').trim();
      if(!id||tasksById.has(id))continue;
      const sum=allSummaries?.[id]||null;
      const cached=mobileSubagentCache.get(id)||null;
      const subStepCount=protoNum(sub.stepCount,0);
      const subModMs=protoNum(sub.lastModifiedAtMs,0);
      let taskStatus='';
      if(cached&&cached.stepCount===subStepCount&&(subModMs===0||cached.updatedAtMs===subModMs)){
        taskStatus=cached.status;
      }else{
        const stLower=String(sub.status||'').toLowerCase();
        const isRunning=Boolean(!sum?.killed&&(stLower==='running'||isRunningSubagentCascadeStatus(sum?.status)));
        const isFailed=Boolean(!isRunning&&(stLower==='failed'||stLower==='error'||sum?.status===5||sum?.hasError===true||protoNum(sum?.latestExecutorTerminationReason,0)===1));
        taskStatus=isRunning?'running':isFailed?'failed':'succeeded';
      }
      const isRunning=taskStatus==='running';
      const task={
        id,
        kind:'agent',
        description:String(cached?.description||sub.title||sub.role||sub.typeName||'Subagent').trim().slice(0,200),
        status:taskStatus,
        startedAt:protoNum(cached?.startedAtMs,protoNum(sub.createdAtMs,0)),
        toolUseId:id,
        ...(subStepCount?{summary:`${subStepCount} steps`}:{}),
        output:true,
        stoppable:isRunning
      };
      tasksById.set(id,task);
      recordMeta(id,{kind:'agent',agentId:id});
    }
    mobileTaskMetaByCid.set(cascadeId,metaMap);
    const list=[...tasksById.values()].filter(t=>t.status==='running');
    list.sort((a,b)=>(b.startedAt-a.startedAt)||a.id.localeCompare(b.id));
    return list;
  }
  async function readTextFromLogUri(svc,logUri){
    if(!logUri||typeof svc?.readFile!=='function')return null;
    try{
      const rf=await svc.readFile({uri:logUri});
      const content=rf?.content;
      if(content instanceof Uint8Array){
        return typeof TextDecoder!=='undefined'
          ?new TextDecoder('utf-8',{fatal:false}).decode(content)
          :(typeof Buffer!=='undefined'?Buffer.from(content).toString('utf8'):'');
      }
      if(typeof content==='string')return content;
      return '';
    }catch{
      return null;
    }
  }
  async function mobileReadTaskOutput(cascadeId,taskId){
    if(isDisposed())return {ok:false,unsupported:true,error:'适配器已卸载'};
    if(!validCascadeId(cascadeId))return {ok:false,error:'无效的会话 ID'};
    const tid=String(taskId||'').trim();
    if(!tid)return {ok:false,cascadeId,error:'缺少任务 ID'};
    const svc=getService();
    if(!svc)return {ok:false,unsupported:true,cascadeId,taskId:tid,error:'当前 Antigravity 服务不可用'};
    let agentState=resolveAgentProvider(cascadeId)?.getState?.()||null;
    const cachedMeta=mobileTaskMetaByCid.get(cascadeId)?.get(tid)||null;
    // 1. Check logUri from cached meta, agentState, or live listBackgroundTasks
    let logUri=cachedMeta?.logUri||'';
    if(!logUri&&agentState){
      const bgHit=(Array.isArray(agentState.backgroundTasks)?agentState.backgroundTasks:[])
        .find(x=>String(x?.taskSnapshot?.taskId||'')===tid);
      if(bgHit?.taskSnapshot?.logUri)logUri=String(bgHit.taskSnapshot.logUri);
      if(!logUri){
        const bgSec=(Array.isArray(agentState.accumulatedSections)?agentState.accumulatedSections:[])
          .find(s=>s?.key==='background_tasks');
        const secHit=(Array.isArray(bgSec?.items)?bgSec.items:[]).find(x=>String(x?.id||'')===tid);
        if(secHit?.renderInfo?.content?.case==='taskView'&&secHit.renderInfo.content.value?.logUri){
          logUri=String(secHit.renderInfo.content.value.logUri);
        }
      }
    }
    if(!logUri&&typeof svc.listBackgroundTasks==='function'){
      const bgList=await fetchMobileBackgroundTasksForCascade(svc,cascadeId);
      const hit=bgList.find(x=>String(x?.task?.taskId||'')===tid);
      if(hit?.task?.logUri)logUri=String(hit.task.logUri);
    }
    if(logUri){
      const logText=await readTextFromLogUri(svc,logUri);
      if(logText!==null){
        const res=tailMobileOutput(logText);
        return {ok:true,cascadeId,taskId:tid,...res};
      }
    }
    // 2. Check subagent trajectory output if taskId matches a subagent
    const subList=subagents(cascadeId);
    const subHit=subList.find(s=>s.id===tid)||(cachedMeta?.kind==='agent'&&validCascadeId(cachedMeta.agentId)?{id:cachedMeta.agentId}:null);
    if(subHit&&typeof svc.getCascadeTrajectory==='function'){
      try{
        const subData=await svc.getCascadeTrajectory({cascadeId:subHit.id});
        const subSteps=Array.isArray(subData?.trajectory?.steps)?subData.trajectory.steps:[];
        const parts=[];
        for(const st of subSteps){
          const c=st?.step?.case;
          const v=st?.step?.value||{};
          if(c==='plannerResponse'){
            const txt=String(v.modifiedResponse||v.response||'').trim();
            if(txt)parts.push(txt);
          }else if(c==='notifyUser'){
            const txt=String(v.notificationContent||v.message||'').trim();
            if(txt)parts.push(txt);
          }else if(c==='errorMessage'){
            const err=v.error||v;
            const txt=String(err.userErrorMessage||err.shortError||err.message||'').trim();
            if(txt)parts.push(`[Error] ${txt}`);
          }
        }
        const res=tailMobileOutput(parts.join('\n\n'));
        return {ok:true,cascadeId,taskId:tid,...res};
      }catch(error){
        return {ok:false,cascadeId,taskId:tid,error:String(error?.message||error||'读取子代理输出失败')};
      }
    }
    // 3. Check runCommand step in trajectory
    if(typeof svc.getCascadeTrajectory==='function'){
      try{
        if(!agentState)agentState=await fetchTransientAgentState(svc,cascadeId);
        const data=await svc.getCascadeTrajectory({cascadeId});
        const rawSteps=mergeLiveSliceSteps(Array.isArray(data?.trajectory?.steps)?data.trajectory.steps:[],agentState);
        const wantedStepIdx=cachedMeta?.stepIndex!=null&&cachedMeta.stepIndex>=0
          ?cachedMeta.stepIndex
          :parseTaskStepIndexFromId(tid);
        let matchedStep=null;
        for(let i=0;i<rawSteps.length;i++){
          const st=rawSteps[i];
          const idx=stepNumericIndex(st,i);
          if(st?.step?.case==='runCommand'){
            const val=st.step.value||{};
            if(String(val.commandId||'')===tid||(wantedStepIdx>=0&&idx===wantedStepIdx)){
              matchedStep=st;
              break;
            }
          }else if(wantedStepIdx>=0&&idx===wantedStepIdx){
            matchedStep=st;
          }
        }
        if(matchedStep){
          if(matchedStep.step?.case==='runCommand'){
            const full=extractRunCommandFullOutput(matchedStep.step.value);
            const res=tailMobileOutput(full);
            return {ok:true,cascadeId,taskId:tid,...res};
          }
          if(matchedStep.step?.case==='generic'){
            const full=String(matchedStep.step.value?.result?.result||matchedStep.step.value?.result?.stepRenderInfo?.markdown||'');
            const res=tailMobileOutput(full);
            return {ok:true,cascadeId,taskId:tid,...res};
          }
        }
      }catch(error){
        return {ok:false,cascadeId,taskId:tid,error:String(error?.message||error||'读取任务输出失败')};
      }
    }
    return {ok:false,notFound:true,cascadeId,taskId:tid,error:'未找到对应的任务或输出'};
  }
  async function mobileStopTask(cascadeId,{taskId='',agentId=''}={}){
    if(isDisposed())return {ok:false,unsupported:true,error:'适配器已卸载'};
    if(!validCascadeId(cascadeId))return {ok:false,error:'无效的会话 ID'};
    const tid=String(taskId||'').trim();
    const aid=String(agentId||'').trim();
    if(!tid&&!aid)return {ok:false,cascadeId,error:'缺少要停止的任务或子代理 ID'};
    const svc=getService();
    if(!svc)return {ok:false,unsupported:true,cascadeId,error:'当前 Antigravity 服务不可用'};
    // 1. Subagent stop path
    const subList=subagents(cascadeId);
    const targetSubId=aid||(subList.find(s=>s.id===tid)?.id||'');
    if(targetSubId){
      if(!validCascadeId(targetSubId))return {ok:false,cascadeId,error:'无效的子代理 ID'};
      if(typeof svc.cancelCascadeInvocation==='function'){
        try{
          await svc.cancelCascadeInvocation({cascadeId:targetSubId});
          return {ok:true,cascadeId,kind:'agent',agentId:targetSubId,stopped:true};
        }catch(err){
          if(typeof svc.forceStopCascadeTree==='function'){
            await svc.forceStopCascadeTree({cascadeId:targetSubId});
            return {ok:true,cascadeId,kind:'agent',agentId:targetSubId,stopped:true};
          }
          return {ok:false,cascadeId,kind:'agent',agentId:targetSubId,error:String(err?.message||err||'停止子代理失败')};
        }
      }
      if(typeof svc.forceStopCascadeTree==='function'){
        await svc.forceStopCascadeTree({cascadeId:targetSubId});
        return {ok:true,cascadeId,kind:'agent',agentId:targetSubId,stopped:true};
      }
      return {ok:false,unsupported:true,cascadeId,kind:'agent',agentId:targetSubId,error:'当前 Antigravity 客户端不支持停止子代理'};
    }
    // 2. Background task / command stop path
    const cachedMeta=mobileTaskMetaByCid.get(cascadeId)?.get(tid)||null;
    let stepIndex=cachedMeta?.stepIndex!=null&&cachedMeta.stepIndex>=0?cachedMeta.stepIndex:parseTaskStepIndexFromId(tid);
    let terminalId=String(cachedMeta?.terminalId||'');
    if(stepIndex<0){
      const agentState=resolveAgentProvider(cascadeId)?.getState?.()||null;
      const bgHit=(Array.isArray(agentState?.backgroundTasks)?agentState.backgroundTasks:[])
        .find(x=>String(x?.taskSnapshot?.taskId||'')===tid);
      if(bgHit?.taskSnapshot?.stepIndex!=null)stepIndex=protoNum(bgHit.taskSnapshot.stepIndex,-1);
    }
    if(stepIndex<0&&typeof svc.listBackgroundTasks==='function'){
      const bgList=await fetchMobileBackgroundTasksForCascade(svc,cascadeId);
      const hit=bgList.find(x=>String(x?.task?.taskId||'')===tid);
      if(hit?.task?.stepIndex!=null)stepIndex=protoNum(hit.task.stepIndex,-1);
    }
    if((stepIndex<0||!terminalId)&&typeof svc.getCascadeTrajectory==='function'){
      try{
        const data=await svc.getCascadeTrajectory({cascadeId});
        const steps=Array.isArray(data?.trajectory?.steps)?data.trajectory.steps:[];
        for(let i=0;i<steps.length;i++){
          const st=steps[i];
          if(st?.step?.case!=='runCommand')continue;
          const idx=stepNumericIndex(st,i);
          const val=st.step.value||{};
          if(String(val.commandId||'')===tid||(stepIndex>=0&&idx===stepIndex)){
            if(stepIndex<0)stepIndex=idx;
            if(!terminalId&&val.terminalId)terminalId=String(val.terminalId);
            break;
          }
        }
      }catch{}
    }
    if(stepIndex<0&&!terminalId){
      return {ok:false,notFound:true,cascadeId,taskId:tid,error:'未找到对应的运行中任务'};
    }
    if(stepIndex>=0&&typeof svc.cancelCascadeSteps==='function'){
      try{
        await svc.cancelCascadeSteps(cascadeId,[stepIndex]);
        if(terminalId&&typeof svc.closeTerminal==='function'){
          try{await svc.closeTerminal({terminalId,force:true});}catch{}
        }
        return {ok:true,cascadeId,kind:'command',taskId:tid,stepIndex,stopped:true};
      }catch(err){
        if(terminalId&&typeof svc.closeTerminal==='function'){
          try{
            await svc.closeTerminal({terminalId,force:true});
            return {ok:true,cascadeId,kind:'terminal',taskId:tid,terminalId,stopped:true};
          }catch{}
        }
        return {ok:false,cascadeId,taskId:tid,error:String(err?.message||err||'停止后台任务失败')};
      }
    }
    if(terminalId&&typeof svc.closeTerminal==='function'){
      try{
        await svc.closeTerminal({terminalId,force:true});
        return {ok:true,cascadeId,kind:'terminal',taskId:tid,terminalId,stopped:true};
      }catch(err){
        return {ok:false,cascadeId,taskId:tid,error:String(err?.message||err||'关闭终端任务失败')};
      }
    }
    return {ok:false,unsupported:true,cascadeId,taskId:tid,error:'当前 Antigravity 客户端不支持停止该任务'};
  }
  function isRunningSubagentCascadeStatus(status){
    if(status===2||status===3||status===4)return true;
    const s=String(status||'').trim().toUpperCase();
    return s==='RUNNING'||s==='WORKING'||s==='BUSY'||s==='CANCELING';
  }
  function isMobileMainSessionOwnRunning(summary,exec,trajDataStatus=0){
    if(summary?.killed)return false;
    return Boolean(
      isRunningSubagentCascadeStatus(summary?.status)
      ||isRunningSubagentCascadeStatus(trajDataStatus)
      ||isRunningSubagentCascadeStatus(exec?.status)
      ||Boolean(exec?.live?.inFlightStep)
    );
  }
  function hasMobileBackgroundActivity(summary,exec){
    if(summary?.killed)return false;
    return Boolean(
      summary?.notFullyIdle
      ||exec?.notFullyIdle
      ||summary?.hasRunningSubagents
      ||exec?.hasRunningSubagents
      ||(protoNum(summary?.backgroundTaskCount,0)>0)
      ||(protoNum(exec?.backgroundTaskCount,0)>0)
    );
  }
  function stripBlockquotePrefix(text=''){
    const raw=String(text||'').trim();
    if(!raw)return '';
    const lines=raw.split(/\r?\n/);
    const quotedCount=lines.filter(l=>/^>\s?/.test(l)).length;
    if(quotedCount>0&&quotedCount>=Math.ceil(lines.length*0.5)){
      return lines.map(l=>l.replace(/^>\s?/,'')).join('\n').trim();
    }
    return raw;
  }
  function clipSubagentOneLine(text='',max=80){
    const line=String(text||'').split(/\r?\n/).map(s=>s.trim()).find(Boolean)||'';
    const compact=line.replace(/\s+/g,' ').trim();
    if(!compact)return '';
    return compact.length<=max?compact:`${compact.slice(0,max-1)}...`;
  }
  function extractSubagentIdentity(sub,summary){
    const meta=summary?.trajectoryMetadata||{};
    const spec=meta.subagentSpec||{};
    const scriptName=String(meta.agentScript?.name||'').trim();
    const rawRole=String(spec.role||sub?.role||'').trim();
    const rawType=String(spec.typeName||sub?.typeName||'').trim();
    const roleMatch=/^Swarm Worker\s*\(([^)]+)\)$/i.exec(rawRole);
    const isSwarmWorker=rawType.toLowerCase()==='worker'||Boolean(roleMatch);
    const name=isSwarmWorker
      ?(scriptName||roleMatch?.[1]?.trim()||rawRole||String(sub?.id||'').slice(0,8))
      :(rawRole||scriptName||rawType||String(summary?.summary||sub?.title||'').trim()||String(sub?.id||'').slice(0,8));
    const agentType=isSwarmWorker?'Swarm Worker':(rawType||scriptName||'Subagent');
    const role=rawRole||(isSwarmWorker?`Swarm Worker (${name})`:name);
    const description=isSwarmWorker?`@${name}`:(rawRole||name||'Subagent');
    return {isSwarmWorker,name,role,agentType,description,spec};
  }
  function resolveMobileSubagentStatus(summary,trajData,rawSteps,agentState){
    const killed=Boolean(summary?.killed);
    const sumStatus=protoNum(summary?.status,0);
    const dataStatus=protoNum(trajData?.status,0);
    const trajStatus=protoNum(trajData?.trajectory?.status,0);
    const asStatus=protoNum(agentState?.status,0);
    const steps=Array.isArray(rawSteps)?rawSteps:[];
    let lastStep=null;
    let lastActiveStep=null;
    let passedLastPlanner=false;
    for(let i=steps.length-1;i>=0;i--){
      const s=steps[i];
      if(!s)continue;
      const c=String(s.step?.case||'');
      if(c==='systemMessage')continue;
      if(!lastStep)lastStep=s;
      if(!passedLastPlanner){
        const stNum=protoNum(s.status,0);
        if(stNum===1||stNum===2||stNum===8||stNum===9||stNum===11){
          const tn=String(s.metadata?.toolCall?.name||'').trim().toLowerCase();
          if(tn!=='swarm_wait'&&tn!=='schedule'){
            lastActiveStep=s;
          }
        }
        if(c==='plannerResponse')passedLastPlanner=true;
      }
      if(lastStep&&passedLastPlanner)break;
    }
    const lastStepCase=String(lastStep?.step?.case||'');
    const lastStepTool=String(lastStep?.metadata?.toolCall?.name||'').trim().toLowerCase();
    const lastStepStatus=protoNum(lastStep?.status,0);
    // A swarm worker parked on swarm_wait (done or waiting) with no other active step is idle/waiting, never running.
    const parkedOnSwarmWait=Boolean(
      lastStepTool==='swarm_wait'
      &&(lastStepStatus===3||lastStepStatus===9)
      &&!lastActiveStep
    );
    const hasRunningSignal=Boolean(
      !killed
      &&!parkedOnSwarmWait
      &&(
        isRunningSubagentCascadeStatus(sumStatus)
        ||isRunningSubagentCascadeStatus(dataStatus)
        ||isRunningSubagentCascadeStatus(trajStatus)
        ||isRunningSubagentCascadeStatus(asStatus)
        ||Boolean(summary?.notFullyIdle)
        ||Boolean(lastActiveStep)
      )
    );
    if(hasRunningSignal)return 'running';
    const sumTerm=protoNum(summary?.latestExecutorTerminationReason,0);
    const asTerm=protoNum(agentState?.executorMetadata?.terminationReason,0);
    const hasFailedSignal=Boolean(
      sumStatus===5
      ||dataStatus===5
      ||trajStatus===5
      ||summary?.hasError===true
      ||sumTerm===1
      ||asTerm===1
      ||(lastStepCase==='errorMessage'&&lastStepStatus!==5)
      ||(Boolean(summary?.interrupted)&&!killed)
    );
    if(hasFailedSignal)return 'failed';
    return 'succeeded';
  }
  function cleanSubagentAssignmentText(raw=''){
    let txt=String(raw||'').trim();
    if(!txt)return '';
    const msgMatch=/^\[Message\]\s+[^\n]*?\bcontent=([\s\S]*)$/i.exec(txt);
    if(msgMatch)txt=msgMatch[1].trim();
    if(/^\[(?:swarm|board)\]\s+/i.test(txt))return '';
    txt=txt.replace(/^You have just started\.\s*Your assignment\s*\([^)]*\):\s*/i,'').trim();
    return txt;
  }
  function extractSubagentPrompt(rawSteps,spec){
    const fromSpec=cleanSubagentAssignmentText(spec?.initialPrompt||'');
    if(fromSpec)return clipMobileText(fromSpec,4096);
    const steps=Array.isArray(rawSteps)?rawSteps:[];
    const limit=Math.min(steps.length,12);
    let fallbackUser='';
    for(let i=0;i<limit;i++){
      const st=steps[i];
      const c=String(st?.step?.case||'');
      const v=st?.step?.value||{};
      if(c==='systemMessage'){
        const rInfo=v.renderInfo||{};
        if(rInfo.hidden===true&&String(v.eventType||'')!=='agent_message')continue;
        const fromBlocks=extractGenericRenderInfo(rInfo).markdown;
        const cleaned=cleanSubagentAssignmentText(fromBlocks||v.message||'');
        if(cleaned)return clipMobileText(cleaned,4096);
      }else if(c==='userInput'&&!fallbackUser){
        const txt=cleanSubagentAssignmentText(extractItemsPlainText(v.items)||v.userResponse||'');
        if(txt)fallbackUser=txt;
      }
    }
    return clipMobileText(fallbackUser,4096);
  }
  function extractSubagentResult(rawSteps,status,isSwarmWorker){
    const steps=Array.isArray(rawSteps)?rawSteps:[];
    let lastError='',lastPost='',lastSend='',lastNotify='',lastPlanner='';
    for(let i=steps.length-1;i>=0;i--){
      const st=steps[i];
      const c=String(st?.step?.case||'');
      const v=st?.step?.value||{};
      if(c==='errorMessage'&&!lastError){
        const errObj=v.error||v||{};
        const msg=String(errObj.userErrorMessage||errObj.shortError||errObj.message||'').trim();
        if(msg)lastError=msg;
      }else if(c==='generic'){
        const tn=String(st?.metadata?.toolCall?.name||'').trim().toLowerCase();
        if(tn==='post_message'&&!lastPost){
          const rawArg=typeof v.args?.text==='string'?v.args.text.trim():'';
          const fromRender=stripBlockquotePrefix(extractGenericRenderInfo(v.result?.stepRenderInfo).markdown);
          const rawRes=typeof v.result?.result==='string'?v.result.result.trim():'';
          const txt=rawArg||fromRender||rawRes;
          if(txt)lastPost=txt;
        }else if(tn==='send_message'&&!lastSend){
          const rawArg=String(v.args?.message||v.args?.text||'').trim();
          const fromRender=stripBlockquotePrefix(extractGenericRenderInfo(v.result?.stepRenderInfo).markdown);
          const rawRes=typeof v.result?.result==='string'?v.result.result.trim():'';
          const txt=rawArg||fromRender||rawRes;
          if(txt)lastSend=txt;
        }
      }else if(c==='notifyUser'&&!lastNotify){
        const txt=String(v.notificationContent||v.message||'').trim();
        if(txt)lastNotify=txt;
      }else if(c==='plannerResponse'&&!lastPlanner){
        const txt=String(v.modifiedResponse||v.response||'').trim();
        if(txt)lastPlanner=txt;
      }
      if(status==='failed'&&lastError)break;
      if(isSwarmWorker&&lastPost)break;
      if(!isSwarmWorker&&lastSend)break;
    }
    if(status==='failed'&&lastError)return clipMobileText(lastError,4096);
    const chosen=isSwarmWorker
      ?(lastPost||lastSend||lastNotify||lastPlanner)
      :(lastSend||lastNotify||lastPlanner||lastPost);
    return clipMobileText(chosen,4096);
  }
  function extractSubagentActivity(rawSteps,status){
    const steps=Array.isArray(rawSteps)?rawSteps:[];
    const isRunning=status==='running';
    let lastTool='';
    let activity='';
    const baseName=p=>String(p||'').replace(/\\/g,'/').split('/').filter(Boolean).pop()||String(p||'');
    for(let i=steps.length-1;i>=0;i--){
      const st=steps[i];
      if(!st)continue;
      const c=String(st.step?.case||'');
      const v=st.step?.value||{};
      if(c==='systemMessage'||c==='checkpoint')continue;
      if(c==='generic'){
        const tn=String(st.metadata?.toolCall?.name||'').trim();
        const lower=tn.toLowerCase();
        if(lower==='update_focus')continue;
        if(!isRunning&&lower==='swarm_wait')continue;
        const rInfo=extractGenericRenderInfo(v.result?.stepRenderInfo);
        if(!lastTool&&tn)lastTool=tn;
        if(!activity){
          const summary=String(v.args?.toolSummary||rInfo.title||v.args?.CommandLine||'').trim();
          activity=clipSubagentOneLine(summary||tn,80);
        }
      }else if(c==='viewFile'){
        const p=fileUriToLocalPath(v.absolutePathUri||'');
        if(!lastTool)lastTool='read_file';
        if(!activity)activity=clipSubagentOneLine(`${isRunning?'Reading':'Read'} ${baseName(p)||'file'}`,80);
      }else if(c==='codeAction'||c==='writeToFile'||c==='proposeCode'||c==='fileChange'){
        const editRes=v.actionResult?.result?.case==='edit'?v.actionResult.result.value:null;
        const specVal=v.actionSpec?.spec?.value||{};
        const uri=String(editRes?.absoluteUri||specVal?.path?.absoluteUri||specVal?.file?.absoluteUri||v.targetFile||v.absolutePathUri||v.uri||'');
        const p=fileUriToLocalPath(uri);
        if(!lastTool)lastTool='edit_file';
        if(!activity)activity=clipSubagentOneLine(`${isRunning?'Editing':'Edited'} ${baseName(p)||'file'}`,80);
      }else if(c==='runCommand'){
        const cmd=String(st.metadata?.toolSummary||v.commandLine||v.proposedCommandLine||'').trim();
        if(!lastTool)lastTool='run_command';
        if(!activity)activity=clipSubagentOneLine(`${isRunning?'Running':'Ran'} ${cmd||'command'}`,80);
      }else if(c==='grepSearch'){
        if(!lastTool)lastTool='grep_search';
        if(!activity)activity=clipSubagentOneLine(`${isRunning?'Searching':'Searched'} ${v.query||''}`,80);
      }else if(c==='find'||c==='listDirectory'){
        const p=fileUriToLocalPath(v.searchDirectory||v.directoryPathUri||'');
        if(!lastTool)lastTool=c;
        if(!activity)activity=clipSubagentOneLine(`${isRunning?'Scanning':'Scanned'} ${baseName(p)||'workspace'}`,80);
      }else if(c==='mcpTool'){
        const tn=String(v.toolCall?.name||v.serverName||'mcp').trim();
        if(!lastTool)lastTool=tn;
        if(!activity)activity=clipSubagentOneLine(`${isRunning?'Calling':'Called'} ${tn}`,80);
      }else if(c==='plannerResponse'){
        const tcs=Array.isArray(v.toolCalls)?v.toolCalls:[];
        if(!lastTool&&tcs.length){
          const cand=[...tcs].reverse().find(tc=>tc?.name&&tc.name!=='update_focus'&&(isRunning||tc.name!=='swarm_wait'));
          if(cand?.name)lastTool=String(cand.name);
        }
        if(!activity){
          const resp=String(v.modifiedResponse||v.response||'').trim();
          const stNum=protoNum(st.status,0);
          if(resp)activity=clipSubagentOneLine(resp,80);
          else if(isRunning&&(stNum===8||stNum===2)&&v.thinking)activity='Thinking...';
        }
      }else if(c==='errorMessage'&&!activity){
        const errObj=v.error||v||{};
        activity=clipSubagentOneLine(errObj.userErrorMessage||errObj.shortError||errObj.message||'Error',80);
      }
      if(lastTool&&activity)break;
    }
    return {lastTool,activity};
  }
  function countSubagentToolUses(rawSteps){
    let count=0;
    for(const st of Array.isArray(rawSteps)?rawSteps:[]){
      const c=String(st?.step?.case||'');
      if(!c||c==='userInput'||c==='plannerResponse'||c==='systemMessage'||c==='checkpoint'||c==='errorMessage'||c==='notifyUser')continue;
      if(c==='generic'){
        const tn=String(st?.metadata?.toolCall?.name||'').trim().toLowerCase();
        if(tn==='update_focus'||st?.step?.value?.result?.stepRenderInfo?.hidden===true)continue;
      }
      count++;
    }
    return count;
  }
  function shouldKeepSubagentStepForMobile(st){
    const c=String(st?.step?.case||'');
    if(!c||c==='systemMessage')return false;
    if(c==='generic'){
      const tn=String(st?.metadata?.toolCall?.name||'').trim().toLowerCase();
      if(tn==='update_focus')return false;
      if(st?.step?.value?.result?.stepRenderInfo?.hidden===true)return false;
    }
    return true;
  }
  async function mobileReadSubagents(cascadeId,{maxSubagents=8,maxSteps=80,includeSteps=true,knownVersions={}}={}){
    if(isDisposed())return {ok:false,unsupported:true,error:'适配器已卸载'};
    if(!validCascadeId(cascadeId))return {ok:false,error:'无效的会话 ID'};
    const svc=getService();
    if(typeof svc?.getCascadeTrajectory!=='function'){
      return {ok:false,unsupported:true,cascadeId,error:'当前 Antigravity 客户端暂不支持读取子代理轨迹'};
    }
    const maxSub=Math.max(1,Math.min(24,Number(maxSubagents)||8));
    const maxSt=Math.max(1,Math.min(200,Number(maxSteps)||80));
    const wantSteps=includeSteps!==false;
    const knownMap=knownVersions&&typeof knownVersions==='object'?knownVersions:{};
    const summaries=store()?.getState?.()?.trajectorySummaries?.summaries||{};
    const allSubs=subagents(cascadeId);
    if(!allSubs.length)return {ok:true,cascadeId,subagents:[]};
    // Select up to maxSub subagents: running first, then most recently updated; output sorted stably.
    const ranked=allSubs.map(sub=>{
      const sum=summaries?.[sub.id]||null;
      const sumStCount=protoNum(sum?.stepCount,protoNum(sub.stepCount,0));
      const upd=protoTimestampMs(sum?.lastModifiedTime)||protoNum(sub.lastModifiedAtMs,0)||protoNum(sub.createdAtMs,0);
      const cre=protoTimestampMs(sum?.trajectoryMetadata?.createdAt||sum?.createdTime)||protoNum(sub.createdAtMs,0);
      const cachedSub=mobileSubagentCache.get(sub.id)||null;
      const cachedIdle=Boolean(cachedSub&&cachedSub.status!=='running'&&cachedSub.stepCount===sumStCount&&cachedSub.updatedAtMs===upd);
      const isRun=Boolean(!sum?.killed&&(isRunningSubagentCascadeStatus(sum?.status)||((sum?.notFullyIdle||sub.status==='running')&&!cachedIdle)));
      return {sub,sum,isRun,upd,cre};
    });
    ranked.sort((a,b)=>(a.isRun===b.isRun?0:(a.isRun?-1:1))||(b.upd-a.upd)||(a.cre-b.cre)||a.sub.id.localeCompare(b.sub.id));
    const selected=ranked.slice(0,maxSub);
    const catalog=buildMobileModelCatalog();
    const emptySubMap=new Map();

    const readOne=async ({sub,sum})=>{
      const subId=sub.id;
      const ident=extractSubagentIdentity(sub,sum);
      const parentCascadeId=String(sub.parentId||sum?.trajectoryMetadata?.parentConversationId||sum?.parentConversationId||cascadeId);
      const sumStepCount=protoNum(sum?.stepCount,protoNum(sub.stepCount,0));
      const sumStartedMs=protoTimestampMs(sum?.trajectoryMetadata?.createdAt||sum?.createdTime)||protoNum(sub.createdAtMs,0);
      const sumUpdatedMs=protoTimestampMs(sum?.lastModifiedTime)||protoNum(sub.lastModifiedAtMs,0)||sumStartedMs;
      const known=knownMap[subId]&&typeof knownMap[subId]==='object'?knownMap[subId]:null;
      const cached=mobileSubagentCache.get(subId)||null;
      const cachedSettled=Boolean(cached&&cached.status!=='running'&&cached.stepCount===sumStepCount&&cached.updatedAtMs===sumUpdatedMs);
      const sumRunning=Boolean(!sum?.killed&&(isRunningSubagentCascadeStatus(sum?.status)||(sum?.notFullyIdle&&!cachedSettled)));
      const sumFailed=Boolean(!sumRunning&&(sum?.status===5||sum?.hasError===true||protoNum(sum?.latestExecutorTerminationReason,0)===1));
      const fastStatus=cachedSettled?cached.status:(sumRunning?'running':(sumFailed?'failed':'succeeded'));

      // Zero-RPC fast skip when non-running and summary fingerprint matches knownVersions.
      if(
        known
        &&!sumRunning
        &&protoNum(known.stepCount,-1)===sumStepCount
        &&protoNum(known.updatedAtMs,-1)===sumUpdatedMs
        &&String(known.status||'')===fastStatus
      ){
        const baseMeta=cached&&cached.stepCount===sumStepCount&&cached.updatedAtMs===sumUpdatedMs
          ?cached
          :{
            id:subId,
            parentCascadeId,
            name:ident.name,
            role:ident.role,
            agentType:ident.agentType,
            description:ident.description,
            prompt:'',
            status:fastStatus,
            background:true,
            model:resolveSessionModelSelection(subId,catalog,null).label||'',
            startedAtMs:sumStartedMs,
            updatedAtMs:sumUpdatedMs,
            durationMs:sumStartedMs>0&&sumUpdatedMs>=sumStartedMs?(sumUpdatedMs-sumStartedMs):0,
            tokens:0,
            toolUses:0,
            lastTool:'',
            activity:'',
            result:'',
            stepCount:sumStepCount
          };
        return {...baseMeta,unchanged:true};
      }

      // Fetch subagent trajectory with per-call timeout guard.
      let trajData=null;
      let timer=null;
      try{
        trajData=await Promise.race([
          Promise.resolve(svc.getCascadeTrajectory({cascadeId:subId})),
          new Promise((_,rej)=>{timer=setTimeout(()=>rej(new Error('subagent trajectory timeout')),4000);})
        ]);
      }catch{
        trajData=null;
      }finally{
        if(timer)clearTimeout(timer);
      }

      const agentState=resolveAgentProvider(subId)?.getState?.()||null;
      if(!trajData){
        const fallbackStatus=cached?.status||fastStatus;
        const fallbackMeta={
          ...(cached||{}),
          id:subId,
          parentCascadeId,
          name:ident.name,
          role:ident.role,
          agentType:ident.agentType,
          description:ident.description,
          prompt:cached?.prompt||'',
          status:fallbackStatus,
          background:true,
          model:cached?.model||resolveSessionModelSelection(subId,catalog,null).label||'',
          startedAtMs:sumStartedMs||cached?.startedAtMs||0,
          updatedAtMs:sumUpdatedMs||cached?.updatedAtMs||0,
          durationMs:sumStartedMs>0&&sumUpdatedMs>=sumStartedMs?(sumUpdatedMs-sumStartedMs):(cached?.durationMs||0),
          tokens:cached?.tokens||0,
          toolUses:cached?.toolUses||0,
          lastTool:cached?.lastTool||'',
          activity:cached?.activity||'',
          result:cached?.result||'',
          stepCount:sumStepCount
        };
        return {...fallbackMeta,unchanged:false,...(wantSteps?{steps:[]}:{})};
      }

      const traj=trajData?.trajectory||{};
      const rawSteps=mergeLiveSliceSteps(Array.isArray(traj.steps)?traj.steps:[],agentState);
      const genMetas=[
        ...(Array.isArray(traj.generatorMetadata)?traj.generatorMetadata:[]),
        ...(Array.isArray(agentState?.trajectorySlice?.generatorMetadatasInSlice)?agentState.trajectorySlice.generatorMetadatasInSlice:[])
      ];
      const genMetaByStepIndex=new Map();
      let totalIn=0,totalOut=0,lastModelName='',lastModelEnum=0;
      for(const gm of genMetas){
        if(!gm)continue;
        if(Array.isArray(gm.stepIndices)){
          for(const idx of gm.stepIndices){
            const n=protoNum(idx,-1);
            if(n>=0)genMetaByStepIndex.set(n,gm);
          }
        }
        const chat=gm.metadata?.case==='chatModel'?gm.metadata.value:null;
        if(chat?.usage){
          totalIn+=protoNum(chat.usage.inputTokens,0);
          totalOut+=protoNum(chat.usage.outputTokens,0);
        }
        if(chat?.modelDisplayName)lastModelName=String(chat.modelDisplayName).trim();
        const mNum=protoNum(chat?.model||gm.plannerConfig?.planModel,0);
        if(mNum>0)lastModelEnum=mNum;
      }
      const tokens=(totalIn+totalOut)||protoNum(agentState?.contextWindowUsage?.estimatedTokensUsed,0);
      const selModel=resolveSessionModelSelection(subId,catalog,traj);
      const specModel=findModelInCatalog(catalog,protoNum(ident.spec?.model,0))?.label||'';
      const enumModel=lastModelEnum?findModelInCatalog(catalog,lastModelEnum)?.label||'':'';
      const model=lastModelName||enumModel||selModel.label||specModel||'';

      const status=resolveMobileSubagentStatus(sum,trajData,rawSteps,agentState);
      const stepCount=Math.max(sumStepCount,rawSteps.length);
      const firstStepMs=protoTimestampMs(rawSteps[0]?.metadata?.createdAt);
      const lastRaw=rawSteps.at(-1)||null;
      const lastStepMs=protoTimestampMs(lastRaw?.metadata?.completedAt||lastRaw?.metadata?.createdAt);
      const startedAtMs=sumStartedMs||firstStepMs||0;
      const updatedAtMs=Math.max(sumUpdatedMs,lastStepMs,startedAtMs);
      const durationMs=startedAtMs>0&&updatedAtMs>=startedAtMs?(updatedAtMs-startedAtMs):0;
      const prompt=extractSubagentPrompt(rawSteps,ident.spec);
      const result=extractSubagentResult(rawSteps,status,ident.isSwarmWorker);
      const {lastTool,activity}=extractSubagentActivity(rawSteps,status);
      const toolUses=countSubagentToolUses(rawSteps);

      const meta={
        id:subId,
        parentCascadeId,
        name:ident.name,
        role:ident.role,
        agentType:ident.agentType,
        description:ident.description,
        prompt,
        status,
        background:true,
        model,
        startedAtMs,
        updatedAtMs,
        durationMs,
        tokens,
        toolUses,
        lastTool,
        activity,
        result,
        stepCount
      };
      if(mobileSubagentCache.size>=128){
        const oldestKey=mobileSubagentCache.keys().next().value;
        if(oldestKey)mobileSubagentCache.delete(oldestKey);
      }
      mobileSubagentCache.set(subId,meta);

      // Post-fetch unchanged skip (non-running & identical version)
      if(
        known
        &&status!=='running'
        &&protoNum(known.stepCount,-1)===stepCount
        &&protoNum(known.updatedAtMs,-1)===updatedAtMs
        &&String(known.status||'')===status
      ){
        return {...meta,unchanged:true};
      }
      if(!wantSteps){
        return {...meta,unchanged:false};
      }
      const filtered=[];
      for(let i=0;i<rawSteps.length;i++){
        if(shouldKeepSubagentStepForMobile(rawSteps[i])){
          filtered.push({raw:rawSteps[i],origIdx:i});
        }
      }
      const tail=filtered.length>maxSt?filtered.slice(-maxSt):filtered;
      const steps=tail.map(({raw,origIdx})=>normalizeMobileStep(raw,origIdx,genMetaByStepIndex,emptySubMap,MOBILE_SUBAGENT_MAX_OUTPUT_CHARS));
      return {...meta,unchanged:false,steps};
    };

    // Run with bounded concurrency (4) to stay responsive even with many workers.
    const results=new Array(selected.length);
    let cursor=0;
    const workerCount=Math.min(4,selected.length);
    await Promise.all(Array.from({length:workerCount},async ()=>{
      while(cursor<selected.length){
        const idx=cursor++;
        results[idx]=await readOne(selected[idx]);
      }
    }));

    // Stable output ordering (startedAtMs asc -> name -> id) to avoid UI/digest jitter.
    const out=results.filter(Boolean).sort((a,b)=>
      ((a.startedAtMs||0)-(b.startedAtMs||0))
      ||String(a.name||'').localeCompare(String(b.name||''))
      ||String(a.id||'').localeCompare(String(b.id||''))
    );
    return {ok:true,cascadeId,subagents:out};
  }

    return {
      adapter,
      get active() { return !localDisposed && adapter.active !== false; },
      mobileListWorkspace,
      mobileReadSession,
      mobileSendMessage,
      mobileAnswerInteraction,
      mobileStartPlan,
      mobileChoose,
      mobileMutateSession,
      mobileManageQueue,
      mobileRewindPlan,
      mobileEditMessage,
      mobileGetQuota,
      mobileCreateConversation: (...args) => adapter.conversations?.create?.(...args),
      mobileResolveChanges,
      mobileReadTaskOutput,
      mobileStopTask,
      mobileReadSubagents,
      dispose() {
        localDisposed = true;
        cachedStorageService = null;
        localQueueLocks.clear();
        cachedGlobalPermissionPreset = '';
        cachedGlobalPermissionFetchedAt = 0;
        globalPermissionFetchInFlight = null;
        cachedMobileStepDecoder = null;
        cachedGitDiscardSchema = null;
        keptFileChanges.clear();
        mobileTaskMetaByCid.clear();
        mobileSubagentCache.clear();
      }
    };
  }

  function mountMobileAdapter() {
    const prev = globalThis.__agyMobileAdapter;
    const adapter = globalThis.__agyNativeAdapter;
    if (!adapter) return null;
    if (prev && prev.adapter === adapter && prev.active) return prev;
    try { prev?.dispose?.(); } catch {}
    const instance = createMobileAdapter(adapter, globalThis.__agyNativeBindings || {});
    if (!instance) return null;
    globalThis.__agyMobileAdapter = instance;
    return instance;
  }

  globalThis.__agyCreateMobileAdapter = createMobileAdapter;
  mountMobileAdapter();
})();
