import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  glassThemeEnabled: true,
  layoutRefinementEnabled: true,
  smoothStreamingEnabled: true,
  localizeHostUi: true,
  macAutoRelaunch: true,
  themeMode: 'auto',
  backdropIntensity: 100,
  showContextRing: true,
  showSpeedStats: true,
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
const THEME_MODES = new Set(['auto', 'light', 'dark']);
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
    glassThemeEnabled: src.glassThemeEnabled !== false,
    layoutRefinementEnabled: src.layoutRefinementEnabled !== false,
    smoothStreamingEnabled: src.smoothStreamingEnabled !== false,
    localizeHostUi: src.localizeHostUi !== false,
    macAutoRelaunch: src.macAutoRelaunch !== false,
    themeMode: THEME_MODES.has(src.themeMode) ? src.themeMode : DEFAULT_SETTINGS.themeMode,
    backdropIntensity: sanitizeNumber(src.backdropIntensity, DEFAULT_SETTINGS.backdropIntensity, 50, 130, true),
    showContextRing: src.showContextRing !== false,
    showSpeedStats: src.showSpeedStats !== false,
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

function readJsonSafe(filePath) {
  try {
    if (!existsSync(filePath)) return null;
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function createSettingsStore(directory = defaultDataDir()) {
  const filePath = join(directory, 'settings.json');
  const backupPath = `${filePath}.bak`;

  const get = () => {
    const primary = readJsonSafe(filePath);
    if (primary) return normalizeSettings(primary);
    const backup = readJsonSafe(backupPath);
    if (backup) return normalizeSettings(backup);
    return normalizeSettings(DEFAULT_SETTINGS);
  };

  const set = (patch = {}) => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('Invalid settings patch');
    }
    const current = get();
    const merged = normalizeSettings({ ...current, ...patch });
    atomicWriteJson(filePath, merged);
    try {
      copyFileSync(filePath, backupPath);
    } catch {}
    return merged;
  };

  const reset = () => set({ ...DEFAULT_SETTINGS });

  return { filePath, get, set, reset };
}
