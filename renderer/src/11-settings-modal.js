  // ---------------------------------------------------------------------------
  // Native Settings Modal Enhancements (Scope Switcher + Sticky Search Topbar)
  // ---------------------------------------------------------------------------
  let settingsSearchQuery = '';
  let settingsSyncTimer = null;
  const settingsDlgClickCleanups = new Set();

  function cleanupSettingsEnhancements() {
    if (settingsSyncTimer !== null) {
      clearTimeout(settingsSyncTimer);
      settingsSyncTimer = null;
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

    const tabs = Array.from(dlg.querySelectorAll('.max-w-2xl'));
    const activeTab = tabs.find(t => t.offsetParent !== null || t.getBoundingClientRect().width > 0) || tabs[0];
    const titleEl = dlg.querySelector('[data-aglg-settings-bar-title]');
    const activeH2Text = (activeTab?.querySelector('h2')?.textContent || '').trim();

    for (const node of dlg.querySelectorAll('[data-aglg-search-miss]')) {
      delete node.dataset.aglgSearchMiss;
    }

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
      const onDlgClick = e => {
        if (e.target?.closest?.('.bg-sidebar button, .bg-sidebar a') && !e.target?.closest?.('[data-aglg-root]')) {
          scheduleSettingsSync(dlg);
        }
      };
      dlg.addEventListener('click', onDlgClick);
      settingsDlgClickCleanups.add(() => {
        dlg.removeEventListener('click', onDlgClick);
        delete dlg.dataset.aglgBoundClick;
      });
    }
  }

