  // ---------------------------------------------------------------------------
  // Active Conversation Detection (strictly read-only DOM inspection)
  // ---------------------------------------------------------------------------
  function detectConversationId(card) {
    const scopeAttr = card?.closest?.('[data-conversation-id]')?.getAttribute?.('data-conversation-id');
    if (scopeAttr && UUID_RE.test(scopeAttr)) return scopeAttr.match(UUID_RE)[0];
    const pathMatch = `${location.pathname}${location.search}`.match(UUID_RE);
    if (pathMatch) return pathMatch[0];
    return '';
  }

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

        document.body.append(menuEl);
        const rect = triggerEl.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        menuEl.style.minWidth = `${Math.max(Math.round(rect.width), minMenuWidth)}px`;
        const menuRect = menuEl.getBoundingClientRect();
        const left = Math.max(12, Math.min(vw - menuRect.width - 12, rect.left));
        const spaceBelow = vh - rect.bottom - 12;
        const openAbove = spaceBelow < menuRect.height && rect.top - 12 > spaceBelow;
        menuEl.style.left = `${Math.round(left)}px`;
        menuEl.dataset.aglgPlacement = openAbove ? 'top' : 'bottom';
        if (openAbove) {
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
    let left = Math.max(12, Math.min(window.innerWidth - popW - 12, rect.left));
    popEl.style.left = `${left}px`;
    popEl.style.bottom = `${Math.max(12, window.innerHeight - rect.top + 8)}px`;
  }

  function openPopover(kind, anchorEl, convId) {
    if (state.activePopover && state.activePopover.kind === kind && state.activePopover.anchorEl === anchorEl) {
      closePopover();
      return;
    }
    closePopover();
    closeDropdown();
    anchorEl.setAttribute('aria-expanded', 'true');

    const popEl = el('div', { className: 'aglg-popover', role: 'dialog', 'aria-label': kind === 'context' ? '上下文窗口明细' : '生成速度与缓存统计' });
    renderPopoverContent(popEl, kind, convId);
    document.body.append(popEl);
    positionPopover(popEl, anchorEl);
    state.activePopover = { kind, anchorEl, convId, el: popEl };
    void refreshActiveTelemetry();
  }

  function renderPopoverContent(popEl, kind, convId) {
    const data = state.convCache.get(convId || '__latest__');
    popEl.replaceChildren();
    if (!data) {
      popEl.append(el('div', { className: 'aglg-muted' }, '正在读取本地会话遥测...'));
      return;
    }

    if (kind === 'context') {
      const ctx = data.context;
      const pctText = ctx.compacted ? `≈${ctx.percent.toFixed(1)}%` : `${ctx.percent.toFixed(1)}%`;
      const tokensText = `${ctx.compacted ? '≈' : ''}${fmtTokens(ctx.usedTokens)} / ${fmtTokens(ctx.maxTokens)}`;
      const badgeEl = ctx.compacted
        ? el('span', { className: 'aglg-pop-badge', 'data-tone': 'info' }, '刚完成压缩（估）')
        : (ctx.compactionCount > 0
            ? el('span', { className: 'aglg-pop-badge' }, `已压缩 ${ctx.compactionCount} 次`)
            : null);

      popEl.append(
        el('div', { className: 'aglg-pop-head' },
          el('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } },
            el('span', { className: 'aglg-pop-title' }, '上下文窗口'),
            badgeEl
          ),
          el('span', { className: 'aglg-pop-sub' }, `${pctText} · ${tokensText}`)
        ),
        el('div', { className: 'aglg-ctx-bar' },
          el('span', { style: { width: `${Math.min(100, ctx.percent)}%` } })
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
        popEl.append(el('div', { className: 'aglg-muted' }, '当前会话暂无分段上下文详情'));
      }
      if (ctx.compacted) {
        const preHint = ctx.preCompactPercent != null ? `（原 ${ctx.preCompactPercent}% → 约 ${ctx.percent}%）` : '';
        popEl.append(
          el('div', { className: 'aglg-muted', style: { marginTop: '6px' } }, `刚完成上下文压缩${preHint}，下次发消息后更新为精确值`)
        );
      }
      if (data.modelName) {
        popEl.append(
          el('div', { className: 'aglg-pop-row', style: { marginTop: '6px', borderTop: '1px solid var(--studio-line-faint)', paddingTop: '6px' } },
            el('span', { className: 'aglg-pop-label' }, '当前模型'),
            el('span', { className: 'aglg-pop-val' }, data.modelName)
          )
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
      )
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

  function updateComposerGroup(group, convId) {
    const data = state.convCache.get(convId || '__latest__');
    const ctxBtn = group.querySelector('[data-aglg-pill="context"]');
    const speedBtn = group.querySelector('[data-aglg-pill="speed"]');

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
          if (label) label.textContent = pctStr;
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
          if (label) label.textContent = speedStr;
        }
      }
    }
  }

  function mountComposerCapsules() {
    if (!isPluginUiActive() || (!state.settings.showContextRing && !state.settings.showSpeedStats)) {
      closePopover(true);
      for (const node of document.querySelectorAll('[data-aglg-root="composer"]')) node.remove();
      for (const node of document.querySelectorAll('[data-aglg-mounted]')) delete node.dataset.aglgMounted;
      return;
    }

    for (const modelBtn of document.querySelectorAll('[data-testid="model-selector-trigger"]')) {
      const card = modelBtn.closest('.surface-composer-card');
      if (!card) continue;
      const convId = detectConversationId(card);

      if (modelBtn.dataset.aglgMounted === '1') {
        const existingGroup = card.querySelector('[data-aglg-root="composer"]');
        if (existingGroup) {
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
        parent.insertBefore(group, anchor.nextSibling);
      } else {
        group.dataset.convId = convId;
      }

      modelBtn.dataset.aglgMounted = '1';
      updateComposerGroup(group, convId);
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
    if (!convIds.size) convIds.add('');

    let changed = false;
    for (const cid of convIds) {
      try {
        const data = await callHost('telemetry.conversation', { conversationId: cid });
        if (data) {
          const key = cid || '__latest__';
          const prevSig = telemetrySig(state.convCache.get(key));
          const nextSig = telemetrySig(data);
          if (prevSig !== nextSig) changed = true;
          setBoundedMapEntry(state.convCache, key, data, 64);
          if (data.conversationId) setBoundedMapEntry(state.convCache, data.conversationId, data, 64);
        }
      } catch {}
    }
    for (const group of document.querySelectorAll('[data-aglg-root="composer"]')) {
      updateComposerGroup(group, group.dataset.convId || '');
    }
    if (state.activePopover && (changed || force)) {
      renderPopoverContent(state.activePopover.el, state.activePopover.kind, state.activePopover.convId);
    }
  }

