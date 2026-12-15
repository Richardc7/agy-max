import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { compactGeneration, contextSnapshot, modelContexts } from './context.mjs';
import { databaseStamp, readDatabase } from './database.mjs';
import { requestEvents } from './analytics.mjs';
import { isAuxiliaryRequest } from './dashboard.mjs';
import { readProgress, refreshProgressClock, resolveTurnExecution } from './progress.mjs';
import { extractTranscriptGoal } from './goals.mjs';

export const getAppDataDir = () => process.env.ANTIGRAVITY_APP_DATA_DIR || join(homedir(), '.gemini', 'antigravity');
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id);
const transcriptPath = (id, dir = getAppDataDir()) => join(dir, 'brain', id, '.system_generated', 'logs', 'transcript.jsonl');
export const MAX_TRANSCRIPT_BYTES = 64 * 1024 * 1024;
const readLinesDetailed = (path, maxBytes = MAX_TRANSCRIPT_BYTES) => {
  try {
    const st = statSync(path);
    if (st.isFile() && st.size > maxBytes) return { lines: [], error: new Error(`transcript exceeds ${maxBytes} bytes`) };
    const lines = readFileSync(path, 'utf8').split('\n').filter(Boolean).flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
    return { lines, error: null };
  } catch (error) {
    if (error?.code === 'ENOENT') return { lines: [], error: null };
    return { lines: [], error };
  }
};
const readLines = path => readLinesDetailed(path).lines;
const isStepIndex = index => Number.isInteger(index) && index >= 0;

// Drop turns abandoned by in-place edit or rollback when Antigravity reuses a step_index
// (adapted from WhiteBr1ck/agy-powertools #561, MIT).
export function resolveActiveTranscriptSteps(records, projectStep) {
  const steps = [];
  let lastIndexed = -1;
  for (const step of records || []) {
    if (!step || typeof step !== 'object') continue;
    const index = step.step_index;
    if (isStepIndex(index)) {
      // A reused or lower index replaces the entire suffix of the previous branch,
      // except parallel tool results (GENERIC), which are written in completion order.
      const outOfOrderToolResult = step.type === 'GENERIC' && lastIndexed >= 0 && steps[lastIndexed].step_index > index;
      while (!outOfOrderToolResult && lastIndexed >= 0 && steps[lastIndexed].step_index >= index) {
        steps.length = lastIndexed;
        do { lastIndexed--; } while (lastIndexed >= 0 && !isStepIndex(steps[lastIndexed].step_index));
      }
      lastIndexed = steps.length;
    }
    steps.push(projectStep ? projectStep(step, steps.at(-1)) : step);
  }
  return steps;
}
const cleanPrompt = content => {
  const raw = typeof content === 'string' ? content : '';
  return raw.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/)?.[1]?.trim() || raw.trim() || '会话';
};
const iso = ms => Number.isFinite(ms) ? new Date(ms).toISOString() : null;
const number = value => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0;
const elapsed = (start, end) => Number.isFinite(start) && Number.isFinite(end) && end >= start ? end - start : null;
const titleCache = new Map();

export function listRecentConversations({ appDataDir } = {}) {
  const dir = appDataDir || getAppDataDir();
  const brain = join(dir, 'brain');
  if (!existsSync(brain)) return [];
  return readdirSync(brain, { withFileTypes: true }).filter(d => d.isDirectory() && validId(d.name)).flatMap(d => {
    try { return [{ conversationId: d.name, updatedAtMs: statSync(transcriptPath(d.name, dir)).mtimeMs }]; }
    catch { return []; }
  }).sort((a, b) => b.updatedAtMs - a.updatedAtMs).slice(0, 12).map(s => {
    const cacheKey = `${dir}\0${s.conversationId}`;
    let cached = titleCache.get(cacheKey);
    if (cached?.mtime !== s.updatedAtMs) {
      const first = resolveActiveTranscriptSteps(readLines(transcriptPath(s.conversationId, dir))).find(step => step.type === 'USER_INPUT');
      cached = { mtime: s.updatedAtMs, title: cleanPrompt(first?.content).split('\n')[0].slice(0, 60) };
      titleCache.set(cacheKey, cached);
      if (titleCache.size > 24) titleCache.delete(titleCache.keys().next().value);
    }
    return { ...s, title: cached.title, updatedAtIso: iso(s.updatedAtMs) };
  });
}

export function resolveConversationId(requestedId, { appDataDir } = {}) {
  const dir = appDataDir || getAppDataDir();
  if (requestedId) return validId(requestedId) && existsSync(transcriptPath(requestedId, dir)) ? requestedId : '';
  const envId = process.env.ANTIGRAVITY_CONVERSATION_ID;
  if (validId(envId) && existsSync(transcriptPath(envId, dir))) return envId;
  return listRecentConversations({ appDataDir: dir })[0]?.conversationId || '';
}

function classify(call) {
  const name = call?.name || 'tool';
  const args = Object.fromEntries(Object.entries(call?.args || {}).map(([key, value]) => {
    if (typeof value === 'string' && value.startsWith('"')) { try { value = JSON.parse(value); } catch {} }
    return [key, value];
  }));
  const path = args.Path || args.AbsolutePath || args.DirectoryPath || args.TargetFile || '';
  const file = basename(String(path).replace(/\\/g, '/'));
  let groupKey = 'other', groupLabel = '工具调用', itemLabel = name;
  if (/run_command|command_status/.test(name)) { groupKey = 'commands'; groupLabel = '命令'; itemLabel = args.toolSummary || args.CommandLine || name; }
  else if (/read_file|view_file|list_dir/.test(name)) { groupKey = 'reads'; groupLabel = '文件读取'; itemLabel = file || name; }
  else if (/write_file|edit_file|replace_file/.test(name)) { groupKey = 'edits'; groupLabel = '文件修改'; itemLabel = file || name; }
  else if (/search|find_by_name/.test(name)) { groupKey = 'searches'; groupLabel = '搜索'; itemLabel = args.query || args.Query || args.Pattern || name; }
  return { groupKey, groupLabel, itemLabel: String(itemLabel), detailTitle: args.CommandLine || path || JSON.stringify(args), toolName: name };
}

