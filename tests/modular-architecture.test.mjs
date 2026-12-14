import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { nativeSource } from '../lib/native-host.mjs';
import { createSettingsStore, DEFAULT_SETTINGS, registerPluginSettings } from '../lib/settings.mjs';
import { createModuleRegistry } from '../packages/core/module-registry.mjs';
import { fakeGithub, makeSigner, offlineCollection, pluginBundle, release } from './helpers/plugin-fixtures.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PKG_VERSION = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).version;
const PLUGINS_URL = 'https://github.com/test/agy-max-plugins';
const signer = makeSigner();
const stranger = makeSigner();

function makeSandbox() {
  const root = mkdtempSync(join(tmpdir(), 'agy-mod-arch-'));
  const home = join(root, 'home');
  const dataDir = join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-max');
  mkdirSync(join(home, '.gemini', 'config', 'plugins'), { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  return { root, home, dataDir, clean: () => rmSync(root, { recursive: true, force: true }) };
}

function makeRegistry(s, extra = {}) {
  return createModuleRegistry({
    home: s.home,
    pluginRoot: REPO_ROOT,
    dataDir: s.dataDir,
    settingsStore: createSettingsStore(s.dataDir),
    defaultSettings: DEFAULT_SETTINGS,
    version: '1.5.1',
    pluginsUrl: PLUGINS_URL,
    trustedKeys: signer.keys,
    fetcher: null,
    ...extra
  });
}

const optics = (version = '2.0.0', extra = {}) => pluginBundle(signer, 'optics', version, {
  'service.mjs': `export const version = ${JSON.stringify(version)};`,
  'prism-optics.js': `globalThis.__agyOpticsVersion = ${JSON.stringify(version)};`
}, { manifest: { clientScripts: ['prism-optics.js'], clientStage: 'panels', dataFiles: ['optics-wallpaper.json'], ...extra } });

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));

test('a core without plugins stays empty offline across restarts and injects no plugin code', () => {
  const s = makeSandbox();
  try {
    for (let launch = 0; launch < 2; launch++) {
      const registry = makeRegistry(s);
      assert.deepEqual(registry.ensureInitialized().installed, []);
      assert.deepEqual(registry.activeIds(), []);
      // Offline and with nothing installed the core knows no plugin: it keeps no list of its own.
      assert.deepEqual(registry.listModules(), []);
    }
    const src = nativeSource('https://127.0.0.1:5000', [], { activeModules: [], initialSettings: DEFAULT_SETTINGS });
    assert.doesNotThrow(() => new vm.Script(src));
    assert.equal(/module "[a-z0-9-]+" client script/.test(src), false);
    assert.ok(src.includes('globalThis.__agyInstalledModules=[]'));
  } finally {
    s.clean();
  }
});

test('online install verifies the signed release, runs from a versioned directory, and an update switches directories', async () => {
  const s = makeSandbox();
  try {
    const gh = { release: release(signer, [{ id: 'optics', version: '2.0.0', bytes: optics('2.0.0') }]) };
    const { fetcher, calls } = fakeGithub(gh);
    const registry = makeRegistry(s, { fetcher });
    const res = await registry.installModule('optics');
    assert.equal(res.delivery, 'online');
    assert.ok(calls.some(url => url === `${PLUGINS_URL}/releases/download/plugins-test/agy-plugin-optics-v2.0.0.bundle.gz`));
    const first = registry.moduleDir('optics');
    assert.match(first, /modules[\\/]optics[\\/]2\.0\.0-[0-9a-f]{12}$/);
    assert.equal(readFileSync(join(first, 'prism-optics.js'), 'utf8'), 'globalThis.__agyOpticsVersion = "2.0.0";');
    assert.ok(registry.bundleBytes('optics')?.length > 0);
    assert.deepEqual(registry.activeIds(), ['optics']);

    gh.release = release(signer, [{ id: 'optics', version: '2.1.0', bytes: optics('2.1.0') }], { publishedAt: '2026-12-13T00:00:00.000Z' });
    assert.deepEqual((await registry.checkUpdates()).map(u => [u.id, u.installedVersion, u.latestVersion]), [['optics', '2.0.0', '2.1.0']]);
    await registry.updateModule('optics');
    const second = registry.moduleDir('optics');
    assert.notEqual(second, first);
    // The old copy stays until the new one is confirmed loaded, so a failed start can roll back.
    assert.equal(existsSync(first), true);
    assert.equal(registry.rollback('optics'), true);
    assert.equal(registry.moduleDir('optics'), first);
    await registry.updateModule('optics');
    registry.confirmLoaded('optics');
    assert.equal(existsSync(first), false);
    assert.deepEqual(readdirSync(dirname(second)).sort(), ['current.json', `${second.split(/[\\/]/).pop()}`, `${second.split(/[\\/]/).pop()}.bundle.gz`].sort());
    assert.equal(registry.listModules().find(m => m.id === 'optics').updateAvailable, false);
  } finally {
    s.clean();
  }
});

test('untrusted or incompatible packages are rejected before anything is written', async () => {
  const s = makeSandbox();
  try {
    const asset = 'agy-plugin-optics-v2.0.0.bundle.gz';
    const good = optics('2.0.0');
    const gh = { release: release(signer, [{ id: 'optics', version: '2.0.0', bytes: good }]) };
    const { fetcher } = fakeGithub(gh);
    const registry = makeRegistry(s, { fetcher });
    const attempt = async () => assert.rejects(registry.installModule('optics'));

    gh.tamper = { [asset]: optics('2.0.0', { clientScripts: [] }) };
    await attempt();
    delete gh.tamper;
    gh.release = release(stranger, [{ id: 'optics', version: '2.0.0', bytes: good }]);
    await attempt();
    const strangerBundle = pluginBundle(stranger, 'optics', '2.0.0', {});
    gh.release = release(signer, [{ id: 'optics', version: '2.0.0', bytes: strangerBundle }]);
    await attempt();
    gh.release = release(signer, [{ id: 'optics', version: '2.0.0', bytes: pluginBundle(null, 'optics', '2.0.0', {}) }]);
    await attempt();
    // Built for the previous plugin API: not offered, and refused when imported by hand.
    const oldApi = pluginBundle(signer, 'optics', '2.0.0', {}, { coreApi: 1 });
    gh.release = release(signer, [{ id: 'optics', version: '2.0.0', bytes: oldApi }], { coreApi: 1 });
    await assert.rejects(registry.installModule('optics'), /没有适配当前核心/);
    await assert.rejects(registry.importOffline(oldApi), /旧版接口/);
    await assert.rejects(registry.importOffline(strangerBundle), /签名无效/);
    await assert.rejects(registry.importOffline(Buffer.from('not a package')), /格式无效/);
    assert.equal(existsSync(join(s.dataDir, 'modules', 'optics')), false);
    assert.deepEqual(registry.ensureInitialized().installed, []);
  } finally {
    s.clean();
  }
});

