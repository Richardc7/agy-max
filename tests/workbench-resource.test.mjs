import test from 'node:test';
import assert from 'node:assert/strict';
import { interceptWorkbenchMainScript, isWorkbenchScriptUrl, patchWorkbenchScript } from '../lib/workbench-resource.mjs';

const TARGET = 'http://127.0.0.1:50786/main.js';
const VERSIONED = 'http://127.0.0.1:50786/main.js?v=2247c7df';

test('isWorkbenchScriptUrl matches the cache-busted /main.js?v= URL served since Antigravity 2.41', () => {
  assert.equal(isWorkbenchScriptUrl(TARGET, TARGET), true);
  assert.equal(isWorkbenchScriptUrl(VERSIONED, TARGET), true);
  assert.equal(isWorkbenchScriptUrl('http://127.0.0.1:50786/other.js?v=1', TARGET), false);
  assert.equal(isWorkbenchScriptUrl('http://127.0.0.1:1/main.js', TARGET), false);
  assert.equal(isWorkbenchScriptUrl('not a url', TARGET), false);
});

test('interceptWorkbenchMainScript unwraps a versioned /main.js response', async () => {
  const sent = [];
  const wrapped = '(function(){"use strict";var a=1;}).call(this);';
  const client = {
    async send(method, params) {
      sent.push({ method, params });
      if (method === 'Fetch.getResponseBody') return { body: wrapped, base64Encoded: false };
      return {};
    }
  };
  const ok = await interceptWorkbenchMainScript(client, {
    requestId: 'r1',
    request: { url: VERSIONED, method: 'GET' },
    responseStatusCode: 200,
    responseHeaders: [{ name: 'ETag', value: 'x' }]
  }, TARGET);
  assert.equal(ok, true);
  const fulfill = sent.find(s => s.method === 'Fetch.fulfillRequest');
  assert.equal(fulfill.params.requestId, 'r1');
  const body = Buffer.from(fulfill.params.body, 'base64').toString('utf8');
  assert.match(body, /globalThis\.__agyWorkbenchUnwrapped=!0;var a=1;/);
  assert.equal(sent.some(s => s.method === 'Fetch.continueRequest'), false);
});

test('interceptWorkbenchMainScript lets other scripts pass through untouched', async () => {
  const sent = [];
  const client = {
    async send(method, params) {
      sent.push({ method, params });
      return {};
    }
  };
  const ok = await interceptWorkbenchMainScript(client, {
    requestId: 'r2',
    request: { url: 'http://127.0.0.1:50786/other.js', method: 'GET' },
    responseStatusCode: 200
  }, TARGET);
  assert.equal(ok, false);
  assert.deepEqual(sent.map(s => s.method), ['Fetch.continueRequest']);
});

test('patchWorkbenchScript still unwraps the 2.39+ IIFE wrapper', () => {
  const patched = patchWorkbenchScript('(function(){"use strict";var a=1;}).call(this);');
  assert.equal(patched.iifeUnwrapped, true);
  assert.match(patched.body, /^"use strict";globalThis\.__agyWorkbenchUnwrapped=!0;var a=1;$/);
});
