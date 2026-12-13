export const LINK_METHODS = Object.freeze({
  hello: 'hello',
  confirm: 'confirm',
  unpair: 'unpair',
  state: 'state',
  open: 'open',
  earlier: 'earlier',
  close: 'close',
  send: 'send',
  edit: 'edit',
  rewindPlan: 'rewindPlan',
  stop: 'stop',
  cancelQueued: 'cancelQueued',
  sendQueuedNow: 'sendQueuedNow',
  moveQueued: 'moveQueued',
  answer: 'answer',
  startPlan: 'startPlan',
  choose: 'choose',
  quota: 'quota',
  rename: 'rename',
  pin: 'pin',
  pinProject: 'pinProject',
  archive: 'archive',
  delete: 'delete',
  hideProject: 'hideProject',
  keep: 'keep',
  undo: 'undo',
  stopTask: 'stopTask',
  output: 'output',
  watchOutput: 'watchOutput',
  unwatchOutput: 'unwatchOutput',
  files: 'files',
  folder: 'folder',
  read: 'read',
  extensions: 'extensions',
  draft: 'draft',
  icon: 'icon',
  image: 'image',
  download: 'download',
  upload: 'upload',
  uploadPieces: 'uploadPieces',
  saveBot: 'saveBot',
  botAvatar: 'botAvatar',
  deleteBot: 'deleteBot',
  clearBotChat: 'clearBotChat',
  botMemory: 'botMemory',
  setBotMemory: 'setBotMemory',
  setBotSelf: 'setBotSelf',
  setMe: 'setMe',
  push: 'push',
  away: 'away',
  saveGroup: 'saveGroup',
  deleteGroup: 'deleteGroup',
  openGroup: 'openGroup',
  earlierGroup: 'earlierGroup',
  closeGroup: 'closeGroup',
  sendGroup: 'sendGroup',
  groupImage: 'groupImage',
  screenStream: 'screenStream',
  screenStatus: 'screenStatus',
  screenClipboardRead: 'screenClipboardRead',
  screenClipboardWrite: 'screenClipboardWrite',
  screenListModes: 'screenListModes',
  screenSetResolution: 'screenSetResolution'
});

export const LINK_BULK_METHODS = new Set([
  LINK_METHODS.read,
  LINK_METHODS.image,
  LINK_METHODS.download,
  LINK_METHODS.upload,
  LINK_METHODS.uploadPieces,
  LINK_METHODS.icon,
  LINK_METHODS.files,
  LINK_METHODS.folder,
  LINK_METHODS.botAvatar,
  LINK_METHODS.extensions,
  LINK_METHODS.groupImage,
  LINK_METHODS.setMe,
  LINK_METHODS.saveBot
]);

export const LINK_EVENTS = Object.freeze({
  state: 'state',
  session: 'session',
  ack: 'ack',
  unpaired: 'unpaired',
  group: 'group',
  output: 'output',
  resync: 'resync',
  earlier: 'earlier'
});

export const LINK_ERRORS = Object.freeze({
  unpaired: 'unpaired',
  badToken: 'badToken',
  notFound: 'notFound',
  notPairing: 'notPairing',
  busy: 'busy',
  rejected: 'rejected',
  unsupported: 'unsupported',
  unknown: 'unknown',
  unreachable: 'unreachable',
  failed: 'failed',
  bad: 'bad'
});

export const LINK_SESSION_REST_KEYS = Object.freeze([
  'live',
  'interaction',
  'choices',
  'changes',
  'tasks',
  'earlier',
  'goal',
  'context',
  'quota',
  'queued'
]);

export const LINK_LIMITS = Object.freeze({
  file: 512 * 1024,
  output: 64 * 1024,
  files: 20000,
  image: 8 * 1024 * 1024,
  avatar: 1024 * 1024,
  download: 8 * 1024 * 1024,
  upload: 8 * 1024 * 1024,
  piece: 1024 * 1024
});

const DEFAULT_CONTROL_TIMEOUT_MS = 10_000;
const DEFAULT_CALL_TIMEOUT_MS = 30_000;
const DEFAULT_PIECE_IDLE_TIMEOUT_MS = 30_000;
const PIECES_SYMBOL = Symbol('mobile-link.pieces');

