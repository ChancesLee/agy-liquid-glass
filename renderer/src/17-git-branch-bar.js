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

  const DEFAULT_GIT_COMMIT_MODELS = [
    { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)', short: 'Hydrogen Low' },
    { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)', short: 'Hydrogen Med' },
    { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)', short: 'Hydrogen High' },
    { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)', short: 'Neon Med' },
    { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)', short: 'Neon High' },
    { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)', short: 'Sonnet 5.5 Low' }
  ];

  let inFlightGitModelsSync = null;

  function deriveGitCommitModelShort(id, label) {
    const text = String(label || id || '').trim();
    if (!text) return 'Model';
    const compactEffort = text
      .replace(/^Gemini\s+(?:4\s+)?/i, '')
      .replace(/^Claude\s+/i, '')
      .replace(/\s*\(Medium\)\s*/i, ' Med')
      .replace(/\s*\(([^)]+)\)\s*/g, ' $1')
      .replace(/\s+/g, ' ')
      .trim();
    if (compactEffort && compactEffort.length <= 20) return compactEffort;
    const rawId = String(id || '').trim();
    const idShort = rawId
      .replace(/^gemini-(?:4-)?/i, '')
      .replace(/^claude-/i, '')
      .replace(/-medium$/i, ' Med')
      .replace(/-(xhigh|high|low)$/i, (_, eff) => ` ${eff[0].toUpperCase()}${eff.slice(1).toLowerCase()}`)
      .replace(/-/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return idShort || compactEffort.slice(0, 18);
  }

  function getGitCommitModels() {
    const rawItems = Array.isArray(state.agyCli?.modelItems) ? state.agyCli.modelItems : [];
    if (rawItems.length === 0) return DEFAULT_GIT_COMMIT_MODELS;
    const normalized = [];
    const seen = new Set();
    for (const item of rawItems) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const label = String(item.label || id).trim() || id;
      normalized.push({ id, label, short: deriveGitCommitModelShort(id, label) });
    }
    return normalized.length > 0 ? normalized : DEFAULT_GIT_COMMIT_MODELS;
  }

  function resolveGitCommitModelMeta(modelId) {
    const models = getGitCommitModels();
    const cleanId = String(modelId || '').trim();
    if (cleanId) {
      const hit = models.find(m => m.id === cleanId);
      if (hit) return hit;
      return { id: cleanId, label: cleanId, short: deriveGitCommitModelShort(cleanId, cleanId) };
    }
    return models.find(m => m.id === 'gemini-4-hydrogen-low') || models[0] || DEFAULT_GIT_COMMIT_MODELS[0];
  }

  function applySyncedGitCommitModels(statusRes) {
    if (!statusRes || typeof statusRes !== 'object') return false;
    let items = [];
    if (Array.isArray(statusRes.modelItems) && statusRes.modelItems.length > 0) {
      items = statusRes.modelItems
        .filter(item => item && typeof item === 'object' && String(item.id || '').trim())
        .map(item => {
          const id = String(item.id).trim();
          const label = String(item.label || id).trim() || id;
          return { id, label };
        });
    } else if (Array.isArray(statusRes.models) && statusRes.models.length > 0) {
      items = statusRes.models
        .map(id => String(id || '').trim())
        .filter(Boolean)
        .map(id => ({ id, label: id }));
    }
    if (items.length === 0) return false;
    const now = Date.now();
    state.agyCli.modelItems = items;
    state.agyCli.modelsFetchedAt = now;
    if (typeof writeStoredGitCommitModels === 'function') {
      writeStoredGitCommitModels(items, now);
    }
    return true;
  }

  function notifyModelMenusAndBranchPopover() {
    if (state.activeDropdown?.menuEl?.isConnected) {
      state.activeDropdown.menuEl.__aglgRefreshModelMenu?.();
    }
    if (state.activePopover?.kind === 'branch' && state.activePopover.el?.isConnected) {
      state.activePopover.el.__aglgRefreshBranchPopover?.();
    }
  }

  async function syncGitCommitModels({ force = false } = {}) {
    if (state.disposed) return false;
    if (inFlightGitModelsSync) return inFlightGitModelsSync;
    state.agyCli.modelsLoading = true;
    notifyModelMenusAndBranchPopover();
    const task = (async () => {
      try {
        const res = await callHost('cli.status', { force: Boolean(force) }, 15000);
        if (state.disposed) return false;
        state.agyCli.checked = true;
        state.agyCli.installed = Boolean(res?.installed);
        state.agyCli.authenticated = Boolean(res?.authenticated);
        state.agyCli.version = String(res?.version || '');
        state.agyCli.path = String(res?.path || '');
        state.agyCli.installing = Boolean(res?.installing);
        state.agyCli.error = String(res?.installError || '');
        return applySyncedGitCommitModels(res);
      } catch {
        return false;
      } finally {
        state.agyCli.modelsLoading = false;
        inFlightGitModelsSync = null;
        if (!state.disposed) {
          notifyModelMenusAndBranchPopover();
        }
      }
    })();
    inFlightGitModelsSync = task;
    return task;
  }

  function buildBranchIconSlot(svgNode) {
    return el('span', { className: 'aglg-branch-icon-slot', 'aria-hidden': 'true' }, svgNode);
  }

  function buildBranchCommitSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '14', height: '14', className: 'aglg-branch-commit-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('circle', { cx: '8', cy: '8', r: '2.7' }),
      svgEl('path', { d: 'M1.5 8h3.8M10.7 8h3.8' })
    );
  }

  function buildBranchPushSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '14', height: '14', className: 'aglg-branch-push-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M8 10.7V3.3' }),
      svgEl('path', { d: 'M5.2 6.1L8 3.3l2.8 2.8' }),
      svgEl('path', { d: 'M3 12.8h10' })
    );
  }

  function buildBranchCommittingSvg(size = 13, extraClass = '') {
    const cls = extraClass ? `aglg-branch-committing-svg ${extraClass}` : 'aglg-branch-committing-svg';
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: String(size), height: String(size), className: cls, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { className: 'aglg-commit-ring', d: 'M8 2.1a5.9 5.9 0 1 1-4.85 2.54' }),
      svgEl('g', { className: 'aglg-commit-arrow' },
        svgEl('path', { d: 'M8 10.6V5.5' }),
        svgEl('path', { d: 'M5.8 7.6L8 5.4l2.2 2.2' })
      )
    );
  }

  function buildBranchModelChevronSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 12 12', width: '10', height: '10', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M3 4.5L6 7.5L9 4.5' })
    );
  }

  function buildBranchCheckSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 12 12', width: '12', height: '12', class: 'aglg-branch-check', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M2.5 6.2L5 8.7L9.5 3.5' })
    );
  }

  const gitCommitPollTimers = new Map();

  function getSelectedGitRepo(convId) {
    const cid = String(convId || '').trim();
    if (!cid || !state.gitSelectedRepos) return '';
    return String(state.gitSelectedRepos.get(cid) || '').trim();
  }

  function setSelectedGitRepo(convId, repoRoot) {
    const cid = String(convId || '').trim();
    const root = String(repoRoot || '').trim();
    if (!cid || !root || !state.gitSelectedRepos) return;
    setBoundedMapEntry(state.gitSelectedRepos, cid, root, 64);
    if (typeof writeStoredGitSelectedRepos === 'function') {
      writeStoredGitSelectedRepos(state.gitSelectedRepos);
    }
  }

  function getActiveRepoRootForConv(convId, status = null) {
    return String(status?.repoRoot || state.gitBranchCache.get(convId)?.repoRoot || getSelectedGitRepo(convId) || '').trim();
  }

  function resolveGitCommitJobKey(convId, statusOrJob = null) {
    const root = String(statusOrJob?.repoRoot || state.gitBranchCache.get(convId)?.repoRoot || '').trim();
    return root || String(convId || '').trim();
  }

  function getGitCommitJob(convId, status = null) {
    const root = String(status?.repoRoot || state.gitBranchCache.get(convId)?.repoRoot || '').trim();
    if (root && state.gitCommitJobs.has(root)) {
      return state.gitCommitJobs.get(root) || null;
    }
    return state.gitCommitJobs.get(convId) || null;
  }

  function setGitCommitJob(convId, job, status = null) {
    const root = String(job?.repoRoot || status?.repoRoot || state.gitBranchCache.get(convId)?.repoRoot || '').trim();
    const key = root || String(convId || '').trim();
    if (!key) return '';
    if (root && convId && convId !== root) {
      state.gitCommitJobs.delete(convId);
    }
    setBoundedMapEntry(state.gitCommitJobs, key, job, 32);
    return key;
  }

  function deleteGitCommitJob(convId, status = null) {
    const root = String(status?.repoRoot || state.gitBranchCache.get(convId)?.repoRoot || '').trim();
    if (root) state.gitCommitJobs.delete(root);
    if (convId) state.gitCommitJobs.delete(convId);
  }

  function cacheGitBranchStatus(cid, res) {
    if (!cid || !res || typeof res !== 'object') return;
    const now = Date.now();
    const existingCid = state.gitBranchCache.get(cid);
    const sameRepoAsExisting = Boolean(
      existingCid?.repoRoot && res.repoRoot && existingCid.repoRoot === res.repoRoot
    );
    const preserveOwnBranches = Boolean(res.partial)
      && sameRepoAsExisting
      && Array.isArray(existingCid?.branches)
      && existingCid.branches.length > 0
      && (!Array.isArray(res.branches) || res.branches.length === 0);
    const preserveOwnRepos = Boolean(res.partial)
      && Array.isArray(existingCid?.repos)
      && existingCid.repos.length > 0
      && (!Array.isArray(res.repos) || res.repos.length === 0);
    const nextEntry = {
      ...res,
      ...(preserveOwnBranches ? { branches: existingCid.branches } : {}),
      ...(preserveOwnRepos ? { repos: existingCid.repos, isNestedRepo: existingCid.isNestedRepo } : {}),
      _fetchedAt: now
    };
    setBoundedMapEntry(state.gitBranchCache, cid, nextEntry, 64);

    const repoRoot = String(res.repoRoot || '').trim();
    if (res.isGitRepo && repoRoot) {
      for (const [otherCid, otherStatus] of state.gitBranchCache.entries()) {
        if (otherCid === cid || !otherStatus || otherStatus.repoRoot !== repoRoot) continue;
        const preserveOtherBranches = Boolean(res.partial)
          && Array.isArray(otherStatus.branches)
          && otherStatus.branches.length > 0
          && (!Array.isArray(res.branches) || res.branches.length === 0);
        const hasOtherRepos = Array.isArray(otherStatus.repos) && otherStatus.repos.length > 0;
        const nextOtherRepos = hasOtherRepos
          ? otherStatus.repos.map(item => (
              item && item.repoRoot === repoRoot
                ? { ...item, currentBranch: res.currentBranch, detached: Boolean(res.detached) }
                : item
            ))
          : res.repos;
        const nextOtherNested = otherStatus.isNestedRepo !== undefined
          ? otherStatus.isNestedRepo
          : res.isNestedRepo;
        state.gitBranchCache.set(otherCid, {
          ...res,
          ...(preserveOtherBranches ? { branches: otherStatus.branches } : {}),
          ...(nextOtherRepos !== undefined ? { repos: nextOtherRepos } : {}),
          ...(nextOtherNested !== undefined ? { isNestedRepo: nextOtherNested } : {}),
          _fetchedAt: now
        });
      }
    }
  }

  function stopGitCommitPoll(pollKey) {
    const rec = gitCommitPollTimers.get(pollKey);
    if (rec) {
      clearInterval(rec.timer);
      gitCommitPollTimers.delete(pollKey);
    }
  }

  function stopAllGitCommitPolls() {
    for (const key of Array.from(gitCommitPollTimers.keys())) {
      stopGitCommitPoll(key);
    }
  }

  function startGitCommitPoll(convId, jobId, repoRoot = '') {
    let pollKey = resolveGitCommitJobKey(convId, { repoRoot });
    if (!pollKey || !jobId) return;
    if (gitCommitPollTimers.get(pollKey)?.jobId === jobId) return;
    for (const [existingKey, rec] of gitCommitPollTimers.entries()) {
      if (rec?.jobId === jobId || existingKey === pollKey) {
        stopGitCommitPoll(existingKey);
      }
    }
    const rec = { timer: null, jobId, convId };
    const poll = async () => {
      if (state.disposed) {
        stopGitCommitPoll(pollKey);
        return;
      }
      try {
        const res = await callHost(
          'git.smartCommitStatus',
          { conversationId: convId, jobId, ...(repoRoot ? { repoRoot } : {}) },
          8000
        );
        if (state.disposed || gitCommitPollTimers.get(pollKey) !== rec) return;
        const statusRoot = String(res?.status?.repoRoot || res?.job?.repoRoot || repoRoot || '').trim();
        const curSelected = getSelectedGitRepo(convId);
        const cachedRoot = String(state.gitBranchCache.get(convId)?.repoRoot || '').trim();
        const canApplyStatus = (!curSelected || !statusRoot || curSelected === statusRoot)
          && (!cachedRoot || !statusRoot || cachedRoot === statusRoot);
        if (res?.status && canApplyStatus) {
          cacheGitBranchStatus(convId, res.status);
        }
        const jobRepoRoot = String(res?.job?.repoRoot || res?.status?.repoRoot || repoRoot || '').trim();
        if (res?.job) {
          const nextKey = setGitCommitJob(convId, res.job, res.status);
          if (nextKey && nextKey !== pollKey && gitCommitPollTimers.get(pollKey) === rec) {
            gitCommitPollTimers.delete(pollKey);
            gitCommitPollTimers.set(nextKey, rec);
            pollKey = nextKey;
          }
          if (res.job.state === 'done') {
            stopGitCommitPoll(pollKey);
            if (res.job.kind === 'push') {
              const pushedCnt = Number(res.job.pushedCount) || 0;
              showToast(pushedCnt > 0 ? `已推送 ${pushedCnt} 笔提交到远端` : '已推送到远端');
            } else {
              const cnt = res.job.commits?.length || 0;
              showToast(res.job.pushed ? `已按功能提交 ${cnt} 笔并推送到远端` : `已按功能提交 ${cnt} 笔`);
            }
          } else if (res.job.state === 'error') {
            stopGitCommitPoll(pollKey);
            if (res.job.code === 'PUSH_CONFLICT' && typeof openGitMergeModal === 'function') {
              showToast('远端存在冲突，已打开冲突解决面板', true);
              void openGitMergeModal({ convId, repoRoot: jobRepoRoot });
            } else {
              showToast(res.job.error || (res.job.failedPhase === 'pushing' ? '推送远端失败' : '后台提交未完成'), true);
            }
          }
        }
        if (res?.status || res?.job) {
          syncAllBranchBars();
        }
        if (state.activePopover?.kind === 'branch' && state.activePopover.el?.isConnected) {
          const popConvId = state.activePopover.convId;
          const popRepoRoot = String(state.gitBranchCache.get(popConvId)?.repoRoot || '').trim();
          if (popConvId === convId || (jobRepoRoot && popRepoRoot === jobRepoRoot)) {
            state.activePopover.el.__aglgRefreshBranchPopover?.();
          }
        }
      } catch {}
    };
    rec.timer = setInterval(() => {
      void poll();
    }, 1500);
    gitCommitPollTimers.set(pollKey, rec);
  }

  function positionModelSideMenu(menuEl, triggerBtn) {
    const popEl = triggerBtn?.closest?.('.aglg-branch-popover') || null;
    const anchorRect = (popEl || triggerBtn).getBoundingClientRect();
    const trigRect = triggerBtn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 8;
    const menuRect = menuEl.getBoundingClientRect();
    const menuW = menuRect.width || 244;
    const menuH = menuRect.height || 260;

    menuEl.style.top = '';
    menuEl.style.bottom = '';
    menuEl.style.left = '';

    const leftCandidate = anchorRect.left - gap - menuW;
    const rightCandidate = anchorRect.right + gap;
    if (popEl && leftCandidate >= 12) {
      menuEl.dataset.aglgPlacement = 'left';
      menuEl.style.left = `${Math.round(leftCandidate)}px`;
      const bottomOffset = Math.max(12, Math.min(vh - menuH - 12, vh - anchorRect.bottom));
      menuEl.style.bottom = `${Math.round(bottomOffset)}px`;
    } else if (popEl && rightCandidate + menuW <= vw - 12) {
      menuEl.dataset.aglgPlacement = 'right';
      menuEl.style.left = `${Math.round(rightCandidate)}px`;
      const bottomOffset = Math.max(12, Math.min(vh - menuH - 12, vh - anchorRect.bottom));
      menuEl.style.bottom = `${Math.round(bottomOffset)}px`;
    } else {
      menuEl.dataset.aglgPlacement = 'top';
      const fallbackLeft = Math.max(12, Math.min(vw - menuW - 12, trigRect.left));
      menuEl.style.left = `${Math.round(fallbackLeft)}px`;
      menuEl.style.bottom = `${Math.max(12, Math.round(vh - trigRect.top + 6))}px`;
    }
  }

  function openBranchModelMenu(triggerBtn, onSelect) {
    if (state.activeDropdown?.triggerEl === triggerBtn) {
      closeDropdown();
      return;
    }
    closeDropdown(true);
    triggerBtn.setAttribute('aria-expanded', 'true');

    const titleEl = el('span', { className: 'aglg-branch-model-menu-title' }, '提交模型');
    const refreshBtn = el('button', {
      type: 'button',
      className: 'aglg-branch-model-refresh-btn no-focus-ring',
      title: '从 agy models 实时同步模型列表',
      onClick: ev => {
        ev.stopPropagation();
        void syncGitCommitModels({ force: true });
      }
    }, '刷新');
    const headEl = el('div', { className: 'aglg-branch-model-menu-head' }, titleEl, refreshBtn);
    const listEl = el('div', { className: 'aglg-branch-model-menu-list', role: 'listbox', 'aria-label': '选择智能提交模型' });

    const menuEl = el('div', {
      className: 'aglg-dropdown-menu aglg-branch-model-menu',
      'data-aglg-root': 'dropdown',
      'data-aglg-placement': 'left',
      onClick: ev => ev.stopPropagation()
    }, headEl, listEl);

    const renderModelMenu = (scrollToSelected = false) => {
      if (!menuEl.isConnected) return;
      const models = getGitCommitModels();
      const selectedId = resolveGitCommitModelMeta(state.gitCommitModel).id;
      const loading = Boolean(state.agyCli?.modelsLoading);
      const hasLive = Array.isArray(state.agyCli?.modelItems) && state.agyCli.modelItems.length > 0;
      if (loading) {
        titleEl.textContent = '同步模型中...';
      } else if (hasLive) {
        titleEl.textContent = `提交模型 · ${models.length}`;
      } else if (state.agyCli?.checked && !state.agyCli.installed) {
        titleEl.textContent = '默认模型（未检测到 CLI）';
      } else if (state.agyCli?.checked && !state.agyCli.authenticated) {
        titleEl.textContent = '默认模型（CLI 未登录）';
      } else {
        titleEl.textContent = '提交模型';
      }
      refreshBtn.disabled = loading;
      refreshBtn.textContent = loading ? '同步中' : '刷新';

      let selectedRow = null;
      const rows = models.map(item => {
        const isSelected = item.id === selectedId;
        const row = el('button', {
          type: 'button',
          className: 'aglg-dropdown-item',
          role: 'option',
          'aria-selected': isSelected ? 'true' : 'false',
          title: item.id !== item.label ? `${item.label}\n${item.id}` : item.label,
          onClick: ev => {
            ev.stopPropagation();
            state.gitCommitModel = item.id;
            if (typeof writeStoredGitCommitModel === 'function') {
              writeStoredGitCommitModel(item.id);
            }
            closeDropdown();
            onSelect?.(item);
          }
        },
          el('span', { className: 'aglg-dropdown-label' }, item.label),
          isSelected ? buildBranchCheckSvg() : null
        );
        if (isSelected) selectedRow = row;
        return row;
      });
      listEl.replaceChildren(...rows);
      positionModelSideMenu(menuEl, triggerBtn);
      if (scrollToSelected && selectedRow) {
        requestAnimationFrame(() => {
          if (selectedRow.isConnected) selectedRow.scrollIntoView({ block: 'nearest' });
        });
      }
    };

    menuEl.__aglgRefreshModelMenu = () => renderModelMenu(false);

    document.body.append(menuEl);
    renderModelMenu(true);
    state.activeDropdown = { triggerEl: triggerBtn, menuEl };

    const lastSyncedAt = Number(state.agyCli?.modelsFetchedAt) || 0;
    if (!lastSyncedAt || Date.now() - lastSyncedAt > 30_000) {
      void syncGitCommitModels({ force: true });
    }
  }

  function openBranchRepoMenu(triggerBtn, repos, selectedRepoRoot, onSelect) {
    if (state.activeDropdown?.triggerEl === triggerBtn) {
      closeDropdown();
      return;
    }
    closeDropdown(true);
    triggerBtn.setAttribute('aria-expanded', 'true');

    const menuEl = el('div', {
      className: 'aglg-dropdown-menu',
      role: 'listbox',
      'data-aglg-root': 'dropdown',
      'aria-label': '切换子仓库'
    }, ...repos.map(item => {
      const isSelected = Boolean(selectedRepoRoot && item.repoRoot === selectedRepoRoot);
      const branchText = item.detached
        ? `游离 HEAD (${item.currentBranch || 'HEAD'})`
        : (item.currentBranch || 'HEAD');
      return el('button', {
        type: 'button',
        className: 'aglg-dropdown-item aglg-branch-repo-menu-item',
        role: 'option',
        'aria-selected': isSelected ? 'true' : 'false',
        onClick: ev => {
          ev.stopPropagation();
          closeDropdown();
          onSelect?.(item);
        }
      },
        el('span', { className: 'aglg-branch-repo-option' },
          el('span', { className: 'aglg-branch-repo-option-name' }, item.repoName || item.repoRoot),
          el('span', { className: 'aglg-branch-repo-option-branch' }, branchText)
        ),
        isSelected ? buildBranchCheckSvg() : null
      );
    }));

    document.body.append(menuEl);
    const rect = triggerBtn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    menuEl.style.minWidth = `${Math.max(204, Math.min(280, Math.round(rect.width + 24)))}px`;
    menuEl.style.maxWidth = `${Math.max(204, Math.min(320, vw - 24))}px`;
    const menuRect = menuEl.getBoundingClientRect();
    const left = Math.max(12, Math.min(vw - menuRect.width - 12, rect.left));
    menuEl.style.left = `${Math.round(left)}px`;
    const spaceAbove = rect.top - 12;
    const placeTop = spaceAbove >= Math.min(menuRect.height, 260) + 8 || spaceAbove > vh - rect.bottom - 12;
    if (placeTop) {
      menuEl.dataset.aglgPlacement = 'top';
      menuEl.style.bottom = `${Math.max(12, Math.round(vh - rect.top + 6))}px`;
    } else {
      menuEl.dataset.aglgPlacement = 'bottom';
      menuEl.style.top = `${Math.max(12, Math.round(rect.bottom + 6))}px`;
    }

    state.activeDropdown = { triggerEl: triggerBtn, menuEl };
  }

  var branchBoxObservers;

  function getBranchBoxObservers() {
    if (!branchBoxObservers) branchBoxObservers = new Map();
    return branchBoxObservers;
  }

  function clearBranchClearance(rootEl) {
    if (!rootEl) return;
    if (rootEl.matches?.('.surface-composer-card')) {
      if (rootEl.style?.getPropertyValue('--aglg-branch-clearance')) {
        rootEl.style.removeProperty('--aglg-branch-clearance');
      }
      return;
    }
    for (const card of rootEl.querySelectorAll?.('.surface-composer-card') || []) {
      if (card.style?.getPropertyValue('--aglg-branch-clearance')) {
        card.style.removeProperty('--aglg-branch-clearance');
      }
    }
  }

  function clearMergedQueueClearance(rootEl) {
    if (!rootEl) return;
    const cards = rootEl.matches?.('[data-testid="queued-messages-card"]')
      ? [rootEl]
      : rootEl.querySelectorAll?.('[data-testid="queued-messages-card"]') || [];
    for (const card of cards) {
      if (card.style?.getPropertyValue('--aglg-branch-merged-clearance')) {
        card.style.removeProperty('--aglg-branch-merged-clearance');
      }
      if (card.dataset.aglgBranchMerged !== undefined) {
        delete card.dataset.aglgBranchMerged;
      }
    }
  }

  function disconnectBranchBoxObserver(hostBox) {
    if (!branchBoxObservers) return;
    const rec = branchBoxObservers.get(hostBox);
    if (!rec) return;
    if (rec.rafId !== null) cancelAnimationFrame(rec.rafId);
    rec.mo?.disconnect();
    rec.ro?.disconnect();
    branchBoxObservers.delete(hostBox);
  }

  function disconnectAllBranchBoxObservers() {
    if (!branchBoxObservers) return;
    for (const hostBox of Array.from(branchBoxObservers.keys())) {
      disconnectBranchBoxObserver(hostBox);
    }
  }

  function syncBranchBarLayout(bar, { inRaf = false } = {}) {
    if (!bar) return;
    const hostBox = bar.closest?.('[data-testid="agent-input-box"]') || bar.closest?.('.surface-composer');
    clearBranchClearance(hostBox || document);

    const inputBox = bar.closest?.('[data-testid="agent-input-box"]');
    const queueCard = (bar.isConnected && !bar.hidden && inputBox)
      ? inputBox.querySelector('[data-testid="queued-messages-card"]')
      : null;

    if (!bar.isConnected || bar.hidden || !queueCard) {
      if (bar.dataset.aglgMerged !== undefined) delete bar.dataset.aglgMerged;
      if (bar.style.getPropertyValue('--aglg-branch-merged-top')) bar.style.removeProperty('--aglg-branch-merged-top');
      if (bar.style.getPropertyValue('--aglg-branch-merged-right')) bar.style.removeProperty('--aglg-branch-merged-right');
      clearMergedQueueClearance(hostBox);
      return;
    }

    const measureAndApply = () => {
      if (!bar.isConnected || bar.hidden || !queueCard.isConnected || !inputBox.isConnected) return;
      const boxRect = inputBox.getBoundingClientRect();
      const cardRect = queueCard.getBoundingClientRect();
      if (boxRect.width <= 0 || cardRect.height <= 0 || cardRect.width <= 0) {
        if (bar.dataset.aglgMerged !== undefined) delete bar.dataset.aglgMerged;
        if (bar.style.getPropertyValue('--aglg-branch-merged-top')) bar.style.removeProperty('--aglg-branch-merged-top');
        if (bar.style.getPropertyValue('--aglg-branch-merged-right')) bar.style.removeProperty('--aglg-branch-merged-right');
        clearMergedQueueClearance(inputBox);
        return;
      }

      const headerEl = queueCard.firstElementChild || queueCard;
      const headerRect = headerEl.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();
      const barH = barRect.height || 22;
      const barW = barRect.width || 84;
      const headerRightGap = headerRect.width > 0
        ? (boxRect.right - headerRect.right)
        : ((boxRect.right - cardRect.right) + 12);

      const topPx = Math.max(2, Math.round((headerRect.top - boxRect.top) + (headerRect.height - barH) / 2));
      const rightPx = Math.max(12, Math.round(headerRightGap - 2));
      const clearancePx = Math.max(64, Math.ceil(barW) + 6);

      const nextTop = `${topPx}px`;
      const nextRight = `${rightPx}px`;
      const nextClearance = `${clearancePx}px`;

      if (bar.dataset.aglgMerged !== '1') bar.dataset.aglgMerged = '1';
      if (bar.style.getPropertyValue('--aglg-branch-merged-top') !== nextTop) {
        bar.style.setProperty('--aglg-branch-merged-top', nextTop);
      }
      if (bar.style.getPropertyValue('--aglg-branch-merged-right') !== nextRight) {
        bar.style.setProperty('--aglg-branch-merged-right', nextRight);
      }
      if (queueCard.style.getPropertyValue('--aglg-branch-merged-clearance') !== nextClearance) {
        queueCard.style.setProperty('--aglg-branch-merged-clearance', nextClearance);
      }
      if (queueCard.dataset.aglgBranchMerged !== '1') {
        queueCard.dataset.aglgBranchMerged = '1';
      }

      const triggerBtn = bar.querySelector('.aglg-branch-trigger');
      if (
        triggerBtn
        && state.activePopover?.kind === 'branch'
        && state.activePopover.anchorEl === triggerBtn
        && state.activePopover.el?.isConnected
      ) {
        positionBranchPopover(state.activePopover.el, triggerBtn);
      }
    };

    measureAndApply();
    if (!inRaf) requestAnimationFrame(measureAndApply);
  }

  function ensureBranchBoxObserver(hostBox) {
    const map = getBranchBoxObservers();
    if (!hostBox || !hostBox.matches?.('[data-testid="agent-input-box"]') || map.has(hostBox)) {
      return;
    }
    const rec = {
      rafId: null,
      mo: null,
      ro: null
    };
    const scheduleSync = () => {
      if (rec.rafId !== null || state.disposed) return;
      rec.rafId = requestAnimationFrame(() => {
        rec.rafId = null;
        if (!hostBox.isConnected) {
          disconnectBranchBoxObserver(hostBox);
          return;
        }
        const bar = hostBox.querySelector(':scope > [data-aglg-root="branch-bar"]');
        if (bar) syncBranchBarLayout(bar, { inRaf: true });
        else clearMergedQueueClearance(hostBox);
      });
    };

    rec.mo = new MutationObserver(mutations => {
      for (const m of mutations) {
        const targetEl = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
        if (targetEl?.closest?.('[data-aglg-root="branch-bar"]')) continue;
        scheduleSync();
        break;
      }
    });
    rec.mo.observe(hostBox, { childList: true, subtree: true });

    if (typeof ResizeObserver === 'function') {
      rec.ro = new ResizeObserver(scheduleSync);
      rec.ro.observe(hostBox);
    }

    map.set(hostBox, rec);
  }

  function clearGitRetryTimer() {
    if (gitRetryTimer != null) {
      clearTimeout(gitRetryTimer);
      gitRetryTimer = null;
    }
  }

  function removeBranchBars() {
    clearGitRetryTimer();
    if (state.activePopover?.kind === 'branch') {
      closePopover(true);
    }
    disconnectAllBranchBoxObservers();
    for (const node of document.querySelectorAll('[data-aglg-root="branch-bar"]')) {
      node.remove();
    }
    clearMergedQueueClearance(document);
    clearBranchClearance(document);
  }

  function applyBranchBarState(bar, convId) {
    const status = state.gitBranchCache.get(convId);
    if (!status) {
      bar.hidden = true;
      syncBranchBarLayout(bar);
      return false;
    }
    if (!status.isGitRepo) {
      bar.hidden = true;
      syncBranchBarLayout(bar);
      if (status.reason === 'no-workspace' && (Date.now() - (status._fetchedAt || 0)) > 2000) {
        return false;
      }
      return true;
    }
    const btn = bar.querySelector('.aglg-branch-trigger');
    const repoTagEl = bar.querySelector('.aglg-branch-repo-tag');
    const labelEl = bar.querySelector('.aglg-branch-label');
    const dotEl = bar.querySelector('.aglg-branch-dirty-dot');
    const committingEl = bar.querySelector('.aglg-branch-committing-badge');
    const multiRepos = Array.isArray(status.repos) && status.repos.length > 1;
    if (repoTagEl) {
      const repoTagText = multiRepos ? (status.repoName || '') : '';
      if (repoTagEl.textContent !== repoTagText) repoTagEl.textContent = repoTagText;
      repoTagEl.hidden = !repoTagText;
    }
    const labelText = status.detached
      ? `游离 HEAD (${status.currentBranch})`
      : (status.currentBranch || 'HEAD');
    if (labelEl && labelEl.textContent !== labelText) {
      labelEl.textContent = labelText;
    }
    const dirty = Number(status.dirtyCount) > 0;
    const ahead = Number(status.aheadCount) || 0;
    const conflict = status.conflict?.inProgress ? status.conflict : null;
    const activeJob = getGitCommitJob(convId, status);
    const isCommitting = activeJob?.state === 'running';
    const hasPushError = activeJob?.state === 'error' && activeJob?.failedPhase === 'pushing';
    if (dotEl) {
      dotEl.hidden = !(conflict || dirty || ahead > 0 || hasPushError) || isCommitting;
      if (conflict || hasPushError) dotEl.dataset.state = 'error';
      else delete dotEl.dataset.state;
    }
    if (committingEl) committingEl.hidden = !isCommitting;
    if (btn) {
      if (isCommitting) btn.dataset.committing = '1';
      else delete btn.dataset.committing;
      const doneCnt = Array.isArray(activeJob?.commits) ? activeJob.commits.length : 0;
      let tip = `${status.repoName || 'Git'} · 当前分支 ${labelText}`;
      if (conflict) {
        const modeTxt = conflict.mode === 'rebase'
          ? (conflict.totalSteps > 0 ? `变基冲突 ${conflict.step || 1}/${conflict.totalSteps}` : '变基冲突')
          : '合并冲突';
        const cntTxt = conflict.unmergedCount > 0 ? `（${conflict.unmergedCount} 个文件待解决）` : '';
        tip = `${status.repoName || 'Git'} · ${modeTxt}${cntTxt}，点击打开解决面板`;
      } else if (isCommitting) {
        if (activeJob?.phase === 'pushing') {
          tip = `${status.repoName || 'Git'} · 正在推送到远端...`;
        } else if (doneCnt > 0) {
          tip = `${status.repoName || 'Git'} · 正在提交并推送（已提交 ${doneCnt} 笔）...`;
        } else {
          tip = `${status.repoName || 'Git'} · 正在按功能提交并推送...`;
        }
      } else if (hasPushError) {
        tip = `${status.repoName || 'Git'} · 推送失败，点击重试推送`;
      } else if (dirty) {
        tip = `${status.repoName || 'Git'} · 当前分支 ${labelText} · ${status.dirtyCount} 项未提交修改`;
      } else if (ahead > 0) {
        tip = `${status.repoName || 'Git'} · 当前分支 ${labelText} · ${ahead} 笔本地提交待推送`;
      }
      if (btn.title !== tip) btn.title = tip;
      btn.setAttribute('aria-label', `切换 Git 分支，当前：${labelText}`);
    }
    bar.hidden = false;
    syncBranchBarLayout(bar);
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

    if (branchBoxObservers) {
      for (const hostBox of Array.from(branchBoxObservers.keys())) {
        if (!hostBox.isConnected) disconnectBranchBoxObserver(hostBox);
      }
    }

    let needFetch = false;
    for (const composer of document.querySelectorAll('.surface-composer')) {
      const card = composer.querySelector(':scope > .surface-composer-card') || composer.querySelector('.surface-composer-card');
      const inputBox = composer.closest('[data-testid="agent-input-box"]');
      const hostBox = inputBox || composer;
      const existingBars = hostBox.querySelectorAll('[data-aglg-root="branch-bar"]');

      if (!card || !card.querySelector('[data-testid="model-selector-trigger"]')) {
        for (const n of existingBars) n.remove();
        clearBranchClearance(hostBox);
        clearMergedQueueClearance(hostBox);
        if (inputBox) disconnectBranchBoxObserver(inputBox);
        continue;
      }
      if (composer.querySelector('[data-testid="branch-pill-trigger"]')) {
        for (const n of existingBars) n.remove();
        clearBranchClearance(hostBox);
        clearMergedQueueClearance(hostBox);
        if (inputBox) disconnectBranchBoxObserver(inputBox);
        continue;
      }
      const convId = detectConversationId(card);
      if (!convId || !UUID_RE.test(convId)) {
        for (const n of existingBars) n.remove();
        clearBranchClearance(hostBox);
        clearMergedQueueClearance(hostBox);
        if (inputBox) disconnectBranchBoxObserver(inputBox);
        continue;
      }

      clearBranchClearance(card);

      let bar = hostBox.querySelector(':scope > [data-aglg-root="branch-bar"]');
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
          el('span', { className: 'aglg-branch-repo-tag', hidden: true }, ''),
          el('span', { className: 'aglg-branch-label' }, ''),
          el('span', { className: 'aglg-branch-dirty-dot', hidden: true }),
          el('span', { className: 'aglg-branch-committing-badge', hidden: true, title: '正在按功能提交并推送...' }, buildBranchCommittingSvg(13)),
          buildBranchChevronSvg()
        );

        bar = el('div', {
          className: 'aglg-branch-toolbar no-focus-agent-input',
          'data-aglg-root': 'branch-bar',
          'data-conv-id': convId,
          'data-aglg-mount': inputBox ? 'box' : 'composer',
          hidden: true
        }, triggerBtn);

        if (inputBox) inputBox.append(bar);
        else composer.prepend(bar);
      } else {
        if (bar.dataset.convId !== convId) bar.dataset.convId = convId;
        bar.dataset.aglgMount = inputBox ? 'box' : 'composer';
        const existingBtn = bar.querySelector('.aglg-branch-trigger');
        if (existingBtn && !existingBtn.querySelector('.aglg-branch-repo-tag')) {
          const repoTag = el('span', { className: 'aglg-branch-repo-tag', hidden: true }, '');
          const labelNode = existingBtn.querySelector('.aglg-branch-label');
          if (labelNode) labelNode.before(repoTag);
          else existingBtn.prepend(repoTag);
        }
        if (existingBtn && !existingBtn.querySelector('.aglg-branch-committing-badge')) {
          const committingBadge = el('span', {
            className: 'aglg-branch-committing-badge',
            hidden: true,
            title: '正在按功能提交并推送...'
          }, buildBranchCommittingSvg(13));
          const dotNode = existingBtn.querySelector('.aglg-branch-dirty-dot');
          if (dotNode) dotNode.after(committingBadge);
          else existingBtn.append(committingBadge);
        }
        if (inputBox) {
          if (bar.parentElement !== inputBox || bar.nextElementSibling) inputBox.append(bar);
        } else if (bar.parentElement !== composer || bar.previousElementSibling) {
          composer.prepend(bar);
        }
      }

      if (inputBox) ensureBranchBoxObserver(inputBox);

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
    let lastFooterSig = '';
    let errMsg = '';
    let errCode = '';
    let errFromJob = false;

    const repoNameEl = el('span', { className: 'aglg-branch-repo-name' }, 'Git 仓库');
    const repoStaticEl = el('span', { className: 'aglg-branch-repo-left' }, buildBranchIconSlot(buildBranchFolderSvg()), repoNameEl);
    const repoSwitchNameEl = el('span', { className: 'aglg-branch-repo-name' }, 'Git 仓库');
    const repoSwitcherBtn = el('button', {
      type: 'button',
      className: 'aglg-branch-repo-switcher no-focus-ring',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false',
      title: '切换工作区子仓库',
      hidden: true,
      onClick: ev => {
        ev.stopPropagation();
        if (busy) return;
        const curStatus = state.gitBranchCache.get(convId);
        const repos = Array.isArray(curStatus?.repos) ? curStatus.repos : [];
        if (repos.length <= 1) return;
        openBranchRepoMenu(repoSwitcherBtn, repos, curStatus?.repoRoot || getSelectedGitRepo(convId), item => {
          if (!item?.repoRoot || item.repoRoot === curStatus?.repoRoot) return;
          setSelectedGitRepo(convId, item.repoRoot);
          creating = false;
          draftName = '';
          errMsg = '';
          errCode = '';
          errFromJob = false;
          cacheGitBranchStatus(convId, {
            isGitRepo: true,
            repoRoot: item.repoRoot,
            repoName: item.repoName || '',
            currentBranch: item.currentBranch || 'HEAD',
            detached: Boolean(item.detached),
            dirtyCount: 0,
            hasUpstream: false,
            aheadCount: 0,
            behindCount: 0,
            branches: [],
            isNestedRepo: true,
            repos,
            partial: true
          });
          syncAllBranchBars();
          renderContent(false);
          if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
          void refreshActiveGitBranch(true);
        });
      }
    }, buildBranchIconSlot(buildBranchFolderSvg()), repoSwitchNameEl, buildBranchModelChevronSvg());
    const repoDirtyEl = el('span', { className: 'aglg-branch-repo-dirty', hidden: true }, '');
    const repoRowEl = el('div', { className: 'aglg-branch-repo-row' },
      repoStaticEl,
      repoSwitcherBtn,
      repoDirtyEl
    );

    const conflictBannerEl = el('div', { className: 'aglg-branch-conflict-banner', hidden: true });
    const errorEl = el('div', { className: 'aglg-branch-error', hidden: true });
    const listEl = el('div', { className: 'aglg-branch-list', role: 'group', 'aria-label': '本地分支列表' });
    const sectionEl = el('div', { className: 'aglg-branch-section' }, repoRowEl, conflictBannerEl, errorEl, listEl);

    const footerEl = el('div', { className: 'aglg-branch-footer', hidden: true });

    const popEl = el('div', {
      className: 'aglg-popover aglg-branch-popover no-focus-agent-input',
      'data-aglg-root': 'popover',
      role: 'dialog',
      'aria-label': '切换或新建 Git 分支',
      onClick: ev => ev.stopPropagation()
    }, sectionEl, footerEl);

    function renderBranchError(msg, code) {
      if (!msg) {
        errorEl.textContent = '';
        errorEl.hidden = true;
        return;
      }
      if ((code === 'CLI_NOT_INSTALLED' || code === 'CLI_NOT_AUTH') && typeof openSettingsTab === 'function') {
        errorEl.replaceChildren(
          el('span', null, msg),
          el('button', {
            type: 'button',
            className: 'aglg-branch-error-link no-focus-ring',
            onClick: ev => {
              ev.stopPropagation();
              closePopover(true);
              openSettingsTab();
            }
          }, code === 'CLI_NOT_INSTALLED' ? '去设置安装' : '去设置登录')
        );
      } else {
        errorEl.textContent = msg;
      }
      errorEl.hidden = false;
    }

    function renderContent(focusInline = false, allowDetached = false) {
      if (!allowDetached && !popEl.isConnected) return;
      const status = state.gitBranchCache.get(convId);
      const repos = Array.isArray(status?.repos) ? status.repos : [];
      const canSwitchRepo = Boolean(status?.isGitRepo && repos.length > 1);
      const displayRepoName = status?.repoName || 'Git 仓库';
      repoStaticEl.hidden = canSwitchRepo;
      repoNameEl.textContent = displayRepoName;
      repoSwitcherBtn.hidden = !canSwitchRepo;
      repoSwitchNameEl.textContent = displayRepoName;
      repoSwitcherBtn.disabled = busy;
      const dirty = Number(status?.dirtyCount) || 0;
      const ahead = Number(status?.aheadCount) || 0;
      if (status?.isGitRepo && dirty > 0) {
        repoDirtyEl.textContent = `${dirty} 项未提交`;
        repoDirtyEl.hidden = false;
      } else if (status?.isGitRepo && ahead > 0) {
        repoDirtyEl.textContent = `${ahead} 笔待推送`;
        repoDirtyEl.hidden = false;
      } else {
        repoDirtyEl.textContent = '';
        repoDirtyEl.hidden = true;
      }

      const conflict = status?.conflict?.inProgress ? status.conflict : null;
      if (conflict) {
        const isRebase = conflict.mode === 'rebase';
        const modeLabel = isRebase
          ? (conflict.totalSteps > 0 ? `变基冲突 ${conflict.step || 1}/${conflict.totalSteps}` : '变基冲突')
          : (conflict.mode === 'cherry-pick' ? '挑选冲突' : '合并冲突');
        const subLabel = conflict.unmergedCount > 0
          ? `${conflict.unmergedCount} 个文件待解决`
          : '全部文件已解决，可完成操作';
        conflictBannerEl.replaceChildren(
          el('div', { className: 'aglg-branch-conflict-info' },
            el('span', { className: 'aglg-branch-conflict-title' }, modeLabel),
            el('span', { className: 'aglg-branch-conflict-sub' }, subLabel)
          ),
          el('div', { className: 'aglg-branch-conflict-actions' },
            el('button', {
              type: 'button',
              className: 'aglg-branch-conflict-btn is-primary no-focus-ring',
              disabled: busy,
              onClick: ev => {
                ev.stopPropagation();
                const activeRepoRoot = getActiveRepoRootForConv(convId, status);
                closePopover(true);
                if (typeof openGitMergeModal === 'function') {
                  void openGitMergeModal({ convId, repoRoot: activeRepoRoot });
                }
              }
            }, '解决冲突'),
            el('button', {
              type: 'button',
              className: 'aglg-branch-conflict-btn no-focus-ring',
              disabled: busy,
              onClick: ev => {
                ev.stopPropagation();
                void runAbortConflictAction();
              }
            }, '放弃')
          )
        );
        conflictBannerEl.hidden = false;
      } else {
        conflictBannerEl.replaceChildren();
        conflictBannerEl.hidden = true;
      }

      renderBranchError(errMsg, errCode);

      const branches = Array.isArray(status?.branches) ? status.branches : [];
      const listNodes = [];
      if (!status || (status.isGitRepo && status.partial && branches.length === 0)) {
        listNodes.push(el('div', { className: 'aglg-branch-empty' }, '正在读取仓库分支...'));
      } else if (!status.isGitRepo) {
        listNodes.push(el('div', { className: 'aglg-branch-empty' }, '当前会话工作区未检测到 Git 仓库'));
      } else if (branches.length === 0) {
        listNodes.push(el('div', { className: 'aglg-branch-empty' }, '暂无本地分支'));
      } else {
        for (const item of branches) {
          const isCur = Boolean(item.current);
          const mergeBtn = !isCur && !conflict
            ? el('button', {
                type: 'button',
                className: 'aglg-branch-item-merge-btn no-focus-ring',
                title: `将 ${item.name} 合并到当前分支`,
                disabled: busy,
                onClick: ev => {
                  ev.stopPropagation();
                  if (busy) return;
                  void runMergeBranchAction(item.name);
                }
              }, '合并')
            : null;
          const rowBtn = el('button', {
            type: 'button',
            className: `aglg-branch-item no-focus-ring${isCur ? ' is-current' : ''}`,
            ...(isCur ? { 'aria-current': 'true' } : {}),
            disabled: busy || Boolean(conflict && !isCur),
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
              buildBranchIconSlot(buildGitBranchSvg()),
              el('span', { className: 'aglg-branch-item-name' }, item.name)
            ),
            isCur ? buildBranchCheckSvg() : null
          );
          if (mergeBtn) {
            listNodes.push(
              el('div', { className: 'aglg-branch-item-row' }, rowBtn, mergeBtn)
            );
          } else {
            listNodes.push(rowBtn);
          }
        }
      }
      listEl.replaceChildren(...listNodes);

      if (status?.isGitRepo) {
        footerEl.hidden = false;
        if (!creating) {
          const footerNodes = [];
          let job = getGitCommitJob(convId, status);
          if (job?.state === 'done' && (dirty > 0 || ahead > 0)) {
            deleteGitCommitJob(convId, status);
            job = null;
          } else if (job?.state === 'error' && job.failedPhase === 'pushing' && !status.partial && status.hasUpstream && ahead === 0 && dirty === 0) {
            deleteGitCommitJob(convId, status);
            job = null;
          }

          if (errFromJob && job?.state !== 'error') {
            errMsg = '';
            errCode = '';
            errFromJob = false;
          }
          if (job?.state === 'error' && (!errMsg || errFromJob)) {
            errMsg = job.error || (job.failedPhase === 'pushing' ? '推送远端失败' : '后台提交未完成');
            errCode = job.code || '';
            errFromJob = true;
          }
          renderBranchError(errMsg, errCode);

          const isRunning = job?.state === 'running';
          const isDone = job?.state === 'done';
          const isPushErr = job?.state === 'error' && job?.failedPhase === 'pushing';
          const canPushOnly = dirty === 0 && !status.detached && (ahead > 0 || isPushErr);
          const modelMetaForFooter = resolveGitCommitModelMeta(state.gitCommitModel);
          const jobCommitsLen = Array.isArray(job?.commits) ? job.commits.length : 0;
          const footerSig = [
            'normal',
            busy ? '1' : '0',
            conflict ? 'conflict' : 'ok',
            isRunning
              ? `run:${job?.phase || 'analyzing'}:${jobCommitsLen}:${Number(job?.totalPlanned) || 0}:${job?.commits?.[0]?.subject || ''}:${ahead}:${job?.model || ''}`
              : (isDone
                ? `done:${job?.kind || ''}:${job?.pushed ? '1' : '0'}:${jobCommitsLen}:${Number(job?.pushedCount) || 0}:${Number(job?.initialDirtyCount) || 0}`
                : (dirty > 0
                  ? `idle:${job?.state === 'error' ? 'err' : 'ok'}:${modelMetaForFooter.id}:${modelMetaForFooter.short}:${modelMetaForFooter.label}`
                  : (canPushOnly
                    ? `push:${isPushErr ? 'err' : 'ok'}:${ahead}:${jobCommitsLen}`
                    : 'clean')))
          ].join('|');

          if (footerSig !== lastFooterSig || footerEl.childElementCount === 0) {
            if (conflict) {
              // Suppress commit/push controls while merge/rebase conflict is active
            } else if (isRunning) {
              const commits = Array.isArray(job.commits) ? job.commits : [];
              const latestCommit = commits[0];
              const totalPlanned = Number(job.totalPlanned) || 0;
              const phase = job.phase || 'analyzing';
              const shortModel = resolveGitCommitModelMeta(job.model).short;
              let runTitle = '正在提交中...';
              let runSub = `使用 ${shortModel} 静默分组中`;
              if (phase === 'analyzing') {
                runTitle = '正在分析变更...';
                runSub = `使用 ${shortModel} 静默分组中`;
              } else if (phase === 'committing') {
                runTitle = totalPlanned > 0
                  ? `正在提交 (${commits.length}/${totalPlanned})`
                  : (commits.length > 0 ? `正在提交 (${commits.length} 笔)` : '正在提交中...');
                runSub = latestCommit?.subject || `按功能拆分执行中`;
              } else if (phase === 'pushing') {
                runTitle = '正在推送到远端...';
                if (commits.length > 0) {
                  runSub = `已完成 ${commits.length} 笔提交`;
                } else if (ahead > 0) {
                  runSub = `正在推送 ${ahead} 笔本地提交`;
                } else {
                  runSub = '正在同步远端仓库';
                }
              }
              footerNodes.push(
                el('div', { className: 'aglg-branch-commit-row', 'data-state': 'running' },
                  buildBranchIconSlot(buildBranchCommittingSvg(14, 'aglg-branch-commit-icon')),
                  el('span', { className: 'aglg-branch-create-copy' },
                    el('span', { className: 'aglg-branch-create-title' }, runTitle),
                    el('span', { className: 'aglg-branch-create-desc aglg-branch-commit-sub' }, runSub)
                  )
                )
              );
            } else if (isDone) {
              let doneTitle = '';
              let doneSub = '';
              if (job.kind === 'push') {
                const pushedCnt = Number(job.pushedCount) || 0;
                doneTitle = '已推送到远端';
                doneSub = pushedCnt > 0 ? `已同步 ${pushedCnt} 笔本地提交` : '当前分支已与远端同步';
              } else {
                const cnt = job.commits?.length || 0;
                doneTitle = job.pushed ? `已提交 ${cnt} 笔并推送` : `已提交 ${cnt} 笔`;
                doneSub = `${job.initialDirtyCount || 0} 项变更已完成`;
              }
              footerNodes.push(
                el('div', { className: 'aglg-branch-commit-row', 'data-state': 'done' },
                  buildBranchIconSlot(buildBranchCheckSvg()),
                  el('span', { className: 'aglg-branch-create-copy' },
                    el('span', { className: 'aglg-branch-create-title' }, doneTitle),
                    el('span', { className: 'aglg-branch-create-desc aglg-branch-commit-sub' }, doneSub)
                  )
                )
              );
            } else if (dirty > 0) {
              const modelMeta = modelMetaForFooter;
              const modelBtn = el('button', {
                type: 'button',
                className: 'aglg-branch-model-trigger no-focus-ring',
                'aria-haspopup': 'listbox',
                'aria-expanded': 'false',
                disabled: busy,
                title: `当前模型：${modelMeta.label}`,
                onClick: ev => {
                  ev.stopPropagation();
                  if (busy) return;
                  openBranchModelMenu(modelBtn, () => {
                    renderContent(false);
                    if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
                  });
                }
              }, el('span', { className: 'aglg-branch-model-label' }, modelMeta.short), buildBranchModelChevronSvg());

              const submitCommitBtn = el('button', {
                type: 'button',
                className: 'aglg-branch-commit-btn no-focus-ring',
                disabled: busy,
                onClick: ev => {
                  ev.stopPropagation();
                  if (busy) return;
                  void startSmartCommitAction();
                }
              }, job?.state === 'error' ? '重试提交' : '立即提交');

              footerNodes.push(
                el('div', { className: 'aglg-branch-commit-row', 'data-state': 'idle' },
                  buildBranchIconSlot(buildBranchCommitSvg()),
                  el('span', { className: 'aglg-branch-create-copy' },
                    modelBtn
                  ),
                  submitCommitBtn
                )
              );
            } else if (canPushOnly) {
              const committedCnt = Array.isArray(job?.commits) ? job.commits.length : 0;
              const pushTitle = isPushErr ? '推送未完成' : '推送到远端';
              let pushSub = '同步当前分支到远端';
              if (ahead > 0) {
                pushSub = `${ahead} 笔本地提交待推送`;
              } else if (committedCnt > 0) {
                pushSub = `已完成 ${committedCnt} 笔本地提交`;
              }
              const pushBtn = el('button', {
                type: 'button',
                className: 'aglg-branch-commit-btn no-focus-ring',
                disabled: busy,
                onClick: ev => {
                  ev.stopPropagation();
                  if (busy) return;
                  void startGitPushAction();
                }
              }, isPushErr ? '重试推送' : '立即推送');

              footerNodes.push(
                el('div', { className: 'aglg-branch-commit-row', 'data-state': isPushErr ? 'error' : 'push' },
                  buildBranchIconSlot(buildBranchPushSvg()),
                  el('span', { className: 'aglg-branch-create-copy' },
                    el('span', { className: 'aglg-branch-create-title' }, pushTitle),
                    el('span', { className: 'aglg-branch-create-desc aglg-branch-commit-sub' }, pushSub)
                  ),
                  pushBtn
                )
              );
            }

            const actionBtn = el('button', {
              type: 'button',
              className: 'aglg-branch-create-action no-focus-ring',
              disabled: busy || Boolean(conflict),
              onClick: ev => {
                ev.stopPropagation();
                if (busy) return;
                closeDropdown(true);
                creating = true;
                errMsg = '';
                errCode = '';
                errFromJob = false;
                renderContent(true);
                positionBranchPopover(popEl, triggerBtn);
              }
            },
              buildBranchIconSlot(buildBranchForkSvg()),
              el('span', { className: 'aglg-branch-create-copy' },
                el('span', { className: 'aglg-branch-create-title' }, '新建并切换分支'),
                el('span', { className: 'aglg-branch-create-desc' }, '基于当前提交创建新的本地分支')
              )
            );
            footerNodes.push(actionBtn);
            lastFooterSig = footerSig;
            footerEl.replaceChildren(...footerNodes);
          }
        } else {
          lastFooterSig = '';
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
        lastFooterSig = '';
        footerEl.replaceChildren();
        footerEl.hidden = true;
      }
    }

    async function startSmartCommitAction() {
      if (busy) return;
      closeDropdown(true);
      busy = true;
      errMsg = '';
      errCode = '';
      errFromJob = false;
      const curStatus = state.gitBranchCache.get(convId);

      try {
        const selectedModel = resolveGitCommitModelMeta(state.gitCommitModel).id;
        setGitCommitJob(convId, {
          jobId: '',
          kind: 'smart-commit',
          repoRoot: curStatus?.repoRoot || '',
          model: selectedModel,
          phase: 'analyzing',
          failedPhase: '',
          state: 'running',
          commits: [],
          startedAt: Date.now()
        }, curStatus);
        syncAllBranchBars();
        renderContent(false);
        if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);

        const activeRepoRoot = getActiveRepoRootForConv(convId, curStatus);
        const res = await callHost('git.smartCommit', {
          conversationId: convId,
          model: selectedModel,
          ...(activeRepoRoot ? { repoRoot: activeRepoRoot } : {})
        }, 20000);
        if (res?.ok && res.job) {
          if (res.status) {
            cacheGitBranchStatus(convId, res.status);
          }
          setGitCommitJob(convId, res.job, res.status);
          syncAllBranchBars();
          startGitCommitPoll(convId, res.job.jobId, res.job.repoRoot || res.status?.repoRoot || curStatus?.repoRoot || '');
          busy = false;
          renderContent(false);
          if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
          return;
        }
        deleteGitCommitJob(convId, curStatus);
        errCode = res?.code || '';
        errMsg = res?.error || '启动智能提交失败';
      } catch (err) {
        deleteGitCommitJob(convId, curStatus);
        errCode = '';
        const rawErr = String(err?.message || '');
        errMsg = /Unknown RPC method:\s*git\.smartCommit/i.test(rawErr)
          ? '后台服务尚未加载新接口，请在插件管理中关闭再重新开启 Vantage 插件后重试'
          : (rawErr || '启动智能提交失败');
      }
      syncAllBranchBars();
      busy = false;
      renderContent(false);
      if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
    }

    async function startGitPushAction() {
      if (busy) return;
      closeDropdown(true);
      busy = true;
      errMsg = '';
      errCode = '';
      errFromJob = false;
      const curStatus = state.gitBranchCache.get(convId);
      const prevJob = getGitCommitJob(convId, curStatus);
      const prevCommits = Array.isArray(prevJob?.commits) ? prevJob.commits.slice() : [];
      setGitCommitJob(convId, {
        jobId: '',
        kind: 'push',
        repoRoot: curStatus?.repoRoot || '',
        branch: curStatus?.currentBranch || '',
        phase: 'pushing',
        failedPhase: '',
        state: 'running',
        commits: prevCommits,
        aheadCount: Number(curStatus?.aheadCount) || 0,
        startedAt: Date.now()
      }, curStatus);
      syncAllBranchBars();
      renderContent(false);
      if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);

      try {
        const activeRepoRoot = getActiveRepoRootForConv(convId, curStatus);
        const res = await callHost('git.push', {
          conversationId: convId,
          ...(activeRepoRoot ? { repoRoot: activeRepoRoot } : {})
        }, 20000);
        if (res?.ok && res.job) {
          if (res.status) {
            cacheGitBranchStatus(convId, res.status);
          }
          setGitCommitJob(convId, res.job, res.status);
          syncAllBranchBars();
          startGitCommitPoll(convId, res.job.jobId, res.job.repoRoot || res.status?.repoRoot || curStatus?.repoRoot || '');
          busy = false;
          renderContent(false);
          if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
          return;
        }
        deleteGitCommitJob(convId, curStatus);
        errCode = res?.code || '';
        errMsg = res?.error || '启动推送失败';
      } catch (err) {
        deleteGitCommitJob(convId, curStatus);
        errCode = '';
        const rawErr = String(err?.message || '');
        errMsg = /Unknown RPC method:\s*git\.push/i.test(rawErr)
          ? '后台服务尚未加载新接口，请在插件管理中关闭再重新开启 Vantage 插件后重试'
          : (rawErr || '启动推送失败');
      }
      syncAllBranchBars();
      busy = false;
      renderContent(false);
      if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
    }

    async function runMergeBranchAction(sourceBranch) {
      if (busy) return;
      busy = true;
      errMsg = '';
      errCode = '';
      errFromJob = false;
      renderContent(false);
      try {
        const activeRepoRoot = getActiveRepoRootForConv(convId);
        const res = await callHost('git.merge', {
          conversationId: convId,
          branch: sourceBranch,
          ...(activeRepoRoot ? { repoRoot: activeRepoRoot } : {})
        }, 30000);
        if (res?.status) {
          cacheGitBranchStatus(convId, res.status);
          syncAllBranchBars();
        }
        if (res?.ok && res.conflicted) {
          closePopover(true);
          showToast(`合并 ${sourceBranch} 存在冲突，已打开解决面板`, true);
          if (typeof openGitMergeModal === 'function') {
            void openGitMergeModal({ convId, repoRoot: res.status?.repoRoot || activeRepoRoot });
          }
          return;
        }
        if (res?.ok && res.merged) {
          closePopover(true);
          showToast(`已将 ${sourceBranch} 合并到 ${res.status?.currentBranch || '当前分支'}`);
          return;
        }
        errMsg = res?.error || '合并分支失败';
        errCode = res?.code || '';
      } catch (err) {
        const rawErr = String(err?.message || '');
        errMsg = /Unknown RPC method:\s*git\.merge/i.test(rawErr)
          ? '后台服务尚未加载新接口，请在插件管理中关闭再重新开启 Vantage 插件后重试'
          : (rawErr || '合并分支失败');
      }
      busy = false;
      renderContent(false);
      if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
    }

    async function runAbortConflictAction() {
      if (busy) return;
      busy = true;
      errMsg = '';
      errCode = '';
      errFromJob = false;
      renderContent(false);
      try {
        const activeRepoRoot = getActiveRepoRootForConv(convId);
        const res = await callHost('git.abortConflict', {
          conversationId: convId,
          ...(activeRepoRoot ? { repoRoot: activeRepoRoot } : {})
        }, 15000);
        if (res?.ok && res.status) {
          cacheGitBranchStatus(convId, res.status);
          syncAllBranchBars();
          showToast('已放弃冲突操作并恢复原状');
          busy = false;
          renderContent(false);
          if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
          return;
        }
        errMsg = res?.error || '放弃操作失败';
      } catch (err) {
        errMsg = err?.message || '放弃操作失败';
      }
      busy = false;
      renderContent(false);
      if (popEl.isConnected) positionBranchPopover(popEl, triggerBtn);
    }

    async function runBranchAction(kind, targetName) {
      if (busy) return;
      busy = true;
      errMsg = '';
      renderContent(false);
      try {
        const method = kind === 'create' ? 'git.createBranch' : 'git.checkout';
        const activeRepoRoot = getActiveRepoRootForConv(convId);
        const res = await callHost(method, {
          conversationId: convId,
          branch: targetName,
          ...(activeRepoRoot ? { repoRoot: activeRepoRoot } : {})
        }, 10000);
        if (res?.ok && res.status) {
          cacheGitBranchStatus(convId, res.status);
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

    renderContent(false, true);
    positionBranchPopover(popEl, triggerBtn);
    document.body.append(popEl);
    state.activePopover = { kind: 'branch', anchorEl: triggerBtn, convId, el: popEl };
    void refreshActiveGitBranch(true);
    const lastModelsAt = Number(state.agyCli?.modelsFetchedAt) || 0;
    if (!lastModelsAt || Date.now() - lastModelsAt > 60_000) {
      void syncGitCommitModels({ force: false });
    }
  }

  var inFlightGitFastRepoByConv;
  var inFlightGitFullRepoByConv;
  var gitFetchSeqByConv;
  var gitFullSeqByConv;
  var gitRetryTimer;

  function scheduleGitBranchRetry(delayMs = 2500) {
    if (state.disposed || gitRetryTimer != null) return;
    gitRetryTimer = setTimeout(() => {
      gitRetryTimer = null;
      if (!state.disposed && isPluginUiActive()) {
        void refreshActiveGitBranch(true);
      }
    }, delayMs);
  }

  function applyGitStatusSnapshot(cid, res) {
    if (state.disposed || !res || typeof res !== 'object') return;
    cacheGitBranchStatus(cid, res);
    const repoRoot = String(res.repoRoot || '').trim();
    const jobSnapshot = res.activeCommitJob;
    if (res.isGitRepo && jobSnapshot?.state === 'running' && jobSnapshot.jobId) {
      setGitCommitJob(cid, jobSnapshot, res);
      startGitCommitPoll(cid, jobSnapshot.jobId, jobSnapshot.repoRoot || repoRoot);
    } else if (res.isGitRepo && jobSnapshot?.state === 'error' && jobSnapshot.failedPhase === 'pushing') {
      setGitCommitJob(cid, jobSnapshot, res);
    } else if (res.isGitRepo) {
      const existing = getGitCommitJob(cid, res);
      if (
        existing?.state === 'error'
        && existing.failedPhase === 'pushing'
        && !res.partial
        && res.hasUpstream
        && Number(res.aheadCount) === 0
        && Number(res.dirtyCount) === 0
      ) {
        deleteGitCommitJob(cid, res);
      } else if (
        existing?.state === 'done'
        && (Number(res.dirtyCount) > 0 || Number(res.aheadCount) > 0)
        && (Date.now() - (existing.finishedAt || 0) > 2000)
      ) {
        deleteGitCommitJob(cid, res);
      }
    }
    syncAllBranchBars();
    if (state.activePopover?.kind === 'branch' && state.activePopover.el?.isConnected) {
      const popConvId = state.activePopover.convId;
      const popRepoRoot = String(state.gitBranchCache.get(popConvId)?.repoRoot || '').trim();
      if (popConvId === cid || (repoRoot && popRepoRoot === repoRoot)) {
        state.activePopover.el.__aglgRefreshBranchPopover?.();
      }
    }
  }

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

    if (!inFlightGitFastRepoByConv) inFlightGitFastRepoByConv = new Map();
    if (!inFlightGitFullRepoByConv) inFlightGitFullRepoByConv = new Map();
    if (!gitFetchSeqByConv) gitFetchSeqByConv = new Map();
    if (!gitFullSeqByConv) gitFullSeqByConv = new Map();

    state.lastGitFetchMs = now;
    const tasks = [];

    for (const cid of convIds) {
      const desiredRepoRoot = getSelectedGitRepo(cid);
      const inFlightFull = inFlightGitFullRepoByConv.get(cid);
      if (inFlightFull && inFlightFull.repoRoot === desiredRepoRoot) continue;

      const seq = (gitFetchSeqByConv.get(cid) || 0) + 1;
      gitFetchSeqByConv.set(cid, seq);
      const cached = state.gitBranchCache.get(cid);
      const needFast = !cached
        || (cached.isGitRepo === false && cached.reason === 'no-workspace')
        || Boolean(desiredRepoRoot && cached.repoRoot !== desiredRepoRoot);
      const reqBase = {
        conversationId: cid,
        ...(desiredRepoRoot ? { repoRoot: desiredRepoRoot } : {})
      };

      const inFlightFast = inFlightGitFastRepoByConv.get(cid);
      if (needFast && (!inFlightFast || inFlightFast.repoRoot !== desiredRepoRoot)) {
        inFlightGitFastRepoByConv.set(cid, { repoRoot: desiredRepoRoot, seq });
        tasks.push(
          callHost('git.status', { ...reqBase, fast: true }, 4000)
            .then(fastRes => {
              if (state.disposed || state.gitRpcUnsupported) return;
              if (desiredRepoRoot && getSelectedGitRepo(cid) !== desiredRepoRoot) return;
              if ((gitFullSeqByConv.get(cid) || 0) >= seq) return;
              if (fastRes && typeof fastRes === 'object' && fastRes.isGitRepo) {
                applyGitStatusSnapshot(cid, fastRes);
              }
            })
            .catch(err => {
              if (/Unknown RPC method/i.test(String(err?.message || ''))) {
                state.gitRpcUnsupported = true;
                removeBranchBars();
              }
            })
            .finally(() => {
              if (inFlightGitFastRepoByConv.get(cid)?.seq === seq) {
                inFlightGitFastRepoByConv.delete(cid);
              }
            })
        );
      }

      inFlightGitFullRepoByConv.set(cid, { repoRoot: desiredRepoRoot, seq });
      tasks.push(
        callHost('git.status', { ...reqBase, fast: false }, 12000)
          .then(fullRes => {
            if (state.disposed || state.gitRpcUnsupported) return;
            if (desiredRepoRoot && getSelectedGitRepo(cid) !== desiredRepoRoot) return;
            if ((gitFullSeqByConv.get(cid) || 0) > seq) return;
            gitFullSeqByConv.set(cid, seq);
            applyGitStatusSnapshot(cid, fullRes);
          })
          .catch(err => {
            if (/Unknown RPC method/i.test(String(err?.message || ''))) {
              state.gitRpcUnsupported = true;
              removeBranchBars();
              return;
            }
            const curCached = state.gitBranchCache.get(cid);
            if (!curCached || !curCached.isGitRepo) {
              scheduleGitBranchRetry(2500);
            }
          })
          .finally(() => {
            if (inFlightGitFullRepoByConv.get(cid)?.seq === seq) {
              inFlightGitFullRepoByConv.delete(cid);
            }
          })
      );
    }

    if (tasks.length) {
      await Promise.allSettled(tasks);
    }
  }
