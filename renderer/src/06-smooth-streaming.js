  // ---------------------------------------------------------------------------
  // Figure 2: Sidebar Nav Entry + 3-Tab Vantage Dashboard (概览 / 监控 / 设置)
  // ---------------------------------------------------------------------------
  const TABS = [
    { id: 'overview', label: '概览' },
    { id: 'monitor', label: '监控' },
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
  let sidebarScrollSync = null;

  const MAIN_SIDEBAR_ROOT_SELECTOR = 'div.bg-sidebar[role="navigation"]:not(.agy-dialog *), aside.bg-sidebar[role="navigation"]:not(.agy-dialog *), [data-sidebar="sidebar"]:not(.agy-dialog *)';
  const MAIN_SIDEBAR_SCROLLER_SELECTOR = '[data-sidebar-scroll-container="true"]:not(.agy-dialog *), [data-testid="conversation-list-sidebar"]:not(.agy-dialog *)';
  let lastSuppressedSidebarRoot = null;
  let lastSuppressedSidebarScroller = null;

  function clearSidebarScrollbarSuppression() {
    lastSuppressedSidebarRoot = null;
    lastSuppressedSidebarScroller = null;
    for (const node of document.querySelectorAll('[data-aglg-hide-scrollbar]')) {
      delete node.dataset.aglgHideScrollbar;
      node.removeAttribute('data-native-scrollbar');
    }
    for (const node of document.querySelectorAll('[data-aglg-scrollbar-none]')) {
      delete node.dataset.aglgScrollbarNone;
      node.classList.remove('scrollbar-none');
    }
  }

  function syncSidebarScrollbarSuppression() {
    if (!isPluginUiActive() || document.documentElement.dataset.aglgGlass !== 'on') {
      clearSidebarScrollbarSuppression();
      return;
    }
    const sidebarRoot = document.querySelector(MAIN_SIDEBAR_ROOT_SELECTOR);
    if (sidebarRoot && !sidebarRoot.hasAttribute('data-native-scrollbar')) {
      sidebarRoot.setAttribute('data-native-scrollbar', '');
      sidebarRoot.dataset.aglgHideScrollbar = '1';
    }
    lastSuppressedSidebarRoot = sidebarRoot || null;

    const scrollers = document.querySelectorAll(MAIN_SIDEBAR_SCROLLER_SELECTOR);
    let primaryScroller = null;
    for (const scroller of scrollers) {
      if (!primaryScroller) primaryScroller = scroller;
      const scrollerParent = scroller.parentElement;
      if (scrollerParent && scrollerParent !== sidebarRoot && !scrollerParent.classList.contains('scrollbar-none')) {
        scrollerParent.classList.add('scrollbar-none');
        scrollerParent.dataset.aglgScrollbarNone = '1';
      }
      if (!scroller.classList.contains('scrollbar-none')) {
        scroller.classList.add('scrollbar-none');
        scroller.dataset.aglgScrollbarNone = '1';
        try {
          scroller.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false }));
        } catch {}
      }
    }
    lastSuppressedSidebarScroller = primaryScroller;
  }

  function guardSidebarOverlayScrollbarEvent(e) {
    if (state.disposed || !isPluginUiActive() || document.documentElement.dataset.aglgGlass !== 'on') return;
    if (
      lastSuppressedSidebarRoot?.isConnected
      && lastSuppressedSidebarRoot.hasAttribute('data-native-scrollbar')
      && lastSuppressedSidebarScroller?.isConnected
      && lastSuppressedSidebarScroller.classList.contains('scrollbar-none')
    ) {
      return;
    }
    const targetEl = e?.target?.nodeType === 1 ? e.target : null;
    if (!targetEl) return;
    if (targetEl.closest?.(MAIN_SIDEBAR_ROOT_SELECTOR) || targetEl.closest?.(MAIN_SIDEBAR_SCROLLER_SELECTOR)) {
      syncSidebarScrollbarSuppression();
    }
  }

  function mountSidebarScrollState() {
    syncSidebarScrollbarSuppression();
    if (!isPluginUiActive()) {
      if (sidebarScrollCleanup) {
        sidebarScrollCleanup();
        sidebarScrollCleanup = null;
        sidebarScrollSync = null;
        observedSidebarScroller = null;
      }
      return;
    }
    const scroller = document.querySelector('div.bg-sidebar [data-sidebar-scroll-container="true"]');
    if (!scroller) {
      if (sidebarScrollCleanup) {
        sidebarScrollCleanup();
        sidebarScrollCleanup = null;
        sidebarScrollSync = null;
        observedSidebarScroller = null;
      }
      return;
    }
    if (scroller !== observedSidebarScroller) {
      sidebarScrollCleanup?.();
      let heightCache = new WeakMap();
      const sectionYByIndex = new Map();
      const appliedRanges = new WeakMap();

      const clearItemAnim = el => {
        if (!el) return;
        const hadClip = el.dataset.aglgClipAnim !== undefined;
        const hadPush = el.dataset.aglgStickyPush !== undefined;
        if (!hadClip && !hadPush && !appliedRanges.has(el)) return;
        appliedRanges.delete(el);
        if (hadClip) {
          delete el.dataset.aglgClipAnim;
          el.style.removeProperty('--aglg-clip-start');
          el.style.removeProperty('--aglg-clip-end');
        }
        if (hadPush) {
          delete el.dataset.aglgStickyPush;
          el.style.removeProperty('--aglg-push-start');
          el.style.removeProperty('--aglg-push-end');
          el.style.removeProperty('--aglg-push-dist');
        }
      };

      const parseTranslateY = el => {
        if (el.style.position === 'sticky') return null;
        const tf = el.style.transform;
        if (!tf) return 0;
        const idx = tf.indexOf('translateY(');
        if (idx < 0) return 0;
        const val = parseFloat(tf.slice(idx + 11));
        return Number.isFinite(val) ? val : 0;
      };

      const isSectionHeaderItem = el => el.firstElementChild?.dataset?.testid === 'section-header';

      const syncRanges = () => {
        const listRoot = scroller.firstElementChild;
        if (!listRoot) return;
        const children = Array.from(listRoot.children);
        const items = [];
        const sections = [];

        for (const el of children) {
          if (el.dataset.index === undefined) continue;
          const isSec = isSectionHeaderItem(el);
          const isSticky = el.style.position === 'sticky';
          let h = heightCache.get(el);
          if (!h) {
            h = el.offsetHeight;
            if (h > 0) heightCache.set(el, h);
          }
          let y = isSticky ? null : parseTranslateY(el);
          if (isSec) {
            if (!isSticky && y !== null) {
              sectionYByIndex.set(el.dataset.index, y);
            } else if (isSticky) {
              y = el.dataset.index === '0' ? 0 : (sectionYByIndex.get(el.dataset.index) ?? null);
            }
          }
          const entry = { el, isSec, isSticky, y, h };
          items.push(entry);
          if (isSec && y !== null) sections.push(entry);
        }

        if (sections.length === 0) {
          for (const item of items) clearItemAnim(item.el);
          return;
        }

        sections.sort((a, b) => a.y - b.y);
        const stickyH = sections[0].h || 23;
        const firstSectionBottom = sections[0].y + stickyH;

        for (let i = 0; i < sections.length; i++) {
          const sec = sections[i];
          const el = sec.el;
          if (el.dataset.aglgClipAnim !== undefined) {
            delete el.dataset.aglgClipAnim;
            el.style.removeProperty('--aglg-clip-start');
            el.style.removeProperty('--aglg-clip-end');
          }
          let nextSec = null;
          for (let j = i + 1; j < sections.length; j++) {
            if (sections[j].y > sec.y) {
              nextSec = sections[j];
              break;
            }
          }
          if (nextSec) {
            const secH = sec.h || stickyH;
            const pushStart = Math.max(0, nextSec.y - secH);
            const pushEnd = nextSec.y;
            const pushDist = -secH;
            const key = `push:${pushStart}:${pushEnd}:${pushDist}`;
            if (appliedRanges.get(el) !== key) {
              appliedRanges.set(el, key);
              el.dataset.aglgStickyPush = '1';
              el.style.setProperty('--aglg-push-start', `${pushStart}px`);
              el.style.setProperty('--aglg-push-end', `${pushEnd}px`);
              el.style.setProperty('--aglg-push-dist', `${pushDist}px`);
            }
          } else if (el.dataset.aglgStickyPush !== undefined || appliedRanges.has(el)) {
            clearItemAnim(el);
          }
        }

        for (const item of items) {
          if (item.isSec) continue;
          const { el, y, h } = item;
          if (el.dataset.aglgStickyPush !== undefined) {
            delete el.dataset.aglgStickyPush;
            el.style.removeProperty('--aglg-push-start');
            el.style.removeProperty('--aglg-push-end');
            el.style.removeProperty('--aglg-push-dist');
          }
          if (y === null || y < firstSectionBottom - 0.5 || h <= 0) {
            clearItemAnim(el);
            continue;
          }
          const start = Math.max(0, y - stickyH);
          const end = start + h;
          const key = `clip:${start}:${end}`;
          if (appliedRanges.get(el) !== key) {
            appliedRanges.set(el, key);
            el.dataset.aglgClipAnim = '1';
            el.style.setProperty('--aglg-clip-start', `${start}px`);
            el.style.setProperty('--aglg-clip-end', `${end}px`);
          }
        }
      };

      let syncRaf = 0;
      const scheduleSync = () => {
        if (!syncRaf) {
          syncRaf = requestAnimationFrame(() => {
            syncRaf = 0;
            syncRanges();
          });
        }
      };
      const listRoot = scroller.firstElementChild;
      const listMo = listRoot ? new MutationObserver(scheduleSync) : null;
      listMo?.observe(listRoot, { childList: true, attributes: true, attributeFilter: ['style'] });
      const listRo = (listRoot && typeof ResizeObserver === 'function')
        ? new ResizeObserver(() => {
            heightCache = new WeakMap();
            scheduleSync();
          })
        : null;
      listRo?.observe(listRoot);

      observedSidebarScroller = scroller;
      sidebarScrollSync = syncRanges;
      sidebarScrollCleanup = () => {
        listMo?.disconnect();
        listRo?.disconnect();
        if (syncRaf) {
          cancelAnimationFrame(syncRaf);
          syncRaf = 0;
        }
        delete scroller.dataset.aglgScrolled;
        for (const node of scroller.querySelectorAll('[data-index]')) {
          clearItemAnim(node);
        }
      };
    }
    sidebarScrollSync?.();
  }

  function isReducedMotion() {
    return orbReduced;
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
  const STREAM_INLINE_FAST_SKIP_TAGS = new Set([
    'SPAN', 'STRONG', 'EM', 'B', 'I', 'CODE', 'A', 'DEL', 'S', 'BDI', 'BR', 'WBR'
  ]);
  const STREAM_FADE_TAGS = new Set([
    'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'BLOCKQUOTE', 'PRE', 'TR', 'HR', 'DT', 'DD', 'TABLE', 'FIGCAPTION'
  ]);
  const smoothStream = {
    scroller: null,
    cleanupScroller: null,
    gpuAnim: null,
    gpuGlide: null,
    gpuClipEl: null,
    gpuContentEl: null,
    convSwitchAnim: null,
    bakingScroll: false,
    lastMaxScroll: 0,
    lastClientWidth: 0,
    userScrollUntil: 0,
    lastUserScrollTs: 0,
    lastObservedTop: 0,
    scrollbarDrag: false,
    scrollingTimer: null,
    bootstrappedAt: performance.now(),
    lastGeneratingTs: 0,
    lastStreamMutationTs: 0,
    lastConvId: '',
    lastPathname: typeof location !== 'undefined' ? location.pathname : '',
    convSwitchedAt: 0,
    convSettledAt: performance.now(),
    needsRouteSnapshot: false,
    blockHorizon: 0,
    stepHorizon: 0,
    burstSamples: [],
    burstUntil: 0,
    liveTurnEl: null,
    liveTurnFloorEl: null,
    liveTurnFloorPx: 0,
    liveTurnFloorPausedUntil: 0,
    liveTurnFloorWatchdog: null,
    animatedBlocks: new WeakSet(),
    seenMarkdownRoots: new WeakSet(),
    seenAgentNodes: new WeakSet(),
    exitSnapshots: new WeakMap(),
    exitGhosts: new Set(),
    lastExitSnapshotTs: 0,
    fadeTimers: new Set()
  };

  const VALID_SMOOTH_STREAM_STYLES = new Set(['liquid', 'curtain', 'editorial', 'fluid']);
  const STREAM_SCROLL_SPRING_PRESETS = Object.freeze({
    snappy: Object.freeze({ baseW: 22.0, slope: 0.05, minDur: 0.16, maxDur: 0.34, maxOffsetRatio: 0.28, maxOffsetCap: 200 }),
    silk: Object.freeze({ baseW: 15.5, slope: 0.045, minDur: 0.24, maxDur: 0.54, maxOffsetRatio: 0.34, maxOffsetCap: 240 }),
    cinematic: Object.freeze({ baseW: 10.5, slope: 0.032, minDur: 0.34, maxDur: 0.72, maxOffsetRatio: 0.40, maxOffsetCap: 280 })
  });

  function getSmoothStreamStyle() {
    const raw = state.settings.smoothStreamingStyle;
    return VALID_SMOOTH_STREAM_STYLES.has(raw) ? raw : 'editorial';
  }

  function getSmoothScrollSpringPreset() {
    const mode = state.settings.smoothStreamingScrollMode || 'silk';
    if (mode === 'off') return null;
    return STREAM_SCROLL_SPRING_PRESETS[mode] || STREAM_SCROLL_SPRING_PRESETS.silk;
  }

  function getSmoothStreamSpeed() {
    const num = Number(state.settings.smoothStreamingSpeed);
    if (!Number.isFinite(num)) return 0.8;
    return Math.min(2, Math.max(0.5, num));
  }

  function scaleStreamMs(baseMs, minMs = 16) {
    return Math.max(minMs, Math.round(baseMs / getSmoothStreamSpeed()));
  }

  function isUserActivelyScrolling() {
    return (performance.now() - smoothStream.lastUserScrollTs) < 280;
  }

  function markUserScrolling(now = performance.now()) {
    smoothStream.lastUserScrollTs = now;
    if (!state.disposed && document.documentElement.dataset.aglgScrolling !== '1') {
      document.documentElement.dataset.aglgScrolling = '1';
    }
    if (smoothStream.scrollingTimer) clearTimeout(smoothStream.scrollingTimer);
    smoothStream.scrollingTimer = setTimeout(() => {
      smoothStream.scrollingTimer = null;
      if (!state.disposed && (performance.now() - smoothStream.lastUserScrollTs) >= 145) {
        delete document.documentElement.dataset.aglgScrolling;
      }
    }, 160);
  }

  function isConvSwitching(now = performance.now()) {
    if (document.documentElement.dataset.aglgTransitioning === '1') return true;
    if (smoothStream.needsRouteSnapshot && (now - smoothStream.convSwitchedAt) <= 650) return true;
    return (now - smoothStream.convSettledAt) < 140;
  }

  function isStreamBurstActive(now = performance.now()) {
    return now < smoothStream.burstUntil;
  }

  function setStreamBurstActive(active, holdMs = 450) {
    if (!active) {
      smoothStream.burstUntil = 0;
      smoothStream.burstSamples.length = 0;
      return;
    }
    const nextUntil = performance.now() + holdMs;
    if (nextUntil > smoothStream.burstUntil) smoothStream.burstUntil = nextUntil;
  }

  function recordStreamLoad(nodeCount) {
    if (!isSmoothStreamingActive() || !(nodeCount > 0)) return;
    const now = performance.now();
    smoothStream.burstSamples.push({ ts: now, count: nodeCount });
    const floor = now - 250;
    let total = 0;
    let keepFrom = 0;
    for (let i = 0; i < smoothStream.burstSamples.length; i++) {
      if (smoothStream.burstSamples[i].ts < floor) {
        keepFrom = i + 1;
      } else {
        total += smoothStream.burstSamples[i].count;
      }
    }
    if (keepFrom > 0) smoothStream.burstSamples.splice(0, keepFrom);

    if (total >= 65) {
      setStreamBurstActive(true, 450);
    }
  }

  function clearLiveTurnFloor() {
    if (smoothStream.liveTurnFloorWatchdog) {
      clearInterval(smoothStream.liveTurnFloorWatchdog);
      smoothStream.liveTurnFloorWatchdog = null;
    }
    const prevEl = smoothStream.liveTurnFloorEl;
    smoothStream.liveTurnFloorEl = null;
    smoothStream.liveTurnFloorPx = 0;
    if (prevEl) {
      if (prevEl.dataset.aglgStreamFloor !== undefined) {
        delete prevEl.dataset.aglgStreamFloor;
        prevEl.style.removeProperty('min-height');
      }
    }
  }

  function updateLiveTurnFloor(turnEl = smoothStream.liveTurnEl) {
    if (
      !isSmoothStreamingActive()
      || !turnEl?.isConnected
      || isConvSwitching()
      || smoothStream.scrollbarDrag
      || performance.now() < smoothStream.liveTurnFloorPausedUntil
    ) {
      return;
    }
    if (smoothStream.liveTurnFloorEl && smoothStream.liveTurnFloorEl !== turnEl) {
      clearLiveTurnFloor();
    }
    const h = Math.ceil(turnEl.offsetHeight || 0);
    if (h > smoothStream.liveTurnFloorPx + 0.5) {
      smoothStream.liveTurnFloorEl = turnEl;
      smoothStream.liveTurnFloorPx = h;
      turnEl.dataset.aglgStreamFloor = '1';
      turnEl.style.minHeight = `${h}px`;
    }
  }

  function ensureLiveTurnFloorWatchdog() {
    if (smoothStream.liveTurnFloorWatchdog) return;
    smoothStream.liveTurnFloorWatchdog = setInterval(() => {
      if (state.disposed || !isSmoothStreamingActive() || !hostAdapter.isHostGeneratingStrict()) {
        syncLiveStreamingState(false);
      }
    }, 500);
  }

  function syncLiveStreamingState(isStrictGenerating) {
    const doc = document.documentElement;
    if (isStrictGenerating && isSmoothStreamingActive()) {
      if (doc.dataset.aglgStreaming !== '1') doc.dataset.aglgStreaming = '1';
      const liveTurn = hostAdapter.getLiveConversationTurn();
      if (smoothStream.liveTurnEl && smoothStream.liveTurnEl !== liveTurn) {
        delete smoothStream.liveTurnEl.dataset.aglgLiveTurn;
        smoothStream.liveTurnEl = null;
        clearLiveTurnFloor();
      }
      if (liveTurn && liveTurn.dataset.aglgLiveTurn !== '1') {
        liveTurn.dataset.aglgLiveTurn = '1';
        smoothStream.liveTurnEl = liveTurn;
      }
      if (liveTurn) {
        updateLiveTurnFloor(liveTurn);
        ensureLiveTurnFloorWatchdog();
      }
    } else {
      if (doc.dataset.aglgStreaming !== undefined) delete doc.dataset.aglgStreaming;
      if (smoothStream.liveTurnEl) {
        delete smoothStream.liveTurnEl.dataset.aglgLiveTurn;
        smoothStream.liveTurnEl = null;
      }
      clearLiveTurnFloor();
    }
  }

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
      isPluginUiActive()
      && state.settings.smoothStreamingEnabled
      && !isReducedMotion()
    );
  }

  function isHostStrictlyGeneratingNow() {
    const strict = hostAdapter.isHostGeneratingStrict();
    if (strict) smoothStream.lastGeneratingTs = performance.now();
    syncLiveStreamingState(strict);
    return strict;
  }

  function isHostGeneratingNow() {
    const now = performance.now();
    if (hostAdapter.isHostGeneratingStrict()) {
      smoothStream.lastGeneratingTs = now;
      syncLiveStreamingState(true);
      return true;
    }
    const active = (now - smoothStream.lastGeneratingTs) < 2600
      || (smoothStream.lastGeneratingTs > 0 && (now - smoothStream.lastStreamMutationTs) < 900);
    if (!active) syncLiveStreamingState(false);
    return active;
  }

  function getActiveMainScroller() {
    return hostAdapter.getActiveMainScroller();
  }

  function getCurrentScrollerTop(scroller) {
    return Number(scroller?.scrollTop) || 0;
  }

  function resolveGpuGlideTargets(scroller) {
    return hostAdapter.resolveScrollContentTargets(scroller);
  }

  function evalGpuGlideState() {
    const anim = smoothStream.gpuAnim;
    const g = smoothStream.gpuGlide;
    if (!anim || !g || anim.playState === 'finished' || anim.playState === 'idle') {
      return { y: 0, v: 0 };
    }
    const rawCt = anim.currentTime;
    const sinceStart = Math.max(0, performance.now() - g.startedAt);
    const elapsedMs = (anim.startTime !== null && typeof rawCt === 'number' && Number.isFinite(rawCt) && rawCt >= 0)
      ? rawCt
      : (anim.startTime === null && sinceStart < 20 ? 0 : sinceStart);
    const s = elapsedMs / 1000;
    if (s >= g.durSec) {
      return { y: 0, v: 0 };
    }
    const e = Math.exp(-g.omega * s);
    const c = g.v0 + g.omega * g.y0;
    const endY = g.endY || 0;
    const ratio = g.durSec > 0 ? (s / g.durSec) : 1;
    const y = Math.max(0, (g.y0 + c * s) * e - endY * ratio * ratio * ratio);
    const v = Math.min(0, (g.v0 - g.omega * c * s) * e - (g.durSec > 0 ? (3 * endY * ratio * ratio) / g.durSec : 0));
    return { y, v };
  }

  function clearGpuGlide({ bakeIntoScrollTop = false } = {}) {
    const curY = bakeIntoScrollTop ? evalGpuGlideState().y : 0;
    const anim = smoothStream.gpuAnim;
    smoothStream.gpuAnim = null;
    smoothStream.gpuGlide = null;
    if (anim) {
      try {
        anim.onfinish = null;
        anim.cancel();
      } catch {}
    }
    if (smoothStream.gpuClipEl) {
      delete smoothStream.gpuClipEl.dataset.aglgGpuClip;
      smoothStream.gpuClipEl = null;
    }
    if (smoothStream.gpuContentEl) {
      delete smoothStream.gpuContentEl.dataset.aglgGpuGliding;
      smoothStream.gpuContentEl = null;
    }
    const scroller = smoothStream.scroller;
    if (bakeIntoScrollTop && curY > 0.5 && scroller?.isConnected) {
      const nextTop = Math.max(0, getCurrentScrollerTop(scroller) - curY);
      smoothStream.bakingScroll = true;
      try {
        scroller.scrollTop = nextTop;
        smoothStream.lastObservedTop = getCurrentScrollerTop(scroller);
      } finally {
        smoothStream.bakingScroll = false;
      }
    }
  }

  function triggerGpuGlideJump(scroller, jump, newTop) {
    const preset = getSmoothScrollSpringPreset();
    if (!preset) return;
    const targets = resolveGpuGlideTargets(scroller);
    if (!targets || typeof targets.contentEl.animate !== 'function') return;
    const { clipEl, contentEl } = targets;

    let curY = 0;
    let curV = 0;
    if (smoothStream.gpuContentEl === contentEl && smoothStream.gpuAnim) {
      const stateNow = evalGpuGlideState();
      curY = stateNow.y;
      curV = stateNow.v;
    } else if (smoothStream.gpuAnim || smoothStream.gpuClipEl || smoothStream.gpuContentEl) {
      clearGpuGlide({ bakeIntoScrollTop: false });
    }

    const maxOffset = Math.min(preset.maxOffsetCap, Math.max(96, scroller.clientHeight * preset.maxOffsetRatio));
    if (jump <= 0 && curY <= 0.5) {
      return;
    }
    const newY0 = Math.min(newTop, maxOffset, curY + jump);
    if (newY0 <= 0.5) {
      if (smoothStream.gpuAnim) clearGpuGlide({ bakeIntoScrollTop: false });
      return;
    }

    // Critically-damped spring sampled for GPU compositor WAAPI playback:
    // omega >= -curV / newY0 guarantees v0 + omega * y0 >= 0 (strictly monotonic, zero overshoot, C1 velocity continuity).
    const baseW = preset.baseW + Math.min(12, Math.max(0, newY0 - 60) * preset.slope);
    const omega = Math.max(baseW, (-curV) / Math.max(1, newY0));
    const durSec = Math.max(preset.minDur, Math.min(preset.maxDur, (Math.log(Math.max(2, newY0 / 0.25)) + 1.4) / omega));
    const durMs = Math.round(durSec * 1000);
    const c = curV + omega * newY0;
    const endY = Math.max(0, (newY0 + c * durSec) * Math.exp(-omega * durSec));

    const steps = 24;
    const frames = new Array(steps + 1);
    frames[0] = { transform: `translate3d(0, ${newY0.toFixed(2)}px, 0)` };
    for (let i = 1; i < steps; i++) {
      const ratio = i / steps;
      const s = ratio * durSec;
      const y = Math.max(0, (newY0 + c * s) * Math.exp(-omega * s) - endY * ratio * ratio * ratio);
      frames[i] = { transform: `translate3d(0, ${y.toFixed(2)}px, 0)` };
    }
    frames[steps] = { transform: 'translate3d(0, 0px, 0)' };

    const prevAnim = smoothStream.gpuAnim;
    smoothStream.gpuAnim = null;
    if (prevAnim) {
      try {
        prevAnim.onfinish = null;
        prevAnim.cancel();
      } catch {}
    }

    clipEl.dataset.aglgGpuClip = '1';
    contentEl.dataset.aglgGpuGliding = '1';
    smoothStream.gpuClipEl = clipEl;
    smoothStream.gpuContentEl = contentEl;

    let anim = null;
    try {
      anim = contentEl.animate(frames, {
        duration: durMs,
        easing: 'linear',
        fill: 'none'
      });
    } catch {
      clearGpuGlide({ bakeIntoScrollTop: false });
      return;
    }

    smoothStream.gpuAnim = anim;
    smoothStream.gpuGlide = {
      y0: newY0,
      v0: curV,
      omega,
      durSec,
      endY,
      startedAt: performance.now()
    };
    anim.onfinish = () => {
      if (smoothStream.gpuAnim === anim) {
        clearGpuGlide({ bakeIntoScrollTop: false });
      }
    };
  }

  function detachSmoothScroller() {
    clearGpuGlide({ bakeIntoScrollTop: false });
    clearLiveTurnFloor();
    if (smoothStream.cleanupScroller) {
      try { smoothStream.cleanupScroller(); } catch {}
      smoothStream.cleanupScroller = null;
    }
    smoothStream.scroller = null;
    smoothStream.lastClientWidth = 0;
    smoothStream.scrollbarDrag = false;
    smoothStream.userScrollUntil = 0;
  }

  function attachSmoothScroller(scroller) {
    smoothStream.scroller = scroller;
    smoothStream.lastObservedTop = getCurrentScrollerTop(scroller);
    smoothStream.lastMaxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    smoothStream.lastClientWidth = scroller.clientWidth || 0;

    const hadOwnScrollTo = Object.prototype.hasOwnProperty.call(scroller, 'scrollTo');
    const prevOwnScrollToDesc = hadOwnScrollTo ? Object.getOwnPropertyDescriptor(scroller, 'scrollTo') : null;
    const origScrollTo = scroller.scrollTo;
    const hadOwnScroll = Object.prototype.hasOwnProperty.call(scroller, 'scroll');
    const prevOwnScrollDesc = hadOwnScroll ? Object.getOwnPropertyDescriptor(scroller, 'scroll') : null;
    const origScroll = scroller.scroll;

    const canCompensateJump = (jump, newTop, maxScroll, now) => {
      if (!isSmoothStreamingActive() || !getSmoothScrollSpringPreset()) return false;
      const maxCompensateJump = Math.max(380, scroller.clientHeight * 0.65);
      if (
        smoothStream.scrollbarDrag
        || now <= smoothStream.userScrollUntil
        || !isHostGeneratingNow()
        || isConvSwitching(now)
        || jump > maxCompensateJump
        || (maxScroll - newTop) > 64
      ) {
        if (jump > maxCompensateJump) {
          clearGpuGlide({ bakeIntoScrollTop: false });
        }
        return false;
      }
      return true;
    };

    const patchScrollMethod = origFn => function patchedScrollMethod(xOrOpts, y) {
      if (typeof origFn !== 'function') return undefined;
      const prevObserved = smoothStream.lastObservedTop;
      const prevMaxScroll = smoothStream.lastMaxScroll;
      const beforeTop = getCurrentScrollerTop(scroller);
      const res = origFn.apply(this, arguments);
      const newTop = getCurrentScrollerTop(scroller);
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const clientWidth = scroller.clientWidth || 0;
      if (smoothStream.lastClientWidth && Math.abs(clientWidth - smoothStream.lastClientWidth) > 2) {
        clearLiveTurnFloor();
      }
      smoothStream.lastClientWidth = clientWidth;
      if (isHostStrictlyGeneratingNow() && !isConvSwitching()) {
        updateLiveTurnFloor();
      }

      const explicitJump = newTop - beforeTop;
      const implicitDelta = beforeTop - prevObserved;
      const now = performance.now();
      const isUserBusy = smoothStream.scrollbarDrag || now <= smoothStream.userScrollUntil;
      const hadPassiveClampBeforeCall = Boolean(
        smoothStream.gpuAnim
        && !smoothStream.bakingScroll
        && !isUserBusy
        && implicitDelta < -1
        && maxScroll < prevMaxScroll - 0.5
      );
      const jump = hadPassiveClampBeforeCall ? (newTop - prevObserved) : explicitJump;

      smoothStream.lastMaxScroll = maxScroll;
      smoothStream.lastObservedTop = newTop;

      if (jump < -1) {
        const isPassiveShrinkClamp = Boolean(
          smoothStream.gpuAnim
          && !smoothStream.bakingScroll
          && !isUserBusy
          && isSmoothStreamingActive()
          && isHostGeneratingNow()
          && !isConvSwitching(now)
          && (maxScroll - newTop) <= 64
          && maxScroll < prevMaxScroll - 0.5
        );
        if (isPassiveShrinkClamp) {
          triggerGpuGlideJump(scroller, jump, newTop);
        } else {
          clearGpuGlide({ bakeIntoScrollTop: false });
        }
        return res;
      }
      if (jump <= 0.5) {
        return res;
      }

      if (canCompensateJump(jump, newTop, maxScroll, now)) {
        triggerGpuGlideJump(scroller, jump, newTop);
      }
      return res;
    };

    scroller.scrollTo = patchScrollMethod(origScrollTo);
    if (typeof origScroll === 'function') {
      scroller.scroll = patchScrollMethod(origScroll);
    }

    const syncFollowReleaseAtBottom = () => {
      if (smoothStream.scrollbarDrag || !isHostGeneratingNow()) return;
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const dist = maxScroll - getCurrentScrollerTop(scroller);
      if (dist <= 36) {
        smoothStream.userScrollUntil = 0;
      }
    };

    const onWheel = e => {
      if (e.ctrlKey) return;
      const now = performance.now();
      markUserScrolling(now);
      if (e.deltaY < -0.5) {
        smoothStream.userScrollUntil = now + 1400;
        clearGpuGlide({ bakeIntoScrollTop: true });
      } else if (e.deltaY > 0.5) {
        syncFollowReleaseAtBottom();
      }
    };

    const onScroll = () => {
      const cur = getCurrentScrollerTop(scroller);
      const prevObserved = smoothStream.lastObservedTop;
      const prevMaxScroll = smoothStream.lastMaxScroll;
      const curMaxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      smoothStream.lastMaxScroll = curMaxScroll;
      smoothStream.lastObservedTop = cur;
      if (!smoothStream.bakingScroll && smoothStream.gpuAnim && cur < prevObserved - 1) {
        const now = performance.now();
        const isUserBusy = smoothStream.scrollbarDrag || now <= smoothStream.userScrollUntil || isUserActivelyScrolling();
        const isPassiveShrinkClamp = Boolean(
          !isUserBusy
          && isSmoothStreamingActive()
          && isHostGeneratingNow()
          && !isConvSwitching(now)
          && (curMaxScroll - cur) <= 64
          && curMaxScroll < prevMaxScroll - 0.5
        );
        if (isPassiveShrinkClamp) {
          triggerGpuGlideJump(scroller, cur - prevObserved, cur);
        } else {
          clearGpuGlide({ bakeIntoScrollTop: false });
        }
      }
      if (smoothStream.scrollbarDrag) {
        const now = performance.now();
        markUserScrolling(now);
        smoothStream.userScrollUntil = now + 1400;
      }
    };

    const onTouchStart = () => {
      const now = performance.now();
      smoothStream.scrollbarDrag = true;
      markUserScrolling(now);
      smoothStream.userScrollUntil = now + 1400;
      clearGpuGlide({ bakeIntoScrollTop: true });
    };

    const onTouchMove = () => {
      const now = performance.now();
      markUserScrolling(now);
      smoothStream.userScrollUntil = now + 1400;
      clearGpuGlide({ bakeIntoScrollTop: true });
    };

    const isMainChatOverlayScrollbar = target => {
      const elNode = target?.nodeType === 1 ? target : target?.parentElement;
      const track = elNode?.closest?.('[data-overlay-scrollbar-track], [data-testid="overlay-scrollbar"]');
      if (!track) return false;
      if (track.closest?.('.bg-sidebar, .agy-dialog, [role="dialog"], [data-side-panel-body="true"]')) return false;
      const sRect = scroller.getBoundingClientRect();
      const tRect = track.getBoundingClientRect();
      return tRect.height > 20
        && Math.abs(tRect.right - sRect.right) <= 28
        && tRect.bottom > sRect.top + 16
        && tRect.top < sRect.bottom - 16;
    };

    const onDocPointerDown = e => {
      const target = e.target;
      const elNode = target?.nodeType === 1 ? target : target?.parentElement;
      if (!elNode) return;
      if (isMainChatOverlayScrollbar(elNode)) {
        const now = performance.now();
        smoothStream.scrollbarDrag = true;
        markUserScrolling(now);
        smoothStream.userScrollUntil = now + 1400;
        clearGpuGlide({ bakeIntoScrollTop: true });
        return;
      }
      if (scroller.contains(elNode)) {
        const sRect = scroller.getBoundingClientRect();
        if (e.clientX >= sRect.right - 16 && scroller.clientWidth < scroller.offsetWidth) {
          const now = performance.now();
          smoothStream.scrollbarDrag = true;
          markUserScrolling(now);
          smoothStream.userScrollUntil = now + 1400;
          clearGpuGlide({ bakeIntoScrollTop: true });
        }
      }
    };

    const onPointerMove = () => {
      if (smoothStream.scrollbarDrag) {
        const now = performance.now();
        markUserScrolling(now);
        smoothStream.userScrollUntil = now + 1400;
      }
    };

    const onPointerUp = () => {
      if (smoothStream.scrollbarDrag) {
        smoothStream.scrollbarDrag = false;
        syncFollowReleaseAtBottom();
      }
    };

    const onKeyDown = e => {
      if (!['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) return;
      const target = e.target;
      if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || '')) return;
      const now = performance.now();
      if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Home') {
        markUserScrolling(now);
        smoothStream.userScrollUntil = now + 1400;
        clearGpuGlide({ bakeIntoScrollTop: true });
      } else if (e.key === 'End') {
        smoothStream.userScrollUntil = 0;
        smoothStream.scrollbarDrag = false;
        clearGpuGlide({ bakeIntoScrollTop: false });
      }
    };

    const onDocClickScrollBtn = e => {
      const targetEl = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
      if (
        smoothStream.liveTurnFloorEl?.isConnected
        && targetEl
        && !targetEl.closest?.('[data-aglg-root]')
        && smoothStream.liveTurnFloorEl.contains(targetEl)
        && targetEl.closest?.('button, [role="button"], [aria-expanded], summary')
      ) {
        smoothStream.liveTurnFloorPausedUntil = performance.now() + 350;
        clearLiveTurnFloor();
      }
      const scrollBtn = targetEl?.closest?.('.agy-scroll-bottom');
      if (!scrollBtn) return;
      const now = performance.now();
      if (scrollBtn.classList.contains('top-4')) {
        markUserScrolling(now);
        smoothStream.userScrollUntil = now + 1400;
      } else {
        smoothStream.userScrollUntil = 0;
        smoothStream.scrollbarDrag = false;
      }
      clearGpuGlide({ bakeIntoScrollTop: false });
    };

    const onWindowResize = () => {
      if (smoothStream.liveTurnFloorEl) {
        const curW = scroller.clientWidth || 0;
        if (!smoothStream.lastClientWidth || Math.abs(curW - smoothStream.lastClientWidth) > 2) {
          smoothStream.lastClientWidth = curW;
          smoothStream.liveTurnFloorPausedUntil = performance.now() + 350;
          clearLiveTurnFloor();
        }
      }
    };

    scroller.addEventListener('wheel', onWheel, { passive: true });
    scroller.addEventListener('scroll', onScroll, { passive: true });
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: true });
    document.addEventListener('pointerdown', onDocPointerDown, { capture: true, passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onWindowResize, { passive: true });
    document.addEventListener('click', onDocClickScrollBtn, true);

    smoothStream.cleanupScroller = () => {
      clearGpuGlide({ bakeIntoScrollTop: false });
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('scroll', onScroll);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('pointerdown', onDocPointerDown, { capture: true });
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onWindowResize);
      document.removeEventListener('click', onDocClickScrollBtn, true);
      if (hadOwnScrollTo && prevOwnScrollToDesc) {
        Object.defineProperty(scroller, 'scrollTo', prevOwnScrollToDesc);
      } else {
        delete scroller.scrollTo;
      }
      if (hadOwnScroll && prevOwnScrollDesc) {
        Object.defineProperty(scroller, 'scroll', prevOwnScrollDesc);
      } else {
        delete scroller.scroll;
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

  function playTimedClassAnimation(elNode, clsName, durMs, delayMs = 0) {
    if (!elNode?.isConnected) return;
    elNode.style.setProperty('--aglg-stream-dur', `${durMs}ms`);
    elNode.style.setProperty('--aglg-stream-delay', `${delayMs}ms`);
    elNode.classList.add(clsName);
    let cleaned = false;
    const clean = () => {
      if (cleaned) return;
      cleaned = true;
      clearTimeout(timer);
      smoothStream.fadeTimers.delete(timer);
      elNode.removeEventListener('animationend', clean);
      elNode.classList.remove(clsName);
      elNode.style.removeProperty('--aglg-stream-dur');
      elNode.style.removeProperty('--aglg-stream-delay');
    };
    const timer = setTimeout(clean, delayMs + durMs + 80);
    smoothStream.fadeTimers.add(timer);
    elNode.addEventListener('animationend', clean, { once: true });
  }

  function syncSmoothStreamConvRoute(explicitPath = '') {
    const curPath = explicitPath || (typeof location !== 'undefined' ? location.pathname : '');
    const activeConvId = explicitPath ? '' : (document.querySelector('[data-aglg-root="composer"]')?.dataset?.convId || '');
    const pathChanged = Boolean(curPath) && curPath !== smoothStream.lastPathname;
    const convChanged = Boolean(activeConvId) && activeConvId !== smoothStream.lastConvId;
    if (!pathChanged && !convChanged) return false;
    smoothStream.lastPathname = curPath;
    if (activeConvId) smoothStream.lastConvId = activeConvId;
    smoothStream.convSwitchedAt = performance.now();
    smoothStream.needsRouteSnapshot = true;
    smoothStream.lastGeneratingTs = 0;
    smoothStream.blockHorizon = 0;
    smoothStream.stepHorizon = 0;
    setStreamBurstActive(false);
    delete document.documentElement.dataset.aglgStreamBurst;
    syncLiveStreamingState(false);
    clearStreamExitGhosts();
    clearGpuGlide({ bakeIntoScrollTop: false });
    return true;
  }

  function playConversationSwitchTransition() {
    const styleId = state.settings.convSwitchStyle || 'fade';
    if (styleId === 'off' || isReducedMotion() || !isPluginUiActive()) return;
    const scroller = getActiveMainScroller();
    const target = resolveGpuGlideTargets(scroller)?.contentEl || scroller?.firstElementChild;
    if (!target || !target.isConnected || typeof target.animate !== 'function') return;
    if (target.closest?.('.surface-composer, .bg-sidebar')) return;
    if (smoothStream.convSwitchAnim) {
      try { smoothStream.convSwitchAnim.cancel(); } catch {}
      smoothStream.convSwitchAnim = null;
    }
    let keyframes;
    let duration = 145;
    if (styleId === 'rise') {
      keyframes = [
        { opacity: 0.01, transform: 'translate3d(0, 6px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' }
      ];
      duration = 165;
    } else if (styleId === 'slide') {
      keyframes = [
        { opacity: 0.01, transform: 'translate3d(8px, 0, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' }
      ];
      duration = 165;
    } else {
      keyframes = [
        { opacity: 0.01 },
        { opacity: 1 }
      ];
    }
    try {
      const anim = target.animate(keyframes, {
        duration,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'none'
      });
      smoothStream.convSwitchAnim = anim;
      anim.onfinish = () => {
        if (smoothStream.convSwitchAnim === anim) smoothStream.convSwitchAnim = null;
      };
      anim.oncancel = () => {
        if (smoothStream.convSwitchAnim === anim) smoothStream.convSwitchAnim = null;
      };
    } catch {}
  }

  function mountSmoothScroller() {
    if (!isSmoothStreamingActive()) {
      detachSmoothScroller();
      return;
    }
    const routeSwitched = syncSmoothStreamConvRoute();
    const scroller = getActiveMainScroller();
    if (!routeSwitched && scroller !== smoothStream.scroller) {
      smoothStream.convSwitchedAt = performance.now();
      smoothStream.needsRouteSnapshot = true;
      smoothStream.blockHorizon = 0;
      smoothStream.stepHorizon = 0;
      clearStreamExitGhosts();
      clearGpuGlide({ bakeIntoScrollTop: false });
    }
    if (!scroller) {
      if (smoothStream.scroller) detachSmoothScroller();
      return;
    }
    if (scroller === smoothStream.scroller) return;
    detachSmoothScroller();
    attachSmoothScroller(scroller);
  }

  function removeLegacyStreamCursors() {
    for (const node of document.querySelectorAll('[data-aglg-root="stream-cursor"]')) {
      node.remove();
    }
  }

  function syncSmoothStreamingState() {
    if (!isSmoothStreamingActive()) {
      disposeSmoothStreaming();
      return;
    }
    removeLegacyStreamCursors();
    mountSmoothScroller();
  }

  function disposeSmoothStreaming() {
    detachSmoothScroller();
    if (smoothStream.convSwitchAnim) {
      try { smoothStream.convSwitchAnim.cancel(); } catch {}
      smoothStream.convSwitchAnim = null;
    }
    if (smoothStream.scrollingTimer) {
      clearTimeout(smoothStream.scrollingTimer);
      smoothStream.scrollingTimer = null;
    }
    setStreamBurstActive(false);
    delete document.documentElement.dataset.aglgStreamBurst;
    syncLiveStreamingState(false);
    delete document.documentElement.dataset.aglgScrolling;
    removeLegacyStreamCursors();
    clearStreamExitGhosts();
    for (const timer of smoothStream.fadeTimers) {
      clearTimeout(timer);
    }
    smoothStream.fadeTimers.clear();
    for (const elNode of document.querySelectorAll('[data-aglg-stream-floor]')) {
      delete elNode.dataset.aglgStreamFloor;
      elNode.style.removeProperty('min-height');
    }
    for (const elNode of document.querySelectorAll('.aglg-stream-in, .aglg-stream-block-in, .aglg-stream-block-liquid, .aglg-stream-block-curtain, .aglg-stream-step-in, .aglg-stream-editorial')) {
      elNode.classList.remove('aglg-stream-in', 'aglg-stream-block-in', 'aglg-stream-block-liquid', 'aglg-stream-block-curtain', 'aglg-stream-step-in', 'aglg-stream-editorial');
      elNode.style.removeProperty('--aglg-stream-delay');
      elNode.style.removeProperty('--aglg-stream-dur');
    }
  }

  function refreshActiveResponseExitSnapshots(force = false) {
    const scroller = smoothStream.scroller;
    if (!isSmoothStreamingActive() || !scroller?.isConnected || !isHostGeneratingNow()) return;
    const now = performance.now();
    if (isStreamBurstActive(now) || (typeof isUiTransitioning === 'function' && isUiTransitioning(now))) return;
    if (!force && (now - smoothStream.lastExitSnapshotTs) < 120) return;
    smoothStream.lastExitSnapshotTs = now;

    const responses = document.querySelectorAll(AGENT_RESPONSE_SELECTOR);
    if (!responses.length) return;
    const scrollerRect = scroller.getBoundingClientRect();
    const scrollTop = getCurrentScrollerTop(scroller);
    const scrollLeft = scroller.scrollLeft || 0;
    const activeGlideEl = smoothStream.gpuAnim && smoothStream.gpuContentEl?.isConnected ? smoothStream.gpuContentEl : null;
    const activeGlideY = activeGlideEl ? evalGpuGlideState().y : 0;

    const candidates = [];
    const respStyleCache = new WeakMap();
    for (let i = Math.max(0, responses.length - 2); i < responses.length; i++) {
      const resp = responses[i];
      for (const elNode of resp.querySelectorAll(STREAM_STEP_EXIT_SELECTOR)) {
        candidates.push({ elNode, resp });
      }
    }
    const start = Math.max(0, candidates.length - 20);
    for (let i = start; i < candidates.length; i++) {
      const { elNode, resp } = candidates[i];
      if (elNode.closest?.('[data-aglg-root]') || elNode.classList?.contains('sr-only')) continue;
      if (elNode.matches?.(RESPONSE_MD_SELECTOR) || elNode.querySelector?.(RESPONSE_MD_SELECTOR)) continue;
      const rect = elNode.getBoundingClientRect();
      if (rect.width <= 4 || rect.height <= 4) continue;
      if (rect.bottom < scrollerRect.top - 120 || rect.top > scrollerRect.bottom + 120) continue;
      let cs = respStyleCache.get(resp);
      if (!cs) {
        cs = getComputedStyle(resp);
        respStyleCache.set(resp, cs);
      }
      const glideOffset = (activeGlideY > 0 && activeGlideEl.contains(elNode)) ? activeGlideY : 0;
      smoothStream.exitSnapshots.set(elNode, {
        contentLeft: rect.left - scrollerRect.left + scrollLeft,
        contentTop: rect.top - glideOffset - scrollerRect.top + scrollTop,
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
      || isStreamBurstActive(now)
      || isConvSwitching(now)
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
    const currentGlideY = (smoothStream.gpuAnim && smoothStream.gpuContentEl?.isConnected)
      ? evalGpuGlideState().y
      : 0;
    const left = scrollerRect.left + snap.contentLeft - (scroller.scrollLeft || 0);
    const top = scrollerRect.top + snap.contentTop - getCurrentScrollerTop(scroller) + currentGlideY;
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
    if (syncSmoothStreamConvRoute()) return;
    const now = performance.now();
    smoothStream.lastStreamMutationTs = now;

    if (!isSmoothStreamingActive() || isConvSwitching(now) || (now - smoothStream.bootstrappedAt) <= 1000) {
      return;
    }

    const generatingNow = isHostGeneratingNow();
    if (!generatingNow) {
      return;
    }

    if (smoothStream.needsRouteSnapshot) {
      smoothStream.needsRouteSnapshot = false;
      snapshotExistingMarkdownRoots();
      return;
    }

    let addedNodeLoad = 0;
    for (const rec of records) {
      addedNodeLoad += rec.addedNodes?.length || 0;
    }
    recordStreamLoad(addedNodeLoad);

    for (const rec of records) {
      if (rec.target?.closest?.(STREAM_SKIP_MUTATION_SELECTOR) || isInsideResponseMarkdown(rec.target)) continue;
      for (const removed of rec.removedNodes || []) {
        if (removed.nodeType !== 1 || removed.hasAttribute?.('data-aglg-root')) continue;
        spawnStreamFadeOutGhost(removed);
      }
    }

    if (!isHostStrictlyGeneratingNow()) {
      return;
    }
    if (now <= smoothStream.userScrollUntil) {
      return;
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

    // Phase 1: Batch DOM reads before any style/class writes to eliminate forced reflow
    const candidateSet = new Set(uniqueCandidates);
    const readEligible = [];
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
      if (!covered) readEligible.push(node);
    }

    const measuredRects = new Array(readEligible.length);
    for (let i = 0; i < readEligible.length; i++) {
      measuredRects[i] = readEligible[i].getBoundingClientRect?.() || null;
    }

    const targets = [];
    for (let i = 0; i < readEligible.length; i++) {
      const r = measuredRects[i];
      if (r && r.height > 0 && r.bottom >= 0) targets.push(readEligible[i]);
    }

    // Phase 2: Batch DOM writes
    if (targets.length > 0) {
      const batch = targets.slice(0, 16);
      smoothStream.stepHorizon = now;
      for (let i = 0; i < batch.length; i++) {
        const target = batch[i];
        target.style.removeProperty('--aglg-stream-delay');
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
        const timer = setTimeout(clean, 240);
        smoothStream.fadeTimers.add(timer);
        target.addEventListener('animationend', clean, { once: true });
      }
    }

    scheduleExitSnapshotRefresh(targets.length > 0);
  }

  let exitSnapshotRaf = 0;
  let exitSnapshotPendingForce = false;
  function scheduleExitSnapshotRefresh(force = false) {
    if (force) exitSnapshotPendingForce = true;
    if (exitSnapshotRaf) return;
    exitSnapshotRaf = requestAnimationFrame(() => {
      exitSnapshotRaf = 0;
      const f = exitSnapshotPendingForce;
      exitSnapshotPendingForce = false;
      if (!state.disposed) refreshActiveResponseExitSnapshots(f);
    });
  }

  function handleResponseMarkdownMutations(records) {
    const now = performance.now();
    smoothStream.lastStreamMutationTs = now;

    if (syncSmoothStreamConvRoute()) return;

    if (!isSmoothStreamingActive() || isConvSwitching(now) || (now - smoothStream.bootstrappedAt) <= 1000) {
      return;
    }

    if (!isHostStrictlyGeneratingNow()) {
      return;
    }
    if (smoothStream.needsRouteSnapshot) {
      smoothStream.needsRouteSnapshot = false;
      snapshotExistingMarkdownRoots();
      return;
    }

    let addedCount = 0;
    for (const rec of records) {
      addedCount += rec.addedNodes?.length || 0;
    }
    recordStreamLoad(addedCount);

    const streamStyle = getSmoothStreamStyle();
    const skipCodeAnim = state.settings.smoothStreamingSkipCodeAnim !== false;
    const rawCandidates = [];

    const hasOwnFadeIn = elNode => {
      const anim = elNode?.style?.animation || '';
      const animName = elNode?.style?.animationName || '';
      return anim.includes('fade-in') || animName === 'fade-in';
    };

    const isCodeOrTableBlock = elNode => (
      elNode.tagName === 'PRE'
      || elNode.tagName === 'TABLE'
      || elNode.classList?.contains('md-code-surface')
      || Boolean(elNode.querySelector?.('pre, .md-code-surface'))
    );

    const isCurtainHeadingOrQuote = elNode => (
      streamStyle === 'curtain'
      && /^(H[1-6]|BLOCKQUOTE|HR)$/.test(elNode.tagName)
    );

    const collectBlockCandidate = elNode => {
      if (!elNode || elNode.nodeType !== 1 || elNode.closest?.('[data-aglg-root]')) return;
      if (smoothStream.animatedBlocks.has(elNode) || hasOwnFadeIn(elNode)) return;
      if (STREAM_FADE_TAGS.has(elNode.tagName) || elNode.classList?.contains('md-code-surface')) {
        if (skipCodeAnim && isCodeOrTableBlock(elNode)) return;
        if (streamStyle !== 'editorial' && !isCurtainHeadingOrQuote(elNode) && elNode.querySelector?.('span[style*="fade-in"]')) return;
        rawCandidates.push(elNode);
      } else if (elNode.children.length > 0 && elNode.children.length <= 24) {
        for (const child of elNode.children) {
          if (smoothStream.animatedBlocks.has(child) || hasOwnFadeIn(child)) continue;
          if (STREAM_FADE_TAGS.has(child.tagName) || child.classList?.contains('md-code-surface')) {
            if (skipCodeAnim && isCodeOrTableBlock(child)) continue;
            if (streamStyle !== 'editorial' && !isCurtainHeadingOrQuote(child) && child.querySelector?.('span[style*="fade-in"]')) continue;
            rawCandidates.push(child);
          }
        }
      }
    };

    for (const rec of records) {
      const targetMd = rec.target?.nodeType === 1
        ? rec.target.closest?.(RESPONSE_MD_SELECTOR)
        : rec.target?.parentElement?.closest?.(RESPONSE_MD_SELECTOR);
      const targetMdWasSeen = Boolean(targetMd && smoothStream.seenMarkdownRoots.has(targetMd));
      if (targetMd) smoothStream.seenMarkdownRoots.add(targetMd);

      for (const node of rec.addedNodes || []) {
        if (node.nodeType !== 1 || STREAM_INLINE_FAST_SKIP_TAGS.has(node.tagName)) continue;
        if (node.hasAttribute?.('data-aglg-root') || node.closest?.('[data-aglg-root]')) continue;
        if (node.matches?.(RESPONSE_MD_SELECTOR)) {
          smoothStream.seenMarkdownRoots.add(node);
          if (streamStyle === 'editorial' || streamStyle === 'curtain') {
            for (const child of node.children) collectBlockCandidate(child);
          }
          continue;
        }
        const nestedRoots = node.querySelectorAll?.(RESPONSE_MD_SELECTOR);
        if (nestedRoots?.length) {
          for (const r of nestedRoots) {
            smoothStream.seenMarkdownRoots.add(r);
            if (streamStyle === 'editorial' || streamStyle === 'curtain') {
              for (const child of r.children) collectBlockCandidate(child);
            }
          }
          continue;
        }
        if (streamStyle !== 'editorial' && streamStyle !== 'curtain' && !targetMdWasSeen) continue;
        collectBlockCandidate(node);
      }
    }

    const targets = [];
    if (rawCandidates.length > 0) {
      const candidateSet = new Set(rawCandidates);
      for (const node of rawCandidates) {
        if (!node.isConnected) continue;
        if (node.classList.contains('aglg-stream-in') || node.classList.contains('aglg-stream-block-in') || node.classList.contains('aglg-stream-block-liquid') || node.classList.contains('aglg-stream-block-curtain') || node.classList.contains('aglg-stream-editorial')) continue;
        if (node.parentElement?.closest?.('.aglg-stream-in, .aglg-stream-block-in, .aglg-stream-block-liquid, .aglg-stream-block-curtain, .aglg-stream-editorial')) continue;
        let covered = false;
        for (let p = node.parentElement; p; p = p.parentElement) {
          if (candidateSet.has(p)) { covered = true; break; }
        }
        if (!covered) {
          targets.push(node);
        }
      }
    }

    if (!targets.length) return;
    if (isStreamBurstActive(now) && targets.length > 6) {
      for (const target of targets) {
        smoothStream.animatedBlocks.add(target);
      }
      return;
    }
    const batch = targets.slice(0, 24);
    smoothStream.blockHorizon = now;
    const blockCls = streamStyle === 'editorial'
      ? 'aglg-stream-editorial'
      : streamStyle === 'curtain'
        ? 'aglg-stream-block-curtain'
        : streamStyle === 'fluid'
          ? 'aglg-stream-in'
          : 'aglg-stream-block-liquid';
    const blockDur = streamStyle === 'editorial'
      ? scaleStreamMs(540, 200)
      : streamStyle === 'curtain'
        ? scaleStreamMs(600, 220)
        : streamStyle === 'fluid'
          ? scaleStreamMs(460, 180)
          : scaleStreamMs(620, 220);
    for (let i = 0; i < batch.length; i++) {
      const target = batch[i];
      smoothStream.animatedBlocks.add(target);
      playTimedClassAnimation(target, blockCls, blockDur, 0);
    }
  }

