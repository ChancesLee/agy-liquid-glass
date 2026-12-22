import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const WIDGET_SPLIT_MARKER = '/* === AGLG_WIDGETS_START === */';
export const I18N_START_MARKER = '/* === AGLG_I18N_START === */';
export const I18N_END_MARKER = '/* === AGLG_I18N_END === */';

export const SHARED_STYLE_FILES = Object.freeze([
  '00-tokens-shared.css',
  '02-keyframes.css'
]);

export const HOST_STYLE_FILES = Object.freeze([
  '01-tokens-host.css',
  '03-host-stage-sidebar.css',
  '04-host-composer-chat.css',
  '05-host-overlays.css'
]);

export const WIDGET_STYLE_FILES = Object.freeze([
  '00-tokens-shared.css',
  '02-keyframes.css',
  '06-tokens-fallback.css',
  '06b-primitives.css',
  '07-telemetry-widgets.css',
  '08-dashboard.css',
  '09-orbs-caret-stream.css',
  '10-layout-refinement.css',
  '11-file-office-viewer.css',
  '12-a11y-fallbacks.css',
  '13-git-merge-modal.css'
]);

export const UI_SCRIPT_FILES = Object.freeze([
  '00-state.js',
  '01-dom-utils.js',
  '02-rpc.js',
  '03-settings-sync.js',
  '04-orbs.js',
  '05-telemetry-capsules.js',
  '06-smooth-streaming.js',
  '07-send-flight.js',
  '08-dashboard.js',
  '09-i18n-dict.js',
  '10-i18n-engine.js',
  '11-settings-modal.js',
  '12-smooth-caret.js',
  '13-lifecycle.js',
  '14-file-uri-fiber.js',
  '15-file-viewer.js',
  '16-file-menu.js',
  '17-git-branch-bar.js',
  '18-image-gallery.js',
  '19-attachment-reorder.js',
  '20-updater-progress.js',
  '21-git-merge-modal.js'
]);

const I18N_SCRIPT_FILES = Object.freeze([
  '09-i18n-dict.js',
  '10-i18n-engine.js'
]);

function computeGroupStamp(dir, files) {
  const parts = [];
  for (const name of files) {
    const filePath = join(dir, name);
    try {
      const st = statSync(filePath);
      parts.push(`${name}:${st.mtimeMs}:${st.size}`);
    } catch {
      parts.push(`${name}:missing`);
    }
  }
  return parts.join('|');
}

function readGroupJoined(dir, files) {
  const chunks = [];
  for (const name of files) {
    const filePath = join(dir, name);
    if (existsSync(filePath)) {
      chunks.push(readFileSync(filePath, 'utf8'));
    }
  }
  return chunks.join('\n');
}

function readLegacyFile(filePath, prevText, prevStamp) {
  if (!existsSync(filePath)) {
    return { text: '', stamp: '', changed: prevText !== '' };
  }
  let stamp = '';
  try {
    const st = statSync(filePath);
    stamp = `${st.mtimeMs}:${st.size}`;
  } catch {
    stamp = '';
  }
  if (stamp && stamp === prevStamp && prevText) {
    return { text: prevText, stamp, changed: false };
  }
  return { text: readFileSync(filePath, 'utf8'), stamp, changed: true };
}

function sliceI18nLegacy(uiJs) {
  const src = String(uiJs || '');
  const start = src.indexOf(I18N_START_MARKER);
  const end = src.indexOf(I18N_END_MARKER);
  if (start < 0 || end <= start) return '';
  return src.slice(start, end + I18N_END_MARKER.length);
}

