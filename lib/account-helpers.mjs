export function quotaGroupMeta(group = {}, index = 0) {
  const displayName = String(group.displayName || '').trim();
  const bucketIds = (Array.isArray(group.buckets) ? group.buckets : []).map(b => String(b?.bucketId || '')).join(' ');
  const combined = `${displayName} ${bucketIds}`;
  if (/carbon/i.test(bucketIds) || (/carbon/i.test(displayName) && !/^gemini models$/i.test(displayName))) {
    return { key: 'carbon', shortName: 'Carbon', compactName: 'Carbon' };
  }
  if (/argon/i.test(bucketIds) || (/argon/i.test(displayName) && !/^gemini models$/i.test(displayName))) {
    return { key: 'argon', shortName: 'Argon', compactName: 'Argon' };
  }
  if (/claude|anthropic|opus|sonnet|haiku|fable|gpt|openai|\bo[134]\b|\b3p\b/i.test(combined)) {
    return { key: 'claude', shortName: 'Claude / GPT', compactName: 'Claude/GPT' };
  }
  if (/gemini/i.test(combined)) {
    return { key: 'gemini', shortName: 'Gemini', compactName: 'Gemini' };
  }
  const slug = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const label = displayName || `Group ${index + 1}`;
  return { key: slug || `group-${index}`, shortName: label, compactName: label };
}

export function resolveModelQuotaGroup(modelLabel = '', groups = []) {
  let raw = String(modelLabel || '').trim();
  if (!raw) return '';
  const origRaw = raw;
  if (/^orchestrator\b/i.test(raw)) {
    const inner = raw.match(/\(([^)]+)\)/);
    if (inner?.[1]) raw = inner[1].trim();
  }
  const list = Array.isArray(groups) ? groups : [];
  const hasPool = target => !list.length || list.some((g, i) => ((typeof g?.key === 'string' && g.key) ? g.key : quotaGroupMeta(g, i).key) === target);
  if (/claude|anthropic|opus|sonnet|haiku|fable|gpt|openai|\bo[134](?:[-_\s]|$)|\b3p\b/i.test(origRaw)) return 'claude';
  if (list.length > 0 && hasPool('carbon') && (/carbon/i.test(origRaw) || (/^orchestrator\b/i.test(origRaw) && !/neon|argon|hydrogen|helix|flash|worker/i.test(origRaw)))) return 'carbon';
  if (hasPool('argon') && /argon/i.test(raw)) return 'argon';
  if (/gemini|orchestrator|carbon|argon|neon|hydrogen|helix|nano[\s-]*banana/i.test(origRaw)) return 'gemini';
  return '';
}

export function accountBucketStatus(bucket = {}, now = Date.now()) {
  const rawFraction = typeof bucket.remainingFraction === 'number' && Number.isFinite(bucket.remainingFraction)
    ? Math.max(0, Math.min(1, bucket.remainingFraction))
    : null;
  const resetTimeMs = Number.isFinite(bucket.resetTimeMs) ? bucket.resetTimeMs : null;
  const window = bucket.window === 'weekly' || /weekly/i.test(bucket.bucketId || '') ? 'weekly' : '5h';
  const isReset = Boolean(resetTimeMs != null && now >= resetTimeMs && (rawFraction == null || rawFraction < 1));
  const effectiveFraction = isReset ? 1 : rawFraction;
  const tone = effectiveFraction == null
    ? 'unknown'
    : effectiveFraction < 0.1
      ? 'critical'
      : effectiveFraction < 0.25
        ? 'warning'
        : 'ok';
  return {
    bucketId: bucket.bucketId || '',
    window,
    rawFraction,
    effectiveFraction,
    resetTimeMs,
    isReset,
    tone
  };
}

