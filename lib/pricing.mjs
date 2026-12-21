import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson, defaultDataDir } from './settings.mjs';

export const USD_TO_CNY = 7.25;
const OFFICIAL_PRICING_SOURCE = 'https://aistudio.google.com/docs/pricing';
const PARTNER_PRICING_SOURCE = 'https://cloud.google.com/model-garden/partner-models/pricing';

// Default standard API pricing (USD per 1M tokens) aligned with official reference baselines.
// Context limits match Antigravity host runtime allocations; users can override rates in the Pricing tab.
export const DEFAULT_MODEL_PRICING = Object.freeze([
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', core: true, match: /gemini[- ]?(?:4[- ]?)?neon/i, inputPerM: 3.0, outputPerM: 15.0, cacheReadPerM: 0.15, contextLimit: 512_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', core: true, match: /gemini[- ]?(?:4[- ]?)?hydrogen/i, inputPerM: 1.5, outputPerM: 7.5, cacheReadPerM: 0.075, contextLimit: 512_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', core: true, match: /gemini[- ]?(?:4[- ]?)?carbon/i, inputPerM: 4.0, outputPerM: 20.0, cacheReadPerM: 0.2, contextLimit: 512_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon', core: true, match: /gemini[- ]?(?:4[- ]?)?argon/i, inputPerM: 4.0, outputPerM: 20.0, cacheReadPerM: 0.2, contextLimit: 512_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'gemini-helium', label: 'Gemini Helium', core: true, match: /gemini[- ]?(?:4[- ]?)?helium/i, inputPerM: 1.5, outputPerM: 7.5, cacheReadPerM: 0.075, contextLimit: 512_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', core: true, match: /claude.*opus.*5[.-]5/i, inputPerM: 4.0, outputPerM: 20.0, cacheReadPerM: 0.2, contextLimit: 840_000, source: PARTNER_PRICING_SOURCE },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', core: true, match: /claude.*sonnet.*5[.-]5/i, inputPerM: 2.0, outputPerM: 10.0, cacheReadPerM: 0.1, contextLimit: 840_000, source: PARTNER_PRICING_SOURCE },
  { id: 'gemini-3-pro', label: 'Gemini 3.x Pro', core: false, match: /gemini[- ]?3.*pro/i, inputPerM: 2.0, outputPerM: 12.0, cacheReadPerM: 0.2, above200k: Object.freeze({ inputPerM: 4.0, outputPerM: 18.0, cacheReadPerM: 0.4 }), contextLimit: 512_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'gemini-3-flash', label: 'Gemini 3.x Flash', core: false, match: /gemini[- ]?3.*flash/i, inputPerM: 0.5, outputPerM: 3.0, cacheReadPerM: 0.05, contextLimit: 512_000, source: OFFICIAL_PRICING_SOURCE },
  { id: 'claude-opus', label: 'Claude Opus', core: false, match: /claude.*opus/i, inputPerM: 15.0, outputPerM: 75.0, cacheReadPerM: 1.5, contextLimit: 200_000, source: PARTNER_PRICING_SOURCE },
  { id: 'claude-sonnet', label: 'Claude Sonnet', core: false, match: /claude.*sonnet/i, inputPerM: 3.0, outputPerM: 15.0, cacheReadPerM: 0.3, contextLimit: 200_000, source: PARTNER_PRICING_SOURCE }
]);

