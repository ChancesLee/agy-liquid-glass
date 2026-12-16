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

  function pushPendingSend(entry) {
    if (!entry) return;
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
      return;
    }
    list.push(entry);
    while (list.length > 8) list.shift();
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
    pushPendingSend({
      ts: now,
      expiresAt: now + 12000,
      mode,
      sourceKind: 'composer',
      composerEl,
      editableEl: editable || null,
      initialEditableText: textSnippet,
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
    let flightEl = null;
    let flightAnim = null;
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
      try { flightAnim?.cancel(); } catch {}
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
                duration: 180,
                delay: 20,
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
    state.activeSendFlight = {
      finish,
      syncExternalFooters,
      markLayoutDirty: () => markLayoutDirty()
    };

    setupRafId = requestAnimationFrame(() => {
      setupRafId = 0;
      if (finished || state.disposed || !targetEl.isConnected) {
        finish(false);
        return;
      }

      syncExternalFooters();
      const bRect = targetEl.getBoundingClientRect();
      if (
        bRect.width <= 0
        || bRect.height <= 0
        || bRect.bottom < -40
        || bRect.top > window.innerHeight + 40
      ) {
        finish(false);
        return;
      }

      const bStyle = getComputedStyle(targetEl);
      const contentHost = isBubble ? targetEl.querySelector('[data-testid="user-message-content"]') : null;
      const tRect = isBubble
        ? (contentHost?.firstElementChild || contentHost || targetEl).getBoundingClientRect()
        : measureCardTextRect(targetEl);
      const padLeft = parseFloat(bStyle.paddingLeft) || 0;
      const padTop = parseFloat(bStyle.paddingTop) || 0;
      const padRight = parseFloat(bStyle.paddingRight) || 0;
      const padBottom = parseFloat(bStyle.paddingBottom) || 0;

      const textOffsetX = Number.isFinite(tRect.left - bRect.left) ? Math.max(0, tRect.left - bRect.left) : padLeft;
      const textOffsetY = Number.isFinite(tRect.top - bRect.top) ? Math.max(0, tRect.top - bRect.top) : padTop;
      const originLeft = (pending.textRect?.left ?? pending.inputRect.left) - textOffsetX;
      const originTop = (pending.textRect?.top ?? pending.inputRect.top) - textOffsetY;
      const dx = originLeft - bRect.left;
      const dy = originTop - bRect.top;
      const dist = Math.hypot(dx, dy);
      if (dist < 4) {
        finish(true);
        return;
      }
      const duration = isBubble
        ? Math.max(290, Math.min(440, Math.round(255 + dist * 0.25)))
        : Math.max(210, Math.min(340, Math.round(180 + dist * 0.23)));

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
          opacity: '0',
          transform: 'scale(0.94)'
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
          transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`
        }
      }, bgEl, bodyEl);

      let anchorX = bRect.left;
      let anchorY = bRect.top;
      let anchorW = bRect.width;
      let anchorH = bRect.height;

      flightEl = el('div', {
        className: 'aglg-send-flight',
        'data-aglg-root': 'send-flight',
        'aria-hidden': 'true',
        style: {
          width: `${anchorW.toFixed(2)}px`,
          height: `${anchorH.toFixed(2)}px`,
          transform: `translate3d(${anchorX.toFixed(2)}px, ${anchorY.toFixed(2)}px, 0)`
        }
      }, stageEl);
      document.body.append(flightEl);

      if (typeof stageEl.animate !== 'function') {
        finish(true);
        return;
      }

      const scroller = findEnclosingScrollParent(targetEl);
      let baseScrollTop = scroller ? scroller.scrollTop : 0;
      let baseScrollLeft = scroller ? scroller.scrollLeft : 0;

      const onPassiveScroll = () => {
        if (finished || !flightEl || !scroller) return;
        const dTop = scroller.scrollTop - baseScrollTop;
        const dLeft = scroller.scrollLeft - baseScrollLeft;
        flightEl.style.transform = `translate3d(${(anchorX - dLeft).toFixed(2)}px, ${(anchorY - dTop).toFixed(2)}px, 0)`;
      };

      const recalibrateDest = () => {
        layoutSyncRafId = 0;
        if (finished || !flightEl || !targetEl.isConnected) return;
        const cur = targetEl.getBoundingClientRect();
        if (cur.width <= 0 || cur.height <= 0) return;
        anchorX = cur.left;
        anchorY = cur.top;
        baseScrollTop = scroller ? scroller.scrollTop : 0;
        baseScrollLeft = scroller ? scroller.scrollLeft : 0;
        flightEl.style.transform = `translate3d(${anchorX.toFixed(2)}px, ${anchorY.toFixed(2)}px, 0)`;
        if (Math.abs(cur.width - anchorW) > 0.5) {
          anchorW = cur.width;
          flightEl.style.width = `${anchorW.toFixed(2)}px`;
        }
        if (Math.abs(cur.height - anchorH) > 0.5) {
          anchorH = cur.height;
          flightEl.style.height = `${anchorH.toFixed(2)}px`;
        }
      };

      markLayoutDirty = () => {
        if (finished || layoutSyncRafId) return;
        layoutSyncRafId = requestAnimationFrame(recalibrateDest);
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

      // Launch pure GPU compositor trajectory immediately in the same frame
      flightAnim = stageEl.animate([
        { transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)` },
        { transform: 'translate3d(0, 0, 0)' }
      ], {
        duration,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'forwards'
      });

      bgAnim = bgEl.animate([
        { opacity: 0, transform: 'scale(0.94)', offset: 0 },
        { opacity: 0, transform: 'scale(0.94)', offset: 0.38 },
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
            { opacity: 0, offset: 0.38 },
            { opacity: 1, offset: 1 }
          ], {
            duration,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'forwards'
          }));
        }
      }

      flightAnim.onfinish = () => finish(true);
    });
  }

  function animateSentMessageBubble(bubble, pending) {
    return animateMessageFlight(bubble, pending, { isBubble: true });
  }

