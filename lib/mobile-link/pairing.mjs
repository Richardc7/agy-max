import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  randomUUID,
  timingSafeEqual
} from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { LINK_ERRORS, LinkClosedError, LinkRemoteError } from './link-peer.mjs';
import { MOBILE_LINK_DEFAULTS, normalizeMobileLinkConfig } from './settings.mjs';

export const PAIRING_SCHEME = 'baocode';
export const PAIRING_VERSION = 2;
export const DEFAULT_OFFER_TTL_MS = 10 * 60 * 1000;

const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const SAFETY_CODE_DOMAIN = Buffer.from('baocode-safety-v2', 'utf8');
const BASE64URL_RE = /^[A-Za-z0-9_-]+={0,2}$/;
const HEX64_RE = /^[0-9a-fA-F]{64}$/;
const PUSH_TOKEN_RE = /^[0-9a-f]{64,200}$/i;
const FORBIDDEN_NOTICE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function toUint8Array(bytes, label = 'bytes') {
  if (bytes instanceof Uint8Array) return bytes;
  if (Array.isArray(bytes)) return Uint8Array.from(bytes);
  throw new TypeError(`${label} must be a Uint8Array, Buffer, or byte array`);
}

function assertKeyLength(bytes, expected, label) {
  const arr = toUint8Array(bytes, label);
  if (arr.length !== expected) {
    throw new RangeError(`${label} must be ${expected} bytes, got ${arr.length}`);
  }
  return arr;
}

/**
 * Encode raw bytes as unpadded base64url text.
 */
export function encodeKey(bytes) {
  return Buffer.from(toUint8Array(bytes)).toString('base64url');
}

/**
 * Decode base64url text (padded or unpadded) into a Uint8Array.
 * Rejects malformed characters or invalid base64 lengths.
 */
export function decodeKey(text) {
  if (typeof text !== 'string') {
    throw new TypeError('Key text must be a string');
  }
  const trimmed = text.trim();
  if (!trimmed || !BASE64URL_RE.test(trimmed)) {
    throw new Error('Invalid base64url encoding');
  }
  const unpadded = trimmed.replace(/=+$/, '');
  const padLen = trimmed.length - unpadded.length;
  if (unpadded.length % 4 === 1) {
    throw new Error('Invalid base64url length');
  }
  if (padLen > 0 && (unpadded.length + padLen) % 4 !== 0) {
    throw new Error('Invalid base64url padding');
  }
  return new Uint8Array(Buffer.from(unpadded, 'base64url'));
}

/**
 * Derive the 32-byte Ed25519 public key from a 32-byte private key seed.
 * Bit-for-bit identical to `@number0/iroh` SecretKey.fromBytes(seed).public().
 */
export function derivePublicKey(privateKey) {
  const seed = assertKeyLength(privateKey, 32, 'privateKey');
  const pkcs8Der = Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(seed)]);
  const privKeyObj = createPrivateKey({ key: pkcs8Der, format: 'der', type: 'pkcs8' });
  const spkiDer = createPublicKey(privKeyObj).export({ format: 'der', type: 'spki' });
  return new Uint8Array(spkiDer.subarray(spkiDer.length - 32));
}

export function deviceIdOf(publicKey) {
  const pub = assertKeyLength(publicKey, 32, 'publicKey');
  return Buffer.from(pub).toString('hex');
}

export function keyOfDeviceId(id) {
  if (typeof id !== 'string' || !HEX64_RE.test(id)) return null;
  return new Uint8Array(Buffer.from(id, 'hex'));
}

/**
 * Human-readable key fingerprint: first 16 bytes of SHA-256(publicKey)
 * rendered as 8 groups of 4 uppercase hex digits separated by single spaces.
 */
