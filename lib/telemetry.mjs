import {
  getAppDataDir,
  listConversationIds,
  readConversationDatabase,
  readConversationSummaries
} from './database.mjs';
import {
  DEFAULT_MODEL_PRICING,
  estimateCost,
  getModelContextLimit,
  normalizeModelKey,
  resolveModelPricing
} from './pricing.mjs';

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function calcSpeed(gen) {
  if (!gen || typeof gen.streamingMs !== 'number' || gen.streamingMs <= 50) return null;
  const tokens = gen.outputTokens > 0 ? gen.outputTokens : gen.responseTokens;
  if (!tokens || tokens <= 0) return null;
  const tokPerSec = tokens / (gen.streamingMs / 1000);
  if (!Number.isFinite(tokPerSec) || tokPerSec <= 0 || tokPerSec > 5000) return null;
  return Number(tokPerSec.toFixed(1));
}

function getLatestWeeklyResetAnchor(nowMs, resetDay = 1, resetHour = 9) {
  const now = new Date(nowMs);
  const anchor = new Date(now.getTime());
  anchor.setHours(resetHour, 0, 0, 0);
  const dayDiff = (now.getDay() - resetDay + 7) % 7;
  anchor.setDate(now.getDate() - dayDiff);
  if (anchor.getTime() > nowMs) {
    anchor.setDate(anchor.getDate() - 7);
  }
  return anchor.getTime();
}

