import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  accessSync,
  chmodSync,
  constants as fsConstants,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { createRequire } from 'node:module';
import { isIPv4, isIPv6 } from 'node:net';
import { homedir, networkInterfaces } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, gunzipSync, inflateRawSync } from 'node:zlib';
import { LinkClosedError } from './link-peer.mjs';
import { encodeKey, deviceIdOf, keyOfDeviceId } from './pairing.mjs';
import {
  MOBILE_LINK_META,
  isValidDirectPort,
  parsePublicAddress,
  parseRelayUrl
} from './settings.mjs';

export const LINK_ALPN = 'baocode/link/2';
export const LINK_ALPN_BYTES = Object.freeze(Array.from(Buffer.from(LINK_ALPN, 'utf8')));

export const FRAME_HEADER_BYTES = 5;
export const MAX_FRAME_BYTES = 32 * 1024 * 1024;
export const FRAME_FLAG_DEFLATED = 1;
export const COMPRESS_MIN_BYTES = 1024;
export const COMPRESS_MIN_SAVINGS = 16;

export const MDNS_SERVICE_TYPE = '_baocode._tcp';

const READ_CHUNK_SIZE = 64 * 1024;
const ONLINE_WAIT_MS = 1500;

function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (Array.isArray(data)) return Buffer.from(data);
  if (typeof data === 'string') return Buffer.from(data, 'utf8');
  throw new TypeError('Frame payload must be a Buffer, Uint8Array, byte array, or string');
}

/**
 * Encode a payload into the 5-byte framed wire format:
 * `[u32 BE bodyLength][u8 flags (bit 0 = raw deflate)][body]`.
 */
export function encodeFrame(payload, { raw = false } = {}) {
  const input = toBuffer(payload);
  if (input.length > MAX_FRAME_BYTES) {
    throw new RangeError(`Frame payload ${input.length} bytes exceeds limit ${MAX_FRAME_BYTES}`);
  }

  let flags = 0;
  let body = input;
  if (!raw && input.length >= COMPRESS_MIN_BYTES) {
    const compressed = deflateRawSync(input, { level: 3 });
    if (compressed.length + COMPRESS_MIN_SAVINGS <= input.length) {
      flags = FRAME_FLAG_DEFLATED;
      body = compressed;
    }
  }

  const frame = Buffer.allocUnsafe(FRAME_HEADER_BYTES + body.length);
  frame.writeUInt32BE(body.length, 0);
  frame.writeUInt8(flags, 4);
  body.copy(frame, FRAME_HEADER_BYTES);
  return frame;
}

/**
 * Parse a 5-byte frame header and enforce the 32MB limit.
 */
export function decodeFrameHeader(headerBytes) {
  const header = toBuffer(headerBytes);
  if (header.length < FRAME_HEADER_BYTES) {
    throw new RangeError(`Frame header requires ${FRAME_HEADER_BYTES} bytes, got ${header.length}`);
  }
  const length = header.readUInt32BE(0);
  const flags = header[4];
  if (length > MAX_FRAME_BYTES) {
    throw new RangeError(`Frame length ${length} bytes exceeds limit ${MAX_FRAME_BYTES}`);
  }
  return { length, flags };
}

/**
 * Decode a frame body according to its flags, with zip-bomb protection
 * capped at `MAX_FRAME_BYTES`.
 */
export function decodeFrameBody(flags, bodyBytes) {
  const body = toBuffer(bodyBytes);
  if ((flags & FRAME_FLAG_DEFLATED) === 0) {
    if (body.length > MAX_FRAME_BYTES) {
      throw new RangeError(`Frame body ${body.length} bytes exceeds limit ${MAX_FRAME_BYTES}`);
    }
    return Buffer.from(body);
  }

  let inflated;
  try {
    inflated = inflateRawSync(body, { maxOutputLength: MAX_FRAME_BYTES });
  } catch (err) {
    if (err?.code === 'ERR_BUFFER_TOO_LARGE') {
      throw new RangeError(`Inflated frame exceeds limit ${MAX_FRAME_BYTES} bytes`);
    }
    throw new Error(`Failed to inflate frame body: ${err?.message || err}`);
  }

  if (inflated.length > MAX_FRAME_BYTES) {
    throw new RangeError(`Inflated frame ${inflated.length} bytes exceeds limit ${MAX_FRAME_BYTES}`);
  }
  return inflated;
}

/**
 * Decode a single complete frame buffer into `{ flags, payload }`.
 */
export function decodeFrame(frameBytes) {
  const buf = toBuffer(frameBytes);
  const { length, flags } = decodeFrameHeader(buf);
  if (buf.length < FRAME_HEADER_BYTES + length) {
    throw new RangeError(`Truncated frame: expected ${FRAME_HEADER_BYTES + length} bytes, got ${buf.length}`);
  }
  const body = buf.subarray(FRAME_HEADER_BYTES, FRAME_HEADER_BYTES + length);
  return { flags, payload: decodeFrameBody(flags, body) };
}

/**
 * Check whether an `ip:port`, `[ipv6]:port`, or bare IP belongs to a private,
 * loopback, link-local, or CGNAT (100.64/10) network.
 */
export function isLanAddress(address) {
  if (typeof address !== 'string' || !address) return false;
  let host = address.trim();
  if (host.startsWith('[')) {
    const closeIdx = host.indexOf(']');
    if (closeIdx <= 1) return false;
    host = host.slice(1, closeIdx);
  } else if (host.includes(':') && host.indexOf(':') === host.lastIndexOf(':')) {
    host = host.slice(0, host.indexOf(':'));
  }

  const zoneIdx = host.indexOf('%');
  if (zoneIdx !== -1) host = host.slice(0, zoneIdx);
  host = host.toLowerCase();

  if (isIPv6(host)) {
    return (
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb')
    );
  }

  if (!isIPv4(host)) return false;
  const parts = host.split('.').map(Number);
  const [a, b] = parts;
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b < 128)
  );
}

/**
 * Classify `@number0/iroh` PathSnapshot array into `{ kind, rttMs, relay, remoteAddr }`.
 */
export function classifyPath(paths, fallbackRttMs = null) {
  const list = Array.isArray(paths) ? paths : [];
  const selected = list.find((p) => p && p.isSelected) || list[0] || null;
  if (!selected) {
    return {
      kind: 'none',
      rttMs: Number.isFinite(fallbackRttMs) ? Math.round(fallbackRttMs) : null,
      relay: null,
      remoteAddr: null
    };
  }

  const rawRtt = Number.isFinite(selected.rttMs)
    ? selected.rttMs
    : (Number.isFinite(selected.stats?.rttMs) ? selected.stats.rttMs : fallbackRttMs);
  const rttMs = Number.isFinite(rawRtt) ? Math.round(rawRtt) : null;
  const remoteAddr = typeof selected.remoteAddr === 'string' ? selected.remoteAddr : null;

  if (selected.isRelay) {
    return {
      kind: 'relay',
      rttMs,
      relay: remoteAddr,
      remoteAddr
    };
  }

  return {
    kind: remoteAddr && isLanAddress(remoteAddr) ? 'lan' : 'direct',
    rttMs,
    relay: null,
    remoteAddr
  };
}

function isUsableDirectSocket(addr) {
  if (typeof addr !== 'string' || !addr) return false;
  const lower = addr.toLowerCase();
  if (lower.startsWith('0.0.0.0:') || lower.startsWith('[::]:') || lower.startsWith('127.') || lower.startsWith('[::1]:')) {
    return false;
  }
  if (lower.startsWith('[fe80:') || lower.includes('%')) return false;
  return true;
}

function collectOsLanAddrs(port) {
  if (!Number.isInteger(port) || port <= 0) return [];
  const out = [];
  const ifaces = networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (!entry || entry.internal) continue;
      if (entry.family === 'IPv4' && isIPv4(entry.address)) {
        out.push(`${entry.address}:${port}`);
      } else if (entry.family === 'IPv6' && isIPv6(entry.address)) {
        const lower = entry.address.toLowerCase();
        if (!lower.startsWith('fe80') && !lower.includes('%')) {
          out.push(`[${lower}]:${port}`);
        }
      }
    }
  }
  return out;
}

/**
 * Partition and cap advertised addresses (`lan` first, reserving up to half of
 * `limit` for manual/public addresses so virtual adapters cannot crowd them out).
 */
export function selectAdvertiseAddrs({
  discoveredAddrs = [],
  publicAddress = '',
  directPort = 47200,
  limit = 8
} = {}) {
  const parsedManual = publicAddress ? parsePublicAddress(publicAddress) : null;
  const manualAddr = parsedManual ? parsedManual.withDefaultPort(directPort) : null;

  const lanAddrs = [];
  const publicAddrs = [];
  const seen = new Set();

  if (manualAddr) {
    seen.add(manualAddr);
    publicAddrs.push(manualAddr);
  }

  for (const raw of discoveredAddrs) {
    if (!isUsableDirectSocket(raw) || seen.has(raw)) continue;
    seen.add(raw);
    if (isLanAddress(raw)) {
      lanAddrs.push(raw);
    } else {
      publicAddrs.push(raw);
    }
  }

  // Prefer IPv4 LAN addresses before IPv6 LAN addresses.
  lanAddrs.sort((a, b) => Number(a.startsWith('[')) - Number(b.startsWith('[')));

  let addrs;
  if (lanAddrs.length + publicAddrs.length <= limit) {
    addrs = [...lanAddrs, ...publicAddrs];
  } else {
    const reservedPublic = Math.min(publicAddrs.length, Math.floor(limit / 2));
    const lanCount = Math.min(lanAddrs.length, limit - reservedPublic);
    const pubCount = Math.min(publicAddrs.length, limit - lanCount);
    addrs = [...lanAddrs.slice(0, lanCount), ...publicAddrs.slice(0, pubCount)];
  }

  return { addrs, lanAddrs, publicAddrs };
}

export function formatAdvertTxt({ publicKey, pairing = false } = {}) {
  return {
    v: '2',
    k: encodeKey(publicKey),
    p: pairing ? '1' : '0'
  };
}

/**
 * Optional macOS mDNS advertiser using system `dns-sd -R` (no shell).
 * Safely operates as a no-op on non-macOS platforms.
 */
export function createLanAdvertiser({ platform = process.platform, spawnFn = spawn } = {}) {
  const supported = platform === 'darwin';
  let child = null;
  let current = null;
  let exitHookRegistered = false;

  function killChild(proc) {
    if (!proc || proc.killed || proc.exitCode !== null) return;
    try {
      proc.kill('SIGTERM');
    } catch {
      return;
    }
    const forceTimer = setTimeout(() => {
      if (proc.exitCode === null) {
        try {
          proc.kill('SIGKILL');
        } catch {
          // Process already exited.
        }
      }
    }, 1500);
    forceTimer.unref?.();
  }

  function onProcessExit() {
    if (child) {
      killChild(child);
      child = null;
    }
  }

  function stop() {
    current = null;
    if (child) {
      const prev = child;
      child = null;
      killChild(prev);
    }
    if (exitHookRegistered) {
      process.removeListener('exit', onProcessExit);
      exitHookRegistered = false;
    }
  }

  function start({ name = '', publicKey, port, pairing = false } = {}) {
    if (!supported) {
      return { active: false, supported: false };
    }
    if (!publicKey || !Number.isInteger(port) || port <= 0 || port > 65535) {
      stop();
      return { active: false, supported: true };
    }

    const txt = formatAdvertTxt({ publicKey, pairing });
    const serviceName = String(name || 'Antigravity').trim().slice(0, 63) || 'Antigravity';
    const nextSpec = { name: serviceName, port, v: txt.v, k: txt.k, p: txt.p };

    if (
      current &&
      child &&
      child.exitCode === null &&
      current.name === nextSpec.name &&
      current.port === nextSpec.port &&
      current.k === nextSpec.k &&
      current.p === nextSpec.p
    ) {
      return { active: true, supported: true, spec: { ...current } };
    }

    stop();
    current = nextSpec;

    const args = [
      '-R',
      serviceName,
      MDNS_SERVICE_TYPE,
      'local',
      String(port),
      `v=${txt.v}`,
      `k=${txt.k}`,
      `p=${txt.p}`
    ];

    try {
      const proc = spawnFn('dns-sd', args, { stdio: 'ignore' });
      child = proc;
      proc.unref?.();
      if (!exitHookRegistered) {
        process.on('exit', onProcessExit);
        exitHookRegistered = true;
      }
      proc.on?.('error', () => {
        if (child === proc) {
          child = null;
          current = null;
        }
      });
      proc.on?.('exit', () => {
        if (child === proc) {
          child = null;
          current = null;
        }
      });
      return { active: true, supported: true, spec: { ...current } };
    } catch {
      child = null;
      current = null;
      return { active: false, supported: true };
    }
  }

  return {
    supported,
    start,
    update: start,
    stop,
    isActive: () => Boolean(child && child.exitCode === null),
    getCurrent: () => (current ? { ...current } : null)
  };
}

