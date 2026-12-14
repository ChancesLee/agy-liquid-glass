import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { atomicWriteJson } from '../lib/settings.mjs';

const PLUGIN_ID = 'vantage';
const SIDECAR_KEY = 'vantage/hub';
const LEGACY_PLUGIN_ID = 'agy-liquid-glass';
const LEGACY_SIDECAR_KEY = 'agy-liquid-glass/glass_hub';

const GEMINI_CONFIG_DIR = join(homedir(), '.gemini', 'config');
const TARGET_PLUGIN_DIR = join(GEMINI_CONFIG_DIR, 'plugins', PLUGIN_ID);
const LEGACY_PLUGIN_DIR = join(GEMINI_CONFIG_DIR, 'plugins', LEGACY_PLUGIN_ID);
const CONFIG_PATH = join(GEMINI_CONFIG_DIR, 'config.json');
const restorePowertools = process.argv.includes('--restore-powertools');

if (existsSync(CONFIG_PATH)) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  copyFileSync(CONFIG_PATH, `${CONFIG_PATH}.bak.${stamp}`);
  const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  if (config.plugins && typeof config.plugins === 'object') {
    delete config.plugins[PLUGIN_ID];
    delete config.plugins[LEGACY_PLUGIN_ID];
    if (restorePowertools && config.plugins['agy-powertools']) {
      config.plugins['agy-powertools'].enabled = true;
    }
  }
  if (config.sidecars && typeof config.sidecars === 'object') {
    delete config.sidecars[SIDECAR_KEY];
    delete config.sidecars[LEGACY_SIDECAR_KEY];
    if (restorePowertools && config.sidecars['agy-powertools/inspector']) {
      config.sidecars['agy-powertools/inspector'].enabled = true;
    }
  }
  atomicWriteJson(CONFIG_PATH, config);
}

if (existsSync(TARGET_PLUGIN_DIR)) {
  rmSync(TARGET_PLUGIN_DIR, { recursive: true, force: true });
}
if (existsSync(LEGACY_PLUGIN_DIR)) {
  rmSync(LEGACY_PLUGIN_DIR, { recursive: true, force: true });
}

console.log('已卸载 vantage 并清理配置。');
if (restorePowertools) {
  console.log('已重新启用 agy-powertools。');
}
