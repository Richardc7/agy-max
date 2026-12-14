import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHookBus } from './hook-bus.mjs';
import { CORE_API_VERSION, coreRangeSatisfied, detectLegacyUsedOptionalModules, isValidModuleId, moduleMeta, pluginCompatibilityError } from './catalog.mjs';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DEFAULT_SETTINGS } from '../../lib/settings.mjs';
import { PUBLIC_CORE_MODULES } from './plugin-resolver.mjs';
import { TRUSTED_PLUGIN_KEYS, bundleSigningPayload, verifySignature } from './plugin-trust.mjs';

test('the core names no plugin: ids are generic, metadata comes from the plugin, old plugin APIs need an update', () => {
  for (const id of ['telemetry', 'my-new-plugin', 'a', 'x1-y2']) assert.equal(isValidModuleId(id), true, id);
  for (const id of ['', 'A', '-a', 'a-', '../x', 'a/b', 'a_b', 'agy-max-core', 'x'.repeat(65), null]) assert.equal(isValidModuleId(id), false, String(id));
  const meta = moduleMeta('hello', { displayName: { en: 'Hello', 'zh-CN': '你好' }, category: 'core-pack', order: 7, defaultInstalled: true, settingsKeys: ['helloOn', 'bad key'], dataFiles: ['hello.json'] }, { displayName: { en: 'Ignored' }, order: 1 });
  assert.deepEqual(meta, { id: 'hello', order: 7, defaultInstalled: true, category: 'core-pack', displayName: { en: 'Hello', 'zh-CN': '你好' }, description: {}, settingsKeys: ['helloOn'], dataFiles: ['hello.json'] });
  assert.deepEqual(moduleMeta('bare'), { id: 'bare', order: 100, defaultInstalled: false, category: 'optional-pack', displayName: { en: 'bare' }, description: {}, settingsKeys: [], dataFiles: [] });
  assert.equal(moduleMeta('x', { recommended: true }).defaultInstalled, true, 'a catalog entry may say recommended');

  assert.equal(pluginCompatibilityError({ id: 'optics', coreApi: CORE_API_VERSION }, '1.5.1'), '');
  assert.match(pluginCompatibilityError({ id: 'optics', coreRange: '>=1.4.7' }, '1.5.1'), /旧版接口/);
  assert.match(pluginCompatibilityError({ id: 'optics', coreApi: CORE_API_VERSION, coreRange: '>=9.0.0' }, '1.5.1'), /要求核心版本/);
  assert.match(pluginCompatibilityError({ id: 'optics', coreApi: 3 }, '1.5.1'), /旧版接口/, 'API 3 builds relied on feature code the core no longer has');
  assert.match(pluginCompatibilityError({ id: 'optics', coreApi: CORE_API_VERSION + 1 }, '1.5.1'), /请先更新 Antigravity Max/);
});

test('legacy migration maps v1.4 settings to the optional plugins that now own them', () => {
  assert.deepEqual(detectLegacyUsedOptionalModules({}), []);
  assert.deepEqual(detectLegacyUsedOptionalModules({ themePalette: 'obsidian', proxyEnabled: true }, { hasSavedSsh: true }).sort(), ['optics', 'ssh-remote'], 'the retired proxy plugin is never reinstalled');
  assert.deepEqual(detectLegacyUsedOptionalModules({ cornerStyle: 'balanced', targetFps: 120, userBubblePreset: 'accent', compact: false }), []);
  for (const patch of [{ cornerStyle: 'round' }, { targetFps: 60 }, { userBubblePreset: 'mint' }]) {
    assert.deepEqual(detectLegacyUsedOptionalModules({ cornerStyle: 'balanced', ...patch }), ['optics']);
  }
});