const IROH_VERSION = '1.2.0';
const IROH_DOWNLOAD_TIMEOUT_MS = 60_000;
const WORKER_READY_TIMEOUT_MS = 8_000;
const WORKER_STOP_TIMEOUT_MS = 3_000;
const WORKER_RPC_TIMEOUT_MS = 150_000;
const ELECTRON_PATH_RE = /(?:Antigravity\.app|Electron\.app|Antigravity Helper|Electron Helper|\/Contents\/Frameworks\/|(?:^|[\\/])(?:Antigravity|Electron)\.exe$)/i;
const NATIVE_LOAD_ERROR_RE = /(?:Team ID|code signature|not valid for use in process|Library Validation|ERR_DLOPEN_FAILED|dlopen\(|symbol not found)/i;
const PORT_CONFLICT_RE = /EADDRINUSE|address already in use|port\s+\d+\s+.*in use|already bound|only one usage of each socket address/i;
const KNOWN_TRANSPORT_ERROR_CODES = new Set([
  'SYSTEM_NODE_UNAVAILABLE',
  'IROH_PLATFORM_UNSUPPORTED',
  'IROH_INSTALL_FAILED',
  'IROH_NATIVE_UNAVAILABLE',
  'PORT_CONFLICT'
]);

const WINDOWS_REPLACE_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RENAME_RETRY_DELAYS_MS = Object.freeze([0, 15, 40, 80, 150]);
const DEFAULT_TAR_MAX_FILES = 256;
const DEFAULT_TAR_MAX_BYTES = 128 * 1024 * 1024;
const TAR_BLOCK_SIZE = 512;

export const DEFAULT_IROH_REGISTRIES = Object.freeze([
  'https://registry.npmjs.org',
  'https://registry.npmmirror.com'
]);

export const IROH_PACKAGE_MANIFEST = Object.freeze({
  version: IROH_VERSION,
  main: Object.freeze({
    name: '@number0/iroh',
    version: IROH_VERSION,
    tarballPath: `@number0/iroh/-/iroh-${IROH_VERSION}.tgz`,
    integrity: 'sha512-pZoVnL+8nK4DQG3owF5UQ/LcIjg7m2Ue1oeEUEhLsNt9RHtEFxiASNSPopOdsRfjRimJ/e6zjQ0k3iYE6N1hZQ=='
  }),
  platforms: Object.freeze({
    'darwin-arm64': Object.freeze({
      name: '@number0/iroh-darwin-arm64',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-darwin-arm64/-/iroh-darwin-arm64-${IROH_VERSION}.tgz`,
      integrity: 'sha512-91oxmPrYiCnU0APp/Ky0mgNOxaIukQDFUvxth32TDq38vJs0lDX9ppAsWrkCA+4A/kJnAt1hc7YhIKcIGD3xOA=='
    }),
    'win32-x64-msvc': Object.freeze({
      name: '@number0/iroh-win32-x64-msvc',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-win32-x64-msvc/-/iroh-win32-x64-msvc-${IROH_VERSION}.tgz`,
      integrity: 'sha512-3ltCadoaZzrRM9OmPcfwPpqwF/DBXlzhwsOIXITtpFEFfRISgvbqyhmMCaiumpyXxFeGTCfpwvUJ40i+sE0sVQ=='
    }),
    'win32-arm64-msvc': Object.freeze({
      name: '@number0/iroh-win32-arm64-msvc',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-win32-arm64-msvc/-/iroh-win32-arm64-msvc-${IROH_VERSION}.tgz`,
      integrity: 'sha512-2srn9OquRffLD1bQiCDRLr3T1yxmc9xc3k4oLgEMWU+lZnaMONRS2r46cTXN1b/bGsSc82TjGCO/urauXZjQcQ=='
    }),
    'linux-x64-gnu': Object.freeze({
      name: '@number0/iroh-linux-x64-gnu',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-linux-x64-gnu/-/iroh-linux-x64-gnu-${IROH_VERSION}.tgz`,
      integrity: 'sha512-SkZUe/dqv7J1kY3Af0Cu07ldfdstEDOz6F3yIKwMw/EpabhaE3fvdDbiDQoiMxbwgIiJMspChHRMZeC88Td3QQ=='
    }),
    'linux-x64-musl': Object.freeze({
      name: '@number0/iroh-linux-x64-musl',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-linux-x64-musl/-/iroh-linux-x64-musl-${IROH_VERSION}.tgz`,
      integrity: 'sha512-UnZHStWdFZgylftmX2IHF+VKkrkbEhK+amkOf7A9Z3JPrqkbF5em3UW3uyDK3qfhcc9Ijc3nnYKxym+BkOLPjQ=='
    }),
    'linux-arm64-gnu': Object.freeze({
      name: '@number0/iroh-linux-arm64-gnu',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-linux-arm64-gnu/-/iroh-linux-arm64-gnu-${IROH_VERSION}.tgz`,
      integrity: 'sha512-LEenFEMMWLnlyFy8++cYq+s7/nibFgFzs1kGDk7WvFDyxT3U2z0W0+hjENzDiS1iCtH8+zesdDdFxuQtxjJHYg=='
    }),
    'linux-arm64-musl': Object.freeze({
      name: '@number0/iroh-linux-arm64-musl',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-linux-arm64-musl/-/iroh-linux-arm64-musl-${IROH_VERSION}.tgz`,
      integrity: 'sha512-YgCWpz80VOTJRtAUsTKFgLYtd7tfWwrRCD0uk3/xG4z+AjiY5c49toeDFTJJ/3SF5Q8qmjWGjpcUk6B1E55D4w=='
    }),
    'linux-arm-gnueabihf': Object.freeze({
      name: '@number0/iroh-linux-arm-gnueabihf',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-linux-arm-gnueabihf/-/iroh-linux-arm-gnueabihf-${IROH_VERSION}.tgz`,
      integrity: 'sha512-PTi5YyxjkLluzVec5Q0NJqRUaYcVT76sZ0SaM10HFGlwlTIniYO7DYUGTLs+XcByUBcE7Ph5xkyvoLmB1mOF4A=='
    }),
    'linux-arm-musleabihf': Object.freeze({
      name: '@number0/iroh-linux-arm-musleabihf',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-linux-arm-musleabihf/-/iroh-linux-arm-musleabihf-${IROH_VERSION}.tgz`,
      integrity: 'sha512-IwOPvWOEyX6ZMHjctDaZyWVV2kJSXx57DRN2l5Qg/cEQjY5zWO4IMFvjw075IKrQk+VpU6RrEEI++2w2Gci1dA=='
    }),
    'android-arm64': Object.freeze({
      name: '@number0/iroh-android-arm64',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-android-arm64/-/iroh-android-arm64-${IROH_VERSION}.tgz`,
      integrity: 'sha512-etoVzrsoPAij+XhD+BECISJKYUG6eW+XS43I5P4SD+nqAIJ6XnMTy/Brwayuj8ERoRaFLClL8bb++v5883TcrA=='
    }),
    'android-arm-eabi': Object.freeze({
      name: '@number0/iroh-android-arm-eabi',
      version: IROH_VERSION,
      tarballPath: `@number0/iroh-android-arm-eabi/-/iroh-android-arm-eabi-${IROH_VERSION}.tgz`,
      integrity: 'sha512-T8Hp4G1ewh/7AUI8DBHi596Rlr9zZZzPA3CpN58XSSQBxUEpiqxtZoYmEa3w6QgVw1o5IQrEgAUxLN7ogBtnig=='
    })
  })
});

let cachedIrohModule = null;
let cachedSystemNode = null;
const inflightIrohInstalls = new Map();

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

function classifyTransportErrorCode(err) {
  if (err && typeof err === 'object' && typeof err.code === 'string' && KNOWN_TRANSPORT_ERROR_CODES.has(err.code)) {
    return err.code;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (PORT_CONFLICT_RE.test(msg)) return 'PORT_CONFLICT';
  return (err && typeof err === 'object' && typeof err.code === 'string') ? err.code : '';
}

function createErrorNotifier(emitter, onError) {
  return (err) => {
    if (typeof onError === 'function') {
      try {
        onError(err);
      } catch {
        // Isolate callback error.
      }
    }
    if (emitter.listenerCount('error') > 0) {
      emitter.emit('error', err);
    }
  };
}

function createWriteSerializer() {
  let chain = Promise.resolve();
  return (task) => {
    const run = chain.then(task);
    chain = run.catch(() => {});
    return run;
  };
}

export function buildNonElectronEnv(extraPaths = [], baseEnv = process.env, platform = process.platform) {
  const env = {};
  for (const [k, v] of Object.entries(baseEnv || {})) {
    if (v === undefined) continue;
    if (
      k === 'ELECTRON_RUN_AS_NODE' ||
      k === 'NODE_OPTIONS' ||
      k === 'VSCODE_INSPECTOR_OPTIONS' ||
      k === 'ELECTRON_NO_ASAR' ||
      /^npm_config_/i.test(k)
    ) {
      continue;
    }
    env[k] = v;
  }
  const defaultExtra = platform === 'darwin'
    ? ['/opt/homebrew/bin', '/usr/local/bin']
    : platform === 'win32'
      ? []
      : ['/usr/local/bin'];
  const currentEntries = (env.PATH || '').split(delimiter).filter(Boolean);
  const merged = [];
  const seen = new Set();
  for (const entry of [...extraPaths, ...currentEntries, ...defaultExtra]) {
    if (!entry || seen.has(entry)) continue;
    seen.add(entry);
    merged.push(entry);
  }
  if (merged.length > 0) {
    env.PATH = merged.join(delimiter);
  }
  return env;
}

export function shouldUseIrohWorker({
  forceWorker = false,
  forceInProcess = false,
  hasInjectedIroh = false,
  hasEndpointFactory = false,
  isElectron = Boolean(process.versions?.electron),
  platform = process.platform
} = {}) {
  return (
    !forceInProcess &&
    !hasInjectedIroh &&
    !hasEndpointFactory &&
    (Boolean(forceWorker) || (Boolean(isElectron) && platform === 'darwin'))
  );
}
function isNativeLoadFailure(err) {
  if (!err) return false;
  if (err.code === 'ERR_DLOPEN_FAILED') return true;
  const text = `${err.message || ''} ${err.cause?.message || ''}`;
  return NATIVE_LOAD_ERROR_RE.test(text);
}

function detectLinuxMusl() {
  if (process.platform !== 'linux') return false;
  try {
    const report = typeof process.report?.getReport === 'function' ? process.report.getReport() : null;
    if (report?.header?.glibcVersionRuntime) return false;
    if (Array.isArray(report?.sharedObjects)) {
      if (report.sharedObjects.some((f) => typeof f === 'string' && (f.includes('libc.musl-') || f.includes('ld-musl-')))) {
        return true;
      }
      return false;
    }
  } catch {
    // Fall through to filesystem probe.
  }
  try {
    return readFileSync('/usr/bin/ldd', 'utf8').includes('musl');
  } catch {
    return false;
  }
}

/**
 * Resolve the prebuilt `@number0/iroh` native platform package for the given
 * platform/arch/libc tuple, or `null` when unsupported (e.g. `darwin-x64`).
 */
export function getIrohPlatformPackage(
  platform = process.platform,
  arch = process.arch,
  { musl, manifest = IROH_PACKAGE_MANIFEST } = {}
) {
  const platforms = manifest?.platforms || IROH_PACKAGE_MANIFEST.platforms;
  if (platform === 'darwin') {
    if (arch === 'arm64') return platforms['darwin-arm64'] || null;
    return null;
  }
  if (platform === 'win32') {
    if (arch === 'x64') return platforms['win32-x64-msvc'] || null;
    if (arch === 'arm64') return platforms['win32-arm64-msvc'] || null;
    return null;
  }
  if (platform === 'linux') {
    const isMusl = typeof musl === 'boolean' ? musl : detectLinuxMusl();
    if (arch === 'x64') return platforms[isMusl ? 'linux-x64-musl' : 'linux-x64-gnu'] || null;
    if (arch === 'arm64') return platforms[isMusl ? 'linux-arm64-musl' : 'linux-arm64-gnu'] || null;
    if (arch === 'arm') return platforms[isMusl ? 'linux-arm-musleabihf' : 'linux-arm-gnueabihf'] || null;
    return null;
  }
  if (platform === 'android') {
    if (arch === 'arm64') return platforms['android-arm64'] || null;
    if (arch === 'arm') return platforms['android-arm-eabi'] || null;
    return null;
  }
  return null;
}

function compareSemverDesc(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pb[i] || 0) !== (pa[i] || 0)) return (pb[i] || 0) - (pa[i] || 0);
  }
  return 0;
}

