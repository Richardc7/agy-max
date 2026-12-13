import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import {
  DEFAULT_SETTINGS,
  createSettingsStore,
  exportSanitizedSettings,
  importSanitizedSettings
} from '../lib/settings.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const panelsSource = readFileSync(new URL('../lib/prism-panels.js', import.meta.url), 'utf8');
const settingsSource = readFileSync(new URL('../lib/settings.mjs', import.meta.url), 'utf8');
const zhTwSource = readFileSync(new URL('../lib/zh-tw.mjs', import.meta.url), 'utf8');

function createHarness({ initialOptions = {}, requestHandler = async () => ({}), clipboardLog = [], downloads = [], adapter = null, jumpToSearchHit = null, bus = null } = {}) {
  let opts = { ...DEFAULT_SETTINGS, ...initialOptions };
  const changes = [];
  const requests = [];
  let stateSlots = [];
  let refSlots = [];
  let hookIdx = 0;
  let refIdx = 0;
  const effectQueue = [];

  const R = {
    Fragment: Symbol.for('react.fragment'),
    createElement(type, props, ...children) {
      const flat = [];
      for (const child of children) {
        if (Array.isArray(child)) flat.push(...child);
        else flat.push(child);
      }
      return { type, props: props || {}, children: flat };
    },
    useState(init) {
      const i = hookIdx++;
      if (!(i in stateSlots)) stateSlots[i] = typeof init === 'function' ? init() : init;
      const setState = next => {
        stateSlots[i] = typeof next === 'function' ? next(stateSlots[i]) : next;
      };
      return [stateSlots[i], setState];
    },
    useRef(init) {
      const i = refIdx++;
      if (!(i in refSlots)) refSlots[i] = { current: init };
      return refSlots[i];
    },
    useEffect(fn) {
      effectQueue.push(fn);
    }
  };

  const h = R.createElement;
  const t = v => (opts.language === 'zh-TW' ? toZhTw(v) : v);
  const text = (zh, en) => (opts.language === 'en' ? en : opts.language === 'zh-TW' ? toZhTw(zh) : zh);
  const Uy = ({ children, ...props }) => h('button', props, children);
  const TP = ({ children, ...props }) => h('div', { 'data-comp': 'TP', ...props }, children);
  const UP = ({ label, description, rightElement, extraContent, ...props }) =>
    h('div', { 'data-comp': 'UP', ...props }, label, description, extraContent, rightElement);
  const XP = ({ checked, onCheckedChange, ...props }) =>
    h('input', { type: 'checkbox', role: 'switch', checked, onCheckedChange, ...props });
  const Select = ({ value, onChange, label, items = [], testId }) =>
    h('div', { 'data-testid': testId, 'aria-label': t(label), 'data-value': value },
      ...items.map(([k, name]) => h('button', {
        key: k,
        type: 'button',
        'data-testid': testId ? `${testId}-${k}` : undefined,
        onClick: () => onChange(k)
      }, t(name))));
  const section = (title, children) => h('section', { 'data-comp': 'section', 'data-title': title }, h('h3', null, t(title)), children);
  const card = (title, children, right) => h('section', { 'data-comp': 'card', 'data-title': title }, h('h2', null, t(title)), right, children);
  const icon = (name, size = 16, extra = {}) => h('span', { 'data-icon': name, 'data-size': size, ...extra });

  const env = {
    options: () => opts,
    defaults: DEFAULT_SETTINGS,
    async change(patch) {
      changes.push(patch);
      opts = { ...opts, ...patch };
      return opts;
    },
    async request(method, payload) {
      requests.push({ method, payload });
      return requestHandler(method, payload);
    },
    ...(adapter ? { adapter } : {}),
    ...(jumpToSearchHit ? { jumpToSearchHit } : {})
  };

  const headNodes = [];
  const doc = {
    head: { append(el) { headNodes.push(el); } },
    body: { append() {} },
    createElement(tag) {
      return {
        tag,
        dataset: {},
        style: {},
        click() { downloads.push({ href: this.href, download: this.download }); },
        remove() { this.removed = true; }
      };
    }
  };

  const context = vm.createContext({
    React: R,
    __agyToZhTw: toZhTw,
    __agyModuleBus: bus,
    document: doc,
    Blob: class MockBlob { constructor(parts, info) { this.parts = parts; this.type = info?.type; } },
    URL: {
      createObjectURL: blob => `blob:mock/${downloads.length}:${blob.parts.join('')}`,
      revokeObjectURL() {}
    },
    navigator: {
      clipboard: {
        async writeText(txt) { clipboardLog.push(txt); }
      }
    }
  });

  vm.runInContext(panelsSource, context);
  const panels = context.__agyCreatePrismPanels({
    R,
    h,
    env,
    t,
    text,
    section,
    card,
    Select,
    Uy,
    TP,
    UP,
    XP,
    icon
  });

  const expand = node => {
    if (node == null || typeof node === 'boolean') return null;
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') {
      return expand(node.type({ ...(node.props || {}), children: node.children }));
    }
    return {
      ...node,
      children: (node.children || []).map(expand)
    };
  };

  const render = (Component, props = {}) => {
    hookIdx = 0;
    refIdx = 0;
    effectQueue.length = 0;
    const raw = Component(props);
    return expand(raw);
  };

  const flushEffects = async () => {
    const fns = effectQueue.splice(0, effectQueue.length);
    for (const fn of fns) await fn();
  };

  const flushMicrotasks = () => new Promise(resolve => setTimeout(resolve, 0));

  const resetHooks = () => {
    stateSlots = [];
    refSlots = [];
  };

  const findByTestId = (node, id) => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const child of node) {
        const hit = findByTestId(child, id);
        if (hit) return hit;
      }
      return null;
    }
    if (node.props?.['data-testid'] === id) return node;
    return findByTestId(node.children || [], id);
  };

  const findAll = (node, pred, acc = []) => {
    if (!node || typeof node !== 'object') return acc;
    if (Array.isArray(node)) {
      for (const child of node) findAll(child, pred, acc);
      return acc;
    }
    if (pred(node)) acc.push(node);
    findAll(node.children || [], pred, acc);
    return acc;
  };

  const collectText = node => {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(collectText).filter(Boolean).join(' ');
    if (typeof node === 'object') {
      const parts = [];
      if (typeof node.props?.label === 'string') parts.push(node.props.label);
      if (typeof node.props?.description === 'string') parts.push(node.props.description);
      parts.push(collectText(node.children));
      return parts.filter(Boolean).join(' ');
    }
    return '';
  };

  return {
    panels,
    env,
    changes,
    requests,
    headNodes,
    render,
    flushEffects,
    flushMicrotasks,
    resetHooks,
    findByTestId,
    findAll,
    collectText,
    getOptions: () => opts,
    setLanguage: lang => { opts = { ...opts, language: lang }; }
  };
}

