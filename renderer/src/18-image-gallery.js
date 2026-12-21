  // ---------------------------------------------------------------------------
  // Multi-Image Liquid Glass Gallery Lightbox (Click Nav + Trackpad Swipe)
  // ---------------------------------------------------------------------------
  function buildGallerySvg(kind) {
    if (kind === 'prev') {
      return svgEl(
        'svg',
        { viewBox: '0 0 24 24', width: '20', height: '20', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.1', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M15 18l-6-6 6-6' })
      );
    }
    if (kind === 'next') {
      return svgEl(
        'svg',
        { viewBox: '0 0 24 24', width: '20', height: '20', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.1', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M9 18l6-6-6-6' })
      );
    }
    if (kind === 'close') {
      return svgEl(
        'svg',
        { viewBox: '0 0 24 24', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M18 6 6 18M6 6l12 12' })
      );
    }
    if (kind === 'copy') {
      return svgEl(
        'svg',
        { viewBox: '0 0 24 24', width: '15', height: '15', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.85', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('rect', { x: '9', y: '9', width: '13', height: '13', rx: '2' }),
        svgEl('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })
      );
    }
    if (kind === 'check') {
      return svgEl(
        'svg',
        { viewBox: '0 0 24 24', width: '15', height: '15', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M5 12.5 9.5 17 19 7' })
      );
    }
    if (kind === 'download') {
      return svgEl(
        'svg',
        { viewBox: '0 0 24 24', width: '15', height: '15', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.85', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M12 3v12' }),
        svgEl('path', { d: 'm7 10 5 5 5-5' }),
        svgEl('path', { d: 'M5 20h14' })
      );
    }
    if (kind === 'zoom-in') {
      return svgEl(
        'svg',
        { viewBox: '0 0 24 24', width: '15', height: '15', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('circle', { cx: '11', cy: '11', r: '7' }),
        svgEl('path', { d: 'm20 20-3.5-3.5M11 8v6M8 11h6' })
      );
    }
    return svgEl(
      'svg',
      { viewBox: '0 0 24 24', width: '15', height: '15', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('circle', { cx: '11', cy: '11', r: '7' }),
      svgEl('path', { d: 'm20 20-3.5-3.5M8 11h6' })
    );
  }

  function extractGalleryFileName(rawPath, fallbackAlt) {
    const clean = String(rawPath || '').trim().split('?')[0].split('#')[0];
    const base = clean ? clean.split(/[/\\]/).pop()?.trim() : '';
    if (base) return base;
    const alt = String(fallbackAlt || '').trim();
    return alt && !/^User uploaded media/i.test(alt) ? alt : '';
  }

  function isNonThumbControlButton(btn) {
    if (!btn || btn.tagName !== 'BUTTON') return true;
    if (btn.closest?.('[data-aglg-root], .agy-composer-footer')) return true;
    if (btn.dataset?.testid === 'model-selector-trigger') return true;
    if (btn.hasAttribute?.('aria-haspopup')) return true;
    if (btn.classList?.contains('inline-pill')) return true;
    if (btn.matches?.('[data-testid*="trigger" i], [data-testid*="selector" i], [data-testid*="menu" i]')) return true;
    return Boolean((btn.textContent || '').trim());
  }

  function getDirectThumbImg(btn, { requireComposerAttachment = false } = {}) {
    if (isNonThumbControlButton(btn)) return null;
    if (
      requireComposerAttachment &&
      !(btn.matches?.('[data-testid="input-attachment-open"]') && btn.closest?.('[data-testid="input-attachment"]'))
    ) {
      return null;
    }
    for (const child of btn.children) {
      if (child.tagName === 'IMG' && child.dataset?.testid !== 'user-message-video-preview') {
        return child;
      }
    }
    return null;
  }

  function extractImageMetaFromButton(btn) {
    const img = getDirectThumbImg(btn);
    if (!img) return null;
    const thumbSrc = img.currentSrc || img.src || '';
    const alt = img.getAttribute('alt') || '';
    let srcResolver = null;
    let originalFilePath = '';

    const fiber = typeof getReactFiber === 'function' ? getReactFiber(btn) : null;
    let node = fiber;
    for (let i = 0; i < 8 && node; i++, node = node.return) {
      const p = node.memoizedProps;
      if (!p) continue;
      if (!srcResolver && (typeof p.src === 'function' || (typeof p.src === 'string' && p.src))) {
        srcResolver = p.src;
      }
      if (!originalFilePath && typeof p.originalFilePath === 'string' && p.originalFilePath.trim()) {
        originalFilePath = p.originalFilePath.trim();
      }
      if (srcResolver && originalFilePath) break;
    }

    const fileName = extractGalleryFileName(originalFilePath || (typeof srcResolver === 'string' ? srcResolver : ''), alt);
    return {
      btn,
      thumbSrc,
      alt: alt || fileName || '图片预览',
      fileName: fileName || 'image.png',
      hasFileName: Boolean(fileName),
      srcResolver,
      resolvedSrc: typeof srcResolver === 'string' && (!thumbSrc || srcResolver === thumbSrc) ? srcResolver : '',
      resolvingPromise: null
    };
  }

  function canLoadImageUrl(url, timeoutMs = 6000) {
    if (!url) return Promise.resolve(false);
    return new Promise(resolve => {
      let settled = false;
      const done = ok => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
        resolve(ok);
      };
      const img = new Image();
      const timer = setTimeout(() => done(false), timeoutMs);
      img.onload = () => done(img.naturalWidth > 0);
      img.onerror = () => done(false);
      img.src = url;
    });
  }

  function buildRetargetedArtifactUrl(url) {
    if (typeof url !== 'string' || !url) return '';
    try {
      const baseOrigin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'http://127.0.0.1';
      const parsed = new URL(url, baseOrigin);
      const isRelative = url.startsWith('/');
      const isSameOrigin = typeof window !== 'undefined' && window.location?.origin && parsed.origin === window.location.origin;
      if (!isRelative && !isSameOrigin) return '';
      const m = parsed.pathname.match(/^\/static\/artifacts\/tempmediaStorage\/([^/]+)$/);
      if (!m) return '';
      const convId = typeof window !== 'undefined' ? window.location?.pathname?.match(/\/c\/([^/?#]+)/)?.[1] : '';
      if (!convId) return '';
      return `/static/artifacts/${convId}/.user_uploaded/${m[1]}${parsed.search || ''}`;
    } catch {
      return '';
    }
  }

  function resolveGalleryItemSrc(item) {
    if (!item) return Promise.resolve('');
    if (item.resolvedSrc) return Promise.resolve(item.resolvedSrc);
    if (item.resolvingPromise) return item.resolvingPromise;
    item.resolvingPromise = (async () => {
      const candidates = [];
      const pushCandidate = url => {
        const clean = typeof url === 'string' ? url.trim() : '';
        if (clean && !candidates.includes(clean)) candidates.push(clean);
      };

      let primary = '';
      if (typeof item.srcResolver === 'function') {
        try {
          primary = await item.srcResolver();
        } catch {}
      } else if (typeof item.srcResolver === 'string') {
        primary = item.srcResolver;
      }

      pushCandidate(primary);
      pushCandidate(buildRetargetedArtifactUrl(primary));

      const liveImg = getDirectThumbImg(item.btn);
      const liveThumb = liveImg ? (liveImg.currentSrc || liveImg.src || '') : '';
      pushCandidate(liveThumb);
      pushCandidate(item.thumbSrc);

      for (const candidate of candidates) {
        if (candidate === item.thumbSrc && /^(?:data:|blob:)/i.test(candidate)) {
          item.resolvedSrc = candidate;
          return candidate;
        }
        if (await canLoadImageUrl(candidate)) {
          item.resolvedSrc = candidate;
          return candidate;
        }
      }

      item.resolvedSrc = item.thumbSrc || '';
      return item.resolvedSrc;
    })();
    return item.resolvingPromise;
  }

  function closeImageGallery(immediate = false) {
    const g = state.activeGallery;
    if (!g) {
      delete document.documentElement.dataset.aglgGalleryOpen;
      return;
    }
    state.activeGallery = null;
    delete document.documentElement.dataset.aglgGalleryOpen;
    g.cleanup?.();
    const restoreEl = g.returnFocusEl;
    dismissAnimatedEl(g.el, {
      immediate,
      durationMs: 160,
      onDone: () => {
        if (!immediate && restoreEl?.isConnected && typeof restoreEl.focus === 'function') {
          try { restoreEl.focus({ preventScroll: true }); } catch {}
        }
      }
    });
  }

  function openImageGallery(items, initialIndex = 0, returnFocusEl = null) {
    if (!Array.isArray(items) || items.length < 2) return;
    closeImageGallery(true);
    closeFileMenu(true);
    closeDropdown(true);
    closePopover(true);

    let index = Math.max(0, Math.min(items.length - 1, initialIndex));
    let scale = 1;
    let panX = 0;
    let panY = 0;
    let swipeAccum = 0;
    let swipeOffset = 0;
    let swipeResetTimer = null;
    let gestureLocked = false;
    let gestureLockAt = 0;
    let gestureQuietTimer = null;
    let lastWheelAbsX = 0;
    let lastWheelSign = 0;
    let dragging = false;
    let didDrag = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let panStartX = 0;
    let panStartY = 0;
    let activeLoadSeq = 0;
    let copyTimer = null;

    const badgeCountEl = el('span', { className: 'aglg-gallery-count' }, '');
    const badgeNameEl = el('span', { className: 'aglg-gallery-filename' }, '');
    const badgeEl = el('div', { className: 'aglg-gallery-badge' }, badgeCountEl, badgeNameEl);

    const zoomOutBtn = el('button', {
      type: 'button',
      className: 'aglg-gallery-btn',
      title: '缩小 (-)',
      'aria-label': '缩小',
      onClick: ev => { ev.stopPropagation(); setZoom(scale - 0.35); }
    }, buildGallerySvg('zoom-out'));

    const zoomResetBtn = el('button', {
      type: 'button',
      className: 'aglg-gallery-btn aglg-gallery-zoom-btn',
      title: '重置缩放 (0)',
      'aria-label': '重置缩放',
      onClick: ev => { ev.stopPropagation(); resetZoom(); }
    }, '100%');

    const zoomInBtn = el('button', {
      type: 'button',
      className: 'aglg-gallery-btn',
      title: '放大 (+)',
      'aria-label': '放大',
      onClick: ev => { ev.stopPropagation(); setZoom(scale + 0.35); }
    }, buildGallerySvg('zoom-in'));

    const copyIconWrap = el('span', { className: 'aglg-gallery-btn-icon' }, buildGallerySvg('copy'));
    const copyBtn = el('button', {
      type: 'button',
      className: 'aglg-gallery-btn',
      title: '复制图片',
      'aria-label': '复制图片',
      onClick: ev => { ev.stopPropagation(); void copyCurrentImage(); }
    }, copyIconWrap);

    const downloadBtn = el('button', {
      type: 'button',
      className: 'aglg-gallery-btn',
      title: '下载图片',
      'aria-label': '下载图片',
      onClick: ev => { ev.stopPropagation(); void downloadCurrentImage(); }
    }, buildGallerySvg('download'));

    const closeBtn = el('button', {
      type: 'button',
      className: 'aglg-gallery-btn',
      title: '关闭 (Esc)',
      'aria-label': '关闭预览',
      onClick: ev => { ev.stopPropagation(); closeImageGallery(); }
    }, buildGallerySvg('close'));

    const headerEl = el('div', { className: 'aglg-gallery-header' },
      badgeEl,
      el('div', { className: 'aglg-gallery-actions' }, zoomOutBtn, zoomResetBtn, zoomInBtn, copyBtn, downloadBtn, closeBtn)
    );

    const prevBtn = el('button', {
      type: 'button',
      className: 'aglg-gallery-nav is-prev',
      title: '上一张 (←)',
      'aria-label': '上一张',
      onClick: ev => { ev.stopPropagation(); goTo(index - 1, -1); }
    }, buildGallerySvg('prev'));

    const nextBtn = el('button', {
      type: 'button',
      className: 'aglg-gallery-nav is-next',
      title: '下一张 (→)',
      'aria-label': '下一张',
      onClick: ev => { ev.stopPropagation(); goTo(index + 1, 1); }
    }, buildGallerySvg('next'));

    const imgEl = el('img', {
      className: 'aglg-gallery-img',
      draggable: false,
      alt: items[index]?.alt || '图片预览',
      onError: () => {
        const cur = items[index];
        if (!cur?.thumbSrc) return;
        const currentAttr = imgEl.getAttribute('src') || '';
        if (currentAttr !== cur.thumbSrc) {
          cur.resolvedSrc = cur.thumbSrc;
          imgEl.src = cur.thumbSrc;
        }
      },
      onDblclick: ev => {
        ev.stopPropagation();
        if (scale > 1.05) resetZoom();
        else setZoom(2);
      }
    });

    const viewportEl = el('div', { className: 'aglg-gallery-viewport' }, imgEl);
    const stageEl = el('div', {
      className: 'aglg-gallery-stage',
      onClick: ev => {
        if (didDrag) {
          didDrag = false;
          return;
        }
        if (ev.target === stageEl || ev.target === viewportEl) {
          closeImageGallery();
        }
      }
    }, prevBtn, viewportEl, nextBtn);

    const thumbButtons = items.map((item, i) => el('button', {
      type: 'button',
      className: 'aglg-gallery-thumb',
      'aria-label': `第 ${i + 1} 张`,
      title: item.hasFileName ? item.fileName : `第 ${i + 1} 张`,
      onClick: ev => {
        ev.stopPropagation();
        if (i !== index) goTo(i, i > index ? 1 : -1);
      }
    }, el('img', { src: item.thumbSrc, alt: '', draggable: false })));

    const stripEl = el('div', { className: 'aglg-gallery-strip', role: 'tablist', 'aria-label': '缩略图导航' }, ...thumbButtons);

    const overlayEl = el('div', {
      className: 'aglg-gallery-overlay no-focus-agent-input',
      'data-aglg-root': 'image-gallery',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '图片预览',
      tabindex: '-1'
    }, headerEl, stageEl, stripEl);

    function applyTransform({ animateSnap = false } = {}) {
      imgEl.classList.toggle('is-zoomed', scale > 1.01);
      imgEl.classList.toggle('is-dragging', dragging);
      viewportEl.classList.toggle('is-snapping', animateSnap && !dragging);
      if (scale <= 1.01) {
        viewportEl.style.transform = swipeOffset ? `translate3d(${swipeOffset.toFixed(1)}px, 0, 0)` : 'none';
        imgEl.style.transform = 'none';
      } else {
        viewportEl.style.transform = 'none';
        imgEl.style.transform = `translate3d(${panX.toFixed(1)}px, ${panY.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      }
      zoomResetBtn.textContent = `${Math.round(scale * 100)}%`;
      zoomOutBtn.disabled = scale <= 1;
      zoomInBtn.disabled = scale >= 4;
    }

    function clampPan() {
      const vw = viewportEl.clientWidth || window.innerWidth;
      const vh = viewportEl.clientHeight || window.innerHeight;
      const maxX = Math.max(0, ((imgEl.clientWidth || vw) * scale - vw) / 2 + 80);
      const maxY = Math.max(0, ((imgEl.clientHeight || vh) * scale - vh) / 2 + 80);
      panX = Math.max(-maxX, Math.min(maxX, panX));
      panY = Math.max(-maxY, Math.min(maxY, panY));
    }

    function setZoom(nextScale) {
      const clamped = Math.max(1, Math.min(4, Math.round(nextScale * 100) / 100));
      scale = clamped;
      swipeOffset = 0;
      swipeAccum = 0;
      if (scale <= 1.01) {
        scale = 1;
        panX = 0;
        panY = 0;
      } else {
        clampPan();
      }
      applyTransform();
    }

    function resetZoom() {
      scale = 1;
      panX = 0;
      panY = 0;
      swipeOffset = 0;
      swipeAccum = 0;
      applyTransform();
    }

    function preloadNeighbors(curIdx) {
      for (const offset of [-1, 1]) {
        const neighbor = items[curIdx + offset];
        if (!neighbor) continue;
        void resolveGalleryItemSrc(neighbor).then(url => {
          if (!url || state.disposed) return;
          const pre = new Image();
          pre.src = url;
        });
      }
    }

    function renderSlide(direction = 0) {
      const item = items[index];
      if (!item) return;
      badgeCountEl.textContent = `${index + 1} / ${items.length}`;
      badgeNameEl.textContent = item.hasFileName ? item.fileName : '';
      badgeNameEl.hidden = !item.hasFileName;

      prevBtn.disabled = index <= 0;
      nextBtn.disabled = index >= items.length - 1;

      thumbButtons.forEach((btn, i) => {
        const active = i === index;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        if (active) {
          btn.scrollIntoView({ block: 'nearest', inline: 'center', behavior: isReducedMotion() ? 'auto' : 'smooth' });
        }
      });

      imgEl.classList.remove('is-slide-next', 'is-slide-prev');
      if (direction !== 0 && !isReducedMotion()) {
        void imgEl.offsetWidth;
        imgEl.classList.add(direction > 0 ? 'is-slide-next' : 'is-slide-prev');
      }

      imgEl.alt = item.alt || '图片预览';
      const immediateSrc = item.resolvedSrc || item.thumbSrc;
      if (imgEl.getAttribute('src') !== immediateSrc) {
        imgEl.src = immediateSrc;
      }

      const seq = ++activeLoadSeq;
      if (!item.resolvedSrc) {
        void resolveGalleryItemSrc(item).then(fullUrl => {
          if (seq !== activeLoadSeq || !overlayEl.isConnected) return;
          if (fullUrl && imgEl.getAttribute('src') !== fullUrl) {
            imgEl.src = fullUrl;
          }
        });
      }
      preloadNeighbors(index);
      applyTransform();
    }

    function goTo(nextIdx, direction = 0) {
      const clamped = Math.max(0, Math.min(items.length - 1, nextIdx));
      if (clamped === index && direction !== 0) return;
      index = clamped;
      scale = 1;
      panX = 0;
      panY = 0;
      swipeOffset = 0;
      swipeAccum = 0;
      renderSlide(direction);
    }

    async function copyCurrentImage() {
      const item = items[index];
      if (!item) return;
      const src = await resolveGalleryItemSrc(item);
      if (!src) return;
      try {
        let blob;
        if (/^data:/i.test(src) || src.startsWith('/') || /^https?:/i.test(src) || /^blob:/i.test(src)) {
          const loaded = await new Promise((resolve, reject) => {
            const tmp = new Image();
            tmp.crossOrigin = 'anonymous';
            tmp.onload = () => resolve(tmp);
            tmp.onerror = () => reject(new Error('Image load failed'));
            tmp.src = src;
          });
          const canvas = document.createElement('canvas');
          canvas.width = loaded.naturalWidth || loaded.width;
          canvas.height = loaded.naturalHeight || loaded.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(loaded, 0, 0);
          blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        }
        if (!blob) {
          const resp = await fetch(src);
          blob = await resp.blob();
        }
        await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
        copyIconWrap.replaceChildren(buildGallerySvg('check'));
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => {
          if (overlayEl.isConnected) copyIconWrap.replaceChildren(buildGallerySvg('copy'));
        }, 1400);
        showToast('已复制图片到剪贴板');
      } catch {
        showToast('复制图片失败', true);
      }
    }

    async function downloadCurrentImage() {
      const item = items[index];
      if (!item) return;
      const src = await resolveGalleryItemSrc(item);
      if (!src) return;
      try {
        const a = document.createElement('a');
        a.href = src;
        a.download = item.fileName || `image-${index + 1}.png`;
        a.rel = 'noopener';
        document.body.append(a);
        a.click();
        a.remove();
        showToast(`开始下载 ${a.download}`);
      } catch {
        showToast('下载图片失败', true);
      }
    }

    const onPointerDown = ev => {
      if (ev.button !== 0 || scale <= 1.01) return;
      if (ev.target !== imgEl && ev.target !== viewportEl) return;
      ev.preventDefault();
      dragging = true;
      didDrag = false;
      dragStartX = ev.clientX;
      dragStartY = ev.clientY;
      panStartX = panX;
      panStartY = panY;
      applyTransform();
    };

    const onPointerMove = ev => {
      if (!dragging) return;
      const dx = ev.clientX - dragStartX;
      const dy = ev.clientY - dragStartY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) didDrag = true;
      panX = panStartX + dx;
      panY = panStartY + dy;
      clampPan();
      applyTransform();
    };

    const onPointerUp = () => {
      if (!dragging) return;
      dragging = false;
      applyTransform();
    };

    const unlockGesture = () => {
      gestureLocked = false;
      lastWheelAbsX = 0;
      lastWheelSign = 0;
      clearTimeout(gestureQuietTimer);
      gestureQuietTimer = null;
    };

    const scheduleGestureQuietUnlock = () => {
      clearTimeout(gestureQuietTimer);
      gestureQuietTimer = setTimeout(unlockGesture, 170);
    };

    const lockGestureUntilQuiet = (now, absX, sign) => {
      gestureLocked = true;
      gestureLockAt = now;
      lastWheelAbsX = absX;
      lastWheelSign = sign;
      scheduleGestureQuietUnlock();
    };

    const onWheel = ev => {
      ev.preventDefault();
      ev.stopPropagation();

      if (ev.ctrlKey) {
        const factor = Math.exp(-ev.deltaY * 0.008);
        setZoom(scale * factor);
        return;
      }
      if (scale > 1.01) {
        panX -= ev.deltaX;
        panY -= ev.deltaY;
        clampPan();
        applyTransform();
        return;
      }

      const absX = Math.abs(ev.deltaX);
      const absY = Math.abs(ev.deltaY);
      const signX = Math.sign(ev.deltaX);
      const now = performance.now();

      if (gestureLocked) {
        if (absX > 0.5) scheduleGestureQuietUnlock();
        const accelReengage = (now - gestureLockAt) >= 240 && (
          absX > Math.max(10, lastWheelAbsX * 1.9)
          || (signX !== 0 && lastWheelSign !== 0 && signX !== lastWheelSign && absX >= 10)
        );
        if (!accelReengage) {
          lastWheelAbsX = absX;
          return;
        }
        unlockGesture();
      }

      if (absX < 2.5 || absX <= absY * 1.25) return;

      if (swipeAccum !== 0 && signX !== 0 && signX !== Math.sign(swipeAccum)) {
        swipeAccum = 0;
      }
      swipeAccum += ev.deltaX;

      const atStartBoundary = index === 0 && swipeAccum < 0;
      const atEndBoundary = index === items.length - 1 && swipeAccum > 0;
      if (atStartBoundary || atEndBoundary) {
        clearTimeout(swipeResetTimer);
        if (Math.abs(swipeAccum) >= 90) {
          swipeAccum = 0;
          swipeOffset = 0;
          lockGestureUntilQuiet(now, absX, signX);
          applyTransform({ animateSnap: true });
          return;
        }
        const raw = -swipeAccum * 0.16;
        swipeOffset = Math.sign(raw) * 24 * Math.tanh(Math.abs(raw) / 24);
        applyTransform();
        swipeResetTimer = setTimeout(() => {
          swipeAccum = 0;
          swipeOffset = 0;
          if (overlayEl.isConnected) applyTransform({ animateSnap: true });
        }, 150);
        return;
      }

      swipeOffset = Math.max(-96, Math.min(96, -swipeAccum * 0.45));
      applyTransform();

      clearTimeout(swipeResetTimer);
      swipeResetTimer = setTimeout(() => {
        swipeAccum = 0;
        swipeOffset = 0;
        if (overlayEl.isConnected) applyTransform({ animateSnap: true });
      }, 150);

      if (Math.abs(swipeAccum) >= 72) {
        const step = swipeAccum > 0 ? 1 : -1;
        const target = index + step;
        clearTimeout(swipeResetTimer);
        swipeResetTimer = null;
        swipeAccum = 0;
        swipeOffset = 0;
        lockGestureUntilQuiet(now, absX, signX);
        if (target >= 0 && target < items.length) {
          goTo(target, step);
        } else {
          applyTransform({ animateSnap: true });
        }
      }
    };

    viewportEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    overlayEl.addEventListener('wheel', onWheel, { passive: false });

    const cleanup = () => {
      viewportEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      overlayEl.removeEventListener('wheel', onWheel);
      clearTimeout(swipeResetTimer);
      clearTimeout(gestureQuietTimer);
      clearTimeout(copyTimer);
      if (!state.activeGallery) {
        delete document.documentElement.dataset.aglgGalleryOpen;
      }
    };

    state.activeGallery = {
      el: overlayEl,
      returnFocusEl,
      cleanup,
      prev: () => goTo(index - 1, -1),
      next: () => goTo(index + 1, 1),
      zoomIn: () => setZoom(scale + 0.35),
      zoomOut: () => setZoom(scale - 0.35),
      resetZoom
    };

    renderSlide(0);
    document.documentElement.dataset.aglgGalleryOpen = '1';
    document.body.append(overlayEl);
    requestAnimationFrame(() => {
      if (overlayEl.isConnected) overlayEl.focus({ preventScroll: true });
    });
  }

  function handleGalleryKeyDown(e) {
    const g = state.activeGallery;
    if (!g) return false;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeImageGallery();
      return true;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      g.prev();
      return true;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      g.next();
      return true;
    }
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      e.stopPropagation();
      g.zoomIn();
      return true;
    }
    if (e.key === '-') {
      e.preventDefault();
      e.stopPropagation();
      g.zoomOut();
      return true;
    }
    if (e.key === '0') {
      e.preventDefault();
      e.stopPropagation();
      g.resetZoom();
      return true;
    }
    return false;
  }

  function tryOpenMultiImageGalleryFromClick(e) {
    if (!isPluginUiActive() || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return false;
    }
    const targetEl = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (!targetEl || targetEl.closest?.('[data-aglg-root]')) return false;

    const btn = targetEl.closest?.('button');
    if (!btn || isNonThumbControlButton(btn)) return false;

    const composerCard = btn.closest?.('.surface-composer-card');
    const userStep = !composerCard ? btn.closest?.('[data-testid="user-input-step"]') : null;
    if (!composerCard && !userStep) return false;

    const container = composerCard || userStep;
    const isComposer = Boolean(composerCard);
    if (!getDirectThumbImg(btn, { requireComposerAttachment: isComposer })) return false;

    const thumbButtons = [];
    const selector = isComposer
      ? '[data-testid="input-attachment"] [data-testid="input-attachment-open"]'
      : 'button';
    for (const candidate of container.querySelectorAll(selector)) {
      if (getDirectThumbImg(candidate, { requireComposerAttachment: isComposer })) {
        thumbButtons.push(candidate);
      }
    }
    if (thumbButtons.length < 2) return false;

    const clickedIndex = thumbButtons.indexOf(btn);
    if (clickedIndex < 0) return false;

    const items = thumbButtons.map(extractImageMetaFromButton).filter(Boolean);
    if (items.length < 2) return false;

    e.preventDefault();
    e.stopPropagation();
    openImageGallery(items, clickedIndex, btn);
    return true;
  }
