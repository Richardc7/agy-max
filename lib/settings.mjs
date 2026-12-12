import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_PROXY_BYPASS, isValidProxyBypass, isValidProxyUrl, normalizeProxyBypass, normalizeProxyUrl } from './proxy.mjs';

export const OVERVIEW_RANGE_OPTIONS = Object.freeze(['weeklyQuota', 'today', '24h', 'yesterday', 'week', 'month', '30d', 'all']);
export const PRIORITY_WINDOW_OPTIONS = Object.freeze(['15m', '1h', '6h', '24h', '3d', '7d', 'all']);
export const PRIORITY_MAX_ITEMS_OPTIONS = Object.freeze([3, 5, 10, 20]);
export const USER_BUBBLE_PRESETS = Object.freeze(['accent', 'slate', 'ocean', 'sage', 'sand', 'plum', 'custom']);
export const EXTERNAL_EDITOR_OPTIONS = Object.freeze(['auto', 'cursor', 'vscode', 'windsurf', 'zed', 'kiro', 'system']);
export const LANGUAGE_OPTIONS = Object.freeze(['zh-CN', 'zh-TW', 'yue', 'en', 'ja', 'ko']);
export const THEME_PALETTE_OPTIONS = Object.freeze(['native', 'aurora', 'vesper', 'kanagawa', 'everforest', 'custom']);
const LEGACY_THEME_PALETTES = Object.freeze({ obsidian: 'kanagawa', warm: 'vesper', codex: 'vesper', claude: 'vesper' });
export const WALLPAPER_FIT_OPTIONS = Object.freeze(['auto', 'contain', 'cover']);
export const LIGHT_THEME_PRESET_OPTIONS = Object.freeze(['crystal', 'alabaster']);
export const ACCENT_TONE_OPTIONS = Object.freeze(['follow', 'cobalt', 'iris', 'amber', 'mono']);
export const CORNER_STYLE_OPTIONS = Object.freeze(['sharp', 'balanced', 'soft']);
export const CODE_FONT_OPTIONS = Object.freeze(['default', 'jetbrains', 'sfmono', 'fira']);
export const AMBIENT_INTENSITY_OPTIONS = Object.freeze([0, 35, 70, 100]);
export const PLACEHOLDER_STYLE_OPTIONS = Object.freeze(['native', 'studio']);
export const LOGO_INK_OPTIONS = Object.freeze(['accent', 'foreground']);
export const MOTION_LEVEL_OPTIONS = Object.freeze(['off', 'subtle', 'standard', 'ultra']);
export const TARGET_FPS_OPTIONS = Object.freeze([60, 120, 180, 0]);
export const CONTEXT_STYLE_OPTIONS = Object.freeze(['ring', 'vial']);
export const SCROLL_BOTTOM_MOTION_OPTIONS = Object.freeze(['native', 'smooth']);
export const MASCOT_MODE_OPTIONS = Object.freeze(['off', 'crab', 'cat', 'pack']);
export const LINK_TARGET_OPTIONS = Object.freeze(['builtin', 'external']);
export const COMPOSER_INDICATOR_TONES = Object.freeze(['semantic', 'muted']);
export const COMPOSER_QUOTA_WINDOWS = Object.freeze(['auto', '5h', 'weekly', 'both']);
export const LIVE_BURN_MODE_OPTIONS = Object.freeze(['rolling', 'settled']);
export const SETTINGS_EXPORT_FORMAT = 'agy-powertools-settings-v1';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SENSITIVE_EXTRA_KEY_RE = /^(?:api[-_]?key|secret|password|passwd|access[-_]?token|refresh[-_]?token|credential|credentials)$/i;

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  coldStartReopen: true,
  agyFast: true,
  priorityVisibleRows: 5,
  priorityWindow: '24h',
  priorityMaxItems: 5,
  sidebarProjectPin: true,
  sidebarDrawerCards: true,
  sshServerTabs: true,
  sshCommandPaste: true,
  auxFileTree: true,
  imageCompact: true, imageCompactMaxEdge: 1568, imageCompactDedupRead: true, payloadWarnMb: 6, autoCompactTokens: 0,
  compact: true, userBubbleTint: false, userBubblePreset: 'accent', userBubbleColor: '#2F75C3', contextRing: true, speedStats: true, tokenUnit: 'compact', currency: 'USD', composerIndicatorTone: 'semantic', composerIndicatorCompact: false, composerQuota: true, composerQuotaWindow: 'auto', composerCachePill: true, cacheKeepAlive: false, cacheKeepAliveMinQuotaPercent: 15, cacheKeepAliveMinTokens: 150000, cacheKeepAliveMaxPings: 3, cacheKeepAliveMaxSessions: 5, cacheHotCompactMinTokens: 280000, cacheHotCompactMaxSessions: 5, gitStatusPill: true, timing: true, toolDetails: true,
  responseBranch: true, conversationMove: true, btwSubtree: true, copySessionMarkdown: true, messageEdit: true, inlineImages: true, goalBar: true, prefixLock: true, fileContextMenu: true, externalEditor: 'auto', sessionSearch: true, sessionSearchShortcut: true, sidebarFocusBell: true, progress: true, overviewQuota: false, subagentTelemetry: true, keepTurnOutline: true, keepOverviewOpen: true, pinOverview: false, taskbarBadge: true, multiAccount: false, accountSwitcher: true, accountViewMode: 'list', accountQuotaWindow: '5h', proxyEnabled: false, proxyUrl: '', proxyBypass: DEFAULT_PROXY_BYPASS, proxyForceHttp1: false, stageUpdates: true, efficientIO: false, pragmaticCoding: false, language: 'zh-CN', marketplaceTranslate: true, overviewRange: 'weeklyQuota', contextLimit: 0, sidebarProjectLimit: 0,
  themePalette: 'native', wallpaperOpacity: 78, wallpaperBlur: 0, wallpaperSwatch: 0, wallpaperFit: 'auto', wallpaperPosY: 50, lightThemePreset: 'crystal', accentTone: 'follow', cornerStyle: 'balanced', codeFont: 'default', codeLigatures: false, fontSmoothing: true, ambientIntensity: 70, sidebarCompact: false, sidebarNavFold: false, sidebarTitleMarquee: false, composerRestyle: false, placeholderStyle: 'native', logoInk: 'accent',
  motionLevel: 'off', targetFps: 120, contextStyle: 'ring', smoothCaret: false, scrollBottomMotion: 'native', streamInk: false, convAura: false, prismRim: false, composerBeamGlow: false, homeRipple: false, mascotMode: 'off',
  effortSlider: true, effortMemory: true, codeBlockFold: true, railHoverOutline: true, inlineStepDiff: true, omniViewer: false, linkTarget: 'builtin', quickContextMenu: false,
  translateSessionTitles: false,
  longPasteMode: 'chip', longPasteThreshold: 1000, docCompact: true, docCompactInlineChars: 16000, hdImagePaste: false, queueReorder: true,
  homeStudio: false, chatModeBeta: false,
  memoryOrb: true, memoryOrbUnit: 'gb', memoryEcoCss: false, memoryAutoCleanConsole: true,
  liveBurnEnabled: true, liveBurnMode: 'rolling', liveBurnMicroDecimals: true, liveBurnBackgroundSync: true,
  stallHintMinutes: 5, lowQuotaAlertPercent: 20, errorExplain: true, upgradeGuard: true
});

