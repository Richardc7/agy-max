(() => {
  const version = '1.5.3';
  const buildHash = globalThis.__agyNativeBuildHash || '';
  if (globalThis.__agyPowertools?.version === version && (!buildHash || globalThis.__agyPowertools?.buildHash === buildHash)) return;
  globalThis.__agyPowertools?.dispose();
  if (!document.head || !document.body || !globalThis.ReactDOM?.createRoot || typeof HC !== 'function') {
    if (!globalThis.__agyPowertoolsPending) {
      globalThis.__agyPowertoolsPending = true;
      const retry = () => { delete globalThis.__agyPowertoolsPending; initialize(); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', retry, { once: true });
      else setTimeout(retry, 200);
    }
    return;
  }
  initialize();

  function initialize() {
    if (globalThis.__agyPowertools) return;
    if (!document.body || !globalThis.ReactDOM?.createRoot || typeof HC !== 'function') return;
    const R = globalThis.React;
    const h = R.createElement;
    const adapter = globalThis.__agyNativeAdapter;
    if (!adapter) return;
    const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
    const roots = new Map(), pending = new Map(), changedLabels = new Map(), quotaRingKeys = new WeakMap();
    const rpcInstanceId = `${buildHash || 'dev'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let sequence = 0, state = null, lastId = '', busy = false, disposed = false;
    let notify = null;
    const defaults = globalThis.__agyNativeDefaults;
    let options = { ...defaults,...globalThis.__agyInitialSettings }, settingsLoaded = false;
    // A localization plugin provides translations through the generic "ui-text" service; built-in zh/en otherwise.
    const localization = () => globalThis.__agyModuleBus?.getService?.('ui-text') || null;
    const t = text => typeof text === 'string' ? (localization()?.t?.(text, options.language) || text) : text;
    const toTw = value => options.language === 'zh-TW' && typeof globalThis.__agyToZhTw === 'function' ? globalThis.__agyToZhTw(value) : value;
    const uiText = (zh, en) => localization()?.uiText?.(zh, en, options.language) || (['en', 'ja'].includes(options.language) ? en : options.language === 'yue' ? (globalThis.__agyToZhTw?.(zh) || zh) : toTw(zh));
    const listeners = new Set(); let revision = 0, lastConversation = null, pageInstalled = false;
    let accountsState = null, loadingAccounts = null, requestedTab = '', searchFocusCounter = 0, pendingTurnJump = null;
    let installedModules = new Set(globalThis.__agyModuleBus?.activeIds?.()?.length ? globalThis.__agyModuleBus.activeIds() : (Array.isArray(globalThis.__agyInstalledModules) ? globalThis.__agyInstalledModules : []));
    let modulesCatalog = Array.isArray(globalThis.__agyInitialModulesCatalog) ? globalThis.__agyInitialModulesCatalog : null;
    let modulesCatalogInfo = null;
    let modulesSyncing = false;
    let modulesSyncError = '';
    let loadingModules = null;
    const hasMod = id => installedModules.has(id);
    // Modules publish neutral host services on the bus (dashboard/account/rates); the core never
    // branches on which module provided one.
    const moduleService = name => globalThis.__agyModuleBus?.getService?.(name) || null;
    // Filled once all host helpers exist; module hooks receive it through the bus.
    let moduleKit = null;
    let liveAgentTimer = null;
    const stopAgentStateWatch = adapter.onAgentStateChange?.(() => {
      if (disposed || liveAgentTimer) return;
      liveAgentTimer = setTimeout(() => {
        liveAgentTimer = null;
        if (!disposed) void refresh();
      }, 60);
    });
    const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };
    const useRevision = () => R.useSyncExternalStore ? R.useSyncExternalStore(subscribe, () => revision) : revision;
    const emit = () => { revision++; for (const listener of listeners) listener(); };
    let renderError='';
    const curPathKey=()=>typeof location==='object'?`${location.pathname||''}${location.search||''}`:'';
    const Boundary=R.Component?class extends R.Component{
      constructor(props){super(props);this.state={failed:false,pathKey:curPathKey()};}
      static getDerivedStateFromError(error){return{failed:true,message:error?.message||String(error||'')};}
      componentDidCatch(error){renderError=error?.message||String(error||'');}
      componentDidUpdate(){
        if(!this.state.failed)return;
        const nextKey=curPathKey();
        if(nextKey!==this.state.pathKey){renderError='';this.setState({failed:false,pathKey:nextKey});}
      }
      render(){
        if(!this.state.failed)return this.props.children;
        if(!this.props.page)return null;
        return h('div',{role:'alert',className:'p-6 text-muted-foreground',style:{display:'flex',alignItems:'center',gap:12}},
          h('span',null,uiText('这个页面出错了','This page hit an error')),
          this.state.message&&h('span',{'data-testid':'agy-boundary-error',style:{fontSize:12,opacity:.7,wordBreak:'break-word',maxWidth:480}},this.state.message),
          h('button',{type:'button','data-testid':'agy-boundary-retry',onClick:()=>{renderError='';this.setState({failed:false,pathKey:curPathKey()});},style:{padding:'4px 10px',borderRadius:6,border:'1px solid var(--border)',background:'var(--secondary)',color:'var(--foreground)',fontSize:12,cursor:'pointer'}},uiText('重试','Retry')));
      }
    }:null;
    const signalController = new AbortController();
    const densityStyle = document.createElement('style');
    densityStyle.dataset.agyDensityStyle = '';
    densityStyle.textContent = `
      [data-testid="agy-composer-quota-popover"]{width:272px!important}
      [data-agy-powertools-root="composer-quota"]{display:inline-flex;align-items:center;flex-shrink:0;vertical-align:middle;margin-left:2px;animation:agy-soft-in 140ms ease-out both}
      [data-agy-powertools-root="composer-quota"]:empty{display:none}
      .agy-codex-quota-btn{position:relative;display:inline-flex!important;align-items:center!important;justify-content:center!important;width:26px!important;height:26px!important;min-width:26px!important;min-height:26px!important;padding:0!important;border:0!important;border-radius:9999px!important;background:transparent!important;color:color-mix(in srgb,var(--foreground) 56%,transparent);cursor:pointer;outline:none;transition:background-color 140ms ease,color 140ms ease,transform 120ms cubic-bezier(.23,1,.32,1)}
      .agy-codex-quota-btn:hover,.agy-codex-quota-btn:focus-visible,.agy-codex-quota-btn[aria-expanded="true"],.agy-codex-quota-btn[data-state="open"]{background:color-mix(in srgb,var(--foreground) 6.5%,transparent)!important}
      .agy-codex-quota-btn[data-tone-level="normal"]:hover,.agy-codex-quota-btn[data-tone-level="normal"]:focus-visible,.agy-codex-quota-btn[data-tone-level="normal"][aria-expanded="true"],.agy-codex-quota-btn[data-tone-level="normal"][data-state="open"]{color:var(--foreground)}
      .agy-codex-quota-btn:active{transform:scale(.94)}
      @keyframes agy-qpop-enter{from{opacity:0;transform:translate3d(0,3px,0)}to{opacity:1;transform:translate3d(0,0,0)}}
      @keyframes agy-wavy-flow{from{transform:translate3d(-18px,0,0)}to{transform:translate3d(0,0,0)}}
      @keyframes agy-wavy-reveal{from{transform:scaleX(.24);opacity:.55}to{transform:scaleX(1);opacity:1}}
      .agy-qpop-details{animation:agy-qpop-enter 160ms cubic-bezier(.22,1,.36,1) both}
      .agy-under-trigger[data-indicator-compact="true"]{padding-inline:4px!important;gap:0!important}
      .agy-qpop-win-group{display:inline-flex;align-items:center;gap:1px;padding:2px;border-radius:7px;border:1px solid color-mix(in srgb,var(--border) 72%,transparent);background:color-mix(in srgb,var(--secondary) 52%,transparent)}
      .agy-qpop-win-btn{height:20px;padding:0 6px;border:0;border-radius:5px;background:transparent;color:var(--muted-foreground);font:inherit;font-size:10.5px;line-height:1;cursor:pointer;text-decoration:none!important;transition:background-color 120ms ease,color 120ms ease,box-shadow 120ms ease}
      .agy-qpop-win-btn:hover:not([aria-pressed="true"]){color:var(--foreground)}
      .agy-qpop-win-btn[aria-pressed="true"]{background:var(--card,var(--background));color:var(--foreground);font-weight:500;box-shadow:0 1px 2px rgba(0,0,0,.09)}
      .agy-qpop-group[data-active="false"] .agy-wavy-bar{opacity:.82;transition:opacity 180ms ease}
      .agy-qpop-group[data-active="false"]:hover .agy-wavy-bar{opacity:1}
      .agy-qpop-dot-active{box-shadow:0 0 0 3px color-mix(in srgb,var(--primary) 16%,transparent)}
      .agy-qpop-win-label{display:inline-flex;align-items:center;font-size:11.5px;font-weight:500;line-height:1.3;color:var(--muted-foreground);transition:color 140ms ease,background-color 140ms ease}
      .agy-qpop-win-label[data-tracked="true"]{color:var(--agy-track-accent,var(--primary));background:color-mix(in srgb,var(--agy-track-accent,var(--primary)) 11%,transparent);padding:1px 5px;border-radius:4px;font-weight:600;line-height:1.2}
      .agy-wavy-bar{display:flex;align-items:center;gap:5px;width:100%;height:10px}
      .agy-wavy-fill{position:relative;flex-shrink:0;height:10px;overflow:hidden;border-radius:9999px;transform-origin:left center;animation:agy-wavy-reveal 260ms cubic-bezier(.22,1,.36,1) both;transition:width 340ms cubic-bezier(.22,1,.36,1)}
      .agy-wavy-svg{display:block;width:360px;height:10px;max-width:none;will-change:transform;animation:agy-wavy-flow 2.8s linear infinite}
      .agy-wavy-bar[data-tracked="true"] .agy-wavy-svg{animation-duration:2.3s}
      .agy-wavy-bar[data-animated="false"] .agy-wavy-svg{animation-duration:3.2s;animation-play-state:paused}
      .agy-qpop-group:hover .agy-wavy-bar[data-animated="false"] .agy-wavy-svg{animation-play-state:running}
      .agy-wavy-rest{flex:1 1 0%;min-width:4px;height:3.5px;border-radius:9999px;background:color-mix(in srgb,var(--foreground) 11%,transparent);transition:background-color 140ms ease}
      .agy-qpop-footer-btn{display:flex;align-items:center;justify-content:space-between;width:100%;padding:6px 8px;border:0;border-radius:7px;background:transparent;color:var(--muted-foreground);font:inherit;font-size:12px;font-weight:500;line-height:1.3;cursor:pointer;text-decoration:none!important;outline:none;transition:background-color 130ms ease,color 130ms ease}
      .agy-qpop-footer-btn,.agy-qpop-footer-btn *{text-decoration:none!important}
      .agy-qpop-footer-btn:hover,.agy-qpop-footer-btn:focus-visible{background:color-mix(in srgb,var(--foreground) 6%,transparent);color:var(--foreground);text-decoration:none!important}
      .agy-qpop-footer-btn .agy-qpop-chevron{transition:transform 140ms cubic-bezier(.22,1,.36,1),opacity 140ms ease}
      .agy-qpop-footer-btn:hover .agy-qpop-chevron{transform:translateX(2px);opacity:1}
      @media(prefers-reduced-motion:reduce){.agy-codex-quota-btn,.agy-codex-quota-ring circle,.agy-qpop-details,.agy-wavy-fill,.agy-wavy-svg,.agy-qpop-footer-btn,.agy-qpop-chevron{animation:none!important;transition:none!important}}
      html[data-agy-account-switcher] [data-testid="settings-button"]{display:none!important}
      @keyframes agy-soft-in{from{opacity:0}to{opacity:1}}
      [data-agy-powertools-root="ring"],[data-agy-powertools-root="progress"],[data-agy-powertools-root="overview-quota"]{animation:agy-soft-in 140ms ease-out both}
      [data-agy-powertools-root="ring"]:empty,[data-agy-editor-slot] [data-agy-powertools-root="ring"]{display:none}
      [data-agy-max-aux-host]{position:relative!important}
      [data-agy-max-aux-host] iframe[data-testid="sidecar-iframe"]{display:none!important}
      [data-agy-powertools-root="aux-management"]{position:absolute;inset:0;z-index:2;display:block;width:100%;height:100%;overflow:hidden}
      .agy-composer-under-strip{container-type:inline-size;container-name:agy-under-strip;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 12px 2px;font-size:12px;line-height:1.35;color:var(--muted-foreground);font-variant-numeric:tabular-nums;min-width:0}
      .agy-composer-under-left{display:inline-flex;align-items:center;min-width:0;overflow:hidden}
      .agy-composer-under-right{display:inline-flex;align-items:center;gap:4px;margin-left:auto;flex-shrink:0}
      .agy-under-trigger{height:22px!important;min-height:22px!important;padding:0 6px!important;border-radius:6px!important;font-size:12px!important;line-height:1.3!important}
      .agy-auto-compact-pill{display:inline-flex;align-items:center;gap:4px;height:22px;min-height:22px;padding:0 6px;border-radius:6px;font-size:12px;line-height:1.3;color:var(--muted-foreground);cursor:text;transition:background-color 140ms ease,color 140ms ease}
      .agy-auto-compact-pill:hover,.agy-auto-compact-pill:focus-within{background:color-mix(in srgb,var(--foreground) 6%,transparent);color:var(--foreground)}
      .agy-auto-compact-input{width:36px;height:17px;padding:0 3px;border-radius:4px;border:1px solid color-mix(in srgb,var(--border) 80%,transparent);background:color-mix(in srgb,var(--secondary) 45%,transparent);color:var(--foreground);font:inherit;font-size:11.5px;line-height:15px;text-align:center;font-variant-numeric:tabular-nums;outline:none;transition:border-color 120ms ease,background-color 120ms ease,width 120ms ease}
      .agy-auto-compact-input::placeholder{color:var(--muted-foreground);opacity:.72}
      .agy-auto-compact-input:focus{width:44px;border-color:var(--primary,#3b82f6);background:var(--background)}
      @container agy-under-strip (max-width: 520px){
        .agy-composer-under-strip .agy-under-compact-prefix{display:none}
      }
      @keyframes agy-cache-pulse{0%,100%{opacity:1}50%{opacity:.52}}
      @keyframes agy-cache-spin{to{transform:rotate(360deg)}}
      .agy-cache-arc-expiring{animation:agy-cache-pulse 1.8s ease-in-out infinite}
      .agy-cache-arc-spin{transform-origin:center;animation:agy-cache-spin 1.05s linear infinite}
      .agy-cache-step-badge{display:inline-flex;align-items:center;padding:0 4px;margin-left:3px;height:14px;border-radius:999px;font-size:10px;line-height:1;font-weight:600;background:color-mix(in srgb,currentColor 14%,transparent)}
      .agy-cache-pop-card{display:flex;flex-direction:column;gap:10px;padding:2px 0}
      .agy-cache-thermal-track{height:6px;border-radius:999px;background:color-mix(in srgb,var(--foreground) 10%,transparent);overflow:hidden}
      .agy-cache-thermal-fill{height:100%;border-radius:999px;transition:width 320ms cubic-bezier(.22,1,.36,1),background-color 260ms ease}
      .agy-cache-slots{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}
      .agy-cache-slot{height:4px;border-radius:999px;background:color-mix(in srgb,var(--foreground) 11%,transparent);transition:background-color 220ms ease}
      .agy-cache-slot[data-active="true"]{background:var(--success,#10b981)}
      .agy-cache-slot[data-expiring="true"]{background:var(--warning,#f59e0b)}
      .agy-cache-switch-box{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:9px;border:1px solid color-mix(in srgb,var(--border) 85%,transparent);background:color-mix(in srgb,var(--secondary) 46%,transparent)}
      @container agy-under-strip (max-width: 460px){
        .agy-composer-under-strip .agy-under-ctx-prefix{display:none}
      }
      @container agy-under-strip (max-width: 380px){
        .agy-composer-under-strip [data-testid="agy-cache-pill-trigger"] .agy-cache-step-badge{display:none}
      }
      @container agy-under-strip (max-width: 280px){
        .agy-composer-under-strip [data-testid="agy-speed-stats-trigger"] .agy-composer-label,
        .agy-composer-under-strip [data-testid="agy-cache-pill-trigger"] .agy-composer-label,
        .agy-composer-under-strip [data-testid="agy-context-ring-trigger"] .agy-composer-label{display:none}
        .agy-composer-under-strip [data-testid="agy-speed-stats-trigger"],
        .agy-composer-under-strip [data-testid="agy-cache-pill-trigger"],
        .agy-composer-under-strip [data-testid="agy-context-ring-trigger"]{padding-inline:4px!important}
      }
      @container input-footer (max-width: 500px){
        [data-testid="agy-subagent-speed-stats-trigger"]{width:28px;min-width:28px;padding-inline:0;gap:0;justify-content:center}
        [data-testid="agy-subagent-speed-stats-trigger"] .agy-composer-label{display:none}
      }
      @container input-footer (max-width: 400px){
        [data-testid="agy-subagent-context-ring-trigger"]{width:28px;min-width:28px;padding-inline:0;gap:0;justify-content:center}
        [data-testid="agy-subagent-context-ring-trigger"] .agy-composer-label{display:none}
      }
      @container input-footer (max-width: 300px){
        [data-testid="agy-subagent-model-chip"]{display:none}
      }
      @container input-footer (max-width: 240px){
        [data-testid="agy-subagent-speed-stats-trigger"]{display:none}
      }
    `;
    document.head.append(densityStyle);
    const request = (method, payload, explicitTimeoutMs) => new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeoutOverride = typeof explicitTimeoutMs === 'object' && explicitTimeoutMs !== null
        ? explicitTimeoutMs.timeoutMs
        : explicitTimeoutMs;
      // Callers pass an explicit timeout for their own slow RPCs; this default table is generic core policy.
      const timeoutMs = Number.isFinite(timeoutOverride) && timeoutOverride > 0
        ? timeoutOverride
        : (method === 'modules.installRecommended' || method === 'modules.updateAll' || method === 'modules.importOffline') ? 900000
        : (method === 'modules.install' || method === 'modules.update') ? 240000
        : (method === 'update.install' || (typeof method === 'string' && method.startsWith('docCompact.'))) ? 60000
        : (method === 'dashboard' || method === 'pricing.refresh' || method === 'sessions.markdown') ? 35000
        : (method === 'clipboard.write' || method === 'marketplace.translate' || method === 'workspace.listDir' || method === 'workspace.readFile' || method === 'workspace.writeFile' || method === 'git.status' || method === 'git.diff') ? 20000
        : 10000;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(t('连接中断'))); }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      const params = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
      globalThis.__agyPowertoolsHost(JSON.stringify({ id, method, payload: params, __rpcInstanceId: rpcInstanceId }));
    });
    globalThis.__agyPowertoolsReceive = (id, reply, instanceId) => {
      if (instanceId !== undefined && instanceId !== rpcInstanceId) return false;
      const entry = pending.get(id); if (!entry) return false;
      clearTimeout(entry.timer); pending.delete(id);
      if (reply?.error) {
        const err = new Error(reply.error);
        if (reply.errorCode) err.code = reply.errorCode;
        entry.reject(err);
      } else {
        entry.resolve(reply);
      }
      return true;
    };
    let settingsError = '';
    const pluginControllers = new Map();
    // USD->CNY for estimated costs; the module that provides pricing publishes the live rate.
    const cnyRate = () => moduleService('dashboard')?.cnyRate?.() ?? 6.7;
    const applyOptions=()=>{adapter.setEnabled?.(options.enabled);
      globalThis.__agyModuleBus?.runHookSync?.('options.applied', null, { kit: moduleKit, options });
      for (const controller of pluginControllers.values()) { try { controller.syncOptions?.(); } catch {} }
    };
    const changeSettings = async patch => {
      try {
        options = {...defaults,...await request('settings.set', { settings: patch })};
        applyOptions(); settingsError='';
        mount();
        globalThis.__agyModuleBus?.runHookSync?.('settings.changed', null, { kit: moduleKit, patch, options });
      }
      catch(error){settingsError=error.message;emit();return false;}
      emit();
      return true;
    };
    let switchingInProgress = false;
    const refreshQuota = force => moduleService('dashboard')?.refreshAccount?.(force) ?? Promise.resolve(null);
    function loadAccounts(){
      if(loadingAccounts)return loadingAccounts;
      loadingAccounts=request('accounts.list').then(next=>{accountsState=next;emit();return next;}).finally(()=>{loadingAccounts=null;});
      return loadingAccounts;
    }
    async function switchAccount(accountId){
      switchingInProgress = true;
      try {
        const res=await request('accounts.switch',{accountId,relaunch:true});
        accountsState={activeId:res.activeId,accounts:res.accounts,vaultSupported:res.vaultSupported,vaultReason:res.vaultReason};
        mount();emit();
        const acctLabel=res.account?.name?`${res.account.name} (${res.account.email})`:(res.account?.email||'');
        notify?.({
          title:t('切换账号'),
          message:res.manualRestartRequired
            ?uiText(`凭据已切换至 ${acctLabel}，请手动重启 Antigravity 生效`,`Credentials switched to ${acctLabel}. Please restart Antigravity manually.`)
            :acctLabel,
          tag:'agy-account-switch'
        });
        if (!res.relaunching) switchingInProgress = false;
        return res;
      } catch (error) {
        switchingInProgress = false;
        throw error;
      }
    }
    let addLoginCancelled = false;
    function cancelAccountLogin() {
      addLoginCancelled = true;
      return adapter.cancelAccountLogin?.();
    }
    async function startAddAccount(pendingAlias=''){
      addLoginCancelled = false;
      const prevEmail = String(adapter.capabilities?.()?.email || '').trim().toLowerCase();
      const prep = await request('accounts.prepareAdd',{pendingAlias});
      const prevCredHash = typeof prep?.prevCredHash === 'string' ? prep.prevCredHash : '';
      if(!adapter.startAccountLogin)throw new Error('当前客户端不支持发起登录');
      // A cancelled sign-in must not go on to complete the add and relaunch.
      try { await adapter.startAccountLogin(); } catch (error) { if (addLoginCancelled) return { ok: false, cancelled: true }; throw error; }
      if (addLoginCancelled) return { ok: false, cancelled: true };
      // Wait briefly for Redux userStatus to reflect the newly authenticated Google account before forcing a fresh quota fetch.
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const nextEmail = String(adapter.capabilities?.()?.email || '').trim().toLowerCase();
        if (nextEmail && nextEmail !== prevEmail) break;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      await refreshQuota(true).catch(()=>{});
      const cap = adapter.capabilities?.() || {};
      const nextEmail = String(cap.email || '').trim().toLowerCase();
      const activeSynced = accountsState?.accounts?.find(a => a.id === accountsState.activeId);
      if (options.multiAccount && nextEmail && (!activeSynced || activeSynced.email.toLowerCase() !== nextEmail || !activeSynced.hasCredential)) {
        const synced = await request('accounts.syncActive', {
          snapshot: { email: cap.email, name: cap.name || '', avatarUrl: cap.avatarUrl || '', tier: cap.tier || { id: cap.planId || '', name: cap.plan || '' }, groups: [] }
        }).catch(() => null);
        if (synced?.accounts) { accountsState = synced; emit(); }
      }
      switchingInProgress = true;
      try {
        const res = await request('accounts.completeAdd', {
          email: cap.email || '',
          prevEmail,
          prevCredHash,
          relaunch: true
        });
        if (res?.accounts) {
          accountsState = { activeId: res.activeId, accounts: res.accounts, vaultSupported: res.vaultSupported, vaultReason: res.vaultReason };
        } else {
          await loadAccounts().catch(()=>{});
        }
        mount();emit();
        if (res?.relaunching || res?.manualRestartRequired) {
          const acctLabel = res.account?.name ? `${res.account.name} (${res.account.email})` : (res.account?.email || cap.email || '');
          notify?.({
            title: t('添加账号'),
            message: res.manualRestartRequired
              ? uiText(`已保存 ${acctLabel}，请手动重启 Antigravity 以避免旧账号后台刷新导致回退`, `Saved ${acctLabel}. Please restart Antigravity manually to prevent reverting to the previous account`)
              : uiText(`已保存 ${acctLabel}，正在重启 Antigravity 生效`, `Saved ${acctLabel}. Restarting Antigravity to apply`),
            tag: 'agy-account-add'
          });
        }
        if (!res?.relaunching) switchingInProgress = false;
        return res || { ok: true };
      } catch (error) {
        switchingInProgress = false;
        throw error;
      }
    }
    async function renameAccount(accountId,alias){
      const res=await request('accounts.rename',{accountId,alias});
      accountsState={activeId:res.activeId,accounts:res.accounts,vaultSupported:res.vaultSupported};
      mount();emit();return res;
    }
    async function setAccountDisabled(accountId,disabled){
      const res=await request('accounts.setDisabled',{accountId,disabled});
      accountsState={activeId:res.activeId,accounts:res.accounts,vaultSupported:res.vaultSupported};
      mount();emit();return res;
    }
    async function reorderAccounts(orderedIds){
      const res=await request('accounts.reorder',{orderedIds});
      accountsState={activeId:res.activeId,accounts:res.accounts,vaultSupported:res.vaultSupported};
      mount();emit();return res;
    }
    async function removeAccount(accountId){
      const res=await request('accounts.remove',{accountId});
      accountsState={activeId:res.activeId,accounts:res.accounts,vaultSupported:res.vaultSupported};
      mount();emit();return res;
    }
    async function refreshAccountQuotas(accountId=''){
      const isGlobal=!accountId,isActive=!isGlobal&&accountId===accountsState?.activeId;
      if(!hasMod('accounts')){
        await Promise.all([refreshQuota(true),loadDashboard(true).catch(()=>null)]);
        mount();emit();
        notify?.({
          title:t('刷新额度'),
          message:uiText('当前账号实时额度已刷新','Active account quota refreshed'),
          tag:'agy-account-quota-refresh'
        });
        return { activeId: accountsState?.activeId || '', accounts: accountsState?.accounts || [] };
      }
      if(isGlobal||isActive)await refreshQuota(true);
      const res=await request('accounts.refreshLocalQuotas',{accountId});
      if(res?.accounts)accountsState={activeId:res.activeId,accounts:res.accounts,vaultSupported:res.vaultSupported};
      mount();emit();
      notify?.({
        title:t('刷新额度'),
        message:isGlobal
          ?uiText('已刷新当前账号实时额度，并更新其他账号重置状态','Active account quota refreshed and reset windows updated')
          :isActive
            ?uiText('当前账号实时额度已刷新','Active account quota refreshed')
            :uiText('已按重置时间更新该账号状态，实时额度将在切入后同步','Reset window status updated; live quota syncs after switching to this account'),
        tag:'agy-account-quota-refresh'
      });
      return res;
    }
    async function refreshAccountCredentials(accountId=''){
      const res=await request('accounts.refreshCredentials',{accountId});
      if(res?.accounts)accountsState={activeId:res.activeId,accounts:res.accounts,vaultSupported:res.vaultSupported};
      mount();emit();
      const msg=accountId
        ?(res.account?.hasCredential?uiText('系统凭据校验有效','Credential verified'):uiText('未检测到有效凭据，请点击添加账号重新登录','Credential missing or duplicate; please sign in again'))
        :(res.invalid>0
          ?uiText(`已校验 ${res.checked} 个账号：${res.valid} 个有效，${res.invalid} 个需重新登录`,`Checked ${res.checked} accounts: ${res.valid} valid, ${res.invalid} need re-login`)
          :uiText(`全部 ${res.valid} 个账号的系统凭据均有效`,`All ${res.valid} account credentials verified`));
      notify?.({title:t('刷新凭证'),message:msg,tag:'agy-account-cred-refresh'});
      return res;
    }
    let hasAvailableUpdate = false, lastPortalUpdateCheckAt = 0, portalUpdateInFlight = false;
    function ensurePortalUpdateChecked() {
      if (disposed || portalUpdateInFlight || options.enabled === false) return;
      if (Date.now() - lastPortalUpdateCheckAt < 30 * 60 * 1000) return;
      portalUpdateInFlight = true;
      lastPortalUpdateCheckAt = Date.now();
      void request('update.check').then(res => {
        if (disposed) return;
        const available = res?.status === 'available';
        if (available !== hasAvailableUpdate) {
          hasAvailableUpdate = available;
          document.documentElement?.toggleAttribute?.('data-agy-update-available', available);
          mount(); emit();
        }
      }).catch(() => {}).finally(() => { portalUpdateInFlight = false; });
    }
    function NativeSettingsPortal() {
      useRevision();
      return h('div', { className: 'relative group/nav-item mx-2 mt-1', 'data-agy-settings-portal-wrap': '1' },
        h('button', {
          type: 'button',
          'data-testid': 'agy-native-settings-portal',
          className: 'w-full rounded-lg px-2 py-1 text-left text-secondary-foreground hover:bg-sidebar-muted flex items-center justify-between gap-2 text-sm',
          title: uiText('打开 Antigravity Max 设置与看板', 'Open Antigravity Max settings & dashboard'),
          onClick: () => {
            const closeBtn = document.querySelector?.('.settings-modal-container [data-testid="modal-close-button"],.settings-modal-container button[aria-label="Close"],.settings-modal-container button[aria-label="关闭"]');
            closeBtn?.click?.();
            openManagementTab('settings');
          }
        },
        h('span', { className: 'truncate' }, 'Antigravity Max'),
        hasAvailableUpdate && h('span', {
          'data-testid': 'agy-native-settings-update-dot',
          'aria-label': uiText('有新版本可用', 'Update available'),
          style: { width: 7, height: 7, borderRadius: 9999, background: '#ed4747', flexShrink: 0 }
        })));
    }
    const openNativeSettings=()=>{document.querySelector('[data-testid="settings-button"]')?.click();};
    const openManagementTab=tabName=>{if(tabName==='search')searchFocusCounter++;requestedTab=tabName;emit();if(!adapter.openMaxSidecarPane?.())void adapter.router?.()?.navigate?.({to:'/powertools'});};
    const consumeRequestedTab=()=>{const next=requestedTab;requestedTab='';return next;};
    const tryFlushPendingTurnJump=()=>{
      if(!pendingTurnJump)return false;
      if(Date.now()>pendingTurnJump.expiresAt){pendingTurnJump=null;return false;}
      if(currentId()===pendingTurnJump.conversationId&&adapter.navigateTurn?.({stepIndexStart:pendingTurnJump.stepIndexStart})){
        pendingTurnJump=null;
        return true;
      }
      return false;
    };
    const jumpToSearchHit=hit=>{
      if(!hit?.conversationId)return;
      if(Number.isInteger(hit.stepIndexStart)&&hit.stepIndexStart>=0){
        pendingTurnJump={conversationId:hit.conversationId,stepIndexStart:hit.stepIndexStart,expiresAt:Date.now()+8000};
      }
      void navigateToConversation(hit.conversationId,hit.projectId||'').then(()=>{
        if(!tryFlushPendingTurnJump()&&pendingTurnJump){
          setTimeout(()=>{if(!disposed)tryFlushPendingTurnJump();},150);
          setTimeout(()=>{if(!disposed)tryFlushPendingTurnJump();},450);
        }
      });
    };
    const isExecActive=ex=>Boolean(ex&&(
      ex.status===2||ex.status===3||ex.status===4
      ||ex.notFullyIdle||ex.hasRunningSubagents||(ex.backgroundTaskCount||0)>0||(ex.waitingStepsCount||0)>0
      ||ex.live?.inFlightStep||ex.live?.waiting
      ||ex.terminationReason===7||ex.terminationReason===12
      ||(ex.status===1&&ex.terminationReason!==2&&![1,3,4,6,8,9,10,11].includes(ex.terminationReason)&&ex.activeSubagents?.length)
    ));
    const isTurnRunning=()=>isExecActive(adapter.executionState?.(currentId()));
    const syncClientModules = res => {
      if (res?.settings) options = { ...defaults, ...res.settings };
      if (res?.catalog && typeof res.catalog === 'object') modulesCatalogInfo = res.catalog;
      if (res?.catalogSync && typeof res.catalogSync === 'object') {
        modulesSyncError = res.catalogSync.error || '';
      }
      if (Array.isArray(res?.modules)) {
        modulesCatalog = res.modules;
        const nextActive = res.modules.filter(m => m.active).map(m => m.id);
        installedModules = new Set(nextActive);
        globalThis.__agyModuleBus?.setActiveIds?.(nextActive);
      } else if (Array.isArray(res?.activeIds)) {
        installedModules = new Set(res.activeIds);
        globalThis.__agyModuleBus?.setActiveIds?.(res.activeIds);
      }
      ensurePluginControllers();
      applyOptions();
      mount();
      emit();
    };
    function loadModules(force = false, { refresh = false } = {}) {
      if (!force && !refresh && modulesCatalog) return Promise.resolve(modulesCatalog);
      if (loadingModules && !refresh) return loadingModules;
      if (refresh) {
        modulesSyncing = true;
        modulesSyncError = '';
        emit();
      }
      const req = request('modules.list', refresh ? { refresh: true } : {}, refresh ? 30000 : undefined).then(res => {
        if (refresh) modulesSyncing = false;
        syncClientModules(res);
        return modulesCatalog;
      }).catch(err => {
        if (refresh) {
          modulesSyncing = false;
          modulesSyncError = String(err?.message || err || '');
          emit();
        }
        return modulesCatalog;
      }).finally(() => {
        if (loadingModules === req) loadingModules = null;
      });
      loadingModules = req;
      return req;
    }
    async function installModule(id) {
      const res = await request('modules.install', { id });
      syncClientModules(res);
      const label = res?.modules?.find(m => m.id === id)?.displayName?.[options.language] || id;
      notify?.({
        title: uiText(`已安装模块：${label}`, `Installed module: ${label}`),
        message: res?.delivery === 'offline'
          ? uiText('已从导入的离线包校验签名并热挂载', 'Verified from the imported offline package and hot-mounted')
          : uiText('已从插件仓下载、校验签名并热挂载', 'Downloaded from the plugin repository, signature verified, and hot-mounted'),
        tag: `agy-mod-install-${id}`
      });
      return res;
    }
    const summarizeBatch = (res, okZh, okEn) => {
      const results = Array.isArray(res?.results) ? res.results : [];
      const failed = results.filter(r => !r.ok);
      notify?.({
        title: uiText(okZh(results.length - failed.length), okEn(results.length - failed.length)),
        message: failed.length
          ? uiText(`${failed.length} 个未完成：${failed.map(r => r.id).join('、')}（${failed[0].error}）`, `${failed.length} not done: ${failed.map(r => r.id).join(', ')} (${failed[0].error})`)
          : uiText('已校验签名并热挂载', 'Signatures verified and hot-mounted'),
        tag: 'agy-mod-batch'
      });
    };
    async function installRecommended() {
      const res = await request('modules.installRecommended');
      syncClientModules(res);
      summarizeBatch(res, n => `已安装推荐组合中的 ${n} 个插件`, n => `Installed ${n} recommended plugins`);
      return res;
    }
    async function updateModule(id) {
      const res = await request('modules.update', { id });
      syncClientModules(res);
      notify?.({ title: uiText(`已更新插件：${id} v${res?.version || ''}`, `Updated plugin: ${id} v${res?.version || ''}`), message: uiText('已切换到新版本，旧版本在加载成功后清理', 'Switched to the new version; the old one is removed once the new one loads'), tag: `agy-mod-update-${id}` });
      return res;
    }
    async function updateAllModules() {
      const res = await request('modules.updateAll');
      syncClientModules(res);
      summarizeBatch(res, n => `已更新 ${n} 个插件`, n => `Updated ${n} plugins`);
      return res;
    }
    async function checkModuleUpdates() {
      const res = await request('modules.checkUpdates', {}, 30000);
      syncClientModules(res);
      return res;
    }
    async function retryModuleCleanup() {
      const res = await request('modules.retryCleanup');
      syncClientModules(res);
      return res;
    }
    // Offline packages travel as base64; the host verifies the signature before anything is written.
    async function importOfflineModules(file, install = []) {
      if (!file || typeof file.arrayBuffer !== 'function') throw new Error(uiText('请选择离线包文件', 'Choose an offline package file'));
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      const res = await request('modules.importOffline', { data: btoa(binary), install });
      syncClientModules(res);
      const failed = Array.isArray(res?.failed) ? res.failed : [];
      notify?.({
        title: uiText(`离线包已导入：可用 ${res?.available?.length || 0} 个，已安装 ${res?.installed?.length || 0} 个`, `Offline package imported: ${res?.available?.length || 0} available, ${res?.installed?.length || 0} installed`),
        message: failed.length ? uiText(`${failed.length} 个未通过校验：${failed.map(f => f.id).join('、')}`, `${failed.length} failed verification: ${failed.map(f => f.id).join(', ')}`) : uiText('签名校验通过，之后断网也能从中安装', 'Signatures verified; you can install from it offline later'),
        tag: 'agy-mod-offline'
      });
      return res;
    }
    async function uninstallModule(id, purgeData = false) {
      const prevLabel = modulesCatalog?.find(m => m.id === id)?.displayName?.[options.language] || id;
      const res = await request('modules.uninstall', { id, purgeData: Boolean(purgeData) });
      syncClientModules(res);
      const credentialFailures = Array.isArray(res?.credentialFailures) ? res.credentialFailures.length : 0;
      notify?.({
        title: uiText(`已卸载模块：${prevLabel}`, `Uninstalled module: ${prevLabel}`),
        message: credentialFailures
          ? uiText(`已移除模块代码，但有 ${credentialFailures} 条钥匙串凭据删除失败，已保留其记录，可稍后重装再清除`, `Removed module code, but ${credentialFailures} keychain credential(s) could not be deleted; their records were kept so you can retry later`)
          : purgeData
          ? uiText('已移除模块代码并清理其本地配置与凭据', 'Removed module code and cleared its local settings and data')
          : uiText('已卸载运行代码，原有配置已保留（重装可恢复）', 'Unloaded module code; settings preserved for future reinstall'),
        tag: `agy-mod-uninstall-${id}`
      });
      return res;
    }
    const loadDashboard = force => moduleService('dashboard')?.load?.(force) ?? Promise.resolve(null);
    const currentId = () => location.pathname.match(/^\/c\/([a-zA-Z0-9_-]+)/)?.[1] || '';
    // Controllers that plugins register on the window bus: created while their plugin is active, disposed when it is not.
    const ensurePluginControllers = () => {
      const specs = globalThis.__agyModuleBus?.listControllers?.() || [];
      for (const [id, controller] of pluginControllers) {
        if (hasMod(id) && specs.some(spec => spec.moduleId === id)) continue;
        try { controller.dispose?.(); } catch {}
        pluginControllers.delete(id);
      }
      for (const spec of specs) {
        if (!hasMod(spec.moduleId) || pluginControllers.has(spec.moduleId) || typeof spec.create !== 'function') continue;
        try {
          const controller = spec.create({
            document,
            window: typeof window !== 'undefined' ? window : globalThis,
            R,
            h: R.createElement,
            adapter,
            request,
            options: () => options,
            change: changeSettings,
            hasModule: hasMod,
            getService: moduleService,
            getPanels: () => panels,
            isSsh: isSshWindow,
            isMac,
            currentId,
            state: () => state?.conversationId === currentId() ? state : null,
            stateForConversation: cid => stateForConversation(cid),
            isExecActive,
            isTurnRunning: () => isTurnRunning(),
            isSwitchingAccount: () => switchingInProgress,
            openManagementTab,
            turnFor,
            findResponseActionRow,
            refresh: () => refresh(),
            prefetch: id => prefetchConversation(id),
            mount: () => { try { mount(); } catch {} },
            emit,
            t,
            uiText,
            navigateToConversation: (newId, projectId = '') => navigateToConversation(newId, projectId),
            copyConversationMarkdown: (id, opts) => copyConversationMarkdown(id, opts),
            branchAndNavigate,
            renderRoot,
            rootsGet: key => roots.get(key),
            rootsEntries: () => [...roots.entries()],
            dropRoot: key => {
              const entry = roots.get(key);
              if (!entry) return false;
              entry.root.unmount(); entry.mount.remove(); roots.delete(key);
              return true;
            },
            dropRoots: kinds => {
              const set = new Set([].concat(kinds || []));
              for (const [key, entry] of roots) {
                if (!set.has(entry.kind)) continue;
                entry.root.unmount(); entry.mount.remove(); roots.delete(key);
              }
            },
            useRevision,
            subscribe: listener => subscribe(listener),
            writeClipboardText,
            notify: details => notify?.(details),
            onConversationMoved: () => { emit(); globalThis.__agyModuleBus?.runHookSync?.('conversation.moved', null, { kit: moduleKit }); }
          });
          if (controller) pluginControllers.set(spec.moduleId, controller);
        } catch (error) {
          console.error(`[agy-max] module "${spec.moduleId}" controller failed`, error);
        }
      }
    };
    ensurePluginControllers();
    let mobileLinkController = null;
    try {
      if (typeof globalThis.__agyCreateMobileLink === 'function') {
        mobileLinkController = globalThis.__agyCreateMobileLink({
          document,
          window: typeof window !== 'undefined' ? window : globalThis,
          R,
          h: R.createElement,
          adapter,
          request,
          options: () => options,
          change: changeSettings,
          hasModule: () => true,
          isSsh: isSshWindow,
          isMac,
          t,
          uiText,
          writeClipboardText,
          notify: details => notify?.(details)
        });
      }
    } catch (error) {
      console.error('[agy-max] core mobile-link controller failed', error);
    }
    const panels = globalThis.__agyPanels?.({ adapter, writeClipboardText, t, uiText, version, defaults, isMac, project:globalThis.__agyProject, state:()=>state||lastConversation, options:()=>options, account:()=>moduleService('dashboard')?.account?.() ?? null, accountFetchedAt:()=>moduleService('dashboard')?.accountFetchedAt?.() ?? null, accounts:()=>accountsState,
      hasModuleCenter: true, hasModule: hasMod, activeModuleCount: () => installedModules.size, modules: () => modulesCatalog, catalogInfo: () => modulesCatalogInfo, catalogSyncing: () => modulesSyncing, catalogSyncError: () => modulesSyncError, loadModules, installModule, uninstallModule, installRecommended, updateModule, updateAllModules, checkModuleUpdates, retryModuleCleanup, importOfflineModules,
      renderMobileLinkPanel: mobileLinkController ? (api => mobileLinkController.renderTabPanel?.(api) || null) : null,
      renderPluginSettings: (id, api) => pluginControllers.get(id)?.renderSettingsSection?.(api) || null,
      hasPluginSettings: id => typeof pluginControllers.get(id)?.renderSettingsSection === 'function',
      currentState:()=>state?.conversationId===currentId()?state:null,
      dashboard:()=>moduleService('dashboard')?.read?.() ?? null, estimates:()=>moduleService('dashboard')?.estimates?.() ?? [], capabilities:()=>adapter.capabilities?.(), settingsError:()=>settingsError, change:changeSettings, request, loadDashboard, loadAccounts, switchAccount, startAddAccount, cancelAccountLogin, loginUrl:()=>adapter.loginUrl?.()||'', onLoginUrlChange:cb=>adapter.onLoginUrlChange?.(cb)||(()=>{}), renameAccount, setAccountDisabled, reorderAccounts, removeAccount, refreshAccountQuotas, refreshAccountCredentials,
      formatMoney: v => moneyText(v), formatZhCount: v => zhCount(v), openNativeSettings, openManagementTab, consumeRequestedTab, searchFocusSeq:()=>searchFocusCounter, jumpToSearchHit, isTurnRunning, navigateTurn:turn=>adapter.navigateTurn?.(turn), navigateToConversation:id=>navigateToConversation(id), copyConversationMarkdown:id=>copyConversationMarkdown(id),
      subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);}, revision:()=>revision });
    const stateCache = new Map();
    const hydrateStateReply = reply => {
      if (!reply || typeof reply !== 'object' || reply.unchanged) return reply;
      if (reply._wireCompact && Array.isArray(reply.turns)) {
        for (const turn of reply.turns) {
          if (!turn || Array.isArray(turn.toolGroups)) continue;
          const groups = new Map();
          for (const call of turn.toolCalls || []) {
            if (!groups.has(call.groupKey)) groups.set(call.groupKey, { groupKey: call.groupKey, groupLabel: call.groupLabel, items: [] });
            groups.get(call.groupKey).items.push(call);
          }
          turn.toolGroups = [...groups.values()];
        }
      }
      if (reply.progress && typeof reply.progress === 'object' && !Number.isFinite(reply.progress.phaseStartedAtMs) && !Number.isFinite(reply.progress._atMs)) {
        try {
          Object.defineProperty(reply.progress, '_atMs', { value: Date.now(), enumerable: false, configurable: true, writable: true });
        } catch {}
      }
      return reply;
    };
    const rememberState = (id, value) => {
      if (!id || !value || value.unchanged) return;
      stateCache.delete(id);
      stateCache.set(id, value);
      if (stateCache.size > 8) stateCache.delete(stateCache.keys().next().value);
      globalThis.__agyModuleBus?.runHookSync?.('state.ingested', null, { kit: moduleKit, cid: id, data: value });
    };
    // Idle polls return identical JSON; comparing it stops every 2s poll from re-rendering all roots.
    const stateSigs = new WeakMap();
    const stateSig = value => {
      if (!value || typeof value !== 'object') return null;
      if (typeof value._stamp === 'string' && value._stamp) return value._stamp;
      if (!stateSigs.has(value)) { let sig = null; try { sig = JSON.stringify(value); } catch {} stateSigs.set(value, sig); }
      return stateSigs.get(value);
    };
    const sameState = (a, b) => {
      if (Boolean(a?._degraded) !== Boolean(b?._degraded)) return false;
      if (a && b && a._stamp && b._stamp) return a._stamp === b._stamp;
      return stateSig(a) !== null && stateSig(a) === stateSig(b);
    };
    const composerConversationId = (model, card) =>
      adapter.composerCascadeId?.(model) || adapter.composerCascadeId?.(card) || currentId();
    const stateForConversation = cid =>
      !cid ? null : (cid === currentId() ? (state?.conversationId === cid ? state : (stateCache.get(cid) || null)) : (stateCache.get(cid) || null));
    const prefetching = new Set();
    const prefetchConversation = id => {
      if (!id || disposed || !options.enabled || prefetching.has(id) || stateCache.has(id)) return;
      prefetching.add(id);
      void request('state', { conversationId: id, execution: adapter.executionState?.(id), compactWire: true })
        .then(rawReply => {
          const reply = hydrateStateReply(rawReply);
          if (!reply || reply.unchanged) return;
          const prev = stateCache.get(id);
          const merged = (reply._degraded && prev && !prev._degraded) ? { ...prev, _degraded: true } : reply;
          rememberState(id, merged);
          if (id === currentId() && state?.conversationId !== id) {
            state = merged; lastConversation = merged;
          }
          mount(); emit();
        })
        .catch(() => {})
        .finally(() => prefetching.delete(id));
    };
    let mountedConversationId='';
    // Prefetch a conversation as soon as a navigation to it starts.
    const stopOverviewNavigation=adapter.router?.()?.subscribe?.('onBeforeNavigate',event=>{
      const id=event.toLocation?.pathname?.match(/^\/c\/([a-zA-Z0-9_-]+)/)?.[1];
      if(id)prefetchConversation(id);
    });
    const stopResolvedNavigation=adapter.router?.()?.subscribe?.('onResolved',()=>{
      const id=currentId();
      if(id&&stateCache.has(id)){state=stateCache.get(id);lastConversation=state;lastId=id;}
      mount();
      void refresh();
    });
    const zhCount = (v, lang = options.language) => {
      const a = Math.abs(v), tw = lang === 'zh-TW' || lang === 'yue';
      return a >= 1e8 ? `${+(v / 1e8).toFixed(2)}${tw ? '億' : '亿'}` : a >= 1e4 ? `${+(v / 1e4).toFixed(1)}${tw ? '萬' : '万'}` : String(v);
    };
    const moneyText = value => {
      if (value == null) return '-';
      const v = options.currency === 'CNY' ? Number(value) * cnyRate() : Number(value);
      return `${options.currency === 'CNY' ? '¥' : '$'}${v.toFixed(v !== 0 && v < 0.01 ? 4 : 2)}`;
    };
    function ToastBridge() {
      const toast = typeof um === 'function' ? um() : null;
      R.useEffect(() => { if (toast) notify = toast; }, [toast]);
      return null;
    }

    function NativeEntry({ data, conversationId = '', source = null, modelLabel = '', quotaInfo = null, inlineQuotaMounted = false, modelEl = null }) {
      // Use the exact same providers, components, portals and motion as Antigravity.
      useRevision();
      const toast = typeof um === 'function' ? um() : null;
      R.useEffect(() => { if (toast) notify = toast; }, [toast]);
      const cid = data?.conversationId || conversationId || '';
      const itemCtx = { data, conversationId: cid, source, modelLabel, quotaInfo, inlineQuotaMounted, modelEl };
      // A composer item may set placement:'left' to join the strip's left group; the default is the right group.
      const leftNodes = [], pluginNodes = [], hiddenNodes = [];
      for (const spec of globalThis.__agyModuleBus?.listComposerItems?.() || []) {
        try {
          const node = spec.render?.(moduleKit, itemCtx);
          if (node == null || node === false) continue;
          let hidden = false;
          try { hidden = Boolean(spec.hidden?.(moduleKit, itemCtx)); } catch {}
          (hidden ? hiddenNodes : (spec.placement === 'left' ? leftNodes : pluginNodes)).push(node);
        } catch (error) {
          console.error(`[agy-max] module "${spec.moduleId}" composer item ${spec.id} failed`, error);
        }
      }
      if (!pluginNodes.length && !leftNodes.length) {
        return hiddenNodes.length ? h(R.Fragment, null, ...hiddenNodes) : null;
      }
      return h('div', { className: 'agy-composer-under-strip', 'data-testid': 'agy-composer-under-strip' },
        Boolean(leftNodes.length) && h('div', { className: 'agy-composer-under-left' }, ...leftNodes),
        Boolean(pluginNodes.length) && h('div', { className: 'agy-composer-under-right' }, ...pluginNodes));
    }

    function fallbackExecCommandCopy(text) {
      if (typeof document === 'undefined' || !document.body || typeof document.execCommand !== 'function') return false;
      const active = document.activeElement;
      const ta = document.createElement('textarea');
      ta.value = String(text ?? '');
      ta.setAttribute('readonly', '');
      ta.setAttribute('aria-hidden', 'true');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      let ok = false;
      try {
        ta.focus({ preventScroll: true });
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        ok = Boolean(document.execCommand('copy'));
      } catch {
        ok = false;
      } finally {
        ta.remove();
        if (active && active !== document.body && typeof active.focus === 'function') {
          try { active.focus({ preventScroll: true }); } catch {}
        }
      }
      return ok;
    }

    async function writeClipboardText(text) {
      const value = String(text ?? '');
      const hasFocus = typeof document?.hasFocus === 'function' ? document.hasFocus() : true;
      const tryHostClipboard = async () => {
        const res = await request('clipboard.write', { text: value }, { timeoutMs: 20000 });
        return res?.ok === true;
      };
      const tryWebClipboard = async () => {
        if (typeof navigator?.clipboard?.writeText !== 'function') return false;
        await navigator.clipboard.writeText(value);
        return true;
      };
      let lastError = null;
      if (!hasFocus) {
        try { if (await tryHostClipboard()) return true; } catch (err) { lastError = err; }
        try { if (await tryWebClipboard()) return true; } catch (err) { lastError = err; }
        if (fallbackExecCommandCopy(value)) return true;
      } else {
        try { if (await tryWebClipboard()) return true; } catch (err) { lastError = err; }
        if (value.length <= 2 * 1024 * 1024 && fallbackExecCommandCopy(value)) return true;
        try { if (await tryHostClipboard()) return true; } catch (err) { lastError = err; }
        if (value.length > 2 * 1024 * 1024 && fallbackExecCommandCopy(value)) return true;
      }
      throw lastError || new Error(uiText('剪贴板写入失败', 'Failed to write to clipboard'));
    }

    async function copyConversationMarkdown(conversationId, { upToTurn = null } = {}) {
      if (!conversationId) return false;
      try {
        const dir = adapter.conversationDirectory?.() || { byId: {} };
        const convTitle = dir.byId?.[conversationId]?.title || '';
        const res = await request('sessions.markdown', { conversationId, upToTurn, title: convTitle });
        if (!res?.markdown) throw new Error(uiText('未获取到会话内容', 'No conversation Markdown available'));
        await writeClipboardText(res.markdown);
        notify?.({
          title: uiText('已复制会话 Markdown', 'Copied conversation Markdown'),
          message: uiText(`共 ${res.turnCount || 1} 轮对话`, `${res.turnCount || 1} turn(s)`),
          tag: 'agy-copy-md-ok'
        });
        return true;
      } catch (error) {
        notify?.({
          title: uiText('复制会话失败', 'Failed to copy conversation'),
          message: error.message,
          tag: 'agy-copy-md-error'
        });
        return false;
      }
    }

    function renderRoot(key, parent, before, source, element, kind, sig) {
      let entry = roots.get(key);
      if (!entry || !entry.mount.isConnected) {
        if (entry) { entry.root.unmount(); entry.mount.remove(); }
        const mount = document.createElement('span');
        mount.dataset.agyPowertoolsRoot = kind;
        if (kind === 'toast-bridge') mount.setAttribute('aria-hidden', 'true');
        mount.className = kind === 'toast-bridge' ? 'hidden' : kind === 'outline' || kind === 'goal-editor' ? 'contents' : kind === 'completion' ? 'block' : kind === 'subagent-badge' ? 'inline-flex items-center shrink-0 ml-auto' : ['progress','overview-quota'].includes(kind) ? 'block w-full shrink-0' : kind === 'aux-management' ? 'block w-full h-full' : ['management','account-switcher','goal-bar','sidebar-focus','ring'].includes(kind) ? 'block w-full' : 'inline-flex items-center shrink-0';
        parent.insertBefore(mount, before || null);
        entry = { root: ReactDOM.createRoot(mount), mount, parent, source, kind };
        roots.set(key, entry);
      } else if (entry.parent !== parent || (kind !== 'toast-bridge' && (before ? (before !== entry.mount && entry.mount.nextSibling !== before) : entry.mount.nextSibling !== null))) {
        parent.insertBefore(entry.mount, before || null);
        entry.parent = parent;
        entry.source = source;
      }
      // Finished turns pass a signature so a long chat doesn't re-render every past turn on each mount.
      if (sig !== undefined && entry.sig === sig) return;
      entry.sig = sig;
      const tree=adapter.wrap(element, source);
      entry.root.render(Boundary?h(Boundary,null,tree):tree);
    }

    function turnFor(response) {
      for (let f = adapter.fiber(response); f; f = f.return) {
        const steps = f.memoizedProps?.container?.steps;
        if (Array.isArray(steps)) {
          const input = steps.find(s => s.step?.case === 'userInput');
          if (input) return state?.turns.find(t => t.stepIndexStart === HU(input.metadata));
          const index = HU(steps.at(-1)?.metadata);
          const turn = state?.turns.find(t => t.stepIndexStart <= index && t.stepIndexEnd >= index);
          if (turn) return turn;
        }
      }
      return null;
    }

    function findResponseActionRow(response) {
      const feedbackSel = '[aria-label="Bad response"],[data-agy-original-aria-label="Bad response"],[aria-label="Good response"],[data-agy-original-aria-label="Good response"]';
      const copySel = 'button[aria-label="Copy"],button[data-agy-original-aria-label="Copy"],button[aria-label="Copied"],button[data-agy-original-aria-label="Copied"],button[aria-label="复制"],button[aria-label="複製"]';
      const pickRow = container => {
        if (!container) return null;
        const toolbar = container.matches?.('[data-testid="cascade-system-message-toolbar"]')
          ? container
          : container.querySelector('[data-testid="cascade-system-message-toolbar"]');
        const searchRoot = toolbar || container;
        const btn = searchRoot.querySelector(feedbackSel)
          || [...searchRoot.querySelectorAll(copySel)].find(button => !button.closest('[data-testid="user-input-step"]') && !button.closest('[data-markdown-root]'));
        return btn?.parentElement || toolbar || null;
      };
      const turnContent = response.closest('[data-turn-content]');
      if (turnContent) {
        const row = pickRow(turnContent);
        if (row) return row;
      }
      const convView = response.closest('[data-testid="conversation-view"]');
      for (let parent = response.parentElement; parent && parent !== convView && parent !== document.body; parent = parent.parentElement) {
        const toolbars = parent.querySelectorAll('[data-testid="cascade-system-message-toolbar"]');
        const userSteps = parent.querySelectorAll('[data-testid="user-input-step"]');
        if (toolbars.length > 1 || userSteps.length > 1) break;
        if (toolbars.length === 1) {
          const row = pickRow(toolbars[0]);
          if (row) return row;
        }
        if (parent.querySelectorAll('[data-testid="agent-response"]').length === 1) {
          const row = pickRow(parent);
          if (row) return row;
        }
      }
      return null;
    }

    function mount() {
      if (disposed) return;
      const activeId = currentId();
      if(mountedConversationId!==activeId){
        mountedConversationId=activeId;
        if(activeId&&stateCache.has(activeId)){state=stateCache.get(activeId);lastId=activeId;}
        emit();
        if(activeId&&state?.conversationId!==activeId)void refresh();
      }
      const switcherActive = false;
      document.documentElement.toggleAttribute('data-agy-account-switcher', switcherActive);
      for (const [key, entry] of roots) {
        const kind = entry.kind;
        const staleByKind = (kind === 'account-switcher' && !switcherActive);
        if (!entry.mount.isConnected || !entry.source.isConnected || staleByKind) {
          if (kind === 'aux-management') entry.parent?.removeAttribute?.('data-agy-max-aux-host');
          entry.root.unmount(); entry.mount.remove(); roots.delete(key);
        }
      }
      if(!options.enabled){
        for(const [key,entry]of roots)if(entry.kind!=='management'&&entry.kind!=='aux-management'&&entry.kind!=='toast-bridge'){entry.root.unmount();entry.mount.remove();roots.delete(key);}
      }
      const customizations = document.querySelector('a[href="/customizations"]');
      if (typeof um === 'function' && typeof document.body?.insertBefore === 'function') {
        const toastSource = document.querySelector('[data-testid="model-selector-trigger"]') || customizations || document.querySelector('#root')?.firstElementChild;
        if (toastSource) renderRoot('toast-bridge', document.body, null, toastSource, h(ToastBridge), 'toast-bridge', '1');
      }
      if (!pageInstalled && panels) pageInstalled = adapter.installPage(Boundary?()=>h(Boundary,{page:true},h(panels.Page)):panels.Page);
      if (roots.has('management-nav')) {
        const legacyNav = roots.get('management-nav');
        legacyNav.root.unmount(); legacyNav.mount.remove(); roots.delete('management-nav');
      }
      if (panels) {
        const isMaxInspectorUrl = value => /(?:^|\/\/)(?:agy-max--)?inspector(?:-[a-z0-9_-]+)?(?::\d+)?(?:\/|$)/i.test(String(value || ''));
        const auxSlots = new Set();
        for (const slot of document.querySelectorAll('[data-testid="sidecar-iframe-slot"]')) {
          const sid = String(slot.getAttribute?.('data-sidecar-id') || '');
          if (sid === 'agy-max/inspector' || sid === 'inspector' || isMaxInspectorUrl(slot.getAttribute?.('data-sidecar-url'))) auxSlots.add(slot);
        }
        for (const frame of document.querySelectorAll('iframe[data-testid="sidecar-iframe"]')) {
          if (frame.closest?.('[data-testid="sidecar-iframe-slot"]')) continue;
          if (frame.getAttribute?.('title') === 'Antigravity Max' || isMaxInspectorUrl(frame.getAttribute?.('src'))) {
            if (frame.parentElement) auxSlots.add(frame.parentElement);
          }
        }
        for (const slot of auxSlots) {
          slot.setAttribute?.('data-agy-max-aux-host', '');
          renderRoot(slot, slot, null, slot, Boundary ? h(Boundary, { page: true }, h(panels.Page)) : h(panels.Page), 'aux-management', '1');
        }
      }
      if(!options.enabled)return;
      // Controllers may only need a re-render when the host repaints its own DOM.
      for (const controller of pluginControllers.values()) {
        try { controller.syncDom?.(); } catch {}
      }
      adapter.ensureRequestHook?.();
      const settingsBtn = document.querySelector('[data-testid="settings-button"]');
      if (settingsBtn?.parentElement && panels?.AccountSwitcher && switcherActive) {
        renderRoot(settingsBtn, settingsBtn.parentElement, settingsBtn, settingsBtn, h(panels.AccountSwitcher), 'account-switcher');
      }
      const settingsSidebar = document.querySelector('[data-testid="settings-sidebar"]');
      const settingsNavContainer = settingsSidebar?.querySelector?.('[data-testid="settings-nav-item-Appearance"]')?.parentElement?.parentElement || settingsSidebar;
      if (settingsSidebar && settingsNavContainer) {
        ensurePortalUpdateChecked();
        renderRoot('native-settings-portal', settingsNavContainer, null, settingsSidebar, h(NativeSettingsPortal), 'native-settings-portal', `${options.language || ''}|${hasAvailableUpdate ? 1 : 0}`);
      } else {
        const stalePortal = roots.get('native-settings-portal');
        if (stalePortal) { stalePortal.root.unmount(); stalePortal.mount.remove(); roots.delete('native-settings-portal'); }
      }
      for (const model of document.querySelectorAll('[data-testid="model-selector-trigger"]')) {
        const card = model.closest('.surface-composer-card');
        if (!card) continue;
        const cid = composerConversationId(model, card);
        const composerData = stateForConversation(cid);
        if (cid && cid !== activeId && !composerData) prefetchConversation(cid);
        let stripParent = card.parentElement, stripBefore = card.nextSibling || null;
        if (!stripParent) {
          let anchor = model;
          while (anchor.parentElement && getComputedStyle(anchor.parentElement).display !== 'flex') anchor = anchor.parentElement;
          stripParent = anchor.parentElement;
          stripBefore = anchor.nextSibling;
        }
        const modelLabel = (model.textContent || '').trim();
        if (stripParent && globalThis.__agyModuleBus?.listComposerItems?.()?.length) {
          renderRoot(model, stripParent, stripBefore, model, h(NativeEntry, { data: composerData, conversationId: cid, source: card, modelLabel, quotaInfo: null, inlineQuotaMounted: false, modelEl: model, placement: 'composer' }), 'ring');
        }
      }
      tryFlushPendingTurnJump();
      for (const spec of globalThis.__agyModuleBus?.listConversationPanels?.() || []) {
        try { spec.sync?.(moduleKit, { activeId }); }
        catch (error) { console.error(`[agy-max] module "${spec.moduleId}" conversation panel ${spec.id} failed`, error); }
      }
    }

    async function navigateToConversation(newId, projectId = '') {
      adapter.activateConversationPane?.(newId);
      const r = adapter.router?.();
      if (typeof r?.navigate === 'function') {
        try {
          const curSearch = r.state?.location?.search;
          const hasStaleParams = Boolean(curSearch && typeof curSearch === 'object' && ('tab' in curSearch || 'q' in curSearch));
          await r.navigate({
            to: '/c/$cascadeId',
            params: { cascadeId: newId },
            ...(projectId ? { search: { project: projectId } } : (hasStaleParams ? { search: {} } : {}))
          });
          return;
        } catch {}
      }
      location.assign(`/c/${encodeURIComponent(newId)}`);
    }

    async function branchAndNavigate(id, stepIndex = -1) {
      try {
        const result = await adapter.fork(id, stepIndex, { autoRename: false });
        if (result?.warnings?.length) {
          notify?.({ title: t('分支提示'), message: result.warnings.map(w => t(w)).join('\n'), tag: 'agy-branch-warning' });
        }
        if (result?.conversationId) {
          void adapter.renameForkedConversation?.(id, result.conversationId, state?.conversationId === id ? state?.turns?.[0]?.promptTitle : '');
          await navigateToConversation(result.conversationId, result.projectId);
        }
        return result?.conversationId || null;
      } catch (error) {
        notify?.({ title: uiText('无法创建会话分支', 'Unable to branch conversation'), message: t(error.message), tag: 'agy-branch-error' });
      }
    }
    const menuName=globalThis.__agyNativeBindings?.names.menu||'lHc';
    const originalMenu = globalThis[menuName];
    // Plugins may add or reorder conversation menu items; later hooks see the earlier ones' result.
    const extendedMenu = function (id, menuOptions) {
      const items = originalMenu(id, menuOptions);
      const projPin = adapter.useConversationProjectPin?.(id);
      return globalThis.__agyModuleBus?.runHookSync?.('menu.conversation', items, { kit: moduleKit, id, menuOptions: menuOptions || {}, projPin }) ?? items;
    };
    if (typeof originalMenu === 'function') globalThis[menuName] = extendedMenu;
    // SSH windows show the server's files: local apps can't open them, so their menus offer a download instead.
    // Window kind is a plugin-provided capability; the core defaults to a local window.
    function isSshWindow() { return Boolean(moduleService('window-kind')?.isSsh?.()); }
    // The response toolbar's Copy copies every progress note and tool summary; hand it only the final answer.
    let pendingFinalCopy = null;
    const clipboard = globalThis.navigator?.clipboard;
    const nativeWriteText = typeof clipboard?.writeText === 'function' ? clipboard.writeText : null;
    const hadOwnWriteText = Boolean(clipboard && Object.prototype.hasOwnProperty.call(clipboard, 'writeText'));
    const finalCopyWriteText = function writeText(value) {
      const override = pendingFinalCopy && Date.now() <= pendingFinalCopy.until ? pendingFinalCopy.text : null;
      pendingFinalCopy = null;
      return nativeWriteText.call(this, override ?? value);
    };
    if (nativeWriteText) { try { clipboard.writeText = finalCopyWriteText; } catch {} }
    const restoreClipboard = () => {
      pendingFinalCopy = null;
      if (!nativeWriteText || clipboard.writeText !== finalCopyWriteText) return;
      try { if (hadOwnWriteText) clipboard.writeText = nativeWriteText; else delete clipboard.writeText; } catch {}
    };
    document.addEventListener('click', event => {
      if (!options.enabled) return;
      const button = event.target?.closest?.('[data-testid="cascade-system-message-toolbar"] button[aria-label="Copy"],[data-testid="cascade-system-message-toolbar"] button[aria-label="复制"]');
      const text = button ? adapter.finalResponseText?.(button) : '';
      if (text) pendingFinalCopy = { text, until: Date.now() + 250 };
    }, { capture: true, signal: signalController.signal });

    // Plugins watch execution changes for their own UI (badges, timers) through the controller.
    function syncControllerExecution(execution = null) {
      if (disposed) return;
      const id = currentId();
      const exec = execution || (id ? adapter.executionState?.(id) : null);
      for (const controller of pluginControllers.values()) {
        try { controller.syncExecution?.(exec); } catch {}
      }
    }
    document.addEventListener('visibilitychange', () => {
      syncControllerExecution();
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        hiddenPollTick = 0;
        void refresh();
      }
    }, { signal: signalController.signal });

    let refreshQueued = false;
    async function refresh() {
      if (disposed) return;
      if (busy) { refreshQueued = true; return; }
      busy = true;
      const id = currentId();
      try {
        if (!settingsLoaded) {
          options = {...defaults,...await request('settings.get')};
          applyOptions();
          settingsLoaded = true;
          mount(); syncControllerExecution(); emit();
        }
        if(!options.enabled){ syncControllerExecution(); return; }
        const activeRouter = adapter.router?.();
        if (activeRouter && Array.isArray(activeRouter.state?.matches) && !activeRouter.state.matches.length && !activeRouter.state?.isLoading && activeRouter.state?.status !== 'pending') {
          void activeRouter.load?.();
        }
        if (id !== lastId) {
          state = id ? (stateCache.get(id) || null) : null;
          if (state) lastConversation = state;
          lastId = id;
          mount();
        }
        adapter.syncComposerActivityWatchers?.();
        const execution = id ? adapter.executionState?.(id) : null;
        syncControllerExecution(execution);
        globalThis.__agyModuleBus?.runHookSync?.('conversation.refreshed', null, { kit: moduleKit, id, execution });
        const wantsConversationState = (globalThis.__agyModuleBus?.listComposerItems?.()?.length || 0) > 0 || (globalThis.__agyModuleBus?.listConversationPanels?.()?.length || 0) > 0;
        if (!wantsConversationState) return;
        const settledBgIds = globalThis.__agyModuleBus?.runHookSync?.('conversation.backgroundIds', [], { kit: moduleKit, id }) || [];
        const extraIds = [...new Set([
          ...[...document.querySelectorAll('[data-testid="model-selector-trigger"]')]
            .map(el => {
              const card = el.closest('.surface-composer-card');
              return card ? composerConversationId(el, card) : '';
            })
            .filter(cid => cid && cid !== id),
          ...settledBgIds
        ])].slice(0, 6);
        if (!id && !extraIds.length) {
          globalThis.__agyModuleBus?.runHookSync?.('conversation.afterRefresh', null, { kit: moduleKit, id });
          return;
        }
        const cachedMainForStamp = id ? (state?.conversationId === id ? state : stateCache.get(id)) : null;
        const mainIfStamp = (cachedMainForStamp && !cachedMainForStamp._degraded) ? (cachedMainForStamp._stamp || '') : '';
        const [mainReply, ...extraReplies] = await Promise.all([
          id ? request('state', { conversationId: id, execution, ifStamp: mainIfStamp, compactWire: true }) : Promise.resolve(null),
          ...extraIds.map(extraId => {
            const cachedExtra = stateCache.get(extraId);
            const extraIfStamp = (cachedExtra && !cachedExtra._degraded) ? (cachedExtra._stamp || '') : '';
            return request('state', { conversationId: extraId, execution: adapter.executionState?.(extraId), ifStamp: extraIfStamp, compactWire: true }).then(reply => ({ extraId, reply })).catch(() => null);
          })
        ]);
        let updatedAny = false;
        for (const item of extraReplies) {
          if (item?.reply?.unchanged) {
            continue;
          } else if (item?.reply) {
            const hydrated = hydrateStateReply(item.reply);
            const prevExtra = stateCache.get(item.extraId);
            const nextExtra = (hydrated?._degraded && prevExtra && !prevExtra._degraded) ? { ...prevExtra, _degraded: true } : hydrated;
            if (!sameState(prevExtra, nextExtra)) updatedAny = true;
            rememberState(item.extraId, nextExtra);
          }
        }
        if (id && mainReply && !mainReply.unchanged) {
          const hydratedMain = hydrateStateReply(mainReply);
          const prevMain = state?.conversationId === id ? state : stateCache.get(id);
          const nextMain = (hydratedMain?._degraded && prevMain && !prevMain._degraded) ? { ...prevMain, _degraded: true } : hydratedMain;
          const unchanged = state?.conversationId === id && sameState(state, nextMain);
          rememberState(id, nextMain);
          if (id === currentId() && !unchanged) { state = nextMain; lastConversation = nextMain; if (!hydratedMain?._degraded && nextMain.settings) { options = {...defaults,...nextMain.settings}; applyOptions(); } updatedAny = true; }
        }
        if (updatedAny) { mount(); syncControllerExecution(execution); emit(); }
        globalThis.__agyModuleBus?.runHookSync?.('conversation.afterRefresh', null, { kit: moduleKit, id });
      } catch { /* Keep the last confirmed data during a transient host reconnect. */ }
      finally {
        busy = false;
        if (refreshQueued && !disposed) { refreshQueued = false; void refresh(); }
      }
    }
    let mountTimer, hiddenPollTick = 0;
    const observer = new MutationObserver(records => {
      if (records.every(record => record.target.closest?.('[data-agy-powertools-root],[data-agy-editor-slot],[data-testid="agy-edit-banner"],[data-testid="agy-context-popup"],[data-testid="agy-stats-popup"],[data-testid="agy-composer-quota-popover"],[data-testid="agy-subagent-popover"],[data-testid="agy-account-popover"],[data-testid="agy-account-switch-dialog"],[data-testid="agy-add-account-dialog"],[data-testid="agy-multi-account-risk-dialog"],[data-testid="agy-module-uninstall-dialog"],[data-testid="agy-inline-image-hover"],[data-testid="agy-inline-image-lightbox"],[data-testid="agy-ssh-project-modal"],[data-testid="agy-ssh-transfer-modal"],[data-testid="agy-ssh-status-bar"],[data-testid="agy-ssh-terminal-pane"],[data-testid="agy-ssh-add-resource-item"],[data-testid="agy-ssh-project-settings-btn"],.react-tooltip,.xterm,[data-markdown-root],[contenteditable]'))) return;
      clearTimeout(mountTimer); mountTimer = setTimeout(mount, 24);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        hiddenPollTick = (hiddenPollTick + 1) % 5;
        if (hiddenPollTick !== 0) return;
      } else {
        hiddenPollTick = 0;
      }
      return refresh();
    }, 2000);
    globalThis.__agyPowertools = {
      version,
      buildHash,
      get status() {
        let moduleHealthy = true;
        for (const spec of globalThis.__agyModuleBus?.listConversationPanels?.() || []) {
          try {
            const res = spec.health?.(moduleKit);
            if (res && res.expected) moduleHealthy = moduleHealthy && res.actual === res.expected;
          } catch {}
        }
        const healthy=!disposed&&!renderError&&moduleHealthy;
        return {conversationId:state?.conversationId||'',mounted:[...roots.values()].filter(r=>r.kind==='ring'&&r.mount.isConnected).length,healthy,nativeComponents:true,error:renderError||undefined};
      },
      fork: adapter.fork,
      get settings() { return { ...options }; },
      get account() {return moduleService('dashboard')?.account?.() ?? null;},
      get accounts() {return accountsState;},
      get subagents() { return moduleService('dashboard')?.subagents?.() || []; },
      get dashboard(){return moduleService('dashboard')?.read?.() ?? null;},
      get chatTree(){return moduleService('chat-tree');},
      dispose() {
        restoreClipboard();
        disposed = true; clearTimeout(liveAgentTimer); stopAgentStateWatch?.(); signalController.abort(); stopOverviewNavigation?.(); stopResolvedNavigation?.(); observer.disconnect(); clearInterval(timer); clearTimeout(mountTimer); stateCache.clear(); globalThis.__agyModuleBus?.runHookSync?.('host.dispose', null, { kit: moduleKit });
        if (globalThis[menuName] === extendedMenu) globalThis[menuName] = originalMenu;
        for (const entry of roots.values()) { if (entry.kind === 'aux-management') entry.parent?.removeAttribute?.('data-agy-max-aux-host'); entry.root.unmount(); entry.mount.remove(); } roots.clear();
        for (const host of document.querySelectorAll?.('[data-agy-max-aux-host]') || []) host.removeAttribute?.('data-agy-max-aux-host');
        for (const controller of pluginControllers.values()) { try { controller.dispose?.(); } catch {} }
        pluginControllers.clear();
        try { mobileLinkController?.dispose?.(); } catch {}
        mobileLinkController = null;
        try { globalThis.__agyMobileAdapter?.dispose?.(); } catch {}
        panels?.dispose(); adapter.dispose?.(); densityStyle.remove(); document.documentElement.removeAttribute('data-agy-account-switcher'); document.documentElement.removeAttribute('data-agy-update-available'); listeners.clear();
        for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error('已断开')); } pending.clear();
        delete globalThis.__agyPowertools; delete globalThis.__agyPowertoolsReceive;
      }
    };
    // Generic surface for module client code: state reads, DOM roots and settings changes.
    moduleKit = {
      R, h, t, uiText, toTw, hasMod, adapter, request, emit, useRevision,
      getService: moduleService,
      options: () => options,
      notify: () => notify,
      currentId,
      stateForConversation,
      isExecActive,
      changeSettings,
      openManagementTab,
      writeClipboardText,
      renderRoot,
      rootsGet: key => roots.get(key),
      rootsEntries: () => [...roots.entries()],
      dropRoot: key => {
        const entry = roots.get(key);
        if (!entry) return false;
        entry.root.unmount(); entry.mount.remove(); roots.delete(key);
        return true;
      },
      dropRoots: kinds => {
        const set = new Set([].concat(kinds || []));
        for (const [key, entry] of roots) {
          if (!set.has(entry.kind)) continue;
          entry.root.unmount(); entry.mount.remove(); roots.delete(key);
        }
      },
      turnFor,
      findResponseActionRow,
      isTurnRunning: () => isTurnRunning(),
      isMac,
      getPanels: () => panels,
      navigateToConversation: (newId, projectId = '') => navigateToConversation(newId, projectId),
      copyConversationMarkdown: (id, opts) => copyConversationMarkdown(id, opts),
      branchAndNavigate,
      refresh: () => refresh(),
      mount: () => { try { mount(); } catch {} },
      zhCount,
      currentState: () => state?.conversationId === currentId() ? state : null,
      latestState: () => state || lastConversation,
      isSwitchingAccount: () => switchingInProgress,
      remount: () => { try { mount(); } catch {} },
      panelsKit: panels?.pluginKit || null,
      afterDashboard: data => { globalThis.__agyModuleBus?.runHookSync?.('dashboard.updated', null, { kit: moduleKit, data }); emit(); }
    };
    globalThis.__agyModuleBus?.runHookSync?.('host.ready', null, { kit: moduleKit });
    applyOptions();
    mount(); void refresh();
  }
})();