const SESSION_CACHE_LIMIT = 8;
const SESSION_CACHE_MAX_BYTES = 48 * 1024 * 1024;
const SESSION_CACHE_SINGLE_MAX_BYTES = 32 * 1024 * 1024;
const sessionParseCache = new Map();
let sessionParseCacheBytes = 0;

const estimateSessionBytes = value => {
  let bytes = 4096;
  for (const turn of value?.turns || []) {
    bytes += 256 + (turn.prompt?.length || 0) * 2;
    for (const call of turn.toolCalls || []) {
      bytes += 256 + (call.detailTitle?.length || 0) * 2 + (call.outputPreview?.length || 0) * 2;
    }
  }
  bytes += (value?.requests?.length || 0) * 320 + (value?.errors?.length || 0) * 256;
  return bytes;
};

const evictSessionCacheEntry = key => {
  const existing = sessionParseCache.get(key);
  if (!existing) return;
  sessionParseCacheBytes = Math.max(0, sessionParseCacheBytes - existing.bytes);
  sessionParseCache.delete(key);
};

const safeFileStamp = filePath => {
  try {
    const s = statSync(filePath);
    return `${s.mtimeMs}:${s.size}:${s.ctimeMs}:${s.ino || 0}`;
  } catch {
    return '';
  }
};

const STALE_RUNNING_IDLE_MS = 10 * 60 * 1000;

function isStaleSession(dir, conversationId) {
  if (!conversationId) return false;
  const db = join(dir, 'conversations', conversationId + '.db');
  const paths = [transcriptPath(conversationId, dir), db, db + '-wal'];
  let lastWrite = 0;
  for (const path of paths) {
    try { lastWrite = Math.max(lastWrite, statSync(path).mtimeMs); } catch {}
  }
  return lastWrite > 0 && Date.now() - lastWrite >= STALE_RUNNING_IDLE_MS;
}

export function computeSessionInputStamp(dir, conversationId, execution = null, stale = isStaleSession(dir, conversationId)) {
  if (!conversationId) return '';
  const logsDir = join(dir, 'brain', conversationId, '.system_generated', 'logs');
  const txStamp = safeFileStamp(join(logsDir, 'transcript.jsonl'));
  const dbStamp = databaseStamp(join(dir, 'conversations', `${conversationId}.db`));
  const taskStamp = safeFileStamp(join(dir, 'brain', conversationId, 'task.md'));
  const hookStamp = ['max-telemetry.jsonl', 'telemetry.jsonl', 'powertools-telemetry.jsonl']
    .map(name => safeFileStamp(join(logsDir, name))).join(',');
  let execSig = '';
  if (execution) {
    try { execSig = JSON.stringify(execution); } catch {}
  }
  return `${txStamp}|${dbStamp}|${taskStamp}|${hookStamp}|${execSig}|${stale}`;
}

