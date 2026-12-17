import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  glassThemeEnabled: true,
  layoutRefinementEnabled: true,
  smoothStreamingEnabled: true,
  smoothStreamingStyle: 'liquid',
  smoothStreamingSpeed: 0.8,
  smoothStreamingScrollMode: 'off',
  smoothStreamingSkipCodeAnim: true,
  sendBubbleStyle: 'glass',
  convSwitchStyle: 'fade',
  motionFilterRelief: true,
  localizeHostUi: true,
  macAutoRelaunch: true,
  themeMode: 'onyx',
  uiStyle: 'default',
  backdropIntensity: 130,
  glassRefraction: 33,
  glassDispersion: 22,
  glassBlur: 2.5,
  glassSpecular: true,
  showContextRing: true,
  showSpeedStats: true,
  showQuotaPill: true,
  orbsEnabled: true,
  orbsChatEnabled: true,
  orbsSidebarEnabled: true,
  orbsMode: 'auto',
  weeklyResetDay: 1,
  weeklyResetHour: 9,
  weeklyBudgetUsd: 50,
  fiveHourBudgetUsd: 8,
  currency: 'USD',
  customPricing: {},
  accountLabel: ''
});

const CURRENCIES = new Set(['USD', 'CNY']);
const THEME_MODES = new Set(['auto', 'glass', 'light', 'dark', 'onyx']);
const UI_STYLES = new Set(['default', 'flat']);
const STREAM_STYLES = new Set(['editorial', 'curtain', 'liquid', 'fluid']);
const STREAM_SCROLL_MODES = new Set(['snappy', 'silk', 'cinematic', 'off']);
const SEND_BUBBLE_STYLES = new Set(['off', 'editorial', 'spring', 'corner', 'glass', 'diagonal']);
const CONV_SWITCH_STYLES = new Set(['off', 'fade', 'rise', 'slide']);
const ORB_MODES = new Set([
  'auto', 'working', 'searching', 'solving', 'listening', 'connecting',
  'weaving', 'composing', 'breathing', 'shaping',
  'swarming', 'executing', 'awaiting', 'imagining'
]);

export function defaultDataDir(home = homedir()) {
  return join(home, '.gemini', 'antigravity', 'plugin_data', 'vantage');
}

export function legacyDataDir(home = homedir()) {
  return join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-liquid-glass');
}

export function migrateLegacyDataDir(home = homedir()) {
  const legacyDir = legacyDataDir(home);
  const targetDir = defaultDataDir(home);
  if (!existsSync(legacyDir) || existsSync(join(targetDir, 'settings.json'))) {
    return false;
  }
  mkdirSync(targetDir, { recursive: true });
  cpSync(legacyDir, targetDir, { recursive: true, force: false });
  return true;
}

export function atomicWriteJson(filePath, data) {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  renameSync(tmpPath, filePath);
}

function sanitizeNumber(value, fallback, min, max, integer = false) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.min(max, Math.max(min, num));
  return integer ? Math.round(clamped) : Number(clamped.toFixed(4));
}

function sanitizeCustomPricing(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  for (const [modelKey, entry] of Object.entries(raw)) {
    if (typeof modelKey !== 'string' || !modelKey.trim() || modelKey.length > 160) continue;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const inputPerM = sanitizeNumber(entry.inputPerM, null, 0, 10000);
    const outputPerM = sanitizeNumber(entry.outputPerM, null, 0, 10000);
    const cacheReadPerM = sanitizeNumber(entry.cacheReadPerM, null, 0, 10000);
    if (inputPerM === null && outputPerM === null && cacheReadPerM === null) continue;
    clean[modelKey.trim()] = {
      ...(inputPerM !== null ? { inputPerM } : {}),
      ...(outputPerM !== null ? { outputPerM } : {}),
      ...(cacheReadPerM !== null ? { cacheReadPerM } : {})
    };
  }
  return clean;
}

