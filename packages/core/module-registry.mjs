import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { compareVersions } from '../../lib/updates.mjs';
import {
  pluginApiSupported,
  detectLegacyUsedOptionalModules,
  isValidModuleId,
  moduleMeta,
  pluginCompatibilityError
} from './catalog.mjs';
import { decodeModuleBundle, sha256Hex, validateModuleBundle, writeModuleBundle } from './module-bundle.mjs';
import { removeLaunchContribution } from '../../lib/launch-env.mjs';
import { TRUSTED_PLUGIN_KEYS, assertSignedBundle, parseSignedCatalog } from './plugin-trust.mjs';

// Rule files and agent hooks written by cores up to v1.5.3, before plugins declared their own.
const LEGACY_RULE_FILES = Object.freeze(['agy-max-stage-updates.md', 'agy-max-efficient-io.md', 'agy-max-pragmatic-coding.md', 'agy-max-reply-suggestions.md']);
const LEGACY_HOOK_ENTRIES = Object.freeze(['agy-max-telemetry', 'agy-max/cache-keepalive', 'agy-max/image-compact', 'agy-max-ssh-boundary']);
const PLUGIN_RULE_PREFIX = 'agy-max-plugin-';
const PLUGIN_HOOK_PREFIX = 'agy-max-plugin/';
const HOOK_EVENTS = new Set(['PreInvocation', 'PostInvocation', 'PreToolUse', 'PostToolUse']);
const PLUGIN_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}(?:\/[A-Za-z0-9][A-Za-z0-9._-]{0,80}){0,3}$/;
const HOOK_NAME_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;

// Antigravity runs a hook command from its own process, so the command finds the core and asks it to run the
// plugin script; the neutral answer is printed whenever the core or the plugin is missing so a hook never blocks a turn.
function hookCommand(id, script, event) {
  const passJson = JSON.stringify(JSON.stringify(event === 'PreToolUse' ? { decision: 'allow' } : {}));
  const js = `const f=require('fs'),p=require('path'),u=require('url'),e=process.env,pass=()=>process.stdout.write(${passJson}),d=[e.PLUGIN_ROOT,e.AGY_PLUGIN_ROOT,p.join(require('os').homedir(),'.gemini','config','plugins','agy-max')].find(x=>x&&f.existsSync(p.join(x,'plugin.json'))&&f.existsSync(p.join(x,'scripts','plugin-hook.mjs')));if(d){const s=p.resolve(d,'scripts','plugin-hook.mjs');process.argv.splice(1,0,s);import(u.pathToFileURL(s).href).catch(pass)}else pass()`;
  return `node -e ${JSON.stringify(js)} ${id} ${script} ${event}`;
}

// The plugin's `agentHooks` in module.json: { name: { setting?, events: { PreToolUse: [{ matcher?, script, timeout? }] } } }.
export function pluginHookEntries(id, manifest) {
  const entries = {};
  for (const [name, spec] of Object.entries(manifest?.agentHooks && typeof manifest.agentHooks === 'object' ? manifest.agentHooks : {})) {
    if (!HOOK_NAME_RE.test(name) || !spec || typeof spec.events !== 'object') continue;
    const entry = {};
    for (const [event, list] of Object.entries(spec.events)) {
      if (!HOOK_EVENTS.has(event) || !Array.isArray(list)) continue;
      const commands = list.filter(h => typeof h?.script === 'string' && PLUGIN_FILE_RE.test(h.script) && !h.script.split('/').includes('..')).map(h => {
        const command = { type: 'command', command: hookCommand(id, h.script, event), timeout: Number.isInteger(h.timeout) && h.timeout > 0 && h.timeout <= 30 ? h.timeout : 5 };
        return typeof h.matcher === 'string' && h.matcher ? { matcher: h.matcher, hooks: [command] } : command;
      });
      if (commands.length) entry[event] = commands;
    }
    if (Object.keys(entry).length) entries[`${PLUGIN_HOOK_PREFIX}${id}/${name}`] = { setting: typeof spec.setting === 'string' ? spec.setting : '', entry };
  }
  return entries;
}

// The plugin's `rules` in module.json: [{ file: 'rules/x.md', setting? }], copied as agy-max-plugin-<id>-<name>.md.
export function pluginRuleFiles(id, manifest, dir) {
  const files = [];
  for (const rule of Array.isArray(manifest?.rules) ? manifest.rules : []) {
    const file = typeof rule === 'string' ? rule : rule?.file;
    if (typeof file !== 'string' || !PLUGIN_FILE_RE.test(file) || !file.endsWith('.md')) continue;
    files.push({ source: join(dir, file), target: `${PLUGIN_RULE_PREFIX}${id}-${file.split('/').pop()}`, setting: typeof rule?.setting === 'string' ? rule.setting : '' });
  }
  return files;
}

const MAX_DOWNLOAD_BYTES = 16 * 1024 * 1024;
// A 4 MB plugin took about 60 s from GitHub on a slow link; there is no bundled copy to fall back to any more.
const BUNDLE_DOWNLOAD_TIMEOUT_MS = 180000;
const MAX_IMPORT_BYTES = 64 * 1024 * 1024;
const ASSET_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.bundle\.gz$/;
const STORE_DIR_RE = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,80}$/;

function writeAtomicJson(filePath, value, mode = 0o600) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = join(dirname(filePath), `.agy-mod-${randomUUID()}.tmp`);
  try {
    writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode });
    renameSync(tmp, filePath);
  } finally {
    try { unlinkSync(tmp); } catch {}
  }
}

