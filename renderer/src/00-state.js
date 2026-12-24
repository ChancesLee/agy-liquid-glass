  if (typeof globalThis.__aglgDispose === 'function') {
    try { globalThis.__aglgDispose(); } catch {}
  }

  const STYLE_ID = 'agy-liquid-glass-style';
  const WIDGET_STYLE_ID = 'agy-liquid-glass-widgets-style';
  const WIDGET_SPLIT_MARKER = '/* === AGLG_WIDGETS_START === */';
  const THEME_STORAGE_KEY = 'aglg.themeMode';
  const UI_STYLE_STORAGE_KEY = 'aglg.uiStyle';
  const GLASS_OPTICS_STORAGE_KEY = 'aglg.glassOptics';
  const ORBS_STORAGE_KEY = 'aglg.orbsSettings';
  const LAYOUT_STORAGE_KEY = 'aglg.layoutRefinement';
  const SMOOTH_STREAMING_STORAGE_KEY = 'aglg.smoothStreaming';
  const SMOOTH_STREAMING_CONFIG_STORAGE_KEY = 'aglg.smoothStreamingConfig';
  const VALID_STREAM_STYLES = new Set(['liquid', 'curtain', 'editorial', 'fluid']);
  const SEND_BUBBLE_STYLE_STORAGE_KEY = 'aglg.sendBubbleStyle';
  const VALID_SEND_BUBBLE_STYLES = new Set(['off', 'editorial', 'spring', 'corner', 'glass', 'diagonal']);
  const CONV_SWITCH_STYLE_STORAGE_KEY = 'aglg.convSwitchStyle';
  const VALID_CONV_SWITCH_STYLES = new Set(['off', 'fade', 'rise', 'slide']);
  const MOTION_FILTER_RELIEF_STORAGE_KEY = 'aglg.motionFilterRelief';
  const I18N_STORAGE_KEY = 'aglg.localizeHostUi';
  const QUOTA_PILL_STORAGE_KEY = 'aglg.showQuotaPill';
  const LIVE_QUOTA_SNAPSHOT_STORAGE_KEY = 'aglg.liveQuotaSnapshot';
  const GIT_COMMIT_MODEL_STORAGE_KEY = 'aglg.gitCommitModel';
  const GIT_COMMIT_MODELS_CACHE_KEY = 'aglg.gitCommitModelsCache';
  const GIT_SELECTED_REPOS_STORAGE_KEY = 'aglg.gitSelectedRepos';
  const PLUGIN_UPDATE_DAILY_STORAGE_KEY = 'aglg.pluginUpdateDaily';
  const USD_TO_CNY = 7.25;
  const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const EXACT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const CONV_PATH_UUID_RE = /(?:^|\/)(?:c|conversations?|chats?|cascades?)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?=\/|$|[?#])/i;
  const SINGLE_UUID_PATH_RE = /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
  const PROJECT_PATH_UUID_RE = /(?:^|\/)(?:projects?|p)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?=\/|$|[?#])/i;

  function extractUuidFromQuery(search, paramNames) {
    if (!search) return '';
    try {
      const qs = new URLSearchParams(search);
      for (const name of paramNames) {
        const val = String(qs.get(name) || '');
        const m = val.match(UUID_RE);
        if (m?.[0]) return m[0];
      }
    } catch {}
    return '';
  }

  function extractConversationIdFromUrl(loc = (typeof location !== 'undefined' ? location : null)) {
    if (!loc) return '';
    const pathname = String(loc.pathname || '');
    const search = String(loc.search || '');
    const rawHash = String(loc.hash || '').replace(/^#/, '');
    const hashQ = rawHash.indexOf('?');
    const hashPath = hashQ >= 0 ? rawHash.slice(0, hashQ) : rawHash;
    const hashSearch = hashQ >= 0 ? rawHash.slice(hashQ) : '';

    const pathSegMatch = pathname.match(CONV_PATH_UUID_RE) || hashPath.match(CONV_PATH_UUID_RE);
    if (pathSegMatch?.[1]) return pathSegMatch[1];

    const convParams = ['conversationId', 'cascadeId', 'convId', 'chatId', 'c'];
    const queryMatch = extractUuidFromQuery(search, convParams) || extractUuidFromQuery(hashSearch, convParams);
    if (queryMatch) return queryMatch;

    const singleMatch = pathname.match(SINGLE_UUID_PATH_RE) || hashPath.match(SINGLE_UUID_PATH_RE);
    if (singleMatch?.[1]) return singleMatch[1];

    return '';
  }

  function extractProjectIdFromUrl(loc = (typeof location !== 'undefined' ? location : null)) {
    if (!loc) return '';
    const pathname = String(loc.pathname || '');
    const search = String(loc.search || '');
    const rawHash = String(loc.hash || '').replace(/^#/, '');
    const hashQ = rawHash.indexOf('?');
    const hashPath = hashQ >= 0 ? rawHash.slice(0, hashQ) : rawHash;
    const hashSearch = hashQ >= 0 ? rawHash.slice(hashQ) : '';

    const pathSegMatch = pathname.match(PROJECT_PATH_UUID_RE) || hashPath.match(PROJECT_PATH_UUID_RE);
    if (pathSegMatch?.[1]) return pathSegMatch[1];

    const projParams = ['projectId', 'project'];
    return extractUuidFromQuery(search, projParams) || extractUuidFromQuery(hashSearch, projParams);
  }
  const VALID_ORB_STATES = new Set([
    'working', 'searching', 'solving', 'listening', 'connecting', 'weaving', 'composing', 'breathing', 'shaping',
    'swarming', 'executing', 'awaiting', 'imagining'
  ]);
  const INTERNAL_ORB_STATES = new Set([...VALID_ORB_STATES, 'step_done', 'step_pending']);

  const CARTOON_THEME_MODES = new Set(['toy', 'sticker', 'cel', 'clay', 'cozy-dark']);
  const VALID_THEME_MODES = new Set(['auto', 'glass', 'light', 'dark', 'onyx', ...CARTOON_THEME_MODES]);
  const CARTOON_THEME_LABELS = Object.freeze({
    toy: '软糖多邻国',
    sticker: '奶油贴纸',
    cel: '赛璐璐漫绘',
    clay: '软陶棉花糖',
    'cozy-dark': '暗夜独立游戏'
  });

  function readExplicitStoredThemeMode() {
    try {
      const v = localStorage.getItem(THEME_STORAGE_KEY);
      if (v === 'white') return 'glass';
      if (VALID_THEME_MODES.has(v)) return v;
    } catch {}
    return '';
  }

  function readStoredThemeMode() {
    return readExplicitStoredThemeMode() || 'onyx';
  }

  function readStoredUiStyle() {
    try {
      const v = localStorage.getItem(UI_STYLE_STORAGE_KEY);
      if (v === 'flat') return 'flat';
    } catch {}
    return 'default';
  }

  function sanitizeGlassOptics(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const num = (v, fb, min, max, roundInt) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return fb;
      const c = Math.min(max, Math.max(min, n));
      return roundInt ? Math.round(c) : Math.round(c * 2) / 2;
    };
    return {
      glassRefraction: num(src.glassRefraction, 33, 0, 60, true),
      glassDispersion: num(src.glassDispersion, 22, 0, 30, true),
      glassBlur: num(src.glassBlur, 2.5, 0, 10, false),
      glassSpecular: src.glassSpecular !== false
    };
  }

  function readStoredGlassOptics() {
    try {
      return sanitizeGlassOptics(JSON.parse(localStorage.getItem(GLASS_OPTICS_STORAGE_KEY) || 'null'));
    } catch {
      return sanitizeGlassOptics(null);
    }
  }

  function writeStoredGlassOptics(s) {
    try {
      localStorage.setItem(GLASS_OPTICS_STORAGE_KEY, JSON.stringify(sanitizeGlassOptics(s)));
    } catch {}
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

  function sanitizeSmoothStreamingConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const num = Number(src.smoothStreamingSpeed);
    const clamped = Number.isFinite(num) ? Math.min(2, Math.max(0.5, num)) : 0.8;
    return {
      smoothStreamingStyle: VALID_STREAM_STYLES.has(src.smoothStreamingStyle) ? src.smoothStreamingStyle : 'liquid',
      smoothStreamingSpeed: Math.round(clamped * 10) / 10,
      smoothStreamingSkipCodeAnim: src.smoothStreamingSkipCodeAnim !== false
    };
  }

  function readStoredSmoothStreamingConfig() {
    try {
      return sanitizeSmoothStreamingConfig(JSON.parse(localStorage.getItem(SMOOTH_STREAMING_CONFIG_STORAGE_KEY) || 'null'));
    } catch {
      return sanitizeSmoothStreamingConfig(null);
    }
  }

  function writeStoredSmoothStreamingConfig(s) {
    try {
      localStorage.setItem(SMOOTH_STREAMING_CONFIG_STORAGE_KEY, JSON.stringify(sanitizeSmoothStreamingConfig(s)));
    } catch {}
  }

  function readStoredSendBubbleStyle() {
    try {
      const v = localStorage.getItem(SEND_BUBBLE_STYLE_STORAGE_KEY);
      if (VALID_SEND_BUBBLE_STYLES.has(v)) return v;
    } catch {}
    return 'glass';
  }

  function writeStoredSendBubbleStyle(style) {
    try {
      const clean = VALID_SEND_BUBBLE_STYLES.has(style) ? style : 'glass';
      localStorage.setItem(SEND_BUBBLE_STYLE_STORAGE_KEY, clean);
    } catch {}
  }

  function readStoredConvSwitchStyle() {
    try {
      const v = localStorage.getItem(CONV_SWITCH_STYLE_STORAGE_KEY);
      if (VALID_CONV_SWITCH_STYLES.has(v)) return v;
    } catch {}
    return 'fade';
  }

  function writeStoredConvSwitchStyle(style) {
    try {
      const clean = VALID_CONV_SWITCH_STYLES.has(style) ? style : 'fade';
      localStorage.setItem(CONV_SWITCH_STYLE_STORAGE_KEY, clean);
    } catch {}
  }

  function readStoredMotionFilterRelief() {
    try {
      const v = localStorage.getItem(MOTION_FILTER_RELIEF_STORAGE_KEY);
      if (v === '0' || v === 'false') return false;
      if (v === '1' || v === 'true') return true;
    } catch {}
    return true;
  }

  function writeStoredMotionFilterRelief(enabled) {
    try {
      localStorage.setItem(MOTION_FILTER_RELIEF_STORAGE_KEY, enabled ? '1' : '0');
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

  function readStoredShowQuotaPill() {
    try {
      const v = localStorage.getItem(QUOTA_PILL_STORAGE_KEY);
      if (v === '0' || v === 'false') return false;
      if (v === '1' || v === 'true') return true;
    } catch {}
    return true;
  }

  function writeStoredShowQuotaPill(enabled) {
    try {
      localStorage.setItem(QUOTA_PILL_STORAGE_KEY, enabled !== false ? '1' : '0');
    } catch {}
  }

  function readStoredGitCommitModel() {
    try {
      const v = String(localStorage.getItem(GIT_COMMIT_MODEL_STORAGE_KEY) || '').trim();
      if (v) return v;
    } catch {}
    return 'gemini-4-hydrogen-low';
  }

  function writeStoredGitCommitModel(modelId) {
    try {
      const clean = String(modelId || '').trim();
      if (clean) localStorage.setItem(GIT_COMMIT_MODEL_STORAGE_KEY, clean);
    } catch {}
  }

  function readStoredGitSelectedRepos() {
    const map = new Map();
    try {
      const raw = JSON.parse(localStorage.getItem(GIT_SELECTED_REPOS_STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return map;
      for (const [k, v] of Object.entries(raw)) {
        const cid = String(k || '').trim();
        const root = String(v || '').trim();
        if (!cid || !root) continue;
        if (map.size >= 64) {
          const oldest = map.keys().next().value;
          if (oldest !== undefined) map.delete(oldest);
        }
        map.set(cid, root);
      }
    } catch {}
    return map;
  }

  function writeStoredGitSelectedRepos(map) {
    try {
      if (!(map instanceof Map)) return;
      const entries = Array.from(map.entries()).slice(-64);
      const obj = {};
      for (const [k, v] of entries) {
        if (k && v) obj[k] = v;
      }
      localStorage.setItem(GIT_SELECTED_REPOS_STORAGE_KEY, JSON.stringify(obj));
    } catch {}
  }

  function sanitizeStoredQuotaGroups(rawGroups) {
    if (!Array.isArray(rawGroups)) return [];
    const out = [];
    for (const g of rawGroups) {
      if (!g || typeof g !== 'object') continue;
      const displayName = String(g.displayName || '').trim() || '模型额度';
      const rawBuckets = Array.isArray(g.buckets) ? g.buckets : [];
      const buckets = [];
      for (const b of rawBuckets) {
        if (!b || typeof b !== 'object') continue;
        const frac = typeof b.remainingFraction === 'number' && Number.isFinite(b.remainingFraction)
          ? Math.max(0, Math.min(1, b.remainingFraction))
          : null;
        const resetTimeMs = typeof b.resetTimeMs === 'number' && Number.isFinite(b.resetTimeMs) && b.resetTimeMs > 0
          ? b.resetTimeMs
          : null;
        buckets.push({
          bucketId: String(b.bucketId || ''),
          window: b.window === 'weekly' || /weekly/i.test(b.bucketId || '') ? 'weekly' : '5h',
          remainingFraction: frac,
          resetTimeMs
        });
      }
      if (buckets.length > 0) {
        out.push({ displayName, buckets });
      }
    }
    return out;
  }

  function readStoredLiveQuotaSnapshot() {
    try {
      const raw = JSON.parse(localStorage.getItem(LIVE_QUOTA_SNAPSHOT_STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return { groups: [], fetchedAt: 0 };
      const fetchedAt = Number(raw.fetchedAt);
      if (!Number.isFinite(fetchedAt) || fetchedAt <= 0) return { groups: [], fetchedAt: 0 };
      const groups = sanitizeStoredQuotaGroups(raw.groups);
      return groups.length ? { groups, fetchedAt } : { groups: [], fetchedAt: 0 };
    } catch {
      return { groups: [], fetchedAt: 0 };
    }
  }

  function writeStoredLiveQuotaSnapshot(groups, fetchedAt) {
    try {
      const ts = Number(fetchedAt);
      if (!Array.isArray(groups) || !groups.length || !Number.isFinite(ts) || ts <= 0) return;
      const sanitized = sanitizeStoredQuotaGroups(groups);
      if (!sanitized.length) return;
      localStorage.setItem(LIVE_QUOTA_SNAPSHOT_STORAGE_KEY, JSON.stringify({ groups: sanitized, fetchedAt: ts }));
    } catch {}
  }

  function getLocalCalendarDateKey(ts = Date.now()) {
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function comparePluginSemver(a, b) {
    const parse = v => {
      const clean = String(v || '').trim().replace(/^v/i, '').split('-')[0];
      const parts = clean.split('.').map(part => {
        const n = Number.parseInt(part, 10);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      });
      return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
    };
    const pa = parse(a);
    const pb = parse(b);
    for (let i = 0; i < 3; i++) {
      if (pa[i] > pb[i]) return 1;
      if (pa[i] < pb[i]) return -1;
    }
    return 0;
  }

  function readStoredPluginUpdateCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(PLUGIN_UPDATE_DAILY_STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return null;
      const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : '';
      const rawCheckedAt = Number(raw.checkedAt);
      const checkedAt = Number.isFinite(rawCheckedAt) && rawCheckedAt > 0 ? rawCheckedAt : 0;
      if (!date && !checkedAt) return null;
      const updateKind = raw.updateKind === 'version' || raw.updateKind === 'commit' ? raw.updateKind : 'none';
      return {
        date,
        checkedAt,
        currentVersion: String(raw.currentVersion || '').trim().replace(/^v/i, ''),
        latestVersion: String(raw.latestVersion || '').trim().replace(/^v/i, ''),
        currentCommit: String(raw.currentCommit || '').trim().toLowerCase(),
        latestCommit: String(raw.latestCommit || '').trim().toLowerCase(),
        updateKind,
        hasUpdate: Boolean(raw.hasUpdate),
        isSymlink: Boolean(raw.isSymlink),
        notes: Array.isArray(raw.notes) ? raw.notes.filter(n => typeof n === 'string' && n.trim()).slice(0, 12) : [],
        notesSource: typeof raw.notesSource === 'string' ? raw.notesSource : 'none'
      };
    } catch {
      return null;
    }
  }

  function writeStoredPluginUpdateCache(payload) {
    try {
      if (!payload || typeof payload !== 'object') return;
      const date = typeof payload.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date)
        ? payload.date
        : getLocalCalendarDateKey();
      const updateKind = payload.updateKind === 'version' || payload.updateKind === 'commit' ? payload.updateKind : 'none';
      const record = {
        date,
        checkedAt: Number(payload.checkedAt) || Date.now(),
        currentVersion: String(payload.currentVersion || '').trim().replace(/^v/i, ''),
        latestVersion: String(payload.latestVersion || '').trim().replace(/^v/i, ''),
        currentCommit: String(payload.currentCommit || '').trim().toLowerCase(),
        latestCommit: String(payload.latestCommit || '').trim().toLowerCase(),
        updateKind,
        hasUpdate: Boolean(payload.hasUpdate),
        isSymlink: Boolean(payload.isSymlink),
        notes: Array.isArray(payload.notes) ? payload.notes.filter(n => typeof n === 'string' && n.trim()).slice(0, 12) : [],
        notesSource: typeof payload.notesSource === 'string' ? payload.notesSource : 'none'
      };
      localStorage.setItem(PLUGIN_UPDATE_DAILY_STORAGE_KEY, JSON.stringify(record));
    } catch {}
  }

  function readStoredGitCommitModels() {
    try {
      const raw = JSON.parse(localStorage.getItem(GIT_COMMIT_MODELS_CACHE_KEY) || 'null');
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) {
        return { at: 0, items: [] };
      }
      const items = [];
      const seen = new Set();
      for (const item of raw.items) {
        if (!item || typeof item !== 'object') continue;
        const id = String(item.id || '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        items.push({ id, label: String(item.label || id).trim() || id });
        if (items.length >= 64) break;
      }
      const at = Number(raw.at);
      return { at: Number.isFinite(at) && at > 0 ? at : 0, items };
    } catch {
      return { at: 0, items: [] };
    }
  }

  function writeStoredGitCommitModels(items, at = Date.now()) {
    try {
      const list = [];
      const seen = new Set();
      for (const item of Array.isArray(items) ? items : []) {
        if (!item || typeof item !== 'object') continue;
        const id = String(item.id || '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        list.push({ id, label: String(item.label || id).trim() || id });
        if (list.length >= 64) break;
      }
      localStorage.setItem(GIT_COMMIT_MODELS_CACHE_KEY, JSON.stringify({ at: Number(at) || Date.now(), items: list }));
    } catch {}
  }

  const storedOrbs = readStoredOrbsSettings();
  const storedGlassOptics = readStoredGlassOptics();
  const storedSmoothStreamingConfig = readStoredSmoothStreamingConfig();
  const storedLiveQuota = readStoredLiveQuotaSnapshot();
  const storedPluginUpdate = readStoredPluginUpdateCache();
  const storedGitCommitModels = readStoredGitCommitModels();

  const state = {
    disposed: false,
    lastRawCss: '',
    settings: {
      enabled: true,
      glassThemeEnabled: true,
      layoutRefinementEnabled: readStoredLayoutRefinement(),
      smoothStreamingEnabled: readStoredSmoothStreaming(),
      smoothStreamingStyle: storedSmoothStreamingConfig.smoothStreamingStyle,
      smoothStreamingSpeed: storedSmoothStreamingConfig.smoothStreamingSpeed,
      smoothStreamingSkipCodeAnim: storedSmoothStreamingConfig.smoothStreamingSkipCodeAnim,
      sendBubbleStyle: readStoredSendBubbleStyle(),
      convSwitchStyle: readStoredConvSwitchStyle(),
      motionFilterRelief: readStoredMotionFilterRelief(),
      localizeHostUi: readStoredLocalizeHostUi(),
      macAutoRelaunch: true,
      themeMode: readStoredThemeMode(),
      uiStyle: readStoredUiStyle(),
      backdropIntensity: 130,
      glassRefraction: storedGlassOptics.glassRefraction,
      glassDispersion: storedGlassOptics.glassDispersion,
      glassBlur: storedGlassOptics.glassBlur,
      glassSpecular: storedGlassOptics.glassSpecular,
      showContextRing: true,
      showSpeedStats: true,
      showQuotaPill: readStoredShowQuotaPill(),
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
    gitBranchCache: new Map(),
    gitSelectedRepos: readStoredGitSelectedRepos(),
    gitCommitModel: readStoredGitCommitModel(),
    gitCommitJobs: new Map(),
    compactJobs: new Map(),
    gitRpcUnsupported: false,
    lastGitFetchMs: 0,
    activePopover: null, // { kind: 'context'|'speed'|'quota'|'branch', anchorEl, convId, el }
    activeDropdown: null, // { triggerEl, menuEl, onClose }
    activeGallery: null,
    dashboardOpen: false,
    activeTab: 'overview',
    activityMode: 'daily',
    range: 'weeklyQuota',
    dashboardData: null,
    dashboardLoading: false,
    dashboardSilentRefreshing: false,
    lastDashboardFetchMs: 0,
    dashboardError: '',
    pricingRefreshing: false,
    pricingError: '',
    liveQuota: {
      loading: false,
      error: '',
      fetchedAt: storedLiveQuota.fetchedAt,
      notice: '',
      source: storedLiveQuota.groups.length ? 'cache' : 'empty',
      groups: storedLiveQuota.groups
    },
    agyCli: {
      loading: false,
      installing: false,
      checked: false,
      installed: false,
      authenticated: false,
      version: '',
      path: '',
      modelItems: storedGitCommitModels.items,
      modelsFetchedAt: storedGitCommitModels.at,
      modelsLoading: false,
      error: ''
    },
    pluginUpdate: {
      infoLoaded: false,
      checking: false,
      updating: false,
      restarting: false,
      checked: Boolean(storedPluginUpdate && storedPluginUpdate.checkedAt > 0),
      currentVersion: storedPluginUpdate?.currentVersion || '',
      latestVersion: storedPluginUpdate?.latestVersion || '',
      currentCommit: storedPluginUpdate?.currentCommit || '',
      latestCommit: storedPluginUpdate?.latestCommit || '',
      updateKind: storedPluginUpdate?.updateKind || 'none',
      hasUpdate: Boolean(storedPluginUpdate?.hasUpdate),
      isSymlink: Boolean(storedPluginUpdate?.isSymlink),
      notes: Array.isArray(storedPluginUpdate?.notes) ? storedPluginUpdate.notes : [],
      notesSource: storedPluginUpdate?.notesSource || 'none',
      notesExpanded: false,
      checkedAt: storedPluginUpdate?.checkedAt || 0,
      lastCheckedDate: storedPluginUpdate?.date || '',
      error: ''
    },
    searchFilter: '',
    reqModelFilter: 'all',
    reqScopeFilter: 'all',
    reqStatusFilter: 'all',
    reqDayFilter: '',
    reqLimit: 50,
    orbPreviewState: storedOrbs.orbsMode === 'auto' ? 'working' : storedOrbs.orbsMode,
    shellEl: null,
    navBtnEl: null,
    dashboardTabsRo: null,
    pendingRpc: new Map(),
    rpcSeq: 0,
    settingsAppliedOnce: false,
    settingsMutationSeq: 0,
    pendingSettingKeys: new Map(),
    staleSidecarThemeFallback: '',
    awaitingThemePersist: '',
    lastHeartbeatTs: Date.now(),
    missedHeartbeats: 0,
    heartbeatProbing: false,
    mountTimer: null,
    telemetryTimer: null,
    lastTelemetryFetchMs: 0,
    lastObservedConvId: '',
    lastObservedStepCount: -1,
    lastRunningByConv: new Map(),
    lastKnownAccount: '',
    runningProjects: {},
    runningProjectsJson: '{}',
    unreadProjects: {},
    unreadProjectsJson: '{}',
    hasHostUnreadProjects: false,
    localUnreadProjects: {},
    locallyViewedConvMs: new Map(),
    lastRunningProjectsFetchMs: 0,
    receivedRunningProjectsPush: false,
    runningProjectsRpcUnsupported: false,
    sidePanelBusyUntil: 0,
    uiTransitionUntil: 0,
    uiTransitionTimer: null,
    transitionKind: '',
    transitionStartedAt: 0,
    transitionLastMainMutAt: 0,
    transitionQuietFrames: 0,
    transitionSettleRaf: 0,
    idleMountHandle: 0,
    idleMountIsIdle: false,
    idleMountQueue: [],
    convSettledAt: performance.now(),
    lastTrackedConvUrl: '',
    pendingNewConvSendUntil: 0,
    lastSidebarConvNavAt: 0,
    convTransitionFromNewSend: false,
    activeFileMenu: null,
    activeFallbackDrawer: null,
    activeMergeModal: null,
    lastClickedFile: null,
    pendingSearchForUri: null,
    updateStatus: null,
    updatePollTimer: null,
    updateFetching: false,
    updateRpcBackoffUntil: 0,
    updateSessionStartedAt: Date.now(),
    lastUpdateErrorToastAt: 0,
    toastHostEl: null,
    toastEl: null,
    toastTimer: null,
    toastCloseTimer: null,
    toastSyncCleanup: null,
    toastSeq: 0
  };

  const cleanupFns = [];

