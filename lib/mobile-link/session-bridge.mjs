import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createExtensionsBridge } from './extensions-bridge.mjs';
import { createFileBridge } from './file-bridge.mjs';
import {
  LINK_ERRORS,
  LINK_EVENTS,
  LINK_LIMITS,
  LinkRemoteError,
  LinkSessionSlimmer,
  deepEqual,
  linkDigest
} from './link-peer.mjs';

export { LINK_ERRORS, LINK_EVENTS, LinkRemoteError, LinkRemoteError as LinkRpcError };

export const MAX_OUTPUT_CHARS = LINK_LIMITS.output;
export const MAX_SESSIONS = 300;
const MAX_SUGGESTIONS = 4;
const MAX_SUGGESTION_LEN = 80;
const TAKEN_IDEMPOTENCY_LIMIT = 200;
const DEFAULT_STATE_THROTTLE_MS = 150;
const DEFAULT_SESSION_POLL_MS = 250;
const DEFAULT_AWAY_POLL_MS = 3000;
const DEFAULT_OUTPUT_WATCH_MS = 500;
const DEFAULT_STATE_POLL_MS = 1500;
const DEFAULT_MAX_IN_FLIGHT = 2;
const QUOTA_CACHE_TTL_MS = 60_000;
const QUOTA_INITIAL_WAIT_MS = 1500;
const SUBAGENT_MAX_COUNT = 8;
const SUBAGENT_MAX_STEPS = 80;
const SUBAGENT_CHILD_OUTPUT_MAX_CHARS = 8 * 1024;
const SUBAGENT_CHILD_TEXT_MAX_CHARS = 16 * 1024;
const SUBAGENT_PROMPT_MAX_CHARS = 8 * 1024;
const SUBAGENT_RESULT_MAX_CHARS = 16 * 1024;
const SUBAGENT_DIFF_MAX_LINES = 200;
const SUBAGENT_DIFF_LINE_MAX_CHARS = 512;
const SUBAGENT_ACTIVE_POLL_MS = 2500;
const SUBAGENT_IDLE_POLL_MS = 15_000;
const SUBAGENT_INITIAL_WAIT_MS = 2500;

const PHONE_REMINDER_OPEN = '<system-reminder>';
const PHONE_REMINDER_CLOSE = '</system-reminder>';
export const MOBILE_STYLE_REMINDER =
  `${PHONE_REMINDER_OPEN}The user is reading on a phone screen via BaoCode Mobile. ` +
  'Keep replies concise, direct, and easy to scan in narrow chat bubbles; prefer plain text and short lists over wide tables or verbose boilerplate.' +
  `${PHONE_REMINDER_CLOSE}`;

const PHONE_REMINDER_STRIP_RE = /<system-reminder>\s*The user is reading on a phone screen via BaoCode Mobile\.[\s\S]*?<\/system-reminder>/gi;
const SYSTEM_MESSAGE_ENVELOPE_BLOCK_RE = /(?:The following is a <SYSTEM_MESSAGE>[^\n]*\r?\n+)?<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi;
const UNQUOTED_FILE_REF_RE = /^[A-Za-z0-9_./\\:~+\-]+$/;
const TRAILING_FILE_REF_PUNCT_RE = /[.:]$/;
const NO_PROJECT_NAME_RE = /^(?:outside\s+of\s+project|not\s+in\s+project|no\s+project|不属于任何项目|无项目|未归类项目)$/i;
const SWARM_TOOL_NAMES = new Set(['swarm', 'swarm_wait', 'read_board', 'post_message']);
const HIDDEN_HELPER_TOOL_NAMES = new Set(['update_focus']);

const UNSUPPORTED_METHODS = new Set([
  // Bots
  'saveBot',
  'botAvatar',
  'deleteBot',
  'clearBotChat',
  'botMemory',
  'setBotMemory',
  'setBotSelf',
  // Groups
  'saveGroup',
  'deleteGroup',
  'openGroup',
  'earlierGroup',
  'closeGroup',
  'sendGroup',
  'groupImage',
  // Remote screen
  'screenStream',
  'screenStatus',
  'screenClipboardRead',
  'screenClipboardWrite',
  'screenListModes',
  'screenSetResolution'
]);

const VALID_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const VALID_TOOL_KINDS = new Set([
  'read', 'grep', 'listDir', 'search', 'edit', 'command', 'web',
  'agent', 'mcp', 'todo', 'message', 'question', 'goal', 'browser', 'image', 'other'
]);
const VALID_TOOL_STATUSES = new Set(['running', 'succeeded', 'failed', 'denied']);
const VALID_COMMAND_STATUSES = new Set(['running', 'succeeded', 'failed']);
const VALID_NOTICE_KINDS = new Set(['compaction', 'retry', 'error', 'info', 'warning', 'command']);
const VALID_PLAN_STATUSES = new Set(['drafting', 'awaiting', 'approved', 'sentBack']);
const VALID_APPROVAL_DECISIONS = new Set(['allowOnce', 'allowAlways', 'deny', 'allow', 'allowSession']);

const WINDOWS_DRIVE_RE = /^[A-Za-z]:[\\/]/;
const WINDOWS_LEADING_SLASH_RE = /^\/[A-Za-z]:(?:\/|$)/;
const CODE_FENCE_RE = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/;
const LIST_MARKER_RE = /^(?:[-*•]|\d+[.)])[ \t]+/;

// --- Utility helpers ---------------------------------------------------------

function toMs(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw <= 0) return undefined;
    return raw >= 1e9 && raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const n = Number(raw);
    if (Number.isFinite(n)) return toMs(n);
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (raw && typeof raw === 'object') {
    const sec = Number(raw.seconds ?? raw.sec);
    const nano = Number(raw.nanos ?? raw.nano ?? 0);
    if (Number.isFinite(sec) && (sec > 0 || (Number.isFinite(nano) && nano > 0))) {
      return Math.round(sec * 1000 + (Number.isFinite(nano) ? nano / 1e6 : 0));
    }
  }
  return undefined;
}

function firstValidMs(...values) {
  for (const value of values) {
    const ms = toMs(value);
    if (ms !== undefined) return ms;
  }
  return undefined;
}

function truncateHead(text, limit = MAX_OUTPUT_CHARS) {
  if (typeof text !== 'string') return undefined;
  return text.length <= limit ? text : `${text.slice(0, limit)}\n…`;
}

function truncateTail(text, limit = MAX_OUTPUT_CHARS) {
  const str = typeof text === 'string' ? text : '';
  return str.length <= limit ? str : `…\n${str.slice(str.length - limit)}`;
}

function normalizePosixPath(p) {
  const raw = String(p || '').replace(/\\/g, '/');
  if (!raw) return '/';
  const isAbs = raw.startsWith('/');
  const parts = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (parts.length > 0 && parts[parts.length - 1] !== '..') parts.pop();
      else if (!isAbs) parts.push('..');
    } else {
      parts.push(seg);
    }
  }
  const joined = parts.join('/');
  return isAbs ? `/${joined}` : (joined || '.');
}

export function parseFolderUriPath(uri, { isRemote = false } = {}) {
  const raw = String(uri || '').trim();
  if (!raw) return '';
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) {
    return isRemote && !WINDOWS_DRIVE_RE.test(raw) ? normalizePosixPath(raw) : raw;
  }
  const isFileUri = /^file:\/\//i.test(raw);
  if (isFileUri && !isRemote) {
    try {
      return fileURLToPath(raw);
    } catch {
      // Fallback manual URL decode below
    }
  }
  try {
    const u = new URL(raw);
    const pathname = decodeURIComponent(u.pathname || '');
    if (WINDOWS_LEADING_SLASH_RE.test(pathname)) {
      const win = pathname.slice(1).replace(/\//g, '\\');
      return win.length === 2 ? `${win}\\` : win;
    }
    return normalizePosixPath(pathname);
  } catch {
    return isFileUri ? raw.replace(/^file:\/\//i, '') : raw;
  }
}

export function resolveRemoteHost(win = {}, sshMetaMap = new Map()) {
  const rawHost = typeof win.sshHost === 'string' ? win.sshHost.trim() : '';
  const sshKind = typeof win.sshKind === 'string' ? win.sshKind.trim().toLowerCase() : '';
  if (!rawHost && sshKind !== 'ssh' && sshKind !== 'wsl') return '';
  if (rawHost.startsWith('wsl+')) return rawHost;
  const meta = sshMetaMap?.get?.(rawHost) || null;
  const isWsl = Boolean(
    sshKind === 'wsl'
    || meta?.wsl === true
    || meta?.source === 'wsl'
    || /^wsl[:/]/i.test(rawHost)
  );
  if (isWsl) {
    const distro = String(meta?.distro || meta?.wslDistro || rawHost.replace(/^wsl[:/+]/i, '') || 'default').trim();
    return `wsl+${distro}`;
  }
  return rawHost || 'ssh';
}

export function formatProjectId(remoteHost, projectPath) {
  const cleanHost = String(remoteHost || '').trim();
  const cleanPath = String(projectPath || '').trim();
  if (!cleanHost) return cleanPath;
  if (!cleanPath) return `ssh://${cleanHost}/`;
  if (WINDOWS_DRIVE_RE.test(cleanPath)) {
    const slashed = cleanPath.replace(/\\/g, '/').replace(/\/+$/, '');
    return `ssh://${cleanHost}/${slashed}`;
  }
  const posix = normalizePosixPath(cleanPath);
  return `ssh://${cleanHost}${posix.startsWith('/') ? posix : `/${posix}`}`;
}

export function injectPhoneStyleReminder(text) {
  const clean = String(text || '').trim();
  if (!clean) return MOBILE_STYLE_REMINDER;
  if (clean.includes('via BaoCode Mobile.')) return clean;
  return `${clean}\n\n${MOBILE_STYLE_REMINDER}`;
}

export function stripPhoneStyleReminder(text) {
  const raw = String(text || '');
  if (!raw) return '';
  return raw.replace(PHONE_REMINDER_STRIP_RE, '').replace(/\n{3,}/g, '\n\n').trim();
}

export function isChineseLocale(ctx = null) {
  const cfgLang = typeof ctx?.settings?.get === 'function'
    ? String(ctx.settings.get()?.language || '').trim()
    : (typeof ctx?.language === 'string' ? ctx.language.trim() : '');
  if (cfgLang) return /^zh\b/i.test(cfgLang);
  const envLang = String(process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '').trim();
  if (envLang && envLang !== 'C' && envLang !== 'POSIX') return /^zh\b/i.test(envLang);
  try {
    const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale || '';
    if (intlLocale) return /^zh\b/i.test(intlLocale);
  } catch {}
  return false;
}

export function getNoProjectLabel(ctx = null) {
  return isChineseLocale(ctx) ? '桌面' : 'Desktop';
}

function isNoProjectMeta({ id = '', name = '' } = {}) {
  const cleanId = String(id || '').trim().toLowerCase();
  if (cleanId === 'outside-of-project' || cleanId === 'standalone') return true;
  const cleanName = String(name || '').trim();
  return Boolean(cleanName && NO_PROJECT_NAME_RE.test(cleanName));
}

export function isInternalSystemEnvelopeText(raw) {
  const text = String(raw || '').trim();
  if (!text) return false;
  if (/<SYSTEM_MESSAGE>/i.test(text)) return true;
  if (/^The following is a <SYSTEM_MESSAGE>/i.test(text)) return true;
  if (/^\[Message\]\s+timestamp=/i.test(text)) return true;
  if (/^\[board\]\s+the latest message is\b/i.test(text)) return true;
  if (/^\[swarm\]\s+new board message\b/i.test(text)) return true;
  if (/^Task id\s+"[^"]+"\s+finished with result:/i.test(text)) return true;
  if (/^(?:Stop|SubagentStop|SessionStart|PreToolUse|PostToolUse|UserPromptSubmit)\s+hook\b/i.test(text)) return true;
  if (/^(?:Hook\b|<system-reminder>)/i.test(text)) return true;
  return false;
}

function stripInternalSystemEnvelopes(raw) {
  const text = String(raw || '');
  if (!text) return '';
  const stripped = text.replace(SYSTEM_MESSAGE_ENVELOPE_BLOCK_RE, '').trim();
  if (!stripped || isInternalSystemEnvelopeText(stripped)) return '';
  return stripped;
}

function formatFileReference(rawPath) {
  const p = String(rawPath || '').trim();
  if (!p) return '';
  return UNQUOTED_FILE_REF_RE.test(p) && !TRAILING_FILE_REF_PUNCT_RE.test(p)
    ? `@${p}`
    : `@"${p}"`;
}

function normalizeComparablePath(p) {
  return String(p || '').trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/').replace(/\/+$/, '');
}

function textAlreadyContainsFileRef(text, targetPath) {
  const normTarget = normalizeComparablePath(targetPath);
  if (!normTarget) return true;
  if (text.includes(`@${targetPath}`) || text.includes(`@"${targetPath}"`) || text.includes(`@[${targetPath}]`)) {
    return true;
  }
  const refRe = /@(?:"([^"]+)"|\[([^\]]+)\]|([^\s@\[\]]+))/g;
  let m;
  while ((m = refRe.exec(text)) !== null) {
    const candidate = normalizeComparablePath(m[1] || m[2] || m[3] || '');
    if (!candidate) continue;
    if (candidate === normTarget) return true;
    if (normTarget.endsWith(`/${candidate}`)) return true;
  }
  return false;
}

export function normalizeUserFileRefs(rawText, mentions = []) {
  let text = String(rawText || '');

  // 1. Collapse duplicate adjacent `@path@[/path]` or `@"path"@[/path]` artifacts
  text = text.replace(/@(?:"([^"]+)"|([^\s@\[\]]+))\s*@\[([^\]]+)\](?!\()/g, (full, quoted, bare, bracketed) => {
    const left = normalizeComparablePath(quoted || bare || '');
    const right = normalizeComparablePath(bracketed || '');
    if (left && right && (left === right || right.endsWith(`/${left}`) || left.endsWith(`/${right}`))) {
      return formatFileReference(bracketed.trim());
    }
    return full;
  });

  // 2. Convert standalone Antigravity `@[path]` file tokens (not markdown links `@[label](url)`) to clickable `@path` / `@"path"`
  text = text.replace(/@\[([^\]]+)\](?!\()/g, (full, inner) => {
    const trimmed = String(inner || '').trim();
    if (!trimmed || (!trimmed.includes('/') && !trimmed.includes('\\') && !/\.[A-Za-z0-9]{1,10}$/.test(trimmed))) {
      return full;
    }
    return formatFileReference(trimmed);
  });

  // 3. Re-attach any mention that was stored solely as a ContextScopeItem chunk (never duplicating existing refs)
  const rawMentions = Array.isArray(mentions) ? mentions : [];
  const missingRefs = [];
  const seen = new Set();
  for (const m of rawMentions) {
    const rawPath = typeof m === 'string'
      ? m.trim()
      : String(m?.path || (m?.uri ? parseFolderUriPath(m.uri) : '') || '').trim();
    if (!rawPath) continue;
    const key = normalizeComparablePath(rawPath);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!textAlreadyContainsFileRef(text, rawPath)) {
      missingRefs.push(formatFileReference(rawPath));
    }
  }
  if (missingRefs.length) {
    const prefix = missingRefs.join(' ');
    text = text.trim() ? `${prefix} ${text.trim()}` : prefix;
  }
  return text.trim();
}

function dedupeMentionPaths(mentions) {
  if (!Array.isArray(mentions)) return [];
  const out = [];
  const seen = new Set();
  for (const m of mentions) {
    if (typeof m !== 'string') continue;
    const trimmed = m.trim();
    if (!trimmed) continue;
    const key = normalizeComparablePath(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

// --- Reply suggestions ([next-button:TEXT]) extraction -----------------------

function scanNextButtonToken(line, start) {
  if (start > 0 && line[start - 1] === '`') return null;
  const prefix = '[next-button';
  if (!line.startsWith(prefix, start)) return null;
  const colonIdx = start + prefix.length;
  if (colonIdx >= line.length) return null;
  const colon = line[colonIdx];
  if (colon !== ':' && colon !== '：') return null;

  let i = colonIdx + 1;
  let depth = 1;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '\n' || ch === '\r') return null;
    if (ch === '`') {
      let ticks = 0;
      while (i + ticks < line.length && line[i + ticks] === '`') ticks++;
      const closeAt = line.indexOf('`'.repeat(ticks), i + ticks);
      if (closeAt >= 0) {
        i = closeAt + ticks;
        continue;
      }
      i += ticks;
      continue;
    }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        return {
          content: line.slice(colonIdx + 1, i),
          end: i + 1,
          closed: true
        };
      }
    }
    i++;
  }
  return {
    content: line.slice(colonIdx + 1),
    end: line.length,
    closed: false
  };
}

function parseButtonOnlyLine(line) {
  let rest = line.trim();
  if (!rest) return null;
  const items = [];
  let hasPartial = false;
  while (rest.length > 0) {
    rest = rest.replace(LIST_MARKER_RE, '');
    if (rest.startsWith('[next-button')) {
      const tok = scanNextButtonToken(rest, 0);
      if (!tok) return null;
      if (tok.closed) items.push(tok.content);
      else hasPartial = true;
      rest = rest.slice(tok.end).trimStart();
      continue;
    }
    if (/^\[[a-z-]*$/.test(rest) && '[next-button:'.startsWith(rest)) {
      hasPartial = true;
      break;
    }
    return null;
  }
  if (!items.length && !hasPartial) return null;
  return { items, hasPartial };
}

function pushSuggestion(target, raw) {
  if (target.length >= MAX_SUGGESTIONS) return;
  const clean = String(raw || '').trim();
  if (clean && clean.length <= MAX_SUGGESTION_LEN && !target.includes(clean)) {
    target.push(clean);
  }
}

export function extractReplySuggestions(rawText) {
  const input = String(rawText ?? '');
  if (!input) return { text: '', suggest: [] };

  const normalized = input.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  let fenceChar = null;
  let fenceLen = 0;

  const keptLines = [];
  let lastSuggestions = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const fenceMatch = CODE_FENCE_RE.exec(line);
    let insideFence = fenceChar !== null;
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const rest = fenceMatch[2] || '';
      const ch = marker[0];
      if (fenceChar === null) {
        if (!(ch === '`' && rest.includes('`'))) {
          fenceChar = ch;
          fenceLen = marker.length;
          insideFence = true;
        }
      } else if (ch === fenceChar && marker.length >= fenceLen && !rest.trim()) {
        fenceChar = null;
        fenceLen = 0;
        insideFence = true;
      }
    }

    if (!insideFence) {
      const parsed = parseButtonOnlyLine(line);
      if (parsed) {
        const block = [];
        for (const item of parsed.items) pushSuggestion(block, item);
        if (block.length) lastSuggestions = block;
        continue;
      }
      if (idx === lines.length - 1 && line.includes('[next-button')) {
        const firstIdx = line.indexOf('[next-button');
        const tailParsed = parseButtonOnlyLine(line.slice(firstIdx));
        if (tailParsed) {
          const block = [];
          for (const item of tailParsed.items) pushSuggestion(block, item);
          if (block.length) lastSuggestions = block;
          const prefix = line.slice(0, firstIdx).trimEnd();
          if (prefix) keptLines.push(prefix);
          continue;
        }
      }
    }
    keptLines.push(line);
  }

  let body = keptLines.join('\n');

  if (fenceChar === null && body.includes('<reply_suggestion>')) {
    const lower = body.toLowerCase();
    const closeTag = '</reply_suggestion>';
    const openTag = '<reply_suggestion>';
    let end = body.length;
    const chunks = [];
    while (end > 0) {
      let trimmedEnd = end;
      while (trimmedEnd > 0 && /\s/.test(body[trimmedEnd - 1])) trimmedEnd--;
      if (trimmedEnd < closeTag.length || lower.slice(trimmedEnd - closeTag.length, trimmedEnd) !== closeTag) break;
      const openIdx = lower.lastIndexOf(openTag, trimmedEnd - closeTag.length);
      if (openIdx < 0) break;
      const inner = body.slice(openIdx + openTag.length, trimmedEnd - closeTag.length);
      if (inner.toLowerCase().includes(closeTag)) break;
      chunks.push(inner);
      end = openIdx;
    }
    if (chunks.length) {
      chunks.reverse();
      const block = [];
      for (const inner of chunks) {
        for (const sub of inner.split('\n')) pushSuggestion(block, sub);
      }
      if (block.length && !lastSuggestions.length) lastSuggestions = block;
      body = body.slice(0, end);
    }
  }

  const cleaned = body.replace(/\n{3,}/g, '\n\n').trimEnd();
  return {
    text: cleaned,
    suggest: lastSuggestions
  };
}

// --- Step -> ChatCodec conversion --------------------------------------------

function normalizeImages(rawImages) {
  if (!Array.isArray(rawImages)) return [];
  const out = [];
  for (const img of rawImages) {
    if (!img || typeof img !== 'object') continue;
    const type = String(img.type || img.mimeType || img.mediaType || '').trim().toLowerCase();
    let data = typeof img.data === 'string'
      ? img.data
      : (typeof img.base64 === 'string'
        ? img.base64
        : (typeof img.inlineData === 'string' ? img.inlineData : ''));
    if (data.startsWith('data:')) {
      const comma = data.indexOf(',');
      if (comma > 0) data = data.slice(comma + 1);
    }
    if (!data || !VALID_IMAGE_TYPES.has(type)) continue;
    const entry = { data, type };
    if (typeof img.name === 'string' && img.name.trim()) entry.name = img.name.trim();
    if (Number.isInteger(img.n ?? img.number)) entry.n = Number(img.n ?? img.number);
    out.push(entry);
  }
  return out;
}

function normalizeUsage(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out = {};
  const input = Number(raw.in ?? raw.inputTokens ?? raw.promptTokens);
  const output = Number(raw.out ?? raw.outputTokens ?? raw.completionTokens);
  const speed = Number(raw.speed ?? raw.tokensPerSecond);
  const cost = Number(raw.cost ?? raw.costUsd);
  if (Number.isFinite(input) && input >= 0) out.in = Math.round(input);
  if (Number.isFinite(output) && output >= 0) out.out = Math.round(output);
  if (Number.isFinite(speed) && speed >= 0) out.speed = speed;
  if (Number.isFinite(cost) && cost >= 0) out.cost = cost;
  return Object.keys(out).length ? out : undefined;
}

function inferToolKind(name = '', explicitKind = '') {
  if (VALID_TOOL_KINDS.has(explicitKind)) return explicitKind;
  const lower = String(name || '').trim().toLowerCase();
  if (!lower) return 'other';
  if (lower.startsWith('mcp_') || lower.includes('mcp:') || lower === 'mcptool' || lower.includes('__')) return 'mcp';
  if (/(view_file|read_file|viewfile|view_file_outline|view_code_item|read_notebook|cat_file)/.test(lower)) return 'read';
  if (/(grep|ripgrep|search_in_files)/.test(lower)) return 'grep';
  if (/(list_dir|listdirectory|find_by_name|list_files|glob|^find$)/.test(lower)) return 'listDir';
  if (/(codebase_search|semantic_search|search_files)/.test(lower)) return 'search';
  if (/(write_to_file|write_file|replace_file|multi_replace|edit_file|apply_patch|patch_file|codeaction)/.test(lower)) return 'edit';
  if (/(run_command|runcommand|command_status|send_command_input|bash|shell|exec)/.test(lower)) return 'command';
  if (/(search_web|searchweb|web_search|read_url|fetch_url|web_fetch)/.test(lower)) return 'web';
  if (/(browser|puppeteer|playwright)/.test(lower)) return 'browser';
  if (/(generate_image|create_image|image_gen)/.test(lower)) return 'image';
  if (/(ask_question|askquestion|ask_user|clarify)/.test(lower)) return 'question';
  if (/(todo|update_steps|task_boundary|taskcreate|taskupdate)/.test(lower)) return 'todo';
  if (/(subagent|invoke_agent|invokesubagent|task_agent|spawn_agent)/.test(lower)) return 'agent';
  if (/(^send_message$|send_message)/.test(lower)) return 'message';
  if (/(goal)/.test(lower)) return 'goal';
  return 'other';
}

function clipOneLine(text, max = 48) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const first = (lines[0] || '').replace(/\s+/g, ' ').trim();
  if (!first) return '';
  return first.length <= max ? first : `${first.slice(0, max - 1)}…`;
}

