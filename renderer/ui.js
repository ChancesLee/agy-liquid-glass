(() => {
  if (typeof globalThis.__aglgDispose === 'function') {
    try { globalThis.__aglgDispose(); } catch {}
  }

  const STYLE_ID = 'agy-liquid-glass-style';
  const WIDGET_STYLE_ID = 'agy-liquid-glass-widgets-style';
  const WIDGET_SPLIT_MARKER = '/* === AGLG_WIDGETS_START === */';
  const THEME_STORAGE_KEY = 'aglg.themeMode';
  const ORBS_STORAGE_KEY = 'aglg.orbsSettings';
  const USD_TO_CNY = 7.25;
  const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const VALID_ORB_STATES = new Set(['working', 'searching', 'solving', 'listening', 'connecting', 'weaving', 'composing', 'breathing', 'shaping']);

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

  const storedOrbs = readStoredOrbsSettings();

  const state = {
    disposed: false,
    lastRawCss: '',
    settings: {
      enabled: true,
      glassThemeEnabled: true,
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
    dashboardOpen: false,
    activeTab: 'overview',
    range: 'weeklyQuota',
    dashboardData: null,
    dashboardLoading: false,
    dashboardError: '',
    searchFilter: '',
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
    lastKnownAccount: ''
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
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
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

    upsertStyleTag(STYLE_ID, hostCss, glassOn);
    upsertStyleTag(WIDGET_STYLE_ID, widgetsCss, Boolean(pluginEnabled && widgetsCss.trim()));
    document.documentElement.dataset.aglgGlass = glassOn ? 'on' : 'off';
    document.documentElement.dataset.aglgColorMode = resolveColorMode();

    if (pluginEnabled) {
      const scale = Math.max(0.5, Math.min(1.3, (Number(state.settings.backdropIntensity) || 100) / 100));
      document.documentElement.style.setProperty('--aglg-glass-scale', String(scale));
    } else {
      document.documentElement.style.removeProperty('--aglg-glass-scale');
    }
    syncThemeQuickButton();
    if (typeof refreshAllOrbThemes === 'function') refreshAllOrbThemes();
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
    if (nextSettings.orbsEnabled === undefined) state.settings.orbsEnabled = prevOrbs.orbsEnabled;
    if (nextSettings.orbsChatEnabled === undefined) state.settings.orbsChatEnabled = prevOrbs.orbsChatEnabled;
    if (nextSettings.orbsSidebarEnabled === undefined) state.settings.orbsSidebarEnabled = prevOrbs.orbsSidebarEnabled;
    if (!nextSettings.orbsMode) state.settings.orbsMode = prevOrbs.orbsMode;
    syncStyleTags();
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
    { id: 'shaping', short: '构形', label: 'shaping · 构形设计' }
  ];

  const ORB_COUNT_PAIRS = [['latRings', 'lonDensity'], ['rings', 'lonDensity'], ['lanes', 'segs']];
  const ORB_COUNT_KEYS = ['orbitN', 'ghostN', 'nodeN', 'strandN', 'signals'];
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
    morph: { rDot: 0.021, iconD: 1, rMin: 0.25 }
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
    shaping: 'morph'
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

  const ORB_MODE_FRAMES = {
    orbits: orbFrameOrbits,
    globe: orbFrameGlobe,
    rubik: orbFrameRubik,
    wave: orbFrameWave,
    web: orbFrameWeb,
    braid: orbFrameBraid,
    ribbon: orbFrameRibbon,
    ring: orbFrameRibbon,
    morph: orbFrameMorph
  };
  const orbPresetCache = new Map();
  function resolveOrbPreset(orbState, size) {
    const cleanState = VALID_ORB_STATES.has(orbState) ? orbState : 'working';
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

  function resolveOrbInkSpec() {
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
    const { dark, tint } = resolveOrbInkSpec();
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
      orbState: VALID_ORB_STATES.has(orbState) ? orbState : 'working',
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
        const clean = VALID_ORB_STATES.has(nextState) ? nextState : 'working';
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

  function inferOrbStateFromText(text) {
    const raw = (text || '').trim();
    const low = raw.toLowerCase();
    if (/search|grep|find|read|inspect|browse|fetch|list|check|lookup|检索|搜索|读取|查找|查看|浏览/.test(low)) return 'searching';
    if (/solve|analy|reason|plan|debug|think|evaluat|verif|diagnos|推理|分析|规划|排查|求解|思考/.test(low)) return 'solving';
    if (/connect|call|tool|mcp|run|exec|command|terminal|deploy|install|连接|调用|执行|运行|部署/.test(low)) return 'connecting';
    if (/edit|write|creat|compos|updat|patch|draft|build|编写|修改|生成|撰写|创建|构建/.test(low)) return 'composing';
    if (/weav|synthes|summar|compact|merg|整理|汇总|压缩|编织/.test(low)) return 'weaving';
    if (/design|styl|glass|layout|ui|theme|shap|设计|样式|布局|主题/.test(low)) return 'shaping';
    if (/wait|listen|idle|等待|监听/.test(low)) return 'listening';
    return 'working';
  }

  function mountThinkingOrbs() {
    const allowChat = Boolean(state.settings.enabled && state.settings.orbsEnabled && state.settings.orbsChatEnabled);
    const allowSidebar = Boolean(state.settings.enabled && state.settings.orbsEnabled && state.settings.orbsSidebarEnabled);
    document.documentElement.dataset.aglgOrbsSidebar = allowSidebar ? 'on' : 'off';

    // Prune detached or disabled chat orbs
    for (const slot of document.querySelectorAll('[data-aglg-root="orb-chat"]')) {
      const next = slot.nextElementSibling;
      if (!allowChat || !next || !next.classList?.contains('animate-shimmer-text')) {
        slot.firstElementChild?.__aglgOrbHandle?.destroy?.();
        slot.remove();
      }
    }

    if (allowChat) {
      for (const shimmerEl of document.querySelectorAll('.animate-shimmer-text')) {
        if (shimmerEl.closest('.aglg-shell')) continue;
        const parent = shimmerEl.parentElement;
        if (!parent) continue;
        const targetState = state.settings.orbsMode === 'auto'
          ? inferOrbStateFromText(shimmerEl.textContent)
          : state.settings.orbsMode;
        const prev = shimmerEl.previousElementSibling;
        if (prev?.dataset?.aglgRoot === 'orb-chat') {
          prev.firstElementChild?.__aglgOrbHandle?.setState?.(targetState);
          continue;
        }
        const slot = el('span', { className: 'aglg-orb-slot aglg-orb-chat', 'data-aglg-root': 'orb-chat', 'aria-hidden': 'true' });
        const handle = createOrbCanvas(targetState, 20);
        handle.canvas.__aglgOrbHandle = handle;
        slot.append(handle.canvas);
        parent.insertBefore(slot, shimmerEl);
      }
    }

    // Sidebar status spinners (hide host SVG via CSS attribute rather than mutating React nodes)
    for (const host of document.querySelectorAll('[data-aglg-orb-replaced="1"]')) {
      if (!allowSidebar || !host.matches('[data-testid="status-loading-spinner"]')) {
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
        if (spinner.closest('.aglg-shell')) continue;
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

  function closePopover() {
    if (!state.activePopover) return;
    state.activePopover.anchorEl?.setAttribute?.('aria-expanded', 'false');
    state.activePopover.el?.remove();
    state.activePopover = null;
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
      popEl.append(
        el('div', { className: 'aglg-pop-head' },
          el('span', { className: 'aglg-pop-title' }, '上下文窗口'),
          el('span', { className: 'aglg-pop-sub' }, `${ctx.percent.toFixed(1)}% · ${fmtTokens(ctx.usedTokens)} / ${fmtTokens(ctx.maxTokens)}`)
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
        popEl.append(
          el('div', { className: 'aglg-muted', style: { marginTop: '6px' } }, '已执行 /compact 压缩，发送下条消息后将校准为精确值')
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
        const pctStr = `${pct.toFixed(1)}%`;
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

  async function refreshActiveTelemetry() {
    if (state.disposed || document.hidden) return;
    state.lastTelemetryFetchMs = Date.now();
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
  // Figure 2: Sidebar Nav Entry + 6-Tab Liquid Glass Dashboard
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
    { id: 'weeklyQuota', label: '本轮周限额内用量' },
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

  async function loadDashboardData() {
    state.dashboardLoading = true;
    state.dashboardError = '';
    renderDashboard();
    try {
      state.dashboardData = await callHost('telemetry.dashboard', { range: state.range });
    } catch (err) {
      state.dashboardError = err?.message || '读取本地遥测失败';
    } finally {
      state.dashboardLoading = false;
      if (state.dashboardOpen) renderDashboard();
    }
  }

  function openDashboard() {
    closePopover();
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
  }

  function closeDashboard() {
    state.dashboardOpen = false;
    delete document.documentElement.dataset.aglgDashboard;
    if (state.navBtnEl) state.navBtnEl.removeAttribute('aria-current');
    if (state.shellEl) {
      for (const node of state.shellEl.querySelectorAll('canvas')) {
        node.__aglgOrbHandle?.destroy?.();
      }
      state.shellEl.remove();
      state.shellEl = null;
    }
    updateOrbScheduler();
  }

  function renderOverviewTab(data) {
    const ov = data.overview;
    const maxTokensDay = Math.max(...(data.dailyActivity || []).map(d => d.tokens), 1);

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
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-muted' }, '异常 / 重试'),
          el('div', { className: 'aglg-kpi-value' }, `${ov.errorCount} / ${ov.retryCount}`),
          el('div', { className: 'aglg-kpi-sub' }, ov.errorCount ? '可在「错误事件」排查明细' : '本周期无报错事件')
        )
      ),
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '近期每日用量活动（近 14 天）'),
          el('span', { className: 'aglg-muted' }, '本地 SQLite 只读聚合')
        ),
        data.dailyActivity?.length
          ? el('div', { className: 'aglg-bar-chart' },
              ...data.dailyActivity.map(d =>
                el('div', { className: 'aglg-bar-col', title: `${d.day}: ${d.requests} 次请求 · ${fmtTokens(d.tokens)} tokens · ${fmtMoney(d.usd)}` },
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
          el('span', { className: 'aglg-muted' }, `${data.models.length} 个模型`)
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
                el('tbody', null, ...data.models.map(m => el('tr', null,
                  el('td', null, m.modelName),
                  el('td', null, String(m.requests)),
                  el('td', null, fmtTokens(m.inputTokens)),
                  el('td', null, `${m.cacheHitRate}%`),
                  el('td', null, fmtTokens(m.outputTokens)),
                  el('td', null, m.avgSpeed ? `${m.avgSpeed} tok/s` : '-'),
                  el('td', null, m.avgTtftMs ? `${m.avgTtftMs} ms` : '-'),
                  el('td', null, fmtMoney(m.totalUsd))
                )))
              )
            )
          : el('div', { className: 'aglg-muted' }, '暂无模型统计数据')
      )
    );
  }

  function renderRequestsTab(data) {
    const q = state.searchFilter.trim().toLowerCase();
    const list = q
      ? data.requests.filter(r =>
          r.modelName.toLowerCase().includes(q)
          || r.title.toLowerCase().includes(q)
          || r.error.toLowerCase().includes(q))
      : data.requests;

    return el('section', { className: 'aglg-card' },
      el('div', { className: 'aglg-card-head' },
        el('h3', { className: 'aglg-card-title' }, `请求事件（最新 ${list.length} 条）`),
        el('input', {
          type: 'search',
          className: 'aglg-input',
          placeholder: '按模型 / 会话名过滤...',
          value: state.searchFilter,
          onInput: e => {
            state.searchFilter = e.target.value;
            renderDashboardViewportOnly();
          }
        })
      ),
      list.length
        ? el('div', { className: 'aglg-table-wrap' },
            el('table', { className: 'aglg-table' },
              el('thead', null, el('tr', null,
                el('th', null, '时间'),
                el('th', null, '会话'),
                el('th', null, '模型'),
                el('th', null, '输入 / 缓存 / 输出'),
                el('th', null, '速度'),
                el('th', null, '首字'),
                el('th', null, '费用'),
                el('th', null, '状态')
              )),
              el('tbody', null, ...list.map(r => {
                const statusBadge = r.error
                  ? el('span', { className: 'aglg-badge', 'data-tone': 'err' }, '报错')
                  : r.retries > 0
                    ? el('span', { className: 'aglg-badge', 'data-tone': 'warn' }, `重试 ${r.retries}`)
                    : el('span', { className: 'aglg-badge', 'data-tone': 'ok' }, '正常');
                return el('tr', null,
                  el('td', null, fmtTime(r.timestampMs)),
                  el('td', { style: { maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: r.title }, r.title),
                  el('td', null, r.modelName),
                  el('td', null, `${fmtTokens(r.inputTokens)} / ${fmtTokens(r.cacheReadTokens)} / ${fmtTokens(r.outputTokens)}`),
                  el('td', null, r.speed ? `${r.speed} tok/s` : '-'),
                  el('td', null, r.ttftMs ? `${r.ttftMs} ms` : '-'),
                  el('td', null, fmtMoney(r.totalUsd)),
                  el('td', null, statusBadge)
                );
              }))
            )
          )
        : el('div', { className: 'aglg-muted' }, '当前过滤条件下暂无请求记录')
    );
  }

  function renderErrorsTab(data) {
    const errs = data.errors;
    return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '错误分类汇总'),
          el('span', { className: 'aglg-badge', 'data-tone': errs.total ? 'err' : 'ok' }, `${errs.total} 条异常记录`)
        ),
        errs.summary.length
          ? el('div', { className: 'aglg-table-wrap' },
              el('table', { className: 'aglg-table' },
                el('thead', null, el('tr', null, el('th', null, '错误摘要'), el('th', null, '次数'))),
                el('tbody', null, ...errs.summary.map(s => el('tr', null,
                  el('td', null, s.message),
                  el('td', null, String(s.count))
                )))
              )
            )
          : el('div', { className: 'aglg-muted' }, '本周期所有本地请求均正常完成，未捕获报错或重试异常。')
      ),
      errs.events.length
        ? el('section', { className: 'aglg-card' },
            el('div', { className: 'aglg-card-head' },
              el('h3', { className: 'aglg-card-title' }, '异常明细日志')
            ),
            el('div', { className: 'aglg-table-wrap' },
              el('table', { className: 'aglg-table' },
                el('thead', null, el('tr', null,
                  el('th', null, '时间'),
                  el('th', null, '会话'),
                  el('th', null, '模型'),
                  el('th', null, '错误内容')
                )),
                el('tbody', null, ...errs.events.map(ev => el('tr', null,
                  el('td', null, fmtTime(ev.timestampMs)),
                  el('td', null, ev.title),
                  el('td', null, ev.modelName),
                  el('td', { style: { color: 'var(--studio-danger-ink)', maxWidth: '420px', overflowWrap: 'anywhere' } }, ev.error || ev.retryErrors.join(' | '))
                )))
              )
            )
          )
        : null
    );
  }

  function renderQuotaTab(data) {
    const w = data.weeklyWindow;
    const h5 = data.fiveHourWindow;
    const paceDiff = Number((w.usedPct - w.paceReferencePct).toFixed(1));
    const paceText = paceDiff > 5
      ? `高于匀速参考 +${paceDiff}%（消耗偏快）`
      : paceDiff < -5
        ? `低于匀速参考 ${paceDiff}%（余量充足）`
        : '接近 7 天匀速节奏';

    return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      el('div', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '本地只读额度估算声明（严守 Google TOS）'),
          el('span', { className: 'aglg-badge', 'data-tone': 'ok' }, '零 OAuth 访问')
        ),
        el('div', { className: 'aglg-muted' },
          '本插件不读取或复用任何官方 OAuth 凭据，也不向服务端轮询额度接口；以下 5 小时与周限额视图完全基于本机 SQLite 会话用量与你在「设置」中设定的参考预算实时估算。'
        )
      ),
      el('div', { className: 'aglg-grid-2' },
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-card-head' },
            el('h3', { className: 'aglg-card-title' }, '本轮周限额周期'),
            el('span', { className: 'aglg-badge' }, `${w.usedPct}%`)
          ),
          el('div', { className: 'aglg-kpi-value' }, `${fmtMoney(w.usedUsd)} / ${fmtMoney(w.budgetUsd)}`),
          el('div', { className: 'aglg-quota-track', title: `黄线为当前时间匀速参考进度 (${w.paceReferencePct}%)` },
            el('div', { className: 'aglg-quota-fill', style: { width: `${Math.min(100, w.usedPct)}%` } }),
            el('div', { className: 'aglg-quota-pace', style: { left: `${Math.min(100, w.paceReferencePct)}%` } })
          ),
          el('div', { className: 'aglg-kpi-sub' }, `${paceText} · 下次重置 ${fmtDateFull(w.resetMs)}`)
        ),
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-card-head' },
            el('h3', { className: 'aglg-card-title' }, '近 5 小时滚动窗口'),
            el('span', { className: 'aglg-badge' }, `${h5.usedPct}%`)
          ),
          el('div', { className: 'aglg-kpi-value' }, `${fmtMoney(h5.usedUsd)} / ${fmtMoney(h5.budgetUsd)}`),
          el('div', { className: 'aglg-quota-track' },
            el('div', { className: 'aglg-quota-fill', style: { width: `${Math.min(100, h5.usedPct)}%` } })
          ),
          el('div', { className: 'aglg-kpi-sub' }, `近 5 小时共 ${h5.requests} 次请求`)
        )
      ),
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '本周各模型额度消耗分布'),
          el('span', { className: 'aglg-muted' }, `${w.requests} 次请求`)
        ),
        w.models.length
          ? el('div', { className: 'aglg-table-wrap' },
              el('table', { className: 'aglg-table' },
                el('thead', null, el('tr', null,
                  el('th', null, '模型组'),
                  el('th', null, '请求数'),
                  el('th', null, 'Token 总量'),
                  el('th', null, '参考费用')
                )),
                el('tbody', null, ...w.models.map(m => el('tr', null,
                  el('td', null, m.name),
                  el('td', null, String(m.requests)),
                  el('td', null, fmtTokens(m.tokens)),
                  el('td', null, fmtMoney(m.usd))
                )))
              )
            )
          : el('div', { className: 'aglg-muted' }, '本周周期内暂无消费记录')
      )
    );
  }

  function renderPricingTab(data) {
    return el('section', { className: 'aglg-card' },
      el('div', { className: 'aglg-card-head' },
        el('h3', { className: 'aglg-card-title' }, '模型参考单价表（USD / 1M Tokens，可直接修改保存）'),
        el('button', {
          type: 'button',
          className: 'aglg-btn',
          onClick: async () => {
            const next = await callHost('pricing.reset');
            if (next) state.settings = next;
            await loadDashboardData();
          }
        }, '全部恢复默认')
      ),
      el('div', { className: 'aglg-table-wrap' },
        el('table', { className: 'aglg-table' },
          el('thead', null, el('tr', null,
            el('th', null, '模型'),
            el('th', null, '输入 ($/1M)'),
            el('th', null, '缓存读取 ($/1M)'),
            el('th', null, '输出 ($/1M)'),
            el('th', null, '操作')
          )),
          el('tbody', null, ...data.pricing.map(row => {
            const inInput = el('input', { type: 'number', step: '0.01', min: '0', className: 'aglg-input', style: { width: '90px' }, value: String(row.inputPerM) });
            const cacheInput = el('input', { type: 'number', step: '0.005', min: '0', className: 'aglg-input', style: { width: '90px' }, value: String(row.cacheReadPerM) });
            const outInput = el('input', { type: 'number', step: '0.01', min: '0', className: 'aglg-input', style: { width: '90px' }, value: String(row.outputPerM) });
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
            }, row.isCustom ? '更新 (已改)' : '保存');

            return el('tr', null,
              el('td', null, row.displayName),
              el('td', null, inInput),
              el('td', null, cacheInput),
              el('td', null, outInput),
              el('td', null, saveBtn)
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

    const switchRow = (label, checked, onToggle) =>
      el('div', { className: 'aglg-setting-row' },
        el('div', { className: 'aglg-setting-label' }, label),
        el('div', { className: 'aglg-setting-control' }, switchControl(checked, label, onToggle))
      );

    const intensityVal = Math.round(Number(s.backdropIntensity) || 100);
    const rangeValEl = el('span', { className: 'aglg-range-val' }, `${intensityVal}%`);
    const rangeInput = el('input', {
      type: 'range',
      className: 'aglg-range',
      min: '50',
      max: '130',
      value: String(intensityVal),
      'aria-label': '模糊强度',
      onInput: e => {
        const val = Number(e.target.value) || 100;
        rangeValEl.textContent = `${val}%`;
        state.settings.backdropIntensity = val;
        const scale = Math.max(0.5, Math.min(1.3, val / 100));
        document.documentElement.style.setProperty('--aglg-glass-scale', String(scale));
      },
      onChange: e => void updateSetting({ backdropIntensity: Number(e.target.value) })
    });

    const updateOrbsSetting = patch => setOrbsSettings(patch);
    const activePreviewState = s.orbsMode === 'auto' ? state.orbPreviewState : s.orbsMode;
    const activeMeta = ORB_STATES_META.find(m => m.id === activePreviewState) || ORB_STATES_META[0];
    const orbStageEl = el('div', { className: 'aglg-orb-stage' });
    const previewHandle = createOrbCanvas(activePreviewState, 64);
    previewHandle.canvas.__aglgOrbHandle = previewHandle;
    orbStageEl.append(previewHandle.canvas);

    const orbStatusText = s.orbsMode === 'auto'
      ? `自动识别 · 当前预览 ${activeMeta.short}`
      : `已固定 · ${activeMeta.label}`;
    const orbStatusEl = el('div', { className: 'aglg-muted' }, orbStatusText);

    const previewOrb = orbId => {
      const target = VALID_ORB_STATES.has(orbId) ? orbId : state.orbPreviewState;
      const meta = ORB_STATES_META.find(m => m.id === target) || ORB_STATES_META[0];
      previewHandle.setState(target);
      orbStatusEl.textContent = s.orbsMode === 'auto'
        ? `自动识别 · 预览 ${meta.short}`
        : `预览 · ${meta.label}`;
    };

    const restoreOrbPreview = () => {
      const target = s.orbsMode === 'auto' ? state.orbPreviewState : s.orbsMode;
      const meta = ORB_STATES_META.find(m => m.id === target) || ORB_STATES_META[0];
      previewHandle.setState(target);
      orbStatusEl.textContent = s.orbsMode === 'auto'
        ? `自动识别 · 当前预览 ${meta.short}`
        : `已固定 · ${meta.label}`;
    };

    const currencyUnit = s.currency === 'CNY' ? '¥' : '$';
    const glassDisabled = !s.glassThemeEnabled;
    const orbsDisabled = !s.orbsEnabled;

    return el('div', { className: 'aglg-settings-stack' },
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '外观')
        ),
        switchRow('液态玻璃主题', s.glassThemeEnabled, v => updateSetting({ glassThemeEnabled: v })),
        el('div', { className: glassDisabled ? 'aglg-setting-group-disabled' : '' },
          el('div', { className: 'aglg-setting-row' },
            el('div', { className: 'aglg-setting-label' }, '主题配色'),
            el('div', { className: 'aglg-setting-control' },
              el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': '主题配色' },
                ...[
                  { id: 'light', label: '日间暖石' },
                  { id: 'dark', label: '夜间深炭' },
                  { id: 'auto', label: '跟随系统' }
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
            el('div', { className: 'aglg-setting-label' }, '模糊强度'),
            el('div', { className: 'aglg-setting-control' },
              el('div', { className: 'aglg-range-wrap' }, rangeInput, rangeValEl)
            )
          )
        )
      ),
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-orb-head' },
          orbStageEl,
          el('div', { className: 'aglg-orb-head-meta' },
            el('h3', { className: 'aglg-card-title' }, 'Thinking Orbs'),
            orbStatusEl
          ),
          switchControl(s.orbsEnabled, '启用 Thinking Orbs', v => updateOrbsSetting({ orbsEnabled: v }))
        ),
        el('div', { className: orbsDisabled ? 'aglg-setting-group-disabled' : '' },
          switchRow('对话思考状态', s.orbsChatEnabled, v => updateOrbsSetting({ orbsChatEnabled: v })),
          switchRow('侧栏运行状态', s.orbsSidebarEnabled, v => updateOrbsSetting({ orbsSidebarEnabled: v })),
          el('div', { className: 'aglg-setting-row aglg-setting-row-stack' },
            el('div', { className: 'aglg-setting-label' }, '状态形态'),
            el('div', { className: 'aglg-setting-control' },
              el('div', { className: 'aglg-orb-state-grid', role: 'group', 'aria-label': 'Thinking Orbs 状态选择' },
                el('button', {
                  type: 'button',
                  className: 'aglg-orb-state-pill',
                  'aria-pressed': (s.orbsMode || 'auto') === 'auto' ? 'true' : 'false',
                  onClick: () => updateOrbsSetting({ orbsMode: 'auto' })
                }, '自动'),
                ...ORB_STATES_META.map(meta =>
                  el('button', {
                    type: 'button',
                    className: 'aglg-orb-state-pill',
                    title: meta.label,
                    'aria-pressed': s.orbsMode === meta.id ? 'true' : 'false',
                    onMouseenter: () => previewOrb(meta.id),
                    onMouseleave: restoreOrbPreview,
                    onClick: () => {
                      state.orbPreviewState = meta.id;
                      updateOrbsSetting({ orbsMode: meta.id });
                    }
                  }, meta.short)
                )
              )
            )
          )
        )
      ),
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '输入框与用量')
        ),
        switchRow('上下文圆环', s.showContextRing, v => updateSetting({ showContextRing: v })),
        switchRow('输出速率', s.showSpeedStats, v => updateSetting({ showSpeedStats: v })),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '显示币种'),
          el('div', { className: 'aglg-setting-control' },
            el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': '显示币种' },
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
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '参考预算'),
          el('div', { className: 'aglg-setting-control' },
            el('div', { className: 'aglg-budget-pair' },
              el('label', { className: 'aglg-prefix-field' },
                el('span', { className: 'aglg-prefix-tag' }, `周 ${currencyUnit}`),
                el('input', {
                  type: 'number',
                  min: '1',
                  step: '1',
                  className: 'aglg-prefix-input',
                  'aria-label': '周限额预算参考',
                  value: String(s.weeklyBudgetUsd),
                  onChange: e => void updateSetting({ weeklyBudgetUsd: Number(e.target.value) }).then(loadDashboardData)
                })
              ),
              el('label', { className: 'aglg-prefix-field' },
                el('span', { className: 'aglg-prefix-tag' }, `5h ${currencyUnit}`),
                el('input', {
                  type: 'number',
                  min: '0.5',
                  step: '0.5',
                  className: 'aglg-prefix-input',
                  'aria-label': '5 小时预算参考',
                  value: String(s.fiveHourBudgetUsd),
                  onChange: e => void updateSetting({ fiveHourBudgetUsd: Number(e.target.value) }).then(loadDashboardData)
                })
              )
            )
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '账号备注'),
          el('div', { className: 'aglg-setting-control aglg-setting-control-wide' },
            el('input', {
              type: 'text',
              className: 'aglg-input',
              placeholder: '留空自动识别',
              value: s.accountLabel || '',
              onChange: e => void updateSetting({ accountLabel: e.target.value })
            })
          )
        )
      )
    );
  }

  function renderDashboardViewportOnly() {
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
    if (!state.dashboardData && state.dashboardLoading) {
      viewport.append(el('div', { className: 'aglg-card aglg-muted' }, '正在解析本地会话数据库...'));
      return;
    }
    if (!state.dashboardData) return;

    if (state.activeTab === 'overview') viewport.append(renderOverviewTab(state.dashboardData));
    else if (state.activeTab === 'requests') viewport.append(renderRequestsTab(state.dashboardData));
    else if (state.activeTab === 'errors') viewport.append(renderErrorsTab(state.dashboardData));
    else if (state.activeTab === 'quota') viewport.append(renderQuotaTab(state.dashboardData));
    else if (state.activeTab === 'pricing') viewport.append(renderPricingTab(state.dashboardData));
    else if (state.activeTab === 'settings') viewport.append(renderSettingsTab());
    updateOrbScheduler();
  }

  const FILTER_TABS = new Set(['overview', 'requests', 'errors', 'quota']);

  function renderDashboard() {
    if (!state.dashboardOpen || !state.shellEl) return;

    let panel = state.shellEl.querySelector('.aglg-panel');
    if (!panel) {
      let filterRow = null;
      const tabsEl = el('nav', { className: 'aglg-tabs', role: 'tablist', 'aria-label': 'Liquid Glass 视图' },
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
              if (filterRow) filterRow.hidden = !FILTER_TABS.has(tab.id);
              syncSlidingPill(tabsEl);
              renderDashboardViewportOnly();
            }
          }, tab.label)
        )
      );

      const rangeSelect = el('select', {
        className: 'aglg-select',
        'aria-label': '统计周期',
        onChange: e => {
          state.range = e.target.value;
          void loadDashboardData();
        }
      }, ...RANGES.map(r => el('option', { value: r.id, selected: state.range === r.id }, r.label)));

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

      const w = state.dashboardData?.weeklyWindow;
      const periodText = w
        ? `${fmtDateFull(w.startMs)} - 现在 (${fmtTime(w.resetMs)} 重置)`
        : '本机只读遥测';

      filterRow = el('div', { className: 'aglg-filter-row', hidden: !FILTER_TABS.has(state.activeTab) },
        rangeSelect,
        el('span', { className: 'aglg-badge' }, detectAccountDisplay()),
        el('span', { className: 'aglg-muted', 'data-aglg-period': '' }, periodText),
        el('span', { style: { marginLeft: 'auto' } }),
        refreshBtn
      );

      panel = el('div', {
        className: 'aglg-panel',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': 'Liquid Glass'
      },
        el('header', { className: 'aglg-header' },
          el('div', { className: 'aglg-header-top' },
            el('div', { className: 'aglg-brand' },
              el('div', { className: 'aglg-brand-icon' }, buildBrandSvg()),
              el('h1', { className: 'aglg-brand-title' }, 'Liquid Glass')
            ),
            el('div', { className: 'aglg-header-controls' }, themeQuickBtn, closeBtn)
          ),
          tabsEl,
          filterRow
        ),
        el('div', { className: 'aglg-viewport' })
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
      const filterRow = panel.querySelector('.aglg-filter-row');
      if (filterRow) filterRow.hidden = !FILTER_TABS.has(state.activeTab);
      const periodNode = panel.querySelector('[data-aglg-period]');
      const w = state.dashboardData?.weeklyWindow;
      if (periodNode && w) {
        periodNode.textContent = `${fmtDateFull(w.startMs)} - 现在 (${fmtTime(w.resetMs)} 重置)`;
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
      }, buildBrandSvg(), el('span', null, 'Liquid Glass'));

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

  // ---------------------------------------------------------------------------
  // Lifecycle, Observers & Event Listeners
  // ---------------------------------------------------------------------------
  function runMount() {
    state.mountTimer = null;
    if (state.disposed) return;
    mountComposerCapsules();
    mountSidebarEntry();
    mountThinkingOrbs();

    const activeGroup = document.querySelector('[data-aglg-root="composer"]');
    const convId = activeGroup?.dataset?.convId || '';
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

  const onDocClick = e => {
    if (state.activePopover && !state.activePopover.el.contains(e.target) && !state.activePopover.anchorEl.contains(e.target)) {
      closePopover();
    }
    if (state.dashboardOpen) {
      const navClick = e.target?.closest?.('div.bg-sidebar a, div.bg-sidebar button, [data-sidebar="sidebar"] a, [data-sidebar="sidebar"] button');
      if (navClick && !navClick.closest?.('[data-aglg-root="sidebar-nav"]')) {
        closeDashboard();
      }
    }
  };
  document.addEventListener('click', onDocClick, true);
  cleanupFns.push(() => document.removeEventListener('click', onDocClick, true));

  const onKeyDown = e => {
    if (e.key === 'Escape') {
      if (state.activePopover) closePopover();
      else if (state.dashboardOpen) closeDashboard();
    }
  };
  document.addEventListener('keydown', onKeyDown, true);
  cleanupFns.push(() => document.removeEventListener('keydown', onKeyDown, true));

  const onResize = () => {
    if (state.activePopover) positionPopover(state.activePopover.el, state.activePopover.anchorEl);
    if (state.dashboardOpen) syncSidebarOffset();
  };
  window.addEventListener('resize', onResize);
  cleanupFns.push(() => window.removeEventListener('resize', onResize));

  const observer = new MutationObserver(() => scheduleMount());
  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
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
    void refreshActiveTelemetry();
  }, 5000);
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
    for (const host of document.querySelectorAll('[data-aglg-orb-replaced]')) {
      delete host.dataset.aglgOrbReplaced;
    }
    sidebarResizeObserver?.disconnect();
    sidebarResizeObserver = null;
    observedSidebarEl = null;
    closePopover();
    closeDashboard();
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
    delete document.documentElement.dataset.aglgColorMode;
    delete document.documentElement.dataset.aglgDashboard;
    delete document.documentElement.dataset.aglgOrbsSidebar;
    document.documentElement.style.removeProperty('--aglg-glass-scale');
    for (const node of document.querySelectorAll('[data-aglg-root]')) node.remove();
    delete globalThis.__aglgApplyCss;
    delete globalThis.__aglgApplySettings;
    delete globalThis.__aglgResolve;
    delete globalThis.__aglgDispose;
  };

  runMount();
  void refreshActiveTelemetry();
})();
