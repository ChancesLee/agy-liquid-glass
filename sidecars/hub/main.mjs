import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CdpClient,
  isAntigravityHubTarget,
  isDebugPortAlive,
  isEmbedIframeTarget,
  isSwarmTarget,
  listCdpTargets,
  readDebugPort
} from '../../lib/cdp.mjs';
import { getAppDataDir, getRunningProjects } from '../../lib/database.mjs';
import {
  configureLaunchers,
  isRemoteSshEnvironment,
  maybeAutoRelaunchMac,
  recordDebugPortReady
} from '../../lib/launcher.mjs';
import { createPricingCache } from '../../lib/pricing.mjs';
import { createSettingsStore, defaultDataDir, migrateLegacyDataDir } from '../../lib/settings.mjs';
import { getConversationTelemetry, getDashboardTelemetry } from '../../lib/telemetry.mjs';
import {
  copyLocalFileToClipboard,
  prepareFileDownload,
  previewLocalFile,
  readFileTextForCopy,
  revealLocalFile,
  statLocalFile
} from '../../lib/file-preview.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, '..', '..');
const THEME_CSS_PATH = join(PLUGIN_ROOT, 'renderer', 'theme.css');
const RENDERER_UI_PATH = join(PLUGIN_ROOT, 'renderer', 'ui.js');

migrateLegacyDataDir();
const dataDir = defaultDataDir();
const settingsStore = createSettingsStore(dataDir);
const pricingCache = createPricingCache(dataDir);
const appDataDir = getAppDataDir();
const remoteSsh = isRemoteSshEnvironment();

const hubClients = new Map(); // targetId -> { client, scriptId }
const swarmClients = new Map(); // targetId -> { client, scriptId }
const embedClients = new Map(); // targetId -> { client, scriptId }

let cachedThemeCss = '';
let cachedThemeMtime = 0;
let cachedUiJs = '';
let cachedUiMtime = 0;
let lastRunningProjectsJson = '';
let polling = false;
let stopping = false;
let everConnectedDebugPort = false;
let missingPortPolls = 0;
let launchersHealed = false;
let coldStartRelaunchScheduled = false;

function readAssetIfUpdated(filePath, prevText, prevMtime) {
  if (!existsSync(filePath)) return { text: '', mtime: 0, changed: prevText !== '' };
  const mtime = statSync(filePath).mtimeMs;
  if (mtime === prevMtime && prevText) return { text: prevText, mtime, changed: false };
  const text = readFileSync(filePath, 'utf8');
  return { text, mtime, changed: true };
}

function getAssets() {
  const cssRes = readAssetIfUpdated(THEME_CSS_PATH, cachedThemeCss, cachedThemeMtime);
  cachedThemeCss = cssRes.text;
  cachedThemeMtime = cssRes.mtime;

  const uiRes = readAssetIfUpdated(RENDERER_UI_PATH, cachedUiJs, cachedUiMtime);
  cachedUiJs = uiRes.text;
  cachedUiMtime = uiRes.mtime;

  return {
    css: cachedThemeCss,
    cssChanged: cssRes.changed,
    ui: cachedUiJs,
    uiChanged: uiRes.changed
  };
}

const WIDGET_SPLIT_MARKER = '/* === AGLG_WIDGETS_START === */';
const I18N_START_MARKER = '/* === AGLG_I18N_START === */';
const I18N_END_MARKER = '/* === AGLG_I18N_END === */';

function sliceI18nModule(uiJs) {
  const src = String(uiJs || '');
  const start = src.indexOf(I18N_START_MARKER);
  const end = src.indexOf(I18N_END_MARKER);
  if (start < 0 || end <= start) return '';
  return src.slice(start, end + I18N_END_MARKER.length);
}

function buildSwarmI18nExpression(uiJs, enabled) {
  const block = sliceI18nModule(uiJs);
  if (!block) return '';
  return `${block}\nglobalThis.__aglgI18n?.setEnabled?.(${JSON.stringify(Boolean(enabled))});`;
}

function buildSwarmCssExpression(css, enabled, intensity) {
  const splitIdx = String(css || '').indexOf(WIDGET_SPLIT_MARKER);
  const hostCss = splitIdx >= 0 ? css.slice(0, splitIdx) : css;
  return `(() => {
    const id = 'agy-liquid-glass-style';
    let s = document.getElementById(id);
    if (!${JSON.stringify(Boolean(enabled))}) { s?.remove(); return; }
    if (!s) { s = document.createElement('style'); s.id = id; document.head?.append(s); }
    const next = ${JSON.stringify(hostCss)};
    if (s.textContent !== next) s.textContent = next;
    document.documentElement.style.setProperty('--aglg-glass-scale', ${JSON.stringify(String(Math.max(0.5, Math.min(1.3, (Number(intensity) || 100) / 100))))});
  })();`;
}