export const SCENE_PRESETS = Object.freeze({
  native: Object.freeze({
    themePalette: DEFAULT_SETTINGS.themePalette,
    lightThemePreset: DEFAULT_SETTINGS.lightThemePreset,
    accentTone: DEFAULT_SETTINGS.accentTone,
    cornerStyle: DEFAULT_SETTINGS.cornerStyle,
    codeFont: DEFAULT_SETTINGS.codeFont,
    codeLigatures: DEFAULT_SETTINGS.codeLigatures,
    fontSmoothing: DEFAULT_SETTINGS.fontSmoothing,
    ambientIntensity: DEFAULT_SETTINGS.ambientIntensity,
    sidebarCompact: DEFAULT_SETTINGS.sidebarCompact,
    sidebarNavFold: DEFAULT_SETTINGS.sidebarNavFold,
    sidebarTitleMarquee: DEFAULT_SETTINGS.sidebarTitleMarquee,
    composerRestyle: DEFAULT_SETTINGS.composerRestyle,
    placeholderStyle: DEFAULT_SETTINGS.placeholderStyle,
    logoInk: DEFAULT_SETTINGS.logoInk,
    motionLevel: DEFAULT_SETTINGS.motionLevel,
    targetFps: DEFAULT_SETTINGS.targetFps,
    contextStyle: DEFAULT_SETTINGS.contextStyle,
    smoothCaret: DEFAULT_SETTINGS.smoothCaret,
    scrollBottomMotion: DEFAULT_SETTINGS.scrollBottomMotion,
    streamInk: DEFAULT_SETTINGS.streamInk,
    convAura: DEFAULT_SETTINGS.convAura,
    prismRim: DEFAULT_SETTINGS.prismRim,
    composerBeamGlow: DEFAULT_SETTINGS.composerBeamGlow,
    homeRipple: DEFAULT_SETTINGS.homeRipple,
    mascotMode: DEFAULT_SETTINGS.mascotMode
  }),
  ultra: Object.freeze({
    themePalette: 'aurora',
    ambientIntensity: 100,
    sidebarCompact: true,
    sidebarTitleMarquee: true,
    composerRestyle: true,
    placeholderStyle: 'studio',
    motionLevel: 'ultra',
    targetFps: 120,
    contextStyle: 'vial',
    smoothCaret: true,
    scrollBottomMotion: 'smooth',
    streamInk: true,
    convAura: true,
    prismRim: true,
    composerBeamGlow: true,
    homeRipple: true,
    mascotMode: 'pack'
  }),
  focus: Object.freeze({
    themePalette: 'everforest',
    ambientIntensity: 35,
    sidebarCompact: true,
    motionLevel: 'subtle',
    targetFps: 120,
    contextStyle: 'ring',
    smoothCaret: true,
    scrollBottomMotion: 'smooth',
    convAura: true,
    streamInk: false,
    prismRim: false,
    homeRipple: false,
    mascotMode: 'off',
    codeBlockFold: true,
    inlineStepDiff: true
  }),
  eco: Object.freeze({
    motionLevel: 'off',
    ambientIntensity: 0,
    contextStyle: 'ring',
    scrollBottomMotion: 'native',
    streamInk: false,
    convAura: false,
    prismRim: false,
    composerBeamGlow: false,
    sidebarTitleMarquee: false,
    homeRipple: false,
    mascotMode: 'off',
    smoothCaret: false
  })
});

