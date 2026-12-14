import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson, defaultDataDir } from './settings.mjs';

export const USD_TO_CNY = 6.7;
const OFFICIAL_PRICING_SOURCE = 'https://aistudio.google.com/docs/pricing';
const PARTNER_PRICING_SOURCE = 'https://cloud.google.com/model-garden/partner-models/pricing';

// Default standard API pricing (USD per 1M tokens) aligned with official reference baselines.
// Users can override any model's rates in the Pricing tab.
export const DEFAULT_MODEL_PRICING = Object.freeze([
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', core: true, match: /gemini[- ]?4.*neon/i, inputPerM: 3.0, outputPerM: 15.0, cacheReadPerM: 0.15, contextLimit: 1_000_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', core: true, match: /gemini[- ]?4.*hydrogen/i, inputPerM: 1.5, outputPerM: 7.5, cacheReadPerM: 0.075, contextLimit: 1_000_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', core: true, match: /gemini[- ]?4.*carbon/i, inputPerM: 4.0, outputPerM: 20.0, cacheReadPerM: 0.2, contextLimit: 1_000_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon', core: true, match: /gemini[- ]?4.*argon/i, inputPerM: 4.0, outputPerM: 20.0, cacheReadPerM: 0.2, contextLimit: 1_000_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', core: true, match: /claude.*opus.*5[.-]5/i, inputPerM: 4.0, outputPerM: 20.0, cacheReadPerM: 0.2, contextLimit: 200_000, source: PARTNER_PRICING_SOURCE },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', core: true, match: /claude.*sonnet.*5[.-]5/i, inputPerM: 2.0, outputPerM: 10.0, cacheReadPerM: 0.1, contextLimit: 200_000, source: PARTNER_PRICING_SOURCE },
  { id: 'gemini-3-pro', label: 'Gemini 3.x Pro', core: false, match: /gemini[- ]?3.*pro/i, inputPerM: 1.25, outputPerM: 10.0, cacheReadPerM: 0.125, contextLimit: 1_000_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'gemini-3-flash', label: 'Gemini 3.x Flash', core: false, match: /gemini[- ]?3.*flash/i, inputPerM: 0.3, outputPerM: 2.5, cacheReadPerM: 0.03, contextLimit: 1_000_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'claude-opus', label: 'Claude Opus', core: false, match: /claude.*opus/i, inputPerM: 15.0, outputPerM: 75.0, cacheReadPerM: 1.5, contextLimit: 200_000, source: PARTNER_PRICING_SOURCE },
  { id: 'claude-sonnet', label: 'Claude Sonnet', core: false, match: /claude.*sonnet/i, inputPerM: 3.0, outputPerM: 15.0, cacheReadPerM: 0.3, contextLimit: 200_000, source: PARTNER_PRICING_SOURCE }
]);

const FALLBACK_RATE = Object.freeze({
  id: 'default',
  label: '通用模型估算',
  inputPerM: 1.5,
  outputPerM: 7.5,
  cacheReadPerM: 0.075,
  contextLimit: 200_000
});

