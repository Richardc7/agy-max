import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const SETTINGS_EXPORT_FORMAT = 'agy-powertools-settings-v1';

const URL_WITH_USERINFO_RE = /^([a-z][a-z0-9+.-]*:\/\/)[^/?#\s]*@/i;
const SENSITIVE_EXTRA_KEY_RE = /^(?:api[-_]?key|secret|password|passwd|access[-_]?token|refresh[-_]?token|credential|credentials)$/i;

// Settings the core itself uses. Every other key belongs to the plugin that defines it (settings.mjs PLUGIN_SETTINGS).
export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  coldStartReopen: true,
  multiAccount: false,
  accountSwitcher: true,
  accountViewMode: 'list',
  accountQuotaWindow: '5h',
  translateSessionTitles: false
});

const CORE_ENUMS = { accountViewMode: ['list', 'card'], accountQuotaWindow: ['5h', 'weekly'] };
// Core keys that travel with a settings export and to SSH windows.
const CORE_PORTABLE_KEYS = Object.freeze(['coldStartReopen']);

// A loaded plugin registers PLUGIN_SETTINGS from its settings.mjs:
//   defaults        { key: default }                      required; keys must not collide with core keys
//   validate(k, v)  true when v is acceptable              default: same type as the default (finite numbers)
//   coerce(k, v)    normalised value                       default: v
//   migrate(raw)    returns raw with legacy forms updated  run before validation on the whole settings object
//   exportValue(k, v)          value for a settings export, undefined to leave it out (e.g. strip secrets)
//   importValue(k, v, current) value to import, given the current value (e.g. keep a stored password)
//   portable        keys that travel with a settings export and to SSH windows (default: all defaults keys)
const pluginSettings = new Map();
const pluginSchemas = new Set();
export function registerPluginSettings(schema = {}) {
  const { defaults = {}, validate = null, coerce = null } = schema || {};
  const fn = name => (typeof schema?.[name] === 'function' ? schema[name] : null);
  const entry = { validate: typeof validate === 'function' ? validate : null, coerce: typeof coerce === 'function' ? coerce : null, migrate: fn('migrate'), exportValue: fn('exportValue'), importValue: fn('importValue') };
  const portable = new Set(Array.isArray(schema?.portable) ? schema.portable : Object.keys(defaults && typeof defaults === 'object' ? defaults : {}));
  const keys = [];
  for (const [key, fallback] of Object.entries(defaults && typeof defaults === 'object' ? defaults : {})) {
    if (Object.hasOwn(DEFAULT_SETTINGS, key)) continue;
    pluginSettings.set(key, { ...entry, fallback, portable: portable.has(key) });
    keys.push(key);
  }
  pluginSchemas.add(entry);
  return () => { for (const key of keys) pluginSettings.delete(key); pluginSchemas.delete(entry); };
}
export const currentDefaults = () => ({ ...DEFAULT_SETTINGS, ...Object.fromEntries([...pluginSettings].map(([key, entry]) => [key, entry.fallback])) });
export const portableSettingKeys = () => new Set([...CORE_PORTABLE_KEYS, ...[...pluginSettings].filter(([, entry]) => entry.portable).map(([key]) => key)]);
const isSettingKey = key => Object.hasOwn(DEFAULT_SETTINGS, key) || pluginSettings.has(key);

const migrateAll = input => {
  let next = input;
  for (const entry of pluginSchemas) {
    if (!entry.migrate) continue;
    try { const out = entry.migrate({ ...next }); if (out && typeof out === 'object' && !Array.isArray(out)) next = out; } catch {}
  }
  return next;
};

const validSetting = (key, value) => {
  const plugin = !Object.hasOwn(DEFAULT_SETTINGS, key) && pluginSettings.get(key);
  if (plugin) {
    try { return plugin.validate ? plugin.validate(key, value) === true : typeof value === typeof plugin.fallback && (typeof value !== 'number' || Number.isFinite(value)); }
    catch { return false; }
  }
  if (Object.hasOwn(CORE_ENUMS, key)) return CORE_ENUMS[key].includes(value);
  return typeof value === 'boolean';
};

const coerceSetting = (key, value) => {
  const plugin = !Object.hasOwn(DEFAULT_SETTINGS, key) && pluginSettings.get(key);
  if (plugin?.coerce) { try { return plugin.coerce(key, value); } catch { return plugin.fallback; } }
  return value;
};

export function normalizeSettings(value = {}) {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? migrateAll(value) : {};
  return Object.fromEntries(
    Object.entries(currentDefaults()).map(([key, fallback]) => [
      key,
      validSetting(key, input[key]) ? coerceSetting(key, input[key]) : fallback
    ])
  );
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
    // Any URL with a user name or password (e.g. a proxy) leaves without them.
    if (typeof entry === 'string' && URL_WITH_USERINFO_RE.test(entry)) { out[key] = entry.replace(URL_WITH_USERINFO_RE, '$1'); continue; }
    const clean = sanitizeExtraValue(entry, seen);
    if (clean !== undefined) out[key] = clean;
  }
  return out;
}

export function exportSanitizedSettings(settingsObj = {}, extra = {}) {
  const sanitizedSettings = {};
  for (const [key, value] of Object.entries(normalizeSettings(settingsObj))) {
    const plugin = !Object.hasOwn(DEFAULT_SETTINGS, key) && pluginSettings.get(key);
    let out = value;
    if (plugin?.exportValue) { try { out = plugin.exportValue(key, value); } catch { out = undefined; } }
    if (out !== undefined) sanitizedSettings[key] = out;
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
  for (const [key, raw] of Object.entries(migrateAll(source))) {
    if (!isSettingKey(key)) continue;
    const plugin = !Object.hasOwn(DEFAULT_SETTINGS, key) && pluginSettings.get(key);
    let value = raw;
    if (plugin?.importValue) { try { value = plugin.importValue(key, raw, currentSettings?.[key]); } catch { continue; } }
    if (validSetting(key, value)) patch[key] = coerceSetting(key, value);
  }
  if (!Object.keys(patch).length) {
    throw new Error('配置 JSON 格式无效');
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
      patch = migrateAll(patch);
      for (const [key, value] of Object.entries(patch)) {
        if (!isSettingKey(key) || !validSetting(key,value)) throw new Error('设置选项无效');
      }
      const value = normalizeSettings({ ...this.get(), ...patch });
      // Keys this core does not know (e.g. written by a newer plugin) stay in the file instead of being dropped.
      let extras = {};
      try {
        const raw = existsSync(path) ? readJsonFile(path) : {};
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          extras = Object.fromEntries(Object.entries(migrateAll(raw)).filter(([key]) => !isSettingKey(key)));
        }
      } catch {}
      mkdirSync(directory, { recursive: true });
      // Owner-only: plugin settings may carry credentials (e.g. a proxy URL with a password).
      writeAtomicFile(path, JSON.stringify({ ...extras, ...value }, null, 2) + '\n', 0o600);
      return value;
    },
    // Puts back saved values for keys not in the file, unvalidated: a plugin's settings are only known once it
    // loads, and then normalizeSettings() replaces anything it does not accept with its default.
    restore(patch) {
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return;
      const raw = existsSync(path) ? readJsonFile(path) : {};
      const add = Object.entries(patch).filter(([key]) => !Object.hasOwn(DEFAULT_SETTINGS, key) && !Object.hasOwn(raw, key));
      if (!add.length) return;
      mkdirSync(directory, { recursive: true });
      writeAtomicFile(path, JSON.stringify({ ...raw, ...Object.fromEntries(add) }, null, 2) + '\n', 0o600);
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