function buildEmbedGlassExpression(enabled, themeMode, intensity) {
  const scale = String(Math.max(0.5, Math.min(1.3, (Number(intensity) || 100) / 100)));
  const isDark = themeMode === 'dark';
  const css = isDark
    ? `:root {
  --aglg-glass-scale: ${scale};
  --background: transparent !important;
  --content: transparent !important;
  --card: rgb(255 252 245 / 7%) !important;
  --card-foreground: #F4F2ED !important;
  --card-border: rgb(255 252 245 / 16%) !important;
  --border: rgb(255 252 245 / 14%) !important;
  --secondary: rgb(16 15 14 / 36%) !important;
  --secondary-foreground: #F4F2ED !important;
  --muted: rgb(16 15 14 / 28%) !important;
  --muted-foreground: #B6B1A7 !important;
  --foreground: #F4F2ED !important;
  --primary: #F4F2ED !important;
  --primary-foreground: #1C1B19 !important;
}
[class*="bg-[var(--card)]"],
.rounded-xl[class*="border"],
.rounded-2xl[class*="border"] {
  background: linear-gradient(165deg, rgb(255 252 245 / 11%), rgb(255 252 245 / 3%) 48%, transparent 100%), rgb(28 27 25 / 46%) !important;
  backdrop-filter: blur(calc(18px * var(--aglg-glass-scale, 1))) saturate(185%) !important;
  -webkit-backdrop-filter: blur(calc(18px * var(--aglg-glass-scale, 1))) saturate(185%) !important;
  border-color: transparent !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 252 245 / 18%), inset 0 1px 0 rgb(255 252 245 / 26%), 0 8px 24px rgb(0 0 0 / 28%) !important;
}
[class*="bg-[var(--secondary)]"] {
  background: rgb(16 15 14 / 36%) !important;
  border-color: transparent !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 252 245 / 14%), inset 0 1px 2px rgb(0 0 0 / 22%) !important;
}
[class*="bg-[var(--secondary)]"] button[class*="bg-[var(--card)]"] {
  background: rgb(255 252 245 / 16%) !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 252 245 / 22%), 0 1px 4px rgb(0 0 0 / 24%) !important;
}
@media (prefers-reduced-transparency: reduce) {
  [class*="bg-[var(--card)]"], .rounded-xl[class*="border"], .rounded-2xl[class*="border"], [class*="bg-[var(--secondary)]"] {
    background: #242321 !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    border: 1px solid #595550 !important;
    box-shadow: none !important;
  }
}`
    : `:root {
  --aglg-glass-scale: ${scale};
  --background: transparent !important;
  --content: transparent !important;
  --card: rgb(255 255 255 / 11%) !important;
  --card-foreground: #FCFBF8 !important;
  --card-border: rgb(255 255 255 / 20%) !important;
  --border: rgb(255 255 255 / 16%) !important;
  --secondary: rgb(28 26 23 / 22%) !important;
  --secondary-foreground: #FCFBF8 !important;
  --muted: rgb(28 26 23 / 18%) !important;
  --muted-foreground: #E1DDD4 !important;
  --foreground: #FCFBF8 !important;
  --primary: #FCFBF8 !important;
  --primary-foreground: #1D1C1A !important;
}
[class*="bg-[var(--card)]"],
.rounded-xl[class*="border"],
.rounded-2xl[class*="border"] {
  background: linear-gradient(165deg, rgb(255 255 255 / 16%), rgb(255 255 255 / 4%) 48%, transparent 100%), rgb(122 118 112 / 26%) !important;
  backdrop-filter: blur(calc(18px * var(--aglg-glass-scale, 1))) saturate(185%) !important;
  -webkit-backdrop-filter: blur(calc(18px * var(--aglg-glass-scale, 1))) saturate(185%) !important;
  border-color: transparent !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 26%), inset 0 1px 0 rgb(255 255 255 / 38%), 0 8px 24px rgb(18 16 14 / 18%) !important;
}
[class*="bg-[var(--secondary)]"] {
  background: rgb(28 26 23 / 22%) !important;
  border-color: transparent !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 18%), inset 0 1px 2px rgb(18 16 14 / 16%) !important;
}
[class*="bg-[var(--secondary)]"] button[class*="bg-[var(--card)]"] {
  background: rgb(255 255 255 / 22%) !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 30%), 0 1px 4px rgb(18 16 14 / 18%) !important;
}
@media (prefers-reduced-transparency: reduce) {
  [class*="bg-[var(--card)]"], .rounded-xl[class*="border"], .rounded-2xl[class*="border"], [class*="bg-[var(--secondary)]"] {
    background: #656360 !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    border: 1px solid #DBD7CE !important;
    box-shadow: none !important;
  }
}`;

  return `(() => {
    const id = 'aglg-embed-glass-style';
    const html = document.documentElement;
    if (!${JSON.stringify(Boolean(enabled))}) {
      document.getElementById(id)?.remove();
      if (html.dataset.aglgOrigClass !== undefined) {
        html.className = html.dataset.aglgOrigClass;
        delete html.dataset.aglgOrigClass;
        window.dispatchEvent(new Event('themechange'));
      }
      return;
    }
    if (html.dataset.aglgOrigClass === undefined) {
      html.dataset.aglgOrigClass = html.className;
    }
    if (html.classList.contains('light')) {
      html.classList.remove('light');
      html.classList.add('dark');
    } else if (!html.classList.contains('dark')) {
      html.classList.add('dark');
    }
    let s = document.getElementById(id);
    if (!s) {
      s = document.createElement('style');
      s.id = id;
      (document.head || html).append(s);
    }
    const next = ${JSON.stringify(css)};
    if (s.textContent !== next) s.textContent = next;
    window.dispatchEvent(new Event('themechange'));
  })();`;
}