export function fingerprintOf(publicKey) {
  const pub = assertKeyLength(publicKey, 32, 'publicKey');
  const hex = createHash('sha256').update(pub).digest().subarray(0, 16).toString('hex').toUpperCase();
  const groups = [];
  for (let i = 0; i < hex.length; i += 4) {
    groups.push(hex.slice(i, i + 4));
  }
  return groups.join(' ');
}

/**
 * Compute the 4x3-digit pairing safety code from both public keys (desktop first):
 * SHA256("baocode-safety-v2" || desktopPub32 || phonePub32), first 12 bytes split
 * into 4 big-endian 24-bit integers modulo 1000, zero-padded to 3 digits each.
 */
export function safetyCode(desktopPubKey, phonePubKey) {
  const desktop = assertKeyLength(desktopPubKey, 32, 'desktopPubKey');
  const phone = assertKeyLength(phonePubKey, 32, 'phonePubKey');
  const digest = createHash('sha256')
    .update(SAFETY_CODE_DOMAIN)
    .update(desktop)
    .update(phone)
    .digest();

  const groups = [];
  for (let i = 0; i < 4; i++) {
    const offset = i * 3;
    const value = ((digest[offset] << 16) | (digest[offset + 1] << 8) | digest[offset + 2]) % 1000;
    groups.push(String(value).padStart(3, '0'));
  }
  return groups;
}

export function formatSafetyCode(groups) {
  return Array.isArray(groups) ? groups.join('  ') : '';
}

export function constantTimeEqual(a, b) {
  const bufA = Buffer.from(toUint8Array(a, 'a'));
  const bufB = Buffer.from(toUint8Array(b, 'b'));
  if (bufA.length !== bufB.length) return false;
  if (bufA.length === 0) return true;
  return timingSafeEqual(bufA, bufB);
}

export function identityFromPrivateKey(privateKey) {
  const seed = new Uint8Array(assertKeyLength(privateKey, 32, 'privateKey'));
  const publicKey = derivePublicKey(seed);
  return Object.freeze({
    kind: 'ed25519',
    privateKey: seed,
    publicKey,
    id: deviceIdOf(publicKey),
    publicKeyB64: encodeKey(publicKey),
    fingerprint: fingerprintOf(publicKey)
  });
}

export function generateIdentity() {
  return identityFromPrivateKey(randomBytes(32));
}

/**
 * Encode a PairingOffer into `baocode://pair?d=<base64url(JSON)>`.
 */
export function encodePairingOfferUri(offer) {
  const key = assertKeyLength(offer.key, 32, 'offer.key');
  const token = toUint8Array(offer.token, 'offer.token');
  const direct = Boolean(offer.direct);
  const expiresSec = Number.isInteger(offer.expiresSec)
    ? offer.expiresSec
    : Math.floor(Number(offer.expiresAt) / 1000);

  const payload = {
    v: PAIRING_VERSION,
    n: String(offer.name ?? ''),
    k: encodeKey(key),
    t: encodeKey(token),
    x: expiresSec,
    r: direct ? [] : (Array.isArray(offer.relays) ? offer.relays.filter((x) => typeof x === 'string') : []),
    a: Array.isArray(offer.addrs) ? offer.addrs.filter((x) => typeof x === 'string') : []
  };
  if (direct) {
    payload.d = true;
  }

  const encoded = encodeKey(Buffer.from(JSON.stringify(payload), 'utf8'));
  return `${PAIRING_SCHEME}://pair?d=${encoded}`;
}

