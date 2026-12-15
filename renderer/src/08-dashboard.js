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
    void callHost('settings.get')
      .then(s => {
        if (s && !state.disposed) globalThis.__aglgApplySettings?.(s);
      })
      .catch(() => {});
    void loadDashboardData();
    if (!state.liveQuota.groups.length || Date.now() - state.liveQuota.fetchedAt > 30_000) {
      void fetchLiveQuota(false);
    }
  }

  function closeDashboard(immediate = false) {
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
      onInput: debounce(e => {
        state.searchFilter = e.target.value;
        state.reqLimit = 80;
        refreshListOnly();
      }, 120)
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
      onInput: debounce(e => {
        state.errSearch = e.target.value;
        state.errLimit = 80;
        refreshErrorDetails();
      }, 120)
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
    const isCny = state.settings.currency === 'CNY';
    const hasAnyCustom = rows.some(r => r.isCustom);
    const rateNote = isCny ? `（≈ 1:${USD_TO_CNY} CNY）` : '';
    const syncText = pricingInfo.checkedAt
      ? `官方同步于 ${fmtTime(Date.parse(pricingInfo.checkedAt))} · 单位 USD / 1M Tokens${rateNote}`
      : `内置官方标准价基线 · 单位 USD / 1M Tokens${rateNote}`;

    const parseNonNeg = raw => {
      const s = String(raw ?? '').trim();
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };

    return el('section', { className: 'aglg-card' },
      el('div', { className: 'aglg-card-head' },
        el('div', null,
          el('h3', { className: 'aglg-card-title' }, '模型单价'),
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
            disabled: !hasAnyCustom,
            onClick: async () => {
              try {
                const next = await callHost('pricing.reset');
                if (next) state.settings = next;
                state.pricingError = '';
                await loadDashboardData();
              } catch (err) {
                state.pricingError = err?.message || '恢复默认失败';
                if (state.dashboardOpen && state.activeTab === 'pricing') renderDashboardViewportOnly();
              }
            }
          }, '全部恢复默认')
        )
      ),
      state.pricingError
        ? el('div', { style: { color: 'var(--studio-danger-ink)', fontSize: '12px', marginBottom: '10px' } }, state.pricingError)
        : null,
      el('div', { className: 'aglg-table-wrap' },
        el('table', { className: 'aglg-table aglg-pricing-table' },
          el('thead', null, el('tr', null,
            el('th', null, '模型'),
            el('th', null, '输入 (USD / 1M)'),
            el('th', null, '缓存 (USD / 1M)'),
            el('th', null, '输出 (USD / 1M)'),
            el('th', null, '操作')
          )),
          el('tbody', null, ...rows.map(row => {
            const origVals = [Number(row.inputPerM), Number(row.cacheReadPerM), Number(row.outputPerM)];
            const fieldSpecs = [
              { orig: origVals[0], label: `${row.displayName} 输入单价`, step: '0.01' },
              { orig: origVals[1], label: `${row.displayName} 缓存单价`, step: '0.005' },
              { orig: origVals[2], label: `${row.displayName} 输出单价`, step: '0.01' }
            ];
            let saving = false;
            const saveLabel = row.isCustom ? '更新' : '保存';
            const saveBtn = el('button', {
              type: 'button',
              className: 'aglg-btn aglg-price-save-btn',
              disabled: true
            }, saveLabel);

            const cells = [];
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
              const canSave = !saving && allValid && anyDirty;
              saveBtn.disabled = !canSave;
              saveBtn.classList.toggle('aglg-btn-primary', canSave);
              return { allValid, anyDirty, vals };
            };

            const doSave = async () => {
              const { allValid, anyDirty, vals } = syncRowState();
              if (saving || !allValid || !anyDirty) return;
              saving = true;
              saveBtn.disabled = true;
              saveBtn.classList.remove('aglg-btn-primary');
              saveBtn.textContent = '保存中...';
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
                state.pricingError = err?.message || '保存单价失败';
                if (state.dashboardOpen && state.activeTab === 'pricing') renderDashboardViewportOnly();
              } finally {
                saving = false;
              }
            };

            saveBtn.addEventListener('click', () => void doSave());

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

            return el('tr', null,
              el('td', null,
                el('div', { className: 'aglg-price-model' },
                  el('span', { className: 'aglg-price-model-name', title: row.displayName }, row.displayName),
                  row.isCustom ? el('span', { className: 'aglg-badge', 'data-tone': 'info' }, '自定义') : null
                )
              ),
              ...cellEls.map(c => el('td', null, c)),
              el('td', null, saveBtn)
            );
          }))
        )
      )
    );
  }

  function syncSettingsTabControls() {
    const root = state.shellEl?.querySelector('.aglg-viewport > .aglg-settings-stack');
    if (typeof root?.__aglgSyncSettingsControls !== 'function') return false;
    root.__aglgSyncSettingsControls();
    return true;
  }

  function renderSettingsTab() {
    const s = state.settings;
    const controlSyncFns = [];

    const switchControl = (getChecked, ariaLabel, onToggle) => {
      const btn = el('button', {
        type: 'button',
        role: 'switch',
        className: 'aglg-switch',
        'aria-checked': getChecked() ? 'true' : 'false',
        'aria-label': ariaLabel,
        onClick: () => void onToggle(!getChecked())
      }, el('span', { className: 'aglg-switch-thumb' }));
      controlSyncFns.push(() => {
        btn.setAttribute('aria-checked', getChecked() ? 'true' : 'false');
      });
      return btn;
    };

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
        const val = Math.max(50, Math.min(130, Math.round(Number(e.target.value) || 100)));
        rangeValEl.textContent = `${val}%`;
        setBackdropIntensity(val, { commit: false });
      },
      onChange: e => void setBackdropIntensity(e.target.value, { commit: true })
    });
    controlSyncFns.push(() => {
      const nextVal = Math.round(Number(state.settings.backdropIntensity) || 100);
      if (document.activeElement !== rangeInput) {
        rangeInput.value = String(nextVal);
      }
      rangeValEl.textContent = `${nextVal}%`;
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

    const togglePill = (label, getActive, onClick) => {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-toggle-pill',
        'aria-pressed': getActive() ? 'true' : 'false',
        onClick
      }, label);
      controlSyncFns.push(() => {
        btn.setAttribute('aria-pressed', getActive() ? 'true' : 'false');
      });
      return btn;
    };

    const themeButtons = [
      { id: 'light', label: '暖石' },
      { id: 'dark', label: '深炭' },
      { id: 'auto', label: '自动' }
    ].map(opt => {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-theme-seg-btn',
        'aria-pressed': (s.themeMode || 'auto') === opt.id ? 'true' : 'false',
        onClick: () => void setThemeMode(opt.id)
      }, opt.label);
      controlSyncFns.push(() => {
        btn.setAttribute('aria-pressed', (state.settings.themeMode || 'auto') === opt.id ? 'true' : 'false');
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

    const glassGroupEl = el('div', { className: s.glassThemeEnabled ? '' : 'aglg-setting-group-disabled' },
      el('div', { className: 'aglg-setting-row' },
        el('div', { className: 'aglg-setting-label' }, '配色'),
        el('div', { className: 'aglg-setting-control' },
          el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': '配色' }, ...themeButtons)
        )
      ),
      el('div', { className: 'aglg-setting-row' },
        el('div', { className: 'aglg-setting-label' }, '模糊度'),
        el('div', { className: 'aglg-setting-control' },
          el('div', { className: 'aglg-range-wrap' }, rangeInput, rangeValEl)
        )
      )
    );
    controlSyncFns.push(() => {
      glassGroupEl.className = state.settings.glassThemeEnabled ? '' : 'aglg-setting-group-disabled';
    });

    const orbsGroupEl = el('div', { className: s.orbsEnabled ? '' : 'aglg-setting-group-disabled' },
      el('div', { className: 'aglg-setting-row' },
        el('div', { className: 'aglg-setting-label' }, '光球位置'),
        el('div', { className: 'aglg-setting-control' },
          el('div', { className: 'aglg-toggle-group', role: 'group', 'aria-label': '光球位置' },
            togglePill('对话', () => state.settings.orbsChatEnabled, () => void setOrbsSettings({ orbsChatEnabled: !state.settings.orbsChatEnabled })),
            togglePill('侧栏', () => state.settings.orbsSidebarEnabled, () => void setOrbsSettings({ orbsSidebarEnabled: !state.settings.orbsSidebarEnabled }))
          )
        )
      ),
      el('div', { className: 'aglg-setting-row' },
        el('div', { className: 'aglg-setting-label' }, '光球形态'),
        el('div', { className: 'aglg-setting-control' }, orbModeSelect)
      )
    );
    controlSyncFns.push(() => {
      orbsGroupEl.className = state.settings.orbsEnabled ? '' : 'aglg-setting-group-disabled';
    });

    const root = el('div', { className: 'aglg-settings-stack' },
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '外观')
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '液态玻璃'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(() => state.settings.glassThemeEnabled, '液态玻璃', v => setGlassThemeEnabled(v))
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '布局重构优化'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(() => state.settings.layoutRefinementEnabled, '布局重构优化', v => setLayoutRefinement(v))
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '界面中文汉化'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(() => state.settings.localizeHostUi, '界面中文汉化', v => setLocalizeHostUi(v))
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '冷启动自动重启注入 (macOS)'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(() => state.settings.macAutoRelaunch !== false, '冷启动自动重启注入 (macOS)', v => setMacAutoRelaunch(v))
          )
        ),
        glassGroupEl
      ),
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, 'Thinking Orbs')
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label', style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } },
            orbMiniStage,
            el('span', null, '启用动态光球')
          ),
          el('div', { className: 'aglg-setting-control' },
            switchControl(() => state.settings.orbsEnabled, 'Thinking Orbs', v => setOrbsSettings({ orbsEnabled: v }))
          )
        ),
        orbsGroupEl
      ),
      el('section', { className: 'aglg-card' },
        el('div', { className: 'aglg-card-head' },
          el('h3', { className: 'aglg-card-title' }, '交互与遥测')
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '流式输出顺滑防抖'),
          el('div', { className: 'aglg-setting-control' },
            switchControl(() => state.settings.smoothStreamingEnabled, '流式输出顺滑防抖', v => setSmoothStreaming(v))
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '输入框胶囊'),
          el('div', { className: 'aglg-setting-control' },
            el('div', { className: 'aglg-toggle-group', role: 'group', 'aria-label': '输入框胶囊' },
              togglePill('上下文', () => state.settings.showContextRing, () => void setComposerTelemetrySettings({ showContextRing: !state.settings.showContextRing })),
              togglePill('速率', () => state.settings.showSpeedStats, () => void setComposerTelemetrySettings({ showSpeedStats: !state.settings.showSpeedStats }))
            )
          )
        ),
        el('div', { className: 'aglg-setting-row' },
          el('div', { className: 'aglg-setting-label' }, '币种'),
          el('div', { className: 'aglg-setting-control' },
            el('div', { className: 'aglg-theme-segmented', role: 'group', 'aria-label': '币种' }, ...currencyButtons)
          )
        )
      )
    );
    root.__aglgSyncSettingsControls = () => {
      for (const fn of controlSyncFns) fn();
    };
    return root;
  }

  function renderDashboardViewportOnly() {
    closeDropdown();
    const viewport = state.shellEl?.querySelector('.aglg-viewport');
    if (!viewport) return;
    const prevTab = viewport.dataset.aglgRenderedTab || '';
    const prevScrollTop = prevTab === state.activeTab ? viewport.scrollTop : 0;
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
    viewport.dataset.aglgRenderedTab = state.activeTab;
    viewport.scrollTop = prevScrollTop;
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
      state.dashboardTabsRo?.disconnect?.();
      state.dashboardTabsRo = null;
      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => syncSlidingPill(tabsEl));
        ro.observe(tabsEl);
        state.dashboardTabsRo = ro;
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