test('HookBus runs prioritized pipelines and unloads a single module without disturbing sibling modules', async () => {
  const bus = createHookBus();
  const calls = [];
  bus.on('beforeSend', 'chat-flow', val => `${val}+chat`, { priority: 20 });
  bus.on('beforeSend', 'optics', val => `${val}+optics`, { priority: 10 });
  bus.registerRpc('accounts', 'accounts.', req => ({ ok: true, m: req.method }));
  bus.onUnload('optics', () => calls.push('optics-disposed'));

  assert.equal(bus.runSync('beforeSend', 'msg'), 'msg+optics+chat');
  assert.deepEqual(await bus.dispatchRpc('accounts.list', { method: 'accounts.list' }), { handled: true, moduleId: 'accounts', reply: { ok: true, m: 'accounts.list' } });

  await bus.unload('optics');
  assert.deepEqual(calls, ['optics-disposed']);
  assert.equal(bus.runSync('beforeSend', 'msg'), 'msg+chat');
  assert.equal(bus.canHandleRpc('accounts.list'), true);
});

test('coreRangeSatisfied supports >=X.Y.Z and exact versions', () => {
  assert.equal(coreRangeSatisfied('>=1.4.0', '1.4.2'), true);
  assert.equal(coreRangeSatisfied('>=1.4.0', '1.10.0'), true);
  assert.equal(coreRangeSatisfied('>=1.4.0', '1.3.9'), false);
  assert.equal(coreRangeSatisfied('1.4.2', '1.4.2'), true);
  assert.equal(coreRangeSatisfied('1.4.2', '1.4.3'), false);
  assert.equal(coreRangeSatisfied(undefined, '1.4.2'), true);
  assert.equal(coreRangeSatisfied('^1.4.0', '1.4.2'), false);
});

test('a throwing hook handler is logged and skipped without breaking sibling modules', async () => {
  const bus = createHookBus();
  const logged = mock.method(console, 'error', () => {});
  try {
    bus.on('slot', 'bad', () => { throw new Error('boom'); }, { priority: 1 });
    bus.on('slot', 'good', val => `${val}+good`, { priority: 2 });
    assert.equal(bus.runSync('slot', 'v'), 'v+good');
    assert.equal(await bus.runAsync('slot', 'v'), 'v+good');
    assert.match(String(logged.mock.calls[0].arguments[0]), /module "bad" hook slot failed/);
  } finally {
    logged.mock.restore();
  }
});

test('unload releases a plugin newest first, keeps a failed cleanup for retry, and runs successful ones only once', async () => {
  const bus = createHookBus();
  const calls = [];
  let fail = true;
  bus.on('slot', 'optics', v => v + 1);
  bus.onUnload('optics', () => calls.push('first'));
  bus.onUnload('optics', () => { calls.push('flaky'); if (fail) throw new Error('file locked'); });
  bus.onUnload('optics', () => calls.push('last'));
  const first = await bus.unload('optics');
  assert.deepEqual(calls, ['last', 'flaky', 'first']);
  assert.deepEqual(first, { ok: false, failures: [{ error: 'file locked' }] });
  assert.equal(bus.runSync('slot', 1), 1, 'hooks are gone even though a cleanup failed');
  assert.deepEqual(bus.pendingCleanups(), { optics: [{ error: 'file locked' }] });
  fail = false;
  assert.deepEqual(await bus.unload('optics'), { ok: true, failures: [] });
  assert.deepEqual(calls, ['last', 'flaky', 'first', 'flaky']);
  assert.deepEqual(bus.pendingCleanups(), {});
  assert.deepEqual(await bus.unload('optics'), { ok: true, failures: [] });
});

