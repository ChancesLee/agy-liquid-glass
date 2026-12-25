import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAssetLoader, createMergeEditorLoader, WIDGET_SPLIT_MARKER } from '../../lib/assets.mjs';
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
  configureLaunchersAsync,
  isRemoteSshEnvironment,
  maybeAutoRelaunchMac,
  recordDebugPortReady
} from '../../lib/launcher.mjs';
import { createPricingCache } from '../../lib/pricing.mjs';
import { createSettingsStore, defaultDataDir, migrateLegacyDataDir } from '../../lib/settings.mjs';
import { createDraftsStore } from '../../lib/drafts.mjs';
import { getConversationTelemetry, getDashboardTelemetry } from '../../lib/telemetry.mjs';
import {
  copyLocalFileToClipboard,
  openLocalFileExternal,
  prepareFileDownload,
  previewLocalFile,
  readFileTextForCopy,
  revealLocalFile,
  statLocalFile
} from '../../lib/file-preview.mjs';
import {
  checkoutGitBranch,
  createGitBranch,
  getAgyCliStatus,
  getAgyCliUsage,
  getGitBranchStatus,
  getSmartCommitStatus,
  installAgyCli,
  openAgyCliLogin,
  startGitPush,
  startSmartCommitAndPush
} from '../../lib/git.mjs';
import {
  abortGitConflict,
  completeGitConflict,
  getGitConflictFile,
  getGitConflictOverview,
  mergeGitBranch,
  resolveGitConflictFile,
  skipGitRebaseStep,
  unresolveGitConflictFile
} from '../../lib/git-merge.mjs';
import { applyPluginUpdate, checkForPluginUpdate, getLocalPluginInfo } from '../../lib/plugin-updater.mjs';
import { createUpdaterMonitor } from '../../lib/updater-progress.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, '..', '..');
const CARTOON_THEME_MODES = new Set(['toy', 'sticker', 'cel', 'clay', 'cozy-dark']);
const getAssets = createAssetLoader(PLUGIN_ROOT);
const getMergeEditorBundle = createMergeEditorLoader(PLUGIN_ROOT);

migrateLegacyDataDir();
const dataDir = defaultDataDir();
const settingsStore = createSettingsStore(dataDir);
settingsStore.ensurePersisted();
const draftsStore = createDraftsStore(dataDir);
const pricingCache = createPricingCache(dataDir);
const updaterMonitor = createUpdaterMonitor();
const appDataDir = getAppDataDir();
const remoteSsh = isRemoteSshEnvironment();

const hubClients = new Map(); // targetId -> { client, scriptId }
const swarmClients = new Map(); // targetId -> { client, scriptId }
const embedClients = new Map(); // targetId -> { client, scriptId }

let lastRunningProjectsJson = '';
let lastUpdateStatusKey = '';
let polling = false;
let stopping = false;
let everConnectedDebugPort = false;
let missingPortPolls = 0;
let launchersHealed = false;
let coldStartRelaunchScheduled = false;
let lastAssetsInvalid = false;
let lastBroadcastSettingsJson = '';

function buildSwarmI18nExpression(i18nBundle, enabled) {
  if (!i18nBundle) return '';
  return `${i18nBundle}\nglobalThis.__aglgI18n?.setEnabled?.(${JSON.stringify(Boolean(enabled))});`;
}

function buildSwarmCssExpression(hostCss, enabled, intensity, themeMode = 'onyx', uiStyle = 'default') {
  const scale = Math.max(0.5, Math.min(1.3, (Number(intensity) || 130) / 100));
  const cartoonTheme = CARTOON_THEME_MODES.has(themeMode) ? themeMode : '';
  const explicitMode = cartoonTheme
    ? (cartoonTheme === 'cozy-dark' ? 'dark' : 'white')
    : (themeMode === 'glass'
      ? 'white'
      : (themeMode === 'light' || themeMode === 'dark' || themeMode === 'onyx' ? (themeMode === 'onyx' ? 'dark' : themeMode) : ''));
  const darkTone = (!cartoonTheme && themeMode === 'onyx') ? 'onyx' : '';
  const effectiveUiStyle = cartoonTheme
    ? 'cartoon'
    : ((uiStyle === 'flat' && themeMode !== 'glass') ? 'flat' : '');
  return `(() => {
    const id = 'agy-liquid-glass-style';
    let s = document.getElementById(id);
    if (!${JSON.stringify(Boolean(enabled))}) {
      s?.remove();
      delete document.documentElement.dataset.aglgColorMode;
      delete document.documentElement.dataset.aglgDarkTone;
      delete document.documentElement.dataset.aglgCartoon;
      delete document.documentElement.dataset.aglgUiStyle;
      return;
    }
    if (!s) { s = document.createElement('style'); s.id = id; document.head?.append(s); }
    const next = ${JSON.stringify(String(hostCss || ''))};
    if (s.textContent !== next) s.textContent = next;
    if (${JSON.stringify(explicitMode)}) {
      document.documentElement.dataset.aglgColorMode = ${JSON.stringify(explicitMode)};
    } else {
      delete document.documentElement.dataset.aglgColorMode;
    }
    if (${JSON.stringify(darkTone)}) {
      document.documentElement.dataset.aglgDarkTone = ${JSON.stringify(darkTone)};
    } else {
      delete document.documentElement.dataset.aglgDarkTone;
    }
    if (${JSON.stringify(cartoonTheme)}) {
      document.documentElement.dataset.aglgCartoon = ${JSON.stringify(cartoonTheme)};
    } else {
      delete document.documentElement.dataset.aglgCartoon;
    }
    if (${JSON.stringify(effectiveUiStyle)}) {
      document.documentElement.dataset.aglgUiStyle = ${JSON.stringify(effectiveUiStyle)};
    } else {
      delete document.documentElement.dataset.aglgUiStyle;
    }
    document.documentElement.style.setProperty('--aglg-glass-scale', ${JSON.stringify(String(scale))});
  })();`;
}