export function normalizeSettings(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    enabled: src.enabled !== false,
    glassThemeEnabled: true,
    layoutRefinementEnabled: src.layoutRefinementEnabled !== false,
    smoothStreamingEnabled: src.smoothStreamingEnabled !== false,
    smoothStreamingStyle: STREAM_STYLES.has(src.smoothStreamingStyle) ? src.smoothStreamingStyle : DEFAULT_SETTINGS.smoothStreamingStyle,
    smoothStreamingSpeed: Math.round(sanitizeNumber(src.smoothStreamingSpeed, DEFAULT_SETTINGS.smoothStreamingSpeed, 0.5, 2) * 10) / 10,
    smoothStreamingScrollMode: STREAM_SCROLL_MODES.has(src.smoothStreamingScrollMode) ? src.smoothStreamingScrollMode : DEFAULT_SETTINGS.smoothStreamingScrollMode,
    smoothStreamingSkipCodeAnim: src.smoothStreamingSkipCodeAnim !== false,
    sendBubbleStyle: SEND_BUBBLE_STYLES.has(src.sendBubbleStyle) ? src.sendBubbleStyle : DEFAULT_SETTINGS.sendBubbleStyle,
    convSwitchStyle: CONV_SWITCH_STYLES.has(src.convSwitchStyle) ? src.convSwitchStyle : DEFAULT_SETTINGS.convSwitchStyle,
    motionFilterRelief: src.motionFilterRelief !== false,
    localizeHostUi: src.localizeHostUi !== false,
    macAutoRelaunch: src.macAutoRelaunch !== false,
    themeMode: src.themeMode === 'white'
      ? 'glass'
      : (THEME_MODES.has(src.themeMode) ? src.themeMode : DEFAULT_SETTINGS.themeMode),
    uiStyle: UI_STYLES.has(src.uiStyle) ? src.uiStyle : DEFAULT_SETTINGS.uiStyle,
    backdropIntensity: sanitizeNumber(src.backdropIntensity, DEFAULT_SETTINGS.backdropIntensity, 50, 130, true),
    glassRefraction: sanitizeNumber(src.glassRefraction, DEFAULT_SETTINGS.glassRefraction, 0, 60, true),
    glassDispersion: sanitizeNumber(src.glassDispersion, DEFAULT_SETTINGS.glassDispersion, 0, 30, true),
    glassBlur: Math.round(sanitizeNumber(src.glassBlur, DEFAULT_SETTINGS.glassBlur, 0, 10) * 2) / 2,
    glassSpecular: src.glassSpecular !== false,
    showContextRing: src.showContextRing !== false,
    showSpeedStats: src.showSpeedStats !== false,
    showQuotaPill: src.showQuotaPill !== false,
    orbsEnabled: src.orbsEnabled !== false,
    orbsChatEnabled: src.orbsChatEnabled !== false,
    orbsSidebarEnabled: src.orbsSidebarEnabled !== false,
    orbsMode: ORB_MODES.has(src.orbsMode) ? src.orbsMode : DEFAULT_SETTINGS.orbsMode,
    weeklyResetDay: sanitizeNumber(src.weeklyResetDay, DEFAULT_SETTINGS.weeklyResetDay, 0, 6, true),
    weeklyResetHour: sanitizeNumber(src.weeklyResetHour, DEFAULT_SETTINGS.weeklyResetHour, 0, 23, true),
    weeklyBudgetUsd: sanitizeNumber(src.weeklyBudgetUsd, DEFAULT_SETTINGS.weeklyBudgetUsd, 1, 10000),
    fiveHourBudgetUsd: sanitizeNumber(src.fiveHourBudgetUsd, DEFAULT_SETTINGS.fiveHourBudgetUsd, 0.5, 5000),
    currency: CURRENCIES.has(src.currency) ? src.currency : DEFAULT_SETTINGS.currency,
    customPricing: sanitizeCustomPricing(src.customPricing),
    accountLabel: typeof src.accountLabel === 'string' ? src.accountLabel.trim().slice(0, 120) : ''
  };
}

export function readJsonSafe(filePath, fallback = null) {
  try {
    if (!existsSync(filePath)) return fallback;
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function fileStamp(filePath) {
  try {
    const st = statSync(filePath);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return '';
  }
}

export function createSettingsStore(directory = defaultDataDir()) {
  const filePath = join(directory, 'settings.json');
  const backupPath = `${filePath}.bak`;
  let cached = { source: '', stamp: '', value: null };

  const get = () => {
    const primaryStamp = fileStamp(filePath);
    if (primaryStamp) {
      if (cached.source === 'primary' && cached.stamp === primaryStamp && cached.value) {
        return cached.value;
      }
      const primary = readJsonSafe(filePath);
      if (primary) {
        const normalized = normalizeSettings(primary);
        cached = { source: 'primary', stamp: primaryStamp, value: normalized };
        return normalized;
      }
    }

    const backupStamp = fileStamp(backupPath);
    if (backupStamp) {
      if (cached.source === 'backup' && cached.stamp === backupStamp && cached.value) {
        return cached.value;
      }
      const backup = readJsonSafe(backupPath);
      if (backup) {
        const normalized = normalizeSettings(backup);
        cached = { source: 'backup', stamp: backupStamp, value: normalized };
        return normalized;
      }
    }

    if (cached.source === 'default' && cached.value) {
      return cached.value;
    }
    const defaults = normalizeSettings(DEFAULT_SETTINGS);
    cached = { source: 'default', stamp: '', value: defaults };
    return defaults;
  };

  const set = (patch = {}) => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('Invalid settings patch');
    }
    const current = get();
    const merged = normalizeSettings({ ...current, ...patch });
    atomicWriteJson(filePath, merged);
    const nextStamp = fileStamp(filePath);
    cached = nextStamp
      ? { source: 'primary', stamp: nextStamp, value: merged }
      : { source: '', stamp: '', value: null };
    try {
      copyFileSync(filePath, backupPath);
    } catch {}
    return merged;
  };

  const reset = () => set({ ...DEFAULT_SETTINGS });

  const ensurePersisted = () => {
    if (existsSync(filePath) || existsSync(backupPath)) return false;
    const defaults = normalizeSettings(DEFAULT_SETTINGS);
    try {
      atomicWriteJson(filePath, defaults);
      try {
        copyFileSync(filePath, backupPath);
      } catch {}
      const nextStamp = fileStamp(filePath);
      cached = nextStamp
        ? { source: 'primary', stamp: nextStamp, value: defaults }
        : { source: 'default', stamp: '', value: defaults };
      return true;
    } catch {
      return false;
    }
  };

  return { filePath, get, set, reset, ensurePersisted };
}
