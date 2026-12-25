  // ---------------------------------------------------------------------------
  // DOM & Formatting Helpers (strictly safe textContent, never raw HTML)
  // ---------------------------------------------------------------------------
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'className') node.className = String(v);
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
        else node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const child of children.flat()) {
      if (child === undefined || child === null || child === false) continue;
      node.append(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
    }
    return node;
  }

  function svgEl(tag, attrs = {}, ...children) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) {
        node.setAttribute(k === 'className' ? 'class' : k, String(v));
      }
    }
    for (const child of children) {
      if (child) node.append(child);
    }
    return node;
  }

  function fmtTokens(n) {
    const val = Number(n) || 0;
    if (val >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
    if (val >= 1e3) return `${(val / 1e3).toFixed(1)}K`;
    return String(Math.round(val));
  }

  function fmtMoney(usd) {
    const val = Number(usd) || 0;
    const isCny = state.settings.currency === 'CNY';
    const num = isCny ? val * USD_TO_CNY : val;
    const sym = isCny ? '¥' : '$';
    if (num > 0 && num < 0.01) return `${sym}${num.toFixed(4)}`;
    return `${sym}${num.toFixed(2)}`;
  }

  function fmtUnitRate(usd) {
    const val = Number(usd);
    if (!Number.isFinite(val)) return '-';
    if (state.settings.currency !== 'CNY') return `$${val}`;
    const cny = val * USD_TO_CNY;
    return `¥${cny >= 10 ? cny.toFixed(2) : cny.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;
  }

  function fmtTime(ms) {
    if (!ms) return '-';
    const d = new Date(ms);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function fmtDateFull(ms) {
    if (!ms) return '-';
    const d = new Date(ms);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function debounce(fn, waitMs = 120) {
    let timer = null;
    const debounced = (...args) => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (!state.disposed) fn(...args);
      }, waitMs);
    };
    debounced.cancel = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    return debounced;
  }

  function getReactFiber(elNode) {
    if (!elNode || typeof elNode !== 'object') return null;
    for (const k in elNode) {
      if (k.startsWith('__reactFiber$')) return elNode[k];
    }
    return null;
  }

  function getI18nOriginalText(node) {
    return typeof globalThis.__aglgI18n?.originalText === 'function'
      ? (globalThis.__aglgI18n.originalText(node) || '')
      : '';
  }

  function setBoundedMapEntry(map, key, value, maxSize = 64) {
    if (map.has(key)) {
      map.delete(key);
    } else if (map.size >= maxSize) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, value);
  }

  // ---------------------------------------------------------------------------
  // Host Adapter (multi-tier DOM probing with graceful fallback across upgrades)
  // ---------------------------------------------------------------------------
  const hostAdapter = {
    getMainContentBody() {
      return document.querySelector('[data-main-content-body="true"]')
        || document.querySelector('main[role="main"]')
        || document.querySelector('main');
    },

    getActiveMainScroller() {
      const mainBody = this.getMainContentBody();
      if (!mainBody) return null;
      const direct = mainBody.querySelector('[data-testid="autoscroll-viewport"]')
        || mainBody.querySelector('.overflow-y-auto.md-table-bleed')
        || mainBody.querySelector('.overflow-y-auto');
      if (direct) return direct;

      let best = null;
      let bestHeight = 0;
      const candidates = mainBody.querySelectorAll('div, section');
      for (let i = 0; i < candidates.length && i < 80; i++) {
        const elNode = candidates[i];
        if (elNode.closest?.('[data-aglg-root], .surface-composer')) continue;
        const ch = elNode.clientHeight || 0;
        if (ch <= 120 || elNode.scrollHeight < ch) continue;
        const ovY = getComputedStyle(elNode).overflowY;
        if (ovY === 'auto' || ovY === 'scroll' || ovY === 'overlay') {
          if (ch > bestHeight) {
            best = elNode;
            bestHeight = ch;
          }
        }
      }
      return best;
    },

    resolveScrollContentTargets(scroller) {
      if (!scroller) return null;
      const isUnsafePos = node => {
        if (!node || node.nodeType !== 1) return true;
        const pos = getComputedStyle(node).position;
        return pos === 'fixed' || pos === 'sticky' || pos === 'absolute';
      };

      // Fast path: classic 3-level host wrapper chain
      const wrap = scroller.firstElementChild;
      const floorWrap = wrap?.firstElementChild;
      const contentEl = floorWrap?.firstElementChild;
      if (floorWrap && contentEl && floorWrap.children.length === 1 && !isUnsafePos(contentEl)) {
        return { clipEl: floorWrap, contentEl };
      }

      // Fallback path: probe up to 4 single-child levels or find primary conversation turn host
      let cur = scroller;
      for (let depth = 0; depth < 4 && cur; depth++) {
        const childCount = cur.children.length;
        if (childCount === 1) {
          const onlyChild = cur.firstElementChild;
          if (!onlyChild || isUnsafePos(onlyChild)) break;
          if (
            depth >= 1
            && (
              onlyChild.querySelector?.('[data-testid="agent-response"], [data-testid="user-input-step"]')
              || onlyChild.children.length > 1
            )
          ) {
            return { clipEl: cur, contentEl: onlyChild };
          }
          cur = onlyChild;
          continue;
        }
        if (childCount > 1) {
          let turnHolder = null;
          let maxH = 0;
          for (const child of cur.children) {
            if (isUnsafePos(child)) continue;
            if (child.matches?.('[data-testid="agent-response"], [data-testid="user-input-step"]')) {
              if (cur.parentElement && cur !== scroller && !isUnsafePos(cur)) {
                return { clipEl: cur.parentElement, contentEl: cur };
              }
              return null;
            }
            if (child.querySelector?.('[data-testid="agent-response"], [data-testid="user-input-step"]')) {
              const h = child.offsetHeight || 0;
              if (h >= maxH) {
                maxH = h;
                turnHolder = child;
              }
            }
          }
          if (turnHolder) {
            return { clipEl: cur, contentEl: turnHolder };
          }
        }
        break;
      }
      return null;
    },

    isHostGeneratingStrict() {
      if (document.querySelector('[data-testid="input-cancel-button"], .agy-stop-button')) {
        return true;
      }
      return Boolean(document.querySelector(
        '.surface-composer button:is([aria-label*="Stop" i], [aria-label*="Cancel" i], [data-testid*="cancel" i], [data-testid*="stop" i])'
      ));
    },

    getLiveConversationTurn(mainBody = null) {
      const root = mainBody || this.getMainContentBody();
      if (!root) return null;
      const responses = root.querySelectorAll('[data-testid="agent-response"]');
      return responses.length ? responses[responses.length - 1] : null;
    },

    isConversationRoute(pathname = '') {
      const path = String(pathname || '');
      if (!path) return false;
      return path === '/' || /^\/c(?:\/|$)/.test(path) || UUID_RE.test(path);
    }
  };

  function findComposerInputInCard(card, { allowTextarea = true } = {}) {
    if (!card?.querySelector) return null;
    const pick = sel => {
      for (const node of card.querySelectorAll(sel)) {
        if (!node.closest?.('[data-aglg-root]')) return node;
      }
      return null;
    };
    return pick('div[aria-label="Message input"][contenteditable="true"], div[data-agy-original-aria-label="Message input"][contenteditable="true"]')
      || pick('[data-lexical-editor="true"][contenteditable="true"], [role="textbox"][contenteditable="true"]')
      || pick('[contenteditable="true"]')
      || (allowTextarea ? pick('textarea') : null);
  }

  function findAllComposerEditables(root = document) {
    if (!root?.querySelectorAll) return [];
    const found = new Set();
    for (const container of root.querySelectorAll('.surface-composer-card, .surface-composer')) {
      if (container.closest?.('[data-aglg-root]')) continue;
      const inp = findComposerInputInCard(container, { allowTextarea: false });
      if (inp) found.add(inp);
    }
    for (const node of root.querySelectorAll('div[aria-label="Message input"][contenteditable="true"], div[data-agy-original-aria-label="Message input"][contenteditable="true"], [data-lexical-editor="true"][contenteditable="true"]')) {
      if (node.closest?.('[data-aglg-root], [role="dialog"], .agy-dialog, [data-testid="agent-response"], [data-testid="user-input-step"]')) continue;
      found.add(node);
    }
    return [...found];
  }