const FALLBACK_RATE = Object.freeze({
  id: 'default',
  label: '通用模型估算',
  inputPerM: 1.5,
  outputPerM: 7.5,
  cacheReadPerM: 0.075,
  contextLimit: 512_000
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
    if (/helium/i.test(raw)) return 'gemini-helium';
    if (/neon/i.test(raw)) return 'gemini-4-neon';
    if (/argon/i.test(raw)) return 'gemini-4-argon';
    if (/carbon/i.test(raw)) return 'gemini-4-carbon';
    if (role === 'execution') return 'gemini-4-hydrogen';
    return 'gemini-4-carbon';
  }
  const gem4 = raw.match(/\bgemini[- ]+(?:4[- ]+)?(neon|hydrogen|carbon|argon)\b/i);
  if (gem4) return `gemini-4-${gem4[1].toLowerCase()}`;
  if (/\bgemini[- ]+(?:4[- ]+)?helium\b/i.test(raw)) return 'gemini-helium';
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
  let rate = liveRates.find(item => item?.model === id || item?.model === `${id}-preview`);
  if (!rate) {
    for (const candidate of liveRates) {
      const cm = candidate?.model;
      if (!cm) continue;
      const baseCm = cm.replace(/-preview$/, '');
      if ((id === baseCm || id.startsWith(`${cm}-`) || id.startsWith(`${baseCm}-`)) && (!rate || cm.length > rate.model.length)) {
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
    || (defaultEntry.label && customPricing?.[defaultEntry.label])
    || (defaultEntry.id && customPricing?.[defaultEntry.id])
    || null;

  const live = matchLiveRate(target, liveRates) || matchLiveRate(cleanName, liveRates);
  const tierSource = !override ? (live ? live.above200k : defaultEntry.above200k) : null;
  const above200k = tierSource && typeof tierSource === 'object'
    && typeof tierSource.inputPerM === 'number'
    && typeof tierSource.outputPerM === 'number'
    && typeof tierSource.cacheReadPerM === 'number'
    ? tierSource
    : null;

  return {
    pricingId: defaultEntry.id !== 'default' ? defaultEntry.id : normalizePricingId(targetKey || baseKey),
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
    above200k,
    source: live?.source || defaultEntry.source || '',
    isCustom: Boolean(override)
  };
}

export function computeCostFromPricing(event, pricing) {
  const inputTokens = Math.max(0, Number(event.inputTokens) || 0);
  const cacheReadTokens = Math.max(0, Number(event.cacheReadTokens) || 0);
  const outputTokens = Math.max(0, Number(event.outputTokens) || 0);
  const promptTokens = inputTokens + cacheReadTokens;
  const activeRates = (!pricing.isCustom && pricing.above200k && promptTokens > 200_000)
    ? pricing.above200k
    : pricing;

  const inputUsd = (inputTokens / 1e6) * activeRates.inputPerM;
  const cacheReadUsd = (cacheReadTokens / 1e6) * activeRates.cacheReadPerM;
  const outputUsd = (outputTokens / 1e6) * activeRates.outputPerM;
  const totalUsd = inputUsd + cacheReadUsd + outputUsd;
  const cacheSavedUsd = Math.max(0, (cacheReadTokens / 1e6) * (activeRates.inputPerM - activeRates.cacheReadPerM));

  return {
    pricing,
    inputUsd,
    cacheReadUsd,
    outputUsd,
    totalUsd,
    cacheSavedUsd
  };
}

export function estimateCost(event, customPricing = {}, liveRates = null) {
  const pricing = resolveModelPricing(event.modelName || event.responseModel, customPricing, liveRates, event.role || '');
  return computeCostFromPricing(event, pricing);
}

export function formatCost(usd = 0, currency = 'USD') {
  const val = Number(usd) || 0;
  const converted = currency === 'CNY' ? val * USD_TO_CNY : val;
  const symbol = currency === 'CNY' ? '¥' : '$';
  if (converted > 0 && converted < 0.01) return `${symbol}${converted.toFixed(4)}`;
  return `${symbol}${converted.toFixed(2)}`;
}

function parsePriceCellValue(rawCell = '', nowMs = Date.now()) {
  const cleaned = String(rawCell || '')
    .replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?>/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/≤/g, '<=')
    .replace(/\$[\d.]+\s*\/\s*[\d,]+\s*tokens\s*per\s*hour[^$.\n]*\.?/gi, ' ')
    .replace(/\$[\d.]+[^$\n]*?\b(?:storage\s+price|per\s+hour)\b[^$\n]*/gi, ' ')
    .replace(/\$[\d.]+\s*\(\s*(?:audio|video|images?)\s*\)\*?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || /\bnot\s+(?:available|applicable)\b/i.test(cleaned)) return null;
  if (/\/min\b/i.test(cleaned)) return null;

  if (/200k/i.test(cleaned)) {
    const under = Number(cleaned.match(/\$([\d.]+)[^$]*?(?:<=|up\s+to)\s*200k/i)?.[1]);
    const over = Number(cleaned.match(/\$([\d.]+)[^$]*?(?:>|above|over)\s*200k/i)?.[1]);
    if (Number.isFinite(under)) {
      return { base: under, above200k: Number.isFinite(over) ? over : null };
    }
  }

  const futureMatch = cleaned.match(/starting\s+([A-Z][a-z]+\s+\d{1,2},\s+\d{4})/i);
  const amounts = (cleaned.match(/\$([\d.]+)/g) || []).map(s => Number(s.slice(1))).filter(Number.isFinite);
  if (!amounts.length) return null;

  if (futureMatch && amounts.length >= 2) {
    const switchMs = Date.parse(`${futureMatch[1]} UTC`);
    const chosen = Number.isFinite(switchMs) && nowMs >= switchMs ? amounts[1] : amounts[0];
    return { base: chosen, above200k: null };
  }

  return { base: amounts[0], above200k: null };
}

function extractStandardPriceCells(section = '') {
  // Format 1: Modern Google AI Studio Markdown with HTML <table> under "Standard"
  const stdHtml = section.split(/(?:^|\n)\s*Standard\s*(?:\n|$)/)[1]?.split(/<\/table>/i)[0];
  if (stdHtml && /<tr[\s>]/i.test(stdHtml)) {
    const out = {};
    for (const row of stdHtml.split(/<tr[^>]*>/i).slice(1)) {
      const cells = [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)]
        .map(m => m[1].replace(/\s+/g, ' ').trim());
      if (cells.length < 3) continue;
      const feat = cells[0];
      const paid = cells[2];
      if (/^Input price\b/i.test(feat)) out.input = paid;
      else if (/^Output price\b/i.test(feat)) out.output = paid;
      else if (/^Context caching price\b/i.test(feat)) out.cache = paid;
    }
    if (out.input || out.output || out.cache) return out;
  }

  // Format 2: Legacy Markdoc {% tab title="Standard" %} list table
  const stdTab = section.split(/tab title="Standard"/)[1]?.split(/\{% \/tab %\}/)[0];
  if (stdTab) {
    const pick = label => stdTab.split(new RegExp(`\\* ${label}[^\\n]*\\n`, 'i'))[1]?.split(/\n\s*---/)[0] || '';
    return {
      input: pick('Input price'),
      output: pick('Output price'),
      cache: pick('Context caching price')
    };
  }
  return null;
}

export function parseOfficialPricing(markdown = '', nowMs = Date.now()) {
  if (typeof markdown !== 'string' || !markdown) return [];
  const rates = [];
  const seen = new Set();
  for (const section of markdown.split(/^## /m).slice(1)) {
    const headLine = section.split('\n')[0] || '';
    const id = (headLine.match(/\{#(gemini-[^}\s]+)\}/i)?.[1] || section.match(/id="(gemini-[^"]+)"/i)?.[1] || '').toLowerCase();
    if (!id || seen.has(id)) continue;
    if (/image|live|tts|embedding|robotics|transcribe|omni|nano-banana|decision|native-audio/i.test(id)) continue;

    const cells = extractStandardPriceCells(section);
    if (!cells) continue;

    const input = parsePriceCellValue(cells.input, nowMs);
    const output = parsePriceCellValue(cells.output, nowMs);
    const cache = parsePriceCellValue(cells.cache, nowMs);
    if (!input || !output || !cache) continue;

    const hasTier = [input.above200k, output.above200k, cache.above200k].some(v => typeof v === 'number' && Number.isFinite(v));
    const entry = {
      model: id,
      inputPerM: input.base,
      outputPerM: output.base,
      cacheReadPerM: cache.base,
      ...(hasTier
        ? {
            above200k: {
              inputPerM: input.above200k ?? input.base,
              outputPerM: output.above200k ?? output.base,
              cacheReadPerM: cache.above200k ?? cache.base
            }
          }
        : {}),
      source: OFFICIAL_PRICING_SOURCE
    };
    seen.add(id);
    rates.push(entry);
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
    ...(p.above200k ? { above200k: p.above200k } : {}),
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