export function createPairingOffer({
  name = '',
  key,
  token = null,
  expiresAt = null,
  ttlMs = DEFAULT_OFFER_TTL_MS,
  relays = [],
  addrs = [],
  direct = false,
  now = Date.now()
} = {}) {
  const pubKey = new Uint8Array(assertKeyLength(key, 32, 'key'));
  const tokenBytes = token ? new Uint8Array(toUint8Array(token, 'token')) : new Uint8Array(randomBytes(16));
  const effectiveDirect = Boolean(direct);
  const effectiveRelays = effectiveDirect ? [] : [...relays];
  const effectiveAddrs = [...addrs];
  const expMs = Number.isFinite(expiresAt) ? Math.floor(expiresAt) : Math.floor(now + ttlMs);
  const expiresSec = Math.floor(expMs / 1000);

  const offer = {
    v: PAIRING_VERSION,
    name: String(name ?? ''),
    key: pubKey,
    id: deviceIdOf(pubKey),
    token: tokenBytes,
    expiresAt: expiresSec * 1000,
    expiresSec,
    relays: effectiveRelays,
    addrs: effectiveAddrs,
    direct: effectiveDirect,
    uri: '',
    isExpired(atMs = Date.now()) {
      return atMs >= this.expiresAt;
    },
    remainingSeconds(atMs = Date.now()) {
      return Math.max(0, Math.ceil((this.expiresAt - atMs) / 1000));
    }
  };
  offer.uri = encodePairingOfferUri(offer);
  return offer;
}

/**
 * Parse and validate a `baocode://pair?d=...` URI.
 */
export function parsePairingOfferUri(text) {
  if (typeof text !== 'string') {
    throw new Error('Not a pairing code');
  }
  let url;
  try {
    url = new URL(text.trim());
  } catch {
    throw new Error('Not a pairing code');
  }
  if (url.protocol !== `${PAIRING_SCHEME}:` || url.hostname !== 'pair') {
    throw new Error('Not a pairing code');
  }
  const dataParam = url.searchParams.get('d');
  if (!dataParam) {
    throw new Error('Not a pairing code');
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(decodeKey(dataParam)).toString('utf8'));
  } catch {
    throw new Error('Not a pairing code');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Not a pairing code');
  }

  if (typeof payload.v === 'number' && payload.v !== PAIRING_VERSION) {
    const err = new Error(`Unsupported pairing code version: ${payload.v}`);
    err.code = 'PAIRING_VERSION';
    err.version = payload.v;
    err.older = payload.v < PAIRING_VERSION;
    throw err;
  }

  if (
    payload.v !== PAIRING_VERSION ||
    typeof payload.n !== 'string' ||
    typeof payload.k !== 'string' ||
    typeof payload.t !== 'string' ||
    !Number.isInteger(payload.x)
  ) {
    throw new Error('Not a pairing code');
  }

  let pubKey;
  let token;
  try {
    pubKey = decodeKey(payload.k);
    token = decodeKey(payload.t);
  } catch {
    throw new Error('Not a pairing code');
  }
  if (pubKey.length !== 32) {
    throw new Error('Not a pairing code');
  }

  return createPairingOffer({
    name: payload.n,
    key: pubKey,
    token,
    expiresAt: payload.x * 1000,
    relays: Array.isArray(payload.r) ? payload.r.filter((x) => typeof x === 'string') : [],
    addrs: Array.isArray(payload.a) ? payload.a.filter((x) => typeof x === 'string') : [],
    direct: payload.d === true
  });
}

const WINDOWS_REPLACE_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RENAME_RETRY_DELAYS_MS = Object.freeze([0, 10, 25, 50, 100]);

function sleepSyncMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return;
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      // Fallback busy wait if SharedArrayBuffer is unavailable.
    }
  }
}

function renameWithRetry(srcPath, destPath) {
  for (let i = 0; i < RENAME_RETRY_DELAYS_MS.length; i++) {
    const delay = RENAME_RETRY_DELAYS_MS[i];
    if (delay > 0) sleepSyncMs(delay);
    try {
      renameSync(srcPath, destPath);
      return;
    } catch (err) {
      const retryable = process.platform === 'win32' && WINDOWS_REPLACE_ERRORS.has(err?.code);
      if (!retryable || i === RENAME_RETRY_DELAYS_MS.length - 1) throw err;
    }
  }
}

