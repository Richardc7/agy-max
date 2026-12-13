import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
// The Prism RPC (settings export/import, chat folders, inline diff) moved to the chat-flow plugin with its tests.
import { nativeSource } from '../lib/native-host.mjs';

test('core renderer payload still compiles with no plugins and includes the Prism shell factory', () => {
  const source = nativeSource('https://127.0.0.1:9999', [], { activeModules: [] });
  assert.doesNotThrow(() => new vm.Script(source));
  // The remaining Prism panel factory is core; the workbench integration moved to the chat-flow plugin.
  assert.ok(source.includes('globalThis.__agyCreatePrismPanels'));
  assert.equal(source.includes('globalThis.__agyCreatePrismIntegration'), false);
});
