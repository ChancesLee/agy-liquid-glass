  // ---------------------------------------------------------------------------
  // Native Settings Modal Enhancements (Scope Switcher + Sticky Search Topbar)
  // ---------------------------------------------------------------------------
  let settingsSearchQuery = '';
  let settingsMountRafId = 0;
  var settingsActiveAnims;
  var settingsSyncQueued;
  var settingsFallbackRafs;
  const settingsDlgClickCleanups = new Set();

  function getSettingsActiveAnims() {
    if (!settingsActiveAnims) settingsActiveAnims = new WeakMap();
    return settingsActiveAnims;
  }

  function getSettingsSyncQueued() {
    if (!settingsSyncQueued) settingsSyncQueued = new WeakSet();
    return settingsSyncQueued;
  }

  function getSettingsFallbackRafs() {
    if (!settingsFallbackRafs) settingsFallbackRafs = new WeakMap();
    return settingsFallbackRafs;
  }

  function prefersSettingsReducedMotion() {
    return Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  }

  function cancelSettingsAnim(node) {
    if (!node) return;
    const anims = getSettingsActiveAnims();
    const prev = anims.get(node);
    if (prev) {
      anims.delete(node);
      try { prev.cancel(); } catch {}
    }
    if (node.style) {
      node.style.willChange = '';
      node.style.transformOrigin = '';
    }
  }

  function playSettingsPageEnter(node) {
    if (!node || prefersSettingsReducedMotion() || typeof node.animate !== 'function') return;
    const anims = getSettingsActiveAnims();
    cancelSettingsAnim(node);
    node.style.willChange = 'transform, opacity';
    node.style.transformOrigin = '50% 60px';
    const anim = node.animate([
      { opacity: 0, transform: 'translate3d(0, 12px, 0) scale(0.988)', offset: 0 },
      { opacity: 1, offset: 0.45 },
      { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)', offset: 1 }
    ], {
      duration: 260,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'none'
    });
    const clear = () => {
      if (anims.get(node) === anim) {
        anims.delete(node);
        node.style.willChange = '';
        node.style.transformOrigin = '';
      }
    };
    anim.onfinish = clear;
    anim.oncancel = clear;
    anims.set(node, anim);

    const staggerTargets = [];
    const cards = node.querySelectorAll('.agy-card');
    if (cards.length > 0) {
      for (let i = 0; i < Math.min(cards.length, 6); i++) staggerTargets.push(cards[i]);
    } else {
      const blocks = node.querySelectorAll('.max-w-2xl .space-y-6 > div');
      for (let i = 0; i < Math.min(blocks.length, 6); i++) staggerTargets.push(blocks[i]);
    }
    staggerTargets.forEach((cardEl, idx) => {
      cancelSettingsAnim(cardEl);
      const cardAnim = cardEl.animate([
        { opacity: 0, transform: 'translate3d(0, 8px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' }
      ], {
        duration: 240,
        delay: idx * 28,
        easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
        fill: 'backwards'
      });
      const clearCard = () => {
        if (anims.get(cardEl) === cardAnim) anims.delete(cardEl);
      };
      cardAnim.onfinish = clearCard;
      cardAnim.oncancel = clearCard;
      anims.set(cardEl, cardAnim);
    });
  }

  function playSettingsTitleEnter(titleEl) {
    if (!titleEl || prefersSettingsReducedMotion() || typeof titleEl.animate !== 'function') return;
    const anims = getSettingsActiveAnims();
    cancelSettingsAnim(titleEl);
    titleEl.style.willChange = 'transform, opacity';
    const anim = titleEl.animate([
      { opacity: 0, transform: 'translate3d(0, 5px, 0)' },
      { opacity: 1, transform: 'translate3d(0, 0, 0)' }
    ], {
      duration: 220,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'none'
    });
    const clear = () => {
      if (anims.get(titleEl) === anim) {
        anims.delete(titleEl);
        titleEl.style.willChange = '';
      }
    };
    anim.onfinish = clear;
    anim.oncancel = clear;
    anims.set(titleEl, anim);
  }

  function cleanupSettingsEnhancements() {
    if (settingsMountRafId) {
      cancelAnimationFrame(settingsMountRafId);
      settingsMountRafId = 0;
    }
    for (const fn of settingsDlgClickCleanups) {
      try { fn(); } catch {}
    }
    settingsDlgClickCleanups.clear();
    settingsSearchQuery = '';
    for (const sel of [
      '[data-aglg-root="settings-scope"]',
      '[data-aglg-root="settings-topbar"]',
      '[data-aglg-root="settings-search-jumps"]'
    ]) {
      for (const node of document.querySelectorAll(sel)) {
        cancelSettingsAnim(node);
        node.remove();
      }
    }
    for (const elNode of document.querySelectorAll('.agy-dialog [data-testid="settings-main-scroller"] > .grow.w-full > *, .agy-dialog .max-w-2xl .agy-card, .agy-dialog .max-w-2xl .space-y-6 > div, .aglg-settings-bar-title')) {
      cancelSettingsAnim(elNode);
    }
    for (const elNode of document.querySelectorAll('.aglg-settings-scroll-host')) {
      elNode.classList.remove('aglg-settings-scroll-host');
    }
    for (const scroller of document.querySelectorAll('[data-aglg-scrolled]')) {
      delete scroller.dataset.aglgScrolled;
    }
    for (const dlg of document.querySelectorAll('[data-aglg-scope], [data-aglg-has-topbar], [data-aglg-native-search], [data-aglg-active-page-key]')) {
      if (settingsFallbackRafs?.has(dlg)) {
        cancelAnimationFrame(settingsFallbackRafs.get(dlg));
        settingsFallbackRafs.delete(dlg);
      }
      delete dlg.dataset.aglgScope;
      delete dlg.dataset.aglgHasTopbar;
      delete dlg.dataset.aglgNativeSearch;
      delete dlg.dataset.aglgActivePageKey;
    }
    for (const node of document.querySelectorAll('[data-aglg-settings-scope]')) {
      delete node.dataset.aglgSettingsScope;
    }
    for (const node of document.querySelectorAll('[data-aglg-search-miss]')) {
      delete node.dataset.aglgSearchMiss;
    }
    for (const node of document.querySelectorAll('[data-aglg-has-action]')) {
      delete node.dataset.aglgHasAction;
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

    const tabs = Array.from(dlg.querySelectorAll('.max-w-2xl'));
    const activeTab = tabs.find(t => t.offsetParent !== null)
      || tabs.find(t => t.getBoundingClientRect().width > 0)
      || tabs[0];
    const titleEl = dlg.querySelector('[data-aglg-settings-bar-title]');
    const h2El = activeTab?.querySelector('h2');
    let activeH2Text = '';
    if (h2El) {
      const hasActionBtn = Boolean(h2El.querySelector('button, [role="button"]'));
      if (hasActionBtn) {
        h2El.dataset.aglgHasAction = '1';
        const clone = h2El.cloneNode(true);
        for (const btn of clone.querySelectorAll('button, [role="button"]')) btn.remove();
        activeH2Text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
      } else {
        delete h2El.dataset.aglgHasAction;
        activeH2Text = (h2El.textContent || '').replace(/\s+/g, ' ').trim();
      }
    }

    for (const node of dlg.querySelectorAll('[data-aglg-search-miss]')) {
      delete node.dataset.aglgSearchMiss;
    }

    if (titleEl && activeH2Text) {
      titleEl.textContent = activeH2Text;
    }

    const activeSidebarBtn = dlg.querySelector(
      '.bg-sidebar :is(button, a)[aria-current="page"], .bg-sidebar :is(button, a)[data-active="true"], .bg-sidebar :is(button, a).bg-background, .bg-sidebar :is(button, a).bg-sidebar-accent, .bg-sidebar :is(button, a).bg-sidebar-secondary'
    );
    const activeSidebarId = activeSidebarBtn
      ? (activeSidebarBtn.getAttribute('data-testid') || (activeSidebarBtn.textContent || '').replace(/\s+/g, ' ').trim())
      : '';
    const pageKey = activeH2Text || activeSidebarId ? `${activeH2Text}::${activeSidebarId}` : '';
    const activeContainer = activeTab?.closest('[data-testid="settings-main-scroller"] > .grow.w-full > *') || activeTab || null;
    const prevPageKey = dlg.dataset.aglgActivePageKey || '';

    if (prevPageKey && pageKey && prevPageKey !== pageKey) {
      playSettingsTitleEnter(titleEl);
      playSettingsPageEnter(activeContainer);
    }
    if (pageKey) dlg.dataset.aglgActivePageKey = pageKey;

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
      const rawSections = Array.from(activeTab.querySelectorAll('.space-y-6 > div, .flex.flex-col.gap-8 > div, .flex.flex-col.gap-8 > .space-y-2'));
      const sections = rawSections.filter(el => !rawSections.some(other => other !== el && other.contains(el)));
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

  function syncScopeButtons(dlg, { animateSwell = false } = {}) {
    const scope = dlg.dataset.aglgScope || 'global';
    const bar = dlg.querySelector('[data-aglg-root="settings-scope"]');
    if (!bar) return;
    for (const btn of bar.querySelectorAll('[data-aglg-scope-opt]')) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-aglg-scope-opt') === scope ? 'true' : 'false');
    }
    const seg = bar.querySelector('.aglg-theme-segmented');
    if (seg && typeof syncSlidingPill === 'function') {
      syncSlidingPill(seg, { animateSwell });
    }
  }

  function syncSettingsMicrotask(dlg) {
    if (!dlg || !dlg.isConnected) return;
    const queued = getSettingsSyncQueued();
    if (queued.has(dlg)) return;
    queued.add(dlg);
    queueMicrotask(() => {
      queued.delete(dlg);
      if (!state.disposed && dlg.isConnected) {
        applySettingsSearchFilter(dlg, settingsSearchQuery);
      }
    });
  }

  function scheduleSettingsSync(dlg) {
    if (!dlg || !dlg.isConnected) return;
    syncSettingsMicrotask(dlg);
    const rafs = getSettingsFallbackRafs();
    const prevRaf = rafs.get(dlg);
    if (prevRaf) cancelAnimationFrame(prevRaf);
    const rafId = requestAnimationFrame(() => {
      rafs.delete(dlg);
      if (!state.disposed && dlg.isConnected) {
        applySettingsSearchFilter(dlg, settingsSearchQuery);
      }
    });
    rafs.set(dlg, rafId);
  }

  function scheduleSettingsEnhancements() {
    if (state.disposed || settingsMountRafId) return;
    settingsMountRafId = requestAnimationFrame(() => {
      settingsMountRafId = 0;
      if (!state.disposed) mountSettingsEnhancements();
    });
  }

  function mountSettingsEnhancements() {
    if (!isPluginUiActive() || !state.settings.layoutRefinementEnabled) {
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
        const activeBtn = leftScroll.querySelector('button[aria-current], button[data-active="true"], button[class*="bg-background"], button[class*="bg-sidebar-accent"], button[class*="bg-sidebar-secondary"]');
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
                  syncScopeButtons(dlg, { animateSwell: true });
                  if (opt.id !== 'all') {
                    const visibleBtns = Array.from(leftScroll.querySelectorAll(`[data-aglg-settings-scope="${opt.id}"] button, [data-aglg-settings-scope="${opt.id}"] a`));
                    const hasActiveVisible = visibleBtns.some(b =>
                      b.getAttribute('aria-current') === 'page'
                      || b.getAttribute('data-active') === 'true'
                      || /\bbg-background\b|\bbg-sidebar-accent\b|\bbg-sidebar-secondary\b/.test(String(b.className || ''))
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
        const scopeSeg = scopeBar.querySelector('.aglg-theme-segmented');
        if (scopeSeg && typeof syncSlidingPill === 'function') {
          requestAnimationFrame(() => {
            if (scopeSeg.isConnected) syncSlidingPill(scopeSeg, { animateSwell: false });
          });
        }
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
        const debouncedFilter = debounce(val => applySettingsSearchFilter(dlg, val), 120);
        const searchInput = el('input', {
          type: 'search',
          className: 'aglg-settings-search',
          placeholder: '筛选设置项…',
          'aria-label': '筛选设置项',
          value: settingsSearchQuery,
          onInput: e => debouncedFilter(e.target.value),
          onKeydown: e => {
            if (e.key === 'Escape' && e.target.value) {
              e.stopPropagation();
              debouncedFilter.cancel();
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
            debouncedFilter.cancel();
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
      const observedChildren = new WeakSet();
      const observeChildStyle = child => {
        if (child?.nodeType === 1 && !observedChildren.has(child)) {
          observedChildren.add(child);
          pageObserver.observe(child, { attributes: true, attributeFilter: ['style'] });
        }
      };
      const pageObserver = new MutationObserver(mutations => {
        for (const m of mutations) {
          if (m.type === 'childList') {
            for (const added of m.addedNodes) {
              observeChildStyle(added);
            }
          }
        }
        syncSettingsMicrotask(dlg);
      });

      const growHost = dlg.querySelector('[data-testid="settings-main-scroller"] > .grow.w-full');
      const mainScroller = dlg.querySelector('[data-testid="settings-main-scroller"]');
      const syncScrollMask = () => {
        if (!mainScroller || !mainScroller.isConnected) return;
        if (mainScroller.scrollTop > 4) mainScroller.dataset.aglgScrolled = '1';
        else delete mainScroller.dataset.aglgScrolled;
      };
      if (mainScroller) {
        mainScroller.addEventListener('scroll', syncScrollMask, { passive: true });
        syncScrollMask();
      }
      if (growHost) {
        pageObserver.observe(growHost, { childList: true });
        for (const child of Array.from(growHost.children)) {
          observeChildStyle(child);
        }
      }
      if (leftSide) {
        pageObserver.observe(leftSide, {
          attributes: true,
          subtree: true,
          attributeFilter: ['class', 'aria-current', 'data-active']
        });
      }

      const onDlgClick = e => {
        if (e.target?.closest?.('.bg-sidebar button, .bg-sidebar a') && !e.target?.closest?.('[data-aglg-root]')) {
          scheduleSettingsSync(dlg);
        }
      };
      dlg.addEventListener('click', onDlgClick);
      settingsDlgClickCleanups.add(() => {
        pageObserver.disconnect();
        if (mainScroller) {
          mainScroller.removeEventListener('scroll', syncScrollMask);
          delete mainScroller.dataset.aglgScrolled;
        }
        const rafs = getSettingsFallbackRafs();
        const rafId = rafs.get(dlg);
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafs.delete(dlg);
        }
        dlg.removeEventListener('click', onDlgClick);
        delete dlg.dataset.aglgBoundClick;
      });
    }
  }

