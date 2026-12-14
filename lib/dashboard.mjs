export function modelIdentity(label='') {
  const raw=String(label||'').trim();
  const effort=raw.match(/\((low|medium|high|xhigh|extra\s+high|max|minimal|thinking)\)|[-_\s](low|medium|high|xhigh|extra\s+high|max|minimal)$/i);
  const depth=(effort?.[1]||effort?.[2]||'').toLowerCase().replace(/^extra\s+high$/,'xhigh');
  const stripped=raw.replace(/(?:\s*\((?:low|medium|high|xhigh|extra\s+high|max|minimal|thinking)\))+$/i,'').trim();
  const orch=stripped.match(/^orchestrator(?:\s*\(([^)]+)\)|\s+(.+))?$/i);
  if(orch){
    const tail=(orch[1]||orch[2]||'').replace(/\([^)]*\)/g,'').replace(/\s+(low|medium|high|xhigh|extra\s+high|max|minimal|thinking)$/i,'').trim().toLowerCase();
    if(/claude/i.test(tail)){
      const norm=tail.replace(/\s+/g,'-').replace(/(claude-(?:opus|sonnet|haiku)-\d+)\.(\d+)/,'$1-$2');
      return {id:`orchestrator-${norm}`,effort:depth};
    }
    const g4=tail.match(/(?:gemini[\s-]*4[\s-]*)?(neon|carbon|argon|hydrogen)$/);
    const variant=g4?g4[1]:tail.replace(/\s+/g,'-');
    const id=!variant||variant==='carbon'?'gemini-pro-orchestrator':`gemini-pro-orchestrator-${variant}`;
    return {id,effort:depth};
  }
  let id=raw.toLowerCase().replace(/\([^)]*\)/g,'').trim().replace(/\s+/g,'-').replace(/-(low|medium|high|xhigh|extra-high|max|minimal)$/,'');
  id=id.replace(/(claude-(?:opus|sonnet|haiku)-\d+)\.(\d+)/,'$1-$2');
  if(/^nano-banana(?=-|$)/.test(id))id=`gemini-${id}`;
  return {id,effort:depth};
}
const DAY_DURATION_MS = 86400000;
const WEEKLY_QUOTA_DURATION_MS = 7 * DAY_DURATION_MS;
const MS_PER_SECOND = 1000;
const NS_PER_MILLISECOND = 1000000;

export function timestampToMs(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (!value || typeof value !== 'object') return null;
  if (value.seconds === undefined || value.seconds === null) return null;
  const seconds = Number(value.seconds);
  if (!Number.isFinite(seconds)) return null;
  const nanos = Number(value.nanos);
  return seconds * MS_PER_SECOND + (Number.isFinite(nanos) ? Math.floor(nanos / NS_PER_MILLISECOND) : 0);
}

export function quotaPoolIdentity(groupName = '', bucketId = '') {
  const gName = String(groupName || '').trim();
  const bId = String(bucketId || '').trim();
  const combined = `${gName} ${bId}`;
  if (/carbon/i.test(bId) || (/carbon/i.test(gName) && !/^gemini models$/i.test(gName))) return { key: 'carbon', label: 'Carbon' };
  if (/argon/i.test(bId) || (/argon/i.test(gName) && !/^gemini models$/i.test(gName))) return { key: 'argon', label: 'Argon' };
  if (/claude|anthropic|opus|sonnet|haiku|fable|gpt|openai|\bo[134]\b|\b3p\b/i.test(combined)) return { key: 'claude', label: 'Claude / GPT' };
  if (/gemini/i.test(combined)) return { key: 'gemini', label: 'Gemini' };
  const clean = String(gName || bId || 'quota').trim();
  const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quota';
  return { key: slug, label: clean };
}