test('ConfigBackupSection exports sanitized settings JSON and imports pasted JSON', async () => {
  const downloads = [];
  const h = createHarness({
    downloads,
    requestHandler: async (method, payload) => {
      if (method === 'settings.export') return { bundle: { settings: { language: 'en', proxyUrl: 'http://user:secret@127.0.0.1:7897' } } };
      if (method === 'settings.import') return { patch: payload?.bundle?.settings || {} };
      return {};
    }
  });

  let tree = h.render(h.panels.ConfigBackupSection);
  await h.findByTestId(tree, 'agy-settings-export-btn').props.onClick();
  await h.flushMicrotasks();
  const exported = downloads[0];
  assert.ok(exported, 'export downloads a JSON file');
  assert.equal(exported.href.includes('user:secret@'), false, 'proxy credentials are stripped from the export');
  assert.match(exported.href, /"language": "en"/);

  tree = h.render(h.panels.ConfigBackupSection);
  h.findByTestId(tree, 'agy-settings-import-textarea').props.onChange({ target: { value: '{"settings":{"language":"ja"}}' } });
  tree = h.render(h.panels.ConfigBackupSection);
  await h.findByTestId(tree, 'agy-settings-import-btn').props.onClick();
  await h.flushMicrotasks();
  assert.ok(h.requests.some(call => call.method === 'settings.import'));
});

test('5-locale resolution (zh-CN, zh-TW, yue, en, ja), zero middle-dots, no ESM syntax, and toZhTw glyph purity', () => {
  const h = createHarness();
  const tr5 = h.panels.tr5;

  const sample = ['光学设置', 'Optics settings', '光学設定', '光學設定'];
  h.setLanguage('zh-CN');
  assert.equal(tr5(...sample), '光学设置');
  h.setLanguage('zh-TW');
  assert.equal(tr5(...sample), '光學設定');
  h.setLanguage('yue');
  assert.equal(tr5(...sample), '光學設定');
  h.setLanguage('en');
  assert.equal(tr5(...sample), 'Optics settings');
  h.setLanguage('ja');
  assert.equal(tr5(...sample), '光学設定');

  // Rendered components across all 5 locales contain zero middle dots
  for (const lang of ['zh-CN', 'zh-TW', 'yue', 'en', 'ja']) {
    h.setLanguage(lang);
    for (const comp of [
      () => h.render(h.panels.ConfigBackupSection)
    ]) {
      h.resetHooks();
      const txt = h.collectText(comp());
      assert.equal(txt.includes('\u00b7'), false, `Middle dot found in rendered UI for ${lang}`);
    }
  }

  // Browser IIFE must contain no ESM import/export
  assert.equal(/^\s*(?:import|export)\b/m.test(panelsSource), false);

  // Zero middle dots across all owned source files
  for (const [name, src] of [['settings.mjs', settingsSource], ['zh-tw.mjs', zhTwSource], ['prism-panels.js', panelsSource]]) {
    assert.equal(src.includes('\u00b7'), false, `Middle dot found in ${name}`);
  }

  // Simplified-only glyph check matching tests/i18n.test.mjs line 79
  const simplifiedOnly = /[万与个为义于产仅从仓们价优会传体余侧关内写准减凑凭击划则刚创删务动区协单占却历压参发变号后听启周响唤围图圆场声处备头夹实审对导将尝尽层带帮并广库应开异强归当录径忆态总战执扩扬抢护报担拦择挂换据数断无旧时昵显暂机权条来栏树样档检汇没洁浅测浏滚满点热状独环现电监盘码确碍离积称稳筛签简类紧级线组细织终结给络绝统继续缓编缩网联脑范营补装观规视览触计订认让议记许设访证识诊试话询该详语误说请读调败账费资转轮软载较辅辑输边过运这进远违连迟适选遥邮采钟钥钮链销错键长闭问闲间阅队阶际险随隐静页顶项顺顿预频题额风馈驻验骤麦标彻]/;
  for (const [name, src] of [['settings.mjs', settingsSource], ['prism-panels.js', panelsSource]]) {
    const converted = toZhTw(src).replace(/简体中文|批准/g, '');
    const leftover = converted.match(simplifiedOnly);
    assert.equal(leftover, null, `Unexpected simplified glyph ${leftover?.[0]} in ${name}`);
  }
});