test('a catalog can carry builds for several core APIs; this core installs the newest one it supports', async () => {
  const s = makeSandbox();
  try {
    const build = (version, coreApi) => ({ id: 'telemetry', version, coreApi, bytes: pluginBundle(signer, 'telemetry', version, {}, { coreApi }) });
    const gh = { release: release(signer, [build('2.2.0', 3), build('3.0.0', 4), build('9.0.0', 5)]) };
    const { fetcher } = fakeGithub(gh);
    const registry = makeRegistry(s, { fetcher });
    assert.equal((await registry.installModule('telemetry')).version, '3.0.0');
    gh.release = release(signer, [build('9.0.0', 5)], { publishedAt: '2026-12-14T00:00:00.000Z' });
    await assert.rejects(registry.updateModule('telemetry'), /没有适配当前核心/);
    await assert.rejects(registry.importOffline(build('9.1.0', 5).bytes), /请先更新 Antigravity Max/);
    assert.equal(registry.listModules().find(m => m.id === 'telemetry').installedVersion, '3.0.0');
  } finally {
    s.clean();
  }
});

test('uninstall stops the plugin before deleting it, keeps settings for reinstall, and purge spares data another plugin shares', async () => {
  const s = makeSandbox();
  // What the host registers from the optics fixture's settings.mjs while it is loaded.
  const opticsSettings = { defaults: { themePalette: 'native', wallpaperBlur: 0 }, validate: (k, v) => (k === 'wallpaperBlur' ? Number.isInteger(v) : typeof v === 'string') };
  let releaseSettings = registerPluginSettings(opticsSettings);
  try {
    const opticsWithSettings = pluginBundle(signer, 'optics', '2.0.0', { 'service.mjs': '' }, { manifest: { dataFiles: ['optics-wallpaper.json'], settingsKeys: ['themePalette', 'wallpaperBlur'] } });
    const telemetry = pluginBundle(signer, 'telemetry', '2.2.0', {}, { manifest: { dataFiles: ['account-timeline.json', 'quota-samples.json'] } });
    const liveBurn = pluginBundle(signer, 'live-burn', '2.0.0', {}, { manifest: { sharedDataFiles: ['account-timeline.json'] } });
    const { fetcher } = fakeGithub({ release: release(signer, [
      { id: 'optics', version: '2.0.0', bytes: opticsWithSettings },
      { id: 'telemetry', version: '2.2.0', bytes: telemetry },
      { id: 'live-burn', version: '2.0.0', bytes: liveBurn }
    ]) });
    const stops = [];
    let registry;
    registry = makeRegistry(s, {
      fetcher,
      stopModule: async (id, opts) => {
        stops.push({ id, ...opts, dirPresent: existsSync(join(s.dataDir, 'modules', id)), stillSelected: registry.ensureInitialized().installed.includes(id) });
        if (id === 'optics') releaseSettings();
        return { ok: true, failures: [] };
      }
    });
    const settings = createSettingsStore(s.dataDir);
    await registry.installMany(['optics', 'telemetry', 'live-burn']);
    settings.set({ themePalette: 'aurora', wallpaperBlur: 12 });
    writeFileSync(join(s.dataDir, 'optics-wallpaper.json'), '{}');

    await registry.uninstallModule('optics');
    assert.deepEqual(stops, [{ id: 'optics', uninstall: true, purgeData: false, dirPresent: true, stillSelected: false }]);
    assert.equal(existsSync(join(s.dataDir, 'modules', 'optics')), false);
    assert.equal(existsSync(join(s.dataDir, 'optics-wallpaper.json')), true);
    assert.equal(readJson(join(s.dataDir, 'settings.json')).themePalette, 'aurora', 'an uninstalled plugin keeps its values on disk');
    await registry.installModule('optics');
    releaseSettings = registerPluginSettings(opticsSettings);
    assert.equal(settings.get().themePalette, 'aurora');
    assert.equal(settings.get().wallpaperBlur, 12);
    assert.deepEqual(registry.ensureInitialized().explicitlyUninstalled, []);

    await registry.uninstallModule('optics', { purgeData: true });
    assert.equal(existsSync(join(s.dataDir, 'optics-wallpaper.json')), false);
    assert.equal(Object.hasOwn(readJson(join(s.dataDir, 'settings.json')), 'themePalette'), false, 'purge removes its settings');

    writeFileSync(join(s.dataDir, 'account-timeline.json'), '[]');
    writeFileSync(join(s.dataDir, 'quota-samples.json'), '[]');
    await registry.uninstallModule('telemetry', { purgeData: true });
    assert.equal(existsSync(join(s.dataDir, 'quota-samples.json')), false);
    assert.equal(existsSync(join(s.dataDir, 'account-timeline.json')), true, 'live-burn still reads it');
    assert.deepEqual(registry.activeIds(), ['live-burn']);
  } finally {
    releaseSettings();
    s.clean();
  }
});

test('purge keeps the index files a plugin names when it could not delete its secrets', async () => {
  const s = makeSandbox();
  try {
    const ssh = pluginBundle(signer, 'ssh-remote', '2.0.0', {}, { manifest: { dataFiles: ['ssh-projects', 'ssh-servers.json'] } });
    const { fetcher } = fakeGithub({ release: release(signer, [{ id: 'ssh-remote', version: '2.0.0', bytes: ssh }]) });
    // The plugin's own uninstallModule() reports what the keychain refused (see the ssh-remote plugin's tests).
    const stopModule = async (id, { purgeData }) => ({ ok: true, failures: [], ...(purgeData ? { credentialFailures: [{ id: 'h1', error: 'keychain locked' }], keepDataFiles: ['ssh-projects'] } : {}) });
    const registry = makeRegistry(s, { fetcher, stopModule });
    await registry.installModule('ssh-remote');
    mkdirSync(join(s.dataDir, 'ssh-projects'), { recursive: true });
    writeFileSync(join(s.dataDir, 'ssh-projects', 'hosts.json'), JSON.stringify({ hosts: { h1: { host: 'example' } } }));
    writeFileSync(join(s.dataDir, 'ssh-servers.json'), '{}');
    const res = await registry.uninstallModule('ssh-remote', { purgeData: true });
    assert.deepEqual(res.credentialFailures, [{ id: 'h1', error: 'keychain locked' }]);
    assert.equal(existsSync(join(s.dataDir, 'ssh-projects', 'hosts.json')), true);
    assert.equal(existsSync(join(s.dataDir, 'ssh-servers.json')), false);
  } finally {
    s.clean();
  }
});

