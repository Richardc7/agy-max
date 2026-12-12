(() => {
  globalThis.__agyPanels = function createPanels(env) {
    const R=React,h=R.createElement,t=env.t,D=globalThis.__agyDashboard;
    const hasMod=id=>env.hasModule?env.hasModule(id):true;
    const helpers=()=>globalThis.__agyAccounts||null;
    const n=value=>value==null?'-':env.options().tokenUnit==='zh'&&env.formatZhCount?env.formatZhCount(value):new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(value);
    const money=value=>value==null?'-':env.formatMoney?env.formatMoney(value):`$${value.toFixed(value!==0&&value<.01?4:2)}`;
    const time=value=>value?new Date(value).toLocaleString(env.options().language,{hour12:false}):'-';
    const toTw=s=>typeof globalThis.__agyToZhTw==='function'?globalThis.__agyToZhTw(s):s;
    const text=(zh,en)=>hasMod('i18n')&&globalThis.__agyI18n?.uiText?globalThis.__agyI18n.uiText(zh,en,env.options().language):(['en','ja'].includes(env.options().language)?en:['zh-TW','yue'].includes(env.options().language)?toTw(zh):zh);
    const icon=(name,size=16,extra={})=>h(dq,{name:({token:'stacks',payments:'receipt_long',swap_horiz:'compare_arrows',expand_more:'keyboard_arrow_down'})[name]||name,size,...extra});
    const useData=()=>R.useSyncExternalStore(env.subscribe,env.revision);
    const useDataWhen=active=>{
      const sub=R.useCallback?R.useCallback(cb=>active?env.subscribe(cb):()=>{},[active]):(cb=>active?env.subscribe(cb):()=>{});
      return R.useSyncExternalStore(sub,env.revision);
    };
    let lastHealthyDashboard=null;
    const lastHealthyStateById=new Map();
    const resolveHealthyDashboard=dash=>{
      if(dash&&!dash._degraded){
        lastHealthyDashboard=dash;
        return {dash,degraded:false};
      }
      if(dash?._degraded){
        const hasRows=Boolean(dash.requests?.length||dash.errors?.length);
        if(!hasRows&&lastHealthyDashboard){
          return {dash:{...lastHealthyDashboard,_degraded:true},degraded:true};
        }
        return {dash,degraded:true};
      }
      return {dash,degraded:false};
    };
    const resolveHealthyState=st=>{
      if(!st)return {state:st,degraded:false};
      const key=st.conversationId||'__default__';
      if(!st._degraded){
        lastHealthyStateById.delete(key);
        lastHealthyStateById.set(key,st);
        while(lastHealthyStateById.size>16){
          const oldest=lastHealthyStateById.keys().next().value;
          if(oldest===undefined)break;
          lastHealthyStateById.delete(oldest);
        }
        return {state:st,degraded:false};
      }
      const hasData=Boolean(st.turns?.length||st.requests?.length||st.progress?.tasks?.length||st.progress?.toolCount||(st.contextWindow?.maxTokens>0));
      const cached=lastHealthyStateById.get(key);
      if(!hasData&&cached){
        return {state:{...cached,_degraded:true},degraded:true};
      }
      return {state:st,degraded:true};
    };
    const button=(label,onClick,extra={})=>h(Uy,{variant:'ghost',size:'sm',onClick,...extra},t(label));
    const item=(label,value)=>h(UP,{label:t(label),rightElement:h('span',{className:'tabular-nums'},value)});
    const section=(title,children)=>h(VP,{title:t(title)},children);
    const settingsSection=(title,children)=>h('div',{'data-agy-settings-section':t(title)},section(title,children));
    const card=(title,children,right)=>h('section',{className:'pt-card'},h('div',{className:'pt-card-head'},typeof title==='string'?h('h2',null,t(title)):title,right),children);
    const style=document.createElement('style');style.dataset.agyPanelStyle='';style.textContent=`
      .pt-page{position:relative;display:flex;flex-direction:column;container-type:inline-size;container-name:pt-page;--pt-success-text:color-mix(in srgb,var(--success) 78%,var(--foreground));--pt-error-text:color-mix(in srgb,var(--error) 78%,var(--foreground));height:100%;overflow:hidden;background:var(--background);color:var(--foreground)}
      .pt-page-scroll{flex:1;min-height:0;overflow:auto;scrollbar-gutter:stable}
      .pt-content{width:100%;max-width:1200px;margin:0 auto;padding:26px 24px;display:flex;flex-direction:column;gap:20px}
      .pt-header,.pt-alert,.pt-body{width:100%;max-width:760px;margin-inline:auto}.pt-body[data-wide=true],.pt-body[data-wide=errors]{max-width:1200px}.pt-body[data-wide=requests],.pt-body[data-wide=search],.pt-header[data-wide=overview],.pt-alert[data-wide=overview],.pt-body[data-wide=overview]{max-width:980px}.pt-header[data-wide=settings],.pt-alert[data-wide=settings],.pt-body[data-wide=settings]{max-width:1040px}
      .pt-header,.pt-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.pt-brand{display:inline-flex;align-items:center;gap:10px;min-width:0}.pt-brand-logo{width:28px;height:28px;flex:none;display:block;border-radius:7px;object-fit:contain;user-select:none;box-shadow:0 1px 3px #00000014}.pt-header h1{margin:0;font-size:20px;font-weight:600;letter-spacing:-.015em}
      .pt-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}.pt-stack{display:flex;flex-direction:column;gap:16px}
      .pt-page h3,.pt-section-title{margin:0;font-size:15px;font-weight:600!important;color:var(--foreground);letter-spacing:-.01em}
      .pt-tabs{display:inline-flex;align-items:center;height:32px;border:1px solid var(--border);border-radius:8px;padding:2px;gap:2px;user-select:none;max-width:100%;overflow:auto;background:color-mix(in oklab,var(--secondary) 20%,transparent)}
      .pt-tab{height:100%;padding:0 8px;white-space:nowrap;border-radius:6px;border:0;background:transparent;color:var(--secondary-foreground);cursor:pointer;font:inherit;outline:none}
      .pt-tab[aria-current=page]{background:var(--secondary);color:var(--foreground)}.pt-tab:focus-visible{outline:1px solid var(--primary)}
      .pt-field{height:32px;border:0;border-radius:9999px;background:var(--secondary);color:var(--foreground);padding:0 12px;display:inline-flex;align-items:center;justify-content:space-between;gap:10px;font:inherit;cursor:pointer;min-width:0;outline:none}.pt-field>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pt-field:focus-visible,.pt-search:focus-within{outline:2px solid var(--primary)}.pt-search{height:32px;display:flex;align-items:center;gap:8px;padding:0 12px;border-radius:9999px;background:var(--secondary);min-width:160px;flex:1}.pt-search input{min-width:0;width:100%;background:transparent;border:0;outline:none;color:var(--foreground);font:inherit}
      .pt-settings-search-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.pt-settings-search{flex:1;min-width:180px;height:34px;border:1px solid var(--border);background:color-mix(in oklab,var(--secondary) 38%,var(--card));border-radius:10px;padding:0 10px}.pt-settings-search-clear{width:20px;height:20px;padding:0;border:0;border-radius:9999px;background:transparent;color:var(--muted-foreground);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none;font-size:14px;line-height:1}.pt-settings-search-clear:hover{background:var(--secondary);color:var(--foreground)}.pt-settings-cats-dim{opacity:.58;transition:opacity 120ms ease}.pt-settings-search-empty{padding:24px 16px;border-radius:12px;border:1px dashed var(--border);text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px;color:var(--muted-foreground);font-size:13px}[data-agy-search-hidden="1"]{display:none!important}.pt-reset-row{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}.pt-reset-confirm{color:var(--pt-error-text)!important;border-color:color-mix(in srgb,var(--error) 45%,var(--border))!important;background:color-mix(in srgb,var(--error) 12%,transparent)!important}
      .pt-label-tip-wrap{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}.pt-qbtn{width:15px;height:15px;border-radius:9999px;border:1px solid var(--border);background:transparent;color:var(--muted-foreground);font-size:10.5px;font-weight:600;line-height:1;display:inline-flex;align-items:center;justify-content:center;cursor:help;user-select:none;flex:none}.pt-qbtn:hover{color:var(--foreground);border-color:var(--muted-foreground)}.pt-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
      .pt-settings-pill-btn{height:34px;padding:0 11px;border-radius:10px;border:1px solid var(--border);background:var(--card);color:var(--muted-foreground);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;transition:border-color 120ms ease,color 120ms ease,background 120ms ease}.pt-settings-pill-btn:hover{color:var(--foreground);background:color-mix(in srgb,var(--secondary) 55%,var(--card))}.pt-settings-pill-btn[aria-pressed=true]{border-color:var(--primary);color:var(--primary);background:color-mix(in srgb,var(--primary) 10%,var(--card));font-weight:600}
      .pt-settings-master-pill{height:34px;padding:0 11px;border-radius:10px;border:1px solid var(--border);background:var(--card);display:inline-flex;align-items:center;gap:8px;font-size:12.5px;font-weight:500;white-space:nowrap}
      .pt-keepalive-subwell{padding:2px 10px 6px;background:color-mix(in srgb,var(--secondary) 36%,transparent);border-top:1px solid color-mix(in srgb,var(--border) 65%,transparent);display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:16px}@media(max-width:640px){.pt-keepalive-subwell{grid-template-columns:1fr}}
      .pt-mod-opt-tag{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:5px;font-size:11px;font-weight:500;background:color-mix(in srgb,var(--primary) 12%,transparent);color:var(--primary);white-space:nowrap}.pt-mod-sys-tag{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:5px;font-size:11px;font-weight:500;background:var(--secondary);color:var(--muted-foreground);white-space:nowrap}.pt-mod-cfg-link{border:0;background:color-mix(in srgb,var(--primary) 10%,transparent);color:var(--primary);font:inherit;font-size:11.5px;font-weight:600;height:23px;padding:0 8px;border-radius:6px;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:4px}.pt-mod-cfg-link:hover{background:color-mix(in srgb,var(--primary) 18%,transparent)}
      .pt-mod-card[data-clickable=true]{cursor:pointer}.pt-mod-card[data-clickable=true]:hover{border-color:color-mix(in srgb,var(--primary) 50%,var(--border))}.pt-mod-card[data-selected=true]{border-color:var(--primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--primary) 18%,transparent)}
      .pt-drawer-layout{display:grid;grid-template-columns:minmax(0,1fr) 460px;gap:16px;align-items:start}.pt-drawer-layout .pt-mod-grid{grid-template-columns:1fr}
      .pt-companion-drawer{position:sticky;top:12px;max-height:calc(100vh - 32px);border:1px solid var(--border);border-radius:14px;background:var(--card);box-shadow:0 10px 28px #00000014;display:flex;flex-direction:column;overflow:hidden;min-width:0}
      .pt-drawer-head{padding:14px 16px 12px;border-bottom:1px solid var(--border);display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
      .pt-drawer-subbar{padding:8px 16px;border-bottom:1px solid color-mix(in srgb,var(--border) 70%,transparent);background:color-mix(in srgb,var(--secondary) 36%,transparent);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
      .pt-drawer-body{padding:14px 16px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:14px}
      .pt-drawer-foot{padding:9px 16px;border-top:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 26%,transparent);display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;color:var(--muted-foreground)}
      .pt-drawer-close{width:28px;height:28px;padding:0;border-radius:7px;border:1px solid var(--border);background:transparent;color:var(--muted-foreground);font-size:14px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:none}.pt-drawer-close:hover{background:var(--secondary);color:var(--foreground)}
      .pt-filter-mod-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 2px 0;font-size:13px;font-weight:600;color:var(--foreground)}
      @media(max-width:820px){.pt-drawer-layout{grid-template-columns:1fr}.pt-companion-drawer{position:absolute;top:0;right:0;bottom:0;width:min(460px,94%);max-width:100%;max-height:none;box-sizing:border-box;border-radius:14px 0 0 14px;border-right:0;z-index:90;box-shadow:-14px 0 38px #00000033}}
      @container pt-page (max-width:800px){.pt-drawer-layout{grid-template-columns:1fr}.pt-companion-drawer{position:absolute;top:0;right:0;bottom:0;width:min(460px,94%);max-width:100%;max-height:none;box-sizing:border-box;border-radius:14px 0 0 14px;border-right:0;z-index:90;box-shadow:-14px 0 38px #00000033}}
      .pt-card{border:1px solid var(--border);border-radius:12px;background:var(--card);overflow:hidden;min-width:0}.pt-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px 10px;flex-wrap:wrap}.pt-card-head h2{font-size:14px;font-weight:500;margin:0}
      .pt-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.pt-metric .pt-spark{margin-top:auto}.pt-metric{padding:15px 16px;display:flex;flex-direction:column;gap:8px}.pt-muted{color:var(--muted-foreground);font-size:12px}.pt-value{font-size:26px;line-height:1.2;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.02em}.pt-spark{width:100%;height:34px;display:block;color:var(--primary)}
      .pt-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.pt-table-wrap{overflow:auto;max-width:100%}.pt-table{width:100%;border-collapse:collapse;text-align:left;font-size:13px;font-variant-numeric:tabular-nums}.pt-table th{font-size:12px;color:var(--muted-foreground);font-weight:400;white-space:nowrap}.pt-table th,.pt-table td{padding:9px 11px;border-bottom:1px solid var(--border);vertical-align:middle}.pt-table tr:last-child td{border-bottom:0}.pt-status{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}.pt-status[data-state=success]{color:var(--pt-success-text)}.pt-status[data-state=error]{color:var(--pt-error-text)}.pt-status-dot{width:6px;height:6px;flex:none;border-radius:50%;background:var(--muted-foreground)}.pt-status[data-state=success] .pt-status-dot{background:var(--success)}.pt-status[data-state=error] .pt-status-dot{background:var(--error)}.pt-requests{table-layout:fixed;min-width:840px}.pt-requests .pt-date{white-space:nowrap;font-size:12px}.pt-table .numeric{text-align:right;white-space:nowrap}
      .pt-errors{table-layout:fixed;min-width:600px}.pt-table thead tr{height:36px}.pt-requests tbody tr,.pt-errors tbody tr{height:46px}.pt-requests tbody tr:hover{background:color-mix(in srgb,var(--secondary) 45%,transparent)}.pt-cache-drop-row{background:color-mix(in srgb,var(--error) 8%,transparent);box-shadow:inset 3px 0 0 var(--error)}.pt-cache-drop-row:hover{background:color-mix(in srgb,var(--error) 13%,transparent)!important}.pt-cache-hit[data-tone=high]{color:var(--pt-success-text);font-weight:500}.pt-cache-hit[data-tone=low]{color:var(--warning)}.pt-cache-hit[data-tone=drop]{color:var(--pt-error-text);font-weight:600}.pt-cache-drop-tag{display:inline-flex;align-items:center;padding:0 5px;height:15px;border-radius:4px;font-size:10px;font-weight:600;line-height:1;background:color-mix(in srgb,var(--error) 16%,transparent);color:var(--pt-error-text);margin-top:2px}.pt-compaction-tag{display:inline-flex;align-items:center;padding:0 5px;height:15px;border-radius:4px;font-size:10px;font-weight:600;line-height:1;background:color-mix(in srgb,var(--primary) 14%,transparent);color:var(--primary);margin-left:4px}.pt-cost-val[data-high=true]{color:var(--warning);font-weight:600}.pt-error-text{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;line-height:18px;max-height:36px}.pt-price-model{font-weight:500;white-space:nowrap}.pt-efforts{display:flex;gap:4px;margin-top:6px;flex-wrap:wrap}.pt-effort{font-size:11px;line-height:16px;padding:0 5px;border:1px solid var(--border);border-radius:4px;color:var(--muted-foreground)}
      .pt-heat{padding:0 18px 16px;display:flex;flex-direction:column;gap:6px;overflow:auto}.pt-heat-grid{display:grid;gap:4px;grid-template-rows:repeat(7,1fr);grid-auto-flow:column;grid-auto-columns:minmax(7px,1fr);min-width:430px;aspect-ratio:53/7;width:100%}.pt-heat-cell{border-radius:3px;min-width:0;min-height:7px;background:var(--secondary)}.pt-heat-cell:hover{transform:scale(1.4);box-shadow:0 0 0 1px var(--foreground)}.pt-heat-readout{min-width:430px;min-height:16px;font-size:11px;color:var(--muted-foreground);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pt-heat-axis{display:flex;align-items:center;justify-content:space-between;min-width:430px;font-size:10px;color:var(--muted-foreground);font-variant-numeric:tabular-nums}
      .pt-health{padding:0 18px 18px;display:flex;flex-direction:column;gap:10px}.pt-health-row{display:grid;grid-template-columns:135px minmax(0,1fr) 44px;align-items:center;gap:10px;font-size:11px}.pt-health-rail{display:grid;grid-template-columns:repeat(32,1fr);gap:3px}.pt-health-cell{height:16px;border-radius:3px;background:var(--secondary)}.pt-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pt-distribution{padding:0 18px 20px;display:flex;flex-direction:column;gap:16px;min-width:0}.pt-distribution-charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;max-width:640px;width:100%;margin-inline:auto}.pt-distribution-chart{margin:0;display:flex;justify-content:center;min-width:0}.pt-donut{position:relative;width:184px;max-width:100%;aspect-ratio:1}.pt-donut svg{width:100%;height:100%;display:block}.pt-donut-total{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:4px;pointer-events:none}.pt-donut-total strong{font-size:24px;line-height:1.2;font-weight:500;font-variant-numeric:tabular-nums;max-width:70%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pt-donut-segment{transition:opacity 120ms ease-out}.pt-donut-segment:hover{opacity:.75}.pt-distribution-legend{display:flex;flex-direction:column;gap:12px;max-width:640px;width:100%;margin-inline:auto;min-width:0}.pt-distribution-legend-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(64px,max-content) minmax(72px,max-content);align-items:center;column-gap:20px;font-size:12px}.pt-distribution-legend-row>span:not(:first-child){text-align:right;white-space:nowrap}.pt-distribution-model{display:flex;align-items:center;gap:8px;min-width:0}.pt-donut-dot{width:7px;height:7px;border-radius:50%;background:var(--pt-chart);flex:none}.pt-distribution-empty{text-align:center;line-height:1.5;min-width:0;width:100%;padding-block:4px;overflow-wrap:normal;word-break:normal}.pt-chart-0{--pt-chart:var(--chart-1)}.pt-chart-1{--pt-chart:var(--chart-2)}.pt-chart-2{--pt-chart:var(--chart-3)}.pt-chart-3{--pt-chart:var(--chart-4)}.pt-chart-4{--pt-chart:var(--chart-5)}.pt-chart-5{--pt-chart:var(--muted-foreground)}
      .pt-about-links{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.pt-update-status{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:8px 12px;font-size:12px;color:var(--muted-foreground)}.pt-release-notes{margin:0;padding:4px 14px 14px;overflow-wrap:anywhere;max-height:260px;overflow:auto;font-size:12px;line-height:1.55;color:var(--secondary-foreground);display:flex;flex-direction:column;gap:6px}.pt-release-notes h4,.pt-release-notes h5{margin:4px 0 0;font-size:12.5px;font-weight:600;color:var(--foreground);line-height:1.4}.pt-release-notes h4:first-child,.pt-release-notes h5:first-child{margin-top:0}.pt-release-notes p{margin:0}.pt-release-notes ul,.pt-release-notes ol{margin:0;padding-left:16px;display:flex;flex-direction:column;gap:3px}.pt-release-notes ul{list-style:disc}.pt-release-notes ol{list-style:decimal}.pt-release-notes ul ul{list-style:circle;margin-top:3px}.pt-release-notes strong{font-weight:600;color:var(--foreground)}.pt-release-notes code{font-family:var(--font-mono,ui-monospace,monospace);font-size:11px;padding:1px 4px;border-radius:4px;background:var(--secondary);color:var(--foreground)}.pt-release-notes a{color:var(--primary);text-decoration:underline;text-underline-offset:2px}.pt-release-notes hr{border:0;border-top:1px solid var(--border);margin:4px 0}
      .pt-plan-badge{position:relative;isolation:isolate;display:inline-flex;align-items:center;gap:9px;padding:9px 15px;border-radius:9999px;font-size:14px;font-weight:600;border:1px solid var(--border);background:var(--secondary);white-space:nowrap}.pt-plan-symbol{display:flex;align-items:center;justify-content:center}.pt-plan-badge[data-plan=pro]{background:linear-gradient(115deg,#e0edff,#e0faf4);color:#155b69;border-color:#bbd9f3;box-shadow:0 1px 8px #397cbd15}.pt-plan-badge[data-plan=plus]{background:linear-gradient(110deg,#fff0d7,#fff8ed);color:#815013;border-color:#ecd3a7}.pt-plan-badge[data-plan=team]{background:linear-gradient(110deg,#efe3ff,#fae9f4);color:#643785;border-color:#dec7ee}
      .pt-plan-badge[data-plan^=ultra]{color:#f8f9fa;background:#202124;border-color:#5f6368;box-shadow:inset 0 1px 0 #ffffff14}.pt-plan-badge[data-plan^=ultra] .pt-plan-symbol{color:#f3d28f}.pt-plan-badge[data-plan=ultra5]{background:#202124;border-color:#ad905b;box-shadow:inset 0 1px 0 #eedbb844}.pt-plan-badge[data-plan=ultra20]{background:linear-gradient(110deg,#171819,#303033 60%,#24211a);border-color:#e7c37b;box-shadow:0 0 0 1px #d7b66e24,0 2px 12px #b9984c29,inset 0 1px 0 #fff0c955}.pt-plan-badge[data-plan=ultra20] .pt-plan-symbol{color:#f9df9b}
      .dark .pt-plan-badge[data-plan=pro]{background:linear-gradient(110deg,#1c3b54,#204539);color:#d6f1ff;border-color:#426b79}.dark .pt-plan-badge[data-plan=plus]{background:linear-gradient(110deg,#4a3521,#453d27);color:#ffedcf;border-color:#79633f}.dark .pt-plan-badge[data-plan=team]{background:linear-gradient(110deg,#3c2854,#4d2c47);color:#f3e1ff;border-color:#795689}
      .pt-bar{display:block;width:100%;height:6px;flex-shrink:0;background:var(--secondary);border-radius:9999px;overflow:hidden}.pt-fill{display:block;height:100%;background:var(--primary);border-radius:inherit}@keyframes pt-indeterminate{from{transform:translateX(-100%)}to{transform:translateX(400%)}}.pt-fill[data-indeterminate=true]{animation:pt-indeterminate 1.4s ease-in-out infinite}@media(prefers-reduced-motion:reduce){.pt-fill[data-indeterminate=true]{animation:none}}.pt-quota{padding:18px;display:flex;flex-direction:column;gap:12px}.pt-estimate{display:inline-flex;align-items:center;gap:10px;font-size:12px;color:var(--muted-foreground);font-variant-numeric:tabular-nums}
      .pt-quota-hub-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(252px,1fr));gap:12px;padding:12px 16px 14px}
      .pt-quota-pool{padding:11px 13px;border-radius:10px;background:color-mix(in srgb,var(--secondary) 55%,transparent);border:1px solid color-mix(in srgb,var(--border) 78%,transparent);display:flex;flex-direction:column;gap:8px;min-width:0}
      .pt-quota-pool-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;font-size:12px}
      .pt-quota-pool-est{padding-top:6px;border-top:1px dashed var(--border);display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--muted-foreground);font-variant-numeric:tabular-nums}
      .pt-quota-acct-drawer{border-top:1px solid var(--border);padding:14px 16px;background:color-mix(in srgb,var(--secondary) 28%,transparent)}
      .pt-drill-btn{border:0;background:transparent;padding:1px 6px;margin:-1px -6px;border-radius:6px;font:inherit;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:background 120ms ease}
      .pt-drill-btn:hover{background:var(--secondary)}
      .pt-subbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:2px;scroll-margin-top:16px}
      .pt-err-inline-pill{display:inline-flex;align-items:center;height:17px;padding:0 5px;border-radius:5px;font-size:11px;font-weight:600;background:color-mix(in srgb,var(--error) 15%,transparent);color:var(--pt-error-text);margin-left:5px}
      .pt-event-diag-row td{padding:4px 12px 10px!important;font-size:12px;border-top:0!important}
      .pt-event-err-box{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 11px;border-radius:8px;background:var(--card);border:1px solid color-mix(in srgb,var(--error) 35%,var(--border))}
      .pt-event-err-code{font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;color:var(--pt-error-text);word-break:break-word;overflow-wrap:anywhere;flex:1;min-width:0}
      .pt-ov-sec{padding:4px;border-top:1px solid var(--border);display:flex;flex-direction:column}
      .pt-ov-toggle{display:flex;align-items:center;gap:6px;width:100%;padding:4px 6px 4px 8px;border:0;border-radius:8px;background:transparent;color:var(--foreground);font:inherit;text-align:left;cursor:pointer;outline:none}
      .pt-ov-toggle:focus-visible{box-shadow:0 0 0 1px var(--ring,var(--primary))}
      .pt-ov-title{font-size:12px;line-height:16px;font-weight:500;opacity:.5;user-select:none;transition:opacity 150ms ease}
      .pt-ov-badge{font-size:10px;line-height:1;font-weight:500;padding:2px 6px;border-radius:9999px;background:var(--border);color:var(--foreground);opacity:.5;font-variant-numeric:tabular-nums;white-space:nowrap;transition:opacity 150ms ease}
      .pt-ov-badge[data-tone=active]{background:color-mix(in srgb,var(--primary) 16%,transparent);color:var(--primary);opacity:.9}
      .pt-ov-badge[data-tone=warning]{background:color-mix(in srgb,var(--warning) 18%,transparent);color:var(--warning);opacity:.95}
      .pt-ov-badge[data-tone=critical]{background:color-mix(in srgb,var(--error) 16%,transparent);color:var(--pt-error-text,var(--error));opacity:.95}
      .pt-ov-chev{color:var(--muted-foreground);opacity:0;transform:rotate(0deg);transition:color 150ms ease,opacity 150ms ease,transform 150ms ease;flex-shrink:0}
      .pt-ov-toggle[aria-expanded=true] .pt-ov-chev{transform:rotate(90deg)}
      .pt-ov-toggle:hover .pt-ov-title,.pt-ov-toggle:focus-visible .pt-ov-title,.pt-ov-toggle:hover .pt-ov-badge,.pt-ov-toggle:focus-visible .pt-ov-badge{opacity:1}
      .pt-ov-toggle:hover .pt-ov-chev,.pt-ov-toggle:focus-visible .pt-ov-chev{opacity:1;color:var(--secondary-foreground)}
      @media(hover:none){.pt-ov-chev{opacity:.65}}
      .pt-ov-body{padding:4px 8px 6px;display:flex;flex-direction:column;gap:8px}
      .pt-progress-header{display:flex;align-items:center;gap:12px}
      .pt-progress-heading{min-width:0;flex:1;display:flex;flex-direction:column;gap:1px}
      .pt-progress-title{font-size:13px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500;color:var(--foreground)}
      .pt-progress-title[data-phase=retrying],.pt-progress-title[data-phase=waiting]{color:var(--warning)}
      .pt-progress-sub{font-size:11.5px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted-foreground)}
      .pt-task-list{display:flex;flex-direction:column;gap:2px;max-height:160px;overflow:auto}
      .pt-task{display:flex;align-items:center;gap:7px;padding:4px 6px;border-radius:6px;font-size:12px;color:var(--secondary-foreground);min-width:0}
      .pt-task[data-status=running]{background:var(--secondary);color:var(--foreground);font-weight:500}
      .pt-task[data-status=complete]{color:var(--muted-foreground)}
      .pt-task-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pt-trail{position:relative;display:flex;flex-direction:column;gap:2px}
      .pt-trail::before{content:'';position:absolute;left:9.5px;top:11px;bottom:11px;width:1px;background:color-mix(in srgb,var(--border) 100%,var(--foreground) 8%);pointer-events:none}
      .pt-trail-node{position:relative;display:flex;align-items:center;gap:8px;min-height:24px;padding:2px 6px 2px 4px;border-radius:7px;font-size:12px;min-width:0;transition:background 120ms ease}
      .pt-trail-node:hover{background:color-mix(in srgb,var(--secondary) 68%,transparent)}
      .pt-trail-dot-wrap{position:relative;z-index:1;width:12px;height:12px;flex:none;display:inline-flex;align-items:center;justify-content:center}
      .pt-trail-dot{width:6px;height:6px;border-radius:50%;background:var(--muted-foreground);box-shadow:0 0 0 2.5px var(--background)}
      .pt-trail-node[data-status=complete] .pt-trail-dot{background:var(--success)}
      .pt-trail-node[data-status=running] .pt-trail-dot{background:var(--primary);box-shadow:0 0 0 2.5px var(--background),0 0 0 5px color-mix(in srgb,var(--primary) 22%,transparent);animation:pt-beacon 1.6s ease-out infinite}
      .pt-trail-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--secondary-foreground)}
      .pt-trail-node[data-status=running] .pt-trail-label{color:var(--foreground);font-weight:500}
      .pt-trail-dur{flex:none;font-size:11px;font-variant-numeric:tabular-nums;color:var(--muted-foreground)}
      .pt-trail-node[data-status=running] .pt-trail-dur{color:var(--primary)}
      .pt-ov-quota-body{padding:2px 0 4px;display:flex;flex-direction:column;gap:2px}
      .pt-ov-quota-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:5px 8px;border:0;border-radius:8px;background:transparent;color:var(--foreground);font:inherit;font-size:12px;cursor:pointer;text-align:left;transition:background 120ms ease}
      .pt-ov-quota-row:hover{background:color-mix(in srgb,var(--secondary) 80%,transparent)}
      .pt-ov-quota-pills{display:grid;grid-auto-flow:column;grid-auto-columns:66px;gap:6px;flex:none;font-variant-numeric:tabular-nums}
      .pt-ov-qpill{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:space-between;gap:4px;width:66px;height:21px;padding:0 6px;border-radius:6px;font-size:11px;box-sizing:border-box;background:color-mix(in srgb,var(--secondary) 85%,transparent);color:var(--foreground)}
      .pt-ov-qpill-bar{position:absolute;left:0;bottom:0;height:2px;background:var(--primary)}
      .pt-ov-qpill[data-tone=warning] .pt-ov-qpill-bar{background:var(--warning)}.pt-ov-qpill[data-tone=warning]{color:var(--warning)}
      .pt-ov-qpill[data-tone=critical] .pt-ov-qpill-bar{background:var(--error)}.pt-ov-qpill[data-tone=critical]{color:var(--pt-error-text,var(--error))}
      @keyframes pt-beacon{0%{box-shadow:0 0 0 2.5px var(--background),0 0 0 2.5px color-mix(in srgb,var(--primary) 45%,transparent)}75%{box-shadow:0 0 0 2.5px var(--background),0 0 0 7px transparent}100%{box-shadow:0 0 0 2.5px var(--background),0 0 0 7px transparent}}
      @media(prefers-reduced-motion:reduce){.pt-trail-dot{animation:none!important}}
      .pt-outline{position:absolute;left:0;top:50%;transform:translateY(-50%);z-index:20;display:flex;flex-direction:column;align-items:center;gap:5px;width:28px;max-height:55%;overflow:auto;scrollbar-width:none}.pt-outline button{width:22px;height:18px;display:flex;align-items:center;justify-content:center;cursor:pointer;border:0;border-radius:4px;background:transparent;color:var(--muted-foreground)}.pt-outline button:hover,.pt-outline button:focus-visible{color:var(--primary);background:var(--secondary);outline:1px solid var(--primary)}
      .pt-calendar{padding:12px;color:var(--foreground);font-size:13px;--pt-cell:34px}.pt-calendar-months,.pt-calendar-month{position:relative;width:calc(var(--pt-cell)*7)}.pt-calendar-caption{height:36px;display:flex;align-items:center;justify-content:center;margin-bottom:8px;padding-inline:28px}.pt-calendar-dropdowns{display:flex;align-items:center;justify-content:center;gap:4px}.pt-calendar-dropdowns .pt-field{height:28px;padding-inline:8px;border-radius:6px;font-size:12px;gap:4px}.pt-calendar-caption-label{display:none}.pt-calendar-nav{position:absolute;inset-inline:0;top:0;pointer-events:none;z-index:1}.pt-calendar-nav-button{width:28px;height:34px;display:flex;align-items:center;justify-content:center;background:transparent;border:0;border-radius:6px;color:var(--foreground);cursor:pointer;pointer-events:auto}.pt-calendar-prev{position:absolute;top:0;inset-inline-start:0}.pt-calendar-next{position:absolute;top:0;inset-inline-end:0}.pt-calendar-nav-button:hover,.pt-calendar-day-button:hover{background:var(--secondary)}.pt-calendar-grid{width:100%;border-collapse:collapse;table-layout:fixed}.pt-calendar-weekday{height:28px;font-size:11px;font-weight:400;color:var(--muted-foreground);text-align:center}.pt-calendar-day{width:var(--pt-cell);height:var(--pt-cell);padding:0;text-align:center;position:relative}.pt-calendar-day-button{width:100%;height:var(--pt-cell);border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer}.pt-calendar-nav-button:focus-visible,.pt-calendar-day-button:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}.pt-calendar-today:not(.pt-calendar-selected) .pt-calendar-day-button{box-shadow:inset 0 0 0 1px var(--border)}.pt-calendar-range-middle{background:var(--secondary)}.pt-calendar-range-start .pt-calendar-day-button,.pt-calendar-range-end .pt-calendar-day-button{background:var(--primary);color:var(--primary-foreground,#fff)}.pt-calendar-range-start{border-start-start-radius:6px;border-end-start-radius:6px}.pt-calendar-range-end{border-start-end-radius:6px;border-end-end-radius:6px}.pt-calendar-outside{color:var(--muted-foreground);opacity:.55}.pt-calendar-disabled{opacity:.35}.pt-calendar-hidden{visibility:hidden}
      .pt-acct-trigger{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--foreground);cursor:pointer;text-align:left;transition:background 120ms ease,border-color 120ms ease;font:inherit}.pt-acct-trigger:hover{background:var(--sidebar-muted,var(--secondary))}.pt-acct-trigger:focus-visible{outline:2px solid var(--primary);outline-offset:-1px}
      .pt-acct-avatar{width:28px;height:28px;border-radius:9999px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;flex:none;border:1px solid var(--border);background:var(--secondary);color:var(--foreground);overflow:hidden}.pt-acct-avatar[data-size=lg]{width:36px;height:36px;font-size:14px}.pt-acct-avatar[data-photo=true]{background:var(--secondary)}
      .pt-acct-avatar-img{width:100%;height:100%;object-fit:cover;display:block}
      .pt-acct-avatar[data-plan=pro]{background:linear-gradient(135deg,#dbeafe,#d1fae5);color:#155b69;border-color:#93c5fd}.pt-acct-avatar[data-plan=plus]{background:linear-gradient(135deg,#fef3c7,#ffedd5);color:#815013;border-color:#fcd34d}.pt-acct-avatar[data-plan=team]{background:linear-gradient(135deg,#f3e8ff,#fce7f3);color:#643785;border-color:#d8b4fe}.pt-acct-avatar[data-plan^=ultra]{background:#202124;color:#f3d28f;border-color:#ad905b}
      .dark .pt-acct-avatar[data-plan=pro]{background:linear-gradient(135deg,#1e3a5f,#1a4731);color:#bae6fd;border-color:#3b82f6}.dark .pt-acct-avatar[data-plan=plus]{background:linear-gradient(135deg,#4a3521,#453d27);color:#ffedcf;border-color:#92400e}.dark .pt-acct-avatar[data-plan=team]{background:linear-gradient(135deg,#3c2854,#4d2c47);color:#f3e1ff;border-color:#7e22ce}
      .pt-acct-pill{display:inline-flex;align-items:center;gap:4px;font-size:11px;line-height:16px;padding:1px 7px;border-radius:9999px;font-variant-numeric:tabular-nums;white-space:nowrap;background:var(--secondary);color:var(--secondary-foreground);border:1px solid transparent}
      .pt-acct-pill[data-tone=warning]{background:color-mix(in srgb,var(--warning) 16%,transparent);color:var(--warning);border-color:color-mix(in srgb,var(--warning) 32%,transparent)}
      .pt-acct-pill[data-tone=critical]{background:color-mix(in srgb,var(--error) 16%,transparent);color:var(--pt-error-text,var(--error));border-color:color-mix(in srgb,var(--error) 32%,transparent)}
      .pt-acct-pill[data-tone=active]{background:color-mix(in srgb,var(--primary) 14%,transparent);color:var(--primary);border-color:color-mix(in srgb,var(--primary) 30%,transparent)}
      .pt-acct-alias-tag{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;line-height:16px;padding:1px 6px;border-radius:5px;font-weight:500;white-space:nowrap;background:color-mix(in srgb,var(--foreground) 6%,transparent);color:var(--secondary-foreground);border:1px solid color-mix(in srgb,var(--border) 90%,transparent);max-width:132px}
      .pt-acct-alias-tag>svg{opacity:.62;flex-shrink:0}
      .pt-acct-alias-tag>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pt-acct-win-tag{display:inline-flex;align-items:center;font-size:10px;line-height:14px;padding:0 4px;border-radius:4px;font-weight:500;background:color-mix(in srgb,var(--foreground) 7%,transparent);color:var(--muted-foreground);flex-shrink:0}
      .pt-acct-plan-mini{display:inline-flex;align-items:center;gap:3px;font-size:10px;line-height:16px;padding:0 6px;border-radius:9999px;font-weight:600;white-space:nowrap;border:1px solid var(--border);background:var(--secondary);color:var(--secondary-foreground)}
      .pt-acct-plan-mini[data-plan=pro]{background:linear-gradient(115deg,#e0edff,#e0faf4);color:#155b69;border-color:#bbd9f3}.pt-acct-plan-mini[data-plan=plus]{background:linear-gradient(110deg,#fff0d7,#fff8ed);color:#815013;border-color:#ecd3a7}.pt-acct-plan-mini[data-plan=team]{background:linear-gradient(110deg,#efe3ff,#fae9f4);color:#643785;border-color:#dec7ee}.pt-acct-plan-mini[data-plan^=ultra]{color:#f3d28f;background:#202124;border-color:#ad905b}
      .dark .pt-acct-plan-mini[data-plan=pro]{background:linear-gradient(110deg,#1c3b54,#204539);color:#d6f1ff;border-color:#426b79}.dark .pt-acct-plan-mini[data-plan=plus]{background:linear-gradient(110deg,#4a3521,#453d27);color:#ffedcf;border-color:#79633f}.dark .pt-acct-plan-mini[data-plan=team]{background:linear-gradient(110deg,#3c2854,#4d2c47);color:#f3e1ff;border-color:#795689}
      .pt-acct-popover{display:flex;flex-direction:column;gap:6px;padding:4px}.pt-acct-pop-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 2px 4px}
      .pt-acct-pop-refresh{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--muted-foreground);cursor:pointer;transition:background 120ms ease,border-color 120ms ease,color 120ms ease}.pt-acct-pop-refresh:hover{background:var(--secondary);border-color:var(--border);color:var(--foreground)}.pt-acct-pop-refresh:focus-visible{outline:2px solid var(--primary);outline-offset:-1px}.pt-acct-pop-refresh:disabled{opacity:.55;cursor:default}
      .pt-acct-pop-list{display:flex;flex-direction:column;gap:4px;max-height:316px;overflow-y:auto;overscroll-behavior:contain;padding-right:2px}
      .pt-acct-pop-item{display:flex;flex-direction:column;gap:6px;width:100%;padding:8px 10px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--foreground);text-align:left;cursor:pointer;font:inherit;transition:background 120ms ease,border-color 120ms ease}
      .pt-acct-pop-item:hover{background:var(--secondary)}.pt-acct-pop-item[data-active=true]{background:color-mix(in srgb,var(--primary) 8%,var(--secondary));border-color:color-mix(in srgb,var(--primary) 32%,var(--border))}.pt-acct-pop-item[data-disabled=true]{opacity:.62}.pt-acct-pop-item:disabled{cursor:not-allowed}.pt-acct-pop-item:disabled:hover{background:transparent}.pt-acct-pop-item:focus-visible{outline:2px solid var(--primary);outline-offset:-1px}
      .pt-acct-mini-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.pt-acct-mini-group{display:flex;flex-direction:column;gap:4px;min-width:0}
      .pt-acct-mini-head{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:11px;min-width:0}.pt-acct-mini-name{display:inline-flex;align-items:center;gap:4px;min-width:0;color:var(--muted-foreground)}.pt-acct-mini-name>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pt-acct-mini-bar{display:block;width:100%;height:4px;border-radius:9999px;background:color-mix(in srgb,var(--muted-foreground) 20%,transparent);overflow:hidden}.pt-acct-mini-fill{display:block;height:100%;border-radius:inherit}
      .pt-acct-pop-foot{display:flex;flex-direction:column;gap:2px;padding-top:6px;border-top:1px solid var(--border)}
      .pt-acct-pop-action{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border-radius:6px;border:0;background:transparent;color:var(--foreground);font:inherit;font-size:12px;cursor:pointer;text-align:left}.pt-acct-pop-action:hover{background:var(--secondary)}
      .pt-acct-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;min-height:34px}
      .pt-acct-cards{display:flex;flex-direction:column;gap:12px}.pt-acct-card{transition:border-color 140ms ease,box-shadow 140ms ease}.pt-acct-card[data-active=true]{border-color:color-mix(in srgb,var(--primary) 45%,var(--border));box-shadow:0 0 0 1px color-mix(in srgb,var(--primary) 16%,transparent)}.pt-acct-card[data-disabled=true]{opacity:.72}.pt-acct-card[data-drag-over=true]{box-shadow:inset 0 2px 0 var(--primary)}
      .pt-acct-card-body{padding:14px 18px;display:flex;flex-direction:column;gap:12px}
      .pt-acct-card-head-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;flex-wrap:nowrap}
      .pt-acct-card-quotas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      .pt-acct-bucket-box{padding:10px 12px;border-radius:8px;background:color-mix(in srgb,var(--secondary) 55%,transparent);display:flex;flex-direction:column;gap:8px;min-width:0}
      .pt-acct-edit-form{display:flex;align-items:center;gap:6px;flex:1;min-width:0;width:100%}
      .pt-acct-input{display:block;width:100%;height:36px;padding:0 12px;border-radius:8px;border:1px solid var(--border);background:var(--background);color:var(--foreground);font:inherit;font-size:13px;line-height:1.4;box-sizing:border-box;outline:none!important;transition:border-color 120ms ease,box-shadow 120ms ease}
      .pt-acct-input[data-inline=true]{flex:1;min-width:0;width:auto;height:30px;padding:0 10px}
      .pt-acct-input:focus,.pt-acct-input:focus-visible{outline:none!important;border-color:var(--primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--primary) 20%,transparent)}
      .pt-num-suffix-wrap{display:inline-flex;align-items:center;height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--border);background:var(--background);color:var(--foreground);gap:5px;flex-shrink:0;transition:border-color 140ms ease,box-shadow 140ms ease}
      .pt-num-suffix-wrap:focus-within{border-color:var(--primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--primary) 20%,transparent)}
      .pt-num-suffix-input{width:56px;border:0;outline:none!important;background:transparent;color:var(--foreground);font:inherit;font-size:13px;font-variant-numeric:tabular-nums;text-align:right;padding:0}
      .pt-num-suffix-unit{font-size:12px;color:var(--muted-foreground);user-select:none;white-space:nowrap}
      .pt-acct-edit-btn{flex-shrink:0;white-space:nowrap}
      .pt-acct-table{table-layout:fixed;width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}.pt-acct-table th{font-size:11px;color:var(--muted-foreground);font-weight:500;padding:9px 8px;border-bottom:1px solid var(--border);text-align:left;white-space:nowrap}.pt-acct-table td{padding:9px 8px;border-bottom:1px solid var(--border);vertical-align:middle}.pt-acct-table tbody tr{height:68px;transition:background 120ms ease}.pt-acct-table tr:last-child td{border-bottom:0}.pt-acct-table tr[data-active=true]{background:color-mix(in srgb,var(--primary) 6%,transparent)}.pt-acct-table tr[data-disabled=true]{opacity:.68}.pt-acct-table tr[data-drag-over=true]{box-shadow:inset 0 2px 0 var(--primary)}
      .pt-acct-grip{display:inline-flex;align-items:center;justify-content:center;width:20px;height:28px;color:var(--muted-foreground);cursor:grab;opacity:.5;flex-shrink:0;border-radius:4px}.pt-acct-grip:hover{opacity:1;color:var(--foreground);background:var(--secondary)}
      .pt-acct-th-quota{display:flex;align-items:center;justify-content:space-between;gap:8px}
      .pt-acct-win-mini{display:inline-flex;align-items:center;border:1px solid var(--border);border-radius:6px;padding:1px;gap:1px;background:color-mix(in oklab,var(--secondary) 25%,transparent)}
      .pt-acct-win-mini button{height:20px;padding:0 6px;border:0;border-radius:4px;background:transparent;color:var(--muted-foreground);font:inherit;font-size:11px;cursor:pointer;line-height:1}.pt-acct-win-mini button[aria-pressed=true]{background:var(--secondary);color:var(--foreground);font-weight:500}
      .pt-acct-cell-primary{display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:nowrap}.pt-acct-cell-name{font-weight:600;font-size:13px;flex-shrink:0;max-width:48%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pt-acct-cell-email{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pt-acct-cell-badges{display:flex;align-items:center;gap:5px;margin-top:4px;min-width:0;flex-wrap:nowrap;overflow:hidden}
      .pt-acct-quota-chips{display:flex;flex-direction:column;gap:4px;width:100%}
      .pt-acct-quota-chip{position:relative;display:flex;align-items:center;justify-content:space-between;gap:6px;height:22px;padding:0 8px;border-radius:6px;background:var(--secondary);overflow:hidden;font-size:11px;line-height:22px}
      .pt-acct-chip-fill{position:absolute;inset:0 auto 0 0;background:color-mix(in srgb,var(--primary) 16%,transparent);pointer-events:none;border-radius:inherit}
      .pt-acct-quota-chip[data-tone=warning] .pt-acct-chip-fill{background:color-mix(in srgb,var(--warning) 22%,transparent)}
      .pt-acct-quota-chip[data-tone=critical] .pt-acct-chip-fill{background:color-mix(in srgb,var(--error) 22%,transparent)}
      .pt-acct-chip-label,.pt-acct-chip-meta{position:relative;z-index:1;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
      .pt-acct-icon-seg{display:inline-flex;align-items:center;height:32px;border:1px solid var(--border);border-radius:8px;padding:2px;gap:2px;background:color-mix(in oklab,var(--secondary) 20%,transparent);flex-shrink:0}
      .pt-acct-icon-btn{width:28px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground);cursor:pointer}.pt-acct-icon-btn[aria-pressed=true]{background:var(--secondary);color:var(--foreground)}
      .pt-acct-autoswitch{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 10px;border:1px solid var(--border);border-radius:8px;background:var(--card);font-size:12px;white-space:nowrap}
      .pt-acct-modal-backdrop{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);padding:16px}.pt-page .pt-acct-modal-backdrop{position:absolute}
      .pt-acct-modal-card{width:100%;max-width:440px;padding:20px;border-radius:12px;border:1px solid var(--border);background:var(--background);color:var(--foreground);box-shadow:0 12px 32px rgba(0,0,0,.22);display:flex;flex-direction:column;gap:14px}
      .pt-acct-warn-box{padding:10px 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--warning) 45%,var(--border));background:color-mix(in srgb,var(--warning) 12%,transparent);font-size:12px;line-height:1.55;display:flex;align-items:flex-start;gap:8px}
      .pt-acct-risk-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:12px;line-height:1.55;color:var(--muted-foreground)}
      .pt-proxy-banner{padding:10px 14px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;background:color-mix(in srgb,var(--secondary) 40%,transparent)}
      .pt-proxy-banner[data-state=mismatch]{background:color-mix(in srgb,var(--warning) 10%,transparent)}
      .pt-proxy-dot{width:7px;height:7px;border-radius:50%;flex:none;background:var(--muted-foreground)}.pt-proxy-dot[data-state=active]{background:var(--success)}.pt-proxy-dot[data-state=mismatch]{background:var(--warning)}
      .pt-proxy-fields{padding:12px 14px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:12px}
      .pt-proxy-field{display:flex;flex-direction:column;gap:6px}
      .pt-proxy-field-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
      .pt-proxy-grid{display:grid;grid-template-columns:112px minmax(0,1fr) 96px;gap:8px;align-items:center}
      .pt-proxy-grid .pt-field{height:36px;width:100%;border-radius:8px;border:1px solid var(--border);background:var(--background);padding:0 10px}
      .pt-proxy-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:2px}
      .pt-proxy-feedback{font-size:12px;line-height:1.5;padding:8px 10px;border-radius:8px;border:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 45%,transparent);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
      .pt-proxy-feedback[data-tone=ok]{border-color:color-mix(in srgb,var(--success) 40%,var(--border));background:color-mix(in srgb,var(--success) 10%,transparent);color:var(--pt-success-text)}
      .pt-proxy-feedback[data-tone=error]{border-color:color-mix(in srgb,var(--error) 40%,var(--border));background:color-mix(in srgb,var(--error) 10%,transparent);color:var(--pt-error-text)}
      .pt-proxy-feedback[data-tone=warning]{border-color:color-mix(in srgb,var(--warning) 45%,var(--border));background:color-mix(in srgb,var(--warning) 10%,transparent);color:var(--foreground)}
      .pt-bubble-panel{padding:12px 16px 14px;display:flex;flex-direction:column;gap:12px}
      .pt-bubble-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      .pt-bubble-meta{display:flex;flex-direction:column;gap:2px;min-width:0}
      .pt-bubble-title{font-size:13.5px;font-weight:500;color:var(--foreground);line-height:1.35}
      .pt-bubble-controls{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;flex-shrink:0}
      .pt-bubble-divider{width:1px;height:16px;background:var(--border);flex:none}
      .pt-bubble-pill{position:relative;height:26px;padding:0 10px;border-radius:9999px;border:1px solid var(--border);background:var(--background);color:var(--secondary-foreground);font:inherit;font-size:12px;line-height:1;display:inline-flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap;box-sizing:border-box;transition:border-color 120ms ease,background 120ms ease,color 120ms ease}
      .pt-bubble-pill:hover{background:var(--secondary);color:var(--foreground)}
      .pt-bubble-pill[aria-pressed=true]{border-color:var(--primary);background:color-mix(in srgb,var(--primary) 10%,var(--background));color:var(--foreground)}
      .pt-bubble-pill:focus-visible{outline:2px solid var(--primary);outline-offset:1px}
      .pt-bubble-pill input[type=color]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;border:0;padding:0}
      .pt-bubble-dot{width:10px;height:10px;border-radius:9999px;flex:none;background:var(--pt-dot,var(--primary));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--foreground) 18%,transparent)}
      .pt-bubble-swatches{display:inline-flex;align-items:center;gap:7px;height:26px}
      .pt-bubble-swatch{position:relative;width:20px;height:20px;padding:0;margin:0;border-radius:9999px;border:1px solid color-mix(in srgb,var(--foreground) 18%,transparent);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;line-height:0;background:var(--pt-swatch,var(--primary));transition:box-shadow 120ms ease,border-color 120ms ease}
      .pt-bubble-swatch[aria-pressed=true]{box-shadow:0 0 0 2px var(--card,var(--background)),0 0 0 3.5px var(--primary)}
      .pt-bubble-swatch:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
      .pt-bubble-swatch svg{width:11px;height:11px;display:block;pointer-events:none;opacity:0;transition:opacity 120ms ease}
      .pt-bubble-swatch[aria-pressed=true] svg{opacity:1}
      .pt-bubble-stage{display:flex;align-items:center;justify-content:center;padding:12px 16px;border-radius:10px;border:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 32%,var(--background))}
      .pt-bubble-preview{display:inline-flex;align-items:center;justify-content:center;padding:7px 14px;border-radius:18px;font-size:13px;line-height:1.4;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis;color:var(--foreground);border:1px solid color-mix(in srgb,var(--pt-preview-tint,var(--primary)) 26%,var(--border));background:color-mix(in srgb,var(--pt-preview-tint,var(--primary)) 11%,var(--card));transition:background 140ms ease,border-color 140ms ease}
      .dark .pt-bubble-preview{border-color:color-mix(in srgb,var(--pt-preview-tint,var(--primary)) 38%,var(--border));background:color-mix(in srgb,var(--pt-preview-tint,var(--primary)) 22%,var(--card))}
      .pt-search-list{display:flex;flex-direction:column;divide-y:1px solid var(--border)}
      .pt-search-item{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--border);cursor:pointer;transition:background 120ms ease;text-align:left;background:transparent}
      .pt-search-item:last-child{border-bottom:0}
      .pt-search-item:hover,.pt-search-item:focus-visible{background:color-mix(in srgb,var(--secondary) 55%,transparent);outline:none}
      .pt-search-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
      .pt-search-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;min-width:0}
      .pt-search-title{font-weight:600;font-size:13.5px;color:var(--foreground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:420px}
      .pt-search-badge{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:5px;font-size:11px;font-weight:500;background:var(--secondary);color:var(--secondary-foreground);white-space:nowrap}
      .pt-search-badge[data-kind=code],.pt-search-badge[data-kind=command]{background:color-mix(in srgb,var(--primary) 14%,transparent);color:var(--primary)}
      .pt-search-snippet{font-size:12.5px;line-height:1.5;color:var(--secondary-foreground);word-break:break-word;overflow-wrap:anywhere}
      .pt-search-snippet[data-mono=true]{font-family:var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:12px;padding:6px 9px;border-radius:7px;background:color-mix(in srgb,var(--secondary) 65%,transparent);color:var(--foreground)}
      .pt-search-mark{background:color-mix(in srgb,var(--warning) 34%,transparent);color:var(--foreground);border-radius:3px;padding:0 2px;font-weight:600}
      .pt-search-kbd{display:inline-flex;align-items:center;height:20px;padding:0 6px;border-radius:5px;border:1px solid var(--border);background:var(--card);color:var(--muted-foreground);font-size:11px;font-family:var(--font-mono,ui-monospace,monospace);white-space:nowrap}
      .pt-mod-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      .pt-mod-card{padding:14px 16px;border-radius:12px;border:1px solid var(--border);background:var(--card);display:flex;flex-direction:column;justify-content:space-between;gap:10px;min-width:0;transition:border-color 120ms ease,opacity 120ms ease}
      .pt-mod-card[data-active=false]{border-style:dashed;opacity:.82}
      .pt-mod-head{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}
      .pt-mod-title-wrap{display:flex;align-items:center;gap:8px;min-width:0;flex:1}
      .pt-mod-dot{width:8px;height:8px;border-radius:50%;flex:none;background:var(--muted-foreground)}
      .pt-mod-dot[data-active=true]{background:var(--success)}
      .pt-mod-title{font-size:13.5px;font-weight:600;color:var(--foreground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pt-mod-desc{font-size:12px;line-height:1.5;color:var(--muted-foreground)}
      .pt-mod-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--muted-foreground);font-variant-numeric:tabular-nums}
      .pt-mod-dev-badge{display:inline-flex;align-items:center;height:24px;padding:0 8px;border-radius:6px;border:1px solid color-mix(in srgb,var(--primary) 38%,var(--border));background:color-mix(in srgb,var(--primary) 12%,var(--secondary));color:var(--primary);font-size:11px;font-weight:600;white-space:nowrap}
      .pt-font-popup{width:360px!important;max-width:calc(100vw - 32px)!important;padding:10px!important}
      .pt-font-options{max-height:240px;overflow-y:auto;margin-top:6px;display:flex;flex-direction:column;gap:2px}
      .pt-font-option{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;width:100%;padding:7px 9px;border:0;border-radius:6px;background:transparent;color:var(--foreground);font:inherit;font-size:13px;text-align:left;cursor:pointer}
      .pt-font-option:hover,.pt-font-option:focus-visible{background:var(--secondary);outline:1px solid var(--primary);outline-offset:-1px}.pt-font-option[aria-selected=true]{background:var(--secondary)}
      .pt-price-mode{display:inline-flex;align-items:center;border:1px solid var(--border);border-radius:8px;padding:2px;gap:2px;background:color-mix(in oklab,var(--secondary) 20%,transparent)}
      .pt-price-mode-btn{border:0;border-radius:6px;background:transparent;color:var(--secondary-foreground);font:inherit;font-size:12px;padding:0 8px;cursor:pointer;white-space:nowrap}
      .pt-price-mode-btn[aria-pressed=true]{background:var(--secondary);color:var(--foreground);font-weight:500}
      .pt-beam-subrow{padding-top:10px;border-top:1px solid color-mix(in srgb,var(--border) 68%,transparent)}
      .pt-sub-toggle-row{align-items:center}
      .pt-about-sub{font-size:12px;line-height:1.45;color:var(--muted-foreground)}
      .pt-about-sub[data-tone=ok]{color:var(--pt-success-text)}
      .pt-about-sub[data-tone=error]{color:var(--pt-error-text)}
      @media(max-width:900px){.pt-content{padding:24px}.pt-grid2{grid-template-columns:1fr}}@media(max-width:600px){.pt-distribution-charts{gap:12px}.pt-distribution-legend-row{column-gap:12px}.pt-content{padding:16px}.pt-metrics,.pt-mod-grid{grid-template-columns:1fr}.pt-health-row{grid-template-columns:100px minmax(0,1fr) 36px}.pt-acct-card-quotas{grid-template-columns:1fr}}
      @container pt-page (max-width:900px){.pt-content{padding:20px 16px}.pt-grid2{grid-template-columns:1fr}}@container pt-page (max-width:600px){.pt-distribution-charts{grid-template-columns:1fr;gap:12px}.pt-distribution-legend-row{column-gap:12px}.pt-content{padding:14px 12px;gap:14px}.pt-brand{gap:8px}.pt-brand-logo{width:24px;height:24px;border-radius:6px}.pt-header h1{font-size:17px}.pt-metrics,.pt-mod-grid{grid-template-columns:1fr}.pt-health-row{grid-template-columns:100px minmax(0,1fr) 36px}.pt-acct-card-quotas{grid-template-columns:1fr}}
    `;document.head.append(style);
    function BrandLogo(){
      const src=typeof env.logoUrl==='string'&&env.logoUrl?env.logoUrl:(typeof globalThis.__agyLogoUrl==='string'?globalThis.__agyLogoUrl:'');
      if(src)return h('img',{src,alt:'','aria-hidden':'true',className:'pt-brand-logo','data-testid':'agy-brand-logo',draggable:false});
      return h('svg',{viewBox:'11 11 106 106','aria-hidden':'true',className:'pt-brand-logo','data-testid':'agy-brand-logo'},
        h('rect',{x:12,y:12,width:104,height:104,rx:26,fill:'#FFFFFF',stroke:'#E5E7EB',strokeWidth:1.5}),
        h('path',{d:'M34 89C43 68 52 38 64 38C76 38 85 68 94 89',fill:'none',stroke:'#3B82F6',strokeWidth:13,strokeLinecap:'round'}),
        h('path',{d:'M75 27L54 65H68L54 101L82 59H67L75 27Z',fill:'#FACC15',stroke:'#EA580C',strokeWidth:2.5,strokeLinejoin:'round'}));
    }
    function Tabs({value,onChange,items,testId}){return h('nav',{className:'agy-pill pt-tabs','aria-label':'Antigravity Max','data-testid':testId},...items.map(([key,label])=>h('button',{key,type:'button',className:'agy-pill pt-tab','aria-current':value===key?'page':undefined,'data-testid':testId==='agy-page-tabs'?`agy-tab-${key}`:undefined,onClick:()=>onChange(key),onKeyDown:event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const index=items.findIndex(([id])=>id===value),next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowRight'?1:-1)+items.length)%items.length;onChange(items[next][0]);event.currentTarget.parentElement.children[next].focus();}},typeof label==='string'?t(label):label)));}
    function Select({value,onChange,label,items,testId}){const selected=items.find(([key])=>String(key)===String(value));const display=name=>['简体中文','繁體中文','English'].includes(name)?name:t(name);return h(kT,null,h(lT,{asChild:true},h('button',{type:'button','aria-label':t(label),'data-testid':testId,className:'agy-field pt-field'},h('span',null,display(selected?.[1]||label)),icon('expand_more'))),h(mT,{align:'end',className:'min-w-44 max-h-80 overflow-y-auto'},...items.map(([key,name])=>h(nT,{key,selected:String(key)===String(value),onClick:()=>onChange(key),'data-testid':testId?`${testId}-${key}`:undefined},display(name)))));}
    function CalendarDropdown({value,onChange,options:choices,...props}){const year=String(props['aria-label']||'').toLowerCase().includes('year')||Number(value)>31;return h(Select,{value,onChange:next=>onChange?.({target:{value:String(next)}}),label:year?text('选择年份','Choose year'):text('选择月份','Choose month'),items:choices.filter(option=>!option.disabled).map(option=>[option.value,option.label]),testId:year?'agy-calendar-year':'agy-calendar-month'});}
    function DateRangePicker({start,end,onChange}){const [open,setOpen]=R.useState(false),Calendar=globalThis.__agyLoadCalendar?.().DateRangeCalendar,from=start?new Date(start+'T00:00:00'):undefined,to=end?new Date(end+'T00:00:00'):undefined,label=from&&to?`${from.toLocaleDateString(env.options().language)} - ${to.toLocaleDateString(env.options().language)}`:text('选择日期范围','Select date range'),key=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;return h(HC,{open,onOpenChange:setOpen,placement:'bottom-start'},h(IC,{asChild:true},h('button',{type:'button',className:'agy-field pt-field','data-testid':'agy-date-range','aria-label':text('选择日期范围','Select date range')},icon('schedule'),h('span',null,label))),h(JC,{className:'!w-auto p-0 max-w-[calc(100vw-32px)]','data-testid':'agy-date-range-popup','aria-label':text('日期范围','Date range'),role:'dialog'},Calendar&&h(Calendar,{value:from&&to?{from,to}:undefined,language:env.options().language,Dropdown:CalendarDropdown,Chevron:({orientation})=>icon(orientation==='left'?'chevron_left':'chevron_right'),onComplete:range=>{onChange(key(range.from),key(range.to));setOpen(false);}})));}
    function Tip({label,children}){const id=R.useId();return h(R.Fragment,null,h('span',{'data-tooltip-id':id,tabIndex:0},children),h(Sy,{id},label));}
    function Refresh({onClick,busy,label='刷新数据',testId}){return h(Uy,{variant:'ghost',size:'icon-lg',onClick,disabled:busy,tooltip:t(label),'aria-label':t(label),'data-testid':testId,className:'rounded-full border border-border'},icon('refresh',18,{className:busy?'animate-spin':''}));}
    function Spark({values}){const max=Math.max(1,...values),line=values.map((value,i)=>`${i/(values.length-1)*300},${34-value/max*30}`).join(' ');return h('svg',{viewBox:'0 0 300 36',className:'pt-spark',preserveAspectRatio:'none','aria-hidden':true},h('polyline',{points:`0,36 ${line} 300,36`,fill:'currentColor',opacity:.08}),h('polyline',{points:line,fill:'none',stroke:'currentColor',strokeWidth:1.5,vectorEffect:'non-scaling-stroke'}));}
    function formatStepDur(ms){if(!Number.isFinite(ms)||ms<0)return '';if(ms<1000)return `${(Math.max(100,Math.round(ms/100)*100)/1000).toFixed(1)}s`;if(ms<60000)return `${(ms/1000).toFixed(1)}s`;return `${Math.floor(ms/60000)}m ${Math.floor(ms%60000/1000)}s`;}
    function formatClock(ms){if(!Number.isFinite(ms)||ms<0)return '';return `${Math.floor(ms/60000)}:${String(Math.floor(ms%60000/1000)).padStart(2,'0')}`;}
    function ProgressRing({percent,status,warning=false}){const value=percent??0,stroke=status==='error'?'var(--error)':warning?'var(--warning)':status==='complete'?'var(--success)':'var(--primary)';return h('div',{style:{width:44,height:44,position:'relative',flexShrink:0},role:percent==null?'img':'progressbar','aria-label':t('任务进度'),'aria-valuenow':percent??undefined,'aria-valuemin':percent==null?undefined:0,'aria-valuemax':percent==null?undefined:100},h('svg',{width:44,height:44,viewBox:'0 0 44 44','aria-hidden':true},h('circle',{cx:22,cy:22,r:18,fill:'none',stroke:'var(--secondary)',strokeWidth:3}),h('circle',{cx:22,cy:22,r:18,fill:'none',stroke,strokeWidth:3,strokeLinecap:'round',strokeDasharray:113.1,strokeDashoffset:113.1*(1-value/100),transform:'rotate(-90 22 22)'})),h('div',{style:{position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',fontSize:11,fontVariantNumeric:'tabular-nums',color:warning?'var(--warning)':undefined}},percent==null?icon(status==='running'?'progress_activity':status==='error'?'error':status==='complete'?'check':'auto_awesome',19,{className:status==='running'?'animate-spin':''}):`${percent}%`));}
    const readOvOpen=(id,fallback=true)=>{try{const v=globalThis.localStorage?.getItem?.(`agy-powertools:ov-open:${id}`);return v==null?fallback:v!=='0';}catch{return fallback;}};
    const writeOvOpen=(id,open)=>{try{globalThis.localStorage?.setItem?.(`agy-powertools:ov-open:${id}`,open?'1':'0');}catch{}};
    const renderOverviewSection=({testId,toggleTestId,title,badge,badgeTone,open,onToggle,extraProps={},bodyClass='pt-ov-body',children})=>h('section',{'data-testid':testId,className:'pt-ov-sec',...extraProps},
      h('button',{type:'button',className:'pt-ov-toggle','aria-expanded':open,'data-testid':toggleTestId,onClick:onToggle},
        h('span',{className:'pt-ov-title'},title),
        badge!=null&&badge!==''&&h('span',{className:'pt-ov-badge','data-tone':badgeTone||undefined},badge),
        icon('chevron_right',16,{className:'pt-ov-chev','aria-hidden':true})),
      open&&h('div',{className:bodyClass},...children));
    function Progress(){
      useData();
      const rawData=env.currentState?env.currentState():env.state();
      const {state:data,degraded:stateDegraded}=resolveHealthyState(rawData);
      const opts=env.options?.()||{};
      const [nowMs,setNowMs]=R.useState?R.useState(()=>Date.now()):[Date.now(),()=>{}];
      const [open,setOpen]=R.useState?R.useState(()=>readOvOpen('progress',true)):[true,()=>{}];
      const p=data?.progress||{};
      const tasks=p.stale?[]:p.tasks||[];
      const done=tasks.filter(task=>task.status==='complete').length;
      const status=p.status||(tasks.length&&done===tasks.length?'complete':'idle');
      const isLive=status==='running'||status==='canceling';
      if(R.useEffect){
        R.useEffect(()=>{if(!isLive)return;const timer=setInterval(()=>setNowMs(Date.now()),1000);return()=>clearInterval(timer);},[isLive]);
      }
      if(!data||!opts.progress)return null;
      const en=opts.language==='en';
      const percent=tasks.length?Math.round(done/tasks.length*100):null;
      const liveElapsedMs=isLive&&Number.isFinite(p.startedAtMs)?Math.max(p.elapsedMs||0,nowMs-p.startedAtMs):p.elapsedMs;
      const elapsedText=formatClock(liveElapsedMs);
      const livePhaseMs=isLive&&Number.isFinite(p.phaseStartedAtMs)?Math.max(0,nowMs-p.phaseStartedAtMs):(isLive&&Number.isFinite(p.phaseElapsedMs)&&Number.isFinite(p._atMs)?Math.max(p.phaseElapsedMs,p.phaseElapsedMs+(nowMs-p._atMs)):p.phaseElapsedMs);
      const waitSec=Number.isFinite(livePhaseMs)?Math.floor(livePhaseMs/1000):0;
      const retryReason=p.retrySummary?(en?p.retrySummary.en:p.retrySummary.zh):'';
      const hasCachedProgress=Boolean(tasks.length||p.toolCount||status!=='idle');
      const stateLabel=status==='stopped'?text('已停止','Stopped'):status==='canceling'?text('正在停止','Stopping'):t(status==='running'?'进行中':status==='error'?'错误':status==='complete'?'已完成':'等待任务');
      const phaseText=status==='running'&&p.phase?(
        p.phase==='subagent'?(p.activeSubagentCount>1?text(`子智能体运行中（${p.activeSubagentCount} 个）`,`Subagents running (${p.activeSubagentCount})`):text(`子智能体运行中${p.phaseDetail?`：${p.phaseDetail}`:''}`,`Subagent running${p.phaseDetail?`: ${p.phaseDetail}`:''}`))
          :p.phase==='background'?text('等待后台任务完成','Waiting for background tasks')
          :p.phase==='waiting'?text(`等待操作确认${p.phaseDetail?`：${p.phaseDetail}`:''}`,`Waiting for approval${p.phaseDetail?`: ${p.phaseDetail}`:''}`)
          :p.phase==='retrying'?text(`正在重试${p.retryCount>0?`（第 ${p.retryCount} 次）`:''}`,`Retrying${p.retryCount>0?` (#${p.retryCount})`:''}`)
          :p.phase==='tool'?text(`正在执行：${p.phaseDetail||'工具'}`,`Running: ${p.phaseDetail||'tool'}`)
          :p.phase==='streaming'?text('正在生成回复','Generating response')
          :p.phaseDetail==='thinking'?text(`正在思考${waitSec>=3?` (${waitSec}s)`:''}`,`Thinking${waitSec>=3?` (${waitSec}s)`:''}`)
          :p.phaseDetail==='waiting-model'?text(`等待模型响应${waitSec>=3?` (${waitSec}s)`:''}`,`Waiting for model${waitSec>=3?` (${waitSec}s)`:''}`)
          :text(`思考与响应中${waitSec>=3?` (${waitSec}s)`:''}`,`Thinking${waitSec>=3?` (${waitSec}s)`:''}`)
      ):'';
      const isWarning=status==='running'&&(p.phase==='waiting'||p.phase==='retrying');
      const current=(!p.stale&&(p.current||p.title))||tasks.find(task=>task.status==='running')?.title||tasks.find(task=>task.status!=='complete')?.title;
      const headline=phaseText||current||(stateDegraded&&!hasCachedProgress?text('暂无法读取会话进度','Progress unavailable'):stateLabel);
      const subText=status==='running'&&p.phase==='retrying'&&retryReason?retryReason:'';
      const shortLive=p.phase==='waiting'?text('等待确认','Approval'):p.phase==='retrying'?text('重试中','Retrying'):p.phase==='subagent'?text('子智能体','Subagent'):p.phase==='background'?text('后台任务','Background'):stateLabel;
      const badgeTone=isWarning?'warning':isLive?'active':status==='error'?'critical':stateDegraded?'warning':undefined;
      const badge=open
        ?(tasks.length>0?`${done}/${tasks.length}`:p.toolCount>0?String(p.toolCount):(stateDegraded?text('读取受限','Degraded'):''))
        :(tasks.length>0?`${done}/${tasks.length}`:(stateDegraded&&!hasCachedProgress?text('读取受限','Degraded'):(elapsedText?`${shortLive} ${elapsedText}`:shortLive)));
      return renderOverviewSection({
        testId:'agy-progress-panel',
        toggleTestId:'agy-progress-toggle',
        title:t('任务进度'),
        badge,
        badgeTone,
        open,
        onToggle:()=>{setOpen(prev=>{const next=!prev;writeOvOpen('progress',next);return next;});},
        extraProps:{'data-conversation-id':data.conversationId,'data-degraded':stateDegraded?'true':undefined},
        children:[
          stateDegraded&&h('div',{className:'pt-muted',role:'status','data-testid':'agy-progress-degraded',style:{fontSize:11,color:'var(--warning)'}},hasCachedProgress?text('会话文件读取暂时受限，当前展示上次缓存进度','Session read degraded; showing cached progress'):text('会话文件暂时不可读，暂不将进度显示为 0','Session read degraded; stats temporarily unavailable')),
          h('div',{className:'pt-progress-header'},
            h(ProgressRing,{percent,status,warning:isWarning}),
            h('div',{className:'pt-progress-heading'},
              h('div',{className:'pt-progress-title','data-phase':phaseText?p.phase:undefined,'data-testid':phaseText?'agy-progress-phase':undefined,title:p.retryError||headline},headline),
              subText&&h('div',{className:'pt-progress-sub',title:p.retryError||subText},subText))),
          tasks.length>0&&h('div',{className:'pt-task-list'},...tasks.map((task,index)=>h('div',{key:index,className:'pt-task','data-status':task.status},icon({complete:'check_circle',running:'progress_activity',failed:'error',skipped:'remove_circle'}[task.status]||'schedule',14,{className:task.status==='running'?'animate-spin':''}),h('span',{className:'pt-task-label',title:task.title},task.title)))),
          p.recentActivity?.length>0&&h('div',{'data-testid':'agy-progress-activity',className:'pt-trail'},...p.recentActivity.map(call=>{
            const dur=call.status==='running'?text('执行中','Running'):(formatStepDur(call.durationMs)||'');
            return h('div',{key:call.id,className:'pt-trail-node','data-status':call.status,title:call.detail||call.label},
              h('span',{className:'pt-trail-dot-wrap','aria-hidden':true},h('span',{className:'pt-trail-dot'})),
              h('span',{className:'pt-trail-label'},call.label),
              dur&&h('span',{className:'pt-trail-dur'},dur));
          })),
          (p.toolCount>0||elapsedText)&&h('div',{className:'pt-row pt-muted'},
            p.toolCount>0&&h('span',null,`${t('工具调用')} ${p.toolCount}`),
            elapsedText&&h('span',{'data-testid':'agy-progress-elapsed',className:'tabular-nums',style:{marginLeft:'auto'}},text('用时 ','Elapsed ')+elapsedText))
        ]
      });
    }
    function OverviewQuota(){
      useData();
      const opts=env.options?.()||{};
      const groups=env.account?.()?.groups||[];
      const [open,setOpen]=R.useState?R.useState(()=>readOvOpen('quota',true)):[true,()=>{}];
      if(!opts.overviewQuota||!groups.length)return null;
      const lang=opts.language||'zh-CN',now=Date.now(),H=helpers();
      const readFrac=b=>{const raw=b?.remaining?.case==='remainingFraction'?b.remaining.value:b?.remainingFraction;return typeof raw==='number'&&Number.isFinite(raw)?Math.max(0,Math.min(1,raw)):null;};
      const readReset=b=>D?.timestampToMs?D.timestampToMs(b?.resetTime??b?.resetTimeMs):(b?.resetTime?.seconds!=null?Number(b.resetTime.seconds)*1000:null);
      const shortLabel=g=>{const m=H?.quotaGroupMeta?.(g);if(m?.compactName)return m.compactName;const name=g?.displayName||'';return /argon/i.test(name)?'Argon':/claude|gpt/i.test(name)?'Claude/GPT':/gemini/i.test(name)?'Gemini':name||'-';};
      const fmtReset=ms=>ms?(H?.formatResetCountdown?H.formatResetCountdown(ms,now,lang):new Date(ms).toLocaleString(lang,{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})):'';
      let minBucket=null;
      const rows=groups.map((group,idx)=>{
        const buckets=(group.buckets||[]).map(b=>{
          const frac=readFrac(b),resetMs=readReset(b),win=b?.window==='weekly'||/weekly/i.test(b?.bucketId||'')?'weekly':'5h';
          const pct=frac==null?null:Math.round(frac*100);
          const tone=pct==null?'ok':pct<10?'critical':pct<25?'warning':'ok';
          const item={win,pct,tone,resetMs,id:b?.bucketId||`${idx}-${win}`};
          if(pct!=null&&(!minBucket||pct<minBucket.pct))minBucket=item;
          return item;
        }).filter(b=>b.pct!=null);
        const ordered=[...buckets.filter(b=>b.win==='5h'),...buckets.filter(b=>b.win==='weekly')];
        return ordered.length?{group,idx,ordered}:null;
      }).filter(Boolean);
      if(!rows.length)return null;
      const badge=open?String(rows.length):(minBucket?`${minBucket.pct}%`:String(rows.length));
      const badgeTone=!open&&minBucket&&minBucket.tone!=='ok'?minBucket.tone:undefined;
      return renderOverviewSection({
        testId:'agy-overview-quota',
        toggleTestId:'agy-overview-quota-toggle',
        title:text('当前额度','Quota'),
        badge,
        badgeTone,
        open,
        onToggle:()=>{setOpen(prev=>{const next=!prev;writeOvOpen('quota',next);return next;});},
        bodyClass:'pt-ov-quota-body',
        children:rows.map(({group,idx,ordered})=>h('button',{
          key:group.displayName||idx,type:'button',className:'pt-ov-quota-row',
          'data-testid':`agy-overview-quota-row-${idx}`,
          onClick:()=>{env.openManagementTab?.('quota');}
        },
          h('span',{className:'pt-label',style:{fontWeight:500}},shortLabel(group)),
          h('span',{className:'pt-ov-quota-pills'},...ordered.map(b=>{
            const winLbl=b.win==='weekly'?text('周','7d'):'5h';
            const resetTip=fmtReset(b.resetMs);
            return h('span',{key:b.id,className:'pt-ov-qpill','data-tone':b.tone,title:resetTip?`${winLbl} ${b.pct}% (${resetTip})`:`${winLbl} ${b.pct}%`},
              h('span',{className:'pt-muted',style:{fontSize:10.5}},winLbl),
              h('span',null,`${b.pct}%`),
              h('span',{className:'pt-ov-qpill-bar',style:{width:`${b.pct}%`}}));
          }))))
      });
    }
    function Outline(){useData();const {state:data}=resolveHealthyState(env.currentState?env.currentState():env.state());if(!data||!env.options().keepTurnOutline)return null;return h('nav',{'aria-label':text('会话目录','Conversation outline'),'data-testid':'agy-turn-outline',className:'pt-outline'},...data.turns.map(turn=>h('button',{key:turn.turnNumber,type:'button',title:`${turn.turnNumber}. ${turn.promptTitle}`,'aria-label':`${turn.turnNumber}. ${turn.promptTitle}`,onClick:()=>env.navigateTurn(turn)},h('span',{style:{width:6,height:6,borderRadius:'50%',background:'currentColor'}}))));}
    function Metric({label,value,detail,values,iconName}){return h('div',{className:'pt-card pt-metric'},h('div',{className:'pt-row pt-muted'},h('span',null,t(label)),icon(iconName,18)),h('div',{className:'pt-value'},value),detail&&h('div',{className:'pt-muted'},detail),h(Spark,{values}));}
    function Heatmap({requests,range}){
      const [metric,setMetric]=R.useState('tokens');
      const [hoverIdx,setHoverIdx]=R.useState(-1);
      const totalCells=371;
      const fmtVal=v=>metric==='cost'?money(v):n(v);
      const cellStyle=(v,max)=>v?{background:'var(--primary)',opacity:.2+.8*Math.ceil(v/max*4)/4}:undefined;
      const pick=b=>metric==='tokens'?b.tokens:metric==='cost'?b.cost:b.requests;
      const rangeEnd=Number.isFinite(range?.end)?range.end:Date.now();
      const rangeStart=Number.isFinite(range?.start)&&range.start<rangeEnd?range.start:rangeEnd-864e5;
      const spanMs=Math.max(60000,rangeEnd-rangeStart);
      const spanDays=spanMs/864e5;
      const pad2=v=>String(v).padStart(2,'0');
      const fmtDate=d=>`${pad2(d.getMonth()+1)}/${pad2(d.getDate())}`;
      const fmtTime=d=>`${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      const dayKey=d=>`${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;

      const opts=env.options?.()||{};
      const useMemoSafe=R.useMemo||(fn=>fn());
      const {cells,ticks,buckets}=useMemoSafe(()=>{
        // One pass fills all three metrics per cell so the hover readout can show them together.
        const bucket=label=>({label,tokens:0,requests:0,cost:0});
        const add=(b,r)=>{b.tokens+=(r.inputTokens||0)+(r.cacheReadTokens||0)+(r.outputTokens||0);b.requests+=1;b.cost+=r.costUsd||0;};
        const buckets=[];let ticks=[];
        if(spanDays>=365){
          const days=new Map();
          for(const r of requests){
            if(!Number.isFinite(r.timestampMs))continue;
            const k=dayKey(new Date(r.timestampMs));
            if(!days.has(k))days.set(k,bucket(k));
            add(days.get(k),r);
          }
          const start=new Date(rangeEnd);start.setHours(12,0,0,0);start.setDate(start.getDate()-364-start.getDay());
          for(let i=0;i<totalCells;i++){
            const d=new Date(start);d.setDate(start.getDate()+i);
            const key=dayKey(d);
            buckets.push(days.get(key)||bucket(key));
          }
          ticks=[0,91,182,273,370].map(i=>{const d=new Date(start);d.setDate(start.getDate()+i);return fmtDate(d);});
        }else{
          const stepMs=spanMs/totalCells;
          const showTime=spanDays<=2;
          for(let i=0;i<totalCells;i++){
            const s=new Date(rangeStart+i*stepMs),e=new Date(rangeStart+(i+1)*stepMs);
            buckets.push(bucket(stepMs>=864e5?dayKey(s):showTime?`${fmtDate(s)} ${fmtTime(s)} - ${fmtTime(e)}`:`${fmtDate(s)} ${fmtTime(s)} - ${fmtDate(e)} ${fmtTime(e)}`));
          }
          for(const r of requests){
            if(!Number.isFinite(r.timestampMs))continue;
            add(buckets[Math.min(totalCells-1,Math.max(0,Math.floor((r.timestampMs-rangeStart)/stepMs)))],r);
          }
          ticks=[0,92,185,278,370].map(i=>{
            const d=new Date(rangeStart+i*stepMs);
            return showTime?fmtTime(d):fmtDate(d);
          });
        }
        const max=Math.max(1e-9,...buckets.map(pick));
        // No native title: it waits ~1s per 7px cell and resets on every move; the readout below is instant.
        const cells=buckets.map((b,i)=>{
          const tip=`${b.label}: ${fmtVal(pick(b))}`;
          return h('span',{key:i,className:'pt-heat-cell','data-i':i,'aria-label':tip,role:'img',style:cellStyle(pick(b),max)});
        });
        return {cells,ticks,buckets};
      },[requests,rangeStart,rangeEnd,metric,opts.currency,opts.tokenUnit,opts.language]);
      const hb=buckets[hoverIdx];
      return card('用量热力图',h('div',{className:'pt-heat'},
        h('div',{className:'pt-heat-grid','data-testid':'agy-usage-heatmap',
          onMouseOver:ev=>{const i=Number(ev.target?.dataset?.i);if(Number.isInteger(i))setHoverIdx(i);},
          onMouseLeave:()=>setHoverIdx(-1)},...cells),
        h('div',{className:'pt-heat-axis'},...ticks.map((lbl,i)=>h('span',{key:i},lbl))),
        h('div',{className:'pt-heat-readout','data-testid':'agy-heatmap-readout',style:hb?{color:'var(--foreground)'}:undefined},
          hb?`${hb.label} · ${n(hb.tokens)} Token · ${n(hb.requests)} ${text('次请求','requests')} · ${money(hb.cost)}`
            :text('鼠标移到格子上，查看该时段的 Token、请求数与费用','Hover a cell to see its tokens, requests and cost'))),
        h(Tabs,{value:metric,onChange:setMetric,items:[['tokens','Token'],['requests',text('请求','Requests')],['cost','费用']]}));
    }
    function Health({summary,range,isPendingEmpty=false,isUnavailableEmpty=false}){
      const entries=summary.models.filter(m=>m.requests).slice(0,8);
      const useMemoSafe=R.useMemo||(fn=>fn());
      const bucketMap=useMemoSafe(()=>{
        const map=new Map();
        for(const model of entries)map.set(model.id,Array.from({length:32},()=>({good:0,errors:0,total:0})));
        const span=Math.max(1,range.end-range.start);
        for(const r of summary.requests){
          const mid=D.modelIdentity(r.model).id;
          const buckets=map.get(mid);
          if(!buckets)continue;
          const index=Math.min(31,Math.max(0,Math.floor((r.timestampMs-range.start)/span*32)));
          buckets[index].total++;
          if(r.status==='success')buckets[index].good++;
          if(r.status==='error')buckets[index].errors++;
        }
        return map;
      },[summary,range.start,range.end]);
      return card(text('模型健康时间线','Model health timeline'),h('div',{className:'pt-health'},...entries.map(model=>{
        const buckets=bucketMap.get(model.id)||[];
        return h('div',{key:model.id,className:'pt-health-row'},h('span',{className:'pt-label',title:model.id},model.id),h('div',{className:'pt-health-rail'},...buckets.map((bucket,index)=>h('span',{key:index,className:'pt-health-cell',title:bucket.total?`${bucket.good}/${bucket.total} ${t('成功')}`:text('无请求','No requests'),style:bucket.total?{background:bucket.errors?'var(--error)':bucket.good?'var(--success)':'var(--secondary)',opacity:bucket.errors?1:.75}:undefined}))),h('span',null,model.success+model.errors?`${Math.round(model.success/(model.success+model.errors)*100)}%`:'-'));
      }),!entries.length&&h('div',{className:'pt-distribution-empty pt-muted'},isPendingEmpty?text('正在加载用量数据…','Loading usage telemetry…'):isUnavailableEmpty?text('统计数据暂不可用','Telemetry unavailable'):text('此时间范围内暂无请求','No requests in this time range'))),h('span',{className:'pt-muted'},summary.success+summary.errors?`${Math.round(summary.success/(summary.success+summary.errors)*100)}% ${t('成功')}`:'-'));
    }
    function DistributionRing({metric,total,entries,placeholder=''}){
      const cost=metric==='cost',label=cost?text('费用 (USD)','Cost (USD)'):'Token',circumference=2*Math.PI*76;let offset=0;
      return h('figure',{className:'pt-distribution-chart'},h('div',{className:'pt-donut'},
        h('svg',{viewBox:'0 0 200 200',role:'img','aria-label':cost?text('各模型已记录费用占比','Recorded cost share by model'):text('各模型 Token 占比','Token share by model'),'data-testid':cost?'agy-cost-donut':'agy-usage-donut'},
          h('circle',{cx:100,cy:100,r:76,fill:'none',stroke:'var(--secondary)',strokeWidth:22}),
          ...entries.map((model,index)=>{const value=cost?model.cost:model.tokens;if(!(value>0&&total>0))return null;const share=value/total,length=share*circumference,name=model.id==='__other__'?text('其他','Other'):model.id;
            const part=h('circle',{key:model.id,className:`pt-donut-segment pt-chart-${index}`,cx:100,cy:100,r:76,fill:'none',stroke:'var(--pt-chart)',strokeWidth:22,strokeDasharray:`${length} ${Math.max(0,circumference-length)}`,strokeDashoffset:-offset,transform:'rotate(-90 100 100)','data-model':model.id,'data-share':share},h('title',null,`${name}: ${cost?money(value):n(value)} (${(share*100).toFixed(1)}%)`));offset+=length;return part;})),
        h('div',{className:'pt-donut-total'},h('strong',{'data-testid':`agy-distribution-${metric}-total`,title:placeholder||total==null?undefined:String(total)},placeholder||(cost?money(total):n(total))),h('span',{className:'pt-muted'},label))));
    }
    function Distribution({summary,isPendingEmpty=false,isUnavailableEmpty=false}) {
      const entries=D.distributionModels(summary.models),empty=!summary.requests.length,unpriced=!empty&&summary.cost==null;
      const ringPlaceholder=isPendingEmpty?'…':isUnavailableEmpty?'-':'';
      return card(text('用量分布','Usage distribution'),h('div',{className:'pt-distribution','data-testid':'agy-usage-distribution'},
        h('div',{className:'pt-distribution-charts'},h(DistributionRing,{metric:'tokens',total:summary.tokens,entries,placeholder:ringPlaceholder}),h(DistributionRing,{metric:'cost',total:summary.cost,entries,placeholder:ringPlaceholder})),
        empty?h('div',{className:'pt-distribution-empty pt-muted','data-testid':'agy-distribution-empty'},isPendingEmpty?text('正在加载用量数据…','Loading usage telemetry…'):isUnavailableEmpty?text('统计数据暂不可用','Telemetry unavailable'):text('此时间范围内暂无请求','No requests in this time range')):
          h(R.Fragment,null,unpriced&&h('div',{className:'pt-distribution-empty pt-muted'},text('暂无价格数据','No pricing data')),
            h('div',{className:'pt-distribution-legend','data-testid':'agy-distribution-legend'},
              h('div',{className:'pt-distribution-legend-row pt-muted'},h('span',null,t('模型')),h('span',null,'Token'),h('span',null,t('费用'))),
              ...entries.map((model,index)=>h('div',{key:model.id,className:`pt-distribution-legend-row pt-chart-${index}`},
                h('span',{className:'pt-distribution-model'},h('span',{className:'pt-donut-dot','aria-hidden':true}),h('span',{className:'pt-label',title:model.id==='__other__'?text('其他','Other'):model.id},model.id==='__other__'?text('其他','Other'):model.id)),
                h('span',{className:'tabular-nums',title:String(model.tokens)},n(model.tokens)),h('span',{className:'tabular-nums'},money(model.cost))))))));
    }
    function ProjectSpend({summary,isPendingEmpty=false,isUnavailableEmpty=false}){
      const dir=env.adapter?.conversationDirectory?.()||{byId:{},parentById:{}};
      const rootOf=id=>{let cur=id;for(let i=0;i<8&&dir.parentById?.[cur];i++)cur=dir.parentById[cur];return cur;};
      const other=text('其他（侧栏里没有的会话）','Other (not in sidebar)'),rows=new Map();
      for(const r of summary.requests){
        const rec=dir.byId?.[rootOf(r.conversationId)];
        const name=rec?(rec.projectName||text('未关联项目','No project')):other;
        const tokens=(r.inputTokens||0)+(r.cacheReadTokens||0)+(r.outputTokens||0);
        const row=rows.get(name)||{name,requests:0,tokens:0,cost:0};
        row.requests++;row.tokens+=tokens;
        if(tokens>0&&typeof r.costUsd==='number'&&Number.isFinite(r.costUsd))row.cost+=r.costUsd;
        rows.set(name,row);
      }
      const list=[...rows.values()].sort((a,b)=>b.cost-a.cost||b.tokens-a.tokens),total=list.reduce((sum,r)=>sum+r.cost,0),max=Math.max(0,...list.map(r=>r.cost));
      // Four columns so the table fits the narrow side panel; the share bar sits under the project name.
      return card(text('按项目花费','Spend by project'),list.length?h('div',{className:'pt-table-wrap'},h('table',{className:'pt-table','data-testid':'agy-project-spend'},
        h('thead',null,h('tr',null,...[text('项目','Project'),'请求次数','Token','费用'].map((label,idx)=>h('th',{key:idx,className:idx===0?'':'numeric'},t(label))))),
        h('tbody',null,...list.map(row=>h('tr',{key:row.name},
          h('td',null,h('span',{className:'pt-label',title:row.name},row.name),
            h('div',{'aria-hidden':true,style:{marginTop:4,height:4,borderRadius:2,background:'var(--secondary)',overflow:'hidden',maxWidth:140}},h('div',{style:{width:`${max>0?row.cost/max*100:0}%`,height:'100%',background:'var(--primary)'}}))),
          h('td',{className:'numeric'},n(row.requests)),
          h('td',{className:'numeric'},n(row.tokens)),
          h('td',{className:'numeric'},money(row.cost),h('div',{className:'pt-muted',style:{fontSize:11}},total>0?`${Math.round(row.cost/total*100)}%`:'-')))))))
        :h('div',{className:'p-6 text-center pt-muted'},isPendingEmpty?text('正在加载用量数据…','Loading usage telemetry…'):isUnavailableEmpty?text('统计数据暂不可用','Telemetry unavailable'):text('此时间范围内暂无请求','No requests in this time range')));
    }
    function Status({value}){return h('span',{className:'pt-status','data-state':value},h('span',{className:'pt-status-dot','aria-hidden':true}),t(value==='success'?'成功':value==='error'?'错误':'已记录'));}
    const cacheTone=(pct,anomaly)=>anomaly?'drop':pct==null?'neutral':pct>=75?'high':pct>0&&pct<40?'low':'neutral';
    const overviewRangeItems=(includeCustom=true)=>[['weeklyQuota',text('本轮周限额内用量','Current weekly quota')],['today',text('今天','Today')],['24h',text('最近 24 小时','Last 24 hours')],['yesterday',text('昨天','Yesterday')],['week',text('本周','This week')],['month',text('本月','This month')],['30d',text('最近 30 天','Last 30 days')],['all',text('全部时间','All time')],...(includeCustom?[['custom',text('自定义','Custom')]]:[])];
    const accountMetaMap=()=>{const map=new Map();for(const acct of env.accounts?.()?.accounts||[]){const key=String(acct?.email||'').trim().toLowerCase();if(key)map.set(key,acct);}return map;};
    const formatAccountLabel=(email,metaMap,compact=false)=>{const key=String(email||'').trim().toLowerCase();if(!key)return text('未归属','Unattributed');const acct=metaMap?.get(key);if(acct?.alias)return compact?acct.alias:`${acct.alias} (${acct.email||key})`;if(compact)return key.split('@')[0]||key;return acct?.email||key;};
    const collectAccountEmails=(dashboard,rows,activeEmail,rowsAreEmails=false)=>{const seen=new Set(),list=[];const add=value=>{const key=String(value||'').trim().toLowerCase();if(key&&!seen.has(key)){seen.add(key);list.push(key);}};add(activeEmail);for(const e of dashboard?.accountEmails||[])add(e);for(const r of rows||[])add(rowsAreEmails?r:r?.accountEmail);for(const acct of env.accounts?.()?.accounts||[])add(acct?.email);return list;};
    const collectMergedErrors=(effectiveDash,data)=>{
      const normErrMsg=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
      const dashErrs=(effectiveDash?.errors||[]).filter(e=>e?.error&&String(e.error).trim());
      const fallbackEmail=effectiveDash?.activeAccountEmail||env.capabilities?.()?.email||'';
      const stateErrs=(data?.errors||[]).filter(e=>e?.message&&String(e.message).trim()).map(e=>({...e,error:e.message,status:'error',model:data.modelName,conversationId:data.conversationId,accountEmail:fallbackEmail}));
      const matchedDash=new Set(),merged=[...dashErrs];
      for(const se of stateErrs){
        const seMsg=normErrMsg(se.error),seTs=Number(se.timestampMs)||0;
        const dupIdx=dashErrs.findIndex((de,idx)=>{
          if(matchedDash.has(idx))return false;
          if(!se.conversationId||se.conversationId!==de.conversationId)return false;
          if(se.id&&se.id===de.id)return true;
          const deTs=Number(de.timestampMs)||0;
          return seTs&&deTs&&Math.abs(seTs-deTs)<=15000&&normErrMsg(de.error)===seMsg;
        });
        if(dupIdx>=0)matchedDash.add(dupIdx);
        else merged.push(se);
      }
      return merged.sort((a,b)=>(b.timestampMs||0)-(a.timestampMs||0));
    };
    const makeActiveAccountMatcher=(allItems,activeEmail,knownEmails)=>{
      const hasAnyAttributed=Array.isArray(allItems)&&allItems.some(r=>Boolean(String(r?.accountEmail||'').trim()));
      return item=>{
        if(!activeEmail||!hasAnyAttributed)return true;
        const itemEmail=String(item?.accountEmail||'').trim().toLowerCase();
        if(!itemEmail)return knownEmails.length<=1;
        return itemEmail===activeEmail;
      };
    };
    const formatGapDuration=ms=>{
      const sec=Math.max(0,Math.round((Number(ms)||0)/1000));
      if(sec<60)return text(`${sec} 秒`,`${sec}s`);
      if(sec<3600){
        const m=Math.floor(sec/60),s=sec%60;
        return s?text(`${m} 分 ${s} 秒`,`${m}m ${s}s`):text(`${m} 分钟`,`${m}m`);
      }
      const hVal=(sec/3600).toFixed(1);
      return text(`${hVal} 小时`,`${hVal}h`);
    };
    const isBucketWeekly=b=>Boolean(b&&(b.window==='weekly'||/weekly/i.test(b.bucketId||'')));
    const formatEstimateMix=est=>{
      const list=Array.isArray(est?.modelMix)&&est.modelMix.length?est.modelMix:(Array.isArray(est?.priorModelMix)?est.priorModelMix:[]);
      return list.filter(m=>m&&m.model&&Number.isFinite(m.pct)).map(m=>`${m.model} ${m.pct}%`).join(' / ');
    };
    const formatModelCaps=est=>{
      const list=Array.isArray(est?.modelCaps)?est.modelCaps:[];
      return list.filter(m=>m&&m.model&&Number.isFinite(m.estimateUsd)&&m.estimateUsd>0).map(m=>`${m.model} ≈ ${money(m.estimateUsd)}`).join(' / ');
    };
    const resolvePoolShortName=(group,bucketId='')=>{
      const gName=String(group?.displayName||'').trim(),bId=String(bucketId||'').trim(),combined=`${gName} ${bId}`;
      if(/carbon/i.test(bId)||(/carbon/i.test(gName)&&!/^gemini models$/i.test(gName)))return 'Carbon';
      if(/argon/i.test(bId)||(/argon/i.test(gName)&&!/^gemini models$/i.test(gName)))return 'Argon';
      if(/claude|anthropic|opus|sonnet|haiku|fable|gpt|openai|\bo[134]\b|\b3p\b/i.test(combined))return 'Claude/GPT';
      if(/gemini/i.test(combined))return 'Gemini';
      return gName||'-';
    };
    function summarizeWeeklyUsdEstimates(groups,estimatesList){
      const estArr=Array.isArray(estimatesList)?estimatesList:[];
      const byGroupIdx=new Map();
      let calibratedCount=0,priorCount=0,totalWeeklyPools=0;
      const calibratedPools=[],tipLines=[];
      (Array.isArray(groups)?groups:[]).forEach((group,idx)=>{
        const buckets=Array.isArray(group?.buckets)?group.buckets:[];
        const wb=buckets.find(isBucketWeekly);
        if(!wb)return;
        totalWeeklyPools++;
        const rawFrac=wb.remaining?.case==='remainingFraction'?wb.remaining.value:wb.remainingFraction;
        const fraction=typeof rawFrac==='number'&&Number.isFinite(rawFrac)?Math.max(0,Math.min(1,rawFrac)):null;
        const est=estArr.find(e=>e&&e.bucketId===wb.bucketId)||null;
        const liveFull=typeof est?.estimateUsd==='number'&&Number.isFinite(est.estimateUsd)?est.estimateUsd:null;
        const priorFull=liveFull==null&&typeof est?.priorEstimateUsd==='number'&&Number.isFinite(est.priorEstimateUsd)?est.priorEstimateUsd:null;
        const fullUsd=liveFull??priorFull;
        const isPrior=liveFull==null&&priorFull!=null;
        const remUsd=fullUsd!=null
          ?(liveFull!=null&&typeof est?.remainingUsd==='number'&&Number.isFinite(est.remainingUsd)
              ?est.remainingUsd
              :(isPrior&&typeof est?.priorRemainingUsd==='number'&&Number.isFinite(est.priorRemainingUsd)?est.priorRemainingUsd:(fraction!=null?fullUsd*fraction:null)))
          :null;
        const sampleCostUsd=typeof est?.observedCostUsd==='number'&&Number.isFinite(est.observedCostUsd)?est.observedCostUsd:null;
        const totalSpentUsd=typeof est?.totalObservedCostUsd==='number'&&Number.isFinite(est.totalObservedCostUsd)?est.totalObservedCostUsd:sampleCostUsd;
        const effDelta=typeof est?.effectiveDelta==='number'&&Number.isFinite(est.effectiveDelta)?est.effectiveDelta:(fraction!=null?1-fraction:null);
        const reservedFrac=typeof est?.reservedFraction==='number'&&est.reservedFraction>=0.001?est.reservedFraction:0;
        const safetyUsd=typeof est?.safetyCostUsd==='number'&&est.safetyCostUsd>=0.01?est.safetyCostUsd:0;
        const hadGap=Boolean(est?.hadGap);
        const reqs=Number(est?.observedRequests)||0;
        const shortName=resolvePoolShortName(group,wb.bucketId);
        const mixText=formatEstimateMix(est);
        const capsText=formatModelCaps(est);
        const info={bucket:wb,fraction,fullUsd,remUsd,sampleCostUsd,spentUsd:totalSpentUsd,effDelta,reservedFrac,safetyUsd,hadGap,isPrior,reqs,shortName,mixText,capsText};
        byGroupIdx.set(idx,info);
        if(fullUsd!=null&&remUsd!=null){
          calibratedCount++;
          if(isPrior)priorCount++;
          calibratedPools.push(info);
          const extraNotes=[
            reservedFrac>0?text(`已剔除约 ${(reservedFrac*100).toFixed(1)}% 临时预占`,`excl. ~${(reservedFrac*100).toFixed(1)}% lease`):'',
            safetyUsd>0?text(`含后台安检 ${money(safetyUsd)}`,`incl. ${money(safetyUsd)} safety scan`):''
          ].filter(Boolean).join('，');
          const srcNote=isPrior
            ?text(`（上轮参考${mixText?`：${mixText}`:''}）`,` (prior cycle ref${mixText?`: ${mixText}`:''})`)
            :sampleCostUsd>0
              ?text(`（${hadGap?'干净增量':'本轮已结算'} ${money(sampleCostUsd)}${mixText?`，${mixText}`:''}${extraNotes?`；${extraNotes}`:''}）`,` (${hadGap?'clean delta':'settled'} ${money(sampleCostUsd)}${mixText?`, ${mixText}`:''}${extraNotes?`; ${extraNotes}`:''})`)
              :'';
          tipLines.push(`${group?.displayName||shortName}: ${text(`剩余约 ${money(remUsd)} / 满额 ${money(fullUsd)}`,`~${money(remUsd)} left / ${money(fullUsd)} cap`)}${srcNote}`);
          if(capsText)tipLines.push(`  ${text(`单模型满额参考：${capsText}`,`Single-model cap ref: ${capsText}`)}`);
        }else{
          tipLines.push(`${group?.displayName||shortName}: ${fraction===1?text('本轮未消耗，满 1% 后自动推算','Untouched this week; estimates after 1% use'):text('消耗满 1%（至少 3 笔）后自动推算','Estimates after 1% use (min 3 requests)')}`);
        }
      });
      if(calibratedCount>0){
        tipLines.push(text('说明：各模型池额度彼此独立不混加；官方对 Carbon 扣额权重高于 Neon/Hydrogen，切换主力模型时满额美金会动态浮动。','Note: Quota pools are independent and never summed across families; Carbon carries a higher quota weight than Neon/Hydrogen, so full USD cap shifts with model mix.'));
      }
      return{
        byGroupIdx,
        calibratedPools,
        calibratedCount,
        priorCount,
        allPrior:calibratedCount>0&&priorCount===calibratedCount,
        totalWeeklyPools,
        allCalibrated:totalWeeklyPools>0&&calibratedCount===totalWeeklyPools,
        tipText:tipLines.join('\n')
      };
    }
    function OverviewQuotaBanner({jumpSeq=0}){
      const opts=env.options?.()||{},lang=opts.language||'zh-CN';
      const groups=env.account?.()?.groups||[];
      const estimatesList=env.estimates?.()||[];
      const cap=env.capabilities?.()||{};
      const [refreshing,setRefreshing]=R.useState(()=>false);
      const rootRef=R.useRef?R.useRef(null):{current:null};
      R.useEffect(()=>{
        if(!jumpSeq)return;
        rootRef.current?.scrollIntoView?.({behavior:'smooth',block:'start'});
      },[jumpSeq]);
      if(!groups.length&&!cap.plan&&!cap.subscription&&!cap.email)return null;
      const emailText=cap.email||'';
      const nameText=cap.name||'';
      const weeklyUsd=summarizeWeeklyUsdEstimates(groups,estimatesList);
      const doRefresh=async()=>{
        if(refreshing||typeof env.refreshAccountQuotas!=='function')return;
        setRefreshing(true);
        try{await env.refreshAccountQuotas('');}catch{}finally{setRefreshing(false);}
      };
      return h('section',{ref:rootRef,className:'pt-card','data-testid':'agy-overview-quota-hub',style:{scrollMarginTop:16}},
        h('div',{className:'pt-card-head',style:groups.length?{borderBottom:'1px solid var(--border)'}:undefined},
          h('div',{style:{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',minWidth:0}},
            h(PlanBadge),
            nameText&&h('strong',{style:{fontSize:13.5,fontWeight:600}},nameText),
            emailText&&h('span',{className:'pt-muted',style:{fontSize:12}},emailText)),
          h('div',{className:'pt-toolbar'},
            weeklyUsd.calibratedCount>0&&h(Tip,{label:weeklyUsd.tipText},
              h('span',{'data-testid':'agy-overview-weekly-usd-total',style:{display:'inline-flex',alignItems:'center',gap:6,flexWrap:'wrap',cursor:'help'}},
                ...weeklyUsd.calibratedPools.map(p=>h('span',{key:p.shortName,className:'pt-acct-pill tabular-nums',style:{height:28,padding:'0 10px',fontSize:12}},
                  text(`${p.shortName} 周剩 ${money(p.remUsd)} / 满 ${money(p.fullUsd)}${p.isPrior?'（上轮参考）':''}`,`${p.shortName} wk ${money(p.remUsd)} left / ${money(p.fullUsd)}${p.isPrior?' (prior ref)':''}`))))),
            typeof env.refreshAccountQuotas==='function'&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7 rounded-full',disabled:refreshing,tooltip:text('刷新当前账号额度','Refresh current account quota'),'aria-label':text('刷新当前账号额度','Refresh current account quota'),'data-testid':'agy-overview-refresh-quota',onClick:()=>{void doRefresh();}},icon('refresh',15,{className:refreshing?'animate-spin':''})))),
        groups.length>0&&h('div',{className:'pt-quota-hub-grid'},
          ...groups.map((group,gIdx)=>{
            const buckets=group.buckets||[];
            const pw=weeklyUsd.byGroupIdx.get(gIdx)||null;
            const effPct=pw&&pw.effDelta!=null&&pw.effDelta>0?(pw.effDelta*100).toFixed(2).replace(/\.?0+$/,''):null;
            return h('div',{key:group.displayName||gIdx,className:'pt-quota-pool'},
              h('div',{className:'pt-row'},
                h('strong',{style:{fontSize:13,fontWeight:600}},group.displayName),
                pw&&(pw.spentUsd>0
                  ?h('span',{className:'pt-muted tabular-nums',style:{fontSize:11.5}},text(`本轮已用 ${money(pw.spentUsd)}`,`Used ${money(pw.spentUsd)}`))
                  :pw.fraction===1&&h('span',{className:'pt-muted',style:{fontSize:11.5}},text('本轮未消耗','Untouched')))),
              h('div',{className:'pt-quota-pool-cols'},
                ...buckets.map(bucket=>{
                  const isWk=isBucketWeekly(bucket);
                  const rawFrac=bucket.remaining?.case==='remainingFraction'?bucket.remaining.value:bucket.remainingFraction;
                  const fraction=typeof rawFrac==='number'&&Number.isFinite(rawFrac)?rawFrac:null;
                  const reset=D?.timestampToMs?D.timestampToMs(bucket.resetTime??bucket.resetTimeMs):(bucket.resetTime?Number(bucket.resetTime.seconds)*1000:null);
                  const estimate=estimatesList.find(e=>e&&e.bucketId===bucket.bucketId);
                  const full5h=!isWk&&typeof estimate?.estimateUsd==='number'&&Number.isFinite(estimate.estimateUsd)?estimate.estimateUsd:null;
                  const rem5h=full5h!=null?(typeof estimate?.remainingUsd==='number'&&Number.isFinite(estimate.remainingUsd)?estimate.remainingUsd:(fraction!=null?full5h*fraction:null)):null;
                  return h('div',{key:bucket.bucketId,style:{display:'flex',flexDirection:'column',gap:5,minWidth:0}},
                    h('div',{className:'pt-row'},
                      h('span',{className:'pt-muted'},t(isWk?'周限额':'5 小时限额')),
                      h('span',{className:'font-medium tabular-nums'},fraction==null?'-':`${(fraction*100).toFixed(1)}%`)),
                    h('div',{className:'pt-bar'},h('div',{className:'pt-fill',style:{width:`${Math.max(0,Math.min(1,fraction||0))*100}%`,background:fraction!=null&&fraction<.1?'var(--error)':fraction!=null&&fraction<.25?'var(--warning)':undefined}})),
                    h('div',{className:'pt-row pt-muted',style:{fontSize:11.5,gap:6}},
                      reset?h('span',{className:'tabular-nums'},new Date(reset).toLocaleString(lang,{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})):h('span',null,''),
                      full5h!=null&&rem5h!=null&&h(Tip,{label:(()=>{const m5=formatEstimateMix(estimate);return text(`按当前 5 小时窗口消耗推算${m5?`（样本占比：${m5}）`:''}：剩余约 ${money(rem5h)} / 满额 ${money(full5h)}`,`Est. 5h window${m5?` (${m5})`:''}: ~${money(rem5h)} left / ${money(full5h)} cap`);})()},
                        h('span',{className:'tabular-nums',style:{cursor:'help'}},text(`剩 ${money(rem5h)} / ${money(full5h)}`,`${money(rem5h)} / ${money(full5h)}`)))));
                })),
              pw&&h('div',{className:'pt-quota-pool-est','data-testid':'agy-quota-pool-weekly-usd'},
                h('span',null,text('周限额预估美金','Est. weekly USD')),
                pw.fullUsd!=null&&pw.remUsd!=null
                  ?h(Tip,{label:pw.isPrior
                      ?text(`本周有效消耗尚不足 1%，当前沿用同账号同套餐上轮校准满额 ${money(pw.fullUsd)}${pw.mixText?`（上轮样本占比：${pw.mixText}）`:''}${pw.capsText?`；单模型参考：${pw.capsText}`:''}。注：官方对 Carbon 扣额权重高于 Neon/Hydrogen，切换主力模型时满额美金会动态浮动。`,`Under 1% clean usage this week; showing prior-cycle calibrated cap ${money(pw.fullUsd)}${pw.mixText?` (prior mix: ${pw.mixText})`:''}${pw.capsText?`; model ref: ${pw.capsText}`:''}. Note: Carbon carries higher quota weight than Neon/Hydrogen.`)
                      :text(`按本轮${pw.hadGap?'干净增量（已自动剔除跨端或漏记缺口）':'已结算'} ${money(pw.sampleCostUsd||0)}${effPct?` ÷ ${effPct}%`:''}（${pw.reqs} 笔本地有效请求${pw.mixText?`，样本占比：${pw.mixText}`:''}${pw.reservedFrac>0?`，已剔除约 ${(pw.reservedFrac*100).toFixed(1)}% 临时预占`:''}${pw.safetyUsd>0?`，含后台安检 ${money(pw.safetyUsd)}`:''}）推算每周 100% 满额约 ${money(pw.fullUsd)}${pw.capsText?`；单模型满额参考：${pw.capsText}`:''}。注：官方对 Carbon 扣额权重高于 Neon/Hydrogen，切换主力模型时满额美金会动态浮动。`,`Calibrated from ${pw.hadGap?'clean local delta':'settled usage'} ${money(pw.sampleCostUsd||0)} across ${pw.reqs} local requests${pw.mixText?` (${pw.mixText})`:''}${pw.reservedFrac>0?`, excl. ~${(pw.reservedFrac*100).toFixed(1)}% lease`:''}${pw.safetyUsd>0?`, incl. ${money(pw.safetyUsd)} safety scan`:''}: 100% weekly cap ~${money(pw.fullUsd)}${pw.capsText?`; model ref: ${pw.capsText}`:''}. Note: Carbon carries higher quota weight than Neon/Hydrogen.`)},
                      h('span',{style:{cursor:'help'}},
                        h('strong',{style:{color:'var(--primary)',fontWeight:600}},text(`剩余约 ${money(pw.remUsd)}`,`~${money(pw.remUsd)} left`)),
                        ` / ${text(`满额 ${money(pw.fullUsd)}${pw.isPrior?'（上轮参考）':''}`,`${money(pw.fullUsd)} cap${pw.isPrior?' (prior ref)':''}`)}`))
                  :h('span',null,pw.fraction===1?text('本轮未消耗（满 1% 后推算）','Untouched (estimates after 1% use)'):text('消耗满 1% 后自动推算','Estimates after 1% use'))));
          })));
    }
    function ModelsAndPricingSection({activeModels,distEntries,dashboard,isDegradedEmpty,isPendingEmpty=false,isUnavailableEmpty=false,mode,onModeChange}){
      const rates=dashboard?.pricing?.rates||[];
      const findRate=modelId=>{
        const norm=String(modelId||'').toLowerCase();
        const exact=rates.find(r=>String(r.model||'').toLowerCase()===norm)||rates.find(r=>norm.includes(String(r.model||'').toLowerCase()));
        if(!exact)return null;
        return exact.until&&new Date().toISOString().slice(0,10)>=exact.until?exact.next:exact;
      };
      const modeItems=[
        ['merged',text('同屏总览','Combined')],
        ['usage',text('消耗与速度明细','Usage & speed')],
        ['pricing',text('官方百万单价','Official pricing')]
      ];
      return h('div',{className:'pt-stack','data-testid':'agy-overview-models-section'},
        h('div',{className:'pt-row'},
          h(Tabs,{value:mode,onChange:onModeChange,testId:'agy-overview-models-mode',items:modeItems}),
          mode!=='pricing'&&h('span',{className:'pt-muted'},text('同页对照实际消耗与每百万 Token 官方美元单价','Compare usage telemetry and official per-1M USD list prices'))),
        mode==='pricing'
          ?h(Pricing,{dashboard})
          :card(text('模型数据','Model statistics'),activeModels.length?h('div',{className:'pt-table-wrap'},h('table',{className:'pt-table','data-testid':'agy-model-statistics'},
              h('thead',null,h('tr',null,...(mode==='merged'
                ?['模型','请求次数','Token','缓存命中','平均首字','费用',text('官方单价 (输入 / 缓存 / 输出)','List price (In / Cache / Out)')]
                :['模型','请求次数','Token','缓存命中','费用','平均首字','平均速度','峰值速度']
              ).map((label,idx)=>h('th',{key:label,className:idx===0?'':'numeric'},label==='平均首字'?text('平均首字','Avg TTFT'):t(label))))),
              h('tbody',null,...activeModels.map(model=>{
                const colorIdx=distEntries.findIndex(e=>e.id===model.id),chartClass=`pt-chart-${colorIdx>=0?colorIdx:5}`,mTotalIn=(model.inputTokens||0)+(model.cacheReadTokens||0),fmtTtft=model.avgTtftMs==null?'-':model.avgTtftMs<1000?`${Math.round(model.avgTtftMs)}ms`:`${(model.avgTtftMs/1000).toFixed(2)}s`;
                const activeRate=mode==='merged'?findRate(model.id):null;
                return h('tr',{key:model.id},
                  h('td',null,h('span',{className:`pt-distribution-model ${chartClass}`},h('span',{className:'pt-donut-dot','aria-hidden':true}),h('span',{className:'pt-label',title:model.id},model.id))),
                  h('td',{className:'numeric'},n(model.requests)),
                  h('td',{className:'numeric'},n(model.tokens)),
                  h('td',{className:'numeric','data-testid':'agy-model-cache-hit',title:mTotalIn>0?text(`缓存读取 ${n(model.cacheReadTokens)} / 总输入 ${n(mTotalIn)}`,`Cache read ${n(model.cacheReadTokens)} / Total input ${n(mTotalIn)}`):undefined},h('span',{className:'pt-cache-hit','data-tone':cacheTone(model.cacheHitPercent,false)},model.cacheHitPercent==null?'-':`${model.cacheHitPercent.toFixed(1)}%`)),
                  ...(mode==='merged'
                    ?[
                        h('td',{className:'numeric','data-testid':'agy-model-avg-ttft'},fmtTtft,model.avgTps!=null&&h('span',{className:'pt-muted'},` (${model.avgTps.toFixed(0)} tok/s)`)),
                        h('td',{className:'numeric'},money(model.cost)),
                        h('td',{className:'numeric pt-muted',style:{fontSize:12}},activeRate?`$${activeRate.input??'-'} / $${activeRate.cache??'-'} / $${activeRate.output??'-'}`:'-')
                      ]
                    :[
                        h('td',{className:'numeric'},money(model.cost)),
                        h('td',{className:'numeric','data-testid':'agy-model-avg-ttft'},fmtTtft),
                        h('td',{className:'numeric'},model.avgTps==null?'-':`${model.avgTps.toFixed(1)} tok/s`),
                        h('td',{className:'numeric'},model.peakTps==null?'-':`${model.peakTps.toFixed(1)} tok/s`)
                      ]));
              })))):h('div',{className:'p-6 text-center pt-muted'},isPendingEmpty?text('正在加载用量数据…','Loading usage telemetry…'):isDegradedEmpty?text('统计文件暂时读取受限，暂无模型统计','Telemetry storage read degraded; model statistics unavailable'):isUnavailableEmpty?text('统计数据暂不可用','Telemetry unavailable'):text('此时间范围内暂无请求','No requests in this time range'))));
    }
    function Overview({dashboard,active=true,loading=false,loadError='',jumpTarget=null}){
      const {dash:effectiveDash,degraded:dashDegraded}=resolveHealthyDashboard(dashboard);
      const {state:convState}=resolveHealthyState(env.state?.());
      const opts=env.options?.()||{},lang=opts.language||'zh-CN',defaultPreset=opts.overviewRange||'weeklyQuota';
      const activeEmail=String(effectiveDash?.activeAccountEmail||env.capabilities?.()?.email||'').trim().toLowerCase();
      const allRequests=effectiveDash?.requests||[];
      const useMemoSafe=R.useMemo||(fn=>fn());
      const reqIndex=useMemoSafe(()=>{
        const rowEmailSet=new Set(),rowEmails=[];
        let hasAnyAttr=false;
        for(let i=0;i<allRequests.length;i++){
          const email=String(allRequests[i]?.accountEmail||'').trim().toLowerCase();
          if(email){
            hasAnyAttr=true;
            if(!rowEmailSet.has(email)){rowEmailSet.add(email);rowEmails.push(email);}
          }
        }
        return {rowEmails,hasAnyAttr};
      },[allRequests]);
      const accountEmails=collectAccountEmails(effectiveDash,reqIndex.rowEmails,activeEmail,true);
      const [preset,setPreset]=R.useState(()=>defaultPreset),[start,setStart]=R.useState(()=>{const d=new Date(Date.now()-864e5);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}),[end,setEnd]=R.useState(()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;});
      const [subTab,setSubTabState]=R.useState(()=>readSavedUiKey('agy-max:overview-sec',['charts','events','models'],'charts'));
      const [modelMode,setModelMode]=R.useState('merged');
      const [evStatus,setEvStatus]=R.useState('all');
      const [quotaJumpSeq,setQuotaJumpSeq]=R.useState(0);
      const detailRef=R.useRef?R.useRef(null):{current:null};
      const setSubTab=next=>{setSubTabState(next);writeSavedUiKey('agy-max:overview-sec',next);};
      R.useEffect(()=>{setPreset(defaultPreset);},[defaultPreset]);
      R.useEffect(()=>{
        if(!jumpTarget?.seq)return;
        const tgt=jumpTarget.target;
        if(tgt==='quota'){setQuotaJumpSeq(s=>s+1);return;}
        if(tgt==='requests'){setSubTab('events');setEvStatus('all');}
        else if(tgt==='errors'){setSubTab('events');setEvStatus('error');}
        else if(tgt==='pricing'){setSubTab('models');setModelMode('pricing');}
      },[jumpTarget?.seq]);
      const accountObj=env.account?.(),estimatesVal=env.estimates?.(),accountsVal=env.accounts?.(),accountFetchedAtVal=env.accountFetchedAt?.(),catalogModels=env.capabilities?.()?.models||[];
      const timeBucket=preset==='custom'?0:Math.floor(Date.now()/60000);
      const {range,summary,activeModels,distEntries,inRangeDrops,scopedErrors,failedTurnCount,retryErrCount}=useMemoSafe(()=>{
        const hasAnyAttr=reqIndex.hasAnyAttr;
        const matchAccount=item=>{
          if(!activeEmail||!hasAnyAttr)return true;
          const itemEmail=String(item?.accountEmail||'').trim().toLowerCase();
          if(!itemEmail)return accountEmails.length<=1;
          return itemEmail===activeEmail;
        };
        const scopedRequests=allRequests.filter(matchAccount);
        const now=Date.now();
        let oldestTimestamp=now;
        for(const r of scopedRequests){if(Number.isFinite(r?.timestampMs)&&r.timestampMs<oldestTimestamp)oldestTimestamp=r.timestampMs;}
        const nextRange=D.dateRange(preset,now,{start,end,oldestTimestamp,account:accountObj,estimates:estimatesVal,accounts:accountsVal,accountEmails,isolateByAccount:Boolean(activeEmail&&hasAnyAttr&&accountEmails.length>1),quotaSamples:effectiveDash?.quotaSamples,email:activeEmail,fetchedAtMs:accountFetchedAtVal});
        const nextSummary=D.summarizeRequests(scopedRequests,nextRange,catalogModels);
        const inRange=item=>Number.isFinite(item?.timestampMs)&&(typeof nextRange?.match==='function'?nextRange.match(item):item.timestampMs>=nextRange.start&&item.timestampMs<nextRange.end);
        const fullDrops=typeof D.annotateCacheDrops==='function'
          ?D.annotateCacheDrops(scopedRequests,allRequests)
          :(typeof D.annotateCacheAnomalies==='function'?D.annotateCacheAnomalies(scopedRequests):new Map());
        const rangeDrops=new Map();
        for(const r of nextSummary.requests){
          if(r?.id&&fullDrops.has(r.id))rangeDrops.set(r.id,fullDrops.get(r.id));
        }
        const rawErrs=collectMergedErrors(effectiveDash,convState).filter(e=>matchAccount(e)&&inRange(e));
        const reqIds=new Set(nextSummary.requests.map(r=>r.id).filter(Boolean));
        const extraTurnErrs=rawErrs.filter(e=>!String(e.id||'').includes(':retry:')&&(!e.id||!reqIds.has(e.id)));
        const retries=rawErrs.filter(e=>String(e.id||'').includes(':retry:')).length;
        return {
          range:nextRange,
          summary:nextSummary,
          activeModels:nextSummary.models.filter(m=>m.requests>0),
          distEntries:D.distributionModels(nextSummary.models),
          inRangeDrops:rangeDrops,
          scopedErrors:rawErrs,
          failedTurnCount:(nextSummary.errors||0)+extraTurnErrs.length,
          retryErrCount:retries
        };
      },[effectiveDash,convState,preset,start,end,activeEmail,accountObj,estimatesVal,accountsVal,accountFetchedAtVal,catalogModels,timeBucket]);
      const totalIn=(summary.inputTokens||0)+(summary.cacheReadTokens||0),avgCost=summary.priced>0&&summary.cost!=null?summary.cost/summary.priced:null;
      const weeklyUsd=summarizeWeeklyUsdEstimates(accountObj?.groups||[],estimatesVal||[]);
      const isDegradedEmpty=Boolean(dashDegraded)&&allRequests.length===0;
      const isPendingEmpty=!effectiveDash&&!dashDegraded&&(loading||!loadError);
      const isUnavailableEmpty=isDegradedEmpty||isPendingEmpty||(!effectiveDash&&Boolean(loadError));
      const loadingHint=isPendingEmpty?h('span',{'data-testid':'agy-overview-loading-hint'},text('正在加载用量数据…','Loading usage telemetry…')):undefined;
      const fmtCycleFull=ms=>new Date(ms).toLocaleString(lang,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
      const fmtCycleShort=ms=>new Date(ms).toLocaleString(lang,{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
      const activePools=range.activePools||[];
      const singleReset=activePools.length<=1||activePools.every(p=>Math.abs(p.resetTimeMs-activePools[0].resetTimeMs)<60000);
      const weeklyLabel=range.status==='active'
        ?(singleReset
          ?text(`${fmtCycleFull(range.start)} - 现在（${fmtCycleShort(range.resetTimeMs)} 重置）`,`${fmtCycleFull(range.start)} - Now (resets ${fmtCycleShort(range.resetTimeMs)})`)
          :text(`${fmtCycleFull(range.start)} - 现在（${activePools.map(p=>`${p.label} ${fmtCycleShort(p.resetTimeMs)}`).join(' / ')} 重置）`,`${fmtCycleFull(range.start)} - Now (resets ${activePools.map(p=>`${p.label} ${fmtCycleShort(p.resetTimeMs)}`).join(' / ')})`))
        :range.status==='unstarted'
          ?text('本轮周限额尚未开始消耗（剩余 100%）','Current weekly quota untouched (100% remaining)')
          :!env.account?.()
            ?text('最近 7 天（正在同步周限额重置时间…）','Last 7 days (syncing weekly reset time…)')
            :text('最近 7 天（暂未读取到周限额周期）','Last 7 days (weekly quota window unavailable)');
      const weeklyTitle=range.status==='active'&&activePools.length>0?activePools.map(p=>`${p.label}: ${fmtCycleFull(p.startMs)} - ${fmtCycleFull(p.resetTimeMs)}`).join('\n'):undefined;
      const scrollDetail=()=>setTimeout?.(()=>detailRef.current?.scrollIntoView?.({behavior:'smooth',block:'start'}),20);
      const triggerDrill=(targetSec,statusFilter)=>{
        setSubTab(targetSec);
        if(targetSec==='events'&&statusFilter)setEvStatus(statusFilter);
        else if(targetSec==='models'&&statusFilter)setModelMode(statusFilter);
        scrollDetail();
      };
      const anomalyCount=inRangeDrops.size;
      const totalEventErrBadge=Math.max(failedTurnCount,scopedErrors.length);
      const subTabItems=[
        ['charts',text('趋势与分布','Trends & distribution')],
        ['events',h('span',{style:{display:'inline-flex',alignItems:'center'}},
          text('请求与错误流水','Requests & errors'),
          totalEventErrBadge>0&&h('span',{className:'pt-err-inline-pill'},`${totalEventErrBadge} ${text('错','err')}`))],
        ['models',text('模型统计与单价','Models & pricing')]
      ];
      const liveMetricsNode = hasMod('live-burn') && opts.liveBurnEnabled !== false && typeof env.renderLiveOverviewMetrics === 'function'
        ? env.renderLiveOverviewMetrics({
            R, h, t, text, icon, n, money, Tip, Spark, Metric, cacheTone,
            baseSummary: summary, range, preset, activeEmail, accountEmails,
            hasAnyAttr: reqIndex.hasAnyAttr, accountFetchedAt: accountFetchedAtVal, accounts: accountsVal,
            isPendingEmpty, isUnavailableEmpty, loadingHint, weeklyUsd,
            anomalyCount, failedTurnCount, retryErrCount, totalEventErrBadge, triggerDrill, active
          })
        : null;
      return h('div',{className:'pt-stack'},
        dashDegraded&&h('div',{className:'pt-acct-warn-box',role:'status','data-testid':'agy-dashboard-degraded'},
          icon('warning',15,{style:{flexShrink:0,marginTop:2,color:'var(--warning)'}}),
          h('span',null,isDegradedEmpty
            ?text('统计文件暂时读取受限，暂不将统计结果显示为 0','Telemetry storage read degraded; stats are temporarily unavailable instead of showing zero')
            :text('统计文件暂时读取受限，当前展示上次缓存的统计数据','Telemetry storage read degraded; showing last cached statistics'))),
        h(OverviewQuotaBanner,{jumpSeq:quotaJumpSeq}),
        h('div',{className:'pt-toolbar'},
          h(Select,{value:preset,onChange:setPreset,label:text('时间范围','Time range'),testId:'agy-range',items:overviewRangeItems(true)}),
          activeEmail&&h('span',{className:'pt-acct-pill','data-testid':'agy-overview-current-account',style:{height:30,padding:'0 11px',fontSize:12.5}},activeEmail),
          preset==='custom'&&h(DateRangePicker,{start,end,onChange:(a,b)=>{setStart(a);setEnd(b);}}),
          preset!=='custom'&&h('span',{className:'pt-muted','data-testid':'agy-range-summary',title:preset==='weeklyQuota'?weeklyTitle:undefined},preset==='weeklyQuota'?weeklyLabel:preset==='all'?text('全部时间','All time'):preset==='today'?`${new Date(range.start).toLocaleDateString(lang)} 00:00 - ${text('现在','Now')}`:`${new Date(range.start).toLocaleDateString(lang)} - ${new Date(range.end).toLocaleDateString(lang)}`)),
        liveMetricsNode||h('div',{className:'pt-metrics'},
          h(Metric,{label:'请求次数',value:isPendingEmpty?'…':isUnavailableEmpty?'-':n(summary.requests.length),detail:isUnavailableEmpty?loadingHint:h('span',{className:'inline-flex items-center gap-3 flex-wrap'},
            h('span',{className:'pt-status','data-state':'success'},h('span',{className:'pt-status-dot','aria-hidden':true}),`${summary.success} ${t('成功')}`),
            totalEventErrBadge>0
              ?h('button',{type:'button',className:'pt-drill-btn pt-status','data-state':'error','data-testid':'agy-overview-drill-errors',onClick:()=>triggerDrill('events','error'),title:text('点击查看当前时间范围内的错误与重试详情','Click to inspect errors in this time range')},
                  h('span',{className:'pt-status-dot','aria-hidden':true}),
                  failedTurnCount>0
                    ?`${failedTurnCount} ${t('错误')}${retryErrCount>0?` (+${retryErrCount} ${text('重试','retry')})`:''} ▾`
                    :`0 ${t('错误')} (${retryErrCount} ${text('次重试','retries')}) ▾`)
              :h('span',{className:'pt-status','data-state':'error'},h('span',{className:'pt-status-dot','aria-hidden':true}),`0 ${t('错误')}`)),values:summary.points.map(p=>p.requests),iconName:'swap_horiz'}),
          h(Metric,{label:'累计 Token',value:isPendingEmpty?'…':isUnavailableEmpty?'-':n(summary.tokens),detail:isUnavailableEmpty?loadingHint:h('div',{style:{display:'flex',flexDirection:'column',gap:2}},
            h('span',null,`${n(totalIn)} ${t('输入')} / ${n(summary.outputTokens)} ${t('输出')}`),
            summary.cacheHitPercent!=null&&h('span',{style:{display:'inline-flex',alignItems:'center',gap:6,flexWrap:'wrap'},title:text(`缓存读取 ${n(summary.cacheReadTokens)} / 总输入 ${n(totalIn)}`,`Cache read ${n(summary.cacheReadTokens)} / Total input ${n(totalIn)}`)},
              h('span',null,text('缓存命中 ','Cache hit '),h('span',{className:'pt-cache-hit','data-tone':cacheTone(summary.cacheHitPercent,false),'data-testid':'agy-overview-cache-hit'},`${summary.cacheHitPercent.toFixed(1)}%`),` (${n(summary.cacheReadTokens)})`),
              anomalyCount>0&&h('button',{type:'button',className:'pt-drill-btn','data-testid':'agy-overview-drill-cache-drop',style:{color:'var(--warning)',fontWeight:500},onClick:()=>triggerDrill('events','cache-drop')},text(`${anomalyCount} 笔掉缓存 ▾`,`${anomalyCount} drops ▾`)))),values:summary.points.map(p=>p.tokens),iconName:'token'}),
          h(Metric,{label:'费用',value:isPendingEmpty?'…':isUnavailableEmpty?'-':money(summary.cost),detail:isUnavailableEmpty?loadingHint:h('div',{style:{display:'flex',flexDirection:'column',gap:2}},
            h('span',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}},
              h('span',null,avgCost!=null?text(`单次均价 ${money(avgCost)}`,`Avg ${money(avgCost)} / req`):''),
              h('button',{type:'button',className:'pt-drill-btn','data-testid':'agy-overview-drill-pricing',style:{color:'var(--primary)',fontWeight:500},onClick:()=>triggerDrill('models','pricing')},text('单价标准 ▾','Pricing ▾'))),
            weeklyUsd.calibratedCount>0&&h(Tip,{label:weeklyUsd.tipText},
              h('span',{className:'tabular-nums','data-testid':'agy-overview-kpi-weekly-usd',style:{display:'flex',flexDirection:'column',gap:2,cursor:'help'}},
                ...weeklyUsd.calibratedPools.map(p=>h('span',{key:p.shortName},
                  text(`${p.shortName} 周剩 ${money(p.remUsd)} / 满 ${money(p.fullUsd)}${p.isPrior?'（上轮参考）':''}`,`${p.shortName} wk ${money(p.remUsd)} / ${money(p.fullUsd)}${p.isPrior?' (prior ref)':''}`)))))),values:summary.points.map(p=>p.cost),iconName:'payments'})),
        h('div',{ref:detailRef,className:'pt-subbar'},
          h(Tabs,{value:subTab,onChange:setSubTab,testId:'agy-overview-subtabs',items:subTabItems})),
        subTab==='events'
          ?h(EventTable,{key:'unified-events',dashboard,loading:isPendingEmpty,unified:true,controlledStatus:evStatus,onStatusChange:setEvStatus,scopedRequests:summary.requests,scopedErrors,scopedAnomalies:inRangeDrops})
          :subTab==='models'
            ?h(ModelsAndPricingSection,{activeModels,distEntries,dashboard,isDegradedEmpty,isPendingEmpty,isUnavailableEmpty,mode:modelMode,onModeChange:setModelMode})
            :h(R.Fragment,null,
                h(Heatmap,{requests:summary.requests,range}),
                h(Health,{summary,range,isPendingEmpty,isUnavailableEmpty}),
                h(Distribution,{summary,isPendingEmpty,isUnavailableEmpty}),
                h(ProjectSpend,{summary,isPendingEmpty,isUnavailableEmpty})));
    }
    function ErrorKindHint({error}){const kind=error?D.classifyRetryReason?.(error):null;return kind?h('div',{className:'pt-muted','data-testid':'agy-error-kind',style:{fontSize:12,marginTop:4}},`${text(kind.zh,kind.en)}：${text(kind.tipZh,kind.tipEn)}`):null;}
    function EventTable({dashboard,loading=false,errors=false,unified=false,controlledStatus=null,onStatusChange=null,scopedRequests=null,scopedErrors=null,scopedAnomalies=null}) {
      const [query,setQuery]=R.useState(''),[model,setModel]=R.useState('all'),[scope,setScope]=R.useState('all'),[localStatus,setLocalStatus]=R.useState('all'),[limit,setLimit]=R.useState(50),[copied,setCopied]=R.useState(''),[copyError,setCopyError]=R.useState(''),[expandedRowId,setExpandedRowId]=R.useState('');
      const status=controlledStatus||localStatus;
      const setStatus=onStatusChange||setLocalStatus;
      const {dash:effectiveDash,degraded:dashDegraded}=resolveHealthyDashboard(dashboard);
      const {state:data,degraded:stateDegraded}=resolveHealthyState(env.state());
      const isDegraded=dashDegraded||((errors||unified)&&stateDegraded);
      const activeEmail=String(effectiveDash?.activeAccountEmail||env.capabilities?.()?.email||'').trim().toLowerCase();
      const allDashReqs=effectiveDash?.requests||[];
      const knownEmails=collectAccountEmails(effectiveDash,allDashReqs,activeEmail);
      const matchActive=makeActiveAccountMatcher(allDashReqs,activeEmail,knownEmails);
      const baseRequests=Array.isArray(scopedRequests)?scopedRequests:allDashReqs.filter(matchActive);
      const mergedErrors=Array.isArray(scopedErrors)?scopedErrors:((errors||unified)?collectMergedErrors(effectiveDash,data).filter(matchActive):[]);
      const errorUniverse=(()=>{
        const reqErrs=baseRequests.filter(r=>r.status==='error');
        const reqIds=new Set(reqErrs.map(r=>r.id).filter(Boolean));
        const extras=mergedErrors.filter(e=>!e.id||!reqIds.has(e.id));
        return [...reqErrs,...extras].sort((a,b)=>(b.timestampMs||0)-(a.timestampMs||0));
      })();
      const raw=errors?mergedErrors:(unified&&status==='error'?errorUniverse:baseRequests);
      const models=[...new Set([...baseRequests,...mergedErrors].map(r=>r.model).filter(Boolean))];
      const anomalies=scopedAnomalies||(!errors?(typeof D.annotateCacheDrops==='function'?D.annotateCacheDrops(baseRequests,allDashReqs):(typeof D.annotateCacheAnomalies==='function'?D.annotateCacheAnomalies(baseRequests):new Map())):new Map());
      const rows=raw.filter(r=>{
        const statusOk=errors||status==='all'||(status==='cache-drop'?anomalies.has(r.id):(status==='error'?(r.status==='error'||Boolean(r.error)):r.status===status));
        return statusOk&&(model==='all'||r.model===model)&&(scope==='all'||r.conversationId===data?.conversationId)&&`${r.model||''} ${r.id||''} ${r.error||''}`.toLowerCase().includes(query.toLowerCase());
      });
      const columns=errors?['时间','模型','错误','']:['时间','模型','结果','速度 / 延迟',text('新输入','New input'),'缓存读取',text('缓存命中率','Cache hit rate'),'输出','费用'];
      const copy=async r=>{try{await navigator.clipboard.writeText(r.error);setCopied(r.id);setCopyError('');}catch{setCopyError(text('复制失败，请重试','Copy failed. Try again.'));}};
      const dropBadgeLabel=a=>{
        if(!a)return '';
        const c=a.cause||a.kind;
        if(c==='ttl_expired')return text('闲置超时','Idle expired');
        if(c==='model_switch')return text('切换模型','Model switch');
        if(c==='compacted')return text('压缩重建','Compacted');
        if(c==='account_switch')return text('切换账号','Account switch');
        if(c==='missed')return text('连续未命中','Repeated miss');
        if(c==='cleared')return text('缓存清空','Cache wiped');
        return text('前缀变动','Prefix drop');
      };
      const anomalyTip=a=>{
        if(!a)return undefined;
        const c=a.cause||a.kind;
        const gapStr=formatGapDuration(a.gapMs);
        if(c==='ttl_expired'){
          const winStr=a.effWindowMs?formatGapDuration(a.effWindowMs):text('数分钟','a few min');
          return text(`闲置超时自然冷却：距上一轮同会话请求间隔 ${gapStr}（超过该模型约 ${winStr} 缓存存活窗口），命中率由 ${a.prevHit.toFixed(1)}% (${n(a.prevCache)}) 降至 ${a.curHit.toFixed(1)}% (${n(a.curCache)})。`,`Expired after idle gap: ${gapStr} since previous turn (exceeds ~${winStr} model cache window), hit rate fell from ${a.prevHit.toFixed(1)}% (${n(a.prevCache)}) to ${a.curHit.toFixed(1)}% (${n(a.curCache)}).`);
        }
        if(c==='model_switch'){
          return text(`切换模型导致重置：同一会话由 ${a.prevModel||'?'} 切换为 ${a.curModel||'?'}（间隔 ${gapStr}），云端前缀缓存不跨模型复用，命中率由 ${a.prevHit.toFixed(1)}% 降至 ${a.curHit.toFixed(1)}%。`,`Reset by model switch: changed from ${a.prevModel||'?'} to ${a.curModel||'?'} (${gapStr} gap); cloud prefix cache does not carry across models (${a.prevHit.toFixed(1)}% -> ${a.curHit.toFixed(1)}%).`);
        }
        if(c==='compacted'){
          return text(`压缩或回退后重建：上下文浓缩或消息撤回改写了历史前缀（总输入由 ${n(a.prevTotalIn)} 变为 ${n(a.curTotalIn)}），本轮重新预热缓存。`,`Rebuilding after compaction or rewind: prompt history changed (${n(a.prevTotalIn)} -> ${n(a.curTotalIn)}), warming fresh cache.`);
        }
        if(c==='account_switch'){
          return text('切换账号导致重置：会话中途更换了登录账号，云端前缀缓存不跨账号共享。','Reset by account switch: cloud prefix cache is not shared across accounts.');
        }
        if(c==='missed'){
          return text(`短间隔连续未命中：距上一轮请求（总输入 ${n(a.prevTotalIn)}）仅 ${gapStr}，缓存读取仍为 0，疑似顶部提示词持续变动或节点未建缓存。`,`Repeated cache miss ${gapStr} after previous turn (${n(a.prevTotalIn)} input): 0 cache read.`);
        }
        return text(`同模型短间隔掉缓存：距上一轮仅 ${gapStr}，命中率由 ${a.prevHit.toFixed(1)}% (${n(a.prevCache)}) 降至 ${a.curHit.toFixed(1)}% (${n(a.curCache)})，疑似头部提示词/工具定义变动或云端负载均衡切节点。`,`Unexpected cache drop ${gapStr} after previous same-model turn: ${a.prevHit.toFixed(1)}% (${n(a.prevCache)}) -> ${a.curHit.toFixed(1)}% (${n(a.curCache)}), likely prefix/tool mutation or server reroute.`);
      };
      return h('div',{className:'pt-stack'},
        isDegraded&&h('div',{className:'pt-acct-warn-box',role:'status','data-testid':'agy-degraded-banner'},
          icon('warning',15,{style:{flexShrink:0,marginTop:2,color:'var(--warning)'}}),
          h('span',null,raw.length>0
            ?text('统计文件暂时读取受限，当前展示上次缓存记录','Telemetry storage read degraded; showing last cached records')
            :text('统计文件暂时读取受限，记录暂不可用','Telemetry storage read degraded; records temporarily unavailable'))),
        h('div',{className:'pt-toolbar'},
          unified&&h(Tabs,{value:status,onChange:setStatus,testId:'agy-events-quick-tabs',items:[
            ['all',`${text('全部','All')} (${baseRequests.length})`],
            ['error',`${text('错误','Errors')} (${errorUniverse.length})`],
            ['cache-drop',`${text('缓存异常','Cache drops')} (${anomalies.size})`]
          ]}),
          h('div',{className:'pt-search'},icon('search'),h('input',{type:'search',value:query,'aria-label':t('搜索事件'),placeholder:t('搜索事件'),onChange:e=>setQuery(e.target.value)})),
          h(Select,{value:model,onChange:setModel,label:'模型',testId:'agy-model-filter',items:[['all','全部模型'],...models.map(m=>[m,m])]}),
          h(Select,{value:scope,onChange:setScope,label:text('会话','Conversation'),testId:'agy-scope-filter',items:[['all','全部会话'],['current','当前会话']]}),
          !errors&&!unified&&h(Select,{value:status,onChange:setStatus,label:'结果',testId:'agy-result-filter',items:[['all','全部结果'],['success','成功'],['error','错误'],['recorded','已记录'],['cache-drop',text('缓存异常','Cache anomaly')]]})),
        copyError&&h('div',{role:'alert'},copyError),
        h('div',{className:'pt-card pt-table-wrap'},
          h('table',{key:errors?'errors':'requests',className:`pt-table ${errors?'pt-errors':'pt-requests'}`,'data-testid':errors?'agy-errors-table':'agy-requests-table'},
            h('colgroup',null,...(errors?[164,190,null,48]:[148,null,74,98,78,86,96,76,78]).map((width,index)=>h('col',{key:index,style:width?{width}:undefined}))),
            h('thead',null,h('tr',null,...columns.map((label,index)=>h('th',{key:index,className:!errors&&index>=3?'numeric':''},t(label))))),
            h('tbody',null,...rows.slice(0,limit).flatMap((r,index)=>{
              const anomaly=!errors?anomalies.get(r.id):null;
              const hitTone=cacheTone(r.cacheHitPercent,Boolean(anomaly));
              const hasInlineErr=unified&&Boolean(r.error);
              const canExpand=unified&&(hasInlineErr||Boolean(anomaly));
              const showErrDetail=hasInlineErr&&(status==='error'||expandedRowId===r.id);
              const showDiagDetail=unified&&Boolean(anomaly)&&(status==='cache-drop'||expandedRowId===r.id);
              const mainRow=h('tr',{
                key:`${errors?'err':'req'}:${r.id}:${index}`,
                className:anomaly?'pt-cache-drop-row':undefined,
                'data-cache-anomaly':anomaly?(anomaly.cause||anomaly.kind):undefined,
                style:canExpand&&status==='all'?{cursor:'pointer'}:undefined,
                onClick:canExpand&&status==='all'?()=>setExpandedRowId(cur=>cur===r.id?'':r.id):undefined
              },
                h('td',{className:'pt-muted pt-date'},time(r.timestampMs)),
                h('td',{title:r.model},h('span',{className:'pt-error-text'},r.model||t('未知模型')),r.kind==='compaction'&&h('span',{className:'pt-compaction-tag','data-testid':'agy-request-compaction-badge',title:text('上下文压缩：这次模型调用生成摘要，计入用量与费用，不计入解码速度','Context compaction: this model call writes the summary. It counts toward usage and cost, not decode speed')},text('压缩','Compact'))),
                errors?h(R.Fragment,null,h('td',null,h('span',{className:'pt-error-text',title:r.error},r.error),h(ErrorKindHint,{error:r.error})),h('td',null,h(Uy,{variant:'ghost',size:'icon',tooltip:t(copied===r.id?'已复制':'复制'),'aria-label':text('复制错误','Copy error'),'data-testid':'agy-copy-error',onClick:()=>{void copy(r);}},icon(copied===r.id?'check':'content_copy',15)))):
                h(R.Fragment,null,
                  h('td',null,h(Status,{value:r.status})),
                  h('td',{className:'numeric',title:r.ttftMs!=null&&r.streamingMs!=null?text(`生成速度 ${r.tps??'-'} tok/s | 首字 ${(r.ttftMs/1000).toFixed(2)}s | 流式 ${(r.streamingMs/1000).toFixed(2)}s | 总耗时 ${((r.durationMs||0)/1000).toFixed(2)}s${r.e2eTps!=null?` | 端到端 ${r.e2eTps} tok/s`:''}`,`Decode ${r.tps??'-'} tok/s | TTFT ${(r.ttftMs/1000).toFixed(2)}s | Stream ${(r.streamingMs/1000).toFixed(2)}s | Total ${((r.durationMs||0)/1000).toFixed(2)}s${r.e2eTps!=null?` | E2E ${r.e2eTps} tok/s`:''}`):undefined},r.tps==null?'-':`${r.tps} tok/s`,h('div',{className:'pt-muted'},r.ttftMs==null?'-':`${(r.ttftMs/1000).toFixed(1)}s`)),
                  h('td',{className:'numeric'},n(r.inputTokens)),
                  h('td',{className:'numeric'},n(r.cacheReadTokens)),
                  h('td',{className:'numeric','data-testid':'agy-request-cache-hit',title:anomalyTip(anomaly)},
                    h('span',{className:'pt-cache-hit','data-tone':hitTone},r.cacheHitPercent==null?'-':`${r.cacheHitPercent.toFixed(1)}%`),
                    anomaly&&h('div',null,h('span',{className:'pt-cache-drop-tag','data-testid':'agy-cache-drop-badge'},dropBadgeLabel(anomaly)))),
                  h('td',{className:'numeric'},n(r.outputTokens)),
                  h('td',{className:'numeric'},h('span',{className:'pt-cost-val','data-high':r.costUsd!=null&&r.costUsd>=1?'true':undefined},money(r.costUsd)))));
              if(!unified)return [mainRow];
              const extras=[];
              if(showDiagDetail){
                extras.push(h('tr',{key:`diag:${r.id}:${index}`,className:'pt-cache-drop-row pt-event-diag-row'},
                  h('td',{colSpan:9,style:{color:'var(--pt-error-text)'}},`↳ ${anomalyTip(anomaly)}`)));
              }
              if(showErrDetail){
                extras.push(h('tr',{key:`errdetail:${r.id}:${index}`,className:'pt-event-diag-row'},
                  h('td',{colSpan:9},
                    h('div',{className:'pt-event-err-box'},
                      h('code',{className:'pt-event-err-code'},r.error),
                      h(ErrorKindHint,{error:r.error}),
                      h(Uy,{variant:'secondary',size:'sm',type:'button','data-testid':'agy-copy-error',onClick:e=>{e?.stopPropagation?.();void copy(r);}},copied===r.id?t('已复制'):text('复制报错','Copy error'))))));
              }
              return [mainRow,...extras];
            }))),
          !rows.length&&h('div',{className:'p-6 text-center pt-muted'},loading&&!effectiveDash?text('正在加载用量数据…','Loading usage telemetry…'):t((errors||status==='error')?'暂无错误记录':'暂无请求记录'))),
        h('div',{className:'pt-row pt-muted'},`${Math.min(limit,rows.length)} / ${rows.length}`,rows.length>limit&&button('显示更多',()=>setLimit(limit+100))));
    }
    function PlanBadge({tier}){const cap=env.capabilities()||{},plan=tier?D.subscriptionIdentity(tier):(cap.subscription||D.subscriptionIdentity(cap.tier||{id:cap.planId,name:cap.plan}));return h('span',{className:'pt-plan-badge','data-plan':plan.style,'data-testid':'agy-subscription-badge',title:plan.family==='ultra'&&!plan.multiplier?text('客户端未提供 Ultra 倍率','The client does not report the Ultra multiplier'):undefined},h('span',{className:'pt-plan-symbol'},icon(plan.family==='ultra'?'auto_awesome':'verified',20)),plan.label);}
    function planInfoOf(tier){if(D?.subscriptionIdentity)return D.subscriptionIdentity(tier||{});const name=tier?.name||'';const id=tier?.id||'';const v=`${name} ${id}`;const family=/ultra/i.test(v)?'ultra':/\bpro\b/i.test(v)?'pro':/plus/i.test(v)?'plus':/team/i.test(v)?'team':/free/i.test(v)?'free':'unknown';return{family,multiplier:null,style:family,label:name||'-',id};}
    function shortPlanLabel(plan){if(plan.family==='ultra')return plan.multiplier?`Ultra ${plan.multiplier}x`:'Ultra';if(plan.family==='pro')return 'Pro';if(plan.family==='plus')return 'Plus';if(plan.family==='team')return 'Team';if(plan.family==='free')return 'Free';return plan.label||'-';}
    function PlanMiniBadge({tier}){const plan=planInfoOf(tier);return h('span',{className:'pt-acct-plan-mini','data-plan':plan.style},shortPlanLabel(plan));}
    function ListViewIcon(){return h('svg',{width:15,height:15,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round','aria-hidden':true},h('line',{x1:8,y1:6,x2:21,y2:6}),h('line',{x1:8,y1:12,x2:21,y2:12}),h('line',{x1:8,y1:18,x2:21,y2:18}),h('circle',{cx:4,cy:6,r:1,fill:'currentColor'}),h('circle',{cx:4,cy:12,r:1,fill:'currentColor'}),h('circle',{cx:4,cy:18,r:1,fill:'currentColor'}));}
    function CardViewIcon(){return h('svg',{width:15,height:15,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('rect',{x:3,y:3,width:7,height:7,rx:1.5}),h('rect',{x:14,y:3,width:7,height:7,rx:1.5}),h('rect',{x:3,y:14,width:7,height:7,rx:1.5}),h('rect',{x:14,y:14,width:7,height:7,rx:1.5}));}
    function TagIcon(){return h('svg',{width:11,height:11,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:'M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z'}),h('circle',{cx:7,cy:7,r:1.5,fill:'currentColor'}));}
    function AccountsManageIcon(){return h('svg',{width:15,height:15,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.9,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'}),h('circle',{cx:9,cy:7,r:3.5}),h('path',{d:'M22 21v-2a4 4 0 0 0-3-3.87'}),h('path',{d:'M16 3.5a3.5 3.5 0 0 1 0 7'}));}
    function GripIcon(){return h('svg',{width:13,height:13,viewBox:'0 0 24 24',fill:'currentColor','aria-hidden':true},h('circle',{cx:9,cy:6,r:1.5}),h('circle',{cx:15,cy:6,r:1.5}),h('circle',{cx:9,cy:12,r:1.5}),h('circle',{cx:15,cy:12,r:1.5}),h('circle',{cx:9,cy:18,r:1.5}),h('circle',{cx:15,cy:18,r:1.5}));}
    function AliasTag({alias}){if(!alias)return null;return h('span',{className:'pt-acct-alias-tag',title:alias,'data-testid':'agy-account-alias-tag'},h(TagIcon),h('span',null,alias));}
    function AccountAvatar({account,size='sm'}){
      const H=helpers(),plan=planInfoOf(account?.tier);
      if(account?.avatarUrl){
        return h('span',{className:'pt-acct-avatar','data-size':size,'data-photo':'true','aria-hidden':true},h('img',{src:account.avatarUrl,alt:'',className:'pt-acct-avatar-img'}));
      }
      const initial=H?H.accountInitials(account):String(account?.name||account?.email||account?.alias||'A').trim().slice(0,1).toUpperCase()||'A';
      return h('span',{className:'pt-acct-avatar','data-plan':plan.style,'data-size':size,'aria-hidden':true},initial);
    }
    function bucketToneColor(tone){return tone==='critical'?'var(--error)':tone==='warning'?'var(--warning)':'var(--primary)';}
    function displayAccountName(account){return account?.name||account?.email?.split('@')[0]||'-';}
    function shortGroupName(group){return group?.shortName||helpers()?.quotaGroupMeta?.(group)?.shortName||(group?.key==='gemini'?'Gemini':'Claude / GPT');}
    function compactGroupName(group){return group?.compactName||group?.shortName||helpers()?.quotaGroupMeta?.(group)?.compactName||(group?.key==='gemini'?'Gemini':'Claude/GPT');}
    function ModalFrame({open,title,onClose,testId,children}){
      R.useEffect(()=>{if(!open)return;const onKey=e=>{if(e.key==='Escape'){e.preventDefault();onClose?.();}};window.addEventListener('keydown',onKey,true);return()=>window.removeEventListener('keydown',onKey,true);},[open,onClose]);
      if(!open)return null;
      if(typeof Wz==='function'){return h(Wz,{isOpen:true,positioning:'fixed',onClose,title,className:'max-w-md rounded-xl bg-background',innerContentClassName:'px-1 -mx-1',scrollToBottomOnOpen:false},h('div',{'data-testid':testId},children));}
      return h('div',{className:'pt-acct-modal-backdrop',onMouseDown:e=>{if(e.target===e.currentTarget)onClose?.();}},
        h('div',{role:'dialog','aria-modal':'true','aria-label':title,'data-testid':testId,className:'pt-acct-modal-card'},
          h('div',{className:'pt-row'},h('strong',{style:{fontSize:15,fontWeight:600}},title),h(Uy,{variant:'ghost',size:'icon',type:'button','aria-label':t('关闭'),onClick:onClose},icon('close',16))),
          children));
    }
    function MultiAccountRiskModal({open,onConfirm,onCancel}){
      return h(ModalFrame,{open,title:text('开启多账号切换前请确认风险','Confirm risks before enabling Multi-Account'),onClose:onCancel,testId:'agy-multi-account-risk-dialog'},
        h('div',{className:'pt-stack',style:{gap:12}},
          h('div',{className:'pt-acct-warn-box'},
            icon('warning',18,{style:{flexShrink:0,marginTop:1,color:'var(--warning)'}}),
            h('span',null,text('Google 与 Antigravity 官方客户端默认按单账号设计。通过多账号轮换来规避额度或频率限制可能违反 Google 服务条款与使用政策，存在触发风控验证、额度受限甚至账号封禁的风险。','Google and Antigravity are designed for single-account use. Rotating accounts to bypass quota or rate limits may violate Google Terms of Service and can trigger verification challenges, quota limits, or account suspension.'))),
          h('ul',{className:'pt-acct-risk-list'},
            h('li',null,text('请仅用于管理你本人合法持有的账号，因使用本功能引发的任何账号风控或封禁风险需由你自行承担。','Use this only to manage accounts you legitimately own. You assume full responsibility for any account restrictions or risk-control actions.')),
            h('li',null,text('本功能通过操作系统原生凭据库（如 Windows 凭据管理器 / macOS 钥匙串）在本地备份与切换登录态，不会上传任何凭据，但可能随官方客户端更新而失效。','Credentials are backed up and swapped locally using the OS keyring and are never uploaded, though official client updates may break compatibility.')),
            h('li',null,text('切换账号后会自动重启 Antigravity 生效，切换前请确保当前没有需要保留的未完成生成任务。','Switching accounts automatically relaunches Antigravity. Make sure no active generation needs to finish first.'))),
          h('div',{style:{display:'flex',justifyContent:'flex-end',gap:8,paddingTop:4}},
            h(Uy,{variant:'secondary',size:'sm',type:'button','data-testid':'agy-multi-account-risk-cancel',onClick:onCancel},t('取消')),
            h(Uy,{variant:'primary',size:'sm',type:'button','data-testid':'agy-multi-account-risk-confirm',onClick:onConfirm},text('我已了解风险，确认开启','I understand the risks, enable')))));
    }
    function SwitchConfirmModal({target,active,runningTurn,busy,error,onConfirm,onCancel}){
      const display=a=>a?`${displayAccountName(a)} (${a.email})`:'-';
      return h(ModalFrame,{open:!!target,title:text('切换账号','Switch account'),onClose:busy?undefined:onCancel,testId:'agy-account-switch-dialog'},
        h('div',{className:'pt-stack',style:{gap:12}},
          h('div',{style:{fontSize:13,lineHeight:1.6}},text(`即将从 ${display(active)} 切换到 ${display(target)}。`,`Switch from ${display(active)} to ${display(target)}.`)),
          runningTurn&&h('div',{className:'pt-acct-warn-box','data-testid':'agy-switch-running-warning'},icon('warning',16,{style:{flexShrink:0,marginTop:2,color:'var(--warning)'}}),h('span',null,text('当前会话仍有任务正在执行，切换账号会中断本轮生成。建议等待完成或先停止后再切换。','The current conversation has a running turn. Switching accounts will interrupt generation.'))),
          h('div',{className:'pt-muted',style:{lineHeight:1.5}},text('切换账号会写入目标账号的本地系统凭据并自动重启 Antigravity 生效，本地历史聊天记录会自动保留。','Switching updates the local system credential and automatically relaunches Antigravity while preserving local chats.')),
          error&&h('div',{role:'alert',className:'text-error',style:{fontSize:12}},error),
          h('div',{style:{display:'flex',justifyContent:'flex-end',gap:8,paddingTop:4}},
            h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:busy,'data-testid':'agy-switch-cancel',onClick:onCancel},t('取消')),
            h(Uy,{variant:'primary',size:'sm',type:'button',disabled:busy,'data-testid':'agy-switch-confirm',onClick:onConfirm},busy?text('正在切换并重启…','Switching…'):runningTurn?text('仍要切换','Switch anyway'):text('确认切换','Confirm switch')))));
    }
    function AddAccountModal({open,runningTurn,busy,error,onSubmit,onClose}){
      const [alias,setAlias]=R.useState('');
      const [authUrl,setAuthUrl]=R.useState(''),[copiedUrl,setCopiedUrl]=R.useState(false);
      R.useEffect(()=>{if(open)setAlias('');},[open]);
      // While the browser sign-in is pending, show its link so it can be opened in another browser or profile.
      R.useEffect(()=>{
        setCopiedUrl(false);
        if(!open||!busy){setAuthUrl('');return;}
        const read=()=>setAuthUrl(env.loginUrl?.()||'');
        read();
        const unsubscribe=env.onLoginUrlChange?.(url=>setAuthUrl(url||''));
        const timer=setInterval(read,400);
        return()=>{clearInterval(timer);unsubscribe?.();};
      },[open,busy]);
      const copyAuthUrl=async()=>{try{await navigator.clipboard.writeText(authUrl);setCopiedUrl(true);setTimeout(()=>setCopiedUrl(false),1800);}catch{}};
      const cancel=()=>{if(busy)void env.cancelAccountLogin?.();onClose?.();};
      const submit=e=>{e?.preventDefault?.();onSubmit?.(alias.trim());};
      return h(ModalFrame,{open,title:text('添加账号','Add account'),onClose:busy?undefined:onClose,testId:'agy-add-account-dialog'},
        h('form',{className:'pt-stack',style:{gap:14},onSubmit:submit},
          h('div',{className:'pt-muted',style:{lineHeight:1.6}},text('将先在系统凭据管理器中保存当前账号的登录状态，随后拉起 Antigravity 官方 Google 登录流程。登录完成后会自动重启 Antigravity，使新账号彻底生效并避免后台刷新回退到旧账号。','Your current account credential will be backed up in the system keyring first, then Antigravity will open the official Google sign-in flow. Antigravity will automatically relaunch after sign-in so the new account takes effect cleanly without background token refreshes reverting to the previous account.')),
          runningTurn&&h('div',{className:'pt-acct-warn-box','data-testid':'agy-add-running-warning'},icon('warning',16,{style:{flexShrink:0,marginTop:2,color:'var(--warning)'}}),h('span',null,text('当前会话仍有任务正在执行，添加账号完成后的自动重启会中断本轮生成。建议等待完成或先停止后再添加。','The current conversation has a running turn. Relaunching after sign-in will interrupt generation.'))),
          h('label',{className:'pt-stack',style:{gap:6}},
            h('span',{style:{fontSize:12,fontWeight:500,color:'var(--foreground)'}},text('新账号备注（可选）','Alias for new account (optional)')),
            h('input',{className:'pt-acct-input',type:'text',maxLength:40,placeholder:text('例如：公司备用号','e.g. Work backup'),value:alias,onChange:e=>setAlias(e.target.value),'data-testid':'agy-add-account-alias'})),
          authUrl&&h('div',{className:'pt-stack','data-testid':'agy-add-account-oauth-box',style:{gap:8,padding:'10px 12px',borderRadius:8,border:'1px solid var(--border)',background:'color-mix(in srgb,var(--secondary) 55%,transparent)'}},
            h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}},
              h('span',{style:{fontSize:12,fontWeight:500,color:'var(--foreground)'}},text('手动打开登录链接','Sign-in link')),
              h(Uy,{variant:'secondary',size:'sm',type:'button','data-testid':'agy-add-account-copy-url',onClick:()=>{void copyAuthUrl();}},icon(copiedUrl?'check':'content_copy',14),h('span',null,copiedUrl?text('已复制','Copied'):text('复制登录链接','Copy sign-in link')))),
            h('div',{'data-testid':'agy-add-account-oauth-url',style:{fontSize:11,fontFamily:'var(--font-mono,ui-monospace,monospace)',color:'var(--muted-foreground)',wordBreak:'break-all',maxHeight:48,overflow:'hidden'}},authUrl),
            h('div',{className:'pt-muted',style:{fontSize:11,lineHeight:1.45}},text('想用其他浏览器或其他配置登录时，复制链接粘贴打开即可，登录完成后会自动回到这里。','To sign in from another browser or profile, copy this link and open it there. Sign-in finishes here automatically.'))),
          error&&h('div',{role:'alert',className:'text-error',style:{fontSize:12}},error),
          h('div',{style:{display:'flex',justifyContent:'flex-end',gap:8,paddingTop:2}},
            h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:busy&&!authUrl,'data-testid':'agy-add-account-cancel',onClick:cancel},t('取消')),
            h(Uy,{variant:'primary',size:'sm',type:'submit',disabled:busy,'data-testid':'agy-add-account-submit'},busy?text('等待浏览器登录…','Waiting for sign-in…'):text('前往 Google 登录','Sign in with Google')))));
    }
    function AccountSwitcher(){return null;}
    function Quotas({active=true,accountsOnly=false}={}){
      useDataWhen(active);
      const H=helpers(),store=env.accounts?.(),opts=env.options(),lang=opts.language,now=Date.now();
      const [switchTarget,setSwitchTarget]=R.useState(null),[addOpen,setAddOpen]=R.useState(false),[editingId,setEditingId]=R.useState(''),[editingAlias,setEditingAlias]=R.useState(''),[busy,setBusy]=R.useState(false),[busyAction,setBusyAction]=R.useState(''),[error,setError]=R.useState(''),[notice,setNotice]=R.useState('');
      const [query,setQuery]=R.useState(''),[tierFilter,setTierFilter]=R.useState('all');
      const [dragId,setDragId]=R.useState(''),[dragOverId,setDragOverId]=R.useState('');
      const viewMode=opts.accountViewMode==='card'?'card':'list';
      const winMode=opts.accountQuotaWindow==='weekly'?'weekly':'5h';
      const accounts=store?.accounts||[],activeAcct=accounts.find(a=>a.id===store?.activeId)||accounts[0]||null;
      const groups=env.account()?.groups||[];
      const canReorder=!query.trim()&&tierFilter==='all'&&accounts.length>1&&!editingId;
      const doSwitch=async()=>{if(!switchTarget||busy)return;setBusy(true);setError('');setNotice('');try{const res=await env.switchAccount?.(switchTarget.id);setSwitchTarget(null);if(res?.manualRestartRequired){setNotice(text('账号凭据已切换，请手动重启 Antigravity 生效。','Credentials switched. Please restart Antigravity manually to apply.'));}}catch(e){setError(e.message);}finally{setBusy(false);}};
      const doAdd=async alias=>{if(busy)return;setBusy(true);setError('');setNotice('');try{const res=await env.startAddAccount?.(alias);setAddOpen(false);if(res?.manualRestartRequired){setNotice(text('新账号凭据已保存，请手动重启 Antigravity 以避免旧账号后台刷新导致自动回退。','New account credential saved. Please restart Antigravity manually to prevent reverting to the previous account.'));}}catch(e){setError(e.message);}finally{setBusy(false);}};
      const doRename=async id=>{if(busy)return;setBusy(true);setError('');try{await env.renameAccount?.(id,editingAlias);setEditingId('');}catch(e){setError(e.message);}finally{setBusy(false);}};
      const doToggleDisabled=async acct=>{if(busy)return;setBusy(true);setError('');try{await env.setAccountDisabled?.(acct.id,!acct.disabled);}catch(e){setError(e.message);}finally{setBusy(false);}};
      const doRemove=async id=>{if(busy)return;setBusy(true);setError('');try{await env.removeAccount?.(id);}catch(e){setError(e.message);}finally{setBusy(false);}};
      const doRefreshQuotas=async(accountId='')=>{if(busy||busyAction)return;setBusyAction(`quota:${accountId||'all'}`);setError('');try{await env.refreshAccountQuotas?.(accountId);}catch(e){setError(e.message);}finally{setBusyAction('');}};
      const doDrop=async targetId=>{
        setDragOverId('');
        if(!dragId||dragId===targetId||!canReorder)return;
        const ids=accounts.map(a=>a.id),from=ids.indexOf(dragId),to=ids.indexOf(targetId);
        setDragId('');
        if(from<0||to<0)return;
        const [moved]=ids.splice(from,1);ids.splice(to,0,moved);
        try{await env.reorderAccounts?.(ids);}catch(e){setError(e.message);}
      };
      const tierKey=acct=>planInfoOf(acct?.tier).family;
      const tierCounts={
        all:accounts.length,
        ultra:accounts.filter(a=>tierKey(a)==='ultra').length,
        pro:accounts.filter(a=>tierKey(a)==='pro').length,
        plus:accounts.filter(a=>tierKey(a)==='plus').length,
        team:accounts.filter(a=>tierKey(a)==='team').length,
        free:accounts.filter(a=>tierKey(a)==='free').length
      };
      const tierItems=[
        ['all',`${text('全部','All')} ${tierCounts.all}`],
        ['ultra',`Ultra ${tierCounts.ultra}`],
        ['pro',`Pro ${tierCounts.pro}`],
        ['plus',`Plus ${tierCounts.plus}`],
        ...(tierCounts.team>0?[['team',`Team ${tierCounts.team}`]]:[]),
        ['free',`Free ${tierCounts.free}`]
      ];
      const filtered=accounts.filter(a=>{
        if(tierFilter!=='all'&&tierKey(a)!==tierFilter)return false;
        const q=query.trim().toLowerCase();
        if(!q)return true;
        return `${a.name||''} ${a.email||''} ${a.alias||''}`.toLowerCase().includes(q);
      });
      const currentLabel=opts.multiAccount&&activeAcct?h('div',{style:{display:'flex',alignItems:'center',gap:10,minWidth:0}},
        h(AccountAvatar,{account:activeAcct,size:'sm'}),
        h('div',{style:{minWidth:0}},
          h('div',{style:{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}},h('span',{style:{fontWeight:600}},displayAccountName(activeAcct)),h(AliasTag,{alias:activeAcct.alias})),
          h('div',{className:'pt-muted'},activeAcct.email))):text('订阅方案','Plan');
      const formatLastUsed=ts=>{
        if(!Number.isFinite(ts))return '-';
        const d=new Date(ts),pad=v=>String(v).padStart(2,'0');
        return {date:`${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}`,clock:`${pad(d.getHours())}:${pad(d.getMinutes())}`};
      };
      const quotaHeader=h('div',{className:'pt-acct-th-quota'},
        h('span',null,text('模型配额','Model quota')),
        h('div',{className:'pt-acct-win-mini','data-testid':'agy-account-window-tabs'},
          h('button',{type:'button','aria-pressed':winMode==='5h',onClick:()=>{void env.change?.({accountQuotaWindow:'5h'});}},'5H'),
          h('button',{type:'button','aria-pressed':winMode==='weekly',onClick:()=>{void env.change?.({accountQuotaWindow:'weekly'});}},text('周','W'))));
      return h('div',{className:'pt-stack'},
        !accountsOnly&&section(opts.multiAccount?text('当前账号额度','Current account quota'):text('订阅','Subscription'),h(TP,null,h(UP,{label:currentLabel,'data-testid':'agy-setting-row-current-plan',rightElement:h(PlanBadge)}))),
        ...(accountsOnly?[]:groups.map(group=>card(group.displayName,h('div',{className:'pt-grid2'},...group.buckets.map(bucket=>{const fraction=bucket.remaining?.case==='remainingFraction'?bucket.remaining.value:null,reset=bucket.resetTime?Number(bucket.resetTime.seconds)*1000:null,estimate=env.estimates()?.find(e=>e.bucketId===bucket.bucketId),liveFull=typeof estimate?.estimateUsd==='number'&&Number.isFinite(estimate.estimateUsd)?estimate.estimateUsd:null,priorFull=liveFull==null&&typeof estimate?.priorEstimateUsd==='number'&&Number.isFinite(estimate.priorEstimateUsd)?estimate.priorEstimateUsd:null,fullUsd=liveFull??priorFull,isPrior=liveFull==null&&priorFull!=null,remUsd=fullUsd!=null?(liveFull!=null&&estimate?.remainingUsd!=null?estimate.remainingUsd:(isPrior&&estimate?.priorRemainingUsd!=null?estimate.priorRemainingUsd:(fraction!=null?fullUsd*fraction:null))):null;return h('div',{key:bucket.bucketId,style:{display:'flex',flexDirection:'column',gap:4},className:'pt-quota'},h('div',{className:'pt-row'},h('span',null,t(isBucketWeekly(bucket)?'周限额':'5 小时限额')),h('span',{className:'font-medium tabular-nums'},fraction==null?'-':`${(fraction*100).toFixed(1)}%`)),h('div',{className:'pt-bar'},h('div',{className:'pt-fill',style:{width:`${Math.max(0,Math.min(1,fraction||0))*100}%`,background:fraction!=null&&fraction<.1?'var(--error)':fraction!=null&&fraction<.25?'var(--warning)':undefined}})),h('div',{className:'pt-row'},h('span',{className:'pt-estimate'},h(Tip,{label:fullUsd==null?text('按本周期消耗推算美元额度（消耗满 1% 后显示）','Estimated USD quota from current cycle usage (shown after 1% use)'):text(`按本周期消耗推算：剩余约 ${money(remUsd)} / 100% 满额 ${money(fullUsd)}${isPrior?'（上轮参考）':''}`,`Estimated from current cycle: ~${money(remUsd)} left / ${money(fullUsd)} cap${isPrior?' (prior ref)':''}`)},h('span',{className:'inline-flex items-center gap-1'},icon('payments',14),fullUsd==null?'-':text(`剩 ${money(remUsd)} / 满 ${money(fullUsd)}${isPrior?'（上轮）':''}`,`${money(remUsd)} / ${money(fullUsd)}${isPrior?' (prior)':''}`)))),h('span',{className:'pt-muted'},reset?new Date(reset).toLocaleString(env.options().language,{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'')));}))))),
        H&&opts.multiAccount&&h('section',{className:'pt-stack',style:{gap:12},'data-testid':'agy-accounts-overview'},
          h('div',{className:'pt-row',style:{minHeight:34}},
            h('h2',{className:'pt-section-title'},text(`账号管理与切换 (${accounts.length})`,`Accounts (${accounts.length})`)),
            h('div',{className:'pt-toolbar'},
              h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:busy,'data-testid':'agy-add-account',onClick:()=>{setError('');setAddOpen(true);}},icon('add',15),h('span',null,text('添加账号','Add account'))))),
          store?.vaultSupported===false&&store?.vaultReason&&h('div',{className:'pt-acct-warn-box',role:'status','data-testid':'agy-vault-unsupported'},icon('warning',15,{style:{flexShrink:0,marginTop:2,color:'var(--warning)'}}),h('span',null,store.vaultReason)),
          notice&&h('div',{className:'pt-acct-warn-box',role:'status','data-testid':'agy-switch-manual-restart'},icon('info',15,{style:{flexShrink:0,marginTop:2,color:'var(--primary)'}}),h('span',null,notice)),
          error&&h('div',{role:'alert',className:'text-error',style:{fontSize:12}},error),
          accounts.length>0&&h('div',{className:'pt-acct-toolbar'},
            h('div',{className:'pt-search',style:{minWidth:140,flex:'1 1 160px'}},icon('search',14),h('input',{type:'search',value:query,'aria-label':text('搜索账号、邮箱或备注…','Search accounts...'),placeholder:text('搜索账号、邮箱或备注…','Search accounts...'),onChange:e=>setQuery(e.target.value),'data-testid':'agy-account-search'})),
            h(Tabs,{value:tierFilter,onChange:setTierFilter,testId:'agy-account-tier-tabs',items:tierItems}),
            h('div',{className:'pt-acct-icon-seg','data-testid':'agy-account-view-toggle'},
              h('button',{type:'button',className:'pt-acct-icon-btn','aria-label':text('列表视图','List view'),'aria-pressed':viewMode==='list','data-testid':'agy-view-list',onClick:()=>{void env.change?.({accountViewMode:'list'});}},h(ListViewIcon)),
              h('button',{type:'button',className:'pt-acct-icon-btn','aria-label':text('卡片视图','Card view'),'aria-pressed':viewMode==='card','data-testid':'agy-view-card',onClick:()=>{void env.change?.({accountViewMode:'card'});}},h(CardViewIcon)))),
          accounts.length===0
            ?h('div',{className:'pt-card p-6 text-center pt-muted'},text('正在同步当前登录账号，你也可以点击右上角「添加账号」登录更多 Google 账号。','Waiting for active account sync, or click "Add account" to sign in another Google account.'))
            :viewMode==='list'
              ?h('div',{className:'pt-card pt-table-wrap'},
                  h('table',{className:'pt-acct-table','data-testid':'agy-accounts-table'},
                    h('colgroup',null,
                      canReorder&&h('col',{style:{width:24}}),
                      h('col',null),
                      h('col',{style:{width:214}}),
                      h('col',{style:{width:76}}),
                      h('col',{style:{width:186}})),
                    h('thead',null,h('tr',null,
                      canReorder&&h('th',{style:{padding:'9px 2px'}}),
                      h('th',null,text('账号','Account')),
                      h('th',null,quotaHeader),
                      h('th',null,text('最后使用','Last used')),
                      h('th',{style:{textAlign:'right'}},text('操作','Actions')))),
                    h('tbody',null,...filtered.map(acct=>{
                      const isActive=acct.id===activeAcct?.id,summary=H.summarizeAccountQuota(acct,now),editing=editingId===acct.id,lu=formatLastUsed(acct.lastUsedAtMs||acct.syncedAtMs),needsRelogin=!isActive&&acct.hasCredential===false;
                      return h('tr',{
                        key:acct.id,
                        draggable:canReorder,
                        onDragStart:()=>{if(canReorder)setDragId(acct.id);},
                        onDragOver:e=>{if(canReorder&&dragId&&dragId!==acct.id){e.preventDefault();setDragOverId(acct.id);}},
                        onDragLeave:()=>{if(dragOverId===acct.id)setDragOverId('');},
                        onDrop:e=>{e.preventDefault();void doDrop(acct.id);},
                        onDragEnd:()=>{setDragId('');setDragOverId('');},
                        'data-active':isActive?'true':undefined,
                        'data-disabled':acct.disabled?'true':undefined,
                        'data-drag-over':dragOverId===acct.id?'true':undefined,
                        'data-testid':`agy-account-row-${acct.id}`
                      },
                        canReorder&&h('td',{style:{padding:'9px 2px',textAlign:'center'}},h('span',{className:'pt-acct-grip',title:text('拖动排序','Drag to reorder')},h(GripIcon))),
                        h('td',null,
                          editing
                            ?h('form',{className:'pt-acct-edit-form',onSubmit:e=>{e.preventDefault();void doRename(acct.id);}},
                                h('input',{className:'pt-acct-input','data-inline':'true',type:'text',maxLength:40,placeholder:text('输入账号备注','Account alias'),value:editingAlias,onChange:e=>setEditingAlias(e.target.value),'data-testid':`agy-alias-input-${acct.id}`}),
                                h(Uy,{variant:'primary',size:'sm',type:'submit',disabled:busy,className:'pt-acct-edit-btn'},t('保存')),
                                h(Uy,{variant:'ghost',size:'sm',type:'button',className:'pt-acct-edit-btn',onClick:()=>setEditingId('')},t('取消')))
                            :h('div',{style:{display:'flex',alignItems:'center',gap:10,minWidth:0}},
                                h(AccountAvatar,{account:acct,size:'sm'}),
                                h('div',{style:{minWidth:0,flex:1}},
                                  h('div',{className:'pt-acct-cell-primary'},
                                    h('span',{className:'pt-acct-cell-name',title:displayAccountName(acct)},displayAccountName(acct)),
                                    h('span',{className:'pt-muted pt-acct-cell-email',title:acct.email},acct.email)),
                                  h('div',{className:'pt-acct-cell-badges'},
                                    h(PlanMiniBadge,{tier:acct.tier}),
                                    h(AliasTag,{alias:acct.alias}),
                                    isActive&&h('span',{className:'pt-acct-pill','data-tone':'active'},text('当前生效','Active')),
                                    needsRelogin&&h('span',{className:'pt-acct-pill','data-tone':'warning'},text('需重新登录','Re-login required')),
                                    acct.disabled&&h('span',{className:'pt-acct-pill','data-tone':'critical'},text('已禁用','Disabled')))))),
                        h('td',null,acct.disabled
                          ?h('div',{className:'pt-acct-quota-chip',style:{justifyContent:'center',color:'var(--muted-foreground)'}},icon('block',13),h('span',null,text('账号已禁用','Account disabled')))
                          :h('div',{className:'pt-acct-quota-chips'},...summary.groups.map(group=>{
                              const b=group.buckets.find(item=>item.window===winMode)||group.buckets[0];
                              const pct=b?.effectiveFraction==null?null:Math.round(b.effectiveFraction*100);
                              const cd=b&&!b.isReset?H.formatCompactCountdown(b.resetTimeMs,now):'';
                              const mismatchWin=b&&b.window!==winMode;
                              return h('div',{key:group.key,className:'pt-acct-quota-chip','data-tone':b?.tone||'ok'},
                                h('span',{className:'pt-acct-chip-fill',style:{width:`${pct??0}%`}}),
                                h('span',{className:'pt-acct-chip-label'},shortGroupName(group),mismatchWin&&h('span',{className:'pt-acct-win-tag'},b.window==='weekly'?text('周','7d'):'5h')),
                                h('span',{className:'pt-acct-chip-meta'},cd&&h('span',{className:'pt-muted'},cd),h('strong',{className:'tabular-nums'},pct==null?'-':`${pct}%`)));
                            }))),
                        h('td',null,isActive?h('span',{className:'pt-muted'},text('当前使用','Active')):lu==='-'?'-':h('div',null,h('div',null,lu.date),h('div',{className:'pt-muted',style:{fontSize:11}},lu.clock))),
                        h('td',{style:{textAlign:'right'}},h('div',{style:{display:'inline-flex',alignItems:'center',gap:1}},
                          !isActive&&!acct.disabled&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:needsRelogin?text('需先重新登录该账号','Re-login required'):text('切换到此账号','Switch to this account'),'aria-label':text('切换','Switch'),'data-testid':`agy-switch-account-${acct.id}`,onClick:()=>{setError('');if(needsRelogin){setAddOpen(true);return;}setSwitchTarget(acct);}},icon('compare_arrows',15)),
                          isActive&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy||!!busyAction,tooltip:text('刷新当前账号额度','Refresh current account quota'),'aria-label':text('刷新当前账号额度','Refresh current account quota'),'data-testid':`agy-refresh-quota-${acct.id}`,onClick:()=>{void doRefreshQuotas(acct.id);}},icon('refresh',14,{className:busyAction===`quota:${acct.id}`?'animate-spin':''})),
                          h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:text('编辑备注','Edit alias'),'aria-label':text('备注','Alias'),'data-testid':`agy-rename-account-${acct.id}`,onClick:()=>{setEditingId(acct.id);setEditingAlias(acct.alias||'');}},icon('edit',15)),
                          !isActive&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:acct.disabled?text('启用账号','Enable account'):text('禁用账号','Disable account'),'aria-label':acct.disabled?text('启用','Enable'):text('禁用','Disable'),'data-testid':`agy-toggle-account-${acct.id}`,onClick:()=>{void doToggleDisabled(acct);}},icon(acct.disabled?'check_circle':'block',15)),
                          !isActive&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:t('移除'),'aria-label':t('移除'),'data-testid':`agy-remove-account-${acct.id}`,onClick:()=>{void doRemove(acct.id);}},icon('delete',15)))));
                    }))),
                  !filtered.length&&h('div',{className:'p-6 text-center pt-muted'},text('没有匹配的账号','No matching accounts')))
              :h('div',{className:'pt-acct-cards','data-testid':'agy-accounts-cards'},
                  ...filtered.map(acct=>{
                    const isActive=acct.id===activeAcct?.id,summary=H.summarizeAccountQuota(acct,now),editing=editingId===acct.id,needsRelogin=!isActive&&acct.hasCredential===false;
                    return h('article',{
                      key:acct.id,
                      draggable:canReorder,
                      onDragStart:()=>{if(canReorder)setDragId(acct.id);},
                      onDragOver:e=>{if(canReorder&&dragId&&dragId!==acct.id){e.preventDefault();setDragOverId(acct.id);}},
                      onDragLeave:()=>{if(dragOverId===acct.id)setDragOverId('');},
                      onDrop:e=>{e.preventDefault();void doDrop(acct.id);},
                      onDragEnd:()=>{setDragId('');setDragOverId('');},
                      className:'pt-card pt-acct-card',
                      'data-active':isActive?'true':undefined,
                      'data-disabled':acct.disabled?'true':undefined,
                      'data-drag-over':dragOverId===acct.id?'true':undefined,
                      'data-testid':`agy-account-card-${acct.id}`
                    },
                      h('div',{className:'pt-acct-card-body'},
                        h('div',{className:'pt-acct-card-head-row'},
                          h('div',{style:{display:'flex',alignItems:'center',gap:10,minWidth:0,flex:1}},
                            canReorder&&h('span',{className:'pt-acct-grip',title:text('拖动排序','Drag to reorder')},h(GripIcon)),
                            h(AccountAvatar,{account:acct,size:'lg'}),
                            editing
                              ?h('form',{className:'pt-acct-edit-form',onSubmit:e=>{e.preventDefault();void doRename(acct.id);}},
                                  h('input',{className:'pt-acct-input','data-inline':'true',type:'text',maxLength:40,placeholder:text('输入账号备注','Account alias'),value:editingAlias,onChange:e=>setEditingAlias(e.target.value),'data-testid':`agy-alias-input-${acct.id}`}),
                                  h(Uy,{variant:'primary',size:'sm',type:'submit',disabled:busy,className:'pt-acct-edit-btn'},t('保存')),
                                  h(Uy,{variant:'ghost',size:'sm',type:'button',className:'pt-acct-edit-btn',onClick:()=>setEditingId('')},t('取消')))
                              :h('div',{style:{minWidth:0,flex:1}},
                                  h('div',{style:{display:'flex',alignItems:'center',gap:6,flexWrap:'nowrap',overflow:'hidden'}},
                                    h('strong',{style:{fontSize:14,fontWeight:600,flexShrink:0}},displayAccountName(acct)),
                                    h(PlanMiniBadge,{tier:acct.tier}),
                                    h(AliasTag,{alias:acct.alias}),
                                    isActive&&h('span',{className:'pt-acct-pill','data-tone':'active'},text('当前使用','Active')),
                                    needsRelogin&&h('span',{className:'pt-acct-pill','data-tone':'warning'},text('需重新登录','Re-login required')),
                                    acct.disabled&&h('span',{className:'pt-acct-pill','data-tone':'critical'},text('已禁用','Disabled'))),
                                  h('div',{className:'pt-muted pt-label',style:{marginTop:2}},acct.email))),
                          !editing&&h('div',{style:{display:'flex',alignItems:'center',gap:2,flexShrink:0}},
                            !isActive&&!acct.disabled&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:needsRelogin?text('需先重新登录该账号','Re-login required'):text('切换到此账号','Switch to this account'),'aria-label':needsRelogin?text('重新登录','Re-login'):text('切换','Switch'),'data-testid':`agy-switch-account-${acct.id}`,onClick:()=>{setError('');if(needsRelogin){setAddOpen(true);return;}setSwitchTarget(acct);}},icon('compare_arrows',15)),
                            isActive&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy||!!busyAction,tooltip:text('刷新当前账号额度','Refresh current account quota'),'aria-label':text('刷新当前账号额度','Refresh current account quota'),'data-testid':`agy-refresh-quota-${acct.id}`,onClick:()=>{void doRefreshQuotas(acct.id);}},icon('refresh',15,{className:busyAction===`quota:${acct.id}`?'animate-spin':''})),
                            h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:text('编辑备注','Edit alias'),'aria-label':text('备注','Alias'),'data-testid':`agy-rename-account-${acct.id}`,onClick:()=>{setEditingId(acct.id);setEditingAlias(acct.alias||'');}},icon('edit',15)),
                            !isActive&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:acct.disabled?text('启用账号','Enable account'):text('禁用账号','Disable account'),'aria-label':acct.disabled?text('启用','Enable'):text('禁用','Disable'),'data-testid':`agy-toggle-account-${acct.id}`,onClick:()=>{void doToggleDisabled(acct);}},icon(acct.disabled?'check_circle':'block',15)),
                            !isActive&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:t('移除'),'aria-label':t('移除'),'data-testid':`agy-remove-account-${acct.id}`,onClick:()=>{void doRemove(acct.id);}},icon('delete',15)))),
                        summary.groups.length>0&&h('div',{className:'pt-acct-card-quotas'},...summary.groups.map(group=>h('div',{key:group.key,className:'pt-acct-bucket-box'},
                          h('div',{style:{fontSize:12,fontWeight:600}},shortGroupName(group)),
                          ...group.buckets.map(b=>{
                            const pct=b.effectiveFraction==null?null:`${(b.effectiveFraction*100).toFixed(1)}%`;
                            const resetLabel=b.isReset?'':H.formatResetCountdown(b.resetTimeMs,now,lang);
                            return h('div',{key:b.bucketId,style:{display:'flex',flexDirection:'column',gap:4}},
                              h('div',{className:'pt-row',style:{fontSize:12}},
                                h('span',{className:'pt-muted'},t(b.window==='weekly'?'周限额':'5 小时限额')),
                                h('span',{className:'tabular-nums font-medium'},pct??'-')),
                              h('div',{className:'pt-bar',style:{height:5}},h('div',{className:'pt-fill',style:{width:`${Math.max(0,Math.min(1,b.effectiveFraction??0))*100}%`,background:bucketToneColor(b.tone)}})),
                              resetLabel&&h('div',{className:'pt-muted',style:{fontSize:11}},resetLabel));
                          })))),
                        !isActive&&acct.syncedAtMs&&h('div',{className:'pt-row pt-muted',style:{fontSize:11}},
                          h('span',null,`${text('更新于 ','Updated ')}${H.formatRelativeTime(acct.syncedAtMs,now,lang)}`))));
                  }),
                  !filtered.length&&h('div',{className:'pt-card p-6 text-center pt-muted'},text('没有匹配的账号','No matching accounts')))),
        h(SwitchConfirmModal,{target:switchTarget,active:activeAcct,runningTurn:!!env.isTurnRunning?.(),busy,error,onConfirm:()=>{void doSwitch();},onCancel:()=>{setSwitchTarget(null);setError('');}}),
        h(AddAccountModal,{open:addOpen,runningTurn:!!env.isTurnRunning?.(),busy,error,onSubmit:alias=>{void doAdd(alias);},onClose:()=>{setAddOpen(false);setError('');}}));
    }
    function Pricing({dashboard}){const [busy,setBusy]=R.useState(false),[error,setError]=R.useState(''),catalog=env.capabilities()?.models||[],models=new Map(),rates=dashboard?.pricing?.rates||[],rowId=label=>{const {id,effort}=D.modelIdentity(label),tier=/extra[\s-]*low/i.test(String(label||''))?'extra-low':effort;return tier&&rates.some(r=>r.model===`${id}-${tier}`)?{id:`${id}-${tier}`,effort:''}:{id,effort};};/* Tiers billed at their own price (Flash Low) get their own row. */for(const config of catalog){const {id,effort}=rowId(config.modelId||config.label);if(!models.has(id))models.set(id,new Set());if(effort)models.get(id).add(effort);}const usedIds=new Set((dashboard?.requests||[]).map(r=>rowId(r?.model).id).filter(Boolean));const defaultAntigravityIds=['gemini-4-carbon','gemini-4-neon','gemini-4-hydrogen','claude-opus-5-5','claude-sonnet-5-5'],all=(models.size||usedIds.size)?[...new Set([...models.keys(),...usedIds])]:rates.map(r=>r.model).filter(id=>defaultAntigravityIds.includes(id)),checkedAt=dashboard?.pricing?.checkedAt,isLive=dashboard?.pricing?.status==='live',syncNote=checkedAt?(isLive?`${text('官方同步于 ','Synced from Google ')}${Number.isFinite(Date.parse(checkedAt))?time(Date.parse(checkedAt)):checkedAt}`:text(`内置基准 (${checkedAt})`,`Built-in snapshot (${checkedAt})`)):'' ,refresh=async()=>{setBusy(true);setError('');try{await env.request('pricing.refresh');await env.loadDashboard(true);}catch(e){setError(e.message);}finally{setBusy(false);}};return h('div',{className:'pt-stack'},h('div',{className:'pt-row pt-muted'},h('span',null,t('每百万 Token 单价 (USD)'),syncNote&&h('span',{style:{marginLeft:8,fontSize:11,opacity:.8}},`(${syncNote})`)),h(Uy,{variant:'secondary',size:'sm',onClick:()=>{void refresh();},disabled:busy,'data-testid':'agy-price-refresh'},text(busy?'正在拉取…':'重新拉取价格',busy?'Fetching…':'Fetch prices again'))),error&&h('div',{role:'alert'},error),h('div',{className:'pt-card pt-table-wrap'},h('table',{className:'pt-table','data-testid':'agy-price-table'},h('thead',null,h('tr',null,...['模型','输入','输出','缓存读取',text('缓存写入','Cache write'),''].map((label,index)=>h('th',{key:index,className:index?'numeric':''},t(label))))),h('tbody',null,...all.map(id=>{const rate=rates.find(r=>r.model===id)||rates.find(r=>id.startsWith(r.model+'-')),active=rate?.until&&new Date().toISOString().slice(0,10)>=rate.until?rate.next:rate,efforts=[...(models.get(id)||[])].sort((a,b)=>['minimal','low','medium','high','xhigh','max'].indexOf(a)-['minimal','low','medium','high','xhigh','max'].indexOf(b)),isOrchestrator=!active&&/orchestrator/i.test(id);return h('tr',{key:id},h('td',null,h('div',{className:'pt-price-model'},id),h('div',{className:'pt-efforts'},...efforts.map(effort=>h('span',{key:effort,className:'pt-effort',title:text('思考深度','Reasoning effort')},({low:'Low',medium:'Medium',high:'High',xhigh:'XHigh',max:'Max',minimal:'Minimal',thinking:'Thinking'})[effort]||effort)))),isOrchestrator?h('td',{colSpan:5,className:'numeric pt-muted'},text('按实际规划 / 执行模型计价','Priced by underlying planner / execution model')):h(R.Fragment,null,...[active?.input,active?.output,active?.cache,active?.cacheWrite].map((value,index)=>h('td',{key:index,className:'numeric',title:index===3&&active?.cacheWriteTtl?text('5 分钟缓存写入','5-minute cache write'):undefined},value==null?'-':`$${value}`)),h('td',{className:'numeric'},rate?.source&&h('a',{href:rate.source,target:'_blank',rel:'noreferrer','aria-label':t('官方价格'),className:'text-muted-foreground hover:text-foreground'},icon('open_in_new')))));})))));}
    function About(){
      const project=env.project||{name:'Antigravity Max'},[busy,setBusy]=R.useState(false),[result,setResult]=R.useState(null),[installState,setInstallState]=R.useState({status:'idle'});
      const [copyStatus,setCopyStatus]=R.useState('');
      const prompt=result?.status==='available'&&result.upgradePrompt?text(result.upgradePrompt.zh,result.upgradePrompt.en):'';
      const copyPrompt=async()=>{
        try { await env.writeClipboardText(prompt); setCopyStatus(text('已复制，粘贴给 Agent 即可升级','Copied. Paste into your agent to upgrade.')); }
        catch { setCopyStatus(text('请手动复制下方指令','Select and copy the prompt below.')); }
      };
      const updating=['preparing','downloading','verifying','installing'].includes(installState.status);
      const poll=async()=>{try{setInstallState(await env.request('update.status'));}catch{}};
      R.useEffect(()=>{void poll();},[]);
      R.useEffect(()=>{if(!updating)return;const timer=setInterval(()=>{void poll();},1000);return()=>clearInterval(timer);},[updating]);
      const validUrl=url=>{try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}};
      const renderInlineMd=(src,prefix)=>{
        const nodes=[];
        const re=/`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
        let last=0,match,i=0;
        while((match=re.exec(src))){
          if(match.index>last)nodes.push(src.slice(last,match.index));
          if(match[1]!=null)nodes.push(h('code',{key:`${prefix}-c${i++}`},match[1]));
          else if(match[2]!=null)nodes.push(h('strong',{key:`${prefix}-b${i++}`},...renderInlineMd(match[2],`${prefix}-b${i}`)));
          else if(match[3]!=null){
            const href=match[4];
            if(validUrl(href))nodes.push(h('a',{key:`${prefix}-a${i++}`,href,target:'_blank',rel:'noopener noreferrer'},match[3]));
            else nodes.push(match[3]);
          }
          last=re.lastIndex;
        }
        if(last<src.length)nodes.push(src.slice(last));
        return nodes.length?nodes:[src];
      };
      const renderReleaseNotes=raw=>{
        const lines=String(raw||'').replace(/\r\n?/g,'\n').split('\n');
        const blocks=[];
        let listType=null,items=[],bIdx=0;
        const flushList=()=>{
          if(!listType||!items.length)return;
          const liEls=items.map((item,idx)=>h('li',{key:`li-${bIdx}-${idx}`},
            ...renderInlineMd(item.text,`li-${bIdx}-${idx}`),
            item.subs.length>0&&h('ul',{key:`sub-${bIdx}-${idx}`},...item.subs.map((sub,si)=>h('li',{key:`s-${bIdx}-${idx}-${si}`},...renderInlineMd(sub,`s-${bIdx}-${idx}-${si}`))))));
          blocks.push(h(listType,{key:`list-${bIdx++}`},...liEls));
          listType=null;items=[];
        };
        for(const line of lines){
          const trimmed=line.trim();
          if(!trimmed){flushList();continue;}
          if(/^---+$/.test(trimmed)){flushList();blocks.push(h('hr',{key:`hr-${bIdx++}`}));continue;}
          const head=trimmed.match(/^(#{1,4})\s+(.+)$/);
          if(head){
            flushList();
            blocks.push(h(head[1].length<=2?'h4':'h5',{key:`h-${bIdx++}`},...renderInlineMd(head[2],`h-${bIdx}`)));
            continue;
          }
          const ul=line.match(/^(\s*)[-*+]\s+(.+)$/);
          if(ul){
            const indent=ul[1].length;
            if(indent>=2&&listType&&items.length){items[items.length-1].subs.push(ul[2]);continue;}
            if(listType&&listType!=='ul')flushList();
            listType='ul';items.push({text:ul[2],subs:[]});
            continue;
          }
          const ol=line.match(/^(\s*)\d+\.\s+(.+)$/);
          if(ol){
            if(listType&&listType!=='ol')flushList();
            listType='ol';items.push({text:ol[2],subs:[]});
            continue;
          }
          flushList();
          blocks.push(h('p',{key:`p-${bIdx++}`},...renderInlineMd(trimmed,`p-${bIdx}`)));
        }
        flushList();
        return h('div',{className:'pt-release-notes','data-testid':'agy-release-notes-body'},...blocks);
      };
      const link=(url,label,testId)=>{const valid=validUrl(url);
        return valid?h(Uy,{variant:'ghost',size:'sm',asChild:true},h('a',{href:url,target:'_blank',rel:'noopener noreferrer','data-testid':testId},label)):
          h(Uy,{variant:'ghost',size:'sm',disabled:true,tooltip:text('尚未配置链接','Link not configured'),'data-testid':testId},label);};
      const check=async()=>{if(busy||updating)return null;setBusy(true);setResult(null);setCopyStatus('');setInstallState({status:'idle'});try{const res=await env.request('update.check');setResult(res);return res;}catch{const err={status:'error'};setResult(err);return err;}finally{setBusy(false);}};
      const install=async(target=result)=>{if(updating||busy||!target?.canInstall)return;setInstallState({status:'preparing',version:target.version});try{setInstallState(await env.request('update.install',{version:target.version}));}catch{setInstallState({status:'failed'});}};
      const autoUpdate=async()=>{
        if(updating||busy)return;
        if(result?.status==='available'&&result?.canInstall){await install(result);return;}
        const latest=await check();
        if(latest?.status==='available'&&latest?.canInstall){
          setInstallState({status:'preparing',version:latest.version});
          try{setInstallState(await env.request('update.install',{version:latest.version}));}catch{setInstallState({status:'failed'});}
        }
      };
      const progress={preparing:text('正在准备更新…','Preparing update…'),downloading:text('正在下载…','Downloading…'),verifying:text('正在校验…','Verifying…'),installing:text('正在安装…','Installing…'),completed:text('更新完成','Update installed'),'rolled-back':text('更新失败，已恢复旧版本','Update failed. Previous version restored.'),failed:text('更新失败，请稍后重试','Update failed. Try again later.')};
      const messages={unconfigured:text('尚未配置 GitHub 地址','GitHub URL not configured'),'invalid-config':text('请检查 GitHub 地址','Check the GitHub URL'),'no-release':text('仓库尚未公开或未发布正式版本','Repository unavailable or no stable release'),current:text('已是最新版本','Up to date'),available:text(`发现新版本 ${result?.version||''}`,`Version ${result?.version||''} available`),'rate-limited':text('检查次数过多，请稍后重试','Too many checks. Try again later.'),'unsupported-release':text('暂不支持此版本信息','Unsupported release information'),error:text('检查失败，请稍后重试','Check failed. Try again later.')};
      const versionLabel=env.version?`v${String(env.version).replace(/^v/,'')}`:'-';
      const projectLink=validUrl(project.githubUrl)?h('a',{href:project.githubUrl,target:'_blank',rel:'noopener noreferrer','data-testid':'agy-project-link',title:text('在 GitHub 查看项目','View project on GitHub'),className:'inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline rounded-sm focus-visible:outline-2 outline-ring',style:{fontSize:'12px'}},project.name,icon('open_in_new',13,{'aria-hidden':true})):h('span',{'data-testid':'agy-project-name',className:'text-muted-foreground',style:{fontSize:'12px'}},project.name);
      const showAutoBtn=!(result?.status==='available'&&!result?.canInstall);
      return section(text('版本更新','Updates'),h(TP,null,
        h(UP,{label:text('当前版本','Current version'),description:text('当前正在运行的插件版本。','Currently running plugin version.'),'data-testid':'agy-setting-row-project',rightElement:h('div',{className:'pt-about-links'},projectLink,h('span',{'data-testid':'agy-about-version',className:'font-medium tabular-nums'},versionLabel))}),
        h(UP,{label:text('在线更新','Online update'),description:text('检查最新版本，或点击「自动更新」自动下载、校验并完成更新。','Check for the latest release, or click Auto update to download, verify, and install automatically.'),'data-testid':'agy-setting-row-updates',rightElement:h('div',{className:'pt-about-links'},h(Uy,{variant:'secondary',size:'sm',onClick:()=>{void check();},disabled:busy||updating,'data-testid':'agy-check-update'},text(busy?'正在检查…':'检查更新',busy?'Checking…':'Check for updates')),showAutoBtn&&h(Uy,{variant:'primary',size:'sm',onClick:()=>{void autoUpdate();},disabled:busy||updating,'data-testid':'agy-auto-update'},text(updating?'正在更新…':'自动更新',updating?'Updating…':'Auto update')))}),
        result&&h('div',{className:'pt-update-status',role:'status','data-testid':'agy-update-status'},h('span',null,messages[result.status]||messages.error),result.status==='available'&&h(R.Fragment,null,result.canInstall&&h(Uy,{variant:'primary',size:'sm',onClick:()=>{void install(result);},disabled:updating||busy,'data-testid':'agy-install-update'},text(updating?'正在更新…':'立即更新',updating?'Updating…':'Install update')),link(result.releaseUrl,text('打开下载页','Open download page'),'agy-update-download'))),
        prompt&&h('div',{className:'pt-stack'},
          h('div',{className:'pt-about-links'},h(Uy,{type:'button',variant:'secondary',size:'sm',onClick:copyPrompt,'data-testid':'agy-copy-upgrade-prompt'},text('复制升级指令给 Agent','Copy upgrade prompt for your agent')),
            copyStatus&&h('span',{role:'status'},copyStatus)),
          h('p',{'data-testid':'agy-upgrade-prompt',style:{margin:0,userSelect:'text',overflowWrap:'anywhere'}},prompt)),
        installState.status!=='idle'&&h('div',{className:'pt-update-status',role:'status','data-testid':'agy-install-status'},progress[installState.status]||''),
        result?.status==='available'&&result.notes&&h(k0,{trigger:text('更新说明','Release notes'),defaultExpanded:false,dataTestId:'agy-update-notes'},renderReleaseNotes(result.notes))));
    }
    function NetworkProxySection({options,toggle}){
      const status=env.proxyStatus?.()||null;
      const parseParts=raw=>{
        const trimmed=String(raw||'').trim();
        if(!trimmed)return{protocol:'http:',host:'',port:'',auth:''};
        try{
          const u=new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)?trimmed:`http://${trimmed}`);
          const protocol=u.protocol==='socks5:'||u.protocol==='socks5h:'?'socks5:':u.protocol==='https:'?'https:':'http:';
          const auth=u.username?`${u.username}${u.password?`:${u.password}`:''}@`:'';
          const host=u.hostname.replace(/^\[|\]$/g,'');
          return{protocol,host,port:u.port||'',auth};
        }catch{
          return{protocol:'http:',host:trimmed,port:'',auth:''};
        }
      };
      const initialParts=parseParts(options.proxyUrl);
      const [protocolDraft,setProtocolDraft]=R.useState(()=>initialParts.protocol);
      const [hostDraft,setHostDraft]=R.useState(()=>initialParts.host);
      const [portDraft,setPortDraft]=R.useState(()=>initialParts.port);
      const [authDraft,setAuthDraft]=R.useState(()=>initialParts.auth);
      const [bypassDraft,setBypassDraft]=R.useState(()=>options.proxyBypass||'localhost,127.0.0.1,::1,[::1]');
      const [testing,setTesting]=R.useState(false);
      const [saving,setSaving]=R.useState(false);
      const [relaunching,setRelaunching]=R.useState(false);
      const [feedback,setFeedback]=R.useState(null);
      const [confirmRunning,setConfirmRunning]=R.useState(false);
      R.useEffect(()=>{void env.loadProxyStatus?.().catch(()=>{});},[]);
      R.useEffect(()=>{
        const next=parseParts(options.proxyUrl);
        setProtocolDraft(next.protocol);setHostDraft(next.host);setPortDraft(next.port);setAuthDraft(next.auth);
      },[options.proxyUrl]);
      R.useEffect(()=>{setBypassDraft(options.proxyBypass||'localhost,127.0.0.1,::1,[::1]');},[options.proxyBypass]);
      const composeUrl=()=>{
        const host=String(hostDraft||'').trim().replace(/^\[|\]$/g,'');
        const portText=String(portDraft||'').trim();
        if(!host&&!portText)return{url:'',error:''};
        if(!host)return{url:'',error:text('请填写代理主机或 IP 地址','Enter a proxy host or IP address.')};
        if(/[\s'"`\\;$|&<>\/]/.test(host))return{url:'',error:text('主机或 IP 格式无效','Invalid proxy host or IP address.')};
        if(!portText)return{url:'',error:text('请填写代理端口','Enter a proxy port.')};
        if(!/^\d{1,5}$/.test(portText))return{url:'',error:text('端口需为 1 到 65535 之间的数字','Port must be a number between 1 and 65535.')};
        const portNum=Number(portText);
        if(portNum<1||portNum>65535)return{url:'',error:text('端口需为 1 到 65535 之间的数字','Port must be a number between 1 and 65535.')};
        const formattedHost=host.includes(':')?`[${host}]`:host;
        return{url:`${protocolDraft}//${authDraft}${formattedHost}:${portNum}`,error:''};
      };
      const composed=composeUrl();
      const cleanUrl=composed.url;
      const cleanBypass=String(bypassDraft||'').trim()||'localhost,127.0.0.1,::1,[::1]';
      const dirty=cleanUrl!==(options.proxyUrl||'')||cleanBypass!==(options.proxyBypass||'localhost,127.0.0.1,::1,[::1]');
      const handleHostChange=raw=>{
        setFeedback(null);
        const val=String(raw||'');
        const trimmed=val.trim();
        if(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)||(/^[^:\s/]+:\d{1,5}$/.test(trimmed))){
          const parsed=parseParts(trimmed);
          if(parsed.host){
            setProtocolDraft(parsed.protocol);
            setHostDraft(parsed.host);
            if(parsed.port)setPortDraft(parsed.port);
            setAuthDraft(parsed.auth);
            return;
          }
        }
        setHostDraft(val);
      };
      const handlePortChange=raw=>{
        setFeedback(null);
        setPortDraft(String(raw||'').replace(/[^\d]/g,'').slice(0,5));
      };
      const saveDraft=async(extra={})=>{
        const built=composeUrl();
        if(built.error){setFeedback({tone:'error',text:built.error});return false;}
        const nextUrl=built.url;
        const nextBypass=String(bypassDraft||'').trim()||'localhost,127.0.0.1,::1,[::1]';
        setSaving(true);setFeedback(null);setConfirmRunning(false);
        try{
          await env.change({proxyUrl:nextUrl,proxyBypass:nextBypass,...extra});
          const err=env.settingsError?.();
          if(err){setFeedback({tone:'error',text:err});return false;}
          setFeedback({tone:'ok',text:text('代理配置已保存，重启 Antigravity 后生效','Proxy settings saved. Relaunch Antigravity to apply.')});
          return true;
        }finally{setSaving(false);}
      };
      const runTest=async()=>{
        const built=composeUrl();
        if(built.error||!built.url){setFeedback({tone:'error',text:built.error||text('请先填写代理主机与端口','Enter a proxy host and port first.')});return;}
        setTesting(true);setFeedback(null);
        try{
          const res=await env.testProxy?.(built.url);
          if(res?.ok){
            setFeedback({tone:'ok',text:text(`连接成功（${res.latencyMs??0} ms，已通过代理连通 Google API）`,`Connected (${res.latencyMs??0} ms, reached Google API via proxy)`)});
          }else{
            setFeedback({tone:'error',text:res?.message||res?.error||text('代理测试失败','Proxy test failed')});
          }
        }catch(e){
          setFeedback({tone:'error',text:e.message||text('代理测试失败','Proxy test failed')});
        }finally{setTesting(false);}
      };
      const runRelaunch=async({force=false,saveFirst=false}={})=>{
        if(relaunching)return;
        if(saveFirst&&(dirty||!options.proxyEnabled)){
          const built=composeUrl();
          if(built.error||!built.url){setFeedback({tone:'error',text:built.error||text('请先填写有效的代理主机与端口','Enter a valid proxy host and port first.')});return;}
          const saved=await saveDraft({proxyEnabled:true});
          if(!saved)return;
        }
        if(!force&&env.isTurnRunning?.()&&!confirmRunning){
          setConfirmRunning(true);
          setFeedback({tone:'warning',text:text('当前会话仍有任务正在运行，重启会中断本轮生成。','A conversation turn is still running. Relaunching will interrupt generation.'),allowForce:false,confirmTurn:true});
          return;
        }
        setConfirmRunning(false);
        setRelaunching(true);
        setFeedback(null);
        try{
          const res=await env.relaunchWithProxy?.({force});
          if(res?.portUnreachable){
            setFeedback({tone:'warning',text:res.message||res.error||text('代理端口当前未监听，请先启动代理软件','Proxy port is not listening. Start your proxy app first.'),allowForce:true});
          }else if(res?.ok&&res?.relaunching){
            setFeedback({tone:'ok',text:text('正在重启 Antigravity…','Relaunching Antigravity…')});
          }else{
            setFeedback({tone:'error',text:res?.message||res?.error||text('重启失败，请稍后重试','Failed to relaunch.')});
          }
        }catch(e){
          setFeedback({tone:'error',text:e.message||text('重启失败，请稍后重试','Failed to relaunch.')});
        }finally{setRelaunching(false);}
      };
      const showStatus=Boolean(options.proxyEnabled||status?.mismatch);
      const statusState=status?.reason==='active'?'active':status?.mismatch?'mismatch':'idle';
      const statusText=status?.reason==='active'
        ?text(`当前窗口已通过代理运行（${status.activeDisplayUrl}${status.activeForceHttp1?' / HTTP/1.1':''}）`,`Active in this window (${status.activeDisplayUrl}${status.activeForceHttp1?' / HTTP/1.1':''})`)
        :status?.reason==='needs-disable'
          ?text('已关闭独立代理，当前窗口仍在使用旧代理，需重启恢复直连','Proxy disabled; this window still uses the previous proxy until relaunched')
          :status?.reason==='config-changed'
            ?text('代理配置已修改，需重启 Antigravity 生效','Proxy settings changed; relaunch Antigravity to apply')
            :status?.reason==='not-applied'
              ?text(`当前窗口尚未启用代理（${status.configuredDisplayUrl}），重启后生效`,`Not active in this window (${status.configuredDisplayUrl}); relaunch to enable`)
              :text('请选择协议并填写主机与端口，测试通过后重启生效','Select protocol and enter host & port, then test and relaunch');
      const displayComposed=cleanUrl?cleanUrl.replace(/\/\/[^@]+@/,'//***@'):'';
      return settingsSection(text('网络代理','Network proxy'),h(TP,null,
        h(UP,{label:text('启用独立代理（免 TUN）','Application proxy (no TUN)'),description:text('默认关闭。Antigravity 2.39+ 在 macOS/Windows 已自动读取系统代理；仅不想开系统代理或需单独指定代理时开启，不修改客户端文件，通过重启为当前窗口注入代理参数与环境变量。','Disabled by default. Antigravity 2.39+ reads the macOS/Windows system proxy automatically; enable only for a per-app proxy. Injects proxy args and env on relaunch without patching client files.'),descriptionId:'agy-setting-description-proxyEnabled','data-testid':'agy-setting-row-proxyEnabled',rightElement:h(XP,{checked:!!options.proxyEnabled,onCheckedChange:value=>{setFeedback(null);setConfirmRunning(false);void env.change({proxyEnabled:value});},'aria-label':text('启用独立代理（免 TUN）','Application proxy (no TUN)'),'aria-describedby':'agy-setting-description-proxyEnabled','data-testid':'agy-setting-proxyEnabled'})}),
        showStatus&&h('div',{className:'pt-proxy-banner','data-state':statusState,'data-testid':'agy-proxy-status-bar'},
          h('div',{style:{display:'flex',alignItems:'center',gap:8,minWidth:0,flex:1}},
            h('span',{className:'pt-proxy-dot','data-state':statusState}),
            h('span',{style:{lineHeight:1.45,wordBreak:'break-word'}},statusText)),
          status?.mismatch&&status?.canRelaunch!==false&&!options.proxyEnabled&&h(Uy,{variant:'primary',size:'sm',type:'button',disabled:relaunching,'data-testid':'agy-proxy-restore-direct-btn',onClick:()=>{void runRelaunch({force:true,saveFirst:false});}},relaunching?text('正在重启…','Relaunching…'):text('立即重启恢复','Relaunch to restore'))),
        options.proxyEnabled&&h('div',{className:'pt-proxy-fields'},
          h('div',{className:'pt-proxy-field'},
            h('div',{className:'pt-proxy-field-head'},
              h('span',{style:{fontSize:13,color:'var(--foreground)'}},text('代理服务器','Proxy server')),
              h('span',{className:'pt-muted tabular-nums'},displayComposed||text('协议 / 主机或 IP / 端口','Protocol / Host or IP / Port'))),
            h('div',{className:'pt-proxy-grid'},
              h(Select,{value:protocolDraft,onChange:protocol=>{setProtocolDraft(protocol);setFeedback(null);},label:text('代理协议','Protocol'),testId:'agy-proxy-protocol-select',items:[['http:','HTTP'],['socks5:','SOCKS5'],['https:','HTTPS']]}),
              h('input',{className:'pt-acct-input',type:'text',maxLength:200,'aria-label':text('代理主机或 IP','Proxy host or IP'),placeholder:'127.0.0.1',value:hostDraft,onChange:e=>handleHostChange(e.target.value),'data-testid':'agy-proxy-host-input'}),
              h('input',{className:'pt-acct-input tabular-nums',type:'text',inputMode:'numeric',maxLength:5,'aria-label':text('代理端口','Proxy port'),placeholder:'7897',value:portDraft,onChange:e=>handlePortChange(e.target.value),'data-testid':'agy-proxy-port-input'}))),
          h('label',{className:'pt-proxy-field'},
            h('div',{className:'pt-proxy-field-head'},
              h('span',{style:{fontSize:13,color:'var(--foreground)'}},text('不走代理的地址（NO_PROXY）','Bypass list (NO_PROXY)')),
              h('span',{className:'pt-muted'},text('会自动保留 localhost、127.0.0.1、::1、[ ::1 ]'.replace('[ ::1 ]','[::1]'),'Always keeps localhost, 127.0.0.1, ::1, [::1]'))),
            h('input',{className:'pt-acct-input',type:'text',maxLength:512,placeholder:'localhost,127.0.0.1,::1,[::1],192.168.0.0/16',value:bypassDraft,onChange:e=>{setBypassDraft(e.target.value);setFeedback(null);},'data-testid':'agy-proxy-bypass-input'})),
          h('div',{className:'pt-proxy-actions'},
            h('div',{style:{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}},
              h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:testing||saving||relaunching||!cleanUrl,'data-testid':'agy-proxy-test-btn',onClick:()=>{void runTest();}},testing?text('测试中…','Testing…'):text('测试连通性','Test connection')),
              h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:saving||relaunching||!dirty||Boolean(composed.error),'data-testid':'agy-proxy-save-btn',onClick:()=>{void saveDraft();}},saving?text('保存中…','Saving…'):text('保存设置','Save'))),
            status?.canRelaunch!==false&&h(Uy,{variant:'primary',size:'sm',type:'button',disabled:saving||relaunching||!cleanUrl,'data-testid':'agy-proxy-apply-btn',onClick:()=>{void runRelaunch({force:false,saveFirst:true});}},relaunching?text('正在重启…','Relaunching…'):dirty?text('保存并重启生效','Save & relaunch'):text('立即重启生效','Relaunch to apply')))),
        feedback&&h('div',{style:{padding:'0 14px 12px'}},
          h('div',{className:'pt-proxy-feedback','data-tone':feedback.tone,role:feedback.tone==='error'?'alert':'status','data-testid':'agy-proxy-feedback'},
            h('span',{style:{flex:1,minWidth:0}},feedback.text),
            feedback.allowForce&&h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:relaunching,'data-testid':'agy-proxy-force-relaunch-btn',onClick:()=>{void runRelaunch({force:true,saveFirst:false});}},text('仍要重启','Relaunch anyway')),
            feedback.confirmTurn&&h(Uy,{variant:'primary',size:'sm',type:'button',disabled:relaunching,'data-testid':'agy-proxy-confirm-turn-btn',onClick:()=>{void runRelaunch({force:false,saveFirst:false});}},text('仍要重启','Relaunch anyway')))),
        options.proxyEnabled&&toggle('proxyForceHttp1',text('强制 HTTP/1.1（缓解 EOF）','Force HTTP/1.1 (mitigate EOF)'),text('给后端注入 GODEBUG=http2client=0，禁用 Go HTTP/2 长连接复用，缓解停顿后的 Post: EOF 断连。','Inject GODEBUG=http2client=0 to disable Go HTTP/2 connection reuse and mitigate idle Post: EOF drops.'))));
    }
    const prismPanels = globalThis.__agyCreatePrismPanels?.({
      R, h, env, t, text, section: settingsSection, card, Select, Uy, TP, UP, XP, icon,
      capabilities: { omni: false, archive: false }
    });
    const PAGE_TAB_KEYS=['overview','memory','search','diagnostics','requests','errors','quota','pricing','modules','settings'];
    const SETTINGS_CAT_KEYS=[
      '','modules','telemetry','telemetry:bar','telemetry:cache',
      'chat-flow','chat-flow:composer','chat-flow:efficiency',
      'workspace-nav','workspace-nav:sidebar','workspace-nav:files',
      'i18n','memory-guard','optics','live-burn','proxy','ssh-remote','agy-fast','__system__',
      'sidebar','workbench','context','accounts','beta','updates'
    ];
    const FALLBACK_MODULES_META=[
      {id:'telemetry',category:'core-pack',displayName:{'zh-CN':'统计与额度','zh-TW':'統計與額度',en:'Telemetry & Quota'},description:{'zh-CN':'上下文圆环、首字延迟 TTFT、纯流式 tok/s 速度码表、周美金预估与 53 周看板。',en:'Context ring, TTFT, decode tok/s dial, weekly USD estimates, and 53-week dashboard.'}},
      {id:'chat-flow',category:'core-pack',displayName:{'zh-CN':'对话交互增强','zh-TW':'對話互動增強',en:'Chat Flow Enhancements'},description:{'zh-CN':'原位改消息、分支会话、行内图片胶囊、排队拖拽、/btw 子树与 /goal 栏。',en:'In-place edit, branching, inline image chips, queue reorder, /btw tree, and /goal bar.'}},
      {id:'workspace-nav',category:'core-pack',displayName:{'zh-CN':'工作区与会话导航','zh-TW':'工作區與會話導覽',en:'Workspace & Navigation'},description:{'zh-CN':'右侧文件树、Git 状态胶囊、会话全文搜索、项目置顶与运行铃铛。',en:'File Tree, Git pill, full-text search, project pinning, and active bell.'}},
      {id:'i18n',category:'core-pack',displayName:{'zh-CN':'多语言与市场汉化','zh-TW':'多語言與市場漢化',en:'Localization & Marketplace i18n'},description:{'zh-CN':'客户端常用原生菜单简繁粤英日韩本地化、Swarm 面板汉化与插件市场自动翻译。',en:'Multilingual UI menus, Swarm board localization, and Marketplace catalog translation.'}},
      {id:'memory-guard',category:'core-pack',displayName:{'zh-CN':'内存加速与守护','zh-TW':'記憶體加速與守護',en:'Memory Booster & Guard'},description:{'zh-CN':'输入框下方内存胶囊、孤儿进程安全清理、闲置数据库 WAL 归并与省电降帧。',en:'Under-composer memory pill, orphan-process reaper, idle SQLite WAL checkpointing, and eco mode.'}},
      {id:'optics',category:'optional-pack',displayName:{'zh-CN':'主题','zh-TW':'主題',en:'Themes'},description:{'zh-CN':'4 款精选深浅双模高定主题与自定义高清壁纸引擎，支持智能图片取色并一键换装全局毛玻璃外观。','zh-TW':'4 款精選深淺雙模高定主題與自訂高清壁紙引擎，支援智慧圖片取色並一鍵換裝全域毛玻璃外觀。',en:'Curated light/dark adaptive themes and custom HD wallpaper engine with automatic palette extraction.'}},
      {id:'live-burn',category:'optional-pack',displayName:{'zh-CN':'更牛逼的消耗量','zh-TW':'更牛逼的消耗量',en:'Live Burn Meter'},description:{'zh-CN':'在概览 3 张核心卡片上实时叠加流式估算、单笔精确结算与赛博暴击粒子动效，支持后台会话与子智能体亚秒入账。','zh-TW':'在概覽 3 張核心卡片上即時疊加串流估算、單筆精確結算與賽博暴擊粒子動效，支援背景會話與子智能體亞秒入帳。',en:'Real-time streaming estimates, per-request exact settlement, cyber spark effects, and sub-second background/subagent sync on Overview KPI cards.'}},
      {id:'proxy',category:'optional-pack',displayName:{'zh-CN':'免 TUN 独立代理','zh-TW':'免 TUN 獨立代理',en:'Standalone Proxy (No-TUN)'},description:{'zh-CN':'Antigravity 2.39+ 在 macOS/Windows 已自动读取系统代理；仅需单独指定代理、使用 Linux/旧版，或用连通性探测与 HTTP/1.1 防 EOF 断连时安装。','zh-TW':'Antigravity 2.39+ 在 macOS/Windows 已自動讀取系統代理；僅需單獨指定代理、使用 Linux/舊版，或用連通性探測與 HTTP/1.1 防 EOF 斷連時安裝。',en:'Antigravity 2.39+ reads the macOS/Windows system proxy automatically. Install only for a per-app proxy, Linux/older versions, connectivity checks, or HTTP/1.1 anti-EOF fallback.'}},
      {id:'ssh-remote',category:'optional-pack',displayName:{'zh-CN':'顶栏服务器标签页','zh-TW':'頂欄伺服器分頁',en:'Top-Bar SSH Server Tabs'},description:{'zh-CN':'在顶栏展示本机与多台 SSH 服务器标签页，同坐标秒切窗口、关闭标签后台续跑。',en:'Top-bar tabs for local and SSH windows with same-bounds switching and background continuation.'}},
      {id:'agy-fast',category:'optional-pack',displayName:{'zh-CN':'agy-fast 托管版','zh-TW':'agy-fast 託管版',en:'Managed agy-fast'},description:{'zh-CN':'由 Max 代为安装和更新 agy-fast，你自己装的 agy-fast 不受影响。',en:'Max installs and updates agy-fast for you; your own agy-fast install is left alone.'}}
    ];
    // Settings sections and drawer keys follow the plugins the host lists, so a new plugin needs no entry here.
    const moduleIds=()=>[...new Set([...FALLBACK_MODULES_META.map(m=>m.id),...(env.modules?.()||[]).map(m=>m.id)])];
    const savedUiKeys=new Map();
    const readSavedUiKey=(key,validList,fallback)=>{
      if(savedUiKeys.has(key)){
        const mem=savedUiKeys.get(key);
        if(validList.includes(mem))return mem;
      }
      try{
        const stored=globalThis.localStorage?.getItem?.(key);
        if(stored&&validList.includes(stored)){
          savedUiKeys.set(key,stored);
          return stored;
        }
      }catch{}
      return fallback;
    };
    const writeSavedUiKey=(key,val)=>{
      const clean=String(val||'');
      savedUiKeys.set(key,clean);
      try{globalThis.localStorage?.setItem?.(key,clean);}catch{}
    };
    function applySettingsSearchDom(container, rawQuery, filterOpts = {}) {
      if (!container || typeof container.querySelectorAll !== 'function') return null;
      for (const hiddenEl of container.querySelectorAll('[data-agy-search-hidden="1"]')) {
        hiddenEl.removeAttribute?.('data-agy-search-hidden');
      }
      const onlyModified = Boolean(filterOpts?.onlyModified);
      const modifiedKeys = filterOpts?.modifiedKeys instanceof Set ? filterOpts.modifiedKeys : null;
      const tokens = String(rawQuery || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (!tokens.length && !onlyModified) return null;
      const matchesText = raw => {
        if (!tokens.length) return true;
        const hay = String(raw || '').toLowerCase();
        return tokens.every(tok => hay.includes(tok));
      };
      const extractRowKeys = el => {
        const keys = [];
        const selfId = String(el.getAttribute?.('data-testid') || '');
        if (selfId.startsWith('agy-setting-row-')) keys.push(selfId.slice('agy-setting-row-'.length));
        for (const sub of el.querySelectorAll?.('[data-testid^="agy-setting-row-"]') || []) {
          const sid = String(sub.getAttribute?.('data-testid') || '');
          if (sid.startsWith('agy-setting-row-')) keys.push(sid.slice('agy-setting-row-'.length));
        }
        return keys;
      };
      let matches = 0;
      const targets = [
        ...container.querySelectorAll('[data-agy-settings-section]'),
        ...[...(container.querySelectorAll('.pt-card') || [])].filter(el => !el.closest?.('[data-agy-settings-section]'))
      ];
      for (const secEl of targets) {
        const secTitle = secEl.getAttribute?.('data-agy-settings-section') || '';
        const secTitleMatches = tokens.length > 0 && Boolean(secTitle) && matchesText(secTitle);
        const cardEl = secEl.querySelector?.('.agy-card') || null;
        const rowEls = cardEl ? [...(cardEl.children || [])] : [];
        const hasNamedRows = rowEls.some(el => extractRowKeys(el).length > 0);
        if (hasNamedRows) {
          let visibleRows = 0;
          for (const rowEl of rowEls) {
            const keys = extractRowKeys(rowEl);
            const modOk = !onlyModified || keys.some(k => modifiedKeys?.has(k));
            const rowId = String(rowEl.getAttribute?.('data-testid') || '');
            const rowText = `${rowEl.textContent || ''} ${rowId.replace(/^agy-setting-row-/, '')}`;
            const textOk = !tokens.length || secTitleMatches || matchesText(rowText);
            if (modOk && textOk) {
              visibleRows++;
            } else {
              rowEl.setAttribute?.('data-agy-search-hidden', '1');
            }
          }
          if (visibleRows > 0) matches += visibleRows;
          else secEl.setAttribute?.('data-agy-search-hidden', '1');
        } else if (!onlyModified && (secTitleMatches || matchesText(secEl.textContent || ''))) {
          matches += 1;
        } else {
          secEl.setAttribute?.('data-agy-search-hidden', '1');
        }
      }
      for (const modWrap of container.querySelectorAll?.('[data-agy-mod-group]') || []) {
        const secs = [...(modWrap.querySelectorAll?.('[data-agy-settings-section]') || [])];
        if (secs.length && secs.every(s => s.getAttribute?.('data-agy-search-hidden') === '1')) {
          modWrap.setAttribute?.('data-agy-search-hidden', '1');
        }
      }
      return matches;
    }
    function countCategoryMatches(container) {
      if (!container || typeof container.querySelectorAll !== 'function') return null;
      const counts = {};
      for (const group of container.querySelectorAll('[data-agy-cat-group]')) {
        const key = group.getAttribute?.('data-agy-cat-group') || '';
        if (!key) continue;
        let hit = 0;
        for (const sec of group.querySelectorAll?.('[data-agy-settings-section]') || []) {
          if (sec.getAttribute?.('data-agy-search-hidden') === '1') continue;
          const rows = sec.querySelectorAll?.('[data-testid^="agy-setting-row-"]') || [];
          if (rows.length) {
            for (const row of rows) {
              if (row.getAttribute?.('data-agy-search-hidden') !== '1') hit++;
            }
          } else {
            hit++;
          }
        }
        if (hit > 0) counts[key] = (counts[key] || 0) + hit;
      }
      return counts;
    }
    // Settings callbacks may use Hooks, so React mounts each group separately.
    function SettingsGroupBody({renderGroup}){
      return renderGroup();
    }

    function Settings({preferModulesDefault=false,jumpCategory=null}={}){
      const options=env.options(),[riskOpen,setRiskOpen]=R.useState(false);
      const [drawerKey,setDrawerKeyState]=R.useState(()=>{
        const saved=readSavedUiKey('agy-max:settings-cat',[...SETTINGS_CAT_KEYS,...moduleIds()],'');
        return saved==='modules'?'':saved;
      });
      const [searchQuery,setSearchQuery]=R.useState('');
      const [searchMatches,setSearchMatches]=R.useState(null);
      const [confirmReset,setConfirmReset]=R.useState(false);
      const [_unusedCounts,setCategoryCounts]=R.useState(null);
      const [onlyModified,setOnlyModified]=R.useState(false);
      const sectionsRef=R.useRef?R.useRef(null):{current:null};
      const resetTimerRef=R.useRef?R.useRef(null):{current:null};
      const clearResetTimer=()=>{
        if(resetTimerRef.current){
          if(typeof clearTimeout==='function')clearTimeout(resetTimerRef.current);
          resetTimerRef.current=null;
        }
      };
      const disarmReset=()=>{clearResetTimer();setConfirmReset(false);};
      const setDrawerKey=next=>{
        disarmReset();
        const clean=String(next||'');
        if(clean){if(searchQuery)setSearchQuery('');if(onlyModified)setOnlyModified(false);}
        setDrawerKeyState(clean);
        writeSavedUiKey('agy-max:settings-cat',clean||'modules');
      };
      if(R.useEffect){
        R.useEffect(()=>{
          if(jumpCategory?.seq){
            const nextCat=jumpCategory.category==='modules'?'':String(jumpCategory.category||'');
            setOnlyModified(false);
            setSearchQuery('');
            setDrawerKeyState(nextCat);
            writeSavedUiKey('agy-max:settings-cat',nextCat||'modules');
          }
        },[jumpCategory?.seq]);
      }

      const resolveDrawerTarget=raw=>{
        const key=String(raw||'').trim();
        if(!key||key==='modules')return {modId:'',sub:''};
        if(key.includes(':')){
          const [mId,sId]=key.split(':');
          return {modId:mId,sub:sId||''};
        }
        if([...moduleIds(),'__system__'].includes(key)){
          if(key==='optics'&&!hasMod('optics')){
            return hasMod('i18n')?{modId:'i18n',sub:''}:hasMod('chat-flow')?{modId:'chat-flow',sub:'composer'}:{modId:'__system__',sub:''};
          }
          return {modId:key,sub:''};
        }
        if(key==='sidebar')return hasMod('workspace-nav')?{modId:'workspace-nav',sub:'sidebar'}:{modId:'chat-flow',sub:'efficiency'};
        if(key==='workbench')return hasMod('chat-flow')?{modId:'chat-flow',sub:'composer'}:{modId:'workspace-nav',sub:'files'};
        if(key==='context')return hasMod('telemetry')?{modId:'telemetry',sub:'cache'}:{modId:'chat-flow',sub:'efficiency'};
        if(key==='accounts')return hasMod('proxy')?{modId:'proxy',sub:''}:{modId:'ssh-remote',sub:''};
        if(key==='beta'||key==='updates')return {modId:'__system__',sub:''};
        return {modId:'',sub:''};
      };

      const resolvedTarget=resolveDrawerTarget(drawerKey);
      const isModAvailable=id=>id==='__system__'||hasMod(id);
      const activeDrawerMod=resolvedTarget.modId&&isModAvailable(resolvedTarget.modId)?resolvedTarget.modId:'';

      if(R.useEffect){
        R.useEffect(()=>{
          if(!activeDrawerMod||typeof document?.addEventListener!=='function')return;
          const onKey=ev=>{if(ev?.key==='Escape'){setDrawerKey('');}};
          document.addEventListener('keydown',onKey);
          return()=>document.removeEventListener?.('keydown',onKey);
        },[activeDrawerMod]);
      }

      const trimmedSearch = searchQuery.trim();
      const isSearching = trimmedSearch.length > 0;
      const isFilteringAll = isSearching || onlyModified;
      const defaultsObj = env.defaults || {};
      const NON_DIFF_KEYS = new Set(['enabled', 'overviewRange']);
      const modifiedKeys = new Set();
      for (const [k, defVal] of Object.entries(defaultsObj)) {
        if (NON_DIFF_KEYS.has(k) || !(k in options)) continue;
        if (options[k] !== defVal && JSON.stringify(options[k]) !== JSON.stringify(defVal)) {
          modifiedKeys.add(k);
        }
      }
      const modifiedCount = modifiedKeys.size;

      if(R.useEffect){
        R.useEffect(()=>()=>clearResetTimer(),[]);
        R.useEffect(()=>{
          const rootEl=sectionsRef.current;
          if(!rootEl||!isFilteringAll){setSearchMatches(null);setCategoryCounts(null);return;}
          setSearchMatches(applySettingsSearchDom(rootEl,trimmedSearch,{onlyModified,modifiedKeys}));
          setCategoryCounts(null);
        },[trimmedSearch,onlyModified,isFilteringAll,options]);
      }

      const handleResetClick=()=>{
        if(!confirmReset){
          clearResetTimer();
          setConfirmReset(true);
          if(typeof setTimeout==='function'){
            resetTimerRef.current=setTimeout(()=>{resetTimerRef.current=null;setConfirmReset(false);},3500);
          }
          return;
        }
        disarmReset();
        setOnlyModified(false);
        void env.change(env.defaults);
      };
      const infoBadge=tipText=>{
        if(!tipText)return null;
        const canPortal=typeof Sy==='function'&&typeof R.useId==='function';
        const pill=h('span',{className:'pt-qbtn',role:'img','aria-label':tipText,title:canPortal?undefined:tipText},'?',h('span',{className:'pt-sr-only'},` ${tipText}`));
        return canPortal?h(Tip,{label:tipText},pill):pill;
      };
      const labelWithTip=(label,tipText)=>tipText?h('span',{className:'pt-label-tip-wrap'},typeof label==='string'?t(label):label,infoBadge(tipText)):(typeof label==='string'?t(label):label);
      const toggle=(key,label,description,tipText='')=>h(UP,{key,label:labelWithTip(label,tipText),description,descriptionId:description?`agy-setting-description-${key}`:undefined,'data-testid':`agy-setting-row-${key}`,rightElement:h(XP,{checked:options[key],onCheckedChange:value=>{void env.change({[key]:value});},'aria-label':typeof label==='string'?t(label):String(key),'aria-describedby':description?`agy-setting-description-${key}`:undefined,'data-testid':`agy-setting-${key}`})});


      const drawerCardsToggle=()=>hasMod('workspace-nav') && (()=>{const lg=options.language||'zh-CN',lbl=lg==='en'?'Sidebar project drawers & expand/collapse all':lg==='ja'?'サイドバーのプロジェクトドロワーと一括開閉':lg==='yue'?'側欄項目抽屜卡片同一鍵收放':text('侧栏项目抽屉卡片与一键收放','Sidebar project drawers & expand/collapse all'),desc=lg==='en'?'Group pinned items and projects into rounded drawer cards with one-click expand/collapse.':lg==='ja'?'ピン留めとプロジェクトを角丸カードに整理し一括開閉スイッチを追加します。':lg==='yue'?'將置頂同項目收納為圓角抽屜卡片並提供一鍵展開收合。':text('将左侧置顶与项目收纳为圆角抽屉卡，支持一键展开或折叠。','Group pinned items and projects into rounded drawer cards with one-click expand/collapse.');return toggle('sidebarDrawerCards',lbl,desc);})();
      const showKeepAliveSub=Boolean(options.cacheKeepAlive||isFilteringAll);
      const curAutoCompact=options.autoCompactTokens??0;
      const fmtK=tok=>tok===0?'0':(tok%1000===0?String(tok/1000):String(Number((tok/1000).toFixed(1))));
      const parseAutoCompactTokens=(raw,maxTokens=0)=>{
        const s=String(raw??'').trim().toLowerCase().replace(/,/g,'');
        if(!s||s==='0'||s==='0k'||s==='off'||s==='关'||s==='关闭')return 0;
        let tok;
        if(s.endsWith('%')){
          const pct=Number(s.slice(0,-1));
          if(!Number.isFinite(pct))return null;
          if(pct<=0)return 0;
          tok=Math.round((pct/100)*(Number(maxTokens)>0?Number(maxTokens):1000000));
        }else if(s.endsWith('m')){
          const num=Number(s.slice(0,-1));
          if(!Number.isFinite(num))return null;
          if(num<=0)return 0;
          tok=Math.round(num*1000000);
        }else if(s.endsWith('w')||s.endsWith('万')){
          const num=Number(s.slice(0,-1));
          if(!Number.isFinite(num))return null;
          if(num<=0)return 0;
          tok=Math.round(num*10000);
        }else{
          const hasK=s.endsWith('k');
          const num=Number(hasK?s.slice(0,-1):s);
          if(!Number.isFinite(num))return null;
          if(num<=0)return 0;
          tok=!hasK&&num>2000?Math.round(num):Math.round(num*1000);
        }
        return Math.max(1000,Math.min(2000000,tok));
      };
      const renderNumBox=({keyId,displayVal,placeholder,unit,ariaLabel,testId,onCommit})=>{
        const commit=ev=>{
          const el=ev?.currentTarget||ev?.target;
          const next=onCommit(el?.value);
          if(el&&typeof next==='string')el.value=next;
        };
        return h('label',{className:'pt-num-suffix-wrap'},
          h('input',{
            key:`${keyId}:${displayVal}`,
            className:'pt-num-suffix-input',
            type:'text',
            inputMode:'numeric',
            maxLength:7,
            defaultValue:displayVal,
            placeholder,
            'aria-label':ariaLabel,
            'data-testid':testId,
            onBlur:commit,
            onKeyDown:ev=>{if(ev?.key==='Enter'){ev.preventDefault?.();if(typeof ev.currentTarget?.blur==='function')ev.currentTarget.blur();else commit(ev);}}
          }),
          h('span',{className:'pt-num-suffix-unit'},unit));
      };

      const renderKeepAliveSubwell=()=>{
        if(!showKeepAliveSub)return null;
        const curMin=options.cacheKeepAliveMinTokens||150000;
        const curQuota=options.cacheKeepAliveMinQuotaPercent??15;
        const curPings=options.cacheKeepAliveMaxPings||3;
        const curMaxSessions=options.cacheKeepAliveMaxSessions??5;
        const curCompact=options.cacheHotCompactMinTokens??280000;
        const curCompactSessions=options.cacheHotCompactMaxSessions??5;
        const parseMinTokens=raw=>{
          const s=String(raw??'').trim().toLowerCase().replace(/,/g,'');
          if(!s)return 150000;
          const num=Number(s.endsWith('k')?s.slice(0,-1):s);
          if(!Number.isFinite(num))return 150000;
          const tok=!s.endsWith('k')&&num>=10000?Math.round(num):Math.round(num*1000);
          return Math.max(10000,Math.min(1000000,tok));
        };
        const parseMaxPings=raw=>{
          const s=String(raw??'').trim();
          if(!s)return 3;
          const num=Number(s);
          if(!Number.isFinite(num))return 3;
          return Math.max(1,Math.min(10,Math.round(num)));
        };
        const parseMaxSessions=raw=>{
          const s=String(raw??'').trim();
          if(!s)return 5;
          const num=Number(s);
          if(!Number.isFinite(num))return 5;
          return Math.max(1,Math.min(20,Math.round(num)));
        };
        const parseCompactTokens=raw=>{
          const s=String(raw??'').trim().toLowerCase().replace(/,/g,'');
          if(!s)return 280000;
          if(s==='0'||s==='0k')return 0;
          const num=Number(s.endsWith('k')?s.slice(0,-1):s);
          if(!Number.isFinite(num))return 280000;
          if(num<=0)return 0;
          const tok=!s.endsWith('k')&&num>=50000?Math.round(num):Math.round(num*1000);
          return Math.max(50000,Math.min(1000000,tok));
        };
        const parseCompactSessions=raw=>{
          const s=String(raw??'').trim().replace(/,/g,'');
          if(!s)return 5;
          const num=Number(s);
          if(!Number.isFinite(num))return 5;
          if(num<=0)return 0;
          const rounded=Math.round(num);
          return Number.isSafeInteger(rounded)?rounded:5;
        };
        return h('div',{className:'pt-keepalive-subwell'},
          h(UP,{label:labelWithTip(text('低于额度暂停','Pause below quota'),text('任一额度低于此百分比时暂停自动保温与自动压缩，恢复后继续；填 0 关闭保护。','Pause pings and compaction below this quota percentage; 0 disables guard.')),'data-testid':'agy-setting-row-cacheKeepAliveMinQuotaPercent',rightElement:renderNumBox({
            keyId:'minQuota',displayVal:String(curQuota),placeholder:'15',unit:'%',
            ariaLabel:text('剩余额度暂停阈值（百分比）','Remaining quota threshold (percent)'),testId:'agy-cache-keepalive-min-quota-percent',
            onCommit:raw=>{const s=String(raw??'').trim();const v=/^\d{1,3}$/.test(s)&&Number(s)<=100?Number(s):curQuota;if(v!==curQuota)void env.change({cacheKeepAliveMinQuotaPercent:v});return String(v);}
          })}),
          h(UP,{label:labelWithTip(text('起跳上下文','Min context'),text('上下文达到该字数才启动空闲保活（10 至 1000k，默认 150k）。','Start idle keep-alive once context reaches this size (10–1000k, default 150k).')),'data-testid':'agy-setting-row-cacheKeepAliveMinTokens',rightElement:renderNumBox({
            keyId:'minTok',displayVal:fmtK(curMin),placeholder:'150',unit:'k',
            ariaLabel:text('续命起跳阈值 (k Tokens)','Keep-alive min context (k tokens)'),testId:'agy-cache-keepalive-min-tokens',
            onCommit:raw=>{const v=parseMinTokens(raw);if(v!==curMin)void env.change({cacheKeepAliveMinTokens:v});return fmtK(v);}
          })}),
          h(UP,{label:labelWithTip(text('单轮最多续命','Max pings'),text('按模型安全窗口卡点（Carbon 约 90 秒、Neon 约 3.4 分钟、Hydrogen/Claude 约 4分15秒），可填 1 至 10 次。','Calibrated per-model safe windows; 1 to 10 pings (default 3).')),'data-testid':'agy-setting-row-cacheKeepAliveMaxPings',rightElement:renderNumBox({
            keyId:'maxPings',displayVal:String(curPings),placeholder:'3',unit:text('次','x'),
            ariaLabel:text('单轮最多续命次数','Max keep-alive pings'),testId:'agy-cache-keepalive-max-pings',
            onCommit:raw=>{const v=parseMaxPings(raw);if(v!==curPings)void env.change({cacheKeepAliveMaxPings:v});return String(v);}
          })}),
          h(UP,{label:labelWithTip(text('同时保温会话','Max warm chats'),text('优先守护当前前台对话，其余按最近活跃顺序排队续命（1 至 20 个）。','Foreground chat first, then LRU warm background chats (1 to 20).')),'data-testid':'agy-setting-row-cacheKeepAliveMaxSessions',rightElement:renderNumBox({
            keyId:'maxSessions',displayVal:String(curMaxSessions),placeholder:'5',unit:text('个','chats'),
            ariaLabel:text('同时保温会话上限','Max concurrent warm sessions'),testId:'agy-cache-keepalive-max-sessions',
            onCommit:raw=>{const v=parseMaxSessions(raw);if(v!==curMaxSessions)void env.change({cacheKeepAliveMaxSessions:v});return String(v);}
          })}),
          h(UP,{label:labelWithTip(text('趁热压缩阈值','Hot-compact at'),text('续命用完后达此字数自动执行 /compact（50 至 1000k；填 0 关闭自动压缩）。','Auto-run /compact after max pings above this size (50–1000k; 0 for off).')),'data-testid':'agy-setting-row-cacheHotCompactMinTokens',rightElement:renderNumBox({
            keyId:'compactTok',displayVal:fmtK(curCompact),placeholder:'280',unit:curCompact===0?text('k (已关)','k (Off)'):'k',
            ariaLabel:text('自动趁热压缩阈值 (k Tokens，填 0 关闭)','Auto hot-compact threshold (k tokens, 0 for off)'),testId:'agy-cache-hot-compact-min-tokens',
            onCommit:raw=>{const v=parseCompactTokens(raw);if(v!==curCompact)void env.change({cacheHotCompactMinTokens:v});return fmtK(v);}
          })}),
          h(UP,{label:labelWithTip(text('自动压缩上限','Max compact chats'),text('最多允许对多少个达标活跃会话自动执行 /compact（填 0 关闭）。','Max warm sessions allowed to auto-compact (0 for off).')),'data-testid':'agy-setting-row-cacheHotCompactMaxSessions',rightElement:renderNumBox({
            keyId:'compactSessions',displayVal:String(curCompactSessions),placeholder:'5',unit:curCompactSessions===0?text('个 (已关)','(Off)'):text('个','chats'),
            ariaLabel:text('同时自动压缩会话上限（填 0 关闭）','Max auto-compact sessions (0 for off)'),testId:'agy-cache-hot-compact-max-sessions',
            onCommit:raw=>{const v=parseCompactSessions(raw);if(v!==curCompactSessions)void env.change({cacheHotCompactMaxSessions:v});return String(v);}
          })}));
      };

      // Strict 1-to-1 per-module group definitions (zero cross-module mixing)
      const moduleDrawerGroups = modId => {
        if (modId === 'telemetry' && hasMod('telemetry')) {
          return [
            ['bar', text('底栏与概览', 'Bar & Overview'), () => h(R.Fragment, null,
              settingsSection(text('输入框底栏指标', 'Composer status bar'), h(TP, null,
                toggle('contextRing', '上下文圆环', text('在输入框下方显示上下文占用圆环与拆解浮窗。', 'Show context usage ring and breakdown popover.')),
                h(UP, { label: labelWithTip(text('自动压缩阈值', 'Auto-compact at'), text('上下文达到该长度时在当前回复结束后自动执行 /compact（1 至 2000k，支持 200 / 200k / 50%；填 0 关闭）。', 'Auto-run /compact when context reaches this size after a turn ends (1–2000k; 0 disables).')), description: text('也可直接在输入框下方输入阈值，达标后自动触发 /compact。', 'Also editable directly below the composer; triggers /compact automatically at turn end.'), 'data-testid': 'agy-setting-row-autoCompactTokens', rightElement: renderNumBox({
                  keyId: 'autoCompactTok', displayVal: fmtK(curAutoCompact), placeholder: '0', unit: curAutoCompact === 0 ? text('k (已关)', 'k (Off)') : 'k',
                  ariaLabel: text('自动压缩阈值 (k Tokens，填 0 关闭)', 'Auto-compact threshold (k tokens, 0 for off)'), testId: 'agy-auto-compact-tokens-setting',
                  onCommit: raw => { const parsed = parseAutoCompactTokens(raw, env.state()?.contextWindow?.maxTokens); const v = parsed == null ? curAutoCompact : parsed; if (v !== curAutoCompact) void env.change({ autoCompactTokens: v }); return fmtK(v); }
                }) }),
                toggle('speedStats', text('速度与统计', 'Speed & statistics'), text('在输入框下方显示生成速度码表与会话统计。', 'Show generation speed dial and session stats.')),
                toggle('composerQuota', text('输入框额度指示器', 'Composer quota indicator'), text('紧邻模型选择器显示额度圆环与波浪进度浮窗。', 'Show quota ring next to model selector with wavy breakdown popover.')),
                (options.composerQuota || isFilteringAll) && h(UP, { label: text('输入框额度周期', 'Composer quota window'), description: text('自动模式取 5 小时与周限额中较低一项。', 'Auto tracks the lower of 5-hour and weekly limits.'), 'data-testid': 'agy-setting-row-composerQuotaWindow', rightElement: h(Select, { value: options.composerQuotaWindow || 'auto', onChange: composerQuotaWindow => { void env.change({ composerQuotaWindow }); }, label: text('输入框额度周期', 'Composer quota window'), testId: 'agy-composer-quota-window', items: [['auto', text('自动（较低项）', 'Auto (lower)')], ['5h', text('5 小时限额', '5-hour limit')], ['weekly', text('周限额', 'Weekly limit')], ['both', text('5 小时 + 周限额（双环）', '5h + Weekly (dual ring)')]] }) }),
                h(UP, { label: text('底栏指标样式', 'Composer indicator style'), description: text('语义彩色或低干扰静谧灰单色。', 'Semantic status colors or quiet monochrome gray.'), 'data-testid': 'agy-setting-row-composerIndicatorTone', rightElement: h(Select, { value: options.composerIndicatorTone || 'semantic', onChange: composerIndicatorTone => { void env.change({ composerIndicatorTone }); }, label: text('底栏指标样式', 'Composer indicator style'), testId: 'agy-composer-indicator-tone', items: [['semantic', text('语义彩色', 'Semantic color')], ['muted', text('静谧灰', 'Quiet muted')]] }) }),
                toggle('composerIndicatorCompact', text('底栏仅显示图标', 'Icon-only composer indicators'), text('隐藏底栏内联数字，悬停或点击仍可看完整明细。', 'Hide inline numbers while keeping hover and click popovers.')))),
              settingsSection(text('卡住、额度与报错提醒', 'Stall, quota & error alerts'), h(TP, null,
                h(UP, { label: text('任务卡住提示', 'Stall hint'), description: text('任务运行中超过这么久没有新步骤，就在输入框下方亮起提示（只提醒，不会自动重发）。', 'Light a composer hint when a running task makes no progress for this long (hint only, nothing is re-sent).'), 'data-testid': 'agy-setting-row-stallHintMinutes', rightElement: h(Select, { value: options.stallHintMinutes ?? 5, onChange: v => { void env.change({ stallHintMinutes: Number(v) }); }, label: text('任务卡住提示', 'Stall hint'), testId: 'agy-stall-hint-minutes', items: [[0, text('关闭', 'Off')], [3, text('3 分钟', '3 min')], [5, text('5 分钟', '5 min')], [10, text('10 分钟', '10 min')], [20, text('20 分钟', '20 min')]] }) }),
                h(UP, { label: text('低额度提醒', 'Low quota alert'), description: text('任一额度池低于这个比例时弹出提醒，每个重置周期只提醒一次。', 'Alert when any quota pool drops below this share, once per reset cycle.'), 'data-testid': 'agy-setting-row-lowQuotaAlertPercent', rightElement: h(Select, { value: options.lowQuotaAlertPercent ?? 20, onChange: v => { void env.change({ lowQuotaAlertPercent: Number(v) }); }, label: text('低额度提醒', 'Low quota alert'), testId: 'agy-low-quota-percent', items: [[0, text('关闭', 'Off')], [10, '10%'], [20, '20%'], [30, '30%']] }) }),
                toggle('errorExplain', text('报错中文解释', 'Explain errors'), text('当前会话报错时弹出中文提示：是哪类问题、该怎么办。', 'When the current chat errors, show what kind of problem it is and what to do.')))),
              settingsSection(text('统计口径与概览面板', 'Metrics & overview panel'), h(TP, null,
                h(UP, { label: text('概览默认时间范围', 'Default Overview range'), description: text('打开「概览」页时默认选中的时间范围。', 'Default time range selected on the Overview tab.'), 'data-testid': 'agy-setting-row-overviewRange', rightElement: h(Select, { value: options.overviewRange || 'weeklyQuota', onChange: overviewRange => { void env.change({ overviewRange }); }, label: text('概览默认时间范围', 'Default Overview range'), testId: 'agy-overview-range', items: overviewRangeItems(false) }) }),
                h(UP, { label: text('Token 计数单位', 'Token unit'), description: text('国际 K / M 或中文万 / 亿缩写。', 'Abbreviate counts as K / M or Chinese 万 / 亿.'), 'data-testid': 'agy-setting-row-tokenUnit', rightElement: h(Select, { value: options.tokenUnit || 'compact', onChange: tokenUnit => { void env.change({ tokenUnit }); }, label: text('Token 计数单位', 'Token unit'), testId: 'agy-token-unit', items: [['compact', text('国际（K / M）', 'International (K / M)')], ['zh', text('中文（万 / 亿）', 'Chinese (万 / 亿)')]] }) }),
                h(UP, { label: text('费用显示货币', 'Cost currency'), description: text('人民币按每日汇率换算（单价表仍显示官方美元原价）。', 'CNY converts at daily rate; pricing sheet keeps USD list rates.'), 'data-testid': 'agy-setting-row-currency', rightElement: h(Select, { value: options.currency || 'USD', onChange: currency => { void env.change({ currency }); }, label: text('费用显示货币', 'Cost currency'), testId: 'agy-currency', items: [['USD', text('美元 $', 'USD $')], ['CNY', text('人民币 ¥', 'CNY ¥')]] }) }),
                toggle('progress', '任务进度', text('在右侧对话概览栏展示任务清单与实时阶段。', 'Show checklist progress and live phase in chat Overview.')),
                toggle('overviewQuota', text('概览显示账号额度', 'Show quota in Overview'), text('在右侧对话概览栏底部展示各模型组剩余额度。', 'Show active account remaining quota in chat Overview.')),
                toggle('subagentTelemetry', text('子智能体上下文与统计', 'Subagent context & telemetry'), text('展示各子智能体的模型、上下文占用与费用。', 'Show per-subagent model, context usage, and cost.')),
                toggle('timing', '每轮用时', text('在每轮已完成回复顶部显示总耗时。', 'Display completion duration atop each finished turn.')),
                toggle('toolDetails', '点击用时展开工具', text('点击每轮用时标签展开或收起工具调用详情。', 'Click turn duration label to toggle tool details.')))))],
            ['cache', text('缓存保温与图片瘦身', 'Cache & Image Slim'), () => h(R.Fragment, null,
              settingsSection(text('隐式缓存与自动保温', 'Implicit cache & keep-alive'), h(TP, null,
                toggle('composerCachePill', text('底栏隐式缓存热度胶囊', 'Composer implicit cache pill'), text('底栏显示各模型实测缓存倒计时、命中率与掉缓存原因，支持一键趁热压缩。', 'Show live cache TTL arc, hit rate, drop diagnostics, and one-click /compact.'), text('云端命中前缀缓存可省约 95% 输入开销并加快首字响应；倒计时按各模型历史请求自动实测校准。', 'Cloud prefix cache hits save ~95% input cost and speed up TTFT; TTLs auto-calibrate per model.')),
                toggle('cacheKeepAlive', text('自动缓存保温与超时趁热压缩', 'Auto cache keep-alive & hot compact'), text('空闲热对话到期前自动无痕续命，续命满上限后按阈值趁热自动 /compact。', 'Ping idle warm chats before expiry and auto-run /compact after max pings.'), text('通过官方客户端发极短指令并立即无痕撤回（不碰草稿、不改文件），优先守护前台对话并错峰排队；命中率低于 50% 自动熔断，剩余额度低于阈值自动暂停。', 'Sends a short ping before expiry and immediately reverts it without touching drafts or files. Trips fuse below 50% hit rate and pauses on low quota.')),
                renderKeepAliveSubwell())),
              settingsSection(text('图片瘦身与负载预警', 'Image slimming & payload guard'), h(TP, null,
                toggle('imageCompact', text('多图会话瘦身', 'Compact conversation images'), text('等比压缩贴入输入框的图片（不改原文件）。', 'Shrink pasted composer images proportionally without touching originals.')),
                (options.imageCompact !== false || isFilteringAll) && h(UP, { label: text('图片长边像素上限', 'Maximum image edge'), description: text('输入框贴图等比压缩上限，不放大原图。', 'Proportional max edge for pasted images; never upscales.'), 'data-testid': 'agy-setting-row-imageCompactMaxEdge', rightElement: h(Select, { value: options.imageCompactMaxEdge, onChange: edge => { void env.change({ imageCompactMaxEdge: Number(edge) }); }, label: text('图片长边像素上限', 'Maximum image edge'), testId: 'agy-image-compact-max-edge', items: [[1280, '1280 px'], [1568, text('1568 px（推荐）', '1568 px (recommended)')], [2048, '2048 px']] }) }),
                toggle('imageCompactDedupRead', text('拦截未改动图片的重复读取', 'Skip repeated reads of unchanged images'), text('跳过同一检查点内已确认读取成功的未改动 PNG/JPEG。', 'Skip repeated reads of unchanged PNG/JPEG within the same checkpoint.')),
                h(UP, { label: labelWithTip(text('单轮字节负载预警线', 'Request payload warning threshold'), text('按上次压缩检查点后的本地 SQLite 累积负载估算（3 至 20 MiB，默认 6 MiB）。', 'Estimated from local SQLite step payload since last compaction (3–20 MiB).')), description: text('累计负载达标时在输入框提示一键压缩。', 'Warn in composer and offer one-click compaction above this size.'), 'data-testid': 'agy-setting-row-payloadWarnMb', rightElement: h('span', { className: 'pt-search', style: { minWidth: 0, width: 95 } }, h('input', { key: options.payloadWarnMb, type: 'number', min: 3, max: 20, step: 1, defaultValue: options.payloadWarnMb, 'aria-label': text('单轮字节负载预警线（MiB）', 'Request payload warning threshold (MiB)'), onKeyDown: e => { if (e.key === 'Enter') e.currentTarget.blur(); }, onBlur: e => { const el = e.currentTarget, v = el.valueAsNumber; if (!Number.isInteger(v) || v < 3 || v > 20) { el.value = options.payloadWarnMb; return; } if (v !== options.payloadWarnMb) void env.change({ payloadWarnMb: v }); } }), h('span', { className: 'pt-muted' }, 'MiB')) }))))]
          ];
        }
        if (modId === 'chat-flow' && hasMod('chat-flow')) {
          return [
            ['composer', text('输入与阅读', 'Input & Reading'), () => h(R.Fragment, null,
              settingsSection(text('输入、粘贴与排版', 'Composer, paste & layout'), h(TP, null,
                toggle('compact', '紧凑排版', text('收紧聊天行高、段落留白与工具行间距。', 'Tighten chat line height and block spacing.')),
                h(UP, { label: labelWithTip(text('长文本粘贴', 'Long paste'), text('按住 Shift+Cmd/Ctrl+V 可单次临时原样粘贴。', 'Use Shift+Cmd/Ctrl+V to paste as-is once.')), description: text('长文本自动折叠为行内胶囊、附件或原样粘贴。', 'Collapse long text into inline chips, attachments, or paste as-is.'), 'data-testid': 'agy-setting-row-longPasteMode', rightElement: h(Select, { value: options.longPasteMode ?? 'chip', onChange: mode => { void env.change({ longPasteMode: mode }); }, label: text('长文本粘贴', 'Long paste'), testId: 'agy-long-paste-mode', items: [['chip', text('行内胶囊', 'Inline chip')], ['attachment', text('原生附件', 'Native attachment')], ['off', text('原样粘贴', 'Paste as-is')]] }) }),
                (options.longPasteMode !== 'off' || isFilteringAll) && h(UP, { label: text('长文本触发阈值', 'Long paste threshold'), description: text('达到该字符数或超过 20 行时触发折叠。', 'Triggers at this character count or above 20 lines.'), 'data-testid': 'agy-setting-row-longPasteThreshold', rightElement: h(Select, { value: options.longPasteThreshold, onChange: threshold => { void env.change({ longPasteThreshold: Number(threshold) }); }, label: text('长文本触发阈值', 'Long paste threshold'), testId: 'agy-long-paste-threshold', items: [[500, '500'], [1000, '1,000'], [2000, '2,000'], [4000, '4,000']] }) }),
                toggle('inlineImages', text('输入框行内图片胶囊', 'Inline image chips'), text('粘贴图片时插入编号胶囊，支持悬停预览与点击放大。', 'Insert numbered image chips at cursor with hover preview and lightbox.')),
                toggle('hdImagePaste', text('高清大图无损粘贴 (>1024px)', 'Lossless HD image paste (>1024px)'), text('单独粘贴长边超 1024px 大图时以原生文件引用无损插入。', 'Save solo pasted images >1024px (up to 20 MiB) intact as file mentions.'), text('原图在插件数据目录保留 14 天；图文混贴、小图、超 20 MiB 或 SSH 窗口自动回退原生粘贴流程。', 'Originals kept for 14 days; mixed paste, small/oversized images, or SSH windows use native paste.')),
                toggle('queueReorder', text('排队消息拖拽排序', 'Drag to reorder queued messages'), text('在「排队消息」卡片中拖动左侧抓手或按 Alt+上下键调整发送顺序。', 'Drag the left grip or press Alt+Up/Down in Queued Messages to reorder.'), text('通过将受影响队列尾部移出后按新顺序重新入队实现；若消息已发出或入队失败会自动还原并提示。', 'Re-queues affected tail items in new order and restores original order on conflict.')),
                toggle('goalBar', text('目标常驻栏与目标编辑', 'Persistent Goal bar & editor'), text('运行 /goal 时在输入框上方悬浮显示目标进度与完成清单。', 'Float an active /goal pill above the composer with inline checklist editor.')))),
              settingsSection(text('阅读与消息操作', 'Reading & message actions'), h(TP, null,
                ...(prismPanels?.workbenchReadingRows ? prismPanels.workbenchReadingRows() : []),
                toggle('responseBranch', text('分支会话功能', 'Conversation branching'), text('从任意历史回复处一键分叉出完整上下文的新会话。', 'Fork a new conversation with full history from any turn.')),
                toggle('messageEdit', text('消息编辑功能', 'Message editing'), text('在原消息位置直接修改已发送内容并重新生成。', 'Edit sent messages in place and regenerate.')),
                toggle('copySessionMarkdown', text('复制会话为 Markdown', 'Copy conversation as Markdown'), text('一键导出整段本机或 SSH 会话为完整 Markdown。', 'Copy full local or SSH transcripts as Markdown without truncation.')),
                ...(prismPanels?.workbenchMediaRows ? prismPanels.workbenchMediaRows() : []))))],
            ['efficiency', text('导航、缓存锁与效率', 'Nav, Cache & Efficiency'), () => h(R.Fragment, null,
              settingsSection(text('会话树与右侧面板', 'Chat tree & right panels'), h(TP, null,
                toggle('conversationMove', text('拖拽跨项目移动会话', 'Drag conversations across projects'), text('按住侧栏会话即可跨项目拖动或移入独立会话区。', 'Drag conversations across projects or into Standalone Conversations.')),
                toggle('btwSubtree', text('侧边对话子会话树 (/btw)', 'Nested /btw side-chat tree'), text('将 /btw 侧边对话缩进挂载在主对话下方并同步标题。', 'Nest /btw side chats indented under their parent conversation.')),
                toggle('keepTurnOutline', text('始终显示会话目录', 'Always show conversation outline'), text('在多轮对话左侧常驻显示轮次跳转目录。', 'Keep the turn navigation rail visible in multi-turn chats.')),
                prismPanels?.workbenchRailRow && prismPanels.workbenchRailRow(),
                toggle('keepOverviewOpen', text('切换会话时保持概览', 'Keep Overview open when switching chats'), text('切换已有会话时保留右侧概览面板的展开状态。', 'Preserve right Overview panel state when switching existing chats.')),
                toggle('pinOverview', text('窄窗口固定概览面板', 'Pin Overview in narrow windows'), text('窄窗口下保持右侧概览面板固定展开不自动收起。', 'Keep right Overview docked open in narrow windows.')))),
              settingsSection(text('前缀保护、文档瘦身与 Agent 效率', 'Prefix lock, docs & agent efficiency'), h(TP, null,
                toggle('prefixLock', text('锁定首轮提示词前缀', 'Freeze Page-1 prompt prefix'), text('首轮锁定顶部系统提示词，后续动态变化追加在消息队尾以防缓存全失效。', 'Freeze Turn-1 system prompt and append dynamic changes at tail to protect cache.'), text('云端隐式缓存从第 1 个字起逐字比对；若勾选 /goal 清单或贴图改动了顶部系统提示词，整段几十万字缓存会瞬间作废重读。零额外 Token 开销。', 'Implicit cache matches strictly left-to-right from token 1; mutating top system prompt invalidates the entire cache.')),
                toggle('docCompact', text('超大文档无损转写与落盘索引', 'Lossless document compaction & index cards'), text('将拖入的 Word/Excel/PPT/大 PDF 转为本地 Markdown 索引卡防断流。', 'Convert large Office/PDF/CSV files locally into Markdown index cards.'), text('超出直出字数或含内嵌图片/大表时全量落盘原件、Markdown 与分表 CSV，零静默截断；小体积或扫描件 PDF 保留原生上传。', 'Oversized docs or sheets spill intact to local scratch with an index card.')),
                (options.docCompact !== false || isFilteringAll) && h(UP, { label: text('文档直出全文上限', 'Inline document full-text limit'), description: text('未超字数直接发送全文，超出则落盘发目录卡。', 'Send full Markdown inline up to this limit; larger files send an index card.'), 'data-testid': 'agy-setting-row-docCompactInlineChars', rightElement: h(Select, { value: options.docCompactInlineChars ?? 16000, onChange: limit => { void env.change({ docCompactInlineChars: Number(limit) }); }, label: text('文档直出全文上限', 'Inline document full-text limit'), testId: 'agy-doc-compact-inline-chars', items: [[8000, '8,000'], [16000, text('16,000（推荐）', '16,000 (recommended)')], [32000, '32,000']] }) }),
                toggle('stageUpdates', text('阶段汇报', 'Stage updates'), text('引导 Agent 在执行多步任务时简短同步关键进展。', 'Guide the agent to share concise progress updates during work.')),
                toggle('efficientIO', text('并行检索与读取', 'Parallel search & read'), text('引导 Agent 同轮合并搜索与文件读取，减少往返轮次。', 'Guide the agent to batch independent searches and file reads.')),
                toggle('pragmaticCoding', text('务实编码模式', 'Pragmatic coding mode'), text('引导 Agent 直奔根因做最小必要改动，不顺手重构无关代码。', 'Guide the agent to make surgical root-cause edits with focused checks.')),
                h(UP, { label: labelWithTip(text('自动压缩触发上限（实验性）', 'Auto-compaction target (Experimental)'), text('客户端默认约 786K 才自动触发压缩（Gemini 4 Neon 官方窗口为 512K）；调低至 256K / 500K / 512K 可提前浓缩超长会话以提速省额度，最终硬上限仍受服务端配额约束。', 'Native default is ~786K (Gemini 4 Neon is 512K); lower to 256K/500K/512K to compact long chats earlier. Server hard caps still apply.')), description: text('覆盖客户端自动触发压缩的上下文阈值。', 'Override client auto-compaction context threshold.'), 'data-testid': 'agy-setting-row-contextLimit', rightElement: h(Select, { value: options.contextLimit, onChange: limit => { void env.change({ contextLimit: Number(limit) }); }, label: text('自动压缩触发上限（实验性）', 'Auto-compaction target (Experimental)'), testId: 'agy-context-limit', items: [[0, text('默认', 'Default')], [256000, '256K'], [500000, '500K'], [524288, '512K (Neon)'], [1000000, '1M']] }) }),
                h(UP, { label: text('当前会话服务端回报上限', 'Reported server window cap'), description: text('最近一次请求由云端回报的上下文窗口上限。', 'Actual context window cap reported by server on latest request.'), 'data-testid': 'agy-setting-row-actualMaxTokens', rightElement: h('span', { className: 'tabular-nums' }, n(env.state()?.contextWindow.maxTokens)) }))))]
          ];
        }
        if (modId === 'workspace-nav' && hasMod('workspace-nav')) {
          return [
            ['sidebar', text('项目、置顶与铃铛', 'Projects & Bell'), () => settingsSection(text('侧栏项目与运行提醒', 'Sidebar projects & active alerts'), h(TP, null,
              hasMod('agy-fast') && toggle('agyFast', text('托管的 agy-fast 加速引擎', 'Managed agy-fast accelerator'), text('启用批量检索、大纲提取与多文件原子修改加速（由 agy-fast 托管版插件提供）。', 'Deploy the managed agy-fast batched search, outlines, and atomic multi-edits (from the Managed agy-fast plugin).'), text('显著减少工具往返延迟与额度开销；关闭后新会话立即停用。', 'Cuts tool round-trip latency and quota usage; takes effect on new sessions when toggled off.')),
              toggle('sidebarProjectPin', text('侧栏项目置顶', 'Sidebar project pinning'), text('支持将常用项目置顶到顶部「置顶」区域统一展示。', 'Pin frequently used projects into the top Pinned section.')),
              drawerCardsToggle(),
              h(UP, { label: text('项目默认显示会话数', 'Conversations per project'), description: text('超出条数自动收起至「查看全部」。', 'Collapse older chats beyond this count into "See all".'), 'data-testid': 'agy-setting-row-sidebarProjectLimit', rightElement: h(Select, { value: options.sidebarProjectLimit, onChange: limit => { void env.change({ sidebarProjectLimit: Number(limit) }); }, label: text('项目默认显示会话数', 'Conversations per project'), testId: 'agy-sidebar-project-limit', items: [[0, text('默认 (6)', 'Default (6)')], [1, text('1 条', '1')], [2, text('2 条', '2')], [3, text('3 条', '3')], [4, text('4 条', '4')], [5, text('5 条', '5')], [10, text('10 条', '10')], [-1, text('全部展开', 'Show all')]] }) }),
              toggle('sidebarFocusBell', text('侧栏运行中会话铃铛', 'Sidebar active-sessions bell'), text('在侧栏顶部显示运行中铃铛，一键展开「优先事项」列表。', 'Add an active-sessions bell in the sidebar header for Priority chats.')),
              (options.sidebarFocusBell || isFilteringAll) && h(UP, { label: text('优先事项时间范围', 'Priority time window'), description: text('记录该时间窗内活跃过的会话。', 'Record active conversations within this recent window.'), 'data-testid': 'agy-setting-row-priorityWindow', rightElement: h(Select, { value: options.priorityWindow || '24h', onChange: priorityWindow => { void env.change({ priorityWindow }); }, label: text('优先事项时间范围', 'Priority time window'), testId: 'agy-priority-window-select', items: [['15m', text('过去 15 分钟', 'Last 15 minutes')], ['1h', text('过去 1 小时', 'Last 1 hour')], ['6h', text('过去 6 小时', 'Last 6 hours')], ['24h', text('过去 24 小时', 'Last 24 hours')], ['3d', text('过去 3 天', 'Last 3 days')], ['7d', text('过去 7 天', 'Last 7 days')], ['all', text('不限时间', 'All recent')]] }) }),
              (options.sidebarFocusBell || isFilteringAll) && h(UP, { label: text('优先事项最多展示条数', 'Max priority conversations'), description: text('列表最多保留的会话条数（默认 5 条）。', 'Maximum conversations kept in Priority (default 5).'), 'data-testid': 'agy-setting-row-priorityMaxItems', rightElement: h(Select, { value: options.priorityMaxItems || 5, onChange: rows => { void env.change({ priorityMaxItems: Number(rows) }); }, label: text('优先事项最多展示条数', 'Max priority conversations'), testId: 'agy-priority-max-items', items: [3, 5, 10, 20].map(rows => [rows, text(`${rows} 条`, String(rows))]) }) }),
              (options.sidebarFocusBell || isFilteringAll) && h(UP, { label: text('优先事项可见条数', 'Visible priority conversations'), description: text('列表单屏最大可见高度，超出滚动查看。', 'Visible row height before scrolling inside Priority.'), 'data-testid': 'agy-setting-row-priorityVisibleRows', rightElement: h(Select, { value: options.priorityVisibleRows, onChange: rows => { void env.change({ priorityVisibleRows: Number(rows) }); }, label: text('优先事项可见条数', 'Visible priority conversations'), testId: 'agy-priority-visible-rows', items: [3, 4, 5].map(rows => [rows, text(`${rows} 条`, String(rows))]) }) }),
              toggle('taskbarBadge', text('任务栏未读提醒', 'Taskbar unread badge'), text('后台对话完成时在窗口标题前显示未读数字。', 'Show unread count in window title when background chats finish.')),
              toggle('upgradeGuard', text('客户端升级守护', 'Client update guard'), text('每天给会话目录拍一份快照（保留 3 份）；Antigravity 升级后对比会话有没有少，并弹出结果。', 'Snapshot the conversation index daily (keeps 3); after an Antigravity update, compare and report missing conversations.'))))],
            ['files', text('搜索、文件树与 Git', 'Search, Files & Git'), () => settingsSection(text('会话全文检索与工作区文件', 'Session search & workspace files'), h(TP, null,
              toggle('sessionSearch', text('会话全文搜索', 'Session full-text search'), text('在面板顶栏显示「会话搜索」，毫秒级检索本地与远端对话。', 'Show the Search tab to search across local and SSH transcripts.')),
              (options.sessionSearch || isFilteringAll) && toggle('sessionSearchShortcut', text('会话搜索快捷键', 'Session search shortcut'), text('按 ⌘⌥F (macOS) 或 Ctrl+Alt+F 一键呼出会话搜索。', 'Open Session Search with Cmd+Opt+F or Ctrl+Alt+F.')),
              toggle('auxFileTree', text('辅助侧栏文件结构', 'Side panel file tree'), text('在右侧栏新增项目文件树浏览、过滤与快速挂载。', 'Add a File Tree tab in the right Side Panel to browse project files.')),
              toggle('gitStatusPill', text('输入框 Git 状态胶囊', 'Composer Git status pill'), text('底栏实时显示当前分支与未提交行数，点击预览只读 Diff。', 'Show Git branch and uncommitted line stats below composer with diff preview.')),
              toggle('fileContextMenu', text('文件右键菜单', 'File context menu'), text('右键文件链接或文件树可引用到对话、跳行打开编辑器或复制路径。', 'Right-click file links or tree items to mention, open at line in editor, or copy path.')),
              h(UP, { label: text('首选外部编辑器', 'Preferred external editor'), description: text('用于右键菜单与 Git 胶囊的「在编辑器中打开」。', 'Editor launched by "Open in editor" actions.'), 'data-testid': 'agy-setting-row-externalEditor', rightElement: h(Select, { value: options.externalEditor || 'auto', onChange: externalEditor => { void env.change({ externalEditor }); }, label: text('首选外部编辑器', 'Preferred external editor'), testId: 'agy-external-editor-select', items: [['auto', text('自动探测', 'Auto-detect')], ['cursor', 'Cursor'], ['vscode', 'VS Code'], ['windsurf', 'Windsurf'], ['zed', 'Zed'], ['kiro', 'Kiro'], ['system', text('系统文本编辑器', 'System text editor')]] }) })))]
          ];
        }
        if (modId === 'i18n' && hasMod('i18n')) {
          return [['main', '', () => settingsSection(text('界面语言与市场汉化', 'Language & Marketplace i18n'), h(TP, null,
            h(UP, { label: t('语言'), description: text('切换插件面板与客户端常用菜单的显示语言。', 'Switch display language for panels and common menus.'), 'data-testid': 'agy-setting-row-language', rightElement: h(Select, { value: options.language, onChange: language => { void env.change({ language }); }, label: '语言', testId: 'agy-language-select', items: prismPanels?.LANGUAGE_ITEMS || [['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['en', 'English']] }) }),
            toggle('marketplaceTranslate', text('翻译插件市场内容', 'Translate Marketplace catalog'), text('自动将市场中的英文插件描述译为中文，保留原名。', 'Auto-translate English Marketplace descriptions into Chinese.'))))]];
        }
        if (modId === 'memory-guard' && hasMod('memory-guard')) {
          return [['main', '', () => env.renderMemorySettings?.({ R, h, t, text, settingsSection, toggle, Select, UP, TP }) || null]];
        }
        if (modId === 'optics' && hasMod('optics')) {
          return [['main', '', () => prismPanels && h(prismPanels.ThemeGallery, { inDrawer: true })]];
        }
        if (modId === 'live-burn' && hasMod('live-burn')) {
          return [['main', '', () => env.renderLiveBurnSettings?.({ R, h, t, text, settingsSection, toggle, Select, UP, TP, hasTelemetry: hasMod('telemetry'), options }) || null]];
        }
        if (modId === 'proxy' && hasMod('proxy')) {
          return [['main', '', () => h(NetworkProxySection, { options, toggle })]];
        }
        if (modId === 'ssh-remote' && hasMod('ssh-remote')) {
          return [['main', '', () => settingsSection('SSH', h(TP, null,
            toggle('sshServerTabs', text('顶栏服务器标签页', 'Top-bar SSH server tabs'), text('窗口顶栏展示本机与多台 SSH 标签，点 × 仅关窗口不中断远端。', 'Show local and SSH tabs in title bar; closing tab keeps remote running.')),
            toggle('sshCommandPaste', text('识别粘贴的 SSH 命令', 'Recognize pasted SSH commands'), text('粘贴 ssh -p 端口 用户@主机 时自动解析填入地址。', 'Auto-parse ssh -p PORT user@host when pasted into SSH Host.'))))]];
        }
        if (modId === '__system__') {
          return [['main', '', () => h(R.Fragment, null,
            settingsSection(text('启动增强', 'Startup'), h(TP, null,
              toggle('coldStartReopen', text('冷启动无感重开', 'Cold-start auto-reopen'), text('从原版图标无参数启动时自动补挂调试端口重开。', 'Auto-reopen with debug port when launched cold from stock icon.'), text('仅在启动 30 秒内且未携带文件或链接参数时触发，避免干扰带参打开文件的场景。', 'Triggers only within 30s of launch with no custom file or URL arguments.')))),
            !isFilteringAll && h('div', { 'data-agy-settings-section': text('版本与更新', 'Version & updates') }, h(About)),
            !onlyModified && prismPanels && h(prismPanels.BetaAndArchiveSection),
            !onlyModified && prismPanels && h(prismPanels.ConfigBackupSection))]];
        }
        // Plugins without a built-in section render their own through the controller they registered on the window bus.
        if (hasMod(modId) && env.hasPluginSettings?.(modId)) {
          return [['main', '', () => env.renderPluginSettings?.(modId, { R, h, t, text, settingsSection, toggle, Select, UP, TP, Uy, XP, options, capabilities: env.capabilities, writeClipboardText: env.writeClipboardText }) || null]];
        }
        return [];
      };

      const ALL_MOD_ORDER = [...moduleIds(), '__system__'];
      const modTitleOf = id => {
        if (id === '__system__') return text('通用、备份与关于', 'System, Backup & About');
        const live = (env.modules?.() || []).find(m => m.id === id) || FALLBACK_MODULES_META.find(m => m.id === id);
        if (!live?.displayName) return id;
        const lg = options.language || 'zh-CN';
        if (lg === 'en' || lg === 'ja' || lg === 'ko') return live.displayName.en || live.displayName['zh-CN'] || id;
        if (lg === 'zh-TW' || lg === 'yue') return live.displayName['zh-TW'] || toTw(live.displayName['zh-CN'] || id);
        return live.displayName['zh-CN'] || live.displayName.en || id;
      };
      const modMetaOf = id => {
        if (id === '__system__') {
          return {
            id: '__system__',
            active: true,
            isSystem: true,
            title: text('通用、备份与关于', 'System, Backup & About'),
            desc: text('冷启动无感重开、已归档会话恢复、导出导入配置 JSON 与版本更新。', 'Cold-start reopen, archived chats, JSON config backup, and updates.'),
            badge: `v${env.version}`
          };
        }
        const live = (env.modules?.() || []).find(m => m.id === id) || FALLBACK_MODULES_META.find(m => m.id === id) || { id };
        const lg = options.language || 'zh-CN';
        const pick = bag => !bag ? '' : (lg === 'en' || lg === 'ja' || lg === 'ko') ? (bag.en || bag['zh-CN'] || '') : (lg === 'zh-TW' || lg === 'yue') ? (bag['zh-TW'] || toTw(bag['zh-CN'] || '')) : (bag['zh-CN'] || bag.en || '');
        const bytes = Number(live.bytes) || 0;
        const sizeStr = bytes <= 0 ? '' : bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
        return {
          id,
          active: hasMod(id),
          isSystem: false,
          title: pick(live.displayName) || id,
          desc: pick(live.description) || '',
          badge: sizeStr ? `${id} (${sizeStr})` : id
        };
      };

      const renderCompanionDrawer = () => {
        if (!activeDrawerMod) return null;
        const groups = moduleDrawerGroups(activeDrawerMod);
        if (!groups.length) return null;
        const meta = modMetaOf(activeDrawerMod);
        const activeSub = groups.some(([k]) => k === resolvedTarget.sub) ? resolvedTarget.sub : groups[0][0];
        const currentEntry = groups.find(([k]) => k === activeSub) || groups[0];
        return h('aside', {
          className: 'pt-companion-drawer',
          role: 'region',
          'aria-label': `${meta.title} ${text('配置抽屉', 'settings')}`,
          'data-testid': 'agy-module-drawer',
          'data-module-id': activeDrawerMod
        },
          h('div', { className: 'pt-drawer-head' },
            h('div', { style: { minWidth: 0, flex: 1 } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                h('span', { className: 'pt-mod-dot', 'data-active': 'true', 'aria-hidden': true }),
                h('strong', { style: { fontSize: 15, fontWeight: 600 } }, meta.title),
                meta.badge && h('span', { className: 'pt-mod-sys-tag', style: { fontFamily: 'var(--font-mono,ui-monospace,monospace)' } }, meta.badge)),
              meta.desc && h('div', { className: 'pt-muted', style: { marginTop: 3, lineHeight: 1.45 } }, meta.desc)),
            h('button', {
              type: 'button',
              className: 'pt-drawer-close',
              'aria-label': text('关闭配置抽屉', 'Close drawer'),
              title: text('关闭 (Esc)', 'Close (Esc)'),
              'data-testid': 'agy-module-drawer-close',
              onClick: () => setDrawerKey('')
            }, '✕')),
          groups.length > 1 && h('div', { className: 'pt-drawer-subbar' },
            h(Tabs, {
              value: activeSub,
              onChange: nextSub => setDrawerKey(`${activeDrawerMod}:${nextSub}`),
              testId: 'agy-module-drawer-tabs',
              items: groups.map(([k, lbl]) => [k, lbl])
            }),
            h('span', { className: 'pt-muted' }, text('仅含本模块专属设置', 'Module-scoped settings'))),
          h('div', { className: 'pt-drawer-body' }, h(SettingsGroupBody, { key: JSON.stringify([activeDrawerMod, activeSub]), renderGroup: currentEntry[2] })),
          h('div', { className: 'pt-drawer-foot' },
            h('span', null, text('直接点击左侧其他模块卡可秒切抽屉', 'Click another module card to switch instantly')),
            h(Uy, { variant: 'secondary', size: 'sm', type: 'button', onClick: () => setDrawerKey('') }, text('收起', 'Close'))));
      };

      const filteredAllBody = isFilteringAll && h('div', { className: 'pt-settings-main' },
        h('div', { ref: sectionsRef, className: 'pt-stack', 'data-testid': 'agy-settings-sections', 'data-searching': isSearching ? 'true' : undefined },
          ...ALL_MOD_ORDER.filter(isModAvailable).map(mId => {
            const groups = moduleDrawerGroups(mId);
            if (!groups.length) return null;
            return h('div', { key: mId, className: 'pt-stack', 'data-agy-mod-group': mId },
              h('div', { className: 'pt-filter-mod-head' },
                h('span', null, modTitleOf(mId)),
                h('button', { type: 'button', className: 'pt-mod-cfg-link', onClick: () => setDrawerKey(mId) }, text('打开模块抽屉 ▸', 'Open in drawer ▸'))),
              ...groups.map(([groupId, , renderGroup]) => h(SettingsGroupBody, { key: JSON.stringify([mId, groupId]), renderGroup })));
          })),
        searchMatches === 0 && h('div', { className: 'pt-settings-search-empty', 'data-testid': 'agy-settings-search-empty' },
          h('span', null, isSearching ? text(`未找到与「${trimmedSearch}」匹配的设置项`, `No settings match "${trimmedSearch}"`) : text('当前没有偏离默认值的已修改设置项', 'No settings have been modified from defaults')),
          h(Uy, { variant: 'secondary', size: 'sm', type: 'button', 'data-testid': 'agy-settings-search-empty-clear', onClick: () => { setSearchQuery(''); setOnlyModified(false); } }, isSearching ? text('清除搜索', 'Clear search') : text('返回模块卡片墙', 'Back to modules'))));

      return h('div',{className:'pt-stack'},
        env.settingsError()&&h('div',{role:'alert'},env.settingsError()),
        h('div',{className:'pt-settings-search-bar','data-testid':'agy-settings-search-bar'},
          options.enabled&&h('label',{className:'pt-search pt-settings-search'},
            icon('search',15,{className:'text-muted-foreground shrink-0','aria-hidden':true}),
            h('input',{
              type:'search',
              value:searchQuery,
              'data-testid':'agy-settings-search',
              'aria-label':text('搜索设置项','Search settings'),
              placeholder:text('跨模块秒搜任意设置名称、说明或关键词…','Search any setting across all modules...'),
              onChange:e=>{disarmReset();setSearchQuery(String(e?.target?.value??''));},
              onKeyDown:e=>{if(e?.key==='Escape'&&searchQuery){e.stopPropagation?.();setSearchQuery('');}}
            }),
            searchQuery&&h('button',{
              type:'button',
              className:'pt-settings-search-clear',
              'data-testid':'agy-settings-search-clear',
              'aria-label':text('清除搜索','Clear search'),
              title:text('清除搜索','Clear search'),
              onClick:()=>setSearchQuery('')
            },'×')),
          options.enabled&&isSearching&&searchMatches!=null&&h('span',{className:'pt-muted tabular-nums','data-testid':'agy-settings-search-count'},text(`找到 ${searchMatches} 项`,`${searchMatches} matches`)),
          options.enabled&&h('button',{
            type:'button',
            className:'pt-settings-pill-btn tabular-nums',
            'aria-pressed':onlyModified,
            'data-testid':'agy-settings-modified-filter',
            onClick:()=>{disarmReset();setOnlyModified(v=>!v);}
          },text(`仅看已改 (${modifiedCount})`,`Modified (${modifiedCount})`)),
          h('div',{className:'pt-settings-master-pill','data-testid':'agy-setting-row-enabled',style:!options.enabled?{marginLeft:'auto'}:undefined},
            h('span',null,options.enabled?text('总开关','Enabled'):text('启用 Antigravity Max','Enable Antigravity Max')),
            h(XP,{checked:options.enabled,onCheckedChange:value=>{void env.change({enabled:value});},'aria-label':text('启用 Antigravity Max','Enable Antigravity Max'),'data-testid':'agy-setting-enabled'}))),
        options.enabled
          ?(isFilteringAll
              ? filteredAllBody
              : h('div',{className:activeDrawerMod?'pt-drawer-layout':'','data-testid':'agy-settings-shell'},
                  h(ModulesCenter,{
                    active:true,
                    embedded:true,
                    includeSystemCard:true,
                    selectedId:activeDrawerMod,
                    canConfigureModule:id=>moduleDrawerGroups(id).length>0,
                    onSelectModule:id=>setDrawerKey(activeDrawerMod===id?'':id)
                  }),
                  renderCompanionDrawer()))
          :h(R.Fragment,null,
              h('div',{className:'pt-card',style:{padding:'20px 18px',textAlign:'center'}},
                h('div',{style:{fontWeight:600,marginBottom:4}},text('Antigravity Max 已暂停','Antigravity Max is paused')),
                h('div',{className:'pt-muted'},text('所有增强功能已临时挂起，你的个性化设置与历史数据均安全保留。打开右上角开关即可恢复。','All enhancements are temporarily suspended; your settings and telemetry remain intact.'))),
              h(About)),
        options.enabled && !isSearching && h('div',{className:'pt-reset-row'},
          confirmReset && button('取消',disarmReset,{type:'button','data-testid':'agy-settings-reset-cancel'}),
          h(Uy,{
            variant:'ghost',
            size:'sm',
            type:'button',
            className:confirmReset?'pt-reset-confirm':undefined,
            'data-testid':'agy-settings-reset-btn',
            'data-confirm':confirmReset?'true':undefined,
            onClick:handleResetClick
          },confirmReset?text('确认恢复默认？','Confirm reset?'):t('恢复默认设置'))),
        h(MultiAccountRiskModal,{open:riskOpen,onConfirm:()=>{setRiskOpen(false);void env.change({multiAccount:true});},onCancel:()=>setRiskOpen(false)}));
    }
    let savedSearchState={query:'',project:'all',scope:'all',includeArchived:false,results:[],scanned:0,truncated:false};
    function SessionSearch(){
      useData();
      const opts=env.options();
      const inputRef=R.useRef(null);
      const seqRef=R.useRef(0);
      const [query,setQuery]=R.useState(()=>savedSearchState.query);
      const [project,setProject]=R.useState(()=>savedSearchState.project);
      const [scope,setScope]=R.useState(()=>savedSearchState.scope);
      const [includeArchived,setIncludeArchived]=R.useState(()=>savedSearchState.includeArchived);
      const [results,setResults]=R.useState(()=>savedSearchState.results);
      const [scanned,setScanned]=R.useState(()=>savedSearchState.scanned);
      const [truncated,setTruncated]=R.useState(()=>savedSearchState.truncated);
      const [searching,setSearching]=R.useState(false);
      const [err,setErr]=R.useState('');
      const [copyResult,setCopyResult]=R.useState(null);
      const dir=env.adapter?.conversationDirectory?.()||{projects:[],byId:{},subagentIds:[]};
      const focusTrigger=env.searchFocusSeq?.()||0;
      R.useEffect(()=>{inputRef.current?.focus?.();inputRef.current?.select?.();},[focusTrigger]);
      R.useEffect(()=>{
        savedSearchState={query,project,scope,includeArchived,results,scanned,truncated};
      },[query,project,scope,includeArchived,results,scanned,truncated]);
      R.useEffect(()=>{
        const q=query.trim();
        const validLen=Boolean(q&&(/[^\x00-\x7f]/.test(q)||q.length>=2));
        if(!validLen){
          seqRef.current++;
          setSearching(false);
          setErr('');
          setResults([]);
          setScanned(0);
          setTruncated(false);
          return;
        }
        const seq=++seqRef.current;
        setSearching(true);
        const timer=setTimeout(async()=>{
          try{
            const freshDir=env.adapter?.conversationDirectory?.()||{projects:[],byId:{},subagentIds:[]};
            let conversationIds;
            const excludeSet=new Set(freshDir.subagentIds||[]);
            if(!includeArchived){
              for(const [cid,meta] of Object.entries(freshDir.byId||{})){
                if(meta?.archived)excludeSet.add(cid);
              }
            }
            if(project!=='all'){
              const bucket=(freshDir.projects||[]).find(p=>p.id===project);
              conversationIds=(bucket?.conversationIds||[]).filter(cid=>!excludeSet.has(cid));
              if(!conversationIds.length){
                if(seq===seqRef.current){setResults([]);setScanned(0);setTruncated(false);setErr('');setSearching(false);}
                return;
              }
            }
            const res=await env.request('sessions.search',{
              query:q,
              scope,
              ...(conversationIds?{conversationIds}:{excludeIds:[...excludeSet].slice(0,500)})
            });
            if(seq!==seqRef.current)return;
            setResults(Array.isArray(res?.results)?res.results:[]);
            setScanned(Number(res?.scannedConversations||0));
            setTruncated(Boolean(res?.truncated));
            setErr('');
          }catch(e){
            if(seq===seqRef.current)setErr(e?.message||text('搜索失败','Search failed'));
          }finally{
            if(seq===seqRef.current)setSearching(false);
          }
        },180);
        return()=>clearTimeout(timer);
      },[query,project,scope,includeArchived]);

      const kindLabel=kind=>kind==='prompt'?text('提问','Prompt')
        :kind==='response'?text('回复','Reply')
        :kind==='code'?text('代码','Code')
        :kind==='command'?text('命令','Command')
        :text('输出','Output');
      const renderSnippet=hit=>{
        const s=String(hit.snippet||'');
        const idx=Number(hit.matchIndex);
        const len=Number(hit.matchLength);
        if(!Number.isInteger(idx)||idx<0||!Number.isInteger(len)||len<=0||idx+len>s.length)return s;
        return h(R.Fragment,null,s.slice(0,idx),h('mark',{className:'pt-search-mark'},s.slice(idx,idx+len)),s.slice(idx+len));
      };
      const isMac=env.isMac??(typeof navigator!=='undefined'&&/Mac|iPod|iPhone|iPad/i.test(navigator.platform||navigator.userAgent||''));
      const shortcutHint=isMac?'⌘⌥F':'Ctrl+Alt+F';
      const projectItems=[['all',text('全部项目','All projects')],...(dir.projects||[]).map(p=>[p.id,p.label])];
      const scopeItems=[['all',text('全部内容','All content')],['text',text('对话正文','Messages')],['code',text('代码与命令','Code & commands')]];
      const qTrim=query.trim();
      const readyQuery=Boolean(qTrim&&(/[^\x00-\x7f]/.test(qTrim)||qTrim.length>=2));

      return h('div',{className:'pt-stack','data-testid':'agy-session-search-panel'},
        h('div',{className:'pt-row'},
          h('label',{className:'pt-search'},
            icon('search',16),
            h('input',{
              ref:inputRef,
              type:'search',
              value:query,
              onChange:e=>setQuery(e.target.value),
              placeholder:text('搜索历史会话的提问、回复、代码块与终端命令…','Search prompts, replies, code blocks, and terminal commands…'),
              'aria-label':text('搜索历史会话','Search session history'),
              'data-testid':'agy-session-search-input'
            }),
            opts.sessionSearchShortcut&&h('span',{className:'pt-search-kbd'},shortcutHint)),
          h('div',{className:'pt-toolbar'},
            projectItems.length>1&&h(Select,{value:projectItems.some(([k])=>k===project)?project:'all',onChange:setProject,label:text('项目范围','Project'),testId:'agy-session-search-project',items:projectItems}),
            h(Select,{value:scope,onChange:setScope,label:text('匹配范围','Scope'),testId:'agy-session-search-scope',items:scopeItems}),
            h('label',{className:'pt-acct-autoswitch',style:{cursor:'pointer',userSelect:'none'}},
              h('input',{type:'checkbox',checked:includeArchived,onChange:e=>setIncludeArchived(e.target.checked),'data-testid':'agy-session-search-archived'}),
              h('span',null,text('含已归档','Include archived'))))),
        err&&h('div',{role:'alert',className:'pt-proxy-feedback','data-tone':'error'},err),
        card(
          readyQuery
            ?(searching?text('正在检索历史会话…','Searching transcripts…'):text(`找到 ${results.length} 条匹配${truncated?'（已达单次显示上限）':''}`,`${results.length} matches${truncated?' (limit reached)':''}`))
            :text('会话全文检索','Full-text session search'),
          !readyQuery
            ?h('div',{className:'p-6 text-center pt-muted','data-testid':'agy-session-search-empty'},text('输入至少 2 个英文字符或 1 个中文字符，即可秒搜全部历史对话、代码片段与执行过的终端命令。','Enter at least 2 ASCII characters or 1 CJK character to search across historical messages, code blocks, and terminal commands.'))
            :(!searching&&!results.length)
              ?h('div',{className:'p-6 text-center pt-muted','data-testid':'agy-session-search-no-results'},text(`在已扫描的 ${scanned} 个会话中未找到匹配内容`,`No matches found across ${scanned} scanned conversations`))
              :h('div',{className:'pt-search-list','data-testid':'agy-session-search-results'},
                  ...results.map((hit,idx)=>{
                    const meta=dir.byId?.[hit.conversationId];
                    const convTitle=meta?.title||hit.fallbackTitle||hit.conversationId;
                    const projLabel=meta?.projectName||'';
                    const key=`${hit.conversationId}:${hit.stepIndex}:${idx}`;
                    const mono=hit.kind==='code'||hit.kind==='command'||hit.kind==='output';
                    return h('div',{
                      key,
                      role:'button',
                      tabIndex:0,
                      className:'pt-search-item',
                      'data-testid':'agy-session-search-hit',
                      'data-conversation-id':hit.conversationId,
                      'data-turn':hit.turnNumber!=null?String(hit.turnNumber):'',
                      onClick:()=>env.jumpToSearchHit?.({...hit,projectId:meta?.projectId||''}),
                      onKeyDown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();env.jumpToSearchHit?.({...hit,projectId:meta?.projectId||''});}}
                    },
                      h('div',{className:'pt-search-main'},
                        h('div',{className:'pt-search-meta'},
                          projLabel&&h('span',{className:'pt-search-badge'},projLabel),
                          h('span',{className:'pt-search-title',title:convTitle},convTitle),
                          h('span',{className:'pt-search-badge','data-kind':hit.kind},hit.turnNumber!=null?`#${hit.turnNumber} ${kindLabel(hit.kind)}`:kindLabel(hit.kind)),
                          meta?.archived&&h('span',{className:'pt-search-badge'},text('已归档','Archived')),
                          h('span',{className:'pt-muted tabular-nums',style:{marginLeft:'auto'}},time(hit.timestampMs))),
                        h('div',{className:'pt-search-snippet','data-mono':mono?'true':undefined},renderSnippet(hit))),
                      hit.copyText&&h(Uy,{
                        variant:'secondary',
                        size:'sm',
                        type:'button',
                        className:'shrink-0',
                        'data-testid':'agy-session-search-copy',
                        'aria-live':'polite',
                        onClick:async e=>{
                          e.stopPropagation();
                          const result={key,ok:false};
                          try{
                            await navigator.clipboard.writeText(hit.copyText);
                            result.ok=true;
                          }catch{}
                          setCopyResult(result);
                          setTimeout(()=>setCopyResult(cur=>cur===result?null:cur),1600);
                        }
                      },copyResult?.key===key
                        ? (copyResult.ok?t('已复制'):text('复制失败','Copy failed'))
                        : (hit.kind==='command'?text('复制命令','Copy cmd'):text('复制代码','Copy code'))));
                  })),
          readyQuery&&scanned>0?h('span',{className:'pt-muted tabular-nums'},text(`已扫描 ${scanned} 个会话`,`Scanned ${scanned} chats`)):null));
    }
    function UninstallModuleModal({target,busy,error,onConfirm,onCancel}){
      const [purge,setPurge]=R.useState(false);
      R.useEffect(()=>{if(target)setPurge(false);},[target?.id]);
      if(!target)return null;
      const lang=env.options().language;
      const modTitle=target.displayName?.[lang]||target.displayName?.['zh-CN']||target.id;
      return h(ModalFrame,{open:true,title:text(`卸载模块：${modTitle}`,`Uninstall module: ${modTitle}`),onClose:busy?undefined:onCancel,testId:'agy-module-uninstall-dialog'},
        h('div',{className:'pt-stack',style:{gap:12}},
          h('div',{style:{fontSize:13,lineHeight:1.6}},text('卸载后将立即从当前窗口移除该模块的运行代码、界面项与相关服务（免重启生效）。默认保留你已保存的设置与数据，方便日后重新安装无缝恢复。','Uninstalling immediately unloads this module\'s code, UI controls, and services without restarting. Your saved settings and data are kept by default so reinstalling restores everything seamlessly.')),
          h('label',{style:{display:'flex',alignItems:'flex-start',gap:8,padding:'10px 12px',borderRadius:8,border:'1px solid var(--border)',background:'color-mix(in srgb,var(--secondary) 45%,transparent)',cursor:'pointer',fontSize:12,lineHeight:1.5}},
            h('input',{type:'checkbox',checked:purge,disabled:busy,'data-testid':'agy-module-purge-checkbox',onChange:e=>setPurge(e.target.checked),style:{marginTop:2}}),
            h('span',null,text('同时清除该模块的本地配置与凭据数据（不可恢复）','Also delete local configuration and credential data for this module (irreversible)'))),
          error&&h('div',{role:'alert',className:'text-error',style:{fontSize:12}},error),
          h('div',{style:{display:'flex',justifyContent:'flex-end',gap:8,paddingTop:4}},
            h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:busy,'data-testid':'agy-module-uninstall-cancel',onClick:onCancel},t('取消')),
            h(Uy,{variant:'primary',size:'sm',type:'button',disabled:busy,'data-testid':'agy-module-uninstall-confirm',onClick:()=>onConfirm(purge)},busy?text('正在卸载…','Uninstalling…'):text('确认卸载','Uninstall')))));
    }
    function ModulesCenter({active=true,embedded=false,includeSystemCard=false,selectedId='',onSelectModule=null,canConfigureModule=null}={}){
      if(!embedded)useDataWhen(active);
      const lang=env.options().language;
      const [busyId,setBusyId]=R.useState('');
      const [actionError,setActionError]=R.useState('');
      const [uninstallTarget,setUninstallTarget]=R.useState(null);
      const [modFilter,setModFilter]=R.useState('all');
      R.useEffect(()=>{void env.loadModules?.();},[]);
      const rawList=env.modules?.()||[];
      const baseList=rawList.length>0?rawList:(includeSystemCard?FALLBACK_MODULES_META.map(m=>({...m,active:hasMod(m.id),bytes:0})):[]);
      const fmtSize=bytes=>{
        const val=Number(bytes)||0;
        if(val<=0)return text('0 KB 内存占用','0 KB in memory');
        return val>=1024*1024?`${(val/(1024*1024)).toFixed(1)} MB`:`${Math.max(1,Math.round(val/1024))} KB`;
      };
      const localized=(bag,fallback='')=>{
        if(!bag||typeof bag!=='object')return fallback;
        if(lang==='en'||lang==='ja'||lang==='ko')return bag.en||bag['zh-CN']||fallback;
        if(lang==='zh-TW'||lang==='yue')return bag['zh-TW']||toTw(bag['zh-CN']||fallback);
        return bag['zh-CN']||bag.en||fallback;
      };
      const handleInstall=async mod=>{
        if(busyId)return;
        setBusyId(mod.id);setActionError('');
        try{await env.installModule?.(mod.id);}
        catch(e){setActionError(e?.message||text('模块安装失败','Module install failed'));}
        finally{setBusyId('');}
      };
      const runBatch=async(key,fn,fallbackError)=>{
        if(busyId)return;
        setBusyId(key);setActionError('');
        try{await fn();}
        catch(e){setActionError(e?.message||fallbackError);}
        finally{setBusyId('');}
      };
      const offlineInput=R.useRef?R.useRef(null):{current:null};
      const handleOfflineFile=ev=>{
        const file=ev?.target?.files?.[0];
        if(ev?.target)ev.target.value='';
        if(file)void runBatch('__offline__',()=>env.importOfflineModules?.(file),text('离线包导入失败','Offline import failed'));
      };
      const handleUninstall=async purge=>{
        if(!uninstallTarget||busyId)return;
        const targetId=uninstallTarget.id;
        setBusyId(targetId);setActionError('');
        try{
          await env.uninstallModule?.(targetId,purge);
          if(selectedId===targetId)onSelectModule?.('');
          setUninstallTarget(null);
        }
        catch(e){setActionError(e?.message||text('模块卸载失败','Module uninstall failed'));}
        finally{setBusyId('');}
      };
      const coreCount=baseList.filter(m=>m.category!=='optional-pack').length;
      const missingRecommended=baseList.filter(m=>m.category!=='optional-pack'&&!m.active&&m.source!=='dev-local').length;
      const updatable=baseList.filter(m=>m.updateAvailable||m.needsRepair).length;
      const cleanupPending=baseList.some(m=>m.cleanupPending);
      const optCount=baseList.filter(m=>m.category==='optional-pack').length;
      const activeList=baseList.filter(m=>m.active);
      const totalBytes=activeList.reduce((sum,m)=>sum+(Number(m.bytes)||0),0);
      const systemCard=includeSystemCard?{
        id:'__system__',
        isSystem:true,
        active:true,
        category:'system',
        displayName:{'zh-CN':'通用、备份与关于','zh-TW':'通用、備份與關於',en:'System, Backup & About'},
        description:{'zh-CN':'冷启动无感重开、已归档会话恢复、导出导入配置 JSON 与检查插件更新。',en:'Cold-start reopen, archived chats, JSON config backup, and plugin updates.'}
      }:null;
      const filteredBase=baseList.filter(m=>modFilter==='all'?true:modFilter==='optional'?m.category==='optional-pack':m.category!=='optional-pack');
      const filtered=systemCard&&modFilter!=='optional'?[...filteredBase,systemCard]:filteredBase;
      const archTip=text('插件来自独立的 agy-max-plugins 仓库，安装前校验签名；未安装的插件 0 内存占用并自动隐藏相关设置。断网时可导入离线包，开发者需显式挂载本地目录才会加载。','Plugins come from the separate agy-max-plugins repository and are signature-checked before install; uninstalled plugins use no memory and hide their settings. Offline packages can be imported; developer directories load only when mounted explicitly.');
      const canPortalTip=typeof Sy==='function'&&typeof R.useId==='function';
      const tipTrigger=h('span',{className:'pt-qbtn',role:'img','aria-label':archTip,title:canPortalTip?undefined:archTip},'?');
      return h('div',{className:'pt-stack','data-testid':'agy-modules-center'},
        h('div',{className:'pt-row'},
          baseList.length>0
            ?h(Tabs,{value:modFilter,onChange:setModFilter,testId:'agy-modules-filter',items:[
                ['all',text(`全部 (${baseList.length})`,`All (${baseList.length})`)],
                ['core',text(`推荐组合 (${coreCount})`,`Recommended (${coreCount})`)],
                ['optional',text(`按需选装 (${optCount})`,`Optional (${optCount})`)]
              ]})
            :h('span',{className:'pt-muted'},text('功能模块','Modules')),
          h('div',{className:'pt-toolbar'},
            baseList.length>0&&h('span',{className:'pt-muted tabular-nums'},totalBytes>0?text(`已启用 ${activeList.length}/${baseList.length} (${fmtSize(totalBytes)})`,`Active ${activeList.length}/${baseList.length} (${fmtSize(totalBytes)})`):text(`已启用 ${activeList.length}/${baseList.length} 个模块`,`Active ${activeList.length}/${baseList.length}`)),
            canPortalTip?h(Tip,{label:archTip},tipTrigger):tipTrigger,
            h(Uy,{variant:'ghost',size:'sm',type:'button','data-testid':'agy-modules-refresh',onClick:()=>{void env.loadModules?.(true);}},t('刷新')))),
        h('div',{className:'pt-toolbar','data-testid':'agy-modules-actions'},
          missingRecommended>0&&env.installRecommended&&h(Uy,{variant:'primary',size:'sm',type:'button',disabled:Boolean(busyId),'data-testid':'agy-modules-install-recommended',onClick:()=>void runBatch('__recommended__',()=>env.installRecommended(),text('推荐组合安装失败','Recommended install failed'))},busyId==='__recommended__'?text('安装中…','Installing…'):text(`一键安装推荐组合 (${missingRecommended})`,`Install recommended (${missingRecommended})`)),
          env.checkModuleUpdates&&h(Uy,{variant:'ghost',size:'sm',type:'button',disabled:Boolean(busyId),'data-testid':'agy-modules-check-updates',onClick:()=>void runBatch('__check__',()=>env.checkModuleUpdates(),text('检查更新失败','Update check failed'))},busyId==='__check__'?text('检查中…','Checking…'):text('检查插件更新','Check plugin updates')),
          updatable>0&&env.updateAllModules&&h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:Boolean(busyId),'data-testid':'agy-modules-update-all',onClick:()=>void runBatch('__update_all__',()=>env.updateAllModules(),text('插件更新失败','Plugin update failed'))},busyId==='__update_all__'?text('更新中…','Updating…'):text(`全部更新 (${updatable})`,`Update all (${updatable})`)),
          env.importOfflineModules&&h(Uy,{variant:'ghost',size:'sm',type:'button',disabled:Boolean(busyId),'data-testid':'agy-modules-import-offline',onClick:()=>offlineInput?.current?.click?.()},busyId==='__offline__'?text('导入中…','Importing…'):text('导入离线包','Import offline package')),
          env.importOfflineModules&&h('input',{ref:offlineInput,type:'file',accept:'.gz',style:{display:'none'},'data-testid':'agy-modules-offline-file',onChange:handleOfflineFile}),
          cleanupPending&&env.retryModuleCleanup&&h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:Boolean(busyId),'data-testid':'agy-modules-retry-cleanup',onClick:()=>void runBatch('__cleanup__',()=>env.retryModuleCleanup(),text('清理重试失败','Cleanup retry failed'))},text('重试未完成的清理','Retry pending cleanup'))),
        actionError&&h('div',{role:'alert',className:'pt-proxy-feedback','data-tone':'error'},actionError),
        !filtered.length
          ?h('div',{className:'p-6 text-center pt-muted'},text('正在读取模块列表…','Loading modules…'))
          :h('div',{className:'pt-mod-grid','data-testid':'agy-modules-grid'},
              ...filtered.map(mod=>{
                const titleText=localized(mod.displayName,mod.id);
                const descText=localized(mod.description,'');
                const isSys=Boolean(mod.isSystem);
                const isDev=!isSys&&mod.source==='dev-local';
                const isOpt=mod.category==='optional-pack';
                const isBusy=busyId===mod.id;
                const canOpen=Boolean((mod.active||isSys)&&typeof onSelectModule==='function'&&(canConfigureModule?.(mod.id)??true));
                const isSelected=selectedId===mod.id;
                return h('div',{
                  key:mod.id,
                  className:'pt-mod-card',
                  'data-active':String(Boolean(mod.active)),
                  'data-clickable':canOpen?'true':undefined,
                  'data-selected':isSelected?'true':undefined,
                  'data-testid':`agy-module-card-${mod.id}`,
                  onClick:canOpen?()=>onSelectModule(mod.id):undefined
                },
                  h('div',{style:{display:'flex',flexDirection:'column',gap:8}},
                    h('div',{className:'pt-mod-head'},
                      h('div',{className:'pt-mod-title-wrap'},
                        h('span',{className:'pt-mod-dot','data-active':String(Boolean(mod.active)),'aria-hidden':true}),
                        h('span',{className:'pt-mod-title',title:titleText},titleText),
                        isOpt&&h('span',{className:'pt-mod-opt-tag'},text('选装','Optional')),
                        !isSys&&mod.needsRepair&&h('span',{className:'pt-mod-opt-tag','data-testid':`agy-module-needs-repair-${mod.id}`,title:mod.error||''},text('需要更新','Needs update')),
                        !isSys&&mod.cleanupPending&&h('span',{className:'pt-mod-opt-tag','data-testid':`agy-module-cleanup-${mod.id}`,title:(mod.cleanupErrors||[]).join('\n')},text('待清理','Cleanup pending')),
                        isSys&&h('span',{className:'pt-mod-sys-tag'},text('全局','System'))),
                      isSys
                        ?h('span',{className:'pt-mod-sys-tag',style:{fontFamily:'var(--font-mono,ui-monospace,monospace)'}},`v${env.version}`)
                        :isDev
                          ?h('span',{className:'pt-mod-dev-badge',title:mod.localPath,'data-testid':`agy-module-dev-${mod.id}`},text('Dev 本地目录','Dev Local'))
                          :mod.active||mod.installed
                            ?h(Uy,{variant:'secondary',size:'sm',type:'button',disabled:Boolean(busyId),'data-testid':`agy-module-uninstall-${mod.id}`,onClick:ev=>{ev?.stopPropagation?.();setActionError('');setUninstallTarget(mod);}},isBusy?text('处理中…','Working…'):text('卸载','Uninstall'))
                            :h(Uy,{variant:'primary',size:'sm',type:'button',disabled:Boolean(busyId),'data-testid':`agy-module-install-${mod.id}`,onClick:ev=>{ev?.stopPropagation?.();void handleInstall(mod);}},isBusy?text('安装中…','Installing…'):text('安装','Install'))),
                    h('div',{className:'pt-mod-desc'},descText)),
                  h('div',{className:'pt-mod-foot'},
                    h('span',{style:{fontFamily:isSys?undefined:'var(--font-mono,ui-monospace,monospace)'}},isSys?text('含备份导出 / 检查更新','Backup / Updates'):(mod.installedVersion ? `${mod.id} v${mod.installedVersion}` : mod.id)),
                    h('span',{style:{display:'inline-flex',alignItems:'center',gap:8}},
                      !isSys&&!isDev&&(mod.updateAvailable||mod.needsRepair)&&env.updateModule&&h('button',{type:'button',className:'pt-mod-cfg-link',disabled:Boolean(busyId),'data-testid':`agy-module-update-${mod.id}`,onClick:ev=>{ev?.stopPropagation?.();void runBatch(mod.id,()=>env.updateModule(mod.id),text('插件更新失败','Plugin update failed'));}},isBusy?text('更新中…','Updating…'):mod.latestVersion?text(`更新到 v${mod.latestVersion}`,`Update to v${mod.latestVersion}`):text('获取兼容版本','Get compatible version')),
                      !isSys&&h('span',null,mod.active?(Number(mod.bytes)>0?text(`已加载 ${fmtSize(mod.bytes)}`,`Loaded ${fmtSize(mod.bytes)}`):text('已加载','Loaded')):(mod.hasSavedData?text('未加载 (已保留配置)','Unloaded (config saved)'):fmtSize(0))),
                      canOpen&&h('button',{type:'button',className:'pt-mod-cfg-link','data-testid':`agy-module-configure-${mod.id}`,onClick:ev=>{ev?.stopPropagation?.();onSelectModule(mod.id);}},isSelected?text('收起配置 ✕','Close ✕'):text('配置细项 ▸','Configure ▸')))));
              })),
        h(UninstallModuleModal,{target:uninstallTarget,busy:Boolean(uninstallTarget&&busyId===uninstallTarget.id),error:actionError,onConfirm:handleUninstall,onCancel:()=>{if(!busyId){setActionError('');setUninstallTarget(null);}}}));
    }
    const MCP_STATUS={
      loaded:['ok',text('已加载','Loaded')],
      'no-tools':['warning',text('已加载但没有工具','Loaded, no tools')],
      stale:['warning',text('这次启动没加载上','Not loaded this start')],
      'never-loaded':['error',text('从没加载成功过','Never loaded')],
      'command-missing':['error',text('找不到命令','Command not found')],
      'bad-config':['error',text('配置不完整','Incomplete config')],
      disabled:['muted',text('已禁用','Disabled')],
      'disabled-running':['warning',text('已禁用但进程还在跑','Disabled but still running')]
    };
    const mcpReason=s=>({
      loaded:text(`${s.toolCount} 个工具，${time(s.loadedAtMs)} 加载`,`${s.toolCount} tools, loaded ${time(s.loadedAtMs)}`),
      'no-tools':text('服务启动了，但没有报告任何工具。','The server started but reported no tools.'),
      stale:text(`上次成功加载在 ${time(s.loadedAtMs)}，这次启动没有加载上。检查命令、网络或 Antigravity 的 MCP 设置。`,`Last loaded ${time(s.loadedAtMs)}; not loaded this start. Check the command, network or Antigravity's MCP settings.`),
      'never-loaded':text('Antigravity 从没记录过它的工具。检查命令和参数，或在 Antigravity 的 MCP 设置里看报错。','Antigravity never recorded its tools. Check command and args, or see errors in Antigravity MCP settings.'),
      'command-missing':text(`系统里找不到「${s.command}」。常见原因：Node / Python 装在 nvm、conda 里，Antigravity 从程序坞启动时读不到。把 command 改成完整路径就行。`,`"${s.command}" is not on PATH. Often Node/Python live in nvm or conda, which apps launched from the Dock cannot see. Use the full path.`),
      'bad-config':text('缺少 command 或 serverUrl。','Missing command or serverUrl.'),
      disabled:'',
      'disabled-running':text(`进程 ${s.pids.join(', ')} 还在跑。重启 Antigravity 可以清掉。`,`Process ${s.pids.join(', ')} is still running; restarting Antigravity clears it.`)
    }[s.status]||'');
    function Tone({tone,children}){const color=tone==='ok'?'var(--success)':tone==='error'?'var(--error)':tone==='warning'?'var(--warning)':'var(--muted-foreground)';return h('span',{style:{color,fontWeight:500,whiteSpace:'nowrap'}},children);}
    function Diagnostics({active}){
      const [hidden,setHidden]=R.useState(null),[mcp,setMcp]=R.useState(null),[guard,setGuard]=R.useState(null),[busy,setBusy]=R.useState(false);
      const [errors,setErrors]=R.useState({}),[copiedPath,setCopiedPath]=R.useState(''),[togglingMcp,setTogglingMcp]=R.useState({});
      const dir=env.adapter?.conversationDirectory?.()||{byId:{},subagentIds:[]};
      const load=async()=>{
        setBusy(true);
        const knownIds=[...Object.keys(dir.byId||{}),...(dir.subagentIds||[])];
        const version=navigator.userAgent.match(/Antigravity\/([0-9.]+)/)?.[1]||'';
        // An empty sidebar list means it has not loaded yet; comparing against it would call every conversation hidden.
        const [h1,m1,g1]=await Promise.allSettled([
          knownIds.length?env.request('diagnostics.hiddenSessions',{knownIds},30000):Promise.resolve({notReady:true,sessions:[]}),
          env.request('diagnostics.mcp',{},30000),
          env.request('diagnostics.clientVersion',{version},30000)
        ]);
        const msg=r=>r.status==='rejected'?String(r.reason?.message||r.reason):'';
        setHidden(h1.value||null);setMcp(m1.value||null);setGuard(g1.value||null);
        setErrors({hidden:msg(h1),mcp:msg(m1),guard:msg(g1)});
        setBusy(false);
      };
      R.useEffect(()=>{if(active)void load();},[active]);
      const remote=hidden?.remote||mcp?.remote||guard?.remote;
      const mcpRowKey=sv=>`${sv.scope||''}/${sv.plugin||''}/${sv.name}`;
      const toggleMcp=async(sv,enabled)=>{
        const key=mcpRowKey(sv);
        // Per row: each switch refreshes only its own server, so the others stay usable meanwhile.
        if(remote||busy||key in togglingMcp)return;
        setTogglingMcp(prev=>({...prev,[key]:enabled}));
        setErrors(prev=>({...prev,mcp:''}));
        try{
          const next=await env.request('diagnostics.toggleMcp',{plugin:sv.plugin||'',name:sv.name,scope:sv.scope||'',enabled},30000);
          setMcp(next);
        }catch(e){
          setErrors(prev=>({...prev,mcp:String(e?.message||e)}));
        }finally{
          setTogglingMcp(prev=>{const rest={...prev};delete rest[key];return rest;});
        }
      };
      const anyToggling=Object.keys(togglingMcp).length>0;
      const errBox=e=>e&&h('div',{role:'alert',className:'pt-alert text-error text-sm'},e);
      const copyPath=async path=>{try{await env.writeClipboardText(path);setCopiedPath(path);}catch{}};
      const inConversation=/^\/c\//.test(location.pathname);
      const probes=[
        [text('插件主界面','Plugin UI'),!globalThis.__agyCompatibilityError,globalThis.__agyCompatibilityError||''],
        [text('侧栏会话列表','Sidebar conversation list'),Object.keys(dir.byId||{}).length>0,''],
        [text('输入框','Composer'),Boolean(document.querySelector('.surface-composer-card')),''],
        [text('模型选择器','Model selector'),Boolean(document.querySelector('[data-testid="model-selector-trigger"]')),''],
        ...(inConversation?[[text('对话内容区','Conversation view'),Boolean(document.querySelector('[data-testid="conversation-view"]')),'']]:[])
      ];
      return h('div',{className:'pt-stack','data-testid':'agy-diagnostics'},
        h('div',{className:'pt-row'},h('span',{className:'pt-muted'},text('检查这台电脑上的 Antigravity 会话、MCP 服务与客户端快照，可直接开启或关闭 MCP 服务。','Check Antigravity conversations, MCP servers, and index snapshots on this computer, and toggle MCP servers.')),
          h(Refresh,{onClick:()=>{if(!anyToggling)void load();},busy:busy||anyToggling,label:text('重新检查','Check again'),testId:'agy-diagnostics-refresh'})),
        remote&&h('div',{className:'pt-acct-warn-box'},text('这是 SSH 远端窗口。诊断只检查本机，请在本机窗口打开。','This is an SSH window. Diagnostics only check this computer; open them from a local window.')),
        card(text('会话找回','Conversation recovery'),h('div',{className:'p-4 pt-stack','data-testid':'agy-hidden-sessions'},
          h('div',{className:'pt-muted text-sm'},text('硬盘上还在、但侧栏看不到的会话（子智能体会话本来就不在侧栏，已排除）。','Conversations still on disk that the sidebar does not show (subagent chats are excluded; they never appear there).')),
          errBox(errors.hidden),
          hidden?.notReady?h('div',{className:'pt-muted'},text('侧栏会话列表还没加载好，稍后点「重新检查」。','The sidebar list has not loaded yet; check again shortly.'))
          :!hidden?h('div',{className:'pt-muted'},busy?text('检查中…','Checking…'):'-')
          :!hidden.sessions.length?h(Tone,{tone:'ok'},text(`没有发现丢失的会话（侧栏认识 ${Object.keys(dir.byId||{}).length} 个会话）。`,`No missing conversations (${Object.keys(dir.byId||{}).length} in the sidebar).`))
          :h(R.Fragment,null,
            h('div',null,text(`找到 ${hidden.sessions.length} 个侧栏外的会话。打不开的话，用「复制 Markdown」把内容拿出来。`,`${hidden.sessions.length} conversations are not in the sidebar. If one will not open, copy it as Markdown.`)),
            h('div',{className:'pt-table-wrap'},h('table',{className:'pt-table'},h('tbody',null,...hidden.sessions.map(sess=>h('tr',{key:sess.id},
              h('td',null,h('div',{className:'pt-label',title:sess.id},sess.title||sess.id),h('div',{className:'pt-muted',style:{fontSize:12}},`${time(sess.updatedAtMs)} · ${(sess.bytes/1048576).toFixed(1)} MB`)),
              h('td',{className:'numeric',style:{whiteSpace:'nowrap'}},
                h(Uy,{variant:'secondary',size:'sm',type:'button','data-testid':'agy-hidden-open',onClick:()=>{void env.navigateToConversation?.(sess.id);}},text('打开','Open')),' ',
                h(Uy,{variant:'ghost',size:'sm',type:'button','data-testid':'agy-hidden-copy',onClick:()=>{void env.copyConversationMarkdown?.(sess.id);}},text('复制 Markdown','Copy Markdown')))))))))) ),
        card(text('MCP 状态','MCP status'),h('div',{className:'p-4 pt-stack','data-testid':'agy-mcp-status'},
          errBox(errors.mcp),
          ...(mcp?.configs||[]).filter(c=>c.error).map(c=>h('div',{key:c.path,className:'pt-acct-warn-box'},
            text(`配置文件写错了，整个文件被跳过：${c.path}${c.error.line?`（第 ${c.error.line} 行附近）`:''}`,`Config file is invalid and skipped: ${c.path}${c.error.line?` (near line ${c.error.line})`:''}`),h('br'),h('code',null,c.error.message))),
          !mcp?h('div',{className:'pt-muted'},busy?text('检查中…','Checking…'):'-')
          :!mcp.servers?.length?h('div',{className:'pt-muted'},text('没有配置任何 MCP 服务。','No MCP servers configured.'))
          :h('div',{className:'pt-table-wrap'},h('table',{className:'pt-table'},
            h('thead',null,h('tr',null,
              ...[text('服务','Server'),text('状态','Status'),text('说明','Details')].map((label,idx)=>h('th',{key:idx},label)),
              h('th',{key:'toggle',className:'numeric'},text('启用','Enabled')))),
            h('tbody',null,...mcp.servers.map(sv=>{
              const rowKey=mcpRowKey(sv);
              const isToggling=rowKey in togglingMcp;
              const [tone,label]=isToggling
                ?['muted',togglingMcp[rowKey]?text('开启中…','Enabling…'):text('关闭中…','Disabling…')]
                :(MCP_STATUS[sv.status]||['muted',sv.status]);
              const reason=mcpReason(sv);
              const extraErr=sv.error&&(sv.status==='never-loaded'||sv.status==='stale')?sv.error:'';
              return h('tr',{key:rowKey,'data-mcp-status':sv.status},
                h('td',null,h('div',{className:'pt-label'},sv.name),h('div',{className:'pt-muted',style:{fontSize:12}},sv.plugin?text(`插件 ${sv.plugin}`,`Plugin ${sv.plugin}`):text('全局配置','Global config'))),
                h('td',null,h(Tone,{tone},label)),
                h('td',{style:{fontSize:12}},reason,extraErr&&h('div',{className:'pt-muted',style:{fontSize:11,marginTop:reason?2:0}},extraErr)),
                h('td',{className:'numeric',style:{whiteSpace:'nowrap'}},
                  h(XP,{
                    checked:isToggling?togglingMcp[rowKey]:!sv.disabled,
                    disabled:Boolean(remote||busy||isToggling),
                    onCheckedChange:next=>{void toggleMcp(sv,Boolean(next));},
                    'aria-label':text(`${sv.disabled?'开启':'关闭'} MCP 服务 ${sv.name}`,`${sv.disabled?'Enable':'Disable'} MCP server ${sv.name}`),
                    'data-testid':`agy-mcp-toggle-${sv.plugin?`${sv.plugin}_`:''}${sv.name}`
                  })));
            }))))) ),
        card(text('客户端升级守护','Client update guard'),h('div',{className:'p-4 pt-stack','data-testid':'agy-upgrade-guard'},
          errBox(errors.guard||guard?.snapshotError),
          h('div',null,text(`当前 Antigravity ${guard?.version||navigator.userAgent.match(/Antigravity\/([0-9.]+)/)?.[1]||'-'}`,`Antigravity ${guard?.version||'-'}`)),
          guard?.lastUpgrade?h('div',{className:'pt-stack'},
            h('div',null,text(`上次升级：${guard.lastUpgrade.from} → ${guard.lastUpgrade.to}（${time(guard.lastUpgrade.atMs)}）`,`Last update: ${guard.lastUpgrade.from} → ${guard.lastUpgrade.to} (${time(guard.lastUpgrade.atMs)})`)),
            guard.lastUpgrade.before
              ?h('div',null,text(`会话文件 ${guard.lastUpgrade.before.files} → ${guard.lastUpgrade.after.files}，会话目录 ${guard.lastUpgrade.before.summaries??'-'} → ${guard.lastUpgrade.after.summaries??'-'}`,`Files ${guard.lastUpgrade.before.files} → ${guard.lastUpgrade.after.files}, index ${guard.lastUpgrade.before.summaries??'-'} → ${guard.lastUpgrade.after.summaries??'-'}`))
              :h('div',{className:'pt-muted'},text('那次升级前还没有快照可比。','No snapshot from before that update.')),
            guard.lastUpgrade.missingCount>0
              ?h('div',{className:'pt-acct-warn-box'},text(`升级前快照里有、现在硬盘上没了的会话 ${guard.lastUpgrade.missingCount} 个：`,`${guard.lastUpgrade.missingCount} conversations in the pre-update snapshot are gone from disk:`),h('br'),guard.lastUpgrade.missing.map(m=>m.title||m.id).join('、'))
              :guard.lastUpgrade.before&&h(Tone,{tone:'ok'},text('会话文件一个没少。','No conversation files are missing.')))
          :h('div',{className:'pt-muted'},text('装上守护后还没遇到过升级。','No update seen since the guard was installed.')),
          h('div',{className:'pt-stack'},h('div',{className:'text-sm font-medium'},text('界面挂载检查（当前页面）','Mount check (this page)')),
            ...probes.map(([label,ok,detail])=>h('div',{key:label,style:{fontSize:13}},h(Tone,{tone:ok?'ok':'warning'},ok?'✓':'⚠'),' ',label,!ok&&h('span',{className:'pt-muted'},` — ${detail||text('当前页面没找到。如果你正开着它，说明新版本改了页面结构。','Not found on this page. If it is open, the new version changed the page structure.')}`)))),
          h('div',{className:'pt-stack'},h('div',{className:'text-sm font-medium'},text('会话目录快照（每天一份，保留 3 份；插件不会自动写回 Antigravity）','Index snapshots (daily, keeps 3; never written back automatically)')),
            !(guard?.snapshots||[]).length?h('div',{className:'pt-muted'},text('还没有快照。','No snapshots yet.'))
            :guard.snapshots.map(sn=>h('div',{key:sn.path,style:{fontSize:13,display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}},
              h('span',null,`${time(sn.atMs)} · ${sn.version} · ${text(`${sn.files} 个会话文件 / 目录 ${sn.summaries??'-'} 条`,`${sn.files} files / ${sn.summaries??'-'} index rows`)}`),
              h(Uy,{variant:'ghost',size:'sm',type:'button','data-testid':'agy-snapshot-copy-path',onClick:()=>{void copyPath(sn.path);}},copiedPath===sn.path?text('已复制路径','Path copied'):text('复制路径','Copy path'))))))));
    }
    function MemoryPanel({active}){
      return env.renderMemoryPanel?.({R,h,t,text,card,Select,Uy,TP,UP,XP,icon,active})||null;
    }
    function PageContent({active=true}){
      const rev=useDataWhen(active);
      const opts=env.options(),enabled=opts.enabled;
      const hasTelemetry=hasMod('telemetry');
      const defaultPageTab=hasTelemetry?'overview':'settings';
      const LEGACY_OVERVIEW_TABS=['requests','errors','quota','pricing'];
      const mapLegacyTab=raw=>hasTelemetry&&LEGACY_OVERVIEW_TABS.includes(raw)?'overview':raw==='modules'?'settings':raw;
      const [initTabInfo]=R.useState(()=>{
        const req=env.consumeRequestedTab?.();
        const raw=req||readSavedUiKey('agy-max:page-tab',PAGE_TAB_KEYS,defaultPageTab);
        return {
          tab:mapLegacyTab(raw),
          jump:hasTelemetry&&LEGACY_OVERVIEW_TABS.includes(req)?{target:req,seq:1}:null,
          settingsJump:raw==='modules'&&env.hasModuleCenter?{category:'modules',seq:1}:null
        };
      });
      const [tab,setTabState]=R.useState(initTabInfo.tab),[overviewJump,setOverviewJump]=R.useState(initTabInfo.jump),[settingsJump,setSettingsJump]=R.useState(initTabInfo.settingsJump),[busy,setBusy]=R.useState(false),[error,setError]=R.useState('');
      const setTab=next=>{
        const mapped=mapLegacyTab(next);
        setTabState(mapped);
        writeSavedUiKey('agy-max:page-tab',mapped);
        if(hasTelemetry&&LEGACY_OVERVIEW_TABS.includes(next))setOverviewJump(prev=>({target:next,seq:(prev?.seq||0)+1}));
        else if(next==='modules'&&env.hasModuleCenter)setSettingsJump(prev=>({category:'modules',seq:(prev?.seq||0)+1}));
      };
      R.useEffect(()=>{if(!active)return;const next=env.consumeRequestedTab?.();if(next)setTab(next);},[rev,active]);
      const pageTabs=[
        ...(hasTelemetry?[['overview','概览']]:[]),
        ...(hasMod('memory-guard')?[['memory',text('内存优化','Memory')]]:[]),
        ...(hasMod('workspace-nav')&&opts.sessionSearch?[['search',text('会话搜索','Search')]]:[]),
        ...(hasMod('workspace-nav')?[['diagnostics',text('诊断','Diagnostics')]]:[]),
        ['settings','设置']
      ];
      R.useEffect(()=>{
        if(!pageTabs.some(([k])=>k===tab))setTab(pageTabs[0]?.[0]||'settings');
      },[tab,pageTabs.map(([k])=>k).join('|')]);
      const tabNeedsDashboard=tab==='overview';
      const load=async(force=false)=>{if(!enabled||!hasTelemetry)return;setBusy(true);try{await env.loadDashboard(force);setError('');}catch(e){setError(e.message);}finally{setBusy(false);}};
      R.useEffect(()=>{
        if(!active||!enabled||!hasTelemetry||!tabNeedsDashboard)return;
        const curDash=env.dashboard?.();
        if(!curDash||Date.now()-(curDash.updatedAtMs||0)>15000)void load();
        const timer=setInterval(()=>{if(typeof document==='undefined'||document.visibilityState!=='hidden')void load();},60000);
        return()=>clearInterval(timer);
      },[active,enabled,hasTelemetry,tabNeedsDashboard,tab]);
      R.useEffect(()=>{if(active&&env.hasModuleCenter)void env.loadModules?.();},[active]);
      const dashboard=env.dashboard();
      const wideMode=enabled?(tab==='settings'?'settings':tab==='overview'?'overview':undefined):undefined;
      return h('div',{className:'pt-content'},
        h('header',{className:'pt-header','data-wide':wideMode},h('div',{className:'pt-brand'},BrandLogo(),h('h1',null,'Antigravity Max')),enabled&&h('div',{className:'pt-toolbar'},
          h(Tabs,{value:tab,onChange:setTab,testId:'agy-page-tabs',items:pageTabs}),
          hasTelemetry&&h(Refresh,{onClick:()=>{void load(true);},busy,testId:'agy-refresh-dashboard'}))),
        enabled&&error&&h('div',{role:'alert',className:'pt-alert text-error text-sm','data-wide':wideMode},error),
        h('div',{className:'pt-body','data-wide':enabled&&(tab==='overview'||tab==='search'||tab==='settings')?tab:undefined},
          !enabled?h(Settings,{preferModulesDefault:Boolean(env.hasModuleCenter),jumpCategory:settingsJump}):tab==='overview'&&hasTelemetry?h(Overview,{dashboard,active,loading:busy,loadError:error,jumpTarget:overviewJump}):tab==='memory'&&hasMod('memory-guard')?h(MemoryPanel,{active}):tab==='search'&&hasMod('workspace-nav')&&opts.sessionSearch?h(SessionSearch):tab==='diagnostics'&&hasMod('workspace-nav')?h(Diagnostics,{active}):h(Settings,{preferModulesDefault:Boolean(env.hasModuleCenter),jumpCategory:settingsJump})));
    }
    function Page(){
      const canObserve=typeof ResizeObserver==='function'||typeof IntersectionObserver==='function';
      const hostRef=R.useRef?R.useRef(null):{current:null};
      const mountedRef=R.useRef?R.useRef(!canObserve):{current:!canObserve};
      const intersectingRef=R.useRef?R.useRef(null):{current:null};
      const [visible,setVisible]=R.useState(!canObserve);
      const [mounted,setMounted]=R.useState(!canObserve);
      R.useEffect(()=>{
        if(!canObserve)return;
        const el=hostRef.current;
        if(!el)return;
        const sync=()=>{
          const docVisible=typeof document==='undefined'||document.visibilityState!=='hidden';
          const rects=el.getClientRects?.();
          const rect=el.getBoundingClientRect?.();
          const hasBox=Boolean(el.isConnected&&rects&&rects.length>0&&rect&&rect.width>0&&(mountedRef.current?rect.height>0:true));
          const next=Boolean(docVisible&&hasBox&&intersectingRef.current!==false);
          if(next&&!mountedRef.current){mountedRef.current=true;setMounted(true);}
          setVisible(prev=>prev===next?prev:next);
        };
        sync();
        let ro=null,io=null;
        if(typeof ResizeObserver==='function'){ro=new ResizeObserver(sync);ro.observe(el);}
        if(typeof IntersectionObserver==='function'){io=new IntersectionObserver(entries=>{intersectingRef.current=entries.some(e=>e.isIntersecting);sync();},{threshold:0});io.observe(el);}
        const onVis=()=>sync();
        if(typeof document!=='undefined')document.addEventListener('visibilitychange',onVis);
        return()=>{ro?.disconnect();io?.disconnect();if(typeof document!=='undefined')document.removeEventListener('visibilitychange',onVis);};
      },[]);
      return h('div',{ref:hostRef,className:'pt-page','data-agy-management-page':'','data-testid':'agy-management-page'},mounted?h('div',{className:'pt-page-scroll'},h(PageContent,{active:visible})):null);
    }
    function Sidebar(){return h('a',{href:'/powertools','data-testid':'agy-management-trigger','aria-current':location.pathname==='/powertools'?'page':undefined,className:`flex w-full items-center justify-start h-8 min-w-0 gap-1.5 px-2 py-1 rounded-lg text-secondary-foreground hover:bg-sidebar-muted ${location.pathname==='/powertools'?'bg-sidebar-muted text-foreground':''}`,onClick:event=>{if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&event.button===0){event.preventDefault();void env.adapter.router().navigate({to:'/powertools'});}}},icon('tune'),h('span',{className:'truncate'},'Antigravity Max'));}
    return{Page,Overview,Heatmap,EventTable,ModulesCenter,Diagnostics,Sidebar,AccountSwitcher,AddAccountModal,Quotas,Pricing,Settings,Progress,OverviewQuota,Outline,About,applySettingsSearchDom,dispose(){prismPanels?.dispose();style.remove();}};
  };
})();
