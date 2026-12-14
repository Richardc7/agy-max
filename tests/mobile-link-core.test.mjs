import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { createHookBus } from '../packages/core/hook-bus.mjs';
import { createSettingsStore, DEFAULT_SETTINGS, registerPluginSettings } from '../lib/settings.mjs';
import { nativeSource } from '../lib/native-host.mjs';
import { createPairingManager } from '../lib/mobile-link/pairing.mjs';
import { createFileBridge } from '../lib/mobile-link/file-bridge.mjs';
import { createSessionBridge, extractReplySuggestions, stepsToChatItems } from '../lib/mobile-link/session-bridge.mjs';
import { createMobileLinkController, registerModule as registerMobileLink } from '../lib/mobile-link/service.mjs';
import { PLUGIN_SETTINGS as MOBILE_LINK_SETTINGS } from '../lib/mobile-link/settings.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('built-in mobile-link persists pairing and temp files strictly under module_data/mobile-link and migrates legacy file', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mobile-core-'));
  try {
    // 1. Fresh pairing writes strictly to module_data/mobile-link/mobile-link.json
    const p1 = createPairingManager({ dataDir });
    p1.load();
    assert.equal(existsSync(join(dataDir, 'mobile-link.json')), false);
    assert.equal(existsSync(join(dataDir, 'module_data', 'mobile-link', 'mobile-link.json')), false);
    p1.ensurePersisted();
    const targetPath = join(dataDir, 'module_data', 'mobile-link', 'mobile-link.json');
    assert.equal(existsSync(targetPath), true);
    assert.equal(existsSync(join(dataDir, 'mobile-link.json')), false, 'must not pollute root dataDir');
    if (process.platform !== 'win32') {
      assert.equal(statSync(targetPath).mode & 0o777, 0o600);
    }
    const id1 = p1.getIdentity().id;
    p1.dispose();

    // 2. Legacy dataDir/mobile-link.json migrates smoothly when new path is absent
    const legacyDir = mkdtempSync(join(tmpdir(), 'agy-mobile-legacy-'));
    try {
      const legacyPayload = readFileSync(targetPath, 'utf8');
      writeFileSync(join(legacyDir, 'mobile-link.json'), legacyPayload, { mode: 0o600 });
      const p2 = createPairingManager({ dataDir: legacyDir });
      p2.load();
      assert.equal(p2.getIdentity().id, id1, 'identity recovered from legacy root file');
      p2.updateConfig({ mobileLinkDeviceName: 'Migrated Mac' });
      assert.equal(existsSync(join(legacyDir, 'module_data', 'mobile-link', 'mobile-link.json')), true);
      p2.dispose();
    } finally {
      rmSync(legacyDir, { recursive: true, force: true });
    }

    // 3. File bridge uses module_data/mobile-link/uploads and downloads-tmp and writes private 0600 uploads
    const fb = createFileBridge({ dataDir, getProjectRoute: () => null });
    assert.equal(fb.uploadBaseDir, join(dataDir, 'module_data', 'mobile-link', 'uploads'));
    assert.equal(fb.downloadTmpBaseDir, join(dataDir, 'module_data', 'mobile-link', 'downloads-tmp'));
    const up = await fb.upload({ name: 'note.txt', data: Buffer.from('hello').toString('base64') });
    assert.equal(existsSync(up.path), true);
    assert.ok(up.path.startsWith(join(dataDir, 'module_data', 'mobile-link', 'uploads')));
    if (process.platform !== 'win32') {
      assert.equal(statSync(up.path).mode & 0o777, 0o600);
    }
    fb.dispose();

    // 4. Linear-time legacy reply_suggestion parser handles valid blocks and ReDoS inputs safely
    const parsed = extractReplySuggestions('Done.\n<reply_suggestion>Run tests</reply_suggestion>\n<reply_suggestion>Ship it</reply_suggestion>\n');
    assert.equal(parsed.text, 'Done.');
    assert.deepEqual(parsed.suggest, ['Run tests', 'Ship it']);
    const t0 = Date.now();
    const adversarial = '<reply_suggestion>' + '</reply_suggestion><reply_suggestion>'.repeat(2000) + 'tail';
    const advRes = extractReplySuggestions(adversarial);
    assert.ok(Date.now() - t0 < 200, 'linear parser must not backtrack on adversarial reply_suggestion input');
    assert.equal(advRes.suggest.length, 0);
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('built-in mobile-link service registers core RPCs on HookBus and works with zero external plugins', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mobile-svc-'));
  const releaseSettings = registerPluginSettings(MOBILE_LINK_SETTINGS);
  const bus = createHookBus();
  try {
    const settings = createSettingsStore(dataDir);
    const controller = await registerMobileLink(bus, {
      dataDir,
      home: dataDir,
      pluginRoot: REPO_ROOT,
      settings,
      hubWindows: { list: () => [], evalIn: async () => null }
    });
    const res = await bus.dispatchRpc('mobileLink.getState', { method: 'mobileLink.getState' });
    assert.equal(res.handled, true);
    assert.equal(res.reply.ok, true);
    assert.equal(res.reply.enabled, false);
    assert.equal(res.reply.status, 'off');
    assert.equal(res.reply.directPort, 47200);

    const updated = await bus.dispatchRpc('mobileLink.setConfig', {
      method: 'mobileLink.setConfig',
      deviceName: 'Core Mac',
      directPort: 47255
    });
    assert.equal(updated.handled, true);
    assert.equal(updated.reply.deviceName, 'Core Mac');
    assert.equal(updated.reply.directPort, 47255);
    assert.equal(settings.get().mobileLinkDeviceName, 'Core Mac');
    assert.equal(settings.get().mobileLinkDirectPort, 47255);

    await controller.dispose();
    await bus.clear();
  } finally {
    releaseSettings();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('built-in mobile-link bridgeCtx reads ctx.remote dynamically after remote bridge loads or reloads', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-mobile-remote-live-'));
  const releaseSettings = registerPluginSettings(MOBILE_LINK_SETTINGS);
  const bus = createHookBus();
  let currentRemote = null;
  let capturedCtx = null;
  try {
    const settings = createSettingsStore(dataDir);
    const controller = await createMobileLinkController({
      bus,
      ctx: {
        dataDir,
        home: dataDir,
        pluginRoot: REPO_ROOT,
        settings,
        hubWindows: { list: () => [], evalIn: async () => null },
        get remote() { return currentRemote; }
      },
      deps: {
        createSessionBridge: ({ ctx }) => {
          capturedCtx = ctx;
          return { start() {}, dispose() {}, attachPeer() {}, detachPeer() {}, getSnapshot: () => ({ projects: [], sessions: [] }) };
        }
      }
    });
    assert.equal(capturedCtx.remote, null);
    const bridgeV1 = { id: 'v1' };
    currentRemote = bridgeV1;
    assert.equal(capturedCtx.remote, bridgeV1);
    const bridgeV2 = { id: 'v2' };
    currentRemote = bridgeV2;
    assert.equal(capturedCtx.remote, bridgeV2);
    await controller.dispose();
    await bus.clear();
  } finally {
    releaseSettings();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('built-in mobile-client and mobile-link UI run cleanly on API 4 core without any external plugins', async () => {
  const src = nativeSource('https://127.0.0.1:5000', [], { activeModules: [], initialSettings: DEFAULT_SETTINGS });
  assert.doesNotThrow(() => new vm.Script(src));
  assert.ok(src.includes('__agyCreateMobileAdapter'), 'built-in mobile-client.js is bundled in core');
  assert.ok(src.includes('__agyCreateMobileLink'), 'built-in mobile-link.js is bundled in core');

  const registeredControllers = [];
  const svc = {
    forkConversation: async () => ({}),
    deleteAgentMessage: async () => ({})
  };
  const fakeStore = {
    getState: () => ({
      sidebarProjects: { projects: [{ id: 'p1', name: 'demo', folderUris: ['file:///tmp/demo'] }] },
      trajectorySummaries: { summaries: {} }
    }),
    dispatch: () => {}
  };
  const rootEl = {
    '__reactFiber$1': {
      tag: 10,
      memoizedProps: { value: svc },
      return: { tag: 10, memoizedProps: { value: { store: fakeStore } }, return: null }
    }
  };
  const ctx = vm.createContext({
    document: { querySelector: () => rootEl, querySelectorAll: () => [] },
    location: { pathname: '/' },
    __agyModuleBus: {
      registerController: (...args) => registeredControllers.push(args)
    }
  });
  vm.runInContext(readFileSync(join(REPO_ROOT, 'lib', 'native-client.js'), 'utf8'), ctx);
  vm.runInContext(readFileSync(join(REPO_ROOT, 'lib', 'mobile-link', 'mobile-client.js'), 'utf8'), ctx);
  vm.runInContext(readFileSync(join(REPO_ROOT, 'lib', 'mobile-link', 'mobile-link.js'), 'utf8'), ctx);

  // Built-in mobile-link must NOT register as a plugin settings drawer controller
  assert.equal(registeredControllers.length, 0, 'mobile-link is built-in core, not a plugin controller');
  assert.ok(ctx.__agyMobileAdapter && ctx.__agyMobileAdapter.active);

  // Calling optional-plugin features degrades cleanly without TypeError
  const ctxChoice = await ctx.__agyMobileAdapter.mobileChoose('cid-1', 'context', '500000');
  assert.equal(ctxChoice.ok, false);
  assert.equal(ctxChoice.unsupported, true);

  // Queue management uses core kit lock safely
  const qBusyLock = ctx.__agyNativeAdapter.kit.acquireConversationLock('cid-q');
  const busyRes = await ctx.__agyMobileAdapter.mobileManageQueue('cid-q', 'cancelQueued', { id: 'm1' });
  assert.equal(busyRes.ok, false);
  assert.equal(busyRes.busy, true);
  qBusyLock();

  // Standalone top-level tab renderer works cleanly
  const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat() });
  const R = { createElement: h, Fragment: Symbol.for('react.fragment') };
  const ctrl = ctx.__agyCreateMobileLink({
    request: async () => ({ ok: true, enabled: false, status: 'off', phones: [] }),
    options: () => ({ language: 'zh-CN' }),
    uiText: zh => zh
  });
  const node = ctrl.renderTabPanel({
    R,
    h,
    t: s => s,
    text: zh => zh,
    Select: p => h('div', p),
    UP: p => h('div', p),
    TP: p => h('div', p),
    Uy: p => h('button', p, p.children),
    XP: p => h('input', p),
    options: { language: 'zh-CN' }
  });
  assert.equal(node?.props?.['data-testid'], 'agy-mobile-link-settings');

  ctrl.dispose();
  ctx.__agyMobileAdapter.dispose();
  ctx.__agyNativeAdapter.dispose();
});

test('completed subagents are never hoisted or pinned to session tail while running subagents stay visible', async () => {
  // 1. Compacted-out subagents (no in-place swarm(add) step): only running ones append to tail
  const compactedSteps = [
    { stepIndex: 10, type: 'user', text: 'Latest question', status: 'done' },
    { stepIndex: 11, type: 'assistant', text: 'Latest answer', status: 'done' }
  ];
  const subagents = [
    { id: 'sub-old-done', name: 'transport', status: 'done', startedAtMs: 1_780_000_000_000, toolCount: 241 },
    { id: 'sub-old-err', name: 'bridge', status: 'error', startedAtMs: 1_780_000_001_000, toolCount: 12 },
    { id: 'sub-active', name: 'verifier', status: 'running', startedAtMs: 1_780_000_002_000, toolCount: 3 }
  ];
  const itemsCompacted = stepsToChatItems(compactedSteps, { subagents, live: false });
  const tailAgentIds = itemsCompacted.filter(it => it.t === 'agent').map(it => it.id);
  assert.deepEqual(tailAgentIds, ['sub-active'], 'only running compacted-out subagent should append to tail');

  // 2. In-place completed subagent inside current steps still renders at its timeline position
  const inPlaceSteps = [
    { stepIndex: 0, type: 'user', text: 'Start swarm', status: 'done' },
    { stepIndex: 1, type: 'tool', toolName: 'swarm', status: 'done', args: { action: 'add', name: 'transport' }, result: 'added transport' },
    { stepIndex: 2, type: 'assistant', text: 'All done', status: 'done' }
  ];
  const itemsInPlace = stepsToChatItems(inPlaceSteps, {
    subagents: [{ id: 'sub-old-done', name: 'transport', status: 'done', startedAtMs: 1_780_000_000_000, toolCount: 241 }],
    live: false
  });
  const inPlaceTypes = itemsInPlace.map(it => (it.t === 'agent' ? `agent:${it.id}:${it.status}` : it.t));
  assert.deepEqual(inPlaceTypes, ['user', 'agent:sub-old-done:succeeded', 'text']);

  // 3. Windowed open + mid-follow completion transition + clean reopen
  let activeRunning = true;
  const mockMobileAdapter = {
    active: true,
    mobileListWorkspace: () => ({
      ok: true,
      projects: [{ id: 'p-1', name: 'demo', folderUri: 'file:///tmp/demo', path: '/tmp/demo' }],
      conversations: [{ id: 'c-hoist', projectId: 'p-1', title: 'Hoist Check', updatedAtMs: 1_780_000_100_000, status: 'idle' }],
      models: []
    }),
    mobileReadSession: async () => ({
      ok: true,
      cascadeId: 'c-hoist',
      steps: [
        { stepIndex: 0, type: 'user', text: 'Turn 1', status: 'done' },
        { stepIndex: 1, type: 'tool', toolName: 'swarm', status: 'done', args: { action: 'add', name: 'oldworker' }, result: 'added' },
        { stepIndex: 2, type: 'tool', toolName: 'swarm', status: 'done', args: { action: 'add', name: 'liveworker' }, result: 'added' },
        { stepIndex: 3, type: 'user', text: 'Turn 2', status: 'done' },
        { stepIndex: 4, type: 'assistant', text: 'Reply 2', status: 'done' },
        { stepIndex: 5, type: 'user', text: 'Turn 3', status: 'done' },
        { stepIndex: 6, type: 'assistant', text: 'Reply 3', status: 'done' }
      ],
      live: { running: false, waiting: false },
      subagents: [
        { id: 'sub-old', name: 'oldworker', status: 'done', startedAtMs: 1_780_000_000_000 },
        { id: 'sub-live', name: 'liveworker', status: activeRunning ? 'running' : 'done', startedAtMs: 1_780_000_005_000 }
      ]
    }),
    mobileReadSubagents: async (_cid, { ids = [] } = {}) => ({
      ok: true,
      cascadeId: 'c-hoist',
      subagents: [
        { id: 'sub-old', name: 'oldworker', status: 'done', startedAtMs: 1_780_000_000_000, steps: [] },
        { id: 'sub-live', name: 'liveworker', status: activeRunning ? 'running' : 'done', startedAtMs: 1_780_000_005_000, steps: [] }
      ].filter(s => !ids.length || ids.includes(s.id))
    })
  };

  const emitted = [];
  const fakePeer = {
    remote: 'phone-hoist',
    emit: async (ev, data) => { emitted.push({ ev, data }); },
    onEvent: () => () => {},
    onClose: () => () => {}
  };
  const bridge = createSessionBridge({
    ctx: {
      hubWindows: {
        list: () => [{ targetId: 'win-h', open: true, connected: true }],
        evalIn: async (_tid, expr) => new Function('globalThis', `return (${expr});`)({
          __agyNativeAdapter: { active: true },
          __agyMobileAdapter: mockMobileAdapter
        })
      }
    },
    statePollMs: 0,
    sessionPollMs: 25,
    subagentActivePollMs: 20,
    subagentIdlePollMs: 20,
    subagentInitialWaitMs: 500
  });
  bridge.attachPeer(fakePeer, { acks: false });
  try {
    await bridge.handleRpc(fakePeer, 'state', {});
    // Window of 4 shows only Turn 2/3 tail; old completed sub-old must NOT be hoisted, live sub-live MUST be hoisted
    const opened = await bridge.handleRpc(fakePeer, 'open', { session: 'c-hoist', window: 4 });
    const openAgents = opened.items.filter(it => it.t === 'agent').map(it => `${it.id}:${it.status}`);
    assert.deepEqual(openAgents, ['sub-live:running'], 'windowed open should hoist only running subagents');

    // When sub-live finishes mid-follow, it remains visible as done without vanishing abruptly
    activeRunning = false;
    await new Promise(resolve => setTimeout(resolve, 120));
    const latestUpdate = [...emitted].reverse().find(e => e.ev === 'session' && Array.isArray(e.data?.items));
    assert.ok(latestUpdate, 'expected follow update when subagent finishes');
    const finishedAgent = latestUpdate.data.items.find(it => it.t === 'agent' && it.id === 'sub-live');
    assert.equal(finishedAgent?.status, 'succeeded', 'hoisted subagent finishing mid-follow should transition to succeeded in place');

    // Reopening the session later starts a fresh follow: neither completed subagent is hoisted to the tail
    await bridge.handleRpc(fakePeer, 'close', { session: 'c-hoist' });
    const reopened = await bridge.handleRpc(fakePeer, 'open', { session: 'c-hoist', window: 4 });
    const reopenAgents = reopened.items.filter(it => it.t === 'agent');
    assert.deepEqual(reopenAgents, [], 'reopening session must not pin completed subagents to the tail');
  } finally {
    bridge.dispose();
  }
});
