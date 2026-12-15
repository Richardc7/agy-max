// In-memory CDP Fetch response patcher for Antigravity's /main.js bundle.
// Keeps app.asar untouched on disk and falls back via Fetch.continueRequest on any mismatch.

const MENU_SERIALIZER = '(a,b,c="cmi"){return a.map((d,f)=>{f=d.id||`${c}-${f}`;d.onClick&&b.set(f,d.onClick);var g={id:f,label:d.label,';
// Any plugin may install __agyMenuLabel(id, label) to translate Antigravity's native menus; unset means verbatim.
const LOCALIZED_MENU_SERIALIZER = MENU_SERIALIZER.replace(
  'label:d.label,',
  'label:globalThis.__agyMenuLabel?.(d.id,d.label)??d.label,'
);

const DARK_SEED_RE = /(?<![\w$])(?<seed>[\w$]+)=\{background:"#070708",foreground:"#FFFFFF",primary:"#2F71E3"\}/g;
const LIGHT_SEED_RE = /(?<![\w$])(?<seed>[\w$]+)=\{background:"#FFFFFF",foreground:"#0A0A0C",primary:"#2F75C3"\}/g;
const PALETTE_APPLY_RE = /(?<![\w$])(?<values>[\w$]+)=(?<isDefault>[\w$]+(?:\[(?<mode>[\w$]+)\]\.includes\([\w$]+\[\k<mode>\]\?\?""\)|\((?<mode2>[\w$]+),[\w$]+\[\k<mode2>\]\)))\?[\w$]+\((?<custom>[\w$]+),(?:\k<mode>|\k<mode2>)\):\k<custom>\?\?\{\};(?<apply>[\w$]+\((?:[\w$]+,){3}\k<values>\);)/g;
const LIVE_SUMMARY_RE = /(className:"text-muted-foreground truncate min-w-0")\},([\w$]+\),dataTestId:"worked-for-collapsible",defaultExpanded:[\w$]+,isActive:([\w$]+)\b)/;
const IIFE_WRAPPER_RE = /^(\s*)\(function\(\)\{(\s*(?:['"]use strict['"];\s*)?)([\s\S]*)\}\)\.call\(this\);?(?=\s*(?:\/\/#[^\r\n]*)?\s*$)/;

const STRIP_RESPONSE_HEADER_RE = /^(?:content-length|content-encoding|transfer-encoding|etag|content-md5|digest|cache-control)$/i;

function uniqueMatch(source, pattern) {
  const iter = source.matchAll(pattern);
  const first = iter.next().value;
  return first && iter.next().done ? first : undefined;
}

export function patchWorkbenchScript(source) {
  if (typeof source !== 'string' || !source) {
    return { body: String(source || ''), iifeUnwrapped: false, darkPresetPatched: false, menuPatched: false, liveSummaryPatched: false };
  }
  let body = source;
  const iifeUnwrapped = IIFE_WRAPPER_RE.test(body);
  if (iifeUnwrapped) {
    // Antigravity 2.39+ wraps /main.js in Closure's IIFE isolation; restore classic global declarations while preserving strict prologue.
    body = body.replace(IIFE_WRAPPER_RE, '$1$2globalThis.__agyWorkbenchUnwrapped=!0;$3');
  }
  const darkSeed = uniqueMatch(body, DARK_SEED_RE);
  const lightSeed = uniqueMatch(body, LIGHT_SEED_RE);
  const renderer = uniqueMatch(body, PALETTE_APPLY_RE);
  const darkPresetPatched = Boolean(darkSeed && renderer);
  const menuPatched = body.includes(MENU_SERIALIZER) && body.indexOf(MENU_SERIALIZER) === body.lastIndexOf(MENU_SERIALIZER);

  const beforeSummary = body;
  body = body.replace(LIVE_SUMMARY_RE, '$1,"data-agy-live-summary":$3?"":void 0},$2');
  const liveSummaryPatched = body !== beforeSummary;

  if (darkPresetPatched) {
    const { isDefault, values, apply } = renderer.groups;
    const mode = renderer.groups.mode || renderer.groups.mode2;
    const defaultBackground = (appearance, seedVar) =>
      `if(${mode}==="${appearance}"&&${isDefault}&&!${values}.background)${values}={...${values},background:${seedVar}.background};`;
    const withBackground = (match, index, fallbackHex) => {
      const getter = `get background(){return globalThis.__agyOpticsPaletteCanvas?.[${index}]??${JSON.stringify(fallbackHex)}}`;
      return match[0].replace(/background:"#[0-9A-Fa-f]+"/, () => getter);
    };
    let useSeed = defaultBackground('dark', darkSeed.groups.seed);
    if (lightSeed) {
      useSeed += defaultBackground('light', lightSeed.groups.seed);
      body = body.replace(lightSeed[0], () => withBackground(lightSeed, 0, '#FFFFFF'));
    }
    body = body
      .replace(darkSeed[0], () => withBackground(darkSeed, 1, '#070708'))
      .replace(renderer[0], () => renderer[0].slice(0, -apply.length) + useSeed + apply);
  }

  if (menuPatched) {
    body = body.replace(MENU_SERIALIZER, () => LOCALIZED_MENU_SERIALIZER);
  }

  return { body, iifeUnwrapped, darkPresetPatched, menuPatched, liveSummaryPatched };
}

// Antigravity 2.41+ serves the bundle as /main.js?v=<build>; match origin + path and ignore the cache-busting query.
export function isWorkbenchScriptUrl(url, targetUrl) {
  if (url === targetUrl) return true;
  try {
    const a = new URL(url);
    const b = new URL(targetUrl);
    return a.origin === b.origin && a.pathname === b.pathname;
  } catch {
    return false;
  }
}

export async function interceptWorkbenchMainScript(client, event, targetUrl, { onWarning } = {}) {
  const requestId = event?.requestId;
  if (!requestId || typeof client?.send !== 'function') return false;
  const id = { requestId };
  let fulfilled = false;
  try {
    if (
      !isWorkbenchScriptUrl(event.request?.url, targetUrl)
      || event.request?.method !== 'GET'
      || event.responseStatusCode !== 200
    ) {
      return false;
    }
    const response = await client.send('Fetch.getResponseBody', id);
    if (!response || typeof response.body !== 'string') return false;
    const rawScript = response.base64Encoded
      ? Buffer.from(response.body, 'base64').toString('utf8')
      : response.body;
    const { body, darkPresetPatched, menuPatched } = patchWorkbenchScript(rawScript);
    if (!darkPresetPatched || !menuPatched) {
      const skipped = [
        !darkPresetPatched && '默认深浅预设联动',
        !menuPatched && '系统右键菜单翻译'
      ].filter(Boolean).join('、');
      onWarning?.(`/main.js 部分可选钩子未命中，已自动跳过：${skipped}`);
    }
    if (body === rawScript) return false;
    const responseHeaders = (Array.isArray(event.responseHeaders) ? event.responseHeaders : [])
      .filter(h => h && typeof h.name === 'string' && !STRIP_RESPONSE_HEADER_RE.test(h.name));
    responseHeaders.push({ name: 'Cache-Control', value: 'no-store' });
    await client.send('Fetch.fulfillRequest', {
      requestId,
      responseCode: 200,
      responseHeaders,
      body: Buffer.from(body, 'utf8').toString('base64')
    });
    fulfilled = true;
    return true;
  } finally {
    if (!fulfilled) {
      await client.send('Fetch.continueRequest', id).catch(() => {});
    }
  }
}