function writeAtomicBytes(filePath, bytes) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = join(dirname(filePath), `.agy-mod-${randomUUID()}.tmp`);
  try {
    writeFileSync(tmp, bytes, { mode: 0o600 });
    renameSync(tmp, filePath);
  } finally {
    try { unlinkSync(tmp); } catch {}
  }
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!existsSync(filePath)) return fallback;
    return JSON.parse(readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

// Windows AV/indexers briefly lock files; retry the rename a few times before giving up.
function renameWithRetry(from, to, attempts = 5) {
  for (let i = 0; ; i++) {
    try {
      renameSync(from, to);
      return;
    } catch (err) {
      if (i >= attempts - 1 || !RETRYABLE_RENAME_CODES.has(err?.code)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (i + 1));
    }
  }
}

function bundleManifest(bundle) {
  const file = bundle?.files?.find(f => f.path === 'module.json');
  try { return file ? JSON.parse(Buffer.from(file.data, 'base64').toString('utf8')) : {}; } catch { return {}; }
}

function assertSafeChild(root, target) {
  const resolvedRoot = resolve(root);
  const resolvedTarget = resolve(target);
  const rel = relative(resolvedRoot, resolvedTarget);
  if (!rel || rel === '..' || rel.startsWith('../') || rel.startsWith('..\\') || isAbsolute(rel)) {
    throw new Error('模块目录路径越界');
  }
  return resolvedTarget;
}

function directoryByteSize(dir) {
  let total = 0;
  try {
    const st = lstatSync(dir, { throwIfNoEntry: false });
    if (!st || st.isSymbolicLink() || !st.isDirectory()) return 0;
    for (const entry of readdirSync(dir)) {
      const p = join(dir, entry);
      const child = lstatSync(p, { throwIfNoEntry: false });
      if (!child || child.isSymbolicLink()) continue;
      if (child.isDirectory()) total += directoryByteSize(p);
      else if (child.isFile()) total += child.size;
    }
  } catch {}
  return total;
}

function hasNonEmptyArrayInJson(filePath, key) {
  const data = readJsonSafe(filePath, null);
  if (!data || typeof data !== 'object') return false;
  if (Array.isArray(data)) return data.length > 0;
  const value = data[key];
  // ssh-projects stores hosts/projects as id-keyed objects, accounts.json as an array.
  return Array.isArray(value) ? value.length > 0 : Boolean(value && typeof value === 'object' && Object.keys(value).length > 0);
}

function githubRepoPath(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com') return '';
    const repoPath = parsed.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
    return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoPath) ? repoPath : '';
  } catch {
    return '';
  }
}