export function parseSessionData(requestedId, { includeSessions = true, strict = false, execution = null, appDataDir, cache = true } = {}) {
  const dir = appDataDir || getAppDataDir();
  const conversationId = strict && !requestedId ? '' : resolveConversationId(requestedId, { appDataDir: dir });
  const cacheKey = cache && !includeSessions && conversationId ? `${dir}\0${conversationId}` : '';
  const stale = isStaleSession(dir, conversationId);
  const inputStamp = conversationId ? computeSessionInputStamp(dir, conversationId, execution, stale) : '';
  if (cacheKey) {
    const cached = sessionParseCache.get(cacheKey);
    if (cached && cached.stamp === inputStamp) {
      sessionParseCache.delete(cacheKey);
      sessionParseCache.set(cacheKey, cached);
      const nextProgress = refreshProgressClock(cached.value.progress, Date.now());
      return nextProgress === cached.value.progress ? cached.value : { ...cached.value, progress: nextProgress };
    }
  }
  const sessions = includeSessions ? listRecentConversations({ appDataDir: dir }) : [];
  const txRead = conversationId ? readLinesDetailed(transcriptPath(conversationId, dir)) : { lines: [], error: null };
  const steps = resolveActiveTranscriptSteps(txRead.lines);
  let dbUnavailableReason = '';
  const database = conversationId
    ? readDatabase(dir, conversationId, { onUnavailable: reason => { dbUnavailableReason = reason; } })
    : null;
  const activeImageStepIndices = new Set();
  let hookReadError = null;
  const hookEvents = conversationId
    ? ['max-telemetry.jsonl', 'telemetry.jsonl', 'powertools-telemetry.jsonl'].flatMap(name => {
        const res = readLinesDetailed(join(dir, 'brain', conversationId, '.system_generated', 'logs', name));
        if (res.error && !hookReadError) hookReadError = res.error;
        return res.lines;
      })
    : [];
  const degraded = Boolean(
    txRead.error || hookReadError || (dbUnavailableReason && dbUnavailableReason !== 'missing' && dbUnavailableReason !== 'sqlite-unavailable')
  );
  if (degraded && cacheKey) {
    const prevGood = sessionParseCache.get(cacheKey);
    if (prevGood) {
      const { _inputStamp: _drop, ...safePrev } = prevGood.value;
      const nextProgress = refreshProgressClock(safePrev.progress, Date.now());
      return { ...safePrev, progress: nextProgress, _degraded: true };
    }
  }
  const turns = [];
  let turn, modelName = '';
  let latestInput = 0, latestCache = 0, latestOutput = 0;
  let totalInput = 0, totalCache = 0, totalOutput = 0, orphanToolCount = 0;
  let modelTimeMs = 0, timedOutputTokens = 0, generationTimeMs = 0;
  const ttfts = [], toolIntervals = [], transcriptCheckpoints = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const timing = database?.times.get(step.step_index);
    const createdMs = timing?.createdMs ?? (step.created_at ? Date.parse(step.created_at) : null);
    const completedMs = timing?.completedMs ?? timing?.finishedMs ?? null;
    if (step.type === 'USER_INPUT') {
      if (/^Error: The stream was interrupted/i.test(step.content || '')) continue;
      const selected = (step.content || '').match(/changed setting `Model Selection` from .*? to ([^\n]+?)\./);
      if (selected) modelName = selected[1].trim();
      const prompt = cleanPrompt(step.content);
      turn = {
        turnNumber: turns.length + 1, stepIndexStart: step.step_index, stepIndexEnd: step.step_index,
        _lastActiveStep: step.step_index,
        prompt, promptTitle: prompt.split('\n')[0].slice(0, 90),
        startedAtMs: createdMs, startedAtIso: iso(createdMs), completedAtMs: null, completedAtIso: null,
        durationMs: null, workedDurationMs: null, inputTokens: 0, cacheReadTokens: 0,
        outputTokens: 0, contextTokens: 0, stepCount: 0, toolCalls: [], toolGroups: [],
        assistantPreview: '', status: 'running'
      };
      turns.push(turn);
      continue;
    }
    if (turn) {
      turn.stepCount++;
      turn.stepIndexEnd = step.step_index;
      if (step.type !== 'SYSTEM_MESSAGE' && step.type !== 'EPHEMERAL_MESSAGE' && Number.isInteger(step.step_index)) {
        turn._lastActiveStep = step.step_index;
      }
      if (['PLANNER_RESPONSE', 'GENERIC', 'ERROR_MESSAGE', 'CHECKPOINT'].includes(step.type) && Number.isFinite(completedMs) && completedMs > (turn.completedAtMs || 0)) turn.completedAtMs = completedMs;
    }
    if (step.type === 'PLANNER_RESPONSE') {
      if (turn) turn.status = 'running';
      const input = number(step.input_tokens), cached = number(step.cache_read_tokens), output = number(step.output_tokens);
      totalInput += input; totalCache += cached; totalOutput += output;
      if (turn) {
        turn.inputTokens += input; turn.cacheReadTokens += cached; turn.outputTokens += output;
      }
      if (input + cached + output) {
        latestInput = input; latestCache = cached; latestOutput = output;
        if (turn) turn.contextTokens = input + cached;
      }
      if (turn && step.content) turn.assistantPreview = step.content.slice(0, 240);
      const duration = elapsed(createdMs, timing?.finishedMs ?? timing?.completedMs);
      const ttft = elapsed(createdMs, timing?.viewableMs);
      if (duration !== null && output > 0) {
        modelTimeMs += duration;
        const streamMs = elapsed(timing?.viewableMs, timing?.finishedMs);
        if (streamMs > 0) { timedOutputTokens += output; generationTimeMs += streamMs; }
        if (ttft !== null) ttfts.push(ttft);
      }
      const calls = Array.isArray(step.tool_calls) ? step.tool_calls : [];
      let hitToolBoundary = false;
      for (let c = 0; c < calls.length; c++) {
        const candidate = hitToolBoundary ? null : steps[i + 1 + c];
        if (!candidate || ['USER_INPUT', 'PLANNER_RESPONSE', 'CHECKPOINT'].includes(candidate.type)) hitToolBoundary = true;
        const result = !hitToolBoundary && candidate?.type === 'GENERIC' ? candidate : null;
        const hasActivePayload = database?.activePayloadStepIndices.has(result?.step_index);
        const tool = turn || hasActivePayload ? classify(calls[c]) : null;
        // shortcut: count image-path reads until persisted media can be checked without loading large BLOBs.
        if (hasActivePayload && /^(read_file|view_file)$/.test(tool.toolName)
          && /\.(png|jpe?g|webp|bmp|tiff?|heic|gif)$/i.test(tool.itemLabel)) activeImageStepIndices.add(result.step_index);
        const content = result ? result.content || '' : '';
        const resultTiming = result ? database?.times.get(result.step_index) : null;
        const matchTime = label => { const m = content.match(new RegExp(`${label}:\\s*([^\\r\\n]+)`)); return m ? Date.parse(m[1]) : null; };
        const start = resultTiming?.startedMs ?? matchTime('Created At');
        const end = resultTiming?.completedMs ?? matchTime('Completed At');
        const durationMs = elapsed(start, end);
        if (durationMs !== null) toolIntervals.push([start, end]);
        if (turn) {
          if (Number.isFinite(end) && end > (turn.completedAtMs || 0)) turn.completedAtMs = end;
          turn.toolCalls.push({
            id: `step-${step.step_index}-tool-${c}`, stepIndex: step.step_index, ...tool,
            startedAtIso: iso(start), completedAtIso: iso(end), durationMs,
            outputPreview: content.replace(/^(Created At|Completed At):[^\r\n]*[\r\n]+/gm, '').slice(0, 1600)
          });
        } else {
          orphanToolCount++;
        }
      }
      if (turn && !calls.length && step.content) turn.status = 'complete';
    }
    if (turn && step.type === 'ERROR_MESSAGE') turn.status = 'error';
    if (step.type === 'CHECKPOINT') {
      const summaryTokens = number(step.output_tokens) || Math.ceil((step.content || '').length / 4);
      if (Number.isInteger(step.step_index)) transcriptCheckpoints.push({ stepIndex: step.step_index, summaryTokens });
      latestInput = summaryTokens; latestCache = 0; latestOutput = 0;
      if (turn) {
        turn.contextTokens = summaryTokens;
        if (!turn.assistantPreview && step.content) turn.assistantPreview = step.content.slice(0, 240);
        turn.status = 'complete';
      }
    }
  }
  let matchedLiveLast = false;
  if (turns.length) {
    const resolvedLast = resolveTurnExecution(turns.at(-1), execution, conversationId, steps);
    matchedLiveLast = resolvedLast !== turns.at(-1);
    turns[turns.length - 1] = resolvedLast;
  }
  const dbExecutions = Array.isArray(database?.executions) ? database.executions : [];
  const liveIdleForConv = Boolean(
    execution?.conversationId === conversationId &&
    execution.status === 1 &&
    !execution.notFullyIdle &&
    !(Array.isArray(execution.activeSubagents) && execution.activeSubagents.length > 0)
  );
  const liveActiveForConv = Boolean(
    execution?.conversationId === conversationId &&
    ([2, 3, 4].includes(execution.status) || execution.notFullyIdle === true || (Array.isArray(execution.activeSubagents) && execution.activeSubagents.length > 0))
  );
  for (let i = 0; i < turns.length; i++) {
    const t = turns[i];
    const activeTurnStep = Number.isInteger(t._lastActiveStep) ? t._lastActiveStep : t.stepIndexEnd;
    if ((i < turns.length - 1 || !matchedLiveLast) && dbExecutions.length) {
      const nextStart = i + 1 < turns.length ? turns[i + 1].stepIndexStart : Infinity;
      const lastNonSystemStep = i === turns.length - 1
        ? ([...steps].reverse().find(s => s && s.type !== 'SYSTEM_MESSAGE' && s.type !== 'EPHEMERAL_MESSAGE')?.step_index ?? activeTurnStep)
        : activeTurnStep;
      let persisted = [...dbExecutions].reverse().find(e =>
        Number.isInteger(e?.stepIndex) && e.stepIndex >= t.stepIndexStart && e.stepIndex < nextStart && e.stepIndex >= lastNonSystemStep
      );
      if (!persisted && i === turns.length - 1 && t.stepIndexStart === lastNonSystemStep && t.stepIndexStart === 0) {
        const preStepFail = dbExecutions.at(-1);
        if (preStepFail && preStepFail.stepIndex === -1 && [1, 2, 3, 6, 11].includes(preStepFail.terminationReason)) {
          persisted = preStepFail;
        }
      }
      if (persisted) {
        const r = persisted.terminationReason;
        if (r === 2) t.status = 'stopped';
        else if ([1, 3, 6, 11].includes(r)) t.status = 'error';
        else if ([4, 8, 9, 10].includes(r) && t.status === 'running') t.status = 'complete';
      }
    }
    if (i < turns.length - 1 && t.status === 'running') t.status = 'stopped';
    else if (i === turns.length - 1 && !matchedLiveLast && t.status === 'running') {
      if (liveIdleForConv) {
        const r = execution.terminationReason;
        if (r === 2) t.status = 'stopped';
        else if ([1, 3, 6, 11].includes(r)) t.status = 'error';
        else if ([4, 8, 9, 10].includes(r) || t.assistantPreview) t.status = 'complete';
        else t.status = 'stopped';
      } else if (!liveActiveForConv && database && stale) {
        t.status = t.assistantPreview ? 'complete' : 'stopped';
      }
    }
    delete t._lastActiveStep;
    t.completedAtIso = iso(t.completedAtMs);
    t.durationMs = elapsed(t.startedAtMs, t.completedAtMs);
    t.workedDurationMs = t.durationMs;
    const groups = new Map();
    for (const call of t.toolCalls) {
      if (!groups.has(call.groupKey)) groups.set(call.groupKey, { groupKey: call.groupKey, groupLabel: call.groupLabel, items: [] });
      groups.get(call.groupKey).items.push(call);
    }
    t.toolGroups = [...groups.values()];
  }
  let toolTimeMs = 0, interval = null;
  for (const next of toolIntervals.sort((a, b) => a[0] - b[0])) {
    if (!interval || next[0] > interval[1]) { if (interval) toolTimeMs += interval[1] - interval[0]; interval = [...next]; }
    else interval[1] = Math.max(interval[1], next[1]);
  }
  if (interval) toolTimeMs += interval[1] - interval[0];
  const firstTxStepIdx = steps.length && Number.isInteger(steps[0]?.step_index) ? steps[0].step_index : 0;
  const ownMinStepIndex = Number.isInteger(database?.ownMinStepIndex) && database.ownMinStepIndex > 0
    ? database.ownMinStepIndex
    : (database?.hasExternalParent && firstTxStepIdx > 0 ? firstTxStepIdx : 0);
  const allDbGenerations = database?.generations || [];
  const ownGenerations = ownMinStepIndex > 0
    ? allDbGenerations.filter(g => Array.isArray(g.stepIndices) && g.stepIndices.length > 0 && Math.max(...g.stepIndices) >= ownMinStepIndex)
    : allDbGenerations;
  const contextPoolGens = ownGenerations.length > 0 ? ownGenerations : allDbGenerations;
  const validContextGens = contextPoolGens.filter(g => g.context || g.providerInputTokens > 0);
  // Prefer the latest healthy generation so a trailing failed/aborted request does not zero out single-step cache display.
  const rawLatestGen = validContextGens.filter(g => !g.error).at(-1) || validContextGens.at(-1);
  const cpMap = new Map();
  for (const cp of database?.checkpoints || []) cpMap.set(cp.stepIndex, cp.summaryTokens || 0);
  for (const idx of database?.checkpointSteps || []) if (!cpMap.has(idx)) cpMap.set(idx, 0);
  for (const cp of transcriptCheckpoints) if (!cpMap.get(cp.stepIndex)) cpMap.set(cp.stepIndex, cp.summaryTokens || 0);
  const checkpoints = [...cpMap.entries()].sort((a, b) => a[0] - b[0]).map(([stepIndex, summaryTokens]) => ({ stepIndex, summaryTokens }));
  const checkpointSteps = checkpoints.map(c => c.stepIndex);
  const latestGen = compactGeneration(rawLatestGen, contextPoolGens, checkpoints);
  if (latestGen?.modelName) modelName = latestGen.modelName;
  // Provider completion timings are persisted with each generation (scoped to this conversation's own steps).
  const timed = ownGenerations.filter(g => !g.error && g.outputTokens > 0 && g.streamingMs > 0 && g.ttftMs !== null);
  if (timed.length) {
    modelTimeMs = timed.reduce((n, g) => n + g.ttftMs + g.streamingMs, 0);
    generationTimeMs = timed.reduce((n, g) => n + g.streamingMs, 0);
    timedOutputTokens = timed.reduce((n, g) => n + g.outputTokens, 0);
    ttfts.length = 0;
    for (const g of timed) ttfts.push(g.ttftMs);
  }
  const context = contextSnapshot(latestGen, latestInput + latestCache, execution?.contextUsage || null, modelName);
  const multiModel = modelContexts(contextPoolGens, checkpointSteps, checkpoints);
  const requests = requestEvents(database, conversationId, { minStepIndex: ownMinStepIndex });
  if (totalInput + totalCache + totalOutput === 0 && requests.length > 0) {
    for (const r of requests) {
      totalInput += number(r.inputTokens);
      totalCache += number(r.cacheReadTokens);
      totalOutput += number(r.outputTokens);
    }
  } else {
    // CHECKPOINT LLM calls are not transcript PLANNER_RESPONSE steps, so add their usage on top.
    for (const r of requests.filter(isAuxiliaryRequest)) {
      totalInput += number(r.inputTokens);
      totalCache += number(r.cacheReadTokens);
      totalOutput += number(r.outputTokens);
    }
  }
  const totalInputAndCache = totalInput + totalCache;
  const errors = steps.filter(s => s.type === 'ERROR_MESSAGE').map(s => ({ id: `step-${s.step_index}`, timestampMs: database?.times.get(s.step_index)?.createdMs ?? Date.parse(s.created_at), message: s.content || '', stepIndex: s.step_index }));
  const failedRequests = requests.filter(r => r.error);
  const failedGens = ownGenerations.filter(g => g.error);
  const normErr = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const matchedErrorIndices = new Set();
  let extraRequestErrors = 0;
  for (let idx = 0; idx < failedRequests.length; idx++) {
    const req = failedRequests[idx];
    const gen = failedGens[idx];
    const reqMsg = normErr(req.error);
    const stepSet = Array.isArray(gen?.stepIndices) ? new Set(gen.stepIndices) : null;
    const matchIdx = errors.findIndex((err, errIdx) => {
      if (matchedErrorIndices.has(errIdx)) return false;
      if (stepSet && Number.isInteger(err.stepIndex) && (stepSet.has(err.stepIndex) || stepSet.has(err.stepIndex - 1))) return true;
      const errMsg = normErr(err.message);
      const dt = Number.isFinite(err.timestampMs) && Number.isFinite(req.timestampMs) ? Math.abs(err.timestampMs - req.timestampMs) : null;
      if (errMsg && reqMsg && (errMsg === reqMsg || errMsg.includes(reqMsg) || reqMsg.includes(errMsg))) {
        return dt === null || dt <= 15000;
      }
      return dt !== null && dt <= 5000;
    });
    if (matchIdx >= 0) matchedErrorIndices.add(matchIdx);
    else extraRequestErrors++;
  }
  const errorCount = errors.length + extraRequestErrors;
  const speeds = requests.map(r => r.tps).filter(Number.isFinite);
  let peakTps = null;
  for (const s of speeds) if (peakTps === null || s > peakTps) peakTps = s;
  const completeRequests = requests.filter(r => r.tps != null && r.outputTokens > 0);
  const requestDuration = completeRequests.reduce((sum, r) => sum + (r.effectiveGenMs ?? r.durationMs ?? 0), 0);
  const cwInputTokens = latestGen ? latestGen.inputTokens : latestInput;
  const cwCacheReadTokens = latestGen ? latestGen.cacheReadTokens : latestCache;
  const cwOutputTokens = latestGen ? latestGen.outputTokens : latestOutput;
  const cwStepTotal = (cwInputTokens || 0) + (cwCacheReadTokens || 0);
  const isPostCompactionIdle = Boolean(latestGen?.compacted || (!latestGen && checkpoints.length > 0 && steps.at(-1)?.type === 'CHECKPOINT'));
  const latestCacheHitPercent = cwStepTotal > 0 ? Number((cwCacheReadTokens / cwStepTotal * 100).toFixed(1)) : null;
  const ownExecutions = ownMinStepIndex > 0
    ? dbExecutions.filter(e => !Number.isInteger(e?.stepIndex) || e.stepIndex >= ownMinStepIndex)
    : dbExecutions;
  let taskReadError = false;
  const progress = readProgress(dir, conversationId, turns, steps, Date.now(), database, execution, {
    onTaskReadError: () => { taskReadError = true; }
  });
  const finalDegraded = degraded || taskReadError;
  if (finalDegraded && cacheKey) {
    const prevGood = sessionParseCache.get(cacheKey);
    if (prevGood) {
      const { _inputStamp: _drop, ...safePrev } = prevGood.value;
      const nextProgress = refreshProgressClock(safePrev.progress, Date.now());
      return { ...safePrev, progress: nextProgress, _degraded: true };
    }
  }
  const result = {
    conversationId, sessions, modelName: modelName || '未知模型', hookEventsCount: hookEvents.length,
    contextWindow: {
      ...context,
      ...multiModel,
      compacted: isPostCompactionIdle,
      activePayloadBytes: database?.activePayloadBytes ?? null,
      activeImageSteps: database?.activePayloadBytes != null ? activeImageStepIndices.size : null,
      inputTokens: cwInputTokens,
      cacheReadTokens: cwCacheReadTokens,
      outputTokens: cwOutputTokens
    },
    telemetry: {
      turnCount: turns.length, stepCount: steps.length,
      modelTimeMs: modelTimeMs || null, toolTimeMs: toolIntervals.length ? toolTimeMs : null,
      avgTtftMs: ttfts.length ? Math.round(ttfts.reduce((a, b) => a + b, 0) / ttfts.length) : null,
      tps: requestDuration > 0 ? Number((completeRequests.reduce((sum, r) => sum + r.outputTokens, 0) * 1000 / requestDuration).toFixed(1)) : null,
      peakTps,
      latestTps: speeds.at(-1) ?? null, requestCount: requests.length, errorCount,
      thinkingTokens: requests.reduce((n, r) => n + r.thinkingTokens, 0),
      toolCount: turns.reduce((n, t) => n + t.toolCalls.length, 0) + orphanToolCount,
      timedOutputTokens, generationTimeMs: generationTimeMs || null,
      totalTokens: totalInputAndCache + totalOutput, inputTokens: totalInput,
      cacheReadTokens: totalCache, outputTokens: totalOutput,
      latestCacheHitPercent,
      cacheHitPercent: totalInputAndCache > 0 ? Number((totalCache / totalInputAndCache * 100).toFixed(1)) : null
    }, turns, executions: ownExecutions, requests, errors, transcriptGoal: extractTranscriptGoal(steps, database), progress,
    ...(!finalDegraded && inputStamp ? { _inputStamp: inputStamp } : {}),
    ...(finalDegraded ? { _degraded: true } : {})
  };
  if (cacheKey && !finalDegraded) {
    const entryBytes = estimateSessionBytes(result);
    evictSessionCacheEntry(cacheKey);
    if (entryBytes <= SESSION_CACHE_SINGLE_MAX_BYTES) {
      sessionParseCache.set(cacheKey, { stamp: inputStamp, value: result, bytes: entryBytes });
      sessionParseCacheBytes += entryBytes;
      while (sessionParseCache.size > 1 && (sessionParseCache.size > SESSION_CACHE_LIMIT || sessionParseCacheBytes > SESSION_CACHE_MAX_BYTES)) {
        evictSessionCacheEntry(sessionParseCache.keys().next().value);
      }
    }
  }
  return result;
}

