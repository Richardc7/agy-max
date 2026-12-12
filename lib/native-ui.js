(() => {
  const version = '1.5.1';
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
    const roots = new Map(), pending = new Map(), changedLabels = new Map(), goalKeys = new WeakMap(), quotaRingKeys = new WeakMap();
    const rpcInstanceId = `${buildHash || 'dev'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let sequence = 0, state = null, lastId = '', busy = false, disposed = false;
    let notify = null;
    const defaults = globalThis.__agyNativeDefaults;
    const userBubblePresets = { accent: 'var(--primary)', slate: '#52647A', ocean: '#2F6FB8', sage: '#3D7A64', sand: '#9A6B3C', plum: '#6F5A8E' };
    let options = { ...defaults,...globalThis.__agyInitialSettings }, settingsLoaded = false;
    const t = text => typeof text === 'string' ? ((hasMod('i18n') && globalThis.__agyI18n?.t(text, options.language)) || text) : text;
    const toTw = value => options.language === 'zh-TW' && typeof globalThis.__agyToZhTw === 'function' ? globalThis.__agyToZhTw(value) : value;
    const uiText = (zh, en) => hasMod('i18n') && globalThis.__agyI18n?.uiText ? globalThis.__agyI18n.uiText(zh, en, options.language) : (['en', 'ja'].includes(options.language) ? en : options.language === 'yue' ? (globalThis.__agyToZhTw?.(zh) || zh) : toTw(zh));
    let localizer = globalThis.__agyLocalization;
    const listeners = new Set(); let revision = 0, dashboard = null, account = null, accountFetchedAt = 0, estimates = [], lastConversation = null, lastAccountAt = 0, loadingDashboard = null, pageInstalled = false;
    let accountsState = null, loadingAccounts = null, requestedTab = '', searchFocusCounter = 0, pendingTurnJump = null;
    let proxyStatus = null, loadingProxyStatus = null, proxyBannerCleanup = null, dismissedProxyBannerKey = '', proxyBannerKey = '', proxyBannerMode = 'prompt', proxyBannerMessage = '';
    const DEFAULT_CLIENT_MODULES = ['telemetry', 'chat-flow', 'workspace-nav', 'i18n', 'memory-guard'];
    let installedModules = new Set(Array.isArray(globalThis.__agyInstalledModules) ? globalThis.__agyInstalledModules : DEFAULT_CLIENT_MODULES);
    let modulesCatalog = Array.isArray(globalThis.__agyInitialModulesCatalog) ? globalThis.__agyInitialModulesCatalog : null;
    let loadingModules = null;
    const hasMod = id => installedModules.has(id);
    let subagentList = [], subagentStats = new Map(), lastSubagentKey = '', loadingSubagents = null;
    const gitSnapshots = new Map();
    let lastGitPollAt = 0, loadingGitKey = '';
    const goalOverrides = new Map();
    let editingGoalConversationId = '';
    let sidebarFocusOpen = false;
    let priorityMenuOpen = false;
    let priorityHostHydrated = Boolean(globalThis.__agyInitialPriorityState && typeof globalThis.__agyInitialPriorityState === 'object');
    const PRIORITY_STORAGE_KEY = 'agy-powertools:priority-state-v1';
    const PRIORITY_WINDOW_MS = {
      '15m': 15 * 60 * 1000,
      '1h': 60 * 60 * 1000,
      '6h': 6 * 60 * 60 * 1000,
      '24h': 24 * 60 * 60 * 1000,
      '3d': 3 * 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      'all': Number.POSITIVE_INFINITY
    };
    const priorityLedger = new Map();
    let prioritySnapshot = { items: [], running: [], unread: [] };
    function hydratePriorityPayload(payload, { allowOpen = true } = {}) {
      if (!payload || typeof payload !== 'object') return false;
      let changed = false;
      if (allowOpen && typeof payload.open === 'boolean' && sidebarFocusOpen !== payload.open) {
        sidebarFocusOpen = payload.open;
        changed = true;
      }
      if (Array.isArray(payload.entries)) {
        for (const pair of payload.entries.slice(-100)) {
          if (!Array.isArray(pair) || pair.length < 2) continue;
          const [id, entry] = pair;
          if (typeof id === 'string' && ['waiting', 'active', 'unread', 'idle'].includes(entry?.attentionState) && !priorityLedger.has(id)) {
            priorityLedger.set(id, entry);
            changed = true;
          }
        }
      }
      return changed;
    }
    hydratePriorityPayload(globalThis.__agyInitialPriorityState, { allowOpen: true });
    try {
      const localSaved = JSON.parse(globalThis.localStorage?.getItem(PRIORITY_STORAGE_KEY) || '{}');
      hydratePriorityPayload(localSaved, { allowOpen: !priorityHostHydrated });
    } catch {}
    function persistPriorityState() {
      const serialized = { open: Boolean(sidebarFocusOpen), entries: [...priorityLedger].slice(-100) };
      try {
        globalThis.localStorage?.setItem(PRIORITY_STORAGE_KEY, JSON.stringify(serialized));
      } catch {}
      if (typeof globalThis.__agyPowertoolsHost === 'function') {
        void request('priority.save', serialized).catch(() => {});
      }
    }
    let liveAgentTimer = null;
    const stopAgentStateWatch = adapter.onAgentStateChange?.(() => {
      if (disposed || liveAgentTimer) return;
      liveAgentTimer = setTimeout(() => {
        liveAgentTimer = null;
        if (!disposed) void refresh();
      }, 60);
    });
    const stopGoalDetect = adapter.onGoalDetected?.((cid, detected) => {
      if (!cid || !detected) return;
      goalOverrides.set(cid, detected);
      if (detected.status === 'paused' && detected.optimistic) {
        void updateConversationGoalStatus(cid, 'paused');
        return;
      }
      mount(); emit();
    });
    const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };
    const useRevision = () => R.useSyncExternalStore ? R.useSyncExternalStore(subscribe, () => revision) : revision;
    const emit = () => { revision++; for (const listener of listeners) listener(); };
    let renderError='';
    const curPathKey=()=>typeof location==='object'?`${location.pathname||''}${location.search||''}`:'';
    const Boundary=R.Component?class extends R.Component{
      constructor(props){super(props);this.state={failed:false,pathKey:curPathKey()};}
      static getDerivedStateFromError(){return{failed:true};}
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
          h('span',null,options.language==='en'?'Antigravity Max needs an update':'Antigravity Max 需要更新'),
          h('button',{type:'button','data-testid':'agy-boundary-retry',onClick:()=>{renderError='';this.setState({failed:false,pathKey:curPathKey()});},style:{padding:'4px 10px',borderRadius:6,border:'1px solid var(--border)',background:'var(--secondary)',color:'var(--foreground)',fontSize:12,cursor:'pointer'}},uiText('重试','Retry')));
      }
    }:null;
    const signalController = new AbortController();
    if (typeof installSshCommandPaste === 'function') installSshCommandPaste(document, { enabled: () => options.enabled && hasMod('ssh-remote') && options.sshCommandPaste, text: uiText, saveHost: payload => request('ssh.saveConfigHost', payload), signal: signalController.signal });
    const densityStyle = document.createElement('style');
    densityStyle.dataset.agyDensityStyle = '';
    densityStyle.textContent = `
      html[data-agy-keep-outline] [data-testid="overview-panel-host"][style*="--overview-panel-reserve: 336px"],
      html[data-agy-keep-outline] [data-testid="overview-panel-host"][style*="--overview-panel-reserve:336px"],
      html[data-agy-keep-outline][data-agy-pin-overview] [data-testid="overview-panel-host"][style*="--overview-panel-reserve"]:not([style*="--overview-panel-reserve: 0"]):not([style*="--overview-panel-reserve:0"]){--conversation-nav-reserve:3.5rem}
      @media (max-width: 1120px){
        html[data-agy-pin-overview] [data-testid="overview-panel-host"][style*="--overview-panel-reserve"]:not([style*="--overview-panel-reserve: 0"]):not([style*="--overview-panel-reserve:0"]){--overview-panel-reserve:clamp(220px,28vw,320px)!important}
        html[data-agy-pin-overview] [data-testid="overview-panel-host-sibling"]{width:clamp(220px,28vw,320px)!important;max-width:clamp(220px,28vw,320px)!important}
      }
      .agy-overview-pin-btn{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;margin-right:2px;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground);opacity:.55;cursor:pointer;transition:background-color 140ms ease,color 140ms ease,opacity 140ms ease;outline:none}
      .agy-overview-pin-btn:hover{background:color-mix(in srgb,var(--foreground) 8%,transparent);color:var(--foreground)!important;opacity:1!important}
      .agy-overview-pin-btn:focus-visible{box-shadow:0 0 0 1.5px var(--border);opacity:1!important}
      .agy-overview-pin-btn[aria-pressed="true"]{color:var(--foreground);background:transparent;opacity:.85}
      .agy-overview-pin-btn[aria-pressed="true"]:hover{background:color-mix(in srgb,var(--foreground) 8%,transparent);color:var(--foreground)!important;opacity:1!important}
      .agy-overview-pin-btn svg{width:13px;height:13px;display:block;flex-shrink:0;transition:transform 140ms ease}
      @media(prefers-reduced-motion:reduce){.agy-overview-pin-btn,.agy-overview-pin-btn svg{transition:none}}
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
      html[data-agy-user-bubble] [data-testid="user-input-step"] .agy-user-bubble-frame{background:color-mix(in srgb,var(--agy-bubble-tint,var(--primary)) 26%,var(--border))!important}
      html[data-agy-user-bubble] [data-testid="user-input-step"] [data-testid="user-message-bubble"]{background:color-mix(in srgb,var(--agy-bubble-tint,var(--primary)) 11%,var(--card))!important}
      html.dark[data-agy-user-bubble] [data-testid="user-input-step"] .agy-user-bubble-frame{background:color-mix(in srgb,var(--agy-bubble-tint,var(--primary)) 38%,var(--border))!important}
      html.dark[data-agy-user-bubble] [data-testid="user-input-step"] [data-testid="user-message-bubble"]{background:color-mix(in srgb,var(--agy-bubble-tint,var(--primary)) 22%,var(--card))!important}
      html[data-agy-compact] [data-testid="agent-response"]{line-height:1.4}
      html[data-agy-compact] [data-testid="agent-response"] :is([data-markdown-root],p,li,pre,code,button,.text-base){line-height:1.4}
      html[data-agy-compact] [data-testid="agent-response"] :is(.text-sm,.text-compact){line-height:1.4}
      html[data-agy-compact] [data-testid="agent-response"] :is([data-testid="worked-for-collapsible"],[data-testid="agy-completion-tools-toggle"],[data-testid="tool-group-collapsible"],div.group.min-h-8){min-height:24px;padding-block:2px}
      html[data-agy-compact] [data-testid="agent-response"] [data-testid="cascade-system-message-toolbar"]{gap:4px}
      html[data-agy-compact] [data-testid="cascade-system-message-toolbar"]{line-height:1.4;gap:4px}
      html[data-agy-compact] [data-testid="cascade-system-message-toolbar"] :is([data-markdown-root],p,pre,code,button,.text-base){line-height:1.4}
      html[data-agy-compact] [data-testid="cascade-system-message-toolbar"] :is(p,ul,ol){margin-block:.35em}
      html[data-agy-compact] [data-testid="user-input-step"],html[data-agy-compact] [data-testid="user-input-step"] .text-base{line-height:1.4}
      /* Native markdown is a flex column. Keep one source of block spacing,
         including the host's important heading and divider margins. */
      html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root]{line-height:1.4;gap:0}
      html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] :is(p,ul,ol,blockquote){margin-block:0}
      html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] > :not(style) + :not(style){margin-block-start:8px}
      html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] :is(h1,h2,h3,h4,h5,h6){line-height:1.4}
      html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] li{margin-block:2px}
      html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] :is(li,blockquote) > :not(style) + :not(style){margin-block-start:6px}
      /* Important native utilities live in a cascade layer. An earlier host
         layer is required to override them, regardless of specificity. */
      @layer theme {
        html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] :is(h1,h2,h3,h4,h5,h6){margin-block:12px 0!important}
        html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] blockquote > :first-child{margin-block-start:0!important}
        html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] hr{margin-block:12px!important}
        html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] hr + :not(style){margin-block-start:0!important}
        html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] > :first-child,html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] > style + :not(style){margin-block-start:0!important}
        html[data-agy-compact] [data-testid="agent-response"] [data-markdown-root] > :last-child{margin-block-end:0!important}
      }
      html[data-agy-compact] [data-testid="user-input-step"]{padding-top:.75rem}
      html[data-agy-compact] [data-agy-powertools-root="completion"]{margin-block:.125rem}
      [data-testid="user-input-step"][data-agy-editing-target]{align-items:stretch!important}
      [data-testid="user-input-step"][data-agy-editing-target] > :not([data-agy-editor-slot]){display:none!important}
      [data-agy-editor-slot]{width:100%}
      [data-testid="user-message-content"][data-agy-expanded]{max-height:none!important;-webkit-mask-image:none!important;mask-image:none!important}
      [data-agy-powertools-root="user-fold"]:empty{display:none}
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
        .agy-composer-under-strip [data-testid="agy-git-status-trigger"] .agy-git-branch-label{display:none}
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
      @container agy-under-strip (max-width: 220px){
        .agy-composer-under-strip [data-testid="agy-git-status-trigger"] .agy-git-stats-label{display:none}
      }
      @container input-footer (max-width: 500px){
        [data-testid="agy-subagent-speed-stats-trigger"]{width:28px;min-width:28px;padding-inline:0;gap:0;justify-content:center}
        [data-testid="agy-subagent-speed-stats-trigger"] .agy-composer-label{display:none}
      }
      @container input-footer (max-width: 400px){
        [data-testid="agy-subagent-context-ring-trigger"]{width:28px;min-width:28px;padding-inline:0;gap:0;justify-content:center}
        [data-testid="agy-subagent-context-ring-trigger"] .agy-composer-label{display:none}
      }
      .agy-git-diff-box{margin:4px 0 6px;border-radius:7px;border:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 55%,var(--background));overflow:auto;max-height:220px;font-family:var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11px;line-height:1.45}
      .agy-git-diff-line{padding:0 8px;white-space:pre;min-width:max-content}
      .agy-git-diff-line[data-kind=add]{background:color-mix(in srgb,var(--success) 14%,transparent);color:color-mix(in srgb,var(--success) 82%,var(--foreground))}
      .agy-git-diff-line[data-kind=del]{background:color-mix(in srgb,var(--error) 14%,transparent);color:color-mix(in srgb,var(--error) 82%,var(--foreground))}
      .agy-git-diff-line[data-kind=hunk]{background:color-mix(in srgb,var(--primary) 10%,transparent);color:var(--muted-foreground)}
      .agy-goal-bar{margin:0 2px 6px;padding:6px 8px 6px 12px;border-radius:12px;border:1px solid var(--border);background:var(--card,var(--background));box-shadow:0 1px 2px rgba(0,0,0,.04);display:flex;align-items:center;gap:8px;font-size:12px;line-height:1.35;color:var(--foreground);min-width:0;overflow:hidden;transition:border-color 140ms ease,background-color 140ms ease;animation:agy-soft-in 140ms ease-out both}
      .agy-goal-bar:not(.agy-goal-deck):hover{border-color:color-mix(in srgb,var(--foreground) 18%,var(--border));background:color-mix(in srgb,var(--secondary) 32%,var(--card,var(--background)))}
      .agy-goal-bar:not(.agy-goal-deck) > *{white-space:nowrap}
      .agy-goal-bar[data-paused=true]:not(.agy-goal-deck){border-color:color-mix(in srgb,var(--warning,#f59e0b) 34%,var(--border))}
      .agy-goal-status-pill{display:inline-flex;align-items:center;gap:6px;padding:0;border:0;background:transparent;font-size:11.5px;font-weight:500;color:var(--muted-foreground);flex-shrink:0}
      .agy-goal-status-pill[data-paused=true]{color:color-mix(in srgb,var(--warning,#f59e0b) 88%,var(--foreground))}
      .agy-goal-sep{width:1px;height:12px;background:var(--border);opacity:.85;flex-shrink:0}
      .agy-goal-pulse-dot{width:6px;height:6px;border-radius:9999px;background:var(--success,#10b981);box-shadow:0 0 0 3px color-mix(in srgb,var(--success,#10b981) 16%,transparent);flex-shrink:0}
      .agy-goal-pulse-dot[data-paused=true]{background:var(--warning,#f59e0b);box-shadow:none}
      .agy-goal-meta-pill{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:6px;font-size:11px;background:color-mix(in srgb,var(--secondary) 64%,transparent);border:0;color:var(--muted-foreground);flex-shrink:0}
      .agy-goal-timer{font-size:11.5px;color:var(--muted-foreground);flex-shrink:0}
      .agy-goal-btn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground);cursor:pointer;transition:background 120ms ease,color 120ms ease;flex-shrink:0}
      .agy-goal-btn:hover,.agy-goal-btn:focus-visible{background:var(--secondary);color:var(--foreground);outline:none}
      .agy-goal-resume-btn{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border-radius:6px;border:1px solid color-mix(in srgb,var(--warning,#f59e0b) 36%,var(--border));background:color-mix(in srgb,var(--warning,#f59e0b) 10%,transparent);color:color-mix(in srgb,var(--warning,#f59e0b) 88%,var(--foreground));font:inherit;font-size:11.5px;font-weight:500;cursor:pointer;transition:background 120ms ease;flex-shrink:0}
      .agy-goal-resume-btn:hover,.agy-goal-resume-btn:focus-visible{background:color-mix(in srgb,var(--warning,#f59e0b) 18%,transparent);outline:none}
      .agy-goal-bar.agy-goal-deck{margin:0 2px 8px;padding:0;border-radius:14px;border:1px solid var(--border);background:var(--card,var(--background));box-shadow:0 6px 24px rgba(0,0,0,.08),0 1px 2px rgba(0,0,0,.04);display:flex;flex-direction:column;align-items:stretch;gap:0;max-height:min(500px,64vh);overflow:hidden}
      .agy-goal-deck-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid color-mix(in srgb,var(--border) 68%,transparent);background:transparent;flex-shrink:0;white-space:nowrap}
      .agy-goal-deck-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:12px 14px;display:flex;flex-direction:column;gap:12px;scrollbar-width:thin}
      .agy-goal-deck-body > *{flex-shrink:0}
      .agy-goal-field-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;font-weight:500;color:var(--muted-foreground);margin-bottom:6px;white-space:nowrap}
      .agy-goal-textarea-wrap{border-radius:10px;border:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 32%,var(--background));overflow:hidden;transition:border-color 140ms ease,background-color 140ms ease,box-shadow 140ms ease}
      .agy-goal-textarea-wrap:focus-within{border-color:color-mix(in srgb,var(--foreground) 32%,var(--border));background:var(--background);box-shadow:0 0 0 2px color-mix(in srgb,var(--foreground) 6%,transparent)}
      .agy-goal-textarea,.agy-goal-textarea:focus,.agy-goal-textarea:focus-visible{display:block;width:100%;min-height:76px;max-height:150px;padding:10px 12px;border:0!important;outline:none!important;box-shadow:none!important;-webkit-appearance:none;resize:none;background:transparent;color:var(--foreground);font:inherit;font-size:12.5px;line-height:1.55;box-sizing:border-box}
      .agy-goal-checklist-box{border-radius:10px;border:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 28%,var(--background));padding:8px 11px;display:flex;flex-direction:column;gap:5px}
      .agy-goal-check-row{display:flex;align-items:center;gap:7px;min-width:0;padding:2px 0;font-size:12px;color:var(--foreground)}
      .agy-goal-check-row[data-done=true] .agy-goal-check-text{color:var(--muted-foreground);text-decoration:line-through}
      .agy-goal-checkbox{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;padding:0;border-radius:4px;border:1px solid color-mix(in srgb,var(--muted-foreground) 48%,var(--border));background:var(--background);color:transparent;cursor:pointer;font-size:10px;font-weight:700;line-height:1;flex-shrink:0;transition:all 110ms ease}
      .agy-goal-checkbox[data-checked=true]{background:color-mix(in srgb,var(--success,#10b981) 16%,var(--background));border-color:var(--success,#10b981);color:var(--success,#10b981)}
      .agy-goal-check-del{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;border:0;border-radius:4px;background:transparent;color:var(--muted-foreground);opacity:.6;cursor:pointer;flex-shrink:0}
      .agy-goal-check-del:hover{opacity:1;background:var(--secondary);color:var(--error,#ef4444)}
      .agy-goal-check-add{display:flex;align-items:center;gap:6px}
      .agy-goal-check-row + .agy-goal-check-add{padding-top:5px;margin-top:2px;border-top:1px dashed color-mix(in srgb,var(--border) 75%,transparent)}
      .agy-goal-check-input,.agy-goal-check-input:focus,.agy-goal-check-input:focus-visible{flex:1;min-width:0;border:0!important;outline:none!important;box-shadow:none!important;background:transparent;color:var(--foreground);font:inherit;font-size:12px;padding:3px 2px}
      .agy-goal-check-input:focus-visible{outline:2px solid var(--primary,currentColor)!important;outline-offset:1px;border-radius:3px}
      .agy-goal-chips{display:flex;flex-wrap:wrap;gap:6px}
      .agy-goal-chip{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:8px;border:1px solid var(--border);background:transparent;color:var(--muted-foreground);font:inherit;font-size:11.5px;line-height:1.3;white-space:nowrap;flex-shrink:0;cursor:pointer;transition:background-color 110ms ease,border-color 110ms ease,color 110ms ease}
      .agy-goal-chip:hover,.agy-goal-chip:focus-visible{background:var(--secondary);color:var(--foreground);outline:none}
      .agy-goal-chip[aria-pressed="true"]{background:color-mix(in srgb,var(--foreground) 8%,var(--background));border-color:color-mix(in srgb,var(--foreground) 24%,var(--border));color:var(--foreground);font-weight:500}
      .agy-goal-deck-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:9px 14px;border-top:1px solid color-mix(in srgb,var(--border) 68%,transparent);background:transparent;flex-shrink:0}
      .agy-goal-danger-btn{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 8px;border:0;border-radius:7px;background:transparent;color:var(--muted-foreground);font:inherit;font-size:12px;font-weight:500;white-space:nowrap;flex-shrink:0;cursor:pointer;transition:background-color 110ms ease,color 110ms ease}
      .agy-goal-danger-btn:hover,.agy-goal-danger-btn:focus-visible{background:color-mix(in srgb,var(--error,#ef4444) 10%,transparent);color:var(--error,#ef4444);outline:none}
      .agy-goal-action-btn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--border);background:transparent;color:var(--foreground);font:inherit;font-size:12px;font-weight:500;white-space:nowrap;flex-shrink:0;cursor:pointer;transition:background-color 110ms ease}
      .agy-goal-action-btn:hover:not(:disabled),.agy-goal-action-btn:focus-visible:not(:disabled){background:var(--secondary);outline:none}
      .agy-goal-action-btn:disabled{opacity:.42;cursor:default}
      .agy-goal-save-btn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 12px;border-radius:8px;border:0;background:var(--foreground);color:var(--background);font:inherit;font-size:12px;font-weight:500;white-space:nowrap;flex-shrink:0;cursor:pointer;transition:opacity 110ms ease}
      .agy-goal-save-btn:hover:not(:disabled),.agy-goal-save-btn:focus-visible:not(:disabled){opacity:.88;outline:none}
      .agy-goal-save-btn:disabled{background:var(--secondary);color:var(--muted-foreground);opacity:.72;cursor:default}
      @keyframes agy-spin{to{transform:rotate(360deg)}}
      [data-testid="agy-new-chat-aux-toggle"]{-webkit-app-region:no-drag;app-region:no-drag}
      .agy-bell-btn{-webkit-app-region:no-drag;app-region:no-drag;position:relative;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--secondary-foreground);cursor:pointer;transition:background 120ms ease,color 120ms ease;flex-shrink:0}
      .agy-bell-btn:hover,.agy-bell-btn:focus-visible{background:var(--sidebar-muted,var(--secondary));color:var(--foreground);outline:none}
      .agy-bell-btn[data-active=true]{background:color-mix(in srgb,var(--primary) 15%,transparent);color:var(--primary)}
      .agy-bell-dot{position:absolute;top:4px;right:4px;width:6px;height:6px;border-radius:9999px;background:var(--primary);box-shadow:0 0 0 1.5px var(--background)}
      .agy-priority-panel{padding:6px 8px 8px;margin:2px 0 4px;border-bottom:1px solid var(--border);display:flex;flex-direction:column;gap:4px}
      .agy-priority-head{position:relative;display:flex;align-items:center;justify-content:space-between;gap:6px;padding:2px 4px 2px 6px;font-size:11.5px;font-weight:500;color:var(--muted-foreground);user-select:none}
      .agy-priority-opt-btn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground);cursor:pointer;transition:background 120ms ease,color 120ms ease;flex-shrink:0;overflow:hidden}
      .agy-priority-opt-btn:hover,.agy-priority-opt-btn:focus-visible,.agy-priority-opt-btn[data-open=true]{background:var(--sidebar-muted,var(--secondary));color:var(--foreground);outline:none}
      .agy-priority-menu{position:absolute;top:calc(100% + 4px);right:2px;min-width:228px;padding:6px;border-radius:10px;border:1px solid var(--border);background:var(--popover,var(--card));color:var(--foreground);box-shadow:0 10px 28px rgba(0,0,0,.18);z-index:90;display:flex;flex-direction:column;gap:4px;animation:agy-soft-in 110ms ease-out both}
      .agy-priority-menu-sec{display:flex;flex-direction:column;gap:4px;padding:2px 4px}
      .agy-priority-menu-label{font-size:11px;font-weight:500;color:var(--muted-foreground)}
      .agy-priority-pills{display:flex;flex-wrap:wrap;gap:4px}
      .agy-priority-pill{padding:3px 7px;border-radius:6px;border:1px solid var(--border);background:transparent;color:var(--muted-foreground);font:inherit;font-size:11px;line-height:1.3;cursor:pointer;transition:background 110ms ease,color 110ms ease,border-color 110ms ease}
      .agy-priority-pill:hover,.agy-priority-pill:focus-visible{background:var(--sidebar-muted,var(--secondary));color:var(--foreground);outline:none}
      .agy-priority-pill[aria-pressed="true"]{background:color-mix(in srgb,var(--primary) 15%,var(--sidebar-muted,var(--secondary)));border-color:color-mix(in srgb,var(--primary) 42%,var(--border));color:var(--foreground);font-weight:600}
      .agy-priority-sep{height:1px;margin:2px 2px;background:var(--border)}
      .agy-priority-menu-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:7px;background:transparent;color:var(--foreground);font:inherit;font-size:12px;text-align:left;cursor:pointer;transition:background 110ms ease}
      .agy-priority-menu-item:hover:not(:disabled),.agy-priority-menu-item:focus-visible:not(:disabled){background:var(--sidebar-muted,var(--secondary));outline:none}
      .agy-priority-menu-item:disabled{opacity:.42;cursor:default}
      .agy-ctx-submenu{position:fixed;z-index:10000;min-width:192px;max-width:256px;max-height:288px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:4px;border-radius:10px;border:1px solid var(--border);background:var(--popover,var(--card));color:var(--foreground);box-shadow:0 12px 32px rgba(0,0,0,.22);backdrop-filter:blur(16px);display:flex;flex-direction:column;gap:1px;animation:agy-soft-in 90ms ease-out both}
      .agy-ctx-submenu-item{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:6px 8px;border:0;border-radius:6px;background:transparent;color:var(--foreground);font:inherit;font-size:13px;line-height:18px;text-align:left;cursor:pointer;white-space:nowrap;transition:background 90ms ease}
      .agy-ctx-submenu-item:hover,.agy-ctx-submenu-item:focus-visible{background:var(--sidebar-muted,var(--secondary));outline:none}
      .agy-ctx-rename{display:flex;flex-direction:column;gap:8px;padding:6px}
      .agy-ctx-rename-input{width:100%;box-sizing:border-box;padding:5px 8px;border-radius:6px;border:1px solid var(--border);background:var(--background,transparent);color:var(--foreground);font:inherit;font-size:12.5px;line-height:18px;outline:none}
      .agy-ctx-rename-input:focus{border-color:var(--primary)}
      .agy-ctx-rename-actions{display:flex;justify-content:flex-end;gap:6px}
      .agy-ctx-rename-btn{padding:4px 10px;border-radius:6px;border:1px solid var(--border);background:transparent;color:var(--foreground);font:inherit;font-size:12px;cursor:pointer}
      .agy-ctx-rename-btn[data-primary="true"]{background:var(--primary);border-color:var(--primary);color:var(--primary-foreground,#fff);font-weight:500}
      .agy-priority-list{--agy-priority-row-height:67px;max-block-size:min(calc(var(--agy-priority-visible-rows,5) * var(--agy-priority-row-height)),36vh);overflow-y:auto;overscroll-behavior-y:contain;scrollbar-width:thin}
      .agy-priority-list:focus-visible{outline:1px solid var(--primary);outline-offset:-1px;border-radius:9px}
      .agy-priority-item{box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:3px;width:100%;height:var(--agy-priority-row-height);padding:7px 9px;border:0;border-radius:9px;background:transparent;color:var(--foreground);text-align:left;cursor:pointer;font:inherit;transition:background 120ms ease}
      .agy-priority-item:hover,.agy-priority-item:focus-visible{background:var(--sidebar-muted,var(--secondary));outline:none}
      .agy-priority-item[data-current=true]{background:var(--sidebar-muted,var(--secondary))}
      .agy-priority-row{display:flex;align-items:center;gap:6px;min-width:0;width:100%;line-height:18px}
      .agy-priority-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:500;color:var(--foreground)}
      .agy-priority-proj{max-width:86px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--muted-foreground);flex-shrink:0}
      .agy-priority-preview{font-size:11.5px;line-height:1.38;color:var(--muted-foreground);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
      .agy-priority-spinner{width:12px;height:12px;flex-shrink:0;animation:agy-spin 1.1s linear infinite;color:var(--muted-foreground)}
      @media(prefers-reduced-motion:reduce){.agy-priority-spinner{animation:none}}
      @container input-footer (max-width: 300px){
        [data-testid="agy-subagent-model-chip"]{display:none}
      }
      @container input-footer (max-width: 240px){
        [data-testid="agy-subagent-speed-stats-trigger"]{display:none}
      }
      html[data-agy-inline-images] .surface-composer-card .border-b.border-border:has(> [data-agy-inline-media-anchor="empty"]):not(:has(> :not([data-agy-inline-media-anchor]))){display:none!important}
      html[data-agy-inline-images] [data-testid="user-message-media-scroll"]:has([data-agy-inline-media-empty]){display:none!important}
      .agy-inline-img-chip{display:inline-flex;align-items:center;gap:4px;vertical-align:-0.2em;margin:0 2px;padding:1px 6px 1px 2px;height:21px;border-radius:5px;border:1px solid color-mix(in srgb,var(--border) 92%,transparent);background:var(--card,var(--secondary));color:var(--foreground);font-size:12px;font-weight:450;line-height:1.25;cursor:pointer;user-select:none;transition:border-color 120ms ease,background 120ms ease}
      .agy-inline-img-chip:hover{border-color:color-mix(in srgb,var(--foreground) 32%,var(--border));background:var(--secondary,var(--muted))}
      .agy-inline-img-thumb{width:15px;height:15px;border-radius:3px;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;background:var(--muted);color:var(--muted-foreground)}
      .agy-inline-img-thumb-img{width:100%;height:100%;object-fit:cover;display:block}
      .agy-inline-img-label{white-space:nowrap;font-variant-numeric:tabular-nums}
      .agy-inline-img-hover{position:fixed;z-index:2147483000;pointer-events:none;padding:4px;border-radius:8px;border:1px solid var(--border);background:var(--popover,var(--card));box-shadow:0 10px 28px rgba(0,0,0,.22);max-width:256px}
      .agy-inline-img-hover-img{display:block;max-width:240px;max-height:180px;width:auto;height:auto;object-fit:contain;border-radius:5px;background:var(--muted)}
      .agy-inline-img-hover-caption{display:flex;align-items:center;gap:6px;padding:4px 2px 1px;font-size:11px;line-height:1.3;color:var(--muted-foreground);max-width:240px}
      .agy-inline-img-hover-num{font-weight:600;color:var(--foreground);flex-shrink:0}
      .agy-inline-img-hover-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .agy-inline-img-lightbox{position:fixed;inset:0;z-index:2147483001;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;padding:24px}
      .agy-inline-img-lightbox-inner{display:flex;flex-direction:column;align-items:center;gap:10px;max-width:92vw;max-height:92vh}
      .agy-inline-img-lightbox-bar{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;color:#fff;font-size:13px}
      .agy-inline-img-lightbox-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.92}
      .agy-inline-img-lightbox-close{border:0;background:rgba(255,255,255,.14);color:#fff;width:28px;height:28px;border-radius:999px;font-size:18px;line-height:1;cursor:pointer}
      .agy-inline-img-lightbox-close:hover{background:rgba(255,255,255,.26)}
      .agy-inline-img-lightbox-img{max-width:88vw;max-height:78vh;object-fit:contain;border-radius:8px;box-shadow:0 16px 48px rgba(0,0,0,.45)}
      .agy-inline-img-lightbox-nav{display:flex;align-items:center;gap:12px;color:#fff;font-size:12px}
      .agy-inline-img-lightbox-btn{border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.12);color:#fff;padding:4px 10px;border-radius:6px;cursor:pointer}
      .agy-inline-img-lightbox-btn:hover{background:rgba(255,255,255,.24)}
    `;
    document.head.append(densityStyle);
    const request = (method, payload, explicitTimeoutMs) => new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeoutOverride = typeof explicitTimeoutMs === 'object' && explicitTimeoutMs !== null
        ? explicitTimeoutMs.timeoutMs
        : explicitTimeoutMs;
      const timeoutMs = Number.isFinite(timeoutOverride) && timeoutOverride > 0
        ? timeoutOverride
        : method === 'sshProject.transfer' ? 120000
        : (method === 'modules.installRecommended' || method === 'modules.updateAll' || method === 'modules.importOffline') ? 900000
        : (method === 'modules.install' || method === 'modules.update') ? 240000
        : (method === 'update.install' || (typeof method === 'string' && method.startsWith('docCompact.'))) ? 60000
        : (method === 'dashboard' || method === 'pricing.refresh' || method === 'sessions.markdown' || (typeof method === 'string' && method.startsWith('sshProject.'))) ? 35000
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
    let chatTree = null, sidebarDrawers = null, liveBurn = null;
    const pluginControllers = new Map();
    // USD->CNY for estimated costs; fetched only when CNY display is on, 6.7 until the live rate arrives.
    let fxRate = null, fxLoading = false;
    const cnyRate = () => fxRate ?? 6.7;
    const ensureFxRate = () => {
      if (fxRate != null || fxLoading || options.currency !== 'CNY' || !hasMod('telemetry')) return;
      fxLoading = true;
      void Promise.resolve().then(() => request('pricing.fxRate')).then(r => {
        const v = Number(r?.rate);
        if (v >= 3 && v <= 15) { fxRate = v; emit(); }
      }).catch(() => {}).finally(() => { fxLoading = false; });
    };
    const applyOptions=()=>{ensureFxRate();const cf=hasMod('chat-flow'),wn=hasMod('workspace-nav'),sr=hasMod('ssh-remote'),tel=hasMod('telemetry');if(!options.enabled||!cf||!options.messageEdit){if(adapter.pendingEdit)adapter.cancelEdit?.();adapter.clearSuspendedEdits?.();}if(!options.enabled||!wn||!options.fileContextMenu)closeFileContextMenu();if(!options.enabled||!cf||!options.goalBar)editingGoalConversationId='';if(!options.enabled||!wn||!options.sidebarFocusBell)sidebarFocusOpen=false;auxFileTree?.sync?.({enabled:Boolean(options.enabled&&wn&&options.auxFileTree)});sidebarDrawers?.sync?.({enabled:Boolean(options.enabled&&wn&&options.sidebarDrawerCards!==false)});sshProjectsUi?.sync?.({enabled:Boolean(options.enabled&&sr)});chatTree?.sync?.({enabled:Boolean(options.enabled&&cf),moveEnabled:Boolean(options.enabled&&cf&&options.conversationMove),btwEnabled:Boolean(options.enabled&&cf&&options.btwSubtree)});adapter.setEnabled?.(options.enabled);adapter.setStageUpdates?.(cf&&options.stageUpdates);adapter.setGoalBar?.(cf&&options.goalBar);adapter.setPrefixLock?.(Boolean(options.enabled&&cf&&options.prefixLock!==false));adapter.setCacheKeepAlive?.(Boolean(options.enabled&&tel&&options.cacheKeepAlive));adapter.setInlineImages?.(cf&&options.inlineImages);adapter.setImageCompact?.(cf&&tel&&options.imageCompact!==false);adapter.setDocCompact?.(cf&&options.docCompact!==false);adapter.setInlineImagesLanguage?.(options.language);globalThis.__agyLongPaste?.setOptions?.({mode:options.enabled&&cf?(options.longPasteMode??'chip'):'off',threshold:options.longPasteThreshold,language:options.language,active:Boolean(options.enabled&&cf),messageEdit:Boolean(options.messageEdit),docCompact:Boolean(options.enabled&&cf&&options.docCompact!==false),request,notify});adapter.setContextLimit?.(cf?options.contextLimit:0);adapter.setSidebarProjectLimit?.(wn?options.sidebarProjectLimit:0);adapter.setSidebarProjectPin?.(wn&&options.sidebarProjectPin);adapter.setSidebarEmptyProjects?.(Boolean(wn));
      globalThis.__agyHdImagePaste?.setOptions?.({enabled:options.enabled&&cf&&options.hdImagePaste===true,request,notify:details=>notify?.(details),uiText});
      globalThis.__agyQueueReorder?.setOptions?.({enabled:options.enabled&&cf&&options.queueReorder!==false,notify:details=>notify?.(details),uiText});
      globalThis.__agyReplyChips?.setOptions?.({enabled:Boolean(options.enabled&&cf),isTurnRunning:()=>isTurnRunning()});
      memoryGuard?.sync?.();
      liveBurn?.syncOptions?.();
      for (const controller of pluginControllers.values()) { try { controller.syncOptions?.(); } catch {} }
    };
    const changeSettings = async patch => {
      try {
        const proxyPatch = patch && typeof patch === 'object' && ('proxyEnabled' in patch || 'proxyUrl' in patch || 'proxyBypass' in patch || 'proxyForceHttp1' in patch);
        options = {...defaults,...await request('settings.set', { settings: patch })};
        applyOptions(); settingsError='';
        if (options.enabled && options.sidebarFocusBell) syncPriorityItems();
        mount();
        if (patch?.composerQuota && !account) {
          void refreshAccount(true).catch(() => {});
        }
        if (patch && 'autoCompactTokens' in patch) {
          checkAllAutoCompacts();
        }
        if (proxyPatch) {
          dismissedProxyBannerKey = '';
          void loadProxyStatus().catch(() => {});
        } else if (patch && ('enabled' in patch || 'language' in patch)) {
          syncProxyBanner();
        }
      }
      catch(error){settingsError=error.message;emit();return false;}
      emit();
      return true;
    };
    let loadingAccount, loadingAccountForced = false, switchingInProgress = false;
    const toResetMs = ts => ts && ts.seconds != null ? Number(ts.seconds) * 1000 + Math.floor((Number(ts.nanos) || 0) / 1e6) : null;
    const canRetrieveQuota = () => typeof adapter.retrieveUserQuotaSummary === 'function'
      || typeof adapter.service === 'function'
      || typeof adapter.cloudCodeService === 'function';
    function fetchUserQuotaSummary(force = false) {
      if (typeof adapter.retrieveUserQuotaSummary === 'function') {
        return adapter.retrieveUserQuotaSummary(Boolean(force));
      }
      let svc = null;
      if (typeof adapter.service === 'function') {
        try { svc = adapter.service(); } catch {}
      }
      if (typeof svc?.retrieveUserQuotaSummary === 'function') {
        return svc.retrieveUserQuotaSummary(force ? { forceRefresh: true } : {});
      }
      const cloudCode = typeof adapter.cloudCodeService === 'function' ? adapter.cloudCodeService() : null;
      if (typeof cloudCode?.retrieveUserQuotaSummary === 'function') {
        return cloudCode.retrieveUserQuotaSummary(Boolean(force));
      }
      throw new Error('Antigravity quota service is unavailable');
    }
    function refreshAccount(force = false){
      if(switchingInProgress || !canRetrieveQuota())return Promise.resolve();
      if(loadingAccount && (!force || loadingAccountForced))return loadingAccount;
      lastAccountAt=Date.now();
      loadingAccountForced = Boolean(force);
      const pending=Promise.resolve().then(()=>fetchUserQuotaSummary(force)).then(async reply=>{
        if(switchingInProgress)return { estimates };
        const response=reply?.response??(Array.isArray(reply?.groups)?reply:null);
        if(!response)throw new Error('Antigravity quota response is unavailable');
        account=response;accountFetchedAt=Date.now();mount();emit();
        const cap=adapter.capabilities?.()||{};
        const groups=(account?.groups||[]).map(g=>({displayName:g.displayName,buckets:(g.buckets||[]).map(b=>({bucketId:b.bucketId,window:b.window,disabled:b.disabled===true,remainingFraction:b.remaining?.case==='remainingFraction'?b.remaining.value:(typeof b.remainingFraction==='number'?b.remainingFraction:null),resetTimeMs:toResetMs(b.resetTime)??(Number.isFinite(b.resetTimeMs)?b.resetTimeMs:null)}))}));
        alertLowQuota(groups);
        return hasMod('telemetry') ? request('quota.observe',{groups,accountKey:cap.email||'',planKey:cap.planId||cap.plan||''}) : { estimates };
      }).then(reply=>{if(reply?.estimates){estimates=reply.estimates;emit();}}).finally(()=>{if(loadingAccount===pending){loadingAccount=null;loadingAccountForced=false;}});
      loadingAccount=pending;
      return pending;
    }
    function loadAccounts(){
      if(loadingAccounts)return loadingAccounts;
      loadingAccounts=request('accounts.list').then(next=>{accountsState=next;emit();return next;}).finally(()=>{loadingAccounts=null;});
      return loadingAccounts;
    }
    async function switchAccount(accountId){
      hideProxyBanner();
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
      await refreshAccount(true).catch(()=>{});
      const cap = adapter.capabilities?.() || {};
      const nextEmail = String(cap.email || '').trim().toLowerCase();
      const activeSynced = accountsState?.accounts?.find(a => a.id === accountsState.activeId);
      if (options.multiAccount && nextEmail && (!activeSynced || activeSynced.email.toLowerCase() !== nextEmail || !activeSynced.hasCredential)) {
        const synced = await request('accounts.syncActive', {
          snapshot: { email: cap.email, name: cap.name || '', avatarUrl: cap.avatarUrl || '', tier: cap.tier || { id: cap.planId || '', name: cap.plan || '' }, groups: [] }
        }).catch(() => null);
        if (synced?.accounts) { accountsState = synced; emit(); }
      }
      hideProxyBanner();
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
        await Promise.all([refreshAccount(true),loadDashboard(true).catch(()=>null)]);
        mount();emit();
        notify?.({
          title:t('刷新额度'),
          message:uiText('当前账号实时额度已刷新','Active account quota refreshed'),
          tag:'agy-account-quota-refresh'
        });
        return { activeId: accountsState?.activeId || '', accounts: accountsState?.accounts || [] };
      }
      if(isGlobal||isActive)await refreshAccount(true);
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
    function buildTurnZeroContextWindow(live) {
      if (!live || !Number.isSafeInteger(live.maxContextTokens) || live.maxContextTokens <= 0) return null;
      const usedTokens = Math.max(0, Number(live.estimatedTokensUsed) || 0);
      const maxTokens = live.maxContextTokens;
      if (usedTokens > maxTokens) return null;
      const pct = n => Number((n / maxTokens * 100).toFixed(1));
      const rawGroups = Array.isArray(live.tokenGroups) ? live.tokenGroups : [];
      const categories = [];
      let accounted = 0;
      for (let i = 0; i < rawGroups.length; i++) {
        const g = rawGroups[i];
        if (!g?.name || !Number.isSafeInteger(g.numTokens) || g.numTokens <= 0) continue;
        accounted += g.numTokens;
        categories.push({ key: `live-${i}`, label: g.name, tokens: g.numTokens, estimated: true, percent: pct(g.numTokens), tone: 'active' });
      }
      if (categories.length && accounted < usedTokens) {
        const rem = usedTokens - accounted;
        categories.push({ key: 'live-unspecified', label: 'Unspecified', tokens: rem, estimated: true, percent: pct(rem), tone: 'active' });
      } else if (!categories.length && usedTokens > 0) {
        categories.push({ key: 'input', label: '输入上下文', tokens: usedTokens, estimated: true, percent: pct(usedTokens), tone: 'active' });
      }
      const freeTokens = maxTokens - usedTokens;
      categories.push({ key: 'free', label: '剩余空间', tokens: freeTokens, percent: pct(freeTokens), tone: 'free' });
      return { usedTokens, maxTokens, reportedMaxTokens: maxTokens, estimatedUsedTokens: usedTokens, usedPercent: pct(usedTokens), freePercent: pct(freeTokens), categories, source: 'client-estimate', compactions: 0 };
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
    const stallTrack = new Map(), errorSeen = new Map(), lowQuotaAlerted = new Set();
    function updateStall(cid, ex) {
      const track = globalThis.__agyDashboard?.trackStall;
      if (!cid || !track) return;
      const { next, changed } = track(stallTrack.get(cid) || null, ex, isExecActive(ex));
      if (next) stallTrack.set(cid, next); else stallTrack.delete(cid);
      if (changed) emit();
    }
    function announceError(cid, ex) {
      const D = globalThis.__agyDashboard;
      const text = cid && D?.newErrorSince ? D.newErrorSince(errorSeen, cid, ex) : '';
      const c = text && notify ? D.classifyRetryReason?.(text) : null;
      if (c) notify({ title: uiText(`报错：${c.zh}`, `Error: ${c.en}`), message: uiText(c.tipZh, c.tipEn), tag: `agy-error-explain-${cid}` });
    }
    function alertLowQuota(groups) {
      if (!notify || !hasMod('telemetry') || !(options.lowQuotaAlertPercent > 0)) return;
      for (const a of globalThis.__agyAccounts?.lowQuotaAlerts?.(groups, options.lowQuotaAlertPercent, lowQuotaAlerted) || []) {
        const win = a.window === 'weekly' ? uiText('周限额', 'Weekly limit') : uiText('5 小时限额', '5-hour limit');
        const reset = formatCompactQuotaReset(a.resetTimeMs);
        notify({
          title: uiText(`${a.name} 额度只剩 ${a.percent}%`, `${a.name} quota at ${a.percent}%`),
          message: uiText(`${win}${reset ? `，${reset}重置` : ''}。可以先换别的模型，或把大任务放到重置之后。`, `${win}${reset ? `, resets in ${reset}` : ''}. Switch models or hold big tasks until the reset.`),
          tag: `agy-low-quota-${a.key}`
        });
      }
    }
    // The request does not wait for the toast hook; the result is shown once a toast can be raised.
    const clientVersionCheck = { tries: 0, atMs: 0, pending: false, result: null, shown: false };
    function checkClientVersionOnce() {
      if (!options.upgradeGuard || !hasMod('workspace-nav')) return;
      const st = clientVersionCheck;
      if (st.result) {
        if (!st.shown && notify) { st.shown = true; if (st.result.upgraded) showUpgradeToast(st.result.upgraded); }
        return;
      }
      if (st.pending || st.tries >= 3 || (st.tries && Date.now() - st.atMs < 60000)) return;
      st.pending = true; st.tries++; st.atMs = Date.now();
      const version = navigator.userAgent.match(/Antigravity\/([0-9.]+)/)?.[1] || '';
      void request('diagnostics.clientVersion', { version, auto: true }, 30000)
        .then(res => { if (res && !res.error) st.result = res; })
        .catch(() => {})
        .finally(() => { st.pending = false; });
    }
    function showUpgradeToast(up) {
      const lost = up.missingCount > 0;
      const counts = up.before
        ? uiText(`会话文件 ${up.before.files} → ${up.after.files}，会话目录 ${up.before.summaries ?? '-'} → ${up.after.summaries ?? '-'}。`, `Conversation files ${up.before.files} → ${up.after.files}, index ${up.before.summaries ?? '-'} → ${up.after.summaries ?? '-'}.`)
        : uiText('没有升级前的快照可比（守护刚装上），已为新版本拍下快照。', 'No pre-update snapshot to compare yet; a snapshot of the new version was taken.');
      const tail = lost
        ? uiText(`有 ${up.missingCount} 个会话文件不见了，到 Max →「诊断」页查看。`, `${up.missingCount} conversation files are gone; see Max → Diagnostics.`)
        : globalThis.__agyCompatibilityError ? uiText('插件有部分功能不兼容新版本，到「诊断」页查看。', 'Some plugin features are not compatible; see Diagnostics.') : '';
      notify({ title: uiText(`Antigravity 已从 ${up.from} 升级到 ${up.to}`, `Antigravity updated ${up.from} → ${up.to}`), message: `${counts}${tail}`, tag: 'agy-upgrade-guard' });
    }
    function proxyBannerIdentity(status) {
      if (!status) return '';
      return `${status.reason || ''}:${status.configuredUrl || status.activeUrl || ''}:${status.configuredForceHttp1 ? '1' : '0'}`;
    }
    function hideProxyBanner() {
      proxyBannerCleanup?.();
      proxyBannerCleanup = null;
      proxyBannerKey = '';
      proxyBannerMode = 'prompt';
      proxyBannerMessage = '';
    }
    function dismissProxyBanner() {
      if (proxyStatus) dismissedProxyBannerKey = proxyBannerIdentity(proxyStatus);
      hideProxyBanner();
    }
    async function testProxy(proxyUrl) {
      return request('proxy.test', { proxyUrl });
    }
    async function relaunchWithProxy({ force = false } = {}) {
      const res = await request('proxy.relaunch', { force: force === true });
      if (res?.ok && res?.relaunching) {
        switchingInProgress = true;
        hideProxyBanner();
      }
      return res;
    }
    function syncProxyBanner() {
      if (disposed || !options.enabled || !proxyStatus || !proxyStatus.mismatch || proxyStatus.canRelaunch === false || switchingInProgress || proxyStatus.relaunching) {
        hideProxyBanner();
        return;
      }
      const key = proxyBannerIdentity(proxyStatus);
      if (dismissedProxyBannerKey === key) {
        hideProxyBanner();
        return;
      }
      if (typeof document?.createElement !== 'function' || !document.body) return;
      if (proxyBannerKey !== key) {
        proxyBannerMode = 'prompt';
        proxyBannerMessage = '';
      }
      proxyBannerCleanup?.();
      proxyBannerCleanup = null;
      proxyBannerKey = key;

      const en = options.language === 'en';
      const urlText = proxyStatus.configuredDisplayUrl || proxyStatus.activeDisplayUrl || '';
      const host = document.createElement('div');
      host.dataset.agyPowertoolsRoot = 'proxy-prompt-banner';
      host.dataset.testid = 'agy-proxy-prompt-banner';
      host.setAttribute('role', 'status');
      host.setAttribute('style', 'position:fixed;right:18px;bottom:18px;z-index:9150;max-width:380px;padding:12px 14px;border-radius:12px;border:1px solid var(--border);background:var(--card);color:var(--foreground);box-shadow:0 10px 28px rgba(0,0,0,.22);display:flex;flex-direction:column;gap:10px;font-size:12px');

      const msgEl = document.createElement('div');
      msgEl.setAttribute('style', 'line-height:1.5;word-break:break-word');
      if (proxyBannerMode === 'relaunching') {
        msgEl.textContent = uiText('正在重启 Antigravity…', 'Relaunching Antigravity...');
      } else if (proxyBannerMode === 'confirm-running') {
        msgEl.textContent = uiText('当前会话仍有任务正在运行，现在重启会中断本轮生成。', 'A conversation turn is still running. Relaunching now will interrupt generation.');
      } else if (proxyBannerMode === 'unreachable' || proxyBannerMode === 'error') {
        msgEl.textContent = proxyBannerMessage || uiText('代理端口尚未监听，请先启动代理软件。', 'Proxy port is not listening. Start your proxy app first.');
      } else if (proxyStatus.reason === 'needs-disable') {
        msgEl.textContent = uiText('已关闭独立代理，当前窗口仍在使用旧代理，是否重启恢复直连？', 'Proxy was disabled, but this window is still using it. Relaunch to restore direct connection?');
      } else if (proxyStatus.reason === 'config-changed') {
        msgEl.textContent = uiText(`代理配置已变更（${urlText}），是否重启 Antigravity 生效？`, `Proxy settings changed (${urlText}). Relaunch Antigravity to apply?`);
      } else {
        msgEl.textContent = uiText(`已配置独立代理（${urlText}），当前窗口尚未开启，是否重启开启？`, `Proxy (${urlText}) is configured but not active in this window. Relaunch to enable?`);
      }

      const actions = document.createElement('div');
      actions.setAttribute('style', 'display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap');
      const makeBtn = (label, primary, testId, onClick) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = label;
        btn.dataset.testid = testId;
        btn.setAttribute('style', primary
          ? 'padding:5px 11px;border-radius:7px;border:1px solid transparent;background:var(--primary);color:var(--primary-foreground,#fff);cursor:pointer;font:inherit;font-weight:500'
          : 'padding:5px 10px;border-radius:7px;border:1px solid var(--border);background:var(--secondary);color:var(--foreground);cursor:pointer;font:inherit');
        btn.addEventListener('click', onClick);
        return btn;
      };

      const runRestart = async (force = false) => {
        if (!force && proxyBannerMode === 'prompt' && isTurnRunning()) {
          proxyBannerMode = 'confirm-running';
          syncProxyBanner();
          return;
        }
        proxyBannerMode = 'relaunching';
        syncProxyBanner();
        try {
          const res = await relaunchWithProxy({ force });
          if (res?.portUnreachable) {
            proxyBannerMode = 'unreachable';
            proxyBannerMessage = res.message || res.error || uiText('代理端口未监听，请先启动代理软件。', 'Proxy port is not listening.');
            syncProxyBanner();
          } else if (!res?.ok) {
            proxyBannerMode = 'error';
            proxyBannerMessage = res?.message || res?.error || uiText('重启失败，请稍后重试。', 'Failed to relaunch.');
            syncProxyBanner();
          }
        } catch (error) {
          proxyBannerMode = 'error';
          proxyBannerMessage = error?.message || uiText('重启失败，请稍后重试。', 'Failed to relaunch.');
          syncProxyBanner();
        }
      };

      if (proxyBannerMode === 'prompt') {
        const primaryLabel = proxyStatus.reason === 'needs-disable'
          ? uiText('立即重启恢复', 'Relaunch now')
          : proxyStatus.reason === 'config-changed'
            ? uiText('立即重启生效', 'Relaunch to apply')
            : uiText('立即重启开启', 'Relaunch to enable');
        actions.append(
          makeBtn(uiText('本次忽略', 'Ignore for now'), false, 'agy-proxy-banner-dismiss', () => dismissProxyBanner()),
          makeBtn(primaryLabel, true, 'agy-proxy-banner-relaunch', () => { void runRestart(false); })
        );
      } else if (proxyBannerMode === 'confirm-running') {
        actions.append(
          makeBtn(uiText('取消', 'Cancel'), false, 'agy-proxy-banner-cancel', () => { proxyBannerMode = 'prompt'; syncProxyBanner(); }),
          makeBtn(uiText('仍要重启', 'Relaunch anyway'), true, 'agy-proxy-banner-force', () => { void runRestart(false); })
        );
      } else if (proxyBannerMode === 'unreachable') {
        actions.append(
          makeBtn(uiText('忽略', 'Ignore'), false, 'agy-proxy-banner-dismiss', () => dismissProxyBanner()),
          makeBtn(uiText('重试', 'Retry'), false, 'agy-proxy-banner-retry', () => { void runRestart(false); }),
          makeBtn(uiText('仍要重启', 'Relaunch anyway'), true, 'agy-proxy-banner-force', () => { void runRestart(true); })
        );
      } else if (proxyBannerMode === 'error') {
        actions.append(
          makeBtn(uiText('忽略', 'Ignore'), false, 'agy-proxy-banner-dismiss', () => dismissProxyBanner()),
          makeBtn(uiText('重试', 'Retry'), true, 'agy-proxy-banner-retry', () => { void runRestart(false); })
        );
      }

      host.append(msgEl);
      if (proxyBannerMode !== 'relaunching') host.append(actions);
      document.body.append(host);
      proxyBannerCleanup = () => { host.remove(); };
    }
    function loadProxyStatus() {
      if (!hasMod('proxy')) return Promise.resolve(null);
      if (loadingProxyStatus) return loadingProxyStatus;
      loadingProxyStatus = request('proxy.status').then(next => {
        if (next && typeof next === 'object') {
          proxyStatus = next;
          syncProxyBanner();
          emit();
        }
        return next;
      }).finally(() => { loadingProxyStatus = null; });
      return loadingProxyStatus;
    }
    const syncClientModules = res => {
      if (res?.settings) options = { ...defaults, ...res.settings };
      if (Array.isArray(res?.modules)) {
        modulesCatalog = res.modules;
        const nextActive = res.modules.filter(m => m.active).map(m => m.id);
        installedModules = new Set(nextActive);
        globalThis.__agyModuleBus?.setActiveIds?.(nextActive);
      } else if (Array.isArray(res?.activeIds)) {
        installedModules = new Set(res.activeIds);
        globalThis.__agyModuleBus?.setActiveIds?.(res.activeIds);
      }
      ensureLiveBurn();
      ensurePluginControllers();
      applyOptions();
      mount();
      emit();
    };
    function loadModules(force = false) {
      if (!force && modulesCatalog) return Promise.resolve(modulesCatalog);
      if (loadingModules) return loadingModules;
      loadingModules = request('modules.list').then(res => {
        syncClientModules(res);
        return modulesCatalog;
      }).catch(() => modulesCatalog).finally(() => { loadingModules = null; });
      return loadingModules;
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
    const DASHBOARD_QUOTA_STALE_MS = 15000;
    let loadingDashboardForced = false;
    const loadDashboard = force => {
      if (!hasMod('telemetry')) return Promise.resolve(null);
      const wantForce = Boolean(force);
      if (loadingDashboard) {
        if (wantForce && !loadingDashboardForced) {
          return loadingDashboard.catch(() => null).then(() => loadDashboard(true));
        }
        return loadingDashboard;
      }
      const cap = adapter.capabilities?.() || {};
      const shouldRefreshQuota = Boolean(wantForce || !account || Date.now() - lastAccountAt > DASHBOARD_QUOTA_STALE_MS);
      const quotaPromise = shouldRefreshQuota && canRetrieveQuota()
        ? Promise.resolve().then(() => refreshAccount(wantForce)).catch(() => null)
        : null;
      const ifStamp = (wantForce || dashboard?._degraded) ? '' : (dashboard?._stamp || '');
      loadingDashboardForced = wantForce;
      const dashPromise = request('dashboard', {force:wantForce, accountKey:cap.email||'', ifStamp}).then(data=>{
        if (data && !data.unchanged) {
          dashboard = (data._degraded && dashboard && !dashboard._degraded)
            ? { ...dashboard, _degraded: true }
            : data;
          prism?.syncSettings(true);
          liveBurn?.ingestDashboard?.(dashboard);
          emit();
        }
        return dashboard;
      });
      loadingDashboard = Promise.all([dashPromise, quotaPromise]).then(()=>dashboard).finally(()=>{loadingDashboard=null;loadingDashboardForced=false;});
      return loadingDashboard;
    };
    const prism = globalThis.__agyCreatePrismIntegration?.({
      adapter, request, options: () => options, hasModule: hasMod,
      state: () => state?.conversationId === currentId() ? state : null,
      account: () => account, dashboard: () => dashboard, loadDashboard,
      notify: payload => notify?.(payload), t, uiText
    });
    const currentId = () => location.pathname.match(/^\/c\/([a-zA-Z0-9_-]+)/)?.[1] || '';
    const auxFileTree = globalThis.__agyCreateAuxFileTree?.({
      adapter, request, options: () => options,
      currentId,
      subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); },
      notify: payload => notify?.(payload), uiText,
      showFileContextMenu: args => { if (options.fileContextMenu) showFileContextMenu(args); },
      isSsh: isSshWindow,
      downloadFile: (uri, isDirectory) => downloadRemoteFile(uri, isDirectory, 'file-tree')
    });
    const sshProjectsUi = globalThis.__agyCreateSshProjects?.({
      adapter, request, options: () => options,
      currentId,
      subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); },
      notify: payload => notify?.(payload), uiText, isMac
    });
    chatTree = globalThis.__agyCreateChatTree?.({
      adapter, request, options: () => options,
      currentId,
      navigateToConversation: (newId, projectId = '') => navigateToConversation(newId, projectId),
      onConversationMoved: () => { if (options.enabled && options.sidebarFocusBell) { syncPriorityItems(); emit(); } },
      notify: payload => notify?.(payload), t, uiText
    });
    sidebarDrawers = globalThis.__agyCreateSidebarDrawers?.({
      adapter,
      options: () => options,
      currentId,
      chatTree: () => chatTree
    });
    const memoryGuard = globalThis.__agyCreateMemoryGuard?.({
      document,
      window: typeof window !== 'undefined' ? window : globalThis,
      request,
      options: () => options,
      change: changeSettings,
      hasModule: hasMod,
      currentId,
      isTurnBusy: () => isTurnRunning() || adapter.languageServerBusy?.() === true,
      isLanguageServerBusy: () => isTurnRunning() || adapter.languageServerBusy?.() !== false,
      openManagementTab,
      emit,
      uiText
    });
    const ensureLiveBurn = () => {
      if (!hasMod('live-burn')) {
        if (liveBurn) { try { liveBurn.dispose?.(); } catch {} liveBurn = null; }
        return null;
      }
      if (!liveBurn && typeof globalThis.__agyCreateLiveBurn === 'function') {
        liveBurn = globalThis.__agyCreateLiveBurn({
          document,
          window: typeof window !== 'undefined' ? window : globalThis,
          adapter,
          request,
          options: () => options,
          change: changeSettings,
          hasModule: hasMod,
          currentId,
          isSsh: isSshWindow,
          dashboard: () => dashboard,
          cnyRate,
          uiText
        }) || null;
      }
      return liveBurn;
    };
    ensureLiveBurn();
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
            adapter,
            request,
            options: () => options,
            change: changeSettings,
            hasModule: hasMod,
            isSsh: isSshWindow,
            writeClipboardText,
            notify: details => notify?.(details),
            uiText
          });
          if (controller) pluginControllers.set(spec.moduleId, controller);
        } catch (error) {
          console.error(`[agy-max] module "${spec.moduleId}" controller failed`, error);
        }
      }
    };
    ensurePluginControllers();
    const panels = globalThis.__agyPanels?.({ adapter, writeClipboardText, t, version, defaults, prism, isMac, project:globalThis.__agyProject, state:()=>state||lastConversation, options:()=>options, account:()=>account, accountFetchedAt:()=>accountFetchedAt||null, accounts:()=>accountsState, proxyStatus:()=>proxyStatus,
      hasModuleCenter: true, hasModule: hasMod, activeModuleCount: () => installedModules.size, modules: () => modulesCatalog, loadModules, installModule, uninstallModule, installRecommended, updateModule, updateAllModules, checkModuleUpdates, retryModuleCleanup, importOfflineModules,
      renderMemoryPanel: api => memoryGuard?.renderPanel?.(api) || null,
      renderMemorySettings: api => memoryGuard?.renderSettingsSection?.(api) || null,
      renderLiveOverviewMetrics: api => liveBurn?.renderOverviewMetrics?.(api) || null,
      renderLiveBurnSettings: api => liveBurn?.renderSettingsSection?.(api) || null,
      renderPluginSettings: (id, api) => pluginControllers.get(id)?.renderSettingsSection?.(api) || null,
      hasPluginSettings: id => typeof pluginControllers.get(id)?.renderSettingsSection === 'function',
      currentState:()=>state?.conversationId===currentId()?state:null,
      dashboard:()=>dashboard, estimates:()=>estimates, capabilities:()=>adapter.capabilities?.(), settingsError:()=>settingsError, change:changeSettings, request, loadDashboard, loadAccounts, switchAccount, startAddAccount, cancelAccountLogin, loginUrl:()=>adapter.loginUrl?.()||'', onLoginUrlChange:cb=>adapter.onLoginUrlChange?.(cb)||(()=>{}), renameAccount, setAccountDisabled, reorderAccounts, removeAccount, refreshAccountQuotas, refreshAccountCredentials, loadProxyStatus, testProxy, relaunchWithProxy, dismissProxyBanner,
      formatMoney: v => moneyText(v), formatZhCount: v => zhCount(v), openNativeSettings, openManagementTab, consumeRequestedTab, searchFocusSeq:()=>searchFocusCounter, jumpToSearchHit, isTurnRunning, navigateTurn:turn=>adapter.navigateTurn?.(turn), navigateToConversation:id=>navigateToConversation(id), copyConversationMarkdown:id=>copyConversationMarkdown(id),
      subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);}, revision:()=>revision });
    const stateCache = new Map();
    const cacheKeepAliveSessions = new Map();
    const autoCompactLedger = new Map();
    let lastComposerTypingAtMs = 0;
    let keepAliveQueueBusy = false;
    let keepAliveRetryTimer = null;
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
      ingestStateForKeepAlive(id, value);
      maybeTriggerAutoCompact(id, value);
      liveBurn?.ingestState?.(id, value);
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
      if (!id || disposed || !options.enabled || (!hasMod('telemetry') && !hasMod('chat-flow')) || prefetching.has(id) || stateCache.has(id)) return;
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
    let overviewSnapshot=null, overviewNavigation=null, pendingAuxCarryTimer=null, mountedConversationId='';
    const isHomeDraftRoute = () => !currentId() && (location.pathname === '/' || location.pathname === '');
    const auxRouteKey = (pathname = location.pathname, search = location.search) => {
      const id = String(pathname || '').match(/^\/c\/([a-zA-Z0-9_-]+)/)?.[1] || '';
      if (id) return id;
      if (pathname === '/' || pathname === '') {
        let proj = '';
        try {
          if (typeof search === 'string') proj = new URLSearchParams(search).get('project') || '';
          else if (search && typeof search === 'object' && typeof search.project === 'string') proj = search.project;
        } catch {}
        return `__home__:${proj}`;
      }
      return '';
    };
    const isHomeRouteKey = key => typeof key === 'string' && key.startsWith('__home__:');
    const isAuxPaneOpenNow = () => Boolean(
      document.querySelector('[data-side-panel-open="true"],[data-aux-pane-open="true"],[data-testid="toggle-aux-sidebar"][aria-expanded="true"]')
      || adapter.overview?.()?.isPanelVisible
    );
    const isMaxSidecarVisibleOnly = () => Boolean(
      document.querySelector('[data-agy-max-aux-host][data-visible="true"],[data-testid="sidecar-iframe-slot"][data-sidecar-id="agy-max/inspector"][data-visible="true"],[data-testid="sidecar-iframe-slot"][data-sidecar-id="inspector"][data-visible="true"]')
      && !document.querySelector('[data-testid="overview-panel"]')
      && !adapter.overview?.()?.isPanelVisible
    );
    const isOverviewCarryOpenNow = () => isAuxPaneOpenNow() && !isMaxSidecarVisibleOnly();
    const rememberOverview = event => {
      if(!options.enabled)return;
      const link=event.target.closest?.('a[href^="/c/"]');
      const nextId=link?.getAttribute?.('href')?.match(/^\/c\/([a-zA-Z0-9_-]+)/)?.[1] || '';
      if(nextId&&event.type==='pointerdown')prefetchConversation(nextId);
      if(!options.keepOverviewOpen)return;
      const curKey=auxRouteKey();
      if(!curKey)return;
      const newChatTrigger=link?null:event.target.closest?.('[data-testid*="new-conversation"],a[href="/"],a[href^="/?"]');
      if(newChatTrigger){
        overviewNavigation=null;
        clearTimeout(pendingAuxCarryTimer);
        pendingAuxCarryTimer=null;
        return;
      }
      if(!link)return;
      if(nextId&&nextId!==curKey&&overviewNavigation?.id!==nextId){
        overviewNavigation={id:nextId,open:isOverviewCarryOpenNow(),at:Date.now()};
      }
    };
    document.addEventListener('pointerdown',rememberOverview,{capture:true,signal:signalController.signal});
    document.addEventListener('click',rememberOverview,{capture:true,signal:signalController.signal});
    let resumeEditTimer = null, resumeEditTargetId = '';
    const clearResumeEditTimer = () => { if (resumeEditTimer) { clearTimeout(resumeEditTimer); resumeEditTimer = null; } resumeEditTargetId = ''; };
    const stopOverviewNavigation=adapter.router?.()?.subscribe?.('onBeforeNavigate',event=>{
      clearResumeEditTimer();
      if(adapter.pendingEdit)adapter.suspendEdit?.();
      const nextLoc=event.toLocation;
      const id=nextLoc?.pathname?.match(/^\/c\/([a-zA-Z0-9_-]+)/)?.[1];
      if(id)prefetchConversation(id);
      if(!options.enabled||!options.keepOverviewOpen)return;
      const nextKey=auxRouteKey(nextLoc?.pathname??'',typeof nextLoc?.searchStr==='string'?nextLoc.searchStr:nextLoc?.search);
      if(isHomeRouteKey(nextKey)){
        overviewNavigation=null;
        clearTimeout(pendingAuxCarryTimer);
        pendingAuxCarryTimer=null;
        return;
      }
      const curKey=auxRouteKey();
      if(nextKey&&curKey&&nextKey!==curKey&&!(overviewNavigation?.id===nextKey&&Date.now()-overviewNavigation.at<5000)){
        overviewNavigation={id:nextKey,open:isOverviewCarryOpenNow(),at:Date.now()};
      }
    });
    const stopResolvedNavigation=adapter.router?.()?.subscribe?.('onResolved',()=>{
      const id=currentId();
      if(id&&stateCache.has(id)){state=stateCache.get(id);lastConversation=state;lastId=id;}
      mount();
      void refresh();
    });
    let lastOverviewPinKey = '', lastOverviewPinAt = 0, overviewPinResizeTimer = null, lastOverviewPinResizeAt = 0, userClosedOverviewId = '';
    const clearOverviewPinResizeTimer = () => {
      if (overviewPinResizeTimer) { clearTimeout(overviewPinResizeTimer); overviewPinResizeTimer = null; }
    };
    document.addEventListener?.('click', e => {
      const toggleBtn = e?.target?.closest?.('[data-testid="toggle-overview-panel"],[data-testid="toggle-aux-sidebar"]');
      if (!toggleBtn) return;
      const ov = adapter.overview?.();
      const cid = ov?.cascadeId || currentId() || '';
      if (!cid) return;
      if (ov?.isPanelVisible || isAuxPaneOpenNow()) userClosedOverviewId = cid;
      else if (userClosedOverviewId === cid) userClosedOverviewId = '';
    }, { capture: true, signal: signalController.signal });
    function syncOverviewPin(ovArg) {
      if (disposed || !options.enabled || !hasMod('chat-flow') || !options.pinOverview) {
        lastOverviewPinKey = '';
        lastOverviewPinAt = 0;
        userClosedOverviewId = '';
        clearOverviewPinResizeTimer();
        return false;
      }
      const ov = ovArg || adapter.overview?.();
      if (!ov || !ov.cascadeId || ov.hostMounted === false || ov.presentation === 'dropdown' || ov.breakpoint !== 'small' || typeof ov.setBreakpoint !== 'function') {
        return false;
      }
      if (userClosedOverviewId && userClosedOverviewId === ov.cascadeId) return false;
      const now = Date.now();
      const pinKey = `${ov.cascadeId || ''}|${ov.breakpoint}`;
      if (pinKey === lastOverviewPinKey && now - lastOverviewPinAt < 60) return false;
      lastOverviewPinKey = pinKey;
      lastOverviewPinAt = now;
      try {
        ov.setBreakpoint('medium', ov.cascadeId);
        if (ov.overlayOpen === true && typeof ov.setOverlayOpen === 'function') {
          ov.setOverlayOpen(false);
        }
        return true;
      } catch {
        return false;
      }
    }
    const onOverviewPinResize = () => {
      if (disposed || !options.enabled || !hasMod('chat-flow') || !options.pinOverview) return;
      const now = Date.now();
      if (now - lastOverviewPinResizeAt >= 80) {
        lastOverviewPinResizeAt = now;
        syncOverviewPin();
      }
      clearOverviewPinResizeTimer();
      overviewPinResizeTimer = setTimeout(() => {
        overviewPinResizeTimer = null;
        if (disposed || !options.enabled || !hasMod('chat-flow') || !options.pinOverview) return;
        lastOverviewPinResizeAt = Date.now();
        syncOverviewPin();
      }, 140);
    };
    const overviewPinResizeTarget = typeof window !== 'undefined' && typeof window.addEventListener === 'function'
      ? window
      : (typeof globalThis.addEventListener === 'function' ? globalThis : null);
    if (overviewPinResizeTarget) {
      overviewPinResizeTarget.addEventListener('resize', onOverviewPinResize, { passive: true, signal: signalController.signal });
    }
    function followOverview(){
      const key=auxRouteKey();
      const id=currentId(),panel=adapter.overview?.();
      if(!key){syncOverviewPin(panel);return;}
      const legacyReady=Boolean(id&&panel?.cascadeId===id);
      const openNow=legacyReady?Boolean(panel.isPanelVisible):isAuxPaneOpenNow();
      const carryableOpen=legacyReady?Boolean(panel.isPanelVisible):isOverviewCarryOpenNow();
      if(isHomeRouteKey(key)){
        clearTimeout(pendingAuxCarryTimer);
        pendingAuxCarryTimer=null;
        overviewNavigation=null;
        overviewSnapshot={id:key,open:carryableOpen};
        syncOverviewPin(panel);
        return;
      }
      if(!options.enabled||!options.keepOverviewOpen){overviewNavigation=null;overviewSnapshot={id:key,open:carryableOpen};syncOverviewPin(panel);return;}
      let carriedOpen=false;
      if((overviewNavigation?.id===key||overviewSnapshot&&overviewSnapshot.id!==key)&&options.keepOverviewOpen){
        const carry=overviewNavigation?.id===key&&Date.now()-overviewNavigation.at<5000?overviewNavigation.open:overviewSnapshot?.open;
        overviewNavigation=null;
        if(carry&&!openNow){
          carriedOpen=true;
          if(legacyReady){
            if(panel.presentation==='dropdown')panel.setDropdownOpen(true);
            else if(panel.breakpoint==='small'){
              if(options.pinOverview&&typeof panel.setBreakpoint==='function'){
                if(panel.isOpen===false){
                  panel.setBreakpoint('medium',panel.cascadeId);
                  panel.togglePanel?.();
                }else{
                  syncOverviewPin(panel);
                }
              }else{
                panel.setOverlayOpen(true);
              }
            }
            else panel.togglePanel();
          }else{
            clearTimeout(pendingAuxCarryTimer);
            pendingAuxCarryTimer=setTimeout(()=>{
              pendingAuxCarryTimer=null;
              if(disposed||!options.enabled||!options.keepOverviewOpen)return;
              if(!isHomeRouteKey(key)&&auxRouteKey()===key&&!isAuxPaneOpenNow()){
                adapter.toggleAuxPane?.();
              }
            },0);
          }
        }
      }
      syncOverviewPin(panel);
      overviewSnapshot={id:key,open:carriedOpen?true:carryableOpen||Boolean(legacyReady&&options.pinOverview&&panel.isOpen!==false&&panel.hasContent!==false&&panel.presentation!=='dropdown')};
    }
    const zhCount = (v, lang = options.language) => {
      const a = Math.abs(v), tw = lang === 'zh-TW' || lang === 'yue';
      return a >= 1e8 ? `${+(v / 1e8).toFixed(2)}${tw ? '億' : '亿'}` : a >= 1e4 ? `${+(v / 1e4).toFixed(1)}${tw ? '萬' : '万'}` : String(v);
    };
    const tokens = n => n == null ? '-' : options.tokenUnit === 'zh' ? zhCount(n) : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
    const duration = ms => ms == null ? '-' : options.language==='en' ? ms>=60000?`${Math.floor(ms/60000)}m ${Math.floor(ms%60000/1000)}s`:`${Math.max(0,Math.round(ms/1000))}s` : ms >= 60000 ? `${Math.floor(ms / 60000)}分${Math.floor(ms % 60000 / 1000)}秒` : `${Math.max(0, Math.round(ms / 1000))}秒`;
    const completed = iso => `${uiText('完成于','Completed at')} ${new Date(iso).toLocaleString(options.language, { hour12: false })}`;
    const row = (label, value, key) => h('div', { key, className: 'flex items-center justify-between gap-3 px-2 py-1 text-compact tabular-nums' },
      h('span', { className: 'text-muted-foreground' }, t(label)), h('span', { className: 'text-foreground whitespace-nowrap' }, value));
    const formatCacheWindowLabel = ms => {
      const mins = Math.max(1, Math.round((Number(ms) || 300000) / 60000));
      return uiText(`${mins} 分钟`, `${mins}m`);
    };
    function CacheObservation({data}){
      const [now,setNow]=R.useState(Date.now);
      R.useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
      const calReqs=dashboard?.requests||data?.modelCacheTtls||null;
      const cache=globalThis.__agyDashboard.cacheObservation(data.requests,now,data?.conversationId||'',calReqs)
        ||globalThis.__agyDashboard.cacheObservation(data.requests,now,'',calReqs);
      if(!cache)return null;
      const seconds=Math.ceil((cache.remainingMs||0)/1000),value=cache.remainingMs>0?`≈ ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:uiText('待确认','Unconfirmed');
      const winLabel=formatCacheWindowLabel(cache.assumedWindowMs);
      const srcLabel=cache.ttlSource==='learned'?uiText('实测校准','empirical'):cache.ttlSource==='tightened'?uiText('实测收紧','tightened'):uiText('默认估算','default');
      const tip=uiText(`按最近请求开始时间计算的 ${winLabel} 观察窗口（${srcLabel}），不代表服务端实际到期。最近请求缓存命中 ${cache.hitPercent}%。`,`${winLabel} observation window (${srcLabel}) from the last request start, not a server expiry. Last request cache hits: ${cache.hitPercent}%.`);
      return h('div',{title:tip,'data-testid':'agy-cache-observation','data-estimated':'true'},row(uiText('缓存观察','Cache window'),value,'cache-window'));
    }
    const separator = key => h('div', { key, className: 'h-px bg-border my-2 -mx-1' });
    const contextPalette = {
      'Chat Messages': '#2563eb',
      'System Prompt': '#ea580c',
      'Tools': '#0d9488',
      'MCP Tools': '#64748b',
      'MCP tools': '#64748b',
      'Skills': '#78716c',
      'Subagents': '#6366f1',
      'Plugins': '#8b5cf6',
      'Rules': '#94a3b8',
      'Memories': '#a1a1aa',
      'Memory files': '#a1a1aa',
      'Unspecified': '#9ca3af',
      '输入上下文': '#2563eb'
    };
    const fallbackSwatches = ['#64748b', '#78716c', '#94a3b8', '#a1a1aa'];
    const contextCategoryName = (raw, en) => {
      const map = en
        ? { 'Chat Messages': 'Messages', 'System Prompt': 'System prompt', 'Tools': 'System tools', 'MCP Tools': 'MCP tools', 'MCP tools': 'MCP tools', 'Skills': 'Skills', 'Subagents': 'Subagents', 'Plugins': 'Plugins', 'Rules': 'Rules', 'Memories': 'Memory files', 'Memory files': 'Memory files', 'Unspecified': 'Other', '输入上下文': 'Input context', '剩余空间': 'Free space' }
        : { 'Chat Messages': '消息', 'System Prompt': '系统提示', 'Tools': '系统工具', 'MCP Tools': 'MCP 工具', 'MCP tools': 'MCP 工具', 'Skills': '技能', 'Subagents': '子智能体', 'Plugins': '插件', 'Rules': '规则', 'Memories': '记忆文件', 'Memory files': '记忆文件', 'Unspecified': '其他开销', '输入上下文': '输入上下文', '剩余空间': '剩余空间' };
      const label = map[raw] || (en ? raw : t(raw));
      return en ? label : toTw(label);
    };
    const categoryRank = label => {
      if (label === 'Chat Messages' || label === '输入上下文') return 0;
      if (label === 'System Prompt') return 1;
      if (label === 'Tools') return 2;
      if (label === '剩余空间') return 99;
      return 10;
    };

    function Ring({ percent, size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 18 18', className: 'shrink-0 -rotate-90', 'aria-hidden': true },
        h('circle', { cx: 9, cy: 9, r: 6.5, fill: 'none', stroke: 'currentColor', strokeOpacity: 0.2, strokeWidth: 2 }),
        h('circle', { cx: 9, cy: 9, r: 6.5, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeDasharray: 40.84,
          strokeDashoffset: 40.84 * (1 - Math.min(100, Math.max(0, percent || 0)) / 100) }));
    }

    const moneyText = value => {
      if (value == null) return '-';
      const v = options.currency === 'CNY' ? Number(value) * cnyRate() : Number(value);
      return `${options.currency === 'CNY' ? '¥' : '$'}${v.toFixed(v !== 0 && v < 0.01 ? 4 : 2)}`;
    };
    function SubagentSectionHeader({ label, count, testId }) {
      return h('div', { className: 'flex items-center gap-1.5 text-compact text-muted-foreground leading-none', style: { height: 18 }, 'data-testid': testId },
        typeof dq === 'function' ? h('span', { className: 'inline-flex items-center justify-center shrink-0 opacity-85 leading-none', style: { transform: 'translateY(-1px)' } }, h(dq, { name: 'smart_toy', size: 14 })) : null,
        h('span', { className: 'font-medium leading-none' }, label),
        count > 0 && h('span', {
          className: 'inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full bg-secondary text-secondary-foreground tabular-nums leading-none',
          style: { fontSize: 10.5 }
        }, String(count)));
    }
    function syncSubagents(conversationId) {
      if (disposed || !options.enabled || !options.subagentTelemetry) {
        if (subagentList.length) { subagentList = []; lastSubagentKey = ''; emit(); }
        return;
      }
      const fromStore = conversationId ? (adapter.subagents?.(conversationId) || []) : [];
      const seen = new Map(fromStore.map(item => [item.id, item]));
      const extraFetchIds = new Set();
      for (const node of document.querySelectorAll('[data-testid="subagent-node"][data-cascade-id]')) {
        const subId = node.dataset?.cascadeId;
        if (subId && subId !== conversationId && !seen.has(subId)) {
          seen.set(subId, { id: subId, parentId: conversationId, depth: 1, typeName: '', role: '', title: (node.textContent || '').trim().slice(0, 48) || 'Subagent', status: 'done', stepCount: 0, createdAtMs: null, lastModifiedAtMs: null });
        }
      }
      for (const card of document.querySelectorAll('.surface-composer-card')) {
        if (card.querySelector('[data-testid="model-selector-trigger"]')) continue;
        const subId = adapter.composerCascadeId?.(card);
        if (subId) extraFetchIds.add(subId);
      }
      const list = [...seen.values()];
      const listChanged = list.length !== subagentList.length || list.some((s, i) => s.id !== subagentList[i]?.id || s.status !== subagentList[i]?.status || s.stepCount !== subagentList[i]?.stepCount);
      subagentList = list;
      if (listChanged) emit();
      const allIds = [...new Set([...list.map(s => s.id), ...extraFetchIds])].slice(0, 32);
      if (!allIds.length) { lastSubagentKey = ''; return; }
      const key = `${conversationId}|${list.map(s => `${s.id}:${s.status}:${s.stepCount}`).join(',')}|${[...extraFetchIds].sort().join(',')}`;
      const hasRunning = list.some(s => s.status === 'running') || extraFetchIds.size > 0;
      const missingAny = allIds.some(id => !subagentStats.has(id));
      if (loadingSubagents || (!hasRunning && !missingAny && key === lastSubagentKey)) return;
      lastSubagentKey = key;
      loadingSubagents = request('subagents.stats', { conversationIds: allIds }).then(res => {
        if (disposed || !res?.items) return;
        let updated = false;
        for (const [id, item] of Object.entries(res.items)) {
          subagentStats.set(id, item);
          updated = true;
        }
        if (updated) emit();
      }).catch(() => {}).finally(() => { loadingSubagents = null; });
    }

    function SubagentStatsBody({ stats }) {
      const en = options.language === 'en';
      const tel = stats?.telemetry || {};
      return h(R.Fragment, null,
        row('累计 Token', tokens(tel.totalTokens), 'sub-tokens'),
        stats.costUsd != null && row('API 参考费用', moneyText(stats.costUsd), 'sub-cost'),
        row('输入', tokens(tel.inputTokens), 'sub-in'),
        row('缓存读取', tokens(tel.cacheReadTokens), 'sub-cache-read'),
        row('输出', tokens(tel.outputTokens), 'sub-out'),
        row('缓存命中', tel.cacheHitPercent == null ? tokens(null) : `${tel.cacheHitPercent}%`, 'sub-cache-hit'),
        tel.thinkingTokens > 0 && row('思考 Token', tokens(tel.thinkingTokens), 'sub-think'),
        row('请求次数', `${tel.requestCount || 0}${tel.errorCount > 0 ? ` (${tel.errorCount} ${t('错误')})` : ''}`, 'sub-reqs'),
        row('工具调用', String(tel.toolCount || 0), 'sub-tools'),
        row('平均速度', tel.tps == null ? tokens(null) : `${tel.tps} tok/s`, 'sub-tps'),
        tel.peakTps != null && row('峰值速度', `${tel.peakTps} tok/s`, 'sub-peak'),
        row('首 Token 延迟', duration(tel.avgTtftMs), 'sub-ttft'),
        row('模型用时', duration(tel.modelTimeMs), 'sub-model-time'),
        tel.toolTimeMs != null && row('工具用时', duration(tel.toolTimeMs), 'sub-tool-time'));
    }

    function SubagentPopoverDetails({ meta, stats, showOpenButton = true }) {
      const statusText = meta?.status === 'running' ? uiText('运行中', 'Running') : meta?.status === 'killed' ? uiText('已中止', 'Stopped') : uiText('已完成', 'Done');
      return h('div', { className: 'flex flex-col pb-0.5', 'data-testid': 'agy-subagent-details' },
        h('div', { className: 'px-2 pt-1.5 pb-1 flex items-center justify-between gap-2' },
          h('div', { className: 'min-w-0 flex-1' },
            h('div', { className: 'text-sm font-medium text-foreground truncate', title: meta?.title || stats.conversationId }, meta?.title || stats.conversationId),
            h('div', { className: 'text-compact text-muted-foreground truncate', title: stats.modelName }, `${meta?.typeName ? `${meta.typeName} / ` : ''}${stats.modelName || t('未知模型')}`)),
          h('span', {
            style: { fontSize: 11, padding: '1px 7px', borderRadius: 9999, flexShrink: 0, background: meta?.status === 'running' ? 'color-mix(in srgb, var(--primary) 14%, transparent)' : 'var(--secondary)', color: meta?.status === 'running' ? 'var(--primary)' : 'var(--muted-foreground)' }
          }, statusText)),
        separator('sub-ctx-sep'),
        h(ContextDetails, { data: stats, isSubagent: true }),
        separator('sub-stats-sep'),
        h('div', { className: 'px-2 pt-1 pb-0.5 text-compact font-medium text-muted-foreground' }, uiText('子智能体统计', 'Subagent telemetry')),
        h(SubagentStatsBody, { stats }),
        showOpenButton && h('div', { className: 'px-2 pt-2 pb-1 flex justify-end' },
          h(Uy, { variant: 'secondary', size: 'sm', type: 'button', 'data-testid': 'agy-subagent-open-btn', onClick: () => { adapter.openSubagent?.(stats.conversationId); } }, uiText('查看子智能体', 'Open subagent'))));
    }

    function SubagentNodeBadge({ subId }) {
      useRevision();
      if (!options.enabled || !options.subagentTelemetry) return null;
      const stats = subagentStats.get(subId);
      if (!stats) return null;
      const meta = subagentList.find(s => s.id === subId) || { id: subId, title: 'Subagent', status: 'done' };
      const cw = stats.contextWindow || {};
      const pctText = cw.usedPercent != null ? `${cw.usedPercent}%` : (cw.usedTokens > 0 ? tokens(cw.usedTokens) : '');
      const ringColor = cw.usedPercent >= 95 ? 'var(--error)' : cw.usedPercent >= 80 ? 'var(--warning)' : 'var(--primary)';
      const tip = `${stats.modelName || ''}${cw.maxTokens ? ` (${tokens(cw.usedTokens)} / ${tokens(cw.maxTokens)})` : ''}`;
      return h('div', {
        className: 'inline-flex items-center shrink-0',
        onClick: e => e.stopPropagation(),
        onMouseDown: e => e.stopPropagation()
      },
        h(HC, { placement: 'left-start', disableMobileSheet: false },
          h(IC, { asChild: true },
            h('button', {
              type: 'button',
              'data-testid': 'agy-subagent-badge',
              'data-subagent-id': subId,
              title: tip || uiText('查看子智能体上下文与统计', 'View subagent context & telemetry'),
              className: 'inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] leading-4 text-muted-foreground hover:text-foreground hover:bg-secondary/80 transition-colors cursor-pointer tabular-nums whitespace-nowrap'
            },
              h('span', { className: 'inline-flex items-center gap-1 font-medium', style: { color: ringColor } },
                h(Ring, { percent: cw.usedPercent, size: 13 }),
                pctText && h('span', null, pctText)),
              stats.shortModel && h('span', { className: 'px-1 rounded bg-secondary text-secondary-foreground' }, stats.shortModel))),
          h(JC, { className: '!w-80 max-h-[80vh] overflow-y-auto', 'data-testid': 'agy-subagent-popover', 'aria-label': uiText('子智能体详情', 'Subagent details'), role: 'dialog' },
            h(SubagentPopoverDetails, { meta, stats }))));
    }

    function SubagentComposerEntry({ subId }) {
      useRevision();
      if (!options.enabled || !options.subagentTelemetry || (!options.contextRing && !options.speedStats)) return null;
      const stats = subagentStats.get(subId);
      if (!stats) return null;
      const mutedIndicators = options.composerIndicatorTone === 'muted';
      const compactIndicators = Boolean(options.composerIndicatorCompact);
      const cw = stats.contextWindow || {}, tel = stats.telemetry || {};
      const ringText = cw.usedPercent == null
        ? ((cw.usedTokens || 0) > 0 ? tokens(cw.usedTokens) : '')
        : (cw.usedPercent > 0 ? `${cw.usedPercent}%` : '');
      const showRingLabel = Boolean(ringText && !compactIndicators);
      const ringColor = mutedIndicators ? undefined : (cw.usedPercent >= 95 ? 'var(--error)' : cw.usedPercent >= 80 ? 'var(--warning)' : undefined);
      const liveSpeed = tel.tps ?? tel.latestTps ?? null;
      const showSpeedLabel = Boolean(liveSpeed != null && !compactIndicators);
      const speedColor = (mutedIndicators || liveSpeed == null) ? undefined : liveSpeed >= 60 ? 'var(--success)' : liveSpeed < 25 ? 'var(--warning)' : undefined;
      return h('span', { className: 'inline-flex items-center gap-0.5 ml-0.5' },
        stats.shortModel && h('span', {
          'data-testid': 'agy-subagent-model-chip',
          title: stats.modelName || stats.shortModel,
          className: 'text-xs px-1.5 py-0.5 rounded-md bg-secondary text-secondary-foreground whitespace-nowrap shrink-0'
        }, stats.shortModel),
        options.contextRing && h(HC, { placement: 'top-end', disableMobileSheet: false },
          h(IC, { asChild: true }, h(Uy, {
            variant: 'ghost', size: showRingLabel ? 'sm' : 'icon', type: 'button',
            'aria-label': t('上下文窗口'), 'data-testid': 'agy-subagent-context-ring-trigger',
            'data-indicator-tone': mutedIndicators ? 'muted' : 'semantic',
            'data-indicator-compact': compactIndicators ? 'true' : undefined,
            title: ringText ? `${t('上下文窗口')} ${ringText}` : t('上下文窗口'),
            className: `${showRingLabel ? 'gap-1.5 ' : ''}text-muted-foreground${mutedIndicators ? ' hover:text-foreground' : ''}`,
            style: { color: ringColor }
          }, h(Ring, { percent: cw.usedPercent }), showRingLabel ? h('span', { className: 'text-sm tabular-nums agy-composer-label' }, ringText) : null)),
          h(JC, { className: '!w-80 max-h-[80vh] overflow-y-auto', 'data-testid': 'agy-subagent-popover', 'aria-label': t('上下文窗口'), role: 'dialog' },
            h(ContextDetails, { data: stats, isSubagent: true }))),
        options.speedStats && h(HC, { placement: 'top-end', disableMobileSheet: false },
          h(IC, { asChild: true }, h(Uy, {
            variant: 'ghost', size: showSpeedLabel ? 'sm' : 'icon', type: 'button',
            'aria-label': uiText('子智能体统计', 'Subagent telemetry'), 'data-testid': 'agy-subagent-speed-stats-trigger',
            'data-indicator-tone': mutedIndicators ? 'muted' : 'semantic',
            'data-indicator-compact': compactIndicators ? 'true' : undefined,
            title: liveSpeed == null ? uiText('子智能体统计', 'Subagent telemetry') : `${uiText('子智能体统计', 'Subagent telemetry')} ${liveSpeed} tok/s`,
            className: `${showSpeedLabel ? 'gap-1.5 ' : ''}text-muted-foreground${mutedIndicators ? ' hover:text-foreground' : ''}`
          }, h('span', { style: { color: speedColor, display: 'inline-flex', alignItems: 'center' } }, h(SpeedIcon, { tps: liveSpeed })),
            showSpeedLabel && h('span', { className: 'text-sm tabular-nums agy-composer-label', style: { color: speedColor } }, `${liveSpeed} tok/s`))),
          h(JC, { className: '!w-72 max-h-[80vh] overflow-y-auto', 'data-testid': 'agy-subagent-popover', 'aria-label': uiText('子智能体统计', 'Subagent telemetry'), role: 'dialog' },
            h('div', { className: 'flex flex-col pb-0.5' },
              h('div', { className: 'px-2 pt-1.5 pb-1 text-compact font-medium text-muted-foreground truncate', title: stats.modelName }, `${uiText('子智能体统计', 'Subagent telemetry')}${stats.shortModel ? ` (${stats.shortModel})` : ''}`),
              h(SubagentStatsBody, { stats })))));
    }

    function ContextDetails({ data, isSubagent = false }) {
      useRevision();
      const cw = data.contextWindow, stats = data.telemetry, en = options.language === 'en';
      const categories = [...cw.categories].sort((a, b) => {
        const ra = categoryRank(a.label), rb = categoryRank(b.label);
        if (ra !== rb) return ra - rb;
        return (b.tokens || 0) - (a.tokens || 0);
      });
      const colorFor = (c, idx) => c.key === 'free' ? 'var(--secondary)' : (contextPalette[c.label] || fallbackSwatches[idx % fallbackSwatches.length]);
      const usedHeadline = cw.usedPercent == null
        ? tokens(cw.usedTokens)
        : uiText(`已使用 ${cw.usedPercent}%`, `${cw.usedPercent}% used`);
      const capacityRight = cw.maxTokens == null
        ? tokens(cw.usedTokens)
        : `${tokens(cw.usedTokens)} / ${tokens(cw.maxTokens)}`;
      const sectionTip = uiText('总用量来自最近一次模型请求，各分类占比按客户端估算折算。', 'Total usage comes from the latest model request; category shares follow client-side estimation.');
      const stepTotalIn = (cw.cacheReadTokens || 0) + (cw.inputTokens || 0);
      const stepCachePct = stepTotalIn > 0 ? `${(cw.cacheReadTokens / stepTotalIn * 100).toFixed(1)}%` : null;
      const stepNewPct = stepTotalIn > 0 ? `${(cw.inputTokens / stepTotalIn * 100).toFixed(1)}%` : null;
      const multiModels = Array.isArray(cw.models) ? cw.models : [];
      const showOrchestrator = Boolean(cw.hasOrchestrator) && multiModels.length > 1;
      const subEntries = !isSubagent && options.subagentTelemetry && data?.conversationId === currentId()
        ? subagentList.map(meta => ({ meta, stats: subagentStats.get(meta.id) })).filter(item => item.stats)
        : [];
      return h(R.Fragment, null,
        h('div', { className: 'flex flex-col px-2 pt-1.5 pb-1', 'data-testid': 'agy-context-breakdown' },
          h('div', { className: 'flex items-center justify-between gap-2 mb-1.5', title: sectionTip },
            h('span', { className: 'text-compact text-muted-foreground' }, uiText('上下文窗口', 'Context')),
            cw.compactions > 0 && h('span', {
              style: { fontSize: 11, padding: '1px 6px', borderRadius: 9999, background: 'var(--secondary)', color: 'var(--muted-foreground)' }
            }, uiText(`已压缩 ${cw.compactions} 次`, `Compacted ${cw.compactions}x`))),
          h('div', { className: 'flex items-baseline justify-between gap-3 mb-2 tabular-nums', title: sectionTip },
            h('span', { className: 'text-sm font-semibold text-foreground' }, usedHeadline),
            h('span', { className: 'text-compact text-muted-foreground whitespace-nowrap' }, capacityRight)),
          h('div', {
            style: { display: 'flex', height: 6, gap: 1, borderRadius: 9999, overflow: 'hidden', background: 'var(--secondary)', marginBottom: 10 },
            role: cw.usedPercent == null ? 'img' : 'meter',
            'aria-label': t('上下文用量'),
            'aria-valuenow': cw.usedPercent ?? undefined,
            'aria-valuemin': 0,
            'aria-valuemax': 100
          },
            categories.filter(c => c.key !== 'free' && (c.percent || 0) > 0).map((c, i) => h('span', {
              key: c.key,
              style: { width: `${Math.max(0.4, c.percent || 0)}%`, background: colorFor(c, i), height: '100%' }
            }))),
          h('div', { className: 'flex flex-col gap-0.5' },
            ...categories.map((c, i) => h('div', {
              key: c.key,
              className: 'flex items-center gap-2.5 py-1 text-compact tabular-nums'
            },
              h('span', {
                style: {
                  width: 10,
                  height: 10,
                  borderRadius: 2.5,
                  flexShrink: 0,
                  background: colorFor(c, i),
                  boxShadow: c.key === 'free' ? 'inset 0 0 0 1px var(--border)' : 'none'
                }
              }),
              h('span', { className: 'flex-1 min-w-0 truncate text-secondary-foreground' }, contextCategoryName(c.label, en)),
              h('span', { className: 'text-muted-foreground text-right whitespace-nowrap' }, tokens(c.tokens)),
              h('span', { className: 'text-foreground font-medium text-right whitespace-nowrap', style: { minWidth: '3.4em' } }, c.percent == null ? '-' : `${Number(c.percent).toFixed(1)}%`)))),
          (stepTotalIn > 0 || cw.compacted) && h('div', { className: 'flex flex-col gap-0.5 mt-2 pt-2 border-t border-border', 'data-testid': 'agy-step-cache-breakdown' },
            stepTotalIn > 0
              ? h(R.Fragment, null,
                h('div', { className: 'flex items-center justify-between gap-2 pb-0.5 text-[11px] text-muted-foreground' },
                  h('span', null, uiText('最近一步输入构成', 'Latest step input')),
                  h('span', null, uiText('占本步输入', 'Share of step'))),
                h('div', { className: 'flex items-center gap-2.5 py-0.5 text-compact tabular-nums', title: uiText('最近一次成功请求中命中服务端缓存直接复用的上下文 Token（分母为本步总输入）', 'Prompt tokens served from server cache in the latest non-error request (share of step input)') },
                  h('span', { style: { width: 8, height: 8, borderRadius: 9999, flexShrink: 0, background: '#2563eb' } }),
                  h('span', { className: 'flex-1 min-w-0 truncate text-secondary-foreground' }, uiText('缓存复用上下文', 'Cached context')),
                  h('span', { className: 'text-muted-foreground text-right whitespace-nowrap' }, tokens(cw.cacheReadTokens)),
                  h('span', { className: 'text-foreground font-medium text-right whitespace-nowrap', style: { minWidth: '3.4em' } }, stepCachePct)),
                h('div', { className: 'flex items-center gap-2.5 py-0.5 text-compact tabular-nums', title: uiText('最近一次成功请求中新发送或未命中缓存的输入 Token（分母为本步总输入）', 'Fresh non-cached input tokens sent in the latest non-error request (share of step input)') },
                  h('span', { style: { width: 8, height: 8, borderRadius: 9999, flexShrink: 0, background: '#38bdf8' } }),
                  h('span', { className: 'flex-1 min-w-0 truncate text-secondary-foreground' }, uiText('本步新增输入', 'New input')),
                  h('span', { className: 'text-muted-foreground text-right whitespace-nowrap' }, tokens(cw.inputTokens)),
                  h('span', { className: 'text-foreground font-medium text-right whitespace-nowrap', style: { minWidth: '3.4em' } }, stepNewPct)))
              : h('div', { className: 'py-0.5 text-[11px] text-muted-foreground', 'data-testid': 'agy-post-compact-cache-note' },
                uiText('已完成上下文压缩，发送下一条消息后刷新本步缓存构成。', 'Context compacted; step cache share updates after your next message.')))) ,
        showOrchestrator && h(R.Fragment, null,
          separator('models-separator'),
          h('div', { className: 'flex flex-col px-2 pt-1 pb-1.5 gap-2', 'data-testid': 'agy-model-contexts' },
            h('div', { className: 'text-compact text-muted-foreground' }, uiText('Orchestrator 上下文', 'Orchestrator context')),
            ...multiModels.map(entry => {
              const roleText = entry.role === 'execution' ? uiText('执行', 'Exec') : entry.role === 'planner' ? uiText('规划', 'Plan') : '';
              const barPct = Math.min(100, Math.max(0, entry.usedPercent ?? 0));
              const barColor = entry.usedPercent >= 95 ? 'var(--error)' : entry.usedPercent >= 80 ? 'var(--warning)' : entry.isCurrent ? '#2563eb' : '#60a5fa';
              return h('div', { key: entry.key, className: 'flex flex-col gap-1', title: entry.fullName },
                h('div', { className: 'flex items-center justify-between gap-2 text-compact tabular-nums' },
                  h('div', { className: 'flex items-center gap-1.5 min-w-0' },
                    h('span', {
                      style: {
                        width: 7,
                        height: 7,
                        borderRadius: 9999,
                        flexShrink: 0,
                        background: entry.isCurrent ? '#2563eb' : 'transparent',
                        border: entry.isCurrent ? 'none' : '1.5px solid var(--muted-foreground)'
                      }
                    }),
                    roleText && h('span', {
                      style: { fontSize: 11, padding: '0 4px', borderRadius: 4, background: 'var(--secondary)', color: 'var(--muted-foreground)', flexShrink: 0 }
                    }, roleText),
                    h('span', { className: `truncate ${entry.isCurrent ? 'font-medium text-foreground' : 'text-secondary-foreground'}` }, entry.shortName),
                    entry.isCurrent && h('span', {
                      style: { fontSize: 10, padding: '0 5px', borderRadius: 4, background: 'color-mix(in srgb, var(--primary) 14%, transparent)', color: 'var(--primary)', flexShrink: 0 }
                    }, uiText('当前', 'Active')),
                    entry.compactions > 0 && h('span', {
                      style: { fontSize: 10, padding: '0 4px', borderRadius: 9999, background: 'var(--secondary)', color: 'var(--muted-foreground)', flexShrink: 0 },
                      title: uiText(`已压缩 ${entry.compactions} 次`, `Compacted ${entry.compactions} time(s)`)
                    }, `${entry.compactions}`)),
                  h('div', { className: 'flex items-center gap-1.5 whitespace-nowrap shrink-0' },
                    entry.usedPercent != null && h('span', { className: 'font-medium text-foreground' }, `${entry.usedPercent.toFixed(1)}%`))),
                h('div', { className: 'flex items-center gap-2 tabular-nums' },
                  h('div', { style: { flex: 1, height: 4, borderRadius: 9999, overflow: 'hidden', background: 'var(--secondary)' } },
                    h('div', { style: { width: `${barPct}%`, height: '100%', background: barColor, borderRadius: 9999 } })),
                  h('span', { style: { fontSize: 11 }, className: 'text-muted-foreground whitespace-nowrap shrink-0' }, entry.maxTokens ? `${tokens(entry.usedTokens)} / ${tokens(entry.maxTokens)}` : tokens(entry.usedTokens))));
            }))),
        subEntries.length > 0 && h(R.Fragment, null,
          separator('subagents-separator'),
          h('div', { className: 'flex flex-col px-2 pt-1 pb-1.5 gap-2', 'data-testid': 'agy-subagent-contexts' },
            h(SubagentSectionHeader, { label: uiText('子智能体上下文', 'Subagents'), count: subEntries.length }),
            h('div', { className: 'flex flex-col gap-2 max-h-48 overflow-y-auto' },
              ...subEntries.map(({ meta, stats: s }) => {
                const scw = s.contextWindow || {}, stel = s.telemetry || {};
                const pct = Math.min(100, Math.max(0, scw.usedPercent ?? 0));
                const barColor = scw.usedPercent >= 95 ? 'var(--error)' : scw.usedPercent >= 80 ? 'var(--warning)' : '#2563eb';
                const dotColor = meta.status === 'running' ? '#2563eb' : meta.status === 'killed' ? 'var(--muted-foreground)' : 'var(--success)';
                return h('button', {
                  key: meta.id, type: 'button',
                  'data-testid': `agy-subagent-ctx-${meta.id}`,
                  onClick: () => { adapter.openSubagent?.(meta.id); },
                  title: `${meta.title} (${s.modelName || ''})`,
                  className: 'flex flex-col gap-1 w-full text-left rounded-md px-1.5 py-1 hover:bg-secondary/70 transition-colors cursor-pointer'
                },
                  h('div', { className: 'flex items-center justify-between gap-2 text-compact tabular-nums' },
                    h('div', { className: 'flex items-center gap-1.5 min-w-0' },
                      h('span', { style: { width: 6, height: 6, borderRadius: 9999, flexShrink: 0, background: dotColor } }),
                      h('span', { className: 'truncate font-medium text-foreground' }, meta.title),
                      s.shortModel && h('span', { style: { fontSize: 10, padding: '0 4px', borderRadius: 4, background: 'var(--secondary)', color: 'var(--muted-foreground)', flexShrink: 0 } }, s.shortModel),
                      scw.compactions > 0 && h('span', { style: { fontSize: 10, padding: '0 4px', borderRadius: 9999, background: 'var(--secondary)', color: 'var(--muted-foreground)', flexShrink: 0 }, title: uiText(`已压缩 ${scw.compactions} 次`, `Compacted ${scw.compactions}x`) }, `${scw.compactions}`)),
                    scw.usedPercent != null && h('span', { className: 'font-medium text-foreground whitespace-nowrap shrink-0' }, `${scw.usedPercent}%`)),
                  h('div', { className: 'flex items-center gap-2 tabular-nums' },
                    h('div', { style: { flex: 1, height: 4, borderRadius: 9999, overflow: 'hidden', background: 'var(--secondary)' } },
                      h('div', { style: { width: `${pct}%`, height: '100%', background: barColor, borderRadius: 9999 } })),
                    h('span', { style: { fontSize: 11 }, className: 'text-muted-foreground whitespace-nowrap shrink-0' }, scw.maxTokens ? `${tokens(scw.usedTokens)} / ${tokens(scw.maxTokens)}` : tokens(scw.usedTokens))),
                  h('div', { className: 'flex items-center flex-wrap gap-x-2.5 gap-y-0.5 tabular-nums text-muted-foreground', style: { fontSize: 11 } },
                    stel.totalTokens > 0 && h('span', null, `${uiText('总 ', 'Total ')}${tokens(stel.totalTokens)}`),
                    stel.cacheHitPercent != null && h('span', null, `${uiText('缓存 ', 'Cache ')}${stel.cacheHitPercent}%`),
                    stel.tps != null && h('span', null, `${stel.tps} tok/s`),
                    s.costUsd != null && s.costUsd > 0 && h('span', null, moneyText(s.costUsd))));
              })))));
    }

    // Last 14 request speeds with an average line and hover readout (ported from agy-powertools PR #149, MIT).
    let sparkSeq = 0;
    function TpsSparkline({ requests, avg }) {
      const [hover, setHover] = R.useState ? R.useState(null) : [null, () => {}];
      const idRef = R.useRef ? R.useRef('') : { current: '' };
      if (!idRef.current) idRef.current = `agy-spark-${++sparkSeq}`;
      const series = (Array.isArray(requests) ? requests : [])
        .map((r, i) => ({ v: Number(r?.tps), idx: i + 1, model: typeof r?.model === 'string' ? r.model : '', ts: Number(r?.timestampMs) }))
        .filter(p => Number.isFinite(p.v) && p.v > 0).slice(-14);
      if (series.length < 2) return null;
      const W = 244, H = 52, padX = 5, padTop = 7, padBot = 5;
      const vals = series.map(p => p.v), base = Number.isFinite(avg) ? avg : vals[0];
      const max = Math.max(...vals, base, 1) * 1.08, min = Math.max(0, Math.min(...vals, base) * 0.72), span = Math.max(max - min, 1);
      const toY = v => H - padBot - ((v - min) / span) * (H - padTop - padBot);
      const pts = series.map((p, i) => ({ ...p, x: padX + (i / (series.length - 1)) * (W - padX * 2), y: toY(p.v) }));
      let line = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], cx = ((a.x + b.x) / 2).toFixed(1);
        line += ` C${cx},${a.y.toFixed(1)} ${cx},${b.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
      }
      const last = pts[pts.length - 1], hp = hover != null ? pts.find(p => p.idx === hover) : null;
      const area = `${line} L${last.x.toFixed(1)},${H - 2} L${pts[0].x.toFixed(1)},${H - 2} Z`;
      const time = ms => { if (!Number.isFinite(ms)) return ''; try { return new Date(ms).toLocaleTimeString(options.language || 'zh-CN', { hour12: false }); } catch { return ''; } };
      return h('div', { className: 'px-2 py-1', 'data-testid': 'agy-throughput-sparkline' },
        h('div', { className: 'flex items-center justify-between gap-2 text-compact tabular-nums' },
          hp ? h('span', { className: 'text-foreground whitespace-nowrap shrink-0', 'data-testid': 'agy-spark-readout' }, `#${hp.idx} ${hp.v} tok/s`)
            : h('span', { className: 'text-muted-foreground' }, uiText('近期速度趋势', 'Recent speed')),
          h('span', { className: 'text-muted-foreground truncate min-w-0' }, hp
            ? [hp.model, time(hp.ts)].filter(Boolean).join(' ')
            : (Number.isFinite(avg) ? uiText(`近 ${series.length} 次 · 均值 ${avg} tok/s`, `Last ${series.length} · avg ${avg} tok/s`) : uiText(`近 ${series.length} 次`, `Last ${series.length}`)))),
        h('svg', {
          viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': uiText('近期请求速度曲线', 'Recent request speed chart'),
          style: { width: '100%', height: H, display: 'block', overflow: 'visible', cursor: 'crosshair' },
          onMouseMove: ev => {
            const rect = ev.currentTarget?.getBoundingClientRect?.(), width = rect?.width > 0 ? rect.width : W;
            const x = ((ev.clientX - (rect?.left || 0)) / width) * W;
            setHover(pts.reduce((best, p) => Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best, pts[0]).idx);
          },
          onMouseLeave: () => setHover(null)
        },
          h('defs', null, h('linearGradient', { id: idRef.current, x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0%', stopColor: 'var(--primary)', stopOpacity: '0.24' }),
            h('stop', { offset: '100%', stopColor: 'var(--primary)', stopOpacity: '0' }))),
          Number.isFinite(avg) && h('line', { 'data-testid': 'agy-spark-avg-line', x1: padX, x2: W - padX, y1: toY(avg).toFixed(1), y2: toY(avg).toFixed(1), stroke: 'var(--muted-foreground)', strokeWidth: 1, strokeDasharray: '3 3', opacity: 0.55 }),
          h('path', { d: area, fill: `url(#${idRef.current})` }),
          h('path', { d: line, fill: 'none', stroke: 'var(--primary)', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          hp
            ? h(R.Fragment, null,
              h('line', { x1: hp.x.toFixed(1), x2: hp.x.toFixed(1), y1: 2, y2: H - 2, stroke: 'var(--foreground)', strokeWidth: 1, strokeDasharray: '2 2', opacity: 0.35 }),
              h('circle', { cx: hp.x.toFixed(1), cy: hp.y.toFixed(1), r: 3.5, fill: 'var(--card, var(--background))', stroke: 'var(--primary)', strokeWidth: 2 }))
            : h('circle', { cx: last.x.toFixed(1), cy: last.y.toFixed(1), r: 2.5, fill: 'var(--primary)' })));
    }

    function SessionStatsDetails({ data }) {
      useRevision();
      const stats = data.telemetry;
      const subItems = options.subagentTelemetry && data?.conversationId === currentId()
        ? subagentList.map(meta => subagentStats.get(meta.id)).filter(Boolean)
        : [];
      let subTokens = 0, subIn = 0, subCache = 0, subReqs = 0, subTools = 0, subCost = 0, subPriced = 0;
      for (const s of subItems) {
        const st = s.telemetry || {};
        subTokens += st.totalTokens || 0;
        subIn += st.inputTokens || 0;
        subCache += st.cacheReadTokens || 0;
        subReqs += st.requestCount || 0;
        subTools += st.toolCount || 0;
        if (typeof s.costUsd === 'number' && Number.isFinite(s.costUsd)) { subCost += s.costUsd; subPriced++; }
      }
      const subCachePct = subIn + subCache > 0 ? Number((subCache / (subIn + subCache) * 100).toFixed(1)) : null;
      return h('div', { className: 'flex flex-col pb-0.5', 'data-testid': 'agy-session-stats' },
        h('div', { className: 'px-2 pt-1.5 pb-1 text-compact font-medium text-muted-foreground' }, t('会话统计')),
        data?.sqlite === false && h('p', { className: 'px-2 py-1 text-xs text-muted-foreground', 'data-testid': 'agy-remote-sqlite-hint' },
          uiText('部分统计无法显示。请在远端服务器上安装 Node.js 22.13 或更高版本。',
            'Some statistics are unavailable. Install Node.js 22.13 or later on the remote server.')),
        row('轮次 / 步数', `${stats.turnCount} / ${stats.stepCount}`, 'turns'),
        row('累计 Token', tokens(stats.totalTokens), 'tokens'),
        data.costUsd != null && row('API 参考费用', moneyText(data.costUsd), 'cost'),
        row('平均速度', stats.tps == null ? tokens(null) : `${stats.tps} tok/s`, 'speed'),
        h('div',{title:t('峰值为单次请求的最高平均速度。')},row('峰值速度', stats.peakTps == null ? tokens(null) : `${stats.peakTps} tok/s`, 'peak')),
        row('最近速度', stats.latestTps == null ? tokens(null) : `${stats.latestTps} tok/s`, 'latest'),
        h(TpsSparkline, { requests: data.requests, avg: stats.tps }),
        stats.latestCacheHitPercent != null && h('div', { title: uiText('最近一次成功请求的瞬时缓存复用占比，与左侧上下文浮窗口径一致。', 'Single-step cache share of the latest non-error request, matching the Context popover.') },
          row(uiText('本步缓存命中', 'Latest cache hit'), `${stats.latestCacheHitPercent}%`, 'cache-latest')),
        h('div', { title: uiText('本会话所有历史请求（含首轮冷启动）累计计算的总体缓存命中率。', 'Cumulative cache hit rate across every request in this session, including cold starts.') },
          row(uiText('累计缓存命中', 'Session avg cache'), stats.cacheHitPercent == null ? tokens(null) : `${stats.cacheHitPercent}%`, 'cache')),
        h(CacheObservation,{data}),
        h(k0,{trigger:uiText('更多统计','More statistics'),defaultExpanded:false},
          row('输入',tokens(stats.inputTokens),'input'),row('缓存读取',tokens(stats.cacheReadTokens),'cache-tokens'),row('输出',tokens(stats.outputTokens),'output'),
          row('思考 Token',tokens(stats.thinkingTokens),'thinking'),row('请求次数',String(stats.requestCount),'requests'),row('错误次数',String(stats.errorCount),'errors'),row('工具调用',String(stats.toolCount),'tool-count')),
        separator('time-separator'),
        row('模型用时', duration(stats.modelTimeMs), 'model'), row('工具用时', duration(stats.toolTimeMs), 'tools'),
        row('首 Token 延迟', duration(stats.avgTtftMs), 'ttft'),
        subItems.length > 0 && h(R.Fragment, null,
          separator('subagent-stats-separator'),
          h('div', { className: 'px-2 pt-1 pb-0.5' }, h(SubagentSectionHeader, { label: uiText('子智能体汇总', 'Subagents'), count: subItems.length, testId: 'agy-subagent-stats-summary' })),
          row(uiText('子智能体 Token', 'Subagent tokens'), tokens(subTokens), 'sub-total-tokens'),
          row(uiText('含子智能体总计', 'Combined total'), tokens((stats.totalTokens || 0) + subTokens), 'combined-tokens'),
          row(uiText('请求 / 工具调用', 'Requests / tools'), `${subReqs} / ${subTools}`, 'sub-reqs-tools'),
          subCachePct != null && row(uiText('子智能体缓存命中', 'Subagent cache'), `${subCachePct}%`, 'sub-cache-pct'),
          subPriced > 0 && row(uiText('子智能体参考费用', 'Subagent est. cost'), moneyText(subCost), 'sub-cost-total'),
          subPriced > 0 && data.costUsd != null && row(uiText('含子智能体总费用', 'Combined est. cost'), moneyText(data.costUsd + subCost), 'combined-cost')));
    }

    function SpeedIcon({ tps, size = 16 }) {
      // Circular dashboard dial inspired by Remix Icon dashboard-2-line, matched 1:1 to Ring (16x16 circle).
      const deg = tps == null ? -80 : Math.round(Math.max(-105, Math.min(105, (tps - 45) * 2.2)));
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', className: 'shrink-0', 'aria-hidden': true },
        h('circle', { cx: 12, cy: 12, r: 9.1, strokeWidth: 2.15 }),
        h('path', { d: 'M7.7 16.3a6.1 6.1 0 1 1 8.6 0', strokeWidth: 1.55, strokeOpacity: 0.35 }),
        h('line', { x1: 12, y1: 12.2, x2: 12, y2: 6.4, strokeWidth: 2, style: { transformOrigin: '12px 12.2px', transform: `rotate(${deg}deg)`, transition: 'transform 220ms ease-out' } }),
        h('circle', { cx: 12, cy: 12.2, r: 1.5, fill: 'currentColor', stroke: 'none' }));
    }

    function GitBranchIcon({ size = 15 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', className: 'shrink-0', 'aria-hidden': true },
        h('line', { x1: 6, y1: 3, x2: 6, y2: 15 }),
        h('circle', { cx: 18, cy: 6, r: 3 }),
        h('circle', { cx: 6, cy: 18, r: 3 }),
        h('path', { d: 'M18 9a9 9 0 0 1-9 9' }));
    }

    function gitKeyFor(conversationId, source, wsUri = adapter.workspaceUri?.(conversationId, source) || '') {
      return wsUri.replace(/^file:\/\/\/[A-Z]:/i, drive => drive.toLowerCase()) || (conversationId ? `cid:${conversationId}` : '');
    }

    async function refreshGitStatus(conversationId = currentId(), source = null, { force = false } = {}) {
      if (disposed || !options.enabled || !options.gitStatusPill) return null;
      const wsUri = adapter.workspaceUri?.(conversationId, source) || '';
      const key = gitKeyFor(conversationId, source, wsUri);
      if (!key) return null;
      if (!force && loadingGitKey === key) return gitSnapshots.get(key) || null;
      loadingGitKey = key;
      lastGitPollAt = Date.now();
      try {
        const res = await request('git.status', { conversationId, workspaceUri: wsUri, force });
        if (res && typeof res === 'object') {
          if (res.ok !== false || !gitSnapshots.has(key)) {
            gitSnapshots.set(key, res);
            if (gitSnapshots.size > 20) gitSnapshots.delete(gitSnapshots.keys().next().value);
          }
          emit();
        }
        return res;
      } catch {
        return null;
      } finally {
        if (loadingGitKey === key) loadingGitKey = '';
      }
    }

    function GitStatusPopover({ info, conversationId, source }) {
      const [expandedPath, setExpandedPath] = R.useState('');
      const [diffMap, setDiffMap] = R.useState({});
      const [loadingPath, setLoadingPath] = R.useState('');
      const [refreshing, setRefreshing] = R.useState(false);
      const wsUri = adapter.workspaceUri?.(conversationId, source) || info.repoUri || '';
      const toggleDiff = async item => {
        if (expandedPath === item.path) { setExpandedPath(''); return; }
        setExpandedPath(item.path);
        if (diffMap[item.path]) return;
        setLoadingPath(item.path);
        try {
          const res = await request('git.diff', { conversationId, workspaceUri: wsUri, path: item.path, status: item.status });
          setDiffMap(prev => ({ ...prev, [item.path]: res }));
        } catch (error) {
          setDiffMap(prev => ({ ...prev, [item.path]: { error: error.message } }));
        } finally {
          setLoadingPath(cur => cur === item.path ? '' : cur);
        }
      };
      const attachItem = async (e, item) => {
        e.stopPropagation();
        try {
          const res = await request('file.attach', { uri: item.uri, isDirectory: false, source: 'git' });
          await adapter.attachFileToComposer?.(res, source);
        } catch (error) {
          notify?.({ title: t('引用到输入框失败'), message: error.message, tag: 'agy-file-action-error' });
        }
      };
      const openItemEditor = async (e, item) => {
        e.stopPropagation();
        try {
          await request('file.openEditor', { uri: item.uri, source: 'git' });
        } catch (error) {
          notify?.({ title: uiText('在编辑器中打开失败', 'Failed to open in editor'), message: error.message, tag: 'agy-file-action-error' });
        }
      };
      const doRefresh = async () => {
        setRefreshing(true);
        setDiffMap({});
        try { await refreshGitStatus(conversationId, source, { force: true }); } finally { setRefreshing(false); }
      };
      const statusTone = st => st === 'A' || st === '?' ? 'var(--success)' : st === 'D' || st === 'U' ? 'var(--error)' : 'var(--warning)';
      const renderPatch = diffEntry => {
        if (!diffEntry) return h('div', { className: 'px-2 py-2 text-xs text-muted-foreground' }, uiText('正在读取差异…', 'Loading diff…'));
        if (diffEntry.error) return h('div', { className: 'px-2 py-2 text-xs text-error' }, diffEntry.error);
        if (diffEntry.binary) return h('div', { className: 'px-2 py-2 text-xs text-muted-foreground' }, uiText('二进制文件，不支持文本差异预览', 'Binary file'));
        if (!diffEntry.patch) return h('div', { className: 'px-2 py-2 text-xs text-muted-foreground' }, uiText('无文本行差异', 'No line changes'));
        const lines = String(diffEntry.patch).split('\n').filter((_, i, arr) => !(i === arr.length - 1 && !arr[i]));
        return h('div', { className: 'agy-git-diff-box', 'data-testid': 'agy-git-diff-preview' },
          ...lines.map((line, i) => {
            const kind = (line.startsWith('+') && !line.startsWith('+++')) ? 'add'
              : (line.startsWith('-') && !line.startsWith('---')) ? 'del'
              : line.startsWith('@@') ? 'hunk' : 'ctx';
            return h('div', { key: i, className: 'agy-git-diff-line', 'data-kind': kind }, line || ' ');
          }),
          diffEntry.truncated && h('div', { className: 'px-2 py-1 text-[11px] text-muted-foreground border-t border-border' }, uiText('差异较长，仅展示前段预览', 'Diff truncated for preview')));
      };

      return h('div', { className: 'flex flex-col pb-1', 'data-testid': 'agy-git-details' },
        h('div', { className: 'flex items-center justify-between gap-2 px-2 pt-1.5 pb-1.5 border-b border-border' },
          h('div', { className: 'flex items-center gap-1.5 min-w-0' },
            h(GitBranchIcon),
            h('span', { className: 'text-sm font-semibold text-foreground truncate', title: info.branch }, info.branch),
            (info.ahead > 0 || info.behind > 0) && h('span', { className: 'text-[11px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground tabular-nums shrink-0' }, `${info.ahead > 0 ? `↑${info.ahead}` : ''}${info.ahead > 0 && info.behind > 0 ? ' ' : ''}${info.behind > 0 ? `↓${info.behind}` : ''}`)),
          h('div', { className: 'flex items-center gap-2 shrink-0 tabular-nums text-xs' },
            info.changedCount > 0 && h('span', { className: 'text-muted-foreground' }, uiText(`${info.changedCount} 个文件`, `${info.changedCount} files`)),
            (info.additions > 0 || info.deletions > 0) && h('span', { className: 'inline-flex items-center gap-1 font-medium' },
              h('span', { style: { color: 'var(--success)' } }, `+${info.additions}`),
              h('span', { style: { color: 'var(--error)' } }, `-${info.deletions}`)),
            h('button', {
              type: 'button',
              title: uiText('刷新 Git 状态', 'Refresh Git status'),
              'aria-label': uiText('刷新 Git 状态', 'Refresh Git status'),
              'data-testid': 'agy-git-refresh-btn',
              disabled: refreshing,
              onClick: () => { void doRefresh(); },
              className: 'inline-flex items-center justify-center w-6 h-6 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer'
            }, h(dq, { name: 'refresh', size: 15 })))),
        info.changedCount === 0
          ? h('div', { className: 'px-3 py-4 text-center text-xs text-muted-foreground', 'data-testid': 'agy-git-clean' }, uiText('工作区干净，暂无未提交改动', 'Working tree clean'))
          : h('div', { className: 'flex flex-col max-h-80 overflow-y-auto pt-1', 'data-testid': 'agy-git-file-list' },
              ...(info.files || []).map(item => {
                const isOpen = expandedPath === item.path;
                return h('div', { key: item.path, className: 'flex flex-col px-1' },
                  h('div', {
                    role: 'button',
                    tabIndex: 0,
                    'data-testid': 'agy-git-file-row',
                    'data-path': item.path,
                    onClick: () => { void toggleDiff(item); },
                    onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void toggleDiff(item); } },
                    title: uiText('点击展开或收起只读 Diff 预览', 'Click to toggle read-only diff preview'),
                    className: 'flex items-center gap-1.5 px-1.5 py-1 rounded-md hover:bg-secondary/75 cursor-pointer text-xs min-w-0'
                  },
                    h('span', { className: 'font-mono font-semibold w-3.5 text-center shrink-0', style: { color: statusTone(item.status), fontSize: 11 } }, item.status),
                    h('span', { className: 'flex-1 min-w-0 truncate text-foreground', title: item.path }, item.path),
                    (item.additions > 0 || item.deletions > 0) && h('span', { className: 'inline-flex items-center gap-1 tabular-nums shrink-0 text-[11px]' },
                      item.additions > 0 && h('span', { style: { color: 'var(--success)' } }, `+${item.additions}`),
                      item.deletions > 0 && h('span', { style: { color: 'var(--error)' } }, `-${item.deletions}`)),
                    h('button', {
                      type: 'button',
                      title: t('引用到输入框'),
                      'aria-label': t('引用到输入框'),
                      'data-testid': 'agy-git-attach-btn',
                      onClick: e => { void attachItem(e, item); },
                      className: 'inline-flex items-center justify-center w-5 h-5 rounded text-muted-foreground hover:text-foreground hover:bg-secondary shrink-0 cursor-pointer'
                    }, h(dq, { name: 'attach_file', size: 14 })),
                    !isSshWindow() && h('button', {
                      type: 'button',
                      title: uiText('在编辑器中打开', 'Open in editor'),
                      'aria-label': uiText('在编辑器中打开', 'Open in editor'),
                      'data-testid': 'agy-git-open-editor-btn',
                      onClick: e => { void openItemEditor(e, item); },
                      className: 'inline-flex items-center justify-center w-5 h-5 rounded text-muted-foreground hover:text-foreground hover:bg-secondary shrink-0 cursor-pointer'
                    }, h(dq, { name: 'code', size: 14 }))),
                  isOpen && renderPatch(loadingPath === item.path ? null : diffMap[item.path]));
              }),
              info.truncatedFiles && h('div', { className: 'px-2 py-1 text-[11px] text-muted-foreground text-center' }, uiText('仅展示前 120 个变更文件', 'Showing first 120 changed files'))));
    }

    function GitStatusPill({ conversationId, source }) {
      useRevision();
      if (!options.enabled || !options.gitStatusPill) return null;
      const key = gitKeyFor(conversationId, source);
      const info = key ? gitSnapshots.get(key) : null;
      if (!info?.isRepo || info.ok === false) return null;
      const dirty = info.changedCount > 0;
      const hasLineStats = info.additions > 0 || info.deletions > 0;
      const tip = dirty
        ? uiText(`分支 ${info.branch} / ${info.changedCount} 个未提交改动 (+${info.additions} -${info.deletions})`, `Branch ${info.branch} / ${info.changedCount} uncommitted changes (+${info.additions} -${info.deletions})`)
        : uiText(`分支 ${info.branch}（工作区干净）`, `Branch ${info.branch} (clean)`);
      return h(HC, { placement: 'top-start', disableMobileSheet: false },
        h(IC, { asChild: true }, h(Uy, {
          variant: 'ghost', size: 'sm', type: 'button',
          'aria-label': uiText('Git 仓库状态', 'Git status'),
          'data-testid': 'agy-git-status-trigger',
          title: tip,
          onClick: () => { void refreshGitStatus(conversationId, source, { force: true }); },
          className: 'agy-under-trigger gap-1.5 text-muted-foreground max-w-[320px] whitespace-nowrap overflow-hidden shrink min-w-0'
        },
          h(GitBranchIcon, { size: 13.5 }),
          h('span', { className: 'text-xs truncate max-w-[180px] agy-git-branch-label' }, info.branch),
          dirty && h('span', { className: 'inline-flex items-center gap-1 text-xs tabular-nums font-medium shrink-0 agy-git-stats-label' },
            hasLineStats
              ? h(R.Fragment, null,
                  h('span', { style: { color: 'var(--success)' } }, `+${info.additions}`),
                  h('span', { style: { color: 'var(--error)' } }, `-${info.deletions}`))
              : h('span', { className: 'text-foreground' }, `${info.changedCount}`)))),
        h(JC, { className: '!w-96 max-h-[80vh] overflow-y-auto', 'data-testid': 'agy-git-popover', 'aria-label': uiText('Git 仓库状态', 'Git status'), role: 'dialog' },
          h(GitStatusPopover, { info, conversationId, source })));
    }

    function ContextVial({ data, source }) {
      const host = R.useRef(null), widget = R.useRef(null);
      const props = prism.vialProps(data, source);
      R.useLayoutEffect(() => {
        widget.current = prism.mountVial(host.current, props);
        return () => { widget.current?.unmount(); widget.current = null; };
      }, []);
      R.useLayoutEffect(() => { widget.current?.update(props); });
      return h('div', { ref: host });
    }

    function QuotaRing({ percent, inner = null, outerColor, innerColor, size = 14, strokeWidth = 2 }) {
      const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
      const half = size / 2;
      if (inner != null) {
        // Outer ring = 5-hour window, inner ring = weekly window.
        const sw = Math.max(1.4, strokeWidth * 0.8), rOuter = half - sw / 2, rInner = rOuter - sw - 1;
        const arc = (r, pct, color) => {
          const p = Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
          return [h('circle', { cx: half, cy: half, r, fill: 'none', stroke: color || 'currentColor', strokeOpacity: 0.16, strokeWidth: sw }),
            h('circle', { cx: half, cy: half, r, fill: 'none', stroke: color || 'currentColor', strokeWidth: sw, strokeLinecap: 'round',
              pathLength: 100, strokeDasharray: 100, strokeDashoffset: 100 - p, opacity: p > 0 ? 1 : 0, transform: `rotate(-90 ${half} ${half})` })];
        };
        return h('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, className: 'shrink-0 agy-codex-quota-ring', 'aria-hidden': true, 'data-testid': 'agy-dual-quota-ring' },
          ...arc(rOuter, clamped, outerColor), ...arc(rInner, inner, innerColor));
      }
      const r = (size - strokeWidth) / 2;
      return h('svg', {
        width: size,
        height: size,
        viewBox: `0 0 ${size} ${size}`,
        className: 'shrink-0 agy-codex-quota-ring',
        'aria-hidden': true
      },
        h('circle', {
          cx: half, cy: half, r,
          fill: 'none', stroke: 'currentColor', strokeOpacity: 0.16, strokeWidth
        }),
        h('circle', {
          cx: half, cy: half, r,
          fill: 'none', stroke: 'currentColor', strokeWidth,
          strokeLinecap: 'round',
          pathLength: 100,
          strokeDasharray: 100,
          strokeDashoffset: 100 - clamped,
          opacity: clamped > 0 ? 1 : 0,
          transform: `rotate(-90 ${half} ${half})`,
          style: { transition: 'stroke-dashoffset 140ms ease-out, opacity 140ms ease-out' }
        }));
    }

    function readQuotaResetMs(b, frac) {
      if (frac != null && frac >= 1 && b?.description === '') return null;
      const D = globalThis.__agyDashboard;
      if (D?.timestampToMs) return D.timestampToMs(b?.resetTime ?? b?.resetTimeMs);
      if (Number.isFinite(b?.resetTimeMs)) return b.resetTimeMs;
      if (b?.resetTime?.seconds != null) return Number(b.resetTime.seconds) * 1000 + Math.floor((Number(b.resetTime.nanos) || 0) / 1e6);
      return null;
    }

    function formatCompactQuotaReset(ms, now = Date.now()) {
      if (!Number.isFinite(ms)) return '';
      const diffMs = ms - now;
      if (diffMs <= 0) return '';
      const lang = options.language || 'zh-CN';
      const totalMin = Math.max(1, Math.ceil(diffMs / 60000));
      const days = Math.floor(totalMin / 1440);
      const hours = Math.floor((totalMin % 1440) / 60);
      const mins = totalMin % 60;
      if (lang.startsWith('zh-') || lang === 'yue') {
        const textVal = days > 0
          ? (hours > 0 ? `${days}天${hours}小时后` : `${days}天后`)
          : hours > 0
            ? (mins > 0 ? `${hours}小时${mins}分后` : `${hours}小时后`)
            : `${mins}分后`;
        return uiText(textVal, textVal);
      }
      if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
      if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
      return `${mins}m`;
    }

    function quotaGroupShortName(group) {
      const m = globalThis.__agyAccounts?.quotaGroupMeta?.(group);
      if (m?.compactName) return m.compactName;
      const name = String(group?.displayName || '').trim();
      const bIds = (group?.buckets || []).map(b => b?.bucketId || '').join(' ');
      if (/carbon/i.test(bIds) || (/carbon/i.test(name) && !/^gemini models$/i.test(name))) return 'Carbon';
      if (/argon/i.test(bIds) || (/argon/i.test(name) && !/^gemini models$/i.test(name))) return 'Argon';
      return /claude|anthropic|opus|sonnet|haiku|fable|gpt|openai|\bo[134]\b|\b3p\b/i.test(`${name} ${bIds}`) ? 'Claude/GPT' : /gemini/i.test(`${name} ${bIds}`) ? 'Gemini' : name || '-';
    }

    function resolveComposerQuota(modelLabel, winMode) {
      const groups = account?.groups;
      if (!Array.isArray(groups) || !groups.length) return null;
      const label = String(modelLabel || adapter.capabilities?.()?.model || '');
      const helperKey = globalThis.__agyAccounts?.resolveModelQuotaGroup?.(label, groups);
      const hasCarbon = groups.some(g => (/carbon/i.test(g?.displayName || '') && !/^gemini models$/i.test(String(g?.displayName || '').trim())) || (g?.buckets || []).some(b => /carbon/i.test(b?.bucketId || '')));
      const hasArgon = groups.some(g => (/argon/i.test(g?.displayName || '') && !/^gemini models$/i.test(String(g?.displayName || '').trim())) || (g?.buckets || []).some(b => /argon/i.test(b?.bucketId || '')));
      const wantKey = helperKey
        || (/claude|anthropic|opus|sonnet|haiku|fable|gpt|openai|\bo[134](?:[-_\s]|$)|\b3p\b/i.test(label) ? 'claude'
          : (hasCarbon && /carbon/i.test(label)) ? 'carbon'
          : (hasArgon && /argon/i.test(label)) ? 'argon'
          : 'gemini');
      const groupMeta = globalThis.__agyAccounts?.quotaGroupMeta;
      const matchGroup = groups.find((g, i) => {
        if (typeof groupMeta === 'function') return groupMeta(g, i).key === wantKey;
        const name = String(g?.displayName || '').trim();
        const bIds = (g?.buckets || []).map(b => b?.bucketId || '').join(' ');
        const text = `${name} ${bIds}`;
        const carbon = /carbon/i.test(bIds) || (/carbon/i.test(name) && !/^gemini models$/i.test(name));
        const argon = /argon/i.test(bIds) || (/argon/i.test(name) && !/^gemini models$/i.test(name));
        if (wantKey === 'carbon') return carbon;
        if (wantKey === 'argon') return argon;
        if (carbon || argon) return false;
        if (wantKey === 'claude') return /claude|anthropic|opus|sonnet|haiku|fable|gpt|openai|\bo[134]\b|\b3p\b/i.test(text);
        return /gemini/i.test(text);
      }) || groups[0];
      if (!matchGroup) return null;
      const readFrac = b => {
        const raw = b?.remaining?.case === 'remainingFraction' ? b.remaining.value : b?.remainingFraction;
        return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : null;
      };
      const buckets = (Array.isArray(matchGroup.buckets) ? matchGroup.buckets : []).filter(b => b && b.disabled !== true).map(b => {
        const fraction = readFrac(b);
        return {
          window: b?.window === 'weekly' || /weekly/i.test(b?.bucketId || '') ? 'weekly' : '5h',
          fraction,
          resetMs: fraction != null ? readQuotaResetMs(b, fraction) : null
        };
      }).filter(b => b.fraction != null);
      if (!buckets.length) return null;
      const fiveH = buckets.find(b => b.window === '5h') || null;
      const weekly = buckets.find(b => b.window === 'weekly') || null;
      const mode = winMode || options.composerQuotaWindow || 'auto';
      if (mode === 'both' && fiveH && weekly) {
        const lower = weekly.fraction < fiveH.fraction ? weekly : fiveH;
        return { fraction: lower.fraction, window: 'both', resetMs: lower.resetMs, fiveH: fiveH.fraction, weekly: weekly.fraction,
          fiveHResetMs: fiveH.resetMs, weeklyResetMs: weekly.resetMs, groupName: matchGroup.displayName || '', shortName: quotaGroupShortName(matchGroup) };
      }
      const active = mode === 'weekly'
        ? (weekly || fiveH)
        : mode === '5h'
          ? (fiveH || weekly)
          : (fiveH && weekly) ? (weekly.fraction < fiveH.fraction ? weekly : fiveH) : (fiveH || weekly);
      return active ? {
        fraction: active.fraction,
        fiveH: fiveH?.fraction, weekly: weekly?.fraction,
        window: active.window,
        resetMs: active.resetMs,
        groupName: matchGroup.displayName || '',
        shortName: quotaGroupShortName(matchGroup)
      } : null;
    }

    const WAVY_PERIOD = 18;
    const WAVY_SVG_WIDTH = WAVY_PERIOD * 20;
    function buildWavyPath(amp, cy = 5) {
      const half = WAVY_PERIOD / 2;
      const ctrlY = (cy - amp * 2).toFixed(2);
      const parts = [`M 0 ${cy} Q ${half / 2} ${ctrlY} ${half} ${cy}`];
      for (let x = WAVY_PERIOD; x <= WAVY_SVG_WIDTH; x += half) parts.push(`T ${x} ${cy}`);
      return parts.join(' ');
    }
    const WAVY_PATH_ACTIVE = buildWavyPath(1.65);
    const WAVY_PATH_CALM = buildWavyPath(1.2);

    function Md3WavyBar({ pct, color, active = true, animated = true, tracked = false }) {
      const clamped = Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
      const roundedPct = Math.round(clamped);
      const showFill = clamped > 0;
      const showRest = clamped < 100;
      const fillWidth = clamped >= 100 ? '100%' : clamped >= 97 ? 'calc(100% - 9px)' : `${clamped}%`;
      const strokeWidth = active ? (tracked ? 2.65 : 2.35) : 2.2;
      return h('div', {
        className: 'agy-wavy-bar',
        'aria-hidden': true,
        'data-testid': 'agy-md3-wavy-bar',
        'data-percent': String(roundedPct),
        'data-active': active ? 'true' : 'false',
        'data-animated': animated && showFill ? 'true' : 'false',
        'data-tracked': tracked ? 'true' : undefined
      },
        showFill && h('div', {
          className: 'agy-wavy-fill',
          style: { width: fillWidth, minWidth: clamped < 100 ? 6 : undefined }
        },
          h('svg', {
            className: 'agy-wavy-svg',
            viewBox: `0 0 ${WAVY_SVG_WIDTH} 10`,
            width: WAVY_SVG_WIDTH,
            height: 10,
            preserveAspectRatio: 'xMinYMid meet',
            'aria-hidden': true
          },
            h('path', {
              d: active ? WAVY_PATH_ACTIVE : WAVY_PATH_CALM,
              fill: 'none',
              stroke: color,
              strokeWidth,
              strokeLinecap: 'round',
              strokeLinejoin: 'round'
            }))),
        showRest && h('span', { className: 'agy-wavy-rest' }));
    }

    function ComposerQuotaDetails({ modelLabel, refreshing: controlledRefreshing, onRefresh, onClose }) {
      useRevision();
      const [localRefreshing, setLocalRefreshing] = R.useState ? R.useState(false) : [false, () => {}];
      const refreshing = controlledRefreshing !== undefined ? Boolean(controlledRefreshing) : localRefreshing;
      const groups = Array.isArray(account?.groups) ? account.groups : [];
      const curWin = options.composerQuotaWindow || 'auto';
      const activeQuota = resolveComposerQuota(modelLabel, curWin);
      const H = globalThis.__agyAccounts || null;
      const lang = options.language || 'zh-CN';
      const now = Date.now();
      const shortLabel = quotaGroupShortName;
      const fmtCompactReset = ms => formatCompactQuotaReset(ms, now);
      const fmtResetTip = ms => {
        if (!Number.isFinite(ms) || ms <= now) return '';
        if (H?.formatResetCountdown) return H.formatResetCountdown(ms, now, lang);
        return '';
      };
      const rows = groups.map((group, idx) => {
        const buckets = (Array.isArray(group?.buckets) ? group.buckets : [])
          .filter(b => b && b.disabled !== true)
          .map(b => {
            const raw = b?.remaining?.case === 'remainingFraction' ? b.remaining.value : b?.remainingFraction;
            const frac = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : null;
            if (frac == null) return null;
            const win = b?.window === 'weekly' || /weekly/i.test(b?.bucketId || '') ? 'weekly' : '5h';
            const pct = Math.round(frac * 100);
            const resetMs = readQuotaResetMs(b, frac);
            const est = Array.isArray(estimates) ? estimates.find(e => e && e.bucketId === b?.bucketId) : null;
            const liveFull = typeof est?.estimateUsd === 'number' && Number.isFinite(est.estimateUsd) ? est.estimateUsd : null;
            const priorFull = liveFull == null && typeof est?.priorEstimateUsd === 'number' && Number.isFinite(est.priorEstimateUsd) ? est.priorEstimateUsd : null;
            const estFullUsd = liveFull ?? priorFull;
            const isPrior = liveFull == null && priorFull != null;
            const estRemUsd = estFullUsd != null
              ? (liveFull != null && typeof est?.remainingUsd === 'number' && Number.isFinite(est.remainingUsd)
                  ? est.remainingUsd
                  : (isPrior && typeof est?.priorRemainingUsd === 'number' && Number.isFinite(est.priorRemainingUsd) ? est.priorRemainingUsd : estFullUsd * frac))
              : null;
            return { id: b?.bucketId || `${idx}-${win}`, win, pct, resetMs, estFullUsd, estRemUsd, isPrior };
          })
          .filter(Boolean);
        const ordered = [...buckets.filter(b => b.win === '5h'), ...buckets.filter(b => b.win === 'weekly')];
        if (!ordered.length) return null;
        const isCurrent = Boolean(activeQuota?.groupName && group?.displayName === activeQuota.groupName);
        return { group, idx, ordered, isCurrent };
      }).filter(Boolean);
      const hairlineStyle = { borderTop: '1px solid color-mix(in srgb, var(--border) 60%, transparent)' };
      const winItems = [
        ['auto', uiText('自动', 'Auto')],
        ['5h', '5h'],
        ['weekly', uiText('周', 'Wk')],
        ['both', uiText('双', 'Both')]
      ];
      const openBtn = h('button', {
        type: 'button',
        className: 'agy-qpop-footer-btn no-underline',
        style: { textDecoration: 'none' },
        'data-testid': 'agy-composer-quota-open-tab',
        onClick: () => { onClose?.(); openManagementTab('quota'); }
      },
        h('span', { style: { textDecoration: 'none' } }, uiText('查看用量与额度', 'View usage & quota')),
        h('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', className: 'shrink-0 opacity-65 agy-qpop-chevron', 'aria-hidden': true },
          h('path', { d: 'M9 6l6 6-6 6' })));
      return h('div', { className: 'flex flex-col agy-qpop-details', 'data-testid': 'agy-composer-quota-details' },
        h('div', {
          className: 'px-3 pt-2.5 pb-2 flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground',
          style: { fontSize: 12, lineHeight: 1.3 }
        },
          h('span', { className: 'truncate' }, uiText('账号额度', 'Account quota')),
          h('div', { className: 'flex items-center gap-1.5 shrink-0' },
            h('div', { className: 'agy-qpop-win-group', role: 'group', 'aria-label': uiText('额度周期', 'Quota window'), 'data-testid': 'agy-composer-quota-win-picker' },
              ...winItems.map(([wKey, wLabel]) => h('button', {
                key: wKey,
                type: 'button',
                className: 'agy-qpop-win-btn',
                'aria-pressed': curWin === wKey,
                'data-testid': `agy-composer-quota-win-${wKey}`,
                onClick: () => { if (curWin !== wKey) void changeSettings({ composerQuotaWindow: wKey }); }
              }, wLabel))),
            typeof dq === 'function' && h(Uy, {
              variant: 'ghost', size: 'icon', type: 'button',
              className: 'h-[22px] w-[22px] rounded-md text-muted-foreground hover:text-foreground',
              style: { width: 22, height: 22, padding: 0, border: 0 },
              disabled: refreshing,
              'aria-label': uiText('刷新当前账号额度', 'Refresh current account quota'),
              'data-testid': 'agy-composer-quota-refresh',
              onClick: () => {
                if (refreshing) return;
                if (typeof onRefresh === 'function') { onRefresh(); return; }
                setLocalRefreshing(true);
                void Promise.resolve(refreshAccount(true)).catch(() => {}).finally(() => { if (!disposed) setLocalRefreshing(false); });
              }
            }, h(dq, { name: 'refresh', size: 13, className: refreshing ? 'animate-spin' : '' })))),
        rows.length > 0
          ? rows.map(({ group, idx, ordered, isCurrent }) => h('div', {
              key: group.displayName || idx,
              className: 'border-t border-border/60 px-3 py-2.5 flex flex-col gap-2.5 agy-qpop-group',
              style: hairlineStyle,
              'data-testid': `agy-composer-quota-group-${idx}`,
              'data-active': isCurrent ? 'true' : 'false'
            },
              h('div', { className: 'flex items-center gap-2 min-w-0' },
                h('span', {
                  className: `w-1.5 h-1.5 rounded-full shrink-0${isCurrent ? ' agy-qpop-dot-active' : ''}`,
                  style: {
                    width: 6,
                    height: 6,
                    borderRadius: 9999,
                    flexShrink: 0,
                    background: isCurrent ? 'var(--primary)' : 'color-mix(in srgb, var(--muted-foreground) 42%, transparent)'
                  },
                  'aria-hidden': true
                }),
                h('span', {
                  className: 'truncate',
                  'data-testid': `agy-composer-quota-group-title-${idx}`,
                  style: {
                    fontSize: 13,
                    fontWeight: 600,
                    lineHeight: 1.3,
                    color: isCurrent ? 'var(--foreground)' : 'color-mix(in srgb, var(--foreground) 76%, transparent)'
                  }
                }, shortLabel(group))),
              ...ordered.map(b => {
                const winLabel = b.win === 'weekly' ? uiText('周', 'Weekly') : '5h';
                const resetText = fmtCompactReset(b.resetMs);
                const resetTip = fmtResetTip(b.resetMs);
                const isTracked = Boolean(isCurrent && activeQuota?.window === b.win);
                const pctColor = b.pct < 10
                  ? 'var(--error)'
                  : b.pct < 25
                    ? 'var(--warning)'
                    : isTracked
                      ? 'var(--foreground)'
                      : isCurrent
                        ? 'color-mix(in srgb, var(--foreground) 86%, transparent)'
                        : 'color-mix(in srgb, var(--foreground) 72%, transparent)';
                const barColor = b.pct < 10
                  ? 'var(--error)'
                  : b.pct < 25
                    ? 'var(--warning)'
                    : isTracked
                      ? 'var(--primary)'
                      : isCurrent
                        ? 'color-mix(in srgb, var(--primary) 78%, transparent)'
                        : 'color-mix(in srgb, var(--primary) 54%, transparent)';
                const fmtShortUsd = v => v >= 10 ? `$${Math.round(v)}` : `$${v.toFixed(1)}`;
                const wkUsdHint = b.win === 'weekly' && b.estFullUsd != null && b.estRemUsd != null
                  ? `~${fmtShortUsd(b.estRemUsd)}/${fmtShortUsd(b.estFullUsd)}`
                  : '';
                const wkUsdTip = b.win === 'weekly' && b.estFullUsd != null && b.estRemUsd != null
                  ? uiText(
                      `周限额预估${b.isPrior ? '（上轮参考）' : ''}：剩余 $${b.estRemUsd.toFixed(2)} / 满额 $${b.estFullUsd.toFixed(2)}`,
                      `Est. weekly${b.isPrior ? ' (prior cycle ref)' : ''}: $${b.estRemUsd.toFixed(2)} left / $${b.estFullUsd.toFixed(2)} cap`
                    )
                  : '';
                return h('div', {
                  key: b.id,
                  className: 'flex flex-col gap-1.5 tabular-nums',
                  'data-testid': `agy-composer-quota-bucket-${idx}-${b.win}`,
                  'data-tracked': isTracked ? 'true' : undefined
                },
                  h('div', { className: 'flex items-center justify-between gap-2' },
                    h('span', {
                      className: 'shrink-0 agy-qpop-win-label',
                      'data-tracked': isTracked ? 'true' : undefined,
                      style: isTracked ? { '--agy-track-accent': barColor } : undefined
                    }, winLabel),
                    h('span', { className: 'flex items-center gap-2 min-w-0' },
                      wkUsdHint && h('span', {
                        className: 'tabular-nums shrink-0',
                        'data-testid': `agy-composer-quota-usd-${idx}-${b.win}`,
                        style: { fontSize: 11, lineHeight: 1.3, color: 'var(--primary)', fontWeight: 500 },
                        title: wkUsdTip || undefined
                      }, wkUsdHint),
                      resetText && h('span', {
                        className: 'tabular-nums truncate',
                        style: { fontSize: 11, lineHeight: 1.3, color: 'color-mix(in srgb, var(--muted-foreground) 84%, transparent)' },
                        title: resetTip || undefined
                      }, resetText),
                      h('span', {
                        className: 'tabular-nums shrink-0',
                        style: { fontSize: 12, fontWeight: 600, lineHeight: 1.3, color: pctColor, minWidth: '2.6em', textAlign: 'right' }
                      }, `${b.pct}%`))),
                  h(Md3WavyBar, { pct: b.pct, color: barColor, active: isCurrent, animated: isCurrent, tracked: isTracked }));
              })))
          : h('div', { className: 'border-t border-border/60 px-3 py-2.5 text-muted-foreground', style: { ...hairlineStyle, fontSize: 12 } }, uiText('暂无可用额度数据', 'No quota data available')),
        h('div', { className: 'border-t border-border/60 p-1.5', style: hairlineStyle },
          typeof KC === 'function' ? h(KC, { asChild: true }, openBtn) : openBtn));
    }

    function QuotaPopover({ placement = 'top-start', trigger, modelLabel = '' }) {
      const [open, setOpen] = R.useState ? R.useState(false) : [false, () => {}];
      const [refreshing, setRefreshing] = R.useState ? R.useState(false) : [false, () => {}];
      const mountedRef = R.useRef ? R.useRef(true) : { current: true };
      const inFlightRef = R.useRef ? R.useRef(false) : { current: false };
      if (R.useEffect) {
        R.useEffect(() => {
          mountedRef.current = true;
          return () => { mountedRef.current = false; };
        }, []);
      }
      const triggerRefresh = () => {
        if (inFlightRef.current) return;
        inFlightRef.current = true;
        setRefreshing(true);
        void Promise.resolve(refreshAccount(true)).catch(() => {}).finally(() => {
          inFlightRef.current = false;
          if (!disposed && mountedRef.current) setRefreshing(false);
        });
      };
      const handleOpenChange = next => {
        const willOpen = Boolean(next);
        setOpen(willOpen);
        if (willOpen) triggerRefresh();
      };
      return h(HC, { open, onOpenChange: handleOpenChange, placement, disableMobileSheet: false },
        h(IC, { asChild: true }, trigger),
        h(JC, {
          className: '!w-[272px] max-h-[80vh] overflow-y-auto',
          'data-testid': 'agy-composer-quota-popover',
          'aria-label': uiText('账号额度', 'Account quota'),
          role: 'dialog'
        }, h(ComposerQuotaDetails, {
          modelLabel,
          refreshing,
          onRefresh: triggerRefresh,
          onClose: () => setOpen(false)
        })));
    }

    function OverviewPinButton() {
      useRevision();
      if (!options.enabled || !hasMod('chat-flow')) return null;
      const pinned = Boolean(options.pinOverview);
      const label = pinned
        ? uiText('取消固定概览面板', 'Unpin Overview panel')
        : uiText('固定概览面板（窄窗口不自动隐藏）', 'Pin Overview in narrow windows');
      return h('button', {
        type: 'button',
        className: 'agy-overview-pin-btn',
        'data-testid': 'agy-overview-pin-btn',
        'aria-pressed': pinned,
        'aria-label': label,
        title: label,
        style: pinned
          ? { color: 'var(--foreground)', background: 'transparent', opacity: 0.85 }
          : { color: 'var(--muted-foreground)', background: 'transparent', opacity: 0.55 },
        onClick: e => {
          e?.stopPropagation?.();
          void changeSettings({ pinOverview: !options.pinOverview });
        }
      }, h('svg', {
        viewBox: '0 0 24 24',
        fill: pinned ? 'currentColor' : 'none',
        stroke: 'currentColor',
        strokeWidth: pinned ? 1.2 : 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        style: { transform: pinned ? 'rotate(0deg)' : 'rotate(35deg)' },
        'aria-hidden': true
      },
      h('path', { d: 'M12 17v5' }),
      h('path', { d: 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z' })));
    }

    function InlineComposerQuota({ modelEl = null, modelLabel = '', quotaInfo = null }) {
      useRevision();
      const rawTipId = R.useId ? R.useId() : 'default';
      if (!options.enabled || !hasMod('telemetry') || !options.composerQuota) return null;
      const liveModelLabel = String((modelEl?.isConnected ? modelEl.textContent : '') || modelLabel || '').trim();
      const liveQuotaInfo = resolveComposerQuota(liveModelLabel, options.composerQuotaWindow) || quotaInfo;
      if (!liveQuotaInfo) return null;
      const mutedIndicators = options.composerIndicatorTone === 'muted';
      const quotaPct = Math.round(Math.max(0, Math.min(1, liveQuotaInfo.fraction)) * 100);
      const toneLevel = mutedIndicators ? 'normal' : quotaPct < 10 ? 'critical' : quotaPct < 25 ? 'warning' : 'normal';
      const quotaColor = toneLevel === 'critical' ? 'var(--error)' : toneLevel === 'warning' ? 'var(--warning)' : undefined;
      const dual = liveQuotaInfo.window === 'both';
      const fiveHPct = dual ? Math.round(liveQuotaInfo.fiveH * 100) : null, weeklyPct = dual ? Math.round(liveQuotaInfo.weekly * 100) : null;
      const toneFor = pct => mutedIndicators ? undefined : pct < 10 ? 'var(--error)' : pct < 25 ? 'var(--warning)' : undefined;
      const winText = liveQuotaInfo.window === 'weekly' ? uiText('周限额', 'Weekly') : '5h';
      const resetText = formatCompactQuotaReset(liveQuotaInfo.resetMs);
      const poolPrefix = liveQuotaInfo.shortName ? `${liveQuotaInfo.shortName} ` : '';
      const detailTail = dual
        ? `5h ${fiveHPct}% · ${uiText('周', 'Weekly')} ${weeklyPct}%`
        : (resetText ? `${winText} / ${resetText}` : winText);
      const tipText = dual
        ? uiText(`${poolPrefix}剩余 ${detailTail}`, `${poolPrefix}left: ${detailTail}`)
        : uiText(`${poolPrefix}剩余 ${quotaPct}% (${detailTail})`, `${poolPrefix}${quotaPct}% left (${detailTail})`);
      const tipId = `agy-quota-tip-${rawTipId}`;
      const hasPortalTip = typeof Sy === 'function';
      return h(R.Fragment, null,
        h(QuotaPopover, {
          placement: 'top-start',
          modelLabel: liveModelLabel,
          trigger: h(Uy, {
            variant: 'ghost', size: 'icon', type: 'button',
            'aria-label': tipText,
            'data-testid': 'agy-composer-quota-trigger',
            'data-placement': 'composer-inline',
            'data-indicator-tone': mutedIndicators ? 'muted' : 'semantic',
            'data-tone-level': toneLevel,
            'data-window': liveQuotaInfo.window,
            'data-percent': String(quotaPct),
            'data-tip': tipText,
            'data-tooltip-id': hasPortalTip ? tipId : undefined,
            title: hasPortalTip ? undefined : tipText,
            className: 'agy-codex-quota-btn',
            style: quotaColor && !dual ? { color: quotaColor } : undefined
          }, dual
            ? h(QuotaRing, { percent: fiveHPct, inner: weeklyPct, outerColor: toneFor(fiveHPct), innerColor: toneFor(weeklyPct), size: 15, strokeWidth: 2 })
            : h(QuotaRing, { percent: quotaPct, size: 14, strokeWidth: 2 }))
        }),
        hasPortalTip && h(Sy, { id: tipId, place: 'top' },
          h('div', { className: 'flex flex-col items-center gap-0.5 text-center tabular-nums', 'data-testid': 'agy-composer-quota-tooltip' },
            h('span', { className: 'font-medium' }, dual ? `${poolPrefix}${uiText('剩余额度', 'Remaining')}` : `${poolPrefix}${uiText(`剩余 ${quotaPct}%`, `${quotaPct}% left`)}`),
            h('span', { className: 'opacity-75 text-[11px]' }, detailTail))));
    }

    function isForegroundMainConversation(cid, sourceEl = null) {
      if (!cid) return false;
      if (sourceEl && adapter.isNestedComposer?.(sourceEl)) return false;
      try {
        const mcl = adapter.store?.()?.getState?.()?.multiConvoLayout;
        if (mcl?.rootNode?.type === 'split' && Array.isArray(mcl.rootNode.children) && mcl.focusedPaneId) {
          const leaves = [], walk = n => { if (!n) return; if (n.type === 'pane') leaves.push(n); else if (Array.isArray(n.children)) n.children.forEach(walk); };
          walk(mcl.rootNode);
          const focused = leaves.find(p => p.id === mcl.focusedPaneId);
          if (focused?.cascadeId) return focused.cascadeId === cid;
        }
      } catch {}
      try {
        const routeCid = typeof location !== 'undefined' ? location.pathname?.match(/^\/c\/([a-zA-Z0-9_-]+)/)?.[1] || '' : '';
        if (routeCid) return routeCid === cid;
      } catch {}
      const cur = currentId();
      if (cur) return cur === cid;
      return true;
    }

    function visiblePaneConversationIds() {
      const ids = new Set();
      try {
        const mcl = adapter.store?.()?.getState?.()?.multiConvoLayout;
        if (mcl?.rootNode) {
          const walk = n => {
            if (!n) return;
            if (n.type === 'pane' && n.cascadeId) ids.add(n.cascadeId);
            else if (Array.isArray(n.children)) n.children.forEach(walk);
          };
          walk(mcl.rootNode);
        }
      } catch {}
      const cur = currentId();
      if (cur) ids.add(cur);
      return ids;
    }

    function syncKeepAliveSession(cid, rawObs, isActiveTurn = false, now = Date.now(), meta = null) {
      if (!cid) return null;
      if (meta?.source && adapter.isNestedComposer?.(meta.source)) return null;
      const latestReqMs = rawObs?.lastRequestAtMs || 0;
      let sess = cacheKeepAliveSessions.get(cid);
      if (!sess) {
        sess = {
          baselineLastReqMs: latestReqMs,
          anchorAtMs: latestReqMs,
          lastTouchAtMs: latestReqMs,
          lastActiveAtMs: meta?.touchActive ? now : (latestReqMs || now),
          wasActiveTurn: Boolean(isActiveTurn),
          pingCount: 0,
          lastHitPercent: rawObs?.hitPercent ?? null,
          tripReason: '',
          pausedForTurn: false,
          compacted: false,
          inFlight: false,
          lastRawObs: rawObs || null,
          cwTokens: Number(meta?.cwTokens) || Number(rawObs?.totalInputTokens) || 0,
          payloadWarning: Boolean(meta?.payloadWarning),
          isCompactedTail: Boolean(meta?.isCompactedTail),
          modelLabel: meta?.modelLabel || rawObs?.model || '',
          source: meta?.source || null,
          quotaInfo: meta?.quotaInfo || null,
          notifyUi: meta?.notifyUi || null
        };
        cacheKeepAliveSessions.set(cid, sess);
        const mapCap = Math.min(512, Math.max(64, (options.cacheKeepAliveMaxSessions || 5) + (options.cacheHotCompactMaxSessions || 5) + 16));
        if (cacheKeepAliveSessions.size > mapCap) {
          for (const [oldCid, oldSess] of cacheKeepAliveSessions.entries()) {
            if (oldCid !== cid && !oldSess.inFlight && !isForegroundMainConversation(oldCid, oldSess.source)) {
              cacheKeepAliveSessions.delete(oldCid);
              if (cacheKeepAliveSessions.size <= mapCap) break;
            }
          }
        }
        return sess;
      }
      if (rawObs) sess.lastRawObs = rawObs;
      if (meta) {
        if (Number(meta.cwTokens) > 0 || sess.cwTokens === 0) sess.cwTokens = Number(meta.cwTokens) || Number(rawObs?.totalInputTokens) || sess.cwTokens || 0;
        if (typeof meta.payloadWarning === 'boolean') sess.payloadWarning = meta.payloadWarning;
        if (typeof meta.isCompactedTail === 'boolean') sess.isCompactedTail = meta.isCompactedTail;
        if (meta.modelLabel || rawObs?.model) sess.modelLabel = meta.modelLabel || rawObs?.model || sess.modelLabel;
        if (meta.source !== undefined) sess.source = meta.source;
        if (meta.quotaInfo !== undefined) sess.quotaInfo = meta.quotaInfo;
        if (meta.notifyUi !== undefined) sess.notifyUi = meta.notifyUi;
        if (meta.touchActive) sess.lastActiveAtMs = Math.max(sess.lastActiveAtMs || 0, now);
      }
      if (isActiveTurn && !sess.inFlight) {
        sess.wasActiveTurn = true;
        if (latestReqMs > (sess.baselineLastReqMs || 0)) {
          sess.baselineLastReqMs = latestReqMs;
          sess.lastTouchAtMs = Math.max(sess.lastTouchAtMs || 0, latestReqMs);
        }
        sess.anchorAtMs = now;
        sess.lastActiveAtMs = now;
        sess.pingCount = 0;
        if (rawObs?.hitPercent != null) sess.lastHitPercent = rawObs.hitPercent;
        sess.tripReason = '';
        sess.pausedForTurn = false;
        sess.compacted = false;
        return sess;
      }
      if (sess.wasActiveTurn && !sess.inFlight) {
        // Turn just transitioned from running -> truly idle: start counting totalIdleMs fresh from turn completion!
        sess.wasActiveTurn = false;
        sess.anchorAtMs = now;
        sess.lastActiveAtMs = now;
        if (latestReqMs > (sess.baselineLastReqMs || 0)) {
          sess.baselineLastReqMs = latestReqMs;
          sess.lastTouchAtMs = Math.max(sess.lastTouchAtMs || 0, latestReqMs);
        } else {
          sess.lastTouchAtMs = Math.max(sess.lastTouchAtMs || 0, now);
        }
        sess.pingCount = 0;
      } else if (latestReqMs > (sess.baselineLastReqMs || 0) && !sess.inFlight) {
        sess.baselineLastReqMs = latestReqMs;
        sess.anchorAtMs = latestReqMs;
        sess.lastTouchAtMs = Math.max(sess.lastTouchAtMs || 0, latestReqMs);
        sess.lastActiveAtMs = Math.max(sess.lastActiveAtMs || 0, latestReqMs);
        sess.pingCount = 0;
        sess.lastHitPercent = rawObs?.hitPercent ?? sess.lastHitPercent;
        sess.tripReason = '';
        sess.pausedForTurn = false;
        sess.compacted = false;
      }
      return sess;
    }

    const payloadMb = 1024 * 1024;
    const payloadOverLimit = cw => Number.isFinite(cw?.activePayloadBytes)
      && cw.activePayloadBytes >= (options.payloadWarnMb ?? 6) * payloadMb;

    function ingestStateForKeepAlive(cid, dataObj, now = Date.now()) {
      if (!cid || !dataObj || dataObj._degraded) return;
      const calReqs = dashboard?.requests || dataObj?.modelCacheTtls || null;
      const rawObs = globalThis.__agyDashboard?.cacheObservation
        ? (globalThis.__agyDashboard.cacheObservation(dataObj?.requests || [], now, cid, calReqs)
          || globalThis.__agyDashboard.cacheObservation(dataObj?.requests || [], now, '', calReqs))
        : null;
      const overPayload = payloadOverLimit(dataObj?.contextWindow);
      if (!rawObs && !overPayload && !cacheKeepAliveSessions.has(cid)) return;
      const isActive = Boolean(isExecActive(adapter.executionState?.(cid)));
      const isFg = isForegroundMainConversation(cid, null);
      syncKeepAliveSession(cid, rawObs, isActive, now, {
        cwTokens: Number(dataObj?.contextWindow?.usedTokens) || Number(rawObs?.totalInputTokens) || 0,
        payloadWarning: overPayload,
        isCompactedTail: Boolean(dataObj?.contextWindow?.compacted || dataObj?.compacted),
        modelLabel: rawObs?.model || '',
        touchActive: isFg
      });
    }

    function canCompactIdleConversation(cid, source, { allowBackground = false } = {}) {
      const allowedTarget = allowBackground ? Boolean(cid) : isForegroundMainConversation(cid, source);
      return allowedTarget && !cacheKeepAliveSessions.get(cid)?.inFlight
        && typeof adapter.sendBackgroundCompact === 'function' && !isExecActive(adapter.executionState?.(cid))
        && Boolean(adapter.isConversationIdleForKeepAlive?.(cid));
    }

    function compactIdleConversation(cid, source, refresh, { allowBackground = false, onSettled = null } = {}) {
      if (!canCompactIdleConversation(cid, source, { allowBackground })) {
        onSettled?.({ ok: false, reason: 'not_idle' });
        return false;
      }
      const sess = syncKeepAliveSession(cid, null);
      sess.inFlight = true;
      refresh?.();
      let outcome = { ok: false, reason: 'error' };
      void adapter.sendBackgroundCompact(cid).then(result => {
        outcome = result || { ok: false, reason: 'error' };
        if (result?.ok || result?.reason === 'already_compacted') sess.compacted = true;
        else if (result?.reason !== 'busy') sess.tripReason = 'error';
      }).catch(() => {
        sess.tripReason = 'error';
      }).finally(() => {
        sess.inFlight = false;
        refresh?.();
        onSettled?.(outcome);
      });
      return true;
    }

    function formatAutoCompactK(tok) {
      const n = Number(tok) || 0;
      if (n <= 0) return '';
      return n % 1000 === 0 ? String(n / 1000) : String(Number((n / 1000).toFixed(1)));
    }

    function parseAutoCompactInput(raw, maxTokens = 0) {
      const s = String(raw ?? '').trim().toLowerCase().replace(/,/g, '');
      if (!s || s === '0' || s === '0k' || s === 'off' || s === '关' || s === '关闭') return 0;
      let tok;
      if (s.endsWith('%')) {
        const pct = Number(s.slice(0, -1));
        if (!Number.isFinite(pct)) return null;
        if (pct <= 0) return 0;
        const cap = Number(maxTokens) > 0 ? Number(maxTokens) : 1000000;
        tok = Math.round((pct / 100) * cap);
      } else if (s.endsWith('m')) {
        const num = Number(s.slice(0, -1));
        if (!Number.isFinite(num)) return null;
        if (num <= 0) return 0;
        tok = Math.round(num * 1000000);
      } else if (s.endsWith('w') || s.endsWith('万')) {
        const num = Number(s.slice(0, -1));
        if (!Number.isFinite(num)) return null;
        if (num <= 0) return 0;
        tok = Math.round(num * 10000);
      } else {
        const hasK = s.endsWith('k');
        const num = Number(hasK ? s.slice(0, -1) : s);
        if (!Number.isFinite(num)) return null;
        if (num <= 0) return 0;
        // Bare numbers within the documented 1–2000k range are k; anything larger is raw tokens.
        tok = !hasK && num > 2000 ? Math.round(num) : Math.round(num * 1000);
      }
      return Math.max(1000, Math.min(2000000, tok));
    }

    function autoCompactTurnSig(dataObj) {
      const turns = Array.isArray(dataObj?.turns) ? dataObj.turns : [];
      if (turns.length > 0) {
        const last = turns.at(-1);
        return `t:${turns.length}:${last?.stepIndexEnd ?? last?.turnNumber ?? ''}`;
      }
      const reqLen = Array.isArray(dataObj?.requests) ? dataObj.requests.length : 0;
      const used = Number(dataObj?.contextWindow?.usedTokens) || 0;
      return `r:${reqLen}:${used}`;
    }

    function maybeTriggerAutoCompact(cid, dataObj, source = null) {
      if (disposed || !cid || !dataObj || dataObj._degraded || !options.enabled || !hasMod('telemetry')) return false;
      const threshold = Number(options.autoCompactTokens) || 0;
      if (threshold <= 0) return false;
      if (source && adapter.isNestedComposer?.(source)) return false;
      const isVisibleTarget = Boolean(source) || isForegroundMainConversation(cid, source) || visiblePaneConversationIds().has(cid);
      if (!isVisibleTarget) return false;

      const cw = dataObj.contextWindow || {};
      const usedTokens = Number(cw.usedTokens) || 0;
      const sig = autoCompactTurnSig(dataObj);
      let entry = autoCompactLedger.get(cid);
      if (!entry) {
        entry = { inFlight: false, compactedSig: '', failedSig: '', lastThreshold: threshold };
        autoCompactLedger.set(cid, entry);
        if (autoCompactLedger.size > 128) autoCompactLedger.delete(autoCompactLedger.keys().next().value);
      }
      if (entry.lastThreshold !== threshold) {
        entry.lastThreshold = threshold;
        entry.failedSig = '';
      }
      const sess = cacheKeepAliveSessions.get(cid);
      const rawCompacted = Boolean(cw.compacted || dataObj.compacted);
      if (!rawCompacted && entry.compactedSig && entry.compactedSig !== sig && sess?.compacted) {
        sess.compacted = false;
      }
      if (rawCompacted || sess?.compacted) {
        entry.compactedSig = sig;
        return false;
      }
      if (usedTokens < threshold || entry.inFlight || entry.compactedSig === sig || entry.failedSig === sig) {
        return false;
      }
      if (!canCompactIdleConversation(cid, source, { allowBackground: true })) return false;
      entry.inFlight = true;
      return compactIdleConversation(cid, source, emit, {
        allowBackground: true,
        onSettled: res => {
          entry.inFlight = false;
          if (res?.ok || res?.reason === 'already_compacted') entry.compactedSig = sig;
          else if (res?.reason && res.reason !== 'busy' && res.reason !== 'not_idle') entry.failedSig = sig;
          emit();
        }
      });
    }

    function checkAllAutoCompacts() {
      if (disposed || !options.enabled || !hasMod('telemetry') || !(Number(options.autoCompactTokens) > 0)) return;
      for (const cid of visiblePaneConversationIds()) {
        const d = stateForConversation(cid);
        if (d) maybeTriggerAutoCompact(cid, d, null);
      }
    }

    function AutoCompactIcon({ size = 13.5, spinning = false }) {
      return h('svg', {
        viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': true,
        className: spinning ? 'shrink-0 agy-cache-arc-spin' : 'shrink-0',
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round'
      },
        spinning
          ? h('path', { d: 'M8 2a6 6 0 1 0 6 6' })
          : h(R.Fragment, null,
              h('path', { d: 'M3 5.5h10M5.5 2.5L8 5l2.5-2.5M3 10.5h10M5.5 13.5L8 11l2.5 2.5' })));
    }

    function AutoCompactPill({ data, cid, source, mutedIndicators, compactIndicators }) {
      const cw = data?.contextWindow || {};
      const threshold = Number(options.autoCompactTokens) || 0;
      const displayVal = threshold > 0 ? formatAutoCompactK(threshold) : '';
      const ledgerEntry = cid ? autoCompactLedger.get(cid) : null;
      const sess = cid ? cacheKeepAliveSessions.get(cid) : null;
      const inFlight = Boolean(ledgerEntry?.inFlight || sess?.inFlight);
      const usedTokens = Number(cw.usedTokens) || 0;
      const isCompacted = Boolean(cw.compacted || data?.compacted || sess?.compacted);
      const overThreshold = threshold > 0 && usedTokens >= threshold && !isCompacted;
      const execNow = cid ? adapter.executionState?.(cid) : null;
      const isIdle = Boolean(cid && !isExecActive(execNow) && (!adapter.isConversationIdleForKeepAlive || adapter.isConversationIdleForKeepAlive(cid)));

      R.useEffect(() => {
        if (cid && threshold > 0) maybeTriggerAutoCompact(cid, data, source);
      }, [cid, usedTokens, isCompacted, threshold, isIdle]);

      const pillColor = mutedIndicators
        ? undefined
        : inFlight
          ? 'var(--primary)'
          : overThreshold
            ? 'var(--warning, #f59e0b)'
            : undefined;

      const tip = inFlight
        ? uiText('正在自动执行 /compact 压缩上下文…', 'Running /compact automatically…')
        : overThreshold
          ? uiText(`已达压缩阈值 ${tokens(threshold)}，本轮回复结束后自动执行 /compact`, `Reached ${tokens(threshold)}; /compact will run once this turn finishes`)
          : threshold > 0
            ? uiText(`自动压缩阈值 ${tokens(threshold)}：达标后在轮次结束时自动执行 /compact（填 0 或清空关闭）`, `Auto-compact at ${tokens(threshold)} when turn ends (0 or clear to disable)`)
            : uiText('输入自动压缩阈值（单位 k，如填 200 代表满 200k 自动执行 /compact；支持 50%）', 'Auto-compact threshold in k tokens (e.g. 200 = auto /compact at 200k; 50% supported)');

      const commit = ev => {
        const el = ev?.currentTarget || ev?.target;
        const parsed = parseAutoCompactInput(el?.value, cw.maxTokens);
        const next = parsed == null ? threshold : parsed;
        const nextDisplay = next > 0 ? formatAutoCompactK(next) : '';
        if (el && el.value !== nextDisplay) el.value = nextDisplay;
        if (next !== threshold) {
          void changeSettings({ autoCompactTokens: next });
        } else if (next > 0 && cid) {
          maybeTriggerAutoCompact(cid, data, source);
        }
      };

      return h('label', {
        className: 'agy-auto-compact-pill',
        'data-testid': 'agy-auto-compact-pill',
        'data-indicator-tone': mutedIndicators ? 'muted' : 'semantic',
        'data-indicator-compact': compactIndicators ? 'true' : undefined,
        'data-active': threshold > 0 ? 'true' : undefined,
        'data-over-threshold': overThreshold ? 'true' : undefined,
        title: tip,
        style: { color: pillColor },
        onClick: ev => ev.stopPropagation?.()
      },
        h(AutoCompactIcon, { size: 13.5, spinning: inFlight }),
        !compactIndicators && h('span', { className: 'agy-under-compact-prefix whitespace-nowrap' },
          inFlight ? uiText('压缩中…', 'Compacting…') : uiText('压缩', 'Compact')),
        !inFlight && h(R.Fragment, null,
          h('input', {
            key: `auto-compact:${displayVal}`,
            type: 'text',
            inputMode: 'decimal',
            maxLength: 8,
            defaultValue: displayVal,
            placeholder: uiText('关', 'Off'),
            'aria-label': uiText('自动压缩阈值 (k Tokens)', 'Auto-compact threshold (k tokens)'),
            'data-testid': 'agy-auto-compact-input',
            className: 'agy-auto-compact-input',
            onBlur: commit,
            onKeyDown: ev => {
              ev.stopPropagation?.();
              if (ev?.key === 'Enter') {
                ev.preventDefault?.();
                if (typeof ev.currentTarget?.blur === 'function') ev.currentTarget.blur();
                else commit(ev);
              } else if (ev?.key === 'Escape') {
                ev.preventDefault?.();
                const el = ev.currentTarget || ev.target;
                if (el) el.value = displayVal;
                el?.blur?.();
              }
            }
          }),
          h('span', { className: 'text-[11px] opacity-80 select-none' }, 'k')));
    }

    function keepAliveQuota(model, fallback) {
      return resolveComposerQuota(model || '', 'auto') || fallback;
    }

    function computeKeepAlivePools(now = Date.now()) {
      const visibleIds = visiblePaneConversationIds();
      const maxKeepAliveSessions = Number.isInteger(options.cacheKeepAliveMaxSessions) ? options.cacheKeepAliveMaxSessions : 5;
      const maxCompactSessions = Number.isInteger(options.cacheHotCompactMaxSessions) ? options.cacheHotCompactMaxSessions : 5;
      const candidates = [];
      for (const [itemCid, itemSess] of cacheKeepAliveSessions.entries()) {
        const effObs = buildEffectiveCacheObservation(itemSess.lastRawObs, itemSess, now);
        if (!effObs) continue;
        const isFg = isForegroundMainConversation(itemCid, itemSess.source || null);
        const isVis = isFg || visibleIds.has(itemCid);
        const canBg = isVis || (adapter.canKeepAliveBackground ? adapter.canKeepAliveBackground(itemCid) : true);
        candidates.push({
          cid: itemCid,
          contextTokens: itemSess.cwTokens || Number(effObs.totalInputTokens) || 0,
          payloadOverLimit: Boolean(itemSess.payloadWarning),
          pingCount: itemSess.pingCount || 0,
          lastTouchAtMs: itemSess.lastTouchAtMs || effObs.lastRequestAtMs || 0,
          assumedWindowMs: effObs.assumedWindowMs || 0,
          lastActiveAtMs: itemSess.lastActiveAtMs || itemSess.lastTouchAtMs || 0,
          isForeground: isFg,
          isVisible: isVis,
          pausedForTurn: Boolean(itemSess.pausedForTurn),
          quotaPaused: globalThis.__agyDashboard?.isLowQuotaForKeepAlive?.(keepAliveQuota(itemSess.modelLabel || effObs.model, itemSess.quotaInfo), options.cacheKeepAliveMinQuotaPercent),
          tripReason: itemSess.tripReason || '',
          compacted: Boolean(itemSess.compacted),
          isCompactedTail: Boolean(itemSess.isCompactedTail),
          canSendBackground: canBg
        });
      }
      const selectFn = globalThis.__agyDashboard?.evaluateCacheKeepAliveState?.selectPools;
      if (typeof selectFn === 'function') {
        return selectFn(candidates, {
          minContextTokens: options.cacheKeepAliveMinTokens,
          hotCompactMinTokens: options.cacheHotCompactMinTokens,
          maxPings: options.cacheKeepAliveMaxPings,
          maxKeepAliveSessions,
          maxCompactSessions,
          now
        });
      }
      const fgOnly = candidates.filter(c => c.isForeground).map(c => c.cid);
      return {
        keepAlivePool: new Set(fgOnly.slice(0, maxKeepAliveSessions)),
        compactPool: new Set(maxCompactSessions > 0 ? fgOnly.slice(0, maxCompactSessions) : []),
        keepAliveLimit: maxKeepAliveSessions,
        compactLimit: maxCompactSessions
      };
    }

    function drainNextKeepAliveInQueue(excludeCid = '') {
      clearTimeout(keepAliveRetryTimer);
      if (disposed || !options.enabled || !options.cacheKeepAlive) return;
      Promise.resolve().then(() => {
        if (!disposed) dispatchDueKeepAlive(Date.now(), excludeCid);
      });
    }

    function dispatchDueKeepAlive(now = Date.now(), excludeCid = '') {
      if (disposed || !options.enabled || !hasMod('telemetry') || !options.cacheKeepAlive || keepAliveQueueBusy) return;
      const evalFn = globalThis.__agyDashboard?.evaluateCacheKeepAliveState;
      if (typeof evalFn !== 'function' || !cacheKeepAliveSessions.size) return;
      const { keepAlivePool, compactPool } = computeKeepAlivePools(now);
      const due = [];
      for (const [itemCid, itemSess] of cacheKeepAliveSessions.entries()) {
        if (!itemCid || itemCid === excludeCid || !itemSess || itemSess.inFlight) continue;
        const isTurnActive = Boolean(isExecActive(adapter.executionState?.(itemCid)));
        syncKeepAliveSession(itemCid, itemSess.lastRawObs, isTurnActive, now);
        const effObs = buildEffectiveCacheObservation(itemSess.lastRawObs, itemSess, now);
        if (!effObs || effObs.assumedWindowMs == null) continue;
        const isFg = isForegroundMainConversation(itemCid, itemSess.source || null);
        const isIdle = Boolean(!isTurnActive && (adapter.isConversationIdleForKeepAlive ? adapter.isConversationIdleForKeepAlive(itemCid) : true));
        const qInfo = keepAliveQuota(itemSess.modelLabel || effObs.model, itemSess.quotaInfo);
        const st = evalFn({
          observation: effObs,
          contextTokens: itemSess.cwTokens || Number(effObs.totalInputTokens) || 0,
          minContextTokens: options.cacheKeepAliveMinTokens,
          hotCompactMinTokens: options.cacheHotCompactMinTokens,
          payloadOverLimit: Boolean(itemSess.payloadWarning),
          maxPings: options.cacheKeepAliveMaxPings,
          isForeground: isFg,
          inKeepAlivePool: keepAlivePool.has(itemCid),
          inCompactPool: compactPool.has(itemCid),
          isIdle,
          isCompactedTail: Boolean(itemSess.isCompactedTail),
          keepAliveEnabled: true,
          pausedForTurn: Boolean(itemSess.pausedForTurn),
          inFlight: Boolean(itemSess.inFlight || adapter.keepAliveInFlight === itemCid),
          sessionState: itemSess,
          quotaInfo: qInfo,
          minQuotaPercent: options.cacheKeepAliveMinQuotaPercent,
          lastTypingAtMs: lastComposerTypingAtMs,
          now
        });
        if (st?.action === 'ping' && typeof adapter.sendKeepAlivePing === 'function') {
          due.push({ cid: itemCid, sess: itemSess, action: 'ping', remainingMs: st.remainingMs ?? Number.POSITIVE_INFINITY, isFg });
        } else if (st?.action === 'compact' && canCompactIdleConversation(itemCid, itemSess.source || null, { allowBackground: true })) {
          due.push({ cid: itemCid, sess: itemSess, action: 'compact', remainingMs: st.remainingMs ?? Number.POSITIVE_INFINITY, isFg });
        }
      }
      if (!due.length) return;
      due.sort((a, b) => (a.remainingMs - b.remainingMs) || (a.isFg === b.isFg ? 0 : (a.isFg ? -1 : 1)));
      const target = due[0];
      keepAliveQueueBusy = true;
      if (target.action === 'ping') {
        target.sess.inFlight = true;
        target.sess.notifyUi?.();
        void Promise.resolve(adapter.sendKeepAlivePing(target.cid)).then(res => {
          target.sess.inFlight = false;
          if (!res || !res.ok) {
            if (res?.reason === 'error') target.sess.tripReason = 'error';
            return;
          }
          const verifyFn = globalThis.__agyDashboard?.verifyKeepAlivePingResult;
          const check = typeof verifyFn === 'function'
            ? verifyFn({ pingRequest: { inputTokens: res.inputTokens, cacheReadTokens: res.cacheReadTokens, error: res.error } })
            : { ok: true, hitPercent: null };
          if (!check.ok) {
            target.sess.tripReason = check.tripReason || 'low_hit';
          } else {
            target.sess.pingCount = (target.sess.pingCount || 0) + 1;
            target.sess.lastTouchAtMs = res.timestampMs || Date.now();
            if (check.hitPercent != null) target.sess.lastHitPercent = check.hitPercent;
          }
        }).catch(() => {
          target.sess.inFlight = false;
          target.sess.tripReason = 'error';
        }).finally(() => {
          target.sess.inFlight = false;
          keepAliveQueueBusy = false;
          target.sess.notifyUi?.();
          emit();
          if (due.length > 1) drainNextKeepAliveInQueue(target.cid);
        });
      } else {
        compactIdleConversation(target.cid, target.sess.source || null, () => target.sess.notifyUi?.(), {
          allowBackground: true,
          onSettled: () => {
            keepAliveQueueBusy = false;
            emit();
            if (due.length > 1) drainNextKeepAliveInQueue(target.cid);
          }
        });
      }
    }

    function buildEffectiveCacheObservation(rawObs, sess, now) {
      if (!rawObs) return null;
      if (!sess || !sess.lastTouchAtMs || sess.lastTouchAtMs <= (rawObs.lastRequestAtMs || 0)) return rawObs;
      const windowMs = rawObs.assumedWindowMs || 300000;
      const ageMs = Math.max(0, now - sess.lastTouchAtMs);
      return {
        ...rawObs,
        lastRequestAtMs: sess.lastTouchAtMs,
        ageMs,
        hitPercent: sess.lastHitPercent ?? rawObs.hitPercent,
        dropAttribution: (sess.lastHitPercent != null && sess.lastHitPercent >= 50) ? null : rawObs.dropAttribution,
        remainingMs: Math.max(0, windowMs - ageMs)
      };
    }

    function ThermalCacheIcon({ percent = 0, stage = 'cold', keepAliveOn = false, size = 14 }) {
      const r = 6.2, c = 2 * Math.PI * r;
      const clamped = stage === 'warming' ? 72 : Math.max(0, Math.min(100, Number(percent) || 0));
      const dashOffset = c * (1 - clamped / 100);
      const cls = stage === 'warming'
        ? 'shrink-0 agy-cache-arc-spin'
        : (stage === 'expiring' && clamped < 33 ? 'shrink-0 -rotate-90 agy-cache-arc-expiring' : 'shrink-0 -rotate-90');
      return h('svg', { width: size, height: size, viewBox: '0 0 18 18', className: cls, 'aria-hidden': true },
        h('circle', { cx: 9, cy: 9, r, fill: 'none', stroke: 'currentColor', strokeOpacity: 0.16, strokeWidth: 2 }),
        clamped > 0 && h('circle', {
          cx: 9, cy: 9, r, fill: 'none', stroke: 'currentColor', strokeWidth: 2,
          strokeLinecap: 'round', strokeDasharray: c.toFixed(2), strokeDashoffset: dashOffset.toFixed(2)
        }),
        stage === 'tripped'
          ? h('circle', { cx: 9, cy: 9, r: 2.3, fill: 'currentColor' })
          : keepAliveOn
            ? h('circle', { cx: 9, cy: 9, r: 2.1, fill: 'currentColor', fillOpacity: stage === 'cold' ? 0.45 : 0.92 })
            : h('circle', { cx: 9, cy: 9, r: 1.5, fill: 'currentColor', fillOpacity: 0.42 }));
    }

    function tripReasonLabel(reason, windowMs = 300000) {
      if (reason === 'low_hit') return uiText('缓存命中率低于 50%（疑似跨节点派单），已自动熔断防空烧额度', 'Cache hit fell below 50%; auto-paused to prevent uncached quota burn');
      if (reason === 'expired_sleep') return uiText(`设备休眠或间隔已超过 ${formatCacheWindowLabel(windowMs)}，本轮缓存已自然冷却`, `Device slept or idle exceeded ${formatCacheWindowLabel(windowMs)}; cache cooled down`);
      if (reason === 'error') return uiText('续命请求遇到网络或限流异常，本轮已自动停手', 'Keep-alive hit a network or rate-limit error and stopped');
      return '';
    }

    function dropAttributionInfo(attr, prefixLockOn = true) {
      if (!attr || !attr.cause) return null;
      const gapText = duration(attr.gapMs);
      if (attr.cause === 'compacted') {
        return {
          title: uiText('压缩或回退后重建缓存', 'Rebuilding after compact'),
          detail: uiText('上次压缩或回退改写了上下文，本轮重新预热属于正常现象。', 'Context was compacted or rewound; rebuilding cache on this turn is expected.'),
          tone: 'muted'
        };
      }
      if (attr.cause === 'model_switch') {
        return {
          title: uiText('切换模型导致缓存重置', 'Reset by model switch'),
          detail: uiText(
            `模型由 ${attr.prevModel || '?'} 切换为 ${attr.curModel || '?'}，云端前缀缓存不跨模型复用。`,
            `Switched from ${attr.prevModel || '?'} to ${attr.curModel || '?'}; prefix cache does not carry across models.`
          ),
          tone: 'warning'
        };
      }
      if (attr.cause === 'account_switch') {
        return {
          title: uiText('切换账号导致缓存重置', 'Reset by account switch'),
          detail: uiText('会话中途切换了账号，云端前缀缓存不跨账号共享。', 'Switched accounts mid-session; cloud prefix cache is not shared across accounts.'),
          tone: 'warning'
        };
      }
      if (attr.cause === 'ttl_expired') {
        return {
          title: uiText('闲置超时自然冷却', 'Expired after idle gap'),
          detail: uiText(
            `距上次请求间隔 ${gapText}，命中率由 ${attr.prevHit}% 降至 ${attr.curHit}%，云端缓存已自然过期。`,
            `Hit rate fell from ${attr.prevHit}% to ${attr.curHit}% after ${gapText} idle; cloud prefix expired.`
          ),
          tone: 'muted'
        };
      }
      return {
        title: uiText('短间隔缓存骤降', 'Unexpected cache drop'),
        detail: uiText(
          `同模型仅隔 ${gapText} 命中率由 ${attr.prevHit}% 降至 ${attr.curHit}%，疑似头部提示词或工具变动或云端换节点${prefixLockOn ? '' : '（建议开启「焊死第 1 页前缀」）'}。`,
          `Hit rate fell from ${attr.prevHit}% to ${attr.curHit}% after ${gapText} on the same model; likely prompt/tool prefix change or server reroute${prefixLockOn ? '' : ' (enable Freeze Page-1 prefix)'}.`
        ),
        tone: 'warning'
      };
    }

    function ComposerCachePill({ data, cid, source, quotaInfo, mutedIndicators, compactIndicators, visible }) {
      const [now, setNow] = R.useState(Date.now);
      const [, bumpLocal] = R.useState(0);
      const forceRender = () => bumpLocal(v => v + 1);

      const execNow = cid ? adapter.executionState?.(cid) : null;
      const isTurnActiveNow = Boolean(isExecActive(execNow));
      const calReqs = dashboard?.requests || data?.modelCacheTtls || null;
      const rawObs = globalThis.__agyDashboard?.cacheObservation
        ? (globalThis.__agyDashboard.cacheObservation(data?.requests || [], now, cid, calReqs)
          || globalThis.__agyDashboard.cacheObservation(data?.requests || [], now, '', calReqs))
        : null;
      const cwTokens = Number(data?.contextWindow?.usedTokens) || Number(rawObs?.totalInputTokens) || 0;
      const payloadWarning = payloadOverLimit(data?.contextWindow);
      const isForeground = isForegroundMainConversation(cid, source);
      const isIdle = Boolean(cid && !isTurnActiveNow && (adapter.isConversationIdleForKeepAlive ? adapter.isConversationIdleForKeepAlive(cid) : true));
      const isCompactedTail = Boolean(data?.contextWindow?.compacted || data?.compacted);
      const sess = data ? syncKeepAliveSession(cid, rawObs, isTurnActiveNow, now, {
        cwTokens,
        payloadWarning,
        isCompactedTail,
        modelLabel: rawObs?.model || '',
        source,
        quotaInfo,
        notifyUi: () => { setNow(Date.now()); forceRender(); },
        touchActive: isForeground
      }) : cacheKeepAliveSessions.get(cid) || null;
      const obs = buildEffectiveCacheObservation(rawObs, sess, now);
      const pools = options.cacheKeepAlive ? computeKeepAlivePools(now) : null;
      const evalFn = globalThis.__agyDashboard?.evaluateCacheKeepAliveState;
      const evalState = typeof evalFn === 'function'
        ? evalFn({
          observation: obs,
          contextTokens: cwTokens,
          minContextTokens: options.cacheKeepAliveMinTokens,
          hotCompactMinTokens: options.cacheHotCompactMinTokens,
          payloadOverLimit: payloadWarning,
          maxPings: options.cacheKeepAliveMaxPings,
          isForeground,
          inKeepAlivePool: pools ? pools.keepAlivePool.has(cid) : isForeground,
          inCompactPool: pools ? pools.compactPool.has(cid) : isForeground,
          isIdle,
          isCompactedTail,
          keepAliveEnabled: Boolean(options.cacheKeepAlive),
          pausedForTurn: Boolean(sess?.pausedForTurn),
          inFlight: Boolean(sess?.inFlight || adapter.keepAliveInFlight === cid),
          sessionState: sess,
          quotaInfo: keepAliveQuota(rawObs?.model, quotaInfo),
          minQuotaPercent: options.cacheKeepAliveMinQuotaPercent,
          lastTypingAtMs: lastComposerTypingAtMs,
          now
        })
        : null;

      R.useEffect(() => {
        const onInputActivity = ev => {
          const tEl = ev?.target;
          if (!tEl || tEl.closest?.('.surface-composer-card,[data-testid="agent-input-box"],[contenteditable="true"],textarea,input')) {
            lastComposerTypingAtMs = Date.now();
          }
        };
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('keydown', onInputActivity, true);
          document.addEventListener('input', onInputActivity, true);
        }
        const timer = setInterval(() => {
          const tickNow = Date.now();
          setNow(tickNow);
          dispatchDueKeepAlive(tickNow);
        }, 1000);
        return () => {
          clearInterval(timer);
          if (sess && sess.notifyUi) sess.notifyUi = null;
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('keydown', onInputActivity, true);
            document.removeEventListener('input', onInputActivity, true);
          }
        };
      }, []);

      R.useEffect(() => {
        if (cid && (Number(options.autoCompactTokens) || 0) > 0) maybeTriggerAutoCompact(cid, data, source);
        if (!evalState || !sess || !cid || sess.inFlight) return;
        if (evalState.action === 'ping' || evalState.action === 'compact') {
          dispatchDueKeepAlive(now);
        }
      }, [evalState?.action, cid, isForeground, isIdle, cwTokens, isCompactedTail]);

      if (!visible || !obs || obs.assumedWindowMs == null || !evalState) return null;

      const stage = evalState.stage;
      const secs = Math.max(0, Math.ceil((evalState.remainingMs || 0) / 1000));
      const mins = Math.floor(secs / 60);
      const remSecs = String(secs % 60).padStart(2, '0');
      const mmss = `${mins}:${remSecs}`;
      const paddedMmss = `${String(mins).padStart(2, '0')}:${remSecs}`;
      const pillColor = mutedIndicators
        ? undefined
        : stage === 'warm'
          ? 'var(--success, #10b981)'
          : stage === 'expiring'
            ? 'var(--warning, #f59e0b)'
            : stage === 'warming'
              ? 'var(--primary)'
              : stage === 'tripped'
                ? 'var(--error, #ef4444)'
                : undefined;

      const shortLabel = stage === 'warming'
        ? uiText('保温中', 'Warming')
        : stage === 'tripped'
          ? uiText('已熔断', 'Paused')
          : secs > 0
            ? mmss
            : uiText('已冷却', 'Cold');
      const showStepBadge = Boolean(options.cacheKeepAlive && evalState.pingCount > 0 && secs > 0 && stage !== 'tripped');
      const hitStr = evalState.hitPercent != null ? `${evalState.hitPercent}%` : '-';
      const statusBadgeText = stage === 'warming'
        ? uiText('正在无痕续命…', 'Refreshing cache…')
        : stage === 'tripped'
          ? uiText('熔断保护', 'Fuse tripped')
          : stage === 'warm'
            ? `${uiText('热缓存', 'Warm')} (${hitStr})`
            : stage === 'expiring'
              ? `${uiText('即将过期', 'Expiring')} (${hitStr})`
              : uiText('已冷却', 'Cold');

      const fillBg = stage === 'tripped'
        ? 'var(--error, #ef4444)'
        : stage === 'expiring'
          ? 'var(--warning, #f59e0b)'
          : 'var(--success, #10b981)';

      const windowMs = evalState.windowMs || obs.assumedWindowMs || 300000;
      const winLabel = formatCacheWindowLabel(windowMs);
      const ttlSource = evalState.ttlSource || obs.ttlSource || 'default';
      const ttlSourceLabel = ttlSource === 'learned'
        ? uiText('实测校准', 'Empirical')
        : ttlSource === 'tightened'
          ? uiText('实测收紧', 'Tightened')
          : uiText('默认估算', 'Default');
      const ttlSamples = Number(obs.ttlSamples) || 0;
      const dropAttr = evalState.dropAttribution || obs.dropAttribution || null;
      const dropInfo = dropAttributionInfo(dropAttr, options.prefixLock !== false);
      const minQuota = options.cacheKeepAliveMinQuotaPercent ?? 15;
      const tripText = tripReasonLabel(evalState.tripReason, windowMs) || (evalState.quotaPaused && uiText(`当前模型组剩余额度低于 ${minQuota}%，已自动暂停保温`, `Remaining quota is below ${minQuota}%; keep-alive paused automatically`));
      const minThreshold = evalState.minContextTokens || 150000;
      const compactThreshold = evalState.hotCompactMinTokens ?? 280000;
      const maxPingSlots = evalState.maxPings || 3;
      const belowThreshold = Boolean(options.cacheKeepAlive && cwTokens < minThreshold);

      const handleTogglePauseTurn = () => {
        if (!sess) return;
        if (evalState.tripReason) {
          sess.tripReason = '';
          sess.pausedForTurn = false;
        } else {
          sess.pausedForTurn = !evalState.pausedForTurn;
        }
        forceRender();
      };

      return h(HC, { placement: 'top-end', disableMobileSheet: false },
        h(IC, { asChild: true }, h(Uy, {
          variant: 'ghost', size: 'sm', type: 'button',
          'aria-label': `${uiText('缓存热度', 'Cache warmth')} ${shortLabel}`,
          'data-testid': 'agy-cache-pill-trigger',
          'data-cache-stage': stage,
          'data-indicator-tone': mutedIndicators ? 'muted' : 'semantic',
          'data-indicator-compact': compactIndicators ? 'true' : undefined,
          title: `${uiText('隐式缓存观察窗口', 'Implicit cache window')} ${shortLabel} (${uiText('最近命中', 'Last hit')} ${hitStr})`,
          className: `agy-under-trigger ${!compactIndicators ? 'gap-1 ' : ''}text-muted-foreground${mutedIndicators ? ' hover:text-foreground' : ''}`,
          style: { color: pillColor }
        },
          h(ThermalCacheIcon, { percent: evalState.percent, stage, keepAliveOn: Boolean(options.cacheKeepAlive), size: 14 }),
          !compactIndicators && h('span', { className: 'text-xs tabular-nums agy-composer-label inline-flex items-center' },
            shortLabel,
            showStepBadge && h('span', { className: 'agy-cache-step-badge' }, `${evalState.pingCount}/${maxPingSlots}`)))),
        h(JC, { className: '!w-[292px] max-h-[80vh] overflow-y-auto', 'data-testid': 'agy-cache-popover', 'aria-label': uiText('隐式缓存热度', 'Implicit cache warmth'), role: 'dialog' },
          h('div', { className: 'agy-cache-pop-card px-1 py-0.5' },
            h('div', { className: 'flex items-center justify-between gap-2' },
              h('div', { className: 'flex flex-col gap-0.5 min-w-0' },
                h('span', { className: 'text-xs font-medium text-foreground' }, uiText('隐式缓存热度', 'Implicit Cache')),
                h('span', { className: 'text-[11px] text-muted-foreground truncate', style: { color: pillColor } }, statusBadgeText)),
              h('span', { className: 'text-base font-semibold tabular-nums text-foreground shrink-0' }, secs > 0 ? paddedMmss : '00:00')),
            h('div', { className: 'flex flex-col gap-1.5' },
              h('div', { className: 'agy-cache-thermal-track' },
                h('div', { className: 'agy-cache-thermal-fill', style: { width: `${Math.max(0, Math.min(100, evalState.percent || 0))}%`, backgroundColor: fillBg } })),
              h('div', {
                className: 'flex items-center justify-between text-[11px] text-muted-foreground tabular-nums',
                'data-testid': 'agy-cache-ttl-meta',
                'data-ttl-source': ttlSource
              },
                h('span', null, uiText(`观察窗口 ${winLabel}（${ttlSourceLabel}）`, `Window ${winLabel} (${ttlSourceLabel})`)),
                ttlSamples > 0 && h('span', null, uiText(`已校准 ${ttlSamples} 次`, `${ttlSamples} samples`))),
              options.cacheKeepAlive && h('div', { className: 'flex flex-col gap-1 pt-0.5' },
                h('div', {
                  className: 'agy-cache-slots',
                  'data-testid': 'agy-cache-keepalive-slots',
                  style: { gridTemplateColumns: `repeat(${maxPingSlots}, minmax(0, 1fr))` }
                },
                  ...Array.from({ length: maxPingSlots }, (_, idx) => h('span', {
                    key: idx,
                    className: 'agy-cache-slot',
                    'data-active': idx < evalState.pingCount ? 'true' : undefined,
                    'data-expiring': idx === evalState.pingCount && stage === 'expiring' && evalState.eligible ? 'true' : undefined
                  }))),
                h('div', { className: 'flex items-center justify-between text-[11px] text-muted-foreground tabular-nums' },
                  h('span', { 'data-testid': 'agy-cache-keepalive-status' }, evalState.compactedDone
                    ? uiText('已完成本轮趁热压缩', 'Hot compaction completed')
                    : evalState.quotaPaused ? uiText('额度保护：保温已暂停', 'Keep-alive paused: low quota')
                    : belowThreshold
                      ? (payloadWarning && evalState.canAutoCompact
                        ? uiText('负载过高，跳过续命', 'Large payload; skipping pings')
                        : uiText(`当前 ${tokens(cwTokens)}（满 ${tokens(minThreshold)} 启动）`, `Current ${tokens(cwTokens)} (starts at ${tokens(minThreshold)})`))
                      : evalState.inKeepAlivePool === false && evalState.pingCount < maxPingSlots
                        ? uiText(`保温名额已满（上限 ${options.cacheKeepAliveMaxSessions ?? 5} 个）`, `Pool full (max ${options.cacheKeepAliveMaxSessions ?? 5})`)
                        : uiText(`自动续命 ${evalState.pingCount}/${maxPingSlots} 次`, `Keep-alive ${evalState.pingCount}/${maxPingSlots}`)),
                  h('span', null, (compactThreshold === 0 || (options.cacheHotCompactMaxSessions ?? 5) === 0)
                    ? uiText('仅续命不压缩', 'Keep-alive only')
                    : uiText(`满 ${tokens(compactThreshold)} 或 ${options.payloadWarnMb ?? 6} MB 超时压缩`, `Compact at ${tokens(compactThreshold)} or ${options.payloadWarnMb ?? 6} MB`))))),
            dropInfo && h('div', {
              className: 'rounded-md px-2.5 py-1.5 text-[11px] leading-snug flex flex-col gap-0.5',
              'data-testid': 'agy-cache-drop-attribution',
              'data-drop-cause': dropAttr.cause,
              style: {
                background: dropInfo.tone === 'warning'
                  ? 'color-mix(in srgb, var(--warning, #f59e0b) 12%, transparent)'
                  : 'color-mix(in srgb, var(--muted-foreground, #71717a) 10%, transparent)',
                color: 'var(--foreground)'
              }
            },
              h('span', { className: 'font-medium' }, dropInfo.title),
              h('span', { className: 'text-muted-foreground' }, dropInfo.detail)),
            h('div', { className: 'text-[11px] text-muted-foreground leading-relaxed', 'data-testid': 'agy-cache-pop-desc' },
              uiText(
                `云端会自动缓存最近约 ${winLabel} 发过的对话前缀（命中可省 95% 输入开销并加速响应）；倒计时归零后下次发话将重新全价读取。`,
                `Cloud servers cache your recent ~${winLabel} prompt prefix (95% input discount & faster reply); after 00:00 the next message re-reads full context.`
              )),
            (payloadWarning || (compactThreshold > 0 && cwTokens >= compactThreshold)) && h('div', {
              className: 'rounded-md px-2.5 py-1.5 text-[11px] leading-snug text-muted-foreground',
              'data-testid': 'agy-cache-compact-guide',
              style: { background: 'color-mix(in srgb, var(--muted-foreground, #71717a) 10%, transparent)' }
            }, uiText(
              '提示：压缩仅在轮次结束后执行以保留你的原话指令；超长报错日志建议用 @文件 引用代替整段粘贴。',
              'Tip: Compact only between turns to preserve your exact instructions; use @file references instead of pasting huge logs.'
            )),
            (tripText || evalState.pausedForTurn) && h('div', {
              className: 'rounded-md px-2.5 py-1.5 text-[11px] leading-snug',
              'data-testid': 'agy-cache-status-banner',
              style: {
                background: 'color-mix(in srgb, var(--warning, #f59e0b) 12%, transparent)',
                color: 'var(--foreground)'
              }
            }, tripText || uiText('本轮自动保温已手动暂停，发新消息后自动恢复。', 'Paused for this turn; resumes automatically after your next message.')),
            h('div', { className: 'flex items-center justify-between gap-2 pt-0.5' },
              options.cacheKeepAlive && h(Uy, {
                variant: 'secondary', size: 'sm', type: 'button',
                className: 'flex-1 justify-center text-xs',
                'data-testid': 'agy-cache-pause-turn-btn',
                onClick: handleTogglePauseTurn
              }, evalState.tripReason
                ? uiText('重置熔断', 'Reset fuse')
                : evalState.pausedForTurn
                  ? uiText('恢复本轮', 'Resume turn')
                  : uiText('暂停本轮', 'Pause turn')),
              h(Uy, {
                variant: 'secondary', size: 'sm', type: 'button',
                className: 'flex-1 justify-center text-xs',
                'data-testid': 'agy-cache-compact-now-btn',
                disabled: !canCompactIdleConversation(cid, source),
                onClick: () => compactIdleConversation(cid, source, forceRender)
              }, uiText('立即趁热压缩', 'Compact now'))))));
    }

    function findInlineQuotaAnchor(model, card) {
      if (!model?.parentElement || !card) return null;
      let anchor = model;
      while (anchor.parentElement && anchor.parentElement !== card) {
        const parent = anchor.parentElement;
        const cs = typeof getComputedStyle === 'function' ? getComputedStyle(parent) : null;
        const disp = cs?.display || '';
        const dir = cs?.flexDirection || 'row';
        if ((disp === 'flex' || disp === 'inline-flex') && !dir.startsWith('column')) {
          return { parent, before: anchor.nextSibling || null };
        }
        anchor = parent;
      }
      const leftRow = card.querySelector?.('.agy-composer-footer > div:first-child') || null;
      if (leftRow && leftRow !== card && leftRow.contains?.(model)) {
        let child = model;
        while (child.parentElement && child.parentElement !== leftRow) child = child.parentElement;
        if (child.parentElement === leftRow) return { parent: leftRow, before: child.nextSibling || null };
      }
      return null;
    }

    function ToastBridge() {
      const toast = typeof um === 'function' ? um() : null;
      R.useEffect(() => { if (toast) notify = toast; }, [toast]);
      return null;
    }

    function StallIcon({ size = 14 }) {
      return h('svg', { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: 'M4 2h8M4 14h8M5 2c0 3 6 3.5 6 6s-6 3-6 6M11 2c0 3-6 3.5-6 6s6 3 6 6' }));
    }

    const STEP_LABELS = { plannerResponse: ['模型在思考或回复', 'Model thinking or replying'], runCommand: ['运行命令', 'Running a command'], errorMessage: ['报错', 'Error'], userInput: ['你的消息', 'Your message'] };
    function StallDetails({ stall, minutes }) {
      const live = stall.ex?.live || {};
      const label = live.toolName ? uiText(`调用工具 ${live.toolName}`, `Tool call ${live.toolName}`) : (STEP_LABELS[live.lastCase] ? uiText(...STEP_LABELS[live.lastCase]) : (live.lastCase || uiText('未知', 'Unknown')));
      const rawError = String(live.errorText || live.genError || '').trim();
      const kind = rawError ? globalThis.__agyDashboard?.classifyRetryReason?.(rawError) : null;
      const report = uiText(`任务已 ${minutes} 分钟没有新步骤；最后一步：${label}；最近报错：${rawError || '无'}`, `No new step for ${minutes} min; last step: ${label}; last error: ${rawError || 'none'}`);
      const row = (k, v) => h('div', { className: 'flex gap-2 text-xs' }, h('span', { className: 'text-muted-foreground shrink-0' }, k), h('span', { className: 'min-w-0 break-words' }, v));
      return h('div', { className: 'p-3 flex flex-col gap-2', 'data-testid': 'agy-stall-details' },
        h('div', { className: 'text-sm font-medium' }, uiText('任务可能卡住了', 'The task may be stuck')),
        row(uiText('最后一步', 'Last step'), label),
        row(uiText('没动静', 'Quiet for'), uiText(`${minutes} 分钟`, `${minutes} min`)),
        row(uiText('最近报错', 'Last error'), rawError ? `${kind ? `${uiText(kind.zh, kind.en)} · ` : ''}${rawError}` : uiText('暂无', 'None')),
        kind && h('div', { className: 'text-xs text-muted-foreground' }, uiText(kind.tipZh, kind.tipEn)),
        h('div', { className: 'flex items-center gap-2 pt-1' },
          h(Uy, { type: 'button', variant: 'secondary', size: 'sm', 'data-testid': 'agy-stall-copy', onClick: () => { void writeClipboardText(report).then(() => notify?.({ title: uiText('已复制诊断信息', 'Copied diagnostics'), tag: 'agy-stall-copy' })).catch(() => {}); } }, uiText('复制诊断信息', 'Copy diagnostics')),
          h('span', { className: 'text-xs text-muted-foreground' }, uiText('只提醒，不会自动重发', 'Hint only; nothing is re-sent'))));
    }

    function NativeEntry({ data, conversationId = '', source = null, modelLabel = '', quotaInfo = null, inlineQuotaMounted = false }) {
      // Use the exact same providers, components, portals and motion as Antigravity.
      useRevision();
      const toast = typeof um === 'function' ? um() : null;
      R.useEffect(() => { if (toast) notify = toast; }, [toast]);
      const cid = data?.conversationId || conversationId || '';
      const hasConversation = Boolean(data?.conversationId);
      const turnZeroCw = (!hasConversation && cid && hasMod('telemetry') && options.contextRing)
        ? buildTurnZeroContextWindow(adapter.liveContextUsage?.(cid))
        : null;
      const effectiveData = (!hasConversation && turnZeroCw)
        ? { conversationId: cid, contextWindow: turnZeroCw, telemetry: {}, requests: [] }
        : data;
      const showContext = Boolean(hasMod('telemetry') && (hasConversation || turnZeroCw) && options.contextRing);
      const showCachePill = Boolean(hasMod('telemetry') && hasConversation && options.composerCachePill !== false);
      const showSpeed = Boolean(hasMod('telemetry') && hasConversation && options.speedStats);
      const liveQuotaInfo = (hasMod('telemetry') && options.composerQuota && !inlineQuotaMounted)
        ? (resolveComposerQuota(modelLabel, options.composerQuotaWindow) || quotaInfo)
        : null;
      const showQuota = Boolean(hasMod('telemetry') && options.composerQuota && !inlineQuotaMounted && liveQuotaInfo);
      const stallLimit = hasMod('telemetry') ? (options.stallHintMinutes ?? 5) : 0;
      const stall = stallLimit > 0 && cid ? stallTrack.get(cid) : null;
      const stallMinutes = stall ? Math.floor((Date.now() - stall.sinceMs) / 60000) : 0;
      const showStall = Boolean(stall && stallMinutes >= stallLimit);
      const hasTelemetry = showContext || showCachePill || showSpeed || showQuota || showStall;
      const gKey = options.enabled && hasMod('workspace-nav') && options.gitStatusPill ? gitKeyFor(cid, source) : '';
      const hasGit = Boolean(hasMod('workspace-nav') && options.gitStatusPill && gKey && gitSnapshots.get(gKey)?.isRepo);
      // The memory pill mounts into the strip's right side, so keep it even with every telemetry item off.
      const hasMemoryPill = Boolean(hasMod('memory-guard') && options.memoryOrb !== false);
      if (!hasTelemetry && !hasGit && !hasMemoryPill) return hasConversation && hasMod('telemetry')
        ? h(ComposerCachePill, { data, cid, source, quotaInfo, mutedIndicators: false, compactIndicators: false, visible: false })
        : null;
      const mutedIndicators = options.composerIndicatorTone === 'muted';
      const compactIndicators = Boolean(options.composerIndicatorCompact);
      const cw = effectiveData?.contextWindow || {}, stats = effectiveData?.telemetry || {};
      const ringText = !showContext ? '' : cw.usedPercent == null
        ? ((cw.usedTokens || 0) > 0 ? tokens(cw.usedTokens) : '')
        : (cw.usedPercent > 0 ? `${cw.usedPercent}%` : '');
      const showRingLabel = Boolean(ringText && !compactIndicators);
      const payloadWarning = showContext && payloadOverLimit(cw);
      const ringColor = mutedIndicators ? undefined : (payloadWarning ? 'var(--warning, #f59e0b)' : cw.usedPercent >= 95 ? 'var(--error)' : cw.usedPercent >= 80 ? 'var(--warning)' : undefined);
      const payloadSize = payloadWarning ? (cw.activePayloadBytes / payloadMb).toFixed(1) : '';
      const imageSteps = Number.isFinite(cw?.activeImageSteps)
        ? uiText(`（已识别 ${cw.activeImageSteps} 个读图步骤）`, ` (${cw.activeImageSteps} detected image-read steps)`)
        : '';
      const payloadMessage = payloadWarning ? uiText(
        `当前未压缩负载 ${payloadSize} MiB${imageSteps}，建议压缩以防代理断流`,
        `Uncompacted payload: ${payloadSize} MiB${imageSteps}. Compact to help prevent proxy disconnects.`
      ) : '';
      const liveSpeed = stats?.latestTps ?? stats?.tps ?? null;
      const showSpeedLabel = Boolean(liveSpeed != null && !compactIndicators);
      const speedColor = (mutedIndicators || liveSpeed == null) ? undefined : liveSpeed >= 60 ? 'var(--success)' : liveSpeed < 25 ? 'var(--warning)' : undefined;
      const quotaPct = showQuota ? Math.round(Math.max(0, Math.min(1, liveQuotaInfo.fraction)) * 100) : null;
      const showQuotaLabel = Boolean(quotaPct != null && !compactIndicators);
      const toneFor = pct => (mutedIndicators || pct == null) ? undefined : pct < 10 ? 'var(--error)' : pct < 25 ? 'var(--warning)' : undefined;
      const quotaColor = toneFor(quotaPct);
      const dualQuota = showQuota && liveQuotaInfo.window === 'both';
      const fiveHPct = dualQuota ? Math.round(liveQuotaInfo.fiveH * 100) : null;
      const weeklyPct = dualQuota ? Math.round(liveQuotaInfo.weekly * 100) : null;
      const quotaText = dualQuota ? `${fiveHPct}% / ${weeklyPct}%` : `${quotaPct}%`;
      return h('div', { className: 'agy-composer-under-strip', 'data-testid': 'agy-composer-under-strip' },
        hasGit && h('div', { className: 'agy-composer-under-left' }, h(GitStatusPill, { conversationId: cid, source })),
        (hasTelemetry || hasMemoryPill) && h('div', { className: 'agy-composer-under-right' },
          showStall && h(HC, { placement: 'top-end', disableMobileSheet: false },
            h(IC, { asChild: true }, h(Uy, {
              variant: 'ghost', size: 'sm', type: 'button', 'data-testid': 'agy-stall-trigger',
              'aria-label': uiText(`任务已 ${stallMinutes} 分钟没有新步骤`, `No new step for ${stallMinutes} min`),
              title: uiText(`任务已 ${stallMinutes} 分钟没有新步骤`, `No new step for ${stallMinutes} min`),
              className: 'agy-under-trigger gap-1 text-muted-foreground',
              style: { color: stallMinutes >= stallLimit * 2 ? 'var(--error)' : 'var(--warning, #f59e0b)' }
            }, h(StallIcon, { size: 14 }), !compactIndicators && h('span', { className: 'text-xs tabular-nums agy-composer-label' }, uiText(`${stallMinutes} 分钟无进展`, `${stallMinutes}m stalled`)))),
            h(JC, { className: '!w-80 max-h-[80vh] overflow-y-auto', 'data-testid': 'agy-stall-popup', 'aria-label': uiText('任务卡住提示', 'Stall hint'), role: 'dialog' }, h(StallDetails, { stall, minutes: stallMinutes }))),
          showContext && h(HC, { placement: 'top-end', disableMobileSheet: false },
            h(IC, { asChild: true }, h(Uy, {
              variant: 'ghost', size: 'sm', type: 'button',
              'aria-label': payloadWarning ? `${t('上下文窗口')}：${payloadMessage}` : t('上下文窗口'), 'data-testid': 'agy-context-ring-trigger',
              'data-indicator-tone': mutedIndicators ? 'muted' : 'semantic',
              'data-indicator-compact': compactIndicators ? 'true' : undefined,
              title: payloadMessage || (ringText ? `${t('上下文窗口')} ${ringText}` : t('上下文窗口')),
              className: `agy-under-trigger ${showRingLabel ? 'gap-1.5 ' : ''}text-muted-foreground${mutedIndicators ? ' hover:text-foreground' : ''}`,
              style: { color: ringColor }
            }, options.contextStyle === 'vial' && hasMod('optics') && prism
              ? h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
                h('rect', { x: 6, y: 13 - Math.min(7, Math.max(0, (cw.usedPercent || 0) * .07)), width: 4, height: Math.min(7, Math.max(0, (cw.usedPercent || 0) * .07)), rx: 1, fill: 'currentColor' }),
                h('path', { d: 'M5.5 2h5M6 2v1.8a2.5 2.5 0 0 0-1 2v5.7a3 3 0 0 0 6 0V5.8a2.5 2.5 0 0 0-1-2V2', fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }))
              : h(Ring, { percent: cw.usedPercent, size: 14 }),
              payloadWarning && h('span', { className: 'text-xs font-semibold shrink-0', 'aria-hidden': true }, '!'),
              showRingLabel ? h('span', { className: 'text-xs tabular-nums agy-composer-label' },
                h('span', { className: 'agy-under-ctx-prefix' }, uiText('上下文 ', 'Context ')),
                ringText) : null)),
            h(JC, { className: '!w-80 max-h-[80vh] overflow-y-auto', 'data-testid': 'agy-context-popup', 'aria-label': t('上下文窗口'), role: 'dialog' },
              payloadWarning && h('div', { className: 'px-2 pt-2 flex flex-col items-start gap-1 text-xs text-foreground', 'data-testid': 'agy-context-payload-warning' },
                h('span', null, payloadMessage),
                h(Uy, {
                  type: 'button', variant: 'secondary', size: 'sm', 'data-testid': 'agy-context-payload-compact',
                  disabled: cw.compacted || !canCompactIdleConversation(cid, source),
                  onClick: () => { if (!cw.compacted) compactIdleConversation(cid, source, emit); }
                }, uiText('立即压缩', 'Compact now'))),
              options.contextStyle === 'vial' && hasMod('optics') && prism && h(ContextVial, { data: effectiveData, source }), h(ContextDetails, { data: effectiveData }))),
          showContext && h(AutoCompactPill, {
            data: effectiveData,
            cid,
            source,
            mutedIndicators,
            compactIndicators
          }),
          hasConversation && hasMod('telemetry') && h(ComposerCachePill, {
            visible: showCachePill,
            data,
            cid,
            source,
            quotaInfo: resolveComposerQuota(modelLabel, options.composerQuotaWindow) || quotaInfo,
            mutedIndicators,
            compactIndicators
          }),
          showSpeed && h(HC, { placement: 'top-end', disableMobileSheet: false },
            h(IC, { asChild: true }, h(Uy, {
              variant: 'ghost', size: 'sm', type: 'button',
              'aria-label': t('会话统计'), 'data-testid': 'agy-speed-stats-trigger',
              'data-indicator-tone': mutedIndicators ? 'muted' : 'semantic',
              'data-indicator-compact': compactIndicators ? 'true' : undefined,
              title: liveSpeed != null ? `${t('会话统计')} ${liveSpeed} tok/s` : t('会话统计'),
              className: `agy-under-trigger ${showSpeedLabel ? 'gap-1 ' : ''}text-muted-foreground${mutedIndicators ? ' hover:text-foreground' : ''}`,
              style: { color: speedColor }
            }, h(SpeedIcon, { tps: liveSpeed, size: 14 }), showSpeedLabel ? h('span', { className: 'text-xs tabular-nums agy-composer-label' }, `${liveSpeed} tok/s`) : null)),
            h(JC, { className: '!w-72 max-h-[80vh] overflow-y-auto', 'data-testid': 'agy-stats-popup', 'aria-label': t('会话统计'), role: 'dialog' }, h(SessionStatsDetails, { data }))),
          showQuota && h(QuotaPopover, {
            placement: 'top-end',
            modelLabel,
            trigger: h(Uy, {
              variant: 'ghost', size: 'sm', type: 'button',
              'aria-label': `${uiText('剩余额度', 'Remaining quota')} ${quotaText}`,
              'data-testid': 'agy-composer-quota-trigger',
              'data-indicator-tone': mutedIndicators ? 'muted' : 'semantic',
              'data-indicator-compact': compactIndicators ? 'true' : undefined,
              'data-window': liveQuotaInfo.window,
              'data-percent': String(quotaPct),
              title: dualQuota
                ? `${uiText('剩余额度', 'Remaining quota')} 5h ${fiveHPct}% · ${uiText('周', 'Weekly')} ${weeklyPct}%`
                : `${uiText('剩余额度', 'Remaining quota')} ${quotaPct}% (${liveQuotaInfo.window === 'weekly' ? uiText('周限额', 'Weekly') : '5h'})`,
              className: `agy-under-trigger ${showQuotaLabel ? 'gap-1 ' : ''}text-muted-foreground${mutedIndicators ? ' hover:text-foreground' : ''}`,
              style: { color: dualQuota ? undefined : quotaColor }
            }, dualQuota
              ? h(QuotaRing, { percent: fiveHPct, inner: weeklyPct, outerColor: toneFor(fiveHPct), innerColor: toneFor(weeklyPct), size: 15 })
              : h(QuotaRing, { percent: quotaPct, size: 14 }),
            showQuotaLabel ? h('span', { className: 'text-xs tabular-nums agy-composer-label' }, quotaText) : null)
          })));
    }

    const fullTurnDetailsCache = new Map();
    function ToolDetails({ turn, conversationId }) {
      const needsFull = Boolean(conversationId && (turn._hasTruncatedDetails || (turn.toolCalls || []).some(c => c?._truncated)));
      const cacheKey = needsFull ? `${conversationId}:${turn.turnNumber}:${turn.toolCalls?.length || 0}` : '';
      const [fullGroups, setFullGroups] = R.useState(() => (cacheKey ? fullTurnDetailsCache.get(cacheKey) || null : null));
      R.useEffect(() => {
        if (!needsFull || !cacheKey) return;
        const cached = fullTurnDetailsCache.get(cacheKey);
        if (cached) { setFullGroups(cached); return; }
        let active = true;
        void request('turn.details', { conversationId, turnNumber: turn.turnNumber }).then(res => {
          if (!active || res?.found !== true || !Array.isArray(res?.toolGroups) || !res.toolGroups.length) return;
          fullTurnDetailsCache.delete(cacheKey);
          fullTurnDetailsCache.set(cacheKey, res.toolGroups);
          if (fullTurnDetailsCache.size > 32) fullTurnDetailsCache.delete(fullTurnDetailsCache.keys().next().value);
          setFullGroups(res.toolGroups);
        }).catch(() => {});
        return () => { active = false; };
      }, [needsFull, cacheKey, conversationId, turn.turnNumber]);
      const groups = fullGroups || turn.toolGroups || [];
      return h('div', { className: 'flex flex-col pl-3', 'data-testid': 'agy-tool-details' }, ...groups.map(group =>
        h(k0, { key: group.groupKey, trigger: `${group.groupLabel} (${group.items.length})`, defaultExpanded: true },
          ...group.items.map(item => h(k0, { key: item.id, trigger: h('span', { className: 'truncate text-sm' }, item.itemLabel) },
            h('div', { className: 'px-2 py-1 text-sm text-muted-foreground' },
              h('pre', { className: 'whitespace-pre-wrap break-words rounded-md bg-secondary p-2 overflow-auto max-h-52' }, item.detailTitle),
              item.outputPreview && h('pre', { className: 'whitespace-pre-wrap break-words rounded-md bg-secondary p-2 overflow-auto max-h-52' }, item.outputPreview)))))));
    }

    function Completion({ turn, conversationId, tooltipOnly, tooltipId }) {
      return h(R.Fragment, null,
        !tooltipOnly && (options.toolDetails && turn.toolCalls.length ? h(k0, {
          trigger: h('span', { className: 'text-sm text-muted-foreground', 'data-tooltip-id': tooltipId }, `${uiText('用时','Worked for')} ${duration(turn.durationMs)}`),
          defaultExpanded: false, dataTestId: 'agy-completion-tools-toggle'
        }, h(ToolDetails, { turn, conversationId })) : h('span', { className: 'inline-flex items-center gap-1 text-sm text-muted-foreground tabular-nums px-2 py-1', tabIndex: 0, 'data-tooltip-id': tooltipId, 'data-testid': 'agy-completion-time' }, `${uiText('用时','Worked for')} ${duration(turn.durationMs)}`)),
        h(Sy, { id: tooltipId, place: 'right' }, completed(turn.completedAtIso)));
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

    function ResponseActions({ turn, conversationId }) {
      return h(HC, { placement: 'top-end' },
        h(IC, { asChild: true }, h(Uy, { variant: 'ghost', size: 'icon', 'aria-label': t('回答操作'), 'data-testid': 'agy-response-actions' }, h(dq, { name: 'more_horiz', size: 16 }))),
        h(JC, { className: '!w-56', arrowNavigable: true },
          options.responseBranch && h(KC, { asChild: true }, h(GC, { icon: h(dq, { name: 'fork_left', size: 16 }), 'data-testid': 'agy-fork-response', onClick: () => { void branchAndNavigate(conversationId, turn.stepIndexEnd); } }, t('分支到新聊天'))),
          options.copySessionMarkdown && h(KC, { asChild: true }, h(GC, { icon: h(dq, { name: 'content_copy', size: 16 }), 'data-testid': 'agy-copy-upto-turn-markdown', onClick: () => { void copyConversationMarkdown(conversationId, { upToTurn: turn.turnNumber }); } }, uiText('复制截至此轮 Markdown', 'Copy Markdown up to turn'))),
          options.copySessionMarkdown && h(KC, { asChild: true }, h(GC, { icon: h(dq, { name: 'description', size: 16 }), 'data-testid': 'agy-copy-session-markdown', onClick: () => { void copyConversationMarkdown(conversationId); } }, uiText('复制会话为 Markdown', 'Copy conversation as Markdown')))));
    }

    function GoalTargetIcon({ size = 15 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', className: 'shrink-0', 'aria-hidden': true },
        h('circle', { cx: 12, cy: 12, r: 9 }),
        h('circle', { cx: 12, cy: 12, r: 5 }),
        h('circle', { cx: 12, cy: 12, r: 1.5, fill: 'currentColor', stroke: 'none' }));
    }

    // Goals keep the "[Pasted text #N +L lines]" refs the model sees in the sent message; people see them as words.
    const goalDisplayText = text => String(text || '').replace(/\[Pasted text #(\d+)(?: \+(\d+) lines)?\]/g, (ref, n, lines) => uiText(`【粘贴的文本 #${n}${lines ? ` · ${lines} 行` : ''}】`, ref));
    const goalStoredText = text => text.replace(new RegExp(`【${uiText('粘贴的文本', 'Pasted text')} #(\\d+)(?: · (\\d+) 行)?】`, 'g'), (_, n, lines) => `[Pasted text #${n}${lines ? ` +${lines} lines` : ''}]`);

    function effectiveGoalFor(conversationId) {
      if (!conversationId || !options.enabled || !hasMod('chat-flow') || !options.goalBar) return null;
      const local = goalOverrides.get(conversationId);
      const fromState = stateForConversation(conversationId)?.goal || null;
      const resolved = local || fromState;
      if (!resolved || resolved.status === 'cleared') return null;
      return resolved;
    }

    function syncGoalToAdapter(conversationId, goal) {
      if (!conversationId) return;
      adapter.setConversationGoal?.(conversationId, goal || null);
    }

    async function saveConversationGoal(conversationId, text, { checklist, guardrails, sourceStepIndex = -1, startedAtMs = null } = {}) {
      if (!conversationId) return null;
      const currentData = stateForConversation(conversationId);
      const execution = adapter.executionState?.(conversationId);
      const lastStepIdx = Math.max(currentData?.turns?.at(-1)?.stepIndexEnd ?? -1, execution?.lastStepIndex ?? -1, execution?.turnStartStepIndex ?? -1);
      const res = await request('goal.save', {
        conversationId,
        text,
        ...(checklist !== undefined ? { checklist } : {}),
        ...(guardrails !== undefined ? { guardrails } : {}),
        sourceStepIndex,
        currentStepIndex: lastStepIdx,
        startedAtMs
      });
      if (res?.goal) {
        goalOverrides.set(conversationId, res.goal);
        syncGoalToAdapter(conversationId, res.goal);
        mount(); emit();
      }
      return res?.goal || null;
    }

    const goalAutoPausing = new Set();
    const goalResuming = new Set();
    let lastAutoPauseRefreshKey = '';
    async function updateConversationGoalStatus(conversationId, nextStatus) {
      const current = effectiveGoalFor(conversationId);
      if (!conversationId) return null;
      if (nextStatus === 'active' && goalResuming.has(conversationId)) return current;
      const wasPaused = current?.status === 'paused';
      const currentData = stateForConversation(conversationId);
      const exec = adapter.executionState?.(conversationId);
      const hadNative = Boolean(currentData?.transcriptGoal?.status === 'active');
      if ((nextStatus === 'paused' || nextStatus === 'cleared') && conversationId === currentId() && isExecActive(exec)) {
        await adapter.cancelInvocation?.(conversationId);
      }
      const lastTurn = currentData?.turns?.at(-1);
      const turnActive = isExecActive(exec) || lastTurn?.status === 'running' || lastTurn?.status === 'canceling';
      const activeTurnStart = exec?.userTurnStartStepIndex ?? exec?.turnStartStepIndex ?? lastTurn?.stepIndexStart ?? -1;
      const currentStepIndex = turnActive
        ? (activeTurnStart >= 0 ? activeTurnStart - 1 : -1)
        : Math.max(lastTurn?.stepIndexEnd ?? -1, exec?.lastStepIndex ?? -1, exec?.turnStartStepIndex ?? -1, current?.stepIndex ?? -1);
      const res = await request('goal.setStatus', {
        conversationId,
        status: nextStatus,
        text: current?.text || '',
        sourceStepIndex: current?.stepIndex ?? currentData?.transcriptGoal?.stepIndex ?? -1,
        currentStepIndex,
        startedAtMs: current?.startedAtMs || Date.now(),
        hadNativeGoal: hadNative
      });
      if (nextStatus === 'cleared') {
        goalOverrides.set(conversationId, res?.goal || { status: 'cleared', clearedNative: hadNative, text: '' });
        if (editingGoalConversationId === conversationId) editingGoalConversationId = '';
      } else if (res?.goal) {
        goalOverrides.set(conversationId, res.goal);
        if (nextStatus === 'active' && wasPaused && editingGoalConversationId === conversationId) {
          editingGoalConversationId = '';
        }
      }
      syncGoalToAdapter(conversationId, res?.goal || null);
      mount(); emit();
      if (nextStatus === 'active' && wasPaused && conversationId === currentId() && !turnActive && typeof adapter.resumeGoalInvocation === 'function') {
        goalResuming.add(conversationId);
        try {
          await adapter.resumeGoalInvocation(conversationId, uiText('继续推进当前目标', 'Continue working on the active goal'));
        } catch (error) {
          const pausedBack = await request('goal.setStatus', {
            conversationId,
            status: 'paused',
            text: res?.goal?.text || current?.text || '',
            sourceStepIndex: current?.stepIndex ?? currentData?.transcriptGoal?.stepIndex ?? -1,
            currentStepIndex,
            startedAtMs: res?.goal?.startedAtMs || current?.startedAtMs || Date.now(),
            hadNativeGoal: hadNative
          }).catch(() => null);
          if (pausedBack?.goal) {
            goalOverrides.set(conversationId, pausedBack.goal);
            syncGoalToAdapter(conversationId, pausedBack.goal);
            mount(); emit();
          }
          notify?.({ title: uiText('恢复目标执行失败', 'Failed to resume goal'), message: error?.message || String(error), tag: 'agy-goal-error' });
        } finally {
          goalResuming.delete(conversationId);
        }
      }
      return res?.goal || null;
    }

    function formatGoalElapsed(goal, nowMs) {
      if (!goal) return '0s';
      const rawMs = goal.status === 'paused' && Number.isFinite(goal.pausedElapsedMs)
        ? goal.pausedElapsedMs
        : Math.max(0, nowMs - (Number(goal.startedAtMs) || nowMs));
      const sec = Math.max(0, Math.floor(rawMs / 1000));
      if (sec < 60) return `${sec}s`;
      const min = Math.floor(sec / 60), rem = sec % 60;
      if (min < 60) return `${min}m ${rem}s`;
      const hr = Math.floor(min / 60), remMin = min % 60;
      return `${hr}h ${remMin}m`;
    }

    const GOAL_GUARDRAIL_OPTIONS = [
      { id: 'run_tests', zh: '完成前跑通测试', en: 'Pass tests before done' },
      { id: 'minimal_diff', zh: '最小必要改动', en: 'Minimal surgical diff' },
      { id: 'no_new_deps', zh: '严禁新增外部依赖', en: 'No new dependencies' },
      { id: 'final_summary', zh: '完成后附变更摘要', en: 'Summarize changes' }
    ];

    function GoalUndoSvg() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.1, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M9 14L4 9l5-5' }),
        h('path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11' }));
    }

    function GoalCollapseSvg() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('polyline', { points: '6 9 12 15 18 9' }));
    }

    function GoalPauseSvg() {
      return h('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true },
        h('rect', { x: 6, y: 5, width: 4, height: 14, rx: 1.2 }),
        h('rect', { x: 14, y: 5, width: 4, height: 14, rx: 1.2 }));
    }

    function GoalPlaySvg() {
      return h('svg', { width: 11, height: 11, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true },
        h('path', { d: 'M7 5.5v13l11-6.5-11-6.5Z' }));
    }

    function GoalEditSvg() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.1, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M12 20h9' }),
        h('path', { d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z' }));
    }

    function GoalInlineDeck({ conversationId, goal, now, onClose }) {
      const areaRef = R.useRef(null);
      const isPaused = goal?.status === 'paused';
      const baseChecklist = Array.isArray(goal?.checklist) ? goal.checklist : [];
      const baseGuardrails = Array.isArray(goal?.guardrails) ? goal.guardrails : [];
      const [draft, setDraft] = R.useState(() => goalDisplayText(goal?.text));
      const [checklist, setChecklist] = R.useState(() => baseChecklist.map(it => ({ ...it })));
      const [guardrails, setGuardrails] = R.useState(() => [...baseGuardrails]);
      const [newCheckText, setNewCheckText] = R.useState('');
      const [saving, setSaving] = R.useState(false);

      R.useEffect(() => {
        setDraft(goalDisplayText(goal?.text));
        setChecklist((Array.isArray(goal?.checklist) ? goal.checklist : []).map(it => ({ ...it })));
        setGuardrails([...(Array.isArray(goal?.guardrails) ? goal.guardrails : [])]);
        setNewCheckText('');
      }, [conversationId, goal?.updatedAtMs]);

      R.useEffect(() => {
        areaRef.current?.focus?.();
      }, [conversationId]);

      const pendingItemText = newCheckText.replace(/\s+/g, ' ').trim();
      const effectiveChecklist = pendingItemText
        ? [...checklist, { id: `chk-${Date.now()}`, text: pendingItemText, done: false }]
        : checklist;
      const sameChecks = effectiveChecklist.length === baseChecklist.length
        && effectiveChecklist.every((it, idx) => it.text === baseChecklist[idx]?.text && Boolean(it.done) === Boolean(baseChecklist[idx]?.done));
      const sameRails = guardrails.length === baseGuardrails.length && guardrails.every((id, idx) => id === baseGuardrails[idx]);
      const dirty = draft.trim() !== goalDisplayText(goal?.text).trim() || !sameChecks || !sameRails;
      const canSave = dirty && Boolean(draft.trim()) && !saving;

      const addCheckItem = () => {
        const clean = newCheckText.replace(/\s+/g, ' ').trim();
        if (!clean || checklist.length >= 20) return;
        setChecklist(prev => [...prev, { id: `chk-${Date.now()}-${prev.length + 1}`, text: clean.slice(0, 300), done: false }]);
        setNewCheckText('');
      };

      const toggleGuardrail = id => {
        setGuardrails(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
      };

      const revertDraft = () => {
        setDraft(goalDisplayText(goal?.text));
        setChecklist(baseChecklist.map(it => ({ ...it })));
        setGuardrails([...baseGuardrails]);
        setNewCheckText('');
      };

      const doSave = async () => {
        if (!canSave) return;
        setSaving(true);
        try {
          await saveConversationGoal(conversationId, goalStoredText(draft), {
            checklist: effectiveChecklist,
            guardrails,
            sourceStepIndex: goal.stepIndex ?? -1,
            startedAtMs: goal.startedAtMs
          });
          setNewCheckText('');
          notify?.({ title: uiText('目标已更新', 'Goal updated'), message: draft.trim().slice(0, 80), tag: 'agy-goal-saved' });
          onClose();
        } catch (error) {
          notify?.({ title: uiText('保存目标失败', 'Failed to save goal'), message: error.message, tag: 'agy-goal-error' });
        } finally {
          setSaving(false);
        }
      };

      const doneCount = checklist.filter(it => it.done).length;
      const updatedDiffSec = goal.updatedAtMs ? Math.max(0, Math.floor((Date.now() - goal.updatedAtMs) / 1000)) : 0;
      const updatedText = updatedDiffSec < 60
        ? uiText('刚刚更新', 'Updated just now')
        : updatedDiffSec < 3600
          ? uiText(`${Math.floor(updatedDiffSec / 60)} 分钟前更新`, `Updated ${Math.floor(updatedDiffSec / 60)}m ago`)
          : `${uiText('更新于 ', 'Updated ')}${new Date(goal.updatedAtMs).toLocaleTimeString(options.language, { hour12: false })}`;

      return h('div', {
        className: 'agy-goal-bar agy-goal-deck',
        'data-testid': 'agy-goal-editor',
        'data-paused': isPaused ? 'true' : undefined,
        role: 'dialog',
        'aria-label': uiText('编辑目标', 'Edit goal'),
        onKeyDown: e => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
          else if ((e.metaKey || e.ctrlKey) && (e.code === 'KeyS' || String(e.key || '').toLowerCase() === 's' || e.key === 'Enter')) {
            e.preventDefault(); e.stopPropagation(); void doSave();
          }
        }
      },
        h('div', { className: 'agy-goal-deck-head' },
          h('div', { className: 'inline-flex items-center gap-2 min-w-0' },
            h('span', { className: 'agy-goal-pulse-dot', 'data-paused': isPaused ? 'true' : undefined }),
            h('span', { className: 'font-semibold text-foreground', style: { fontSize: 13 } }, uiText('编辑当前会话目标', 'Edit active goal')),
            h('span', { className: 'agy-goal-timer tabular-nums' }, `${isPaused ? uiText('已暂停 ', 'Paused ') : ''}${formatGoalElapsed(goal, now)}`)),
          h('div', { className: 'inline-flex items-center gap-1.5 shrink-0' },
            h('span', { className: 'text-muted-foreground hidden sm:inline', style: { fontSize: 11 } }, updatedText),
            dirty && h('button', {
              type: 'button',
              className: 'agy-goal-btn',
              disabled: saving,
              title: uiText('撤销未保存修改', 'Revert unsaved changes'),
              'aria-label': uiText('撤销未保存修改', 'Revert unsaved changes'),
              'data-testid': 'agy-goal-undo-btn',
              onClick: revertDraft
            }, h(GoalUndoSvg)),
            h('button', {
              type: 'button',
              className: 'agy-goal-btn',
              title: uiText('收起面板', 'Collapse editor'),
              'aria-label': uiText('收起面板', 'Collapse editor'),
              'data-testid': 'agy-goal-editor-close',
              onClick: onClose
            }, h(GoalCollapseSvg)))),

        h('div', { className: 'agy-goal-deck-body' },
          h('div', null,
            h('div', { className: 'agy-goal-field-head' },
              h('span', null, uiText('核心目标指令', 'Core objective')),
              h('span', { className: 'tabular-nums font-normal' }, `${draft.trim().length} / 8000`)),
            h('div', { className: 'agy-goal-textarea-wrap', 'data-paused': isPaused ? 'true' : undefined },
              h('textarea', {
                ref: areaRef,
                rows: 3,
                value: draft,
                onChange: e => setDraft(e.target.value),
                placeholder: uiText('输入当前会话需要持续达成的目标…', 'Describe the ongoing goal for this conversation…'),
                'aria-label': uiText('目标内容', 'Goal content'),
                'data-testid': 'agy-goal-textarea',
                className: 'agy-goal-textarea'
              }))),

          h('div', null,
            h('div', { className: 'agy-goal-field-head' },
              h('span', null, uiText('完成判据 Checklist（全部满足后结束目标）', 'Acceptance checklist (all required before done)')),
              checklist.length > 0 && h('span', { className: 'tabular-nums', style: { color: doneCount === checklist.length ? 'var(--success,#10b981)' : 'var(--muted-foreground)' } },
                uiText(`已完成 ${doneCount} / ${checklist.length}`, `${doneCount} / ${checklist.length} done`))),
            h('div', { className: 'agy-goal-checklist-box', 'data-testid': 'agy-goal-checklist' },
              checklist.map((item, idx) => h('div', { key: item.id || idx, className: 'agy-goal-check-row', 'data-done': item.done ? 'true' : undefined },
                h('button', {
                  type: 'button',
                  className: 'agy-goal-checkbox',
                  'data-checked': item.done ? 'true' : undefined,
                  'aria-label': item.text,
                  onClick: () => setChecklist(prev => prev.map((entry, i) => i === idx ? { ...entry, done: !entry.done } : entry))
                }, '✓'),
                h('span', {
                  className: 'agy-goal-check-text flex-1 min-w-0 truncate cursor-pointer',
                  title: item.text,
                  onClick: () => setChecklist(prev => prev.map((entry, i) => i === idx ? { ...entry, done: !entry.done } : entry))
                }, item.text),
                h('button', {
                  type: 'button',
                  className: 'agy-goal-check-del',
                  title: uiText('移除此项', 'Remove item'),
                  'aria-label': uiText('移除此项', 'Remove item'),
                  onClick: () => setChecklist(prev => prev.filter((_, i) => i !== idx))
                }, '×'))),
              h('div', { className: 'agy-goal-check-add' },
                h('span', { className: 'text-muted-foreground font-semibold', style: { fontSize: 13 } }, '+'),
                h('input', {
                  type: 'text',
                  value: newCheckText,
                  onChange: e => setNewCheckText(e.target.value),
                  onKeyDown: e => {
                    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
                      e.preventDefault(); e.stopPropagation(); addCheckItem();
                    }
                  },
                  placeholder: uiText('添加一条完成验收条件，按回车加入…', 'Add an acceptance criterion and press Enter…'),
                  'data-testid': 'agy-goal-checklist-input',
                  className: 'agy-goal-check-input'
                }),
                newCheckText.trim() && h('button', {
                  type: 'button',
                  className: 'agy-goal-action-btn',
                  style: { padding: '2px 8px', fontSize: 11 },
                  onClick: addCheckItem
                }, uiText('添加', 'Add'))))),

          h('div', null,
            h('div', { className: 'agy-goal-field-head' },
              h('span', null, uiText('快捷执行护栏（点亮后自动写入 Goal 约束）', 'Execution guardrails (injected into Goal prompt)'))),
            h('div', { className: 'agy-goal-chips', 'data-testid': 'agy-goal-guardrails' },
              GOAL_GUARDRAIL_OPTIONS.map(opt => {
                const active = guardrails.includes(opt.id);
                return h('button', {
                  key: opt.id,
                  type: 'button',
                  className: 'agy-goal-chip',
                  'aria-pressed': active ? 'true' : 'false',
                  'data-guardrail-id': opt.id,
                  onClick: () => toggleGuardrail(opt.id)
                }, `${active ? '✓ ' : '+ '}${uiText(opt.zh, opt.en)}`);
              })))),

        h('div', { className: 'agy-goal-deck-foot' },
          h('button', {
            type: 'button',
            className: 'agy-goal-danger-btn',
            title: uiText('结束并移除目标', 'End and clear goal'),
            'aria-label': uiText('结束并移除目标', 'End and clear goal'),
            'data-testid': 'agy-goal-clear-btn',
            onClick: () => { void updateConversationGoalStatus(conversationId, 'cleared'); }
          }, uiText('结束目标', 'Clear goal')),
          h('div', { className: 'inline-flex items-center gap-1.5 shrink-0' },
            h('button', {
              type: 'button',
              className: 'agy-goal-action-btn',
              'data-testid': 'agy-goal-pause-btn',
              onClick: () => { void updateConversationGoalStatus(conversationId, isPaused ? 'active' : 'paused'); }
            }, isPaused ? h(GoalPlaySvg) : h(GoalPauseSvg), h('span', null, isPaused ? uiText('继续', 'Resume') : uiText('暂停', 'Pause'))),
            h('button', {
              type: 'button',
              className: 'agy-goal-action-btn',
              onClick: onClose
            }, uiText('收起', 'Close')),
            h('button', {
              type: 'button',
              className: 'agy-goal-save-btn',
              disabled: !canSave,
              'data-testid': 'agy-goal-save-btn',
              onClick: () => { void doSave(); }
            }, saving ? uiText('保存中…', 'Saving…') : isMac ? uiText('保存 ⌘S', 'Save ⌘S') : uiText('保存 Ctrl+S', 'Save Ctrl+S')))));
    }

    function ComposerGoalBar({ conversationId }) {
      useRevision();
      const goal = effectiveGoalFor(conversationId);
      const [now, setNow] = R.useState(Date.now);
      const isPaused = goal?.status === 'paused';
      const isEditing = editingGoalConversationId === conversationId;
      R.useEffect(() => {
        if (!goal || isPaused) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
      }, [Boolean(goal), isPaused]);
      if (!goal) return null;
      const toggleEditor = () => {
        editingGoalConversationId = isEditing ? '' : conversationId;
        mount(); emit();
      };
      if (isEditing) {
        return h(GoalInlineDeck, {
          conversationId,
          goal,
          now,
          onClose: () => { editingGoalConversationId = ''; mount(); emit(); }
        });
      }
      const checks = Array.isArray(goal.checklist) ? goal.checklist : [];
      const rails = Array.isArray(goal.guardrails) ? goal.guardrails : [];
      const doneChecks = checks.filter(it => it.done).length;
      const statusLabel = isPaused ? uiText('已暂停', 'Paused') : uiText('进行中', 'Active');
      return h('div', {
        className: 'agy-goal-bar',
        'data-testid': 'agy-goal-bar',
        'data-paused': isPaused ? 'true' : undefined
      },
        h('span', { className: 'agy-goal-status-pill', 'data-paused': isPaused ? 'true' : undefined },
          h('span', { className: 'agy-goal-pulse-dot', 'data-paused': isPaused ? 'true' : undefined }),
          h('span', null, statusLabel)),
        h('span', { className: 'agy-goal-sep', 'aria-hidden': true }),
        h('button', {
          type: 'button',
          onClick: toggleEditor,
          title: goalDisplayText(goal.text),
          'data-testid': 'agy-goal-bar-text',
          className: 'flex-1 min-w-0 truncate text-left text-foreground/90 hover:text-foreground bg-transparent border-0 p-0 cursor-pointer font-medium'
        }, goalDisplayText(goal.text)),
        checks.length > 0 && h('span', {
          className: 'agy-goal-meta-pill tabular-nums',
          'data-testid': 'agy-goal-checklist-chip',
          title: uiText(`已完成 ${doneChecks}/${checks.length} 项验收条件`, `${doneChecks}/${checks.length} checklist items done`)
        }, `✓ ${doneChecks}/${checks.length}`),
        !checks.length && rails.length > 0 && h('span', {
          className: 'agy-goal-meta-pill tabular-nums',
          'data-testid': 'agy-goal-guardrails-chip',
          title: uiText(`已启用 ${rails.length} 项执行护栏`, `${rails.length} guardrails active`)
        }, `✓ ${rails.length}`),
        h('span', { className: 'agy-goal-timer tabular-nums' }, formatGoalElapsed(goal, now)),
        h('div', { className: 'inline-flex items-center gap-0.5 shrink-0' },
          isPaused
            ? h('button', {
                type: 'button',
                className: 'agy-goal-resume-btn',
                title: uiText('继续目标', 'Resume goal'),
                'aria-label': uiText('继续目标', 'Resume goal'),
                'data-testid': 'agy-goal-pause-btn',
                onClick: () => { void updateConversationGoalStatus(conversationId, 'active'); }
              }, h(GoalPlaySvg), h('span', null, uiText('继续', 'Resume')))
            : h('button', {
                type: 'button',
                className: 'agy-goal-btn',
                title: uiText('暂停目标', 'Pause goal'),
                'aria-label': uiText('暂停目标', 'Pause goal'),
                'data-testid': 'agy-goal-pause-btn',
                onClick: () => { void updateConversationGoalStatus(conversationId, 'paused'); }
              }, h(GoalPauseSvg)),
          h('button', {
            type: 'button',
            className: 'agy-goal-btn',
            title: uiText('编辑目标与验收条件', 'Edit goal & checklist'),
            'aria-label': uiText('编辑目标', 'Edit goal'),
            'data-testid': 'agy-goal-edit-btn',
            onClick: toggleEditor
          }, h(GoalEditSvg))));
    }

    // Native clamps long user messages to 9em and only expands on an unmarked click; give them a visible toggle.
    function UserMessageFold({ content }) {
      const [, bump] = R.useReducer(n => n + 1, 0);
      R.useEffect(() => {
        const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => bump()) : null;
        const attrs = new MutationObserver(() => bump());
        resize?.observe(content);
        attrs.observe(content, { attributes: true, attributeFilter: ['class', 'data-agy-expanded'] });
        return () => { resize?.disconnect(); attrs.disconnect(); content.removeAttribute('data-agy-expanded'); };
      }, [content]);
      const expanded = content.hasAttribute('data-agy-expanded');
      if (!expanded && content.scrollHeight <= content.clientHeight + 1) return null;
      return h('button', {
        type: 'button',
        'data-testid': 'agy-user-message-fold',
        'aria-expanded': expanded,
        className: 'ms-auto inline-flex items-center gap-0.5 px-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer',
        onClick: event => {
          event.stopPropagation();
          content.toggleAttribute('data-agy-expanded', !expanded);
          if (expanded) content.parentElement?.scrollIntoView?.({ block: 'nearest' });
        }
      }, expanded ? uiText('收起', 'Show less') : uiText('展开全文', 'Show more'),
        h('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', className: expanded ? 'rotate-180' : '', 'aria-hidden': true }, h('path', { d: 'm6 9 6 6 6-6' })));
    }

    function MessageEdit({ user }) {
      const message = adapter.userMessage(user);
      R.useEffect(() => () => { if (adapter.pendingEdit?.element === user) adapter.suspendEdit?.(); }, [user]);
      if (!message) return null;
      const viewOnly = adapter.providers(user).find(p => p.value?.stepHandler)?.value?.stepHandler?.isViewOnlyMode?.();
      if (viewOnly || message.status === I.CortexStepStatus.CLEARED) return null;
      const msgText = options.goalBar ? (adapter.userMessageText?.(user) || '') : '';
      return h('span', { className: 'inline-flex items-center gap-0.5' },
        options.goalBar && msgText && h(Uy, {
          variant: 'ghost', size: 'icon',
          tooltip: uiText('设为目标', 'Set as goal'),
          'aria-label': uiText('设为目标', 'Set as goal'),
          'data-testid': 'agy-set-goal-message',
          onClick: async event => {
            event.stopPropagation();
            try {
              const stepIdx = typeof HU === 'function' ? HU(message.metadata) : -1;
              await saveConversationGoal(message.cascadeId, msgText, { sourceStepIndex: stepIdx, startedAtMs: Date.now() });
              notify?.({ title: uiText('已设为当前目标', 'Goal set'), message: goalDisplayText(msgText).slice(0, 80), tag: 'agy-goal-set' });
            } catch (failure) {
              notify?.({ title: uiText('设置目标失败', 'Failed to set goal'), message: failure.message, tag: 'agy-goal-error' });
            }
          }
        }, h(GoalTargetIcon, { size: 15 })),
        options.messageEdit && h(Uy, {
          variant: 'ghost', size: 'icon',
          tooltip: t('编辑消息'),
          'aria-label': t('编辑消息'),
          'data-testid': 'agy-edit-message',
          onClick: async event => {
            event.stopPropagation();
            try {
              await adapter.beginEdit(user, {
                label: uiText('正在编辑此条消息（发送后将从此处重新生成）', 'Editing message (sending will regenerate from this turn)'),
                cancelLabel: t('取消')
              });
            } catch (failure) { notify?.({ title: t('消息发送失败'), message: failure.message, tag: 'agy-edit-error' }); }
          }
        }, h(dq, { name: 'edit', size: 16 })));
    }

    function BellSvgIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', className: 'shrink-0', 'aria-hidden': true },
        h('path', { d: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9' }),
        h('path', { d: 'M10.3 21a1.94 1.94 0 0 0 3.4 0' }));
    }

    function RunningSpinnerIcon({ waiting = false } = {}) {
      return h('svg', {
        viewBox: '0 0 16 16',
        fill: 'none',
        className: 'agy-priority-spinner',
        style: waiting ? { color: 'var(--warning)', animationDuration: '1.8s' } : undefined,
        'aria-hidden': true
      },
        h('circle', { cx: 8, cy: 8, r: 5.8, stroke: 'currentColor', strokeOpacity: 0.25, strokeWidth: 1.8 }),
        h('path', { d: 'M13.8 8a5.8 5.8 0 0 0-5.8-5.8', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }));
    }

    function PrioritySlidersIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', className: 'shrink-0', 'aria-hidden': true },
        h('path', { d: 'M2.2 5h5.8M11.6 5h2.2' }),
        h('circle', { cx: 9.8, cy: 5, r: 1.7 }),
        h('path', { d: 'M2.2 11h2.2M8 11h5.8' }),
        h('circle', { cx: 6.2, cy: 11, r: 1.7 }));
    }

    function pickNextRunningSession(running, activeId) {
      if (!Array.isArray(running) || !running.length) return null;
      const idx = running.findIndex(item => item.id === activeId);
      if (idx < 0) return running[0];
      return running.length > 1 ? running[(idx + 1) % running.length] : running[0];
    }

    const PRIORITY_ATTENTION_RANK = { waiting: 0, unread: 1, active: 2, idle: 3 };
    const priorityWindowMs = () => Object.hasOwn(PRIORITY_WINDOW_MS, options.priorityWindow) ? PRIORITY_WINDOW_MS[options.priorityWindow] : PRIORITY_WINDOW_MS['24h'];
    const priorityMaxItemsCount = () => [3, 5, 10, 20].includes(options.priorityMaxItems) ? options.priorityMaxItems : 5;

    function syncPriorityItems({ now = Date.now(), activeId = currentId(), focused = document.hasFocus?.() ?? true } = {}) {
      const windowMs = priorityWindowMs();
      const maxItems = priorityMaxItemsCount();
      const dir = adapter.conversationDirectory?.(activeId, focused);
      const records = Object.values(dir?.byId || {});
      const sourceList = records.length ? records : [...(dir?.running || []), ...(dir?.unread || [])];
      const activeExecution = activeId ? adapter.executionState?.(activeId) : null;
      const candidates = [];
      const seenIds = new Set();
      let dirty = false;
      for (const rec of sourceList) {
        seenIds.add(rec.id);
        const prev = priorityLedger.get(rec.id);
        const updatedAtMs = rec.updatedAtMs || prev?.updatedAtMs || 0;
        const sameUpdate = Boolean(prev && prev.updatedAtMs === updatedAtMs);
        const viewing = focused && (rec.id === activeId || Boolean(rec.viewing));
        const running = Boolean(rec.running || (rec.id === activeId && isExecActive(activeExecution)));
        if (rec.archived) {
          dirty = priorityLedger.delete(rec.id) || dirty;
          continue;
        }
        const isDismissed = Boolean(
          prev?.dismissedAtUpdateMs &&
          (sameUpdate || (typeof prev.dismissedAtUpdateMs === 'number' && updatedAtMs > 0 && updatedAtMs <= prev.dismissedAtUpdateMs))
        );
        if (!running && isDismissed) continue;
        const inWindow = updatedAtMs > 0 && (now - updatedAtMs < windowMs);
        let attentionState, retainedSinceMs = 0;
        if (running) {
          const execution = rec.id === activeId ? activeExecution : adapter.executionState?.(rec.id);
          attentionState = execution?.live?.waiting ? 'waiting' : 'active';
          retainedSinceMs = now;
        } else if (!viewing && ((rec.unread && !(sameUpdate && prev?.attentionState === 'idle'))
            || (prev?.attentionState === 'unread' && !prev.nativeUnread)
            || prev?.attentionState === 'active' || prev?.attentionState === 'waiting')) {
          attentionState = 'unread';
          retainedSinceMs = prev?.retainedSinceMs || updatedAtMs || now;
        } else if (inWindow || rec.unread || (prev && !prev.dismissedAtUpdateMs)) {
          attentionState = 'idle';
          retainedSinceMs = prev?.attentionState === 'idle'
            ? (prev.retainedSinceMs || updatedAtMs || now)
            : (prev || rec.unread ? now : (updatedAtMs || now));
        } else {
          if (prev) dirty = priorityLedger.delete(rec.id) || dirty;
          continue;
        }
        const effectiveAnchorMs = Math.max(updatedAtMs, retainedSinceMs);
        const effectiveProjectId = rec.projectId || prev?.projectId || '';
        const effectiveProjectName = effectiveProjectId === 'outside-of-project' ? '' : (rec.projectName || prev?.projectName || '');
        const entry = {
          attentionState,
          updatedAtMs,
          retainedSinceMs,
          nativeUnread: Boolean(rec.unread),
          ...(rec.title || prev?.title ? { title: rec.title || prev?.title } : {}),
          ...(effectiveProjectId ? { projectId: effectiveProjectId } : {}),
          ...(effectiveProjectName ? { projectName: effectiveProjectName } : {})
        };
        if (attentionState === 'idle' && effectiveAnchorMs > 0 && now - effectiveAnchorMs >= windowMs) {
          // A stale native unread flag must not bring an expired priority item back.
          if (rec.unread) priorityLedger.set(rec.id, { ...entry, dismissedAtUpdateMs: updatedAtMs || true });
          else if (prev) priorityLedger.delete(rec.id);
          if (prev || rec.unread) dirty = true;
          continue;
        }
        if (!prev || !sameUpdate || prev.attentionState !== attentionState || prev.nativeUnread !== entry.nativeUnread
            || prev.dismissedAtUpdateMs || prev.title !== entry.title || prev.projectName !== entry.projectName || prev.projectId !== entry.projectId) {
          priorityLedger.set(rec.id, entry);
          dirty = true;
        }
        candidates.push({
          ...rec,
          title: entry.title || rec.title || '',
          projectId: entry.projectId || rec.projectId || '',
          projectName: entry.projectName || rec.projectName || '',
          updatedAtMs,
          attentionState,
          running,
          unread: attentionState === 'unread',
          waiting: attentionState === 'waiting'
        });
      }
      if (records.length <= 1) {
        // Preserve persisted Priority entries while Antigravity's summary store is still hydrating on reopen.
        for (const [id, prev] of priorityLedger) {
          if (seenIds.has(id) || prev?.dismissedAtUpdateMs) continue;
          const viewing = focused && id === activeId;
          const wasRunning = prev.attentionState === 'active' || prev.attentionState === 'waiting';
          const attentionState = wasRunning
            ? (viewing ? 'idle' : 'unread')
            : (viewing && prev.attentionState === 'unread' ? 'idle' : prev.attentionState);
          if (attentionState !== prev.attentionState) {
            priorityLedger.set(id, { ...prev, attentionState, retainedSinceMs: prev.retainedSinceMs || now });
            dirty = true;
          }
          const anchorMs = Math.max(prev.updatedAtMs || 0, prev.retainedSinceMs || 0, wasRunning ? now : 0);
          if (attentionState === 'idle' && anchorMs > 0 && now - anchorMs >= windowMs) continue;
          candidates.push({
            id,
            title: prev.title || '',
            projectId: prev.projectId || '',
            projectName: prev.projectName || '',
            updatedAtMs: prev.updatedAtMs || 0,
            attentionState,
            running: false,
            unread: attentionState === 'unread',
            waiting: false
          });
        }
      } else {
        for (const id of priorityLedger.keys()) {
          if (!Object.hasOwn(dir.byId, id)) {
            priorityLedger.delete(id);
            dirty = true;
          }
        }
      }
      if (dirty) persistPriorityState();
      const byRecency = (a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0) || a.id.localeCompare(b.id);
      candidates.sort((a, b) => PRIORITY_ATTENTION_RANK[a.attentionState] - PRIORITY_ATTENTION_RANK[b.attentionState] || byRecency(a, b));
      const running = candidates.filter(i => i.running).sort(byRecency);
      const unread = candidates.filter(i => i.unread);
      const items = candidates.slice(0, maxItems);
      const changed = items.length !== prioritySnapshot.items.length
        || running.length !== prioritySnapshot.running.length
        || unread.length !== prioritySnapshot.unread.length
        || items.some((item, i) => {
          const last = prioritySnapshot.items[i];
          return item.id !== last.id || item.attentionState !== last.attentionState || item.title !== last.title
            || item.projectName !== last.projectName || item.projectId !== last.projectId || item.updatedAtMs !== last.updatedAtMs;
        });
      prioritySnapshot = { items, running, unread };
      if (changed) emit();
      return prioritySnapshot;
    }

    function clearReadPriorityChats(now = Date.now()) {
      for (const [id, entry] of priorityLedger) {
        if (entry.attentionState === 'idle') {
          priorityLedger.set(id, { ...entry, dismissedAtUpdateMs: entry.updatedAtMs || now || true });
        }
      }
      persistPriorityState();
      priorityMenuOpen = false;
      syncPriorityItems({ now });
      emit();
    }

    function handleSidebarBellClick(event) {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      const focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
      const activeId = currentId();
      const snap = syncPriorityItems({ activeId, focused });
      const running = snap.running;
      const nextOpen = !sidebarFocusOpen;
      sidebarFocusOpen = nextOpen;
      if (!nextOpen) priorityMenuOpen = false;
      persistPriorityState();
      if (nextOpen && !event?.altKey && !event?.shiftKey) {
        if (running.length > 0) {
          const target = pickNextRunningSession(running, activeId);
          if (target && target.id !== activeId) {
            void navigateToConversation(target.id, target.projectId || '');
          }
        } else if (snap.unread.length > 0) {
          const latestUnread = snap.unread[0];
          if (latestUnread && latestUnread.id !== activeId) {
            void navigateToConversation(latestUnread.id, latestUnread.projectId || '');
          }
        }
      }
      mount(); emit();
    }

    function NewChatAuxToggle() {
      useRevision();
      if (!options.enabled || !isHomeDraftRoute() || document.querySelector('[data-testid="toggle-aux-sidebar"]')) return null;
      const label = uiText('切换辅助侧栏', 'Toggle Side Panel');
      const iconEl = typeof dq === 'function'
        ? h(dq, { name: 'dock_to_left', size: 18 })
        : h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.85, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
            h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }),
            h('path', { d: 'M15 4v16' }));
      return h('button', {
        type: 'button',
        'aria-label': label,
        'aria-expanded': 'false',
        title: label,
        'data-testid': 'agy-new-chat-aux-toggle',
        onClick: e => {
          e?.preventDefault?.();
          e?.stopPropagation?.();
          adapter.toggleAuxPane?.();
        },
        className: 'group cursor-pointer inline-flex items-center justify-center w-7 h-7 rounded-lg border-none bg-transparent text-secondary-foreground hover:text-foreground hover:bg-secondary transition-colors shrink-0'
      }, iconEl);
    }

    function SidebarActiveBell() {
      useRevision();
      if (!options.enabled || !options.sidebarFocusBell) return null;
      const snap = prioritySnapshot;
      const runningCount = snap.running.length;
      const unreadCountVal = snap.unread.length;
      const tip = runningCount > 0
        ? uiText(`切换到最近运行中的会话（当前 ${runningCount} 个运行中）`, `Switch to latest running session (${runningCount} running)`)
        : uiText('展开或收起优先事项（运行中与近期会话）', 'Toggle Priority sessions (running & recent)');
      return h('button', {
        type: 'button',
        className: 'agy-bell-btn',
        'data-testid': 'agy-sidebar-bell-btn',
        'data-active': sidebarFocusOpen ? 'true' : undefined,
        'aria-pressed': sidebarFocusOpen,
        'aria-label': tip,
        title: tip,
        onClick: handleSidebarBellClick
      },
        h(BellSvgIcon, { size: 16 }),
        // The dot means "a finished reply you have not read"; running sessions show their own spinner.
        unreadCountVal > 0 && h('span', {
          className: 'agy-bell-dot',
          'data-testid': 'agy-sidebar-bell-dot'
        }));
    }

    function SidebarFocusPanel() {
      useRevision();
      const visible = Boolean(options.enabled && options.sidebarFocusBell && sidebarFocusOpen);
      const snap = prioritySnapshot;
      const items = snap.items;
      const prefetchKey = visible ? items.map(i => `${i.id}:${i.attentionState}`).join(',') : '';
      R.useEffect?.(() => {
        if (!visible) return;
        for (const it of items.slice(0, 8)) {
          if (it.running || !stateForConversation(it.id)) prefetchConversation(it.id);
        }
      }, [visible, prefetchKey]);
      if (!visible) return null;
      const activeId = currentId();
      const nextTarget = pickNextRunningSession(snap.running, activeId);
      const windowChoices = [
        ['15m', uiText('15分', '15m')],
        ['1h', uiText('1小时', '1h')],
        ['6h', uiText('6小时', '6h')],
        ['24h', uiText('24小时', '24h')],
        ['3d', uiText('3天', '3d')],
        ['7d', uiText('7天', '7d')],
        ['all', uiText('不限', 'All')]
      ];
      const maxChoices = [3, 5, 10, 20];
      return h('section', {
        className: 'agy-priority-panel',
        'data-testid': 'agy-sidebar-focus-panel',
        'aria-label': uiText('优先事项', 'Priority')
      },
        h('div', { className: 'agy-priority-head' },
          h('span', null, uiText('优先事项', 'Priority')),
          h('button', {
            type: 'button',
            className: 'agy-priority-opt-btn',
            'data-open': priorityMenuOpen ? 'true' : undefined,
            'aria-expanded': priorityMenuOpen,
            title: uiText('优先事项视图选项', 'Activity view options'),
            'aria-label': uiText('优先事项视图选项', 'Activity view options'),
            'data-testid': 'agy-priority-options-btn',
            onClick: event => {
              event.preventDefault();
              event.stopPropagation();
              priorityMenuOpen = !priorityMenuOpen;
              mount(); emit();
            }
          }, h(PrioritySlidersIcon, { size: 14 })),
          priorityMenuOpen && h('div', {
            className: 'agy-priority-menu',
            'data-testid': 'agy-priority-options-menu',
            onKeyDown: event => {
              if (event.key !== 'Escape') return;
              event.stopPropagation();
              priorityMenuOpen = false;
              event.currentTarget.previousElementSibling?.focus();
              emit();
            },
            onClick: event => event.stopPropagation()
          },
            h('div', { className: 'agy-priority-menu-sec', 'data-testid': 'agy-priority-window-group' },
              h('div', { className: 'agy-priority-menu-label' }, uiText('过去对话时间范围', 'Recent time window')),
              h('div', { className: 'agy-priority-pills', role: 'group', 'aria-label': uiText('过去对话时间范围', 'Recent time window') },
                ...windowChoices.map(([val, label]) => h('button', {
                  key: val,
                  type: 'button',
                  className: 'agy-priority-pill',
                  'aria-pressed': options.priorityWindow === val,
                  'data-testid': `agy-priority-window-${val}`,
                  onClick: () => {
                    options = { ...options, priorityWindow: val };
                    syncPriorityItems();
                    mount(); emit();
                    void changeSettings({ priorityWindow: val });
                  }
                }, label)))),
            h('div', { className: 'agy-priority-menu-sec', 'data-testid': 'agy-priority-max-group' },
              h('div', { className: 'agy-priority-menu-label' }, uiText('最多展示条数', 'Max conversations')),
              h('div', { className: 'agy-priority-pills', role: 'group', 'aria-label': uiText('最多展示条数', 'Max conversations') },
                ...maxChoices.map(n => h('button', {
                  key: n,
                  type: 'button',
                  className: 'agy-priority-pill',
                  'aria-pressed': options.priorityMaxItems === n,
                  'data-testid': `agy-priority-max-${n}`,
                  onClick: () => {
                    options = { ...options, priorityMaxItems: n };
                    syncPriorityItems();
                    mount(); emit();
                    void changeSettings({ priorityMaxItems: n });
                  }
                }, uiText(`${n} 条`, String(n)))))),
            h('div', { className: 'agy-priority-sep', role: 'separator' }),
            snap.running.length > 1 && nextTarget && h('button', {
              type: 'button',
              className: 'agy-priority-menu-item',
              'data-testid': 'agy-sidebar-next-running-btn',
              onClick: () => {
                priorityMenuOpen = false;
                void navigateToConversation(nextTarget.id, nextTarget.projectId || '');
                emit();
              }
            }, uiText('切换到下一个运行中会话', 'Switch to next running session')),
            h('button', {
              type: 'button',
              className: 'agy-priority-menu-item',
              disabled: !snap.items.some(item => item.attentionState === 'idle'),
              'data-testid': 'agy-priority-clear-read',
              onClick: event => {
                event.currentTarget.parentElement?.previousElementSibling?.focus();
                clearReadPriorityChats();
              }
            }, uiText('清除已读会话', 'Clear read chats')))),
        items.length === 0
          ? h('div', { className: 'px-2 py-2 text-xs text-muted-foreground', 'data-testid': 'agy-sidebar-focus-empty' }, uiText('所选时间范围内暂无对话', 'No conversations in selected time window'))
          : h('div', { className: 'agy-priority-list', 'data-testid': 'agy-priority-list', role: 'region', 'aria-label': uiText('优先事项会话列表', 'Priority conversations'), tabIndex: 0, style: { '--agy-priority-visible-rows': options.priorityVisibleRows } }, items.map(item => {
              const cached = stateForConversation(item.id);
              const lastTurn = cached?.turns?.at(-1);
              const rawPreview = String(lastTurn?.assistantPreview || lastTurn?.promptTitle || '')
                .replace(/<!--[\s\S]*?-->/g, '')
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
                .replace(/(?:^|\s)>+\s*/g, ' ')
                .replace(/(\*\*|__|\*|_|`)/g, '')
                .replace(/\s+/g, ' ')
                .trim();
              const fallbackSub = item.waiting
                ? uiText('等待确认或输入…', 'Waiting for approval or input…')
                : item.running
                  ? uiText('正在后台运行…', 'Running in background…')
                  : item.unread
                    ? uiText('已完成，待查看', 'Completed, unread')
                    : uiText('已完成', 'Completed');
              const convTitle = item.title || lastTurn?.promptTitle || uiText('新会话', 'Conversation');
              return h('button', {
                key: item.id,
                type: 'button',
                className: 'agy-priority-item',
                'data-testid': 'agy-sidebar-focus-item',
                'data-conversation-id': item.id,
                'data-attention-state': item.attentionState,
                'data-current': (item.id === activeId || item.viewing) ? 'true' : undefined,
                onPointerEnter: () => prefetchConversation(item.id),
                onFocus: () => prefetchConversation(item.id),
                onClick: () => { void navigateToConversation(item.id, item.projectId || ''); }
              },
                h('div', { className: 'agy-priority-row' },
                  h('span', { className: 'agy-priority-title', title: convTitle }, convTitle),
                  item.projectName && h('span', { className: 'agy-priority-proj', title: item.projectName }, item.projectName),
                  item.running
                    ? h(RunningSpinnerIcon, { waiting: item.waiting })
                    : item.unread
                      ? h('span', { 'data-testid': 'agy-priority-unread-dot', style: { width: 7, height: 7, borderRadius: 9999, background: 'var(--primary)', flexShrink: 0 } })
                      : null),
                h('div', { className: 'agy-priority-preview' }, rawPreview || fallbackSub));
            })));
    }

    const isCustomizationsRoute = () => {
      const p = String(location.pathname || '');
      return p === '/customizations' || p.startsWith('/customizations/');
    };

    function MarketplaceTranslateToggle() {
      useRevision();
      const isZhUi = !['en', 'ja'].includes(options.language);
      const active = Boolean(options.enabled && options.marketplaceTranslate && isZhUi);
      const label = active ? uiText('译 中文', '中文') : (isZhUi ? uiText('译 原文', 'EN') : '中文');
      const tip = active
        ? uiText('已开启市场动态汉化，点击切换显示英文原文', 'Click to show original English descriptions')
        : uiText('点击将市场与详情中的英文介绍自动翻译为中文', 'Translate Marketplace descriptions into Chinese');
      return h('button', {
        type: 'button',
        'data-testid': 'agy-marketplace-translate-toggle',
        'aria-pressed': active,
        title: tip,
        onClick: () => {
          if (active) void changeSettings({ marketplaceTranslate: false });
          else if (!isZhUi) void changeSettings({ language: 'zh-CN', marketplaceTranslate: true });
          else void changeSettings({ marketplaceTranslate: true });
        },
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          height: '28px',
          padding: '0 10px',
          borderRadius: '8px',
          fontSize: '12px',
          fontWeight: 500,
          lineHeight: 1,
          cursor: 'pointer',
          userSelect: 'none',
          whiteSpace: 'nowrap',
          transition: 'background-color 140ms ease, color 140ms ease, border-color 140ms ease',
          border: active ? '1px solid color-mix(in srgb, var(--primary) 38%, var(--border))' : '1px solid var(--border)',
          background: active ? 'color-mix(in srgb, var(--primary) 12%, var(--card))' : 'var(--card)',
          color: active ? 'var(--foreground)' : 'var(--muted-foreground)'
        }
      },
        h('span', {
          'aria-hidden': 'true',
          style: {
            width: '6px',
            height: '6px',
            borderRadius: '999px',
            background: active ? 'var(--primary)' : 'var(--muted-foreground)',
            opacity: active ? 1 : 0.45
          }
        }),
        h('span', null, label)
      );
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
      if(adapter.pendingEdit?.element&&adapter.pendingEdit.element.isConnected===false)adapter.suspendEdit?.();
      const activeId = currentId();
      prism?.syncSettings();
      if(mountedConversationId!==activeId){
        clearResumeEditTimer();
        if(adapter.pendingEdit&&adapter.pendingEdit.cascadeId!==activeId)adapter.suspendEdit?.();
        mountedConversationId=activeId;
        if(activeId&&stateCache.has(activeId)){state=stateCache.get(activeId);lastId=activeId;}
        if(options.enabled&&hasMod('workspace-nav')&&options.sidebarFocusBell)syncPriorityItems({activeId});
        emit();
        if(activeId&&state?.conversationId!==activeId)void refresh();
      }
      if(options.enabled&&options.messageEdit&&activeId&&!adapter.pendingEdit&&adapter.getSuspendedEdit?.(activeId)&&resumeEditTargetId!==activeId){
        const suspended=adapter.getSuspendedEdit(activeId);
        const matchEl=[...document.querySelectorAll('[data-testid="user-input-step"]')].find(el=>{
          const msg=adapter.userMessage?.(el);
          return msg&&msg.cascadeId===activeId&&typeof HU==='function'&&HU(msg.metadata)===suspended.stepIndex;
        });
        if(matchEl&&matchEl.closest?.('[data-testid="conversation-view"]')?.querySelector?.('[data-testid="agent-input-box"]')){
          resumeEditTargetId=activeId;
          resumeEditTimer=setTimeout(()=>{
            resumeEditTimer=null;
            resumeEditTargetId='';
            if(disposed||!options.enabled||!options.messageEdit||currentId()!==activeId||adapter.pendingEdit||!matchEl.isConnected)return;
            adapter.resumeEdit?.(matchEl);
          },40);
        }
      }
      const switcherActive = false;
      const bubbleActive = Boolean(options.enabled && hasMod('optics') && options.userBubbleTint);
      document.documentElement.toggleAttribute('data-agy-compact', Boolean(options.enabled && hasMod('chat-flow') && options.compact));
      document.documentElement.toggleAttribute('data-agy-keep-outline', Boolean(options.enabled && hasMod('chat-flow') && options.keepTurnOutline));
      document.documentElement.toggleAttribute('data-agy-pin-overview', Boolean(options.enabled && hasMod('chat-flow') && options.pinOverview));
      document.documentElement.toggleAttribute('data-agy-account-switcher', switcherActive);
      document.documentElement.toggleAttribute('data-agy-user-bubble', bubbleActive);
      document.documentElement.toggleAttribute('data-agy-inline-images', Boolean(options.enabled && hasMod('chat-flow') && options.inlineImages));
      if (bubbleActive) {
        const tint = options.userBubblePreset === 'custom'
          ? (/^#[0-9a-fA-F]{6}$/.test(options.userBubbleColor || '') ? options.userBubbleColor : '#2F75C3')
          : (userBubblePresets[options.userBubblePreset] || 'var(--primary)');
        document.documentElement.style?.setProperty?.('--agy-bubble-tint', tint);
      } else {
        document.documentElement.style?.removeProperty?.('--agy-bubble-tint');
      }
      if (hasMod('chat-flow')) {
        followOverview();
        syncOverviewPin();
      }
      if (hasMod('i18n')) {
        localizer ??= (globalThis.__agyLocalization ??= globalThis.__agyI18n?.localizer?.());
        localizer?.configureMarketplace?.({
          enabled: Boolean(options.enabled && options.marketplaceTranslate),
          translateBatch: texts => request('marketplace.translate', { texts })
        });
        localizer?.apply(options.enabled?options.language:'en',options.enabled);
      } else {
        localizer?.dispose();
        if (globalThis.__agyLocalization === localizer) delete globalThis.__agyLocalization;
        localizer = null;
      }
      for (const [key, entry] of roots) if (!entry.mount.isConnected || !entry.source.isConnected || (entry.kind === 'marketplace-toggle' && (!hasMod('i18n') || !isCustomizationsRoute())) || (entry.kind === 'completion' && (!hasMod('telemetry') || !options.timing)) || (entry.kind === 'response-actions' && (!hasMod('chat-flow') || (!options.responseBranch && !options.copySessionMarkdown))) || (entry.kind === 'message-edit' && (!hasMod('chat-flow') || (!options.messageEdit && !options.goalBar))) || (entry.kind === 'goal-bar' && (!hasMod('chat-flow') || !options.goalBar)) || (entry.kind === 'goal-editor' && (!hasMod('chat-flow') || !options.goalBar || !editingGoalConversationId || editingGoalConversationId !== activeId || !effectiveGoalFor(activeId))) || (entry.kind === 'overview-pin' && !hasMod('chat-flow')) || (entry.kind === 'new-chat-aux-toggle' && (!isHomeDraftRoute() || Boolean(document.querySelector('[data-testid="toggle-aux-sidebar"]')))) || (entry.kind === 'sidebar-bell' && (!hasMod('workspace-nav') || !options.sidebarFocusBell)) || (entry.kind === 'sidebar-focus' && (!hasMod('workspace-nav') || !options.sidebarFocusBell || !sidebarFocusOpen)) || (entry.kind === 'progress' && (!hasMod('telemetry') || !options.progress)) || (entry.kind === 'overview-quota' && (!hasMod('telemetry') || !options.overviewQuota)) || (entry.kind === 'composer-quota' && (!hasMod('telemetry') || !options.composerQuota)) || (entry.kind === 'subagent-badge' && (!hasMod('telemetry') || !options.subagentTelemetry)) || (entry.kind === 'subagent-composer' && (!hasMod('telemetry') || !options.subagentTelemetry || entry.source.querySelector?.('[data-testid="model-selector-trigger"]') || (entry.subId && adapter.composerCascadeId?.(entry.source) !== entry.subId))) || (entry.kind === 'outline' && (!hasMod('chat-flow') || !options.keepTurnOutline)) || (entry.kind === 'account-switcher' && !switcherActive)) {
        if (entry.kind === 'aux-management') entry.parent?.removeAttribute?.('data-agy-max-aux-host');
        entry.root.unmount(); entry.mount.remove(); roots.delete(key);
      }
      for (const [label, original] of changedLabels) {
        if (label.isConnected === false || original?.target?.isConnected === false) changedLabels.delete(label);
      }
      if (!options.timing || !hasMod('telemetry')) restoreLabels();
      if(!options.enabled){
        restoreLabels();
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
      sshProjectsUi?.sync?.({ enabled: hasMod('ssh-remote') });
      if (hasMod('i18n') && isCustomizationsRoute()) {
        const mpBrowseTab = document.querySelector('[data-testid="plugins-tab-browse"],[data-testid="plugins-tab-installed"]');
        const mpTabBar = mpBrowseTab?.parentElement;
        const mpHeaderRight = mpTabBar?.parentElement;
        if (mpBrowseTab && mpTabBar && mpHeaderRight) {
          renderRoot('marketplace-i18n-toggle', mpHeaderRight, mpTabBar, mpBrowseTab, h(MarketplaceTranslateToggle), 'marketplace-toggle', `${options.language}|${options.marketplaceTranslate}`);
        } else {
          const detailH1 = document.querySelector('.agy-sheet h1');
          const detailHeader = detailH1?.closest?.('.justify-between');
          const detailActions = detailHeader?.lastElementChild;
          if (detailH1 && detailActions && detailActions !== detailH1 && !detailActions.contains?.(detailH1)) {
            renderRoot('marketplace-i18n-toggle', detailActions, detailActions.firstChild, detailH1, h(MarketplaceTranslateToggle), 'marketplace-toggle', `${options.language}|${options.marketplaceTranslate}|detail`);
          }
        }
      }
      adapter.ensureRequestHook?.();
      if (hasMod('chat-flow') && options.goalBar && activeId && !goalAutoPausing.has(activeId)) {
        const curGoal = effectiveGoalFor(activeId);
        if (curGoal?.status === 'active') {
          const liveExec = adapter.executionState?.(activeId);
          if (liveExec?.status === 1 && [1, 2, 3, 6, 11].includes(liveExec.terminationReason)) {
            const threshold = Number.isInteger(curGoal.activeAfterStepIndex)
              ? curGoal.activeAfterStepIndex
              : (Number.isInteger(curGoal.stepIndex) ? curGoal.stepIndex - 1 : -1);
            const execStep = liveExec.lastStepIndex ?? liveExec.turnStartStepIndex ?? -1;
            if (execStep > threshold) {
              if (curGoal.optimistic) {
                goalAutoPausing.add(activeId);
                void updateConversationGoalStatus(activeId, 'paused').finally(() => goalAutoPausing.delete(activeId));
              } else {
                const refreshKey = `${activeId}:${execStep}:${liveExec.terminationReason}`;
                if (lastAutoPauseRefreshKey !== refreshKey) {
                  lastAutoPauseRefreshKey = refreshKey;
                  void refresh();
                }
              }
            }
          }
        }
      }
      if (hasMod('workspace-nav') && options.sidebarFocusBell) {
        const pickerSelectors = [
          'button[data-agy-original-aria-label="Open Conversation Picker"]',
          'button[aria-label="Open Conversation Picker"]',
          'button[aria-label="打开会话选择器"]',
          'button[aria-label="開啟會話選擇器"]',
          'button[data-agy-original-aria-label="Search conversations"]',
          'button[aria-label="Search conversations"]',
          'button[aria-label="搜索会话"]',
          'button[aria-label="搜尋會話"]',
          '[data-testid="conversation-picker-trigger"]',
          '[data-testid="sidebar-search-button"]'
        ].join(',');
        const sidebarEl = document.querySelector('[role="navigation"][aria-label="Sidebar"],[role="navigation"][data-agy-original-aria-label="Sidebar"]')
          || document.querySelector('[role="navigation"][aria-label="侧边栏"],[role="navigation"][aria-label="側邊欄"]');
        let searchBtn = document.querySelector(pickerSelectors) || sidebarEl?.querySelector?.('button[aria-label*="Search"],button[data-agy-original-aria-label*="Search"],button[aria-label*="搜索"]');
        if (!searchBtn) {
          const forwardBtn = document.querySelector('button[data-agy-original-aria-label="Go Forward"],button[aria-label="Go Forward"],button[aria-label="前进"],button[aria-label="前進"]');
          if (forwardBtn?.parentElement) {
            let fwdAnchor = forwardBtn;
            for (let d = 0; d < 3 && fwdAnchor.parentElement; d++) {
              const disp = typeof getComputedStyle === 'function' ? (getComputedStyle(fwdAnchor.parentElement)?.display || '') : 'flex';
              if (disp.includes('flex')) break;
              fwdAnchor = fwdAnchor.parentElement;
            }
            const nextEl = fwdAnchor.nextElementSibling;
            const candidateBtn = nextEl?.matches?.('button,[role="button"]') ? nextEl : nextEl?.querySelector?.('button,[role="button"]');
            if (candidateBtn && !candidateBtn.closest?.('[data-agy-powertools-root]')) searchBtn = candidateBtn;
          }
        }
        if (searchBtn?.parentElement) {
          let bellAnchor = searchBtn;
          for (let d = 0; d < 3 && bellAnchor.parentElement; d++) {
            const disp = typeof getComputedStyle === 'function' ? (getComputedStyle(bellAnchor.parentElement)?.display || '') : 'flex';
            if (disp.includes('flex')) break;
            bellAnchor = bellAnchor.parentElement;
          }
          if (bellAnchor.parentElement) {
            renderRoot('sidebar-bell', bellAnchor.parentElement, bellAnchor.nextSibling, searchBtn, h(SidebarActiveBell), 'sidebar-bell');
          }
        }
        if (sidebarFocusOpen && sidebarEl) {
          const navBlock = sidebarEl.querySelector?.('[data-testid="sidebar-navigation-items"]') || customizations?.parentElement;
          if (navBlock?.parentElement) {
            renderRoot('sidebar-focus', navBlock.parentElement, navBlock.nextSibling, navBlock, h(SidebarFocusPanel), 'sidebar-focus');
          }
        }
      }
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
      const overviewHostPanel = document.querySelector('[data-testid="overview-panel"]');
      const overviewCustomizeTrigger = overviewHostPanel?.querySelector?.('[data-testid="overview-panel-customize-trigger"]') || null;
      if (hasMod('chat-flow') && overviewHostPanel && overviewCustomizeTrigger?.parentElement) {
        const pinSig = `${options.pinOverview ? 1 : 0}|${options.language || ''}`;
        renderRoot('overview-pin', overviewCustomizeTrigger.parentElement, overviewCustomizeTrigger, overviewCustomizeTrigger, h(OverviewPinButton), 'overview-pin', pinSig);
      } else {
        const stalePin = roots.get('overview-pin');
        if (stalePin) { stalePin.root.unmount(); stalePin.mount.remove(); roots.delete('overview-pin'); }
      }
      const data = state?.conversationId === currentId() ? state : null;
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
        const composerQuotaInfo = (hasMod('telemetry') && options.composerQuota) ? resolveComposerQuota(modelLabel, options.composerQuotaWindow) : null;
        const inlineQuotaAnchor = (hasMod('telemetry') && options.composerQuota && composerQuotaInfo) ? findInlineQuotaAnchor(model, card) : null;
        let qKey = quotaRingKeys.get(model);
        if (inlineQuotaAnchor) {
          if (!qKey) { qKey = Symbol('composer-quota'); quotaRingKeys.set(model, qKey); }
          renderRoot(qKey, inlineQuotaAnchor.parent, inlineQuotaAnchor.before, model, h(InlineComposerQuota, { modelEl: model, modelLabel, quotaInfo: composerQuotaInfo }), 'composer-quota');
        } else if (qKey) {
          const staleQuota = roots.get(qKey);
          if (staleQuota) { staleQuota.root.unmount(); staleQuota.mount.remove(); roots.delete(qKey); }
        }
        if (stripParent && (hasMod('telemetry') || hasMod('workspace-nav') || hasMod('memory-guard'))) {
          renderRoot(model, stripParent, stripBefore, model, h(NativeEntry, { data: composerData, conversationId: cid, source: card, modelLabel, quotaInfo: composerQuotaInfo, inlineQuotaMounted: Boolean(inlineQuotaAnchor), placement: 'composer' }), 'ring');
        }
        if (hasMod('chat-flow') && options.goalBar && cid && card.parentElement) {
          let gKey = goalKeys.get(card);
          if (!gKey) { gKey = Symbol('goal-bar'); goalKeys.set(card, gKey); }
          renderRoot(gKey, card.parentElement, card, card, h(ComposerGoalBar, { conversationId: cid }), 'goal-bar');
        }
      }
      if (hasMod('telemetry') && options.subagentTelemetry) {
        for (const card of document.querySelectorAll('.surface-composer-card')) {
          if (card.querySelector('[data-testid="model-selector-trigger"]')) {
            const stale = roots.get(card);
            if (stale?.kind === 'subagent-composer') { stale.root.unmount(); stale.mount.remove(); roots.delete(card); }
            continue;
          }
          const subId = adapter.composerCascadeId?.(card);
          const leftRow = card.querySelector('.agy-composer-footer > div:first-child > div:last-child') || card.querySelector('.agy-composer-footer > div:first-child');
          if (subId && leftRow) {
            renderRoot(card, leftRow, null, card, h(SubagentComposerEntry, { subId }), 'subagent-composer');
            const mounted = roots.get(card);
            if (mounted) mounted.subId = subId;
          }
        }
        for (const node of document.querySelectorAll('[data-testid="subagent-node"][data-cascade-id]')) {
          const subId = node.dataset?.cascadeId;
          if (subId) renderRoot(node, node, null, node, h(SubagentNodeBadge, { subId }), 'subagent-badge');
        }
        syncSubagents(activeId);
      }
      tryFlushPendingTurnJump();
      auxFileTree?.sync?.({ enabled: Boolean(options.enabled && hasMod('workspace-nav') && options.auxFileTree) });
      sidebarDrawers?.sync?.({ enabled: Boolean(options.enabled && hasMod('workspace-nav') && options.sidebarDrawerCards !== false) });
      memoryGuard?.sync?.();
      if (isHomeDraftRoute() && !document.querySelector('[data-testid="toggle-aux-sidebar"]') && adapter.canToggleAuxPane?.()) {
        const toolbarEl = document.querySelector('[data-testid="pane-titlebar-toolbar"]');
        const toolbarRow = toolbarEl?.lastElementChild?.matches?.('div:not([aria-hidden="true"])') ? toolbarEl.lastElementChild : toolbarEl;
        if (toolbarRow) {
          renderRoot('new-chat-aux-toggle', toolbarRow, null, toolbarRow, h(NewChatAuxToggle), 'new-chat-aux-toggle');
        }
      }
      for (const content of document.querySelectorAll('[data-testid="user-message-content"]')) {
        renderRoot(content, content.parentElement, null, content, h(UserMessageFold, { content }), 'user-fold', options.language);
      }
      if (!data) return;
      const overview = document.querySelector('[data-testid="overview-panel"]');
      if (overview && panels?.OverviewQuota && hasMod('telemetry') && options.overviewQuota) renderRoot('overview-quota',overview,null,overview,h(panels.OverviewQuota),'overview-quota');
      if (overview && panels && hasMod('telemetry') && options.progress) {
        const quotaEntry = options.overviewQuota ? roots.get('overview-quota') : null;
        const progressBefore = quotaEntry?.parent === overview && quotaEntry.mount.isConnected ? quotaEntry.mount : null;
        renderRoot(overview,overview,progressBefore,overview,h(panels.Progress),'progress');
      }
      const view = document.querySelector('[data-testid="conversation-view"]');
      // 2.37+ keeps the native navigator in the DOM but hides it with .invisible in narrow windows.
      const nativeOutlineEl=view?.querySelector('[data-testid="conversation-navigator"]');
      const nativeOutline=nativeOutlineEl&&!nativeOutlineEl.closest?.('.invisible')?nativeOutlineEl:null;
      if (overview && view && panels && hasMod('chat-flow') && options.keepTurnOutline && !nativeOutline && data.turns.length>1) renderRoot(view,view,null,view,h(panels.Outline),'outline');
      else if(view){const entry=roots.get(view);if(entry?.kind==='outline'){entry.root.unmount();entry.mount.remove();roots.delete(view);}}
      if (hasMod('chat-flow') && (options.messageEdit || options.goalBar)) for (const user of document.querySelectorAll('[data-testid="user-input-step"]')) {
        const actions = user.querySelector('[data-testid="user-message-actions"]');
        if (actions) renderRoot(actions, actions, null, user, h(MessageEdit, { user }), 'message-edit');
      }
      for (const response of document.querySelectorAll('[data-testid="agent-response"]')) {
        const turn = turnFor(response);
        if (!turn) continue;
        if (hasMod('chat-flow') && (options.responseBranch || options.copySessionMarkdown) && turn.status !== 'running') {
          const actionRow = findResponseActionRow(response);
          if (actionRow) renderRoot(actionRow, actionRow, null, response, h(ResponseActions, { turn, conversationId: data.conversationId }), 'response-actions', `${data.conversationId}|${turn.turnNumber}|${turn.stepIndexEnd}|${options.responseBranch}|${options.copySessionMarkdown}|${options.language}`);
        }
        if (!hasMod('telemetry') || !options.timing || !turn.completedAtIso || turn.durationMs == null || turn.status === 'running') continue;
        const tooltipId = `agy-completed-${data.conversationId}-${turn.turnNumber}`;
        const completionSig = `${tooltipId}|${turn.durationMs}|${turn.completedAtIso}|${turn.toolCalls?.length || 0}|${turn._hasTruncatedDetails ? 'c' : 'f'}|${options.toolDetails}|${options.language}`;
        const nativeWorked = response.querySelector('[data-testid="worked-for-collapsible"]');
        if (nativeWorked) {
          const label = [...nativeWorked.querySelectorAll('span')].find(el => /^Worked for|^用时 |^用時 /.test(el.textContent));
          if (label) {
            if (!changedLabels.has(label)) changedLabels.set(label, { text: label.textContent, target: nativeWorked, tooltip: nativeWorked.getAttribute('data-tooltip-id') });
            const text = `${uiText('用时','Worked for')} ${duration(turn.durationMs)}`;
            if (label.textContent !== text) label.textContent = text;
            nativeWorked.setAttribute('data-tooltip-id', tooltipId);
            renderRoot(response, response, response.firstChild, response, h(Completion, { turn, conversationId: data.conversationId, tooltipOnly: true, tooltipId }), 'completion', `${completionSig}|tip`);
          }
        } else renderRoot(response, response, response.querySelector('[data-testid="planner-response-text"]')?.closest('[data-quotable]') === response ? response.children[1] : response.firstChild, response, h(Completion, { turn, conversationId: data.conversationId, tooltipId }), 'completion', completionSig);
      }
    }

    function restoreLabels() {
      for (const [label, original] of changedLabels) {
        if (label.isConnected) label.textContent = original.text;
        if (original.target.isConnected) original.tooltip == null ? original.target.removeAttribute('data-tooltip-id') : original.target.setAttribute('data-tooltip-id', original.tooltip);
      }
      changedLabels.clear();
    }

    async function navigateToConversation(newId, projectId = '') {
      adapter.activateConversationPane?.(newId);
      if (newId && options.enabled && hasMod('workspace-nav') && options.sidebarFocusBell) {
        syncPriorityItems({ activeId: newId, focused: true });
      }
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
    let priorityMenuTargetId = '';
    function dismissPriorityConversation(id) {
      const entry = priorityLedger.get(id);
      if (!entry) return;
      priorityLedger.set(id, { ...entry, dismissedAtUpdateMs: entry.updatedAtMs || true });
      persistPriorityState();
      syncPriorityItems();
      emit();
    }
    function enrichConversationMenuItems(id, menuOptions, items, projPin) {
      if (!options.enabled || !id || !Array.isArray(items)) return items;
      let result = items;
      if (options.sidebarProjectPin && projPin && !menuOptions?.isArchived && !result.some(item => item?.id === 'pin-workspace' || item?.id === 'agy-pin-project')) {
        const pinItem = {
          id: 'agy-pin-project',
          label: projPin.pinned ? uiText('取消置顶项目', 'Unpin Project') : uiText('置顶所属项目', 'Pin Entire Project'),
          icon: h(dq, { name: projPin.pinned ? 'keep_off' : 'keep', size: 16, className: 'shrink-0 text-secondary-foreground' }),
          testId: 'agy-pin-project-menu-item',
          onClick: () => { projPin.toggle(); }
        };
        const convPinIdx = result.findIndex(item => item?.id === 'pin');
        const insertAt = convPinIdx >= 0 ? convPinIdx + 1 : 1;
        result = [...result.slice(0, insertAt), pinItem, ...result.slice(insertAt)];
      }
      if (hasMod('chat-flow')) {
        result = chatTree?.extendConversationMenu?.(id, menuOptions, result) || result;
      }
      const extra = [];
      if (hasMod('chat-flow') && options.responseBranch && !menuOptions?.isArchived && !result.some(item => item?.id === 'agy-native-fork')) {
        extra.push({ id: 'agy-native-fork', label: t('分支会话'), icon: h(dq, { name: 'fork_left', size: 16, className: 'shrink-0 text-secondary-foreground' }), testId: 'agy-fork-session-menu-item', onClick: () => { void branchAndNavigate(id); } });
      }
      if (hasMod('chat-flow') && options.copySessionMarkdown && !result.some(item => item?.id === 'agy-copy-session-md')) {
        const mdItem = { id: 'agy-copy-session-md', label: uiText('复制会话为 Markdown', 'Copy conversation as Markdown'), icon: h(dq, { name: 'description', size: 16, className: 'shrink-0 text-secondary-foreground' }), testId: 'agy-copy-session-md-menu-item', onClick: () => { void copyConversationMarkdown(id); } };
        const copyIdx = result.findIndex(item => item?.id === 'copy' && Array.isArray(item.items));
        if (copyIdx >= 0) {
          const copySub = result[copyIdx];
          if (!copySub.items.some(sub => sub?.id === 'agy-copy-session-md')) {
            result = [
              ...result.slice(0, copyIdx),
              {
                ...copySub,
                items: [
                  ...copySub.items,
                  ...(copySub.items.length ? [{ type: 'separator' }] : []),
                  mdItem
                ]
              },
              ...result.slice(copyIdx + 1)
            ];
          }
        } else {
          extra.push({ ...mdItem, icon: h(dq, { name: 'content_copy', size: 16, className: 'shrink-0 text-secondary-foreground' }) });
        }
      }
      if (extra.length) {
        const splitIdx = result.findIndex(item => item?.id === 'split');
        const copyIdx = result.findIndex(item => item?.id === 'copy');
        const bottomIdx = result.findIndex(item => item?.type === 'separator' || item?.id === 'archive' || item?.id === 'delete');
        const pos = splitIdx >= 0 ? splitIdx : (copyIdx >= 0 ? copyIdx : (bottomIdx >= 0 ? bottomIdx : Math.min(3, result.length)));
        result = [...result.slice(0, pos), ...extra, ...result.slice(pos)];
      }
      if (menuOptions?.fromPriority && !menuOptions?.isArchived) {
        const entry = priorityLedger.get(id);
        const running = prioritySnapshot.running.some(item => item.id === id);
        if (entry && !running && !result.some(item => item?.id === 'agy-priority-dismiss')) {
          const dismissItem = {
            id: 'agy-priority-dismiss',
            label: uiText('从优先事项清除', 'Remove from Priority'),
            icon: h(dq, { name: 'close', size: 16, className: 'shrink-0 text-secondary-foreground' }),
            testId: 'agy-priority-action-dismiss',
            onClick: () => { dismissPriorityConversation(id); }
          };
          const tailIdx = result.findIndex(item => item?.id === 'archive' || item?.id === 'delete');
          const insertBefore = tailIdx > 0 && result[tailIdx - 1]?.type === 'separator' ? tailIdx - 1 : tailIdx;
          if (insertBefore >= 0) {
            const needLeadingSep = insertBefore > 0 && result[insertBefore - 1]?.type !== 'separator';
            result = [
              ...result.slice(0, insertBefore),
              ...(needLeadingSep ? [{ type: 'separator' }] : []),
              dismissItem,
              { type: 'separator' },
              ...result.slice(tailIdx)
            ];
          } else {
            result = [...result, ...(result.length && result.at(-1)?.type !== 'separator' ? [{ type: 'separator' }] : []), dismissItem];
          }
        }
      }
      return result;
    }
    const extendedMenu = function (id, menuOptions) {
      const items = originalMenu(id, menuOptions);
      const projPin = adapter.useConversationProjectPin?.(id);
      const fromPriority = Boolean(menuOptions?.fromPriority || (priorityMenuTargetId && priorityMenuTargetId === id));
      return enrichConversationMenuItems(id, fromPriority ? { ...menuOptions, fromPriority: true } : menuOptions, items, projPin);
    };
    if (typeof originalMenu === 'function') globalThis[menuName] = extendedMenu;
    let activeFileMenuCleanup = null;
    function closeFileContextMenu() {
      activeFileMenuCleanup?.();
      activeFileMenuCleanup = null;
    }
    // SSH windows show the server's files: local apps can't open them, so their menus offer a download instead.
    function isSshWindow() { return globalThis.sshRemote?.kind === 'ssh' || /\(SSH:\s*[^)]+\)/i.test(document.title || ''); }
    // Download progress: one card per download in the bottom-right corner, fed by the host through __agyDownloadProgress.
    const downloads = new Map();
    let downloadBox = null;
    const fmtBytes = n => n >= 1073741824 ? `${(n / 1073741824).toFixed(2)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${Math.round(n)} B`;
    const fmtSeconds = s => s < 60 ? uiText(`${Math.ceil(s)} 秒`, `${Math.ceil(s)}s`) : uiText(`${Math.ceil(s / 60)} 分钟`, `${Math.ceil(s / 60)} min`);
    globalThis.__agyDownloadProgress = ({ id, received = 0, total = 0 } = {}) => {
      const entry = downloads.get(id);
      if (!entry) return;
      const rate = received / Math.max(0.5, (Date.now() - entry.startedAt) / 1000);
      const pct = total > 0 ? Math.min(99, Math.floor(received / total * 100)) : null;
      entry.bar.style.width = pct == null ? '100%' : `${pct}%`;
      entry.bar.style.opacity = pct == null ? '0.35' : '1';
      entry.text.textContent = pct == null
        ? uiText(`已收到 ${fmtBytes(received)}，${fmtBytes(rate)}/s`, `${fmtBytes(received)} received, ${fmtBytes(rate)}/s`)
        : `${pct}%，${fmtBytes(received)} / ${fmtBytes(total)}，${fmtBytes(rate)}/s` + (rate > 0 ? uiText(`，剩余约 ${fmtSeconds((total - received) / rate)}`, `, about ${fmtSeconds((total - received) / rate)} left`) : '');
    };
    function startDownloadCard(id, name) {
      if (!downloadBox?.isConnected) {
        downloadBox = document.createElement('div');
        downloadBox.setAttribute('data-agy-powertools-root', 'download-progress');
        downloadBox.setAttribute('role', 'status');
        Object.assign(downloadBox.style, { position: 'fixed', right: '16px', bottom: '16px', zIndex: '2147482500', display: 'flex', flexDirection: 'column', gap: '8px', width: '320px', pointerEvents: 'none' });
        document.body.appendChild(downloadBox);
      }
      const row = document.createElement('div');
      row.setAttribute('data-testid', 'agy-download-progress');
      Object.assign(row.style, { pointerEvents: 'auto', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--popover, var(--card, var(--background)))', backdropFilter: 'blur(18px)', color: 'var(--foreground)', fontSize: '12px', lineHeight: '1.45', boxShadow: '0 10px 30px rgba(0,0,0,0.25)' });
      const title = document.createElement('div');
      Object.assign(title.style, { fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
      title.textContent = uiText(`正在下载 ${name}`, `Downloading ${name}`);
      const track = document.createElement('div');
      Object.assign(track.style, { height: '4px', margin: '7px 0 5px', borderRadius: '99px', background: 'var(--secondary)', overflow: 'hidden' });
      const bar = document.createElement('div');
      Object.assign(bar.style, { height: '100%', width: '0%', background: 'var(--primary)', transition: 'width 0.4s ease' });
      const text = document.createElement('div');
      Object.assign(text.style, { color: 'var(--muted-foreground)', fontSize: '11.5px' });
      text.textContent = uiText('正在连接服务器…', 'Connecting to the server…');
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = uiText('取消', 'Cancel');
      cancel.setAttribute('data-testid', 'agy-download-cancel');
      cancel.setAttribute('aria-label', uiText(`取消下载 ${name}`, `Cancel downloading ${name}`));
      Object.assign(cancel.style, { float: 'right', marginLeft: '8px', padding: '1px 8px', border: '1px solid var(--border)', borderRadius: '6px', background: 'transparent', color: 'var(--foreground)', font: 'inherit', fontSize: '11.5px', cursor: 'pointer' });
      cancel.addEventListener('click', () => {
        cancel.disabled = true;
        text.textContent = uiText('正在取消…', 'Cancelling…');
        void request('file.downloadCancel', { progressId: id }).catch(() => {});
      });
      track.appendChild(bar);
      row.append(cancel, title, track, text);
      downloadBox.appendChild(row);
      downloads.set(id, { bar, text, startedAt: Date.now() });
      // The outcome stays on the card for a while: the app's own toast is not shown in every window.
      return (outcome, detail) => {
        downloads.delete(id);
        cancel.remove();
        title.textContent = outcome === 'done' ? uiText('下载完成', 'Downloaded') : outcome === 'cancelled' ? uiText(`已取消下载 ${name}`, `Cancelled ${name}`) : uiText(`下载失败 ${name}`, `Download failed: ${name}`);
        text.textContent = detail || '';
        text.style.userSelect = 'text';
        text.style.overflowWrap = 'anywhere';
        if (outcome !== 'done') text.style.color = outcome === 'failed' ? 'var(--error, #ef4444)' : 'var(--muted-foreground)';
        bar.style.width = '100%';
        bar.style.opacity = '1';
        bar.style.background = outcome === 'done' ? 'var(--success, #16a34a)' : outcome === 'failed' ? 'var(--error, #ef4444)' : 'var(--muted-foreground)';
        setTimeout(() => { row.remove(); if (!downloadBox?.childElementCount) downloadBox?.remove(); }, outcome === 'done' ? 8000 : outcome === 'cancelled' ? 3000 : 15000);
      };
    }
    async function downloadRemoteFile(uri, isDirectory = false, source) {
      const name = (() => { try { return decodeURIComponent(String(uri).split('/').filter(Boolean).pop() || ''); } catch { return ''; } })() + (isDirectory ? '.zip' : '');
      const progressId = `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const finish = startDownloadCard(progressId, name);
      try {
        // The 6 h ceiling covers multi-GB files on slow links; the card's Cancel stops it sooner.
        const res = await request('file.download', { uri, isDirectory: Boolean(isDirectory), source, progressId }, { timeoutMs: 6 * 3600 * 1000 });
        finish('done', uiText(`已保存到 ${res?.path || '下载文件夹'}`, `Saved to ${res?.path || 'Downloads'}`));
        notify?.({ title: uiText('已下载到本机', 'Downloaded'), message: res?.path || '', tag: 'agy-file-download' });
      } catch (error) {
        const cancelled = /已取消下载/.test(error.message);
        finish(cancelled ? 'cancelled' : 'failed', cancelled ? '' : error.message);
        if (!cancelled) notify?.({ title: uiText('下载失败', 'Download failed'), message: error.message, tag: 'agy-file-download' });
      }
    }
    function FileContextMenu({ x, y, uri, isDirectory = false, source, onClose }) {
      const [open, setOpen] = R.useState(false);
      R.useLayoutEffect(() => { setOpen(true); }, []);
      const attachToChat = async () => {
        onClose();
        try {
          const res = await request('file.attach', { uri, isDirectory: Boolean(isDirectory) });
          await adapter.attachFileToComposer?.(res, source);
        } catch (error) {
          notify?.({ title: t('引用到输入框失败'), message: error.message, tag: 'agy-file-action-error' });
        }
      };
      const runAction = async (method, errorKey, successKey) => {
        onClose();
        try {
          const res = await request(method, { uri });
          if (successKey) notify?.({ title: t(successKey), message: res?.path || '', tag: 'agy-file-action-ok' });
        } catch (error) {
          notify?.({ title: t(errorKey), message: error.message, tag: 'agy-file-action-error' });
        }
      };
      const copyPath = async () => {
        onClose();
        try {
          const res = await request('file.path', { uri });
          await writeClipboardText(res.path);
          notify?.({ title: t('已复制文件路径'), message: res.path, tag: 'agy-file-action-ok' });
        } catch (error) {
          notify?.({ title: t('复制路径失败'), message: error.message, tag: 'agy-file-action-error' });
        }
      };
      const item = (testId, icon, label, onClick) => h(KC, { asChild: true }, h(GC, {
        icon: h(dq, { name: icon, size: 16, className: 'shrink-0 text-secondary-foreground' }),
        'data-testid': testId,
        onClick: () => { void onClick(); }
      }, label));
      return h(HC, {
        open,
        onOpenChange: next => { if (!next) onClose(); },
        placement: 'bottom-start',
        disableMobileSheet: true
      },
        h(IC, { asChild: true }, h('span', {
          'aria-hidden': true,
          style: { position: 'fixed', left: x, top: y, width: 1, height: 1, pointerEvents: 'none' }
        })),
        h(JC, { className: '!w-52', arrowNavigable: true, 'data-testid': 'agy-file-context-menu', role: 'menu' },
          item('agy-file-attach-chat', 'attach_file', t('引用到输入框'), attachToChat),
          ...(isSshWindow() ? [
            item('agy-file-download', 'download', isDirectory ? uiText('下载为 ZIP', 'Download as ZIP') : uiText('下载', 'Download'), () => { onClose(); return downloadRemoteFile(uri, isDirectory); })
          ] : [
            item('agy-file-open-editor', 'code', uiText('在编辑器中打开', 'Open in editor'), () => runAction('file.openEditor', '在编辑器中打开失败')),
            item('agy-file-open-default', 'open_in_new', t('用默认应用打开'), () => runAction('file.open', '打开文件失败')),
            item('agy-file-open-folder', 'folder_open', t('打开所在文件夹'), () => runAction('file.reveal', '打开文件夹失败')),
            item('agy-file-copy-file', 'file_copy', t('复制文件'), () => runAction('file.copy', '复制文件失败', '已复制文件'))
          ]),
          item('agy-file-copy-path', 'link', t('复制路径'), copyPath)));
    }
    // Images the user sent or the agent showed; icons and file links keep their own menus.
    function chatImage(target) {
      if (!target?.closest?.('[data-testid="user-input-step"],[data-testid="agent-response"]') || target.closest('[data-uri^="file://"],a[href^="file://"]')) return null;
      const img = target.closest('img') || target.closest('[data-testid="user-message-media-scroll"] button, [data-testid="agy-inline-image-chip"]')?.querySelector?.('img');
      const src = String(img?.currentSrc || img?.getAttribute?.('src') || '').trim();
      return src && !src.includes('/symbols-icons/') ? img : null;
    }
    const imagePng = img => new Promise((resolve, reject) => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width || 0; canvas.height = img.naturalHeight || img.height || 0;
      if (!canvas.width || !canvas.height) { reject(new Error(uiText('图片尚未加载完成', 'The image has not loaded yet'))); return; }
      try { canvas.getContext('2d').drawImage(img, 0, 0); canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error(uiText('图片导出失败', 'Could not export the image'))), 'image/png'); } catch (error) { reject(error); }
    });
    async function imageFile(img) {
      let blob = null;
      try { const res = await fetch(img.currentSrc || img.src); if (res.ok) blob = await res.blob(); } catch {}
      // A revoked blob: URL still paints on screen, so fall back to what is drawn.
      if (!/^image\//.test(blob?.type || '')) blob = await imagePng(img);
      const ext = ({ 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' })[blob.type] || blob.type.split('/')[1] || 'png';
      return new File([blob], `image-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`, { type: blob.type });
    }
    function ImageContextMenu({ x, y, img, onClose }) {
      const [open, setOpen] = R.useState(false);
      R.useLayoutEffect(() => { setOpen(true); }, []);
      const run = (action, failTitle) => async () => {
        onClose();
        try { await action(await imageFile(img)); } catch (error) { notify?.({ title: failTitle, message: error?.message || '', tag: 'agy-file-action-error' }); }
      };
      const attach = run(file => adapter.attachFileToComposer?.({ mode: 'media', file, name: file.name, mimeType: file.type }, img), t('引用到输入框失败'));
      const copy = run(async file => {
        if (typeof navigator?.clipboard?.write !== 'function' || typeof ClipboardItem !== 'function') throw new Error(uiText('当前环境不支持复制图片', 'Copying images is not supported here'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': file.type === 'image/png' ? file : await imagePng(img) })]);
        notify?.({ title: uiText('已复制图片', 'Image copied'), message: '', tag: 'agy-file-action-ok' });
      }, uiText('复制图片失败', 'Could not copy image'));
      const save = run(file => {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url; link.download = file.name; link.style.display = 'none';
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }, uiText('保存图片失败', 'Could not save image'));
      const item = (testId, icon, label, onClick) => h(KC, { asChild: true }, h(GC, { icon: h(dq, { name: icon, size: 16, className: 'shrink-0 text-secondary-foreground' }), 'data-testid': testId, onClick: () => { void onClick(); } }, label));
      return h(HC, { open, onOpenChange: next => { if (!next) onClose(); }, placement: 'bottom-start', disableMobileSheet: true },
        h(IC, { asChild: true }, h('span', { 'aria-hidden': true, style: { position: 'fixed', left: x, top: y, width: 1, height: 1, pointerEvents: 'none' } })),
        h(JC, { className: '!w-52', arrowNavigable: true, 'data-testid': 'agy-image-context-menu', role: 'menu' },
          item('agy-image-attach-chat', 'attach_file', t('引用到输入框'), attach),
          item('agy-image-copy', 'content_copy', uiText('复制图片', 'Copy image'), copy),
          item('agy-image-save', 'download', uiText('保存图片', 'Save image'), save)));
    }
    function PriorityConversationContextMenu({ x, y, id, onClose }) {
      const [open, setOpen] = R.useState(false);
      const [page, setPage] = R.useState('main');
      const [renameDraft, setRenameDraft] = R.useState('');
      const [activeSub, setActiveSub] = R.useState(null);
      const subTimerRef = R.useRef?.(null) || { current: null };
      const subHoverRef = R.useRef?.(false) || { current: false };
      const rowRefs = R.useRef?.(null) || { current: null };
      if (!rowRefs.current) rowRefs.current = new Map();
      R.useLayoutEffect(() => { setOpen(true); }, []);
      R.useEffect(() => () => clearTimeout(subTimerRef.current), []);
      const projectPin = adapter.useConversationProjectPin?.(id);
      const summary = adapter.store?.()?.getState?.()?.trajectorySummaries?.summaries?.[id];
      const entry = priorityLedger.get(id);
      const convTitle = String(summary?.annotations?.title || summary?.summary || entry?.title || '').trim();
      const sideChat = Boolean(adapter.btwTreeSnapshot?.()?.parentByChild?.[id]);
      const running = prioritySnapshot.running.some(item => item.id === id);
      const refresh = () => { syncPriorityItems(); emit(); };
      const update = async patch => { await adapter.updateConversationAnnotations([id], patch); refresh(); };
      const run = action => async () => {
        subHoverRef.current = false;
        clearTimeout(subTimerRef.current);
        onClose();
        try { await action(); } catch (error) {
          notify?.({ title: uiText('会话操作失败', 'Conversation action failed'), message: error?.message || '', tag: 'agy-priority-action-error' });
        }
      };
      const closeSubImmediate = () => {
        subHoverRef.current = false;
        clearTimeout(subTimerRef.current);
        if (activeSub) setActiveSub(null);
      };
      const scheduleCloseSub = () => {
        subHoverRef.current = false;
        clearTimeout(subTimerRef.current);
        subTimerRef.current = setTimeout(() => setActiveSub(null), 150);
      };
      const keepSub = () => {
        subHoverRef.current = true;
        clearTimeout(subTimerRef.current);
      };
      const openSub = subItem => {
        clearTimeout(subTimerRef.current);
        const list = Array.isArray(subItem?.items) ? subItem.items : [];
        if (!list.length) return;
        const rect = rowRefs.current.get(subItem.id)?.getBoundingClientRect?.();
        let left = x + 220, top = y;
        if (rect) {
          const vw = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280;
          const vh = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 800;
          const subW = 216;
          const estH = Math.min(288, (list.length * 32) + 12);
          left = rect.right + 4 + subW <= vw ? rect.right + 4 : Math.max(8, rect.left - subW - 4);
          top = Math.max(8, Math.min(rect.top - 4, vh - estH - 8));
        }
        setActiveSub({ id: subItem.id, items: list, left, top });
      };
      const backArrowSvg = h('svg', {
        width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
        className: 'shrink-0 text-secondary-foreground', 'aria-hidden': 'true'
      }, h('path', { d: 'M19 12H5' }), h('path', { d: 'M12 19l-7-7 7-7' }));
      const testIdFor = item => ({
        'rename': 'agy-priority-action-rename',
        'pin': 'agy-priority-action-pin',
        'agy-pin-project': 'agy-priority-action-pin-project',
        'agy-remove-from-project': 'agy-priority-action-remove-project',
        'agy-move-to-project': 'agy-priority-action-move',
        'agy-native-fork': 'agy-priority-action-fork',
        'copy': 'agy-priority-action-copy',
        'agy-priority-dismiss': 'agy-priority-action-dismiss',
        'archive': 'agy-priority-action-archive',
        'delete': 'agy-priority-action-delete'
      })[item.id] || item.testId || `agy-priority-action-${item.id}`;
      const renderMenuRows = (rows, inSubmenu = false) => {
        const cleaned = [];
        for (const raw of rows) {
          if (!raw) continue;
          if (raw.type === 'separator') {
            if (!cleaned.length || cleaned.at(-1)?.type === 'separator') continue;
          }
          cleaned.push(raw);
        }
        if (cleaned.at(-1)?.type === 'separator') cleaned.pop();
        return cleaned.map((it, idx) => {
          if (it.type === 'separator') {
            return h('div', { key: `sep-${idx}`, role: 'separator', className: 'my-1 h-px bg-border' });
          }
          const tid = testIdFor(it);
          if (!inSubmenu && it.type === 'submenu' && Array.isArray(it.items) && it.items.length) {
            return h('div', {
              key: it.id || idx,
              ref: el => { if (el) rowRefs.current.set(it.id, el); else rowRefs.current.delete(it.id); },
              'data-testid': tid,
              onMouseEnter: () => openSub(it),
              onMouseLeave: scheduleCloseSub
            }, h(GC, {
              icon: it.icon,
              onClick: event => { event?.preventDefault?.(); event?.stopPropagation?.(); openSub(it); }
            }, h('span', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 8 } },
              h('span', { className: 'truncate' }, it.label),
              h(dq, { name: 'chevron_right', size: 15, className: 'shrink-0 text-muted-foreground' }))));
          }
          const keepOpen = Boolean(it.keepOpen);
          if (inSubmenu) {
            return h('button', {
              key: it.id || idx,
              type: 'button',
              role: 'menuitem',
              className: 'agy-ctx-submenu-item',
              'data-testid': tid,
              onClick: event => {
                event?.preventDefault?.();
                event?.stopPropagation?.();
                void (keepOpen ? it.onClick?.() : run(() => it.onClick?.())());
              }
            }, it.icon, h('span', { className: 'truncate', title: typeof it.label === 'string' ? it.label : undefined }, it.label));
          }
          return h(GC, {
            key: it.id || idx,
            icon: it.icon,
            className: it.destructive ? 'text-destructive' : undefined,
            'data-testid': tid,
            onMouseEnter: closeSubImmediate,
            onClick: event => {
              event?.preventDefault?.();
              event?.stopPropagation?.();
              void (keepOpen ? it.onClick?.() : run(() => it.onClick?.())());
            }
          }, h('span', { className: 'truncate', title: typeof it.label === 'string' ? it.label : undefined }, it.label));
        });
      };
      const baseItems = [
        summary && {
          id: 'rename',
          label: t('Rename'),
          icon: h(dq, { name: 'edit', size: 16, className: 'shrink-0 text-secondary-foreground' }),
          keepOpen: true,
          onClick: () => { closeSubImmediate(); setRenameDraft(convTitle); setPage('rename'); }
        },
        !sideChat && summary && {
          id: 'pin',
          label: summary.annotations?.pinned ? t('Unpin') : t('Pin'),
          icon: h(dq, { name: summary.annotations?.pinned ? 'keep_off' : 'keep', size: 16, className: 'shrink-0 text-secondary-foreground' }),
          onClick: () => update({ pinned: !summary.annotations?.pinned })
        },
        {
          id: 'copy',
          type: 'submenu',
          label: t('Copy'),
          icon: h(dq, { name: 'content_copy', size: 16, className: 'shrink-0 text-secondary-foreground' }),
          items: [
            ...(convTitle ? [{
              id: 'copy-0',
              label: t('Conversation Name'),
              icon: h(dq, { name: 'edit', size: 15, className: 'shrink-0 text-secondary-foreground' }),
              testId: 'agy-priority-action-copy-name',
              onClick: () => writeClipboardText(convTitle)
            }] : []),
            {
              id: 'copy-1',
              label: t('Conversation ID'),
              icon: h(dq, { name: 'content_copy', size: 15, className: 'shrink-0 text-secondary-foreground' }),
              testId: 'agy-priority-action-copy-id',
              onClick: () => writeClipboardText(id)
            }
          ]
        },
        ...((summary || sideChat) && !running ? [
          { type: 'separator' },
          {
            id: 'archive',
            label: t('Archive'),
            icon: h(dq, { name: 'archive', size: 16, className: 'shrink-0 text-secondary-foreground' }),
            onClick: sideChat ? async () => { if (await chatTree?.archiveSideConversation?.(id)) refresh(); } : () => update({ archived: true })
          },
          {
            id: 'delete',
            label: t('Delete'),
            icon: h(dq, { name: 'delete', size: 16, className: 'shrink-0 text-destructive' }),
            destructive: true,
            keepOpen: true,
            onClick: () => { closeSubImmediate(); setPage('delete'); }
          }
        ] : [])
      ].filter(Boolean);
      const mainItems = enrichConversationMenuItems(id, { fromPriority: true }, baseItems, projectPin);
      const submitRename = () => {
        const trimmed = String(renameDraft || '').trim();
        if (!trimmed || trimmed === convTitle) { onClose(); return; }
        void run(async () => {
          await adapter.updateConversationAnnotations([id], { title: trimmed });
          const cur = priorityLedger.get(id);
          if (cur) { priorityLedger.set(id, { ...cur, title: trimmed }); persistPriorityState(); }
          refresh();
        })();
      };
      const children = page === 'rename' ? [
        h('div', { key: 'rename-box', className: 'agy-ctx-rename', onKeyDown: e => e.stopPropagation() },
          h('div', { className: 'agy-priority-menu-label' }, uiText('重命名会话', 'Rename Conversation')),
          h('input', {
            type: 'text',
            className: 'agy-ctx-rename-input',
            'data-testid': 'agy-priority-rename-input',
            autoFocus: true,
            value: renameDraft,
            onChange: e => setRenameDraft(e.target.value),
            onKeyDown: e => {
              e.stopPropagation();
              if (e.key === 'Enter') { e.preventDefault(); submitRename(); }
              else if (e.key === 'Escape') { e.preventDefault(); setPage('main'); }
            }
          }),
          h('div', { className: 'agy-ctx-rename-actions' },
            h('button', { type: 'button', className: 'agy-ctx-rename-btn', 'data-testid': 'agy-priority-action-back', onClick: e => { e.preventDefault(); e.stopPropagation(); setPage('main'); } }, t('Cancel')),
            h('button', { type: 'button', className: 'agy-ctx-rename-btn', 'data-primary': 'true', 'data-testid': 'agy-priority-action-confirm-rename', onClick: e => { e.preventDefault(); e.stopPropagation(); submitRename(); } }, t('Save'))))
      ] : page === 'delete' ? renderMenuRows([
        { id: 'back', label: t('Back'), icon: backArrowSvg, testId: 'agy-priority-action-back', keepOpen: true, onClick: () => setPage('main') },
        { type: 'separator' },
        {
          id: 'confirm-delete',
          label: uiText('确认永久删除会话', 'Confirm permanent deletion'),
          icon: h(dq, { name: 'delete', size: 16, className: 'shrink-0 text-destructive' }),
          destructive: true,
          testId: 'agy-priority-action-confirm-delete',
          onClick: async () => {
            const result = await adapter.deleteConversations([id]);
            if (result && result.ok === false) throw new Error(result?.failed?.[0]?.message || uiText('删除会话失败', 'Could not delete conversation'));
            priorityLedger.delete(id);
            persistPriorityState();
            refresh();
          }
        }
      ], false) : renderMenuRows(mainItems, false);
      const mainMenu = h(HC, { open, onOpenChange: next => { if (!next && !subHoverRef.current) onClose(); }, placement: 'bottom-start', disableMobileSheet: true },
        h(IC, { asChild: true }, h('span', { 'aria-hidden': true, style: { position: 'fixed', left: x, top: y, width: 1, height: 1, pointerEvents: 'none' } })),
        h(JC, { className: '!w-56', arrowNavigable: page !== 'rename', 'data-testid': 'agy-priority-context-menu', role: 'menu' }, ...children));
      if (!activeSub || page !== 'main') return mainMenu;
      return h(R.Fragment || 'div', null,
        mainMenu,
        h('div', {
          role: 'menu',
          className: 'agy-ctx-submenu',
          'data-testid': 'context-menu-submenu-popup',
          'data-submenu-for': activeSub.id,
          style: { left: activeSub.left, top: activeSub.top },
          onMouseEnter: keepSub,
          onPointerEnter: keepSub,
          onPointerDown: keepSub,
          onMouseLeave: scheduleCloseSub,
          onMouseDown: e => { keepSub(); e.stopPropagation(); }
        }, ...renderMenuRows(activeSub.items, true)));
    }
    function showFileContextMenu({ x, y, uri, isDirectory = false, source }) {
      showContextMenu(onClose => h(FileContextMenu, { x, y, uri, isDirectory, source, onClose }), source, 'agy-file-context-menu');
    }
    function showContextMenu(render, source, testId) {
      closeFileContextMenu();
      const host = document.createElement('div');
      host.dataset.agyPowertoolsRoot = 'file-menu';
      document.body.appendChild(host);
      const root = ReactDOM.createRoot(host);
      const menuController = new AbortController();
      let closed = false;
      const cleanup = () => {
        if (closed) return;
        closed = true;
        menuController.abort();
        if (activeFileMenuCleanup === cleanup) activeFileMenuCleanup = null;
        setTimeout(() => { root.unmount(); host.remove(); }, 0);
      };
      activeFileMenuCleanup = cleanup;
      document.addEventListener('keydown', e => { if (e.key === 'Escape') cleanup(); }, { capture: true, signal: menuController.signal });
      document.addEventListener('scroll', e => { if (!e.target?.closest?.(`[data-testid="${testId}"],[data-testid="context-menu-submenu-popup"]`)) cleanup(); }, { capture: true, signal: menuController.signal });
      window.addEventListener('resize', cleanup, { signal: menuController.signal });
      window.addEventListener('blur', cleanup, { signal: menuController.signal });
      const menu = render(cleanup);
      const sourceEl = source || document.querySelector('[data-testid="conversation-view"],a[href="/customizations"]') || document.body.firstElementChild;
      const tree = sourceEl ? adapter.wrap(menu, sourceEl) : menu;
      root.render(Boundary ? h(Boundary, null, tree) : tree);
    }
    document.addEventListener('keydown', event => {
      if (!options.enabled || !hasMod('workspace-nav') || !options.sessionSearch || !options.sessionSearchShortcut || event.defaultPrevented || event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && event.altKey && !event.shiftKey && (event.code === 'KeyF' || String(event.key || '').toLowerCase() === 'f')) {
        if (event.target?.closest?.('.xterm, [data-testid="terminal"]')) return;
        event.preventDefault();
        event.stopPropagation();
        openManagementTab('search');
      }
    }, { capture: true, signal: signalController.signal });
    // Native menus anchor to their kebab button; aim that anchor at the cursor until the menu closes.
    function openMenuAtPointer(button, event, priorityId = '') {
      event.preventDefault(); event.stopPropagation();
      priorityMenuTargetId = priorityId || '';
      if (button.getAttribute('aria-expanded') === 'true') return;
      const { clientX: x, clientY: y } = event;
      const restore = () => {
        watch.disconnect();
        delete button.getBoundingClientRect;
        if (priorityId && priorityMenuTargetId === priorityId) priorityMenuTargetId = '';
      };
      const watch = new MutationObserver(() => { if (button.getAttribute('aria-expanded') !== 'true') restore(); });
      watch.observe(button, { attributes: true, attributeFilter: ['aria-expanded'] });
      button.getBoundingClientRect = () => new DOMRect(x, y);
      button.click();
      setTimeout(() => { if (button.getAttribute('aria-expanded') !== 'true') restore(); }, 300);
    }
    document.addEventListener('contextmenu', event => {
      if(!options.enabled)return;
      // Priority items reuse the menu of their native row when mounted, injecting Remove from Priority via priorityMenuTargetId.
      const focusId = event.target.closest?.('[data-testid="agy-sidebar-focus-item"]')?.dataset.conversationId;
      if (!focusId) priorityMenuTargetId = '';
      let row = null;
      if (focusId) {
        const escId = CSS.escape(focusId);
        const rowAnchor = document.querySelector(`.agy-sidebar-row a[href^="/c/${escId}"]`)
          || document.querySelector(`[data-testid="conversation-row-sidebar"] a[href^="/c/${escId}"]`)
          || document.querySelector(`[data-sidebar-row-id="${escId}"]`)
          || document.querySelector(`[data-sidebar-row-id="${escId}__pinned"]`);
        row = rowAnchor?.closest?.('.agy-sidebar-row, [data-testid="conversation-row-sidebar"], [data-sidebar-row-id]') || rowAnchor;
      } else {
        row = event.target.closest?.('.agy-sidebar-row, [data-testid="conversation-row-sidebar"]');
      }
      const hasConvTarget = Boolean(
        row?.querySelector?.('a[href^="/c/"]')
        || row?.matches?.('[data-sidebar-row-id], [data-testid="conversation-row-sidebar"]')
        || row?.closest?.('[data-sidebar-row-id]')
      );
      const button = row?.querySelector('button[aria-label="More options"],button[data-agy-original-aria-label="More options"],button[data-testid="conversation-more-options-button"]')
        || row?.querySelector('button[aria-label="更多操作"],button[aria-label="更多选项"],button[aria-label="更多選項"]');
      if (hasConvTarget && button) {
        openMenuAtPointer(button, event, focusId || '');
        return;
      }
      if (focusId) {
        event.preventDefault(); event.stopPropagation();
        showContextMenu(onClose => h(PriorityConversationContextMenu, { x: event.clientX, y: event.clientY, id: focusId, onClose }), event.target.closest?.('[data-testid="agy-sidebar-focus-item"]'), 'agy-priority-context-menu');
        return;
      }
      const projHeader = event.target.closest?.('[data-testid="project-header"]');
      const projWrap = projHeader?.closest?.('.group\\/header') || projHeader?.parentElement?.parentElement || projHeader?.parentElement;
      const projMenuBtn = projWrap?.querySelector?.('button[aria-label="Project options"],button[data-agy-original-aria-label="Project options"],button[aria-label="项目选项"]');
      if (projHeader && projMenuBtn) {
        openMenuAtPointer(projMenuBtn, event);
        return;
      }
      if (!hasMod('workspace-nav') || !options.fileContextMenu) return;
      const fileTarget = event.target.closest?.('[data-testid="agent-response"] [data-uri^="file://"], [data-testid="agent-response"] a[href^="file://"], [data-testid="user-input-step"] [data-uri^="file://"], [data-testid="user-input-step"] a[href^="file://"]');
      const fileUri = fileTarget?.getAttribute('data-uri') || fileTarget?.getAttribute('href') || '';
      if (fileUri.startsWith('file://')) {
        event.preventDefault(); event.stopPropagation();
        showFileContextMenu({ x: event.clientX, y: event.clientY, uri: fileUri, source: fileTarget });
        return;
      }
      const img = chatImage(event.target);
      if (img) {
        event.preventDefault(); event.stopPropagation();
        showContextMenu(onClose => h(ImageContextMenu, { x: event.clientX, y: event.clientY, img, onClose }), img, 'agy-image-context-menu');
        return;
      }
      const treeEntry = adapter.fileTreeEntry?.(event.target);
      if (treeEntry?.uri) {
        event.preventDefault(); event.stopPropagation();
        showFileContextMenu({ x: event.clientX, y: event.clientY, uri: treeEntry.uri, isDirectory: treeEntry.isDirectory, source: event.target });
      }
    }, { capture: true, signal: signalController.signal });

    document.addEventListener('mousedown', event => {
      if (!priorityMenuOpen) return;
      if (event.target?.closest?.('[data-testid="agy-priority-options-menu"],[data-testid="agy-priority-options-btn"]')) return;
      priorityMenuOpen = false;
      mount(); emit();
    }, { capture: true, signal: signalController.signal });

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

    const unfocusedFinishedIds = new Set();
    let activeRunningId = '', titleSyncing = false;
    const stripTitleBadge = value => String(value || '').replace(/^\(\d+\)\s+/, '');
    function syncTaskbarBadge(execution = null) {
      if (disposed) return;
      const id = currentId();
      const focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
      if (focused && id) unfocusedFinishedIds.delete(id);
      const exec = execution || (id ? adapter.executionState?.(id) : null);
      prism?.syncExecution(exec);
      if (exec?.conversationId === id) {
        if (isExecActive(exec)) activeRunningId = id;
        else if (exec.status === 1 && activeRunningId === id) {
          activeRunningId = '';
          if (!focused) unfocusedFinishedIds.add(id);
        }
      }
      const badgeActive = options.enabled && hasMod('workspace-nav') && options.taskbarBadge;
      const count = badgeActive ? Math.max(adapter.unreadCount?.(id, focused) || 0, unfocusedFinishedIds.size) : 0;
      if (typeof document.title === 'string' && document.title) {
        const clean = stripTitleBadge(document.title);
        const nextTitle = count > 0 ? `(${count}) ${clean}` : clean;
        if (document.title !== nextTitle) {
          titleSyncing = true;
          try { document.title = nextTitle; } finally { titleSyncing = false; }
        }
      }
    }
    const titleElement = document.querySelector?.('title');
    const titleObserver = titleElement ? new MutationObserver(() => { if (!titleSyncing) syncTaskbarBadge(); }) : null;
    if (titleObserver && titleElement) titleObserver.observe(titleElement, { childList: true, characterData: true, subtree: true });
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('focus', () => {
        const id = currentId();
        if (id) unfocusedFinishedIds.delete(id);
        if (options.enabled && hasMod('workspace-nav') && options.sidebarFocusBell) syncPriorityItems({ activeId: id, focused: true });
        syncTaskbarBadge();
      }, { signal: signalController.signal });
      window.addEventListener('blur', () => syncTaskbarBadge(), { signal: signalController.signal });
    }
    document.addEventListener('visibilitychange', () => {
      syncTaskbarBadge();
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        hiddenPollTick = 0;
        void refresh();
      }
    }, { signal: signalController.signal });

    let refreshQueued = false;
    async function refresh() {
      if (disposed) return;
      if (options.enabled && hasMod('workspace-nav') && options.sidebarFocusBell) syncPriorityItems();
      if (busy) { refreshQueued = true; return; }
      busy = true;
      const id = currentId();
      try {
        if (!settingsLoaded) {
          if (!priorityHostHydrated && hasMod('workspace-nav')) {
            priorityHostHydrated = true;
            void request('priority.get').then(loadedPriority => {
              if (disposed || !loadedPriority) return;
              if (hydratePriorityPayload(loadedPriority, { allowOpen: !sidebarFocusOpen })) {
                if (options.enabled && hasMod('workspace-nav') && options.sidebarFocusBell) syncPriorityItems();
                mount(); emit();
              }
            }).catch(() => {});
          }
          options = {...defaults,...await request('settings.get')};
          applyOptions();
          settingsLoaded = true;
          if (options.enabled && hasMod('workspace-nav') && options.sidebarFocusBell) syncPriorityItems();
          mount(); syncTaskbarBadge(); emit();
        }
        if(!options.enabled){ syncTaskbarBadge(); return; }
        const activeRouter = adapter.router?.();
        if (activeRouter && Array.isArray(activeRouter.state?.matches) && !activeRouter.state.matches.length && !activeRouter.state?.isLoading && activeRouter.state?.status !== 'pending') {
          void activeRouter.load?.();
        }
        if (id !== lastId) {
          state = id ? (stateCache.get(id) || null) : null;
          if (state) lastConversation = state;
          lastId = id;
          if (id && typeof document.hasFocus === 'function' && document.hasFocus()) unfocusedFinishedIds.delete(id);
          mount();
        }
        if (hasMod('proxy') && !proxyStatus && !loadingProxyStatus) void loadProxyStatus().catch(() => {});
        if (hasMod('telemetry') && Date.now() - lastAccountAt > 60000) void refreshAccount().catch(()=>{});
        adapter.syncComposerActivityWatchers?.();
        const execution = id ? adapter.executionState?.(id) : null;
        syncTaskbarBadge(execution);
        if (hasMod('telemetry')) { updateStall(id, execution); if (options.errorExplain !== false) announceError(id, execution); }
        checkClientVersionOnce();
        if (hasMod('telemetry')) syncSubagents(id);
        if (hasMod('workspace-nav') && options.gitStatusPill) {
          const activeCard = document.querySelector('.surface-composer-card');
          const gKey = gitKeyFor(id, activeCard);
          if (gKey && (!gitSnapshots.has(gKey) || Date.now() - lastGitPollAt >= 8000)) {
            void refreshGitStatus(id, activeCard);
          }
        }
        if (!hasMod('telemetry') && !hasMod('chat-flow')) return;
        const settledBgIds = options.cacheKeepAlive
          ? [...cacheKeepAliveSessions.entries()]
            .filter(([bgCid, bgSess]) => bgCid && bgCid !== id && bgSess?.wasActiveTurn && !isExecActive(adapter.executionState?.(bgCid)) && (!adapter.isConversationIdleForKeepAlive || adapter.isConversationIdleForKeepAlive(bgCid)))
            .map(([bgCid]) => bgCid)
            .slice(0, 2)
          : [];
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
          dispatchDueKeepAlive(Date.now());
          checkAllAutoCompacts();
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
        const applyFetchedGoal = (cid, reply, execSnapshot) => {
          if (!reply || !('goal' in reply)) return false;
          const prevLocal = goalOverrides.get(cid);
          if (!reply.goal && prevLocal?.optimistic && prevLocal.status === 'active' && Date.now() - (prevLocal.startedAtMs || 0) < 5000 && isExecActive(execSnapshot)) {
            return false;
          }
          if (reply.goal) goalOverrides.set(cid, reply.goal);
          else goalOverrides.delete(cid);
          syncGoalToAdapter(cid, reply.goal);
          // An expired optimistic goal can disappear while the host reply itself stays the same.
          return JSON.stringify(prevLocal ?? null) !== JSON.stringify(reply.goal ?? null);
        };
        let updatedAny = false;
        for (const item of extraReplies) {
          if (item?.reply?.unchanged) {
            const cachedExtra = stateCache.get(item.extraId);
            if (cachedExtra && !cachedExtra._degraded && applyFetchedGoal(item.extraId, cachedExtra, adapter.executionState?.(item.extraId))) updatedAny = true;
          } else if (item?.reply) {
            const hydrated = hydrateStateReply(item.reply);
            const prevExtra = stateCache.get(item.extraId);
            const nextExtra = (hydrated?._degraded && prevExtra && !prevExtra._degraded) ? { ...prevExtra, _degraded: true } : hydrated;
            if (!hydrated?._degraded && applyFetchedGoal(item.extraId, nextExtra, adapter.executionState?.(item.extraId))) updatedAny = true;
            if (!sameState(prevExtra, nextExtra)) updatedAny = true;
            rememberState(item.extraId, nextExtra);
          }
        }
        if (id && mainReply?.unchanged) {
          const cachedMain = state?.conversationId === id ? state : stateCache.get(id);
          if (cachedMain && !cachedMain._degraded && applyFetchedGoal(id, cachedMain, execution)) updatedAny = true;
        } else if (id && mainReply) {
          const hydratedMain = hydrateStateReply(mainReply);
          const prevMain = state?.conversationId === id ? state : stateCache.get(id);
          const nextMain = (hydratedMain?._degraded && prevMain && !prevMain._degraded) ? { ...prevMain, _degraded: true } : hydratedMain;
          const goalChanged = !hydratedMain?._degraded && applyFetchedGoal(id, nextMain, execution);
          const unchanged = state?.conversationId === id && sameState(state, nextMain);
          rememberState(id, nextMain);
          if (id === currentId() && (!unchanged || goalChanged)) { state = nextMain; lastConversation = nextMain; if (!hydratedMain?._degraded && nextMain.settings) { options = {...defaults,...nextMain.settings}; applyOptions(); } updatedAny = true; }
        }
        if (updatedAny) { mount(); syncTaskbarBadge(execution); emit(); }
        dispatchDueKeepAlive(Date.now());
        checkAllAutoCompacts();
      } catch { /* Keep the last confirmed data during a transient host reconnect. */ }
      finally {
        busy = false;
        if (refreshQueued && !disposed) { refreshQueued = false; void refresh(); }
      }
    }
    let mountTimer, hiddenPollTick = 0;
    const observer = new MutationObserver(records => {
      if (records.every(record => record.target.closest?.('[data-agy-powertools-root],[data-agy-editor-slot],[data-testid="agy-edit-banner"],[data-testid="agy-context-popup"],[data-testid="agy-stats-popup"],[data-testid="agy-composer-quota-popover"],[data-testid="agy-git-popover"],[data-testid="agy-subagent-popover"],[data-testid="agy-file-context-menu"],[data-testid="agy-account-popover"],[data-testid="agy-account-switch-dialog"],[data-testid="agy-add-account-dialog"],[data-testid="agy-multi-account-risk-dialog"],[data-testid="agy-module-uninstall-dialog"],[data-testid="agy-proxy-prompt-banner"],[data-testid="agy-inline-image-hover"],[data-testid="agy-inline-image-lightbox"],[data-testid="agy-ssh-project-modal"],[data-testid="agy-ssh-transfer-modal"],[data-testid="agy-ssh-status-bar"],[data-testid="agy-ssh-terminal-pane"],[data-testid="agy-ssh-add-resource-item"],[data-testid="agy-ssh-project-settings-btn"],.react-tooltip,.xterm,[data-markdown-root],[contenteditable]'))) return;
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
        const expectedRings = (options.enabled && hasMod('telemetry') && options.contextRing)
          ? [...document.querySelectorAll('[data-testid="model-selector-trigger"]')].filter(el => {
              const card = el.closest('.surface-composer-card');
              if (!card) return false;
              const cid = composerConversationId(el, card);
              return Boolean(stateForConversation(cid)?.conversationId || adapter.liveContextUsage?.(cid));
            }).length
          : 0;
        const actualRings = document.querySelectorAll('[data-testid="agy-context-ring-trigger"]').length;
        const healthy=!disposed&&!renderError&&(!expectedRings||actualRings===expectedRings);
        return {conversationId:state?.conversationId||'',mounted:[...roots.values()].filter(r=>r.kind==='ring'&&r.mount.isConnected).length,healthy,nativeComponents:true,error:renderError||undefined};
      },
      fork: adapter.fork,
      syncPriorityItems,
      clearReadPriorityChats,
      get settings() { return { ...options }; },
      get account() {return account;},
      get accounts() {return accountsState;},
      get proxyStatus() {return proxyStatus;},
      get subagents() { return subagentList.map(meta => ({ ...meta, stats: subagentStats.get(meta.id) || null })); },
      get dashboard(){return dashboard;},
      get sshProjects(){return sshProjectsUi;},
      get chatTree(){return chatTree;},
      get memoryGuard(){return memoryGuard;},
      get liveBurn(){return liveBurn;},
      dispose() {
        restoreClipboard();
        disposed = true; lastOverviewPinKey = ''; lastOverviewPinAt = 0; userClosedOverviewId = ''; clearOverviewPinResizeTimer(); clearTimeout(liveAgentTimer); stopAgentStateWatch?.(); stopGoalDetect?.(); clearResumeEditTimer(); clearTimeout(pendingAuxCarryTimer); hideProxyBanner(); titleObserver?.disconnect(); if (typeof document.title === 'string') document.title = stripTitleBadge(document.title); closeFileContextMenu(); signalController.abort(); stopOverviewNavigation?.(); stopResolvedNavigation?.(); observer.disconnect(); clearInterval(timer); clearTimeout(mountTimer); clearTimeout(keepAliveRetryTimer); keepAliveQueueBusy = false; cacheKeepAliveSessions.clear(); autoCompactLedger.clear(); stateCache.clear(); fullTurnDetailsCache.clear(); gitSnapshots.clear(); goalOverrides.clear(); subagentStats.clear(); subagentList = [];
        if (globalThis[menuName] === extendedMenu) globalThis[menuName] = originalMenu;
        for (const entry of roots.values()) { if (entry.kind === 'aux-management') entry.parent?.removeAttribute?.('data-agy-max-aux-host'); entry.root.unmount(); entry.mount.remove(); } roots.clear();
        for (const host of document.querySelectorAll?.('[data-agy-max-aux-host]') || []) host.removeAttribute?.('data-agy-max-aux-host');
        prism?.dispose();
        auxFileTree?.dispose?.();
        sidebarDrawers?.dispose?.();
        sshProjectsUi?.dispose?.();
        chatTree?.dispose?.();
        memoryGuard?.dispose?.();
        liveBurn?.dispose?.(); liveBurn = null;
        for (const controller of pluginControllers.values()) { try { controller.dispose?.(); } catch {} }
        pluginControllers.clear();
        globalThis.__agyHdImagePaste?.dispose?.();
        globalThis.__agyQueueReorder?.dispose?.();
        globalThis.__agyReplyChips?.dispose?.();
        restoreLabels(); localizer?.dispose(); panels?.dispose(); adapter.dispose?.(); densityStyle.remove(); document.documentElement.removeAttribute('data-agy-compact'); document.documentElement.removeAttribute('data-agy-keep-outline'); document.documentElement.removeAttribute('data-agy-pin-overview'); document.documentElement.removeAttribute('data-agy-account-switcher'); document.documentElement.removeAttribute('data-agy-user-bubble'); document.documentElement.removeAttribute('data-agy-inline-images'); document.documentElement.removeAttribute('data-agy-update-available'); document.documentElement.style?.removeProperty?.('--agy-bubble-tint'); listeners.clear();
        for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error('已断开')); } pending.clear();
        delete globalThis.__agyPowertools; delete globalThis.__agyPowertoolsReceive;
      }
    };
    applyOptions();
    mount(); void refresh();
  }
})();