export class LinkPieces {
  constructor(size, bytes, { raw = false } = {}) {
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new RangeError(`LinkPieces size must be a non-negative safe integer, got ${size}`);
    }
    if (!bytes || (typeof bytes[Symbol.asyncIterator] !== 'function' && typeof bytes[Symbol.iterator] !== 'function')) {
      throw new TypeError('LinkPieces bytes must be an iterable or async iterable');
    }
    this.size = size;
    this.bytes = bytes;
    this.raw = Boolean(raw);
    this.$pieces = true;
  }

  static isPieces(value) {
    return value instanceof LinkPieces;
  }

  static fromBuffer(buffer, { raw = false } = {}) {
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    async function* single() {
      if (buf.length > 0) yield buf;
    }
    return new LinkPieces(buf.length, single(), { raw });
  }

  async collect() {
    const chunks = [];
    let total = 0;
    for await (const chunk of this.bytes) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (buf.length === 0) continue;
      total += buf.length;
      if (total > this.size) {
        throw new Error(`Piece stream exceeded declared size ${this.size}`);
      }
      chunks.push(buf);
    }
    if (total !== this.size) {
      throw new LinkClosedError(`Received ${total} bytes of ${this.size}`);
    }
    return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, total);
  }
}

export class LinkRemoteError extends Error {
  constructor(code, message = '') {
    super(message || code);
    this.name = 'LinkRemoteError';
    this.code = String(code || LINK_ERRORS.failed);
  }
}

export class LinkClosedError extends Error {
  constructor(reason = 'closed') {
    super(reason);
    this.name = 'LinkClosedError';
    this.reason = reason;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
    const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
    if (keysA.length !== keysB.length) return false;
    for (const key of keysA) {
      if (!Object.hasOwn(b, key) || b[key] === undefined) return false;
      if (!deepEqual(a[key], b[key])) return false;
    }
    return true;
  }
  return false;
}

/**
 * Dual 32-bit digest (FNV-1a + djb2-xor) of JSON-serialized UTF-16 code units,
 * compatible with the BaoCode `open.have` session item digest format.
 */
export function linkDigest(value) {
  const serialized = JSON.stringify(value);
  const text = serialized === undefined ? 'null' : serialized;
  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    fnv = Math.imul((fnv ^ unit) >>> 0, 0x01000193) >>> 0;
    djb = (Math.imul(djb, 33) ^ unit) >>> 0;
  }
  return fnv.toString(16).padStart(8, '0') + djb.toString(16).padStart(8, '0');
}

/**
 * Detect whether `after` equals `before` except for a non-empty suffix appended
 * to exactly one nested string field. Returns `{ path, text }` or `null`.
 */
export function jsonAppendPatch(before, after) {
  if (typeof before === 'string' && typeof after === 'string') {
    if (after.length > before.length && after.startsWith(before)) {
      return { path: [], text: after.slice(before.length) };
    }
    return null;
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    if (before.length !== after.length) return null;
    let diffIndex = -1;
    for (let i = 0; i < after.length; i++) {
      if (!deepEqual(before[i], after[i])) {
        if (diffIndex !== -1) return null;
        diffIndex = i;
      }
    }
    if (diffIndex === -1) return null;
    const inner = jsonAppendPatch(before[diffIndex], after[diffIndex]);
    return inner ? { path: [diffIndex, ...inner.path], text: inner.text } : null;
  }

  if (isPlainObject(before) && isPlainObject(after)) {
    const keysBefore = Object.keys(before).filter((k) => before[k] !== undefined);
    const keysAfter = Object.keys(after).filter((k) => after[k] !== undefined);
    if (keysBefore.length !== keysAfter.length) return null;
    let diffKey = null;
    for (const key of keysAfter) {
      if (!Object.hasOwn(before, key) || before[key] === undefined) return null;
      if (!deepEqual(before[key], after[key])) {
        if (diffKey !== null) return null;
        diffKey = key;
      }
    }
    if (diffKey === null) return null;
    const inner = jsonAppendPatch(before[diffKey], after[diffKey]);
    return inner ? { path: [diffKey, ...inner.path], text: inner.text } : null;
  }

  return null;
}

