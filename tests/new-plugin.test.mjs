// A plugin the core has never heard of goes through the whole lifecycle with no change to the core:
// signed catalog -> plugin center -> install -> settings, rules and agent hooks -> dev mount -> purge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createModuleRegistry } from '../packages/core/module-registry.mjs';
import { createSettingsStore, registerPluginSettings } from '../lib/settings.mjs';
import { writeLaunchContribution } from '../lib/launch-env.mjs';
import { createHookBus } from '../packages/core/hook-bus.mjs';
import { resolveHookScript } from '../scripts/plugin-hook.mjs';
import { CORE_API_VERSION } from '../packages/core/catalog.mjs';
import { fakeGithub, makeSigner, pluginBundle, release } from './helpers/plugin-fixtures.mjs';

const ID = 'hello-notes';
const MANIFEST = {
  order: 42,
  defaultInstalled: false,
  category: 'optional-pack',
  displayName: { 'zh-CN': '便签', en: 'Notes' },
  description: { 'zh-CN': '在会话旁记便签。', en: 'Notes next to a chat.' },
  settingsKeys: ['notesOn', 'notesColor'],
  dataFiles: ['hello-notes.json'],
  serverEntry: './service.mjs',
  settingsSchema: './settings.mjs',
  rules: [{ file: 'rules/notes.md', setting: 'notesOn' }],
  agentHooks: { guard: { setting: 'notesOn', events: { PreToolUse: [{ matcher: 'run_command', script: 'hooks/guard.mjs' }] } } }
};
const FILES = {
  'settings.mjs': `export const PLUGIN_SETTINGS = { defaults: { notesOn: true, notesColor: 'amber' }, validate: (k, v) => k === 'notesColor' ? ['amber', 'sky'].includes(v) : typeof v === 'boolean' };`,
  'service.mjs': `export function registerModule(scope) { scope.registerRpc('hello-notes', 'notes.', req => ({ ok: true, method: req.method })); }
export function uninstallModule(ctx, { purgeData }) { return purgeData ? { keepDataFiles: [] } : {}; }`,
  'rules/notes.md': '---\ntrigger: always_on\n---\n\nKeep notes short.\n',
  'hooks/guard.mjs': `process.stdout.write(JSON.stringify({ decision: 'allow' }));`
};

test('a brand-new plugin installs, configures, hooks in and purges without any change to the core', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-new-plugin-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, 'home');
  const dataDir = join(root, 'data');
  const installed = join(root, 'installed');
  mkdirSync(join(installed, 'rules'), { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(installed, 'plugin.json'), '{}');
  writeFileSync(join(installed, 'hooks.json'), '{}');

  const signer = makeSigner();
  const bytes = pluginBundle(signer, ID, '1.0.0', FILES, { manifest: MANIFEST });
  const { fetcher } = fakeGithub({ release: release(signer, [{ id: ID, version: '1.0.0', bytes, meta: { displayName: MANIFEST.displayName, category: 'optional-pack', order: 42 } }]) });
  const settings = createSettingsStore(dataDir);
  const bus = createHookBus();
  let unregisterSettings = () => {};
  const stopModule = async id => { unregisterSettings(); await bus.unload(id); return { ok: true, failures: [] }; };
  const registry = createModuleRegistry({ home, pluginRoot: installed, installedPluginDir: installed, dataDir, settingsStore: settings, pluginsUrl: 'https://github.com/owner/agy-max-plugins', fetcher, trustedKeys: signer.keys, syncIntegrations: true, stopModule });

  // Listed from the signed catalog before it is installed.
  await registry.checkUpdates();
  const listed = registry.listModules().find(m => m.id === ID);
  assert.equal(listed?.displayName.en, 'Notes');
  assert.equal(listed.installed, false);
  assert.equal(listed.category, 'optional-pack');

  await registry.installModule(ID);
  assert.equal(registry.isActive(ID), true);
  const dir = registry.moduleDir(ID);
  assert.deepEqual(registry.activeIds(), [ID]);

  // Loaded the way the host loads it: settings first, then the service.
  unregisterSettings = registerPluginSettings((await import(pathToFileURL(join(dir, 'settings.mjs')).href)).PLUGIN_SETTINGS);
  const service = await import(pathToFileURL(join(dir, 'service.mjs')).href);
  service.registerModule(bus.scope(ID), {});
  assert.deepEqual((await bus.dispatchRpc('notes.ping', { method: 'notes.ping' })).reply, { ok: true, method: 'notes.ping' });
  assert.equal(settings.get().notesColor, 'amber');
  settings.set({ notesColor: 'sky' });

  registry.syncIntegrations();
  const rule = join(installed, 'rules', `agy-max-plugin-${ID}-notes.md`);
  assert.match(readFileSync(rule, 'utf8'), /Keep notes short/);
  const hooks = JSON.parse(readFileSync(join(installed, 'hooks.json'), 'utf8'));
  assert.equal(hooks[`agy-max-plugin/${ID}/guard`].enabled, true);
  const hookTarget = await resolveHookScript(ID, 'hooks/guard.mjs', { registry });
  assert.equal(hookTarget.file, join(dir, 'hooks', 'guard.mjs'));
  assert.equal(await resolveHookScript(ID, 'service.mjs', { registry }), null, 'only declared hook scripts run');

  settings.set({ notesOn: false });
  registry.syncIntegrations();
  assert.equal(existsSync(rule), false);
  assert.equal(JSON.parse(readFileSync(join(installed, 'hooks.json'), 'utf8'))[`agy-max/${ID}`], undefined);

  writeFileSync(join(dataDir, 'hello-notes.json'), '{}');
  writeLaunchContribution({ dataDir, id: ID, contribution: { args: ['--hello'] } });
  await registry.uninstallModule(ID, { purgeData: true });
  assert.equal(registry.isActive(ID), false);
  assert.equal(existsSync(join(dataDir, 'hello-notes.json')), false, 'declared data files are purged');
  assert.equal(existsSync(join(dataDir, 'launch-contributions.json')), false, 'its launch contribution is removed');
  assert.equal(Object.hasOwn(JSON.parse(readFileSync(join(dataDir, 'settings.json'), 'utf8')), 'notesColor'), false, 'its settings are purged');
  assert.deepEqual(JSON.parse(readFileSync(join(installed, 'hooks.json'), 'utf8')), {}, 'its hooks are gone');
});