function buildEmbedThemeCss(tone, scale, isFlat) {
  if (tone === 'glass') {
    return `:root {
  --aglg-glass-scale: ${scale};
  --background: transparent !important;
  --content: transparent !important;
  --card: rgb(255 255 255 / 54%) !important;
  --card-foreground: #111827 !important;
  --card-border: rgb(15 23 42 / 10%) !important;
  --border: rgb(15 23 42 / 10%) !important;
  --secondary: rgb(15 23 42 / 6%) !important;
  --secondary-foreground: #1E293B !important;
  --muted: rgb(15 23 42 / 5%) !important;
  --muted-foreground: #64748B !important;
  --foreground: #111827 !important;
  --primary: #111827 !important;
  --primary-foreground: #FFFFFF !important;
  --link: #2563EB !important;
  --success: #059669 !important;
  --warning: #D97706 !important;
  --error: #DC2626 !important;
}
[class*="bg-[var(--card)]"] {
  background: rgb(255 255 255 / 48%) !important;
  backdrop-filter: blur(calc(16px * var(--aglg-glass-scale, 1))) saturate(122%) brightness(1.04) !important;
  -webkit-backdrop-filter: blur(calc(16px * var(--aglg-glass-scale, 1))) saturate(122%) brightness(1.04) !important;
  border-color: transparent !important;
  box-shadow: 0 0 0 0.5px rgb(15 23 42 / 11%), inset 0 1px 0 rgb(255 255 255 / 80%), 0 6px 20px rgb(15 23 42 / 8%) !important;
}
[class*="bg-[var(--secondary)]"] {
  background: rgb(15 23 42 / 6%) !important;
  border-color: transparent !important;
  box-shadow: inset 0 0 0 0.5px rgb(15 23 42 / 10%) !important;
}
[class*="bg-[var(--secondary)]"] button[class*="bg-[var(--card)]"] {
  background: #FFFFFF !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 0.5px rgb(15 23 42 / 9%), 0 1px 4px rgb(15 23 42 / 10%) !important;
}
@media (prefers-reduced-transparency: reduce) {
  [class*="bg-[var(--card)]"], [class*="bg-[var(--secondary)]"] {
    background: #F6F7FA !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    border: 1px solid #CBD5E1 !important;
    box-shadow: none !important;
  }
}`;
  }

  if (tone === 'onyx') {
    return `:root {
  --aglg-glass-scale: ${scale};
  --background: transparent !important;
  --content: transparent !important;
  --card: ${isFlat ? '#1d1916' : 'rgb(30 26 22 / 74%)'} !important;
  --card-foreground: #ded6ca !important;
  --card-border: ${isFlat ? '#322b25' : 'rgb(255 244 228 / 12%)'} !important;
  --border: ${isFlat ? '#312a24' : 'rgb(255 244 228 / 11%)'} !important;
  --secondary: ${isFlat ? '#26211c' : 'rgb(255 242 222 / 8%)'} !important;
  --secondary-foreground: #ded6ca !important;
  --muted: ${isFlat ? '#1b1714' : 'rgb(22 19 16 / 68%)'} !important;
  --muted-foreground: #9b9183 !important;
  --foreground: #f6f1e9 !important;
  --primary: #f3e8d7 !important;
  --primary-foreground: #171411 !important;
  --link: #e7b56b !important;
  --success: #e7b56b !important;
  --warning: #f0b86b !important;
  --error: #ebb9b3 !important;
}
${isFlat ? `[class*="bg-[var(--card)]"] {
  background: #1d1916 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: 1px solid #322b25 !important;
  box-shadow: none !important;
}
[class*="bg-[var(--secondary)]"] {
  background: #26211c !important;
  border: 1px solid #312a24 !important;
  box-shadow: none !important;
}
[class*="bg-[var(--secondary)]"] button[class*="bg-[var(--card)]"] {
  background: #2e2822 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px #423931 !important;
}` : `[class*="bg-[var(--card)]"] {
  background: linear-gradient(165deg, rgb(255 246 232 / 6%), transparent 44%), rgb(30 26 22 / 74%) !important;
  backdrop-filter: blur(calc(18px * var(--aglg-glass-scale, 1))) saturate(185%) !important;
  -webkit-backdrop-filter: blur(calc(18px * var(--aglg-glass-scale, 1))) saturate(185%) !important;
  border-color: transparent !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 244 228 / 12%), inset 0 1px 0 rgb(255 246 232 / 15%), 0 8px 24px rgb(0 0 0 / 32%) !important;
}
[class*="bg-[var(--secondary)]"] {
  background: rgb(255 242 222 / 8%) !important;
  border-color: transparent !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 244 228 / 11%), inset 0 1px 2px rgb(0 0 0 / 24%) !important;
}
[class*="bg-[var(--secondary)]"] button[class*="bg-[var(--card)]"] {
  background: rgb(255 242 222 / 13%) !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 246 232 / 14%), 0 1px 4px rgb(0 0 0 / 26%) !important;
}
@media (prefers-reduced-transparency: reduce) {
  [class*="bg-[var(--card)]"], [class*="bg-[var(--secondary)]"] {
    background: #1d1916 !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    border: 1px solid #322b25 !important;
    box-shadow: none !important;
  }
}`}`;
  }

  if (tone === 'dark') {
    return `:root {
  --aglg-glass-scale: ${scale};
  --background: transparent !important;
  --content: transparent !important;
  --card: ${isFlat ? '#171a20' : 'rgb(22 25 31 / 70%)'} !important;
  --card-foreground: #cbd2dc !important;
  --card-border: ${isFlat ? '#262b34' : 'rgb(255 255 255 / 11%)'} !important;
  --border: ${isFlat ? '#252a33' : 'rgb(255 255 255 / 10%)'} !important;
  --secondary: ${isFlat ? '#1f232b' : 'rgb(255 255 255 / 8%)'} !important;
  --secondary-foreground: #cbd2dc !important;
  --muted: ${isFlat ? '#16191f' : 'rgb(16 18 22 / 68%)'} !important;
  --muted-foreground: #848e9c !important;
  --foreground: #f3f5f8 !important;
  --primary: #eef1f6 !important;
  --primary-foreground: #0f1216 !important;
  --link: #93c5fd !important;
  --success: #34d399 !important;
  --warning: #eab308 !important;
  --error: #ebb9b3 !important;
}
${isFlat ? `[class*="bg-[var(--card)]"] {
  background: #171a20 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: 1px solid #262b34 !important;
  box-shadow: none !important;
}
[class*="bg-[var(--secondary)]"] {
  background: #1f232b !important;
  border: 1px solid #252a33 !important;
  box-shadow: none !important;
}
[class*="bg-[var(--secondary)]"] button[class*="bg-[var(--card)]"] {
  background: #252a34 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px #313743 !important;
}` : `[class*="bg-[var(--card)]"] {
  background: linear-gradient(165deg, rgb(255 255 255 / 5.5%), transparent 44%), rgb(22 25 31 / 70%) !important;
  backdrop-filter: blur(calc(18px * var(--aglg-glass-scale, 1))) saturate(185%) !important;
  -webkit-backdrop-filter: blur(calc(18px * var(--aglg-glass-scale, 1))) saturate(185%) !important;
  border-color: transparent !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 12%), inset 0 1px 0 rgb(255 255 255 / 16%), 0 8px 24px rgb(0 0 0 / 30%) !important;
}
[class*="bg-[var(--secondary)]"] {
  background: rgb(255 255 255 / 8%) !important;
  border-color: transparent !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 10%), inset 0 1px 2px rgb(0 0 0 / 22%) !important;
}
[class*="bg-[var(--secondary)]"] button[class*="bg-[var(--card)]"] {
  background: rgb(255 255 255 / 14%) !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 16%), 0 1px 4px rgb(0 0 0 / 24%) !important;
}
@media (prefers-reduced-transparency: reduce) {
  [class*="bg-[var(--card)]"], [class*="bg-[var(--secondary)]"] {
    background: #171a20 !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    border: 1px solid #262b34 !important;
    box-shadow: none !important;
  }
}`}`;
  }

  return `:root {
  --aglg-glass-scale: ${scale};
  --background: transparent !important;
  --content: transparent !important;
  --card: ${isFlat ? '#7A7670' : 'rgb(110 104 96 / 58%)'} !important;
  --card-foreground: #F1EFE9 !important;
  --card-border: ${isFlat ? '#8E8A83' : 'rgb(255 255 255 / 20%)'} !important;
  --border: ${isFlat ? '#87837C' : 'rgb(255 255 255 / 16%)'} !important;
  --secondary: ${isFlat ? '#7C7872' : 'rgb(28 26 23 / 22%)'} !important;
  --secondary-foreground: #FCFBF8 !important;
  --muted: ${isFlat ? '#5F5B55' : 'rgb(28 26 23 / 18%)'} !important;
  --muted-foreground: #DBD7CE !important;
  --foreground: #FCFBF8 !important;
  --primary: #FCFBF8 !important;
  --primary-foreground: #1D1C1A !important;
  --link: #F5D29C !important;
  --success: #B8DFCA !important;
  --warning: #F5D29C !important;
  --error: #FFD1CB !important;
}
${isFlat ? `[class*="bg-[var(--card)]"] {
  background: #7A7670 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: 1px solid #8E8A83 !important;
  box-shadow: none !important;
}
[class*="bg-[var(--secondary)]"] {
  background: #7C7872 !important;
  border: 1px solid #87837C !important;
  box-shadow: none !important;
}
[class*="bg-[var(--secondary)]"] button[class*="bg-[var(--card)]"] {
  background: #827E77 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px #A39F97 !important;
}` : `[class*="bg-[var(--card)]"] {
  background: linear-gradient(165deg, rgb(255 255 255 / 16%), rgb(255 255 255 / 4%) 48%, transparent 100%), rgb(110 104 96 / 58%) !important;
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
  [class*="bg-[var(--card)]"], [class*="bg-[var(--secondary)]"] {
    background: #656360 !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    border: 1px solid #DBD7CE !important;
    box-shadow: none !important;
  }
}`}`;
}

