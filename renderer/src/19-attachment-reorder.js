  // ---------------------------------------------------------------------------
  // Composer Attachment Drag-and-Drop Reordering (DOM + React selectedMedia)
  // ---------------------------------------------------------------------------
  let attDragSuppressClickUntil = 0;

  function isAttachmentDragSuppressingClick() {
    return performance.now() < attDragSuppressClickUntil;
  }

  function resolveComposerMediaBinding(attEl) {
    if (!attEl || typeof getReactFiber !== 'function') return null;
    const fiber = getReactFiber(attEl);
    if (!fiber) return null;
    let itemObj = null;
    let selectedMedia = null;
    let setSelectedMedia = null;
    let node = fiber;
    for (let depth = 0; node && depth < 18; depth += 1, node = node.return) {
      const props = node.memoizedProps;
      if (!props || typeof props !== 'object') continue;
      if (!itemObj && props.item && typeof props.item === 'object') {
        itemObj = props.item;
      }
      if (Array.isArray(props.selectedMedia) && typeof props.setSelectedMedia === 'function') {
        selectedMedia = props.selectedMedia;
        setSelectedMedia = props.setSelectedMedia;
        break;
      }
    }
    if (!selectedMedia || typeof setSelectedMedia !== 'function') return null;
    return { item: itemObj, selectedMedia, setSelectedMedia };
  }

  function mapDomSlotsToMediaIndices(domItems, selectedMedia) {
    const used = new Set();
    const indices = new Array(domItems.length).fill(-1);

    for (let i = 0; i < domItems.length; i++) {
      const binding = resolveComposerMediaBinding(domItems[i]);
      const item = binding?.item;
      if (!item) continue;
      let idx = -1;
      for (let j = 0; j < selectedMedia.length; j++) {
        if (!used.has(j) && selectedMedia[j] === item) {
          idx = j;
          break;
        }
      }
      if (idx >= 0) {
        indices[i] = idx;
        used.add(idx);
      }
    }

    const fallbackPool = [];
    for (let j = 0; j < selectedMedia.length; j++) {
      if (used.has(j)) continue;
      const m = selectedMedia[j];
      if (m && typeof m.mimeType === 'string' && m.mimeType.startsWith('audio/')) continue;
      fallbackPool.push(j);
    }

    let poolPtr = 0;
    for (let i = 0; i < indices.length; i++) {
      if (indices[i] < 0 && poolPtr < fallbackPool.length) {
        indices[i] = fallbackPool[poolPtr++];
        used.add(indices[i]);
      }
    }
    return indices;
  }

  function commitAttachmentReorder(container, fromSlot, toSlot) {
    if (!container?.isConnected || fromSlot === toSlot) return false;
    const domItems = [...container.querySelectorAll(':scope > [data-testid="input-attachment"]')];
    if (fromSlot < 0 || toSlot < 0 || fromSlot >= domItems.length || toSlot >= domItems.length) {
      return false;
    }
    const binding = resolveComposerMediaBinding(domItems[fromSlot]);
    if (!binding) return false;

    const { selectedMedia, setSelectedMedia } = binding;
    const mediaIndices = mapDomSlotsToMediaIndices(domItems, selectedMedia);
    if (mediaIndices.some(idx => idx < 0 || idx >= selectedMedia.length)) {
      return false;
    }

    const slotItems = mediaIndices.map(idx => selectedMedia[idx]);
    const [moved] = slotItems.splice(fromSlot, 1);
    slotItems.splice(toSlot, 0, moved);

    const nextMedia = selectedMedia.slice();
    for (let i = 0; i < mediaIndices.length; i++) {
      nextMedia[mediaIndices[i]] = slotItems[i];
    }

    setSelectedMedia(nextMedia);
    return true;
  }

  function computeAttachmentTargetSlot(rects, clientX, clientY, fallbackSlot) {
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (
        clientX >= r.left - 4
        && clientX <= r.right + 4
        && clientY >= r.top - 4
        && clientY <= r.bottom + 4
      ) {
        return i;
      }
    }
    let bestSlot = fallbackSlot;
    let bestDist = Infinity;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dist = Math.hypot(clientX - cx, clientY - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestSlot = i;
      }
    }
    return bestSlot;
  }

  let activeAttDrag = null;

  function cleanupAttachmentDrag({ commit = false } = {}) {
    const drag = activeAttDrag;
    if (!drag) return;
    activeAttDrag = null;

    if (drag.ghostEl) {
      drag.ghostEl.remove();
    }
    delete document.documentElement.dataset.aglgAttReordering;

    for (const item of drag.items) {
      if (!item?.isConnected) continue;
      delete item.dataset.aglgAttDragging;
      item.style.removeProperty('transform');
      item.style.removeProperty('transition');
    }

    if (drag.active) {
      attDragSuppressClickUntil = performance.now() + 280;
      if (commit && drag.targetSlot !== drag.fromSlot) {
        commitAttachmentReorder(drag.container, drag.fromSlot, drag.targetSlot);
        requestAnimationFrame(() => {
          if (!state.disposed) mountAttachmentRefBadges();
        });
        setTimeout(() => {
          if (!state.disposed) mountAttachmentRefBadges();
        }, 120);
      }
    }
  }

  function applyAttachmentDisplacement(drag) {
    const { items, rects, fromSlot, targetSlot } = drag;
    const ease = isReducedMotion() ? 'none' : 'transform 160ms cubic-bezier(0.2, 0.72, 0.24, 1)';
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item?.isConnected || i === fromSlot) continue;
      let destSlot = i;
      if (targetSlot > fromSlot && i > fromSlot && i <= targetSlot) {
        destSlot = i - 1;
      } else if (targetSlot < fromSlot && i >= targetSlot && i < fromSlot) {
        destSlot = i + 1;
      }
      const dx = rects[destSlot].left - rects[i].left;
      const dy = rects[destSlot].top - rects[i].top;
      item.style.transition = ease;
      item.style.transform = (dx !== 0 || dy !== 0)
        ? `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`
        : '';
    }
  }

  function createAttachmentDragGhost(attEl, rect) {
    const ghost = attEl.cloneNode(true);
    ghost.classList.add('aglg-att-drag-ghost');
    ghost.setAttribute('data-aglg-root', 'att-drag-ghost');
    ghost.removeAttribute('data-tooltip-id');
    ghost.removeAttribute('data-aglg-att-dragging');
    for (const rem of ghost.querySelectorAll('[data-testid="input-attachment-remove"], [data-aglg-root="att-ref-btn"]')) {
      rem.remove();
    }
    ghost.style.left = `${Math.round(rect.left)}px`;
    ghost.style.top = `${Math.round(rect.top)}px`;
    ghost.style.width = `${Math.round(rect.width)}px`;
    ghost.style.height = `${Math.round(rect.height)}px`;
    document.body.append(ghost);
    return ghost;
  }

  const onAttDragStart = e => {
    if (!isPluginUiActive()) return;
    const targetEl = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (targetEl?.closest?.('[data-aglg-root="att-ref-btn"]')) return;
    const attEl = targetEl?.closest?.('.surface-composer-card [data-testid="input-attachment"]');
    if (!attEl) return;
    const container = attEl.parentElement;
    const count = container ? container.querySelectorAll(':scope > [data-testid="input-attachment"]').length : 0;
    if (count >= 2) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  document.addEventListener('dragstart', onAttDragStart, true);
  cleanupFns.push(() => document.removeEventListener('dragstart', onAttDragStart, true));

  const onAttPointerDown = e => {
    if (!isPluginUiActive() || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const targetEl = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (!targetEl || targetEl.closest?.('[data-aglg-root]')) return;
    if (targetEl.closest?.('[data-testid="input-attachment-remove"], [data-aglg-root="att-ref-btn"]')) return;

    const attEl = targetEl.closest?.('.surface-composer-card [data-testid="input-attachment"]');
    if (!attEl) return;
    const container = attEl.parentElement;
    if (!container) return;

    const items = [...container.querySelectorAll(':scope > [data-testid="input-attachment"]')];
    if (items.length < 2) return;
    const fromSlot = items.indexOf(attEl);
    if (fromSlot < 0) return;

    if (!resolveComposerMediaBinding(attEl)) return;

    cleanupAttachmentDrag({ commit: false });

    const rects = items.map(node => node.getBoundingClientRect());
    const startRect = rects[fromSlot];
    activeAttDrag = {
      pointerId: e.pointerId,
      attEl,
      container,
      items,
      fromSlot,
      targetSlot: fromSlot,
      rects,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - startRect.left,
      offsetY: e.clientY - startRect.top,
      active: false,
      ghostEl: null
    };
  };
  document.addEventListener('pointerdown', onAttPointerDown, true);
  cleanupFns.push(() => document.removeEventListener('pointerdown', onAttPointerDown, true));

  const onAttPointerMove = e => {
    const drag = activeAttDrag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.container.isConnected || !drag.attEl.isConnected) {
      cleanupAttachmentDrag({ commit: false });
      return;
    }

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < 5) return;
      drag.active = true;
      drag.attEl.dataset.aglgAttDragging = '1';
      document.documentElement.dataset.aglgAttReordering = '1';
      drag.ghostEl = createAttachmentDragGhost(drag.attEl, drag.rects[drag.fromSlot]);
      try { window.getSelection?.()?.removeAllRanges?.(); } catch {}
    }

    if (drag.ghostEl) {
      drag.ghostEl.style.left = `${Math.round(e.clientX - drag.offsetX)}px`;
      drag.ghostEl.style.top = `${Math.round(e.clientY - drag.offsetY)}px`;
    }

    const nextSlot = computeAttachmentTargetSlot(drag.rects, e.clientX, e.clientY, drag.targetSlot);
    if (nextSlot !== drag.targetSlot) {
      drag.targetSlot = nextSlot;
      applyAttachmentDisplacement(drag);
    }
  };
  window.addEventListener('pointermove', onAttPointerMove, true);
  cleanupFns.push(() => window.removeEventListener('pointermove', onAttPointerMove, true));

  const onAttPointerUp = e => {
    const drag = activeAttDrag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    cleanupAttachmentDrag({ commit: true });
  };
  window.addEventListener('pointerup', onAttPointerUp, true);
  cleanupFns.push(() => window.removeEventListener('pointerup', onAttPointerUp, true));

  const onAttPointerCancel = e => {
    const drag = activeAttDrag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    cleanupAttachmentDrag({ commit: false });
  };
  window.addEventListener('pointercancel', onAttPointerCancel, true);
  cleanupFns.push(() => window.removeEventListener('pointercancel', onAttPointerCancel, true));

  const onAttKeyDown = e => {
    if (e.key === 'Escape' && activeAttDrag?.active) {
      e.preventDefault();
      e.stopPropagation();
      cleanupAttachmentDrag({ commit: false });
    }
  };
  document.addEventListener('keydown', onAttKeyDown, true);
  cleanupFns.push(() => document.removeEventListener('keydown', onAttKeyDown, true));
  cleanupFns.push(() => cleanupAttachmentDrag({ commit: false }));

  // ---------------------------------------------------------------------------
  // Click-to-Insert "如图 N 所示" Badge on Composer Image Attachments
  // ---------------------------------------------------------------------------
  var composerLastCaretRanges = new WeakMap();
  var COMPOSER_EDITABLE_IN_CARD_SELECTOR = 'div[aria-label="Message input"][contenteditable="true"], div[data-agy-original-aria-label="Message input"][contenteditable="true"], [contenteditable="true"], textarea';

  function getComposerEditableSelector() {
    return COMPOSER_EDITABLE_IN_CARD_SELECTOR
      || 'div[aria-label="Message input"][contenteditable="true"], div[data-agy-original-aria-label="Message input"][contenteditable="true"], [contenteditable="true"], textarea';
  }

  function saveCaretRangeForEditable(editable) {
    if (!editable || !editable.isConnected || !editable.isContentEditable) return;
    const sel = window.getSelection?.();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!editable.contains(range.startContainer) || !editable.contains(range.endContainer)) return;
    if (!composerLastCaretRanges) composerLastCaretRanges = new WeakMap();
    composerLastCaretRanges.set(editable, range.cloneRange());
  }

  const onTrackComposerCaret = () => {
    if (state.disposed) return;
    const active = document.activeElement;
    if (!active || !active.closest?.('.surface-composer-card')) return;
    if (active.isContentEditable) {
      saveCaretRangeForEditable(active);
    }
  };
  document.addEventListener('selectionchange', onTrackComposerCaret);
  document.addEventListener('keyup', onTrackComposerCaret, true);
  document.addEventListener('mouseup', onTrackComposerCaret, true);
  document.addEventListener('input', onTrackComposerCaret, true);
  cleanupFns.push(() => {
    document.removeEventListener('selectionchange', onTrackComposerCaret);
    document.removeEventListener('keyup', onTrackComposerCaret, true);
    document.removeEventListener('mouseup', onTrackComposerCaret, true);
    document.removeEventListener('input', onTrackComposerCaret, true);
  });

  function isRangeInside(range, root) {
    if (!range || !root) return false;
    try {
      return Boolean(
        range.startContainer?.isConnected
        && range.endContainer?.isConnected
        && root.contains(range.startContainer)
        && root.contains(range.endContainer)
      );
    } catch {
      return false;
    }
  }

  function insertAttachmentRefAtCaret(card, index) {
    const editable = card?.querySelector?.(getComposerEditableSelector());
    if (!editable || !editable.isConnected) return false;

    const refText = `如图 ${index} 所示`;

    if (editable.tagName === 'TEXTAREA' || editable.tagName === 'INPUT') {
      return insertTextInEditable(editable, refText);
    }

    const sel = window.getSelection?.();
    const curHasLiveRange = Boolean(
      document.activeElement === editable
      && sel
      && sel.rangeCount > 0
      && isRangeInside(sel.getRangeAt(0), editable)
    );
    const savedRange = composerLastCaretRanges?.get?.(editable);

    if (!curHasLiveRange) {
      editable.focus({ preventScroll: true });
      if (sel) {
        sel.removeAllRanges();
        if (isRangeInside(savedRange, editable)) {
          try {
            sel.addRange(savedRange.cloneRange());
          } catch {}
        }
        if (sel.rangeCount === 0 || !isRangeInside(sel.getRangeAt(0), editable)) {
          const endRange = document.createRange();
          endRange.selectNodeContents(editable);
          endRange.collapse(false);
          sel.addRange(endRange);
        }
      }
    }

    const inserted = insertTextInEditable(editable, refText);
    if (inserted) {
      requestAnimationFrame(() => {
        if (state.disposed) return;
        saveCaretRangeForEditable(editable);
        if (typeof scheduleSmoothCaret === 'function' && typeof caretEntries !== 'undefined' && caretEntries.has(editable)) {
          scheduleSmoothCaret(editable);
        }
      });
    }
    return inserted;
  }

  function isImageAttachmentNode(attEl) {
    if (!attEl?.isConnected) return false;
    const img = attEl.querySelector('img');
    if (!img) return false;
    return img.dataset?.testid !== 'user-message-video-preview';
  }

  function mountAttachmentRefBadges() {
    if (!isPluginUiActive()) {
      for (const btn of document.querySelectorAll('[data-aglg-root="att-ref-btn"]')) btn.remove();
      return;
    }

    for (const btn of document.querySelectorAll('[data-aglg-root="att-ref-btn"]')) {
      const attEl = btn.closest('[data-testid="input-attachment"]');
      if (!attEl || !attEl.closest('.surface-composer-card') || !isImageAttachmentNode(attEl)) {
        btn.remove();
      }
    }

    for (const card of document.querySelectorAll('.surface-composer-card')) {
      const imgAtts = [];
      for (const attEl of card.querySelectorAll('[data-testid="input-attachment"]')) {
        if (isImageAttachmentNode(attEl)) imgAtts.push(attEl);
      }

      imgAtts.forEach((attEl, idx) => {
        const num = idx + 1;
        const label = String(num);
        const tip = `点击在光标处插入「如图 ${num} 所示」`;
        let btn = attEl.querySelector(':scope > [data-aglg-root="att-ref-btn"]');
        if (!btn) {
          btn = el('button', {
            type: 'button',
            className: 'aglg-att-ref-btn no-focus-ring',
            'data-aglg-root': 'att-ref-btn',
            'data-att-index': String(num),
            title: tip,
            'aria-label': tip,
            onPointerdown: ev => {
              ev.preventDefault();
              ev.stopPropagation();
            },
            onMousedown: ev => {
              ev.preventDefault();
              ev.stopPropagation();
            },
            onClick: ev => {
              ev.preventDefault();
              ev.stopPropagation();
              const curCard = btn.closest('.surface-composer-card') || card;
              const curIdx = Number(btn.dataset.attIndex) || num;
              insertAttachmentRefAtCaret(curCard, curIdx);
            }
          }, label);
          attEl.append(btn);
        } else {
          if (btn.dataset.attIndex !== String(num)) btn.dataset.attIndex = String(num);
          if (btn.textContent !== label) btn.textContent = label;
          if (btn.title !== tip) btn.title = tip;
          if (btn.getAttribute('aria-label') !== tip) btn.setAttribute('aria-label', tip);
        }
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Composer Multi-Draft Left-Attached Tray (Scheme B)
  // ---------------------------------------------------------------------------
  var AGLG_DRAFT_STORAGE_KEY = 'aglg-composer-drafts-v1';
  var AGLG_MAX_DRAFT_SCOPES = 30;
  var AGLG_MAX_DRAFTS_PER_SCOPE = 20;
  var AGLG_MAX_SINGLE_MEDIA_JSON_BYTES = 1500 * 1024;
  var AGLG_MAX_TOTAL_MEDIA_JSON_BYTES = 4 * 1024 * 1024;
  var draftStore = window.__aglgDraftStore || (window.__aglgDraftStore = new Map());
  var draftComposerListeners = new WeakSet();
  var activeDraftPopover = null; // { popEl, composerEl, anchorBtn, scopeKey }
  var draftQueueingInProgress = false;
  var draftsHydratedFromHost = false;
  var draftsHostFetchInFlight = false;
  var draftsLegacyMigrated = false;
  var draftsSyncVersion = 0;
  var draftsPendingWrites = 0;
  var draftsNeedsResync = false;
  var DRAFT_CONV_PREFIX_RE = /(?:^|[:/])(?:c|conv|conversation|cascade|chat)[:/]([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:$|[:/?#])/i;

  function getDraftStore() {
    return draftStore || (draftStore = window.__aglgDraftStore || (window.__aglgDraftStore = new Map()));
  }

  function getDraftComposerListeners() {
    return draftComposerListeners || (draftComposerListeners = new WeakSet());
  }

  function normalizeDraftScopeKey(rawScopeKey, card, explicitConvId = '') {
    const scopeAttr = card?.closest?.('[data-conversation-id]')?.getAttribute?.('data-conversation-id') || '';
    const attrMatch = scopeAttr.match(UUID_RE);
    if (attrMatch?.[0]) return attrMatch[0];

    const explicitMatch = String(explicitConvId || '').match(UUID_RE);
    if (explicitMatch?.[0]) return explicitMatch[0];

    if (typeof detectConversationId === 'function') {
      const detected = String(detectConversationId(card) || '').match(UUID_RE);
      if (detected?.[0]) return detected[0];
    }

    const inSidePanel = Boolean(card?.closest?.('[data-side-panel-body="true"]'));
    if (!inSidePanel) {
      const urlConvId = extractConversationIdFromUrl(location);
      if (urlConvId) return urlConvId;
    }

    const raw = String(rawScopeKey || '').trim();
    if (raw) {
      const convPrefixed = raw.match(DRAFT_CONV_PREFIX_RE);
      if (convPrefixed?.[1]) return convPrefixed[1];
      return `draft:${raw.slice(0, 160)}`;
    }

    if (!inSidePanel) {
      const projId = extractProjectIdFromUrl(location);
      if (projId) return `new:project:${projId}`;
    }

    return '__new__';
  }

  function normalizeLegacyScopeKey(rawKey) {
    const raw = String(rawKey || '').trim();
    if (!raw) return '__new__';
    if (raw === '__new__' || raw.startsWith('draft:') || raw.startsWith('new:')) {
      return raw.slice(0, 200);
    }
    if (EXACT_UUID_RE.test(raw)) return raw;
    const convPrefixed = raw.match(DRAFT_CONV_PREFIX_RE);
    if (convPrefixed?.[1]) return convPrefixed[1];
    if (/project|workspace/i.test(raw)) return `draft:${raw.slice(0, 160)}`;
    return raw.slice(0, 180);
  }

  function toPlainJsonValue(val, depth = 0) {
    if (depth > 8 || val === null || val === undefined) return null;
    const t = typeof val;
    if (t === 'string' || t === 'boolean') return val;
    if (t === 'number') return Number.isFinite(val) ? val : null;
    if (t !== 'object') return null;
    if (typeof Blob !== 'undefined' && val instanceof Blob) return null;
    if (typeof Node !== 'undefined' && val instanceof Node) return null;
    if (Array.isArray(val)) {
      const arr = [];
      for (let i = 0; i < val.length; i++) {
        arr.push(toPlainJsonValue(val[i], depth + 1));
      }
      return arr;
    }
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (typeof v === 'function' || typeof v === 'symbol' || v === undefined) continue;
      const clean = toPlainJsonValue(v, depth + 1);
      if (clean !== null || v === null) out[k] = clean;
    }
    return out;
  }

  function serializeMediaForDisk(media) {
    if (!Array.isArray(media) || !media.length) return [];
    const out = [];
    let totalBytes = 0;
    const maxSingle = AGLG_MAX_SINGLE_MEDIA_JSON_BYTES || (1500 * 1024);
    const maxTotal = AGLG_MAX_TOTAL_MEDIA_JSON_BYTES || (4 * 1024 * 1024);
    for (const item of media) {
      if (!item || typeof item !== 'object') continue;
      const plain = toPlainJsonValue(item);
      if (!plain || Array.isArray(plain) || !Object.keys(plain).length) continue;
      let bytes = 0;
      try {
        const json = JSON.stringify(plain);
        bytes = json.length;
      } catch {
        continue;
      }
      if (bytes <= 2 || bytes > maxSingle || totalBytes + bytes > maxTotal) continue;
      totalBytes += bytes;
      out.push(plain);
    }
    return out;
  }

  function serializeDraftForPersistence(d) {
    const editorJson = d?.editorJson && typeof d.editorJson === 'object' && !Array.isArray(d.editorJson)
      ? toPlainJsonValue(d.editorJson)
      : null;
    const media = serializeMediaForDisk(d?.media);
    const imageCount = Number(d?.imageCount) || 0;
    const fileCount = Number(d?.fileCount) || 0;
    return {
      id: String(d?.id || ''),
      createdAt: Number(d?.createdAt) || 0,
      plainText: typeof d?.plainText === 'string' ? d.plainText : '',
      editorJson,
      mentionCount: Number(d?.mentionCount) || 0,
      imageCount,
      fileCount,
      media,
      textOnlyFallback: Boolean((imageCount + fileCount) > media.length)
    };
  }

  function serializeDraftForLocalFallback(d) {
    return {
      id: String(d?.id || ''),
      createdAt: Number(d?.createdAt) || 0,
      plainText: typeof d?.plainText === 'string' ? d.plainText : '',
      editorJson: d?.editorJson && typeof d.editorJson === 'object' && !Array.isArray(d.editorJson)
        ? toPlainJsonValue(d.editorJson)
        : null,
      mentionCount: Number(d?.mentionCount) || 0,
      imageCount: Number(d?.imageCount) || 0,
      fileCount: Number(d?.fileCount) || 0,
      textOnlyFallback: true
    };
  }

  function loadPersistedDraftsMap() {
    try {
      const raw = localStorage.getItem(AGLG_DRAFT_STORAGE_KEY || 'aglg-composer-drafts-v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeLocalDraftsFallbackMap(allMap) {
    try {
      const maxPerScope = AGLG_MAX_DRAFTS_PER_SCOPE || 20;
      const maxScopes = AGLG_MAX_DRAFT_SCOPES || 30;
      const slim = {};
      const entries = Object.entries(allMap || {})
        .filter(([k, list]) => k && Array.isArray(list) && list.length > 0)
        .sort((a, b) => (Number(b[1]?.[0]?.createdAt) || 0) - (Number(a[1]?.[0]?.createdAt) || 0))
        .slice(0, maxScopes);
      for (const [k, list] of entries) {
        slim[k] = list.slice(0, maxPerScope).map(serializeDraftForLocalFallback);
      }
      localStorage.setItem(AGLG_DRAFT_STORAGE_KEY || 'aglg-composer-drafts-v1', JSON.stringify(slim));
    } catch {}
  }

  function persistScopeDraftsLocal(scopeKey, list) {
    try {
      const all = loadPersistedDraftsMap();
      if (!list || list.length === 0) {
        delete all[scopeKey];
      } else {
        all[scopeKey] = list.slice(0, AGLG_MAX_DRAFTS_PER_SCOPE || 20).map(serializeDraftForLocalFallback);
      }
      writeLocalDraftsFallbackMap(all);
    } catch {}
  }

  function collectLegacyDraftsDiff(referenceMap) {
    const legacyRaw = loadPersistedDraftsMap();
    const legacyDiff = {};
    let hasDiff = false;
    for (const [rawScope, rawList] of Object.entries(legacyRaw)) {
      if (!Array.isArray(rawList) || !rawList.length) continue;
      const normScope = normalizeLegacyScopeKey(rawScope);
      const existingIds = new Set((referenceMap?.[normScope] || []).map(d => d?.id).filter(Boolean));
      const missing = rawList.filter(d => d && typeof d === 'object' && d.id && !existingIds.has(d.id));
      if (missing.length) {
        legacyDiff[normScope] = (legacyDiff[normScope] || []).concat(missing);
        hasDiff = true;
      }
    }
    return hasDiff ? legacyDiff : null;
  }

  function applyPersistedDraftsMap(persistedMap) {
    if (!persistedMap || typeof persistedMap !== 'object' || Array.isArray(persistedMap)) return;
    draftsHydratedFromHost = true;

    let legacyDiff = null;
    if (!draftsLegacyMigrated) {
      draftsLegacyMigrated = true;
      legacyDiff = collectLegacyDraftsDiff(persistedMap);
    }

    const effectiveMap = {};
    for (const [k, list] of Object.entries(persistedMap)) {
      if (k && Array.isArray(list) && list.length > 0) effectiveMap[k] = list.slice();
    }
    if (legacyDiff) {
      for (const [normScope, missing] of Object.entries(legacyDiff)) {
        const cur = Array.isArray(effectiveMap[normScope]) ? effectiveMap[normScope] : [];
        const seen = new Set(cur.map(d => d?.id).filter(Boolean));
        effectiveMap[normScope] = [...cur, ...missing.filter(d => !seen.has(d.id))];
      }
    }

    const store = getDraftStore();
    const prevByKey = new Map();
    for (const [sk, list] of store.entries()) {
      for (const d of list || []) {
        if (d?.id) prevByKey.set(`${sk}\0${d.id}`, d);
      }
    }

    const nextKeys = new Set();
    for (const [scopeKey, rawList] of Object.entries(effectiveMap)) {
      if (!scopeKey || !Array.isArray(rawList) || !rawList.length) continue;
      nextKeys.add(scopeKey);
      const mergedList = rawList.map(item => {
        const prev = item?.id ? prevByKey.get(`${scopeKey}\0${item.id}`) : null;
        const diskMedia = Array.isArray(item?.media) ? item.media : [];
        const liveMedia = prev && Array.isArray(prev.media) && prev.media.length > 0 ? prev.media : diskMedia;
        return {
          ...item,
          editorState: prev?.editorState || null,
          media: liveMedia,
          textOnlyFallback: Boolean((Number(item?.imageCount || 0) + Number(item?.fileCount || 0)) > liveMedia.length)
        };
      });
      store.set(scopeKey, mergedList);
    }
    for (const existingKey of [...store.keys()]) {
      if (!nextKeys.has(existingKey)) {
        store.delete(existingKey);
      }
    }

    writeLocalDraftsFallbackMap(effectiveMap);
    syncAllDraftTrays();
    if (activeDraftPopover) {
      renderDraftPopoverContent();
    }

    if (legacyDiff && typeof callHost === 'function') {
      void callHost('drafts.merge', { drafts: legacyDiff })
        .then(merged => {
          if (!state.disposed && merged && typeof merged === 'object') {
            applyPersistedDraftsMap(merged);
          }
        })
        .catch(() => {
          draftsLegacyMigrated = false;
        });
    }
  }

  async function hydrateDraftsFromHost(force = false) {
    if (state.disposed || typeof callHost !== 'function') return;
    if (draftsPendingWrites > 0) {
      draftsNeedsResync = true;
      return;
    }
    if (draftsHostFetchInFlight && !force) return;
    const reqVer = draftsSyncVersion;
    draftsHostFetchInFlight = true;
    try {
      const diskMap = await callHost('drafts.get');
      if (state.disposed) return;
      if (draftsPendingWrites > 0 || reqVer !== draftsSyncVersion) {
        draftsNeedsResync = true;
        return;
      }
      if (diskMap && typeof diskMap === 'object' && !Array.isArray(diskMap)) {
        applyPersistedDraftsMap(diskMap);
      }
    } catch {
    } finally {
      draftsHostFetchInFlight = false;
    }
  }

  globalThis.__aglgApplyDrafts = persistedMap => {
    if (state.disposed) return;
    if (draftsPendingWrites > 0) {
      draftsNeedsResync = true;
      return;
    }
    applyPersistedDraftsMap(persistedMap);
  };
  globalThis.__aglgReloadDrafts = () => {
    if (state.disposed) return;
    if (draftsPendingWrites > 0) {
      draftsNeedsResync = true;
      return;
    }
    void hydrateDraftsFromHost(true);
  };

  function getDraftsForScope(scopeKey) {
    const store = getDraftStore();
    if (store.has(scopeKey)) {
      return store.get(scopeKey);
    }
    if (draftsHydratedFromHost) {
      store.set(scopeKey, []);
      return [];
    }
    const persisted = loadPersistedDraftsMap();
    const list = Array.isArray(persisted[scopeKey])
      ? persisted[scopeKey].map(d => ({ ...d, media: Array.isArray(d.media) ? d.media : [] }))
      : [];
    store.set(scopeKey, list);
    return list;
  }

  function setDraftsForScope(scopeKey, list) {
    const store = getDraftStore();
    const trimmed = list.slice(0, AGLG_MAX_DRAFTS_PER_SCOPE || 20);
    store.set(scopeKey, trimmed);
    persistScopeDraftsLocal(scopeKey, trimmed);
    if (typeof callHost === 'function') {
      draftsSyncVersion += 1;
      draftsPendingWrites += 1;
      const writeVer = draftsSyncVersion;
      const finishWrite = (nextMap, ok) => {
        draftsPendingWrites = Math.max(0, draftsPendingWrites - 1);
        if (state.disposed) return;
        if (draftsPendingWrites === 0) {
          if (draftsNeedsResync || writeVer !== draftsSyncVersion) {
            draftsNeedsResync = false;
            void hydrateDraftsFromHost(true);
          } else if (ok && nextMap && typeof nextMap === 'object' && !Array.isArray(nextMap)) {
            applyPersistedDraftsMap(nextMap);
          }
        }
      };
      void callHost('drafts.setScope', {
        scopeKey,
        list: trimmed.map(serializeDraftForPersistence)
      }).then(
        nextMap => finishWrite(nextMap, true),
        () => finishWrite(null, false)
      );
    }
    return trimmed;
  }

  function resolveComposerDraftBinding(composerEl) {
    if (!composerEl || !composerEl.isConnected) return null;
    const card = composerEl.classList?.contains('surface-composer-card')
      ? composerEl
      : (composerEl.querySelector('.surface-composer-card') || composerEl);
    const editable = card?.querySelector?.(getComposerEditableSelector());
    if (!editable || !editable.isConnected) return null;

    let explicitConvId = '';
    let rawDraftScopeKey = '';
    let mediaState = null;
    let mediaDispatch = null;
    let mediaRef = null;
    let mediaSetter = null;

    if (typeof getReactFiber === 'function') {
      let fiber = getReactFiber(card);
      for (let d = 0; fiber && d < 40; d++, fiber = fiber.return) {
        const props = fiber.memoizedProps;
        if (!props || typeof props !== 'object') continue;

        if (!explicitConvId) {
          const directId = props.conversationId || props.cascadeId;
          if (typeof directId === 'string' && UUID_RE.test(directId)) {
            explicitConvId = directId.match(UUID_RE)[0];
          } else {
            const provider = props.value?.cascadeContext?.state?.agentStateProvider;
            if (provider) {
              const snap = typeof provider.getState === 'function' ? provider.getState() : provider;
              const snapId = snap?.conversationId || snap?.cascadeId;
              if (typeof snapId === 'string' && UUID_RE.test(snapId)) {
                explicitConvId = snapId.match(UUID_RE)[0];
              }
            }
          }
        }

        if (!rawDraftScopeKey && typeof props.draftScopeKey === 'string') {
          const trimmedKey = props.draftScopeKey.trim();
          if (trimmedKey) rawDraftScopeKey = trimmedKey;
        }

        if (!mediaSetter && ('draftScopeKey' in props || 'cascadeId' in props)) {
          let h = fiber.memoizedState;
          const hooks = [];
          for (let i = 0; h && i < 140; i++, h = h.next) {
            hooks.push(h);
          }
          let fallbackState = null;
          let fallbackDispatch = null;
          let fallbackRef = null;
          let fallbackSetter = null;
          for (let i = 0; i < hooks.length - 2; i++) {
            const h0 = hooks[i];
            const h1 = hooks[i + 1];
            const h2 = hooks[i + 2];
            if (
              h0.queue && typeof h0.queue.dispatch === 'function' && Array.isArray(h0.memoizedState)
              && h1.memoizedState && typeof h1.memoizedState === 'object' && 'current' in h1.memoizedState && Array.isArray(h1.memoizedState.current)
              && Array.isArray(h2.memoizedState) && typeof h2.memoizedState[0] === 'function' && Array.isArray(h2.memoizedState[1]) && h2.memoizedState[1].length === 0
            ) {
              let fnSrc = '';
              try { fnSrc = String(h2.memoizedState[0]); } catch {}
              if (fnSrc.includes('.current') || h1.memoizedState.current === h0.memoizedState) {
                mediaState = h0.memoizedState;
                mediaDispatch = h0.queue.dispatch;
                mediaRef = h1.memoizedState;
                mediaSetter = h2.memoizedState[0];
                break;
              }
              if (!fallbackSetter) {
                fallbackState = h0.memoizedState;
                fallbackDispatch = h0.queue.dispatch;
                fallbackRef = h1.memoizedState;
                fallbackSetter = h2.memoizedState[0];
              }
            }
          }
          if (!mediaSetter && fallbackSetter) {
            mediaState = fallbackState;
            mediaDispatch = fallbackDispatch;
            mediaRef = fallbackRef;
            mediaSetter = fallbackSetter;
          }
        }

        if (explicitConvId && mediaSetter) break;
      }
    }

    const scopeKey = normalizeDraftScopeKey(rawDraftScopeKey, card, explicitConvId);

    return {
      composerEl,
      card,
      editable,
      scopeKey,
      getMedia: () => {
        if (Array.isArray(mediaRef?.current) && mediaRef.current.length > 0) return mediaRef.current.slice();
        if (Array.isArray(mediaState) && mediaState.length > 0) return mediaState.slice();
        return [];
      },
      setMedia: arr => {
        const next = Array.isArray(arr) ? arr.slice() : [];
        if (typeof mediaSetter === 'function') {
          mediaSetter(next);
        }
        if (next.length === 0 && typeof mediaDispatch === 'function' && (!mediaRef?.current || mediaRef.current.length === 0)) {
          mediaDispatch(next);
        }
      }
    };
  }

  function collectMentionLabels(editorJson) {
    const labels = [];
    const walk = node => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'contextScopeItemMention' || node.type === 'beautifulMention') {
        const label = String(node.value || node.trigger || '').trim();
        if (label) labels.push(label);
      }
      if (Array.isArray(node.children)) {
        for (const ch of node.children) walk(ch);
      }
    };
    walk(editorJson?.root);
    return labels;
  }

  function countMediaKinds(media) {
    let imageCount = 0;
    let fileCount = 0;
    for (const m of media || []) {
      const mime = String(m?.mimeType || '').toLowerCase();
      if (mime.startsWith('image/')) imageCount += 1;
      else fileCount += 1;
    }
    return { imageCount, fileCount };
  }

  function hasComposerContent(binding) {
    if (!binding) return false;
    if (binding.getMedia().length > 0) return true;
    const { editable } = binding;
    const ed = editable.__lexicalEditor;
    if (ed && typeof ed.getEditorState === 'function') {
      try {
        const es = ed.getEditorState();
        if (typeof es.isEmpty === 'function' && !es.isEmpty()) {
          const json = typeof es.toJSON === 'function' ? es.toJSON() : null;
          if (collectMentionLabels(json).length > 0) return true;
        }
      } catch {}
    }
    const stripped = (editable.textContent || '').replace(/[\u200B\u200C\u200D\uFEFF\s]/g, '');
    if (stripped.length > 0) return true;
    return Boolean(editable.querySelector?.('bdi, img, button, [data-lexical-decorator="true"]'));
  }

  function captureDraftSnapshot(binding) {
    const { editable } = binding;
    const ed = editable.__lexicalEditor;
    let editorState = null;
    let editorJson = null;
    let plainText = '';
    if (ed && typeof ed.getEditorState === 'function') {
      try {
        const cur = ed.getEditorState();
        editorState = typeof cur.clone === 'function' ? cur.clone() : cur;
        editorJson = typeof cur.toJSON === 'function' ? cur.toJSON() : null;
      } catch {}
    }
    if (editable.tagName === 'TEXTAREA' || editable.tagName === 'INPUT') {
      plainText = editable.value || '';
    } else {
      plainText = (editable.innerText || editable.textContent || '').replace(/\u200B/g, '').trimEnd();
    }
    const mentions = collectMentionLabels(editorJson);
    const media = binding.getMedia();
    const { imageCount, fileCount } = countMediaKinds(media);
    return {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
      editorState,
      editorJson,
      plainText,
      mentionCount: mentions.length,
      media,
      imageCount,
      fileCount,
      textOnlyFallback: false
    };
  }

  function formatDraftSummary(draft) {
    const parts = [];
    if ((draft.plainText || '').replace(/[\u200B\s]/g, '').length > 0) parts.push('文本');
    if (draft.mentionCount > 0) parts.push(`${draft.mentionCount} 个引用`);
    if (draft.imageCount > 0) parts.push(`${draft.imageCount} 张图`);
    if (draft.fileCount > 0) parts.push(`${draft.fileCount} 个文件`);
    return parts.join(' + ') || '草稿内容';
  }

  function formatDraftRelativeTime(ts) {
    const diffSec = Math.max(0, Math.round((Date.now() - Number(ts || 0)) / 1000));
    if (diffSec < 60) return '刚刚';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} 分钟前`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} 小时前`;
    return `${Math.floor(diffHour / 24)} 天前`;
  }

  function clearComposerState(binding) {
    const { editable } = binding;
    if (editable.tagName === 'TEXTAREA' || editable.tagName === 'INPUT') {
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(editable), 'value')?.set;
      if (setter) setter.call(editable, '');
      else editable.value = '';
      editable.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      clearEditableInput(editable);
    }
    binding.setMedia([]);
    requestAnimationFrame(() => {
      if (state.disposed) return;
      mountAttachmentRefBadges();
      if (typeof scheduleSmoothCaret === 'function' && typeof caretEntries !== 'undefined' && caretEntries.has(editable)) {
        scheduleSmoothCaret(editable);
      }
    });
  }

  function applyDraftSnapshot(binding, draft) {
    const { editable } = binding;
    const ed = editable.__lexicalEditor;
    if (draft.editorState && ed && typeof ed.setEditorState === 'function') {
      try {
        const cloned = typeof draft.editorState.clone === 'function' ? draft.editorState.clone() : draft.editorState;
        ed.setEditorState(cloned);
        editable.focus({ preventScroll: true });
      } catch {
        setComposerInputText(editable, draft.plainText || '');
      }
    } else if (draft.editorJson && ed && typeof ed.parseEditorState === 'function' && typeof ed.setEditorState === 'function') {
      try {
        const parsed = ed.parseEditorState(draft.editorJson);
        ed.setEditorState(parsed);
        editable.focus({ preventScroll: true });
      } catch {
        setComposerInputText(editable, draft.plainText || '');
      }
    } else if (draft.plainText) {
      setComposerInputText(editable, draft.plainText);
    } else {
      clearEditableInput(editable);
    }
    binding.setMedia(Array.isArray(draft.media) ? draft.media : []);
    requestAnimationFrame(() => {
      if (state.disposed) return;
      mountAttachmentRefBadges();
      if (typeof scheduleSmoothCaret === 'function' && typeof caretEntries !== 'undefined' && caretEntries.has(editable)) {
        scheduleSmoothCaret(editable);
      }
    });
    setTimeout(() => {
      if (!state.disposed) mountAttachmentRefBadges();
    }, 120);
  }

  function syncDraftTrayEl(trayEl, binding) {
    if (!trayEl || !binding) return;
    const list = getDraftsForScope(binding.scopeKey);
    const hasContent = hasComposerContent(binding);
    const count = list.length;

    trayEl.dataset.hasDrafts = count > 0 ? '1' : '0';
    const saveBtn = trayEl.querySelector('.aglg-draft-btn-save');
    if (saveBtn) {
      saveBtn.dataset.empty = hasContent ? '0' : '1';
      saveBtn.setAttribute('aria-disabled', hasContent ? 'false' : 'true');
    }
    const listBtn = trayEl.querySelector('.aglg-draft-btn-list');
    const countEl = trayEl.querySelector('.aglg-draft-count');
    if (listBtn && countEl) {
      const label = count > 9 ? '9+' : String(count);
      countEl.hidden = count === 0;
      if (countEl.textContent !== label) countEl.textContent = label;
      const expanded = Boolean(activeDraftPopover && activeDraftPopover.composerEl === binding.composerEl);
      listBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    }
  }

  function syncAllDraftTrays() {
    for (const trayEl of document.querySelectorAll('[data-aglg-root="draft-tray"]')) {
      const card = trayEl.closest('.surface-composer-card');
      const binding = resolveComposerDraftBinding(card);
      if (binding) syncDraftTrayEl(trayEl, binding);
    }
  }

  function closeDraftPopover(immediate = false) {
    if (!activeDraftPopover) return;
    const pop = activeDraftPopover;
    activeDraftPopover = null;
    pop.anchorBtn?.setAttribute('aria-expanded', 'false');
    if (typeof dismissAnimatedEl === 'function') {
      dismissAnimatedEl(pop.popEl, { immediate, durationMs: 140 });
    } else {
      pop.popEl?.remove();
    }
  }

  function positionDraftPopover(popEl, anchorEl, composerEl) {
    if (!popEl || !anchorEl?.isConnected) return;
    const anchorRect = anchorEl.getBoundingClientRect();
    const cardRect = composerEl?.isConnected ? composerEl.getBoundingClientRect() : anchorRect;
    const pw = popEl.offsetWidth || 320;
    const ph = popEl.offsetHeight || 200;
    const margin = 12;
    const inFooter = Boolean(anchorEl.closest?.('[data-aglg-placement="footer"]'));
    let left = inFooter ? (anchorRect.right - pw) : cardRect.left;
    if (left + pw > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - pw - margin);
    }
    left = Math.max(margin, left);
    let top = cardRect.top - ph - 8;
    if (top < margin) {
      top = Math.min(window.innerHeight - ph - margin, cardRect.bottom + 8);
    }
    popEl.style.left = `${Math.round(left)}px`;
    popEl.style.top = `${Math.round(Math.max(margin, top))}px`;
  }

  function saveCurrentToDrafts(composerEl) {
    const binding = resolveComposerDraftBinding(composerEl);
    if (!binding) return false;
    if (!hasComposerContent(binding)) {
      if (typeof showToast === 'function') showToast('输入框暂无可暂存的内容', false);
      return false;
    }
    const snap = captureDraftSnapshot(binding);
    const list = getDraftsForScope(binding.scopeKey).slice();
    list.unshift(snap);
    setDraftsForScope(binding.scopeKey, list);
    clearComposerState(binding);
    syncAllDraftTrays();
    if (activeDraftPopover && activeDraftPopover.composerEl === binding.card) {
      renderDraftPopoverContent();
    }
    if (typeof showToast === 'function') {
      showToast(`已暂存到草稿箱（${formatDraftSummary(snap)}）`, false);
    }
    return true;
  }

  function restoreDraftAt(composerEl, draftId) {
    const binding = resolveComposerDraftBinding(composerEl);
    if (!binding) return false;
    const list = getDraftsForScope(binding.scopeKey).slice();
    const idx = list.findIndex(d => d.id === draftId);
    if (idx < 0) return false;

    const target = list[idx];
    const hadContent = hasComposerContent(binding);
    if (hadContent) {
      const currentSnap = captureDraftSnapshot(binding);
      list.splice(idx, 1, currentSnap);
    } else {
      list.splice(idx, 1);
    }
    setDraftsForScope(binding.scopeKey, list);
    applyDraftSnapshot(binding, target);
    syncAllDraftTrays();
    closeDraftPopover();
    if (typeof showToast === 'function') {
      showToast(
        hadContent
          ? `已互换草稿（${formatDraftSummary(target)}）`
          : `已恢复草稿（${formatDraftSummary(target)}）`,
        false
      );
    }
    return true;
  }

  function deleteDraftAt(composerEl, draftId) {
    const binding = resolveComposerDraftBinding(composerEl);
    if (!binding) return false;
    const list = getDraftsForScope(binding.scopeKey).filter(d => d.id !== draftId);
    setDraftsForScope(binding.scopeKey, list);
    syncAllDraftTrays();
    if (activeDraftPopover && activeDraftPopover.composerEl === binding.card) {
      renderDraftPopoverContent();
    }
    return true;
  }

  function clearAllDrafts(composerEl) {
    const binding = resolveComposerDraftBinding(composerEl);
    if (!binding) return;
    setDraftsForScope(binding.scopeKey, []);
    syncAllDraftTrays();
    closeDraftPopover();
    if (typeof showToast === 'function') showToast('已清空当前会话草稿箱', false);
  }

  function waitNextFrame() {
    return new Promise(resolve => requestAnimationFrame(resolve));
  }

  async function waitTwoFrames() {
    await waitNextFrame();
    await waitNextFrame();
  }

  async function waitUntil(predicate, timeoutMs = 2500, pollMs = 36) {
    const deadline = performance.now() + timeoutMs;
    while (!state.disposed) {
      let ok = false;
      try {
        ok = Boolean(predicate());
      } catch {
        ok = false;
      }
      if (ok) return true;
      if (performance.now() >= deadline) return false;
      await new Promise(r => setTimeout(r, pollMs));
    }
    return false;
  }

  function findVisibleComposerCard(preferredCard) {
    if (preferredCard?.isConnected) return preferredCard;
    for (const card of document.querySelectorAll('.surface-composer-card')) {
      if (card.closest('.aglg-shell, [role="dialog"], [role="alertdialog"], .agy-dialog')) continue;
      const r = card.getBoundingClientRect();
      if (r.width > 120 && r.height > 20) return card;
    }
    return null;
  }

  function resolveComposerSubmitHandle(composerEl) {
    const card = findVisibleComposerCard(composerEl);
    if (!card || typeof getReactFiber !== 'function') return null;

    let f = getReactFiber(card);
    let composerFiber = null;
    for (let i = 0; i < 16 && f; i++, f = f.return) {
      const p = f.memoizedProps;
      if (p && typeof p === 'object' && typeof p.handleSubmit === 'function' && 'isRunning' in p && 'canQueue' in p) {
        composerFiber = f;
        break;
      }
    }
    if (!composerFiber) return null;

    let submitProps = null;
    const queue = composerFiber.child ? [composerFiber.child] : [];
    const seen = new Set();
    while (queue.length && seen.size < 350) {
      const node = queue.shift();
      if (!node || seen.has(node)) continue;
      seen.add(node);
      const p = node.memoizedProps;
      if (p && typeof p === 'object' && typeof p.handleSubmit === 'function' && p.lexicalRef?.current && 'isRunning' in p && 'canQueue' in p) {
        submitProps = p;
        break;
      }
      if (node.child) queue.push(node.child);
      if (node.sibling) queue.push(node.sibling);
    }
    if (!submitProps) return null;

    const cp = composerFiber.memoizedProps || {};
    return {
      card,
      composerFiber,
      submit: submitProps.handleSubmit,
      editor: submitProps.lexicalRef.current,
      isRunning: Boolean(cp.isRunning),
      canQueue: Boolean(cp.canQueue),
      inExistingConversation: Boolean(cp.inExistingConversation),
      sendBlock: submitProps.sendBlock || cp.sendDisabledReason || null
    };
  }

  function isDraftSendable(draft) {
    if (!draft) return false;
    if ((draft.plainText || '').replace(/[\u200B\s]/g, '').length > 0) return true;
    if (draft.editorState || draft.editorJson) return true;
    if (!draft.textOnlyFallback && Array.isArray(draft.media) && draft.media.length > 0) return true;
    return false;
  }

  async function enqueueAllDrafts(composerEl) {
    if (draftQueueingInProgress || state.disposed) return false;

    const binding = resolveComposerDraftBinding(composerEl);
    if (!binding) {
      if (typeof showToast === 'function') showToast('未找到当前会话输入框', true);
      return false;
    }

    const submitInfo = resolveComposerSubmitHandle(binding.card);
    if (!submitInfo) {
      if (typeof showToast === 'function') showToast('未检测到当前会话发送通道', true);
      return false;
    }
    if (submitInfo.sendBlock) {
      if (typeof showToast === 'function') showToast('当前会话暂不可发送消息', true);
      return false;
    }

    const originScopeKey = binding.scopeKey;
    const rawList = getDraftsForScope(originScopeKey);
    if (rawList.length === 0) {
      if (typeof showToast === 'function') showToast('草稿箱暂无待发送内容', false);
      return false;
    }

    // Oldest -> newest (FIFO) execution order
    const sendQueue = rawList
      .filter(isDraftSendable)
      .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));

    if (sendQueue.length === 0) {
      if (typeof showToast === 'function') showToast('草稿箱内暂无可发送的文本或附件', true);
      return false;
    }

    closeDraftPopover();
    draftQueueingInProgress = true;

    let activeCard = binding.card;
    let savedComposerSnap = null;
    if (hasComposerContent(binding)) {
      savedComposerSnap = captureDraftSnapshot(binding);
      clearComposerState(binding);
      await waitTwoFrames();
    }

    const initialWasRunning = submitInfo.isRunning;
    let startedFirstDirectly = false;
    let sentCount = 0;
    let stoppedReason = '';

    try {
      for (let i = 0; i < sendQueue.length; i++) {
        if (state.disposed) break;
        const draft = sendQueue[i];

        activeCard = findVisibleComposerCard(activeCard);
        const curBinding = resolveComposerDraftBinding(activeCard);
        const curSubmit = resolveComposerSubmitHandle(activeCard);
        if (!curBinding || !curSubmit || curSubmit.sendBlock) {
          stoppedReason = curSubmit?.sendBlock ? '当前会话暂不可发送，已保留剩余草稿' : '会话输入框已切换，已保留剩余草稿';
          break;
        }
        activeCard = curBinding.card;

        applyDraftSnapshot(curBinding, draft);
        await waitTwoFrames();

        const needMedia = !draft.textOnlyFallback && Array.isArray(draft.media) && draft.media.length > 0;
        if (needMedia) {
          await waitUntil(() => {
            const b = resolveComposerDraftBinding(activeCard);
            return Boolean(b && b.getMedia().length >= draft.media.length);
          }, 360, 24);
          await waitNextFrame();
        }

        const freshSubmit = resolveComposerSubmitHandle(activeCard);
        if (!freshSubmit || freshSubmit.sendBlock) {
          stoppedReason = '发送状态已变更，已保留剩余草稿';
          break;
        }

        const prevInExisting = freshSubmit.inExistingConversation;
        const shouldSendDirectly = i === 0 && !initialWasRunning && !freshSubmit.isRunning;
        try {
          if (shouldSendDirectly) {
            startedFirstDirectly = true;
            freshSubmit.submit(freshSubmit.editor, undefined);
          } else {
            // MessageDeliveryStrategy.WHEN_IDLE === 2
            freshSubmit.submit(freshSubmit.editor, 2);
          }
        } catch {
          stoppedReason = '发送草稿时出现异常，已保留未发送草稿';
          break;
        }

        const accepted = await waitUntil(() => {
          const checkCard = findVisibleComposerCard(activeCard);
          const checkBinding = resolveComposerDraftBinding(checkCard);
          if (!checkBinding) return false;
          const checkSubmit = resolveComposerSubmitHandle(checkCard);
          if (!prevInExisting && checkSubmit?.inExistingConversation) return true;
          return !hasComposerContent(checkBinding);
        }, 2500, 40);

        if (!accepted) {
          stoppedReason = '等待上一条入队确认超时，已保留剩余草稿';
          break;
        }

        // Remove only after confirmed accepted by host composer
        const latestList = getDraftsForScope(originScopeKey).filter(d => d.id !== draft.id);
        setDraftsForScope(originScopeKey, latestList);
        syncAllDraftTrays();
        sentCount++;

        // Wait until first message flips conversation into running state before queueing remaining drafts
        if (i === 0 && shouldSendDirectly && sendQueue.length > 1) {
          const becameRunning = await waitUntil(() => {
            const cCard = findVisibleComposerCard(activeCard);
            const s = resolveComposerSubmitHandle(cCard);
            return Boolean(s && s.isRunning && s.canQueue);
          }, 3200, 45);
          if (!becameRunning) {
            stoppedReason = '第 1 条已发出，会话未进入可排队状态，剩余草稿已保留';
            break;
          }
        }

        if (i < sendQueue.length - 1) {
          await new Promise(r => setTimeout(r, 90));
        }
      }
    } finally {
      draftQueueingInProgress = false;
      if (savedComposerSnap) {
        const finalCard = findVisibleComposerCard(activeCard);
        const finalBinding = resolveComposerDraftBinding(finalCard);
        if (finalBinding && !hasComposerContent(finalBinding)) {
          applyDraftSnapshot(finalBinding, savedComposerSnap);
        } else if (finalBinding) {
          // If user typed new content while queueing ran, keep their editing and push saved draft back to top
          const curList = getDraftsForScope(originScopeKey).slice();
          curList.unshift(savedComposerSnap);
          setDraftsForScope(originScopeKey, curList);
        }
      }
      syncAllDraftTrays();
      if (activeDraftPopover) {
        renderDraftPopoverContent();
      }
      if (typeof showToast === 'function') {
        if (stoppedReason) {
          showToast(sentCount > 0 ? `已入队 ${sentCount} 条；${stoppedReason}` : stoppedReason, true);
        } else if (sentCount > 0) {
          if (startedFirstDirectly && sentCount > 1) {
            showToast(`已先发送最早的 1 条任务，其余 ${sentCount - 1} 条已按顺序加入队列`, false);
          } else if (startedFirstDirectly) {
            showToast('已发送草稿箱中的任务', false);
          } else {
            showToast(`已将 ${sentCount} 条草稿按顺序全部加入队列`, false);
          }
        }
      }
    }
    return sentCount > 0;
  }

  function renderDraftPopoverContent({ skipReposition = false } = {}) {
    if (!activeDraftPopover) return;
    const { popEl, composerEl, anchorBtn } = activeDraftPopover;
    const binding = resolveComposerDraftBinding(composerEl);
    if (!binding) {
      closeDraftPopover(true);
      return;
    }

    const list = getDraftsForScope(binding.scopeKey);
    const hasContent = hasComposerContent(binding);
    const submitInfo = resolveComposerSubmitHandle(binding.card);
    const sendableCount = list.filter(isDraftSendable).length;
    popEl.innerHTML = '';

    const headerActions = el('div', { className: 'aglg-draft-pop-actions' });
    if (hasContent) {
      headerActions.append(el('button', {
        type: 'button',
        className: 'aglg-draft-mini-btn',
        onClick: ev => {
          ev.stopPropagation();
          saveCurrentToDrafts(composerEl);
        }
      }, '暂存当前'));
    }
    if (list.length > 0) {
      const queueTip = submitInfo?.isRunning
        ? `按最早到最晚顺序将 ${sendableCount} 条草稿全部加入队列`
        : sendableCount > 1
          ? `先发出最早 1 条立即执行，其余 ${sendableCount - 1} 条按顺序自动队列`
          : '发送草稿箱中的第 1 条任务';
      headerActions.append(el('button', {
        type: 'button',
        className: 'aglg-draft-mini-btn aglg-draft-mini-btn-queue',
        disabled: draftQueueingInProgress || sendableCount === 0,
        title: queueTip,
        onClick: ev => {
          ev.stopPropagation();
          enqueueAllDrafts(composerEl);
        }
      }, draftQueueingInProgress ? '入队中…' : '一键队列'));
      headerActions.append(el('button', {
        type: 'button',
        className: 'aglg-draft-mini-btn aglg-draft-mini-btn-muted',
        disabled: draftQueueingInProgress,
        onClick: ev => {
          ev.stopPropagation();
          clearAllDrafts(composerEl);
        }
      }, '清空'));
    }

    const head = el('div', { className: 'aglg-pop-head' },
      el('div', { className: 'aglg-draft-pop-title-group' },
        el('span', { className: 'aglg-pop-title' }, '草稿箱'),
        el('span', { className: 'aglg-pop-sub' }, `${list.length} 条`)
      ),
      headerActions
    );
    popEl.append(head);

    if (list.length === 0) {
      popEl.append(el('div', { className: 'aglg-draft-empty' }, '暂无草稿，点击左侧「+」可先暂存当前输入与附件'));
    } else {
      const listEl = el('div', { className: 'aglg-draft-list' });
      for (const draft of list) {
        const previewText = (draft.plainText || '').replace(/\s+/g, ' ').trim() || '（仅附件 / 引用草稿）';
        const tags = [];
        if (draft.mentionCount > 0) tags.push(`${draft.mentionCount} @引用`);
        if (draft.imageCount > 0) tags.push(`${draft.imageCount} 图`);
        if (draft.fileCount > 0) tags.push(`${draft.fileCount} 文件`);
        if (draft.textOnlyFallback && (draft.imageCount > 0 || draft.fileCount > 0)) {
          tags.push('重启后仅保留文字');
        }
        tags.push(formatDraftRelativeTime(draft.createdAt));

        const metaRow = el('div', { className: 'aglg-draft-item-meta' }, tags.join(' · '));

        const itemEl = el('div', {
          className: 'aglg-draft-item',
          role: 'button',
          tabIndex: 0,
          title: hasContent ? '点击与当前输入互换' : '点击恢复到输入框',
          onClick: ev => {
            if (ev.target?.closest?.('.aglg-draft-del-btn')) return;
            ev.stopPropagation();
            restoreDraftAt(composerEl, draft.id);
          },
          onKeyDown: ev => {
            if (ev.target !== itemEl) return;
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              ev.stopPropagation();
              restoreDraftAt(composerEl, draft.id);
            }
          }
        },
          el('div', { className: 'aglg-draft-item-main' },
            el('div', { className: 'aglg-draft-item-preview', title: previewText }, previewText),
            metaRow
          ),
          el('div', { className: 'aglg-draft-item-ops' },
            el('span', { className: 'aglg-draft-restore-hint', 'aria-hidden': 'true' }, hasContent ? '互换' : '恢复'),
            el('button', {
              type: 'button',
              className: 'aglg-draft-del-btn',
              title: '删除此草稿',
              'aria-label': '删除此草稿',
              onClick: ev => {
                ev.stopPropagation();
                deleteDraftAt(composerEl, draft.id);
              }
            }, '×')
          )
        );
        listEl.append(itemEl);
      }
      popEl.append(listEl);
    }

    if (!skipReposition) {
      requestAnimationFrame(() => {
        if (activeDraftPopover?.popEl === popEl && popEl.isConnected) {
          positionDraftPopover(popEl, anchorBtn, binding.card);
        }
      });
    }
  }

  function openDraftPopover(composerEl, anchorBtn) {
    const binding = resolveComposerDraftBinding(composerEl);
    if (!binding) return;
    if (activeDraftPopover && activeDraftPopover.composerEl === binding.card) {
      closeDraftPopover();
      return;
    }
    if (typeof closePopover === 'function') closePopover(true);
    if (typeof closeDropdown === 'function') closeDropdown(true);
    if (typeof closeBranchMenu === 'function') closeBranchMenu(true);
    closeDraftPopover(true);

    const popEl = el('div', {
      className: 'aglg-popover aglg-draft-popover',
      'data-aglg-root': 'draft-popover',
      role: 'dialog',
      'aria-label': '草稿箱',
      onPointerdown: ev => ev.stopPropagation(),
      onClick: ev => ev.stopPropagation()
    });
    anchorBtn?.setAttribute('aria-expanded', 'true');
    activeDraftPopover = { popEl, composerEl: binding.card, anchorBtn, scopeKey: binding.scopeKey };
    renderDraftPopoverContent({ skipReposition: true });
    document.body.append(popEl);
    positionDraftPopover(popEl, anchorBtn, binding.card);
  }

  function buildDraftSaveSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '14', height: '14', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M8 3.2v9.6M3.2 8h9.6' })
    );
  }

  function buildDraftBoxSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '13.5', height: '13.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.45', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M2.2 9.2h3.1l1 1.7h3.4l1-1.7h3.1' }),
      svgEl('path', { d: 'M3.6 3.5h8.8l1.4 5.7v3a1.3 1.3 0 0 1-1.3 1.3h-9A1.3 1.3 0 0 1 2.2 12.2v-3l1.4-5.7z' })
    );
  }

  function mountDraftTrays() {
    if (!isPluginUiActive()) {
      removeDraftTrays();
      return;
    }
    if (!draftsHydratedFromHost && !draftsHostFetchInFlight && typeof callHost === 'function') {
      void hydrateDraftsFromHost(false);
    }

    for (const tray of document.querySelectorAll('[data-aglg-root="draft-tray"]')) {
      const parentCard = tray.closest('.surface-composer-card');
      if (!parentCard || !parentCard.isConnected) {
        tray.remove();
      }
    }

    for (const card of document.querySelectorAll('.surface-composer-card')) {
      const binding = resolveComposerDraftBinding(card);
      if (!binding) continue;

      if (!getDraftComposerListeners().has(card)) {
        getDraftComposerListeners().add(card);
        const onEditSignal = () => {
          const t = card.querySelector('[data-aglg-root="draft-tray"]');
          const b = resolveComposerDraftBinding(card);
          if (t && b) syncDraftTrayEl(t, b);
        };
        card.addEventListener('input', onEditSignal, true);
      }

      let tray = card.querySelector('[data-aglg-root="draft-tray"]');
      if (!tray) {
        const saveBtn = el('button', {
          type: 'button',
          className: 'aglg-draft-btn aglg-draft-btn-save no-focus-ring',
          title: '暂存当前内容到草稿（含文字、@引用与附件）',
          'aria-label': '暂存当前内容到草稿',
          onPointerdown: ev => {
            ev.preventDefault();
            ev.stopPropagation();
          },
          onMousedown: ev => {
            ev.preventDefault();
            ev.stopPropagation();
          },
          onClick: ev => {
            ev.preventDefault();
            ev.stopPropagation();
            saveCurrentToDrafts(card);
          }
        }, buildDraftSaveSvg());

        const countEl = el('span', { className: 'aglg-draft-count', hidden: true });
        const listBtn = el('button', {
          type: 'button',
          className: 'aglg-draft-btn aglg-draft-btn-list no-focus-ring',
          title: '打开草稿箱（可恢复或与当前内容互换）',
          'aria-label': '打开草稿箱',
          'aria-haspopup': 'dialog',
          'aria-expanded': 'false',
          onPointerdown: ev => {
            ev.preventDefault();
            ev.stopPropagation();
          },
          onMousedown: ev => {
            ev.preventDefault();
            ev.stopPropagation();
          },
          onClick: ev => {
            ev.preventDefault();
            ev.stopPropagation();
            openDraftPopover(card, listBtn);
          }
        }, buildDraftBoxSvg(), countEl);

        tray = el('div', {
          className: 'aglg-draft-tray',
          'data-aglg-root': 'draft-tray',
          'data-aglg-placement': 'footer'
        }, saveBtn, listBtn);
      }

      const footer = card.querySelector('.agy-composer-footer');
      const rightGroup = footer?.querySelector(':scope > div:last-child');
      if (footer && rightGroup && rightGroup !== footer.querySelector(':scope > div:first-child')) {
        if (tray.parentElement !== rightGroup) {
          rightGroup.prepend(tray);
        }
        if (tray.dataset.aglgPlacement !== 'footer') {
          tray.dataset.aglgPlacement = 'footer';
        }
      } else if (footer) {
        if (tray.parentElement !== footer) {
          footer.append(tray);
        }
        if (tray.dataset.aglgPlacement !== 'footer') {
          tray.dataset.aglgPlacement = 'footer';
        }
      } else {
        if (tray.parentElement !== card) {
          card.prepend(tray);
        }
        const mainBody = card.closest('[data-main-content-body="true"]');
        const cardRect = card.getBoundingClientRect();
        const mainRect = mainBody?.getBoundingClientRect();
        const leftGutter = mainRect ? (cardRect.left - mainRect.left) : cardRect.left;
        const placement = leftGutter < 42 ? 'top-left' : 'left';
        if (tray.dataset.aglgPlacement !== placement) {
          tray.dataset.aglgPlacement = placement;
        }
      }

      if (activeDraftPopover && activeDraftPopover.composerEl === card && activeDraftPopover.scopeKey !== binding.scopeKey) {
        closeDraftPopover(true);
      }

      syncDraftTrayEl(tray, binding);
    }

    if (activeDraftPopover && !activeDraftPopover.composerEl?.isConnected) {
      closeDraftPopover(true);
    }
  }

  function removeDraftTrays() {
    closeDraftPopover(true);
    for (const node of document.querySelectorAll('[data-aglg-root="draft-tray"], [data-aglg-root="draft-popover"]')) {
      node.remove();
    }
  }

  const onDraftGlobalPointerDown = ev => {
    if (!activeDraftPopover) return;
    const t = ev.target?.nodeType === 1 ? ev.target : ev.target?.parentElement;
    if (t?.closest?.('[data-aglg-root="draft-popover"], [data-aglg-root="draft-tray"]')) return;
    closeDraftPopover();
  };
  const onDraftGlobalKeyDown = ev => {
    if (ev.key === 'Escape' && activeDraftPopover) {
      closeDraftPopover();
    }
  };
  document.addEventListener('pointerdown', onDraftGlobalPointerDown, true);
  document.addEventListener('keydown', onDraftGlobalKeyDown, true);
  cleanupFns.push(() => {
    document.removeEventListener('pointerdown', onDraftGlobalPointerDown, true);
    document.removeEventListener('keydown', onDraftGlobalKeyDown, true);
    removeDraftTrays();
  });