test('a plugin under development is mounted from its folder by id, without a catalog entry', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-new-plugin-dev-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const devDir = join(root, 'my-plugin');
  mkdirSync(devDir, { recursive: true });
  writeFileSync(join(devDir, 'module.json'), JSON.stringify({ id: 'my-plugin', version: '0.1.0', coreApi: CORE_API_VERSION, displayName: { en: 'Mine' } }));
  const registry = createModuleRegistry({ home: join(root, 'home'), pluginRoot: join(root, 'installed'), dataDir: join(root, 'data') });
  await registry.mountDev('my-plugin', devDir);
  const mod = registry.listModules().find(m => m.id === 'my-plugin');
  assert.equal(mod.source, 'dev-local');
  assert.equal(mod.active, true);
  assert.equal(mod.displayName.en, 'Mine');
  await assert.rejects(registry.mountDev('../escape', devDir), /无效的插件标识/);
  writeFileSync(join(devDir, 'module.json'), JSON.stringify({ id: 'my-plugin', version: '0.1.0', coreApi: 3 }));
  assert.equal(registry.isActive('my-plugin'), false, 'a plugin for an older API is not loaded');
  await registry.unmountDev('my-plugin');
  assert.equal(registry.listModules().some(m => m.id === 'my-plugin'), false);
});

test('plugin-dev mounts a plugin folder into an installed core by its module.json id', async t => {
  const { runPluginDev } = await import('../scripts/plugin-dev.mjs');
  const root = mkdtempSync(join(tmpdir(), 'agy-plugin-dev-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const paths = { home: join(root, 'home'), installed: join(root, 'installed'), data: join(root, 'data') };
  mkdirSync(paths.installed, { recursive: true });
  writeFileSync(join(paths.installed, 'package.json'), JSON.stringify({ version: '9.9.9' }));
  const dev = join(root, 'src', 'demo');
  mkdirSync(dev, { recursive: true });
  writeFileSync(join(dev, 'module.json'), JSON.stringify({ id: 'demo', version: '0.0.1', coreApi: CORE_API_VERSION }));
  const lines = [];
  await runPluginDev(['mount', dev], { paths, log: line => lines.push(line) });
  await runPluginDev(['list'], { paths, log: line => lines.push(line) });
  assert.match(lines.join('\n'), /demo\tactive\tdev-local\t/);
  writeFileSync(join(dev, 'module.json'), JSON.stringify({ id: 'demo', version: '0.0.1', coreApi: 1 }));
  await assert.rejects(runPluginDev(['mount', dev], { paths, log: () => {} }), /旧版接口/);
  await runPluginDev(['unmount', 'demo'], { paths, log: () => {} });
  await assert.rejects(runPluginDev(['bogus'], { paths }), /usage/);
});

test('a plugin only an imported offline collection has for this core is listed even when the online catalog is older', async t => {
  const { offlineCollection } = await import('./helpers/plugin-fixtures.mjs');
  const root = mkdtempSync(join(tmpdir(), 'agy-new-plugin-offline-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const signer = makeSigner();
  const old = pluginBundle(signer, 'notes', '2.0.0', {}, { coreApi: 3 });
  const { fetcher } = fakeGithub({ release: release(signer, [{ id: 'notes', version: '2.0.0', coreApi: 3, bytes: old }]) });
  const registry = createModuleRegistry({ home: join(root, 'home'), pluginRoot: join(root, 'installed'), dataDir: join(root, 'data'), pluginsUrl: 'https://github.com/owner/agy-max-plugins', fetcher, trustedKeys: signer.keys });
  await registry.checkUpdates();
  assert.equal(registry.listModules().some(m => m.id === 'notes'), false, 'no build of it for this core online');
  const fresh = pluginBundle(signer, 'notes', '3.0.0', {}, { manifest: { displayName: { en: 'Notes' } } });
  await registry.importOffline(offlineCollection(release(signer, [{ id: 'notes', version: '3.0.0', bytes: fresh, meta: { displayName: { en: 'Notes' } } }], { tag: 'offline' })));
  const listed = registry.listModules().find(m => m.id === 'notes');
  assert.equal(listed?.installed, false);
  assert.equal(listed.latestVersion, '3.0.0');
  assert.equal(listed.displayName.en, 'Notes');
  await registry.installModule('notes');
  assert.equal(registry.isActive('notes'), true, 'installs from the offline copy when the online release has no build for this core');
});
