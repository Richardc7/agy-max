// Bumped when the public plugin API changes: plugin sources moved out of the core in API 2.
// API 4: the core keeps no list of plugins. Each plugin describes itself in module.json and owns its settings,
// rules, agent hooks and window code; API 2/3 builds relied on feature code the core no longer carries.
export const CORE_API_VERSION = 4;
export const MIN_PLUGIN_API_VERSION = 4;
export const pluginApiSupported = api => Number.isInteger(api) && api >= MIN_PLUGIN_API_VERSION && api <= CORE_API_VERSION;

// Plugin ids name directories, settings snapshots and bus scopes, so they stay short, lower-case and path-safe.
const MODULE_ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
export const isValidModuleId = id => typeof id === 'string' && MODULE_ID_RE.test(id) && !id.startsWith('agy-max-core');

export const MODULE_CATEGORIES = Object.freeze(['core-pack', 'optional-pack']);

const localized = value => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  for (const [lang, text] of Object.entries(value)) {
    if (/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(lang) && typeof text === 'string' && text.length <= 2000) out[lang] = text;
  }
  return Object.keys(out).length ? out : null;
};
const keyList = value => (Array.isArray(value) ? [...new Set(value.filter(key => typeof key === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)))] : null);

// What the plugin center shows and the registry needs, read from the plugin's own module.json and/or its signed
// catalog entry. Earlier sources win field by field; a plugin known only by id still lists with its id as name.
export function moduleMeta(id, ...sources) {
  const pick = read => {
    for (const source of sources) {
      if (!source || typeof source !== 'object') continue;
      const value = read(source);
      if (value !== null && value !== undefined) return value;
    }
    return null;
  };
  return {
    id,
    order: pick(s => (Number.isFinite(s.order) ? s.order : null)) ?? 100,
    defaultInstalled: pick(s => (typeof s.defaultInstalled === 'boolean' ? s.defaultInstalled : typeof s.recommended === 'boolean' ? s.recommended : null)) ?? false,
    category: pick(s => (MODULE_CATEGORIES.includes(s.category) ? s.category : null)) ?? 'optional-pack',
    displayName: pick(s => localized(s.displayName)) ?? { en: id },
    description: pick(s => localized(s.description)) ?? {},
    settingsKeys: pick(s => keyList(s.settingsKeys)) ?? [],
    dataFiles: pick(s => (Array.isArray(s.dataFiles) ? s.dataFiles.filter(name => typeof name === 'string') : null)) ?? []
  };
}

// Checks module.json of an installed copy against this core: the plugin API generation and the optional core version range.
export function pluginCompatibilityError(manifest, coreVersion) {
  if (!manifest || typeof manifest !== 'object') return '插件缺少 module.json';
  if (manifest.coreApi > CORE_API_VERSION) return `插件需要核心接口 ${manifest.coreApi}，当前核心只支持到 ${CORE_API_VERSION}，请先更新 Antigravity Max`;
  if (!pluginApiSupported(manifest.coreApi)) {
    return `插件为旧版接口（${manifest.coreApi ?? 1}），需要更新到适配 Max 核心接口 ${CORE_API_VERSION} 的版本`;
  }
  if (!coreRangeSatisfied(manifest.coreRange, coreVersion)) return `插件要求核心版本 ${manifest.coreRange}，当前核心为 ${coreVersion}，请先更新 Antigravity Max`;
  return '';
}

// coreRange in module.json uses the minimal form `>=X.Y.Z` (or an exact `X.Y.Z`), compared against the core version.
export function coreRangeSatisfied(range, coreVersion) {
  if (range === undefined || range === null || range === '') return true;
  const parse = v => {
    const m = String(v || '').trim().match(/^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/);
    return m ? m.slice(1, 4).map(Number) : null;
  };
  const m = String(range).trim().match(/^(>=)?\s*(\S+)$/);
  const want = m ? parse(m[2]) : null;
  const have = parse(coreVersion);
  if (!want || !have) return false;
  const cmp = have[0] - want[0] || have[1] - want[1] || have[2] - want[2];
  return m[1] ? cmp >= 0 : cmp === 0;
}

// ---------- legacy migration only ----------
// v1.4.x shipped every feature inside the core and stored settings as one full object. On the first start of a
// modular core these tables map that old data to the plugins that now own it. Nothing else may name a plugin.

const LEGACY_OPTICS_SETTINGS = Object.freeze({
  userBubbleTint: false, userBubblePreset: 'accent', userBubbleColor: '#2F75C3', themePalette: 'native',
  wallpaperOpacity: 78, wallpaperBlur: 0, wallpaperSwatch: 0, wallpaperFit: 'auto', wallpaperPosY: 50,
  lightThemePreset: 'crystal', accentTone: 'follow', cornerStyle: 'balanced', codeFont: 'default', codeLigatures: false,
  fontSmoothing: true, ambientIntensity: 70, sidebarCompact: false, sidebarNavFold: false, sidebarTitleMarquee: false,
  composerRestyle: false, placeholderStyle: 'native', logoInk: 'accent', motionLevel: 'off', targetFps: 120,
  contextStyle: 'ring', smoothCaret: false, scrollBottomMotion: 'native', streamInk: false, convAura: false,
  prismRim: false, composerBeamGlow: false, homeRipple: false, mascotMode: 'off'
});

const sameSetting = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

// Optional plugins an upgrader from v1.4.x was using, so the first modular start installs them again.
export function detectLegacyUsedOptionalModules(rawSettings = {}, { hasSavedSsh = false } = {}) {
  const detected = new Set();
  const s = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
  if (Object.entries(LEGACY_OPTICS_SETTINGS).some(([key, fallback]) => key in s && !sameSetting(s[key], fallback))) detected.add('optics');
  if (s.proxyEnabled === true || (typeof s.proxyUrl === 'string' && s.proxyUrl.trim() !== '')) detected.add('proxy');
  if (hasSavedSsh) detected.add('ssh-remote');
  return [...detected];
}