async function handleRpcMethod(method, params = {}) {
  const currentSettings = settingsStore.get();

  if (method === 'telemetry.conversation') {
    return getConversationTelemetry(appDataDir, params.conversationId || '', currentSettings);
  }
  if (method === 'telemetry.runningProjects') {
    return getRunningProjects(appDataDir);
  }
  if (method === 'telemetry.dashboard') {
    return getDashboardTelemetry(appDataDir, {
      range: params.range || 'weeklyQuota',
      settings: currentSettings,
      weeklyStartMs: params.weeklyStartMs ?? null,
      weeklyPoolStarts: params.weeklyPoolStarts ?? null,
      livePricing: pricingCache.get()
    });
  }
  if (method === 'settings.get') {
    return currentSettings;
  }
  if (method === 'settings.set') {
    const next = settingsStore.set(params);
    void broadcastSettingsAndCss(next);
    return next;
  }
  if (method === 'pricing.set') {
    const modelKey = String(params.modelKey || '').trim();
    if (!modelKey) throw new Error('Missing modelKey');
    const customPricing = { ...(currentSettings.customPricing || {}) };
    customPricing[modelKey] = {
      inputPerM: Number(params.inputPerM) || 0,
      cacheReadPerM: Number(params.cacheReadPerM) || 0,
      outputPerM: Number(params.outputPerM) || 0
    };
    return settingsStore.set({ customPricing });
  }
  if (method === 'pricing.reset') {
    return settingsStore.set({ customPricing: {} });
  }
  if (method === 'pricing.refresh') {
    return pricingCache.refresh();
  }
  if (method === 'file.stat') {
    return statLocalFile(params.uri);
  }
  if (method === 'file.preview') {
    return previewLocalFile(params.uri);
  }
  if (method === 'file.readText') {
    return readFileTextForCopy(params.uri);
  }
  if (method === 'file.download') {
    return prepareFileDownload(params.uri);
  }
  if (method === 'file.reveal') {
    return revealLocalFile(params.uri);
  }
  if (method === 'file.copy') {
    return copyLocalFileToClipboard(params.uri, params.mode || 'file');
  }
  throw new Error(`Unknown RPC method: ${method}`);
}

async function broadcastSettingsAndCss(settingsObj) {
  const { css } = getAssets();
  const applyCssExpr = `globalThis.__aglgApplyCss?.(${JSON.stringify(css)}, ${JSON.stringify(settingsObj.enabled && settingsObj.glassThemeEnabled)}, ${JSON.stringify(settingsObj.backdropIntensity)});`;
  const applySettingsExpr = `globalThis.__aglgApplySettings?.(${JSON.stringify(settingsObj)});`;

  for (const entry of hubClients.values()) {
    void entry.client.send('Runtime.evaluate', { expression: `${applyCssExpr}\n${applySettingsExpr}` }).catch(() => {});
  }
  const swarmCssExpr = buildSwarmCssExpression(css, settingsObj.enabled && settingsObj.glassThemeEnabled, settingsObj.backdropIntensity);
  const swarmI18nExpr = `globalThis.__aglgI18n?.setEnabled?.(${JSON.stringify(Boolean(settingsObj.enabled && settingsObj.localizeHostUi))});`;
  for (const entry of swarmClients.values()) {
    void entry.client.send('Runtime.evaluate', { expression: `${swarmCssExpr}\n${swarmI18nExpr}` }).catch(() => {});
  }
  const embedExpr = buildEmbedGlassExpression(
    settingsObj.enabled && settingsObj.glassThemeEnabled,
    settingsObj.themeMode,
    settingsObj.backdropIntensity
  );
  for (const entry of embedClients.values()) {
    void entry.client.send('Runtime.evaluate', { expression: embedExpr }).catch(() => {});
  }
}