function parseSwarmOutputJson(rawOutput) {
  const raw = String(rawOutput || '').trim();
  if (!raw) return null;
  const cleaned = raw.replace(/^(?:Created At:[^\n]*\n)?(?:Completed At:[^\n]*\n)?/i, '').trim();
  if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

function encodeSwarmToolItem(tc, { status, isZh = true } = {}) {
  const lower = String(tc.name || tc.tool || tc.toolName || '').trim().toLowerCase();
  if (!SWARM_TOOL_NAMES.has(lower)) return null;
  const args = parseToolArgs(tc.arguments || tc.args || tc.argumentsJson || tc.input);
  const rawOut = [tc.output, tc.result, tc.summary, tc.markdown].find(v => typeof v === 'string' && v.length > 0) || '';
  const parsed = parseSwarmOutputJson(rawOut);
  const isRunning = status === 'running';

  let label = isZh ? '蜂群协作' : 'Swarm';
  let target = lower;
  let detail = '';
  let output;

  if (lower === 'swarm_wait') {
    label = isZh ? '蜂群等待' : 'Swarm wait';
    const since = args.since != null && args.since !== '' ? `#${args.since}` : '';
    if (isRunning) {
      target = isZh ? (since ? `等待成员回复（${since} 后）…` : '等待成员回复…') : (since ? `Waiting after ${since}…` : 'Waiting for swarm…');
    } else {
      target = isZh ? (since ? `已唤醒（监听 ${since} 后）` : '已唤醒') : (since ? `Resumed after ${since}` : 'Resumed');
    }
  } else if (lower === 'read_board') {
    label = isZh ? '蜂群看板' : 'Swarm board';
    if (Array.isArray(parsed?.messages)) {
      const msgs = parsed.messages.filter(m => m && typeof m === 'object');
      const agents = [...new Set(msgs.map(m => String(m.agent || '').trim()).filter(Boolean))];
      if (msgs.length > 0) {
        const who = agents.length ? (isZh ? `（${agents.join('、')}）` : ` (${agents.join(', ')})`) : '';
        target = isZh ? `读取 ${msgs.length} 条看板消息${who}` : `Read ${msgs.length} board message${msgs.length > 1 ? 's' : ''}${who}`;
        output = truncateHead(msgs.map(m => {
          const seqTag = m.seq != null ? `#${m.seq} ` : '';
          const sender = m.agent ? `${m.agent}` : 'agent';
          return `[${seqTag}${sender}] ${clipOneLine(m.text, 120)}`;
        }).join('\n'), 4000);
      } else {
        const since = args.since != null ? `#${args.since}` : '';
        target = isZh ? (since ? `检查看板（${since} 后无新消息）` : '检查看板（无新消息）') : 'Checked board (no new messages)';
      }
    } else if (Array.isArray(args.seqs) && args.seqs.length) {
      const seqStr = args.seqs.map(s => `#${s}`).join(', ');
      target = isZh ? `查看看板消息 ${seqStr}` : `Read board ${seqStr}`;
    } else if (args.since != null && args.since !== '') {
      target = isZh ? `读取 #${args.since} 后看板消息` : `Read board after #${args.since}`;
    } else {
      target = isZh ? '读取看板消息' : 'Read swarm board';
    }
  } else if (lower === 'post_message') {
    label = isZh ? '蜂群播报' : 'Swarm post';
    const text = String(args.text || '').trim();
    const seq = parsed?.seq != null ? `#${parsed.seq}` : '';
    const mentionMatches = text.match(/^((?:@[a-zA-Z0-9_-]+\s*)+)/);
    const mentions = mentionMatches ? mentionMatches[1].trim().replace(/\s+/g, ' ') : '';
    const restText = mentionMatches ? text.slice(mentionMatches[0].length).trim() : text;
    const snippet = clipOneLine(restText, 44);
    const parts = [];
    if (seq) parts.push(seq);
    if (mentions) parts.push(isZh ? `→ ${mentions}` : `-> ${mentions}`);
    if (snippet) parts.push(snippet);
    target = parts.join(' ').trim() || (isZh ? '发送蜂群消息' : 'Post to swarm board');
    if (text) output = truncateHead(text, 4000);
  } else if (lower === 'swarm') {
    label = isZh ? '蜂群调度' : 'Swarm';
    const action = String(args.action || '').trim().toLowerCase();
    const memberName = String(args.name || parsed?.name || '').trim();
    if (action === 'add') {
      const countSuffix = Number(args.n) > 1 ? ` ×${Number(args.n)}` : '';
      target = isZh ? `派发成员 @${memberName || 'worker'}${countSuffix}` : `Spawn @${memberName || 'worker'}${countSuffix}`;
      detail = clipOneLine(args.brief, 56);
      if (args.brief) output = truncateHead(String(args.brief), 4000);
    } else if (action === 'status') {
      const members = Array.isArray(parsed?.members) ? parsed.members : [];
      target = isZh
        ? (members.length ? `查看蜂群状态（${members.length} 人）` : '查看蜂群状态')
        : (members.length ? `Swarm status (${members.length})` : 'Swarm status');
      if (members.length) {
        output = members.map(m => `@${m.name || 'worker'}: ${m.state || 'unknown'}`).join('\n');
      }
    } else if (action === 'title') {
      const titleText = clipOneLine(args.title || parsed?.title, 48);
      target = isZh ? `设置蜂群主题：${titleText || '…'}` : `Set swarm title: ${titleText || '…'}`;
    } else if (action === 'kill') {
      target = isZh ? `结束成员 @${memberName || 'worker'}` : `Stop @${memberName || 'worker'}`;
    } else if (action === 'model') {
      const targetModel = String(args.model || '').trim();
      target = isZh
        ? `切换 @${memberName || 'self'} 模型${targetModel ? `（${targetModel}）` : ''}`
        : `Switch @${memberName || 'self'} model${targetModel ? ` (${targetModel})` : ''}`;
    } else if (action === 'models') {
      target = isZh ? '查询可用模型' : 'List swarm models';
    } else {
      target = isZh ? `蜂群操作：${action || 'swarm'}` : `Swarm ${action || 'action'}`;
    }
  }

  const item = {
    t: 'tool',
    kind: 'other',
    target,
    label,
    tool: lower,
    status
  };
  if (detail && detail !== target) item.detail = detail;
  if (output) item.output = output;
  return item;
}

function normalizeToolStatus(rawStatus, { isError = false, denied = false, running = false } = {}) {
  if (denied) return 'denied';
  if (running) return 'running';
  if (isError) return 'failed';
  const s = String(rawStatus || '').trim().toLowerCase();
  if (VALID_TOOL_STATUSES.has(s)) return s;
  if (s === 'in_progress' || s === 'pending' || s === 'waiting' || s === 'active' || s === '1' || s.includes('running') || s.includes('waiting')) return 'running';
  if (s === 'error' || s === 'cancelled' || s === 'canceled' || s === '3' || s.includes('error') || s.includes('fail')) return 'failed';
  if (s === 'rejected' || s === 'blocked' || s === '4' || s.includes('denied') || s.includes('reject')) return 'denied';
  return 'succeeded';
}

function normalizeCommandStatus(rawStatus, { failed = false, running = false } = {}) {
  if (running) return 'running';
  if (failed) return 'failed';
  const s = String(rawStatus || '').trim().toLowerCase();
  if (VALID_COMMAND_STATUSES.has(s)) return s;
  if (s === 'in_progress' || s === 'pending' || s === 'active' || s === 'waiting' || s.includes('running')) return 'running';
  if (s === 'error' || s === 'denied' || s === 'cancelled' || s === 'canceled' || s.includes('error') || s.includes('fail')) return 'failed';
  return 'succeeded';
}

function normalizeSubagentStatus(rawStatus, { failed = false, running = false } = {}) {
  if (running === true) return 'running';
  if (failed === true) return 'failed';
  const s = String(rawStatus || '').trim().toLowerCase();
  if (
    s === 'running'
    || s === 'working'
    || s === 'active'
    || s === 'in_progress'
    || s === 'cascade_run_status_running'
    || s === '2'
  ) {
    return 'running';
  }
  if (
    s === 'failed'
    || s === 'error'
    || s === 'errored'
    || s === 'denied'
    || s === 'cancelled'
    || s === 'canceled'
    || s === 'cascade_run_status_error'
    || s === '4'
    || s === '6'
    || s === '7'
  ) {
    return 'failed';
  }
  // Never map swarm waiting/parked/idle/stopped/killed states to running or failed.
  return 'succeeded';
}

function normalizeComparableSnippet(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\s+/g, ' ')
    .replace(/(?:\.{3}|…)+$/g, '')
    .trim();
}

