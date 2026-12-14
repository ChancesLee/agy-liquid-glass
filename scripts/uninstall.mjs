import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { atomicWriteJson } from '../lib/settings.mjs';

const GEMINI_CONFIG_DIR = join(homedir(), '.gemini', 'config');
const TARGET_PLUGIN_DIR = join(GEMINI_CONFIG_DIR, 'plugins', 'agy-liquid-glass');
const CONFIG_PATH = join(GEMINI_CONFIG_DIR, 'config.json');
const restorePowertools = process.argv.includes('--restore-powertools');

if (existsSync(CONFIG_PATH)) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  copyFileSync(CONFIG_PATH, `${CONFIG_PATH}.bak.${stamp}`);
  const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

  if (config.plugins && typeof config.plugins === 'object') {
    delete config.plugins['agy-liquid-glass'];
    if (restorePowertools && config.plugins['agy-powertools']) {
      config.plugins['agy-powertools'].enabled = true;
    }
  }
  if (config.sidecars && typeof config.sidecars === 'object') {
    delete config.sidecars['agy-liquid-glass/glass_hub'];
    if (restorePowertools && config.sidecars['agy-powertools/inspector']) {
      config.sidecars['agy-powertools/inspector'].enabled = true;
    }
  }
  atomicWriteJson(CONFIG_PATH, config);
}

if (existsSync(TARGET_PLUGIN_DIR)) {
  rmSync(TARGET_PLUGIN_DIR, { recursive: true, force: true });
}

console.log('已卸载 agy-liquid-glass 并清理配置。');
if (restorePowertools) {
  console.log('已重新启用 agy-powertools。');
}