function listVersionedNodeBins(baseDir, suffixParts) {
  if (!existsSync(baseDir)) return [];
  try {
    return readdirSync(baseDir)
      .sort(compareSemverDesc)
      .map((entry) => join(baseDir, entry, ...suffixParts));
  } catch {
    return [];
  }
}

function probeSystemNodeBinary(candidate) {
  if (typeof candidate !== 'string' || !candidate.trim()) return false;
  const trimmed = candidate.trim();
  if (ELECTRON_PATH_RE.test(trimmed)) return false;
  try {
    accessSync(trimmed, fsConstants.X_OK);
  } catch {
    return false;
  }
  try {
    const real = realpathSync(trimmed);
    if (ELECTRON_PATH_RE.test(real)) return false;
  } catch {
    // Keep going if realpath fails on special shims.
  }

  try {
    const out = execFileSync(
      trimmed,
      ['-p', 'JSON.stringify({ v: process.versions.node || "", e: Boolean(process.versions.electron) })'],
      {
        env: buildNonElectronEnv([dirname(trimmed)]),
        timeout: 3000,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true
      }
    ).trim();
    const parsed = JSON.parse(out);
    if (parsed.e) return false;
    const major = Number.parseInt(String(parsed.v).split('.')[0], 10);
    return Number.isInteger(major) && major >= 20;
  } catch {
    return false;
  }
}

/**
 * Locate a non-Electron system Node.js (>= 20) binary so macOS Electron hosts
 * subject to Hardened Runtime Library Validation can load native N-API addons
 * inside an isolated worker process. Only successful hits are cached.
 */
export function findSystemNode({ bypassCache = false, envPath = process.env.PATH, homeDir = homedir() } = {}) {
  if (!bypassCache && cachedSystemNode && existsSync(cachedSystemNode)) {
    return cachedSystemNode;
  }

  const isWin = process.platform === 'win32';
  const exeName = isWin ? 'node.exe' : 'node';
  const candidates = [];

  if (process.env.AGY_MAX_SYSTEM_NODE) {
    candidates.push(process.env.AGY_MAX_SYSTEM_NODE);
  }
  if (!process.versions?.electron && process.execPath) {
    candidates.push(process.execPath);
  }
  if (typeof envPath === 'string' && envPath) {
    for (const dir of envPath.split(delimiter)) {
      if (dir.trim()) candidates.push(join(dir.trim(), exeName));
    }
  }

  if (isWin) {
    if (process.env.NVM_SYMLINK) {
      candidates.push(join(process.env.NVM_SYMLINK, 'node.exe'));
    }
    candidates.push(
      join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe'),
      join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'nodejs', 'node.exe'),
      join(homeDir, 'AppData', 'Local', 'Programs', 'nodejs', 'node.exe'),
      join(homeDir, '.volta', 'bin', 'node.exe'),
      join(homeDir, 'scoop', 'shims', 'node.exe'),
      join(homeDir, 'scoop', 'apps', 'nodejs', 'current', 'node.exe'),
      join(homeDir, 'scoop', 'apps', 'nodejs-lts', 'current', 'node.exe'),
      ...listVersionedNodeBins(process.env.NVM_HOME || join(homeDir, 'AppData', 'Roaming', 'nvm'), ['node.exe']),
      ...listVersionedNodeBins(join(homeDir, 'AppData', 'Roaming', 'fnm', 'node-versions'), ['installation', 'node.exe'])
    );
  } else {
    candidates.push(
      '/opt/homebrew/bin/node',
      '/usr/local/bin/node',
      '/usr/bin/node',
      '/bin/node',
      '/opt/local/bin/node',
      join(homeDir, '.volta', 'bin', 'node'),
      join(homeDir, '.asdf', 'shims', 'node'),
      join(homeDir, '.mise', 'shims', 'node'),
      join(homeDir, '.local', 'share', 'mise', 'shims', 'node'),
      join(homeDir, '.nodenv', 'shims', 'node'),
      ...listVersionedNodeBins(join(homeDir, '.nvm', 'versions', 'node'), ['bin', 'node']),
      ...listVersionedNodeBins(join(homeDir, '.fnm', 'node-versions'), ['installation', 'bin', 'node']),
      ...listVersionedNodeBins(join(homeDir, '.local', 'share', 'fnm', 'node-versions'), ['installation', 'bin', 'node']),
      ...listVersionedNodeBins(join(homeDir, 'Library', 'Application Support', 'fnm', 'node-versions'), ['installation', 'bin', 'node']),
      ...listVersionedNodeBins(join(homeDir, '.local', 'share', 'mise', 'installs', 'node'), ['bin', 'node'])
    );
  }

  const seen = new Set();
  let found = null;
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    if (probeSystemNodeBinary(candidate)) {
      found = candidate;
      break;
    }
  }

  if (!bypassCache && found) cachedSystemNode = found;
  return found;
}

function readInstallSourceRoot(pluginRoot) {
  if (typeof pluginRoot !== 'string' || !pluginRoot.trim()) return '';
  const receiptPath = join(pluginRoot.trim(), '.agy-install.json');
  if (!existsSync(receiptPath)) return '';
  try {
    const raw = JSON.parse(readFileSync(receiptPath, 'utf8').replace(/^\uFEFF/, ''));
    const sourceRoot = typeof raw?.sourceRoot === 'string' ? raw.sourceRoot.trim() : '';
    return sourceRoot && existsSync(sourceRoot) ? sourceRoot : '';
  } catch {
    return '';
  }
}

function tryRequireIrohFromRoot(root, errors, state, expectedPlatformPkgName = '') {
  if (typeof root !== 'string' || !root.trim()) return null;
  const cleanRoot = root.trim();
  const modDir = join(cleanRoot, 'node_modules', '@number0', 'iroh');
  if (!existsSync(modDir)) return null;
  const hasExpectedPlatformPkg = !expectedPlatformPkgName || existsSync(join(cleanRoot, 'node_modules', ...expectedPlatformPkgName.split('/')));
  if (hasExpectedPlatformPkg) {
    state.foundPackageOnDisk = true;
  }
  try {
    // createRequire uses the file path as a resolution anchor; package.json need not exist.
    const req = createRequire(join(cleanRoot, 'package.json'));
    return req('@number0/iroh');
  } catch (err) {
    if (isNativeLoadFailure(err)) state.sawNativeLoadFailure = true;
    errors.push(`${cleanRoot}: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

function readTarString(buf, start, length) {
  let end = start;
  const limit = start + length;
  while (end < limit && buf[end] !== 0) end++;
  return buf.subarray(start, end).toString('utf8');
}

function parseTarNumber(buf, start, length) {
  if ((buf[start] & 0x80) !== 0) {
    let val = 0;
    for (let i = start + 1; i < start + length; i++) {
      val = val * 256 + buf[i];
    }
    return val;
  }
  const str = readTarString(buf, start, length).trim();
  if (!str) return 0;
  const parsed = Number.parseInt(str, 8);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid tar numeric field: ${str}`);
  }
  return parsed;
}

function isZeroBlock(buf, offset) {
  for (let i = 0; i < TAR_BLOCK_SIZE; i++) {
    if (buf[offset + i] !== 0) return false;
  }
  return true;
}

function verifyTarChecksum(buf, offset) {
  const stored = parseTarNumber(buf, offset + 148, 8);
  let unsignedSum = 0;
  let signedSum = 0;
  for (let i = 0; i < TAR_BLOCK_SIZE; i++) {
    const b = (i >= 148 && i < 156) ? 0x20 : buf[offset + i];
    unsignedSum += b;
    signedSum += (b << 24) >> 24;
  }
  if (stored !== unsignedSum && stored !== signedSum) {
    throw new Error(`Tar header checksum mismatch at offset ${offset}`);
  }
}

function parsePaxHeader(dataBuf) {
  const out = {};
  const text = dataBuf.toString('utf8');
  let pos = 0;
  while (pos < text.length) {
    const sp = text.indexOf(' ', pos);
    if (sp === -1) break;
    const recLen = Number.parseInt(text.slice(pos, sp), 10);
    if (!Number.isInteger(recLen) || recLen <= 0 || pos + recLen > text.length) break;
    const record = text.slice(sp + 1, pos + recLen).replace(/\n$/, '');
    const eq = record.indexOf('=');
    if (eq !== -1) {
      out[record.slice(0, eq)] = record.slice(eq + 1);
    }
    pos += recLen;
  }
  return out;
}

function resolveSafeTarTarget(destRoot, rawEntryName, stripComponents) {
  if (typeof rawEntryName !== 'string' || !rawEntryName || rawEntryName.includes('\0')) {
    throw new Error('Invalid empty or NUL tar entry path');
  }
  const normalized = rawEntryName.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`Refusing absolute tar entry path: ${rawEntryName}`);
  }
  const rawSegments = normalized.split('/');
  const cleanSegments = [];
  for (const seg of rawSegments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      throw new Error(`Refusing tar path traversal entry: ${rawEntryName}`);
    }
    cleanSegments.push(seg);
  }
  const stripped = cleanSegments.slice(stripComponents);
  if (stripped.length === 0) return null;

  const targetPath = resolve(destRoot, ...stripped);
  const rel = relative(destRoot, targetPath);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`Tar entry escapes destination directory: ${rawEntryName}`);
  }
  return targetPath;
}

function assertNoSymlinkAncestors(destRoot, targetPath) {
  const rel = relative(destRoot, targetPath);
  const parts = rel.split(sep).filter(Boolean);
  let cursor = destRoot;
  for (const part of parts) {
    cursor = join(cursor, part);
    const st = lstatSync(cursor, { throwIfNoEntry: false });
    if (st && st.isSymbolicLink()) {
      throw new Error(`Refusing write through symlink path: ${cursor}`);
    }
  }
}

/**
 * Safely unpack a `.tar.gz` archive into `destDir` using pure JS ustar/PAX parsing.
 * Rejects path traversal (`..`), absolute paths, symlinks/hardlinks, and archive bombs.
 */
export function extractTarGzSafe(
  tgzBuffer,
  destDir,
  {
    stripComponents = 1,
    maxFiles = DEFAULT_TAR_MAX_FILES,
    maxTotalBytes = DEFAULT_TAR_MAX_BYTES
  } = {}
) {
  const destRoot = resolve(destDir);
  mkdirSync(destRoot, { recursive: true });

  let tarBuf;
  try {
    tarBuf = gunzipSync(toBuffer(tgzBuffer), { maxOutputLength: maxTotalBytes + 2 * 1024 * 1024 });
  } catch (err) {
    throw new Error(`Failed to gunzip archive: ${err instanceof Error ? err.message : String(err)}`);
  }

  let offset = 0;
  let fileCount = 0;
  let totalBytes = 0;
  let nextPaxPath = null;
  let nextLongName = null;

  while (offset + TAR_BLOCK_SIZE <= tarBuf.length) {
    if (isZeroBlock(tarBuf, offset)) break;
    verifyTarChecksum(tarBuf, offset);

    const namePart = readTarString(tarBuf, offset, 100);
    const mode = parseTarNumber(tarBuf, offset + 100, 8);
    const size = parseTarNumber(tarBuf, offset + 124, 12);
    const typeflag = String.fromCharCode(tarBuf[offset + 156]);
    const prefixPart = readTarString(tarBuf, offset + 345, 155);

    const dataStart = offset + TAR_BLOCK_SIZE;
    const dataEnd = dataStart + size;
    if (dataEnd > tarBuf.length) {
      throw new Error('Truncated tar archive entry');
    }
    const nextOffset = dataStart + Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;

    if (typeflag === 'L') {
      nextLongName = tarBuf.subarray(dataStart, dataEnd).toString('utf8').replace(/\0+$/, '');
      offset = nextOffset;
      continue;
    }
    if (typeflag === 'x') {
      const pax = parsePaxHeader(tarBuf.subarray(dataStart, dataEnd));
      if (typeof pax.path === 'string' && pax.path) nextPaxPath = pax.path;
      offset = nextOffset;
      continue;
    }
    if (typeflag === 'g') {
      offset = nextOffset;
      continue;
    }

    const entryPath = nextPaxPath || nextLongName || (prefixPart ? `${prefixPart}/${namePart}` : namePart);
    nextPaxPath = null;
    nextLongName = null;

    if (typeflag === '1' || typeflag === '2') {
      throw new Error(`Refusing symlink/hardlink tar entry: ${entryPath}`);
    }
    if (typeflag !== '0' && typeflag !== '\0' && typeflag !== '5') {
      throw new Error(`Refusing unsupported tar entry type "${typeflag}": ${entryPath}`);
    }

    const targetPath = resolveSafeTarTarget(destRoot, entryPath, stripComponents);
    if (!targetPath) {
      offset = nextOffset;
      continue;
    }

    if (typeflag === '5') {
      assertNoSymlinkAncestors(destRoot, targetPath);
      mkdirSync(targetPath, { recursive: true });
      offset = nextOffset;
      continue;
    }

    fileCount++;
    if (fileCount > maxFiles) {
      throw new Error(`Archive exceeds maximum file limit (${maxFiles})`);
    }
    totalBytes += size;
    if (totalBytes > maxTotalBytes) {
      throw new Error(`Archive exceeds maximum unpacked size (${maxTotalBytes} bytes)`);
    }

    mkdirSync(dirname(targetPath), { recursive: true });
    assertNoSymlinkAncestors(destRoot, targetPath);
    writeFileSync(targetPath, tarBuf.subarray(dataStart, dataEnd));
    if (process.platform !== 'win32' && (mode & 0o111) !== 0) {
      try {
        chmodSync(targetPath, 0o755);
      } catch {
        // Ignore chmod failure on restricted filesystems.
      }
    }

    offset = nextOffset;
  }

  return { fileCount, totalBytes };
}

