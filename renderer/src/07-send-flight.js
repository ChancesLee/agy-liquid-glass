  function findEdgeNonEmptyTextNode(root, fromEnd = false) {
    if (!root) return null;
    const stack = [root];
    let steps = 0;
    while (stack.length && steps < 96) {
      steps += 1;
      const cur = stack.pop();
      if (!cur) continue;
      if (cur.nodeType === 3) {
        if (cur.nodeValue && cur.nodeValue.trim().length > 0) return cur;
        continue;
      }
      const children = cur.childNodes;
      if (!children || !children.length) continue;
      if (fromEnd) {
        for (let i = 0; i < children.length; i++) stack.push(children[i]);
      } else {
        for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
      }
    }
    return null;
  }

  function measureComposerTextRect(editable, composerEl) {
    const host = editable || composerEl;
    const hostRect = host.getBoundingClientRect();
    const cs = getComputedStyle(host);
    const padLeft = parseFloat(cs.paddingLeft) || 8;
    const padTop = parseFloat(cs.paddingTop) || 8;
    const fallback = {
      left: hostRect.left + padLeft,
      top: hostRect.top + padTop,
      width: Math.max(24, hostRect.width - padLeft * 2),
      height: Math.max(20, hostRect.height - padTop * 2)
    };
    if (!editable || !editable.isContentEditable) return fallback;
    try {
      const firstText = findEdgeNonEmptyTextNode(editable, false);
      const lastText = firstText ? (findEdgeNonEmptyTextNode(editable, true) || firstText) : null;
      if (firstText && lastText) {
        const range = document.createRange();
        range.setStart(firstText, 0);
        range.setEnd(lastText, lastText.textContent.length);
        const r = range.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) {
          return { left: r.left, top: r.top, width: r.width, height: r.height };
        }
      }
    } catch {}
    return fallback;
  }

  function sanitizeFlightClone(node) {
    const clone = node.cloneNode(true);
    if (clone.nodeType === 1) {
      clone.removeAttribute('id');
      clone.removeAttribute('data-testid');
      for (const desc of clone.querySelectorAll('[id], [data-testid]')) {
        desc.removeAttribute('id');
        desc.removeAttribute('data-testid');
      }
    }
    return clone;
  }

  function normalizeFlightText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  function readEditableText(editable) {
    if (!editable) return '';
    if (editable.value !== undefined) return String(editable.value);
    return String(editable.textContent || '');
  }

  function readActionLabelText(elNode) {
    if (!elNode || elNode.nodeType !== 1) return [];
    const out = [];
    const origText = typeof globalThis.__aglgI18n?.originalText === 'function'
      ? globalThis.__aglgI18n.originalText(elNode)
      : '';
    const candidates = [
      origText,
      elNode.textContent,
      elNode.getAttribute?.('aria-label'),
      elNode.getAttribute?.('data-agy-original-aria-label'),
      elNode.getAttribute?.('title'),
      elNode.getAttribute?.('data-agy-original-title')
    ];
    for (const raw of candidates) {
      const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
      if (cleaned) out.push(cleaned);
    }
    return out;
  }

  function stripShortcutSuffix(label) {
    return String(label || '')
      .replace(/(?:\s*(?:↵|⏎|⌘↵|⌃↵|⌥↵|⇧↵|(?:cmd|ctrl|alt|opt|shift|enter|return|\+|⌘|⌃|⌥|⇧)+\s*(?:enter|return|↵)))\s*$/i, '')
      .trim();
  }

  function classifySendTrigger(elNode, { inComposer = false, inMenu = false } = {}) {
    if (!elNode || elNode.nodeType !== 1 || elNode.closest?.('[data-aglg-root]')) return null;
    if (elNode.matches?.('[data-testid="input-cancel-button"], .agy-stop-button, [data-testid="model-selector-trigger"], [data-testid="voice-start-button"], [data-testid="voice-live-pill"]')) {
      return null;
    }
    const testId = String(elNode.getAttribute?.('data-testid') || '');
    const labels = readActionLabelText(elNode);
    const excludeRe = /\b(?:cancel|stop|select\s+model|with\s+enter|shortcut|pin|setting)\b|取消|停止|请选择模型|快捷键|置顶|设置/i;
    for (const lbl of labels) {
      if (excludeRe.test(lbl)) return null;
    }

    if (/queue/i.test(testId) && !/cancel|delete|remove|edit|clear/i.test(testId)) {
      return 'queue';
    }
    for (const lbl of labels) {
      if (/^(?:queue(?:\s+message)?|add\s+to\s+queue|排队发送|加入队列|排队)$/i.test(stripShortcutSuffix(lbl))) {
        return 'queue';
      }
    }

    if (/send[-_]?now|send[-_]?immediately|run[-_]?now|execute[-_]?now|interrupt[-_]?send|steer/i.test(testId)) {
      return 'immediate';
    }
    for (const lbl of labels) {
      if (/^(?:send\s+(?:now|immediately)|run\s+now|execute\s+now|steer(?:\s+now)?|interrupt\s*(?:and|&)\s*(?:send|run)|立即发送|立刻发送|立即执行|立刻执行|立即运行|立刻运行|马上发送|马上执行|中断并发送|中断并执行)$/i.test(stripShortcutSuffix(lbl))) {
        return 'immediate';
      }
    }

    if (inComposer || inMenu) {
      if (inComposer && elNode.matches?.('[data-testid="send-button"], .agy-send-button, button[type="submit"]')) {
        return 'send';
      }
      for (const lbl of labels) {
        if (/^(?:send(?:\s+(?:message|reply|and\s+regenerate))?|发送消息|发送回复|发送并重新生成|发送)$/i.test(stripShortcutSuffix(lbl))) {
          return 'send';
        }
      }
    }
    return null;
  }

  function isQueueDestructiveOrEditButton(btn) {
    if (!btn || btn.nodeType !== 1) return false;
    const testId = String(btn.getAttribute?.('data-testid') || '');
    if (/\b(?:delete|remove|cancel|edit|close|dismiss|trash|clear|discard|copy)\b/i.test(testId)) {
      return true;
    }
    const re = /\b(?:delete|remove|cancel|edit|close|dismiss|trash|clear|discard|copy)\b|删除|移除|取消|编辑|关闭|复制/i;
    for (const lbl of readActionLabelText(btn)) {
      if (re.test(lbl)) return true;
    }
    return false;
  }

  function isFlightTextMatch(a, b) {
    const s1 = String(a || '').trim();
    const s2 = String(b || '').trim();
    if (!s1 || !s2) return false;
    if (s1.length === 1 || s2.length === 1) return s1 === s2;
    const p1 = s1.slice(0, Math.min(28, s1.length));
    const p2 = s2.slice(0, Math.min(28, s2.length));
    return s2.includes(p1) || s1.includes(p2);
  }

  function recordSentFlightFingerprint(pending, bubbleEl) {
    const now = performance.now();
    const list = (state.recentSentFlights || []).filter(item => (now - item.ts) < 2500);
    const bubbleSnippet = bubbleEl ? normalizeFlightText(bubbleEl.textContent || '') : '';
    const hasBubbleAtt = Boolean(bubbleEl?.querySelector?.('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    list.push({
      textSnippet: bubbleSnippet || pending?.textSnippet || '',
      hasAttachment: Boolean(hasBubbleAtt || pending?.hasAttachment),
      sourceCardEl: pending?.sourceCardEl || null,
      sourceKind: pending?.sourceKind || '',
      ts: now
    });
    while (list.length > 10) list.shift();
    state.recentSentFlights = list;
  }

  function isRecentlyFlownForText(textSnippet, hasAttachment, sourceCardEl = null) {
    const now = performance.now();
    const list = (state.recentSentFlights || []).filter(item => (now - item.ts) < 2500);
    state.recentSentFlights = list;
    for (const item of list) {
      if (sourceCardEl && item.sourceCardEl === sourceCardEl) return true;
      if (textSnippet && item.textSnippet && isFlightTextMatch(textSnippet, item.textSnippet)) return true;
      if (!textSnippet && !item.textSnippet && hasAttachment && item.hasAttachment) return true;
    }
    return false;
  }

  function clearConsumedQueueTracking(pending, bubbleEl) {
    const cardEl = pending?.sourceCardEl || null;
    const snippet = (bubbleEl ? normalizeFlightText(bubbleEl.textContent || '') : '') || pending?.textSnippet || '';
    const hasAtt = Boolean(pending?.hasAttachment || bubbleEl?.querySelector?.('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    const matchesTarget = (entryCardEl, entrySnippet, entryHasAtt) => {
      if (cardEl && entryCardEl === cardEl) return true;
      if (snippet && entrySnippet && isFlightTextMatch(snippet, entrySnippet)) return true;
      if (!snippet && !entrySnippet && hasAtt && entryHasAtt) return true;
      return false;
    };
    state.trackedQueuedItems = (state.trackedQueuedItems || []).filter(item =>
      !matchesTarget(item?.el || null, item?.textSnippet || '', item?.hasAttachment)
    );
    if (state.lastInteractedQueueCard) {
      const lic = state.lastInteractedQueueCard;
      if (matchesTarget(lic.el || null, lic.textSnippet || '', lic.hasAttachment)) {
        state.lastInteractedQueueCard = null;
      }
    }
    state.pendingSends = (state.pendingSends || []).filter(p => {
      if (cardEl && p?.sourceCardEl === cardEl) return false;
      if (p?.sourceKind === 'queue-card' && matchesTarget(p.sourceCardEl || null, p.textSnippet || '', p.hasAttachment)) return false;
      return true;
    });
  }

  function clearSendHoldLayer() {
    const hold = state.activeSendHold;
    if (!hold) return;
    state.activeSendHold = null;
    try { hold.mo?.disconnect?.(); } catch {}
    if (hold.onInput && hold.editable) {
      try { hold.editable.removeEventListener('input', hold.onInput); } catch {}
    }
    if (hold.watchTimer) clearTimeout(hold.watchTimer);
    if (hold.expireTimer) clearTimeout(hold.expireTimer);
    if (hold.fadeTimer) clearTimeout(hold.fadeTimer);
    if (hold.anim) {
      try { hold.anim.cancel(); } catch {}
    }
    hold.el?.remove?.();
  }

  function startSendHoldWatch(pending) {
    clearSendHoldLayer();
    if (!pending?.rawText || !pending?.editableEl?.isConnected || !pending?.textRect || state.activeSendFlight) {
      return;
    }
    const hold = {
      el: null,
      anim: null,
      editable: pending.editableEl,
      mo: null,
      onInput: null,
      watchTimer: 0,
      expireTimer: 0,
      fadeTimer: 0
    };
    state.activeSendHold = hold;

    const cleanupWatch = () => {
      try { hold.mo?.disconnect?.(); } catch {}
      hold.mo = null;
      if (hold.onInput && hold.editable) {
        try { hold.editable.removeEventListener('input', hold.onInput); } catch {}
      }
      hold.onInput = null;
      if (hold.watchTimer) {
        clearTimeout(hold.watchTimer);
        hold.watchTimer = 0;
      }
    };

    const mountHoldNode = () => {
      if (state.activeSendHold !== hold || hold.el || state.disposed || state.activeSendFlight) return;
      const tr = pending.textRect;
      const fs = pending.fontStyle || {};
      const holdEl = el('div', {
        className: 'aglg-send-hold',
        'data-aglg-root': 'send-hold',
        'aria-hidden': 'true',
        style: {
          width: `${Math.max(24, tr.width).toFixed(2)}px`,
          minHeight: `${Math.max(18, tr.height).toFixed(2)}px`,
          transform: `translate3d(${tr.left.toFixed(2)}px, ${tr.top.toFixed(2)}px, 0)`,
          fontSize: fs.fontSize || '',
          lineHeight: fs.lineHeight || '',
          fontWeight: fs.fontWeight || '',
          fontFamily: fs.fontFamily || '',
          color: fs.color || ''
        }
      }, pending.rawText);
      hold.el = holdEl;
      document.body.append(holdEl);
      if (typeof holdEl.animate === 'function') {
        hold.anim = holdEl.animate([
          { transform: `translate3d(${tr.left.toFixed(2)}px, ${tr.top.toFixed(2)}px, 0)` },
          { transform: `translate3d(${tr.left.toFixed(2)}px, ${(tr.top - 14).toFixed(2)}px, 0)` }
        ], {
          duration: 160,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards'
        });
      }
      hold.expireTimer = setTimeout(() => {
        if (state.activeSendHold !== hold || !hold.el?.isConnected) return;
        hold.el.style.transition = 'opacity 120ms ease';
        hold.el.style.opacity = '0';
        hold.fadeTimer = setTimeout(() => {
          if (state.activeSendHold === hold) clearSendHoldLayer();
        }, 125);
      }, 280);
    };

    const checkCleared = () => {
      if (state.activeSendHold !== hold) return;
      if (state.disposed || state.activeSendFlight || !state.pendingSends?.includes(pending)) {
        cleanupWatch();
        if (!hold.el) state.activeSendHold = null;
        return;
      }
      if (!hold.editable?.isConnected || normalizeFlightText(readEditableText(hold.editable)) === '') {
        cleanupWatch();
        mountHoldNode();
      }
    };

    if (typeof MutationObserver === 'function') {
      hold.mo = new MutationObserver(checkCleared);
      hold.mo.observe(hold.editable, { childList: true, characterData: true, subtree: true });
    }
    hold.onInput = checkCleared;
    hold.editable.addEventListener('input', checkCleared);
    hold.watchTimer = setTimeout(() => {
      hold.watchTimer = 0;
      if (state.activeSendHold === hold && !hold.el) {
        clearSendHoldLayer();
      } else {
        cleanupWatch();
      }
    }, 240);
  }

  function pushPendingSend(entry) {
    if (!entry) return null;
    const list = state.pendingSends;
    const last = list[list.length - 1];
    if (
      last
      && (entry.ts - last.ts) < 280
      && last.sourceKind === entry.sourceKind
      && last.textSnippet === entry.textSnippet
      && last.hasAttachment === entry.hasAttachment
    ) {
      Object.assign(last, entry);
      return last;
    }
    list.push(entry);
    while (list.length > 8) list.shift();
    return entry;
  }

  function resolveActiveComposer() {
    const composers = [...document.querySelectorAll('.surface-composer')];
    const hasContent = comp => {
      if (!comp?.isConnected) return false;
      const editable = comp.querySelector('[contenteditable="true"], textarea');
      if (normalizeFlightText(readEditableText(editable))) return true;
      return Boolean(comp.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    };
    if (state.lastFocusedComposer && hasContent(state.lastFocusedComposer)) {
      return state.lastFocusedComposer;
    }
    const nonEmpty = composers.find(hasContent);
    if (nonEmpty) return nonEmpty;
    if (state.lastFocusedComposer?.isConnected) return state.lastFocusedComposer;
    return composers[0] || null;
  }

  function capturePendingSend(composerEl, mode = 'send') {
    if (!state.settings.enabled || isReducedMotion() || !composerEl) return;
    const editable = composerEl.querySelector('[contenteditable="true"], textarea');
    const rawText = readEditableText(editable);
    const textSnippet = normalizeFlightText(rawText);
    const hasAttachment = Boolean(composerEl.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    if (!textSnippet && !hasAttachment) return;
    const targetEl = editable || composerEl;
    const cs = getComputedStyle(targetEl);
    const now = performance.now();
    state.lastUserSendIntentTs = now;
    const rawTrimmed = rawText.trim().slice(0, 400);
    const pendingEntry = pushPendingSend({
      ts: now,
      expiresAt: now + 12000,
      mode,
      sourceKind: 'composer',
      composerEl,
      editableEl: editable || null,
      initialEditableText: textSnippet,
      rawText: rawTrimmed,
      composerRect: composerEl.getBoundingClientRect(),
      inputRect: targetEl.getBoundingClientRect(),
      textRect: measureComposerTextRect(editable, composerEl),
      fontStyle: {
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        fontWeight: cs.fontWeight,
        fontFamily: cs.fontFamily,
        color: cs.color
      },
      textSnippet,
      hasAttachment
    });
    if (pendingEntry && rawTrimmed && editable?.isConnected && !state.activeSendFlight) {
      startSendHoldWatch(pendingEntry);
    }
  }

  function extractCardMessageText(cardEl) {
    if (!cardEl) return '';
    try {
      const walker = document.createTreeWalker(cardEl, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent || parent.closest('button, [role="button"], [data-aglg-root]')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      const parts = [];
      let node;
      while ((node = walker.nextNode())) {
        if (node.textContent) parts.push(node.textContent);
      }
      return normalizeFlightText(parts.join(' '));
    } catch {
      return normalizeFlightText(cardEl.textContent || '');
    }
  }

  function measureCardTextRect(cardEl) {
    const fallback = measureComposerTextRect(null, cardEl);
    if (!cardEl) return fallback;
    try {
      const walker = document.createTreeWalker(cardEl, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent || parent.closest('button, [role="button"], [data-aglg-root]')) {
            return NodeFilter.FILTER_REJECT;
          }
          return node.textContent && node.textContent.trim().length > 0
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP;
        }
      });
      let firstText = null;
      let lastText = null;
      let node;
      while ((node = walker.nextNode())) {
        if (!firstText) firstText = node;
        lastText = node;
      }
      if (firstText && lastText) {
        const range = document.createRange();
        range.setStart(firstText, 0);
        range.setEnd(lastText, lastText.textContent.length);
        const r = range.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) {
          return { left: r.left, top: r.top, width: r.width, height: r.height };
        }
      }
    } catch {}
    return fallback;
  }

  function capturePendingFromQueueCard(cardEl, mode = 'immediate', cachedItem = null) {
    if (!state.settings.enabled || isReducedMotion()) return;
    const isLive = Boolean(cardEl?.isConnected);
    const cardRect = isLive ? cardEl.getBoundingClientRect() : cachedItem?.lastRect;
    if (!cardRect || cardRect.width <= 0 || cardRect.height <= 0) return;
    const textSnippet = cachedItem?.textSnippet || (isLive ? extractCardMessageText(cardEl) : '');
    const hasAttachment = cachedItem?.hasAttachment ?? Boolean(isLive && cardEl.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
    if (!textSnippet && !hasAttachment) return;
    const textRect = isLive ? measureCardTextRect(cardEl) : (cachedItem?.lastTextRect || cardRect);
    const cs = isLive ? getComputedStyle(cardEl) : null;
    const fontStyle = cachedItem?.fontStyle || (cs ? {
      fontSize: cs.fontSize,
      lineHeight: cs.lineHeight,
      fontWeight: cs.fontWeight,
      fontFamily: cs.fontFamily,
      color: cs.color
    } : null);
    const now = performance.now();
    state.lastQueueActionTs = now;
    if (mode === 'immediate') {
      state.lastUserSendIntentTs = now;
    }
    pushPendingSend({
      ts: now,
      expiresAt: now + 15000,
      mode,
      sourceKind: 'queue-card',
      sourceCardEl: cardEl || cachedItem?.el || null,
      composerRect: cardRect,
      inputRect: cardRect,
      textRect,
      fontStyle,
      textSnippet,
      hasAttachment
    });
  }

  function snapshotQueueCard(cardEl) {
    if (!cardEl?.isConnected) return null;
    const rect = cardEl.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const cs = getComputedStyle(cardEl);
    return {
      el: cardEl,
      textSnippet: extractCardMessageText(cardEl),
      hasAttachment: Boolean(cardEl.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]')),
      fontStyle: {
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        fontWeight: cs.fontWeight,
        fontFamily: cs.fontFamily,
        color: cs.color
      },
      lastRect: rect,
      lastTextRect: measureCardTextRect(cardEl),
      ts: performance.now()
    };
  }

  function registerTrackedQueueCard(cardEl) {
    if (!cardEl?.isConnected) return null;
    const existing = state.trackedQueuedItems.find(item => item?.el === cardEl);
    const snap = snapshotQueueCard(cardEl);
    if (!snap) return existing || null;
    if (existing) {
      existing.textSnippet = snap.textSnippet || existing.textSnippet;
      existing.hasAttachment = snap.hasAttachment;
      existing.lastRect = snap.lastRect;
      existing.lastTextRect = snap.lastTextRect;
      existing.fontStyle = snap.fontStyle;
      return existing;
    }
    state.trackedQueuedItems.push(snap);
    while (state.trackedQueuedItems.length > 12) state.trackedQueuedItems.shift();
    return snap;
  }

  function findQueueCardForButton(btn) {
    if (!btn || btn.nodeType !== 1) return null;
    if (btn.closest('.surface-composer-card, [data-testid="user-input-step"], [role="menu"], [role="listbox"], .agy-composer-footer, [contenteditable="true"], textarea, [data-aglg-root], .files-changed-header, div.bg-sidebar')) {
      return null;
    }
    for (const item of state.trackedQueuedItems) {
      if (item?.el?.isConnected && item.el.contains(btn)) {
        return item.el;
      }
    }
    let cur = btn.parentElement;
    for (let depth = 0; cur && depth < 6; depth += 1, cur = cur.parentElement) {
      if (cur.matches('.surface-composer, .surface-composer-card, [data-main-content-body="true"], [data-testid="conversation-view"], [data-testid="agent-response"], body, html')) {
        break;
      }
      if (cur.matches('.files-changed-header, [data-testid="step-plan"], [data-testid="aux-pane-floating-composer-status"], [data-testid="idle-status-text"]')) {
        break;
      }
      if (cur.querySelector('[contenteditable="true"], textarea, .surface-composer-card')) {
        break;
      }
      const rect = cur.getBoundingClientRect();
      if (rect.width >= 60 && rect.height >= 22 && rect.height <= 260) {
        const text = extractCardMessageText(cur);
        const hasAtt = Boolean(cur.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
        if (text || hasAtt) return cur;
      }
    }
    return null;
  }

  function refreshTrackedQueuedItemRects() {
    if (!state.trackedQueuedItems.length) return;
    const now = performance.now();
    const next = [];
    for (const item of state.trackedQueuedItems) {
      if (!item?.el || (now - item.ts) > 15 * 60_000) continue;
      if (item.el.isConnected) {
        const curText = extractCardMessageText(item.el);
        const curHasAtt = Boolean(item.el.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
        // React index-keyed lists can update a card node in place when the top item dequeues
        if (item.textSnippet && curText && curText !== item.textSnippet) {
          if (!isRecentlyFlownForText(item.textSnippet, item.hasAttachment, item.el)) {
            capturePendingFromQueueCard(null, 'dequeue', item);
          }
          item.textSnippet = curText;
          item.hasAttachment = curHasAtt;
          item.ts = now;
        }
        const rect = item.el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          item.lastRect = rect;
          item.lastTextRect = measureCardTextRect(item.el);
        }
        next.push(item);
      } else {
        const rect = item.lastRect;
        if (rect && rect.width > 0 && rect.height > 0 && rect.bottom >= -40 && rect.top <= window.innerHeight + 40) {
          if (!isRecentlyFlownForText(item.textSnippet, item.hasAttachment, item.el)) {
            const alreadyPending = state.pendingSends.some(p =>
              p.sourceCardEl === item.el
              || (p.sourceKind === 'queue-card' && (now - p.ts) < 15000 && p.textSnippet === item.textSnippet && p.hasAttachment === item.hasAttachment)
            );
            if (!alreadyPending) {
              capturePendingFromQueueCard(null, 'dequeue', item);
            }
          }
        }
      }
    }
    state.trackedQueuedItems = next;
  }

  function scanVisibleQueueCards() {
    const composers = [...document.querySelectorAll('.surface-composer')];
    const skipScope = '.surface-composer-card, .files-changed-header, [data-testid="user-input-step"], [data-testid="agent-response"], [data-testid="step-plan"], [data-aglg-root], [role="menu"], [role="dialog"]';
    for (const comp of composers) {
      if (!comp?.isConnected) continue;
      const compCard = comp.querySelector('.surface-composer-card') || comp;
      const compRect = compCard.getBoundingClientRect();
      if (compRect.width <= 0 || compRect.height <= 0) continue;
      const containers = [comp];
      if (comp.parentElement && !comp.parentElement.matches('[data-main-content-body="true"], [data-testid="conversation-view"], body, html')) {
        containers.push(comp.parentElement);
      }
      for (const root of containers) {
        for (const btn of root.querySelectorAll('button, [role="button"]')) {
          if (btn.closest(skipScope)) continue;
          const isQueueBtn = classifySendTrigger(btn) === 'immediate' || isQueueDestructiveOrEditButton(btn);
          if (!isQueueBtn) continue;
          const btnRect = btn.getBoundingClientRect();
          if (btnRect.width <= 0 || btnRect.height <= 0 || btnRect.bottom > compRect.top + 16) continue;
          const cardEl = findQueueCardForButton(btn);
          if (!cardEl) continue;
          const cardRect = cardEl.getBoundingClientRect();
          if (cardRect.width > 0 && cardRect.height > 0 && cardRect.bottom <= compRect.top + 16) {
            registerTrackedQueueCard(cardEl);
          }
        }
      }
    }
  }

  function buildSyntheticQueueOriginPending(bubbleEl) {
    if (!bubbleEl?.isConnected) return null;
    const bRect = bubbleEl.getBoundingClientRect();
    const composers = [...document.querySelectorAll('.surface-composer-card, .surface-composer')]
      .filter(elNode => elNode.isConnected && !elNode.closest('[data-aglg-root]'));
    let composerEl = null;
    let composerRect = null;
    for (const comp of composers) {
      const r = comp.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top > 0) {
        composerEl = comp;
        composerRect = r;
        break;
      }
    }
    if (!composerRect) return null;
    const approxH = Math.min(Math.max(36, bRect.height), 72);
    const originTop = Math.max(
      bRect.top + 40,
      Math.min(window.innerHeight - 56, composerRect.top - approxH - 10)
    );
    if (originTop <= bRect.top + 16) return null;
    const originRect = {
      left: composerRect.left,
      top: originTop,
      width: Math.max(120, Math.min(composerRect.width, bRect.width || composerRect.width)),
      height: approxH
    };
    const originTextRect = {
      left: originRect.left + 14,
      top: originRect.top + 10,
      width: Math.max(40, originRect.width - 28),
      height: Math.max(18, approxH - 20)
    };
    const cs = getComputedStyle(composerEl);
    return {
      ts: performance.now(),
      expiresAt: performance.now() + 5000,
      mode: 'dequeue',
      sourceKind: 'synthetic-queue',
      composerRect: originRect,
      inputRect: originRect,
      textRect: originTextRect,
      fontStyle: {
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        fontWeight: cs.fontWeight,
        fontFamily: cs.fontFamily,
        color: cs.color
      },
      textSnippet: normalizeFlightText(bubbleEl.textContent || ''),
      hasAttachment: Boolean(bubbleEl.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'))
    };
  }

  function findQueuedCardCandidate(addedNodes, pending) {
    if (!pending || pending.sourceKind !== 'composer') return null;
    const snippet = pending.textSnippet || '';
    if (snippet.length < 1 && !pending.hasAttachment) return null;
    const probe = snippet.length >= 2 ? snippet.slice(0, 28) : snippet;
    const trackedEls = new Set(state.trackedQueuedItems.map(i => i.el));
    const skipAncestors = '.surface-composer-card, [data-testid="user-input-step"], [data-testid="agent-response"], [data-testid="planner-response-text"], [data-markdown-root], [contenteditable="true"], textarea, [role="menu"], [role="listbox"], [role="dialog"], div.bg-sidebar, [data-aglg-root], .files-changed-header';

    let best = null;
    let bestArea = Infinity;
    const consider = node => {
      if (!node || node.nodeType !== 1 || !node.isConnected) return;
      if (trackedEls.has(node) || node.closest(skipAncestors)) return;
      if (node.querySelector('[contenteditable="true"], textarea, .surface-composer-card')) return;
      const rect = node.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 18 || rect.height > 260) return;
      const cardText = extractCardMessageText(node);
      const hasAtt = Boolean(node.querySelector('img, [data-testid*="attachment"], [data-testid*="media"], [data-testid*="chip"]'));
      if (probe) {
        if (!cardText) return;
        const matched = probe.length === 1 ? cardText === probe : cardText.includes(probe);
        if (!matched) return;
      } else if (!hasAtt) {
        return;
      }
      // Promote inner text span/p to enclosing card row if available
      let candidate = node;
      let candRect = rect;
      const matchedLen = cardText.length;
      for (let up = 0, p = node.parentElement; up < 4 && p && p !== document.body; up += 1, p = p.parentElement) {
        if (trackedEls.has(p) || p.matches('.surface-composer, body, html') || p.closest(skipAncestors)) break;
        if (p.querySelector('[contenteditable="true"], textarea, .surface-composer-card')) break;
        const pr = p.getBoundingClientRect();
        if (pr.width < 60 || pr.height < 22 || pr.height > 260) break;
        const pText = extractCardMessageText(p);
        if (pText.length > matchedLen + 120) break;
        if (p.querySelector('button, [role="button"]') || pr.height >= 28) {
          candidate = p;
          candRect = pr;
        }
      }
      const area = candRect.width * candRect.height;
      if (area < bestArea) {
        best = candidate;
        bestArea = area;
      }
    };

    for (const root of addedNodes) {
      if (!root || root.nodeType !== 1 || !root.isConnected) continue;
      if (root.closest(skipAncestors)) continue;
      consider(root);
      if (root.querySelectorAll) {
        const children = root.querySelectorAll('div, li, article, section, p, span');
        if (children.length <= 80) {
          for (const child of children) consider(child);
        }
      }
    }
    return best;
  }

  const USER_TURN_FOREIGN_SELECTOR = '[data-testid="agent-response"], [data-testid="planner-response-text"], [data-markdown-root], [data-testid="step-plan"], [data-testid="browser-subagent-step"], [data-testid="computer-subagent-step"], .surface-composer, [contenteditable="true"], textarea';

  function resolveUserTurnRoot(bubble) {
    if (!bubble) return null;
    let root = bubble.closest('[data-testid="user-input-step"]') || bubble;
    for (let d = 0; d < 3 && root.parentElement; d += 1) {
      const p = root.parentElement;
      if (!p || p === document.body || p === document.documentElement) break;
      if (p.matches('[data-main-content-body="true"], [data-testid="conversation-view"], [data-aglg-root], main, section, ul, ol')) {
        break;
      }
      const ovY = getComputedStyle(p).overflowY;
      if (ovY === 'auto' || ovY === 'scroll') break;
      if (p.querySelectorAll('[data-testid="user-message-bubble"]').length > 1) break;
      if (p.querySelector(USER_TURN_FOREIGN_SELECTOR)) break;
      const curRect = root.getBoundingClientRect();
      const pRect = p.getBoundingClientRect();
      if (pRect.height <= 0 || curRect.height <= 0) break;
      if ((pRect.height - curRect.height) > 96 || pRect.height > curRect.height * 3 + 96) break;
      root = p;
    }
    return root;
  }

  function findExternalFooterSiblings(turnRoot, bubble) {
    if (!turnRoot || !bubble || !turnRoot.isConnected) return [];
    const bRect = bubble.getBoundingClientRect();
    if (bRect.height <= 0) return [];
    const matched = [];
    let sib = turnRoot.nextElementSibling;
    for (let i = 0; sib && i < 2; i += 1, sib = sib.nextElementSibling) {
      if (sib.nodeType !== 1) break;
      if (
        sib.matches('[data-testid="user-message-bubble"], [data-testid="user-input-step"], [data-aglg-root]')
        || sib.matches(USER_TURN_FOREIGN_SELECTOR)
        || sib.querySelector('[data-testid="user-message-bubble"], [data-testid="user-input-step"], [data-aglg-root]')
        || sib.querySelector(USER_TURN_FOREIGN_SELECTOR)
      ) {
        break;
      }
      const sRect = sib.getBoundingClientRect();
      if (sRect.height <= 0 || sRect.height > 56 || sRect.top < bRect.bottom - 10 || sRect.top > bRect.bottom + 44) {
        break;
      }
      const isSemanticFooter = sib.matches('[data-testid="user-message-actions"], [data-testid*="user-message-"], [data-testid*="actions"]')
        || Boolean(sib.querySelector('[data-testid="user-message-actions"], button, [role="button"]'))
        || /\b(?:\d+\s*[smhd]\s+ago|just\s+now)\b|刚刚|\d+\s*[秒分时天]前/i.test(sib.textContent || '');
      if (!isSemanticFooter) break;
      matched.push(sib);
    }
    return matched;
  }

  function collectUserStepFooterNodes(turnRoot, bubble, externalFooters = []) {
    if (!bubble) return [];
    const seen = new Set();
    if (turnRoot) {
      let cur = bubble;
      while (cur && cur !== turnRoot) {
        for (let sib = cur.nextElementSibling; sib; sib = sib.nextElementSibling) {
          if (!sib.contains(bubble)) seen.add(sib);
        }
        cur = cur.parentElement;
      }
      const actionsEl = turnRoot.querySelector('[data-testid="user-message-actions"]');
      if (actionsEl) {
        let covered = false;
        for (const n of seen) {
          if (n === actionsEl || n.contains(actionsEl)) {
            covered = true;
            break;
          }
        }
        if (!covered) seen.add(actionsEl);
      }
    }
    for (const ext of externalFooters) {
      if (!ext || !ext.isConnected || ext.contains(bubble)) continue;
      let covered = false;
      for (const n of seen) {
        if (n === ext || n.contains(ext)) {
          covered = true;
          break;
        }
      }
      if (!covered) seen.add(ext);
    }
    return [...seen];
  }

  function findEnclosingScrollParent(elNode) {
    if (typeof getActiveMainScroller === 'function') {
      const mainScroller = getActiveMainScroller();
      if (mainScroller && mainScroller.contains(elNode)) return mainScroller;
    }
    for (let cur = elNode?.parentElement; cur && cur !== document.body; cur = cur.parentElement) {
      const ovY = getComputedStyle(cur).overflowY;
      if (ovY === 'auto' || ovY === 'scroll') return cur;
    }
    return null;
  }

  function readAnimElapsedMs(anim, startedAt) {
    const ct = anim?.currentTime;
    if (typeof ct === 'number' && Number.isFinite(ct) && ct > 0) return ct;
    return Math.max(0, performance.now() - startedAt);
  }

  function buildFlightSpring(x0, y0, vx0, vy0, durMs) {
    const durSec = Math.max(0.10, (Number(durMs) || 225) / 1000);
    const omega = 5.5 / durSec;
    const eEnd = Math.exp(-omega * durSec);
    const cx = vx0 + omega * x0;
    const cy = vy0 + omega * y0;
    const endX = (x0 + cx * durSec) * eEnd;
    const endY = (y0 + cy * durSec) * eEnd;
    return {
      x0,
      y0,
      vx0,
      vy0,
      durSec,
      durMs: Math.round(durSec * 1000),
      omega,
      cx,
      cy,
      endX,
      endY,
      startedAt: performance.now()
    };
  }

  function buildLaunchFlightSpring(dx, dy, durMs) {
    const durSec = Math.max(0.10, (Number(durMs) || 225) / 1000);
    const omega = 5.5 / durSec;
    return buildFlightSpring(dx, dy, -0.68 * omega * dx, -0.68 * omega * dy, durMs);
  }

  function evalFlightSpring(sp, elapsedMs) {
    if (!sp) return { x: 0, y: 0, vx: 0, vy: 0 };
    const s = Math.max(0, Math.min(sp.durSec, (Number(elapsedMs) || 0) / 1000));
    if (s >= sp.durSec) return { x: 0, y: 0, vx: 0, vy: 0 };
    const ratio = s / sp.durSec;
    const r2 = ratio * ratio;
    const r3 = r2 * ratio;
    const e = Math.exp(-sp.omega * s);
    const x = (sp.x0 + sp.cx * s) * e - sp.endX * r3;
    const y = (sp.y0 + sp.cy * s) * e - sp.endY * r3;
    const invDur = 1 / sp.durSec;
    const vx = (sp.vx0 - sp.omega * sp.cx * s) * e - 3 * sp.endX * r2 * invDur;
    const vy = (sp.vy0 - sp.omega * sp.cy * s) * e - 3 * sp.endY * r2 * invDur;
    return { x, y, vx, vy };
  }

  function sampleFlightSpringFrames(sp, steps = 24) {
    const frames = new Array(steps + 1);
    frames[0] = { transform: `translate3d(${sp.x0.toFixed(2)}px, ${sp.y0.toFixed(2)}px, 0)` };
    for (let i = 1; i < steps; i++) {
      const p = evalFlightSpring(sp, (i / steps) * sp.durMs);
      frames[i] = { transform: `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0)` };
    }
    frames[steps] = { transform: 'translate3d(0, 0, 0)' };
    return frames;
  }

  function animateMessageFlight(targetEl, pending, { isBubble = true } = {}) {
    if (!targetEl || !pending || isReducedMotion()) return;
    if (state.activeSendFlight) {
      state.activeSendFlight.finish(false);
    }

    const turnRoot = isBubble ? resolveUserTurnRoot(targetEl) : null;
    const hiddenStepNodes = new Set();
    const externalFooterNodes = new Set();
    targetEl.dataset.aglgFlying = '1';
    let finished = false;
    let setupRafId = 0;
    let landingRafId = 0;
    let layoutSyncRafId = 0;
    let safetyTimer = 0;
    let flightEl = null;
    let flightAnim = null;
    let corrAnim = null;
    let corrSpring = null;
    let stageDone = false;
    let corrDone = true;
    let bgAnim = null;
    let extraAnims = [];
    let cleanupTrackers = null;

    const syncExternalFooters = () => {
      if (!isBubble || finished || state.disposed || !targetEl.isConnected) return;
      if (turnRoot?.isConnected) {
        turnRoot.dataset.aglgFlyingStep = '1';
        hiddenStepNodes.add(turnRoot);
      }
      for (const sib of findExternalFooterSiblings(turnRoot || targetEl, targetEl)) {
        sib.dataset.aglgFlyingStep = '1';
        hiddenStepNodes.add(sib);
        externalFooterNodes.add(sib);
      }
    };

    syncExternalFooters();

    const releaseFlyingFlags = () => {
      if (targetEl.isConnected) {
        delete targetEl.dataset.aglgFlying;
      }
      for (const node of hiddenStepNodes) {
        if (node?.isConnected) {
          delete node.dataset.aglgFlyingStep;
        }
      }
      hiddenStepNodes.clear();
    };

    const disposeFlightLayer = () => {
      clearSendHoldLayer();
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = 0;
      }
      if (corrAnim) {
        try {
          corrAnim.onfinish = null;
          corrAnim.cancel();
        } catch {}
      }
      corrAnim = null;
      corrSpring = null;
      if (flightAnim) {
        try {
          flightAnim.onfinish = null;
          flightAnim.cancel();
        } catch {}
      }
      try { bgAnim?.cancel(); } catch {}
      for (const anim of extraAnims) {
        try { anim?.cancel(); } catch {}
      }
      flightAnim = null;
      bgAnim = null;
      extraAnims = [];
      flightEl?.remove();
      flightEl = null;
    };

    const flushDeferredMount = () => {
      if (!state.disposed && state.deferredMountAfterFlight && typeof scheduleMount === 'function') {
        state.deferredMountAfterFlight = false;
        scheduleMount();
      }
    };

    const finish = (landed = false) => {
      if (finished) return;
      finished = true;
      clearSendHoldLayer();
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = 0;
      }
      if (setupRafId) {
        cancelAnimationFrame(setupRafId);
        setupRafId = 0;
      }
      if (layoutSyncRafId) {
        cancelAnimationFrame(layoutSyncRafId);
        layoutSyncRafId = 0;
      }
      cleanupTrackers?.();
      cleanupTrackers = null;

      if (state.activeSendFlight?.finish === finish) {
        state.activeSendFlight = null;
      }

      if (!landed || state.disposed || !targetEl.isConnected || isReducedMotion()) {
        if (landingRafId) {
          cancelAnimationFrame(landingRafId);
          landingRafId = 0;
        }
        releaseFlyingFlags();
        disposeFlightLayer();
        flushDeferredMount();
        return;
      }

      // Frame L: reveal pre-rasterized real bubble underneath while flightEl still covers the exact landing spot.
      // Hold footer actions invisible for 1 frame so tearing down the top compositor layer happens cleanly on Frame L+1.
      const footerNodes = isBubble
        ? collectUserStepFooterNodes(
            turnRoot?.isConnected ? turnRoot : null,
            targetEl,
            [...externalFooterNodes]
          )
        : [];
      for (const node of footerNodes) {
        if (node?.style) node.style.opacity = '0';
      }
      releaseFlyingFlags();

      landingRafId = requestAnimationFrame(() => {
        landingRafId = 0;
        disposeFlightLayer();
        if (!state.disposed) {
          for (const node of footerNodes) {
            if (!node?.isConnected) continue;
            node.style.opacity = '';
            if (typeof node.animate === 'function') {
              node.animate([
                { opacity: 0 },
                { opacity: 1 }
              ], {
                duration: 130,
                delay: 0,
                easing: 'cubic-bezier(0.2, 0.72, 0.24, 1)',
                fill: 'backwards'
              });
            }
          }
          flushDeferredMount();
        }
      });
    };

    let markLayoutDirty = () => {};
    let onHostScrollGlide = () => {};
    state.activeSendFlight = {
      finish,
      syncExternalFooters,
      markLayoutDirty: () => markLayoutDirty(),
      onHostScrollGlide: (jump, glideDurMs) => onHostScrollGlide(jump, glideDurMs)
    };

    const launchFlight = preRect => {
      if (finished || state.disposed || !targetEl.isConnected) {
        finish(false);
        return;
      }

      syncExternalFooters();
      const bRect = (preRect && preRect.width > 0 && preRect.height > 0)
        ? preRect
        : targetEl.getBoundingClientRect();
      if (
        bRect.width <= 0
        || bRect.height <= 0
        || bRect.bottom < -40
        || bRect.top > window.innerHeight + 40
      ) {
        finish(false);
        return;
      }

      const glideY = typeof getActiveGpuGlideOffsetY === 'function' ? getActiveGpuGlideOffsetY(targetEl) : 0;
      const glideRemMs = typeof getActiveGpuGlideRemainingMs === 'function' ? getActiveGpuGlideRemainingMs(targetEl) : 0;

      const bStyle = getComputedStyle(targetEl);
      const contentHost = isBubble ? targetEl.querySelector('[data-testid="user-message-content"]') : null;
      const tRect = isBubble
        ? (contentHost?.firstElementChild || contentHost || targetEl).getBoundingClientRect()
        : measureCardTextRect(targetEl);
      const padLeft = parseFloat(bStyle.paddingLeft) || 0;
      const padTop = parseFloat(bStyle.paddingTop) || 0;
      const padRight = parseFloat(bStyle.paddingRight) || 0;
      const padBottom = parseFloat(bStyle.paddingBottom) || 0;

      let anchorX = bRect.left;
      let anchorY = bRect.top - glideY;
      let anchorW = bRect.width;
      let anchorH = bRect.height;

      const textOffsetX = Number.isFinite(tRect.left - bRect.left) ? Math.max(0, tRect.left - bRect.left) : padLeft;
      const textOffsetY = Number.isFinite(tRect.top - bRect.top) ? Math.max(0, tRect.top - bRect.top) : padTop;
      let originTextRect = pending.textRect;
      if (originTextRect && state.activeSendHold?.el?.isConnected) {
        const holdRect = state.activeSendHold.el.getBoundingClientRect();
        if (
          holdRect.width > 0
          && Math.abs(holdRect.left - originTextRect.left) < 40
          && Math.abs(holdRect.top - originTextRect.top) < 40
        ) {
          originTextRect = holdRect;
        }
      }
      const originLeft = (originTextRect?.left ?? pending.inputRect.left) - textOffsetX;
      const originTop = (originTextRect?.top ?? pending.inputRect.top) - textOffsetY;
      const dx = originLeft - anchorX;
      const dy = originTop - anchorY;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) {
        clearSendHoldLayer();
        finish(true);
        return;
      }

      let duration = isBubble
        ? Math.max(200, Math.min(275, Math.round(180 + dist * 0.14)))
        : Math.max(165, Math.min(230, Math.round(145 + dist * 0.12)));
      if (glideRemMs > duration) {
        duration = Math.min(300, Math.round(glideRemMs));
      }

      const beforeStyle = getComputedStyle(targetEl, '::before');
      const useBeforeGlass = Boolean(
        beforeStyle
        && beforeStyle.content
        && beforeStyle.content !== 'none'
        && (
          beforeStyle.backgroundImage !== 'none'
          || (beforeStyle.backgroundColor && beforeStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' && beforeStyle.backgroundColor !== 'transparent')
        )
      );
      const glassSrc = useBeforeGlass ? beforeStyle : bStyle;
      const combinedShadow = [bStyle.boxShadow, useBeforeGlass ? beforeStyle.boxShadow : '']
        .filter(s => s && s !== 'none')
        .join(', ') || 'none';
      // Skip backdropFilter on the moving clone so compositor never re-blurs full-viewport backdrops every frame
      const bgEl = el('div', {
        className: 'aglg-send-flight-bg',
        style: {
          borderRadius: bStyle.borderRadius,
          background: glassSrc.background,
          boxShadow: combinedShadow,
          opacity: '0.18',
          transform: 'scale(0.97)'
        }
      });

      const bodyStyle = {
        paddingTop: `${padTop.toFixed(1)}px`,
        paddingRight: `${padRight.toFixed(1)}px`,
        paddingBottom: `${padBottom.toFixed(1)}px`,
        paddingLeft: `${padLeft.toFixed(1)}px`,
        fontSize: isBubble ? (bStyle.fontSize || pending.fontStyle?.fontSize) : (pending.fontStyle?.fontSize || bStyle.fontSize),
        lineHeight: bStyle.lineHeight,
        fontWeight: bStyle.fontWeight,
        fontFamily: bStyle.fontFamily,
        color: bStyle.color
      };
      if (bStyle.display && bStyle.display.includes('flex')) {
        bodyStyle.display = bStyle.display;
        bodyStyle.flexDirection = bStyle.flexDirection;
        bodyStyle.alignItems = bStyle.alignItems;
        bodyStyle.justifyContent = bStyle.justifyContent;
        bodyStyle.gap = bStyle.gap;
      }
      const bodyEl = el('div', {
        className: 'aglg-send-flight-body',
        style: bodyStyle
      });

      const extraNodes = [];
      for (const child of targetEl.children) {
        const cloned = sanitizeFlightClone(child);
        if (isBubble) {
          if (child === contentHost || (contentHost && child.contains(contentHost))) {
            bodyEl.append(cloned);
          } else {
            cloned.style.opacity = '0';
            extraNodes.push(cloned);
            bodyEl.append(cloned);
          }
        } else {
          const isButtonOnly = child.matches?.('button, [role="button"]')
            || (Boolean(child.querySelector?.('button, [role="button"]')) && !extractCardMessageText(child));
          if (isButtonOnly) {
            cloned.style.opacity = '0';
            extraNodes.push(cloned);
          } else {
            for (const btnNode of cloned.querySelectorAll?.('button, [role="button"]') || []) {
              btnNode.style.opacity = '0';
              extraNodes.push(btnNode);
            }
          }
          bodyEl.append(cloned);
        }
      }
      if (!targetEl.children.length) {
        bodyEl.textContent = targetEl.textContent || pending.textSnippet || '';
      }

      const stageEl = el('div', {
        className: 'aglg-send-flight-stage',
        style: {
          transform: 'translate3d(0, 0, 0)'
        }
      }, bgEl, bodyEl);

      const corrEl = el('div', {
        className: 'aglg-send-flight-corr',
        style: {
          transform: 'translate3d(0, 0, 0)'
        }
      }, stageEl);

      flightEl = el('div', {
        className: 'aglg-send-flight',
        'data-aglg-root': 'send-flight',
        'aria-hidden': 'true',
        style: {
          width: `${anchorW.toFixed(2)}px`,
          height: `${anchorH.toFixed(2)}px`,
          transform: `translate3d(${anchorX.toFixed(2)}px, ${anchorY.toFixed(2)}px, 0)`
        }
      }, corrEl);

      clearSendHoldLayer();
      document.body.append(flightEl);

      if (typeof stageEl.animate !== 'function') {
        finish(true);
        return;
      }

      const scroller = findEnclosingScrollParent(targetEl);
      let baseScrollTop = scroller ? scroller.scrollTop : 0;
      let baseScrollLeft = scroller ? scroller.scrollLeft : 0;
      const flightSpring = buildLaunchFlightSpring(dx, dy, duration);

      const tryFinish = () => {
        if (stageDone && corrDone) finish(true);
      };

      const retargetToAnchor = (nextX, nextY, nextW, nextH, minRemainingMs = 0) => {
        if (finished || !flightEl || !flightAnim) return;
        const deltaX = nextX - anchorX;
        const deltaY = nextY - anchorY;
        if (Number.isFinite(nextW) && nextW > 0 && Math.abs(nextW - anchorW) > 0.5) {
          anchorW = nextW;
          flightEl.style.width = `${anchorW.toFixed(2)}px`;
        }
        if (Number.isFinite(nextH) && nextH > 0 && Math.abs(nextH - anchorH) > 0.5) {
          anchorH = nextH;
          flightEl.style.height = `${anchorH.toFixed(2)}px`;
        }
        if (Math.hypot(deltaX, deltaY) < 1.5) return;

        let curCorrX = 0;
        let curCorrY = 0;
        let curCorrVx = 0;
        let curCorrVy = 0;
        if (corrAnim && corrSpring) {
          const corrElapsed = readAnimElapsedMs(corrAnim, corrSpring.startedAt);
          const cs = evalFlightSpring(corrSpring, corrElapsed);
          curCorrX = cs.x;
          curCorrY = cs.y;
          curCorrVx = cs.vx;
          curCorrVy = cs.vy;
        }

        anchorX = nextX;
        anchorY = nextY;
        flightEl.style.transform = `translate3d(${anchorX.toFixed(2)}px, ${anchorY.toFixed(2)}px, 0)`;

        const newCorrX = curCorrX - deltaX;
        const newCorrY = curCorrY - deltaY;
        const stageElapsed = readAnimElapsedMs(flightAnim, flightSpring.startedAt);
        const stageRemMs = Math.max(0, flightSpring.durMs - stageElapsed);
        const corrDurMs = Math.max(120, Math.min(240, Math.max(stageRemMs, minRemainingMs || 0)));

        if (corrAnim) {
          try {
            corrAnim.onfinish = null;
            corrAnim.cancel();
          } catch {}
        }

        const isStill = Math.abs(curCorrVx) < 1 && Math.abs(curCorrVy) < 1;
        corrSpring = isStill
          ? buildLaunchFlightSpring(newCorrX, newCorrY, corrDurMs)
          : buildFlightSpring(newCorrX, newCorrY, curCorrVx, curCorrVy, corrDurMs);
        corrDone = false;
        corrAnim = corrEl.animate(sampleFlightSpringFrames(corrSpring, 20), {
          duration: corrSpring.durMs,
          easing: 'linear',
          fill: 'both'
        });
        const activeCorrAnim = corrAnim;
        activeCorrAnim.onfinish = () => {
          if (corrAnim !== activeCorrAnim) return;
          corrAnim = null;
          corrSpring = null;
          corrDone = true;
          tryFinish();
        };
      };

      const onPassiveScroll = () => {
        if (finished || !flightEl || !scroller) return;
        if (typeof smoothStream !== 'undefined' && smoothStream.bakingScroll) {
          baseScrollTop = scroller.scrollTop;
          baseScrollLeft = scroller.scrollLeft;
          return;
        }
        const curTop = scroller.scrollTop;
        const curLeft = scroller.scrollLeft;
        const dTop = curTop - baseScrollTop;
        const dLeft = curLeft - baseScrollLeft;
        baseScrollTop = curTop;
        baseScrollLeft = curLeft;
        if (Math.abs(dTop) < 0.5 && Math.abs(dLeft) < 0.5) return;
        retargetToAnchor(anchorX - dLeft, anchorY - dTop, anchorW, anchorH);
      };

      const recalibrateDest = () => {
        layoutSyncRafId = 0;
        if (finished || !flightEl || !targetEl.isConnected) return;
        const cur = targetEl.getBoundingClientRect();
        if (cur.width <= 0 || cur.height <= 0) return;
        const curGlideY = typeof getActiveGpuGlideOffsetY === 'function' ? getActiveGpuGlideOffsetY(targetEl) : 0;
        const curGlideRem = typeof getActiveGpuGlideRemainingMs === 'function' ? getActiveGpuGlideRemainingMs(targetEl) : 0;
        baseScrollTop = scroller ? scroller.scrollTop : baseScrollTop;
        baseScrollLeft = scroller ? scroller.scrollLeft : baseScrollLeft;
        retargetToAnchor(cur.left, cur.top - curGlideY, cur.width, cur.height, curGlideRem);
      };

      markLayoutDirty = () => {
        if (finished || layoutSyncRafId) return;
        layoutSyncRafId = requestAnimationFrame(recalibrateDest);
      };

      onHostScrollGlide = (jump, glideDurMs) => {
        if (finished || !flightEl) return;
        if (scroller) {
          baseScrollTop = scroller.scrollTop;
          baseScrollLeft = scroller.scrollLeft;
        }
        if (Math.abs(jump) > 0.5) {
          retargetToAnchor(anchorX, anchorY - jump, anchorW, anchorH, glideDurMs);
        }
      };

      let targetRo = null;
      if (typeof ResizeObserver === 'function') {
        let skippedInitialRo = false;
        targetRo = new ResizeObserver(() => {
          if (!skippedInitialRo) {
            skippedInitialRo = true;
            return;
          }
          markLayoutDirty();
        });
        targetRo.observe(targetEl);
      }
      scroller?.addEventListener('scroll', onPassiveScroll, { passive: true });
      cleanupTrackers = () => {
        scroller?.removeEventListener('scroll', onPassiveScroll);
        targetRo?.disconnect();
        targetRo = null;
      };

      // Launch pure GPU compositor critically-damped spring trajectory (never cancelled mid-flight)
      flightAnim = stageEl.animate(sampleFlightSpringFrames(flightSpring, 24), {
        duration: flightSpring.durMs,
        easing: 'linear',
        fill: 'both'
      });
      flightAnim.onfinish = () => {
        stageDone = true;
        tryFinish();
      };
      safetyTimer = setTimeout(() => {
        safetyTimer = 0;
        if (!finished) finish(true);
      }, 900);

      bgAnim = bgEl.animate([
        { opacity: 0.18, transform: 'scale(0.97)', offset: 0 },
        { opacity: 1, transform: 'scale(1)', offset: 0.45 },
        { opacity: 1, transform: 'scale(1)', offset: 1 }
      ], {
        duration,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards'
      });

      for (const extra of extraNodes) {
        if (typeof extra.animate === 'function') {
          extraAnims.push(extra.animate([
            { opacity: 0, offset: 0 },
            { opacity: 0, offset: 0.12 },
            { opacity: 1, offset: 0.60 },
            { opacity: 1, offset: 1 }
          ], {
            duration,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards'
          }));
        }
      }
    };

    const initialRect = targetEl.getBoundingClientRect();
    if (initialRect && initialRect.width > 0 && initialRect.height > 0) {
      launchFlight(initialRect);
    } else {
      setupRafId = requestAnimationFrame(() => {
        setupRafId = 0;
        launchFlight();
      });
    }
  }

  function animateSentMessageBubble(bubble, pending) {
    return animateMessageFlight(bubble, pending, { isBubble: true });
  }

