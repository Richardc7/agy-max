import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

// What a plugin wants added to the next Antigravity launch. The launcher applies a contribution only while that
// plugin is installed (modules-manifest.json). Values are plain env vars and Chromium args, never code.
export const LAUNCH_CONTRIBUTIONS_FILE = 'launch-contributions.json';
const ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;
const MAX_VALUE = 4096;

function validId(id) {
  return typeof id === 'string' && ID_RE.test(id);
}

function cleanString(value) {
  return typeof value === 'string' && value.length <= MAX_VALUE && !CONTROL_CHARS.test(value) ? value : null;
}

// Keeps only well-formed fields; a plugin cannot make the launcher emit shell code through names or values.
function cleanContribution(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  if (raw.env && typeof raw.env === 'object' && !Array.isArray(raw.env)) {
    const env = {};
    for (const [name, value] of Object.entries(raw.env)) {
      const clean = cleanString(value);
      if (ENV_NAME_RE.test(name) && clean !== null) env[name] = clean;
    }
    if (Object.keys(env).length) out.env = env;
  }
  const names = list => [...new Set((Array.isArray(list) ? list : []).filter(name => ENV_NAME_RE.test(name)))];
  const unset = names(raw.unset);
  if (unset.length) out.unset = unset;
  const unsetIf = (Array.isArray(raw.unsetIf) ? raw.unsetIf : []).filter(entry =>
    entry && ENV_NAME_RE.test(entry.name) && cleanString(entry.equals) !== null
  ).map(entry => ({ name: entry.name, equals: entry.equals }));
  if (unsetIf.length) out.unsetIf = unsetIf;
  const args = (Array.isArray(raw.args) ? raw.args : []).map(cleanString).filter(value => value !== null && value !== '');
  if (args.length) out.args = args;
  const secretEnv = names(raw.secretEnv);
  if (secretEnv.length) out.secretEnv = secretEnv;
  if (raw.proxyActive === true) out.proxyActive = true;
  return Object.keys(out).length ? out : null;
}

function readAll(dataDir) {
  if (typeof dataDir !== 'string' || !dataDir) return {};
  try {
    const value = JSON.parse(readFileSync(join(dataDir, LAUNCH_CONTRIBUTIONS_FILE), 'utf8').replace(/^\uFEFF/, ''));
    if (!value || value.format !== 1 || !value.contributions || typeof value.contributions !== 'object') return {};
    return value.contributions;
  } catch {
    return {};
  }
}

function writeAll(dataDir, contributions) {
  const ids = Object.keys(contributions).sort();
  const path = join(dataDir, LAUNCH_CONTRIBUTIONS_FILE);
  if (!ids.length) {
    try { unlinkSync(path); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  const temp = join(dirname(path), `.agy-launch-${randomUUID()}.tmp`);
  try {
    writeFileSync(temp, `${JSON.stringify({ format: 1, contributions: Object.fromEntries(ids.map(id => [id, contributions[id]])) }, null, 2)}\n`, { mode: 0o600 });
    renameSync(temp, path);
  } finally {
    try { unlinkSync(temp); } catch {}
  }
}

// Contributions from installed plugins only. Pass the manifest's installed ids so an uninstalled plugin's stale
// entry cannot keep affecting launches.
export function readLaunchContributions({ dataDir, installedIds } = {}) {
  const all = readAll(dataDir);
  const allowed = installedIds === undefined ? null : new Set(Array.isArray(installedIds) ? installedIds : []);
  const list = [];
  for (const id of Object.keys(all).sort()) {
    if (!validId(id) || (allowed && !allowed.has(id))) continue;
    const contribution = cleanContribution(all[id]);
    if (contribution) list.push({ id, ...contribution });
  }
  return list;
}

export function writeLaunchContribution({ dataDir, id, contribution } = {}) {
  if (!validId(id)) throw new Error('无效的插件标识');
  const cleaned = cleanContribution(contribution);
  const all = readAll(dataDir);
  if (cleaned) all[id] = cleaned;
  else delete all[id];
  writeAll(dataDir, all);
}

export function removeLaunchContribution({ dataDir, id } = {}) {
  if (!validId(id)) return;
  const all = readAll(dataDir);
  if (Object.hasOwn(all, id)) {
    delete all[id];
    writeAll(dataDir, all);
  }
}
