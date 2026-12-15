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
      return;
    }
    if (!style) {
      style = document.createElement('style');
      style.id = id;
      document.head?.append(style);
    }
    if (style.textContent !== cssText) style.textContent = cssText;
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

  function syncStyleTags() {
    if (state.disposed) return;
    const raw = String(state.lastRawCss || '');
    const splitIdx = raw.indexOf(WIDGET_SPLIT_MARKER);
    const hostCss = splitIdx >= 0 ? raw.slice(0, splitIdx) : raw;
    const widgetsCss = splitIdx >= 0 ? raw.slice(splitIdx) : '';

    const pluginEnabled = Boolean(state.settings.enabled);
    const glassOn = Boolean(pluginEnabled && state.settings.glassThemeEnabled && hostCss.trim());
    const layoutOn = Boolean(pluginEnabled && state.settings.layoutRefinementEnabled);
    const smoothStreamOn = Boolean(pluginEnabled && state.settings.smoothStreamingEnabled);

    upsertStyleTag(STYLE_ID, hostCss, glassOn);
    upsertStyleTag(WIDGET_STYLE_ID, widgetsCss, Boolean(pluginEnabled && widgetsCss.trim()));
    document.documentElement.dataset.aglgGlass = glassOn ? 'on' : 'off';
    document.documentElement.dataset.aglgLayout = layoutOn ? 'on' : 'off';
    document.documentElement.dataset.aglgSmoothStream = smoothStreamOn ? 'on' : 'off';
    document.documentElement.dataset.aglgColorMode = resolveColorMode();

    if (pluginEnabled) {
      const scale = Math.max(0.5, Math.min(1.3, (Number(state.settings.backdropIntensity) || 100) / 100));
      document.documentElement.style.setProperty('--aglg-glass-scale', String(scale));
    } else {
      document.documentElement.style.removeProperty('--aglg-glass-scale');
    }
    syncThemeQuickButton();
    if (typeof refreshAllOrbThemes === 'function') refreshAllOrbThemes();
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
  }

  function setThemeMode(mode) {
    const clean = mode === 'light' || mode === 'dark' ? mode : 'auto';
    state.settings.themeMode = clean;
    try { localStorage.setItem(THEME_STORAGE_KEY, clean); } catch {}
    syncStyleTags();
    if (state.dashboardOpen && state.activeTab === 'settings') {
      renderDashboardViewportOnly();
    }
    void callHost('settings.set', { themeMode: clean }).catch(() => {});
  }

  function setOrbsSettings(patch) {
    Object.assign(state.settings, patch);
    if (patch.orbsMode && patch.orbsMode !== 'auto' && VALID_ORB_STATES.has(patch.orbsMode)) {
      state.orbPreviewState = patch.orbsMode;
    }
    writeStoredOrbsSettings(state.settings);
    mountThinkingOrbs();
    if (state.dashboardOpen && state.activeTab === 'settings') {
      renderDashboardViewportOnly();
    }
    void callHost('settings.set', patch).catch(() => {});
  }

  function syncI18nState() {
    if (state.disposed) return;
    const want = Boolean(state.settings.enabled && state.settings.localizeHostUi);
    globalThis.__aglgI18n?.setEnabled?.(want);
  }

  function setLocalizeHostUi(enabled) {
    const clean = Boolean(enabled);
    state.settings.localizeHostUi = clean;
    writeStoredLocalizeHostUi(clean);
    syncI18nState();
    if (typeof mountSettingsEnhancements === 'function') mountSettingsEnhancements();
    if (state.dashboardOpen && state.activeTab === 'settings') {
      renderDashboardViewportOnly();
    }
    void callHost('settings.set', { localizeHostUi: clean }).catch(() => {});
  }

  function setLayoutRefinement(enabled) {
    const clean = Boolean(enabled);
    state.settings.layoutRefinementEnabled = clean;
    writeStoredLayoutRefinement(clean);
    syncStyleTags();
    if (typeof mountSettingsEnhancements === 'function') mountSettingsEnhancements();
    if (state.dashboardOpen && state.activeTab === 'settings') {
      renderDashboardViewportOnly();
    }
    void callHost('settings.set', { layoutRefinementEnabled: clean }).catch(() => {});
  }

  function setSmoothStreaming(enabled) {
    const clean = Boolean(enabled);
    state.settings.smoothStreamingEnabled = clean;
    writeStoredSmoothStreaming(clean);
    syncStyleTags();
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
    if (state.dashboardOpen && state.activeTab === 'settings') {
      renderDashboardViewportOnly();
    }
    void callHost('settings.set', { smoothStreamingEnabled: clean }).catch(() => {});
  }

  function setMacAutoRelaunch(enabled) {
    const clean = Boolean(enabled);
    state.settings.macAutoRelaunch = clean;
    if (state.dashboardOpen && state.activeTab === 'settings') {
      renderDashboardViewportOnly();
    }
    void callHost('settings.set', { macAutoRelaunch: clean }).catch(() => {});
  }

  globalThis.__aglgApplyCss = (css, themeEnabled = true, intensity = 100) => {
    if (state.disposed) return;
    state.lastRawCss = String(css || '');
    if (state.settings.enabled) {
      state.settings.glassThemeEnabled = Boolean(themeEnabled);
    }
    if (intensity !== undefined && intensity !== null) {
      const parsed = Number(intensity);
      if (Number.isFinite(parsed)) state.settings.backdropIntensity = parsed;
    }
    syncStyleTags();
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
    if (areSettingsEqual(prevSettings, merged)) return;
    state.settings = merged;
    syncStyleTags();
    syncI18nState();
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
    scheduleMount();
    if (state.dashboardOpen) renderDashboard();
  };

