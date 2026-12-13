// The core must not know any plugin: future plugins are written without touching it. This scans the core's runtime
// code for plugin ids and plugin-specific window globals. The only exceptions are listed below with their reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN_IDS = ['telemetry', 'chat-flow', 'workspace-nav', 'i18n', 'memory-guard', 'optics', 'live-burn', 'pet-bot', 'proxy', 'ssh-remote', 'agy-fast'];
const PLUGIN_GLOBALS = /__agy(?:Create(?:ChatTree|AuxFileTree|SidebarDrawers|SshProjects|MemoryGuard|LiveBurn|Optics|Workbench|PetBot)|I18n|Localization|JaLocale|KoLocale|LongPaste|InlineImages|HdImagePaste|QueueReorder|ReplyChips|OpticsHelpers|ScenePresets|InitialPriorityState)\b|\bsshRemote\b/g;

// file -> { token: how many times it may appear, why }
const ALLOWED = {
  'packages/core/catalog.mjs': { tokens: { optics: 1, proxy: 1, 'ssh-remote': 1 }, why: 'legacy migration: v1.4 settings -> plugins that now own them' },
  'packages/core/module-registry.mjs': { tokens: { 'workspace-nav': 1, 'agy-fast': 5 }, why: 'legacy migration: managed agy-fast came with workspace navigation up to v1.5.1' }
};

function* runtimeFiles(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { yield* runtimeFiles(path); continue; }
    if (/\.(?:mjs|js)$/.test(name) && !name.endsWith('.test.mjs')) yield path;
  }
}

test('core runtime code names no plugin and uses no plugin-specific global', () => {
  const found = [];
  for (const top of ['lib', 'packages/core', 'sidecars', 'scripts']) {
    for (const path of runtimeFiles(join(root, top))) {
      const file = relative(root, path).replaceAll('\\', '/');
      if (file === 'scripts/build-release.mjs' || file === 'scripts/build-site.mjs' || file === 'scripts/security-check.mjs') continue;
      const source = readFileSync(path, 'utf8');
      const counts = {};
      for (const id of PLUGIN_IDS) {
        const n = (source.match(new RegExp(`['"\`]${id.replace('-', '\\-')}['"\`/]`, 'g')) || []).length;
        if (n) counts[id] = n;
      }
      for (const m of source.match(PLUGIN_GLOBALS) || []) counts[m] = (counts[m] || 0) + 1;
      for (const [token, n] of Object.entries(counts)) {
        const limit = ALLOWED[file]?.tokens?.[token] || 0;
        if (n > limit) found.push(`${file}: ${token} x${n}${limit ? ` (allowed ${limit})` : ''}`);
      }
    }
  }
  assert.deepEqual(found, [], `plugin-specific code left in the core:\n${found.join('\n')}`);
});