function writeAtomicPrivateJson(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${randomUUID()}.tmp`;
  const text = `${JSON.stringify(data, null, 2)}\n`;
  try {
    writeFileSync(tmpPath, text, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    if (process.platform !== 'win32') {
      try {
        chmodSync(tmpPath, 0o600);
      } catch {
        // Ignore chmod failure on filesystems without POSIX permissions.
      }
    }
    renameWithRetry(tmpPath, filePath);
  } finally {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      // Best-effort cleanup of temp file.
    }
  }
}

function readJsonSafe(filePath) {
  try {
    if (!existsSync(filePath)) return null;
    const raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Validate and normalize a paired device's push notification settings.
 * Returns `null` when `token` is missing, empty, or fails `/^[0-9a-f]{64,200}$/i`.
 */
export function normalizePushConfig(rawPush) {
  if (!rawPush || typeof rawPush !== 'object' || Array.isArray(rawPush)) return null;
  const token = typeof rawPush.token === 'string' ? rawPush.token : '';
  if (!PUSH_TOKEN_RE.test(token)) return null;

  const normalized = {
    token,
    sandbox: rawPush.sandbox === true,
    bots: rawPush.bots === true,
    notices: {}
  };

  if (typeof rawPush.needsInput === 'string' && rawPush.needsInput.length > 0) {
    normalized.needsInput = rawPush.needsInput;
  }
  if (typeof rawPush.done === 'string' && rawPush.done.length > 0) {
    normalized.done = rawPush.done;
  }

  if (rawPush.notices && typeof rawPush.notices === 'object' && !Array.isArray(rawPush.notices)) {
    for (const [key, value] of Object.entries(rawPush.notices)) {
      if (FORBIDDEN_NOTICE_KEYS.has(key)) continue;
      if (typeof value === 'string' && value.length > 0) {
        normalized.notices[key] = value;
      }
    }
  }

  return normalized;
}

/**
 * Deterministic 31-bit FNV-1a notification ID from a UTF-8 notification key,
 * allowing new alerts for the same session to replace earlier ones.
 */
export function pushNotificationIdOf(key) {
  const bytes = Buffer.from(String(key ?? ''), 'utf8');
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash = Math.imul((hash ^ bytes[i]) >>> 0, 0x01000193) >>> 0;
  }
  return hash & 0x7fffffff;
}

function clonePushConfig(push) {
  if (!push) return null;
  const copy = {
    token: push.token,
    sandbox: Boolean(push.sandbox),
    bots: Boolean(push.bots),
    notices: { ...(push.notices || {}) }
  };
  if (push.needsInput) copy.needsInput = push.needsInput;
  if (push.done) copy.done = push.done;
  return copy;
}

function serializePushConfig(push) {
  if (!push) return undefined;
  const out = { token: push.token };
  if (push.sandbox) out.sandbox = true;
  if (push.needsInput) out.needsInput = push.needsInput;
  if (push.done) out.done = push.done;
  if (push.bots) out.bots = true;
  if (push.notices && Object.keys(push.notices).length > 0) {
    out.notices = { ...push.notices };
  }
  return out;
}

function resolveDeviceId(idOrPubKey) {
  if (typeof idOrPubKey !== 'string') return null;
  const trimmed = idOrPubKey.trim();
  if (!trimmed) return null;
  if (HEX64_RE.test(trimmed)) return trimmed.toLowerCase();
  try {
    const decoded = decodeKey(trimmed);
    if (decoded.length === 32) return deviceIdOf(decoded);
  } catch {
    return null;
  }
  return null;
}

function toPublicPhoneSnapshot(phone) {
  return {
    id: phone.id,
    key: phone.key,
    name: phone.name,
    system: phone.system,
    pairedAt: phone.pairedAt,
    lastSeen: phone.lastSeen,
    pushEnabled: Boolean(phone.push?.token)
  };
}

function deserializePhone(entry) {
  if (!entry || typeof entry !== 'object') return null;
  let pubKey = null;
  if (typeof entry.key === 'string') {
    try {
      const decoded = decodeKey(entry.key);
      if (decoded.length === 32) pubKey = decoded;
    } catch {
      pubKey = null;
    }
  }
  if (!pubKey && typeof entry.id === 'string') {
    pubKey = keyOfDeviceId(entry.id);
  }
  if (!pubKey) return null;

  const id = deviceIdOf(pubKey);
  const pairedAt = Number.isFinite(entry.pairedAt) ? Math.floor(entry.pairedAt) : 0;
  const lastSeen = Number.isFinite(entry.lastSeen) ? Math.floor(entry.lastSeen) : pairedAt;
  const push = normalizePushConfig(entry.push);
  return {
    id,
    key: encodeKey(pubKey),
    name: typeof entry.name === 'string' ? entry.name : '',
    system: typeof entry.system === 'string' ? entry.system : '',
    pairedAt,
    lastSeen,
    push
  };
}

/**
 * Manages Ed25519 identity persistence (`mobile-link.json`, mode 0600),
 * paired phone records, module config, QR pairing offers, and the active
 * pairing confirmation state machine.
 */
export function createPairingManager({
  dataDir = '',
  storePath = '',
  offerTtlMs = DEFAULT_OFFER_TTL_MS,
  now = () => Date.now(),
  onChange = null
} = {}) {
  const filePath = storePath || (dataDir ? join(dataDir, 'module_data', 'mobile-link', 'mobile-link.json') : '');
  const legacyFilePath = !storePath && dataDir ? join(dataDir, 'mobile-link.json') : '';

  let identity = null;
  let config = normalizeMobileLinkConfig(MOBILE_LINK_DEFAULTS);
  const phones = new Map();
  let offer = null;
  let offerTimer = null;
  let pending = null;
  let loaded = false;
  let persisted = false;

  function emitChange() {
    if (typeof onChange === 'function') {
      try {
        onChange();
      } catch {
        // Isolate observer errors.
      }
    }
  }

  function clearOfferTimer() {
    if (offerTimer) {
      clearTimeout(offerTimer);
      offerTimer = null;
    }
  }

  function save() {
    if (!filePath || !identity) return;
    const payload = {
      version: PAIRING_VERSION,
      identity: {
        kind: 'ed25519',
        privateKey: encodeKey(identity.privateKey)
      },
      phones: Array.from(phones.values()).map((phone) => {
        const record = {
          id: phone.id,
          key: phone.key,
          name: phone.name,
          system: phone.system,
          pairedAt: phone.pairedAt,
          lastSeen: phone.lastSeen
        };
        const serializedPush = serializePushConfig(phone.push);
        if (serializedPush) record.push = serializedPush;
        return record;
      }),
      config
    };
    writeAtomicPrivateJson(filePath, payload);
    persisted = true;
  }

  function load() {
    const primaryExists = Boolean(filePath && existsSync(filePath));
    const legacyExists = !primaryExists && Boolean(legacyFilePath && existsSync(legacyFilePath));
    const readPath = primaryExists ? filePath : (legacyExists ? legacyFilePath : '');
    const fileExists = Boolean(readPath);
    const raw = fileExists ? readJsonSafe(readPath) : null;
    let recoveredIdentity = null;

    if (raw?.identity?.kind === 'ed25519' && typeof raw.identity.privateKey === 'string') {
      try {
        recoveredIdentity = identityFromPrivateKey(decodeKey(raw.identity.privateKey));
      } catch {
        recoveredIdentity = null;
      }
    }

    identity = recoveredIdentity || generateIdentity();
    phones.clear();
    if (recoveredIdentity && Array.isArray(raw?.phones)) {
      for (const entry of raw.phones) {
        const phone = deserializePhone(entry);
        if (phone) phones.set(phone.id, phone);
      }
    }

    config = normalizeMobileLinkConfig(raw?.config || {}, MOBILE_LINK_DEFAULTS);
    loaded = true;
    persisted = Boolean(primaryExists && recoveredIdentity);
    return { identity, phones: getPhones(), config: getConfig() };
  }

  function ensurePersisted() {
    ensureLoaded();
    if (!filePath) return false;
    if (!persisted || !existsSync(filePath)) {
      save();
      return true;
    }
    return false;
  }

  function ensureLoaded() {
    if (!loaded) load();
  }

  function getIdentity() {
    ensureLoaded();
    return identity;
  }

  function getConfig() {
    ensureLoaded();
    return { ...config, mobileLinkRelays: [...config.mobileLinkRelays] };
  }

  function updateConfig(patch = {}) {
    ensureLoaded();
    config = normalizeMobileLinkConfig(patch, config);
    save();
    emitChange();
    return getConfig();
  }

  function getPhones() {
    ensureLoaded();
    return Array.from(phones.values())
      .map(toPublicPhoneSnapshot)
      .sort((a, b) => b.pairedAt - a.pairedAt);
  }

  function isPaired(phoneId) {
    ensureLoaded();
    const resolved = resolveDeviceId(phoneId);
    return Boolean(resolved && phones.has(resolved));
  }

  function getPhone(phoneId) {
    ensureLoaded();
    const resolved = resolveDeviceId(phoneId);
    const found = resolved ? phones.get(resolved) : null;
    return found ? toPublicPhoneSnapshot(found) : null;
  }

  function touchPhone(phoneId, { name, system, lastSeen } = {}) {
    ensureLoaded();
    const resolved = resolveDeviceId(phoneId);
    const existing = resolved ? phones.get(resolved) : null;
    if (!existing) return null;
    const updated = {
      ...existing,
      name: typeof name === 'string' && name.trim() ? name.trim() : existing.name,
      system: typeof system === 'string' && system.trim() ? system.trim() : existing.system,
      lastSeen: Number.isFinite(lastSeen) ? Math.floor(lastSeen) : now()
    };
    phones.set(resolved, updated);
    save();
    emitChange();
    return toPublicPhoneSnapshot(updated);
  }

  function setDevicePush(pubKeyOrId, rawPush) {
    ensureLoaded();
    const resolved = resolveDeviceId(pubKeyOrId);
    const existing = resolved ? phones.get(resolved) : null;
    if (!existing) {
      return { ok: false, id: resolved || '', pushEnabled: false, changed: false };
    }
    const nextPush = normalizePushConfig(rawPush);
    const prevJson = JSON.stringify(serializePushConfig(existing.push) || null);
    const nextJson = JSON.stringify(serializePushConfig(nextPush) || null);
    if (prevJson === nextJson) {
      return {
        ok: true,
        id: existing.id,
        key: existing.key,
        pushEnabled: Boolean(nextPush),
        changed: false
      };
    }
    const updated = { ...existing, push: nextPush };
    phones.set(resolved, updated);
    save();
    emitChange();
    return {
      ok: true,
      id: existing.id,
      key: existing.key,
      pushEnabled: Boolean(nextPush),
      changed: true
    };
  }

  function getDevicePush(pubKeyOrId) {
    ensureLoaded();
    const resolved = resolveDeviceId(pubKeyOrId);
    const existing = resolved ? phones.get(resolved) : null;
    return existing ? clonePushConfig(existing.push) : null;
  }

  function clearDevicePushByToken(token) {
    ensureLoaded();
    if (typeof token !== 'string' || !token) return 0;
    let cleared = 0;
    for (const [id, phone] of phones.entries()) {
      if (phone.push?.token === token) {
        phones.set(id, { ...phone, push: null });
        cleared++;
      }
    }
    if (cleared > 0) {
      save();
      emitChange();
    }
    return cleared;
  }

  function getOffer() {
    ensureLoaded();
    if (!offer) return null;
    if (offer.isExpired(now())) {
      offer = null;
      clearOfferTimer();
      return null;
    }
    return offer;
  }

  function getPending() {
    ensureLoaded();
    if (!pending) return null;
    return {
      connId: pending.connId,
      id: pending.id,
      name: pending.name,
      system: pending.system,
      codeGroups: [...pending.codeGroups],
      safetyCode: formatSafetyCode(pending.codeGroups),
      needsApproval: pending.needsApproval,
      approved: pending.approved,
      waitingApproval: Boolean(pending.confirmDeferred)
    };
  }

  function beginPairing({ name = '', relays = [], addrs = [], direct = false, ttlMs = offerTtlMs } = {}) {
    ensureLoaded();
    ensurePersisted();
    const currentNow = now();
    offer = createPairingOffer({
      name,
      key: identity.publicKey,
      relays,
      addrs,
      direct,
      ttlMs,
      now: currentNow
    });

    clearOfferTimer();
    const delay = Math.max(1, offer.expiresAt - currentNow);
    offerTimer = setTimeout(() => {
      offerTimer = null;
      if (offer && offer.isExpired(now())) {
        offer = null;
        emitChange();
      }
    }, delay);
    offerTimer.unref?.();

    emitChange();
    return offer;
  }

  function finalizePending(entry, deviceInfo) {
    const timestamp = now();
    const record = {
      id: entry.id,
      key: encodeKey(entry.remoteKey),
      name: entry.name,
      system: entry.system,
      pairedAt: timestamp,
      lastSeen: timestamp,
      push: null
    };
    phones.set(record.id, record);
    pending = null;
    offer = null;
    clearOfferTimer();
    save();
    emitChange();
    return {
      paired: true,
      phone: toPublicPhoneSnapshot(record),
      response: { device: deviceInfo }
    };
  }

  function rejectActivePending(reasonError) {
    if (!pending) return null;
    const active = pending;
    pending = null;
    if (active.confirmDeferred) {
      active.confirmDeferred.reject(reasonError);
    }
    return active.connId;
  }

  function endPairing() {
    ensureLoaded();
    offer = null;
    clearOfferTimer();
    const rejectedConnId = rejectActivePending(new LinkRemoteError(LINK_ERRORS.rejected, 'Turned down'));
    emitChange();
    return { rejectedConnId };
  }

  function handleHello({ connId, remoteKey, params = {}, deviceInfo = {} } = {}) {
    ensureLoaded();
    const phoneKey = new Uint8Array(assertKeyLength(remoteKey, 32, 'remoteKey'));
    const phoneId = deviceIdOf(phoneKey);
    const name = typeof params?.name === 'string' ? params.name : '';
    const system = typeof params?.system === 'string' ? params.system : '';

    if (phones.has(phoneId)) {
      const updated = touchPhone(phoneId, { name, system, lastSeen: now() });
      return {
        paired: true,
        acks: params?.ack === true,
        phone: updated,
        response: { device: deviceInfo }
      };
    }

    const activeOffer = getOffer();
    const rawToken = typeof params?.token === 'string' ? params.token : null;

    if (rawToken === null && params?.request === true) {
      if (!activeOffer) {
        throw new LinkRemoteError(LINK_ERRORS.notPairing, 'Not pairing a phone now');
      }
      if (pending && pending.connId !== connId) {
        throw new LinkRemoteError(LINK_ERRORS.busy, 'Another phone is pairing');
      }
      pending = {
        connId,
        id: phoneId,
        remoteKey: phoneKey,
        name,
        system,
        codeGroups: safetyCode(identity.publicKey, phoneKey),
        needsApproval: true,
        approved: false,
        confirmDeferred: null,
        confirmDeviceInfo: deviceInfo
      };
      emitChange();
      return {
        paired: false,
        pairing: true,
        needsApproval: true,
        response: {
          device: deviceInfo,
          pairing: true,
          approval: true
        }
      };
    }

    if (rawToken === null) {
      throw new LinkRemoteError(LINK_ERRORS.unpaired, 'Not paired');
    }

    let decodedToken = null;
    try {
      decodedToken = decodeKey(rawToken);
    } catch {
      decodedToken = null;
    }

    if (!activeOffer || !decodedToken || !constantTimeEqual(decodedToken, activeOffer.token)) {
      throw new LinkRemoteError(LINK_ERRORS.badToken, 'The code is not shown, or has expired');
    }

    if (pending && pending.connId !== connId) {
      throw new LinkRemoteError(LINK_ERRORS.busy, 'Another phone is pairing');
    }

    pending = {
      connId,
      id: phoneId,
      remoteKey: phoneKey,
      name,
      system,
      codeGroups: safetyCode(identity.publicKey, phoneKey),
      needsApproval: false,
      approved: false,
      confirmDeferred: null,
      confirmDeviceInfo: deviceInfo
    };
    emitChange();
    return {
      paired: false,
      pairing: true,
      needsApproval: false,
      response: {
        device: deviceInfo,
        pairing: true
      }
    };
  }

  async function handleConfirm({ connId, deviceInfo = {} } = {}) {
    ensureLoaded();
    if (!pending || pending.connId !== connId) {
      throw new LinkRemoteError(LINK_ERRORS.unpaired, 'Not pairing');
    }

    pending.confirmDeviceInfo = deviceInfo;
    if (pending.needsApproval && !pending.approved) {
      if (!pending.confirmDeferred) {
        let resolve;
        let reject;
        const promise = new Promise((res, rej) => {
          resolve = res;
          reject = rej;
        });
        pending.confirmDeferred = { promise, resolve, reject };
        emitChange();
      }
      return pending.confirmDeferred.promise;
    }

    return finalizePending(pending, deviceInfo);
  }

  function approvePending(id = '') {
    ensureLoaded();
    if (!pending || !pending.needsApproval) {
      return { approved: false, completed: false, phone: null };
    }
    if (id && pending.id !== id) {
      return { approved: false, completed: false, phone: null };
    }
    pending.approved = true;
    if (pending.confirmDeferred) {
      const active = pending;
      const result = finalizePending(active, active.confirmDeviceInfo);
      active.confirmDeferred.resolve(result);
      return { approved: true, completed: true, phone: result.phone };
    }
    emitChange();
    return { approved: true, completed: false, phone: null };
  }

  function rejectPending(id = '') {
    ensureLoaded();
    if (!pending) return { rejected: false, rejectedConnId: null };
    if (id && pending.id !== id) return { rejected: false, rejectedConnId: null };
    offer = null;
    clearOfferTimer();
    const rejectedConnId = rejectActivePending(new LinkRemoteError(LINK_ERRORS.rejected, 'Turned down'));
    emitChange();
    return { rejected: true, rejectedConnId };
  }

  function onConnectionClosed(connId) {
    if (!pending || pending.connId !== connId) return false;
    rejectActivePending(new LinkClosedError('gone'));
    emitChange();
    return true;
  }

  function unpairPhone(phoneId) {
    ensureLoaded();
    const resolved = resolveDeviceId(phoneId);
    const existing = resolved ? phones.get(resolved) : null;
    if (!existing) return { removed: false, phone: null };
    phones.delete(resolved);
    save();
    emitChange();
    return { removed: true, phone: toPublicPhoneSnapshot(existing) };
  }

  function dispose() {
    clearOfferTimer();
    rejectActivePending(new LinkClosedError('disposed'));
    offer = null;
  }

  return {
    storePath: filePath,
    load,
    ensurePersisted,
    getIdentity,
    getConfig,
    updateConfig,
    getPhones,
    isPaired,
    getPhone,
    touchPhone,
    setDevicePush,
    getDevicePush,
    clearDevicePushByToken,
    getOffer,
    getPending,
    beginPairing,
    endPairing,
    handleHello,
    handleConfirm,
    approvePending,
    rejectPending,
    onConnectionClosed,
    unpairPhone,
    dispose
  };
}
