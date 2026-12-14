import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import fs, {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {startNativeIntegration,declaredNativeNames,ensureLoopbackNoProxyEnv,isSwarmTarget,nativeSource} from '../lib/native-host.mjs';
import {createSettingsStore, DEFAULT_SETTINGS} from '../lib/settings.mjs';
import {createModuleRegistry} from '../packages/core/module-registry.mjs';
import {fakeGithub,makeSigner,pluginBundle,release} from './helpers/plugin-fixtures.mjs';

// A stand-in i18n plugin: Swarm localization only needs its window script.
// A small fixture plugin that contributes one extra (iframe) target through the generic hook.
function extraTargetFixture(dir) {
  const pluginDir = join(dir, 'extra-target-plugin');
  fs.mkdirSync(pluginDir, { recursive: true });
  writeFileSync(join(pluginDir, 'module.json'), JSON.stringify({ id: 'extra-target', version: '1.0.0', coreApi: 4, serverEntry: './service.mjs' }));
  writeFileSync(join(pluginDir, 'service.mjs'), `
export function registerModule(bus) {
  bus.on('window.extraTargets', 'extra-target', (list = []) => {
    list.push({
      match: target => target?.type === 'iframe' && /^plugin:\\/\\/swarm--swarm_board-/i.test(target?.url || ''),
      attach: async (client, { settings }) => {
        let scriptId = '';
        const source = 'globalThis.__extraTarget=' + JSON.stringify(settings.language || '');
        try {
          await client.send('Page.enable');
          scriptId = (await client.send('Page.addScriptToEvaluateOnNewDocument', { source }))?.identifier || '';
        } catch {}
        await client.send('Runtime.evaluate', { expression: source });
        return {
          sync: current => client.send('Runtime.evaluate', { expression: 'globalThis.__extraTarget=' + JSON.stringify(current.language || '') }),
          dispose: async () => {
            try { if (scriptId) await client.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId }); } catch {}
            await client.send('Runtime.evaluate', { expression: 'globalThis.__extraTarget=null' });
          }
        };
      }
    });
    return list;
  });
}
`);
  return {
    ensureInitialized() { return { installed: ['extra-target'] }; }, syncIntegrations() {}, activeIds: () => ['extra-target'], isActive: id => id === 'extra-target',
    moduleDir: id => id === 'extra-target' ? pluginDir : '', moduleManifest: () => null, listModules: () => [{ id: 'extra-target', active: true }]
  };
}

test('same window reattaches after an updater changes the origin or debug endpoint',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'agy-recovery-')),portFile=join(directory,'port');
  writeFileSync(portFile,'12345\n');
  const originalFetch=globalThis.fetch,clients=[],origins=[];
  let target={id:'same-window',type:'page',title:'Conversation - Antigravity',url:'https://127.0.0.1:5000/c/a',webSocketDebuggerUrl:'ws://127.0.0.1:12345/devtools/page/a'};
  globalThis.fetch=async()=>({json:async()=>[target]});
  let stop;
  try{
    stop=startNativeIntegration({portFile,dataDir:join(directory,'data'),parseSessionData:()=>({}),onStatus:()=>{},discover:async origin=>{origins.push(origin);return ['sampleNativeName'];},connect:async endpoint=>{
      const client={endpoint,closed:false,calls:[],onEvent(){},socket:{addEventListener(){},close(){client.closed=true;}},async send(method,params){this.calls.push({method,params});if(method==='Page.getFrameTree')return{frameTree:{frame:{id:'frame'}}};if(method==='Page.addScriptToEvaluateOnNewDocument')return{identifier:'script'};return{result:{value:false}};}};
      clients.push(client);return client;
    }});
    await stop.ready;
    assert.equal(clients.length,1);
    target={...target,url:'https://127.0.0.1:6000/c/a'};
    await stop.check();
    assert.equal(clients.length,2);assert.equal(clients[0].closed,true);
    assert.deepEqual(origins,['https://127.0.0.1:5000','https://127.0.0.1:6000']);
    target={...target,webSocketDebuggerUrl:'ws://127.0.0.1:12345/devtools/page/b'};
    await stop.check();
    assert.equal(clients.length,3);assert.equal(clients[1].closed,true);
    for(const client of clients)assert.ok(client.calls.some(c=>c.method==='Page.addScriptToEvaluateOnNewDocument'));
  }finally{await stop?.();globalThis.fetch=originalFetch;rmSync(directory,{recursive:true,force:true});}
});

test('component discovery includes lexical declarations without executing bundle text',()=>{
  const source='var Alpha=1;const Beta=2,Gamma=3;let Delta=4;globalThis.sideEffect();';
  assert.deepEqual(declaredNativeNames(source),['Alpha','Beta','Gamma','Delta']);
});

