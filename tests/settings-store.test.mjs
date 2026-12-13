import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, createSettingsStore, currentDefaults, exportSanitizedSettings, importSanitizedSettings, portableSettingKeys, registerPluginSettings } from '../lib/settings.mjs';

const raw = dir => JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));

test('the core defines only its own settings and keeps keys of plugins that are not loaded', () => {
  assert.deepEqual(Object.keys(DEFAULT_SETTINGS).sort(), ['accountQuotaWindow', 'accountSwitcher', 'accountViewMode', 'coldStartReopen', 'enabled', 'multiAccount', 'translateSessionTitles']);
  const dir = mkdtempSync(join(tmpdir(), 'agy-settings-'));
  try {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ futurePluginKey: { level: 7 }, compact: false }));
    const store = createSettingsStore(dir);
    assert.equal(Object.hasOwn(store.get(), 'futurePluginKey'), false);
    assert.throws(() => store.set({ futurePluginKey: 1 }), /设置选项无效/);
    store.set({ coldStartReopen: false });
    assert.deepEqual(raw(dir).futurePluginKey, { level: 7 });
    assert.equal(raw(dir).compact, false);
    assert.equal(raw(dir).coldStartReopen, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a plugin defines its own settings while loaded; its values survive unloading and purge removes them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-settings-'));
  try {
    const store = createSettingsStore(dir);
    const release = registerPluginSettings({
      defaults: { demoLevel: 2, demoName: 'x', enabled: false },
      validate: (key, value) => key === 'demoLevel' ? Number.isInteger(value) && value >= 0 && value <= 5 : typeof value === 'string',
      coerce: (key, value) => key === 'demoName' ? value.trim() : value
    });
    assert.equal(store.get().demoLevel, 2);
    assert.equal(currentDefaults().demoName, 'x');
    assert.equal(currentDefaults().enabled, true, 'core keys keep core defaults');
    assert.throws(() => store.set({ demoLevel: 9 }), /设置选项无效/);
    assert.equal(store.set({ demoLevel: 4, demoName: ' cat ' }).demoName, 'cat');
    release();
    assert.equal(Object.hasOwn(store.get(), 'demoLevel'), false);
    assert.throws(() => store.set({ demoLevel: 1 }), /设置选项无效/);
    store.set({ coldStartReopen: false });
    assert.equal(raw(dir).demoLevel, 4, 'kept on disk for a reinstall');
    store.remove(['demoLevel', 'demoName', 'coldStartReopen']);
    assert.equal(Object.hasOwn(raw(dir), 'demoLevel'), false);
    assert.equal(raw(dir).coldStartReopen, false, 'core keys are never removed');
    store.restore({ demoLevel: 3, coldStartReopen: true });
    assert.equal(raw(dir).demoLevel, 3, 'restore writes plugin keys back unvalidated');
    assert.equal(raw(dir).coldStartReopen, false, 'restore never touches core keys');
    store.restore({ demoLevel: 1 });
    assert.equal(raw(dir).demoLevel, 3, 'restore never overwrites a value already there');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('plugin settings migrate legacy forms, choose what is exported and imported, and declare portable keys', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-settings-'));
  const release = registerPluginSettings({
    defaults: { pasteMode: 'chip', secretUrl: '', localOnly: false },
    validate: (key, value) => key === 'pasteMode' ? ['chip', 'off'].includes(value) : typeof value === (key === 'localOnly' ? 'boolean' : 'string'),
    migrate: input => (typeof input.pasteAttach === 'boolean' ? (({ pasteAttach, ...rest }) => ({ ...rest, pasteMode: pasteAttach ? 'chip' : 'off' }))(input) : input),
    exportValue: (key, value) => (key === 'secretUrl' ? value.replace(/\/\/[^@]*@/, '//') : value),
    importValue: (key, value, current) => (key === 'secretUrl' && current && !value.includes('@') ? current : value),
    portable: ['pasteMode', 'secretUrl']
  });
  try {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ pasteAttach: false }));
    const store = createSettingsStore(dir);
    assert.equal(store.get().pasteMode, 'off');
    store.set({ secretUrl: 'http://u:p@h:1' });
    assert.equal(Object.hasOwn(raw(dir), 'pasteAttach'), false, 'legacy key migrated away on save');
    assert.equal(exportSanitizedSettings(store.get()).settings.secretUrl, 'http://h:1');
    assert.deepEqual(importSanitizedSettings({ settings: { secretUrl: 'http://h:1', unknown: 1 } }, store.get()), { secretUrl: 'http://u:p@h:1' });
    assert.deepEqual([...portableSettingKeys()].filter(k => !Object.hasOwn(DEFAULT_SETTINGS, k)).sort(), ['pasteMode', 'secretUrl']);
  } finally {
    release();
    rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(portableSettingKeys().has('pasteMode'), false);
});

test('exports drop secret-named fields and credentials inside URLs from any extra data', () => {
  const bundle = exportSanitizedSettings({}, { apiKey: 'sk-x', nested: { token: { accessToken: 't' }, proxyUrl: 'socks5://bob:pw@[::1]:1080', link: 'https://x.test/a@b', note: 'keep' } });
  assert.equal('apiKey' in bundle, false);
  assert.deepEqual(bundle.nested, { token: {}, proxyUrl: 'socks5://[::1]:1080', link: 'https://x.test/a@b', note: 'keep' });
  assert.equal(JSON.stringify(bundle).includes('pw@'), false);
});