/**
 * Apply an append patch produced by `jsonAppendPatch`, returning a new value
 * with structural sharing or `null` if the path does not resolve to a string.
 */
export function applyAppendPatch(target, path, text) {
  if (!Array.isArray(path) || typeof text !== 'string') return null;
  if (path.length === 0) {
    return typeof target === 'string' ? target + text : null;
  }

  const [step, ...rest] = path;
  if (Array.isArray(target) && Number.isInteger(step) && step >= 0 && step < target.length) {
    const updated = applyAppendPatch(target[step], rest, text);
    if (updated === null) return null;
    const copy = target.slice();
    copy[step] = updated;
    return copy;
  }

  if (isPlainObject(target) && typeof step === 'string' && Object.hasOwn(target, step)) {
    const updated = applyAppendPatch(target[step], rest, text);
    if (updated === null) return null;
    return { ...target, [step]: updated };
  }

  return null;
}

/**
 * Slims consecutive session updates on the desktop side by emitting:
 * - `partial: true` with only the changed metadata keys (`null` when cleared)
 * - `append: { index, path, text }` when the first updated item only grew by a
 *   single string suffix relative to `before`.
 */
export class LinkSessionSlimmer {
  #lastRest = null;

  reset() {
    this.#lastRest = null;
  }

  encode(update, { full = false, before = undefined } = {}) {
    if (!update || typeof update !== 'object') {
      throw new TypeError('LinkSessionSlimmer.encode requires a session update object');
    }

    const nextRest = Object.create(null);
    for (const key of LINK_SESSION_REST_KEYS) {
      const normalized = update[key] === undefined ? null : update[key];
      nextRest[key] = JSON.stringify(normalized);
    }

    const prevRest = this.#lastRest;
    this.#lastRest = nextRest;

    if (full || prevRest === null) {
      const out = {
        session: update.session,
        start: update.start,
        count: update.count,
        items: Array.isArray(update.items) ? update.items : []
      };
      if (update.seq !== undefined) out.seq = update.seq;
      for (const key of LINK_SESSION_REST_KEYS) {
        if (update[key] !== undefined && update[key] !== null) {
          out[key] = update[key];
        }
      }
      return out;
    }

    const items = Array.isArray(update.items) ? update.items : [];
    const slim = {
      session: update.session,
      start: update.start,
      count: update.count,
      items,
      partial: true
    };
    if (update.seq !== undefined) slim.seq = update.seq;

    for (const key of LINK_SESSION_REST_KEYS) {
      if (nextRest[key] !== prevRest[key]) {
        slim[key] = update[key] === undefined ? null : update[key];
      }
    }

    if (before !== undefined && before !== null && items.length > 0) {
      const patch = jsonAppendPatch(before, items[0]);
      if (patch) {
        slim.start = update.start + 1;
        slim.items = items.slice(1);
        slim.append = {
          index: update.start,
          path: patch.path,
          text: patch.text
        };
      }
    }

    return slim;
  }
}

/**
 * Client-side mirror that reconstructs full updates from slimmed `partial` and
 * `append` wire payloads (useful for protocol round-trip verification).
 */
export class LinkSessionMirror {
  #sessions = new Map();

  apply(update) {
    if (!update || typeof update.session !== 'string') return null;
    const { session } = update;
    const partial = update.partial === true;
    let state = this.#sessions.get(session);
    if (!state) {
      if (partial || update.append != null || update.start !== 0) return null;
      state = { items: [], rest: Object.create(null) };
      this.#sessions.set(session, state);
    }

    const { start, count, items } = update;
    if (!Number.isInteger(start) || !Number.isInteger(count) || !Array.isArray(items)) return null;
    if (start < 0 || start > state.items.length) return null;

    const nextItems = [...state.items.slice(0, start), ...items];
    let from = start;

    if (update.append != null) {
      const { index, path, text } = update.append;
      if (!Number.isInteger(index) || index < 0 || index >= nextItems.length) return null;
      const patched = applyAppendPatch(nextItems[index], path, text);
      if (patched === null) return null;
      nextItems[index] = patched;
      if (index < from) from = index;
    }

    if (nextItems.length !== count) return null;
    state.items = nextItems;

    if (partial) {
      for (const key of LINK_SESSION_REST_KEYS) {
        if (Object.hasOwn(update, key)) {
          state.rest[key] = update[key];
        }
      }
    } else {
      const freshRest = Object.create(null);
      for (const key of LINK_SESSION_REST_KEYS) {
        freshRest[key] = update[key] === undefined ? null : update[key];
      }
      state.rest = freshRest;
    }

    const whole = {
      session,
      start: from,
      count,
      items: nextItems.slice(from)
    };
    for (const key of LINK_SESSION_REST_KEYS) {
      if (state.rest[key] !== undefined && state.rest[key] !== null) {
        whole[key] = state.rest[key];
      }
    }
    return whole;
  }

