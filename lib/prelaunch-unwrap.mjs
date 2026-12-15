// Started by the relaunch helper right before it opens Antigravity: attaches to the new browser before its first
// window loads /main.js and unwraps the 2.39+ IIFE in memory. The inspector sidecar only starts 5-12 s later; finding
// the page already unwrapped, it injects without the Page.reload it would otherwise need (#127). Any miss (late attach,
// custom profile, timeout) just leaves that reload in place.
import { closeSync, fstatSync, openSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { connectCdp } from './native-host.mjs';
import { interceptWorkbenchMainScript } from './workbench-resource.mjs';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** ws:// browser endpoint from a DevToolsActivePort written at or after `sinceMs`; '' for a missing or stale file. */
export function readFreshDevToolsEndpoint(portFile, sinceMs) {
  let fd;
  try {
    // One descriptor for both the age check and the read, so a rewrite in between cannot mix two runs.
    fd = openSync(portFile, 'r');
    if (fstatSync(fd).mtimeMs < sinceMs) return '';
    const [port = '', path = ''] = readFileSync(fd, 'utf8').split(/\r?\n/).map(line => line.trim());
    return /^\d{2,5}$/.test(port) && /^\/devtools\/browser\/[\w-]+$/.test(path) ? `ws://127.0.0.1:${port}${path}` : '';
  } catch { return ''; } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

const workbenchUrlFor = url => {
  try {
    const u = new URL(url);
    return LOOPBACK_HOSTS.has(u.hostname) ? new URL('/main.js', u.origin).href : '';
  } catch { return ''; }
};

export async function preattachUnwrap({
  portFile,
  sinceMs = Date.now(),
  waitMs = 30_000,
  idleMs = 5_000,
  maxMs = 45_000,
  pollMs = 15,
  connect = connectCdp,
  readEndpoint = readFreshDevToolsEndpoint
} = {}) {
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const waitUntil = Date.now() + waitMs;
  let cdp = null;
  while (!cdp && Date.now() < waitUntil) {
    const endpoint = readEndpoint(portFile, sinceMs);
    if (endpoint) cdp = await connect(endpoint).catch(() => null);
    if (!cdp) await sleep(pollMs);
  }
  if (!cdp) return { unwrapped: 0, reason: 'no-devtools' };

  let unwrapped = 0, lastActivity = Date.now();
  const startedAt = Date.now();
  const session = sessionId => ({ send: (method, params, timeout) => cdp.send(method, params, timeout, sessionId) });
  cdp.onEvent(async ({ method, params, sessionId }) => {
    if (method === 'Target.attachedToTarget') {
      const child = session(params.sessionId);
      const type = params.targetInfo?.type;
      try {
        if (type === 'page') {
          await child.send('Fetch.enable', { patterns: [{ urlPattern: '*/main.js*', resourceType: 'Script', requestStage: 'Response' }] });
        } else if (type === 'tab') {
          await child.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
        }
      } catch {}
      // Every auto-attached target starts paused; never leave one waiting.
      if (params.waitingForDebugger) await child.send('Runtime.runIfWaitingForDebugger').catch(() => {});
      return;
    }
    if (method === 'Fetch.requestPaused' && sessionId) {
      lastActivity = Date.now();
      // Continues the request untouched whenever the URL, status or wrapper does not match.
      if (await interceptWorkbenchMainScript(session(sessionId), params, workbenchUrlFor(params.request?.url)).catch(() => false)) unwrapped++;
      lastActivity = Date.now();
    }
  });
  try {
    await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    // Restored windows open together; stop once they have gone quiet so the sidecar owns the pages alone.
    while (Date.now() - startedAt < maxMs && !(unwrapped && Date.now() - lastActivity > idleMs)) await sleep(100);
  } finally {
    cdp.socket.close();
  }
  return { unwrapped, reason: unwrapped ? 'unwrapped' : 'no-main-js' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const portFile = process.env.AGY_PREATTACH_PORT_FILE;
  // The relaunch helper starts us before Antigravity, so a DevToolsActivePort older than this is the previous run's.
  if (portFile) await preattachUnwrap({ portFile, sinceMs: Date.now() - 200 }).catch(() => {});
  process.exit(0);
}
