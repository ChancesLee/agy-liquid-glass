  function isForkBannerNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.dataset?.testid === 'fork-banner-deleted-parent') return true;
    if (node.closest?.('[data-testid="agent-response"], [data-testid="user-input-step"], .surface-composer, [data-aglg-root]')) {
      return false;
    }
    if (typeof getReactFiber === 'function') {
      const fiber = getReactFiber(node);
      for (let f = fiber, d = 0; f && d < 8; f = f.return, d++) {
        if (f.memoizedProps?.forkReference) return true;
      }
    }
    if (!node.querySelector?.('svg')) return false;
    const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
    const orig = getI18nOriginalText(node).replace(/\s+/g, ' ').trim();
    return /^(?:分支自|(?:Branched|Forked)\s+from\b)/i.test(txt)
      || /^(?:Branched|Forked)\s+from\b/i.test(orig);
  }

  function syncPaneSurfaceAttrs() {
    const keep = new Set();
    if (isPluginUiActive()) {
      for (const bodyEl of document.querySelectorAll('[data-main-content-body="true"], [data-side-panel-body="true"]')) {
        const parent = bodyEl.parentElement;
        if (parent && parent.closest?.('[data-testid="aux-pane-split"], .agy-sheet')) {
          keep.add(parent);
          if (parent.dataset.aglgPaneSurface !== '1') {
            parent.dataset.aglgPaneSurface = '1';
          }
        }
      }
    }
    for (const prev of document.querySelectorAll('[data-aglg-pane-surface="1"]')) {
      if (!keep.has(prev)) delete prev.dataset.aglgPaneSurface;
    }
  }

  function syncForkBannerTitle(node) {
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (text && (!node.hasAttribute('title') || node.dataset.aglgForkAutoTitle === '1')) {
      if (node.getAttribute('title') !== text) node.setAttribute('title', text);
      node.dataset.aglgForkAutoTitle = '1';
    }
  }

  function mountForkBannerTray() {
    for (const mainBody of document.querySelectorAll('[data-main-content-body="true"]')) {
      const existing = mainBody.querySelectorAll('[data-aglg-fork-banner="1"]');
      if (existing.length) {
        for (const node of existing) syncForkBannerTitle(node);
        continue;
      }
      const candidates = new Set(mainBody.querySelectorAll('[data-testid="fork-banner-deleted-parent"], div.w-full.border-b'));
      for (const node of candidates) {
        if (!isForkBannerNode(node)) continue;
        if (node.dataset.aglgForkBanner !== '1') {
          node.dataset.aglgForkBanner = '1';
        }
        globalThis.__aglgI18n?.scanNode?.(node);
        syncForkBannerTitle(node);
      }
    }
  }

  function isInsideSidePanelBody(node) {
    const elNode = node?.nodeType === 1 ? node : node?.parentElement;
    return Boolean(elNode?.closest?.('[data-side-panel-body="true"]'));
  }

  function cancelIdleMountQueue() {
    if (state.idleMountHandle) {
      if (state.idleMountIsIdle && typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(state.idleMountHandle);
      } else {
        cancelAnimationFrame(state.idleMountHandle);
      }
      state.idleMountHandle = 0;
      state.idleMountIsIdle = false;
    }
    state.idleMountQueue = [];
  }

  function flushIdleMountSlice() {
    state.idleMountHandle = 0;
    state.idleMountIsIdle = false;
    if (state.disposed || !isPluginUiActive()) {
      state.idleMountQueue = [];
      return;
    }
    if (
      (typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling())
      || isUiTransitioning()
    ) {
      scheduleMount();
      return;
    }
    const nextSlice = state.idleMountQueue.shift();
    if (typeof nextSlice === 'function') {
      nextSlice();
    }
    if (state.idleMountQueue.length > 0 && !state.disposed) {
      if (typeof requestIdleCallback === 'function') {
        state.idleMountIsIdle = true;
        state.idleMountHandle = requestIdleCallback(flushIdleMountSlice, { timeout: 180 });
      } else {
        state.idleMountIsIdle = false;
        state.idleMountHandle = requestAnimationFrame(flushIdleMountSlice);
      }
    }
  }

  function scheduleIdleMountSlices(slices) {
    cancelIdleMountQueue();
    if (!Array.isArray(slices) || !slices.length || state.disposed) return;
    state.idleMountQueue = slices;
    if (typeof requestIdleCallback === 'function') {
      state.idleMountIsIdle = true;
      state.idleMountHandle = requestIdleCallback(flushIdleMountSlice, { timeout: 180 });
    } else {
      state.idleMountIsIdle = false;
      state.idleMountHandle = requestAnimationFrame(flushIdleMountSlice);
    }
  }

  cleanupFns.push(() => {
    cancelIdleMountQueue();
    if (state.uiTransitionTimer) {
      clearTimeout(state.uiTransitionTimer);
      state.uiTransitionTimer = null;
    }
    if (state.transitionSettleRaf) {
      cancelAnimationFrame(state.transitionSettleRaf);
      state.transitionSettleRaf = 0;
    }
    state.transitionKind = '';
    state.convTransitionFromNewSend = false;
    state.pendingNewConvSendUntil = 0;
    delete document.documentElement.dataset.aglgTransitioning;
  });

  function isPendingNewConvSend(now = performance.now()) {
    return now < (state.pendingNewConvSendUntil || 0);
  }

  function armPendingNewConvSend(ttlMs = 2600) {
    const until = performance.now() + ttlMs;
    if (until > (state.pendingNewConvSendUntil || 0)) {
      state.pendingNewConvSendUntil = until;
    }
  }

  function isNewConversationRoute(pathname = location.pathname) {
    const path = String(pathname || '');
    return path === '/' || path === '';
  }

  function isUiTransitioning(now = performance.now()) {
    return now < Math.max(state.sidePanelBusyUntil || 0, state.uiTransitionUntil || 0);
  }

  function isSidePanelTransitioning(now = performance.now()) {
    return isUiTransitioning(now);
  }

  function finishUiTransition() {
    if (state.uiTransitionTimer) {
      clearTimeout(state.uiTransitionTimer);
      state.uiTransitionTimer = null;
    }
    if (state.transitionSettleRaf) {
      cancelAnimationFrame(state.transitionSettleRaf);
      state.transitionSettleRaf = 0;
    }
    const kind = state.transitionKind;
    const wasNewSend = Boolean(state.convTransitionFromNewSend);
    state.convTransitionFromNewSend = false;
    state.transitionKind = '';
    state.uiTransitionUntil = 0;
    state.sidePanelBusyUntil = 0;
    state.transitionQuietFrames = 0;
    delete document.documentElement.dataset.aglgTransitioning;
    if (state.disposed) return;

    if (kind === 'conv') {
      const settledNow = performance.now();
      state.convSettledAt = settledNow;
      if (typeof smoothStream !== 'undefined') {
        smoothStream.convSettledAt = settledNow;
        smoothStream.needsRouteSnapshot = false;
      }
      if (typeof snapshotExistingMarkdownRoots === 'function') snapshotExistingMarkdownRoots();
      if (!isPendingNewConvSend(settledNow) && typeof markExistingUserBubblesAnimated === 'function') {
        markExistingUserBubblesAnimated();
      }
      if (!wasNewSend && typeof playConversationSwitchTransition === 'function') {
        playConversationSwitchTransition();
      }
    }
    globalThis.__aglgI18n?.kickDeferred?.();
    if (typeof updateOrbScheduler === 'function') updateOrbScheduler();
    if (state.mountTimer !== null) {
      clearTimeout(state.mountTimer);
      state.mountTimer = null;
    }
    runMount();
  }

  function markUiTransition(ms = 380, opts = {}) {
    const now = performance.now();
    const kind = opts?.kind || (state.transitionKind === 'conv' && isUiTransitioning(now) ? 'conv' : 'ui');
    const minMs = opts?.minMs ?? (kind === 'conv' ? 110 : 0);
    const quietMs = opts?.quietMs ?? 85;
    const maxMs = opts?.maxMs ?? ms;
    const until = now + maxMs;
    if (until > (state.uiTransitionUntil || 0)) {
      state.uiTransitionUntil = until;
    }
    if (kind === 'conv' || !state.transitionKind) {
      state.transitionKind = kind;
      state.transitionStartedAt = now;
      state.transitionLastMainMutAt = now;
      state.transitionQuietFrames = 0;
    }
    if (!state.disposed && document.documentElement.dataset.aglgTransitioning !== '1') {
      document.documentElement.dataset.aglgTransitioning = '1';
      cancelIdleMountQueue();
      if (typeof updateOrbScheduler === 'function') updateOrbScheduler();
    }
    if (state.uiTransitionTimer) {
      clearTimeout(state.uiTransitionTimer);
      state.uiTransitionTimer = null;
    }
    const waitMs = Math.max(60, Math.ceil(Math.max(state.sidePanelBusyUntil || 0, state.uiTransitionUntil || 0) - now) + 12);
    state.uiTransitionTimer = setTimeout(() => {
      state.uiTransitionTimer = null;
      if (state.disposed) return;
      if (isUiTransitioning()) {
        markUiTransition(Math.max(80, Math.ceil(Math.max(state.sidePanelBusyUntil || 0, state.uiTransitionUntil || 0) - performance.now())), { kind: state.transitionKind || 'ui' });
        return;
      }
      finishUiTransition();
    }, waitMs);

    if (kind === 'conv' && !state.transitionSettleRaf && !state.disposed) {
      const checkQuiet = () => {
        state.transitionSettleRaf = 0;
        if (state.disposed || state.transitionKind !== 'conv') return;
        const tNow = performance.now();
        if (tNow >= Math.max(state.sidePanelBusyUntil || 0, state.uiTransitionUntil || 0)) {
          finishUiTransition();
          return;
        }
        const elapsed = tNow - state.transitionStartedAt;
        const quietElapsed = tNow - state.transitionLastMainMutAt;
        if (elapsed >= minMs && quietElapsed >= quietMs) {
          state.transitionQuietFrames += 1;
        } else {
          state.transitionQuietFrames = 0;
        }
        if (state.transitionQuietFrames >= 2) {
          finishUiTransition();
          return;
        }
        state.transitionSettleRaf = requestAnimationFrame(checkQuiet);
      };
      state.transitionSettleRaf = requestAnimationFrame(checkQuiet);
    }
  }

  function markSidePanelTransition(ms = 420) {
    const until = performance.now() + ms;
    if (until > (state.sidePanelBusyUntil || 0)) {
      state.sidePanelBusyUntil = until;
    }
    markUiTransition(ms, { kind: 'sidepanel' });
  }

  function runMount() {
    state.mountTimer = null;
    if (state.disposed) return;
    if (!isPluginUiActive()) {
      teardownMountedUi();
      return;
    }
    if (
      (typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling())
      || isUiTransitioning()
    ) {
      scheduleMount();
      return;
    }
    syncPaneSurfaceAttrs();
    mountForkBannerTray();
    mountComposerCapsules();
    if (typeof ensureHostQuotaSubscription === 'function') ensureHostQuotaSubscription();
    mountGitBranchBar();
    if (typeof mountDraftTrays === 'function') mountDraftTrays();
    mountSidebarEntry();
    if (typeof scheduleDailyPluginUpdateCheck === 'function') scheduleDailyPluginUpdateCheck();
    mountSmoothScroller();

    const activeGroup = document.querySelector('[data-aglg-root="composer"]');
    const convId = activeGroup?.dataset?.convId || '';
    const curPath = location.pathname;
    const convChanged = convId !== state.lastObservedConvId || curPath !== state.lastTrackedConvUrl;
    if (convChanged) {
      state.convSettledAt = performance.now();
      state.lastTrackedConvUrl = curPath;
      if (!isPendingNewConvSend() && typeof markExistingUserBubblesAnimated === 'function') {
        markExistingUserBubblesAnimated();
      }
      void refreshActiveGitBranch(true);
    }
    const mainBody = hostAdapter.getMainContentBody();
    const stepCount = mainBody
      ? mainBody.childElementCount + mainBody.querySelectorAll('[data-testid="agent-response"], [data-testid="user-message-bubble"]').length
      : -1;
    if (convChanged || stepCount !== state.lastObservedStepCount) {
      state.lastObservedConvId = convId;
      state.lastObservedStepCount = stepCount;
      if (convChanged && convId && !state.convCache.has(convId)) {
        void refreshActiveTelemetry(true);
      } else {
        scheduleTelemetryRefresh(convChanged ? 120 : 1100);
      }
    }

    scheduleIdleMountSlices([
      () => {
        mountSidebarScrollState();
        mountSmoothCarets();
      },
      () => {
        mountThinkingOrbs();
      },
      () => {
        mountSidePanelFilePreviews();
        mountSettingsEnhancements();
        if (typeof mountWelcomeLogoMotion === 'function') mountWelcomeLogoMotion();
      },
      () => {
        mountAttachmentClickability();
        if (typeof mountAttachmentRefBadges === 'function') mountAttachmentRefBadges();
        if (typeof mountUpdaterProgress === 'function') mountUpdaterProgress();
        refreshActiveResponseExitSnapshots();
      }
    ]);
  }

  function scheduleMount() {
    if (state.disposed || state.mountTimer !== null) return;
    const nowPerf = performance.now();
    const isSideBusy = isSidePanelTransitioning(nowPerf);
    const isBusyMotion = isSideBusy
      || (typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling());
    const delayMs = isSideBusy
      ? Math.max(140, Math.min(600, Math.ceil((state.sidePanelBusyUntil - nowPerf) + 30)))
      : (isBusyMotion ? 320 : 250);
    state.mountTimer = setTimeout(runMount, delayMs);
  }

  const onDocPointerDown = e => {
    if (e.button === 0) {
      const targetEl = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
      if (isPluginUiActive() && targetEl && !targetEl.closest?.('[data-aglg-root]')) {
        if (targetEl.closest?.('div.bg-sidebar :is([data-testid="conversation-row-history"], .agy-sidebar-row, a[href*="/c/"])')) {
          state.pendingNewConvSendUntil = 0;
          state.convTransitionFromNewSend = false;
          state.lastSidebarConvNavAt = performance.now();
          markUiTransition(620, { kind: 'conv', minMs: 110, quietMs: 85, maxMs: 620 });
        } else if (targetEl.closest?.('div.bg-sidebar [data-testid="new-conversation-button"]')) {
          state.pendingNewConvSendUntil = 0;
          state.convTransitionFromNewSend = false;
          markUiTransition(620, { kind: 'conv', minMs: 110, quietMs: 85, maxMs: 620 });
        } else if (targetEl.closest?.('.surface-composer-card :is([data-testid="send-button"], .agy-send-button)')) {
          if (isNewConversationRoute() || !document.querySelector('[data-testid="user-message-bubble"]')) {
            armPendingNewConvSend();
          }
        } else if (targetEl.closest?.('[data-testid="aux-pane-split"] [data-tab-id], [data-testid="user-message-document-chip"], a[href^="file:"], [data-file-path], [data-path]')) {
          markSidePanelTransition(420);
        }
      }
    }
  };
  document.addEventListener('pointerdown', onDocPointerDown, true);
  cleanupFns.push(() => document.removeEventListener('pointerdown', onDocPointerDown, true));

  const onDocClick = e => {
    if (typeof isAttachmentDragSuppressingClick === 'function' && isAttachmentDragSuppressingClick()) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (typeof tryOpenMultiImageGalleryFromClick === 'function' && tryOpenMultiImageGalleryFromClick(e)) {
      return;
    }
    if (state.activeGallery && e.target?.closest?.('[data-aglg-root="image-gallery"]')) {
      return;
    }
    if (state.activeFileMenu && !state.activeFileMenu.el.contains(e.target)) {
      const sinceOpen = performance.now() - (state.activeFileMenu.openedAt || 0);
      if (sinceOpen > 180 && !e.ctrlKey) {
        closeFileMenu();
      }
    }
    if (
      state.activePopover
      && !state.activePopover.el.contains(e.target)
      && !state.activePopover.anchorEl.contains(e.target)
      && !state.activeDropdown?.menuEl?.contains(e.target)
    ) {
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
      isPluginUiActive()
      && e.button === 0
      && !e.metaKey
      && !e.ctrlKey
      && !e.shiftKey
      && !e.altKey
      && !e.target?.closest?.('[data-aglg-root="file-menu"], [data-aglg-root="office-preview"], [data-aglg-root="fallback-drawer"]')
    ) {
      const fileTarget = resolveFileTarget(e.target);
      if (fileTarget && fileTarget.uri) {
        markSidePanelTransition(520);
        state.lastClickedFile = { uri: fileTarget.uri, ts: Date.now() };
        const isHostInteractive = fileTarget.el.matches?.('[role="button"], button, [role="treeitem"], [data-tab-id], [data-testid="user-message-document-chip"]');
        if (isHostInteractive) {
          closeFallbackDrawer();
        } else {
          e.preventDefault();
          e.stopPropagation();
          openFileInRightPanel(fileTarget, { openSearch: false });
        }
      } else if (e.target?.closest?.('[data-testid="aux-pane-split"] [data-tab-id], [data-testid="aux-pane-split"] button[aria-label*="Close"], [data-testid="aux-pane-split"] button[aria-label*="关闭"], [data-testid="aux-pane-split"] button[title*="Close"], [data-testid="aux-pane-split"] button[title*="关闭"]')) {
        markSidePanelTransition(480);
      }
    }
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

  const onDocContextMenu = e => {
    if (!isPluginUiActive()) return;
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
    if (state.activeGallery && typeof handleGalleryKeyDown === 'function') {
      handleGalleryKeyDown(e);
      return;
    }
    if (state.activeMergeModal && typeof handleMergeModalKeyDown === 'function') {
      handleMergeModalKeyDown(e);
      return;
    }
    if (e.key === 'Escape') {
      if (state.activeFileMenu) closeFileMenu();
      else if (state.activeDropdown) closeDropdown();
      else if (state.activePopover) closePopover();
      else if (state.activeFallbackDrawer) closeFallbackDrawer();
      else if (state.dashboardOpen) closeDashboard();
    } else if (
      e.key === 'Enter'
      && !e.shiftKey
      && !e.isComposing
      && e.keyCode !== 229
      && isPluginUiActive()
      && e.target?.closest?.('.surface-composer-card')
    ) {
      if (isNewConversationRoute() || !document.querySelector('[data-testid="user-message-bubble"]')) {
        armPendingNewConvSend();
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

  let resizeRaf = 0;
  const runResize = () => {
    resizeRaf = 0;
    if (state.disposed) return;
    closeFileMenu(true);
    closeDropdown(true);
    if (state.activePopover) positionPopover(state.activePopover.el, state.activePopover.anchorEl);
    if (state.dashboardOpen) syncSidebarOffset();
    const active = document.activeElement;
    if (active && caretEntries.has(active)) scheduleSmoothCaret(active);
  };
  const onResize = () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(runResize);
  };
  window.addEventListener('resize', onResize);
  cleanupFns.push(() => {
    window.removeEventListener('resize', onResize);
    if (resizeRaf) { cancelAnimationFrame(resizeRaf); resizeRaf = 0; }
  });

  let lastCancelCheckPerf = 0;
  let orbsSyncRaf = 0;
  let branchSwitchRaf = 0;
  const ORB_WATCH_SELECTOR = '[data-testid="step-plan"], [data-testid="step-plan-item"], [data-testid="idle-status-text"], [data-testid="idle-status-browser-globe"], [data-testid="idle-status-browser-favicon"], [data-testid="browser-subagent-step"], [data-testid="browser-subagent-thinking"], [data-testid="computer-subagent-step"], [data-testid="status-loading-spinner"], [data-testid="tool-group-elapsed"], .animate-shimmer-text';

  function scheduleThinkingOrbs() {
    if (orbsSyncRaf || state.disposed) return;
    orbsSyncRaf = requestAnimationFrame(() => {
      orbsSyncRaf = 0;
      if (!state.disposed) mountThinkingOrbs();
    });
  }

  function triggerConversationRouteSwitch(nextPathname = '', { fromNewConvSend = false } = {}) {
    if (state.disposed) return;
    if (orbsSyncRaf) {
      cancelAnimationFrame(orbsSyncRaf);
      orbsSyncRaf = 0;
    }
    if (branchSwitchRaf) {
      cancelAnimationFrame(branchSwitchRaf);
      branchSwitchRaf = 0;
    }
    if (typeof syncSmoothStreamConvRoute === 'function') {
      syncSmoothStreamConvRoute(nextPathname);
    }
    if (isPluginUiActive()) {
      state.convTransitionFromNewSend = Boolean(fromNewConvSend);
      markUiTransition(620, { kind: 'conv', minMs: 110, quietMs: 85, maxMs: 620 });
    }
  }

  if (typeof window.navigation?.addEventListener === 'function') {
    const onNavigate = e => {
      if (state.disposed || !isPluginUiActive()) return;
      try {
        const destUrl = new URL(e.destination?.url || '', location.href);
        if (
          destUrl.origin === location.origin
          && destUrl.pathname !== location.pathname
          && (hostAdapter.isConversationRoute(destUrl.pathname) || hostAdapter.isConversationRoute(location.pathname))
        ) {
          const now = performance.now();
          let fromNewConvSend = false;
          if (e.navigationType === 'traverse') {
            state.pendingNewConvSendUntil = 0;
            state.lastSidebarConvNavAt = now;
          } else {
            fromNewConvSend = isPendingNewConvSend(now) || (
              isNewConversationRoute(location.pathname)
              && /^\/c\/.+/.test(destUrl.pathname)
              && (now - (state.lastSidebarConvNavAt || 0)) > 800
            );
            if (fromNewConvSend) armPendingNewConvSend();
          }
          triggerConversationRouteSwitch(destUrl.pathname, { fromNewConvSend });
        }
      } catch {}
    };
    window.navigation.addEventListener('navigate', onNavigate);
    cleanupFns.push(() => window.navigation?.removeEventListener?.('navigate', onNavigate));
  }

  const onPopStateRoute = () => {
    if (state.disposed || !isPluginUiActive()) return;
    if (hostAdapter.isConversationRoute(location.pathname)) {
      state.pendingNewConvSendUntil = 0;
      state.lastSidebarConvNavAt = performance.now();
      triggerConversationRouteSwitch(location.pathname);
    }
  };
  window.addEventListener('popstate', onPopStateRoute);
  cleanupFns.push(() => window.removeEventListener('popstate', onPopStateRoute));

  const observer = new MutationObserver(records => {
    if (state.disposed) return;
    const prevSmoothPath = typeof smoothStream !== 'undefined' ? smoothStream.lastPathname : '';
    const routeSwitched = syncSmoothStreamConvRoute();
    if (routeSwitched && isPluginUiActive()) {
      const switchNow = performance.now();
      const fromNewConvSend = isPendingNewConvSend(switchNow) || (
        isNewConversationRoute(prevSmoothPath)
        && /^\/c\/.+/.test(location.pathname)
        && (switchNow - (state.lastSidebarConvNavAt || 0)) > 800
      );
      if (fromNewConvSend) armPendingNewConvSend();
      triggerConversationRouteSwitch(location.pathname, { fromNewConvSend });
      syncPaneSurfaceAttrs();
      mountForkBannerTray();
      if (
        typeof markExistingUserBubblesAnimated === 'function'
        && (
          document.querySelectorAll('[data-testid="user-message-bubble"]').length > 1
          || (!fromNewConvSend && document.querySelector('[data-testid="agent-response"]'))
        )
      ) {
        markExistingUserBubblesAnimated();
      }
      if (!branchSwitchRaf && typeof mountGitBranchBar === 'function') {
        branchSwitchRaf = requestAnimationFrame(() => {
          branchSwitchRaf = 0;
          if (!state.disposed && isPluginUiActive()) mountGitBranchBar();
        });
      }
    }
    let needDialogSync = false;
    let needOrbsSync = false;
    let needScheduleMount = false;
    const nowPerf = performance.now();
    if (isUiTransitioning(nowPerf) && state.transitionKind === 'conv') {
      for (const rec of records) {
        if (rec.type !== 'childList') continue;
        const targetNode = rec.target?.nodeType === 1 ? rec.target : rec.target?.parentElement;
        if (targetNode?.closest?.('[data-aglg-root]')) continue;
        if (targetNode?.closest?.('[data-main-content-body="true"], [data-testid="conversation-view"], main') || (rec.addedNodes?.length || 0) > 2) {
          state.transitionLastMainMutAt = nowPerf;
          state.transitionQuietFrames = 0;
          break;
        }
      }
    }
    const inConvSwitchWindow = routeSwitched || isConvSwitching(nowPerf);
    const strictlyGenerating = inConvSwitchWindow ? isHostStrictlyGeneratingNow() : false;
    const needBubbleCheck = isPluginUiActive()
      && !isReducedMotion()
      && (state.settings.sendBubbleStyle || 'glass') !== 'off';
    if (nowPerf - lastCancelCheckPerf >= 120) {
      lastCancelCheckPerf = nowPerf;
      if (document.querySelector('[data-testid="input-cancel-button"], .agy-stop-button')) {
        smoothStream.lastGeneratingTs = nowPerf;
      }
    }
    const addedUserBubbles = [];
    let hasRemovedNodes = false;
    let hasAddedElements = false;
    let needFilePreviewSync = false;
    const responseMarkdownRecords = [];
    const agentResponseRecords = [];
    const isNonPluginNode = n => n?.nodeType === 1 && !n.hasAttribute?.('data-aglg-root') && !n.closest?.('[data-aglg-root]');
    const fastSkipBulk = (inConvSwitchWindow || isUiTransitioning(nowPerf))
      && records.length > 16;

    if (fastSkipBulk) {
      let sawAddedChild = false;
      const collectFirstSendBubbles = needBubbleCheck && isPendingNewConvSend(nowPerf);
      for (const rec of records) {
        if (rec.type !== 'childList') continue;
        if (rec.target?.nodeType === 1 && rec.target.closest?.('[data-aglg-root]')) continue;
        if (rec.target?.nodeType === 1 && rec.target.closest?.('[data-side-panel-body="true"]')) {
          needFilePreviewSync = true;
          continue;
        }
        for (const rn of rec.removedNodes || []) {
          if (rn.nodeType !== 1) continue;
          if (rn.matches?.('[data-side-panel-body="true"]')) {
            markSidePanelTransition(420);
            break;
          }
        }
        for (const node of rec.addedNodes || []) {
          if (node.nodeType !== 1 || node.hasAttribute?.('data-aglg-root') || node.closest?.('[data-aglg-root]')) continue;
          sawAddedChild = true;
          if (
            node.matches?.('[data-side-panel-body="true"]')
            || (node.childElementCount > 0 && node.querySelector?.('[data-side-panel-body="true"]'))
          ) {
            needFilePreviewSync = true;
            markSidePanelTransition(420);
          } else if (!needDialogSync && (node.matches?.('.agy-dialog, [role="dialog"]') || (node.childElementCount > 0 && node.querySelector?.('.agy-dialog, [role="dialog"]')))) {
            needDialogSync = true;
          }
          if (collectFirstSendBubbles) {
            if (node.matches?.('[data-testid="user-message-bubble"]')) {
              addedUserBubbles.push(node);
            } else if (node.querySelectorAll) {
              const innerBubbles = node.querySelectorAll('[data-testid="user-message-bubble"]');
              if (innerBubbles.length) {
                for (const bubble of innerBubbles) addedUserBubbles.push(bubble);
              }
            }
          }
        }
      }
      if (sawAddedChild && collectFirstSendBubbles && addedUserBubbles.length === 0) {
        const curBubbles = document.querySelectorAll('[data-testid="user-message-bubble"]');
        if (curBubbles.length === 1 && curBubbles[0].dataset.aglgBubbleAnimated !== '1') {
          addedUserBubbles.push(curBubbles[0]);
        }
      }
      if (sawAddedChild && isPluginUiActive()) {
        mountForkBannerTray();
      }
      needScheduleMount = true;
    } else {
      for (const rec of records) {
      if (rec.type === 'attributes') {
        if (rec.attributeName === 'class' && (isInsideResponseMarkdown(rec.target) || isInsideSidePanelBody(rec.target))) continue;
        if (rec.attributeName === 'data-status') {
          needOrbsSync = true;
        } else if (rec.attributeName === 'aria-expanded') {
          if (rec.target?.nodeType === 1 && (rec.target.dataset?.aglgTimelineRow || rec.target.closest?.('[data-aglg-timeline-row]'))) {
            needOrbsSync = true;
          }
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
      if (rec.target?.nodeType === 1 && rec.target.closest?.('[data-aglg-root]')) {
        continue;
      }

      const targetInsideAgent = isInsideAgentResponse(rec.target);
      if (rec.removedNodes?.length) {
        hasRemovedNodes = true;
        if (!targetInsideAgent) {
          const inSplit = rec.target?.matches?.('[data-testid="aux-pane-split"], .agy-sheet')
            || Boolean(rec.target?.closest?.('[data-testid="aux-pane-split"]'));
          for (const rn of rec.removedNodes) {
            if (rn.nodeType !== 1) continue;
            if (rn.matches?.('[data-side-panel-body="true"]') || (inSplit && rn.querySelector?.('[data-side-panel-body="true"]'))) {
              markSidePanelTransition(480);
              break;
            }
          }
        }
      }
      if (rec.target?.nodeType === 1 && rec.target.closest?.('[data-side-panel-body="true"]')) {
        needFilePreviewSync = true;
        continue;
      }

      let recordTouchesAgent = targetInsideAgent;
      let hasHostAddedInRec = false;
      let hasHostRemovedInRec = false;
      if (recordTouchesAgent && rec.removedNodes?.length) {
        for (const rn of rec.removedNodes) {
          if (isNonPluginNode(rn)) { hasHostRemovedInRec = true; break; }
        }
      }

      let pushedRecordForMarkdown = false;
      for (const node of rec.addedNodes || []) {
        if (node.nodeType !== 1 || node.hasAttribute?.('data-aglg-root') || node.closest?.('[data-aglg-root]')) continue;
        if (
          !targetInsideAgent
          && (
            node.matches?.('[data-side-panel-body="true"]')
            || (node.childElementCount > 0 && node.querySelector?.('[data-side-panel-body="true"]'))
          )
        ) {
          needFilePreviewSync = true;
          markSidePanelTransition(520);
          needScheduleMount = true;
          continue;
        }
        hasAddedElements = true;
        hasHostAddedInRec = true;
        if (!targetInsideAgent || !isHostStrictlyGeneratingNow()) {
          needScheduleMount = true;
        } else if (!state.lastStreamMountScheduleTs || (nowPerf - state.lastStreamMountScheduleTs) > 1200) {
          state.lastStreamMountScheduleTs = nowPerf;
          needScheduleMount = true;
        }

        if (!inConvSwitchWindow || strictlyGenerating) {
          if (!recordTouchesAgent && (node.matches?.(AGENT_RESPONSE_SELECTOR) || node.querySelector?.(AGENT_RESPONSE_SELECTOR))) {
            recordTouchesAgent = true;
          }
          if (!pushedRecordForMarkdown && (node.matches?.(RESPONSE_MD_SELECTOR) || node.querySelector?.(RESPONSE_MD_SELECTOR))) {
            responseMarkdownRecords.push(rec);
            pushedRecordForMarkdown = true;
          }
        }
        if (!targetInsideAgent && !needDialogSync && (node.matches?.('.agy-dialog, [role="dialog"]') || node.querySelector?.('.agy-dialog, [role="dialog"]'))) {
          needDialogSync = true;
        }
        if (!needOrbsSync) {
          if (inConvSwitchWindow && node.childElementCount > 4) {
            needOrbsSync = true;
          } else if (node.matches?.(ORB_WATCH_SELECTOR) || node.querySelector?.(ORB_WATCH_SELECTOR)) {
            needOrbsSync = true;
          }
        }
        if (!targetInsideAgent && !needFilePreviewSync && (node.matches?.('[data-testid="binary-file-no-preview"], [data-testid="artifact-no-preview"]') || node.querySelector?.('[data-testid="binary-file-no-preview"], [data-testid="artifact-no-preview"]'))) {
          needFilePreviewSync = true;
        }
        if (needBubbleCheck) {
          if (node.matches?.('[data-testid="user-message-bubble"]')) {
            addedUserBubbles.push(node);
          } else if (node.querySelectorAll) {
            const innerBubbles = node.querySelectorAll('[data-testid="user-message-bubble"]');
            if (innerBubbles.length) {
              for (const bubble of innerBubbles) addedUserBubbles.push(bubble);
            }
          }
        }
      }

      if (recordTouchesAgent && (hasHostAddedInRec || hasHostRemovedInRec)) {
        agentResponseRecords.push(rec);
      }
      if (!hasAddedElements && hasRemovedNodes && !targetInsideAgent) {
        needScheduleMount = true;
      }
    }
    }

    if (addedUserBubbles.length > 0) {
      const uniqueAddedBubbles = Array.from(new Set(addedUserBubbles));
      if (uniqueAddedBubbles.length > 2) {
        state.pendingNewConvSendUntil = 0;
        for (const bubble of uniqueAddedBubbles) {
          bubble.dataset.aglgBubbleAnimated = '1';
        }
      } else {
        const allBubbles = [...document.querySelectorAll('[data-testid="user-message-bubble"]')];
        if (allBubbles.length > 1) {
          state.pendingNewConvSendUntil = 0;
        }
        const minTailIdx = Math.max(0, allBubbles.length - uniqueAddedBubbles.length);
        const pendingFirstSend = isPendingNewConvSend(nowPerf);
        const recentSidebarConvNav = (nowPerf - (state.lastSidebarConvNavAt || 0)) < 1200;
        const isFirstMessageInNewConv = allBubbles.length === 1
          && uniqueAddedBubbles.length === 1
          && !recentSidebarConvNav
          && (pendingFirstSend || !document.querySelector('[data-testid="agent-response"]'));
        const canAnimate = isFirstMessageInNewConv || (
          !inConvSwitchWindow
          && !isUiTransitioning(nowPerf)
          && (nowPerf - state.convSettledAt) > 180
          && location.pathname === state.lastTrackedConvUrl
        );
        for (const candidate of uniqueAddedBubbles) {
          if (candidate.dataset.aglgBubbleAnimated === '1') continue;
          const idx = allBubbles.indexOf(candidate);
          if (canAnimate && idx >= minTailIdx && typeof animateNativeUserBubble === 'function') {
            if (isFirstMessageInNewConv) state.pendingNewConvSendUntil = 0;
            animateNativeUserBubble(candidate);
          } else {
            candidate.dataset.aglgBubbleAnimated = '1';
          }
        }
      }
    }
    if (responseMarkdownRecords.length > 0) handleResponseMarkdownMutations(responseMarkdownRecords);
    if (agentResponseRecords.length > 0) {
      handleAgentResponseMutations(agentResponseRecords);
      needOrbsSync = true;
    }
    if (needDialogSync) {
      if (typeof scheduleSettingsEnhancements === 'function') scheduleSettingsEnhancements();
      else mountSettingsEnhancements();
    }
    if (needOrbsSync) scheduleThinkingOrbs();
    if (needFilePreviewSync) {
      if (typeof scheduleSidePanelFilePreviews === 'function') scheduleSidePanelFilePreviews();
      else mountSidePanelFilePreviews();
    }
    if (needScheduleMount) scheduleMount();
  });
  let bodyObserved = false;
  const attachBodyObservers = () => {
    if (state.disposed || bodyObserved || !document.body) return;
    bodyObserved = true;
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-status', 'class', 'aria-expanded']
    });
    classObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  };
  cleanupFns.push(() => observer.disconnect());

  const classObserver = new MutationObserver(() => {
    if (state.settings.themeMode === 'auto') {
      document.documentElement.dataset.aglgColorMode = resolveColorMode();
      refreshAllOrbThemes();
    }
  });
  classObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  attachBodyObservers();
  if (!bodyObserved || !document.head) {
    const onDomReady = () => {
      if (state.disposed) return;
      attachBodyObservers();
      syncStyleTags();
      syncI18nState();
      if (isPluginUiActive() && state.settings.localizeHostUi) {
        globalThis.__aglgI18n?.rescan?.();
      }
      runMount();
    };
    document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
    cleanupFns.push(() => document.removeEventListener('DOMContentLoaded', onDomReady));
  }
  cleanupFns.push(() => classObserver.disconnect());

  const syncHiddenState = () => {
    if (state.disposed) return;
    if (document.hidden) document.documentElement.dataset.aglgHidden = '1';
    else delete document.documentElement.dataset.aglgHidden;
  };
  syncHiddenState();

  const onVisibilityHeartbeat = () => {
    syncHiddenState();
    if (document.hidden) {
      return;
    }
    if (!state.disposed) {
      state.lastHeartbeatTs = Date.now();
      state.missedHeartbeats = 0;
      void refreshActiveGitBranch(false);
      if (typeof mountThinkingOrbs === 'function') mountThinkingOrbs();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityHeartbeat);
  cleanupFns.push(() => document.removeEventListener('visibilitychange', onVisibilityHeartbeat));

  const onWindowFocusGit = () => {
    if (!document.hidden && !state.disposed) {
      void refreshActiveGitBranch(false);
    }
  };
  window.addEventListener('focus', onWindowFocusGit);
  cleanupFns.push(() => window.removeEventListener('focus', onWindowFocusGit));

  function mountWelcomeLogoMotion() {
    if (!isPluginUiActive()) return;
    const hasConversation = Boolean(document.querySelector('[data-testid="user-input-step"], [data-testid="agent-response"]'));
    if (hasConversation) {
      for (const prev of document.querySelectorAll('[data-aglg-welcome-logo]')) {
        delete prev.dataset.aglgWelcomeLogo;
      }
      return;
    }
    if (document.querySelector('[data-aglg-welcome-logo="1"]')?.isConnected) return;
    const mainBody = document.querySelector('[data-main-content-body="true"]') || document.querySelector('main');
    if (!mainBody) return;
    for (const svg of mainBody.querySelectorAll('svg')) {
      if (svg.closest('.bg-sidebar, [role="dialog"], .agy-dialog, .aglg-panel, .surface-composer, .surface-composer-card, button, a, [role="button"], [data-aglg-root]')) {
        continue;
      }
      const rect = svg.getBoundingClientRect();
      if (rect.width >= 28 && rect.width <= 110 && rect.height >= 28 && rect.height <= 110) {
        svg.dataset.aglgWelcomeLogo = '1';
        break;
      }
    }
  }

  const onMotionPointerDown = e => {
    if (state.disposed || !isPluginUiActive() || isReducedMotion()) return;
    const logo = e.target?.closest?.('[data-aglg-welcome-logo="1"]');
    if (logo && logo.isConnected && document.body) {
      const rect = logo.getBoundingClientRect();
      const size = Math.round(Math.max(rect.width, rect.height) * 1.15);
      const ring = document.createElement('span');
      ring.className = 'aglg-logo-ripple-ring';
      ring.style.width = `${size}px`;
      ring.style.height = `${size}px`;
      ring.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
      ring.style.top = `${Math.round(rect.top + rect.height / 2)}px`;
      document.body.append(ring);
      const removeRing = () => ring.remove();
      ring.addEventListener('animationend', removeRing, { once: true });
      setTimeout(removeRing, 700);
      return;
    }

    const hostSwitch = e.target?.closest?.('.agy-dialog button[role="switch"]');
    if (hostSwitch && hostSwitch.isConnected) {
      hostSwitch.dataset.aglgSwelling = '1';
      clearTimeout(hostSwitch.__aglgSwellTimer);
      hostSwitch.__aglgSwellTimer = setTimeout(() => {
        if (hostSwitch.isConnected) delete hostSwitch.dataset.aglgSwelling;
      }, 220);
    }
  };
  document.addEventListener('pointerdown', onMotionPointerDown, { passive: true });
  cleanupFns.push(() => document.removeEventListener('pointerdown', onMotionPointerDown));

  const SPECULAR_GLASS_SELECTOR = '.surface-composer-card, [role="menu"]:not(.aglg-file-menu), [role="listbox"]:not(.aglg-dropdown-menu), .aglg-popover, [data-testid="user-message-bubble"], .aglg-panel, .agy-dialog, [role="dialog"]:not(.aglg-panel):not(.aglg-popover):not(.aglg-gallery-overlay), [role="alertdialog"]:not(.aglg-panel):not(.aglg-popover):not(.aglg-gallery-overlay)';
  let pointerRafId = 0;
  let pendingPointerX = 0;
  let pendingPointerY = 0;
  let pendingPointerTarget = null;
  let cachedSpecularSurf = null;
  let cachedSpecularRect = null;
  let cachedSpecularTs = 0;

  const flushGlassPointer = () => {
    pointerRafId = 0;
    if (
      state.disposed
      || isSidePanelTransitioning()
      || (typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling())
    ) {
      return;
    }
    const target = pendingPointerTarget;
    pendingPointerTarget = null;
    const now = performance.now();

    const docData = document.documentElement.dataset;
    if (docData.aglgGlass === 'on' && !docData.aglgCartoon && docData.aglgUiStyle !== 'flat' && docData.aglgSpecular === 'on') {
      const surf = target?.closest?.(SPECULAR_GLASS_SELECTOR);
      if (surf && surf.isConnected) {
        if (surf !== cachedSpecularSurf || !cachedSpecularRect || (now - cachedSpecularTs) > 220) {
          cachedSpecularSurf = surf;
          cachedSpecularRect = surf.getBoundingClientRect();
          cachedSpecularTs = now;
        }
        surf.style.setProperty('--aglg-mx', `${Math.round(pendingPointerX - cachedSpecularRect.left)}px`);
        surf.style.setProperty('--aglg-my', `${Math.round(pendingPointerY - cachedSpecularRect.top)}px`);
      }
    }
  };

  const onGlassPointerMove = e => {
    if (
      state.disposed
      || document.hidden
      || isSidePanelTransitioning()
      || (typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling())
    ) {
      return;
    }
    const target = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (!target) return;
    const docData = document.documentElement.dataset;
    const wantSpecular = docData.aglgGlass === 'on' && !docData.aglgCartoon && docData.aglgUiStyle !== 'flat' && docData.aglgSpecular === 'on';
    if (!wantSpecular) return;
    pendingPointerX = e.clientX;
    pendingPointerY = e.clientY;
    pendingPointerTarget = target;
    if (!pointerRafId) {
      pointerRafId = requestAnimationFrame(flushGlassPointer);
    }
  };
  document.addEventListener('pointermove', onGlassPointerMove, { passive: true });
  cleanupFns.push(() => {
    document.removeEventListener('pointermove', onGlassPointerMove);
    if (pointerRafId) {
      cancelAnimationFrame(pointerRafId);
      pointerRafId = 0;
    }
  });

  window.addEventListener('pointerover', guardSidebarOverlayScrollbarEvent, { capture: true, passive: true });
  window.addEventListener('scroll', guardSidebarOverlayScrollbarEvent, { capture: true, passive: true });
  cleanupFns.push(() => {
    window.removeEventListener('pointerover', guardSidebarOverlayScrollbarEvent, { capture: true });
    window.removeEventListener('scroll', guardSidebarOverlayScrollbarEvent, { capture: true });
  });

  const pollTimer = setInterval(() => {
    if (state.disposed || document.hidden) return;
    const now = Date.now();
    if (!state.heartbeatProbing && (now - state.lastHeartbeatTs >= 9000)) {
      state.heartbeatProbing = true;
      void callHost('health.ping', {}, 3500)
        .then(() => {
          state.lastHeartbeatTs = Date.now();
          state.missedHeartbeats = 0;
        })
        .catch(() => {
          state.missedHeartbeats += 1;
          if (state.missedHeartbeats >= 2 && !state.disposed) {
            globalThis.__aglgDispose?.();
          }
        })
        .finally(() => {
          state.heartbeatProbing = false;
        });
    }
    if (!isPluginUiActive()) return;
    if ((typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling()) || isSidePanelTransitioning()) return;
    const activeGroup = document.querySelector('[data-aglg-root="composer"]');
    const convId = activeGroup?.dataset?.convId || '';
    const liveExec = readLiveExecutionStatus(convId);
    const key = liveExec?.convId || convId || '__latest__';
    const prevRunning = Boolean(state.lastRunningByConv.get(key));
    const isRunning = Boolean(liveExec?.running);
    if (isRunning !== prevRunning) {
      setBoundedMapEntry(state.lastRunningByConv, key, isRunning, 64);
    }
    const turnJustFinished = prevRunning && !isRunning;
    if (turnJustFinished) {
      void refreshActiveTelemetry(true);
      void refreshActiveGitBranch(true);
      if (state.dashboardOpen && typeof loadDashboardData === 'function') {
        void loadDashboardData({ silent: true });
      }
    } else if (now - state.lastTelemetryFetchMs >= (isRunning ? 2000 : 6000)) {
      void refreshActiveTelemetry(false);
    }
    if (
      state.dashboardOpen
      && !turnJustFinished
      && typeof loadDashboardData === 'function'
      && now - (state.lastDashboardFetchMs || 0) >= (isRunning ? 6000 : 15_000)
    ) {
      void loadDashboardData({ silent: true });
    }
    if (now - state.lastGitFetchMs >= 10_000) {
      void refreshActiveGitBranch(false);
    }
    if (!state.receivedRunningProjectsPush || now - state.lastRunningProjectsFetchMs >= 30_000) {
      void refreshRunningProjects();
    }
    if (typeof maybeTriggerPeriodicPluginUpdateCheck === 'function') {
      maybeTriggerPeriodicPluginUpdateCheck();
    }
    if (typeof updateOrbScheduler === 'function' && !document.hidden) {
      updateOrbScheduler();
    }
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
    if (exitSnapshotRaf) {
      cancelAnimationFrame(exitSnapshotRaf);
      exitSnapshotRaf = 0;
    }
    if (orbsSyncRaf) {
      cancelAnimationFrame(orbsSyncRaf);
      orbsSyncRaf = 0;
    }
    if (branchSwitchRaf) {
      cancelAnimationFrame(branchSwitchRaf);
      branchSwitchRaf = 0;
    }
    teardownMountedUi();
    if (typeof stopAllGitCommitPolls === 'function') stopAllGitCommitPolls();
    if (typeof stopAllCompactPolls === 'function') stopAllCompactPolls();
    if (typeof clearDailyPluginUpdateTimer === 'function') clearDailyPluginUpdateTimer();
    if (typeof disposeHostQuotaSubscription === 'function') disposeHostQuotaSubscription();
    orbIo?.disconnect?.();
    orbInstances.clear();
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
    state.pendingSettingKeys.clear();
    document.getElementById(STYLE_ID)?.remove();
    document.getElementById(WIDGET_STYLE_ID)?.remove();
    for (const node of document.querySelectorAll('[data-aglg-root]')) node.remove();
    delete globalThis.__aglgApplyCss;
    delete globalThis.__aglgApplySettings;
    delete globalThis.__aglgApplyRunningProjects;
    delete globalThis.__aglgApplyUpdateStatus;
    delete globalThis.__aglgApplyDrafts;
    delete globalThis.__aglgReloadDrafts;
    delete globalThis.__aglgResolve;
    delete globalThis.__aglgHeartbeat;
    delete globalThis.__aglgDispose;
  };