test('after a core upgrade, plugins from the previous core are fetched again and the managed agy-fast carries over', async () => {
  const s = makeSandbox();
  try {
    // What v1.5.1 left behind: a flat copy without the new plugin API, and agy-fast managed through workspace navigation.
    for (const id of ['telemetry', 'workspace-nav', 'accounts']) {
      mkdirSync(join(s.dataDir, 'modules', id), { recursive: true });
      writeFileSync(join(s.dataDir, 'modules', id, 'module.json'), JSON.stringify({ id, version: '1.5.1', coreRange: '>=1.4.10' }));
    }
    // A runnable copy nobody selected yet (e.g. an install interrupted before the manifest was written) is kept.
    mkdirSync(join(s.dataDir, 'modules', 'spare'), { recursive: true });
    writeFileSync(join(s.dataDir, 'modules', 'spare', 'module.json'), JSON.stringify({ id: 'spare', version: '3.0.0', coreApi: 4 }));
    writeFileSync(join(s.dataDir, 'modules-manifest.json'), JSON.stringify({ format: 1, installed: ['telemetry', 'workspace-nav'], explicitlyUninstalled: ['optics'] }));
    writeFileSync(join(s.dataDir, 'agy-fast-managed.json'), JSON.stringify({ managedBy: 'agy-max', version: '0.3.5' }));
    const build = id => ({ id, version: '3.0.0', bytes: pluginBundle(signer, id, '3.0.0', {}) });
    const gh = { offline: true, release: release(signer, ['telemetry', 'workspace-nav', 'agy-fast', 'optics'].map(build)) };
    const { fetcher, calls } = fakeGithub(gh);
    const registry = makeRegistry(s, { fetcher });

    const before = Object.fromEntries(registry.listModules().map(m => [m.id, m]));
    assert.equal(before.telemetry.active, false);
    assert.equal(before.telemetry.needsRepair, true);
    assert.match(before.telemetry.error, /旧版接口/);
    assert.equal(before['agy-fast'].needsRepair, true);
    assert.equal(before.optics, undefined, 'offline with no catalog yet, an uninstalled plugin is simply unknown');
    assert.equal(before.accounts, undefined, 'a leftover copy of a retired plugin nobody selected is not listed');
    assert.equal(existsSync(join(s.dataDir, 'modules', 'accounts')), false, 'and is removed, since this core cannot run it');
    assert.equal(before.spare, undefined);
    assert.equal(existsSync(join(s.dataDir, 'modules', 'spare', 'module.json')), true);
    assert.equal(existsSync(join(s.dataDir, 'modules', 'telemetry', 'module.json')), true, 'a selected old copy waits for repair');

    // Offline: nothing changes and the old selection is kept for later.
    assert.ok((await registry.repairSelected()).every(r => !r.ok));
    assert.equal(calls.length, 2, 'three plugins share one catalog fetch (catalog + signature), so an unreachable source times out once');
    // "Update all" covers what the plugin center counts as updatable, even before any catalog is cached.
    const all = await registry.updateAll();
    assert.deepEqual(all.results.map(r => [r.id, r.ok]).sort(), [['agy-fast', false], ['telemetry', false], ['workspace-nav', false]]);
    assert.deepEqual(registry.ensureInitialized().installed, ['telemetry', 'workspace-nav']);

    gh.offline = false;
    const results = await registry.repairSelected();
    assert.deepEqual(results.map(r => [r.id, r.ok]), [['telemetry', true], ['workspace-nav', true], ['agy-fast', true]]);
    assert.deepEqual(registry.activeIds().sort(), ['agy-fast', 'telemetry', 'workspace-nav'], 'order comes from each module.json; these fixtures declare none');
    assert.equal(existsSync(join(s.dataDir, 'modules', 'telemetry', 'module.json')), false, 'the flat copy was set aside');
    assert.deepEqual(readdirSync(join(s.dataDir, 'modules')).filter(name => name.startsWith('.trash-')), []);
  } finally {
    s.clean();
  }
});

test('v1.4.x selections inferred from settings wait for a package and honor an explicit uninstall', async () => {
  const s = makeSandbox();
  try {
    writeFileSync(join(s.dataDir, 'settings.json'), JSON.stringify({ themePalette: 'aurora', proxyEnabled: true }));
    const registry = makeRegistry(s);
    assert.deepEqual(registry.ensureInitialized().pendingLegacy, ['optics', 'proxy']);
    await registry.uninstallModule('proxy');
    assert.deepEqual(registry.ensureInitialized().pendingLegacy, ['optics']);
    assert.equal(readJson(join(s.dataDir, 'settings.json')).themePalette, 'aurora');
  } finally {
    s.clean();
  }
});

test('an offline collection is verified, kept, and installs plugins without network', async () => {
  const s = makeSandbox();
  try {
    const rel = release(signer, ['optics', 'i18n'].map(id => ({ id, version: '2.0.0', bytes: id === 'optics' ? optics() : pluginBundle(signer, id, '2.0.0', {}) })));
    const registry = makeRegistry(s);
    const res = await registry.importOffline(offlineCollection(rel), { install: ['optics'] });
    assert.deepEqual(res.available.sort(), ['i18n', 'optics']);
    assert.deepEqual(res.installed, ['optics']);
    assert.deepEqual(registry.activeIds(), ['optics']);
    const later = await registry.installModule('i18n');
    assert.equal(later.delivery, 'offline');

    const forged = { ...rel, signature: stranger.sign(rel.catalogBytes) };
    await assert.rejects(makeRegistry(makeSandbox()).importOffline(offlineCollection(forged)), /签名无效/);
    const swapped = { ...rel, assets: { ...rel.assets, 'agy-plugin-optics-v2.0.0.bundle.gz': optics('2.0.0', { clientScripts: [] }) } };
    const s2 = makeSandbox();
    try {
      const partial = await makeRegistry(s2).importOffline(offlineCollection(swapped), { install: ['optics', 'i18n'] });
      assert.deepEqual(partial.installed, ['i18n']);
      assert.equal(partial.failed[0].id, 'optics');
    } finally {
      s2.clean();
    }

    const single = await makeRegistry(s).importOffline(pluginBundle(signer, 'proxy', '2.0.0', {}));
    assert.deepEqual(single.installed, ['proxy']);
  } finally {
    s.clean();
  }
});

test('developer directories load only when mounted explicitly and are never deleted', async () => {
  const s = makeSandbox();
  try {
    const conventional = join(s.home, '.gemini', 'config', 'plugins', 'agy-optics');
    mkdirSync(conventional, { recursive: true });
    writeFileSync(join(conventional, 'module.json'), JSON.stringify({ id: 'optics', version: '9.9.9', coreApi: 4 }));
    const registry = makeRegistry(s);
    assert.equal(registry.isActive('optics'), false, 'no implicit dev mount');
    await assert.rejects(registry.mountDev('optics', 'relative/dir'), /绝对路径/);
    await assert.rejects(registry.mountDev('i18n', conventional), /不是 i18n/);
    await registry.mountDev('optics', conventional);
    const mod = registry.listModules().find(m => m.id === 'optics');
    assert.equal(mod.source, 'dev-local');
    assert.equal(mod.active, true);
    await assert.rejects(registry.uninstallModule('optics'), /开发目录/);
    await registry.unmountDev('optics');
    assert.equal(registry.isActive('optics'), false);
    assert.equal(existsSync(join(conventional, 'module.json')), true);
  } finally {
    s.clean();
  }
});