export function normalizeModelKey(modelName = '') {
  const raw = String(modelName || '').trim();
  if (!raw) return 'unknown';
  return raw
    .replace(/^models\//i, '')
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .trim() || raw;
}

export function normalizePricingId(label = '') {
  return String(label || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/(claude-(?:opus|sonnet|haiku)-\d+)\.(\d+)/, '$1-$2');
}

export function resolvePricingTarget(modelName = '', role = '') {
  const raw = String(modelName || '').trim();
  if (/orchestrator/i.test(raw)) {
    if (role === 'execution' && /^orchestrator\b/i.test(raw)) return 'gemini-4-hydrogen';
    const claude = raw.match(/claude[\s-]*(opus|sonnet|haiku)[\s-]*(\d+)[.-](\d+)/i);
    if (claude) return `claude-${claude[1].toLowerCase()}-${claude[2]}-${claude[3]}`;
    const gFlash = raw.match(/gemini[\s-]*(\d+(?:\.\d+)?)[\s-]*flash/i);
    if (gFlash) return `gemini-${gFlash[1]}-flash`;
    if (/hydrogen/i.test(raw)) return 'gemini-4-hydrogen';
    if (/neon/i.test(raw)) return 'gemini-4-neon';
    if (/argon/i.test(raw)) return 'gemini-4-argon';
    if (/carbon/i.test(raw)) return 'gemini-4-carbon';
    if (role === 'execution') return 'gemini-4-hydrogen';
    return 'gemini-4-carbon';
  }
  return raw;
}

export function getModelContextLimit(modelName = '') {
  const target = resolvePricingTarget(modelName);
  const matched = DEFAULT_MODEL_PRICING.find(entry => entry.match.test(target));
  return matched ? matched.contextLimit : FALLBACK_RATE.contextLimit;
}

function matchLiveRate(targetName, liveRates) {
  if (!Array.isArray(liveRates) || !liveRates.length) return null;
  const id = normalizePricingId(targetName);
  if (!id) return null;
  let rate = liveRates.find(item => item?.model === id);
  if (!rate) {
    for (const candidate of liveRates) {
      if (candidate?.model && id.startsWith(`${candidate.model}-`) && (!rate || candidate.model.length > rate.model.length)) {
        rate = candidate;
      }
    }
  }
  return rate || null;
}

export function resolveModelPricing(modelName = '', customPricing = {}, liveRates = null, role = '') {
  const cleanName = String(modelName || '').trim();
  const baseKey = normalizeModelKey(cleanName);
  const target = resolvePricingTarget(cleanName, role);
  const targetKey = normalizeModelKey(target);
  const defaultEntry = DEFAULT_MODEL_PRICING.find(entry => entry.match.test(target))
    || DEFAULT_MODEL_PRICING.find(entry => entry.match.test(cleanName))
    || FALLBACK_RATE;

  const override = (cleanName && customPricing?.[cleanName])
    || (baseKey && customPricing?.[baseKey])
    || (targetKey && customPricing?.[targetKey])
    || (defaultEntry.id && customPricing?.[defaultEntry.id])
    || null;

  const live = matchLiveRate(target, liveRates) || matchLiveRate(cleanName, liveRates);

  return {
    modelKey: baseKey || defaultEntry.id,
    displayName: cleanName || defaultEntry.label,
    inputPerM: typeof override?.inputPerM === 'number'
      ? override.inputPerM
      : (typeof live?.inputPerM === 'number' ? live.inputPerM : defaultEntry.inputPerM),
    outputPerM: typeof override?.outputPerM === 'number'
      ? override.outputPerM
      : (typeof live?.outputPerM === 'number' ? live.outputPerM : defaultEntry.outputPerM),
    cacheReadPerM: typeof override?.cacheReadPerM === 'number'
      ? override.cacheReadPerM
      : (typeof live?.cacheReadPerM === 'number' ? live.cacheReadPerM : defaultEntry.cacheReadPerM),
    source: live?.source || defaultEntry.source || '',
    isCustom: Boolean(override)
  };
}

export function estimateCost(event, customPricing = {}, liveRates = null) {
  const pricing = resolveModelPricing(event.modelName || event.responseModel, customPricing, liveRates, event.role || '');
  const inputTokens = Math.max(0, Number(event.inputTokens) || 0);
  const cacheReadTokens = Math.max(0, Number(event.cacheReadTokens) || 0);
  const outputTokens = Math.max(0, Number(event.outputTokens) || 0);

  const inputUsd = (inputTokens / 1e6) * pricing.inputPerM;
  const cacheReadUsd = (cacheReadTokens / 1e6) * pricing.cacheReadPerM;
  const outputUsd = (outputTokens / 1e6) * pricing.outputPerM;
  const totalUsd = inputUsd + cacheReadUsd + outputUsd;
  const cacheSavedUsd = Math.max(0, (cacheReadTokens / 1e6) * (pricing.inputPerM - pricing.cacheReadPerM));

  return {
    pricing,
    inputUsd,
    cacheReadUsd,
    outputUsd,
    totalUsd,
    cacheSavedUsd
  };
}

export function formatCost(usd = 0, currency = 'USD') {
  const val = Number(usd) || 0;
  const converted = currency === 'CNY' ? val * USD_TO_CNY : val;
  const symbol = currency === 'CNY' ? '¥' : '$';
  if (converted > 0 && converted < 0.01) return `${symbol}${converted.toFixed(4)}`;
  return `${symbol}${converted.toFixed(2)}`;
}

export function parseOfficialPricing(markdown = '') {
  if (typeof markdown !== 'string' || !markdown) return [];
  const rates = [];
  for (const section of markdown.split(/^## /m).slice(1)) {
    const id = section.match(/id="(gemini-[^"]+)"/i)?.[1];
    if (!id || /image|live|tts|embedding|robotics/.test(id)) continue;
    const standard = section.split(/tab title="Standard"/)[1]?.split(/\{% \/tab %\}/)[0];
    if (!standard) continue;
    const extractPrices = label => {
      const chunk = standard.split(new RegExp(`\\* ${label}[^\\n]*\\n`, 'i'))[1]?.split(/\n\s*---/)[0];
      return chunk?.match(/\$([\d.]+)/g)?.map(s => Number(s.slice(1))) || [];
    };
    const input = extractPrices('Input price');
    const output = extractPrices('Output price');
    const cache = extractPrices('Context caching price');
    if (!input.length || !output.length || !cache.length) continue;
    const future = standard.match(/starting ([A-Z][a-z]+ \d{1,2}, \d{4})/i);
    if (!future && [input, output, cache].some(values => values.length > 1)) continue;
    rates.push({
      model: id.toLowerCase(),
      inputPerM: input[0],
      outputPerM: output[0],
      cacheReadPerM: cache[0],
      source: OFFICIAL_PRICING_SOURCE
    });
  }
  return rates;
}

export function parsePartnerPricing(html = '') {
  if (typeof html !== 'string' || !html) return [];
  const matches = [];
  const re = />\s*(?:Claude\s+)?(Opus|Sonnet|Haiku)\s+(\d+(?:\.\d+)?)\s*</gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    matches.push({ family: m[1].toLowerCase(), version: m[2].replace(/\./g, '-'), index: m.index });
  }
  const seen = new Set();
  const rates = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const id = `claude-${cur.family}-${cur.version}`;
    if (seen.has(id)) continue;
    const end = Math.min(i + 1 < matches.length ? matches[i + 1].index : html.length, cur.index + 6500);
    const text = html.slice(cur.index, end).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const input = Number(text.match(/\bInput\s*\$([\d.]+)/i)?.[1]);
    const output = Number(text.match(/\bOutput\s*\$([\d.]+)/i)?.[1]);
    const cache = Number(text.match(/\bCache\s+(?:Hit|Read)\s*\$([\d.]+)/i)?.[1]);
    if ([input, output, cache].every(Number.isFinite)) {
      seen.add(id);
      rates.push({
        model: id,
        inputPerM: input,
        outputPerM: output,
        cacheReadPerM: cache,
        source: PARTNER_PRICING_SOURCE
      });
    }
  }
  return rates;
}

