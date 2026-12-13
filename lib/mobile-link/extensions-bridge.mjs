import {
  closeSync,
  existsSync,
  fstatSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  statSync
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { isInsideRoot, realpathCanonical } from './file-bridge.mjs';

const DEFAULT_CACHE_TTL_MS = 10_000;
const MAX_JSON_FILE_BYTES = 128 * 1024;
const MAX_FRONTMATTER_READ_BYTES = 16 * 1024;
const MAX_DESCRIPTION_CHARS = 200;
const MAX_DIR_ENTRIES = 200;
const MAX_TOTAL_ITEMS = 500;

const KIND_ORDER = Object.freeze({ skill: 0, mcp: 1, plugin: 2, agent: 3 });
const SCOPE_ORDER = Object.freeze({ project: 0, local: 1, user: 2, plugin: 3 });
const FORBIDDEN_SERVER_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SECRET_VALUE_RE = /(?:sk-[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._-]{16,}|-----BEGIN\s+[A-Z ]*PRIVATE\s+KEY-----)/i;

function sanitizeDescription(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || SECRET_VALUE_RE.test(cleaned)) return '';
  return cleaned.length <= MAX_DESCRIPTION_CHARS
    ? cleaned
    : `${cleaned.slice(0, MAX_DESCRIPTION_CHARS - 1)}…`;
}