test('a plugin scope cannot act for another plugin, and late callbacks of an unloaded instance attach nothing', async () => {
  const bus = createHookBus();
  const scope = bus.scope('optics');
  assert.throws(() => scope.on('slot', 'telemetry', v => v), /不能以 telemetry 的身份注册/);
  scope.registerRpc('optics', 'optics.', () => 'v1');
  let ticks = 0;
  scope.setInterval(() => { ticks++; }, 5);
  const aborted = new Promise(r => scope.signal.addEventListener('abort', r));
  await bus.unload('optics');
  await aborted;
  const after = ticks;
  await new Promise(r => setTimeout(r, 20));
  assert.equal(ticks, after, 'the interval was cleared');
  assert.equal(scope.disposed, true);
  scope.registerRpc('optics', 'optics.', () => 'stale');
  let late = false;
  scope.onUnload('optics', () => { late = true; });
  assert.equal(late, true, 'a late cleanup runs at once');
  assert.equal(bus.canHandleRpc('optics.get'), false);
  const next = bus.scope('optics');
  next.registerRpc('optics', 'optics.', () => 'v2');
  assert.equal((await bus.dispatchRpc('optics.get', {})).reply, 'v2');
});

test('the window bus releases a plugin\'s tracked resources and keeps failed ones for retry', () => {
  const ctx = vm.createContext({ console, globalThis: {} });
  ctx.globalThis = ctx;
  ctx.__agyInstalledModules = ['optics'];
  vm.runInContext(readFileSync(new URL('./client-bus.js', import.meta.url), 'utf8'), ctx);
  const bus = ctx.__agyModuleBus;
  const calls = [];
  let fail = true;
  bus.track('optics', () => calls.push('style'));
  bus.track('optics', () => { calls.push('listener'); if (fail) throw new Error('detached'); });
  assert.equal(bus.unload('optics').ok, false);
  assert.deepEqual(calls, ['listener', 'style']);
  assert.deepEqual(JSON.parse(JSON.stringify(bus.pendingCleanups())), { optics: [{ error: 'detached' }] });
  fail = false;
  assert.equal(bus.unload('optics').ok, true);
  assert.deepEqual(calls, ['listener', 'style', 'listener']);
  assert.equal(bus.isInstalled('optics'), false);
});

test('window controllers are listed only while their plugin is active and go away when it unloads', () => {
  const ctx = vm.createContext({ console, globalThis: {} });
  ctx.globalThis = ctx;
  ctx.__agyInstalledModules = ['pet-bot'];
  vm.runInContext(readFileSync(new URL('./client-bus.js', import.meta.url), 'utf8'), ctx);
  const bus = ctx.__agyModuleBus;
  const create = () => ({});
  bus.registerController('pet-bot', { id: 'main', create });
  bus.registerController('optics', { id: 'main', create });
  assert.deepEqual([...bus.listControllers()].map(c => c.moduleId), ['pet-bot']);
  assert.equal(bus.listControllers()[0].create, create);
  bus.unload('pet-bot');
  bus.setActiveIds(['pet-bot']);
  assert.equal(bus.listControllers().length, 0, 'a reload has to register again');
});

test('the plugin API exposes only core files that exist, and the release key verifies only its own signatures', async () => {
  for (const name of PUBLIC_CORE_MODULES) {
    assert.doesNotThrow(() => readFileSync(new URL(`../../lib/${name}`, import.meta.url)), name);
  }
  assert.equal(PUBLIC_CORE_MODULES.includes('native-host.mjs'), false);
  assert.equal(Object.keys(TRUSTED_PLUGIN_KEYS).length >= 1, true);
  const payload = bundleSigningPayload({ id: 'optics', version: '2.0.0', files: [{ path: 'b', sha256: '2' }, { path: 'a', sha256: '1' }] });
  assert.equal(payload.toString(), 'agy-max-module-v1\noptics\n2.0.0\na\t1\nb\t2\n');
  const keyId = Object.keys(TRUSTED_PLUGIN_KEYS)[0];
  assert.equal(verifySignature(payload, { alg: 'ed25519', keyId, value: Buffer.alloc(64).toString('base64') }), false);
  assert.equal(verifySignature(payload, { alg: 'ed25519', keyId: 'unknown', value: '' }), false);
});
