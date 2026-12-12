import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSettingsStore, currentDefaults, registerPluginSettings } from '../lib/settings.mjs';

test('saving settings keeps keys this core does not know, while legacy keys are still migrated away', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-settings-'));
  try {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ futurePluginKey: { level: 7 }, longPasteAttach: true, compact: false }));
    const store = createSettingsStore(dir);
    assert.equal(Object.hasOwn(store.get(), 'futurePluginKey'), false);
    assert.throws(() => store.set({ futurePluginKey: 1 }), /设置选项无效/);
    store.set({ contextRing: false });
    const raw = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
    assert.deepEqual(raw.futurePluginKey, { level: 7 });
    assert.equal(Object.hasOwn(raw, 'longPasteAttach'), false);
    assert.equal(raw.longPasteMode, 'attachment');
    assert.equal(raw.compact, false);
    assert.equal(raw.contextRing, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a plugin defines its own settings while loaded; its values survive unloading and purge removes them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-settings-'));
  try {
    const store = createSettingsStore(dir);
    const release = registerPluginSettings({
      defaults: { demoLevel: 2, demoName: 'x', compact: false },
      validate: (key, value) => key === 'demoLevel' ? Number.isInteger(value) && value >= 0 && value <= 5 : typeof value === 'string',
      coerce: (key, value) => key === 'demoName' ? value.trim() : value
    });
    assert.equal(store.get().demoLevel, 2);
    assert.equal(currentDefaults().demoName, 'x');
    assert.equal(currentDefaults().compact, true, 'core keys keep core defaults');
    assert.throws(() => store.set({ demoLevel: 9 }), /设置选项无效/);
    assert.equal(store.set({ demoLevel: 4, demoName: ' cat ' }).demoName, 'cat');
    release();
    assert.equal(Object.hasOwn(store.get(), 'demoLevel'), false);
    assert.throws(() => store.set({ demoLevel: 1 }), /设置选项无效/);
    store.set({ contextRing: false });
    const raw = () => JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
    assert.equal(raw().demoLevel, 4, 'kept on disk for a reinstall');
    store.remove(['demoLevel', 'demoName', 'contextRing']);
    assert.equal(Object.hasOwn(raw(), 'demoLevel'), false);
    assert.equal(raw().contextRing, false, 'core keys are never removed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