export async function readConversationState(bus, ctx, { conversationId, execution, contextUsage }, sshHost) {
  const mergedExecution = contextUsage && (!execution || !execution.contextUsage)
    ? { ...(execution || { conversationId }), contextUsage }
    : execution;
  const parsed = sshHost
    ? await ctx.remote.state(sshHost, { conversationId, execution: mergedExecution })
    : ctx.parseSessionData(conversationId, { includeSessions: false, strict: true, execution: mergedExecution });
  const curSettings = ctx.settings.get();
  const enriched = await bus.runAsync('state.enrich', { goal: null }, { parsed, conversationId, execution, curSettings });
  return { ...parsed, goal: enriched?.goal ?? null, settings: curSettings };
}

export function exportTranscript(conversationId, targetTurnNumber, { appDataDir } = {}) {
  const dir = appDataDir || getAppDataDir();
  if (!validId(conversationId) || !existsSync(transcriptPath(conversationId, dir))) throw new Error('找不到源会话');
  const data = parseSessionData(conversationId, { includeSessions: false, appDataDir: dir });
  const turnNumber = targetTurnNumber ?? data.turns.length;
  if (!Number.isInteger(turnNumber) || turnNumber < 1 || turnNumber > data.turns.length) throw new Error('轮次不存在');
  const next = data.turns[turnNumber];
  const activeSteps = resolveActiveTranscriptSteps(readLines(transcriptPath(conversationId, dir)));
  const steps = activeSteps.filter(s => !next || s.step_index < next.stepIndexStart);
  const lines = ['# 会话上下文', `源会话: ${conversationId}`, `截至轮次: ${turnNumber}`, ''];
  for (const step of steps) {
    if (step.type === 'USER_INPUT') lines.push('## 用户', cleanPrompt(step.content), '');
    else if (step.type === 'PLANNER_RESPONSE') {
      if (step.content) lines.push('## 助手', step.content, '');
      if (step.tool_calls?.length) lines.push('## 工具调用', JSON.stringify(step.tool_calls, null, 2), '');
    } else if (step.type === 'GENERIC' || step.type === 'ERROR_MESSAGE') lines.push(`## ${step.type === 'GENERIC' ? '工具结果' : '错误'}`, step.content || '', '');
  }
  const markdownTranscript = lines.join('\n');
  const scratchDir = join(dir, 'brain', conversationId, 'scratch');
  mkdirSync(scratchDir, { recursive: true });
  const stem = `branch-turn-${turnNumber}-${randomUUID()}`;
  const snapshotPath = join(scratchDir, `${stem}.md`), rawSnapshotPath = join(scratchDir, `${stem}.jsonl`);
  writeFileSync(snapshotPath, markdownTranscript, 'utf8');
  writeFileSync(rawSnapshotPath, steps.map(s => JSON.stringify(s)).join('\n') + '\n', 'utf8');
  return {
    snapshotPath, rawSnapshotPath, markdownTranscript,
    turnNumber
  };
}

