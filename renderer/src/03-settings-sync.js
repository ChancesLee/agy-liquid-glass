  // ---------------------------------------------------------------------------
  // CSS & Settings Sync
  // ---------------------------------------------------------------------------
  function resolveColorMode() {
    const mode = state.settings.themeMode;
    if (mode === 'cozy-dark') return 'dark';
    if (CARTOON_THEME_MODES.has(mode)) return 'white';
    if (mode === 'glass' || mode === 'white') return 'white';
    if (mode === 'onyx') return 'dark';
    if (mode === 'light' || mode === 'dark') return mode;
    const isHostDark = document.documentElement.classList.contains('dark')
      || document.body?.classList?.contains('dark')
      || document.body?.classList?.contains('theme-dark');
    return isHostDark ? 'dark' : 'white';
  }

  function upsertStyleTag(id, cssText, enabled) {
    let style = document.getElementById(id);
    if (!enabled || !cssText) {
      style?.remove();
      return false;
    }
    if (!style) {
      const styleHost = document.head || document.documentElement;
      if (!styleHost) return false;
      style = document.createElement('style');
      style.id = id;
      styleHost.append(style);
    }
    if (style.textContent !== cssText) style.textContent = cssText;
    return true;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SVG_LENS_ID = 'aglg-svg-lens-defs';
  const SVG_LENS_VERSION = '2';
  const glassLensMapCache = new Map();
  const GLASS_LENS_SPECS = [
    { id: 'aglg-lens-composer', w: 480, h: 112, radius: 22, bezel: 22, refDim: 520 },
    { id: 'aglg-lens-popover', w: 280, h: 240, radius: 18, bezel: 20, refDim: 300 },
    { id: 'aglg-lens-dialog', w: 520, h: 380, radius: 24, bezel: 24, refDim: 860 },
    { id: 'aglg-lens-pill', w: 180, h: 40, radius: 20, bezel: 13, refDim: 160 }
  ];

  function createSvgNode(tag, attrs, ...children) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    for (const child of children) {
      if (child) node.append(child);
    }
    return node;
  }

  function buildGlassDisplacementMap(w, h, radius, bezel) {
    const key = `v2:${w}x${h}:${radius}:${bezel}`;
    if (glassLensMapCache.has(key)) return glassLensMapCache.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const hw = w * 0.5;
    const hh = h * 0.5;
    const r = Math.min(radius, hw - 1, hh - 1);
    const bx = hw - r;
    const by = hh - r;
    for (let y = 0; y < h; y++) {
      const py = y + 0.5 - hh;
      const ay = Math.abs(py) - by;
      const sy = py >= 0 ? 1 : -1;
      for (let x = 0; x < w; x++) {
        const px = x + 0.5 - hw;
        const ax = Math.abs(px) - bx;
        const sx = px >= 0 ? 1 : -1;
        const qx = Math.max(ax, 0);
        const qy = Math.max(ay, 0);
        const len = Math.hypot(qx, qy);
        const sd = len + Math.min(Math.max(ax, ay), 0) - r;
        const d = -sd;
        let nx = 0;
        let ny = 0;
        if (d >= 0 && d < bezel) {
          if (len > 1e-4) {
            nx = (qx * sx) / len;
            ny = (qy * sy) / len;
          } else if (ax >= ay) {
            nx = sx;
          } else {
            ny = sy;
          }
          const edgeIn = Math.min(1, d / 3);
          const smoothIn = edgeIn * edgeIn * (3 - 2 * edgeIn);
          const t = d / bezel;
          const mag = smoothIn * Math.pow(1 - t, 2.0);
          nx *= mag;
          ny *= mag;
        }
        const idx = (y * w + x) * 4;
        data[idx] = Math.max(0, Math.min(255, Math.round(128 - nx * 127)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 - ny * 127)));
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const url = canvas.toDataURL('image/png');
    glassLensMapCache.set(key, url);
    return url;
  }

  function buildLensFilterElement(spec, scale, dispRatio) {
    const mapUrl = buildGlassDisplacementMap(spec.w, spec.h, spec.radius, spec.bezel);
    const refDim = spec.refDim || 500;
    const norm = scale / refDim;
    const sR = (norm * (1 + dispRatio)).toFixed(5);
    const sG = norm.toFixed(5);
    const sB = Math.max(0, norm * (1 - dispRatio)).toFixed(5);
    return createSvgNode('filter', {
      id: spec.id,
      'color-interpolation-filters': 'sRGB',
      filterUnits: 'objectBoundingBox',
      primitiveUnits: 'objectBoundingBox',
      x: '0%',
      y: '0%',
      width: '100%',
      height: '100%'
    },
      createSvgNode('feFlood', { 'flood-color': 'rgb(128,128,128)', 'flood-opacity': '1', x: '0', y: '0', width: '1', height: '1', result: 'neutral' }),
      createSvgNode('feImage', { href: mapUrl, x: '0', y: '0', width: '1', height: '1', preserveAspectRatio: 'none', result: 'dispRaw' }),
      createSvgNode('feComposite', { in: 'dispRaw', in2: 'neutral', operator: 'over', result: 'dispMap' }),
      createSvgNode('feDisplacementMap', { in: 'SourceGraphic', in2: 'dispMap', scale: sR, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dR', 'data-aglg-ch': 'r', 'data-aglg-ref': String(refDim) }),
      createSvgNode('feColorMatrix', { in: 'dR', type: 'matrix', values: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0', result: 'cR' }),
      createSvgNode('feDisplacementMap', { in: 'SourceGraphic', in2: 'dispMap', scale: sG, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dG', 'data-aglg-ch': 'g', 'data-aglg-ref': String(refDim) }),
      createSvgNode('feColorMatrix', { in: 'dG', type: 'matrix', values: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0', result: 'cG' }),
      createSvgNode('feDisplacementMap', { in: 'SourceGraphic', in2: 'dispMap', scale: sB, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dB', 'data-aglg-ch': 'b', 'data-aglg-ref': String(refDim) }),
      createSvgNode('feColorMatrix', { in: 'dB', type: 'matrix', values: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0', result: 'cB' }),
      createSvgNode('feComposite', { in: 'cR', in2: 'cG', operator: 'arithmetic', k1: '0', k2: '1', k3: '1', k4: '0', result: 'rg' }),
      createSvgNode('feComposite', { in: 'rg', in2: 'cB', operator: 'arithmetic', k1: '0', k2: '1', k3: '1', k4: '0', result: 'rgbOut' })
    );
  }

  function syncSvgLensDefs(enabled) {
    let svg = document.getElementById(SVG_LENS_ID);
    if (!enabled || state.disposed) {
      svg?.remove();
      document.documentElement.style.removeProperty('--aglg-refract-blur');
      return;
    }
    const opt = sanitizeGlassOptics(state.settings);
    const scale = opt.glassRefraction;
    const dispRatio = opt.glassDispersion / 100;
    document.documentElement.style.setProperty('--aglg-refract-blur', `${opt.glassBlur}px`);

    if (svg && svg.dataset.aglgLensVer !== SVG_LENS_VERSION) {
      svg.remove();
      svg = null;
    }

    if (!svg) {
      const host = document.body || document.documentElement;
      if (!host) return;
      const defs = createSvgNode('defs', null, ...GLASS_LENS_SPECS.map(spec => buildLensFilterElement(spec, scale, dispRatio)));
      svg = createSvgNode('svg', {
        id: SVG_LENS_ID,
        'data-aglg-lens-ver': SVG_LENS_VERSION,
        width: '0',
        height: '0',
        'aria-hidden': 'true',
        style: 'position:fixed;left:-9999px;top:-9999px;pointer-events:none;'
      }, defs);
      host.append(svg);
      return;
    }

    for (const dispEl of svg.querySelectorAll('[data-aglg-ch]')) {
      const ch = dispEl.getAttribute('data-aglg-ch');
      const refDim = Number(dispEl.getAttribute('data-aglg-ref')) || 500;
      const norm = scale / refDim;
      const nextScale = (ch === 'r'
        ? norm * (1 + dispRatio)
        : (ch === 'b' ? Math.max(0, norm * (1 - dispRatio)) : norm)).toFixed(5);
      if (dispEl.getAttribute('scale') !== nextScale) dispEl.setAttribute('scale', nextScale);
    }
  }

  function hasActiveWidgetStyles() {
    const style = document.getElementById(WIDGET_STYLE_ID);
    return Boolean(style && style.textContent && style.textContent.trim().length > 0);
  }

  function isPluginUiActive() {
    return Boolean(!state.disposed && state.settings.enabled && hasActiveWidgetStyles());
  }

  function teardownMountedUi() {
    if (typeof closePopover === 'function') closePopover(true);
    if (typeof closeDropdown === 'function') closeDropdown(true);
    if (typeof closeImageGallery === 'function') closeImageGallery(true);
    if (typeof closeFileMenu === 'function') closeFileMenu(true);
    if (typeof closeFallbackDrawer === 'function') closeFallbackDrawer(true);
    if (typeof closeGitMergeModal === 'function') closeGitMergeModal(true);
    if (typeof closeDashboard === 'function') closeDashboard(true);
    if (typeof clearToastState === 'function') clearToastState(true);
    else {
      if (state.toastTimer) {
        clearTimeout(state.toastTimer);
        state.toastTimer = null;
      }
      if (state.toastCloseTimer) {
        clearTimeout(state.toastCloseTimer);
        state.toastCloseTimer = null;
      }
      state.toastEl?.remove();
      state.toastEl = null;
      state.toastHostEl?.remove();
      state.toastHostEl = null;
    }

    for (const node of document.querySelectorAll('[data-aglg-root="composer"]')) {
      if (node.__aglgPendingTimer) {
        clearTimeout(node.__aglgPendingTimer);
        node.__aglgPendingTimer = null;
      }
      node.remove();
    }
    if (typeof removeBranchBars === 'function') removeBranchBars();
    else for (const node of document.querySelectorAll('[data-aglg-root="branch-bar"]')) node.remove();
    if (typeof removeDraftTrays === 'function') removeDraftTrays();
    else for (const node of document.querySelectorAll('[data-aglg-root="draft-tray"], [data-aglg-root="draft-popover"]')) node.remove();
    state.gitBranchCache.clear();
    for (const node of document.querySelectorAll('[data-aglg-mounted]')) delete node.dataset.aglgMounted;

    for (const node of document.querySelectorAll('[data-aglg-root="sidebar-nav"]')) node.remove();
    state.navBtnEl = null;

    if (typeof sidebarResizeObserver !== 'undefined' && sidebarResizeObserver) {
      sidebarResizeObserver.disconnect();
      sidebarResizeObserver = null;
      observedSidebarEl = null;
    }
    if (typeof sidebarScrollCleanup === 'function') {
      sidebarScrollCleanup();
      sidebarScrollCleanup = null;
      sidebarScrollSync = null;
      observedSidebarScroller = null;
    }
    if (typeof clearSidebarScrollbarSuppression === 'function') {
      clearSidebarScrollbarSuppression();
    }
    for (const node of document.querySelectorAll('[data-aglg-pane-surface]')) {
      delete node.dataset.aglgPaneSurface;
    }
    for (const scroller of document.querySelectorAll('[data-aglg-scrolled]')) {
      delete scroller.dataset.aglgScrolled;
    }
    for (const node of document.querySelectorAll('[data-aglg-clip-anim]')) {
      delete node.dataset.aglgClipAnim;
      node.style.removeProperty('--aglg-clip-start');
      node.style.removeProperty('--aglg-clip-end');
    }
    for (const node of document.querySelectorAll('[data-aglg-sticky-push]')) {
      delete node.dataset.aglgStickyPush;
      node.style.removeProperty('--aglg-push-start');
      node.style.removeProperty('--aglg-push-end');
      node.style.removeProperty('--aglg-push-dist');
    }

    for (const slot of document.querySelectorAll('[data-aglg-root="orb-chat"], [data-aglg-root="orb-sidebar"], [data-aglg-root="orb-project"], [data-aglg-root="orb-step"], [data-aglg-root="unread-project"]')) {
      for (const canvas of slot.querySelectorAll('canvas')) {
        canvas.__aglgOrbHandle?.destroy?.();
      }
      slot.remove();
    }
    if (typeof orbRaf !== 'undefined' && orbRaf) {
      cancelAnimationFrame(orbRaf);
      orbRaf = 0;
    }
    if (typeof orbScratchPool !== 'undefined') orbScratchPool.clear();
    for (const host of document.querySelectorAll('[data-aglg-orb-replaced]')) delete host.dataset.aglgOrbReplaced;
    for (const host of document.querySelectorAll('[data-aglg-orb-hidden]')) delete host.dataset.aglgOrbHidden;
    for (const host of document.querySelectorAll('[data-aglg-step-orb]')) delete host.dataset.aglgStepOrb;
    for (const host of document.querySelectorAll('[data-aglg-project-running]')) delete host.dataset.aglgProjectRunning;
    for (const host of document.querySelectorAll('[data-aglg-project-unread]')) delete host.dataset.aglgProjectUnread;
    if (typeof clearProcessTimelineAttrs === 'function') {
      clearProcessTimelineAttrs();
    } else {
      for (const node of document.querySelectorAll('[data-aglg-timeline-row]')) delete node.dataset.aglgTimelineRow;
      for (const node of document.querySelectorAll('[data-aglg-timeline-link]')) {
        delete node.dataset.aglgTimelineLink;
        node.style.removeProperty('--aglg-timeline-gap');
      }
      for (const node of document.querySelectorAll('[data-aglg-timeline-joined]')) delete node.dataset.aglgTimelineJoined;
    }

    if (typeof disposeSmoothStreaming === 'function') disposeSmoothStreaming();

    if (typeof caretEntries !== 'undefined') {
      for (const entry of caretEntries.values()) entry.cleanup?.();
      caretEntries.clear();
    }

    if (typeof cleanupSettingsEnhancements === 'function') cleanupSettingsEnhancements();
    if (typeof teardownUpdaterProgress === 'function') teardownUpdaterProgress();

    if (typeof closeImageGallery === 'function') closeImageGallery(true);
    delete document.documentElement.dataset.aglgGalleryOpen;
    if (typeof cancelSidePanelFilePreviewRaf === 'function') cancelSidePanelFilePreviewRaf();
    for (const node of document.querySelectorAll('[data-aglg-root="office-preview"]')) node.remove();
    for (const node of document.querySelectorAll('[data-aglg-root="att-ref-btn"]')) node.remove();
    for (const node of document.querySelectorAll('.aglg-logo-ripple-ring')) node.remove();
    for (const node of document.querySelectorAll('[data-aglg-welcome-logo]')) delete node.dataset.aglgWelcomeLogo;
    for (const node of document.querySelectorAll('[data-aglg-swelling]')) delete node.dataset.aglgSwelling;
    for (const node of document.querySelectorAll('[data-aglg-preview-replaced]')) delete node.dataset.aglgPreviewReplaced;
    for (const node of document.querySelectorAll('[data-aglg-file-clickable]')) delete node.dataset.aglgFileClickable;
    for (const node of document.querySelectorAll('[data-aglg-fork-banner]')) {
      delete node.dataset.aglgForkBanner;
      if (node.dataset.aglgForkAutoTitle === '1') {
        delete node.dataset.aglgForkAutoTitle;
        node.removeAttribute('title');
      }
    }

    for (const node of document.querySelectorAll('[data-aglg-bubble-animated]')) {
      delete node.dataset.aglgBubbleAnimated;
    }
    for (const node of document.querySelectorAll('[data-aglg-live-turn]')) {
      delete node.dataset.aglgLiveTurn;
    }

    state.sidePanelBusyUntil = 0;
    state.uiTransitionUntil = 0;
    state.transitionKind = '';
    state.transitionStartedAt = 0;
    state.transitionLastMainMutAt = 0;
    state.transitionQuietFrames = 0;
    if (state.transitionSettleRaf) {
      cancelAnimationFrame(state.transitionSettleRaf);
      state.transitionSettleRaf = 0;
    }
    if (state.uiTransitionTimer) {
      clearTimeout(state.uiTransitionTimer);
      state.uiTransitionTimer = null;
    }
    delete document.documentElement.dataset.aglgTransitioning;
    if (typeof cancelIdleMountQueue === 'function') cancelIdleMountQueue();

    globalThis.__aglgI18n?.setEnabled?.(false);

    delete document.documentElement.dataset.aglgGlass;
    delete document.documentElement.dataset.aglgLayout;
    delete document.documentElement.dataset.aglgSmoothStream;
    delete document.documentElement.dataset.aglgStreamStyle;
    delete document.documentElement.dataset.aglgStreamSkipCode;
    delete document.documentElement.dataset.aglgStreamBurst;
    delete document.documentElement.dataset.aglgStreaming;
    delete document.documentElement.dataset.aglgScrolling;
    delete document.documentElement.dataset.aglgFilterRelief;
    delete document.documentElement.dataset.aglgConvSwitchStyle;
    delete document.documentElement.dataset.aglgColorMode;
    delete document.documentElement.dataset.aglgDarkTone;
    delete document.documentElement.dataset.aglgCartoon;
    delete document.documentElement.dataset.aglgUiStyle;
    delete document.documentElement.dataset.aglgGlassStyle;
    delete document.documentElement.dataset.aglgSpecular;
    delete document.documentElement.dataset.aglgHidden;
    delete document.documentElement.dataset.aglgDashboard;
    delete document.documentElement.dataset.aglgOrbsChat;
    delete document.documentElement.dataset.aglgOrbsSidebar;
    document.documentElement.style.removeProperty('--aglg-glass-scale');
    document.documentElement.style.removeProperty('--aglg-refract-blur');
    document.documentElement.style.removeProperty('--aglg-stream-speed');
    document.getElementById(SVG_LENS_ID)?.remove();
  }

  function syncSettingsUiAfterChange() {
    if (state.dashboardOpen && state.activeTab === 'settings') {
      if (typeof syncSettingsTabControls === 'function' && syncSettingsTabControls()) return;
      renderDashboardViewportOnly();
    }
  }

  function persistSettingsPatch(patch, { onSettled } = {}) {
    const keys = Object.keys(patch || {});
    const seq = ++state.settingsMutationSeq;
    for (const k of keys) state.pendingSettingKeys.set(k, seq);
    return callHost('settings.set', patch)
      .then(next => {
        for (const k of keys) {
          if (state.pendingSettingKeys.get(k) === seq) state.pendingSettingKeys.delete(k);
        }
        if (next && !state.disposed) globalThis.__aglgApplySettings(next);
        onSettled?.(next, null);
        return next;
      })
      .catch(err => {
        for (const k of keys) {
          if (state.pendingSettingKeys.get(k) === seq) state.pendingSettingKeys.delete(k);
        }
        void callHost('settings.get')
          .then(s => {
            if (s && !state.disposed) globalThis.__aglgApplySettings(s);
          })
          .catch(() => {});
        onSettled?.(null, err);
        return null;
      });
  }

  function syncStyleTags() {
    if (state.disposed) return;
    const wasActive = hasActiveWidgetStyles();
    const raw = String(state.lastRawCss || '');
    const splitIdx = raw.indexOf(WIDGET_SPLIT_MARKER);
    const hostCss = splitIdx >= 0 ? raw.slice(0, splitIdx) : raw;
    const widgetsCss = splitIdx >= 0 ? raw.slice(splitIdx) : '';
    const hasWidgetsCss = Boolean(splitIdx >= 0 && widgetsCss.slice(WIDGET_SPLIT_MARKER.length).trim());

    const pluginEnabled = Boolean(state.settings.enabled);
    const active = Boolean(pluginEnabled && hasWidgetsCss);
    const glassOn = Boolean(active && hostCss.trim());
    const layoutOn = Boolean(active && state.settings.layoutRefinementEnabled);
    const smoothStreamOn = Boolean(active && state.settings.smoothStreamingEnabled);

    upsertStyleTag(STYLE_ID, hostCss, glassOn);
    upsertStyleTag(WIDGET_STYLE_ID, widgetsCss, active);

    if (!active) {
      teardownMountedUi();
      return;
    }

    const colorMode = resolveColorMode();
    const cartoonTheme = CARTOON_THEME_MODES.has(state.settings.themeMode) ? state.settings.themeMode : '';
    const darkTone = (!cartoonTheme && state.settings.themeMode === 'onyx') ? 'onyx' : '';
    const glassStyle = (!cartoonTheme && state.settings.themeMode === 'glass') ? 'refract' : '';

    document.documentElement.dataset.aglgGlass = glassOn ? 'on' : 'off';
    if (typeof syncSidebarScrollbarSuppression === 'function') {
      syncSidebarScrollbarSuppression();
    }
    document.documentElement.dataset.aglgLayout = layoutOn ? 'on' : 'off';
    document.documentElement.dataset.aglgSmoothStream = smoothStreamOn ? 'on' : 'off';
    document.documentElement.dataset.aglgStreamStyle = state.settings.smoothStreamingStyle || 'liquid';
    document.documentElement.dataset.aglgStreamSkipCode = state.settings.smoothStreamingSkipCodeAnim !== false ? 'on' : 'off';
    document.documentElement.dataset.aglgFilterRelief = state.settings.motionFilterRelief !== false ? 'on' : 'off';
    document.documentElement.dataset.aglgConvSwitchStyle = state.settings.convSwitchStyle || 'fade';
    const streamSpeed = Math.min(2, Math.max(0.5, Number(state.settings.smoothStreamingSpeed) || 0.8));
    document.documentElement.style.setProperty('--aglg-stream-speed', String(streamSpeed));
    document.documentElement.dataset.aglgColorMode = colorMode;
    if (darkTone) {
      document.documentElement.dataset.aglgDarkTone = darkTone;
    } else {
      delete document.documentElement.dataset.aglgDarkTone;
    }
    if (cartoonTheme) {
      document.documentElement.dataset.aglgCartoon = cartoonTheme;
    } else {
      delete document.documentElement.dataset.aglgCartoon;
    }
    const uiStyle = cartoonTheme ? 'cartoon' : (state.settings.uiStyle === 'flat' ? 'flat' : 'default');
    document.documentElement.dataset.aglgUiStyle = uiStyle;
    if (glassStyle) {
      document.documentElement.dataset.aglgGlassStyle = glassStyle;
    } else {
      delete document.documentElement.dataset.aglgGlassStyle;
    }
    document.documentElement.dataset.aglgSpecular = state.settings.glassSpecular !== false ? 'on' : 'off';
    syncSvgLensDefs(Boolean(glassOn && !cartoonTheme && glassStyle === 'refract'));

    const scale = Math.max(0.5, Math.min(1.3, (Number(state.settings.backdropIntensity) || 130) / 100));
    document.documentElement.style.setProperty('--aglg-glass-scale', String(scale));
    if (typeof refreshAllOrbThemes === 'function') refreshAllOrbThemes();
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
    syncI18nState();
    if (!wasActive && typeof scheduleMount === 'function') scheduleMount();
  }

  function setThemeMode(mode) {
    const normalized = mode === 'white' ? 'glass' : mode;
    const clean = VALID_THEME_MODES.has(normalized) ? normalized : 'onyx';
    const needsFallback = clean === 'glass' || clean === 'onyx' || CARTOON_THEME_MODES.has(clean);
    if (needsFallback) {
      state.awaitingThemePersist = clean;
    } else {
      state.awaitingThemePersist = '';
      state.staleSidecarThemeFallback = '';
    }
    state.settings.themeMode = clean;
    try { localStorage.setItem(THEME_STORAGE_KEY, clean); } catch {}
    syncStyleTags();
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ themeMode: clean }, {
      onSettled: (next, err) => {
        if (state.awaitingThemePersist === clean) {
          state.awaitingThemePersist = '';
        }
        if (err) {
          if (typeof showToast === 'function') {
            showToast(`切换主题失败：${err?.message || '后台通信异常'}`, true);
          }
          return;
        }
        if (!needsFallback) return;
        if (next && next.themeMode === clean) {
          state.staleSidecarThemeFallback = '';
          return;
        }
        if (next && next.themeMode !== clean) {
          state.staleSidecarThemeFallback = clean;
          state.settings.themeMode = clean;
          try { localStorage.setItem(THEME_STORAGE_KEY, clean); } catch {}
          syncStyleTags();
          syncSettingsUiAfterChange();
          if (typeof showToast === 'function') {
            const label = CARTOON_THEME_LABELS[clean] || (clean === 'onyx' ? '黑金' : '玻璃');
            showToast(`已临时应用${label}主题（后台服务尚未重启，重启 Antigravity 后可持久保存）`);
          }
        }
      }
    });
  }

  function setUiStyle(style) {
    const clean = style === 'flat' ? 'flat' : 'default';
    state.settings.uiStyle = clean;
    try { localStorage.setItem(UI_STYLE_STORAGE_KEY, clean); } catch {}
    syncStyleTags();
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ uiStyle: clean });
  }

  function setGlassOptics(patch = {}, { commit = true } = {}) {
    const cleanPatch = {};
    const sanitized = sanitizeGlassOptics({ ...state.settings, ...patch });
    if ('glassRefraction' in patch) cleanPatch.glassRefraction = sanitized.glassRefraction;
    if ('glassDispersion' in patch) cleanPatch.glassDispersion = sanitized.glassDispersion;
    if ('glassBlur' in patch) cleanPatch.glassBlur = sanitized.glassBlur;
    if ('glassSpecular' in patch) cleanPatch.glassSpecular = sanitized.glassSpecular;
    if (Object.keys(cleanPatch).length === 0) return null;

    Object.assign(state.settings, cleanPatch);
    writeStoredGlassOptics(state.settings);
    document.documentElement.dataset.aglgSpecular = state.settings.glassSpecular !== false ? 'on' : 'off';
    syncSvgLensDefs(Boolean(
      document.documentElement.dataset.aglgGlass === 'on'
      && document.documentElement.dataset.aglgGlassStyle === 'refract'
    ));
    if (!commit) return null;
    syncSettingsUiAfterChange();
    return persistSettingsPatch(cleanPatch);
  }

  function setSendBubbleStyle(style) {
    const clean = VALID_SEND_BUBBLE_STYLES.has(style) ? style : 'glass';
    state.settings.sendBubbleStyle = clean;
    writeStoredSendBubbleStyle(clean);
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ sendBubbleStyle: clean });
  }

  function setOrbsSettings(patch) {
    Object.assign(state.settings, patch);
    if (patch.orbsMode && patch.orbsMode !== 'auto' && VALID_ORB_STATES.has(patch.orbsMode)) {
      state.orbPreviewState = patch.orbsMode;
    }
    writeStoredOrbsSettings(state.settings);
    mountThinkingOrbs();
    syncSettingsUiAfterChange();
    return persistSettingsPatch(patch);
  }

  function syncI18nState() {
    if (state.disposed) return;
    const want = Boolean(isPluginUiActive() && state.settings.localizeHostUi);
    globalThis.__aglgI18n?.setEnabled?.(want);
  }

  function setLocalizeHostUi(enabled) {
    const clean = Boolean(enabled);
    state.settings.localizeHostUi = clean;
    writeStoredLocalizeHostUi(clean);
    syncI18nState();
    if (typeof mountSettingsEnhancements === 'function') mountSettingsEnhancements();
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ localizeHostUi: clean });
  }

  function setLayoutRefinement(enabled) {
    const clean = Boolean(enabled);
    state.settings.layoutRefinementEnabled = clean;
    writeStoredLayoutRefinement(clean);
    syncStyleTags();
    if (typeof mountSettingsEnhancements === 'function') mountSettingsEnhancements();
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ layoutRefinementEnabled: clean });
  }

  function setSmoothStreaming(enabled) {
    const clean = Boolean(enabled);
    state.settings.smoothStreamingEnabled = clean;
    writeStoredSmoothStreaming(clean);
    syncStyleTags();
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ smoothStreamingEnabled: clean });
  }

  function setSmoothStreamingConfig(patch = {}, { commit = true } = {}) {
    const cleanPatch = {};
    const sanitized = sanitizeSmoothStreamingConfig({ ...state.settings, ...patch });
    if ('smoothStreamingStyle' in patch) cleanPatch.smoothStreamingStyle = sanitized.smoothStreamingStyle;
    if ('smoothStreamingSpeed' in patch) cleanPatch.smoothStreamingSpeed = sanitized.smoothStreamingSpeed;
    if ('smoothStreamingSkipCodeAnim' in patch) cleanPatch.smoothStreamingSkipCodeAnim = sanitized.smoothStreamingSkipCodeAnim;
    if (Object.keys(cleanPatch).length === 0) return null;

    Object.assign(state.settings, cleanPatch);
    writeStoredSmoothStreamingConfig(state.settings);
    document.documentElement.dataset.aglgStreamStyle = state.settings.smoothStreamingStyle || 'liquid';
    document.documentElement.dataset.aglgStreamSkipCode = state.settings.smoothStreamingSkipCodeAnim !== false ? 'on' : 'off';
    const nextSpeed = Math.min(2, Math.max(0.5, Number(state.settings.smoothStreamingSpeed) || 0.8));
    document.documentElement.style.setProperty('--aglg-stream-speed', String(nextSpeed));
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
    if (!commit) return null;
    syncSettingsUiAfterChange();
    return persistSettingsPatch(cleanPatch);
  }

  function setConvSwitchStyle(style) {
    const clean = VALID_CONV_SWITCH_STYLES.has(style) ? style : 'fade';
    state.settings.convSwitchStyle = clean;
    writeStoredConvSwitchStyle(clean);
    document.documentElement.dataset.aglgConvSwitchStyle = clean;
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ convSwitchStyle: clean });
  }

  function setMotionFilterRelief(enabled) {
    const clean = Boolean(enabled);
    state.settings.motionFilterRelief = clean;
    writeStoredMotionFilterRelief(clean);
    document.documentElement.dataset.aglgFilterRelief = clean ? 'on' : 'off';
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ motionFilterRelief: clean });
  }

  function setMacAutoRelaunch(enabled) {
    const clean = Boolean(enabled);
    state.settings.macAutoRelaunch = clean;
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ macAutoRelaunch: clean });
  }

  function setGlassThemeEnabled(enabled) {
    const clean = Boolean(enabled);
    state.settings.glassThemeEnabled = clean;
    syncStyleTags();
    if (typeof mountSmoothCarets === 'function') mountSmoothCarets();
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ glassThemeEnabled: clean });
  }

  function setComposerTelemetrySettings(patch) {
    Object.assign(state.settings, patch);
    if ('showQuotaPill' in patch) {
      writeStoredShowQuotaPill(patch.showQuotaPill !== false);
    }
    if (typeof mountComposerCapsules === 'function') mountComposerCapsules();
    syncSettingsUiAfterChange();
    return persistSettingsPatch(patch);
  }

  function setCurrency(currency) {
    const clean = currency === 'CNY' ? 'CNY' : 'USD';
    state.settings.currency = clean;
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ currency: clean }, {
      onSettled: () => {
        if (state.dashboardOpen && typeof loadDashboardData === 'function') {
          void loadDashboardData();
        }
      }
    });
  }

  function setBackdropIntensity(val, { commit = false } = {}) {
    const clamped = Math.max(50, Math.min(130, Math.round(Number(val) || 130)));
    state.settings.backdropIntensity = clamped;
    const scale = Math.max(0.5, Math.min(1.3, clamped / 100));
    document.documentElement.style.setProperty('--aglg-glass-scale', String(scale));
    if (commit) return persistSettingsPatch({ backdropIntensity: clamped });
    return null;
  }

  globalThis.__aglgApplyCss = (css, themeEnabled = true, intensity = 130) => {
    if (state.disposed) return;
    state.lastHeartbeatTs = Date.now();
    state.missedHeartbeats = 0;
    state.lastRawCss = String(css || '');
    let settingsChanged = false;
    if (state.settings.enabled && !state.pendingSettingKeys.has('glassThemeEnabled')) {
      const nextGlass = Boolean(themeEnabled);
      if (state.settings.glassThemeEnabled !== nextGlass) {
        state.settings.glassThemeEnabled = nextGlass;
        settingsChanged = true;
      }
    }
    if (intensity !== undefined && intensity !== null && !state.pendingSettingKeys.has('backdropIntensity')) {
      const parsed = Number(intensity);
      if (Number.isFinite(parsed) && state.settings.backdropIntensity !== parsed) {
        state.settings.backdropIntensity = parsed;
        settingsChanged = true;
      }
    }
    syncStyleTags();
    if (settingsChanged) {
      if (typeof mountSmoothCarets === 'function') mountSmoothCarets();
      syncSettingsUiAfterChange();
    }
  };

  function areSettingsEqual(a, b) {
    if (!a || !b) return false;
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    for (const k of keys) {
      if (k === 'customPricing') {
        if (JSON.stringify(a.customPricing || {}) !== JSON.stringify(b.customPricing || {})) return false;
      } else if (a[k] !== b[k]) {
        return false;
      }
    }
    return true;
  }

  globalThis.__aglgApplySettings = nextSettings => {
    if (state.disposed || !nextSettings) return;
    state.lastHeartbeatTs = Date.now();
    state.missedHeartbeats = 0;
    const prevSettings = state.settings;
    const prevThemeMode = prevSettings.themeMode;
    const prevUiStyle = prevSettings.uiStyle;
    const prevLayoutRefinement = prevSettings.layoutRefinementEnabled;
    const prevSmoothStreaming = prevSettings.smoothStreamingEnabled;
    const prevStreamConfig = sanitizeSmoothStreamingConfig(prevSettings);
    const prevSendBubbleStyle = VALID_SEND_BUBBLE_STYLES.has(prevSettings.sendBubbleStyle)
      ? prevSettings.sendBubbleStyle
      : readStoredSendBubbleStyle();
    const prevConvSwitchStyle = VALID_CONV_SWITCH_STYLES.has(prevSettings.convSwitchStyle)
      ? prevSettings.convSwitchStyle
      : readStoredConvSwitchStyle();
    const prevMotionFilterRelief = prevSettings.motionFilterRelief !== false;
    const prevLocalizeHostUi = prevSettings.localizeHostUi;
    const prevMacAutoRelaunch = prevSettings.macAutoRelaunch;
    const prevShowQuotaPill = prevSettings.showQuotaPill;
    const prevOrbs = {
      orbsEnabled: prevSettings.orbsEnabled,
      orbsChatEnabled: prevSettings.orbsChatEnabled,
      orbsSidebarEnabled: prevSettings.orbsSidebarEnabled,
      orbsMode: prevSettings.orbsMode
    };
    const prevGlassOptics = sanitizeGlassOptics(prevSettings);
    const merged = { ...prevSettings, ...nextSettings };
    if (!nextSettings.themeMode) {
      merged.themeMode = prevThemeMode || readStoredThemeMode();
    }
    if (!nextSettings.uiStyle) {
      merged.uiStyle = prevUiStyle || readStoredUiStyle();
    } else {
      merged.uiStyle = nextSettings.uiStyle === 'flat' ? 'flat' : 'default';
    }
    if (nextSettings.layoutRefinementEnabled === undefined) {
      merged.layoutRefinementEnabled = prevLayoutRefinement;
    }
    if (nextSettings.smoothStreamingEnabled === undefined) {
      merged.smoothStreamingEnabled = prevSmoothStreaming;
    }
    if (!nextSettings.smoothStreamingStyle) {
      merged.smoothStreamingStyle = prevStreamConfig.smoothStreamingStyle;
    }
    if (nextSettings.smoothStreamingSpeed === undefined) {
      merged.smoothStreamingSpeed = prevStreamConfig.smoothStreamingSpeed;
    } else {
      merged.smoothStreamingSpeed = sanitizeSmoothStreamingConfig(nextSettings).smoothStreamingSpeed;
    }
    if (nextSettings.smoothStreamingSkipCodeAnim === undefined) {
      merged.smoothStreamingSkipCodeAnim = prevStreamConfig.smoothStreamingSkipCodeAnim;
    } else {
      merged.smoothStreamingSkipCodeAnim = nextSettings.smoothStreamingSkipCodeAnim !== false;
    }
    if (!nextSettings.sendBubbleStyle) {
      merged.sendBubbleStyle = prevSendBubbleStyle;
    } else {
      merged.sendBubbleStyle = VALID_SEND_BUBBLE_STYLES.has(nextSettings.sendBubbleStyle)
        ? nextSettings.sendBubbleStyle
        : 'glass';
    }
    if (!nextSettings.convSwitchStyle) {
      merged.convSwitchStyle = prevConvSwitchStyle;
    } else {
      merged.convSwitchStyle = VALID_CONV_SWITCH_STYLES.has(nextSettings.convSwitchStyle)
        ? nextSettings.convSwitchStyle
        : 'fade';
    }
    if (nextSettings.motionFilterRelief === undefined) {
      merged.motionFilterRelief = prevMotionFilterRelief;
    } else {
      merged.motionFilterRelief = nextSettings.motionFilterRelief !== false;
    }
    if (nextSettings.localizeHostUi === undefined) {
      merged.localizeHostUi = prevLocalizeHostUi;
    }
    if (nextSettings.macAutoRelaunch === undefined) {
      merged.macAutoRelaunch = prevMacAutoRelaunch;
    }
    if (nextSettings.showQuotaPill === undefined) {
      merged.showQuotaPill = prevShowQuotaPill;
    }
    if (nextSettings.orbsEnabled === undefined) merged.orbsEnabled = prevOrbs.orbsEnabled;
    if (nextSettings.orbsChatEnabled === undefined) merged.orbsChatEnabled = prevOrbs.orbsChatEnabled;
    if (nextSettings.orbsSidebarEnabled === undefined) merged.orbsSidebarEnabled = prevOrbs.orbsSidebarEnabled;
    if (!nextSettings.orbsMode) merged.orbsMode = prevOrbs.orbsMode;
    if (nextSettings.glassRefraction === undefined) merged.glassRefraction = prevGlassOptics.glassRefraction;
    if (nextSettings.glassDispersion === undefined) merged.glassDispersion = prevGlassOptics.glassDispersion;
    if (nextSettings.glassBlur === undefined) merged.glassBlur = prevGlassOptics.glassBlur;
    if (nextSettings.glassSpecular === undefined) merged.glassSpecular = prevGlassOptics.glassSpecular;

    for (const k of state.pendingSettingKeys.keys()) {
      merged[k] = prevSettings[k];
    }

    const firstApply = !state.settingsAppliedOnce;
    state.settingsAppliedOnce = true;

    if (merged.themeMode === 'white') {
      merged.themeMode = 'glass';
    }
    if (merged.themeMode === 'glass' || CARTOON_THEME_MODES.has(merged.themeMode)) {
      state.staleSidecarThemeFallback = '';
    } else if (merged.themeMode === 'onyx') {
      const storedTheme = firstApply ? readExplicitStoredThemeMode() : '';
      if (state.awaitingThemePersist === 'onyx') {
        state.staleSidecarThemeFallback = '';
      } else {
        const candidate = (CARTOON_THEME_MODES.has(state.awaitingThemePersist) && prevThemeMode === state.awaitingThemePersist)
          ? state.awaitingThemePersist
          : (CARTOON_THEME_MODES.has(state.staleSidecarThemeFallback) && prevThemeMode === state.staleSidecarThemeFallback)
            ? state.staleSidecarThemeFallback
            : (CARTOON_THEME_MODES.has(storedTheme) ? storedTheme : '');
        if (candidate) {
          merged.themeMode = candidate;
          state.staleSidecarThemeFallback = candidate;
        } else {
          state.staleSidecarThemeFallback = '';
        }
      }
    } else if (merged.themeMode === 'auto') {
      const storedTheme = firstApply ? readExplicitStoredThemeMode() : '';
      const isFallbackTheme = v => v === 'glass' || v === 'onyx' || CARTOON_THEME_MODES.has(v);
      const candidate = (isFallbackTheme(state.awaitingThemePersist) && prevThemeMode === state.awaitingThemePersist)
        ? state.awaitingThemePersist
        : (isFallbackTheme(state.staleSidecarThemeFallback) && prevThemeMode === state.staleSidecarThemeFallback)
          ? state.staleSidecarThemeFallback
          : (isFallbackTheme(storedTheme) ? storedTheme : '');
      if (candidate) {
        merged.themeMode = candidate;
        state.staleSidecarThemeFallback = candidate;
      }
    }

    if (!firstApply && areSettingsEqual(prevSettings, merged)) return;
    state.settings = merged;

    if (!state.pendingSettingKeys.has('themeMode')) {
      try { localStorage.setItem(THEME_STORAGE_KEY, merged.themeMode); } catch {}
    }
    if (!state.pendingSettingKeys.has('uiStyle')) {
      try { localStorage.setItem(UI_STYLE_STORAGE_KEY, merged.uiStyle); } catch {}
    }
    if (!['glassRefraction', 'glassDispersion', 'glassBlur', 'glassSpecular'].some(k => state.pendingSettingKeys.has(k))) {
      writeStoredGlassOptics(merged);
    }
    if (!state.pendingSettingKeys.has('layoutRefinementEnabled')) {
      writeStoredLayoutRefinement(merged.layoutRefinementEnabled);
    }
    if (!state.pendingSettingKeys.has('smoothStreamingEnabled')) {
      writeStoredSmoothStreaming(merged.smoothStreamingEnabled);
    }
    if (!['smoothStreamingStyle', 'smoothStreamingSpeed', 'smoothStreamingSkipCodeAnim'].some(k => state.pendingSettingKeys.has(k))) {
      writeStoredSmoothStreamingConfig(merged);
    }
    if (!state.pendingSettingKeys.has('sendBubbleStyle')) {
      writeStoredSendBubbleStyle(merged.sendBubbleStyle);
    }
    if (!state.pendingSettingKeys.has('convSwitchStyle')) {
      writeStoredConvSwitchStyle(merged.convSwitchStyle);
    }
    if (!state.pendingSettingKeys.has('motionFilterRelief')) {
      writeStoredMotionFilterRelief(merged.motionFilterRelief);
    }
    if (!state.pendingSettingKeys.has('localizeHostUi')) {
      writeStoredLocalizeHostUi(merged.localizeHostUi);
    }
    if (!state.pendingSettingKeys.has('showQuotaPill')) {
      writeStoredShowQuotaPill(merged.showQuotaPill);
    }
    if (!['orbsEnabled', 'orbsChatEnabled', 'orbsSidebarEnabled', 'orbsMode'].some(k => state.pendingSettingKeys.has(k))) {
      writeStoredOrbsSettings(merged);
    }

    syncStyleTags();
    syncI18nState();
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
    if (typeof mountSmoothCarets === 'function') mountSmoothCarets();
    if (typeof mountComposerCapsules === 'function') mountComposerCapsules();
    if (typeof mountGitBranchBar === 'function') mountGitBranchBar();
    if (typeof mountThinkingOrbs === 'function') mountThinkingOrbs();
    if (typeof mountSettingsEnhancements === 'function') mountSettingsEnhancements();
    if (typeof scheduleMount === 'function') scheduleMount();
    if (state.dashboardOpen) {
      if (state.activeTab === 'settings' && typeof syncSettingsTabControls === 'function' && syncSettingsTabControls()) {
        // Settings tab controls already synced in place.
      } else {
        renderDashboard();
      }
    }
  };