function buildEmbedGlassExpression(enabled, themeMode, intensity, uiStyle = 'default') {
  const scale = String(Math.max(0.5, Math.min(1.3, (Number(intensity) || 130) / 100)));
  const isCartoon = CARTOON_THEME_MODES.has(themeMode);
  const isFlat = uiStyle === 'flat' && themeMode !== 'glass' && !isCartoon;
  const mode = isCartoon
    ? (themeMode === 'cozy-dark' ? 'dark' : 'glass')
    : ((themeMode === 'auto' || themeMode === 'glass' || themeMode === 'light' || themeMode === 'dark' || themeMode === 'onyx')
      ? themeMode
      : 'onyx');

  const cssMap = mode === 'auto'
    ? {
        dark: buildEmbedThemeCss('dark', scale, isFlat),
        light: buildEmbedThemeCss('light', scale, isFlat)
      }
    : {
        fixed: buildEmbedThemeCss(mode, scale, isFlat)
      };

  return `(() => {
    const id = 'aglg-embed-glass-style';
    const html = document.documentElement;
    if (typeof window.__aglgEmbedMediaCleanup === 'function') {
      try { window.__aglgEmbedMediaCleanup(); } catch {}
      window.__aglgEmbedMediaCleanup = null;
    }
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
    const mode = ${JSON.stringify(mode)};
    const cssMap = ${JSON.stringify(cssMap)};
    const resolveIsAutoDark = () => {
      const orig = String(html.dataset.aglgOrigClass || '');
      const tokens = orig.trim() ? orig.trim().split(/\\s+/) : [];
      if (tokens.includes('dark')) return true;
      if (tokens.includes('light')) return false;
      try {
        return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
      } catch {
        return false;
      }
    };
    const applyState = () => {
      const isLightClass = mode === 'glass';
      if (isLightClass) {
        html.classList.remove('dark');
        html.classList.add('light');
      } else {
        html.classList.remove('light');
        html.classList.add('dark');
      }
      let s = document.getElementById(id);
      if (!s) {
        s = document.createElement('style');
        s.id = id;
        (document.head || html).append(s);
      }
      const next = mode === 'auto'
        ? (resolveIsAutoDark() ? cssMap.dark : cssMap.light)
        : cssMap.fixed;
      if (s.textContent !== next) s.textContent = next;
      window.dispatchEvent(new Event('themechange'));
    };
    applyState();
    if (mode === 'auto' && typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      if (mql && typeof mql.addEventListener === 'function') {
        const onChange = () => applyState();
        mql.addEventListener('change', onChange);
        window.__aglgEmbedMediaCleanup = () => mql.removeEventListener('change', onChange);
      }
    }
  })();`;
}

