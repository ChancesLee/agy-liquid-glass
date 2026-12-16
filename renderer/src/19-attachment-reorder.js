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
  const composerLastCaretRanges = new WeakMap();
  const COMPOSER_EDITABLE_IN_CARD_SELECTOR = 'div[aria-label="Message input"][contenteditable="true"], div[data-agy-original-aria-label="Message input"][contenteditable="true"], [contenteditable="true"], textarea';

  function saveCaretRangeForEditable(editable) {
    if (!editable || !editable.isConnected || !editable.isContentEditable) return;
    const sel = window.getSelection?.();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!editable.contains(range.startContainer) || !editable.contains(range.endContainer)) return;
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
    const editable = card?.querySelector?.(COMPOSER_EDITABLE_IN_CARD_SELECTOR);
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
    const savedRange = composerLastCaretRanges.get(editable);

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
