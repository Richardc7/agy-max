import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { writeSystemClipboard } from '../lib/native-host.mjs';
import { MAX_TRANSCRIPT_BYTES, parseSessionData, formatConversationMarkdown } from '../lib/session-parser.mjs';


const varint = value => {
  const bytes = [];
  let n = BigInt(value);
  do {
    let b = Number(n & 127n);
    n >>= 7n;
    if (n) b |= 128;
    bytes.push(b);
  } while (n);
  return Buffer.from(bytes);
};
const integer = (n, value) => Buffer.concat([varint(n * 8), varint(value)]);
const bytesField = (n, value) => {
  const buf = Buffer.from(value);
  return Buffer.concat([varint(n * 8 + 2), varint(buf.length), buf]);
};
const concat = (...parts) => Buffer.concat(parts);

function makeFakeChild({ exitCode = 0, stderrText = '', spawnError = null, delayMs = 0, hang = false } = {}) {
  const child = new EventEmitter();
  const chunks = [];
  child.stdin = new PassThrough();
  child.stdin.on('data', chunk => chunks.push(Buffer.from(chunk)));
  child.stderr = new PassThrough();
  child.killed = false;
  child.kill = () => { child.killed = true; };
  child.getWritten = () => Buffer.concat(chunks).toString('utf8');
  if (!hang) {
    const emitResult = () => {
      if (spawnError) {
        child.emit('error', spawnError);
        return;
      }
      if (stderrText) child.stderr.end(stderrText);
      else child.stderr.end();
      child.emit('close', exitCode);
    };
    if (delayMs > 0) setTimeout(emitResult, delayMs);
    else queueMicrotask(emitResult);
  }
  return child;
}

test('writeSystemClipboard pipes UTF-8 via stdin with zero shell interpolation across platforms', async () => {
  const payload = '# 会话标题 `$(whoami)` $env:PATH\n\nEmoji: 🚀\n"quotes" & \'single\'';

  // Windows: PowerShell -STA reads UTF-8 from stdin, payload never enters argv
  const winCalls = [];
  let winChild;
  await writeSystemClipboard(payload, {
    platform: 'win32',
    spawnProcess: (cmd, args) => {
      winCalls.push({ cmd, args });
      winChild = makeFakeChild({ exitCode: 0 });
      return winChild;
    }
  });
  assert.equal(winCalls.length, 1);
  assert.match(winCalls[0].cmd, /powershell\.exe$/i);
  assert.ok(winCalls[0].args.includes('-STA'));
  assert.ok(!winCalls[0].args.join(' ').includes('$(whoami)'), 'payload must never be interpolated into argv');
  assert.equal(winChild.getWritten(), payload);

  // macOS: pbcopy with UTF-8 locale
  const macCalls = [];
  let macChild;
  await writeSystemClipboard(payload, {
    platform: 'darwin',
    spawnProcess: (cmd, args, opts) => {
      macCalls.push({ cmd, args, opts });
      macChild = makeFakeChild({ exitCode: 0 });
      return macChild;
    }
  });
  assert.equal(macCalls[0].cmd, 'pbcopy');
  assert.equal(macCalls[0].opts.env.LC_CTYPE, 'UTF-8');
  assert.equal(macChild.getWritten(), payload);

  // Linux: wl-copy ENOENT falls back to xclip
  const linuxCmds = [];
  let xclipChild;
  await writeSystemClipboard(payload, {
    platform: 'linux',
    spawnProcess: (cmd, args) => {
      linuxCmds.push([cmd, ...args]);
      if (cmd === 'wl-copy') {
        const err = new Error('spawn wl-copy ENOENT');
        err.code = 'ENOENT';
        return makeFakeChild({ spawnError: err });
      }
      xclipChild = makeFakeChild({ exitCode: 0 });
      return xclipChild;
    }
  });
  assert.deepEqual(linuxCmds, [['wl-copy'], ['xclip', '-selection', 'clipboard']]);
  assert.equal(xclipChild.getWritten(), payload);

  // Rejects invalid input, oversized text, and timeouts
  await assert.rejects(() => writeSystemClipboard(null), /无效/);
  await assert.rejects(() => writeSystemClipboard('x'.repeat(24 * 1024 * 1024 + 1)), /过大/);
  let hungChild;
  await assert.rejects(() => writeSystemClipboard('hello', {
    platform: 'darwin',
    timeoutMs: 30,
    spawnProcess: () => {
      hungChild = makeFakeChild({ hang: true });
      return hungChild;
    }
  }), /超时/);
  assert.equal(hungChild.killed, true);
});