function hasValidHubAssets(assets) {
  if (!assets?.ui?.trim()) return false;
  const css = String(assets.css || '');
  const idx = css.indexOf(WIDGET_SPLIT_MARKER);
  if (idx < 0) return false;
  const widgetSlice = css.slice(idx + WIDGET_SPLIT_MARKER.length);
  return Boolean(widgetSlice.trim());
}

async function removeOnNewDocumentScript(entry, timeoutMs = 1500) {
  if (!entry?.scriptId) return;
  const identifier = entry.scriptId;
  entry.scriptId = null;
  await entry.client.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }, timeoutMs).catch(() => {});
}

async function disposeAllConnectedTargets({ closeClients = false, timeoutMs = 1500 } = {}) {
  const restoreEmbedExpr = buildEmbedGlassExpression(false, 'auto', 100, 'default');
  const swarmDisposeExpr = "document.getElementById('agy-liquid-glass-style')?.remove();\ndelete document.documentElement.dataset.aglgColorMode;\ndelete document.documentElement.dataset.aglgDarkTone;\ndelete document.documentElement.dataset.aglgCartoon;\ndelete document.documentElement.dataset.aglgUiStyle;\ndocument.documentElement.style.removeProperty('--aglg-glass-scale');\nglobalThis.__aglgI18n?.dispose?.();";
  const jobs = [];

  for (const entry of hubClients.values()) {
    jobs.push((async () => {
      await removeOnNewDocumentScript(entry, timeoutMs);
      await entry.client.send('Runtime.evaluate', { expression: 'globalThis.__aglgDispose?.();' }, timeoutMs).catch(() => {});
      if (closeClients) entry.client.close();
    })());
  }
  for (const entry of swarmClients.values()) {
    jobs.push((async () => {
      await removeOnNewDocumentScript(entry, timeoutMs);
      await entry.client.send('Runtime.evaluate', { expression: swarmDisposeExpr }, timeoutMs).catch(() => {});
      if (closeClients) entry.client.close();
    })());
  }
  for (const entry of embedClients.values()) {
    jobs.push((async () => {
      await removeOnNewDocumentScript(entry, timeoutMs);
      await entry.client.send('Runtime.evaluate', { expression: restoreEmbedExpr }, timeoutMs).catch(() => {});
      if (closeClients) entry.client.close();
    })());
  }

  await Promise.allSettled(jobs);
}

