  function buildRefreshSvg(spinning = false) {
    return svgEl(
      'svg',
      {
        viewBox: '0 0 16 16',
        width: '14',
        height: '14',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.6',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        className: spinning ? 'aglg-spin' : undefined,
        'aria-hidden': 'true'
      },
      svgEl('path', { d: 'M13.5 8a5.5 5.5 0 1 1-1.45-3.72' }),
      svgEl('path', { d: 'M13.5 3.1v2.9h-2.9' })
    );
  }

  function getModelFamily(name) {
    const s = String(name || '');
    if (/claude/i.test(s)) return 'claude';
    if (/gpt|\bo[134]\b|openai/i.test(s)) return 'gpt';
    return 'gemini';
  }

  function buildSearchSvg() {
    return svgEl(
      'svg',
      {
        viewBox: '0 0 16 16',
        width: '13',
        height: '13',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.7',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        className: 'aglg-req-search-icon',
        'aria-hidden': 'true'
      },
      svgEl('circle', { cx: '7', cy: '7', r: '4.5' }),
      svgEl('path', { d: 'm10.5 10.5 3 3' })
    );
  }

  function buildDataContextBar(data, summaryNode) {
    const rw = data?.rangeWindow;
    let rangeTitle = '切换统计周期';
    if (rw && rw.startMs > 0) {
      const prefix = rw.source === 'live-quota' ? '本轮周期 · ' : '';
      rangeTitle = `统计周期（${prefix}${fmtTime(rw.startMs)} 起）`;
    } else if (state.range === 'all') {
      rangeTitle = '统计周期（全量历史）';
    }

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
    rangeSelect.title = rangeTitle;

    const refreshBtn = el('button', {
      type: 'button',
      className: 'aglg-btn aglg-btn-icon',
      disabled: state.dashboardLoading,
      title: '刷新本地统计数据',
      'aria-label': '刷新数据',
      onClick: () => void loadDashboardData()
    }, buildRefreshSvg(state.dashboardLoading));

    return el('div', { className: 'aglg-view-bar' },
      el('div', { className: 'aglg-view-meta' }, summaryNode),
      el('div', { className: 'aglg-view-actions' }, rangeSelect, refreshBtn)
    );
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

  function buildArrowRightSvg() {
    return svgEl(
      'svg',
      {
        viewBox: '0 0 16 16',
        width: '12',
        height: '12',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.8',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      },
      svgEl('path', { d: 'M3.5 8h9' }),
      svgEl('path', { d: 'M8.5 4l4 4-4 4' })
    );
  }

  function triggerSwitchSwell(btn) {
    if (!btn || isReducedMotion()) return;
    btn.dataset.aglgSwelling = '1';
    clearTimeout(btn.__aglgSwellTimer);
    btn.__aglgSwellTimer = setTimeout(() => {
      delete btn.dataset.aglgSwelling;
    }, 220);
  }

  function createDropletActionButton({
    label,
    busyLabel = label,
    busy = false,
    prevBusy = undefined,
    disabled = false,
    primary = false,
    onClick,
    orbTitle = ''
  }) {
    const startMerged = prevBusy !== undefined ? Boolean(prevBusy) : Boolean(busy);
    const shouldAnimateMerge = prevBusy !== undefined && Boolean(prevBusy) !== Boolean(busy) && !isReducedMotion();
    const labelSpan = el('span', { className: shouldAnimateMerge ? 'aglg-text-swap' : undefined }, busy ? busyLabel : label);
    const mainBtn = el('button', {
      type: 'button',
      className: primary ? 'aglg-btn aglg-btn-primary' : 'aglg-btn',
      disabled,
      onClick
    },
      busy ? buildRefreshSvg(true) : null,
      labelSpan
    );
    const orbBtn = el('button', {
      type: 'button',
      className: primary ? 'aglg-action-droplet-orb is-primary' : 'aglg-action-droplet-orb',
      disabled: disabled || busy,
      tabIndex: busy ? -1 : 0,
      'aria-hidden': busy ? 'true' : undefined,
      'aria-label': orbTitle || label,
      title: orbTitle || label,
      onClick
    }, buildArrowRightSvg());
    const wrap = el('span', {
      className: 'aglg-action-droplet-wrap',
      'data-merged': startMerged ? '1' : '0'
    }, mainBtn, orbBtn);
    if (shouldAnimateMerge) {
      requestAnimationFrame(() => {
        if (wrap.isConnected) wrap.dataset.merged = busy ? '1' : '0';
      });
    }
    return wrap;
  }

  function syncSlidingPill(containerEl, { animateSwell = false } = {}) {
    if (!containerEl) return;
    const active = containerEl.querySelector('[aria-selected="true"], [aria-pressed="true"]');
    if (!active) return;
    const nextX = active.offsetLeft;
    const prevX = containerEl.__aglgPrevPillX;
    if (
      animateSwell
      && containerEl.dataset.pillReady === 'true'
      && prevX !== undefined
      && Math.abs(prevX - nextX) > 1
      && !isReducedMotion()
    ) {
      containerEl.dataset.pillTraveling = '1';
      clearTimeout(containerEl.__aglgTravelTimer);
      containerEl.__aglgTravelTimer = setTimeout(() => {
        delete containerEl.dataset.pillTraveling;
      }, 210);
    }
    containerEl.__aglgPrevPillX = nextX;
    containerEl.style.setProperty('--pill-x', `${nextX}px`);
    containerEl.style.setProperty('--pill-y', `${active.offsetTop}px`);
    containerEl.style.setProperty('--pill-w', `${active.offsetWidth}px`);
    containerEl.style.setProperty('--pill-h', `${active.offsetHeight}px`);
    containerEl.style.setProperty('--pill-opacity', '1');
    if (containerEl.dataset.pillReady !== 'true') {
      requestAnimationFrame(() => {
        if (containerEl.isConnected) containerEl.dataset.pillReady = 'true';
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

  function dashboardDataSig(d) {
    if (!d || typeof d !== 'object') return '';
    const ov = d.overview || {};
    const topReq = d.requests?.[0];
    const pools = d.quotaPools || {};
    const poolSig = ['gemini', 'claude', 'argon']
      .map(k => `${pools[k]?.requests || 0}:${pools[k]?.totalTokens || 0}:${pools[k]?.startMs || 0}`)
      .join(',');
    return [
      d.range || '',
      d.rangeStartMs || 0,
      ov.requests || 0,
      ov.totalInputTokens || 0,
      ov.totalCacheReadTokens || 0,
      ov.totalOutputTokens || 0,
      ov.avgSpeed ?? '',
      Number(ov.totalUsd || 0).toFixed(4),
      topReq?.id || '',
      topReq?.timestampMs || 0,
      d.pricing?.checkedAt || '',
      poolSig
    ].join('|');
  }

  function isUserEditingDashboardInputs() {
    if (state.activeDropdown) return true;
    const active = document.activeElement;
    if (!active || !state.shellEl?.contains?.(active)) return false;
    return active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || Boolean(active.isContentEditable);
  }

  async function loadDashboardData({ silent = false } = {}) {
    if (state.disposed) return;
    if (silent) {
      if (!state.dashboardOpen || state.dashboardLoading || state.dashboardSilentRefreshing || state.pricingRefreshing) {
        return;
      }
      state.dashboardSilentRefreshing = true;
      state.lastDashboardFetchMs = Date.now();
      try {
        if (state.liveQuota.source !== 'store' && typeof syncLiveQuotaFromStore === 'function') {
          syncLiveQuotaFromStore({ silent: true });
        }
        const { weeklyStartMs, weeklyPoolStarts } = getLiveWeeklyWindows();
        const nextData = await callHost('telemetry.dashboard', {
          range: state.range,
          weeklyStartMs,
          weeklyPoolStarts
        });
        if (state.disposed || !nextData) return;
        const prevSig = dashboardDataSig(state.dashboardData);
        const nextSig = dashboardDataSig(nextData);
        state.dashboardData = nextData;
        state.dashboardError = '';
        if (
          state.dashboardOpen
          && prevSig !== nextSig
          && state.activeTab !== 'settings'
          && !isUserEditingDashboardInputs()
        ) {
          renderDashboardViewportOnly();
        }
      } catch {
        // Silent refresh never overwrites existing view with transient errors
      } finally {
        state.dashboardSilentRefreshing = false;
      }
      return;
    }

    state.dashboardLoading = true;
    state.dashboardError = '';
    state.lastDashboardFetchMs = Date.now();
    if (!state.dashboardData) {
      renderDashboard();
    }
    try {
      if (typeof syncLiveQuotaFromStore === 'function') {
        syncLiveQuotaFromStore({ silent: true });
      }
      if (state.activeTab === 'monitor') {
        void requestLiveQuotaRefresh();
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
      state.lastDashboardFetchMs = Date.now();
      if (state.dashboardOpen) renderDashboard();
    }
  }

  function findHostProviders() {
    const src = document.querySelector('[aria-label="Message input"], [data-agy-original-aria-label="Message input"]')
      || document.querySelector('a[href="/customizations"]')
      || document.querySelector('#root')?.firstElementChild
      || document.body?.firstElementChild;
    if (!src) return [];
    const fiber = getReactFiber(src);
    if (!fiber) return [];
    const providers = [];
    for (let node = fiber; node; node = node.return) {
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

  let hostQuotaStore = null;
  let unsubscribeHostQuotaStore = null;
  let lastHostQuotaEntryRef = null;
  let lastHostQuotaStamp = 0;
  let hostQuotaSyncScheduled = false;
  let liveQuotaRefreshPromise = null;

  function findHostReduxStore() {
    const providers = findHostProviders();
    return providers.map(v => v?.store).find(s => typeof s?.getState === 'function') || null;
  }

  function extractQuotaSnapshotFromStore(store) {
    const queries = store?.getState?.()?.modelQuotaApi?.queries;
    if (!queries || typeof queries !== 'object') return null;

    const pickGroups = entry => {
      const g = entry?.data?.groups || entry?.data?.response?.groups;
      return Array.isArray(g) && g.length > 0 ? g : null;
    };

    const allEntry = queries.all;
    const allGroups = pickGroups(allEntry);
    if (allGroups) {
      return {
        rawGroups: allGroups,
        fetchedAt: Number(allEntry?.fulfilledTimeStamp) || 0,
        entryRef: allEntry
      };
    }

    let bestEntry = null;
    let bestGroups = null;
    let bestTs = -1;
    for (const entry of Object.values(queries)) {
      const rawGroups = pickGroups(entry);
      if (!rawGroups) continue;
      const ts = Number(entry?.fulfilledTimeStamp) || 0;
      if (!bestEntry || ts > bestTs) {
        bestEntry = entry;
        bestGroups = rawGroups;
        bestTs = ts;
      }
    }
    if (!bestEntry || !bestGroups) return null;
    return {
      rawGroups: bestGroups,
      fetchedAt: bestTs > 0 ? bestTs : 0,
      entryRef: bestEntry
    };
  }

  function quotaGroupsSig(groups) {
    if (!Array.isArray(groups) || !groups.length) return '';
    return groups.map(g => {
      const buckets = (Array.isArray(g.buckets) ? g.buckets : [])
        .map(b => `${b.bucketId || ''}:${b.window || ''}:${b.remainingFraction ?? ''}:${b.resetTimeMs ?? ''}`)
        .join(',');
      return `${g.displayName || ''}[${buckets}]`;
    }).join('|');
  }

  function disposeHostQuotaSubscription() {
    const unsub = unsubscribeHostQuotaStore;
    hostQuotaStore = null;
    unsubscribeHostQuotaStore = null;
    lastHostQuotaEntryRef = null;
    lastHostQuotaStamp = 0;
    hostQuotaSyncScheduled = false;
    if (typeof unsub === 'function') {
      try { unsub(); } catch {}
    }
  }

  function ensureHostQuotaSubscription() {
    if (state.disposed) return null;
    const store = findHostReduxStore();
    if (!store) return null;
    if (store === hostQuotaStore && unsubscribeHostQuotaStore) {
      return store;
    }
    disposeHostQuotaSubscription();
    hostQuotaStore = store;
    if (typeof store.subscribe === 'function') {
      unsubscribeHostQuotaStore = store.subscribe(() => {
        if (state.disposed) return;
        const snap = extractQuotaSnapshotFromStore(store);
        if (!snap) return;
        if (snap.entryRef === lastHostQuotaEntryRef && snap.fetchedAt === lastHostQuotaStamp) {
          return;
        }
        lastHostQuotaEntryRef = snap.entryRef;
        lastHostQuotaStamp = snap.fetchedAt;
        if (!hostQuotaSyncScheduled) {
          hostQuotaSyncScheduled = true;
          queueMicrotask(() => {
            hostQuotaSyncScheduled = false;
            if (!state.disposed) {
              syncLiveQuotaFromStore({ silent: true, notifyUnchanged: false });
            }
          });
        }
      });
    }
    return store;
  }

  function getPostSyncLocalUsage(fetchedAt) {
    const ts = Number(fetchedAt) || 0;
    const reqs = state.dashboardData?.requests;
    if (!(ts > 0) || !Array.isArray(reqs) || !reqs.length) return { count: 0, usd: 0 };
    let count = 0;
    let usd = 0;
    for (const r of reqs) {
      if ((Number(r?.timestampMs) || 0) > ts) {
        count++;
        usd += Number(r?.totalUsd) || 0;
      }
    }
    return { count, usd };
  }

  function notifyLiveQuotaSubscribers({ rerender = true } = {}) {
    if (state.disposed) return;
    if (rerender) {
      for (const group of document.querySelectorAll('[data-aglg-root="composer"]')) {
        if (typeof updateComposerGroup === 'function') {
          updateComposerGroup(group, group.dataset.convId || '');
        }
      }
      if (state.activePopover?.kind === 'quota' && state.activePopover.el?.isConnected && typeof renderPopoverContent === 'function') {
        renderPopoverContent(state.activePopover.el, 'quota', state.activePopover.convId);
      }
      if (state.dashboardOpen && state.activeTab === 'monitor') {
        renderDashboardViewportOnly();
      }
    }
  }

  function applyLiveQuotaSnapshot(rawOrNormalizedGroups, fetchedAt, source, { isNormalized = false, notifyUnchanged = false } = {}) {
    if (state.disposed) return { synced: false, updated: false };
    const groups = isNormalized
      ? (Array.isArray(rawOrNormalizedGroups) ? rawOrNormalizedGroups : [])
      : normalizeQuotaGroups(rawOrNormalizedGroups);
    if (!groups.length) return { synced: false, updated: false };

    const prevHadGroups = state.liveQuota.groups.length > 0;
    const prevSig = quotaGroupsSig(state.liveQuota.groups);
    const nextSig = quotaGroupsSig(groups);
    const nextFetchedAt = Number(fetchedAt) || state.liveQuota.fetchedAt || Date.now();
    const changed = prevSig !== nextSig
      || state.liveQuota.fetchedAt !== nextFetchedAt
      || state.liveQuota.source !== source;

    state.liveQuota.groups = groups;
    state.liveQuota.fetchedAt = nextFetchedAt;
    state.liveQuota.source = source;
    state.liveQuota.error = '';
    state.liveQuota.loading = false;
    if (changed) {
      state.liveQuota.notice = '';
      writeStoredLiveQuotaSnapshot(groups, nextFetchedAt);
    }

    notifyLiveQuotaSubscribers({ rerender: changed || notifyUnchanged });

    if (
      state.dashboardOpen
      && (!prevHadGroups || state.dashboardData?.rangeWindow?.source === 'rolling-7d')
      && !state.dashboardLoading
      && !state.dashboardSilentRefreshing
    ) {
      queueMicrotask(() => {
        if (!state.disposed && state.dashboardOpen) {
          void loadDashboardData({ silent: true });
        }
      });
    }
    return { synced: true, updated: changed };
  }

  function syncLiveQuotaFromStore({ silent = true, notifyUnchanged = false } = {}) {
    if (state.disposed) return { synced: false, updated: false };
    const store = ensureHostQuotaSubscription();
    const snap = extractQuotaSnapshotFromStore(store);
    const groups = snap ? normalizeQuotaGroups(snap.rawGroups) : [];

    if (groups.length > 0) {
      lastHostQuotaEntryRef = snap.entryRef;
      lastHostQuotaStamp = snap.fetchedAt;
      const nextFetchedAt = snap.fetchedAt || state.liveQuota.fetchedAt || Date.now();
      if (
        state.liveQuota.groups.length > 0
        && (state.liveQuota.source === 'cli' || state.liveQuota.source === 'host')
        && nextFetchedAt <= (state.liveQuota.fetchedAt || 0)
      ) {
        state.liveQuota.loading = false;
        return { synced: true, updated: false };
      }
      return applyLiveQuotaSnapshot(groups, nextFetchedAt, 'store', { isNormalized: true, notifyUnchanged });
    }

    state.liveQuota.loading = false;
    state.liveQuota.error = '';
    if (!silent && !state.liveQuota.groups.length) {
      if (state.dashboardOpen && state.activeTab === 'monitor') {
        renderDashboardViewportOnly();
      }
    }
    return { synced: false, updated: false };
  }

  async function requestLiveQuotaRefresh() {
    if (state.disposed || document.hidden || !isPluginUiActive()) return false;
    if (liveQuotaRefreshPromise) return liveQuotaRefreshPromise;

    state.liveQuota.loading = true;
    state.liveQuota.error = '';
    if (
      (state.activePopover?.kind === 'quota' && state.activePopover.el?.isConnected)
      || (state.dashboardOpen && state.activeTab === 'monitor')
    ) {
      notifyLiveQuotaSubscribers({ rerender: true });
    }

    liveQuotaRefreshPromise = (async () => {
      try {
        try {
          const cliRes = await callHost('cli.usage', {}, 15000);
          if (state.disposed) return false;
          if (cliRes?.ok && Array.isArray(cliRes.groups) && cliRes.groups.length > 0) {
            applyLiveQuotaSnapshot(cliRes.groups, cliRes.fetchedAt || Date.now(), 'cli', { isNormalized: true, notifyUnchanged: true });
            return true;
          }
        } catch {}

        if (state.disposed) return false;
        try {
          const providers = findHostProviders();
          const svc = providers.find(v => typeof v?.retrieveUserQuotaSummary === 'function')
            || providers.find(v => typeof v?.forkConversation === 'function')
            || null;
          const ccs = providers.find(v => typeof v?.core?.cloudCodeService?.retrieveUserQuotaSummary === 'function')?.core?.cloudCodeService
            || providers.find(v => typeof v?.cloudCodeService?.retrieveUserQuotaSummary === 'function')?.cloudCodeService
            || null;

          let reply = null;
          if (typeof svc?.retrieveUserQuotaSummary === 'function') {
            reply = await svc.retrieveUserQuotaSummary({ forceRefresh: true });
          } else if (typeof ccs?.retrieveUserQuotaSummary === 'function') {
            reply = await ccs.retrieveUserQuotaSummary(true);
          }
          if (state.disposed) return false;
          const rawGroups = reply?.response?.groups || reply?.groups || [];
          const normalized = normalizeQuotaGroups(rawGroups);
          if (normalized.length > 0) {
            applyLiveQuotaSnapshot(normalized, Number(reply?.fetchedAt) || Date.now(), 'host', { isNormalized: true, notifyUnchanged: true });
            return true;
          }
        } catch {}

        if (!state.disposed) {
          syncLiveQuotaFromStore({ silent: true });
        }
        return false;
      } finally {
        state.liveQuota.loading = false;
        liveQuotaRefreshPromise = null;
        if (!state.disposed) {
          notifyLiveQuotaSubscribers({ rerender: true });
        }
      }
    })();

    return liveQuotaRefreshPromise;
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
    const targetTab = (tabId === 'requests' || tabId === 'quota')
      ? 'monitor'
      : (tabId === 'pricing' ? 'settings' : tabId);
    const hasRequestFilters = Boolean(filters.model || filters.scope || filters.status || filters.day);
    if (targetTab === 'monitor' && hasRequestFilters) {
      state.reqModelFilter = filters.model ?? 'all';
      state.reqScopeFilter = filters.scope ?? 'all';
      state.reqStatusFilter = filters.status ?? 'all';
      state.reqDayFilter = filters.day ?? '';
      state.reqLimit = 50;
    }
    state.activeTab = targetTab;
    const panel = state.shellEl?.querySelector('.aglg-panel');
    const tabsEl = panel?.querySelector('.aglg-tabs');
    if (tabsEl) {
      const changed = tabsEl.querySelector('[aria-selected="true"]')?.dataset?.tabId !== targetTab;
      for (const b of tabsEl.querySelectorAll('.aglg-tab')) {
        b.setAttribute('aria-selected', b.dataset.tabId === targetTab ? 'true' : 'false');
      }
      syncSlidingPill(tabsEl, { animateSwell: changed });
    }
    if (targetTab === 'monitor') {
      syncLiveQuotaFromStore({ silent: true });
    }
    renderDashboardViewportOnly({ animateTab: true });
    if (targetTab === 'monitor' && hasRequestFilters) {
      requestAnimationFrame(() => {
        const reqTarget = state.shellEl?.querySelector('.aglg-viewport [data-aglg-monitor-requests]');
        reqTarget?.scrollIntoView?.({ behavior: isReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      });
    }
  }

  function syncAgyCliSettingsUi() {
    if (state.dashboardOpen && state.activeTab === 'settings') {
      syncSettingsTabControls();
    }
  }

  async function fetchAgyCliStatus(force = false) {
    if (state.disposed || state.agyCli.loading) return;
    state.agyCli.loading = true;
    if (force) state.agyCli.error = '';
    syncAgyCliSettingsUi();
    try {
      const res = await callHost('cli.status', { force: Boolean(force) }, 15000);
      state.agyCli.checked = true;
      state.agyCli.installed = Boolean(res?.installed);
      state.agyCli.authenticated = Boolean(res?.authenticated);
      state.agyCli.version = String(res?.version || '');
      state.agyCli.path = String(res?.path || '');
      state.agyCli.installing = Boolean(res?.installing);
      state.agyCli.error = String(res?.installError || '');
    } catch (err) {
      const raw = String(err?.message || '');
      state.agyCli.checked = true;
      state.agyCli.error = /Unknown RPC method:\s*cli\.status/i.test(raw)
        ? '后台服务尚未加载 CLI 接口，请在插件管理中关闭再重新开启 Vantage'
        : (raw || '检测 Antigravity CLI 状态失败');
    } finally {
      state.agyCli.loading = false;
      syncAgyCliSettingsUi();
    }
  }

  async function handleInstallAgyCli() {
    if (state.disposed || state.agyCli.installing) return;
    state.agyCli.installing = true;
    state.agyCli.error = '';
    syncAgyCliSettingsUi();
    try {
      const res = await callHost('cli.install', {}, 130000);
      if (res?.status) {
        state.agyCli.checked = true;
        state.agyCli.installed = Boolean(res.status.installed);
        state.agyCli.authenticated = Boolean(res.status.authenticated);
        state.agyCli.version = String(res.status.version || '');
        state.agyCli.path = String(res.status.path || '');
      }
      if (res?.ok) {
        state.agyCli.error = '';
        showToast(state.agyCli.authenticated ? 'Antigravity CLI 安装成功，已就绪' : 'Antigravity CLI 安装成功，请点击「终端登录」完成认证');
      } else {
        state.agyCli.error = String(res?.error || '安装 Antigravity CLI 失败');
        showToast(state.agyCli.error, true);
      }
    } catch (err) {
      const raw = String(err?.message || '');
      state.agyCli.error = /Unknown RPC method:\s*cli\.install/i.test(raw)
        ? '后台服务尚未加载 CLI 安装接口，请在插件管理中重开 Vantage'
        : (raw || '安装 Antigravity CLI 失败');
      showToast(state.agyCli.error, true);
    } finally {
      state.agyCli.installing = false;
      syncAgyCliSettingsUi();
    }
  }

  async function handleOpenAgyCliLogin() {
    if (state.disposed) return;
    state.agyCli.error = '';
    syncAgyCliSettingsUi();
    try {
      const res = await callHost('cli.login', {}, 10000);
      if (res?.ok) {
        showToast('已在终端打开 agy，完成登录后点「重新检测」即可');
      } else {
        state.agyCli.error = String(res?.error || '打开终端登录失败');
        showToast(state.agyCli.error, true);
      }
    } catch (err) {
      state.agyCli.error = String(err?.message || '打开终端登录失败');
      showToast(state.agyCli.error, true);
    } finally {
      syncAgyCliSettingsUi();
    }
  }

  const PLUGIN_UPDATE_STARTUP_COOLDOWN_MS = 30 * 60 * 1000;
  const PLUGIN_UPDATE_PERIODIC_INTERVAL_MS = 4 * 60 * 60 * 1000;
  const PLUGIN_UPDATE_RETRY_DELAYS_MS = [15_000, 60_000, 180_000];
  let dailyPluginUpdateTimer = null;
  let autoPluginUpdateScheduled = false;
  let autoPluginUpdateDone = false;
  let autoPluginUpdateRetries = 0;

  function clearDailyPluginUpdateTimer() {
    if (dailyPluginUpdateTimer !== null) {
      clearTimeout(dailyPluginUpdateTimer);
      dailyPluginUpdateTimer = null;
    }
  }

  function formatPluginUpdateTarget(up = state.pluginUpdate) {
    const ver = String(up?.latestVersion || up?.currentVersion || '').trim();
    const sha = String(up?.latestCommit || '').trim();
    if (up?.updateKind === 'commit' && sha) {
      return ver ? `v${ver} (${sha.slice(0, 7)})` : sha.slice(0, 7);
    }
    return ver ? `v${ver}` : '';
  }

  function getPluginUpdateNotifyKey(up = state.pluginUpdate) {
    const ver = String(up?.latestVersion || '').trim();
    const sha = String(up?.latestCommit || '').trim().slice(0, 7);
    if (!ver && !sha) return '';
    return sha ? `${ver}@${sha}` : ver;
  }

  function maybeNotifyPluginUpdateToast(up = state.pluginUpdate) {
    if (!up?.hasUpdate || state.disposed || up.updating || up.restarting) return;
    const key = getPluginUpdateNotifyKey(up);
    if (!key || up.lastNotifiedKey === key) return;
    up.lastNotifiedKey = key;
    persistPluginUpdateCache(up);
    const target = formatPluginUpdateTarget(up) || '新版本';
    const action = up.isSymlink ? '本地开发模式可 git pull 更新' : '可在左侧栏或设置中一键更新';
    showToast(`发现 Vantage 新版本 ${target}，${action}`);
  }

  function syncSidebarUpdateBadge() {
    const up = state.pluginUpdate;
    const navBtn = (state.navBtnEl && state.navBtnEl.isConnected)
      ? state.navBtnEl
      : document.querySelector('[data-testid="aglg-sidebar-nav-btn"]');
    const badge = navBtn?.querySelector?.('[data-aglg-nav-update="1"]');
    if (!badge) return;

    const busy = Boolean(up.updating || up.restarting);
    const show = Boolean(busy || (up.hasUpdate && (up.latestVersion || up.latestCommit)));
    badge.hidden = !show;
    if (!show) {
      delete badge.dataset.state;
      badge.removeAttribute('aria-busy');
      badge.removeAttribute('title');
      badge.removeAttribute('aria-label');
      return;
    }

    const targetLabel = formatPluginUpdateTarget(up);
    if (busy) {
      badge.dataset.state = 'updating';
      badge.setAttribute('aria-busy', 'true');
      const ver = targetLabel || (up.currentVersion ? `v${up.currentVersion}` : '');
      const tip = up.restarting
        ? (ver ? `已更新至 ${ver}，正在重启 Antigravity...` : '已更新，正在重启 Antigravity...')
        : (ver ? `正在更新至 ${ver}...` : '正在更新...');
      badge.title = tip;
      badge.setAttribute('aria-label', tip);
      return;
    }

    badge.dataset.state = up.isSymlink ? 'symlink' : 'idle';
    badge.removeAttribute('aria-busy');
    const hoverLabel = badge.querySelector('.aglg-nav-update-text-hover');
    if (hoverLabel) {
      hoverLabel.textContent = up.isSymlink ? '查看更新' : '更新并重启';
    }
    const firstNote = Array.isArray(up.notes) && up.notes.length ? String(up.notes[0] || '').trim() : '';
    const actionHint = up.isSymlink ? '本地开发模式，点击查看更新' : '点击更新并重启';
    const labelText = targetLabel || '新版本';
    const tip = firstNote
      ? `发现新版本 ${labelText}：${firstNote}（${actionHint}）`
      : `发现新版本 ${labelText}，${actionHint}`;
    badge.title = tip;
    badge.setAttribute('aria-label', `发现新版本 ${labelText}，${actionHint}`);
  }

  function persistPluginUpdateCache(up = state.pluginUpdate) {
    if (typeof writeStoredPluginUpdateCache !== 'function') return;
    writeStoredPluginUpdateCache({
      date: up.lastCheckedDate || getLocalCalendarDateKey(),
      checkedAt: up.checkedAt || Date.now(),
      currentVersion: up.currentVersion,
      latestVersion: up.latestVersion,
      currentCommit: up.currentCommit,
      latestCommit: up.latestCommit,
      updateKind: up.updateKind,
      hasUpdate: up.hasUpdate,
      isSymlink: up.isSymlink,
      notes: up.notes,
      notesSource: up.notesSource,
      lastNotifiedKey: up.lastNotifiedKey
    });
  }

  async function fetchPluginUpdateInfo() {
    if (state.disposed || state.pluginUpdate.infoLoaded) return;
    try {
      const res = await callHost('pluginUpdate.info', {}, 8000);
      if (res && !state.disposed) {
        const up = state.pluginUpdate;
        up.infoLoaded = true;
        up.currentVersion = String(res.currentVersion || '');
        up.currentCommit = String(res.currentCommit || up.currentCommit || '').trim().toLowerCase();
        up.isSymlink = Boolean(res.isSymlink);
        const sameOrOlderVer = Boolean(
          up.currentVersion
          && up.latestVersion
          && typeof comparePluginSemver === 'function'
          && comparePluginSemver(up.latestVersion, up.currentVersion) <= 0
        );
        const commitAlreadyApplied = !up.latestCommit || (Boolean(up.currentCommit) && up.currentCommit === up.latestCommit);
        if (up.hasUpdate && sameOrOlderVer && commitAlreadyApplied) {
          up.hasUpdate = false;
          up.updateKind = 'none';
          persistPluginUpdateCache(up);
        } else if (up.hasUpdate) {
          maybeNotifyPluginUpdateToast(up);
        }
      }
    } catch {}
    syncSidebarUpdateBadge();
    syncAgyCliSettingsUi();
  }

  async function handleCheckPluginUpdate({ silent = false } = {}) {
    const up = state.pluginUpdate;
    if (state.disposed || up.checking || up.updating || up.restarting) return false;
    up.checking = true;
    if (!silent) up.error = '';
    syncAgyCliSettingsUi();
    let ok = false;
    try {
      const res = await callHost('pluginUpdate.check', {}, 20000);
      if (state.disposed) return false;
      up.infoLoaded = true;
      up.checked = true;
      up.currentVersion = String(res?.currentVersion || up.currentVersion || '');
      up.latestVersion = String(res?.latestVersion || '');
      up.currentCommit = String(res?.currentCommit || up.currentCommit || '').trim().toLowerCase();
      up.latestCommit = String(res?.latestCommit || '').trim().toLowerCase();
      up.hasUpdate = Boolean(res?.hasUpdate);
      up.updateKind = String(res?.updateKind || (up.hasUpdate ? 'version' : 'none'));
      up.isSymlink = Boolean(res?.isSymlink);
      up.notes = Array.isArray(res?.notes) ? res.notes : [];
      up.notesSource = String(res?.notesSource || 'none');
      up.notesExpanded = false;
      up.checkedAt = Number(res?.checkedAt || Date.now());
      up.lastCheckedDate = getLocalCalendarDateKey();
      up.error = '';
      persistPluginUpdateCache(up);
      if (silent && up.hasUpdate) {
        maybeNotifyPluginUpdateToast(up);
      } else if (!silent && !up.hasUpdate && up.latestVersion) {
        showToast(`当前已是最新版本 v${up.latestVersion}`);
      }
      ok = true;
    } catch (err) {
      if (!silent) {
        const raw = String(err?.message || '');
        up.error = /Unknown RPC method:\s*pluginUpdate\.check/i.test(raw)
          ? '后台服务尚未加载更新接口，请在插件管理中重开 Vantage'
          : (raw || '检查更新失败');
        showToast(up.error, true);
      }
    } finally {
      up.checking = false;
      syncSidebarUpdateBadge();
      syncAgyCliSettingsUi();
    }
    return ok;
  }

  async function handleApplyPluginUpdate() {
    const up = state.pluginUpdate;
    if (state.disposed || up.updating || up.restarting || !up.hasUpdate || up.isSymlink) return;
    up.updating = true;
    up.error = '';
    syncSidebarUpdateBadge();
    syncAgyCliSettingsUi();
    try {
      const res = await callHost('pluginUpdate.apply', {}, 120000);
      if (res?.ok) {
        const nextVer = String(res.updatedVersion || up.latestVersion || '');
        const nextCommit = String(res.updatedCommit || up.latestCommit || up.currentCommit || '').trim().toLowerCase();
        up.currentVersion = nextVer || up.currentVersion;
        up.latestVersion = nextVer || up.latestVersion;
        up.currentCommit = nextCommit;
        up.latestCommit = nextCommit;
        up.updateKind = 'none';
        up.hasUpdate = false;
        up.restarting = Boolean(res.relaunched);
        up.error = '';
        persistPluginUpdateCache(up);
        showToast(
          res.relaunched
            ? `已更新至 v${nextVer}，正在重启 Antigravity...`
            : `已更新至 v${nextVer}，请手动重启 Antigravity 使新版本生效`
        );
      } else {
        up.error = String(res?.error || '更新失败');
        showToast(up.error, true);
      }
    } catch (err) {
      const raw = String(err?.message || '');
      up.error = /Unknown RPC method:\s*pluginUpdate\.apply/i.test(raw)
        ? '后台服务尚未加载更新接口，请在插件管理中重开 Vantage'
        : (raw || '更新失败');
      showToast(up.error, true);
    } finally {
      up.updating = false;
      syncSidebarUpdateBadge();
      syncAgyCliSettingsUi();
    }
  }

  async function runAutoPluginUpdateCheck() {
    if (state.disposed || !isPluginUiActive()) return;
    const ok = await handleCheckPluginUpdate({ silent: true });
    if (state.disposed) return;
    if (ok) {
      autoPluginUpdateDone = true;
      autoPluginUpdateRetries = 0;
      return;
    }
    if (autoPluginUpdateRetries < PLUGIN_UPDATE_RETRY_DELAYS_MS.length) {
      const delayMs = PLUGIN_UPDATE_RETRY_DELAYS_MS[autoPluginUpdateRetries++];
      clearDailyPluginUpdateTimer();
      dailyPluginUpdateTimer = setTimeout(() => {
        dailyPluginUpdateTimer = null;
        void runAutoPluginUpdateCheck();
      }, delayMs);
      return;
    }
    autoPluginUpdateDone = true;
  }

  function scheduleDailyPluginUpdateCheck() {
    if (autoPluginUpdateScheduled || state.disposed || !isPluginUiActive()) return;
    autoPluginUpdateScheduled = true;
    const stored = typeof readStoredPluginUpdateCache === 'function' ? readStoredPluginUpdateCache() : null;
    if (stored?.checkedAt > 0 && Date.now() - stored.checkedAt < PLUGIN_UPDATE_STARTUP_COOLDOWN_MS) {
      autoPluginUpdateDone = true;
      if (stored.hasUpdate) {
        void fetchPluginUpdateInfo();
      } else {
        syncSidebarUpdateBadge();
      }
      return;
    }
    clearDailyPluginUpdateTimer();
    dailyPluginUpdateTimer = setTimeout(() => {
      dailyPluginUpdateTimer = null;
      void runAutoPluginUpdateCheck();
    }, 3500);
  }

  function maybeTriggerPeriodicPluginUpdateCheck() {
    if (state.disposed || document.hidden || !isPluginUiActive() || !autoPluginUpdateDone) return;
    const up = state.pluginUpdate;
    if (up.checking || up.updating || up.restarting) return;
    if (Date.now() - (up.checkedAt || 0) < PLUGIN_UPDATE_PERIODIC_INTERVAL_MS) return;
    void handleCheckPluginUpdate({ silent: true });
  }

  function openSettingsTab({ focusUpdate = false } = {}) {
    if (!state.dashboardOpen) {
      state.activeTab = 'settings';
      openDashboard();
    } else {
      drillToTab('settings');
    }
    void fetchAgyCliStatus(false);
    void fetchPluginUpdateInfo();
    if (focusUpdate) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const target = state.shellEl?.querySelector('[data-aglg-setting-section="plugin-update"]');
          if (target) {
            target.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }
        });
      });
    }
  }

  let dashboardOpenRafId = 0;

  function openDashboard() {
    closePopover();
    closeDropdown();
    if (dashboardOpenRafId) {
      cancelAnimationFrame(dashboardOpenRafId);
      dashboardOpenRafId = 0;
    }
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
    // Frame 0: mount lightweight glass shell & header so modal entrance animation starts at 120fps with zero jank
    ensureDashboardPanelShell();

    // Frame 1: hydrate heavy tab DOM (371 heatmap cells / request rows / canvas orbs) & kick off async RPCs
    dashboardOpenRafId = requestAnimationFrame(() => {
      dashboardOpenRafId = 0;
      if (state.disposed || !state.dashboardOpen) return;
      renderDashboardViewportOnly();
      void callHost('settings.get')
        .then(s => {
          if (s && !state.disposed) globalThis.__aglgApplySettings?.(s);
        })
        .catch(() => {});
      void loadDashboardData({ silent: Boolean(state.dashboardData) });
      if (state.activeTab === 'settings') {
        if (!state.agyCli.checked) void fetchAgyCliStatus(false);
        if (!state.pluginUpdate.infoLoaded) void fetchPluginUpdateInfo();
      }
    });
  }

  function closeDashboard(immediate = false) {
    if (dashboardOpenRafId) {
      cancelAnimationFrame(dashboardOpenRafId);
      dashboardOpenRafId = 0;
    }
    closeDropdown(immediate);
    state.dashboardTabsRo?.disconnect?.();
    state.dashboardTabsRo = null;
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

  const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const ACTIVITY_MODES = [
    { id: 'daily', label: '每天' },
    { id: 'weekly', label: '每周' },
    { id: 'cumulative', label: '累计总量' }
  ];
  const ACTIVITY_RANGES = [
    { id: '26w', label: '近 26 周', weeks: 26 },
    { id: '53w', label: '全年 53 周', weeks: 53 }
  ];
  let cumChartSeq = 0;

  function toLocalDayKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function computeHeatmapLevel(tokens, thresholds, allSameActive = false) {
    if (!(tokens > 0) || !thresholds) return 0;
    if (allSameActive) return 3;
    if (tokens <= thresholds[0]) return 1;
    if (tokens <= thresholds[1]) return 2;
    if (tokens <= thresholds[2]) return 3;
    return 4;
  }

  function buildActivityCalendar(dailyList = [], weeksCount = 26) {
    const totalWeeks = weeksCount === 53 ? 53 : 26;
    const byDay = new Map();
    for (const item of dailyList) {
      if (item?.day) byDay.set(item.day, item);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();
    const todayKey = toLocalDayKey(today);

    const start = new Date(today);
    start.setDate(start.getDate() - (totalWeeks - 1) * 7 - start.getDay());

    const weeks = [];
    const activeTokens = [];
    const rawMonthCandidates = [];
    const seenMonths = new Set();

    for (let col = 0; col < totalWeeks; col++) {
      const week = [];
      let monthCandidate = null;
      for (let row = 0; row < 7; row++) {
        const cur = new Date(start);
        cur.setDate(start.getDate() + col * 7 + row);
        const isFuture = cur.getTime() > todayMs;
        const dayKey = toLocalDayKey(cur);
        const stat = (!isFuture && byDay.get(dayKey)) || null;
        const tokens = stat ? Number(stat.tokens) || 0 : 0;
        const requests = stat ? Number(stat.requests) || 0 : 0;
        const usd = stat ? Number(stat.usd) || 0 : 0;
        if (tokens > 0) activeTokens.push(tokens);

        const monthNum = cur.getMonth() + 1;
        const ymKey = `${cur.getFullYear()}-${monthNum}`;
        if (!isFuture && !seenMonths.has(ymKey) && (cur.getDate() === 1 || (col === 0 && row === 0))) {
          seenMonths.add(ymKey);
          monthCandidate = { col, month: monthNum, label: `${monthNum}月` };
        }

        week.push({
          day: dayKey,
          month: monthNum,
          dateNum: cur.getDate(),
          weekday: WEEKDAY_ZH[row],
          tokens,
          requests,
          usd,
          isFuture,
          isToday: dayKey === todayKey,
          level: 0
        });
      }
      if (monthCandidate) rawMonthCandidates.push(monthCandidate);
      weeks.push(week);
    }

    const sortedActive = [...activeTokens].sort((a, b) => a - b);
    let thresholds = null;
    let allSameActive = false;
    if (sortedActive.length >= 8) {
      const pickQ = q => sortedActive[Math.min(sortedActive.length - 1, Math.floor((sortedActive.length - 1) * q))];
      const t1 = pickQ(0.25);
      const t2 = Math.max(t1, pickQ(0.5));
      const t3 = Math.max(t2, pickQ(0.8));
      thresholds = [t1, t2, t3];
      allSameActive = sortedActive[0] === sortedActive[sortedActive.length - 1];
    } else if (sortedActive.length > 0) {
      const maxVal = sortedActive[sortedActive.length - 1];
      thresholds = [maxVal * 0.25, maxVal * 0.5, maxVal * 0.75];
    }

    const monthLabels = [...rawMonthCandidates];
    if (monthLabels.length >= 2 && monthLabels[0].col === 0 && monthLabels[1].col - monthLabels[0].col < 3) {
      monthLabels.shift();
    }
    if (monthLabels.length >= 2 && monthLabels[monthLabels.length - 1].col >= totalWeeks - 1 && monthLabels[monthLabels.length - 1].col - monthLabels[monthLabels.length - 2].col < 2) {
      monthLabels.pop();
    }

    const weeklyBuckets = [];
    const cumulativePoints = [];
    let runningTokens = 0;
    let runningRequests = 0;
    let runningUsd = 0;
    let totalActiveDays = 0;

    for (let col = 0; col < weeks.length; col++) {
      const week = weeks[col];
      let wTokens = 0;
      let wRequests = 0;
      let wUsd = 0;
      const validCells = [];
      const activeDays = [];
      for (const cell of week) {
        if (cell.isFuture) continue;
        cell.level = computeHeatmapLevel(cell.tokens, thresholds, allSameActive);
        validCells.push(cell);
        wTokens += cell.tokens;
        wRequests += cell.requests;
        wUsd += cell.usd;
        if (cell.requests > 0) {
          activeDays.push(cell);
          totalActiveDays++;
        }
        runningTokens += cell.tokens;
        runningRequests += cell.requests;
        runningUsd += cell.usd;
        cumulativePoints.push({
          day: cell.day,
          weekday: cell.weekday,
          dayTokens: cell.tokens,
          dayRequests: cell.requests,
          dayUsd: cell.usd,
          cumTokens: runningTokens,
          cumRequests: runningRequests,
          cumUsd: runningUsd,
          colIndex: col
        });
      }
      weeklyBuckets.push({
        col,
        startDay: validCells[0]?.day || '',
        endDay: validCells[validCells.length - 1]?.day || '',
        tokens: wTokens,
        requests: wRequests,
        usd: wUsd,
        activeDays
      });
    }

    return {
      weeks,
      monthLabels,
      weeklyBuckets,
      cumulativePoints,
      totalTokens: runningTokens,
      totalRequests: runningRequests,
      totalActiveDays
    };
  }

  function drillToDayFromActivity(dayKey) {
    if (!dayKey) return;
    const rangeStartMs = Number(state.dashboardData?.rangeStartMs) || 0;
    const dayEndMs = new Date(`${dayKey}T23:59:59.999`).getTime();
    if (rangeStartMs > 0 && Number.isFinite(dayEndMs) && dayEndMs < rangeStartMs) {
      state.range = 'all';
      drillToTab('monitor', { day: dayKey });
      void loadDashboardData();
      return;
    }
    drillToTab('monitor', { day: dayKey });
  }

  function drillToWeekFromActivity(weekBucket) {
    if (!weekBucket || weekBucket.requests <= 0) return;
    if (weekBucket.activeDays.length === 1) {
      drillToDayFromActivity(weekBucket.activeDays[0].day);
      return;
    }
    const rangeStartMs = Number(state.dashboardData?.rangeStartMs) || 0;
    const weekStartMs = new Date(`${weekBucket.startDay}T00:00:00`).getTime();
    if (rangeStartMs > 0 && Number.isFinite(weekStartMs) && weekStartMs < rangeStartMs) {
      state.range = 'all';
      drillToTab('monitor', {});
      void loadDashboardData();
      return;
    }
    drillToTab('monitor', {});
  }

  function renderTokenActivityCard(data) {
    const rawDaily = Array.isArray(data?.activityDaily) && data.activityDaily.length
      ? data.activityDaily
      : (data?.dailyActivity || []);

    const tipTitleEl = el('div', { className: 'aglg-heatmap-tip-title' }, '');
    const tipMetaEl = el('div', { className: 'aglg-heatmap-tip-meta' }, '');
    const tipHintEl = el('div', { className: 'aglg-heatmap-tip-hint' }, '');
    const tipEl = el('div', { className: 'aglg-heatmap-tip', hidden: true, role: 'tooltip' }, tipTitleEl, tipMetaEl, tipHintEl);

    const bodyEl = el('div', { className: 'aglg-activity-body' });
    let rangeId = state.activityRange === '53w' ? '53w' : '26w';
    let cal = buildActivityCalendar(rawDaily, rangeId === '53w' ? 53 : 26);

    const hideTip = () => {
      tipEl.hidden = true;
    };

    const showTipAt = (clientX, anchorTop, titleText, metaText, hintText = '') => {
      tipTitleEl.textContent = titleText;
      tipMetaEl.textContent = metaText;
      tipHintEl.textContent = hintText;
      tipHintEl.hidden = !hintText;
      tipEl.hidden = false;

      const bodyRect = bodyEl.getBoundingClientRect();
      const tipRect = tipEl.getBoundingClientRect();
      const relX = clientX - bodyRect.left;
      const minLeft = 6;
      const maxLeft = Math.max(minLeft, bodyRect.width - tipRect.width - 6);
      const left = Math.max(minLeft, Math.min(maxLeft, relX - tipRect.width / 2));
      const topAbove = anchorTop - bodyRect.top - tipRect.height - 8;
      const top = topAbove >= 4 ? topAbove : Math.max(4, anchorTop - bodyRect.top + 22);
      tipEl.style.left = `${Math.round(left)}px`;
      tipEl.style.top = `${Math.round(top)}px`;
    };

    const buildMonthsRow = () => el('div', {
      className: 'aglg-heatmap-months',
      'data-aglg-range': rangeId,
      style: { '--aglg-hm-cols': String(cal.weeks.length) }
    }, ...cal.monthLabels.map(m =>
      el('span', {
        className: 'aglg-heatmap-month',
        style: { gridColumnStart: String(m.col + 1), gridRow: '1' }
      }, m.label)
    ));

    const modeButtons = [];
    const rangeButtons = [];
    const renderModeContent = () => {
      hideTip();
      rangeId = state.activityRange === '53w' ? '53w' : '26w';
      const totalWeeks = rangeId === '53w' ? 53 : 26;
      cal = buildActivityCalendar(rawDaily, totalWeeks);
      const mode = ACTIVITY_MODES.some(m => m.id === state.activityMode) ? state.activityMode : 'daily';
      for (const item of modeButtons) {
        item.btn.setAttribute('aria-pressed', item.id === mode ? 'true' : 'false');
      }
      for (const item of rangeButtons) {
        item.btn.setAttribute('aria-pressed', item.id === rangeId ? 'true' : 'false');
      }

      const scrollEl = el('div', {
        className: 'aglg-heatmap-scroll',
        onMouseleave: hideTip,
        onScroll: hideTip
      });

      if (mode === 'daily') {
        const gridEl = el('div', {
          className: 'aglg-heatmap-grid',
          'data-aglg-range': rangeId,
          style: { '--aglg-hm-cols': String(cal.weeks.length) }
        }, ...cal.weeks.map(week =>
          el('div', { className: 'aglg-heatmap-col' }, ...week.map(cell => {
            if (cell.isFuture) {
              return el('span', { className: 'aglg-heatmap-cell is-future', 'aria-hidden': 'true' });
            }
            const hasData = cell.requests > 0;
            const showCellTip = target => {
              const r = target.getBoundingClientRect();
              const title = `${cell.day} (${cell.weekday})${cell.isToday ? ' · 今天' : ''}`;
              const meta = hasData
                ? `${fmtTokens(cell.tokens)} tokens · ${cell.requests} 次请求 · ${fmtMoney(cell.usd)}`
                : '当日暂无记录';
              showTipAt(r.left + r.width / 2, r.top, title, meta, hasData ? '点击查看当日请求' : '');
            };
            return el('button', {
              type: 'button',
              className: `aglg-heatmap-cell${hasData ? ' is-clickable' : ''}${cell.isToday ? ' is-today' : ''}`,
              'data-level': String(cell.level),
              'data-day': cell.day,
              'aria-label': `${cell.day}: ${fmtTokens(cell.tokens)} tokens, ${cell.requests} 次请求`,
              onMouseenter: e => showCellTip(e.currentTarget),
              onFocus: e => showCellTip(e.currentTarget),
              onBlur: hideTip,
              onClick: hasData ? () => drillToDayFromActivity(cell.day) : undefined
            });
          }))
        ));
        scrollEl.append(gridEl, buildMonthsRow());
      } else if (mode === 'weekly') {
        const maxWeekTokens = Math.max(...cal.weeklyBuckets.map(w => w.tokens), 1);
        const chartEl = el('div', {
          className: 'aglg-weekly-chart',
          'data-aglg-range': rangeId,
          style: { '--aglg-hm-cols': String(cal.weeks.length) }
        }, ...cal.weeklyBuckets.map(wb => {
          const hasData = wb.requests > 0;
          const pct = wb.tokens > 0 ? Math.max(7, Math.round((wb.tokens / maxWeekTokens) * 100)) : 4;
          const showWeekTip = target => {
            const r = target.getBoundingClientRect();
            const rangeText = wb.startDay === wb.endDay ? wb.startDay : `${wb.startDay.slice(5)} ~ ${wb.endDay.slice(5)}`;
            const meta = hasData
              ? `${fmtTokens(wb.tokens)} tokens · ${wb.requests} 次请求 · ${fmtMoney(wb.usd)}`
              : '本周暂无记录';
            showTipAt(r.left + r.width / 2, r.top, `周活动 (${rangeText})`, meta, hasData ? '点击查看本周请求' : '');
          };
          return el('button', {
            type: 'button',
            className: `aglg-weekly-col${hasData ? ' is-clickable' : ''}`,
            'aria-label': `${wb.startDay} 至 ${wb.endDay}: ${fmtTokens(wb.tokens)} tokens`,
            onMouseenter: e => showWeekTip(e.currentTarget),
            onFocus: e => showWeekTip(e.currentTarget),
            onBlur: hideTip,
            onClick: hasData ? () => drillToWeekFromActivity(wb) : undefined
          },
            el('span', {
              className: `aglg-weekly-bar${wb.tokens > 0 ? ' is-active' : ''}`,
              style: { height: `${pct}%` }
            })
          );
        }));
        scrollEl.append(chartEl, buildMonthsRow());
      } else {
        const pts = cal.cumulativePoints;
        const n = pts.length;
        const maxCum = Math.max(pts[n - 1]?.cumTokens || 0, 1);
        const w = 740;
        const h = 112;
        const padTop = 12;
        const padBottom = 6;
        const plotH = h - padTop - padBottom;
        const gradId = `aglg-cum-grad-${++cumChartSeq}`;

        const coords = pts.map((pt, idx) => {
          const x = n > 1 ? (idx / (n - 1)) * w : w;
          const y = padTop + (1 - pt.cumTokens / maxCum) * plotH;
          return { x, y, pt };
        });

        const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
        const areaD = coords.length
          ? `${lineD} L${w},${h} L0,${h} Z`
          : '';

        const svgChart = svgEl(
          'svg',
          { viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'none', className: 'aglg-cumulative-svg', 'aria-hidden': 'true' },
          svgEl(
            'defs',
            {},
            svgEl(
              'linearGradient',
              { id: gradId, x1: '0', y1: '0', x2: '0', y2: '1' },
              svgEl('stop', { offset: '0%', 'stop-color': 'var(--aglg-hm-line)', 'stop-opacity': '0.36' }),
              svgEl('stop', { offset: '100%', 'stop-color': 'var(--aglg-hm-line)', 'stop-opacity': '0.02' })
            )
          ),
          svgEl('line', { x1: '0', y1: String((padTop + plotH * 0.25).toFixed(1)), x2: String(w), y2: String((padTop + plotH * 0.25).toFixed(1)), className: 'aglg-cumulative-gridline' }),
          svgEl('line', { x1: '0', y1: String((padTop + plotH * 0.5).toFixed(1)), x2: String(w), y2: String((padTop + plotH * 0.5).toFixed(1)), className: 'aglg-cumulative-gridline' }),
          svgEl('line', { x1: '0', y1: String((padTop + plotH * 0.75).toFixed(1)), x2: String(w), y2: String((padTop + plotH * 0.75).toFixed(1)), className: 'aglg-cumulative-gridline' }),
          areaD ? svgEl('path', { d: areaD, fill: `url(#${gradId})` }) : null,
          lineD ? svgEl('path', { d: lineD, fill: 'none', className: 'aglg-cumulative-line', 'vector-effect': 'non-scaling-stroke' }) : null
        );

        const guideEl = el('div', { className: 'aglg-cumulative-guide', hidden: true });
        const dotEl = el('div', { className: 'aglg-cumulative-dot', hidden: true });
        let hoveredPoint = null;

        const cumWrap = el('div', {
          className: 'aglg-cumulative-wrap',
          'data-aglg-range': rangeId,
          onMousemove: e => {
            if (!n) return;
            const rect = cumWrap.getBoundingClientRect();
            if (!(rect.width > 0)) return;
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const idx = Math.round(ratio * (n - 1));
            const coord = coords[idx];
            if (!coord) return;
            hoveredPoint = coord.pt;
            const leftPct = n > 1 ? (idx / (n - 1)) * 100 : 100;
            const topPct = (coord.y / h) * 100;
            guideEl.hidden = false;
            guideEl.style.left = `${leftPct.toFixed(3)}%`;
            dotEl.hidden = false;
            dotEl.style.left = `${leftPct.toFixed(3)}%`;
            dotEl.style.top = `${topPct.toFixed(3)}%`;

            const dayHint = coord.pt.dayRequests > 0
              ? `当日 +${fmtTokens(coord.pt.dayTokens)} · ${coord.pt.dayRequests} 次请求（点击下钻）`
              : '当日无新增';
            showTipAt(
              rect.left + (leftPct / 100) * rect.width,
              rect.top + (topPct / 100) * rect.height,
              `${coord.pt.day} (${coord.pt.weekday})`,
              `累计 ${fmtTokens(coord.pt.cumTokens)} tokens · ${coord.pt.cumRequests} 次请求`,
              dayHint
            );
          },
          onMouseleave: () => {
            hoveredPoint = null;
            guideEl.hidden = true;
            dotEl.hidden = true;
            hideTip();
          },
          onClick: () => {
            if (hoveredPoint && hoveredPoint.dayRequests > 0) {
              drillToDayFromActivity(hoveredPoint.day);
            }
          }
        },
          svgChart,
          guideEl,
          dotEl,
          el('div', { className: 'aglg-cumulative-summary' },
            `近 ${cal.weeks.length} 周累计 ${fmtTokens(cal.totalTokens)} · ${cal.totalActiveDays} 天活跃`
          )
        );
        scrollEl.append(cumWrap, buildMonthsRow());
      }

      bodyEl.replaceChildren(scrollEl, tipEl);
    };

    for (const opt of ACTIVITY_RANGES) {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-activity-mode-btn',
        'aria-pressed': rangeId === opt.id ? 'true' : 'false',
        onClick: () => {
          if (state.activityRange === opt.id) return;
          state.activityRange = opt.id;
          renderModeContent();
        }
      }, opt.label);
      rangeButtons.push({ id: opt.id, btn });
    }

    for (const opt of ACTIVITY_MODES) {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-activity-mode-btn',
        'aria-pressed': (state.activityMode || 'daily') === opt.id ? 'true' : 'false',
        onClick: () => {
          if (state.activityMode === opt.id) return;
          state.activityMode = opt.id;
          renderModeContent();
        }
      }, opt.label);
      modeButtons.push({ id: opt.id, btn });
    }

    renderModeContent();

    return el('section', { className: 'aglg-card aglg-activity-card' },
      el('div', { className: 'aglg-card-head aglg-activity-head' },
        el('h3', { className: 'aglg-card-title' }, 'Token 活动'),
        el('div', { className: 'aglg-activity-controls' },
          el('div', { className: 'aglg-activity-modes aglg-activity-range', role: 'group', 'aria-label': '活动时间跨度' }, ...rangeButtons.map(r => r.btn)),
          el('div', { className: 'aglg-activity-modes', role: 'group', 'aria-label': 'Token 活动视图' }, ...modeButtons.map(m => m.btn))
        )
      ),
      bodyEl
    );
  }

  function buildKpiValue(rawText, { accent = false } = {}) {
    const str = String(rawText ?? '-');
    const cls = accent ? 'aglg-kpi-value is-accent' : 'aglg-kpi-value';
    const match = str.match(/^([0-9,.\-]+)\s*(tok\/s|[KMB%])$/);
    if (!match) return el('div', { className: cls }, str);
    return el('div', { className: cls },
      el('span', null, match[1]),
      el('span', { className: 'aglg-kpi-unit' }, match[2])
    );
  }

  function renderOverviewTab(data) {
    const ov = data.overview;

    const rw = data.rangeWindow;
    const windowSummary = rw && rw.startMs > 0
      ? `统计窗口 · ${fmtTime(rw.startMs)} 起 · 覆盖 ${ov.conversationCount} 个会话`
      : `全量历史 · 覆盖 ${ov.conversationCount} 个会话`;

    return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      buildDataContextBar(data, el('span', null, windowSummary)),
      el('div', { className: 'aglg-metric-grid' },
        el('section', { className: 'aglg-card aglg-card-hero' },
          el('div', { className: 'aglg-muted' }, '请求次数 / 会话数'),
          buildKpiValue(`${ov.requests}`),
          el('div', { className: 'aglg-kpi-sub' }, `覆盖 ${ov.conversationCount} 个本地会话`)
        ),
        el('section', { className: 'aglg-card aglg-card-hero' },
          el('div', { className: 'aglg-muted' }, 'Token 总量'),
          buildKpiValue(fmtTokens(ov.totalTokens)),
          el('div', { className: 'aglg-kpi-sub' }, `输入 ${fmtTokens(ov.totalInputTokens)} · 缓存 ${fmtTokens(ov.totalCacheReadTokens)} · 输出 ${fmtTokens(ov.totalOutputTokens)}`)
        ),
        el('section', { className: 'aglg-card aglg-card-hero' },
          el('div', { className: 'aglg-muted' }, '缓存命中率'),
          buildKpiValue(`${ov.cacheHitRate}%`, { accent: true }),
          el('div', { className: 'aglg-kpi-sub' }, `估算节省 ${fmtMoney(ov.totalSavedUsd)}`)
        ),
        el('section', { className: 'aglg-card aglg-card-secondary' },
          el('div', { className: 'aglg-muted' }, '平均输出速率'),
          buildKpiValue(ov.avgSpeed ? `${ov.avgSpeed} tok/s` : '-'),
          el('div', { className: 'aglg-kpi-sub' }, `平均首字 ${ov.avgTtftMs ? `${ov.avgTtftMs} ms` : '-'}`)
        ),
        el('section', { className: 'aglg-card aglg-card-secondary' },
          el('div', { className: 'aglg-muted' }, '参考费用估算'),
          buildKpiValue(fmtMoney(ov.totalUsd)),
          el('div', { className: 'aglg-kpi-sub' }, '基于当前模型单价估算')
        ),
        el('section', { className: 'aglg-card aglg-card-secondary' },
          el('div', { className: 'aglg-muted' }, '思维 Token'),
          buildKpiValue(fmtTokens(ov.totalThinkingTokens)),
          el('div', { className: 'aglg-kpi-sub' },
            ov.totalOutputTokens > 0
              ? `占总输出 ${Math.round(((ov.totalThinkingTokens || 0) / ov.totalOutputTokens) * 100)}% · 正文 ${fmtTokens(Math.max(0, ov.totalOutputTokens - (ov.totalThinkingTokens || 0)))}`
              : `含于总输出内 · 共 ${data.models.length} 个模型`
          )
        )
      ),
      renderTokenActivityCard(data),
      el('section', { className: 'aglg-card aglg-card-flush' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '分模型用量拆解'),
          el('span', { className: 'aglg-muted' }, `${data.models.length} 个模型 · 点击行下钻`)
        ),
        data.models.length
          ? el('div', { className: 'aglg-table-wrap' },
              el('table', { className: 'aglg-table aglg-table-edge' },
                el('thead', null, el('tr', null,
                  el('th', null, '模型'),
                  el('th', { className: 'aglg-num' }, '请求'),
                  el('th', { className: 'aglg-num' }, '输入'),
                  el('th', { className: 'aglg-num' }, '缓存命中'),
                  el('th', { className: 'aglg-num' }, '输出'),
                  el('th', { className: 'aglg-num' }, '均速'),
                  el('th', { className: 'aglg-num' }, '首字'),
                  el('th', { className: 'aglg-num' }, '估算费用')
                )),
                el('tbody', null, ...data.models.map(m =>
                  el('tr', {
                    className: 'aglg-row-clickable',
                    tabIndex: 0,
                    title: `点击在监控中查看 ${m.modelName}`,
                    onClick: () => drillToTab('monitor', { model: m.modelName }),
                    onKeydown: e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        drillToTab('monitor', { model: m.modelName });
                      }
                    }
                  },
                    el('td', { className: 'aglg-nowrap' },
                      el('span', { className: 'aglg-model-name-wrap' },
                        el('span', { className: `aglg-model-dot${m.requests > 0 ? ' is-active' : ''}`, 'aria-hidden': 'true' }),
                        el('span', null, m.modelName)
                      )
                    ),
                    el('td', { className: 'aglg-num' }, String(m.requests)),
                    el('td', { className: 'aglg-num' }, fmtTokens(m.inputTokens)),
                    el('td', { className: 'aglg-num' }, `${m.cacheHitRate}%`),
                    el('td', { className: 'aglg-num' }, fmtTokens(m.outputTokens)),
                    el('td', { className: 'aglg-num' }, m.avgSpeed ? `${m.avgSpeed} tok/s` : '-'),
                    el('td', { className: 'aglg-num' }, m.avgTtftMs ? `${m.avgTtftMs} ms` : '-'),
                    el('td', { className: 'aglg-num' }, fmtMoney(m.totalUsd))
                  )
                ))
              )
            )
          : el('div', { className: 'aglg-muted' }, '暂无模型统计数据')
      )
    );
  }

  function renderRequestsSection(data) {
    if (!data) {
      return el('div', { className: 'aglg-monitor-requests', 'data-aglg-monitor-requests': '1' },
        el('div', { className: 'aglg-section-bar' },
          el('div', { className: 'aglg-section-bar-left' },
            el('h3', { className: 'aglg-settings-eyebrow' }, '对应请求流水')
          )
        ),
        el('div', { className: 'aglg-card aglg-muted' }, state.dashboardLoading ? '正在解析本地请求流水...' : '暂无请求流水')
      );
    }

    const allReqs = Array.isArray(data.requests) ? data.requests : [];
    const activeConvId = detectConversationId(document.querySelector('[data-testid="model-selector-trigger"]')?.closest('.surface-composer-card'));
    const modelOpts = [...new Set(allReqs.map(r => r.modelName).filter(Boolean))];
    if (state.reqModelFilter !== 'all' && !modelOpts.includes(state.reqModelFilter)) {
      modelOpts.unshift(state.reqModelFilter);
    }

    const chipsRowEl = el('div', { className: 'aglg-chips-row' });
    const bodyWrapEl = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } });
    const isIssueReq = r => Boolean(r.error || r.retries > 0 || r.cacheAnomaly || r.isCompaction);
    const reqIssueCount = allReqs.filter(isIssueReq).length;
    const reqOkCount = allReqs.length - reqIssueCount;
    const totalReqCount = Number(data.requestsTotal) || allReqs.length;
    const isTruncated = Boolean(data.requestsTruncated) || totalReqCount > allReqs.length;

    const quickBtns = [
      { id: 'all', label: `全部 ${allReqs.length}`, dotTone: '' },
      { id: 'ok', label: `正常 ${reqOkCount}`, dotTone: 'ok' },
      { id: 'issues', label: `异常 / 压缩 ${reqIssueCount}`, dotTone: 'warn' }
    ].map(opt => el('button', {
      type: 'button',
      className: 'aglg-req-quick-pill',
      'data-req-quick': opt.id,
      'aria-pressed': state.reqStatusFilter === opt.id ? 'true' : 'false',
      onClick: () => {
        state.reqStatusFilter = opt.id;
        state.reqLimit = 50;
        statusSelect.__aglgSetValue?.(opt.id);
        refreshListOnly();
      }
    },
      opt.dotTone ? el('span', { className: 'aglg-req-quick-dot', 'data-tone': opt.dotTone, 'aria-hidden': 'true' }) : null,
      el('span', null, opt.label)
    ));

    const headerSummaryEl = el('div', { className: 'aglg-section-bar-left' },
      el('h3', { className: 'aglg-settings-eyebrow' }, '对应请求流水'),
      el('div', { className: 'aglg-req-quick-group', role: 'group', 'aria-label': '快速状态筛选' }, ...quickBtns),
      isTruncated ? el('span', { className: 'aglg-section-bar-meta' }, `已载入最新 ${allReqs.length} / ${totalReqCount} 条`) : null
    );

    const syncQuickPills = () => {
      for (const btn of quickBtns) {
        btn.setAttribute('aria-pressed', state.reqStatusFilter === btn.dataset.reqQuick ? 'true' : 'false');
      }
    };

    const refreshListOnly = () => {
      syncQuickPills();
      const q = state.searchFilter.trim().toLowerCase();
      const filtered = allReqs.filter(r => {
        if (state.reqModelFilter !== 'all' && r.modelName !== state.reqModelFilter) return false;
        if (state.reqScopeFilter === 'current' && activeConvId && r.conversationId !== activeConvId) return false;
        if (state.reqDayFilter && r.dayKey !== state.reqDayFilter) return false;
        if (state.reqStatusFilter === 'ok' && isIssueReq(r)) return false;
        if (state.reqStatusFilter === 'issues' && !isIssueReq(r)) return false;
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
        const labelMap = { ok: '正常', issues: '异常 / 压缩', error: '报错/重试', 'cache-anomaly': '缓存异常', compaction: '压缩' };
        addChip(`状态: ${labelMap[state.reqStatusFilter] || state.reqStatusFilter}`, () => { state.reqStatusFilter = 'all'; renderDashboardViewportOnly(); });
      }
      if (chips.length > 0) {
        chips.push(
          el('button', {
            type: 'button',
            className: 'aglg-btn',
            style: { minHeight: '24px', height: '24px', padding: '0 8px', fontSize: '11.5px', borderRadius: '6px' },
            onClick: () => {
              state.searchFilter = '';
              state.reqModelFilter = 'all';
              state.reqScopeFilter = 'all';
              state.reqStatusFilter = 'all';
              state.reqDayFilter = '';
              state.reqLimit = 50;
              renderDashboardViewportOnly();
            }
          }, '清除筛选')
        );
      }
      chipsRowEl.replaceChildren(...chips);
      chipsRowEl.hidden = chips.length === 0;

      if (!filtered.length) {
        bodyWrapEl.replaceChildren(el('div', { className: 'aglg-muted', style: { padding: '14px 0', textAlign: 'center' } }, '当前过滤条件下暂无请求记录'));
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
        el('table', { className: 'aglg-table aglg-table-edge' },
          el('thead', null, el('tr', null,
            el('th', null, '时间'),
            el('th', null, '会话'),
            el('th', null, '模型'),
            el('th', { className: 'aglg-num' }, '输入 / 缓存 / 输出'),
            el('th', { className: 'aglg-num' }, '缓存命中'),
            el('th', { className: 'aglg-num' }, '速度 · 首字'),
            el('th', { className: 'aglg-num' }, '费用'),
            el('th', { className: 'aglg-num' }, '状态')
          )),
          el('tbody', null, ...shown.map(r => {
            const anomalyTitle = r.cacheAnomaly ? anomalyText(r.cacheAnomaly) : undefined;
            const statusNode = r.error
              ? el('span', { className: 'aglg-badge', 'data-tone': r.errorKind === 'canceled' ? 'muted' : 'err' }, r.errorKind === 'canceled' ? '已取消' : '报错')
              : r.retries > 0
                ? el('span', { className: 'aglg-badge', 'data-tone': 'warn' }, `重试 ${r.retries}`)
                : r.cacheAnomaly
                  ? el('span', {
                      className: 'aglg-badge',
                      'data-tone': r.cacheAnomaly.kind === 'missed' ? 'warn' : 'err',
                      title: anomalyTitle
                    }, r.cacheAnomaly.kind === 'cleared' ? '缓存清空' : r.cacheAnomaly.kind === 'dropped' ? '缓存骤降' : '缓存未命中')
                  : r.isCompaction
                    ? el('span', { className: 'aglg-badge', 'data-tone': 'info' }, '上下文压缩')
                    : el('span', { className: 'aglg-status-ok-quiet' },
                        el('span', { className: 'aglg-status-ok-dot', 'aria-hidden': 'true' }),
                        el('span', null, '正常')
                      );

            const hitCell = el('td', {
              className: r.cacheAnomaly ? 'aglg-num aglg-hit-warn' : 'aglg-num',
              title: anomalyTitle
            }, r.cacheHitRate == null ? '-' : `${r.cacheHitRate}%`);

            const speedPrimary = r.isCompaction
              ? (r.streamingMs ? `${(r.streamingMs / 1000).toFixed(1)}s` : '-')
              : (r.speed ? `${r.speed} tok/s` : '-');
            const ttftSub = !r.isCompaction && r.ttftMs
              ? el('span', { className: 'aglg-req-sub-muted' }, ` · ${(r.ttftMs / 1000).toFixed(1)}s`)
              : null;

            return el('tr', null,
              el('td', { className: 'aglg-nowrap aglg-req-sub-muted' }, fmtTime(r.timestampMs)),
              el('td', null,
                el('button', {
                  type: 'button',
                  className: 'aglg-link-btn',
                  title: `打开会话：${r.title}`,
                  onClick: () => navigateToConversation(r.conversationId)
                }, r.title)
              ),
              el('td', { className: 'aglg-nowrap' },
                el('span', { className: 'aglg-model-name-wrap' },
                  el('span', { className: 'aglg-model-dot', 'data-family': getModelFamily(r.modelName), 'aria-hidden': 'true' }),
                  el('span', null, r.modelName)
                )
              ),
              el('td', { className: 'aglg-num' },
                el('span', null, fmtTokens(r.inputTokens)),
                el('span', { className: 'aglg-tok-cache' }, ` / ${fmtTokens(r.cacheReadTokens)} / `),
                el('span', null, fmtTokens(r.outputTokens))
              ),
              hitCell,
              el('td', { className: 'aglg-num' }, el('span', null, speedPrimary), ttftSub),
              el('td', { className: 'aglg-num' }, fmtMoney(r.totalUsd)),
              el('td', { className: 'aglg-num' }, statusNode)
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
              onClick: () => { state.reqLimit += 50; refreshListOnly(); }
            }, '显示更多 (+50)')
          : null
      );

      bodyWrapEl.replaceChildren(tableWrap, footerRow);
    };

    const searchInput = el('input', {
      type: 'search',
      className: 'aglg-req-search-input',
      'aria-label': '搜索请求记录',
      placeholder: '搜索模型 / 会话 / 错误内容...',
      value: state.searchFilter,
      onInput: debounce(e => {
        state.searchFilter = e.target.value;
        state.reqLimit = 50;
        refreshListOnly();
      }, 120)
    });
    const searchWrap = el('label', { className: 'aglg-req-search-wrap' },
      buildSearchSvg(),
      searchInput
    );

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
        state.reqLimit = 50;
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
        state.reqLimit = 50;
        refreshListOnly();
      }
    });

    const statusSelect = createGlassSelect({
      value: state.reqStatusFilter,
      ariaLabel: '按状态筛选',
      minMenuWidth: 136,
      options: [
        { value: 'all', label: '全部结果' },
        { value: 'ok', label: '正常' },
        { value: 'issues', label: '异常 / 压缩' },
        { value: 'error', label: '报错 / 重试' },
        { value: 'cache-anomaly', label: '缓存异常' },
        { value: 'compaction', label: '上下文压缩' }
      ],
      onChange: val => {
        state.reqStatusFilter = val;
        state.reqLimit = 50;
        refreshListOnly();
      }
    });

    refreshListOnly();

    return el('div', { className: 'aglg-monitor-requests', 'data-aglg-monitor-requests': '1' },
      buildDataContextBar(data, headerSummaryEl),
      el('section', { className: 'aglg-card aglg-requests-card', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        el('div', { className: 'aglg-toolbar-row' }, searchWrap, modelSelect, scopeSelect, statusSelect),
        chipsRowEl,
        bodyWrapEl
      )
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

  function fmtResetRelative(resetMs, now = Date.now(), remainingFraction = null) {
    if (!resetMs) {
      return typeof remainingFraction === 'number' && remainingFraction < 0.999 ? '即将重置' : '满额';
    }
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

  function renderQuotaSection() {
    const q = state.liveQuota;
    const now = Date.now();
    const poolUsage = state.dashboardData?.quotaPools || {};

    const postSync = getPostSyncLocalUsage(q.fetchedAt);
    const deltaNote = postSync.count > 0
      ? ` · 同步后本机 +${postSync.count} 次 (${fmtMoney(postSync.usd)})`
      : '';
    const sourcePrefix = q.source === 'cli'
      ? '· CLI 同步于 '
      : (q.source === 'cache' ? '· 缓存快照 ' : '· 宿主同步于 ');
    const statusMeta = q.loading
      ? '· 正在更新额度...'
      : (q.fetchedAt
        ? `${sourcePrefix}${fmtTime(q.fetchedAt)}${deltaNote}`
        : '· 点击额度胶囊或打开此页同步');

    const toolbar = el('div', { className: 'aglg-section-bar' },
      el('div', { className: 'aglg-section-bar-left' },
        el('h3', { className: 'aglg-settings-eyebrow' }, '实时配额池'),
        statusMeta ? el('span', { className: 'aglg-section-bar-meta' }, statusMeta) : null
      ),
      el('div', { className: 'aglg-section-bar-right' },
        el('span', { className: 'aglg-quota-legend' },
          el('span', { className: 'aglg-quota-legend-bar', 'aria-hidden': 'true' }),
          el('span', null, '本周匀速基准')
        )
      )
    );

    if (!q.groups.length) {
      return el('div', { className: 'aglg-monitor-quota' },
        toolbar,
        el('section', { className: 'aglg-card' },
          el('div', { className: 'aglg-card-head', style: { marginBottom: 0 } },
            el('span', { className: 'aglg-muted', style: { fontSize: '13px' } }, q.loading ? '正在获取官方额度...' : '打开此页或点击底栏用量胶囊将自动获取官方额度')
          )
        )
      );
    }

    const bucketTone = bucket => {
      if (!bucket || bucket.remainingFraction == null) return 'ok';
      const pct = bucket.remainingFraction * 100;
      return pct < 10 ? 'err' : pct < 25 ? 'warn' : 'ok';
    };

    const toneRank = tone => (tone === 'err' ? 2 : tone === 'warn' ? 1 : 0);

    return el('div', { className: 'aglg-monitor-quota' },
      toolbar,
      el('div', { className: 'aglg-monitor-quota-grid' },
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
          const worstTone = orderedBuckets.reduce((best, b) => {
            const t = bucketTone(b);
            return toneRank(t) > toneRank(best) ? t : best;
          }, 'ok');

          const weeklyBucket = orderedBuckets.find(b => b.window === 'weekly');
          const weeklyPace = weeklyBucket ? computeWeeklyPace(weeklyBucket, now) : null;
          let headPill = null;
          if (weeklyPace) {
            const pTone = weeklyPace.deltaPct > 2 ? 'ok' : weeklyPace.deltaPct < -2 ? 'warn' : 'muted';
            const pText = weeklyPace.deltaPct > 2
              ? `结余 +${weeklyPace.deltaPct}%`
              : weeklyPace.deltaPct < -2
                ? `超前 ${Math.abs(weeklyPace.deltaPct)}%`
                : '平稳';
            headPill = el('span', { className: 'aglg-quota-pill', 'data-tone': pTone }, pText);
          } else if (orderedBuckets.length > 0 && orderedBuckets.every(b => typeof b.remainingFraction === 'number' && b.remainingFraction >= 0.999)) {
            headPill = el('span', { className: 'aglg-quota-pill', 'data-tone': 'muted' }, '满额');
          } else if (weeklyBucket && typeof weeklyBucket.remainingFraction === 'number' && weeklyBucket.remainingFraction < 0.999 && !weeklyBucket.resetTimeMs) {
            headPill = el('span', { className: 'aglg-quota-pill', 'data-tone': 'muted' }, '即将重置');
          }

          const resetSummary = orderedBuckets
            .map(b => `${b.window === 'weekly' ? '周' : '5h'} ${fmtResetRelative(b.resetTimeMs, now, b.remainingFraction)}`)
            .join(' · ');

          return el('section', { className: 'aglg-card aglg-monitor-quota-card' },
            el('div', { className: 'aglg-monitor-quota-head' },
              el('div', { className: 'aglg-quota-pool-title' },
                el('span', { className: 'aglg-quota-pool-dot', 'data-tone': worstTone, 'aria-hidden': 'true' }),
                el('h4', { className: 'aglg-card-title' }, group.displayName)
              ),
              headPill
            ),
            el('div', { className: 'aglg-monitor-quota-cols', 'data-cols': String(orderedBuckets.length || 1) },
              ...orderedBuckets.map(bucket => {
                const frac = bucket.remainingFraction;
                const pctNum = frac == null ? null : frac * 100;
                const tone = bucketTone(bucket);
                const isWeekly = bucket.window === 'weekly';
                const pace = computeWeeklyPace(bucket, now);

                return el('div', { className: 'aglg-monitor-quota-col' },
                  el('div', { className: 'aglg-quota-window-label' }, isWeekly ? '周限额' : '5 小时限额'),
                  el('div', {
                    className: 'aglg-monitor-quota-num',
                    'data-tone': tone,
                    title: bucket.resetTimeMs ? fmtDateFull(bucket.resetTimeMs) : undefined
                  }, pctNum == null ? '-' : `${pctNum.toFixed(1)}%`),
                  el('div', {
                    className: 'aglg-monitor-quota-track',
                    title: pace ? `第 ${pace.dayIndex}/7 天 · 匀速参考剩余 ${pace.expectedPct}%` : undefined
                  },
                    el('div', {
                      className: 'aglg-quota-fill',
                      'data-tone': tone,
                      style: { width: `${Math.max(0, Math.min(100, pctNum ?? 0))}%` }
                    }),
                    pace ? el('div', { className: 'aglg-quota-pace', style: { left: `${pace.tickPct}%` } }) : null
                  )
                );
              })
            ),
            el('div', { className: 'aglg-monitor-quota-foot' },
              el('span', null, resetSummary),
              localStat && localStat.requests > 0
                ? el('span', {
                    title: '基于当前设备本地 SQLite 会话记录统计（不含其他设备或独立 CLI 消耗）'
                  }, `本机 ${localStat.requests} 次 · ${fmtMoney(localStat.totalUsd)}`)
                : el('span', null, '暂无本机消耗')
            )
          );
        })
      )
    );
  }

  function renderMonitorTab(data) {
    return el('div', { className: 'aglg-monitor-stack' },
      renderQuotaSection(),
      renderRequestsSection(data)
    );
  }

  function renderEmbeddedPricingRow(data) {
    const pricingInfo = data?.pricing && !Array.isArray(data.pricing)
      ? data.pricing
      : { rows: Array.isArray(data?.pricing) ? data.pricing : [], checkedAt: '', status: 'snapshot' };
    const rows = pricingInfo.rows || [];
    const isCny = state.settings.currency === 'CNY';
    const hasAnyCustom = rows.some(r => r.isCustom);
    const rateNote = isCny ? ` (≈ 1:${USD_TO_CNY} CNY)` : '';
    const syncText = pricingInfo.checkedAt
      ? `同步于 ${fmtTime(Date.parse(pricingInfo.checkedAt))}${rateNote}`
      : `官方标准价基线${rateNote}`;

    const parseNonNeg = raw => {
      const s = String(raw ?? '').trim();
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };

    const isExpanded = state.settingsPricingExpanded !== false;
    const bodyEl = el('div', { className: 'aglg-settings-pricing-body', hidden: !isExpanded });
    const toggleBtn = el('button', {
      type: 'button',
      className: 'aglg-btn aglg-settings-pricing-toggle',
      onClick: () => {
        const nextExpanded = !(state.settingsPricingExpanded !== false);
        state.settingsPricingExpanded = nextExpanded;
        bodyEl.hidden = !nextExpanded;
        toggleBtn.textContent = nextExpanded ? '收起表格' : '展开表格';
      }
    }, isExpanded ? '收起表格' : '展开表格');

    if (state.pricingError) {
      bodyEl.append(el('div', { className: 'aglg-cli-error', style: { marginTop: 0 } }, state.pricingError));
    }

    if (!data) {
      bodyEl.append(el('div', { className: 'aglg-muted', style: { padding: '8px 0' } }, '正在加载模型单价...'));
    } else {
      bodyEl.append(
        el('div', { className: 'aglg-table-wrap' },
          el('table', { className: 'aglg-table aglg-pricing-table' },
            el('thead', null, el('tr', null,
              el('th', null, '模型'),
              el('th', { className: 'aglg-num' }, '输入'),
              el('th', { className: 'aglg-num' }, '缓存读取'),
              el('th', { className: 'aglg-num' }, '输出'),
              el('th', { className: 'aglg-num' }, '状态 / 操作')
            )),
            el('tbody', null, ...rows.map(row => {
              const origVals = [Number(row.inputPerM), Number(row.cacheReadPerM), Number(row.outputPerM)];
              const fieldSpecs = [
                { orig: origVals[0], label: `${row.displayName} 输入单价`, step: '0.01' },
                { orig: origVals[1], label: `${row.displayName} 缓存单价`, step: '0.005' },
                { orig: origVals[2], label: `${row.displayName} 输出单价`, step: '0.01' }
              ];
              let saving = false;
              const cells = [];
              const actionCellEl = el('td', { className: 'aglg-num' });

              const renderActionCell = ({ allValid, anyDirty }) => {
                if (saving) {
                  actionCellEl.replaceChildren(el('span', { className: 'aglg-price-status-muted' }, '保存中...'));
                  return;
                }
                if (anyDirty) {
                  const saveBtn = el('button', {
                    type: 'button',
                    className: 'aglg-btn aglg-btn-primary aglg-price-act-btn',
                    disabled: !allValid,
                    onClick: () => void doSave()
                  }, '保存');
                  const revertBtn = el('button', {
                    type: 'button',
                    className: 'aglg-btn aglg-price-act-btn',
                    onClick: () => {
                      for (const c of cells) c.input.value = String(c.orig);
                      syncRowState();
                    }
                  }, '撤销');
                  actionCellEl.replaceChildren(el('div', { className: 'aglg-price-actions' }, saveBtn, revertBtn));
                  return;
                }
                if (row.isCustom) {
                  const resetBtn = el('button', {
                    type: 'button',
                    className: 'aglg-btn aglg-price-reset-btn',
                    onClick: () => void doResetSingle()
                  }, '重置');
                  actionCellEl.replaceChildren(
                    el('div', { className: 'aglg-price-actions' },
                      el('span', { className: 'aglg-price-status-custom' }, '已自定义'),
                      resetBtn
                    )
                  );
                  return;
                }
                actionCellEl.replaceChildren(el('span', { className: 'aglg-price-status-muted' }, '官方基准'));
              };

              const syncRowState = () => {
                const vals = cells.map(c => parseNonNeg(c.input.value));
                const allValid = vals.every(v => v !== null);
                let anyDirty = false;
                for (let i = 0; i < cells.length; i++) {
                  const v = vals[i];
                  const changed = v !== null && v !== cells[i].orig;
                  if (changed) anyDirty = true;
                  cells[i].field.classList.toggle('is-dirty', changed);
                  if (cells[i].sub) {
                    cells[i].sub.textContent = v != null ? `≈ ${fmtUnitRate(v)}` : '≈ -';
                  }
                }
                renderActionCell({ allValid, anyDirty });
                return { allValid, anyDirty, vals };
              };

              const doSave = async () => {
                const { allValid, anyDirty, vals } = syncRowState();
                if (saving || !allValid || !anyDirty) return;
                saving = true;
                renderActionCell({ allValid, anyDirty });
                try {
                  const next = await callHost('pricing.set', {
                    modelKey: row.modelKey,
                    inputPerM: vals[0],
                    cacheReadPerM: vals[1],
                    outputPerM: vals[2]
                  });
                  if (next) state.settings = next;
                  state.pricingError = '';
                  await loadDashboardData();
                } catch (err) {
                  saving = false;
                  state.pricingError = err?.message || '保存单价失败';
                  if (state.dashboardOpen && state.activeTab === 'settings') renderDashboardViewportOnly();
                }
              };

              const doResetSingle = async () => {
                if (saving || !row.isCustom) return;
                saving = true;
                renderActionCell({ allValid: true, anyDirty: false });
                try {
                  const nextCustomPricing = { ...(state.settings.customPricing || {}) };
                  delete nextCustomPricing[row.modelKey];
                  const next = await callHost('settings.set', { customPricing: nextCustomPricing });
                  if (next) state.settings = next;
                  state.pricingError = '';
                  await loadDashboardData();
                } catch (err) {
                  saving = false;
                  state.pricingError = err?.message || '重置单价失败';
                  if (state.dashboardOpen && state.activeTab === 'settings') renderDashboardViewportOnly();
                }
              };

              const makePriceCell = spec => {
                const input = el('input', {
                  type: 'number',
                  inputmode: 'decimal',
                  step: spec.step,
                  min: '0',
                  className: 'aglg-price-input',
                  'aria-label': spec.label,
                  value: String(spec.orig),
                  onInput: () => syncRowState(),
                  onKeydown: e => {
                    if (e.key === 'Enter') {
                      const st = syncRowState();
                      if (!saving && st.allValid && st.anyDirty) {
                        e.preventDefault();
                        void doSave();
                      }
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      for (const c of cells) c.input.value = String(c.orig);
                      syncRowState();
                      input.blur?.();
                    }
                  }
                });
                const field = el('label', { className: 'aglg-price-field' },
                  el('span', { className: 'aglg-price-prefix' }, '$'),
                  input
                );
                const sub = isCny ? el('span', { className: 'aglg-price-sub' }, `≈ ${fmtUnitRate(spec.orig)}`) : null;
                const wrap = el('div', { className: 'aglg-price-cell' }, field, sub);
                cells.push({ orig: spec.orig, input, field, sub, wrap });
                return wrap;
              };

              const cellEls = fieldSpecs.map(makePriceCell);
              syncRowState();

              return el('tr', null,
                el('td', null,
                  el('div', { className: 'aglg-price-model' },
                    el('span', { className: 'aglg-model-dot', 'data-family': getModelFamily(row.displayName || row.modelKey), 'aria-hidden': 'true' }),
                    el('span', { className: 'aglg-price-model-name', title: row.displayName }, row.displayName),
                    row.above200k
                      ? el('span', {
                          className: 'aglg-price-tier-tag',
                          title: `单次上下文 > 200K 时自动按阶梯价计费：输入 $${row.above200k.inputPerM} / 缓存 $${row.above200k.cacheReadPerM} / 输出 $${row.above200k.outputPerM} (USD / 1M)`
                        }, '>200K')
                      : null
                  )
                ),
                ...cellEls.map(c => el('td', null, c)),
                actionCellEl
              );
            }))
          )
        ),
        el('div', { className: 'aglg-pricing-hint' }, '点击任意单价数字可直接修改；按 Enter 保存、Esc 撤销，仅修改行显示操作按钮。')
      );
    }

    return el('div', { className: 'aglg-setting-row aglg-setting-row-stack aglg-setting-row-noborder' },
      el('div', { className: 'aglg-settings-pricing-head' },
        el('div', { className: 'aglg-setting-meta' },
          el('div', { className: 'aglg-settings-pricing-title-row' },
            el('span', { className: 'aglg-setting-label' }, '模型单价配置'),
            el('span', { className: 'aglg-unit-pill' }, 'USD / 1M Tokens')
          ),
          el('div', { className: 'aglg-setting-desc' }, syncText)
        ),
        el('div', { className: 'aglg-settings-pricing-actions' },
          el('button', {
            type: 'button',
            className: 'aglg-btn',
            disabled: Boolean(state.pricingRefreshing),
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
                if (state.dashboardOpen && state.activeTab === 'settings') renderDashboardViewportOnly();
              }
            }
          },
            buildRefreshSvg(Boolean(state.pricingRefreshing)),
            state.pricingRefreshing ? '拉取中...' : '拉取官方价格'
          ),
          hasAnyCustom
            ? el('button', {
                type: 'button',
                className: 'aglg-btn',
                onClick: async () => {
                  try {
                    const next = await callHost('pricing.reset');
                    if (next) state.settings = next;
                    state.pricingError = '';
                    await loadDashboardData();
                  } catch (err) {
                    state.pricingError = err?.message || '恢复默认失败';
                    if (state.dashboardOpen && state.activeTab === 'settings') renderDashboardViewportOnly();
                  }
                }
              }, '恢复默认')
            : null,
          toggleBtn
        )
      ),
      bodyEl
    );
  }

  function syncSettingsTabControls() {
    const root = state.shellEl?.querySelector('.aglg-viewport > .aglg-settings-stack');
    if (typeof root?.__aglgSyncSettingsControls !== 'function') return false;
    root.__aglgSyncSettingsControls();
    return true;
  }

  function renderSettingsTab(data = state.dashboardData) {
    const s = state.settings;
    const controlSyncFns = [];

    const syncRangeFill = inputEl => {
      const min = Number(inputEl.min);
      const max = Number(inputEl.max);
      const val = Number(inputEl.value);
      const span = max - min;
      const rawPct = span > 0 ? ((val - min) / span) * 100 : 0;
      const pct = Math.max(0, Math.min(100, Number.isFinite(rawPct) ? rawPct : 0));
      inputEl.style.setProperty('--aglg-range-fill', `${pct.toFixed(1)}%`);
    };

    const settingHead = (title, desc) => el('div', { className: 'aglg-setting-meta' },
      el('div', { className: 'aglg-setting-label' }, title),
      desc ? el('div', { className: 'aglg-setting-desc' }, desc) : null
    );

    const settingRow = ({ title, desc, headNode, control, stacked = false, noBorder = false, className = '' }) => {
      const classes = ['aglg-setting-row'];
      if (stacked) classes.push('aglg-setting-row-stack');
      if (noBorder) classes.push('aglg-setting-row-noborder');
      if (className) classes.push(className);
      return el('div', { className: classes.join(' ') },
        headNode || settingHead(title, desc),
        el('div', { className: stacked ? 'aglg-setting-control-full' : 'aglg-setting-control' }, control)
      );
    };

    const sectionGroup = (eyebrow, ...cardChildren) => el('div', { className: 'aglg-settings-section' },
      el('div', { className: 'aglg-settings-section-head' },
        el('h3', { className: 'aglg-settings-eyebrow' }, eyebrow)
      ),
      el('section', { className: 'aglg-card aglg-settings-card' }, ...cardChildren)
    );

    const switchControl = (getChecked, ariaLabel, onToggle) => {
      const btn = el('button', {
        type: 'button',
        role: 'switch',
        className: 'aglg-switch',
        'aria-checked': getChecked() ? 'true' : 'false',
        'aria-label': ariaLabel,
        onClick: () => {
          triggerSwitchSwell(btn);
          void onToggle(!getChecked());
        }
      }, el('span', { className: 'aglg-switch-thumb' }));
      controlSyncFns.push(() => {
        btn.setAttribute('aria-checked', getChecked() ? 'true' : 'false');
      });
      return btn;
    };

    const checkChip = (label, getActive, onClick) => {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-check-chip',
        'aria-pressed': getActive() ? 'true' : 'false',
        onClick
      },
        el('span', { className: 'aglg-check-chip-box', 'aria-hidden': 'true' }, '✓'),
        el('span', null, label)
      );
      controlSyncFns.push(() => {
        btn.setAttribute('aria-pressed', getActive() ? 'true' : 'false');
      });
      return btn;
    };

    const intensityVal = Math.round(Number(s.backdropIntensity) || 130);
    const rangeValEl = el('span', { className: 'aglg-range-val' }, `${intensityVal}%`);
    const rangeInput = el('input', {
      type: 'range',
      className: 'aglg-range',
      min: '50',
      max: '130',
      value: String(intensityVal),
      'aria-label': '磨砂模糊度',
      onInput: e => {
        const val = Math.max(50, Math.min(130, Math.round(Number(e.target.value) || 130)));
        rangeValEl.textContent = `${val}%`;
        syncRangeFill(rangeInput);
        setBackdropIntensity(val, { commit: false });
      },
      onChange: e => {
        syncRangeFill(rangeInput);
        void setBackdropIntensity(e.target.value, { commit: true });
      }
    });
    syncRangeFill(rangeInput);
    controlSyncFns.push(() => {
      const nextVal = Math.round(Number(state.settings.backdropIntensity) || 130);
      if (document.activeElement !== rangeInput) {
        rangeInput.value = String(nextVal);
      }
      rangeValEl.textContent = `${nextVal}%`;
      syncRangeFill(rangeInput);
    });

    const activePreviewState = s.orbsMode === 'auto' ? state.orbPreviewState : s.orbsMode;
    const orbMiniStage = el('div', { className: 'aglg-orb-mini-stage', 'aria-hidden': 'true' });
    const previewHandle = createOrbCanvas(activePreviewState, 20);
    previewHandle.canvas.__aglgOrbHandle = previewHandle;
    orbMiniStage.append(previewHandle.canvas);

    const orbModeSelect = createGlassSelect({
      value: s.orbsMode || 'auto',
      ariaLabel: '光球形态预览',
      minMenuWidth: 164,
      options: [
        { value: 'auto', label: '自动（随对话状态）' },
        ...ORB_STATES_META.map(meta => ({ value: meta.id, label: meta.short }))
      ],
      onPreview: val => {
        const target = val === 'auto' ? state.orbPreviewState : val;
        previewHandle.setState(target);
      },
      onPreviewEnd: () => {
        const mode = state.settings.orbsMode || 'auto';
        const target = mode === 'auto' ? state.orbPreviewState : mode;
        previewHandle.setState(target);
      },
      onChange: val => {
        if (val !== 'auto' && VALID_ORB_STATES.has(val)) state.orbPreviewState = val;
        void setOrbsSettings({ orbsMode: val });
      }
    });
    controlSyncFns.push(() => {
      const mode = state.settings.orbsMode || 'auto';
      orbModeSelect.__aglgSetValue?.(mode);
      const target = mode === 'auto' ? state.orbPreviewState : mode;
      previewHandle.setState(target);
    });

    const themeSwatchMeta = [
      { id: 'dark', name: '深炭', stage: '#0e1014', card: '#232832', accent: '#34d399', ink: '#f3f5f8' },
      { id: 'onyx', name: '黑金', stage: '#120f0d', card: '#29221c', accent: '#e7b56b', ink: '#f6f1e9' },
      { id: 'light', name: '暖石', stage: '#49453f', card: '#6e6860', accent: '#8dd4b3', ink: '#fcfbf8' },
      { id: 'glass', name: '玻璃', stage: 'linear-gradient(135deg, #dbeafe 0%, #e0e7ff 50%, #ccfbf1 100%)', card: 'rgb(255 255 255 / 88%)', accent: '#0d9488', ink: '#0f172a' },
      { id: 'auto', name: '自动', stage: '#eef2f7', card: '#f1f5f9', accent: '#0d9488', ink: '#0f172a' }
    ];

    const themeSwatchButtons = themeSwatchMeta.map(opt => {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-theme-swatch',
        'data-theme-id': opt.id,
        'aria-pressed': (s.themeMode || 'onyx') === opt.id ? 'true' : 'false',
        onClick: () => void setThemeMode(opt.id)
      },
        el('div', { className: 'aglg-theme-swatch-preview', style: { background: opt.stage } },
          el('div', { className: 'aglg-theme-swatch-top' },
            el('span', { className: 'aglg-theme-swatch-dot', style: { background: opt.accent } }),
            el('span', { className: 'aglg-theme-swatch-check', 'aria-hidden': 'true' }, '✓')
          ),
          el('div', { className: 'aglg-theme-swatch-bar', style: { background: opt.card } },
            el('span', { className: 'aglg-theme-swatch-line-1', style: { background: opt.ink } }),
            el('span', { className: 'aglg-theme-swatch-line-2', style: { background: opt.accent } })
          )
        ),
        el('div', { className: 'aglg-theme-swatch-name' }, opt.name)
      );
      controlSyncFns.push(() => {
        btn.setAttribute('aria-pressed', (state.settings.themeMode || 'onyx') === opt.id ? 'true' : 'false');
      });
      return btn;
    });

    const currencyButtons = [
      { id: 'USD', label: 'USD $' },
      { id: 'CNY', label: 'CNY ¥' }
    ].map(opt => {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-theme-seg-btn',
        'aria-pressed': s.currency === opt.id ? 'true' : 'false',
        onClick: () => void setCurrency(opt.id)
      }, opt.label);
      controlSyncFns.push(() => {
        btn.setAttribute('aria-pressed', state.settings.currency === opt.id ? 'true' : 'false');
      });
      return btn;
    });

    const uiStyleButtons = [
      { id: 'default', label: '默认玻璃' },
      { id: 'flat', label: '扁平实色' }
    ].map(opt => {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-theme-seg-btn',
        'aria-pressed': (s.uiStyle === 'flat' ? 'flat' : 'default') === opt.id ? 'true' : 'false',
        onClick: () => void setUiStyle(opt.id)
      }, opt.label);
      controlSyncFns.push(() => {
        const cur = state.settings.uiStyle === 'flat' ? 'flat' : 'default';
        btn.setAttribute('aria-pressed', cur === opt.id ? 'true' : 'false');
      });
      return btn;
    });

    const themeRowEl = settingRow({
      title: '主题',
      desc: '实时切换整体色彩氛围，支持随宿主深浅自适应',
      stacked: true,
      control: el('div', { className: 'aglg-theme-grid', role: 'group', 'aria-label': '主题' }, ...themeSwatchButtons)
    });

    const uiStyleDescEl = el('div', { className: 'aglg-setting-desc' },
      s.themeMode === 'glass' ? '「玻璃」主题固定使用液态折射材质' : '默认（玻璃磨砂光效）或扁平（零模糊实色）'
    );
    const uiStyleRowEl = settingRow({
      headNode: el('div', { className: 'aglg-setting-meta' },
        el('div', { className: 'aglg-setting-label' }, 'UI 效果'),
        uiStyleDescEl
      ),
      control: el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': 'UI 效果' }, ...uiStyleButtons),
      className: s.themeMode === 'glass' ? 'aglg-setting-group-disabled' : ''
    });
    controlSyncFns.push(() => {
      const isGlass = state.settings.themeMode === 'glass';
      uiStyleDescEl.textContent = isGlass ? '「玻璃」主题固定使用液态折射材质' : '默认（玻璃磨砂光效）或扁平（零模糊实色）';
      uiStyleRowEl.className = isGlass ? 'aglg-setting-row aglg-setting-group-disabled' : 'aglg-setting-row';
    });

    const getBlurDescText = st => {
      if (st.themeMode === 'glass') return '已在下方光学引擎独立控制';
      if (st.uiStyle === 'flat') return '扁平模式下已禁用背景模糊';
      return '微调浮层与面板毛玻璃强度（50%–130%）';
    };
    const blurDescEl = el('div', { className: 'aglg-setting-desc' }, getBlurDescText(s));
    const blurRowEl = settingRow({
      headNode: el('div', { className: 'aglg-setting-meta' },
        el('div', { className: 'aglg-setting-label' }, '磨砂模糊度'),
        blurDescEl
      ),
      control: el('div', { className: 'aglg-range-wrap' }, rangeInput, rangeValEl),
      className: (s.themeMode === 'glass' || s.uiStyle === 'flat') ? 'aglg-setting-group-disabled' : ''
    });
    controlSyncFns.push(() => {
      const isFlatOrGlass = state.settings.themeMode === 'glass' || state.settings.uiStyle === 'flat';
      blurDescEl.textContent = getBlurDescText(state.settings);
      blurRowEl.className = isFlatOrGlass ? 'aglg-setting-row aglg-setting-group-disabled' : 'aglg-setting-row';
    });

    const createOpticsSliderRow = ({ key, label, desc, min, max, step, fallback, format, noBorder = false }) => {
      const currentVal = Number(s[key] ?? fallback);
      const valEl = el('span', { className: 'aglg-range-val' }, format(currentVal));
      const inputEl = el('input', {
        type: 'range',
        className: 'aglg-range',
        min: String(min),
        max: String(max),
        step: String(step),
        value: String(currentVal),
        'aria-label': label,
        onInput: e => {
          const v = Number(e.target.value);
          valEl.textContent = format(v);
          syncRangeFill(inputEl);
          setGlassOptics({ [key]: v }, { commit: false });
        },
        onChange: e => {
          const v = Number(e.target.value);
          valEl.textContent = format(v);
          syncRangeFill(inputEl);
          void setGlassOptics({ [key]: v }, { commit: true });
        }
      });
      syncRangeFill(inputEl);
      controlSyncFns.push(() => {
        const nextVal = Number(state.settings[key] ?? fallback);
        if (document.activeElement !== inputEl) {
          inputEl.value = String(nextVal);
        }
        valEl.textContent = format(nextVal);
        syncRangeFill(inputEl);
      });
      return settingRow({
        title: label,
        desc,
        noBorder,
        control: el('div', { className: 'aglg-range-wrap' }, inputEl, valEl)
      });
    };

    const isSpecularGlassActive = () => state.settings.uiStyle !== 'flat';
    const specularRowEl = settingRow({
      title: '光标镜面高光',
      desc: '鼠标掠过弹窗与面板边缘时激活微光轮廓',
      noBorder: true,
      className: isSpecularGlassActive() ? '' : 'aglg-setting-group-disabled',
      control: switchControl(() => state.settings.glassSpecular !== false, '光标镜面高光', v => setGlassOptics({ glassSpecular: v }, { commit: true }))
    });
    controlSyncFns.push(() => {
      specularRowEl.className = isSpecularGlassActive()
        ? 'aglg-setting-row aglg-setting-row-noborder'
        : 'aglg-setting-row aglg-setting-row-noborder aglg-setting-group-disabled';
    });

    const opticsExpandedEl = el('div', { className: 'aglg-optics-panel', hidden: s.themeMode !== 'glass' },
      el('div', { className: 'aglg-optics-head' },
        el('span', null, '液态玻璃光学引擎'),
        el('span', { className: 'aglg-optics-badge' }, '已激活')
      ),
      createOpticsSliderRow({ key: 'glassRefraction', label: '折射弯折', desc: '控制边缘玻璃透镜弯曲强度', min: 0, max: 60, step: 1, fallback: 33, format: v => String(Math.round(v)) }),
      createOpticsSliderRow({ key: 'glassDispersion', label: 'RGB 色散', desc: '调节高光边缘的微弱棱镜色散', min: 0, max: 30, step: 1, fallback: 22, format: v => `${Math.round(v)}%` }),
      createOpticsSliderRow({ key: 'glassBlur', label: '玻璃雾度', desc: '控制毛玻璃前景扩散与通透感', min: 0, max: 10, step: 0.5, fallback: 2.5, format: v => String(Math.round(v * 2) / 2), noBorder: true })
    );
    const opticsCollapsedEl = el('div', { className: 'aglg-optics-collapsed', hidden: s.themeMode === 'glass' },
      el('span', { className: 'aglg-optics-collapsed-text' }, '液态玻璃光学引擎（折射弯折 · RGB 色散 · 玻璃雾度）仅在「玻璃」主题下生效'),
      el('button', {
        type: 'button',
        className: 'aglg-btn aglg-optics-switch-btn',
        onClick: () => void setThemeMode('glass')
      }, '切至玻璃预览')
    );
    controlSyncFns.push(() => {
      const isGlass = state.settings.themeMode === 'glass';
      opticsExpandedEl.hidden = !isGlass;
      opticsCollapsedEl.hidden = isGlass;
    });

    const orbsGroupEl = el('div', { className: s.orbsEnabled ? 'aglg-setting-subgroup' : 'aglg-setting-subgroup aglg-setting-group-disabled' },
      settingRow({
        title: '光球显示位置',
        desc: '独立控制光球出现在哪些区域（可多选）',
        control: el('div', { className: 'aglg-chip-group', role: 'group', 'aria-label': '光球显示位置' },
          checkChip('对话舞台', () => state.settings.orbsChatEnabled, () => void setOrbsSettings({ orbsChatEnabled: !state.settings.orbsChatEnabled })),
          checkChip('侧栏状态', () => state.settings.orbsSidebarEnabled, () => void setOrbsSettings({ orbsSidebarEnabled: !state.settings.orbsSidebarEnabled }))
        )
      }),
      settingRow({
        title: '光球形态预览',
        desc: '固定形态便于调试，推荐保持自动同步',
        control: orbModeSelect
      })
    );
    controlSyncFns.push(() => {
      orbsGroupEl.className = state.settings.orbsEnabled ? 'aglg-setting-subgroup' : 'aglg-setting-subgroup aglg-setting-group-disabled';
    });

    const streamStyleOptionMeta = [
      { id: 'liquid', label: '液态流光', desc: '渐变柔亮推流，过渡感最强（默认）' },
      { id: 'curtain', label: '柔焦笔锋', desc: '轻量渐显跟随光标落笔' },
      { id: 'editorial', label: '段落轻浮', desc: '整段上浮呼吸感，清爽耐看' },
      { id: 'fluid', label: '恒速溪流', desc: '匀速平滑输出，适合长文本' }
    ];
    const streamStyleButtons = streamStyleOptionMeta.map(opt => {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-stream-option',
        'aria-pressed': (s.smoothStreamingStyle || 'liquid') === opt.id ? 'true' : 'false',
        onClick: () => void setSmoothStreamingConfig({ smoothStreamingStyle: opt.id }, { commit: true })
      },
        el('div', { className: 'aglg-stream-option-head' },
          el('span', { className: 'aglg-stream-option-title' }, opt.label),
          el('span', { className: 'aglg-stream-option-dot', 'aria-hidden': 'true' })
        ),
        el('div', { className: 'aglg-stream-option-desc' }, opt.desc)
      );
      controlSyncFns.push(() => {
        btn.setAttribute('aria-pressed', (state.settings.smoothStreamingStyle || 'liquid') === opt.id ? 'true' : 'false');
      });
      return btn;
    });

    const streamSpeedInit = Math.round(Math.min(2, Math.max(0.5, Number(s.smoothStreamingSpeed) || 0.8)) * 10) / 10;
    const streamSpeedValEl = el('span', { className: 'aglg-range-val' }, `${streamSpeedInit.toFixed(1)}x`);
    const streamSpeedInput = el('input', {
      type: 'range',
      className: 'aglg-range',
      min: '0.5',
      max: '2',
      step: '0.1',
      value: String(streamSpeedInit),
      'aria-label': '动画速度',
      onInput: e => {
        const val = Math.round(Math.min(2, Math.max(0.5, Number(e.target.value) || 0.8)) * 10) / 10;
        streamSpeedValEl.textContent = `${val.toFixed(1)}x`;
        syncRangeFill(streamSpeedInput);
        setSmoothStreamingConfig({ smoothStreamingSpeed: val }, { commit: false });
      },
      onChange: e => {
        const val = Math.round(Math.min(2, Math.max(0.5, Number(e.target.value) || 0.8)) * 10) / 10;
        streamSpeedValEl.textContent = `${val.toFixed(1)}x`;
        syncRangeFill(streamSpeedInput);
        void setSmoothStreamingConfig({ smoothStreamingSpeed: val }, { commit: true });
      }
    });
    syncRangeFill(streamSpeedInput);
    controlSyncFns.push(() => {
      const nextVal = Math.round(Math.min(2, Math.max(0.5, Number(state.settings.smoothStreamingSpeed) || 0.8)) * 10) / 10;
      if (document.activeElement !== streamSpeedInput) {
        streamSpeedInput.value = String(nextVal);
      }
      streamSpeedValEl.textContent = `${nextVal.toFixed(1)}x`;
      syncRangeFill(streamSpeedInput);
    });

    const streamGroupEl = el('div', { className: s.smoothStreamingEnabled ? 'aglg-setting-subgroup' : 'aglg-setting-subgroup aglg-setting-group-disabled' },
      settingRow({
        title: '流式风格',
        desc: '选择文本落笔视觉质感',
        stacked: true,
        control: el('div', { className: 'aglg-stream-grid', role: 'group', 'aria-label': '流式风格' }, ...streamStyleButtons)
      }),
      settingRow({
        title: '动画速度',
        desc: '调节流式字符推进倍率（0.5x – 2.0x）',
        control: el('div', { className: 'aglg-range-wrap' }, streamSpeedInput, streamSpeedValEl)
      }),
      settingRow({
        title: '代码块免动画直出',
        desc: '流式生成代码块与表格时跳过动画，显著降低长代码掉帧',
        control: switchControl(() => state.settings.smoothStreamingSkipCodeAnim !== false, '代码块免动画直出', v => setSmoothStreamingConfig({ smoothStreamingSkipCodeAnim: v }, { commit: true }))
      })
    );
    controlSyncFns.push(() => {
      streamGroupEl.className = state.settings.smoothStreamingEnabled ? 'aglg-setting-subgroup' : 'aglg-setting-subgroup aglg-setting-group-disabled';
    });

    const convSwitchStyleButtons = [
      { id: 'fade', label: '柔淡入' },
      { id: 'rise', label: '轻上浮' },
      { id: 'slide', label: '轻推入' },
      { id: 'off', label: '关闭' }
    ].map(opt => {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-theme-seg-btn',
        'aria-pressed': (s.convSwitchStyle || 'fade') === opt.id ? 'true' : 'false',
        onClick: () => void setConvSwitchStyle(opt.id)
      }, opt.label);
      controlSyncFns.push(() => {
        btn.setAttribute('aria-pressed', (state.settings.convSwitchStyle || 'fade') === opt.id ? 'true' : 'false');
      });
      return btn;
    });

    const sendBubbleStyleOptionMeta = [
      { id: 'editorial', label: '短距轻浮', desc: '无回弹平滑上浮，稳重耐看' },
      { id: 'spring', label: '微弹落定', desc: '物理弹簧轻柔过冲，落点反馈清晰' },
      { id: 'corner', label: '右下角弹出', desc: '右下角缩放展开，气泡吐出感' },
      { id: 'glass', label: '柔焦汇聚', desc: '轻量柔焦与高光渐清，适配玻璃（默认）' },
      { id: 'diagonal', label: '斜向弧线', desc: '偏左下轻弧滑入，保留方向引导' },
      { id: 'off', label: '关闭', desc: '不启用发送气泡入场动画' }
    ];
    const sendBubbleStyleButtons = sendBubbleStyleOptionMeta.map(opt => {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-stream-option',
        'aria-pressed': (s.sendBubbleStyle || 'glass') === opt.id ? 'true' : 'false',
        onClick: () => void setSendBubbleStyle(opt.id)
      },
        el('div', { className: 'aglg-stream-option-head' },
          el('span', { className: 'aglg-stream-option-title' }, opt.label),
          el('span', { className: 'aglg-stream-option-dot', 'aria-hidden': 'true' })
        ),
        el('div', { className: 'aglg-stream-option-desc' }, opt.desc)
      );
      controlSyncFns.push(() => {
        btn.setAttribute('aria-pressed', (state.settings.sendBubbleStyle || 'glass') === opt.id ? 'true' : 'false');
      });
      return btn;
    });

    const cliSubEl = el('div', { className: 'aglg-cli-desc' });
    const cliActionsEl = el('div', { className: 'aglg-cli-actions' });
    const cliErrEl = el('div', { className: 'aglg-cli-error', hidden: true });
    controlSyncFns.push(() => {
      const cli = state.agyCli;
      let tone = 'muted';
      let descText = '';
      if (cli.installing) {
        descText = '正在执行官方安装脚本，请稍候...';
      } else if (cli.loading && !cli.checked) {
        descText = '正在检测 Antigravity CLI 状态...';
      } else if (!cli.installed) {
        descText = '未安装 · 安装后支持分支弹窗后台静默提交';
      } else if (!cli.authenticated) {
        tone = 'warn';
        descText = `待登录${cli.version ? ` · v${cli.version}` : ''} · 需在终端完成账号认证`;
      } else {
        tone = 'ok';
        descText = `已就绪${cli.version ? ` · v${cli.version}` : ''}`;
      }
      cliSubEl.replaceChildren(
        el('span', { className: 'aglg-cli-dot', 'data-tone': tone, 'aria-hidden': 'true' }),
        el('span', null, descText)
      );

      const prevCliWrap = cliActionsEl.querySelector('.aglg-action-droplet-wrap');
      const prevCliMerged = prevCliWrap ? prevCliWrap.dataset.merged === '1' : undefined;
      const nodes = [];
      if (!cli.installed) {
        nodes.push(
          createDropletActionButton({
            label: '安装 CLI',
            busyLabel: '安装中...',
            busy: Boolean(cli.installing),
            prevBusy: prevCliMerged,
            disabled: Boolean(cli.installing || cli.loading),
            primary: true,
            onClick: () => void handleInstallAgyCli()
          })
        );
      } else if (!cli.authenticated) {
        nodes.push(
          el('button', {
            type: 'button',
            className: 'aglg-btn aglg-btn-primary',
            disabled: cli.loading,
            onClick: () => void handleOpenAgyCliLogin()
          }, '终端登录'),
          el('button', {
            type: 'button',
            className: 'aglg-btn',
            disabled: cli.loading,
            onClick: () => void fetchAgyCliStatus(true)
          }, cli.loading ? '检测中...' : '重新检测')
        );
      } else {
        nodes.push(
          el('button', {
            type: 'button',
            className: 'aglg-btn',
            disabled: cli.loading,
            onClick: () => void fetchAgyCliStatus(true)
          }, cli.loading ? '检测中...' : '重新检测')
        );
      }
      cliActionsEl.replaceChildren(...nodes);

      if (cli.error) {
        cliErrEl.textContent = cli.error;
        cliErrEl.hidden = false;
      } else {
        cliErrEl.textContent = '';
        cliErrEl.hidden = true;
      }
    });

    const updateVerEl = el('span', { className: 'aglg-update-ver', hidden: true });
    const updateSubEl = el('div', { className: 'aglg-cli-desc' });
    const updateActionsEl = el('div', { className: 'aglg-cli-actions' });
    const updateNotesEl = el('div', { className: 'aglg-update-notes', hidden: true });
    const updateErrEl = el('div', { className: 'aglg-cli-error', hidden: true });
    controlSyncFns.push(() => {
      const up = state.pluginUpdate;
      if (up.currentVersion) {
        updateVerEl.textContent = `v${up.currentVersion}`;
        updateVerEl.hidden = false;
      } else {
        updateVerEl.textContent = '';
        updateVerEl.hidden = true;
      }

      const targetLabel = formatPluginUpdateTarget(up);
      let tone = 'muted';
      let descText = '';
      if (up.restarting) {
        tone = 'ok';
        descText = `已更新至 ${targetLabel || (up.currentVersion ? `v${up.currentVersion}` : '')}，正在重启 Antigravity...`;
      } else if (up.updating) {
        tone = 'warn';
        descText = '正在拉取最新代码并替换插件文件，请稍候...';
      } else if (up.checking) {
        descText = '正在从 Gitee 检查更新...';
      } else if (up.checked && up.hasUpdate) {
        tone = 'warn';
        descText = up.isSymlink
          ? `发现新版本 ${targetLabel} · 开发软链接模式，请使用 git pull`
          : `发现新版本 ${targetLabel}`;
      } else if (up.checked && !up.hasUpdate) {
        tone = 'ok';
        descText = `已是最新版本${up.isSymlink ? ' · 本地开发模式' : ''}`;
      } else {
        descText = `手动检查 Gitee 最新版本${up.isSymlink ? ' · 本地开发模式' : ''}`;
      }
      updateSubEl.replaceChildren(
        el('span', { className: 'aglg-cli-dot', 'data-tone': tone, 'aria-hidden': 'true' }),
        el('span', null, descText)
      );

      const prevUpWrap = updateActionsEl.querySelector('.aglg-action-droplet-wrap');
      const prevUpMerged = prevUpWrap ? prevUpWrap.dataset.merged === '1' : undefined;
      const actionNodes = [];
      const busy = up.checking || up.updating || up.restarting;
      if (up.hasUpdate && !up.isSymlink && !up.restarting) {
        actionNodes.push(
          createDropletActionButton({
            label: '更新并重启',
            busyLabel: '更新中...',
            busy: Boolean(up.updating),
            prevBusy: prevUpMerged,
            disabled: Boolean(busy),
            primary: true,
            onClick: () => void handleApplyPluginUpdate()
          }),
          el('button', {
            type: 'button',
            className: 'aglg-btn',
            disabled: busy,
            onClick: () => void handleCheckPluginUpdate()
          }, '重新检查')
        );
      } else {
        actionNodes.push(
          createDropletActionButton({
            label: '检查更新',
            busyLabel: '检查中...',
            busy: Boolean(up.checking),
            prevBusy: prevUpMerged,
            disabled: Boolean(busy),
            primary: false,
            onClick: () => void handleCheckPluginUpdate()
          })
        );
      }
      updateActionsEl.replaceChildren(...actionNodes);

      if (up.hasUpdate && (up.latestVersion || up.latestCommit)) {
        const tagLabel = up.notesSource === 'changelog' ? '更新日志' : up.notesSource === 'commits' ? '近期提交' : '';
        const notesList = Array.isArray(up.notes) ? up.notes : [];
        const visibleNotes = up.notesExpanded ? notesList : notesList.slice(0, 5);
        const noteNodes = [
          el('div', { className: 'aglg-update-notes-head' },
            el('span', null, `${targetLabel || '新版本'} 更新内容`),
            tagLabel ? el('span', { className: 'aglg-update-notes-tag' }, tagLabel) : null
          )
        ];
        if (visibleNotes.length) {
          noteNodes.push(
            el('ul', { className: 'aglg-update-notes-list' },
              ...visibleNotes.map(item => el('li', null, item))
            )
          );
          if (notesList.length > 5) {
            noteNodes.push(
              el('button', {
                type: 'button',
                className: 'aglg-update-notes-more',
                onClick: () => {
                  up.notesExpanded = !up.notesExpanded;
                  syncAgyCliSettingsUi();
                }
              }, up.notesExpanded ? '收起' : `展开全部 ${notesList.length} 条`)
            );
          }
        }
        noteNodes.push(
          el('div', { className: 'aglg-update-notes-hint' },
            up.isSymlink
              ? '当前为本地开发软链接模式，不会自动覆盖源码目录，请在仓库目录执行 git pull。'
              : '更新过程会短暂关闭并重新打开 Antigravity，建议等待当前对话结束后再操作。'
          )
        );
        updateNotesEl.replaceChildren(...noteNodes);
        updateNotesEl.hidden = false;
      } else {
        updateNotesEl.replaceChildren();
        updateNotesEl.hidden = true;
      }

      if (up.error) {
        updateErrEl.textContent = up.error;
        updateErrEl.hidden = false;
      } else {
        updateErrEl.textContent = '';
        updateErrEl.hidden = true;
      }
    });

    const root = el('div', { className: 'aglg-settings-stack' },
      sectionGroup('外观与材质',
        themeRowEl,
        uiStyleRowEl,
        blurRowEl,
        specularRowEl,
        opticsExpandedEl,
        opticsCollapsedEl
      ),
      sectionGroup('动效与流式',
        settingRow({
          headNode: el('div', { className: 'aglg-setting-orb-head' },
            orbMiniStage,
            settingHead('Thinking Orbs 动态光球', '用实时粒子光球体现等待、思考与工具调用状态')
          ),
          control: switchControl(() => state.settings.orbsEnabled, 'Thinking Orbs', v => setOrbsSettings({ orbsEnabled: v }))
        }),
        orbsGroupEl,
        settingRow({
          title: '流式输出顺滑防抖',
          desc: '平滑 AI 生成时的逐字抖动与段落跳变',
          control: switchControl(() => state.settings.smoothStreamingEnabled, '流式输出顺滑防抖', v => setSmoothStreaming(v))
        }),
        streamGroupEl,
        settingRow({
          title: '发送气泡动效',
          desc: '选择发送消息时的原生气泡入场手感（无克隆层、零错位）',
          stacked: true,
          control: el('div', { className: 'aglg-stream-grid', role: 'group', 'aria-label': '发送气泡动效' }, ...sendBubbleStyleButtons)
        }),
        settingRow({
          title: '会话切换动效',
          desc: '仅对主聊天内容层播放轻量转场，不拖慢外层毛玻璃',
          control: el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': '会话切换动效' }, ...convSwitchStyleButtons)
        }),
        settingRow({
          title: '运动期毛玻璃减压',
          desc: '切换会话、快速滚动或高速吐字时临时简化玻璃折射滤镜以稳帧',
          noBorder: true,
          control: switchControl(() => state.settings.motionFilterRelief !== false, '运动期毛玻璃减压', v => setMotionFilterRelief(v))
        })
      ),
      sectionGroup('界面与遥测',
        settingRow({
          title: '布局重构优化',
          desc: '重整输入栏、原生设置弹窗与分支条的边距及层级',
          control: switchControl(() => state.settings.layoutRefinementEnabled, '布局重构优化', v => setLayoutRefinement(v))
        }),
        settingRow({
          title: '界面中文汉化',
          desc: '将宿主菜单、设置项与欢迎语实时翻译为简体中文',
          control: switchControl(() => state.settings.localizeHostUi, '界面中文汉化', v => setLocalizeHostUi(v))
        }),
        settingRow({
          title: '冷启动自动重启注入 (macOS)',
          desc: '检测到 Antigravity 冷启动更新后自动补齐样式注入',
          control: switchControl(() => state.settings.macAutoRelaunch !== false, '冷启动自动重启注入 (macOS)', v => setMacAutoRelaunch(v))
        }),
        settingRow({
          title: '输入框遥测胶囊',
          desc: '勾选底部工具栏展示的实时指标（可多选）',
          noBorder: true,
          control: el('div', { className: 'aglg-chip-group', role: 'group', 'aria-label': '输入框遥测胶囊' },
            checkChip('上下文', () => state.settings.showContextRing, () => void setComposerTelemetrySettings({ showContextRing: !state.settings.showContextRing })),
            checkChip('速率', () => state.settings.showSpeedStats, () => void setComposerTelemetrySettings({ showSpeedStats: !state.settings.showSpeedStats })),
            checkChip('用量', () => state.settings.showQuotaPill !== false, () => void setComposerTelemetrySettings({ showQuotaPill: state.settings.showQuotaPill === false }))
          )
        })
      ),
      sectionGroup('费用与单价',
        settingRow({
          title: '费用显示币种',
          desc: '用于概览估算、节省金额与价格表换算',
          control: el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': '费用显示币种' }, ...currencyButtons)
        }),
        renderEmbeddedPricingRow(data)
      ),
      sectionGroup('工具与更新',
        settingRow({
          className: 'aglg-cli-row',
          headNode: el('div', { className: 'aglg-cli-meta' },
            el('div', { className: 'aglg-setting-label' }, 'Antigravity CLI (agy)'),
            cliSubEl
          ),
          control: cliActionsEl
        }),
        cliErrEl,
        (() => {
          const r = settingRow({
            className: 'aglg-cli-row',
            noBorder: true,
            headNode: el('div', { className: 'aglg-cli-meta' },
              el('div', { className: 'aglg-update-title-row' },
                el('span', { className: 'aglg-setting-label' }, 'Vantage 插件版本'),
                updateVerEl
              ),
              updateSubEl
            ),
            control: updateActionsEl
          });
          r.dataset.aglgSettingSection = 'plugin-update';
          return r;
        })(),
        updateNotesEl,
        updateErrEl
      )
    );
    root.__aglgSyncSettingsControls = () => {
      for (const fn of controlSyncFns) fn();
      if (root.isConnected) {
        for (const seg of root.querySelectorAll('.aglg-theme-segmented')) {
          syncSlidingPill(seg, { animateSwell: true });
        }
      }
    };
    root.__aglgSyncSettingsControls();
    requestAnimationFrame(() => {
      if (!root.isConnected) return;
      for (const seg of root.querySelectorAll('.aglg-theme-segmented')) {
        syncSlidingPill(seg, { animateSwell: false });
      }
    });
    return root;
  }

  function renderDashboardViewportOnly({ animateTab = false } = {}) {
    closeDropdown();
    const viewport = state.shellEl?.querySelector('.aglg-viewport');
    if (!viewport) return;
    const prevTab = viewport.dataset.aglgRenderedTab || '';
    const prevScrollTop = prevTab === state.activeTab ? viewport.scrollTop : 0;
    for (const node of viewport.querySelectorAll('canvas')) {
      node.__aglgOrbHandle?.destroy?.();
    }
    if (animateTab && !isReducedMotion()) {
      viewport.dataset.aglgTabAnim = '1';
      clearTimeout(viewport.__aglgTabAnimTimer);
      viewport.__aglgTabAnimTimer = setTimeout(() => {
        if (viewport.isConnected) delete viewport.dataset.aglgTabAnim;
      }, 560);
    } else {
      clearTimeout(viewport.__aglgTabAnimTimer);
      delete viewport.dataset.aglgTabAnim;
    }
    viewport.replaceChildren();
    if (state.dashboardError) {
      viewport.append(el('div', { className: 'aglg-card', style: { color: 'var(--studio-danger-ink)' } }, state.dashboardError));
      return;
    }
    if (!state.dashboardData && state.dashboardLoading && state.activeTab !== 'monitor' && state.activeTab !== 'settings') {
      viewport.append(el('div', { className: 'aglg-card aglg-muted' }, '正在解析本地会话数据库...'));
      return;
    }
    if (!state.dashboardData && state.activeTab !== 'monitor' && state.activeTab !== 'settings') return;

    if (!TABS.some(t => t.id === state.activeTab)) state.activeTab = 'overview';
    if (state.activeTab === 'overview') viewport.append(renderOverviewTab(state.dashboardData));
    else if (state.activeTab === 'monitor') viewport.append(renderMonitorTab(state.dashboardData));
    else if (state.activeTab === 'settings') viewport.append(renderSettingsTab(state.dashboardData));

    if (animateTab && !isReducedMotion()) {
      const cards = viewport.querySelectorAll('.aglg-metric-grid > .aglg-card, .aglg-grid-2 > .aglg-card, .aglg-settings-stack > .aglg-settings-section, .aglg-settings-stack > .aglg-card, .aglg-monitor-quota-grid > .aglg-card, .aglg-monitor-stack > .aglg-card, .aglg-monitor-requests > .aglg-card, .aglg-viewport > div > .aglg-card, .aglg-viewport > .aglg-card');
      cards.forEach((card, i) => {
        card.dataset.aglgStagger = '1';
        card.style.setProperty('--aglg-stagger-i', String(Math.min(i, 8)));
      });
      const rows = viewport.querySelectorAll('.aglg-table tbody tr');
      const maxRows = Math.min(rows.length, 8);
      for (let i = 0; i < maxRows; i++) {
        rows[i].dataset.aglgStagger = '1';
        rows[i].style.setProperty('--aglg-stagger-i', String(i + 2));
      }
    }

    viewport.dataset.aglgRenderedTab = state.activeTab;
    viewport.scrollTop = prevScrollTop;
    updateOrbScheduler();
  }

  function ensureDashboardPanelShell() {
    if (!state.dashboardOpen || !state.shellEl) return null;

    let panel = state.shellEl.querySelector('.aglg-panel');
    if (!panel) {
      if (!TABS.some(t => t.id === state.activeTab)) state.activeTab = 'overview';
      const tabsEl = el('nav', { className: 'aglg-tabs', role: 'tablist', 'aria-label': 'Vantage 视图' },
        ...TABS.map(tab =>
          el('button', {
            type: 'button',
            role: 'tab',
            className: 'aglg-tab',
            'data-tab-id': tab.id,
            'aria-selected': state.activeTab === tab.id ? 'true' : 'false',
            onClick: () => {
              const changed = state.activeTab !== tab.id;
              state.activeTab = tab.id;
              for (const b of tabsEl.querySelectorAll('.aglg-tab')) {
                b.setAttribute('aria-selected', b.dataset.tabId === tab.id ? 'true' : 'false');
              }
              syncSlidingPill(tabsEl, { animateSwell: changed });
              if (tab.id === 'monitor') {
                syncLiveQuotaFromStore({ silent: true });
                void requestLiveQuotaRefresh();
              }
              if (tab.id === 'settings') {
                if (!state.agyCli.checked) void fetchAgyCliStatus(false);
                if (!state.pluginUpdate.infoLoaded) void fetchPluginUpdateInfo();
                if (!state.dashboardData && !state.dashboardLoading) void loadDashboardData();
              }
              renderDashboardViewportOnly({ animateTab: changed });
            }
          }, tab.label)
        )
      );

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
          el('div', { className: 'aglg-brand' },
            el('div', { className: 'aglg-brand-icon' }, buildBrandSvg()),
            el('h1', { className: 'aglg-brand-title' }, 'Vantage')
          ),
          tabsEl,
          el('div', { className: 'aglg-header-controls' }, closeBtn)
        ),
        viewportEl
      );

      state.shellEl.replaceChildren(panel);
      syncSlidingPill(tabsEl);
      state.dashboardTabsRo?.disconnect?.();
      state.dashboardTabsRo = null;
      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => syncSlidingPill(tabsEl));
        ro.observe(tabsEl);
        state.dashboardTabsRo = ro;
      }
    }
    return panel;
  }

  function renderDashboard() {
    if (!ensureDashboardPanelShell()) return;
    renderDashboardViewportOnly();
  }

  function mountSidebarEntry() {
    if (!isPluginUiActive()) {
      closeDashboard(true);
      for (const node of document.querySelectorAll('[data-aglg-root="sidebar-nav"]')) node.remove();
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
      const updateBadge = el('span', {
        className: 'aglg-nav-update-badge',
        'data-aglg-nav-update': '1',
        'data-state': 'idle',
        hidden: true,
        onClick: ev => {
          ev.stopPropagation();
          const up = state.pluginUpdate;
          if (up.updating || up.restarting) return;
          if (up.isSymlink) {
            openSettingsTab({ focusUpdate: true });
            return;
          }
          void handleApplyPluginUpdate();
        }
      },
        el('span', { className: 'aglg-nav-update-text-idle' }, '新版本'),
        el('span', { className: 'aglg-nav-update-text-hover' }, '更新并重启'),
        el('span', { className: 'aglg-nav-update-spinner', 'aria-hidden': 'true' }, buildRefreshSvg(true))
      );

      const btn = el('button', {
        type: 'button',
        className: 'aglg-nav-btn',
        'data-testid': 'aglg-sidebar-nav-btn',
        onClick: () => {
          if (state.dashboardOpen) closeDashboard();
          else openDashboard();
        }
      }, buildBrandSvg(), el('span', { className: 'aglg-nav-label' }, 'Vantage'), updateBadge);

      if (state.dashboardOpen) btn.setAttribute('aria-current', 'page');
      state.navBtnEl = btn;
      wrap = el('div', { className: 'aglg-nav-wrap', 'data-aglg-root': 'sidebar-nav' }, btn);

      let anchor = customizations;
      while (anchor && anchor.parentElement && anchor.parentElement !== targetParent) {
        anchor = anchor.parentElement;
      }
      targetParent.insertBefore(wrap, anchor?.nextSibling || null);
    }
    syncSidebarUpdateBadge();
  }