export function requestQuotaPoolKey(modelLabel = '', hasArgonPool = false, hasCarbonPool = false, role = '') {
  const raw = String(modelLabel || '').trim();
  if (!raw) return '';
  // An Orchestrator's execution steps run on Hydrogen (see pricing), so they draw from the Gemini pool.
  if (role === 'execution' && /^orchestrator\b/i.test(raw)) return 'gemini';
  if (/claude|anthropic|opus|sonnet|haiku|fable|gpt|openai|\bo[134](?:[-_\s]|$)|\b3p\b/i.test(raw)) return 'claude';
  if (hasCarbonPool && (/carbon/i.test(raw) || (/^(?:gemini-pro-)?orchestrator\b/i.test(raw) && !/neon|argon|hydrogen|helix|flash|worker/i.test(raw)))) return 'carbon';
  if (hasArgonPool && /argon/i.test(raw)) return 'argon';
  if (/gemini|orchestrator|carbon|argon|neon|hydrogen|helix|nano[\s-]*banana/i.test(raw)) return 'gemini';
  return '';
}

export function resolveWeeklyQuotaWindow(options = {}) {
  const now = Number.isFinite(options?.now) ? options.now : Date.now();
  const normalizedEmail = typeof options?.email === 'string' ? options.email.trim().toLowerCase() : '';
  let effectiveFetchedAtMs = Number.isFinite(options?.fetchedAtMs) ? options.fetchedAtMs : null;
  let source = 'fallback';
  let rawGroups = null;

  if (Array.isArray(options?.account?.groups) && options.account.groups.length > 0) {
    rawGroups = options.account.groups;
    source = 'live';
  } else if (Array.isArray(options?.accounts?.accounts) && options.accounts.accounts.length > 0) {
    const list = options.accounts.accounts;
    const matched = (normalizedEmail && list.find(a => String(a?.email || '').trim().toLowerCase() === normalizedEmail))
      || (options.accounts.activeId && list.find(a => a?.id === options.accounts.activeId))
      || null;
    if (Array.isArray(matched?.groups) && matched.groups.length > 0) {
      rawGroups = matched.groups;
      source = 'cached-account';
      if (effectiveFetchedAtMs == null && Number.isFinite(matched.syncedAtMs)) effectiveFetchedAtMs = matched.syncedAtMs;
    }
  }

  if (!rawGroups && Array.isArray(options?.quotaSamples) && options.quotaSamples.length > 0) {
    const weeklySamples = options.quotaSamples.filter(
      s => s && typeof s.bucketId === 'string' && /weekly/i.test(s.bucketId) && Number.isFinite(s.resetTimeMs) && s.resetTimeMs > now
    );
    if (weeklySamples.length > 0) {
      rawGroups = weeklySamples.map(s => ({
        displayName: '',
        buckets: [{ bucketId: s.bucketId, window: 'weekly', remainingFraction: null, resetTimeMs: s.resetTimeMs }]
      }));
      source = 'samples';
    }
  }

  const estimateByBucket = new Map();
  if (Array.isArray(options?.estimates)) {
    for (const est of options.estimates) {
      if (est && typeof est.bucketId === 'string') estimateByBucket.set(est.bucketId, est);
    }
  }

  const pools = [];
  const poolMap = new Map();
  for (const group of rawGroups || []) {
    for (const bucket of group?.buckets || []) {
      const bucketId = String(bucket?.bucketId || '');
      const isWeekly = bucket?.window === 'weekly' || /weekly/i.test(bucketId);
      if (!isWeekly) continue;
      const { key, label } = quotaPoolIdentity(group?.displayName || '', bucketId);
      const rawFraction = bucket?.remaining?.case === 'remainingFraction'
        ? bucket.remaining.value
        : bucket?.remainingFraction;
      const remainingFraction = typeof rawFraction === 'number' && Number.isFinite(rawFraction)
        ? Math.max(0, Math.min(1, rawFraction))
        : null;
      const resetTimeMs = timestampToMs(bucket?.resetTime ?? bucket?.resetTimeMs);
      let state = 'unknown';
      let startMs = now - WEEKLY_QUOTA_DURATION_MS;
      if (Number.isFinite(resetTimeMs)) {
        if (resetTimeMs > now) {
          state = 'active';
          startMs = resetTimeMs - WEEKLY_QUOTA_DURATION_MS;
          const est = bucketId ? estimateByBucket.get(bucketId) : null;
          if (
            est &&
            Number.isFinite(est.cycleStartMs) &&
            (est.resetTimeMs == null || est.resetTimeMs === resetTimeMs) &&
            est.cycleStartMs > startMs &&
            est.cycleStartMs <= now
          ) {
            startMs = est.cycleStartMs;
          }
        } else {
          state = 'expired';
          startMs = resetTimeMs;
        }
      } else if (remainingFraction != null && remainingFraction >= 1) {
        state = 'unstarted';
        startMs = Number.isFinite(effectiveFetchedAtMs) && effectiveFetchedAtMs <= now ? effectiveFetchedAtMs : now;
      }
      const pool = { key, label, bucketId, remainingFraction, resetTimeMs, startMs, state };
      if (!poolMap.has(key) || (state === 'active' && poolMap.get(key).state !== 'active')) {
        if (poolMap.has(key)) {
          const idx = pools.findIndex(p => p.key === key);
          if (idx >= 0) pools[idx] = pool;
        } else {
          pools.push(pool);
        }
        poolMap.set(key, pool);
      }
    }
  }

  const activePools = pools.filter(p => p.state === 'active');
  let status = 'fallback';
  let start = now - WEEKLY_QUOTA_DURATION_MS;
  let resetTimeMs = null;

  if (activePools.length > 0) {
    status = 'active';
    start = Math.min(...activePools.map(p => p.startMs));
    resetTimeMs = Math.min(...activePools.map(p => p.resetTimeMs));
  } else if (pools.length > 0 && pools.every(p => p.state === 'unstarted' || p.state === 'expired')) {
    status = 'unstarted';
    const candidateStarts = pools.map(p => p.startMs).filter(v => Number.isFinite(v) && v <= now);
    start = candidateStarts.length ? Math.min(...candidateStarts) : now;
  }

  const knownAccountEmails = new Set();
  if (Array.isArray(options?.accounts?.accounts)) {
    for (const acct of options.accounts.accounts) {
      if (!acct || acct.source === 'preview' || String(acct.id || '').startsWith('preview-')) continue;
      const e = typeof acct.email === 'string' ? acct.email.trim().toLowerCase() : '';
      if (e) knownAccountEmails.add(e);
    }
  }
  if (Array.isArray(options?.accountEmails)) {
    for (const e of options.accountEmails) {
      const clean = typeof e === 'string' ? e.trim().toLowerCase() : '';
      if (clean) knownAccountEmails.add(clean);
    }
  }
  const isolateByAccount = typeof options?.isolateByAccount === 'boolean'
    ? Boolean(normalizedEmail && options.isolateByAccount)
    : Boolean(normalizedEmail && knownAccountEmails.size > 1);

  const hasArgonPool = poolMap.has('argon');
  const hasCarbonPool = poolMap.has('carbon');
  function match(request) {
    if (!request || !Number.isFinite(request.timestampMs) || request.timestampMs > now) return false;
    const reqEmail = typeof request.accountEmail === 'string' ? request.accountEmail.trim().toLowerCase() : '';
    if (normalizedEmail) {
      if (isolateByAccount ? reqEmail !== normalizedEmail : (reqEmail && reqEmail !== normalizedEmail)) return false;
    }
    const billedAt = request.timestampMs + (Number.isFinite(request.durationMs) && request.durationMs > 0 ? request.durationMs : 0);
    if (!pools.length) return billedAt >= start;
    const poolKey = requestQuotaPoolKey(request.model, hasArgonPool, hasCarbonPool, request.role);
    const pool = poolKey ? poolMap.get(poolKey) : null;
    if (pool) {
      if (pool.state === 'active') return billedAt >= pool.startMs;
      if (pool.state === 'expired') return billedAt >= pool.resetTimeMs;
      if (pool.state === 'unstarted') return Number.isFinite(effectiveFetchedAtMs) && effectiveFetchedAtMs <= now ? billedAt >= effectiveFetchedAtMs : false;
      return billedAt >= pool.startMs;
    }
    if (status === 'unstarted') return Number.isFinite(effectiveFetchedAtMs) && effectiveFetchedAtMs <= now ? billedAt >= effectiveFetchedAtMs : false;
    return billedAt >= start;
  }

  return { start, end: now, resetTimeMs, status, source, pools, activePools, match };
}

