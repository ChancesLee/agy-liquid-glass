(() => {
  if (typeof globalThis.__aglgDispose === 'function') {
    try { globalThis.__aglgDispose(); } catch {}
  }

  const STYLE_ID = 'agy-liquid-glass-style';
  const WIDGET_STYLE_ID = 'agy-liquid-glass-widgets-style';
  const WIDGET_SPLIT_MARKER = '/* === AGLG_WIDGETS_START === */';
  const THEME_STORAGE_KEY = 'aglg.themeMode';
  const ORBS_STORAGE_KEY = 'aglg.orbsSettings';
  const LAYOUT_STORAGE_KEY = 'aglg.layoutRefinement';
  const SMOOTH_STREAMING_STORAGE_KEY = 'aglg.smoothStreaming';
  const I18N_STORAGE_KEY = 'aglg.localizeHostUi';
  const USD_TO_CNY = 6.7;
  const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const VALID_ORB_STATES = new Set([
    'working', 'searching', 'solving', 'listening', 'connecting', 'weaving', 'composing', 'breathing', 'shaping',
    'swarming', 'executing', 'awaiting', 'imagining'
  ]);
  const INTERNAL_ORB_STATES = new Set([...VALID_ORB_STATES, 'step_done', 'step_pending']);

  function readStoredThemeMode() {
    try {
      const v = localStorage.getItem(THEME_STORAGE_KEY);
      if (v === 'auto' || v === 'light' || v === 'dark') return v;
    } catch {}
    return 'auto';
  }

  function readStoredOrbsSettings() {
    const fallback = { orbsEnabled: true, orbsChatEnabled: true, orbsSidebarEnabled: true, orbsMode: 'auto' };
    try {
      const raw = JSON.parse(localStorage.getItem(ORBS_STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return fallback;
      return {
        orbsEnabled: raw.orbsEnabled !== false,
        orbsChatEnabled: raw.orbsChatEnabled !== false,
        orbsSidebarEnabled: raw.orbsSidebarEnabled !== false,
        orbsMode: raw.orbsMode === 'auto' || VALID_ORB_STATES.has(raw.orbsMode) ? raw.orbsMode : 'auto'
      };
    } catch {
      return fallback;
    }
  }

  function writeStoredOrbsSettings(s) {
    try {
      localStorage.setItem(ORBS_STORAGE_KEY, JSON.stringify({
        orbsEnabled: Boolean(s.orbsEnabled),
        orbsChatEnabled: Boolean(s.orbsChatEnabled),
        orbsSidebarEnabled: Boolean(s.orbsSidebarEnabled),
        orbsMode: s.orbsMode || 'auto'
      }));
    } catch {}
  }

  function readStoredLayoutRefinement() {
    try {
      const v = localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (v === '0' || v === 'false') return false;
      if (v === '1' || v === 'true') return true;
    } catch {}
    return true;
  }

  function writeStoredLayoutRefinement(enabled) {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, enabled ? '1' : '0');
    } catch {}
  }

  function readStoredSmoothStreaming() {
    try {
      const v = localStorage.getItem(SMOOTH_STREAMING_STORAGE_KEY);
      if (v === '0' || v === 'false') return false;
      if (v === '1' || v === 'true') return true;
    } catch {}
    return true;
  }

  function writeStoredSmoothStreaming(enabled) {
    try {
      localStorage.setItem(SMOOTH_STREAMING_STORAGE_KEY, enabled ? '1' : '0');
    } catch {}
  }

  function readStoredLocalizeHostUi() {
    try {
      const v = localStorage.getItem(I18N_STORAGE_KEY);
      if (v === '0' || v === 'false') return false;
      if (v === '1' || v === 'true') return true;
    } catch {}
    return true;
  }

  function writeStoredLocalizeHostUi(enabled) {
    try {
      localStorage.setItem(I18N_STORAGE_KEY, enabled ? '1' : '0');
    } catch {}
  }

  const storedOrbs = readStoredOrbsSettings();

  const state = {
    disposed: false,
    lastRawCss: '',
    settings: {
      enabled: true,
      glassThemeEnabled: true,
      layoutRefinementEnabled: readStoredLayoutRefinement(),
      smoothStreamingEnabled: readStoredSmoothStreaming(),
      localizeHostUi: readStoredLocalizeHostUi(),
      macAutoRelaunch: true,
      themeMode: readStoredThemeMode(),
      backdropIntensity: 100,
      showContextRing: true,
      showSpeedStats: true,
      orbsEnabled: storedOrbs.orbsEnabled,
      orbsChatEnabled: storedOrbs.orbsChatEnabled,
      orbsSidebarEnabled: storedOrbs.orbsSidebarEnabled,
      orbsMode: storedOrbs.orbsMode,
      weeklyResetDay: 1,
      weeklyResetHour: 9,
      weeklyBudgetUsd: 50,
      fiveHourBudgetUsd: 8,
      currency: 'USD',
      customPricing: {},
      accountLabel: ''
    },
    convCache: new Map(),
    activePopover: null, // { kind: 'context'|'speed', anchorEl, convId, el }
    activeDropdown: null, // { triggerEl, menuEl, onClose }
    dashboardOpen: false,
    activeTab: 'overview',
    range: 'weeklyQuota',
    dashboardData: null,
    dashboardLoading: false,
    dashboardError: '',
    pricingRefreshing: false,
    pricingError: '',
    liveQuota: {
      loading: false,
      error: '',
      fetchedAt: 0,
      lastForceAt: 0,
      notice: '',
      groups: []
    },
    searchFilter: '',
    reqModelFilter: 'all',
    reqScopeFilter: 'all',
    reqStatusFilter: 'all',
    reqDayFilter: '',
    reqLimit: 80,
    errSearch: '',
    errModelFilter: 'all',
    errKindFilter: 'all',
    errMessageFilter: '',
    errLimit: 80,
    copiedErrorId: '',
    orbPreviewState: storedOrbs.orbsMode === 'auto' ? 'working' : storedOrbs.orbsMode,
    shellEl: null,
    navBtnEl: null,
    pendingRpc: new Map(),
    rpcSeq: 0,
    mountTimer: null,
    telemetryTimer: null,
    lastTelemetryFetchMs: 0,
    lastObservedConvId: '',
    lastObservedStepCount: -1,
    lastRunningByConv: new Map(),
    lastKnownAccount: '',
    runningProjects: {},
    runningProjectsJson: '{}',
    runningProjectsRpcUnsupported: false,
    pendingSends: [],
    trackedQueuedItems: [],
    lastInteractedQueueCard: null,
    lastQueueActionTs: 0,
    convSettledAt: performance.now(),
    lastTrackedConvUrl: '',
    lastFocusedComposer: null,
    activeSendFlight: null,
    activeFileMenu: null,
    activeFallbackDrawer: null,
    lastClickedFile: null,
    pendingSearchForUri: null,
    toastEl: null,
    toastTimer: null
  };

  const cleanupFns = [];

  // ---------------------------------------------------------------------------
  // DOM & Formatting Helpers (strictly safe textContent, never raw HTML)
  // ---------------------------------------------------------------------------
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'className') node.className = String(v);
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
        else node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const child of children.flat()) {
      if (child === undefined || child === null || child === false) continue;
      node.append(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
    }
    return node;
  }

  function svgEl(tag, attrs = {}, ...children) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) {
        node.setAttribute(k === 'className' ? 'class' : k, String(v));
      }
    }
    for (const child of children) {
      if (child) node.append(child);
    }
    return node;
  }

  function fmtTokens(n) {
    const val = Number(n) || 0;
    if (val >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
    if (val >= 1e3) return `${(val / 1e3).toFixed(1)}K`;
    return String(Math.round(val));
  }

  function fmtMoney(usd) {
    const val = Number(usd) || 0;
    const isCny = state.settings.currency === 'CNY';
    const num = isCny ? val * USD_TO_CNY : val;
    const sym = isCny ? '¥' : '$';
    if (num > 0 && num < 0.01) return `${sym}${num.toFixed(4)}`;
    return `${sym}${num.toFixed(2)}`;
  }

  function fmtUnitRate(usd) {
    const val = Number(usd);
    if (!Number.isFinite(val)) return '-';
    if (state.settings.currency !== 'CNY') return `$${val}`;
    const cny = val * USD_TO_CNY;
    return `¥${cny >= 10 ? cny.toFixed(2) : cny.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;
  }

  function fmtTime(ms) {
    if (!ms) return '-';
    const d = new Date(ms);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function fmtDateFull(ms) {
    if (!ms) return '-';
    const d = new Date(ms);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // ---------------------------------------------------------------------------
  // Bidirectional CDP RPC
  // ---------------------------------------------------------------------------
  globalThis.__aglgResolve = (id, result, errorMessage) => {
    const entry = state.pendingRpc.get(id);
    if (!entry) return;
    state.pendingRpc.delete(id);
    clearTimeout(entry.timer);
    if (errorMessage) entry.reject(new Error(errorMessage));
    else entry.resolve(result);
  };

  function callHost(method, params = {}) {
    if (state.disposed) return Promise.reject(new Error('Disposed'));
    if (typeof globalThis.__aglgSend !== 'function') {
      return Promise.reject(new Error('CDP bridge unavailable'));
    }
    const id = ++state.rpcSeq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        state.pendingRpc.delete(id);
        reject(new Error(`RPC timeout: ${method}`));
      }, 15_000);
      state.pendingRpc.set(id, { resolve, reject, timer });
      try {
        globalThis.__aglgSend(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        state.pendingRpc.delete(id);
        reject(err);
      }
    });
  }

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

  globalThis.__aglgApplySettings = nextSettings => {
    if (state.disposed || !nextSettings) return;
    const prevThemeMode = state.settings.themeMode;
    const prevLayoutRefinement = state.settings.layoutRefinementEnabled;
    const prevSmoothStreaming = state.settings.smoothStreamingEnabled;
    const prevLocalizeHostUi = state.settings.localizeHostUi;
    const prevMacAutoRelaunch = state.settings.macAutoRelaunch;
    const prevOrbs = {
      orbsEnabled: state.settings.orbsEnabled,
      orbsChatEnabled: state.settings.orbsChatEnabled,
      orbsSidebarEnabled: state.settings.orbsSidebarEnabled,
      orbsMode: state.settings.orbsMode
    };
    state.settings = { ...state.settings, ...nextSettings };
    if (!nextSettings.themeMode) {
      state.settings.themeMode = prevThemeMode || readStoredThemeMode();
    }
    if (nextSettings.layoutRefinementEnabled === undefined) {
      state.settings.layoutRefinementEnabled = prevLayoutRefinement;
    }
    if (nextSettings.smoothStreamingEnabled === undefined) {
      state.settings.smoothStreamingEnabled = prevSmoothStreaming;
    }
    if (nextSettings.localizeHostUi === undefined) {
      state.settings.localizeHostUi = prevLocalizeHostUi;
    }
    if (nextSettings.macAutoRelaunch === undefined) {
      state.settings.macAutoRelaunch = prevMacAutoRelaunch;
    }
    if (nextSettings.orbsEnabled === undefined) state.settings.orbsEnabled = prevOrbs.orbsEnabled;
    if (nextSettings.orbsChatEnabled === undefined) state.settings.orbsChatEnabled = prevOrbs.orbsChatEnabled;
    if (nextSettings.orbsSidebarEnabled === undefined) state.settings.orbsSidebarEnabled = prevOrbs.orbsSidebarEnabled;
    if (!nextSettings.orbsMode) state.settings.orbsMode = prevOrbs.orbsMode;
    syncStyleTags();
    syncI18nState();
    if (typeof syncSmoothStreamingState === 'function') syncSmoothStreamingState();
    scheduleMount();
    if (state.dashboardOpen) renderDashboard();
  };

  // ---------------------------------------------------------------------------
  // Thinking Orbs Engine (MIT License, Copyright (c) 2026 Jakub Antalik,
  // thinking-orbs@0.3.2 — https://libraries.dev/orbs)
  // Vanilla 2D Canvas implementation with a single shared RAF loop & IO/visibility pause.
  // ---------------------------------------------------------------------------
  const ORB_STATES_META = [
    { id: 'working', short: '轨道', label: 'working · 轨道思考' },
    { id: 'searching', short: '检索', label: 'searching · 检索扫描' },
    { id: 'solving', short: '求解', label: 'solving · 推理求解' },
    { id: 'listening', short: '监听', label: 'listening · 监听等待' },
    { id: 'connecting', short: '连接', label: 'connecting · 工具连接' },
    { id: 'weaving', short: '编织', label: 'weaving · 编织整合' },
    { id: 'composing', short: '撰写', label: 'composing · 撰写生成' },
    { id: 'breathing', short: '呼吸', label: 'breathing · 呼吸待命' },
    { id: 'shaping', short: '构形', label: 'shaping · 构形设计' },
    { id: 'swarming', short: '星团', label: 'swarming · 星团协同' },
    { id: 'executing', short: '涡轮', label: 'executing · 脉冲执行' },
    { id: 'awaiting', short: '焦点', label: 'awaiting · 悬停待批' },
    { id: 'imagining', short: '星云', label: 'imagining · 星云创作' }
  ];

  const ORB_COUNT_PAIRS = [['latRings', 'lonDensity'], ['rings', 'lonDensity'], ['lanes', 'segs']];
  const ORB_COUNT_KEYS = ['orbitN', 'ghostN', 'nodeN', 'strandN', 'signals', 'coreN', 'trailN', 'outerN', 'innerN', 'arcDots', 'cloudN'];
  const ORB_ICON_DENSITY_KEYS = ['iconD'];
  const ORB_RADIUS_KEYS = ['rBase', 'rDepth', 'rActive', 'rDot', 'ghostR', 'partR', 'partRDepth', 'nodeR', 'nodeRDepth'];

  const ORB_BASE_PROFILES = {
    globe: { latRings: 17, lonDensity: 44, rBase: 0.6, rDepth: 1.7, rBoost: 1, inkFar: 0.62, inkSpan: 0.54, rsPow: 0.6, rMin: 0.3 },
    orbits: { orbitN: 12, ghostN: 40, ghostR: 0.9, ghostA: 0.5, particles: 3, partR: 1.2, partRDepth: 1.6, rsPow: 0.6, rMin: 0.3 },
    rubik: { latRings: 15, lonDensity: 40, moveCount: 14, rBase: 0.6, rDepth: 1.7, rActive: 0.3, inkFar: 0.62, inkSpan: 0.54, rsPow: 0.6, rMin: 0.3 },
    wave: { rings: 15, lonDensity: 40, rBase: 0.6, rDepth: 1.7, rsPow: 0.6, rMin: 0.3 },
    web: { nodeN: 30, thr: 0.72, signals: 5, nodeR: 1.4, nodeRDepth: 1.8, lineW: 0.8, rsPow: 0.6, rMin: 0.3 },
    braid: { strandN: 52, turns: 3, ghostN: 150, rBase: 1.2, rDepth: 1.8, rsPow: 0.6, rMin: 0.3 },
    ribbon: { lanes: 5, segs: 88, ghostN: 150, rBase: 1.1, rDepth: 1.7, rsPow: 0.6, rMin: 0.3 },
    ring: { lanes: 5, segs: 88, ghostN: 0, faceOn: 1, rBase: 1.1, rDepth: 1.7, rsPow: 0.6, rMin: 0.3 },
    morph: { rDot: 0.021, iconD: 1, rMin: 0.25 },
    swarm: { coreN: 16, satCount: 3, trailN: 7, rBase: 0.72, rDepth: 1.45, lineW: 0.7, rsPow: 0.6, rMin: 0.3 },
    turbine: { outerN: 28, innerN: 16, rBase: 0.65, rDepth: 1.5, rsPow: 0.6, rMin: 0.3 },
    beacon: { arcDots: 14, coreN: 8, rBase: 0.68, rDepth: 1.4, rsPow: 0.6, rMin: 0.3 },
    nebula: { cloudN: 72, rBase: 0.62, rDepth: 1.6, rsPow: 0.6, rMin: 0.3 },
    step_done: { ringN: 18, rMin: 0.3 },
    step_pending: { ringN: 16, rMin: 0.3 }
  };

  const ORB_STATE_TO_MODE = {
    working: 'orbits',
    searching: 'globe',
    solving: 'rubik',
    listening: 'wave',
    connecting: 'web',
    weaving: 'braid',
    composing: 'ribbon',
    breathing: 'ring',
    shaping: 'morph',
    swarming: 'swarm',
    executing: 'turbine',
    awaiting: 'beacon',
    imagining: 'nebula',
    step_done: 'step_done',
    step_pending: 'step_pending'
  };

  const ORB_PRESETS = {
    orbits: { 64: { speed: 1.885, count: 1, size: 1 }, 32: { speed: 2.9072, count: 0.4251, size: 1.6849 }, 20: { speed: 3.9, count: 0.238, size: 2.4 } },
    globe: {
      64: { speed: 2.015, count: 0.42, size: 1.15, extra: { scanMul: 4.08, dimBase: 0.45 } },
      32: { speed: 2.3803, count: 0.1839, size: 1.4769, extra: { scanMul: 4.2301, dimBase: 0.45 } },
      20: { speed: 2.665, count: 0.105, size: 1.75, extra: { scanMul: 4.335, dimBase: 0.45 } }
    },
    rubik: { 64: { speed: 1.82, count: 0.35, size: 1.05 }, 32: { speed: 1.8964, count: 0.1537, size: 1.4951 }, 20: { speed: 1.95, count: 0.088, size: 1.9 } },
    wave: { 64: { speed: 4.388, count: 0.341, size: 1 }, 32: { speed: 4.1512, count: 0.169, size: 1.3232 }, 20: { speed: 3.998, count: 0.105, size: 1.6 } },
    web: { 64: { speed: 3.315, count: 1.35, size: 0.95 }, 32: { speed: 5.0104, count: 0.4942, size: 1.2571 }, 20: { speed: 6.63, count: 0.25, size: 1.52 } },
    braid: { 64: { speed: 1.625, count: 0.5, size: 1 }, 32: { speed: 2.2234, count: 0.2056, size: 1.2011 }, 20: { speed: 2.75, count: 0.1125, size: 1.36 } },
    ribbon: {
      64: { speed: 2.34, count: 0.25, size: 0.85, extra: { spin: 0, bandMul: 3.9, wobMul: 1 } },
      32: { speed: 2.7776, count: 0.0969, size: 0.9766, extra: { spin: 0, bandMul: 4.49, wobMul: 1 } },
      20: { speed: 3.12, count: 0.051, size: 1.073, extra: { spin: 0, bandMul: 4.94, wobMul: 1 } }
    },
    ring: {
      64: { speed: 3.24, count: 0.25, size: 0.956, extra: { spin: 0, bandMul: 3.627, wobMul: 0.368 } },
      32: { speed: 3.5517, count: 0.0678, size: 1.31, extra: { spin: 0, bandMul: 3.8265, wobMul: 0.4751 } },
      20: { speed: 3.78, count: 0.028, size: 1.622, extra: { spin: 0, bandMul: 3.968, wobMul: 0.565 } }
    },
    morph: {
      64: { speed: 2.405, count: 0.702, size: 0.395, extra: { spread: 1.45 } },
      32: { speed: 2.2057, count: 0.5937, size: 0.6916, extra: { spread: 1.45 } },
      20: { speed: 2.08, count: 0.53, size: 1.011, extra: { spread: 1.45 } }
    },
    swarm: {
      64: { speed: 1.35, count: 1, size: 1 },
      32: { speed: 1.5, count: 0.62, size: 1.32 },
      20: { speed: 1.65, count: 0.45, size: 1.62 }
    },
    turbine: {
      64: { speed: 1.45, count: 1, size: 1 },
      32: { speed: 1.6, count: 0.68, size: 1.3 },
      20: { speed: 1.75, count: 0.5, size: 1.55 }
    },
    beacon: {
      64: { speed: 1.1, count: 1, size: 1 },
      32: { speed: 1.15, count: 0.72, size: 1.28 },
      20: { speed: 1.2, count: 0.56, size: 1.55 }
    },
    nebula: {
      64: { speed: 1.15, count: 1, size: 1 },
      32: { speed: 1.25, count: 0.58, size: 1.35 },
      20: { speed: 1.35, count: 0.38, size: 1.68 }
    },
    step_done: {
      18: { speed: 1, count: 1, size: 1 },
      20: { speed: 1, count: 1, size: 1 }
    },
    step_pending: {
      18: { speed: 1, count: 1, size: 1 },
      20: { speed: 1, count: 1, size: 1 }
    }
  };

  function orbLerp(a, b, f) { return a + (b - a) * f; }
  function orbFrac(x) { return x - Math.floor(x); }
  function orbHashD(a, b) {
    const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return h - Math.floor(h);
  }
  function orbVnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = orbHashD(xi, yi), b = orbHashD(xi + 1, yi), c = orbHashD(xi, yi + 1), d = orbHashD(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function orbFibDir(i, n) {
    const golden = Math.PI * (3 - Math.sqrt(5));
    const y = 1 - 2 * (i + 0.5) / n;
    const rad = Math.sqrt(1 - y * y);
    const a = i * golden;
    return [rad * Math.cos(a), y, rad * Math.sin(a)];
  }
  function orbAngleDelta(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
  function orbMakeProj(yaw, tilt, cx, cy, scale) {
    const st = Math.sin(tilt), ct = Math.cos(tilt), sy = Math.sin(yaw), cyw = Math.cos(yaw);
    return (x, y, z) => {
      const x1 = x * cyw + z * sy;
      const z1 = -x * sy + z * cyw;
      const y1 = y * ct - z1 * st;
      const z2 = y * st + z1 * ct;
      return [cx + x1 * scale, cy - y1 * scale, z2];
    };
  }
  function orbInkColor(w, alpha, dark, tint) {
    if (!tint) {
      const g = Math.round((dark ? 1 - w : w) * 255);
      return `rgba(${g},${g},${g},${alpha})`;
    }
    const ramp = c => Math.round(dark ? c * (1 - w) : c + (255 - c) * w);
    return `rgba(${ramp(tint.r)},${ramp(tint.g)},${ramp(tint.b)},${alpha})`;
  }
  function orbFinalizeFrame(dots, lines, rMin = 0.3) {
    const visible = [];
    for (const d of dots) {
      if ((d.a ?? 1) < 0.02) continue;
      d.r = Math.max(rMin, d.r);
      visible.push(d);
    }
    visible.sort((a, b) => a.z - b.z);
    return { dots: visible, lines: lines.filter(l => (l.a ?? 1) >= 0.02) };
  }
  function orbPaintFrame(ctx, frame, dark, tint) {
    for (const l of frame.lines) {
      const alpha = l.a ?? 1;
      const w = Math.min(1, Math.max(0, l.white));
      ctx.strokeStyle = orbInkColor(w, alpha, dark, tint);
      ctx.lineWidth = l.w;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();
    }
    for (const d of frame.dots) {
      const alpha = d.a ?? 1;
      const w = Math.min(1, Math.max(0, d.white));
      ctx.fillStyle = orbInkColor(w, alpha, dark, tint);
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function orbRadiusScale(size, pow) { return (size / 300) ** pow; }
  function orbScaleCounts(opts, scale) {
    const out = { ...opts };
    const done = new Set();
    const rt = Math.sqrt(scale);
    for (const [a, b] of ORB_COUNT_PAIRS) {
      const va = out[a], vb = out[b];
      if (va != null && vb != null && !done.has(a) && !done.has(b)) {
        out[a] = Math.max(2, Math.round(va * rt));
        out[b] = Math.max(2, Math.round(vb * rt));
        done.add(a); done.add(b);
      }
    }
    for (const k of ORB_COUNT_KEYS) {
      const v = out[k];
      if (v != null && v !== 0 && !done.has(k)) out[k] = Math.max(1, Math.round(v * scale));
    }
    for (const k of ORB_ICON_DENSITY_KEYS) {
      const v = out[k];
      if (v != null) out[k] = Math.max(0.02, v * scale);
    }
    return out;
  }
  function orbScaleRadii(opts, scale) {
    const out = { ...opts };
    for (const k of ORB_RADIUS_KEYS) {
      const v = out[k];
      if (v != null) out[k] = v * scale;
    }
    out.rSizeMul = (out.rSizeMul ?? 1) * scale;
    return out;
  }

  function orbFrameBraid(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.76;
    const pt = orbMakeProj(t * 0.4, 0.3, cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [];
    const ghostN = o.ghostN ?? 150;
    for (let i = 0; i < ghostN; i++) {
      const d = orbFibDir(i, ghostN);
      const [px, py, z] = pt(d[0] * R, d[1] * R, d[2] * R);
      const depth = (z / R + 1) / 2;
      dots.push({ x: px, y: py, z, r: 0.8 * rs, white: 0.78, a: 0.1 + 0.22 * depth });
    }
    const strandN = o.strandN ?? 52, turns = o.turns ?? 3;
    for (let s = 0; s < 3; s++) {
      const phase = s / 3 * 2 * Math.PI;
      for (let i = 0; i < strandN; i++) {
        const u = (orbFrac(i / strandN + t * 0.045) * 2 - 1) * 0.96;
        const surf = Math.sqrt(Math.max(0, 1 - u * u));
        const endFade = Math.min(1, (1 - Math.abs(u)) / 0.1);
        const a = u * Math.PI * turns + phase;
        const weave = 1 + 0.075 * Math.sin(u * Math.PI * turns * 2 + phase * 2 + t * 0.8);
        const rr = surf * R * weave;
        const [px, py, zr] = pt(Math.cos(a) * rr, u * R * weave, Math.sin(a) * rr);
        const depth = (zr / R + 1) / 2;
        dots.push({ x: px, y: py, z: zr, r: ((o.rBase ?? 1.2) + (o.rDepth ?? 1.8) * depth) * rs, white: 0.55 - 0.45 * depth, a: endFade * (0.45 + 0.55 * depth) });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbSolveCycle(time, count, slotDur, rest) {
    const cyc = 2 * count * slotDur + rest, tc = time % cyc;
    const amount = new Array(count).fill(0);
    let active = -1;
    if (tc < 2 * count * slotDur) {
      const slot = Math.floor(tc / slotDur), p = (tc - slot * slotDur) / slotDur;
      const cl = Math.min(1, p / 0.7), ep = 1 - (1 - cl) ** 3;
      if (slot < count) {
        for (let i = 0; i < slot; i++) amount[i] = 1;
        amount[slot] = ep; active = slot;
      } else {
        const u = 2 * count - 1 - slot;
        for (let i = 0; i < u; i++) amount[i] = 1;
        amount[u] = 1 - ep; active = u;
      }
    }
    return { amount, active };
  }
  function orbApplyMoves(pt3, moves, sc) {
    let [x, y, z] = pt3, inActive = false;
    for (let i = 0; i < moves.length; i++) {
      if (sc.amount[i] <= 0) continue;
      const mv = moves[i], coord = mv.axis === 0 ? x : mv.axis === 1 ? y : z;
      if (coord < mv.lo || coord >= mv.hi) continue;
      if (i === sc.active) inActive = true;
      const a = mv.ang * sc.amount[i], ca = Math.cos(a), sa = Math.sin(a);
      if (mv.axis === 0) { const y2 = y * ca - z * sa; z = y * sa + z * ca; y = y2; }
      else if (mv.axis === 1) { const x2 = x * ca + z * sa; z = -x * sa + z * ca; x = x2; }
      else { const x2 = x * ca - y * sa; y = x * sa + y * ca; x = x2; }
    }
    return [x, y, z, inActive];
  }
  function orbMakeMoves(count) {
    const moves = [];
    for (let i = 0; i < count; i++) {
      const axis = Math.min(2, Math.floor(orbHashD(i, 2.3) * 3));
      const lo = -1 + 0.5 * Math.min(3, Math.floor(orbHashD(i, 5.9) * 4));
      const dir = orbHashD(i, 7.7) < 0.5 ? 1 : -1;
      moves.push({ axis, lo, hi: lo + 0.5, ang: dir * Math.PI / 2 });
    }
    return moves;
  }
  function orbFrameGlobe(size, t, o) {
    const spin = 0.5, cx = size / 2, cy = size / 2, radius = size / 2 * 0.82;
    const tilt = 0.4 + 0.06 * Math.sin(t * 0.35), pt = orbMakeProj(t * spin, tilt, cx, cy, radius);
    const scan = t * (spin + (1.7 - spin) * (o.scanMul ?? 1)), rs = orbRadiusScale(size, o.rsPow ?? 0.6), dimBase = o.dimBase ?? 1;
    const dots = [], latRings = o.latRings ?? 17, lonDensity = o.lonDensity ?? 44;
    for (let li = 0; li <= latRings; li++) {
      const lat = -Math.PI / 2 + li / latRings * Math.PI, cosLat = Math.cos(lat), sinLat = Math.sin(lat);
      const lonCount = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity));
      for (let lj = 0; lj < lonCount; lj++) {
        const lon = lj / lonCount * 2 * Math.PI;
        const [px, py, z] = pt(cosLat * Math.cos(lon), sinLat, cosLat * Math.sin(lon));
        const depth = (z + 1) / 2, d = orbAngleDelta(lon + t * spin, scan), boost = Math.exp(-(d * d) / 0.18) * Math.max(0, z);
        dots.push({ x: px, y: py, z, r: ((o.rBase ?? 0.6) + (o.rDepth ?? 1.7) * depth + (o.rBoost ?? 1) * boost) * rs, white: (o.inkFar ?? 0.62) - (o.inkSpan ?? 0.54) * depth, a: dimBase + (1 - dimBase) * Math.min(1, boost) });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  const orbMovesCache = new Map();
  function orbFrameRubik(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.82;
    const pt = orbMakeProj(t * 0.55, 0.35 + 0.1 * Math.sin(t * 0.9), cx, cy, R);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6), moveCount = o.moveCount ?? 14;
    let moves = orbMovesCache.get(moveCount);
    if (!moves) { moves = orbMakeMoves(moveCount); orbMovesCache.set(moveCount, moves); }
    const sc = orbSolveCycle(t, moveCount, 0.42, 1.2);
    const dots = [], latRings = o.latRings ?? 15, lonDensity = o.lonDensity ?? 40;
    for (let li = 0; li <= latRings; li++) {
      const lat = -Math.PI / 2 + li / latRings * Math.PI, cosLat = Math.cos(lat), sinLat = Math.sin(lat);
      const lonCount = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity));
      for (let lj = 0; lj < lonCount; lj++) {
        const lon = lj / lonCount * 2 * Math.PI;
        const [x, y, z, inActive] = orbApplyMoves([cosLat * Math.cos(lon), sinLat, cosLat * Math.sin(lon)], moves, sc);
        const [px, py, zr] = pt(x, y, z), depth = (zr + 1) / 2;
        dots.push({ x: px, y: py, z: zr, r: ((o.rBase ?? 0.6) + (o.rDepth ?? 1.7) * depth + (inActive ? o.rActive ?? 0.3 : 0)) * rs, white: (o.inkFar ?? 0.62) - (o.inkSpan ?? 0.54) * depth - (inActive ? 0.14 : 0) });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbFrameWave(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.874;
    const pt = orbMakeProj(t * 0.18, 0.38, cx, cy, 1), rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [], rings = o.rings ?? 15, lonDensity = o.lonDensity ?? 40;
    for (let ri = 0; ri <= rings; ri++) {
      const lat = -Math.PI / 2 + ri / rings * Math.PI, cosLat = Math.cos(lat), sinLat = Math.sin(lat);
      const w = 0.62 * Math.sin(t * 2.1 - ri * 0.52) + 0.38 * Math.sin(t * 1.27 + ri * 0.83), rr = R * (0.88 + 0.105 * w);
      const lonCount = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity));
      for (let lj = 0; lj < lonCount; lj++) {
        const lon = lj / lonCount * 2 * Math.PI;
        const [px, py, z] = pt(cosLat * Math.cos(lon) * rr, sinLat * rr, cosLat * Math.sin(lon) * rr);
        const depth = (z / R + 1) / 2, crest = Math.max(0, w);
        dots.push({ x: px, y: py, z, r: ((o.rBase ?? 0.6) + (o.rDepth ?? 1.7) * depth) * (1 + 0.4 * crest) * rs, white: 0.66 - 0.56 * depth - 0.1 * crest });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbPolyPath(verts) {
    const V = verts.length, L = [];
    let total = 0;
    for (let i = 0; i < V; i++) {
      const a = verts[i], b = verts[(i + 1) % V], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      L.push(l); total += l;
    }
    return f => {
      let target = f * total, i = 0;
      while (target > L[i] && i < V - 1) { target -= L[i]; i++; }
      const a = verts[i], b = verts[(i + 1) % V], ff = L[i] ? Math.min(1, target / L[i]) : 0;
      return [a[0] + (b[0] - a[0]) * ff, a[1] + (b[1] - a[1]) * ff];
    };
  }
  const ORB_MORPH_CYCLE = [
    f => { const a = -Math.PI / 2 + f * 2 * Math.PI; return [Math.cos(a) * 0.24, Math.sin(a) * 0.24]; },
    orbPolyPath([[0, -0.26], [0.24, 0.16], [-0.24, 0.16]]),
    orbPolyPath([[0, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2], [-0.2, -0.2]])
  ];
  function orbFrameMorph(size, t, o) {
    const HOLD = 1.4, MORPH = 0.9, SEG = HOLD + MORPH, K = ORB_MORPH_CYCLE.length, tc = t % (SEG * K);
    const held = o.shape != null && o.shape >= 0 && o.shape < K ? Math.floor(o.shape) : -1;
    const k = held >= 0 ? held : Math.floor(tc / SEG);
    const local = held >= 0 ? t % SEG : tc - k * SEG;
    const rawM = local > HOLD ? (local - HOLD) / MORPH : 0;
    const m = held >= 0 ? 0 : rawM * rawM * (3 - 2 * rawM);
    const sprd = o.spread ?? 1, pA = ORB_MORPH_CYCLE[k], pB = held >= 0 ? pA : ORB_MORPH_CYCLE[(k + 1) % K];
    const M = 160, pts = [];
    for (let i = 0; i < M; i++) {
      const f = i / M, a = pA(f), b = pB(f);
      pts.push([(a[0] + (b[0] - a[0]) * m) * sprd, (a[1] + (b[1] - a[1]) * m) * sprd]);
    }
    const L = [];
    let total = 0;
    for (let i = 0; i < M; i++) {
      const a = pts[i], b = pts[(i + 1) % M], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      L.push(l); total += l;
    }
    const n = Math.max(6, Math.round(34 * (o.iconD ?? 1))), re = (o.rDot ?? 0.021) * 1.35 * sprd;
    const pulse = 1 + 0.02 * Math.sin(local * 3.1), dots = [], c2 = size / 2;
    let seg = 0, acc = 0;
    for (let k2 = 0; k2 < n; k2++) {
      const target = k2 / n * total;
      while (acc + L[seg] < target && seg < M - 1) { acc += L[seg]; seg++; }
      const a = pts[seg], b = pts[(seg + 1) % M], f = L[seg] ? Math.min(1, (target - acc) / L[seg]) : 0;
      dots.push({ x: c2 + (a[0] + (b[0] - a[0]) * f) * pulse * size, y: c2 + (a[1] + (b[1] - a[1]) * f) * pulse * size, z: 0, r: Math.max(0.35, re * size), white: 0.1 });
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbFrameOrbits(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.82, pt = orbMakeProj(t * 0.12, 0.3, cx, cy, 1), rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [], orbitN = o.orbitN ?? 12, ghostN = o.ghostN ?? 40, particles = o.particles ?? 3;
    for (let orb = 0; orb < orbitN; orb++) {
      const h1 = orbHashD(orb, 1.7), h2 = orbHashD(orb, 5.2), h3 = orbHashD(orb, 8.9), ro = R * (0.45 + 0.52 * h1);
      const th = h1 * 2 * Math.PI, phi = Math.acos(2 * h2 - 1), nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
      let ux = -ny, uy = nx;
      const uz = 0, ul = Math.max(1e-6, Math.sqrt(ux * ux + uy * uy));
      ux /= ul; uy /= ul;
      const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
      const speed = (0.25 + 0.55 * h3) * (h3 > 0.5 ? 1 : -1);
      for (let k = 0; k < ghostN; k++) {
        const a = k / ghostN * 2 * Math.PI;
        const [px, py, z] = pt((ux * Math.cos(a) + vx * Math.sin(a)) * ro, (uy * Math.cos(a) + vy * Math.sin(a)) * ro, (uz * Math.cos(a) + vz * Math.sin(a)) * ro);
        const depth = (z / ro + 1) / 2;
        dots.push({ x: px, y: py, z, r: (o.ghostR ?? 0.9) * rs, white: 0.72, a: (o.ghostA ?? 0.5) * (0.4 + 0.6 * depth) });
      }
      for (let m = 0; m < particles; m++) {
        const a = t * speed + m / particles * 2 * Math.PI + h2 * 6;
        const [px, py, z] = pt((ux * Math.cos(a) + vx * Math.sin(a)) * ro, (uy * Math.cos(a) + vy * Math.sin(a)) * ro, (uz * Math.cos(a) + vz * Math.sin(a)) * ro);
        const depth = (z / ro + 1) / 2;
        dots.push({ x: px, y: py, z, r: ((o.partR ?? 1.2) + (o.partRDepth ?? 1.6) * depth) * rs, white: 0.3 - 0.22 * depth });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbFrameRibbon(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.78, spin = o.spin ?? 1, camTilt = 0.3;
    const pt = orbMakeProj(t * 0.1 * spin, camTilt, cx, cy, 1), rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [], ghostN = o.ghostN ?? 150;
    for (let i = 0; i < ghostN; i++) {
      const d = orbFibDir(i, ghostN), [px, py, z] = pt(d[0] * R, d[1] * R, d[2] * R), depth = (z / R + 1) / 2;
      dots.push({ x: px, y: py, z, r: 0.8 * rs, white: 0.78, a: 0.1 + 0.22 * depth });
    }
    const ya = t * 0.24 * spin, ta = o.faceOn ? -camTilt : 0.55 + 0.3 * Math.sin(t * 0.18) * spin;
    const ux = Math.cos(ya), uy = 0, uz = Math.sin(ya), vx = -uz * Math.sin(ta), vy = Math.cos(ta), vz = ux * Math.sin(ta);
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const wobAmp = 0.23 * (o.wobMul ?? 1), baseR = o.faceOn ? R / (1 + 0.85 * wobAmp) : R;
    const segs = o.segs ?? 88, lanes = Math.max(1, Math.round((o.lanes ?? 5) * (o.bandMul ?? 1)));
    for (let w = 0; w < lanes; w++) {
      const laneOff = (w - (lanes - 1) / 2) * 0.075, edge = Math.abs(w - (lanes - 1) / 2) / Math.max(1, (lanes - 1) / 2);
      for (let k = 0; k < segs; k++) {
        const a = k / segs * 2 * Math.PI;
        const wob = (0.16 * Math.sin(a * 3 - t * 1.7 + w * 0.22) + 0.07 * Math.sin(a * 5 + t * 1.1)) * (o.wobMul ?? 1);
        const radial = o.faceOn ? 1 + wob : 1, off = o.faceOn ? laneOff : laneOff + wob;
        const x = ux * Math.cos(a) + vx * Math.sin(a) + nx * off, y = uy * Math.cos(a) + vy * Math.sin(a) + ny * off, z = uz * Math.cos(a) + vz * Math.sin(a) + nz * off;
        const l = Math.sqrt(x * x + y * y + z * z), rr = baseR * radial;
        const [px, py, zr] = pt(x / l * rr, y / l * rr, z / l * rr), depth = (zr / R + 1) / 2;
        dots.push({ x: px, y: py, z: zr, r: ((o.rBase ?? 1.1) + (o.rDepth ?? 1.7) * depth) * (1 - 0.25 * edge) * rs, white: 0.52 - 0.44 * depth + 0.18 * edge, a: 0.4 + 0.6 * depth });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbFrameWeb(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.8 * (o.spread ?? 1), pt = orbMakeProj(t * 0.12, 0.32, cx, cy, R);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6), nodeN = o.nodeN ?? 30, thr = o.thr ?? 0.72, nodeR = o.nodeR ?? 1.4, nodeRDepth = o.nodeRDepth ?? 1.8;
    const nodes = [];
    for (let i = 0; i < nodeN; i++) {
      const d = orbFibDir(i, nodeN);
      const x = d[0] + 0.3 * (orbVnoise(i * 0.31 + 9, t * 0.24) - 0.5) * 2;
      const y = d[1] + 0.3 * (orbVnoise(i * 0.53 + 27, t * 0.21) - 0.5) * 2;
      const z = d[2] + 0.3 * (orbVnoise(i * 0.77 + 55, t * 0.27) - 0.5) * 2;
      const l = Math.sqrt(x * x + y * y + z * z);
      nodes.push([x / l, y / l, z / l]);
    }
    const lines = [], dots = [];
    for (let i = 0; i < nodeN; i++) {
      for (let j = i + 1; j < nodeN; j++) {
        const dx = nodes[i][0] - nodes[j][0], dy = nodes[i][1] - nodes[j][1], dz = nodes[i][2] - nodes[j][2];
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist >= thr) continue;
        const [x1, y1, z1] = pt(nodes[i][0], nodes[i][1], nodes[i][2]);
        const [x2, y2, z2] = pt(nodes[j][0], nodes[j][1], nodes[j][2]);
        const depth = ((z1 + z2) / 2 + 1) / 2;
        lines.push({ x1, y1, x2, y2, white: 0.42, a: (1 - dist / thr) * (0.3 + 0.55 * depth), w: Math.max(0.6, (o.lineW ?? 0.8) * rs) });
      }
    }
    for (let i = 0; i < nodeN; i++) {
      const [px, py, z] = pt(nodes[i][0], nodes[i][1], nodes[i][2]), depth = (z + 1) / 2, pulse = 1 + 0.25 * Math.sin(t * 1.4 + i * 2.7);
      dots.push({ x: px, y: py, z, r: (nodeR + nodeRDepth * depth) * pulse * rs, white: 0.55 - 0.45 * depth });
    }
    const signals = o.signals ?? 5;
    for (let s = 0; s < signals; s++) {
      const seg = Math.floor(t * 0.55 + s * 7.31), a = Math.floor(orbHashD(seg, s * 3.1 + 1.7) * nodeN), b = Math.floor(orbHashD(seg, s * 5.7 + 4.2) * nodeN);
      if (a === b) continue;
      const f = orbFrac(t * 0.55 + s * 7.31);
      const x = orbLerp(nodes[a][0], nodes[b][0], f), y = orbLerp(nodes[a][1], nodes[b][1], f), z = orbLerp(nodes[a][2], nodes[b][2], f);
      const l = Math.max(1e-6, Math.sqrt(x * x + y * y + z * z)), [px, py, zr] = pt(x / l, y / l, z / l), depth = (zr + 1) / 2;
      dots.push({ x: px, y: py, z: zr, r: (nodeR * 1.5 + nodeRDepth * depth) * rs, white: 0.05, a: 0.5 + 0.5 * depth });
    }
    return orbFinalizeFrame(dots, lines, o.rMin);
  }

  function orbFrameSwarm(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.84;
    const pt = orbMakeProj(t * 0.18, 0.34 + 0.06 * Math.sin(t * 0.4), cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [], lines = [];

    const phase = orbFrac(t / 5.4);
    const expandWave = Math.sin(phase * Math.PI);
    const orbitScale = 0.60 + 0.25 * expandWave;
    const syncPulse = phase > 0.44 && phase < 0.78 ? Math.sin(((phase - 0.44) / 0.34) * Math.PI) : 0;
    const coreFlash = Math.exp(-(((phase - 0.78) / 0.07) ** 2));

    const coreN = Math.max(6, o.coreN ?? 16);
    const coreR = R * (0.20 + 0.04 * coreFlash);
    for (let i = 0; i < coreN; i++) {
      const d = orbFibDir(i, coreN);
      const spinA = t * 0.45;
      const dx = d[0] * Math.cos(spinA) - d[2] * Math.sin(spinA);
      const dz = d[0] * Math.sin(spinA) + d[2] * Math.cos(spinA);
      const [px, py, z] = pt(dx * coreR, d[1] * coreR, dz * coreR);
      const depth = (z / coreR + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z,
        r: ((o.rBase ?? 0.72) * 0.8 + (o.rDepth ?? 1.45) * 0.42 * depth + 0.45 * coreFlash * rs) * rs,
        white: Math.max(0.02, 0.44 - 0.32 * depth - 0.34 * coreFlash),
        a: Math.min(1, 0.55 + 0.40 * depth + 0.25 * coreFlash)
      });
    }
    if (coreFlash > 0.05) {
      const [hx, hy, hz] = pt(0, 0, 0);
      dots.push({
        x: hx,
        y: hy,
        z: hz - 0.5,
        r: Math.max(2.2, R * 0.42 * (0.7 + 0.5 * coreFlash)),
        white: 0.0,
        a: 0.20 * coreFlash
      });
    }

    const satCount = 3;
    const trailN = Math.max(3, o.trailN ?? 7);
    const [cpx, cpy] = pt(0, 0, 0);
    for (let s = 0; s < satCount; s++) {
      const th = s * 2.094 + 0.35;
      const phi = 0.68 + s * 0.44;
      const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
      let ux = -ny, uy = nx;
      const ul = Math.max(1e-6, Math.hypot(ux, uy));
      ux /= ul; uy /= ul;
      const vx = -nz * uy, vy = nz * ux, vz = nx * uy - ny * ux;
      const ro = R * orbitScale * (0.94 + 0.08 * (s % 2));
      const satSpeed = (1.05 + 0.16 * s) * (s % 2 === 1 ? -1 : 1);
      const headA = t * satSpeed + s * 2.2;

      for (let k = 0; k < trailN; k++) {
        const frac = k / trailN;
        const a = headA - frac * 0.65 * Math.sign(satSpeed);
        const sx = (ux * Math.cos(a) + vx * Math.sin(a)) * ro;
        const sy = (uy * Math.cos(a) + vy * Math.sin(a)) * ro;
        const sz = vz * Math.sin(a) * ro;
        const [tx, ty, tz] = pt(sx, sy, sz);
        const depth = (tz / ro + 1) / 2;
        const isHead = k === 0;
        const r = isHead
          ? ((o.rBase ?? 0.72) * 1.45 + (o.rDepth ?? 1.45) * 1.05 * depth) * rs
          : ((o.rBase ?? 0.72) * 0.95 * (1 - frac * 0.72)) * rs;
        dots.push({
          x: tx,
          y: ty,
          z: tz,
          r,
          white: isHead ? 0.22 - 0.20 * depth : 0.58 - 0.32 * depth,
          a: isHead ? 0.75 + 0.25 * depth : (1 - frac) * 0.52 * (0.4 + 0.6 * depth)
        });
        if (isHead) {
          if (tz > 0) {
            dots.push({ x: tx, y: ty, z: tz - 0.2, r: r * 1.9, white: 0.0, a: 0.18 * depth });
          }
          if (syncPulse > 0.04) {
            lines.push({
              x1: tx,
              y1: ty,
              x2: cpx,
              y2: cpy,
              white: 0.38,
              a: 0.34 * syncPulse * (0.4 + 0.6 * depth),
              w: Math.max(0.55, (o.lineW ?? 0.7) * rs)
            });
            const sigU = Math.min(1, Math.max(0, (phase - 0.46) / 0.30));
            const qx = orbLerp(tx, cpx, sigU), qy = orbLerp(ty, cpy, sigU);
            dots.push({
              x: qx,
              y: qy,
              z: tz * (1 - sigU),
              r: ((o.rBase ?? 0.72) * 1.25 + 0.5 * syncPulse) * rs,
              white: 0.0,
              a: 0.85 * syncPulse
            });
          }
        }
      }
    }

    return orbFinalizeFrame(dots, lines, o.rMin);
  }

  function orbFrameTurbine(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.82;
    const pt = orbMakeProj(t * 0.14, 0.48, cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [];

    const burstPhase = orbFrac(t / 2.2);
    const pulseWave = Math.sin(burstPhase * Math.PI);
    const ringFlex = 0.96 + 0.06 * pulseWave;
    const sweepA1 = t * 2.55;
    const sweepA2 = sweepA1 + Math.PI;

    const outerN = Math.max(12, o.outerN ?? 28);
    const outerAngOff = t * 1.15 + 0.14 * Math.sin(t * 4.6);
    const outerR = R * 0.86 * ringFlex;
    for (let i = 0; i < outerN; i++) {
      const a = (i / outerN) * Math.PI * 2 + outerAngOff;
      const [px, py, z] = pt(Math.cos(a) * outerR, Math.sin(a) * 0.12 * outerR, Math.sin(a) * outerR);
      const depth = (z / outerR + 1) / 2;
      const d1 = orbAngleDelta(a, sweepA1), d2 = orbAngleDelta(a, sweepA2);
      const boost = Math.exp(-(d1 * d1) / 0.22) + Math.exp(-(d2 * d2) / 0.22);
      const r = ((o.rBase ?? 0.65) + (o.rDepth ?? 1.5) * depth) * (1 + 0.42 * boost) * rs;
      dots.push({
        x: px,
        y: py,
        z,
        r,
        white: Math.max(0.0, 0.48 - 0.36 * depth - 0.42 * boost),
        a: Math.min(1, 0.42 + 0.48 * depth + 0.35 * boost)
      });
    }

    const innerN = Math.max(8, o.innerN ?? 16);
    const innerAngOff = -t * 0.92;
    const innerR = R * 0.50 * (1.03 - 0.05 * pulseWave);
    const innerGlow = Math.exp(-(((burstPhase - 0.36) / 0.14) ** 2));
    for (let i = 0; i < innerN; i++) {
      const a = (i / innerN) * Math.PI * 2 + innerAngOff;
      const [px, py, z] = pt(Math.cos(a) * innerR, -Math.sin(a) * 0.18 * innerR, Math.sin(a) * innerR);
      const depth = (z / innerR + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z,
        r: ((o.rBase ?? 0.65) * 0.9 + (o.rDepth ?? 1.5) * 0.72 * depth + 0.35 * innerGlow * rs) * rs,
        white: Math.max(0.02, 0.46 - 0.34 * depth - 0.28 * innerGlow),
        a: Math.min(1, 0.45 + 0.45 * depth + 0.25 * innerGlow)
      });
    }

    const [hx, hy, hz] = pt(0, 0, 0);
    const hubR = ((o.rBase ?? 0.65) * 1.45 + 0.35 * innerGlow) * rs;
    dots.push({ x: hx, y: hy, z: hz, r: hubR, white: 0.08, a: 0.92 });
    dots.push({ x: hx, y: hy, z: hz - 0.2, r: hubR * 2.2, white: 0.0, a: 0.14 + 0.14 * innerGlow });

    return orbFinalizeFrame(dots, [], o.rMin);
  }

  function orbFrameBeacon(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.82;
    const pt = orbMakeProj(t * 0.22 + 0.18 * Math.sin(t * 0.85), 0.36, cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [];

    const breathPhase = orbFrac(t / 2.8);
    const breath = Math.pow(0.5 - 0.5 * Math.cos(t * 2.24), 1.6);

    if (size >= 30) {
      const ghostN = 32;
      for (let i = 0; i < ghostN; i++) {
        const d = orbFibDir(i, ghostN);
        const [px, py, z] = pt(d[0] * R * 0.86, d[1] * R * 0.86, d[2] * R * 0.86);
        const depth = (z / R + 1) / 2;
        dots.push({ x: px, y: py, z, r: 0.7 * rs, white: 0.74, a: 0.08 + 0.14 * depth });
      }
    }

    const arcDots = Math.max(6, o.arcDots ?? 14);
    const span = 1.78 + 0.38 * breath;
    const arcR = R * (0.78 + 0.07 * breath);
    const arcRot = t * 0.42;
    for (let arm = 0; arm < 2; arm++) {
      const centerA = arm * Math.PI + arcRot;
      for (let i = 0; i < arcDots; i++) {
        const u = i / (arcDots - 1) - 0.5;
        const a = centerA + u * span;
        const endTip = 1 - Math.abs(u) * 2;
        const tipBoost = Math.exp(-(endTip * endTip) / 0.18);
        const [px, py, z] = pt(Math.cos(a) * arcR, Math.sin(a * 2) * 0.06 * arcR, Math.sin(a) * arcR);
        const depth = (z / arcR + 1) / 2;
        dots.push({
          x: px,
          y: py,
          z,
          r: ((o.rBase ?? 0.68) * 0.92 + (o.rDepth ?? 1.4) * 0.75 * depth + 0.45 * tipBoost * rs) * rs,
          white: Math.max(0.02, 0.42 - 0.32 * depth - 0.25 * tipBoost),
          a: 0.38 + 0.52 * depth
        });
      }
    }

    const ripR = R * (0.20 + 0.62 * breathPhase);
    const ripAlpha = Math.sin(breathPhase * Math.PI) * 0.42;
    if (ripAlpha > 0.03) {
      const ripN = 14;
      for (let i = 0; i < ripN; i++) {
        const a = (i / ripN) * Math.PI * 2 + t * 0.2;
        const [px, py, z] = pt(Math.cos(a) * ripR, 0, Math.sin(a) * ripR);
        dots.push({ x: px, y: py, z, r: (o.rBase ?? 0.68) * 0.7 * rs, white: 0.18, a: ripAlpha });
      }
    }

    const coreN = Math.max(4, o.coreN ?? 8);
    const cR = R * (0.14 + 0.04 * breath);
    for (let i = 0; i < coreN; i++) {
      const d = orbFibDir(i, coreN);
      const [px, py, z] = pt(d[0] * cR, d[1] * cR, d[2] * cR);
      const depth = (z / cR + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z: z + 0.3,
        r: ((o.rBase ?? 0.68) * 0.85 + 0.4 * breath) * rs,
        white: 0.15 * (1 - breath) + 0.10 * (1 - depth),
        a: 0.68 + 0.30 * breath
      });
    }
    const [hx, hy, hz] = pt(0, 0, 0);
    const coreSize = Math.max(1.3, R * 0.15 * (0.9 + 0.2 * breath));
    dots.push({ x: hx, y: hy, z: hz + 0.5, r: coreSize, white: 0.02, a: 0.88 + 0.12 * breath });
    dots.push({ x: hx, y: hy, z: hz - 0.1, r: coreSize * 1.9, white: 0.0, a: 0.12 + 0.16 * breath });
    dots.push({ x: hx, y: hy, z: hz - 0.2, r: coreSize * 2.9, white: 0.0, a: 0.04 + 0.07 * breath });

    return orbFinalizeFrame(dots, [], o.rMin);
  }

  function orbFrameNebula(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.86;
    const pt = orbMakeProj(t * 0.28, 0.36 + 0.12 * Math.sin(t * 0.5), cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [];

    const gather = 0.5 - 0.5 * Math.cos(t * 1.31);
    const auroraLat = -1.1 + orbFrac(t / 4.8) * 2.2;
    const cloudN = Math.max(22, o.cloudN ?? 72);

    for (let i = 0; i < cloudN; i++) {
      const d = orbFibDir(i, cloudN);
      const lat = Math.asin(Math.max(-1, Math.min(1, d[1])));
      const lon = Math.atan2(d[2], d[0]);

      const n1 = orbVnoise(i * 0.37 + t * 0.24, 3.1) - 0.5;
      const n2 = orbVnoise(i * 0.53 + 11, t * 0.21) - 0.5;
      const rDiff = R * (0.42 + 0.44 * orbHashD(i, 4.7) + 0.20 * n1);
      const wDiff = 0.42 - 0.18 * orbHashD(i, 9.2);

      const rForm = R * 0.66 * (1 + 0.22 * Math.sin(3 * lon + t * 0.7) * Math.cos(2 * lat));
      const wForm = 0.12;

      const rr = orbLerp(rDiff, rForm, gather);
      const swirl = 0.5 * (wDiff + wForm) * t + ((wDiff - wForm) / (2 * 1.31)) * Math.sin(t * 1.31);
      const x0 = d[0] * Math.cos(swirl) - d[2] * Math.sin(swirl);
      const z0 = d[0] * Math.sin(swirl) + d[2] * Math.cos(swirl);
      const y0 = d[1] + (1 - gather) * 0.22 * n2;
      const len = Math.max(1e-6, Math.hypot(x0, y0, z0));

      const [px, py, z] = pt((x0 / len) * rr, (y0 / len) * rr, (z0 / len) * rr);
      const depth = (z / R + 1) / 2;

      const twinkle = 0.5 + 0.5 * Math.sin(t * 2.6 + i * 1.73);
      const aurora = gather > 0.45 ? Math.exp(-(((d[1] - auroraLat) / 0.28) ** 2)) * (gather - 0.45) / 0.55 : 0;
      const glow = Math.max(twinkle * (1 - gather) * 0.55, aurora);
      const r = ((o.rBase ?? 0.62) + (o.rDepth ?? 1.6) * depth + 0.55 * glow * rs) * rs;

      dots.push({
        x: px,
        y: py,
        z,
        r,
        white: Math.max(0.02, 0.56 - 0.44 * depth - 0.36 * glow),
        a: Math.min(1, 0.34 + 0.54 * depth + 0.22 * glow)
      });

      if (aurora > 0.65 && depth > 0.65 && i % 3 === 0) {
        dots.push({ x: px, y: py, z: z - 0.15, r: r * 1.9, white: 0.0, a: 0.18 * aurora });
      }
    }

    return orbFinalizeFrame(dots, [], o.rMin);
  }

  function orbFrameStepDone(size, t, o) {
    const cx = size / 2;
    const cy = size / 2;
    const rs = size / 20;
    const ringN = o.ringN ?? 18;
    const breathe = 1 + 0.02 * Math.sin(t * 1.6);
    const R = size * 0.41 * breathe;
    const dots = [];
    const lines = [];

    for (let i = 0; i < ringN; i++) {
      const a = (i / ringN) * Math.PI * 2 + t * 0.38;
      const wave = 0.5 + 0.5 * Math.cos(a - t * 1.8);
      dots.push({
        x: cx + Math.cos(a) * R,
        y: cy + Math.sin(a) * R,
        z: 0.1,
        r: (0.58 + 0.42 * wave) * rs,
        white: 0.25 * (1 - wave),
        a: 0.34 + 0.52 * wave
      });
    }

    const p0 = [cx - size * 0.21, cy + size * 0.02];
    const p1 = [cx - size * 0.04, cy + size * 0.18];
    const p2 = [cx + size * 0.23, cy - size * 0.16];
    lines.push(
      { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], white: 0.06, a: 0.9, w: Math.max(1.1, 1.35 * rs) },
      { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], white: 0.06, a: 0.9, w: Math.max(1.1, 1.35 * rs) }
    );

    const sweepPos = orbFrac(t * 0.34) * 1.6 - 0.3;
    const checkDots = 9;
    for (let i = 0; i < checkDots; i++) {
      const u = i / (checkDots - 1);
      const px = u < 0.4
        ? orbLerp(p0[0], p1[0], u / 0.4)
        : orbLerp(p1[0], p2[0], (u - 0.4) / 0.6);
      const py = u < 0.4
        ? orbLerp(p0[1], p1[1], u / 0.4)
        : orbLerp(p1[1], p2[1], (u - 0.4) / 0.6);
      const glow = Math.max(0, 1 - Math.abs(u - sweepPos) / 0.28);
      dots.push({
        x: px,
        y: py,
        z: 0.5,
        r: (0.7 + 0.48 * glow) * rs,
        white: 0.12 * (1 - glow),
        a: 0.78 + 0.22 * glow
      });
    }

    return orbFinalizeFrame(dots, lines, o.rMin);
  }

  function orbFrameStepPending(size, t, o) {
    const cx = size / 2;
    const cy = size / 2;
    const rs = size / 20;
    const ringN = o.ringN ?? 16;
    const breathe = 1 + 0.035 * Math.sin(t * 1.4);
    const R = size * 0.39 * breathe;
    const dots = [];

    for (let i = 0; i < ringN; i++) {
      const a = (i / ringN) * Math.PI * 2 + t * 0.18;
      const wave = 0.5 + 0.5 * Math.cos(a - t * 0.95);
      dots.push({
        x: cx + Math.cos(a) * R,
        y: cy + Math.sin(a) * R,
        z: 0.1,
        r: (0.52 + 0.32 * wave) * rs,
        white: 0.28 - 0.18 * wave,
        a: 0.22 + 0.34 * wave
      });
    }

    return orbFinalizeFrame(dots, [], o.rMin);
  }

  const ORB_MODE_FRAMES = {
    orbits: orbFrameOrbits,
    globe: orbFrameGlobe,
    rubik: orbFrameRubik,
    wave: orbFrameWave,
    web: orbFrameWeb,
    braid: orbFrameBraid,
    ribbon: orbFrameRibbon,
    ring: orbFrameRibbon,
    morph: orbFrameMorph,
    swarm: orbFrameSwarm,
    turbine: orbFrameTurbine,
    beacon: orbFrameBeacon,
    nebula: orbFrameNebula,
    step_done: orbFrameStepDone,
    step_pending: orbFrameStepPending
  };
  const orbPresetCache = new Map();
  function resolveOrbPreset(orbState, size) {
    const cleanState = INTERNAL_ORB_STATES.has(orbState) ? orbState : 'working';
    const key = `${cleanState}-${size}`;
    const hit = orbPresetCache.get(key);
    if (hit) return hit;
    const mode = ORB_STATE_TO_MODE[cleanState];
    const preset = ORB_PRESETS[mode][size] || ORB_PRESETS[mode][20];
    let opts = { ...ORB_BASE_PROFILES[mode] };
    if (preset.count !== 1) opts = orbScaleCounts(opts, preset.count);
    if (preset.size !== 1) opts = orbScaleRadii(opts, preset.size);
    if (preset.extra) opts = { ...opts, ...preset.extra };
    const resolved = { mode, speed: preset.speed, opts, frameFn: ORB_MODE_FRAMES[mode] };
    orbPresetCache.set(key, resolved);
    return resolved;
  }

  function resolveOrbInkSpec(orbState = 'working') {
    const glassOn = document.documentElement.dataset.aglgGlass === 'on';
    const colorMode = document.documentElement.dataset.aglgColorMode || resolveColorMode();
    if (glassOn) {
      return {
        dark: true,
        tint: colorMode === 'dark' ? { r: 244, g: 242, b: 237 } : { r: 252, g: 251, b: 248 }
      };
    }
    return {
      dark: colorMode === 'dark',
      tint: colorMode === 'dark' ? { r: 244, g: 242, b: 237 } : { r: 29, g: 28, b: 26 }
    };
  }

  const orbInstances = new Set();
  const orbReducedMq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let orbReduced = Boolean(orbReducedMq?.matches);
  let orbRaf = 0;

  function paintOrbEntry(entry, nowMs) {
    const ctx = entry.ctx;
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(entry.size * dpr);
    if (entry.canvas.width !== targetW || entry.canvas.height !== targetW) {
      entry.canvas.width = targetW;
      entry.canvas.height = targetW;
    }
    const { speed, opts, frameFn } = resolveOrbPreset(entry.orbState, entry.size);
    const { dark, tint } = resolveOrbInkSpec(entry.orbState);
    const tSec = orbReduced ? 0.6 : (nowMs / 1000) * speed;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, entry.size, entry.size);
    orbPaintFrame(ctx, frameFn(entry.size, tSec, opts), dark, tint);
  }

  function updateOrbScheduler() {
    if (state.disposed) {
      if (orbRaf) { cancelAnimationFrame(orbRaf); orbRaf = 0; }
      return;
    }
    for (const entry of [...orbInstances]) {
      if (!entry.mounted && entry.canvas.isConnected) {
        entry.mounted = true;
        orbIo?.observe?.(entry.canvas);
      } else if (entry.mounted && !entry.canvas.isConnected) {
        orbIo?.unobserve?.(entry.canvas);
        orbInstances.delete(entry);
      }
    }
    if (orbReduced || document.hidden) {
      if (orbRaf) { cancelAnimationFrame(orbRaf); orbRaf = 0; }
      if (orbReduced) {
        const now = performance.now();
        for (const entry of orbInstances) {
          if (entry.visible) paintOrbEntry(entry, now);
        }
      }
      return;
    }
    let anyVisible = false;
    for (const entry of orbInstances) {
      if (entry.visible) { anyVisible = true; break; }
    }
    if (!anyVisible) {
      if (orbRaf) { cancelAnimationFrame(orbRaf); orbRaf = 0; }
      return;
    }
    if (!orbRaf) {
      const tick = now => {
        orbRaf = 0;
        if (state.disposed || orbReduced || document.hidden) return;
        let active = 0;
        for (const entry of [...orbInstances]) {
          if (!entry.mounted && entry.canvas.isConnected) {
            entry.mounted = true;
            orbIo?.observe?.(entry.canvas);
          } else if (entry.mounted && !entry.canvas.isConnected) {
            orbIo?.unobserve?.(entry.canvas);
            orbInstances.delete(entry);
            continue;
          }
          if (!entry.visible) continue;
          paintOrbEntry(entry, now);
          active++;
        }
        if (active > 0) orbRaf = requestAnimationFrame(tick);
      };
      orbRaf = requestAnimationFrame(tick);
    }
  }

  function refreshAllOrbThemes() {
    const now = performance.now();
    for (const entry of orbInstances) {
      if (entry.canvas.isConnected && entry.visible) paintOrbEntry(entry, now);
    }
  }

  const orbIo = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        for (const item of entries) {
          const entry = item.target.__aglgOrbEntry;
          if (entry) entry.visible = item.isIntersecting;
        }
        updateOrbScheduler();
      })
    : null;

  const onOrbVisibility = () => updateOrbScheduler();
  document.addEventListener('visibilitychange', onOrbVisibility);
  cleanupFns.push(() => document.removeEventListener('visibilitychange', onOrbVisibility));

  if (orbReducedMq) {
    const onReducedChange = e => {
      orbReduced = e.matches;
      updateOrbScheduler();
    };
    orbReducedMq.addEventListener('change', onReducedChange);
    cleanupFns.push(() => orbReducedMq.removeEventListener('change', onReducedChange));
  }

  function createOrbCanvas(orbState, size = 20) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = `width:${size}px;height:${size}px;display:block;`;
    const entry = {
      canvas,
      ctx: canvas.getContext('2d'),
      size,
      orbState: INTERNAL_ORB_STATES.has(orbState) ? orbState : 'working',
      visible: true,
      mounted: false
    };
    canvas.__aglgOrbEntry = entry;
    orbInstances.add(entry);
    paintOrbEntry(entry, performance.now());
    queueMicrotask(() => {
      if (state.disposed) return;
      if (canvas.isConnected) {
        entry.mounted = true;
        orbIo?.observe?.(canvas);
        updateOrbScheduler();
      } else {
        orbInstances.delete(entry);
      }
    });
    return {
      canvas,
      setState(nextState) {
        const clean = INTERNAL_ORB_STATES.has(nextState) ? nextState : 'working';
        if (entry.orbState === clean) return;
        entry.orbState = clean;
        if (orbReduced || !entry.visible) paintOrbEntry(entry, performance.now());
      },
      destroy() {
        orbIo?.unobserve?.(canvas);
        orbInstances.delete(entry);
        canvas.remove();
        updateOrbScheduler();
      }
    };
  }

  function inferOrbStateFromText(text, hostEl = null) {
    const raw = (text || '').trim();
    const low = raw.toLowerCase();
    if (
      hostEl?.classList?.contains('image-gen-shimmer-yellow')
      || hostEl?.classList?.contains('image-gen-shimmer-banana')
      || /image|nano banana|video|audio|music|draw|paint|render|生图|画图|绘图|图像|视频|音频/.test(low)
    ) {
      return 'imagining';
    }
    if (/approv|confirm|permission|blocked|awaiting|waiting for your|need.*input|审批|批准|确认|阻塞|等待.*回复|等待.*授权/.test(low)) return 'awaiting';
    if (/subagent|swarm|worker|parallel|workflow|background task|delegat|子代理|智能体|蜂群|协作|并行|后台任务/.test(low)) return 'swarming';
    if (/command|terminal|shell|exec|\brun\b|running |test|pytest|npm|pnpm|yarn|cargo|build|compile|deploy|install|命令|终端|测试|执行|运行|构建|部署|安装/.test(low)) return 'executing';
    if (/timer|schedule|countdown|cron|standby|breath|计时|定时|倒计时|待命/.test(low)) return 'breathing';
    if (
      hostEl?.closest?.('[data-testid="browser-subagent-step"], [data-testid="computer-subagent-step"]')
      || /search|grep|find|read|inspect|browse|fetch|list|check|lookup|检索|搜索|读取|查找|查看|浏览/.test(low)
    ) {
      return 'searching';
    }
    if (/solve|analy|reason|plan|debug|think|evaluat|verif|diagnos|推理|分析|规划|排查|求解|思考/.test(low)) return 'solving';
    if (/connect|call|tool|mcp|连接|调用|工具/.test(low)) return 'connecting';
    if (/edit|write|creat|compos|updat|patch|draft|编写|修改|生成|撰写|创建/.test(low)) return 'composing';
    if (/weav|synthes|summar|compact|merg|整理|汇总|压缩|编织/.test(low)) return 'weaving';
    if (/design|styl|glass|layout|ui|theme|shap|设计|样式|布局|主题/.test(low)) return 'shaping';
    if (/wait|listen|idle|等待|监听/.test(low)) return 'listening';
    return 'working';
  }

  function findRunningProjectInfo(label) {
    if (!label) return null;
    if (Object.prototype.hasOwnProperty.call(state.runningProjects, label)) {
      return state.runningProjects[label];
    }
    const lower = label.toLowerCase();
    for (const [key, val] of Object.entries(state.runningProjects)) {
      if (key.toLowerCase() === lower) return val;
    }
    return null;
  }

  globalThis.__aglgApplyRunningProjects = payload => {
    if (state.disposed) return;
    state.runningProjectsRpcUnsupported = false;
    const next = payload && typeof payload.projects === 'object' && payload.projects !== null
      ? payload.projects
      : {};
    const json = JSON.stringify(next);
    if (json === state.runningProjectsJson) return;
    state.runningProjects = next;
    state.runningProjectsJson = json;
    mountThinkingOrbs();
  };

  async function refreshRunningProjects() {
    if (state.disposed || document.hidden || state.runningProjectsRpcUnsupported) return;
    if (!state.settings.enabled || !state.settings.orbsEnabled || !state.settings.orbsSidebarEnabled) return;
    try {
      const res = await callHost('telemetry.runningProjects', {});
      globalThis.__aglgApplyRunningProjects?.(res);
    } catch (err) {
      if (/Unknown RPC method/i.test(String(err?.message || ''))) {
        state.runningProjectsRpcUnsupported = true;
      }
    }
  }

  function isNativeLeadingOrbIcon(node) {
    if (!node || node.nodeType !== 1 || node.dataset?.aglgRoot || node.closest?.('.aglg-shell')) return false;
    if (node.tagName === 'svg' || node.tagName === 'SVG') return true;
    if (node.tagName === 'IMG') {
      const testId = node.getAttribute('data-testid') || '';
      const width = Number(node.getAttribute('width') || 0);
      if (/-favicon$/i.test(testId)
        || node.closest?.('[data-testid="idle-status-text"], [data-testid="browser-subagent-step"]')
        || (width > 0 && width <= 24)) {
        return true;
      }
    }
    if (node.classList?.contains('google-symbols')) return true;
    if (node.matches?.('[data-testid="status-loading-spinner"], [data-testid="status-task-running"]')) return true;
    return false;
  }

  function mountThinkingOrbs() {
    const allowChat = Boolean(state.settings.enabled && state.settings.orbsEnabled && state.settings.orbsChatEnabled);
    const allowSidebar = Boolean(state.settings.enabled && state.settings.orbsEnabled && state.settings.orbsSidebarEnabled);
    document.documentElement.dataset.aglgOrbsChat = allowChat ? 'on' : 'off';
    document.documentElement.dataset.aglgOrbsSidebar = allowSidebar ? 'on' : 'off';

    // Prune detached or disabled chat orbs
    for (const slot of document.querySelectorAll('[data-aglg-root="orb-chat"]')) {
      const next = slot.nextElementSibling;
      const isFeedCardWithSpinner = allowSidebar
        && next?.parentElement?.matches?.('[data-testid="feed-card-now-doing"]')
        && next.parentElement.previousElementSibling?.matches?.('[data-testid="status-loading-spinner"]');
      if (!allowChat || !next || !next.classList?.contains('animate-shimmer-text') || isFeedCardWithSpinner) {
        slot.firstElementChild?.__aglgOrbHandle?.destroy?.();
        slot.remove();
      }
    }

    const hiddenNativeIcons = new Set();
    if (allowChat) {
      for (const shimmerEl of document.querySelectorAll('.animate-shimmer-text')) {
        if (shimmerEl.closest('.aglg-shell')) continue;
        const parent = shimmerEl.parentElement;
        if (!parent) continue;
        if (allowSidebar
          && parent.matches?.('[data-testid="feed-card-now-doing"]')
          && parent.previousElementSibling?.matches?.('[data-testid="status-loading-spinner"]')) {
          continue;
        }
        const targetState = state.settings.orbsMode === 'auto'
          ? inferOrbStateFromText(shimmerEl.textContent, shimmerEl)
          : state.settings.orbsMode;
        const prev = shimmerEl.previousElementSibling;
        if (prev?.dataset?.aglgRoot === 'orb-chat') {
          prev.firstElementChild?.__aglgOrbHandle?.setState?.(targetState);
          const leading = prev.previousElementSibling;
          if (isNativeLeadingOrbIcon(leading)) {
            leading.dataset.aglgOrbHidden = '1';
            hiddenNativeIcons.add(leading);
          }
          continue;
        }
        if (isNativeLeadingOrbIcon(prev)) {
          prev.dataset.aglgOrbHidden = '1';
          hiddenNativeIcons.add(prev);
        }
        const slot = el('span', { className: 'aglg-orb-slot aglg-orb-chat', 'data-aglg-root': 'orb-chat', 'aria-hidden': 'true' });
        const handle = createOrbCanvas(targetState, 20);
        handle.canvas.__aglgOrbHandle = handle;
        slot.append(handle.canvas);
        parent.insertBefore(slot, shimmerEl);
      }
    }

    for (const node of document.querySelectorAll('[data-aglg-orb-hidden="1"]')) {
      if (!hiddenNativeIcons.has(node)) {
        delete node.dataset.aglgOrbHidden;
      }
    }

    const isSuppressedSpinner = elNode => elNode.dataset?.aglgOrbHidden === '1'
      || (allowChat && Boolean(elNode.closest?.('li[data-testid="step-plan-item"] > span:first-child')));

    // Sidebar status spinners (hide host SVG via CSS attribute rather than mutating React nodes)
    for (const host of document.querySelectorAll('[data-aglg-orb-replaced="1"]')) {
      if (!allowSidebar || !host.matches('[data-testid="status-loading-spinner"]') || isSuppressedSpinner(host)) {
        delete host.dataset.aglgOrbReplaced;
        const child = host.querySelector(':scope > [data-aglg-root="orb-sidebar"]');
        if (child) {
          child.firstElementChild?.__aglgOrbHandle?.destroy?.();
          child.remove();
        }
      }
    }

    if (allowSidebar) {
      const targetState = state.settings.orbsMode === 'auto' ? 'working' : state.settings.orbsMode;
      for (const spinner of document.querySelectorAll('[data-testid="status-loading-spinner"]')) {
        if (spinner.closest('.aglg-shell') || isSuppressedSpinner(spinner)) continue;
        spinner.dataset.aglgOrbReplaced = '1';
        const existing = spinner.querySelector(':scope > [data-aglg-root="orb-sidebar"]');
        if (existing) {
          existing.firstElementChild?.__aglgOrbHandle?.setState?.(targetState);
          continue;
        }
        const slot = el('span', { className: 'aglg-orb-slot aglg-orb-sidebar', 'data-aglg-root': 'orb-sidebar', 'aria-hidden': 'true' });
        const handle = createOrbCanvas(targetState, 20);
        handle.canvas.__aglgOrbHandle = handle;
        slot.append(handle.canvas);
        spinner.append(slot);
      }
    }

    // Collapsed project folder Thinking Orbs
    for (const slot of document.querySelectorAll('[data-aglg-root="orb-project"]')) {
      const container = slot.closest('[data-testid="project-header-container"]');
      const btn = container?.querySelector('button[data-testid="project-header"]');
      const label = (btn?.getAttribute('data-project-label') || btn?.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim();
      const info = allowSidebar && btn && btn.getAttribute('aria-expanded') === 'false' ? findRunningProjectInfo(label) : null;
      if (!info || info.count <= 0) {
        slot.querySelector('canvas')?.__aglgOrbHandle?.destroy?.();
        slot.remove();
        if (container) delete container.dataset.aglgProjectRunning;
      }
    }

    if (!allowSidebar) {
      for (const elNode of document.querySelectorAll('[data-aglg-project-running]')) {
        delete elNode.dataset.aglgProjectRunning;
      }
    } else {
      const targetState = state.settings.orbsMode === 'auto' ? 'working' : state.settings.orbsMode;
      for (const btn of document.querySelectorAll('button[data-testid="project-header"]')) {
        if (btn.closest('.aglg-shell')) continue;
        const container = btn.closest('[data-testid="project-header-container"]');
        if (!container) continue;
        const isCollapsed = btn.getAttribute('aria-expanded') === 'false';
        const label = (btn.getAttribute('data-project-label') || btn.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim();
        const info = isCollapsed ? findRunningProjectInfo(label) : null;
        if (!info || info.count <= 0) {
          delete container.dataset.aglgProjectRunning;
          continue;
        }
        container.dataset.aglgProjectRunning = info.count > 1 ? 'multi' : '1';
        let slot = container.querySelector(':scope > [data-aglg-root="orb-project"]');
        if (slot) {
          slot.querySelector('canvas')?.__aglgOrbHandle?.setState?.(targetState);
          const countEl = slot.querySelector('.aglg-orb-project-count');
          if (info.count > 1) {
            if (countEl) {
              if (countEl.textContent !== String(info.count)) countEl.textContent = String(info.count);
            } else {
              slot.prepend(el('span', { className: 'aglg-orb-project-count' }, String(info.count)));
            }
          } else {
            countEl?.remove();
          }
          continue;
        }
        slot = el('span', { className: 'aglg-orb-slot aglg-orb-project', 'data-aglg-root': 'orb-project', 'aria-hidden': 'true' });
        if (info.count > 1) {
          slot.append(el('span', { className: 'aglg-orb-project-count' }, String(info.count)));
        }
        const handle = createOrbCanvas(targetState, 20);
        handle.canvas.__aglgOrbHandle = handle;
        slot.append(handle.canvas);
        container.append(slot);
      }
    }

    // Step-plan checklist orbs (done / in_progress / pending)
    const STEP_ORB_STATUSES = new Set(['done', 'in_progress', 'pending']);
    for (const host of document.querySelectorAll('[data-aglg-step-orb="1"]')) {
      const item = host.closest('li[data-testid="step-plan-item"]');
      const st = item?.getAttribute('data-status') || '';
      if (!allowChat || !item || !STEP_ORB_STATUSES.has(st)) {
        delete host.dataset.aglgStepOrb;
        const child = host.querySelector(':scope > [data-aglg-root="orb-step"]');
        if (child) {
          child.firstElementChild?.__aglgOrbHandle?.destroy?.();
          child.remove();
        }
      }
    }

    if (allowChat) {
      for (const item of document.querySelectorAll('li[data-testid="step-plan-item"]')) {
        if (item.closest('.aglg-shell')) continue;
        const st = item.getAttribute('data-status') || '';
        if (!STEP_ORB_STATUSES.has(st)) continue;
        const iconWrap = item.querySelector(':scope > span:first-child');
        if (!iconWrap) continue;
        const targetState = st === 'done'
          ? 'step_done'
          : st === 'pending'
            ? 'step_pending'
            : (state.settings.orbsMode === 'auto' ? inferOrbStateFromText(item.textContent) : state.settings.orbsMode);
        iconWrap.dataset.aglgStepOrb = '1';
        const existing = iconWrap.querySelector(':scope > [data-aglg-root="orb-step"]');
        if (existing) {
          existing.firstElementChild?.__aglgOrbHandle?.setState?.(targetState);
          continue;
        }
        const slot = el('span', { className: 'aglg-orb-slot aglg-orb-step', 'data-aglg-root': 'orb-step', 'aria-hidden': 'true' });
        const handle = createOrbCanvas(targetState, 18);
        handle.canvas.__aglgOrbHandle = handle;
        slot.append(handle.canvas);
        iconWrap.append(slot);
      }
    }

    updateOrbScheduler();
  }

  function scheduleTelemetryRefresh(delayMs = 1100) {
    if (state.disposed) return;
    if (state.telemetryTimer !== null) clearTimeout(state.telemetryTimer);
    state.telemetryTimer = setTimeout(() => {
      state.telemetryTimer = null;
      const now = Date.now();
      if (now - state.lastTelemetryFetchMs < 1500) return;
      void refreshActiveTelemetry();
    }, delayMs);
  }

  // ---------------------------------------------------------------------------
  // Active Conversation & Account Detection (strictly read-only DOM inspection)
  // ---------------------------------------------------------------------------
  function detectConversationId(card) {
    const scopeAttr = card?.closest?.('[data-conversation-id]')?.getAttribute?.('data-conversation-id');
    if (scopeAttr && UUID_RE.test(scopeAttr)) return scopeAttr.match(UUID_RE)[0];
    const pathMatch = `${location.pathname}${location.search}`.match(UUID_RE);
    if (pathMatch) return pathMatch[0];
    return '';
  }

  function detectAccountDisplay() {
    if (state.settings.accountLabel) return state.settings.accountLabel;
    if (state.lastKnownAccount) return state.lastKnownAccount;
    const emailEl = document.querySelector('[data-testid*="account"], [data-testid*="profile"], [aria-label*="@"]');
    const txt = (emailEl?.getAttribute?.('aria-label') || emailEl?.textContent || '').trim();
    const match = txt.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (match) {
      state.lastKnownAccount = match[0];
      return match[0];
    }
    return '本机账号';
  }

  // ---------------------------------------------------------------------------
  // Figure 1: Composer Telemetry Capsules (Context Ring & tok/s)
  // ---------------------------------------------------------------------------
  function buildContextSvg(percent) {
    const r = 5.5;
    const c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(100, Number(percent) || 0));
    const offset = c * (1 - pct / 100);
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', class: 'aglg-ring-svg', 'aria-hidden': 'true' },
      svgEl('circle', { cx: '8', cy: '8', r: String(r), class: 'aglg-ring-track' }),
      svgEl('circle', {
        cx: '8',
        cy: '8',
        r: String(r),
        class: 'aglg-ring-fill',
        'stroke-dasharray': c.toFixed(2),
        'stroke-dashoffset': offset.toFixed(2)
      })
    );
  }

  function buildSpeedSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', class: 'aglg-speed-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M3.2 11.5a5.5 5.5 0 1 1 9.6 0' }),
      svgEl('path', { d: 'M8 8.5l2.6-2.8' }),
      svgEl('circle', { cx: '8', cy: '9.2', r: '0.9', fill: 'currentColor', stroke: 'none' })
    );
  }

  function dismissAnimatedEl(node, { immediate = false, durationMs = 160, onDone = null } = {}) {
    if (!node) {
      onDone?.();
      return;
    }
    if (immediate || state.disposed || isReducedMotion() || !node.isConnected) {
      node.remove();
      onDone?.();
      return;
    }
    if (node.dataset.aglgClosing === '1') return;
    node.dataset.aglgClosing = '1';
    node.style.pointerEvents = 'none';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      node.removeEventListener('animationend', onAnimEnd);
      node.remove();
      onDone?.();
    };
    const onAnimEnd = ev => {
      if (ev.target === node || ev.target?.parentElement === node) {
        finish();
      }
    };
    const timer = setTimeout(finish, durationMs + 70);
    node.addEventListener('animationend', onAnimEnd);
  }

  function closePopover(immediate = false) {
    if (!state.activePopover) return;
    const pop = state.activePopover;
    state.activePopover = null;
    pop.anchorEl?.setAttribute?.('aria-expanded', 'false');
    dismissAnimatedEl(pop.el, { immediate, durationMs: 140 });
  }

  function closeDropdown(immediate = false) {
    if (!state.activeDropdown) return;
    const dd = state.activeDropdown;
    state.activeDropdown = null;
    dd.triggerEl?.setAttribute?.('aria-expanded', 'false');
    dd.onClose?.();
    dismissAnimatedEl(dd.menuEl, { immediate, durationMs: 130 });
  }

  function createGlassSelect({ value, options = [], ariaLabel = '', minMenuWidth = 156, onChange, onPreview, onPreviewEnd } = {}) {
    let currentValue = value;
    const initialOpt = options.find(o => o.value === currentValue) || options[0];
    const valueEl = el('span', { className: 'aglg-select-value' }, initialOpt?.label || '');
    const chevronEl = svgEl(
      'svg',
      { viewBox: '0 0 12 12', width: '12', height: '12', class: 'aglg-select-chevron', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M3 4.5L6 7.5L9 4.5' })
    );

    const triggerEl = el('button', {
      type: 'button',
      className: 'aglg-select-trigger',
      role: 'combobox',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false',
      'aria-label': ariaLabel || undefined,
      onClick: e => {
        e.stopPropagation();
        if (state.activeDropdown?.triggerEl === triggerEl) {
          closeDropdown();
          return;
        }
        closePopover();
        closeDropdown();

        const menuEl = el('div', {
          className: 'aglg-dropdown-menu',
          role: 'listbox',
          'data-aglg-root': 'dropdown',
          'aria-label': ariaLabel || undefined,
          onMouseleave: () => onPreviewEnd?.()
        }, ...options.map(opt => {
          const isSelected = opt.value === currentValue;
          return el('button', {
            type: 'button',
            className: 'aglg-dropdown-item',
            role: 'option',
            'aria-selected': isSelected ? 'true' : 'false',
            onMouseenter: () => onPreview?.(opt.value),
            onClick: ev => {
              ev.stopPropagation();
              currentValue = opt.value;
              valueEl.textContent = opt.label;
              closeDropdown();
              onChange?.(opt.value);
            }
          },
            el('span', { className: 'aglg-dropdown-label' }, opt.label),
            isSelected
              ? svgEl(
                  'svg',
                  { viewBox: '0 0 12 12', width: '12', height: '12', class: 'aglg-dropdown-check', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
                  svgEl('path', { d: 'M2.5 6.2L5 8.7L9.5 3.5' })
                )
              : null
          );
        }));

        document.body.append(menuEl);
        const rect = triggerEl.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        menuEl.style.minWidth = `${Math.max(Math.round(rect.width), minMenuWidth)}px`;
        const menuRect = menuEl.getBoundingClientRect();
        const left = Math.max(12, Math.min(vw - menuRect.width - 12, rect.left));
        const spaceBelow = vh - rect.bottom - 12;
        const openAbove = spaceBelow < menuRect.height && rect.top - 12 > spaceBelow;
        menuEl.style.left = `${Math.round(left)}px`;
        menuEl.dataset.aglgPlacement = openAbove ? 'top' : 'bottom';
        if (openAbove) {
          menuEl.style.bottom = `${Math.round(vh - rect.top + 6)}px`;
        } else {
          menuEl.style.top = `${Math.round(rect.bottom + 6)}px`;
        }

        triggerEl.setAttribute('aria-expanded', 'true');
        state.activeDropdown = { triggerEl, menuEl, onClose: onPreviewEnd };
      }
    }, valueEl, chevronEl);

    return triggerEl;
  }

  function positionPopover(popEl, anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    const popW = Math.min(320, window.innerWidth - 24);
    let left = Math.max(12, Math.min(window.innerWidth - popW - 12, rect.left));
    popEl.style.left = `${left}px`;
    popEl.style.bottom = `${Math.max(12, window.innerHeight - rect.top + 8)}px`;
  }

  function openPopover(kind, anchorEl, convId) {
    if (state.activePopover && state.activePopover.kind === kind && state.activePopover.anchorEl === anchorEl) {
      closePopover();
      return;
    }
    closePopover();
    closeDropdown();
    anchorEl.setAttribute('aria-expanded', 'true');

    const popEl = el('div', { className: 'aglg-popover', role: 'dialog', 'aria-label': kind === 'context' ? '上下文窗口明细' : '生成速度与缓存统计' });
    renderPopoverContent(popEl, kind, convId);
    document.body.append(popEl);
    positionPopover(popEl, anchorEl);
    state.activePopover = { kind, anchorEl, convId, el: popEl };
    void refreshActiveTelemetry();
  }

  function renderPopoverContent(popEl, kind, convId) {
    const data = state.convCache.get(convId || '__latest__');
    popEl.replaceChildren();
    if (!data) {
      popEl.append(el('div', { className: 'aglg-muted' }, '正在读取本地会话遥测...'));
      return;
    }

    if (kind === 'context') {
      const ctx = data.context;
      const pctText = ctx.compacted ? `≈${ctx.percent.toFixed(1)}%` : `${ctx.percent.toFixed(1)}%`;
      const tokensText = `${ctx.compacted ? '≈' : ''}${fmtTokens(ctx.usedTokens)} / ${fmtTokens(ctx.maxTokens)}`;
      const badgeEl = ctx.compacted
        ? el('span', { className: 'aglg-pop-badge', 'data-tone': 'info' }, '刚完成压缩（估）')
        : (ctx.compactionCount > 0
            ? el('span', { className: 'aglg-pop-badge' }, `已压缩 ${ctx.compactionCount} 次`)
            : null);

      popEl.append(
        el('div', { className: 'aglg-pop-head' },
          el('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
            el('span', { className: 'aglg-pop-title' }, '上下文窗口'),
            badgeEl
          ),
          el('span', { className: 'aglg-pop-sub' }, `${pctText} · ${tokensText}`)
        ),
        el('div', { className: 'aglg-ctx-bar' },
          el('span', { style: { width: `${Math.min(100, ctx.percent)}%` } })
        )
      );
      if (ctx.categories?.length) {
        for (const cat of ctx.categories) {
          popEl.append(
            el('div', { className: 'aglg-pop-row' },
              el('span', { className: 'aglg-pop-label' }, cat.label),
              el('span', { className: 'aglg-pop-val' }, fmtTokens(cat.tokens))
            )
          );
        }
      } else {
        popEl.append(el('div', { className: 'aglg-muted' }, '当前会话暂无分段上下文详情'));
      }
      if (ctx.compacted) {
        const preHint = ctx.preCompactPercent != null ? `（原 ${ctx.preCompactPercent}% → 约 ${ctx.percent}%）` : '';
        popEl.append(
          el('div', { className: 'aglg-muted', style: { marginTop: '6px' } }, `刚完成上下文压缩${preHint}，下次发消息后更新为精确值`)
        );
      }
      if (data.modelName) {
        popEl.append(
          el('div', { className: 'aglg-pop-row', style: { marginTop: '6px', borderTop: '1px solid var(--studio-line-faint)', paddingTop: '6px' } },
            el('span', { className: 'aglg-pop-label' }, '当前模型'),
            el('span', { className: 'aglg-pop-val' }, data.modelName)
          )
        );
      }
      return;
    }

    const sp = data.speed;
    popEl.append(
      el('div', { className: 'aglg-pop-head' },
        el('span', { className: 'aglg-pop-title' }, '生成速度与缓存'),
        el('span', { className: 'aglg-pop-sub' }, sp.latestTokPerSec ? `${sp.latestTokPerSec} tok/s` : '暂无速率')
      ),
      el('div', { className: 'aglg-pop-row' },
        el('span', { className: 'aglg-pop-label' }, '平均输出速度'),
        el('span', { className: 'aglg-pop-val' }, sp.avgTokPerSec ? `${sp.avgTokPerSec} tok/s` : '-')
      ),
      el('div', { className: 'aglg-pop-row' },
        el('span', { className: 'aglg-pop-label' }, '首字延迟 (TTFT)'),
        el('span', { className: 'aglg-pop-val' }, sp.latestTtftMs ? `${sp.latestTtftMs} ms` : '-')
      ),
      el('div', { className: 'aglg-pop-row' },
        el('span', { className: 'aglg-pop-label' }, '缓存命中率'),
        el('span', { className: 'aglg-pop-val' }, `${sp.cacheHitRate}%`)
      ),
      el('div', { className: 'aglg-pop-row' },
        el('span', { className: 'aglg-pop-label' }, '累计输入 / 缓存 / 输出'),
        el('span', { className: 'aglg-pop-val' }, `${fmtTokens(sp.totalInputTokens)} / ${fmtTokens(sp.totalCacheReadTokens)} / ${fmtTokens(sp.totalOutputTokens)}`)
      )
    );

    if (sp.recentSpeeds?.length > 1) {
      const maxSp = Math.max(...sp.recentSpeeds.map(x => x.speed), 1);
      popEl.append(
        el('div', { className: 'aglg-sparkline', title: '近期请求输出速率趋势' },
          ...sp.recentSpeeds.map(item =>
            el('span', {
              style: { height: `${Math.max(15, Math.round((item.speed / maxSp) * 100))}%` },
              title: `${item.speed} tok/s (${item.modelName || '模型'})`
            })
          )
        )
      );
    }
  }

  function updateComposerGroup(group, convId) {
    const data = state.convCache.get(convId || '__latest__');
    const ctxBtn = group.querySelector('[data-aglg-pill="context"]');
    const speedBtn = group.querySelector('[data-aglg-pill="speed"]');

    if (ctxBtn) {
      const hideCtx = !state.settings.showContextRing;
      if (ctxBtn.hidden !== hideCtx) ctxBtn.hidden = hideCtx;
      if (data) {
        const pct = data.context.percent;
        const pctStr = data.context.compacted ? `≈${pct.toFixed(1)}%` : `${pct.toFixed(1)}%`;
        const tone = pct >= 85 ? 'danger' : pct >= 65 ? 'warn' : 'ok';
        if (group.dataset.lastPct !== pctStr || group.dataset.lastTone !== tone) {
          group.dataset.lastPct = pctStr;
          group.dataset.lastTone = tone;
          ctxBtn.setAttribute('data-tone', tone);
          const svg = ctxBtn.querySelector('.aglg-ring-fill');
          if (svg) {
            const r = 5.5;
            const c = 2 * Math.PI * r;
            svg.setAttribute('stroke-dashoffset', (c * (1 - pct / 100)).toFixed(2));
          }
          const label = ctxBtn.querySelector('.aglg-pill-text');
          if (label) label.textContent = pctStr;
        }
      }
    }

    if (speedBtn) {
      const hideSpd = !state.settings.showSpeedStats;
      if (speedBtn.hidden !== hideSpd) speedBtn.hidden = hideSpd;
      if (data) {
        const val = data.speed.latestTokPerSec;
        const speedStr = val ? `${val.toFixed(1)} tok/s` : '-- tok/s';
        if (group.dataset.lastSpeed !== speedStr) {
          group.dataset.lastSpeed = speedStr;
          const label = speedBtn.querySelector('.aglg-pill-text');
          if (label) label.textContent = speedStr;
        }
      }
    }
  }

  function mountComposerCapsules() {
    if (!state.settings.enabled || (!state.settings.showContextRing && !state.settings.showSpeedStats)) {
      for (const node of document.querySelectorAll('[data-aglg-root="composer"]')) node.remove();
      return;
    }

    for (const modelBtn of document.querySelectorAll('[data-testid="model-selector-trigger"]')) {
      const card = modelBtn.closest('.surface-composer-card');
      if (!card) continue;
      const convId = detectConversationId(card);

      if (modelBtn.dataset.aglgMounted === '1') {
        const existingGroup = card.querySelector('[data-aglg-root="composer"]');
        if (existingGroup) {
          if (existingGroup.dataset.convId !== convId) existingGroup.dataset.convId = convId;
          updateComposerGroup(existingGroup, convId);
          continue;
        }
      }

      let anchor = modelBtn;
      while (anchor.parentElement && getComputedStyle(anchor.parentElement).display !== 'flex') {
        anchor = anchor.parentElement;
      }
      const parent = anchor.parentElement;
      if (!parent) continue;

      let group = parent.querySelector(':scope > [data-aglg-root="composer"]');
      if (!group) {
        const ctxBtn = el('button', {
          type: 'button',
          className: 'aglg-pill',
          'data-aglg-pill': 'context',
          'aria-expanded': 'false',
          title: '查看上下文窗口占用',
          onClick: e => {
            e.stopPropagation();
            openPopover('context', ctxBtn, group.dataset.convId || '');
          }
        }, buildContextSvg(0), el('span', { className: 'aglg-pill-text' }, '0.0%'));

        const speedBtn = el('button', {
          type: 'button',
          className: 'aglg-pill aglg-pill-speed',
          'data-aglg-pill': 'speed',
          'aria-expanded': 'false',
          title: '查看生成速度与缓存统计',
          onClick: e => {
            e.stopPropagation();
            openPopover('speed', speedBtn, group.dataset.convId || '');
          }
        }, buildSpeedSvg(), el('span', { className: 'aglg-pill-text' }, '-- tok/s'));

        group = el('span', {
          className: 'aglg-composer-group',
          'data-aglg-root': 'composer',
          'data-conv-id': convId
        }, ctxBtn, speedBtn);
        parent.insertBefore(group, anchor.nextSibling);
      } else {
        group.dataset.convId = convId;
      }

      modelBtn.dataset.aglgMounted = '1';
      updateComposerGroup(group, convId);
    }
  }

  function readLiveExecutionStatus(convId) {
    const inputs = [...document.querySelectorAll('[aria-label="Message input"], [data-agy-original-aria-label="Message input"]')];
    const targetSrcs = inputs.length
      ? inputs
      : [document.querySelector('#root')?.firstElementChild, document.body?.firstElementChild].filter(Boolean);

    for (const src of targetSrcs) {
      const fiberKey = Object.keys(src).find(k => k.startsWith('__reactFiber$'));
      if (!fiberKey) continue;
      for (let node = src[fiberKey]; node; node = node.return) {
        const val = node.memoizedProps?.value;
        const provider = val?.cascadeContext?.state?.agentStateProvider;
        if (!provider) continue;
        const snap = typeof provider.getState === 'function' ? provider.getState() : provider;
        const snapId = String(snap?.conversationId || snap?.cascadeId || '');
        if (!convId || !snapId || snapId === convId) {
          const st = snap?.status;
          return {
            convId: snapId || convId,
            running: st === 2 || st === 4,
            status: st ?? null
          };
        }
      }
    }
    return null;
  }

  async function refreshActiveTelemetry(force = false) {
    if (state.disposed || document.hidden) return;
    const now = Date.now();
    if (!force && now - state.lastTelemetryFetchMs < 1500) return;
    state.lastTelemetryFetchMs = now;
    const convIds = new Set(['']);
    for (const group of document.querySelectorAll('[data-aglg-root="composer"]')) {
      convIds.add(group.dataset.convId || '');
    }
    for (const cid of convIds) {
      try {
        const data = await callHost('telemetry.conversation', { conversationId: cid });
        if (data) {
          state.convCache.set(cid || '__latest__', data);
          if (data.conversationId) state.convCache.set(data.conversationId, data);
        }
      } catch {}
    }
    for (const group of document.querySelectorAll('[data-aglg-root="composer"]')) {
      updateComposerGroup(group, group.dataset.convId || '');
    }
    if (state.activePopover) {
      renderPopoverContent(state.activePopover.el, state.activePopover.kind, state.activePopover.convId);
    }
  }

  // ---------------------------------------------------------------------------
  // Figure 2: Sidebar Nav Entry + 6-Tab Vantage Dashboard
  // ---------------------------------------------------------------------------
  const TABS = [
    { id: 'overview', label: '概览' },
    { id: 'requests', label: '请求事件' },
    { id: 'errors', label: '错误事件' },
    { id: 'quota', label: '额度' },
    { id: 'pricing', label: '价格' },
    { id: 'settings', label: '设置' }
  ];

  const RANGES = [
    { id: 'weeklyQuota', label: '本轮周限额' },
    { id: 'today', label: '今日' },
    { id: '24h', label: '近 24 小时' },
    { id: '7d', label: '近 7 天' },
    { id: '30d', label: '近 30 天' },
    { id: 'all', label: '全部历史' }
  ];

  function buildBrandSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z' }),
      svgEl('path', { d: 'M12 12l8-4.5M12 12v9M12 12L4 7.5' })
    );
  }

  let sidebarResizeObserver = null;
  let observedSidebarEl = null;
  let observedSidebarScroller = null;
  let sidebarScrollCleanup = null;

  function mountSidebarScrollState() {
    const scroller = document.querySelector('div.bg-sidebar [data-sidebar-scroll-container="true"]');
    if (!scroller) {
      if (sidebarScrollCleanup) {
        sidebarScrollCleanup();
        sidebarScrollCleanup = null;
        observedSidebarScroller = null;
      }
      return;
    }
    const sync = () => {
      scroller.dataset.aglgScrolled = scroller.scrollTop > 2 ? '1' : '0';
    };
    if (scroller !== observedSidebarScroller) {
      sidebarScrollCleanup?.();
      scroller.addEventListener('scroll', sync, { passive: true });
      observedSidebarScroller = scroller;
      sidebarScrollCleanup = () => {
        scroller.removeEventListener('scroll', sync);
        delete scroller.dataset.aglgScrolled;
      };
    }
    sync();
  }

  function isReducedMotion() {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  }

  // ---------------------------------------------------------------------------
  // Smooth Streaming Controller (damped auto-follow + paced token/block reveal)
  // ---------------------------------------------------------------------------
  const RESPONSE_MD_SELECTOR = '[data-testid="planner-response-text"], [data-testid="progress-update-response-text"], [data-markdown-root]';
  const AGENT_RESPONSE_SELECTOR = '[data-testid="agent-response"]';
  const STREAM_STEP_EXIT_SELECTOR = [
    '[data-testid="ephemeral-tool-status"]',
    '[data-testid="agent-loading"]',
    '[data-testid="step-plan"]',
    '[data-testid="step-plan-item"]',
    '[data-testid="agent-response"] [data-step-rows] > div:not(.sr-only):not([data-aglg-root])'
  ].join(', ');
  const STREAM_SKIP_MUTATION_SELECTOR = '[data-aglg-root], [data-testid="tool-group-elapsed"], .shimmer-text-content, [data-slot], svg';
  const STREAM_STEP_BLOCK_TAGS = new Set(['DIV', 'LI', 'SECTION', 'ARTICLE', 'OL', 'UL']);
  const STREAM_FADE_TAGS = new Set([
    'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'BLOCKQUOTE', 'PRE', 'TR', 'HR', 'DT', 'DD', 'TABLE', 'FIGCAPTION'
  ]);
  const smoothStream = {
    scroller: null,
    cleanupScroller: null,
    resizeObserver: null,
    rafId: 0,
    lastFrameTs: 0,
    internalWrite: false,
    followLocked: false,
    targetScrollTop: 0,
    userScrollUntil: 0,
    pointerDown: false,
    bootstrappedAt: performance.now(),
    lastGeneratingTs: 0,
    lastStreamMutationTs: 0,
    lastConvId: '',
    convSwitchedAt: 0,
    wordHorizon: 0,
    blockHorizon: 0,
    stepHorizon: 0,
    pacedSpans: new WeakSet(),
    seenMarkdownRoots: new WeakSet(),
    seenAgentNodes: new WeakSet(),
    exitSnapshots: new WeakMap(),
    exitGhosts: new Set(),
    lastExitSnapshotTs: 0,
    fadeTimers: new Set(),
    nativeGet: null,
    nativeSet: null
  };

  function isInsideResponseMarkdown(node) {
    const elNode = node?.nodeType === 1 ? node : node?.parentElement;
    return Boolean(elNode?.closest?.(RESPONSE_MD_SELECTOR));
  }

  function isInsideAgentResponse(node) {
    const elNode = node?.nodeType === 1 ? node : node?.parentElement;
    return Boolean(elNode?.closest?.(AGENT_RESPONSE_SELECTOR));
  }

  function isSmoothStreamingActive() {
    return Boolean(
      !state.disposed
      && state.settings.enabled
      && state.settings.smoothStreamingEnabled
      && !isReducedMotion()
    );
  }

  function isHostGeneratingNow() {
    const now = performance.now();
    if (document.querySelector('[data-testid="input-cancel-button"], .agy-stop-button')) {
      smoothStream.lastGeneratingTs = now;
      return true;
    }
    return (now - smoothStream.lastGeneratingTs) < 2600;
  }

  function getActiveMainScroller() {
    return document.querySelector('[data-main-content-body="true"] .overflow-y-auto.md-table-bleed')
      || document.querySelector('[data-main-content-body="true"] .overflow-y-auto');
  }

  function getCurrentScrollerTop(scroller) {
    if (!scroller) return 0;
    if (smoothStream.nativeGet) {
      return Number(smoothStream.nativeGet.call(scroller)) || 0;
    }
    return Number(scroller.scrollTop) || 0;
  }

  function setRawScrollerTop(scroller, value) {
    if (!scroller) return;
    smoothStream.internalWrite = true;
    try {
      if (smoothStream.nativeSet) smoothStream.nativeSet.call(scroller, value);
      else scroller.scrollTop = value;
    } finally {
      smoothStream.internalWrite = false;
    }
  }

  function stopSmoothScrollRaf(clearFollow = true) {
    if (smoothStream.rafId) {
      cancelAnimationFrame(smoothStream.rafId);
      smoothStream.rafId = 0;
    }
    smoothStream.lastFrameTs = 0;
    if (clearFollow) {
      smoothStream.followLocked = false;
      if (smoothStream.scroller?.dataset?.aglgStreamFollow) {
        delete smoothStream.scroller.dataset.aglgStreamFollow;
      }
    }
  }

  function tickSmoothScroll(now) {
    smoothStream.rafId = 0;
    const scroller = smoothStream.scroller;
    if (
      !scroller
      || !scroller.isConnected
      || !isSmoothStreamingActive()
      || smoothStream.pointerDown
      || now <= smoothStream.userScrollUntil
    ) {
      stopSmoothScrollRaf(true);
      return;
    }
    const dt = smoothStream.lastFrameTs ? Math.min(48, Math.max(4, now - smoothStream.lastFrameTs)) : 16;
    smoothStream.lastFrameTs = now;

    const cur = getCurrentScrollerTop(scroller);
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (smoothStream.followLocked) {
      smoothStream.targetScrollTop = maxScroll;
    }
    const remaining = smoothStream.targetScrollTop - cur;
    if (remaining <= 0.6) {
      if (remaining > 0.05) {
        setRawScrollerTop(scroller, smoothStream.targetScrollTop);
      }
      smoothStream.lastFrameTs = 0;
      if (!isHostGeneratingNow()) {
        smoothStream.followLocked = false;
        delete scroller.dataset.aglgStreamFollow;
      }
      return;
    }

    const tau = remaining > 420 ? 34 : remaining > 140 ? 44 : 62;
    const step = remaining * (1 - Math.exp(-dt / tau));
    setRawScrollerTop(scroller, cur + step);
    smoothStream.rafId = requestAnimationFrame(tickSmoothScroll);
  }

  function startSmoothScrollRaf() {
    if (smoothStream.rafId || !smoothStream.scroller) return;
    smoothStream.lastFrameTs = 0;
    smoothStream.rafId = requestAnimationFrame(tickSmoothScroll);
  }

  function shouldSmoothFollowTarget(scroller, rawTarget) {
    const target = Number(rawTarget);
    if (!Number.isFinite(target) || !isSmoothStreamingActive()) return false;
    const now = performance.now();
    if (smoothStream.pointerDown || now <= smoothStream.userScrollUntil) return false;
    if ((now - smoothStream.convSwitchedAt) <= 600) return false;
    if (!isHostGeneratingNow()) return false;

    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const clampedTarget = Math.max(0, Math.min(maxScroll, target));
    const currentTop = getCurrentScrollerTop(scroller);
    const delta = clampedTarget - currentTop;
    const nearBottomBefore = (maxScroll - currentTop) <= Math.max(240, scroller.clientHeight * 0.45);
    const targetNearBottom = (maxScroll - clampedTarget) <= 48;

    return (nearBottomBefore || smoothStream.followLocked)
      && targetNearBottom
      && (delta > 1.5 || (smoothStream.followLocked && delta >= 0));
  }

  function detachSmoothScroller() {
    stopSmoothScrollRaf(true);
    smoothStream.resizeObserver?.disconnect();
    smoothStream.resizeObserver = null;
    if (smoothStream.cleanupScroller) {
      try { smoothStream.cleanupScroller(); } catch {}
      smoothStream.cleanupScroller = null;
    }
    smoothStream.scroller = null;
    smoothStream.pointerDown = false;
    smoothStream.userScrollUntil = 0;
  }

  function attachSmoothScroller(scroller) {
    const protoDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')
      || Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTop');
    if (!protoDesc || typeof protoDesc.get !== 'function' || typeof protoDesc.set !== 'function') {
      return;
    }

    const nativeGet = protoDesc.get;
    const nativeSet = protoDesc.set;
    smoothStream.nativeGet = nativeGet;
    smoothStream.nativeSet = nativeSet;
    smoothStream.scroller = scroller;

    const hadOwnScrollTop = Object.prototype.hasOwnProperty.call(scroller, 'scrollTop');
    const prevOwnScrollTopDesc = hadOwnScrollTop ? Object.getOwnPropertyDescriptor(scroller, 'scrollTop') : null;
    const hadOwnScrollTo = Object.prototype.hasOwnProperty.call(scroller, 'scrollTo');
    const prevOwnScrollToDesc = hadOwnScrollTo ? Object.getOwnPropertyDescriptor(scroller, 'scrollTo') : null;
    const origScrollTo = scroller.scrollTo;

    const engageFollow = targetVal => {
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const clamped = Math.max(0, Math.min(maxScroll, Number(targetVal) || 0));
      smoothStream.targetScrollTop = smoothStream.followLocked
        ? Math.max(smoothStream.targetScrollTop, clamped)
        : clamped;
      smoothStream.followLocked = true;
      scroller.dataset.aglgStreamFollow = '1';
      startSmoothScrollRaf();
    };

    Object.defineProperty(scroller, 'scrollTop', {
      configurable: true,
      enumerable: protoDesc.enumerable ?? false,
      get() {
        return nativeGet.call(this);
      },
      set(val) {
        if (smoothStream.internalWrite) {
          nativeSet.call(this, val);
          return;
        }
        if (shouldSmoothFollowTarget(scroller, val)) {
          engageFollow(val);
          return;
        }
        stopSmoothScrollRaf(true);
        setRawScrollerTop(scroller, val);
      }
    });

    scroller.scrollTo = function patchedScrollTo(xOrOpts, y) {
      if (typeof xOrOpts === 'object' && xOrOpts !== null) {
        const leftOk = xOrOpts.left === undefined || xOrOpts.left === scroller.scrollLeft;
        if (xOrOpts.behavior !== 'instant' && xOrOpts.top !== undefined && leftOk && shouldSmoothFollowTarget(scroller, xOrOpts.top)) {
          engageFollow(xOrOpts.top);
          return;
        }
        stopSmoothScrollRaf(true);
        return origScrollTo.apply(this, arguments);
      }
      if (typeof y === 'number' && (xOrOpts === scroller.scrollLeft || xOrOpts === 0) && shouldSmoothFollowTarget(scroller, y)) {
        engageFollow(y);
        return;
      }
      stopSmoothScrollRaf(true);
      return origScrollTo.apply(this, arguments);
    };

    const syncFollowReleaseAtBottom = () => {
      if (smoothStream.pointerDown) return;
      const dist = scroller.scrollHeight - getCurrentScrollerTop(scroller) - scroller.clientHeight;
      if (dist <= 36) {
        smoothStream.userScrollUntil = 0;
      }
    };

    const onWheel = e => {
      if (e.deltaY < 0) {
        smoothStream.userScrollUntil = performance.now() + 400;
        stopSmoothScrollRaf(true);
      } else if (e.deltaY > 0) {
        syncFollowReleaseAtBottom();
      }
    };

    const onTouchStart = () => {
      smoothStream.pointerDown = true;
      smoothStream.userScrollUntil = performance.now() + 400;
      stopSmoothScrollRaf(true);
    };

    const onTouchMove = () => {
      smoothStream.userScrollUntil = performance.now() + 400;
      stopSmoothScrollRaf(true);
    };

    const onPointerDown = e => {
      smoothStream.pointerDown = true;
      if (e.offsetX >= scroller.clientWidth - 18) {
        smoothStream.userScrollUntil = performance.now() + 400;
        stopSmoothScrollRaf(true);
      }
    };

    const onPointerUp = () => {
      smoothStream.pointerDown = false;
      syncFollowReleaseAtBottom();
    };

    const onKeyDown = e => {
      if (!['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) return;
      const target = e.target;
      if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || '')) return;
      if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Home') {
        smoothStream.userScrollUntil = performance.now() + 400;
        stopSmoothScrollRaf(true);
      }
    };

    const onDocClickScrollBtn = e => {
      const btn = e.target?.closest?.('.agy-scroll-bottom, [data-main-content-body="true"] button.agy-button-custom.rounded-full');
      if (!btn) return;
      smoothStream.userScrollUntil = 0;
      smoothStream.pointerDown = false;
      stopSmoothScrollRaf(true);
    };

    scroller.addEventListener('wheel', onWheel, { passive: true });
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: true });
    scroller.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('click', onDocClickScrollBtn, true);

    if (typeof ResizeObserver === 'function') {
      const observeTarget = scroller.firstElementChild || scroller;
      const ro = new ResizeObserver(() => {
        if (
          !smoothStream.followLocked
          || !isSmoothStreamingActive()
          || !isHostGeneratingNow()
          || smoothStream.pointerDown
          || performance.now() <= smoothStream.userScrollUntil
        ) {
          return;
        }
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        if (maxScroll > getCurrentScrollerTop(scroller) + 1) {
          smoothStream.targetScrollTop = maxScroll;
          scroller.dataset.aglgStreamFollow = '1';
          startSmoothScrollRaf();
        }
      });
      ro.observe(observeTarget);
      smoothStream.resizeObserver = ro;
    }

    smoothStream.cleanupScroller = () => {
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('click', onDocClickScrollBtn, true);
      delete scroller.dataset.aglgStreamFollow;
      if (hadOwnScrollTop && prevOwnScrollTopDesc) {
        Object.defineProperty(scroller, 'scrollTop', prevOwnScrollTopDesc);
      } else {
        delete scroller.scrollTop;
      }
      if (hadOwnScrollTo && prevOwnScrollToDesc) {
        Object.defineProperty(scroller, 'scrollTo', prevOwnScrollToDesc);
      } else {
        delete scroller.scrollTo;
      }
    };
  }

  function clearStreamExitGhosts() {
    for (const ghost of smoothStream.exitGhosts) {
      ghost.remove();
    }
    smoothStream.exitGhosts.clear();
    for (const orphan of document.querySelectorAll('[data-aglg-root="stream-fade-out"]')) {
      orphan.remove();
    }
  }

  function snapshotExistingResponseNodes() {
    for (const resp of document.querySelectorAll(AGENT_RESPONSE_SELECTOR)) {
      smoothStream.seenAgentNodes.add(resp);
      for (const elNode of resp.querySelectorAll('[data-step-rows] > *, [data-testid="step-plan"], [data-testid="step-plan-item"], [data-testid="ephemeral-tool-status"], [data-testid="agent-loading"]')) {
        smoothStream.seenAgentNodes.add(elNode);
      }
    }
    clearStreamExitGhosts();
    smoothStream.stepHorizon = 0;
  }

  function snapshotExistingMarkdownRoots() {
    for (const root of document.querySelectorAll(RESPONSE_MD_SELECTOR)) {
      smoothStream.seenMarkdownRoots.add(root);
    }
    snapshotExistingResponseNodes();
  }

  function mountSmoothScroller() {
    if (!isSmoothStreamingActive()) {
      detachSmoothScroller();
      return;
    }
    const activeConvId = document.querySelector('[data-aglg-root="composer"]')?.dataset?.convId || '';
    const scroller = getActiveMainScroller();
    const convChanged = activeConvId !== smoothStream.lastConvId;
    if (convChanged || scroller !== smoothStream.scroller) {
      smoothStream.lastConvId = activeConvId;
      smoothStream.convSwitchedAt = performance.now();
      smoothStream.wordHorizon = 0;
      smoothStream.blockHorizon = 0;
      snapshotExistingMarkdownRoots();
      stopSmoothScrollRaf(true);
    }
    if (!scroller) {
      if (smoothStream.scroller) detachSmoothScroller();
      return;
    }
    if (scroller === smoothStream.scroller) return;
    detachSmoothScroller();
    attachSmoothScroller(scroller);
  }

  function syncSmoothStreamingState() {
    if (!isSmoothStreamingActive()) {
      disposeSmoothStreaming();
      return;
    }
    mountSmoothScroller();
  }

  function disposeSmoothStreaming() {
    detachSmoothScroller();
    clearStreamExitGhosts();
    for (const timer of smoothStream.fadeTimers) {
      clearTimeout(timer);
    }
    smoothStream.fadeTimers.clear();
    for (const elNode of document.querySelectorAll('.aglg-stream-in, .aglg-stream-block-in, .aglg-stream-step-in')) {
      elNode.classList.remove('aglg-stream-in', 'aglg-stream-block-in', 'aglg-stream-step-in');
      elNode.style.removeProperty('--aglg-stream-delay');
    }
  }

  function refreshActiveResponseExitSnapshots(force = false) {
    const scroller = smoothStream.scroller;
    if (!isSmoothStreamingActive() || !scroller?.isConnected || !isHostGeneratingNow()) return;
    const now = performance.now();
    if (!force && (now - smoothStream.lastExitSnapshotTs) < 120) return;
    smoothStream.lastExitSnapshotTs = now;

    const responses = document.querySelectorAll(AGENT_RESPONSE_SELECTOR);
    if (!responses.length) return;
    const scrollerRect = scroller.getBoundingClientRect();
    const scrollTop = getCurrentScrollerTop(scroller);
    const scrollLeft = scroller.scrollLeft || 0;

    const candidates = [];
    for (let i = Math.max(0, responses.length - 2); i < responses.length; i++) {
      const resp = responses[i];
      for (const elNode of resp.querySelectorAll(STREAM_STEP_EXIT_SELECTOR)) {
        candidates.push(elNode);
      }
    }
    const start = Math.max(0, candidates.length - 40);
    for (let i = start; i < candidates.length; i++) {
      const elNode = candidates[i];
      if (elNode.closest?.('[data-aglg-root]') || elNode.classList?.contains('sr-only')) continue;
      if (elNode.matches?.(RESPONSE_MD_SELECTOR) || elNode.querySelector?.(RESPONSE_MD_SELECTOR)) continue;
      const rect = elNode.getBoundingClientRect();
      if (rect.width <= 4 || rect.height <= 4) continue;
      if (rect.bottom < scrollerRect.top - 120 || rect.top > scrollerRect.bottom + 120) continue;
      const cs = getComputedStyle(elNode);
      smoothStream.exitSnapshots.set(elNode, {
        contentLeft: rect.left - scrollerRect.left + scrollLeft,
        contentTop: rect.top - scrollerRect.top + scrollTop,
        width: rect.width,
        height: rect.height,
        color: cs.color,
        font: cs.font,
        lineHeight: cs.lineHeight
      });
    }
  }

  function spawnStreamFadeOutGhost(removedNode) {
    const now = performance.now();
    const scroller = smoothStream.scroller;
    if (
      !removedNode
      || removedNode.nodeType !== 1
      || !isSmoothStreamingActive()
      || !isHostGeneratingNow()
      || (now - smoothStream.convSwitchedAt) <= 700
      || (now - smoothStream.bootstrappedAt) <= 1000
      || !scroller?.isConnected
    ) {
      return;
    }
    if (
      removedNode.hasAttribute?.('data-aglg-root')
      || removedNode.classList?.contains('sr-only')
      || removedNode.matches?.(AGENT_RESPONSE_SELECTOR)
      || removedNode.querySelector?.(AGENT_RESPONSE_SELECTOR)
    ) {
      return;
    }

    let target = null;
    let snap = smoothStream.exitSnapshots.get(removedNode);
    if (snap) {
      target = removedNode;
    } else if (removedNode.querySelectorAll) {
      for (const candidate of removedNode.querySelectorAll(STREAM_STEP_EXIT_SELECTOR)) {
        const candidateSnap = smoothStream.exitSnapshots.get(candidate);
        if (candidateSnap) {
          target = candidate;
          snap = candidateSnap;
          break;
        }
      }
    }
    if (!target || !snap) return;
    if (!target.textContent?.trim() && !target.querySelector?.('svg, canvas')) return;

    const scrollerRect = scroller.getBoundingClientRect();
    const left = scrollerRect.left + snap.contentLeft - (scroller.scrollLeft || 0);
    const top = scrollerRect.top + snap.contentTop - getCurrentScrollerTop(scroller);
    if (top + snap.height < scrollerRect.top || top > scrollerRect.bottom) return;

    while (smoothStream.exitGhosts.size >= 6) {
      const oldest = smoothStream.exitGhosts.values().next().value;
      if (!oldest) break;
      smoothStream.exitGhosts.delete(oldest);
      oldest.remove();
    }

    const ghost = document.createElement('div');
    ghost.dataset.aglgRoot = 'stream-fade-out';
    ghost.className = 'aglg-stream-fade-out-ghost';
    ghost.style.left = `${left}px`;
    ghost.style.top = `${top}px`;
    ghost.style.width = `${snap.width}px`;
    ghost.style.height = `${snap.height}px`;
    if (snap.color) ghost.style.color = snap.color;
    if (snap.font) ghost.style.font = snap.font;
    if (snap.lineHeight) ghost.style.lineHeight = snap.lineHeight;

    const topClip = Math.max(0, scrollerRect.top - top);
    const bottomClip = Math.max(0, (top + snap.height) - scrollerRect.bottom);
    if (topClip > 0 || bottomClip > 0) {
      ghost.style.clipPath = `inset(${topClip}px 0 ${bottomClip}px 0)`;
    }

    const clone = target.cloneNode(true);
    clone.style.margin = '0';
    clone.style.width = '100%';
    clone.classList?.remove('aglg-stream-in', 'aglg-stream-block-in', 'aglg-stream-step-in');
    if (clone.id) clone.removeAttribute('id');
    for (const idEl of clone.querySelectorAll?.('[id]') || []) {
      idEl.removeAttribute('id');
    }

    const srcCanvases = target.tagName === 'CANVAS' ? [target] : Array.from(target.querySelectorAll?.('canvas') || []);
    const dstCanvases = clone.tagName === 'CANVAS' ? [clone] : Array.from(clone.querySelectorAll?.('canvas') || []);
    for (let i = 0; i < srcCanvases.length && i < dstCanvases.length; i++) {
      const srcC = srcCanvases[i];
      const dstC = dstCanvases[i];
      if (srcC.width > 0 && srcC.height > 0) {
        dstC.width = srcC.width;
        dstC.height = srcC.height;
        try {
          dstC.getContext('2d')?.drawImage(srcC, 0, 0);
        } catch {}
      }
    }

    ghost.appendChild(clone);
    document.body.appendChild(ghost);
    smoothStream.exitGhosts.add(ghost);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      clearTimeout(timer);
      smoothStream.fadeTimers.delete(timer);
      smoothStream.exitGhosts.delete(ghost);
      ghost.removeEventListener('animationend', cleanup);
      ghost.remove();
    };
    const timer = setTimeout(cleanup, 240);
    smoothStream.fadeTimers.add(timer);
    ghost.addEventListener('animationend', cleanup, { once: true });
  }

  function handleAgentResponseMutations(records) {
    const now = performance.now();
    smoothStream.lastStreamMutationTs = now;

    if (
      smoothStream.followLocked
      && smoothStream.scroller
      && isSmoothStreamingActive()
      && !smoothStream.pointerDown
      && now > smoothStream.userScrollUntil
    ) {
      const maxScroll = Math.max(0, smoothStream.scroller.scrollHeight - smoothStream.scroller.clientHeight);
      if (maxScroll > getCurrentScrollerTop(smoothStream.scroller) + 1) {
        smoothStream.targetScrollTop = maxScroll;
        smoothStream.scroller.dataset.aglgStreamFollow = '1';
        startSmoothScrollRaf();
      }
    }

    if (!isSmoothStreamingActive() || (now - smoothStream.convSwitchedAt) <= 700 || (now - smoothStream.bootstrappedAt) <= 1000) {
      for (const rec of records) {
        for (const node of rec.addedNodes || []) {
          if (node.nodeType !== 1 || node.closest?.('[data-aglg-root]')) continue;
          smoothStream.seenAgentNodes.add(node);
          for (const desc of node.querySelectorAll?.('[data-step-rows] > *, [data-testid="step-plan"], [data-testid="step-plan-item"], [data-testid="ephemeral-tool-status"], [data-testid="agent-loading"]') || []) {
            smoothStream.seenAgentNodes.add(desc);
          }
        }
      }
      return;
    }

    const generatingNow = isHostGeneratingNow();
    const scroller = smoothStream.scroller;
    const nearBottom = !scroller
      || (scroller.scrollHeight - getCurrentScrollerTop(scroller) - scroller.clientHeight) <= Math.max(360, scroller.clientHeight * 1.4);
    if (!generatingNow && !nearBottom) {
      return;
    }

    if (generatingNow) {
      for (const rec of records) {
        if (rec.target?.closest?.(STREAM_SKIP_MUTATION_SELECTOR) || isInsideResponseMarkdown(rec.target)) continue;
        for (const removed of rec.removedNodes || []) {
          if (removed.nodeType !== 1 || removed.hasAttribute?.('data-aglg-root')) continue;
          spawnStreamFadeOutGhost(removed);
        }
      }
    }

    const rawCandidates = [];
    const collectStepPlanWithItems = planEl => {
      if (!planEl || planEl.closest?.('[data-aglg-root]')) return;
      if (!smoothStream.seenAgentNodes.has(planEl)) rawCandidates.push(planEl);
      for (const item of planEl.querySelectorAll?.('[data-testid="step-plan-item"]') || []) {
        if (!smoothStream.seenAgentNodes.has(item)) rawCandidates.push(item);
      }
    };

    for (const rec of records) {
      if (rec.target?.closest?.(STREAM_SKIP_MUTATION_SELECTOR) || isInsideResponseMarkdown(rec.target)) continue;
      for (const node of rec.addedNodes || []) {
        if (node.nodeType !== 1 || node.closest?.('[data-aglg-root]') || node.classList?.contains('sr-only')) continue;
        if (node.matches?.(RESPONSE_MD_SELECTOR) || node.matches?.(STREAM_SKIP_MUTATION_SELECTOR)) continue;
        if (smoothStream.seenAgentNodes.has(node)) continue;

        if (node.matches?.(AGENT_RESPONSE_SELECTOR) || node.hasAttribute?.('data-step-rows')) {
          const rows = node.matches?.('[data-step-rows]')
            ? [node]
            : Array.from(node.querySelectorAll?.('[data-step-rows]') || []);
          for (const row of rows) {
            for (const child of row.children) {
              if (
                child.classList?.contains('sr-only')
                || child.hasAttribute?.('data-aglg-root')
                || child.matches?.(RESPONSE_MD_SELECTOR)
                || smoothStream.seenAgentNodes.has(child)
              ) {
                continue;
              }
              if (child.matches?.('[data-testid="step-plan"]')) {
                collectStepPlanWithItems(child);
              } else {
                const nestedPlans = child.querySelectorAll?.('[data-testid="step-plan"]');
                if (nestedPlans?.length) {
                  for (const planEl of nestedPlans) collectStepPlanWithItems(planEl);
                } else if (!child.querySelector?.(RESPONSE_MD_SELECTOR)) {
                  rawCandidates.push(child);
                }
              }
            }
          }
          if (rows.length === 0) {
            for (const item of node.querySelectorAll?.('[data-testid="step-plan"], [data-testid="ephemeral-tool-status"], [data-testid="agent-loading"]') || []) {
              if (item.matches?.('[data-testid="step-plan"]')) collectStepPlanWithItems(item);
              else if (!smoothStream.seenAgentNodes.has(item)) rawCandidates.push(item);
            }
          }
          continue;
        }

        if (node.matches?.('[data-testid="step-plan"]')) {
          collectStepPlanWithItems(node);
          continue;
        }

        const nestedPlans = node.querySelectorAll?.('[data-testid="step-plan"]');
        if (nestedPlans?.length) {
          for (const planEl of nestedPlans) collectStepPlanWithItems(planEl);
          continue;
        }

        if (
          node.matches?.('[data-testid="step-plan-item"], [data-testid="ephemeral-tool-status"], [data-testid="agent-loading"]')
          || (rec.target?.hasAttribute?.('data-step-rows') && !node.querySelector?.(RESPONSE_MD_SELECTOR))
        ) {
          rawCandidates.push(node);
          continue;
        }

        if (
          STREAM_STEP_BLOCK_TAGS.has(node.tagName)
          && !node.classList?.contains('contents')
          && !node.querySelector?.(RESPONSE_MD_SELECTOR)
          && rec.target?.closest?.('[data-step-rows], .bleed-contain')
        ) {
          rawCandidates.push(node);
        }
      }
    }

    const uniqueCandidates = [];
    const seenInBatch = new Set();
    for (const c of rawCandidates) {
      smoothStream.seenAgentNodes.add(c);
      if (!seenInBatch.has(c)) {
        seenInBatch.add(c);
        uniqueCandidates.push(c);
      }
    }

    const candidateSet = new Set(uniqueCandidates);
    const targets = [];
    for (const node of uniqueCandidates) {
      if (!node.isConnected) continue;
      if (node.classList.contains('aglg-stream-step-in') || node.classList.contains('aglg-stream-block-in') || node.classList.contains('aglg-stream-in')) continue;
      if (node.parentElement?.closest?.('.aglg-stream-step-in, .aglg-stream-block-in, .aglg-stream-in')) continue;
      let covered = false;
      if (!node.matches?.('[data-testid="step-plan-item"]')) {
        for (let p = node.parentElement; p; p = p.parentElement) {
          if (candidateSet.has(p)) { covered = true; break; }
        }
      }
      if (!covered) {
        const r = node.getBoundingClientRect?.();
        if (r && r.height > 0 && r.bottom >= 0) targets.push(node);
      }
    }

    if (targets.length > 0) {
      const batch = targets.slice(0, 16);
      smoothStream.stepHorizon = Math.max(now, smoothStream.stepHorizon);
      const perItem = Math.max(28, Math.min(48, 420 / batch.length));
      for (let i = 0; i < batch.length; i++) {
        const target = batch[i];
        const delayMs = Math.max(0, Math.round((smoothStream.stepHorizon + i * perItem) - now));
        target.style.setProperty('--aglg-stream-delay', `${delayMs}ms`);
        target.classList.add('aglg-stream-step-in');
        let cleaned = false;
        const clean = () => {
          if (cleaned) return;
          cleaned = true;
          clearTimeout(timer);
          smoothStream.fadeTimers.delete(timer);
          target.removeEventListener('animationend', clean);
          target.classList.remove('aglg-stream-step-in');
          target.style.removeProperty('--aglg-stream-delay');
        };
        const timer = setTimeout(clean, delayMs + 340);
        smoothStream.fadeTimers.add(timer);
        target.addEventListener('animationend', clean, { once: true });
      }
      smoothStream.stepHorizon = Math.min(now + 480, smoothStream.stepHorizon + batch.length * perItem);
    }

    refreshActiveResponseExitSnapshots(targets.length > 0);
  }

  function handleResponseMarkdownMutations(records) {
    const now = performance.now();
    smoothStream.lastStreamMutationTs = now;

    if (
      smoothStream.followLocked
      && smoothStream.scroller
      && isSmoothStreamingActive()
      && !smoothStream.pointerDown
      && now > smoothStream.userScrollUntil
    ) {
      const maxScroll = Math.max(0, smoothStream.scroller.scrollHeight - smoothStream.scroller.clientHeight);
      if (maxScroll > getCurrentScrollerTop(smoothStream.scroller) + 1) {
        smoothStream.targetScrollTop = maxScroll;
        smoothStream.scroller.dataset.aglgStreamFollow = '1';
        startSmoothScrollRaf();
      }
    }

    if (!isSmoothStreamingActive() || (now - smoothStream.convSwitchedAt) <= 700 || (now - smoothStream.bootstrappedAt) <= 1000) {
      return;
    }

    const generatingNow = isHostGeneratingNow();
    const scroller = smoothStream.scroller;
    const nearBottom = !scroller
      || (scroller.scrollHeight - getCurrentScrollerTop(scroller) - scroller.clientHeight) <= Math.max(360, scroller.clientHeight * 1.4);
    if (!generatingNow && !nearBottom) {
      return;
    }

    // Path A: re-pace host word/CJK spans so burst chunks reveal smoothly & continuously
    const newSpans = [];
    const spanSeen = new Set();
    const considerSpan = span => {
      if (!span || span.nodeType !== 1 || span.tagName !== 'SPAN' || span.childElementCount > 0) return;
      if (spanSeen.has(span) || smoothStream.pacedSpans.has(span) || span.closest?.('[data-aglg-root]')) return;
      const anim = span.style?.animation || '';
      const animName = span.style?.animationName || '';
      if (!anim.includes('fade-in') && animName !== 'fade-in') return;
      if (!span.closest?.(RESPONSE_MD_SELECTOR)) return;
      spanSeen.add(span);
      newSpans.push(span);
    };

    for (const rec of records) {
      for (const node of rec.addedNodes || []) {
        if (node.nodeType !== 1 || node.closest?.('[data-aglg-root]')) continue;
        if (node.tagName === 'SPAN') considerSpan(node);
        if (node.querySelectorAll) {
          for (const sp of node.querySelectorAll('span')) considerSpan(sp);
        }
      }
    }

    const pacedBlockParents = new Set();
    if (newSpans.length > 0) {
      smoothStream.wordHorizon = Math.max(now, smoothStream.wordHorizon);
      const backlog = smoothStream.wordHorizon - now;
      const stepMs = Math.max(7, Math.min(24, (420 - Math.min(260, backlog)) / Math.max(1, newSpans.length)));
      for (let i = 0; i < newSpans.length; i++) {
        const sp = newSpans[i];
        smoothStream.pacedSpans.add(sp);
        const revealAt = smoothStream.wordHorizon + i * stepMs;
        const delayMs = Math.max(0, Math.round(revealAt - now));
        sp.style.animation = `aglg-stream-token 220ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms both`;
        const blk = sp.closest?.('p, li, h1, h2, h3, h4, h5, h6, blockquote');
        if (blk) pacedBlockParents.add(blk);
      }
      smoothStream.wordHorizon = Math.min(now + 520, smoothStream.wordHorizon + newSpans.length * stepMs);
    }

    // Path B: staggered cascade reveal for one-shot blocks, headings, lists, code blocks & tables
    const rawCandidates = [];
    const collectRootBlocks = mdRoot => {
      if (!mdRoot || smoothStream.seenMarkdownRoots.has(mdRoot)) return;
      smoothStream.seenMarkdownRoots.add(mdRoot);
      const rect = mdRoot.getBoundingClientRect?.();
      if (rect && rect.bottom < 0) return;
      const blocks = mdRoot.querySelectorAll?.('p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, table, hr, .md-code-surface');
      if (blocks?.length) {
        for (const blk of blocks) {
          if (!blk.closest?.('[data-aglg-root]')) rawCandidates.push(blk);
        }
      } else if (mdRoot.children.length > 0) {
        for (const child of mdRoot.children) rawCandidates.push(child);
      }
    };

    for (const rec of records) {
      const targetMd = rec.target?.nodeType === 1
        ? rec.target.closest?.(RESPONSE_MD_SELECTOR)
        : rec.target?.parentElement?.closest?.(RESPONSE_MD_SELECTOR);
      if (targetMd) smoothStream.seenMarkdownRoots.add(targetMd);

      for (const node of rec.addedNodes || []) {
        if (node.nodeType !== 1 || node.closest?.('[data-aglg-root]')) continue;
        if (node.matches?.(RESPONSE_MD_SELECTOR)) {
          collectRootBlocks(node);
          continue;
        }
        const nestedRoots = node.querySelectorAll?.(RESPONSE_MD_SELECTOR);
        if (nestedRoots?.length) {
          for (const r of nestedRoots) collectRootBlocks(r);
          continue;
        }
        if (STREAM_FADE_TAGS.has(node.tagName) || node.classList?.contains('md-code-surface')) {
          rawCandidates.push(node);
        } else if (node.children.length > 0 && node.children.length <= 24) {
          for (const child of node.children) {
            if (STREAM_FADE_TAGS.has(child.tagName) || child.classList?.contains('md-code-surface')) {
              rawCandidates.push(child);
            }
          }
        }
      }
    }

    if (!rawCandidates.length) return;
    const candidateSet = new Set(rawCandidates);
    const targets = [];
    for (const node of rawCandidates) {
      if (!node.isConnected || pacedBlockParents.has(node)) continue;
      if (node.classList.contains('aglg-stream-in') || node.classList.contains('aglg-stream-block-in')) continue;
      if (node.parentElement?.closest?.('.aglg-stream-in, .aglg-stream-block-in')) continue;
      let covered = false;
      for (let p = node.parentElement; p; p = p.parentElement) {
        if (candidateSet.has(p)) { covered = true; break; }
      }
      if (!covered) {
        const r = node.getBoundingClientRect?.();
        if (!r || r.bottom >= 0) targets.push(node);
      }
    }

    if (!targets.length) return;
    const batch = targets.slice(0, 24);
    smoothStream.blockHorizon = Math.max(now, smoothStream.blockHorizon);
    const perBlock = Math.max(22, Math.min(55, 640 / batch.length));
    for (let i = 0; i < batch.length; i++) {
      const target = batch[i];
      const delayMs = Math.max(0, Math.round((smoothStream.blockHorizon + i * perBlock) - now));
      target.style.setProperty('--aglg-stream-delay', `${delayMs}ms`);
      target.classList.add('aglg-stream-block-in');
      let cleaned = false;
      const clean = () => {
        if (cleaned) return;
        cleaned = true;
        clearTimeout(timer);
        smoothStream.fadeTimers.delete(timer);
        target.removeEventListener('animationend', clean);
        target.classList.remove('aglg-stream-block-in');
        target.style.removeProperty('--aglg-stream-delay');
      };
      const timer = setTimeout(clean, delayMs + 360);
      smoothStream.fadeTimers.add(timer);
      target.addEventListener('animationend', clean, { once: true });
    }
    smoothStream.blockHorizon = Math.min(now + 720, smoothStream.blockHorizon + batch.length * perBlock);
  }

  function measureComposerTextRect(editable, composerEl) {
    const host = editable || composerEl;
    const hostRect = host.getBoundingClientRect();
    const cs = getComputedStyle(host);
    const padLeft = parseFloat(cs.paddingLeft) || 8;
    const padTop = parseFloat(cs.paddingTop) || 8;
    const fallback = {
      left: hostRect.left + padLeft,
      top: hostRect.top + padTop,
      width: Math.max(24, hostRect.width - padLeft * 2),
      height: Math.max(20, hostRect.height - padTop * 2)
    };
    if (!editable || !editable.isContentEditable) return fallback;
    try {
      const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT, null);
      let firstText = null;
      let lastText = null;
      let node;
      while ((node = walker.nextNode())) {
        if (node.textContent && node.textContent.trim().length > 0) {
          if (!firstText) firstText = node;
          lastText = node;
        }
      }
      if (firstText && lastText) {
        const range = document.createRange();
        range.setStart(firstText, 0);
        range.setEnd(lastText, lastText.textContent.length);
        const r = range.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) {
          return { left: r.left, top: r.top, width: r.width, height: r.height };
        }
      }
    } catch {}
    return fallback;
  }

  function sanitizeFlightClone(node) {
    const clone = node.cloneNode(true);
    if (clone.nodeType === 1) {
      clone.removeAttribute('id');
      clone.removeAttribute('data-testid');
      for (const desc of clone.querySelectorAll('[id], [data-testid]')) {
        desc.removeAttribute('id');
        desc.removeAttribute('data-testid');
      }
    }
    return clone;
  }

  function normalizeFlightText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  function readEditableText(editable) {
    if (!editable) return '';
    if (editable.value !== undefined) return String(editable.value);
    return String(editable.textContent || '');
  }

  function readActionLabelText(elNode) {
    if (!elNode || elNode.nodeType !== 1) return [];
    const out = [];
    const origText = typeof globalThis.__aglgI18n?.originalText === 'function'
      ? globalThis.__aglgI18n.originalText(elNode)
      : '';
    const candidates = [
      origText,
      elNode.textContent,
      elNode.getAttribute?.('aria-label'),
      elNode.getAttribute?.('data-agy-original-aria-label'),
      elNode.getAttribute?.('title'),
      elNode.getAttribute?.('data-agy-original-title')
    ];
    for (const raw of candidates) {
      const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
      if (cleaned) out.push(cleaned);
    }
    return out;
  }

  function stripShortcutSuffix(label) {
    return String(label || '')
      .replace(/(?:\s*(?:↵|⏎|⌘↵|⌃↵|⌥↵|⇧↵|(?:cmd|ctrl|alt|opt|shift|enter|return|\+|⌘|⌃|⌥|⇧)+\s*(?:enter|return|↵)))\s*$/i, '')
      .trim();
  }

  function classifySendTrigger(elNode, { inComposer = false, inMenu = false } = {}) {
    if (!elNode || elNode.nodeType !== 1 || elNode.closest?.('[data-aglg-root]')) return null;
    if (elNode.matches?.('[data-testid="input-cancel-button"], .agy-stop-button, [data-testid="model-selector-trigger"], [data-testid="voice-start-button"], [data-testid="voice-live-pill"]')) {
      return null;
    }
    const testId = String(elNode.getAttribute?.('data-testid') || '');
    const labels = readActionLabelText(elNode);
    const excludeRe = /\b(?:cancel|stop|select\s+model|with\s+enter|shortcut|pin|setting)\b|取消|停止|请选择模型|快捷键|置顶|设置/i;
    for (const lbl of labels) {
      if (excludeRe.test(lbl)) return null;
    }

    if (/queue/i.test(testId) && !/cancel|delete|remove|edit|clear/i.test(testId)) {
      return 'queue';
    }
    for (const lbl of labels) {
      if (/^(?:queue(?:\s+message)?|add\s+to\s+queue|排队发送|加入队列|排队)$/i.test(stripShortcutSuffix(lbl))) {
        return 'queue';
      }
    }

    if (/send[-_]?now|send[-_]?immediately|run[-_]?now|execute[-_]?now|interrupt[-_]?send|steer/i.test(testId)) {
      return 'immediate';
    }
    for (const lbl of labels) {
      if (/^(?:send\s+(?:now|immediately)|run\s+now|execute\s+now|steer(?:\s+now)?|interrupt\s*(?:and|&)\s*(?:send|run)|立即发送|立刻发送|立即执行|立刻执行|立即运行|立刻运行|马上发送|马上执行|中断并发送|中断并执行)$/i.test(stripShortcutSuffix(lbl))) {
        return 'immediate';
      }
    }

    if (inComposer || inMenu) {
      if (inComposer && elNode.matches?.('[data-testid="send-button"], .agy-send-button, button[type="submit"]')) {
        return 'send';
      }
      for (const lbl of labels) {
        if (/^(?:send(?:\s+(?:message|reply|and\s+regenerate))?|发送消息|发送回复|发送并重新生成|发送)$/i.test(stripShortcutSuffix(lbl))) {
          return 'send';
        }
      }
    }
    return null;
  }

  function isQueueDestructiveOrEditButton(btn) {
    if (!btn || btn.nodeType !== 1) return false;
    const testId = String(btn.getAttribute?.('data-testid') || '');
    if (/\b(?:delete|remove|cancel|edit|close|dismiss|trash|clear|discard|copy)\b/i.test(testId)) {
      return true;
    }
    const re = /\b(?:delete|remove|cancel|edit|close|dismiss|trash|clear|discard|copy)\b|删除|移除|取消|编辑|关闭|复制/i;
    for (const lbl of readActionLabelText(btn)) {
      if (re.test(lbl)) return true;
    }
    return false;
  }

  function pushPendingSend(entry) {
    if (!entry) return;
    const list = state.pendingSends;
    const last = list[list.length - 1];
    if (
      last
      && (entry.ts - last.ts) < 280
      && last.sourceKind === entry.sourceKind
      && last.textSnippet === entry.textSnippet
      && last.hasAttachment === entry.hasAttachment
    ) {
      Object.assign(last, entry);
      return;
    }
    list.push(entry);
    while (list.length > 8) list.shift();
  }

  function resolveActiveComposer() {
    const composers = [...document.querySelectorAll('.surface-composer')];
    const hasContent = comp => {
      if (!comp?.isConnected) return false;
      const editable = comp.querySelector('[contenteditable="true"], textarea');
      if (normalizeFlightText(readEditableText(editable))) return true;
      return Boolean(comp.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    };
    if (state.lastFocusedComposer && hasContent(state.lastFocusedComposer)) {
      return state.lastFocusedComposer;
    }
    const nonEmpty = composers.find(hasContent);
    if (nonEmpty) return nonEmpty;
    if (state.lastFocusedComposer?.isConnected) return state.lastFocusedComposer;
    return composers[0] || null;
  }

  function capturePendingSend(composerEl, mode = 'send') {
    if (!state.settings.enabled || isReducedMotion() || !composerEl) return;
    const editable = composerEl.querySelector('[contenteditable="true"], textarea');
    const rawText = readEditableText(editable);
    const textSnippet = normalizeFlightText(rawText);
    const hasAttachment = Boolean(composerEl.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    if (!textSnippet && !hasAttachment) return;
    const targetEl = editable || composerEl;
    const cs = getComputedStyle(targetEl);
    const now = performance.now();
    pushPendingSend({
      ts: now,
      expiresAt: now + 12000,
      mode,
      sourceKind: 'composer',
      composerEl,
      editableEl: editable || null,
      initialEditableText: textSnippet,
      composerRect: composerEl.getBoundingClientRect(),
      inputRect: targetEl.getBoundingClientRect(),
      textRect: measureComposerTextRect(editable, composerEl),
      fontStyle: {
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        fontWeight: cs.fontWeight,
        fontFamily: cs.fontFamily,
        color: cs.color
      },
      textSnippet,
      hasAttachment
    });
  }

  function extractCardMessageText(cardEl) {
    if (!cardEl) return '';
    try {
      const walker = document.createTreeWalker(cardEl, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent || parent.closest('button, [role="button"], [data-aglg-root]')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      const parts = [];
      let node;
      while ((node = walker.nextNode())) {
        if (node.textContent) parts.push(node.textContent);
      }
      return normalizeFlightText(parts.join(' '));
    } catch {
      return normalizeFlightText(cardEl.textContent || '');
    }
  }

  function measureCardTextRect(cardEl) {
    const fallback = measureComposerTextRect(null, cardEl);
    if (!cardEl) return fallback;
    try {
      const walker = document.createTreeWalker(cardEl, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent || parent.closest('button, [role="button"], [data-aglg-root]')) {
            return NodeFilter.FILTER_REJECT;
          }
          return node.textContent && node.textContent.trim().length > 0
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP;
        }
      });
      let firstText = null;
      let lastText = null;
      let node;
      while ((node = walker.nextNode())) {
        if (!firstText) firstText = node;
        lastText = node;
      }
      if (firstText && lastText) {
        const range = document.createRange();
        range.setStart(firstText, 0);
        range.setEnd(lastText, lastText.textContent.length);
        const r = range.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) {
          return { left: r.left, top: r.top, width: r.width, height: r.height };
        }
      }
    } catch {}
    return fallback;
  }

  function capturePendingFromQueueCard(cardEl, mode = 'immediate', cachedItem = null) {
    if (!state.settings.enabled || isReducedMotion()) return;
    const isLive = Boolean(cardEl?.isConnected);
    const cardRect = isLive ? cardEl.getBoundingClientRect() : cachedItem?.lastRect;
    if (!cardRect || cardRect.width <= 0 || cardRect.height <= 0) return;
    const textSnippet = cachedItem?.textSnippet || (isLive ? extractCardMessageText(cardEl) : '');
    const hasAttachment = cachedItem?.hasAttachment ?? Boolean(isLive && cardEl.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    if (!textSnippet && !hasAttachment) return;
    const textRect = isLive ? measureCardTextRect(cardEl) : (cachedItem?.lastTextRect || cardRect);
    const cs = isLive ? getComputedStyle(cardEl) : null;
    const fontStyle = cachedItem?.fontStyle || (cs ? {
      fontSize: cs.fontSize,
      lineHeight: cs.lineHeight,
      fontWeight: cs.fontWeight,
      fontFamily: cs.fontFamily,
      color: cs.color
    } : null);
    const now = performance.now();
    state.lastQueueActionTs = now;
    pushPendingSend({
      ts: now,
      expiresAt: now + 15000,
      mode,
      sourceKind: 'queue-card',
      sourceCardEl: cardEl || cachedItem?.el || null,
      composerRect: cardRect,
      inputRect: cardRect,
      textRect,
      fontStyle,
      textSnippet,
      hasAttachment
    });
  }

  function snapshotQueueCard(cardEl) {
    if (!cardEl?.isConnected) return null;
    const rect = cardEl.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const cs = getComputedStyle(cardEl);
    return {
      el: cardEl,
      textSnippet: extractCardMessageText(cardEl),
      hasAttachment: Boolean(cardEl.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]')),
      fontStyle: {
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        fontWeight: cs.fontWeight,
        fontFamily: cs.fontFamily,
        color: cs.color
      },
      lastRect: rect,
      lastTextRect: measureCardTextRect(cardEl),
      ts: performance.now()
    };
  }

  function registerTrackedQueueCard(cardEl) {
    if (!cardEl?.isConnected) return null;
    const existing = state.trackedQueuedItems.find(item => item?.el === cardEl);
    const snap = snapshotQueueCard(cardEl);
    if (!snap) return existing || null;
    if (existing) {
      existing.textSnippet = snap.textSnippet || existing.textSnippet;
      existing.hasAttachment = snap.hasAttachment;
      existing.lastRect = snap.lastRect;
      existing.lastTextRect = snap.lastTextRect;
      existing.fontStyle = snap.fontStyle;
      return existing;
    }
    state.trackedQueuedItems.push(snap);
    while (state.trackedQueuedItems.length > 12) state.trackedQueuedItems.shift();
    return snap;
  }

  function findQueueCardForButton(btn) {
    if (!btn || btn.nodeType !== 1) return null;
    if (btn.closest('.surface-composer-card, [data-testid="user-input-step"], [role="menu"], [role="listbox"], .agy-composer-footer, [contenteditable="true"], textarea, [data-aglg-root], .files-changed-header, div.bg-sidebar')) {
      return null;
    }
    for (const item of state.trackedQueuedItems) {
      if (item?.el?.isConnected && item.el.contains(btn)) {
        return item.el;
      }
    }
    let cur = btn.parentElement;
    for (let depth = 0; cur && depth < 6; depth += 1, cur = cur.parentElement) {
      if (cur.matches('.surface-composer, .surface-composer-card, [data-main-content-body="true"], [data-testid="conversation-view"], [data-testid="agent-response"], body, html')) {
        break;
      }
      if (cur.matches('.files-changed-header, [data-testid="step-plan"], [data-testid="aux-pane-floating-composer-status"], [data-testid="idle-status-text"]')) {
        break;
      }
      if (cur.querySelector('[contenteditable="true"], textarea, .surface-composer-card')) {
        break;
      }
      const rect = cur.getBoundingClientRect();
      if (rect.width >= 60 && rect.height >= 22 && rect.height <= 260) {
        const text = extractCardMessageText(cur);
        const hasAtt = Boolean(cur.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
        if (text || hasAtt) return cur;
      }
    }
    return null;
  }

  function refreshTrackedQueuedItemRects() {
    if (!state.trackedQueuedItems.length) return;
    const now = performance.now();
    const next = [];
    for (const item of state.trackedQueuedItems) {
      if (!item?.el || (now - item.ts) > 15 * 60_000) continue;
      if (item.el.isConnected) {
        const curText = extractCardMessageText(item.el);
        const curHasAtt = Boolean(item.el.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
        // React index-keyed lists can update a card node in place when the top item dequeues
        if (item.textSnippet && curText && curText !== item.textSnippet) {
          capturePendingFromQueueCard(null, 'dequeue', item);
          item.textSnippet = curText;
          item.hasAttachment = curHasAtt;
          item.ts = now;
        }
        const rect = item.el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          item.lastRect = rect;
          item.lastTextRect = measureCardTextRect(item.el);
        }
        next.push(item);
      } else {
        const rect = item.lastRect;
        if (rect && rect.width > 0 && rect.height > 0 && rect.bottom >= -40 && rect.top <= window.innerHeight + 40) {
          const alreadyPending = state.pendingSends.some(p =>
            p.sourceCardEl === item.el
            || (p.sourceKind === 'queue-card' && (now - p.ts) < 500 && p.textSnippet === item.textSnippet && p.hasAttachment === item.hasAttachment)
          );
          if (!alreadyPending) {
            capturePendingFromQueueCard(null, 'dequeue', item);
          }
        }
      }
    }
    state.trackedQueuedItems = next;
  }

  function scanVisibleQueueCards() {
    const composers = [...document.querySelectorAll('.surface-composer')];
    const skipScope = '.surface-composer-card, .files-changed-header, [data-testid="user-input-step"], [data-testid="agent-response"], [data-testid="step-plan"], [data-aglg-root], [role="menu"], [role="dialog"]';
    for (const comp of composers) {
      if (!comp?.isConnected) continue;
      const compCard = comp.querySelector('.surface-composer-card') || comp;
      const compRect = compCard.getBoundingClientRect();
      if (compRect.width <= 0 || compRect.height <= 0) continue;
      const containers = [comp];
      if (comp.parentElement && !comp.parentElement.matches('[data-main-content-body="true"], [data-testid="conversation-view"], body, html')) {
        containers.push(comp.parentElement);
      }
      for (const root of containers) {
        for (const btn of root.querySelectorAll('button, [role="button"]')) {
          if (btn.closest(skipScope)) continue;
          const isQueueBtn = classifySendTrigger(btn) === 'immediate' || isQueueDestructiveOrEditButton(btn);
          if (!isQueueBtn) continue;
          const btnRect = btn.getBoundingClientRect();
          if (btnRect.width <= 0 || btnRect.height <= 0 || btnRect.bottom > compRect.top + 16) continue;
          const cardEl = findQueueCardForButton(btn);
          if (!cardEl) continue;
          const cardRect = cardEl.getBoundingClientRect();
          if (cardRect.width > 0 && cardRect.height > 0 && cardRect.bottom <= compRect.top + 16) {
            registerTrackedQueueCard(cardEl);
          }
        }
      }
    }
  }

  function buildSyntheticQueueOriginPending(bubbleEl) {
    if (!bubbleEl?.isConnected) return null;
    const bRect = bubbleEl.getBoundingClientRect();
    const composers = [...document.querySelectorAll('.surface-composer-card, .surface-composer')]
      .filter(elNode => elNode.isConnected && !elNode.closest('[data-aglg-root]'));
    let composerEl = null;
    let composerRect = null;
    for (const comp of composers) {
      const r = comp.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top > 0) {
        composerEl = comp;
        composerRect = r;
        break;
      }
    }
    if (!composerRect) return null;
    const approxH = Math.min(Math.max(36, bRect.height), 72);
    const originTop = Math.max(
      bRect.top + 40,
      Math.min(window.innerHeight - 56, composerRect.top - approxH - 10)
    );
    if (originTop <= bRect.top + 16) return null;
    const originRect = {
      left: composerRect.left,
      top: originTop,
      width: Math.max(120, Math.min(composerRect.width, bRect.width || composerRect.width)),
      height: approxH
    };
    const originTextRect = {
      left: originRect.left + 14,
      top: originRect.top + 10,
      width: Math.max(40, originRect.width - 28),
      height: Math.max(18, approxH - 20)
    };
    const cs = getComputedStyle(composerEl);
    return {
      ts: performance.now(),
      expiresAt: performance.now() + 5000,
      mode: 'dequeue',
      sourceKind: 'synthetic-queue',
      composerRect: originRect,
      inputRect: originRect,
      textRect: originTextRect,
      fontStyle: {
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        fontWeight: cs.fontWeight,
        fontFamily: cs.fontFamily,
        color: cs.color
      },
      textSnippet: normalizeFlightText(bubbleEl.textContent || ''),
      hasAttachment: Boolean(bubbleEl.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'))
    };
  }

  function findQueuedCardCandidate(addedNodes, pending) {
    if (!pending || pending.sourceKind !== 'composer') return null;
    const snippet = pending.textSnippet || '';
    if (snippet.length < 1 && !pending.hasAttachment) return null;
    const probe = snippet.length >= 2 ? snippet.slice(0, 28) : snippet;
    const trackedEls = new Set(state.trackedQueuedItems.map(i => i.el));
    const skipAncestors = '.surface-composer-card, [data-testid="user-input-step"], [data-testid="agent-response"], [data-testid="planner-response-text"], [data-markdown-root], [contenteditable="true"], textarea, [role="menu"], [role="listbox"], [role="dialog"], div.bg-sidebar, [data-aglg-root], .files-changed-header';

    let best = null;
    let bestArea = Infinity;
    const consider = node => {
      if (!node || node.nodeType !== 1 || !node.isConnected) return;
      if (trackedEls.has(node) || node.closest(skipAncestors)) return;
      if (node.querySelector('[contenteditable="true"], textarea, .surface-composer-card')) return;
      const rect = node.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 18 || rect.height > 260) return;
      const cardText = extractCardMessageText(node);
      const hasAtt = Boolean(node.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
      if (probe) {
        if (!cardText) return;
        const matched = probe.length === 1 ? cardText === probe : cardText.includes(probe);
        if (!matched) return;
      } else if (!hasAtt) {
        return;
      }
      // Promote inner text span/p to enclosing card row if available
      let candidate = node;
      let candRect = rect;
      const matchedLen = cardText.length;
      for (let up = 0, p = node.parentElement; up < 4 && p && p !== document.body; up += 1, p = p.parentElement) {
        if (trackedEls.has(p) || p.matches('.surface-composer, body, html') || p.closest(skipAncestors)) break;
        if (p.querySelector('[contenteditable="true"], textarea, .surface-composer-card')) break;
        const pr = p.getBoundingClientRect();
        if (pr.width < 60 || pr.height < 22 || pr.height > 260) break;
        const pText = extractCardMessageText(p);
        if (pText.length > matchedLen + 120) break;
        if (p.querySelector('button, [role="button"]') || pr.height >= 28) {
          candidate = p;
          candRect = pr;
        }
      }
      const area = candRect.width * candRect.height;
      if (area < bestArea) {
        best = candidate;
        bestArea = area;
      }
    };

    for (const root of addedNodes) {
      if (!root || root.nodeType !== 1 || !root.isConnected) continue;
      if (root.closest(skipAncestors)) continue;
      consider(root);
      if (root.querySelectorAll) {
        const children = root.querySelectorAll('div, li, article, section, p, span');
        if (children.length <= 80) {
          for (const child of children) consider(child);
        }
      }
    }
    return best;
  }

  const USER_TURN_FOREIGN_SELECTOR = '[data-testid="agent-response"], [data-testid="planner-response-text"], [data-markdown-root], [data-testid="step-plan"], [data-testid="browser-subagent-step"], [data-testid="computer-subagent-step"], .surface-composer, [contenteditable="true"], textarea';

  function resolveUserTurnRoot(bubble) {
    if (!bubble) return null;
    let root = bubble.closest('[data-testid="user-input-step"]') || bubble;
    for (let d = 0; d < 3 && root.parentElement; d += 1) {
      const p = root.parentElement;
      if (!p || p === document.body || p === document.documentElement) break;
      if (p.matches('[data-main-content-body="true"], [data-testid="conversation-view"], [data-aglg-root], main, section, ul, ol')) {
        break;
      }
      const ovY = getComputedStyle(p).overflowY;
      if (ovY === 'auto' || ovY === 'scroll') break;
      if (p.querySelectorAll('[data-testid="user-message-bubble"]').length > 1) break;
      if (p.querySelector(USER_TURN_FOREIGN_SELECTOR)) break;
      const curRect = root.getBoundingClientRect();
      const pRect = p.getBoundingClientRect();
      if (pRect.height <= 0 || curRect.height <= 0) break;
      if ((pRect.height - curRect.height) > 96 || pRect.height > curRect.height * 3 + 96) break;
      root = p;
    }
    return root;
  }

  function findExternalFooterSiblings(turnRoot, bubble) {
    if (!turnRoot || !bubble || !turnRoot.isConnected) return [];
    const bRect = bubble.getBoundingClientRect();
    if (bRect.height <= 0) return [];
    const matched = [];
    let sib = turnRoot.nextElementSibling;
    for (let i = 0; sib && i < 2; i += 1, sib = sib.nextElementSibling) {
      if (sib.nodeType !== 1) break;
      if (
        sib.matches('[data-testid="user-message-bubble"], [data-testid="user-input-step"], [data-aglg-root]')
        || sib.matches(USER_TURN_FOREIGN_SELECTOR)
        || sib.querySelector('[data-testid="user-message-bubble"], [data-testid="user-input-step"], [data-aglg-root]')
        || sib.querySelector(USER_TURN_FOREIGN_SELECTOR)
      ) {
        break;
      }
      const sRect = sib.getBoundingClientRect();
      if (sRect.height <= 0 || sRect.height > 56 || sRect.top < bRect.bottom - 10 || sRect.top > bRect.bottom + 44) {
        break;
      }
      const isSemanticFooter = sib.matches('[data-testid="user-message-actions"], [data-testid*="user-message-"], [data-testid*="actions"]')
        || Boolean(sib.querySelector('[data-testid="user-message-actions"], button, [role="button"]'))
        || /\b(?:\d+\s*[smhd]\s+ago|just\s+now)\b|刚刚|\d+\s*[秒分时天]前/i.test(sib.textContent || '');
      if (!isSemanticFooter) break;
      matched.push(sib);
    }
    return matched;
  }

  function collectUserStepFooterNodes(turnRoot, bubble, externalFooters = []) {
    if (!bubble) return [];
    const seen = new Set();
    if (turnRoot) {
      let cur = bubble;
      while (cur && cur !== turnRoot) {
        for (let sib = cur.nextElementSibling; sib; sib = sib.nextElementSibling) {
          if (!sib.contains(bubble)) seen.add(sib);
        }
        cur = cur.parentElement;
      }
      const actionsEl = turnRoot.querySelector('[data-testid="user-message-actions"]');
      if (actionsEl) {
        let covered = false;
        for (const n of seen) {
          if (n === actionsEl || n.contains(actionsEl)) {
            covered = true;
            break;
          }
        }
        if (!covered) seen.add(actionsEl);
      }
    }
    for (const ext of externalFooters) {
      if (!ext || !ext.isConnected || ext.contains(bubble)) continue;
      let covered = false;
      for (const n of seen) {
        if (n === ext || n.contains(ext)) {
          covered = true;
          break;
        }
      }
      if (!covered) seen.add(ext);
    }
    return [...seen];
  }

  function animateMessageFlight(targetEl, pending, { isBubble = true } = {}) {
    if (!targetEl || !pending || isReducedMotion()) return;
    if (state.activeSendFlight) {
      state.activeSendFlight.finish(false);
    }

    const turnRoot = isBubble ? resolveUserTurnRoot(targetEl) : null;
    const hiddenStepNodes = new Set();
    const externalFooterNodes = new Set();
    targetEl.dataset.aglgFlying = '1';
    let finished = false;
    let rafId = 0;
    let flightEl = null;

    const syncExternalFooters = () => {
      if (!isBubble || finished || state.disposed || !targetEl.isConnected) return;
      if (turnRoot?.isConnected) {
        turnRoot.dataset.aglgFlyingStep = '1';
        hiddenStepNodes.add(turnRoot);
      }
      for (const sib of findExternalFooterSiblings(turnRoot || targetEl, targetEl)) {
        sib.dataset.aglgFlyingStep = '1';
        hiddenStepNodes.add(sib);
        externalFooterNodes.add(sib);
      }
    };

    syncExternalFooters();

    const finish = (landed = false) => {
      if (finished) return;
      finished = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (targetEl.isConnected) {
        delete targetEl.dataset.aglgFlying;
      }
      for (const node of hiddenStepNodes) {
        if (node?.isConnected) {
          delete node.dataset.aglgFlyingStep;
        }
      }
      hiddenStepNodes.clear();
      flightEl?.remove();
      flightEl = null;
      if (state.activeSendFlight?.finish === finish) {
        state.activeSendFlight = null;
      }
      if (isBubble && landed && !state.disposed && targetEl.isConnected && !isReducedMotion()) {
        const footerNodes = collectUserStepFooterNodes(
          turnRoot?.isConnected ? turnRoot : null,
          targetEl,
          [...externalFooterNodes]
        );
        for (const node of footerNodes) {
          if (typeof node.animate === 'function') {
            node.animate([
              { opacity: 0 },
              { opacity: 1 }
            ], {
              duration: 180,
              delay: 30,
              easing: 'ease-out',
              fill: 'backwards'
            });
          }
        }
      }
    };

    state.activeSendFlight = { finish, syncExternalFooters };

    rafId = requestAnimationFrame(() => {
      if (finished || state.disposed || !targetEl.isConnected) {
        finish(false);
        return;
      }

      syncExternalFooters();
      const bRect = targetEl.getBoundingClientRect();
      if (
        bRect.width <= 0
        || bRect.height <= 0
        || bRect.bottom < -40
        || bRect.top > window.innerHeight + 40
      ) {
        finish(false);
        return;
      }

      const bStyle = getComputedStyle(targetEl);
      const contentHost = isBubble ? targetEl.querySelector('[data-testid="user-message-content"]') : null;
      const tRect = isBubble
        ? (contentHost?.firstElementChild || contentHost || targetEl).getBoundingClientRect()
        : measureCardTextRect(targetEl);
      const padLeft = parseFloat(bStyle.paddingLeft) || 0;
      const padTop = parseFloat(bStyle.paddingTop) || 0;
      const padRight = parseFloat(bStyle.paddingRight) || 0;
      const padBottom = parseFloat(bStyle.paddingBottom) || 0;

      const textOffsetX = Number.isFinite(tRect.left - bRect.left) ? Math.max(0, tRect.left - bRect.left) : padLeft;
      const textOffsetY = Number.isFinite(tRect.top - bRect.top) ? Math.max(0, tRect.top - bRect.top) : padTop;
      const originLeft = (pending.textRect?.left ?? pending.inputRect.left) - textOffsetX;
      const originTop = (pending.textRect?.top ?? pending.inputRect.top) - textOffsetY;
      const dist = Math.hypot(bRect.left - originLeft, bRect.top - originTop);
      const duration = isBubble
        ? Math.max(320, Math.min(480, Math.round(270 + dist * 0.28)))
        : Math.max(220, Math.min(360, Math.round(190 + dist * 0.25)));

      const beforeStyle = getComputedStyle(targetEl, '::before');
      const useBeforeGlass = Boolean(
        beforeStyle
        && beforeStyle.content
        && beforeStyle.content !== 'none'
        && (
          beforeStyle.backgroundImage !== 'none'
          || (beforeStyle.backdropFilter && beforeStyle.backdropFilter !== 'none')
          || (beforeStyle.backgroundColor && beforeStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' && beforeStyle.backgroundColor !== 'transparent')
        )
      );
      const glassSrc = useBeforeGlass ? beforeStyle : bStyle;
      const combinedShadow = [bStyle.boxShadow, useBeforeGlass ? beforeStyle.boxShadow : '']
        .filter(s => s && s !== 'none')
        .join(', ') || 'none';
      const bgEl = el('div', {
        className: 'aglg-send-flight-bg',
        style: {
          borderRadius: bStyle.borderRadius,
          background: glassSrc.background,
          boxShadow: combinedShadow,
          backdropFilter: glassSrc.backdropFilter || 'none',
          WebkitBackdropFilter: glassSrc.webkitBackdropFilter || glassSrc.backdropFilter || 'none',
          opacity: '0',
          transform: 'scale(0.93)'
        }
      });

      const bodyStyle = {
        paddingTop: `${padTop.toFixed(1)}px`,
        paddingRight: `${padRight.toFixed(1)}px`,
        paddingBottom: `${padBottom.toFixed(1)}px`,
        paddingLeft: `${padLeft.toFixed(1)}px`,
        fontSize: isBubble ? (bStyle.fontSize || pending.fontStyle?.fontSize) : (pending.fontStyle?.fontSize || bStyle.fontSize),
        lineHeight: bStyle.lineHeight,
        fontWeight: bStyle.fontWeight,
        fontFamily: bStyle.fontFamily,
        color: bStyle.color
      };
      if (bStyle.display && bStyle.display.includes('flex')) {
        bodyStyle.display = bStyle.display;
        bodyStyle.flexDirection = bStyle.flexDirection;
        bodyStyle.alignItems = bStyle.alignItems;
        bodyStyle.justifyContent = bStyle.justifyContent;
        bodyStyle.gap = bStyle.gap;
      }
      const bodyEl = el('div', {
        className: 'aglg-send-flight-body',
        style: bodyStyle
      });

      const extraNodes = [];
      for (const child of targetEl.children) {
        const cloned = sanitizeFlightClone(child);
        if (isBubble) {
          if (child === contentHost || (contentHost && child.contains(contentHost))) {
            bodyEl.append(cloned);
          } else {
            cloned.style.opacity = '0';
            extraNodes.push(cloned);
            bodyEl.append(cloned);
          }
        } else {
          const isButtonOnly = child.matches?.('button, [role="button"]')
            || (Boolean(child.querySelector?.('button, [role="button"]')) && !extractCardMessageText(child));
          if (isButtonOnly) {
            cloned.style.opacity = '0';
            extraNodes.push(cloned);
          } else {
            for (const btnNode of cloned.querySelectorAll?.('button, [role="button"]') || []) {
              btnNode.style.opacity = '0';
              extraNodes.push(btnNode);
            }
          }
          bodyEl.append(cloned);
        }
      }
      if (!targetEl.children.length) {
        bodyEl.textContent = targetEl.textContent || pending.textSnippet || '';
      }

      flightEl = el('div', {
        className: 'aglg-send-flight',
        'data-aglg-root': 'send-flight',
        'aria-hidden': 'true',
        style: {
          width: `${bRect.width.toFixed(2)}px`,
          height: `${bRect.height.toFixed(2)}px`,
          transform: `translate3d(${originLeft.toFixed(2)}px, ${originTop.toFixed(2)}px, 0)`
        }
      }, bgEl, bodyEl);
      document.body.append(flightEl);

      const startTime = performance.now();
      const tick = now => {
        if (finished || state.disposed || !targetEl.isConnected) {
          finish(false);
          return;
        }
        syncExternalFooters();
        const u = Math.min(1, (now - startTime) / duration);
        const easeY = 1 - Math.pow(1 - u, 3.2);
        const easeX = 1 - Math.pow(1 - u, 2.8);

        const curDest = targetEl.getBoundingClientRect();
        if (curDest.width > 0 && curDest.height > 0) {
          flightEl.style.width = `${curDest.width.toFixed(2)}px`;
          flightEl.style.height = `${curDest.height.toFixed(2)}px`;
        }
        const destX = curDest.width > 0 ? curDest.left : bRect.left;
        const destY = curDest.height > 0 ? curDest.top : bRect.top;

        const x = originLeft + (destX - originLeft) * easeX;
        const y = originTop + (destY - originTop) * easeY;
        flightEl.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;

        if (u <= 0.42) {
          bgEl.style.opacity = '0';
          bgEl.style.transform = 'scale(0.93)';
        } else {
          const p = Math.min(1, (u - 0.42) / 0.54);
          const bgEase = 1 - Math.pow(1 - p, 2.4);
          const scale = 0.93 + 0.07 * bgEase;
          bgEl.style.opacity = bgEase.toFixed(3);
          bgEl.style.transform = `scale(${scale.toFixed(4)})`;
          for (const extra of extraNodes) {
            extra.style.opacity = bgEase.toFixed(3);
          }
        }

        if (u >= 1) {
          finish(true);
          return;
        }
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    });
  }

  function animateSentMessageBubble(bubble, pending) {
    return animateMessageFlight(bubble, pending, { isBubble: true });
  }

  function findSidebarEl() {
    return document.querySelector('div.bg-sidebar')
      || document.querySelector('[data-testid="sidebar-split"] > :first-child')
      || document.querySelector('[data-sidebar="sidebar"]');
  }

  function syncSidebarOffset() {
    const sidebar = findSidebarEl();
    if (sidebar && sidebar !== observedSidebarEl && typeof ResizeObserver === 'function') {
      sidebarResizeObserver?.disconnect();
      sidebarResizeObserver = new ResizeObserver(() => {
        if (!state.dashboardOpen) return;
        const rect = sidebar.getBoundingClientRect();
        document.documentElement.style.setProperty('--aglg-sidebar-width', `${Math.max(0, Math.round(rect.right))}px`);
      });
      sidebarResizeObserver.observe(sidebar);
      observedSidebarEl = sidebar;
    }
    const width = sidebar ? Math.round(sidebar.getBoundingClientRect().right) : 256;
    document.documentElement.style.setProperty('--aglg-sidebar-width', `${Math.max(0, width)}px`);
  }

  function syncSlidingPill(tabsEl) {
    if (!tabsEl) return;
    const active = tabsEl.querySelector('[aria-selected="true"]');
    if (!active) return;
    tabsEl.style.setProperty('--pill-x', `${active.offsetLeft}px`);
    tabsEl.style.setProperty('--pill-y', `${active.offsetTop}px`);
    tabsEl.style.setProperty('--pill-w', `${active.offsetWidth}px`);
    tabsEl.style.setProperty('--pill-h', `${active.offsetHeight}px`);
    tabsEl.style.setProperty('--pill-opacity', '1');
    if (tabsEl.dataset.pillReady !== 'true') {
      requestAnimationFrame(() => {
        if (tabsEl.isConnected) tabsEl.dataset.pillReady = 'true';
      });
    }
  }

  function getLiveWeeklyWindows() {
    const now = Date.now();
    const DAY_7 = 7 * 86_400_000;
    const poolStarts = {};
    const activeStarts = [];
    for (const g of state.liveQuota.groups || []) {
      const name = String(g.displayName || '');
      const poolKey = /argon/i.test(name) ? 'argon' : /claude|gpt/i.test(name) ? 'claude' : 'gemini';
      const weekly = (g.buckets || []).find(b => b.window === 'weekly' || /weekly/i.test(b.bucketId || ''));
      if (weekly?.resetTimeMs && weekly.resetTimeMs > now) {
        const startMs = weekly.resetTimeMs - DAY_7;
        poolStarts[poolKey] = startMs;
        activeStarts.push(startMs);
      }
    }
    const primaryStart = activeStarts.length ? Math.min(...activeStarts) : null;
    return { weeklyStartMs: primaryStart, weeklyPoolStarts: Object.keys(poolStarts).length ? poolStarts : null };
  }

  async function loadDashboardData() {
    state.dashboardLoading = true;
    state.dashboardError = '';
    renderDashboard();
    try {
      if (state.range === 'weeklyQuota' && !state.liveQuota.groups.length) {
        await fetchLiveQuota(false).catch(() => {});
      }
      const { weeklyStartMs, weeklyPoolStarts } = getLiveWeeklyWindows();
      state.dashboardData = await callHost('telemetry.dashboard', {
        range: state.range,
        weeklyStartMs,
        weeklyPoolStarts
      });
    } catch (err) {
      state.dashboardError = err?.message || '读取本地遥测失败';
    } finally {
      state.dashboardLoading = false;
      if (state.dashboardOpen) renderDashboard();
    }
  }

  function findHostProviders() {
    const src = document.querySelector('[aria-label="Message input"], [data-agy-original-aria-label="Message input"]')
      || document.querySelector('a[href="/customizations"]')
      || document.querySelector('#root')?.firstElementChild
      || document.body?.firstElementChild;
    if (!src) return [];
    const fiberKey = Object.keys(src).find(k => k.startsWith('__reactFiber$'));
    if (!fiberKey) return [];
    const providers = [];
    for (let node = src[fiberKey]; node; node = node.return) {
      if (node.tag === 10 && node.memoizedProps?.value !== undefined) {
        providers.push(node.memoizedProps.value);
      }
    }
    return providers;
  }

  function toTimestampMs(raw) {
    if (raw == null) return null;
    if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
    if (typeof raw === 'bigint') {
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
    if (typeof raw === 'string') {
      const t = Date.parse(raw);
      return Number.isFinite(t) && t > 0 ? t : null;
    }
    if (typeof raw === 'object' && raw.seconds != null) {
      const sec = Number(raw.seconds);
      const nanos = Number(raw.nanos || 0);
      if (Number.isFinite(sec) && sec > 0) {
        return Math.round(sec * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0));
      }
    }
    return null;
  }

  function normalizeQuotaGroups(rawGroups) {
    return (Array.isArray(rawGroups) ? rawGroups : [])
      .filter(g => g && typeof g === 'object')
      .map(g => ({
        displayName: String(g.displayName || '').trim() || '模型额度',
        buckets: (Array.isArray(g.buckets) ? g.buckets : [])
          .filter(b => b && b.disabled !== true)
          .map(b => {
            const rawFrac = b.remaining?.case === 'remainingFraction' ? b.remaining.value : b.remainingFraction;
            const remainingFraction = typeof rawFrac === 'number' && Number.isFinite(rawFrac)
              ? Math.max(0, Math.min(1, rawFrac))
              : null;
            const rawResetMs = toTimestampMs(b.resetTime) ?? toTimestampMs(b.resetTimeMs);
            const resetTimeMs = (remainingFraction != null && remainingFraction >= 1 && b.description === '') ? null : rawResetMs;
            return {
              bucketId: String(b.bucketId || ''),
              window: b.window === 'weekly' || /weekly/i.test(b.bucketId || '') ? 'weekly' : '5h',
              remainingFraction,
              resetTimeMs
            };
          })
      }))
      .filter(g => g.buckets.length > 0);
  }

  async function fetchLiveQuota(forceRefresh = false) {
    if (state.disposed) return;
    const now = Date.now();
    const isForce = Boolean(forceRefresh && now - state.liveQuota.lastForceAt >= 15_000);
    if (isForce) state.liveQuota.lastForceAt = now;

    state.liveQuota.loading = true;
    state.liveQuota.error = '';
    if (state.dashboardOpen && state.activeTab === 'quota' && !state.liveQuota.groups.length) {
      renderDashboardViewportOnly();
    }

    try {
      const providers = findHostProviders();
      const svc = providers.find(v => typeof v?.forkConversation === 'function') || null;
      const ccs = providers.find(v => typeof v?.core?.cloudCodeService?.retrieveUserQuotaSummary === 'function')?.core?.cloudCodeService
        || providers.find(v => typeof v?.cloudCodeService?.retrieveUserQuotaSummary === 'function')?.cloudCodeService
        || null;
      const store = providers.map(v => v?.store).find(s => s?.getState && s?.dispatch) || null;

      let reply = null;
      if (typeof svc?.retrieveUserQuotaSummary === 'function') {
        reply = await svc.retrieveUserQuotaSummary(isForce ? { forceRefresh: true } : {});
      } else if (typeof ccs?.retrieveUserQuotaSummary === 'function') {
        reply = await ccs.retrieveUserQuotaSummary(isForce);
      } else {
        const cached = store?.getState?.()?.modelQuotaApi?.queries?.all;
        if (Array.isArray(cached?.data?.groups)) {
          reply = { response: cached.data, fetchedAt: cached.fulfilledTimeStamp };
        }
      }

      const rawGroups = reply?.response?.groups || reply?.groups || [];
      const groups = normalizeQuotaGroups(rawGroups);
      if (!groups.length) throw new Error('暂未获取到实时额度数据');

      state.liveQuota.groups = groups;
      state.liveQuota.fetchedAt = Number(reply?.fetchedAt) || Date.now();
      state.liveQuota.error = '';
    } catch (err) {
      if (!state.liveQuota.groups.length) {
        state.liveQuota.error = err?.message || '读取 Antigravity 额度失败';
      }
    } finally {
      state.liveQuota.loading = false;
      if (state.dashboardOpen && state.activeTab === 'quota') {
        renderDashboardViewportOnly();
      }
    }
  }

  function navigateToConversation(convId) {
    if (!convId) return;
    const targetPath = `/c/${convId}`;
    try {
      const link = document.querySelector(`a[href^="${targetPath}"]`);
      if (link) {
        closeDashboard();
        link.click();
        return;
      }
      const src = document.querySelector('#root')?.firstElementChild || document.body?.firstElementChild;
      const fiberKey = src && Object.keys(src).find(k => k.startsWith('__reactFiber$'));
      if (fiberKey) {
        for (let node = src[fiberKey]; node; node = node.return) {
          const val = node.memoizedProps?.value;
          if (typeof val?.navigator?.push === 'function') {
            closeDashboard();
            val.navigator.push(targetPath);
            return;
          }
        }
      }
      if (typeof history?.pushState === 'function') {
        closeDashboard();
        history.pushState(null, '', targetPath);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    } catch {}
  }

  function drillToTab(tabId, filters = {}) {
    if (tabId === 'requests') {
      state.reqModelFilter = filters.model ?? 'all';
      state.reqScopeFilter = filters.scope ?? 'all';
      state.reqStatusFilter = filters.status ?? 'all';
      state.reqDayFilter = filters.day ?? '';
      state.reqLimit = 80;
    } else if (tabId === 'errors') {
      state.errModelFilter = filters.model ?? 'all';
      state.errKindFilter = filters.kind ?? 'all';
      state.errMessageFilter = filters.message ?? '';
      state.errLimit = 80;
    }
    state.activeTab = tabId;
    const panel = state.shellEl?.querySelector('.aglg-panel');
    const tabsEl = panel?.querySelector('.aglg-tabs');
    if (tabsEl) {
      for (const b of tabsEl.querySelectorAll('.aglg-tab')) {
        b.setAttribute('aria-selected', b.dataset.tabId === tabId ? 'true' : 'false');
      }
      syncSlidingPill(tabsEl);
    }
    const navTools = panel?.querySelector('.aglg-nav-tools');
    if (navTools) navTools.hidden = !FILTER_TABS.has(tabId);
    renderDashboardViewportOnly();
  }

  function openDashboard() {
    closePopover();
    closeDropdown();
    state.dashboardOpen = true;
    document.documentElement.dataset.aglgDashboard = 'open';
    if (state.navBtnEl) state.navBtnEl.setAttribute('aria-current', 'page');
    syncSidebarOffset();
    if (!state.shellEl) {
      state.shellEl = el('div', {
        className: 'aglg-shell',
        'data-aglg-root': 'dashboard',
        onClick: e => {
          if (e.target === state.shellEl) closeDashboard();
        }
      });
      document.body.append(state.shellEl);
    }
    void loadDashboardData();
    if (!state.liveQuota.groups.length || Date.now() - state.liveQuota.fetchedAt > 30_000) {
      void fetchLiveQuota(false);
    }
  }

  function closeDashboard(immediate = false) {
    closeDropdown(immediate);
    state.dashboardOpen = false;
    delete document.documentElement.dataset.aglgDashboard;
    if (state.navBtnEl) state.navBtnEl.removeAttribute('aria-current');
    if (state.shellEl) {
      const shell = state.shellEl;
      state.shellEl = null;
      dismissAnimatedEl(shell, {
        immediate,
        durationMs: 160,
        onDone: () => {
          for (const node of shell.querySelectorAll('canvas')) {
            node.__aglgOrbHandle?.destroy?.();
          }
          updateOrbScheduler();
        }
      });
    } else {
      updateOrbScheduler();
    }
  }

  function renderOverviewTab(data) {
    const ov = data.overview;
    const maxTokensDay = Math.max(...(data.dailyActivity || []).map(d => d.tokens), 1);

    const errCardSub = ov.errorCount
      ? (ov.canceledCount > 0 && ov.realErrorCount > 0
          ? `真实异常 ${ov.realErrorCount} · 已取消 ${ov.canceledCount}`
          : ov.canceledCount === ov.errorCount
            ? `含 ${ov.canceledCount} 条已取消 · 点击排查`
            : '点击排查错误明细')
      : '本周期无报错事件';

    return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      el('div', { className: 'aglg-metric-grid' },
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-muted' }, '请求次数 / 会话数'),
          el('div', { className: 'aglg-kpi-value' }, `${ov.requests}`),
          el('div', { className: 'aglg-kpi-sub' }, `覆盖 ${ov.conversationCount} 个本地会话`)
        ),
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-muted' }, 'Token 总量'),
          el('div', { className: 'aglg-kpi-value' }, fmtTokens(ov.totalTokens)),
          el('div', { className: 'aglg-kpi-sub' }, `输入 ${fmtTokens(ov.totalInputTokens)} · 缓存 ${fmtTokens(ov.totalCacheReadTokens)} · 输出 ${fmtTokens(ov.totalOutputTokens)}`)
        ),
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-muted' }, '缓存命中率'),
          el('div', { className: 'aglg-kpi-value' }, `${ov.cacheHitRate}%`),
          el('div', { className: 'aglg-kpi-sub' }, `估算节省 ${fmtMoney(ov.totalSavedUsd)}`)
        ),
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-muted' }, '平均输出速率'),
          el('div', { className: 'aglg-kpi-value' }, ov.avgSpeed ? `${ov.avgSpeed} tok/s` : '-'),
          el('div', { className: 'aglg-kpi-sub' }, `平均首字 ${ov.avgTtftMs ? `${ov.avgTtftMs} ms` : '-'}`)
        ),
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-muted' }, '参考费用估算'),
          el('div', { className: 'aglg-kpi-value' }, fmtMoney(ov.totalUsd)),
          el('div', { className: 'aglg-kpi-sub' }, `思维 Token ${fmtTokens(ov.totalThinkingTokens)}`)
        ),
        el('section', {
          className: 'aglg-card aglg-card-clickable',
          role: 'button',
          tabIndex: 0,
          title: '点击跳转到错误事件筛选查看',
          onClick: () => drillToTab('errors', { kind: ov.realErrorCount > 0 ? 'real' : 'all' }),
          onKeydown: e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              drillToTab('errors', { kind: ov.realErrorCount > 0 ? 'real' : 'all' });
            }
          }
        },
          el('div', { className: 'aglg-muted' }, '异常 / 重试'),
          el('div', { className: 'aglg-kpi-value' }, `${ov.errorCount} / ${ov.retryCount}`),
          el('div', { className: 'aglg-kpi-sub' }, errCardSub)
        )
      ),
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '近期每日用量活动（近 14 天）'),
          el('span', { className: 'aglg-muted' }, '点击柱条按日期查看请求')
        ),
        data.dailyActivity?.length
          ? el('div', { className: 'aglg-bar-chart' },
              ...data.dailyActivity.map(d =>
                el('button', {
                  type: 'button',
                  className: 'aglg-bar-col is-clickable',
                  title: `${d.day}: ${d.requests} 次请求 · ${fmtTokens(d.tokens)} tokens · ${fmtMoney(d.usd)}（点击查看明细）`,
                  onClick: () => drillToTab('requests', { day: d.day })
                },
                  el('div', {
                    className: 'aglg-bar-fill',
                    style: { height: `${Math.max(8, Math.round((d.tokens / maxTokensDay) * 82))}px` }
                  }),
                  el('span', { className: 'aglg-bar-label' }, d.day.slice(5))
                )
              )
            )
          : el('div', { className: 'aglg-muted' }, '当前时间范围暂无本地请求记录')
      ),
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '分模型用量拆解'),
          el('span', { className: 'aglg-muted' }, `${data.models.length} 个模型 · 点击行下钻`)
        ),
        data.models.length
          ? el('div', { className: 'aglg-table-wrap' },
              el('table', { className: 'aglg-table' },
                el('thead', null, el('tr', null,
                  el('th', null, '模型'),
                  el('th', null, '请求'),
                  el('th', null, '输入'),
                  el('th', null, '缓存命中'),
                  el('th', null, '输出'),
                  el('th', null, '均速'),
                  el('th', null, '首字'),
                  el('th', null, '估算费用')
                )),
                el('tbody', null, ...data.models.map(m =>
                  el('tr', {
                    className: 'aglg-row-clickable',
                    tabIndex: 0,
                    title: `点击在请求事件中查看 ${m.modelName}`,
                    onClick: () => drillToTab('requests', { model: m.modelName }),
                    onKeydown: e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        drillToTab('requests', { model: m.modelName });
                      }
                    }
                  },
                    el('td', null, m.modelName),
                    el('td', null, String(m.requests)),
                    el('td', null, fmtTokens(m.inputTokens)),
                    el('td', null, `${m.cacheHitRate}%`),
                    el('td', null, fmtTokens(m.outputTokens)),
                    el('td', null, m.avgSpeed ? `${m.avgSpeed} tok/s` : '-'),
                    el('td', null, m.avgTtftMs ? `${m.avgTtftMs} ms` : '-'),
                    el('td', null, fmtMoney(m.totalUsd))
                  )
                ))
              )
            )
          : el('div', { className: 'aglg-muted' }, '暂无模型统计数据')
      )
    );
  }

  function renderRequestsTab(data) {
    const allReqs = Array.isArray(data.requests) ? data.requests : [];
    const activeConvId = detectConversationId(document.querySelector('[data-testid="model-selector-trigger"]')?.closest('.surface-composer-card'));
    const modelOpts = [...new Set(allReqs.map(r => r.modelName).filter(Boolean))];
    if (state.reqModelFilter !== 'all' && !modelOpts.includes(state.reqModelFilter)) {
      modelOpts.unshift(state.reqModelFilter);
    }

    const headTitleEl = el('h3', { className: 'aglg-card-title' }, '请求事件');
    const chipsRowEl = el('div', { className: 'aglg-chips-row' });
    const bodyWrapEl = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } });

    const refreshListOnly = () => {
      const q = state.searchFilter.trim().toLowerCase();
      const filtered = allReqs.filter(r => {
        if (state.reqModelFilter !== 'all' && r.modelName !== state.reqModelFilter) return false;
        if (state.reqScopeFilter === 'current' && activeConvId && r.conversationId !== activeConvId) return false;
        if (state.reqDayFilter && r.dayKey !== state.reqDayFilter) return false;
        if (state.reqStatusFilter === 'ok' && (r.error || r.retries > 0)) return false;
        if (state.reqStatusFilter === 'error' && !r.error && !(r.retries > 0)) return false;
        if (state.reqStatusFilter === 'cache-anomaly' && !r.cacheAnomaly) return false;
        if (state.reqStatusFilter === 'compaction' && !r.isCompaction) return false;
        if (q) {
          const hit = r.modelName.toLowerCase().includes(q)
            || r.title.toLowerCase().includes(q)
            || (r.error || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      });

      headTitleEl.textContent = `请求事件（${filtered.length} 条${allReqs.length >= 1000 ? '+' : ''}）`;

      const chips = [];
      const addChip = (label, onClear) => {
        chips.push(
          el('span', { className: 'aglg-chip' },
            el('span', null, label),
            el('button', { type: 'button', className: 'aglg-chip-x', 'aria-label': '清除条件', onClick: onClear }, '×')
          )
        );
      };
      if (state.reqDayFilter) {
        addChip(`日期: ${state.reqDayFilter}`, () => { state.reqDayFilter = ''; refreshListOnly(); });
      }
      if (state.reqModelFilter !== 'all') {
        addChip(`模型: ${state.reqModelFilter}`, () => { state.reqModelFilter = 'all'; renderDashboardViewportOnly(); });
      }
      if (state.reqScopeFilter === 'current') {
        addChip('范围: 当前会话', () => { state.reqScopeFilter = 'all'; renderDashboardViewportOnly(); });
      }
      if (state.reqStatusFilter !== 'all') {
        const labelMap = { ok: '正常', error: '报错/重试', 'cache-anomaly': '缓存异常', compaction: '压缩' };
        addChip(`状态: ${labelMap[state.reqStatusFilter] || state.reqStatusFilter}`, () => { state.reqStatusFilter = 'all'; renderDashboardViewportOnly(); });
      }
      if (chips.length > 0) {
        chips.push(
          el('button', {
            type: 'button',
            className: 'aglg-btn',
            style: { minHeight: '24px', padding: '0 8px', fontSize: '11.5px' },
            onClick: () => {
              state.searchFilter = '';
              state.reqModelFilter = 'all';
              state.reqScopeFilter = 'all';
              state.reqStatusFilter = 'all';
              state.reqDayFilter = '';
              state.reqLimit = 80;
              renderDashboardViewportOnly();
            }
          }, '清除筛选')
        );
      }
      chipsRowEl.replaceChildren(...chips);
      chipsRowEl.hidden = chips.length === 0;

      if (!filtered.length) {
        bodyWrapEl.replaceChildren(el('div', { className: 'aglg-muted', style: { padding: '8px 0' } }, '当前过滤条件下暂无请求记录'));
        return;
      }

      const shown = filtered.slice(0, state.reqLimit);
      const anomalyText = a => {
        if (!a) return '';
        if (a.kind === 'cleared') return `短间隔 (${a.gapSec}s) 缓存清空：${a.prevHit}% → 0%`;
        if (a.kind === 'dropped') return `短间隔 (${a.gapSec}s) 缓存骤降：${a.prevHit}% → ${a.curHit}%`;
        return `短间隔 (${a.gapSec}s) 连续未命中：缓存读取 0`;
      };

      const tableWrap = el('div', { className: 'aglg-table-wrap' },
        el('table', { className: 'aglg-table' },
          el('thead', null, el('tr', null,
            el('th', null, '时间'),
            el('th', null, '会话'),
            el('th', null, '模型'),
            el('th', null, '输入 / 缓存 / 输出'),
            el('th', null, '缓存命中'),
            el('th', null, '速度 / 首字'),
            el('th', null, '费用'),
            el('th', null, '状态')
          )),
          el('tbody', null, ...shown.map(r => {
            const statusBadge = r.error
              ? el('span', { className: 'aglg-badge', 'data-tone': r.errorKind === 'canceled' ? 'muted' : 'err' }, r.errorKind === 'canceled' ? '已取消' : '报错')
              : r.retries > 0
                ? el('span', { className: 'aglg-badge', 'data-tone': 'warn' }, `重试 ${r.retries}`)
                : el('span', { className: 'aglg-badge', 'data-tone': 'ok' }, '正常');

            const hitCell = el('td', { title: r.cacheAnomaly ? anomalyText(r.cacheAnomaly) : undefined },
              el('span', null, r.cacheHitRate == null ? '-' : `${r.cacheHitRate}%`),
              r.cacheAnomaly
                ? el('span', {
                    className: 'aglg-badge',
                    'data-tone': r.cacheAnomaly.kind === 'missed' ? 'warn' : 'err',
                    style: { marginLeft: '6px' }
                  }, r.cacheAnomaly.kind === 'cleared' ? '清空' : r.cacheAnomaly.kind === 'dropped' ? '骤降' : '未命中')
                : null
            );

            const speedCell = r.isCompaction
              ? (r.streamingMs ? `${(r.streamingMs / 1000).toFixed(1)}s` : '-')
              : `${r.speed ? `${r.speed} tok/s` : '-'}${r.ttftMs ? ` · ${(r.ttftMs / 1000).toFixed(1)}s` : ''}`;

            return el('tr', null,
              el('td', null, fmtTime(r.timestampMs)),
              el('td', null,
                el('button', {
                  type: 'button',
                  className: 'aglg-link-btn',
                  title: `打开会话：${r.title}`,
                  onClick: () => navigateToConversation(r.conversationId)
                }, r.title)
              ),
              el('td', null,
                el('span', null, r.modelName),
                r.isCompaction ? el('span', { className: 'aglg-badge', 'data-tone': 'info', style: { marginLeft: '6px' } }, '压缩') : null
              ),
              el('td', null, `${fmtTokens(r.inputTokens)} / ${fmtTokens(r.cacheReadTokens)} / ${fmtTokens(r.outputTokens)}`),
              hitCell,
              el('td', null, speedCell),
              el('td', null, fmtMoney(r.totalUsd)),
              el('td', null, statusBadge)
            );
          }))
        )
      );

      const footerRow = el('div', { className: 'aglg-load-more' },
        el('span', { className: 'aglg-muted' }, `已显示 ${shown.length} / ${filtered.length} 条`),
        filtered.length > shown.length
          ? el('button', {
              type: 'button',
              className: 'aglg-btn',
              onClick: () => { state.reqLimit += 100; refreshListOnly(); }
            }, '显示更多 (+100)')
          : null
      );

      bodyWrapEl.replaceChildren(tableWrap, footerRow);
    };

    const searchInput = el('input', {
      type: 'search',
      className: 'aglg-input',
      style: { flex: '1 1 180px', minWidth: '140px' },
      placeholder: '搜索模型 / 会话 / 错误内容...',
      value: state.searchFilter,
      onInput: e => {
        state.searchFilter = e.target.value;
        state.reqLimit = 80;
        refreshListOnly();
      }
    });

    const modelSelect = createGlassSelect({
      value: state.reqModelFilter,
      ariaLabel: '按模型筛选',
      minMenuWidth: 168,
      options: [
        { value: 'all', label: '全部模型' },
        ...modelOpts.map(m => ({ value: m, label: m }))
      ],
      onChange: val => {
        state.reqModelFilter = val;
        state.reqLimit = 80;
        refreshListOnly();
      }
    });

    const scopeSelect = createGlassSelect({
      value: state.reqScopeFilter,
      ariaLabel: '会话范围',
      minMenuWidth: 120,
      options: [
        { value: 'all', label: '全部会话' },
        { value: 'current', label: '当前会话' }
      ],
      onChange: val => {
        state.reqScopeFilter = val;
        state.reqLimit = 80;
        refreshListOnly();
      }
    });

    const statusSelect = createGlassSelect({
      value: state.reqStatusFilter,
      ariaLabel: '按状态筛选',
      minMenuWidth: 130,
      options: [
        { value: 'all', label: '全部结果' },
        { value: 'ok', label: '正常' },
        { value: 'error', label: '报错 / 重试' },
        { value: 'cache-anomaly', label: '缓存异常' },
        { value: 'compaction', label: '上下文压缩' }
      ],
      onChange: val => {
        state.reqStatusFilter = val;
        state.reqLimit = 80;
        refreshListOnly();
      }
    });

    refreshListOnly();

    return el('section', { className: 'aglg-card', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      el('div', { className: 'aglg-card-head', style: { marginBottom: 0 } }, headTitleEl),
      el('div', { className: 'aglg-toolbar-row' }, searchInput, modelSelect, scopeSelect, statusSelect),
      chipsRowEl,
      bodyWrapEl
    );
  }

  function renderErrorsTab(data) {
    const errs = data.errors;
    const allErrEvents = Array.isArray(errs.events) ? errs.events : [];
    const modelOpts = [...new Set(allErrEvents.map(ev => ev.modelName).filter(Boolean))];
    if (state.errModelFilter !== 'all' && !modelOpts.includes(state.errModelFilter)) {
      modelOpts.unshift(state.errModelFilter);
    }

    const summaryBodyEl = el('div');
    const detailWrapEl = el('div');

    const renderSummaryTable = () => {
      if (!errs.summary.length) {
        summaryBodyEl.replaceChildren(el('div', { className: 'aglg-muted' }, '本周期所有本地请求均正常完成，未捕获报错或重试异常。'));
        return;
      }
      summaryBodyEl.replaceChildren(
        el('div', { className: 'aglg-table-wrap' },
          el('table', { className: 'aglg-table aglg-errors-summary-table' },
            el('thead', null, el('tr', null, el('th', null, '错误摘要（点击筛选下方明细）'), el('th', { style: { textAlign: 'center' } }, '类型'), el('th', { style: { textAlign: 'right' } }, '次数'))),
            el('tbody', null, ...errs.summary.map(s => {
              const selected = state.errMessageFilter === s.message;
              const kindBadge = s.kind === 'canceled'
                ? el('span', { className: 'aglg-badge', 'data-tone': 'muted' }, '已取消')
                : s.kind === 'stall'
                  ? el('span', { className: 'aglg-badge', 'data-tone': 'warn' }, '断流/超时')
                  : el('span', { className: 'aglg-badge', 'data-tone': 'err' }, '请求异常');
              return el('tr', {
                className: `aglg-row-clickable${selected ? ' is-selected' : ''}`,
                tabIndex: 0,
                onClick: () => {
                  state.errMessageFilter = selected ? '' : s.message;
                  state.errLimit = 80;
                  renderSummaryTable();
                  refreshErrorDetails();
                },
                onKeydown: e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    state.errMessageFilter = selected ? '' : s.message;
                    state.errLimit = 80;
                    renderSummaryTable();
                    refreshErrorDetails();
                  }
                }
              },
                el('td', null, s.message),
                el('td', null, kindBadge),
                el('td', null, String(s.count))
              );
            }))
          )
        )
      );
    };

    const refreshErrorDetails = () => {
      const q = state.errSearch.trim().toLowerCase();
      const filtered = allErrEvents.filter(ev => {
        if (state.errModelFilter !== 'all' && ev.modelName !== state.errModelFilter) return false;
        if (state.errKindFilter === 'real' && ev.errorKind === 'canceled') return false;
        if (state.errKindFilter === 'stall' && ev.errorKind !== 'stall') return false;
        if (state.errKindFilter === 'canceled' && ev.errorKind !== 'canceled') return false;
        const msg = ev.error || (ev.retryErrors || []).join(' | ');
        if (state.errMessageFilter && !msg.includes(state.errMessageFilter)) return false;
        if (q) {
          const hit = (ev.title || '').toLowerCase().includes(q)
            || (ev.modelName || '').toLowerCase().includes(q)
            || msg.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      });

      if (!filtered.length) {
        detailWrapEl.replaceChildren(el('div', { className: 'aglg-muted', style: { padding: '6px 0' } }, '当前筛选条件下无异常明细'));
        return;
      }

      const shown = filtered.slice(0, state.errLimit);
      const tableWrap = el('div', { className: 'aglg-table-wrap' },
        el('table', { className: 'aglg-table aglg-errors-detail-table' },
          el('thead', null, el('tr', null,
            el('th', null, '时间'),
            el('th', null, '会话'),
            el('th', null, '模型'),
            el('th', null, '错误内容'),
            el('th', { style: { textAlign: 'right' } }, '操作')
          )),
          el('tbody', null, ...shown.map(ev => {
            const msg = ev.error || (ev.retryErrors || []).join(' | ');
            const isCopied = state.copiedErrorId === ev.id;
            const kindTag = ev.errorKind === 'stall'
              ? el('span', { className: 'aglg-badge', 'data-tone': 'warn' }, '断流超时')
              : ev.errorKind === 'canceled'
                ? el('span', { className: 'aglg-badge', 'data-tone': 'muted' }, '已取消')
                : null;
            return el('tr', null,
              el('td', null, fmtTime(ev.timestampMs)),
              el('td', null,
                el('button', {
                  type: 'button',
                  className: 'aglg-link-btn',
                  title: `打开会话：${ev.title}`,
                  onClick: () => navigateToConversation(ev.conversationId)
                }, ev.title)
              ),
              el('td', { title: ev.modelName }, ev.modelName),
              el('td', null,
                el('div', { className: 'aglg-err-cell' },
                  kindTag,
                  el('span', {
                    className: `aglg-err-msg${ev.errorKind === 'canceled' ? ' is-muted' : ''}`,
                    title: msg
                  }, msg)
                )
              ),
              el('td', null,
                el('button', {
                  type: 'button',
                  className: 'aglg-btn aglg-copy-btn',
                  onClick: async () => {
                    try {
                      await navigator.clipboard.writeText(msg);
                      state.copiedErrorId = ev.id;
                      refreshErrorDetails();
                      setTimeout(() => {
                        if (state.copiedErrorId === ev.id) {
                          state.copiedErrorId = '';
                          if (state.dashboardOpen && state.activeTab === 'errors') refreshErrorDetails();
                        }
                      }, 1500);
                    } catch {}
                  }
                }, isCopied ? '已复制' : '复制')
              )
            );
          }))
        )
      );

      const footerRow = el('div', { className: 'aglg-load-more' },
        el('span', { className: 'aglg-muted' }, `已显示 ${shown.length} / ${filtered.length} 条`),
        filtered.length > shown.length
          ? el('button', {
              type: 'button',
              className: 'aglg-btn',
              onClick: () => { state.errLimit += 100; refreshErrorDetails(); }
            }, '显示更多 (+100)')
          : null
      );

      detailWrapEl.replaceChildren(tableWrap, footerRow);
    };

    const searchInput = el('input', {
      type: 'search',
      className: 'aglg-input',
      style: { flex: '1 1 180px', minWidth: '140px' },
      placeholder: '搜索错误内容 / 会话 / 模型...',
      value: state.errSearch,
      onInput: e => {
        state.errSearch = e.target.value;
        state.errLimit = 80;
        refreshErrorDetails();
      }
    });

    const kindSelect = createGlassSelect({
      value: state.errKindFilter,
      ariaLabel: '按异常类型筛选',
      minMenuWidth: 132,
      options: [
        { value: 'all', label: '全部记录' },
        { value: 'real', label: '仅真实异常' },
        { value: 'stall', label: '断流 / 超时' },
        { value: 'canceled', label: '用户取消' }
      ],
      onChange: val => {
        state.errKindFilter = val;
        state.errLimit = 80;
        refreshErrorDetails();
      }
    });

    const modelSelect = createGlassSelect({
      value: state.errModelFilter,
      ariaLabel: '按模型筛选',
      minMenuWidth: 156,
      options: [
        { value: 'all', label: '全部模型' },
        ...modelOpts.map(m => ({ value: m, label: m }))
      ],
      onChange: val => {
        state.errModelFilter = val;
        state.errLimit = 80;
        refreshErrorDetails();
      }
    });

    renderSummaryTable();
    refreshErrorDetails();

    return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '错误分类汇总'),
          el('span', { className: 'aglg-badge', 'data-tone': errs.realTotal ? 'err' : errs.total ? 'muted' : 'ok' },
            `${errs.total} 条（真实异常 ${errs.realTotal ?? errs.total} · 已取消 ${errs.canceledTotal ?? 0}）`)
        ),
        summaryBodyEl
      ),
      allErrEvents.length
        ? el('section', { className: 'aglg-card', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
            el('div', { className: 'aglg-card-head', style: { marginBottom: 0 } },
              el('h3', { className: 'aglg-card-title' }, '异常明细日志'),
              state.errMessageFilter
                ? el('button', {
                    type: 'button',
                    className: 'aglg-btn',
                    onClick: () => {
                      state.errMessageFilter = '';
                      renderSummaryTable();
                      refreshErrorDetails();
                    }
                  }, '清除摘要筛选')
                : null
            ),
            el('div', { className: 'aglg-toolbar-row' }, searchInput, kindSelect, modelSelect),
            detailWrapEl
          )
        : null
    );
  }

  function computeWeeklyPace(bucket, now = Date.now()) {
    if (!bucket || bucket.window !== 'weekly') return null;
    const frac = bucket.remainingFraction;
    const resetMs = bucket.resetTimeMs;
    if (frac == null || frac >= 0.999 || !resetMs || resetMs <= now) return null;
    const DAY_MS = 86_400_000;
    const SEVEN_DAYS_MS = 7 * DAY_MS;
    const cycleStartMs = resetMs - SEVEN_DAYS_MS;
    const elapsedMs = Math.max(0, Math.min(SEVEN_DAYS_MS, now - cycleStartMs));
    const remainingMs = Math.max(0, resetMs - now);
    const dayIndex = Math.min(7, Math.max(1, Math.floor(elapsedMs / DAY_MS) + 1));
    const expectedFrac = Math.max(0, Math.min(1, remainingMs / SEVEN_DAYS_MS));
    const expectedPct = Math.round(expectedFrac * 100);
    const tickPct = Number(Math.min(98, Math.max(2, expectedFrac * 100)).toFixed(2));
    const deltaPct = Math.round((frac - expectedFrac) * 100);
    return { dayIndex, expectedPct, tickPct, deltaPct };
  }

  function fmtResetRelative(resetMs, now = Date.now()) {
    if (!resetMs) return '满额';
    const diff = resetMs - now;
    if (diff <= 0) return '即将重置';
    const mins = Math.round(diff / 60_000);
    if (mins < 60) return `${Math.max(1, mins)} 分钟后重置`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) return remMins > 0 ? `${hours} 小时 ${remMins} 分后重置` : `${hours} 小时后重置`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `${days} 天 ${remHours} 小时后重置` : `${days} 天后重置`;
  }

  function renderQuotaTab() {
    const q = state.liveQuota;
    const now = Date.now();
    const poolUsage = state.dashboardData?.quotaPools || {};
    const cooldownLeft = Math.max(0, Math.ceil((15_000 - (now - (q.lastForceAt || 0))) / 1000));

    const handleRefreshClick = () => {
      if (q.loading) return;
      const nowClick = Date.now();
      const left = Math.max(0, Math.ceil((15_000 - (nowClick - (q.lastForceAt || 0))) / 1000));
      if (left > 0) {
        q.notice = `冷却中，${left} 秒后可再次强制刷新`;
        renderDashboardViewportOnly();
        return;
      }
      q.notice = '';
      void fetchLiveQuota(true);
    };

    const toolbar = el('div', { className: 'aglg-quota-toolbar' },
      el('span', { className: 'aglg-muted' },
        q.notice || (q.fetchedAt ? `更新于 ${fmtTime(q.fetchedAt)}` : 'Antigravity 实时额度')
      ),
      el('button', {
        type: 'button',
        className: 'aglg-btn',
        disabled: q.loading,
        title: cooldownLeft > 0 ? `${cooldownLeft} 秒后可再次刷新` : '立即拉取最新额度',
        onClick: handleRefreshClick
      }, q.loading ? '刷新中...' : '↻ 刷新')
    );

    if (q.loading && !q.groups.length) {
      return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        toolbar,
        el('div', { className: 'aglg-card aglg-muted' }, '正在读取实时额度...')
      );
    }

    if (q.error && !q.groups.length) {
      return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        toolbar,
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-card-head', style: { marginBottom: 0 } },
            el('span', { style: { color: 'var(--studio-danger-ink)', fontSize: '13px' } }, q.error),
            el('button', {
              type: 'button',
              className: 'aglg-btn',
              onClick: handleRefreshClick
            }, '重试')
          )
        )
      );
    }

    return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      toolbar,
      ...q.groups.map(group => {
        const poolKey = /argon/i.test(group.displayName)
          ? 'argon'
          : /claude|gpt/i.test(group.displayName)
            ? 'claude'
            : 'gemini';
        const localStat = poolUsage[poolKey];
        const orderedBuckets = [
          ...group.buckets.filter(b => b.window === '5h'),
          ...group.buckets.filter(b => b.window === 'weekly')
        ];

        return el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-card-head' },
            el('h3', { className: 'aglg-card-title' }, group.displayName),
            localStat && localStat.requests > 0
              ? el('span', { className: 'aglg-muted' }, `本轮 ${localStat.requests} 次 · ${fmtTokens(localStat.totalTokens)} · ${fmtMoney(localStat.totalUsd)}`)
              : null
          ),
          el('div', { className: 'aglg-grid-2' },
            ...orderedBuckets.map(bucket => {
              const frac = bucket.remainingFraction;
              const pctNum = frac == null ? null : frac * 100;
              const tone = pctNum == null ? 'ok' : pctNum < 10 ? 'err' : pctNum < 25 ? 'warn' : 'ok';
              const isWeekly = bucket.window === 'weekly';
              const pace = computeWeeklyPace(bucket, now);
              const paceLabel = pace
                ? (pace.deltaPct > 2
                    ? `结余 +${pace.deltaPct}%`
                    : pace.deltaPct < -2
                      ? `超前 ${Math.abs(pace.deltaPct)}%`
                      : '平稳')
                : '';

              return el('div', { className: 'aglg-quota-bucket' },
                el('div', { className: 'aglg-quota-bucket-head' },
                  el('span', { className: 'aglg-setting-label' }, isWeekly ? '周限额' : '5 小时限额'),
                  el('span', { className: 'aglg-quota-pct', 'data-tone': tone }, pctNum == null ? '-' : `${pctNum.toFixed(1)}%`)
                ),
                el('div', {
                  className: 'aglg-quota-track',
                  title: pace ? `第 ${pace.dayIndex}/7 天 · 匀速参考剩余 ${pace.expectedPct}%` : undefined
                },
                  el('div', {
                    className: 'aglg-quota-fill',
                    'data-tone': tone,
                    style: { width: `${Math.max(0, Math.min(100, pctNum ?? 0))}%` }
                  }),
                  pace ? el('div', { className: 'aglg-quota-pace', style: { left: `${pace.tickPct}%` } }) : null
                ),
                el('div', { className: 'aglg-quota-meta' },
                  el('span', { title: bucket.resetTimeMs ? fmtDateFull(bucket.resetTimeMs) : undefined }, fmtResetRelative(bucket.resetTimeMs, now)),
                  paceLabel ? el('span', null, paceLabel) : null
                )
              );
            })
          )
        );
      })
    );
  }

  function renderPricingTab(data) {
    const pricingInfo = data.pricing && !Array.isArray(data.pricing)
      ? data.pricing
      : { rows: Array.isArray(data.pricing) ? data.pricing : [], checkedAt: '', status: 'snapshot' };
    const rows = pricingInfo.rows || [];
    const curLabel = state.settings.currency === 'CNY' ? 'CNY ¥' : 'USD $';
    const syncText = pricingInfo.checkedAt
      ? `官方同步于 ${fmtTime(Date.parse(pricingInfo.checkedAt))}`
      : '内置官方标准价基线（编辑按 USD/1M 保存）';

    return el('section', { className: 'aglg-card' },
      el('div', { className: 'aglg-card-head' },
        el('div', null,
          el('h3', { className: 'aglg-card-title' }, `模型单价（${curLabel} / 1M Tokens）`),
          el('div', { className: 'aglg-muted', style: { marginTop: '2px' } }, syncText)
        ),
        el('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          el('button', {
            type: 'button',
            className: 'aglg-btn',
            disabled: state.pricingRefreshing,
            onClick: async () => {
              state.pricingRefreshing = true;
              state.pricingError = '';
              renderDashboardViewportOnly();
              try {
                await callHost('pricing.refresh');
                await loadDashboardData();
              } catch (err) {
                state.pricingError = err?.message || '拉取官方价格失败';
              } finally {
                state.pricingRefreshing = false;
                if (state.dashboardOpen && state.activeTab === 'pricing') renderDashboardViewportOnly();
              }
            }
          }, state.pricingRefreshing ? '拉取中...' : '↻ 拉取官方价格'),
          el('button', {
            type: 'button',
            className: 'aglg-btn',
            onClick: async () => {
              const next = await callHost('pricing.reset');
              if (next) state.settings = next;
              await loadDashboardData();
            }
          }, '全部恢复默认')
        )
      ),
      state.pricingError
        ? el('div', { style: { color: 'var(--studio-danger-ink)', fontSize: '12px', marginBottom: '10px' } }, state.pricingError)
        : null,
      el('div', { className: 'aglg-table-wrap' },
        el('table', { className: 'aglg-table' },
          el('thead', null, el('tr', null,
            el('th', null, '模型'),
            el('th', null, `输入 (${curLabel})`),
            el('th', null, `缓存 (${curLabel})`),
            el('th', null, `输出 (${curLabel})`),
            el('th', null, '自定义 USD / 保存')
          )),
          el('tbody', null, ...rows.map(row => {
            const inInput = el('input', { type: 'number', step: '0.01', min: '0', className: 'aglg-input', style: { width: '74px' }, value: String(row.inputPerM) });
            const cacheInput = el('input', { type: 'number', step: '0.005', min: '0', className: 'aglg-input', style: { width: '74px' }, value: String(row.cacheReadPerM) });
            const outInput = el('input', { type: 'number', step: '0.01', min: '0', className: 'aglg-input', style: { width: '74px' }, value: String(row.outputPerM) });
            const saveBtn = el('button', {
              type: 'button',
              className: 'aglg-btn',
              onClick: async () => {
                saveBtn.textContent = '保存中...';
                const next = await callHost('pricing.set', {
                  modelKey: row.modelKey,
                  inputPerM: Number(inInput.value),
                  cacheReadPerM: Number(cacheInput.value),
                  outputPerM: Number(outInput.value)
                });
                if (next) state.settings = next;
                await loadDashboardData();
              }
            }, row.isCustom ? '更新*' : '保存');

            return el('tr', null,
              el('td', null,
                el('span', null, row.displayName),
                row.isCustom ? el('span', { className: 'aglg-badge', 'data-tone': 'info', style: { marginLeft: '6px' } }, '自定义') : null
              ),
              el('td', null, fmtUnitRate(row.inputPerM)),
              el('td', null, fmtUnitRate(row.cacheReadPerM)),
              el('td', null, fmtUnitRate(row.outputPerM)),
              el('td', null,
                el('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'nowrap' } },
                  inInput,
                  cacheInput,
                  outInput,
                  saveBtn
                )
              )
            );
          }))
        )
      )
    );
  }

  function renderSettingsTab() {
    const s = state.settings;
    const updateSetting = async patch => {
      const next = await callHost('settings.set', patch);
      if (next) globalThis.__aglgApplySettings(next);
    };

    const switchControl = (checked, ariaLabel, onToggle) =>
      el('button', {
        type: 'button',
        role: 'switch',
        className: 'aglg-switch',
        'aria-checked': checked ? 'true' : 'false',
        'aria-label': ariaLabel,
        onClick: () => void onToggle(!checked)
      }, el('span', { className: 'aglg-switch-thumb' }));

    const intensityVal = Math.round(Number(s.backdropIntensity) || 100);
    const rangeValEl = el('span', { className: 'aglg-range-val' }, `${intensityVal}%`);
    const rangeInput = el('input', {
      type: 'range',
      className: 'aglg-range',
      min: '50',
      max: '130',
      value: String(intensityVal),
      'aria-label': '模糊度',
      onInput: e => {
        const val = Number(e.target.value) || 100;
        rangeValEl.textContent = `${val}%`;
        state.settings.backdropIntensity = val;
        const scale = Math.max(0.5, Math.min(1.3, val / 100));
        document.documentElement.style.setProperty('--aglg-glass-scale', String(scale));
      },
      onChange: e => void updateSetting({ backdropIntensity: Number(e.target.value) })
    });

    const activePreviewState = s.orbsMode === 'auto' ? state.orbPreviewState : s.orbsMode;
    const orbMiniStage = el('div', { className: 'aglg-orb-mini-stage', 'aria-hidden': 'true' });
    const previewHandle = createOrbCanvas(activePreviewState, 20);
    previewHandle.canvas.__aglgOrbHandle = previewHandle;
    orbMiniStage.append(previewHandle.canvas);

    const orbModeSelect = createGlassSelect({
      value: s.orbsMode || 'auto',
      ariaLabel: '光球形态',
      minMenuWidth: 150,
      options: [
        { value: 'auto', label: '自动' },
        ...ORB_STATES_META.map(meta => ({ value: meta.id, label: meta.short }))
      ],
      onPreview: val => {
        const target = val === 'auto' ? state.orbPreviewState : val;
        previewHandle.setState(target);
      },
      onPreviewEnd: () => {
        const target = s.orbsMode === 'auto' ? state.orbPreviewState : s.orbsMode;
        previewHandle.setState(target);
      },
      onChange: val => {
        if (val !== 'auto' && VALID_ORB_STATES.has(val)) state.orbPreviewState = val;
        setOrbsSettings({ orbsMode: val });
      }
    });

    const togglePill = (label, active, onClick) =>
      el('button', {
        type: 'button',
        className: 'aglg-toggle-pill',
        'aria-pressed': active ? 'true' : 'false',
        onClick
      }, label);

    const glassDisabled = !s.glassThemeEnabled;
    const orbsDisabled = !s.orbsEnabled;

    return el('div', { className: 'aglg-settings-stack' },
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '外观')
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '液态玻璃'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(s.glassThemeEnabled, '液态玻璃', v => updateSetting({ glassThemeEnabled: v }))
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '布局重构优化'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(s.layoutRefinementEnabled, '布局重构优化', v => setLayoutRefinement(v))
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '界面中文汉化'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(s.localizeHostUi, '界面中文汉化', v => setLocalizeHostUi(v))
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '冷启动自动重启注入 (macOS)'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(s.macAutoRelaunch !== false, '冷启动自动重启注入 (macOS)', v => setMacAutoRelaunch(v))
          )
        ),
        el('div', { className: glassDisabled ? 'aglg-setting-group-disabled' : '' },
          el('div', { className: 'aglg-setting-row' },
            el('div', { className: 'aglg-setting-label' }, '配色'),
            el('div', { className: 'aglg-setting-control' },
              el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': '配色' },
                ...[
                  { id: 'light', label: '暖石' },
                  { id: 'dark', label: '深炭' },
                  { id: 'auto', label: '自动' }
                ].map(opt =>
                  el('button', {
                    type: 'button',
                    className: 'aglg-theme-seg-btn',
                    'aria-pressed': (s.themeMode || 'auto') === opt.id ? 'true' : 'false',
                    onClick: () => setThemeMode(opt.id)
                  }, opt.label)
                )
              )
            )
          ),
          el('div', { className: 'aglg-setting-row' },
            el('div', { className: 'aglg-setting-label' }, '模糊度'),
            el('div', { className: 'aglg-setting-control' },
              el('div', { className: 'aglg-range-wrap' }, rangeInput, rangeValEl)
            )
          )
        )
      ),
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '动效与遥测')
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label', style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } },
            orbMiniStage,
            el('span', null, 'Thinking Orbs')
          ),
          el('div', { className: 'aglg-setting-control' },
            switchControl(s.orbsEnabled, 'Thinking Orbs', v => setOrbsSettings({ orbsEnabled: v }))
          )
        ),
        el('div', { className: orbsDisabled ? 'aglg-setting-group-disabled' : '' },
          el('div', { className: 'aglg-setting-row' },
            el('div', { className: 'aglg-setting-label' }, '光球位置'),
            el('div', { className: 'aglg-setting-control' },
              el('div', { className: 'aglg-toggle-group', role: 'group', 'aria-label': '光球位置' },
                togglePill('对话', s.orbsChatEnabled, () => setOrbsSettings({ orbsChatEnabled: !s.orbsChatEnabled })),
                togglePill('侧栏', s.orbsSidebarEnabled, () => setOrbsSettings({ orbsSidebarEnabled: !s.orbsSidebarEnabled }))
              )
            )
          ),
          el('div', { className: 'aglg-setting-row' },
            el('div', { className: 'aglg-setting-label' }, '光球形态'),
            el('div', { className: 'aglg-setting-control' }, orbModeSelect)
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '输入框胶囊'),
          el('div', { className: 'aglg-setting-control' },
            el('div', { className: 'aglg-toggle-group', role: 'group', 'aria-label': '输入框胶囊' },
              togglePill('上下文', s.showContextRing, () => void updateSetting({ showContextRing: !s.showContextRing })),
              togglePill('速率', s.showSpeedStats, () => void updateSetting({ showSpeedStats: !s.showSpeedStats }))
            )
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '流式输出顺滑防抖'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(s.smoothStreamingEnabled, '流式输出顺滑防抖', v => setSmoothStreaming(v))
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '币种'),
          el('div', { className: 'aglg-setting-control' },
            el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': '币种' },
              ...[
                { id: 'USD', label: 'USD $' },
                { id: 'CNY', label: 'CNY ¥' }
              ].map(opt =>
                el('button', {
                  type: 'button',
                  className: 'aglg-theme-seg-btn',
                  'aria-pressed': s.currency === opt.id ? 'true' : 'false',
                  onClick: () => void updateSetting({ currency: opt.id }).then(loadDashboardData)
                }, opt.label)
              )
            )
          )
        )
      )
    );
  }

  function renderDashboardViewportOnly() {
    closeDropdown();
    const viewport = state.shellEl?.querySelector('.aglg-viewport');
    if (!viewport) return;
    for (const node of viewport.querySelectorAll('canvas')) {
      node.__aglgOrbHandle?.destroy?.();
    }
    viewport.replaceChildren();
    if (state.dashboardError) {
      viewport.append(el('div', { className: 'aglg-card', style: { color: 'var(--studio-danger-ink)' } }, state.dashboardError));
      return;
    }
    if (!state.dashboardData && state.dashboardLoading && state.activeTab !== 'quota' && state.activeTab !== 'settings') {
      viewport.append(el('div', { className: 'aglg-card aglg-muted' }, '正在解析本地会话数据库...'));
      return;
    }
    if (!state.dashboardData && state.activeTab !== 'quota' && state.activeTab !== 'settings') return;

    if (state.activeTab === 'overview') viewport.append(renderOverviewTab(state.dashboardData));
    else if (state.activeTab === 'requests') viewport.append(renderRequestsTab(state.dashboardData));
    else if (state.activeTab === 'errors') viewport.append(renderErrorsTab(state.dashboardData));
    else if (state.activeTab === 'quota') viewport.append(renderQuotaTab());
    else if (state.activeTab === 'pricing') viewport.append(renderPricingTab(state.dashboardData));
    else if (state.activeTab === 'settings') viewport.append(renderSettingsTab());
    updateOrbScheduler();
  }

  const FILTER_TABS = new Set(['overview', 'requests', 'errors']);

  function renderDashboard() {
    if (!state.dashboardOpen || !state.shellEl) return;

    let panel = state.shellEl.querySelector('.aglg-panel');
    if (!panel) {
      let navTools = null;
      const tabsEl = el('nav', { className: 'aglg-tabs', role: 'tablist', 'aria-label': 'Vantage 视图' },
        ...TABS.map(tab =>
          el('button', {
            type: 'button',
            role: 'tab',
            className: 'aglg-tab',
            'data-tab-id': tab.id,
            'aria-selected': state.activeTab === tab.id ? 'true' : 'false',
            onClick: () => {
              state.activeTab = tab.id;
              for (const b of tabsEl.querySelectorAll('.aglg-tab')) {
                b.setAttribute('aria-selected', b.dataset.tabId === tab.id ? 'true' : 'false');
              }
              if (navTools) navTools.hidden = !FILTER_TABS.has(tab.id);
              syncSlidingPill(tabsEl);
              if (tab.id === 'quota' && (!state.liveQuota.groups.length || Date.now() - state.liveQuota.fetchedAt > 30_000)) {
                void fetchLiveQuota(false);
              }
              renderDashboardViewportOnly();
            }
          }, tab.label)
        )
      );

      const rangeSelect = createGlassSelect({
        value: state.range,
        options: RANGES.map(r => ({ value: r.id, label: r.label })),
        ariaLabel: '统计周期',
        minMenuWidth: 148,
        onChange: val => {
          state.range = val;
          void loadDashboardData();
        }
      });
      rangeSelect.dataset.aglgRangeSelect = '1';

      const refreshBtn = el('button', {
        type: 'button',
        className: 'aglg-btn aglg-btn-icon',
        title: '刷新数据',
        onClick: () => void loadDashboardData()
      }, '↻');

      const themeQuickBtn = el('button', {
        type: 'button',
        className: 'aglg-btn aglg-theme-quick-btn',
        'data-aglg-theme-quick': '',
        onClick: () => {
          const next = resolveColorMode() === 'dark' ? 'light' : 'dark';
          setThemeMode(next);
        }
      });

      const closeBtn = el('button', {
        type: 'button',
        className: 'aglg-btn aglg-btn-icon',
        'aria-label': '关闭',
        title: '关闭 (Esc)',
        onClick: closeDashboard
      }, svgEl(
        'svg',
        { viewBox: '0 0 16 16', width: '14', height: '14', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M4 4l8 8M12 4l-8 8' })
      ));

      navTools = el('div', { className: 'aglg-nav-tools', hidden: !FILTER_TABS.has(state.activeTab) },
        rangeSelect,
        refreshBtn
      );

      const navRow = el('div', { className: 'aglg-nav-row' },
        tabsEl,
        navTools
      );

      const viewportEl = el('div', {
        className: 'aglg-viewport',
        onScroll: () => closeDropdown()
      });

      panel = el('div', {
        className: 'aglg-panel',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': 'Vantage'
      },
        el('header', { className: 'aglg-header' },
          el('div', { className: 'aglg-header-top' },
            el('div', { className: 'aglg-brand' },
              el('div', { className: 'aglg-brand-icon' }, buildBrandSvg()),
              el('h1', { className: 'aglg-brand-title' }, 'Vantage')
            ),
            el('div', { className: 'aglg-header-controls' }, themeQuickBtn, closeBtn)
          ),
          navRow
        ),
        viewportEl
      );

      state.shellEl.replaceChildren(panel);
      syncThemeQuickButton();
      syncSlidingPill(tabsEl);
      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => syncSlidingPill(tabsEl));
        ro.observe(tabsEl);
        cleanupFns.push(() => ro.disconnect());
      }
    } else {
      syncThemeQuickButton();
      const navTools = panel.querySelector('.aglg-nav-tools');
      if (navTools) navTools.hidden = !FILTER_TABS.has(state.activeTab);
    }

    const rangeTrigger = panel.querySelector('[data-aglg-range-select]');
    if (rangeTrigger) {
      const rw = state.dashboardData?.rangeWindow;
      if (rw && rw.startMs > 0) {
        const prefix = rw.source === 'live-quota' ? '本轮周期 · ' : '';
        rangeTrigger.title = `统计周期（${prefix}${fmtTime(rw.startMs)} 起）`;
      } else if (state.range === 'all') {
        rangeTrigger.title = '统计周期（全量历史）';
      } else {
        rangeTrigger.title = '切换统计周期';
      }
    }

    renderDashboardViewportOnly();
  }

  function mountSidebarEntry() {
    if (!state.settings.enabled) {
      document.querySelector('[data-aglg-root="sidebar-nav"]')?.remove();
      state.navBtnEl = null;
      return;
    }

    const customizations = document.querySelector('a[href="/customizations"]');
    const navContainer = customizations?.closest?.('[data-testid="sidebar-navigation-items"]')
      || document.querySelector('[data-testid="sidebar-navigation-items"]');
    const targetParent = navContainer || customizations?.parentElement;
    if (!targetParent) return;

    let wrap = targetParent.querySelector(':scope > [data-aglg-root="sidebar-nav"]');
    if (!wrap) {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-nav-btn',
        'data-testid': 'aglg-sidebar-nav-btn',
        onClick: () => {
          if (state.dashboardOpen) closeDashboard();
          else openDashboard();
        }
      }, buildBrandSvg(), el('span', null, 'Vantage'));

      if (state.dashboardOpen) btn.setAttribute('aria-current', 'page');
      state.navBtnEl = btn;
      wrap = el('div', { className: 'aglg-nav-wrap', 'data-aglg-root': 'sidebar-nav' }, btn);

      let anchor = customizations;
      while (anchor && anchor.parentElement && anchor.parentElement !== targetParent) {
        anchor = anchor.parentElement;
      }
      targetParent.insertBefore(wrap, anchor?.nextSibling || null);
    }
  }

/* === AGLG_I18N_START === */
  // ---------------------------------------------------------------------------
  // Host zh-CN Localization Engine (adapted from agy-powertools native-i18n.js,
  // MIT License, Copyright (c) 2026 WhiteBr1ck and contributors)
  // ---------------------------------------------------------------------------
  (() => {
    if (typeof globalThis.__aglgI18n?.dispose === 'function') {
      try { globalThis.__aglgI18n.dispose(); } catch {}
    }

    const zh = new Map([["Windows Subsystem for Linux","适用于 Linux 的 Windows 子系统"],["Run the app against a Linux environment. Connecting relaunches the app into the selected WSL distro.","在 Linux 环境中运行应用。连接后，应用将重新启动并进入所选的 WSL 发行版。"],["Enter always submits. This adds a second shortcut.","按 Enter 始终提交，此设置可添加第二个快捷键。"],["Terminal: Add to Chat","终端：添加到聊天"],["Terminal: Select All","终端：全选"],["No automations yet","暂无自动化任务"],["Run a prompt on a schedule, like a morning summary of yesterday's changes. Runs show up here.","按计划运行提示词，例如每天早上汇总昨天的变更。运行记录会显示在这里。"],["Settings for conversations outside of projects.","未关联项目的会话设置。"],["Conversations","会话"],["Conversation","会话"],["New chat","新建聊天"],["Chats","聊天"],["Archived conversations","已归档会话"],["Search projects","搜索项目"],["All projects","全部项目"],["Prevent Sleep","防止休眠"],["Prevent the computer from sleeping while the app is running.","应用运行时防止电脑休眠。"],["Keep In Menu Bar","在菜单栏中保留"],["Keep the app accessible from the menu bar and running in the background when all windows are closed.","关闭所有窗口后仍在后台运行，可从菜单栏打开。"],["Enable Remote Control","启用远程控制"],["Manage your conversations from the companion website.","从配套网站管理会话。"],["Remote Control","远程控制"],["Work with local agents from another device.","从其他设备使用本机智能体。"],["Device Name","设备名称"],["A label for this computer when you connect from another device. Changing it reconnects.","从其他设备连接时显示的电脑名称，修改后会重新连接。"],["Open in Remote Control","打开远程控制"],["Nickname","昵称"],["Application","应用"],["Environments","环境"],["Subscription","订阅"],["Pay As You Go","按量付费"],["Select your license","选择许可"],["Manage your plan, credentials, and general preferences.","管理套餐、凭据和通用选项。"],["Marketing Emails","营销邮件"],["Email","邮箱"],["Not Signed In","未登录"],["App version","应用版本"],["Advanced Settings","高级设置"],["Execute URLs","允许操作的网址"],["Download files","文件下载"],["Organization Allowed Domains (Read-Only)","组织允许的域名（只读）"],["Browsing History","浏览历史"],["Volume","音量"],["Shortcuts","快捷键"],["Edit Shortcut","编辑快捷键"],["Add Shortcut","添加快捷键"],["Remove Shortcut","移除快捷键"],["Reset to Default","恢复默认"],["Scheduled Tasks","计划任务"],["Open File Search","打开文件搜索"],["Add to Chat/Quote","添加到聊天或引用"],["Open Conversation in New Tab","在新标签页中打开会话"],["Keyboard shortcuts for quick navigation and control.","用于快速导航和操作的键盘快捷键。"],["Allow/deny agent browser actuation access to specific URLs.","允许或禁止智能体操作指定网址。"],["Allow/deny agent browser file downloads from specific sites.","允许或禁止智能体从指定网站下载文件。"],["Execution","执行"],["Accessibility","无障碍"],["App","应用"],["Models","模型"],["Updater","更新"],["Sound","声音"],["Data","数据"],["Send With Enter","按 Enter 发送"],["Send with Enter","按 Enter 发送"],["Send messages with the keyboard's Enter key instead of starting a new line.","按 Enter 发送消息，而不是换行。"],["Enable Terminal Sandbox","启用终端沙盒"],["Run terminal commands with sandbox restrictions.","在沙盒限制下运行终端命令。"],["Sandbox Allow Network","允许沙盒访问网络"],["Allow sandboxed commands to make network requests.","允许沙盒中的命令发起网络请求。"],["Terminal Command Auto Execution","终端命令自动执行"],["Review Policy","审查策略"],["Enable Sounds for Agent","启用智能体提示音"],["Play a sound when your action is needed or the agent finishes.","需要你操作或任务完成时播放提示音。"],["Enable Notifications for Agent","启用智能体通知"],["Show system notifications when your action is needed or the agent finishes.","需要你操作或任务完成时显示系统通知。"],["Terminal Placement","终端位置"],["Choose where terminal sessions appear.","选择终端会话的显示位置。"],["Open Links In","链接打开方式"],["Enable Browser Tools","启用浏览器工具"],["Browser Javascript Execution Policy","浏览器 JavaScript 执行策略"],["Controls whether the agent can run custom JavaScript to automate complex browser actions.","控制智能体能否运行自定义 JavaScript 来执行浏览器操作。"],["Automatic Check for Updates","自动检查更新"],["Enable Telemetry","启用遥测"],["Configure the agent's visual theme and display preferences.","设置智能体界面的主题和显示选项。"],["Download Location","下载位置"],["Browser Actuation Rules","浏览器操作规则"],["Browser Subagent","浏览器子智能体"],["Configure built-in browser, link opening, and browser subagent preferences.","设置内置浏览器、链接打开方式和浏览器子智能体。"],["Enable AI Credit Overages","允许超额使用 AI 积分"],["Set the volume of agent sounds.","设置智能体提示音的音量。"],["Manage your notification preferences.","管理通知选项。"],["Always Proceed","始终继续"],["Always Ask","始终询问"],["Agent always asks for review.","智能体每次都会请求审查。"],["Automatically decide if commands run.","自动判断是否执行命令。"],["Optimize the interface and terminal output for screen readers.","优化界面和终端输出，以便屏幕阅读器使用。"],["Replace the default browser right-click menu with quick actions.","用快捷操作替换浏览器默认右键菜单。"],["Open in Side Panel","在侧栏中打开"],["Open in Built-in Browser","在内置浏览器中打开"],["Open in External Browser","在外部浏览器中打开"],["Toggle Model Selector","打开模型选择器"],["Toggle Terminal","切换终端"],["Toggle File Viewer","切换文件查看器"],["Split Terminal","拆分终端"],["New Terminal Tab","新建终端标签页"],["Close Terminal Tab","关闭终端标签页"],["Select All","全选"],["Display Options","显示选项"],["Group By","分组方式"],["Sort By","排序方式"],["Last Updated","最近更新"],["Last Prompt","最近提问"],["Custom Order","自定义顺序"],["None","无"],["This Computer","本机"],["Remote","远程"],["Environment","环境"],["Worktree","Worktree"],["Request Review","请求审查"],["Mark All as Read","全部标为已读"],["More Actions","更多操作"],["Keep Computer Awake","保持电脑唤醒"],["Run in Background","在后台运行"],["Remote Agents Data","远程智能体数据"],["Delete All Remote Agents Data","删除全部远程智能体数据"],["Privacy & Security","隐私与安全"],["User Data Collection","用户数据收集"],["Report Issue","报告问题"],["Sign in again","重新登录"],["Close sidebar","关闭侧栏"],["Open sidebar","打开侧栏"],["Show sidebar","显示侧栏"],["Hide sidebar","隐藏侧栏"],["View","视图"],["Window","窗口"],["See less","收起"],["See more","显示更多"],["Requests","请求事件"],["Tool calls","工具调用"],["Unpriced requests","未定价请求"],["Priced request cost","已定价请求费用"],["Connection interrupted","连接中断"],["Sending failed","消息发送失败"],["Unable to fork","无法创建分支"],["Context usage","上下文用量"],["Show Less","收起"],["Applies to /btw and messages sent after this turn","适用于 /btw 和本轮结束后发送的消息"],["Applies to messages sent after this turn","适用于本轮结束后发送的消息"],["New Conversation","新建会话"],["Automations","自动化"],["Customizations","自定义"],["Projects","项目"],["Settings","设置"],["Overview","概览"],["Review","审查"],["Files","文件"],["Terminal","终端"],["Extensions","扩展"],["Artifacts","产物"],["Marketplace","市场"],["Installed","已安装"],["Search customizations...","搜索自定义内容…"],["Search","搜索"],["Search conversations","搜索会话"],["Search conversations...","搜索会话…"],["General","通用"],["Appearance","外观"],["Account","账户"],["Models & Usage","模型与用量"],["Model Quota","模型额度"],["Model Credits","模型积分"],["Plan","套餐"],["Your Plan:","当前套餐："],["Manage your model quota and credits.","管理模型额度与积分。"],["Refresh quota and credits data","刷新额度与积分"],["No quota information available.","暂无额度信息"],["Weekly Limit Remaining","周剩余额度"],["Five Hour Limit Remaining","5 小时剩余额度"],["Gemini Models","Gemini 模型"],["Claude and GPT models","Claude 和 GPT 模型"],["Notifications","通知"],["Keyboard Shortcuts","键盘快捷键"],["Keybindings","快捷键"],["Permissions","权限"],["Agent","智能体"],["Agent Settings","智能体设置"],["Browser","浏览器"],["MCP Servers","MCP 服务器"],["Privacy","隐私"],["Telemetry","遥测"],["Advanced","高级"],["About","关于"],["Theme","主题"],["Light","浅色"],["Dark","深色"],["System","跟随系统"],["Font Size","字体大小"],["Font size","字体大小"],["Language","语言"],["Default","默认"],["Enabled","已启用"],["Disabled","已禁用"],["Enable","启用"],["Disable","禁用"],["Add","添加"],["Details","详情"],["Install","安装"],["Uninstall","卸载"],["Remove","移除"],["Update","更新"],["Refresh","刷新"],["Open","打开"],["Close","关闭"],["Cancel","取消"],["Canceled","已取消"],["Cancelled","已取消"],["Open the Swarm UI","打开蜂群界面"],["Save","保存"],["Delete","删除"],["Rename","重命名"],["Archive","归档"],["Unarchive","取消归档"],["Duplicate","创建副本"],["Share","分享"],["Copy","复制"],["Copied","已复制"],["Copy link","复制链接"],["Copy Link","复制链接"],["More options","更多操作"],["More actions","更多操作"],["Back","返回"],["Continue","继续"],["Done","完成"],["Apply","应用"],["Reset","重置"],["Retry","重试"],["View all","查看全部"],["View All","查看全部"],["Learn more","了解更多"],["Sign out","退出登录"],["Sign in","登录"],["Upgrade","升级"],["Connected","已连接"],["Disconnected","未连接"],["Connect","连接"],["Disconnect","断开连接"],["Good response","有帮助"],["Bad response","无帮助"],["Undo to this point","撤回到此处"],["Fork Conversation","分支到新聊天"],["Fork in Current Workspace","在当前工作区创建分支"],["Fork in New Workspace","在新工作区创建分支"],["Fork in Shared Workspace","在共享工作区创建分支"],["Fork in Current Folder","在当前文件夹创建分支"],["Fork conversation in this folder","在当前文件夹创建会话分支"],["Fork in New Git Worktree","在新 Git Worktree 创建分支"],["Keeps working in this folder. Nothing is copied.","继续在当前文件夹中工作，不会复制文件。"],["Rewinds the conversation only. Files in this folder stay as they are now.","仅回溯对话记录，当前文件夹中的文件保持不变。"],["Creates a git worktree of this repository, with a working copy of its own.","为此仓库创建一个带独立工作副本的 Git Worktree。"],["Creating git worktree for the forked conversation...","正在为分支会话创建 Git Worktree…"],["Conversation Forked","会话已分支"],["Agent said","助手回复"],["You said","用户消息"],["Message input","消息输入"],["Ask anything, @ to mention, / for actions","输入消息，@ 引用，/ 选择操作"],["Send message","发送消息"],["Stop","停止"],["Stop generating","停止生成"],["Agent working","正在执行"],["Thinking","正在思考"],["Thinking...","正在思考…"],["Explored","探索记录"],["Read","读取"],["Edited","已编辑"],["Searched","已搜索"],["Ran","已运行"],["Waiting","等待中"],["Running","执行中"],["Completed","已完成"],["Failed","失败"],["Not started","未开始"],["Pending","待处理"],["Accept","接受"],["Reject","拒绝"],["Accept all","全部接受"],["Reject all","全部拒绝"],["View diff","查看 Diff"],["Show more","显示更多"],["Show less","收起"],["Expand","展开"],["Collapse","收起"],["Run","运行"],["Allow","允许"],["Deny","拒绝"],["Always allow","始终允许"],["Allow once","允许一次"],["Name","名称"],["Description","描述"],["Status","状态"],["Created","创建时间"],["Updated","更新时间"],["Schedule","计划"],["New automation","新建自动化"],["New Automation","新建自动化"],["Edit automation","编辑自动化"],["Every day","每天"],["Every week","每周"],["Every hour","每小时"],["Every weekday","工作日"],["Custom","自定义"],["Paused","已暂停"],["Resume","继续"],["Pause","暂停"],["History","历史记录"],["No results","无结果"],["No results found","未找到结果"],["Loading...","正在加载…"],["Loading","正在加载"],["Clear","清除"],["Clear filters","清除筛选"],["Filter","筛选"],["Sort","排序"],["Workspace","工作区"],["New project","新建项目"],["New Project","新建项目"],["Add folder","添加文件夹"],["Open folder","打开文件夹"],["Open Folder","打开文件夹"],["Open in editor","在编辑器中打开"],["Open in browser","在浏览器中打开"],["Open in tab","在标签页中打开"],["Open in new tab","在新标签页中打开"],["Move to project","移动到项目"],["Move to group","移动到分组"],["New group","新建分组"],["Pin","置顶"],["Unpin","取消置顶"],["Show archived","显示归档"],["Hide archived","隐藏归档"],["Archived","已归档"],["Recent","最近"],["Today","今天"],["Yesterday","昨天"],["Skills","技能"],["Rules","规则"],["Agents","智能体"],["Plugins","插件"],["Workflows","工作流"],["Manage","管理"],["Configure","配置"],["Authentication","身份验证"],["Sandbox","沙盒"],["Security","安全"],["Network","网络"],["Developer","开发者"],["Feedback","反馈"],["Give Feedback","提供反馈"],["Help","帮助"],["Check for Updates","检查更新"],["Restart","重新启动"],["Quit","退出"],["Auto","自动"],["Manual","手动"],["On","开启"],["Off","关闭"],["Always","始终"],["Never","从不"],["Ask","询问"],["Ask every time","每次询问"],["Context window","上下文窗口"],["Messages","消息"],["System tools","系统工具"],["System prompt","系统提示"],["Free space","剩余空间"],["Input context","输入上下文"],["Session statistics","会话统计"],["Display","显示"],["Actions","操作"],["Compact layout","紧凑排版"],["Context ring","上下文圆环"],["Turn duration","每轮用时"],["Expand tools from duration","点击用时展开工具"],["Branch from responses","回答分支"],["Edit messages","消息编辑"],["Task progress","任务进度"],["Restore defaults","恢复默认设置"],["Edit message","编辑消息"],["Send and regenerate","发送并重新生成"],["Sending","正在发送"],["Response actions","回答操作"],["Branch to new chat","分支到新聊天"],["Fork conversation","分支会话"],["Context and session statistics","上下文与会话统计"],["Not recorded","未记录"],["Unknown model","未知模型"],["Errors","错误事件"],["Usage","用量"],["Quota","额度"],["Pricing","价格"],["Input","输入"],["Output","输出"],["Cache read","缓存读取"],["Thinking tokens","思考 Token"],["Average speed","平均速度"],["Peak request speed","峰值速度"],["Latest speed","最近速度"],["First token latency","首 Token 延迟"],["Model time","模型用时"],["Tool time","工具用时"],["Cache hit","缓存命中"],["Total tokens","累计 Token"],["Turns / steps","轮次 / 步数"],["Request count","请求次数"],["Error count","错误次数"],["Time","时间"],["Model","模型"],["Result","结果"],["Speed / latency","速度 / 延迟"],["API equivalent","API 参考费用"],["All models","全部模型"],["All results","全部结果"],["Success","成功"],["Error","错误"],["Recorded","已记录"],["No requests recorded","暂无请求记录"],["No errors recorded","暂无错误记录"],["Usage heatmap","用量热力图"],["Tokens","Token"],["Cost","费用"],["Less","少"],["More","多"],["Refresh prices","查询价格"],["Official prices","官方价格"],["Price per 1M tokens (USD)","每百万 Token 单价 (USD)"],["No verified price","未定价"],["Remaining","剩余"],["Resets at","重置时间"],["Estimated total budget","估算总额度"],["Collecting samples","采样中"],["Low confidence","低置信度"],["Experimental context target","实验性上下文目标"],["Observed limit","实际记录上限"],["No active conversation","未选择会话"],["No task checklist","暂无任务清单"],["Waiting for task","等待任务"],["In progress","进行中"],["Complete","已完成"],["Idle","空闲"],["Not available","不可用"],["Search events","搜索事件"],["All conversations","全部会话"],["Current conversation","当前会话"],["Last 53 weeks","最近 53 周"],["Recorded locally","本机记录"],["Context","上下文"],["Refresh data","刷新数据"],["Price lookup failed","价格查询失败"],["Context requests may still be capped by the client or server.","请求上限仍可能受客户端或服务端限制。"],["API reference cost is an estimate, not subscription billing.","API 参考费用为估算值，不代表订阅账单。"],["Peak speed is the fastest recorded request average.","峰值为单次请求的最高平均速度。"],["Progress follows the task checklist.","进度依据任务清单。"],["This checklist predates the current turn.","此清单早于当前轮次。"],["Common interface and settings text","常用界面与设置文案"],["5-hour limit","5 小时限额"],["Weekly limit","周限额"],["Request details","请求详情"],["Error details","错误详情"],["Context (Experimental)","上下文（实验性）"],["Context target","上下文目标"],["Quote","引用"],["Ask /btw","顺便问 /btw"],["Local Permissions","本地权限"],["Remote Permissions","远程权限"],["Global Permissions","全局权限"],["This Conversation","本会话"],["Every command requires approval.","每条命令均需批准。"],["Ask before sensitive operations.","执行敏感操作前询问。"],["Run all commands without restrictions.","无限制运行所有命令。"],["Only this conversation uses this preset.","仅当前会话使用此预设。"],["Your This Computer setting","来自“本机”默认设置"],["Your Remote setting","来自“远程”默认设置"],["Use Global Settings","使用全局设置"],["Inherit Global","继承全局设置"],["Permission Preset","权限预设"],["Security Preset","安全预设"],["Permission Settings","权限设置"],["Permission Details","权限详情"],["Network Permissions","网络权限"],["Terminal & Tooling Permissions","终端与工具权限"],["Require Review","需要审查"],["Proceed in Sandbox","在沙盒中继续"],["Enable Sandbox Mode","启用沙盒模式"],["Restricts agent tools to a secure, isolated local sandbox.","将智能体工具限制在安全隔离的本地沙盒中。"],["Controls whether terminal commands require your approval before running.","控制终端命令在运行前是否需要你批准。"],["Outside of folders file access policy","工作目录外文件访问策略"],["Configures how the agent tries to access files outside of its working folders.","设置智能体访问工作目录以外文件时的策略。"],["Commands Outside Sandbox","沙盒外命令"],["MCP Tools","MCP 工具"],["Terminal sandbox is not supported in this environment","当前环境不支持终端沙盒"],["Disabled by organization policy","已被组织策略禁用"],["managed by your organization","由你所在的组织管理"],["Configure global allowed and denied resource permissions.","设置全局允许和拒绝的资源权限。"],["Manually customize individual settings.","手动自定义各项详细设置。"],["Background Tasks","后台任务"],["Subagents","子智能体"],["Side Questions","侧边对话"],["Goals","目标"],["Documents","文档"],["Links","链接"],["Modified Files","已修改文件"],["Uploads","上传文件"],["Customize Sections","自定义显示项"],["Edit Conversation Title","编辑会话标题"],["Rename Conversation","重命名会话"],["Conversation name","会话名称"],["New Conversation Button","新建会话按钮"],["Which workspace the New Conversation button and keyboard shortcut start you in.","设置点击“新建会话”按钮或使用快捷键时默认进入的工作区。"],["New Workspace","新建工作区"],["No Project","不关联项目"],["Last Workspace","上次使用的工作区"],["Create a new workspace from your first message.","根据你的第一条消息自动创建新工作区。"],["Start without a workspace, for general questions.","不关联工作区，适用于日常提问。"],["Reuse your last workspace.","继续使用上一次的工作区。"],["Workspaces","工作区列表"],["Labs","实验室"],["Try out early-stage features before they ship. These may be changed or removed at any time. These features are experimental, and we make no guarantees about performance or functionality.","抢先体验尚在早期阶段的功能。这些实验性功能可能随时调整或移除，不保证性能或稳定性。"],["Search shortcuts...","搜索快捷键..."],["Settings for conversations outside of projects","未关联项目的会话设置"],["Hide breakdown","隐藏明细"],["Notification settings","通知设置"],["Automatic check for updates","自动检查更新"],["Mark Unread","标为未读"],["Mark Read","标为已读"],["5h limit","5 小时限额"],["Split","拆分视图"],["Split Right","向右拆分"],["Split Down","向下拆分"],["Replace with New","替换为新会话"],["Conversation Name","会话名称"],["Conversation ID","会话 ID"],["Project Name","项目名称"],["Search or enter a URL","搜索或输入网址"],["Open File","打开文件"],["Side Question","侧边对话"],["New Side Question","新建侧边对话"],["Ask a side question without interrupting the main conversation","发起侧边对话，不打断主对话"],["See all","查看全部"],["Restart to Update","重启以更新"],["Waiting for a task","等待任务"],["Failed to fork conversation","无法创建会话分支"],["Creating the forked conversation...","正在创建分支会话…"],["Creating worktree for the forked conversation...","正在为分支会话创建工作树…"],["Creating workspace for the forked conversation...","正在为分支会话创建工作区…"],["Fork warning","分支提示"],["Failed to create forked conversation: forking is not supported for conversations that have invoked subagents","官方底层暂不支持对调用过子智能体（如浏览器子代理）的会话创建分支"],["forking is not supported for conversations that have invoked subagents","官方底层暂不支持对调用过子智能体（如浏览器子代理）的会话创建分支"],["Failed to create forked conversation: forking is not supported for battle mode conversations: end the battle, then fork the source conversation","对战模式进行中暂不支持创建分支，请先结束对战后再试"],["File context menu","文件右键菜单"],["Open with default app","用默认应用打开"],["Show in folder","打开所在文件夹"],["Copy file","复制文件"],["Copy path","复制路径"],["File copied","已复制文件"],["File path copied","已复制路径"],["Failed to open file","打开文件失败"],["Failed to open folder","打开文件夹失败"],["Failed to copy file","复制文件失败"],["Failed to copy path","复制路径失败"],["Show All","显示全部"],["Not in Project","未关联项目"],["Sign Out","退出登录"],["Version","版本"],["Delete All Data","删除全部数据"],["Terms of Service","服务条款"],["By using this app, you agree to its","使用此应用即表示你同意其"],["When toggled on, Antigravity collects usage data to help Google enhance performance and features.","启用后，Antigravity 会收集使用数据，以改进性能和功能。"],["Receive product updates, tips, and promotions from Google Antigravity via email.","通过电子邮件接收 Antigravity 的产品更新、使用提示和推广信息。"],["You are subscribed to the best Google AI plan.","你已订阅 Google AI 的最高级套餐。"],["Permanently delete your remote conversations, projects, scheduled tasks, connected plugins and settings. Data in the desktop app and your Google account are not affected.","永久删除远程会话、项目、计划任务、已连接插件和设置。桌面应用及 Google 账户中的数据不受影响。"],["Configure agent execution, queued message delivery, and permissions.","设置智能体执行方式、后续消息发送时机和权限。"],["Interface Layout","界面布局"],["Knowledge Work","日常工作"],["Simplified interface for research, writing, and everyday tasks.","适用于研究、写作和日常任务的简洁界面。"],["Software Engineering","软件开发"],["Full interface for coding, developer tools, and managing agents.","提供编程、开发工具和智能体管理功能的完整界面。"],["Configure what the agent can do in local and remote conversations.","设置智能体在本地与远程会话中的操作权限。"],["Controls the actions the agent can take.","控制智能体可以执行的操作。"],["Controls permissions for remote conversations.","控制远程会话的操作权限。"],["Agent Behavior","智能体行为"],["Plan Review Policy","计划审查策略"],["Whether the agent asks you to review its documents.","是否要求你审查生成的文档。"],["Modified in","已修改"],["projects","个项目"],["Type","类型"],["and select","并选择"],["to have the agent generate a plan.","即可让智能体生成计划。"],["Queued Messages","后续消息"],["Configure when follow-up messages are sent.","选择后续消息的发送时机。"],["Queue","排队发送"],["Send Immediately","立即发送"],["Queue until after the current turn.","等待当前轮次结束后发送。"],["Interrupt the agent and send immediately.","中断当前执行并立即发送。"],["Keyboard shortcuts","键盘快捷键"],["Voice mode","语音模式"],["Voice Mode","语音模式"],["Voice","音色"],["The voice used in Voice mode. Powered by Gemini Live.","语音模式使用的音色，由 Gemini Live 提供。"],["Not set","未设置"],["Change","更改"],["Change…","更改…"],["Microphone","麦克风"],["Input device for voice mode and dictation.","语音模式和语音输入使用的设备。"],["System default","系统默认"],["How loud Antigravity's voice is.","设置 Antigravity 的语音音量。"],["Manage Antigravity app settings.","管理 Antigravity 应用设置。"],["Notification Settings","通知设置"],["To modify notification settings, open your operating system's system preferences.","在操作系统设置中修改通知选项。"],["Open System Preferences","打开系统设置"],["Chat","聊天"],["Conversation Steps","会话详情"],["Choose how much detail is shown during a conversation.","选择会话中显示的执行详情。"],["Verbose","详细"],["Concise","简洁"],["Contrast","对比度"],["Strong","高"],["Font","字体"],["Light Theme","浅色主题"],["Dark Theme","深色主题"],["Preset","预设"],["Default Light","默认浅色"],["Default Dark","默认深色"],["Background","背景"],["Foreground","前景"],["Accent","强调色"],["Code Preview","代码预览"],["Configure default behaviors, skills, and MCP servers.","设置默认行为、技能和 MCP 服务器。"],["Token Usage","Token 用量"],["The breakdown below shows token usage from customizations like rules, skills, and MCP. If a budget is exceeded, large rules are demoted to path pointers and large customizations are excluded automatically.","以下显示规则、技能和 MCP 等自定义内容的 Token 用量。超出预算时，较大的规则会改为路径引用，较大的自定义内容会自动排除。"],["Other Customizations","其他自定义内容"],["Global","全局"],["Plugin:","插件："],["Build With Google Plugins","Build With Google 插件"],["Browse and enable plugins from the Build With Google catalog.","浏览并启用 Build With Google 目录中的插件。"],["Customize","自定义"],["Built-in Browser","内置浏览器"],["External Browser","外部浏览器"],["Choose where links open by default when clicked.","选择链接的默认打开方式。"],["Folder where files downloaded in the built-in browser are saved.","内置浏览器下载文件的保存位置。"],["Clear visited URLs and autocomplete suggestions from the built-in browser.","清除内置浏览器的浏览记录和自动补全建议。"],["Configure allowed and denied URLs for the browser subagent. It runs in the built-in browser, so no separate browser install is needed.","设置浏览器子智能体允许或禁止访问的网址。它使用内置浏览器，无需另行安装。"],["Edit","编辑"],["Navigation","导航"],["Open Conversation Picker","打开会话选择器"],["Go Back","后退"],["Go Forward","前进"],["New Tab","新建标签页"],["Reopen Closed Tab","重新打开已关闭的标签页"],["Select Previous Conversation","切换到上一个会话"],["Select Next Conversation","切换到下一个会话"],["Move Conversation Up","上移会话"],["Move Conversation Down","下移会话"],["Previous Side Panel Tab","上一个侧栏标签页"],["Next Side Panel Tab","下一个侧栏标签页"],["Open Settings","打开设置"],["Focus Input","聚焦输入框"],["Toggle Voice Recording","切换语音录制"],["Mute Voice Mic","麦克风静音"],["Mute Voice Speaker","扬声器静音"],["Find in Pane","在面板中查找"],["Archive This Conversation","归档当前会话"],["Layout Controls","布局控制"],["Toggle Sidebar","切换侧栏"],["Toggle Side Panel","切换辅助侧栏"],["Toggle Maximize Side Panel","切换侧栏最大化"],["Toggle Overview Panel","切换概览面板"],["Zoom In","放大"],["Zoom Out","缩小"],["Reset Zoom","重置缩放"],["When toggled on, Antigravity will use your AI credits to fulfill model requests once you're out of model quota. Antigravity will always use your model quota first before using AI credits.","启用后，模型额度用尽时会使用 AI 积分继续请求。Antigravity 始终优先使用模型额度。"],["Feedback Type","反馈类型"],["Bug Report","错误报告"],["Feature Request","功能建议"],["Auth and Billing","登录与账单"],["Remote Control Issue","远程控制问题"],["General Feedback","其他反馈"],["Please describe the issue in detail. The more actionable your feedback, the quicker our team can address your request. Some helpful information includes:","请详细描述问题，并提供以下信息，以便我们处理："],["Steps to reproduce the issue","复现步骤"],["Expected behavior","预期表现"],["Actual behavior","实际表现"],["Any error messages","错误信息"],["Any relevant information","其他相关信息"],["Steps to Reproduce","复现步骤"],["Attach a screenshot (optional)","附加截图（可选）"],["Attach Antigravity server logs","附加 Antigravity 服务日志"],["Submit","提交"],["Visit","访问"],["Legal Help","法律帮助"],["to ask for content changes for legal reasons.","，申请因法律原因修改内容。"],["Developer-only tools. These settings do not affect other users.","开发者工具，这些设置不影响其他用户。"],["Voice engine","语音引擎"],["Whatever the voice-engine-addr flag serves you.","使用 voice-engine-addr 参数指定的服务。"],["Default (Mendel)","默认（Mendel）"],["Accounts & Quota","账号与额度"],["Switch account","切换账号"],["Sidebar account switcher","侧栏账号切换器"],["Add account","添加账号"],["Manage all accounts & quota","管理全部账号与额度"],["Current account","当前账号"],["Switch","切换"],["Alias","备注"],["Accounts","账号管理"],["Auto switch on quota limit","耗尽自动切号"],["List view","列表视图"],["Card view","卡片视图"],["5H","5H"],["Weekly","周配额"],["Last used","最后使用"],["Search accounts...","搜索账号、邮箱或备注…"],["Accounts & switching","账号与切换"],["Default account view","账号管理默认视图"],["Updated ","更新于 "],["Re-login required","需重新登录"],["5H limit","5H 限额"],["Drag to reorder","拖动排序"],["Enable multi-account switching","启用多账号切换"],["Refresh quota","刷新额度"],["Refresh credentials","刷新凭证"],["Thinking effort","思考深度"],["Controls how much time and quota the model spends reasoning before responding. Higher effort improves accuracy on hard problems, at the cost of slower responses and higher quota use.","控制模型在回复前投入多少时间与额度进行推理。更高的思考深度可提升复杂问题的准确度，但会增加响应耗时与额度消耗。"],["View Usage","查看用量"],["Promote to Conversation","提升为正式会话"],["Promote to conversation","提升为正式会话"],["Stop Side Question","停止侧边对话"],["Stop side question","停止侧边对话"],["Cannot promote while side question is running","侧边对话运行中，暂无法提升为正式会话"],["Cannot promote a subagent's side question","无法提升子智能体的侧边对话"],["Cannot promote during Battle Mode — end the battle first","对战模式进行中无法提升，请先结束对战"],["Orchestrator Settings","Orchestrator 设置"],["Orchestrator Model","规划模型"],["Executor Model","执行模型"],["Choose the models Orchestrator uses. A larger, smarter orchestrator model with a faster, cheaper executor gives high quality for fewer tokens.","选择 Orchestrator 使用的模型。较强的规划模型搭配更快、更省的执行模型，可在更低 Token 消耗下保持高质量。"],["Plans the work, makes design decisions, and reviews the result. Pick a top-tier model. You can also pick one per conversation from the Orchestrator row in the model menu.","负责拆解任务、做设计决策与审查结果，建议选择旗舰模型。也可以在模型菜单的 Orchestrator 行内为单个会话单独选择。"],["Carries out the plan: searches, edits, builds, and tests. Pick a faster, cheaper model.","负责执行计划，包括检索、编辑、构建与测试，建议选择更快、更省的模型。"],["The source conversation's subagents were not branched with it; they remain there.","原会话的子智能体未随分支带入，仍保留在原会话中。"],["The source conversation's background tasks were not branched with it; they keep running there.","原会话的后台任务未随分支带入，仍保留在原会话中运行。"],["Delete Conversation","删除会话"],["Are you sure you want to delete this conversation? This action cannot be undone.","确定要删除此会话吗？此操作无法撤销。"],["Minimize","最小化"],["Maximize","最大化"],["Unmaximize","还原窗口"],["Restore","还原"],["Toggle Full Screen","切换全屏"],["Reload","重新加载"],["Force Reload","强制重新加载"],["Actual Size","实际大小"],["Toggle Developer Tools","切换开发者工具"],["Create Project","创建项目"],["Command Palette","命令面板"],["Open Command Palette","打开命令面板"],["Quit Antigravity","退出 Antigravity"],["About Antigravity","关于 Antigravity"],["This computer","本机"],["Input Box","输入框"],["Queued messages","后续消息"],["Choose which key sends a message in the chat composer.","选择在聊天输入框中发送消息的按键。"],["Enter to send","按 Enter 发送"],["Attach to chat","引用到输入框"],["Failed to attach file","引用到输入框失败"],["Looking for this conversation's swarm…","正在查找当前会话的蜂群…"],["No swarm in this conversation","当前会话暂无蜂群"],["Swarms started in this conversation appear here automatically, with their board, members and @mention graph. Start one with","当前会话中启动的蜂群会自动显示在这里，包含讨论板、成员列表和 @ 提及关系图。输入"],["Watching for a swarm","正在监听蜂群启动"],["Live","实时"],["Reconnecting","重新连接中"],["Updates automatically","自动更新"],["Lost contact with the swarm sidecar; retrying","与蜂群服务断开连接，正在重试"],["Board","讨论板"],["Members","成员"],["Graph","关系图"],["Raw","原始数据"],["Untitled swarm","未命名蜂群"],["Narrator’s page","旁白页面"],["Narrator's page","旁白页面"],["Plain view","精简视图"],["Narrator view (AI-generated)","旁白视图（AI 生成）"],["Want this view different? Tell the coordinator.","想调整此视图？直接告诉协调者。"],["Open coordinator chat","打开协调者会话"],["No narrator in this swarm. Ask the coordinator to add one.","此蜂群暂无旁白员，可让协调者添加一个。"],["The narrator is updating the overview","旁白员正在更新概览"],["The narrator is waiting for new board posts","旁白员正在等待新动态"],["The narrator was killed; the overview no longer updates","旁白员已终止，概览不再更新"],["Click a link in the view to open it.","点击视图中的链接即可打开。"],["Opening files needs the app.","打开文件需要在客户端中操作。"],["The coordinator asked. Answer it in its chat.","协调者发起了询问，请在其会话中回复。"],["The team","团队"],["Team","团队"],["Coordinator","协调者"],["Blocked","已阻塞"],["Planned next","下一步计划"],["Goal","目标"],["Threads","工作线"],["Now","当前"],["Progress","进度"],["Compare with now","与当前对比"],["Hide compare","隐藏对比"],["Compare then and now","对比前后状态"],["Open full timeline","打开完整时间线"],["Nothing blocked","无阻塞项"],["Needs you","需要你处理"],["Stuck","已卡住"],["Nothing waiting","无等待项"],["Nothing stuck","无卡住项"],["Nothing needs you","暂无需要你处理的事项"],["Nothing running","暂无运行中任务"],["Nothing planned","暂无后续计划"],["Latest action","最新动作"],["Scrub through progress","拖动查看进度"],["Other","其他"],["Tasks","任务"],["Task","任务"],["Moving","推进中"],["Frames","帧"],["All workers","全部成员"],["Filter by worker","按成员筛选"],["Search members","搜索成员"],["Search posts","搜索动态"],["Filters","筛选"],["Filters (active)","筛选（已启用）"],["From anyone","来自任意成员"],["To anyone","提及任意成员"],["To no one","未提及成员"],["All channels","全部频道"],["All","全部"],["Posts in every channel","所有频道的动态"],["Show posts by one member","仅显示指定成员的动态"],["Show posts that call on one member","仅显示提及指定成员的动态"],["Show posts in one channel","仅显示指定频道的动态"],["Follow","自动跟随"],["Keep the newest post in view","始终滚动到最新动态"],["Latest","跳到最新"],["No posts yet","暂无动态"],["New","新"],["Not on the roster","不在成员名单中"],["Hidden from the board; click to show","已在讨论板隐藏，点击显示"],["Click to hide from the board","点击在讨论板隐藏"],["Active","活跃"],["Working","工作中"],["Standing by","待命中"],["Resting","休眠中"],["Retired","已退出"],["Killed","已终止"],["Active: mid-turn (thinking, running a tool, or waiting on the model)","活跃：正在执行轮次（思考、运行工具或等待模型响应）"],["Waiting: turn ended, asleep on the board until a post wakes it","等待中：当前轮次已结束，休眠直至新动态唤醒"],["Killed: removed from the swarm","已终止：已从蜂群移除"],["Jump to start","跳到开头"],["Previous post (←)","上一条动态 (←)"],["Next post (→)","下一条动态 (→)"],["Play / pause replay (space)","播放 / 暂停回放（空格）"],["Play replay","播放回放"],["Pause replay","暂停回放"],["Scrub through board posts","拖动浏览讨论板动态"],["Show everything and follow live","显示全部并实时跟随"],["Hive","蜂巢图"],["Mentions","提及图"],["Threads as cells, with each worker where it works","以单元格展示各工作线及成员位置"],["Who @mentions whom","成员间 @ 提及关系"],["Hide inactive","隐藏非活跃"],["Hide killed and inactive members from the graph","在关系图中隐藏已终止和非活跃成员"],["Expand @all","展开 @all"],["Draw @all as an edge to every member","将 @all 展开为指向所有成员的连线"],["Replay pacing","回放节奏"],["Even pacing","匀速回放"],["Real-time gaps","按实际间隔"],["Replay speed","回放速度"],["Export GIF","导出 GIF"],["Export graph replay as an animated GIF","将关系图回放导出为 GIF 动图"],["Nothing to export yet.","暂无可导出的内容。"],["Could not export GIF.","导出 GIF 失败。"],["Could not download GIF from embedded pane.","无法在嵌入面板中下载 GIF。"],["@mention, width = count","@提及，线条粗细表示次数"],["via @all","通过 @all"],["posted with no mention","未提及任何人的动态"],["@all posts, drawn by Expand @all","@all 动态（勾选“展开 @all”时绘制）"],["Right-click image to save, or open in a new tab.","右键图片保存，或在新标签页中打开。"],["Fit the whole swarm","适配整个蜂巢"],["Where each worker is, by thread","按工作线查看各成员位置"],["Zoom","缩放"],["Zoom in","放大"],["Zoom out","缩小"],["Previous","上一个"],["Next","下一个"],["Copy to clipboard","复制到剪贴板"],["Copy failed","复制失败"],["For most deep reasoning and complex problems","适用于深度推理与复杂问题"],["For your hardest, long-horizon tasks","适用于高难度、长周期任务"],["The original Gemini 4 model for advanced workflows","适用于高阶工作流的经典 Gemini 4 模型"],["For speed and efficiency in execution tasks","适用于追求速度与效率的执行任务"],["Neon that may offload routine steps to Hydrogen. Same Neon-level quality, fewer tokens used.","由 Neon 规划并将常规步骤分流给 Hydrogen 执行，保持同等质量同时减少 Token 消耗。"],["Carbon that may offload routine steps to Hydrogen. Same Carbon-level quality, fewer tokens used.","由 Carbon 规划并将常规步骤分流给 Hydrogen 执行，保持同等质量同时减少 Token 消耗。"],["Argon that may offload routine steps to Hydrogen. Same Argon-level quality, fewer tokens used.","由 Argon 规划并将常规步骤分流给 Hydrogen 执行，保持同等质量同时减少 Token 消耗。"],["Offloads routine steps to a faster executor. Same quality, fewer tokens used.","将常规步骤分流给更快的执行模型，保持同等质量同时减少 Token 消耗。"],["Notice","提示"],["GPT-OSS will be removed from Antigravity on November 30, 2026.","GPT-OSS 将于 2026 年 11 月 30 日从 Antigravity 中移除。"],["Chat Layout","聊天布局"],["Conversation Width","会话宽度"],["Configure the maximum width of the conversation panel.","设置会话面板的最大宽度。"],["Configure the default width of markdown artifacts.","设置 Markdown 产物的默认宽度。"],["Default Customizations","默认自定义项"],["Include default customizations, such as default skills.","包含默认自定义内容（如内置技能）。"],["When enabled, the agent will include default customizations, including default skills.","启用后，智能体将包含默认自定义内容（包括内置技能）。"],["Customize Global Skills","管理全局技能"],["Custom Agents","自定义智能体"],["Manage Hooks","管理钩子"],["Hooks","钩子"],["Configure hooks that run on agent lifecycle events.","配置在智能体生命周期事件触发的钩子。"],["Installed MCP Servers","已安装的 MCP 服务器"],["Add MCP Servers","添加 MCP 服务器"],["Refresh MCP servers","刷新 MCP 服务器"],["External tools the agent can call via Model Context Protocol.","智能体可通过模型上下文协议（MCP）调用的外部工具。"],["Configure external tools via Model Context Protocol.","通过模型上下文协议（MCP）配置外部工具。"],["Tool Permissions","工具权限"],["File Permissions","文件权限"],["Terminal Commands","终端命令"],["Browser Actuation Permissions","浏览器操作权限"],["Allow/deny agent read access to specific files or directories.","允许或禁止智能体读取指定文件或目录。"],["Allow/deny agent write access to specific files or directories.","允许或禁止智能体写入指定文件或目录。"],["Allow/deny agent read access to specific URLs or domains.","允许或禁止智能体读取指定网址或域名。"],["Allow/deny specific terminal commands.","允许或禁止指定的终端命令。"],["Allow/deny agent command execution outside the sandbox.","允许或禁止智能体在沙盒外执行命令。"],["Configure allowed and denied paths for file reads and writes.","配置文件读写的允许与拒绝路径。"],["Configure allowed and denied URLs for reading.","配置允许和禁止读取的网址。"],["Configure allowed terminal commands.","配置允许执行的终端命令。"],["Configure allowed commands outside the sandbox.","配置允许在沙盒外执行的命令。"],["Configure GitHub access policies.","配置 GitHub 访问策略。"],["Configure workspace-specific permissions, resources, and customizations.","配置当前工作区专属的权限、资源和自定义项。"],["Command setup script","命令前置脚本"],["A shell setup script run before every command the agent executes.","智能体每次执行命令前运行的 Shell 初始化脚本。"],["Enable terminal sandbox","启用终端沙盒"],["Terminal command auto execution","终端命令自动执行"],["Custom Context Menus","自定义右键菜单"],["Screen Reader Mode","屏幕阅读器模式"],["Automatically prompt you to restart the app when a new update is available. When disabled, you can check for updates manually from the app menu.","有新版本可用时自动提示重启应用；关闭后可在应用菜单中手动检查更新。"],["Show how full the context window is next to the send button. Click it for a breakdown and to see your model quota.","在发送按钮旁显示上下文窗口占用情况，点击可查看明细与模型额度。"],["Clear history, cookies and site data from the built-in browser, or manage cookies for each site.","清除内置浏览器的历史记录、Cookie 与站点数据，或按站点管理 Cookie。"],["Cookies and site data","Cookie 与站点数据"],["Cookies by Site","按站点查看 Cookie"],["Clear Browsing Data?","清除浏览数据？"],["Danger Zone","危险操作区"],["Delete All Remote Agents Data?","删除全部远程智能体数据？"],["Delete all recordings?","删除全部录制记录？"],["Delete Task","删除任务"],["Keybinding Scheme","快捷键方案"],["Customize Shortcuts","自定义快捷键"],["Open Keyboard Shortcuts","打开快捷键设置"],["Only stored on your machine.","仅保存在本机。"],["Settings Unavailable","设置暂不可用"],["Confirm Undo","确认撤回"],["Full Error","完整错误"],["Model quota reached","已达模型额度上限"],["Baseline model quota reached","已达基础模型额度上限"],["Insufficient AI Credits","AI 积分不足"],["Authentication expired","登录状态已过期"],["Action required","需要操作"],["Verification required","需要验证"],["Plan upgrade required","需要升级套餐"],["Daily conversation limit reached","已达每日会话上限"],["Conversation limit reached","已达会话上限"],["Error Loading Models","加载模型失败"],["No Models Available","暂无可用模型"],["Select Model to Send Message","请选择模型后再发送消息"],["Agent terminated due to error","智能体因错误终止"],["Conversation Archived","会话已归档"],["Conversation Unarchived","已取消归档会话"],["Conversation unavailable","会话不可用"],["This side question isn't available in this conversation.","当前会话无法使用此侧边对话。"],["Accept Step","接受此步"],["Reject Step","拒绝此步"],["Cancel Generation","停止生成"],["New Window","新建窗口"],["Close Tab","关闭标签页"],["Split Conversation Vertically","左右拆分会话"],["Split Conversation Horizontally","上下拆分会话"],["Equalize Split Panes","均分拆分窗格"],["File Picker","文件选择"],["Search Conversations","搜索会话"],["Open Workspace Selector","打开工作区选择器"],["Add to Chat","添加到聊天"],["Quote Selection","引用所选内容"],["Side Question Selection","针对所选发起侧边对话"],["Comment on Selection","评论所选内容"],["Code Search","代码搜索"],["Copy Conversation Markdown","复制会话 Markdown"],["Pin This Conversation","置顶当前会话"],["Unpin This Conversation","取消置顶当前会话"],["Find in Conversation","在会话中查找"],["Jump to Previous Prompt","跳到上一条提问"],["Jump to Next Prompt","跳到下一条提问"],["Mark This Conversation as Read","将当前会话标为已读"],["Mark This Conversation as Unread","将当前会话标为未读"],["Rename This Conversation","重命名当前会话"],["Move to New Group","移动到新分组"],["Remove from Group","从分组移除"],["Copy Conversation ID","复制会话 ID"],["Download Diagnostics","下载诊断日志"],["Toggle Between Light/Dark Themes","切换浅色 / 深色主题"],["Switch to This Computer","切换到本机"],["Collapse All Folders","折叠全部文件夹"],["Expand All Folders","展开全部文件夹"],["Start Voice Recording","开始语音录制"],["Stop Voice Recording","停止语音录制"],["Toggle Word Wrap","切换自动换行"],["Toggle Project Selector","打开项目选择器"],["Toggle Environment Selector","打开环境选择器"],["Provide Feedback","提供反馈"],["Copy Image","复制图片"],["Save Image","保存图片"],["Save Image As...","图片另存为…"],["Save Image As…","图片另存为…"],["Image copied","已复制图片"],["Image saved","已保存图片"],["Failed to copy image","复制图片失败"],["Failed to save image","保存图片失败"],["Pinned Conversations","置顶会话"],["Open in Tab","在标签页中打开"],["Open in New Tab","在新标签页中打开"],["Open Link in New Tab","在新标签页中打开链接"],["Open Link in External Browser","在外部浏览器中打开链接"],["Copy Link Address","复制链接地址"],["Open Image in New Tab","在新标签页中打开图片"],["Copy Image Address","复制图片地址"],["Cut","剪切"],["Paste","粘贴"],["Downloads","下载"],["Cancel download","取消下载"],["Remove from list","从列表移除"],["Forward","前进"],["View site information","查看网站信息"],["Open in external browser","在外部浏览器中打开"],["Add screenshot to conversation","添加截图到会话"],["Capture Screenshot","截取屏幕"],["Capture Console Logs","捕获控制台日志"],["Mention Page","引用当前页面"],["Add inline comment","添加行内评论"],["Edit comment","编辑评论"],["Delete comment","删除评论"],["Click to view or edit comment","点击查看或编辑评论"],["Resume comment draft","恢复评论草稿"],["Discard comment draft","丢弃评论草稿"],["Recent Files","最近文件"],["Pinned","已置顶"],["Modified","已修改"],["Deleted","已删除"],["Renamed","已重命名"],["Added (Staged)","已新增（已暂存）"],["Untracked (Unstaged)","未跟踪（未暂存）"],["Files modified by the agent in this conversation","智能体在本会话中修改的文件"],["Background tasks and terminals agents left running, across all conversations.","跨所有会话仍在后台运行的任务和终端。"],["Copy Project Name","复制项目名称"],["Project Settings","项目设置"],["Reveal in Finder","在访达中显示"],["Show in File Explorer","在文件资源管理器中显示"],["Show in File Manager","在文件管理器中显示"],["Delete Project","删除项目"],["Yes, allow","是，允许"],["Yes, allow this time","是，仅本次允许"],["Yes, allow this download","是，允许此次下载"],["Yes, allow for this conversation","是，在本会话中允许"],["Yes, and always allow","是，并始终允许"],["Yes, and always allow in this conversation","是，并在本会话中始终允许"],["Yes, save rule in this conversation","是，在本会话中保存此规则"],["Yes, save rule globally","是，全局保存此规则"],["(tell the agent what to do instead)","（告诉智能体改用什么方式处理）"],["Thought Process","思考过程"],["Open this pane from a conversation to see its swarm. Swarms started there appear here automatically; start one with","请在具体会话中打开此面板以查看蜂群。该会话中启动的蜂群会自动显示在这里；输入"],["Tasks done","已完成任务"],["Message just sent","刚发送消息"],["Waiting on","等待对象"],["Waiting on @coordinator","等待 @coordinator"],["Exporting…","正在导出…"],["seen just now","刚刚活跃"],["no tasks","暂无任务"],["tasks done","项任务已完成"],["To @all","提及 @all"],["(empty)","（空）"],["(archived)","（已归档）"],["(you)","（你）"],["Swarm views","蜂群视图"],["System alerts","系统提醒"],["Channels","频道"],["Filter by poster","按发送者筛选"],["Filter by recipient","按提及对象筛选"],["Filter by channel","按频道筛选"],["Show or hide each member's posts","显示或隐藏各成员动态"],["Replay","回放"],["Previous post","上一条动态"],["Next post","下一条动态"],["Replay position","回放进度"],["Graph view","关系图视图"],["Close preview","关闭预览"],["Enable sounds for agent","启用智能体提示音"],["Enable notifications for agent","启用智能体通知"],["Conversation steps","会话详情"],["Custom context menus","自定义右键菜单"],["Screen reader mode","屏幕阅读器模式"],["Conversation width","会话宽度"],["Terminal placement","终端位置"],["Markdown artifact width","Markdown 产物宽度"],["Context and quota indicator","上下文与额度指示器"],["Open links in","链接打开方式"],["Browser JavaScript execution policy","浏览器 JavaScript 执行策略"],["Prevent sleep","防止休眠"],["Keep in menu bar","在菜单栏中保留"],["Delete all Remote Agents data","删除全部远程智能体数据"],["Device name","设备名称"],["Model selection","模型选择"],["File reads","读取文件"],["File writes","写入文件"],["Read URLs","读取网址"],["Commands outside sandbox","沙盒外命令"],["MCP tools","MCP 工具"],["Mcp Tools","MCP 工具"],["Enable sandbox mode","启用沙盒模式"],["New conversation button","新建会话按钮"],["Build With Google plugins","Build With Google 插件"],["Manage hooks","管理钩子"],["Access grants","访问授权"],["Load older messages","加载更早的消息"],["Delete Permanently","永久删除"],["Return to Inbox","退回收件箱"],["No agents","暂无智能体"],["A nickname for identifying this application in the companion website. Changing this will restart the connection.","用于在配套网站中识别此应用的名称，修改后会重新连接。"],["Default uses server-managed routing and Orchestrator quota. Custom pins specific models for orchestration and execution.","默认由服务端自动路由并使用 Orchestrator 额度；自定义可固定规划与执行模型。"],["Run in your current workspace","在当前工作区中运行"],["Run in a new worktree","在新的 Worktree 中运行"],["Clone current workspace into a new independent workspace","将当前工作区克隆为新的独立工作区"],["Folders these agents can access.","这些智能体可访问的文件夹。"],["Commands and files these agents can use.","这些智能体可使用的命令与文件。"],["Controls whether terminal commands require your approval before running.\n\nNote: A change to this setting will only apply to new messages sent to the agent. In-progress responses will use the previous setting value.","控制终端命令在运行前是否需要你批准。\n\n注意：修改此设置仅对后续发送的新消息生效，正在进行中的回复仍沿用旧设置。"],["Skills & Rules","技能与规则"],["Active Skills","已启用技能"],["Skill","技能"],["Built In","内置"],["Source","来源"],["Featured","精选"],["Applied","已应用"],["Readme","说明文档"],["Commands","命令"],["UI Plugins","界面插件"],["UI plugins","界面插件"],["MCP servers","MCP 服务器"],["Context Providers","上下文提供程序"],["Customization","自定义项"],["Customizations views","自定义视图"],["Copy Path","复制路径"],["Copy Config File Path","复制配置文件路径"],["Copied to clipboard","已复制到剪贴板"],["Delete Skill","删除技能"],["Deleting...","正在删除…"],["Try again","重试"],["Enable Recommended Skills","启用推荐技能"],["Enable recommended skills","启用推荐技能"],["Open skill page","打开技能页面"],["Skill download success","技能下载成功"],["The skill is now available","该技能现已可用"],["Skill deletion is not available.","暂不支持删除此技能。"],["Failed to delete skill.","删除技能失败。"],["Failed to delete skill. Please try again.","删除技能失败，请重试。"],["This skill came from the marketplace, so you can add it again whenever you need it.","此技能来自插件市场，需要时随时可重新添加。"],["This cannot be undone.","此操作无法撤销。"],["No skills available","暂无可用技能"],["No skills or rules yet.","暂无技能或规则。"],["No skills or rules match this filter.","没有符合此筛选条件的技能或规则。"],["No custom agents yet.","暂无自定义智能体。"],["No plugins available in the marketplace.","市场中暂无可用插件。"],["No plugins match your search.","没有匹配搜索条件的插件。"],["No apps connected yet. Connect one from Marketplace.","尚未连接任何应用，可前往市场连接。"],["Loading customizations...","正在加载自定义项…"],["Loading workspace customizations...","正在加载工作区自定义项…"],["Loading available plugins...","正在加载可用插件…"],["Browse the Marketplace","浏览插件市场"],["Explore the plugin marketplace","探索插件市场"],["Explore other marketplace customizations","探索更多市场自定义项"],["Find skills, agents, and more in the Marketplace.","在插件市场发现技能、智能体与更多扩展。"],["Find plugins - bundles of skills, agents, MCP servers, UI extensions and more, and install them in one click.","发现集成了技能、智能体、MCP 服务器与界面扩展的插件包，支持一键安装。"],["Marketplace notice","市场提示"],["Removed from the marketplace. Stays installed until you uninstall it.","已从市场下架，在手动卸载前仍保留本地安装。"],["The suggested plugin isn't in the marketplace.","推荐的插件当前不在市场中。"],["A customization failed to load","有自定义项加载失败"],["Its customizations are now available","其自定义项现已可用"],["Failed to load your customizations. Please try again.","加载自定义项失败，请重试。"],["Failed to load marketplace bundles. Please try again.","加载市场插件包失败，请重试。"],["Customization token budget exceeded. Large customizations are excluded from context.","自定义项 Token 预算已超出，较大的自定义项已从上下文中排除。"],["Rules and customization token budgets exceeded. Large rules are demoted to path pointers and large customizations are excluded from context.","规则与自定义项 Token 预算已超出，较大的规则已降级为路径引用，较大的自定义项已从上下文中排除。"],["Add MCP Server","添加 MCP 服务器"],["Delete MCP Server","删除 MCP 服务器"],["Search for MCP servers to add to your configuration","搜索并添加 MCP 服务器到配置"],["This MCP server can no longer be configured.","此 MCP 服务器已无法再配置。"],["Sign in required","需要登录"],["Setup required","需要配置"],["Starting","启动中"],["Starting...","正在启动…"],["Stopping...","正在停止…"],["See more results","查看更多结果"],["See more in Plugins","在插件中查看更多"],["See less in Plugins","收起插件结果"],["Side Panel Preview","侧栏预览"],["Workspace Settings","工作区设置"],["Connecting to language server...","正在连接语言服务…"],["Include Jetski default customizations","包含默认内置自定义项"],["Cleared built-in browser data","已清除内置浏览器数据"],["Cleared built-in browser history","已清除内置浏览器历史记录"],["No sites have cookies in the built-in browser.","内置浏览器中暂无站点 Cookie。"],["Choose what to clear from the built-in browser. It can't be undone.","选择要从内置浏览器清除的内容，此操作无法撤销。"],["An agent is using the built-in browser. Clearing its data signs the agent out of sites and may interrupt its task.","有智能体正在使用内置浏览器，清除数据会退出站点登录并可能中断当前任务。"],["Cookies, site storage and cache. Signs you out of all sites in the built-in browser and reloads its open tabs.","包含 Cookie、站点存储与缓存。清除后会退出内置浏览器中的所有站点登录并刷新打开的标签页。"],["Ask a quick question without interrupting the main conversation.","发起侧边对话，不打断主对话。"],["Run until the specified goal is completely finished.","持续执行，直到指定目标完全达成。"],["Compact the conversation now (summarize history to free up the context window).","立即压缩当前会话（总结历史内容以释放上下文窗口）。"],["Run an instruction on a recurring schedule or as a one-time timer.","按周期计划或一次性定时执行指令。"],["Invoke a browser agent for web tasks.","调用浏览器智能体处理网页任务。"],["Plan carefully before executing a task.","执行任务前先制定详细计划。"],["Interview me to align on a plan.","通过交互式问答对齐方案细节。"],["Invoke a team of agents to autonomously tackle large projects.","调用多智能体协作团队自主完成大型项目。"],["Reflect on recent successes or corrections to capture reusable skills or rules.","复盘近期的成功经验或修正，沉淀为可复用的技能或规则。"],["Invoke the Boost multi-agent orchestrator for complex tasks.","调用 Boost 多智能体编排器处理复杂任务。"],["Sort Conversations","会话排序"],["Sort Projects","项目排序"],["Auto Pin","自动置顶"],["Archived Only","仅已归档"],["Subtitles","副标题"],["Decorations","显示项"],["Explored file","探索文件"],["Explored files","探索文件"],["Explored artifact","探索产物"],["Explored artifacts","探索产物"],["Explored, ran command","探索并运行命令"],["Explored, ran commands","探索并运行命令"],["Explored, edited file","探索并编辑文件"],["Explored, edited files","探索并编辑文件"],["Analyzed","已分析"],["Analyzing","正在分析"],["Exploring","正在探索"],["Searching","正在搜索"],["Reading","正在读取"],["Editing","正在编辑"],["Listing","正在列出"],["Executing","正在执行"],["Executed","已执行"],["Failed to execute","执行失败"],["Failed to read","读取失败"],["Failed to edit","编辑失败"],["Scrolled","已滚动"],["Reading page","正在阅读页面"],["Read page","已阅读页面"],["Created outline","已生成大纲"],["Compacting","正在压缩上下文"],["Worked","已完成"],["Invalid tool call","无效工具调用"],["Error while editing","编辑出错"],["Error editing file","编辑文件出错"],["Error while viewing","查看出错"],["Error viewing file","查看文件出错"],["Error while editing notebook","编辑 Notebook 出错"],["Error editing notebook","编辑 Notebook 出错"],["Error while reading notebook","读取 Notebook 出错"],["Error reading notebook","读取 Notebook 出错"],["Asking","正在提问"],["Asked","已提问"],["Other (write your answer)","其他（输入你的回答）"],["Skip","跳过"],["Full View","完整视图"],["Subagent Conversation","子智能体会话"],["This subagent was killed and can no longer be messaged.","此子智能体已终止，无法继续发送消息。"],["Messaging subagents isn't supported in remote conversations yet.","远程会话暂不支持向子智能体发送消息。"],["Side Question:","侧边对话："],["Help:","帮助："],["just now","刚刚"],["Just now","刚刚"],["Hide earlier steps","收起更早步骤"],["Loading browser steps…","正在加载浏览器步骤…"],["Browser task still running…","浏览器任务仍在运行…"],["No browser steps recorded","暂无浏览器步骤记录"],["Message subagent, @ to mention, / for actions","向子智能体发消息，@ 引用，/ 选择操作"],["Message subagent, @ to mention","向子智能体发消息，@ 引用"],["Waiting for subagent","等待子智能体"],["Waiting for subagents","等待子智能体"],["Waiting for your approval","等待你的批准"],["Waiting for approval","等待批准"],["Waiting for user input","等待用户输入"],["Waiting for your input","等待你的输入"],["Waiting for command completion","等待命令执行完成"],["Waiting for tool permission approval","等待工具权限批准"],["Waiting for approval to grant administrator access","等待批准授予管理员权限"],["Waiting for response...","等待响应…"],["Waiting for response…","等待响应…"],["Waiting for you to finish signing in","等待你完成登录…"],["Waiting for you to finish signing in…","等待你完成登录…"],["Waiting for the agents","等待智能体响应"],["Waiting for video","等待视频"],["No background tasks","暂无后台任务"],["background work","后台任务"],["Sends after background work finishes.","后台任务完成后发送。"],["Sends after agent finishes working.","智能体完成工作后发送。"],["Running command","正在运行命令"],["Ran command","已运行命令"],["Ran commands","已运行命令"],["Edited file","已编辑文件"],["Edited files","已编辑文件"],["Edited artifact","已编辑产物"],["Edited artifacts","已编辑产物"],["Editing file","正在编辑文件"],["Editing files","正在编辑文件"],["Editing artifact","正在编辑产物"],["Editing artifacts","正在编辑产物"],["Read file","已读取文件"],["Read files","已读取文件"],["Searched files","已搜索文件"],["Hook Json PreInvocation","前置调用钩子"],["Hook Json PostInvocation","后置调用钩子"],["Hook Json PreToolUse","工具前置钩子"],["Hook Json PostToolUse","工具后置钩子"],["Hook Json Stop","停止钩子"],["PreInvocation","前置调用钩子"],["PostInvocation","后置调用钩子"],["PreToolUse","工具前置钩子"],["PostToolUse","工具后置钩子"],["Thinking…","正在思考…"],["Terminals","终端"],["Proceeded with","已继续执行"],["Auto-proceeded with","已自动继续"],["Loading Antigravity...","正在加载 Antigravity…"],["Loading Antigravity…","正在加载 Antigravity…"],["Delete Side Question","删除侧边对话"],["Open search in external browser","在外部浏览器中打开搜索"],["Leaving Soon","即将下线"],["Leaving soon","即将下线"],["Scan the code to open this device in Remote Control, or","扫码在远程控制中打开此设备，或"],["copy link","复制链接"],["Legacy Dark","经典深色"],["Legacy Light","经典浅色"],["Search shortcuts…","搜索快捷键…"],["Search shortcuts","搜索快捷键"],["Enable telemetry","启用遥测"],["Marketing emails","营销邮件"],["Your plan:","当前套餐："],["Your plan","当前套餐"],["Download location","下载位置"],["Browsing history","浏览历史"],["Browser actuation rules","浏览器操作规则"],["Enable AI credit overages","允许超额使用 AI 积分"],["Enable browser agent","启用浏览器智能体"],["Permission preset","权限预设"],["Security preset","安全预设"],["Tool permissions","工具权限"],["Terminal commands","终端命令"],["Browsing data","浏览数据"],["Announcements and tips","公告与提示"],["Recent files","最近文件"],["File access rules","文件访问规则"],["Network access rules","网络访问规则"],["Plugin permissions","插件权限"],["Browser actions","浏览器操作"],["Browser downloads","浏览器下载"],["Unsandboxed commands","沙盒外命令"],["Admin escalation","管理员提权"],["Runs on this computer","在本机运行"],["Runs remotely","在远程运行"],["Current workspace","当前工作区"],["No conversations yet","暂无会话"],["No longer available","已不可用"],["Not signed in","未登录"],["Archive project","归档项目"],["Open project settings","打开项目设置"],["Search projects...","搜索项目…"],["Search for conversations...","搜索会话…"],["Search for commands...","搜索命令…"],["Search file contents...","搜索文件内容…"],["Filter files...","筛选文件…"],["Search sites...","搜索站点…"],["Search MCP servers by name","按名称搜索 MCP 服务器"],["Search branches","搜索分支"],["Find","查找"],["Write a comment...","输入评论…"],["Type your own answer","输入你的回答"],["Enter device name...","输入设备名称…"],["Enter project name...","输入项目名称…"],["(Optional) Tell us more or type your reason...","（可选）补充说明或输入原因…"],["Files Changed","已更改文件"],["No file changes","暂无文件更改"],["Open Diff","打开 Diff"],["Toggle file diff","切换文件 Diff"],["Revert file changes","还原文件更改"],["No subagents","暂无子智能体"],["Stop subagent","停止子智能体"],["Stop Subagent","停止子智能体"],["Stop All Subagents","停止全部子智能体"],["Cancel Task","取消任务"],["Cancel All Tasks","取消全部任务"],["Cancel Step","取消此步"],["Cancel step","取消此步"],["Cancel Sending Message","取消发送消息"],["No active terminals","暂无活跃终端"],["New Terminal","新建终端"],["Open Terminal","打开终端"],["Delete Terminal","删除终端"],["Standalone Terminals","独立终端"],["Insert in Terminal","插入到终端"],["Insert in terminal","插入到终端"],["Proceed with Plan","按计划执行"],["Blocked, needs input","已阻塞，需要输入"],["Still running","仍在运行"],["Nothing is running right now","当前没有运行中的任务"],["Browser steps","浏览器步骤"],["Launching the browser...","正在启动浏览器…"],["Copy Message","复制消息"],["Copy Command","复制命令"],["Copy command","复制命令"],["Copy File Path","复制文件路径"],["Copy File Name","复制文件名"],["Copy Content","复制内容"],["Undo to Here","撤回到此处"],["Good Response","有帮助"],["Bad Response","无帮助"],["Only Automations","仅自动化"],["Show in Sidebar","在侧栏显示"],["Pin / Unpin Conversation","置顶 / 取消置顶会话"],["Open in Antigravity IDE","在 Antigravity IDE 中打开"],["Open in New Window","在新窗口中打开"],["Open in side pane","在侧栏打开"],["Open with","打开方式"],["Reopen Locally","在本地重新打开"],["Close (Esc)","关闭 (Esc)"],["Reset zoom (0)","重置缩放 (0)"],["Zoom in (+)","放大 (+)"],["Zoom out (-)","缩小 (-)"],["Reset All to Defaults","全部恢复默认"],["Reset all shortcuts to defaults","将所有快捷键恢复默认"],["Submit Prompt (Alternate to Enter)","提交提问（Enter 替代键）"],["Dismiss","忽略"],["Decline","拒绝"],["Create","创建"],["Creating...","正在创建…"],["Refreshing...","正在刷新…"],["Stopped","已停止"],["Ready","就绪"],["Unknown","未知"],["Add Context","添加上下文"],["Upload Files","上传文件"],["Download File","下载文件"],["Download","下载"],["Connectors","连接器"],["Open MCP Config","打开 MCP 配置"],["View MCP servers","查看 MCP 服务器"],["Loading MCP servers...","正在加载 MCP 服务器…"],["There are no customizations enabled.","暂无已启用的自定义项。"],["No Plugins Available","暂无可用插件"],["No plugins available","暂无可用插件"],["Plugin details","插件详情"],["Plugin metadata","插件元数据"],["Plugin update required","插件需要更新"],["App update required","应用需要更新"],["Currently installed","当前已安装"],["Allowed by you","由你允许"],["Included with plugin","随插件附带"],["These come with the plugin and can't be revoked.","这些权限随插件附带，无法撤销。"],["Agent Hooks Configuration","智能体钩子配置"],["Add Hook Card","添加钩子卡片"],["Delete Hook","删除钩子"],["Delete Handler","删除处理程序"],["New hook name","新钩子名称"],["All tools (*)","全部工具 (*)"],["Sign in needed","需要登录"],["Sign-in required","需要登录"],["Set up authentication","配置身份验证"],["Enable this plugin to manage its accounts.","启用此插件以管理其账号。"],["Enable the plugin to sign in.","启用插件以登录。"],["Finish signing in in your browser.","请在浏览器中完成登录。"],["Restart sign-in","重新登录"],["Signed-in accounts","已登录账号"],["Ask the agent to diagnose and fix this server","让智能体诊断并修复此服务器"],["MCP error","MCP 错误"],["MCP server error","MCP 服务器错误"],["File Explorer","文件资源管理器"],["Agent Edits","智能体编辑"],["Branch Changes","分支更改"],["Previous Worktrees","历史 Worktree"],["Comments","评论"],["Comment","评论"],["Artifact Comments","产物评论"],["File Diff Comments","Diff 评论"],["File Comments","文件评论"],["Artifact updated by agent","产物已由智能体更新"],["Review contents","审查内容"],["Select text in the artifact to add a comment","选中产物中的文本以添加评论"],["Drag to select a region to comment","拖动框选区域以添加评论"],["Export as PDF","导出为 PDF"],["Preview","预览"],["Preview unavailable","暂无法预览"],["Web Preview","网页预览"],["Loading media...","正在加载媒体…"],["Loading logs...","正在加载日志…"],["Task Logs","任务日志"],["Conversation Log","会话日志"],["Empty log","空日志"],["What should the agent do on each run?","智能体每次运行时应执行什么任务？"],["Prompt to run when triggered...","触发时执行的提示词…"],["Create a project first.","请先创建一个项目。"],["No project selected","未选择项目"],["Last 7 days","最近 7 天"],["Purchase Credits","购买积分"],["See Plans","查看套餐"],["Enable Overages","启用超额抵扣"],["Select Model","选择模型"],["Select another model","选择其他模型"],["Log back in","重新登录"],["Complete verification","完成验证"],["Continue with different account","切换其他账号继续"],["Having trouble signing in?","登录遇到问题？"],["Show Remote Control QR code","显示远程控制二维码"],["Remote Control link","远程控制链接"],["Continue your work from another device with Remote Control. Scan the QR code or open the link below.","使用远程控制从其他设备继续工作，扫描二维码或打开下方链接。"],["No keyboard shortcuts found matching your filter.","未找到匹配的快捷键。"],["No matching results","无匹配结果"],["No matching resources found.","未找到匹配资源。"],["No files or folders found","未找到文件或文件夹"],["Clear cookies and site data","清除 Cookie 与站点数据"],["Clear search","清除搜索"],["Clear filter","清除筛选"],["Failed to rename conversation","重命名会话失败"],["Failed to delete conversation","删除会话失败"],["Failed to stop conversation","停止会话失败"],["Failed to start conversation","启动会话失败"],["Failed to revert conversation","撤回会话失败"],["Failed to create terminal","创建终端失败"],["Failed to read file content","读取文件内容失败"],["Failed to fetch diffs","获取 Diff 失败"],["Failed to load image","加载图片失败"],["Failed to export artifact","导出产物失败"],["Failed to proceed","继续执行失败"],["Running processes are killed. This cannot be undone.","运行中的进程将被终止，此操作无法撤销。"],["This chat's environment is paused","当前聊天的运行环境已暂停"],["File not found","未找到文件"],["Task not found","未找到任务"],["Setup script failed.","前置脚本执行失败。"],["Couldn't delete your data. Try again.","无法删除你的数据，请重试。"],["Couldn't clear browsing data. Try again.","无法清除浏览数据，请重试。"],["Couldn't search files","无法搜索文件"],["Couldn't mark conversations as read","无法将会话标为已读"],["The main conversation's input isn't available right now.","主对话输入框当前不可用。"],["Narrow","窄"],["Wide","宽"],["Fill","铺满"],["Modify permissions for file, terminal, and MCP tools.","修改文件、终端和 MCP 工具的权限。"],["Modify permissions for file and terminal tools.","修改文件和终端工具的权限。"],["Manage project folders and settings.","管理项目文件夹与设置。"],["Folders","文件夹"],["Add Folder","添加文件夹"],["Describe the bug you encountered...","描述你遇到的问题…"],["Please list the steps to reproduce the issue","请列出复现此问题的步骤"],["Describe the feature you would like to see...","描述你希望新增的功能…"],["Describe your auth or billing issue...","描述你遇到的登录或账单问题…"],["Describe your Remote Control issue...","描述你遇到的远程控制问题…"],["Enter your feedback here...","在此输入你的反馈…"],["For any feedback that does not fit into the above categories.","适用于不属于上述分类的其他反馈。"],["Start Voice mode","开启语音模式"],["End Voice mode","结束语音模式"],["Send Message","发送消息"],["Queue Message","排队发送"],["Send Now","立即发送"],["Send","发送"],["Send reply","发送回复"],["Record Audio","录制语音"],["Stop Recording","停止录制"],["Stop Recording and Send","停止录制并发送"],["Recording","正在录制"],["Cancel recording","取消录制"],["Remove audio","移除语音"],["Stop transcription","停止转写"],["Add context","添加上下文"],["Voice dictation unavailable","语音听写不可用"],["Voice speed","语音语速"],["Voice volume","语音音量"],["Voices","音色"],["Available dictation languages","可选听写语言"],["Selected dictation languages","已选听写语言"],["Dictation language options","听写语言选项"],["Dismiss microphone warning","关闭麦克风提示"],["Close Panel","关闭面板"],["Close Sidebar","关闭侧栏"],["Customize Sidebar","自定义侧栏"],["Toggle sidebar","切换侧栏"],["Toggle Terminal Panel","切换终端面板"],["Kill Terminal","终止终端"],["Stop Editing","停止编辑"],["Stop execution","停止执行"],["Stop this agent","停止此智能体"],["Failed to stop agent","停止智能体失败"],["Failed to send queued message","发送排队消息失败"],["Failed to send side question","发送侧边对话失败"],["Couldn't edit queued message","无法编辑排队消息"],["Fork","分支"],["Close split view and go to forked conversation","关闭拆分视图并前往分支会话"],["Click to copy URL","点击复制网址"],["Copy full URL to clipboard","复制完整网址到剪贴板"],["View or edit comment","查看或编辑评论"],["Cancel questionnaire","取消问卷"],["Message this chat","在此会话发送消息"],["No branches","暂无分支"],["Edit Model","编辑模型"],["Edit task title","编辑任务标题"],["Edit permission target","编辑权限目标"],["At mention code block","@ 引用代码块"],["Resize side question panel","调整侧边对话面板大小"],["Resize terminal panes","调整终端窗格大小"],["Comprehensive guide and reference for the Antigravity Customization System. Use to explain how customizations work, their loading priority, discovery mechanisms, and to guide the creation of skills, rules, plugins, hooks, and MCP servers.","Antigravity 自定义系统的完整指南与参考手册。用于说明自定义项的工作原理、加载优先级与发现机制，并指导创建技能、规则、插件、钩子和 MCP 服务器。"],["Provides a comprehensive guide, quick reference, and sitemap for Google Antigravity (AGY), including the Antigravity CLI (agy), Antigravity 2.0, Antigravity IDE, Python SDK, slash commands, keybindings, and customizations (skills, rules, MCP, sidecars). Activate this skill when the user asks questions about how to use, configure, or customize Antigravity, AGY, the agy CLI, the Antigravity IDE, or Antigravity 2.0.","提供 Google Antigravity (AGY) 的完整指南、速查手册与目录索引，涵盖 Antigravity CLI (agy)、Antigravity 2.0、Antigravity IDE、Python SDK、斜杠命令、快捷键和自定义配置（技能、规则、MCP、伴生进程）。当用户询问如何使用、配置或自定义 Antigravity 时激活。"],["Interactive guide to design and create a scheduled background automation. Use this skill when the user wants to create an automated or recurring scheduled task (e.g. \"summarize my emails every morning\", \"every Monday send me a to-do list\"). Also triggered by the /automation slash command.","用于设计与创建后台定时自动化的交互式指南。当用户希望创建自动或周期性定时任务（如每天早上汇总邮件、每周一发送待办清单）时使用，也可通过 /automation 斜杠命令触发。"],["Manage local Antigravity conversations programmatically over HTTP+JSON: create a new conversation (with an optional initial prompt), list conversations, read conversation metadata and run state, rename, archive, pin, star, tag, or group conversations, and delete conversations. Use when the user asks to list, rename, pin, star, archive, delete, or start conversations, including the current one, or when a script, plugin, or automation needs to manage conversations outside of subagent tool calls.","通过 HTTP+JSON 以编程方式管理本地 Antigravity 会话：新建会话、列出会话、读取元数据与运行状态、重命名、归档、置顶、星标、打标签、分组及删除会话。适用于通过脚本、插件、自动化或直接指令管理会话。"],["How to render rich interactive HTML widgets inline in the chat or as standalone artifacts. Use this skill when you want to show the user diagrams, data visualizations, interactive controls, educational walkthroughs, or any rich visual content beyond plain text and markdown.","指导如何在对话内联或独立产物中渲染交互式 HTML 组件。适用于向用户展示图表、数据可视化、交互控件、教学演示等超出纯文本和 Markdown 表现力的富视觉内容。"],["Build, package, and debug MCP Apps for Antigravity: MCP server tools whose results render as interactive UI in the conversation, in the side pane, or full-page from the sidebar. Use when adding a UI to an MCP tool, building or theming the app itself, packaging it as a plugin, or debugging an app that doesn't render or behave as expected.","面向 Antigravity 构建、打包与调试 MCP 应用：让 MCP 工具结果在对话、侧边栏或全页视图中呈现为交互式界面。适用于为 MCP 工具添加 UI、定制主题、打包插件或排查渲染异常。"],["Migrates the user's MCP servers, skills, slash commands, subagents, and instruction files from other coding agents (Claude Code, Codex, Cursor, Gemini CLI) into one new Antigravity plugin. Use when the user wants to bring over, import, or migrate their setup or config from another agent or tool. Don't use for installing Marketplace plugins or authoring a new plugin from scratch (use the plugin skill).","将其他编程智能体（Claude Code、Codex、Cursor、Gemini CLI）中的 MCP 服务器、技能、斜杠命令、子智能体与指令文件迁移为一个新的 Antigravity 插件。不适用于安装市场插件或从零开发插件。"],["Automatically migrate legacy workflows to modern skills across global and workspace configurations. Scans for existing workflows, creates target SKILL.md files, and safely archives old workflow files.","自动将全局和工作区配置中的旧版工作流迁移为新版技能。扫描现有工作流，生成对应的 SKILL.md 文件，并安全归档旧工作流文件。"],["(Preview & Quota Heavy) Run a swarm: several agents working in parallel on one task, each in its own conversation, collaborating through a shared message board. Use when the work splits into pieces that can be done at the same time, or when a second pair of eyes should check the first pair's work.","（预览版，额度消耗较高）运行多智能体蜂群：多个智能体在各自会话中并行处理同一任务，并通过共享留言板协作。适用于可拆分为并行子任务或需要交叉复核的工作。"],["Guidelines for interacting with GitHub and request permissions from the user when commands fail due to restrictions in the agent environment.","与 GitHub 交互的规范指南，并在命令因智能体环境限制失败时向用户请求权限。"],["How to manage and create plugins — namespaced bundles of skills, agents, rules, MCP servers and hooks that install, enable and disable as a single unit. Use this skill when the user wants to enable, disable, install or uninstall a plugin, when they want to create a new plugin, or when a new customization should be packaged into a plugin rather than left loose. Also triggered by the /plugin slash command. Don't use for the underlying customization system itself — discovery roots, loading priority, or authoring a standalone skill, agent, rule, hook or MCP server outside a plugin; see the customizations guide skill for those.","指导如何管理与创建插件（将技能、智能体、规则、MCP 服务器和钩子打包为统一安装与启停的命名空间单元）。适用于安装、卸载、启停或新建插件，也可通过 /plugin 斜杠命令触发。"],["How to write and run a dynamic workflow script with the `run_workflow` tool: a Python script that orchestrates many agents with `agent`, `parallel`, `pipeline`, and `phase`. Use when a task splits into many independent or staged pieces of agent work (fan out over files, modules, bugs, or review angles, then aggregate), or when the user asks for a workflow. Don't use for a single delegated task (use a subagent) or for legacy workflow files (see migrate-workflows).","指导如何使用 run_workflow 工具编写并运行动态工作流脚本：通过 Python 中的 agent、parallel、pipeline 和 phase 编排多个智能体执行扇出或分阶段任务。不适用于单一委派或旧版工作流。"],["ONLY for the native-swarm worker whose brief says it is the monitor. On a timer, it checks whether the whole swarm has stalled and calls on the one member who can unstick it. Coordinators and other workers: do not load this.","仅限任务简报指定为监控员的原生蜂群成员使用。按定时器检查蜂群是否卡滞并唤醒可解堵的成员。协调者与其他成员请勿加载。"],["ONLY for the native-swarm worker whose brief says it is the narrator. It watches the board and keeps the facts behind the user's Overview (view.json) current. Coordinators and other workers: do not load this.","仅限任务简报指定为旁白员的原生蜂群成员使用。持续监听留言板并实时更新用户概览（view.json）的数据。协调者与其他成员请勿加载。"],["ONLY for the coordinator of an active /swarm session. What the coordinator writes so the Swarm UI's Overview can show the swarm's goal, its groups of work and a screenshot timeline; load it before you brief and add the first workers. Outside /swarm, do not load this.","仅限活跃 /swarm 会话的协调者使用。规范协调者写入的内容，以便蜂群界面概览展示目标、任务分组与截图时间线；非 /swarm 会话请勿加载。"],["Discover UI plugin panels relevant to the current task and surface a one-click pill in chat to open (toggle) them in the side pane. Use when a running UI plugin's panel would help with what the user is doing, or right after the user enables a new UI plugin pane and a shortcut to open it is handy.","发现与当前任务相关的 UI 插件面板，并在对话中提供一键胶囊按钮以在侧边栏打开或切换。适用于已运行 UI 插件可辅助当前工作或刚启用新面板时。"],["Create a new conversation from the complete local transcript through a selected turn.","基于截至指定轮次的完整本地会话记录创建新会话分支。"],["Delete project","删除项目"],["Open In","打开方式"],["Built-in Browser (Default)","内置浏览器（默认）"],["External Browser (Default)","外部浏览器（默认）"],["Side Panel","侧面板"],["Side Panel (Default)","侧面板（默认）"],["Side Panel Preview (Default)","侧栏预览（默认）"],["New Tab (Default)","新标签页（默认）"],["Link Settings","链接设置"],["Pin Entire Project","置顶整个项目"],["Pin Entire Workspace","置顶整个工作区"],["Unpin Project","取消置顶项目"],["Unpin Workspace","取消置顶工作区"],["Move to Project","移动到项目"],["Move to Workspace","移动到工作区"],["Remove from Project","从项目移除"],["Remove from Workspace","从工作区移除"],["New Project...","新建项目…"],["New Workspace...","新建工作区…"],["Archive Project","归档项目"],["Archive Workspace","归档工作区"],["Copy Workspace Name","复制工作区名称"],["Delete Workspace","删除工作区"],["Delete workspace","删除工作区"],["Outside of Project","未关联项目"],["Standalone","独立会话"],["New Group","新建分组"],["Move to Group","移动到分组"],["Rename Group","重命名分组"],["Delete Group","删除分组"],["Group name","分组名称"],["A group with this name already exists.","已存在同名分组。"],["Remove from Split","移出拆分视图"],["Archive Conversation","归档会话"],["Restore Conversation","恢复会话"],["View Debug","查看调试信息"],["Telemetry is disabled in Settings","遥测已在设置中禁用"],["Hide from Sidebar","从侧栏隐藏"],["Hide","隐藏"],["Move Up","上移"],["Move Down","下移"],["Resolve","标记已处理"],["Inbox Mode","收件箱模式"],["Working Section","处理中分组"],["Inbox","收件箱"],["Resolved","已处理"],["All caught up","全部处理完毕"],["Keep running conversations in a separate Working section instead of in the Inbox.","将运行中的会话单独归入“处理中”分组，而不留在收件箱中。"],["Auto-Resolve","自动归入已处理"],["Move idle Inbox conversations to Resolved automatically after the selected time.","超过所选时长无活动的收件箱会话将自动移至“已处理”。"],["Last Activity","最近活动"],["Any time","不限时间"],["3 days","3 天"],["7 days","7 天"],["14 days","14 天"],["21 days","21 天"],["Manual Order","手动排序"],["Locked while grouped by Status","按状态分组时已锁定排序"],["Sort Workspaces","工作区排序"],["File","文件"],["Show Automations","显示自动化"],["Show Plugins","显示插件"],["Subtitle","副标题"],["Project + Worktree","项目 + Worktree"],["Workspace + Worktree","工作区 + Worktree"],["Repo","仓库"],["Automatically pin conversations when you send a message. Unpin as needed to keep your Pinned list focused.","发送消息时自动置顶会话，可按需取消置顶以保持置顶列表精简。"],["Only Unread","仅未读"],["Only Archived","仅已归档"],["Unread","未读"],["Ready to review","待查看"],["Canceling","正在取消"],["Recent Conversations","最近会话"],["No matching conversations","无匹配会话"],["No archived conversations","暂无已归档会话"],["Loading conversations...","正在加载会话…"],["In Progress","进行中"],["Needs Input","需要输入"],["Needs Attention","需要关注"],["Needs attention","需要关注"],["Stalled","已停滞"],["Unsent draft","未发送草稿"],["This chat is archived.","此会话已归档。"],["Show or Hide Plugins","显示或隐藏插件"],["Pin Tab","固定标签页"],["Unpin Tab","取消固定标签页"],["Keep Open","保持打开"],["Close Other Tabs","关闭其他标签页"],["Close Tabs to the Left","关闭左侧标签页"],["Close Tabs to the Right","关闭右侧标签页"],["Continue as a New Conversation","作为新会话继续"],["Cannot continue as a new conversation during Battle Mode — end the battle first","对战模式进行中无法作为新会话继续，请先结束对战"],["Cannot continue a subagent's side question as a new conversation","无法将子智能体的侧边对话作为新会话继续"],["Cannot continue as a new conversation while side question is running","侧边对话运行中，暂无法作为新会话继续"],["Continue in Current Workspace","在当前工作区继续"],["Continue in Shared Workspace","在共享工作区继续"],["Continue in New Workspace","在新工作区继续"],["Failed to delete side question","删除侧边对话失败"],["Failed to start side question","启动侧边对话失败"],["Open side-by-side view","打开并排视图"],["Forked from","分支自"],["Coordinator settings","协调者设置"],["Open on phone","在手机上打开"],["Open on another device","在其他设备上打开"],["Pick up this remote conversation on your phone or in any browser. Scan the QR code or open the link below.","在手机或任意浏览器中继续此远程会话。扫描二维码或打开下方链接。"],["Conversation copied as Markdown to clipboard","已将会话以 Markdown 格式复制到剪贴板"],["Previous (older) match (Shift+Enter)","上一处匹配 (Shift+Enter)"],["Next (newer) match (Enter)","下一处匹配 (Enter)"],["Close search (Esc)","关闭搜索 (Esc)"],["Match Case (Aa)","区分大小写 (Aa)"],["Match Whole Word (ab)","全词匹配 (ab)"],["Previous Match (Shift+Enter)","上一处匹配 (Shift+Enter)"],["Next Match (Enter)","下一处匹配 (Enter)"],["Close (Escape)","关闭 (Escape)"],["No matches on this page.","当前页面无匹配项。"],["Open conversation","打开会话"],["Open in full conversation","在完整会话中打开"],["Previous question","上一个问题"],["Next question","下一个问题"],["Search settings","搜索设置"],["Search tabs, files and more","搜索标签页、文件及更多"],["Press Enter to send, Shift+Enter for a new line.","按 Enter 发送，按 Shift+Enter 换行。"],["Press Cmd+Enter to send, Enter for a new line.","按 Cmd+Enter 发送，按 Enter 换行。"],["Press Ctrl+Enter to send, Enter for a new line.","按 Ctrl+Enter 发送，按 Enter 换行。"],["Terminal commands automatically proceed inside the sandbox. A command that needs to leave the sandbox proceeds only if an agent judges it reversible, and otherwise requests review.","沙盒内的终端命令自动继续执行；需要离开沙盒的命令仅在智能体判断可逆时自动执行，否则请求审查。"],["The agent always asks for confirmation before executing terminal commands (except those in the Allow list).","智能体在执行终端命令前始终请求确认（允许列表中的命令除外）。"],["Terminal command automatically proceeds if the command runs inside the sandbox. Otherwise, it requests review.","在沙盒内运行的终端命令自动继续执行，否则请求审查。"],["Block all browser JavaScript execution.","禁止执行所有浏览器 JavaScript。"],["Allow full browser script execution without prompting.","无需提示，允许执行全部浏览器脚本。"],["Connect to SSH Host…","连接到 SSH 主机…"],["Stop SSH Server…","停止 SSH 服务…"],["Press keys...","请按下快捷键…"],["On a schedule","按计划定时"],["When something happens","事件触发"],["Create automation","创建自动化"],["Creating…","正在创建…"],["Run Now","立即运行"],["Run now","立即运行"],["Change schedule","更改计划"],["Change model","更改模型"],["Failed to create automation.","创建自动化失败。"],["Loading models...","正在加载模型…"],["Add Model","添加模型"],["Custom models are only supported on Linux machines.","自定义模型仅支持 Linux 设备。"],["See Activity","查看活动记录"],["Get More AI Credits","获取更多 AI 积分"],["View plans","查看套餐"],["Higher limits on AI Pro","升级 AI Pro 获得更高额度"],["Higher limits on AI Ultra","升级 AI Ultra 获得更高额度"],["Upgrade for highest rate limits","升级以获得最高额度"],["Uncommitted","未提交更改"],["Branch","分支"],["For Turn","本轮更改"],["Changes","更改"],["Staged index changes and working tree changes","暂存区和工作区的更改"],["All changes since the branch point","自创建分支以来的全部更改"],["Staged Changes","已暂存更改"],["Stage change","暂存更改"],["Unstage change","取消暂存"],["Discard unstaged changes","放弃未暂存的更改"],["Commit succeeded","提交成功"],["Failed to Commit","提交失败"],["Failed to Amend","修订提交失败"],["Push succeeded","推送成功"],["Failed to Push","推送失败"],["Failed to Generate Commit Message","生成提交说明失败"],["Local Checkout","当前检出"],["New Worktree","新建 Worktree"],["Worktrees are a git feature. This folder is shared as is.","Worktree 是 Git 功能，此文件夹将按原样共享。"],["Failed to create worktree","创建 Worktree 失败"],["Merge Conflict","合并冲突"],["Themes","主题"],["Bundles","插件包"],["Loading installed plugins...","正在加载已安装插件…"],["No matching plugins found.","未找到匹配的插件。"],["Sign in to finish setting up this plugin.","请登录以完成此插件的设置。"],["Disabled. Open the plugin page to finish setup.","已禁用。打开插件页面以完成设置。"],["Disabled. Open Details to finish setup or enable.","已禁用。打开详情以完成设置或启用。"],["No plugin loads from this folder.","此文件夹未加载任何插件。"],["Changes plugins can make without asking.","插件无需询问即可执行的更改。"],["Nothing is always allowed. You'll be asked before this plugin makes changes.","暂无始终允许的操作。此插件执行更改前会先询问你。"],["No MCP servers installed","未安装 MCP 服务器"],["Add MCP","添加 MCP"],["Loading hooks...","正在加载钩子…"],["Add Handler","添加处理程序"],["Auto-detect (browser defaults)","自动检测（浏览器默认）"],["Constrain voice dictation to selected languages in priority order. Leave empty to auto-detect.","按优先级将语音听写限定在所选语言中，留空则自动检测。"],["Save audio recordings","保存音频录制"],["Voice Speed","语音语速"],["Duplicate project name","项目名称重复"],["Duplicate workspace name","工作区名称重复"],["A project with this name already exists.","已存在同名项目。"],["Creating project…","正在创建项目…"],["Creating workspace…","正在创建工作区…"],["Failed to archive project","归档项目失败"],["Failed to archive workspace","归档工作区失败"],["Failed to delete project","删除项目失败"],["Failed to delete workspace","删除工作区失败"],["Failed to unarchive local project","取消归档本地项目失败"],["Failed to refresh credentials","刷新凭据失败"],["Agent settings and permissions for conversations outside of projects.","未关联项目会话的智能体设置与权限。"],["Agent settings and permissions for conversations outside of workspaces.","未关联工作区会话的智能体设置与权限。"],["Settings for conversations outside of workspaces.","未关联工作区的会话设置。"],["Manage workspace folders and settings.","管理工作区文件夹与设置。"],["Manage project resources and settings.","管理项目资源与设置。"],["Manage workspace resources and settings.","管理工作区资源与设置。"],["Manage project folders, agent settings, and permissions.","管理项目文件夹、智能体设置与权限。"],["Manage workspace folders, agent settings, and permissions.","管理工作区文件夹、智能体设置与权限。"],["Manage project resources, agent settings, and permissions.","管理项目资源、智能体设置与权限。"],["Manage workspace resources, agent settings, and permissions.","管理工作区资源、智能体设置与权限。"],["This project overrides your global permission settings.","此项目覆盖了你的全局权限设置。"],["This workspace overrides your global permission settings.","此工作区覆盖了你的全局权限设置。"],["Reply in Thread","在话题中回复"],["Reply in thread","在话题中回复"],["Remove from Recent","从最近列表中移除"],["Export artifact","导出产物"],["Add files","添加文件"],["Finalizing...","正在收尾…"],["Reset to preset","恢复为预设"],["Update Available","发现可用更新"],["Cloud Conversation","云端会话"],["Open Antigravity IDE","打开 Antigravity IDE"],["Edit in chat","在对话中编辑"],["System default app","系统默认应用"],["Toggle Thumbnails","切换缩略图"],["Download PDF","下载 PDF"],["Click to Open Docs","点击打开文档"],["Interrupt Agent","中断智能体"],["Path copied!","已复制路径！"],["Open in Side Panel Preview","在侧栏预览中打开"],["Bottom Panel","底部面板"],["Hide Seasonal Touches","隐藏节日氛围特效"],["Hide name and email","隐藏姓名与邮箱"],["Hide your name, email, and profile photo from the greeting, settings, and feedback screens.","在欢迎语、设置和反馈页面中隐藏你的姓名、邮箱和头像。"],["Use full VCS clones for Best of N","为 Best of N 使用完整 VCS 克隆"],["Give each Best of N fork a full clone of your workspace, including its local commit history. Choosing a winner then gives your workspace that fork's state, so the commits it made are kept. Forks take longer to create than the default CitC clone.","为每个 Best of N 分支提供工作区的完整克隆（含本地提交历史）。选定胜出分支后，工作区将采用该分支的状态并保留其提交。创建分支所需时间会比默认 CitC 克隆更长。"],["Use full Git clones for Best of N","为 Best of N 使用完整 Git 克隆"],["Give each Best of N fork its own clone of your Git repository instead of a copy-on-write overlay. Each fork is then a real repository, so commits it makes are kept when you choose it as the winner. Forks take longer to create, and the wait grows with the size of your repository.","为每个 Best of N 分支创建独立的 Git 仓库克隆，而非写时复制叠加层。每个分支都是真实仓库，选定胜出后其提交会被保留。创建分支耗时更长，且等待时间随仓库体积增大而增加。"],["Let the agent open URLs, read web pages, and interact with browser content. This gives the agent access to important (and often critical) knowledge and methods of validation, but any browser integration does increase exposure to external malicious parties for security exploits.","允许智能体打开 URL、阅读网页并与浏览器内容交互。这能让智能体获取重要（甚至关键）的信息和验证手段，但任何浏览器集成都会增加暴露给外部恶意方安全攻击的风险。"],["Prompt for approval before running browser scripts.","运行浏览器脚本前请求批准。"],["Default workspace VCS","默认工作区 VCS"],["VCS used when creating a new workspace, including workspaces generated based off your initial prompt.","创建新工作区（包括根据初始提示词生成的工作区）时使用的版本控制系统。"],["Default Cog repository","默认 Cog 仓库"],["Git-on-Borg repository used when creating a new Cog workspace from your initial prompt (e.g., chromium/chromium/src or android/platform/superproject).","根据初始提示词创建新 Cog 工作区时使用的 Git-on-Borg 仓库（例如 chromium/chromium/src 或 android/platform/superproject）。"],["Default Cog branch / ref","默认 Cog 分支 / 引用"],["Optional branch or ref used when creating a new Cog workspace (defaults to main if unset).","创建新 Cog 工作区时使用的可选分支或引用（未设置时默认为 main）。"],["Sync JJ worktrees to head","将 JJ Worktree 同步到 HEAD"],["Sync newly created JJ worktrees to head when starting a conversation.","开始新会话时将新创建的 JJ Worktree 同步到 HEAD。"],["CitC workspace paths are world-readable and permanently snapshotted. Choose a local folder outside CitC.","CitC 工作区路径对所有人可读且会被永久快照。请选择 CitC 之外的本地文件夹。"],["Configure what the agent can do in local and cloud conversations.","设置智能体在本地与云端会话中的操作权限。"],["Cloud","云端"],["Controls permissions for cloud conversations.","控制云端会话的操作权限。"],["Seasonal touches","节日氛围特效"],["Small holiday details through Jan 1","截至 1 月 1 日的节日小彩蛋"],["You can upgrade to a higher Google AI Ultra plan to receive the highest rate limits.","可升级至更高阶的 Google AI Ultra 套餐以获得最高额度。"],["API Keys","API 密钥"],["your Google AI Studio API key","你的 Google AI Studio API 密钥"],["to use Gemini models at API pricing for chats in Antigravity.","以按 API 价格在 Antigravity 中使用 Gemini 模型。"],["to use Gemini models at API pricing for chats in this app.","以按 API 价格在此应用中使用 Gemini 模型。"],["to use Gemini models at API pricing.","以按 API 价格使用 Gemini 模型。"],["Gemini API Key","Gemini API 密钥"],["Enter API key","输入 API 密钥"],["Configure global network secrets and environment variables for your cloud environments.","为云端环境配置全局网络密钥和环境变量。"],["Network secrets","网络密钥"],["Never exposed inside your environment. Injected by the proxy only on requests to allowed hosts.","绝不会暴露在环境内部，仅由代理在发往允许主机的请求中注入。"],["Add secret","添加密钥"],["+ Add secret","+ 添加密钥"],["No global network secrets saved yet.","暂未保存全局网络密钥。"],["Environment variables","环境变量"],["Available directly inside your environment. Code running in the environment can read these values.","在环境内部直接可用，环境中运行的代码可读取这些值。"],["Add variable","添加变量"],["+ Add variable","+ 添加变量"],["No global environment variables saved yet.","暂未保存全局环境变量。"]]);
    const homeSuggestions = new Map([["Brief me on my meetings every morning","每天早上为我汇总会议安排"],["Catch up on my recent meeting notes","帮我补上最近的会议纪要"],["Turn a doc into a slide deck","把文档转成幻灯片"],["Dismiss suggestion","忽略此建议"],["Build me a web app","帮我构建一个 Web 应用"],["Add a Gemini feature to my app","为我的应用添加 Gemini 功能"],["Bring over my setup from other Agentic Developer Tools","从其他 AI 开发工具导入配置"],["Check a BigQuery table for anomalies","检查 BigQuery 数据表中的异常"],["Build a dashboard from my sheet","根据表格构建数据看板"],["Analyze user trends and retention cohorts","分析用户趋势与留存队列"],["Query research databases for recent papers on a topic","检索科研数据库获取该主题最新论文"],["Explore the proteins behind our 24-hour body clock.","探索调控人体 24 小时生物钟的蛋白质。"],["Predict the functional impact of a genomic variant","预测基因组变异的功能影响"],["Explore the synthesis of aspirin.","探索阿司匹林的合成路线。"],["Build a page from my Figma design","根据 Figma 设计稿构建页面"],["Turn a screenshot into a web page","把截图转换成网页"],["Write a design brief from my research","根据调研内容撰写设计简报"],["Set up my environment","配置我的开发环境"]]);
    const homeStaticGreetings = new Map([["Welcome back. Where should we pick up?","欢迎回来。要从哪里继续？"],["Good to see you. What's next?","很高兴见到你。接下来做什么？"],["Hey there, what should we build today?","嗨，今天打算构建点什么？"],["Good to see you","很高兴见到你"]]);
    const homeGreetingRules = [{"source":"^Welcome back,[ \\t](.+?)\\.\\s*Where should we pick up\\?$","flags":"i","zh":"欢迎回来，$1。要从哪里继续？"},{"source":"^Good to see you,[ \\t](.+?)\\.\\s*What's next\\?$","flags":"i","zh":"很高兴见到你，$1。接下来做什么？"},{"source":"^Hey[ \\t](.+?),\\s*what should we build today\\?$","flags":"i","zh":"嗨，$1，今天打算构建点什么？"},{"source":"^Good to see you,[ \\t](.+?)[.!]?$","flags":"i","zh":"很高兴见到你，$1"}].map(r => ({
      re: new RegExp(r.source, r.flags),
      zh: r.zh
    }));
    const homeSuggestionKeys = new Map([...homeSuggestions.keys()].map(k => [k.toLowerCase(), k]));
    const homeStaticGreetingKeys = new Map([...homeStaticGreetings.keys()].map(k => [k.toLowerCase(), k]));
    const menuOnlyLabels = new Set(["Project","Sort Conversations","Sort Projects","Auto Pin","Archived Only","Subtitles","Decorations","Open In","Built-in Browser (Default)","External Browser (Default)","Side Panel","Side Panel (Default)","Side Panel Preview (Default)","New Tab (Default)","Link Settings","Hide","Move Up","Move Down","Resolve","Keep Open","Inbox Mode","Working Section","Auto-Resolve","Last Activity","Any time","3 days","7 days","14 days","21 days","Manual Order","Sort Workspaces","File","Show Automations","Show Plugins","Subtitle","Project + Worktree","Workspace + Worktree","Repo","Only Unread","Only Archived","View Debug"]);
    const controlOnlyLabels = new Set(["Narrow","Wide","Fill","Find","Skip","Create","Ready","Unknown","Preview","Send","Fork","Folders","Download","Dismiss","Decline","Comment","Comments","Connectors","Voices","Show Less","Uncommitted","Branch","Inbox","Resolved","Standalone","Themes"]);
    const responseMenuLabels = new Set([
      'Copy Project Name', 'Project Settings', 'Reveal in Finder', 'Show in File Explorer', 'Show in File Manager', 'Delete Project',
      'Open In', 'Copy Link', 'Built-in Browser', 'Built-in Browser (Default)', 'External Browser', 'External Browser (Default)',
      'Side Panel', 'Side Panel (Default)', 'Side Panel Preview', 'Side Panel Preview (Default)', 'New Tab', 'New Tab (Default)', 'Settings', 'Link Settings', 'Copy',
      'Open in Built-in Browser', 'Open in External Browser', 'Open in Side Panel', 'Open in Side Panel Preview', 'Open in New Tab',
      'Hide Seasonal Touches'
    ]);

    const STEP_ACTION_PHRASES = new Map([
      ['explored file', '探索文件'],
      ['explored files', '探索文件'],
      ['explored artifact', '探索产物'],
      ['explored artifacts', '探索产物'],
      ['explored', '探索'],
      ['ran command', '运行命令'],
      ['ran commands', '运行命令'],
      ['ran', '运行'],
      ['edited file', '编辑文件'],
      ['edited files', '编辑文件'],
      ['edited artifact', '编辑产物'],
      ['edited artifacts', '编辑产物'],
      ['edited', '编辑'],
      ['read file', '读取文件'],
      ['read files', '读取文件'],
      ['read', '读取'],
      ['searched files', '搜索文件'],
      ['searched file', '搜索文件'],
      ['searched', '搜索'],
      ['analyzed', '分析'],
      ['listed', '列出'],
      ['executed', '执行']
    ]);

    function translateStepList(text) {
      if (!text.includes(',')) return null;
      const parts = text.split(',').map(s => s.trim()).filter(Boolean);
      if (parts.length < 2) return null;
      const translated = [];
      for (const part of parts) {
        const direct = STEP_ACTION_PHRASES.get(part.toLowerCase());
        if (direct) {
          translated.push(direct);
          continue;
        }
        const m = part.match(/^(Explored|Edited|Read|Searched|Analyzed)\s+(\d+)\s+(files?|artifacts?)$/i)
          || part.match(/^Ran\s+(\d+)\s+(commands?)$/i);
        if (!m) return null;
        if (/^ran$/i.test(part.split(/\s+/)[0])) {
          translated.push(`运行 ${m[1]} 条命令`);
        } else {
          const verbMap = { explored: '探索', edited: '编辑', read: '读取', searched: '搜索', analyzed: '分析' };
          const noun = /^artifact/i.test(m[3]) ? '个产物' : '个文件';
          translated.push(`${verbMap[m[1].toLowerCase()] || m[1]} ${m[2]} ${noun}`);
        }
      }
      return translated.join('、');
    }

    function nativeTranslation(text) {
      if (text === 'Project') return '项目';
      if (zh.has(text)) return zh.get(text);
      if (/^overview\s+.\s+from the narrator['’]s notes$/i.test(text)) return '概览 - 来自旁白笔记';
      const plan = text.match(/^Your [Pp]lan:\s*(.+)$/); if (plan) return `当前套餐：${plan[1]}`;
      const upgradeHighest = text.match(/^You can upgrade to an? higher (.+?) plan to receive the highest rate limits\.$/); if (upgradeHighest) return `可升级至更高阶的 ${upgradeHighest[1]} 套餐以获得最高额度。`;
      const upgradePlan = text.match(/^You can upgrade to an? (.+?) plan to receive higher rate limits\.$/); if (upgradePlan) return `可升级至 ${upgradePlan[1]} 套餐以获得更高额度。`;
      const apiKeyUsage = text.match(/^to use Gemini models at API pricing for chats in (.+?)\.$/); if (apiKeyUsage) return `以按 API 价格在 ${apiKeyUsage[1]} 中使用 Gemini 模型。`;
      const credits = text.match(/^Available AI Credits:\s*(.+)$/i); if (credits) return `可用 AI 积分：${credits[1]}`;
      const shared = text.match(/^Shared with:\s*(.+)$/i); if (shared) return `共享额度模型：${shared[1]}`;
      const toolsCount = text.match(/^(\d+)\s+tools?$/i); if (toolsCount) return `${toolsCount[1]} 个工具`;
      const showMoreCount = text.match(/^Show more \((\d+)\)$/i); if (showMoreCount) return `显示更多 (${showMoreCount[1]})`;
      const thoughtFor = text.match(/^Thought for (\d+)s$/); if (thoughtFor) return `思考了 ${thoughtFor[1]} 秒`;
      const thoughtLong = text.match(/^Thought for (\d+)m(?:\s+(\d+)s)?$/); if (thoughtLong) return `思考了 ${thoughtLong[1]} 分${thoughtLong[2] ? ` ${thoughtLong[2]} 秒` : ''}`;
      const thinkingFor = text.match(/^Thinking for (\d+)s$/); if (thinkingFor) return `正在思考 ${thinkingFor[1]} 秒`;
      const thinkingLong = text.match(/^Thinking for (\d+)m(?:\s+(\d+)s)?$/); if (thinkingLong) return `正在思考 ${thinkingLong[1]} 分${thinkingLong[2] ? ` ${thinkingLong[2]} 秒` : ''}`;
      const stepOf = text.match(/^Step (\d+) of (\d+)$/); if (stepOf) return `第 ${stepOf[1]} / ${stepOf[2]} 步`;
      let m;
      if ((m = text.match(/^(.+?)\.\s*Leaving on ([A-Za-z]+\s+\d+(?:,\s*\d{4})?)\.?$/))) {
        const base = zh.get(m[1]) || zh.get(`${m[1]}.`);
        if (base) return `${base.replace(/[。.]$/, '')}。将于 ${m[2]} 下线。`;
      }
      if ((m = text.match(/^Leaving on ([A-Za-z]+\s+\d+(?:,\s*\d{4})?)\.?$/))) return `将于 ${m[1]} 下线。`;
      if ((m = text.match(/^Show (\d+) earlier steps?$/))) return `显示更早的 ${m[1]} 步`;
      if ((m = text.match(/^(\d+)\s+results?$/))) return `${m[1]} 条结果`;
      if ((m = text.match(/^(\d+)\s+questions?$/))) return `${m[1]} 个问题`;
      if ((m = text.match(/^Show (\d+) [Mm]ore$/))) return `显示其余 ${m[1]} 项`;
      if ((m = text.match(/^Select Sidebar Item (\d+)$/))) return `切换到侧栏第 ${m[1]} 项`;
      if ((m = text.match(/^Move to Group:\s*(.+)$/))) return `移动到分组：${m[1]}`;
      if ((m = text.match(/^All changes since (.+)$/))) return `自 ${m[1]} 以来的全部更改`;
      if ((m = text.match(/^(\d+) tasks? running$/))) return `${m[1]} 个任务运行中`;
      if ((m = text.match(/^(\d+) pinned conversations?$/))) return `${m[1]} 个置顶会话`;
      if ((m = text.match(/^Version (\d[\w.-]*)$/))) return `版本 ${m[1]}`;
      if ((m = text.match(/^Show (\d+) more subagents?$/))) return `显示其余 ${m[1]} 个子智能体`;
      if ((m = text.match(/^Exited with code (\d+)$/))) return `退出码 ${m[1]}`;
      if ((m = text.match(/^Showing latest (\d+) browser steps?$/))) return `显示最近 ${m[1]} 个浏览器步骤`;
      if ((m = text.match(/^(\d+)\s+browser steps?$/))) return `${m[1]} 个浏览器步骤`;
      if ((m = text.match(/^Explored (\d+) files?$/))) return `探索了 ${m[1]} 个文件`;
      if ((m = text.match(/^Explored (\d+) artifacts?$/))) return `探索了 ${m[1]} 个产物`;
      if ((m = text.match(/^Analyzed (\d+) files?$/))) return `已分析 ${m[1]} 个文件`;
      if ((m = text.match(/^Edited (\d+) files?$/))) return `已编辑 ${m[1]} 个文件`;
      if ((m = text.match(/^Edited (\d+) artifacts?$/))) return `已编辑 ${m[1]} 个产物`;
      if ((m = text.match(/^Ran (\d+) commands?$/))) return `已运行 ${m[1]} 条命令`;
      if ((m = text.match(/^Read (\d+) files?$/))) return `已读取 ${m[1]} 个文件`;
      if ((m = text.match(/^Searched (\d+) files?$/))) return `已搜索 ${m[1]} 个文件`;
      if ((m = text.match(/^Waiting for (\d+) timers?$/))) return `等待 ${m[1]} 个计时器`;
      if ((m = text.match(/^(\d+) subagents? running$/))) return `${m[1]} 个子智能体运行中`;
      if ((m = text.match(/^(\d+) background tasks? running$/))) return `${m[1]} 个后台任务运行中`;
      if ((m = text.match(/^Swarm Worker \((.+)\)$/))) return `蜂群成员 (${m[1]})`;
      if ((m = text.match(/^Worked for ([0-9a-zA-Z\s<>]+?)(?:\s*[\u00b7\u2022]\s*(\d+)\s+(updates?|steps?))?$/))) {
        const dur = m[1].trim().replace(/(\d+)\s*h\b/g, '$1小时').replace(/(\d+)\s*m\b/g, '$1分').replace(/(\d+)\s*s\b/g, '$1秒').replace(/(小时|分)\s+(?=\d)/g, '$1');
        return `用时 ${dur}${m[2] ? (m[3].startsWith('step') ? ` ${m[2]} 步` : ` ${m[2]} 条进度`) : ''}`;
      }
      if ((m = text.match(/^(?:[\u00b7\u2022]\s*)?(\d+)\s+updates?$/))) return `${m[1]} 条进度`;
      if ((m = text.match(/^(?:[\u00b7\u2022]\s*)?(\d+)\s+steps?$/))) return `${m[1]} 步`;
      if ((m = text.match(/^(\d+)\/(\d+)\s+steps?$/))) return `${m[1]}/${m[2]} 步`;
      if ((m = text.match(/^(\d+)\s*([smhd])\s+ago$/i))) {
        const unit = { s: '秒前', m: '分钟前', h: '小时前', d: '天前' }[m[2].toLowerCase()];
        return `${m[1]} ${unit}`;
      }
      const stepList = translateStepList(text);
      if (stepList) return stepList;
      if ((m = text.match(/^Yes, allow downloads from (.+) for this run$/))) return `是，本次允许从 ${m[1]} 下载`;
      if ((m = text.match(/^Yes, allow downloads from (.+) in this conversation$/))) return `是，在本会话中允许从 ${m[1]} 下载`;
      if ((m = text.match(/^Yes, always allow downloads from (.+)$/))) return `是，始终允许从 ${m[1]} 下载`;
      if ((m = text.match(/^Yes, and always allow '(.+)' in this conversation$/))) return `是，并在本会话中始终允许 '${m[1]}'`;
      if ((m = text.match(/^Yes, and always allow '(.+)'$/))) return `是，并始终允许 '${m[1]}'`;
      if ((m = text.match(/^Yes, save rule for '(.+)' in this conversation$/))) return `是，在本会话中为 '${m[1]}' 保存规则`;
      if ((m = text.match(/^Yes, save rule for '(.+)' globally$/))) return `是，全局为 '${m[1]}' 保存规则`;
      if ((m = text.match(/^Yes, allow (.+) in this conversation$/))) return `是，在本会话中允许 ${m[1]}`;
      if ((m = text.match(/^Yes, always allow (.+)$/))) return `是，始终允许 ${m[1]}`;
      const quota = text.match(/^You have used some of your (weekly|5-hour) limit, it will fully refresh in (.+)\.$/);
      if (quota) {
        const duration = quota[2].replace(/(\d+) days?/g, '$1 天').replace(/(\d+) hours?/g, '$1 小时').replace(/(\d+) minutes?/g, '$1 分钟').replace(/(\d+) seconds?/g, '$1 秒').replace(/,\s*| and /g, ' ');
        return `${quota[1] === 'weekly' ? '周额度' : '5 小时额度'}将在 ${duration}后重置。`;
      }
      const projects = text.match(/^(\d+) projects?$/); if (projects) return `${projects[1]} 个项目`;
      const breakdown = text.match(/^Show (\d+) breakdowns?$/); if (breakdown) return `显示 ${breakdown[1]} 项明细`;
      const feedback = text.match(/^Send feedback as (.+)$/); if (feedback) return `以 ${feedback[1]} 提交反馈`;
      const seeAll = text.match(/^See all \((\d+)\)$/i); if (seeAll) return `查看全部 (${seeAll[1]})`;
      const filesChanged = text.match(/^(\d+) Files? With Changes$/); if (filesChanged) return `${filesChanged[1]} 个文件有更改`;
      const filesChangedInline = text.match(/^(\d+) files? changed$/i); if (filesChangedInline) return `${filesChangedInline[1]} 个文件已更改`;
      const pctLeft = text.match(/^(\d+(?:\.\d+)?)%\s+left$/i); if (pctLeft) return `剩余 ${pctLeft[1]}%`;
      const resetsIn = text.match(/^Resets in (.+)$/);
      if (resetsIn) {
        const dur = resetsIn[1].replace(/(\d+)\s*d\b/g, '$1 天').replace(/(\d+)\s*h\b/g, '$1 小时').replace(/(\d+)\s*m\b/g, '$1 分钟').replace(/(\d+)\s*s\b/g, '$1 秒').replace(/(\d+)\s*days?/g, '$1 天').replace(/(\d+)\s*hours?/g, '$1 小时').replace(/(\d+)\s*minutes?/g, '$1 分钟').replace(/(\d+)\s*seconds?/g, '$1 秒').replace(/\s+/g, ' ').trim();
        return `${dur}后重置`;
      }
      if ((m = text.match(/^(\d+)\s+posts?$/))) return `${m[1]} 条动态`;
      if ((m = text.match(/^(\d+)\s+members?$/))) return `${m[1]} 名成员`;
      if ((m = text.match(/^(\d+)\s+frames?$/))) return `${m[1]} 帧`;
      if ((m = text.match(/^(\d+) of (\d+) tasks done$/))) return `已完成 ${m[1]} / ${m[2]} 项任务`;
      if ((m = text.match(/^(\d+) of (\d+) done$/))) return `已完成 ${m[1]} / ${m[2]}`;
      if ((m = text.match(/^(\d+) of (\d+)$/))) return `${m[1]} / ${m[2]}`;
      if ((m = text.match(/^\+(\d+) more$/))) return `另有 ${m[1]} 项`;
      if ((m = text.match(/^Waiting on @(.+)$/))) return `等待 @${m[1]}`;
      if ((m = text.match(/^Waiting on (\d+)$/))) return `等待 ${m[1]} 位成员`;
      if ((m = text.match(/^Working for @(.+)$/))) return `正为 @${m[1]} 处理`;
      if ((m = text.match(/^@([^\s]+) ran out of quota$/))) return `@${m[1]} 额度已耗尽`;
      if ((m = text.match(/^@([^\s]+) looks stuck$/))) return `@${m[1]} 疑似卡住`;
      if ((m = text.match(/^@([^\s]+) hit an error$/))) return `@${m[1]} 发生错误`;
      if ((m = text.match(/^From ([a-zA-Z0-9_@.-]+)$/))) return `来自 ${m[1]}`;
      if ((m = text.match(/^To ([a-zA-Z0-9_@.-]+)$/))) return `提及 ${m[1]}`;
      if ((m = text.match(/^Open @([a-zA-Z0-9_.-]+)$/))) return `打开 @${m[1]}`;
      if ((m = text.match(/^Go to #(\d+) on the Board$/))) return `在讨论板查看 #${m[1]}`;
      if ((m = text.match(/^Go to #(\d+) \((.+)\)$/))) return `跳转到 #${m[1]}（${m[2]}）`;
      if ((m = text.match(/^Go to #(\d+)$/))) return `跳转到 #${m[1]}`;
      if ((m = text.match(/^Everyone in #(.+)$/))) return `#${m[1]} 频道全部成员`;
      if ((m = text.match(/^#(.+) is archived: this addresses nobody$/))) return `#${m[1]} 已归档：此提及不会通知任何人`;
      if ((m = text.match(/^Exporting (\d+)%$/))) return `正在导出 ${m[1]}%`;
      if ((m = text.match(/^Exporting (.+)…$/))) return `正在导出 ${m[1]}…`;
      if ((m = text.match(/^Rendering (.+)…$/))) return `正在渲染 ${m[1]}…`;
      if ((m = text.match(/^Exported (.+) \((.+)\)$/))) return `已导出 ${m[1]}（${m[2]}）`;
      if ((m = text.match(/^Download (.+\.gif)$/))) return `下载 ${m[1]}`;
      if ((m = text.match(/^GIF ready \((.+)\) — right-click image to save\.$/))) return `GIF 已就绪（${m[1]}），右键图片即可保存。`;
      if ((m = text.match(/^The narrator's last step failed:\s*(.+)$/))) return `旁白员上一步失败：${m[1]}`;
      if ((m = text.match(/^paused:\s*(quota|error)$/))) return m[1] === 'quota' ? '已暂停：额度不足' : '已暂停：发生错误';
      if ((m = text.match(/^Coordinator\s+.\s+(\d+) of (\d+) done(?:\s+.\s+(Needs you|需要你处理))?$/))) return `协调者 ${m[1]} / ${m[2]} 已完成${m[3] ? ' 需要你处理' : ''}`;
      if ((m = text.match(/^read #(\d+)(?:\s+.\s+updated (.+))?$/))) return `已读至 #${m[1]}${m[2] ? ` 更新于 ${m[2]}` : ''}`;
      if ((m = text.match(/^last seen (\d+)\s*([smhd])\s+ago$/))) {
        const unit = { s: '秒', m: '分钟', h: '小时', d: '天' }[m[2]];
        return `${m[1]} ${unit}前活跃`;
      }
      if ((m = text.match(/^Narrator read up to #(\d+) of (\d+)$/))) return `旁白员已读至 #${m[1]} / ${m[2]}`;
      if ((m = text.match(/^Opening (.+)'s conversation needs the app\.$/))) return `打开 ${m[1]} 的会话需要在客户端中操作。`;
      if ((m = text.match(/^Copied “(.+)”\. Paste it to the coordinator and say what you want changed\.$/))) return `已复制“${m[1]}”，可粘贴给协调者说明你想修改的内容。`;
      if ((m = text.match(/^over (\d+[smhd](?:\s+\d+[smhd])?)$/))) return `跨度 ${m[1]}`;
      if ((m = text.match(/^Price per 1M tokens \(([A-Z]{3})\)$/))) return `每百万 Token 单价 (${m[1]})`;
      if ((m = text.match(/^Priced (\d+) \/ (\d+) requests$/))) return `已定价 ${m[1]} / ${m[2]} 次请求`;
      return null;
    }

    const pluginExcluded = '[data-aglg-root],[data-agy-powertools-root],[data-agy-ext-root],[data-agy-management-page]';
    const terminalExcluded = '[data-testid*="terminal"]:not([data-testid="overview-panel-row-terminal"]):not([data-testid="aux-pane-terminals-section"]):not([data-testid="toggle-bottom-terminal-panel"]):not([data-testid="bottom-terminal-panel-new"]):not([data-testid="bottom-terminal-panel-close"]):not([data-testid="terminal-add-button"]):not([data-testid="new-tab-card-new-terminal"]):not([data-testid="shortcut-row-terminal.sendSelectionToAgent"]):not([data-testid="shortcut-row-terminalSelectAll"])';
    const responseBody = '[data-testid="planner-response-text"],[data-markdown-root]';
    const excluded = `${pluginExcluded},[translate="no"],${responseBody},[data-testid="user-input-step"],[contenteditable],pre,code,kbd,samp,script,style,textarea,input,[data-project-label],.monaco-editor,.monaco-diff-editor,.view-lines,.cm-editor,.cm-content,.xterm,.code-block,.font-mono,.shiki,.hljs,[data-testid*="diff"],[data-testid*="code-viewer"],[data-testid*="file-viewer"],[data-testid*="file-content"],[data-testid*="editor-content"],${terminalExcluded},.post-body,.post-md,#ov-frame,.raw,.raw-pre,.swarm-title`;
    const attrExcluded = `${pluginExcluded},[translate="no"],${responseBody},[data-testid="user-input-step"],pre,code,kbd,samp,script,style,[data-project-label],.monaco-editor,.monaco-diff-editor,.view-lines,.cm-editor,.cm-content,.xterm,.code-block,.font-mono,.shiki,.hljs,[data-testid*="diff"],[data-testid*="code-viewer"],[data-testid*="file-viewer"],[data-testid*="file-content"],[data-testid*="editor-content"],${terminalExcluded},.post-body,.post-md,#ov-frame,.raw,.raw-pre,.swarm-title`;
    const menuRoles = '[role="menu"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]';
    const conversationRows = '[data-testid="conversation-row-sidebar"],[data-testid="conversation-row-history"]';
    const conversationNav = 'nav,aside,[role="navigation"],[data-testid="sidebar-navigation-items"],[data-testid*="sidebar"]';
    const conversationRowControls = '[role="menu"],[role="menuitem"],[role="tooltip"],[role="img"],[data-testid*="subtitle"],[data-testid*="status"],[data-testid*="draft"],.text-muted-foreground';
    const nativeMenuPopup = '[data-testid="context-menu-popup"],[data-testid="context-menu-submenu-popup"]';
    const hardExcluded = excluded.replace(responseBody + ',', '');
    const hardAttrExcluded = attrExcluded.replace(responseBody + ',', '');
    const menuContext = menuRoles + ',[role="listbox"],[role="tooltip"],label';
    const controlContext = menuRoles + ',[role="listbox"],[role="combobox"],[role="tab"],[role="radio"],[role="tooltip"],button,label';
    const localizedAttributes = ['placeholder', 'title', 'aria-label'];
    const proseNoMenuTags = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'BLOCKQUOTE', 'SPAN', 'A', 'STRONG', 'EM', 'B', 'I', 'DEL', 'S', 'HR', 'BR', 'IMG', 'SVG', 'PATH']);

    const homeSurface = '[data-testid="home-screen"],[data-testid="home-view"],[data-testid="welcome-screen"],.agy-home,[data-testid="suggested-actions-section"]';
    const homeHeading = 'h1,h2,h3,[role="heading"]';
    const homeControl = 'button,[role="button"]';
    const conversationView = '[data-testid="conversation-view"]';
    const conversationContent = '[data-testid="agent-response"]';

    function isSidebarConversationTitle(el) {
      const row = el?.closest?.(conversationRows);
      const link = el?.closest?.('a[href^="/c/"]');
      if ((!row && !link?.closest?.(conversationNav)) || el.closest?.(conversationRowControls)) return false;
      if (link) return !el.closest?.('button,[role="button"]');
      return Boolean(row && el.closest?.('[data-testid*="conversation-title"],span.truncate.inline-block'));
    }

    function canTranslateResponseMenu(el, source) {
      if (!responseMenuLabels.has(source) || el.closest?.(hardExcluded)) return false;
      const menu = el.closest?.(menuRoles);
      if (!menu?.closest?.(nativeMenuPopup)) return false;
      const body = el.closest(responseBody);
      return Boolean(body && body !== menu && body.contains?.(menu));
    }

    function localizeHome(text, element, attribute) {
      const source = text.trim();
      const normalized = source.replaceAll('\u2019', "'");
      const key = homeSuggestionKeys.get(normalized.toLowerCase());
      const staticGreetingKey = !key && !attribute ? homeStaticGreetingKeys.get(normalized.toLowerCase()) : undefined;
      let greetingMatch = null;
      let greetingRule = null;
      if (!key && !staticGreetingKey && !attribute) {
        for (const rule of homeGreetingRules) {
          const m = normalized.match(rule.re);
          if (m) { greetingMatch = m; greetingRule = rule; break; }
        }
      }
      const isGreeting = Boolean(staticGreetingKey || greetingMatch);
      if (!key && !isGreeting) return undefined;
      if (attribute === 'aria-label' && key !== 'Dismiss suggestion') return undefined;
      if (attribute && attribute !== 'title' && attribute !== 'aria-label') return undefined;
      if (element) {
        const inHome = element.closest?.(homeSurface);
        if (element.closest?.(excluded) || element.closest?.(conversationContent)
          || (!inHome && element.closest?.(conversationView))
          || (!(inHome && !attribute) && !element.closest?.(isGreeting ? homeHeading : homeControl))) {
          return null;
        }
      }
      const copy = key ? homeSuggestions.get(key) : staticGreetingKey ? homeStaticGreetings.get(staticGreetingKey) : greetingRule.zh;
      return greetingMatch ? copy.replace('$1', () => greetingMatch[1]) : copy;
    }

    const translationCache = new Map();
    function translation(source) {
      if (homeSuggestionKeys.has(source.trim().toLowerCase())) return null;
      if (translationCache.has(source)) return translationCache.get(source);
      const value = nativeTranslation(source);
      if (translationCache.size >= 4096) translationCache.delete(translationCache.keys().next().value);
      translationCache.set(source, value);
      return value;
    }

    function domTranslation(source, element, attribute) {
      const home = localizeHome(source, element, attribute);
      if (home !== undefined) return home;
      return attribute === 'aria-label' ? null : translation(source);
    }

    const originals = new Map();
    const attrs = new Map();
    let translatedSubtrees = new WeakSet();
    let enabled = false;
    let disposed = false;
    let observing = false;
    let lastPruneAt = 0;

    function hasExternalChineseLocalizer() {
      const ext = globalThis.__agyLocalization;
      if (!ext || !ext.language || ext.language === 'en') return false;
      if (document.querySelector('[data-agy-powertools-root]')) return true;
      const newConv = document.querySelector('[data-testid="new-conversation-button"]');
      if (newConv && originals.size === 0 && !/New Conversation/i.test(newConv.textContent || '')) return true;
      return false;
    }

    function markTranslated(el) {
      for (let cur = el; cur && typeof cur === 'object' && !translatedSubtrees.has(cur); cur = cur.parentElement) {
        translatedSubtrees.add(cur);
      }
    }

    function restoreText(node) {
      const saved = originals.get(node);
      if (saved && node.nodeValue === saved.last) node.nodeValue = saved.original;
      originals.delete(node);
    }

    function restoreAttribute(el, name, saved) {
      if (saved && el.getAttribute(name) === saved.last) el.setAttribute(name, saved.original);
      el.removeAttribute?.('data-agy-original-' + name);
    }

    function pruneDisconnected(force = false) {
      const now = Date.now();
      if (!force && now - lastPruneAt < 3000) return;
      lastPruneAt = now;
      for (const [node] of originals) if (!node.isConnected) restoreText(node);
      for (const [elNode, record] of attrs) {
        if (!elNode.isConnected) {
          for (const [name, saved] of Object.entries(record)) restoreAttribute(elNode, name, saved);
          attrs.delete(elNode);
        }
      }
    }

    function splitText(node) {
      const parent = node.parentElement;
      const expected = parent.matches?.('[data-testid="sidecar-list-empty"] > p:first-child')
        ? 'No automations yet'
        : parent.matches?.('[data-testid="delete-project-button"]')
          ? 'Delete Project'
          : null;
      if (!expected) return false;
      const parts = [...(parent.childNodes || [])].filter(child => child.nodeType === 3);
      const source = parts.map(part => {
        const entry = originals.get(part);
        return entry && part.nodeValue === entry.last ? entry.original : part.nodeValue;
      });
      if (source.join('') !== expected) {
        for (const part of parts) {
          const entry = originals.get(part);
          if (entry?.split && part.nodeValue === entry.last) {
            part.nodeValue = entry.original;
            originals.delete(part);
          }
        }
        return false;
      }
      const hit = translation(expected);
      for (let i = 0; i < parts.length; i++) {
        const translated = hit == null ? source[i] : i === 0 ? hit : '';
        if (parts[i].nodeValue !== translated) parts[i].nodeValue = translated;
        if (hit == null) {
          originals.delete(parts[i]);
        } else {
          originals.set(parts[i], { original: source[i], last: translated, split: true });
          markTranslated(parent);
        }
      }
      return true;
    }

    function projectDeleteDescription(node) {
      const parent = node.parentElement;
      const description = parent.tagName === 'STRONG' ? parent.parentElement : parent;
      if (description?.tagName !== 'SPAN') return false;
      const marker = [...(description.childNodes || [])].find(part => {
        const entry = originals.get(part);
        return part.nodeType === 3 && (entry && part.nodeValue === entry.last ? entry.original : part.nodeValue) === 'Permanently delete';
      });
      if (!marker || !description.closest?.('div')?.parentElement?.querySelector?.('[data-testid="delete-project-button"]')) return false;
      const entry = originals.get(node);
      const original = entry && node.nodeValue === entry.last ? entry.original : node.nodeValue;
      let target;
      if (parent === description) {
        if (original === 'Permanently delete') target = '永久删除';
        else if (original === ' including ') target = '，包括 ';
        else if (original === '.') target = '。';
      } else {
        const strong = [...(description.children || [])].filter(child => child.tagName === 'STRONG');
        if (parent === strong[0]) return true;
        if (parent !== strong[1]) return false;
        const active = original.match(/^(\d+) active conversations?(?: and (\d+) archived conversations?)?$/);
        const archived = original.match(/^(\d+) archived conversations?$/);
        if (active) target = `${active[1]} 个活动会话${active[2] ? `和 ${active[2]} 个已归档会话` : ''}`;
        else if (archived) target = `${archived[1]} 个已归档会话`;
      }
      if (target === undefined) return true;
      if (node.nodeValue !== target) node.nodeValue = target;
      if (target === original) {
        originals.delete(node);
      } else {
        originals.set(node, { original, last: target });
        markTranslated(node.parentElement);
      }
      return true;
    }

    function restoreExcludedTree(root) {
      if (!originals.size && !attrs.size) return;
      if (root?.nodeType === 3) {
        if (originals.has(root)) textNode(root);
        return;
      }
      if (root?.nodeType === 1 && !translatedSubtrees.has(root)) return;
      const stack = [root];
      while (stack.length) {
        const cur = stack.pop();
        if (!cur) continue;
        if (cur.nodeType === 3) {
          if (originals.has(cur)) textNode(cur);
          continue;
        }
        if (cur.nodeType === 1) {
          if (!translatedSubtrees.has(cur)) continue;
          if (attrs.has(cur)) attributes(cur);
        }
        const children = cur.childNodes;
        if (children && typeof children.length === 'number') {
          for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
        }
      }
    }

    function textNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest?.(pluginExcluded)) return;
      const entry = originals.get(node);
      const current = node.nodeValue;
      const original = entry && current === entry.last ? entry.original : current;
      if (isSidebarConversationTitle(parent) || (parent.closest(excluded) && !canTranslateResponseMenu(parent, original.trim()))) {
        restoreText(node);
        return;
      }
      if (!parent.closest(excluded) && (splitText(node) || projectDeleteDescription(node))) return;
      const trimmed = original.trim();
      const blockedByScope = (menuOnlyLabels.has(trimmed) && !parent.closest(menuContext))
        || (controlOnlyLabels.has(trimmed) && !parent.closest(controlContext));
      const hit = blockedByScope ? null : domTranslation(trimmed, parent);
      if (hit == null) {
        if (entry && current === entry.last && current !== original) node.nodeValue = original;
        originals.delete(node);
        return;
      }
      const translated = original.replace(trimmed, () => hit);
      if (current !== translated) node.nodeValue = translated;
      originals.set(node, { original, last: translated });
      markTranslated(parent);
    }

    function attributes(elNode) {
      if (elNode.closest?.(pluginExcluded)) return;
      let rec = attrs.get(elNode);
      if (!rec) {
        let hasAny = false;
        for (const name of localizedAttributes) {
          if (elNode.getAttribute?.(name) != null || elNode.hasAttribute?.('data-agy-original-' + name)) {
            hasAny = true;
            break;
          }
        }
        if (!hasAny) return;
      }
      const titleExcluded = isSidebarConversationTitle(elNode);
      const inExcluded = elNode.closest?.(attrExcluded);
      for (const name of localizedAttributes) {
        const key = 'data-agy-original-' + name;
        const current = elNode.getAttribute(name);
        if (current == null) {
          if (elNode.hasAttribute?.(key)) elNode.removeAttribute?.(key);
          if (rec) delete rec[name];
          continue;
        }
        const saved = rec?.[name];
        const hasKey = Boolean(elNode.hasAttribute?.(key));
        const original = saved && current === saved.last ? saved.original : (!saved && hasKey ? elNode.getAttribute(key) : current);
        if (titleExcluded || (inExcluded && !canTranslateResponseMenu(elNode, original.trim()))) {
          if (saved || hasKey) restoreAttribute(elNode, name, saved);
          if (rec) delete rec[name];
          continue;
        }
        const origTrimmed = original.trim();
        const blockedByScope = (menuOnlyLabels.has(origTrimmed) && !elNode.closest?.(menuContext))
          || (controlOnlyLabels.has(origTrimmed) && !elNode.closest?.(controlContext));
        const hit = blockedByScope ? null : domTranslation(original, elNode, name);
        if (hit == null) {
          if (saved && current === saved.last && current !== original) elNode.setAttribute?.(name, original);
          else if (!saved && hasKey && current !== original) elNode.setAttribute?.(name, original);
          if (hasKey) elNode.removeAttribute?.(key);
          if (rec) delete rec[name];
          continue;
        }
        if (elNode.getAttribute(key) !== original) elNode.setAttribute?.(key, original);
        if (current !== hit) elNode.setAttribute?.(name, hit);
        if (!rec) { rec = {}; attrs.set(elNode, rec); }
        rec[name] = { original, last: hit };
        markTranslated(elNode);
      }
      if (rec && !Object.keys(rec).length) attrs.delete(elNode);
    }

    function scanResponsePopups(container) {
      for (const popup of container.querySelectorAll?.(nativeMenuPopup) || []) {
        if (popup.matches?.(menuRoles)) { scan(popup); continue; }
        for (const menu of popup.querySelectorAll?.(menuRoles) || []) {
          if (!menu.parentElement?.closest?.(menuRoles)) scan(menu);
        }
      }
    }

    function scan(root) {
      if (disposed || !enabled || !root || hasExternalChineseLocalizer()) return;
      if (root.nodeType === 3) { textNode(root); return; }
      if (root.nodeType !== 1 && root.nodeType !== 9) return;
      if (root.nodeType === 1 && root.closest?.(pluginExcluded)) return;
      if (root.nodeType === 1) attributes(root);
      if (root.nodeType === 1 && root.closest(excluded)) {
        if (root.closest(hardAttrExcluded) || root.closest('[contenteditable],textarea,input')) {
          restoreExcludedTree(root);
          return;
        }
        restoreExcludedTree(root);
        if (root.closest(nativeMenuPopup)) {
          if (!root.closest(menuRoles)) {
            for (const menu of root.querySelectorAll?.(menuRoles) || []) {
              if (!menu.parentElement?.closest?.(menuRoles)) scan(menu);
            }
            return;
          }
        } else {
          if ((typeof root.childElementCount === 'number' && root.childElementCount === 0)
            || proseNoMenuTags.has(String(root.tagName || '').toUpperCase())) {
            return;
          }
          scanResponsePopups(root);
          return;
        }
      }
      const editableAttrTargets = [];
      const responseBodyTargets = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | (NodeFilter.SHOW_ELEMENT || 0), {
        acceptNode(node) {
          if (node.nodeType !== 1) return NodeFilter.FILTER_ACCEPT;
          if (node.matches?.(pluginExcluded)) return NodeFilter.FILTER_REJECT;
          if (node.matches(hardAttrExcluded)) return NodeFilter.FILTER_REJECT;
          if (node.matches(responseBody)) {
            responseBodyTargets.push(node);
            return NodeFilter.FILTER_REJECT;
          }
          if (node.matches('[contenteditable]')) {
            if (node.matches('[placeholder],[title],[aria-label]')) editableAttrTargets.push(node);
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      let node;
      while ((node = walker.nextNode())) {
        if (!NodeFilter.SHOW_ELEMENT || node.nodeType === 3) textNode(node);
        else if (node.matches?.('[placeholder],[title],[aria-label]')) attributes(node);
      }
      for (const body of responseBodyTargets) {
        restoreExcludedTree(body);
        scanResponsePopups(body);
      }
      for (const elNode of editableAttrTargets) attributes(elNode);
      if (!NodeFilter.SHOW_ELEMENT) {
        for (const elNode of root.querySelectorAll?.('[placeholder],[title],[aria-label]') || []) attributes(elNode);
      }
    }

    const inPluginRoot = node => {
      const elNode = node?.nodeType === 1 ? node : node?.parentElement;
      return Boolean(elNode?.closest?.(pluginExcluded));
    };

    const inResponseMarkdown = node => {
      const elNode = node?.nodeType === 1 ? node : node?.parentElement;
      return Boolean(elNode?.closest?.(responseBody));
    };

    const observerOpts = {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...localizedAttributes, 'href', 'translate', 'data-testid', 'role']
    };

    const observer = new MutationObserver(records => {
      if (disposed || !enabled || hasExternalChineseLocalizer()) return;
      let removedAny = false;
      const added = new Set();
      for (const record of records) {
        if (inPluginRoot(record.target)) continue;
        if (record.type === 'childList' && inResponseMarkdown(record.target)) {
          for (const node of record.addedNodes || []) {
            if (inPluginRoot(node)) continue;
            if (node.nodeType === 3 && !translatedSubtrees.has(node)) continue;
            if (node.nodeType === 1) {
              const tag = String(node.tagName || '').toUpperCase();
              const isPlainProse = proseNoMenuTags.has(tag) || tag === 'CODE' || tag === 'PRE';
              if (isPlainProse && !translatedSubtrees.has(node) && !node.matches?.(`${nativeMenuPopup},${menuRoles}`)) {
                continue;
              }
            }
            added.add(node);
          }
          if (record.removedNodes?.length) removedAny = true;
          continue;
        }
        for (const node of record.addedNodes || []) {
          if (!inPluginRoot(node)) added.add(node);
        }
        if (record.removedNodes?.length) removedAny = true;
      }
      const coveredByAncestor = node => {
        for (let parent = node?.parentNode || node?.parentElement; parent; parent = parent.parentNode || parent.parentElement) {
          if (added.has(parent)) return true;
        }
        return false;
      };
      for (const node of added) if (!coveredByAncestor(node)) scan(node);
      const scannedAttrTargets = new Set();
      for (const record of records) {
        const target = record.target;
        if (inPluginRoot(target)) continue;
        if (record.type === 'characterData') {
          if (inResponseMarkdown(target) && !originals.has(target)) continue;
          if (added.has(target) || coveredByAncestor(target) || originals.get(target)?.last === target.nodeValue) continue;
          textNode(target);
        } else if (record.type === 'attributes') {
          if (added.has(target) || coveredByAncestor(target)) continue;
          const name = record.attributeName;
          if (name && !localizedAttributes.includes(name)) {
            if (scannedAttrTargets.has(target)) continue;
            if (name === 'href' && target.tagName !== 'A') continue;
            scannedAttrTargets.add(target);
            scan(target);
            continue;
          }
          if (name && attrs.get(target)?.[name]?.last === target.getAttribute(name)) continue;
          attributes(target);
        }
      }
      if (removedAny) pruneDisconnected(false);
    });

    function ensureObserving(want) {
      if (want && !disposed && !observing) {
        observer.observe(document, observerOpts);
        observing = true;
      } else if (!want && observing) {
        observer.disconnect();
        observing = false;
      }
    }

    function restoreAllTracked() {
      for (const [node, v] of originals) {
        if (node.isConnected && node.nodeValue === v.last) node.nodeValue = v.original;
      }
      for (const [elNode, rec] of attrs) {
        for (const name of localizedAttributes) {
          const attr = 'data-agy-original-' + name;
          const saved = rec?.[name];
          if (elNode.hasAttribute?.(attr)) {
            if (!saved || elNode.getAttribute(name) === saved.last) elNode.setAttribute(name, saved?.original ?? elNode.getAttribute(attr));
            elNode.removeAttribute(attr);
          }
        }
      }
      originals.clear();
      attrs.clear();
      translatedSubtrees = new WeakSet();
    }

    function originalText(target) {
      if (!target || target.nodeType === 8) return '';
      if (target.nodeType === 3) {
        const entry = originals.get(target);
        return entry && target.nodeValue === entry.last ? entry.original : String(target.nodeValue || '');
      }
      const children = target.childNodes;
      if (children && typeof children.length === 'number' && children.length > 0) {
        let out = '';
        for (let i = 0; i < children.length; i++) out += originalText(children[i]);
        return out;
      }
      return String(target.textContent || '');
    }

    function rescan() {
      if (disposed) return;
      translationCache.clear();
      if (!enabled || hasExternalChineseLocalizer()) {
        ensureObserving(false);
        if (originals.size || attrs.size) restoreAllTracked();
        return;
      }
      scan(document.body || document);
      ensureObserving(true);
    }

    function setEnabled(next) {
      const want = Boolean(next);
      if (disposed) return;
      enabled = want;
      rescan();
    }

    function dispose() {
      disposed = true;
      enabled = false;
      ensureObserving(false);
      restoreAllTracked();
      translationCache.clear();
      if (globalThis.__aglgI18n?.dispose === dispose) {
        delete globalThis.__aglgI18n;
      }
    }

    globalThis.__aglgI18n = {
      setEnabled,
      rescan,
      dispose,
      originalText,
      get enabled() { return enabled; }
    };
  })();
  /* === AGLG_I18N_END === */

  // ---------------------------------------------------------------------------
  // Native Settings Modal Enhancements (Scope Switcher + Sticky Search Topbar)
  // ---------------------------------------------------------------------------
  let settingsSearchQuery = '';
  let settingsSyncTimer = null;

  function cleanupSettingsEnhancements() {
    if (settingsSyncTimer !== null) {
      clearTimeout(settingsSyncTimer);
      settingsSyncTimer = null;
    }
    settingsSearchQuery = '';
    for (const sel of [
      '[data-aglg-root="settings-scope"]',
      '[data-aglg-root="settings-topbar"]',
      '[data-aglg-root="settings-search-jumps"]'
    ]) {
      for (const node of document.querySelectorAll(sel)) node.remove();
    }
    for (const elNode of document.querySelectorAll('.aglg-settings-scroll-host')) {
      elNode.classList.remove('aglg-settings-scroll-host');
    }
    for (const dlg of document.querySelectorAll('[data-aglg-scope], [data-aglg-has-topbar], [data-aglg-native-search]')) {
      delete dlg.dataset.aglgScope;
      delete dlg.dataset.aglgHasTopbar;
      delete dlg.dataset.aglgNativeSearch;
    }
    for (const node of document.querySelectorAll('[data-aglg-settings-scope]')) {
      delete node.dataset.aglgSettingsScope;
    }
    for (const node of document.querySelectorAll('[data-aglg-search-miss]')) {
      delete node.dataset.aglgSearchMiss;
    }
  }

  function findActiveSettingsModal() {
    for (const dlg of document.querySelectorAll('.agy-dialog:not(.aglg-panel), [role="dialog"]:not(.aglg-panel):not(.aglg-popover)')) {
      if (dlg.querySelector('.bg-sidebar') && dlg.querySelector('.max-w-2xl')) {
        return dlg;
      }
    }
    return null;
  }

  function applySettingsSearchFilter(dlg, queryRaw) {
    const q = String(queryRaw || '').trim().toLowerCase();
    settingsSearchQuery = String(queryRaw || '');

    for (const node of dlg.querySelectorAll('[data-aglg-search-miss]')) {
      delete node.dataset.aglgSearchMiss;
    }

    const tabs = Array.from(dlg.querySelectorAll('.max-w-2xl'));
    const activeTab = tabs.find(t => t.offsetParent !== null || t.getBoundingClientRect().width > 0) || tabs[0];
    const titleEl = dlg.querySelector('[data-aglg-settings-bar-title]');
    const activeH2Text = (activeTab?.querySelector('h2')?.textContent || '').trim();
    if (titleEl && activeH2Text) {
      titleEl.textContent = activeH2Text;
    }

    const clearBtn = dlg.querySelector('.aglg-settings-search-clear');
    if (clearBtn) clearBtn.hidden = !q;

    const jumpBar = dlg.querySelector('[data-aglg-root="settings-search-jumps"]');
    if (!q) {
      if (jumpBar) {
        jumpBar.hidden = true;
        jumpBar.replaceChildren();
      }
      return;
    }

    const nodeSearchText = node => {
      const cur = (node?.textContent || '').toLowerCase();
      const orig = typeof globalThis.__aglgI18n?.originalText === 'function'
        ? (globalThis.__aglgI18n.originalText(node) || '').toLowerCase()
        : '';
      return orig && orig !== cur ? `${cur}\n${orig}` : cur;
    };

    if (activeTab) {
      const sections = Array.from(activeTab.querySelectorAll('.space-y-6 > div'));
      for (const sec of sections) {
        const headingEl = sec.querySelector('h3, h4');
        const headingText = nodeSearchText(headingEl).trim();
        if (headingText && headingText.includes(q)) continue;

        const rows = Array.from(sec.querySelectorAll('.py-2.px-3'));
        const gridBoxes = rows.length ? [] : Array.from(sec.querySelectorAll('.grid > *'));
        const targets = rows.length ? rows : gridBoxes;

        if (targets.length > 0) {
          let anyMatch = false;
          for (const row of targets) {
            if (nodeSearchText(row).includes(q)) {
              anyMatch = true;
            } else {
              row.dataset.aglgSearchMiss = '1';
            }
          }
          if (!anyMatch) {
            sec.dataset.aglgSearchMiss = '1';
          }
        } else if (!nodeSearchText(sec).includes(q)) {
          sec.dataset.aglgSearchMiss = '1';
        }
      }
    }

    if (!jumpBar) return;
    const otherMatches = [];
    for (const tab of tabs) {
      if (tab === activeTab) continue;
      const h2El = tab.querySelector('h2');
      const h2 = (h2El?.textContent || '').trim();
      if (!h2) continue;
      if (nodeSearchText(tab).includes(q)) {
        const h2Orig = typeof globalThis.__aglgI18n?.originalText === 'function'
          ? (globalThis.__aglgI18n.originalText(h2El) || '').trim()
          : '';
        otherMatches.push({ label: h2, orig: h2Orig });
      }
    }

    jumpBar.replaceChildren();
    if (!otherMatches.length) {
      jumpBar.hidden = true;
      return;
    }

    jumpBar.hidden = false;
    jumpBar.append(el('span', { className: 'aglg-settings-jump-label' }, '其他分类匹配：'));
    const leftSide = dlg.querySelector('.bg-sidebar');
    const leftBtns = leftSide ? Array.from(leftSide.querySelectorAll('button, a')).filter(b => !b.closest('[data-aglg-root]')) : [];

    for (const item of otherMatches.slice(0, 6)) {
      const lowerH2 = item.label.toLowerCase();
      const lowerH2Orig = item.orig.toLowerCase();
      const targetBtn = leftBtns.find(b => {
        const bt = (b.textContent || '').trim().toLowerCase();
        const btOrig = typeof globalThis.__aglgI18n?.originalText === 'function'
          ? (globalThis.__aglgI18n.originalText(b) || '').trim().toLowerCase()
          : '';
        const matchText = (cand, h2Val) => cand && h2Val && (cand === h2Val || h2Val.startsWith(cand) || cand.startsWith(h2Val));
        return matchText(bt, lowerH2) || matchText(btOrig, lowerH2Orig) || matchText(bt, lowerH2Orig) || matchText(btOrig, lowerH2);
      });
      if (!targetBtn) continue;
      jumpBar.append(
        el('button', {
          type: 'button',
          className: 'aglg-toggle-pill',
          onClick: () => {
            const parentGroup = targetBtn.closest('[data-aglg-settings-scope]');
            if (parentGroup?.dataset?.aglgSettingsScope && dlg.dataset.aglgScope !== 'all') {
              const targetScope = parentGroup.dataset.aglgSettingsScope;
              if (dlg.dataset.aglgScope !== targetScope) {
                dlg.dataset.aglgScope = targetScope;
                syncScopeButtons(dlg);
              }
            }
            targetBtn.click();
            scheduleSettingsSync(dlg);
          }
        }, item.label)
      );
    }
    if (jumpBar.children.length <= 1) {
      jumpBar.hidden = true;
    }
  }

  function syncScopeButtons(dlg) {
    const scope = dlg.dataset.aglgScope || 'global';
    const bar = dlg.querySelector('[data-aglg-root="settings-scope"]');
    if (!bar) return;
    for (const btn of bar.querySelectorAll('[data-aglg-scope-opt]')) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-aglg-scope-opt') === scope ? 'true' : 'false');
    }
  }

  function scheduleSettingsSync(dlg) {
    if (settingsSyncTimer !== null) clearTimeout(settingsSyncTimer);
    settingsSyncTimer = setTimeout(() => {
      settingsSyncTimer = null;
      if (!state.disposed && dlg?.isConnected) {
        applySettingsSearchFilter(dlg, settingsSearchQuery);
      }
    }, 50);
  }

  function mountSettingsEnhancements() {
    if (state.disposed || !state.settings.enabled || !state.settings.layoutRefinementEnabled) {
      cleanupSettingsEnhancements();
      return;
    }

    const dlg = findActiveSettingsModal();
    if (!dlg) return;

    const leftSide = dlg.querySelector('.bg-sidebar');
    const leftScroll = leftSide?.querySelector('.overflow-y-auto') || leftSide?.firstElementChild;
    if (leftSide && leftScroll) {
      let currentGroup = '';
      for (const block of Array.from(leftScroll.children)) {
        if (block.hasAttribute('data-aglg-root')) continue;
        const headingEl = block.querySelector('h1, h2');
        if (headingEl) {
          const heading = (headingEl.textContent || '').trim();
          const headingOrig = typeof globalThis.__aglgI18n?.originalText === 'function'
            ? (globalThis.__aglgI18n.originalText(headingEl) || '').trim()
            : '';
          if (/^(Settings|设置)$/i.test(heading) || /^Settings$/i.test(headingOrig)) currentGroup = 'global';
          else if (/^(Projects|Not in Project|项目|未关联项目)$/i.test(heading) || /^(Projects|Not in Project)$/i.test(headingOrig)) currentGroup = 'projects';
          else currentGroup = '';
          if (currentGroup) block.dataset.aglgSettingsScope = currentGroup;
        } else if (
          currentGroup
          && !block.classList.contains('flex-1')
          && !/Give Feedback|提供反馈/i.test(block.textContent || '')
        ) {
          block.dataset.aglgSettingsScope = currentGroup;
        }
      }

      if (!dlg.dataset.aglgScope) {
        const activeBtn = leftScroll.querySelector('button[aria-current], button[data-active="true"], button[class*="bg-background"], button[class*="bg-sidebar-accent"]');
        const activeScope = activeBtn?.closest?.('[data-aglg-settings-scope]')?.dataset?.aglgSettingsScope;
        dlg.dataset.aglgScope = activeScope || 'global';
      }

      if (!leftSide.querySelector(':scope > [data-aglg-root="settings-scope"]')) {
        const scopeBar = el('div', {
          className: 'aglg-settings-scope',
          'data-aglg-root': 'settings-scope'
        },
          el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': '设置作用域' },
            ...[
              { id: 'global', label: '全局' },
              { id: 'projects', label: '项目' },
              { id: 'all', label: '全部' }
            ].map(opt =>
              el('button', {
                type: 'button',
                className: 'aglg-theme-seg-btn',
                'data-aglg-scope-opt': opt.id,
                'aria-pressed': (dlg.dataset.aglgScope || 'global') === opt.id ? 'true' : 'false',
                onClick: () => {
                  dlg.dataset.aglgScope = opt.id;
                  syncScopeButtons(dlg);
                  if (opt.id !== 'all') {
                    const visibleBtns = Array.from(leftScroll.querySelectorAll(`[data-aglg-settings-scope="${opt.id}"] button, [data-aglg-settings-scope="${opt.id}"] a`));
                    const hasActiveVisible = visibleBtns.some(b =>
                      b.getAttribute('aria-current') === 'page'
                      || b.getAttribute('data-active') === 'true'
                      || /\bbg-background\b|\bbg-sidebar-accent\b/.test(String(b.className || ''))
                    );
                    if (!hasActiveVisible && visibleBtns[0]) {
                      visibleBtns[0].click();
                    }
                  }
                  scheduleSettingsSync(dlg);
                }
              }, opt.label)
            )
          )
        );
        leftSide.prepend(scopeBar);
      } else {
        syncScopeButtons(dlg);
      }
    }

    const hasNativeSearch = Boolean(leftSide?.querySelector('input:not(.aglg-settings-search)'));
    dlg.dataset.aglgNativeSearch = hasNativeSearch ? '1' : '0';
    if (hasNativeSearch && settingsSearchQuery) {
      settingsSearchQuery = '';
      const injectedInput = dlg.querySelector('.aglg-settings-search');
      if (injectedInput) injectedInput.value = '';
    }

    const firstTabRoot = dlg.querySelector('.max-w-2xl');
    const rightHost = firstTabRoot?.closest('.flex.flex-col.min-h-0.flex-grow')
      || firstTabRoot?.closest('[class*="flex-grow"][class*="flex-col"]');

    if (rightHost) {
      for (const child of Array.from(rightHost.children)) {
        if (!child.hasAttribute('data-aglg-root') && child.querySelector('.max-w-2xl')) {
          child.classList.add('aglg-settings-scroll-host');
        }
      }

      if (!rightHost.querySelector(':scope > [data-aglg-root="settings-topbar"]')) {
        const searchInput = el('input', {
          type: 'search',
          className: 'aglg-settings-search',
          placeholder: '筛选设置项…',
          'aria-label': '筛选设置项',
          value: settingsSearchQuery,
          onInput: e => applySettingsSearchFilter(dlg, e.target.value),
          onKeydown: e => {
            if (e.key === 'Escape' && e.target.value) {
              e.stopPropagation();
              e.target.value = '';
              applySettingsSearchFilter(dlg, '');
            }
          }
        });

        const clearBtn = el('button', {
          type: 'button',
          className: 'aglg-settings-search-clear',
          'aria-label': '清除筛选',
          hidden: !settingsSearchQuery,
          onClick: () => {
            searchInput.value = '';
            applySettingsSearchFilter(dlg, '');
            searchInput.focus();
          }
        }, '×');

        const searchWrap = el('div', { className: 'aglg-settings-search-wrap', hidden: hasNativeSearch }, searchInput, clearBtn);

        const topbar = el('div', {
          className: 'aglg-settings-topbar',
          'data-aglg-root': 'settings-topbar'
        },
          el('span', { className: 'aglg-settings-bar-title', 'data-aglg-settings-bar-title': '' }, 'Settings'),
          searchWrap
        );

        const jumpBar = el('div', {
          className: 'aglg-settings-jump-bar',
          'data-aglg-root': 'settings-search-jumps',
          hidden: true
        });

        rightHost.prepend(jumpBar);
        rightHost.prepend(topbar);
      } else {
        const searchWrap = rightHost.querySelector(':scope > [data-aglg-root="settings-topbar"] .aglg-settings-search-wrap');
        if (searchWrap) searchWrap.hidden = hasNativeSearch;
      }
      dlg.dataset.aglgHasTopbar = '1';
      applySettingsSearchFilter(dlg, settingsSearchQuery);
    }

    if (!dlg.dataset.aglgBoundClick) {
      dlg.dataset.aglgBoundClick = '1';
      dlg.addEventListener('click', e => {
        if (e.target?.closest?.('.bg-sidebar button, .bg-sidebar a') && !e.target?.closest?.('[data-aglg-root]')) {
          scheduleSettingsSync(dlg);
        }
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Lifecycle, Observers & Event Listeners
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // Smooth Glowing Caret for Composer Input
  // ---------------------------------------------------------------------------
  const caretEntries = new Map(); // inputEl -> entry
  const COMPOSER_INPUT_SELECTOR = 'div[aria-label="Message input"][contenteditable="true"], div[data-agy-original-aria-label="Message input"][contenteditable="true"]';

  function measureCaret(input, entry) {
    if (
      state.disposed
      || !state.settings.enabled
      || !state.settings.glassThemeEnabled
      || orbReduced
      || document.activeElement !== input
    ) {
      return null;
    }

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    if (!entry.composing && !sel.isCollapsed) return null;
    const anchor = sel.anchorNode;
    if (!anchor || !input.contains(anchor)) return null;

    const inputRect = input.getBoundingClientRect();
    if (!(inputRect.width > 0 && inputRect.height > 0)) return null;

    let rect = null;
    try {
      const range = sel.getRangeAt(0).cloneRange();
      if (entry.composing && !range.collapsed) {
        range.collapse(false);
      }
      const rects = range.getClientRects();
      for (const r of rects) {
        if (r && r.height > 0) {
          rect = { left: r.left, top: r.top, height: r.height };
          break;
        }
      }

      if (!rect) {
        const sc = range.startContainer;
        const so = range.startOffset;
        if (sc.nodeType === 3 && so > 0) {
          const prevRange = document.createRange();
          prevRange.setStart(sc, so - 1);
          prevRange.setEnd(sc, so);
          const prevRects = prevRange.getClientRects();
          const last = prevRects[prevRects.length - 1] || prevRange.getBoundingClientRect();
          if (last && last.height > 0) {
            rect = { left: last.right, top: last.top, height: last.height };
          }
        } else if (sc.nodeType === 1) {
          const targetChild = sc.childNodes[so] || sc.childNodes[so - 1] || sc;
          if (targetChild && targetChild.nodeType === 1) {
            const cr = targetChild.getBoundingClientRect();
            const isEmptyBlock = targetChild.tagName === 'P' && (!targetChild.textContent || targetChild.textContent === '\n');
            if (cr && cr.height > 0) {
              if (targetChild.tagName === 'BR' || isEmptyBlock || so === 0) {
                const padL = parseFloat(getComputedStyle(targetChild).paddingLeft) || 0;
                rect = { left: cr.left + padL, top: cr.top, height: cr.height };
              } else {
                rect = { left: cr.right, top: cr.top, height: cr.height };
              }
            }
          }
        }
      }
    } catch {}

    const cs = getComputedStyle(input);
    const padLeft = parseFloat(cs.paddingLeft) || 8;
    const padTop = parseFloat(cs.paddingTop) || 8;
    const lineH = parseFloat(cs.lineHeight) || 24;

    if (!rect || !(rect.height > 0)) {
      rect = {
        left: inputRect.left + padLeft,
        top: inputRect.top + padTop,
        height: lineH
      };
    }

    const midY = rect.top + rect.height / 2;
    if (midY < inputRect.top + 2 || midY > inputRect.bottom - 2) {
      return null;
    }

    const hostRect = entry.hostEl.getBoundingClientRect();
    const caretHeight = Math.max(16, Math.min(22, Math.round(rect.height * 0.86 || lineH * 0.82)));
    const x = Math.round((rect.left - hostRect.left) * 10) / 10;
    const y = Math.round((rect.top - hostRect.top + Math.max(0, (rect.height - caretHeight) / 2)) * 10) / 10;
    return { x, y, height: caretHeight };
  }

  function hideSmoothCaret(input, entry) {
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    if (entry.visible) {
      entry.visible = false;
      entry.caretEl.dataset.visible = '0';
      delete entry.caretEl.dataset.idle;
      delete entry.caretEl.dataset.moving;
      delete entry.caretEl.dataset.snap;
    }
    delete input.dataset.aglgCaretActive;
  }

  function updateSmoothCaret(input) {
    const entry = caretEntries.get(input);
    if (!entry) return;
    if (!input.isConnected) {
      entry.cleanup?.();
      caretEntries.delete(input);
      return;
    }

    const pos = measureCaret(input, entry);
    if (!pos) {
      hideSmoothCaret(input, entry);
      return;
    }

    input.dataset.aglgCaretActive = '1';
    const { caretEl } = entry;
    const moved = !entry.visible || Math.abs(pos.x - entry.lastX) > 0.4 || Math.abs(pos.y - entry.lastY) > 0.4;

    if (!entry.visible) {
      caretEl.dataset.snap = '1';
      caretEl.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
      caretEl.style.height = `${pos.height}px`;
      caretEl.dataset.visible = '1';
      void caretEl.offsetWidth;
      delete caretEl.dataset.snap;
    } else if (moved) {
      caretEl.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
      caretEl.style.height = `${pos.height}px`;
    }

    entry.visible = true;
    entry.lastX = pos.x;
    entry.lastY = pos.y;

    if (moved) {
      caretEl.dataset.moving = '1';
      delete caretEl.dataset.idle;
      if (entry.idleTimer) clearTimeout(entry.idleTimer);
      entry.idleTimer = setTimeout(() => {
        entry.idleTimer = null;
        if (!state.disposed && entry.visible) {
          delete caretEl.dataset.moving;
          caretEl.dataset.idle = '1';
        }
      }, 460);
    } else if (!caretEl.dataset.idle && !caretEl.dataset.moving) {
      caretEl.dataset.idle = '1';
    }
  }

  function scheduleSmoothCaret(input) {
    const entry = caretEntries.get(input);
    if (!entry || entry.rafId) return;
    entry.rafId = requestAnimationFrame(() => {
      entry.rafId = 0;
      if (!state.disposed) updateSmoothCaret(input);
    });
  }

  function mountSmoothCarets() {
    for (const [input, entry] of [...caretEntries.entries()]) {
      if (!input.isConnected) {
        entry.cleanup?.();
        caretEntries.delete(input);
      }
    }

    if (!state.settings.enabled || !state.settings.glassThemeEnabled || orbReduced) {
      for (const [input, entry] of caretEntries.entries()) hideSmoothCaret(input, entry);
      return;
    }

    for (const input of document.querySelectorAll(COMPOSER_INPUT_SELECTOR)) {
      if (caretEntries.has(input)) continue;
      const hostEl = input.parentElement;
      if (!hostEl) continue;
      if (getComputedStyle(hostEl).position === 'static') {
        hostEl.style.position = 'relative';
      }

      const caretEl = el('div', {
        className: 'aglg-smooth-caret',
        'data-aglg-root': 'caret',
        'aria-hidden': 'true',
        'data-visible': '0'
      });
      hostEl.append(caretEl);

      const entry = {
        caretEl,
        hostEl,
        composing: false,
        visible: false,
        lastX: 0,
        lastY: 0,
        idleTimer: null,
        rafId: 0,
        cleanup: null
      };

      const onRefresh = () => scheduleSmoothCaret(input);
      const onBlur = () => hideSmoothCaret(input, entry);
      const onCompStart = () => {
        entry.composing = true;
        scheduleSmoothCaret(input);
      };
      const onCompUpdate = () => {
        entry.composing = true;
        scheduleSmoothCaret(input);
      };
      const onCompEnd = () => {
        entry.composing = false;
        scheduleSmoothCaret(input);
      };

      input.addEventListener('focus', onRefresh);
      input.addEventListener('blur', onBlur);
      input.addEventListener('beforeinput', onRefresh);
      input.addEventListener('input', onRefresh);
      input.addEventListener('keydown', onRefresh);
      input.addEventListener('keyup', onRefresh);
      input.addEventListener('mouseup', onRefresh);
      input.addEventListener('scroll', onRefresh, { passive: true });
      input.addEventListener('compositionstart', onCompStart);
      input.addEventListener('compositionupdate', onCompUpdate);
      input.addEventListener('compositionend', onCompEnd);

      entry.cleanup = () => {
        if (entry.idleTimer) {
          clearTimeout(entry.idleTimer);
          entry.idleTimer = null;
        }
        if (entry.rafId) {
          cancelAnimationFrame(entry.rafId);
          entry.rafId = 0;
        }
        input.removeEventListener('focus', onRefresh);
        input.removeEventListener('blur', onBlur);
        input.removeEventListener('beforeinput', onRefresh);
        input.removeEventListener('input', onRefresh);
        input.removeEventListener('keydown', onRefresh);
        input.removeEventListener('keyup', onRefresh);
        input.removeEventListener('mouseup', onRefresh);
        input.removeEventListener('scroll', onRefresh);
        input.removeEventListener('compositionstart', onCompStart);
        input.removeEventListener('compositionupdate', onCompUpdate);
        input.removeEventListener('compositionend', onCompEnd);
        delete input.dataset.aglgCaretActive;
        caretEl.remove();
      };

      caretEntries.set(input, entry);
      if (document.activeElement === input) scheduleSmoothCaret(input);
    }
  }

  const onCaretSelectionChange = () => {
    const active = document.activeElement;
    if (active && caretEntries.has(active)) {
      scheduleSmoothCaret(active);
    }
  };
  document.addEventListener('selectionchange', onCaretSelectionChange);
  cleanupFns.push(() => document.removeEventListener('selectionchange', onCaretSelectionChange));

  function runMount() {
    state.mountTimer = null;
    if (state.disposed) return;
    mountComposerCapsules();
    mountSidebarEntry();
    mountSidebarScrollState();
    mountSmoothScroller();
    refreshActiveResponseExitSnapshots();
    scanVisibleQueueCards();
    refreshTrackedQueuedItemRects();
    mountThinkingOrbs();
    mountSmoothCarets();
    mountSettingsEnhancements();
    mountAttachmentClickability();
    mountSidePanelFilePreviews();

    const activeGroup = document.querySelector('[data-aglg-root="composer"]');
    const convId = activeGroup?.dataset?.convId || '';
    const curPath = location.pathname;
    if (convId !== state.lastObservedConvId || curPath !== state.lastTrackedConvUrl) {
      state.convSettledAt = performance.now();
      state.lastTrackedConvUrl = curPath;
      state.trackedQueuedItems = [];
      state.lastInteractedQueueCard = null;
    }
    const mainBody = document.querySelector('[data-main-content-body="true"]');
    const stepCount = mainBody ? mainBody.querySelectorAll('[data-testid]').length : -1;
    if (convId !== state.lastObservedConvId || stepCount !== state.lastObservedStepCount) {
      state.lastObservedConvId = convId;
      state.lastObservedStepCount = stepCount;
      scheduleTelemetryRefresh(1100);
    }
  }

  function scheduleMount() {
    if (state.disposed || state.mountTimer !== null) return;
    state.mountTimer = setTimeout(runMount, 250);
  }

  function captureSendActionFromEventTarget(target, { isPointerDown = false } = {}) {
    if (!target || !state.settings.enabled || isReducedMotion()) return;
    const targetEl = target.nodeType === 1 ? target : target.parentElement;
    if (!targetEl || targetEl.closest?.('[data-aglg-root]')) return;

    const btn = targetEl.closest?.('button, [role="button"]');
    if (btn && !btn.closest?.('[role="menu"], [role="listbox"], .surface-composer-card')) {
      const queueCard = findQueueCardForButton(btn);
      if (queueCard) {
        const snap = snapshotQueueCard(queueCard);
        if (snap) state.lastInteractedQueueCard = snap;
        state.lastQueueActionTs = performance.now();
        if (classifySendTrigger(btn) === 'immediate' || !isQueueDestructiveOrEditButton(btn)) {
          capturePendingFromQueueCard(queueCard, 'immediate', snap);
        }
        return;
      }
    }

    if (isPointerDown) return;

    const menuBtn = targetEl.closest?.('[role="menu"] [role="menuitem"], [role="listbox"] [role="option"], [data-testid*="menu"] button');
    if (menuBtn) {
      const mode = classifySendTrigger(menuBtn, { inMenu: true });
      if (mode === 'immediate') {
        const prevLen = state.pendingSends.length;
        capturePendingSend(resolveActiveComposer(), 'immediate');
        if (state.pendingSends.length === prevLen) {
          const now = performance.now();
          const fallbackItem = (state.lastInteractedQueueCard && (now - state.lastInteractedQueueCard.ts) < 10_000)
            ? state.lastInteractedQueueCard
            : state.trackedQueuedItems[0];
          if (fallbackItem) {
            capturePendingFromQueueCard(fallbackItem.el?.isConnected ? fallbackItem.el : null, 'immediate', fallbackItem);
          }
        }
      } else if (mode) {
        capturePendingSend(resolveActiveComposer(), mode);
      }
      return;
    }

    const composerBtn = targetEl.closest?.('.surface-composer button, .surface-composer [role="button"]');
    if (composerBtn) {
      const mode = classifySendTrigger(composerBtn, { inComposer: true });
      if (mode) {
        capturePendingSend(composerBtn.closest('.surface-composer'), mode);
      }
      return;
    }

    if (btn && classifySendTrigger(btn) === 'immediate') {
      capturePendingSend(resolveActiveComposer(), 'immediate');
    }
  }

  const onDocPointerDown = e => {
    if (e.button === 0) {
      captureSendActionFromEventTarget(e.target, { isPointerDown: true });
    }
  };
  document.addEventListener('pointerdown', onDocPointerDown, true);
  cleanupFns.push(() => document.removeEventListener('pointerdown', onDocPointerDown, true));

  const onDocClick = e => {
    if (state.activeFileMenu && !state.activeFileMenu.el.contains(e.target)) {
      const sinceOpen = performance.now() - (state.activeFileMenu.openedAt || 0);
      if (sinceOpen > 180 && !e.ctrlKey) {
        closeFileMenu();
      }
    }
    if (state.activePopover && !state.activePopover.el.contains(e.target) && !state.activePopover.anchorEl.contains(e.target)) {
      closePopover();
    }
    if (state.activeDropdown && !state.activeDropdown.menuEl.contains(e.target) && !state.activeDropdown.triggerEl.contains(e.target)) {
      closeDropdown();
    }
    if (state.dashboardOpen) {
      const navClick = e.target?.closest?.('div.bg-sidebar a, div.bg-sidebar button, [data-sidebar="sidebar"] a, [data-sidebar="sidebar"] button');
      if (navClick && !navClick.closest?.('[data-aglg-root="sidebar-nav"]')) {
        closeDashboard();
      }
    }
    if (
      state.settings.enabled
      && e.button === 0
      && !e.metaKey
      && !e.ctrlKey
      && !e.shiftKey
      && !e.altKey
      && !e.target?.closest?.('[data-aglg-root="file-menu"], [data-aglg-root="office-preview"], [data-aglg-root="fallback-drawer"]')
    ) {
      const fileTarget = resolveFileTarget(e.target);
      if (fileTarget && fileTarget.uri) {
        state.lastClickedFile = { uri: fileTarget.uri, ts: Date.now() };
        const isHostInteractive = fileTarget.el.matches?.('[role="button"], button, [role="treeitem"], [data-tab-id], [data-testid="user-message-document-chip"]');
        if (isHostInteractive) {
          closeFallbackDrawer();
        } else {
          e.preventDefault();
          e.stopPropagation();
          openFileInRightPanel(fileTarget, { openSearch: false });
        }
      }
    }
    captureSendActionFromEventTarget(e.target, { isPointerDown: false });
    if (e.target?.closest?.('button[data-testid="project-header"]')) {
      setTimeout(() => {
        if (!state.disposed) {
          mountThinkingOrbs();
          void refreshRunningProjects();
        }
      }, 80);
    }
  };
  document.addEventListener('click', onDocClick, true);
  cleanupFns.push(() => document.removeEventListener('click', onDocClick, true));

  const onFocusIn = e => {
    const editable = e.target?.closest?.('.surface-composer [contenteditable="true"], .surface-composer textarea');
    if (editable) {
      state.lastFocusedComposer = editable.closest('.surface-composer');
    }
  };
  document.addEventListener('focusin', onFocusIn, true);
  cleanupFns.push(() => document.removeEventListener('focusin', onFocusIn, true));

  const onDocContextMenu = e => {
    if (!state.settings.enabled) return;
    const targetEl = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (targetEl?.closest?.('[data-aglg-root="file-menu"]')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const fileTarget = resolveFileTarget(targetEl);
    if (!fileTarget) {
      closeFileMenu();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    openFileContextMenu(fileTarget, e.clientX, e.clientY);
  };
  document.addEventListener('contextmenu', onDocContextMenu, true);
  cleanupFns.push(() => document.removeEventListener('contextmenu', onDocContextMenu, true));

  const onKeyDown = e => {
    if (e.key === 'Escape') {
      if (state.activeFileMenu) closeFileMenu();
      else if (state.activeDropdown) closeDropdown();
      else if (state.activePopover) closePopover();
      else if (state.activeFallbackDrawer) closeFallbackDrawer();
      else if (state.dashboardOpen) closeDashboard();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      const editable = e.target?.closest?.('.surface-composer [contenteditable="true"], .surface-composer textarea');
      if (editable) {
        const composerEl = editable.closest('.surface-composer');
        state.lastFocusedComposer = composerEl;
        capturePendingSend(composerEl, (e.metaKey || e.ctrlKey || e.altKey) ? 'immediate' : 'send');
      }
    } else if ((e.key === 'Enter' || e.key === ' ') && e.target?.closest?.('button[data-testid="project-header"]')) {
      setTimeout(() => {
        if (!state.disposed) {
          mountThinkingOrbs();
          void refreshRunningProjects();
        }
      }, 80);
    }
  };
  document.addEventListener('keydown', onKeyDown, true);
  cleanupFns.push(() => document.removeEventListener('keydown', onKeyDown, true));

  const onResize = () => {
    closeFileMenu(true);
    closeDropdown(true);
    if (state.activePopover) positionPopover(state.activePopover.el, state.activePopover.anchorEl);
    if (state.dashboardOpen) syncSidebarOffset();
    refreshTrackedQueuedItemRects();
    const active = document.activeElement;
    if (active && caretEntries.has(active)) scheduleSmoothCaret(active);
  };
  window.addEventListener('resize', onResize);
  cleanupFns.push(() => window.removeEventListener('resize', onResize));

  function clearStaleFlyingAttrs() {
    for (const node of document.querySelectorAll('[data-aglg-flying]')) {
      delete node.dataset.aglgFlying;
    }
    for (const node of document.querySelectorAll('[data-aglg-flying-step]')) {
      delete node.dataset.aglgFlyingStep;
    }
  }

  function matchPendingForBubble(bubble, isLastBubble) {
    const list = state.pendingSends;
    if (!list.length || !bubble) return null;
    const bubbleSnippet = normalizeFlightText(bubble.textContent || '');
    const bubbleHasAtt = Boolean(bubble.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const snippet = p.textSnippet || '';
      if (snippet && bubbleSnippet) {
        if (snippet.length === 1) {
          if (bubbleSnippet === snippet) {
            list.splice(i, 1);
            return p;
          }
        } else {
          const prefix = snippet.slice(0, Math.min(28, snippet.length));
          const bubblePrefix = bubbleSnippet.slice(0, Math.min(28, bubbleSnippet.length));
          if (bubbleSnippet.includes(prefix) || snippet.includes(bubblePrefix)) {
            list.splice(i, 1);
            return p;
          }
        }
      }
    }

    if (!bubbleSnippet && bubbleHasAtt) {
      const idx = list.findIndex(p => !p.textSnippet && p.hasAttachment);
      if (idx >= 0) return list.splice(idx, 1)[0];
    }

    if (isLastBubble && list.length === 1) {
      const only = list[0];
      if (!only.textSnippet || !bubbleSnippet || bubbleSnippet.includes(only.textSnippet.slice(0, 12))) {
        list.shift();
        return only;
      }
    }
    return null;
  }

  function matchTrackedQueueItemForBubble(bubble) {
    const items = state.trackedQueuedItems;
    if (!items.length || !bubble) return null;
    const bubbleSnippet = normalizeFlightText(bubble.textContent || '');
    const bubbleHasAtt = Boolean(bubble.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const snippet = item?.textSnippet || '';
      let matched = false;
      if (snippet && bubbleSnippet) {
        if (snippet.length === 1) {
          matched = bubbleSnippet === snippet;
        } else {
          const prefix = snippet.slice(0, Math.min(28, snippet.length));
          const bubblePrefix = bubbleSnippet.slice(0, Math.min(28, bubbleSnippet.length));
          matched = bubbleSnippet.includes(prefix) || snippet.includes(bubblePrefix);
        }
      } else if (!bubbleSnippet && bubbleHasAtt && !snippet && item.hasAttachment) {
        matched = true;
      }
      if (!matched) continue;
      items.splice(i, 1);
      const liveRect = item.el?.isConnected ? item.el.getBoundingClientRect() : null;
      const cardRect = (liveRect && liveRect.width > 0 && liveRect.height > 0) ? liveRect : item.lastRect;
      if (!cardRect || cardRect.width <= 0 || cardRect.height <= 0) return null;
      const textRect = item.el?.isConnected ? measureCardTextRect(item.el) : (item.lastTextRect || cardRect);
      const now = performance.now();
      return {
        ts: now,
        expiresAt: now + 15000,
        mode: 'dequeue',
        sourceKind: 'queue-card',
        sourceCardEl: item.el || null,
        composerRect: cardRect,
        inputRect: cardRect,
        textRect,
        fontStyle: item.fontStyle || null,
        textSnippet: snippet,
        hasAttachment: Boolean(item.hasAttachment)
      };
    }
    return null;
  }

  function matchInteractedQueueCardForBubble(bubble) {
    const item = state.lastInteractedQueueCard;
    if (!item || !bubble) return null;
    if ((performance.now() - item.ts) > 15_000) {
      state.lastInteractedQueueCard = null;
      return null;
    }
    const bubbleSnippet = normalizeFlightText(bubble.textContent || '');
    const bubbleHasAtt = Boolean(bubble.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    const snippet = item.textSnippet || '';
    let matched = false;
    if (snippet && bubbleSnippet) {
      if (snippet.length === 1) matched = bubbleSnippet === snippet;
      else {
        const prefix = snippet.slice(0, Math.min(28, snippet.length));
        const bubblePrefix = bubbleSnippet.slice(0, Math.min(28, bubbleSnippet.length));
        matched = bubbleSnippet.includes(prefix) || snippet.includes(bubblePrefix);
      }
    } else if (!bubbleSnippet && bubbleHasAtt && !snippet && item.hasAttachment) {
      matched = true;
    }
    if (!matched) return null;
    state.lastInteractedQueueCard = null;
    const cardRect = item.lastRect;
    if (!cardRect || cardRect.width <= 0 || cardRect.height <= 0) return null;
    return {
      ts: performance.now(),
      expiresAt: performance.now() + 15000,
      mode: 'immediate',
      sourceKind: 'queue-card',
      sourceCardEl: item.el || null,
      composerRect: cardRect,
      inputRect: cardRect,
      textRect: item.lastTextRect || cardRect,
      fontStyle: item.fontStyle || null,
      textSnippet: snippet,
      hasAttachment: Boolean(item.hasAttachment)
    };
  }

  const observer = new MutationObserver(records => {
    if (state.disposed) return;
    let needDialogSync = false;
    let needOrbsSync = false;
    let needScheduleMount = false;
    const nowPerf = performance.now();
    if (document.querySelector('[data-testid="input-cancel-button"], .agy-stop-button')) {
      smoothStream.lastGeneratingTs = nowPerf;
    }
    state.pendingSends = state.pendingSends.filter(p => p && nowPerf < p.expiresAt);
    if (!state.pendingSends.length && !state.activeSendFlight) {
      clearStaleFlyingAttrs();
    }
    const addedUserBubbles = [];
    const addedNonBubbleNodes = [];
    let hasRemovedNodes = false;
    let hasAddedElements = false;
    const orbWatchSelector = '[data-testid="step-plan"], [data-testid="step-plan-item"], [data-testid="idle-status-text"], [data-testid="idle-status-browser-globe"], [data-testid="idle-status-browser-favicon"], [data-testid="browser-subagent-step"], [data-testid="browser-subagent-thinking"], [data-testid="computer-subagent-step"], [data-testid="status-loading-spinner"], .animate-shimmer-text';
    let needFilePreviewSync = false;
    const responseMarkdownRecords = [];
    const agentResponseRecords = [];
    const isNonPluginNode = n => n?.nodeType === 1 && !n.hasAttribute?.('data-aglg-root') && !n.closest?.('[data-aglg-root]');
    for (const rec of records) {
      if (rec.type === 'attributes') {
        if (rec.attributeName === 'class' && isInsideResponseMarkdown(rec.target)) continue;
        if (rec.attributeName === 'data-status') {
          needOrbsSync = true;
          needScheduleMount = true;
        } else if (rec.attributeName === 'class') {
          const target = rec.target;
          if (target?.nodeType === 1
            && !target.closest?.('[data-aglg-root], .aglg-shell')
            && (target.classList?.contains('animate-shimmer-text') || target.previousElementSibling?.dataset?.aglgRoot === 'orb-chat')) {
            needOrbsSync = true;
          }
        }
        continue;
      }
      if (rec.type === 'childList' && isInsideResponseMarkdown(rec.target)) {
        responseMarkdownRecords.push(rec);
        continue;
      }
      if (rec.type === 'childList' && !rec.target?.closest?.('[data-aglg-root]')) {
        const touchesAgentResponse = (
          isInsideAgentResponse(rec.target)
          || Array.from(rec.addedNodes || []).some(n => isNonPluginNode(n) && (n.matches?.(AGENT_RESPONSE_SELECTOR) || n.querySelector?.(AGENT_RESPONSE_SELECTOR)))
        );
        if (touchesAgentResponse) {
          const hasHostNodeMutation = Array.from(rec.addedNodes || []).some(isNonPluginNode)
            || Array.from(rec.removedNodes || []).some(isNonPluginNode);
          if (hasHostNodeMutation) {
            agentResponseRecords.push(rec);
          }
        }
      }
      needScheduleMount = true;
      if (rec.removedNodes?.length) hasRemovedNodes = true;
      if (rec.target?.nodeType === 1 && rec.target.closest?.('[data-side-panel-body="true"]') && !rec.target.closest?.('[data-aglg-root]')) {
        needFilePreviewSync = true;
      }
      let pushedRecordForMarkdown = false;
      for (const node of rec.addedNodes || []) {
        if (node.nodeType !== 1 || node.closest?.('[data-aglg-root]')) continue;
        hasAddedElements = true;
        if (!pushedRecordForMarkdown && (node.matches?.(RESPONSE_MD_SELECTOR) || node.querySelector?.(RESPONSE_MD_SELECTOR))) {
          responseMarkdownRecords.push(rec);
          pushedRecordForMarkdown = true;
        }
        if (node.matches?.('.agy-dialog, [role="dialog"]') || node.querySelector?.('.agy-dialog, [role="dialog"]')) {
          needDialogSync = true;
        }
        if (node.matches?.(orbWatchSelector) || node.querySelector?.(orbWatchSelector)) {
          needOrbsSync = true;
        }
        if (node.matches?.('[data-testid="binary-file-no-preview"], [data-testid="artifact-no-preview"]') || node.querySelector?.('[data-testid="binary-file-no-preview"], [data-testid="artifact-no-preview"]')) {
          needFilePreviewSync = true;
        }
        let matchedBubble = false;
        if (node.matches?.('[data-testid="user-message-bubble"]')) {
          addedUserBubbles.push(node);
          matchedBubble = true;
        } else if (node.querySelectorAll) {
          const innerBubbles = node.querySelectorAll('[data-testid="user-message-bubble"]');
          if (innerBubbles.length) {
            for (const bubble of innerBubbles) addedUserBubbles.push(bubble);
            matchedBubble = true;
          }
        }
        if (!matchedBubble && state.pendingSends.some(p => p.sourceKind === 'composer')) {
          addedNonBubbleNodes.push(node);
        }
      }
    }

    if (hasAddedElements && state.activeSendFlight?.syncExternalFooters) {
      state.activeSendFlight.syncExternalFooters();
    }

    if ((hasRemovedNodes || addedUserBubbles.length > 0) && state.trackedQueuedItems.length > 0) {
      refreshTrackedQueuedItemRects();
    }

    if (addedUserBubbles.length > 0 && addedUserBubbles.length <= 2) {
      const allBubbles = document.querySelectorAll('[data-testid="user-message-bubble"]');
      const lastGlobalBubble = allBubbles[allBubbles.length - 1];
      for (const candidate of addedUserBubbles) {
        let pending = matchPendingForBubble(candidate, candidate === lastGlobalBubble)
          || matchTrackedQueueItemForBubble(candidate)
          || matchInteractedQueueCardForBubble(candidate);
        if (
          !pending
          && addedUserBubbles.length === 1
          && candidate === lastGlobalBubble
          && state.settings.enabled
          && !isReducedMotion()
          && (nowPerf - state.convSettledAt) > 1200
          && location.pathname === state.lastTrackedConvUrl
          && ((nowPerf - smoothStream.lastGeneratingTs) < 12_000 || (nowPerf - state.lastQueueActionTs) < 12_000)
        ) {
          pending = buildSyntheticQueueOriginPending(candidate);
        }
        if (pending) {
          state.activeSendFlight?.finish?.(false);
          state.activeSendFlight = null;
          clearStaleFlyingAttrs();
          animateSentMessageBubble(candidate, pending);
        }
      }
    }

    if (addedNonBubbleNodes.length > 0 && state.pendingSends.some(p => p.sourceKind === 'composer')) {
      for (let i = 0; i < state.pendingSends.length; i++) {
        const pending = state.pendingSends[i];
        if (pending.sourceKind !== 'composer') continue;
        const cardEl = findQueuedCardCandidate(addedNonBubbleNodes, pending);
        if (!cardEl) continue;
        state.pendingSends.splice(i, 1);
        i -= 1;
        const cardRect = cardEl.getBoundingClientRect();
        state.trackedQueuedItems.push({
          el: cardEl,
          textSnippet: pending.textSnippet || extractCardMessageText(cardEl),
          hasAttachment: pending.hasAttachment,
          fontStyle: pending.fontStyle,
          lastRect: cardRect,
          lastTextRect: measureCardTextRect(cardEl),
          ts: nowPerf
        });
        while (state.trackedQueuedItems.length > 12) state.trackedQueuedItems.shift();
        state.activeSendFlight?.finish?.(false);
        state.activeSendFlight = null;
        clearStaleFlyingAttrs();
        animateMessageFlight(cardEl, pending, { isBubble: false });
        requestAnimationFrame(() => {
          if (!state.disposed) refreshTrackedQueuedItemRects();
        });
        setTimeout(() => {
          if (!state.disposed) refreshTrackedQueuedItemRects();
        }, 220);
      }
    }
    if (responseMarkdownRecords.length > 0) handleResponseMarkdownMutations(responseMarkdownRecords);
    if (agentResponseRecords.length > 0) handleAgentResponseMutations(agentResponseRecords);
    if (needDialogSync) mountSettingsEnhancements();
    if (needOrbsSync) mountThinkingOrbs();
    if (needFilePreviewSync) mountSidePanelFilePreviews();
    if (needScheduleMount || needDialogSync || needOrbsSync) scheduleMount();
  });
  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-status', 'class']
    });
  }
  cleanupFns.push(() => observer.disconnect());

  const classObserver = new MutationObserver(() => {
    if (state.settings.themeMode === 'auto') {
      document.documentElement.dataset.aglgColorMode = resolveColorMode();
      syncThemeQuickButton();
      refreshAllOrbThemes();
    }
  });
  classObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  if (document.body) classObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  cleanupFns.push(() => classObserver.disconnect());

  const pollTimer = setInterval(() => {
    if (state.disposed || document.hidden) return;
    scanVisibleQueueCards();
    refreshTrackedQueuedItemRects();
    const activeGroup = document.querySelector('[data-aglg-root="composer"]');
    const convId = activeGroup?.dataset?.convId || '';
    const liveExec = readLiveExecutionStatus(convId);
    const key = liveExec?.convId || convId || '__latest__';
    const prevRunning = Boolean(state.lastRunningByConv.get(key));
    const isRunning = Boolean(liveExec?.running);
    if (isRunning !== prevRunning) {
      state.lastRunningByConv.set(key, isRunning);
    }
    const turnJustFinished = prevRunning && !isRunning;
    const now = Date.now();
    if (turnJustFinished) {
      void refreshActiveTelemetry(true);
    } else if (now - state.lastTelemetryFetchMs >= (isRunning ? 2000 : 6000)) {
      void refreshActiveTelemetry(false);
    }
    void refreshRunningProjects();
  }, 2000);
  cleanupFns.push(() => clearInterval(pollTimer));

  globalThis.__aglgDispose = () => {
    state.disposed = true;
    if (state.mountTimer !== null) {
      clearTimeout(state.mountTimer);
      state.mountTimer = null;
    }
    if (state.telemetryTimer !== null) {
      clearTimeout(state.telemetryTimer);
      state.telemetryTimer = null;
    }
    if (orbRaf) {
      cancelAnimationFrame(orbRaf);
      orbRaf = 0;
    }
    orbIo?.disconnect?.();
    orbInstances.clear();
    for (const entry of caretEntries.values()) {
      entry.cleanup?.();
    }
    caretEntries.clear();
    for (const host of document.querySelectorAll('[data-aglg-orb-replaced]')) {
      delete host.dataset.aglgOrbReplaced;
    }
    for (const host of document.querySelectorAll('[data-aglg-orb-hidden]')) {
      delete host.dataset.aglgOrbHidden;
    }
    for (const host of document.querySelectorAll('[data-aglg-step-orb]')) {
      delete host.dataset.aglgStepOrb;
    }
    for (const host of document.querySelectorAll('[data-aglg-project-running]')) {
      delete host.dataset.aglgProjectRunning;
    }
    sidebarResizeObserver?.disconnect();
    sidebarResizeObserver = null;
    observedSidebarEl = null;
    sidebarScrollCleanup?.();
    sidebarScrollCleanup = null;
    observedSidebarScroller = null;
    disposeSmoothStreaming();
    for (const scroller of document.querySelectorAll('[data-aglg-scrolled]')) {
      delete scroller.dataset.aglgScrolled;
    }
    state.pendingSends = [];
    state.trackedQueuedItems = [];
    state.lastInteractedQueueCard = null;
    state.lastQueueActionTs = 0;
    state.lastFocusedComposer = null;
    state.activeSendFlight?.finish?.(false);
    state.activeSendFlight = null;
    clearStaleFlyingAttrs();
    closeFileMenu(true);
    closeFallbackDrawer(true);
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    state.toastEl?.remove();
    state.toastEl = null;
    for (const node of document.querySelectorAll('[data-aglg-preview-replaced]')) {
      delete node.dataset.aglgPreviewReplaced;
    }
    for (const node of document.querySelectorAll('[data-aglg-file-clickable]')) {
      delete node.dataset.aglgFileClickable;
    }
    closePopover(true);
    closeDashboard(true);
    cleanupSettingsEnhancements();
    globalThis.__aglgI18n?.dispose?.();
    for (const node of document.querySelectorAll('[data-aglg-bound-click]')) {
      delete node.dataset.aglgBoundClick;
    }
    for (const fn of cleanupFns) {
      try { fn(); } catch {}
    }
    for (const entry of state.pendingRpc.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Disposed'));
    }
    state.pendingRpc.clear();
    document.getElementById(STYLE_ID)?.remove();
    document.getElementById(WIDGET_STYLE_ID)?.remove();
    delete document.documentElement.dataset.aglgGlass;
    delete document.documentElement.dataset.aglgLayout;
    delete document.documentElement.dataset.aglgSmoothStream;
    delete document.documentElement.dataset.aglgColorMode;
    delete document.documentElement.dataset.aglgDashboard;
    delete document.documentElement.dataset.aglgOrbsChat;
    delete document.documentElement.dataset.aglgOrbsSidebar;
    document.documentElement.style.removeProperty('--aglg-glass-scale');
    for (const node of document.querySelectorAll('[data-aglg-root]')) node.remove();
    delete globalThis.__aglgApplyCss;
    delete globalThis.__aglgApplySettings;
    delete globalThis.__aglgApplyRunningProjects;
    delete globalThis.__aglgResolve;
    delete globalThis.__aglgDispose;
  };

  // ---------------------------------------------------------------------------
  // File Link Preview (Single Click -> Side Panel) & Context Menu (Right Click)
  // ---------------------------------------------------------------------------
  const OFFICE_PREVIEW_EXTS = new Set(['.docx', '.doc', '.xlsx', '.xls', '.pptx', '.ppt', '.rtf', '.odt']);
  const POSIX_FS_ROOT_RE = /^\/(?:Users|home|var|tmp|private|Volumes|opt|etc|usr|mnt|srv|root|Applications)\//;

  function encodePathSegments(segments) {
    return segments.map(seg => encodeURIComponent(seg)).join('/');
  }

  function normalizeLocalFileUri(raw) {
    if (typeof raw !== 'string') return '';
    let input = raw.trim();
    if (!input) return '';

    if (/^file:/i.test(input)) {
      let normalized = input;
      if (/^file:\/{1,2}(?:[a-zA-Z]:|[a-zA-Z]%3A)/i.test(normalized)) {
        normalized = normalized.replace(/^file:\/{1,2}/i, 'file:///');
      } else if (/^file:[^/]/i.test(normalized)) {
        normalized = normalized.replace(/^file:/i, 'file:///');
      }
      try {
        const parsed = new URL(normalized);
        if (parsed.protocol === 'file:') {
          parsed.hash = '';
          parsed.search = '';
          return parsed.href;
        }
      } catch {
        return normalized.split('#')[0].split('?')[0];
      }
      return '';
    }

    if (/^[a-z][a-z0-9+.-]*:/i.test(input) && !/^[a-zA-Z]:[\\/]/.test(input)) {
      return '';
    }

    const stripped = input.split('#')[0].split('?')[0];

    // Windows UNC path: \\server\share\dir\file
    if (/^\\\\[^\\]+\\[^\\]+/.test(stripped)) {
      const parts = stripped.replace(/^\\+/, '').split(/[\\/]+/).filter(Boolean);
      if (parts.length >= 2) {
        const [host, ...rest] = parts;
        return `file://${host}/${encodePathSegments(rest)}`;
      }
      return '';
    }

    // Windows drive path: C:\dir\file or C:/dir/file
    if (/^[a-zA-Z]:[\\/]/.test(stripped)) {
      const slashPath = stripped.replace(/\\/g, '/');
      const drive = slashPath.slice(0, 2).toUpperCase();
      const rest = slashPath.slice(3).split('/').filter(Boolean);
      return `file:///${drive}/${encodePathSegments(rest)}`;
    }

    // POSIX absolute local filesystem path (exclude app routes like /c/... or /settings)
    if (POSIX_FS_ROOT_RE.test(stripped)) {
      const rest = stripped.replace(/^\/+/, '').split('/').filter(Boolean);
      return `file:///${encodePathSegments(rest)}`;
    }

    return '';
  }

  function isLocalFileUri(uri) {
    return Boolean(normalizeLocalFileUri(uri));
  }

  function decodeFileUriToPath(uri) {
    const normalized = normalizeLocalFileUri(uri);
    if (!normalized) return '';
    const isWin = detectOsPlatform() === 'windows';
    try {
      const u = new URL(normalized);
      if (u.protocol !== 'file:') return '';
      if (u.hostname && u.hostname !== 'localhost') {
        const uncRest = decodeURIComponent(u.pathname).replace(/^\/+/, '');
        return isWin
          ? `\\\\${u.hostname}\\${uncRest.replace(/\//g, '\\')}`
          : `//${u.hostname}/${uncRest}`;
      }
      let p = decodeURIComponent(u.pathname);
      if (/^\/[a-zA-Z]:/.test(p)) {
        p = p.slice(1);
        return isWin ? p.replace(/\//g, '\\') : p;
      }
      return p;
    } catch {
      let clean = normalized.replace(/^file:\/\//i, '').split('#')[0].split('?')[0];
      try {
        clean = decodeURIComponent(clean);
      } catch {}
      if (/^\/[a-zA-Z]:/.test(clean)) {
        clean = clean.slice(1);
        return isWin ? clean.replace(/\//g, '\\') : clean;
      }
      return clean;
    }
  }

  function getFileExt(uriOrPath) {
    const clean = String(uriOrPath || '').split('#')[0].split('?')[0];
    const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
    const base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
    const dot = base.lastIndexOf('.');
    return dot > 0 ? base.slice(dot).toLowerCase() : '';
  }

  function getFileBaseName(uriOrPath) {
    const clean = decodeFileUriToPath(uriOrPath) || String(uriOrPath || '').split('#')[0].split('?')[0];
    const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
    return lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  }

  function fmtFileSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function detectOsPlatform() {
    const ua = (navigator.userAgent || '').toLowerCase();
    if (ua.includes('mac')) return 'macos';
    if (ua.includes('win')) return 'windows';
    return 'linux';
  }

  function getRevealMenuLabel() {
    const os = detectOsPlatform();
    if (os === 'macos') return '在访达中显示';
    if (os === 'windows') return '在文件资源管理器中显示';
    return '在文件管理器中显示';
  }

  const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico', '.avif']);

  function isImageUri(uriOrPath) {
    return IMAGE_EXTS.has(getFileExt(uriOrPath));
  }

  function showToast(message, isError = false) {
    if (state.disposed) return;
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    if (state.toastEl) {
      dismissAnimatedEl(state.toastEl, { immediate: true });
      state.toastEl = null;
    }
    const toast = el('div', {
      className: `aglg-toast${isError ? ' is-error' : ''}`,
      'data-aglg-root': 'toast',
      role: 'status'
    }, message);
    document.body.append(toast);
    state.toastEl = toast;
    state.toastTimer = setTimeout(() => {
      state.toastTimer = null;
      dismissAnimatedEl(toast, {
        durationMs: 150,
        onDone: () => {
          if (state.toastEl === toast) state.toastEl = null;
        }
      });
    }, 2400);
  }

  async function writeClipboardText(text) {
    const val = String(text ?? '');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(val);
        return true;
      }
    } catch {}
    const ta = document.createElement('textarea');
    ta.value = val;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '-9999px';
    document.body.append(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    ta.remove();
    return ok;
  }

  function extractFiberUriFromProps(props) {
    if (!props || typeof props !== 'object') return { uri: '', isDirectory: false };
    const candidates = [
      { raw: props.originalFilePath, isDir: false },
      { raw: props.media?.uri, isDir: false },
      { raw: props.fileUri, isDir: Boolean(props.isDirectory) },
      { raw: props.entry?.uri, isDir: props.entry?.fileType === 2 || Boolean(props.entry?.isDirectory) },
      { raw: props.item?.uri, isDir: props.item?.fileType === 2 || Boolean(props.item?.isDirectory) },
      { raw: props.node?.uri, isDir: props.node?.fileType === 2 || Boolean(props.node?.isDirectory) },
      { raw: props.mediaItem?.uri, isDir: false },
      { raw: props.file?.uri, isDir: Boolean(props.file?.isDirectory) },
      { raw: props.artifact?.uri, isDir: false },
      { raw: props.uri, isDir: Boolean(props.isDirectory) },
      { raw: props['data-uri'], isDir: false },
      { raw: props.href, isDir: false },
      { raw: props.filePath, isDir: Boolean(props.isDirectory) },
      { raw: props.fsPath, isDir: Boolean(props.isDirectory) },
      { raw: props.path, isDir: Boolean(props.isDirectory) }
    ];
    for (const c of candidates) {
      if (typeof c.raw !== 'string') continue;
      const uri = normalizeLocalFileUri(c.raw);
      if (uri) return { uri, isDirectory: c.isDir };
    }
    return { uri: '', isDirectory: false };
  }

  function readFiberFileInfo(domEl) {
    if (!domEl) return null;
    try {
      const fiberKey = Object.keys(domEl).find(k => k.startsWith('__reactFiber$'));
      if (!fiberKey) return null;
      let node = domEl[fiberKey];
      let foundUri = '';
      let foundIsDir = false;
      let foundOpenFn = null;
      for (let depth = 0; node && depth < 16; depth += 1, node = node.return) {
        const props = node.memoizedProps;
        if (!props || typeof props !== 'object') continue;
        if (!foundUri) {
          const extracted = extractFiberUriFromProps(props);
          if (extracted.uri) {
            foundUri = extracted.uri;
            foundIsDir = extracted.isDirectory;
          }
        }
        if (!foundOpenFn) {
          if (typeof props.openFile === 'function') foundOpenFn = props.openFile;
          else if (typeof props.openUri === 'function') foundOpenFn = props.openUri;
        }
        if (foundUri && foundOpenFn) break;
      }
      if (!foundUri) return null;
      return { uri: foundUri, isDirectory: foundIsDir, openFileFn: foundOpenFn };
    } catch {
      return null;
    }
  }

  function readTreeItemFileInfo(treeEl) {
    if (!treeEl) return null;
    const direct = readFiberFileInfo(treeEl);
    if (direct?.uri) return direct;
    try {
      const iconEl = treeEl.querySelector?.('[data-testid="file-tree-node-icon"]');
      if (!iconEl) return null;
      const fiberKey = Object.keys(iconEl).find(k => k.startsWith('__reactFiber$'));
      if (!fiberKey) return null;
      for (let node = iconEl[fiberKey]?.child, depth = 0; node && depth < 6; node = node.child, depth += 1) {
        const extracted = extractFiberUriFromProps(node.memoizedProps);
        if (extracted.uri) {
          return { uri: extracted.uri, isDirectory: extracted.isDirectory, openFileFn: null };
        }
      }
    } catch {}
    return null;
  }

  function decodeTabIdToFileUri(tabId) {
    if (typeof tabId !== 'string' || !tabId.startsWith('file__')) return '';
    let raw = tabId.slice(6).trim();
    for (let i = 0; i < 2 && raw && !/^(?:file:|\/|\\|[a-zA-Z]:)/.test(raw); i += 1) {
      if (!/%[0-9a-fA-F]{2}/.test(raw)) break;
      try {
        const decoded = decodeURIComponent(raw);
        if (decoded === raw) break;
        raw = decoded;
      } catch {
        break;
      }
    }
    return normalizeLocalFileUri(raw);
  }

  function resolveFileTarget(node) {
    const targetEl = node?.nodeType === 1 ? node : node?.parentElement;
    if (!targetEl || targetEl.nodeType !== 1) return null;
    if (targetEl.closest('[data-aglg-root="file-menu"], [data-aglg-root="composer"], [data-aglg-root="dashboard"], [data-aglg-root="sidebar-nav"], [data-aglg-root="popover"], [data-aglg-root="dropdown"], [role="menu"], .surface-composer')) {
      return null;
    }

    const previewOwner = targetEl.closest('[data-aglg-root="office-preview"], [data-aglg-root="fallback-drawer"]');
    if (previewOwner) {
      const imgEl = targetEl.closest('img');
      if (imgEl) {
        const previewUri = previewOwner.dataset?.aglgUri || state.activeFallbackDrawer?.uri || '';
        const imgSrc = imgEl.currentSrc || imgEl.getAttribute('src') || '';
        return { el: imgEl, uri: previewUri, imgSrc, isImage: true, isDirectory: false, openFileFn: null };
      }
      return null;
    }

    const uriEl = targetEl.closest('[data-uri]');
    if (uriEl) {
      const uri = normalizeLocalFileUri(uriEl.getAttribute('data-uri') || '');
      if (uri) {
        const fiberInfo = readFiberFileInfo(uriEl);
        return { el: uriEl, uri, imgSrc: '', isImage: isImageUri(uri), isDirectory: Boolean(fiberInfo?.isDirectory), openFileFn: fiberInfo?.openFileFn || null };
      }
    }

    const linkEl = targetEl.closest('a[href]');
    if (linkEl) {
      const uri = normalizeLocalFileUri(linkEl.getAttribute('href') || '');
      if (uri) {
        const fiberInfo = readFiberFileInfo(linkEl);
        return { el: linkEl, uri, imgSrc: '', isImage: isImageUri(uri), isDirectory: Boolean(fiberInfo?.isDirectory), openFileFn: fiberInfo?.openFileFn || null };
      }
    }

    const treeEl = targetEl.closest('[role="treeitem"]');
    if (treeEl) {
      const treeInfo = readTreeItemFileInfo(treeEl);
      if (treeInfo?.uri) {
        return { el: treeEl, uri: treeInfo.uri, imgSrc: '', isImage: isImageUri(treeInfo.uri), isDirectory: Boolean(treeInfo.isDirectory), openFileFn: treeInfo.openFileFn || null };
      }
    }

    const tabEl = targetEl.closest('[data-tab-id^="file__"]');
    if (tabEl) {
      const uri = decodeTabIdToFileUri(tabEl.getAttribute('data-tab-id') || '');
      if (uri) {
        const fiberInfo = readFiberFileInfo(tabEl);
        return { el: tabEl, uri, imgSrc: '', isImage: isImageUri(uri), isDirectory: false, openFileFn: fiberInfo?.openFileFn || null };
      }
    }

    const mediaBtn = targetEl.closest('[data-testid="user-message-media-scroll"] button');
    const directImg = targetEl.closest('img');
    const mediaImg = directImg || mediaBtn?.querySelector?.('img') || null;
    if (mediaImg && !mediaImg.closest('.aglg-orb-stage, [data-aglg-root="orb-chat"], [data-aglg-root="orb-sidebar"], [data-aglg-root="orb-step"]')) {
      const imgSrc = mediaImg.currentSrc || mediaImg.getAttribute('src') || '';
      const fiberInfo = readFiberFileInfo(mediaBtn || mediaImg);
      const localUri = fiberInfo?.uri || (imgSrc ? normalizeLocalFileUri(imgSrc) : '');
      const isVideoThumb = mediaImg.dataset?.testid === 'user-message-video-preview';
      if (localUri || (imgSrc && !isVideoThumb)) {
        return {
          el: mediaBtn || mediaImg,
          uri: localUri || '',
          imgSrc: isVideoThumb ? '' : imgSrc,
          isImage: !isVideoThumb,
          isDirectory: false,
          openFileFn: fiberInfo?.openFileFn || null
        };
      }
    }

    const chipEl = targetEl.closest('[data-testid="user-message-document-chip"], [data-testid="user-message-bubble"] [data-no-scroll-jump]');
    if (chipEl) {
      const fiberInfo = readFiberFileInfo(chipEl);
      if (fiberInfo?.uri) {
        return { el: chipEl, uri: fiberInfo.uri, imgSrc: '', isImage: isImageUri(fiberInfo.uri), isDirectory: Boolean(fiberInfo.isDirectory), openFileFn: fiberInfo.openFileFn };
      }
    }

    const pathAttrEl = targetEl.closest('[data-file-path], [data-path]');
    if (pathAttrEl) {
      const rawPath = pathAttrEl.getAttribute('data-file-path') || pathAttrEl.getAttribute('data-path') || '';
      const uri = normalizeLocalFileUri(rawPath);
      if (uri) {
        const fiberInfo = readFiberFileInfo(pathAttrEl);
        return { el: pathAttrEl, uri, imgSrc: '', isImage: isImageUri(uri), isDirectory: Boolean(fiberInfo?.isDirectory), openFileFn: fiberInfo?.openFileFn || null };
      }
    }

    if (targetEl.closest('[data-testid="agent-response"], [data-testid="user-input-step"], [data-side-panel-body="true"], .files-changed-header')) {
      const candidateEl = targetEl.closest('button, [role="button"], [data-no-scroll-jump], [data-testid*="file"], [data-testid*="artifact"], [data-testid*="document"], [data-testid*="attachment"]');
      if (candidateEl) {
        const fiberInfo = readFiberFileInfo(candidateEl);
        if (fiberInfo?.uri) {
          return { el: candidateEl, uri: fiberInfo.uri, imgSrc: '', isImage: isImageUri(fiberInfo.uri), isDirectory: Boolean(fiberInfo.isDirectory), openFileFn: fiberInfo.openFileFn };
        }
      }
    }

    return null;
  }

  function mountAttachmentClickability() {
    if (!state.settings.enabled) return;
    for (const chip of document.querySelectorAll('[data-testid="user-message-bubble"] [data-no-scroll-jump]:not(button)')) {
      if (chip.dataset.aglgFileClickable === '1') continue;
      const info = readFiberFileInfo(chip);
      if (info?.uri) {
        chip.dataset.aglgFileClickable = '1';
      }
    }
  }

  function triggerHostSidePanelSearch() {
    const sideBody = document.querySelector('[data-side-panel-body="true"]');
    const sideHeader = sideBody?.parentElement;
    const moreBtn = sideHeader?.querySelector?.('[data-testid="more-actions-overflow"]');
    if (moreBtn) {
      moreBtn.click();
      setTimeout(() => {
        const items = document.querySelectorAll('[role="menu"] [role="menuitem"]');
        for (const item of items) {
          const txt = (item.textContent || '').trim();
          if (txt === 'Search' || txt === '搜索') {
            item.click();
            return;
          }
        }
      }, 60);
      return;
    }
    const target = sideBody?.querySelector('[tabindex], input, pre, div') || document.body;
    const isMac = detectOsPlatform() === 'macos';
    target.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'f',
      code: 'KeyF',
      metaKey: isMac,
      ctrlKey: !isMac,
      bubbles: true,
      cancelable: true
    }));
  }

  function openFileInRightPanel(fileTarget, { openSearch = false } = {}) {
    if (!fileTarget?.uri) return;
    if (openSearch) {
      state.pendingSearchForUri = { uri: fileTarget.uri, ts: Date.now() };
    }
    state.lastClickedFile = { uri: fileTarget.uri, ts: Date.now() };

    const isHostInteractive = fileTarget.el?.matches?.('[role="button"], button, [role="treeitem"], [data-tab-id], [data-testid="user-message-document-chip"]');
    if (isHostInteractive) {
      closeFallbackDrawer();
      fileTarget.el.click();
    } else if (typeof fileTarget.openFileFn === 'function') {
      closeFallbackDrawer();
      try {
        fileTarget.openFileFn(fileTarget.uri);
      } catch {
        openFallbackSidePreview(fileTarget.uri, { openSearch });
        return;
      }
    } else {
      openFallbackSidePreview(fileTarget.uri, { openSearch });
      return;
    }

    if (openSearch) {
      setTimeout(() => {
        if (state.disposed) return;
        const officePreview = document.querySelector('[data-aglg-root="office-preview"]');
        if (officePreview) {
          officePreview.__aglgOpenSearch?.();
          return;
        }
        const sideBody = document.querySelector('[data-side-panel-body="true"]');
        if (sideBody && sideBody.offsetParent !== null) {
          triggerHostSidePanelSearch();
        } else {
          openFallbackSidePreview(fileTarget.uri, { openSearch: true });
        }
      }, 280);
    }
  }

  // ---------------------------------------------------------------------------
  // Shared Document Content & Search Renderer
  // ---------------------------------------------------------------------------
  function buildDocumentViewer(uri, { showClose = false, onClose = null, autoOpenSearch = false } = {}) {
    const root = el('div', { className: 'aglg-doc-viewer' });
    let searchOpen = Boolean(autoOpenSearch);
    let searchQuery = '';
    let searchHits = [];
    let currentHitIdx = -1;
    let currentData = null;
    let activeSheetIdx = 0;

    const badgeEl = el('span', { className: 'aglg-doc-badge' }, (getFileExt(uri).slice(1) || 'FILE').toUpperCase());
    const titleEl = el('span', { className: 'aglg-doc-title', title: decodeFileUriToPath(uri) }, getFileBaseName(uri));
    const metaEl = el('span', { className: 'aglg-doc-meta' }, '');

    const searchInput = el('input', {
      type: 'search',
      className: 'aglg-doc-search-input',
      placeholder: '在当前文件中搜索…',
      'aria-label': '在当前文件中搜索'
    });
    const searchCountEl = el('span', { className: 'aglg-doc-search-count' }, '0 / 0');
    const searchBar = el(
      'div',
      { className: 'aglg-doc-searchbar', hidden: !searchOpen },
      searchInput,
      searchCountEl,
      el('button', {
        type: 'button',
        className: 'aglg-doc-icon-btn',
        title: '上一个 (Shift+Enter)',
        onClick: () => jumpHit(-1)
      }, '↑'),
      el('button', {
        type: 'button',
        className: 'aglg-doc-icon-btn',
        title: '下一个 (Enter)',
        onClick: () => jumpHit(1)
      }, '↓'),
      el('button', {
        type: 'button',
        className: 'aglg-doc-icon-btn',
        title: '关闭搜索 (Esc)',
        onClick: () => toggleSearch(false)
      }, '✕')
    );

    const bodyEl = el('div', { className: 'aglg-doc-body' });

    const osPlatform = detectOsPlatform();
    const searchBtn = el('button', {
      type: 'button',
      className: 'aglg-doc-action-btn',
      title: osPlatform === 'macos' ? '搜索文件内容 (⌘F)' : '搜索文件内容 (Ctrl+F)',
      onClick: () => toggleSearch(!searchOpen)
    }, '搜索');

    const downloadBtn = el('button', {
      type: 'button',
      className: 'aglg-doc-action-btn',
      title: '下载文件',
      onClick: () => void runDownloadAction(uri)
    }, '下载');

    const revealBtn = el('button', {
      type: 'button',
      className: 'aglg-doc-action-btn',
      title: getRevealMenuLabel(),
      onClick: () => void runRevealAction(uri)
    }, osPlatform === 'macos' ? '访达' : osPlatform === 'windows' ? '资源管理器' : '目录');

    const refreshBtn = el('button', {
      type: 'button',
      className: 'aglg-doc-action-btn',
      title: '刷新预览',
      onClick: () => void loadPreview()
    }, '刷新');

    const toolbarChildren = [
      el('div', { className: 'aglg-doc-title-wrap' }, badgeEl, titleEl, metaEl),
      el(
        'div',
        { className: 'aglg-doc-actions' },
        searchBtn,
        downloadBtn,
        revealBtn,
        refreshBtn,
        showClose
          ? el('button', {
              type: 'button',
              className: 'aglg-doc-action-btn',
              title: '关闭预览',
              onClick: () => onClose?.()
            }, '✕')
          : null
      )
    ];

    const toolbar = el('div', { className: 'aglg-doc-toolbar' }, ...toolbarChildren);
    root.append(toolbar, searchBar, bodyEl);

    function appendHighlightedText(parent, text) {
      const str = String(text ?? '');
      const q = searchQuery.trim();
      if (!q) {
        parent.append(document.createTextNode(str));
        return;
      }
      const lowerStr = str.toLowerCase();
      const lowerQ = q.toLowerCase();
      let pos = 0;
      while (pos < str.length) {
        const idx = lowerStr.indexOf(lowerQ, pos);
        if (idx < 0) {
          parent.append(document.createTextNode(str.slice(pos)));
          break;
        }
        if (idx > pos) {
          parent.append(document.createTextNode(str.slice(pos, idx)));
        }
        const mark = el('mark', { className: 'aglg-search-hit' }, str.slice(idx, idx + q.length));
        searchHits.push(mark);
        parent.append(mark);
        pos = idx + q.length;
      }
    }

    function renderRuns(parent, runs) {
      for (const r of runs || []) {
        const cls = ['aglg-run'];
        if (r.bold) cls.push('is-bold');
        if (r.italic) cls.push('is-italic');
        if (r.underline) cls.push('is-underline');
        if (r.strike) cls.push('is-strike');
        const style = r.color ? { color: r.color } : undefined;
        let span;
        if (r.href) {
          span = el('a', {
            className: `${cls.join(' ')} aglg-doc-link`,
            href: r.href,
            target: '_blank',
            rel: 'noopener noreferrer',
            style
          });
        } else {
          span = el('span', { className: cls.join(' '), style });
        }
        appendHighlightedText(span, r.text);
        parent.append(span);
      }
    }

    function syncSearchCount() {
      if (!searchQuery.trim()) {
        searchCountEl.textContent = '0 / 0';
        return;
      }
      if (!searchHits.length) {
        searchCountEl.textContent = '0 / 0';
        return;
      }
      searchCountEl.textContent = `${currentHitIdx + 1} / ${searchHits.length}`;
    }

    function jumpHit(delta) {
      if (!searchHits.length) return;
      if (currentHitIdx >= 0 && searchHits[currentHitIdx]) {
        searchHits[currentHitIdx].classList.remove('is-current');
      }
      currentHitIdx = (currentHitIdx + delta + searchHits.length) % searchHits.length;
      const target = searchHits[currentHitIdx];
      target.classList.add('is-current');
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      syncSearchCount();
    }

    function toggleSearch(open) {
      searchOpen = open;
      searchBar.hidden = !open;
      searchBtn.classList.toggle('is-active', open);
      if (open) {
        requestAnimationFrame(() => {
          searchInput.focus();
          searchInput.select();
        });
      } else if (searchQuery) {
        searchQuery = '';
        searchInput.value = '';
        renderBody();
      }
    }

    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      renderBody();
    });

    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        jumpHit(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        toggleSearch(false);
      }
    });

    root.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        e.stopPropagation();
        toggleSearch(true);
      }
    });

    function renderDocx(data) {
      const sheet = el('div', { className: 'aglg-docx-paper' });
      let orderedCounter = 0;
      for (const blk of data.blocks || []) {
        if (blk.type === 'hr') {
          orderedCounter = 0;
          sheet.append(el('hr', { className: 'aglg-docx-hr' }));
          continue;
        }
        if (blk.type === 'image') {
          orderedCounter = 0;
          sheet.append(el('figure', { className: 'aglg-docx-figure' },
            el('img', { className: 'aglg-docx-img', src: blk.src, alt: blk.alt || '' })
          ));
          continue;
        }
        if (blk.type === 'heading') {
          orderedCounter = 0;
          const tag = `h${Math.min(6, Math.max(1, Number(blk.level) || 1))}`;
          const hEl = el(tag, {
            className: `aglg-docx-heading level-${blk.level || 1}`,
            style: blk.align ? { textAlign: blk.align } : undefined
          });
          renderRuns(hEl, blk.runs);
          sheet.append(hEl);
          continue;
        }
        if (blk.type === 'paragraph') {
          const pEl = el('p', {
            className: `aglg-docx-p${blk.listLevel !== undefined ? ' is-list' : ''}`,
            style: {
              ...(blk.align ? { textAlign: blk.align } : {}),
              ...(blk.listLevel !== undefined ? { paddingLeft: `${16 + blk.listLevel * 18}px` } : {})
            }
          });
          if (blk.listLevel !== undefined) {
            if (blk.listType === 'ordered') {
              orderedCounter += 1;
              pEl.append(el('span', { className: 'aglg-docx-bullet' }, `${orderedCounter}.`));
            } else {
              orderedCounter = 0;
              pEl.append(el('span', { className: 'aglg-docx-bullet' }, '•'));
            }
          } else {
            orderedCounter = 0;
          }
          renderRuns(pEl, blk.runs);
          sheet.append(pEl);
          continue;
        }
        if (blk.type === 'table') {
          orderedCounter = 0;
          const tbl = el('table', { className: 'aglg-docx-table' });
          const tbody = el('tbody');
          for (const row of blk.rows || []) {
            const tr = el('tr');
            for (const cell of row.cells || []) {
              const td = el(cell.isHeader ? 'th' : 'td', {
                colSpan: cell.colSpan > 1 ? cell.colSpan : undefined
              });
              renderRuns(td, cell.runs);
              tr.append(td);
            }
            tbody.append(tr);
          }
          tbl.append(tbody);
          sheet.append(el('div', { className: 'aglg-docx-table-wrap' }, tbl));
        }
      }
      if (!data.blocks?.length) {
        sheet.append(el('div', { className: 'aglg-doc-empty' }, '该文档内容为空'));
      }
      return sheet;
    }

    function renderXlsx(data) {
      const sheets = data.sheets || [];
      if (!sheets.length) {
        return el('div', { className: 'aglg-doc-empty' }, '工作簿中未检测到工作表');
      }
      if (activeSheetIdx >= sheets.length) activeSheetIdx = 0;
      const activeSheet = sheets[activeSheetIdx];

      const tabsBar = el('div', { className: 'aglg-xlsx-tabs' });
      sheets.forEach((sh, idx) => {
        tabsBar.append(el('button', {
          type: 'button',
          className: `aglg-xlsx-tab${idx === activeSheetIdx ? ' is-active' : ''}`,
          onClick: () => {
            activeSheetIdx = idx;
            renderBody();
          }
        }, sh.name));
      });

      const table = el('table', { className: 'aglg-xlsx-table' });
      const tbody = el('tbody');
      (activeSheet.rows || []).forEach((row, rIdx) => {
        const tr = el('tr');
        row.forEach(val => {
          const cell = el(rIdx === 0 ? 'th' : 'td');
          appendHighlightedText(cell, val);
          tr.append(cell);
        });
        tbody.append(tr);
      });
      table.append(tbody);

      const wrap = el('div', { className: 'aglg-xlsx-wrap' },
        sheets.length > 1 ? tabsBar : null,
        activeSheet.truncated
          ? el('div', { className: 'aglg-doc-banner' }, `当前工作表共 ${activeSheet.totalRows} 行 × ${activeSheet.totalCols} 列，已预览前 500 行 × 50 列`)
          : null,
        el('div', { className: 'aglg-xlsx-scroll' }, table)
      );
      return wrap;
    }

    function renderPptx(data) {
      const wrap = el('div', { className: 'aglg-pptx-deck' });
      const slides = data.slides || [];
      if (!slides.length) {
        wrap.append(el('div', { className: 'aglg-doc-empty' }, '演示文稿中未检测到幻灯片内容'));
        return wrap;
      }
      for (const s of slides) {
        const card = el('section', { className: 'aglg-pptx-slide' },
          el('div', { className: 'aglg-pptx-slide-head' },
            el('span', { className: 'aglg-pptx-num' }, `第 ${s.index} 页`),
            s.title ? el('h3', { className: 'aglg-pptx-title' }, ...(() => {
              const span = el('span');
              appendHighlightedText(span, s.title);
              return [span];
            })()) : null
          )
        );
        for (const p of s.paragraphs || []) {
          const pEl = el('p', { className: 'aglg-pptx-p' });
          appendHighlightedText(pEl, p);
          card.append(pEl);
        }
        for (const tblRows of s.tables || []) {
          const tbl = el('table', { className: 'aglg-docx-table' });
          const tbody = el('tbody');
          tblRows.forEach((row, rIdx) => {
            const tr = el('tr');
            row.forEach(cellText => {
              const td = el(rIdx === 0 ? 'th' : 'td');
              appendHighlightedText(td, cellText);
              tr.append(td);
            });
            tbody.append(tr);
          });
          tbl.append(tbody);
          card.append(el('div', { className: 'aglg-docx-table-wrap' }, tbl));
        }
        for (const img of s.images || []) {
          card.append(el('img', { className: 'aglg-docx-img', src: img.src, alt: img.alt || '' }));
        }
        wrap.append(card);
      }
      return wrap;
    }

    function renderBody() {
      searchHits = [];
      currentHitIdx = -1;
      bodyEl.replaceChildren();
      if (!currentData) return;

      if (currentData.kind === 'docx') {
        bodyEl.append(renderDocx(currentData));
      } else if (currentData.kind === 'xlsx') {
        bodyEl.append(renderXlsx(currentData));
      } else if (currentData.kind === 'pptx') {
        bodyEl.append(renderPptx(currentData));
      } else if (currentData.kind === 'richtext') {
        const box = el('div', { className: 'aglg-docx-paper' });
        for (const line of currentData.paragraphs || []) {
          const p = el('p', { className: 'aglg-docx-p' });
          appendHighlightedText(p, line);
          box.append(p);
        }
        bodyEl.append(box);
      } else if (currentData.kind === 'text') {
        const pre = el('pre', { className: 'aglg-text-pre' });
        appendHighlightedText(pre, currentData.text || '');
        if (currentData.truncated) {
          bodyEl.append(el('div', { className: 'aglg-doc-banner' }, '文件较大，仅展示前 512 KB 内容'));
        }
        bodyEl.append(pre);
      } else if (currentData.kind === 'image') {
        bodyEl.append(el('div', { className: 'aglg-image-stage' },
          el('img', { className: 'aglg-preview-img', src: currentData.dataUrl, alt: currentData.name || '' })
        ));
      } else {
        bodyEl.append(el('div', { className: 'aglg-doc-empty' }, currentData.message || '暂不支持预览该文件类型'));
      }

      if (searchHits.length > 0) {
        currentHitIdx = 0;
        searchHits[0].classList.add('is-current');
        if (searchQuery.trim()) {
          searchHits[0].scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
      syncSearchCount();
    }

    async function loadPreview() {
      bodyEl.replaceChildren(el('div', { className: 'aglg-doc-loading' }, '正在解析并加载预览…'));
      try {
        const data = await callHost('file.preview', { uri });
        if (state.disposed) return;
        currentData = data;
        badgeEl.textContent = (data.kind || getFileExt(uri).slice(1) || 'FILE').toUpperCase();
        titleEl.textContent = data.name || getFileBaseName(uri);
        const parts = [fmtFileSize(data.size)];
        if (data.kind === 'docx' && data.stats) {
          parts.push(`${data.stats.paragraphs} 段`);
          if (data.stats.tables) parts.push(`${data.stats.tables} 表`);
        } else if (data.kind === 'xlsx' && data.sheets) {
          parts.push(`${data.sheets.length} 个工作表`);
        } else if (data.kind === 'pptx' && data.slides) {
          parts.push(`${data.slides.length} 页`);
        }
        metaEl.textContent = parts.join(' · ');
        renderBody();
        if (autoOpenSearch || (state.pendingSearchForUri && state.pendingSearchForUri.uri === uri && Date.now() - state.pendingSearchForUri.ts < 6000)) {
          state.pendingSearchForUri = null;
          toggleSearch(true);
        }
      } catch (err) {
        bodyEl.replaceChildren(el('div', { className: 'aglg-doc-empty is-error' }, err?.message || '读取文件预览失败'));
      }
    }

    void loadPreview();
    return {
      el: root,
      openSearch: () => toggleSearch(true)
    };
  }

  function mountSidePanelFilePreviews() {
    if (state.disposed || !state.settings.enabled) return;
    const sideBody = document.querySelector('[data-side-panel-body="true"]');
    if (!sideBody) return;

    // Clean up orphaned overlays whose host no-preview placeholder disappeared
    for (const overlay of sideBody.querySelectorAll('[data-aglg-root="office-preview"]')) {
      const parent = overlay.parentElement;
      const replaced = parent?.querySelector?.('[data-aglg-preview-replaced="1"]');
      if (!replaced) overlay.remove();
    }

    const placeholders = sideBody.querySelectorAll('[data-testid="binary-file-no-preview"], [data-testid="artifact-no-preview"]');
    for (const ph of placeholders) {
      if (ph.dataset.aglgPreviewReplaced === '1') continue;
      let uri = readFiberFileInfo(ph)?.uri || '';
      if (!uri && state.lastClickedFile && (Date.now() - state.lastClickedFile.ts) < 6000) {
        uri = state.lastClickedFile.uri;
      }
      if (!uri) continue;
      const ext = getFileExt(uri);
      if (!OFFICE_PREVIEW_EXTS.has(ext)) continue;

      const parent = ph.parentElement;
      if (!parent) continue;
      if (getComputedStyle(parent).position === 'static') {
        parent.style.position = 'relative';
      }

      ph.dataset.aglgPreviewReplaced = '1';
      const autoSearch = Boolean(
        state.pendingSearchForUri
        && state.pendingSearchForUri.uri === uri
        && (Date.now() - state.pendingSearchForUri.ts) < 6000
      );
      const viewer = buildDocumentViewer(uri, { showClose: false, autoOpenSearch: autoSearch });
      const overlay = el('div', {
        className: 'aglg-office-preview',
        'data-aglg-root': 'office-preview',
        'data-aglg-uri': uri
      }, viewer.el);
      overlay.__aglgOpenSearch = viewer.openSearch;
      parent.append(overlay);
    }
  }

  function closeFallbackDrawer(immediate = false) {
    if (!state.activeFallbackDrawer) return;
    const drawer = state.activeFallbackDrawer.el;
    state.activeFallbackDrawer = null;
    dismissAnimatedEl(drawer, { immediate, durationMs: 160 });
  }

  function openFallbackSidePreview(uri, { openSearch = false } = {}) {
    closeFallbackDrawer(true);
    const drawer = el('aside', {
      className: 'aglg-fallback-drawer',
      'data-aglg-root': 'fallback-drawer',
      'aria-label': `预览 ${getFileBaseName(uri)}`
    });
    const viewer = buildDocumentViewer(uri, {
      showClose: true,
      onClose: closeFallbackDrawer,
      autoOpenSearch: openSearch
    });
    drawer.append(viewer.el);
    document.body.append(drawer);
    state.activeFallbackDrawer = { el: drawer, uri };
  }

  // ---------------------------------------------------------------------------
  // Context Menu Actions & Liquid Glass Menu (Figure 2)
  // ---------------------------------------------------------------------------
  async function imageUrlToPngBlob(src) {
    if (!src) throw new Error('未找到图片源');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise((resolvePromise, rejectPromise) => {
      img.onload = resolvePromise;
      img.onerror = () => rejectPromise(new Error('加载图片失败'));
      img.src = src;
    });
    const w = Math.max(1, img.naturalWidth || img.width || 1);
    const h = Math.max(1, img.naturalHeight || img.height || 1);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建图片画布');
    ctx.drawImage(img, 0, 0, w, h);
    return new Promise((resolvePromise, rejectPromise) => {
      canvas.toBlob(blob => {
        if (blob) resolvePromise(blob);
        else rejectPromise(new Error('图片编码失败'));
      }, 'image/png');
    });
  }

  async function runCopyImageAction(fileTarget) {
    const uri = fileTarget?.uri || '';
    let src = fileTarget?.imgSrc || '';
    try {
      if (!src && uri) {
        const preview = await callHost('file.preview', { uri });
        if (preview?.kind === 'image' && preview.dataUrl) {
          src = preview.dataUrl;
        }
      }
      if (src && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        try {
          const pngBlob = await imageUrlToPngBlob(src);
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
          showToast('已复制图片');
          return;
        } catch {}
      }
      if (uri) {
        await callHost('file.copy', { uri, mode: 'image' });
        showToast('已复制图片');
        return;
      }
      showToast('复制图片失败', true);
    } catch (err) {
      showToast(err?.message || '复制图片失败', true);
    }
  }

  async function runCopyFileAction(uri) {
    try {
      const res = await callHost('file.copy', { uri, mode: 'file' });
      showToast(res?.name ? `已复制文件 ${res.name}` : '已复制文件');
    } catch (err) {
      showToast(err?.message || '复制文件失败', true);
    }
  }

  async function runDownloadImageDataAction(imgSrc, fallbackName = '') {
    try {
      const res = await fetch(imgSrc);
      if (!res.ok) throw new Error(`下载失败 (${res.status})`);
      const blob = await res.blob();
      const mimeExt = (blob.type || '').split('/')[1]?.split(';')[0]?.split('+')[0] || 'png';
      const ext = mimeExt === 'jpeg' ? 'jpg' : mimeExt;
      const base = String(fallbackName || '').replace(/[\\/:*?"<>|]/g, '_').trim();
      const fileName = base ? (/\.[a-z0-9]+$/i.test(base) ? base : `${base}.${ext}`) : `image.${ext}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      showToast(`已开始下载 ${fileName}`);
    } catch (err) {
      showToast(err?.message || '下载图片失败', true);
    }
  }

  async function runCopyContentAction(uri) {
    try {
      const res = await callHost('file.readText', { uri });
      const ok = await writeClipboardText(res?.text || '');
      showToast(ok ? (res?.truncated ? '已复制前 2 MB 文本内容' : '已复制内容') : '写入剪贴板失败', !ok);
    } catch (err) {
      showToast(err?.message || '复制内容失败', true);
    }
  }

  async function runDownloadAction(uri) {
    try {
      const res = await callHost('file.download', { uri });
      if (res?.mode === 'blob' && res.base64) {
        const binStr = atob(res.base64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        const blob = new Blob([bytes], { type: res.mime || 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.name || getFileBaseName(uri) || 'download';
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        showToast(`已开始下载 ${a.download}`);
      } else if (res?.mode === 'saved') {
        showToast(`已保存到下载目录：${res.name}`);
      } else {
        showToast('下载失败', true);
      }
    } catch (err) {
      showToast(err?.message || '下载文件失败', true);
    }
  }

  async function runCopyPathAction(uri) {
    const filePath = decodeFileUriToPath(uri) || uri;
    const ok = await writeClipboardText(filePath);
    showToast(ok ? '已复制路径' : '复制路径失败', !ok);
  }

  async function runRevealAction(uri) {
    try {
      await callHost('file.reveal', { uri });
    } catch (err) {
      showToast(err?.message || '打开所在文件夹失败', true);
    }
  }

  function makeMenuIcon(kind) {
    if (kind === 'copy_image') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('rect', { x: '3.2', y: '4', width: '13.6', height: '12', rx: '2' }),
        svgEl('circle', { cx: '7.4', cy: '8.2', r: '1.2' }),
        svgEl('path', { d: 'm4.5 14.5 3.6-3.6 2.5 2.5 2.1-2.1 2.8 3.2' })
      );
    }
    if (kind === 'copy_file') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('rect', { x: '6.5', y: '3.2', width: '9.8', height: '11.6', rx: '1.8' }),
        svgEl('path', { d: 'M4 6.8v8.4A1.6 1.6 0 0 0 5.6 16.8h7.2' })
      );
    }
    if (kind === 'copy_content') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M7 4.5h6.5L16.5 7.5V14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 14V6A1.5 1.5 0 0 1 7 4.5Z' }),
        svgEl('path', { d: 'M13 4.5V7.5h3.5' }),
        svgEl('path', { d: 'M3.5 8v8a1.5 1.5 0 0 0 1.5 1.5h7.5' })
      );
    }
    if (kind === 'download') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M10 3.2v9.3' }),
        svgEl('path', { d: 'M6.5 9.3 10 12.8l3.5-3.5' }),
        svgEl('path', { d: 'M3.8 14.2v1.6a1.4 1.4 0 0 0 1.4 1.4h9.6a1.4 1.4 0 0 0 1.4-1.4v-1.6' })
      );
    }
    if (kind === 'copy_path') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('rect', { x: '6.5', y: '3.2', width: '9', height: '11.2', rx: '1.6' }),
        svgEl('path', { d: 'M4.2 6.8v8.4a1.6 1.6 0 0 0 1.6 1.6H12' })
      );
    }
    if (kind === 'search') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('circle', { cx: '8.8', cy: '8.8', r: '5.2' }),
        svgEl('path', { d: 'm12.8 12.8 3.8 3.8' })
      );
    }
    if (detectOsPlatform() === 'macos') {
      return svgEl('svg', { viewBox: '0 0 512 512', width: '16', height: '16', 'aria-hidden': 'true', className: 'aglg-finder-icon' },
        svgEl('defs', {},
          svgEl('linearGradient', { id: 'aglg-finder-a', x2: '0', y1: '100%' },
            svgEl('stop', { offset: '0', 'stop-color': '#1e73f2' }),
            svgEl('stop', { offset: '1', 'stop-color': '#19d3fd' })
          ),
          svgEl('linearGradient', { id: 'aglg-finder-b', x2: '0', y1: '100%' },
            svgEl('stop', { offset: '0', 'stop-color': '#dbe9f4' }),
            svgEl('stop', { offset: '1', 'stop-color': '#f7f6f6' })
          )
        ),
        svgEl('rect', { width: '512', height: '512', rx: '15%', fill: 'url(#aglg-finder-a)' }),
        svgEl('path', { fill: 'url(#aglg-finder-b)', d: 'M435.2 0H274.4c-21.2 49.2-59.2 129.6-60.8 283.4a9.9 9.9 0 0010 10.1h58.7a9.9 9.9 0 019.9 10.2A933.3 933.3 0 00311.3 512h123.9a76.8 76.8 0 0076.8-76.8V76.8A76.8 76.8 0 00435.2 0z' }),
        svgEl('path', { fill: 'none', stroke: '#000000', 'stroke-linecap': 'round', 'stroke-width': '24', d: 'M371 149v34m-229-34v34m263.4 147.2a215.2 215.2 0 01-298.8 0' })
      );
    }
    return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M3 5.5A1.5 1.5 0 0 1 4.5 4h3.8l1.6 1.8h5.6A1.5 1.5 0 0 1 17 7.3v7.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5v-9Z' })
    );
  }

  function closeFileMenu(immediate = false) {
    if (!state.activeFileMenu) return;
    const fm = state.activeFileMenu;
    state.activeFileMenu = null;
    fm.cleanup?.();
    dismissAnimatedEl(fm.el, { immediate, durationMs: 130 });
  }

  function positionFileMenu(menuEl, clientX, clientY, anchorEl = null) {
    const pad = 10;
    let x = clientX;
    let y = clientY;
    // Windows keyboard ContextMenu / Shift+F10 dispatches (0, 0); anchor to target element
    if ((!x && !y) && anchorEl?.getBoundingClientRect) {
      const aRect = anchorEl.getBoundingClientRect();
      if (aRect.width > 0 || aRect.height > 0) {
        x = aRect.left + Math.min(24, aRect.width / 2);
        y = aRect.bottom + 4;
      }
    }
    const rect = menuEl.getBoundingClientRect();
    let left = x + 2;
    let top = y + 2;
    if (left + rect.width > window.innerWidth - pad) {
      left = Math.max(pad, x - rect.width - 2);
    }
    if (top + rect.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - rect.height - pad);
    }
    const finalLeft = Math.max(pad, Math.round(left));
    const finalTop = Math.max(pad, Math.round(top));
    menuEl.style.left = `${finalLeft}px`;
    menuEl.style.top = `${finalTop}px`;
    const originX = finalLeft < x ? 'right' : 'left';
    const originY = finalTop < y ? 'bottom' : 'top';
    menuEl.style.transformOrigin = `${originY} ${originX}`;
  }

  function openFileContextMenu(fileTarget, clientX, clientY) {
    closeFileMenu(true);
    closePopover();
    closeDropdown();

    const uri = fileTarget.uri || '';
    const hasLocalUri = Boolean(uri);
    const isImage = Boolean(fileTarget.isImage || (hasLocalUri && isImageUri(uri)));
    const openedAt = performance.now();
    const itemsDef = isImage
      ? [
          { id: 'copy_image', label: '复制图片', onRun: () => void runCopyImageAction(fileTarget) },
          ...(hasLocalUri ? [{ id: 'copy_file', label: '复制文件', onRun: () => void runCopyFileAction(uri) }] : []),
          {
            id: 'download',
            label: '下载图片',
            onRun: () => (hasLocalUri
              ? void runDownloadAction(uri)
              : void runDownloadImageDataAction(fileTarget.imgSrc, fileTarget.el?.getAttribute?.('alt') || ''))
          },
          ...(hasLocalUri ? [{ id: 'copy_path', label: '复制路径', onRun: () => void runCopyPathAction(uri) }] : []),
          ...(hasLocalUri ? [{ id: 'reveal', label: getRevealMenuLabel(), onRun: () => void runRevealAction(uri) }] : [])
        ]
      : [
          { id: 'copy_file', label: '复制文件', onRun: () => void runCopyFileAction(uri) },
          { id: 'copy_content', label: '复制文本内容', onRun: () => void runCopyContentAction(uri) },
          { id: 'download', label: '下载文件', onRun: () => void runDownloadAction(uri) },
          { id: 'copy_path', label: '复制路径', onRun: () => void runCopyPathAction(uri) },
          { id: 'search', label: '搜索', onRun: () => openFileInRightPanel(fileTarget, { openSearch: true }) },
          { id: 'reveal', label: getRevealMenuLabel(), onRun: () => void runRevealAction(uri) }
        ];

    const menuEl = el('div', {
      className: 'aglg-file-menu',
      'data-aglg-root': 'file-menu',
      role: 'menu',
      'aria-label': isImage && !hasLocalUri ? '图片操作' : `文件操作：${getFileBaseName(uri)}`
    });

    const itemBtns = new Map();
    for (const def of itemsDef) {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-file-menu-item',
        role: 'menuitem',
        'data-action-id': def.id,
        onClick: e => {
          e.preventDefault();
          e.stopPropagation();
          if (btn.disabled) return;
          closeFileMenu();
          def.onRun();
        }
      },
        el('span', { className: 'aglg-file-menu-icon' }, makeMenuIcon(def.id)),
        el('span', { className: 'aglg-file-menu-label' }, def.label)
      );
      itemBtns.set(def.id, btn);
      menuEl.append(btn);
    }

    const onMenuKeyDown = e => {
      const activeBtns = [...itemBtns.values()].filter(b => !b.disabled);
      if (!activeBtns.length) return;
      const curIdx = activeBtns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeBtns[(curIdx + 1) % activeBtns.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeBtns[(curIdx - 1 + activeBtns.length) % activeBtns.length].focus();
      } else if (e.key === 'Enter' && curIdx >= 0) {
        e.preventDefault();
        activeBtns[curIdx].click();
      }
    };
    const onOutsidePointerDown = e => {
      if (menuEl.contains(e.target)) return;
      // Right-click or macOS Ctrl+click is handled by contextmenu (reopen or close)
      if (e.button === 2 || (e.button === 0 && e.ctrlKey)) return;
      closeFileMenu();
    };
    const onScroll = e => {
      if (performance.now() - openedAt < 220) return;
      const scroller = e.target;
      if (scroller && menuEl.contains(scroller)) return;
      if (
        scroller === document
        || scroller === document.documentElement
        || scroller === document.body
        || (scroller?.contains && fileTarget.el && scroller.contains(fileTarget.el))
      ) {
        closeFileMenu();
      }
    };
    const onBlur = () => {
      if (performance.now() - openedAt < 120) return;
      closeFileMenu();
    };
    menuEl.addEventListener('keydown', onMenuKeyDown);
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('blur', onBlur);

    document.body.append(menuEl);
    positionFileMenu(menuEl, clientX, clientY, fileTarget.el);
    const firstBtn = [...itemBtns.values()].find(b => !b.disabled);
    firstBtn?.focus?.({ preventScroll: true });

    state.activeFileMenu = {
      el: menuEl,
      uri,
      openedAt,
      cleanup: () => {
        menuEl.removeEventListener('keydown', onMenuKeyDown);
        document.removeEventListener('pointerdown', onOutsidePointerDown, true);
        window.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('blur', onBlur);
      }
    };

    if (hasLocalUri) {
      void callHost('file.stat', { uri }).then(st => {
        if (state.disposed || state.activeFileMenu?.el !== menuEl || !st) return;
        const removeMenuItem = id => {
          const btn = itemBtns.get(id);
          if (btn) {
            btn.remove();
            itemBtns.delete(id);
          }
        };
        if (!st.exists) {
          for (const id of ['copy_image', 'copy_file', 'copy_content', 'download', 'search', 'reveal']) {
            const btn = itemBtns.get(id);
            if (btn) {
              btn.disabled = true;
              btn.title = '文件不存在或已被移动';
            }
          }
        } else if (st.isDirectory) {
          removeMenuItem('copy_content');
          removeMenuItem('download');
          removeMenuItem('search');
        } else {
          if (!st.canCopyText) {
            removeMenuItem('copy_content');
          }
          if (st.previewKind === 'binary' || st.previewKind === 'pdf') {
            removeMenuItem('search');
          }
        }
        positionFileMenu(menuEl, clientX, clientY, fileTarget.el);
      }).catch(() => {});
    }
  }

  syncI18nState();
  runMount();
  void refreshActiveTelemetry();
  void refreshRunningProjects();
})();