async function replaceOnNewDocumentScript(entry, source) {
  await removeOnNewDocumentScript(entry);
  const docRes = await entry.client.send('Page.addScriptToEvaluateOnNewDocument', { source }).catch(() => null);
  if (docRes?.identifier) entry.scriptId = docRes.identifier;
}

const MAX_INLINE_DRAFTS_BUNDLE_BYTES = 256 * 1024;

function buildHubInitBundle(assets, s, runningPayload, draftsPayload = null) {
  let bundle = `${assets.ui}\nglobalThis.__aglgApplyCss?.(${JSON.stringify(assets.css)}, ${JSON.stringify(s.enabled && s.glassThemeEnabled)}, ${JSON.stringify(s.backdropIntensity)});\nglobalThis.__aglgApplySettings?.(${JSON.stringify(s)});\nglobalThis.__aglgApplyRunningProjects?.(${JSON.stringify(runningPayload)});`;
  if (draftsPayload && typeof draftsPayload === 'object') {
    const draftsJson = JSON.stringify(draftsPayload);
    if (draftsJson.length <= MAX_INLINE_DRAFTS_BUNDLE_BYTES) {
      bundle += `\nglobalThis.__aglgApplyDrafts?.(${draftsJson});`;
    }
  }
  return bundle;
}

function buildSwarmBundle(assets, s) {
  const cssExpr = buildSwarmCssExpression(assets.hostCss, s.enabled && s.glassThemeEnabled, s.backdropIntensity, s.themeMode, s.uiStyle);
  const i18nExpr = buildSwarmI18nExpression(assets.i18n, s.enabled && s.localizeHostUi);
  return i18nExpr ? `${cssExpr}\n${i18nExpr}` : cssExpr;
}

