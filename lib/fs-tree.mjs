import { chmodSync, constants as fsConstants, copyFileSync, mkdirSync, readdirSync, lstatSync, rmdirSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';

const RETRYABLE_FS_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RETRYABLE_RMDIR_CODES = new Set(['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY']);
const fsWaitBuf = new Int32Array(new SharedArrayBuffer(4));

function syncWaitMs(ms) {
  if (!(ms > 0)) return;
  try { Atomics.wait(fsWaitBuf, 0, 0, ms); } catch {}
}

function retrySyncFs(fn, codes, maxRetries, retryDelay) {
  for (let attempt = 0; ; attempt++) {
    try {
      return fn();
    } catch (error) {
      if (attempt >= maxRetries || !codes.has(error?.code)) throw error;
      syncWaitMs(retryDelay);
    }
  }
}

// Use primitive fs calls instead of fs.rmSync/cpSync, which fail or no-op on Windows non-ASCII paths in Node 24.
export function removePathSafe(target, { maxRetries = 8, retryDelay = 100 } = {}) {
  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (!stat) return;
  if (process.platform === 'win32' && stat.isSymbolicLink()) {
    retrySyncFs(() => {
      // On Windows, rmdirSync on a file symlink fails with ERROR_DIRECTORY (mapped by libuv to ENOENT);
      // check lstatSync before trusting ENOENT so file symlinks always fall through to unlinkSync.
      let rmdirErr = null;
      try { rmdirSync(target); } catch (error) { rmdirErr = error; }
      if (!lstatSync(target, { throwIfNoEntry: false })) return;
      try { unlinkSync(target); } catch (unlinkErr) {
        if (!lstatSync(target, { throwIfNoEntry: false })) return;
        throw unlinkErr?.code && unlinkErr.code !== 'ENOENT' ? unlinkErr : (rmdirErr || unlinkErr);
      }
    }, RETRYABLE_RMDIR_CODES, maxRetries, retryDelay);
    return;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    retrySyncFs(() => {
      try { unlinkSync(target); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
    }, RETRYABLE_FS_CODES, maxRetries, retryDelay);
    return;
  }
  let entries;
  try { entries = readdirSync(target); } catch (error) {
    if (error?.code === 'ENOENT') return;
    throw error;
  }
  for (const name of entries) {
    removePathSafe(join(target, name), { maxRetries, retryDelay });
  }
  retrySyncFs(() => {
    try { rmdirSync(target); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
  }, RETRYABLE_RMDIR_CODES, maxRetries, retryDelay);
}

export function copyTreeSafe(from, to, { errorOnExist = false, maxRetries = 8, retryDelay = 100 } = {}) {
  const stat = lstatSync(from);
  if (stat.isSymbolicLink()) throw new Error('复制目录中包含符号链接');
  if (stat.isDirectory()) {
    const existing = lstatSync(to, { throwIfNoEntry: false });
    if (existing) {
      if (existing.isSymbolicLink() || !existing.isDirectory()) {
        throw Object.assign(new Error(`EEXIST: destination is not a directory '${to}'`), { code: 'EEXIST' });
      }
      if (errorOnExist) {
        throw Object.assign(new Error(`EEXIST: file already exists, mkdir '${to}'`), { code: 'EEXIST' });
      }
    } else {
      mkdirSync(to, { recursive: true });
    }
    for (const name of readdirSync(from)) {
      copyTreeSafe(join(from, name), join(to, name), { errorOnExist, maxRetries, retryDelay });
    }
    return;
  }
  if (lstatSync(to, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('目标路径包含符号链接');
  mkdirSync(dirname(to), { recursive: true });
  retrySyncFs(
    () => copyFileSync(from, to, errorOnExist ? fsConstants.COPYFILE_EXCL : 0),
    RETRYABLE_FS_CODES,
    errorOnExist ? 0 : maxRetries,
    retryDelay
  );
  if (process.platform !== 'win32') {
    try { chmodSync(to, stat.mode & 0o777); } catch {}
  }
}