export function dateRange(preset,now=Date.now(),custom={}) {
  if(preset==='weeklyQuota')return resolveWeeklyQuotaWindow({...custom,now});
  const end=new Date(now),start=new Date(now);start.setHours(0,0,0,0);
  if(preset==='today')return{start:+start,end:now};
  if(preset==='24h')return{start:now-DAY_DURATION_MS,end:now};
  if(preset==='yesterday'){const until=+start;start.setDate(start.getDate()-1);return{start:+start,end:until};}
  if(preset==='week')start.setDate(start.getDate()-(start.getDay()+6)%7);
  else if(preset==='month')start.setDate(1);
  else if(preset==='30d')start.setDate(start.getDate()-29);
  else if(preset==='custom'){const a=Date.parse(custom.start+'T00:00:00'),b=new Date(custom.end+'T00:00:00');b.setDate(b.getDate()+1);if(!Number.isFinite(a)||!Number.isFinite(+b))return{start:now-DAY_DURATION_MS,end:now};if(a<+b)return{start:a,end:+b};const until=new Date(a);until.setDate(until.getDate()+1);return{start:+new Date(custom.end+'T00:00:00'),end:+until};}
  else if(preset==='all')return{start:Number.isFinite(custom.oldestTimestamp)?custom.oldestTimestamp:0,end:now};
  return{start:+start,end:+end};
}
// Compaction, CHECKPOINT, and side/title helper calls must not distort decode speed or cache baselines.
const AUXILIARY_REQUEST_KINDS = new Set(['compaction', 'checkpoint', 'title', 'summary', 'side', 'keepalive', 'auxiliary']);
export function isAuxiliaryRequest(r) {
  if (!r || typeof r !== 'object') return false;
  if (r.auxiliary === true || r.sideDispatch === true) return true;
  const kind = typeof r.kind === 'string' ? r.kind.trim().toLowerCase() : '';
  const role = typeof r.role === 'string' ? r.role.trim().toLowerCase() : '';
  return AUXILIARY_REQUEST_KINDS.has(kind) || AUXILIARY_REQUEST_KINDS.has(role);
}

