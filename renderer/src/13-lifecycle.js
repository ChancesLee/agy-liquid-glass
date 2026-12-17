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
      || state.activeSendFlight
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
    delete document.documentElement.dataset.aglgTransitioning;
  });

  function isUiTransitioning(now = performance.now()) {
    return now < Math.max(state.sidePanelBusyUntil || 0, state.uiTransitionUntil || 0);
  }

  function isSidePanelTransitioning(now = performance.now()) {
    return isUiTransitioning(now);
  }

  function markUiTransition(ms = 380) {
    const now = performance.now();
    const until = now + ms;
    if (until > (state.uiTransitionUntil || 0)) {
      state.uiTransitionUntil = until;
    }
    if (!state.disposed && document.documentElement.dataset.aglgTransitioning !== '1') {
      document.documentElement.dataset.aglgTransitioning = '1';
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
        markUiTransition(Math.max(80, Math.ceil(Math.max(state.sidePanelBusyUntil || 0, state.uiTransitionUntil || 0) - performance.now())));
        return;
      }
      delete document.documentElement.dataset.aglgTransitioning;
      globalThis.__aglgI18n?.kickDeferred?.();
      scheduleMount();
    }, waitMs);
  }

  function markSidePanelTransition(ms = 420) {
    const until = performance.now() + ms;
    if (until > (state.sidePanelBusyUntil || 0)) {
      state.sidePanelBusyUntil = until;
    }
    markUiTransition(ms);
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
      || state.activeSendFlight
      || isUiTransitioning()
    ) {
      if (state.activeSendFlight) state.deferredMountAfterFlight = true;
      scheduleMount();
      return;
    }
    state.deferredMountAfterFlight = false;
    syncPaneSurfaceAttrs();
    mountForkBannerTray();
    mountComposerCapsules();
    mountGitBranchBar();
    if (typeof mountDraftTrays === 'function') mountDraftTrays();
    mountSidebarEntry();
    mountSmoothScroller();

    const activeGroup = document.querySelector('[data-aglg-root="composer"]');
    const convId = activeGroup?.dataset?.convId || '';
    const curPath = location.pathname;
    if (convId !== state.lastObservedConvId || curPath !== state.lastTrackedConvUrl) {
      state.convSettledAt = performance.now();
      state.lastTrackedConvUrl = curPath;
      state.trackedQueuedItems = [];
      state.lastInteractedQueueCard = null;
      void refreshActiveGitBranch(true);
    }
    const mainBody = document.querySelector('[data-main-content-body="true"]');
    const stepCount = mainBody
      ? mainBody.childElementCount + mainBody.querySelectorAll('[data-testid="agent-response"], [data-testid="user-message-bubble"]').length
      : -1;
    if (convId !== state.lastObservedConvId || stepCount !== state.lastObservedStepCount) {
      state.lastObservedConvId = convId;
      state.lastObservedStepCount = stepCount;
      scheduleTelemetryRefresh(1100);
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
        scanVisibleQueueCards();
        refreshTrackedQueuedItemRects();
        refreshActiveResponseExitSnapshots();
      }
    ]);
  }

  function scheduleMount() {
    if (state.disposed || state.mountTimer !== null) return;
    const nowPerf = performance.now();
    const isSideBusy = isSidePanelTransitioning(nowPerf);
    const isBusyMotion = Boolean(state.activeSendFlight)
      || isSideBusy
      || (typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling());
    const delayMs = isSideBusy
      ? Math.max(140, Math.min(600, Math.ceil((state.sidePanelBusyUntil - nowPerf) + 30)))
      : (isBusyMotion ? 320 : 250);
    state.mountTimer = setTimeout(runMount, delayMs);
  }

  function captureSendActionFromEventTarget(target, { isPointerDown = false } = {}) {
    if (!target || !isPluginUiActive() || isReducedMotion()) return;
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
      const targetEl = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
      if (isPluginUiActive() && targetEl && !targetEl.closest?.('[data-aglg-root]')) {
        if (targetEl.closest?.('div.bg-sidebar :is([data-testid="conversation-row-history"], .agy-sidebar-row, [data-testid="new-conversation-button"], a[href*="/c/"])')) {
          markUiTransition(380);
        } else if (targetEl.closest?.('[data-testid="aux-pane-split"] [data-tab-id], [data-testid="user-message-document-chip"], a[href^="file:"], [data-file-path], [data-path]')) {
          markSidePanelTransition(420);
        }
      }
      captureSendActionFromEventTarget(e.target, { isPointerDown: true });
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
    if (e.key === 'Escape') {
      if (state.activeFileMenu) closeFileMenu();
      else if (state.activeDropdown) closeDropdown();
      else if (state.activePopover) closePopover();
      else if (state.activeFallbackDrawer) closeFallbackDrawer();
      else if (state.dashboardOpen) closeDashboard();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      if (!isPluginUiActive()) return;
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

  let resizeRaf = 0;
  const runResize = () => {
    resizeRaf = 0;
    if (state.disposed) return;
    closeFileMenu(true);
    closeDropdown(true);
    if (state.activePopover) positionPopover(state.activePopover.el, state.activePopover.anchorEl);
    if (state.dashboardOpen) syncSidebarOffset();
    refreshTrackedQueuedItemRects();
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

  function clearStaleFlyingAttrs() {
    if (typeof clearSendHoldLayer === 'function') clearSendHoldLayer();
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

  let lastCancelCheckPerf = 0;
  let hadFlyingState = false;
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

  const observer = new MutationObserver(records => {
    if (state.disposed) return;
    const routeSwitched = syncSmoothStreamConvRoute();
    if (routeSwitched && isPluginUiActive()) {
      markUiTransition(380);
      syncPaneSurfaceAttrs();
      mountForkBannerTray();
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
    const inConvSwitchWindow = routeSwitched || (nowPerf - smoothStream.convSwitchedAt) <= 700;
    const strictlyGenerating = inConvSwitchWindow ? isHostStrictlyGeneratingNow() : false;
    const needBubbleCheck = !inConvSwitchWindow && (
      state.pendingSends.length > 0
      || state.trackedQueuedItems.length > 0
      || Boolean(state.lastInteractedQueueCard)
      || (nowPerf - smoothStream.lastGeneratingTs) < 12_000
      || (nowPerf - state.lastQueueActionTs) < 12_000
    );
    if (nowPerf - lastCancelCheckPerf >= 120) {
      lastCancelCheckPerf = nowPerf;
      if (document.querySelector('[data-testid="input-cancel-button"], .agy-stop-button')) {
        smoothStream.lastGeneratingTs = nowPerf;
      }
    }
    if (state.pendingSends.length) {
      state.pendingSends = state.pendingSends.filter(p => p && nowPerf < p.expiresAt);
    }
    const hasFlyingNow = state.pendingSends.length > 0 || Boolean(state.activeSendFlight);
    if (hasFlyingNow) {
      hadFlyingState = true;
    } else if (hadFlyingState) {
      hadFlyingState = false;
      clearStaleFlyingAttrs();
    }
    const checkComposerPending = state.pendingSends.some(p => p.sourceKind === 'composer');
    const addedUserBubbles = [];
    const addedNonBubbleNodes = [];
    let hasRemovedNodes = false;
    let hasAddedElements = false;
    let needFilePreviewSync = false;
    const responseMarkdownRecords = [];
    const agentResponseRecords = [];
    const isNonPluginNode = n => n?.nodeType === 1 && !n.hasAttribute?.('data-aglg-root') && !n.closest?.('[data-aglg-root]');
    const fastSkipBulk = (inConvSwitchWindow || isUiTransitioning(nowPerf))
      && !hasFlyingNow
      && state.trackedQueuedItems.length === 0
      && records.length > 16;

    if (fastSkipBulk) {
      let sawAddedChild = false;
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
          if (!matchedBubble && checkComposerPending) {
            addedNonBubbleNodes.push(node);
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

    if ((hasAddedElements || hasRemovedNodes) && state.activeSendFlight) {
      if (hasAddedElements) state.activeSendFlight.syncExternalFooters?.();
      state.activeSendFlight.markLayoutDirty?.();
    }

    if ((hasRemovedNodes || addedUserBubbles.length > 0) && state.trackedQueuedItems.length > 0) {
      refreshTrackedQueuedItemRects();
    }

    if (addedUserBubbles.length > 0 && addedUserBubbles.length <= 2) {
      const allBubbles = document.querySelectorAll('[data-testid="user-message-bubble"]');
      const lastGlobalBubble = allBubbles[allBubbles.length - 1];
      for (const candidate of addedUserBubbles) {
        if (candidate.dataset.aglgFlown === '1') continue;
        const directPending = matchPendingForBubble(candidate, candidate === lastGlobalBubble);
        let pending = directPending
          || matchTrackedQueueItemForBubble(candidate)
          || matchInteractedQueueCardForBubble(candidate);
        if (
          !pending
          && addedUserBubbles.length === 1
          && candidate === lastGlobalBubble
          && isPluginUiActive()
          && !isReducedMotion()
          && (nowPerf - state.convSettledAt) > 1200
          && location.pathname === state.lastTrackedConvUrl
          && ((nowPerf - smoothStream.lastGeneratingTs) < 12_000 || (nowPerf - state.lastQueueActionTs) < 12_000)
        ) {
          pending = buildSyntheticQueueOriginPending(candidate);
        }
        if (pending) {
          const bSnippet = normalizeFlightText(candidate.textContent || '');
          const bHasAtt = Boolean(candidate.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
          if (
            (!directPending || pending.sourceKind === 'queue-card')
            && isRecentlyFlownForText(bSnippet || pending.textSnippet, bHasAtt || pending.hasAttachment, pending.sourceCardEl)
          ) {
            clearConsumedQueueTracking(pending, candidate);
            continue;
          }
          candidate.dataset.aglgFlown = '1';
          recordSentFlightFingerprint(pending, candidate);
          clearConsumedQueueTracking(pending, candidate);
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
      || state.activeSendFlight
      || isSidePanelTransitioning()
      || (typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling())
    ) {
      return;
    }
    const target = pendingPointerTarget;
    pendingPointerTarget = null;
    const now = performance.now();

    const docData = document.documentElement.dataset;
    if (docData.aglgGlass === 'on' && docData.aglgUiStyle !== 'flat' && docData.aglgSpecular === 'on') {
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
      || state.activeSendFlight
      || isSidePanelTransitioning()
      || (typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling())
    ) {
      return;
    }
    const target = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (!target) return;
    const docData = document.documentElement.dataset;
    const wantSpecular = docData.aglgGlass === 'on' && docData.aglgUiStyle !== 'flat' && docData.aglgSpecular === 'on';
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
    if ((typeof isUserActivelyScrolling === 'function' && isUserActivelyScrolling()) || state.activeSendFlight || isSidePanelTransitioning()) return;
    if (isHostGeneratingNow() || state.trackedQueuedItems.length > 0) {
      scanVisibleQueueCards();
      if (state.trackedQueuedItems.length > 0) refreshTrackedQueuedItemRects();
    }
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
      if (!state.liveQuota.loading && now - (state.liveQuota.fetchedAt || 0) >= 15_000 && typeof fetchLiveQuota === 'function') {
        void fetchLiveQuota(false);
      }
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
    if (
      state.dashboardOpen
      && state.activeTab === 'quota'
      && !state.liveQuota.loading
      && (!state.liveQuota.fetchedAt || now - state.liveQuota.fetchedAt >= 30_000)
      && typeof fetchLiveQuota === 'function'
    ) {
      void fetchLiveQuota(false);
    }
    if (now - state.lastGitFetchMs >= 10_000) {
      void refreshActiveGitBranch(false);
    }
    if (
      activeGroup
      && !state.liveQuota.loading
      && (!state.liveQuota.fetchedAt || now - state.liveQuota.fetchedAt >= 60_000)
      && typeof fetchLiveQuota === 'function'
    ) {
      void fetchLiveQuota(false);
    }
    if (!state.receivedRunningProjectsPush || now - state.lastRunningProjectsFetchMs >= 30_000) {
      void refreshRunningProjects();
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
    delete globalThis.__aglgResolve;
    delete globalThis.__aglgHeartbeat;
    delete globalThis.__aglgDispose;
  };