const ENUM_VALIDATORS = {
  language: LANGUAGE_OPTIONS,
  overviewRange: OVERVIEW_RANGE_OPTIONS,
  userBubblePreset: USER_BUBBLE_PRESETS,
  externalEditor: EXTERNAL_EDITOR_OPTIONS,
  accountViewMode: ['list', 'card'],
  accountQuotaWindow: ['5h', 'weekly'],
  contextLimit: [0, 256000, 500000, 524288, 1000000],
  imageCompactMaxEdge: [1280, 1568, 2048],
  sidebarProjectLimit: [0, 1, 2, 3, 4, 5, 10, -1],
  priorityVisibleRows: [3, 4, 5],
  priorityWindow: PRIORITY_WINDOW_OPTIONS,
  priorityMaxItems: PRIORITY_MAX_ITEMS_OPTIONS,
  themePalette: THEME_PALETTE_OPTIONS,
  wallpaperSwatch: [0, 1, 2],
  wallpaperFit: WALLPAPER_FIT_OPTIONS,
  lightThemePreset: LIGHT_THEME_PRESET_OPTIONS,
  accentTone: ACCENT_TONE_OPTIONS,
  cornerStyle: CORNER_STYLE_OPTIONS,
  codeFont: CODE_FONT_OPTIONS,
  ambientIntensity: AMBIENT_INTENSITY_OPTIONS,
  placeholderStyle: PLACEHOLDER_STYLE_OPTIONS,
  logoInk: LOGO_INK_OPTIONS,
  motionLevel: MOTION_LEVEL_OPTIONS,
  targetFps: TARGET_FPS_OPTIONS,
  contextStyle: CONTEXT_STYLE_OPTIONS,
  scrollBottomMotion: SCROLL_BOTTOM_MOTION_OPTIONS,
  mascotMode: MASCOT_MODE_OPTIONS,
  linkTarget: LINK_TARGET_OPTIONS,
  composerIndicatorTone: COMPOSER_INDICATOR_TONES,
  composerQuotaWindow: COMPOSER_QUOTA_WINDOWS,
  tokenUnit: ['compact', 'zh'],
  currency: ['USD', 'CNY'],
  longPasteMode: ['chip', 'attachment', 'off'],
  longPasteThreshold: [500, 1000, 2000, 4000],
  docCompactInlineChars: [8000, 16000, 32000],
  memoryOrbUnit: ['gb', 'pct'],
  liveBurnMode: LIVE_BURN_MODE_OPTIONS,
  stallHintMinutes: [0, 3, 5, 10, 20],
  lowQuotaAlertPercent: [0, 10, 20, 30]
};

