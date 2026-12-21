  // ---------------------------------------------------------------------------
  // IDEA-style 3-Pane Git Merge / Rebase Conflict Resolution Modal
  // (Powered by pre-bundled TypeScript + CodeMirror 6 in renderer/vendor/)
  // ---------------------------------------------------------------------------
  let loadedMergeEditorStamp = '';

  function formatMergeKindBadge(kind) {
    switch (kind) {
      case 'both-modified': return '双边修改';
      case 'both-added': return '双边新增';
      case 'both-deleted': return '双边删除';
      case 'deleted-by-them': return '对方删除';
      case 'deleted-by-us': return '本地删除';
      case 'added-by-us': return '本地新增';
      case 'added-by-them': return '对方新增';
      default: return '冲突';
    }
  }

  function formatMergeBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${n} B`;
  }

  function buildMergeIconSvg(kind) {
    if (kind === 'up') {
      return svgEl('svg', { viewBox: '0 0 16 16', width: '13', height: '13', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M3.5 10 8 5.5 12.5 10' })
      );
    }
    if (kind === 'down') {
      return svgEl('svg', { viewBox: '0 0 16 16', width: '13', height: '13', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M3.5 6 8 10.5 12.5 6' })
      );
    }
    if (kind === 'check') {
      return svgEl('svg', { viewBox: '0 0 16 16', width: '13', height: '13', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M3.2 8.2 6.5 11.5 12.8 4.8' })
      );
    }
    if (kind === 'close') {
      return svgEl('svg', { viewBox: '0 0 16 16', width: '14', height: '14', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M4 4l8 8M12 4l-8 8' })
      );
    }
    return svgEl('svg', { viewBox: '0 0 16 16', width: '13', height: '13', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('circle', { cx: '8', cy: '8', r: '5.5' }),
      svgEl('path', { d: 'M8 5.2v3.3M8 10.8h.01' })
    );
  }

  function joinRepoAbsPath(repoRoot, relPath) {
    const cleanRoot = String(repoRoot || '').replace(/[\\/]+$/, '');
    const cleanRel = String(relPath || '').replace(/^[\\/]+/, '');
    if (!cleanRoot || !cleanRel) return '';
    return cleanRoot.includes('\\') && !cleanRoot.includes('/')
      ? `${cleanRoot}\\${cleanRel.replace(/\//g, '\\')}`
      : `${cleanRoot}/${cleanRel}`;
  }

  function closeGitMergeModal(immediate = false) {
    const active = state.activeMergeModal;
    if (!active) return;
    state.activeMergeModal = null;
    try { active.destroy?.(); } catch {}
    const overlay = active.overlay;
    if (overlay?.isConnected) {
      if (immediate) overlay.remove();
      else dismissAnimatedEl(overlay, { immediate: true });
    }
    if (document.documentElement.dataset.aglgMergeOpen) {
      delete document.documentElement.dataset.aglgMergeOpen;
    }
    if (!state.disposed && typeof refreshActiveGitBranch === 'function') {
      void refreshActiveGitBranch(true);
    }
  }

  function handleMergeModalKeyDown(e) {
    const active = state.activeMergeModal;
    if (!active) return;
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      if (e.target?.closest?.('.cm-search')) return;
      e.preventDefault();
      e.stopPropagation();
      closeGitMergeModal();
    }
  }

  async function ensureMergeEditorLoaded() {
    if (globalThis.__aglgMergeEditor?.mountThreePane && loadedMergeEditorStamp) {
      return globalThis.__aglgMergeEditor;
    }
    const res = await callHost('git.loadMergeEditor', {}, 25000);
    if (!res?.ok || !globalThis.__aglgMergeEditor?.mountThreePane) {
      throw new Error(res?.error || '未能加载 CodeMirror 6 冲突编辑器');
    }
    loadedMergeEditorStamp = String(res.stamp || 'loaded');
    return globalThis.__aglgMergeEditor;
  }

  async function openGitMergeModal({ convId = '', repoRoot = '' } = {}) {
    if (state.disposed) return;
    closePopover(true);
    closeDropdown(true);
    if (state.activeMergeModal) {
      closeGitMergeModal(true);
    }

    const reqBase = {
      conversationId: convId || '',
      ...(repoRoot ? { repoRoot } : {})
    };

    let overview = null;
    let activePath = '';
    let controller = null;
    let syncScroll = true;
    let busy = false;
    let abortArmed = false;
    let abortTimer = null;
    let loadSeq = 0;

    // Preserve session files (both unresolved and resolved) for the current merge/rebase step
    const sessionFiles = new Map(); // path -> { path, xy, kind, resolved }
    const fileDrafts = new Map();   // path -> { content, stats, eol }
    const fileSnapshots = new Map();// path -> last getGitConflictFile payload

    const modeBadgeEl = el('span', { className: 'aglg-merge-mode-badge' }, '冲突解决');
    const titleEl = el('span', { className: 'aglg-merge-title' }, '正在读取冲突状态...');
    const counterEl = el('span', { className: 'aglg-merge-counter' }, '');

    const prevBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-tool-btn',
      title: '上一个冲突块',
      disabled: true,
      onClick: () => controller?.jumpConflict(-1)
    }, buildMergeIconSvg('up'));

    const nextBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-tool-btn',
      title: '下一个冲突块',
      disabled: true,
      onClick: () => controller?.jumpConflict(1)
    }, buildMergeIconSvg('down'));

    const takeAllLeftBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-tool-btn',
      title: '将当前文件所有未解决冲突块替换为左侧内容',
      disabled: true,
      onClick: () => controller?.applyAllUnresolved('left')
    }, '全部采用左');

    const takeAllRightBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-tool-btn',
      title: '将当前文件所有未解决冲突块替换为右侧内容',
      disabled: true,
      onClick: () => controller?.applyAllUnresolved('right')
    }, '全部采用右');

    const searchBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-tool-btn',
      title: '在中间结果区搜索',
      disabled: true,
      onClick: () => controller?.openSearch()
    }, '搜索');

    const syncScrollBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-tool-btn is-active',
      'aria-pressed': 'true',
      title: '切换三栏同步滚动',
      onClick: () => {
        syncScroll = !syncScroll;
        syncScrollBtn.classList.toggle('is-active', syncScroll);
        syncScrollBtn.setAttribute('aria-pressed', String(syncScroll));
        controller?.setSyncScroll(syncScroll);
      }
    }, '同步滚动');

    const openExternalBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-tool-btn',
      title: '使用系统默认编辑器打开当前文件',
      disabled: true,
      onClick: async () => {
        if (!activePath || !overview?.repoRoot) return;
        const abs = joinRepoAbsPath(overview.repoRoot, activePath);
        try {
          await callHost('file.openExternal', { uri: abs }, 8000);
        } catch (err) {
          showToast(err?.message || '外部打开失败', true);
        }
      }
    }, '外部打开');

    const refreshBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-tool-btn',
      title: '重新读取仓库冲突状态与当前文件',
      onClick: () => void reloadOverview({ preserveSession: true, reloadActiveFile: true })
    }, '刷新');

    const closeBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-tool-btn is-close',
      title: '关闭面板（不会放弃合并/变基）',
      'aria-label': '关闭冲突解决面板',
      onClick: () => closeGitMergeModal()
    }, buildMergeIconSvg('close'));

    const headerEl = el('div', { className: 'aglg-merge-header' },
      el('div', { className: 'aglg-merge-header-left' }, modeBadgeEl, titleEl, counterEl),
      el('div', { className: 'aglg-merge-header-actions' },
        prevBtn,
        nextBtn,
        el('span', { className: 'aglg-merge-sep', 'aria-hidden': 'true' }),
        takeAllLeftBtn,
        takeAllRightBtn,
        searchBtn,
        syncScrollBtn,
        el('span', { className: 'aglg-merge-sep', 'aria-hidden': 'true' }),
        openExternalBtn,
        refreshBtn,
        closeBtn
      )
    );

    const fileListEl = el('div', { className: 'aglg-merge-file-list', role: 'listbox', 'aria-label': '冲突文件列表' });
    const sidebarHeadEl = el('div', { className: 'aglg-merge-sidebar-head' }, '冲突文件');
    const sidebarEl = el('div', { className: 'aglg-merge-sidebar' }, sidebarHeadEl, fileListEl);

    const leftColLabelEl = el('span', { className: 'aglg-merge-col-label' }, '本地');
    const centerColLabelEl = el('span', { className: 'aglg-merge-col-label' }, '合并结果 (可编辑)');
    const centerStatsEl = el('span', { className: 'aglg-merge-col-meta' }, '');
    const markResolvedBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-inline-btn is-primary',
      hidden: true,
      onClick: () => void handleMarkCurrentResolved()
    }, '标记已解决');
    const unresolveBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-inline-btn',
      hidden: true,
      onClick: () => void handleUnresolveCurrent()
    }, '重新解决');
    const rightColLabelEl = el('span', { className: 'aglg-merge-col-label' }, '合入分支');

    const colHeaderEl = el('div', { className: 'aglg-merge-col-headers' },
      el('div', { className: 'aglg-merge-col-head is-left' }, leftColLabelEl),
      el('div', { className: 'aglg-merge-col-head is-center' },
        el('span', { className: 'aglg-merge-col-center-info' }, centerColLabelEl, centerStatsEl),
        el('span', { className: 'aglg-merge-col-center-actions' }, markResolvedBtn, unresolveBtn)
      ),
      el('div', { className: 'aglg-merge-col-head is-right' }, rightColLabelEl)
    );

    const stageEl = el('div', { className: 'aglg-merge-stage' },
      el('div', { className: 'aglg-merge-placeholder' }, '正在加载冲突编辑器...')
    );

    const workspaceEl = el('div', { className: 'aglg-merge-workspace' }, colHeaderEl, stageEl);
    const bodyEl = el('div', { className: 'aglg-merge-body' }, sidebarEl, workspaceEl);

    const abortBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-footer-btn is-danger',
      onClick: () => void handleAbort()
    }, '放弃合并');

    const skipBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-footer-btn',
      hidden: true,
      title: '跳过当前变基提交并继续下一步',
      onClick: () => void handleSkipStep()
    }, '跳过此提交');

    const commitInput = el('input', {
      type: 'text',
      className: 'aglg-merge-commit-input',
      placeholder: '输入提交信息（留空使用 Git 默认信息）',
      'aria-label': '合并提交信息'
    });

    const pushCheckbox = el('input', {
      type: 'checkbox',
      className: 'aglg-merge-push-check',
      checked: true
    });
    const pushLabel = el('label', { className: 'aglg-merge-push-wrap', hidden: true },
      pushCheckbox,
      el('span', null, '完成后推送到远端')
    );

    const completeBtn = el('button', {
      type: 'button',
      className: 'aglg-merge-footer-btn is-primary',
      disabled: true,
      onClick: () => void handleComplete()
    }, '完成合并并提交');

    const statusMsgEl = el('div', { className: 'aglg-merge-error-bar', hidden: true });

    const footerEl = el('div', { className: 'aglg-merge-footer' },
      el('div', { className: 'aglg-merge-footer-left' }, abortBtn, skipBtn),
      el('div', { className: 'aglg-merge-footer-right' }, commitInput, pushLabel, completeBtn)
    );

    const modalEl = el('div', {
      className: 'aglg-merge-modal no-focus-agent-input',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': 'Git 分支合并与冲突解决',
      onClick: ev => ev.stopPropagation()
    }, headerEl, statusMsgEl, bodyEl, footerEl);

    const overlay = el('div', {
      className: 'aglg-merge-overlay',
      'data-aglg-root': 'merge-modal',
      onClick: () => {
        // Require explicit button or Esc so accidental backdrop clicks don't disrupt editing
      }
    }, modalEl);

    document.documentElement.dataset.aglgMergeOpen = '1';
    document.body.append(overlay);

    const destroyController = () => {
      if (controller) {
        try {
          const prevSnap = fileSnapshots.get(activePath);
          const sessionItem = sessionFiles.get(activePath);
          if (activePath && sessionItem && !sessionItem.resolved && prevSnap) {
            fileDrafts.set(activePath, {
              content: controller.getContent(),
              stats: controller.getStats(),
              eol: prevSnap.eol || '\n'
            });
          }
        } catch {}
        try { controller.destroy(); } catch {}
        controller = null;
      }
    };

    const setBannerError = msg => {
      if (!msg) {
        statusMsgEl.textContent = '';
        statusMsgEl.hidden = true;
      } else {
        statusMsgEl.textContent = String(msg);
        statusMsgEl.hidden = false;
      }
    };

    const updateToolbarControls = (stats = null) => {
      const item = sessionFiles.get(activePath);
      const isResolved = Boolean(item?.resolved);
      const hasEditor = Boolean(controller);
      const hasUnresolvedHunks = Boolean(stats && stats.unresolvedConflicts > 0);
      prevBtn.disabled = busy || !hasEditor || !(stats?.totalConflicts > 0);
      nextBtn.disabled = busy || !hasEditor || !(stats?.totalConflicts > 0);
      takeAllLeftBtn.disabled = busy || !hasEditor || !hasUnresolvedHunks;
      takeAllRightBtn.disabled = busy || !hasEditor || !hasUnresolvedHunks;
      searchBtn.disabled = busy || !hasEditor;
      openExternalBtn.disabled = busy || !activePath;

      if (!activePath || !overview?.inProgress) {
        markResolvedBtn.hidden = true;
        unresolveBtn.hidden = true;
        centerStatsEl.textContent = '';
        return;
      }

      if (isResolved) {
        markResolvedBtn.hidden = true;
        unresolveBtn.hidden = false;
        unresolveBtn.disabled = busy;
        centerStatsEl.textContent = '已标记解决';
        centerStatsEl.dataset.state = 'resolved';
      } else if (hasEditor) {
        markResolvedBtn.hidden = false;
        markResolvedBtn.disabled = busy;
        unresolveBtn.hidden = true;
        if (stats?.totalConflicts > 0) {
          centerStatsEl.textContent = stats.unresolvedConflicts > 0
            ? `剩余 ${stats.unresolvedConflicts} / ${stats.totalConflicts} 处冲突`
            : `已处理全部 ${stats.totalConflicts} 处冲突`;
          centerStatsEl.dataset.state = stats.unresolvedConflicts > 0 ? 'pending' : 'ready';
        } else {
          centerStatsEl.textContent = '可直接编辑后标记已解决';
          centerStatsEl.dataset.state = 'ready';
        }
      } else {
        markResolvedBtn.hidden = true;
        unresolveBtn.hidden = true;
        centerStatsEl.textContent = '';
      }
    };

    const syncChromeFromOverview = () => {
      if (!overview) return;
      const isRebase = overview.mode === 'rebase';
      const modeText = isRebase
        ? (overview.totalSteps > 0 ? `变基冲突 ${overview.step || 1}/${overview.totalSteps}` : '变基冲突')
        : (overview.mode === 'cherry-pick' ? '挑选冲突' : '合并冲突');
      modeBadgeEl.textContent = modeText;
      modeBadgeEl.dataset.mode = overview.mode || 'merge';
      titleEl.textContent = `${overview.repoName || 'Git'} · ${overview.leftLabel} ← ${overview.rightLabel}`;

      leftColLabelEl.textContent = overview.leftLabel || '本地';
      rightColLabelEl.textContent = overview.rightLabel || '合入分支';

      const allItems = Array.from(sessionFiles.values());
      const resolvedCnt = allItems.filter(it => it.resolved).length;
      const unresolvedCnt = Number(overview.unmergedCount) || 0;
      sidebarHeadEl.textContent = `冲突文件（${resolvedCnt}/${Math.max(allItems.length, resolvedCnt + unresolvedCnt)} 已解决）`;
      counterEl.textContent = unresolvedCnt > 0 ? `${unresolvedCnt} 个文件待解决` : '全部文件已解决';
      counterEl.dataset.state = unresolvedCnt > 0 ? 'pending' : 'ready';

      abortBtn.textContent = abortArmed
        ? (isRebase ? '再次点击确认放弃变基' : '再次点击确认放弃合并')
        : (isRebase ? '放弃变基' : (overview.mode === 'cherry-pick' ? '放弃挑选' : '放弃合并'));
      abortBtn.disabled = busy;
      skipBtn.hidden = !isRebase;
      skipBtn.disabled = busy;

      if (!commitInput.dataset.touched && overview.commitMessage) {
        commitInput.value = overview.commitMessage;
      }
      pushLabel.hidden = !overview.hasRemote;
      completeBtn.textContent = isRebase ? '继续变基' : '完成合并并提交';
      completeBtn.disabled = busy || !overview.inProgress || unresolvedCnt > 0;
    };

    const renderFileList = () => {
      const items = Array.from(sessionFiles.values());
      if (items.length === 0) {
        fileListEl.replaceChildren(
          el('div', { className: 'aglg-merge-empty-list' }, '当前无未解决的冲突文件')
        );
        return;
      }
      const nodes = items.map(item => {
        const isSelected = item.path === activePath;
        const parts = item.path.split('/');
        const baseName = parts.pop() || item.path;
        const dirPath = parts.join('/');
        return el('button', {
          type: 'button',
          role: 'option',
          'aria-selected': String(isSelected),
          className: `aglg-merge-file-item${isSelected ? ' is-active' : ''}${item.resolved ? ' is-resolved' : ''}`,
          title: item.path,
          onClick: () => {
            if (item.path === activePath) return;
            void loadFile(item.path);
          }
        },
          el('span', { className: `aglg-merge-file-icon${item.resolved ? ' is-resolved' : ''}` },
            buildMergeIconSvg(item.resolved ? 'check' : 'warn')
          ),
          el('span', { className: 'aglg-merge-file-copy' },
            el('span', { className: 'aglg-merge-file-name' }, baseName),
            dirPath ? el('span', { className: 'aglg-merge-file-dir' }, dirPath) : null
          ),
          el('span', { className: `aglg-merge-kind-chip${item.resolved ? ' is-resolved' : ''}` },
            item.resolved ? '已解决' : formatMergeKindBadge(item.kind)
          )
        );
      });
      fileListEl.replaceChildren(...nodes);
    };

    const renderDecisionPane = data => {
      const isSpecialBinary = data.isBinary || data.isTooLarge;
      const headline = data.isBinary
        ? '检测到二进制文件冲突'
        : data.isTooLarge
          ? `文件体积较大（${formatMergeBytes(data.sizeBytes)}）`
          : `结构性冲突：${formatMergeKindBadge(data.kind)}`;
      const desc = data.isBinary
        ? '无法在文本三栏编辑器中逐行合并，请直接选择保留哪一侧版本，或使用外部工具处理后点击「刷新」。'
        : data.isTooLarge
          ? '为避免大文件影响窗口流畅度，请直接选择保留一侧版本，或在外部编辑器中合并。'
          : `左侧「${data.leftLabel}」：${data.leftExists ? '保留/已修改' : '不存在/已删除'}；右侧「${data.rightLabel}」：${data.rightExists ? '保留/已修改' : '不存在/已删除'}。`;

      const btns = [];
      if (data.leftExists) {
        btns.push(el('button', {
          type: 'button',
          className: 'aglg-merge-decision-btn is-left',
          disabled: busy,
          onClick: () => void runFileResolveAction('take-left', '', data.eol)
        }, `采用左侧 (${data.leftLabel})`));
      }
      if (data.rightExists) {
        btns.push(el('button', {
          type: 'button',
          className: 'aglg-merge-decision-btn is-right',
          disabled: busy,
          onClick: () => void runFileResolveAction('take-right', '', data.eol)
        }, `采用右侧 (${data.rightLabel})`));
      }
      if (!data.leftExists || !data.rightExists || data.kind === 'both-deleted') {
        btns.push(el('button', {
          type: 'button',
          className: 'aglg-merge-decision-btn is-danger',
          disabled: busy,
          onClick: () => void runFileResolveAction('delete', '', data.eol)
        }, '删除此文件'));
      }
      if (isSpecialBinary) {
        btns.push(el('button', {
          type: 'button',
          className: 'aglg-merge-decision-btn',
          disabled: busy,
          onClick: () => openExternalBtn.click()
        }, '在外部编辑器打开'));
      }

      const card = el('div', { className: 'aglg-merge-decision' },
        el('div', { className: 'aglg-merge-decision-title' }, headline),
        el('div', { className: 'aglg-merge-decision-desc' }, desc),
        el('div', { className: 'aglg-merge-decision-actions' }, ...btns)
      );
      stageEl.replaceChildren(card);
      updateToolbarControls(null);
    };

    const loadFile = async filePath => {
      if (!filePath) {
        destroyController();
        activePath = '';
        stageEl.replaceChildren(el('div', { className: 'aglg-merge-placeholder' }, '所有冲突文件已解决，请在下方填写提交信息并完成合并。'));
        renderFileList();
        updateToolbarControls(null);
        return;
      }

      const mySeq = ++loadSeq;
      destroyController();
      activePath = filePath;
      renderFileList();
      setBannerError('');
      stageEl.replaceChildren(el('div', { className: 'aglg-merge-placeholder' }, `正在加载 ${filePath}...`));

      try {
        const [editorMod, data] = await Promise.all([
          ensureMergeEditorLoaded(),
          callHost('git.conflictFile', { ...reqBase, path: filePath }, 15000)
        ]);
        if (state.disposed || mySeq !== loadSeq || !overlay.isConnected) return;
        if (!data?.ok) {
          throw new Error(data?.error || '读取冲突文件失败');
        }

        const cachedSnap = fileSnapshots.get(filePath);
        const sessionItem = sessionFiles.get(filePath);
        if (sessionItem) sessionItem.resolved = Boolean(data.resolved);
        fileSnapshots.set(filePath, data);

        // If binary, too large, or one side missing (add/delete conflict) and not yet resolved
        const isDeleteConflict = !data.resolved && (!data.leftExists || !data.rightExists) && data.kind !== 'both-added';
        if (!data.resolved && (data.isBinary || data.isTooLarge || isDeleteConflict)) {
          renderDecisionPane(data);
          return;
        }

        const draft = fileDrafts.get(filePath);
        const leftText = data.resolved && cachedSnap ? cachedSnap.left : data.left;
        const rightText = data.resolved && cachedSnap ? cachedSnap.right : data.right;
        const baseText = data.resolved && cachedSnap ? cachedSnap.base : data.base;

        const useWorktree = Boolean(
          draft ||
          data.resolved ||
          (typeof data.worktree === 'string' && !data.hasConflictMarkers && data.leftExists && data.rightExists)
        );
        const centerInitial = draft ? draft.content : data.worktree;

        controller = editorMod.mountThreePane(stageEl, {
          filePath: data.path,
          base: baseText,
          left: leftText,
          right: rightText,
          worktree: centerInitial,
          preferWorktree: useWorktree,
          onStatsChange: stats => {
            if (mySeq !== loadSeq) return;
            updateToolbarControls(stats);
          },
          onChange: (_content, stats) => {
            if (mySeq !== loadSeq) return;
            updateToolbarControls(stats);
          }
        });
        controller.setSyncScroll(syncScroll);
        updateToolbarControls(controller.getStats());
      } catch (err) {
        if (mySeq !== loadSeq) return;
        const msg = err?.message || '加载冲突文件失败';
        setBannerError(msg);
        stageEl.replaceChildren(el('div', { className: 'aglg-merge-placeholder' }, msg));
        updateToolbarControls(null);
      }
    };

    const runFileResolveAction = async (action, content = '', eol = '\n') => {
      if (busy || !activePath) return;
      busy = true;
      setBannerError('');
      updateToolbarControls(controller?.getStats() || null);
      try {
        const res = await callHost('git.resolveFile', {
          ...reqBase,
          path: activePath,
          action,
          content,
          eol
        }, 15000);
        if (!res?.ok) throw new Error(res?.error || '保存解决结果失败');

        fileDrafts.delete(activePath);
        const item = sessionFiles.get(activePath);
        if (item) item.resolved = true;
        overview = res.overview;
        syncSessionFromOverview(true);
        syncChromeFromOverview();
        renderFileList();
        showToast(`已标记解决：${activePath.split('/').pop() || activePath}`);

        const nextPending = Array.from(sessionFiles.values()).find(f => !f.resolved);
        if (nextPending) {
          void loadFile(nextPending.path);
        } else {
          destroyController();
          stageEl.replaceChildren(el('div', { className: 'aglg-merge-placeholder' }, '全部冲突文件已解决，请确认下方提交信息并完成操作。'));
          updateToolbarControls(null);
        }
      } catch (err) {
        setBannerError(err?.message || '保存解决结果失败');
      } finally {
        busy = false;
        syncChromeFromOverview();
        updateToolbarControls(controller?.getStats() || null);
      }
    };

    const handleMarkCurrentResolved = async () => {
      if (!controller || !activePath) return;
      const stats = controller.getStats();
      if (stats.unresolvedConflicts > 0) {
        setBannerError(`当前文件仍有 ${stats.unresolvedConflicts} 处冲突块未选择处理方案（采用左/右/保留两侧/清空或手动编辑）`);
        controller.jumpConflict(1);
        return;
      }
      const snap = fileSnapshots.get(activePath);
      await runFileResolveAction('write', controller.getContent(), snap?.eol || '\n');
    };

    const handleUnresolveCurrent = async () => {
      if (busy || !activePath) return;
      busy = true;
      setBannerError('');
      try {
        const res = await callHost('git.unresolveFile', { ...reqBase, path: activePath }, 15000);
        if (!res?.ok) throw new Error(res?.error || '恢复冲突状态失败');
        fileDrafts.delete(activePath);
        fileSnapshots.delete(activePath);
        overview = res.overview;
        syncSessionFromOverview(true);
        syncChromeFromOverview();
        renderFileList();
        void loadFile(activePath);
      } catch (err) {
        setBannerError(err?.message || '恢复冲突状态失败');
      } finally {
        busy = false;
        syncChromeFromOverview();
        updateToolbarControls(controller?.getStats() || null);
      }
    };

    const handleComplete = async () => {
      if (busy || !overview?.inProgress) return;
      if ((Number(overview.unmergedCount) || 0) > 0) {
        setBannerError('请先解决并标记所有冲突文件');
        return;
      }
      busy = true;
      setBannerError('');
      syncChromeFromOverview();
      try {
        const res = await callHost('git.completeConflict', {
          ...reqBase,
          message: commitInput.value.trim(),
          pushAfter: Boolean(overview.hasRemote && pushCheckbox.checked)
        }, 40000);
        if (res?.status && typeof applyGitStatusSnapshot === 'function' && convId) {
          applyGitStatusSnapshot(convId, res.status);
        }
        if (res?.ok && res.nextStep && res.overview) {
          overview = res.overview;
          sessionFiles.clear();
          fileDrafts.clear();
          fileSnapshots.clear();
          delete commitInput.dataset.touched;
          commitInput.value = overview.commitMessage || '';
          syncSessionFromOverview(false);
          syncChromeFromOverview();
          renderFileList();
          showToast(`已进入下一步变基冲突 (${overview.step || 1}/${overview.totalSteps || '?'})`);
          const first = overview.files?.[0]?.path || '';
          void loadFile(first);
          return;
        }
        if (!res?.ok) {
          if (res?.overview) {
            overview = res.overview;
            syncSessionFromOverview(true);
            syncChromeFromOverview();
            renderFileList();
          }
          setBannerError(res?.error || '完成合并/变基失败');
          return;
        }
        const doneMsg = overview.mode === 'rebase'
          ? (res.pushed ? '变基已完成并推送到远端' : '变基已完成')
          : (res.pushed ? '合并已完成并推送到远端' : '合并已完成并提交');
        if (res.pushError) {
          showToast(`${doneMsg}（但推送失败：${res.pushError}）`, true);
        } else {
          showToast(doneMsg);
        }
        closeGitMergeModal();
      } catch (err) {
        setBannerError(err?.message || '完成合并/变基失败');
      } finally {
        busy = false;
        if (overlay.isConnected) syncChromeFromOverview();
      }
    };

    const handleSkipStep = async () => {
      if (busy || overview?.mode !== 'rebase') return;
      busy = true;
      setBannerError('');
      syncChromeFromOverview();
      try {
        const res = await callHost('git.skipRebaseStep', {
          ...reqBase,
          pushAfter: Boolean(overview.hasRemote && pushCheckbox.checked)
        }, 40000);
        if (res?.status && typeof applyGitStatusSnapshot === 'function' && convId) {
          applyGitStatusSnapshot(convId, res.status);
        }
        if (res?.ok && res.nextStep && res.overview) {
          overview = res.overview;
          sessionFiles.clear();
          fileDrafts.clear();
          fileSnapshots.clear();
          delete commitInput.dataset.touched;
          commitInput.value = overview.commitMessage || '';
          syncSessionFromOverview(false);
          syncChromeFromOverview();
          renderFileList();
          showToast(`已跳过当前提交，进入下一步 (${overview.step || 1}/${overview.totalSteps || '?'})`);
          void loadFile(overview.files?.[0]?.path || '');
          return;
        }
        if (!res?.ok) {
          setBannerError(res?.error || '跳过提交失败');
          return;
        }
        showToast(res.pushed ? '已跳过并完成变基推送' : '已跳过并完成变基');
        closeGitMergeModal();
      } catch (err) {
        setBannerError(err?.message || '跳过提交失败');
      } finally {
        busy = false;
        if (overlay.isConnected) syncChromeFromOverview();
      }
    };

    const handleAbort = async () => {
      if (busy) return;
      if (!abortArmed) {
        abortArmed = true;
        syncChromeFromOverview();
        if (abortTimer) clearTimeout(abortTimer);
        abortTimer = setTimeout(() => {
          abortArmed = false;
          if (overlay.isConnected) syncChromeFromOverview();
        }, 4000);
        return;
      }
      if (abortTimer) {
        clearTimeout(abortTimer);
        abortTimer = null;
      }
      abortArmed = false;
      busy = true;
      setBannerError('');
      syncChromeFromOverview();
      try {
        const res = await callHost('git.abortConflict', reqBase, 15000);
        if (!res?.ok) throw new Error(res?.error || '放弃操作失败');
        if (res.status && typeof applyGitStatusSnapshot === 'function' && convId) {
          applyGitStatusSnapshot(convId, res.status);
        }
        showToast(overview?.mode === 'rebase' ? '已放弃变基并恢复原状' : '已放弃合并并恢复原状');
        closeGitMergeModal();
      } catch (err) {
        setBannerError(err?.message || '放弃操作失败');
      } finally {
        busy = false;
        if (overlay.isConnected) syncChromeFromOverview();
      }
    };

    const syncSessionFromOverview = preserveExisting => {
      const liveSet = new Set((overview?.files || []).map(f => f.path));
      if (!preserveExisting) sessionFiles.clear();
      for (const f of overview?.files || []) {
        sessionFiles.set(f.path, {
          path: f.path,
          xy: f.xy,
          kind: f.kind,
          resolved: false
        });
      }
      if (preserveExisting) {
        for (const item of sessionFiles.values()) {
          if (!liveSet.has(item.path)) item.resolved = true;
        }
      }
    };

    const reloadOverview = async ({ preserveSession = false, reloadActiveFile = false } = {}) => {
      setBannerError('');
      try {
        const res = await callHost('git.conflictOverview', reqBase, 12000);
        if (state.disposed || !overlay.isConnected) return;
        if (!res?.ok) throw new Error(res?.error || '获取冲突状态失败');
        overview = res;
        if (!overview.inProgress) {
          showToast('当前仓库没有待解决的冲突');
          closeGitMergeModal();
          return;
        }
        syncSessionFromOverview(preserveSession);
        syncChromeFromOverview();
        renderFileList();

        const targetPath = (reloadActiveFile && activePath && sessionFiles.has(activePath))
          ? activePath
          : (Array.from(sessionFiles.values()).find(f => !f.resolved)?.path || Array.from(sessionFiles.keys())[0] || '');
        if (targetPath) {
          await loadFile(targetPath);
        } else {
          destroyController();
          stageEl.replaceChildren(el('div', { className: 'aglg-merge-placeholder' }, '全部冲突文件已解决，请确认下方提交信息并完成操作。'));
          updateToolbarControls(null);
        }
      } catch (err) {
        const msg = err?.message || '读取冲突状态失败';
        setBannerError(msg);
        stageEl.replaceChildren(el('div', { className: 'aglg-merge-placeholder' }, msg));
      }
    };

    commitInput.addEventListener('input', () => {
      commitInput.dataset.touched = '1';
    });

    state.activeMergeModal = {
      overlay,
      destroy() {
        loadSeq++;
        if (abortTimer) {
          clearTimeout(abortTimer);
          abortTimer = null;
        }
        destroyController();
      }
    };

    void reloadOverview({ preserveSession: false, reloadActiveFile: false });
  }