test('an unreadable manifest is not treated as a first install, and leftover directories are removed on the next start', async () => {
  const s = makeSandbox();
  try {
    const { fetcher } = fakeGithub({ release: release(signer, [{ id: 'optics', version: '2.0.0', bytes: optics() }]) });
    await makeRegistry(s, { fetcher }).installModule('optics');
    const manifestPath = join(s.dataDir, 'modules-manifest.json');
    const saved = readFileSync(manifestPath, 'utf8');
    writeFileSync(manifestPath, '{broken');
    const blind = makeRegistry(s);
    assert.deepEqual(blind.ensureInitialized().installed, ['optics']);
    assert.equal(readFileSync(manifestPath, 'utf8'), '{broken');

    writeFileSync(manifestPath, saved);
    mkdirSync(join(s.dataDir, 'modules', '.trash-optics-1234'), { recursive: true });
    const manifest = JSON.parse(saved);
    writeFileSync(manifestPath, JSON.stringify({ ...manifest, pendingRemoval: ['.trash-optics-1234', '../escape'] }));
    const registry = makeRegistry(s);
    assert.deepEqual(registry.ensureInitialized().pendingRemoval, []);
    assert.equal(existsSync(join(s.dataDir, 'modules', '.trash-optics-1234')), false);
  } finally {
    s.clean();
  }
});

test('downloads stop at the 16 MiB cap from Content-Length and while streaming', async () => {
  const s = makeSandbox();
  try {
    const rel = release(signer, [{ id: 'optics', version: '2.0.0', bytes: optics() }]);
    const { fetcher: base } = fakeGithub({ release: rel });
    const big = async url => url.endsWith('.bundle.gz')
      ? new Response(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(1024 * 1024)); } }))
      : base(url);
    await assert.rejects(makeRegistry(s, { fetcher: big }).installModule('optics'), /过大/);
    const declared = async url => url.endsWith('.bundle.gz') ? new Response('x', { headers: { 'content-length': String(17 * 1024 * 1024) } }) : base(url);
    await assert.rejects(makeRegistry(s, { fetcher: declared }).installModule('optics'), /过大/);
  } finally {
    s.clean();
  }
});

test('window scripts follow each plugin\'s declared slot, and one broken plugin script is isolated', () => {
  const s = makeSandbox();
  try {
    const plugin = (id, files, manifest) => {
      const dir = join(s.root, 'plugins', id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'module.json'), JSON.stringify({ id, version: '2.0.0', coreApi: 2, ...manifest }));
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, name)), { recursive: true });
        writeFileSync(join(dir, name), text);
      }
      return dir;
    };
    const dirs = {
      'chat-flow': plugin('chat-flow', { 'a.js': '/*chat-early*/', 'b.js': '/*chat-panels*/' }, { clientScripts: ['a.js', 'b.js'], clientStage: 'panels', clientStages: { 'a.js': 'early' }, clientOrder: 10 }),
      optics: plugin('optics', { 'o.js': '(() => { const broken = ;' }, { clientScripts: ['o.js'], clientStage: 'panels', clientOrder: 5 }),
      telemetry: plugin('telemetry', { 'lib/cache.mjs': 'export function cacheHelper(){}', 't.js': '/*telemetry-early*/' }, { clientScripts: ['t.js'], clientStage: 'early', clientOrder: 30, clientHelpers: ['lib/cache.mjs'], coreClientHelpers: ['dashboard.mjs', 'native-host.mjs'] }),
      'workspace-nav': plugin('workspace-nav', { 'w.js': "throw new Error('boom-nav');" }, { clientScripts: ['w.js', 'missing.js'] })
    };
    const src = ids => nativeSource('https://127.0.0.1:5000', [], { activeModules: ids, resolveModuleDir: id => dirs[id] || '', initialSettings: DEFAULT_SETTINGS });
    const all = src(Object.keys(dirs));
    assert.doesNotThrow(() => new vm.Script(all));
    const at = marker => all.indexOf(marker);
    const nativeClientEnd = at('/*chat-early*/');
    assert.ok(nativeClientEnd > 0 && at('/*chat-early*/') < at('/*telemetry-early*/'));
    const panelsAt = at('globalThis.__agyPanels =');
    assert.ok(at('/*telemetry-early*/') < panelsAt, 'early scripts run before the panels');
    assert.ok(at('client script o.js failed') < at('/*chat-panels*/'), 'optics orders before chat-flow in the panels slot');
    assert.ok(at('/*chat-panels*/') < panelsAt);
    assert.ok(at("throw new Error('boom-nav')") > panelsAt, 'late slot by default');
    assert.equal(all.includes('const broken = ;'), false);
    assert.ok(all.includes('console.error("[agy-max] module \\"optics\\" client script o.js failed"'));
    assert.ok(all.includes('client script missing.js failed'));
    assert.ok(all.includes('function cacheHelper(){}'));
    assert.ok(all.includes('function modelIdentity('), 'public core helper inlined');
    assert.equal(all.includes('export function startNativeIntegration'), false, 'private core files are never inlined');
    const hash = text => text.match(/__agyNativeBuildHash="([0-9a-f]+)"/)[1];
    assert.notEqual(hash(src(['chat-flow'])), hash(src(['chat-flow', 'optics'])));
    assert.equal(src(['chat-flow']).includes('/*telemetry-early*/'), false);
  } finally {
    s.clean();
  }
});