async function broadcastRunningProjects(payload) {
  const expr = `globalThis.__aglgApplyRunningProjects?.(${JSON.stringify(payload)});`;
  for (const entry of hubClients.values()) {
    void entry.client.send('Runtime.evaluate', { expression: expr }).catch(() => {});
  }
}

async function attachHubTarget(target) {
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send('Runtime.enable');
  await client.send('Page.enable');
  await client.send('Runtime.addBinding', { name: '__aglgSend' });

  client.on('Runtime.bindingCalled', async params => {
    if (params.name !== '__aglgSend') return;
    let payload;
    try {
      payload = JSON.parse(params.payload || '{}');
    } catch {
      return;
    }
    const { id, method, params: rpcParams } = payload;
    try {
      const result = await handleRpcMethod(method, rpcParams || {});
      await client.send('Runtime.evaluate', {
        expression: `globalThis.__aglgResolve?.(${JSON.stringify(id)}, ${JSON.stringify(result)}, null);`
      });
    } catch (err) {
      await client.send('Runtime.evaluate', {
        expression: `globalThis.__aglgResolve?.(${JSON.stringify(id)}, null, ${JSON.stringify(err?.message || 'Internal error')});`
      }).catch(() => {});
    }
  });

  client.on('close', () => {
    hubClients.delete(target.id);
  });

  const { css, ui } = getAssets();
  const s = settingsStore.get();
  const running = getRunningProjects(appDataDir);
  const initBundle = `${ui}\nglobalThis.__aglgApplyCss?.(${JSON.stringify(css)}, ${JSON.stringify(s.enabled && s.glassThemeEnabled)}, ${JSON.stringify(s.backdropIntensity)});\nglobalThis.__aglgApplySettings?.(${JSON.stringify(s)});\nglobalThis.__aglgApplyRunningProjects?.(${JSON.stringify(running)});`;

  const docRes = await client.send('Page.addScriptToEvaluateOnNewDocument', { source: initBundle }).catch(() => null);
  await client.send('Runtime.evaluate', { expression: initBundle });

  hubClients.set(target.id, { client, scriptId: docRes?.identifier || null });
}

async function attachSwarmTarget(target) {
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send('Runtime.enable');
  await client.send('Page.enable');
  client.on('close', () => {
    swarmClients.delete(target.id);
  });

  const { css, ui } = getAssets();
  const s = settingsStore.get();
  const cssExpr = buildSwarmCssExpression(css, s.enabled && s.glassThemeEnabled, s.backdropIntensity);
  const i18nExpr = buildSwarmI18nExpression(ui, s.enabled && s.localizeHostUi);
  const expr = i18nExpr ? `${cssExpr}\n${i18nExpr}` : cssExpr;
  const docRes = await client.send('Page.addScriptToEvaluateOnNewDocument', { source: expr }).catch(() => null);
  await client.send('Runtime.evaluate', { expression: expr });

  swarmClients.set(target.id, { client, scriptId: docRes?.identifier || null });
}

async function attachEmbedTarget(target) {
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send('Runtime.enable');
  await client.send('Page.enable');
  client.on('close', () => {
    embedClients.delete(target.id);
  });

  const s = settingsStore.get();
  const expr = buildEmbedGlassExpression(s.enabled && s.glassThemeEnabled, s.themeMode, s.backdropIntensity);
  const docRes = await client.send('Page.addScriptToEvaluateOnNewDocument', { source: expr }).catch(() => null);
  await client.send('Runtime.evaluate', { expression: expr });

  embedClients.set(target.id, { client, scriptId: docRes?.identifier || null });
}

