  // ---------------------------------------------------------------------------
  // Native Auto-Updater Download Progress Overlay
  // ---------------------------------------------------------------------------
  const UPDATE_DOWNLOADING_RE = /^(?:Downloading Update|正在下载更新)$/i;
  const UPDATE_AVAILABLE_RE = /^(?:Update Available|Download Update|有可用更新|下载更新)$/i;
  const UPDATE_READY_RE = /^(?:Restart to Update|重启以更新)$/i;

  function formatUpdateBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 KB';
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatUpdateSpeed(bps) {
    const n = Number(bps) || 0;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB/s`;
    if (n >= 1024) return `${Math.round(n / 1024)} KB/s`;
    return '';
  }

  function formatUpdateEta(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s <= 0) return '';
    if (s < 60) return `${s}秒`;
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}分${String(rem).padStart(2, '0')}秒`;
  }

  function readHostUpdateButtonText(btn) {
    const parts = [];
    const walk = node => {
      if (!node) return;
      if (node.nodeType === 3) {
        parts.push(node.nodeValue || '');
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.dataset?.aglgRoot === 'update-progress') return;
      for (const child of node.childNodes) walk(child);
    };
    walk(btn);
    return parts.join('').replace(/\s+/g, ' ').trim();
  }

  function findHostUpdateButtons() {
    const downloadingBtns = [];
    const availableBtns = [];
    const readyBtns = [];
    for (const btn of document.querySelectorAll('button, [role="button"]')) {
      if (btn.closest('[data-aglg-root], [data-main-content-body="true"]')) continue;
      const text = readHostUpdateButtonText(btn);
      if (!text) continue;
      if (UPDATE_DOWNLOADING_RE.test(text)) {
        downloadingBtns.push(btn);
      } else if (UPDATE_AVAILABLE_RE.test(text)) {
        availableBtns.push(btn);
      } else if (UPDATE_READY_RE.test(text)) {
        readyBtns.push(btn);
      }
    }
    return { downloadingBtns, availableBtns, readyBtns };
  }

  function restoreUpdateButtonTitle(btn) {
    if (btn.dataset.aglgOrigTitle === undefined) return;
    const orig = btn.dataset.aglgOrigTitle;
    if (orig) btn.setAttribute('title', orig);
    else btn.removeAttribute('title');
    delete btn.dataset.aglgOrigTitle;
  }

  function saveUpdateButtonTitle(btn, nextTitle) {
    if (btn.dataset.aglgOrigTitle === undefined) {
      btn.dataset.aglgOrigTitle = btn.getAttribute('title') || '';
    }
    if (btn.getAttribute('title') !== nextTitle) {
      btn.setAttribute('title', nextTitle);
    }
  }

  function buildDownloadingTooltip(status) {
    if (!status || status.state !== 'downloading') {
      return '正在读取 Antigravity 更新下载进度…';
    }
    const ver = status.version ? ` ${status.version}` : '';
    const speed = formatUpdateSpeed(status.bytesPerSecond);
    const eta = status.etaSeconds > 0 ? formatUpdateEta(status.etaSeconds) : '';
    const parts = [];
    if (status.totalBytes > 0 && typeof status.percent === 'number') {
      parts.push(`Antigravity${ver} 更新下载中：${formatUpdateBytes(status.downloadedBytes)} / ${formatUpdateBytes(status.totalBytes)} (${status.percent}%)`);
    } else if (status.downloadedBytes > 0) {
      parts.push(`Antigravity${ver} 更新下载中：已下载 ${formatUpdateBytes(status.downloadedBytes)}`);
    } else {
      parts.push(`Antigravity${ver} 正在准备下载更新…`);
    }
    if (speed) parts.push(speed);
    if (eta) parts.push(`预计剩余 ${eta}`);
    return parts.join(' · ');
  }

  function buildDownloadingBadgeText(status) {
    if (!status || status.state !== 'downloading') return '';
    const speed = formatUpdateSpeed(status.bytesPerSecond);
    if (typeof status.percent === 'number' && status.totalBytes > 0) {
      const dlMb = Math.round(status.downloadedBytes / 1048576);
      const totMb = Math.round(status.totalBytes / 1048576);
      return `${status.percent}% · ${dlMb}/${totMb} MB${speed ? ` · ${speed}` : ''}`;
    }
    if (status.downloadedBytes > 0) {
      return `${formatUpdateBytes(status.downloadedBytes)}${speed ? ` · ${speed}` : ''}`;
    }
    return '准备中…';
  }

  function syncUpdatePolling(hasDownloadingBtn) {
    const shouldPoll = Boolean(
      isPluginUiActive()
      && !document.hidden
      && (hasDownloadingBtn || state.updateStatus?.state === 'downloading')
    );
    if (shouldPoll && !state.updatePollTimer) {
      void refreshUpdaterStatus();
      state.updatePollTimer = setInterval(() => void refreshUpdaterStatus(), 1000);
    } else if (!shouldPoll && state.updatePollTimer) {
      clearInterval(state.updatePollTimer);
      state.updatePollTimer = null;
    }
  }

  async function refreshUpdaterStatus() {
    if (state.disposed || document.hidden || state.updateFetching) return;
    if (Date.now() < state.updateRpcBackoffUntil) return;
    state.updateFetching = true;
    try {
      const res = await callHost('updater.status', {}, 3000);
      if (state.disposed || !res) return;
      state.updateStatus = res;
      renderUpdaterProgress();
    } catch (err) {
      if (/Unknown RPC method/i.test(err?.message || '')) {
        state.updateRpcBackoffUntil = Date.now() + 15_000;
      }
    } finally {
      state.updateFetching = false;
    }
  }

  function renderUpdaterProgress() {
    if (state.disposed) return;
    if (!isPluginUiActive()) {
      teardownUpdaterProgress();
      return;
    }

    const { downloadingBtns, availableBtns } = findHostUpdateButtons();
    const downloadingSet = new Set(downloadingBtns);
    const availableSet = new Set(availableBtns);
    const status = state.updateStatus;
    const hasErrorTip = Boolean(status?.state === 'error' && status.errorReason);

    for (const node of document.querySelectorAll('[data-aglg-update-btn], [data-aglg-orig-title]')) {
      if (!downloadingSet.has(node)) {
        delete node.dataset.aglgUpdateBtn;
        node.style.removeProperty('--aglg-update-pct');
        for (const badge of node.querySelectorAll('[data-aglg-root="update-progress"]')) {
          badge.remove();
        }
        if (!(hasErrorTip && availableSet.has(node))) {
          restoreUpdateButtonTitle(node);
        }
      }
    }

    for (const btn of downloadingBtns) {
      btn.dataset.aglgUpdateBtn = 'downloading';
      if (status?.state === 'downloading' && typeof status.percent === 'number') {
        btn.style.setProperty('--aglg-update-pct', `${status.percent}%`);
      } else {
        btn.style.removeProperty('--aglg-update-pct');
      }

      let badge = btn.querySelector(':scope > [data-aglg-root="update-progress"]');
      if (!badge) {
        badge = el('span', {
          className: 'aglg-update-badge',
          'data-aglg-root': 'update-progress'
        });
        btn.append(badge);
      }
      const badgeText = buildDownloadingBadgeText(status);
      badge.hidden = !badgeText;
      if (badge.textContent !== badgeText) {
        badge.textContent = badgeText;
      }
      saveUpdateButtonTitle(btn, buildDownloadingTooltip(status));
    }

    if (hasErrorTip) {
      const tip = `上次更新下载失败：${status.errorReason}（点击重试）`;
      for (const btn of availableBtns) {
        saveUpdateButtonTitle(btn, tip);
      }
    }

    if (
      status?.state === 'error'
      && status.errorAt > state.updateSessionStartedAt
      && status.errorAt !== state.lastUpdateErrorToastAt
      && (Date.now() - status.errorAt) < 120_000
    ) {
      state.lastUpdateErrorToastAt = status.errorAt;
      const reason = status.errorReason || status.errorCode || '网络中断';
      const bytesHint = status.downloadedBytes > 0 ? `（已下 ${formatUpdateBytes(status.downloadedBytes)}）` : '';
      showToast(`更新下载中断：${reason}${bytesHint}`, true);
    }

    syncUpdatePolling(downloadingBtns.length > 0);
  }

  globalThis.__aglgApplyUpdateStatus = payload => {
    if (state.disposed || !payload || typeof payload !== 'object') return;
    state.updateStatus = payload;
    renderUpdaterProgress();
  };

  function mountUpdaterProgress() {
    renderUpdaterProgress();
  }

  function teardownUpdaterProgress() {
    if (state.updatePollTimer) {
      clearInterval(state.updatePollTimer);
      state.updatePollTimer = null;
    }
    for (const badge of document.querySelectorAll('[data-aglg-root="update-progress"]')) {
      badge.remove();
    }
    for (const node of document.querySelectorAll('[data-aglg-update-btn], [data-aglg-orig-title]')) {
      delete node.dataset.aglgUpdateBtn;
      node.style.removeProperty('--aglg-update-pct');
      restoreUpdateButtonTitle(node);
    }
  }
