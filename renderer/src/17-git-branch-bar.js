  // ---------------------------------------------------------------------------
  // Git Branch Status & Switcher Bar for Existing Conversations
  // ---------------------------------------------------------------------------
  function buildGitBranchSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '13', height: '13', class: 'aglg-branch-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('circle', { cx: '4.5', cy: '3.5', r: '1.6' }),
      svgEl('circle', { cx: '4.5', cy: '12.5', r: '1.6' }),
      svgEl('circle', { cx: '11.5', cy: '5.5', r: '1.6' }),
      svgEl('path', { d: 'M4.5 5.1v5.8' }),
      svgEl('path', { d: 'M11.5 7.1c0 2.2-1.8 3.4-5.4 3.4' })
    );
  }

  function buildBranchChevronSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 12 12', width: '11', height: '11', class: 'aglg-branch-chevron', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M3 4.5L6 7.5L9 4.5' })
    );
  }

  function buildBranchFolderSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '14', height: '14', class: 'aglg-branch-folder-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.45', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M2.25 4.25A1.5 1.5 0 0 1 3.75 2.75h2.5l1.35 1.5h4.65a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-8.5a1.5 1.5 0 0 1-1.5-1.5v-7.5z' })
    );
  }

  function buildBranchForkSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '15', height: '15', class: 'aglg-branch-fork-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.45', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M8 13.5V8.2c0-1.2-.5-2-1.6-2.7L3.5 3.6' }),
      svgEl('path', { d: 'M8 8.2c0-1.2.5-2 1.6-2.7l2.9-1.9' }),
      svgEl('path', { d: 'M3.2 6.2V3.4h2.8' }),
      svgEl('path', { d: 'M10 3.4h2.8v2.8' })
    );
  }

  function buildBranchCheckSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 12 12', width: '12', height: '12', class: 'aglg-branch-check', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M2.5 6.2L5 8.7L9.5 3.5' })
    );
  }

  function clearBranchClearance(card) {
    if (card?.style) card.style.removeProperty('--aglg-branch-clearance');
  }

  function syncBranchClearance(bar) {
    const card = bar?.closest?.('.surface-composer-card');
    if (!card) return;
    if (bar.hidden) {
      clearBranchClearance(card);
      return;
    }
    const w = bar.offsetWidth;
    if (w > 0) {
      card.style.setProperty('--aglg-branch-clearance', `${Math.ceil(w) + 18}px`);
    } else {
      requestAnimationFrame(() => {
        if (!bar.isConnected || bar.hidden) return;
        const nextW = bar.offsetWidth;
        if (nextW > 0) {
          card.style.setProperty('--aglg-branch-clearance', `${Math.ceil(nextW) + 18}px`);
        }
      });
    }
  }

  function removeBranchBars() {
    if (state.activePopover?.kind === 'branch') {
      closePopover(true);
    }
    for (const node of document.querySelectorAll('[data-aglg-root="branch-bar"]')) {
      node.remove();
    }
    for (const card of document.querySelectorAll('.surface-composer-card')) {
      clearBranchClearance(card);
    }
  }

  function applyBranchBarState(bar, convId) {
    const status = state.gitBranchCache.get(convId);
    if (!status || !status.isGitRepo) {
      bar.hidden = true;
      syncBranchClearance(bar);
      return Boolean(status);
    }
    const btn = bar.querySelector('.aglg-branch-trigger');
    const labelEl = bar.querySelector('.aglg-branch-label');
    const dotEl = bar.querySelector('.aglg-branch-dirty-dot');
    const labelText = status.detached
      ? `游离 HEAD (${status.currentBranch})`
      : (status.currentBranch || 'HEAD');
    if (labelEl && labelEl.textContent !== labelText) {
      labelEl.textContent = labelText;
    }
    const dirty = Number(status.dirtyCount) > 0;
    if (dotEl) dotEl.hidden = !dirty;
    if (btn) {
      const tip = dirty
        ? `${status.repoName || 'Git'} · 当前分支 ${labelText} · ${status.dirtyCount} 项未提交修改`
        : `${status.repoName || 'Git'} · 当前分支 ${labelText}`;
      if (btn.title !== tip) btn.title = tip;
      btn.setAttribute('aria-label', `切换 Git 分支，当前：${labelText}`);
    }
    bar.hidden = false;
    syncBranchClearance(bar);
    return true;
  }

  function syncAllBranchBars() {
    for (const bar of document.querySelectorAll('[data-aglg-root="branch-bar"]')) {
      const cid = bar.dataset.convId || '';
      if (cid) applyBranchBarState(bar, cid);
    }
  }

  function mountGitBranchBar() {
    if (!isPluginUiActive() || state.gitRpcUnsupported) {
      removeBranchBars();
      return;
    }

    let needFetch = false;
    for (const composer of document.querySelectorAll('.surface-composer')) {
      const card = composer.querySelector(':scope > .surface-composer-card') || composer.querySelector('.surface-composer-card');
      const existingBars = composer.querySelectorAll('[data-aglg-root="branch-bar"]');
      if (!card || !card.querySelector('[data-testid="model-selector-trigger"]')) {
        for (const n of existingBars) n.remove();
        clearBranchClearance(card);
        continue;
      }
      if (composer.querySelector('[data-testid="input-box-bottom-toolbar"], [data-testid="branch-pill-trigger"]')) {
        for (const n of existingBars) n.remove();
        clearBranchClearance(card);
        continue;
      }
      const convId = detectConversationId(card);
      if (!convId || !UUID_RE.test(convId)) {
        for (const n of existingBars) n.remove();
        clearBranchClearance(card);
        continue;
      }

      let bar = card.querySelector(':scope > [data-aglg-root="branch-bar"]');
      for (const extra of existingBars) {
        if (extra !== bar) extra.remove();
      }

      if (!bar) {
        const triggerBtn = el('button', {
          type: 'button',
          className: 'aglg-branch-trigger no-focus-ring',
          'aria-haspopup': 'dialog',
          'aria-expanded': 'false',
          onClick: e => {
            e.stopPropagation();
            openBranchPopover(triggerBtn, bar.dataset.convId || convId);
          }
        },
          buildGitBranchSvg(),
          el('span', { className: 'aglg-branch-label' }, ''),
          el('span', { className: 'aglg-branch-dirty-dot', hidden: true }),
          buildBranchChevronSvg()
        );

        bar = el('div', {
          className: 'aglg-branch-toolbar no-focus-agent-input',
          'data-aglg-root': 'branch-bar',
          'data-conv-id': convId,
          hidden: true
        }, triggerBtn);
        card.append(bar);
      } else {
        if (bar.dataset.convId !== convId) bar.dataset.convId = convId;
        if (bar.parentElement !== card || bar.nextElementSibling) card.append(bar);
      }

      const hasCached = applyBranchBarState(bar, convId);
      if (!hasCached) needFetch = true;
    }

    if (needFetch) {
      void refreshActiveGitBranch(true);
    }
  }

  function positionBranchPopover(popEl, triggerBtn) {
    const rect = triggerBtn.getBoundingClientRect();
    const popW = popEl.offsetWidth || Math.min(268, window.innerWidth - 24);
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, rect.right - popW));
    popEl.style.left = `${Math.round(left)}px`;
    popEl.style.bottom = `${Math.max(12, Math.round(window.innerHeight - rect.top + 8))}px`;
  }

  function openBranchPopover(triggerBtn, convId) {
    if (state.activePopover && state.activePopover.kind === 'branch' && state.activePopover.anchorEl === triggerBtn) {
      closePopover();
      return;
    }
    closePopover();
    closeDropdown();
    triggerBtn.setAttribute('aria-expanded', 'true');

    let draftName = '';
    let creating = false;
    let busy = false;
    let errMsg = '';

    const repoNameEl = el('span', { className: 'aglg-branch-repo-name' }, 'Git 仓库');
    const repoDirtyEl = el('span', { className: 'aglg-branch-repo-dirty', hidden: true }, '');
    const repoRowEl = el('div', { className: 'aglg-branch-repo-row' },
      el('span', { className: 'aglg-branch-repo-left' }, buildBranchFolderSvg(), repoNameEl),
      repoDirtyEl
    );

    const errorEl = el('div', { className: 'aglg-branch-error', hidden: true });
    const listEl = el('div', { className: 'aglg-branch-list', role: 'group', 'aria-label': '本地分支列表' });
    const sectionEl = el('div', { className: 'aglg-branch-section' }, repoRowEl, errorEl, listEl);

    const footerEl = el('div', { className: 'aglg-branch-footer', hidden: true });

    const popEl = el('div', {
      className: 'aglg-popover aglg-branch-popover no-focus-agent-input',
      role: 'dialog',
      'aria-label': '切换或新建 Git 分支',
      onClick: ev => ev.stopPropagation()
    }, sectionEl, footerEl);

    function renderContent(focusInline = false) {
      if (!popEl.isConnected) return;
      const status = state.gitBranchCache.get(convId);
      repoNameEl.textContent = status?.repoName || 'Git 仓库';
      const dirty = Number(status?.dirtyCount) || 0;
      if (status?.isGitRepo && dirty > 0) {
        repoDirtyEl.textContent = `${dirty} 项未提交`;
        repoDirtyEl.hidden = false;
      } else {
        repoDirtyEl.textContent = '';
        repoDirtyEl.hidden = true;
      }

      if (errMsg) {
        errorEl.textContent = errMsg;
        errorEl.hidden = false;
      } else {
        errorEl.textContent = '';
        errorEl.hidden = true;
      }

      const branches = Array.isArray(status?.branches) ? status.branches : [];
      const listNodes = [];
      if (!status) {
        listNodes.push(el('div', { className: 'aglg-branch-empty' }, '正在读取仓库分支...'));
      } else if (!status.isGitRepo) {
        listNodes.push(el('div', { className: 'aglg-branch-empty' }, '当前会话工作区未检测到 Git 仓库'));
      } else if (branches.length === 0) {
        listNodes.push(el('div', { className: 'aglg-branch-empty' }, '暂无本地分支'));
      } else {
        for (const item of branches) {
          const isCur = Boolean(item.current);
          const rowBtn = el('button', {
            type: 'button',
            className: `aglg-branch-item no-focus-ring${isCur ? ' is-current' : ''}`,
            ...(isCur ? { 'aria-current': 'true' } : {}),
            disabled: busy,
            onClick: ev => {
              ev.stopPropagation();
              if (busy) return;
              if (isCur) {
                closePopover();
                return;
              }
              void runBranchAction('checkout', item.name);
            }
          },
            el('span', { className: 'aglg-branch-item-main' },
              buildGitBranchSvg(),
              el('span', { className: 'aglg-branch-item-name' }, item.name)
            ),
            isCur ? buildBranchCheckSvg() : null
          );
          listNodes.push(rowBtn);
        }
      }
      listEl.replaceChildren(...listNodes);

      if (status?.isGitRepo) {
        footerEl.hidden = false;
        if (!creating) {
          const actionBtn = el('button', {
            type: 'button',
            className: 'aglg-branch-create-action no-focus-ring',
            disabled: busy,
            onClick: ev => {
              ev.stopPropagation();
              if (busy) return;
              creating = true;
              errMsg = '';
              renderContent(true);
              positionBranchPopover(popEl, triggerBtn);
            }
          },
            buildBranchForkSvg(),
            el('span', { className: 'aglg-branch-create-copy' },
              el('span', { className: 'aglg-branch-create-title' }, '新建并切换分支'),
              el('span', { className: 'aglg-branch-create-desc' }, '基于当前提交创建新的本地分支')
            )
          );
          footerEl.replaceChildren(actionBtn);
        } else {
          const submitNewBranch = () => {
            if (busy) return;
            const trimmed = draftName.trim();
            if (!trimmed) {
              errMsg = '请输入新分支名称';
              renderContent(true);
              positionBranchPopover(popEl, triggerBtn);
              return;
            }
            void runBranchAction('create', trimmed);
          };

          const inlineInput = el('input', {
            type: 'text',
            className: 'aglg-branch-inline-input no-focus-ring',
            value: draftName,
            placeholder: '输入新分支名称...',
            'aria-label': '输入新分支名称',
            disabled: busy,
            onClick: ev => ev.stopPropagation(),
            onInput: ev => {
              draftName = ev.target.value;
              if (errMsg) {
                errMsg = '';
                errorEl.textContent = '';
                errorEl.hidden = true;
              }
            },
            onKeydown: ev => {
              if (ev.key === 'Escape') {
                ev.preventDefault();
                ev.stopPropagation();
                if (busy) return;
                creating = false;
                draftName = '';
                errMsg = '';
                renderContent(false);
                positionBranchPopover(popEl, triggerBtn);
                return;
              }
              if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229) {
                ev.preventDefault();
                ev.stopPropagation();
                submitNewBranch();
              }
            }
          });

          const submitBtn = el('button', {
            type: 'button',
            className: 'aglg-branch-inline-submit no-focus-ring',
            disabled: busy,
            onClick: ev => {
              ev.stopPropagation();
              submitNewBranch();
            }
          }, busy ? '创建中...' : '创建');

          const inlineForm = el('div', { className: 'aglg-branch-inline-form' }, inlineInput, submitBtn);
          footerEl.replaceChildren(inlineForm);
          if (focusInline) {
            requestAnimationFrame(() => {
              if (inlineInput.isConnected) inlineInput.focus({ preventScroll: true });
            });
          }
        }
      } else {
        footerEl.replaceChildren();
        footerEl.hidden = true;
      }
    }

    async function runBranchAction(kind, targetName) {
      if (busy) return;
      busy = true;
      errMsg = '';
      renderContent(false);
      try {
        const method = kind === 'create' ? 'git.createBranch' : 'git.checkout';
        const res = await callHost(method, { conversationId: convId, branch: targetName }, 10000);
        if (res?.ok && res.status) {
          setBoundedMapEntry(state.gitBranchCache, convId, res.status, 64);
          syncAllBranchBars();
          closePopover(true);
          showToast(
            kind === 'create'
              ? `已创建并切换到分支 ${res.status.currentBranch || targetName}`
              : `已切换到分支 ${res.status.currentBranch || targetName}`
          );
          return;
        }
        errMsg = res?.error || '切换分支失败';
      } catch (err) {
        errMsg = err?.message || '操作失败';
      }
      busy = false;
      renderContent(creating);
      if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
    }

    popEl.__aglgRefreshBranchPopover = () => {
      renderContent(false);
      if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
    };

    renderContent(false);
    document.body.append(popEl);
    positionBranchPopover(popEl, triggerBtn);
    state.activePopover = { kind: 'branch', anchorEl: triggerBtn, convId, el: popEl };
    void refreshActiveGitBranch(true);
  }

  const inFlightGitConvIds = new Set();

  async function refreshActiveGitBranch(force = false) {
    if (state.disposed || document.hidden || state.gitRpcUnsupported || !isPluginUiActive()) return;
    const now = Date.now();
    if (!force && now - state.lastGitFetchMs < 4000) return;

    const bars = document.querySelectorAll('[data-aglg-root="branch-bar"]');
    const convIds = new Set();
    for (const bar of bars) {
      const cid = bar.dataset.convId || '';
      if (cid && UUID_RE.test(cid)) convIds.add(cid);
    }
    if (!convIds.size) return;

    state.lastGitFetchMs = now;
    let updatedAny = false;
    for (const cid of convIds) {
      if (inFlightGitConvIds.has(cid)) continue;
      inFlightGitConvIds.add(cid);
      try {
        const res = await callHost('git.status', { conversationId: cid }, 4000);
        if (res && typeof res === 'object') {
          setBoundedMapEntry(state.gitBranchCache, cid, res, 64);
          updatedAny = true;
        }
      } catch (err) {
        if (/Unknown RPC method/i.test(String(err?.message || ''))) {
          state.gitRpcUnsupported = true;
          removeBranchBars();
          return;
        }
      } finally {
        inFlightGitConvIds.delete(cid);
      }
    }

    if (updatedAny && !state.disposed) {
      syncAllBranchBars();
      if (state.activePopover?.kind === 'branch' && state.activePopover.el?.isConnected) {
        state.activePopover.el.__aglgRefreshBranchPopover?.();
      }
    }
  }