function isSubstantiallySameText(a, b) {
  const na = normalizeComparableSnippet(a);
  const nb = normalizeComparableSnippet(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const shorter = na.length <= nb.length ? na : nb;
  const longer = na.length <= nb.length ? nb : na;
  if (shorter.length < 24) return false;
  return longer.startsWith(shorter) || longer.endsWith(shorter);
}

function cleanSubagentPrompt(rawPrompt) {
  const raw = String(rawPrompt || '').trim();
  if (!raw) return '';
  let text = stripPhoneStyleReminder(raw);
  text = text.replace(SYSTEM_MESSAGE_ENVELOPE_BLOCK_RE, '').trim();
  if (!text) return '';
  return truncateHead(text, SUBAGENT_PROMPT_MAX_CHARS);
}

function clipSubagentChildItem(item, depth = 0) {
  if (!item || typeof item !== 'object' || item.t === 'live') return null;
  const out = { ...item };

  if (out.t === 'tool') {
    if (typeof out.output === 'string' && out.output.length > SUBAGENT_CHILD_OUTPUT_MAX_CHARS) {
      out.output = truncateHead(out.output, SUBAGENT_CHILD_OUTPUT_MAX_CHARS);
    }
    if (Array.isArray(out.results) && out.results.length > 50) {
      out.results = out.results.slice(0, 50);
    }
    return out;
  }

  if (out.t === 'terminal') {
    if (typeof out.output === 'string' && out.output.length > SUBAGENT_CHILD_OUTPUT_MAX_CHARS) {
      out.output = truncateTail(out.output, SUBAGENT_CHILD_OUTPUT_MAX_CHARS);
    }
    return out;
  }

  if (out.t === 'diff') {
    if (Array.isArray(out.lines)) {
      const clipped = out.lines.slice(0, SUBAGENT_DIFF_MAX_LINES).map(line => {
        if (!Array.isArray(line) || line.length < 3) return line;
        const txt = String(line[2] ?? '');
        return txt.length <= SUBAGENT_DIFF_LINE_MAX_CHARS
          ? line
          : [line[0], line[1], `${txt.slice(0, SUBAGENT_DIFF_LINE_MAX_CHARS)}…`];
      });
      out.lines = clipped;
    }
    return out;
  }

  if (out.t === 'thinking' || out.t === 'user' || out.t === 'notice') {
    if (typeof out.text === 'string' && out.text.length > SUBAGENT_CHILD_OUTPUT_MAX_CHARS) {
      out.text = truncateHead(out.text, SUBAGENT_CHILD_OUTPUT_MAX_CHARS);
    }
    return out;
  }

  if (out.t === 'text') {
    if (typeof out.text === 'string' && out.text.length > SUBAGENT_CHILD_TEXT_MAX_CHARS) {
      out.text = truncateHead(out.text, SUBAGENT_CHILD_TEXT_MAX_CHARS);
    }
    return out;
  }

  if (out.t === 'plan') {
    if (typeof out.text === 'string' && out.text.length > SUBAGENT_CHILD_OUTPUT_MAX_CHARS) {
      out.text = truncateHead(out.text, SUBAGENT_CHILD_OUTPUT_MAX_CHARS);
    }
    return out;
  }

  if (out.t === 'agent') {
    if (typeof out.prompt === 'string' && out.prompt.length > SUBAGENT_PROMPT_MAX_CHARS) {
      out.prompt = truncateHead(out.prompt, SUBAGENT_PROMPT_MAX_CHARS);
    }
    if (typeof out.result === 'string' && out.result.length > SUBAGENT_RESULT_MAX_CHARS) {
      out.result = truncateHead(out.result, SUBAGENT_RESULT_MAX_CHARS);
    }
    if (Array.isArray(out.children)) {
      if (depth >= 2) {
        delete out.children;
      } else {
        const nested = out.children
          .slice(-20)
          .map(child => clipSubagentChildItem(child, depth + 1))
          .filter(Boolean);
        if (nested.length) out.children = nested;
        else delete out.children;
      }
    }
    return out;
  }

  return out;
}

function inferSubagentLastTool(children) {
  if (!Array.isArray(children) || !children.length) return '';
  for (let i = children.length - 1; i >= 0; i--) {
    const it = children[i];
    if (!it || typeof it !== 'object') continue;
    if (it.t === 'tool') {
      const name = String(it.tool || it.label || it.target || '').trim();
      if (name) return clipOneLine(name, 60);
    } else if (it.t === 'terminal') {
      const cmd = String(it.command || '').trim();
      if (cmd) return clipOneLine(cmd.split(/\s+/)[0] || cmd, 60);
    } else if (it.t === 'diff') {
      const fn = String(it.fileName || '').trim();
      if (fn) return clipOneLine(`edit ${fn}`, 60);
    }
  }
  return '';
}

function buildSubagentDescription(sub) {
  const explicit = clipOneLine(sub.description, 80);
  if (explicit) return explicit;
  const name = String(sub.name || sub.memberName || '').trim().replace(/^@+/, '');
  const role = String(sub.role || '').trim();
  const title = clipOneLine(sub.title, 72);
  const label = name || role;
  const genericTitle = !title || /^subagent$/i.test(title) || /^untitled$/i.test(title);
  if (label && !genericTitle) {
    const lowerLabel = label.toLowerCase();
    const lowerTitle = title.toLowerCase();
    if (lowerTitle.includes(lowerLabel)) return title;
    return clipOneLine(`${label}: ${title}`, 80);
  }
  if (label) return clipOneLine(label, 80);
  if (title) return title;
  const typeName = String(sub.agentType || sub.typeName || '').trim();
  return clipOneLine(typeName || 'Subagent', 80);
}

export function buildAgentItemFromSubagent(sub, { isZh = true } = {}) {
  if (!sub || typeof sub !== 'object') return null;
  const id = String(sub.id || sub.conversationId || sub.cascadeId || '').trim();
  if (!id) return null;

  const status = normalizeSubagentStatus(sub.status, {
    running: sub.running === true,
    failed: sub.failed === true
  });
  const description = buildSubagentDescription(sub);
  const isSwarm = Boolean(sub.kind === 'swarm' || sub.isSwarm === true || sub.swarm === true);
  const rawAgentType = String(sub.agentType || sub.typeName || sub.role || '').trim();
  const agentType = rawAgentType || (isSwarm ? (isZh ? '蜂群成员' : 'Swarm') : '');

  let prompt = cleanSubagentPrompt(sub.prompt || sub.brief || '');

  const rawSteps = Array.isArray(sub.steps)
    ? sub.steps
    : (Array.isArray(sub.children) ? sub.children : []);
  const recentSteps = rawSteps.length > SUBAGENT_MAX_STEPS
    ? rawSteps.slice(rawSteps.length - SUBAGENT_MAX_STEPS)
    : rawSteps;
  const children = recentSteps.length
    ? stepsToChatItems(recentSteps, { includeLive: false, isZh })
      .map(it => clipSubagentChildItem(it, 0))
      .filter(Boolean)
    : [];

  // Deduplicate first user child when SubagentFeed will synthesize UserMessageItem(prompt) at top.
  if (prompt && children.length > 0 && children[0]?.t === 'user' && !(Array.isArray(children[0].images) && children[0].images.length)) {
    const firstUserText = String(children[0].text || '').trim();
    if (isSubstantiallySameText(prompt, firstUserText)) {
      if (firstUserText.length > prompt.length) {
        prompt = truncateHead(firstUserText, SUBAGENT_PROMPT_MAX_CHARS);
      }
      children.shift();
    }
  }

  let resultText = '';
  if (typeof sub.result === 'string' && sub.result.trim()) {
    const cleaned = extractReplySuggestions(sub.result.trim()).text.trim();
    if (cleaned) resultText = truncateHead(cleaned, SUBAGENT_RESULT_MAX_CHARS);
  }

  // Deduplicate trailing assistant text child when SubagentFeed will synthesize AssistantTextItem(result) at bottom.
  if (resultText && children.length > 0 && children[children.length - 1]?.t === 'text') {
    const lastText = String(children[children.length - 1].text || '').trim();
    if (isSubstantiallySameText(resultText, lastText)) {
      if (lastText.length > resultText.length) {
        resultText = truncateHead(lastText, SUBAGENT_RESULT_MAX_CHARS);
      }
      children.pop();
    }
  }

  const startedAt = firstValidMs(sub.startedAt, sub.startedAtMs, sub.createdAt, sub.createdAtMs);
  let duration;
  // Omit static duration while running so BaoCode ticks live from startedAt and linkDigest stays stable.
  if (status !== 'running') {
    const rawDuration = sub.durationMs ?? sub.duration;
    if (rawDuration !== undefined && rawDuration !== null && Number.isFinite(Number(rawDuration)) && Number(rawDuration) > 0) {
      duration = Math.round(Number(rawDuration));
    } else if (startedAt !== undefined) {
      const endMs = firstValidMs(
        sub.completedAt,
        sub.completedAtMs,
        sub.finishedAt,
        sub.finishedAtMs,
        sub.updatedAt,
        sub.updatedAtMs,
        sub.lastModifiedAtMs
      );
      if (endMs !== undefined && endMs > startedAt) {
        duration = Math.round(endMs - startedAt);
      }
    }
  }

  const rawRanBefore = sub.ranBeforeMs ?? sub.ranBefore;
  const ranBefore = rawRanBefore !== undefined && rawRanBefore !== null && Number.isFinite(Number(rawRanBefore)) && Number(rawRanBefore) > 0
    ? Math.round(Number(rawRanBefore))
    : undefined;

  const rawTokens = sub.tokens ?? sub.totalTokens;
  const tokens = rawTokens !== undefined && rawTokens !== null && Number.isFinite(Number(rawTokens)) && Number(rawTokens) > 0
    ? Math.round(Number(rawTokens))
    : undefined;

  const rawToolUses = sub.toolUses ?? sub.toolCount;
  let toolUses;
  if (rawToolUses !== undefined && rawToolUses !== null && Number.isFinite(Number(rawToolUses)) && Number(rawToolUses) >= 0) {
    const n = Math.round(Number(rawToolUses));
    if (n > 0) toolUses = n;
  } else if (children.length > 0) {
    const counted = children.filter(c => c.t === 'tool' || c.t === 'terminal' || c.t === 'diff' || c.t === 'agent').length;
    if (counted > 0) toolUses = counted;
  }

  const lastTool = clipOneLine(sub.lastTool, 60) || inferSubagentLastTool(children);
  const activity = clipOneLine(sub.activity, 120);
  const model = String(sub.model || sub.modelLabel || sub.modelId || '').trim();

  const item = {
    t: 'agent',
    description,
    id,
    status
  };
  if (agentType) item.agentType = agentType;
  if (prompt) item.prompt = prompt;
  if (tokens !== undefined) item.tokens = tokens;
  if (toolUses !== undefined) item.toolUses = toolUses;
  if (lastTool) item.lastTool = lastTool;
  if (activity) item.activity = activity;
  if (startedAt !== undefined) item.startedAt = startedAt;
  if (duration !== undefined) item.duration = duration;
  if (ranBefore !== undefined) item.ranBefore = ranBefore;
  if (model) item.model = model;
  if (children.length) item.children = children;
  if (resultText) item.result = resultText;
  if (sub.background === true) item.background = true;
  return item;
}

function extractSwarmAddHints(tc) {
  const args = parseToolArgs(tc.arguments || tc.args || tc.argumentsJson || tc.input);
  const action = String(args.action || '').trim().toLowerCase();
  const agentRef = tc.agentRef && typeof tc.agentRef === 'object' ? tc.agentRef : null;
  if (action !== 'add' && !agentRef?.conversationId) return null;
  const rawOut = [tc.output, tc.result, tc.summary, tc.markdown].find(v => typeof v === 'string' && v.length > 0) || '';
  const parsed = parseSwarmOutputJson(rawOut);

  const ids = [];
  const names = [];
  const pushId = v => {
    const s = String(v || '').trim();
    if (s && !ids.includes(s)) ids.push(s);
  };
  const pushName = v => {
    const s = String(v || '').trim().replace(/^@+/, '').toLowerCase();
    if (s && !names.includes(s)) names.push(s);
  };

  if (agentRef) {
    pushId(agentRef.conversationId || agentRef.conversation_id || agentRef.id);
    pushName(agentRef.title);
    pushName(agentRef.subtitle);
  }

  if (parsed && typeof parsed === 'object') {
    pushId(parsed.conversation_id || parsed.conversationId || parsed.cascadeId || parsed.id);
    pushName(parsed.name);
    if (parsed.member && typeof parsed.member === 'object') {
      pushId(parsed.member.conversation_id || parsed.member.conversationId || parsed.member.cascadeId || parsed.member.id);
      pushName(parsed.member.name);
    }
    for (const listKey of ['members', 'workers', 'added', 'agents']) {
      if (Array.isArray(parsed[listKey])) {
        for (const m of parsed[listKey]) {
          if (typeof m === 'string') {
            pushName(m);
          } else if (m && typeof m === 'object') {
            pushId(m.conversation_id || m.conversationId || m.cascadeId || m.id);
            pushName(m.name);
          }
        }
      }
    }
  }

  // Fallback parse conversation_id / UUID patterns in plain text swarm(add) output
  if (!ids.length && rawOut) {
    const cidRe = /(?:conversation_id|conversationId|cascadeId)["']?\s*[:=]\s*["']?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
    let m;
    while ((m = cidRe.exec(rawOut)) !== null) pushId(m[1]);
  }

  const baseName = String(args.name || '').trim().replace(/^@+/, '');
  const count = Number.isInteger(Number(args.n)) && Number(args.n) > 1
    ? Number(args.n)
    : (Array.isArray(args.tasks) && args.tasks.length > 0 ? args.tasks.length : 1);
  if (baseName) {
    if (count > 1) {
      for (let i = 1; i <= count; i++) pushName(`${baseName}-${i}`);
    }
    pushName(baseName);
  }

  return { ids, names, brief: String(args.brief || '').trim() };
}

function createSubagentMatcher(subagents, { isZh = true, hoistToTailIds = null } = {}) {
  if (!Array.isArray(subagents) || subagents.length === 0) return null;
  const hoistSet = hoistToTailIds instanceof Set
    ? hoistToTailIds
    : (Array.isArray(hoistToTailIds) ? new Set(hoistToTailIds.filter(Boolean)) : new Set());

  const entries = [];
  const byId = new Map();
  const byName = new Map();

  for (const raw of subagents) {
    if (!raw || typeof raw !== 'object') continue;
    const isAlreadyItem = raw.t === 'agent' && typeof raw.id === 'string' && raw.id.trim().length > 0;
    const agentItem = isAlreadyItem ? raw : buildAgentItemFromSubagent(raw, { isZh });
    if (!agentItem || !agentItem.id || byId.has(agentItem.id)) continue;

    const nameCandidates = [];
    for (const cand of [raw.name, raw.memberName, raw.role, agentItem.description]) {
      const cleaned = String(cand || '').trim().replace(/^@+/, '').toLowerCase();
      if (!cleaned) continue;
      if (!nameCandidates.includes(cleaned)) nameCandidates.push(cleaned);
      const colonIdx = cleaned.indexOf(':');
      if (colonIdx > 0) {
        const prefix = cleaned.slice(0, colonIdx).trim();
        if (prefix && !nameCandidates.includes(prefix)) nameCandidates.push(prefix);
      }
    }

    const startedAt = firstValidMs(agentItem.startedAt, raw.startedAt, raw.startedAtMs, raw.createdAt, raw.createdAtMs);
    const entry = {
      id: agentItem.id,
      agentItem,
      startedAt: startedAt ?? Number.MAX_SAFE_INTEGER,
      sortName: nameCandidates[0] || agentItem.description.toLowerCase() || agentItem.id
    };
    entries.push(entry);
    byId.set(entry.id, entry);
    for (const nm of nameCandidates) {
      if (!byName.has(nm)) byName.set(nm, []);
      byName.get(nm).push(entry);
    }
  }

  if (!entries.length) return null;

  const mountedIds = new Set();

  function cloneWithFallbackPrompt(agentItem, fallbackPrompt) {
    if (agentItem.prompt || !fallbackPrompt) return agentItem;
    const cleaned = cleanSubagentPrompt(fallbackPrompt);
    return cleaned ? { ...agentItem, prompt: cleaned } : agentItem;
  }

  return {
    entries,
    byId,
    matchSwarmAdd(hints) {
      if (!hints) return null;
      const matched = [];
      const seenLocal = new Set();
      const collect = entry => {
        if (!entry || seenLocal.has(entry.id)) return;
        seenLocal.add(entry.id);
        matched.push(entry);
      };

      for (const id of hints.ids) {
        const entry = byId.get(id);
        if (entry) collect(entry);
      }
      if (!matched.length) {
        for (const nm of hints.names) {
          const list = byName.get(nm);
          if (!list || !list.length) continue;
          const candidate = list.find(e => !mountedIds.has(e.id)) || list[0];
          if (candidate) collect(candidate);
        }
      }
      if (!matched.length) return null;

      const upgraded = [];
      for (const entry of matched) {
        if (hoistSet.has(entry.id)) continue;
        if (mountedIds.has(entry.id)) continue;
        mountedIds.add(entry.id);
        upgraded.push(cloneWithFallbackPrompt(entry.agentItem, hints.brief));
      }
      return upgraded.length ? upgraded : null;
    },
    resolveAgentItem(fallbackItem) {
      if (!fallbackItem || fallbackItem.t !== 'agent') return [fallbackItem].filter(Boolean);
      const id = String(fallbackItem.id || '').trim();
      if (!id) return [fallbackItem];
      if (hoistSet.has(id) && byId.has(id)) {
        // Hoisted to tail for windowed pagination visibility without duplicating.
        return [];
      }
      if (mountedIds.has(id)) {
        return [];
      }
      const entry = byId.get(id);
      if (entry) {
        mountedIds.add(id);
        return [cloneWithFallbackPrompt(entry.agentItem, fallbackItem.prompt)];
      }
      mountedIds.add(id);
      return [fallbackItem];
    },
    getUnmountedEntries() {
      return entries
        .filter(e => !mountedIds.has(e.id) && (e.agentItem?.status === 'running' || hoistSet.has(e.id)))
        .sort((a, b) => (a.startedAt - b.startedAt) || a.sortName.localeCompare(b.sortName) || a.id.localeCompare(b.id));
    }
  };
}

function parseUnifiedDiffLines(unifiedDiff) {
  const text = String(unifiedDiff || '');
  if (!text) return { lines: [], added: 0, removed: 0 };
  const lines = [];
  let added = 0;
  let removed = 0;
  let oldLine = 1;
  let newLine = 1;
  for (const raw of text.split(/\r?\n/)) {
    if (raw.startsWith('---') || raw.startsWith('+++') || raw.startsWith('diff ') || raw.startsWith('index ')) continue;
    const hunk = /^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/.exec(raw);
    if (hunk) {
      oldLine = Number(hunk[1]) || 1;
      newLine = Number(hunk[2]) || 1;
      continue;
    }
    if (raw.startsWith('+')) {
      lines.push([0, newLine++, raw.slice(1)]);
      added++;
    } else if (raw.startsWith('-')) {
      lines.push([1, oldLine++, raw.slice(1)]);
      removed++;
    } else if (raw.startsWith(' ')) {
      lines.push([2, newLine++, raw.slice(1)]);
      oldLine++;
    }
  }
  return { lines, added, removed };
}

function normalizeDiffLines(rawLines) {
  if (!Array.isArray(rawLines)) return [];
  const out = [];
  for (const entry of rawLines) {
    if (Array.isArray(entry) && entry.length >= 3) {
      const typeIdx = Number(entry[0]);
      const lineNo = Number(entry[1]) || 0;
      const lineText = String(entry[2] ?? '');
      if (typeIdx === 0 || typeIdx === 1 || typeIdx === 2) {
        out.push([typeIdx, lineNo, lineText]);
      }
    } else if (entry && typeof entry === 'object') {
      const t = String(entry.type || '').toLowerCase();
      const typeIdx = t === 'added' || t === 'add' || entry.type === 0 ? 0
        : (t === 'removed' || t === 'del' || t === 'delete' || entry.type === 1 ? 1 : 2);
      out.push([typeIdx, Number(entry.lineNumber ?? entry.line ?? 0) || 0, String(entry.text ?? entry.content ?? '')]);
    }
  }
  return out;
}

function splitFilePath(fullPath) {
  const clean = String(fullPath || '').replace(/\\/g, '/').replace(/\/+$/, '');
  if (!clean) return { fileName: 'file', directory: '' };
  const idx = clean.lastIndexOf('/');
  if (idx < 0) return { fileName: clean, directory: '' };
  return {
    fileName: clean.slice(idx + 1) || clean,
    directory: clean.slice(0, idx)
  };
}

function parseToolArgs(rawArgs) {
  if (!rawArgs) return {};
  if (typeof rawArgs === 'object' && !Array.isArray(rawArgs)) return rawArgs;
  if (typeof rawArgs === 'string') {
    try {
      const parsed = JSON.parse(rawArgs);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return {};
}

function extractUserItemsText(items) {
  if (!Array.isArray(items)) return '';
  const parts = [];
  for (const it of items) {
    if (!it) continue;
    if (typeof it === 'string') {
      parts.push(it);
      continue;
    }
    if (typeof it.text === 'string' && it.text) {
      parts.push(it.text);
      continue;
    }
    if (it.item?.case === 'text' && typeof it.item.value === 'string') {
      parts.push(it.item.value);
      continue;
    }
    if (it.item?.case === 'file' || it.filePath || it.path) {
      const p = it.item?.value?.absolutePath || it.item?.value?.path || it.filePath || it.path;
      if (p) parts.push(`@${p}`);
    }
  }
  return parts.join('').trim();
}

function buildTerminalChatItem({ command, output = '', status, description = '', background = false, startedAt } = {}) {
  const item = {
    t: 'terminal',
    command: command || '(command)',
    output: truncateTail(String(output || '')),
    status
  };
  const desc = String(description || '').trim();
  if (desc) item.description = desc;
  if (background) item.background = true;
  if (startedAt !== undefined) item.startedAt = startedAt;
  return item;
}

function buildDiffChatItem({ filePath = '', fileName = '', directory, rawLines = null, unifiedDiff = '', added, removed } = {}) {
  const parsed = Array.isArray(rawLines)
    ? {
        lines: normalizeDiffLines(rawLines),
        added: Number.isFinite(Number(added)) ? Number(added) : undefined,
        removed: Number.isFinite(Number(removed)) ? Number(removed) : undefined
      }
    : parseUnifiedDiffLines(unifiedDiff);
  const addedCount = parsed.added ?? parsed.lines.filter(l => l[0] === 0).length;
  const removedCount = parsed.removed ?? parsed.lines.filter(l => l[0] === 1).length;
  if (parsed.lines.length === 0 && addedCount <= 0 && removedCount <= 0) return null;
  const split = splitFilePath(filePath || fileName || 'file');
  return {
    t: 'diff',
    fileName: fileName || split.fileName,
    directory: typeof directory === 'string' ? directory : split.directory,
    lines: parsed.lines,
    added: addedCount,
    removed: removedCount
  };
}

function encodeChatToolCallItems(tc, { isZh = true, subagentMatcher = null } = {}) {
  if (!tc || typeof tc !== 'object') return [];
  const name = String(tc.name || tc.tool || tc.toolName || tc.functionName || '').trim();
  const lowerName = name.toLowerCase();
  if (HIDDEN_HELPER_TOOL_NAMES.has(lowerName)) return [];
  const args = parseToolArgs(tc.arguments || tc.args || tc.argumentsJson || tc.input);

  // In-place upgrade for swarm(action:'add') or generic steps carrying agentRef
  if (subagentMatcher && (lowerName === 'swarm' || tc.agentRef?.conversationId)) {
    const hints = extractSwarmAddHints(tc);
    const upgraded = hints ? subagentMatcher.matchSwarmAdd(hints) : null;
    if (upgraded && upgraded.length) return upgraded;
  }

  const status = normalizeToolStatus(tc.status, {
    isError: Boolean(tc.isError || tc.error),
    denied: Boolean(tc.denied || tc.rejected),
    running: Boolean(tc.running)
  });
  if (SWARM_TOOL_NAMES.has(lowerName)) {
    const swarmTool = encodeSwarmToolItem({ ...tc, name }, { status, isZh });
    return swarmTool ? [swarmTool] : [];
  }
  const kind = inferToolKind(name, tc.kind);

  const cmdText = String(tc.commandLine || tc.command || args.CommandLine || args.command || args.cmd || '').trim();
  if ((kind === 'command' || tc.type === 'terminal') && cmdText) {
    return [buildTerminalChatItem({
      command: cmdText,
      output: tc.output || tc.stdout || tc.result || '',
      status: normalizeCommandStatus(tc.status, {
        failed: status === 'failed' || status === 'denied' || (typeof tc.exitCode === 'number' && tc.exitCode !== 0),
        running: status === 'running'
      }),
      description: tc.description || args.toolSummary || args.description || tc.cwd || '',
      background: Boolean(tc.background),
      startedAt: firstValidMs(tc.startedAt, tc.startedAtMs)
    })];
  }

  const diffPath = String(tc.path || (tc.uri ? parseFolderUriPath(tc.uri) : '') || args.TargetFile || args.Path || args.path || args.file || '').trim();
  if ((kind === 'edit' || tc.type === 'diff') && (tc.diff || tc.unifiedDiff || Array.isArray(tc.lines))) {
    const diffItem = buildDiffChatItem({
      filePath: diffPath,
      fileName: tc.fileName,
      directory: tc.directory,
      rawLines: Array.isArray(tc.lines) ? tc.lines : null,
      unifiedDiff: tc.diff || tc.unifiedDiff || '',
      added: tc.added ?? tc.additions,
      removed: tc.removed ?? tc.deletions
    });
    if (diffItem) return [diffItem];
  }

  if (kind === 'agent' || tc.type === 'agent') {
    const desc = String(tc.description || args.description || args.TaskName || args.Name || name || 'Subagent').trim();
    const item = {
      t: 'agent',
      description: desc,
      status: normalizeSubagentStatus(tc.status, {
        failed: Boolean(tc.isError || tc.error || tc.denied || tc.rejected),
        running: Boolean(tc.running)
      })
    };
    if (tc.id || tc.callId || tc.subagentId) item.id = String(tc.id || tc.callId || tc.subagentId);
    if (tc.agentType || args.AgentName || args.subagent_type) {
      item.agentType = String(tc.agentType || args.AgentName || args.subagent_type);
    }
    if (tc.prompt || args.Prompt || args.Task) item.prompt = String(tc.prompt || args.Prompt || args.Task);
    if (Number.isFinite(Number(tc.tokens)) && Number(tc.tokens) > 0) item.tokens = Math.round(Number(tc.tokens));
    if (Number.isFinite(Number(tc.toolUses)) && Number(tc.toolUses) > 0) item.toolUses = Math.round(Number(tc.toolUses));
    if (tc.lastTool) item.lastTool = String(tc.lastTool);
    if (tc.activity) item.activity = String(tc.activity);
    const startedAt = firstValidMs(tc.startedAt, tc.startedAtMs);
    if (startedAt !== undefined) item.startedAt = startedAt;
    const rawTcDuration = tc.durationMs ?? tc.duration;
    if (item.status !== 'running' && rawTcDuration !== undefined && rawTcDuration !== null && Number.isFinite(Number(rawTcDuration)) && Number(rawTcDuration) > 0) {
      item.duration = Math.round(Number(rawTcDuration));
    }
    if (tc.model) item.model = String(tc.model);
    if (Array.isArray(tc.children) && tc.children.length) {
      const children = stepsToChatItems(tc.children, { includeLive: false, isZh })
        .map(c => clipSubagentChildItem(c, 0))
        .filter(Boolean);
      if (children.length) item.children = children;
    }
    if (typeof tc.result === 'string' && tc.result) item.result = truncateHead(tc.result, SUBAGENT_RESULT_MAX_CHARS);
    if (tc.background) item.background = true;
    return subagentMatcher ? subagentMatcher.resolveAgentItem(item) : [item];
  }

  const target = String(
    tc.target
    || tc.query
    || tc.pattern
    || args.AbsolutePath
    || args.Path
    || args.TargetFile
    || args.SearchPath
    || args.DirectoryPath
    || args.Query
    || args.query
    || args.Url
    || args.url
    || args.path
    || args.file
    || (diffPath ? basename(diffPath) : '')
    || name
    || 'tool'
  ).trim();

  const item = {
    t: 'tool',
    kind,
    target,
    status
  };
  if (diffPath) item.path = diffPath;
  const detail = String(tc.detail || args.Query || args.Pattern || args.toolSummary || tc.serverName || '').trim();
  if (detail && detail !== target) item.detail = detail;
  if (Array.isArray(tc.results) && tc.results.length) {
    item.results = tc.results.slice(0, 200).map(r => {
      if (typeof r === 'string') return r;
      if (r && typeof r === 'object') {
        if (r.path && r.line != null) return `${r.path}:${r.line}`;
        if (r.file && r.lineNumber != null) return `${r.file}:${r.lineNumber}`;
        if (r.name) return r.isDir ? `${r.name}/` : String(r.name);
        if (r.url) return r.title ? `${r.title} (${r.url})` : String(r.url);
        if (r.path) return String(r.path);
      }
      return '';
    }).filter(Boolean);
  }
  const label = String(tc.label || tc.titlePrefix || (kind === 'mcp' ? (tc.serverName && name ? `${tc.serverName} / ${name}` : name) : '')).trim();
  if (label) item.label = label;
  const rawOut = [tc.output, tc.result, tc.summary, tc.markdown].find(v => typeof v === 'string' && v.length > 0);
  const out = truncateHead(rawOut);
  if (out !== undefined && out.length > 0) item.output = out;
  if (name) item.tool = name;

  const rawTodos = Array.isArray(tc.todos) ? tc.todos : (Array.isArray(args.todos) ? args.todos : (Array.isArray(args.steps) ? args.steps : null));
  if (kind === 'todo' && rawTodos) {
    item.todos = rawTodos
      .filter(x => x && typeof x === 'object')
      .map(x => ({
        content: String(x.content || x.title || '').trim(),
        status: String(x.status || 'pending')
      }))
      .filter(x => x.content);
  }
  const images = normalizeImages(tc.images);
  if (images.length && status !== 'failed') item.images = images;
  return [item];
}

export function stepToChatItems(step, { hasConcreteToolSteps = false, isZh = true, subagentMatcher = null } = {}) {
  if (!step || typeof step !== 'object') return [];

  if (typeof step.t === 'string') {
    if (step.t === 'text') {
      const { text, suggest } = extractReplySuggestions(step.text || '');
      if (!text && !suggest.length) return [];
      const out = { ...step, t: 'text', text };
      const mergedSuggest = Array.isArray(step.suggest) && step.suggest.length ? step.suggest : suggest;
      if (mergedSuggest.length) out.suggest = mergedSuggest;
      else delete out.suggest;
      return [out];
    }
    if (step.t === 'user') {
      const cleaned = normalizeUserFileRefs(stripPhoneStyleReminder(stripInternalSystemEnvelopes(step.text || '')), step.mentions);
      if (!cleaned && !(Array.isArray(step.images) && step.images.length)) return [];
      return [{ ...step, t: 'user', text: cleaned }];
    }
    if (step.t === 'notice' && (step.kind === 'info' || step.kind === 'warning') && isInternalSystemEnvelopeText(step.text || '')) {
      return [];
    }
    if (step.t === 'agent') {
      return subagentMatcher ? subagentMatcher.resolveAgentItem(step) : [step];
    }
    if (step.t === 'thinking') {
      const streaming = Boolean(step.streaming || step.seconds == null);
      const out = {
        t: 'thinking',
        text: String(step.text || ''),
        tokens: streaming ? 0 : (Number(step.tokens) || 0)
      };
      if (!streaming && Number.isFinite(Number(step.seconds))) out.seconds = Number(step.seconds);
      const startedAt = toMs(step.startedAt);
      if (startedAt !== undefined) out.startedAt = startedAt;
      return out.text ? [out] : [];
    }
    return [step];
  }

  const out = [];
  const stepCase = String(step.step?.case || step.case || step.type || step.kind || '').trim();
  const val = (step.step && typeof step.step.value === 'object' && step.step.value)
    || (typeof step.value === 'object' && step.value)
    || step;
  const meta = step.metadata && typeof step.metadata === 'object' ? step.metadata : {};
  const atMs = firstValidMs(step.at, step.timestamp, step.createdAtMs, step.startedAtMs, meta.createdAt, meta.timestamp, val.createdAt);
  const statusStr = String(step.statusName || val.statusName || step.status || val.status || '').toLowerCase();
  const isStepRunning = Boolean(
    step.running
    || step.streaming
    || statusStr === 'running'
    || statusStr === 'cortex_step_status_running'
    || statusStr === '2'
  );
  const isStepDenied = Boolean(val.userRejected || step.userRejected || statusStr === 'denied' || statusStr === 'rejected');
  const isStepError = Boolean(val.error || step.error || statusStr === 'error' || statusStr === 'failed' || statusStr === '4');

  // 1. User input
  if (stepCase === 'userInput' || stepCase === 'user' || step.role === 'user') {
    const rawText = (typeof val.text === 'string' && val.text)
      ? val.text
      : ((typeof step.text === 'string' && step.text) ? step.text : extractUserItemsText(val.items));
    const withoutSys = stripInternalSystemEnvelopes(rawText);
    const mentions = Array.isArray(val.mentions) ? val.mentions : (Array.isArray(step.mentions) ? step.mentions : []);
    const text = normalizeUserFileRefs(stripPhoneStyleReminder(withoutSys), mentions);
    const images = normalizeImages(val.images || val.media || step.images);
    if (!text && !images.length) return [];
    const item = { t: 'user', text };
    if (val.queued || val.isQueued || step.queued || step.isQueued) item.queued = true;
    if (images.length) item.images = images;
    if (Number.isFinite(Number(val.worked ?? step.worked))) item.worked = Number(val.worked ?? step.worked);
    if (val.stopped || step.stopped) item.stopped = true;
    if (atMs !== undefined) item.at = atMs;
    const finishedAt = firstValidMs(val.finishedAt, step.finishedAt, step.completedAtMs);
    if (finishedAt !== undefined) item.finishedAt = finishedAt;
    const usage = normalizeUsage(val.usage || step.usage || meta.usage);
    if (usage) item.usage = usage;
    out.push(item);
    return out;
  }

  // 2. Planner response (thinking + assistant prose + tool calls)
  if (stepCase === 'plannerResponse' || stepCase === 'assistant' || step.role === 'assistant') {
    const thinking = String(val.thinking || step.thinking || '').trim();
    if (thinking) {
      const thinkingStreaming = Boolean(
        isStepRunning && !val.modifiedResponse && !val.response && !(Array.isArray(val.toolCalls) && val.toolCalls.length)
      );
      const thinkingTokens = Number(
        val.thinkingTokens
        || val.usage?.thinkingOutputTokens
        || step.usage?.thinkingOutputTokens
        || meta.thinkingTokens
        || 0
      ) || 0;
      const tItem = {
        t: 'thinking',
        text: thinking,
        tokens: thinkingStreaming ? 0 : thinkingTokens
      };
      const secs = Number(val.thinkingSeconds ?? val.thinkingDurationSeconds);
      if (!thinkingStreaming && Number.isFinite(secs) && secs >= 0) tItem.seconds = Math.round(secs);
      else if (!thinkingStreaming && val.thinkingDurationMs != null && Number.isFinite(Number(val.thinkingDurationMs))) {
        tItem.seconds = Math.max(0, Math.round(Number(val.thinkingDurationMs) / 1000));
      }
      if (atMs !== undefined) tItem.startedAt = atMs;
      out.push(tItem);
    }

    const rawResponse = String(val.modifiedResponse || val.response || val.text || step.text || '').trim();
    const toolCalls = Array.isArray(val.toolCalls) ? val.toolCalls : (Array.isArray(step.toolCalls) ? step.toolCalls : []);
    if (rawResponse) {
      const { text, suggest } = extractReplySuggestions(rawResponse);
      if (text || suggest.length) {
        const textItem = { t: 'text', text };
        if (atMs !== undefined) textItem.at = atMs;
        if (suggest.length) textItem.suggest = suggest;
        if (toolCalls.length === 0 && !isStepRunning) textItem.final = true;
        if (Number.isFinite(Number(val.worked))) textItem.worked = Number(val.worked);
        const usage = normalizeUsage(val.usage || step.usage || meta.usage);
        if (usage) textItem.usage = usage;
        out.push(textItem);
      }
    }

    for (const tc of toolCalls) {
      // Avoid duplicate bare tool cards when concrete execution steps follow in the same trajectory
      const isBareStub = hasConcreteToolSteps
        && tc && typeof tc === 'object'
        && tc.output === undefined && tc.result === undefined && tc.diff === undefined && tc.lines === undefined;
      if (isBareStub) continue;
      const encoded = encodeChatToolCallItems(tc, { isZh, subagentMatcher });
      for (const item of encoded) out.push(item);
    }
    return out;
  }

  // 3. Dedicated thinking step
  if (stepCase === 'thinking') {
    const thinking = String(val.text || val.thinking || '').trim();
    if (!thinking) return [];
    const tItem = {
      t: 'thinking',
      text: thinking,
      tokens: isStepRunning ? 0 : (Number(val.tokens || val.usage?.thinkingOutputTokens || 0) || 0)
    };
    if (!isStepRunning && Number.isFinite(Number(val.seconds))) tItem.seconds = Number(val.seconds);
    if (atMs !== undefined) tItem.startedAt = atMs;
    out.push(tItem);
    return out;
  }

  // 4. notifyUser (plain reply or plan review card)
  if (stepCase === 'notifyUser') {
    const paths = Array.isArray(val.reviewAbsoluteUris)
      ? val.reviewAbsoluteUris
      : (Array.isArray(val.pathsToReview) ? val.pathsToReview : []);
    const blocked = Boolean(val.blockedOnUser || val.isBlocking);
    const isPlan = Boolean(
      val.isPlan
      || val.artifactUri
      || (blocked && paths.some(p => /implementation_plan|plan\.md/i.test(String(p))))
    );
    if (isPlan) {
      const planPath = String(val.artifactUri || paths.find(p => /plan/i.test(String(p))) || paths[0] || val.path || '');
      const planText = String(val.planText || val.message || val.summary || '').trim();
      const status = VALID_PLAN_STATUSES.has(val.planStatus)
        ? val.planStatus
        : (blocked ? 'awaiting' : 'approved');
      const planItem = {
        t: 'plan',
        path: planPath,
        round: Number.isInteger(val.round) && val.round > 0 ? val.round : 1,
        status,
        writes: Number.isInteger(val.writes) ? val.writes : 1
      };
      if (val.title) planItem.title = String(val.title);
      if (planText) planItem.text = planText;
      if (val.feedback) planItem.feedback = String(val.feedback);
      out.push(planItem);
      return out;
    }
    const rawMsg = String(val.message || val.text || '').trim();
    if (!rawMsg) return [];
    const { text, suggest } = extractReplySuggestions(rawMsg);
    if (!text && !suggest.length) return [];
    const item = { t: 'text', text, final: true };
    if (atMs !== undefined) item.at = atMs;
    if (suggest.length) item.suggest = suggest;
    out.push(item);
    return out;
  }

  // 5. Dedicated plan step
  if (stepCase === 'plan') {
    const planItem = {
      t: 'plan',
      path: String(val.path || val.artifactUri || ''),
      round: Number.isInteger(val.round) && val.round > 0 ? val.round : 1,
      status: VALID_PLAN_STATUSES.has(val.status) ? val.status : 'drafting',
      writes: Number.isInteger(val.writes) ? val.writes : 0
    };
    if (val.title) planItem.title = String(val.title);
    if (val.text) planItem.text = String(val.text);
    if (val.feedback) planItem.feedback = String(val.feedback);
    out.push(planItem);
    return out;
  }

  // 6. Terminal / RunCommand step
  if (stepCase === 'runCommand' || stepCase === 'command' || stepCase === 'terminal' || stepCase === 'commandStatus') {
    const command = String(val.commandLine || val.command || val.cmd || '').trim();
    const rawOutput = String(val.combinedOutput?.full || val.output || val.stdout || '');
    if (!command && !rawOutput) return [];
    const exitCode = typeof val.exitCode === 'number' ? val.exitCode : undefined;
    out.push(buildTerminalChatItem({
      command: command || '(command)',
      output: rawOutput,
      status: normalizeCommandStatus(statusStr, {
        running: isStepRunning || val.running === true,
        failed: isStepDenied || isStepError || val.failed === true || (exitCode !== undefined && exitCode !== 0)
      }),
      description: val.description || val.toolSummary || val.cwd || '',
      background: Boolean(val.background || val.isDaemon),
      startedAt: atMs
    }));
    return out;
  }

  // 7. File edit / diff step (including artifact plan drafts)
  if (stepCase === 'codeAction' || stepCase === 'fileEdit' || stepCase === 'diff' || stepCase === 'writeToFile' || stepCase === 'replaceFileContent' || stepCase === 'proposeCode' || stepCase === 'fileChange') {
    const filePath = String(val.path || val.filePath || val.targetFile || (val.uri ? parseFolderUriPath(val.uri) : '') || '').trim();
    if (val.isArtifactFile && /plan/i.test(filePath || String(val.artifactMetadata?.artifactType || ''))) {
      const planItem = {
        t: 'plan',
        path: filePath || String(val.uri || ''),
        round: 1,
        status: isStepRunning ? 'drafting' : 'awaiting',
        writes: 1
      };
      if (val.artifactMetadata?.summary) planItem.title = String(val.artifactMetadata.summary);
      if (typeof val.content === 'string' && val.content) planItem.text = val.content;
      out.push(planItem);
      return out;
    }
    const rawDiffArr = Array.isArray(val.lines) ? val.lines : (Array.isArray(val.diffLines) ? val.diffLines : null);
    const diffItem = buildDiffChatItem({
      filePath,
      fileName: val.fileName,
      directory: val.directory,
      rawLines: rawDiffArr,
      unifiedDiff: val.diff || val.unifiedDiff || val.patch || '',
      added: val.added ?? val.additions,
      removed: val.removed ?? val.deletions
    });
    if (diffItem) {
      out.push(diffItem);
      return out;
    }
    if (filePath) {
      out.push({
        t: 'tool',
        kind: 'edit',
        target: basename(filePath) || filePath,
        path: filePath,
        status: normalizeToolStatus(statusStr, { running: isStepRunning, isError: isStepError, denied: isStepDenied })
      });
    }
    return out;
  }

  // 8. Tool call / generic tool steps from adapter
  if (
    stepCase === 'toolCall' || stepCase === 'tool' || stepCase === 'viewFile'
    || stepCase === 'grepSearch' || stepCase === 'find' || stepCase === 'findByName'
    || stepCase === 'listDir' || stepCase === 'listDirectory' || stepCase === 'searchWeb'
    || stepCase === 'readUrlContent' || stepCase === 'mcpTool' || stepCase === 'askQuestion'
    || stepCase === 'generic'
  ) {
    if (stepCase === 'generic' && val.hidden === true) return [];
    const stepKindFallback = stepCase === 'viewFile' ? 'read'
      : stepCase === 'grepSearch' ? 'grep'
      : (stepCase === 'find' || stepCase === 'findByName' || stepCase === 'listDir' || stepCase === 'listDirectory') ? 'listDir'
      : (stepCase === 'searchWeb' || stepCase === 'readUrlContent') ? 'web'
      : (stepCase === 'mcpTool' || val.serverName) ? 'mcp'
      : stepCase === 'askQuestion' ? 'question'
      : '';
    const encoded = encodeChatToolCallItems({
      ...val,
      kind: val.kind || stepKindFallback,
      name: val.name || val.tool || val.toolName || stepCase,
      target: val.target || val.url || val.title || val.query || val.pattern || val.path,
      status: statusStr || val.status,
      running: isStepRunning || val.running,
      denied: isStepDenied,
      isError: isStepError
    }, { isZh, subagentMatcher });
    for (const item of encoded) out.push(item);
    return out;
  }

  // 9. Subagent step
  if (stepCase === 'subagent' || stepCase === 'agent' || stepCase === 'invokeSubagent') {
    if (Array.isArray(val.subagents) && val.subagents.length > 0) {
      for (const sp of val.subagents) {
        if (!sp || typeof sp !== 'object') continue;
        const spRunning = sp.status
          ? normalizeSubagentStatus(sp.status) === 'running'
          : isStepRunning;
        const encoded = encodeChatToolCallItems({
          type: 'agent',
          kind: 'agent',
          id: sp.conversationId || sp.id || '',
          agentType: sp.typeName || '',
          description: sp.role || sp.typeName || 'Subagent',
          prompt: sp.prompt || '',
          toolUses: Number.isFinite(Number(sp.stepCount)) ? Number(sp.stepCount) : undefined,
          status: sp.status || statusStr,
          running: spRunning,
          startedAt: atMs
        }, { isZh, subagentMatcher });
        for (const item of encoded) out.push(item);
      }
      return out;
    }
    const encoded = encodeChatToolCallItems({
      ...val,
      type: 'agent',
      kind: 'agent',
      status: statusStr || val.status,
      running: isStepRunning || val.running,
      startedAt: atMs
    }, { isZh, subagentMatcher });
    for (const item of encoded) out.push(item);
    return out;
  }

  // 10. Error / compaction / checkpoint / system notice
  if (stepCase === 'errorMessage' || stepCase === 'error' || step.role === 'error') {
    const errObj = val.error && typeof val.error === 'object' ? val.error : val;
    const text = String(errObj.userErrorMessage || errObj.shortError || errObj.message || step.text || '').trim();
    if (!text) return [];
    out.push({ t: 'notice', kind: 'error', text });
    return out;
  }

  if (stepCase === 'compaction' || stepCase === 'checkpoint' || stepCase === 'notice' || stepCase === 'systemMessage') {
    if (stepCase === 'systemMessage') {
      const eventType = String(val.eventType || step.eventType || '').trim().toLowerCase();
      const rawSysText = String(val.text || val.message || '').trim();
      if (eventType.startsWith('hook_') || isInternalSystemEnvelopeText(rawSysText)) {
        return [];
      }
    }
    const kind = VALID_NOTICE_KINDS.has(val.kind)
      ? val.kind
      : (stepCase === 'compaction' || stepCase === 'checkpoint' ? 'compaction' : 'info');
    const text = String(val.text || val.message || (kind === 'compaction' ? 'Conversation compacted' : '')).trim();
    if ((kind === 'info' || kind === 'warning') && isInternalSystemEnvelopeText(text)) return [];
    if (!text && kind !== 'compaction') return [];
    const item = { t: 'notice', kind, text };
    if (val.compaction && typeof val.compaction === 'object') {
      const c = {};
      if (val.compaction.auto) c.auto = true;
      if (val.compaction.tooLong) c.tooLong = true;
      if (Number.isFinite(Number(val.compaction.before))) c.before = Number(val.compaction.before);
      if (Number.isFinite(Number(val.compaction.after))) c.after = Number(val.compaction.after);
      if (Number.isFinite(Number(val.compaction.window))) c.window = Number(val.compaction.window);
      item.compaction = c;
    }
    out.push(item);
    return out;
  }

  return out;
}

function buildLiveStatusFromObject(liveObj, extraLiveStatus = null) {
  const src = extraLiveStatus && typeof extraLiveStatus === 'object' ? extraLiveStatus : liveObj;
  if (!src || typeof src !== 'object') return null;
  let label = String(src.label || '').trim();
  if (!label) {
    if (src.waiting) label = 'Waiting for input…';
    else if (src.toolName) label = `Running ${src.toolName}…`;
    else if (src.hasThinking && !src.hasResponse) label = 'Thinking…';
    else if (src.hasResponse) label = 'Responding…';
    else label = 'Working…';
  }
  return {
    label,
    whimsical: Boolean(src.whimsical),
    visible: src.visible !== false,
    startedAt: firstValidMs(src.startedAt, src.startedAtMs),
    tokens: src.tokens,
    speed: src.speed,
    estimatedSpeed: src.estimatedSpeed
  };
}

const CONCRETE_TOOL_CASES = new Set([
  'runCommand', 'command', 'terminal', 'commandStatus',
  'viewFile', 'codeAction', 'fileEdit', 'diff', 'writeToFile', 'replaceFileContent', 'proposeCode', 'fileChange',
  'grepSearch', 'find', 'findByName', 'listDir', 'listDirectory', 'searchWeb', 'readUrlContent',
  'mcpTool', 'invokeSubagent', 'subagent', 'agent', 'askQuestion', 'generic', 'toolCall', 'tool'
]);

export function stepsToChatItemsWithMeta(steps, {
  live = false,
  liveStatus = null,
  pendingPlan = null,
  includeLive = true,
  isZh = true,
  subagents = null,
  hoistToTailIds = null
} = {}) {
  const items = [];
  const itemStepIndices = [];
  const subagentMatcher = createSubagentMatcher(subagents, { isZh, hoistToTailIds });
  if (Array.isArray(steps)) {
    const hasConcreteToolSteps = steps.some(s => {
      const c = String(s?.step?.case || s?.case || s?.type || s?.kind || '').trim();
      return CONCRETE_TOOL_CASES.has(c);
    });
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const rawStepIdx = Number.isInteger(step?.stepIndex)
        ? step.stepIndex
        : (Number.isInteger(step?.index) ? step.index : i);
      const converted = stepToChatItems(step, { hasConcreteToolSteps, isZh, subagentMatcher });
      for (const item of converted) {
        items.push(item);
        itemStepIndices.push(rawStepIdx);
      }
    }
  }
  // Ensure awaiting plan is represented if reported via pendingPlan
  if (pendingPlan && pendingPlan.awaiting) {
    const existingAwaiting = items.findLast?.(it => it.t === 'plan') || [...items].reverse().find(it => it.t === 'plan');
    if (existingAwaiting) {
      existingAwaiting.status = 'awaiting';
      if (!existingAwaiting.text && pendingPlan.message) existingAwaiting.text = String(pendingPlan.message);
      if (!existingAwaiting.title && pendingPlan.summary) existingAwaiting.title = String(pendingPlan.summary);
    } else {
      const planItem = {
        t: 'plan',
        path: String(pendingPlan.artifactUri || pendingPlan.path || ''),
        round: 1,
        status: 'awaiting',
        writes: 1
      };
      if (pendingPlan.summary) planItem.title = String(pendingPlan.summary);
      if (pendingPlan.message) planItem.text = String(pendingPlan.message);
      items.push(planItem);
      itemStepIndices.push(-1);
    }
  }
  // Append unmounted active subagents (e.g., compacted-out running workers or live-hoisted cards) right before live
  if (subagentMatcher) {
    for (const entry of subagentMatcher.getUnmountedEntries()) {
      items.push(entry.agentItem);
      itemStepIndices.push(-1);
    }
  }
  if (includeLive && live) {
    const hasLive = items.length > 0 && items[items.length - 1]?.t === 'live';
    if (!hasLive) {
      const liveItem = {
        t: 'live',
        label: String(liveStatus?.label || 'Working…')
      };
      if (liveStatus?.whimsical) liveItem.whimsical = true;
      if (liveStatus?.visible === false) liveItem.visible = false;
      const startedAt = toMs(liveStatus?.startedAt);
      if (startedAt !== undefined) liveItem.startedAt = startedAt;
      if (Number.isFinite(Number(liveStatus?.tokens))) liveItem.tokens = Number(liveStatus.tokens);
      if (Number.isFinite(Number(liveStatus?.speed))) liveItem.speed = Number(liveStatus.speed);
      if (Number.isFinite(Number(liveStatus?.estimatedSpeed))) liveItem.estimatedSpeed = Number(liveStatus.estimatedSpeed);
      items.push(liveItem);
      itemStepIndices.push(-1);
    }
  }
  return { items, itemStepIndices };
}

export function stepsToChatItems(steps, options = {}) {
  return stepsToChatItemsWithMeta(steps, options).items;
}

// --- Interaction encoding / decoding -----------------------------------------

export function encodeInteraction(pending) {
  if (!pending || typeof pending !== 'object') return null;
  const type = String(pending.t || pending.type || pending.kind || '').toLowerCase();
  const id = String(pending.id || pending.requestId || pending.stepId || '').trim();
  if (!id) return null;

  if (type === 'question' || (Array.isArray(pending.questions) && pending.questions.length > 0)) {
    const questions = (Array.isArray(pending.questions) ? pending.questions : []).map(q => {
      const entry = {
        prompt: String(q?.prompt || q?.question || '').trim(),
        options: (Array.isArray(q?.options) ? q.options : []).map(opt => {
          if (typeof opt === 'string') return { label: opt };
          const o = { label: String(opt?.label || opt?.text || '').trim() };
          if (opt?.description) o.description = String(opt.description);
          return o;
        }).filter(o => o.label)
      };
      if (q?.header) entry.header = String(q.header);
      if (q?.multiple || q?.allowMultiple || q?.isMultiSelect) entry.multiple = true;
      if (q?.other !== undefined || q?.allowOther) {
        entry.other = typeof q.other === 'string' ? q.other : String(q.otherLabel || '');
      }
      return entry;
    }).filter(q => q.prompt || q.options.length);
    return {
      t: 'question',
      id,
      title: String(pending.title || 'Question'),
      questions
    };
  }

  const out = {
    t: 'approval',
    id,
    title: String(pending.title || 'Approval required'),
    tool: String(pending.tool || pending.toolName || 'tool')
  };
  if (pending.reason) out.reason = String(pending.reason);
  const alwaysLabel = pending.always || pending.alwaysAllowLabel || (pending.allowAlways ? (pending.alwaysLabel || 'Always allow') : '');
  if (alwaysLabel) out.always = String(alwaysLabel);

  if (pending.preview && typeof pending.preview === 'object') {
    const pType = String(pending.preview.t || pending.preview.type || '').toLowerCase();
    if (pType === 'command' || pending.preview.command) {
      out.preview = {
        t: 'command',
        command: String(pending.preview.command || ''),
        ...(pending.preview.description ? { description: String(pending.preview.description) } : {})
      };
    } else if (pType === 'diff' || Array.isArray(pending.preview.lines)) {
      out.preview = {
        t: 'diff',
        path: String(pending.preview.path || ''),
        lines: normalizeDiffLines(pending.preview.lines)
      };
    } else if (pending.preview.text) {
      out.preview = { t: 'text', text: String(pending.preview.text) };
    }
  } else if (pending.command) {
    out.preview = {
      t: 'command',
      command: String(pending.command),
      ...(pending.cwd ? { description: String(pending.cwd) } : {})
    };
  } else if (pending.target || pending.action) {
    const txt = [pending.action, pending.target].filter(Boolean).join(': ');
    if (txt) out.preview = { t: 'text', text: txt };
  }
  return out;
}

export function normalizeInteractionAnswer(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.t === 'question') {
    if (raw.skipped === true) return { t: 'question', skipped: true, picks: [] };
    if (Array.isArray(raw.picks)) {
      return {
        t: 'question',
        skipped: false,
        picks: raw.picks.map(p => (Array.isArray(p) ? p.filter(x => typeof x === 'string') : []))
      };
    }
    return null;
  }
  if (raw.t === 'approval') {
    const decision = String(raw.decision || '');
    if (!VALID_APPROVAL_DECISIONS.has(decision)) return null;
    const out = { t: 'approval', decision };
    if (typeof raw.message === 'string' && raw.message.trim()) out.message = raw.message.trim();
    return out;
  }
  return null;
}

// --- Choices & context normalization -----------------------------------------

export function normalizeChoices(rawChoices, fallbackModels = [], selectedOverrides = {}) {
  const byKind = new Map();
  if (Array.isArray(rawChoices)) {
    for (const c of rawChoices) {
      if (!c || typeof c !== 'object' || !c.kind) continue;
      const kind = String(c.kind);
      const options = (Array.isArray(c.options) ? c.options : []).map(o => {
        if (typeof o === 'string') return { id: o, label: o };
        const opt = {
          id: String(o?.id || o?.modelId || o?.value || o?.label || ''),
          label: String(o?.label || o?.displayName || o?.name || o?.id || '')
        };
        if (o?.description) opt.description = String(o.description);
        if (o?.group) opt.group = String(o.group);
        if (o?.groupLabel) opt.groupLabel = String(o.groupLabel);
        if (o?.caution === true) opt.caution = true;
        return opt;
      }).filter(o => o.id);
      const selected = selectedOverrides[kind] || (typeof c.selected === 'string' && c.selected ? c.selected : (options[0]?.id || undefined));
      byKind.set(kind, {
        kind,
        ...(selected !== undefined ? { selected } : {}),
        options
      });
    }
  }
  if (!byKind.has('model') && Array.isArray(fallbackModels) && fallbackModels.length > 0) {
    const options = [];
    const seen = new Set();
    for (const m of fallbackModels) {
      if (!m) continue;
      const id = typeof m === 'string' ? m.trim() : String(m.id || m.modelId || m.label || m.displayName || '').trim();
      const label = typeof m === 'string' ? m.trim() : String(m.label || m.displayName || m.id || m.modelId || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const opt = { id, label: label || id };
      if (m.description) opt.description = String(m.description);
      if (m.group || m.groupId || m.provider) opt.group = String(m.group || m.groupId || m.provider);
      if (m.groupLabel || m.providerLabel) opt.groupLabel = String(m.groupLabel || m.providerLabel);
      options.push(opt);
    }
    if (options.length) {
      const selected = selectedOverrides.model || options[0].id;
      byKind.set('model', { kind: 'model', selected, options });
    }
  }
  return [...byKind.values()];
}

const CONTEXT_PART_ORDER = ['system', 'memory', 'skills', 'tools', 'mcp', 'messages', 'toolResult'];

function mapContextPartKey(rawLabel) {
  const s = String(rawLabel || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'system' || s === 'system prompt' || s === 'system_prompt' || s.includes('system prompt')) return 'system';
  if (s === 'memory' || s === 'memory files' || s === 'rules' || s === 'knowledge' || s.includes('rule') || s.includes('memory')) return 'memory';
  if (s === 'skills' || s === 'skill' || s === 'slash commands' || s === 'workflows' || s === 'plugins' || s.includes('skill') || s.includes('plugin') || s.includes('workflow')) return 'skills';
  if (s === 'mcp' || s === 'mcp tools' || s === 'mcp_tools' || s === 'mcp server instructions' || s.includes('mcp')) return 'mcp';
  if (s === 'toolresult' || s === 'tool_result' || s === 'tool results') return 'toolResult';
  if (s === 'tools' || s === 'tool' || s === 'system tools' || s === 'custom agents' || s === 'subagents' || s === 'subagent' || s === 'deferred tools' || s.includes('tool') || s.includes('agent')) return 'tools';
  if (s === 'messages' || s === 'chat messages' || s === 'chat_messages' || s === 'conversation' || s === 'history' || s.includes('message') || s.includes('chat')) return 'messages';
  return String(rawLabel).trim();
}

export function normalizeContextUsage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const win = Number(raw.window ?? raw.maxContextTokens ?? raw.contextLimit ?? raw.limit);
  const rawUsed = Number(raw.used ?? raw.estimatedTokensUsed ?? raw.totalTokens ?? raw.tokens);
  if (!Number.isFinite(win) || win <= 0) return null;

  const partTotals = new Map();
  const addPart = (rawKey, rawTokens) => {
    const tokens = Math.round(Number(rawTokens));
    if (!Number.isFinite(tokens) || tokens <= 0) return;
    const key = mapContextPartKey(rawKey);
    if (!key) return;
    partTotals.set(key, (partTotals.get(key) || 0) + tokens);
  };

  if (Array.isArray(raw.parts) && raw.parts.length) {
    for (const p of raw.parts) {
      if (!p || typeof p !== 'object') continue;
      addPart(p.part || p.name || p.label, p.tokens ?? p.numTokens);
    }
  } else if (Array.isArray(raw.tokenGroups) && raw.tokenGroups.length) {
    for (const g of raw.tokenGroups) {
      if (!g || typeof g !== 'object') continue;
      addPart(g.name || g.type || g.source, g.numTokens ?? g.tokens);
    }
  }

  const orderedParts = [];
  for (const key of CONTEXT_PART_ORDER) {
    if (partTotals.has(key)) {
      orderedParts.push({ part: key, tokens: partTotals.get(key) });
    }
  }
  for (const [key, tokens] of partTotals.entries()) {
    if (!CONTEXT_PART_ORDER.includes(key)) {
      orderedParts.push({ part: key, tokens });
    }
  }

  const partsSum = orderedParts.reduce((acc, p) => acc + p.tokens, 0);
  const used = Number.isFinite(rawUsed) && rawUsed > 0
    ? Math.round(rawUsed)
    : (partsSum > 0 ? partsSum : (Number.isFinite(rawUsed) && rawUsed >= 0 ? Math.round(rawUsed) : 0));

  const out = {
    window: Math.round(win),
    used
  };
  if (orderedParts.length) out.parts = orderedParts;
  if (Number.isFinite(Number(raw.compactAt)) && Number(raw.compactAt) > 0) {
    out.compactAt = Math.round(Number(raw.compactAt));
  }
  return out;
}

function shortQuotaGroupName(group) {
  const display = String(group?.displayName || group?.name || group?.id || '').trim();
  if (!display) return '';
  return display.replace(/\s+Models?$/i, '').trim() || display;
}

function matchQuotaGroup(groups, { modelId = '', modelLabel = '' } = {}) {
  if (!Array.isArray(groups) || groups.length <= 1) return groups || [];
  const needles = [modelLabel, modelId]
    .map(v => String(v || '').trim().toLowerCase())
    .filter(Boolean);
  if (!needles.length) return groups;

  for (const g of groups) {
    const models = Array.isArray(g?.models) ? g.models.map(m => String(m || '').trim().toLowerCase()).filter(Boolean) : [];
    for (const needle of needles) {
      if (models.some(m => m === needle || m.includes(needle) || needle.includes(m))) {
        return [g];
      }
    }
  }
  for (const g of groups) {
    const id = String(g?.id || '').trim().toLowerCase();
    const disp = shortQuotaGroupName(g).toLowerCase();
    for (const needle of needles) {
      if ((id && needle.includes(id)) || (disp && needle.includes(disp))) {
        return [g];
      }
      if (/claude|sonnet|opus|haiku/.test(needle) && /claude|anthropic|partner|third/.test(`${id} ${disp}`)) {
        return [g];
      }
      if (/gpt|openai|o[134]/.test(needle) && /gpt|openai|codex|partner|third/.test(`${id} ${disp}`)) {
        return [g];
      }
      if (/gemini/.test(needle) && /gemini|google/.test(`${id} ${disp}`)) {
        return [g];
      }
    }
  }
  return groups;
}

function normalizeQuotaBucket(bucket, { groupLabel = '', multiGroup = false, now = Date.now() } = {}) {
  if (!bucket || typeof bucket !== 'object') return null;
  const resets = firstValidMs(bucket.resets, bucket.resetsAt, bucket.resetAtMs);
  const over = resets !== undefined && resets <= now;
  let leftRaw = Number(bucket.left);
  if (!Number.isFinite(leftRaw) && Number.isFinite(Number(bucket.remainingFraction))) {
    leftRaw = Number(bucket.remainingFraction) * 100;
  }
  if (!Number.isFinite(leftRaw)) return null;
  const left = over ? 100 : Math.max(0, Math.min(100, Math.round(leftRaw)));

  const minutesNum = Number(bucket.minutes);
  const minutes = Number.isFinite(minutesNum) && minutesNum > 0
    ? Math.round(minutesNum)
    : (bucket.window === '5h' ? 300 : (bucket.window === 'weekly' ? 10080 : undefined));

  const out = { left };
  if (minutes !== undefined) out.minutes = minutes;
  if (resets !== undefined) out.resets = resets;

  const rawName = String(bucket.name || '').trim();
  if (multiGroup && groupLabel) {
    out.name = groupLabel;
  } else if (minutes === undefined && rawName) {
    out.name = rawName;
  } else if (groupLabel && !multiGroup) {
    out.name = groupLabel;
  }
  return out;
}

export function normalizeQuota(raw, { modelId = '', modelLabel = '', now = Date.now() } = {}) {
  if (!raw || typeof raw !== 'object') return null;

  // Already in BaoCode LinkSessionUpdate.quota format
  if (typeof raw.provider === 'string' && Array.isArray(raw.accounts)) {
    const accounts = raw.accounts
      .filter(a => a && typeof a === 'object' && Array.isArray(a.windows))
      .map(a => {
        const entry = {
          name: String(a.name || 'Account'),
          windows: a.windows
            .filter(w => w && typeof w === 'object' && Number.isFinite(Number(w.left)))
            .map(w => ({
              ...(Number.isFinite(Number(w.minutes)) && Number(w.minutes) > 0 ? { minutes: Math.round(Number(w.minutes)) } : {}),
              ...(typeof w.name === 'string' && w.name.trim() ? { name: w.name.trim() } : {}),
              left: Math.max(0, Math.min(100, Math.round(Number(w.left)))),
              ...(firstValidMs(w.resets) !== undefined ? { resets: firstValidMs(w.resets) } : {})
            }))
        };
        if (typeof a.plan === 'string' && a.plan.trim()) entry.plan = a.plan.trim();
        if (a.current === true) entry.current = true;
        if (a.off === true) entry.off = true;
        const until = firstValidMs(a.until);
        if (until !== undefined) entry.until = until;
        if (typeof a.error === 'string' && a.error.trim()) entry.error = a.error.trim();
        const at = firstValidMs(a.at);
        if (at !== undefined) entry.at = at;
        return entry;
      });
    if (!accounts.length) return null;
    const out = { provider: raw.provider, accounts };
    const back = firstValidMs(raw.back);
    if (back !== undefined) out.back = back;
    return out;
  }

  // Adapter mobileGetQuota payload format
  if (raw.ok === false) return null;
  const groups = Array.isArray(raw.groups) ? raw.groups.filter(g => g && typeof g === 'object') : [];
  if (!groups.length) return null;

  const selectedGroups = matchQuotaGroup(groups, { modelId, modelLabel });
  const multiGroup = selectedGroups.length > 1;
  const windows = [];
  let latestExhaustedReset;

  for (const group of selectedGroups) {
    const rawBuckets = Array.isArray(group.buckets) ? group.buckets : [];
    const activeBuckets = rawBuckets.filter(b => b && b.disabled !== true);
    const chosenBuckets = activeBuckets.length ? activeBuckets : rawBuckets;
    const groupLabel = shortQuotaGroupName(group);
    for (const bucket of chosenBuckets) {
      const norm = normalizeQuotaBucket(bucket, { groupLabel, multiGroup, now });
      if (!norm) continue;
      windows.push(norm);
      if (norm.left <= 0 && norm.resets !== undefined && norm.resets > now) {
        if (latestExhaustedReset === undefined || norm.resets > latestExhaustedReset) {
          latestExhaustedReset = norm.resets;
        }
      }
    }
  }

  if (!windows.length) return null;

  const acc = raw.account && typeof raw.account === 'object' ? raw.account : {};
  const accountName = String(acc.email || acc.name || 'Antigravity').trim() || 'Antigravity';
  const plan = String(acc.subscription?.label || acc.plan || '').trim();
  const at = firstValidMs(raw.fetchedAtMs, raw.at);

  const accountEntry = {
    name: accountName,
    ...(plan ? { plan } : {}),
    current: true,
    ...(latestExhaustedReset !== undefined ? { until: latestExhaustedReset } : {}),
    ...(at !== undefined ? { at } : {}),
    windows
  };

  return {
    provider: 'Antigravity',
    ...(latestExhaustedReset !== undefined ? { back: latestExhaustedReset } : {}),
    accounts: [accountEntry]
  };
}

export function normalizeQueuedMessages(rawQueued) {
  if (!Array.isArray(rawQueued)) return null;
  const out = [];
  for (const entry of rawQueued) {
    if (!entry || typeof entry !== 'object') continue;
    const id = String(entry.id || entry.clientMessageId || '').trim();
    if (!id) continue;
    if (entry.item && typeof entry.item === 'object' && entry.item.t === 'user') {
      const item = {
        ...entry.item,
        t: 'user',
        text: stripPhoneStyleReminder(entry.item.text || ''),
        queued: true
      };
      const images = normalizeImages(entry.item.images);
      if (images.length) item.images = images;
      else delete item.images;
      out.push({ id, item });
      continue;
    }
    const text = normalizeUserFileRefs(stripPhoneStyleReminder(stripInternalSystemEnvelopes(entry.text || '')), entry.mentions);
    const images = normalizeImages(entry.images);
    if (!text && !images.length) continue;
    const item = {
      t: 'user',
      text,
      queued: true
    };
    const at = firstValidMs(entry.sentAt, entry.at, entry.createdAtMs);
    if (at !== undefined) item.at = at;
    if (images.length) item.images = images;
    out.push({ id, item });
  }
  return out;
}

export function normalizeTasks(rawTasks = [], rawSteps = [], subagentItems = null) {
  const byId = new Map();
  const seenToolUseIds = new Set();
  const outputs = new Map();
  const subById = new Map();
  if (Array.isArray(subagentItems)) {
    for (const s of subagentItems) {
      if (!s || typeof s !== 'object') continue;
      const sid = String(s.id || s.conversationId || '').trim();
      if (!sid) continue;
      subById.set(sid, {
        id: sid,
        status: normalizeSubagentStatus(s.status, { running: s.running === true, failed: s.failed === true }),
        description: String(s.description || s.title || s.name || 'Subagent').trim().slice(0, 200) || sid,
        startedAt: firstValidMs(s.startedAt, s.startedAtMs, s.createdAt, s.createdAtMs) ?? 0
      });
    }
  }

  const normalizeKind = k => {
    const s = String(k || '').trim().toLowerCase();
    if (s === 'command' || s === 'terminal' || s === 'shell') return 'command';
    if (s === 'agent' || s === 'subagent') return 'agent';
    return 'other';
  };

  const normalizeStatus = (st, { running = false, failed = false, kind = 'other' } = {}) => {
    if (kind === 'agent') {
      return normalizeSubagentStatus(st, { running, failed });
    }
    if (running) return 'running';
    if (failed) return 'failed';
    const s = String(st || '').trim().toLowerCase();
    if (s === 'running' || s === 'pending' || s === 'in_progress' || s === 'waiting' || s === '2' || s === '8') return 'running';
    if (s === 'failed' || s === 'error' || s === 'canceled' || s === 'cancelled' || s === 'denied' || s === '6' || s === '7') return 'failed';
    return 'succeeded';
  };

  const addTask = (entry, fallbackOut = '') => {
    const id = String(entry?.id || '').trim();
    if (!id) return;
    if (fallbackOut) outputs.set(id, fallbackOut);
    const kind = normalizeKind(entry.kind);
    const linkedSub = kind === 'agent' ? subById.get(id) : null;
    const status = linkedSub ? linkedSub.status : normalizeStatus(entry.status, { kind });
    // Keep top background tasks bar strictly focused on currently running tasks
    // while retaining historical command outputs in `outputs` for terminal viewer lookups.
    if (status !== 'running') return;

    const description = String(entry.description || linkedSub?.description || entry.command || id).trim().slice(0, 200) || id;
    const startedAt = firstValidMs(entry.startedAt, entry.startedAtMs, entry.createdAtMs, linkedSub?.startedAt) ?? 0;
    const hasOutput = Boolean(entry.output === true || fallbackOut);
    const stoppable = typeof entry.stoppable === 'boolean' ? entry.stoppable : true;

    const task = {
      id,
      kind,
      description,
      status,
      startedAt
    };
    if (kind === 'agent') {
      // BaoCode matches task.toolUseId === AgentItem.id to open SubagentFeed & stopTask.
      task.toolUseId = linkedSub
        ? linkedSub.id
        : (typeof entry.toolUseId === 'string' && entry.toolUseId.trim() ? entry.toolUseId.trim() : id);
    } else if (typeof entry.toolUseId === 'string' && entry.toolUseId.trim()) {
      task.toolUseId = entry.toolUseId.trim();
    }
    if (typeof entry.command === 'string' && entry.command.trim()) task.command = entry.command.trim();
    if (typeof entry.summary === 'string' && entry.summary.trim()) task.summary = entry.summary.trim().slice(0, 200);
    if (hasOutput) task.output = true;
    if (!stoppable) task.stoppable = false;

    byId.set(id, task);
    if (task.toolUseId) seenToolUseIds.add(task.toolUseId);
  };

  if (Array.isArray(rawTasks)) {
    for (const t of rawTasks) {
      if (!t || typeof t !== 'object') continue;
      addTask(t, typeof t.outputText === 'string' ? t.outputText : '');
    }
  }

  if (Array.isArray(rawSteps)) {
    for (let i = 0; i < rawSteps.length; i++) {
      const step = rawSteps[i];
      if (!step || typeof step !== 'object') continue;
      const stepCase = String(step.step?.case || step.case || step.type || step.kind || '').trim();
      const val = (step.step && typeof step.step.value === 'object' && step.step.value)
        || (typeof step.value === 'object' && step.value)
        || step;
      const stepIdx = Number.isInteger(step.stepIndex) ? step.stepIndex : i;

      if (stepCase === 'runCommand' || stepCase === 'command' || stepCase === 'terminal') {
        const id = String(val.commandId || val.terminalId || `step:${stepIdx}`).trim();
        const command = String(val.commandLine || val.proposedCommandLine || val.command || '').trim();
        const outText = String(val.combinedOutput?.full || val.output || val.stdout || '');
        const statusStr = String(step.statusName || val.statusName || step.status || val.status || '').toLowerCase();
        const exitCode = typeof val.exitCode === 'number' ? val.exitCode : null;
        const isRunning = Boolean(step.running || val.running || statusStr === 'running' || statusStr === '2' || statusStr === 'waiting');
        const isFailed = Boolean(val.userRejected || val.timedOut || statusStr === 'error' || statusStr === 'failed' || statusStr === 'canceled' || (exitCode !== null && exitCode !== 0));
        if (outText && !outputs.has(id)) outputs.set(id, outText);
        if (!byId.has(id) && !seenToolUseIds.has(id) && isRunning) {
          const lastLine = outText.split(/\r?\n/).map(l => l.trim()).filter(Boolean).at(-1) || '';
          addTask({
            id,
            kind: 'command',
            description: String(val.description || val.toolSummary || command || id),
            status: 'running',
            startedAt: firstValidMs(step.startedAtMs, step.createdAtMs, val.startedAt) ?? 0,
            command,
            summary: lastLine || (exitCode !== null ? `exit ${exitCode}` : ''),
            output: true,
            stoppable: true
          }, outText);
        }
      } else if (stepCase === 'invokeSubagent' || stepCase === 'subagent') {
        const list = Array.isArray(val.subagents) ? val.subagents : [];
        for (let j = 0; j < list.length; j++) {
          const sp = list[j];
          if (!sp || typeof sp !== 'object') continue;
          const id = String(sp.conversationId || sp.id || `subagent:${stepIdx}:${j}`).trim();
          const isRunning = normalizeSubagentStatus(sp.status) === 'running';
          if (!byId.has(id) && isRunning) {
            addTask({
              id,
              kind: 'agent',
              description: String(sp.role || sp.typeName || 'Subagent'),
              status: 'running',
              startedAt: firstValidMs(step.startedAtMs, step.createdAtMs) ?? 0,
              toolUseId: id,
              output: false,
              stoppable: true
            });
          }
        }
      }
    }
  }

  // Ensure running subagents discovered via mobileReadSubagents are also surfaced in tasks bar
  for (const sub of subById.values()) {
    if (sub.status === 'running' && !byId.has(sub.id)) {
      addTask({
        id: sub.id,
        kind: 'agent',
        description: sub.description,
        status: 'running',
        startedAt: sub.startedAt,
        toolUseId: sub.id,
        output: false,
        stoppable: true
      });
    }
  }

  return {
    tasks: [...byId.values()],
    outputs
  };
}

// --- Main SessionBridge factory ----------------------------------------------

export function createSessionBridge({
  ctx = {},
  bus = null,
  getDeviceInfo = () => ({ name: 'Antigravity', kind: 'mac', system: '', laptop: true, relays: [], addrs: [], direct: true }),
  fileBridge: fileBridgeOverride = null,
  extensionsBridge: extensionsBridgeOverride = null,
  onSessionStatusChange = null,
  slimmerFactory = () => new LinkSessionSlimmer(),
  digestFn = linkDigest,
  stateThrottleMs = DEFAULT_STATE_THROTTLE_MS,
  sessionPollMs = DEFAULT_SESSION_POLL_MS,
  awayPollMs = Math.max(sessionPollMs * 12, DEFAULT_AWAY_POLL_MS),
  outputWatchMs = DEFAULT_OUTPUT_WATCH_MS,
  statePollMs = DEFAULT_STATE_POLL_MS,
  subagentActivePollMs = SUBAGENT_ACTIVE_POLL_MS,
  subagentIdlePollMs = SUBAGENT_IDLE_POLL_MS,
  subagentInitialWaitMs = SUBAGENT_INITIAL_WAIT_MS,
  acks = false,
  maxInFlight = DEFAULT_MAX_IN_FLIGHT
} = {}) {
  const runTag = `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
  let draftCounter = 0;
  let disposed = false;

  const projectRoutes = new Map();           // projectId -> route
  const sessionRoutes = new Map();           // cascadeId -> route
  const drafts = new Map();                  // draftId -> draftState
  const draftToReal = new Map();             // draftId -> realCascadeId
  const realToDraft = new Map();             // realCascadeId -> draftId
  const pendingPlanBySession = new Map();    // cascadeId -> pendingPlan
  const sessionChangesByProject = new Map(); // projectId -> Map<cascadeId, changes[]>
  const taskFallbackOutputBySession = new Map(); // cascadeId -> Map<taskId, text>
  const subagentCacheBySession = new Map();  // cascadeId -> SubagentCacheEntry
  const lastSessionStatusById = new Map();   // cascadeId -> 'idle' | 'running' | 'needsInput'
  let hasInitialWorkspaceScan = false;
  const quotaCacheByTarget = new Map();      // targetId -> { raw, fetchedAt, inflight }
  const hiddenProjects = new Set();          // projectId hidden by hideProject
  const pinnedProjectsLocal = new Map();     // projectId -> boolean fallback override
  const takenSends = new Map();              // `${peerId}/${msgId}` -> Promise<result>
  const peers = new Map();                   // peer -> PeerAttachment

  const fileBridge = fileBridgeOverride || createFileBridge({
    ctx,
    getProjectRoute: id => ensureProjectRoute(id),
    getProjectChanges: projectId => {
      const bySession = sessionChangesByProject.get(projectId);
      if (!bySession) return [];
      const merged = [];
      for (const list of bySession.values()) {
        for (const item of list) merged.push(item);
      }
      return merged;
    }
  });

  const extensionsBridge = extensionsBridgeOverride || createExtensionsBridge({
    ctx,
    getLocalProjects: () => [...projectRoutes.values()].filter(r => !r.sshHost && !r.remoteHost)
  });

  let lastSnapshot = {
    projects: [],
    sessions: [],
    modelsByTarget: new Map(),
    defaultModels: [],
    permissionPresetsByTarget: new Map(),
    globalPermissionByTarget: new Map(),
    defaultPermissionPresets: [],
    defaultGlobalPermission: ''
  };
  let statePollTimer = null;
  let refreshingPromise = null;

  function peerIdOf(peer) {
    return String(peer?.remote || peer?.id || peer?.remoteId || 'peer');
  }

  async function fetchSshTabsMeta() {
    const map = new Map();
    if (!bus?.canHandleRpc?.('sshTabs.list')) return map;
    try {
      const res = await bus.dispatchRpc('sshTabs.list', { method: 'sshTabs.list' }, {
        resolveHost: async () => '',
        sshKind: '',
        clientId: ''
      });
      const reply = res?.handled ? res.reply : null;
      for (const item of Array.isArray(reply?.availableHosts) ? reply.availableHosts : []) {
        if (item?.host) map.set(item.host, item);
      }
      for (const tab of Array.isArray(reply?.tabs) ? reply.tabs : []) {
        if (tab?.host) map.set(tab.host, { ...(map.get(tab.host) || {}), ...tab });
      }
    } catch {}
    return map;
  }

  async function evalInWindow(targetId, expr, { timeout = 4000, awaitPromise = true } = {}) {
    if (typeof ctx.hubWindows?.evalIn !== 'function') {
      throw new LinkRemoteError(LINK_ERRORS.unreachable, 'No hub window bridge available');
    }
    return ctx.hubWindows.evalIn(targetId, expr, { awaitPromise, timeout });
  }

  async function callInWindow(targetId, fnDecl, args = [], { timeout = 4000, awaitPromise = true } = {}) {
    if (typeof ctx.hubWindows?.callIn === 'function') {
      return ctx.hubWindows.callIn(targetId, fnDecl, args, { awaitPromise, timeout });
    }
    if (typeof ctx.hubWindows?.evalIn !== 'function') {
      throw new LinkRemoteError(LINK_ERRORS.unreachable, 'No hub window bridge available');
    }
    const safeB64 = Buffer.from(JSON.stringify(Array.isArray(args) ? args : []), 'utf8')
      .toString('base64')
      .replace(/[^A-Za-z0-9+/=]/g, '');
    const expr = `(${fnDecl})(new TextDecoder().decode(Uint8Array.from(atob("${safeB64}"),c=>c.charCodeAt(0))))`;
    return ctx.hubWindows.evalIn(targetId, expr, { awaitPromise, timeout });
  }

  function mapSessionStatus(raw) {
    const s = String(raw?.status || '').trim().toLowerCase();
    if (s === 'needsinput' || s === 'needs_input' || s === 'waiting' || raw?.waiting === true) return 'needsInput';
    if (s === 'running' || s === 'working' || s === 'thinking' || raw?.running === true) return 'running';
    return 'idle';
  }

  function buildLinkState(snapshot = lastSnapshot) {
    const device = typeof getDeviceInfo === 'function' ? getDeviceInfo() : {};
    const projects = [];
    for (const p of snapshot.projects) {
      if (hiddenProjects.has(p.id)) continue;
      const entry = { id: p.id, name: p.name, path: p.path };
      if (p.branch) entry.branch = p.branch;
      if (p.icon) entry.icon = p.icon;
      if (typeof p.pinned === 'boolean') entry.pinned = p.pinned;
      projects.push(entry);
    }
    const visibleProjectIds = new Set(projects.map(p => p.id));
    const sessions = [];
    for (const s of snapshot.sessions) {
      if (!visibleProjectIds.has(s.project)) continue;
      const draftAlias = realToDraft.get(s.id);
      const entry = {
        id: draftAlias || s.id,
        project: s.project,
        title: s.title,
        updated: s.updated,
        status: s.status,
        unread: Boolean(s.unread),
        pinned: Boolean(s.pinned)
      };
      if (draftAlias && draftAlias !== s.id) entry.alias = s.id;
      if (s.model) entry.model = s.model;
      if (s.mode) entry.mode = s.mode;
      if (s.permission) entry.permission = s.permission;
      sessions.push(entry);
      if (sessions.length >= MAX_SESSIONS) break;
    }
    // Intentionally omit bots, groups, screen
    return { device, projects, sessions };
  }

  async function refreshWorkspace() {
    if (refreshingPromise) return refreshingPromise;
    refreshingPromise = (async () => {
      const rawWins = typeof ctx.hubWindows?.list === 'function' ? ctx.hubWindows.list() : [];
      const liveWins = rawWins.filter(w => w && w.targetId && w.open !== false && w.connected !== false);
      const sshMetaMap = await fetchSshTabsMeta();

      const nextProjects = new Map();
      const nextSessions = new Map();
      const nextProjectRoutes = new Map();
      const nextSessionRoutes = new Map();
      const modelsByTarget = new Map();
      let defaultModels = [];
      const permissionPresetsByTarget = new Map();
      const globalPermissionByTarget = new Map();
      let defaultPermissionPresets = [];
      let defaultGlobalPermission = '';

      await Promise.all(liveWins.map(async win => {
        const remoteHost = resolveRemoteHost(win, sshMetaMap);
        const isRemote = Boolean(remoteHost);
        const kind = !isRemote
          ? 'local'
          : (remoteHost.startsWith('wsl+') ? 'wsl' : (sshMetaMap.get(win.sshHost)?.colab ? 'colab' : 'ssh'));

        let data = null;
        try {
          data = await evalInWindow(
            win.targetId,
            '(async()=>{const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(!m&&!a)return null;if(typeof m?.mobileListWorkspace==="function")return await m.mobileListWorkspace();if(typeof a?.mobileListWorkspace==="function")return await a.mobileListWorkspace();if(typeof a?.conversations?.list==="function")return a.conversations.list();if(typeof a?.petListConversations==="function")return a.petListConversations();return null;})()',
            { timeout: 3000 }
          );
        } catch {
          return;
        }
        if (!data || typeof data !== 'object') return;

        const winModels = Array.isArray(data.models) ? data.models : [];
        if (winModels.length) {
          modelsByTarget.set(win.targetId, winModels);
          if (!isRemote || !defaultModels.length) defaultModels = winModels;
        }
        const winPermPresets = Array.isArray(data.permissionPresets) ? data.permissionPresets : [];
        if (winPermPresets.length) {
          permissionPresetsByTarget.set(win.targetId, winPermPresets);
          if (!isRemote || !defaultPermissionPresets.length) defaultPermissionPresets = winPermPresets;
        }
        const winGlobalPerm = typeof data.globalPermission === 'string' && data.globalPermission.trim()
          ? data.globalPermission.trim()
          : '';
        if (winGlobalPerm) {
          globalPermissionByTarget.set(win.targetId, winGlobalPerm);
          if (!isRemote || !defaultGlobalPermission) defaultGlobalPermission = winGlobalPerm;
        }

        const nativeToLinkProjId = new Map();
        const noProjectLabel = getNoProjectLabel(ctx);
        const rawProjects = Array.isArray(data.projects) ? data.projects : [];
        for (const p of rawProjects) {
          if (!p) continue;
          const nativeId = String(p.id || p.projectId || '').trim();
          const folderUri = String(p.folderUri || p.workspaceUri || '').trim();
          const rawPath = String(p.localPath || p.path || '').trim() || parseFolderUriPath(folderUri, { isRemote });
          const rawName = String(p.name || p.label || '').trim();
          const noProject = isNoProjectMeta({ id: nativeId, name: rawName });
          const projectPath = noProject ? '' : (rawPath || nativeId);
          const idSource = noProject ? 'outside-of-project' : projectPath;
          if (!idSource) continue;
          const linkProjectId = formatProjectId(remoteHost, idSource);
          const name = noProject
            ? noProjectLabel
            : (rawName || basename(projectPath.replace(/\\/g, '/')) || projectPath);
          const pinned = pinnedProjectsLocal.has(linkProjectId)
            ? pinnedProjectsLocal.get(linkProjectId)
            : (typeof p.pinned === 'boolean' ? p.pinned : undefined);

          if (nativeId) nativeToLinkProjId.set(nativeId, linkProjectId);
          if (!nextProjects.has(linkProjectId)) {
            nextProjects.set(linkProjectId, {
              id: linkProjectId,
              name,
              path: projectPath,
              branch: typeof p.branch === 'string' && p.branch.trim() ? p.branch.trim() : undefined,
              icon: p.icon && typeof p.icon === 'object' ? p.icon : undefined,
              pinned
            });
            nextProjectRoutes.set(linkProjectId, {
              projectId: linkProjectId,
              nativeProjectId: noProject ? 'outside-of-project' : (nativeId || linkProjectId),
              name,
              path: projectPath,
              folderUri: noProject ? '' : folderUri,
              permission: typeof p.permission === 'string' && p.permission.trim() ? p.permission.trim() : '',
              branch: typeof p.branch === 'string' ? p.branch.trim() : '',
              pinned,
              targetId: win.targetId,
              sshHost: win.sshHost || '',
              remoteHost,
              kind
            });
          }
        }

        const rawConvs = Array.isArray(data.conversations)
          ? data.conversations
          : (Array.isArray(data.sessions) ? data.sessions : []);
        for (const c of rawConvs) {
          if (!c || c.archived) continue;
          const cascadeId = String(c.id || c.cascadeId || '').trim();
          if (!cascadeId) continue;
          const nativeProjId = String(c.projectId || '').trim();
          const wsUri = String(c.workspaceUri || c.folderUri || '').trim();
          const wsLocalPath = String(c.localPath || '').trim() || parseFolderUriPath(wsUri, { isRemote });
          const convNoProject = isNoProjectMeta({ id: nativeProjId, name: c.projectName });
          let linkProjectId = nativeProjId ? nativeToLinkProjId.get(nativeProjId) : '';
          if (!linkProjectId && wsLocalPath && !convNoProject) {
            linkProjectId = formatProjectId(remoteHost, wsLocalPath);
            if (!nextProjects.has(linkProjectId)) {
              const projName = String(c.projectName || basename(wsLocalPath.replace(/\\/g, '/')) || wsLocalPath).trim();
              nextProjects.set(linkProjectId, {
                id: linkProjectId,
                name: projName,
                path: wsLocalPath,
                ...(typeof c.branch === 'string' && c.branch.trim() ? { branch: c.branch.trim() } : {})
              });
              nextProjectRoutes.set(linkProjectId, {
                projectId: linkProjectId,
                nativeProjectId: nativeProjId || linkProjectId,
                name: projName,
                path: wsLocalPath,
                folderUri: wsUri,
                branch: typeof c.branch === 'string' ? c.branch.trim() : '',
                targetId: win.targetId,
                sshHost: win.sshHost || '',
                remoteHost,
                kind
              });
            }
          }
          if (!linkProjectId && nativeProjId && !convNoProject) {
            linkProjectId = formatProjectId(remoteHost, nativeProjId);
            if (!nextProjects.has(linkProjectId)) {
              const projName = String(c.projectName || nativeProjId).trim();
              nextProjects.set(linkProjectId, { id: linkProjectId, name: projName, path: nativeProjId });
              nextProjectRoutes.set(linkProjectId, {
                projectId: linkProjectId,
                nativeProjectId: nativeProjId,
                name: projName,
                path: nativeProjId,
                folderUri: wsUri,
                branch: '',
                targetId: win.targetId,
                sshHost: win.sshHost || '',
                remoteHost,
                kind
              });
            }
          }
          if (!linkProjectId) {
            linkProjectId = formatProjectId(remoteHost, 'outside-of-project');
            if (!nextProjects.has(linkProjectId)) {
              nextProjects.set(linkProjectId, { id: linkProjectId, name: noProjectLabel, path: '' });
              nextProjectRoutes.set(linkProjectId, {
                projectId: linkProjectId,
                nativeProjectId: 'outside-of-project',
                name: noProjectLabel,
                path: '',
                folderUri: '',
                branch: '',
                targetId: win.targetId,
                sshHost: win.sshHost || '',
                remoteHost,
                kind
              });
            }
          }

          const updated = firstValidMs(c.updatedAtMs, c.updated, c.updatedAt) ?? 0;
          const summary = {
            id: cascadeId,
            project: linkProjectId,
            title: String(c.title || cascadeId.slice(0, 8)),
            updated,
            status: mapSessionStatus(c),
            unread: Boolean(c.unread),
            pinned: Boolean(c.pinned),
            model: typeof (c.modelId || c.model) === 'string' && (c.modelId || c.model) ? String(c.modelId || c.model) : undefined,
            mode: typeof c.mode === 'string' && c.mode ? c.mode : undefined,
            permission: typeof c.permission === 'string' && c.permission ? c.permission : undefined
          };
          const existing = nextSessions.get(cascadeId);
          if (!existing || summary.updated >= existing.updated) {
            nextSessions.set(cascadeId, summary);
            nextSessionRoutes.set(cascadeId, {
              sessionId: cascadeId,
              cascadeId,
              projectId: linkProjectId,
              nativeProjectId: nativeProjId || nextProjectRoutes.get(linkProjectId)?.nativeProjectId || '',
              targetId: win.targetId,
              sshHost: win.sshHost || '',
              remoteHost,
              kind,
              ...summary
            });
          }
        }
      }));

      projectRoutes.clear();
      for (const [k, v] of nextProjectRoutes) projectRoutes.set(k, v);
      sessionRoutes.clear();
      for (const [k, v] of nextSessionRoutes) sessionRoutes.set(k, v);

      const projects = [...nextProjects.values()].sort((a, b) => {
        const pa = a.pinned ? 1 : 0;
        const pb = b.pinned ? 1 : 0;
        if (pa !== pb) return pb - pa;
        return a.name.localeCompare(b.name);
      });
      const sessions = [...nextSessions.values()].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.updated - a.updated) || a.id.localeCompare(b.id);
      });

      const transitions = [];
      if (hasInitialWorkspaceScan && typeof onSessionStatusChange === 'function') {
        for (const s of nextSessions.values()) {
          const prevStatus = lastSessionStatusById.get(s.id);
          if (prevStatus !== undefined && prevStatus !== s.status) {
            transitions.push({
              sessionId: realToDraft.get(s.id) || s.id,
              cascadeId: s.id,
              title: s.title,
              prevStatus,
              nextStatus: s.status
            });
          } else if (prevStatus === undefined && s.status === 'needsInput') {
            transitions.push({
              sessionId: realToDraft.get(s.id) || s.id,
              cascadeId: s.id,
              title: s.title,
              prevStatus: 'running',
              nextStatus: 'needsInput'
            });
          }
        }
      }
      lastSessionStatusById.clear();
      for (const s of nextSessions.values()) {
        lastSessionStatusById.set(s.id, s.status);
      }
      hasInitialWorkspaceScan = true;

      lastSnapshot = {
        projects,
        sessions,
        modelsByTarget,
        defaultModels,
        permissionPresetsByTarget,
        globalPermissionByTarget,
        defaultPermissionPresets,
        defaultGlobalPermission
      };

      for (const tr of transitions) {
        try {
          onSessionStatusChange(tr);
        } catch {}
      }

      return buildLinkState(lastSnapshot);
    })().finally(() => {
      refreshingPromise = null;
    });
    return refreshingPromise;
  }

  function resolveSessionTarget(phoneSessionId) {
    const id = String(phoneSessionId || '').trim();
    if (!id) throw new LinkRemoteError(LINK_ERRORS.notFound, 'Missing session id');
    const mappedReal = draftToReal.get(id);
    if (mappedReal) {
      const route = sessionRoutes.get(mappedReal);
      if (route) return { isDraft: false, phoneId: id, cascadeId: mappedReal, route, draft: drafts.get(id) || null };
      const draft = drafts.get(id);
      if (draft) {
        return {
          isDraft: false,
          phoneId: id,
          cascadeId: mappedReal,
          route: {
            sessionId: mappedReal,
            cascadeId: mappedReal,
            projectId: draft.projectId,
            nativeProjectId: draft.nativeProjectId,
            targetId: draft.targetId,
            sshHost: draft.sshHost,
            remoteHost: draft.remoteHost
          },
          draft
        };
      }
    }
    const route = sessionRoutes.get(id);
    if (route) return { isDraft: false, phoneId: id, cascadeId: route.cascadeId, route, draft: null };
    const draft = drafts.get(id);
    if (draft) return { isDraft: true, phoneId: id, cascadeId: '', route: null, draft };
    throw new LinkRemoteError(LINK_ERRORS.notFound, `No session ${id}`);
  }

  async function ensureSessionTarget(phoneSessionId) {
    try {
      return resolveSessionTarget(phoneSessionId);
    } catch {
      await refreshWorkspace();
      return resolveSessionTarget(phoneSessionId);
    }
  }

  async function ensureProjectRoute(projectId) {
    const id = String(projectId || '').trim();
    if (!id) throw new LinkRemoteError(LINK_ERRORS.notFound, 'Missing project id');
    if (projectRoutes.has(id)) return projectRoutes.get(id);
    await refreshWorkspace();
    const found = projectRoutes.get(id);
    if (!found) throw new LinkRemoteError(LINK_ERRORS.notFound, `No project ${id}`);
    return found;
  }

  function getModelsForTarget(targetId) {
    return lastSnapshot.modelsByTarget.get(targetId) || lastSnapshot.defaultModels || [];
  }

  function buildDraftBaseChoices(route) {
    const base = [];
    const targetId = route?.targetId || '';
    const permPresets = lastSnapshot.permissionPresetsByTarget.get(targetId) || lastSnapshot.defaultPermissionPresets || [];
    const liveProj = route?.projectId ? projectRoutes.get(route.projectId) : null;
    const globalPerm = liveProj?.permission
      || route?.permission
      || lastSnapshot.globalPermissionByTarget.get(targetId)
      || lastSnapshot.defaultGlobalPermission
      || '';
    if (permPresets.length) {
      base.push({
        kind: 'permission',
        selected: globalPerm || permPresets[0]?.id || 'default',
        options: permPresets.map(p => ({
          id: String(p.id || ''),
          label: String(p.label || p.id || ''),
          ...(p.description ? { description: String(p.description) } : {}),
          ...(p.caution === true ? { caution: true } : {})
        })).filter(p => p.id)
      });
    }
    base.push({
      kind: 'mode',
      selected: 'agent',
      options: [
        { id: 'agent', label: 'Agent', description: 'Execute directly and interactively' },
        { id: 'plan', label: 'Plan & Execute', description: 'Draft an implementation plan before executing' }
      ]
    });
    return base;
  }

  function toProjectRelativePosix(projectId, filePath) {
    const clean = String(filePath || '').replace(/\\/g, '/').trim();
    if (!clean) return '';
    const projRoute = projectRoutes.get(projectId);
    const root = String(projRoute?.path || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (!root) return clean;
    if (clean === root) return '';
    const prefix = `${root}/`;
    if (clean.startsWith(prefix)) return clean.slice(prefix.length);
    if (process.platform === 'win32' && clean.toLowerCase().startsWith(prefix.toLowerCase())) {
      return clean.slice(prefix.length);
    }
    return clean;
  }

  function nudgeFollowsForTarget(targetId) {
    if (!targetId) return;
    for (const attachment of peers.values()) {
      for (const [sid, follow] of attachment.follows.entries()) {
        try {
          const resolved = resolveSessionTarget(sid);
          const tid = resolved.isDraft ? resolved.draft?.targetId : resolved.route?.targetId;
          if (tid === targetId) follow.nudge();
        } catch {}
      }
    }
  }

  function nudgeFollowsForSession(cascadeId) {
    if (!cascadeId) return;
    for (const attachment of peers.values()) {
      for (const [sid, follow] of attachment.follows.entries()) {
        try {
          const resolved = resolveSessionTarget(sid);
          if (!resolved.isDraft && resolved.cascadeId === cascadeId) {
            follow.nudge();
          }
        } catch {}
      }
    }
  }

  function subagentMetaSignature(sub) {
    if (!sub || typeof sub !== 'object') return '';
    return JSON.stringify([
      sub.id || '',
      sub.status || '',
      sub.description || '',
      sub.title || '',
      sub.name || '',
      sub.role || '',
      sub.agentType || '',
      sub.model || '',
      sub.tokens ?? null,
      sub.toolUses ?? null,
      sub.lastTool || '',
      sub.activity || '',
      sub.durationMs ?? sub.duration ?? null,
      sub.startedAtMs ?? sub.startedAt ?? null,
      sub.updatedAtMs ?? sub.updatedAt ?? null,
      sub.stepCount ?? null,
      sub.result || '',
      sub.background === true
    ]);
  }

  function getOrCreateSubagentCacheEntry(cascadeId) {
    let entry = subagentCacheBySession.get(cascadeId);
    if (!entry) {
      entry = {
        byId: new Map(),
        order: [],
        hasRunning: false,
        lastFetchedAt: 0,
        lastRawSubSig: '',
        inflight: null,
        supported: true
      };
      subagentCacheBySession.set(cascadeId, entry);
    }
    return entry;
  }

  function fetchSubagentsForSession(route, cascadeId, { isZh = true } = {}) {
    if (!route?.targetId || !cascadeId || disposed) return Promise.resolve(null);
    const entry = getOrCreateSubagentCacheEntry(cascadeId);
    if (!entry.supported) return Promise.resolve(null);
    if (entry.inflight) return entry.inflight;

    const knownVersions = {};
    for (const [sid, rec] of entry.byId.entries()) {
      knownVersions[sid] = {
        stepCount: rec.stepCount,
        updatedAtMs: rec.updatedAtMs,
        status: rec.status
      };
    }

    const reqPayload = {
      maxSubagents: SUBAGENT_MAX_COUNT,
      maxSteps: SUBAGENT_MAX_STEPS,
      includeSteps: true,
      knownVersions
    };

    const req = callInWindow(
      route.targetId,
      'async function(raw){const [cid,req]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileReadSubagents==="function")return await m.mobileReadSubagents(cid,req);if(typeof a?.mobileReadSubagents==="function")return await a.mobileReadSubagents(cid,req);return {ok:false,unsupported:true};}',
      [cascadeId, reqPayload],
      { timeout: 6000 }
    ).then(res => {
      if (disposed) return null;
      if (!res || typeof res !== 'object') return null;
      if (res.unsupported === true) {
        entry.supported = false;
        entry.lastFetchedAt = Date.now();
        return null;
      }
      if (res.ok === false) {
        entry.lastFetchedAt = Date.now();
        return null;
      }
      const list = Array.isArray(res.subagents)
        ? res.subagents
        : (Array.isArray(res) ? res : null);
      if (!list) return null;

      const prevOrder = entry.order;
      const prevItemsById = new Map();
      for (const [sid, rec] of entry.byId.entries()) prevItemsById.set(sid, rec.agentItem);

      const nextById = new Map();
      const nextOrder = [];
      let nextHasRunning = false;

      for (const rawSub of list.slice(0, SUBAGENT_MAX_COUNT)) {
        if (!rawSub || typeof rawSub !== 'object') continue;
        const sid = String(rawSub.id || rawSub.conversationId || rawSub.cascadeId || '').trim();
        if (!sid || nextById.has(sid)) continue;

        const prev = entry.byId.get(sid) || null;
        const metaSig = subagentMetaSignature(rawSub);
        const stepCount = Number.isFinite(Number(rawSub.stepCount)) ? Math.round(Number(rawSub.stepCount)) : (prev?.stepCount ?? 0);
        const updatedAtMs = firstValidMs(rawSub.updatedAtMs, rawSub.updatedAt, rawSub.lastModifiedAtMs) ?? (prev?.updatedAtMs ?? 0);
        const status = normalizeSubagentStatus(rawSub.status, {
          running: rawSub.running === true,
          failed: rawSub.failed === true
        });
        if (status === 'running') nextHasRunning = true;

        let mergedSub;
        let agentItem;
        if (rawSub.unchanged === true && prev) {
          mergedSub = {
            ...prev.sub,
            ...rawSub,
            unchanged: false,
            steps: Array.isArray(rawSub.steps) ? rawSub.steps : prev.sub.steps
          };
          if (prev.isZh === isZh && prev.metaSig === metaSig) {
            agentItem = prev.agentItem;
          } else {
            agentItem = buildAgentItemFromSubagent(mergedSub, { isZh }) || prev.agentItem;
          }
        } else {
          mergedSub = (!Array.isArray(rawSub.steps) && prev?.sub?.steps)
            ? { ...rawSub, steps: prev.sub.steps }
            : rawSub;
          agentItem = buildAgentItemFromSubagent(mergedSub, { isZh });
        }
        if (!agentItem) continue;

        nextById.set(sid, {
          sub: mergedSub,
          agentItem,
          stepCount,
          updatedAtMs,
          status,
          metaSig,
          isZh
        });
        nextOrder.push(sid);
      }

      entry.byId = nextById;
      entry.order = nextOrder;
      entry.hasRunning = nextHasRunning;
      entry.lastFetchedAt = Date.now();

      let changed = nextOrder.length !== prevOrder.length;
      if (!changed) {
        for (let i = 0; i < nextOrder.length; i++) {
          const sid = nextOrder[i];
          if (sid !== prevOrder[i] || !deepEqual(prevItemsById.get(sid), nextById.get(sid)?.agentItem)) {
            changed = true;
            break;
          }
        }
      }
      if (changed) {
        nudgeFollowsForSession(cascadeId);
      }
      return entry;
    }).catch(() => null).finally(() => {
      if (entry.inflight === req) entry.inflight = null;
    });

    entry.inflight = req;
    return req;
  }

  async function resolveSubagentsForSession(route, cascadeId, { initialOpen = false, rawSubagents = null, rawTasks = null, isZh = true } = {}) {
    if (!route?.targetId || !cascadeId || disposed) return [];
    const entry = getOrCreateSubagentCacheEntry(cascadeId);

    let rawChanged = false;
    let rawHasRunning = false;
    let rawSubSig = '';
    const rawSubStatusById = new Map();
    if (Array.isArray(rawSubagents) && rawSubagents.length > 0) {
      const sigParts = [];
      for (const s of rawSubagents) {
        if (!s || typeof s !== 'object') continue;
        const sid = String(s.id || s.conversationId || '').trim();
        if (!sid) continue;
        const st = normalizeSubagentStatus(s.status, { running: s.running === true, failed: s.failed === true });
        rawSubStatusById.set(sid, st);
        if (st === 'running') rawHasRunning = true;
        const sc = Number.isFinite(Number(s.stepCount)) ? Math.round(Number(s.stepCount)) : 0;
        sigParts.push(`${sid}:${st}:${sc}`);
      }
      sigParts.sort();
      rawSubSig = sigParts.join('|');
      if (entry.lastFetchedAt > 0 && rawSubSig !== entry.lastRawSubSig) {
        rawChanged = true;
      }
    }
    if (!rawHasRunning && Array.isArray(rawTasks) && rawTasks.length > 0) {
      for (const t of rawTasks) {
        if (!t || typeof t !== 'object') continue;
        const k = String(t.kind || '').trim().toLowerCase();
        if (k !== 'agent' && k !== 'subagent') continue;
        const tid = String(t.id || t.toolUseId || '').trim();
        if (tid && rawSubStatusById.has(tid)) continue;
        if (normalizeSubagentStatus(t.status) === 'running') {
          rawHasRunning = true;
          break;
        }
      }
    }

    const now = Date.now();
    const age = entry.lastFetchedAt > 0 ? (now - entry.lastFetchedAt) : Infinity;
    const pollInterval = (entry.hasRunning || rawHasRunning) ? subagentActivePollMs : subagentIdlePollMs;
    const shouldFetch = entry.supported && (entry.lastFetchedAt === 0 || rawChanged || age >= pollInterval);

    if (shouldFetch) {
      entry.lastRawSubSig = rawSubSig;
      if (initialOpen && entry.lastFetchedAt === 0) {
        await Promise.race([
          fetchSubagentsForSession(route, cascadeId, { isZh }),
          new Promise(resolve => {
            const t = setTimeout(() => resolve(null), subagentInitialWaitMs);
            t.unref?.();
          })
        ]);
      } else {
        void fetchSubagentsForSession(route, cascadeId, { isZh });
      }
    }

    if (entry.order.length > 0) {
      const items = [];
      for (const sid of entry.order) {
        const rec = entry.byId.get(sid);
        if (!rec) continue;
        if (rec.isZh !== isZh) {
          const rebuilt = buildAgentItemFromSubagent(rec.sub, { isZh });
          if (rebuilt) {
            rec.agentItem = rebuilt;
            rec.isZh = isZh;
          }
        }
        if (rec.agentItem) items.push(rec.agentItem);
      }
      return items;
    }

    // Fallback when target window does not implement mobileReadSubagents yet or initial fetch timed out
    if (Array.isArray(rawSubagents) && rawSubagents.length > 0) {
      return rawSubagents
        .slice(0, SUBAGENT_MAX_COUNT)
        .map(s => buildAgentItemFromSubagent(s, { isZh }))
        .filter(Boolean);
    }

    return [];
  }

  function fetchQuotaForTarget(targetId, { force = false } = {}) {
    if (!targetId || disposed) return Promise.resolve(null);
    let entry = quotaCacheByTarget.get(targetId);
    if (!entry) {
      entry = { raw: null, fetchedAt: 0, inflight: null };
      quotaCacheByTarget.set(targetId, entry);
    }
    if (!force && entry.raw && (Date.now() - entry.fetchedAt) < QUOTA_CACHE_TTL_MS) {
      return Promise.resolve(entry.raw);
    }
    if (entry.inflight && !force) {
      return entry.inflight;
    }
    const req = callInWindow(
      targetId,
      'async function(raw){const [opts]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileGetQuota==="function")return await m.mobileGetQuota(opts);if(typeof a?.mobileGetQuota==="function")return await a.mobileGetQuota(opts);return null;}',
      [{ force: Boolean(force) }],
      { timeout: force ? 12000 : 5000 }
    ).then(res => {
      if (res && typeof res === 'object' && res.ok !== false) {
        entry.raw = res;
        entry.fetchedAt = Date.now();
        nudgeFollowsForTarget(targetId);
        return res;
      }
      if (force) entry.fetchedAt = Date.now();
      return entry.raw;
    }).catch(() => entry.raw).finally(() => {
      if (entry.inflight === req) entry.inflight = null;
    });
    entry.inflight = req;
    return req;
  }

  function getSelectedModelMeta(choices, fallbackModel = '') {
    const modelChoice = Array.isArray(choices) ? choices.find(c => c && c.kind === 'model') : null;
    const modelId = String(modelChoice?.selected || fallbackModel || '').trim();
    const opt = modelId && Array.isArray(modelChoice?.options)
      ? modelChoice.options.find(o => o && o.id === modelId)
      : null;
    return {
      modelId,
      modelLabel: String(opt?.label || '').trim()
    };
  }

  async function resolveQuotaForSession(targetId, rawQuota, choices, fallbackModel = '', { waitIfUncached = false } = {}) {
    const modelMeta = getSelectedModelMeta(choices, fallbackModel);
    if (rawQuota && typeof rawQuota === 'object') {
      const normalized = normalizeQuota(rawQuota, modelMeta);
      if (normalized) return normalized;
    }
    if (!targetId) return null;
    const cached = quotaCacheByTarget.get(targetId);
    const stale = !cached?.raw || (Date.now() - cached.fetchedAt) >= QUOTA_CACHE_TTL_MS;
    if (cached?.raw && !stale) {
      return normalizeQuota(cached.raw, modelMeta);
    }
    if (waitIfUncached && !cached?.raw) {
      const fetched = await Promise.race([
        fetchQuotaForTarget(targetId, { force: false }),
        new Promise(resolve => {
          const t = setTimeout(() => resolve(null), QUOTA_INITIAL_WAIT_MS);
          t.unref?.();
        })
      ]);
      if (fetched) return normalizeQuota(fetched, modelMeta);
    } else {
      void fetchQuotaForTarget(targetId, { force: false });
    }
    return cached?.raw ? normalizeQuota(cached.raw, modelMeta) : null;
  }

  async function readSessionData(phoneSessionId, { before = null, initialOpen = false, hoistToTailIds = null } = {}) {
    const target = await ensureSessionTarget(phoneSessionId);
    if (target.isDraft) {
      const draft = target.draft;
      const baseChoices = buildDraftBaseChoices(draft);
      const choices = normalizeChoices(baseChoices.length ? baseChoices : draft.choices, getModelsForTarget(draft.targetId), draft.selected);
      const quota = await resolveQuotaForSession(draft.targetId, null, choices, draft.selected?.model || '', { waitIfUncached: initialOpen });
      return {
        items: [],
        itemStepIndices: [],
        live: false,
        interaction: null,
        choices,
        changes: [],
        tasks: [],
        hasEarlier: false,
        goal: null,
        context: null,
        quota,
        queued: null,
        subagentIds: []
      };
    }

    const { route, cascadeId } = target;
    let raw = null;
    try {
      raw = await callInWindow(
        route.targetId,
        'async function(raw){const [cid,opts]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(!m&&!a)return null;if(typeof m?.mobileReadSession==="function")return await m.mobileReadSession(cid,opts);if(typeof a?.mobileReadSession==="function")return await a.mobileReadSession(cid,opts);if(typeof a?.conversations?.readTrajectory==="function")return await a.conversations.readTrajectory(cid,200);if(typeof a?.petReadTrajectory==="function")return await a.petReadTrajectory(cid,200);return null;}',
        [cascadeId, before != null ? { before } : {}],
        { timeout: 6000 }
      );
    } catch (err) {
      throw new LinkRemoteError(LINK_ERRORS.unreachable, err?.message || 'Failed to read session');
    }
    if (!raw || typeof raw !== 'object') {
      throw new LinkRemoteError(LINK_ERRORS.notFound, `Session ${cascadeId} unavailable`);
    }

    const liveObj = raw.live && typeof raw.live === 'object' ? raw.live : null;
    const isLive = liveObj ? Boolean(liveObj.running) : Boolean(raw.live ?? raw.running);
    const liveStatus = buildLiveStatusFromObject(liveObj, raw.liveStatus);
    const pendingPlan = raw.pendingPlan && typeof raw.pendingPlan === 'object' ? raw.pendingPlan : null;
    if (pendingPlan?.awaiting) pendingPlanBySession.set(cascadeId, pendingPlan);
    else pendingPlanBySession.delete(cascadeId);

    const isZh = isChineseLocale(ctx);
    const subagentItems = await resolveSubagentsForSession(route, cascadeId, {
      initialOpen,
      rawSubagents: raw.subagents,
      rawTasks: raw.tasks,
      isZh
    });

    const sourceSteps = Array.isArray(raw.items)
      ? raw.items
      : (Array.isArray(raw.steps)
        ? raw.steps
        : (Array.isArray(raw.messages) ? raw.messages : null));

    const convertWithHoist = hoistIds => {
      if (!sourceSteps) return { items: [], itemStepIndices: [] };
      return stepsToChatItemsWithMeta(sourceSteps, {
        live: isLive,
        liveStatus,
        pendingPlan,
        isZh,
        subagents: subagentItems.length ? subagentItems : null,
        hoistToTailIds: hoistIds
      });
    };

    const converted = convertWithHoist(hoistToTailIds);

    const interaction = encodeInteraction(raw.interaction || raw.pendingInteraction || null);
    const choices = normalizeChoices(raw.choices, getModelsForTarget(route.targetId));
    const rawChanges = Array.isArray(raw.changes) ? raw.changes : [];
    const changes = rawChanges
      .filter(c => c && typeof c === 'object' && (c.path || c.uri))
      .map(c => {
        const rawPath = String(c.path || parseFolderUriPath(c.uri || '', { isRemote: Boolean(route.remoteHost) })).replace(/\\/g, '/');
        const entry = {
          path: toProjectRelativePosix(route.projectId, rawPath) || rawPath,
          added: Number(c.added) || 0,
          removed: Number(c.removed) || 0
        };
        if (c.kind === 'added' || c.kind === 'deleted') entry.kind = c.kind;
        return entry;
      });

    if (route.projectId) {
      if (!sessionChangesByProject.has(route.projectId)) {
        sessionChangesByProject.set(route.projectId, new Map());
      }
      const perSession = sessionChangesByProject.get(route.projectId);
      if (rawChanges.length) {
        perSession.set(cascadeId, rawChanges.map(c => ({
          path: String(c.path || parseFolderUriPath(c.uri || '', { isRemote: Boolean(route.remoteHost) })).replace(/\\/g, '/'),
          kind: c.kind || (c.added > 0 && !(Number(c.removed) > 0) && c.isNew ? 'added' : 'modified'),
          ...(typeof c.original === 'string' ? { original: c.original } : {})
        })));
      } else {
        perSession.delete(cascadeId);
      }
    }

    const rawStepList = Array.isArray(raw.steps) ? raw.steps : (Array.isArray(raw.messages) ? raw.messages : []);
    const normalizedTaskBundle = normalizeTasks(raw.tasks, rawStepList, subagentItems);
    if (normalizedTaskBundle.outputs.size > 0) {
      taskFallbackOutputBySession.set(cascadeId, normalizedTaskBundle.outputs);
    } else {
      taskFallbackOutputBySession.delete(cascadeId);
    }
    const tasks = normalizedTaskBundle.tasks;
    const context = normalizeContextUsage(raw.context || raw.contextUsage || null);
    const quota = await resolveQuotaForSession(route.targetId, raw.quota || null, choices, route.model || '', { waitIfUncached: initialOpen });
    const queued = normalizeQueuedMessages(raw.queued);

    return {
      items: converted.items,
      itemStepIndices: converted.itemStepIndices,
      live: isLive,
      interaction,
      choices,
      changes,
      tasks,
      hasEarlier: Boolean(raw.hasEarlier ?? raw.earlier),
      goal: raw.goal && typeof raw.goal === 'object' ? raw.goal : null,
      context,
      quota,
      queued,
      subagentIds: subagentItems.map(s => s.id),
      rebuildWithHoist: convertWithHoist
    };
  }

  // --- Follow subscription per peer/session ----------------------------------

  function matchHaveDigests(have, allItems, windowSize) {
    if (!Array.isArray(have) || !have.length) return null;
    const total = allItems.length;
    if (!total) return null;
    const lowest = Math.max(0, windowSize != null ? total - have.length - windowSize : total - have.length - 200);
    const digestCache = new Map();
    const digestAt = idx => {
      if (!digestCache.has(idx)) digestCache.set(idx, digestFn(allItems[idx]));
      return digestCache.get(idx);
    };
    let best = null;
    for (let from = total - 1; from >= lowest; from--) {
      if (digestAt(from) !== have[0]) continue;
      let same = 1;
      while (same < have.length && from + same < total && digestAt(from + same) === have[same]) {
        same++;
      }
      if (!best || same > best.same) best = { from, same };
      if (same === have.length) break;
    }
    if (best && windowSize != null && total - (best.from + best.same) > windowSize) {
      return null;
    }
    return best;
  }

  function buildSessionUpdateObject(phoneSessionId, data, { start, count, items, earlier }) {
    const update = {
      session: phoneSessionId,
      start,
      count,
      items,
      live: Boolean(data.live),
      choices: data.choices || [],
      changes: data.changes || []
    };
    if (data.interaction) update.interaction = data.interaction;
    if (Array.isArray(data.tasks) && data.tasks.length) update.tasks = data.tasks;
    if (typeof earlier === 'boolean') update.earlier = earlier;
    if (data.goal) update.goal = data.goal;
    if (data.context) update.context = data.context;
    if (data.quota) update.quota = data.quota;
    if (Array.isArray(data.queued)) update.queued = data.queued;
    return update;
  }

  function createFollow(peer, phoneSessionId, { windowSize = null, peerAcks = acks } = {}) {
    const slimmer = slimmerFactory();
    const state = {
      peer,
      sessionId: phoneSessionId,
      window: Number.isInteger(windowSize) && windowSize > 0 ? windowSize : null,
      acks: Boolean(peerAcks),
      from: 0,
      allItems: [],
      allStepIndices: [],
      hoistToTailIds: new Set(),
      sent: [],
      lastMeta: null,
      slimmer,
      seq: 0,
      acked: 0,
      sending: false,
      dirty: false,
      disposed: false,
      timer: null
    };

    const isPaused = () => state.sending || (state.acks && (state.seq - state.acked) >= maxInFlight);

    function metaTuple(data, earlier) {
      return [
        earlier ?? null,
        data.goal || null,
        data.context || null,
        Boolean(data.live),
        data.interaction || null,
        data.choices || [],
        data.changes || [],
        data.tasks || [],
        data.quota || null,
        data.queued ?? null
      ];
    }

    function hoistEarlySubagents(data, scanLimit) {
      if (!Array.isArray(data.subagentIds) || data.subagentIds.length === 0) {
        return;
      }
      const subIdSet = new Set(data.subagentIds);
      const stepIndices = Array.isArray(data.itemStepIndices) ? data.itemStepIndices : [];
      // Track running unmounted tail subagents (e.g., compacted-out) so finishing mid-follow won't abruptly vanish.
      for (let i = 0; i < data.items.length; i++) {
        const it = data.items[i];
        if (stepIndices[i] === -1 && it?.t === 'agent' && it.id && it.status === 'running' && subIdSet.has(it.id)) {
          state.hoistToTailIds.add(it.id);
        }
      }
      if (state.window == null || scanLimit <= 0 || typeof data.rebuildWithHoist !== 'function') {
        return;
      }
      const limit = Math.min(scanLimit, data.items.length);
      let addedHoist = false;
      for (let i = 0; i < limit; i++) {
        const it = data.items[i];
        if (it?.t === 'agent' && it.id && it.status === 'running' && subIdSet.has(it.id) && !state.hoistToTailIds.has(it.id)) {
          state.hoistToTailIds.add(it.id);
          addedHoist = true;
        }
      }
      if (addedHoist) {
        const rebuilt = data.rebuildWithHoist(state.hoistToTailIds);
        data.items = rebuilt.items;
        data.itemStepIndices = rebuilt.itemStepIndices;
      }
    }

    async function start(have = []) {
      const data = await readSessionData(phoneSessionId, {
        initialOpen: true,
        hoistToTailIds: state.hoistToTailIds
      });
      // Hoist only running subagent cards clipped before the initial window to the tail so
      // active workers stay visible without pinning old completed subagents to the bottom.
      hoistEarlySubagents(data, state.window != null ? Math.max(0, data.items.length - state.window) : 0);
      state.allItems = data.items;
      state.allStepIndices = data.itemStepIndices || [];
      const total = data.items.length;

      let matched = null;
      if (Array.isArray(have) && have.length) {
        matched = matchHaveDigests(have, data.items, state.window);
      }

      let startIdx = 0;
      if (matched && matched.from + matched.same <= total) {
        state.from = matched.from;
        startIdx = matched.same;
      } else {
        state.from = state.window != null ? Math.max(0, total - state.window) : 0;
        startIdx = 0;
      }

      const visible = data.items.slice(state.from);
      const earlier = state.window != null ? (state.from > 0 || Boolean(data.hasEarlier)) : undefined;
      const update = buildSessionUpdateObject(phoneSessionId, data, {
        start: startIdx,
        count: visible.length,
        items: visible.slice(startIdx),
        earlier
      });
      state.sent = visible;
      state.lastMeta = metaTuple(data, earlier);

      const wire = slimmer.encode(update, { full: true });
      schedulePoll();
      return wire;
    }

    function currentPollInterval() {
      const att = peers.get(peer);
      return att?.away ? awayPollMs : sessionPollMs;
    }

    function schedulePoll(delay = currentPollInterval()) {
      if (state.disposed || state.timer) return;
      state.timer = setTimeout(() => {
        state.timer = null;
        void pollOnce();
      }, Math.max(10, delay));
      state.timer.unref?.();
    }

    async function pollOnce() {
      if (state.disposed) return;
      if (isPaused()) {
        state.dirty = true;
        return;
      }
      state.sending = true;
      state.dirty = false;
      try {
        const data = await readSessionData(phoneSessionId, {
          hoistToTailIds: state.hoistToTailIds
        });
        if (state.disposed) return;
        // If newly fetched subagents upgraded an item before state.from, hoist them to tail so they become visible.
        hoistEarlySubagents(data, state.from);
        state.allItems = data.items;
        state.allStepIndices = data.itemStepIndices || [];
        const total = data.items.length;
        let full = false;
        if (total < state.from) {
          state.from = total;
          full = true;
        }
        const visible = data.items.slice(state.from);
        const count = visible.length;
        let startIdx = 0;
        if (!full) {
          while (startIdx < state.sent.length && startIdx < count && deepEqual(state.sent[startIdx], visible[startIdx])) {
            startIdx++;
          }
        }
        const earlier = state.window != null ? (state.from > 0 || Boolean(data.hasEarlier)) : undefined;
        const nextMeta = metaTuple(data, earlier);
        const unchanged = !full && startIdx === count && state.sent.length === count && deepEqual(nextMeta, state.lastMeta);

        if (!unchanged) {
          const before = !full && startIdx < count && startIdx < state.sent.length ? state.sent[startIdx] : undefined;
          const update = buildSessionUpdateObject(phoneSessionId, data, {
            start: startIdx,
            count,
            items: visible.slice(startIdx),
            earlier
          });
          const wire = slimmer.encode(update, { full, before });
          if (state.acks) wire.seq = ++state.seq;
          state.sent = visible;
          state.lastMeta = nextMeta;
          await Promise.resolve(peer.emit(LINK_EVENTS.session, wire));
        }
      } catch {
        // Keep subscription alive across transient window glitches
      } finally {
        state.sending = false;
        if (!state.disposed) {
          if (state.dirty && !isPaused()) {
            state.dirty = false;
            schedulePoll(20);
          } else {
            schedulePoll(currentPollInterval());
          }
        }
      }
    }

    async function earlier(count = 50) {
      if (state.window == null) {
        throw new LinkRemoteError(LINK_ERRORS.bad, 'Session was not opened with a window');
      }
      const reqCount = Math.max(0, Number(count) || 50);
      const n = Math.min(reqCount, state.from);
      const slice = state.allItems.slice(state.from - n, state.from);
      state.sent = [...slice, ...state.sent];
      state.from -= n;
      return {
        items: slice,
        earlier: state.from > 0
      };
    }

    function ack(seq) {
      const n = Number(seq);
      if (state.disposed || !Number.isInteger(n) || n <= state.acked || n > state.seq) return;
      state.acked = n;
      if (state.dirty && !isPaused()) {
        state.dirty = false;
        schedulePoll(10);
      }
    }

    function nudge() {
      if (state.disposed) return;
      if (isPaused()) {
        state.dirty = true;
        return;
      }
      if (state.timer) {
        clearTimeout(state.timer);
        state.timer = null;
      }
      schedulePoll(10);
    }

    function resolveUserStepIndex(phoneIndex) {
      if (!Number.isInteger(phoneIndex) || phoneIndex < 0) return null;
      const globalIdx = state.from + phoneIndex;
      if (globalIdx < 0 || globalIdx >= state.allItems.length) return null;
      const item = state.allItems[globalIdx];
      if (!item || item.t !== 'user') return null;
      const stepIndex = state.allStepIndices[globalIdx];
      return Number.isInteger(stepIndex) && stepIndex >= 0 ? stepIndex : null;
    }

    function dispose() {
      if (state.disposed) return;
      state.disposed = true;
      if (state.timer) {
        clearTimeout(state.timer);
        state.timer = null;
      }
    }

    return { start, earlier, ack, nudge, resolveUserStepIndex, getFrom: () => state.from, dispose };
  }

  // --- State broadcasting (150ms throttle) -----------------------------------

  function scheduleStatePush(attachment) {
    if (disposed || attachment.disposed) return;
    if (attachment.stateSending) {
      attachment.stateDirty = true;
      return;
    }
    if (attachment.stateTimer) return;
    attachment.stateTimer = setTimeout(() => {
      attachment.stateTimer = null;
      void flushStatePush(attachment);
    }, stateThrottleMs);
    attachment.stateTimer.unref?.();
  }

  async function flushStatePush(attachment) {
    if (disposed || attachment.disposed || attachment.stateSending) return;
    const nextState = buildLinkState(lastSnapshot);
    if (attachment.lastStateSent && deepEqual(nextState, attachment.lastStateSent)) return;
    attachment.lastStateSent = nextState;
    attachment.stateSending = true;
    attachment.stateDirty = false;
    try {
      await Promise.resolve(attachment.peer.emit(LINK_EVENTS.state, nextState));
    } catch {} finally {
      attachment.stateSending = false;
      if (attachment.stateDirty && !disposed && !attachment.disposed) {
        attachment.stateDirty = false;
        scheduleStatePush(attachment);
      }
    }
  }

  function broadcastStateChanged() {
    for (const attachment of peers.values()) {
      scheduleStatePush(attachment);
    }
  }

  function refreshAndBroadcast() {
    void refreshWorkspace().then(() => broadcastStateChanged()).catch(() => {});
  }

  function ensureStatePolling() {
    if (disposed || peers.size === 0 || statePollTimer || statePollMs <= 0) return;
    statePollTimer = setInterval(() => {
      if (disposed || peers.size === 0) return;
      refreshAndBroadcast();
    }, statePollMs);
    statePollTimer.unref?.();
  }

  function stopStatePollingIfIdle() {
    if (peers.size === 0 && statePollTimer) {
      clearInterval(statePollTimer);
      statePollTimer = null;
    }
  }

  // --- Send / draft materialization ------------------------------------------

  async function materializeConversation(route, { model = '', title = '' } = {}) {
    const liveProj = route?.projectId ? projectRoutes.get(route.projectId) : null;
    const rawNativeId = String(liveProj?.nativeProjectId || route?.nativeProjectId || '').trim();
    const isNoProject = !rawNativeId || rawNativeId === 'outside-of-project' || rawNativeId === 'standalone';
    const folderUri = String(liveProj?.folderUri || route?.folderUri || '').trim();
    const projectPath = String(liveProj?.path || route?.path || '').trim();
    const payload = {
      projectId: isNoProject ? '' : rawNativeId,
      folderUri: isNoProject ? '' : folderUri,
      ...(projectPath && !isNoProject ? { path: projectPath } : {}),
      model: model || '',
      title: title || ''
    };
    const res = await callInWindow(
      route.targetId,
      'async function(raw){const [payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(!m&&!a)throw new Error("Adapter unavailable");if(typeof m?.mobileCreateConversation==="function")return await m.mobileCreateConversation(payload);if(typeof a?.mobileCreateConversation==="function")return await a.mobileCreateConversation(payload);if(typeof a?.conversations?.create==="function")return await a.conversations.create(payload);if(typeof a?.petCreateConversation==="function")return await a.petCreateConversation(payload);throw new Error("Create conversation unsupported");}',
      [payload],
      { timeout: 10000 }
    );
    const cascadeId = String(res?.cascadeId || res?.id || '').trim();
    if (!cascadeId) throw new LinkRemoteError(LINK_ERRORS.unsupported, res?.error || 'Failed to create conversation');
    return cascadeId;
  }

  async function executeSend(peer, params) {
    if (params?.bot != null) {
      throw new LinkRemoteError(LINK_ERRORS.unsupported, 'Bots are not supported');
    }
    const rawText = typeof params?.text === 'string' ? params.text.trim() : '';
    const rawImages = normalizeImages(params?.images);
    if (!rawText && !rawImages.length) return null;

    const mentions = dedupeMentionPaths(params?.mentions);
    const now = params?.now === true;

    let phoneSessionId = '';
    let cascadeId = '';
    let targetId = '';
    let selectedModel = '';
    let draftUsed = null;

    if (typeof params?.session === 'string' && params.session.trim()) {
      const resolved = await ensureSessionTarget(params.session);
      phoneSessionId = resolved.phoneId;
      if (resolved.isDraft) {
        draftUsed = resolved.draft;
        targetId = draftUsed.targetId;
        selectedModel = draftUsed.selected?.model || '';
        cascadeId = await materializeConversation(draftUsed, { model: selectedModel });
        draftUsed.realCascadeId = cascadeId;
        draftToReal.set(draftUsed.id, cascadeId);
        realToDraft.set(cascadeId, draftUsed.id);
        sessionRoutes.set(cascadeId, {
          sessionId: cascadeId,
          cascadeId,
          projectId: draftUsed.projectId,
          nativeProjectId: draftUsed.nativeProjectId,
          targetId: draftUsed.targetId,
          sshHost: draftUsed.sshHost,
          remoteHost: draftUsed.remoteHost,
          kind: draftUsed.kind,
          title: rawText.slice(0, 60) || 'New chat',
          updated: Date.now(),
          status: 'running',
          unread: false,
          pinned: false,
          model: selectedModel || undefined
        });
        for (const [kind, option] of Object.entries(draftUsed.selected || {})) {
          if (kind === 'model' || !option) continue;
          await callInWindow(
            targetId,
            'async function(raw){const [cid,choice]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileChoose==="function")return await m.mobileChoose(cid,choice);if(typeof a?.mobileChoose==="function")return await a.mobileChoose(cid,choice);return null;}',
            [cascadeId, { kind, option }],
            { timeout: 3000 }
          ).catch(() => {});
        }
      } else {
        cascadeId = resolved.cascadeId;
        targetId = resolved.route.targetId;
      }
    } else if (typeof params?.project === 'string' && params.project.trim()) {
      const projRoute = await ensureProjectRoute(params.project);
      targetId = projRoute.targetId;
      cascadeId = await materializeConversation(projRoute);
      phoneSessionId = cascadeId;
      sessionRoutes.set(cascadeId, {
        sessionId: cascadeId,
        cascadeId,
        projectId: projRoute.projectId,
        nativeProjectId: projRoute.nativeProjectId,
        targetId: projRoute.targetId,
        sshHost: projRoute.sshHost,
        remoteHost: projRoute.remoteHost,
        kind: projRoute.kind,
        title: rawText.slice(0, 60) || 'New chat',
        updated: Date.now(),
        status: 'running',
        unread: false,
        pinned: false
      });
    } else {
      throw new LinkRemoteError(LINK_ERRORS.notFound, 'No session nor project');
    }

    // Native mobileSendMessage injects mobile style cleanly via hidden DynamicContextScopeItem;
    // fallback petSendMessage appends inline <system-reminder> which stepToChatItems strips.
    const fallbackText = injectPhoneStyleReminder(rawText);
    const sendPayload = {
      text: rawText,
      images: rawImages,
      mentions,
      now,
      mobileStyle: true
    };

    const res = await callInWindow(
      targetId,
      'async function(raw){const [cid,sendPayload,nowFlag,fallbackText]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(!m&&!a)throw new Error("Adapter unavailable");if(typeof m?.mobileSendMessage==="function")return await m.mobileSendMessage(cid,sendPayload);if(typeof a?.mobileSendMessage==="function")return await a.mobileSendMessage(cid,sendPayload);const sendFn=typeof a?.conversations?.send==="function"?a.conversations.send:(typeof a?.petSendMessage==="function"?a.petSendMessage:null);const cancelFn=typeof a?.conversations?.cancel==="function"?a.conversations.cancel:(typeof a?.petCancelConversation==="function"?a.petCancelConversation:null);if(sendFn){if(nowFlag&&cancelFn){try{await cancelFn(cid);}catch{}}return await sendFn(cid,fallbackText);}throw new Error("Send message unsupported");}',
      [cascadeId, sendPayload, now, fallbackText],
      { timeout: 15000 }
    );
    if (res && res.ok === false) {
      throw mapAdapterError(res, 'Failed to send message');
    }

    const attachment = peers.get(peer);
    attachment?.follows?.get(phoneSessionId)?.nudge();
    refreshAndBroadcast();

    return { session: phoneSessionId };
  }

  async function resolveUserStepIndexForRpc(attachment, resolved, rawIndex) {
    const reqIndex = Number(rawIndex);
    if (!Number.isInteger(reqIndex) || reqIndex < 0) {
      throw new LinkRemoteError(LINK_ERRORS.notFound, 'No message there');
    }
    const follow = attachment?.follows?.get(resolved.phoneId);
    if (follow) {
      const mapped = follow.resolveUserStepIndex(reqIndex);
      if (mapped != null) return mapped;
    }
    const data = await readSessionData(resolved.phoneId);
    const baseFrom = follow ? follow.getFrom() : 0;
    const globalIdx = baseFrom + reqIndex;
    if (globalIdx < 0 || globalIdx >= data.items.length || data.items[globalIdx]?.t !== 'user') {
      throw new LinkRemoteError(LINK_ERRORS.notFound, 'No message there');
    }
    const stepIndex = data.itemStepIndices?.[globalIdx];
    if (!Number.isInteger(stepIndex) || stepIndex < 0) {
      throw new LinkRemoteError(LINK_ERRORS.notFound, 'No message there');
    }
    return stepIndex;
  }

  function mapAdapterError(res, fallbackMsg) {
    const code = res?.unsupported
      ? LINK_ERRORS.unsupported
      : (res?.notFound ? LINK_ERRORS.notFound : (res?.busy ? LINK_ERRORS.busy : LINK_ERRORS.bad));
    return new LinkRemoteError(code, res?.error || fallbackMsg);
  }

  async function readTaskOutputSnapshot(resolved, taskId) {
    if (resolved.isDraft) {
      return { text: '', offset: 0, running: false };
    }
    let res = null;
    try {
      res = await callInWindow(
        resolved.route.targetId,
        'async function(raw){const [cid,tid]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileReadTaskOutput==="function")return await m.mobileReadTaskOutput(cid,tid);if(typeof a?.mobileReadTaskOutput==="function")return await a.mobileReadTaskOutput(cid,tid);return null;}',
        [resolved.cascadeId, taskId],
        { timeout: 6000 }
      );
    } catch {
      res = null;
    }
    if (res && res.ok === true && typeof res.text === 'string') {
      const fullText = res.text;
      const offset = Number.isInteger(res.offset) && res.offset >= 0 ? res.offset : fullText.length;
      return {
        text: fullText,
        offset,
        running: res.status === 'running' || res.running === true
      };
    }

    let fallbackMap = taskFallbackOutputBySession.get(resolved.cascadeId);
    if (!fallbackMap || !fallbackMap.has(taskId)) {
      await readSessionData(resolved.phoneId).catch(() => null);
      fallbackMap = taskFallbackOutputBySession.get(resolved.cascadeId);
    }
    const fallbackText = fallbackMap?.get(taskId) || '';
    return {
      text: fallbackText,
      offset: fallbackText.length,
      running: false
    };
  }

  function createOutputWatch(peer, phoneSessionId, resolved, taskId, initial) {
    let disposedWatch = false;
    let timer = null;
    let polling = false;
    let prevText = String(initial.text || '');
    let prevOffset = Number.isInteger(initial.offset) && initial.offset >= 0 ? initial.offset : prevText.length;

    function nextInterval() {
      const att = peers.get(peer);
      return att?.away ? awayPollMs : outputWatchMs;
    }

    function schedule() {
      if (disposedWatch || disposed || timer) return;
      timer = setTimeout(() => {
        timer = null;
        void tick();
      }, Math.max(25, nextInterval()));
      timer.unref?.();
    }

    async function tick() {
      if (disposedWatch || disposed || polling) return;
      polling = true;
      try {
        const snap = await readTaskOutputSnapshot(resolved, taskId);
        if (disposedWatch || disposed) return;
        const nextText = String(snap.text || '');
        const nextOffset = Number.isInteger(snap.offset) && snap.offset >= 0 ? snap.offset : nextText.length;

        if (nextOffset === prevOffset && nextText === prevText) {
          return;
        }

        let payload;
        const delta = nextOffset - prevOffset;
        if (
          delta > 0
          && delta <= MAX_OUTPUT_CHARS
          && nextText.length >= delta
          && (
            (prevText.length <= nextText.length && nextText.startsWith(prevText))
            || (nextText.length >= MAX_OUTPUT_CHARS && prevText.endsWith(nextText.slice(0, nextText.length - delta)))
          )
        ) {
          const appended = nextText.slice(nextText.length - delta);
          payload = {
            session: phoneSessionId,
            task: taskId,
            offset: nextOffset,
            text: appended
          };
        } else {
          payload = {
            session: phoneSessionId,
            task: taskId,
            offset: nextOffset,
            text: truncateTail(nextText, MAX_OUTPUT_CHARS),
            reset: true
          };
        }
        prevText = nextText;
        prevOffset = nextOffset;
        await Promise.resolve(peer.emit(LINK_EVENTS.output, payload));
      } catch {
        // Keep output watch resilient to transient window glitches.
      } finally {
        polling = false;
        if (!disposedWatch && !disposed) schedule();
      }
    }

    schedule();
    return {
      dispose() {
        if (disposedWatch) return;
        disposedWatch = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      }
    };
  }

  function setPeerAway(peer, away) {
    const attachment = peers.get(peer);
    if (!attachment || attachment.disposed) return;
    const nextAway = Boolean(away);
    const wasAway = Boolean(attachment.away);
    attachment.away = nextAway;
    if (wasAway && !nextAway) {
      for (const follow of attachment.follows.values()) {
        follow.nudge();
      }
      void refreshWorkspace().then(() => scheduleStatePush(attachment)).catch(() => {});
    }
  }

  // --- Complete Phase 1 + Phase 2 + Phase 3 RPC dispatcher -------------------

  async function handleRpc(peer, method, rawParams = {}) {
    const params = rawParams && typeof rawParams === 'object' ? rawParams : {};
    const attachment = peers.get(peer) || null;

    if (method === 'setMe') return null;
    if (UNSUPPORTED_METHODS.has(method)) {
      throw new LinkRemoteError(LINK_ERRORS.unsupported, `${method} is not supported`);
    }

    switch (method) {
      case 'state': {
        const state = await refreshWorkspace();
        if (attachment) attachment.lastStateSent = state;
        return state;
      }

      case 'open': {
        const sessionId = String(params.session || '').trim();
        if (!sessionId) throw new LinkRemoteError(LINK_ERRORS.notFound, 'Missing session id');
        await ensureSessionTarget(sessionId);
        const windowSize = Number.isInteger(params.window) && params.window > 0 ? params.window : null;
        const have = Array.isArray(params.have) ? params.have.filter(x => typeof x === 'string') : [];
        if (attachment) {
          attachment.follows.get(sessionId)?.dispose();
          const follow = createFollow(peer, sessionId, { windowSize, peerAcks: attachment.acks });
          attachment.follows.set(sessionId, follow);
          return follow.start(have);
        }
        const transient = createFollow(peer, sessionId, { windowSize, peerAcks: acks });
        try {
          return await transient.start(have);
        } finally {
          transient.dispose();
        }
      }

      case 'earlier': {
        const sessionId = String(params.session || '').trim();
        const follow = attachment?.follows?.get(sessionId);
        if (!follow) {
          throw new LinkRemoteError(LINK_ERRORS.notFound, `Session ${sessionId} is not followed`);
        }
        const count = Number.isInteger(params.count) ? params.count : 50;
        return follow.earlier(count);
      }

      case 'close': {
        const sessionId = String(params.session || '').trim();
        if (sessionId && attachment) {
          attachment.follows.get(sessionId)?.dispose();
          attachment.follows.delete(sessionId);
        }
        return null;
      }

      case 'send': {
        const msgId = typeof params.id === 'string' && params.id ? params.id : '';
        if (!msgId) return executeSend(peer, params);
        const key = `${peerIdOf(peer)}/${msgId}`;
        if (takenSends.has(key)) return takenSends.get(key);
        const promise = executeSend(peer, params);
        takenSends.set(key, promise);
        if (takenSends.size > TAKEN_IDEMPOTENCY_LIMIT) {
          const oldest = takenSends.keys().next().value;
          if (oldest !== undefined) takenSends.delete(oldest);
        }
        try {
          return await promise;
        } catch (err) {
          takenSends.delete(key);
          throw err;
        }
      }

      case 'stop': {
        const resolved = await ensureSessionTarget(params.session);
        if (resolved.isDraft) return null;
        await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid]=JSON.parse(raw);const a=globalThis.__agyNativeAdapter;if(typeof a?.conversations?.cancel==="function")return await a.conversations.cancel(cid);if(typeof a?.petCancelConversation==="function")return await a.petCancelConversation(cid);if(typeof a?.cancelInvocation==="function")return await a.cancelInvocation(cid);return null;}',
          [resolved.cascadeId],
          { timeout: 5000 }
        );
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        refreshAndBroadcast();
        return null;
      }

      case 'draft': {
        const projRoute = await ensureProjectRoute(params.project);
        const draftId = `draft-${runTag}-${draftCounter++}`;
        const models = getModelsForTarget(projRoute.targetId);
        const baseChoices = buildDraftBaseChoices(projRoute);
        drafts.set(draftId, {
          id: draftId,
          projectId: projRoute.projectId,
          nativeProjectId: projRoute.nativeProjectId,
          path: projRoute.path || '',
          folderUri: projRoute.folderUri,
          permission: projRoute.permission || '',
          targetId: projRoute.targetId,
          sshHost: projRoute.sshHost,
          remoteHost: projRoute.remoteHost,
          kind: projRoute.kind,
          choices: normalizeChoices(baseChoices, models),
          selected: {},
          realCascadeId: '',
          createdAt: Date.now()
        });
        return { session: draftId };
      }

      case 'rename': {
        const resolved = await ensureSessionTarget(params.session);
        const title = String(params.title || '').trim();
        if (resolved.isDraft) return null;
        await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,title]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileMutateSession==="function")return await m.mobileMutateSession(cid,"rename",{title});if(typeof a?.mobileMutateSession==="function")return await a.mobileMutateSession(cid,"rename",{title});if(typeof a?.updateConversationAnnotations==="function")return await a.updateConversationAnnotations([cid],{title});throw new Error("rename unsupported");}',
          [resolved.cascadeId, title],
          { timeout: 5000 }
        );
        refreshAndBroadcast();
        return null;
      }

      case 'pin': {
        const resolved = await ensureSessionTarget(params.session);
        const pinned = params.pinned === true;
        if (resolved.isDraft) return null;
        await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,pinned]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileMutateSession==="function")return await m.mobileMutateSession(cid,"pin",{pinned});if(typeof a?.mobileMutateSession==="function")return await a.mobileMutateSession(cid,"pin",{pinned});if(typeof a?.updateConversationAnnotations==="function")return await a.updateConversationAnnotations([cid],{pinned});throw new Error("pin unsupported");}',
          [resolved.cascadeId, pinned],
          { timeout: 5000 }
        );
        refreshAndBroadcast();
        return null;
      }

      case 'pinProject': {
        const projRoute = await ensureProjectRoute(params.project);
        const pinned = params.pinned === true;
        pinnedProjectsLocal.set(projRoute.projectId, pinned);
        await callInWindow(
          projRoute.targetId,
          'async function(raw){const [payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileMutateSession==="function")return await m.mobileMutateSession("","pinProject",payload);if(typeof a?.mobileMutateSession==="function")return await a.mobileMutateSession("","pinProject",payload);if(typeof a?.setSidebarProjectPin==="function")return a.setSidebarProjectPin(payload.projectId,payload.pinned);return null;}',
          [{ projectId: projRoute.nativeProjectId, path: projRoute.path, pinned }],
          { timeout: 5000 }
        ).catch(() => {});
        refreshAndBroadcast();
        return null;
      }

      case 'archive': {
        const resolved = await ensureSessionTarget(params.session);
        if (resolved.isDraft) {
          drafts.delete(resolved.phoneId);
          return null;
        }
        await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileMutateSession==="function")return await m.mobileMutateSession(cid,"archive",{archived:true});if(typeof a?.mobileMutateSession==="function")return await a.mobileMutateSession(cid,"archive",{archived:true});if(typeof a?.updateConversationAnnotations==="function")return await a.updateConversationAnnotations([cid],{archived:true});throw new Error("archive unsupported");}',
          [resolved.cascadeId],
          { timeout: 5000 }
        );
        subagentCacheBySession.delete(resolved.cascadeId);
        refreshAndBroadcast();
        return null;
      }

      case 'delete': {
        const resolved = await ensureSessionTarget(params.session);
        if (resolved.isDraft) {
          drafts.delete(resolved.phoneId);
          return null;
        }
        await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileMutateSession==="function")return await m.mobileMutateSession(cid,"delete",{});if(typeof a?.mobileMutateSession==="function")return await a.mobileMutateSession(cid,"delete",{});if(typeof a?.deleteConversations==="function")return await a.deleteConversations([cid]);throw new Error("delete unsupported");}',
          [resolved.cascadeId],
          { timeout: 5000 }
        );
        subagentCacheBySession.delete(resolved.cascadeId);
        if (attachment) {
          attachment.follows.get(resolved.phoneId)?.dispose();
          attachment.follows.delete(resolved.phoneId);
        }
        refreshAndBroadcast();
        return null;
      }

      case 'hideProject': {
        const projRoute = await ensureProjectRoute(params.project);
        hiddenProjects.add(projRoute.projectId);
        broadcastStateChanged();
        return null;
      }

      case 'answer': {
        const resolved = await ensureSessionTarget(params.session);
        if (resolved.isDraft) throw new LinkRemoteError(LINK_ERRORS.notFound, 'Nothing is asked');
        const requestId = String(params.request || '').trim();
        const answer = normalizeInteractionAnswer(params.answer);
        if (!requestId) throw new LinkRemoteError(LINK_ERRORS.notFound, 'Missing interaction request id');
        if (!answer) throw new LinkRemoteError(LINK_ERRORS.bad, 'Invalid interaction answer');
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileAnswerInteraction==="function")return await m.mobileAnswerInteraction(cid,payload);if(typeof a?.mobileAnswerInteraction==="function")return await a.mobileAnswerInteraction(cid,payload);return {ok:false,unsupported:true,error:"Interaction answer unsupported"};}',
          [resolved.cascadeId, { requestId, answer }],
          { timeout: 8000 }
        );
        if (res && res.ok === false) {
          throw mapAdapterError(res, 'Failed to answer interaction');
        }
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        refreshAndBroadcast();
        return null;
      }

      case 'startPlan': {
        const resolved = await ensureSessionTarget(params.session);
        if (resolved.isDraft) throw new LinkRemoteError(LINK_ERRORS.notFound, 'No plan awaits');
        const pendingPlan = pendingPlanBySession.get(resolved.cascadeId);
        const startPayload = pendingPlan?.artifactUri ? { artifactUri: pendingPlan.artifactUri } : {};
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileStartPlan==="function")return await m.mobileStartPlan(cid,payload);if(typeof a?.mobileStartPlan==="function")return await a.mobileStartPlan(cid,payload);return {ok:false,unsupported:true,error:"startPlan unsupported"};}',
          [resolved.cascadeId, startPayload],
          { timeout: 8000 }
        );
        if (res && res.ok === false) {
          throw mapAdapterError(res, 'Failed to start plan');
        }
        pendingPlanBySession.delete(resolved.cascadeId);
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        return null;
      }

      case 'choose': {
        const resolved = await ensureSessionTarget(params.session);
        const kind = String(params.kind || '').trim();
        const option = String(params.option || '').trim();
        if (!kind || !option) throw new LinkRemoteError(LINK_ERRORS.bad, 'Missing choice kind or option');
        if (resolved.isDraft) {
          resolved.draft.selected[kind] = option;
          attachment?.follows?.get(resolved.phoneId)?.nudge();
          return null;
        }
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,choice]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileChoose==="function")return await m.mobileChoose(cid,choice);if(typeof a?.mobileChoose==="function")return await a.mobileChoose(cid,choice);return {ok:false,unsupported:true,error:"choose unsupported"};}',
          [resolved.cascadeId, { kind, option }],
          { timeout: 5000 }
        );
        if (res && res.ok === false) {
          throw mapAdapterError(res, 'Failed to apply choice');
        }
        if (kind === 'permission' && typeof res?.selected === 'string' && res.selected) {
          const sr = sessionRoutes.get(resolved.cascadeId);
          if (sr) sr.permission = res.selected;
        }
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        refreshAndBroadcast();
        return null;
      }

      // --- Phase 2: Quota ----------------------------------------------------

      case 'quota': {
        const resolved = await ensureSessionTarget(params.session);
        const targetId = resolved.isDraft ? resolved.draft?.targetId : resolved.route?.targetId;
        if (targetId) {
          await fetchQuotaForTarget(targetId, { force: true });
        }
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        return null;
      }

      // --- Phase 2: Message queue controls -----------------------------------

      case 'cancelQueued': {
        const resolved = await ensureSessionTarget(params.session);
        const id = typeof params.id === 'string' ? params.id.trim() : '';
        if (!id) throw new LinkRemoteError(LINK_ERRORS.bad, 'No queued message id');
        if (resolved.isDraft) return { cancelled: false };
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileManageQueue==="function")return await m.mobileManageQueue(cid,"cancelQueued",payload);if(typeof a?.mobileManageQueue==="function")return await a.mobileManageQueue(cid,"cancelQueued",payload);return {ok:false,unsupported:true,cancelled:false,error:"Queue management unsupported"};}',
          [resolved.cascadeId, { id }],
          { timeout: 8000 }
        );
        if (res && res.ok === false) {
          if (res.notFound) return { cancelled: false };
          throw mapAdapterError(res, 'Failed to cancel queued message');
        }
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        return { cancelled: Boolean(res?.cancelled ?? res?.ok) };
      }

      case 'sendQueuedNow': {
        const resolved = await ensureSessionTarget(params.session);
        const id = typeof params.id === 'string' ? params.id.trim() : '';
        if (!id) throw new LinkRemoteError(LINK_ERRORS.bad, 'No queued message id');
        if (resolved.isDraft) throw new LinkRemoteError(LINK_ERRORS.notFound, 'No queued message');
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileManageQueue==="function")return await m.mobileManageQueue(cid,"sendQueuedNow",payload);if(typeof a?.mobileManageQueue==="function")return await a.mobileManageQueue(cid,"sendQueuedNow",payload);return {ok:false,unsupported:true,error:"Queue management unsupported"};}',
          [resolved.cascadeId, { id }],
          { timeout: 12000 }
        );
        if (res && res.ok === false) {
          throw mapAdapterError(res, 'Failed to send queued message now');
        }
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        refreshAndBroadcast();
        return null;
      }

      case 'moveQueued': {
        const resolved = await ensureSessionTarget(params.session);
        const id = typeof params.id === 'string' ? params.id.trim() : '';
        const index = params.index;
        if (!id || !Number.isInteger(index) || index < 0) {
          throw new LinkRemoteError(LINK_ERRORS.bad, 'Bad queued move');
        }
        if (resolved.isDraft) throw new LinkRemoteError(LINK_ERRORS.notFound, 'No queued message');
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileManageQueue==="function")return await m.mobileManageQueue(cid,"moveQueued",payload);if(typeof a?.mobileManageQueue==="function")return await a.mobileManageQueue(cid,"moveQueued",payload);return {ok:false,unsupported:true,error:"Queue management unsupported"};}',
          [resolved.cascadeId, { id, index }],
          { timeout: 8000 }
        );
        if (res && res.ok === false) {
          throw mapAdapterError(res, 'Failed to reorder queued message');
        }
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        return null;
      }

      // --- Phase 2: Rewind preview & message edit ----------------------------

      case 'rewindPlan': {
        const resolved = await ensureSessionTarget(params.session);
        if (resolved.isDraft) {
          throw new LinkRemoteError(LINK_ERRORS.unsupported, 'Draft session has no history');
        }
        const stepIndex = await resolveUserStepIndexForRpc(attachment, resolved, params.index);
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,stepIndex]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileRewindPlan==="function")return await m.mobileRewindPlan(cid,stepIndex);if(typeof a?.mobileRewindPlan==="function")return await a.mobileRewindPlan(cid,stepIndex);return {ok:false,unsupported:true,error:"Rewind plan unsupported"};}',
          [resolved.cascadeId, stepIndex],
          { timeout: 10000 }
        );
        if (res && res.ok === false) {
          throw mapAdapterError(res, 'Failed to compute rewind plan');
        }
        const isRemote = Boolean(resolved.route.remoteHost);
        const files = (Array.isArray(res?.files) ? res.files : [])
          .map(f => {
            if (!f || typeof f !== 'object') return null;
            const rawPath = String(
              f.path
              || (f.uri ? parseFolderUriPath(f.uri, { isRemote }) : '')
              || f.name
              || ''
            ).trim();
            const name = toProjectRelativePosix(resolved.route.projectId, rawPath) || rawPath;
            if (!name) return null;
            const outcome = f.outcome === 'merge' || f.outcome === 'conflict' ? f.outcome : 'restore';
            return { name, outcome };
          })
          .filter(Boolean);
        const setting = res?.setting === 'revert' || res?.setting === 'keep' ? res.setting : 'ask';
        return { files, setting };
      }

      case 'edit': {
        const resolved = await ensureSessionTarget(params.session);
        if (resolved.isDraft) {
          throw new LinkRemoteError(LINK_ERRORS.unsupported, 'Draft session cannot be edited');
        }
        const stepIndex = await resolveUserStepIndexForRpc(attachment, resolved, params.index);
        const rawText = typeof params.text === 'string' ? params.text.trim() : '';
        const hasImages = Object.hasOwn(params, 'images') && params.images !== undefined;
        const images = hasImages ? normalizeImages(params.images) : undefined;
        if (!rawText && (!images || images.length === 0)) {
          return null;
        }
        const mentions = dedupeMentionPaths(params.mentions);
        const editPayload = {
          stepIndex,
          text: rawText,
          ...(hasImages ? { images } : {}),
          mentions,
          revertFiles: params.revertFiles === true,
          mobileStyle: true
        };
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileEditMessage==="function")return await m.mobileEditMessage(cid,payload);if(typeof a?.mobileEditMessage==="function")return await a.mobileEditMessage(cid,payload);return {ok:false,unsupported:true,error:"Message editing unsupported"};}',
          [resolved.cascadeId, editPayload],
          { timeout: 15000 }
        );
        if (res && res.ok === false) {
          throw mapAdapterError(res, 'Failed to edit message');
        }
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        refreshAndBroadcast();
        return null;
      }

      // --- Phase 2: Files, folder, read, image, icon, download, upload -------

      case 'files':
        return fileBridge.files(params);

      case 'folder':
        return fileBridge.folder(params);

      case 'read':
        return fileBridge.read(params);

      case 'image':
        return fileBridge.image(params);

      case 'icon':
        return fileBridge.icon(params);

      case 'download':
        return fileBridge.download(params);

      case 'upload':
        return fileBridge.upload(params);

      case 'uploadPieces':
        return fileBridge.uploadPieces(params);

      // --- Phase 3: Changes keep/undo, tasks output/watch/stop, extensions, away ---

      case 'keep':
      case 'undo': {
        const resolved = await ensureSessionTarget(params.session);
        if (resolved.isDraft) return null;
        const paths = Array.isArray(params.paths)
          ? params.paths.filter(p => typeof p === 'string' && p.trim()).map(p => p.trim())
          : undefined;
        const payload = paths && paths.length ? { paths } : {};
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,action,payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileResolveChanges==="function")return await m.mobileResolveChanges(cid,action,payload);if(typeof a?.mobileResolveChanges==="function")return await a.mobileResolveChanges(cid,action,payload);return {ok:false,unsupported:true,error:"File change resolution unsupported"};}',
          [resolved.cascadeId, method, payload],
          { timeout: 12000 }
        );
        if (res && res.ok === false) {
          throw mapAdapterError(res, `Failed to ${method} changes`);
        }
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        refreshAndBroadcast();
        return null;
      }

      case 'output': {
        const sessionId = typeof params.session === 'string' ? params.session.trim() : '';
        const taskId = typeof params.task === 'string' ? params.task.trim() : '';
        if (!sessionId || !taskId) {
          throw new LinkRemoteError(LINK_ERRORS.bad, 'No session or task');
        }
        const resolved = await ensureSessionTarget(sessionId);
        const snap = await readTaskOutputSnapshot(resolved, taskId);
        return { text: truncateTail(snap.text, MAX_OUTPUT_CHARS) };
      }

      case 'watchOutput': {
        const sessionId = typeof params.session === 'string' ? params.session.trim() : '';
        const taskId = typeof params.task === 'string' ? params.task.trim() : '';
        if (!sessionId || !taskId) {
          throw new LinkRemoteError(LINK_ERRORS.bad, 'No session or task');
        }
        const resolved = await ensureSessionTarget(sessionId);
        const key = `${resolved.phoneId}\n${taskId}`;
        attachment?.outputWatches?.get(key)?.dispose();
        const snap = await readTaskOutputSnapshot(resolved, taskId);
        const tailText = truncateTail(snap.text, MAX_OUTPUT_CHARS);
        if (attachment && !attachment.disposed && !disposed) {
          attachment.outputWatches.set(key, createOutputWatch(peer, resolved.phoneId, resolved, taskId, snap));
        }
        return { text: tailText, offset: snap.offset };
      }

      case 'unwatchOutput': {
        const sessionId = typeof params.session === 'string' ? params.session.trim() : '';
        const taskId = typeof params.task === 'string' ? params.task.trim() : '';
        if (sessionId && taskId && attachment) {
          const key = `${sessionId}\n${taskId}`;
          attachment.outputWatches.get(key)?.dispose();
          attachment.outputWatches.delete(key);
        }
        return null;
      }

      case 'stopTask': {
        const resolved = await ensureSessionTarget(params.session);
        if (resolved.isDraft) return null;
        const taskId = typeof params.task === 'string' ? params.task.trim() : '';
        const agentId = typeof params.agent === 'string' ? params.agent.trim() : '';
        if (!taskId && !agentId) {
          throw new LinkRemoteError(LINK_ERRORS.bad, 'Missing task or agent id');
        }
        const res = await callInWindow(
          resolved.route.targetId,
          'async function(raw){const [cid,payload]=JSON.parse(raw);const m=globalThis.__agyMobileAdapter||globalThis.__agyModuleBus?.getService?.("mobileAdapter"),a=globalThis.__agyNativeAdapter;if(typeof m?.mobileStopTask==="function")return await m.mobileStopTask(cid,payload);if(typeof a?.mobileStopTask==="function")return await a.mobileStopTask(cid,payload);return {ok:false,unsupported:true,error:"Stopping tasks is unsupported"};}',
          [resolved.cascadeId, { taskId, agentId }],
          { timeout: 10000 }
        );
        if (res && res.ok === false) {
          throw mapAdapterError(res, 'Failed to stop task');
        }
        attachment?.follows?.get(resolved.phoneId)?.nudge();
        refreshAndBroadcast();
        return null;
      }

      case 'extensions':
        return extensionsBridge.list();

      case 'away':
        setPeerAway(peer, params.away === true);
        return null;

      default:
        throw new LinkRemoteError(LINK_ERRORS.unknown, `No such request: ${method}`);
    }
  }

  // --- Peer attachment lifecycle ---------------------------------------------

  function attachPeer(peer, { acks: peerAcks = acks } = {}) {
    if (!peer || disposed) return () => {};
    detachPeer(peer);
    const attachment = {
      peer,
      acks: Boolean(peerAcks),
      away: false,
      follows: new Map(),
      outputWatches: new Map(),
      lastStateSent: null,
      stateTimer: null,
      stateSending: false,
      stateDirty: false,
      disposed: false,
      unsubEvent: null,
      unsubClose: null
    };
    peers.set(peer, attachment);

    const handleEvent = (arg1, arg2) => {
      if (attachment.disposed) return;
      const name = typeof arg1 === 'string' ? arg1 : String(arg1?.name || arg1?.ev || '');
      if (name !== LINK_EVENTS.ack) return;
      const data = typeof arg1 === 'string' ? arg2 : (arg1?.data ?? arg1?.p);
      const sid = typeof data?.session === 'string' ? data.session : '';
      const seq = Number(data?.seq);
      if (sid && Number.isInteger(seq)) {
        attachment.follows.get(sid)?.ack(seq);
      }
    };

    if (typeof peer.onEvent === 'function') {
      attachment.unsubEvent = peer.onEvent(handleEvent);
    } else if (typeof peer.on === 'function') {
      peer.on('event', handleEvent);
      attachment.unsubEvent = () => peer.off?.('event', handleEvent);
    }

    if (typeof peer.onClose === 'function') {
      attachment.unsubClose = peer.onClose(() => detachPeer(peer));
    }

    ensureStatePolling();
    return () => detachPeer(peer);
  }

  function detachPeer(peer) {
    const attachment = peers.get(peer);
    if (!attachment) return;
    attachment.disposed = true;
    peers.delete(peer);
    if (attachment.stateTimer) {
      clearTimeout(attachment.stateTimer);
      attachment.stateTimer = null;
    }
    try { attachment.unsubEvent?.(); } catch {}
    try { attachment.unsubClose?.(); } catch {}
    for (const follow of attachment.follows.values()) {
      follow.dispose();
    }
    attachment.follows.clear();
    for (const watch of attachment.outputWatches.values()) {
      watch.dispose();
    }
    attachment.outputWatches.clear();
    stopStatePollingIfIdle();
  }

  function notifyStateChanged() {
    if (disposed || peers.size === 0) return;
    refreshAndBroadcast();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (statePollTimer) {
      clearInterval(statePollTimer);
      statePollTimer = null;
    }
    for (const peer of [...peers.keys()]) {
      detachPeer(peer);
    }
    fileBridge.dispose();
    extensionsBridge.dispose();
    drafts.clear();
    draftToReal.clear();
    realToDraft.clear();
    pendingPlanBySession.clear();
    sessionChangesByProject.clear();
    taskFallbackOutputBySession.clear();
    subagentCacheBySession.clear();
    lastSessionStatusById.clear();
    quotaCacheByTarget.clear();
    projectRoutes.clear();
    sessionRoutes.clear();
    takenSends.clear();
  }

  return {
    refreshWorkspace,
    getState: () => buildLinkState(lastSnapshot),
    attachPeer,
    detachPeer,
    setPeerAway,
    handleRpc,
    notifyStateChanged,
    dispose,
    fileBridge,
    extensionsBridge,
    getProjectRoute: id => projectRoutes.get(id) || null,
    getSessionRoute: id => sessionRoutes.get(id) || null,
    getDraft: id => drafts.get(id) || null
  };
}
