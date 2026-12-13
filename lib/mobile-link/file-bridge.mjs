import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  createReadStream,
  createWriteStream,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve
} from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LINK_ERRORS,
  LINK_LIMITS,
  LinkPeer,
  LinkPieces,
  LinkRemoteError
} from './link-peer.mjs';

export const realpathCanonical = typeof realpathSync.native === 'function' ? realpathSync.native : realpathSync;

const DEFAULT_GIT_TIMEOUT_MS = 2500;
const REMOTE_FILES_MAX_DIRS = 320;
const REMOTE_FILES_CONCURRENCY = 4;
const REMOTE_FILES_DEADLINE_MS = 12_000;
const BINARY_PROBE_BYTES = 8192;
const UPLOAD_DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const UPLOAD_DEFAULT_MAX_BYTES = 500 * 1024 * 1024;
const UPLOAD_RECENT_PROTECT_MS = 5 * 60 * 1000;
const UPLOAD_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const DOWNLOAD_TMP_FALLBACK_STALE_MS = 60 * 60 * 1000;

const SKIP_SCAN_DIRS = new Set([
  '.git',
  'node_modules',
  '__pycache__',
  '.venv',
  'venv',
  '.next',
  '.nuxt',
  'dist',
  'build',
  'out',
  'target',
  '.cache',
  '.pytest_cache',
  '.dart_tool',
  '.gradle',
  '.idea',
  '.vscode-test',
  'coverage',
  '.turbo',
  '.parcel-cache'
]);

const VALID_IMAGE_TYPES = Object.freeze({
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp'
});

const KNOWN_BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.avif',
  '.pdf', '.zip', '.gz', '.tgz', '.tar', '.bz2', '.xz', '.zst', '.7z', '.rar',
  '.dmg', '.exe', '.dll', '.so', '.dylib', '.bin', '.wasm', '.class', '.pyc',
  '.pt', '.pth', '.ckpt', '.safetensors', '.onnx',
  '.mp4', '.mov', '.mkv', '.avi', '.webm', '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.apk', '.ipa', '.deb', '.rpm'
]);

const PRECOMPRESSED_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif',
  '.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v',
  '.mp3', '.m4a', '.aac', '.ogg', '.flac',
  '.zip', '.gz', '.tgz', '.bz2', '.xz', '.zst', '.br', '.7z', '.rar',
  '.pdf', '.woff2', '.apk', '.ipa', '.dmg', '.docx', '.xlsx', '.pptx'
]);

const BASE64_CLEAN_RE = /^[A-Za-z0-9+/]*={0,2}$/;

function toPosixSlashes(p) {
  return String(p || '').replace(/\\/g, '/');
}

function defaultExecFileAsync(cmd, args, options = {}) {
  return new Promise(resolvePromise => {
    try {
      execFile(cmd, args, {
        windowsHide: true,
        timeout: options.timeoutMs || DEFAULT_GIT_TIMEOUT_MS,
        maxBuffer: options.maxBuffer || 2 * 1024 * 1024,
        cwd: options.cwd,
        encoding: options.encoding ?? 'utf8'
      }, (error, stdout = '', stderr = '') => {
        resolvePromise({
          ok: !error,
          code: error?.code ?? 0,
          stdout: typeof stdout === 'string' ? stdout : String(stdout || ''),
          stderr: typeof stderr === 'string' ? stderr : String(stderr || ''),
          message: error?.message || ''
        });
      });
    } catch (err) {
      resolvePromise({
        ok: false,
        code: -1,
        stdout: '',
        stderr: '',
        message: err instanceof Error ? err.message : String(err)
      });
    }
  });
}

function collectHomePrefixes(homeDir) {
  const roots = new Set();
  for (const candidate of [homeDir, homedir()]) {
    if (!candidate) continue;
    const resolved = toPosixSlashes(resolve(candidate)).replace(/\/+$/, '').toLowerCase();
    roots.add(resolved);
    try {
      const real = toPosixSlashes(realpathCanonical(candidate)).replace(/\/+$/, '').toLowerCase();
      roots.add(real);
    } catch {}
  }
  return [...roots];
}

export function isSensitivePath(filePath, homePrefixes = []) {
  const norm = toPosixSlashes(filePath).replace(/\/+$/, '');
  if (!norm) return false;
  const lower = norm.toLowerCase();
  const base = basename(norm).toLowerCase();

  for (const homeRoot of homePrefixes) {
    const restrictedDirs = [
      `${homeRoot}/.ssh`,
      `${homeRoot}/.aws`,
      `${homeRoot}/.gnupg`,
      `${homeRoot}/.kube`,
      `${homeRoot}/.gemini/antigravity/plugin_data/agy-max`,
      `${homeRoot}/.gemini/antigravity/plugin_data/agy-powertools`
    ];
    for (const dir of restrictedDirs) {
      if (lower === dir || lower.startsWith(`${dir}/`)) return true;
    }
    const restrictedFiles = [
      `${homeRoot}/.netrc`,
      `${homeRoot}/_netrc`,
      `${homeRoot}/.npmrc`,
      `${homeRoot}/.pypirc`,
      `${homeRoot}/.docker/config.json`
    ];
    for (const file of restrictedFiles) {
      if (lower === file) return true;
    }
  }

  if (/(?:^|\/)\.(?:ssh|aws|gnupg|kube)(?:\/|$)/i.test(lower)) return true;
  if (/(?:^|\/)\.gemini\/antigravity\/plugin_data\/(?:agy-max|agy-powertools)(?:\/|$)/i.test(lower)) return true;
  if (/(?:^|\/)\.docker\/config\.json$/i.test(lower)) return true;
  if (/(?:^|\/)\.gemini\/config\/plugins\/[^/]+\/thought-profiles\.json$/i.test(lower)) return true;
  if (base === 'thought-profiles.json') return true;
  if (base === '.netrc' || base === '_netrc' || base === '.npmrc' || base === '.pypirc') return true;
  if (base === '.env' || base.startsWith('.env.')) return true;
  if (/\.(?:pem|key|p12|pfx)$/i.test(base)) return true;
  if (/^id_(?:rsa|dsa|ecdsa|ed25519)$/.test(base)) return true;
  if (/credential/i.test(base) || /(?:^|\/)[^/]*credential[^/]*(?:\/|$)/i.test(lower)) return true;
  if (lower === '/etc/shadow' || lower === '/etc/master.passwd' || lower === '/etc/sudoers') return true;

  return false;
}

export function isInsideRoot(rootPath, candidatePath, platform = process.platform) {
  const norm = p => (platform === 'win32' ? p.toLowerCase() : p);
  const rel = relative(norm(rootPath), norm(candidatePath));
  return rel !== '..' && !rel.startsWith('../') && !rel.startsWith('..\\') && !isAbsolute(rel);
}