export function summarizeAccountQuota(account = {}, now = Date.now()) {
  const seenKeys = new Set();
  const groups = (Array.isArray(account.groups) ? account.groups : []).map((g, index) => {
    const meta = quotaGroupMeta(g, index);
    let key = meta.key;
    if (seenKeys.has(key)) key = `${key}-${index}`;
    seenKeys.add(key);
    return {
      displayName: g.displayName || meta.shortName,
      shortName: meta.shortName,
      compactName: meta.compactName,
      key,
      buckets: (Array.isArray(g.buckets) ? g.buckets : []).map(b => accountBucketStatus(b, now))
    };
  });
  const allBuckets = groups.flatMap(g => g.buckets);
  let lowestBucket = null;
  for (const b of allBuckets) {
    if (b.effectiveFraction == null) continue;
    if (!lowestBucket || b.effectiveFraction < lowestBucket.effectiveFraction ||
      (b.effectiveFraction === lowestBucket.effectiveFraction && b.window === '5h' && lowestBucket.window !== '5h')) {
      lowestBucket = b;
    }
  }
  const hasResetBucket = allBuckets.some(b => b.isReset);
  const overallTone = allBuckets.some(b => b.tone === 'critical')
    ? 'critical'
    : allBuckets.some(b => b.tone === 'warning')
      ? 'warning'
      : lowestBucket != null
        ? 'ok'
        : 'unknown';
  return { groups, lowestBucket, hasResetBucket, overallTone };
}

export function formatRelativeTime(timestampMs, now = Date.now(), language = 'zh-CN') {
  if (!Number.isFinite(timestampMs)) return '-';
  const en = language === 'en', tw = language === 'zh-TW';
  const diffSec = Math.max(0, Math.floor((now - timestampMs) / 1000));
  if (diffSec < 60) return en ? 'Just now' : tw ? '剛剛' : '刚刚';
  if (diffSec < 3600) {
    const m = Math.floor(diffSec / 60);
    return en ? `${m}m ago` : tw ? `${m} 分鐘前` : `${m} 分钟前`;
  }
  if (diffSec < 86400) {
    const h = Math.floor(diffSec / 3600);
    return en ? `${h}h ago` : tw ? `${h} 小時前` : `${h} 小时前`;
  }
  const d = Math.floor(diffSec / 86400);
  return en ? `${d}d ago` : `${d} 天前`;
}