export function createAssetLoader(pluginRoot) {
  const stylesDir = join(pluginRoot, 'renderer', 'styles');
  const srcDir = join(pluginRoot, 'renderer', 'src');
  const legacyCssPath = join(pluginRoot, 'renderer', 'theme.css');
  const legacyUiPath = join(pluginRoot, 'renderer', 'ui.js');

  let cachedSharedCssStamp = '';
  let cachedHostCssStamp = '';
  let cachedWidgetCssStamp = '';
  let cachedSharedCss = '';
  let cachedHubHostCss = '';
  let cachedHostCss = '';
  let cachedWidgetCss = '';
  let cachedCss = '';

  let cachedUiStamp = '';
  let cachedUi = '';

  let cachedI18nStamp = '';
  let cachedI18n = '';

  let legacyCssStamp = '';
  let legacyUiStamp = '';

  return function getAssets() {
    const useModularCss = existsSync(stylesDir);
    const useModularJs = existsSync(srcDir);

    let cssChanged = false;
    let uiChanged = false;
    let i18nChanged = false;

    if (useModularCss) {
      const sharedStamp = computeGroupStamp(stylesDir, SHARED_STYLE_FILES);
      const hostStamp = computeGroupStamp(stylesDir, HOST_STYLE_FILES);
      const widgetStamp = computeGroupStamp(stylesDir, WIDGET_STYLE_FILES);
      const sharedUpdated = sharedStamp !== cachedSharedCssStamp;
      const hostUpdated = hostStamp !== cachedHostCssStamp;
      const widgetUpdated = widgetStamp !== cachedWidgetCssStamp;

      if (sharedUpdated) {
        cachedSharedCss = readGroupJoined(stylesDir, SHARED_STYLE_FILES);
        cachedSharedCssStamp = sharedStamp;
      }
      if (hostUpdated) {
        cachedHubHostCss = readGroupJoined(stylesDir, HOST_STYLE_FILES);
        cachedHostCssStamp = hostStamp;
      }
      if (sharedUpdated || hostUpdated) {
        const parts = [cachedSharedCss, cachedHubHostCss].filter(t => t && t.trim());
        cachedHostCss = cachedHubHostCss.trim() ? parts.join('\n') : '';
      }
      if (widgetUpdated) {
        cachedWidgetCss = readGroupJoined(stylesDir, WIDGET_STYLE_FILES);
        cachedWidgetCssStamp = widgetStamp;
      }
      if (sharedUpdated || hostUpdated || widgetUpdated) {
        cachedCss = (cachedHubHostCss.trim() && cachedWidgetCss.trim())
          ? `${cachedHubHostCss}\n\n${WIDGET_SPLIT_MARKER}\n\n${cachedWidgetCss}`
          : '';
        cssChanged = true;
      }
    } else {
      const res = readLegacyFile(legacyCssPath, cachedCss, legacyCssStamp);
      if (res.changed) {
        cachedCss = res.text;
        legacyCssStamp = res.stamp;
        const splitIdx = cachedCss.indexOf(WIDGET_SPLIT_MARKER);
        cachedHostCss = splitIdx >= 0 ? cachedCss.slice(0, splitIdx) : cachedCss;
        cssChanged = true;
      }
    }

    if (useModularJs) {
      const uiStamp = computeGroupStamp(srcDir, UI_SCRIPT_FILES);
      if (uiStamp !== cachedUiStamp) {
        const joinedUi = readGroupJoined(srcDir, UI_SCRIPT_FILES);
        cachedUi = joinedUi.trim() ? `(() => {\n${joinedUi}\n})();\n` : '';
        cachedUiStamp = uiStamp;
        uiChanged = true;
      }

      const i18nStamp = computeGroupStamp(srcDir, I18N_SCRIPT_FILES);
      if (i18nStamp !== cachedI18nStamp) {
        const joinedI18n = readGroupJoined(srcDir, I18N_SCRIPT_FILES);
        cachedI18n = joinedI18n.trim() ? `(() => {\n${joinedI18n}\n})();\n` : '';
        cachedI18nStamp = i18nStamp;
        i18nChanged = true;
      }
    } else {
      const res = readLegacyFile(legacyUiPath, cachedUi, legacyUiStamp);
      if (res.changed) {
        cachedUi = res.text;
        legacyUiStamp = res.stamp;
        cachedI18n = sliceI18nLegacy(cachedUi);
        uiChanged = true;
        i18nChanged = true;
      }
    }

    return {
      css: cachedCss,
      hostCss: cachedHostCss,
      ui: cachedUi,
      i18n: cachedI18n,
      cssChanged,
      uiChanged,
      i18nChanged
    };
  };
}

export function createMergeEditorLoader(pluginRoot) {
  const bundlePath = join(pluginRoot, 'renderer', 'vendor', 'merge-editor.js');
  let cachedStamp = '';
  let cachedCode = '';

  return function getMergeEditorBundle() {
    if (!existsSync(bundlePath)) {
      return { code: '', stamp: '' };
    }
    let stamp = '';
    try {
      const st = statSync(bundlePath);
      stamp = `${st.mtimeMs}:${st.size}`;
    } catch {
      return { code: '', stamp: '' };
    }
    if (stamp && stamp === cachedStamp && cachedCode) {
      return { code: cachedCode, stamp };
    }
    cachedCode = readFileSync(bundlePath, 'utf8');
    cachedStamp = stamp;
    return { code: cachedCode, stamp };
  };
}
