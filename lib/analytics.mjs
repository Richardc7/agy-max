import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { databaseStamp, readDatabase } from './database.mjs';

// A decode window shorter than this, or faster than this, is a buffered reply's tail, not real streaming.
const MIN_STREAM_MS = 500;
const MAX_DECODE_TPS = 500;

export function requestEvents(database, conversationId, { minStepIndex = null } = {}) {
  const stepFloor = Number.isInteger(minStepIndex) && minStepIndex > 0
    ? minStepIndex
    : (Number.isInteger(database?.ownMinStepIndex) && database.ownMinStepIndex > 0 ? database.ownMinStepIndex : 0);
  const rawGens = stepFloor > 0
    ? (database?.generations || []).filter(g => Array.isArray(g.stepIndices) && g.stepIndices.length > 0 && Math.max(...g.stepIndices) >= stepFloor)
    : (database?.generations || []);
  const generations = rawGens.filter(g => g.modelName || g.error || g.outputTokens);
  const knownExecutionEnum = (database?.generations || []).find(g => g.executionModelEnum)?.executionModelEnum || null;
  const genEvents = generations.map(g => {
    const times = (g.stepIndices || []).map(index => database?.times?.get?.(index)).filter(Boolean);
    const created = times.map(t => t.createdMs).filter(Number.isFinite);
    const timestampMs = created.length ? Math.min(...created) : null;
    const role = g.role || (knownExecutionEnum && g.modelEnum ? (knownExecutionEnum === g.modelEnum ? 'execution' : 'planner') : '');
    const durationMs = g.ttftMs != null && g.streamingMs != null ? g.ttftMs + g.streamingMs : null;
    // Use pure streaming decode window when plausible; buffered (non-streamed) replies only report a short tail,
    // which would inflate tok/s and peak speed, so they fall back to whole-request duration.
    const streamDecode = g.outputTokens > 0 && g.streamingMs != null && g.streamingMs >= MIN_STREAM_MS && (g.outputTokens * 1000 / g.streamingMs) <= MAX_DECODE_TPS;
    const effectiveGenMs = streamDecode ? g.streamingMs : durationMs;
    return { id: g.requestId || `${g.executionId}:${g.index}:${timestampMs}:${g.modelName}`, conversationId, timestampMs,
      model: g.modelName, role, inputTokens: g.inputTokens, cacheReadTokens: g.cacheReadTokens, outputTokens: g.outputTokens,
      cacheHitPercent: g.inputTokens + g.cacheReadTokens > 0 ? Number((g.cacheReadTokens / (g.inputTokens + g.cacheReadTokens) * 100).toFixed(1)) : null,
      thinkingTokens: g.thinkingTokens, responseTokens: g.responseTokens, ttftMs: g.ttftMs, streamingMs: g.streamingMs,
      durationMs, effectiveGenMs,
      tps: effectiveGenMs != null && effectiveGenMs > 0 ? Number((g.outputTokens * 1000 / effectiveGenMs).toFixed(1)) : null,
      e2eTps: durationMs != null && durationMs > 0 ? Number((g.outputTokens * 1000 / durationMs).toFixed(1)) : null,
      error: g.error || '', status: g.error ? 'error' : g.outputTokens > 0 ? 'success' : 'recorded', retries: g.retries, retryErrors:g.retryErrors||[] };
  });
  // Compaction and other CHECKPOINT LLM calls count as usage, but have no streamed decode window,
  // so their speed fields stay null and cannot drag down the decode-speed averages.
  const rawCheckpoints = stepFloor > 0
    ? (database?.checkpointRequests || []).filter(cp => Number.isInteger(cp?.stepIndex) && cp.stepIndex >= stepFloor)
    : (database?.checkpointRequests || []);
  const checkpointEvents = rawCheckpoints.map(cp => {
    const kind = cp.isCompaction ? 'compaction' : 'checkpoint';
    const cacheReadTokens = cp.cacheReadTokens || 0;
    const totalIn = cp.inputTokens + cacheReadTokens;
    return { id: cp.requestId || `checkpoint:${conversationId}:${cp.stepIndex}`, conversationId, timestampMs: cp.timestampMs ?? null,
      model: cp.modelName, role: kind, kind, inputTokens: cp.inputTokens, cacheReadTokens, outputTokens: cp.outputTokens,
      cacheHitPercent: totalIn > 0 ? Number((cacheReadTokens / totalIn * 100).toFixed(1)) : null,
      thinkingTokens: cp.thinkingTokens, responseTokens: cp.responseTokens, ttftMs: null, streamingMs: null,
      durationMs: cp.durationMs, effectiveGenMs: null, tps: null, e2eTps: null,
      error: '', status: cp.outputTokens > 0 ? 'success' : 'recorded', retries: 0, retryErrors: [] };
  });
  return genEvents.concat(checkpointEvents);
}