function hydrateTruncatedSteps(steps, fullFilePath, maxFullBytes = 64 * 1024 * 1024) {
  const needed = new Set();
  for (const step of steps) {
    if (Array.isArray(step?.truncated_fields) && step.truncated_fields.length > 0 && isStepIndex(step.step_index)) {
      needed.add(step.step_index);
    }
  }
  if (!needed.size) return steps;
  try {
    if (!existsSync(fullFilePath)) return steps;
    const st = statSync(fullFilePath);
    if (!st.isFile() || st.size <= 0 || st.size > maxFullBytes) return steps;
    const parsedFull = [];
    for (const line of readFileSync(fullFilePath, 'utf8').split('\n')) {
      if (!line) continue;
      try {
        parsedFull.push(JSON.parse(line));
      } catch {}
    }
    const active = resolveActiveTranscriptSteps(parsedFull, step =>
      needed.has(step.step_index) ? step : { step_index: step.step_index });
    const byStepIndex = new Map(active.filter(step => needed.has(step.step_index)).map(step => [step.step_index, step]));
    if (!byStepIndex.size) return steps;
    return steps.map(step => {
      if (Array.isArray(step?.truncated_fields) && step.truncated_fields.length > 0 && isStepIndex(step.step_index)) {
        const full = byStepIndex.get(step.step_index);
        if (!full || full.type !== step.type || (full.created_at && step.created_at && full.created_at !== step.created_at)) return step;
        return {
          ...step,
          ...(typeof full.content === 'string' ? { content: full.content } : {}),
          ...(Array.isArray(full.tool_calls) ? { tool_calls: full.tool_calls } : {}),
          ...(typeof full.thinking === 'string' ? { thinking: full.thinking } : {})
        };
      }
      return step;
    });
  } catch {
    return steps;
  }
}

