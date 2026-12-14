import { randomUUID } from 'node:crypto';
import { hostname, release, type as osType } from 'node:os';
import { join } from 'node:path';
import {
  LINK_ERRORS,
  LINK_EVENTS,
  LinkPeer,
  LinkRemoteError
} from './link-peer.mjs';
import { createPairingManager, pushNotificationIdOf } from './pairing.mjs';
import { createSessionBridge } from './session-bridge.mjs';
import {
  MOBILE_LINK_DEFAULTS,
  MOBILE_LINK_KEYS,
  normalizeMobileLinkConfig
} from './settings.mjs';
import { createLinkTransport } from './transport.mjs';

const MODULE_ID = 'mobile-link';
const DEFAULT_PUSH_ENDPOINT = 'https://push.baocode.dev/v1/push';
const DEFAULT_PUSH_WATCH_MS = 3000;
const PUSH_TIMEOUT_MS = 5000;
const DEFAULT_START_RPC_WAIT_MS = 2500;
const KNOWN_ERROR_CODES = new Set([
  'SYSTEM_NODE_UNAVAILABLE',
  'IROH_PLATFORM_UNSUPPORTED',
  'IROH_INSTALL_FAILED',
  'IROH_NATIVE_UNAVAILABLE',
  'PORT_CONFLICT'
]);
const PORT_CONFLICT_RE = /EADDRINUSE|address already in use|already bound|only one usage of each socket address|port\s+\d+\s+.*in use/i;
const RUNNING_TRANSPORT_STATUSES = new Set(['online', 'connecting', 'degraded']);
const PENDING_TRANSPORT_STATUSES = new Set(['starting', 'installing']);

function httpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function inferErrorCode(errOrMsg, explicitCode = '') {
  const direct = String(explicitCode || (errOrMsg && typeof errOrMsg === 'object' ? errOrMsg.code : '') || '').trim();
  if (KNOWN_ERROR_CODES.has(direct)) return direct;
  const msg = typeof errOrMsg === 'string'
    ? errOrMsg
    : String(errOrMsg?.message || '');
  if (msg && PORT_CONFLICT_RE.test(msg)) return 'PORT_CONFLICT';
  return '';
}

function defaultDeviceName() {
  const raw = String(hostname() || '').replace(/\.local$/i, '').trim();
  return raw.slice(0, 64) || 'Antigravity';
}

function detectDeviceKind(platform = process.platform) {
  if (platform === 'darwin') return 'mac';
  if (platform === 'win32') return 'windows';
  return 'linux';
}

function detectSystemLabel(platform = process.platform) {
  const rel = String(release() || '').trim();
  if (platform === 'darwin') return rel ? `macOS (Darwin ${rel})` : 'macOS';
  if (platform === 'win32') return rel ? `Windows ${rel}` : 'Windows';
  const name = String(osType() || 'Linux').trim();
  return rel ? `${name} ${rel}` : name;
}

