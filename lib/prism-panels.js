(() => {
  const SUPPORTED_LANGS = new Set(['zh-CN', 'zh-TW', 'yue', 'en', 'ja', 'ko']);
  const SENSITIVE_KEY_RE = /^(?:api[-_]?key|secret|password|passwd|access[-_]?token|refresh[-_]?token|credential|credentials)$/i;

  function sanitizeBundleForExport(input) {
    if (!input || typeof input !== 'object') return input;
    const stripProxyAuth = raw => {
      if (typeof raw !== 'string' || !raw.trim()) return '';
      try {
        const u = new URL(raw);
        if (!u.username && !u.password) return raw;
        const host = u.hostname.includes(':') && !u.hostname.startsWith('[') ? `[${u.hostname}]` : u.hostname;
        return `${u.protocol}//${host}${u.port ? `:${u.port}` : ''}`;
      } catch {
        return raw.replace(/\/\/[^@/]+@/, '//');
      }
    };
    const walk = val => {
      if (val === null || typeof val !== 'object') return val;
      if (Array.isArray(val)) return val.map(walk);
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (SENSITIVE_KEY_RE.test(k)) continue;
        if (k === 'proxyUrl' && typeof v === 'string') {
          out[k] = stripProxyAuth(v);
        } else {
          out[k] = walk(v);
        }
      }
      return out;
    };
    return walk(input);
  }

  function formatMb(bytesOrMb) {
    const val = Number(bytesOrMb);
    if (!Number.isFinite(val) || val <= 0) return '0.0 MB';
    return `${val.toFixed(1)} MB`;
  }

  function bytesToMb(bytes) {
    const num = Number(bytes);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return num / (1024 * 1024);
  }

  function createPrismPanels(deps = {}) {
    const R = deps.R || globalThis.React || {};
    const h = deps.h || R.createElement;
    const env = deps.env || {};
    const supported = name => deps.capabilities?.[name] !== false;
    const t = typeof deps.t === 'function' ? deps.t : v => v;
    const Frag = R.Fragment || Symbol.for('react.fragment');
    const useState = R.useState || (init => [typeof init === 'function' ? init() : init, () => {}]);
    const useEffect = R.useEffect || (() => {});
    const useRef = R.useRef || (init => ({ current: init }));

    let styleEl = null;
    if (typeof document !== 'undefined' && document?.createElement && document?.head?.append) {
      styleEl = document.createElement('style');
      styleEl.dataset.agyPrismPanelsStyle = '';
      styleEl.textContent = `
        .pt-settings-shell{display:grid;grid-template-columns:172px minmax(0,1fr);gap:22px;align-items:start}
        .pt-settings-aside{position:sticky;top:14px;display:flex;flex-direction:column;gap:6px;min-width:0}
        .pt-settings-main{min-width:0;display:flex;flex-direction:column;gap:16px}
        .pt-prism-catbar{display:flex;flex-direction:column;gap:2px;padding:0;border:0;background:transparent}
        .pt-prism-catbtn{position:relative;height:32px;padding:0 10px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--secondary-foreground);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:8px;width:100%;text-align:left;transition:background 120ms ease,color 120ms ease,border-color 120ms ease}
        .pt-prism-catbtn[data-group-start]{margin-top:13px}
        .pt-prism-catbtn[data-group-start]::before{content:'';position:absolute;left:8px;right:8px;top:-7px;height:1px;background:var(--border);pointer-events:none}
        .pt-prism-catbtn:hover{background:color-mix(in srgb,var(--secondary) 75%,transparent);color:var(--foreground)}
        .pt-prism-catbtn[aria-pressed=true]{background:color-mix(in srgb,var(--primary) 11%,var(--card));color:var(--foreground);border-color:color-mix(in srgb,var(--primary) 26%,var(--border));font-weight:500}
        .pt-prism-catbtn[aria-pressed=true] .pt-prism-caticon{color:var(--primary)}
        .pt-prism-catbtn:focus-visible,.pt-settings-verbtn:focus-visible,.pt-settings-disclosure-head:focus-visible{outline:2px solid var(--primary);outline-offset:-1px}
        .pt-prism-caticon{width:15px;height:15px;flex:none;color:var(--muted-foreground);display:inline-flex;align-items:center;justify-content:center}
        .pt-prism-catlabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
        .pt-prism-catbadge{font-size:10.5px;line-height:1;padding:2px 6px;border-radius:9999px;background:color-mix(in srgb,var(--primary) 14%,transparent);color:var(--primary);font-variant-numeric:tabular-nums;flex:none}
        .pt-settings-verbtn{margin-top:6px;padding:7px 10px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--muted-foreground);font:inherit;font-size:11.5px;font-variant-numeric:tabular-nums;display:flex;align-items:center;justify-content:space-between;gap:6px;cursor:pointer;width:100%;text-align:left;transition:background 120ms ease,color 120ms ease}
        .pt-settings-verbtn:hover{background:color-mix(in srgb,var(--secondary) 75%,transparent);color:var(--foreground)}
        .pt-settings-verpill{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;color:var(--primary);font-weight:500}
        .pt-settings-verdot{width:6px;height:6px;border-radius:50%;background:var(--primary);flex:none}
        .pt-settings-disclosure-head{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:0;background:transparent;color:var(--foreground);font:inherit;cursor:pointer;text-align:left;transition:background 120ms ease}
        .pt-settings-disclosure-head:hover{background:color-mix(in srgb,var(--secondary) 48%,transparent)}
        .pt-settings-disclosure-title{font-size:13.5px;font-weight:500;display:flex;flex-direction:column;gap:2px;min-width:0}
        .pt-settings-disclosure-sub{font-size:12px;font-weight:400;color:var(--muted-foreground)}
        .pt-settings-disclosure-meta{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted-foreground);flex-shrink:0;font-variant-numeric:tabular-nums}
        .pt-settings-disclosure-chev{display:inline-flex;transition:transform 150ms ease}
        .pt-settings-disclosure-head[aria-expanded=true] .pt-settings-disclosure-chev{transform:rotate(90deg)}
        .pt-settings-disclosure-body{border-top:1px solid var(--border)}
        .pt-prism-presets{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;padding:12px 14px}
        .pt-prism-preset{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 32%,var(--background));color:var(--foreground);text-align:left;cursor:pointer;font:inherit;transition:border-color 120ms ease,background 120ms ease}
        .pt-prism-preset:hover{background:var(--secondary)}
        .pt-prism-preset[aria-pressed=true]{border-color:var(--primary);background:color-mix(in srgb,var(--primary) 12%,var(--card))}
        .pt-prism-preset-title{font-size:13px;font-weight:600;line-height:1.3}
        .pt-theme-wrap{display:flex;flex-direction:column;gap:12px}
        .pt-theme-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(196px,1fr));gap:10px;padding:12px 14px}
        .pt-theme-grid[data-in-drawer=true]{grid-template-columns:repeat(2,minmax(0,1fr));padding:0}
        .pt-theme-card{padding:0;gap:0;align-items:stretch;overflow:hidden;border-radius:12px;background:color-mix(in srgb,var(--secondary) 24%,var(--card));box-shadow:0 2px 8px rgba(0,0,0,.05);transition:transform 140ms ease,border-color 140ms ease,box-shadow 140ms ease,background 140ms ease}
        .pt-theme-card:hover{transform:translateY(-1px);border-color:color-mix(in srgb,var(--primary) 45%,var(--border));background:color-mix(in srgb,var(--secondary) 42%,var(--card))}
        .pt-theme-card[aria-pressed=true]{border-color:var(--primary);box-shadow:0 0 0 1.5px var(--primary),0 10px 26px -10px color-mix(in srgb,var(--primary) 45%,transparent);background:color-mix(in srgb,var(--primary) 9%,var(--card))}
        .pt-theme-stage{position:relative;display:block;height:82px;overflow:hidden;border-bottom:1px solid color-mix(in srgb,var(--border) 75%,transparent);background-size:cover;background-position:center 50%}
        .pt-theme-art{position:absolute;inset:0;width:100%;height:100%;display:block}
        .pt-theme-mode-pill{position:absolute;top:7px;right:8px;height:15px;padding:2px 5px;border-radius:999px;background:rgba(8,11,16,.54);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.2);display:inline-flex;align-items:center;gap:3px;z-index:3;font-size:9.5px;font-weight:600;color:#e2e8f0;line-height:1}
        .pt-theme-mode-dot{width:8px;height:8px;border-radius:50%;display:block;box-shadow:inset 0 0 0 1px rgba(0,0,0,.2)}
        .pt-theme-mini-win{position:absolute;left:12px;right:12px;bottom:0;height:48px;border-radius:8px 8px 0 0;overflow:hidden;display:grid;grid-template-columns:40px 1fr;box-shadow:0 -2px 14px rgba(0,0,0,.34),inset 0 1px 0 rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.15);border-bottom:0;z-index:2}
        .pt-theme-mini-sb{padding:6px 5px;display:flex;flex-direction:column;gap:4px;border-right:1px solid rgba(255,255,255,.08)}
        .pt-theme-mini-dots{display:flex;gap:2.5px;margin-bottom:1px}
        .pt-theme-mini-dots i{width:3.5px;height:3.5px;border-radius:50%;opacity:.55;background:currentColor;display:block}
        .pt-theme-mini-sbar{height:4px;border-radius:2px;opacity:.25;background:currentColor;display:block}
        .pt-theme-mini-sbar[data-sel=true]{opacity:.95;box-shadow:inset 2px 0 0 var(--mc-accent);background:color-mix(in srgb,var(--mc-accent) 28%,transparent)}
        .pt-theme-mini-main{padding:6px 8px 5px;display:flex;flex-direction:column;justify-content:space-between;backdrop-filter:blur(4px)}
        .pt-theme-mini-bubble{align-self:flex-end;width:54%;height:8px;border-radius:4px;background:color-mix(in srgb,var(--mc-accent) 32%,var(--mc-card));border:1px solid color-mix(in srgb,var(--mc-accent) 55%,transparent);display:block}
        .pt-theme-mini-lines{display:flex;flex-direction:column;gap:3px}
        .pt-theme-mini-lines i{display:block;height:3.5px;border-radius:2px;background:var(--mc-fg);opacity:.52;width:78%}
        .pt-theme-mini-lines i:last-child{width:48%;opacity:.3}
        .pt-theme-mini-comp{height:10px;border-radius:999px;background:var(--mc-card);border:1px solid rgba(255,255,255,.13);display:flex;align-items:center;justify-content:flex-end;padding:0 2px}
        .pt-theme-mini-send{width:6px;height:6px;border-radius:50%;background:var(--mc-accent);display:block}
        .pt-theme-meta{padding:8px 10px 9px;display:flex;flex-direction:column;gap:2px;min-width:0}
        .pt-theme-meta-row{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
        .pt-theme-card .pt-prism-preset-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .pt-theme-check{width:16px;height:16px;border-radius:50%;background:var(--primary);color:var(--primary-foreground,#fff);display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;flex-shrink:0}
        .pt-theme-dots{display:inline-flex;align-items:center;gap:3px;flex-shrink:0}
        .pt-theme-dots i{width:7px;height:7px;border-radius:50%;border:1px solid color-mix(in srgb,var(--foreground) 20%,transparent);display:block}
        .pt-theme-sub{font-size:11px;line-height:1.35;color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .pt-wp-studio{border-radius:12px;border:1px solid color-mix(in srgb,var(--primary) 26%,var(--border));background:color-mix(in srgb,var(--primary) 6%,var(--card));padding:12px 14px;display:flex;flex-direction:column;gap:10px}
        .pt-wp-studio[data-inside-card=true]{margin:0 14px 14px}
        .pt-wp-top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
        .pt-wp-actions{display:inline-flex;align-items:center;gap:6px;flex-shrink:0}
        .pt-wp-btn{height:28px;padding:0 11px;border-radius:8px;border:1px solid color-mix(in srgb,var(--primary) 38%,var(--border));background:color-mix(in srgb,var(--primary) 14%,transparent);color:var(--primary);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:5px;transition:background 120ms ease}
        .pt-wp-btn:hover:not(:disabled){background:color-mix(in srgb,var(--primary) 22%,transparent)}
        .pt-wp-btn:disabled{opacity:.5;cursor:not-allowed}
        .pt-wp-btn-ghost{border-color:var(--border);background:var(--secondary);color:var(--secondary-foreground);font-weight:500}
        .pt-wp-btn-ghost:hover:not(:disabled){background:color-mix(in srgb,var(--foreground) 10%,var(--secondary))}
        .pt-wp-swatches{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
        .pt-wp-pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
        .pt-wp-pill{height:25px;padding:0 9px 0 6px;border-radius:999px;border:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 55%,transparent);color:var(--secondary-foreground);font:inherit;font-size:11px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
        .pt-wp-pill[aria-pressed=true]{border-color:var(--primary);background:color-mix(in srgb,var(--primary) 16%,transparent);color:var(--foreground);font-weight:600}
        .pt-wp-pill i{width:10px;height:10px;border-radius:50%;display:block;border:1px solid rgba(255,255,255,.35)}
        .pt-wp-slider-row{display:grid;grid-template-columns:80px minmax(0,1fr) 44px;align-items:center;gap:10px;font-size:11.5px;color:var(--secondary-foreground)}
        .pt-wp-range{width:100%;accent-color:var(--primary);cursor:pointer;margin:0}
        .pt-wp-val{font-family:var(--font-mono,ui-monospace,monospace);font-size:11px;color:var(--foreground);text-align:right;font-variant-numeric:tabular-nums}
        .pt-wp-err{font-size:11.5px;color:var(--error,#ef4444)}
        .pt-prism-preset-desc{font-size:11.5px;line-height:1.4;color:var(--muted-foreground)}
        .pt-prism-block{padding:12px 14px;display:flex;flex-direction:column;gap:10px}
        .pt-prism-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
        .pt-prism-textarea{width:100%;min-height:84px;padding:10px 12px;border-radius:8px;border:1px solid var(--border);background:var(--background);color:var(--foreground);font:inherit;font-size:12.5px;line-height:1.5;resize:vertical;box-sizing:border-box;outline:none}
        .pt-prism-textarea:focus{border-color:var(--primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--primary) 20%,transparent)}
        .pt-arch-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px 10px;flex-wrap:wrap}
        .pt-arch-sub{font-size:12.5px;line-height:1.45;color:var(--muted-foreground);min-width:0;flex:1}
        .pt-arch-toolbar{display:flex;align-items:center;gap:8px;padding:0 16px 12px;flex-wrap:wrap}
        .pt-arch-toolbar .pt-search{min-width:180px;flex:1}
        .pt-arch-confirm{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0 16px 12px;padding:9px 12px;border-radius:10px;border:1px solid color-mix(in srgb,var(--error) 34%,var(--border));background:color-mix(in srgb,var(--error) 9%,var(--card));font-size:12.5px;color:var(--foreground)}
        .pt-arch-groups{display:flex;flex-direction:column;max-height:480px;overflow:auto;border-top:1px solid var(--border)}
        .pt-arch-group-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px 8px;background:color-mix(in srgb,var(--secondary) 32%,var(--card));border-bottom:1px solid var(--border);font-size:12.5px;font-weight:600;color:var(--foreground)}
        .pt-arch-group-title{display:inline-flex;align-items:center;gap:7px;min-width:0}
        .pt-arch-group-title>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .pt-arch-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 16px;border-bottom:1px solid var(--border);transition:background 120ms ease}
        .pt-arch-row:last-child{border-bottom:0}
        .pt-arch-row:hover{background:color-mix(in srgb,var(--secondary) 46%,transparent)}
        .pt-arch-main{display:flex;flex-direction:column;align-items:flex-start;gap:3px;min-width:0;flex:1}
        .pt-arch-title{padding:0;border:0;background:transparent;color:var(--foreground);font:inherit;font-size:13.5px;font-weight:500;line-height:1.35;text-align:left;cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .pt-arch-title:hover{color:var(--primary);text-decoration:underline;text-underline-offset:2px}
        .pt-arch-time{font-size:12px;line-height:1.3;color:var(--muted-foreground);font-variant-numeric:tabular-nums}
        .pt-arch-actions{display:inline-flex;align-items:center;gap:7px;flex-shrink:0}
        .pt-arch-btn{height:28px;padding:0 12px;border-radius:9999px;border:1px solid transparent;background:var(--secondary);color:var(--foreground);font:inherit;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:5px;transition:background 120ms ease,opacity 120ms ease}
        .pt-arch-btn:hover:not(:disabled){background:color-mix(in srgb,var(--foreground) 12%,var(--secondary))}
        .pt-arch-btn:disabled{opacity:.45;cursor:not-allowed}
        .pt-arch-btn-danger{background:color-mix(in srgb,var(--error) 14%,transparent);color:var(--pt-error-text,var(--error))}
        .pt-arch-btn-danger:hover:not(:disabled){background:color-mix(in srgb,var(--error) 22%,transparent)}
        .pt-arch-btn-danger-solid{background:var(--error);color:#fff}
        .pt-arch-btn-danger-solid:hover:not(:disabled){background:color-mix(in srgb,var(--error) 86%,#000)}
        .pt-arch-empty{padding:26px 16px;text-align:center;font-size:12.5px;color:var(--muted-foreground);border-top:1px solid var(--border)}
        @container pt-page (max-width:720px){
          .pt-settings-shell{grid-template-columns:minmax(0,1fr);gap:12px}
          .pt-settings-aside{position:static}
          .pt-prism-catbar{flex-direction:row;overflow-x:auto;flex-wrap:nowrap;gap:4px;padding:0 0 6px;border-bottom:1px solid var(--border);scrollbar-width:none}
          .pt-prism-catbar::-webkit-scrollbar{display:none}
          .pt-prism-catbtn{width:auto;flex:none;height:30px;padding:0 10px}
          .pt-prism-catbtn[data-group-start=system]{margin-top:0}
          .pt-prism-catbtn[data-group-start=system]::before{display:none}
          .pt-settings-verbtn{display:none}
        }
        @media(max-width:720px){
          .pt-prism-presets{grid-template-columns:1fr}
          .pt-settings-shell{grid-template-columns:minmax(0,1fr);gap:12px}
          .pt-settings-aside{position:static}
          .pt-prism-catbar{flex-direction:row;overflow-x:auto;flex-wrap:nowrap;gap:4px;padding:0 0 6px;border-bottom:1px solid var(--border);scrollbar-width:none}
          .pt-prism-catbtn{width:auto;flex:none;height:30px;padding:0 10px}
          .pt-prism-catbtn[data-group-start=system]{margin-top:0}
          .pt-prism-catbtn[data-group-start=system]::before{display:none}
          .pt-settings-verbtn{display:none}
        }
      `;
      document.head.append(styleEl);
    }

    const toTw = str => (typeof globalThis.__agyToZhTw === 'function' ? globalThis.__agyToZhTw(str) : str);

    const resolveLanguage = langOverride => {
      const lang = langOverride || env?.options?.()?.language || 'zh-CN';
      return SUPPORTED_LANGS.has(lang) ? lang : 'zh-CN';
    };

    // A localization plugin may serve richer translations through the generic "ui-text" service.
    function tr5(zhCN, en, ja, yue, langOverride) {
      const lang = resolveLanguage(langOverride);
      const localization = globalThis.__agyModuleBus?.getService?.('ui-text');
      if (localization?.tr5) return localization.tr5(zhCN, en, ja, yue, lang);
      if (lang === 'en') return en ?? zhCN;
      if (lang === 'ja') return ja ?? en ?? zhCN;
      if (lang === 'ko') return en ?? zhCN;
      if (lang === 'yue') return yue ?? toTw(zhCN);
      if (lang === 'zh-TW') return toTw(zhCN);
      return zhCN;
    }

    const optsOf = () => env?.options?.() || {};

    const Uy = deps.Uy || ((props, ...children) => h('button', { type: 'button', ...props }, ...children));
    const TP = deps.TP || (({ children, ...rest }) => h('div', { className: 'agy-card rounded-xl border border-border overflow-hidden divide-y divide-border', ...rest }, children));
    const UP = deps.UP || (({ label, description, rightElement, extraContent, ...rest }) => h('div', { className: 'pt-row p-3', ...rest },
      h('div', null, h('div', null, label), description && h('div', { className: 'pt-muted' }, description), extraContent),
      rightElement));
    const XP = deps.XP || (({ checked, onCheckedChange, ...rest }) => h('input', {
      type: 'checkbox',
      role: 'switch',
      checked: Boolean(checked),
      onChange: e => onCheckedChange?.(Boolean(e?.target?.checked)),
      ...rest
    }));
    const Select = deps.Select || (({ value, onChange, label, items, testId }) => h('select', {
      value: String(value ?? ''),
      'aria-label': t(label),
      'data-testid': testId,
      onChange: e => onChange?.(e?.target?.value)
    }, ...items.map(([k, name]) => h('option', { key: k, value: String(k), 'data-testid': testId ? `${testId}-${k}` : undefined }, t(name)))));

    const section = typeof deps.section === 'function'
      ? deps.section
      : (title, children) => h('section', { className: 'pt-stack' }, h('h3', { className: 'pt-section-title' }, t(title)), children);

    const card = typeof deps.card === 'function'
      ? deps.card
      : (title, children, right) => h('section', { className: 'pt-card' }, h('div', { className: 'pt-card-head' }, h('h2', null, t(title)), right), children);

    const icon = typeof deps.icon === 'function'
      ? deps.icon
      : (name, size = 16, extra = {}) => h('span', { 'data-icon': name, style: { fontSize: size }, ...extra });

    const defaultToggle = (key, label, description) => {
      const opts = optsOf();
      const resolvedLabel = t(label);
      return h(UP, {
        key,
        label: resolvedLabel,
        description,
        descriptionId: description ? `agy-setting-description-${key}` : undefined,
        'data-testid': `agy-setting-row-${key}`,
        rightElement: h(XP, {
          checked: Boolean(opts[key]),
          onCheckedChange: value => { void env?.change?.({ [key]: value }); },
          'aria-label': resolvedLabel,
          'aria-describedby': description ? `agy-setting-description-${key}` : undefined,
          'data-testid': `agy-setting-${key}`
        })
      });
    };

    const toggleRow = (key, label, description) => (
      typeof deps.toggle === 'function'
        ? deps.toggle(key, label, description)
        : defaultToggle(key, label, description)
    );

    const selectRow = (key, label, description, items, coerce = v => v) => {
      const opts = optsOf();
      return h(UP, {
        key,
        label: t(label),
        description,
        descriptionId: description ? `agy-setting-description-${key}` : undefined,
        'data-testid': `agy-setting-row-${key}`,
        rightElement: h(Select, {
          value: opts[key],
          onChange: next => { void env?.change?.({ [key]: coerce(next) }); },
          label,
          testId: `agy-setting-${key}`,
          items
        })
      });
    };

    function ConfigBackupSection() {
      const [importText, setImportText] = useState('');
      const [busy, setBusy] = useState(false);
      const [feedback, setFeedback] = useState(null);
      const fileInputRef = useRef(null);

      const triggerDownload = jsonText => {
        try {
          if (typeof Blob !== 'function' || typeof URL?.createObjectURL !== 'function' || typeof document?.createElement !== 'function') return;
          const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = 'agy-max-settings.json';
          anchor.style && (anchor.style.display = 'none');
          document.body?.append?.(anchor);
          anchor.click?.();
          anchor.remove?.();
          URL.revokeObjectURL?.(url);
        } catch { /* Ignore download fallback in headless test environments. */ }
      };

      const doExport = async () => {
        if (busy || typeof env?.request !== 'function') return;
        setBusy(true);
        setFeedback(null);
        try {
          const raw = await env.request('settings.export');
          const bundle = sanitizeBundleForExport(raw?.bundle || raw);
          const jsonText = JSON.stringify(bundle, null, 2);
          triggerDownload(jsonText);
          let copied = false;
          try {
            if (typeof globalThis.navigator?.clipboard?.writeText === 'function') {
              await globalThis.navigator.clipboard.writeText(jsonText);
              copied = true;
            }
          } catch {}
          setFeedback({
            tone: copied ? 'ok' : 'warning',
            text: copied ? tr5(
              '已导出脱敏配置 JSON（已移除 API Key 与代理账号密码）并复制到剪贴板',
              'Exported sanitized JSON (API keys & proxy auth stripped) and copied to clipboard',
              'API キーと認証情報を除いた設定 JSON を出力・コピーしました',
              '已匯出脫敏設定 JSON（已移除 API Key 同代理帳密）並複製到剪貼簿'
            ) : tr5(
              '已导出脱敏配置 JSON，复制到剪贴板失败',
              'Exported sanitized JSON. Clipboard copy failed.',
              '設定 JSON を出力しました。クリップボードへのコピーに失敗しました。',
              '已匯出脫敏設定 JSON，複製到剪貼簿失敗'
            )
          });
        } catch (err) {
          setFeedback({
            tone: 'error',
            text: err?.message || tr5('导出配置失败', 'Export failed', 'エクスポートに失敗しました', '匯出設定失敗')
          });
        } finally {
          setBusy(false);
        }
      };

      const doImportRaw = async rawJson => {
        if (busy || typeof env?.request !== 'function') return;
        let parsed;
        try {
          parsed = JSON.parse(String(rawJson || ''));
        } catch {
          setFeedback({
            tone: 'error',
            text: tr5('配置 JSON 格式无效', 'Invalid settings JSON format', '設定 JSON の形式が無効です', '設定 JSON 格式無效')
          });
          return;
        }
        setBusy(true);
        setFeedback(null);
        try {
          const res = await env.request('settings.import', { bundle: parsed });
          const nextSettings = res?.settings || res?.patch;
          if (nextSettings && typeof nextSettings === 'object') {
            if (await env?.change?.(nextSettings) === false) throw new Error(tr5('应用配置失败', 'Could not apply settings', '設定の適用に失敗しました', '套用設定失敗'));
          }
          setFeedback({
            tone: 'ok',
            text: tr5(
              '已成功导入并应用配置',
              'Settings imported and applied',
              '設定をインポートして適用しました',
              '已成功匯入並套用設定'
            )
          });
        } catch (err) {
          setFeedback({
            tone: 'error',
            text: err?.message || tr5('导入配置失败', 'Import failed', 'インポートに失敗しました', '匯入設定失敗')
          });
        } finally {
          setBusy(false);
        }
      };

      const onFileChange = async event => {
        const file = event?.target?.files?.[0];
        if (!file) return;
        try {
          const textContent = typeof file.text === 'function' ? await file.text() : '';
          setImportText(textContent);
          await doImportRaw(textContent);
        } catch (err) {
          setFeedback({ tone: 'error', text: err?.message || tr5('读取文件失败', 'Failed to read file', 'ファイル読込失敗', '讀取檔案失敗') });
        }
      };

      return section(
        tr5('配置备份与导入', 'Config backup & restore', '設定バックアップと復元', '設定備份同匯入'),
        h(TP, { 'data-testid': 'agy-config-backup-section' },
          h('div', { className: 'pt-prism-block' },
            h('div', { className: 'pt-prism-row' },
              h('div', { className: 'pt-toolbar' },
                h(Uy, {
                  variant: 'primary',
                  size: 'sm',
                  type: 'button',
                  disabled: busy,
                  'data-testid': 'agy-settings-export-btn',
                  onClick: () => { void doExport(); }
                }, tr5('导出脱敏配置 JSON', 'Export sanitized JSON', '脱敏設定 JSON を出力', '匯出脫敏設定 JSON')),
                h(Uy, {
                  variant: 'secondary',
                  size: 'sm',
                  type: 'button',
                  disabled: busy,
                  onClick: () => fileInputRef.current?.click?.()
                }, tr5('选择文件导入', 'Choose JSON file', 'JSON ファイルを選択', '揀選檔案匯入')),
                h('input', {
                  ref: fileInputRef,
                  type: 'file',
                  accept: '.json,application/json',
                  style: { display: 'none' },
                  'aria-label': tr5('选择配置文件', 'Choose settings JSON file', '設定 JSON ファイル', '揀選設定檔'),
                  'data-testid': 'agy-settings-import-file',
                  onChange: e => { void onFileChange(e); }
                })
              )
            ),
            h('textarea', {
              className: 'pt-prism-textarea',
              value: importText,
              placeholder: tr5('在此粘贴导出的配置 JSON，然后点击「导入恢复配置」…', 'Paste exported settings JSON here and click Import & restore…', '出力した設定 JSON を貼り付けてインポートを実行…', '喺呢度貼上匯出嘅設定 JSON，然後撳「匯入恢復設定」…'),
              'aria-label': tr5('配置 JSON 粘贴框', 'Settings JSON input', '設定 JSON 入力', '設定 JSON 貼上框'),
              'data-testid': 'agy-settings-import-textarea',
              onChange: e => setImportText(e?.target?.value ?? '')
            }),
            h('div', { className: 'pt-prism-row' },
              h(Uy, {
                variant: 'secondary',
                size: 'sm',
                type: 'button',
                disabled: busy || !importText.trim(),
                'data-testid': 'agy-settings-import-btn',
                onClick: () => { void doImportRaw(importText); }
              }, tr5('导入恢复配置', 'Import & restore', '設定を復元', '匯入恢復設定'))
            ),
            feedback && h('div', {
              className: 'pt-proxy-feedback',
              role: feedback.tone === 'error' ? 'alert' : 'status',
              'data-tone': feedback.tone,
              'data-testid': 'agy-settings-backup-status'
            }, feedback.text)
          )
        )
      );
    }

    return {
      tr5,
      ConfigBackupSection,
      dispose() {
        styleEl?.remove?.();
      }
    };
  }

  globalThis.__agyCreatePrismPanels = createPrismPanels;
})();