function verifySriSha512(buffer, expectedIntegrity) {
  if (typeof expectedIntegrity !== 'string' || !expectedIntegrity.startsWith('sha512-')) {
    return false;
  }
  const actual = `sha512-${createHash('sha512').update(buffer).digest('base64')}`;
  const a = Buffer.from(actual, 'utf8');
  const b = Buffer.from(expectedIntegrity, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function fetchTarballWithIntegrity(pkgSpec, {
  registryUrls = DEFAULT_IROH_REGISTRIES,
  fetchFn = null,
  timeoutMs = IROH_DOWNLOAD_TIMEOUT_MS
} = {}) {
  const fetcher = typeof fetchFn === 'function' ? fetchFn : globalThis.fetch;
  if (typeof fetcher !== 'function') {
    const err = new Error('Global fetch API is unavailable to download @number0/iroh');
    err.code = 'IROH_INSTALL_FAILED';
    throw err;
  }

  const urls = Array.isArray(registryUrls) && registryUrls.length > 0
    ? registryUrls.map((u) => String(u || '').trim().replace(/\/+$/, '')).filter(Boolean)
    : [...DEFAULT_IROH_REGISTRIES];

  const attemptErrors = [];
  for (const base of urls) {
    const fullUrl = `${base}/${pkgSpec.tarballPath}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    try {
      const res = await fetcher(fullUrl, {
        signal: controller.signal,
        headers: { accept: 'application/octet-stream, */*' }
      });
      if (!res || !res.ok) {
        attemptErrors.push(`${fullUrl}: HTTP ${res?.status ?? 'error'}`);
        continue;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (!verifySriSha512(buf, pkgSpec.integrity)) {
        attemptErrors.push(`${fullUrl}: SHA-512 integrity mismatch for ${pkgSpec.name}@${pkgSpec.version}`);
        continue;
      }
      return buf;
    } catch (err) {
      const reason = err?.name === 'AbortError'
        ? `timed out after ${timeoutMs}ms`
        : (err instanceof Error ? err.message : String(err));
      attemptErrors.push(`${fullUrl}: ${reason}`);
    } finally {
      clearTimeout(timer);
    }
  }

  const err = new Error(
    `Failed to download verified package ${pkgSpec.name}@${pkgSpec.version}: ${attemptErrors.join(' | ')}`
  );
  err.code = 'IROH_INSTALL_FAILED';
  throw err;
}

async function installIrohRuntime(runtimeDir, {
  platformPkg,
  manifest = IROH_PACKAGE_MANIFEST,
  registryUrls = DEFAULT_IROH_REGISTRIES,
  fetchFn = null,
  onStatusChange = null
} = {}) {
  const mainPkg = manifest?.main || IROH_PACKAGE_MANIFEST.main;
  const targetDir = resolve(runtimeDir);
  const parentDir = dirname(targetDir);
  mkdirSync(parentDir, { recursive: true });

  try {
    onStatusChange?.('installing');
  } catch {
    // Isolate observer error.
  }

  const [mainTgz, platformTgz] = await Promise.all([
    fetchTarballWithIntegrity(mainPkg, { registryUrls, fetchFn }),
    fetchTarballWithIntegrity(platformPkg, { registryUrls, fetchFn })
  ]);

  const stageDir = join(parentDir, `.stage-iroh-runtime-${randomUUID().slice(0, 8)}`);
  const backupDir = join(parentDir, `.backup-iroh-runtime-${randomUUID().slice(0, 8)}`);

  try {
    const mainDest = join(stageDir, 'node_modules', ...mainPkg.name.split('/'));
    const platformDest = join(stageDir, 'node_modules', ...platformPkg.name.split('/'));

    extractTarGzSafe(mainTgz, mainDest, { stripComponents: 1 });
    extractTarGzSafe(platformTgz, platformDest, { stripComponents: 1 });

    writeFileSync(
      join(stageDir, 'package.json'),
      `${JSON.stringify({
        name: 'agy-mobile-link-runtime',
        private: true,
        version: manifest?.version || IROH_VERSION
      }, null, 2)}\n`,
      'utf8'
    );

    const hadOld = existsSync(targetDir);
    if (hadOld) renameWithRetry(targetDir, backupDir);
    try {
      renameWithRetry(stageDir, targetDir);
    } catch (err) {
      if (hadOld) {
        try {
          renameWithRetry(backupDir, targetDir);
        } catch {
          // Best-effort rollback.
        }
      }
      throw err;
    }
    if (hadOld) {
      try {
        rmSync(backupDir, { recursive: true, force: true });
      } catch {
        // Best-effort backup cleanup.
      }
    }
  } catch (err) {
    if (err && typeof err === 'object' && !err.code) {
      err.code = 'IROH_INSTALL_FAILED';
    }
    throw err;
  } finally {
    if (existsSync(stageDir)) {
      try {
        rmSync(stageDir, { recursive: true, force: true });
      } catch {
        // Best-effort stage cleanup.
      }
    }
  }
}

function runSerializedInstall(installDir, installer) {
  const key = resolve(installDir);
  const existing = inflightIrohInstalls.get(key);
  if (existing) return existing;
  const task = Promise.resolve().then(() => installer(installDir)).finally(() => {
    inflightIrohInstalls.delete(key);
  });
  inflightIrohInstalls.set(key, task);
  return task;
}

/**
 * Dynamically load `@number0/iroh` lazily (never imported at module top-level).
 * Resolution order:
 * 1. `<runtimeDir>/node_modules` (default `<dataDir>/module_data/mobile-link/runtime/node_modules`)
 * 2. Native ESM resolution (`import('@number0/iroh')`)
 * 3. Legacy `<dataDir>/modules/mobile-link/node_modules`
 * 4. `<pluginRoot>/node_modules`
 * 5. `<sourceRoot>/node_modules` from `<pluginRoot>/.agy-install.json`
 * 6. On-demand zero-npm direct download (fetch + SHA-512 + ustar unpack) into `<runtimeDir>` when `autoInstall: true`
 */
export async function loadIrohModule({
  runtimeDir = '',
  pluginRoot = '',
  dataDir = '',
  autoInstall = false,
  bypassCache = false,
  skipSelfImport = false,
  registryUrls = DEFAULT_IROH_REGISTRIES,
  fetchFn = null,
  onStatusChange = null,
  installFn = null,
  platform = process.platform,
  arch = process.arch,
  musl = undefined,
  manifest = IROH_PACKAGE_MANIFEST
} = {}) {
  if (!bypassCache && cachedIrohModule) return cachedIrohModule;

  const errors = [];
  const state = { foundPackageOnDisk: false, sawNativeLoadFailure: false };

  const cleanDataDir = typeof dataDir === 'string' ? dataDir.trim() : '';
  const cleanPluginRoot = typeof pluginRoot === 'string' && pluginRoot.trim()
    ? pluginRoot.trim()
    : (process.env.AGY_MAX_PLUGIN_ROOT || '').trim();
  const targetRuntimeDir = typeof runtimeDir === 'string' && runtimeDir.trim()
    ? runtimeDir.trim()
    : (cleanDataDir ? join(cleanDataDir, 'module_data', 'mobile-link', 'runtime') : '');
  const legacyModuleDir = cleanDataDir ? join(cleanDataDir, 'modules', 'mobile-link') : '';
  const sourceRoot = readInstallSourceRoot(cleanPluginRoot);
  const platformPkg = getIrohPlatformPackage(platform, arch, { musl, manifest });
  const expectedPlatformPkgName = platformPkg?.name || '';

  // 1. Persistent isolated runtime directory first.
  if (targetRuntimeDir) {
    const fromRuntime = tryRequireIrohFromRoot(targetRuntimeDir, errors, state, expectedPlatformPkgName);
    if (fromRuntime) {
      if (!bypassCache) cachedIrohModule = fromRuntime;
      return fromRuntime;
    }
  }

  // 2. Native ESM resolution (dev repo / hoisted node_modules).
  if (!skipSelfImport) {
    try {
      const mod = await import('@number0/iroh');
      if (!bypassCache) cachedIrohModule = mod;
      return mod;
    } catch (err) {
      if (isNativeLoadFailure(err)) state.sawNativeLoadFailure = true;
      errors.push(`self: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3-5. Legacy module dir -> pluginRoot -> sourceRoot.
  const seenRoots = new Set(targetRuntimeDir ? [resolve(targetRuntimeDir)] : []);
  for (const root of [legacyModuleDir, cleanPluginRoot, sourceRoot]) {
    if (!root) continue;
    const key = resolve(root);
    if (seenRoots.has(key)) continue;
    seenRoots.add(key);
    const loaded = tryRequireIrohFromRoot(root, errors, state, expectedPlatformPkgName);
    if (loaded) {
      if (!bypassCache) cachedIrohModule = loaded;
      return loaded;
    }
  }

  // Fast platform preflight before making any network requests.
  if (!platformPkg) {
    const target = `${platform}-${arch}`;
    const err = new Error(
      `No prebuilt @number0/iroh binary is available for ${target}. ` +
      `Supported targets: darwin-arm64, win32-x64/arm64, and linux-x64/arm64/arm.`
    );
    err.code = 'IROH_PLATFORM_UNSUPPORTED';
    throw err;
  }

  // Never re-download when a package is already on disk or failed due to dlopen/signature checks.
  const shouldAutoInstall = Boolean(
    autoInstall &&
    targetRuntimeDir &&
    !state.foundPackageOnDisk &&
    !state.sawNativeLoadFailure
  );
  if (shouldAutoInstall) {
    try {
      const installer = typeof installFn === 'function'
        ? (dir) => {
            try { onStatusChange?.('installing'); } catch {}
            return installFn(dir);
          }
        : (dir) => installIrohRuntime(dir, {
            platformPkg,
            manifest,
            registryUrls,
            fetchFn,
            onStatusChange
          });
      await runSerializedInstall(targetRuntimeDir, installer);
      const installed = tryRequireIrohFromRoot(targetRuntimeDir, errors, state);
      if (installed) {
        if (!bypassCache) cachedIrohModule = installed;
        return installed;
      }
      const postErr = new Error(
        `Downloaded @number0/iroh runtime into ${targetRuntimeDir}, but native binding failed to load: ${errors.join(' | ')}`
      );
      postErr.code = state.sawNativeLoadFailure ? 'IROH_NATIVE_UNAVAILABLE' : 'IROH_INSTALL_FAILED';
      throw postErr;
    } catch (err) {
      if (err && typeof err === 'object' && KNOWN_TRANSPORT_ERROR_CODES.has(err.code)) {
        throw err;
      }
      const wrappedInstall = new Error(
        `Failed to download @number0/iroh runtime: ${err instanceof Error ? err.message : String(err)}`
      );
      wrappedInstall.code = 'IROH_INSTALL_FAILED';
      throw wrappedInstall;
    }
  }

  const target = `${platform}-${arch}`;
  const wrapped = new Error(
    `Failed to load @number0/iroh native binding for ${target}. ` +
    `Causes: ${errors.join(' | ')}`
  );
  wrapped.code = 'IROH_NATIVE_UNAVAILABLE';
  throw wrapped;
}

function isCleanFinishedEarly(err) {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\bFinishedEarly\(\s*0\s*\)/.test(msg);
}

/**
 * Wrap a QUIC BiStream (`{ send, recv }`) with 5-byte framed reading/writing,
 * automatic raw-deflate compression, zip-bomb safe decoding, and serialized writes.
 */
export function wrapBiStream(biStream) {
  const { send: sendHalf, recv: recvHalf } = biStream;
  let leftover = Buffer.alloc(0);
  const enqueueWrite = createWriteSerializer();
  let sendFinished = false;
  let streamReset = false;

  async function readExactBuffered(count, { allowCleanEof = false } = {}) {
    if (count === 0) return Buffer.alloc(0);
    if (leftover.length >= count) {
      const out = leftover.subarray(0, count);
      leftover = leftover.subarray(count);
      return out;
    }

    if (typeof recvHalf.read === 'function') {
      const chunks = [];
      let total = 0;
      if (leftover.length > 0) {
        chunks.push(leftover);
        total = leftover.length;
        leftover = Buffer.alloc(0);
      }

      while (total < count) {
        const want = Math.max(READ_CHUNK_SIZE, count - total);
        let chunk;
        try {
          chunk = await recvHalf.read(want);
        } catch (err) {
          throw new LinkClosedError(err instanceof Error ? err.message : String(err));
        }
        if (!chunk || chunk.length === 0) {
          if (total === 0 && allowCleanEof) return null;
          throw new LinkClosedError(`Stream ended early after ${total} of ${count} bytes`);
        }
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        chunks.push(buf);
        total += buf.length;
      }

      const combined = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, total);
      if (combined.length > count) {
        leftover = combined.subarray(count);
        return combined.subarray(0, count);
      }
      return combined;
    }

    if (typeof recvHalf.readExact === 'function') {
      try {
        const raw = await recvHalf.readExact(count);
        const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
        if (buf.length === 0 && allowCleanEof) return null;
        if (buf.length < count) {
          throw new LinkClosedError(`Stream ended early after ${buf.length} of ${count} bytes`);
        }
        return buf;
      } catch (err) {
        if (allowCleanEof && isCleanFinishedEarly(err)) return null;
        throw new LinkClosedError(err instanceof Error ? err.message : String(err));
      }
    }

    throw new TypeError('RecvStream must implement read() or readExact()');
  }

  async function readMessage() {
    if (streamReset) return null;
    const header = await readExactBuffered(FRAME_HEADER_BYTES, { allowCleanEof: true });
    if (header === null) return null;
    const { length, flags } = decodeFrameHeader(header);
    const body = length === 0 ? Buffer.alloc(0) : await readExactBuffered(length, { allowCleanEof: false });
    return decodeFrameBody(flags, body);
  }

  function send(payload, { raw = false } = {}) {
    if (streamReset || sendFinished) {
      return Promise.reject(new LinkClosedError('stream closed'));
    }
    const frame = encodeFrame(payload, { raw });
    return enqueueWrite(async () => {
      if (streamReset || sendFinished) throw new LinkClosedError('stream closed');
      await sendHalf.writeAll(Array.from(frame));
    });
  }

  function sendRaw(payload) {
    return send(payload, { raw: true });
  }

  function finish() {
    if (streamReset || sendFinished) return Promise.resolve();
    sendFinished = true;
    return enqueueWrite(async () => {
      await sendHalf.finish?.();
    });
  }

  function reset(code = 0n) {
    if (streamReset) return;
    streamReset = true;
    sendFinished = true;
    const bigCode = typeof code === 'bigint' ? code : BigInt(code);
    try {
      Promise.resolve(sendHalf.reset?.(bigCode)).catch(() => {});
    } catch {
      // Ignore already-closed send stream.
    }
    try {
      Promise.resolve(recvHalf.stop?.(bigCode)).catch(() => {});
    } catch {
      // Ignore already-closed recv stream.
    }
  }

  return {
    send,
    sendRaw,
    readMessage,
    finish,
    reset,
    async *[Symbol.asyncIterator]() {
      while (true) {
        const msg = await readMessage();
        if (msg === null) return;
        yield msg;
      }
    }
  };
}

/**
 * Shared connection stream-queue, waiter, path, and close-event dispatcher
 * reused by `wrapConnection`, `createMemoryConnectionPair`, and worker proxy connections.
 */
function createConnectionState({
  remoteKey,
  remote = deviceIdOf(remoteKey),
  initialPath = { kind: 'none', rttMs: null, relay: null, remoteAddr: null },
  onBeforeClose = null
}) {
  let closed = false;
  let closeReason = '';
  let resolveClosed;
  const closedPromise = new Promise((resolve) => {
    resolveClosed = resolve;
  });

  const queuedStreams = [];
  const streamWaiters = [];
  const streamListeners = new Set();
  const pathListeners = new Set();
  const closeListeners = new Set();
  let currentPath = { ...initialPath };

  function emitPath(nextPath, { force = false } = {}) {
    if (!nextPath) return;
    if (
      !force &&
      nextPath.kind === currentPath.kind &&
      nextPath.rttMs === currentPath.rttMs &&
      nextPath.relay === currentPath.relay &&
      nextPath.remoteAddr === currentPath.remoteAddr
    ) {
      return;
    }
    currentPath = { ...nextPath };
    for (const listener of [...pathListeners]) {
      try {
        listener({ ...currentPath });
      } catch {
        // Isolate listener error.
      }
    }
  }

  function deliverStream(stream) {
    if (streamWaiters.length > 0) {
      streamWaiters.shift().resolve(stream);
      return;
    }
    if (streamListeners.size > 0) {
      for (const listener of [...streamListeners]) {
        try {
          listener(stream);
        } catch {
          // Isolate listener error.
        }
      }
      return;
    }
    queuedStreams.push(stream);
  }

  function markClosed(reason = 'closed') {
    if (closed) return false;
    closed = true;
    closeReason = String(reason || 'closed');
    if (typeof onBeforeClose === 'function') {
      try {
        onBeforeClose(closeReason);
      } catch {
        // Isolate teardown hook error.
      }
    }
    while (streamWaiters.length > 0) {
      streamWaiters.shift().resolve(null);
    }
    for (const listener of [...closeListeners]) {
      try {
        listener(closeReason);
      } catch {
        // Isolate listener error.
      }
    }
    closeListeners.clear();
    pathListeners.clear();
    streamListeners.clear();
    resolveClosed(closeReason);
    return true;
  }

  function acceptStream(timeoutMs = 10_000) {
    if (queuedStreams.length > 0) {
      return Promise.resolve(queuedStreams.shift());
    }
    if (closed) return Promise.resolve(null);

    return new Promise((resolve, reject) => {
      let timer = null;
      const waiter = {
        resolve(stream) {
          if (timer) clearTimeout(timer);
          resolve(stream);
        }
      };
      streamWaiters.push(waiter);

      if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        timer = setTimeout(() => {
          const idx = streamWaiters.indexOf(waiter);
          if (idx !== -1) streamWaiters.splice(idx, 1);
          reject(new Error(`Timed out waiting for stream after ${timeoutMs}ms`));
        }, timeoutMs);
        timer.unref?.();
      }
    });
  }

  function onStream(listener) {
    if (typeof listener !== 'function') return () => {};
    streamListeners.add(listener);
    while (queuedStreams.length > 0 && streamListeners.has(listener)) {
      const next = queuedStreams.shift();
      try {
        listener(next);
      } catch {
        // Isolate listener error.
      }
    }
    return () => streamListeners.delete(listener);
  }

  function onPathChange(listener) {
    if (typeof listener !== 'function') return () => {};
    pathListeners.add(listener);
    return () => pathListeners.delete(listener);
  }

  function onClose(listener) {
    if (typeof listener !== 'function') return () => {};
    if (closed) {
      queueMicrotask(() => listener(closeReason));
      return () => {};
    }
    closeListeners.add(listener);
    return () => closeListeners.delete(listener);
  }

  return {
    remote,
    remoteKey,
    closedPromise,
    get isClosed() {
      return closed;
    },
    getPathSnapshot: () => ({ ...currentPath }),
    setPathSnapshot: (next) => {
      if (next) currentPath = { ...next };
    },
    emitPath,
    deliverStream,
    markClosed,
    acceptStream,
    onStream,
    onPathChange,
    onClose
  };
}

/**
 * Wrap a raw `@number0/iroh` Connection into a TransportConnection with buffered
 * inbound stream dispatch (first stream = control, rest = bulk) and path/RTT tracking.
 */
export function wrapConnection(rawConn) {
  const remoteKey = new Uint8Array(rawConn.remoteId().toBytes());
  let pathWatchHandle = null;

  const state = createConnectionState({
    remoteKey,
    initialPath: classifyPath(rawConn.paths?.(), rawConn.rtt?.()),
    onBeforeClose: () => {
      if (pathWatchHandle) {
        const handle = pathWatchHandle;
        pathWatchHandle = null;
        Promise.resolve(handle.stop?.()).catch(() => {});
      }
    }
  });

  if (typeof rawConn.watchPaths === 'function') {
    try {
      pathWatchHandle = rawConn.watchPaths((snapshots) => {
        state.emitPath(classifyPath(snapshots, rawConn.rtt?.()));
      });
    } catch {
      pathWatchHandle = null;
    }
  }

  if (typeof rawConn.closed === 'function') {
    Promise.resolve(rawConn.closed()).then(
      (reason) => state.markClosed(reason || 'closed'),
      (err) => state.markClosed(err instanceof Error ? err.message : 'closed')
    );
  }

  (async () => {
    try {
      while (!state.isClosed) {
        const bi = await rawConn.acceptBi();
        if (!bi) break;
        state.deliverStream(wrapBiStream(bi));
      }
    } catch (err) {
      state.markClosed(err instanceof Error ? err.message : 'connection closed');
    }
  })();

  function getPath() {
    if (!state.isClosed && typeof rawConn.paths === 'function') {
      try {
        state.setPathSnapshot(classifyPath(rawConn.paths(), rawConn.rtt?.()));
      } catch {
        // Keep last observed path when connection is closing.
      }
    }
    return state.getPathSnapshot();
  }

  async function openStream() {
    if (state.isClosed) throw new LinkClosedError('closed');
    const bi = await rawConn.openBi();
    return wrapBiStream(bi);
  }

  function close(code = 0, reason = 'closed') {
    if (state.isClosed) return;
    try {
      rawConn.close?.(BigInt(code), Array.from(Buffer.from(String(reason), 'utf8')));
    } catch {
      // Ignore double-close errors.
    }
    state.markClosed(reason);
  }

  return {
    remote: state.remote,
    remoteKey: state.remoteKey,
    get isClosed() {
      return state.isClosed;
    },
    closed: state.closedPromise,
    getPath,
    onPathChange: state.onPathChange,
    onClose: state.onClose,
    openStream,
    acceptStream: state.acceptStream,
    onStream: state.onStream,
    close
  };
}

/**
 * Create an in-memory pair of TransportConnections that execute the full 5-byte
 * framing + deflate encode/decode pipeline without opening real UDP sockets.
 */
export function createMemoryConnectionPair({
  aKey = new Uint8Array(32).fill(1),
  bKey = new Uint8Array(32).fill(2),
  path = { kind: 'lan', rttMs: 1, relay: null, remoteAddr: '127.0.0.1:47200' }
} = {}) {
  function createMemoryStreamPair() {
    function makeHalf() {
      const queue = [];
      const waiters = [];
      let ended = false;
      let err = null;
      return {
        push(frameBuf) {
          if (ended) return;
          if (waiters.length > 0) {
            waiters.shift().resolve(frameBuf);
          } else {
            queue.push(frameBuf);
          }
        },
        end(error = null) {
          if (ended) return;
          ended = true;
          err = error;
          while (waiters.length > 0) {
            const w = waiters.shift();
            if (err) w.reject(err);
            else w.resolve(null);
          }
        },
        readFrame() {
          if (queue.length > 0) return Promise.resolve(queue.shift());
          if (ended) return err ? Promise.reject(err) : Promise.resolve(null);
          return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
        }
      };
    }

    const aToB = makeHalf();
    const bToA = makeHalf();

    function makeStream(tx, rx) {
      let finished = false;
      let resetFlag = false;
      return {
        async send(payload, opts) {
          if (finished || resetFlag) throw new LinkClosedError('stream closed');
          tx.push(encodeFrame(payload, opts));
        },
        sendRaw(payload) {
          return this.send(payload, { raw: true });
        },
        async readMessage() {
          if (resetFlag) return null;
          const frame = await rx.readFrame();
          if (frame === null) return null;
          return decodeFrame(frame).payload;
        },
        async finish() {
          finished = true;
          tx.end(null);
        },
        reset() {
          if (resetFlag) return;
          resetFlag = true;
          finished = true;
          const err = new LinkClosedError('reset');
          tx.end(err);
          rx.end(err);
        },
        async *[Symbol.asyncIterator]() {
          while (true) {
            const msg = await this.readMessage();
            if (msg === null) return;
            yield msg;
          }
        }
      };
    }

    return [makeStream(aToB, bToA), makeStream(bToA, aToB)];
  }

  function makeEndpoint(peerKey) {
    let peer = null;
    const streams = new Set();
    const state = createConnectionState({
      remoteKey: new Uint8Array(peerKey),
      initialPath: path,
      onBeforeClose: () => {
        for (const s of streams) s.reset();
        streams.clear();
      }
    });

    return {
      _attach(other) {
        peer = other;
      },
      _receiveStream(stream) {
        streams.add(stream);
        state.deliverStream(stream);
      },
      _markClosed: state.markClosed,
      remote: state.remote,
      remoteKey: state.remoteKey,
      get isClosed() {
        return state.isClosed;
      },
      closed: state.closedPromise,
      getPath: state.getPathSnapshot,
      setPath(next) {
        state.emitPath(next, { force: true });
      },
      onPathChange: state.onPathChange,
      onClose: state.onClose,
      async openStream() {
        if (state.isClosed || !peer) throw new LinkClosedError('closed');
        const [mine, theirs] = createMemoryStreamPair();
        streams.add(mine);
        peer._receiveStream(theirs);
        return mine;
      },
      acceptStream: state.acceptStream,
      onStream: state.onStream,
      close(_code = 0, reason = 'closed') {
        state.markClosed(reason);
        peer?._markClosed('closed by peer');
      }
    };
  }

  const connA = makeEndpoint(bKey);
  const connB = makeEndpoint(aKey);
  connA._attach(connB);
  connB._attach(connA);
  return [connA, connB];
}

function parsePortFromSocket(socketStr) {
  if (typeof socketStr !== 'string') return null;
  const idx = socketStr.lastIndexOf(':');
  if (idx === -1) return null;
  const port = Number(socketStr.slice(idx + 1));
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
}

function resolveEffectiveRelays(relayMode, relays) {
  if (relayMode === 'direct') return [];
  const normalized = [];
  const seen = new Set();
  for (const raw of Array.isArray(relays) ? relays : []) {
    const parsed = parseRelayUrl(raw);
    if (parsed && !seen.has(parsed)) {
      seen.add(parsed);
      normalized.push(parsed);
    }
  }
  if (relayMode === 'auto') {
    for (const def of MOBILE_LINK_META.defaultRelays) {
      if (!seen.has(def)) {
        seen.add(def);
        normalized.push(def);
      }
    }
  }
  return normalized.length > 0 ? normalized : [...MOBILE_LINK_META.defaultRelays];
}

/**
 * Spawn `iroh-worker.mjs` under a non-Electron system Node.js binary and proxy
 * the full `createLinkTransport` API over JSON IPC. Used automatically inside
 * Electron hosts (e.g. Antigravity Helper with macOS Hardened Runtime Library
 * Validation) or whenever `forceWorker: true` is passed.
 */
function createWorkerLinkTransport({
  secretBytes,
  effectiveMode,
  isDirectOnly,
  configuredRelays,
  effectivePort,
  publicAddress,
  externalAddrs,
  discoverable,
  deviceName,
  pairing,
  pluginRoot,
  dataDir,
  runtimeDir = '',
  registryUrls = DEFAULT_IROH_REGISTRIES,
  autoInstall,
  systemNode = '',
  onStatusChange = null,
  onError = null
}) {
  const workerPath = fileURLToPath(new URL('./iroh-worker.mjs', import.meta.url));
  const emitter = new EventEmitter();
  const notifyError = createErrorNotifier(emitter, onError);

  const proxyConnections = new Map();
  const proxyStreams = new Map();
  const pendingReqs = new Map();

  let child = null;
  let nextReqId = 1;
  let stopping = false;
  let exitHookRegistered = false;
  let workerStderr = '';
  let lastNotifiedStatus = 'off';
  let advertState = {
    discoverable: Boolean(discoverable),
    deviceName: String(deviceName || ''),
    pairing: Boolean(pairing)
  };
  const extraExternalAddrs = new Set(Array.isArray(externalAddrs) ? externalAddrs.filter(Boolean) : []);

  let cachedInfo = {
    status: 'off',
    error: '',
    errorCode: '',
    id: '',
    publicKey: '',
    port: null,
    boundSockets: [],
    addrs: [],
    lanAddrs: [],
    publicAddrs: [],
    relays: [...configuredRelays],
    activeRelays: [],
    homeRelays: [],
    relayMode: effectiveMode,
    direct: isDirectOnly,
    online: false,
    lanDiscoverySupported: process.platform === 'darwin'
  };

  function cloneInfo(info = cachedInfo) {
    return {
      ...info,
      errorCode: info.status === 'error' ? String(info.errorCode || '') : '',
      boundSockets: [...(info.boundSockets || [])],
      addrs: [...(info.addrs || [])],
      lanAddrs: [...(info.lanAddrs || [])],
      publicAddrs: [...(info.publicAddrs || [])],
      relays: [...(info.relays || [])],
      activeRelays: [...(info.activeRelays || [])],
      homeRelays: [...(info.homeRelays || [])]
    };
  }

  function setInfo(next) {
    if (next && typeof next === 'object') {
      cachedInfo = cloneInfo({ ...cachedInfo, ...next });
    }
    const snapshot = cloneInfo();
    if (snapshot.status !== lastNotifiedStatus) {
      lastNotifiedStatus = snapshot.status;
      if (typeof onStatusChange === 'function') {
        try {
          onStatusChange(snapshot.status, snapshot);
        } catch {
          // Isolate callback error.
        }
      }
    }
    emitter.emit('change', snapshot);
  }

  function unregisterExitHook() {
    if (exitHookRegistered) {
      process.removeListener('exit', onParentExit);
      exitHookRegistered = false;
    }
  }

  function sendReq(op, args = {}, timeoutMs = WORKER_RPC_TIMEOUT_MS) {
    if (!child || !child.connected || child.exitCode !== null) {
      return Promise.reject(new LinkClosedError('iroh worker not running'));
    }
    const id = String(nextReqId++);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingReqs.delete(id);
        reject(new Error(`iroh worker op "${op}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      timer.unref?.();

      pendingReqs.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });

      try {
        child.send({ t: 'req', id, op, args });
      } catch (err) {
        pendingReqs.delete(id);
        clearTimeout(timer);
        reject(err instanceof Error ? err : new LinkClosedError(String(err)));
      }
    });
  }

  function createProxyStream(streamId) {
    const msgQueue = [];
    const msgWaiters = [];
    let ended = false;
    let endError = null;
    let sendFinished = false;
    let resetFlag = false;
    const enqueueWrite = createWriteSerializer();

    function ackConsumedFrame() {
      if (!child || !child.connected || child.exitCode !== null || resetFlag || ended) return;
      try {
        child.send({ t: 'stream.ack', streamId, count: 1 });
      } catch {
        // Ignore IPC errors while tearing down.
      }
    }

    function pushMessage(buf) {
      if (ended || resetFlag) return;
      if (msgWaiters.length > 0) {
        const waiter = msgWaiters.shift();
        ackConsumedFrame();
        waiter.resolve(buf);
      } else {
        msgQueue.push(buf);
      }
    }

    function markEnded(errorMsg = '') {
      if (ended) return;
      ended = true;
      endError = errorMsg ? new LinkClosedError(errorMsg) : null;
      proxyStreams.delete(streamId);
      while (msgWaiters.length > 0) {
        const waiter = msgWaiters.shift();
        if (endError) waiter.reject(endError);
        else waiter.resolve(null);
      }
    }

    const streamObj = {
      _pushMessage: pushMessage,
      _markEnded: markEnded,
      send(payload, { raw = false } = {}) {
        if (resetFlag || sendFinished) {
          return Promise.reject(new LinkClosedError('stream closed'));
        }
        const dataB64 = toBuffer(payload).toString('base64');
        return enqueueWrite(async () => {
          if (resetFlag || sendFinished) throw new LinkClosedError('stream closed');
          await sendReq('stream.send', { streamId, dataB64, raw: Boolean(raw) });
        });
      },
      sendRaw(payload) {
        return this.send(payload, { raw: true });
      },
      readMessage() {
        if (resetFlag) return Promise.resolve(null);
        if (msgQueue.length > 0) {
          const next = msgQueue.shift();
          ackConsumedFrame();
          return Promise.resolve(next);
        }
        if (ended) return endError ? Promise.reject(endError) : Promise.resolve(null);
        return new Promise((resolve, reject) => {
          msgWaiters.push({ resolve, reject });
        });
      },
      finish() {
        if (resetFlag || sendFinished) return Promise.resolve();
        sendFinished = true;
        return enqueueWrite(async () => {
          await sendReq('stream.finish', { streamId }).catch(() => {});
        });
      },
      reset(code = 0n) {
        if (resetFlag) return;
        resetFlag = true;
        sendFinished = true;
        markEnded('reset');
        sendReq('stream.reset', { streamId, code: Number(code) || 0 }, 3000).catch(() => {});
      },
      async *[Symbol.asyncIterator]() {
        while (true) {
          const msg = await this.readMessage();
          if (msg === null) return;
          yield msg;
        }
      }
    };

    proxyStreams.set(streamId, streamObj);
    return streamObj;
  }

  function createProxyConnection({ connId, remote, remoteKeyB64, path }) {
    const remoteKey = new Uint8Array(Buffer.from(String(remoteKeyB64 || ''), 'base64'));
    const state = createConnectionState({
      remoteKey,
      remote,
      initialPath: path || { kind: 'none', rttMs: null, relay: null, remoteAddr: null },
      onBeforeClose: () => {
        proxyConnections.delete(connId);
      }
    });

    const connObj = {
      _deliverStream: state.deliverStream,
      _updatePath: (nextPath) => state.emitPath(nextPath, { force: true }),
      _markClosed: state.markClosed,
      remote: state.remote,
      remoteKey: state.remoteKey,
      get isClosed() {
        return state.isClosed;
      },
      closed: state.closedPromise,
      getPath: state.getPathSnapshot,
      onPathChange: state.onPathChange,
      onClose: state.onClose,
      async openStream() {
        if (state.isClosed) throw new LinkClosedError('closed');
        const { streamId } = await sendReq('conn.openStream', { connId });
        return createProxyStream(streamId);
      },
      acceptStream: state.acceptStream,
      onStream: state.onStream,
      close(code = 0, reason = 'closed') {
        if (state.isClosed) return;
        state.markClosed(reason);
        sendReq('conn.close', { connId, code: Number(code) || 0, reason: String(reason || 'closed') }, 3000).catch(() => {});
      }
    };

    proxyConnections.set(connId, connObj);
    return connObj;
  }

  function handleWorkerMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'res': {
        const pending = pendingReqs.get(msg.id);
        if (!pending) return;
        pendingReqs.delete(msg.id);
        if (msg.ok) {
          pending.resolve(msg.result);
        } else {
          const err = new Error(msg.error?.message || 'iroh worker request failed');
          if (msg.error?.code) err.code = msg.error.code;
          pending.reject(err);
        }
        return;
      }
      case 'change':
        if (msg.info) setInfo(msg.info);
        return;
      case 'error': {
        const err = new Error(msg.message || 'iroh worker error');
        if (msg.code) err.code = msg.code;
        notifyError(err);
        return;
      }
      case 'conn.in': {
        const conn = createProxyConnection(msg);
        emitter.emit('connection', conn);
        return;
      }
      case 'conn.path':
        proxyConnections.get(msg.connId)?._updatePath(msg.path);
        return;
      case 'conn.close':
        proxyConnections.get(msg.connId)?._markClosed(msg.reason);
        return;
      case 'stream.in': {
        const conn = proxyConnections.get(msg.connId);
        if (!conn) return;
        const stream = createProxyStream(msg.streamId);
        conn._deliverStream(stream);
        return;
      }
      case 'stream.msg': {
        const stream = proxyStreams.get(msg.streamId);
        if (!stream) return;
        stream._pushMessage(Buffer.from(String(msg.dataB64 || ''), 'base64'));
        return;
      }
      case 'stream.end':
        proxyStreams.get(msg.streamId)?._markEnded(msg.error || '');
        return;
    }
  }

  function cleanupProxies(reason) {
    const err = new LinkClosedError(reason);
    for (const pending of pendingReqs.values()) {
      pending.reject(err);
    }
    pendingReqs.clear();
    for (const stream of [...proxyStreams.values()]) {
      stream._markEnded(reason);
    }
    proxyStreams.clear();
    for (const conn of [...proxyConnections.values()]) {
      conn._markClosed(reason);
    }
    proxyConnections.clear();
  }

  function killWorkerProcess(proc) {
    if (!proc || proc.killed || proc.exitCode !== null) return;
    try {
      if (proc.connected) proc.disconnect();
    } catch {
      // Ignore disconnect error.
    }
    try {
      proc.kill('SIGTERM');
    } catch {
      return;
    }
    const forceTimer = setTimeout(() => {
      if (proc.exitCode === null) {
        try {
          proc.kill('SIGKILL');
        } catch {
          // Process already exited.
        }
      }
    }, 1500);
    forceTimer.unref?.();
  }

  function onParentExit() {
    if (child) {
      killWorkerProcess(child);
      child = null;
    }
  }

  async function spawnWorker() {
    const nodeBin = (typeof systemNode === 'string' && systemNode.trim()) || findSystemNode();
    if (!nodeBin) {
      if (!getIrohPlatformPackage(process.platform, process.arch)) {
        const err = new Error(
          `No prebuilt @number0/iroh binary is available for ${process.platform}-${process.arch}. ` +
          `Supported targets: darwin-arm64, win32-x64/arm64, and linux-x64/arm64/arm.`
        );
        err.code = 'IROH_PLATFORM_UNSUPPORTED';
        throw err;
      }
      const err = new Error(
        'Cannot find a system Node.js (>= 20) binary to host @number0/iroh outside Electron. ' +
        'Install Node.js >= 20 (e.g. "brew install node" on macOS) and retry.'
      );
      err.code = 'SYSTEM_NODE_UNAVAILABLE';
      throw err;
    }

    workerStderr = '';
    const extraPaths = process.platform === 'win32'
      ? [dirname(nodeBin)]
      : [dirname(nodeBin), '/opt/homebrew/bin', '/usr/local/bin'];
    const proc = spawn(nodeBin, [workerPath], {
      env: buildNonElectronEnv(extraPaths),
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      serialization: 'json',
      windowsHide: true
    });

    child = proc;
    if (!exitHookRegistered) {
      process.on('exit', onParentExit);
      exitHookRegistered = true;
    }

    proc.stderr?.on('data', (chunk) => {
      workerStderr = (workerStderr + String(chunk)).slice(-2000);
    });

    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        killWorkerProcess(proc);
        reject(new Error(`Timed out waiting for iroh worker ready (${WORKER_READY_TIMEOUT_MS}ms)`));
      }, WORKER_READY_TIMEOUT_MS);
      timer.unref?.();

      const onMsg = (msg) => {
        if (msg && msg.t === 'ready') {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          proc.off('message', onMsg);
          proc.off('exit', onEarlyExit);
          proc.off('error', onSpawnErr);
          resolve();
        }
      };
      const onEarlyExit = (code, signal) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const detail = workerStderr.trim();
        reject(new Error(
          `iroh worker exited before ready (code=${code}, signal=${signal})${detail ? `: ${detail}` : ''}`
        ));
      };
      const onSpawnErr = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      };

      proc.on('message', onMsg);
      proc.once('exit', onEarlyExit);
      proc.once('error', onSpawnErr);
    });

    proc.on('message', handleWorkerMessage);
    proc.on('exit', (code, signal) => {
      const wasCurrent = child === proc;
      if (wasCurrent) {
        child = null;
        unregisterExitHook();
      }
      const detail = workerStderr.trim();
      const reason = `iroh worker exited (code=${code}, signal=${signal})${detail ? `: ${detail}` : ''}`;
      cleanupProxies(reason);
      if (wasCurrent && !stopping) {
        setInfo({
          status: 'error',
          error: reason,
          errorCode: classifyTransportErrorCode(reason),
          online: false,
          port: null,
          boundSockets: []
        });
        notifyError(new Error(reason));
      }
    });
  }

  async function start() {
    if (child && (cachedInfo.status === 'online' || cachedInfo.status === 'connecting' || cachedInfo.status === 'degraded')) {
      return cloneInfo();
    }
    stopping = false;
    setInfo({ status: 'starting', error: '', errorCode: '' });

    try {
      await spawnWorker();
      if (stopping) {
        await stop();
        return cloneInfo();
      }
      const info = await sendReq('start', {
        secretKeyB64: Buffer.from(secretBytes).toString('base64'),
        relayMode: effectiveMode,
        relays: [...configuredRelays],
        directPort: effectivePort,
        publicAddress,
        externalAddrs: [...extraExternalAddrs],
        discoverable: advertState.discoverable,
        deviceName: advertState.deviceName,
        pairing: advertState.pairing,
        pluginRoot,
        dataDir,
        runtimeDir,
        registryUrls: Array.isArray(registryUrls) ? [...registryUrls] : [...DEFAULT_IROH_REGISTRIES],
        autoInstall: Boolean(autoInstall)
      });
      if (stopping) {
        await stop();
        return cloneInfo();
      }
      setInfo(info);
      return cloneInfo();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const code = classifyTransportErrorCode(err);
      if (err && typeof err === 'object' && code && !KNOWN_TRANSPORT_ERROR_CODES.has(err.code)) {
        err.code = code;
      }
      if (child) {
        killWorkerProcess(child);
        child = null;
      }
      unregisterExitHook();
      setInfo({ status: 'error', error: message, errorCode: code, online: false });
      throw err;
    }
  }

  async function stop() {
    stopping = true;
    const proc = child;
    if (proc && proc.connected && proc.exitCode === null) {
      try {
        await sendReq('stop', {}, WORKER_STOP_TIMEOUT_MS);
      } catch {
        // Proceed with process termination below.
      }
    }

    child = null;
    cleanupProxies('shutdown');

    if (proc && proc.exitCode === null) {
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(waitTimer);
          resolve();
        };
        const waitTimer = setTimeout(finish, 2000);
        waitTimer.unref?.();
        proc.once('exit', finish);
        killWorkerProcess(proc);
      });
    }

    unregisterExitHook();

    setInfo({
      status: 'off',
      error: '',
      errorCode: '',
      port: null,
      boundSockets: [],
      addrs: [],
      lanAddrs: [],
      publicAddrs: [],
      activeRelays: [],
      homeRelays: [],
      online: false
    });
  }

  function setAdvertState(next = {}) {
    if (typeof next.discoverable === 'boolean') advertState.discoverable = next.discoverable;
    if (typeof next.deviceName === 'string') advertState.deviceName = next.deviceName;
    if (typeof next.pairing === 'boolean') advertState.pairing = next.pairing;
    if (child && child.connected) {
      sendReq('setAdvertState', advertState, 5000).catch(() => {});
    }
  }

  async function addExternalAddr(addr) {
    if (typeof addr !== 'string' || !addr.trim()) return;
    const clean = addr.trim();
    extraExternalAddrs.add(clean);
    if (child && child.connected) {
      await sendReq('addExternalAddr', { addr: clean }, 5000);
    }
  }

  async function removeExternalAddr(addr) {
    if (typeof addr !== 'string' || !addr.trim()) return false;
    const clean = addr.trim();
    extraExternalAddrs.delete(clean);
    if (child && child.connected) {
      return Boolean(await sendReq('removeExternalAddr', { addr: clean }, 5000));
    }
    return false;
  }

  async function connect(remoteIdHexOrBytes, { relays: dialRelays = [], addrs: dialAddrs = [] } = {}) {
    if (!child || !child.connected) throw new LinkClosedError('transport not started');
    const remoteId = typeof remoteIdHexOrBytes === 'string'
      ? remoteIdHexOrBytes
      : deviceIdOf(new Uint8Array(remoteIdHexOrBytes));
    const meta = await sendReq('connect', {
      remoteId,
      relays: Array.isArray(dialRelays) ? dialRelays : [],
      addrs: Array.isArray(dialAddrs) ? dialAddrs : []
    });
    return createProxyConnection(meta);
  }

  return {
    start,
    stop,
    close: stop,
    getInfo: () => cloneInfo(),
    setAdvertState,
    addExternalAddr,
    removeExternalAddr,
    connect,
    getConnections: () => [...proxyConnections.values()],
    onConnection(listener) {
      emitter.on('connection', listener);
      return () => emitter.off('connection', listener);
    },
    onChange(listener) {
      emitter.on('change', listener);
      return () => emitter.off('change', listener);
    },
    onError(listener) {
      emitter.on('error', listener);
      return () => emitter.off('error', listener);
    }
  };
}

/**
 * Create a QUIC/iroh transport endpoint for Mobile Link.
 * Automatically isolates `@number0/iroh` inside a system Node.js worker when
 * running under Electron (macOS Hardened Runtime Library Validation) or when
 * `forceWorker: true` is set. Supports dependency injection via `iroh` or
 * `endpointFactory` for unit tests.
 */
export function createLinkTransport({
  secretKey,
  relayMode = 'direct',
  relays = MOBILE_LINK_META.defaultRelays,
  directPort = 47200,
  publicAddress = '',
  externalAddrs = [],
  discoverable = true,
  deviceName = '',
  pairing = false,
  pluginRoot = '',
  dataDir = '',
  runtimeDir = '',
  registryUrls = DEFAULT_IROH_REGISTRIES,
  fetchFn = null,
  autoInstall = false,
  forceWorker = false,
  forceInProcess = false,
  systemNode = '',
  iroh = null,
  endpointFactory = null,
  advertiser = null,
  onStatusChange = null,
  onError = null
} = {}) {
  const secretBytes = secretKey instanceof Uint8Array
    ? new Uint8Array(secretKey)
    : Uint8Array.from(secretKey || []);
  if (secretBytes.length !== 32) {
    throw new RangeError(`secretKey must be 32 bytes, got ${secretBytes.length}`);
  }

  const effectiveMode = relayMode === 'pinned' ? 'custom' : relayMode;
  const isDirectOnly = effectiveMode === 'direct';
  const configuredRelays = resolveEffectiveRelays(effectiveMode, relays);
  const parsedPubAddr = publicAddress ? parsePublicAddress(publicAddress) : null;
  const effectivePort = isValidDirectPort(directPort) ? directPort : 47200;

  // macOS Hardened Runtime Library Validation blocks loading unsigned native addons
  // inside Electron. Windows/Linux can safely load @number0/iroh in-process.
  const useWorker = shouldUseIrohWorker({
    forceWorker,
    forceInProcess,
    hasInjectedIroh: Boolean(iroh),
    hasEndpointFactory: typeof endpointFactory === 'function'
  });
  if (useWorker) {
    return createWorkerLinkTransport({
      secretBytes,
      effectiveMode,
      isDirectOnly,
      configuredRelays,
      effectivePort,
      publicAddress,
      externalAddrs,
      discoverable,
      deviceName,
      pairing,
      pluginRoot,
      dataDir,
      runtimeDir,
      registryUrls,
      autoInstall,
      systemNode,
      onStatusChange,
      onError
    });
  }

  const emitter = new EventEmitter();
  const notifyError = createErrorNotifier(emitter, onError);
  const lanAdvertiser = advertiser || createLanAdvertiser();
  const activeConnections = new Set();
  const extraExternalAddrs = new Set(Array.isArray(externalAddrs) ? externalAddrs.filter(Boolean) : []);
  if (parsedPubAddr?.isIp) {
    extraExternalAddrs.add(parsedPubAddr.withDefaultPort(effectivePort));
  }

  let status = 'off';
  let lastNotifiedStatus = 'off';
  let lastError = '';
  let lastErrorCode = '';
  let endpoint = null;
  let irohMod = iroh;
  let boundPort = null;
  let boundSockets = [];
  let endpointIdHex = '';
  let endpointPubKey = null;
  let discoveredAddrs = [];
  let homeRelays = [];
  let online = false;
  let hasEverBeenOnline = false;
  let watchHandles = [];
  let stopping = false;
  let advertState = { discoverable: Boolean(discoverable), deviceName: String(deviceName || ''), pairing: Boolean(pairing) };

  function isActiveStatus(s) {
    return s === 'online' || s === 'connecting' || s === 'degraded';
  }

  function syncAdvert() {
    if (!isActiveStatus(status) || !advertState.discoverable || !endpointPubKey || !boundPort) {
      lanAdvertiser.stop();
      return;
    }
    lanAdvertiser.update({
      name: advertState.deviceName,
      publicKey: endpointPubKey,
      port: boundPort,
      pairing: advertState.pairing
    });
  }

  function getInfo() {
    const mergedDiscovered = [
      ...discoveredAddrs,
      ...extraExternalAddrs,
      ...(boundPort ? collectOsLanAddrs(boundPort) : [])
    ];
    const { addrs, lanAddrs, publicAddrs } = selectAdvertiseAddrs({
      discoveredAddrs: mergedDiscovered,
      publicAddress,
      directPort: boundPort || effectivePort
    });

    const activeRelays = isDirectOnly ? [] : [...homeRelays];

    return {
      status,
      error: status === 'error' ? lastError : '',
      errorCode: status === 'error' ? lastErrorCode : '',
      id: endpointIdHex,
      publicKey: endpointPubKey ? encodeKey(endpointPubKey) : '',
      port: boundPort,
      boundSockets: [...boundSockets],
      addrs,
      lanAddrs,
      publicAddrs,
      relays: [...configuredRelays],
      activeRelays,
      homeRelays: [...homeRelays],
      relayMode: effectiveMode,
      direct: isDirectOnly,
      online,
      lanDiscoverySupported: Boolean(lanAdvertiser.supported)
    };
  }

  function emitChange() {
    syncAdvert();
    const info = getInfo();
    if (info.status !== lastNotifiedStatus) {
      lastNotifiedStatus = info.status;
      if (typeof onStatusChange === 'function') {
        try {
          onStatusChange(info.status, info);
        } catch {
          // Isolate callback error.
        }
      }
    }
    emitter.emit('change', info);
  }

  function refreshEndpointSnapshot() {
    if (!endpoint) return;
    try {
      const epId = endpoint.id();
      if (epId && typeof epId.toBytes === 'function') {
        endpointPubKey = new Uint8Array(epId.toBytes());
        endpointIdHex = deviceIdOf(endpointPubKey);
      }
      if (typeof endpoint.boundSockets === 'function') {
        boundSockets = endpoint.boundSockets() || [];
        const ipv4Socket = boundSockets.find((s) => !s.startsWith('[')) || boundSockets[0];
        boundPort = parsePortFromSocket(ipv4Socket) || boundPort;
      }
      if (typeof endpoint.addr === 'function') {
        const epAddr = endpoint.addr();
        if (epAddr) {
          discoveredAddrs = typeof epAddr.directAddresses === 'function' ? (epAddr.directAddresses() || []) : [];
          const relayUrl = typeof epAddr.relayUrl === 'function' ? epAddr.relayUrl() : null;
          if (relayUrl) {
            homeRelays = [relayUrl];
            online = true;
          }
        }
      }
    } catch {
      // Ignore transient snapshot errors during teardown.
    }
  }

  async function acceptLoop(ep) {
    while (!stopping && endpoint === ep) {
      let incoming;
      try {
        incoming = await ep.acceptNext();
      } catch (err) {
        if (!stopping && endpoint === ep) notifyError(err);
        break;
      }
      if (!incoming || stopping || endpoint !== ep) break;

      (async () => {
        try {
          const accepting = await incoming.accept();
          const rawConn = await accepting.connect();
          const conn = wrapConnection(rawConn);
          activeConnections.add(conn);
          conn.closed.finally(() => {
            activeConnections.delete(conn);
          });
          emitter.emit('connection', conn);
        } catch (err) {
          if (!stopping) notifyError(err);
        }
      })();
    }
  }

  async function start() {
    if (endpoint && isActiveStatus(status)) return getInfo();
    stopping = false;
    hasEverBeenOnline = false;
    online = false;
    homeRelays = [];
    status = 'starting';
    lastError = '';
    lastErrorCode = '';
    emitChange();

    try {
      let ep;
      if (typeof endpointFactory === 'function') {
        ep = await endpointFactory({
          secretKey: Array.from(secretBytes),
          alpns: [Array.from(LINK_ALPN_BYTES)],
          relayMode: effectiveMode,
          relays: [...configuredRelays],
          bindAddr: isDirectOnly ? `0.0.0.0:${effectivePort}` : null
        });
      } else {
        irohMod = irohMod || (await loadIrohModule({
          runtimeDir,
          pluginRoot,
          dataDir,
          registryUrls,
          fetchFn,
          autoInstall,
          onStatusChange: (nextStatus) => {
            if (!stopping && nextStatus === 'installing' && status !== 'installing') {
              status = 'installing';
              emitChange();
            }
          }
        }));
        if (stopping) return getInfo();
        if (status === 'installing') {
          status = 'starting';
          emitChange();
        }
        const builder = irohMod.Endpoint.builder();
        builder.applyMinimal();
        builder.secretKey(Array.from(secretBytes));
        builder.alpns([Array.from(LINK_ALPN_BYTES)]);
        if (isDirectOnly) {
          builder.relayMode(irohMod.RelayMode.disabled());
          builder.bindAddr(`0.0.0.0:${effectivePort}`);
        } else {
          builder.relayMode(irohMod.RelayMode.customFromUrls(configuredRelays));
        }
        ep = await builder.bind();
      }

      if (stopping) {
        await ep.close?.();
        return getInfo();
      }

      endpoint = ep;

      for (const addr of extraExternalAddrs) {
        if (typeof ep.addExternalAddr === 'function') {
          try {
            await ep.addExternalAddr(addr);
          } catch (err) {
            notifyError(err);
          }
        }
      }

      refreshEndpointSnapshot();
      if (isDirectOnly) {
        online = true;
        hasEverBeenOnline = true;
      }

      if (typeof ep.watchAddr === 'function') {
        try {
          watchHandles.push(ep.watchAddr((epAddr) => {
            if (stopping || endpoint !== ep) return;
            discoveredAddrs = typeof epAddr?.directAddresses === 'function' ? (epAddr.directAddresses() || []) : discoveredAddrs;
            const relayUrl = typeof epAddr?.relayUrl === 'function' ? epAddr.relayUrl() : null;
            if (relayUrl && !isDirectOnly) {
              if (!homeRelays.includes(relayUrl)) {
                homeRelays = [relayUrl, ...homeRelays];
              }
              online = true;
              hasEverBeenOnline = true;
              if (status === 'connecting' || status === 'degraded' || status === 'starting') {
                status = 'online';
              }
            }
            emitChange();
          }));
        } catch {
          // Optional watcher.
        }
      }

      if (!isDirectOnly && typeof ep.watchHomeRelay === 'function') {
        try {
          watchHandles.push(ep.watchHomeRelay((urls) => {
            if (stopping || endpoint !== ep) return;
            homeRelays = Array.isArray(urls) ? urls.filter((u) => typeof u === 'string' && u.length > 0) : [];
            if (homeRelays.length > 0) {
              online = true;
              hasEverBeenOnline = true;
              if (status === 'connecting' || status === 'degraded' || status === 'starting') {
                status = 'online';
              }
            } else {
              online = false;
              if (status === 'online' || status === 'connecting') {
                status = hasEverBeenOnline ? 'degraded' : 'connecting';
              }
            }
            emitChange();
          }));
        } catch {
          // Optional watcher.
        }
      }

      if (!isDirectOnly && typeof ep.online === 'function') {
        const onlinePromise = Promise.resolve(ep.online()).then(() => {
          if (stopping || endpoint !== ep) return;
          refreshEndpointSnapshot();
          if (homeRelays.length > 0) {
            online = true;
            hasEverBeenOnline = true;
            status = 'online';
          }
          emitChange();
        }).catch(() => {});

        let waitTimer = null;
        try {
          await Promise.race([
            onlinePromise,
            new Promise((resolve) => {
              waitTimer = setTimeout(resolve, ONLINE_WAIT_MS);
            })
          ]);
        } finally {
          if (waitTimer) clearTimeout(waitTimer);
        }
      }

      if (stopping || endpoint !== ep) return getInfo();

      if (isDirectOnly || homeRelays.length > 0) {
        online = true;
        hasEverBeenOnline = true;
        status = 'online';
      } else {
        online = false;
        status = 'connecting';
      }

      emitChange();
      acceptLoop(ep).catch(() => {});
      return getInfo();
    } catch (err) {
      const code = classifyTransportErrorCode(err);
      if (err && typeof err === 'object' && code && !KNOWN_TRANSPORT_ERROR_CODES.has(err.code)) {
        err.code = code;
      }
      status = 'error';
      lastError = err instanceof Error ? err.message : String(err);
      lastErrorCode = code;
      emitChange();
      throw err;
    }
  }

  async function stop() {
    stopping = true;
    lanAdvertiser.stop();

    for (const handle of watchHandles) {
      try {
        await handle?.stop?.();
      } catch {
        // Ignore watcher teardown error.
      }
    }
    watchHandles = [];

    for (const conn of [...activeConnections]) {
      conn.close(0, 'shutdown');
    }
    activeConnections.clear();

    const ep = endpoint;
    endpoint = null;
    if (ep) {
      try {
        await ep.close?.();
      } catch {
        // Ignore endpoint close error.
      }
    }

    online = false;
    hasEverBeenOnline = false;
    boundPort = null;
    boundSockets = [];
    discoveredAddrs = [];
    homeRelays = [];
    status = 'off';
    lastError = '';
    lastErrorCode = '';
    emitChange();
  }

  async function addExternalAddr(addr) {
    if (typeof addr !== 'string' || !addr.trim()) return;
    const clean = addr.trim();
    extraExternalAddrs.add(clean);
    if (endpoint && typeof endpoint.addExternalAddr === 'function') {
      await endpoint.addExternalAddr(clean);
    }
    emitChange();
  }

  async function removeExternalAddr(addr) {
    if (typeof addr !== 'string' || !addr.trim()) return false;
    const clean = addr.trim();
    extraExternalAddrs.delete(clean);
    let removed = false;
    if (endpoint && typeof endpoint.removeExternalAddr === 'function') {
      removed = await endpoint.removeExternalAddr(clean);
    }
    emitChange();
    return removed;
  }

  async function connect(remoteIdHexOrBytes, { relays: dialRelays = [], addrs: dialAddrs = [] } = {}) {
    if (!endpoint) throw new LinkClosedError('transport not started');
    irohMod = irohMod || (await loadIrohModule({ runtimeDir, pluginRoot, dataDir, registryUrls, fetchFn, autoInstall }));
    const remoteBytes = typeof remoteIdHexOrBytes === 'string'
      ? keyOfDeviceId(remoteIdHexOrBytes)
      : new Uint8Array(remoteIdHexOrBytes);
    if (!remoteBytes || remoteBytes.length !== 32) {
      throw new RangeError('remoteId must be a 64-char hex id or 32-byte public key');
    }
    const remoteEndpointId = irohMod.EndpointId.fromBytes(Array.from(remoteBytes));
    const relayUrl = Array.isArray(dialRelays) && dialRelays.length > 0 ? dialRelays[0] : null;
    const targetAddr = new irohMod.EndpointAddr(remoteEndpointId, relayUrl, Array.isArray(dialAddrs) ? dialAddrs : []);
    const rawConn = await endpoint.connect(targetAddr, Array.from(LINK_ALPN_BYTES));
    const conn = wrapConnection(rawConn);
    activeConnections.add(conn);
    conn.closed.finally(() => {
      activeConnections.delete(conn);
    });
    return conn;
  }

  function setAdvertState(next = {}) {
    if (typeof next.discoverable === 'boolean') advertState.discoverable = next.discoverable;
    if (typeof next.deviceName === 'string') advertState.deviceName = next.deviceName;
    if (typeof next.pairing === 'boolean') advertState.pairing = next.pairing;
    syncAdvert();
  }

  return {
    start,
    stop,
    close: stop,
    getInfo,
    setAdvertState,
    addExternalAddr,
    removeExternalAddr,
    connect,
    getConnections: () => [...activeConnections],
    onConnection(listener) {
      emitter.on('connection', listener);
      return () => emitter.off('connection', listener);
    },
    onChange(listener) {
      emitter.on('change', listener);
      return () => emitter.off('change', listener);
    },
    onError(listener) {
      emitter.on('error', listener);
      return () => emitter.off('error', listener);
    }
  };
}