function summarizeTtftPool(genuine, fallback) {
  const pool = genuine.length ? genuine : fallback;
  return pool.length ? Math.round(pool.reduce((sum, v) => sum + v, 0) / pool.length) : null;
}

export function summarizeRequests(requests,range,catalog=[]) {
  const selected=requests.filter(r=>Number.isFinite(r.timestampMs)&&(typeof range?.match==='function'?range.match(r):r.timestampMs>=range.start&&r.timestampMs<range.end));
  const models=new Map();
  const modelTtfts=new Map();
  const emptyModel=id=>({id,requests:0,success:0,errors:0,tokens:0,inputTokens:0,cacheReadTokens:0,outputTokens:0,cost:0,priced:0,zeroCostErrs:0,output:0,duration:0,avgTtftMs:null,peakTps:null});
  for(const model of catalog){const {id}=modelIdentity(model.modelId||model.label);if(!models.has(id))models.set(id,emptyModel(id));}
  let tokens=0,inputTokens=0,cacheReadTokens=0,outputTokens=0,cost=0,priced=0,zeroCostErrs=0,success=0,errors=0;
  const points=Array.from({length:32},()=>({tokens:0,requests:0,cost:0}));
  const width=Math.max(1,range.end-range.start);
  for(const r of selected){
    const {id}=modelIdentity(r.model);if(!models.has(id))models.set(id,emptyModel(id));
    const m=models.get(id),inTok=r.inputTokens||0,cacheTok=r.cacheReadTokens||0,outTok=r.outputTokens||0,count=inTok+cacheTok+outTok;
    m.requests++;m.tokens+=count;m.inputTokens+=inTok;m.cacheReadTokens+=cacheTok;m.outputTokens+=outTok;
    tokens+=count;inputTokens+=inTok;cacheReadTokens+=cacheTok;outputTokens+=outTok;
    if(r.status==='success'){success++;m.success++;}
    const isErr=r.status==='error'||(typeof r.error==='string'&&r.error.trim()!=='');
    if(r.status==='error'){errors++;m.errors++;}
    const hasValidCost=typeof r.costUsd==='number'&&Number.isFinite(r.costUsd);
    const zeroTokenErr=isErr&&count<=0;
    const reqCost=!zeroTokenErr&&hasValidCost?r.costUsd:null;
    if(reqCost!=null){cost+=reqCost;priced++;m.cost+=reqCost;m.priced++;}
    else if(zeroTokenErr&&hasValidCost){zeroCostErrs++;m.zeroCostErrs++;}
    const genMs=r.effectiveGenMs>0?r.effectiveGenMs:r.durationMs;
    const aux=isAuxiliaryRequest(r);
    if(!aux&&genMs>0&&outTok>0){m.output+=outTok;m.duration+=genMs;m.peakTps=Math.max(m.peakTps||0,r.tps??outTok*1000/genMs);}
    if(!aux&&Number.isFinite(r.ttftMs)&&r.ttftMs>0){
      const isBufferedTail=outTok>0&&Number.isFinite(r.streamingMs)&&(r.streamingMs<500||(outTok*1000/r.streamingMs)>500);
      if(!modelTtfts.has(id))modelTtfts.set(id,{genuine:[],fallback:[]});
      const bucket=modelTtfts.get(id);
      if(isBufferedTail)bucket.fallback.push(r.ttftMs);else bucket.genuine.push(r.ttftMs);
    }
    const p=points[Math.min(31,Math.max(0,Math.floor((r.timestampMs-range.start)/width*32)))];p.tokens+=count;p.requests++;p.cost+=reqCost||0;
  }
  const totalIn=inputTokens+cacheReadTokens;
  const cacheHitPercent=totalIn>0?Number((cacheReadTokens/totalIn*100).toFixed(1)):null;
  return{
    requests:selected,tokens,inputTokens,cacheReadTokens,outputTokens,cacheHitPercent,
    cost:priced?cost:(zeroCostErrs||!selected.length?0:null),priced,success,errors,points,
    models:[...models.values()].map(m=>{
      const mIn=m.inputTokens+m.cacheReadTokens;
      const ttftBucket=modelTtfts.get(m.id);
      const {zeroCostErrs:_omitZeroErrs,...restModel}=m;
      return{...restModel,avgTtftMs:ttftBucket?summarizeTtftPool(ttftBucket.genuine,ttftBucket.fallback):null,cacheHitPercent:mIn>0?Number((m.cacheReadTokens/mIn*100).toFixed(1)):null,cost:m.priced?m.cost:(m.zeroCostErrs?0:null),avgTps:m.duration?m.output*1000/m.duration:null};
    }).sort((a,b)=>b.tokens-a.tokens||a.id.localeCompare(b.id))
  };
}