export function createPricingCache(directory = defaultDataDir()) {
  const filePath = join(directory, 'pricing_cache.json');
  const defaultRates = DEFAULT_MODEL_PRICING.map(p => ({
    model: p.id,
    inputPerM: p.inputPerM,
    outputPerM: p.outputPerM,
    cacheReadPerM: p.cacheReadPerM,
    source: p.source
  }));
  let cached = { stamp: '', value: null };

  const get = () => {
    try {
      if (!existsSync(filePath)) {
        return { rates: defaultRates, checkedAt: '', status: 'snapshot' };
      }
      const st = statSync(filePath);
      const stamp = `${st.mtimeMs}:${st.size}`;
      if (cached.stamp === stamp && cached.value) return cached.value;
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed?.rates)) {
        const merged = [
          ...parsed.rates,
          ...defaultRates.filter(r => !parsed.rates.some(p => p.model === r.model))
        ];
        const value = {
          rates: merged,
          checkedAt: typeof parsed.checkedAt === 'string' ? parsed.checkedAt : '',
          status: parsed.status === 'live' ? 'live' : 'snapshot'
        };
        cached = { stamp, value };
        return value;
      }
    } catch {}
    return { rates: defaultRates, checkedAt: '', status: 'snapshot' };
  };

  const refresh = async () => {
    const [mainRes, partnerRes] = await Promise.allSettled([
      fetch(OFFICIAL_PRICING_SOURCE, {
        headers: { Accept: 'text/markdown' },
        signal: AbortSignal.timeout(10_000)
      }),
      fetch(PARTNER_PRICING_SOURCE, {
        signal: AbortSignal.timeout(8_000)
      })
    ]);

    if (mainRes.status !== 'fulfilled' || !mainRes.value.ok) {
      const reason = mainRes.status === 'fulfilled' ? `HTTP ${mainRes.value.status}` : (mainRes.reason?.message || '网络异常');
      throw new Error(`拉取 Google 官方价格失败（${reason}）`);
    }

    const officialRates = parseOfficialPricing(await mainRes.value.text());
    if (!officialRates.length) {
      throw new Error('Google 官方价格页面格式已变化，暂未解析到标准单价');
    }

    let partnerRates = [];
    if (partnerRes.status === 'fulfilled' && partnerRes.value.ok) {
      try {
        partnerRates = parsePartnerPricing(await partnerRes.value.text());
      } catch {}
    }

    const prevClaude = get().rates.filter(r => r.model.startsWith('claude-'));
    const combined = [
      ...officialRates,
      ...(partnerRates.length ? partnerRates : prevClaude)
    ];
    const rates = [
      ...combined,
      ...defaultRates.filter(r => !combined.some(p => p.model === r.model))
    ];
    const payload = {
      rates,
      checkedAt: new Date().toISOString(),
      status: 'live'
    };
    atomicWriteJson(filePath, payload);
    cached = { stamp: '', value: null };
    return payload;
  };

  return { filePath, get, refresh };
}