function readSmallTextFile(filePath, maxBytes = MAX_JSON_FILE_BYTES) {
  let fd;
  try {
    fd = openSync(filePath, 'r');
    const st = fstatSync(fd);
    if (!st.isFile() || st.size <= 0 || st.size > maxBytes) return null;
    return readFileSync(fd, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
}

function readHeadText(filePath, maxBytes = MAX_FRONTMATTER_READ_BYTES) {
  let fd;
  try {
    fd = openSync(filePath, 'r');
    const st = fstatSync(fd);
    if (!st.isFile() || st.size <= 0) return null;
    const len = Math.min(st.size, maxBytes);
    const buf = Buffer.allocUnsafe(len);
    const bytesRead = readSync(fd, buf, 0, len, 0);
    return buf.subarray(0, bytesRead).toString('utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
}

function readSmallJson(filePath) {
  const text = readSmallTextFile(filePath, MAX_JSON_FILE_BYTES);
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function unquoteYamlScalar(raw) {
  const s = String(raw || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

export function parseMarkdownFrontmatter(text) {
  const raw = String(text || '');
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
  if (!match) return { name: '', description: '' };

  const lines = match[1].split(/\r?\n/);
  let name = '';
  let description = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const kv = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    let val = kv[2].trim();

    if (val === '>' || val === '>-' || val === '|' || val === '|-') {
      const blockLines = [];
      let j = i + 1;
      while (j < lines.length && (/^[ \t]+/.test(lines[j]) || lines[j].trim() === '')) {
        blockLines.push(lines[j].trim());
        j++;
      }
      val = blockLines.filter(Boolean).join(' ').trim();
      i = j - 1;
    } else {
      val = unquoteYamlScalar(val);
    }

    if (key === 'name' && !name) name = val;
    else if (key === 'description' && !description) description = val;
  }

  return {
    name: name.trim(),
    description: sanitizeDescription(description)
  };
}

function readFirstHeadingOrLine(text) {
  const lines = String(text || '').replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      return sanitizeDescription(line.replace(/^#+\s*/, ''));
    }
    return sanitizeDescription(line);
  }
  return '';
}

function listDirSafe(dirPath) {
  if (!dirPath || !existsSync(dirPath)) return [];
  try {
    return readdirSync(dirPath, { withFileTypes: true }).slice(0, MAX_DIR_ENTRIES);
  } catch {
    return [];
  }
}

/**
 * Extract ONLY non-secret metadata from an MCP config JSON file.
 * Strictly never reads or exposes `env`, `headers`, `args`, `command`, or `url`.
 */
function scanMcpConfigFile(filePath, { scope, project = '', prefix = '', out = [] } = {}) {
  const json = readSmallJson(filePath);
  if (!json) return;
  const servers = json.mcpServers;
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) return;

  for (const serverName of Object.keys(servers)) {
    if (!serverName || FORBIDDEN_SERVER_KEYS.has(serverName)) continue;
    const entry = servers[serverName];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;

    const cleanName = prefix ? `${prefix}/${serverName}` : serverName;
    const enabled = entry.disabled === true || entry.enabled === false ? false : true;
    const desc = typeof entry.description === 'string'
      ? sanitizeDescription(entry.description)
      : (prefix ? `Plugin: ${prefix}` : '');

    const item = {
      kind: 'mcp',
      scope,
      name: cleanName
    };
    if (desc) item.description = desc;
    if (project) item.project = project;
    if (!enabled) item.enabled = false;
    out.push(item);
  }
}

function scanSkillsDirectory(dirPath, { scope, project = '', prefix = '', out = [] } = {}) {
  const entries = listDirSafe(dirPath);
  for (const d of entries) {
    if (!d.name || d.name.startsWith('.')) continue;
    const full = join(dirPath, d.name);
    let isDir = d.isDirectory();
    let isFile = d.isFile();
    if (d.isSymbolicLink()) {
      try {
        const st = statSync(full);
        isDir = st.isDirectory();
        isFile = st.isFile();
      } catch {
        continue;
      }
    }

    if (isDir) {
      const skillMd = join(full, 'SKILL.md');
      if (!existsSync(skillMd)) continue;
      const head = readHeadText(skillMd);
      if (head === null) continue;
      const fm = parseMarkdownFrontmatter(head);
      const rawName = fm.name || d.name;
      const name = prefix && !rawName.startsWith(`${prefix}/`) ? `${prefix}/${rawName}` : rawName;
      const description = fm.description || readFirstHeadingOrLine(head);
      const item = { kind: 'skill', scope, name };
      if (description) item.description = description;
      if (project) item.project = project;
      out.push(item);
    } else if (isFile && extname(d.name).toLowerCase() === '.md' && d.name.toLowerCase() !== 'readme.md') {
      const head = readHeadText(full);
      if (head === null) continue;
      const fm = parseMarkdownFrontmatter(head);
      const fallbackName = basename(d.name, extname(d.name));
      const rawName = fm.name || fallbackName;
      const name = prefix && !rawName.startsWith(`${prefix}/`) ? `${prefix}/${rawName}` : rawName;
      const description = fm.description || readFirstHeadingOrLine(head);
      const item = { kind: 'skill', scope, name };
      if (description) item.description = description;
      if (project) item.project = project;
      out.push(item);
    }
  }
}

function scanAgentsDirectory(dirPath, { scope, project = '', out = [] } = {}) {
  const entries = listDirSafe(dirPath);
  for (const d of entries) {
    if (!d.name || d.name.startsWith('.')) continue;
    const full = join(dirPath, d.name);
    let isFile = d.isFile();
    if (d.isSymbolicLink()) {
      try {
        isFile = statSync(full).isFile();
      } catch {
        continue;
      }
    }
    if (!isFile || extname(d.name).toLowerCase() !== '.md' || d.name.toLowerCase() === 'readme.md') continue;
    const head = readHeadText(full);
    if (head === null) continue;
    const fm = parseMarkdownFrontmatter(head);
    const name = fm.name || basename(d.name, extname(d.name));
    if (!name) continue;
    const description = fm.description || readFirstHeadingOrLine(head);
    const item = { kind: 'agent', scope, name };
    if (description) item.description = description;
    if (project) item.project = project;
    out.push(item);
  }
}

function scanPluginsDirectory(pluginsDir, { out = [] } = {}) {
  const entries = listDirSafe(pluginsDir);
  for (const d of entries) {
    if (!d.name || d.name.startsWith('.')) continue;
    const full = join(pluginsDir, d.name);
    let isDir = d.isDirectory();
    if (d.isSymbolicLink()) {
      try {
        isDir = statSync(full).isDirectory();
      } catch {
        continue;
      }
    }
    if (!isDir) continue;

    const manifest = readSmallJson(join(full, 'plugin.json')) || readSmallJson(join(full, 'package.json'));
    const pluginId = String(manifest?.name || d.name).trim() || d.name;
    const displayName = String(manifest?.displayName || pluginId).trim();
    const description = sanitizeDescription(manifest?.description || '');
    const enabled = manifest?.enabled === false || manifest?.disabled === true ? false : true;

    const item = { kind: 'plugin', scope: 'user', name: displayName };
    if (description) item.description = description;
    if (!enabled) item.enabled = false;
    out.push(item);

    // Also scan MCP servers & skills bundled by this plugin
    scanMcpConfigFile(join(full, 'mcp_config.json'), { scope: 'plugin', prefix: d.name, out });
    scanSkillsDirectory(join(full, 'skills'), { scope: 'plugin', prefix: d.name, out });
  }
}

function scanInstalledModulesDirectory(dataDir, { out = [] } = {}) {
  if (!dataDir) return;
  const modulesDir = join(dataDir, 'modules');
  const entries = listDirSafe(modulesDir);
  for (const d of entries) {
    if (!d.name || d.name.startsWith('.')) continue;
    const modDir = join(modulesDir, d.name);
    let isDir = d.isDirectory();
    if (d.isSymbolicLink()) {
      try {
        isDir = statSync(modDir).isDirectory();
      } catch {
        continue;
      }
    }
    if (!isDir) continue;
    const manifest = readSmallJson(join(modDir, 'module.json'));
    if (!manifest) continue;
    const id = String(manifest.id || d.name).trim();
    const title = String(manifest.name || manifest.title || id).trim();
    const description = sanitizeDescription(manifest.description || '');
    const item = { kind: 'plugin', scope: 'plugin', name: title || id };
    if (description) item.description = description;
    out.push(item);
  }
}

function deduplicateAndSortExtensions(rawItems) {
  const byKey = new Map();
  for (const item of rawItems) {
    if (!item || !item.kind || !item.name) continue;
    const key = `${item.kind}\0${item.scope || 'user'}\0${item.project || ''}\0${item.name.toLowerCase()}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, item);
      continue;
    }
    if (!existing.description && item.description) existing.description = item.description;
    if (item.enabled === false) existing.enabled = false;
  }

  return [...byKey.values()]
    .sort((a, b) => {
      const kd = (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9);
      if (kd !== 0) return kd;
      const sd = (SCOPE_ORDER[a.scope] ?? 9) - (SCOPE_ORDER[b.scope] ?? 9);
      if (sd !== 0) return sd;
      const pd = String(a.project || '').localeCompare(String(b.project || ''));
      if (pd !== 0) return pd;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    })
    .slice(0, MAX_TOTAL_ITEMS);
}

export function createExtensionsBridge({
  ctx = {},
  getLocalProjects = () => [],
  homeDir = '',
  appDir = '',
  configDir = '',
  dataDir = '',
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  now = () => Date.now(),
  platform = process.platform
} = {}) {
  const effectiveHome = homeDir || ctx.home || homedir();
  const effectiveAppDir = appDir || ctx.appDir || join(effectiveHome, '.gemini', 'antigravity');
  const effectiveConfigDir = configDir || join(dirname(effectiveAppDir), 'config');
  const effectiveDataDir = dataDir || ctx.dataDir || '';

  let cached = null; // { sig, at, items }

  function resolveValidLocalProjectRoot(projPath) {
    const raw = String(projPath || '').trim();
    if (!raw || !isAbsolute(raw) || !existsSync(raw)) return '';
    try {
      const real = realpathCanonical(raw);
      if (dirname(real) === real) return '';
      if (!statSync(real).isDirectory()) return '';
      return real;
    } catch {
      return '';
    }
  }

  function list() {
    const rawProjects = typeof getLocalProjects === 'function' ? (getLocalProjects() || []) : [];
    const localProjects = [];
    const seenRoots = new Set();
    for (const p of rawProjects) {
      if (!p || p.sshHost || p.remoteHost) continue;
      const id = String(p.id || p.projectId || '').trim();
      const root = resolveValidLocalProjectRoot(p.path);
      if (!id || !root || seenRoots.has(root)) continue;
      seenRoots.add(root);
      localProjects.push({ id, root });
    }

    const sig = localProjects.map(p => `${p.id}=${p.root}`).sort().join('\n');
    const ts = now();
    if (cached && cached.sig === sig && (ts - cached.at) < cacheTtlMs) {
      return { items: cached.items.map(it => ({ ...it })) };
    }

    const collected = [];

    // 1. User-level MCP configs (strictly no env/headers/args/url/command)
    scanMcpConfigFile(join(effectiveConfigDir, 'mcp_config.json'), { scope: 'user', out: collected });
    if (resolve(effectiveAppDir) !== resolve(effectiveConfigDir)) {
      scanMcpConfigFile(join(effectiveAppDir, 'mcp_config.json'), { scope: 'user', out: collected });
    }

    // 2. User-level & builtin skills
    scanSkillsDirectory(join(effectiveAppDir, 'skills'), { scope: 'user', out: collected });
    scanSkillsDirectory(join(effectiveHome, '.agents', 'skills'), { scope: 'user', out: collected });
    scanSkillsDirectory(join(effectiveHome, '.gemini', 'skills'), { scope: 'user', out: collected });
    scanSkillsDirectory(join(effectiveHome, '.claude', 'skills'), { scope: 'user', out: collected });
    scanSkillsDirectory(join(effectiveAppDir, 'builtin', 'skills'), { scope: 'plugin', out: collected });

    // 3. Plugins (+ plugin-bundled MCP servers & skills) and installed optional modules
    scanPluginsDirectory(join(effectiveConfigDir, 'plugins'), { out: collected });
    scanInstalledModulesDirectory(effectiveDataDir, { out: collected });

    // 4. User-level custom agents
    scanAgentsDirectory(join(effectiveAppDir, 'agents'), { scope: 'user', out: collected });
    scanAgentsDirectory(join(effectiveHome, '.agents', 'agents'), { scope: 'user', out: collected });
    scanAgentsDirectory(join(effectiveHome, '.claude', 'agents'), { scope: 'user', out: collected });

    // 5. Project-level skills, MCP configs, and agents
    for (const proj of localProjects) {
      for (const rel of ['.agents/skills', '.gemini/skills', '.claude/skills']) {
        const sub = join(proj.root, rel);
        if (existsSync(sub) && isInsideRoot(proj.root, resolve(sub), platform)) {
          scanSkillsDirectory(sub, { scope: 'project', project: proj.id, out: collected });
        }
      }
      for (const rel of ['.mcp.json', '.gemini/mcp_config.json']) {
        const cfg = join(proj.root, rel);
        if (existsSync(cfg) && isInsideRoot(proj.root, resolve(cfg), platform)) {
          scanMcpConfigFile(cfg, { scope: 'project', project: proj.id, out: collected });
        }
      }
      for (const rel of ['.agents/agents', '.gemini/agents', '.claude/agents']) {
        const sub = join(proj.root, rel);
        if (existsSync(sub) && isInsideRoot(proj.root, resolve(sub), platform)) {
          scanAgentsDirectory(sub, { scope: 'project', project: proj.id, out: collected });
        }
      }
    }

    const items = deduplicateAndSortExtensions(collected);
    cached = { sig, at: ts, items };
    return { items: items.map(it => ({ ...it })) };
  }

  function clearCache() {
    cached = null;
  }

  return {
    list,
    clearCache,
    dispose: clearCache
  };
}