export function annotateCacheAnomalies(requests=[],{maxGapMs=180000,minPrevCache=4000,minPrevHit=50,minCurInput=4000,minMissedInput=16000,minKeepRatio=0.6}={}) {
  const anomalies=new Map();
  if(!Array.isArray(requests)||!requests.length)return anomalies;
  const ordered=requests
    .filter(r=>r&&r.conversationId&&Number.isFinite(r.timestampMs)&&r.status!=='error')
    .slice()
    .sort((a,b)=>a.timestampMs-b.timestampMs||String(a.id||'').localeCompare(String(b.id||'')));
  const cachedModels=new Set();
  for(const r of ordered){if((r.cacheReadTokens||0)>0)cachedModels.add(modelIdentity(r.model).id);}
  const lastByKey=new Map();
  for(const r of ordered){
    if(r.kind==='compaction'||r.role==='compaction'){
      // A compaction rewrites the prompt prefix, so the next request's cache drop is expected.
      for(const k of [...lastByKey.keys()]){if(k.startsWith(`${r.conversationId}::`))lastByKey.delete(k);}
      continue;
    }
    if(isAuxiliaryRequest(r))continue;
    const modelId=modelIdentity(r.model).id;
    const key=`${r.conversationId}::${modelId}`;
    const curIn=r.inputTokens||0,curCache=r.cacheReadTokens||0,curTotalIn=curIn+curCache;
    const curHit=curTotalIn>0?Number((curCache/curTotalIn*100).toFixed(1)):null;
    const prev=lastByKey.get(key);
    let anomalous=false;
    if(prev&&curHit!=null&&curTotalIn>=minCurInput&&curTotalIn>=prev.totalIn*minKeepRatio){
      const gapMs=r.timestampMs-prev.timestampMs;
      if(gapMs>=0&&gapMs<=maxGapMs){
        if(prev.cache>=minPrevCache&&prev.hit>=minPrevHit){
          if(curCache===0){
            anomalies.set(r.id,{kind:'cleared',gapMs,prevHit:prev.hit,curHit:0,prevCache:prev.cache,curCache:0,prevTotalIn:prev.totalIn});
            anomalous=true;
          }else if(prev.hit-curHit>=40&&curHit<20&&curCache<prev.cache*0.5){
            anomalies.set(r.id,{kind:'dropped',gapMs,prevHit:prev.hit,curHit,prevCache:prev.cache,curCache,prevTotalIn:prev.totalIn});
            anomalous=true;
          }
        }else if(curCache===0&&cachedModels.has(modelId)&&(prev.anomalous||prev.totalIn>=minMissedInput)){
          anomalies.set(r.id,{kind:'missed',gapMs,prevHit:prev.hit,curHit:0,prevCache:prev.cache,curCache:0,prevTotalIn:prev.totalIn});
          anomalous=true;
        }
      }
    }
    if(curTotalIn>=2000&&curHit!=null){
      lastByKey.set(key,{timestampMs:r.timestampMs,cache:curCache,hit:curHit,totalIn:curTotalIn,anomalous});
    }
  }
  return anomalies;
}

