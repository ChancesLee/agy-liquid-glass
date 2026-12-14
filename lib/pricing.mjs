export const USD_TO_CNY = 7.25;

// Default pricing (USD per 1M tokens) for local read-only cost estimation.
// Users can customize or override any model's rates in the Pricing tab.
export const DEFAULT_MODEL_PRICING = Object.freeze([
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', match: /gemini[- ]?4.*neon/i, inputPerM: 2.0, outputPerM: 12.0, cacheReadPerM: 0.2, contextLimit: 1_000_000 },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', match: /gemini[- ]?4.*hydrogen/i, inputPerM: 1.5, outputPerM: 9.0, cacheReadPerM: 0.15, contextLimit: 1_000_000 },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon', match: /gemini[- ]?4.*argon/i, inputPerM: 0.6, outputPerM: 3.6, cacheReadPerM: 0.06, contextLimit: 1_000_000 },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', match: /gemini[- ]?4.*carbon/i, inputPerM: 0.35, outputPerM: 2.0, cacheReadPerM: 0.035, contextLimit: 1_000_000 },
  { id: 'orchestrator', label: 'Orchestrator', match: /orchestrator/i, inputPerM: 2.0, outputPerM: 12.0, cacheReadPerM: 0.2, contextLimit: 1_000_000 },
  { id: 'gemini-3-pro', label: 'Gemini 3.x Pro', match: /gemini[- ]?3.*pro/i, inputPerM: 1.25, outputPerM: 10.0, cacheReadPerM: 0.125, contextLimit: 1_000_000 },
  { id: 'gemini-3-flash', label: 'Gemini 3.x Flash', match: /gemini[- ]?3.*flash/i, inputPerM: 0.3, outputPerM: 2.5, cacheReadPerM: 0.03, contextLimit: 1_000_000 },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', match: /gemini[- ]?2\.5.*pro/i, inputPerM: 1.25, outputPerM: 10.0, cacheReadPerM: 0.125, contextLimit: 1_000_000 },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', match: /gemini[- ]?2\.5.*flash/i, inputPerM: 0.3, outputPerM: 2.5, cacheReadPerM: 0.03, contextLimit: 1_000_000 },
  { id: 'claude-opus', label: 'Claude Opus', match: /claude.*opus/i, inputPerM: 15.0, outputPerM: 75.0, cacheReadPerM: 1.5, contextLimit: 200_000 },
  { id: 'claude-sonnet', label: 'Claude Sonnet', match: /claude.*sonnet/i, inputPerM: 3.0, outputPerM: 15.0, cacheReadPerM: 0.3, contextLimit: 200_000 },
  { id: 'gpt-oss', label: 'GPT-OSS', match: /gpt[- ]?oss/i, inputPerM: 0.5, outputPerM: 2.0, cacheReadPerM: 0.05, contextLimit: 128_000 }
]);

const FALLBACK_RATE = Object.freeze({
  id: 'default',
  label: '通用模型估算',
  inputPerM: 1.25,
  outputPerM: 8.0,
  cacheReadPerM: 0.125,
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

export function getModelContextLimit(modelName = '') {
  const matched = DEFAULT_MODEL_PRICING.find(entry => entry.match.test(modelName));
  return matched ? matched.contextLimit : FALLBACK_RATE.contextLimit;
}

export function resolveModelPricing(modelName = '', customPricing = {}) {
  const cleanName = String(modelName || '').trim();
  const baseKey = normalizeModelKey(cleanName);
  const defaultEntry = DEFAULT_MODEL_PRICING.find(entry => entry.match.test(cleanName)) || FALLBACK_RATE;

  const override = (cleanName && customPricing?.[cleanName])
    || (baseKey && customPricing?.[baseKey])
    || (defaultEntry.id && customPricing?.[defaultEntry.id])
    || null;

  return {
    modelKey: baseKey || defaultEntry.id,
    displayName: cleanName || defaultEntry.label,
    inputPerM: typeof override?.inputPerM === 'number' ? override.inputPerM : defaultEntry.inputPerM,
    outputPerM: typeof override?.outputPerM === 'number' ? override.outputPerM : defaultEntry.outputPerM,
    cacheReadPerM: typeof override?.cacheReadPerM === 'number' ? override.cacheReadPerM : defaultEntry.cacheReadPerM,
    isCustom: Boolean(override)
  };
}

export function estimateCost(event, customPricing = {}) {
  const pricing = resolveModelPricing(event.modelName || event.responseModel, customPricing);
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
