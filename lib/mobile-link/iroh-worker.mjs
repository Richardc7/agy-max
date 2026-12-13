import { createLinkTransport } from './transport.mjs';

let transport = null;
let shuttingDown = false;
let nextConnId = 1;
let nextStreamId = 1;

const STREAM_CREDIT_WINDOW = 4;

const connections = new Map();
const streams = new Map();

function safeSend(msg) {
  if (shuttingDown || typeof process.send !== 'function' || !process.connected) return;
  try {
    process.send(msg);
  } catch {
    // Parent IPC channel already closed.
  }
}

function serializeError(err) {
  if (err && typeof err === 'object') {
    return {
      message: err.message ? String(err.message) : String(err),
      code: typeof err.code === 'string' ? err.code : ''
    };
  }
  return { message: String(err ?? 'Unknown worker error'), code: '' };
}

function releaseStreamIfDone(streamId) {
  const entry = streams.get(streamId);
  if (entry && entry.recvDone && entry.sendDone) {
    streams.delete(streamId);
  }
}

function wakeCreditWaiter(entry) {
  if (entry && entry.creditWake) {
    const wake = entry.creditWake;
    entry.creditWake = null;
    wake();
  }
}

function attachStream(connId, stream) {
  const streamId = String(nextStreamId++);
  const entry = {
    connId,
    stream,
    recvDone: false,
    sendDone: false,
    credits: STREAM_CREDIT_WINDOW,
    creditWake: null
  };
  streams.set(streamId, entry);

  (async () => {
    try {
      while (!shuttingDown && streams.has(streamId)) {
        if (entry.credits <= 0) {
          await new Promise((resolve) => {
            entry.creditWake = resolve;
          });
          if (shuttingDown || !streams.has(streamId)) return;
          if (entry.credits <= 0) continue;
        }
        const msg = await stream.readMessage();
        if (msg === null) {
          entry.recvDone = true;
          releaseStreamIfDone(streamId);
          safeSend({ t: 'stream.end', streamId });
          return;
        }
        entry.credits -= 1;
        safeSend({
          t: 'stream.msg',
          streamId,
          dataB64: Buffer.from(msg).toString('base64')
        });
      }
    } catch (err) {
      entry.recvDone = true;
      releaseStreamIfDone(streamId);
      safeSend({
        t: 'stream.end',
        streamId,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  })();

  return streamId;
}

function cleanupConnectionEntry(connId) {
  const entry = connections.get(connId);
  if (entry) {
    clearTimeout(entry.initialPathTimer);
    clearInterval(entry.pathPollTimer);
    connections.delete(connId);
  }
  for (const [sid, sEntry] of streams.entries()) {
    if (sEntry.connId === connId) {
      streams.delete(sid);
      wakeCreditWaiter(sEntry);
    }
  }
  return entry;
}

function registerConnection(conn, { emitInbound = false } = {}) {
  const connId = String(nextConnId++);
  const connEntry = {
    conn,
    initialPathTimer: null,
    pathPollTimer: null
  };
  connections.set(connId, connEntry);

  const meta = {
    connId,
    remote: conn.remote,
    remoteKeyB64: Buffer.from(conn.remoteKey).toString('base64'),
    path: conn.getPath()
  };

  if (emitInbound) {
    safeSend({ t: 'conn.in', ...meta });
  }

  const emitPathIfChanged = (() => {
    let lastSig = JSON.stringify(meta.path);
    return (nextPath) => {
      if (!nextPath) return;
      const sig = JSON.stringify(nextPath);
      if (sig === lastSig) return;
      lastSig = sig;
      safeSend({ t: 'conn.path', connId, path: nextPath });
    };
  })();

  conn.onPathChange((path) => {
    emitPathIfChanged(path);
  });

  // Poll path/RTT periodically (and once shortly after handshake) because some
  // iroh path snapshots settle right after accept and RTT updates smoothly.
  connEntry.initialPathTimer = setTimeout(() => {
    if (connections.has(connId)) emitPathIfChanged(conn.getPath());
  }, 50);
  connEntry.initialPathTimer.unref?.();
  connEntry.pathPollTimer = setInterval(() => {
    if (!connections.has(connId)) {
      clearInterval(connEntry.pathPollTimer);
      return;
    }
    emitPathIfChanged(conn.getPath());
  }, 2000);
  connEntry.pathPollTimer.unref?.();

  conn.onStream((stream) => {
    const streamId = attachStream(connId, stream);
    safeSend({ t: 'stream.in', connId, streamId });
  });

  conn.onClose((reason) => {
    cleanupConnectionEntry(connId);
    safeSend({ t: 'conn.close', connId, reason: String(reason || 'closed') });
  });

  return meta;
}

async function handleRequest(op, args = {}) {
  switch (op) {
    case 'start': {
      if (transport) {
        await transport.stop();
        transport = null;
      }
      const secretKey = new Uint8Array(Buffer.from(String(args.secretKeyB64 || ''), 'base64'));
      transport = createLinkTransport({
        secretKey,
        relayMode: args.relayMode,
        relays: args.relays,
        directPort: args.directPort,
        publicAddress: args.publicAddress,
        externalAddrs: args.externalAddrs,
        discoverable: args.discoverable,
        deviceName: args.deviceName,
        pairing: args.pairing,
        pluginRoot: args.pluginRoot,
        dataDir: args.dataDir,
        runtimeDir: args.runtimeDir,
        registryUrls: args.registryUrls,
        autoInstall: Boolean(args.autoInstall),
        forceInProcess: true,
        onError: (err) => {
          const info = serializeError(err);
          safeSend({ t: 'error', message: info.message, code: info.code });
        }
      });

      transport.onChange((info) => {
        safeSend({ t: 'change', info });
      });

      transport.onConnection((conn) => {
        registerConnection(conn, { emitInbound: true });
      });

      return transport.start();
    }

    case 'stop': {
      for (const entry of streams.values()) {
        wakeCreditWaiter(entry);
        try {
          entry.stream.reset?.();
        } catch {
          // Ignore reset failure during shutdown.
        }
      }
      streams.clear();
      for (const connId of [...connections.keys()]) {
        cleanupConnectionEntry(connId);
      }
      connections.clear();
      if (transport) {
        const active = transport;
        transport = null;
        await active.stop();
      }
      return { ok: true };
    }

    case 'getInfo':
      return transport ? transport.getInfo() : null;

    case 'setAdvertState':
      transport?.setAdvertState(args || {});
      return { ok: true };

    case 'addExternalAddr':
      if (!transport) return { ok: false };
      await transport.addExternalAddr(args.addr);
      return { ok: true };

    case 'removeExternalAddr':
      if (!transport) return false;
      return transport.removeExternalAddr(args.addr);

    case 'connect': {
      if (!transport) throw new Error('transport not started');
      const conn = await transport.connect(args.remoteId, {
        relays: args.relays,
        addrs: args.addrs
      });
      return registerConnection(conn, { emitInbound: false });
    }

    case 'conn.openStream': {
      const connId = String(args.connId || '');
      const connEntry = connections.get(connId);
      if (!connEntry) throw new Error('connection closed');
      const stream = await connEntry.conn.openStream();
      const streamId = attachStream(connId, stream);
      return { streamId };
    }

    case 'conn.close': {
      const connId = String(args.connId || '');
      const connEntry = cleanupConnectionEntry(connId);
      if (connEntry) {
        connEntry.conn.close(args.code ?? 0, args.reason ?? 'closed');
      }
      return { ok: true };
    }

    case 'stream.send': {
      const entry = streams.get(String(args.streamId || ''));
      if (!entry) throw new Error('stream closed');
      const payload = Buffer.from(String(args.dataB64 || ''), 'base64');
      await entry.stream.send(payload, { raw: Boolean(args.raw) });
      return { ok: true };
    }

    case 'stream.finish': {
      const id = String(args.streamId || '');
      const entry = streams.get(id);
      if (entry) {
        await entry.stream.finish();
        entry.sendDone = true;
        releaseStreamIfDone(id);
      }
      return { ok: true };
    }

    case 'stream.reset': {
      const id = String(args.streamId || '');
      const entry = streams.get(id);
      if (entry) {
        streams.delete(id);
        wakeCreditWaiter(entry);
        entry.stream.reset(args.code ?? 0);
      }
      return { ok: true };
    }

    default:
      throw new Error(`Unknown worker op: ${op}`);
  }
}

async function shutdownAndExit(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  const forceTimer = setTimeout(() => {
    process.exit(exitCode);
  }, 2000);
  forceTimer.unref?.();

  try {
    for (const entry of streams.values()) {
      wakeCreditWaiter(entry);
      try {
        entry.stream.reset?.();
      } catch {
        // Best-effort cleanup.
      }
    }
    streams.clear();
    for (const connId of [...connections.keys()]) {
      cleanupConnectionEntry(connId);
    }
    connections.clear();
    if (transport) {
      const active = transport;
      transport = null;
      await active.stop();
    }
  } catch {
    // Ignore teardown errors on exit.
  } finally {
    process.exit(exitCode);
  }
}

process.on('message', (msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'stream.ack') {
    const entry = streams.get(String(msg.streamId || ''));
    if (entry) {
      const delta = Number.isInteger(msg.count) && msg.count > 0 ? msg.count : 1;
      entry.credits += delta;
      wakeCreditWaiter(entry);
    }
    return;
  }
  if (msg.t !== 'req' || msg.id === undefined) return;
  handleRequest(msg.op, msg.args).then(
    (result) => {
      safeSend({ t: 'res', id: msg.id, ok: true, result });
    },
    (err) => {
      safeSend({ t: 'res', id: msg.id, ok: false, error: serializeError(err) });
    }
  );
});

process.on('disconnect', () => {
  shutdownAndExit(0);
});

process.on('SIGTERM', () => {
  shutdownAndExit(0);
});

process.on('SIGINT', () => {
  shutdownAndExit(0);
});

safeSend({ t: 'ready', pid: process.pid, nodeVersion: process.versions.node });
