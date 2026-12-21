import {
  getAppDataDir,
  listConversationIds,
  readConversationDatabase,
  readConversationSummaries
} from './database.mjs';
import {
  DEFAULT_MODEL_PRICING,
  computeCostFromPricing,
  getModelContextLimit,
  normalizeModelKey,
  resolveModelPricing
} from './pricing.mjs';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const ACTIVITY_LOOKBACK_MS = 371 * 24 * 60 * 60 * 1000;
const CACHE_ANOMALY_WINDOW_MS = 10 * 60 * 1000;
const MAX_DASHBOARD_REQUESTS = 2000;
const CONV_TELEMETRY_CACHE = new Map();
const CONV_TELEMETRY_CACHE_LIMIT = 64;

function calcSpeed(gen) {
  if (!gen || typeof gen.streamingMs !== 'number' || gen.streamingMs <= 50) return null;
  const tokens = gen.outputTokens > 0 ? gen.outputTokens : gen.responseTokens;
  if (!tokens || tokens <= 0) return null;
  const rawTokPerSec = tokens / (gen.streamingMs / 1000);
  if (!Number.isFinite(rawTokPerSec) || rawTokPerSec <= 0) return null;

  // Tool-call arguments are often generated server-side during TTFT and flushed in a single
  // 50~400ms burst, producing artificial 1000~50000 tok/s spikes if divided by streamingMs alone.
  const ttftMs = typeof gen.ttftMs === 'number' && gen.ttftMs > 0 ? gen.ttftMs : 0;
  const isBufferedFlush = rawTokPerSec > 600
    || (gen.streamingMs < 250 && ttftMs > gen.streamingMs * 8 && rawTokPerSec > 450);
  if (isBufferedFlush) {
    if (tokens >= 300 && ttftMs > 0) {
      const e2eTokPerSec = tokens / ((ttftMs + gen.streamingMs) / 1000);
      if (Number.isFinite(e2eTokPerSec) && e2eTokPerSec > 0 && e2eTokPerSec <= 600) {
        return Number(e2eTokPerSec.toFixed(1));
      }
    }
    return null;
  }
  return Number(rawTokPerSec.toFixed(1));
}

function apportionCounts(weights, targetTotal) {
  const totalWeight = weights.reduce((sum, w) => sum + Math.max(0, w), 0);
  if (!(totalWeight > 0) || !(targetTotal > 0)) return weights.map(() => 0);
  const exact = weights.map(w => (targetTotal * Math.max(0, w)) / totalWeight);
  const counts = exact.map(Math.floor);
  const order = exact
    .map((value, index) => ({ index, remainder: value - counts[index] }))
    .sort((a, b) => b.remainder - a.remainder);
  const remaining = targetTotal - counts.reduce((sum, count) => sum + count, 0);
  for (let i = 0; i < remaining; i++) counts[order[i % order.length].index]++;
  return counts;
}

function resolvePoolKey(modelName = '') {
  const raw = String(modelName || '');
  if (/claude|opus|sonnet|haiku|gpt/i.test(raw)) return 'claude';
  if (/argon/i.test(raw)) return 'argon';
  if (/gemini|orchestrator/i.test(raw)) return 'gemini';
  return 'gemini';
}

export function classifyError(message = '') {
  const msg = String(message || '');
  if (/context canceled|cancelled by user|canceled by user/i.test(msg)) return 'canceled';
  if (/stream\s+idle\s+timeout|stream\s+reading\s+error|\bEOF\b|timeout|deadline\s+exceeded/i.test(msg)) return 'stall';
  return 'error';
}