function migrateLongPaste(input) {
  const legacyMode = Object.hasOwn(input, 'longPasteAttach') && typeof input.longPasteAttach === 'boolean'
    && !ENUM_VALIDATORS.longPasteMode.includes(input.longPasteMode);
  if (!legacyMode && input.longPasteThreshold !== 8000 && !Object.hasOwn(input, 'longPasteAttach')) return input;
  const { longPasteAttach, ...next } = input;
  if (legacyMode) next.longPasteMode = longPasteAttach ? 'attachment' : 'off';
  if (next.longPasteThreshold === 8000) next.longPasteThreshold = 4000;
  return next;
}

function migrateThemePalette(input) {
  const palette = input.themePalette;
  return typeof palette === 'string' && Object.hasOwn(LEGACY_THEME_PALETTES, palette)
    ? { ...input, themePalette: LEGACY_THEME_PALETTES[palette] }
    : input;
}

// Settings a loaded plugin defines in its own settings.mjs (export PLUGIN_SETTINGS). Core keys always keep core rules.
const pluginSettings = new Map();
export function registerPluginSettings({ defaults = {}, validate = null, coerce = null } = {}) {
  const keys = [];
  for (const [key, fallback] of Object.entries(defaults && typeof defaults === 'object' ? defaults : {})) {
    if (Object.hasOwn(DEFAULT_SETTINGS, key)) continue;
    pluginSettings.set(key, { fallback, validate: typeof validate === 'function' ? validate : null, coerce: typeof coerce === 'function' ? coerce : null });
    keys.push(key);
  }
  return () => { for (const key of keys) pluginSettings.delete(key); };
}
export const currentDefaults = () => ({ ...DEFAULT_SETTINGS, ...Object.fromEntries([...pluginSettings].map(([key, entry]) => [key, entry.fallback])) });
const isSettingKey = key => Object.hasOwn(DEFAULT_SETTINGS, key) || pluginSettings.has(key);

const validSetting = (key, value) => {
  const plugin = !Object.hasOwn(DEFAULT_SETTINGS, key) && pluginSettings.get(key);
  if (plugin) {
    try { return plugin.validate ? plugin.validate(key, value) === true : typeof value === typeof plugin.fallback && (typeof value !== 'number' || Number.isFinite(value)); }
    catch { return false; }
  }
  if (Object.hasOwn(ENUM_VALIDATORS, key)) return ENUM_VALIDATORS[key].includes(value);
  if (key === 'userBubbleColor') return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
  if (key === 'proxyUrl') return isValidProxyUrl(value);
  if (key === 'proxyBypass') return isValidProxyBypass(value);
  if (key === 'payloadWarnMb') return Number.isInteger(value) && value >= 3 && value <= 20;
  if (key === 'autoCompactTokens') return value === 0 || (Number.isInteger(value) && value >= 1000 && value <= 2000000);
  if (key === 'cacheKeepAliveMinQuotaPercent') return Number.isInteger(value) && value >= 0 && value <= 100;
  if (key === 'cacheKeepAliveMinTokens') return Number.isInteger(value) && value >= 10000 && value <= 1000000;
  if (key === 'cacheKeepAliveMaxPings') return Number.isInteger(value) && value >= 1 && value <= 10;
  if (key === 'cacheKeepAliveMaxSessions') return Number.isInteger(value) && value >= 1 && value <= 20;
  if (key === 'cacheHotCompactMinTokens') return value === 0 || (Number.isInteger(value) && value >= 50000 && value <= 1000000);
  if (key === 'cacheHotCompactMaxSessions') return Number.isSafeInteger(value) && value >= 0;
  if (key === 'wallpaperOpacity') return Number.isInteger(value) && value >= 15 && value <= 100;
  if (key === 'wallpaperBlur') return Number.isInteger(value) && value >= 0 && value <= 32;
  if (key === 'wallpaperPosY') return Number.isInteger(value) && value >= 0 && value <= 100;
  return typeof value === 'boolean';
};

