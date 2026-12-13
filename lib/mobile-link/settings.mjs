import { isIPv4, isIPv6 } from 'node:net';

const DEFAULT_RELAYS = Object.freeze([
  'https://relay-hk1.baocode.dev'
]);

const RELAY_MODES = Object.freeze(['direct', 'auto', 'custom']);

export const MOBILE_LINK_PORT_MIN = 1024;
export const MOBILE_LINK_PORT_MAX = 65535;

export const MOBILE_LINK_META = Object.freeze({
  defaultRelays: DEFAULT_RELAYS,
  relayModes: RELAY_MODES,
  portMin: MOBILE_LINK_PORT_MIN,
  portMax: MOBILE_LINK_PORT_MAX
});

export const MOBILE_LINK_DEFAULTS = Object.freeze({
  mobileLinkEnabled: false,
  mobileLinkRelayMode: 'direct',
  mobileLinkDirectPort: 47200,
  mobileLinkRelays: DEFAULT_RELAYS,
  mobileLinkPublicAddress: '',
  mobileLinkDiscoverable: true,
  mobileLinkDeviceName: ''
});

// Keep MOBILE_LINK_KEYS as the only top-level Array export (core.test.mjs inspects schema via Array.isArray).
export const MOBILE_LINK_KEYS = Object.freeze(Object.keys(MOBILE_LINK_DEFAULTS));

const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const DIGITS_ONLY_RE = /^\d+$/;

export function isValidDirectPort(port) {
  return Number.isInteger(port) && port >= MOBILE_LINK_PORT_MIN && port <= MOBILE_LINK_PORT_MAX;
}

/**
 * Normalize a relay URL to `https://host[:port]` (or `http://...`).
 * Bare hostnames default to `https://`. Returns null if invalid.
 */
export function parseRelayUrl(text) {
  if (typeof text !== 'string') return null;
  let value = text.trim();
  if (!value || /\s/.test(value)) return null;
  if (!value.includes('://')) value = `https://${value}`;

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!parsed.hostname) return null;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  if (parsed.pathname && parsed.pathname !== '/') return null;

  const rawHost = parsed.hostname;
  const host = rawHost.includes(':') && !rawHost.startsWith('[') ? `[${rawHost}]` : rawHost;
  const port = parsed.port ? `:${parsed.port}` : '';
  return `${parsed.protocol}//${host}${port}`;
}

function parsePortNumber(text) {
  if (!/^\d{1,5}$/.test(text)) return null;
  const num = Number(text);
  return num >= 1 && num <= 65535 ? num : null;
}

function isValidDomainName(host) {
  if (!host || host.length > 253) return false;
  const labels = host.split('.');
  for (const label of labels) {
    if (!label || label.length > 63 || !DOMAIN_LABEL_RE.test(label)) return false;
  }
  return !DIGITS_ONLY_RE.test(labels[labels.length - 1]);
}

/**
 * Parse a user-supplied public endpoint address: IPv4[:port], [IPv6][:port],
 * bare IPv6, or domain[:port]. Returns null when invalid or empty.
 */
export function parsePublicAddress(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (trimmed.includes('://') || trimmed.includes('/') || trimmed.includes('?') || trimmed.includes('#') || trimmed.includes('%')) {
    return null;
  }

  let host = '';
  let port = null;
  let isIp = false;
  let isIpv6 = false;

  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    if (closeIdx <= 1) return null;
    const inner = trimmed.slice(1, closeIdx);
    const rest = trimmed.slice(closeIdx + 1);
    if (rest) {
      if (!rest.startsWith(':')) return null;
      port = parsePortNumber(rest.slice(1));
      if (port === null) return null;
    }
    if (!isIPv6(inner)) return null;
    host = inner.toLowerCase();
    isIp = true;
    isIpv6 = true;
  } else {
    const firstColon = trimmed.indexOf(':');
    const lastColon = trimmed.lastIndexOf(':');
    if (firstColon !== -1 && firstColon !== lastColon) {
      if (!isIPv6(trimmed)) return null;
      host = trimmed.toLowerCase();
      isIp = true;
      isIpv6 = true;
    } else {
      let rawHost = trimmed;
      if (firstColon !== -1) {
        rawHost = trimmed.slice(0, firstColon);
        port = parsePortNumber(trimmed.slice(firstColon + 1));
        if (port === null) return null;
      }
      if (!rawHost) return null;

      if (/^[0-9.]+$/.test(rawHost)) {
        if (!isIPv4(rawHost)) return null;
        host = rawHost;
        isIp = true;
      } else {
        const domain = rawHost.endsWith('.') ? rawHost.slice(0, -1).toLowerCase() : rawHost.toLowerCase();
        if (!isValidDomainName(domain)) return null;
        host = domain;
        isIp = false;
      }
    }
  }

  const formatWithPort = (effectivePort) => (isIpv6 ? `[${host}]:${effectivePort}` : `${host}:${effectivePort}`);
  const canonical = port !== null ? formatWithPort(port) : host;

  return Object.freeze({
    host,
    port,
    isIp,
    isIpv6,
    withDefaultPort(defaultPort) {
      return formatWithPort(port ?? defaultPort);
    },
    toString() {
      return canonical;
    }
  });
}