export function subscriptionIdentity(tier={}) {
  const cleanName=typeof tier?.name==='string'?tier.name.replace(/\s+/g,' ').trim().slice(0,80):'';
  const id=typeof tier?.id==='string'?tier.id.trim():'';
  const values=[cleanName,id,tier?.description||''].join(' ');
  const family=/ultra/i.test(values)?'ultra':/\bpro\b/i.test(values)?'pro':/plus/i.test(values)?'plus':/team|business|enterprise/i.test(values)?'team':/free|standard|default/i.test(values)?'free':'unknown';
  let multiplier=null;
  if(family==='ultra'){
    const explicit=tier?.multiplier===20||tier?.multiplier===5?tier.multiplier:Number(values.match(/(?:\bultra[\s_-]*|\b)(20|5)\s*[x×](?=$|[\W_])/i)?.[1]||0);
    if(explicit===20||explicit===5){
      multiplier=explicit;
    }else{
      const upgradeText=typeof tier?.upgradeSubscriptionText==='string'?tier.upgradeSubscriptionText.trim():'';
      const upgradeUri=typeof tier?.upgradeSubscriptionUri==='string'?tier.upgradeSubscriptionUri.trim():'';
      if(/ultra[\s_-]*lite/i.test(values)||/\bupgrade\s+to\s+an?\s+higher\s+google\s+ai\s+ultra\s+plan\b|\bhighest\s+rate\s+limits\b/i.test(upgradeText)||Boolean(upgradeUri)){
        multiplier=5;
      }else if(/\bsubscribed\s+to\s+the\s+best\s+google\s+ai\s+plan\b/i.test(upgradeText)){
        multiplier=20;
      }
    }
  }
  return {family,multiplier,style:family==='ultra'&&multiplier?`ultra${multiplier}`:family,label:family==='ultra'&&multiplier?`Google AI Ultra ${multiplier}x`:cleanName||'-',id};
}