export function formatResetCountdown(resetTimeMs, now = Date.now(), language = 'zh-CN') {
  if (!Number.isFinite(resetTimeMs)) return '';
  const en = language === 'en', tw = language === 'zh-TW';
  const diffMs = resetTimeMs - now;
  if (diffMs <= 0) return '';
  const totalMin = Math.max(1, Math.ceil(diffMs / 60000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) {
    if (en) return hours > 0 ? `Resets in ${days}d ${hours}h` : `Resets in ${days}d`;
    return tw
      ? (hours > 0 ? `${days} 天 ${hours} 小時後重置` : `${days} 天後重置`)
      : (hours > 0 ? `${days} 天 ${hours} 小时后重置` : `${days} 天后重置`);
  }
  if (hours > 0) {
    if (en) return mins > 0 ? `Resets in ${hours}h ${mins}m` : `Resets in ${hours}h`;
    return tw
      ? (mins > 0 ? `${hours} 小時 ${mins} 分鐘後重置` : `${hours} 小時後重置`)
      : (mins > 0 ? `${hours} 小时 ${mins} 分钟后重置` : `${hours} 小时后重置`);
  }
  return en ? `Resets in ${mins}m` : tw ? `${mins} 分鐘後重置` : `${mins} 分钟后重置`;
}

export function formatCompactCountdown(resetTimeMs, now = Date.now()) {
  if (!Number.isFinite(resetTimeMs)) return '';
  const diffMs = resetTimeMs - now;
  if (diffMs <= 0) return '';
  const totalMin = Math.max(1, Math.ceil(diffMs / 60000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

export function accountInitials(account = {}) {
  const source = String(account.name || account.email || account.alias || 'A').trim();
  return Array.from(source)[0]?.toUpperCase() || 'A';
}

export function sanitizeAccountTier(tier) {
  if (!tier || typeof tier !== 'object') return { id: '', name: '' };
  const cleanName = typeof tier.name === 'string' ? tier.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  const out = {
    id: String(tier.id || '').trim().slice(0, 120),
    name: cleanName
  };
  if (typeof tier.description === 'string' && tier.description.trim()) {
    out.description = tier.description.trim().slice(0, 200);
  }
  if (typeof tier.upgradeSubscriptionText === 'string' && tier.upgradeSubscriptionText.trim()) {
    out.upgradeSubscriptionText = tier.upgradeSubscriptionText.trim().slice(0, 300);
  }
  if (typeof tier.upgradeSubscriptionUri === 'string' && tier.upgradeSubscriptionUri.trim()) {
    out.upgradeSubscriptionUri = tier.upgradeSubscriptionUri.trim().slice(0, 500);
  }
  if (tier.multiplier === 5 || tier.multiplier === 20) {
    out.multiplier = tier.multiplier;
  }
  return out;
}

export function resolveCurrentAccount(store, capabilities) {
  const accounts = Array.isArray(store?.accounts) ? store.accounts : [];
  const email = String(capabilities?.email || '').trim();
  if (!email) return accounts.find(account => account?.id && account.id === store?.activeId) || null;
  const key = email.toLowerCase();
  const saved = accounts.find(account => String(account?.email || '').trim().toLowerCase() === key);
  if (saved) return saved;
  const rawTier = capabilities?.tier && typeof capabilities.tier === 'object' ? capabilities.tier : null;
  return {
    id: 'live-current',
    email,
    name: capabilities?.name || email.split('@')[0],
    alias: '',
    avatarUrl: capabilities?.avatarUrl || '',
    tier: sanitizeAccountTier({
      id: rawTier?.id || capabilities?.planId || capabilities?.subscription?.id || '',
      name: rawTier?.name || capabilities?.plan || capabilities?.subscription?.label || '',
      description: rawTier?.description,
      upgradeSubscriptionText: rawTier?.upgradeSubscriptionText,
      upgradeSubscriptionUri: rawTier?.upgradeSubscriptionUri,
      multiplier: capabilities?.subscription?.multiplier
    })
  };
}

/** Quota windows that are below the alert line and not yet reported; each window alerts once per reset cycle. */
export function lowQuotaAlerts(groups = [], percent = 0, alerted = new Set(), now = Date.now()) {
  if (!(percent > 0)) return [];
  const out = [];
  (Array.isArray(groups) ? groups : []).forEach((group, index) => {
    const meta = quotaGroupMeta(group, index);
    for (const bucket of Array.isArray(group?.buckets) ? group.buckets : []) {
      if (!bucket || bucket.disabled === true) continue;
      const status = accountBucketStatus(bucket, now);
      if (status.effectiveFraction == null || status.effectiveFraction * 100 >= percent) continue;
      const key = `${meta.key}:${status.window}:${status.resetTimeMs ?? ''}`;
      if (alerted.has(key)) continue;
      alerted.add(key);
      out.push({ key, name: meta.shortName, window: status.window, percent: Math.round(status.effectiveFraction * 100), resetTimeMs: status.resetTimeMs });
    }
  });
  return out;
}

function readBucketFraction(bucket) {
  const raw = bucket?.remaining?.case === 'remainingFraction'
    ? bucket.remaining.value
    : bucket?.remainingFraction;
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : null;
}

function isWeeklyQuotaBucket(bucket) {
  return bucket?.window === 'weekly' || /weekly/i.test(String(bucket?.bucketId || ''));
}

/** Merge live 5h signals into a cooled quota summary without letting stale snapshots overwrite fresher 5h scores. */
export function mergeQuotaGroupsByWindow(baseGroups = [], live5hGroups = []) {
  const base = Array.isArray(baseGroups) ? baseGroups : [];
  const live = Array.isArray(live5hGroups) ? live5hGroups : [];
  if (!base.length) return live.map(g => ({ ...g, buckets: Array.isArray(g?.buckets) ? g.buckets.map(b => ({ ...b })) : [] }));
  if (!live.length) return base;

  const liveByPool = new Map();
  live.forEach((group, index) => {
    const key = (typeof group?.key === 'string' && group.key) ? group.key : quotaGroupMeta(group, index).key;
    for (const bucket of Array.isArray(group?.buckets) ? group.buckets : []) {
      if (!bucket || bucket.disabled === true || isWeeklyQuotaBucket(bucket)) continue;
      const frac = readBucketFraction(bucket);
      if (frac == null) continue;
      const resetMs = Number.isFinite(bucket.resetTimeMs) ? bucket.resetTimeMs : null;
      const prev = liveByPool.get(key);
      if (!prev || frac < prev.fraction || (frac === prev.fraction && resetMs != null && (prev.resetTimeMs == null || resetMs < prev.resetTimeMs))) {
        liveByPool.set(key, { fraction: frac, resetTimeMs: resetMs, resetTime: bucket.resetTime ?? null });
      }
    }
  });
  if (!liveByPool.size) return base;

  return base.map((group, index) => {
    const key = (typeof group?.key === 'string' && group.key) ? group.key : quotaGroupMeta(group, index).key;
    const fresh = liveByPool.get(key);
    const buckets = Array.isArray(group?.buckets) ? group.buckets : [];
    if (!fresh || !buckets.length) return group;
    let changed = false;
    const nextBuckets = buckets.map(bucket => {
      if (!bucket || bucket.disabled === true || isWeeklyQuotaBucket(bucket)) return bucket;
      const curFrac = readBucketFraction(bucket);
      const nextBucket = { ...bucket };
      if (curFrac == null || Math.abs(curFrac - fresh.fraction) > 1e-6) {
        nextBucket.remainingFraction = fresh.fraction;
        if (bucket.remaining && typeof bucket.remaining === 'object') {
          nextBucket.remaining = { ...bucket.remaining, case: 'remainingFraction', value: fresh.fraction };
        }
        changed = true;
      }
      if (fresh.resetTimeMs != null && (!Number.isFinite(bucket.resetTimeMs) || fresh.resetTimeMs > bucket.resetTimeMs)) {
        nextBucket.resetTimeMs = fresh.resetTimeMs;
        if (fresh.resetTime) nextBucket.resetTime = fresh.resetTime;
        changed = true;
      }
      return nextBucket;
    });
    return changed ? { ...group, buckets: nextBuckets } : group;
  });
}

/** Consumption-driven passive sync gate: zero idle requests when nothing changed or within cooldown. */
export function shouldSyncQuotaSummary({
  hasSummary = false,
  lastSyncAtMs = 0,
  accountEmail = '',
  prevAccountEmail = '',
  prev5hSig = '',
  next5hSig = '',
  prevActivitySig = '',
  nextActivitySig = '',
  minResetMs = null,
  pageVisible = true,
  cooldownMs = 300000,
  now = Date.now()
} = {}) {
  const curEmail = String(accountEmail || '').trim().toLowerCase();
  const prevEmail = String(prevAccountEmail || '').trim().toLowerCase();
  const accountChanged = Boolean(curEmail && prevEmail && curEmail !== prevEmail);
  if (pageVisible === false) return { sync: false, reason: 'hidden', accountChanged };
  if (accountChanged) return { sync: true, reason: 'account_changed', accountChanged: true };
  if (!hasSummary) return { sync: true, reason: 'cold_start', accountChanged: false };
  const resolvedCooldown = Number.isFinite(cooldownMs) && cooldownMs >= 0 ? cooldownMs : 300000;
  const lastAt = Number.isFinite(lastSyncAtMs) ? lastSyncAtMs : 0;
  if (lastAt > 0 && now - lastAt < resolvedCooldown) {
    return { sync: false, reason: 'cooldown', accountChanged: false };
  }
  if (prev5hSig && next5hSig && prev5hSig !== next5hSig) {
    return { sync: true, reason: 'quota_5h_changed', accountChanged: false };
  }
  if (prevActivitySig && nextActivitySig && prevActivitySig !== nextActivitySig) {
    return { sync: true, reason: 'activity_advanced', accountChanged: false };
  }
  if (Number.isFinite(minResetMs) && minResetMs > 0 && now >= minResetMs && lastAt < minResetMs) {
    return { sync: true, reason: 'reset_crossed', accountChanged: false };
  }
  return { sync: false, reason: 'idle', accountChanged: false };
}