function getRangeStartMs(range, nowMs, settings) {
  const d = new Date(nowMs);
  if (range === 'weeklyQuota') {
    return getLatestWeeklyResetAnchor(nowMs, settings.weeklyResetDay, settings.weeklyResetHour);
  }
  if (range === 'today') {
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  if (range === '24h') return nowMs - 24 * 60 * 60 * 1000;
  if (range === '7d') return nowMs - 7 * 24 * 60 * 60 * 1000;
  if (range === '30d') return nowMs - 30 * 24 * 60 * 60 * 1000;
  return 0;
}

export function getConversationTelemetry(appDataDir = getAppDataDir(), conversationId = '', settings = {}) {
  const summaries = readConversationSummaries(appDataDir);
  let targetId = conversationId;

  if (!targetId) {
    const list = listConversationIds(appDataDir);
    targetId = list[0]?.id || '';
  }

  const parsed = targetId ? readConversationDatabase(appDataDir, targetId) : null;
  const summary = targetId ? summaries.get(targetId) : null;

  if (!parsed || !parsed.generations.length) {
    return {
      conversationId: targetId || '',
      title: summary?.title || '新会话',
      modelName: '',
      context: {
        usedTokens: 0,
        maxTokens: 1_000_000,
        percent: 0,
        categories: [],
        estimated: true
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
  const latest = gens[gens.length - 1];
  let latestWithContext = null;
  for (let i = gens.length - 1; i >= 0; i--) {
    if (gens[i].context && gens[i].context.maxTokens > 0) {
      latestWithContext = gens[i];
      break;
    }
  }

  const modelName = latest.modelName || latest.responseModel || '';
  const cp = parsed.latestCheckpoint;
  const compactedAfterLatest = Boolean(
    cp && (
      (typeof parsed.latestGenMaxStepIdx === 'number' && parsed.latestGenMaxStepIdx >= 0 && cp.idx > parsed.latestGenMaxStepIdx)
      || ((typeof parsed.latestGenMaxStepIdx !== 'number' || parsed.latestGenMaxStepIdx < 0) && cp.timestampMs > (latest.timestampMs || 0))
    )
  );

  let context;
  if (compactedAfterLatest) {
    const maxTokens = latestWithContext?.context?.maxTokens || getModelContextLimit(modelName);
    let latestCategories = null;
    for (let i = gens.length - 1; i >= 0; i--) {
      if (gens[i].context?.categories?.length) {
        latestCategories = gens[i].context.categories;
        break;
      }
    }
    const nonChatCategories = (latestCategories || []).filter(cat => !/chat\s*messages/i.test(cat.label || ''));
    const baseOverheadTokens = nonChatCategories.length
      ? nonChatCategories.reduce((sum, cat) => sum + (Number(cat.tokens) || 0), 0)
      : 24_000;
    const summaryTokens = cp.summaryTokens > 0 ? cp.summaryTokens : Math.round((cp.payloadBytes || 0) / 4);
    const usedTokens = Math.min(maxTokens, baseOverheadTokens + summaryTokens);
    const percent = Math.min(100, Number(((usedTokens / maxTokens) * 100).toFixed(1)));
    context = {
      usedTokens,
      maxTokens,
      percent,
      categories: [
        ...nonChatCategories,
        { key: 'compact-checkpoint', label: 'Compact 压缩摘要 (估算)', tokens: summaryTokens, children: [] }
      ].filter(c => c.tokens > 0),
      estimated: true,
      compacted: true
    };
  } else if (latestWithContext) {
    const c = latestWithContext.context;
    const percent = Math.min(100, Number(((c.usedTokens / c.maxTokens) * 100).toFixed(1)));
    context = {
      usedTokens: c.usedTokens,
      maxTokens: c.maxTokens,
      percent,
      categories: c.categories || [],
      estimated: false
    };
  } else {
    const maxTokens = getModelContextLimit(modelName);
    const usedTokens = latest.inputTokens + latest.cacheReadTokens + latest.outputTokens;
    const percent = Math.min(100, Number(((usedTokens / maxTokens) * 100).toFixed(1)));
    context = {
      usedTokens,
      maxTokens,
      percent,
      categories: [
        { key: 'input', label: '新输入上下文', tokens: latest.inputTokens, children: [] },
        { key: 'cached', label: '缓存命中上下文', tokens: latest.cacheReadTokens, children: [] },
        { key: 'output', label: '最新输出', tokens: latest.outputTokens, children: [] }
      ].filter(c => c.tokens > 0),
      estimated: true
    };
  }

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

  return {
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
}

export function getDashboardTelemetry(appDataDir = getAppDataDir(), { range = 'weeklyQuota', settings = {} } = {}) {
  const nowMs = Date.now();
  const rangeStartMs = getRangeStartMs(range, nowMs, settings);
  const weeklyStartMs = getLatestWeeklyResetAnchor(nowMs, settings.weeklyResetDay, settings.weeklyResetHour);
  const weeklyEndMs = weeklyStartMs + SEVEN_DAYS_MS;
  const fiveHourStartMs = nowMs - FIVE_HOURS_MS;

  const summaries = readConversationSummaries(appDataDir);
  const convFiles = listConversationIds(appDataDir);

  const allEvents = [];
  for (const file of convFiles) {
    // If filtering by a recent window, skip files clearly untouched since before rangeStartMs
    if (rangeStartMs > 0 && file.mtimeMs < Math.min(rangeStartMs, weeklyStartMs, fiveHourStartMs) - 60_000) {
      continue;
    }
    const parsed = readConversationDatabase(appDataDir, file.id);
    if (!parsed) continue;
    const summary = summaries.get(file.id);
    const title = summary?.title || `会话 ${file.id.slice(0, 8)}`;

    for (const g of parsed.generations) {
      const cost = estimateCost(g, settings.customPricing);
      const speed = calcSpeed(g);
      allEvents.push({
        id: `${file.id}:${g.index}`,
        conversationId: file.id,
        title,
        index: g.index,
        timestampMs: g.timestampMs || parsed.mtimeMs,
        modelName: g.modelName || g.responseModel || '未知模型',
        modelKey: cost.pricing.modelKey,
        role: g.role,
        inputTokens: g.inputTokens,
        cacheReadTokens: g.cacheReadTokens,
        outputTokens: g.outputTokens,
        thinkingTokens: g.thinkingTokens,
        ttftMs: typeof g.ttftMs === 'number' ? Math.round(g.ttftMs) : null,
        streamingMs: typeof g.streamingMs === 'number' ? Math.round(g.streamingMs) : null,
        speed,
        retries: g.retries || 0,
        retryErrors: g.retryErrors || [],
        error: g.error || '',
        totalUsd: cost.totalUsd,
        cacheSavedUsd: cost.cacheSavedUsd,
        contextPercent: g.context?.maxTokens > 0
          ? Number(((g.context.usedTokens / g.context.maxTokens) * 100).toFixed(1))
          : null
      });
    }
  }

  allEvents.sort((a, b) => b.timestampMs - a.timestampMs || b.index - a.index);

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
  let errorCount = 0;
  let retryCount = 0;

  const modelMap = new Map();
  const dailyMap = new Map();
  const errorEvents = [];
  const errorSummaryMap = new Map();

  for (const ev of inRange) {
    totalInputTokens += ev.inputTokens;
    totalCacheReadTokens += ev.cacheReadTokens;
    totalOutputTokens += ev.outputTokens;
    totalThinkingTokens += ev.thinkingTokens;
    totalUsd += ev.totalUsd;
    totalSavedUsd += ev.cacheSavedUsd;

    if (ev.speed !== null) {
      speedSum += ev.speed;
      speedCount++;
    }
    if (ev.ttftMs !== null && ev.ttftMs > 0) {
      ttftSum += ev.ttftMs;
      ttftCount++;
    }
    const hasError = Boolean(ev.error) || ev.retryErrors.length > 0;
    if (ev.error) errorCount++;
    if (ev.retries > 0) retryCount += ev.retries;
    if (hasError) {
      errorEvents.push(ev);
      const errMsg = (ev.error || ev.retryErrors[0] || '未知错误').slice(0, 140);
      errorSummaryMap.set(errMsg, (errorSummaryMap.get(errMsg) || 0) + 1);
    }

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
    if (ev.speed !== null) {
      m.speedSum += ev.speed;
      m.speedCount++;
    }
    if (ev.ttftMs !== null && ev.ttftMs > 0) {
      m.ttftSum += ev.ttftMs;
      m.ttftCount++;
    }
    if (hasError) m.errors++;

    const dayKey = new Date(ev.timestampMs).toISOString().slice(0, 10);
    if (!dailyMap.has(dayKey)) {
      dailyMap.set(dayKey, { day: dayKey, requests: 0, tokens: 0, usd: 0 });
    }
    const d = dailyMap.get(dayKey);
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

  // Read-only local Quota estimator (weekly cycle & 5h rolling window)
  const weeklyEvents = allEvents.filter(e => e.timestampMs >= weeklyStartMs && e.timestampMs <= weeklyEndMs);
  const fiveHourEvents = allEvents.filter(e => e.timestampMs >= fiveHourStartMs);

  const weeklyUsd = weeklyEvents.reduce((s, e) => s + e.totalUsd, 0);
  const fiveHourUsd = fiveHourEvents.reduce((s, e) => s + e.totalUsd, 0);
  const weeklyBudgetUsd = Math.max(1, Number(settings.weeklyBudgetUsd) || 50);
  const fiveHourBudgetUsd = Math.max(0.5, Number(settings.fiveHourBudgetUsd) || 8);

  const weeklyElapsedRatio = Math.min(1, Math.max(0, (nowMs - weeklyStartMs) / SEVEN_DAYS_MS));
  const weeklyUsedRatio = Math.min(1, weeklyUsd / weeklyBudgetUsd);
  const fiveHourUsedRatio = Math.min(1, fiveHourUsd / fiveHourBudgetUsd);

  const weeklyModels = new Map();
  for (const e of weeklyEvents) {
    const key = normalizeModelKey(e.modelName);
    if (!weeklyModels.has(key)) weeklyModels.set(key, { name: key, requests: 0, usd: 0, tokens: 0 });
    const entry = weeklyModels.get(key);
    entry.requests++;
    entry.usd += e.totalUsd;
    entry.tokens += e.inputTokens + e.cacheReadTokens + e.outputTokens;
  }

  // Pricing table combining built-in models + any seen in local DBs + custom overrides
  const pricingSeenKeys = new Set();
  const pricingRows = [];
  for (const preset of DEFAULT_MODEL_PRICING) {
    const resolved = resolveModelPricing(preset.label, settings.customPricing);
    pricingSeenKeys.add(resolved.modelKey);
    pricingRows.push({
      modelKey: resolved.modelKey,
      displayName: preset.label,
      defaultInputPerM: preset.inputPerM,
      defaultOutputPerM: preset.outputPerM,
      defaultCacheReadPerM: preset.cacheReadPerM,
      inputPerM: resolved.inputPerM,
      outputPerM: resolved.outputPerM,
      cacheReadPerM: resolved.cacheReadPerM,
      isCustom: resolved.isCustom
    });
  }
  for (const m of models) {
    const resolved = resolveModelPricing(m.modelName, settings.customPricing);
    if (pricingSeenKeys.has(resolved.modelKey)) continue;
    pricingSeenKeys.add(resolved.modelKey);
    pricingRows.push({
      modelKey: resolved.modelKey,
      displayName: m.modelName,
      defaultInputPerM: resolved.inputPerM,
      defaultOutputPerM: resolved.outputPerM,
      defaultCacheReadPerM: resolved.cacheReadPerM,
      inputPerM: resolved.inputPerM,
      outputPerM: resolved.outputPerM,
      cacheReadPerM: resolved.cacheReadPerM,
      isCustom: resolved.isCustom
    });
  }

  return {
    generatedAt: nowMs,
    range,
    rangeStartMs,
    weeklyWindow: {
      startMs: weeklyStartMs,
      resetMs: weeklyEndMs,
      usedUsd: weeklyUsd,
      budgetUsd: weeklyBudgetUsd,
      usedPct: Number((weeklyUsedRatio * 100).toFixed(1)),
      paceReferencePct: Number((weeklyElapsedRatio * 100).toFixed(1)),
      requests: weeklyEvents.length,
      models: [...weeklyModels.values()].sort((a, b) => b.usd - a.usd)
    },
    fiveHourWindow: {
      startMs: fiveHourStartMs,
      usedUsd: fiveHourUsd,
      budgetUsd: fiveHourBudgetUsd,
      usedPct: Number((fiveHourUsedRatio * 100).toFixed(1)),
      requests: fiveHourEvents.length
    },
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
      errorCount,
      retryCount,
      conversationCount: new Set(inRange.map(e => e.conversationId)).size
    },
    dailyActivity,
    models,
    requests: inRange.slice(0, 200),
    errors: {
      total: errorEvents.length,
      summary: [...errorSummaryMap.entries()]
        .map(([message, count]) => ({ message, count }))
        .sort((a, b) => b.count - a.count),
      events: errorEvents.slice(0, 150)
    },
    pricing: pricingRows
  };
}