const coerceSetting = (key, value) => {
  const plugin = !Object.hasOwn(DEFAULT_SETTINGS, key) && pluginSettings.get(key);
  if (plugin) return plugin.coerce ? plugin.coerce(key, value) : value;
  if (key === 'proxyUrl') return normalizeProxyUrl(value) || '';
  if (key === 'proxyBypass') return normalizeProxyBypass(value) || DEFAULT_PROXY_BYPASS;
  if (key === 'userBubbleColor') return value.trim().toUpperCase();
  return value;
};

export function normalizeSettings(value = {}) {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? migrateThemePalette(migrateLongPaste(value)) : {};
  return Object.fromEntries(
    Object.entries(currentDefaults()).map(([key, fallback]) => [
      key,
      validSetting(key, input[key]) ? coerceSetting(key, input[key]) : fallback
    ])
  );
}

function stripProxyCredentials(rawUrl = '') {
  const normalized = normalizeProxyUrl(rawUrl);
  if (!normalized) return '';
  try {
    const parsed = new URL(normalized);
    if (!parsed.username && !parsed.password) return normalized;
    const host = parsed.hostname.includes(':') && !parsed.hostname.startsWith('[')
      ? `[${parsed.hostname}]`
      : parsed.hostname;
    const port = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//${host}${port}`;
  } catch {
    return '';
  }
}

function sanitizeExtraValue(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return undefined;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map(item => sanitizeExtraValue(item, seen)).filter(item => item !== undefined);
  }
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_EXTRA_KEY_RE.test(key)) continue;
    if (key === 'proxyUrl' && typeof entry === 'string') {
      out[key] = stripProxyCredentials(entry);
      continue;
    }
    const clean = sanitizeExtraValue(entry, seen);
    if (clean !== undefined) out[key] = clean;
  }
  return out;
}

export function exportSanitizedSettings(settingsObj = {}, extra = {}) {
  const sanitizedSettings = normalizeSettings(settingsObj);
  if (sanitizedSettings.proxyUrl) {
    sanitizedSettings.proxyUrl = stripProxyCredentials(sanitizedSettings.proxyUrl);
  }
  const cleanExtra = extra && typeof extra === 'object' && !Array.isArray(extra)
    ? sanitizeExtraValue(extra)
    : {};
  return {
    ...cleanExtra,
    format: SETTINGS_EXPORT_FORMAT,
    exportedAt: new Date().toISOString(),
    settings: sanitizedSettings
  };
}

