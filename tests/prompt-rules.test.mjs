import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pluginHookEntries, syncRuntimeModuleIntegrations } from '../packages/core/module-registry.mjs';

function fixturePlugin(root, id, manifest, files = {}) {
  const dir = join(root, id);
  mkdirSync(join(dir, 'rules'), { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return { id, dir, manifest: { id, ...manifest } };
}

test('rule files a plugin declares follow its settings and leave other rules alone', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-prompt-rules-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'plugin.json'), '{}');
  mkdirSync(join(dir, 'rules'));
  writeFileSync(join(dir, 'rules', 'AGENTS.md'), '# keep me');
  writeFileSync(join(dir, 'rules', 'agy-max-stage-updates.md'), 'written by v1.5.3');
  const plugin = fixturePlugin(dir, 'notes', {
    rules: [{ file: 'rules/brief.md', setting: 'briefOn' }, { file: 'rules/always.md' }, { file: '../escape.md' }, { file: 'rules/x.txt' }]
  }, { 'rules/brief.md': '---\ntrigger: always_on\n---\n\nBe brief.\n', 'rules/always.md': 'Always.\n' });
  const brief = join(dir, 'rules', 'agy-max-plugin-notes-brief.md');
  const always = join(dir, 'rules', 'agy-max-plugin-notes-always.md');

  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [plugin], settings: { enabled: true, briefOn: true } });
  assert.equal(readFileSync(brief, 'utf8'), '---\ntrigger: always_on\n---\n\nBe brief.\n');
  assert.equal(readFileSync(always, 'utf8'), 'Always.\n');
  assert.equal(existsSync(join(dir, 'rules', 'agy-max-stage-updates.md')), false, 'rule files of older cores are removed');

  // A setting this process does not know yet (plugin not loaded here) leaves the file as it is.
  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [plugin], settings: { enabled: true } });
  assert.equal(existsSync(brief), true);
  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [plugin], settings: { enabled: true, briefOn: false } });
  assert.equal(existsSync(brief), false);
  assert.equal(existsSync(always), true);
  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [plugin], settings: { enabled: false, briefOn: true } });
  assert.equal(existsSync(always), false, 'turning Max off removes every plugin rule');

  // An uninstalled plugin's rules go away; the core's own files stay.
  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [plugin], settings: { enabled: true, briefOn: true } });
  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [], settings: { enabled: true } });
  assert.equal(existsSync(brief), false);
  assert.equal(existsSync(always), false);
  assert.equal(readFileSync(join(dir, 'rules', 'AGENTS.md'), 'utf8'), '# keep me');

  // A dev install that symlinks rules/ to the checkout must never get generated files.
  const linked = mkdtempSync(join(tmpdir(), 'agy-prompt-rules-link-'));
  t.after(() => rmSync(linked, { recursive: true, force: true }));
  writeFileSync(join(linked, 'plugin.json'), '{}');
  mkdirSync(join(linked, 'real-rules'));
  symlinkSync(join(linked, 'real-rules'), join(linked, 'rules'), process.platform === 'win32' ? 'junction' : 'dir');
  syncRuntimeModuleIntegrations({ installedPluginDir: linked, plugins: [plugin], settings: { enabled: true, briefOn: true } });
  assert.equal(existsSync(join(linked, 'real-rules', 'agy-max-plugin-notes-always.md')), false);
});

test('agent hooks a plugin declares are written to hooks.json and follow its settings', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-agent-hooks-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'plugin.json'), '{}');
  writeFileSync(join(dir, 'hooks.json'), JSON.stringify({ 'agy-max/cache-keepalive': { enabled: true }, 'someone-else': { enabled: true } }));
  const manifest = {
    agentHooks: {
      guard: { setting: 'guardOn', events: { PreToolUse: [{ matcher: 'run_command', script: 'hooks/guard.mjs', timeout: 3 }], PostToolUse: [{ script: 'hooks/guard.mjs' }], Bogus: [{ script: 'x.mjs' }] } },
      'Bad Name': { events: { PreToolUse: [{ script: 'hooks/x.mjs' }] } },
      escape: { events: { PreToolUse: [{ script: '../x.mjs' }] } }
    }
  };
  const entries = pluginHookEntries('notes', manifest);
  assert.deepEqual(Object.keys(entries), ['agy-max-plugin/notes/guard']);
  const pre = entries['agy-max-plugin/notes/guard'].entry.PreToolUse[0];
  assert.equal(pre.matcher, 'run_command');
  assert.equal(pre.hooks[0].timeout, 3);
  assert.match(pre.hooks[0].command, /plugin-hook\.mjs/);
  assert.match(pre.hooks[0].command, / notes hooks\/guard\.mjs PreToolUse$/);
  assert.match(pre.hooks[0].command, /decision/, 'a PreToolUse hook answers allow when the core is missing');
  assert.equal(entries['agy-max-plugin/notes/guard'].entry.PostToolUse[0].timeout, 5);
  assert.equal(entries['agy-max-plugin/notes/guard'].entry.Bogus, undefined);

  const plugin = { id: 'notes', dir: join(dir, 'notes'), manifest };
  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [plugin], settings: { enabled: true, guardOn: true } });
  let hooks = JSON.parse(readFileSync(join(dir, 'hooks.json'), 'utf8'));
  assert.deepEqual(Object.keys(hooks).sort(), ['agy-max-plugin/notes/guard', 'someone-else'], 'hooks of older cores are replaced');
  assert.equal(hooks['agy-max-plugin/notes/guard'].enabled, true);
  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [plugin], settings: { enabled: true } });
  assert.equal(JSON.parse(readFileSync(join(dir, 'hooks.json'), 'utf8'))['agy-max-plugin/notes/guard'].enabled, true, 'unknown setting keeps the current state');
  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [plugin], settings: { enabled: true, guardOn: false } });
  assert.equal(JSON.parse(readFileSync(join(dir, 'hooks.json'), 'utf8'))['agy-max-plugin/notes/guard'].enabled, false);
  syncRuntimeModuleIntegrations({ installedPluginDir: dir, plugins: [], settings: { enabled: true } });
  hooks = JSON.parse(readFileSync(join(dir, 'hooks.json'), 'utf8'));
  assert.deepEqual(Object.keys(hooks), ['someone-else']);
});