async function pollOnce() {
  if (polling || stopping) return;
  polling = true;
  try {
    const assets = getAssets();
    const s = settingsStore.get();
    const runningPayload = getRunningProjects(appDataDir);
    const runningJson = JSON.stringify(runningPayload);
    if (assets.cssChanged || assets.uiChanged) {
      if (assets.uiChanged) {
        const initBundle = `${assets.ui}\nglobalThis.__aglgApplyCss?.(${JSON.stringify(assets.css)}, ${JSON.stringify(s.enabled && s.glassThemeEnabled)}, ${JSON.stringify(s.backdropIntensity)});\nglobalThis.__aglgApplySettings?.(${JSON.stringify(s)});\nglobalThis.__aglgApplyRunningProjects?.(${runningJson});`;
        for (const entry of hubClients.values()) {
          void entry.client.send('Runtime.evaluate', { expression: initBundle }).catch(() => {});
        }
        const swarmCssExpr = buildSwarmCssExpression(assets.css, s.enabled && s.glassThemeEnabled, s.backdropIntensity);
        const swarmI18nExpr = buildSwarmI18nExpression(assets.ui, s.enabled && s.localizeHostUi);
        const swarmBundle = swarmI18nExpr ? `${swarmCssExpr}\n${swarmI18nExpr}` : swarmCssExpr;
        for (const entry of swarmClients.values()) {
          void entry.client.send('Runtime.evaluate', { expression: swarmBundle }).catch(() => {});
        }
      } else {
        await broadcastSettingsAndCss(s);
      }
    }

    const port = readDebugPort();
    const portAlive = port ? await isDebugPortAlive(port) : false;
    if (!portAlive) {
      if (!everConnectedDebugPort && !remoteSsh) {
        missingPortPolls += 1;
        if (!launchersHealed) {
          launchersHealed = true;
          try { configureLaunchers({ dataDir }); } catch {}
        }
        if (missingPortPolls >= 2 && !coldStartRelaunchScheduled && s.enabled !== false) {
          const res = maybeAutoRelaunchMac({
            dataDir,
            enabled: s.enabled !== false,
            macAutoRelaunch: s.macAutoRelaunch !== false
          });
          if (res.relaunched) {
            coldStartRelaunchScheduled = true;
            console.log(`[vantage] cold start without debug port; scheduled relaunch of ${res.target}`);
          }
        }
      }
      return;
    }
    if (!everConnectedDebugPort) {
      everConnectedDebugPort = true;
      missingPortPolls = 0;
      try { recordDebugPortReady(dataDir); } catch {}
    }
    const targets = await listCdpTargets(port);
    const activeIds = new Set(targets.map(t => t.id));

    for (const [id, entry] of hubClients.entries()) {
      if (!activeIds.has(id)) {
        entry.client.close();
        hubClients.delete(id);
      }
    }
    for (const [id, entry] of swarmClients.entries()) {
      if (!activeIds.has(id)) {
        entry.client.close();
        swarmClients.delete(id);
      }
    }
    for (const [id, entry] of embedClients.entries()) {
      if (!activeIds.has(id)) {
        entry.client.close();
        embedClients.delete(id);
      }
    }

    for (const target of targets) {
      if (isAntigravityHubTarget(target) && !hubClients.has(target.id)) {
        await attachHubTarget(target).catch(err => {
          console.error('[vantage] hub attach error:', err.message);
        });
      } else if (isSwarmTarget(target) && !swarmClients.has(target.id)) {
        await attachSwarmTarget(target).catch(err => {
          console.error('[vantage] swarm attach error:', err.message);
        });
      } else if (isEmbedIframeTarget(target) && !embedClients.has(target.id)) {
        await attachEmbedTarget(target).catch(err => {
          console.error('[vantage] embed attach error:', err.message);
        });
      }
    }

    if (hubClients.size > 0) {
      if (runningJson !== lastRunningProjectsJson) {
        lastRunningProjectsJson = runningJson;
        await broadcastRunningProjects(runningPayload);
      }
    } else {
      lastRunningProjectsJson = '';
    }
  } finally {
    polling = false;
  }
}

async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  for (const entry of hubClients.values()) {
    await entry.client.send('Runtime.evaluate', { expression: 'globalThis.__aglgDispose?.();' }).catch(() => {});
    entry.client.close();
  }
  for (const entry of swarmClients.values()) {
    await entry.client.send('Runtime.evaluate', { expression: "document.getElementById('agy-liquid-glass-style')?.remove();\nglobalThis.__aglgI18n?.dispose?.();" }).catch(() => {});
    entry.client.close();
  }
  const restoreEmbedExpr = buildEmbedGlassExpression(false, 'auto', 100);
  for (const entry of embedClients.values()) {
    await entry.client.send('Runtime.evaluate', { expression: restoreEmbedExpr }).catch(() => {});
    entry.client.close();
  }
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

console.log('[vantage] hub sidecar started');
void pollOnce();
const timer = setInterval(() => void pollOnce(), 3000);