test('ModulesCenter UI renders active/inactive cards, dev-local badges, and hides uninstalled settings sections', () => {
  const panelsSrc = readFileSync(join(REPO_ROOT, 'lib', 'native-panels.js'), 'utf8');
  const prismPanelsSrc = readFileSync(join(REPO_ROOT, 'lib', 'prism-panels.js'), 'utf8');
  let stateSlots = [];
  let hookIdx = 0;
  const R = {
    Fragment: Symbol.for('react.fragment'),
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat() };
    },
    useState(init) {
      const i = hookIdx++;
      if (!(i in stateSlots)) stateSlots[i] = typeof init === 'function' ? init() : init;
      return [stateSlots[i], next => { stateSlots[i] = typeof next === 'function' ? next(stateSlots[i]) : next; }];
    },
    useEffect() {},
    useRef: v => ({ current: v }),
    useMemo: fn => fn(),
    useCallback: fn => fn,
    useSyncExternalStore: (_, get) => get()
  };
  const h = R.createElement;
  const activeSet = new Set(['telemetry', 'chat-flow', 'workspace-nav', 'i18n']);
  const mockCatalog = [
    { id: 'telemetry', active: true, source: 'store', installedVersion: PKG_VERSION, bytes: 51000, displayName: { 'zh-CN': '统计与额度' }, description: { 'zh-CN': '统计说明' } },
    { id: 'optics', active: false, source: 'none', bytes: 0, hasSavedData: true, displayName: { 'zh-CN': '主题' }, description: { 'zh-CN': '主题说明' } },
    { id: 'ssh-remote', active: true, source: 'dev-local', localPath: '/dev/agy-ssh-remote', bytes: 32000, displayName: { 'zh-CN': 'SSH 远端工程' }, description: { 'zh-CN': 'SSH 说明' } }
  ];

  const ctx = vm.createContext({
    React: R,
    document: { head: { append() {} }, createElement: () => ({ dataset: {}, remove() {} }) },
    location: { pathname: '/' },
    Intl,
    __agyDashboard: { dateRange: () => ({ start: 0, end: 1 }), summarizeRequests: () => ({ requests: [], models: [], points: [] }), distributionModels: () => [], subscriptionIdentity: () => ({ family: 'pro', style: 'pro', label: 'Pro' }) },
    Uy: p => h('button', p, p.children),
    UP: p => h('div', { 'data-testid': p['data-testid'] }, p.label, p.rightElement),
    TP: p => h('div', null, p.children),
    VP: p => h('section', null, p.title, p.children),
    XP: p => h('input', p),
    dq: p => h('span', p),
    kT: p => h('div', null, p.children),
    lT: p => h('div', null, p.children),
    mT: p => h('div', null, p.children),
    nT: p => h('div', null, p.children),
    Wz: p => h('div', { 'data-testid': 'modal' }, p.children)
  });
  vm.runInContext(prismPanelsSrc, ctx);
  vm.runInContext(panelsSrc, ctx);
  // Plugin drawers come only from what each plugin registers on the window bus; these fixtures stand in for them.
  ctx.__agyInstalledModules = ['telemetry', 'chat-flow', 'workspace-nav', 'i18n', 'optics'];
  vm.runInContext(readFileSync(join(REPO_ROOT, 'packages', 'core', 'client-bus.js'), 'utf8'), ctx);
  const row = key => (kit, c) => c.h(c.UP, { 'data-testid': `agy-setting-row-${key}`, label: key });
  ctx.__agyModuleBus.registerSettingsGroup('i18n', { id: 'settings', groups: [{ id: 'main', label: 'Language', render: row('language') }] });
  ctx.__agyModuleBus.registerSettingsGroup('workspace-nav', { id: 'settings', groups: [
    { id: 'sidebar', label: 'Sidebar', render: row('sidebarProjectPin') },
    { id: 'files', label: 'Files', render: (kit, c) => c.h('div', null, row('auxFileTree')(kit, c), row('gitStatusPill')(kit, c)) }
  ] });
  ctx.__agyModuleBus.registerSettingsGroup('optics', { id: 'settings', groups: [{ id: 'main', label: 'Themes', render: (kit, c) => c.h('div', { 'data-testid': 'agy-theme-aurora' }) }] });

  const panels = ctx.__agyPanels({
    t: s => s,
    version: '1.4.1',
    defaults: DEFAULT_SETTINGS,
    options: () => ({ ...DEFAULT_SETTINGS, enabled: true }),
    hasModuleCenter: true,
    hasModule: id => activeSet.has(id),
    modules: () => mockCatalog,
    loadModules: async () => mockCatalog,
    settingsError: () => '',
    state: () => null,
    dashboard: () => null,
    capabilities: () => ({}),
    subscribe: () => () => {},
    revision: () => 1
  });

  function renderTree(node) {
    if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') return String(node || '');
    if (Array.isArray(node)) return node.map(renderTree).join(' ');
    if (typeof node.type === 'function') return renderTree(node.type({ ...(node.props || {}), children: node.children }));
    return [node.props?.['data-testid'] || '', ...(node.children || []).map(renderTree)].join(' ');
  }

  hookIdx = 0; stateSlots = [];
  const modHtml = renderTree(h(panels.ModulesCenter));
  assert.ok(modHtml.includes(`telemetry v${PKG_VERSION}`));
  assert.ok(!modHtml.includes('optics v'));
  assert.ok(modHtml.includes('agy-module-card-optics'));
  assert.ok(modHtml.includes('agy-module-install-optics'));
  assert.ok(modHtml.includes('未加载 (已保留配置)'));
  assert.ok(modHtml.includes('agy-module-dev-ssh-remote'));

  // Default Settings renders full-width Module Bento Grid with zero mixed left-category sidebar and no open drawer
  hookIdx = 0; stateSlots = [];
  const settingsDefaultGrid = renderTree(h(panels.Settings));
  assert.equal(settingsDefaultGrid.includes('agy-settings-cat-optics'), false);
  assert.equal(settingsDefaultGrid.includes('agy-settings-cat-modules'), false);
  assert.equal(settingsDefaultGrid.includes('agy-modules-center'), true);
  assert.equal(settingsDefaultGrid.includes('agy-module-card-telemetry'), true);
  assert.equal(settingsDefaultGrid.includes('agy-module-card-__system__'), true);
  assert.equal(settingsDefaultGrid.includes('agy-module-drawer'), false);

  // Strict 1-to-1 per-module companion drawers (zero cross-module mixing)
  hookIdx = 0; stateSlots = [false, 'updates'];
  const settingsLegacyUpdates = renderTree(h(panels.Settings));
  assert.equal(settingsLegacyUpdates.includes('agy-module-drawer'), true);
  assert.equal(settingsLegacyUpdates.includes('agy-auto-update'), true);
  assert.equal(settingsLegacyUpdates.includes('agy-setting-row-coldStartReopen'), true);

  hookIdx = 0; stateSlots = [false, 'i18n'];
  const settingsI18n = renderTree(h(panels.Settings));
  assert.equal(settingsI18n.includes('agy-setting-row-language'), true);
  assert.equal(settingsI18n.includes('agy-setting-row-compact'), false);
  assert.equal(settingsI18n.includes('agy-setting-row-userBubbleTint'), false);

  hookIdx = 0; stateSlots = [false, 'sidebar'];
  const settingsSidebar = renderTree(h(panels.Settings));
  // An old drawer key the core no longer maps opens nothing; plugin rows come only through the bus.
  assert.equal(settingsSidebar.includes('agy-setting-row-sidebarProjectPin'), false);
  assert.equal(settingsSidebar.includes('agy-setting-row-btwSubtree'), false);
  assert.equal(settingsSidebar.includes('agy-setting-row-language'), false);

  hookIdx = 0; stateSlots = [false, 'workspace-nav:files'];
  const settingsWorkspaceFiles = renderTree(h(panels.Settings));
  assert.equal(settingsWorkspaceFiles.includes('agy-setting-row-auxFileTree'), true);
  assert.equal(settingsWorkspaceFiles.includes('agy-setting-row-gitStatusPill'), true);

  hookIdx = 0; stateSlots = [false, 'telemetry'];
  const settingsTelemetry = renderTree(h(panels.Settings));
  assert.equal(settingsTelemetry.includes('agy-setting-row-contextRing'), false);
  assert.equal(settingsTelemetry.includes('agy-module-drawer'), false);

  activeSet.add('optics');
  hookIdx = 0; stateSlots = [false, 'optics'];
  const settingsWithOptics = renderTree(h(panels.Settings));
  assert.equal(settingsWithOptics.includes('agy-setting-row-language'), false);
  assert.equal(settingsWithOptics.includes('agy-setting-row-compact'), false);
  assert.equal(settingsWithOptics.includes('agy-theme-aurora'), true, 'the drawer shows exactly what the plugin registered');
  assert.equal(settingsWithOptics.includes('agy-module-drawer-tabs'), false, 'one group, no tabs');

});