test('onMissingDebugPort triggers on missing/refused port before connection, ignores transient timeouts, and stops after debug port is ready', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-port-guard-'));
  const missingFile = join(dir, 'missing-port');
  const activeFile = join(dir, 'active-port');
  writeFileSync(activeFile, '12345\n');
  const originalFetch = globalThis.fetch;

  let stopMissing, stopTimeout, stopReady;
  try {
    let missingCalls = 0;
    stopMissing = startNativeIntegration({
      portFile: missingFile,
      dataDir: join(dir, 'data'),
      parseSessionData: () => ({}),
      onStatus: () => {},
      onMissingDebugPort: () => { missingCalls++; }
    });
    await stopMissing.ready;
    assert.equal(missingCalls, 1, 'missing DevToolsActivePort file should notify onMissingDebugPort');

    globalThis.fetch = async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
    };
    let refusedCalls = 0;
    const stopRefused = startNativeIntegration({
      portFile: activeFile,
      dataDir: join(dir, 'data'),
      parseSessionData: () => ({}),
      onStatus: () => {},
      onMissingDebugPort: () => { refusedCalls++; }
    });
    try {
      await stopRefused.ready;
      assert.equal(refusedCalls, 1, 'ECONNREFUSED before first connection should notify onMissingDebugPort');
    } finally {
      await stopRefused();
    }

    let fetchMode = 'timeout';
    globalThis.fetch = async () => {
      if (fetchMode === 'timeout') throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      if (fetchMode === 'abort') throw Object.assign(new Error('Aborted'), { name: 'AbortError', code: 'ABORT_ERR' });
      if (fetchMode === 'refused') throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
      return { json: async () => [] };
    };
    let timeoutMissingCalls = 0;
    stopTimeout = startNativeIntegration({
      portFile: activeFile,
      dataDir: join(dir, 'data'),
      parseSessionData: () => ({}),
      onStatus: () => {},
      onMissingDebugPort: () => { timeoutMissingCalls++; }
    });
    await stopTimeout.ready;
    fetchMode = 'abort';
    await stopTimeout.check();
    assert.equal(timeoutMissingCalls, 0, 'transient timeouts before connection must not trigger onMissingDebugPort');

    let readyCalls = 0, postReadyMissingCalls = 0;
    fetchMode = 'ok';
    stopReady = startNativeIntegration({
      portFile: activeFile,
      dataDir: join(dir, 'data'),
      parseSessionData: () => ({}),
      onStatus: () => {},
      onDebugPortReady: () => { readyCalls++; },
      onMissingDebugPort: () => { postReadyMissingCalls++; }
    });
    await stopReady.ready;
    assert.equal(readyCalls, 1, 'successful /json/list poll should invoke onDebugPortReady');

    fetchMode = 'timeout';
    await stopReady.check();
    fetchMode = 'refused';
    await stopReady.check();
    assert.equal(postReadyMissingCalls, 0, 'subsequent timeout or ECONNREFUSED after debug port reached must not trigger onMissingDebugPort');
  } finally {
    await stopMissing?.();
    await stopTimeout?.();
    await stopReady?.();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('isSwarmTarget and startNativeIntegration attach plugin-declared extra targets and dispose cleanly', async () => {
  assert.equal(isSwarmTarget({ type: 'iframe', url: 'plugin://swarm--swarm_board-123/index.html' }), true);
  assert.equal(isSwarmTarget({ type: 'page', url: 'plugin://swarm--swarm_board-123/index.html' }), false);
  assert.equal(isSwarmTarget({ type: 'iframe', url: 'https://127.0.0.1:5000/c/a' }), false);
  const dir = mkdtempSync(join(tmpdir(), 'agy-extra-target-'));
  const fixture = extraTargetFixture(dir);

  const portFile = join(dir, 'port');
  writeFileSync(portFile, '12345\n');
  const originalFetch = globalThis.fetch;
  const swarmClientCalls = [];
  let swarmClosed = false;
  globalThis.fetch = async () => ({
    json: async () => [
      { id: 'swarm-1', type: 'iframe', title: 'Swarm', url: 'plugin://swarm--swarm_board-abc/index.html', webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/swarm-1' }
    ]
  });
  let stop;
  try {
    stop = startNativeIntegration({
      portFile,
      dataDir: join(dir, 'data'),
      moduleRegistryOverride: fixture,
      parseSessionData: () => ({}),
      onStatus: () => {},
      connect: async () => ({
        onEvent() {},
        socket: { addEventListener() {}, close() { swarmClosed = true; } },
        async send(method, params) {
          swarmClientCalls.push({ method, params });
          if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'swarm-script-1' };
          return { result: { value: true } };
        }
      })
    });
    await stop.ready;
    await stop.check();
    assert.ok(swarmClientCalls.some(c => c.method === 'Runtime.evaluate' && String(c.params?.expression || '').includes('__extraTarget')));
    await stop();
    assert.equal(swarmClosed, true);
    assert.ok(swarmClientCalls.some(c => c.method === 'Runtime.evaluate' && c.params?.expression === 'globalThis.__extraTarget=null'));
    assert.ok(swarmClientCalls.some(c => c.method === 'Page.removeScriptToEvaluateOnNewDocument' && c.params?.identifier === 'swarm-script-1'));
  } finally {
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('native-host unpacks isolated RPC envelopes without id/method collision and replies to integer rpcId', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-rpc-envelope-'));
  const portFile = join(dir, 'port');
  writeFileSync(portFile, '12345\n');
  const originalFetch = globalThis.fetch;
  const listeners = new Set();
  const replies = [];
  const parseCalls = [];
  globalThis.fetch = async () => ({
    json: async () => [
      { id: 'win-1', type: 'page', title: 'Local - Antigravity', url: 'https://127.0.0.1:5005/c/a', webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/win-1' }
    ]
  });
  // `state` belongs to the chat-flow plugin now; this fixture plugin answers it the same way.
  const chatFlowDir = join(dir, 'chat-flow-plugin');
  fs.mkdirSync(chatFlowDir, { recursive: true });
  writeFileSync(join(chatFlowDir, 'module.json'), JSON.stringify({ id: 'chat-flow', version: '1.0.0', coreApi: 4, serverEntry: './service.mjs' }));
  writeFileSync(join(chatFlowDir, 'service.mjs'), `
export function registerModule(bus, ctx) {
  bus.registerRpc('chat-flow', 'state', request => ({
    ...ctx.parseSessionData(request.conversationId, { includeSessions: false, strict: true }),
    costUsd: 0
  }));
}
`);
  let stop;
  try {
    stop = startNativeIntegration({
      portFile,
      dataDir: join(dir, 'data'),
      moduleRegistryOverride: { ensureInitialized: () => ({ installed: ['chat-flow'] }), syncIntegrations() {}, activeIds: () => ['chat-flow'], isActive: id => id === 'chat-flow', moduleDir: id => id === 'chat-flow' ? chatFlowDir : '', moduleManifest: () => null, listModules: () => [{ id: 'chat-flow', active: true }] },
      parseSessionData: id => { parseCalls.push(id); return { conversationId: id, requests: [], turns: [] }; },
      onStatus: () => {},
      discover: async () => [],
      connect: async () => ({
        onEvent: fn => listeners.add(fn),
        socket: { addEventListener() {}, close() {} },
        async send(method, params) {
          if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main-frame' } } };
          if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
          if (method === 'Runtime.evaluate') {
            const expr = String(params?.expression || '');
            if (expr.includes('navigator.userAgent')) {
              return { result: { value: { ua: 'Mozilla/5.0 Antigravity/2.35.0', isHub: true, title: 'Local - Antigravity' } } };
            }
            if (expr === 'globalThis') {
              return { result: { objectId: `global-${params?.contextId || 0}` } };
            }
            const jsonMatch = expr.match(/globalThis\.__agyPowertoolsReceive\((\d+),JSON\.parse\(([\s\S]+)\),([\s\S]+)\)/);
            if (jsonMatch) {
              replies.push({ rpcId: Number(jsonMatch[1]), reply: JSON.parse(JSON.parse(jsonMatch[2])) });
            } else {
              const match = expr.match(/globalThis\.__agyPowertoolsReceive\?\.\((\d+),([\s\S]+)\)$/);
              if (match) replies.push({ rpcId: Number(match[1]), reply: JSON.parse(match[2]) });
            }
            return { result: { value: true } };
          }
          if (method === 'Runtime.callFunctionOn') {
            const args = Array.isArray(params?.arguments) ? params.arguments.map(a => a?.value) : [];
            if (typeof args[0] === 'number' && typeof args[1] === 'string') {
              replies.push({ rpcId: args[0], reply: JSON.parse(args[1]), instanceId: args[2] });
            }
            return { result: { value: true } };
          }
          return {};
        }
      })
    });
    await stop.ready;
    const emit = async evt => { for (const fn of listeners) await fn(evt); };
    await emit({
      method: 'Runtime.executionContextCreated',
      params: { context: { id: 7, origin: 'https://127.0.0.1:5005', auxData: { isDefault: true, frameId: 'main-frame' } } }
    });

    // Isolated envelope with payload.id and payload.method must NOT overwrite integer rpcId or rpcMethod
    await emit({
      method: 'Runtime.bindingCalled',
      params: {
        name: '__agyPowertoolsHost',
        executionContextId: 7,
        payload: JSON.stringify({
          id: 41,
          method: 'state',
          payload: { id: 'prof_collision', method: 'FAKE', conversationId: 'conv-isolated' }
        })
      }
    });
    assert.deepEqual(parseCalls, ['conv-isolated']);
    const r41 = replies.find(r => r.rpcId === 41);
    assert.ok(r41);
    assert.equal(r41.reply.conversationId, 'conv-isolated');

    // Domain id like thought.profiles.delete({ id: 'prof_abc' }) must still receive a response on integer rpcId (not silently dropped)
    await emit({
      method: 'Runtime.bindingCalled',
      params: {
        name: '__agyPowertoolsHost',
        executionContextId: 7,
        payload: JSON.stringify({
          id: 42,
          method: 'thought.profiles.delete',
          payload: { id: 'prof_abc' }
        })
      }
    });
    const r42 = replies.find(r => r.rpcId === 42);
    assert.ok(r42);
    assert.equal(typeof r42.reply.error, 'string');

    // Backwards compatibility: flat envelope still works
    await emit({
      method: 'Runtime.bindingCalled',
      params: {
        name: '__agyPowertoolsHost',
        executionContextId: 7,
        payload: JSON.stringify({ id: 43, method: 'settings.get' })
      }
    });
    const r43 = replies.find(r => r.rpcId === 43);
    assert.ok(r43);
    assert.equal(typeof r43.reply.enabled, 'boolean');
  } finally {
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('module RPC replies finish before recovery can reload, and chat-flow state survives telemetry removal', { timeout: 10000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-module-rpc-'));
  const portFile = join(root, 'port');
  const settings = createSettingsStore(root);
  writeFileSync(portFile, '12345\n');
  const signer = makeSigner();
  // Stand-in plugins: chat-flow keeps a goal per conversation and reports it through the state hook.
  const chatFlow = pluginBundle(signer, 'chat-flow', '2.0.0', { 'service.mjs': `
const goals = new Map();
export async function registerModule(bus, ctx) {
  bus.registerRpc('chat-flow', 'state', async req => {
    const parsed = ctx.parseSessionData(req.conversationId, { includeSessions: false, strict: true });
    const enriched = await bus.runAsync('state.enrich', { goal: null }, { parsed, conversationId: req.conversationId, execution: req.execution, curSettings: ctx.settings.get() });
    return { ...parsed, goal: enriched?.goal ?? null, settings: ctx.settings.get(), costUsd: 0 };
  });
  bus.registerRpc('chat-flow', 'goal.save', req => { goals.set(req.conversationId, { activeAfterStepIndex: req.currentStepIndex }); return { ok: true }; });
  bus.on('state.enrich', 'chat-flow', (state, { conversationId }) => ({ ...state, goal: goals.get(conversationId) || null }));
  bus.onUnload('chat-flow', () => goals.clear());
}` });
  const others = ['telemetry', 'optics'].map(id => ({ id, version: '2.0.0', bytes: pluginBundle(signer, id, '2.0.0', {}) }));
  const { fetcher } = fakeGithub({ release: release(signer, [...others, { id: 'chat-flow', version: '2.0.0', bytes: chatFlow }]) });
  const registry = createModuleRegistry({
    home: root, pluginRoot: resolve('.'), installedPluginDir: join(root, 'plugin'), dataDir: root,
    settingsStore: settings, defaultSettings: DEFAULT_SETTINGS, syncIntegrations: false,
    pluginsUrl: 'https://github.com/test/agy-max-plugins', fetcher, trustedKeys: signer.keys
  });
  await registry.installMany(['telemetry', 'chat-flow']);
  settings.set({ multiAccount: false });
  const origin = 'https://127.0.0.1:5005';
  const target = { id: 'hub', type: 'page', title: 'Antigravity', url: `${origin}/c/test`, webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/hub' };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => [target] });
  const gate = Promise.withResolvers();
  const responding = Promise.withResolvers();
  const events = [], replies = new Map();
  let stop, emit;
  try {
    stop = startNativeIntegration({
      portFile, dataDir: root, moduleRegistryOverride: registry, discover: async () => [], onStatus() {},
      parseSessionData: conversationId => ({ conversationId, requests: [], turns: [] }),
      connect: async () => ({
        onEvent(fn) { emit = fn; }, socket: { addEventListener() {}, close() {} },
        async send(method, params) {
          if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
          if (method === 'Page.addScriptToEvaluateOnNewDocument') {
            events.push('register renderer');
            return { identifier: 'script' };
          }
          if (method === 'Runtime.callFunctionOn') {
            const [id, payload] = params.arguments.map(arg => arg.value);
            replies.set(id, JSON.parse(payload));
            if (id === 1) { responding.resolve(); await gate.promise; }
            events.push(`reply ${id}`);
            return { result: { value: true } };
          }
          if (method !== 'Runtime.evaluate') return {};
          const expression = params.expression;
          if (expression === 'globalThis') return { result: { objectId: 'test-window' } };
          if (expression.includes('__agyInitialModulesCatalog=')) {
            events.push('evaluate renderer');
          }
          return { result: { value: true } };
        }
      })
    });
    await stop.ready;
    await emit({ method: 'Runtime.executionContextCreated', params: { context: { id: 7, origin, auxData: { isDefault: true, frameId: 'frame' } } } });
    const rpc = (id, method, payload) => emit({ method: 'Runtime.bindingCalled', params: {
      name: '__agyPowertoolsHost', executionContextId: 7, payload: JSON.stringify({ id, method, payload })
    } });

    events.length = 0;
    const uninstall = rpc(1, 'modules.uninstall', { id: 'telemetry', purgeData: true });
    await responding.promise;
    assert.equal(replies.get(1).settings.multiAccount, false);
    await stop.check();
    assert.deepEqual(events, []);

    await rpc(2, 'modules.install', { id: 'optics' });
    assert.equal(replies.get(2).ok, true);
    assert.deepEqual(events, ['reply 2']);
    gate.resolve();
    await uninstall;
    assert.deepEqual(events, ['reply 2', 'reply 1', 'register renderer', 'evaluate renderer']);

    await rpc(3, 'goal.save', { conversationId: 'test', text: 'Run the regression tests', currentStepIndex: 10 });
    await rpc(4, 'state', { conversationId: 'test' });
    assert.equal(replies.get(4).goal.activeAfterStepIndex, 10);
    assert.equal(replies.get(4).costUsd, 0);
    await rpc(5, 'modules.uninstall', { id: 'chat-flow' });
    await rpc(6, 'state', { conversationId: 'test' });
    assert.match(replies.get(6).error, /不支持/);
  } finally {
    gate.resolve();
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(root, { recursive: true, force: true });
  }
});

test('NO_PROXY retains existing bypasses and adds both IPv6 spellings', () => {
  const env = { no_proxy: 'example.test, LOCALHOST, [::1]' };
  ensureLoopbackNoProxyEnv(env);
  assert.equal(env.NO_PROXY, 'example.test,LOCALHOST,[::1],127.0.0.1,::1');
  ensureLoopbackNoProxyEnv(env);
  assert.equal(env.no_proxy, env.NO_PROXY);
  assert.equal(env.no_proxy.split(',').length, 5);
});

test('native boot gives up after 150 retries and exposes missing bindings for another attempt', () => {
  const origin = 'https://127.0.0.1:5000';
  const callbacks = [], errors = [];
  const window = {};
  window.top = window;
  const context = vm.createContext({
    window, location: { origin }, document: { head: {}, body: {}, getElementById: () => null },
    setTimeout(fn, ms) { assert.equal(ms, 100); callbacks.push(fn); },
    console: { error: value => errors.push(value) }
  });
  const script = new vm.Script(nativeSource(origin));
  script.runInContext(context);
  assert.equal(context.__agyNativeBootPending, true);
  for (let i = 0; i < 150; i++) callbacks.shift()();
  assert.equal(callbacks.length, 0);
  assert.equal(context.__agyNativeBootPending, undefined);
  assert.match(context.__agyCompatibilityError, /ReactDOM\.createRoot, createFileRoute, DOM #root/);
  assert.deepEqual(errors, [context.__agyCompatibilityError]);
  script.runInContext(context);
  assert.equal(context.__agyNativeBootPending, true);
  assert.equal(callbacks.length, 1);
});

test('native build hash includes helpers and bindings while ignoring window data', () => {
  const origin = 'https://127.0.0.1:5000';
  const hash = (...args) => nativeSource(...args).match(/__agyNativeBuildHash="([0-9a-f]+)"/)[1];
  const initial = hash(origin);
  const originalRead = fs.readFileSync;
  let changedFile;
  try {
    fs.readFileSync = (file, ...args) => {
      const data = originalRead(file, ...args);
      return String(file).endsWith(changedFile) ? data + '\n// changed fixture' : data;
    };
    syncBuiltinESMExports();
    for (changedFile of ['native-bindings.js', 'client-bus.js', 'native-ui.js', 'logo.svg']) {
      assert.notEqual(hash(origin), initial, changedFile);
    }
  } finally {
    fs.readFileSync = originalRead;
    syncBuiltinESMExports();
  }
  assert.equal(hash('https://localhost:6000', ['NewNativeName'], { initialGlobals: { __agyInitialPriorityState: { open: true } } }), initial);
  const withGlobals = nativeSource(origin, [], { initialGlobals: { __agyInitialPriorityState: { open: true }, 'bad-name': 1 } });
  assert.ok(withGlobals.includes('globalThis.__agyInitialPriorityState={"open":true};'));
  assert.ok(!withGlobals.includes('bad-name'), 'only plain identifiers are injected as globals');
});

test('mounts a healthy window while another initializes, closes failed sockets, and retains partial diagnostics', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-cdp-windows-'));
  const portFile = join(dir, 'port');
  writeFileSync(portFile, '12345\n');
  const originalFetch = globalThis.fetch;
  let targets = ['slow', 'fast'].map(id => ({
    id, type: 'page', title: 'Antigravity', url: 'https://127.0.0.1:5000/c/a',
    webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/' + id
  }));
  globalThis.fetch = async () => ({ json: async () => targets });
  const version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const slow = Promise.withResolvers();
  const fast = Promise.withResolvers();
  let fastMounted = false, closed = 0, stop, timeout;
  try {
    stop = startNativeIntegration({
      portFile, dataDir: join(dir, 'data'), onStatus() {}, discover: async () => [], wsl: false,
      connect: async endpoint => ({
        onEvent() {},
        socket: { addEventListener() {}, close() { if (endpoint.endsWith('/slow')) closed++; } },
        async send(method, params) {
          if (endpoint.endsWith('/slow')) {
            assert.equal(method, 'Page.getFrameTree');
            await slow.promise;
            throw new Error('Page.getFrameTree failed');
          }
          if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
          if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'new-document' };
          if (params?.expression?.startsWith('if(location.origin')) {
            fastMounted = true;
            fast.resolve();
          }
          return { result: { value: { version, healthy: true, mounted: 1 } } };
        }
      })
    });
    await Promise.race([fast.promise, new Promise(resolve => { timeout = setTimeout(resolve, 1000); })]);
    assert.ok(fastMounted, 'fast window must finish while the first window is blocked');
    slow.resolve();
    await stop.ready;
    assert.equal(closed, 1);
    const status = await stop.health();
    assert.equal(status.healthy, true);
    assert.equal(status.portReachable, true);
    assert.equal(status.matchedTargets, 2);
    assert.equal(status.mountedCount, 1);
    assert.equal(status.failedCount, 1);
    assert.equal(status.firstError, 'Page.getFrameTree failed');

    targets = [];
    await stop.check();
    const waiting = await stop.health();
    assert.equal(waiting.portReachable, true);
    assert.equal(waiting.matchedTargets, 0);
    assert.equal(waiting.failedCount, 0);
    assert.equal(waiting.firstError, '');
  } finally {
    clearTimeout(timeout);
    slow.resolve();
    await stop?.ready;
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CDP discovery and real WebSocket upgrades bypass NODE_USE_ENV_PROXY and HTTP_PROXY', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-cdp-proxy-'));
  const portFile = join(dir, 'DevToolsActivePort');
  let cdpHits = 0, upgradeHits = 0, trapProxyHits = 0;
  const upgradedSockets = new Set();
  const cdpServer = createServer((req, res) => {
    if (req.url === '/json/list') {
      cdpHits++;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('[]');
      return;
    }
    res.writeHead(404);
    res.end();
  });
  cdpServer.on('upgrade', (req, socket) => {
    upgradeHits++;
    assert.equal(req.url, '/devtools/page/test');
    const accept = createHash('sha1')
      .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    upgradedSockets.add(socket);
    socket.once('close', () => upgradedSockets.delete(socket));
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    socket.once('data', () => socket.end(Buffer.from([0x88, 0])));
  });
  const proxyServer = createServer();
  proxyServer.on('connection', socket => {
    trapProxyHits++;
    socket.destroy();
  });
  try {
    await new Promise(r => cdpServer.listen(0, '127.0.0.1', r));
    await new Promise(r => proxyServer.listen(0, '127.0.0.1', r));
    writeFileSync(portFile, `${cdpServer.address().port}\n/devtools/browser/test\n`, 'utf8');
    const modUrl = pathToFileURL(resolve('lib/native-host.mjs')).href;
    const script = `import { connectCdp, startNativeIntegration } from ${JSON.stringify(modUrl)};
      let ready = false;
      const stop = startNativeIntegration({
        portFile: ${JSON.stringify(portFile)},
        parseSessionData: () => ({}),
        onStatus: () => {},
        onDebugPortReady: () => { ready = true; }
      });
      await stop.ready;
      await stop();
      if (!ready) throw new Error('debug port not reached');
      process.env.NO_PROXY = process.env.no_proxy = '';
      const cdp = await connectCdp('ws://127.0.0.1:${cdpServer.address().port}/devtools/page/test');
      cdp.socket.close();
      await new Promise(resolve => cdp.socket.addEventListener('close', resolve, { once: true }));`;
    await new Promise((resolveDone, reject) => {
      const env = {
        ...process.env,
        NODE_USE_ENV_PROXY: '1',
        HTTP_PROXY: `http://127.0.0.1:${proxyServer.address().port}`,
        http_proxy: `http://127.0.0.1:${proxyServer.address().port}`,
        NO_PROXY: '',
        no_proxy: ''
      };
      const child = spawn(process.execPath, ['--input-type=module', '-e', script], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', c => { stderr += c; });
      child.once('error', reject);
      child.once('exit', code => code === 0 ? resolveDone() : reject(new Error(stderr || `exit ${code}`)));
    });
    assert.equal(trapProxyHits, 0, 'local CDP discovery and upgrade must never traverse HTTP_PROXY');
    assert.equal(cdpHits, 1);
    assert.equal(upgradeHits, 1);
  } finally {
    for (const socket of upgradedSockets) socket.destroy();
    await new Promise(r => cdpServer.close(r));
    await new Promise(r => proxyServer.close(r));
    rmSync(dir, { recursive: true, force: true });
  }
});

// A fixture plugin classifies the window as remote, the way the SSH host plugin does in production.
function remoteClassifyFixture(dir, enabled) {
  if (!enabled) return null;
  const pluginDir = join(dir, 'remote-test-plugin');
  fs.mkdirSync(pluginDir, { recursive: true });
  writeFileSync(join(pluginDir, 'module.json'), JSON.stringify({ id: 'remote-test', version: '1.0.0', coreApi: 4, serverEntry: './service.mjs' }));
  writeFileSync(join(pluginDir, 'service.mjs'), `
export function registerModule(bus) {
  bus.on('window.classify', 'remote-test', async (current, { evaluate }) => {
    const remote = await evaluate('window.__testRemote').catch(() => null);
    return remote ? { kind: 'ssh', host: 'box', remote: true } : current;
  });
}
`);
  return {
    ensureInitialized() { return { installed: ['remote-test'] }; }, syncIntegrations() {}, activeIds: () => ['remote-test'], isActive: id => id === 'remote-test',
    moduleDir: id => id === 'remote-test' ? pluginDir : '', moduleManifest: () => null, listModules: () => [{ id: 'remote-test', active: true }]
  };
}

function startUnwrapWindow(dir, { failReloads = 0, ssh = false, wrappedReloads = 0 } = {}) {
  const portFile = join(dir, 'port');
  writeFileSync(portFile, '12345\n');
  const target = {
    id: 'win-239', type: 'page', title: 'Antigravity',
    url: 'https://127.0.0.1:5000/c/a', webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/win-239'
  };
  globalThis.fetch = async () => ({ json: async () => [target] });
  const page = { reloads: [], unwrapped: false, compatErr: 'Antigravity compatibility: HC (missing); IC (missing)', bootPending: false };
  const stop = startNativeIntegration({
    portFile, dataDir: join(dir, 'data'), onStatus() {}, discover: async () => ['kS'], wsl: false,
    moduleRegistryOverride: remoteClassifyFixture(dir, ssh),
    connect: async () => ({
      onEvent() {},
      socket: { addEventListener() {}, close() {} },
      async send(method, params) {
        if (method === 'Fetch.enable') return {};
        if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
        if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'new-doc' };
        if (method === 'Page.reload') {
          page.reloads.push(params);
          if (page.reloads.length <= failReloads) throw new Error('Page.reload timed out');
          if (page.reloads.length <= failReloads + wrappedReloads) {
            // The reload served a bundle the patcher never saw: still wrapped.
            page.compatErr = 'Antigravity compatibility: HC (missing); IC (missing)';
            page.bootPending = false;
            return {};
          }
          // Simulate unwrapped reload still missing a hypothetical future symbol so we verify no infinite reload loop
          page.unwrapped = true;
          page.bootPending = false;
          page.compatErr = 'Antigravity compatibility: FutureWidget (missing)';
          return {};
        }
        if (method === 'Runtime.evaluate') {
          const expr = String(params?.expression || '');
          if (expr.includes('clientVersion:navigator.userAgent')) {
            return { result: { value: { version: '1.4.7', healthy: false, mounted: 0, compatibilityError: page.compatErr, bootPending: page.bootPending, clientVersion: '2.39.0' } } };
          }
          if (expr === 'window.__testRemote') {
            return { result: { value: ssh } };
          }
          if (expr.includes('navigator.userAgent')) {
            return { result: { value: { ua: 'Mozilla/5.0 Antigravity/2.39.0', isHub: true, title: 'Antigravity' } } };
          }
          if (expr.includes('__agyWorkbenchUnwrapped')) {
            if (page.compatErr.startsWith('Antigravity compatibility:') && !page.unwrapped) {
              const previous = page.compatErr;
              page.compatErr = '';
              page.bootPending = true;
              return { result: { value: previous } };
            }
            return { result: { value: '' } };
          }
          const restored = expr.match(/^globalThis\.__agyCompatibilityError=("(?:[^"\\]|\\.)*");delete globalThis\.__agyNativeBootPending;$/);
          if (restored) {
            page.compatErr = JSON.parse(restored[1]);
            page.bootPending = false;
          }
          return { result: { value: true } };
        }
        return {};
      }
    })
  });
  return { stop, page };
}

test('2.39+ IIFE-isolated window reloads once with ignoreCache to unwrap /main.js and never loops on genuine symbol mismatch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-239-unwrap-'));
  const originalFetch = globalThis.fetch;
  let stop;
  try {
    const started = startUnwrapWindow(dir);
    stop = started.stop;
    await stop.ready;
    assert.deepEqual(started.page.reloads, [{ ignoreCache: true }], 'should trigger one cache-bypassing reload when /main.js ran wrapped before Fetch attached');
    await stop.check();
    assert.equal(started.page.reloads.length, 1, 'must never reload a second time for the same window and origin');
    const health = await stop.health();
    assert.equal(health.compatibilityError, 'Antigravity compatibility: FutureWidget (missing)');
  } finally {
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an SSH window revalidates its cached bundle first and bypasses the cache only if it stays wrapped', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-239-unwrap-ssh-'));
  const originalFetch = globalThis.fetch;
  let stop;
  try {
    const started = startUnwrapWindow(dir, { ssh: true, wrappedReloads: 1 });
    stop = started.stop;
    await stop.ready;
    assert.deepEqual(started.page.reloads, [{ ignoreCache: false }]);
    await stop.check();
    assert.deepEqual(started.page.reloads, [{ ignoreCache: false }, { ignoreCache: true }]);
    await stop.check();
    assert.equal(started.page.reloads.length, 2, 'never more than two reloads for one SSH window');
  } finally {
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a failed 2.39+ unwrap reload keeps the diagnostic and is retried later', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-239-unwrap-fail-'));
  const originalFetch = globalThis.fetch;
  let stop;
  try {
    const started = startUnwrapWindow(dir, { failReloads: 1 });
    stop = started.stop;
    await stop.ready;
    assert.equal(started.page.reloads.length, 1);
    assert.equal(started.page.compatErr, 'Antigravity compatibility: HC (missing); IC (missing)', 'the diagnostic comes back after a failed reload');
    assert.equal(started.page.bootPending, false, 'the window is not left stuck in starting');
    await stop.check({ force: true });
    assert.equal(started.page.reloads.length, 2, 'a later check retries the reload');
    assert.equal(started.page.unwrapped, true);
  } finally {
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a plugin update that fails to start rolls back, and uninstall stops the plugin before its own uninstall step', { timeout: 10000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-plugin-rollback-'));
  const portFile = join(root, 'port');
  writeFileSync(portFile, '12345\n');
  const signer = makeSigner();
  const service = (version, broken = false) => `
export async function registerModule(bus) {
  ${broken ? "throw new Error('broken build');" : ''}
  bus.registerRpc('optics', 'optics.version', () => ({ version: ${JSON.stringify(version)} }));
  bus.onUnload('optics', () => { globalThis.__agyTestOpticsUnloads = (globalThis.__agyTestOpticsUnloads || 0) + 1; });
}
export async function uninstallModule() { globalThis.__agyTestOpticsUninstallSaw = globalThis.__agyTestOpticsUnloads || 0; }`;
  const settingsFile = { 'settings.mjs': 'export const PLUGIN_SETTINGS = { defaults: { opticsTestKnob: true } };' };
  const gh = { release: release(signer, [{ id: 'optics', version: '2.0.0', bytes: pluginBundle(signer, 'optics', '2.0.0', { 'service.mjs': service('2.0.0'), ...settingsFile }, { manifest: { settingsSchema: './settings.mjs' } }) }]) };
  const { fetcher } = fakeGithub(gh);
  let stop;
  const registry = createModuleRegistry({
    home: root, pluginRoot: resolve('.'), installedPluginDir: join(root, 'plugin'), dataDir: root,
    settingsStore: createSettingsStore(root), defaultSettings: DEFAULT_SETTINGS, syncIntegrations: false,
    pluginsUrl: 'https://github.com/test/agy-max-plugins', fetcher, trustedKeys: signer.keys,
    stopModule: (id, options) => stop.stopModule(id, options)
  });
  await registry.installModule('optics');
  const goodDir = registry.moduleDir('optics');
  gh.release = release(signer, [{ id: 'optics', version: '2.1.0', bytes: pluginBundle(signer, 'optics', '2.1.0', { 'service.mjs': service('2.1.0', true) }) }], { publishedAt: '2026-12-14T00:00:00.000Z' });
  await registry.updateModule('optics');
  assert.notEqual(registry.moduleDir('optics'), goodDir);

  const origin = 'https://127.0.0.1:5007';
  const target = { id: 'hub', type: 'page', title: 'Antigravity', url: `${origin}/c/test`, webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/hub' };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => [target] });
  const replies = new Map();
  let emit;
  try {
    stop = startNativeIntegration({
      portFile, dataDir: root, moduleRegistryOverride: registry, discover: async () => [], onStatus() {},
      parseSessionData: conversationId => ({ conversationId, requests: [], turns: [] }),
      connect: async () => ({
        onEvent(fn) { emit = fn; }, socket: { addEventListener() {}, close() {} },
        async send(method, params) {
          if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
          if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script' };
          if (method === 'Runtime.callFunctionOn') {
            const [id, payload] = params.arguments.map(arg => arg.value);
            replies.set(id, JSON.parse(payload));
            return { result: { value: true } };
          }
          if (method === 'Runtime.evaluate' && params.expression === 'globalThis') return { result: { objectId: 'win' } };
          return { result: { value: true } };
        }
      })
    });
    await stop.ready;
    await emit({ method: 'Runtime.executionContextCreated', params: { context: { id: 7, origin, auxData: { isDefault: true, frameId: 'frame' } } } });
    const rpc = (id, method, payload = {}) => emit({ method: 'Runtime.bindingCalled', params: {
      name: '__agyPowertoolsHost', executionContextId: 7, payload: JSON.stringify({ id, method, payload })
    } });
    await rpc(1, 'optics.version');
    assert.equal(replies.get(1).version, '2.0.0');
    assert.equal(registry.moduleDir('optics'), goodDir);
    assert.equal(createSettingsStore(root).get().opticsTestKnob, true, 'the loaded plugin brought its own setting');

    globalThis.__agyTestOpticsUnloads = 0;
    await rpc(2, 'modules.uninstall', { id: 'optics' });
    assert.equal(replies.get(2).ok, true);
    assert.equal(globalThis.__agyTestOpticsUninstallSaw, 1, 'the service was unloaded before its uninstall step ran');
    assert.equal(existsSync(join(root, 'modules', 'optics')), false);
    await rpc(3, 'optics.version');
    assert.match(replies.get(3).error, /不支持/);
    assert.equal(Object.hasOwn(createSettingsStore(root).get(), 'opticsTestKnob'), false, 'and took it away on uninstall');
  } finally {
    await stop?.();
    globalThis.fetch = originalFetch;
    delete globalThis.__agyTestOpticsUnloads;
    delete globalThis.__agyTestOpticsUninstallSaw;
    rmSync(root, { recursive: true, force: true });
  }
});

test('a background plugin repair that fails is retried after ten minutes, and not again once it succeeds', { timeout: 10000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-plugin-repair-retry-'));
  const portFile = join(root, 'port');
  writeFileSync(portFile, '12345\n');
  const origin = 'https://127.0.0.1:5008';
  const target = { id: 'hub', type: 'page', title: 'Antigravity', url: `${origin}/c/test`, webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/hub' };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => [target] });
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const outcomes = [[{ id: 'chat-flow', ok: false, error: 'This operation was aborted' }], [{ id: 'chat-flow', ok: true }]];
  let repairs = 0, emit, stop;
  const registry = {
    ensureInitialized: () => ({ installed: [] }), syncIntegrations() {}, activeIds: () => [], isActive: () => false,
    moduleDir: () => '', moduleManifest: () => null, listModules: () => [],
    repairSelected: async () => outcomes[repairs++] || []
  };
  const settle = () => new Promise(r => setImmediate(r));
  try {
    stop = startNativeIntegration({
      portFile, dataDir: root, moduleRegistryOverride: registry, discover: async () => [], onStatus() {},
      parseSessionData: conversationId => ({ conversationId, requests: [], turns: [] }),
      connect: async () => ({
        onEvent(fn) { emit = fn; }, socket: { addEventListener() {}, close() {} },
        async send(method, params) {
          if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
          if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script' };
          if (method === 'Runtime.evaluate' && params.expression === 'globalThis') return { result: { objectId: 'win' } };
          return { result: { value: true } };
        }
      })
    });
    await stop.ready;
    await emit({ method: 'Runtime.executionContextCreated', params: { context: { id: 7, origin, auxData: { isDefault: true, frameId: 'frame' } } } });
    const rpc = id => emit({ method: 'Runtime.bindingCalled', params: { name: '__agyPowertoolsHost', executionContextId: 7, payload: JSON.stringify({ id, method: 'modules.list', payload: {} }) } });
    await settle();
    assert.equal(repairs, 1);
    await rpc(1); await settle();
    assert.equal(repairs, 1, 'no retry right away');
    mock.timers.tick(10 * 60 * 1000 + 1);
    await rpc(2); await settle();
    assert.equal(repairs, 2, 'retried after ten minutes');
    mock.timers.tick(60 * 60 * 1000);
    await rpc(3); await settle();
    assert.equal(repairs, 2, 'nothing left to repair');
  } finally {
    mock.timers.reset();
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(root, { recursive: true, force: true });
  }
});

test('pluginContext keeps ctx.remote live when the remote provider loads after consumers or reloads', { timeout: 10000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-plugin-remote-live-'));
  const portFile = join(root, 'port');
  writeFileSync(portFile, '12345\n');
  const consumerDir = join(root, 'consumer');
  const providerV1Dir = join(root, 'provider-v1');
  const providerV2Dir = join(root, 'provider-v2');
  for (const dir of [consumerDir, providerV1Dir, providerV2Dir]) fs.mkdirSync(dir, { recursive: true });
  writeFileSync(join(consumerDir, 'module.json'), JSON.stringify({ id: 'consumer', version: '1.0.0', coreApi: 4, order: 10, serverEntry: './service.mjs' }));
  writeFileSync(join(consumerDir, 'service.mjs'), `
export function registerModule(scope, ctx) {
  scope.registerRpc('consumer', 'consumer.remoteTag', async () => {
    if (!ctx.remote) return { hasRemote: false, tag: '' };
    return { hasRemote: true, tag: await ctx.remote.tag() };
  });
}
`);
  const writeProvider = (dir, label) => {
    writeFileSync(join(dir, 'module.json'), JSON.stringify({ id: 'provider', version: label, coreApi: 4, order: 80, serverEntry: './service.mjs' }));
    writeFileSync(join(dir, 'service.mjs'), `
export function registerModule(scope, ctx) {
  let closed = false;
  ctx.provide('remote', {
    async tag() {
      if (closed) throw new Error('SSH 远端桥接已关闭');
      return ${JSON.stringify(label)};
    }
  });
  scope.onUnload('provider', () => { closed = true; });
}
`);
  };
  writeProvider(providerV1Dir, '1.0.0');
  writeProvider(providerV2Dir, '2.0.0');

  let providerDir = providerV1Dir;
  let providerActive = true;
  const registry = {
    ensureInitialized: () => ({ installed: providerActive ? ['consumer', 'provider'] : ['consumer'] }),
    syncIntegrations() {},
    activeIds: () => (providerActive ? ['consumer', 'provider'] : ['consumer']),
    isActive: id => id === 'consumer' || (providerActive && id === 'provider'),
    moduleDir: id => (id === 'consumer' ? consumerDir : (providerActive && id === 'provider' ? providerDir : '')),
    moduleManifest: () => null,
    listModules: () => []
  };

  const origin = 'https://127.0.0.1:5009';
  const target = { id: 'hub', type: 'page', title: 'Antigravity', url: `${origin}/c/test`, webSocketDebuggerUrl: 'ws://127.0.0.1:12345/devtools/page/hub' };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => [target] });
  const replies = new Map();
  let emit, stop;
  try {
    stop = startNativeIntegration({
      portFile, dataDir: root, moduleRegistryOverride: registry, discover: async () => [], onStatus() {},
      parseSessionData: conversationId => ({ conversationId, requests: [], turns: [] }),
      connect: async () => ({
        onEvent(fn) { emit = fn; }, socket: { addEventListener() {}, close() {} },
        async send(method, params) {
          if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
          if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script' };
          if (method === 'Runtime.callFunctionOn') {
            const [id, payload] = params.arguments.map(arg => arg.value);
            replies.set(id, JSON.parse(payload));
            return { result: { value: true } };
          }
          if (method === 'Runtime.evaluate' && params.expression === 'globalThis') return { result: { objectId: 'win' } };
          return { result: { value: true } };
        }
      })
    });
    await stop.ready;
    await emit({ method: 'Runtime.executionContextCreated', params: { context: { id: 7, origin, auxData: { isDefault: true, frameId: 'frame' } } } });
    const rpc = (id, method, payload = {}) => emit({ method: 'Runtime.bindingCalled', params: {
      name: '__agyPowertoolsHost', executionContextId: 7, payload: JSON.stringify({ id, method, payload })
    } });

    // consumer (order 10) loaded before provider (order 80), yet still sees the live remote bridge.
    await rpc(1, 'consumer.remoteTag');
    assert.deepEqual(replies.get(1), { hasRemote: true, tag: '1.0.0' });

    // Reloading provider closes v1 and publishes v2; consumer must read v2 instead of hitting the closed v1 bridge.
    providerDir = providerV2Dir;
    await rpc(2, 'consumer.remoteTag');
    assert.deepEqual(replies.get(2), { hasRemote: true, tag: '2.0.0' });

    // Unloading provider clears ctx.remote cleanly instead of leaving a closed bridge behind.
    providerActive = false;
    await rpc(3, 'consumer.remoteTag');
    assert.deepEqual(replies.get(3), { hasRemote: false, tag: '' });
  } finally {
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(root, { recursive: true, force: true });
  }
});