  digests(session) {
    const state = this.#sessions.get(session);
    if (!state || state.items.length === 0) return null;
    return state.items.map((item) => linkDigest(item));
  }

  delete(session) {
    this.#sessions.delete(session);
  }
}

function encodeJsonMessage(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8');
}

function decodeJsonMessage(bytes) {
  try {
    return JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch {
    return null;
  }
}

function withTimeout(promise, ms, message) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Bidirectional JSON-RPC and event peer multiplexed over a `TransportConnection`.
 *
 * - First stream opened by the dialer is the ordered control stream:
 *   requests `{"id", "m", "p"}`, responses `{"id", "r"}` / `{"id", "e": {"c", "m"}}`,
 *   events `{"ev", "p"}`.
 * - Every subsequent stream is an independent bulk request stream: reads one
 *   request frame (plus optional piece frames), writes one reply frame (plus
 *   optional reply piece frames), then finishes its send side.
 */
export class LinkPeer {
  #connection;
  #control;
  #onRequest = null;
  #onChannel = null;
  #eventListeners = new Set();
  #closeListeners = new Set();
  #pending = new Map();
  #nextId = 1;
  #closed = false;
  #resolveDone;
  #unsubscribeStreams = null;

  constructor(connection, controlStream, { onRequest = null, onChannel = null, onEvent = null, onClose = null } = {}) {
    this.#connection = connection;
    this.#control = controlStream;
    this.#onRequest = onRequest;
    this.#onChannel = onChannel;
    if (typeof onEvent === 'function') this.#eventListeners.add(onEvent);
    if (typeof onClose === 'function') this.#closeListeners.add(onClose);

    this.done = new Promise((resolve) => {
      this.#resolveDone = resolve;
    });
    this.closed = this.done;

    if (connection.closed && typeof connection.closed.then === 'function') {
      connection.closed.then(() => this.#end(), () => this.#end());
    }

    this.#startControlLoop();
    if (typeof connection.onStream === 'function') {
      this.#unsubscribeStreams = connection.onStream((stream) => {
        this.#serveBulkStream(stream).catch(() => {});
      });
    }
  }

  static async accept(connection, {
    onRequest = null,
    onChannel = null,
    onEvent = null,
    onClose = null,
    controlTimeoutMs = DEFAULT_CONTROL_TIMEOUT_MS
  } = {}) {
    let control;
    try {
      control = await connection.acceptStream(controlTimeoutMs);
    } catch (err) {
      connection.close?.(0, 'no control stream');
      throw err;
    }
    if (!control) {
      connection.close?.(0, 'no control stream');
      throw new LinkClosedError('no control stream');
    }
    return new LinkPeer(connection, control, { onRequest, onChannel, onEvent, onClose });
  }

  static async connect(connection, {
    onRequest = null,
    onChannel = null,
    onEvent = null,
    onClose = null
  } = {}) {
    const control = await connection.openStream();
    return new LinkPeer(connection, control, { onRequest, onChannel, onEvent, onClose });
  }

  static piecesOf(params) {
    if (!isPlainObject(params)) return null;
    const symVal = params[PIECES_SYMBOL];
    if (symVal instanceof LinkPieces) return symVal;
    const keyVal = params.$pieces;
    return keyVal instanceof LinkPieces ? keyVal : null;
  }

  get connection() {
    return this.#connection;
  }

  get remote() {
    return this.#connection.remote;
  }

  get remoteKey() {
    return this.#connection.remoteKey;
  }

  get isClosed() {
    return this.#closed;
  }

  set onRequest(handler) {
    this.#onRequest = typeof handler === 'function' ? handler : null;
  }

  setRequestHandler(handler) {
    this.#onRequest = typeof handler === 'function' ? handler : null;
  }

  setChannelHandler(handler) {
    this.#onChannel = typeof handler === 'function' ? handler : null;
  }

  onEvent(listener) {
    if (typeof listener !== 'function') return () => {};
    this.#eventListeners.add(listener);
    return () => this.#eventListeners.delete(listener);
  }

  onClose(listener) {
    if (typeof listener !== 'function') return () => {};
    if (this.#closed) {
      queueMicrotask(() => listener());
      return () => {};
    }
    this.#closeListeners.add(listener);
    return () => this.#closeListeners.delete(listener);
  }

  async emit(ev, p = null) {
    if (this.#closed) return;
    try {
      await this.#control.send(encodeJsonMessage({ ev, p: p === undefined ? null : p }));
    } catch {
      // Stream failure is handled by the control read loop / connection close.
    }
  }

  async call(method, params = {}, { timeoutMs = DEFAULT_CALL_TIMEOUT_MS } = {}) {
    if (this.#closed) throw new LinkClosedError('closed');
    const safeParams = isPlainObject(params) ? params : {};
    if (LINK_BULK_METHODS.has(method)) {
      return this.#callBulk(method, safeParams, timeoutMs);
    }

    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      timer.unref?.();

      this.#pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });

      this.#control.send(encodeJsonMessage({ id, m: method, p: safeParams })).catch((err) => {
        const pending = this.#pending.get(id);
        if (!pending) return;
        this.#pending.delete(id);
        pending.reject(err instanceof Error ? err : new LinkClosedError(String(err)));
      });
    });
  }

  async fetch(method, params = {}, {
    timeoutMs = DEFAULT_CALL_TIMEOUT_MS,
    idleTimeoutMs = DEFAULT_PIECE_IDLE_TIMEOUT_MS
  } = {}) {
    if (this.#closed) throw new LinkClosedError('closed');
    const safeParams = isPlainObject(params) ? params : {};
    const stream = await this.#connection.openStream();
    try {
      const replyBytes = await withTimeout(
        (async () => {
          await stream.send(encodeJsonMessage({ id: 0, m: method, p: safeParams }));
          await stream.finish();
          return stream.readMessage();
        })(),
        timeoutMs,
        `${method} timed out after ${timeoutMs}ms`
      );
      if (replyBytes === null) {
        throw new LinkClosedError('no answer');
      }
      const reply = decodeJsonMessage(replyBytes);
      if (!isPlainObject(reply)) {
        throw new LinkRemoteError(LINK_ERRORS.failed, 'Bad answer');
      }
      if (isPlainObject(reply.e) && typeof reply.e.c === 'string') {
        throw new LinkRemoteError(reply.e.c, String(reply.e.m ?? ''));
      }
      const result = reply.r;
      if (isPlainObject(result) && result.pieces === true && Number.isSafeInteger(result.size) && result.size >= 0) {
        return new LinkPieces(
          result.size,
          this.#readPieces(stream, result.size, { idleTimeoutMs, resetOnAbort: true })
        );
      }
      return result;
    } catch (err) {
      if (!(err instanceof LinkRemoteError)) {
        stream.reset?.();
      }
      throw err;
    }
  }

  async callWithPieces(method, params, size, bytes, {
    timeoutMs = DEFAULT_CALL_TIMEOUT_MS,
    idleTimeoutMs = DEFAULT_PIECE_IDLE_TIMEOUT_MS,
    raw = false
  } = {}) {
    if (this.#closed) throw new LinkClosedError('closed');
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new RangeError(`callWithPieces size must be a non-negative safe integer, got ${size}`);
    }
    const safeParams = isPlainObject(params) ? params : {};
    const stream = await this.#connection.openStream();

    let answered = false;
    const answerPromise = stream.readMessage();
    const settled = answerPromise.then(
      () => { answered = true; },
      () => { answered = true; }
    );

    const iterator = typeof bytes?.[Symbol.asyncIterator] === 'function'
      ? bytes[Symbol.asyncIterator]()
      : bytes?.[Symbol.iterator]?.();
    if (!iterator) {
      stream.reset?.();
      throw new TypeError('callWithPieces bytes must be an iterable or async iterable');
    }

    let iterDone = false;
    try {
      await withTimeout(
        stream.send(encodeJsonMessage({
          id: 0,
          m: method,
          p: { ...safeParams, size },
          pieces: true
        })),
        idleTimeoutMs,
        `${method} request header timed out after ${idleTimeoutMs}ms`
      );

      let sent = 0;
      while (!answered) {
        const step = await iterator.next();
        if (step.done) {
          iterDone = true;
          break;
        }
        const buf = Buffer.isBuffer(step.value) ? step.value : Buffer.from(step.value);
        for (let offset = 0; offset < buf.length; offset += LINK_LIMITS.piece) {
          if (answered) break;
          const slice = buf.subarray(offset, Math.min(offset + LINK_LIMITS.piece, buf.length));
          if (slice.length === 0) continue;
          const sendTask = (raw && typeof stream.sendRaw === 'function')
            ? stream.sendRaw(slice)
            : stream.send(slice, { raw });
          sendTask.catch(() => {});
          await withTimeout(
            Promise.race([sendTask, settled]),
            idleTimeoutMs,
            `${method} piece send timed out after ${idleTimeoutMs}ms`
          );
          if (answered) break;
          await sendTask;
          sent += slice.length;
          if (sent > size) {
            throw new Error(`Piece stream exceeded declared size ${size}`);
          }
        }
      }

      if (!answered && sent !== size) {
        throw new Error(`Piece stream length mismatch: sent ${sent} of ${size}`);
      }

      const early = answered;
      if (!early) {
        await withTimeout(
          stream.finish(),
          idleTimeoutMs,
          `${method} finish timed out after ${idleTimeoutMs}ms`
        );
      }

      const replyBytes = await withTimeout(
        answerPromise,
        timeoutMs,
        `${method} timed out after ${timeoutMs}ms`
      );
      if (early) {
        stream.reset?.();
      }
      if (replyBytes === null) {
        throw new LinkClosedError('no answer');
      }
      const reply = decodeJsonMessage(replyBytes);
      if (!isPlainObject(reply)) {
        throw new LinkRemoteError(LINK_ERRORS.failed, 'Bad answer');
      }
      if (isPlainObject(reply.e) && typeof reply.e.c === 'string') {
        throw new LinkRemoteError(reply.e.c, String(reply.e.m ?? ''));
      }
      return reply.r;
    } catch (err) {
      if (!(err instanceof LinkRemoteError)) {
        stream.reset?.();
      }
      throw err;
    } finally {
      if (!iterDone && typeof iterator.return === 'function') {
        try {
          await iterator.return();
        } catch {
          // Best-effort iterator cleanup.
        }
      }
    }
  }

  async #callBulk(method, params, timeoutMs) {
    const stream = await this.#connection.openStream();
    try {
      const replyBytes = await withTimeout(
        (async () => {
          await stream.send(encodeJsonMessage({ id: 0, m: method, p: params }));
          await stream.finish();
          return stream.readMessage();
        })(),
        timeoutMs,
        `${method} timed out after ${timeoutMs}ms`
      );
      if (replyBytes === null) {
        throw new LinkClosedError('no answer');
      }
      const reply = decodeJsonMessage(replyBytes);
      if (!isPlainObject(reply)) {
        throw new LinkRemoteError(LINK_ERRORS.failed, 'Bad answer');
      }
      if (isPlainObject(reply.e) && typeof reply.e.c === 'string') {
        throw new LinkRemoteError(reply.e.c, String(reply.e.m ?? ''));
      }
      return reply.r;
    } catch (err) {
      if (!(err instanceof LinkRemoteError)) {
        stream.reset?.();
      }
      throw err;
    }
  }

  async #startControlLoop() {
    try {
      while (!this.#closed) {
        const bytes = await this.#control.readMessage();
        if (bytes === null) break;
        this.#handleControlMessage(bytes);
      }
    } catch {
      // Closed or broken control stream ends the peer.
    } finally {
      this.#end();
    }
  }

  #handleControlMessage(bytes) {
    const msg = decodeJsonMessage(bytes);
    if (!isPlainObject(msg)) return;

    if (typeof msg.ev === 'string') {
      const event = { ev: msg.ev, name: msg.ev, p: msg.p, data: msg.p };
      for (const listener of [...this.#eventListeners]) {
        try {
          listener(event);
        } catch {
          // Isolate event listener errors.
        }
      }
      return;
    }

    if (Number.isInteger(msg.id) && typeof msg.m === 'string') {
      const params = isPlainObject(msg.p) ? msg.p : {};
      this.#dispatchRequest(msg.m, params, { bulk: false, id: msg.id }).then((answer) => {
        if (this.#closed) return;
        const payload = (answer.r instanceof LinkPieces || answer.r?.$pieces === true)
          ? { id: msg.id, e: { c: LINK_ERRORS.failed, m: 'Pieces on the control stream' } }
          : { id: msg.id, ...answer };
        return this.#control.send(encodeJsonMessage(payload)).catch(() => {});
      });
      return;
    }

    if (Number.isInteger(msg.id)) {
      const pending = this.#pending.get(msg.id);
      if (!pending) return;
      this.#pending.delete(msg.id);
      if (isPlainObject(msg.e) && typeof msg.e.c === 'string') {
        pending.reject(new LinkRemoteError(msg.e.c, String(msg.e.m ?? '')));
      } else {
        pending.resolve(msg.r);
      }
    }
  }

  async #serveBulkStream(stream) {
    let handedOff = false;
    try {
      const firstFrame = await withTimeout(
        stream.readMessage(),
        DEFAULT_CALL_TIMEOUT_MS,
        'bulk request timed out'
      );
      if (firstFrame === null) {
        stream.reset?.();
        return;
      }

      const req = decodeJsonMessage(firstFrame);
      if (!isPlainObject(req) || typeof req.m !== 'string') {
        if (!this.#closed) {
          await stream.send(encodeJsonMessage({ id: 0, e: { c: LINK_ERRORS.failed, m: 'Bad request' } }));
          await stream.finish();
        }
        return;
      }

      const params = isPlainObject(req.p) ? { ...req.p } : {};
      // Strip any untrusted client-supplied $pieces key before attaching real pieces.
      delete params.$pieces;

      if (req.channel === true) {
        if (!this.#onChannel) {
          if (!this.#closed) {
            await stream.send(encodeJsonMessage({
              id: 0,
              e: { c: LINK_ERRORS.unknown, m: `No such channel: ${req.m}` }
            }));
            await stream.finish();
          }
          return;
        }
        handedOff = true;
        await this.#onChannel(req.m, params, stream);
        return;
      }

      if (req.pieces === true) {
        const size = params.size;
        if (!Number.isSafeInteger(size) || size < 0) {
          if (!this.#closed) {
            await stream.send(encodeJsonMessage({
              id: 0,
              e: { c: LINK_ERRORS.bad, m: 'Invalid piece stream size' }
            }));
            await stream.finish();
          }
          return;
        }
        const incomingPieces = new LinkPieces(
          size,
          this.#readPieces(stream, size, {
            idleTimeoutMs: DEFAULT_PIECE_IDLE_TIMEOUT_MS,
            resetOnAbort: false
          })
        );
        params[PIECES_SYMBOL] = incomingPieces;
        params.$pieces = incomingPieces;
      }

      const answer = await this.#dispatchRequest(req.m, params, { bulk: true, stream });
      if (this.#closed) return;

      const replyPieces = answer.r instanceof LinkPieces
        ? answer.r
        : (answer.r?.$pieces === true && Number.isSafeInteger(answer.r.size) && answer.r.size >= 0
          ? new LinkPieces(answer.r.size, answer.r.bytes, { raw: Boolean(answer.r.raw) })
          : null);

      if (replyPieces) {
        await stream.send(encodeJsonMessage({
          id: 0,
          r: { size: replyPieces.size, pieces: true }
        }));
        await this.#writePieces(stream, replyPieces, DEFAULT_PIECE_IDLE_TIMEOUT_MS);
      } else {
        await stream.send(encodeJsonMessage({ id: 0, ...answer }));
      }
      await stream.finish();
    } catch {
      if (!handedOff) stream.reset?.();
    }
  }

  async #writePieces(stream, pieces, idleTimeoutMs) {
    const iterator = typeof pieces.bytes[Symbol.asyncIterator] === 'function'
      ? pieces.bytes[Symbol.asyncIterator]()
      : pieces.bytes[Symbol.iterator]();
    let iterDone = false;
    let sent = 0;
    try {
      while (true) {
        const step = await iterator.next();
        if (step.done) {
          iterDone = true;
          break;
        }
        const buf = Buffer.isBuffer(step.value) ? step.value : Buffer.from(step.value);
        for (let offset = 0; offset < buf.length; offset += LINK_LIMITS.piece) {
          const slice = buf.subarray(offset, Math.min(offset + LINK_LIMITS.piece, buf.length));
          if (slice.length === 0) continue;
          if (sent + slice.length > pieces.size) {
            throw new Error(`Piece stream length overflow: ${sent + slice.length} > ${pieces.size}`);
          }
          const sendTask = (pieces.raw && typeof stream.sendRaw === 'function')
            ? stream.sendRaw(slice)
            : stream.send(slice, { raw: pieces.raw });
          await withTimeout(sendTask, idleTimeoutMs, 'piece write idle timeout');
          sent += slice.length;
        }
      }
      if (sent !== pieces.size) {
        throw new Error(`Piece stream length mismatch: sent ${sent} of ${pieces.size}`);
      }
    } finally {
      if (!iterDone && typeof iterator.return === 'function') {
        try {
          await iterator.return();
        } catch {
          // Ensure underlying file streams are closed on abort.
        }
      }
    }
  }

  async *#readPieces(stream, expectedSize, {
    idleTimeoutMs = DEFAULT_PIECE_IDLE_TIMEOUT_MS,
    resetOnAbort = false
  } = {}) {
    let received = 0;
    let completed = false;
    try {
      while (true) {
        const chunk = await withTimeout(
          stream.readMessage(),
          idleTimeoutMs,
          'piece stream idle timeout'
        );
        if (chunk === null) break;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        if (buf.length === 0) continue;
        received += buf.length;
        if (received > expectedSize) {
          throw new Error(`Piece stream exceeded declared size ${expectedSize}`);
        }
        yield buf;
      }
      completed = true;
      if (received !== expectedSize) {
        throw new LinkClosedError(`Received ${received} bytes of ${expectedSize}`);
      }
    } finally {
      if (!completed && resetOnAbort) {
        stream.reset?.();
      }
    }
  }

  async #dispatchRequest(method, params, context) {
    const handler = this.#onRequest;
    if (!handler) {
      return { e: { c: LINK_ERRORS.unknown, m: `No such request: ${method}` } };
    }
    try {
      const result = await handler(method, params, context);
      return { r: result === undefined ? null : result };
    } catch (err) {
      if (err instanceof LinkRemoteError) {
        return { e: { c: err.code, m: err.message } };
      }
      const message = err instanceof Error ? err.message : String(err);
      return { e: { c: LINK_ERRORS.failed, m: message } };
    }
  }

  #end() {
    if (this.#closed) return;
    this.#closed = true;
    this.#unsubscribeStreams?.();
    this.#unsubscribeStreams = null;

    const closeErr = new LinkClosedError('closed');
    for (const pending of this.#pending.values()) {
      pending.reject(closeErr);
    }
    this.#pending.clear();

    this.#connection.close?.(0, 'closed');
    for (const listener of [...this.#closeListeners]) {
      try {
        listener();
      } catch {
        // Isolate close listener errors.
      }
    }
    this.#closeListeners.clear();
    this.#eventListeners.clear();
    this.#resolveDone();
  }

  async close(code = 0, reason = 'closed') {
    if (this.#closed) return;
    this.#connection.close?.(code, reason);
    this.#end();
  }
}