const cacheByDir = new Map();
const fileEventsCacheByDir = new Map();
const diskLoadedDirs = new Set();
const lastGoodByDir = new Map();
const lastGoodSourceByDir = new Map();
const INDEX_FILE_NAME = 'usage-events-index-v2.json.gz';
const CLI_INDEX_FILE_NAME = 'usage-events-index-v2-cli.json.gz';
const INDEX_VERSION = 2;
const ACTIVE_DB_AGE_MS = 24 * 60 * 60 * 1000;

export function resolveCompanionCliDir(appDataDir) {
  if (!appDataDir || typeof appDataDir !== 'string') return '';
  if (basename(appDataDir).toLowerCase() !== 'antigravity') return '';
  return join(dirname(appDataDir), 'antigravity-cli');
}

function isCliUsageEnabled(includeCli) {
  if (typeof includeCli === 'boolean') return includeCli;
  const raw = String(process.env.AGY_MAX_INCLUDE_CLI || '').trim().toLowerCase();
  return raw !== '0' && raw !== 'false' && raw !== 'no' && raw !== 'off';
}

function resolveIndexPath(appDataDir, explicitCacheDir = '', fileName = INDEX_FILE_NAME) {
  if (explicitCacheDir) return join(explicitCacheDir, fileName);
  const pluginDataRoot = join(appDataDir, 'plugin_data', 'agy-max');
  // The usage index cache is host-wide, not owned by the stats plugin that usually triggers the scan.
  if (existsSync(pluginDataRoot)) return join(pluginDataRoot, 'module_data', 'usage-index', fileName);
  return '';
}

function hydrateDirCacheFromDisk(appDataDir, convDir, dirCache, indexPath) {
  if (!indexPath || diskLoadedDirs.has(appDataDir)) return;
  diskLoadedDirs.add(appDataDir);
  if (!existsSync(indexPath)) return;
  try {
    const parsed = JSON.parse(gunzipSync(readFileSync(indexPath)).toString('utf8'));
    if (parsed?.version !== INDEX_VERSION || !parsed.entries || typeof parsed.entries !== 'object') return;
    for (const [file, entry] of Object.entries(parsed.entries)) {
      if (!/^[\w-]+\.db$/.test(file) || !entry || typeof entry.stamp !== 'string' || !Array.isArray(entry.events)) continue;
      dirCache.set(join(convDir, file), { stamp: entry.stamp, events: entry.events });
    }
  } catch { /* Ignore missing or corrupted index cache; rebuild incrementally. */ }
}

function persistDirCacheToDisk(indexPath, convDir, dirCache) {
  if (!indexPath) return;
  let tmpPath = '';
  try {
    const dir = join(indexPath, '..');
    mkdirSync(dir, { recursive: true });
    const entries = {};
    const prefix = convDir.endsWith('\\') || convDir.endsWith('/') ? convDir : `${convDir}${process.platform === 'win32' ? '\\' : '/'}`;
    for (const [dbPath, entry] of dirCache.entries()) {
      const file = dbPath.startsWith(prefix) ? dbPath.slice(prefix.length) : dbPath.split(/[\\/]/).pop();
      if (file && /^[\w-]+\.db$/.test(file) && entry && typeof entry.stamp === 'string' && Array.isArray(entry.events)) {
        entries[file] = { stamp: entry.stamp, events: entry.events };
      }
    }
    const payload = gzipSync(Buffer.from(JSON.stringify({ version: INDEX_VERSION, entries }), 'utf8'), { level: 1 });
    tmpPath = `${indexPath}.tmp-${process.pid}-${Date.now().toString(36)}`;
    writeFileSync(tmpPath, payload);
    renameSync(tmpPath, indexPath);
    tmpPath = '';
  } catch {
    if (tmpPath) { try { unlinkSync(tmpPath); } catch {} }
  }
}