async function handleRpcMethod(method, params = {}, client = null) {
  if (method === 'health.ping') {
    return { ok: true, ts: Date.now() };
  }
  if (method === 'telemetry.runningProjects') {
    return getRunningProjects(appDataDir);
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
  if (method === 'file.openExternal') {
    return openLocalFileExternal(params.uri);
  }
  if (method === 'file.copy') {
    return copyLocalFileToClipboard(params.uri, params.mode || 'file');
  }
  if (method === 'git.status') {
    return getGitBranchStatus(appDataDir, params.conversationId || '', {
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || '',
      fast: Boolean(params.fast)
    });
  }
  if (method === 'git.checkout') {
    return checkoutGitBranch(appDataDir, params.conversationId || '', params.branch || '', {
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.createBranch') {
    return createGitBranch(appDataDir, params.conversationId || '', params.branch || '', {
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.smartCommit') {
    return startSmartCommitAndPush(appDataDir, params.conversationId || '', {
      model: params.model || '',
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.smartCommitStatus') {
    return getSmartCommitStatus(appDataDir, params.conversationId || '', {
      jobId: params.jobId || '',
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.push') {
    return startGitPush(appDataDir, params.conversationId || '', {
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.loadMergeEditor') {
    if (!client) throw new Error('CDP client unavailable');
    const bundle = getMergeEditorBundle();
    if (!bundle.code) throw new Error('未找到冲突编辑器静态包 renderer/vendor/merge-editor.js');
    const evalRes = await client.send('Runtime.evaluate', { expression: bundle.code }, 25000);
    if (evalRes?.exceptionDetails) {
      const desc = evalRes.exceptionDetails.exception?.description || evalRes.exceptionDetails.text || '加载冲突编辑器失败';
      throw new Error(desc);
    }
    return { ok: true, stamp: bundle.stamp };
  }
  if (method === 'git.merge') {
    return mergeGitBranch(appDataDir, params.conversationId || '', params.branch || '', {
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.conflictOverview') {
    return getGitConflictOverview(appDataDir, params.conversationId || '', {
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.conflictFile') {
    return getGitConflictFile(appDataDir, params.conversationId || '', params.path || '', {
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.resolveFile') {
    return resolveGitConflictFile(appDataDir, params.conversationId || '', {
      path: params.path || '',
      action: params.action || 'write',
      content: params.content ?? '',
      eol: params.eol || '\n',
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.unresolveFile') {
    return unresolveGitConflictFile(appDataDir, params.conversationId || '', {
      path: params.path || '',
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.completeConflict') {
    return completeGitConflict(appDataDir, params.conversationId || '', {
      message: params.message || '',
      pushAfter: Boolean(params.pushAfter),
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.skipRebaseStep') {
    return skipGitRebaseStep(appDataDir, params.conversationId || '', {
      pushAfter: Boolean(params.pushAfter),
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'git.abortConflict') {
    return abortGitConflict(appDataDir, params.conversationId || '', {
      workspaceDir: params.workspaceDir || '',
      repoRoot: params.repoRoot || ''
    });
  }
  if (method === 'cli.status') {
    return getAgyCliStatus({ force: Boolean(params.force) });
  }
  if (method === 'cli.install') {
    return installAgyCli();
  }
  if (method === 'cli.login') {
    return openAgyCliLogin();
  }
  if (method === 'cli.usage') {
    return getAgyCliUsage();
  }
  if (method === 'updater.status') {
    return updaterMonitor.getStatus();
  }
  if (method === 'pluginUpdate.info') {
    return getLocalPluginInfo(PLUGIN_ROOT);
  }
  if (method === 'pluginUpdate.check') {
    return checkForPluginUpdate({ pluginRoot: PLUGIN_ROOT });
  }
  if (method === 'pluginUpdate.apply') {
    return applyPluginUpdate({ pluginRoot: PLUGIN_ROOT, dataDir });
  }
  if (method === 'drafts.get') {
    return draftsStore.get();
  }
  if (method === 'drafts.setScope') {
    const next = draftsStore.setScope(params.scopeKey, params.list);
    void broadcastDrafts(next);
    return next;
  }
  if (method === 'drafts.merge') {
    const next = draftsStore.merge(params.drafts);
    void broadcastDrafts(next);
    return next;
  }

  const currentSettings = settingsStore.get();
  if (method === 'telemetry.conversation') {
    return getConversationTelemetry(appDataDir, params.conversationId || '', currentSettings);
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
    const prevGlass = Boolean(currentSettings.enabled && currentSettings.glassThemeEnabled);
    const next = settingsStore.set(params);
    const nextGlass = Boolean(next.enabled && next.glassThemeEnabled);
    const glassToggled = prevGlass !== nextGlass;
    const enabledToggled = currentSettings.enabled !== next.enabled;
    const themeVisualChanged = glassToggled
      || currentSettings.themeMode !== next.themeMode
      || currentSettings.uiStyle !== next.uiStyle
      || currentSettings.backdropIntensity !== next.backdropIntensity
      || currentSettings.localizeHostUi !== next.localizeHostUi
      || enabledToggled;
    void broadcastSettingsAndCss(next, { sendFullCss: glassToggled || enabledToggled, updateTargets: themeVisualChanged });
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
  throw new Error(`Unknown RPC method: ${method}`);
}

async function broadcastSettingsAndCss(settingsObj, { sendFullCss = true, updateTargets = true } = {}) {
  lastBroadcastSettingsJson = JSON.stringify(settingsObj);
  const assets = getAssets();
  const shouldSendFullCss = Boolean(sendFullCss || assets.cssChanged);
  const applySettingsExpr = `globalThis.__aglgApplySettings?.(${JSON.stringify(settingsObj)});`;
  const hubExpr = shouldSendFullCss
    ? `globalThis.__aglgApplyCss?.(${JSON.stringify(assets.css)}, ${JSON.stringify(settingsObj.enabled && settingsObj.glassThemeEnabled)}, ${JSON.stringify(settingsObj.backdropIntensity)});\n${applySettingsExpr}`
    : applySettingsExpr;

  const canRefreshHubDoc = hubClients.size > 0 && hasValidHubAssets(assets);
  const hubInitBundle = canRefreshHubDoc
    ? buildHubInitBundle(assets, settingsObj, getRunningProjects(appDataDir), draftsStore.get())
    : '';
  for (const entry of hubClients.values()) {
    if (hubInitBundle) void replaceOnNewDocumentScript(entry, hubInitBundle);
    void entry.client.send('Runtime.evaluate', { expression: hubExpr }).catch(() => {});
  }

  if (!updateTargets && !shouldSendFullCss) return;

  const swarmCartoon = CARTOON_THEME_MODES.has(settingsObj.themeMode) ? settingsObj.themeMode : '';
  const swarmExplicitMode = swarmCartoon
    ? (swarmCartoon === 'cozy-dark' ? 'dark' : 'white')
    : (settingsObj.themeMode === 'glass'
      ? 'white'
      : (settingsObj.themeMode === 'light' || settingsObj.themeMode === 'dark' || settingsObj.themeMode === 'onyx'
        ? (settingsObj.themeMode === 'onyx' ? 'dark' : settingsObj.themeMode)
        : ''));
  const swarmDarkTone = (!swarmCartoon && settingsObj.themeMode === 'onyx') ? 'onyx' : '';
  const swarmUiStyle = swarmCartoon
    ? 'cartoon'
    : ((settingsObj.uiStyle === 'flat' && settingsObj.themeMode !== 'glass') ? 'flat' : '');
  const swarmCssExpr = shouldSendFullCss
    ? buildSwarmCssExpression(assets.hostCss, settingsObj.enabled && settingsObj.glassThemeEnabled, settingsObj.backdropIntensity, settingsObj.themeMode, settingsObj.uiStyle)
    : `(() => {
      if (${JSON.stringify(Boolean(settingsObj.enabled && settingsObj.glassThemeEnabled))}) {
        if (${JSON.stringify(swarmExplicitMode)}) {
          document.documentElement.dataset.aglgColorMode = ${JSON.stringify(swarmExplicitMode)};
        } else {
          delete document.documentElement.dataset.aglgColorMode;
        }
        if (${JSON.stringify(swarmDarkTone)}) {
          document.documentElement.dataset.aglgDarkTone = ${JSON.stringify(swarmDarkTone)};
        } else {
          delete document.documentElement.dataset.aglgDarkTone;
        }
        if (${JSON.stringify(swarmCartoon)}) {
          document.documentElement.dataset.aglgCartoon = ${JSON.stringify(swarmCartoon)};
        } else {
          delete document.documentElement.dataset.aglgCartoon;
        }
        if (${JSON.stringify(swarmUiStyle)}) {
          document.documentElement.dataset.aglgUiStyle = ${JSON.stringify(swarmUiStyle)};
        } else {
          delete document.documentElement.dataset.aglgUiStyle;
        }
      } else {
        delete document.documentElement.dataset.aglgColorMode;
        delete document.documentElement.dataset.aglgDarkTone;
        delete document.documentElement.dataset.aglgCartoon;
        delete document.documentElement.dataset.aglgUiStyle;
      }
      document.documentElement.style.setProperty('--aglg-glass-scale', ${JSON.stringify(String(Math.max(0.5, Math.min(1.3, (Number(settingsObj.backdropIntensity) || 130) / 100))))});
    })();`;
  const swarmI18nExpr = `globalThis.__aglgI18n?.setEnabled?.(${JSON.stringify(Boolean(settingsObj.enabled && settingsObj.localizeHostUi))});`;
  const swarmBundle = swarmClients.size > 0 && (assets.hostCss?.trim() || assets.i18n?.trim())
    ? buildSwarmBundle(assets, settingsObj)
    : '';
  for (const entry of swarmClients.values()) {
    if (swarmBundle) void replaceOnNewDocumentScript(entry, swarmBundle);
    void entry.client.send('Runtime.evaluate', { expression: `${swarmCssExpr}\n${swarmI18nExpr}` }).catch(() => {});
  }

  const embedExpr = buildEmbedGlassExpression(
    settingsObj.enabled && settingsObj.glassThemeEnabled,
    settingsObj.themeMode,
    settingsObj.backdropIntensity,
    settingsObj.uiStyle
  );
  for (const entry of embedClients.values()) {
    void replaceOnNewDocumentScript(entry, embedExpr);
    void entry.client.send('Runtime.evaluate', { expression: embedExpr }).catch(() => {});
  }
}

async function broadcastRunningProjects(payload) {
  const expr = `globalThis.__aglgApplyRunningProjects?.(${JSON.stringify(payload)});`;
  for (const entry of hubClients.values()) {
    void entry.client.send('Runtime.evaluate', { expression: expr }).catch(() => {});
  }
}

async function broadcastUpdateStatus(payload) {
  const expr = `globalThis.__aglgApplyUpdateStatus?.(${JSON.stringify(payload)});`;
  for (const entry of hubClients.values()) {
    void entry.client.send('Runtime.evaluate', { expression: expr }).catch(() => {});
  }
}

async function broadcastDrafts(draftsMap) {
  const json = JSON.stringify(draftsMap || {});
  const expr = json.length <= MAX_INLINE_DRAFTS_BUNDLE_BYTES
    ? `globalThis.__aglgApplyDrafts?.(${json});`
    : 'globalThis.__aglgReloadDrafts?.();';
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
      const result = await handleRpcMethod(method, rpcParams || {}, client);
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

  const assets = getAssets();
  if (!hasValidHubAssets(assets)) {
    client.close();
    return;
  }
  const s = settingsStore.get();
  lastBroadcastSettingsJson = JSON.stringify(s);
  const running = getRunningProjects(appDataDir);
  const initBundle = buildHubInitBundle(assets, s, running, draftsStore.get());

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

  const assets = getAssets();
  if (!assets.hostCss?.trim() && !assets.i18n?.trim()) {
    client.close();
    return;
  }
  const s = settingsStore.get();
  const expr = buildSwarmBundle(assets, s);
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
  const expr = buildEmbedGlassExpression(s.enabled && s.glassThemeEnabled, s.themeMode, s.backdropIntensity, s.uiStyle);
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
    const assetsValid = hasValidHubAssets(assets);
    if (!assetsValid) {
      if (!lastAssetsInvalid && (hubClients.size > 0 || swarmClients.size > 0 || embedClients.size > 0)) {
        lastAssetsInvalid = true;
        await disposeAllConnectedTargets({ closeClients: false });
      }
      return;
    }

    if ((lastAssetsInvalid || assets.cssChanged || assets.uiChanged) && (hubClients.size > 0 || swarmClients.size > 0 || embedClients.size > 0)) {
      if (lastAssetsInvalid || assets.uiChanged) {
        const runningPayload = getRunningProjects(appDataDir);
        const initBundle = buildHubInitBundle(assets, s, runningPayload, draftsStore.get());
        for (const entry of hubClients.values()) {
          void replaceOnNewDocumentScript(entry, initBundle);
          void entry.client.send('Runtime.evaluate', { expression: initBundle }).catch(() => {});
        }
        const swarmBundle = buildSwarmBundle(assets, s);
        for (const entry of swarmClients.values()) {
          void replaceOnNewDocumentScript(entry, swarmBundle);
          void entry.client.send('Runtime.evaluate', { expression: swarmBundle }).catch(() => {});
        }
        const embedExpr = buildEmbedGlassExpression(s.enabled && s.glassThemeEnabled, s.themeMode, s.backdropIntensity, s.uiStyle);
        for (const entry of embedClients.values()) {
          void replaceOnNewDocumentScript(entry, embedExpr);
          void entry.client.send('Runtime.evaluate', { expression: embedExpr }).catch(() => {});
        }
        lastAssetsInvalid = false;
      } else {
        const runningPayload = hubClients.size > 0 ? getRunningProjects(appDataDir) : null;
        if (runningPayload) {
          const initBundle = buildHubInitBundle(assets, s, runningPayload, draftsStore.get());
          for (const entry of hubClients.values()) {
            void replaceOnNewDocumentScript(entry, initBundle);
          }
        }
        const swarmBundle = swarmClients.size > 0 ? buildSwarmBundle(assets, s) : '';
        if (swarmBundle) {
          for (const entry of swarmClients.values()) {
            void replaceOnNewDocumentScript(entry, swarmBundle);
          }
        }
        await broadcastSettingsAndCss(s, { sendFullCss: true, updateTargets: true });
      }
    } else if (lastAssetsInvalid) {
      lastAssetsInvalid = false;
    }

    const port = readDebugPort();
    const portAlive = port ? await isDebugPortAlive(port) : false;
    if (!portAlive) {
      if (!everConnectedDebugPort && !remoteSsh) {
        missingPortPolls += 1;
        if (!launchersHealed) {
          launchersHealed = true;
          void configureLaunchersAsync({ dataDir }).catch(() => {});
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

    if (hubClients.size > 0 || swarmClients.size > 0 || embedClients.size > 0) {
      const latestSettings = settingsStore.get();
      const curSettingsJson = JSON.stringify(latestSettings);
      if (lastBroadcastSettingsJson && curSettingsJson !== lastBroadcastSettingsJson) {
        await broadcastSettingsAndCss(latestSettings, { sendFullCss: true, updateTargets: true });
      }
    }

    if (hubClients.size > 0) {
      const runningPayload = getRunningProjects(appDataDir);
      const runningJson = JSON.stringify(runningPayload);
      if (runningJson !== lastRunningProjectsJson) {
        lastRunningProjectsJson = runningJson;
        await broadcastRunningProjects(runningPayload);
      }
      const updateStatus = updaterMonitor.getStatus();
      const updateKey = JSON.stringify([
        updateStatus.state,
        updateStatus.version,
        updateStatus.downloadedBytes,
        updateStatus.totalBytes,
        updateStatus.percent,
        updateStatus.bytesPerSecond,
        updateStatus.errorAt
      ]);
      if (updateKey !== lastUpdateStatusKey) {
        lastUpdateStatusKey = updateKey;
        await broadcastUpdateStatus(updateStatus);
      }
      for (const entry of hubClients.values()) {
        void entry.client.send('Runtime.evaluate', { expression: 'globalThis.__aglgHeartbeat?.();' }, 2000).catch(() => {});
      }
    } else {
      lastRunningProjectsJson = '';
      lastUpdateStatusKey = '';
    }
  } finally {
    polling = false;
  }
}

async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  await disposeAllConnectedTargets({ closeClients: true, timeoutMs: 1500 });
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

console.log('[vantage] hub sidecar started');
void pollOnce();
const timer = setInterval(() => void pollOnce(), 3000);
