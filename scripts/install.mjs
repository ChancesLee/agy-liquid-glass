import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDebugPort, resolveDevToolsPortFile } from '../lib/cdp.mjs';
import { atomicWriteJson, migrateLegacyDataDir } from '../lib/settings.mjs';

const PLUGIN_ID = 'vantage';
const SIDECAR_KEY = 'vantage/hub';
const LEGACY_PLUGIN_ID = 'agy-liquid-glass';
const LEGACY_SIDECAR_KEY = 'agy-liquid-glass/glass_hub';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const GEMINI_CONFIG_DIR = join(homedir(), '.gemini', 'config');
const TARGET_PLUGIN_DIR = join(GEMINI_CONFIG_DIR, 'plugins', PLUGIN_ID);
const LEGACY_PLUGIN_DIR = join(GEMINI_CONFIG_DIR, 'plugins', LEGACY_PLUGIN_ID);
const CONFIG_PATH = join(GEMINI_CONFIG_DIR, 'config.json');

const disablePowertools = process.argv.includes('--disable-powertools');

const copyFilter = src => {
  const base = src.split(/[\\/]/).pop() || '';
  return base !== '.DS_Store' && !base.startsWith('._') && base !== '__MACOSX' && base !== '.git';
};

function copyPluginFiles() {
  mkdirSync(dirname(TARGET_PLUGIN_DIR), { recursive: true });
  if (existsSync(TARGET_PLUGIN_DIR)) {
    rmSync(TARGET_PLUGIN_DIR, { recursive: true, force: true });
  }
  mkdirSync(TARGET_PLUGIN_DIR, { recursive: true });

  copyFileSync(join(PROJECT_ROOT, 'plugin.json'), join(TARGET_PLUGIN_DIR, 'plugin.json'));
  for (const dirName of ['lib', 'renderer', 'sidecars']) {
    cpSync(join(PROJECT_ROOT, dirName), join(TARGET_PLUGIN_DIR, dirName), {
      recursive: true,
      filter: copyFilter
    });
  }
  if (existsSync(LEGACY_PLUGIN_DIR)) {
    rmSync(LEGACY_PLUGIN_DIR, { recursive: true, force: true });
  }
}

function updateConfigJson() {
  let config = {};
  if (existsSync(CONFIG_PATH)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    copyFileSync(CONFIG_PATH, `${CONFIG_PATH}.bak.${stamp}`);
    config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  }

  config.plugins = config.plugins && typeof config.plugins === 'object' ? config.plugins : {};
  config.sidecars = config.sidecars && typeof config.sidecars === 'object' ? config.sidecars : {};

  delete config.plugins[LEGACY_PLUGIN_ID];
  delete config.sidecars[LEGACY_SIDECAR_KEY];

  config.plugins[PLUGIN_ID] = {
    ...(config.plugins[PLUGIN_ID] || {}),
    enabled: true
  };

  config.sidecars[SIDECAR_KEY] = {
    ...(config.sidecars[SIDECAR_KEY] || {}),
    enabled: true
  };

  if (disablePowertools) {
    if (config.plugins['agy-powertools']) {
      config.plugins['agy-powertools'] = { ...config.plugins['agy-powertools'], enabled: false };
    }
    if (config.sidecars['agy-powertools/inspector']) {
      config.sidecars['agy-powertools/inspector'] = {
        ...config.sidecars['agy-powertools/inspector'],
        enabled: false
      };
    }
  }

  atomicWriteJson(CONFIG_PATH, config);
}

copyPluginFiles();
const migratedLegacyData = migrateLegacyDataDir();
updateConfigJson();

const portFile = resolveDevToolsPortFile();
const debugPort = readDebugPort();

console.log(`已安装插件到: ${TARGET_PLUGIN_DIR}`);
console.log(`已更新配置: ${CONFIG_PATH}`);
if (migratedLegacyData) {
  console.log('已从旧版插件目录迁移设置到 plugin_data/vantage（原目录保留作备份）。');
}
if (disablePowertools) {
  console.log('已停用 agy-powertools（原有插件文件与历史数据均完整保留）。');
}
if (debugPort) {
  console.log(`检测到 Antigravity 本地调试端口: ${debugPort} (${portFile})`);
} else {
  console.log(`未检测到运行中的调试端口 (${portFile})。`);
  console.log('若重启 Antigravity 后未自动挂载样式，请使用带调试端口的参数启动 Antigravity:');
  if (process.platform === 'darwin') {
    console.log('  open -a Antigravity --args --remote-debugging-port=0');
  } else {
    console.log('  antigravity --remote-debugging-port=0');
  }
}
