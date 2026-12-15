import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preattachUnwrap, readFreshDevToolsEndpoint } from '../lib/prelaunch-unwrap.mjs';

test('readFreshDevToolsEndpoint ignores a missing, stale or malformed DevToolsActivePort', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-preattach-port-'));
  const file = join(dir, 'DevToolsActivePort');
  try {
    assert.equal(readFreshDevToolsEndpoint(file, 0), '');
    writeFileSync(file, '9222\n/devtools/browser/abc-123\n');
    const old = (Date.now() - 60_000) / 1000;
    utimesSync(file, old, old);
    assert.equal(readFreshDevToolsEndpoint(file, Date.now() - 1000), '', "the previous run's file is ignored");
    assert.equal(readFreshDevToolsEndpoint(file, 0), 'ws://127.0.0.1:9222/devtools/browser/abc-123');
    writeFileSync(file, 'x\n/devtools/browser/abc\n');
    assert.equal(readFreshDevToolsEndpoint(file, 0), '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preattachUnwrap releases every paused target and unwraps /main.js before it runs, so the sidecar needs no reload (#127)', async () => {
  const sent = [];
  let listener, closed = false;
  const wrapped = '(function(){"use strict";var a=1;}).call(this);';
  const cdp = {
    socket: { close() { closed = true; } },
    onEvent(fn) { listener = fn; },
    async send(method, params = {}, _timeout, sessionId) {
      sent.push({ method, params, sessionId });
      if (method === 'Target.setAutoAttach' && !sessionId) {
        queueMicrotask(async () => {
          await listener({ method: 'Target.attachedToTarget', params: { sessionId: 'S-page', targetInfo: { type: 'page' }, waitingForDebugger: true } });
          await listener({ method: 'Target.attachedToTarget', params: { sessionId: 'S-worker', targetInfo: { type: 'service_worker' }, waitingForDebugger: true } });
          await listener({ method: 'Fetch.requestPaused', sessionId: 'S-page', params: { requestId: 'r1', request: { url: 'https://127.0.0.1:5123/main.js?v=2247c7df', method: 'GET' }, responseStatusCode: 200, responseHeaders: [{ name: 'ETag', value: 'x' }] } });
          await listener({ method: 'Fetch.requestPaused', sessionId: 'S-page', params: { requestId: 'r2', request: { url: 'https://cdn.example.com/main.js', method: 'GET' }, responseStatusCode: 200 } });
        });
      }
      if (method === 'Fetch.getResponseBody') return { body: wrapped, base64Encoded: false };
      return {};
    }
  };
  let reads = 0;
  const result = await preattachUnwrap({
    portFile: 'unused', idleMs: 50, maxMs: 2000, pollMs: 1,
    readEndpoint: () => (++reads < 3 ? '' : 'ws://127.0.0.1:1/devtools/browser/x'),
    connect: async () => cdp
  });

  assert.deepEqual(result, { unwrapped: 1, reason: 'unwrapped' });
  assert.equal(closed, true, 'detaches so the sidecar owns the pages alone');
  const at = (sid, method) => sent.findIndex(s => s.sessionId === sid && s.method === method);
  assert.ok(at('S-page', 'Fetch.enable') >= 0 && at('S-page', 'Fetch.enable') < at('S-page', 'Runtime.runIfWaitingForDebugger'), 'interception is on before the page resumes');
  assert.ok(at('S-worker', 'Runtime.runIfWaitingForDebugger') >= 0);
  assert.equal(at('S-worker', 'Fetch.enable'), -1);
  const fulfill = sent.find(s => s.sessionId === 'S-page' && s.method === 'Fetch.fulfillRequest');
  assert.equal(fulfill.params.requestId, 'r1');
  const body = Buffer.from(fulfill.params.body, 'base64').toString('utf8');
  assert.match(body, /globalThis\.__agyWorkbenchUnwrapped=!0;var a=1;/);
  assert.deepEqual(sent.filter(s => s.method === 'Fetch.continueRequest').map(s => s.params.requestId), ['r2'], 'non-loopback scripts pass through untouched');
});

test('preattachUnwrap gives up quietly when no fresh DevTools port appears', async () => {
  const result = await preattachUnwrap({ portFile: 'x', waitMs: 30, pollMs: 5, readEndpoint: () => '', connect: async () => { throw new Error('unreachable'); } });
  assert.deepEqual(result, { unwrapped: 0, reason: 'no-devtools' });
});