function validateRawPathString(raw, { allowEmpty = false } = {}) {
  if (typeof raw !== 'string') {
    if (allowEmpty && raw == null) return '';
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Invalid path');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    if (allowEmpty) return '';
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Empty path');
  }
  if (trimmed.includes('\0')) {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Invalid path containing NUL byte');
  }
  if (/^\\\\[.?]\\/.test(trimmed) || /^\/\/[.?]\//.test(trimmed)) {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Device paths are forbidden');
  }
  if (trimmed.startsWith('\\\\') || trimmed.startsWith('//')) {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'UNC network paths are forbidden');
  }
  if (/%2e%2e/i.test(trimmed) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(trimmed)) {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Parent directory traversal is forbidden');
  }
  return trimmed;
}

function parseFileUriIfNeeded(raw) {
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) return raw;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Invalid file URI');
  }
  if (parsed.protocol !== 'file:') {
    throw new LinkRemoteError(LINK_ERRORS.bad, `Unsupported URI protocol: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (host && host !== 'localhost') {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Remote file URI host is forbidden');
  }
  let decodedPath;
  try {
    decodedPath = fileURLToPath(parsed);
  } catch {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Invalid file URI path');
  }
  return validateRawPathString(decodedPath);
}

function resolveLogicalCanonical(absPath) {
  if (existsSync(absPath)) {
    return realpathCanonical(absPath);
  }
  const tail = [];
  let cur = absPath;
  while (true) {
    const parent = dirname(cur);
    if (parent === cur) return absPath;
    tail.unshift(basename(cur));
    cur = parent;
    if (existsSync(cur)) {
      try {
        return join(realpathCanonical(cur), ...tail);
      } catch {
        return absPath;
      }
    }
  }
}

export function sanitizeUploadName(rawName) {
  const last = String(rawName ?? '').split(/[/\\]/).pop() || '';
  const cleaned = last.replace(/[\x00-\x1f<>:"|?*]/g, '_').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'file';
  if (cleaned.length <= 180) return cleaned;
  const ext = extname(cleaned);
  if (ext && ext.length <= 24) {
    const stem = cleaned.slice(0, 180 - ext.length).trim() || 'file';
    return `${stem}${ext}`;
  }
  return cleaned.slice(0, 180);
}

function decodeStrictBase64(raw) {
  if (typeof raw !== 'string') {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Invalid base64 payload');
  }
  const compact = raw.replace(/\s+/g, '');
  if (compact.length === 0) return Buffer.alloc(0);
  if (compact.length % 4 !== 0 || !BASE64_CLEAN_RE.test(compact)) {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Not valid base64');
  }
  return Buffer.from(compact, 'base64');
}

function isBinaryBuffer(buf, ext = '') {
  if (KNOWN_BINARY_EXTS.has(ext.toLowerCase())) return true;
  const probeLen = Math.min(buf.length, BINARY_PROBE_BYTES);
  for (let i = 0; i < probeLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function isPrecompressedFile(filePath) {
  return PRECOMPRESSED_EXTS.has(extname(String(filePath || '')).toLowerCase());
}

function normalizeRemotePosixRoot(rootPath) {
  const clean = toPosixSlashes(rootPath).trim();
  if (!clean.startsWith('/')) return '';
  const parts = [];
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') return '';
    parts.push(seg);
  }
  return `/${parts.join('/')}`;
}

function resolveRemoteSafeTarget(rootPosix, reqPath, { allowEmpty = false } = {}) {
  const raw = validateRawPathString(reqPath, { allowEmpty });
  if (!raw) return { relPosix: '', fullPosix: rootPosix };

  let normalized = toPosixSlashes(raw);
  if (normalized.startsWith('file://')) {
    try {
      const u = new URL(normalized);
      normalized = decodeURIComponent(u.pathname || '');
    } catch {
      throw new LinkRemoteError(LINK_ERRORS.bad, 'Invalid remote file URI');
    }
    validateRawPathString(normalized);
  }

  let fullPosix;
  if (normalized.startsWith('/')) {
    const parts = [];
    for (const seg of normalized.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') throw new LinkRemoteError(LINK_ERRORS.bad, 'Parent directory traversal is forbidden');
      parts.push(seg);
    }
    fullPosix = `/${parts.join('/')}`;
    const prefix = rootPosix === '/' ? '/' : `${rootPosix}/`;
    if (fullPosix !== rootPosix && !fullPosix.startsWith(prefix)) {
      throw new LinkRemoteError(LINK_ERRORS.bad, 'Path is outside authorized remote project');
    }
  } else {
    const relParts = [];
    for (const seg of normalized.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') throw new LinkRemoteError(LINK_ERRORS.bad, 'Parent directory traversal is forbidden');
      relParts.push(seg);
    }
    fullPosix = relParts.length
      ? (rootPosix === '/' ? `/${relParts.join('/')}` : `${rootPosix}/${relParts.join('/')}`)
      : rootPosix;
  }

  if (isSensitivePath(fullPosix)) {
    throw new LinkRemoteError(LINK_ERRORS.bad, 'Access to sensitive path is denied');
  }

  const relPosix = fullPosix === rootPosix
    ? ''
    : (rootPosix === '/' ? fullPosix.slice(1) : fullPosix.slice(rootPosix.length + 1));

  return { relPosix, fullPosix };
}

function classifyRemoteError(err, fallbackMsg = 'Remote operation failed') {
  if (err instanceof LinkRemoteError) return err;
  const msg = err instanceof Error ? err.message : String(err || fallbackMsg);
  if (/不存在|ENOENT|no such file/i.test(msg)) {
    return new LinkRemoteError(LINK_ERRORS.notFound, msg);
  }
  if (/安全保护|禁止|超出当前工作区|无效|不是普通文件|不是文件夹|敏感/i.test(msg)) {
    return new LinkRemoteError(LINK_ERRORS.bad, msg);
  }
  return new LinkRemoteError(LINK_ERRORS.unreachable, msg);
}

function normalizeChangeMapEntry(rootReal, rawPath, kind, homePrefixes, platform) {
  if (!rawPath || kind === 'deleted') return null;
  const str = String(rawPath).trim();
  if (!str) return null;
  const mappedKind = kind === 'added' || kind === 'untracked' || kind === 'new' ? 'added' : 'modified';
  let relPosix = '';
  if (isAbsolute(str)) {
    const resolved = resolve(str);
    if (isSensitivePath(resolved, homePrefixes)) return null;
    if (!isInsideRoot(rootReal, resolved, platform)) {
      const logical = resolveLogicalCanonical(resolved);
      if (isSensitivePath(logical, homePrefixes) || !isInsideRoot(rootReal, logical, platform)) return null;
      relPosix = toPosixSlashes(relative(rootReal, logical));
    } else {
      relPosix = toPosixSlashes(relative(rootReal, resolved));
    }
  } else {
    const cleaned = toPosixSlashes(str).replace(/^\.\//, '').replace(/^\/+/, '');
    if (!cleaned || /(?:^|\/)\.\.(?:\/|$)/.test(cleaned)) return null;
    const candidate = join(rootReal, cleaned);
    if (isSensitivePath(candidate, homePrefixes)) return null;
    relPosix = cleaned;
  }
  if (!relPosix || relPosix === '.') return null;
  return { relPosix, kind: mappedKind };
}

function normalizeRemoteChangeEntry(rootPosix, rawPath, kind) {
  if (!rawPath || kind === 'deleted') return null;
  const str = toPosixSlashes(rawPath).trim();
  if (!str) return null;
  const mappedKind = kind === 'added' || kind === 'untracked' || kind === 'new' ? 'added' : 'modified';
  let relPosix = '';
  if (str.startsWith('/')) {
    const prefix = rootPosix === '/' ? '/' : `${rootPosix}/`;
    if (!str.startsWith(prefix)) return null;
    relPosix = str.slice(prefix.length);
  } else {
    relPosix = str.replace(/^\.\//, '').replace(/^\/+/, '');
  }
  if (!relPosix || relPosix === '.' || /(?:^|\/)\.\.(?:\/|$)/.test(relPosix)) return null;
  const fullPosix = rootPosix === '/' ? `/${relPosix}` : `${rootPosix}/${relPosix}`;
  if (isSensitivePath(fullPosix)) return null;
  return { relPosix, kind: mappedKind };
}

function streamTempFileAndCleanup(tmpFile, cleanupDir, chunkBytes) {
  return (async function* () {
    const rs = createReadStream(tmpFile, { highWaterMark: chunkBytes });
    try {
      for await (const chunk of rs) {
        yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      }
    } finally {
      try { rs.destroy(); } catch {}
      try { rmSync(cleanupDir, { recursive: true, force: true }); } catch {}
    }
  })();
}

function writeStreamChunk(ws, chunk) {
  return new Promise((resolvePromise, rejectPromise) => {
    const onError = err => {
      ws.off('drain', onDrain);
      rejectPromise(err);
    };
    const onDrain = () => {
      ws.off('error', onError);
      resolvePromise();
    };
    ws.once('error', onError);
    if (ws.write(chunk)) {
      ws.off('error', onError);
      resolvePromise();
    } else {
      ws.once('drain', onDrain);
    }
  });
}

function finishWriteStream(ws) {
  return new Promise((resolvePromise, rejectPromise) => {
    const onError = err => {
      ws.off('finish', onFinish);
      rejectPromise(err);
    };
    const onFinish = () => {
      ws.off('error', onError);
      resolvePromise();
    };
    ws.once('error', onError);
    ws.once('finish', onFinish);
    ws.end();
  });
}

export function createFileBridge({
  ctx = {},
  getProjectRoute,
  getProjectChanges = null,
  dataDir = '',
  homeDir = '',
  platform = process.platform,
  execFileAsync = defaultExecFileAsync,
  uploadMaxAgeMs = UPLOAD_DEFAULT_MAX_AGE_MS,
  uploadMaxBytes = UPLOAD_DEFAULT_MAX_BYTES,
  uploadProtectRecentMs = UPLOAD_RECENT_PROTECT_MS,
  now = () => Date.now()
} = {}) {
  const effectiveHome = homeDir || ctx.home || homedir();
  const homePrefixes = collectHomePrefixes(effectiveHome);
  const effectiveDataDir = dataDir || ctx.dataDir || '';
  const mobileDataDir = effectiveDataDir ? join(effectiveDataDir, 'module_data', 'mobile-link') : '';
  const makePrivateFallbackDir = prefix => {
    const created = mkdtempSync(join(tmpdir(), prefix));
    try { chmodSync(created, 0o700); } catch {}
    return created;
  };
  let uploadBaseDir = mobileDataDir ? join(mobileDataDir, 'uploads') : '';
  let downloadTmpBaseDir = mobileDataDir ? join(mobileDataDir, 'downloads-tmp') : '';
  const ensureUploadBaseDir = () => {
    if (!uploadBaseDir) uploadBaseDir = makePrivateFallbackDir('agy-max-mobile-uploads-');
    else mkdirSync(uploadBaseDir, { recursive: true, mode: 0o700 });
    return uploadBaseDir;
  };
  const ensureDownloadTmpBaseDir = () => {
    if (!downloadTmpBaseDir) downloadTmpBaseDir = makePrivateFallbackDir('agy-max-mobile-downloads-');
    else mkdirSync(downloadTmpBaseDir, { recursive: true, mode: 0o700 });
    return downloadTmpBaseDir;
  };
  function readBoundedFd(filePath, maxBytes) {
    let fd;
    try {
      fd = openSync(filePath, 'r');
      const st = fstatSync(fd);
      if (!st.isFile()) return null;
      if (st.size > maxBytes) return { tooLarge: true, size: st.size };
      return { bytes: readFileSync(fd), size: st.size };
    } catch {
      return null;
    } finally {
      if (fd !== undefined) {
        try { closeSync(fd); } catch {}
      }
    }
  }

  const mountedRemoteRoots = new Set(); // `${sshHost}\0${rootPosix}`
  let disposed = false;
  let lastPruneAt = 0;
  let startupCleanupTimer = null;

  function cleanupDownloadTmpDir() {
    if (!downloadTmpBaseDir || !existsSync(downloadTmpBaseDir)) return 0;
    const nowMs = now();
    const minAgeMs = effectiveDataDir ? 0 : DOWNLOAD_TMP_FALLBACK_STALE_MS;
    let removed = 0;
    let entries;
    try {
      entries = readdirSync(downloadTmpBaseDir, { withFileTypes: true });
    } catch {
      return 0;
    }
    for (const ent of entries) {
      const full = join(downloadTmpBaseDir, ent.name);
      try {
        if (minAgeMs > 0) {
          const st = lstatSync(full);
          if ((nowMs - st.mtimeMs) < minAgeMs) continue;
        }
        rmSync(full, { recursive: true, force: true });
        removed++;
      } catch {
        // Best-effort cleanup of stale crash artifacts.
      }
    }
    return removed;
  }

  function pruneUploadDir() {
    lastPruneAt = now();
    if (!uploadBaseDir || !existsSync(uploadBaseDir)) return { removedFiles: 0, reclaimedBytes: 0 };
    const nowMs = lastPruneAt;
    const filesFound = [];
    const dirsToCheck = [];

    const walk = (dir, depth) => {
      if (depth > 3) return;
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of entries) {
        if (ent.isSymbolicLink()) continue;
        const full = join(dir, ent.name);
        if (ent.isDirectory()) {
          dirsToCheck.push(full);
          walk(full, depth + 1);
        } else if (ent.isFile()) {
          try {
            const st = lstatSync(full);
            if (!st.isFile() || st.isSymbolicLink()) continue;
            filesFound.push({ filePath: full, size: st.size, mtimeMs: st.mtimeMs });
          } catch {}
        }
      }
    };
    walk(uploadBaseDir, 0);

    // Oldest first
    filesFound.sort((a, b) => a.mtimeMs - b.mtimeMs);
    let totalBytes = filesFound.reduce((acc, f) => acc + f.size, 0);
    let removedFiles = 0;
    let reclaimedBytes = 0;
    const protectCutoff = nowMs - Math.max(0, uploadProtectRecentMs);
    const maxAgeCutoff = Number.isFinite(uploadMaxAgeMs) && uploadMaxAgeMs > 0 ? (nowMs - uploadMaxAgeMs) : -Infinity;
    const maxBytes = Number.isFinite(uploadMaxBytes) && uploadMaxBytes > 0 ? uploadMaxBytes : Infinity;

    for (const f of filesFound) {
      if (f.mtimeMs > protectCutoff) continue;
      const expired = f.mtimeMs < maxAgeCutoff;
      const overCap = totalBytes > maxBytes;
      if (!expired && !overCap) continue;
      try {
        rmSync(f.filePath, { force: true });
        totalBytes -= f.size;
        removedFiles++;
        reclaimedBytes += f.size;
      } catch {}
    }

    // Remove emptied subdirectories deepest-first
    for (let i = dirsToCheck.length - 1; i >= 0; i--) {
      const d = dirsToCheck[i];
      try {
        if (readdirSync(d).length === 0) {
          rmSync(d, { recursive: true, force: true });
        }
      } catch {}
    }
    return { removedFiles, reclaimedBytes };
  }

  function cleanupStorage() {
    if (disposed) return { removedTmp: 0, removedFiles: 0, reclaimedBytes: 0 };
    const removedTmp = cleanupDownloadTmpDir();
    const { removedFiles, reclaimedBytes } = pruneUploadDir();
    return { removedTmp, removedFiles, reclaimedBytes };
  }

  function maybeScheduleUploadPrune() {
    if (disposed) return;
    if ((now() - lastPruneAt) < UPLOAD_PRUNE_INTERVAL_MS) return;
    const t = setTimeout(() => {
      if (!disposed) pruneUploadDir();
    }, 50);
    t.unref?.();
  }

  startupCleanupTimer = setTimeout(() => {
    startupCleanupTimer = null;
    if (!disposed) cleanupStorage();
  }, 50);
  startupCleanupTimer.unref?.();

  function getUploadBaseReal() {
    const base = ensureUploadBaseDir();
    try {
      return realpathCanonical(base);
    } catch {
      return resolve(base);
    }
  }

  async function resolveRoute(params, { optional = false } = {}) {
    if (params?.bot != null) {
      throw new LinkRemoteError(LINK_ERRORS.unsupported, 'Bots are not supported');
    }
    const projectId = typeof params?.project === 'string' ? params.project.trim() : '';
    if (!projectId) {
      if (optional) return null;
      throw new LinkRemoteError(LINK_ERRORS.notFound, 'Missing project id');
    }
    if (typeof getProjectRoute !== 'function') {
      throw new LinkRemoteError(LINK_ERRORS.unreachable, 'Project routing unavailable');
    }
    return getProjectRoute(projectId);
  }

  function resolveSafeLocalRoot(route) {
    const rawRoot = String(route?.path || '').trim();
    if (!rawRoot) {
      throw new LinkRemoteError(LINK_ERRORS.notFound, 'Project has no local path');
    }
    const validated = validateRawPathString(rawRoot);
    const abs = resolve(validated);
    if (!existsSync(abs)) {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `Project folder does not exist: ${rawRoot}`);
    }
    const real = realpathCanonical(abs);
    let st;
    try {
      st = statSync(real);
    } catch {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `Project folder unavailable: ${rawRoot}`);
    }
    if (!st.isDirectory()) {
      throw new LinkRemoteError(LINK_ERRORS.bad, 'Project root is not a directory');
    }
    if (dirname(real) === real) {
      throw new LinkRemoteError(LINK_ERRORS.bad, 'Filesystem root cannot be browsed as a project');
    }
    if (isSensitivePath(real, homePrefixes)) {
      throw new LinkRemoteError(LINK_ERRORS.bad, 'Access to sensitive directory is denied');
    }
    return real;
  }

  function resolveSafeLocalPath(route, reqPath, { allowEmpty = false, allowUploadDir = false, requireDir = false, requireFile = false } = {}) {
    const rootReal = resolveSafeLocalRoot(route);
    const raw = validateRawPathString(reqPath, { allowEmpty });
    if (!raw) {
      return { rootReal, targetReal: rootReal, relPosix: '', inProjectRoot: true };
    }

    const unuri = parseFileUriIfNeeded(raw);
    const uploadBaseReal = allowUploadDir ? getUploadBaseReal() : '';
    let candidateAbs;

    if (isAbsolute(unuri)) {
      candidateAbs = resolve(unuri);
    } else {
      const cleanRel = unuri.replace(/^\.[\\/]/, '');
      candidateAbs = resolve(rootReal, cleanRel);
    }

    const exists = existsSync(candidateAbs);
    const resolvedReal = exists ? realpathCanonical(candidateAbs) : resolveLogicalCanonical(candidateAbs);

    const inProject = isInsideRoot(rootReal, resolvedReal, platform);
    const inUploads = Boolean(
      allowUploadDir
      && uploadBaseReal
      && resolvedReal !== uploadBaseReal
      && isInsideRoot(uploadBaseReal, resolvedReal, platform)
    );

    if (!inProject && !inUploads) {
      throw new LinkRemoteError(LINK_ERRORS.bad, 'Path is outside authorized project');
    }
    if (inProject) {
      if (isSensitivePath(candidateAbs, homePrefixes) || isSensitivePath(resolvedReal, homePrefixes)) {
        throw new LinkRemoteError(LINK_ERRORS.bad, 'Access to sensitive path is denied');
      }
    } else if (inUploads) {
      const relUpload = toPosixSlashes(relative(uploadBaseReal, resolvedReal));
      if (!relUpload || isSensitivePath(relUpload, [])) {
        throw new LinkRemoteError(LINK_ERRORS.bad, 'Access to sensitive path is denied');
      }
    }
    if (!exists) {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `No file ${reqPath}`);
    }

    let st;
    try {
      st = statSync(resolvedReal);
    } catch {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `No file ${reqPath}`);
    }
    if (requireDir && !st.isDirectory()) {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `Not a folder: ${reqPath}`);
    }
    if (requireFile && !st.isFile()) {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `Not a file: ${reqPath}`);
    }

    const relPosix = inProject ? toPosixSlashes(relative(rootReal, resolvedReal)) : '';
    return {
      rootReal,
      targetReal: resolvedReal,
      relPosix,
      inProjectRoot: inProject,
      stat: st
    };
  }

  async function ensureRemoteMounted(sshHost, rootPosix) {
    if (!ctx.remote || typeof ctx.remote.workspace !== 'function') {
      throw new LinkRemoteError(LINK_ERRORS.unreachable, 'SSH remote workspace bridge is unavailable');
    }
    const key = `${sshHost}\0${rootPosix}`;
    if (mountedRemoteRoots.has(key)) return;
    try {
      await ctx.remote.workspace(sshHost, 'mount', rootPosix);
      mountedRemoteRoots.add(key);
    } catch (err) {
      throw classifyRemoteError(err, 'Failed to mount remote workspace');
    }
  }

  async function callRemoteWorkspace(sshHost, rootPosix, op, args) {
    await ensureRemoteMounted(sshHost, rootPosix);
    try {
      return await ctx.remote.workspace(sshHost, op, args);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/尚未授权|未授权|not authorized/i.test(msg)) {
        mountedRemoteRoots.delete(`${sshHost}\0${rootPosix}`);
        await ensureRemoteMounted(sshHost, rootPosix);
        try {
          return await ctx.remote.workspace(sshHost, op, args);
        } catch (retryErr) {
          throw classifyRemoteError(retryErr);
        }
      }
      throw classifyRemoteError(err);
    }
  }

  async function readLocalGitChanges(rootReal) {
    const changes = {};
    const prefixRes = await execFileAsync('git', ['rev-parse', '--show-prefix'], { cwd: rootReal });
    if (!prefixRes.ok) return changes;
    const prefix = toPosixSlashes(prefixRes.stdout.trim()).replace(/^\/+/, '');

    const statusRes = await execFileAsync('git', ['status', '--porcelain=v1', '-z', '-uall', '--', '.'], {
      cwd: rootReal,
      maxBuffer: 4 * 1024 * 1024
    });
    if (!statusRes.ok || !statusRes.stdout) return changes;

    const entries = statusRes.stdout.split('\0');
    for (let i = 0; i < entries.length; i++) {
      const rec = entries[i];
      if (!rec || rec.length < 4) continue;
      const x = rec[0];
      const y = rec[1];
      const repoPath = toPosixSlashes(rec.slice(3));
      if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
        i++; // Skip the source path in -z rename/copy records.
      }
      if (!repoPath || repoPath.endsWith('/')) continue;
      if (x === 'D' || y === 'D') continue;
      let relPosix = repoPath;
      if (prefix) {
        if (!repoPath.startsWith(prefix)) continue;
        relPosix = repoPath.slice(prefix.length);
      }
      if (!relPosix || /(?:^|\/)\.\.(?:\/|$)/.test(relPosix)) continue;
      const absCandidate = join(rootReal, relPosix);
      if (isSensitivePath(absCandidate, homePrefixes)) continue;
      if ((x === '?' && y === '?') || x === 'A') {
        changes[relPosix] = 'added';
      } else {
        changes[relPosix] = 'modified';
      }
    }
    return changes;
  }

  async function readLocalGitOriginal(rootReal, relPosix, currentText) {
    if (!relPosix) return undefined;
    const statusRes = await execFileAsync('git', ['status', '--porcelain=v1', '--', relPosix], { cwd: rootReal });
    if (!statusRes.ok) return undefined;
    const firstLine = statusRes.stdout.split(/\r?\n/).find(line => line.length >= 3);
    if (!firstLine) return undefined;
    const x = firstLine[0];
    const y = firstLine[1];
    if ((x === '?' && y === '?') || x === 'A') {
      return '';
    }
    const prefixRes = await execFileAsync('git', ['rev-parse', '--show-prefix'], { cwd: rootReal });
    if (!prefixRes.ok) return undefined;
    const prefix = toPosixSlashes(prefixRes.stdout.trim()).replace(/^\/+/, '');
    const gitPath = prefix ? `${prefix}${relPosix}` : relPosix;
    const showRes = await execFileAsync('git', ['show', `HEAD:${gitPath}`], {
      cwd: rootReal,
      maxBuffer: LINK_LIMITS.file * 2 + 65536
    });
    if (!showRes.ok) return undefined;
    const headText = showRes.stdout;
    if (headText === currentText) return undefined;
    if (headText.length > LINK_LIMITS.file) return undefined;
    return headText;
  }

  function collectSessionChanges(projectId) {
    if (typeof getProjectChanges !== 'function' || !projectId) return [];
    try {
      const list = getProjectChanges(projectId);
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  // --- 1. files --------------------------------------------------------------

  async function listLocalFiles(route) {
    const rootReal = resolveSafeLocalRoot(route);
    const paths = [];
    let truncated = false;
    const visitedDirs = new Set([rootReal]);
    const queue = [rootReal];

    while (queue.length > 0) {
      const currentDir = queue.shift();
      let dirents;
      try {
        dirents = readdirSync(currentDir, { withFileTypes: true });
      } catch {
        continue;
      }
      dirents.sort((a, b) => a.name.localeCompare(b.name));
      for (const d of dirents) {
        const childFull = join(currentDir, d.name);
        let childReal = childFull;
        let isDir = d.isDirectory();
        let isFile = d.isFile();
        if (d.isSymbolicLink()) {
          try {
            childReal = realpathCanonical(childFull);
            if (!isInsideRoot(rootReal, childReal, platform)) continue;
            const st = statSync(childReal);
            isDir = st.isDirectory();
            isFile = st.isFile();
          } catch {
            continue;
          }
        }
        if (isSensitivePath(childFull, homePrefixes) || isSensitivePath(childReal, homePrefixes)) continue;
        if (isDir) {
          if (SKIP_SCAN_DIRS.has(d.name)) continue;
          if (visitedDirs.has(childReal)) continue;
          visitedDirs.add(childReal);
          queue.push(childReal);
        } else if (isFile) {
          if (paths.length >= LINK_LIMITS.files) {
            truncated = true;
            break;
          }
          paths.push(toPosixSlashes(relative(rootReal, childFull)));
        }
      }
      if (truncated) break;
    }

    const changes = await readLocalGitChanges(rootReal);
    for (const c of collectSessionChanges(route.projectId)) {
      const norm = normalizeChangeMapEntry(rootReal, c?.path, c?.kind, homePrefixes, platform);
      if (norm) changes[norm.relPosix] = norm.kind;
    }

    return {
      paths,
      ...(truncated ? { truncated: true } : {}),
      changes
    };
  }

  async function listRemoteFiles(route) {
    const sshHost = route.sshHost;
    const rootPosix = normalizeRemotePosixRoot(route.path);
    if (!rootPosix) {
      throw new LinkRemoteError(LINK_ERRORS.notFound, 'Invalid remote project path');
    }
    if (isSensitivePath(rootPosix)) {
      throw new LinkRemoteError(LINK_ERRORS.bad, 'Access to sensitive directory is denied');
    }

    await ensureRemoteMounted(sshHost, rootPosix);

    const paths = [];
    let truncated = false;
    const pendingDirs = [''];
    let scannedDirs = 0;
    const deadline = Date.now() + REMOTE_FILES_DEADLINE_MS;

    while (pendingDirs.length > 0 && !truncated) {
      if (Date.now() > deadline) {
        truncated = true;
        break;
      }
      const batch = [];
      while (batch.length < REMOTE_FILES_CONCURRENCY && pendingDirs.length > 0) {
        if (scannedDirs >= REMOTE_FILES_MAX_DIRS) {
          truncated = true;
          break;
        }
        scannedDirs++;
        batch.push(pendingDirs.shift());
      }
      if (!batch.length) break;

      const results = await Promise.all(batch.map(relDir =>
        callRemoteWorkspace(sshHost, rootPosix, 'listDir', { rootUri: rootPosix, relPath: relDir })
          .catch(err => ({ __error: err, relDir }))
      ));

      for (const res of results) {
        if (res?.__error) {
          if (res.relDir === '') throw classifyRemoteError(res.__error);
          continue;
        }
        if (res?.truncated) truncated = true;
        const entries = Array.isArray(res?.entries) ? res.entries : [];
        for (const entry of entries) {
          const name = String(entry?.name || '').trim();
          const relPath = toPosixSlashes(entry?.relPath || '').replace(/^\/+/, '');
          if (!name || !relPath || /(?:^|\/)\.\.(?:\/|$)/.test(relPath)) continue;
          const fullPosix = rootPosix === '/' ? `/${relPath}` : `${rootPosix}/${relPath}`;
          if (isSensitivePath(fullPosix)) continue;
          if (entry.isDirectory) {
            if (!SKIP_SCAN_DIRS.has(name)) pendingDirs.push(relPath);
          } else {
            if (paths.length >= LINK_LIMITS.files) {
              truncated = true;
              break;
            }
            paths.push(relPath);
          }
        }
        if (truncated) break;
      }
    }

    const changes = {};
    for (const c of collectSessionChanges(route.projectId)) {
      const norm = normalizeRemoteChangeEntry(rootPosix, c?.path, c?.kind);
      if (norm) changes[norm.relPosix] = norm.kind;
    }

    return {
      paths,
      ...(truncated ? { truncated: true } : {}),
      changes
    };
  }

  async function files(params = {}) {
    const route = await resolveRoute(params);
    return route.sshHost ? listRemoteFiles(route) : listLocalFiles(route);
  }

  // --- 2. folder -------------------------------------------------------------

  async function folder(params = {}) {
    const route = await resolveRoute(params);
    const reqPath = typeof params.path === 'string' ? params.path : '';

    if (route.sshHost) {
      const rootPosix = normalizeRemotePosixRoot(route.path);
      if (!rootPosix) throw new LinkRemoteError(LINK_ERRORS.notFound, 'Invalid remote project path');
      if (isSensitivePath(rootPosix)) throw new LinkRemoteError(LINK_ERRORS.bad, 'Access to sensitive directory is denied');
      const { relPosix } = resolveRemoteSafeTarget(rootPosix, reqPath, { allowEmpty: true });
      const res = await callRemoteWorkspace(route.sshHost, rootPosix, 'listDir', {
        rootUri: rootPosix,
        relPath: relPosix
      });
      const folders = [];
      const fileList = [];
      for (const entry of Array.isArray(res?.entries) ? res.entries : []) {
        const name = String(entry?.name || '').trim();
        if (!name || name === '.' || name === '..') continue;
        const entryRel = toPosixSlashes(entry?.relPath || (relPosix ? `${relPosix}/${name}` : name));
        const fullPosix = rootPosix === '/' ? `/${entryRel}` : `${rootPosix}/${entryRel}`;
        if (isSensitivePath(fullPosix)) continue;
        if (entry.isDirectory) folders.push(name);
        else fileList.push(name);
      }
      folders.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
      fileList.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
      return { folders, files: fileList };
    }

    const { rootReal, targetReal } = resolveSafeLocalPath(route, reqPath, {
      allowEmpty: true,
      requireDir: true
    });

    let dirents;
    try {
      dirents = readdirSync(targetReal, { withFileTypes: true });
    } catch {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `No folder ${reqPath}`);
    }

    const folders = [];
    const fileList = [];
    for (const d of dirents) {
      const childFull = join(targetReal, d.name);
      let childReal = childFull;
      let isDir = d.isDirectory();
      if (d.isSymbolicLink()) {
        try {
          childReal = realpathCanonical(childFull);
          if (!isInsideRoot(rootReal, childReal, platform)) continue;
          isDir = statSync(childReal).isDirectory();
        } catch {
          continue;
        }
      }
      if (isSensitivePath(childFull, homePrefixes) || isSensitivePath(childReal, homePrefixes)) continue;
      if (isDir) folders.push(d.name);
      else fileList.push(d.name);
    }

    folders.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    fileList.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    return { folders, files: fileList };
  }

  // --- 3. read ---------------------------------------------------------------

  async function readRemoteViaDownload(sshHost, fullPosix, maxBytes) {
    if (!ctx.remote || typeof ctx.remote.download !== 'function') {
      return null;
    }
    const tmpDir = mkdtempSync(join(ensureDownloadTmpBaseDir(), 'dl-'));
    try { chmodSync(tmpDir, 0o700); } catch {}
    try {
      const dl = await ctx.remote.download(sshHost, fullPosix, { isDirectory: false, destDir: tmpDir });
      if (!dl?.path) return null;
      return readBoundedFd(dl.path, maxBytes);
    } finally {
      try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }

  async function read(params = {}) {
    const route = await resolveRoute(params);
    const reqPath = typeof params.path === 'string' ? params.path : '';

    if (route.sshHost) {
      const rootPosix = normalizeRemotePosixRoot(route.path);
      if (!rootPosix) throw new LinkRemoteError(LINK_ERRORS.notFound, 'Invalid remote project path');
      if (isSensitivePath(rootPosix)) throw new LinkRemoteError(LINK_ERRORS.bad, 'Access to sensitive directory is denied');
      const { relPosix, fullPosix } = resolveRemoteSafeTarget(rootPosix, reqPath, { allowEmpty: false });
      const res = await callRemoteWorkspace(route.sshHost, rootPosix, 'readFile', {
        rootUri: rootPosix,
        fileUri: fullPosix
      });
      const size = Number(res?.size) || 0;
      if (res?.kind === 'binary' || res?.kind === 'image') {
        return { binary: true };
      }
      if (size > LINK_LIMITS.file) {
        return { tooLarge: true, size };
      }
      let text = '';
      if (res?.kind === 'text' && !res?.truncated) {
        text = String(res.content ?? '');
      } else {
        const fetched = await readRemoteViaDownload(route.sshHost, fullPosix, LINK_LIMITS.file);
        if (fetched?.tooLarge) return { tooLarge: true, size: fetched.size };
        if (fetched?.bytes) {
          if (isBinaryBuffer(fetched.bytes, extname(fullPosix))) return { binary: true };
          text = fetched.bytes.toString('utf8');
        } else if (res?.kind === 'text') {
          text = String(res.content ?? '');
        } else {
          return { binary: true };
        }
      }
      if (text.length > LINK_LIMITS.file) {
        return { tooLarge: true, size: text.length };
      }
      const match = collectSessionChanges(route.projectId).find(c => {
        const norm = normalizeRemoteChangeEntry(rootPosix, c?.path, c?.kind);
        return norm && norm.relPosix === relPosix;
      });
      let original;
      if (match?.kind === 'added') original = '';
      else if (typeof match?.original === 'string' && match.original.length <= LINK_LIMITS.file) original = match.original;
      return {
        text,
        ...(original !== undefined ? { original } : {})
      };
    }

    const { rootReal, targetReal, relPosix, inProjectRoot, stat } = resolveSafeLocalPath(route, reqPath, {
      allowUploadDir: true,
      requireFile: true
    });

    if (stat.size > LINK_LIMITS.file) {
      return { tooLarge: true, size: stat.size };
    }

    const ext = extname(targetReal);
    if (KNOWN_BINARY_EXTS.has(ext.toLowerCase())) {
      return { binary: true };
    }

    let buf;
    try {
      buf = readFileSync(targetReal);
    } catch {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `No file ${reqPath}`);
    }
    if (buf.length > LINK_LIMITS.file) {
      return { tooLarge: true, size: buf.length };
    }
    if (isBinaryBuffer(buf, ext)) {
      return { binary: true };
    }

    const text = buf.toString('utf8');
    if (text.length > LINK_LIMITS.file) {
      return { tooLarge: true, size: text.length };
    }

    let original;
    if (inProjectRoot && relPosix) {
      const sessionMatch = collectSessionChanges(route.projectId).find(c => {
        const norm = normalizeChangeMapEntry(rootReal, c?.path, c?.kind, homePrefixes, platform);
        return norm && norm.relPosix === relPosix;
      });
      if (sessionMatch?.kind === 'added') {
        original = '';
      } else if (typeof sessionMatch?.original === 'string' && sessionMatch.original.length <= LINK_LIMITS.file) {
        original = sessionMatch.original;
      } else {
        original = await readLocalGitOriginal(rootReal, relPosix, text);
      }
    }

    return {
      text,
      ...(original !== undefined ? { original } : {})
    };
  }

  // --- 4. image --------------------------------------------------------------

  async function image(params = {}) {
    const route = await resolveRoute(params);
    const reqPath = typeof params.path === 'string' ? params.path : '';
    const clientStamp = typeof params.stamp === 'string' && params.stamp ? params.stamp : null;

    const ext = extname(reqPath.trim()).toLowerCase();
    const mimeType = VALID_IMAGE_TYPES[ext] || null;
    if (!mimeType) {
      throw new LinkRemoteError(LINK_ERRORS.bad, `Not a picture: ${reqPath}`);
    }

    if (route.sshHost) {
      const rootPosix = normalizeRemotePosixRoot(route.path);
      if (!rootPosix) throw new LinkRemoteError(LINK_ERRORS.notFound, 'Invalid remote project path');
      if (isSensitivePath(rootPosix)) throw new LinkRemoteError(LINK_ERRORS.bad, 'Access to sensitive directory is denied');
      const { fullPosix } = resolveRemoteSafeTarget(rootPosix, reqPath, { allowEmpty: false });
      const res = await callRemoteWorkspace(route.sshHost, rootPosix, 'readFile', {
        rootUri: rootPosix,
        fileUri: fullPosix
      });
      const size = Number(res?.size) || 0;
      if (size > LINK_LIMITS.image) {
        return { tooLarge: true, size };
      }
      let bytes;
      if (res?.kind === 'image' && typeof res.dataUrl === 'string') {
        const comma = res.dataUrl.indexOf(',');
        const b64 = comma >= 0 ? res.dataUrl.slice(comma + 1) : '';
        bytes = Buffer.from(b64, 'base64');
      } else {
        const fetched = await readRemoteViaDownload(route.sshHost, fullPosix, LINK_LIMITS.image);
        if (fetched?.tooLarge) return { tooLarge: true, size: fetched.size };
        if (!fetched?.bytes) throw new LinkRemoteError(LINK_ERRORS.notFound, `No file ${reqPath}`);
        bytes = fetched.bytes;
      }
      if (bytes.length > LINK_LIMITS.image) {
        return { tooLarge: true, size: bytes.length };
      }
      const currentStamp = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
      if (clientStamp && clientStamp === currentStamp) {
        return { unchanged: true, stamp: currentStamp };
      }
      return {
        type: mimeType,
        data: bytes.toString('base64'),
        stamp: currentStamp
      };
    }

    const { targetReal, stat } = resolveSafeLocalPath(route, reqPath, {
      allowUploadDir: true,
      requireFile: true
    });

    const statStamp = `stat:${Math.floor(stat.mtimeMs)}:${stat.size}`;
    if (clientStamp && clientStamp === statStamp) {
      return { unchanged: true, stamp: statStamp };
    }
    if (stat.size > LINK_LIMITS.image) {
      return { tooLarge: true, size: stat.size };
    }

    let bytes;
    try {
      bytes = readFileSync(targetReal);
    } catch {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `No file ${reqPath}`);
    }
    if (bytes.length > LINK_LIMITS.image) {
      return { tooLarge: true, size: bytes.length };
    }
    if (clientStamp && clientStamp.startsWith('sha256:')) {
      const digestStamp = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
      if (clientStamp === digestStamp) {
        return { unchanged: true, stamp: statStamp };
      }
    }

    return {
      type: mimeType,
      data: bytes.toString('base64'),
      stamp: statStamp
    };
  }

  // --- 5. icon ---------------------------------------------------------------

  async function icon(params = {}) {
    const id = typeof params?.id === 'string' ? params.id : '';
    throw new LinkRemoteError(LINK_ERRORS.notFound, `No icon ${id}`);
  }

  // --- 6. download -----------------------------------------------------------

  async function download(params = {}) {
    const route = await resolveRoute(params);
    const reqPath = typeof params.path === 'string' ? params.path : '';
    const inPieces = params.pieces === true;

    if (route.sshHost) {
      const rootPosix = normalizeRemotePosixRoot(route.path);
      if (!rootPosix) throw new LinkRemoteError(LINK_ERRORS.notFound, 'Invalid remote project path');
      if (isSensitivePath(rootPosix)) throw new LinkRemoteError(LINK_ERRORS.bad, 'Access to sensitive directory is denied');
      const { fullPosix } = resolveRemoteSafeTarget(rootPosix, reqPath, { allowEmpty: false });
      if (!ctx.remote || typeof ctx.remote.download !== 'function') {
        throw new LinkRemoteError(LINK_ERRORS.unreachable, 'SSH remote download is unavailable');
      }
      const tmpDir = mkdtempSync(join(ensureDownloadTmpBaseDir(), 'dl-'));
      try { chmodSync(tmpDir, 0o700); } catch {}
      let dl;
      try {
        dl = await ctx.remote.download(route.sshHost, fullPosix, { isDirectory: false, destDir: tmpDir });
      } catch (err) {
        try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        throw classifyRemoteError(err, 'Failed to download remote file');
      }
      if (!dl?.path) {
        try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        throw new LinkRemoteError(LINK_ERRORS.notFound, `No file ${reqPath}`);
      }
      if (inPieces) {
        let size;
        try {
          size = statSync(dl.path).size;
        } catch {
          try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
          throw new LinkRemoteError(LINK_ERRORS.notFound, `No file ${reqPath}`);
        }
        return new LinkPieces(
          size,
          streamTempFileAndCleanup(dl.path, tmpDir, LINK_LIMITS.piece),
          { raw: isPrecompressedFile(fullPosix) }
        );
      }
      try {
        const readRes = readBoundedFd(dl.path, LINK_LIMITS.download);
        if (!readRes) throw new LinkRemoteError(LINK_ERRORS.notFound, `No file ${reqPath}`);
        if (readRes.tooLarge) return { tooLarge: true, size: readRes.size };
        return { data: readRes.bytes.toString('base64') };
      } finally {
        try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
      }
    }

    const { targetReal, stat } = resolveSafeLocalPath(route, reqPath, {
      allowUploadDir: true,
      requireFile: true
    });

    if (inPieces) {
      return new LinkPieces(
        stat.size,
        createReadStream(targetReal, { highWaterMark: LINK_LIMITS.piece }),
        { raw: isPrecompressedFile(targetReal) }
      );
    }

    if (stat.size > LINK_LIMITS.download) {
      return { tooLarge: true, size: stat.size };
    }
    let bytes;
    try {
      bytes = readFileSync(targetReal);
    } catch {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `No file ${reqPath}`);
    }
    if (bytes.length > LINK_LIMITS.download) {
      return { tooLarge: true, size: bytes.length };
    }
    return { data: bytes.toString('base64') };
  }

  // --- 7. upload -------------------------------------------------------------

  function allocateUploadTarget(rawName) {
    const safeName = sanitizeUploadName(rawName);
    const baseDir = ensureUploadBaseDir();
    const targetDir = mkdtempSync(join(baseDir, 'up-'));
    try { chmodSync(targetDir, 0o700); } catch {}
    const destPath = join(targetDir, safeName);
    return { targetDir, destPath };
  }

  async function upload(params = {}) {
    const route = await resolveRoute(params, { optional: true });
    if (route?.sshHost) {
      throw new LinkRemoteError(LINK_ERRORS.unsupported, 'File upload to remote SSH hosts is not supported');
    }
    const bytes = decodeStrictBase64(params.data ?? '');
    if (bytes.length > LINK_LIMITS.upload) {
      return { tooLarge: true, size: bytes.length };
    }
    const { targetDir, destPath } = allocateUploadTarget(params.name);
    let fd;
    try {
      fd = openSync(destPath, 'wx', 0o600);
      writeFileSync(fd, bytes);
    } catch (err) {
      try { rmSync(targetDir, { recursive: true, force: true }); } catch {}
      throw new LinkRemoteError(LINK_ERRORS.failed, err instanceof Error ? err.message : String(err));
    } finally {
      if (fd !== undefined) {
        try { closeSync(fd); } catch {}
      }
    }
    maybeScheduleUploadPrune();
    return { path: destPath };
  }

  // --- 8. uploadPieces -------------------------------------------------------

  async function uploadPieces(params = {}) {
    const pieces = LinkPeer.piecesOf(params);
    if (!pieces) {
      throw new LinkRemoteError(LINK_ERRORS.bad, 'No upload pieces provided');
    }
    const route = await resolveRoute(params, { optional: true });
    if (route?.sshHost) {
      throw new LinkRemoteError(LINK_ERRORS.unsupported, 'File upload to remote SSH hosts is not supported');
    }

    const { targetDir, destPath } = allocateUploadTarget(params.name);
    const ws = createWriteStream(destPath, { flags: 'wx', mode: 0o600 });
    let written = 0;

    try {
      for await (const rawChunk of pieces.bytes) {
        const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
        if (chunk.length === 0) continue;
        written += chunk.length;
        if (Number.isInteger(pieces.size) && written > pieces.size) {
          throw new LinkRemoteError(LINK_ERRORS.bad, 'Upload exceeded declared size');
        }
        await writeStreamChunk(ws, chunk);
      }
      await finishWriteStream(ws);
      if (Number.isInteger(pieces.size) && written !== pieces.size) {
        throw new LinkRemoteError(LINK_ERRORS.failed, `Upload incomplete: expected ${pieces.size} bytes, got ${written}`);
      }
      maybeScheduleUploadPrune();
      return { path: destPath };
    } catch (err) {
      try { ws.destroy(); } catch {}
      try { rmSync(targetDir, { recursive: true, force: true }); } catch {}
      if (err instanceof LinkRemoteError) throw err;
      throw new LinkRemoteError(LINK_ERRORS.failed, err instanceof Error ? err.message : String(err));
    }
  }

  function dispose() {
    disposed = true;
    if (startupCleanupTimer) {
      clearTimeout(startupCleanupTimer);
      startupCleanupTimer = null;
    }
    mountedRemoteRoots.clear();
  }

  return {
    files,
    folder,
    read,
    image,
    icon,
    download,
    upload,
    uploadPieces,
    cleanupStorage,
    get uploadBaseDir() { return uploadBaseDir; },
    get downloadTmpBaseDir() { return downloadTmpBaseDir; },
    dispose
  };
}