test('native-panels keeps Accounts & Quota out of the page tab bar and resolves plugin settings groups from the bus', () => {
  const panelsSrc = readFileSync(join(REPO_ROOT, 'lib', 'native-panels.js'), 'utf8');
  const prismPanelsSrc = readFileSync(join(REPO_ROOT, 'lib', 'prism-panels.js'), 'utf8');

  let stateSlots = [];
  let hookIdx = 0;
  const effects = [];
  const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity).filter(Boolean) });
  const React = {
    Fragment: Symbol.for('react.fragment'),
    createElement: h,
    useState: init => {
      const i = hookIdx++;
      if (!(i in stateSlots)) stateSlots[i] = typeof init === 'function' ? init() : init;
      return [stateSlots[i], v => { stateSlots[i] = typeof v === 'function' ? v(stateSlots[i]) : v; }];
    },
    useEffect: fn => { effects.push(fn); },
    useRef: v => ({ current: v }),
    useMemo: fn => fn(),
    useCallback: fn => fn,
    useId: () => 'id-1',
    useSyncExternalStore: (_sub, get) => get()
  };

  const headStyles = [];
  const ctx = vm.createContext({
    React,
    document: {
      head: {
        append(...nodes) { headStyles.push(...nodes); },
        appendChild(node) { headStyles.push(node); }
      },
      createElement: () => ({ dataset: {}, textContent: '', remove() {} })
    },
    location: { pathname: '/powertools' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    Intl,
    __agyDashboard: {
      dateRange: () => ({ start: 0, end: 1 }),
      summarizeRequests: () => ({ requests: [], models: [], points: [] }),
      distributionModels: () => [],
      subscriptionIdentity: () => ({ family: 'pro', style: 'pro', label: 'Pro' })
    },
    Uy: props => h('button', props, props.children),
    TP: props => h('div', props, props.children),
    VP: props => h('section', props, props.title, props.children),
    UP: props => h('div', { 'data-testid': props['data-testid'] }, props.label, props.rightElement),
    XP: props => h('input', { type: 'checkbox', checked: props.checked, 'data-testid': props['data-testid'] }),
    kT: props => h('div', props, props.children),
    lT: props => h('div', props, props.children),
    mT: props => h('div', props, props.children),
    nT: props => h('div', props, props.children),
    Wz: props => h('div', { 'data-testid': 'modal' }, props.children),
    dq: props => h('span', props),
    setInterval: () => 0,
    clearInterval: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {}
  });
  vm.runInContext(prismPanelsSrc, ctx);
  vm.runInContext(panelsSrc, ctx);

  let loadAccountsCalls = 0;
  const activeSet = new Set(['accounts', 'workspace-nav']);
  let petSettingsRenders = 0;
  let busSettingsRenders = 0;
  ctx.__agyModuleBus = { listSettingsGroups: () => [
    ...(activeSet.has('telemetry') ? [{ moduleId: 'telemetry', groups: [{ id: 'bus-test', label: 'Bus test', render: () => { busSettingsRenders++; return h('div', { 'data-testid': 'fixture-bus-settings' }); } }] }] : []),
    // Plugin-owned settings groups reach the drawer only through the bus, aliases included.
    ...(activeSet.has('workspace-nav') ? [{ moduleId: 'workspace-nav', aliases: { sidebar: 'sidebar', workbench: 'files' }, groups: [{ id: 'files', label: 'Files', render: () => h('div', { 'data-testid': 'fixture-workspace-settings' }) }, { id: 'sidebar', label: 'Sidebar', render: () => h('div', { 'data-testid': 'fixture-workspace-sidebar' }) }] }] : [])
  ] };
  const panels = ctx.__agyPanels({
    adapter: { capabilities: () => ({ email: 'me@example.com' }) },
    t: s => { if (typeof s !== 'string') throw new TypeError('t() requires string'); return s.match(/^Your Plan:\s*(.+)$/) ? s : s; },
    version: PKG_VERSION,
    defaults: DEFAULT_SETTINGS,
    options: () => ({ ...DEFAULT_SETTINGS, enabled: true, multiAccount: true }),
    hasModuleCenter: true,
    hasModule: id => activeSet.has(id),
    activeModuleCount: () => activeSet.size,
    modules: () => [
      { id: 'telemetry', active: activeSet.has('telemetry'), category: 'core-pack', displayName: { 'zh-CN': '统计与额度' }, description: { 'zh-CN': '统计' }, bytes: 4096 },
      ...['pet-bot', 'agy-fast'].map(id => ({ id, active: activeSet.has(id), category: 'optional-pack' })),
    ],
    hasPluginSettings: id => id === 'pet-bot',
    renderPluginSettings: (id, { R, h: render }) => {
      assert.equal(id, 'pet-bot');
      petSettingsRenders++;
      R.useState('pet-only');
      R.useEffect(() => {});
      return render('div', { 'data-testid': 'fixture-pet-settings' }, 'Pet settings');
    },
    consumeRequestedTab: () => 'quota',
    loadModules: async () => {},
    loadAccounts: async () => { loadAccountsCalls++; },
    accounts: () => null,
    account: () => null,
    dashboard: () => null,
    state: () => ({
      conversationId: 'conv-1',
      modelName: 'Gemini',
      errors: [
        { id: 'err-dup-id', timestampMs: 20000, message: 'Rate limit exceeded' },
        { id: 'state-only-id', timestampMs: 30005, message: 'Upstream   timeout' },
        { id: 'state-unique', timestampMs: 90000, message: 'Distinct failure' },
        { id: 'cross-conversation-id', timestampMs: 90005, message: 'Same text in a different chat' },
        { id: 'missing-time', message: 'Upstream timeout' }
      ]
    }),
    capabilities: () => ({ email: 'me@example.com' }),
    settingsError: () => '',
    change: async () => {},
    request: async () => ({}),
    subscribe: () => () => {},
    revision: () => 1
  });

  function expand(node) {
    if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type({ ...(node.props || {}), children: node.children }));
    return { ...node, children: (node.children || []).map(expand) };
  }
  function findNodes(node, pred, out = []) {
    if (!node || typeof node !== 'object') return out;
    if (Array.isArray(node)) { for (const c of node) findNodes(c, pred, out); return out; }
    if (pred(node)) out.push(node);
    for (const c of node.children || []) findNodes(c, pred, out);
    return out;
  }

  // 1. Page omits multi-account quota tab even without telemetry (multi-account switching removed)
  hookIdx = 0; stateSlots = []; effects.length = 0;
  const pageTree = expand(h(panels.Page));
  for (const eff of effects) eff();
  assert.equal(loadAccountsCalls, 0);
  assert.equal(pageTree.props?.className, 'pt-page');
  const scrollWrap = pageTree.children?.[0];
  assert.equal(scrollWrap?.props?.className, 'pt-page-scroll', 'Page must isolate scrolling inside .pt-page-scroll so narrow overlays anchor to .pt-page');
  const panelCss = headStyles.find(el => el?.dataset && 'agyPanelStyle' in el.dataset)?.textContent || '';
  assert.match(panelCss, /\.pt-page\{position:relative;[^}]*overflow:hidden/, '.pt-page must be a non-scrolling positioning containing block');
  assert.match(panelCss, /\.pt-page-scroll\{[^}]*overflow:auto/, '.pt-page-scroll must handle vertical scrolling');
  const mediaRule = panelCss.match(/@media\(max-width:820px\)\{[\s\S]*?\}\}/)?.[0] || '';
  const containerRule = panelCss.match(/@container pt-page \(max-width:800px\)\{[\s\S]*?\}\}/)?.[0] || '';
  assert.ok(mediaRule && containerRule, 'narrow companion drawer rules must exist');
  for (const rule of [mediaRule, containerRule]) {
    assert.match(rule, /\.pt-companion-drawer\{position:absolute;top:0;right:0;bottom:0;width:min\(460px,94%\)/, 'narrow companion drawer must stay bounded to .pt-page instead of fixed to the window viewport');
    assert.doesNotMatch(rule, /position:fixed|94vw/, 'narrow companion drawer must not escape to viewport top:0 or viewport width');
  }
  assert.match(panelCss, /\.pt-page \.pt-acct-modal-backdrop\{position:absolute\}/, 'fallback modal backdrop inside .pt-page must also stay bounded to .pt-page');
  const tabsNode = findNodes(pageTree, n => n.props?.['data-testid'] === 'agy-page-tabs')[0];
  assert.ok(tabsNode, 'Page should render tab bar');
  assert.equal(findNodes(pageTree, n => n.props?.['data-testid'] === 'agy-tab-quota').length, 0);

  // 2. The legacy workbench/sidebar drawer keys resolve to the plugin's bus-registered groups.
  hookIdx = 0; stateSlots = [false, 'workbench']; effects.length = 0;
  const settingsTree = expand(h(panels.Settings));
  const pluginGroup = findNodes(settingsTree, n => n.props?.['data-testid'] === 'fixture-workspace-settings');
  assert.equal(pluginGroup.length, 1, 'workbench must resolve to the workspace-nav files group registered on the bus');

  // A plugin Hook must run in its own component, both in the drawer and in search.
  activeSet.add('pet-bot');
  activeSet.add('agy-fast');
  activeSet.add('telemetry');
  hookIdx = 0; stateSlots = []; effects.length = 0;
  const menu = expand(h(panels.Settings));
  const openById = (tree, id) => findNodes(tree, n => n.props?.['data-testid'] === 'agy-module-configure-' + id)[0];
  assert.equal(openById(menu, 'agy-fast'), undefined, 'providers with no settings must not open an empty drawer');
  openById(menu, 'pet-bot').props.onClick({ stopPropagation() {} });
  hookIdx = 0;
  const directDrawer = panels.Settings();
  assert.equal(petSettingsRenders, 0, 'rendering Settings cannot execute pet Hooks');
  const petGroup = tree => findNodes(tree, n => n.props?.key === JSON.stringify(['pet-bot', 'main']))[0];
  const drawerGroup = petGroup(directDrawer);
  assert.equal(typeof drawerGroup?.type, 'function');
  assert.equal(expand(drawerGroup).props['data-testid'], 'fixture-pet-settings');
  hookIdx = 0;
  const opened = expand(h(panels.Settings));
  openById(opened, 'telemetry').props.onClick({ stopPropagation() {} });
  hookIdx = 0;
  const switched = panels.Settings();
  assert.equal(petGroup(switched), undefined);
  const telemetryDrawer = findNodes(switched, n => n.props?.['data-testid'] === 'agy-module-drawer')[0];
  assert.equal(telemetryDrawer?.props['data-module-id'], 'telemetry');
  assert.equal(busSettingsRenders, 0, 'module bus renderers must also stay outside Settings');
  const busGroup = findNodes(telemetryDrawer, n => n.type === drawerGroup.type && n.props?.key === JSON.stringify(['telemetry', 'bus-test']))[0];
  assert.equal(expand(busGroup).props['data-testid'], 'fixture-bus-settings');
  hookIdx = 0;
  const afterSwitch = expand(h(panels.Settings));
  findNodes(afterSwitch, n => n.props?.['data-testid'] === 'agy-module-drawer-close')[0].props.onClick();
  findNodes(afterSwitch, n => n.props?.['data-testid'] === 'agy-settings-search')[0].props.onChange({ target: { value: 'pet' } });
  hookIdx = 0;
  const beforeSearch = petSettingsRenders;
  const directSearch = panels.Settings();
  assert.equal(petSettingsRenders, beforeSearch, 'search must not execute pet Hooks in Settings');
  assert.equal(petGroup(directSearch)?.type, drawerGroup.type);
  assert.equal(expand(petGroup(directSearch)).props['data-testid'], 'fixture-pet-settings');

  hookIdx = 0; stateSlots = []; effects.length = 0;

});

