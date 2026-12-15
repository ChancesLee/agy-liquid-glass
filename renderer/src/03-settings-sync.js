  // ---------------------------------------------------------------------------
  // CSS & Settings Sync
  // ---------------------------------------------------------------------------
  function resolveColorMode() {
    const mode = state.settings.themeMode;
    if (mode === 'light' || mode === 'dark') return mode;
    const isHostDark = document.documentElement.classList.contains('dark')
      || document.body?.classList?.contains('dark')
      || document.body?.classList?.contains('theme-dark');
    return isHostDark ? 'dark' : 'light';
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

  function syncThemeQuickButton() {
    const btn = state.shellEl?.querySelector?.('[data-aglg-theme-quick]');
    if (!btn) return;
    const resolved = resolveColorMode();
    const isDark = resolved === 'dark';
    btn.replaceChildren(
      svgEl(
        'svg',
        { viewBox: '0 0 16 16', width: '14', height: '14', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'aria-hidden': 'true' },
        ...(isDark
          ? [svgEl('path', { d: 'M11.8 9.8A4.6 4.6 0 0 1 6.2 4.2a4.6 4.6 0 1 0 5.6 5.6z' })]
          : [
              svgEl('circle', { cx: '8', cy: '8', r: '2.8' }),
              svgEl('path', { d: 'M8 2.2v1.2M8 12.6v1.2M2.2 8h1.2M12.6 8h1.2M3.9 3.9l.85.85M11.25 11.25l.85.85M12.1 3.9l-.85.85M4.75 11.25l-.85.85' })
            ])
      ),
      el('span', null, isDark ? '夜间深炭' : '日间暖石')
    );
    btn.title = isDark ? '点击切换为日间暖石玻璃' : '点击切换为夜间深炭玻璃';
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
    if (typeof closeFileMenu === 'function') closeFileMenu(true);
    if (typeof closeFallbackDrawer === 'function') closeFallbackDrawer(true);
    if (typeof closeDashboard === 'function') closeDashboard(true);
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    state.toastEl?.remove();
    state.toastEl = null;

    for (const node of document.querySelectorAll('[data-aglg-root="composer"]')) node.remove();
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
      observedSidebarScroller = null;
    }
    for (const scroller of document.querySelectorAll('[data-aglg-scrolled]')) {
      delete scroller.dataset.aglgScrolled;
    }

    for (const slot of document.querySelectorAll('[data-aglg-root="orb-chat"], [data-aglg-root="orb-sidebar"], [data-aglg-root="orb-project"], [data-aglg-root="orb-step"]')) {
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

    if (typeof disposeSmoothStreaming === 'function') disposeSmoothStreaming();

    if (typeof caretEntries !== 'undefined') {
      for (const entry of caretEntries.values()) entry.cleanup?.();
      caretEntries.clear();
    }

    if (typeof cleanupSettingsEnhancements === 'function') cleanupSettingsEnhancements();

    for (const node of document.querySelectorAll('[data-aglg-root="office-preview"]')) node.remove();
    for (const node of document.querySelectorAll('[data-aglg-preview-replaced]')) delete node.dataset.aglgPreviewReplaced;
    for (const node of document.querySelectorAll('[data-aglg-file-clickable]')) delete node.dataset.aglgFileClickable;

    state.pendingSends = [];
    state.trackedQueuedItems = [];
    state.lastInteractedQueueCard = null;
    state.lastQueueActionTs = 0;
    state.lastFocusedComposer = null;
    state.activeSendFlight?.finish?.(false);
    state.activeSendFlight = null;
    if (typeof clearStaleFlyingAttrs === 'function') clearStaleFlyingAttrs();

    globalThis.__aglgI18n?.setEnabled?.(false);

    delete document.documentElement.dataset.aglgGlass;
    delete document.documentElement.dataset.aglgLayout;
    delete document.documentElement.dataset.aglgSmoothStream;
    delete document.documentElement.dataset.aglgColorMode;
    delete document.documentElement.dataset.aglgDashboard;
    delete document.documentElement.dataset.aglgOrbsChat;
    delete document.documentElement.dataset.aglgOrbsSidebar;
    document.documentElement.style.removeProperty('--aglg-glass-scale');
  }

  function syncSettingsUiAfterChange() {
    syncThemeQuickButton();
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
    const glassOn = Boolean(active && state.settings.glassThemeEnabled && hostCss.trim());
    const layoutOn = Boolean(active && state.settings.layoutRefinementEnabled);
    const smoothStreamOn = Boolean(active && state.settings.smoothStreamingEnabled);

    upsertStyleTag(STYLE_ID, hostCss, glassOn);
    upsertStyleTag(WIDGET_STYLE_ID, widgetsCss, active);

    if (!active) {
      teardownMountedUi();
      return;
    }

    document.documentElement.dataset.aglgGlass = glassOn ? 'on' : 'off';
    document.documentElement.dataset.aglgLayout = layoutOn ? 'on' : 'off';
    document.documentElement.dataset.aglgSmoothStream = smoothStreamOn ? 'on' : 'off';
    document.documentElement.dataset.aglgColorMode = resolveColorMode();

    const scale = Math.max(0.5, Math.min(1.3, (Number(state.settings.backdropIntensity) || 100) / 100));
    document.documentElement.style.setProperty('--aglg-glass-scale', String(scale));
    syncThemeQuickButton();
    if (typeof refreshAllOrbThemes === 'function') refreshAllOrbThemes();
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
    syncI18nState();
    if (!wasActive && typeof scheduleMount === 'function') scheduleMount();
  }

  function setThemeMode(mode) {
    const clean = mode === 'light' || mode === 'dark' ? mode : 'auto';
    state.settings.themeMode = clean;
    try { localStorage.setItem(THEME_STORAGE_KEY, clean); } catch {}
    syncStyleTags();
    syncSettingsUiAfterChange();
    return persistSettingsPatch({ themeMode: clean });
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
    const clamped = Math.max(50, Math.min(130, Math.round(Number(val) || 100)));
    state.settings.backdropIntensity = clamped;
    const scale = Math.max(0.5, Math.min(1.3, clamped / 100));
    document.documentElement.style.setProperty('--aglg-glass-scale', String(scale));
    if (commit) return persistSettingsPatch({ backdropIntensity: clamped });
    return null;
  }

  globalThis.__aglgApplyCss = (css, themeEnabled = true, intensity = 100) => {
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
    const prevLayoutRefinement = prevSettings.layoutRefinementEnabled;
    const prevSmoothStreaming = prevSettings.smoothStreamingEnabled;
    const prevLocalizeHostUi = prevSettings.localizeHostUi;
    const prevMacAutoRelaunch = prevSettings.macAutoRelaunch;
    const prevOrbs = {
      orbsEnabled: prevSettings.orbsEnabled,
      orbsChatEnabled: prevSettings.orbsChatEnabled,
      orbsSidebarEnabled: prevSettings.orbsSidebarEnabled,
      orbsMode: prevSettings.orbsMode
    };
    const merged = { ...prevSettings, ...nextSettings };
    if (!nextSettings.themeMode) {
      merged.themeMode = prevThemeMode || readStoredThemeMode();
    }
    if (nextSettings.layoutRefinementEnabled === undefined) {
      merged.layoutRefinementEnabled = prevLayoutRefinement;
    }
    if (nextSettings.smoothStreamingEnabled === undefined) {
      merged.smoothStreamingEnabled = prevSmoothStreaming;
    }
    if (nextSettings.localizeHostUi === undefined) {
      merged.localizeHostUi = prevLocalizeHostUi;
    }
    if (nextSettings.macAutoRelaunch === undefined) {
      merged.macAutoRelaunch = prevMacAutoRelaunch;
    }
    if (nextSettings.orbsEnabled === undefined) merged.orbsEnabled = prevOrbs.orbsEnabled;
    if (nextSettings.orbsChatEnabled === undefined) merged.orbsChatEnabled = prevOrbs.orbsChatEnabled;
    if (nextSettings.orbsSidebarEnabled === undefined) merged.orbsSidebarEnabled = prevOrbs.orbsSidebarEnabled;
    if (!nextSettings.orbsMode) merged.orbsMode = prevOrbs.orbsMode;

    for (const k of state.pendingSettingKeys.keys()) {
      merged[k] = prevSettings[k];
    }

    const firstApply = !state.settingsAppliedOnce;
    state.settingsAppliedOnce = true;
    if (!firstApply && areSettingsEqual(prevSettings, merged)) return;
    state.settings = merged;

    if (!state.pendingSettingKeys.has('themeMode')) {
      try { localStorage.setItem(THEME_STORAGE_KEY, merged.themeMode); } catch {}
    }
    if (!state.pendingSettingKeys.has('layoutRefinementEnabled')) {
      writeStoredLayoutRefinement(merged.layoutRefinementEnabled);
    }
    if (!state.pendingSettingKeys.has('smoothStreamingEnabled')) {
      writeStoredSmoothStreaming(merged.smoothStreamingEnabled);
    }
    if (!state.pendingSettingKeys.has('localizeHostUi')) {
      writeStoredLocalizeHostUi(merged.localizeHostUi);
    }
    if (!['orbsEnabled', 'orbsChatEnabled', 'orbsSidebarEnabled', 'orbsMode'].some(k => state.pendingSettingKeys.has(k))) {
      writeStoredOrbsSettings(merged);
    }

    syncStyleTags();
    syncI18nState();
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
    if (typeof mountSmoothCarets === 'function') mountSmoothCarets();
    if (typeof mountComposerCapsules === 'function') mountComposerCapsules();
    if (typeof mountThinkingOrbs === 'function') mountThinkingOrbs();
    if (typeof mountSettingsEnhancements === 'function') mountSettingsEnhancements();
    if (typeof scheduleMount === 'function') scheduleMount();
    if (state.dashboardOpen) {
      if (state.activeTab === 'settings' && typeof syncSettingsTabControls === 'function' && syncSettingsTabControls()) {
        syncThemeQuickButton();
      } else {
        renderDashboard();
      }
    }
  };

