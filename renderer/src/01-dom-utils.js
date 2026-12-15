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