function extractSettingsPatch(raw, { allowShortNonEnabled = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const source = raw.patch && typeof raw.patch === 'object' && !Array.isArray(raw.patch) ? raw.patch : raw;
  const out = {};
  // Never accept short key 'enabled' to avoid colliding with core global Antigravity Max toggle.
  const allowed = allowShortNonEnabled
    ? new Set([...MOBILE_LINK_KEYS, 'relayMode', 'directPort', 'relays', 'publicAddress', 'discoverable', 'deviceName'])
    : new Set(MOBILE_LINK_KEYS);
  for (const [k, v] of Object.entries(source)) {
    if (allowed.has(k)) out[k] = v;
  }
  return out;
}

function transportConfigSignature(cfg) {
  return JSON.stringify({
    relayMode: cfg.mobileLinkRelayMode,
    directPort: cfg.mobileLinkDirectPort,
    relays: cfg.mobileLinkRelayMode === 'direct' ? [] : cfg.mobileLinkRelays,
    publicAddress: cfg.mobileLinkPublicAddress
  });
}

function normalizePathKind(kind) {
  if (kind === 'lan' || kind === 'direct' || kind === 'relay') return kind;
  return null;
}

export async function createMobileLinkController({ bus = null, ctx = {}, deps = null } = {}) {
  const createTransportFn = deps?.createLinkTransport || createLinkTransport;
  const createPairingFn = deps?.createPairingManager || createPairingManager;
  const createBridgeFn = deps?.createSessionBridge || createSessionBridge;
  const acceptPeerFn = deps?.acceptPeer || ((conn, opts) => LinkPeer.accept(conn, opts));
  const pushEndpoint = typeof deps?.pushEndpoint === 'string' && deps.pushEndpoint.trim()
    ? deps.pushEndpoint.trim()
    : DEFAULT_PUSH_ENDPOINT;
  const pushWatchMs = Number.isFinite(Number(deps?.pushWatchMs)) ? Math.max(0, Number(deps.pushWatchMs)) : DEFAULT_PUSH_WATCH_MS;
  const sendPushFn = typeof deps?.sendPush === 'function'
    ? deps.sendPush
    : async (url, payload) => {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), PUSH_TIMEOUT_MS);
      timer.unref?.();
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: ac.signal
        });
        return { status: res.status };
      } finally {
        clearTimeout(timer);
      }
    };
  const platform = ctx.platform || process.platform;
  const dataDir = typeof ctx.dataDir === 'string' && ctx.dataDir ? ctx.dataDir : '';
  const pluginRoot = typeof ctx.pluginRoot === 'string' && ctx.pluginRoot ? ctx.pluginRoot : '';
  const runtimeDir = typeof deps?.runtimeDir === 'string' && deps.runtimeDir
    ? deps.runtimeDir
    : (dataDir ? join(dataDir, 'module_data', MODULE_ID, 'runtime') : '');
  const startRpcWaitMs = Number.isFinite(Number(deps?.startRpcWaitMs))
    ? Math.max(0, Number(deps.startRpcWaitMs))
    : DEFAULT_START_RPC_WAIT_MS;
  const lanDiscoverySupported = platform === 'darwin';

  let disposed = false;
  let hostEnabled = ctx.settings?.get?.()?.enabled !== false;
  let transport = null;
  let transportSig = '';
  let transportStatus = 'off';
  let transportError = '';
  let transportErrorCode = '';
  let pendingPairingAfterStart = false;
  let startInFlight = null;
  let statusWaiters = new Set();
  let pushWatchTimer = null;
  let lifecycleChain = Promise.resolve();
  let syncingCoreSettings = false;

  function wakeStatusWaiters() {
    if (!statusWaiters.size) return;
    for (const fn of [...statusWaiters]) {
      try { fn(); } catch {}
    }
  }

  const activeConns = new Map(); // connId -> { connId, conn, peer, phoneId, paired, acks }
  const connByPhone = new Map(); // phoneId -> Set<entry>

  const pairing = createPairingFn({
    dataDir,
    storePath: deps?.storePath || '',
    offerTtlMs: deps?.offerTtlMs,
    now: deps?.now,
    onChange: () => {
      syncAdvertState();
    }
  });
  pairing.load();

  // Merge initial settings from ctx.settings if present and mobile-link.json had untouched defaults
  function seedConfigFromCoreSettings() {
    const core = ctx.settings?.get?.();
    if (!core || typeof core !== 'object') return;
    const current = pairing.getConfig();
    const corePatch = {};
    for (const key of MOBILE_LINK_KEYS) {
      if (Object.hasOwn(core, key)) corePatch[key] = core[key];
    }
    if (!Object.keys(corePatch).length) return;
    const isDefaultLocal = JSON.stringify(current) === JSON.stringify(normalizeMobileLinkConfig(MOBILE_LINK_DEFAULTS));
    if (isDefaultLocal && JSON.stringify(normalizeMobileLinkConfig(corePatch, current)) !== JSON.stringify(current)) {
      pairing.updateConfig(corePatch);
    }
  }
  seedConfigFromCoreSettings();

  function effectiveDeviceName(cfg = pairing.getConfig()) {
    return cfg.mobileLinkDeviceName || defaultDeviceName();
  }

  function currentTransportInfo() {
    const cfg = pairing.getConfig();
    if (transport) {
      return transport.getInfo();
    }
    const isDirect = cfg.mobileLinkRelayMode === 'direct';
    return {
      status: transportStatus,
      error: transportError,
      errorCode: transportErrorCode,
      lanDiscoverySupported,
      id: pairing.getIdentity().id,
      publicKey: pairing.getIdentity().publicKeyB64,
      port: null,
      boundSockets: [],
      addrs: [],
      lanAddrs: [],
      publicAddrs: [],
      relays: isDirect ? [] : [...cfg.mobileLinkRelays],
      activeRelays: [],
      homeRelays: [],
      relayMode: cfg.mobileLinkRelayMode,
      direct: isDirect,
      online: false
    };
  }

  function buildDeviceInfo() {
    const cfg = pairing.getConfig();
    const info = currentTransportInfo();
    return {
      name: effectiveDeviceName(cfg),
      kind: detectDeviceKind(platform),
      system: detectSystemLabel(platform),
      laptop: true,
      relays: info.direct ? [] : [...(info.activeRelays || [])],
      addrs: [...(info.addrs || [])],
      ...(info.direct ? { direct: true } : {})
    };
  }

  const bridgeCtx = {
    ...ctx,
    platform,
    dataDir,
    pluginRoot,
    home: typeof ctx.home === 'string' && ctx.home ? ctx.home : '',
    // Keep reading ctx.remote live so a bridge published or replaced after boot is visible.
    get remote() { return ctx.remote || null; }
  };

  function isPhoneForeground(phoneId) {
    const liveSet = connByPhone.get(phoneId);
    if (!liveSet || liveSet.size === 0) return false;
    for (const entry of liveSet) {
      if (entry.conn && !entry.conn.isClosed && entry.peer && !entry.peer.isClosed && !entry.away) {
        return true;
      }
    }
    return false;
  }

  async function dispatchPushForTransition(event) {
    if (disposed || !event) return;
    const cfg = pairing.getConfig();
    // Hard invariant: never send external push HTTP requests when host off, disabled, or direct mode.
    if (!hostEnabled || !cfg.mobileLinkEnabled || cfg.mobileLinkRelayMode === 'direct') return;

    const { sessionId, title, prevStatus, nextStatus } = event;
    let kind = '';
    if (nextStatus === 'needsInput' && prevStatus !== 'needsInput') {
      kind = 'needsInput';
    } else if (prevStatus === 'running' && nextStatus === 'idle') {
      kind = 'done';
    }
    if (!kind) return;

    const deviceName = effectiveDeviceName(cfg);
    const phones = pairing.getPhones();
    for (const phone of phones) {
      if (!phone?.id || !phone.pushEnabled) continue;
      if (isPhoneForeground(phone.id)) continue;
      const pushCfg = typeof pairing.getDevicePush === 'function' ? pairing.getDevicePush(phone.id) : null;
      if (!pushCfg?.token) continue;
      const template = kind === 'needsInput' ? pushCfg.needsInput : pushCfg.done;
      if (!template) continue;

      const safeTitle = String(title || deviceName).trim().slice(0, 120) || deviceName;
      const body = String(template)
        .replaceAll('{device}', deviceName)
        .replaceAll('{title}', safeTitle)
        .slice(0, 200);
      const key = `session:${sessionId}:${kind}`;
      const payload = {
        token: pushCfg.token,
        ...(pushCfg.sandbox ? { sandbox: true } : {}),
        id: pushNotificationIdOf(key),
        key,
        title: safeTitle,
        body
      };

      try {
        const res = await sendPushFn(pushEndpoint, payload);
        const status = typeof res === 'number' ? res : Number(res?.status);
        if (status === 410 && typeof pairing.clearDevicePushByToken === 'function') {
          pairing.clearDevicePushByToken(pushCfg.token);
          syncPushWatcher();
        }
      } catch {
        // Push delivery is best-effort and never breaks main link loop.
      }
    }
  }

  function syncPushWatcher() {
    const cfg = pairing.getConfig();
    const shouldWatch = Boolean(
      !disposed
      && hostEnabled
      && pushWatchMs > 0
      && cfg.mobileLinkEnabled
      && cfg.mobileLinkRelayMode !== 'direct'
      && pairing.getPhones().some(p => p?.pushEnabled)
    );
    if (!shouldWatch) {
      if (pushWatchTimer) {
        clearInterval(pushWatchTimer);
        pushWatchTimer = null;
      }
      return;
    }
    if (!pushWatchTimer) {
      pushWatchTimer = setInterval(() => {
        if (disposed) return;
        void sessionBridge.refreshWorkspace().catch(() => {});
      }, pushWatchMs);
      pushWatchTimer.unref?.();
    }
  }

  const sessionBridge = createBridgeFn({
    ctx: bridgeCtx,
    bus,
    getDeviceInfo: buildDeviceInfo,
    onSessionStatusChange: event => {
      void dispatchPushForTransition(event);
    },
    ...(deps?.fileBridge ? { fileBridge: deps.fileBridge } : {}),
    ...(deps?.sessionBridgeOpts || {})
  });

  function syncAdvertState() {
    if (!transport) return;
    const cfg = pairing.getConfig();
    transport.setAdvertState({
      discoverable: cfg.mobileLinkDiscoverable !== false,
      deviceName: effectiveDeviceName(cfg),
      pairing: Boolean(pairing.getOffer())
    });
  }

  function syncConfigToCoreSettings(cfg) {
    if (!ctx.settings?.set || syncingCoreSettings) return;
    syncingCoreSettings = true;
    try {
      const patch = {};
      for (const key of MOBILE_LINK_KEYS) {
        if (Object.hasOwn(cfg, key)) patch[key] = cfg[key];
      }
      ctx.settings.set(patch);
    } catch {
      // Safe fallback when host settings schema does not declare mobileLink keys.
    } finally {
      syncingCoreSettings = false;
    }
  }

  function registerPhoneConnection(phoneId, entry) {
    if (!phoneId) return;
    if (!connByPhone.has(phoneId)) connByPhone.set(phoneId, new Set());
    connByPhone.get(phoneId).add(entry);
  }

  function unregisterPhoneConnection(entry) {
    if (!entry?.phoneId) return;
    const set = connByPhone.get(entry.phoneId);
    if (!set) return;
    set.delete(entry);
    if (set.size === 0) connByPhone.delete(entry.phoneId);
  }

  function closeConnectionById(connId, reason = 'rejected') {
    if (!connId) return;
    const entry = activeConns.get(connId);
    if (!entry) return;
    try {
      entry.peer?.close?.(0, reason);
    } catch {}
    try {
      entry.conn?.close?.(0, reason);
    } catch {}
  }

  async function handleIncomingConnection(conn) {
    if (disposed || !conn) return;
    const connId = randomUUID();
    let resolvePeerReady;
    const peerReady = new Promise(resolve => {
      resolvePeerReady = resolve;
    });
    const entry = {
      connId,
      conn,
      peer: null,
      peerReady,
      phoneId: '',
      paired: false,
      attached: false,
      acks: false,
      away: false
    };
    activeConns.set(connId, entry);

    let peer;
    try {
      peer = await acceptPeerFn(conn, {
        onRequest: async (method, params) => handlePeerRequest(entry, method, params)
      });
    } catch {
      activeConns.delete(connId);
      pairing.onConnectionClosed(connId);
      resolvePeerReady();
      try { conn.close?.(0, 'accept failed'); } catch {}
      return;
    }

    if (disposed) {
      activeConns.delete(connId);
      resolvePeerReady();
      try { await peer.close(0, 'disposed'); } catch {}
      return;
    }

    entry.peer = peer;
    peer.onClose(() => {
      activeConns.delete(connId);
      entry.attached = false;
      unregisterPhoneConnection(entry);
      pairing.onConnectionClosed(connId);
      sessionBridge.detachPeer(peer);
      if (entry.paired && entry.phoneId) {
        pairing.touchPhone(entry.phoneId, {});
      }
    });
    resolvePeerReady();
  }

  async function handlePeerRequest(entry, method, params = {}) {
    if (!entry.peer && entry.peerReady) {
      await entry.peerReady;
    }
    if (!entry.peer || disposed) {
      throw new LinkRemoteError(LINK_ERRORS.failed, 'Peer connection unavailable');
    }

    if (method === 'hello') {
      const res = pairing.handleHello({
        connId: entry.connId,
        remoteKey: entry.conn.remoteKey,
        params,
        deviceInfo: buildDeviceInfo()
      });
      entry.acks = Boolean(res.acks || params?.ack === true);
      if (res.paired && res.phone) {
        entry.paired = true;
        entry.phoneId = res.phone.id;
        registerPhoneConnection(entry.phoneId, entry);
        sessionBridge.attachPeer(entry.peer, { acks: entry.acks });
        entry.attached = true;
      }
      return res.response;
    }

    if (method === 'confirm') {
      const res = await pairing.handleConfirm({
        connId: entry.connId,
        deviceInfo: buildDeviceInfo()
      });
      if (res?.paired && res.phone) {
        entry.paired = true;
        entry.phoneId = res.phone.id;
        registerPhoneConnection(entry.phoneId, entry);
        syncAdvertState();
        sessionBridge.attachPeer(entry.peer, { acks: entry.acks });
        entry.attached = true;
      }
      return res.response;
    }

    if (!entry.paired) {
      throw new LinkRemoteError(LINK_ERRORS.unpaired, 'Not paired');
    }

    if (!entry.attached) {
      sessionBridge.attachPeer(entry.peer, { acks: entry.acks });
      entry.attached = true;
    }

    if (method === 'away') {
      const isAway = params?.away === true;
      entry.away = isAway;
      sessionBridge.setPeerAway?.(entry.peer, isAway);
      return null;
    }

    if (method === 'push') {
      if (entry.phoneId && typeof pairing.setDevicePush === 'function') {
        pairing.setDevicePush(entry.phoneId, params && typeof params === 'object' ? params : null);
        syncPushWatcher();
      }
      return null;
    }

    if (method === 'unpair') {
      const phoneId = entry.phoneId;
      entry.paired = false;
      entry.attached = false;
      unregisterPhoneConnection(entry);
      sessionBridge.detachPeer(entry.peer);
      if (phoneId) pairing.unpairPhone(phoneId);
      syncPushWatcher();
      const timer = setTimeout(() => {
        try { entry.peer?.close?.(0, 'unpaired'); } catch {}
      }, 20);
      timer.unref?.();
      return null;
    }

    return sessionBridge.handleRpc(entry.peer, method, params);
  }

  function runSerialized(task) {
    const next = lifecycleChain.then(task, task);
    lifecycleChain = next.catch(() => {});
    return next;
  }

  async function stopTransportInternal() {
    const prev = transport;
    transport = null;
    transportSig = '';
    startInFlight = null;
    pendingPairingAfterStart = false;
    for (const entry of [...activeConns.values()]) {
      try { sessionBridge.detachPeer(entry.peer); } catch {}
      try { await entry.peer?.close?.(0, 'shutdown'); } catch {}
      try { entry.conn?.close?.(0, 'shutdown'); } catch {}
    }
    activeConns.clear();
    connByPhone.clear();
    if (prev) {
      try { await prev.stop(); } catch {}
    }
    transportStatus = 'off';
    transportError = '';
    transportErrorCode = '';
    wakeStatusWaiters();
    syncPushWatcher();
  }

  function activatePairingOffer() {
    if (disposed || !hostEnabled) return;
    const cfg = pairing.getConfig();
    const info = currentTransportInfo();
    pairing.beginPairing({
      name: effectiveDeviceName(cfg),
      relays: info.direct ? [] : info.activeRelays,
      addrs: info.addrs,
      direct: info.direct
    });
    pendingPairingAfterStart = false;
    syncAdvertState();
  }

  async function startTransportInternal() {
    if (disposed || !hostEnabled) return null;
    const cfg = pairing.getConfig();
    if (!cfg.mobileLinkEnabled) return null;
    const sig = transportConfigSignature(cfg);
    if (transport && transportSig === sig && RUNNING_TRANSPORT_STATUSES.has(transport.getInfo().status)) {
      syncAdvertState();
      if (pendingPairingAfterStart && !pairing.getOffer()) {
        activatePairingOffer();
      }
      return transport;
    }
    if (transport) {
      await stopTransportInternal();
    }

    const identity = pairing.getIdentity();
    transportStatus = 'starting';
    transportError = '';
    transportErrorCode = '';

    const handleStatusUpdate = (nextStatus, extra = {}) => {
      if (transport !== created) return;
      if (typeof nextStatus === 'string' && nextStatus) {
        transportStatus = nextStatus;
      }
      if (extra && typeof extra === 'object') {
        if (typeof extra.error === 'string') transportError = extra.error;
        if (typeof extra.errorCode === 'string') {
          transportErrorCode = inferErrorCode(extra.error || '', extra.errorCode);
        } else if (transportStatus !== 'error') {
          transportErrorCode = '';
        }
      }
      if (RUNNING_TRANSPORT_STATUSES.has(transportStatus) && pendingPairingAfterStart && !pairing.getOffer()) {
        activatePairingOffer();
      }
      wakeStatusWaiters();
    };

    const created = createTransportFn({
      secretKey: identity.privateKey,
      relayMode: cfg.mobileLinkRelayMode,
      relays: cfg.mobileLinkRelays,
      directPort: cfg.mobileLinkDirectPort,
      publicAddress: cfg.mobileLinkPublicAddress,
      discoverable: cfg.mobileLinkDiscoverable,
      deviceName: effectiveDeviceName(cfg),
      pairing: Boolean(pairing.getOffer()),
      pluginRoot,
      dataDir,
      runtimeDir,
      autoInstall: true,
      onStatusChange: handleStatusUpdate,
      ...(deps?.transportOpts || {})
    });

    created.onConnection(conn => {
      void handleIncomingConnection(conn);
    });
    created.onChange(info => {
      if (transport !== created || !info || typeof info !== 'object') return;
      const nextSt = info.status || transportStatus;
      transportStatus = nextSt;
      transportError = info.error || '';
      transportErrorCode = nextSt === 'error'
        ? inferErrorCode(info.error || '', info.errorCode || '')
        : '';
      if (RUNNING_TRANSPORT_STATUSES.has(nextSt)) {
        if (pendingPairingAfterStart && !pairing.getOffer()) {
          activatePairingOffer();
        }
        sessionBridge.notifyStateChanged();
      }
      wakeStatusWaiters();
    });

    transport = created;
    transportSig = sig;

    try {
      const info = await created.start();
      if (disposed || transport !== created || !hostEnabled) {
        await created.stop().catch(() => {});
        return null;
      }
      transportStatus = info.status || 'online';
      transportError = info.error || '';
      transportErrorCode = transportStatus === 'error'
        ? inferErrorCode(info.error || '', info.errorCode || '')
        : '';
      if (RUNNING_TRANSPORT_STATUSES.has(transportStatus) && pendingPairingAfterStart && !pairing.getOffer()) {
        activatePairingOffer();
      }
      syncAdvertState();
      syncPushWatcher();
      wakeStatusWaiters();
      return created;
    } catch (err) {
      if (transport === created) {
        transport = null;
        transportSig = '';
        transportStatus = 'error';
        transportError = err instanceof Error ? err.message : String(err);
        transportErrorCode = inferErrorCode(err);
        pendingPairingAfterStart = false;
        wakeStatusWaiters();
      }
      await created.stop().catch(() => {});
      throw err;
    }
  }

  function start() {
    const cfg = pairing.getConfig();
    const sig = transportConfigSignature(cfg);
    if (startInFlight && transportSig === sig && PENDING_TRANSPORT_STATUSES.has(transportStatus)) {
      return startInFlight;
    }
    const task = runSerialized(() => startTransportInternal());
    startInFlight = task;
    const clearInFlight = () => {
      if (startInFlight === task) startInFlight = null;
    };
    task.then(clearInFlight, clearInFlight);
    return task;
  }

  function stop() {
    return runSerialized(() => stopTransportInternal());
  }

  function waitBrieflyForStart(startPromise, waitMs = startRpcWaitMs) {
    if (!startPromise) return Promise.resolve();
    if (transportStatus === 'installing') return Promise.resolve();
    return new Promise(resolve => {
      let settled = false;
      let timer = null;
      const done = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        statusWaiters.delete(onStatus);
        resolve();
      };
      const onStatus = () => {
        if (transportStatus === 'installing' || RUNNING_TRANSPORT_STATUSES.has(transportStatus) || transportStatus === 'error' || transportStatus === 'off') {
          done();
        }
      };
      statusWaiters.add(onStatus);
      Promise.resolve(startPromise).then(done, done);
      if (waitMs > 0) {
        timer = setTimeout(done, waitMs);
        timer.unref?.();
      } else {
        queueMicrotask(done);
      }
    });
  }

  function getState() {
    const cfg = pairing.getConfig();
    const identity = pairing.getIdentity();
    const info = currentTransportInfo();
    const offer = pairing.getOffer();
    const pendingRaw = pairing.getPending();

    const phones = pairing.getPhones().map(phone => {
      const liveSet = connByPhone.get(phone.id);
      let online = false;
      let hasForeground = false;
      let path = null;
      let rttMs = null;
      if (liveSet && liveSet.size > 0) {
        for (const entry of liveSet) {
          if (entry.conn && !entry.conn.isClosed && entry.peer && !entry.peer.isClosed) {
            online = true;
            if (!entry.away) hasForeground = true;
            if (path === null) {
              const p = entry.conn.getPath?.() || null;
              if (p) {
                path = normalizePathKind(p.kind);
                rttMs = Number.isFinite(p.rttMs) ? Math.round(p.rttMs) : null;
              }
            }
          }
        }
      }
      return {
        id: phone.id,
        name: phone.name || 'Phone',
        system: phone.system || '',
        pairedAt: phone.pairedAt || 0,
        lastSeen: phone.lastSeen || 0,
        online,
        away: online && !hasForeground,
        pushEnabled: Boolean(phone.pushEnabled),
        path,
        rttMs
      };
    });

    const effectiveStatus = (hostEnabled && cfg.mobileLinkEnabled)
      ? (transportStatus === 'installing'
          ? 'installing'
          : (info.status && info.status !== 'off' ? info.status : (transportStatus || 'starting')))
      : 'off';
    const effectiveError = effectiveStatus === 'error' ? (info.error || transportError || '') : '';
    const effectiveErrorCode = effectiveStatus === 'error'
      ? inferErrorCode(effectiveError, info.errorCode || transportErrorCode || '')
      : '';
    const effectiveLanDiscoverySupported = typeof info.lanDiscoverySupported === 'boolean'
      ? info.lanDiscoverySupported
      : lanDiscoverySupported;

    return {
      ok: true,
      enabled: Boolean(cfg.mobileLinkEnabled),
      hostEnabled: Boolean(hostEnabled),
      status: effectiveStatus,
      error: effectiveError,
      errorCode: effectiveErrorCode,
      lanDiscoverySupported: effectiveLanDiscoverySupported,
      pairingPending: Boolean(pendingPairingAfterStart && !offer && PENDING_TRANSPORT_STATUSES.has(effectiveStatus)),
      deviceName: effectiveDeviceName(cfg),
      fingerprint: identity.fingerprint,
      publicKey: identity.publicKeyB64,
      nodeId: identity.id,
      relayMode: cfg.mobileLinkRelayMode,
      relays: [...cfg.mobileLinkRelays],
      activeRelays: info.direct ? [] : [...(info.activeRelays || [])],
      direct: cfg.mobileLinkRelayMode === 'direct',
      directPort: cfg.mobileLinkDirectPort,
      publicAddress: cfg.mobileLinkPublicAddress,
      discoverable: Boolean(cfg.mobileLinkDiscoverable),
      lanAddrs: [...(info.lanAddrs || [])],
      publicAddrs: [...(info.publicAddrs || [])],
      addrs: [...(info.addrs || [])],
      config: cfg,
      pairing: offer
        ? {
            uri: offer.uri,
            expiresAt: offer.expiresAt,
            remainingSeconds: offer.remainingSeconds()
          }
        : null,
      pending: pendingRaw
        ? {
            id: pendingRaw.id,
            name: pendingRaw.name,
            system: pendingRaw.system,
            safetyCode: pendingRaw.safetyCode,
            codeGroups: [...pendingRaw.codeGroups],
            needsApproval: Boolean(pendingRaw.needsApproval),
            approved: Boolean(pendingRaw.approved)
          }
        : null,
      phones
    };
  }

  async function applyConfigPatch(rawPatch, { syncCore = true, allowShortNonEnabled = false, allowRetryWhenUnchanged = true } = {}) {
    const patch = extractSettingsPatch(rawPatch, { allowShortNonEnabled });
    const prev = pairing.getConfig();
    const candidate = Object.keys(patch).length ? normalizeMobileLinkConfig(patch, prev) : prev;
    const configChanged = JSON.stringify(candidate) !== JSON.stringify(prev);

    if (!configChanged && !allowRetryWhenUnchanged) {
      return getState();
    }

    const next = configChanged ? pairing.updateConfig(patch) : prev;
    if (syncCore && configChanged) syncConfigToCoreSettings(next);

    const prevSig = transportConfigSignature(prev);
    const nextSig = transportConfigSignature(next);
    const currentStatus = transport ? transport.getInfo().status : transportStatus;

    if (!next.mobileLinkEnabled || !hostEnabled) {
      pairing.endPairing();
      pendingPairingAfterStart = false;
      if (transport || transportStatus !== 'off') {
        await stop();
      }
    } else if (!transport || prevSig !== nextSig || (!RUNNING_TRANSPORT_STATUSES.has(currentStatus) && !PENDING_TRANSPORT_STATUSES.has(currentStatus))) {
      const startPromise = start();
      startPromise.catch(() => {});
      await waitBrieflyForStart(startPromise);
    } else if (RUNNING_TRANSPORT_STATUSES.has(currentStatus)) {
      syncAdvertState();
      if (prev.mobileLinkDeviceName !== next.mobileLinkDeviceName) {
        sessionBridge.notifyStateChanged();
      }
    }
    syncPushWatcher();
    return getState();
  }

  async function beginPairingRpc() {
    if (!hostEnabled) {
      throw httpError('Antigravity Max 总开关已关闭，请先开启后再配对手机', 409);
    }
    let cfg = pairing.getConfig();
    if (!cfg.mobileLinkEnabled) {
      cfg = pairing.updateConfig({ mobileLinkEnabled: true });
      syncConfigToCoreSettings(cfg);
    }
    const currentStatus = transport ? transport.getInfo().status : transportStatus;
    if (!transport || !RUNNING_TRANSPORT_STATUSES.has(currentStatus)) {
      pendingPairingAfterStart = true;
      const startPromise = start();
      startPromise.catch(() => {});
      await waitBrieflyForStart(startPromise);
      const afterStatus = transport ? transport.getInfo().status : transportStatus;
      if (!transport || !RUNNING_TRANSPORT_STATUSES.has(afterStatus)) {
        // Still installing/starting (or failed): return state immediately without timing out RPC.
        if (afterStatus === 'error') pendingPairingAfterStart = false;
        return getState();
      }
    }
    if (!pairing.getOffer()) {
      activatePairingOffer();
    } else {
      pendingPairingAfterStart = false;
      syncAdvertState();
    }
    return getState();
  }

  async function endPairingRpc() {
    pendingPairingAfterStart = false;
    const { rejectedConnId } = pairing.endPairing();
    if (rejectedConnId) closeConnectionById(rejectedConnId, 'cancelled');
    syncAdvertState();
    return getState();
  }

  async function approvePendingRpc(request = {}) {
    const id = typeof request?.id === 'string' ? request.id.trim() : '';
    const res = pairing.approvePending(id);
    if (!res.approved) {
      throw httpError('当前没有待允许的局域网配对请求', 404);
    }
    syncAdvertState();
    return getState();
  }

  async function rejectPendingRpc(request = {}) {
    const id = typeof request?.id === 'string' ? request.id.trim() : '';
    const res = pairing.rejectPending(id);
    if (res.rejectedConnId) {
      const timer = setTimeout(() => closeConnectionById(res.rejectedConnId, 'rejected'), 20);
      timer.unref?.();
    }
    syncAdvertState();
    return getState();
  }

  async function unpairPhoneRpc(request = {}) {
    const id = typeof request?.id === 'string' ? request.id.trim() : '';
    if (!id) throw httpError('缺少要移除的手机 ID', 400);
    const liveSet = connByPhone.get(id);
    if (liveSet && liveSet.size > 0) {
      for (const entry of [...liveSet]) {
        entry.paired = false;
        sessionBridge.detachPeer(entry.peer);
        try {
          await entry.peer?.emit?.(LINK_EVENTS.unpaired, null);
        } catch {}
        try {
          await entry.peer?.close?.(0, 'unpaired');
        } catch {}
      }
      connByPhone.delete(id);
    }
    pairing.unpairPhone(id);
    syncPushWatcher();
    return getState();
  }

  async function dispose() {
    if (disposed) return;
    disposed = true;
    pendingPairingAfterStart = false;
    wakeStatusWaiters();
    statusWaiters.clear();
    if (pushWatchTimer) {
      clearInterval(pushWatchTimer);
      pushWatchTimer = null;
    }
    pairing.dispose();
    sessionBridge.dispose();
    await stop();
  }

  if (bus) {
    bus.on('settings.changed', MODULE_ID, nextSettings => {
      if (disposed || syncingCoreSettings) return;
      if (nextSettings && typeof nextSettings === 'object' && typeof nextSettings.enabled === 'boolean') {
        const prevHost = hostEnabled;
        hostEnabled = nextSettings.enabled;
        if (!hostEnabled && prevHost) {
          pairing.endPairing();
          pendingPairingAfterStart = false;
          void stop().catch(() => {});
        } else if (hostEnabled && !prevHost && pairing.getConfig().mobileLinkEnabled) {
          void start().catch(() => {});
        }
      }
      const patch = extractSettingsPatch(nextSettings, { allowShortNonEnabled: false });
      if (Object.keys(patch).length) {
        void applyConfigPatch(patch, { syncCore: false, allowShortNonEnabled: false, allowRetryWhenUnchanged: false }).catch(() => {});
      }
      if (nextSettings && typeof nextSettings === 'object' && Object.hasOwn(nextSettings, 'language')) {
        sessionBridge.notifyStateChanged();
      }
    });

    bus.on('hubWindows.changed', MODULE_ID, () => {
      if (!disposed) sessionBridge.notifyStateChanged();
    });

    bus.registerRpc(MODULE_ID, 'mobileLink.', async request => {
      const method = String(request?.method || '');
      if (method === 'mobileLink.getState') return getState();
      if (method === 'mobileLink.setConfig') return applyConfigPatch(request, { syncCore: true, allowShortNonEnabled: true, allowRetryWhenUnchanged: true });
      if (method === 'mobileLink.beginPairing') return beginPairingRpc();
      if (method === 'mobileLink.endPairing') return endPairingRpc();
      if (method === 'mobileLink.approvePending') return approvePendingRpc(request);
      if (method === 'mobileLink.rejectPending') return rejectPendingRpc(request);
      if (method === 'mobileLink.unpairPhone') return unpairPhoneRpc(request);
      throw httpError(`不支持的手机连接操作: ${method}`, 400);
    });

    bus.onUnload(MODULE_ID, () => dispose());
  }

  // Non-blocking background startup so registerModule never stalls host ensureModulesLoaded().
  if (hostEnabled && pairing.getConfig().mobileLinkEnabled) {
    void start().catch(() => {});
  }

  return {
    start,
    stop,
    dispose,
    getState,
    setConfig: patch => applyConfigPatch(patch, { syncCore: true, allowShortNonEnabled: true, allowRetryWhenUnchanged: true }),
    beginPairing: beginPairingRpc,
    endPairing: endPairingRpc,
    approvePending: approvePendingRpc,
    rejectPending: rejectPendingRpc,
    unpairPhone: unpairPhoneRpc,
    handleIncomingConnection,
    pairing,
    sessionBridge,
    fileBridge: sessionBridge.fileBridge || null,
    get transport() { return transport; }
  };
}

export async function registerModule(bus, ctx = {}) {
  return createMobileLinkController({
    bus,
    ctx,
    deps: ctx.mobileLinkDeps || null
  });
}
