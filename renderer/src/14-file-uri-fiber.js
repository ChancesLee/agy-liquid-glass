  // ---------------------------------------------------------------------------
  // File Link Preview (Single Click -> Side Panel) & Context Menu (Right Click)
  // ---------------------------------------------------------------------------
  const OFFICE_PREVIEW_EXTS = new Set(['.docx', '.doc', '.xlsx', '.xls', '.pptx', '.ppt', '.rtf', '.odt']);
  const POSIX_FS_ROOT_RE = /^\/(?:Users|home|var|tmp|private|Volumes|opt|etc|usr|mnt|srv|root|Applications)\//;

  function encodePathSegments(segments) {
    return segments.map(seg => encodeURIComponent(seg)).join('/');
  }

  function normalizeLocalFileUri(raw) {
    if (typeof raw !== 'string') return '';
    let input = raw.trim();
    if (!input) return '';

    if (/^file:/i.test(input)) {
      let normalized = input;
      if (/^file:\/{1,2}(?:[a-zA-Z]:|[a-zA-Z]%3A)/i.test(normalized)) {
        normalized = normalized.replace(/^file:\/{1,2}/i, 'file:///');
      } else if (/^file:[^/]/i.test(normalized)) {
        normalized = normalized.replace(/^file:/i, 'file:///');
      }
      try {
        const parsed = new URL(normalized);
        if (parsed.protocol === 'file:') {
          parsed.hash = '';
          parsed.search = '';
          return parsed.href;
        }
      } catch {
        return normalized.split('#')[0].split('?')[0];
      }
      return '';
    }

    if (/^[a-z][a-z0-9+.-]*:/i.test(input) && !/^[a-zA-Z]:[\\/]/.test(input)) {
      return '';
    }

    const stripped = input.split('#')[0].split('?')[0];

    // Windows UNC path: \\server\share\dir\file
    if (/^\\\\[^\\]+\\[^\\]+/.test(stripped)) {
      const parts = stripped.replace(/^\\+/, '').split(/[\\/]+/).filter(Boolean);
      if (parts.length >= 2) {
        const [host, ...rest] = parts;
        return `file://${host}/${encodePathSegments(rest)}`;
      }
      return '';
    }

    // Windows drive path: C:\dir\file or C:/dir/file
    if (/^[a-zA-Z]:[\\/]/.test(stripped)) {
      const slashPath = stripped.replace(/\\/g, '/');
      const drive = slashPath.slice(0, 2).toUpperCase();
      const rest = slashPath.slice(3).split('/').filter(Boolean);
      return `file:///${drive}/${encodePathSegments(rest)}`;
    }

    // POSIX absolute local filesystem path (exclude app routes like /c/... or /settings)
    if (POSIX_FS_ROOT_RE.test(stripped)) {
      const rest = stripped.replace(/^\/+/, '').split('/').filter(Boolean);
      return `file:///${encodePathSegments(rest)}`;
    }

    return '';
  }

  function decodeFileUriToPath(uri) {
    const normalized = normalizeLocalFileUri(uri);
    if (!normalized) return '';
    const isWin = detectOsPlatform() === 'windows';
    try {
      const u = new URL(normalized);
      if (u.protocol !== 'file:') return '';
      if (u.hostname && u.hostname !== 'localhost') {
        const uncRest = decodeURIComponent(u.pathname).replace(/^\/+/, '');
        return isWin
          ? `\\\\${u.hostname}\\${uncRest.replace(/\//g, '\\')}`
          : `//${u.hostname}/${uncRest}`;
      }
      let p = decodeURIComponent(u.pathname);
      if (/^\/[a-zA-Z]:/.test(p)) {
        p = p.slice(1);
        return isWin ? p.replace(/\//g, '\\') : p;
      }
      return p;
    } catch {
      let clean = normalized.replace(/^file:\/\//i, '').split('#')[0].split('?')[0];
      try {
        clean = decodeURIComponent(clean);
      } catch {}
      if (/^\/[a-zA-Z]:/.test(clean)) {
        clean = clean.slice(1);
        return isWin ? clean.replace(/\//g, '\\') : clean;
      }
      return clean;
    }
  }

  function getFileExt(uriOrPath) {
    const clean = String(uriOrPath || '').split('#')[0].split('?')[0];
    const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
    const base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
    const dot = base.lastIndexOf('.');
    return dot > 0 ? base.slice(dot).toLowerCase() : '';
  }

  function getFileBaseName(uriOrPath) {
    const clean = decodeFileUriToPath(uriOrPath) || String(uriOrPath || '').split('#')[0].split('?')[0];
    const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
    return lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  }

  function fmtFileSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function detectOsPlatform() {
    const ua = (navigator.userAgent || '').toLowerCase();
    if (ua.includes('mac')) return 'macos';
    if (ua.includes('win')) return 'windows';
    return 'linux';
  }

  function getRevealMenuLabel() {
    const os = detectOsPlatform();
    if (os === 'macos') return '在访达中显示';
    if (os === 'windows') return '在文件资源管理器中显示';
    return '在文件管理器中显示';
  }

  const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico', '.avif']);

  function isImageUri(uriOrPath) {
    return IMAGE_EXTS.has(getFileExt(uriOrPath));
  }

  function clearToastState(immediate = true) {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    if (state.toastCloseTimer) {
      clearTimeout(state.toastCloseTimer);
      state.toastCloseTimer = null;
    }
    if (typeof state.toastSyncCleanup === 'function') {
      try { state.toastSyncCleanup(); } catch {}
      state.toastSyncCleanup = null;
    }
    const existingToast = state.toastEl;
    const existingHost = state.toastHostEl;
    if (existingToast && immediate) {
      existingToast.remove();
    } else if (existingToast) {
      dismissAnimatedEl(existingToast, { immediate: true });
    }
    state.toastEl = null;
    if (existingHost && immediate) {
      existingHost.remove();
      state.toastHostEl = null;
    }
    if (immediate) {
      for (const node of document.querySelectorAll('[data-aglg-root="toast"]')) {
        node.remove();
      }
      state.toastHostEl = null;
    }
  }

  function isElementVisibleBox(node, minW = 1, minH = 1) {
    if (!node || !node.isConnected) return false;
    const cs = getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const rect = node.getBoundingClientRect();
    return rect.width >= minW && rect.height >= minH;
  }

  function resolveToastAnchor() {
    // Fullscreen overlay or modal dialog covering viewport -> dock drawer cleanly at top center
    const blockers = document.querySelectorAll(
      '.aglg-gallery-overlay, .aglg-merge-overlay, .aglg-shell, .aglg-office-preview, [role="dialog"]:not(.aglg-popover), [role="alertdialog"], .agy-dialog'
    );
    for (const blocker of blockers) {
      if (isElementVisibleBox(blocker, 80, 60)) {
        return { mode: 'top', anchorEl: null, hostBox: null, card: null, hasQueue: false };
      }
    }

    const cards = Array.from(document.querySelectorAll('.surface-composer-card'));
    const visibleCards = [];
    for (const card of cards) {
      if (card.closest('.aglg-shell, [role="dialog"], [role="alertdialog"], .agy-dialog')) continue;
      if (isElementVisibleBox(card, 120, 24)) visibleCards.push(card);
    }
    if (visibleCards.length === 0) {
      return { mode: 'top', anchorEl: null, hostBox: null, card: null, hasQueue: false };
    }

    const activeEl = document.activeElement;
    let card = visibleCards.find(c => activeEl && c.contains(activeEl)) || visibleCards[visibleCards.length - 1];
    const hostBox = card.closest('[data-testid="agent-input-box"]') || null;

    let anchorEl = card;
    let hasQueue = false;
    if (hostBox) {
      let topQueueCard = null;
      let minTop = Infinity;
      for (const qCard of hostBox.querySelectorAll('[data-testid="queued-messages-card"]')) {
        if (!isElementVisibleBox(qCard, 40, 12)) continue;
        const qRect = qCard.getBoundingClientRect();
        if (qRect.top < minTop) {
          minTop = qRect.top;
          topQueueCard = qCard;
        }
      }
      if (topQueueCard) {
        anchorEl = topQueueCard;
        hasQueue = true;
      }
    }

    return { mode: 'composer', anchorEl, hostBox, card, hasQueue };
  }

  function positionToastHost(hostEl, anchor) {
    if (!hostEl || !hostEl.isConnected) return;
    const applyTopPlacement = () => {
      hostEl.dataset.aglgPlacement = 'top';
      hostEl.dataset.aglgHasQueue = '0';
      hostEl.style.removeProperty('--aglg-toast-x');
      hostEl.style.removeProperty('--aglg-toast-y');
      hostEl.style.removeProperty('max-width');
      hostEl.style.removeProperty('transition');
    };

    if (!anchor || anchor.mode !== 'composer' || !anchor.anchorEl?.isConnected) {
      applyTopPlacement();
      return;
    }

    const rect = anchor.anchorEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || rect.top < 42 || rect.bottom > window.innerHeight + 40) {
      applyTopPlacement();
      return;
    }

    const idealCenter = rect.left + rect.width / 2;
    const availWidth = Math.floor(Math.min(rect.width - 28, window.innerWidth - 32));
    if (availWidth < 120) {
      applyTopPlacement();
      return;
    }
    const maxPillWidth = Math.min(460, availWidth);

    const wasComposer =
      hostEl.dataset.aglgPlacement === 'composer' &&
      Boolean(hostEl.style.getPropertyValue('--aglg-toast-x'));
    if (!wasComposer) {
      hostEl.style.transition = 'none';
    }

    hostEl.dataset.aglgPlacement = 'composer';
    // Include .aglg-toast-host horizontal padding (20px * 2) under border-box
    hostEl.style.maxWidth = `${maxPillWidth + 40}px`;

    const toastEl = hostEl.querySelector('.aglg-toast');
    const pillWidth = toastEl ? Math.min(maxPillWidth, Math.ceil(toastEl.offsetWidth)) : maxPillWidth;
    const toastLeft = idealCenter - pillWidth / 2;
    const toastRight = idealCenter + pillWidth / 2;

    let anchorTop = rect.top;

    // Lift vertically above overlapping top-edge attached controls instead of pushing horizontally left
    if (anchor.hostBox && !anchor.hasQueue) {
      const branchBar = anchor.hostBox.querySelector('[data-aglg-root="branch-bar"]');
      const branchTrigger = branchBar && !branchBar.hidden && branchBar.dataset.aglgMerged !== '1'
        ? branchBar.querySelector('.aglg-branch-trigger')
        : null;
      const topControls = [
        branchTrigger,
        anchor.card?.querySelector('.aglg-draft-tray[data-aglg-placement="top-left"]'),
        anchor.hostBox.querySelector('[data-testid="input-box-bottom-toolbar"]')
      ];
      for (const ctrl of topControls) {
        if (!isElementVisibleBox(ctrl, 12, 12)) continue;
        const cr = ctrl.getBoundingClientRect();
        if (cr.bottom >= rect.top - 18 && cr.top <= rect.top + 8 && cr.top < rect.top) {
          if (toastRight + 10 > cr.left && toastLeft - 10 < cr.right) {
            anchorTop = Math.min(anchorTop, cr.top);
          }
        }
      }
    }

    if (anchorTop < 42) {
      applyTopPlacement();
      return;
    }

    hostEl.dataset.aglgHasQueue = anchor.hasQueue ? '1' : '0';
    hostEl.style.setProperty('--aglg-toast-x', `${Math.round(idealCenter)}px`);
    hostEl.style.setProperty('--aglg-toast-y', `${Math.max(0, Math.round(window.innerHeight - anchorTop))}px`);

    if (!wasComposer) {
      void hostEl.offsetWidth;
      hostEl.style.removeProperty('transition');
    }
  }

  function attachToastAnchorTracking(hostEl, initialAnchor) {
    if (typeof state.toastSyncCleanup === 'function') {
      try { state.toastSyncCleanup(); } catch {}
      state.toastSyncCleanup = null;
    }
    let rafId = 0;
    const resync = () => {
      if (rafId || state.disposed || !hostEl.isConnected) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!state.disposed && hostEl.isConnected) {
          positionToastHost(hostEl, resolveToastAnchor());
        }
      });
    };

    window.addEventListener('resize', resync, { passive: true });
    document.addEventListener('scroll', resync, { capture: true, passive: true });

    let ro = null;
    if (typeof ResizeObserver === 'function' && initialAnchor?.hostBox) {
      ro = new ResizeObserver(resync);
      ro.observe(initialAnchor.hostBox);
      if (initialAnchor.anchorEl && initialAnchor.anchorEl !== initialAnchor.hostBox) {
        ro.observe(initialAnchor.anchorEl);
      }
      const branchBar = initialAnchor.hostBox.querySelector('[data-aglg-root="branch-bar"]');
      const branchTrigger = branchBar?.querySelector('.aglg-branch-trigger');
      if (
        branchTrigger &&
        branchTrigger !== initialAnchor.hostBox &&
        branchTrigger !== initialAnchor.anchorEl
      ) {
        ro.observe(branchTrigger);
      }
    }

    let mo = null;
    if (typeof MutationObserver === 'function' && initialAnchor?.hostBox) {
      mo = new MutationObserver(resync);
      mo.observe(initialAnchor.hostBox, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-aglg-merged', 'hidden', 'style', 'class']
      });
    }

    state.toastSyncCleanup = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener('resize', resync);
      document.removeEventListener('scroll', resync, { capture: true });
      ro?.disconnect();
      mo?.disconnect();
    };
  }

  function showToast(message, isError = false) {
    if (state.disposed) return;
    const text = String(message ?? '');
    if (!text) return;

    const seq = ++state.toastSeq;
    const durationMs = isError ? 3200 : 2400;

    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    if (state.toastCloseTimer) {
      clearTimeout(state.toastCloseTimer);
      state.toastCloseTimer = null;
    }

    let hostEl = state.toastHostEl;
    if (!hostEl || !hostEl.isConnected) {
      for (const stale of document.querySelectorAll('[data-aglg-root="toast"]')) stale.remove();
      hostEl = el('div', {
        className: 'aglg-toast-host',
        'data-aglg-root': 'toast'
      });
      document.body.append(hostEl);
      state.toastHostEl = hostEl;
    }

    const renderPill = (isSwap = false) => {
      if (state.disposed || seq !== state.toastSeq || !hostEl.isConnected) return;

      for (const oldToast of hostEl.querySelectorAll('.aglg-toast')) oldToast.remove();

      const glyphEl = isError
        ? svgEl('path', {
          className: 'aglg-toast-glyph',
          d: 'M10 6.4v4.3M10 13.5h.01',
          fill: 'none',
          'stroke-width': '1.8',
          'stroke-linecap': 'round'
        })
        : svgEl('path', {
          className: 'aglg-toast-glyph',
          d: 'M6.6 10.2l2.3 2.3 4.6-4.8',
          fill: 'none',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        });

      const ringEl = svgEl('svg', {
        className: 'aglg-toast-ring',
        width: '20',
        height: '20',
        viewBox: '0 0 20 20',
        'aria-hidden': 'true'
      },
        svgEl('circle', {
          className: 'aglg-toast-ring-track',
          cx: '10',
          cy: '10',
          r: '8',
          fill: 'none',
          'stroke-width': '1.6'
        }),
        svgEl('circle', {
          className: 'aglg-toast-ring-prog',
          cx: '10',
          cy: '10',
          r: '8',
          fill: 'none',
          'stroke-width': '1.6',
          'stroke-linecap': 'round',
          transform: 'rotate(-90 10 10)'
        }),
        glyphEl
      );

      const textEl = el('span', { className: 'aglg-toast-text' }, text);

      const toast = el('div', {
        className: `aglg-toast${isError ? ' is-error' : ''}`,
        role: isError ? 'alert' : 'status',
        'aria-live': isError ? 'assertive' : 'polite',
        title: text
      }, ringEl, textEl);
      toast.style.setProperty('--aglg-toast-duration', `${durationMs}ms`);
      if (isSwap) toast.dataset.aglgSwap = '1';

      hostEl.append(toast);
      state.toastEl = toast;

      // Measure the live pill width before first paint so positioning lifts cleanly when overlapping
      const anchor = resolveToastAnchor();
      positionToastHost(hostEl, anchor);
      attachToastAnchorTracking(hostEl, anchor);

      let startedAt = performance.now();
      let remainingMs = durationMs;
      let paused = false;

      const beginClosing = () => {
        if (state.disposed || seq !== state.toastSeq || !toast.isConnected) return;
        if (toast.dataset.aglgClosing === '1') return;
        toast.dataset.aglgClosing = '1';
        state.toastCloseTimer = setTimeout(() => {
          state.toastCloseTimer = null;
          toast.remove();
          if (state.toastEl === toast) state.toastEl = null;
          if (seq === state.toastSeq && hostEl.childElementCount === 0) {
            if (typeof state.toastSyncCleanup === 'function') {
              try { state.toastSyncCleanup(); } catch {}
              state.toastSyncCleanup = null;
            }
            hostEl.remove();
            if (state.toastHostEl === hostEl) state.toastHostEl = null;
          }
        }, 190);
      };

      const scheduleAutoClose = waitMs => {
        if (state.toastTimer) clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(() => {
          state.toastTimer = null;
          beginClosing();
        }, waitMs);
      };

      toast.addEventListener('mouseenter', () => {
        if (seq !== state.toastSeq || toast.dataset.aglgClosing === '1') return;
        paused = true;
        if (state.toastTimer) {
          clearTimeout(state.toastTimer);
          state.toastTimer = null;
        }
        remainingMs = Math.max(250, durationMs - (performance.now() - startedAt));
        toast.dataset.aglgPaused = '1';
      });

      toast.addEventListener('mouseleave', () => {
        if (!paused || seq !== state.toastSeq || toast.dataset.aglgClosing === '1') return;
        paused = false;
        delete toast.dataset.aglgPaused;
        startedAt = performance.now() - (durationMs - remainingMs);
        scheduleAutoClose(remainingMs);
      });

      toast.addEventListener('click', () => {
        if (seq !== state.toastSeq || toast.dataset.aglgClosing === '1') return;
        if (state.toastTimer) {
          clearTimeout(state.toastTimer);
          state.toastTimer = null;
        }
        beginClosing();
      });

      scheduleAutoClose(durationMs);
    };

    const prevToast = state.toastEl;
    const isReplacingLive = Boolean(prevToast && prevToast.isConnected && prevToast.dataset.aglgClosing !== '1');
    prevToast?.remove();
    state.toastEl = null;
    renderPill(isReplacingLive);
  }

  async function writeClipboardText(text) {
    const val = String(text ?? '');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(val);
        return true;
      }
    } catch {}
    const ta = document.createElement('textarea');
    ta.value = val;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '-9999px';
    document.body.append(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    ta.remove();
    return ok;
  }

  function extractFiberUriFromProps(props) {
    if (!props || typeof props !== 'object') return { uri: '', isDirectory: false };
    const candidates = [
      { raw: props.originalFilePath, isDir: false },
      { raw: props.media?.uri, isDir: false },
      { raw: props.fileUri, isDir: Boolean(props.isDirectory) },
      { raw: props.entry?.uri, isDir: props.entry?.fileType === 2 || Boolean(props.entry?.isDirectory) },
      { raw: props.item?.uri, isDir: props.item?.fileType === 2 || Boolean(props.item?.isDirectory) },
      { raw: props.node?.uri, isDir: props.node?.fileType === 2 || Boolean(props.node?.isDirectory) },
      { raw: props.mediaItem?.uri, isDir: false },
      { raw: props.file?.uri, isDir: Boolean(props.file?.isDirectory) },
      { raw: props.artifact?.uri, isDir: false },
      { raw: props.uri, isDir: Boolean(props.isDirectory) },
      { raw: props['data-uri'], isDir: false },
      { raw: props.href, isDir: false },
      { raw: props.filePath, isDir: Boolean(props.isDirectory) },
      { raw: props.fsPath, isDir: Boolean(props.isDirectory) },
      { raw: props.path, isDir: Boolean(props.isDirectory) }
    ];
    for (const c of candidates) {
      if (typeof c.raw !== 'string') continue;
      const uri = normalizeLocalFileUri(c.raw);
      if (uri) return { uri, isDirectory: c.isDir };
    }
    return { uri: '', isDirectory: false };
  }

  function readFiberFileInfo(domEl) {
    if (!domEl) return null;
    try {
      const fiber = getReactFiber(domEl);
      if (!fiber) return null;
      let node = fiber;
      let foundUri = '';
      let foundIsDir = false;
      let foundOpenFn = null;
      for (let depth = 0; node && depth < 16; depth += 1, node = node.return) {
        const props = node.memoizedProps;
        if (!props || typeof props !== 'object') continue;
        if (!foundUri) {
          const extracted = extractFiberUriFromProps(props);
          if (extracted.uri) {
            foundUri = extracted.uri;
            foundIsDir = extracted.isDirectory;
          }
        }
        if (!foundOpenFn) {
          if (typeof props.openFile === 'function') foundOpenFn = props.openFile;
          else if (typeof props.openUri === 'function') foundOpenFn = props.openUri;
        }
        if (foundUri && foundOpenFn) break;
      }
      if (!foundUri) return null;
      return { uri: foundUri, isDirectory: foundIsDir, openFileFn: foundOpenFn };
    } catch {
      return null;
    }
  }

  function readTreeItemFileInfo(treeEl) {
    if (!treeEl) return null;
    const direct = readFiberFileInfo(treeEl);
    if (direct?.uri) return direct;
    try {
      const iconEl = treeEl.querySelector?.('[data-testid="file-tree-node-icon"]');
      if (!iconEl) return null;
      const iconFiber = getReactFiber(iconEl);
      if (!iconFiber) return null;
      for (let node = iconFiber.child, depth = 0; node && depth < 6; node = node.child, depth += 1) {
        const extracted = extractFiberUriFromProps(node.memoizedProps);
        if (extracted.uri) {
          return { uri: extracted.uri, isDirectory: extracted.isDirectory, openFileFn: null };
        }
      }
    } catch {}
    return null;
  }

  function decodeTabIdToFileUri(tabId) {
    if (typeof tabId !== 'string' || !tabId.startsWith('file__')) return '';
    let raw = tabId.slice(6).trim();
    for (let i = 0; i < 2 && raw && !/^(?:file:|\/|\\|[a-zA-Z]:)/.test(raw); i += 1) {
      if (!/%[0-9a-fA-F]{2}/.test(raw)) break;
      try {
        const decoded = decodeURIComponent(raw);
        if (decoded === raw) break;
        raw = decoded;
      } catch {
        break;
      }
    }
    return normalizeLocalFileUri(raw);
  }

  function resolveFileTarget(node) {
    const targetEl = node?.nodeType === 1 ? node : node?.parentElement;
    if (!targetEl || targetEl.nodeType !== 1) return null;
    if (targetEl.closest('[data-aglg-root="file-menu"], [data-aglg-root="composer"], [data-aglg-root="dashboard"], [data-aglg-root="sidebar-nav"], [data-aglg-root="popover"], [data-aglg-root="dropdown"], [role="menu"], .surface-composer')) {
      return null;
    }

    const previewOwner = targetEl.closest('[data-aglg-root="office-preview"], [data-aglg-root="fallback-drawer"]');
    if (previewOwner) {
      const imgEl = targetEl.closest('img');
      if (imgEl) {
        const previewUri = previewOwner.dataset?.aglgUri || state.activeFallbackDrawer?.uri || '';
        const imgSrc = imgEl.currentSrc || imgEl.getAttribute('src') || '';
        return { el: imgEl, uri: previewUri, imgSrc, isImage: true, isDirectory: false, openFileFn: null };
      }
      return null;
    }

    const uriEl = targetEl.closest('[data-uri]');
    if (uriEl) {
      const uri = normalizeLocalFileUri(uriEl.getAttribute('data-uri') || '');
      if (uri) {
        const fiberInfo = readFiberFileInfo(uriEl);
        return { el: uriEl, uri, imgSrc: '', isImage: isImageUri(uri), isDirectory: Boolean(fiberInfo?.isDirectory), openFileFn: fiberInfo?.openFileFn || null };
      }
    }

    const linkEl = targetEl.closest('a[href]');
    if (linkEl) {
      const uri = normalizeLocalFileUri(linkEl.getAttribute('href') || '');
      if (uri) {
        const fiberInfo = readFiberFileInfo(linkEl);
        return { el: linkEl, uri, imgSrc: '', isImage: isImageUri(uri), isDirectory: Boolean(fiberInfo?.isDirectory), openFileFn: fiberInfo?.openFileFn || null };
      }
    }

    const treeEl = targetEl.closest('[role="treeitem"]');
    if (treeEl) {
      const treeInfo = readTreeItemFileInfo(treeEl);
      if (treeInfo?.uri) {
        return { el: treeEl, uri: treeInfo.uri, imgSrc: '', isImage: isImageUri(treeInfo.uri), isDirectory: Boolean(treeInfo.isDirectory), openFileFn: treeInfo.openFileFn || null };
      }
    }

    const tabEl = targetEl.closest('[data-tab-id^="file__"]');
    if (tabEl) {
      const uri = decodeTabIdToFileUri(tabEl.getAttribute('data-tab-id') || '');
      if (uri) {
        const fiberInfo = readFiberFileInfo(tabEl);
        return { el: tabEl, uri, imgSrc: '', isImage: isImageUri(uri), isDirectory: false, openFileFn: fiberInfo?.openFileFn || null };
      }
    }

    const mediaBtn = targetEl.closest('[data-testid="user-message-media-scroll"] button');
    const directImg = targetEl.closest('img');
    const mediaImg = directImg || mediaBtn?.querySelector?.('img') || null;
    if (mediaImg && !mediaImg.closest('.aglg-orb-stage, [data-aglg-root="orb-chat"], [data-aglg-root="orb-sidebar"], [data-aglg-root="orb-step"]')) {
      const imgSrc = mediaImg.currentSrc || mediaImg.getAttribute('src') || '';
      const fiberInfo = readFiberFileInfo(mediaBtn || mediaImg);
      const localUri = fiberInfo?.uri || (imgSrc ? normalizeLocalFileUri(imgSrc) : '');
      const isVideoThumb = mediaImg.dataset?.testid === 'user-message-video-preview';
      if (localUri || (imgSrc && !isVideoThumb)) {
        return {
          el: mediaBtn || mediaImg,
          uri: localUri || '',
          imgSrc: isVideoThumb ? '' : imgSrc,
          isImage: !isVideoThumb,
          isDirectory: false,
          openFileFn: fiberInfo?.openFileFn || null
        };
      }
    }

    const chipEl = targetEl.closest('[data-testid="user-message-document-chip"], [data-testid="user-message-bubble"] [data-no-scroll-jump]');
    if (chipEl) {
      const fiberInfo = readFiberFileInfo(chipEl);
      if (fiberInfo?.uri) {
        return { el: chipEl, uri: fiberInfo.uri, imgSrc: '', isImage: isImageUri(fiberInfo.uri), isDirectory: Boolean(fiberInfo.isDirectory), openFileFn: fiberInfo.openFileFn };
      }
    }

    const pathAttrEl = targetEl.closest('[data-file-path], [data-path]');
    if (pathAttrEl) {
      const rawPath = pathAttrEl.getAttribute('data-file-path') || pathAttrEl.getAttribute('data-path') || '';
      const uri = normalizeLocalFileUri(rawPath);
      if (uri) {
        const fiberInfo = readFiberFileInfo(pathAttrEl);
        return { el: pathAttrEl, uri, imgSrc: '', isImage: isImageUri(uri), isDirectory: Boolean(fiberInfo?.isDirectory), openFileFn: fiberInfo?.openFileFn || null };
      }
    }

    if (targetEl.closest('[data-testid="agent-response"], [data-testid="user-input-step"], [data-side-panel-body="true"], .files-changed-header')) {
      const candidateEl = targetEl.closest('button, [role="button"], [data-no-scroll-jump], [data-testid*="file"], [data-testid*="artifact"], [data-testid*="document"], [data-testid*="attachment"]');
      if (candidateEl) {
        const fiberInfo = readFiberFileInfo(candidateEl);
        if (fiberInfo?.uri) {
          return { el: candidateEl, uri: fiberInfo.uri, imgSrc: '', isImage: isImageUri(fiberInfo.uri), isDirectory: Boolean(fiberInfo.isDirectory), openFileFn: fiberInfo.openFileFn };
        }
      }
    }

    return null;
  }

  function mountAttachmentClickability() {
    if (!isPluginUiActive()) {
      for (const node of document.querySelectorAll('[data-aglg-file-clickable]')) {
        delete node.dataset.aglgFileClickable;
      }
      return;
    }
    for (const chip of document.querySelectorAll('[data-testid="user-message-bubble"] [data-no-scroll-jump]:not(button)')) {
      if (chip.dataset.aglgFileClickable === '1' || chip.dataset.aglgFileClickable === '0') continue;
      const info = readFiberFileInfo(chip);
      chip.dataset.aglgFileClickable = info?.uri ? '1' : '0';
    }
  }

  function triggerHostSidePanelSearch() {
    const sideBody = document.querySelector('[data-side-panel-body="true"]');
    const sideHeader = sideBody?.parentElement;
    const moreBtn = sideHeader?.querySelector?.('[data-testid="more-actions-overflow"]');
    if (moreBtn) {
      moreBtn.click();
      setTimeout(() => {
        const items = document.querySelectorAll('[role="menu"] [role="menuitem"]');
        for (const item of items) {
          const txt = (item.textContent || '').trim();
          if (txt === 'Search' || txt === '搜索') {
            item.click();
            return;
          }
        }
      }, 60);
      return;
    }
    const target = sideBody?.querySelector('[tabindex], input, pre, div') || document.body;
    const isMac = detectOsPlatform() === 'macos';
    target.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'f',
      code: 'KeyF',
      metaKey: isMac,
      ctrlKey: !isMac,
      bubbles: true,
      cancelable: true
    }));
  }

  function openFileInRightPanel(fileTarget, { openSearch = false } = {}) {
    if (!fileTarget?.uri) return;
    if (openSearch) {
      state.pendingSearchForUri = { uri: fileTarget.uri, ts: Date.now() };
    }
    state.lastClickedFile = { uri: fileTarget.uri, ts: Date.now() };

    const isHostInteractive = fileTarget.el?.matches?.('[role="button"], button, [role="treeitem"], [data-tab-id], [data-testid="user-message-document-chip"]');
    if (isHostInteractive) {
      closeFallbackDrawer();
      fileTarget.el.click();
    } else if (typeof fileTarget.openFileFn === 'function') {
      closeFallbackDrawer();
      try {
        fileTarget.openFileFn(fileTarget.uri);
      } catch {
        openFallbackSidePreview(fileTarget.uri, { openSearch });
        return;
      }
    } else {
      openFallbackSidePreview(fileTarget.uri, { openSearch });
      return;
    }

    if (openSearch) {
      setTimeout(() => {
        if (state.disposed) return;
        const officePreview = document.querySelector('[data-aglg-root="office-preview"]');
        if (officePreview) {
          officePreview.__aglgOpenSearch?.();
          return;
        }
        const sideBody = document.querySelector('[data-side-panel-body="true"]');
        if (sideBody && sideBody.offsetParent !== null) {
          triggerHostSidePanelSearch();
        } else {
          openFallbackSidePreview(fileTarget.uri, { openSearch: true });
        }
      }, 280);
    }
  }

