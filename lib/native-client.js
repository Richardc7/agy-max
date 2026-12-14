(() => {
  const version='1.6.1';
  const buildHash=globalThis.__agyNativeBuildHash||'';
  const hookNames=globalThis.__agyNativeBindings?.names||{resolve:'sjc',segment:'Yyc',menu:'lHc'};
  if(globalThis.__agyNativeAdapter?.version===version&&(!buildHash||globalThis.__agyNativeAdapter?.buildHash===buildHash)&&globalThis.__agyNativeAdapter.active)return;
  globalThis.__agyNativeAdapter?.dispose?.();
  let disposed=false;
  const fiber = element => element?.[Object.keys(element).find(key => key.startsWith('__reactFiber$'))];
  function providers(element) {
    const result = [];
    for (let node = fiber(element); node; node = node.return) {
      if (node.tag === 10 && node.memoizedProps?.value !== undefined) result.push({ type: node.type, value: node.memoizedProps.value });
    }
    return result;
  }
  function service(source) {
    const entry = providers(source || pageSource()).find(p => typeof p.value?.forkConversation === 'function');
    if (!entry) throw new Error('Antigravity conversation service is unavailable');
    return entry.value;
  }
  function wrap(child, element) {
    return providers(element).reduce((tree, p) => B.createElement(p.type, { value: p.value }, tree), child);
  }
  const pageSource = () => document.querySelector('[aria-label="Message input"],[data-agy-original-aria-label="Message input"]') || document.querySelector('a[href="/customizations"]') || document.querySelector('#root')?.firstElementChild || [...(document.body?.children || [])].find(el => el.id !== 'root' && !el.hasAttribute?.('data-agy-powertools-root') && !el.hasAttribute?.('data-agy-optics-el')) || document.body?.firstElementChild;
  const store = (list = providers(pageSource())) => list.map(p=>p.value?.store).find(s=>s?.getState&&s?.dispatch);
  const router = () => providers(pageSource()).map(p=>p.value).find(v=>typeof v?.navigate==='function'&&typeof v?.buildRouteTree==='function');
  const overview = () => providers(pageSource()).map(p=>p.value).find(v=>v?.cascadeId&&typeof v.togglePanel==='function'&&typeof v.setOverlayOpen==='function');
  const authService = () => providers(pageSource()).find(p=>p.value?.core?.authService)?.value?.core?.authService || null;
  const cloudCodeService = source => providers(source || pageSource()).find(p=>p.value?.core?.cloudCodeService)?.value?.core?.cloudCodeService || null;
  const commandsService = () => providers(pageSource()).find(p=>p.value?.core?.commandsService)?.value?.core?.commandsService || null;
  function retrieveUserQuotaSummary(force = false) {
    const wantForce = Boolean(typeof force === 'object' ? force?.forceRefresh : force);
    let svc = null;
    try { svc = (globalThis.__agyNativeAdapter?.service || service)(); } catch {}
    if (typeof svc?.retrieveUserQuotaSummary === 'function') {
      return svc.retrieveUserQuotaSummary(wantForce ? { forceRefresh: true } : {});
    }
    const cloud = cloudCodeService();
    if (typeof cloud?.retrieveUserQuotaSummary === 'function') {
      return cloud.retrieveUserQuotaSummary(wantForce);
    }
    if (!wantForce) {
      const queries = Object.values(store()?.getState?.()?.modelQuotaApi?.queries || {})
        .filter(q => Array.isArray(q?.data?.groups));
      queries.sort((a, b) => (Number(b?.fulfilledTimeStamp) || 0) - (Number(a?.fulfilledTimeStamp) || 0));
      if (queries[0]?.data) {
        return Promise.resolve({ response: queries[0].data, ...(Number.isFinite(queries[0].fulfilledTimeStamp) ? { fetchedAtMs: queries[0].fulfilledTimeStamp } : {}) });
      }
    }
    throw new Error('Antigravity quota service is unavailable');
  }
  function canToggleAuxPane() {
    const cmd=commandsService();
    if(!cmd||typeof cmd.executeCommand!=='function')return false;
    return typeof cmd.hasHandler==='function'?Boolean(cmd.hasHandler('toggleAuxPane')):true;
  }
  function toggleAuxPane() {
    const cmd=commandsService();
    if(!cmd||typeof cmd.executeCommand!=='function')return false;
    if(typeof cmd.hasHandler==='function'&&!cmd.hasHandler('toggleAuxPane'))return false;
    cmd.executeCommand('toggleAuxPane');
    return true;
  }
  const EMPTY_CAPABILITY_MODELS = Object.freeze([]);
  let cachedCapabilityConfigs;
  let cachedCapabilityModels = EMPTY_CAPABILITY_MODELS;
  function capabilities() {
    const p=providers(pageSource()),s=store(p)?.getState(),context=p.find(p=>p.value?.cascadeContext)?.value;
    const model=context?.cascadeContext?.state?.selectedModel;
    const rawConfigs=s?.userStatus?.cascadeModelConfigData?.clientModelConfigs;
    if (rawConfigs !== cachedCapabilityConfigs) {
      cachedCapabilityConfigs = rawConfigs;
      cachedCapabilityModels = Array.isArray(rawConfigs) ? rawConfigs.map(m => {
        const label = String(m?.label || m?.displayName || m?.modelId || '').trim();
        const modelId = String(
          (typeof m?.modelId === 'string' && m.modelId)
          || (typeof m?.modelOrAlias?.value === 'string' && m.modelOrAlias.value)
          || (typeof m?.model === 'string' && m.model)
          || (typeof m?.id === 'string' && m.id)
          || ''
        ).trim();
        return { label: label || modelId, modelId: modelId || label };
      }).filter(m => m.label || m.modelId) : EMPTY_CAPABILITY_MODELS;
    }
    const rawTier=s?.userStatus?.userTier;
    const tier=rawTier&&typeof rawTier==='object'?{
      id:typeof rawTier.id==='string'?rawTier.id:'',
      name:typeof rawTier.name==='string'?rawTier.name:'',
      ...(typeof rawTier.description==='string'&&rawTier.description?{description:rawTier.description}:{}),
      ...(typeof rawTier.upgradeSubscriptionText==='string'&&rawTier.upgradeSubscriptionText?{upgradeSubscriptionText:rawTier.upgradeSubscriptionText}:{}),
      ...(typeof rawTier.upgradeSubscriptionUri==='string'&&rawTier.upgradeSubscriptionUri?{upgradeSubscriptionUri:rawTier.upgradeSubscriptionUri}:{})
    }:null;
    return {email:s?.userStatus?.email||'',name:s?.userStatus?.name||'',avatarUrl:s?.userStatus?.profilePictureUrl||'',subscription:globalThis.__agyDashboard?.subscriptionIdentity(rawTier),plan:rawTier?.name||'',planId:rawTier?.id||'',...(tier?{tier}:{}),models:cachedCapabilityModels,model:model?.label||'',contextOptions:model?.contextWindowOptions||[],
      contextSelectionEnabled:!!p.find(p=>p.value?.getCache&&p.value?.featureNames)?.value.get('contextWindowSelector')?.enabled};
  }
  // Only an https sign-in link is ever surfaced to the UI.
  const loginAuthUrl = snap => typeof snap?.authUrl === 'string' && /^https:\/\//i.test(snap.authUrl.trim()) ? snap.authUrl.trim() : '';
  function loginUrl() {
    try { return loginAuthUrl(authService()?.getLoginSessionSnapshot?.()); } catch { return ''; }
  }
  function onLoginUrlChange(cb) {
    try {
      const sub = authService()?.onDidChangeLoginSession?.(snap => cb(loginAuthUrl(snap)));
      return () => { try { typeof sub === 'function' ? sub() : sub?.dispose?.(); } catch {} };
    } catch { return () => {}; }
  }
  async function cancelAccountLogin() {
    try { await authService()?.cancelLogin?.(); return true; } catch { return false; }
  }
  async function startAccountLogin() {
    const auth=authService();
    if(!auth||typeof auth.loginWithRedirect!=='function')throw new Error('当前客户端不支持发起登录');
    await auth.loginWithRedirect({});
    await auth.refreshUserStatus?.().catch(()=>{});
    await auth.checkCurrentAuthStatus?.().catch(()=>{});
    const cap=capabilities();
    return {ok:true,email:cap.email,name:cap.name};
  }
  function extractContextUsage(state, conversationId) {
    const usage = state?.conversationId === conversationId ? state?.contextWindowUsage : null;
    if (!usage || !Number.isSafeInteger(usage.estimatedTokensUsed) || usage.estimatedTokensUsed < 0) return null;
    if (!Number.isSafeInteger(usage.maxContextTokens) || usage.maxContextTokens <= 0) return null;
    const tokenGroups = (Array.isArray(usage.tokenGroups) ? usage.tokenGroups : [])
      .filter(g => typeof g?.name === 'string' && g.name.trim() && Number.isSafeInteger(g.numTokens) && g.numTokens >= 0)
      .map(g => ({ name: g.name.trim(), numTokens: g.numTokens }));
    return {
      estimatedTokensUsed: usage.estimatedTokensUsed,
      maxContextTokens: usage.maxContextTokens,
      ...(tokenGroups.length ? { tokenGroups } : {})
    };
  }
  function resolveAgentProvider(conversationId, rootEl = null) {
    if (!conversationId) return null;
    const candidates = [];
    if (rootEl) candidates.push(rootEl);
    if (typeof document?.querySelectorAll === 'function') {
      candidates.push(
        ...document.querySelectorAll('[data-testid="model-selector-trigger"]'),
        ...document.querySelectorAll('[aria-label="Message input"],[data-agy-original-aria-label="Message input"]')
      );
    }
    const fallbackRoot = pageSource();
    if (fallbackRoot) candidates.push(fallbackRoot);
    for (const el of candidates) {
      for (const p of providers(el)) {
        const val = p.value;
        if (val?.getAgentStates && typeof val.peek === 'function') {
          const handle = val.peek(conversationId);
          if (handle?.getState?.()?.conversationId === conversationId) return handle;
        }
        const provider = val?.cascadeContext?.state?.agentStateProvider;
        if (provider?.getState?.()?.conversationId === conversationId) return provider;
      }
    }
    return null;
  }
  function liveContextUsage(conversationId) {
    if (!conversationId) return null;
    const handle = resolveAgentProvider(conversationId);
    return handle ? extractContextUsage(handle.getState?.(), conversationId) : null;
  }
  function mountedAgentProviders() {
    if (disposed) return [];
    const byCid = new Map();
    const addEntry = (rawCid, provider, selectedModel = null) => {
      if (!provider || typeof provider.getState !== 'function') return;
      let st = null;
      try { st = provider.getState(); } catch {}
      const cid = String(rawCid || st?.conversationId || '').trim();
      if (!cid) return;
      const model = selectedModel && typeof selectedModel === 'object' ? selectedModel : null;
      const prev = byCid.get(cid);
      if (prev) {
        if (!prev.selectedModel && model) prev.selectedModel = model;
        return;
      }
      byCid.set(cid, { conversationId: cid, provider, selectedModel: model });
    };
    try {
      const provided = providers(pageSource());
      const pageCtx = provided.find(p => p.value?.cascadeContext)?.value?.cascadeContext;
      const pageModel = pageCtx?.state?.selectedModel || null;
      const pageCid = String(pageCtx?.state?.conversationId || pageCtx?.cascadeId || '').trim();
      const registry = provided.find(p => typeof p.value?.getAgentStates === 'function')?.value;
      const states = registry?.getAgentStates?.();
      if (states && typeof states.entries === 'function') {
        for (const [key, entry] of states.entries()) {
          const provider = entry?.provider || (typeof entry?.getState === 'function' ? entry : null);
          addEntry(typeof key === 'string' ? key : '', provider, entry?.selectedModel || null);
        }
      } else if (states && typeof states.values === 'function') {
        for (const entry of states.values()) {
          const provider = entry?.provider || (typeof entry?.getState === 'function' ? entry : null);
          addEntry('', provider, entry?.selectedModel || null);
        }
      }
      if (pageCid && pageModel && byCid.has(pageCid) && !byCid.get(pageCid).selectedModel) {
        byCid.get(pageCid).selectedModel = pageModel;
      }
      for (const p of provided) {
        const cc = p.value?.cascadeContext;
        const prov = cc?.state?.agentStateProvider;
        if (prov) addEntry(cc?.state?.conversationId || cc?.cascadeId || '', prov, cc?.state?.selectedModel || null);
      }
    } catch {}
    try {
      if (typeof document?.querySelectorAll === 'function') {
        const domEls = [
          ...document.querySelectorAll('[data-testid="model-selector-trigger"]'),
          ...document.querySelectorAll('[aria-label="Message input"],[data-agy-original-aria-label="Message input"]')
        ];
        for (const el of domEls) {
          try {
            if (!el || el.isConnected === false) continue;
            const elProviders = providers(el);
            const elCtx = elProviders.find(p => p.value?.cascadeContext)?.value?.cascadeContext;
            const elModel = elCtx?.state?.selectedModel || null;
            const frame = el.closest?.('.surface-composer,.surface-composer-card');
            let cid = el.closest?.('[data-cascade-id]')?.dataset?.cascadeId
              || composerCascadeId(el)
              || (frame ? composerCascadeId(frame) : '')
              || elCtx?.cascadeId
              || elCtx?.state?.conversationId
              || '';
            if (!cid && elCtx?.state?.agentStateProvider) {
              try { cid = elCtx.state.agentStateProvider.getState?.()?.conversationId || ''; } catch {}
            }
            cid = String(cid || '').trim();
            if (!cid) continue;
            const existing = byCid.get(cid);
            if (existing) {
              if (!existing.selectedModel && elModel && typeof elModel === 'object') existing.selectedModel = elModel;
              continue;
            }
            const directProvider = elCtx?.state?.agentStateProvider;
            let provider = null;
            if (directProvider && typeof directProvider.getState === 'function') {
              try {
                if (directProvider.getState()?.conversationId === cid) provider = directProvider;
              } catch {}
            }
            if (!provider) provider = resolveAgentProvider(cid, el);
            if (provider) addEntry(cid, provider, elModel);
          } catch {}
        }
      }
    } catch {}
    return [...byCid.values()];
  }
  const composerWatchers = new Map();
  const agentChangeListeners = new Set();
  function syncComposerActivityWatchers() {
    if (disposed || typeof document?.querySelectorAll !== 'function') return;
    const seenFrames = new Set();
    for (const model of document.querySelectorAll('[data-testid="model-selector-trigger"]')) {
      const frame = model.closest?.('.surface-composer,.surface-composer-card');
      const cid = model.closest?.('[data-cascade-id]')?.dataset?.cascadeId || (frame ? composerCascadeId(frame) : '');
      if (!frame || !cid) continue;
      const agent = resolveAgentProvider(cid, model);
      if (!agent || typeof agent.onDidChange !== 'function') continue;
      seenFrames.add(frame);
      const prev = composerWatchers.get(frame);
      if (prev && prev.agent === agent && prev.cid === cid) continue;
      prev?.dispose();
      let lastRunning = null, lastUsageSig = '';
      const apply = notify => {
        const st = agent.getState?.();
        const running = Boolean(st?.conversationId === cid && (st.status === 2 || st.status === 4));
        frame.toggleAttribute?.('data-agy-processing', running);
        const card = frame.classList?.contains?.('surface-composer-card') ? frame : frame.closest?.('.surface-composer-card');
        if (card && card !== frame) card.toggleAttribute?.('data-agy-processing', running);
        const cu = extractContextUsage(st, cid);
        const usageSig = cu ? `${cu.estimatedTokensUsed}/${cu.maxContextTokens}/${cu.tokenGroups?.length || 0}` : '';
        const changed = lastRunning !== null && (running !== lastRunning || usageSig !== lastUsageSig);
        lastRunning = running;
        lastUsageSig = usageSig;
        if (notify && changed) {
          for (const fn of agentChangeListeners) { try { fn(cid, running); } catch {} }
        }
      };
      const sub = agent.onDidChange(() => apply(true));
      apply(false);
      composerWatchers.set(frame, {
        agent,
        cid,
        dispose() {
          try { typeof sub === 'function' ? sub() : sub?.dispose?.(); } catch {}
          frame.removeAttribute?.('data-agy-processing');
          const card = frame.classList?.contains?.('surface-composer-card') ? frame : frame.closest?.('.surface-composer-card');
          if (card && card !== frame) card.removeAttribute?.('data-agy-processing');
        }
      });
    }
    for (const [frame, w] of composerWatchers) {
      if (!seenFrames.has(frame) || frame.isConnected === false) {
        w.dispose();
        composerWatchers.delete(frame);
      }
    }
  }
  function onAgentStateChange(listener) {
    if (typeof listener !== 'function') return () => {};
    agentChangeListeners.add(listener);
    syncComposerActivityWatchers();
    return () => { agentChangeListeners.delete(listener); };
  }
  function executionState(conversationId) {
    if(!conversationId)return null;
    const handle=resolveAgentProvider(conversationId);
    let state=handle?.getState?.()||null;
    if(!state||state.conversationId!==conversationId){
      const inputs=typeof document?.querySelectorAll==='function'?[...document.querySelectorAll('[aria-label="Message input"],[data-agy-original-aria-label="Message input"]')]:[];
      for(const el of inputs){
        const candidate=providers(el).find(p=>p.value?.cascadeContext)?.value?.cascadeContext?.state?.agentStateProvider?.getState?.();
        if(candidate?.conversationId===conversationId){state=candidate;break;}
      }
    }
    if(!state||state.conversationId!==conversationId){
      const fallback=providers(pageSource()).find(p=>p.value?.cascadeContext)?.value?.cascadeContext?.state?.agentStateProvider?.getState?.();
      if(fallback?.conversationId===conversationId)state=fallback;
    }
    const contextUsage=extractContextUsage(state,conversationId);
    const turnStartStepIndex=state?.turns?.at(-1)?.startStepIndex;
    if(!state||!Number.isInteger(turnStartStepIndex))return contextUsage?{conversationId,status:state?.status||1,contextUsage}:null;
    let live=null,isSystemTurn=false,userTurnStartStepIndex=null,lastStepIndex=null;
    try{
      const slice=state?.trajectorySlice;
      const steps=Array.isArray(slice?.stepsInSlice)?slice.stepsInSlice:null;
      if(steps&&steps.length){
        const baseIdx=Number(slice?.stepsSlice?.startIndex||0);
        lastStepIndex=baseIdx+steps.length-1;
        const startStep=steps[turnStartStepIndex-baseIdx]||null;
        const startCase=String(startStep?.step?.case||'');
        if(startCase&&startCase!=='userInput')isSystemTurn=true;
        if(startCase==='userInput'){
          userTurnStartStepIndex=turnStartStepIndex;
        }else if(Array.isArray(state?.turns)){
          for(let i=state.turns.length-1;i>=0;i--){
            const idx=state.turns[i]?.startStepIndex;
            if(!Number.isInteger(idx))continue;
            const st=steps[idx-baseIdx];
            if(!st)break;
            if(st?.step?.case==='userInput'){userTurnStartStepIndex=idx;break;}
          }
        }
        const turnTail=steps.filter((_,idx)=>baseIdx+idx>=turnStartStepIndex);
        const last=turnTail.at(-1)||null;
        if(last){
          const inFlightStep=turnTail.some(s=>s?.status===1||s?.status===2||s?.status===8||s?.status===9||s?.status===11);
          const waiting=turnTail.some(s=>s?.status===9);
          const lastCase=String(last?.step?.case||'');
          const lastStatus=Number(last?.status||0);
          const val=last?.step?.value||{};
          const toolCalls=Array.isArray(val.toolCalls)?val.toolCalls:[];
          const toolName=String(last?.metadata?.toolCall?.name||toolCalls.at(-1)?.name||'').trim();
          const errObj=lastCase==='errorMessage'?(val.error||val):null;
          const errorText=errObj?String(errObj.userErrorMessage||errObj.shortError||errObj.message||'').trim().slice(0,180):'';
          const gens=Array.isArray(slice?.generatorMetadatasInSlice)?slice.generatorMetadatasInSlice:[];
          const lastGen=gens.at(-1);
          const genError=lastGen?.error?String(lastGen.error).trim().slice(0,180):'';
          live={
            waiting,
            inFlightStep,
            lastCase,
            lastStatus,
            hasThinking:Boolean(typeof val.thinking==='string'&&val.thinking.trim()),
            hasResponse:Boolean(typeof val.response==='string'&&val.response.trim()),
            toolCallCount:toolCalls.length,
            toolName,
            errorText,
            genError,
            // Streaming text grows inside one step, so its length counts as progress too.
            progressSig:`${lastStepIndex}:${lastStatus}:${toolCalls.length}:${String(val.response||'').length}:${String(val.thinking||'').length}`
          };
        }
      }
    }catch{}
    const summary=store()?.getState?.()?.trajectorySummaries?.summaries?.[conversationId];
    const notFullyIdle=Boolean(summary?.notFullyIdle);
    const backgroundTaskCount=Number(summary?.backgroundTaskCount)||0;
    const waitingStepsCount=Array.isArray(summary?.waitingSteps)?summary.waitingSteps.length:0;
    const hasRunningSubagents=Boolean(summary?.hasRunningSubagents);
    const activeSubagents=subagents(conversationId)
      .filter(s=>s.status==='running'||s.status==='stopping')
      .map(s=>({title:s.title,status:s.status}));
    return {
      conversationId,status:state.status,turnStartStepIndex,terminationReason:state.executorMetadata?.terminationReason,
      ...(Number.isInteger(lastStepIndex)?{lastStepIndex}:{}),
      ...(isSystemTurn?{isSystemTurn:true}:{}),
      ...(Number.isInteger(userTurnStartStepIndex)&&userTurnStartStepIndex!==turnStartStepIndex?{userTurnStartStepIndex}:{}),
      ...(notFullyIdle?{notFullyIdle:true}:{}),
      ...(backgroundTaskCount>0?{backgroundTaskCount}:{}),
      ...(waitingStepsCount>0?{waitingStepsCount}:{}),
      ...(hasRunningSubagents?{hasRunningSubagents:true}:{}),
      ...(activeSubagents.length?{activeSubagents}:{}),
      ...(contextUsage?{contextUsage}:{}),
      ...(live?{live}:{})
    };
  }
  function viewedCascadeIds(activeId='') {
    const ids=new Set();
    if(activeId)for(const part of String(activeId).split(',')){const clean=part.trim();if(clean)ids.add(clean);}
    const s=store()?.getState?.();
    const summaries=s?.trajectorySummaries?.summaries;
    const root=s?.multiConvoLayout?.rootNode;
    if(root?.type==='split'&&Array.isArray(root.children)){
      const leaves=[],walk=n=>{if(!n)return;if(n.type==='pane'&&n.cascadeId)leaves.push(n.cascadeId);else if(Array.isArray(n.children))n.children.forEach(walk);};
      walk(root);
      if(!ids.size||leaves.some(cid=>ids.has(cid)))for(const cid of leaves)ids.add(cid);
    }else if(root?.type==='pane'&&root.cascadeId&&(!ids.size||summaries?.[root.cascadeId]?.trajectoryType===22)){
      ids.add(root.cascadeId);
    }
    for(const pid of [...ids]){
      const scopeKey=`cascadeId:${pid}`;
      if(s?.auxPane?.openByScope?.[scopeKey]===false||s?.sidePanel?.conversationPanes?.[pid]?.isPaneOpen===false)continue;
      const view=s?.sidePanelV2?.conversationPanes?.[pid]||s?.sidePanelV2?.viewsByTreeKey?.[scopeKey];
      const tabs=Array.isArray(view?.tabs)?view.tabs:[];
      const sqTab=(view?.activeTabId&&tabs.find(t=>t?.id===view.activeTabId))||(tabs.length===1?tabs[0]:null);
      const sqId=sqTab?.content?.sideQuestionView?.cascadeId;
      if(sqId)ids.add(sqId);
    }
    return ids;
  }
  function unreadCount(activeId='',focused=true) {
    const s=store()?.getState?.();
    const summaries=s?.trajectorySummaries?.summaries;
    if(!summaries||typeof summaries!=='object')return 0;
    const localViewed=s?.conversation?.localLastViewedTimes||{};
    const viewedIds=focused?viewedCascadeIds(activeId):new Set();
    let count=0;
    for(const [id,summary] of Object.entries(summaries)){
      if(!summary||summary.annotations?.archived||summary.notFullyIdle)continue;
      if(summary.parentConversationId||Number(summary.nestingDepth||0)>0)continue;
      if(summary.annotations?.markedAsUnread){count++;continue;}
      if(viewedIds.has(id))continue;
      const modified=Number(summary.lastModifiedTime?.seconds||0);
      const viewed=Math.max(Number(summary.annotations?.lastUserViewTime?.seconds||0),Number(localViewed[id]||0));
      if(modified>0&&viewed>0&&modified>viewed)count++;
    }
    return count;
  }
  function extractWorkspaceUriFromSummary(summary) {
    const meta=summary?.trajectoryMetadata||summary||{};
    const ws=Array.isArray(meta.workspaces)?meta.workspaces[0]:null;
    const candidates=[
      ws?.workspaceFolderAbsoluteUri,
      ws?.gitRootAbsoluteUri,
      ws?.absoluteUri,
      meta.workspaceFolderAbsoluteUri,
      meta.cwdUri,
      meta.workingDirectoryUri,
      summary?.workspaceFolderAbsoluteUri
    ];
    for(const item of candidates){
      if(typeof item==='string'&&item.trim().startsWith('file://'))return item.trim();
    }
    return '';
  }
  function workspaceNameFromUri(uri) {
    if(!uri)return '';
    try{
      const clean=decodeURIComponent(String(uri).split('#')[0].split('?')[0]).replace(/[\\/]+$/,'');
      const seg=clean.split(/[\\/]/).filter(Boolean).pop()||'';
      return seg;
    }catch{return '';}
  }
  function normalizeProjectTarget(raw){
    const val=typeof raw==='string'?raw.trim():'';
    return !val||val==='standalone'||val==='outside-of-project'?'outside-of-project':val;
  }
  function workspaceUri(conversationId='',source=null) {
    const s=store()?.getState?.();
    if(conversationId){
      const sum=s?.trajectorySummaries?.summaries?.[conversationId];
      const rawPid=String(sum?.trajectoryMetadata?.projectId||sum?.projectId||'').trim();
      if(projectOverrides.get(conversationId)==='outside-of-project'||rawPid==='outside-of-project')return '';
      const fromSummary=extractWorkspaceUriFromSummary(sum);
      if(fromSummary)return fromSummary;
    }else if(typeof location!=='undefined'&&location.search){
      try{
        const projectId=new URLSearchParams(location.search).get('project')?.trim()||'';
        const summaries=projectId&&projectId!=='outside-of-project'?s?.trajectorySummaries?.summaries:null;
        if(summaries&&typeof summaries==='object'){
          let bestUri='',bestSec=-1;
          for(const summary of Object.values(summaries)){
            if(!summary)continue;
            const pid=String(summary.trajectoryMetadata?.projectId||summary.projectId||'').trim();
            if(pid!==projectId)continue;
            const uri=extractWorkspaceUriFromSummary(summary);
            if(!uri)continue;
            const sec=Number(summary.lastModifiedTime?.seconds||summary.trajectoryMetadata?.createdAt?.seconds||summary.createdTime?.seconds||0);
            if(sec>bestSec){bestSec=sec;bestUri=uri;}
          }
          if(bestUri)return bestUri;
        }
      }catch{}
    }
    const list=providers(source||pageSource());
    for(const entry of list){
      const st=entry?.value?.cascadeContext?.state||entry?.value;
      const fromCtx=extractWorkspaceUriFromSummary(st);
      if(fromCtx)return fromCtx;
    }
    return '';
  }
  function conversationDirectory(activeId='',focused=true) {
    // Plugins may refresh native summary data before a directory read.
    for(const hook of beforeDirectoryHooks){try{hook();}catch{}}
    const s=store()?.getState?.();
    const summaries=s?.trajectorySummaries?.summaries;
    if(!summaries||typeof summaries!=='object')return {projects:[],byId:{},subagentIds:[],parentById:{},running:[],unread:[]};
    const localViewed=s?.conversation?.localLastViewedTimes||{};
    const viewedIds=focused?viewedCascadeIds(activeId):new Set();
    const storeProjects=s?.projects?.projects||s?.workspaces?.workspaces||{};
    const byId={},subagentIds=[],parentById={},running=[],unread=[];
    const projectBuckets=new Map();
    for(const [id,summary] of Object.entries(summaries)){
      if(!summary)continue;
      const meta=summary.trajectoryMetadata||{};
      const isSubagent=Boolean(summary.parentConversationId||meta.parentConversationId||Number(summary.nestingDepth||meta.nestingDepth||0)>0);
      if(isSubagent){subagentIds.push(id);parentById[id]=String(summary.parentConversationId||meta.parentConversationId||'');continue;}
      const archived=Boolean(summary.annotations?.archived);
      const title=String(summary.annotations?.title||summary.summary||'').trim();
      const rawProjectId=String(meta.projectId||summary.projectId||'').trim();
      const isOutside=rawProjectId==='outside-of-project'||projectOverrides.get(id)==='outside-of-project';
      const projectId=isOutside?'outside-of-project':rawProjectId;
      const workspaceUri=isOutside?'':extractWorkspaceUriFromSummary(summary);
      const rawProj=!isOutside&&projectId?storeProjects?.[projectId]:null;
      const projectName=isOutside?'':String(rawProj?.name||rawProj?.title||workspaceNameFromUri(workspaceUri)||'').trim();
      const modifiedSec=Number(summary.lastModifiedTime?.seconds||meta.createdAt?.seconds||summary.createdTime?.seconds||0);
      const updatedAtMs=modifiedSec>0?modifiedSec*1000:0;
      const isRunning=Boolean(!summary.killed&&(summary.notFullyIdle||summary.status===2||summary.status===4));
      const viewedSec=Math.max(Number(summary.annotations?.lastUserViewTime?.seconds||0),Number(localViewed[id]||0));
      const isViewing=viewedIds.has(id);
      const isUnread=Boolean(!archived&&!isRunning&&(summary.annotations?.markedAsUnread||(!isViewing&&modifiedSec>0&&viewedSec>0&&modifiedSec>viewedSec)));
      const record={id,title,projectId,projectName,workspaceUri,archived,running:isRunning,unread:isUnread,viewing:isViewing,updatedAtMs};
      byId[id]=record;
      if(!archived&&isRunning)running.push(record);
      else if(!archived&&isUnread)unread.push(record);
      const pKey=projectId||(projectName?`name:${projectName}`:'');
      if(pKey&&projectName){
        let bucket=projectBuckets.get(pKey);
        if(!bucket){bucket={id:pKey,projectId,label:projectName,conversationIds:[],updatedAtMs:0};projectBuckets.set(pKey,bucket);}
        bucket.conversationIds.push(id);
        if(updatedAtMs>bucket.updatedAtMs)bucket.updatedAtMs=updatedAtMs;
      }
    }
    running.sort((a,b)=>(b.updatedAtMs-a.updatedAtMs)||a.id.localeCompare(b.id));
    unread.sort((a,b)=>(b.updatedAtMs-a.updatedAtMs)||a.id.localeCompare(b.id));
    const projects=[...projectBuckets.values()].sort((a,b)=>(b.updatedAtMs-a.updatedAtMs)||a.label.localeCompare(b.label));
    return {projects,byId,subagentIds,parentById,running,unread};
  }
  function subagents(conversationId='') {
    if(!conversationId)return [];
    const summaries=store()?.getState?.()?.trajectorySummaries?.summaries;
    if(!summaries||typeof summaries!=='object')return [];
    const byId=new Map(Object.entries(summaries));
    const isSideQuestion=item=>Number(item?.trajectoryType)===22;
    const belongs=id=>{
      let cur=id;
      for(let depth=0;depth<8&&cur;depth++){
        const item=byId.get(cur);
        if(!item||isSideQuestion(item))return false;
        const meta=item?.trajectoryMetadata;
        const parent=meta?.parentConversationId||item?.parentConversationId||'';
        const root=meta?.rootConversationId||'';
        if(parent===conversationId)return true;
        if(root===conversationId&&(parent||Number(meta?.nestingDepth||item?.nestingDepth||0)>0||Boolean(meta?.subagentSpec)))return true;
        if(!parent||parent===cur)break;
        cur=parent;
      }
      return false;
    };
    const out=[];
    for(const [id,entry] of byId){
      if(!entry||id===conversationId||!belongs(id))continue;
      const meta=entry.trajectoryMetadata||{};
      const spec=meta.subagentSpec||{};
      const createdSec=Number(meta.createdAt?.seconds||entry.createdTime?.seconds||0);
      const modifiedSec=Number(entry.lastModifiedTime?.seconds||0);
      const status=entry.killed?'killed':(entry.status===2||entry.status===4)?'running':entry.status===3?'stopping':'done';
      out.push({
        id,
        parentId:meta.parentConversationId||entry.parentConversationId||'',
        depth:Number(meta.nestingDepth||entry.nestingDepth||1),
        typeName:String(spec.typeName||'').trim(),
        role:String(spec.role||'').trim(),
        title:String(spec.role||entry.summary||spec.typeName||'Subagent').trim(),
        status,
        stepCount:Number(entry.stepCount||0),
        createdAtMs:createdSec>0?createdSec*1000:null,
        lastModifiedAtMs:modifiedSec>0?modifiedSec*1000:null
      });
    }
    return out.sort((a,b)=>(a.depth-b.depth)||((a.createdAtMs||0)-(b.createdAtMs||0))||a.id.localeCompare(b.id));
  }
  function openSubagent(id='') {
    if(!id||typeof document==='undefined')return false;
    for(const node of document.querySelectorAll('[data-testid="subagent-node"][data-cascade-id]')){
      if(node.dataset?.cascadeId===id){node.click();return true;}
    }
    const r=router();
    if(r?.navigate){void r.navigate({to:`/c/${id}`});return true;}
    return false;
  }
  function composerCascadeId(element) {
    for(let n=fiber(element);n;n=n.return){
      const p=n.memoizedProps;
      const id=p?.conversationId||p?.effectiveCascadeId||p?.cascadeId||p?.value?.cascadeId||p?.value?.cascadeContext?.cascadeId||p?.value?.cascadeContext?.state?.conversationId;
      if(typeof id==='string'&&id)return id;
    }
    return '';
  }
  function fileTreeEntry(element) {
    const row=element?.closest?.('[role="treeitem"]');
    if(!row)return null;
    for(let node=fiber(row),depth=0;node&&depth<6;node=node.return,depth++){
      const entry=node.memoizedProps?.entry;
      if(entry&&typeof entry.uri==='string'&&entry.uri.startsWith('file://')){
        return {uri:entry.uri,isDirectory:entry.fileType===2};
      }
    }
    const iconEl=row.querySelector?.('[data-testid="file-tree-node-icon"]');
    if(iconEl){
      for(let node=fiber(iconEl)?.child,depth=0;node&&depth<6;node=node.child,depth++){
        const p=node.memoizedProps;
        if(p&&typeof p.uri==='string'&&p.uri.startsWith('file://')){
          return {uri:p.uri,isDirectory:Boolean(p.isDirectory)};
        }
      }
    }
    return null;
  }
  function findComposer(sourceEl, {exact=false} = {}) {
    const anchors=[];
    const scopedView=sourceEl?.closest?.('[data-testid="conversation-view"]');
    const scopedInput=scopedView?.querySelector?.('[data-testid="agent-input-box"],[aria-label="Message input"],[data-agy-original-aria-label="Message input"]');
    if(scopedInput)anchors.push(scopedInput);
    if(sourceEl)anchors.push(sourceEl);
    const activeEl=typeof document!=='undefined'?document.activeElement:null;
    const activeInput=activeEl?.closest?.('[data-testid="agent-input-box"]');
    if(activeInput)anchors.push(activeInput);
    const mainInput=typeof document!=='undefined'
      ?(document.querySelector('[data-testid="conversation-view"] [data-testid="agent-input-box"]')
        ||document.querySelector('[data-testid="agent-input-box"]')
        ||pageSource())
      :null;
    if(mainInput)anchors.push(mainInput);
    for(const anchor of anchors){
      const list=providers(anchor);
      const ibCtx=list.find(p=>p.value?.inputBoxRef&&typeof p.value?.getLexicalEditor==='function')?.value;
      const chatCtx=list.find(p=>p.value?.inputBoxRef?.current)?.value;
      const box=ibCtx?.inputBoxRef?.current||chatCtx?.inputBoxRef?.current;
      const editor=box?.lexicalRef?.current||ibCtx?.getLexicalEditor?.();
      if(exact&&(!editor||(editor.getRootElement?.()||editor._rootElement)!==sourceEl))continue;
      if(box||editor)return {box,editor};
    }
    return null;
  }
  function isNestedComposer(element) {
    if(!element)return false;
    if(element.closest?.('[data-testid*="side-question"],[data-testid*="subagent"]'))return true;
    for(let node=fiber(element);node;node=node.return){
      const p=node.memoizedProps;
      const v=p?.value;
      if(p?.draftSideQuestionParentId||p?.sideQuestionOwnerId||p?.isSubagent===true)return true;
      if(v&&typeof v==='object'&&(v.draftSideQuestionParentId||v.sideQuestionOwnerId||v.isSubagent===true))return true;
    }
    return false;
  }
  function buildPlainLexicalJson(text='') {
    const val=String(text||'');
    return JSON.stringify({
      root:{
        children:[{
          children:val?[{detail:0,format:0,mode:'normal',style:'',text:val,type:'text',version:1}]:[],
          direction:null,format:'',indent:0,textFormat:0,textStyle:'paragraph',type:'paragraph',version:1
        }],
        direction:null,format:'',indent:0,type:'root',version:1
      }
    });
  }
  function getComposerText(sourceEl) {
    const target=findComposer(sourceEl);
    const rootEl=target?.editor?._rootElement||sourceEl?.querySelector?.('[contenteditable="true"]')||(sourceEl?.getAttribute?.('contenteditable')==='true'?sourceEl:null);
    if(rootEl&&typeof rootEl.textContent==='string')return rootEl.textContent;
    let out='';
    try{
      const json=target?.editor?.getEditorState?.()?.toJSON?.();
      const walk=node=>{
        if(!node||typeof node!=='object')return;
        if(typeof node.text==='string')out+=node.text;
        if(Array.isArray(node.children))for(const child of node.children)walk(child);
      };
      walk(json?.root);
    }catch{}
    return out;
  }
  function setComposerText(sourceEl, text='') {
    const target=findComposer(sourceEl);
    const editor=target?.editor;
    const val=String(text||'');
    if(editor?.setEditorState&&typeof IJ==='function'){
      try{
        editor.setEditorState(IJ(editor,buildPlainLexicalJson(val)));
        return true;
      }catch{}
    }
    const rootEl=editor?._rootElement||sourceEl?.querySelector?.('[contenteditable="true"]')||(sourceEl?.getAttribute?.('contenteditable')==='true'?sourceEl:null);
    if(rootEl){
      rootEl.textContent=val;
      if(typeof Event==='function'){
        try{rootEl.dispatchEvent(new Event('input',{bubbles:true}));}catch{}
      }
      return true;
    }
    return false;
  }
  function fileMentionScope(node) {
    if (node?.type !== 'contextScopeItemMention' && node?.type !== 'beautifulMention') return null;
    try {
      const raw = JSON.parse(node.data?.data || '');
      for (const kind of ['file', 'directory']) {
        const value = raw?.scopeItem?.case === kind ? raw.scopeItem.value : raw?.[kind];
        if (typeof value?.absoluteUri === 'string') return { scopeItem: { case: kind, value } };
      }
    } catch {}
    return null;
  }
  function countFileMentions(editor, kind, uri) {
    const root = editor.getEditorState?.()?.toJSON?.()?.root;
    if (!root) throw new Error('无法确认输入框中的文件引用');
    const count = node => {
      const item = fileMentionScope(node)?.scopeItem;
      return Number(item?.case === kind && item.value.absoluteUri === uri)
        + (node.children || []).reduce((sum, child) => sum + count(child), 0);
    };
    return count(root);
  }
  async function attachFileToComposer(fileInfo, sourceEl, { exact = false } = {}) {
    if(!fileInfo||typeof fileInfo!=='object')throw new Error('文件信息无效');
    const target=findComposer(sourceEl,{exact});
    if(!target||(!target.box&&!target.editor))throw new Error('未找到可用的会话输入框');
    const {box,editor}=target;
    if(fileInfo.mode==='media'&&(fileInfo.file||fileInfo.base64)&&typeof box?.attachFiles==='function'&&typeof File==='function'){
      let file=fileInfo.file;
      if(!file){
        const raw=atob(fileInfo.base64);
        const bytes=new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
        file=new File([bytes],fileInfo.name||'attachment',{type:fileInfo.mimeType||'application/octet-stream'});
      }
      const result=await box.attachFiles([file]);
      if(result===false||result?.ok===false)throw new Error('文件附件未添加');
      editor?.focus?.();
      box.getInputCardElement?.()?.scrollIntoView?.({behavior:'smooth',block:'nearest'});
      return {ok:true,mode:'media',name:fileInfo.name||''};
    }
    const uri=String(fileInfo.uri||'').trim();
    const isDir=Boolean(fileInfo.isDirectory||fileInfo.kind==='directory');
    if(editor&&uri){
      const kind=isDir?'directory':'file';
      const before=countFileMentions(editor,kind,uri);
      if(!isDir&&typeof MUa==='function')await MUa(editor,uri);
      else if(typeof Gy==='function'&&typeof Shd==='function')await Gy(editor,Shd(kind,uri));
      else throw new Error('当前输入框暂不支持直接引用该文件');
      if(countFileMentions(editor,kind,uri)<=before)throw new Error('文件引用未添加');
      try{
        editor.focus?.();
        box?.getInputCardElement?.()?.scrollIntoView?.({behavior:'smooth',block:'nearest'});
      }catch{}
      return {ok:true,mode:'mention',kind,name:fileInfo.name||''};
    }
    throw new Error('当前输入框暂不支持直接引用该文件');
  }
  function buildConversationScopeItem(conversationId, title = '', workspaceUri = '') {
    const bindings = globalThis.__agyNativeBindings;
    const schema = bindings?.commonSchemas?.ContextScopeItemSchema
      || bindings?.ctxSchema
      || I?.ContextScopeItemSchema
      || bindings?.I?.ContextScopeItemSchema;
    if (!schema) return null;
    const oneofs = Array.isArray(schema.oneofs) ? schema.oneofs : Object.values(schema.oneofs || {});
    const scopeOneof = oneofs.find(o => o?.name === 'scopeItem' || o?.localName === 'scopeItem') || oneofs[0];
    const candidateFields = Array.isArray(scopeOneof?.fields) && scopeOneof.fields.length
      ? scopeOneof.fields
      : (Array.isArray(schema.fields) ? schema.fields : []);
    const fieldName = f => String(f?.localName || f?.name || '');
    let convField = candidateFields.find(f =>
      /^(pastConversation|conversation|cascade|trajectory|chat)(Ref|Item|Summary|Context|History)?$/i.test(fieldName(f))
    );
    if (!convField) {
      convField = candidateFields.find(f => {
        const ln = fieldName(f);
        return !/subagent/i.test(ln) && /(conversation|cascade|trajectory)/i.test(ln);
      });
    }
    if (!convField) return null;
    const caseKey = fieldName(convField);
    if (convField.fieldKind === 'message' && convField.message) {
      const subFields = Array.isArray(convField.message.fields) ? convField.message.fields : [];
      const payload = {};
      for (const f of subFields) {
        const ln = fieldName(f);
        if (!ln) continue;
        if (/^(cascade|conversation|trajectory|chat)?id$/i.test(ln)) {
          payload[ln] = conversationId;
        } else if (/^(title|name|summary|label|displayName)$/i.test(ln)) {
          payload[ln] = title || conversationId;
        } else if (/uri$/i.test(ln)) {
          payload[ln] = /workspace/i.test(ln) ? (workspaceUri || '') : `conversation://${conversationId}`;
        } else if (/workspace/i.test(ln) && f.fieldKind === 'scalar') {
          if (workspaceUri) payload[ln] = workspaceUri;
        }
      }
      const subMsg = typeof Wb === 'function' ? Wb(convField.message, payload) : payload;
      return typeof Wb === 'function'
        ? Wb(schema, { scopeItem: { case: caseKey, value: subMsg } })
        : { scopeItem: { case: caseKey, value: subMsg } };
    }
    if (convField.fieldKind === 'scalar') {
      return typeof Wb === 'function'
        ? Wb(schema, { scopeItem: { case: caseKey, value: conversationId } })
        : { scopeItem: { case: caseKey, value: conversationId } };
    }
    return null;
  }
  async function attachConversationToComposer(convoInfo, sourceEl) {
    const id = String(convoInfo?.id || '').trim();
    if (!id) throw new Error('会话 ID 无效');
    const dirEntry = conversationDirectory()?.byId?.[id] || null;
    const summary = store()?.getState?.()?.trajectorySummaries?.summaries?.[id] || null;
    const title = String(
      convoInfo?.title ||
      dirEntry?.title ||
      summary?.annotations?.title ||
      summary?.summary ||
      ''
    ).trim();
    const workspaceUri = String(
      convoInfo?.workspaceUri ||
      dirEntry?.workspaceUri ||
      extractWorkspaceUriFromSummary(summary) ||
      ''
    ).trim();
    const anchor = sourceEl?.querySelector?.('[data-testid="agent-input-box"],[contenteditable="true"]') || sourceEl;
    const target = findComposer(anchor) || findComposer(sourceEl);
    if (!target || (!target.box && !target.editor)) {
      throw new Error('未找到可用的会话输入框');
    }
    const { box, editor } = target;
    if (editor && typeof Gy === 'function') {
      const scopeItem = buildConversationScopeItem(id, title, workspaceUri);
      if (scopeItem) {
        let beforeJson = '';
        try { beforeJson = JSON.stringify(editor.getEditorState?.()?.toJSON?.() || ''); } catch {}
        let inserted = false;
        try {
          Gy(editor, scopeItem);
          const afterJson = JSON.stringify(editor.getEditorState?.()?.toJSON?.() || '');
          inserted = Boolean(afterJson && afterJson !== beforeJson);
        } catch {}
        if (inserted) {
          editor.focus?.();
          box?.getInputCardElement?.()?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
          return { ok: true, mode: 'mention', kind: 'conversation', id, title };
        }
      }
    }
    const safeTitle = (title || id.slice(0, 8)).replace(/[\[\]()]/g, ' ').replace(/\s+/g, ' ').trim() || id.slice(0, 8);
    const token = `[${safeTitle}](conversation://${id}) `;
    if (editor?.getEditorState && editor?.setEditorState && typeof IJ === 'function') {
      try {
        const doc = editor.getEditorState()?.toJSON?.();
        if (doc?.root && Array.isArray(doc.root.children)) {
          const cloned = JSON.parse(JSON.stringify(doc));
          let targetPara = null;
          for (let i = cloned.root.children.length - 1; i >= 0; i--) {
            if (cloned.root.children[i]?.type === 'paragraph' && Array.isArray(cloned.root.children[i].children)) {
              targetPara = cloned.root.children[i];
              break;
            }
          }
          if (!targetPara) {
            targetPara = { children: [], direction: null, format: '', indent: 0, textFormat: 0, textStyle: 'paragraph', type: 'paragraph', version: 1 };
            cloned.root.children.push(targetPara);
          }
          const lastChild = targetPara.children[targetPara.children.length - 1];
          const needsLeadingSpace = targetPara.children.length > 0
            && !(lastChild?.type === 'text' && /\s$/.test(String(lastChild.text || '')));
          const piece = needsLeadingSpace ? ` ${token}` : token;
          targetPara.children.push({ detail: 0, format: 0, mode: 'normal', style: '', text: piece, type: 'text', version: 1 });
          editor.setEditorState(IJ(editor, JSON.stringify(cloned)));
          const updatedJson = JSON.stringify(editor.getEditorState?.()?.toJSON?.() || '');
          if (updatedJson.includes(`conversation://${id}`)) {
            editor.focus?.();
            box?.getInputCardElement?.()?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
            return { ok: true, mode: 'link', kind: 'conversation', id, title };
          }
        }
      } catch {}
    }
    const rootEl = editor?._rootElement || sourceEl?.querySelector?.('[contenteditable="true"]');
    if (editor?.focus) editor.focus();
    else rootEl?.focus?.();
    if (rootEl && typeof window !== 'undefined' && typeof document !== 'undefined') {
      try {
        const sel = window.getSelection?.();
        if (sel && (!sel.rangeCount || !rootEl.contains(sel.anchorNode))) {
          const range = document.createRange();
          range.selectNodeContents(rootEl);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } catch {}
      try { document.execCommand?.('insertText', false, token); } catch {}
    }
    const currentAfter = getComposerText(anchor);
    if (!currentAfter.includes(`conversation://${id}`)) {
      let hasRichNodes = false;
      try {
        const checkRich = node => {
          if (!node || typeof node !== 'object' || hasRichNodes) return;
          if (node.type && !['root', 'paragraph', 'text', 'linebreak'].includes(node.type)) {
            hasRichNodes = true;
            return;
          }
          if (Array.isArray(node.children)) for (const ch of node.children) checkRich(ch);
        };
        checkRich(editor?.getEditorState?.()?.toJSON?.()?.root);
      } catch {}
      if (!hasRichNodes) {
        const prev = currentAfter;
        setComposerText(anchor, prev ? `${prev.trimEnd()} ${token}` : token);
      }
    }
    box?.getInputCardElement?.()?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    return { ok: true, mode: 'link', kind: 'conversation', id, title };
  }
  let originalSend,wrappedSend,sendService,originalResolve,resolveWrapped;
  let runtimeEnabled=true;
  const requestHandlers=[];
  const internalRequests=new Map();
  const lastRequestTemplates=new Map();
  let latestRequestTemplate=null;
  const projectOverrides=new Map();
  const beforeDirectoryHooks=new Set();
  const enabledListeners=new Set();
  const tailNoteProviders=new Set();
  const beforeBackgroundSendHooks=new Set();
  const requestActiveHooks=new Set();
  let sideChatOps=null;
  const conversationBusy=new Map();
  let longOperationCid='';
  const handlerError=(id,error)=>{try{console.warn?.(`[agy-max] adapter handler ${id||'?'} failed`,error);}catch{}};
  // Plugins register ordered request handlers; each gets the outgoing payload/config, may change it, and errors are logged and skipped.
  function onRequest(fn,{order=50,id='',types=null}={}){
    if(typeof fn!=='function')return()=>{};
    const entry={fn,order:Number.isFinite(order)?order:50,id,types:Array.isArray(types)?types:null};
    requestHandlers.push(entry);
    requestHandlers.sort((a,b)=>a.order-b.order);
    installRequestOverrides();
    return()=>{const i=requestHandlers.indexOf(entry);if(i>=0)requestHandlers.splice(i,1);installRequestOverrides();};
  }
  // A plugin can mark a request as internal (keep-alive/compaction) so other plugins' request handlers leave it alone.
  function beginInternalRequest(cascadeId){
    if(!cascadeId)return()=>{};
    internalRequests.set(cascadeId,(internalRequests.get(cascadeId)||0)+1);
    let released=false;
    return()=>{if(released)return;released=true;const n=(internalRequests.get(cascadeId)||0)-1;if(n>0)internalRequests.set(cascadeId,n);else internalRequests.delete(cascadeId);};
  }
  const isInternalRequest = cascadeId => Boolean(cascadeId&&(internalRequests.get(cascadeId)||0)>0);
  const hasInternalRequests = () => internalRequests.size>0;
  // Plugins may need the request wrapper kept while the master switch is off (e.g. draft paste chips).
  const requestHooksWanted = () => runtimeEnabled || [...requestActiveHooks].some(fn=>{try{return Boolean(fn());}catch{return false;}});
  const AUXILIARY_DISPATCH_RE=/^(?:title|summary|side|keepalive|auxiliary)$/i;
  function isAuxiliarySendPayload(payload){
    if(!payload||typeof payload!=='object')return false;
    if(payload.isAuxiliary===true||payload.sideDispatch===true||payload.auxiliary===true)return true;
    const tag=String(payload.agent||payload.purpose||payload.dispatchKind||payload.metadata?.purpose||'').trim();
    return Boolean(tag&&AUXILIARY_DISPATCH_RE.test(tag));
  }
  function captureTemplate(payload){
    const outCid=payload?.cascadeId||'';
    if(!outCid)return;
    const prev=lastRequestTemplates.get(outCid);
    const nextTmpl={
      ...(prev||{}),
      ...(payload?.metadata?{metadata:payload.metadata}:{}),
      ...(payload?.cascadeConfig?{cascadeConfig:payload.cascadeConfig}:{}),
      ...(payload?.clientType!=null?{clientType:payload.clientType}:{})
    };
    lastRequestTemplates.set(outCid,nextTmpl);
    if(nextTmpl.metadata||nextTmpl.cascadeConfig||nextTmpl.clientType!=null)latestRequestTemplate=nextTmpl;
  }
  function installRequestOverrides(source){
    try {
      const candidate=service(source);
      if(candidate&&candidate!==sendService){
        if(sendService&&originalSend&&sendService.sendUserCascadeMessage===wrappedSend){
          sendService.sendUserCascadeMessage=originalSend;
        }
        sendService=candidate;
        // A service copied from the wrapped one already carries wrappedSend; taking it as native would make it call itself forever.
        if(sendService.sendUserCascadeMessage!==wrappedSend){originalSend=sendService.sendUserCascadeMessage;wrappedSend=null;}
      }
    } catch { /* Conversation service may not be mounted yet (e.g. cold start or non-conversation route). */ }
    const resolveName=hookNames.resolve;
    if(resolveName&&typeof globalThis[resolveName]==='function'){
      originalResolve ||= globalThis[resolveName];
      resolveWrapped ||= function(...args){
        let config=originalResolve.apply(this,args);
        if(!runtimeEnabled||!requestHandlers.length)return config;
        const activeCid=activeRouteCascadeId();
        const ctx={
          type:'resolve',config,cascadeId:activeCid,internal:isInternalRequest(activeCid),runtimeEnabled:true,
          sendService:()=>sendService,kit
        };
        for(const h of requestHandlers){
          if(h.types&&!h.types.includes('resolve'))continue;
          try{const r=h.fn(ctx);if(r&&Object.prototype.hasOwnProperty.call(r,'config'))ctx.config=r.config;}catch(error){handlerError(h.id,error);}
        }
        return ctx.config;
      };
      if(runtimeEnabled&&requestHandlers.length)globalThis[resolveName]=resolveWrapped;
      else if(globalThis[resolveName]===resolveWrapped)globalThis[resolveName]=originalResolve;
    }
    if(sendService&&originalSend){
      wrappedSend ||= async function(payload,...args){
        const thisService=this;
        if(!requestHooksWanted())return originalSend.apply(thisService,[payload,...args]);
        const cascadeId=payload?.cascadeId||'';
        const auxiliary=isAuxiliarySendPayload(payload);
        const internal=isInternalRequest(cascadeId)||auxiliary;
        const ctx={
          type:'send',payload,cascadeId,internal,auxiliary,runtimeEnabled,
          templateCaptured:false,aborted:null,postSuccess:[],postError:[],
          sendService,originalSend,
          captureTemplate(){if(this.internal){this.templateCaptured=true;return;}if(!this.templateCaptured){captureTemplate(this.payload);this.templateCaptured=true;}},
          callNative(nextPayload){return originalSend.apply(thisService,[nextPayload,...args]);},
          markSent(){for(const fn of this.postSuccess){try{fn();}catch(error){handlerError('post-success',error);}}},
          markFailed(error){for(const fn of this.postError){try{fn(error);}catch(err){handlerError('post-error',err);}}},
          abort(error){this.aborted=error||new Error('request aborted');},
          kit
        };
        for(const h of requestHandlers){
          if(h.types&&!h.types.includes('send'))continue;
          let result;
          try{result=await h.fn(ctx);}catch(error){handlerError(h.id,error);continue;}
          if(ctx.aborted){ctx.captureTemplate();throw ctx.aborted;}
          if(result&&Object.prototype.hasOwnProperty.call(result,'handled')){
            ctx.captureTemplate();
            return await result.handled;
          }
          if(result&&Object.prototype.hasOwnProperty.call(result,'payload'))ctx.payload=result.payload;
        }
        ctx.captureTemplate();
        try{const res=await ctx.callNative(ctx.payload);ctx.markSent();return res;}
        catch(error){ctx.markFailed(error);throw error;}
      };
      sendService.sendUserCascadeMessage=requestHooksWanted()?wrappedSend:originalSend;
    }
  }
  const ensureHookListeners=new Set();
  function ensureRequestHook(source){
    if(!requestHooksWanted())return false;
    try{installRequestOverrides(source);}catch{return false;}
    for(const fn of ensureHookListeners){try{fn(source);}catch(error){handlerError('ensure-hook',error);}}
    return Boolean(sendService&&originalSend&&sendService.sendUserCascadeMessage===wrappedSend);
  }
  async function cancelInvocation(cascadeId){
    if(!cascadeId)return false;
    try{await (sendService||service())?.cancelCascadeInvocation?.({cascadeId});return true;}catch{return false;}
  }
  async function sendPlainUserMessage(cascadeId,text,{allowComposerFallback=false,preferService=false}={}){
    if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(cascadeId||''))return false;
    const prompt=String(text||'').trim();
    if(!prompt)return false;
    if(!runBeforeBackgroundSend(cascadeId,allowComposerFallback))return false;
    installRequestOverrides();
    const item=(typeof I==='object'&&I?.TextOrScopeItemSchema&&typeof Wb==='function')
      ?Wb(I.TextOrScopeItemSchema,{chunk:{case:'text',value:prompt}})
      :{chunk:{case:'text',value:prompt}};
    const candidates=typeof document!=='undefined'?[
      ...(document.querySelectorAll?.('.surface-composer-card,[data-testid="agent-input-box"],[data-testid="user-input-step"]')||[]),
      pageSource()
    ].filter(Boolean):[];
    let fallbackChatCtx=null;
    for(const el of candidates){
      const list=providers(el);
      const chatCtx=list.find(p=>typeof p.value?.sendMessage==='function')?.value;
      if(!chatCtx)continue;
      const ctxCid=chatCtx.cascadeContext?.state?.conversationId
        ||list.find(p=>typeof p.value?.cascadeId==='string')?.value?.cascadeId
        ||'';
      if(ctxCid===cascadeId){
        await chatCtx.sendMessage({type:1,cascadeId,items:[item],media:[]});
        return true;
      }
      if(!fallbackChatCtx&&!isNestedComposer(el))fallbackChatCtx=chatCtx;
    }
    // Background senders reuse the last request the client itself sent, so the message keeps its model and settings.
    const tmpl=preferService?(lastRequestTemplates.get(cascadeId)||latestRequestTemplate):null;
    const templatedSvc=tmpl?.metadata?(sendService||service()):null;
    if(typeof templatedSvc?.sendUserCascadeMessage==='function'){
      let cfg=null;
      try{
        const base=tmpl.cascadeConfig||(typeof originalResolve==='function'?originalResolve():(typeof globalThis[hookNames.resolve]==='function'?globalThis[hookNames.resolve]():null));
        cfg=base&&typeof I==='object'&&I?.CascadeConfigSchema&&typeof Wb==='function'?Wb(I.CascadeConfigSchema,base):base;
      }catch{cfg=tmpl.cascadeConfig||null;}
      await templatedSvc.sendUserCascadeMessage({metadata:tmpl.metadata,...(tmpl.clientType!=null?{clientType:tmpl.clientType}:{}),...(cfg?{cascadeConfig:cfg}:{}),cascadeId,items:[item]});
      return true;
    }
    if(allowComposerFallback&&fallbackChatCtx){
      await fallbackChatCtx.sendMessage({type:1,cascadeId,items:[item],media:[]});
      return true;
    }
    const svc=sendService||service();
    if(typeof svc?.sendUserCascadeMessage==='function'){
      await svc.sendUserCascadeMessage({cascadeId,items:[item]});
      return true;
    }
    return false;
  }
  async function sendChatMessage(cascadeId,text){
    return sendPlainUserMessage(cascadeId,text);
  }
  function runBeforeBackgroundSend(cascadeId,allowComposerFallback){
    for(const fn of beforeBackgroundSendHooks){
      try{if(fn(cascadeId,allowComposerFallback)===false)return false;}catch(error){handlerError('before-background-send',error);}
    }
    return true;
  }
  function activeRouteCascadeId(){
    try{return typeof location!=='undefined'?location.pathname?.match(/^\/c\/([a-zA-Z0-9_-]+)/)?.[1]||'':'';}catch{return '';}
  }
  // Official Antigravity enums:
  // CascadeRunStatus: UNSPECIFIED=0, IDLE=1, RUNNING=2, CANCELING=3, BUSY=4
  // CortexStepStatus: PENDING=1, RUNNING=2, DONE=3, CLEARED=5, CANCELED=6, ERROR=7, GENERATING=8, WAITING=9, QUEUED=11, INTERRUPTED=12
  // ExecutorTerminationReason: UNSPECIFIED=0 (proto default; an idle client reports it too, so it proves nothing), ERROR=1, USER_CANCELED=2, MAX_INVOCATIONS=3, NO_TOOL_CALL=4,
  //   MAX_FORCED_INVOCATIONS=6, EARLY_CONTINUE=7 (continuing!), TERMINAL_STEP_TYPE=8, TERMINAL_CUSTOM_HOOK=9, INJECTED_RESPONSE=10, MAX_TOKEN_BUDGET_EXCEEDED=11, CHAINED=12 (continuing!)
  const TERMINAL_EXECUTOR_REASONS=new Set([1,2,3,4,6,8,9,10,11]);
  function isRunningCascadeStatus(status){
    return status===2||status===3||status===4||status==='RUNNING'||status==='WORKING'||status==='BUSY'||status==='CANCELING'||status==='WAITING';
  }
  function isStepStatusInFlight(status){
    return status===1||status===2||status===8||status===9||status===11
      ||status==='PENDING'||status==='RUNNING'||status==='GENERATING'||status==='WAITING'||status==='QUEUED';
  }
  function isTurnTailTrulySettled({tailCase='',tailStatus=null,toolCallCount=0,terminationReason=undefined}={}){
    if(isStepStatusInFlight(tailStatus))return false;
    if(terminationReason===7||terminationReason===12)return false;
    if(TERMINAL_EXECUTOR_REASONS.has(terminationReason))return true;
    // Canceled / errored / interrupted tail: the turn already stopped.
    if(tailStatus===6||tailStatus===7||tailStatus===12)return true;
    // Otherwise require positive proof that the last step is a completed final answer.
    if(!tailCase)return true;
    if(tailCase==='errorMessage'||/checkpoint|compaction/i.test(tailCase))return true;
    if(tailCase==='plannerResponse'){
      if(toolCallCount>0)return false;
      return tailStatus==null||tailStatus===0||tailStatus===3||tailStatus==='DONE';
    }
    return false;
  }
  function hasLexicalDraftContent(node){
    if(!node||typeof node!=='object')return false;
    if(typeof node.text==='string'&&node.text.trim().length>0)return true;
    if(node.type&&node.type!=='root'&&node.type!=='paragraph'&&node.type!=='text'&&node.type!=='linebreak')return true;
    if(Array.isArray(node.children))return node.children.some(hasLexicalDraftContent);
    return false;
  }
  function hasComposerDraftOrMedia(cascadeId=''){
    if(!cascadeId)return false;
    try{
      const draft=store()?.getState?.()?.inputDrafts?.drafts?.[cascadeId];
      if(draft){
        if(Array.isArray(draft.media)&&draft.media.length>0)return true;
        if(draft.editorStateJson?.root&&hasLexicalDraftContent(draft.editorStateJson.root))return true;
      }
    }catch{}
    try{
      if(typeof document?.querySelectorAll==='function'){
        for(const card of document.querySelectorAll('.surface-composer-card,[data-testid="agent-input-box"]')){
          if(isNestedComposer(card))continue;
          const cid=composerCascadeId(card);
          if(cid&&cid!==cascadeId)continue;
          if(card.querySelector?.('[data-testid="input-attachment-open"],[data-testid="input-attachment-remove"],.agy-inline-img-chip'))return true;
          if(getComposerText(card).trim().length>0)return true;
        }
      }
    }catch{}
    return false;
  }
  function hasVisibleStopButtonForCascade(cascadeId=''){
    try{
      if(typeof document?.querySelectorAll!=='function')return false;
      for(const card of document.querySelectorAll('.surface-composer-card,[data-testid="agent-input-box"]')){
        if(cascadeId&&isNestedComposer(card))continue;
        const cid=composerCascadeId(card);
        if(cid&&cascadeId&&cid!==cascadeId)continue;
        if(card.querySelector?.('[data-testid*="stop" i],button[aria-label*="Stop" i],button[aria-label*="Cancel" i],button[aria-label*="停止"]'))return true;
      }
    }catch{}
    return false;
  }
  function findChatContextForCascade(cascadeId=''){
    const stepHandlerHook=globalThis.__agyNativeBindings?.stepHandlerHook;
    const candidates=typeof document!=='undefined'?[
      ...(document.querySelectorAll?.('[data-testid="user-input-step"],[data-testid="agent-response"],[data-testid="conversation-view"],.surface-composer-card,[data-testid="agent-input-box"]')||[]),
      pageSource()
    ].filter(Boolean):[];
    let fallback=null;
    for(const el of candidates){
      const list=providers(el);
      const stepCtx=list.find(p=>typeof p.value?.stepHandler?.revertToIndex==='function')?.value;
      if(!stepCtx)continue;
      const sendCtx=typeof stepCtx.sendMessage==='function'?stepCtx:list.find(p=>typeof p.value?.sendMessage==='function')?.value;
      const ctxCid=stepCtx.cascadeContext?.state?.conversationId||sendCtx?.cascadeContext?.state?.conversationId||list.find(p=>typeof p.value?.cascadeId==='string')?.value?.cascadeId||'';
      const merged={stepHandler:stepCtx.stepHandler,sendMessage:typeof sendCtx?.sendMessage==='function'?sendCtx.sendMessage.bind(sendCtx):null};
      if(cascadeId&&ctxCid===cascadeId)return merged;
      if(!fallback&&!isNestedComposer(el))fallback=(cascadeId&&ctxCid&&ctxCid!==cascadeId)?{stepHandler:stepCtx.stepHandler,sendMessage:null}:merged;
    }
    if(fallback)return fallback;
    if(typeof stepHandlerHook==='function'){
      try{const sh=stepHandlerHook()?.stepHandler;if(typeof sh?.revertToIndex==='function')return {stepHandler:sh,sendMessage:null};}catch{}
    }
    return null;
  }
  let lastActivitySummaries,lastExternalActivitySummaries,hasBackgroundActivity=false;
  function languageServerBusy(){
    if(disposed)return null;
    if(longOperationCid||hasVisibleStopButtonForCascade())return true;
    const provided=providers(pageSource());
    const registry=provided.find(p=>typeof p.value?.getAgentStates==='function')?.value;
    for(const {provider} of registry?.getAgentStates()?.values?.()||[]){
      const state=provider?.getState?.();
      if(state&&(isRunningCascadeStatus(state.status)||[7,12].includes(state.executorMetadata?.terminationReason)))return true;
    }
    const trajectory=provided.find(p=>p.value?.store?.getState)?.value.store.getState()?.trajectorySummaries;
    const summaries=trajectory?.summaries,external=trajectory?.externalSummaries;
    if(trajectory?.hasLoadedInitialSummaries!==true||!summaries||typeof summaries!=='object')return null;
    if(summaries!==lastActivitySummaries||external!==lastExternalActivitySummaries){
      const isBusy=s=>Boolean(s&&!s.killed&&(isRunningCascadeStatus(s.status)||s.notFullyIdle||s.hasRunningSubagents||s.backgroundTaskCount>0||s.waitingSteps?.length));
      hasBackgroundActivity=Object.values(summaries).some(isBusy)||Object.values(external||{}).some(isBusy);
      lastActivitySummaries=summaries;
      lastExternalActivitySummaries=external;
    }
    return hasBackgroundActivity;
  }
  function installPage(component) {
    const r=router(); if (!r || typeof VD!=='function') return false;
    const onPowertools=typeof location!=='undefined'&&location.pathname==='/powertools';
    const existing=r.routesById?.['/manager-layout/manager-landing-layout/powertools'];
    if (existing) {
      existing.update({component});
      if(onPowertools)void r.navigate({to:'/customizations',replace:true}).then(()=>r.navigate({to:'/powertools',replace:true}));
      return true;
    }
    if(!onPowertools&&(r.state?.isLoading||r.state?.status==='pending'||r.state?.pendingMatches?.length))return false;
    const parent=r.routesById?.['/manager-layout/manager-landing-layout'];
    if (!parent) return false;
    const pending=parent.children.find(route=>route.options.path==='/powertools');
    if(pending)pending.update({component});else parent.addChildren([...parent.children,VD({getParentRoute:()=>parent,path:'/powertools',component})]);
    r.routeTree = null;
    r.update({routeTree:r.options.routeTree});
    if(onPowertools||(Array.isArray(r.state?.matches)&&!r.state.matches.length))void r.load();
    return true;
  }
  // The reply after the last tool call is the final answer; earlier planner text is progress chatter.
  function latestTurnReplyFromSteps(steps) {
    let trailing = [], lastText = '';
    for (const item of Array.isArray(steps) ? steps : []) {
      const c = item?.step?.case, v = item?.step?.value;
      if (!c || ['systemMessage', 'checkpoint', 'ephemeralMessage'].includes(c)) continue;
      if (c === 'userInput') { trailing = []; lastText = ''; continue; }
      const text = String(c === 'plannerResponse' ? (v?.modifiedResponse || v?.response || '') : c === 'notifyUser' ? (v?.message || '') : '').trim();
      if (text) lastText = text;
      const resets = c === 'plannerResponse' ? Boolean(v?.toolCalls?.length) : c !== 'notifyUser';
      if (resets) trailing = [];
      else if (text) trailing.push(text);
    }
    const terminalReply = trailing.join('\n\n').trim();
    return { terminalReply, finalReply: (terminalReply || lastText).trim() };
  }
  const validCascadeId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id);
  async function updateConversationAnnotations(ids, patch) {
    if (!ids.length || !ids.every(validCascadeId)) throw new Error('会话 ID 无效');
    const svc = service();
    if (typeof svc.updateConversationAnnotations !== 'function') throw new Error('当前客户端不支持更新会话');
    const st = store();
    const requestId = `agy-annotation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    st?.dispatch?.({ type: 'trajectorySummaries/applyOptimisticAnnotationBatch', payload: { cascadeIds: ids, annotations: patch, requestId } });
    const annotations = typeof YF === 'object' && YF?.ConversationAnnotationsSchema && typeof Wb === 'function'
      ? Wb(YF.ConversationAnnotationsSchema, patch)
      : patch;
    try {
      await svc.updateConversationAnnotations(ids, annotations, true);
      st?.dispatch?.({ type: 'trajectorySummaries/settleOptimisticAnnotationBatch', payload: { cascadeIds: ids, requestId } });
      if (typeof setTimeout === 'function') {
        setTimeout(() => { st?.dispatch?.({ type: 'trajectorySummaries/dropOptimisticAnnotationBatch', payload: { cascadeIds: ids, requestId } }); }, 3000);
      }
    } catch (error) {
      st?.dispatch?.({ type: 'trajectorySummaries/dropOptimisticAnnotationBatch', payload: { cascadeIds: ids, requestId } });
      throw error;
    }
  }
  const customSidePanelEntries = new Map();
  function featureRegistry() {
    return providers(pageSource()).find(p => p.value?.getCache instanceof Map && typeof p.value?.get === 'function')?.value || null;
  }
  function refreshAuxSidePanel() {
    try {
      const target = typeof document !== 'undefined'
        ? (document.querySelector('[data-testid="side-panel-new-tab-view"]') || document.querySelector('[data-side-panel-strip]'))
        : null;
      for (let node = fiber(target); node; node = node.return) {
        if (typeof node.type !== 'function') continue;
        for (let h = node.memoizedState; h && typeof h === 'object'; h = h.next) {
          if (typeof h.memoizedState === 'number' && typeof h.queue?.dispatch === 'function') {
            const cur = h.memoizedState;
            h.queue.dispatch(cur + 1);
            setTimeout(() => { try { h.queue.dispatch(cur); } catch {} }, 0);
            return;
          }
        }
      }
    } catch { /* Best effort refresh. */ }
  }
  function setCustomSidePanel(key, descriptor, skipIfPresent = false) {
    if (!key) return false;
    const feat = featureRegistry();
    if (!feat) {
      if (!descriptor) customSidePanelEntries.delete(key);
      return false;
    }
    const current = feat.get('customSidePanels');
    if (!(current instanceof Map)) return false;
    if (descriptor && skipIfPresent && current.has(key)) return true;
    const entries = [...current.entries()].filter(([k]) => k !== key);
    if (descriptor) {
      entries.push([key, descriptor]);
      customSidePanelEntries.set(key, descriptor);
    } else {
      if (!current.has(key) && !customSidePanelEntries.has(key)) return true;
      customSidePanelEntries.delete(key);
    }
    feat.getCache.set('customSidePanels', new Map(entries));
    refreshAuxSidePanel();
    return true;
  }
  function clearCustomSidePanels() {
    if (!customSidePanelEntries.size) return;
    const feat = featureRegistry();
    const current = feat?.get?.('customSidePanels');
    if (feat && current instanceof Map) {
      const entries = [...current.entries()].filter(([k]) => !customSidePanelEntries.has(k));
      feat.getCache.set('customSidePanels', new Map(entries));
      refreshAuxSidePanel();
    }
    customSidePanelEntries.clear();
  }
  function openMaxSidecarPane() {
    if (typeof document === 'undefined') return false;
    const slotSel = ':is([data-testid="sidecar-iframe-slot"]:is([data-sidecar-id="agy-max/inspector"],[data-sidecar-id="inspector"]),[data-agy-max-aux-host])[data-visible="true"]';
    if (document.querySelector(slotSel)) return true;
    const item = document.querySelector('[data-testid="plugins-submenu-item"][data-sidecar-id="agy-max/inspector"],[data-testid="plugins-submenu-item"][data-sidecar-id="inspector"]');
    if (item) { item.click?.(); return true; }
    const cid = activeRouteCascadeId();
    const st = store();
    const feat = featureRegistry();
    const ext = feat?.get?.('extensibility');
    if (!cid || !st) return false;
    const isMax = item => item?.sidecarId === 'agy-max/inspector' || item?.sidecarId === 'inspector';
    try {
      const snapshot = ext?.provider?.getState?.();
      const sidecar = Array.isArray(snapshot) ? snapshot.find(isMax) : null;
      const view = sidecar?.config?.uiConfig?.views?.find(v => v.entrypoint === 1); // Native AUX_PANE entry point.
      const path = view?.path || '/';
      const legacyViews = snapshot?.views || ext?.getViews?.();
      const legacyView = Array.isArray(legacyViews) ? legacyViews.find(isMax) : null;
      const sidecarView = view && sidecar.baseUrl
        ? { sidecarId: sidecar.sidecarId, path, url: ext.resolveSidecarUrl?.(sidecar.baseUrl, path), title: view.title }
        : legacyView;
      if (!sidecarView?.url) return false;
      const panelScope = { kind: 'cascadeId', cascadeId: cid };
      const { sidecarId, url, title = 'Antigravity Max' } = sidecarView;
      const viewPath = sidecarView.path || '/';
      const content = { type: 'sidecarView', sidecarView: { sidecarId, path: viewPath, url, title } };
      const tabId = `sidecar__${sidecarId}__${viewPath}`;
      const redesigned = feat?.get?.('auxPaneComponent')?.redesignEnabled === true;
      const state = st.getState();
      const slice = redesigned && state?.sidePanelV2 ? 'sidePanelV2' : redesigned && state?.auxPane ? 'auxPane' : 'sidePanel';
      st.dispatch({ type: `${slice}/setContent`, payload: { panelScope, content, tabId, keepOpen: true } });
      const openAction = slice === 'auxPane' ? 'auxPane/setOpen' : 'sidePanel/setSidePanelOpen';
      st.dispatch({ type: openAction, payload: { panelScope, isOpen: true } });
      return true;
    } catch {}
    return false;
  }
  function recentWorkspaces() {
    const s=store()?.getState?.();
    const summaries=s?.trajectorySummaries?.summaries;
    if(!summaries||typeof summaries!=='object')return [];
    const byUri=new Map();
    for(const summary of Object.values(summaries)){
      if(!summary)continue;
      const uri=extractWorkspaceUriFromSummary(summary);
      if(!uri)continue;
      const meta=summary.trajectoryMetadata||{};
      const modifiedSec=Number(summary.lastModifiedTime?.seconds||meta.createdAt?.seconds||summary.createdTime?.seconds||0);
      const updatedAtMs=modifiedSec>0?modifiedSec*1000:0;
      const key=uri.replace(/^file:\/\/\/[A-Z]:/i,drive=>drive.toLowerCase());
      const prev=byUri.get(key);
      if(!prev||updatedAtMs>prev.updatedAtMs){
        byUri.set(key,{uri,name:workspaceNameFromUri(uri)||uri,updatedAtMs});
      }
    }
    return [...byUri.values()].sort((a,b)=>(b.updatedAtMs-a.updatedAtMs)||a.name.localeCompare(b.name)).slice(0,20);
  }
  function sidebarProjects() {
    const list=store()?.getState?.()?.sidebarProjects?.projects;
    return Array.isArray(list)?list:[];
  }
  function isSidecarInternalProject(id,name,folderUri,projObj=null,sidecarIds=null) {
    if(projObj?.sidecar)return true;
    const uri=String(folderUri||'').toLowerCase();
    if(uri.includes('/sidecar_data/')||uri.includes('\\sidecar_data\\'))return true;
    const cleanName=String(name||'').trim();
    if(sidecarIds&&sidecarIds.has(id))return true;
    if(cleanName&&/^[a-z0-9_.-]+\/(?:inspector|swarm_board)$/i.test(cleanName))return true;
    return false;
  }
  function movableProjects(includeProjectId='') {
    const sidecarIds=new Set();
    try{
      const ext=featureRegistry()?.get?.('extensibility');
      const rawSidecars=ext?.provider?.getState?.()?.sidecars||ext?.getSidecars?.()||[];
      for(const sc of Array.isArray(rawSidecars)?rawSidecars:[]){
        const pid=sc?.userConfig?.projectId||sc?.projectId;
        if(typeof pid==='string'&&pid)sidecarIds.add(pid);
      }
    }catch{}
    const byId=new Map();
    for(const item of sidebarProjects()){
      const id=String(item?.id||'').trim();
      if(!id||id==='outside-of-project'||id==='standalone')continue;
      const folderUri=Array.isArray(item?.folderUris)?item.folderUris[0]||'':(item?.folderUri||'');
      const name=String(item?.name||item?.label||workspaceNameFromUri(folderUri)||id).trim();
      if(id!==includeProjectId&&isSidecarInternalProject(id,name,folderUri,item,sidecarIds))continue;
      const kind=String(folderUri).includes('/ssh-projects/')?'ssh':'folder';
      byId.set(id,{id,name,archived:false,folderUri,kind});
    }
    const pms=providers(pageSource()).find(p=>p.value?.core?.projectManagementService)?.value?.core?.projectManagementService;
    const pStates=pms?.projectsStateProvider?.getState?.();
    if(Array.isArray(pStates)){
      for(const entry of pStates){
        const proj=entry?.project||entry;
        const id=String(proj?.id||'').trim();
        if(!id||id==='outside-of-project'||id==='standalone'||entry?.isPlaceholder||proj?.coordinator)continue;
        const prev=byId.get(id);
        const name=String(proj?.name||prev?.name||id).trim();
        const folderUri=prev?.folderUri||'';
        if(id!==includeProjectId&&isSidecarInternalProject(id,name,folderUri,proj,sidecarIds)){
          byId.delete(id);
          continue;
        }
        const archived=Boolean(proj?.archived);
        if(archived&&id!==includeProjectId){
          byId.delete(id);
          continue;
        }
        const kind=proj?.backendType===2||proj?.backendType===3?'cloud':(prev?.kind||'folder');
        byId.set(id,{id,name,archived,folderUri,kind});
      }
    }
    return [...byId.values()];
  }
  function projectIdFromElement(element) {
    for(let node=fiber(element);node;node=node.return){
      if(typeof node.memoizedProps?.projectId==='string'&&node.memoizedProps.projectId)return node.memoizedProps.projectId;
    }
    return '';
  }
  async function createNativeProject({id,name,folderUri,navigate=true}={}) {
    const core=providers(pageSource()).find(p=>p.value?.core?.projectManagementService)?.value?.core;
    const pms=core?.projectManagementService;
    if(!pms||typeof pms.createProject!=='function')throw new Error('当前 Antigravity 客户端暂不支持原生项目创建接口');
    const nb=globalThis.__agyNativeBindings||{};
    const resSchema=nb.projectResourceSchema;
    const projSchema=nb.projectSchema;
    const factory=nb.createProjectFactory;
    const resProto=typeof Wb==='function'&&resSchema
      ?Wb(resSchema,{type:{case:'folderUri',value:folderUri}})
      :{type:{case:'folderUri',value:folderUri}};
    const projProto=typeof factory==='function'
      ?factory(name,id,[resProto],false)
      :(typeof Wb==='function'&&projSchema
        ?Wb(projSchema,{id,name,projectResources:{resources:[resProto]},isWorkspaceOnly:false})
        :{id,name,projectResources:{resources:[resProto]},isWorkspaceOnly:false});
    await pms.createProject(projProto);
    try{core.storageService?.store?.('lastCreatedProjectId',id);}catch{}
    if(navigate!==false){
      try{
        const r=router();
        if(typeof r?.navigate==='function')await r.navigate({to:'/',search:{project:id}});
      }catch{}
    }
    return {ok:true,projectId:id};
  }
  // Conversation operations for plugins that act on conversations other than the visible one.
  const folderKey=uri=>String(uri||'').trim().replace(/[\\/]+$/,'').replace(/^file:\/\/\/[A-Z]:/i,drive=>drive.toLowerCase());
  function resolveModelId(requested='') {
    const raw=String(requested||'').trim();
    if(!raw||raw.toLowerCase()==='auto')return '';
    const models=capabilities()?.models||[];
    const lower=raw.toLowerCase();
    const exact=models.find(m=>String(m?.modelId||'').toLowerCase()===lower||String(m?.label||'').toLowerCase()===lower);
    if(exact)return String(exact.modelId||exact.label);
    const partial=models.find(m=>String(m?.modelId||'').toLowerCase().includes(lower)||String(m?.label||'').toLowerCase().includes(lower));
    return partial?String(partial.modelId||partial.label):raw;
  }
  function listConversations() {
    const activeId=activeRouteCascadeId();
    const focused=typeof document==='undefined'?true:(document.hasFocus?.()!==false);
    const dir=conversationDirectory(activeId,focused);
    const summaries=store()?.getState?.()?.trajectorySummaries?.summaries||{};
    const cap=capabilities();
    const conversations=[];
    const counts={total:0,running:0,waiting:0,unread:0,idle:0,failed:0};
    for(const rec of Object.values(dir.byId||{})){
      if(!rec||rec.archived)continue;
      const summary=summaries?.[rec.id]||null;
      const exec=executionState(rec.id);
      const waiting=Boolean(exec?.live?.waiting||(exec?.waitingStepsCount||0)>0||(Array.isArray(summary?.waitingSteps)&&summary.waitingSteps.length>0));
      const errorText=String(exec?.live?.errorText||exec?.live?.genError||'').trim();
      const failed=Boolean(errorText||summary?.status===5||summary?.hasError);
      const running=Boolean(rec.running||exec?.notFullyIdle||exec?.live?.inFlightStep);
      const unread=Boolean(rec.unread);
      const idle=Boolean(!running&&!waiting&&!failed);
      const status=waiting?'waiting':failed?'failed':running?'running':unread?'unread':'idle';
      counts.total++;
      if(running)counts.running++;
      if(waiting)counts.waiting++;
      if(unread)counts.unread++;
      if(failed)counts.failed++;
      if(idle)counts.idle++;
      conversations.push({
        id:rec.id,cascadeId:rec.id,title:rec.title||rec.id.slice(0,8),projectId:rec.projectId||'',projectName:rec.projectName||'',
        workspaceUri:rec.workspaceUri||'',status,running,waiting,unread,failed,idle,viewing:Boolean(rec.viewing),
        updatedAtMs:Number(rec.updatedAtMs)||0,...(errorText?{error:errorText}:{})
      });
    }
    conversations.sort((a,b)=>(b.updatedAtMs-a.updatedAtMs)||a.id.localeCompare(b.id));
    const projectMap=new Map();
    for(const proj of movableProjects())projectMap.set(proj.id,{id:proj.id,name:proj.name,folderUri:proj.folderUri||'',kind:proj.kind||'folder'});
    for(const proj of dir.projects||[]){
      if(proj.projectId&&!projectMap.has(proj.projectId))projectMap.set(proj.projectId,{id:proj.projectId,name:proj.label||proj.projectId,folderUri:'',kind:'folder'});
    }
    return {ok:true,activeCascadeId:activeId||'',conversations:conversations.slice(0,200),projects:[...projectMap.values()],counts,email:cap.email||'',currentModel:cap.model||'',models:cap.models||[]};
  }
  async function createProjectForFolder({id='',name='',folderUri='',navigate=false}={}) {
    const cleanUri=String(folderUri||'').trim();
    const targetKey=folderKey(cleanUri);
    const existing=movableProjects(id||'').find(p=>(id&&p.id===id)||(targetKey&&folderKey(p.folderUri)===targetKey));
    if(existing)return {ok:true,projectId:existing.id,name:existing.name,folderUri:existing.folderUri||cleanUri,reused:true};
    const projId=String(id||'').trim()||(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():`proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`);
    const projName=String(name||'').trim()||workspaceNameFromUri(cleanUri)||projId;
    await createNativeProject({id:projId,name:projName,folderUri:cleanUri,navigate:Boolean(navigate)});
    return {ok:true,projectId:projId,name:projName,folderUri:cleanUri,reused:false};
  }
  async function sendUserMessage(cascadeId,text) {
    if(!validCascadeId(cascadeId))return {ok:false,cascadeId:String(cascadeId||''),error:'无效的会话 ID'};
    const prompt=String(text||'').trim();
    if(!prompt)return {ok:false,cascadeId,error:'消息内容不能为空'};
    const ok=await sendPlainUserMessage(cascadeId,prompt,{allowComposerFallback:true,preferService:true});
    return {ok:Boolean(ok),cascadeId};
  }
  async function cancelConversation(cascadeId) {
    if(!validCascadeId(cascadeId))return {ok:false,cascadeId:String(cascadeId||''),error:'无效的会话 ID'};
    return {ok:Boolean(await cancelInvocation(cascadeId)),cascadeId};
  }
  let cachedProjectEnvConfigSchema=null;
  function resolveProjectEnvConfigSchema(){
    if(cachedProjectEnvConfigSchema)return cachedProjectEnvConfigSchema;
    const b=globalThis.__agyNativeBindings||{};
    const found=b.I?.ProjectEnvironmentConfigSchema
      ||b.commonSchemas?.ProjectEnvironmentConfigSchema
      ||(typeof I==='object'&&I?.ProjectEnvironmentConfigSchema)
      ||null;
    if(found)cachedProjectEnvConfigSchema=found;
    return found;
  }
  function isNonFallbackStartError(error){
    const msg=String(error?.message||error||'');
    return /\b(401|403|unauthenticated|unauthorized|permission|forbidden|canceled|cancelled|aborted|abort|timeout|timed out|network|econnrefused|enotfound|offline)\b/i.test(msg);
  }
  function nextCandidateConversationId(){
    return typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'
      ?crypto.randomUUID()
      :`conv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`;
  }
  async function createConversation({projectId='',folderUri='',title='',model='',prompt=''}={}) {
    let svc=sendService;
    try{svc ||= service();}catch{}
    const coreConv=providers(pageSource()).find(p=>p.value?.core?.conversationService)?.value?.core?.conversationService||null;
    const rawProjectId=String(projectId||'').trim();
    let cleanProjectId=(rawProjectId==='outside-of-project'||rawProjectId==='standalone')?'':rawProjectId;
    let wsUri=String(folderUri||'').trim();
    const projectList=movableProjects(cleanProjectId||'');
    if(!cleanProjectId&&wsUri){
      const wantKey=folderKey(wsUri);
      const byFolder=projectList.find(p=>p.folderUri&&folderKey(p.folderUri)===wantKey);
      if(byFolder?.id)cleanProjectId=byFolder.id;
    }
    if(!wsUri&&cleanProjectId){
      const match=projectList.find(p=>p.id===cleanProjectId);
      if(match?.folderUri)wsUri=match.folderUri;
    }
    const resolvedModel=resolveModelId(model);
    const cleanTitle=String(title||'').trim();
    const cleanPrompt=String(prompt||'').trim();
    const scope={...(cleanProjectId?{projectId:cleanProjectId}:{}),...(wsUri?{workspaceUris:[wsUri]}:{})};
    let cascadeId='';
    if(typeof coreConv?.createConversation==='function'){
      const res=await coreConv.createConversation({...scope,...(cleanTitle?{title:cleanTitle}:{}),...(resolvedModel?{model:resolvedModel}:{})});
      cascadeId=String(res?.conversation?.id||res?.cascadeId||res?.conversationId||res?.id||'').trim();
    }else if(typeof coreConv?.startConversation==='function'){
      const res=await coreConv.startConversation({...scope,...(resolvedModel?{model:resolvedModel}:{})});
      cascadeId=String(res?.conversation?.id||res?.cascadeId||res?.conversationId||res?.id||'').trim();
    }else if(typeof svc?.startCascade==='function'){
      const candidateId=nextCandidateConversationId();
      const baseReq={
        cascadeId:candidateId,
        source:1,
        ...(latestRequestTemplate?.metadata?{metadata:latestRequestTemplate.metadata}:{})
      };
      let res=null;
      let effectiveCandidateId=candidateId;
      if(cleanProjectId){
        const pecInit={projectId:cleanProjectId,target:{case:'defaultProjectEnvironment',value:{}}};
        const pecSchema=resolveProjectEnvConfigSchema();
        const projectEnvConfig=pecSchema&&typeof Wb==='function'?Wb(pecSchema,pecInit):pecInit;
        try{
          res=await svc.startCascade({...baseReq,projectEnvConfig,workspaceUris:[]});
        }catch(err){
          if(isNonFallbackStartError(err))throw err;
          effectiveCandidateId=nextCandidateConversationId();
          res=await svc.startCascade({...baseReq,cascadeId:effectiveCandidateId,...(wsUri?{workspaceUris:[wsUri]}:{})});
        }
        const envUri=Array.isArray(res?.projectEnvInfo?.workspaceUris)?String(res.projectEnvInfo.workspaceUris[0]||''):'';
        if(envUri&&!wsUri)wsUri=envUri;
      }else{
        res=await svc.startCascade({...baseReq,...(wsUri?{workspaceUris:[wsUri]}:{})});
      }
      cascadeId=String(res?.cascadeId||res?.id||effectiveCandidateId).trim();
    }else{
      throw new Error('当前 Antigravity 客户端暂不支持后台创建会话');
    }
    if(!validCascadeId(cascadeId))throw new Error('创建会话失败：未返回有效会话 ID');
    if((cleanTitle||cleanProjectId)&&typeof svc?.updateConversationAnnotations==='function'){
      try{await updateConversationAnnotations([cascadeId],{...(cleanTitle?{title:cleanTitle}:{}),...(cleanProjectId?{projectId:cleanProjectId}:{})});}catch{}
    }
    if(cleanProjectId){
      try{
        const move=globalThis.__agyNativeAdapter?.applySingleProjectMove;
        if(typeof move==='function')await move(cascadeId,cleanProjectId,{silentRefresh:true});
        else projectOverrides.set(cascadeId,cleanProjectId);
      }catch{}
    }
    const sent=cleanPrompt?Boolean((await sendUserMessage(cascadeId,cleanPrompt))?.ok):false;
    return {ok:true,cascadeId,projectId:cleanProjectId,folderUri:wsUri,title:cleanTitle,model:resolvedModel,sent};
  }
  async function readTrajectory(cascadeId,limit=20) {
    if(!validCascadeId(cascadeId))throw new Error('会话 ID 无效');
    let svc=sendService;
    try{svc ||= service();}catch{}
    if(typeof svc?.getCascadeTrajectory!=='function')throw new Error('当前 Antigravity 客户端暂不支持读取会话轨迹');
    const maxItems=Math.max(1,Math.min(200,Number(limit)||20));
    const data=await svc.getCascadeTrajectory({cascadeId});
    const steps=Array.isArray(data?.trajectory?.steps)?data.trajectory.steps:[];
    const messages=[];
    for(let i=0;i<steps.length;i++){
      const item=steps[i];
      const stepCase=String(item?.step?.case||'');
      const val=item?.step?.value||{};
      const stepIndex=typeof HU==='function'?Number(HU(item?.metadata)):(Number.isInteger(item?.metadata?.index)?item.metadata.index:i);
      if(stepCase==='userInput'){
        const text=extractItemsPlainText(val?.items);
        if(text)messages.push({role:'user',stepIndex,text});
      }else if(stepCase==='plannerResponse'){
        const text=String(val?.modifiedResponse||val?.response||'').trim();
        if(text)messages.push({role:'assistant',stepIndex,text,toolCalls:Array.isArray(val?.toolCalls)?val.toolCalls.length:0});
      }else if(stepCase==='notifyUser'){
        const text=String(val?.message||'').trim();
        if(text)messages.push({role:'assistant',stepIndex,text,notifyUser:true});
      }else if(stepCase==='errorMessage'){
        const errObj=val?.error||val||{};
        const text=String(errObj?.userErrorMessage||errObj?.shortError||errObj?.message||'').trim();
        if(text)messages.push({role:'error',stepIndex,text});
      }
    }
    const exec=executionState(cascadeId);
    const reply=latestTurnReplyFromSteps(steps);
    return {ok:true,cascadeId,totalSteps:steps.length,running:Boolean(exec?.notFullyIdle||exec?.live?.inFlightStep),waiting:Boolean(exec?.live?.waiting),finalReply:reply.finalReply,terminalReply:reply.terminalReply,messages:messages.slice(-maxItems)};
  }
  const conversations=Object.freeze({list:listConversations,createProject:createProjectForFolder,create:createConversation,send:sendUserMessage,cancel:cancelConversation,readTrajectory});
  function activateConversationPane(cascadeId='') {
    if(!validCascadeId(cascadeId))return false;
    const st=store();
    if(!st?.dispatch)return false;
    try{
      const mcl=st.getState?.()?.multiConvoLayout;
      const root=mcl?.rootNode;
      let ids=[cascadeId];
      if(root&&root.type==='split'&&Array.isArray(root.children)){
        const leaves=[],walk=n=>{if(!n)return;if(n.type==='pane')leaves.push(n);else if(Array.isArray(n.children))n.children.forEach(walk);};
        walk(root);
        const focusId=mcl.focusedPaneId||leaves[0]?.id;
        if(leaves.length>1){
          const existing=leaves.find(p=>p.cascadeId===cascadeId);
          ids=existing?leaves.map(p=>p.cascadeId):leaves.map(p=>p.id===focusId?cascadeId:p.cascadeId);
        }
      }
      st.dispatch({type:'multiConvoLayout/setLayoutFromUrl',payload:{ids,focusedId:cascadeId,savedLayout:null}});
      st.dispatch({type:'conversation/setCascadeId',payload:{cascadeId}});
      return true;
    }catch{return false;}
  }
  async function forkPoint(conversationId, stepIndex) {
    if (stepIndex === -1) return -1;
    const data = await service().getCascadeTrajectory({ cascadeId: conversationId });
    const steps = data.trajectory.steps;
    const next = steps.find(step => HU(step.metadata) > stepIndex && step.step?.case === 'userInput');
    return next ? HU(next.metadata) - 1 : -1;
  }
  function isSubagentForkError(error) {
    return /invoked subagents/i.test(String(error?.message || error || ''));
  }
  async function forkViaSideQuestion(conversationId, targetStepIndex = -1) {
    const svc = service();
    if (typeof svc.startCascade !== 'function' || typeof svc.forkConversation !== 'function') {
      throw new Error('Side question fork promotion is unavailable');
    }
    const sqId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
    const baseTrajectoryIdentifier = typeof I === 'object' && I?.BaseTrajectoryIdentifierSchema && typeof Wb === 'function'
      ? Wb(I.BaseTrajectoryIdentifierSchema, { identifier: { case: 'cascadeId', value: conversationId } })
      : { identifier: { case: 'cascadeId', value: conversationId } };
    let started = false;
    try {
      await svc.startCascade({
        cascadeId: sqId,
        trajectoryType: 22,
        source: 1,
        baseTrajectoryIdentifier
      });
      started = true;
      return await svc.forkConversation({
        sourceCascadeId: sqId,
        forkAtStepIndex: targetStepIndex,
        targetForkWorkspace: 1
      });
    } finally {
      if (started && typeof svc.deleteCascadeTrajectory === 'function') {
        try { await svc.deleteCascadeTrajectory(sqId); } catch {}
      }
    }
  }
  async function fork(conversationId, stepIndex = -1, { exact = false, autoRename = true, allowSideQuestionFallback = true } = {}) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(conversationId || '') || !Number.isInteger(stepIndex) || stepIndex < -1) throw new Error('Invalid fork point');
    if (!exact) stepIndex = await forkPoint(conversationId, stepIndex);
    const svc = service();
    let response, promotedViaSideQuestion = false;
    try {
      response = await svc.forkConversation({ sourceCascadeId: conversationId, forkAtStepIndex: stepIndex, targetForkWorkspace: 1 });
    } catch (error) {
      if (!allowSideQuestionFallback || !isSubagentForkError(error) || typeof svc.startCascade !== 'function') throw error;
      response = await forkViaSideQuestion(conversationId, stepIndex);
      promotedViaSideQuestion = true;
    }
    if (!response?.newCascadeId) throw new Error('Antigravity returned no forked conversation');
    // Branch naming is feature policy owned by a plugin; the fork itself stays a native primitive.
    const rename=globalThis.__agyNativeAdapter?.renameForkedConversation;
    if (autoRename&&typeof rename==='function') await rename(conversationId, response.newCascadeId);
    return { conversationId: response.newCascadeId, projectId: response.newProjectId || '', forkedAtStepIndex: response.forkedAtStepIndex, warnings: response.warnings || [], promotedViaSideQuestion };
  }
  function extractItemsPlainText(items){
    if(!Array.isArray(items))return '';
    return items.map(item=>item?.chunk?.case==='text'?String(item.chunk.value||''):'').join('').trim();
  }
  // Media compactors: plugins add named file transformers to the native attach/paste path; the wrapper keeps native behaviour when none are active.
  const mediaCompactors=[];
  const mediaHandlerCache=new WeakMap();
  let originalMediaHandler=null,wrappedMediaHandler=null;
  function addMediaCompactor(spec){
    if(!spec||typeof spec!=='object'||!spec.role||typeof spec.compact!=='function')return()=>{};
    const entry={role:String(spec.role),order:Number.isFinite(spec.order)?spec.order:100,id:spec.id||'',enabled:spec.enabled||(()=>true),isEligible:spec.isEligible||(()=>false),compact:spec.compact};
    mediaCompactors.push(entry);
    mediaCompactors.sort((a,b)=>a.order-b.order);
    ensureMediaWrapper();
    return()=>{const i=mediaCompactors.indexOf(entry);if(i>=0)mediaCompactors.splice(i,1);if(!mediaCompactors.length)restoreMediaWrapper();};
  }
  function activeMediaCompactor(role){
    if(disposed||!runtimeEnabled)return null;
    for(const entry of mediaCompactors){
      if(entry.role!==role)continue;
      try{if(entry.enabled())return entry;}catch{}
    }
    return null;
  }
  function ensureMediaWrapper(){
    const name=hookNames.composerMediaHandler;
    if(!name||typeof globalThis[name]!=='function')return;
    if(globalThis[name]===wrappedMediaHandler)return;
    originalMediaHandler ||= globalThis[name];
    wrappedMediaHandler ||= function(...args){
      const native=originalMediaHandler.apply(this,args);
      if(typeof native?.handleMediaFiles!=='function'||typeof native.handleMediaPaste!=='function')return native;
      if(mediaHandlerCache.has(native))return mediaHandlerCache.get(native);
      const slots=()=>Math.max(0,(args[4]??5)-args[1]);
      const seq=()=>activeMediaCompactor('sequence');
      const slot=()=>activeMediaCompactor('slotted');
      const compactDoc=()=>seq();
      const isDocEligible=file=>{const doc=compactDoc();try{return Boolean(doc&&doc.isEligible(file,{supportedMimeTypes:args[5]}));}catch{return false;}};
      const imageEligible=file=>{const img=slot();try{return Boolean(img&&img.isEligible(file,{supportedMimeTypes:args[5]}));}catch{return false;}};
      const compactImage=file=>{const img=slot();return img?img.compact(file,{supportedMimeTypes:args[5],nativeAttach:raw=>native.handleMediaFiles([raw])}):file;};
      const compactDocument=file=>{const doc=compactDoc();return doc?doc.compact(file,{supportedMimeTypes:args[5],nativeAttach:raw=>native.handleMediaFiles([raw])}):{handled:false};};
      const handlers={...native,
        handleMediaFiles(files){
          const compact=slot();
          const doc=seq();
          if((!compact&&!doc)||!files?.length)return native.handleMediaFiles(files);
          const all=Array.from(files);
          const hasDocs=Boolean(doc&&all.some(isDocEligible));
          const availSlots=slots();
          const hasImages=Boolean(compact&&availSlots&&all.slice(0,availSlots).some(imageEligible));
          if(!hasDocs&&!hasImages)return native.handleMediaFiles(files);
          if(!hasDocs){
            return Promise.all(all.slice(0,availSlots).map(file=>imageEligible(file)?compactImage(file):file))
              .then(first=>native.handleMediaFiles(slot()?[...first,...all.slice(first.length)]:all),()=>native.handleMediaFiles(all));
          }
          return (async()=>{
            const passthrough=[];
            for(const file of all){
              if(isDocEligible(file)){
                try{
                  const res=await compactDocument(file);
                  if(res?.handled)continue;
                }catch{}
              }
              passthrough.push(file);
            }
            if(!passthrough.length)return;
            const imgCompact=slot();
            const remSlots=slots();
            if(!imgCompact||!remSlots||!passthrough.slice(0,remSlots).some(imageEligible))return native.handleMediaFiles(passthrough);
            const first=await Promise.all(passthrough.slice(0,remSlots).map(file=>imageEligible(file)?compactImage(file):file)).catch(()=>passthrough.slice(0,remSlots));
            return native.handleMediaFiles(slot()?[...first,...passthrough.slice(first.length)]:passthrough);
          })();
        },
        async handleMediaPaste(item){
          const compact=slot();
          const doc=seq();
          if((!compact&&!doc)||item?.webkitGetAsEntry?.()?.isDirectory)return native.handleMediaPaste(item);
          const file=item?.getAsFile?.();
          if(isDocEligible(file)){
            try{
              const res=await compactDocument(file);
              if(res?.handled)return;
            }catch{}
            return native.handleMediaPaste({getAsFile:()=>file});
          }
          if(!compact||!slots()||!imageEligible(file))return native.handleMediaPaste(item);
          // The clipboard item may no longer be readable after awaiting the conversion.
          let output=file;
          try{output=await compactImage(file);}catch{}
          return output!==file&&slot()?native.handleMediaFiles([output]):native.handleMediaPaste({getAsFile:()=>file});
        }
      };
      mediaHandlerCache.set(native,handlers);
      return handlers;
    };
    globalThis[name]=wrappedMediaHandler;
  }
  function restoreMediaWrapper(){
    const name=hookNames.composerMediaHandler;
    if(name&&globalThis[name]===wrappedMediaHandler)globalThis[name]=originalMediaHandler;
  }
  // Sidebar/list hooks: plugins register ordered transforms; the native hook is only replaced while a plugin is active.
  const sidebarHooks={
    items:{name:()=>hookNames.sidebarItems,list:[],original:null,wrapped:null},
    data:{name:()=>hookNames.sidebarData,list:[],original:null,wrapped:null},
    header:{name:()=>hookNames.projectHeader,list:[],original:null,wrapped:null}
  };
  function addSidebarHook(kind,fn,{order=50,id='',enabled=null}={}){
    const state=sidebarHooks[kind];
    if(!state||typeof fn!=='function')return()=>{};
    const entry={fn,order:Number.isFinite(order)?order:50,id,enabled:typeof enabled==='function'?enabled:null};
    state.list.push(entry);
    state.list.sort((a,b)=>a.order-b.order);
    syncSidebarHooks();
    return()=>{const i=state.list.indexOf(entry);if(i>=0)state.list.splice(i,1);syncSidebarHooks();};
  }
  function hookEnabled(entry){
    try{return !entry.enabled||entry.enabled();}catch{return false;}
  }
  function refreshSidebarList(){
    try{
      const nav=document.querySelector('[role="navigation"][aria-label="Sidebar"],[role="navigation"][data-agy-original-aria-label="Sidebar"]')
        ||document.querySelector('[role="navigation"][aria-label="侧边栏"],[role="navigation"][aria-label="側邊欄"]');
      if(!nav)return;
      const root=fiber(nav);
      if(!root)return;
      const seen=new Set(),stack=[root];
      while(stack.length){
        const node=stack.pop();
        if(!node||seen.has(node))continue;
        seen.add(node);
        for(let h=node.memoizedState;h&&typeof h==='object';h=h.next){
          if(h.memoizedState&&typeof h.memoizedState==='object'&&'onlyShowFirstFewConvos' in h.memoizedState&&typeof h.queue?.dispatch==='function'){
            h.queue.dispatch(prev=>prev?{...prev}:{onlyShowFirstFewConvos:{}});
            return;
          }
        }
        if(node.child)stack.push(node.child);
        if(node.sibling)stack.push(node.sibling);
      }
    }catch{/* Best effort refresh. */}
  }
  function syncSidebarHooks(){
    for(const kind of Object.keys(sidebarHooks)){
      const state=sidebarHooks[kind];
      const name=state.name();
      if(!name||typeof globalThis[name]!=='function')continue;
      if(!state.original)state.original=globalThis[name];
      if(!state.wrapped){
        if(kind==='items'){
          state.wrapped=function(args){
            let res=state.original.apply(this,arguments);
            for(const entry of state.list){
              if(!hookEnabled(entry))continue;
              try{const next=entry.fn(res,args,{callNative:a=>state.original(a),native:state.original});if(next!==undefined)res=next;}catch(error){handlerError(entry.id,error);}
            }
            return res;
          };
        }else if(kind==='data'){
          state.wrapped=function(args){
            let nextArgs=args;
            for(const entry of state.list){
              if(!hookEnabled(entry))continue;
              try{const next=entry.fn(nextArgs);if(next!==undefined)nextArgs=next;}catch(error){handlerError(entry.id,error);}
            }
            return state.original(nextArgs);
          };
        }else{
          state.wrapped=function(props){
            let nextProps=props;
            for(const entry of state.list){
              if(!hookEnabled(entry))continue;
              try{const next=entry.fn(nextProps);if(next!==undefined)nextProps=next;}catch(error){handlerError(entry.id,error);}
            }
            return state.original.call(this,nextProps);
          };
        }
      }
      const want=runtimeEnabled&&state.list.some(hookEnabled);
      if(want){
        if(globalThis[name]===state.original)globalThis[name]=state.wrapped;
      }else if(globalThis[name]===state.wrapped){
        globalThis[name]=state.original;
      }
    }
  }
  function restoreSidebarHooks(){
    for(const kind of Object.keys(sidebarHooks)){
      const state=sidebarHooks[kind];
      const name=state.name();
      if(name&&state.wrapped&&globalThis[name]===state.wrapped)globalThis[name]=state.original;
    }
  }
  function setEnabled(enabled){
    const prev=runtimeEnabled;
    runtimeEnabled=enabled!==false;
    syncSidebarHooks();
    installRequestOverrides();
    for(const fn of enabledListeners){try{fn(runtimeEnabled);}catch(error){handlerError('enabled-change',error);}}
    if(prev!==runtimeEnabled)refreshSidebarList();
  }
  async function syncMcpServers(refresh=false,serverName=''){
    let svc=null;
    try{svc=(globalThis.__agyNativeAdapter?.service||service)();}catch{}
    if(!svc)return null;
    let refreshed=false;
    if(refresh&&typeof svc.refreshMcpServers==='function'){
      // Name one server: a bare {} restarts every MCP server (about 20 s, and running turns lose their tools).
      await svc.refreshMcpServers(serverName?{serverName,shallow:false}:{});
      refreshed=true;
    }
    if(typeof svc.getMcpServerStates!=='function')return refreshed?[]:null;
    const res=await svc.getMcpServerStates({});
    const list=Array.isArray(res?.states)?res.states:(Array.isArray(res?.response?.states)?res.response.states:null);
    if(!list)return refreshed?[]:null;
    return list.map(st=>({
      serverName:String(st?.spec?.serverName||''),
      disabled:Boolean(st?.spec?.disabled),
      ready:st?.status===2||st?.status==='MCP_SERVER_STATUS_READY',
      failed:st?.status===3||st?.status==='MCP_SERVER_STATUS_ERROR',
      error:typeof st?.error==='string'?st.error.trim():'',
      toolCount:Array.isArray(st?.tools)?st.tools.length:null
    }));
  }
  const setConversationBusy=(cascadeId,on)=>{
    if(!cascadeId)return;
    const cur=conversationBusy.get(cascadeId)||0;
    const next=on?cur+1:Math.max(0,cur-1);
    if(next)conversationBusy.set(cascadeId,next);else conversationBusy.delete(cascadeId);
  };
  const isConversationBusy=cascadeId=>Boolean(cascadeId&&conversationBusy.get(cascadeId));
  function acquireConversationLock(cascadeId){
    if(!cascadeId||isConversationBusy(cascadeId))return null;
    setConversationBusy(cascadeId,true);
    let released=false;
    return()=>{if(released)return;released=true;setConversationBusy(cascadeId,false);};
  }
  async function withInternalRequest(cascadeId,fn){
    const release=beginInternalRequest(cascadeId);
    try{return await fn();}finally{release();}
  }
  const resolveBaseCascadeConfig=()=>typeof originalResolve==='function'
    ?originalResolve()
    :(typeof globalThis[hookNames.resolve]==='function'?globalThis[hookNames.resolve]():null);
  const setLongOperation=(cascadeId,on)=>{longOperationCid=on?(cascadeId||'*'):(cascadeId&&longOperationCid===cascadeId?'':longOperationCid);};
  // Helpers shared with plugin client scripts; plugins own the policy built on top.
  const kit={
    fiber,providers,pageSource,service,store,router,wrap,
    sendService:()=>sendService||service(),
    activeRouteCascadeId,composerCascadeId,isNestedComposer,findComposer,getComposerText,setComposerText,
    findChatContextForCascade,hasComposerDraftOrMedia,hasVisibleStopButtonForCascade,
    resolveAgentProvider,isRunningCascadeStatus,isStepStatusInFlight,isTurnTailTrulySettled,
    executionState,validCascadeId,normalizeProjectTarget,extractWorkspaceUriFromSummary,workspaceNameFromUri,
    extractItemsPlainText,refreshSidebarList,hookNames,
    isEnabled:()=>runtimeEnabled,
    onEnabledChange(fn){if(typeof fn!=='function')return()=>{};enabledListeners.add(fn);return()=>enabledListeners.delete(fn);},
    onRequest,beginInternalRequest,withInternalRequest,isInternalRequest,hasInternalRequests,
    onRequestActive(fn){if(typeof fn!=='function')return()=>{};requestActiveHooks.add(fn);installRequestOverrides();return()=>{requestActiveHooks.delete(fn);installRequestOverrides();};},
    lastRequestTemplate:cascadeId=>(cascadeId?lastRequestTemplates.get(cascadeId)||null:null),
    latestRequestTemplate:()=>latestRequestTemplate,
    resolveBaseCascadeConfig,
    ensureRequestHook,installRequestOverrides,
    onEnsureRequestHook(fn){if(typeof fn!=='function')return()=>{};ensureHookListeners.add(fn);return()=>ensureHookListeners.delete(fn);},
    sendPlainUserMessage,
    onBeforeBackgroundSend(fn){if(typeof fn!=='function')return()=>{};beforeBackgroundSendHooks.add(fn);return()=>beforeBackgroundSendHooks.delete(fn);},
    beforeDirectory(fn){if(typeof fn!=='function')return()=>{};beforeDirectoryHooks.add(fn);return()=>beforeDirectoryHooks.delete(fn);},
    projectOverride:cascadeId=>projectOverrides.get(cascadeId)||'',
    setProjectOverride(cascadeId,projectId){if(!cascadeId)return;const val=typeof projectId==='string'?projectId.trim():'';if(val)projectOverrides.set(cascadeId,val);else projectOverrides.delete(cascadeId);},
    addTailNoteProvider(fn){if(typeof fn!=='function')return()=>{};tailNoteProviders.add(fn);return()=>tailNoteProviders.delete(fn);},
    collectTailNotes(cascadeId){const notes=[];for(const fn of tailNoteProviders){try{const note=fn(cascadeId);if(note)notes.push(String(note));}catch(error){handlerError('tail-note',error);}}return notes.join('\n\n');},
    onSidebarItems:(fn,opts)=>addSidebarHook('items',fn,opts),
    onSidebarData:(fn,opts)=>addSidebarHook('data',fn,opts),
    onProjectHeader:(fn,opts)=>addSidebarHook('header',fn,opts),
    syncSidebarHooks,restoreSidebarHooks,
    addMediaCompactor,
    setConversationBusy,isConversationBusy,acquireConversationLock,setLongOperation,isLongOperation:()=>Boolean(longOperationCid),
    setSideChatOps(ops){sideChatOps=ops&&typeof ops==='object'?ops:null;return()=>{if(sideChatOps===ops)sideChatOps=null;};},
    getSideChatOps:()=>sideChatOps
  };
  // Plugins install their adapter methods here; they are removed on adapter dispose or plugin unload.
  const extensions=new Map();
  function uninstallExtension(moduleId){
    const record=extensions.get(moduleId);
    if(!record)return;
    extensions.delete(moduleId);
    try{record.untrack?.();}catch{}
    for(const [name,installed] of record.keys.reverse()){
      try{
        const cur=Object.getOwnPropertyDescriptor(globalThis.__agyNativeAdapter,name);
        const same=cur&&installed&&cur.get===installed.get&&cur.set===installed.set&&cur.value===installed.value;
        // Only remove the descriptor we installed; another plugin may have replaced it since.
        if(same){
          const prev=record.previous.get(name);
          if(prev)Object.defineProperty(globalThis.__agyNativeAdapter,name,prev);
          else delete globalThis.__agyNativeAdapter[name];
        }
      }catch{}
    }
    try{record.dispose?.();}catch(error){handlerError(moduleId,error);}
  }
  function extend(moduleId,methods,dispose){
    if(typeof moduleId!=='string'||!moduleId||!methods||typeof methods!=='object')return()=>{};
    uninstallExtension(moduleId);
    const adapter=globalThis.__agyNativeAdapter;
    const previous=new Map(),keys=[];
    for(const [name,desc] of Object.entries(Object.getOwnPropertyDescriptors(methods))){
      try{
        previous.set(name,Object.getOwnPropertyDescriptor(adapter,name));
        Object.defineProperty(adapter,name,{...desc,configurable:true,enumerable:true});
        keys.push([name,desc]);
      }catch{}
    }
    const record={keys,previous,dispose};
    try{record.untrack=globalThis.__agyModuleBus?.track?.(moduleId,()=>uninstallExtension(moduleId));}catch{}
    extensions.set(moduleId,record);
    return()=>uninstallExtension(moduleId);
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    cachedProjectEnvConfigSchema=null;
    for(const moduleId of [...extensions.keys()])uninstallExtension(moduleId);
    for(const w of composerWatchers.values())w.dispose();
    composerWatchers.clear();agentChangeListeners.clear();
    restoreMediaWrapper();
    restoreSidebarHooks();
    requestHandlers.length=0;
    if(sendService&&originalSend)sendService.sendUserCascadeMessage=originalSend;
    if(originalResolve&&hookNames.resolve&&globalThis[hookNames.resolve]===resolveWrapped)globalThis[hookNames.resolve]=originalResolve;
    internalRequests.clear();lastRequestTemplates.clear();latestRequestTemplate=null;
    projectOverrides.clear();beforeDirectoryHooks.clear();enabledListeners.clear();tailNoteProviders.clear();beforeBackgroundSendHooks.clear();ensureHookListeners.clear();requestActiveHooks.clear();
    sideChatOps=null;conversationBusy.clear();longOperationCid='';runtimeEnabled=false;
    clearCustomSidePanels();
  }
  globalThis.__agyNativeAdapter = { version,buildHash,get active(){return !disposed;},get stageUpdates(){return false;},get pendingEdit(){return null;},get keepAliveInFlight(){return '';},
    extend,kit,setEnabled,ensureRequestHook,installRequestOverrides,
    fiber, providers, service, authService, cloudCodeService, retrieveUserQuotaSummary, startAccountLogin,loginUrl,onLoginUrlChange,cancelAccountLogin, wrap, store, router, overview, canToggleAuxPane, toggleAuxPane, openMaxSidecarPane, capabilities, executionState, unreadCount, workspaceUri, recentWorkspaces, sidebarProjects, movableProjects, activateConversationPane, projectIdFromElement, createNativeProject, setCustomSidePanel, conversationDirectory, subagents, openSubagent, composerCascadeId, fileTreeEntry, findComposer, isNestedComposer, getComposerText, setComposerText, attachFileToComposer, attachConversationToComposer, installPage, fork, forkViaSideQuestion, forkPoint,
    updateConversationAnnotations,fileMentionScope,liveContextUsage,mountedAgentProviders,onAgentStateChange,syncComposerActivityWatchers,languageServerBusy,syncMcpServers,conversations,
    cancelInvocation,sendChatMessage,
    dispose };
})();
