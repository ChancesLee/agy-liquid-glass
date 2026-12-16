  // ---------------------------------------------------------------------------
  // Lifecycle, Observers & Event Listeners
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // Smooth Glowing Caret for Composer Input
  // ---------------------------------------------------------------------------
  const caretEntries = new Map(); // inputEl -> entry
  const COMPOSER_INPUT_SELECTOR = 'div[aria-label="Message input"][contenteditable="true"], div[data-agy-original-aria-label="Message input"][contenteditable="true"]';

  function isComposerEmpty(input, entry) {
    if (entry.composing) return false;
    if (entry.hostEl?.querySelector?.('[data-lexical-placeholder="true"]')) return true;
    const raw = (input.textContent || '').replace(/[\u200B\u200C\u200D\uFEFF\n]/g, '');
    if (raw.length > 0) return false;
    if (input.querySelector('bdi, img, button, [data-lexical-decorator="true"]')) return false;
    return input.querySelectorAll('p, li').length <= 1;
  }

  function measureCaret(input, entry) {
    if (
      !isPluginUiActive()
      || !state.settings.glassThemeEnabled
      || orbReduced
      || !document.hasFocus()
      || document.activeElement !== input
    ) {
      return null;
    }

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    if (!entry.composing && !sel.isCollapsed) return null;
    const anchor = sel.anchorNode;
    if (!anchor || !input.contains(anchor)) return null;

    const inputRect = input.getBoundingClientRect();
    if (!(inputRect.width > 0 && inputRect.height > 0)) return null;

    const cs = getComputedStyle(input);
    const padLeft = parseFloat(cs.paddingLeft) || 8;
    const padTop = parseFloat(cs.paddingTop) || 8;
    const lineH = parseFloat(cs.lineHeight) || 24;
    const isEmpty = isComposerEmpty(input, entry);

    let rect = null;
    if (isEmpty) {
      const firstBlock = input.querySelector('p, li');
      const br = firstBlock ? firstBlock.getBoundingClientRect() : null;
      const validBlock = Boolean(
        br && br.height > 0
        && br.left >= inputRect.left - 1
        && br.left <= inputRect.left + padLeft + 4
      );
      const blockPadL = validBlock ? (parseFloat(getComputedStyle(firstBlock).paddingLeft) || 0) : 0;
      rect = {
        left: (validBlock ? (br.left + blockPadL) : (inputRect.left + padLeft)) - 1,
        top: validBlock ? br.top : (inputRect.top + padTop),
        height: validBlock ? br.height : lineH
      };
    } else {
      try {
        const range = sel.getRangeAt(0).cloneRange();
        if (entry.composing && !range.collapsed) {
          range.collapse(false);
        }
        const rects = range.getClientRects();
        for (const r of rects) {
          if (r && r.height > 0) {
            rect = { left: r.left, top: r.top, height: r.height };
            break;
          }
        }

        if (!rect) {
          const sc = range.startContainer;
          const so = range.startOffset;
          if (sc.nodeType === 3 && so > 0) {
            const prevRange = document.createRange();
            prevRange.setStart(sc, so - 1);
            prevRange.setEnd(sc, so);
            const prevRects = prevRange.getClientRects();
            const last = prevRects[prevRects.length - 1] || prevRange.getBoundingClientRect();
            if (last && last.height > 0) {
              rect = { left: last.right, top: last.top, height: last.height };
            }
          } else if (sc.nodeType === 1) {
            const targetChild = sc.childNodes[so] || sc.childNodes[so - 1] || sc;
            if (targetChild && targetChild.nodeType === 1) {
              const cr = targetChild.getBoundingClientRect();
              const isEmptyBlock = (targetChild.tagName === 'P' || targetChild.tagName === 'LI')
                && !(targetChild.textContent || '').replace(/[\u200B\u200C\u200D\uFEFF\n]/g, '');
              if (cr && cr.height > 0) {
                if (targetChild.tagName === 'BR' || isEmptyBlock || so === 0) {
                  const padL = parseFloat(getComputedStyle(targetChild).paddingLeft) || 0;
                  rect = { left: cr.left + padL, top: cr.top, height: cr.height };
                } else {
                  rect = { left: cr.right, top: cr.top, height: cr.height };
                }
              }
            }
          }
        }
      } catch {}
    }

    if (!rect || !(rect.height > 0)) {
      rect = {
        left: inputRect.left + padLeft,
        top: inputRect.top + padTop,
        height: lineH
      };
    }

    const midY = rect.top + rect.height / 2;
    if (midY < inputRect.top + 2 || midY > inputRect.bottom - 2) {
      return null;
    }

    const hostRect = entry.hostEl.getBoundingClientRect();
    const caretHeight = Math.max(16, Math.min(22, Math.round(rect.height * 0.86 || lineH * 0.82)));
    const x = Math.max(0, Math.round((rect.left - hostRect.left) * 10) / 10);
    const y = Math.round((rect.top - hostRect.top + Math.max(0, (rect.height - caretHeight) / 2)) * 10) / 10;
    return { x, y, height: caretHeight, isEmpty };
  }

  function hideSmoothCaret(input, entry) {
    if (entry.rafId) {
      cancelAnimationFrame(entry.rafId);
      entry.rafId = 0;
    }
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    entry.composing = false;
    entry.wasEmpty = false;
    if (entry.visible) {
      entry.visible = false;
      entry.caretEl.dataset.visible = '0';
      delete entry.caretEl.dataset.idle;
      delete entry.caretEl.dataset.moving;
      delete entry.caretEl.dataset.snap;
    }
    if (input.dataset.aglgCaretActive !== undefined) {
      delete input.dataset.aglgCaretActive;
    }
  }

  function updateSmoothCaret(input) {
    const entry = caretEntries.get(input);
    if (!entry) return;
    if (!input.isConnected) {
      entry.cleanup?.();
      caretEntries.delete(input);
      return;
    }

    const pos = measureCaret(input, entry);
    if (!pos) {
      hideSmoothCaret(input, entry);
      return;
    }

    input.dataset.aglgCaretActive = '1';
    const { caretEl } = entry;
    const moved = !entry.visible || Math.abs(pos.x - entry.lastX) > 0.4 || Math.abs(pos.y - entry.lastY) > 0.4;
    const shouldSnap = !entry.visible
      || (pos.isEmpty && !entry.wasEmpty && Math.hypot(pos.x - entry.lastX, pos.y - entry.lastY) > 40);

    if (shouldSnap) {
      caretEl.dataset.snap = '1';
      caretEl.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
      caretEl.style.height = `${pos.height}px`;
      caretEl.dataset.visible = '1';
      void caretEl.offsetWidth;
      delete caretEl.dataset.snap;
    } else if (moved) {
      caretEl.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
      caretEl.style.height = `${pos.height}px`;
    }

    entry.visible = true;
    entry.wasEmpty = Boolean(pos.isEmpty);
    entry.lastX = pos.x;
    entry.lastY = pos.y;

    if (moved) {
      caretEl.dataset.moving = '1';
      delete caretEl.dataset.idle;
      if (entry.idleTimer) clearTimeout(entry.idleTimer);
      entry.idleTimer = setTimeout(() => {
        entry.idleTimer = null;
        if (!state.disposed && entry.visible) {
          delete caretEl.dataset.moving;
          caretEl.dataset.idle = '1';
        }
      }, 460);
    } else if (!caretEl.dataset.idle && !caretEl.dataset.moving) {
      caretEl.dataset.idle = '1';
    }
  }

  function scheduleSmoothCaret(input) {
    const entry = caretEntries.get(input);
    if (!entry || entry.rafId) return;
    entry.rafId = requestAnimationFrame(() => {
      entry.rafId = 0;
      if (!state.disposed) updateSmoothCaret(input);
    });
  }

  function mountSmoothCarets() {
    if (!isPluginUiActive()) {
      for (const entry of caretEntries.values()) entry.cleanup?.();
      caretEntries.clear();
      return;
    }

    for (const [input, entry] of [...caretEntries.entries()]) {
      if (!input.isConnected) {
        entry.cleanup?.();
        caretEntries.delete(input);
      }
    }

    if (!state.settings.glassThemeEnabled || orbReduced) {
      for (const [input, entry] of caretEntries.entries()) hideSmoothCaret(input, entry);
      return;
    }

    for (const input of document.querySelectorAll(COMPOSER_INPUT_SELECTOR)) {
      if (caretEntries.has(input)) continue;
      const hostEl = input.parentElement;
      if (!hostEl) continue;
      if (getComputedStyle(hostEl).position === 'static') {
        hostEl.style.position = 'relative';
      }

      const caretEl = el('div', {
        className: 'aglg-smooth-caret',
        'data-aglg-root': 'caret',
        'aria-hidden': 'true',
        'data-visible': '0'
      });
      hostEl.append(caretEl);

      const entry = {
        caretEl,
        hostEl,
        composing: false,
        visible: false,
        wasEmpty: false,
        lastX: 0,
        lastY: 0,
        idleTimer: null,
        rafId: 0,
        cleanup: null
      };

      const syncCaretOrHide = () => {
        if (document.activeElement !== input) {
          hideSmoothCaret(input, entry);
        } else {
          scheduleSmoothCaret(input);
        }
      };

      const onRefresh = () => scheduleSmoothCaret(input);
      const onInput = e => {
        if (e && e.isComposing === false) {
          entry.composing = false;
        }
        scheduleSmoothCaret(input);
      };
      const onBlur = () => hideSmoothCaret(input, entry);
      const onCompStart = () => {
        entry.composing = true;
        scheduleSmoothCaret(input);
      };
      const onCompUpdate = () => {
        entry.composing = true;
        scheduleSmoothCaret(input);
      };
      const onCompEnd = () => {
        entry.composing = false;
        scheduleSmoothCaret(input);
      };

      input.addEventListener('focus', onRefresh);
      input.addEventListener('blur', onBlur);
      input.addEventListener('beforeinput', onRefresh);
      input.addEventListener('input', onInput);
      input.addEventListener('keydown', onRefresh);
      input.addEventListener('keyup', onRefresh);
      input.addEventListener('mouseup', onRefresh);
      input.addEventListener('scroll', onRefresh, { passive: true });
      input.addEventListener('transitionend', syncCaretOrHide);
      input.addEventListener('compositionstart', onCompStart);
      input.addEventListener('compositionupdate', onCompUpdate);
      input.addEventListener('compositionend', onCompEnd);

      const inputMo = new MutationObserver(() => syncCaretOrHide());
      inputMo.observe(input, { childList: true, subtree: true, characterData: true });

      const hostMo = new MutationObserver(mutations => {
        for (const m of mutations) {
          for (const n of m.addedNodes) {
            if (n !== caretEl) {
              syncCaretOrHide();
              return;
            }
          }
          for (const n of m.removedNodes) {
            if (n !== caretEl) {
              syncCaretOrHide();
              return;
            }
          }
        }
      });
      hostMo.observe(hostEl, { childList: true });

      const inputRo = typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => syncCaretOrHide())
        : null;
      inputRo?.observe(input);

      entry.cleanup = () => {
        if (entry.idleTimer) {
          clearTimeout(entry.idleTimer);
          entry.idleTimer = null;
        }
        if (entry.rafId) {
          cancelAnimationFrame(entry.rafId);
          entry.rafId = 0;
        }
        inputMo.disconnect();
        hostMo.disconnect();
        inputRo?.disconnect();
        input.removeEventListener('focus', onRefresh);
        input.removeEventListener('blur', onBlur);
        input.removeEventListener('beforeinput', onRefresh);
        input.removeEventListener('input', onInput);
        input.removeEventListener('keydown', onRefresh);
        input.removeEventListener('keyup', onRefresh);
        input.removeEventListener('mouseup', onRefresh);
        input.removeEventListener('scroll', onRefresh);
        input.removeEventListener('transitionend', syncCaretOrHide);
        input.removeEventListener('compositionstart', onCompStart);
        input.removeEventListener('compositionupdate', onCompUpdate);
        input.removeEventListener('compositionend', onCompEnd);
        if (input.dataset.aglgCaretActive !== undefined) {
          delete input.dataset.aglgCaretActive;
        }
        caretEl.remove();
      };

      caretEntries.set(input, entry);
      if (document.activeElement === input) scheduleSmoothCaret(input);
    }
  }

  const onCaretSelectionChange = () => {
    const active = document.activeElement;
    for (const [inp, entry] of caretEntries.entries()) {
      if (inp !== active && entry.visible) {
        hideSmoothCaret(inp, entry);
      }
    }
    if (active && caretEntries.has(active)) {
      scheduleSmoothCaret(active);
    }
  };
  const onCaretWindowBlur = () => {
    for (const [inp, entry] of caretEntries.entries()) {
      hideSmoothCaret(inp, entry);
    }
  };
  const onCaretWindowFocus = () => {
    if (document.hidden) return;
    const active = document.activeElement;
    if (active && caretEntries.has(active)) {
      scheduleSmoothCaret(active);
    }
  };
  const onCaretVisibilityChange = () => {
    if (document.hidden) {
      onCaretWindowBlur();
    } else {
      onCaretWindowFocus();
    }
  };
  document.addEventListener('selectionchange', onCaretSelectionChange);
  window.addEventListener('blur', onCaretWindowBlur);
  window.addEventListener('focus', onCaretWindowFocus);
  document.addEventListener('visibilitychange', onCaretVisibilityChange);
  cleanupFns.push(() => {
    document.removeEventListener('selectionchange', onCaretSelectionChange);
    window.removeEventListener('blur', onCaretWindowBlur);
    window.removeEventListener('focus', onCaretWindowFocus);
    document.removeEventListener('visibilitychange', onCaretVisibilityChange);
  });

