import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_PROXY_BYPASS,
  createProxyFetcher,
  isValidProxyBypass,
  isValidProxyUrl,
  maskProxyUrl,
  normalizeProxyBypass,
  normalizeProxyUrl,
  parseSystemProxy,
  resolveEffectiveProxyConfig,
  shouldBypassProxy
} from '../lib/proxy.mjs';

function listenTcp(onConnection) {
  return new Promise((resolve, reject) => {
    const server = net.createServer(onConnection);
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        port,
        close: () => new Promise(done => server.close(() => done()))
      });
    });
  });
}

test('normalizeProxyUrl and normalizeProxyBypass sanitize safely and reject injections', () => {
  assert.equal(normalizeProxyUrl('http://127.0.0.1:7897/'), 'http://127.0.0.1:7897');
  assert.equal(normalizeProxyUrl('socks5h://127.0.0.1:1080'), 'socks5h://127.0.0.1:1080');
  assert.equal(normalizeProxyUrl('http://user:pass@127.0.0.1:7890'), 'http://user:pass@127.0.0.1:7890');
  assert.equal(maskProxyUrl('http://user:secret@127.0.0.1:7890'), 'http://***@127.0.0.1:7890');
  assert.equal(maskProxyUrl('http://127.0.0.1:7897'), 'http://127.0.0.1:7897');
  assert.equal(isValidProxyUrl(''), true);

  for (const bad of [
    'ftp://127.0.0.1:21',
    'http://127.0.0.1:7897/path',
    'http://127.0.0.1:7897?a=1',
    'http://127.0.0.1:7897;calc',
    'http://127.0.0.1:7897" --foo',
    'http://127.0.0.1:99999',
    'not a url'
  ]) {
    assert.equal(isValidProxyUrl(bad), false, `expected invalid: ${bad}`);
  }

  assert.equal(normalizeProxyBypass('192.168.0.0/16; .internal.local, localhost'), 'localhost,127.0.0.1,::1,[::1],192.168.0.0/16,.internal.local');
  assert.equal(isValidProxyBypass('localhost,127.0.0.1,::1'), true);
  assert.equal(normalizeProxyBypass('[::1],::1,[::1]'), DEFAULT_PROXY_BYPASS);
  assert.equal(isValidProxyBypass('localhost"$(whoami)'), false);
  assert.equal(isValidProxyBypass('localhost\u2019;calc;\u2019'), false, 'PowerShell treats curly quotes as quotes');
});

