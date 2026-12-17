  // ---------------------------------------------------------------------------
  // Active Conversation Detection (strictly read-only DOM inspection)
  // ---------------------------------------------------------------------------
  function detectConversationId(card) {
    const scopeAttr = card?.closest?.('[data-conversation-id]')?.getAttribute?.('data-conversation-id');
    if (scopeAttr && UUID_RE.test(scopeAttr)) return scopeAttr.match(UUID_RE)[0];
    const pathMatch = `${location.pathname}${location.search}${location.hash}`.match(UUID_RE);
    if (pathMatch) return pathMatch[0];
    if (card && typeof getReactFiber === 'function') {
      let fiber = getReactFiber(card);
      for (let depth = 0; fiber && depth < 40; fiber = fiber.return, depth++) {
        const props = fiber.memoizedProps;
        if (!props || typeof props !== 'object') continue;
        const directId = props.conversationId || props.cascadeId;
        if (typeof directId === 'string' && UUID_RE.test(directId)) {
          return directId.match(UUID_RE)[0];
        }
        const provider = props.value?.cascadeContext?.state?.agentStateProvider;
        if (provider) {
          const snap = typeof provider.getState === 'function' ? provider.getState() : provider;
          const snapId = snap?.conversationId || snap?.cascadeId;
          if (typeof snapId === 'string' && UUID_RE.test(snapId)) {
            return snapId.match(UUID_RE)[0];
          }
        }
      }
    }
    return '';
  }

  const EMPTY_CONV_TELEMETRY = Object.freeze({
    conversationId: '',
    title: '新会话',
    modelName: '',
    context: Object.freeze({
      usedTokens: 0,
      maxTokens: 512_000,
      percent: 0,
      categories: Object.freeze([]),
      estimated: true,
      compacted: false,
      preCompactPercent: null,
      compactionCount: 0,
      source: 'empty'
    }),
    speed: Object.freeze({
      latestTokPerSec: null,
      avgTokPerSec: null,
      latestTtftMs: null,
      cacheHitRate: 0,
      totalInputTokens: 0,
      totalCacheReadTokens: 0,
      totalOutputTokens: 0,
      totalThinkingTokens: 0,
      requestCount: 0,
      recentSpeeds: Object.freeze([])
    })
  });

  // ---------------------------------------------------------------------------
  // Figure 1: Composer Telemetry Capsules (Context Ring & tok/s)
  // ---------------------------------------------------------------------------
  function buildContextSvg(percent) {
    const r = 5.5;
    const c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(100, Number(percent) || 0));
    const offset = c * (1 - pct / 100);
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '15', height: '15', class: 'aglg-ring-svg', 'aria-hidden': 'true' },
      svgEl('circle', { cx: '8', cy: '8', r: String(r), fill: 'none', stroke: 'rgba(128,128,128,0.28)', 'stroke-width': '2.4', class: 'aglg-ring-track' }),
      svgEl('circle', {
        cx: '8',
        cy: '8',
        r: String(r),
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.4',
        'stroke-linecap': 'round',
        class: 'aglg-ring-fill',
        'stroke-dasharray': c.toFixed(2),
        'stroke-dashoffset': offset.toFixed(2)
      })
    );
  }

  function buildSpeedSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '15', height: '15', class: 'aglg-speed-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M3.2 11.5a5.5 5.5 0 1 1 9.6 0' }),
      svgEl('path', { d: 'M8 8.5l2.6-2.8' }),
      svgEl('circle', { cx: '8', cy: '9.2', r: '0.9', fill: 'currentColor', stroke: 'none' })
    );
  }

  function buildQuotaGaugeSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 24 24', width: '15', height: '15', class: 'aglg-quota-icon', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M20.08 10.87A8.5 8.5 0 0 1 18.02 19.5H5.98a8.5 8.5 0 0 1 8.93-13.99' }),
      svgEl('path', { d: 'M10.55 13.35a1.8 1.8 0 1 0 2.55 2.55l3.35-5.35a0.35 0.35 0 0 0-.48-.48l-5.42 3.28z', fill: 'currentColor', stroke: 'none' })
    );
  }

  function buildQuotaRingSvg(percent, tone) {
    const r = 5.8;
    const c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(100, Number(percent) || 0));
    const offset = c * (1 - pct / 100);
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '16', height: '16', class: 'aglg-quota-ring-svg', 'data-tone': tone || 'ok', 'aria-hidden': 'true' },
      svgEl('circle', { cx: '8', cy: '8', r: String(r), fill: 'none', stroke: 'rgba(128,128,128,0.22)', 'stroke-width': '2.3', class: 'aglg-ring-track' }),
      svgEl('circle', {
        cx: '8',
        cy: '8',
        r: String(r),
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.3',
        'stroke-linecap': 'round',
        class: 'aglg-ring-fill',
        'stroke-dasharray': c.toFixed(2),
        'stroke-dashoffset': offset.toFixed(2)
      })
    );
  }

  function formatQuotaGroupName(rawName) {
    const clean = String(rawName || '').trim() || '模型额度';
    if (state.settings.localizeHostUi) {
      if (/^Gemini Models$/i.test(clean)) return 'Gemini 模型';
      if (/^Claude (?:and|&) GPT Models$/i.test(clean)) return 'Claude 和 GPT 模型';
      if (/^Argon Models$/i.test(clean)) return 'Argon 模型';
    }
    return clean;
  }

  function formatQuotaPercent(pctNum) {
    if (pctNum == null || !Number.isFinite(pctNum)) return null;
    if (pctNum >= 99.95) return '100%';
    const rounded1 = Math.round(pctNum * 10) / 10;
    return Number.isInteger(rounded1) ? `${rounded1}%` : `${rounded1.toFixed(1)}%`;
  }

  function pickActiveFiveHourQuota(groupEl, convId) {
    const groups = state.liveQuota?.groups;
    if (!Array.isArray(groups) || !groups.length) return null;
    const triggerEl = groupEl?.closest?.('.surface-composer-card')?.querySelector?.('[data-testid="model-selector-trigger"]');
    const origTriggerText = triggerEl ? getI18nOriginalText(triggerEl) : '';
    const modelText = String(origTriggerText || triggerEl?.textContent || (convId ? state.convCache.get(convId)?.modelName : '') || '');
    let matched = null;
    if (/claude|opus|sonnet|haiku|gpt/i.test(modelText)) {
      matched = groups.find(g => /claude|gpt/i.test(g.displayName));
    } else if (/argon/i.test(modelText)) {
      matched = groups.find(g => /argon/i.test(g.displayName));
    } else {
      matched = groups.find(g => /gemini/i.test(g.displayName));
    }
    const targetGroup = matched || groups[0];
    if (!targetGroup || !Array.isArray(targetGroup.buckets) || !targetGroup.buckets.length) return null;
    const bucket = targetGroup.buckets.find(b => b.window === '5h') || targetGroup.buckets[0];
    const pct = bucket?.remainingFraction == null ? null : Math.round(bucket.remainingFraction * 100);
    return { group: targetGroup, bucket, pct };
  }

  function createQuotaButton(group) {
    const quotaBtn = el('button', {
      type: 'button',
      className: 'aglg-pill aglg-pill-quota',
      'data-aglg-pill': 'quota',
      'aria-expanded': 'false',
      'aria-label': '查看用量',
      title: '查看用量',
      onClick: e => {
        e.stopPropagation();
        openPopover('quota', quotaBtn, group.dataset.convId || '');
      }
    }, buildQuotaGaugeSvg(), el('span', { className: 'aglg-pill-text' }, '--%'));
    return quotaBtn;
  }

  function dismissAnimatedEl(node, { immediate = false, durationMs = 160, onDone = null } = {}) {
    if (!node) {
      onDone?.();
      return;
    }
    if (immediate || state.disposed || isReducedMotion() || !node.isConnected) {
      node.remove();
      onDone?.();
      return;
    }
    if (node.dataset.aglgClosing === '1') return;
    node.dataset.aglgClosing = '1';
    node.style.pointerEvents = 'none';
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      node.removeEventListener('animationend', onAnimEnd);
      node.remove();
      onDone?.();
    };
    const onAnimEnd = ev => {
      if (ev.target === node || ev.target?.parentElement === node) {
        finish();
      }
    };
    const timer = setTimeout(finish, durationMs + 70);
    node.addEventListener('animationend', onAnimEnd);
  }

  function closePopover(immediate = false) {
    if (!state.activePopover) return;
    const pop = state.activePopover;
    state.activePopover = null;
    if (state.activeDropdown?.triggerEl && pop.el?.contains?.(state.activeDropdown.triggerEl)) {
      closeDropdown(immediate);
    }
    pop.anchorEl?.setAttribute?.('aria-expanded', 'false');
    dismissAnimatedEl(pop.el, { immediate, durationMs: 140 });
  }

  function closeDropdown(immediate = false) {
    if (!state.activeDropdown) return;
    const dd = state.activeDropdown;
    state.activeDropdown = null;
    dd.triggerEl?.setAttribute?.('aria-expanded', 'false');
    dd.onClose?.();
    dismissAnimatedEl(dd.menuEl, { immediate, durationMs: 130 });
  }

  function createGlassSelect({ value, options = [], ariaLabel = '', minMenuWidth = 156, onChange, onPreview, onPreviewEnd } = {}) {
    let currentValue = value;
    const initialOpt = options.find(o => o.value === currentValue) || options[0];
    const valueEl = el('span', { className: 'aglg-select-value' }, initialOpt?.label || '');
    const chevronEl = svgEl(
      'svg',
      { viewBox: '0 0 12 12', width: '12', height: '12', class: 'aglg-select-chevron', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M3 4.5L6 7.5L9 4.5' })
    );

    const triggerEl = el('button', {
      type: 'button',
      className: 'aglg-select-trigger',
      role: 'combobox',
      'aria-haspopup': 'listbox',
      'aria-expanded': 'false',
      'aria-label': ariaLabel || undefined,
      onClick: e => {
        e.stopPropagation();
        if (state.activeDropdown?.triggerEl === triggerEl) {
          closeDropdown();
          return;
        }
        closePopover();
        closeDropdown();

        const menuEl = el('div', {
          className: 'aglg-dropdown-menu',
          role: 'listbox',
          'data-aglg-root': 'dropdown',
          'aria-label': ariaLabel || undefined,
          onMouseleave: () => onPreviewEnd?.()
        }, ...options.map(opt => {
          const isSelected = opt.value === currentValue;
          return el('button', {
            type: 'button',
            className: 'aglg-dropdown-item',
            role: 'option',
            'aria-selected': isSelected ? 'true' : 'false',
            onMouseenter: () => onPreview?.(opt.value),
            onClick: ev => {
              ev.stopPropagation();
              currentValue = opt.value;
              valueEl.textContent = opt.label;
              closeDropdown();
              onChange?.(opt.value);
            }
          },
            el('span', { className: 'aglg-dropdown-label' }, opt.label),
            isSelected
              ? svgEl(
                  'svg',
                  { viewBox: '0 0 12 12', width: '12', height: '12', class: 'aglg-dropdown-check', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
                  svgEl('path', { d: 'M2.5 6.2L5 8.7L9.5 3.5' })
                )
              : null
          );
        }));

        const rect = triggerEl.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const minW = Math.max(Math.round(rect.width), minMenuWidth);
        menuEl.style.minWidth = `${minW}px`;
        menuEl.style.left = `${Math.max(12, Math.min(vw - minW - 12, Math.round(rect.left)))}px`;
        menuEl.style.top = `${Math.round(rect.bottom + 6)}px`;
        document.body.append(menuEl);

        const menuW = menuEl.offsetWidth || minW;
        const menuH = menuEl.offsetHeight || 0;
        const left = Math.max(12, Math.min(vw - menuW - 12, rect.left));
        const spaceBelow = vh - rect.bottom - 12;
        const openAbove = spaceBelow < menuH && rect.top - 12 > spaceBelow;
        menuEl.style.left = `${Math.round(left)}px`;
        menuEl.dataset.aglgPlacement = openAbove ? 'top' : 'bottom';
        if (openAbove) {
          menuEl.style.removeProperty('top');
          menuEl.style.bottom = `${Math.round(vh - rect.top + 6)}px`;
        } else {
          menuEl.style.top = `${Math.round(rect.bottom + 6)}px`;
        }

        triggerEl.setAttribute('aria-expanded', 'true');
        state.activeDropdown = { triggerEl, menuEl, onClose: onPreviewEnd };
      }
    }, valueEl, chevronEl);

    triggerEl.__aglgSetValue = nextVal => {
      currentValue = nextVal;
      const opt = options.find(o => o.value === currentValue) || options[0];
      valueEl.textContent = opt?.label || '';
    };

    return triggerEl;
  }

  function positionPopover(popEl, anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    const popW = Math.min(320, window.innerWidth - 24);
    const left = Math.round(Math.max(12, Math.min(window.innerWidth - popW - 12, rect.left)));
    const bottom = Math.round(Math.max(12, window.innerHeight - rect.top + 8));
    popEl.style.left = `${left}px`;
    popEl.style.bottom = `${bottom}px`;
    return { left, bottom };
  }

  const CAPSULE_POPOVER_KINDS = new Set(['context', 'speed', 'quota']);

  function openPopover(kind, anchorEl, convId) {
    const prevPop = state.activePopover;
    if (prevPop && prevPop.kind === kind && prevPop.anchorEl === anchorEl) {
      closePopover();
      return;
    }

    const popLabel = kind === 'context'
      ? '上下文窗口明细'
      : (kind === 'quota' ? '用量' : '生成速度与缓存统计');

    // Seamless GPU slide-reuse when switching directly between the 3 sibling capsule pills
    if (
      prevPop
      && prevPop.el?.isConnected
      && prevPop.el.dataset.aglgClosing !== '1'
      && CAPSULE_POPOVER_KINDS.has(prevPop.kind)
      && CAPSULE_POPOVER_KINDS.has(kind)
    ) {
      closeDropdown();
      prevPop.anchorEl?.setAttribute?.('aria-expanded', 'false');
      anchorEl.setAttribute('aria-expanded', 'true');
      const popEl = prevPop.el;
      const oldLeft = parseFloat(popEl.style.left) || 0;
      const oldBottom = parseFloat(popEl.style.bottom) || 0;
      popEl.setAttribute('aria-label', popLabel);
      renderPopoverContent(popEl, kind, convId);
      const nextPos = positionPopover(popEl, anchorEl);
      state.activePopover = { kind, anchorEl, convId, el: popEl };
      const dx = oldLeft - nextPos.left;
      const dy = nextPos.bottom - oldBottom;
      if (!isReducedMotion() && typeof popEl.animate === 'function' && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
        popEl.animate([
          { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' }
        ], {
          duration: 190,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)'
        });
      }
      if (kind === 'quota') {
        if (typeof syncLiveQuotaFromStore === 'function') {
          syncLiveQuotaFromStore({ silent: true });
        }
      } else {
        void refreshActiveTelemetry();
      }
      return;
    }

    closePopover();
    closeDropdown();
    anchorEl.setAttribute('aria-expanded', 'true');

    const popEl = el('div', { className: 'aglg-popover', role: 'dialog', 'aria-label': popLabel });
    renderPopoverContent(popEl, kind, convId);
    positionPopover(popEl, anchorEl);
    document.body.append(popEl);
    state.activePopover = { kind, anchorEl, convId, el: popEl };
    if (kind === 'quota') {
      if (typeof syncLiveQuotaFromStore === 'function') {
        syncLiveQuotaFromStore({ silent: true });
      }
    } else {
      void refreshActiveTelemetry();
    }
  }

  function renderQuotaPopoverContent(popEl) {
    const q = state.liveQuota;
    const now = Date.now();

    const handleRefreshClick = ev => {
      ev.stopPropagation();
      if (typeof syncLiveQuotaFromStore === 'function') {
        syncLiveQuotaFromStore({ silent: false, notifyUnchanged: true });
      }
    };

    popEl.append(
      el('div', { className: 'aglg-pop-head' },
        el('span', { className: 'aglg-pop-title' }, '用量'),
        el('button', {
          type: 'button',
          className: 'aglg-pop-refresh',
          title: '从宿主缓存同步额度（零额外请求）',
          'aria-label': '同步用量',
          onClick: handleRefreshClick
        }, buildRefreshSvg(false))
      )
    );

    if (!q.groups.length) {
      popEl.append(
        el('div', { className: 'aglg-pop-row' },
          el('span', { className: 'aglg-muted', style: { fontSize: '12px' } }, '等待宿主同步官方额度，打开原生设置或用量页后将自动同步'),
          el('button', {
            type: 'button',
            className: 'aglg-btn',
            style: { minHeight: '26px', padding: '0 10px', fontSize: '12px', flexShrink: '0' },
            onClick: handleRefreshClick
          }, '重新检查')
        )
      );
      if (q.notice) {
        popEl.append(el('div', { className: 'aglg-muted', style: { marginTop: '6px' } }, q.notice));
      }
      return;
    }

    for (const g of q.groups) {
      const orderedBuckets = [
        ...g.buckets.filter(b => b.window === 'weekly'),
        ...g.buckets.filter(b => b.window === '5h')
      ];
      popEl.append(
        el('div', { className: 'aglg-quota-pop-group' },
          el('div', { className: 'aglg-quota-pop-group-title' }, formatQuotaGroupName(g.displayName)),
          ...orderedBuckets.map(bucket => {
            const frac = bucket.remainingFraction;
            const pctNum = frac == null ? null : frac * 100;
            const tone = pctNum == null ? 'ok' : pctNum < 10 ? 'err' : pctNum < 25 ? 'warn' : 'ok';
            const isWeekly = bucket.window === 'weekly';
            const fmtPct = formatQuotaPercent(pctNum);
            const pctText = fmtPct == null ? '-' : `剩余 ${fmtPct}`;
            return el('div', { className: 'aglg-quota-pop-row' },
              el('div', { className: 'aglg-quota-pop-left' },
                el('div', { className: 'aglg-quota-pop-name' }, isWeekly ? '周限额' : '5 小时限额'),
                bucket.resetTimeMs
                  ? el('div', { className: 'aglg-quota-pop-reset', title: fmtDateFull(bucket.resetTimeMs) }, fmtResetRelative(bucket.resetTimeMs, now))
                  : null
              ),
              el('div', { className: 'aglg-quota-pop-right' },
                el('span', { className: 'aglg-quota-pop-pct' }, pctText),
                buildQuotaRingSvg(pctNum ?? 0, tone)
              )
            );
          })
        )
      );
    }

    if (q.notice) {
      popEl.append(el('div', { className: 'aglg-muted', style: { marginTop: '6px' } }, q.notice));
    } else if (q.fetchedAt) {
      const postSync = typeof getPostSyncLocalUsage === 'function'
        ? getPostSyncLocalUsage(q.fetchedAt)
        : { count: 0, usd: 0 };
      const deltaText = postSync.count > 0 ? ` · 同步后本机 +${postSync.count} 次` : '';
      const prefix = q.source === 'cache' ? '缓存快照' : '宿主同步于';
      popEl.append(el('div', { className: 'aglg-muted', style: { marginTop: '6px' } }, `${prefix} ${fmtTime(q.fetchedAt)}${deltaText}`));
    }
  }

  function buildCompactSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '12', height: '12', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M8 2v4m0 0L5.8 3.8M8 6l2.2-2.2' }),
      svgEl('path', { d: 'M8 14v-4m0 0-2.2 2.2M8 10l2.2 2.2' }),
      svgEl('path', { d: 'M2.5 8h11' })
    );
  }

  function buildCompactSpinnerSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 16 16', width: '12', height: '12', className: 'aglg-spin', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M8 2a6 6 0 1 0 6 6' })
    );
  }

  function buildCompactCheckSvg() {
    return svgEl(
      'svg',
      { viewBox: '0 0 12 12', width: '12', height: '12', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M2.5 6.2L5 8.7L9.5 3.5' })
    );
  }

  const compactPollTimers = new Map();

  function stopCompactPoll(key) {
    const timer = compactPollTimers.get(key);
    if (timer) {
      clearInterval(timer);
      compactPollTimers.delete(key);
    }
  }

  function stopAllCompactPolls() {
    for (const key of Array.from(compactPollTimers.keys())) {
      stopCompactPoll(key);
    }
  }

  function findLexicalCommand(ed, typeName) {
    if (!ed?._commands) return null;
    for (const cmd of ed._commands.keys()) {
      if (cmd?.type === typeName || String(cmd) === typeName) return cmd;
    }
    return null;
  }

  function insertTextInEditable(inputEl, text) {
    if (!inputEl) return false;
    const str = String(text ?? '');
    if (inputEl.tagName === 'TEXTAREA' || inputEl.tagName === 'INPUT') {
      inputEl.focus({ preventScroll: true });
      try {
        if (typeof inputEl.setRangeText === 'function') {
          const start = inputEl.selectionStart ?? inputEl.value.length;
          const end = inputEl.selectionEnd ?? start;
          inputEl.setRangeText(str, start, end, 'end');
          inputEl.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        }
      } catch {}
      const proto = inputEl.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(inputEl, `${inputEl.value || ''}${str}`);
      else inputEl.value = `${inputEl.value || ''}${str}`;
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    if (inputEl.isContentEditable) {
      inputEl.focus({ preventScroll: true });
      const ed = inputEl.__lexicalEditor;
      if (ed && typeof ed.dispatchCommand === 'function') {
        const ctiCmd = findLexicalCommand(ed, 'CONTROLLED_TEXT_INSERTION_COMMAND');
        if (ctiCmd && ed.dispatchCommand(ctiCmd, str)) {
          return true;
        }
      }
      try {
        if (document.execCommand('insertText', false, str)) return true;
      } catch {}
      inputEl.dispatchEvent(new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: str
      }));
      return true;
    }
    return false;
  }

  function clearEditableInput(inputEl) {
    if (!inputEl) return false;
    if (inputEl.tagName === 'TEXTAREA' || inputEl.tagName === 'INPUT') {
      const proto = inputEl.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(inputEl, '');
      else inputEl.value = '';
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    if (inputEl.isContentEditable) {
      inputEl.focus({ preventScroll: true });
      const ed = inputEl.__lexicalEditor;
      const isEmptyNow = () => (
        !(inputEl.textContent || '').replace(/[\u200B\u200C\u200D\uFEFF\n\s]/g, '')
        && !inputEl.querySelector?.('bdi, img, button, [data-lexical-decorator="true"]')
      );
      if (ed && typeof ed.update === 'function') {
        try {
          ed.update(() => {
            const stateObj = typeof ed.getEditorState === 'function' ? ed.getEditorState() : ed._editorState;
            const rootNode = stateObj?._nodeMap?.get?.('root');
            const root = typeof rootNode?.getWritable === 'function' ? rootNode.getWritable() : null;
            if (root && typeof root.clear === 'function') {
              root.setDirection?.(null);
              root.clear();
              const ParagraphCls = ed._nodes?.get?.('paragraph')?.klass;
              if (typeof ParagraphCls === 'function') {
                const p = new ParagraphCls();
                root.append(p);
                p.select?.();
              }
            }
          }, { discrete: true });
        } catch {}
        if (isEmptyNow()) return true;
      }
      if (ed && typeof ed.dispatchCommand === 'function') {
        const selectAllCmd = findLexicalCommand(ed, 'SELECT_ALL_COMMAND');
        const removeTextCmd = findLexicalCommand(ed, 'REMOVE_TEXT_COMMAND');
        const deleteCharCmd = findLexicalCommand(ed, 'DELETE_CHARACTER_COMMAND');
        try {
          const sel = window.getSelection?.();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(inputEl);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        } catch {}
        if (selectAllCmd) ed.dispatchCommand(selectAllCmd, new KeyboardEvent('keydown', { key: 'a', metaKey: true }));
        if (removeTextCmd) ed.dispatchCommand(removeTextCmd, null);
        if (!isEmptyNow() && deleteCharCmd) ed.dispatchCommand(deleteCharCmd, false);
        if (isEmptyNow()) return true;
      }
      try {
        document.execCommand('selectAll', false, null);
        if (document.execCommand('delete', false, null) && isEmptyNow()) return true;
      } catch {}
      return isEmptyNow();
    }
    return false;
  }

  function setComposerInputText(inputEl, text) {
    clearEditableInput(inputEl);
    return insertTextInEditable(inputEl, text);
  }

  function readEditableText(inputEl) {
    if (!inputEl) return '';
    if (inputEl.tagName === 'TEXTAREA' || inputEl.tagName === 'INPUT' || inputEl.value !== undefined) {
      return String(inputEl.value ?? '');
    }
    return String(inputEl.textContent || '').replace(/[\u200B\u200C\u200D\uFEFF]/g, '');
  }

  function hasCompactSlashPill(inputEl) {
    if (!inputEl) return false;
    const ed = inputEl.__lexicalEditor;
    if (ed && typeof ed.getEditorState === 'function') {
      try {
        const json = ed.getEditorState().toJSON();
        const walk = node => {
          if (!node || typeof node !== 'object') return false;
          if (node.type === 'contextScopeItemMention' || node.type === 'beautifulMention') {
            const val = String(node.value || '').toLowerCase();
            const rawData = String(node.data?.data || '').toLowerCase();
            if (val === 'compact' || rawData.includes('"compact"')) return true;
          }
          if (Array.isArray(node.children)) {
            for (const ch of node.children) {
              if (walk(ch)) return true;
            }
          }
          return false;
        };
        if (walk(json?.root)) return true;
      } catch {}
    }
    for (const m of inputEl.querySelectorAll?.('[data-beautiful-mention], [data-lexical-beautiful-mention]') || []) {
      const t = (m.textContent || '').trim().toLowerCase();
      if (t === '/compact' || t === 'compact') return true;
    }
    return false;
  }

  function readCompactSlashInfo(card) {
    const fallback = { name: 'compact', type: 1, icon: 'collapse_all' };
    if (!card || typeof getReactFiber !== 'function') return fallback;
    let f = getReactFiber(card);
    for (let i = 0; i < 16 && f; i++, f = f.return) {
      const items = f.memoizedProps?.slashCommandItems;
      if (Array.isArray(items)) {
        const hit = items.find(x => x?.info?.name === 'compact' || x?.title === 'compact');
        if (hit?.info) {
          return {
            name: hit.info.name || 'compact',
            type: hit.info.type ?? 1,
            icon: hit.info.icon || 'collapse_all'
          };
        }
        break;
      }
    }
    return fallback;
  }

  function insertCompactSlashPillDirectly(card, inputEl) {
    const ed = inputEl?.__lexicalEditor;
    if (!ed || typeof ed.update !== 'function') return false;
    const ParagraphCls = ed._nodes?.get?.('paragraph')?.klass;
    const MentionCls = ed._nodes?.get?.('beautifulMention')?.klass;
    const ContextMentionCls = ed._nodes?.get?.('contextScopeItemMention')?.klass;
    if (!ParagraphCls || (!MentionCls && !ContextMentionCls)) return false;

    const protoJson = JSON.stringify({
      slashCommand: {
        info: readCompactSlashInfo(card),
        argumentValues: {}
      }
    });
    const mentionData = { mentionText: 'compact', data: protoJson };

    let injected = false;
    try {
      ed.update(() => {
        const root = ed.getEditorState()?._nodeMap?.get?.('root')?.getWritable?.();
        if (!root) return;
        root.clear();
        const p = new ParagraphCls();
        const mentionNode = ContextMentionCls
          ? new ContextMentionCls(mentionData)
          : (typeof MentionCls?.importJSON === 'function'
            ? MentionCls.importJSON({ type: 'beautifulMention', version: 1, trigger: '/', value: 'compact', data: mentionData })
            : new MentionCls('/', 'compact', mentionData));
        if (typeof p.append === 'function' && mentionNode) {
          p.append(mentionNode);
          root.append(p);
          injected = true;
        }
      }, { discrete: true });
    } catch {
      injected = false;
    }
    return injected && hasCompactSlashPill(inputEl);
  }

  function findCompactSlashOption() {
    const opts = document.querySelectorAll('[id^="typeahead-item-"], [role="listbox"] [role="option"]');
    for (const opt of opts) {
      if (opt.closest?.('[data-aglg-root]')) continue;
      const r = opt.getBoundingClientRect?.();
      if (!r || r.width <= 0 || r.height <= 0) continue;
      const cur = (opt.textContent || '').replace(/\s+/g, ' ').trim();
      const orig = getI18nOriginalText(opt).replace(/\s+/g, ' ').trim();
      if (
        /^\s*\/?compact\b/i.test(cur)
        || /^\s*\/?compact\b/i.test(orig)
        || /Compact the conversation/i.test(cur)
        || /Compact the conversation/i.test(orig)
      ) {
        return opt;
      }
    }
    return null;
  }

  function selectCompactSlashOption(optEl, inputEl) {
    if (!optEl) return false;
    if (typeof getReactFiber === 'function') {
      const targets = [optEl, ...Array.from(optEl.children || [])];
      for (const elNode of targets) {
        const fiber = getReactFiber(elNode);
        for (let f = fiber, d = 0; f && d < 6; f = f.return, d++) {
          const selectAndClose = f.memoizedProps?.selectAndClose;
          if (typeof selectAndClose === 'function') {
            selectAndClose();
            return true;
          }
        }
      }
    }
    const clickTarget = optEl.querySelector('button, [role="button"]') || optEl.firstElementChild || optEl;
    clickTarget.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    clickTarget.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    if (!hasCompactSlashPill(inputEl)) {
      dispatchEnterOnInput(inputEl);
    }
    return true;
  }

  function waitNextFrame() {
    return new Promise(resolve => requestAnimationFrame(() => resolve()));
  }

  async function waitUntilCondition(predicate, timeoutMs = 900, stepMs = 45) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() <= deadline) {
      if (state.disposed) return null;
      const res = predicate();
      if (res) return res;
      await new Promise(resolve => setTimeout(resolve, stepMs));
    }
    return predicate() || null;
  }

  function dispatchEnterOnInput(inputEl) {
    if (!inputEl) return;
    inputEl.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true
    }));
  }

  async function triggerContextCompact(anchorEl, convId) {
    if (!convId) {
      showToast('当前为新会话，暂无可压缩上下文', true);
      return;
    }
    const key = convId;
    const existing = state.compactJobs.get(key);
    if (existing?.status === 'running') return;

    const cachedData = state.convCache.get(key);
    const prevCount = Number(cachedData?.context?.compactionCount) || 0;

    const providers = typeof findHostProviders === 'function' ? findHostProviders() : [];
    const svc = providers.find(v => typeof v?.forkConversation === 'function') || null;
    const nativeCompactFn = typeof svc?.compactConversation === 'function'
      ? svc.compactConversation.bind(svc)
      : (typeof svc?.compact === 'function' ? svc.compact.bind(svc) : null);

    let invokedNative = false;
    if (nativeCompactFn) {
      try {
        await nativeCompactFn(convId ? { conversationId: convId } : {});
        invokedNative = true;
      } catch {
        invokedNative = false;
      }
    }

    if (!invokedNative) {
      if (readLiveExecutionStatus(convId)?.running) {
        showToast('当前会话正在回复中，请稍后再压缩', true);
        return;
      }
      const card = anchorEl?.closest?.('.surface-composer-card') || document.querySelector('.surface-composer-card');
      const input = card?.querySelector?.('div[aria-label="Message input"][contenteditable="true"], div[data-agy-original-aria-label="Message input"][contenteditable="true"], .surface-composer textarea');
      if (!card || !input) {
        showToast('未找到当前会话输入框', true);
        return;
      }
      const currentText = readEditableText(input).trim();
      const draftBinding = typeof resolveComposerDraftBinding === 'function'
        ? resolveComposerDraftBinding(card)
        : null;
      const hasOnlyCompactCmd = (hasCompactSlashPill(input) || currentText === '/compact')
        && (!draftBinding || draftBinding.getMedia().length === 0)
        && (!currentText || currentText === '/compact' || currentText === 'compact');
      const hasUnsentUserContent = !hasOnlyCompactCmd && (
        (draftBinding && typeof hasComposerContent === 'function' && hasComposerContent(draftBinding))
        || Boolean(currentText)
      );

      let savedDraft = null;
      let savedFallbackText = '';
      if (hasUnsentUserContent) {
        if (draftBinding && typeof captureDraftSnapshot === 'function') {
          savedDraft = captureDraftSnapshot(draftBinding);
          if (typeof clearComposerState === 'function') {
            clearComposerState(draftBinding);
          }
          if (savedDraft.media.length > 0) {
            await waitNextFrame();
            await waitNextFrame();
            if (state.disposed) return;
          }
        } else {
          savedFallbackText = currentText;
        }
      }

      try {
        if (!hasCompactSlashPill(input)) {
          const injected = insertCompactSlashPillDirectly(card, input);
          if (!injected) {
            if (!clearEditableInput(input)) {
              showToast('无法清空当前输入框', true);
              return;
            }
            await waitNextFrame();
            if (state.disposed) return;
            document.documentElement.dataset.aglgSuppressSlashMenu = '1';
            try {
              if (!insertTextInEditable(input, '/compact')) {
                showToast('无法写入 /compact 指令', true);
                return;
              }
              const optEl = await waitUntilCondition(() => hasCompactSlashPill(input) || findCompactSlashOption(), 900, 40);
              if (state.disposed) return;
              if (optEl && optEl !== true) {
                selectCompactSlashOption(optEl, input);
              }
              await waitUntilCondition(() => hasCompactSlashPill(input), 600, 40);
              if (state.disposed) return;
            } finally {
              delete document.documentElement.dataset.aglgSuppressSlashMenu;
            }
          }
        }

        if (!hasCompactSlashPill(input)) {
          clearEditableInput(input);
          showToast('未检测到原生 /compact 斜杠菜单，请在输入框输入 /compact 后从菜单点选', true);
          return;
        }

        await waitNextFrame();
        if (state.disposed) return;

        const submitInfo = typeof resolveComposerSubmitHandle === 'function'
          ? resolveComposerSubmitHandle(card)
          : null;
        if (submitInfo && !submitInfo.sendBlock && typeof submitInfo.submit === 'function') {
          try {
            submitInfo.submit(submitInfo.editor, undefined);
          } catch {
            const sendBtn = card.querySelector('[data-testid="send-button"]:not(:disabled), .agy-send-button:not(:disabled), button[type="submit"]:not(:disabled)');
            if (sendBtn) sendBtn.click();
            else dispatchEnterOnInput(input);
          }
        } else {
          const sendBtn = card.querySelector('[data-testid="send-button"]:not(:disabled), .agy-send-button:not(:disabled), button[type="submit"]:not(:disabled)');
          if (sendBtn) {
            sendBtn.click();
          } else {
            dispatchEnterOnInput(input);
            await new Promise(resolve => setTimeout(resolve, 90));
            if (state.disposed) return;
            if (hasCompactSlashPill(input) || readEditableText(input).trim()) {
              const btnRetry = card.querySelector('[data-testid="send-button"]:not(:disabled), .agy-send-button:not(:disabled), button[type="submit"]:not(:disabled)');
              if (btnRetry) btnRetry.click();
              else dispatchEnterOnInput(input);
            }
          }
        }

        if (savedDraft || savedFallbackText) {
          await waitUntilCondition(() => !hasCompactSlashPill(input) && !readEditableText(input).trim(), 2000, 40);
          if (!state.disposed) await waitNextFrame();
        }
      } finally {
        if ((savedDraft || savedFallbackText) && !state.disposed) {
          const restoreCard = card?.isConnected
            ? card
            : (anchorEl?.closest?.('.surface-composer-card') || document.querySelector('.surface-composer-card'));
          if (restoreCard?.isConnected) {
            const restoreBinding = typeof resolveComposerDraftBinding === 'function'
              ? resolveComposerDraftBinding(restoreCard)
              : null;
            if (savedDraft && restoreBinding && typeof applyDraftSnapshot === 'function') {
              applyDraftSnapshot(restoreBinding, savedDraft);
            } else if (savedFallbackText) {
              const restoreInput = restoreCard.querySelector?.('div[aria-label="Message input"][contenteditable="true"], div[data-agy-original-aria-label="Message input"][contenteditable="true"], .surface-composer textarea');
              if (restoreInput) setComposerInputText(restoreInput, savedFallbackText);
            }
          }
        }
      }
    }

    state.compactJobs.set(key, {
      status: 'running',
      startedAt: Date.now(),
      prevCount
    });
    if (state.activePopover?.kind === 'context' && state.activePopover.el?.isConnected) {
      renderPopoverContent(state.activePopover.el, 'context', state.activePopover.convId);
    }

    stopCompactPoll(key);
    const timer = setInterval(() => {
      if (state.disposed) {
        stopCompactPoll(key);
        return;
      }
      const job = state.compactJobs.get(key);
      if (!job || job.status !== 'running') {
        stopCompactPoll(key);
        return;
      }
      if (Date.now() - job.startedAt > 30_000) {
        state.compactJobs.delete(key);
        stopCompactPoll(key);
        if (state.activePopover?.kind === 'context' && state.activePopover.el?.isConnected) {
          renderPopoverContent(state.activePopover.el, 'context', state.activePopover.convId);
        }
        return;
      }
      void refreshActiveTelemetry(true).then(() => {
        const latest = state.convCache.get(key);
        const latestCtx = latest?.context;
        if (!latestCtx) return;
        if (latestCtx.compacted || (Number(latestCtx.compactionCount) || 0) > job.prevCount) {
          job.status = 'done';
          job.finishedAt = Date.now();
          stopCompactPoll(key);
          if (state.activePopover?.kind === 'context' && state.activePopover.el?.isConnected) {
            renderPopoverContent(state.activePopover.el, 'context', state.activePopover.convId);
          }
          showToast('上下文压缩已完成');
        }
      });
    }, 900);
    compactPollTimers.set(key, timer);
  }

  function renderPopoverContent(popEl, kind, convId) {
    popEl.replaceChildren();
    if (kind === 'quota') {
      renderQuotaPopoverContent(popEl);
      return;
    }
    const isNewConv = !convId;
    const data = isNewConv ? EMPTY_CONV_TELEMETRY : state.convCache.get(convId);
    if (!data) {
      popEl.append(el('div', { className: 'aglg-muted' }, '正在读取本地会话遥测...'));
      return;
    }

    if (kind === 'context') {
      const ctx = data.context;
      const compactJob = isNewConv ? null : state.compactJobs.get(convId);
      const isCompacting = compactJob?.status === 'running';
      const isCompactDone = compactJob?.status === 'done' && (Date.now() - (compactJob.finishedAt || 0) < 12_000);
      if (compactJob?.status === 'done' && !isCompactDone) {
        state.compactJobs.delete(convId);
      }

      const pctText = ctx.compacted ? `≈${ctx.percent.toFixed(1)}%` : `${ctx.percent.toFixed(1)}%`;
      const tokensText = `${ctx.compacted ? '≈' : ''}${fmtTokens(ctx.usedTokens)} / ${fmtTokens(ctx.maxTokens)}`;

      const compactState = isCompacting ? 'running' : (isCompactDone ? 'done' : 'idle');
      const compactIcon = isCompacting
        ? buildCompactSpinnerSvg()
        : (isCompactDone ? buildCompactCheckSvg() : buildCompactSvg());
      const compactText = isCompacting ? '压缩中' : (isCompactDone ? '已压缩' : '压缩');
      const compactBtn = el('button', {
        type: 'button',
        className: 'aglg-ctx-compact-btn no-focus-ring',
        'data-state': compactState,
        disabled: isNewConv || isCompacting || isCompactDone || !(ctx.usedTokens > 0),
        title: (isNewConv || !(ctx.usedTokens > 0)) ? '暂无可压缩的上下文' : '一键压缩上下文 (/compact)',
        'aria-label': '一键压缩上下文',
        onClick: ev => {
          ev.stopPropagation();
          void triggerContextCompact(state.activePopover?.anchorEl, convId);
        }
      }, compactIcon, el('span', null, compactText));

      popEl.append(
        el('div', { className: 'aglg-pop-head' },
          el('span', { className: 'aglg-pop-title' }, '上下文窗口'),
          el('span', { className: 'aglg-pop-sub' }, `${pctText} · ${tokensText}`)
        ),
        el('div', { className: 'aglg-ctx-bar-row' },
          el('div', { className: 'aglg-ctx-bar' },
            el('span', { style: { transform: `scaleX(${Math.max(0, Math.min(1, ctx.percent / 100)).toFixed(4)})` } })
          ),
          compactBtn
        )
      );
      if (ctx.categories?.length) {
        for (const cat of ctx.categories) {
          popEl.append(
            el('div', { className: 'aglg-pop-row' },
              el('span', { className: 'aglg-pop-label' }, cat.label),
              el('span', { className: 'aglg-pop-val' }, fmtTokens(cat.tokens))
            )
          );
        }
      } else {
        popEl.append(el('div', { className: 'aglg-muted' }, isNewConv ? '新会话发送首条消息后显示上下文明细' : '当前会话暂无分段上下文详情'));
      }
      if (ctx.compactionCount > 0) {
        popEl.append(
          el('div', { className: 'aglg-pop-row' },
            el('span', { className: 'aglg-pop-label' }, '历史压缩'),
            el('span', { className: 'aglg-pop-val' }, `${ctx.compactionCount} 次`)
          )
        );
      }
      if (ctx.compacted) {
        const preHint = ctx.preCompactPercent != null ? `（原 ${ctx.preCompactPercent}% → 约 ${ctx.percent}%）` : '';
        popEl.append(
          el('div', { className: 'aglg-muted', style: { marginTop: '6px' } }, `刚完成上下文压缩${preHint}，下次发消息后更新为精确值`)
        );
      }
      return;
    }

    const sp = data.speed;
    popEl.append(
      el('div', { className: 'aglg-pop-head' },
        el('span', { className: 'aglg-pop-title' }, '生成速度与缓存'),
        el('span', { className: 'aglg-pop-sub' }, sp.latestTokPerSec ? `${sp.latestTokPerSec} tok/s` : '暂无速率')
      ),
      el('div', { className: 'aglg-pop-row' },
        el('span', { className: 'aglg-pop-label' }, '平均输出速度'),
        el('span', { className: 'aglg-pop-val' }, sp.avgTokPerSec ? `${sp.avgTokPerSec} tok/s` : '-')
      ),
      el('div', { className: 'aglg-pop-row' },
        el('span', { className: 'aglg-pop-label' }, '首字延迟 (TTFT)'),
        el('span', { className: 'aglg-pop-val' }, sp.latestTtftMs ? `${sp.latestTtftMs} ms` : '-')
      ),
      el('div', { className: 'aglg-pop-row' },
        el('span', { className: 'aglg-pop-label' }, '缓存命中率'),
        el('span', { className: 'aglg-pop-val' }, `${sp.cacheHitRate}%`)
      ),
      el('div', { className: 'aglg-pop-row' },
        el('span', { className: 'aglg-pop-label' }, '累计输入 / 缓存 / 输出'),
        el('span', { className: 'aglg-pop-val' }, `${fmtTokens(sp.totalInputTokens)} / ${fmtTokens(sp.totalCacheReadTokens)} / ${fmtTokens(sp.totalOutputTokens)}`)
      ),
      sp.totalThinkingTokens > 0
        ? el('div', { className: 'aglg-pop-row' },
            el('span', { className: 'aglg-pop-label' }, '其中思维 Token'),
            el('span', { className: 'aglg-pop-val' }, fmtTokens(sp.totalThinkingTokens))
          )
        : null
    );

    if (sp.recentSpeeds?.length > 1) {
      const maxSp = Math.max(...sp.recentSpeeds.map(x => x.speed), 1);
      popEl.append(
        el('div', { className: 'aglg-sparkline', title: '近期请求输出速率趋势' },
          ...sp.recentSpeeds.map(item =>
            el('span', {
              style: { height: `${Math.max(15, Math.round((item.speed / maxSp) * 100))}%` },
              title: `${item.speed} tok/s (${item.modelName || '模型'})`
            })
          )
        )
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Slot-Machine Rolling Digits for Telemetry Capsules
  // ---------------------------------------------------------------------------
  const SLOT_NUMBER_RE = /^([^\d]*)(\d+(?:\.\d+)?)(.*)$/;

  function setReelTransform(track, idx, transitionCss) {
    track.style.transition = transitionCss || 'none';
    track.style.transform = `translate3d(0, calc(-${idx} * var(--aglg-slot-h)), 0)`;
  }

  function createDigitReel(initialDigit) {
    const cells = [];
    for (let loop = 0; loop < 3; loop++) {
      for (let d = 0; d <= 9; d++) {
        cells.push(el('span', { className: 'aglg-slot-cell' }, String(d)));
      }
    }
    const track = el('span', { className: 'aglg-slot-track' }, ...cells);
    const startIdx = 10 + initialDigit;
    setReelTransform(track, startIdx, 'none');
    const digitEl = el('span', { className: 'aglg-slot-digit', 'aria-hidden': 'true' }, track);
    return {
      el: digitEl,
      track,
      digit: initialDigit,
      idx: startIdx,
      timer: null
    };
  }

  function rollDigitReel(reel, nextDigit, dir, delayMs, shouldAnimate) {
    if (reel.timer) {
      clearTimeout(reel.timer);
      reel.timer = null;
    }
    const restIdx = 10 + nextDigit;
    if (!shouldAnimate || isReducedMotion()) {
      reel.digit = nextDigit;
      reel.idx = restIdx;
      setReelTransform(reel.track, restIdx, 'none');
      return;
    }

    const baseIdx = 10 + reel.digit;
    if (reel.idx !== baseIdx) {
      reel.idx = baseIdx;
      setReelTransform(reel.track, baseIdx, 'none');
    }
    // Flush start position so the browser reliably interpolates from baseIdx to targetIdx
    void reel.track.offsetHeight;

    let targetIdx = baseIdx;
    if (dir >= 0) {
      if (nextDigit > reel.digit) targetIdx = 10 + nextDigit;
      else if (nextDigit < reel.digit) targetIdx = 20 + nextDigit;
    } else {
      if (nextDigit < reel.digit) targetIdx = 10 + nextDigit;
      else if (nextDigit > reel.digit) targetIdx = nextDigit;
    }

    const steps = Math.abs(targetIdx - baseIdx);
    if (steps === 0) {
      reel.digit = nextDigit;
      reel.idx = restIdx;
      setReelTransform(reel.track, restIdx, 'none');
      return;
    }

    const durMs = Math.min(620, 380 + steps * 26);
    reel.digit = nextDigit;
    reel.idx = targetIdx;
    setReelTransform(
      reel.track,
      targetIdx,
      `transform ${durMs}ms cubic-bezier(0.22, 1.08, 0.36, 1) ${delayMs}ms`
    );

    reel.timer = setTimeout(() => {
      reel.timer = null;
      if (!reel.track.isConnected) return;
      reel.idx = restIdx;
      setReelTransform(reel.track, restIdx, 'none');
    }, durMs + delayMs + 45);
  }

  function clearSlotReels(stateObj) {
    if (!stateObj?.reels) return;
    for (const reel of stateObj.reels.values()) {
      if (reel.timer) {
        clearTimeout(reel.timer);
        reel.timer = null;
      }
    }
  }

  function updateSlotLabel(labelEl, nextText, { animate = true } = {}) {
    if (!labelEl) return;
    const textStr = String(nextText ?? '');
    labelEl.setAttribute('aria-label', textStr);

    const prevState = labelEl.__aglgSlotState || null;
    const canAnimate = animate && Boolean(labelEl.__aglgSlotReady) && !isReducedMotion();
    const m = SLOT_NUMBER_RE.exec(textStr);

    if (!m) {
      clearSlotReels(prevState);
      labelEl.__aglgSlotState = null;
      labelEl.__aglgSlotReady = true;
      if (labelEl.textContent !== textStr || labelEl.firstElementChild) {
        labelEl.textContent = textStr;
      }
      return;
    }

    const prefix = m[1];
    const numStr = m[2];
    const suffix = m[3];
    const numericVal = Number(numStr);
    const dotIdx = numStr.indexOf('.');
    const intPart = dotIdx >= 0 ? numStr.slice(0, dotIdx) : numStr;
    const fracPart = dotIdx >= 0 ? numStr.slice(dotIdx + 1) : '';

    const tokens = [];
    if (prefix) tokens.push({ type: 'static', key: 'prefix', text: prefix });
    for (let i = 0; i < intPart.length; i++) {
      const weight = intPart.length - 1 - i;
      tokens.push({ type: 'digit', key: `i${weight}`, digit: Number(intPart[i]) });
    }
    if (dotIdx >= 0) {
      tokens.push({ type: 'static', key: 'dot', text: '.' });
      for (let i = 0; i < fracPart.length; i++) {
        tokens.push({ type: 'digit', key: `f${i}`, digit: Number(fracPart[i]) });
      }
    }
    if (suffix) tokens.push({ type: 'static', key: 'suffix', text: suffix });

    const dir = prevState && Number.isFinite(prevState.value)
      ? (numericVal >= prevState.value ? 1 : -1)
      : 1;

    const layoutSig = tokens
      .map(t => (t.type === 'digit' ? `d:${t.key}` : `s:${t.text}`))
      .join('|');

    if (prevState && prevState.layoutSig === layoutSig && prevState.wrap?.parentNode === labelEl) {
      let digitOrder = 0;
      for (const tok of tokens) {
        if (tok.type !== 'digit') continue;
        const reel = prevState.reels.get(tok.key);
        const delayMs = digitOrder * 32;
        digitOrder++;
        if (reel && reel.digit !== tok.digit) {
          rollDigitReel(reel, tok.digit, dir, delayMs, canAnimate);
        }
      }
      prevState.value = numericVal;
      labelEl.__aglgSlotReady = true;
      return;
    }

    const oldReels = prevState?.reels || new Map();
    const nextReels = new Map();
    const nodes = [];
    const pendingRolls = [];
    let digitOrder = 0;

    for (const tok of tokens) {
      if (tok.type === 'static') {
        nodes.push(el('span', { className: 'aglg-slot-static', 'aria-hidden': 'true' }, tok.text));
        continue;
      }
      const delayMs = digitOrder * 32;
      digitOrder++;
      const existing = oldReels.get(tok.key);
      if (existing) {
        oldReels.delete(tok.key);
        nextReels.set(tok.key, existing);
        nodes.push(existing.el);
        if (existing.digit !== tok.digit) {
          pendingRolls.push({ reel: existing, digit: tok.digit, dir, delayMs });
        }
      } else {
        const reel = createDigitReel(canAnimate ? 0 : tok.digit);
        nextReels.set(tok.key, reel);
        nodes.push(reel.el);
        if (canAnimate && tok.digit !== 0) {
          pendingRolls.push({ reel, digit: tok.digit, dir: 1, delayMs });
        }
      }
    }

    // Clear timers on any dropped reels when digit count shrinks
    for (const stale of oldReels.values()) {
      if (stale.timer) {
        clearTimeout(stale.timer);
        stale.timer = null;
      }
    }

    const wrap = el('span', { className: 'aglg-slot', 'aria-hidden': 'true' }, ...nodes);
    labelEl.replaceChildren(wrap);
    labelEl.__aglgSlotState = { value: numericVal, reels: nextReels, layoutSig, wrap };
    labelEl.__aglgSlotReady = true;

    if (canAnimate && pendingRolls.length) {
      requestAnimationFrame(() => {
        if (!labelEl.isConnected) return;
        for (const item of pendingRolls) {
          if (item.reel.el.isConnected) {
            rollDigitReel(item.reel, item.digit, item.dir, item.delayMs, true);
          }
        }
      });
    }
  }

  function updateComposerGroup(group, convId) {
    const normalizedConvId = convId || '';
    const cached = normalizedConvId ? state.convCache.get(normalizedConvId) : null;
    const convChanged = group.dataset.renderedConvId !== normalizedConvId;

    if (cached && group.__aglgPendingTimer) {
      clearTimeout(group.__aglgPendingTimer);
      group.__aglgPendingTimer = null;
      delete group.dataset.pendingConvId;
    }

    let data = null;
    if (!normalizedConvId) {
      if (group.__aglgPendingTimer) {
        clearTimeout(group.__aglgPendingTimer);
        group.__aglgPendingTimer = null;
      }
      delete group.dataset.pendingConvId;
      data = EMPTY_CONV_TELEMETRY;
    } else if (cached) {
      data = cached;
    } else if (convChanged) {
      if (group.dataset.pendingConvId !== normalizedConvId) {
        if (group.__aglgPendingTimer) clearTimeout(group.__aglgPendingTimer);
        group.dataset.pendingConvId = normalizedConvId;
        group.__aglgPendingTimer = setTimeout(() => {
          group.__aglgPendingTimer = null;
          if (state.disposed || !group.isConnected) return;
          if (group.dataset.renderedConvId === normalizedConvId && !state.convCache.get(normalizedConvId)) {
            delete group.dataset.pendingConvId;
            updateComposerGroup(group, normalizedConvId);
          }
        }, 220);
      }
    } else if (group.dataset.pendingConvId !== normalizedConvId) {
      data = EMPTY_CONV_TELEMETRY;
    }

    if (convChanged) {
      group.dataset.renderedConvId = normalizedConvId;
    }
    const ctxBtn = group.querySelector('[data-aglg-pill="context"]');
    const speedBtn = group.querySelector('[data-aglg-pill="speed"]');
    const quotaBtn = group.querySelector('[data-aglg-pill="quota"]');

    if (ctxBtn) {
      const hideCtx = !state.settings.showContextRing;
      if (ctxBtn.hidden !== hideCtx) ctxBtn.hidden = hideCtx;
      if (data) {
        const pct = data.context.percent;
        const pctStr = data.context.compacted ? `≈${pct.toFixed(1)}%` : `${pct.toFixed(1)}%`;
        const tone = pct >= 85 ? 'danger' : pct >= 65 ? 'warn' : 'ok';
        if (group.dataset.lastPct !== pctStr || group.dataset.lastTone !== tone) {
          group.dataset.lastPct = pctStr;
          group.dataset.lastTone = tone;
          ctxBtn.setAttribute('data-tone', tone);
          const svg = ctxBtn.querySelector('.aglg-ring-fill');
          if (svg) {
            const r = 5.5;
            const c = 2 * Math.PI * r;
            svg.setAttribute('stroke-dashoffset', (c * (1 - pct / 100)).toFixed(2));
          }
          const label = ctxBtn.querySelector('.aglg-pill-text');
          if (label) updateSlotLabel(label, pctStr, { animate: !convChanged && Boolean(label.__aglgSlotReady) });
        }
      }
    }

    if (speedBtn) {
      const hideSpd = !state.settings.showSpeedStats;
      if (speedBtn.hidden !== hideSpd) speedBtn.hidden = hideSpd;
      if (data) {
        const val = data.speed.latestTokPerSec;
        const speedStr = val ? `${val.toFixed(1)} tok/s` : '-- tok/s';
        if (group.dataset.lastSpeed !== speedStr) {
          group.dataset.lastSpeed = speedStr;
          const label = speedBtn.querySelector('.aglg-pill-text');
          if (label) updateSlotLabel(label, speedStr, { animate: !convChanged && Boolean(label.__aglgSlotReady) });
        }
      }
    }

    if (quotaBtn) {
      const hideQuota = state.settings.showQuotaPill === false;
      if (quotaBtn.hidden !== hideQuota) quotaBtn.hidden = hideQuota;
      const active5h = pickActiveFiveHourQuota(group, convId);
      const pctStr = active5h && active5h.pct != null ? `${active5h.pct}%` : '--%';
      const tone = active5h?.pct != null ? (active5h.pct < 10 ? 'danger' : active5h.pct < 25 ? 'warn' : 'ok') : 'ok';
      const titleStr = active5h ? `${formatQuotaGroupName(active5h.group.displayName)} · 5 小时剩余 ${pctStr}` : '查看用量';
      if (group.dataset.lastQuota !== pctStr || group.dataset.lastQuotaTone !== tone || group.dataset.lastQuotaTitle !== titleStr) {
        group.dataset.lastQuota = pctStr;
        group.dataset.lastQuotaTone = tone;
        group.dataset.lastQuotaTitle = titleStr;
        quotaBtn.setAttribute('data-tone', tone);
        quotaBtn.title = titleStr;
        const label = quotaBtn.querySelector('.aglg-pill-text');
        if (label) updateSlotLabel(label, pctStr, { animate: !convChanged && Boolean(label.__aglgSlotReady) });
      }
    }
  }

  function mountComposerCapsules() {
    if (!isPluginUiActive()) {
      closePopover(true);
      for (const node of document.querySelectorAll('[data-aglg-root="composer"]')) node.remove();
      for (const node of document.querySelectorAll('[data-aglg-mounted]')) delete node.dataset.aglgMounted;
      return;
    }

    let mountedAny = false;
    for (const modelBtn of document.querySelectorAll('[data-testid="model-selector-trigger"]')) {
      const card = modelBtn.closest('.surface-composer-card');
      if (!card) continue;
      const convId = detectConversationId(card);
      mountedAny = true;

      if (modelBtn.dataset.aglgMounted === '1') {
        const existingGroup = card.querySelector('[data-aglg-root="composer"]');
        if (existingGroup) {
          if (!existingGroup.querySelector('[data-aglg-pill="quota"]')) {
            existingGroup.append(createQuotaButton(existingGroup));
          }
          if (existingGroup.dataset.convId !== convId) existingGroup.dataset.convId = convId;
          updateComposerGroup(existingGroup, convId);
          continue;
        }
      }

      let anchor = modelBtn;
      while (anchor.parentElement && getComputedStyle(anchor.parentElement).display !== 'flex') {
        anchor = anchor.parentElement;
      }
      const parent = anchor.parentElement;
      if (!parent) continue;

      let group = parent.querySelector(':scope > [data-aglg-root="composer"]');
      if (!group) {
        const ctxBtn = el('button', {
          type: 'button',
          className: 'aglg-pill',
          'data-aglg-pill': 'context',
          'aria-expanded': 'false',
          title: '查看上下文窗口占用',
          onClick: e => {
            e.stopPropagation();
            openPopover('context', ctxBtn, group.dataset.convId || '');
          }
        }, buildContextSvg(0), el('span', { className: 'aglg-pill-text' }, '0.0%'));

        const speedBtn = el('button', {
          type: 'button',
          className: 'aglg-pill aglg-pill-speed',
          'data-aglg-pill': 'speed',
          'aria-expanded': 'false',
          title: '查看生成速度与缓存统计',
          onClick: e => {
            e.stopPropagation();
            openPopover('speed', speedBtn, group.dataset.convId || '');
          }
        }, buildSpeedSvg(), el('span', { className: 'aglg-pill-text' }, '-- tok/s'));

        group = el('span', {
          className: 'aglg-composer-group',
          'data-aglg-root': 'composer',
          'data-conv-id': convId
        }, ctxBtn, speedBtn);
        group.append(createQuotaButton(group));
        parent.insertBefore(group, anchor.nextSibling);
      } else {
        if (!group.querySelector('[data-aglg-pill="quota"]')) {
          group.append(createQuotaButton(group));
        }
        group.dataset.convId = convId;
      }

      modelBtn.dataset.aglgMounted = '1';
      updateComposerGroup(group, convId);
    }

    if (mountedAny && state.liveQuota.source !== 'store' && typeof syncLiveQuotaFromStore === 'function') {
      syncLiveQuotaFromStore({ silent: true });
    }
  }

  function readLiveExecutionStatus(convId) {
    const inputs = [...document.querySelectorAll('[aria-label="Message input"], [data-agy-original-aria-label="Message input"]')];
    const targetSrcs = inputs.length
      ? inputs
      : [document.querySelector('#root')?.firstElementChild, document.body?.firstElementChild].filter(Boolean);

    for (const src of targetSrcs) {
      const fiber = getReactFiber(src);
      if (!fiber) continue;
      for (let node = fiber; node; node = node.return) {
        const val = node.memoizedProps?.value;
        const provider = val?.cascadeContext?.state?.agentStateProvider;
        if (!provider) continue;
        const snap = typeof provider.getState === 'function' ? provider.getState() : provider;
        const snapId = String(snap?.conversationId || snap?.cascadeId || '');
        if (!convId || !snapId || snapId === convId) {
          const st = snap?.status;
          return {
            convId: snapId || convId,
            running: st === 2 || st === 4,
            status: st ?? null
          };
        }
      }
    }
    return null;
  }

  function telemetrySig(data) {
    if (!data) return '';
    const ctx = data.context || {};
    const spd = data.speed || {};
    return `${data.conversationId || ''}|${ctx.usedTokens || 0}|${ctx.maxTokens || 0}|${ctx.compactionCount || 0}|${spd.requestCount || 0}|${spd.latestTokPerSec ?? ''}|${spd.totalOutputTokens || 0}|${spd.latestTtftMs ?? ''}`;
  }

  async function refreshActiveTelemetry(force = false) {
    if (state.disposed || document.hidden) return;
    const now = Date.now();
    if (!force && now - state.lastTelemetryFetchMs < 1500) return;
    state.lastTelemetryFetchMs = now;
    const groups = document.querySelectorAll('[data-aglg-root="composer"]');
    const convIds = new Set();
    for (const group of groups) {
      const cid = group.dataset.convId || '';
      if (cid) convIds.add(cid);
    }

    let changed = false;
    for (const cid of convIds) {
      try {
        const data = await callHost('telemetry.conversation', { conversationId: cid });
        if (data) {
          const prevSig = telemetrySig(state.convCache.get(cid));
          const nextSig = telemetrySig(data);
          if (prevSig !== nextSig) changed = true;
          setBoundedMapEntry(state.convCache, cid, data, 64);
          if (data.conversationId) setBoundedMapEntry(state.convCache, data.conversationId, data, 64);
        }
      } catch {}
    }
    for (const group of document.querySelectorAll('[data-aglg-root="composer"]')) {
      updateComposerGroup(group, group.dataset.convId || '');
    }
    if (state.activePopover && state.activePopover.kind !== 'branch' && (changed || force)) {
      renderPopoverContent(state.activePopover.el, state.activePopover.kind, state.activePopover.convId);
    }
  }