function localDayKey(timestampMs) {
  const d = new Date(timestampMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getRangeStartMs(range, nowMs, externalWeeklyStartMs = null) {
  const d = new Date(nowMs);
  if (range === 'weeklyQuota') {
    if (typeof externalWeeklyStartMs === 'number' && Number.isFinite(externalWeeklyStartMs) && externalWeeklyStartMs > 0 && externalWeeklyStartMs <= nowMs) {
      return externalWeeklyStartMs;
    }
    return nowMs - SEVEN_DAYS_MS;
  }
  if (range === 'today') {
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  if (range === '24h') return nowMs - 24 * 60 * 60 * 1000;
  if (range === '7d') return nowMs - SEVEN_DAYS_MS;
  if (range === '30d') return nowMs - 30 * 24 * 60 * 60 * 1000;
  return 0;
}

export function getConversationTelemetry(appDataDir = getAppDataDir(), conversationId = '', settings = {}) {
  const targetId = String(conversationId || '').trim();
  const summaries = targetId ? readConversationSummaries(appDataDir) : new Map();

  const parsed = targetId ? readConversationDatabase(appDataDir, targetId) : null;
  const summary = targetId ? summaries.get(targetId) : null;
  const cacheKey = targetId ? `${appDataDir}\0${targetId}` : '';
  const cacheStamp = parsed
    ? `${parsed.stamp || parsed.mtimeMs}:${parsed.stepCount}:${parsed.generations.length}:${parsed.compactionCount}:${parsed.latestCheckpoint?.idx ?? -1}:${parsed.latestCheckpoint?.summaryTokens ?? 0}:${summary?.title || ''}`
    : '';
  if (cacheKey && cacheStamp) {
    const hit = CONV_TELEMETRY_CACHE.get(cacheKey);
    if (hit && hit.stamp === cacheStamp) {
      CONV_TELEMETRY_CACHE.delete(cacheKey);
      CONV_TELEMETRY_CACHE.set(cacheKey, hit);
      return hit.value;
    }
  }

  if (!parsed || !parsed.generations.length) {
    return {
      conversationId: targetId || '',
      title: summary?.title || '新会话',
      modelName: '',
      context: {
        usedTokens: 0,
        maxTokens: 512_000,
        percent: 0,
        categories: [],
        estimated: true,
        compacted: false,
        preCompactPercent: null,
        compactionCount: parsed?.compactionCount || 0,
        source: 'empty'
      },
      speed: {
        latestTokPerSec: null,
        avgTokPerSec: null,
        latestTtftMs: null,
        cacheHitRate: 0,
        totalInputTokens: 0,
        totalCacheReadTokens: 0,
        totalOutputTokens: 0,
        totalThinkingTokens: 0,
        requestCount: 0,
        recentSpeeds: []
      }
    };
  }

  const gens = parsed.generations;
  const hasProviderUsage = g => Number.isFinite(g?.providerInputTokens) && g.providerInputTokens > 0;
  const hasLandedContext = g => hasProviderUsage(g) || Boolean(g?.context && g.stepIndices?.length);
  const landed = gens.filter(hasLandedContext);
  const latestGen = landed.at(-1) || gens.filter(g => g?.context).at(-1) || gens.at(-1);
  const modelName = latestGen.modelName || latestGen.responseModel || '';

  let maxTokens = latestGen.context?.maxTokens > 0 ? latestGen.context.maxTokens : 0;
  if (!maxTokens) {
    for (let i = gens.length - 1; i >= 0; i--) {
      if (gens[i].modelName === modelName && gens[i].context?.maxTokens > 0) {
        maxTokens = gens[i].context.maxTokens;
        break;
      }
    }
  }
  if (!maxTokens) maxTokens = getModelContextLimit(modelName);

  const hasActual = hasProviderUsage(latestGen);
  const baseUsedTokens = hasActual
    ? latestGen.providerInputTokens
    : Math.max(0, latestGen.context?.usedTokens ?? (latestGen.inputTokens + latestGen.cacheReadTokens));

  let rawCategories = latestGen.context?.categories || [];
  if (!rawCategories.length) {
    for (let i = gens.length - 1; i >= 0; i--) {
      if (gens[i].context?.categories?.length) {
        rawCategories = gens[i].context.categories;
        break;
      }
    }
  }

  const cp = parsed.latestCheckpoint;
  const genMaxStep = Array.isArray(latestGen.stepIndices) && latestGen.stepIndices.length
    ? Math.max(...latestGen.stepIndices)
    : -1;
  const isPostCompact = Boolean(
    cp && (
      (genMaxStep >= 0 && cp.idx > genMaxStep)
      || (genMaxStep < 0 && cp.timestampMs > (latestGen.timestampMs || 0))
    ) && baseUsedTokens > 0
  );

  let usedTokens = baseUsedTokens;
  let groups = rawCategories;
  let compacted = false;
  let preCompactPercent = null;

  if (isPostCompact) {
    const nonChatCategories = rawCategories.filter(cat => !/^(?:chat\s+)?messages$/i.test(String(cat.label || '').trim()));
    const fixedTokens = nonChatCategories.length
      ? nonChatCategories.reduce((sum, cat) => sum + Math.max(0, Number(cat.tokens) || 0), 0)
      : Math.min(Math.round(baseUsedTokens * 0.12), 18_000);
    const summaryEst = cp.summaryTokens > 0
      ? cp.summaryTokens
      : Math.min(Math.round(baseUsedTokens * 0.12), 12_000);
    const estTotal = fixedTokens + summaryEst;
    if (estTotal < baseUsedTokens) {
      compacted = true;
      preCompactPercent = maxTokens > 0 ? Math.min(100, Number(((baseUsedTokens / maxTokens) * 100).toFixed(1))) : null;
      usedTokens = Math.min(maxTokens, estTotal);
      groups = [
        ...nonChatCategories,
        { key: 'compact-checkpoint', label: 'Chat Messages (压缩摘要)', tokens: summaryEst, children: [] }
      ].filter(c => c.tokens > 0);
    }
  }

  let categories;
  if (groups.length > 0 && usedTokens > 0) {
    const counts = apportionCounts(groups.map(g => Number(g.tokens) || 0), usedTokens);
    categories = groups.map((g, index) => ({
      ...g,
      tokens: counts[index]
    })).filter(c => c.tokens > 0);
  } else if (usedTokens > 0) {
    categories = hasActual
      ? [
          { key: 'cached', label: '缓存命中上下文', tokens: latestGen.cacheReadTokens, children: [] },
          { key: 'input', label: '新输入上下文', tokens: latestGen.inputTokens, children: [] }
        ].filter(c => c.tokens > 0)
      : [];
  } else {
    categories = [];
  }

  const percent = maxTokens > 0 ? Math.min(100, Number(((usedTokens / maxTokens) * 100).toFixed(1))) : 0;
  const context = {
    usedTokens,
    maxTokens,
    percent,
    categories,
    estimated: compacted || !hasActual,
    compacted,
    preCompactPercent,
    compactionCount: parsed.compactionCount || 0,
    source: compacted ? 'post-compact-estimate' : hasActual ? 'provider-usage' : (latestGen.context ? 'client-estimate' : 'fallback')
  };

  let totalInputTokens = 0;
  let totalCacheReadTokens = 0;
  let totalOutputTokens = 0;
  let totalThinkingTokens = 0;
  const speeds = [];
  let latestTtftMs = null;

  for (const g of gens) {
    totalInputTokens += g.inputTokens;
    totalCacheReadTokens += g.cacheReadTokens;
    totalOutputTokens += g.outputTokens;
    totalThinkingTokens += g.thinkingTokens;
    if (typeof g.ttftMs === 'number' && g.ttftMs > 0) latestTtftMs = Math.round(g.ttftMs);
    const sp = calcSpeed(g);
    if (sp !== null) {
      speeds.push({
        speed: sp,
        ttftMs: typeof g.ttftMs === 'number' ? Math.round(g.ttftMs) : null,
        outputTokens: g.outputTokens,
        modelName: g.modelName
      });
    }
  }

  const promptDenominator = totalInputTokens + totalCacheReadTokens;
  const cacheHitRate = promptDenominator > 0
    ? Number(((totalCacheReadTokens / promptDenominator) * 100).toFixed(1))
    : 0;
  const avgTokPerSec = speeds.length
    ? Number((speeds.reduce((acc, s) => acc + s.speed, 0) / speeds.length).toFixed(1))
    : null;
  const latestTokPerSec = speeds.length ? speeds[speeds.length - 1].speed : null;

  const result = {
    conversationId: targetId,
    title: summary?.title || targetId.slice(0, 8),
    modelName,
    context,
    speed: {
      latestTokPerSec,
      avgTokPerSec,
      latestTtftMs,
      cacheHitRate,
      totalInputTokens,
      totalCacheReadTokens,
      totalOutputTokens,
      totalThinkingTokens,
      requestCount: gens.length,
      recentSpeeds: speeds.slice(-14)
    }
  };
  if (cacheKey && cacheStamp) {
    if (CONV_TELEMETRY_CACHE.has(cacheKey)) {
      CONV_TELEMETRY_CACHE.delete(cacheKey);
    } else if (CONV_TELEMETRY_CACHE.size >= CONV_TELEMETRY_CACHE_LIMIT) {
      const oldest = CONV_TELEMETRY_CACHE.keys().next().value;
      if (oldest) CONV_TELEMETRY_CACHE.delete(oldest);
    }
    CONV_TELEMETRY_CACHE.set(cacheKey, { stamp: cacheStamp, value: result });
  }
  return result;
}

export function getDashboardTelemetry(
  appDataDir = getAppDataDir(),
  { range = 'weeklyQuota', settings = {}, weeklyStartMs: externalWeeklyStartMs = null, weeklyPoolStarts = null, livePricing = null } = {}
) {
  const nowMs = Date.now();
  const rangeStartMs = getRangeStartMs(range, nowMs, externalWeeklyStartMs);
  const liveRates = Array.isArray(livePricing?.rates) ? livePricing.rates : null;

  let earliestNeededMs = rangeStartMs > 0 ? rangeStartMs : nowMs - SEVEN_DAYS_MS;
  if (weeklyPoolStarts && typeof weeklyPoolStarts === 'object') {
    for (const v of Object.values(weeklyPoolStarts)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < earliestNeededMs) {
        earliestNeededMs = v;
      }
    }
  }
  if (rangeStartMs === 0) earliestNeededMs = 0;

  const summaries = readConversationSummaries(appDataDir);
  const convFiles = listConversationIds(appDataDir);
  const pricingMemo = new Map();
  const resolvePricingCached = (modelName = '', role = '') => {
    const key = `${modelName}\0${role}`;
    let hit = pricingMemo.get(key);
    if (!hit) {
      hit = resolveModelPricing(modelName, settings.customPricing, liveRates, role);
      pricingMemo.set(key, hit);
    }
    return hit;
  };
  const estimateCostCached = event => {
    const pricing = resolvePricingCached(event.modelName || event.responseModel, event.role || '');
    return computeCostFromPricing(event, pricing);
  };
  const eventFloorMs = earliestNeededMs > 0 ? Math.max(0, earliestNeededMs - CACHE_ANOMALY_WINDOW_MS) : 0;
  const activityFloorMs = nowMs - ACTIVITY_LOOKBACK_MS;
  const scanFloorMs = earliestNeededMs === 0 ? 0 : Math.min(earliestNeededMs, activityFloorMs);

  const allEvents = [];
  const activityDailyMap = new Map();
  const recordActivityDay = (ts, entry, usd) => {
    if (ts < activityFloorMs) return;
    const day = localDayKey(ts);
    let row = activityDailyMap.get(day);
    if (!row) {
      row = {
        day,
        requests: 0,
        tokens: 0,
        inputTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        usd: 0
      };
      activityDailyMap.set(day, row);
    }
    const inp = Math.max(0, Number(entry.inputTokens) || 0);
    const cache = Math.max(0, Number(entry.cacheReadTokens) || 0);
    const out = Math.max(0, Number(entry.outputTokens) || 0);
    row.requests++;
    row.inputTokens += inp;
    row.cacheReadTokens += cache;
    row.outputTokens += out;
    row.tokens += inp + cache + out;
    row.usd += usd;
  };

  for (const file of convFiles) {
    if (scanFloorMs > 0 && file.mtimeMs < scanFloorMs - 60_000) {
      continue;
    }
    const parsed = readConversationDatabase(appDataDir, file.id);
    if (!parsed) continue;
    const summary = summaries.get(file.id);
    const title = summary?.title || `会话 ${file.id.slice(0, 8)}`;

    for (const g of parsed.generations) {
      const ts = g.timestampMs || parsed.mtimeMs;
      const needEvent = eventFloorMs === 0 || ts >= eventFloorMs;
      const needActivity = ts >= activityFloorMs;
      if (!needEvent && !needActivity) continue;
      const cost = estimateCostCached(g);
      if (needActivity) recordActivityDay(ts, g, cost.totalUsd);
      if (!needEvent) continue;
      const speed = calcSpeed(g);
      const totalPrompt = g.inputTokens + g.cacheReadTokens;
      const cacheHitRate = totalPrompt > 0 ? Number(((g.cacheReadTokens / totalPrompt) * 100).toFixed(1)) : null;
      const rawError = g.error || '';
      const hasRetryError = (g.retryErrors || []).length > 0;
      const errorKind = (rawError || hasRetryError) ? classifyError(rawError || g.retryErrors[0]) : '';

      allEvents.push({
        id: `${file.id}:gen:${g.index}`,
        conversationId: file.id,
        title,
        index: g.index,
        timestampMs: ts,
        dayKey: localDayKey(ts),
        modelName: g.modelName || g.responseModel || '未知模型',
        modelKey: cost.pricing.modelKey,
        poolKey: resolvePoolKey(g.modelName || g.responseModel),
        role: g.role,
        isCompaction: false,
        inputTokens: g.inputTokens,
        cacheReadTokens: g.cacheReadTokens,
        outputTokens: g.outputTokens,
        thinkingTokens: g.thinkingTokens,
        cacheHitRate,
        cacheAnomaly: null,
        ttftMs: typeof g.ttftMs === 'number' ? Math.round(g.ttftMs) : null,
        streamingMs: typeof g.streamingMs === 'number' ? Math.round(g.streamingMs) : null,
        speed,
        retries: g.retries || 0,
        retryErrors: g.retryErrors || [],
        error: rawError,
        errorKind,
        totalUsd: cost.totalUsd,
        cacheSavedUsd: cost.cacheSavedUsd,
        contextPercent: g.context?.maxTokens > 0
          ? Number(((g.context.usedTokens / g.context.maxTokens) * 100).toFixed(1))
          : null
      });
    }

    for (const cpReq of parsed.checkpointRequests || []) {
      const ts = cpReq.timestampMs || parsed.mtimeMs;
      const needEvent = eventFloorMs === 0 || ts >= eventFloorMs;
      const needActivity = ts >= activityFloorMs;
      if (!needEvent && !needActivity) continue;
      const cost = estimateCostCached(cpReq);
      if (needActivity) recordActivityDay(ts, cpReq, cost.totalUsd);
      if (!needEvent) continue;
      const totalPrompt = cpReq.inputTokens + cpReq.cacheReadTokens;
      const cacheHitRate = totalPrompt > 0 ? Number(((cpReq.cacheReadTokens / totalPrompt) * 100).toFixed(1)) : null;
      allEvents.push({
        id: `${file.id}:cp:${cpReq.stepIndex}`,
        conversationId: file.id,
        title,
        index: cpReq.stepIndex,
        timestampMs: ts,
        dayKey: localDayKey(ts),
        modelName: cpReq.modelName || '未知模型',
        modelKey: cost.pricing.modelKey,
        poolKey: resolvePoolKey(cpReq.modelName),
        role: cpReq.isCompaction ? 'compaction' : 'checkpoint',
        isCompaction: Boolean(cpReq.isCompaction),
        inputTokens: cpReq.inputTokens,
        cacheReadTokens: cpReq.cacheReadTokens,
        outputTokens: cpReq.outputTokens,
        thinkingTokens: cpReq.thinkingTokens,
        cacheHitRate,
        cacheAnomaly: null,
        ttftMs: null,
        streamingMs: cpReq.durationMs,
        speed: null,
        retries: 0,
        retryErrors: [],
        error: '',
        errorKind: '',
        totalUsd: cost.totalUsd,
        cacheSavedUsd: cost.cacheSavedUsd,
        contextPercent: null
      });
    }
  }

  // Chronological pass for cache drop/miss anomaly detection per conversation & model family
  allEvents.sort((a, b) => a.timestampMs - b.timestampMs || a.index - b.index);
  const lastCacheState = new Map();
  for (const ev of allEvents) {
    if (ev.isCompaction) continue;
    const promptIn = ev.inputTokens + ev.cacheReadTokens;
    if (promptIn <= 0) continue;
    const key = `${ev.conversationId}:${ev.modelKey}`;
    const prev = lastCacheState.get(key);
    if (prev && ev.timestampMs >= prev.ts) {
      const gapMs = ev.timestampMs - prev.ts;
      const prevPrompt = prev.input + prev.cache;
      if (gapMs <= CACHE_ANOMALY_WINDOW_MS && prevPrompt >= 10_000 && promptIn >= 5_000) {
        const curHit = ev.cacheHitRate ?? 0;
        const gapSec = Math.max(1, Math.round(gapMs / 1000));
        if (prev.hit >= 50 && curHit === 0) {
          ev.cacheAnomaly = { kind: 'cleared', prevHit: prev.hit, curHit, gapSec, prevCache: prev.cache };
        } else if (prev.hit >= 50 && prev.hit - curHit >= 30) {
          ev.cacheAnomaly = { kind: 'dropped', prevHit: prev.hit, curHit, gapSec, prevCache: prev.cache };
        } else if (prev.cache === 0 && ev.cacheReadTokens === 0 && promptIn >= 15_000) {
          ev.cacheAnomaly = { kind: 'missed', prevHit: 0, curHit: 0, gapSec, prevCache: 0 };
        }
      }
    }
    lastCacheState.set(key, {
      ts: ev.timestampMs,
      hit: ev.cacheHitRate ?? 0,
      input: ev.inputTokens,
      cache: ev.cacheReadTokens
    });
  }

  // Compute local consumption inside each live quota pool window (used by Quota tab)
  const defaultWeeklyStart = (typeof externalWeeklyStartMs === 'number' && Number.isFinite(externalWeeklyStartMs) && externalWeeklyStartMs > 0)
    ? externalWeeklyStartMs
    : (nowMs - SEVEN_DAYS_MS);
  const quotaPools = {
    gemini: { requests: 0, totalTokens: 0, totalUsd: 0, startMs: Number(weeklyPoolStarts?.gemini) || defaultWeeklyStart },
    claude: { requests: 0, totalTokens: 0, totalUsd: 0, startMs: Number(weeklyPoolStarts?.claude) || defaultWeeklyStart },
    argon: { requests: 0, totalTokens: 0, totalUsd: 0, startMs: Number(weeklyPoolStarts?.argon) || defaultWeeklyStart }
  };
  for (const ev of allEvents) {
    const pool = quotaPools[ev.poolKey] || quotaPools.gemini;
    if (ev.timestampMs >= pool.startMs) {
      pool.requests++;
      pool.totalTokens += ev.inputTokens + ev.cacheReadTokens + ev.outputTokens;
      pool.totalUsd += ev.totalUsd;
    }
  }

  // Descending order for UI (reverse already-ascending array in O(N))
  allEvents.reverse();
  const inRange = allEvents.filter(e => e.timestampMs >= rangeStartMs);

  let totalInputTokens = 0;
  let totalCacheReadTokens = 0;
  let totalOutputTokens = 0;
  let totalThinkingTokens = 0;
  let totalUsd = 0;
  let totalSavedUsd = 0;
  let speedSum = 0;
  let speedCount = 0;
  let ttftSum = 0;
  let ttftCount = 0;

  const modelMap = new Map();
  const dailyMap = new Map();

  for (const ev of inRange) {
    totalInputTokens += ev.inputTokens;
    totalCacheReadTokens += ev.cacheReadTokens;
    totalOutputTokens += ev.outputTokens;
    totalThinkingTokens += ev.thinkingTokens;
    totalUsd += ev.totalUsd;
    totalSavedUsd += ev.cacheSavedUsd;

    if (!ev.isCompaction) {
      if (ev.speed !== null) {
        speedSum += ev.speed;
        speedCount++;
      }
      if (ev.ttftMs !== null && ev.ttftMs > 0) {
        ttftSum += ev.ttftMs;
        ttftCount++;
      }
    }

    const hasError = Boolean(ev.error) || ev.retryErrors.length > 0;

    const mKey = ev.modelName;
    if (!modelMap.has(mKey)) {
      modelMap.set(mKey, {
        modelName: mKey,
        modelKey: ev.modelKey,
        requests: 0,
        inputTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        totalUsd: 0,
        speedSum: 0,
        speedCount: 0,
        ttftSum: 0,
        ttftCount: 0,
        errors: 0
      });
    }
    const m = modelMap.get(mKey);
    m.requests++;
    m.inputTokens += ev.inputTokens;
    m.cacheReadTokens += ev.cacheReadTokens;
    m.outputTokens += ev.outputTokens;
    m.thinkingTokens += ev.thinkingTokens;
    m.totalUsd += ev.totalUsd;
    if (!ev.isCompaction && ev.speed !== null) {
      m.speedSum += ev.speed;
      m.speedCount++;
    }
    if (!ev.isCompaction && ev.ttftMs !== null && ev.ttftMs > 0) {
      m.ttftSum += ev.ttftMs;
      m.ttftCount++;
    }
    if (hasError) m.errors++;

    if (!dailyMap.has(ev.dayKey)) {
      dailyMap.set(ev.dayKey, { day: ev.dayKey, requests: 0, tokens: 0, usd: 0 });
    }
    const d = dailyMap.get(ev.dayKey);
    d.requests++;
    d.tokens += ev.inputTokens + ev.cacheReadTokens + ev.outputTokens;
    d.usd += ev.totalUsd;
  }

  const promptDenom = totalInputTokens + totalCacheReadTokens;
  const cacheHitRate = promptDenom > 0 ? Number(((totalCacheReadTokens / promptDenom) * 100).toFixed(1)) : 0;

  const models = [...modelMap.values()]
    .map(m => {
      const mPrompt = m.inputTokens + m.cacheReadTokens;
      return {
        modelName: m.modelName,
        modelKey: m.modelKey,
        requests: m.requests,
        inputTokens: m.inputTokens,
        cacheReadTokens: m.cacheReadTokens,
        outputTokens: m.outputTokens,
        thinkingTokens: m.thinkingTokens,
        totalTokens: m.inputTokens + m.cacheReadTokens + m.outputTokens,
        cacheHitRate: mPrompt > 0 ? Number(((m.cacheReadTokens / mPrompt) * 100).toFixed(1)) : 0,
        avgSpeed: m.speedCount ? Number((m.speedSum / m.speedCount).toFixed(1)) : null,
        avgTtftMs: m.ttftCount ? Math.round(m.ttftSum / m.ttftCount) : null,
        totalUsd: m.totalUsd,
        errors: m.errors
      };
    })
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const dailyActivity = [...dailyMap.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-14);

  const activityDaily = [...activityDailyMap.values()]
    .sort((a, b) => a.day.localeCompare(b.day));

  // Active & core models pricing rows (avoid cluttering with never-used legacy models)
  const pricingSeenKeys = new Set();
  const pricingRows = [];
  for (const preset of DEFAULT_MODEL_PRICING) {
    const resolved = resolveModelPricing(preset.label, settings.customPricing, liveRates);
    const hasCustom = resolved.isCustom;
    const hasSeenInModels = models.some(m =>
      preset.match.test(m.modelName)
      || normalizeModelKey(m.modelName).toLowerCase() === resolved.modelKey.toLowerCase()
    );
    if (!preset.core && !hasCustom && !hasSeenInModels) continue;
    pricingSeenKeys.add(preset.id);
    pricingSeenKeys.add(resolved.modelKey.toLowerCase());
    pricingRows.push({
      modelKey: resolved.modelKey,
      displayName: preset.label,
      inputPerM: resolved.inputPerM,
      outputPerM: resolved.outputPerM,
      cacheReadPerM: resolved.cacheReadPerM,
      above200k: resolved.above200k || null,
      source: resolved.source,
      isCustom: resolved.isCustom
    });
  }
  for (const m of models) {
    if (/orchestrator/i.test(m.modelName)) continue;
    const resolved = resolveModelPricing(m.modelName, settings.customPricing, liveRates);
    const modelKeyLower = resolved.modelKey.toLowerCase();
    if (pricingSeenKeys.has(resolved.pricingId) || pricingSeenKeys.has(modelKeyLower)) continue;
    pricingSeenKeys.add(resolved.pricingId);
    pricingSeenKeys.add(modelKeyLower);
    pricingRows.push({
      modelKey: resolved.modelKey,
      displayName: resolved.modelKey,
      inputPerM: resolved.inputPerM,
      outputPerM: resolved.outputPerM,
      cacheReadPerM: resolved.cacheReadPerM,
      above200k: resolved.above200k || null,
      source: resolved.source,
      isCustom: resolved.isCustom
    });
  }

  return {
    generatedAt: nowMs,
    range,
    rangeStartMs,
    rangeWindow: {
      startMs: rangeStartMs,
      endMs: nowMs,
      source: range === 'weeklyQuota'
        ? (externalWeeklyStartMs ? 'live-quota' : 'rolling-7d')
        : range
    },
    quotaPools,
    overview: {
      requests: inRange.length,
      totalInputTokens,
      totalCacheReadTokens,
      totalOutputTokens,
      totalThinkingTokens,
      totalTokens: totalInputTokens + totalCacheReadTokens + totalOutputTokens,
      cacheHitRate,
      avgSpeed: speedCount ? Number((speedSum / speedCount).toFixed(1)) : null,
      avgTtftMs: ttftCount ? Math.round(ttftSum / ttftCount) : null,
      totalUsd,
      totalSavedUsd,
      conversationCount: new Set(inRange.map(e => e.conversationId)).size
    },
    dailyActivity,
    activityDaily,
    models,
    requests: inRange.slice(0, MAX_DASHBOARD_REQUESTS),
    requestsTotal: inRange.length,
    requestsTruncated: inRange.length > MAX_DASHBOARD_REQUESTS,
    pricing: {
      rows: pricingRows,
      checkedAt: livePricing?.checkedAt || '',
      status: livePricing?.status || 'snapshot'
    }
  };
}