function sameCachedEvents(prev, next) {
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) return false;
  for (let i = 0; i < next.length; i++) {
    const a = prev[i], b = next[i];
    if (
      a?.id !== b?.id ||
      a?.timestampMs !== b?.timestampMs ||
      a?.model !== b?.model ||
      a?.role !== b?.role ||
      a?.inputTokens !== b?.inputTokens ||
      a?.cacheReadTokens !== b?.cacheReadTokens ||
      a?.outputTokens !== b?.outputTokens ||
      a?.durationMs !== b?.durationMs ||
      a?.effectiveGenMs !== b?.effectiveGenMs ||
      a?.status !== b?.status ||
      a?.error !== b?.error ||
      a?.retries !== b?.retries ||
      (a?.retryErrors?.length || 0) !== (b?.retryErrors?.length || 0)
    ) {
      return false;
    }
  }
  return true;
}

function scanConversationDir(targetDir, { force = false, indexPath = '', label = 'desktop', optional = false } = {}) {
  const convDir = join(targetDir, 'conversations');
  let rawEntries = [];
  let missingDir = false;
  // A transient readdir failure must not report a zeroed dashboard or wipe the persisted index.
  try { rawEntries = readdirSync(convDir); } catch (error) {
    // ENOENT means genuinely no conversations; anything else (EBUSY/EACCES/EIO) is transient.
    if (error?.code !== 'ENOENT') {
      return { events: [], stampTuples: [], dirtyFiles: false, degraded: true };
    }
    missingDir = true;
  }

  let dirCache = fileEventsCacheByDir.get(targetDir);
  if (missingDir && optional && !dirCache && (!indexPath || !existsSync(indexPath))) {
    const empty = { events: [], stampTuples: [], dirtyFiles: false, degraded: false };
    lastGoodSourceByDir.set(targetDir, { events: [], stampTuples: [] });
    return empty;
  }

  const files = rawEntries.filter(name => /^[\w-]+\.db$/.test(name)).sort();
  const walFiles = force ? new Set(rawEntries.filter(name => name.endsWith('.db-wal'))) : null;
  const activeCutoff = Date.now() - ACTIVE_DB_AGE_MS;
  if (!dirCache) {
    dirCache = new Map();
    fileEventsCacheByDir.set(targetDir, dirCache);
  }
  hydrateDirCacheFromDisk(targetDir, convDir, dirCache, indexPath);

  const seenPaths = new Set();
  const stampTuples = [];
  let dirtyFiles = false;
  for (const file of files) {
    const id = file.slice(0, -3);
    const dbPath = join(convDir, file);
    seenPaths.add(dbPath);
    const stamp = databaseStamp(dbPath);
    const cachedEntry = dirCache.get(dbPath);
    const mainMtime = Number.parseFloat(stamp);
    const walPart = stamp.split('|')[1] || '';
    const [walMtimeStr = '', walSizeStr = ''] = walPart ? walPart.split(':') : [];
    const walMtime = Number.parseFloat(walMtimeStr);
    const walSize = Number.parseInt(walSizeStr, 10);
    const hasActiveWal = Boolean(
      (Number.isFinite(walSize) && walSize > 0)
      || (Number.isFinite(walMtime) && walMtime >= activeCutoff)
      || (!walPart && walFiles?.has(`${file}-wal`))
    );
    // WAL stamps can lag behind live writes on Windows; re-read active DBs on force while keeping cold 0-byte WAL DBs cached.
    const refreshActiveDb = Boolean(force && (hasActiveWal || (Number.isFinite(mainMtime) && mainMtime >= activeCutoff)));
    let events;
    let effectiveStamp = stamp;
    if (!refreshActiveDb && cachedEntry && cachedEntry.stamp === stamp) {
      events = cachedEntry.events;
    } else {
      const db = readDatabase(targetDir, id, { force: refreshActiveDb });
      // A locked or half-written .db reads as null; keep its last good events rather than
      // letting this scan dip (upstream research 2026-11-27, item 4: no zero/rollback scans).
      if (db === null && cachedEntry) {
        events = cachedEntry.events;
        effectiveStamp = cachedEntry.stamp;
      } else {
        events = requestEvents(db, id);
        if (db !== null) {
          const unchanged = sameCachedEvents(cachedEntry?.events, events);
          if (unchanged) events = cachedEntry.events;
          if (!unchanged) {
            dirCache.set(dbPath, { stamp, events });
            dirtyFiles = true;
          } else if (cachedEntry.stamp !== stamp) {
            dirCache.set(dbPath, { stamp, events });
          }
        } else {
          effectiveStamp = 'unavailable';
        }
      }
    }
    stampTuples.push([label, file, effectiveStamp, events.length]);
  }
  for (const cachedPath of [...dirCache.keys()]) {
    if (!seenPaths.has(cachedPath)) {
      dirCache.delete(cachedPath);
      dirtyFiles = true;
    }
  }
  if (dirCache.size === 0) fileEventsCacheByDir.delete(targetDir);

  const events = [];
  for (const file of files) {
    const dbPath = join(convDir, file);
    const list = dirCache.get(dbPath)?.events || [];
    for (const event of list) events.push(event);
  }
  if (dirtyFiles && indexPath && (!optional || files.length > 0 || existsSync(indexPath))) {
    persistDirCacheToDisk(indexPath, convDir, dirCache);
  }
  lastGoodSourceByDir.set(targetDir, { events, stampTuples });
  return { events, stampTuples, dirtyFiles, degraded: false };
}

