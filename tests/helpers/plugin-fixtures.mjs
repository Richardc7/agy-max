import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { gzipBundle } from '../../lib/package.mjs';
import { bundleSigningPayload, keyIdOf } from '../../packages/core/plugin-trust.mjs';
import { CORE_API_VERSION } from '../../packages/core/catalog.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// A throwaway signing key, so tests never need the real release key.
export function makeSigner() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const keyId = keyIdOf(spki);
  return {
    keys: { [keyId]: spki },
    sign: bytes => ({ alg: 'ed25519', keyId, value: sign(null, Buffer.from(bytes), privateKey).toString('base64') })
  };
}

// A gzipped plugin bundle in the release format; `signer: null` leaves it unsigned.
export function pluginBundle(signer, id, version, files = {}, { coreApi = CORE_API_VERSION, manifest = {} } = {}) {
  const all = { 'module.json': JSON.stringify({ id, version, coreApi, ...manifest }), ...files };
  const list = Object.entries(all)
    .map(([path, content]) => {
      const bytes = Buffer.from(content);
      return { path, sha256: sha256(bytes), size: bytes.length, data: bytes.toString('base64') };
    })
    .sort((a, b) => a.path.localeCompare(b.path, 'en'));
  const bundle = { format: 1, kind: 'agy-max-module', id, version, files: list };
  if (signer) bundle.signature = signer.sign(bundleSigningPayload(bundle));
  return gzipBundle(bundle);
}

// A signed catalog plus its assets, the way the plugins repository publishes a release.
export function release(signer, plugins, { tag = 'plugins-test', publishedAt = '2026-12-12T00:00:00.000Z', coreApi = CORE_API_VERSION } = {}) {
  const assets = {};
  // `meta` is what the plugins repository copies from module.json into the catalog (displayName, category, ...).
  const entries = plugins.map(({ id, version, bytes, recommended = false, coreApi: api = coreApi, meta = {} }) => {
    const asset = `agy-plugin-${id}-v${version}.bundle.gz`;
    assets[asset] = bytes;
    return { ...meta, id, version, coreApi: api, asset, sha256: sha256(bytes), bytes: bytes.length, recommended };
  });
  const catalogBytes = Buffer.from(JSON.stringify({ format: 1, kind: 'agy-max-plugin-catalog', tag, publishedAt, plugins: entries }, null, 2));
  const signature = signer.sign(catalogBytes);
  return { tag, catalogBytes, signature, sig: JSON.stringify(signature), assets };
}

export function offlineCollection(rel) {
  const bundles = Object.fromEntries(Object.entries(rel.assets).map(([name, bytes]) => [name, Buffer.from(bytes).toString('base64')]));
  return gzipSync(JSON.stringify({ format: 1, kind: 'agy-max-plugin-collection', catalog: rel.catalogBytes.toString('utf8'), signature: rel.signature, bundles }));
}

// Serves one release like github.com/<owner>/agy-max-plugins/releases does. `offline` makes every request fail.
export function fakeGithub(state) {
  const calls = [];
  const fetcher = async url => {
    calls.push(url);
    if (state.offline) throw new Error('offline');
    const rel = state.release;
    const send = bytes => new Response(bytes);
    if (url.endsWith('/releases/latest/download/catalog.json')) return send(rel.catalogBytes);
    if (url.endsWith('/releases/latest/download/catalog.json.sig')) return send(rel.sig);
    const m = url.match(/\/releases\/download\/([^/]+)\/([^/]+)$/);
    if (m && decodeURIComponent(m[1]) === rel.tag && rel.assets[m[2]]) return send(state.tamper?.[m[2]] || rel.assets[m[2]]);
    return new Response('missing', { status: 404 });
  };
  return { fetcher, calls };
}