test('formatConversationMarkdown handles non-USER_INPUT sessions, typed tool pairing across SYSTEM_MESSAGE, thinking, checkpoints, and SYSTEM_MESSAGE caps/dedup', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-md-rich-'));
  try {
    // 1. Non-USER_INPUT system-triggered / swarm-worker session
    const workerLogs = join(root, 'brain', 'worker-conv', '.system_generated', 'logs');
    mkdirSync(workerLogs, { recursive: true });
    writeFileSync(join(workerLogs, 'transcript.jsonl'), [
      JSON.stringify({ step_index: 0, type: 'SYSTEM_MESSAGE', content: 'You have just started. Audit copy-markdown.' }),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: 'Audit complete with zero gaps.' })
    ].join('\n') + '\n');
    const workerMd = formatConversationMarkdown('worker-conv', { appDataDir: root });
    assert.equal(workerMd.turnCount, 1);
    assert.match(workerMd.markdown, /^# You have just started\. Audit copy-markdown\.\n/);
    assert.ok(!workerMd.markdown.includes('## 用户'), 'implicit turn must not emit an empty User heading');
    assert.ok(workerMd.markdown.includes('Audit complete with zero gaps.'));

    // Truly empty session still throws
    const emptyLogs = join(root, 'brain', 'empty-conv', '.system_generated', 'logs');
    mkdirSync(emptyLogs, { recursive: true });
    writeFileSync(join(emptyLogs, 'transcript.jsonl'), JSON.stringify({ step_index: 0, type: 'EPHEMERAL_MESSAGE', content: 'ephemeral' }) + '\n');
    assert.throws(() => formatConversationMarkdown('empty-conv', { appDataDir: root }), /暂无可复制/);

    // 2. Interleaved SYSTEM_MESSAGE, typed tool steps, thinking, CHECKPOINT, CONVERSATION_HISTORY, SYSTEM_MESSAGE dedup + bounds
    const richLogs = join(root, 'brain', 'rich-conv', '.system_generated', 'logs');
    mkdirSync(richLogs, { recursive: true });
    const longThinking = 'T'.repeat(4500);
    const longSys = 'S'.repeat(2500);
    const repeatedSys = 'Duplicate notification payload.';
    const steps = [
      { step_index: 0, type: 'USER_INPUT', content: '<USER_REQUEST>Inspect legacy steps</USER_REQUEST>' },
      { step_index: 1, type: 'CONVERSATION_HISTORY', content: 'Carried-over summary block' },
      {
        step_index: 2,
        type: 'PLANNER_RESPONSE',
        thinking: longThinking,
        content: 'Inspecting files now.',
        tool_calls: [
          { name: 'list_dir', args: { DirectoryPath: '/workspace' } },
          { name: 'run_command', args: { CommandLine: 'npm test' } }
        ]
      },
      { step_index: 3, type: 'SYSTEM_MESSAGE', content: repeatedSys },
      { step_index: 4, type: 'LIST_DIRECTORY', content: 'index.mjs\nREADME.md' },
      { step_index: 5, type: 'SYSTEM_MESSAGE', content: repeatedSys },
      { step_index: 6, type: 'RUN_COMMAND', content: 'all tests green', exit_code: 0 },
      { step_index: 7, type: 'VIEW_FILE', content: 'orphan file view output' },
      { step_index: 8, type: 'CHECKPOINT', content: 'Compacted checkpoint summary' },
      { step_index: 9, type: 'SYSTEM_MESSAGE', content: longSys }
    ];
    // Add 25 distinct system notifications to exercise per-turn head+tail cap (20)
    for (let k = 0; k < 25; k++) {
      steps.push({ step_index: 10 + k, type: 'SYSTEM_MESSAGE', content: `Unique notice #${k}` });
    }
    writeFileSync(join(richLogs, 'transcript.jsonl'), steps.map(s => JSON.stringify(s)).join('\n') + '\n');

    const res = formatConversationMarkdown('rich-conv', { appDataDir: root });
    assert.equal(res.turnCount, 1);
    assert.ok(res.markdown.includes('<summary>思考过程</summary>'));
    assert.ok(res.markdown.includes('已截断, 4500 字符'), 'thinking should be bounded at 4000 chars');
    assert.ok(res.markdown.includes('index.mjs\nREADME.md'), 'LIST_DIRECTORY paired across interleaved SYSTEM_MESSAGE');
    assert.ok(res.markdown.includes('Exit code: 0\nall tests green'), 'RUN_COMMAND paired with exit_code');
    assert.ok(res.markdown.includes('<summary>工具结果: <code>VIEW_FILE</code></summary>') && res.markdown.includes('orphan file view output'));
    assert.ok(res.markdown.includes('<summary>上下文摘要 (Checkpoint)</summary>') && res.markdown.includes('Compacted checkpoint summary'));
    assert.ok(res.markdown.includes('<summary>历史上下文</summary>') && res.markdown.includes('Carried-over summary block'));
    assert.equal(res.markdown.split(repeatedSys).length - 1, 1, 'duplicate SYSTEM_MESSAGE deduped');
    assert.ok(res.markdown.includes('已截断, 2500 字符'), 'long SYSTEM_MESSAGE capped at 2000 chars');
    assert.ok(res.markdown.includes('已省略') && !res.markdown.includes('Unique notice #12'), 'middle SYSTEM_MESSAGE entries capped per turn');
    assert.ok(res.markdown.includes('Unique notice #24'), 'tail SYSTEM_MESSAGE preserved');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('parseSessionData resolves historical trailing SYSTEM_MESSAGE, pre-step failure, idle execution, and stale db turns while keeping fresh non-db turns running', t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-stuck-'));
  try {
    mkdirSync(join(root, 'conversations'), { recursive: true });

    // 1. Trailing SYSTEM_MESSAGE after finished turn with dbExecutions matching last non-system step
    const sysTrailLogs = join(root, 'brain', 'sys-trail', '.system_generated', 'logs');
    mkdirSync(sysTrailLogs, { recursive: true });
    writeFileSync(join(sysTrailLogs, 'transcript.jsonl'), [
      JSON.stringify({ step_index: 0, type: 'USER_INPUT', content: 'run tool' }),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: 'calling', tool_calls: [{ name: 'read_file', args: { Path: 'a.js' } }] }),
      JSON.stringify({ step_index: 2, type: 'GENERIC', content: 'ok' }),
      JSON.stringify({ step_index: 3, type: 'SYSTEM_MESSAGE', content: 'trailing system info' })
    ].join('\n') + '\n');
    const db1 = new DatabaseSync(join(root, 'conversations', 'sys-trail.db'));
    db1.exec('CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE executor_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps(idx INTEGER PRIMARY KEY, metadata BLOB);');
    // field 1 terminationReason=2 (stopped), field 3 stepIndex=2
    db1.prepare('INSERT INTO executor_metadata VALUES (?, ?)').run(0, concat(integer(1, 2), integer(3, 2)));
    db1.close();
    const s1 = parseSessionData('sys-trail', { includeSessions: false, appDataDir: root });
    assert.equal(s1.turns[0].status, 'stopped');

    // 1b. Pre-step failure (stepIndex === -1, terminationReason: 3) on turn 1 resolves to error
    const preFailLogs = join(root, 'brain', 'pre-fail', '.system_generated', 'logs');
    mkdirSync(preFailLogs, { recursive: true });
    writeFileSync(join(preFailLogs, 'transcript.jsonl'), [
      JSON.stringify({ step_index: 0, type: 'USER_INPUT', content: 'trigger failure' })
    ].join('\n') + '\n');
    const dbPre = new DatabaseSync(join(root, 'conversations', 'pre-fail.db'));
    dbPre.exec('CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE executor_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps(idx INTEGER PRIMARY KEY, metadata BLOB);');
    // field 1 terminationReason=3 (error), field 3 omitted -> defaults to -1
    dbPre.prepare('INSERT INTO executor_metadata VALUES (?, ?)').run(0, integer(1, 3));
    dbPre.close();
    const sPre = parseSessionData('pre-fail', { includeSessions: false, appDataDir: root });
    assert.equal(sPre.turns[0].status, 'error');

    // 2. Stale db-backed transcript (>10m old) without executions row resolves to complete
    const staleLogs = join(root, 'brain', 'stale-db', '.system_generated', 'logs');
    mkdirSync(staleLogs, { recursive: true });
    const staleTx = join(staleLogs, 'transcript.jsonl');
    const staleDbPath = join(root, 'conversations', 'stale-db.db');
    writeFileSync(staleTx, [
      JSON.stringify({ step_index: 0, type: 'USER_INPUT', content: 'old prompt' }),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: 'partial reply', tool_calls: [{ name: 'read_file', args: { Path: 'b.js' } }] })
    ].join('\n') + '\n');
    const db2 = new DatabaseSync(staleDbPath);
    db2.exec('CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps(idx INTEGER PRIMARY KEY, metadata BLOB);');
    db2.close();
    const oldTime = new Date(Date.now() - 15 * 60 * 1000);
    utimesSync(staleTx, oldTime, oldTime);
    utimesSync(staleDbPath, oldTime, oldTime);
    const now = Date.now();
    const clock = t.mock.method(Date, 'now', () => now - 12 * 60 * 1000);
    const stillRunning = parseSessionData('stale-db', { includeSessions: false, appDataDir: root });
    assert.equal(stillRunning.turns[0].status, 'running');
    clock.mock.restore();
    const s2 = parseSessionData('stale-db', { includeSessions: false, appDataDir: root });
    assert.equal(s2.turns[0].status, 'complete');
    assert.notEqual(s2._inputStamp, stillRunning._inputStamp);

    // 3. Fresh non-db transcript stays running; live idle execution resolves it
    const freshLogs = join(root, 'brain', 'fresh-turn', '.system_generated', 'logs');
    mkdirSync(freshLogs, { recursive: true });
    writeFileSync(join(freshLogs, 'transcript.jsonl'), [
      JSON.stringify({ step_index: 0, type: 'USER_INPUT', content: 'active prompt' }),
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', content: 'working...', tool_calls: [{ name: 'read_file', args: { Path: 'c.js' } }] })
    ].join('\n') + '\n');
    const s3Running = parseSessionData('fresh-turn', { includeSessions: false, appDataDir: root });
    assert.equal(s3Running.turns[0].status, 'running');
    const s3Idle = parseSessionData('fresh-turn', {
      includeSessions: false,
      appDataDir: root,
      execution: { conversationId: 'fresh-turn', status: 1, terminationReason: 4, notFullyIdle: false }
    });
    assert.equal(s3Idle.turns[0].status, 'complete');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('parseSessionData degrades cleanly when transcript.jsonl exceeds MAX_TRANSCRIPT_BYTES', () => {
  const root = mkdtempSync(join(tmpdir(), 'agy-huge-tx-'));
  try {
    const logs = join(root, 'brain', 'huge-tx', '.system_generated', 'logs');
    mkdirSync(logs, { recursive: true });
    const txPath = join(logs, 'transcript.jsonl');
    writeFileSync(txPath, '');
    truncateSync(txPath, MAX_TRANSCRIPT_BYTES + 1);
    const parsed = parseSessionData('huge-tx', { includeSessions: false, appDataDir: root });
    assert.equal(parsed._degraded, true);
    assert.deepEqual(parsed.turns, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