export function usageDashboard(appDataDir, { force = false, cacheDir = '', includeCli } = {}) {
  const cliDir = isCliUsageEnabled(includeCli) ? resolveCompanionCliDir(appDataDir) : '';
  const cacheKey = cliDir ? `${appDataDir}\0cli:${cliDir}` : appDataDir;
  const cachedSnap = cacheByDir.get(cacheKey);
  if (!force && cachedSnap && Date.now() - cachedSnap.at < 30000) return cachedSnap.value;

  const primaryIndexPath = resolveIndexPath(appDataDir, cacheDir, INDEX_FILE_NAME);
  const primary = scanConversationDir(appDataDir, { force, indexPath: primaryIndexPath, label: 'desktop', optional: false });
  if (primary.degraded) {
    const lastGood = lastGoodByDir.get(cacheKey);
    if (lastGood) return lastGood;
    return { requests: [], totalRequests: 0, errors: [], totalErrors: 0, days: [], updatedAtMs: Date.now(), dataStamp: '', _degraded: true };
  }

  let companion = { events: [], stampTuples: [], dirtyFiles: false, degraded: false };
  if (cliDir) {
    const cliIndexPath = resolveIndexPath(appDataDir, cacheDir, CLI_INDEX_FILE_NAME);
    const scanned = scanConversationDir(cliDir, { force, indexPath: cliIndexPath, label: 'cli', optional: true });
    if (scanned.degraded) {
      const prevCli = lastGoodSourceByDir.get(cliDir);
      companion = prevCli
        ? { events: prevCli.events, stampTuples: prevCli.stampTuples, dirtyFiles: false, degraded: true }
        : { events: [], stampTuples: [['cli', 'degraded', 0]], dirtyFiles: false, degraded: true };
    } else {
      companion = scanned;
    }
  }

  const stampTuples = primary.stampTuples.concat(companion.stampTuples);
  const dirtyFiles = primary.dirtyFiles || companion.dirtyFiles;
  const dataStamp = createHash('sha256').update(JSON.stringify(stampTuples)).digest('hex').slice(0, 16);
  const now = Date.now();
  const prevGood = lastGoodByDir.get(cacheKey);
  if (prevGood && prevGood.dataStamp === dataStamp && !dirtyFiles) {
    const refreshed = { ...prevGood, updatedAtMs: now };
    cacheByDir.set(cacheKey, { at: now, value: refreshed });
    lastGoodByDir.set(cacheKey, refreshed);
    return refreshed;
  }

  const unique = new Map();
  for (const event of primary.events) if (!unique.has(event.id)) unique.set(event.id, event);
  for (const event of companion.events) if (!unique.has(event.id)) unique.set(event.id, event);
  const requests = [...unique.values()].sort((a,b) => (b.timestampMs || 0) - (a.timestampMs || 0));
  const days = new Map();
  for (const r of requests) {
    if (!r.timestampMs) continue;
    const date = new Date(r.timestampMs);
    const key = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
    if (!days.has(key)) days.set(key, { date: key, requests: 0, tokens: 0 });
    const day = days.get(key); day.requests++; day.tokens += r.inputTokens + r.cacheReadTokens + r.outputTokens;
  }
  const errors=requests.flatMap(r=>[...(r.error?[r]:[]),...r.retryErrors.filter(error=>error&&String(error).trim()&&error!==r.error).map((error,index)=>({...r,id:`${r.id}:retry:${index}`,status:'error',error}))]);
  const value = { requests, totalRequests: requests.length, errors, totalErrors:errors.length, days:[...days.values()], updatedAtMs: now, dataStamp };
  cacheByDir.set(cacheKey, { at: now, value });
  lastGoodByDir.set(cacheKey, value);
  return value;
}