export function distributionModels(models,limit=5) {
  const active=models.filter(model=>model.tokens>0||model.cost>0);
  const entries=active.slice(0,limit).map(model=>({id:model.id,tokens:model.tokens,cost:model.cost}));
  const rest=active.slice(limit),priced=rest.filter(model=>Number.isFinite(model.cost));
  if(rest.length)entries.push({id:'__other__',tokens:rest.reduce((sum,model)=>sum+model.tokens,0),cost:priced.length?priced.reduce((sum,model)=>sum+model.cost,0):null});
  return entries;
}

// Each class carries what the user can actually do about it, shown next to the raw error.
const ERROR_TIPS = {
  eof: ['网络中途断开，多半是代理或节点不稳。Antigravity 通常会自动重试；反复出现就换个节点。', 'The connection dropped mid-request, usually an unstable proxy or node. Antigravity often retries; switch nodes if it keeps happening.'],
  timeout: ['等太久没有回应：网络慢或服务端在排队。稍等再试；一直超时就检查代理。', 'No response in time: slow network or a server queue. Retry shortly; check your proxy if it keeps timing out.'],
  'rate-limit': ['额度用完或请求太频繁。看输入框旁的额度圆环：用完了就等重置或换模型，没用完就等一两分钟再试。', 'Quota used up or too many requests. Check the quota ring: wait for the reset or switch models if it is empty, otherwise retry in a minute.'],
  unavailable: ['Google 那边暂时忙不过来，不是你的问题。等几分钟再试，不用改设置、不用换账号。', 'Google is temporarily overloaded; nothing is wrong on your side. Retry in a few minutes without changing settings.'],
  verify: ['当前 Google 账号需要完成验证。请先在浏览器打开验证链接完成确认，再回来重试。', 'This Google account needs verification. Open the verification link in your browser to confirm, then retry.'],
  region: ['账号或所在地区不在支持范围，或当前订阅没有这个模型的权限。换更快的网络解决不了，请确认账号地区和订阅档位。', 'Your account region or plan does not allow this. A faster network will not help; check the account region and plan.'],
  connection: ['连不上服务器：检查代理软件是否开着、节点是否可用。', 'Cannot reach the server: check that your proxy app is running and the node works.'],
  auth: ['登录已过期或凭据失效，退出后重新登录 Antigravity。', 'Sign-in expired or credentials are invalid; sign out and sign in to Antigravity again.'],
  other: ['没有识别出类型，原文已保留，可以复制给别人帮忙看。', 'Unrecognized error; the original text is kept so you can share it.']
};

const VERIFY_REFUSAL_RE = /(?:verify\s+your\s+(?:account|identity|age|email)|account\s+needs?\s+to\s+be\s+verified|complete\s+verification|verification\s+required|accounts\.google\.com\/[^\s"'<>]*|myaccount\.google\.com\/[^\s"'<>]*(?:verify|age|check)|support\.google\.com\/accounts\/[^\s"'<>]*)/i;
const VERIFY_LINK_RE = /https:\/\/(?:accounts|myaccount|policies|support)\.google\.com\/[^\s"'<>)\]}]+/i;
const ELIGIBILITY_TRANSIENT_RE = /\beligibility\s*check\b/i;

export function isTransientEligibilityError(raw = '') {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text || VERIFY_REFUSAL_RE.test(text)) return false;
  return ELIGIBILITY_TRANSIENT_RE.test(text);
}