test('Page renders built-in Mobile Link top tab and Proposal A Plugin Marketplace online search/preview', async () => {
  const s = makeSandbox();
  try {
    const gh = {
      release: release(signer, [
        { id: 'telemetry', version: '3.0.0', bytes: pluginBundle(signer, 'telemetry', '3.0.0', {}, { manifest: { displayName: { 'zh-CN': '统计与额度' }, description: { 'zh-CN': '额度与速度统计' } } }) },
        { id: 'optics', version: '3.0.0', bytes: pluginBundle(signer, 'optics', '3.0.0', {}, { manifest: { category: 'optional-pack', defaultInstalled: false, displayName: { 'zh-CN': '主题与壁纸' }, description: { 'zh-CN': '自定义高清壁纸与主题' } } }) }
      ])
    };
    const { fetcher } = fakeGithub(gh);
    const registry = makeRegistry(s, { fetcher });
    assert.equal(registry.catalogInfo().source, 'none');
    const synced = await registry.refreshCatalog();
    assert.equal(synced.ok, true);
    assert.equal(synced.catalog.source, 'online');
    assert.equal(synced.catalog.count, 2);
    assert.deepEqual(synced.modules.map(m => m.id).sort(), ['optics', 'telemetry']);
  } finally {
    s.clean();
  }

  const panelsSrc = readFileSync(join(REPO_ROOT, 'lib', 'native-panels.js'), 'utf8');
  const prismPanelsSrc = readFileSync(join(REPO_ROOT, 'lib', 'prism-panels.js'), 'utf8');
  let stateSlots = [];
  let hookIdx = 0;
  const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity).filter(Boolean) });
  const R = {
    Fragment: Symbol.for('react.fragment'),
    createElement: h,
    useState: init => {
      const i = hookIdx++;
      if (!(i in stateSlots)) stateSlots[i] = typeof init === 'function' ? init() : init;
      return [stateSlots[i], v => { stateSlots[i] = typeof v === 'function' ? v(stateSlots[i]) : v; }];
    },
    useEffect() {},
    useRef: v => ({ current: v }),
    useMemo: fn => fn(),
    useCallback: fn => fn,
    useSyncExternalStore: (_s, get) => get()
  };
  const ctx = vm.createContext({
    React: R,
    document: { head: { append() {} }, createElement: () => ({ dataset: {}, remove() {} }) },
    location: { pathname: '/powertools' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    Intl,
    Uy: p => h('button', p, p.children),
    UP: p => h('div', { 'data-testid': p['data-testid'] }, p.label, p.rightElement),
    TP: p => h('div', null, p.children),
    VP: p => h('section', null, p.title, p.children),
    XP: p => h('input', p),
    dq: p => h('span', p),
    kT: p => h('div', null, p.children),
    lT: p => h('div', null, p.children),
    mT: p => h('div', null, p.children),
    nT: p => h('div', null, p.children),
    Wz: p => h('div', { 'data-testid': 'modal' }, p.children)
  });
  vm.runInContext(prismPanelsSrc, ctx);
  vm.runInContext(panelsSrc, ctx);

  const loadCalls = [];
  const catalog = [
    { id: 'telemetry', active: true, installed: true, source: 'store', category: 'core-pack', installedVersion: '3.0.0', latestVersion: '3.0.0', bytes: 64000, displayName: { 'zh-CN': '统计与额度' }, description: { 'zh-CN': '上下文圆环与速度表' } },
    { id: 'optics', active: false, installed: false, source: 'none', category: 'optional-pack', latestVersion: '3.0.0', downloadBytes: 128000, displayName: { 'zh-CN': '主题与壁纸' }, description: { 'zh-CN': '毛玻璃壁纸主题引擎' } }
  ];
  const panels = ctx.__agyPanels({
    adapter: { capabilities: () => ({}) },
    t: s => s,
    version: PKG_VERSION,
    defaults: DEFAULT_SETTINGS,
    options: () => ({ ...DEFAULT_SETTINGS, enabled: true }),
    hasModuleCenter: true,
    hasModule: id => id === 'telemetry',
    modules: () => catalog,
    catalogInfo: () => ({ source: 'online', publishedAt: '2026-12-13T00:00:00Z', tag: 'v3', count: 2 }),
    catalogSyncing: () => false,
    catalogSyncError: () => '',
    loadModules: async (force, opts) => { loadCalls.push({ force, opts }); return catalog; },
    renderMobileLinkPanel: () => h('div', { 'data-testid': 'fixture-mobile-link-core-tab' }, 'Mobile Link Core'),
    settingsError: () => '',
    state: () => null,
    dashboard: () => null,
    capabilities: () => ({}),
    subscribe: () => () => {},
    revision: () => 1
  });

  function expand(node) {
    if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type({ ...(node.props || {}), children: node.children }));
    return { ...node, children: (node.children || []).map(expand) };
  }
  function findNodes(node, pred, out = []) {
    if (!node || typeof node !== 'object') return out;
    if (Array.isArray(node)) { for (const c of node) findNodes(c, pred, out); return out; }
    if (pred(node)) out.push(node);
    for (const c of node.children || []) findNodes(c, pred, out);
    return out;
  }

  // 1. Page top bar shows built-in Mobile Link tab and renamed Plugin Marketplace tab
  assert.ok(panels.pluginKit?.Uy && panels.pluginKit?.XP && panels.pluginKit?.UP && panels.pluginKit?.TP, 'pluginKit must expose host UI primitives for plugin tabs');
  hookIdx = 0; stateSlots = [];
  const pageTree = expand(h(panels.Page));
  const mobileTabBtn = findNodes(pageTree, n => n.props?.['data-testid'] === 'agy-tab-mobile-link')[0];
  const marketTabBtn = findNodes(pageTree, n => n.props?.['data-testid'] === 'agy-tab-settings')[0];
  assert.ok(mobileTabBtn, 'built-in Mobile Link tab must exist in top bar');
  assert.equal(mobileTabBtn.children.join(''), '手机连接');
  assert.ok(marketTabBtn, 'Plugin Marketplace tab must exist in top bar');
  assert.equal(marketTabBtn.children.join(''), '插件市场');

  // Switch to built-in Mobile Link tab
  mobileTabBtn.props.onClick();
  hookIdx = 0;
  const mobilePage = expand(h(panels.Page));
  assert.equal(findNodes(mobilePage, n => n.props?.['data-testid'] === 'fixture-mobile-link-core-tab').length, 1);

  // 2. Online plugin search filters catalog live and sync button triggers refresh:true
  hookIdx = 0; stateSlots = [];
  const mcInitial = expand(h(panels.ModulesCenter));
  assert.equal(findNodes(mcInitial, n => n.props?.['data-testid'] === 'agy-module-card-telemetry').length, 1);
  assert.equal(findNodes(mcInitial, n => n.props?.['data-testid'] === 'agy-module-card-optics').length, 1);
  findNodes(mcInitial, n => n.props?.['data-testid'] === 'agy-modules-refresh')[0].props.onClick();
  assert.deepEqual(JSON.parse(JSON.stringify(loadCalls.at(-1))), { force: true, opts: { refresh: true } });

  findNodes(mcInitial, n => n.props?.['data-testid'] === 'agy-market-search')[0].props.onChange({ target: { value: '壁纸' } });
  hookIdx = 0;
  const mcSearched = expand(h(panels.ModulesCenter));
  assert.equal(findNodes(mcSearched, n => n.props?.['data-testid'] === 'agy-module-card-optics').length, 1);
  assert.equal(findNodes(mcSearched, n => n.props?.['data-testid'] === 'agy-module-card-telemetry').length, 0);

  // 3. Clicking an uninstalled plugin row opens the Proposal A preview inspector on the right
  hookIdx = 0; stateSlots = [];
  const settingsInitial = expand(h(panels.Settings));
  const opticsRow = findNodes(settingsInitial, n => n.props?.['data-testid'] === 'agy-module-card-optics')[0];
  assert.ok(opticsRow?.props?.onClick, 'uninstalled plugin row should open preview inspector');
  opticsRow.props.onClick();
  hookIdx = 0;
  const settingsPreview = expand(h(panels.Settings));
  const previewPane = findNodes(settingsPreview, n => n.props?.['data-testid'] === 'agy-market-preview')[0];
  assert.ok(previewPane, 'right-side preview inspector must open for uninstalled plugin');
  assert.equal(previewPane.props['data-module-id'], 'optics');
  assert.equal(findNodes(previewPane, n => n.props?.['data-testid'] === 'agy-market-preview-install-optics').length, 1);
});