test('shouldBypassProxy, resolveEffectiveProxyConfig, and createProxyFetcher respect agy-max dataDir, CIDR/glob rules, and abort/strict modes', async () => {
  assert.equal(shouldBypassProxy('https://localhost:8443/v1', DEFAULT_PROXY_BYPASS), true);
  assert.equal(shouldBypassProxy('https://10.20.30.40/api', '10.0.0.0/8,*.corp.local'), true);
  assert.equal(shouldBypassProxy('https://sub.corp.local/models', '10.0.0.0/8,*.corp.local'), true);
  assert.equal(shouldBypassProxy('https://api.openai.com/v1/models', '10.0.0.0/8,*.corp.local'), false);
  assert.equal(shouldBypassProxy('https://internal.dev:8443/v1', 'internal.dev:8443'), true);
  assert.equal(shouldBypassProxy('https://internal.dev:443/v1', 'internal.dev:8443'), false);

  const dir = mkdtempSync(join(tmpdir(), 'agy-proxy-cfg-'));
  try {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({
      proxyEnabled: true,
      proxyUrl: 'http://127.0.0.1:7897/',
      proxyBypass: '192.168.0.0/16'
    }));
    const resolved = resolveEffectiveProxyConfig({ dataDir: dir, env: { HTTPS_PROXY: 'http://127.0.0.1:9999' } });
    assert.equal(resolved.proxyUrl, 'http://127.0.0.1:7897');
    assert.ok(resolved.bypass.includes('192.168.0.0/16'));

    const closed = await listenTcp(() => {});
    const closedPort = closed.port;
    await closed.close();

    // Non-strict fetcher falls back to direct fallback when proxy port is down
    let fallbackCalls = 0;
    const lenient = createProxyFetcher({
      proxyUrl: `http://127.0.0.1:${closedPort}`,
      strictProxy: false,
      fallback: async url => {
        fallbackCalls++;
        return { ok: true, status: 200, url };
      }
    });
    const res = await lenient('https://api.openai.com/v1/models');
    assert.equal(res.ok, true);
    assert.equal(fallbackCalls, 1);

    // Strict fetcher rejects instead of leaking direct traffic
    const strict = createProxyFetcher({
      proxyUrl: `http://127.0.0.1:${closedPort}`,
      strictProxy: true,
      fallback: async () => ({ ok: true, status: 200 })
    });
    await assert.rejects(() => strict('https://api.openai.com/v1/models'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('proxy validates credentials before dialing and reports errors without exposing userinfo', async t => {
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-invalid-proxy-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const malformed = 'http://user%ZZ:fixture@127.0.0.1:9';
  const limit = encodeURIComponent('中'.repeat(85));
  const boundary = `socks5://${limit}:${limit}@127.0.0.1:9`;
  assert.equal(normalizeProxyUrl(boundary), boundary);
  assert.equal(maskProxyUrl(malformed), 'http://***@127.0.0.1:9');
  assert.equal(normalizeProxyUrl('http://:fixture@127.0.0.1:9'), 'http://:fixture@127.0.0.1:9');
  for (const [url, error] of [
    [malformed, /凭据编码无效/],
    [`socks5://${limit}a:fixture@127.0.0.1:9`, /过长/],
    [`socks5h://user:${limit}a@127.0.0.1:9`, /过长/]
  ]) {
    assert.equal(normalizeProxyUrl(url), null);
    assert.equal(isValidProxyUrl(url), false);
    const strictFetch = createProxyFetcher({ proxyUrl: url, strictProxy: true, fallback: () => assert.fail('must not issue a direct request') });
    await assert.rejects(() => strictFetch('https://example.test/'), error);
    const fromEnvironment = createProxyFetcher({ dataDir, env: { HTTPS_PROXY: url }, strictProxy: true, fallback: () => assert.fail('must not issue a direct request') });
    await assert.rejects(() => fromEnvironment('https://example.test/'), error);
  }
  writeFileSync(join(dataDir, 'settings.json'), '\uFEFF' + JSON.stringify({ proxyEnabled: true, proxyUrl: malformed }));
  const fromSettings = createProxyFetcher({ dataDir, env: {}, strictProxy: true, fallback: () => assert.fail('must not issue a direct request') });
  await assert.rejects(() => fromSettings('https://example.test/'), /凭据编码无效/);
});

test('the OS system proxy is read from reg/scutil output and used only when settings and environment have none', t => {
  const reg = (enable, server) => `\r\nHKEY_CURRENT_USER\\...\\Internet Settings\r\n    ProxyEnable    REG_DWORD    ${enable}\r\n    ProxyServer    REG_SZ    ${server}\r\n    ProxyOverride    REG_SZ    localhost;127.*\r\n`;
  assert.equal(parseSystemProxy('win32', reg('0x1', '127.0.0.1:7890')), 'http://127.0.0.1:7890');
  assert.equal(parseSystemProxy('win32', reg('0x1', 'http=127.0.0.1:7890;https=127.0.0.1:7891;socks=127.0.0.1:7892')), 'http://127.0.0.1:7891');
  assert.equal(parseSystemProxy('win32', reg('0x1', 'socks=127.0.0.1:7892')), '', 'WinINet socks= is SOCKS4');
  assert.equal(parseSystemProxy('win32', reg('0x0', '127.0.0.1:7890')), '', 'disabled');
  const scutil = '<dictionary> {\n  HTTPEnable : 0\n  HTTPSEnable : 1\n  HTTPSPort : 1082\n  HTTPSProxy : 127.0.0.1\n  SOCKSEnable : 1\n  SOCKSPort : 1080\n  SOCKSProxy : 127.0.0.1\n}\n';
  assert.equal(parseSystemProxy('darwin', scutil), 'http://127.0.0.1:1082');
  assert.equal(parseSystemProxy('darwin', scutil.replace('HTTPSEnable : 1', 'HTTPSEnable : 0')), 'socks5://127.0.0.1:1080');
  assert.equal(parseSystemProxy('linux', scutil), '');

  const dataDir = mkdtempSync(join(tmpdir(), 'agy-system-proxy-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const systemProxy = () => 'http://127.0.0.1:7890';
  assert.equal(resolveEffectiveProxyConfig({ dataDir, env: {}, systemProxy }).proxyUrl, 'http://127.0.0.1:7890');
  assert.equal(resolveEffectiveProxyConfig({ dataDir, env: {}, systemProxy: () => 'not a url', strictProxy: true }).proxyUrl, '');
  assert.equal(resolveEffectiveProxyConfig({ dataDir, env: { HTTPS_PROXY: 'http://127.0.0.1:9999' }, systemProxy }).proxyUrl, 'http://127.0.0.1:9999');
  writeFileSync(join(dataDir, 'settings.json'), JSON.stringify({ proxyEnabled: true, proxyUrl: 'http://127.0.0.1:7897' }));
  assert.equal(resolveEffectiveProxyConfig({ dataDir, env: {}, systemProxy }).proxyUrl, 'http://127.0.0.1:7897');
});