async function fetchBytes(url, fetcher, { maxBytes = MAX_DOWNLOAD_BYTES, timeoutMs = 20000 } = {}) {
  const res = await fetcher(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
  if (!res?.ok) throw new Error(`HTTP ${res?.status || 0}`);
  if (res.url) {
    const finalHost = new URL(res.url).hostname.toLowerCase();
    if (finalHost !== 'github.com' && !finalHost.endsWith('.githubusercontent.com')) throw new Error('插件下载重定向域名不受信任');
  }
  if (Number(res.headers?.get?.('content-length') || 0) > maxBytes) throw new Error('插件下载包过大');
  if (res.body && typeof res.body[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > maxBytes) throw new Error('插件下载包过大');
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error('插件下载包过大');
  return buf;
}

// Writes what active plugins declare into the Antigravity plugin folder: their rule files and agent hooks.
// `plugins` is [{ id, manifest, dir }] for active plugins; a rule or hook tied to a setting follows that setting,
// and a setting this process does not know yet (plugin not loaded) leaves the current file as it is.
export function syncRuntimeModuleIntegrations({ installedPluginDir, plugins = [], settings = {} }) {
  if (!installedPluginDir || !existsSync(join(installedPluginDir, 'plugin.json'))) return;
  const enabled = settings?.enabled !== false;
  const wanted = setting => (!setting ? enabled : settings?.[setting] === undefined ? null : enabled && settings[setting] === true);
  try {
    const mcpPath = join(installedPluginDir, 'mcp_config.json');
    if (existsSync(mcpPath) && !lstatSync(mcpPath).isSymbolicLink()) {
      const want = { mcpServers: {} };
      const cur = readJsonSafe(mcpPath, null);
      if (JSON.stringify(cur) !== JSON.stringify(want)) {
        writeAtomicJson(mcpPath, want, 0o644);
      }
    }
    const hooksPath = join(installedPluginDir, 'hooks.json');
    if (!existsSync(hooksPath) || !lstatSync(hooksPath).isSymbolicLink()) {
      const cur = readJsonSafe(hooksPath, {}) || {};
      const next = {};
      for (const [name, value] of Object.entries(cur)) {
        if (!LEGACY_HOOK_ENTRIES.includes(name) && !name.startsWith(PLUGIN_HOOK_PREFIX)) next[name] = value;
      }
      for (const { id, manifest } of plugins) {
        for (const [name, { setting, entry }] of Object.entries(pluginHookEntries(id, manifest))) {
          const on = wanted(setting);
          next[name] = { ...entry, enabled: on === null ? cur[name]?.enabled === true : on };
        }
      }
      if (JSON.stringify(cur) !== JSON.stringify(next)) writeAtomicJson(hooksPath, next, 0o644);
    }
    const rulesDir = join(installedPluginDir, 'rules');
    if (existsSync(rulesDir) && !lstatSync(rulesDir).isSymbolicLink()) {
      const keep = new Set();
      for (const { id, manifest, dir } of plugins) {
        for (const rule of pluginRuleFiles(id, manifest, dir)) {
          const target = join(rulesDir, rule.target);
          const on = wanted(rule.setting);
          if (on === null) { if (existsSync(target)) keep.add(rule.target); continue; }
          if (!on) continue;
          let text = null;
          try { text = readFileSync(rule.source, 'utf8'); } catch {}
          if (text === null) continue;
          keep.add(rule.target);
          let cur = null;
          try { cur = readFileSync(target, 'utf8'); } catch {}
          if (cur !== text) writeFileSync(target, text, { mode: 0o644 });
        }
      }
      for (const name of readdirSync(rulesDir)) {
        if ((name.startsWith(PLUGIN_RULE_PREFIX) && !keep.has(name)) || LEGACY_RULE_FILES.includes(name)) unlinkSync(join(rulesDir, name));
      }
    }
  } catch { /* Never fail sidecar boot if installed dir is read-only. */ }
}

// Store layout per plugin: modules/<id>/current.json points at modules/<id>/<version>-<digest>/, and the verified
// bundle stays beside it as <version>-<digest>.bundle.gz for remote hosts and rollback. A new version never
// overwrites the directory the running instance was imported from, so updates load fresh code.
export function createModuleRegistry({
  home = homedir(),
  pluginRoot,
  installedPluginDir = '',
  dataDir = join(resolve(home), '.gemini', 'antigravity', 'plugin_data', 'agy-max'),
  settingsStore = null,
  defaultSettings = {},
  version = '1.6.0',
  pluginsUrl = '',
  fetcher = globalThis.fetch,
  syncIntegrations = false,
  onModulesChanged = null,
  stopModule = null,
  vaults = null,
  trustedKeys = TRUSTED_PLUGIN_KEYS
} = {}) {
  const resolvedHome = resolve(home);
  const resolvedPluginRoot = resolve(pluginRoot || join(resolvedHome, '.gemini', 'config', 'plugins', 'agy-max'));
  const resolvedDataDir = resolve(dataDir);
  const modulesRoot = join(resolvedDataDir, 'modules');
  const offlineRoot = join(modulesRoot, '.offline');
  const moduleDataRoot = join(resolvedDataDir, 'module_data');
  const manifestPath = join(resolvedDataDir, 'modules-manifest.json');
  const catalogCachePath = join(resolvedDataDir, 'plugin-catalog.json');
  const repoPath = githubRepoPath(pluginsUrl);

  // ---------- selection manifest ----------

  // { manifest } when valid, { missing: true } only on ENOENT, { error } when it exists but cannot be read or parsed.
  function readManifestFile() {
    let raw;
    try {
      raw = JSON.parse(readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
    } catch (err) {
      return err?.code === 'ENOENT' ? { missing: true } : { error: err };
    }
    if (!raw || raw.format !== 1 || !Array.isArray(raw.installed)) return { error: new Error('模块清单格式无效') };
    const ids = list => [...new Set((Array.isArray(list) ? list : []).filter(isValidModuleId))];
    const devMounts = {};
    for (const [id, dir] of Object.entries(raw.devMounts && typeof raw.devMounts === 'object' ? raw.devMounts : {})) {
      if (isValidModuleId(id) && typeof dir === 'string' && isAbsolute(dir)) devMounts[id] = dir;
    }
    return { manifest: {
      format: 1,
      initializedVersion: String(raw.initializedVersion || version),
      migratedFromLegacy: Boolean(raw.migratedFromLegacy),
      agyFastMigrated: Boolean(raw.agyFastMigrated),
      installed: ids(raw.installed),
      pendingLegacy: ids(raw.pendingLegacy),
      explicitlyUninstalled: ids(raw.explicitlyUninstalled),
      devMounts,
      pendingRemoval: (Array.isArray(raw.pendingRemoval) ? raw.pendingRemoval : []).filter(name => typeof name === 'string' && /^[^/\\]+(?:\/[^/\\]+)?$/.test(name) && !name.split('/').includes('..'))
    } };
  }

  function readManifest() {
    return readManifestFile().manifest || null;
  }

  function saveManifest(next) {
    const pendingLegacy = (next.pendingLegacy || []).filter(id =>
      !next.installed.includes(id) && !next.explicitlyUninstalled?.includes(id));
    const devMounts = next.devMounts && Object.keys(next.devMounts).length ? next.devMounts : null;
    const pendingRemoval = [...new Set(next.pendingRemoval || [])];
    writeAtomicJson(manifestPath, {
      format: 1,
      initializedVersion: next.initializedVersion || version,
      migratedFromLegacy: Boolean(next.migratedFromLegacy),
      ...(next.agyFastMigrated ? { agyFastMigrated: true } : {}),
      ...(pendingLegacy.length ? { pendingLegacy } : {}),
      installed: [...new Set(next.installed.filter(isValidModuleId))],
      explicitlyUninstalled: [...new Set((next.explicitlyUninstalled || []).filter(isValidModuleId))],
      ...(devMounts ? { devMounts } : {}),
      ...(pendingRemoval.length ? { pendingRemoval } : {}),
      updatedAt: Date.now()
    });
    next.pendingLegacy = pendingLegacy;
  }

  function updateManifest(change) {
    const latest = readManifest() || ensureInitialized();
    const next = { ...latest, devMounts: { ...(latest.devMounts || {}) }, pendingRemoval: [...(latest.pendingRemoval || [])] };
    change(next);
    saveManifest(next);
    syncIntegrationsIfNeeded(next);
    return next;
  }

  let initializingManifest = null;

  function syncIntegrationsIfNeeded(manifest) {
    if (!syncIntegrations || !manifest) return;
    const targetDir = installedPluginDir || resolvedPluginRoot;
    const plugins = [];
    for (const id of knownIds(manifest)) {
      const st = resolveModuleState(id, manifest);
      if (!st?.active) continue;
      const moduleJson = readJsonSafe(join(st.dir, 'module.json'), null);
      if (moduleJson) plugins.push({ id, manifest: moduleJson, dir: st.dir });
    }
    syncRuntimeModuleIntegrations({ installedPluginDir: targetDir, plugins, settings: settingsStore?.get?.() || defaultSettings || {} });
  }

  function hasSavedSshProjects() {
    const sshDir = join(resolvedDataDir, 'ssh-projects');
    return hasNonEmptyArrayInJson(join(resolvedDataDir, 'ssh-tabs.json'), 'tabs')
      || hasNonEmptyArrayInJson(join(sshDir, 'projects.json'), 'projects')
      || hasNonEmptyArrayInJson(join(sshDir, 'hosts.json'), 'hosts');
  }

  function initialManifest() {
    const settingsPath = join(resolvedDataDir, 'settings.json');
    // Upgraders from v1.4.x keep the optional modules they were using; they wait in pendingLegacy until a package arrives.
    const legacyExtra = existsSync(settingsPath)
      ? detectLegacyUsedOptionalModules(readJsonSafe(settingsPath, {}), { hasSavedSsh: hasSavedSshProjects() })
      : [];
    return {
      format: 1,
      initializedVersion: version,
      migratedFromLegacy: legacyExtra.length > 0,
      agyFastMigrated: true,
      installed: [],
      explicitlyUninstalled: [],
      pendingLegacy: legacyExtra,
      devMounts: {},
      pendingRemoval: []
    };
  }

  // Up to v1.5.1 the managed agy-fast came with workspace navigation. Keep it for users who had it.
  function migrateAgyFast(manifest) {
    if (manifest.agyFastMigrated) return false;
    manifest.agyFastMigrated = true;
    const settings = readJsonSafe(join(resolvedDataDir, 'settings.json'), {}) || {};
    const managed = existsSync(join(resolvedDataDir, 'agy-fast-managed.json'))
      || existsSync(join(resolvedHome, '.gemini', 'config', 'plugins', 'agy-fast', '.agy-max-managed.json'));
    if (manifest.installed.includes('workspace-nav') && settings.agyFast !== false && managed
      && !manifest.installed.includes('agy-fast') && !manifest.explicitlyUninstalled.includes('agy-fast')) {
      manifest.pendingLegacy = [...new Set([...(manifest.pendingLegacy || []), 'agy-fast'])];
    }
    return true;
  }

  function retryPendingRemoval(manifest) {
    if (!manifest.pendingRemoval?.length) return false;
    const left = [];
    for (const name of manifest.pendingRemoval) {
      try { rmSync(assertSafeChild(modulesRoot, join(modulesRoot, name)), { recursive: true, force: true }); }
      catch { left.push(name); }
    }
    const changed = left.length !== manifest.pendingRemoval.length;
    manifest.pendingRemoval = left;
    return changed;
  }

  // A stored copy nobody selected that this core cannot run (e.g. a plugin retired in v1.4) can never load again;
  // uninstall would have removed it. Only code lives there, its data stays in module_data. Checked once per process.
  let orphansChecked = false;
  function pruneOrphans(manifest) {
    if (orphansChecked) return false;
    orphansChecked = true;
    const keep = new Set([...manifest.installed, ...(manifest.pendingLegacy || []), ...Object.keys(manifest.devMounts || {})]);
    const before = manifest.pendingRemoval.length;
    for (const id of storedIds()) {
      if (!keep.has(id) && pluginCompatibilityError(readJsonSafe(join(storedDir(id), 'module.json'), {}), version)) removeOrRecord(id, manifest);
    }
    return manifest.pendingRemoval.length !== before;
  }

  function ensureInitialized() {
    if (initializingManifest) return initializingManifest;
    const read = readManifestFile();
    let manifest = read.manifest || null;
    if (read.error) {
      // The manifest exists but is unreadable (AV lock, partial write): keep what is on disk instead of
      // re-running first install, which would bring back modules the user uninstalled. Nothing is saved here.
      const installed = storedIds();
      manifest = {
        format: 1,
        initializedVersion: version,
        migratedFromLegacy: false,
        agyFastMigrated: true,
        installed,
        pendingLegacy: [],
        explicitlyUninstalled: [],
        devMounts: {},
        pendingRemoval: [],
        readError: String(read.error?.message || read.error)
      };
    } else {
      const firstRun = !manifest;
      if (firstRun) manifest = initialManifest();
      let dirty = firstRun;
      if (migrateAgyFast(manifest)) dirty = true;
      if (retryPendingRemoval(manifest)) dirty = true;
      if (pruneOrphans(manifest)) dirty = true;
      if (dirty) saveManifest(manifest);
    }
    initializingManifest = manifest;
    try {
      syncIntegrationsIfNeeded(manifest);
    } finally {
      initializingManifest = null;
    }
    return manifest;
  }

  // ---------- installed copies ----------

  function idRoot(id) {
    return assertSafeChild(modulesRoot, join(modulesRoot, id));
  }

  function currentPointer(id) {
    const pointer = readJsonSafe(join(idRoot(id), 'current.json'), null);
    if (!pointer || typeof pointer.dir !== 'string' || !STORE_DIR_RE.test(pointer.dir)) return null;
    return pointer;
  }

  // The directory the plugin runs from: the versioned copy, or a flat copy written by cores up to v1.5.1.
  function storedDir(id) {
    const pointer = currentPointer(id);
    if (pointer) {
      const dir = join(idRoot(id), pointer.dir);
      if (readJsonSafe(join(dir, 'module.json'))?.id === id) return dir;
    }
    if (readJsonSafe(join(idRoot(id), 'module.json'))?.id === id) return idRoot(id);
    return '';
  }

  function resolveDevLocalDir(id, manifest) {
    const candidate = manifest?.devMounts?.[id];
    if (!candidate) return '';
    try {
      const st = statSync(candidate, { throwIfNoEntry: false });
      if (!st?.isDirectory()) return '';
      return readJsonSafe(join(candidate, 'module.json'), null)?.id === id ? resolve(candidate) : '';
    } catch {
      return '';
    }
  }

  // Plugins stored on disk, in any core's layout.
  function storedIds() {
    try { return readdirSync(modulesRoot).filter(id => isValidModuleId(id) && storedDir(id)); } catch { return []; }
  }

  // Every plugin this core can say something about: chosen, carried over, mounted, or listed by a signed catalog.
  // A stored copy nobody chose (e.g. a plugin retired since v1.4) is left out: it cannot run and no source offers it.
  function knownIds(manifest = ensureInitialized()) {
    const ids = new Set([...manifest.installed, ...(manifest.pendingLegacy || []), ...Object.keys(manifest.devMounts || {})]);
    const catalog = cachedCatalog();
    for (const entry of catalog?.plugins || []) if (isValidModuleId(entry?.id) && catalogEntry(catalog, entry.id)) ids.add(entry.id);
    return [...ids];
  }

  function resolveModuleState(id, manifest = ensureInitialized()) {
    if (!isValidModuleId(id)) return null;
    const listed = catalogEntry(cachedCatalog(), id);
    const pendingRemoval = (manifest.pendingRemoval || []).filter(name => name === id || name.startsWith(`${id}/`) || name.startsWith(`.trash-${id}-`));
    const devDir = resolveDevLocalDir(id, manifest);
    if (devDir) {
      const moduleJson = readJsonSafe(join(devDir, 'module.json'), {});
      const error = pluginCompatibilityError(moduleJson, version);
      const meta = moduleMeta(id, moduleJson, listed);
      return {
        ...meta,
        installed: true,
        selected: true,
        active: !error,
        error,
        source: 'dev-local',
        dir: devDir,
        installedVersion: moduleJson.version || '',
        bytes: directoryByteSize(devDir),
        hasSavedData: hasSavedModuleData(id, meta),
        pendingRemoval
      };
    }
    const selected = manifest.installed.includes(id);
    const wanted = selected || (manifest.pendingLegacy || []).includes(id);
    const dir = selected ? storedDir(id) : '';
    const moduleJson = dir ? readJsonSafe(join(dir, 'module.json'), {}) : null;
    const error = dir ? pluginCompatibilityError(moduleJson, version) : '';
    const receipt = dir ? readJsonSafe(join(dir, '.agy-module-receipt.json'), null) : null;
    const meta = moduleMeta(id, moduleJson, listed);
    return {
      ...meta,
      installed: Boolean(dir),
      selected,
      active: Boolean(dir) && !error,
      // Selected (or carried over from an older install) but missing or built for another core.
      needsRepair: wanted && (!dir || Boolean(error)),
      error,
      source: dir ? 'store' : 'none',
      dir,
      installedVersion: moduleJson?.version || receipt?.version || '',
      bytes: dir ? (receipt?.totalBytes || directoryByteSize(dir)) : 0,
      hasSavedData: hasSavedModuleData(id, meta),
      pendingRemoval
    };
  }

  // Settings kept from an uninstall, or any data file the plugin declares, still on disk.
  function hasSavedModuleData(id, meta) {
    if (existsSync(join(moduleDataRoot, id, 'settings.snapshot.json'))) return true;
    return meta.dataFiles.some(name => {
      try { return existsSync(assertSafeChild(resolvedDataDir, join(resolvedDataDir, name))); } catch { return false; }
    });
  }

  function listModules() {
    const manifest = ensureInitialized();
    const catalog = cachedCatalog();
    return knownIds(manifest).map(id => {
      const st = resolveModuleState(id, manifest);
      const latest = catalog ? catalogEntry(catalog, id) : null;
      const installedVersion = st.installedVersion || '';
      return {
        id: st.id,
        order: st.order,
        defaultInstalled: st.defaultInstalled,
        recommended: st.defaultInstalled,
        category: st.category,
        displayName: st.displayName,
        description: st.description,
        installed: st.installed,
        active: st.active,
        source: st.source,
        localPath: st.source === 'dev-local' ? st.dir : '',
        installedVersion,
        latestVersion: latest?.version || '',
        updateAvailable: Boolean(st.installed && st.source === 'store' && latest && (st.error || compareVersions(latest.version, installedVersion) > 0)),
        needsRepair: Boolean(st.needsRepair),
        bytes: st.bytes,
        downloadBytes: latest?.bytes || 0,
        hasSavedData: st.hasSavedData,
        cleanupPending: st.pendingRemoval.length > 0,
        error: st.error || ''
      };
    }).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }

  function activeIds() {
    const manifest = ensureInitialized();
    return knownIds(manifest).map(id => resolveModuleState(id, manifest)).filter(st => st?.active)
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)).map(st => st.id);
  }

  function isActive(id) {
    if (!isValidModuleId(id)) return false;
    return Boolean(resolveModuleState(id)?.active);
  }

  function moduleDir(id) {
    if (!isValidModuleId(id)) return '';
    const st = resolveModuleState(id);
    return st?.active ? st.dir : '';
  }

  function moduleManifest(id) {
    const dir = moduleDir(id);
    return dir ? readJsonSafe(join(dir, 'module.json'), null) : null;
  }

  // ---------- trusted sources ----------

  function catalogEntry(catalog, id) {
    // A catalog may list several builds of one plugin for different core APIs; take the newest this core can run.
    let best = null;
    for (const entry of catalog?.plugins || []) {
      if (entry?.id !== id || !pluginApiSupported(entry.coreApi) || !ASSET_RE.test(entry.asset || '') || !/^[a-f0-9]{64}$/.test(entry.sha256 || '') || compareVersions(entry.version, entry.version) !== 0) continue;
      if (!best || compareVersions(entry.version, best.version) > 0) best = entry;
    }
    return best;
  }

  const catalogMemo = new Map();
  function readVerifiedCatalog(path) {
    try {
      const st = statSync(path, { throwIfNoEntry: false });
      const sigSt = statSync(`${path}.sig`, { throwIfNoEntry: false });
      if (!st || !sigSt) return null;
      const key = `${st.mtimeMs}:${st.size}:${sigSt.mtimeMs}`;
      if (catalogMemo.get(path)?.key === key) return catalogMemo.get(path).catalog;
      const catalog = parseSignedCatalog(readFileSync(path), readFileSync(`${path}.sig`, 'utf8'), trustedKeys);
      catalogMemo.set(path, { key, catalog });
      return catalog;
    } catch {
      return null;
    }
  }

  // What the plugin center lists: the last online catalog and an imported offline one together, so a plugin only an
  // offline collection has for this core (e.g. before its online release) is still listed. catalogEntry() picks the
  // newest build this core supports from either.
  function cachedCatalog() {
    const online = readVerifiedCatalog(catalogCachePath);
    const offline = readVerifiedCatalog(join(offlineRoot, 'catalog.json'));
    if (!online || !offline) return online || offline;
    return { ...online, plugins: [...(online.plugins || []), ...(offline.plugins || [])] };
  }

  async function fetchCatalog() {
    if (!repoPath || typeof fetcher !== 'function') throw new Error('未配置插件发布源');
    const base = `https://github.com/${repoPath}/releases/latest/download`;
    const [bytes, sig] = await Promise.all([
      fetchBytes(`${base}/catalog.json`, fetcher, { maxBytes: 1024 * 1024 }),
      fetchBytes(`${base}/catalog.json.sig`, fetcher, { maxBytes: 4096 })
    ]);
    const catalog = parseSignedCatalog(bytes, sig.toString('utf8'), trustedKeys);
    const previous = readVerifiedCatalog(catalogCachePath);
    // Never let an older (replayed) catalog replace a newer one already accepted.
    if (!previous || String(catalog.publishedAt || '') >= String(previous.publishedAt || '')) {
      writeAtomicBytes(catalogCachePath, bytes);
      writeAtomicBytes(`${catalogCachePath}.sig`, sig);
      return catalog;
    }
    return previous;
  }

  // Verifies identity, signature and compatibility. `expected` comes from a signed catalog when there is one.
  function verifyBundleBytes(id, bytes, expected = null) {
    if (expected && sha256Hex(bytes) !== expected.sha256) throw new Error(`插件 ${id} 的下载内容与发布目录不一致`);
    const bundle = decodeModuleBundle(bytes, { expectedId: id, expectedVersion: expected?.version || '' });
    assertSignedBundle(bundle, trustedKeys);
    const error = pluginCompatibilityError(bundleManifest(bundle), version);
    if (error) throw new Error(error);
    return bundle;
  }

  // Within one queued operation every plugin shares one catalog fetch, so an unreachable source costs one timeout, not one per plugin.
  let sharedCatalog = null;
  async function withSharedCatalog(fn) {
    let pending = null;
    sharedCatalog = () => (pending ||= fetchCatalog());
    try { return await fn(); } finally { sharedCatalog = null; }
  }

  async function obtainBundle(id) {
    const errors = [];
    if (repoPath && typeof fetcher === 'function') {
      try {
        const catalog = await (sharedCatalog ? sharedCatalog() : fetchCatalog());
        const entry = catalogEntry(catalog, id);
        if (!entry) throw new Error(`插件发布源里没有适配当前核心的 ${id}`);
        const bytes = await fetchBytes(`https://github.com/${repoPath}/releases/download/${encodeURIComponent(catalog.tag)}/${entry.asset}`, fetcher, { timeoutMs: BUNDLE_DOWNLOAD_TIMEOUT_MS });
        return { bytes, bundle: verifyBundleBytes(id, bytes, entry), source: 'online' };
      } catch (error) {
        errors.push(String(error?.message || error));
      }
    }
    const offline = readVerifiedCatalog(join(offlineRoot, 'catalog.json'));
    const entry = offline ? catalogEntry(offline, id) : null;
    if (entry) {
      try {
        const bytes = readFileSync(join(offlineRoot, entry.asset));
        return { bytes, bundle: verifyBundleBytes(id, bytes, entry), source: 'offline' };
      } catch (error) {
        errors.push(String(error?.message || error));
      }
    }
    throw new Error(`无法获取插件 ${id}：${errors.join('；') || '没有联网，也没有导入包含它的离线合集'}`);
  }

  // ---------- install, switch, rollback ----------

  function removeOrRecord(name, manifest) {
    try {
      rmSync(assertSafeChild(modulesRoot, join(modulesRoot, name)), { recursive: true, force: true });
      return true;
    } catch {
      manifest.pendingRemoval = [...new Set([...(manifest.pendingRemoval || []), name])];
      return false;
    }
  }

  function commitBundle(id, bytes, bundle, source) {
    const root = idRoot(id);
    const digest = sha256Hex(bytes);
    const dirName = `${bundle.version}-${digest.slice(0, 12)}`;
    const target = assertSafeChild(root, join(root, dirName));
    // A flat copy from an older core: set it aside so the versioned layout starts clean.
    if (existsSync(join(root, 'module.json')) && !existsSync(join(root, 'current.json'))) {
      const trash = `.trash-${id}-${randomUUID().slice(0, 8)}`;
      renameWithRetry(root, join(modulesRoot, trash));
      updateManifest(next => { removeOrRecord(trash, next); });
    }
    mkdirSync(root, { recursive: true });
    if (readJsonSafe(join(target, 'module.json'))?.id !== id) {
      const stage = assertSafeChild(root, join(root, `.stage-${randomUUID().slice(0, 8)}`));
      try {
        writeModuleBundle(bundle, stage);
        if (existsSync(target)) rmSync(target, { recursive: true, force: true });
        renameWithRetry(stage, target);
      } finally {
        if (existsSync(stage)) rmSync(stage, { recursive: true, force: true });
      }
    }
    writeAtomicBytes(join(root, `${dirName}.bundle.gz`), bytes);
    const prev = currentPointer(id);
    const previous = prev && prev.dir !== dirName && existsSync(join(root, prev.dir)) ? prev.dir : (prev?.previous || '');
    writeAtomicJson(join(root, 'current.json'), { dir: dirName, version: bundle.version, sha256: digest, source, installedAt: Date.now(), ...(previous && previous !== dirName ? { previous } : {}) });
    return { dirName, previous };
  }

  // Called once the new instance loaded in the host: drop every other version of this plugin.
  function confirmLoaded(id) {
    if (!isValidModuleId(id)) return;
    const pointer = currentPointer(id);
    if (!pointer) return;
    const root = idRoot(id);
    const keep = new Set(['current.json', pointer.dir, `${pointer.dir}.bundle.gz`]);
    const stale = (() => { try { return readdirSync(root).filter(name => !keep.has(name)); } catch { return []; } })();
    if (!stale.length && !pointer.previous) return;
    if (pointer.previous) {
      const { previous, ...rest } = pointer;
      writeAtomicJson(join(root, 'current.json'), rest);
    }
    if (stale.length) updateManifest(next => { for (const name of stale) removeOrRecord(`${id}/${name}`, next); });
  }

  // Switch back to the version that ran before the last install, e.g. when the new one failed to load.
  function rollback(id) {
    if (!isValidModuleId(id)) return false;
    const pointer = currentPointer(id);
    const root = idRoot(id);
    if (!pointer?.previous || readJsonSafe(join(root, pointer.previous, 'module.json'))?.id !== id) return false;
    const receipt = readJsonSafe(join(root, pointer.previous, '.agy-module-receipt.json'), {});
    writeAtomicJson(join(root, 'current.json'), { dir: pointer.previous, version: receipt.version || '', source: 'rollback', installedAt: Date.now(), previous: pointer.dir });
    return true;
  }

  // Puts back the values saved at uninstall for keys the user has not set since. The plugin validates them once it
  // loads, so a value its new version no longer accepts falls back to its default.
  function restoreSettingsSnapshot(id, manifest) {
    const savedPatch = readJsonSafe(join(moduleDataRoot, id, 'settings.snapshot.json'), null);
    if (!savedPatch || typeof savedPatch !== 'object' || !settingsStore) return;
    const allowed = new Set(moduleMeta(id, manifest).settingsKeys);
    const cleanPatch = Object.fromEntries(Object.entries(savedPatch).filter(([k]) => allowed.has(k)));
    if (!Object.keys(cleanPatch).length) return;
    if (typeof settingsStore.restore === 'function') { try { settingsStore.restore(cleanPatch); } catch {} return; }
    for (const [k, v] of Object.entries(cleanPatch)) { try { settingsStore.set?.({ [k]: v }); } catch {} }
  }

  async function installVerified(id, bytes, bundle, source) {
    commitBundle(id, bytes, bundle, source);
    rmSync(retainedBundlePath(id), { force: true });
    restoreSettingsSnapshot(id, bundleManifest(bundle));
    const next = updateManifest(m => {
      m.installed = [...new Set([...m.installed, id])];
      m.explicitlyUninstalled = m.explicitlyUninstalled.filter(x => x !== id);
      m.pendingLegacy = (m.pendingLegacy || []).filter(x => x !== id);
    });
    if (typeof onModulesChanged === 'function') await onModulesChanged({ action: 'install', id, activeIds: activeIds() });
    return { id, version: bundle.version, source, manifest: next };
  }

  async function doInstall(id) {
    if (!isValidModuleId(id)) throw new Error(`无效的插件标识: ${id}`);
    const manifest = ensureInitialized();
    if (resolveModuleState(id, manifest).source === 'dev-local') return { ok: true, id, delivery: 'dev-local' };
    const { bytes, bundle, source } = await obtainBundle(id);
    const done = await installVerified(id, bytes, bundle, source);
    return { ok: true, id, delivery: source, version: done.version };
  }

  // Accepts one signed plugin package, or an offline collection whose signed catalog lists every package in it.
  async function doImportOffline(bytes, { install = [] } = {}) {
    if (!Buffer.isBuffer(bytes) || !bytes.length) throw new Error('离线包为空');
    if (bytes.length > MAX_IMPORT_BYTES) throw new Error('离线包过大');
    let parsed;
    try {
      parsed = JSON.parse(gunzipSync(bytes, { maxOutputLength: MAX_IMPORT_BYTES * 2 }).toString('utf8'));
    } catch {
      throw new Error('离线包格式无效');
    }
    if (parsed?.kind === 'agy-max-module') {
      const id = parsed.id;
      if (!isValidModuleId(id)) throw new Error(`无效的插件标识: ${id}`);
      const bundle = verifyBundleBytes(id, bytes);
      await installVerified(id, bytes, bundle, 'offline');
      return { ok: true, installed: [id], available: [id], failed: [] };
    }
    if (parsed?.format !== 1 || parsed.kind !== 'agy-max-plugin-collection' || typeof parsed.catalog !== 'string' || !parsed.bundles || typeof parsed.bundles !== 'object') {
      throw new Error('离线包格式无效');
    }
    const catalogBytes = Buffer.from(parsed.catalog, 'utf8');
    const catalog = parseSignedCatalog(catalogBytes, JSON.stringify(parsed.signature), trustedKeys);
    const stored = [];
    const failed = [];
    for (const id of new Set((catalog.plugins || []).map(entry => entry?.id).filter(isValidModuleId))) {
      const entry = catalogEntry(catalog, id);
      if (!entry || typeof parsed.bundles[entry.asset] !== 'string') continue;
      try {
        const bundleBytes = Buffer.from(parsed.bundles[entry.asset], 'base64');
        verifyBundleBytes(id, bundleBytes, entry);
        writeAtomicBytes(join(offlineRoot, entry.asset), bundleBytes);
        stored.push(id);
      } catch (error) {
        failed.push({ id, error: String(error?.message || error) });
      }
    }
    writeAtomicBytes(join(offlineRoot, 'catalog.json'), catalogBytes);
    writeAtomicBytes(join(offlineRoot, 'catalog.json.sig'), Buffer.from(JSON.stringify(parsed.signature)));
    const manifest = ensureInitialized();
    const wanted = new Set([...install.filter(isValidModuleId), ...knownIds(manifest).filter(id => resolveModuleState(id, manifest).needsRepair)]);
    const installed = [];
    for (const id of wanted) {
      if (!stored.includes(id)) continue;
      try {
        await doInstall(id);
        installed.push(id);
      } catch (error) {
        failed.push({ id, error: String(error?.message || error) });
      }
    }
    return { ok: true, available: stored, installed, failed };
  }

  // Selected plugins that are missing or were built for an older core (e.g. right after a core upgrade).
  async function doRepair() {
    const manifest = ensureInitialized();
    const results = [];
    for (const id of knownIds(manifest)) {
      const st = resolveModuleState(id, manifest);
      if (!st.needsRepair || manifest.explicitlyUninstalled.includes(id)) continue;
      try {
        const res = await doInstall(id);
        results.push({ id, ok: true, version: res.version, delivery: res.delivery });
      } catch (error) {
        results.push({ id, ok: false, error: String(error?.message || error) });
      }
    }
    return results;
  }

  async function doInstallMany(ids) {
    const results = [];
    for (const id of ids) {
      try {
        const res = await doInstall(id);
        results.push({ id, ok: true, version: res.version, delivery: res.delivery });
      } catch (error) {
        results.push({ id, ok: false, error: String(error?.message || error) });
      }
    }
    return results;
  }

  // ---------- uninstall ----------

  // Data files another installed plugin also declares stay in place on purge.
  function sharedDataFiles(exceptId, manifest) {
    const shared = new Set();
    for (const other of knownIds(manifest)) {
      if (other === exceptId) continue;
      const st = resolveModuleState(other, manifest);
      if (!st.dir) continue;
      const mj = readJsonSafe(join(st.dir, 'module.json'), {}) || {};
      for (const name of [...(mj.dataFiles || []), ...(mj.sharedDataFiles || [])]) shared.add(name);
    }
    return shared;
  }

  async function doUninstall(id, { purgeData = false } = {}) {
    if (!isValidModuleId(id)) throw new Error(`无效的插件标识: ${id}`);
    const manifest = ensureInitialized();
    const current = resolveModuleState(id, manifest);
    if (current.source === 'dev-local') {
      throw new Error(`该模块当前以本地开发目录挂载 (${current.dir})，请先退出开发模式再卸载`);
    }
    const moduleJson = current.dir ? readJsonSafe(join(current.dir, 'module.json'), {}) || {} : {};
    const meta = moduleMeta(id, moduleJson);
    const modDataDir = assertSafeChild(moduleDataRoot, join(moduleDataRoot, id));

    if (!purgeData && settingsStore?.get && meta.settingsKeys.length) {
      const curSettings = settingsStore.get();
      const snapshot = {};
      for (const key of meta.settingsKeys) {
        if (key in curSettings) snapshot[key] = curSettings[key];
      }
      writeAtomicJson(join(modDataDir, 'settings.snapshot.json'), snapshot);
    }

    // Deselect first so no window loads it again, then stop it in the host, and only then delete its files.
    updateManifest(m => {
      m.installed = m.installed.filter(x => x !== id);
      m.pendingLegacy = (m.pendingLegacy || []).filter(x => x !== id);
      m.explicitlyUninstalled = [...new Set([...m.explicitlyUninstalled, id])];
    });
    // The plugin's own uninstallModule() undoes what it set up outside Max and, on purge, deletes its secrets.
    // It reports secrets it could not delete and the index files to keep so those secrets are not orphaned.
    let cleanupFailures = [];
    let credentialFailures = [];
    let keepFiles = [];
    if (typeof stopModule === 'function') {
      try {
        const res = await stopModule(id, { uninstall: true, purgeData: Boolean(purgeData) });
        cleanupFailures = Array.isArray(res?.failures) ? res.failures : [];
        credentialFailures = Array.isArray(res?.credentialFailures) ? res.credentialFailures : [];
        keepFiles = Array.isArray(res?.keepDataFiles) ? res.keepDataFiles.filter(name => typeof name === 'string') : [];
      } catch (error) {
        cleanupFailures = [{ error: String(error?.message || error) }];
      }
    }
    // A launch contribution only has meaning while its plugin is installed.
    try { removeLaunchContribution({ dataDir: resolvedDataDir, id }); } catch {}
    // A plain uninstall keeps the plugin's data and secrets. Its signed package stays beside them so a later
    // full Max uninstall can still run the plugin's own purge step; a purge needs it no longer.
    const retained = retainedBundlePath(id);
    if (purgeData) rmSync(retained, { force: true });
    else {
      const kept = bundleBytes(id);
      if (kept) try { writeAtomicBytes(retained, kept); } catch {}
    }
    const next = updateManifest(m => { removeOrRecord(id, m); });
    const shared = purgeData ? sharedDataFiles(id, manifest) : new Set();

    if (purgeData) {
      rmSync(modDataDir, { recursive: true, force: true });
      if (meta.settingsKeys.length) settingsStore?.remove?.(meta.settingsKeys);
      for (const name of meta.dataFiles) {
        if (typeof name !== 'string' || keepFiles.includes(name) || shared.has(name)) continue;
        try { rmSync(assertSafeChild(resolvedDataDir, join(resolvedDataDir, name)), { recursive: true, force: true }); }
        catch (error) { cleanupFailures.push({ error: `${name}: ${error?.message || error}` }); }
      }
    }

    if (typeof onModulesChanged === 'function') await onModulesChanged({ action: 'uninstall', id, purgeData: Boolean(purgeData), activeIds: activeIds() });
    return {
      ok: true,
      id,
      purged: Boolean(purgeData),
      ...(credentialFailures.length ? { credentialFailures } : {}),
      ...(cleanupFailures.length ? { cleanupFailures } : {}),
      ...(next.pendingRemoval?.some(name => name === id) ? { removalPending: true } : {})
    };
  }

  // ---------- developer mounts ----------

  function mountDev(id, dir) {
    if (!isValidModuleId(id)) throw new Error(`无效的插件标识: ${id}`);
    if (typeof dir !== 'string' || !isAbsolute(dir)) throw new Error('开发目录必须是绝对路径');
    if (readJsonSafe(join(dir, 'module.json'), null)?.id !== id) throw new Error(`开发目录里的 module.json 不是 ${id}`);
    updateManifest(m => { m.devMounts = { ...(m.devMounts || {}), [id]: resolve(dir) }; });
    return listModules();
  }

  // Leaving developer mode never touches the developer's directory; the earlier store copy (if any) takes over again.
  function unmountDev(id) {
    updateManifest(m => {
      const mounts = { ...(m.devMounts || {}) };
      delete mounts[id];
      m.devMounts = mounts;
    });
    return listModules();
  }

  function retainedBundlePath(id) {
    return assertSafeChild(modulesRoot, join(modulesRoot, '.retained', `${id}.bundle.gz`));
  }

  // Every mutation runs one at a time so two windows cannot interleave installs and overwrite each other's manifest.
  let queue = Promise.resolve();
  const serial = fn => {
    const batched = () => withSharedCatalog(fn);
    const run = queue.then(batched, batched);
    queue = run.catch(() => {});
    return run;
  };

  function catalogInfo() {
    const online = readVerifiedCatalog(catalogCachePath);
    const offline = readVerifiedCatalog(join(offlineRoot, 'catalog.json'));
    const active = online || offline;
    if (!active) return { source: 'none', publishedAt: '', tag: '', count: 0 };
    const merged = cachedCatalog();
    const ids = new Set();
    for (const entry of merged?.plugins || []) {
      if (isValidModuleId(entry?.id) && catalogEntry(merged, entry.id)) ids.add(entry.id);
    }
    return {
      source: online ? (offline ? 'online+offline' : 'online') : 'offline',
      publishedAt: String(active.publishedAt || ''),
      tag: String(active.tag || ''),
      count: ids.size
    };
  }

  async function refreshCatalog() {
    await fetchCatalog();
    return { ok: true, modules: listModules(), catalog: catalogInfo() };
  }

  async function checkUpdates() {
    await fetchCatalog();
    return listModules().filter(m => m.updateAvailable).map(m => ({ id: m.id, installedVersion: m.installedVersion, latestVersion: m.latestVersion }));
  }

  function bundleBytes(id) {
    const pointer = currentPointer(id);
    if (!pointer) return null;
    try { return readFileSync(join(idRoot(id), `${pointer.dir}.bundle.gz`)); } catch { return null; }
  }

  return {
    ensureInitialized,
    syncIntegrations: () => syncIntegrationsIfNeeded(ensureInitialized()),
    listModules,
    activeIds,
    isActive,
    moduleDir,
    moduleManifest,
    resolveModuleState,
    confirmLoaded,
    rollback,
    bundleBytes,
    catalogInfo,
    refreshCatalog: () => serial(refreshCatalog),
    checkUpdates,
    mountDev: (id, dir) => serial(() => mountDev(id, dir)),
    unmountDev: id => serial(() => unmountDev(id)),
    installModule: id => serial(async () => ({ ...await doInstall(id), modules: listModules() })),
    updateModule: id => serial(async () => ({ ...await doInstall(id), modules: listModules() })),
    installMany: ids => serial(async () => ({ ok: true, results: await doInstallMany(ids), modules: listModules() })),
    installRecommended: () => serial(async () => ({ ok: true, results: await doInstallMany(listModules().filter(m => m.recommended && !m.active).map(m => m.id)), modules: listModules() })),
    // Same set the plugin center counts as updatable: a plugin built for an older core needs a rebuild even before any catalog is cached.
    updateAll: () => serial(async () => ({ ok: true, results: await doInstallMany(listModules().filter(m => m.updateAvailable || m.needsRepair).map(m => m.id)), modules: listModules() })),
    repairSelected: () => serial(doRepair),
    importOffline: (bytes, opts) => serial(async () => ({ ...await doImportOffline(bytes, opts), modules: listModules() })),
    uninstallModule: (id, opts) => serial(async () => ({ ...await doUninstall(id, opts), modules: listModules() }))
  };
}