function fenceFor(text) {
  let maxTicks = 2;
  const matches = String(text || '').match(/`+/g);
  if (matches) {
    for (const m of matches) if (m.length > maxTicks) maxTicks = m.length;
  }
  return '`'.repeat(maxTicks + 1);
}

function normalizeToolCallArgs(rawArgs) {
  if (!rawArgs || typeof rawArgs !== 'object') return {};
  return Object.fromEntries(Object.entries(rawArgs).map(([key, value]) => {
    if (typeof value === 'string' && (value.startsWith('"') || value.startsWith('{') || value.startsWith('['))) {
      try { value = JSON.parse(value); } catch {}
    }
    return [key, value];
  }));
}

function escapeHtmlSummary(text) {
  return String(text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const TOOL_RESULT_STEP_TYPES = new Set([
  'GENERIC', 'VIEW_FILE', 'RUN_COMMAND', 'CODE_ACTION', 'LIST_DIRECTORY',
  'SEARCH_WEB', 'GREP_SEARCH', 'GENERATE_IMAGE', 'READ_URL_CONTENT'
]);
const TOOL_PAIR_BARRIER_TYPES = new Set(['USER_INPUT', 'PLANNER_RESPONSE', 'CHECKPOINT']);
const MAX_THINKING_CHARS = 4000;
const MAX_SYSTEM_MSG_CHARS = 2000;
const MAX_SYSTEM_MSGS_PER_TURN = 20;
const MAX_AUX_BLOCK_CHARS = 4000;

function boundMarkdownBlock(text, limit, en) {
  const s = String(text || '').trim();
  if (!s || s.length <= limit) return s;
  return `${s.slice(0, limit)}\n\n… (${en ? 'truncated' : '已截断'}, ${s.length} ${en ? 'chars' : '字符'})`;
}

function summarizeSystemTitle(steps, en) {
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    if (step.type === 'SYSTEM_MESSAGE' || step.type === 'PLANNER_RESPONSE') {
      const cleaned = String(step.content || '')
        .replace(/The following is a <SYSTEM_MESSAGE>[\s\S]*?<SYSTEM_MESSAGE>/g, '')
        .replace(/<\/?SYSTEM_MESSAGE>/g, '')
        .trim();
      const firstLine = cleaned.split(/\r?\n/).map(l => l.trim()).find(Boolean);
      if (firstLine) return firstLine.slice(0, 80);
    }
  }
  return en ? 'Conversation' : '会话记录';
}

export function formatConversationMarkdown(conversationId, { upToTurn = null, title = '', language = 'zh-CN', maxChars = 8 * 1024 * 1024, appDataDir } = {}) {
  const dir = appDataDir || getAppDataDir();
  const txFile = transcriptPath(conversationId, dir);
  if (!validId(conversationId) || !existsSync(txFile)) throw new Error('找不到对应会话记录');

  const rawSteps = resolveActiveTranscriptSteps(readLines(txFile));
  const fullPath = join(dir, 'brain', conversationId, '.system_generated', 'logs', 'transcript_full.jsonl');
  const steps = hydrateTruncatedSteps(rawSteps, fullPath);

  const turns = [];
  const leadingEntries = [];
  let cur = null;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (!step || typeof step !== 'object') continue;
    if (step.type === 'USER_INPUT') {
      if (/^Error: The stream was interrupted/i.test(step.content || '')) continue;
      const prompt = cleanPrompt(step.content);
      cur = {
        turnNumber: turns.length + 1,
        implicit: false,
        prompt,
        media: Array.isArray(step.media) ? step.media : [],
        createdAt: step.created_at || '',
        stepEntries: []
      };
      turns.push(cur);
      continue;
    }
    if (cur) cur.stepEntries.push({ step, index: i });
    else leadingEntries.push({ step, index: i });
  }

  if (!turns.length) {
    const hasRenderable = leadingEntries.some(({ step }) =>
      step && (
        step.type === 'PLANNER_RESPONSE' ||
        TOOL_RESULT_STEP_TYPES.has(step.type) ||
        step.type === 'SYSTEM_MESSAGE' ||
        step.type === 'ERROR_MESSAGE' ||
        step.type === 'CHECKPOINT' ||
        step.type === 'CONVERSATION_HISTORY'
      )
    );
    if (!hasRenderable) throw new Error('该会话暂无可复制的对话内容');
    turns.push({
      turnNumber: 1,
      implicit: true,
      prompt: '',
      media: [],
      createdAt: leadingEntries[0]?.step?.created_at || '',
      stepEntries: leadingEntries
    });
  }

  const targetTurn = upToTurn == null ? turns.length : Number(upToTurn);
  if (!Number.isInteger(targetTurn) || targetTurn < 1 || targetTurn > turns.length) {
    throw new Error('指定的轮次超出范围');
  }

  const sliceTurns = turns.slice(0, targetTurn);
  const en = language === 'en';
  const resolvedTitle = String(title || '').trim()
    || sliceTurns[0]?.prompt?.split('\n')[0]?.slice(0, 80)
    || summarizeSystemTitle(steps, en);
  const userHeading = en ? 'User' : '用户';
  const assistantHeading = en ? 'Assistant' : '助手';
  const out = [`# ${resolvedTitle}`, ''];

  const toolStepLabel = stepType => {
    if (stepType === 'GENERIC') return en ? 'Tool output' : '工具结果';
    return `${en ? 'Tool output' : '工具结果'}: <code>${escapeHtmlSummary(stepType)}</code>`;
  };

  for (const t of sliceTurns) {
    if (!t.implicit) {
      out.push(`## ${userHeading} (#${t.turnNumber})`, '', t.prompt, '');
      if (t.media.length > 0) {
        for (const m of t.media) {
          const uri = String(m?.uri || '').trim();
          const mime = String(m?.mime_type || m?.mimeType || 'media').trim();
          if (uri) out.push(`- ${en ? 'Attachment' : '附件'} (\`${mime}\`): \`${uri}\``);
        }
        out.push('');
      }
    }

    const blocks = [];
    const consumedToolSteps = new Set();
    const turnSteps = t.stepEntries;
    const seenSysHashes = new Map();
    const sysIndices = [];
    for (let idx = 0; idx < turnSteps.length; idx++) {
      if (turnSteps[idx]?.step?.type === 'SYSTEM_MESSAGE' && String(turnSteps[idx].step.content || '').trim()) {
        sysIndices.push(idx);
      }
    }
    const sysKeepSet = sysIndices.length > MAX_SYSTEM_MSGS_PER_TURN
      ? new Set([...sysIndices.slice(0, Math.floor(MAX_SYSTEM_MSGS_PER_TURN / 2)), ...sysIndices.slice(-Math.ceil(MAX_SYSTEM_MSGS_PER_TURN / 2))])
      : null;
    let omittedSysCount = 0;
    const flushOmittedSys = () => {
      if (omittedSysCount <= 0) return;
      blocks.push(`<!-- ${en ? `Omitted ${omittedSysCount} system notification(s)` : `已省略 ${omittedSysCount} 条重复/中间系统消息`} -->`);
      omittedSysCount = 0;
    };

    for (let idx = 0; idx < turnSteps.length; idx++) {
      const { step } = turnSteps[idx];
      if (step.type !== 'SYSTEM_MESSAGE') flushOmittedSys();
      if (step.type === 'PLANNER_RESPONSE') {
        const rawThinking = typeof step.thinking === 'string' ? step.thinking.trim() : '';
        if (rawThinking) {
          const boundedThinking = boundMarkdownBlock(rawThinking, MAX_THINKING_CHARS, en);
          const thinkFence = fenceFor(boundedThinking);
          blocks.push([
            '<details>',
            `<summary>${en ? 'Thinking' : '思考过程'}</summary>`,
            '',
            `${thinkFence}text`,
            boundedThinking,
            thinkFence,
            '',
            '</details>'
          ].join('\n'));
        }

        const cleaned = String(step.content || '')
          .replace(/<!--\s*GOAL_(?:COMPLETE|CANCELLED)\s*-->/g, '')
          .trim();
        if (cleaned) blocks.push(cleaned);

        const calls = Array.isArray(step.tool_calls) ? step.tool_calls : [];
        let scanIdx = idx + 1;
        for (let c = 0; c < calls.length; c++) {
          const call = calls[c];
          const info = classify(call);
          const parsedArgs = normalizeToolCallArgs(call?.args);
          let matchedEntry = null;
          while (scanIdx < turnSteps.length) {
            const candidate = turnSteps[scanIdx];
            const cType = candidate?.step?.type;
            if (!cType || TOOL_PAIR_BARRIER_TYPES.has(cType)) break;
            if (TOOL_RESULT_STEP_TYPES.has(cType) && !consumedToolSteps.has(scanIdx)) {
              matchedEntry = candidate;
              consumedToolSteps.add(scanIdx);
              scanIdx++;
              break;
            }
            scanIdx++;
          }
          let resultContent = matchedEntry ? String(matchedEntry.step.content || '').trim() : '';
          if (matchedEntry?.step?.exit_code != null && resultContent && !/exit(?:ed with)? code/i.test(resultContent)) {
            resultContent = `Exit code: ${matchedEntry.step.exit_code}\n${resultContent}`;
          }
          const shortLabel = String(info.itemLabel || '').replace(/\r?\n/g, ' ').trim().slice(0, 120);
          const summaryTitle = shortLabel && shortLabel !== info.toolName
            ? `${en ? 'Tool call' : '工具调用'}: <code>${escapeHtmlSummary(info.toolName)}</code> — ${escapeHtmlSummary(shortLabel)}`
            : `${en ? 'Tool call' : '工具调用'}: <code>${escapeHtmlSummary(info.toolName)}</code>`;
          const detailLines = ['<details>', `<summary>${summaryTitle}</summary>`, ''];
          if (Object.keys(parsedArgs).length > 0) {
            const argsJson = JSON.stringify(parsedArgs, null, 2);
            const argFence = fenceFor(argsJson);
            detailLines.push(`**${en ? 'Arguments' : '参数'}**`, '', `${argFence}json`, argsJson, argFence, '');
          }
          if (resultContent) {
            const resFence = fenceFor(resultContent);
            detailLines.push(`**${en ? 'Output' : '结果'}**`, '', `${resFence}text`, resultContent, resFence, '');
          }
          detailLines.push('</details>');
          blocks.push(detailLines.join('\n'));
        }
      } else if (TOOL_RESULT_STEP_TYPES.has(step.type) && !consumedToolSteps.has(idx)) {
        let resultText = String(step.content || '').trim();
        if (step.exit_code != null && resultText && !/exit(?:ed with)? code/i.test(resultText)) {
          resultText = `Exit code: ${step.exit_code}\n${resultText}`;
        }
        if (resultText) {
          const resFence = fenceFor(resultText);
          blocks.push([
            '<details>',
            `<summary>${toolStepLabel(step.type)}</summary>`,
            '',
            `${resFence}text`,
            resultText,
            resFence,
            '',
            '</details>'
          ].join('\n'));
        }
      } else if (step.type === 'SYSTEM_MESSAGE') {
        const sysText = String(step.content || '').trim();
        if (sysText) {
          if (sysKeepSet && !sysKeepSet.has(idx)) {
            omittedSysCount++;
            continue;
          }
          const prevCount = seenSysHashes.get(sysText) || 0;
          seenSysHashes.set(sysText, prevCount + 1);
          if (prevCount >= 1) {
            omittedSysCount++;
            continue;
          }
          flushOmittedSys();
          const boundedSys = boundMarkdownBlock(sysText, MAX_SYSTEM_MSG_CHARS, en);
          const sysFence = fenceFor(boundedSys);
          blocks.push([
            '<details>',
            `<summary>${en ? 'System notification' : '系统消息'}</summary>`,
            '',
            `${sysFence}text`,
            boundedSys,
            sysFence,
            '',
            '</details>'
          ].join('\n'));
        }
      } else if (step.type === 'CHECKPOINT' && step.content) {
        const cpText = boundMarkdownBlock(step.content, MAX_AUX_BLOCK_CHARS, en);
        if (cpText) {
          const cpFence = fenceFor(cpText);
          blocks.push([
            '<details>',
            `<summary>${en ? 'Context checkpoint' : '上下文摘要 (Checkpoint)'}</summary>`,
            '',
            `${cpFence}text`,
            cpText,
            cpFence,
            '',
            '</details>'
          ].join('\n'));
        }
      } else if (step.type === 'CONVERSATION_HISTORY' && step.content) {
        const histText = boundMarkdownBlock(step.content, MAX_AUX_BLOCK_CHARS, en);
        if (histText) {
          const histFence = fenceFor(histText);
          blocks.push([
            '<details>',
            `<summary>${en ? 'Conversation history' : '历史上下文'}</summary>`,
            '',
            `${histFence}text`,
            histText,
            histFence,
            '',
            '</details>'
          ].join('\n'));
        }
      } else if (step.type === 'ERROR_MESSAGE' && step.content) {
        blocks.push(`> **${en ? 'Error' : '错误'}**: ${String(step.content).trim()}`);
      }
    }
    flushOmittedSys();

    if (blocks.length > 0) {
      out.push(`## ${assistantHeading}`, '', blocks.join('\n\n'), '');
    }
    out.push('---', '');
  }
  if (out.at(-2) === '---') out.splice(-2, 2);

  let markdown = out.join('\n').trim() + '\n';
  let truncated = false;
  if (markdown.length > maxChars) {
    markdown = markdown.slice(0, maxChars) + `\n\n<!-- ${en ? 'Truncated due to size limit' : '内容过长已截断'} -->\n`;
    truncated = true;
  }
  return {
    ok: true,
    conversationId,
    turnCount: sliceTurns.length,
    totalTurns: turns.length,
    truncated,
    markdown
  };
}