function normalizeRelayList(input, fallback) {
  if (!Array.isArray(input)) return [...fallback];
  const seen = new Set();
  const out = [];
  for (const item of input) {
    const parsed = parseRelayUrl(item);
    if (parsed && !seen.has(parsed)) {
      seen.add(parsed);
      out.push(parsed);
    }
  }
  return out;
}

const SHORT_KEY_MAP = Object.freeze({
  enabled: 'mobileLinkEnabled',
  relayMode: 'mobileLinkRelayMode',
  directPort: 'mobileLinkDirectPort',
  relays: 'mobileLinkRelays',
  publicAddress: 'mobileLinkPublicAddress',
  discoverable: 'mobileLinkDiscoverable',
  deviceName: 'mobileLinkDeviceName'
});

/**
 * Normalize a Mobile Link configuration object. Supports both canonical
 * `mobileLink*` keys and short aliases (`enabled`, `relayMode`, etc.).
 */
export function normalizeMobileLinkConfig(raw = {}, base = MOBILE_LINK_DEFAULTS) {
  const input = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [key, value] of Object.entries(raw)) {
      const targetKey = SHORT_KEY_MAP[key] || key;
      if (MOBILE_LINK_KEYS.includes(targetKey)) {
        input[targetKey] = value;
      }
    }
  }

  const merged = { ...MOBILE_LINK_DEFAULTS, ...(base && typeof base === 'object' ? base : {}), ...input };

  let relayMode = merged.mobileLinkRelayMode;
  if (relayMode === 'pinned') relayMode = 'custom';
  if (!RELAY_MODES.includes(relayMode)) {
    relayMode = MOBILE_LINK_DEFAULTS.mobileLinkRelayMode;
  }

  const rawPort = typeof merged.mobileLinkDirectPort === 'string' && /^\d+$/.test(merged.mobileLinkDirectPort.trim())
    ? Number(merged.mobileLinkDirectPort.trim())
    : merged.mobileLinkDirectPort;
  const directPort = isValidDirectPort(rawPort) ? rawPort : MOBILE_LINK_DEFAULTS.mobileLinkDirectPort;

  const rawPub = typeof merged.mobileLinkPublicAddress === 'string' ? merged.mobileLinkPublicAddress.trim() : '';
  const parsedPub = rawPub ? parsePublicAddress(rawPub) : null;
  const publicAddress = parsedPub ? parsedPub.toString() : '';

  const relays = normalizeRelayList(merged.mobileLinkRelays, DEFAULT_RELAYS);

  const rawName = typeof merged.mobileLinkDeviceName === 'string'
    ? merged.mobileLinkDeviceName.replace(/[\x00-\x1f]/g, '').trim().slice(0, 64)
    : '';

  return {
    mobileLinkEnabled: Boolean(merged.mobileLinkEnabled),
    mobileLinkRelayMode: relayMode,
    mobileLinkDirectPort: directPort,
    mobileLinkRelays: relays.length > 0 ? relays : [...DEFAULT_RELAYS],
    mobileLinkPublicAddress: publicAddress,
    mobileLinkDiscoverable: merged.mobileLinkDiscoverable !== false,
    mobileLinkDeviceName: rawName
  };
}

// Plugin API 3 descriptor registered automatically by agy-max core on plugin load.
export const PLUGIN_SETTINGS = Object.freeze({
  defaults: MOBILE_LINK_DEFAULTS,
  validate(key, value) {
    if (key === 'mobileLinkEnabled' || key === 'mobileLinkDiscoverable') return typeof value === 'boolean';
    if (key === 'mobileLinkRelayMode') return RELAY_MODES.includes(value);
    if (key === 'mobileLinkDirectPort') return isValidDirectPort(value);
    if (key === 'mobileLinkRelays') return Array.isArray(value) && value.every(item => parseRelayUrl(item) !== null);
    if (key === 'mobileLinkPublicAddress') {
      if (typeof value !== 'string') return false;
      const trimmed = value.trim();
      return !trimmed || parsePublicAddress(trimmed) !== null;
    }
    if (key === 'mobileLinkDeviceName') return typeof value === 'string' && value.length <= 64;
    return false;
  },
  coerce(key, value) {
    if (key === 'mobileLinkRelays') {
      const normalized = normalizeRelayList(value, DEFAULT_RELAYS);
      return normalized.length > 0 ? normalized : [...DEFAULT_RELAYS];
    }
    if (key === 'mobileLinkPublicAddress') {
      const trimmed = String(value || '').trim();
      return trimmed ? (parsePublicAddress(trimmed)?.toString() || '') : '';
    }
    if (key === 'mobileLinkDeviceName') {
      return String(value || '').replace(/[\x00-\x1f]/g, '').trim().slice(0, 64);
    }
    return value;
  }
});
