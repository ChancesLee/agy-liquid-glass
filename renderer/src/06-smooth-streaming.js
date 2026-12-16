  // ---------------------------------------------------------------------------
  // Figure 2: Sidebar Nav Entry + 5-Tab Vantage Dashboard
  // ---------------------------------------------------------------------------
  const TABS = [
    { id: 'overview', label: '概览' },
    { id: 'requests', label: '请求事件' },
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
  const STREAM_INLINE_TOKEN_TAGS = new Set(['SPAN', 'CODE', 'A', 'STRONG', 'EM', 'B', 'I', 'DEL', 'S', 'BDI']);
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
    lastUserScrollTs: 0,
    lastObservedTop: 0,
    pointerDown: false,
    bootstrappedAt: performance.now(),
    lastGeneratingTs: 0,
    lastStreamMutationTs: 0,
    lastConvId: '',
    lastPathname: typeof location !== 'undefined' ? location.pathname : '',
    convSwitchedAt: 0,
    wordHorizon: 0,
    blockHorizon: 0,
    stepHorizon: 0,
    pacedSpans: new WeakSet(),
    animatedBlocks: new WeakSet(),
    seenMarkdownRoots: new WeakSet(),
    seenAgentNodes: new WeakSet(),
    exitSnapshots: new WeakMap(),
    exitGhosts: new Set(),
    lastExitSnapshotTs: 0,
    fadeTimers: new Set(),
    fluidQueue: [],
    fluidTrail: [],
    fluidRafId: 0,
    fluidLastEmitTs: 0,
    fluidLastSpan: null,
    fluidSettleTimer: 0,
    fluidWatchTimer: 0,
    fluidCursorEl: null,
    fluidCursorHideTimer: 0,
    pacerLastBatchTs: 0,
    pacerEmaMsPerTok: 26,
    pacerDrainGraceUntil: 0,
    nativeGet: null,
    nativeSet: null
  };

  const VALID_SMOOTH_STREAM_STYLES = new Set(['editorial', 'curtain', 'liquid', 'fluid']);
  const FLUID_TRAIL_OPACITIES = [0.36, 0.54, 0.72, 0.86, 0.95];

  function getSmoothStreamStyle() {
    const raw = state.settings.smoothStreamingStyle;
    return VALID_SMOOTH_STREAM_STYLES.has(raw) ? raw : 'liquid';
  }

  function getSmoothStreamSpeed() {
    const num = Number(state.settings.smoothStreamingSpeed);
    if (!Number.isFinite(num)) return 1;
    return Math.min(2, Math.max(0.5, num));
  }

  function scaleStreamMs(baseMs, minMs = 16) {
    return Math.max(minMs, Math.round(baseMs / getSmoothStreamSpeed()));
  }

  function isUserActivelyScrolling() {
    return (performance.now() - smoothStream.lastUserScrollTs) < 280;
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
    if (document.querySelector('[data-testid="input-cancel-button"], .agy-stop-button')) {
      smoothStream.lastGeneratingTs = performance.now();
      return true;
    }
    return false;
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
    if (smoothStream.fluidCursorEl?.dataset?.visible === '1' && smoothStream.fluidLastSpan?.isConnected) {
      positionFluidCursorAtSpan(smoothStream.fluidLastSpan);
    }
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
    smoothStream.lastObservedTop = getCurrentScrollerTop(scroller);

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
      if (smoothStream.pointerDown || !isHostGeneratingNow()) return;
      const dist = scroller.scrollHeight - getCurrentScrollerTop(scroller) - scroller.clientHeight;
      if (dist <= 16) {
        smoothStream.userScrollUntil = 0;
      }
    };

    const onWheel = e => {
      const now = performance.now();
      smoothStream.lastUserScrollTs = now;
      if (e.deltaY < 0) {
        smoothStream.userScrollUntil = now + 1200;
        stopSmoothScrollRaf(true);
      } else if (e.deltaY > 0) {
        syncFollowReleaseAtBottom();
      }
    };

    const onScroll = () => {
      const cur = getCurrentScrollerTop(scroller);
      if (smoothStream.internalWrite) {
        smoothStream.lastObservedTop = cur;
        return;
      }
      const now = performance.now();
      smoothStream.lastUserScrollTs = now;
      if (smoothStream.followLocked && cur < smoothStream.lastObservedTop - 2) {
        smoothStream.userScrollUntil = now + 1200;
        stopSmoothScrollRaf(true);
      }
      smoothStream.lastObservedTop = cur;
      if (smoothStream.fluidCursorEl?.dataset?.visible === '1' && smoothStream.fluidLastSpan?.isConnected) {
        positionFluidCursorAtSpan(smoothStream.fluidLastSpan);
      }
    };

    const onTouchStart = () => {
      const now = performance.now();
      smoothStream.pointerDown = true;
      smoothStream.lastUserScrollTs = now;
      smoothStream.userScrollUntil = now + 1200;
      stopSmoothScrollRaf(true);
    };

    const onTouchMove = () => {
      const now = performance.now();
      smoothStream.lastUserScrollTs = now;
      smoothStream.userScrollUntil = now + 1200;
      stopSmoothScrollRaf(true);
    };

    const onPointerDown = e => {
      smoothStream.pointerDown = true;
      if (e.offsetX >= scroller.clientWidth - 18) {
        const now = performance.now();
        smoothStream.lastUserScrollTs = now;
        smoothStream.userScrollUntil = now + 1200;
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
        const now = performance.now();
        smoothStream.lastUserScrollTs = now;
        smoothStream.userScrollUntil = now + 1200;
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
    scroller.addEventListener('scroll', onScroll, { passive: true });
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
      scroller.removeEventListener('scroll', onScroll);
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

  function ensureFluidCursorEl() {
    if (smoothStream.fluidCursorEl?.isConnected) return smoothStream.fluidCursorEl;
    const elNode = document.createElement('div');
    elNode.dataset.aglgRoot = 'stream-cursor';
    elNode.className = 'aglg-stream-fluid-cursor';
    document.body.appendChild(elNode);
    smoothStream.fluidCursorEl = elNode;
    return elNode;
  }

  function hideFluidCursor({ remove = false } = {}) {
    if (smoothStream.fluidCursorHideTimer) {
      clearTimeout(smoothStream.fluidCursorHideTimer);
      smoothStream.fluidCursorHideTimer = 0;
    }
    const cursor = smoothStream.fluidCursorEl;
    if (!cursor) return;
    delete cursor.dataset.visible;
    if (remove) {
      cursor.remove();
      smoothStream.fluidCursorEl = null;
    }
  }

  function stopFluidWatch() {
    if (smoothStream.fluidWatchTimer) {
      clearInterval(smoothStream.fluidWatchTimer);
      smoothStream.fluidWatchTimer = 0;
    }
  }

  function positionFluidCursorAtSpan(sp) {
    if (!sp?.isConnected) return;
    smoothStream.fluidLastSpan = sp;
    let rect = null;
    try {
      const range = document.createRange();
      range.selectNodeContents(sp);
      const rects = range.getClientRects();
      for (let i = rects.length - 1; i >= 0; i--) {
        if (rects[i].width > 0 || rects[i].height > 0) {
          rect = rects[i];
          break;
        }
      }
    } catch {}
    if (!rect || (rect.width <= 0 && rect.height <= 0)) {
      rect = sp.getBoundingClientRect?.();
    }
    if (!rect || rect.height <= 0) return;

    const scroller = smoothStream.scroller;
    if (scroller?.isConnected) {
      const sr = scroller.getBoundingClientRect();
      if (rect.bottom < sr.top || rect.top > sr.bottom || rect.right < sr.left || rect.left > sr.right) {
        hideFluidCursor();
        return;
      }
    }

    if (smoothStream.fluidCursorHideTimer) {
      clearTimeout(smoothStream.fluidCursorHideTimer);
      smoothStream.fluidCursorHideTimer = 0;
    }
    const cursor = ensureFluidCursorEl();
    const h = Math.max(14, Math.round(rect.height * 0.95));
    const y = Math.round(rect.top + (rect.height - h) * 0.5);
    const x = Math.round(rect.right + 2);
    cursor.style.height = `${h}px`;
    cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    cursor.dataset.visible = '1';
  }

  function flushFluidStream({ immediate = false } = {}) {
    if (smoothStream.fluidRafId) {
      cancelAnimationFrame(smoothStream.fluidRafId);
      smoothStream.fluidRafId = 0;
    }
    if (smoothStream.fluidSettleTimer) {
      clearTimeout(smoothStream.fluidSettleTimer);
      smoothStream.fluidSettleTimer = 0;
    }
    stopFluidWatch();
    smoothStream.fluidLastEmitTs = 0;
    smoothStream.fluidLastSpan = null;
    smoothStream.pacerLastBatchTs = 0;
    smoothStream.pacerEmaMsPerTok = 26;
    smoothStream.pacerDrainGraceUntil = 0;
    while (smoothStream.fluidQueue.length) {
      const sp = smoothStream.fluidQueue.shift();
      if (sp?.isConnected) {
        sp.style.removeProperty('opacity');
        sp.style.removeProperty('transition');
      }
    }
    while (smoothStream.fluidTrail.length) {
      const sp = smoothStream.fluidTrail.shift();
      if (sp?.isConnected) {
        sp.style.removeProperty('opacity');
        sp.style.removeProperty('transition');
      }
    }
    hideFluidCursor({ remove: immediate });
  }

  function recordPacerBatchArrival(now, count) {
    if (smoothStream.pacerLastBatchTs > 0 && count > 0) {
      const dt = now - smoothStream.pacerLastBatchTs;
      if (dt >= 16 && dt <= 1600) {
        const sample = Math.max(8, Math.min(72, dt / count));
        smoothStream.pacerEmaMsPerTok = smoothStream.pacerEmaMsPerTok * 0.72 + sample * 0.28;
      }
    }
    smoothStream.pacerLastBatchTs = now;
  }

  function shouldPreserveTokenColor(elNode) {
    return Boolean(
      elNode.tagName === 'CODE'
      || elNode.tagName === 'A'
      || elNode.tagName === 'BUTTON'
      || elNode.tagName === 'BDI'
      || elNode.closest?.('code, a, button.inline-pill, [data-uri]')
    );
  }

  function isPhraseBoundarySpan(sp) {
    return /[，。！？；：、,.!?;:\n]\s*$/.test(sp?.textContent || '');
  }

  function revealPacedSpan(sp, style) {
    if (!sp?.isConnected) return;
    sp.style.removeProperty('opacity');
    if (style === 'editorial') {
      const dur = scaleStreamMs(420, 140);
      sp.style.animation = `aglg-stream-editorial-tail ${dur}ms cubic-bezier(0.16, 1, 0.3, 1) both`;
    } else if (style === 'curtain') {
      const dur = scaleStreamMs(480, 160);
      sp.style.animation = `aglg-stream-curtain-sweep ${dur}ms cubic-bezier(0.22, 1, 0.36, 1) both`;
    } else {
      const dur = scaleStreamMs(660, 220);
      const kfName = shouldPreserveTokenColor(sp) ? 'aglg-stream-liquid-preserve' : 'aglg-stream-liquid';
      sp.style.animation = `${kfName} ${dur}ms cubic-bezier(0.22, 1, 0.36, 1) both`;
    }
  }

  function startFluidWatch() {
    if (smoothStream.fluidWatchTimer) return;
    const idleStartedAt = performance.now();
    smoothStream.fluidWatchTimer = setInterval(() => {
      if (!isSmoothStreamingActive() || getSmoothStreamStyle() !== 'fluid' || !isHostStrictlyGeneratingNow()) {
        flushFluidStream();
        return;
      }
      if (smoothStream.fluidQueue.length === 0 && (performance.now() - idleStartedAt) > 2200) {
        hideFluidCursor({ remove: false });
        stopFluidWatch();
      }
    }, 160);
  }

  function settleFluidTrail() {
    if (smoothStream.fluidSettleTimer) {
      clearTimeout(smoothStream.fluidSettleTimer);
      smoothStream.fluidSettleTimer = 0;
    }
    smoothStream.fluidSettleTimer = setTimeout(() => {
      smoothStream.fluidSettleTimer = 0;
      if (smoothStream.fluidQueue.length > 0) return;
      while (smoothStream.fluidTrail.length) {
        const sp = smoothStream.fluidTrail.shift();
        if (sp?.isConnected) {
          sp.style.opacity = '1';
          const clearTimer = setTimeout(() => {
            smoothStream.fadeTimers.delete(clearTimer);
            if (sp.isConnected) {
              sp.style.removeProperty('opacity');
              sp.style.removeProperty('transition');
            }
          }, 160);
          smoothStream.fadeTimers.add(clearTimer);
        }
      }
    }, 90);
    startFluidWatch();
  }

  function tickFluidQueue(now) {
    smoothStream.fluidRafId = 0;
    if (!isSmoothStreamingActive()) {
      flushFluidStream();
      return;
    }

    const style = getSmoothStreamStyle();
    if (style !== 'fluid') {
      if (smoothStream.fluidCursorEl?.dataset?.visible === '1') {
        hideFluidCursor();
      }
      while (smoothStream.fluidTrail.length) {
        const old = smoothStream.fluidTrail.shift();
        if (old?.isConnected) {
          old.style.removeProperty('opacity');
          old.style.removeProperty('transition');
        }
      }
    }

    const strictlyGen = isHostStrictlyGeneratingNow();
    if (!strictlyGen) {
      if (smoothStream.fluidQueue.length === 0) {
        flushFluidStream();
        return;
      }
      if (smoothStream.pacerDrainGraceUntil === 0) {
        smoothStream.pacerDrainGraceUntil = now + 220;
      } else if (now > smoothStream.pacerDrainGraceUntil) {
        flushFluidStream();
        return;
      }
    } else {
      smoothStream.pacerDrainGraceUntil = 0;
    }

    if (smoothStream.fluidSettleTimer) {
      clearTimeout(smoothStream.fluidSettleTimer);
      smoothStream.fluidSettleTimer = 0;
    }
    stopFluidWatch();

    const speed = getSmoothStreamSpeed();
    const qLen = smoothStream.fluidQueue.length;
    const baseTokMs = Math.max(11, Math.min(44, smoothStream.pacerEmaMsPerTok)) / speed;

    let effectiveInterval;
    if (!strictlyGen) {
      effectiveInterval = 8;
    } else {
      const waterFactor = qLen <= 6
        ? (1.48 - (qLen / 6) * 0.38)
        : (qLen <= 24 ? 1.0 : Math.max(0.32, 24 / qLen));
      effectiveInterval = style === 'editorial'
        ? Math.max(26, Math.round(baseTokMs * 2.8 * waterFactor))
        : Math.max(7, Math.round(baseTokMs * waterFactor));
    }

    if (!smoothStream.fluidLastEmitTs) {
      smoothStream.fluidLastEmitTs = now - effectiveInterval;
    }

    if (now - smoothStream.fluidLastEmitTs >= effectiveInterval) {
      smoothStream.fluidLastEmitTs = now;
      if (style === 'editorial') {
        const maxPhrase = (!strictlyGen || qLen > 36) ? 6 : 4;
        for (let k = 0; k < maxPhrase && smoothStream.fluidQueue.length; k++) {
          const sp = smoothStream.fluidQueue.shift();
          revealPacedSpan(sp, 'editorial');
          if (isPhraseBoundarySpan(sp)) break;
        }
      } else if (style === 'fluid') {
        let emittedLast = null;
        const emitCount = !strictlyGen ? 3 : (qLen > 56 ? 2 : 1);
        const transMs = scaleStreamMs(110, 40);
        for (let k = 0; k < emitCount && smoothStream.fluidQueue.length; k++) {
          const sp = smoothStream.fluidQueue.shift();
          if (!sp?.isConnected) continue;
          sp.style.transition = `opacity ${transMs}ms linear`;
          smoothStream.fluidTrail.push(sp);
          emittedLast = sp;
        }

        smoothStream.fluidTrail = smoothStream.fluidTrail.filter(node => node?.isConnected);
        while (smoothStream.fluidTrail.length > FLUID_TRAIL_OPACITIES.length) {
          const oldest = smoothStream.fluidTrail.shift();
          if (oldest?.isConnected) {
            oldest.style.removeProperty('opacity');
            oldest.style.removeProperty('transition');
          }
        }
        const trailLen = smoothStream.fluidTrail.length;
        for (let i = 0; i < trailLen; i++) {
          const distFromEnd = trailLen - 1 - i;
          smoothStream.fluidTrail[i].style.opacity = String(FLUID_TRAIL_OPACITIES[distFromEnd]);
        }
        if (emittedLast) {
          positionFluidCursorAtSpan(emittedLast);
        }
      } else {
        const emitCount = !strictlyGen ? 4 : (qLen > 56 ? 3 : qLen > 32 ? 2 : 1);
        for (let k = 0; k < emitCount && smoothStream.fluidQueue.length; k++) {
          const sp = smoothStream.fluidQueue.shift();
          revealPacedSpan(sp, style);
        }
      }
    }

    if (smoothStream.fluidQueue.length > 0) {
      smoothStream.fluidRafId = requestAnimationFrame(tickFluidQueue);
    } else if (!strictlyGen) {
      flushFluidStream();
    } else if (style === 'fluid') {
      settleFluidTrail();
    }
  }

  function startFluidRaf() {
    if (smoothStream.fluidRafId || !smoothStream.fluidQueue.length) return;
    smoothStream.fluidRafId = requestAnimationFrame(tickFluidQueue);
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

  function syncSmoothStreamConvRoute() {
    const curPath = typeof location !== 'undefined' ? location.pathname : '';
    const activeConvId = document.querySelector('[data-aglg-root="composer"]')?.dataset?.convId || '';
    const pathChanged = curPath !== smoothStream.lastPathname;
    const convChanged = Boolean(activeConvId) && activeConvId !== smoothStream.lastConvId;
    if (!pathChanged && !convChanged) return false;
    smoothStream.lastPathname = curPath;
    if (activeConvId) smoothStream.lastConvId = activeConvId;
    smoothStream.convSwitchedAt = performance.now();
    smoothStream.lastGeneratingTs = 0;
    smoothStream.wordHorizon = 0;
    smoothStream.blockHorizon = 0;
    smoothStream.stepHorizon = 0;
    flushFluidStream({ immediate: true });
    snapshotExistingMarkdownRoots();
    stopSmoothScrollRaf(true);
    return true;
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
      smoothStream.wordHorizon = 0;
      smoothStream.blockHorizon = 0;
      smoothStream.stepHorizon = 0;
      flushFluidStream({ immediate: true });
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
    if (getSmoothStreamStyle() !== 'fluid') {
      hideFluidCursor({ remove: true });
      while (smoothStream.fluidTrail.length) {
        const old = smoothStream.fluidTrail.shift();
        if (old?.isConnected) {
          old.style.removeProperty('opacity');
          old.style.removeProperty('transition');
        }
      }
    }
    mountSmoothScroller();
  }

  function disposeSmoothStreaming() {
    detachSmoothScroller();
    flushFluidStream({ immediate: true });
    clearStreamExitGhosts();
    for (const timer of smoothStream.fadeTimers) {
      clearTimeout(timer);
    }
    smoothStream.fadeTimers.clear();
    for (const elNode of document.querySelectorAll('.aglg-stream-in, .aglg-stream-block-in, .aglg-stream-step-in, .aglg-stream-editorial, .aglg-stream-curtain')) {
      elNode.classList.remove('aglg-stream-in', 'aglg-stream-block-in', 'aglg-stream-step-in', 'aglg-stream-editorial', 'aglg-stream-curtain');
      elNode.style.removeProperty('--aglg-stream-delay');
      elNode.style.removeProperty('--aglg-stream-dur');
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
    if (syncSmoothStreamConvRoute()) return;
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
    if (!generatingNow) {
      return;
    }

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

    if (syncSmoothStreamConvRoute()) return;

    if (!isSmoothStreamingActive() || (now - smoothStream.convSwitchedAt) <= 700 || (now - smoothStream.bootstrappedAt) <= 1000) {
      return;
    }

    if (!isHostStrictlyGeneratingNow()) {
      if (smoothStream.fluidQueue.length || smoothStream.fluidTrail.length || smoothStream.fluidCursorEl) {
        flushFluidStream();
      }
      return;
    }

    const newSpans = [];
    const spanSeen = new Set();
    const considerToken = elNode => {
      if (!elNode || elNode.nodeType !== 1) return;
      const isPillBtn = elNode.tagName === 'BUTTON' && elNode.classList?.contains('inline-pill');
      if (!STREAM_INLINE_TOKEN_TAGS.has(elNode.tagName) && !isPillBtn) return;
      if (spanSeen.has(elNode) || smoothStream.pacedSpans.has(elNode) || elNode.closest?.('[data-aglg-root], pre')) return;
      for (let p = elNode.parentElement; p; p = p.parentElement) {
        if (spanSeen.has(p) || smoothStream.pacedSpans.has(p)) return;
        if (p.tagName === 'BUTTON' && p.classList?.contains('inline-pill')) {
          const pAnim = p.style?.animation || '';
          const pAnimName = p.style?.animationName || '';
          if (pAnim.includes('fade-in') || pAnimName === 'fade-in') return;
        }
        if (p.matches?.(RESPONSE_MD_SELECTOR)) break;
      }
      const anim = elNode.style?.animation || '';
      const animName = elNode.style?.animationName || '';
      if (!anim.includes('fade-in') && animName !== 'fade-in') return;
      if (!elNode.closest?.(RESPONSE_MD_SELECTOR)) return;
      spanSeen.add(elNode);
      newSpans.push(elNode);
    };

    const rawCandidates = [];

    // Single pass: collect both Path A tokens and incremental non-prose Path B block candidates before mutating any inline styles
    for (const rec of records) {
      const targetMd = rec.target?.nodeType === 1
        ? rec.target.closest?.(RESPONSE_MD_SELECTOR)
        : rec.target?.parentElement?.closest?.(RESPONSE_MD_SELECTOR);
      const targetMdWasSeen = Boolean(targetMd && smoothStream.seenMarkdownRoots.has(targetMd));
      if (targetMd) smoothStream.seenMarkdownRoots.add(targetMd);

      for (const node of rec.addedNodes || []) {
        if (node.nodeType !== 1 || node.closest?.('[data-aglg-root]')) continue;
        if (STREAM_INLINE_TOKEN_TAGS.has(node.tagName) || (node.tagName === 'BUTTON' && node.classList?.contains('inline-pill'))) {
          considerToken(node);
        }
        if (node.querySelectorAll) {
          for (const tok of node.querySelectorAll('span, code, a, strong, em, b, i, del, s, bdi, button.inline-pill')) considerToken(tok);
        }
        if (node.matches?.(RESPONSE_MD_SELECTOR)) {
          smoothStream.seenMarkdownRoots.add(node);
          continue;
        }
        const nestedRoots = node.querySelectorAll?.(RESPONSE_MD_SELECTOR);
        if (nestedRoots?.length) {
          for (const r of nestedRoots) smoothStream.seenMarkdownRoots.add(r);
          continue;
        }
        if (!targetMdWasSeen) continue;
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

    const streamStyle = getSmoothStreamStyle();

    const pacedBlockParents = new Set();
    if (newSpans.length > 0) {
      for (const sp of newSpans) {
        const blk = sp.closest?.('p, li, h1, h2, h3, h4, h5, h6, blockquote');
        if (blk) {
          pacedBlockParents.add(blk);
          const blkAnim = blk.style?.animation || '';
          const blkAnimName = blk.style?.animationName || '';
          if (blkAnim.includes('fade-in') || blkAnimName === 'fade-in') {
            blk.style.animation = 'none';
          }
        }
      }
    }

    // Read all block rects BEFORE writing Path A or Path B animation styles (eliminates read-after-write thrashing)
    const targets = [];
    if (rawCandidates.length > 0) {
      const candidateSet = new Set(rawCandidates);
      for (const node of rawCandidates) {
        if (!node.isConnected || pacedBlockParents.has(node)) continue;
        if (node.classList.contains('aglg-stream-in') || node.classList.contains('aglg-stream-block-in') || node.classList.contains('aglg-stream-editorial') || node.classList.contains('aglg-stream-curtain')) continue;
        if (node.parentElement?.closest?.('.aglg-stream-in, .aglg-stream-block-in, .aglg-stream-editorial, .aglg-stream-curtain')) continue;
        let covered = false;
        for (let p = node.parentElement; p; p = p.parentElement) {
          if (candidateSet.has(p)) { covered = true; break; }
        }
        if (!covered) {
          const r = node.getBoundingClientRect?.();
          if (!r || r.bottom >= 0) targets.push(node);
        }
      }
    }

    if (newSpans.length > 0) {
      if (smoothStream.fluidSettleTimer) {
        clearTimeout(smoothStream.fluidSettleTimer);
        smoothStream.fluidSettleTimer = 0;
      }
      stopFluidWatch();
      recordPacerBatchArrival(now, newSpans.length);
      for (const sp of newSpans) {
        smoothStream.pacedSpans.add(sp);
        sp.style.animation = 'none';
        sp.style.opacity = '0';
        smoothStream.fluidQueue.push(sp);
      }
      startFluidRaf();
    }

    if (!targets.length) return;
    const batch = targets.slice(0, 24);
    smoothStream.blockHorizon = Math.max(now, smoothStream.blockHorizon);
    const perBlock = Math.max(14, scaleStreamMs(Math.max(22, Math.min(55, 640 / batch.length)), 12));
    const blockCls = streamStyle === 'editorial'
      ? 'aglg-stream-editorial'
      : (streamStyle === 'curtain' ? 'aglg-stream-curtain' : 'aglg-stream-block-in');
    const blockDur = streamStyle === 'editorial'
      ? scaleStreamMs(460, 160)
      : (streamStyle === 'curtain' ? scaleStreamMs(640, 220) : scaleStreamMs(300, 120));
    const blockCap = scaleStreamMs(720, 260);
    for (let i = 0; i < batch.length; i++) {
      const target = batch[i];
      smoothStream.animatedBlocks.add(target);
      const delayMs = Math.max(0, Math.round((smoothStream.blockHorizon + i * perBlock) - now));
      playTimedClassAnimation(target, blockCls, blockDur, delayMs);
    }
    smoothStream.blockHorizon = Math.min(now + blockCap, smoothStream.blockHorizon + batch.length * perBlock);
  }