export function classifyRetryReason(raw = '') {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const pick = (code, zh, en) => ({ code, zh, en, tipZh: ERROR_TIPS[code][0], tipEn: ERROR_TIPS[code][1] });
  if (/unexpected\s+eof|\beof\b|connection\s+reset|broken\s+pipe/i.test(text)) return pick('eof', '网络连接中断 (EOF)', 'Connection dropped (EOF)');
  if (/context\s+deadline\s+exceeded|timeout|timed\s*out/i.test(text)) return pick('timeout', '请求超时', 'Request timeout');
  if (/\b429\b|resource_exhausted|rate\s*limit|too\s+many\s+requests|quota/i.test(text)) return pick('rate-limit', '限流或配额不足 (429)', 'Rate limited or quota (429)');
  if (/\b503\b|\b502\b|\b504\b|unavailable|overloaded|capacity|high\s+demand/i.test(text)) return pick('unavailable', '上游服务繁忙 (503)', 'Upstream busy (503)');
  if (/\b401\b|unauthenticated|invalid\s+credentials|token\s+(?:has\s+)?expired|sign\s*in\s+again|re-?authenticate/i.test(text)) return pick('auth', '登录过期', 'Sign-in expired');
  // Surface Google account verification requirements before generic 403/region/network checks (magpie-plugins #2422, MIT).
  if (VERIFY_REFUSAL_RE.test(text)) {
    const rawUrl = text.match(VERIFY_LINK_RE)?.[0] || '';
    const verifyUrl = rawUrl.replace(/[.,;!?]+$/, '');
    const base = pick('verify', '需要验证 Google 账号', 'Google account verification required');
    if (verifyUrl) {
      return {
        ...base,
        verifyUrl,
        tipZh: `当前 Google 账号需要完成验证，请先打开 ${verifyUrl} 完成确认后再试。`,
        tipEn: `This Google account needs verification. Open ${verifyUrl} to confirm, then retry.`
      };
    }
    return base;
  }
  if (/\b403\b|eligibility\s*check|region|location|country|not\s+available\s+in\s+your|unsupported/i.test(text)) return pick('region', '地区或权限受限', 'Region or access restricted');
  if (/econnrefused|proxy|tls|handshake|dns|no\s+such\s+host|network/i.test(text)) return pick('connection', '代理或网络连接异常', 'Proxy or network error');
  const compact = text.slice(0, 60);
  return { ...pick('other', compact, compact) };
}

/** When a running conversation last moved. Waiting on the user, subagents or background tasks is not "stuck". */
export function trackStall(prev, ex, active, now = Date.now()) {
  const quietWait = Boolean(ex?.live?.waiting || ex?.hasRunningSubagents || ex?.activeSubagents?.length || (ex?.backgroundTaskCount || 0) > 0);
  if (!active || quietWait) return { next: null, changed: Boolean(prev) };
  const sig = `${ex.lastStepIndex ?? ''}|${ex.live?.progressSig ?? ''}|${ex.contextUsage?.estimatedTokensUsed ?? ''}`;
  if (!prev || prev.sig !== sig) return { next: { sig, sinceMs: now, minutes: 0, ex }, changed: Boolean(prev?.minutes) };
  const minutes = Math.floor((now - prev.sinceMs) / 60000);
  return { next: { ...prev, minutes, ex }, changed: minutes !== prev.minutes };
}

/** The latest error text if it appeared since the last look at this conversation; the first look never counts. */
export function newErrorSince(seen, cid, ex) {
  const text = ex?.live?.lastCase === 'errorMessage' ? String(ex.live.errorText || '').trim() : '';
  const sig = text ? `${ex.lastStepIndex ?? ''}:${text}` : '';
  const looked = seen.has(cid), prev = seen.get(cid);
  // A moment without an error (state briefly unreadable) must not make the same old error look new again.
  seen.set(cid, sig || prev || '');
  return looked && sig && sig !== prev ? text : '';
}