export function importSanitizedSettings(bundle, currentSettings = DEFAULT_SETTINGS) {
  let parsed = bundle;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed.replace(/^\uFEFF/, '')); } catch { throw new Error('配置 JSON 格式无效'); }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('配置 JSON 格式无效');
  }
  if (Object.hasOwn(parsed, 'format') && parsed.format !== SETTINGS_EXPORT_FORMAT && parsed.format !== 'agy-max-settings-v1') {
    throw new Error('配置 JSON 格式无效');
  }
  let source = parsed;
  if (Object.hasOwn(parsed, 'settings')) {
    if (!parsed.settings || typeof parsed.settings !== 'object' || Array.isArray(parsed.settings)) {
      throw new Error('配置 JSON 格式无效');
    }
    source = parsed.settings;
  }
  const patch = {};
  for (const [key, value] of Object.entries(migrateThemePalette(migrateLongPaste(source)))) {
    if (Object.hasOwn(DEFAULT_SETTINGS, key) && validSetting(key, value)) {
      patch[key] = coerceSetting(key, value);
    }
  }
  if (!Object.keys(patch).length) {
    throw new Error('配置 JSON 格式无效');
  }
  if (Object.hasOwn(patch, 'proxyUrl') && typeof currentSettings?.proxyUrl === 'string' && currentSettings.proxyUrl) {
    const existingNorm = normalizeProxyUrl(currentSettings.proxyUrl);
    if (existingNorm && patch.proxyUrl) {
      try {
        const curUrl = new URL(existingNorm);
        const incUrl = new URL(patch.proxyUrl);
        const curHasAuth = Boolean(curUrl.username || curUrl.password);
        const incNoAuth = (!incUrl.username && !incUrl.password) || (incUrl.username === '***' && !incUrl.password);
        if (
          curHasAuth &&
          incNoAuth &&
          curUrl.protocol === incUrl.protocol &&
          curUrl.hostname === incUrl.hostname &&
          curUrl.port === incUrl.port
        ) {
          patch.proxyUrl = existingNorm;
        }
      } catch { /* Keep validated incoming proxyUrl if URL comparison fails. */ }
    }
  }
  return patch;
}
const WINDOWS_REPLACE_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);

export function writeAtomicFile(path, data, mode) {
  const tmp = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(tmp, data, { encoding: 'utf8', mode, flag: 'wx' });
    for (const delay of [0, 10, 25, 50]) {
      if (delay) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delay);
      try {
        renameSync(tmp, path);
        return;
      } catch (error) {
        if (process.platform !== 'win32' || !WINDOWS_REPLACE_ERRORS.has(error.code) || delay === 50) throw error;
      }
    }
  } finally {
    try { unlinkSync(tmp); } catch {}
  }
}

export function readJsonFile(path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

export function createSettingsStore(directory = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-max')) {
  const path = join(directory, 'settings.json');
  return {
    get() {
      try { return normalizeSettings(existsSync(path) ? readJsonFile(path) : {}); }
      catch { return { ...DEFAULT_SETTINGS }; }
    },
    set(patch) {
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('设置格式无效');
      if (Object.hasOwn(patch, 'longPasteAttach') && typeof patch.longPasteAttach === 'boolean') patch = migrateLongPaste(patch);
      patch = migrateThemePalette(patch);
      for (const [key, value] of Object.entries(patch)) {
        if (!isSettingKey(key) || !validSetting(key,value)) throw new Error('设置选项无效');
      }
      const value = normalizeSettings({ ...this.get(), ...patch });
      // Keys this core does not know (e.g. written by a newer plugin) stay in the file instead of being dropped.
      let extras = {};
      try {
        const raw = existsSync(path) ? readJsonFile(path) : {};
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          extras = Object.fromEntries(Object.entries(migrateThemePalette(migrateLongPaste(raw))).filter(([key]) => !Object.hasOwn(DEFAULT_SETTINGS, key)));
        }
      } catch {}
      mkdirSync(directory, { recursive: true });
      // Owner-only: the proxy URL may carry a user name and password.
      writeAtomicFile(path, JSON.stringify({ ...extras, ...value }, null, 2) + '\n', 0o600);
      return value;
    },
    // Drops keys a purged plugin defined; core keys are reset through set() instead.
    remove(keys) {
      if (!existsSync(path)) return;
      const raw = readJsonFile(path);
      const drop = (Array.isArray(keys) ? keys : []).filter(key => typeof key === 'string' && !Object.hasOwn(DEFAULT_SETTINGS, key) && Object.hasOwn(raw, key));
      if (!drop.length) return;
      for (const key of drop) delete raw[key];
      writeAtomicFile(path, JSON.stringify(raw, null, 2) + '\n', 0o600);
    }
  };
}
