  // ---------------------------------------------------------------------------
  // Shared Document Content & Search Renderer
  // ---------------------------------------------------------------------------
  function buildDocumentViewer(uri, { showClose = false, onClose = null, autoOpenSearch = false } = {}) {
    const root = el('div', { className: 'aglg-doc-viewer' });
    let searchOpen = Boolean(autoOpenSearch);
    let searchQuery = '';
    let searchHits = [];
    let currentHitIdx = -1;
    let currentData = null;
    let activeSheetIdx = 0;

    const badgeEl = el('span', { className: 'aglg-doc-badge' }, (getFileExt(uri).slice(1) || 'FILE').toUpperCase());
    const titleEl = el('span', { className: 'aglg-doc-title', title: decodeFileUriToPath(uri) }, getFileBaseName(uri));
    const metaEl = el('span', { className: 'aglg-doc-meta' }, '');

    const searchInput = el('input', {
      type: 'search',
      className: 'aglg-doc-search-input',
      placeholder: '在当前文件中搜索…',
      'aria-label': '在当前文件中搜索'
    });
    const searchCountEl = el('span', { className: 'aglg-doc-search-count' }, '0 / 0');
    const searchBar = el(
      'div',
      { className: 'aglg-doc-searchbar', hidden: !searchOpen },
      searchInput,
      searchCountEl,
      el('button', {
        type: 'button',
        className: 'aglg-doc-icon-btn',
        title: '上一个 (Shift+Enter)',
        onClick: () => jumpHit(-1)
      }, '↑'),
      el('button', {
        type: 'button',
        className: 'aglg-doc-icon-btn',
        title: '下一个 (Enter)',
        onClick: () => jumpHit(1)
      }, '↓'),
      el('button', {
        type: 'button',
        className: 'aglg-doc-icon-btn',
        title: '关闭搜索 (Esc)',
        onClick: () => toggleSearch(false)
      }, '✕')
    );

    const bodyEl = el('div', { className: 'aglg-doc-body' });

    const osPlatform = detectOsPlatform();
    const searchBtn = el('button', {
      type: 'button',
      className: 'aglg-doc-action-btn',
      title: osPlatform === 'macos' ? '搜索文件内容 (⌘F)' : '搜索文件内容 (Ctrl+F)',
      onClick: () => toggleSearch(!searchOpen)
    }, '搜索');

    const downloadBtn = el('button', {
      type: 'button',
      className: 'aglg-doc-action-btn',
      title: '下载文件',
      onClick: () => void runDownloadAction(uri)
    }, '下载');

    const revealBtn = el('button', {
      type: 'button',
      className: 'aglg-doc-action-btn',
      title: getRevealMenuLabel(),
      onClick: () => void runRevealAction(uri)
    }, osPlatform === 'macos' ? '访达' : osPlatform === 'windows' ? '资源管理器' : '目录');

    const refreshBtn = el('button', {
      type: 'button',
      className: 'aglg-doc-action-btn',
      title: '刷新预览',
      onClick: () => void loadPreview()
    }, '刷新');

    const toolbarChildren = [
      el('div', { className: 'aglg-doc-title-wrap' }, badgeEl, titleEl, metaEl),
      el(
        'div',
        { className: 'aglg-doc-actions' },
        searchBtn,
        downloadBtn,
        revealBtn,
        refreshBtn,
        showClose
          ? el('button', {
              type: 'button',
              className: 'aglg-doc-action-btn',
              title: '关闭预览',
              onClick: () => onClose?.()
            }, '✕')
          : null
      )
    ];

    const toolbar = el('div', { className: 'aglg-doc-toolbar' }, ...toolbarChildren);
    root.append(toolbar, searchBar, bodyEl);

    function appendHighlightedText(parent, text) {
      const str = String(text ?? '');
      const q = searchQuery.trim();
      if (!q) {
        parent.append(document.createTextNode(str));
        return;
      }
      const lowerStr = str.toLowerCase();
      const lowerQ = q.toLowerCase();
      let pos = 0;
      while (pos < str.length) {
        const idx = lowerStr.indexOf(lowerQ, pos);
        if (idx < 0) {
          parent.append(document.createTextNode(str.slice(pos)));
          break;
        }
        if (idx > pos) {
          parent.append(document.createTextNode(str.slice(pos, idx)));
        }
        const mark = el('mark', { className: 'aglg-search-hit' }, str.slice(idx, idx + q.length));
        searchHits.push(mark);
        parent.append(mark);
        pos = idx + q.length;
      }
    }

    function renderRuns(parent, runs) {
      for (const r of runs || []) {
        const cls = ['aglg-run'];
        if (r.bold) cls.push('is-bold');
        if (r.italic) cls.push('is-italic');
        if (r.underline) cls.push('is-underline');
        if (r.strike) cls.push('is-strike');
        const style = r.color ? { color: r.color } : undefined;
        let span;
        if (r.href) {
          span = el('a', {
            className: `${cls.join(' ')} aglg-doc-link`,
            href: r.href,
            target: '_blank',
            rel: 'noopener noreferrer',
            style
          });
        } else {
          span = el('span', { className: cls.join(' '), style });
        }
        appendHighlightedText(span, r.text);
        parent.append(span);
      }
    }

    function syncSearchCount() {
      if (!searchQuery.trim()) {
        searchCountEl.textContent = '0 / 0';
        return;
      }
      if (!searchHits.length) {
        searchCountEl.textContent = '0 / 0';
        return;
      }
      searchCountEl.textContent = `${currentHitIdx + 1} / ${searchHits.length}`;
    }

    function jumpHit(delta) {
      if (!searchHits.length) return;
      if (currentHitIdx >= 0 && searchHits[currentHitIdx]) {
        searchHits[currentHitIdx].classList.remove('is-current');
      }
      currentHitIdx = (currentHitIdx + delta + searchHits.length) % searchHits.length;
      const target = searchHits[currentHitIdx];
      target.classList.add('is-current');
      target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      syncSearchCount();
    }

    function toggleSearch(open) {
      searchOpen = open;
      searchBar.hidden = !open;
      searchBtn.classList.toggle('is-active', open);
      if (open) {
        requestAnimationFrame(() => {
          searchInput.focus();
          searchInput.select();
        });
      } else if (searchQuery) {
        searchQuery = '';
        searchInput.value = '';
        renderBody();
      }
    }

    const debouncedDocSearch = debounce(() => {
      searchQuery = searchInput.value;
      renderBody();
    }, 150);

    searchInput.addEventListener('input', debouncedDocSearch);

    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        jumpHit(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        toggleSearch(false);
      }
    });

    root.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        e.stopPropagation();
        toggleSearch(true);
      }
    });

    function renderDocx(data) {
      const sheet = el('div', { className: 'aglg-docx-paper' });
      let orderedCounter = 0;
      for (const blk of data.blocks || []) {
        if (blk.type === 'hr') {
          orderedCounter = 0;
          sheet.append(el('hr', { className: 'aglg-docx-hr' }));
          continue;
        }
        if (blk.type === 'image') {
          orderedCounter = 0;
          sheet.append(el('figure', { className: 'aglg-docx-figure' },
            el('img', { className: 'aglg-docx-img', src: blk.src, alt: blk.alt || '' })
          ));
          continue;
        }
        if (blk.type === 'heading') {
          orderedCounter = 0;
          const tag = `h${Math.min(6, Math.max(1, Number(blk.level) || 1))}`;
          const hEl = el(tag, {
            className: `aglg-docx-heading level-${blk.level || 1}`,
            style: blk.align ? { textAlign: blk.align } : undefined
          });
          renderRuns(hEl, blk.runs);
          sheet.append(hEl);
          continue;
        }
        if (blk.type === 'paragraph') {
          const pEl = el('p', {
            className: `aglg-docx-p${blk.listLevel !== undefined ? ' is-list' : ''}`,
            style: {
              ...(blk.align ? { textAlign: blk.align } : {}),
              ...(blk.listLevel !== undefined ? { paddingLeft: `${16 + blk.listLevel * 18}px` } : {})
            }
          });
          if (blk.listLevel !== undefined) {
            if (blk.listType === 'ordered') {
              orderedCounter += 1;
              pEl.append(el('span', { className: 'aglg-docx-bullet' }, `${orderedCounter}.`));
            } else {
              orderedCounter = 0;
              pEl.append(el('span', { className: 'aglg-docx-bullet' }, '•'));
            }
          } else {
            orderedCounter = 0;
          }
          renderRuns(pEl, blk.runs);
          sheet.append(pEl);
          continue;
        }
        if (blk.type === 'table') {
          orderedCounter = 0;
          const tbl = el('table', { className: 'aglg-docx-table' });
          const tbody = el('tbody');
          for (const row of blk.rows || []) {
            const tr = el('tr');
            for (const cell of row.cells || []) {
              const td = el(cell.isHeader ? 'th' : 'td', {
                colSpan: cell.colSpan > 1 ? cell.colSpan : undefined
              });
              renderRuns(td, cell.runs);
              tr.append(td);
            }
            tbody.append(tr);
          }
          tbl.append(tbody);
          sheet.append(el('div', { className: 'aglg-docx-table-wrap' }, tbl));
        }
      }
      if (!data.blocks?.length) {
        sheet.append(el('div', { className: 'aglg-doc-empty' }, '该文档内容为空'));
      }
      return sheet;
    }

    function renderXlsx(data) {
      const sheets = data.sheets || [];
      if (!sheets.length) {
        return el('div', { className: 'aglg-doc-empty' }, '工作簿中未检测到工作表');
      }
      if (activeSheetIdx >= sheets.length) activeSheetIdx = 0;
      const activeSheet = sheets[activeSheetIdx];

      const tabsBar = el('div', { className: 'aglg-xlsx-tabs' });
      sheets.forEach((sh, idx) => {
        tabsBar.append(el('button', {
          type: 'button',
          className: `aglg-xlsx-tab${idx === activeSheetIdx ? ' is-active' : ''}`,
          onClick: () => {
            activeSheetIdx = idx;
            renderBody();
          }
        }, sh.name));
      });

      const table = el('table', { className: 'aglg-xlsx-table' });
      const tbody = el('tbody');
      (activeSheet.rows || []).forEach((row, rIdx) => {
        const tr = el('tr');
        row.forEach(val => {
          const cell = el(rIdx === 0 ? 'th' : 'td');
          appendHighlightedText(cell, val);
          tr.append(cell);
        });
        tbody.append(tr);
      });
      table.append(tbody);

      const wrap = el('div', { className: 'aglg-xlsx-wrap' },
        sheets.length > 1 ? tabsBar : null,
        activeSheet.truncated
          ? el('div', { className: 'aglg-doc-banner' }, `当前工作表共 ${activeSheet.totalRows} 行 × ${activeSheet.totalCols} 列，已预览前 500 行 × 50 列`)
          : null,
        el('div', { className: 'aglg-xlsx-scroll' }, table)
      );
      return wrap;
    }

    function renderPptx(data) {
      const wrap = el('div', { className: 'aglg-pptx-deck' });
      const slides = data.slides || [];
      if (!slides.length) {
        wrap.append(el('div', { className: 'aglg-doc-empty' }, '演示文稿中未检测到幻灯片内容'));
        return wrap;
      }
      for (const s of slides) {
        const card = el('section', { className: 'aglg-pptx-slide' },
          el('div', { className: 'aglg-pptx-slide-head' },
            el('span', { className: 'aglg-pptx-num' }, `第 ${s.index} 页`),
            s.title ? el('h3', { className: 'aglg-pptx-title' }, ...(() => {
              const span = el('span');
              appendHighlightedText(span, s.title);
              return [span];
            })()) : null
          )
        );
        for (const p of s.paragraphs || []) {
          const pEl = el('p', { className: 'aglg-pptx-p' });
          appendHighlightedText(pEl, p);
          card.append(pEl);
        }
        for (const tblRows of s.tables || []) {
          const tbl = el('table', { className: 'aglg-docx-table' });
          const tbody = el('tbody');
          tblRows.forEach((row, rIdx) => {
            const tr = el('tr');
            row.forEach(cellText => {
              const td = el(rIdx === 0 ? 'th' : 'td');
              appendHighlightedText(td, cellText);
              tr.append(td);
            });
            tbody.append(tr);
          });
          tbl.append(tbody);
          card.append(el('div', { className: 'aglg-docx-table-wrap' }, tbl));
        }
        for (const img of s.images || []) {
          card.append(el('img', { className: 'aglg-docx-img', src: img.src, alt: img.alt || '' }));
        }
        wrap.append(card);
      }
      return wrap;
    }

    function renderBody() {
      searchHits = [];
      currentHitIdx = -1;
      bodyEl.replaceChildren();
      if (!currentData) return;

      if (currentData.kind === 'docx') {
        bodyEl.append(renderDocx(currentData));
      } else if (currentData.kind === 'xlsx') {
        bodyEl.append(renderXlsx(currentData));
      } else if (currentData.kind === 'pptx') {
        bodyEl.append(renderPptx(currentData));
      } else if (currentData.kind === 'richtext') {
        const box = el('div', { className: 'aglg-docx-paper' });
        for (const line of currentData.paragraphs || []) {
          const p = el('p', { className: 'aglg-docx-p' });
          appendHighlightedText(p, line);
          box.append(p);
        }
        bodyEl.append(box);
      } else if (currentData.kind === 'text') {
        const pre = el('pre', { className: 'aglg-text-pre' });
        appendHighlightedText(pre, currentData.text || '');
        if (currentData.truncated) {
          bodyEl.append(el('div', { className: 'aglg-doc-banner' }, '文件较大，仅展示前 512 KB 内容'));
        }
        bodyEl.append(pre);
      } else if (currentData.kind === 'image') {
        bodyEl.append(el('div', { className: 'aglg-image-stage' },
          el('img', { className: 'aglg-preview-img', src: currentData.dataUrl, alt: currentData.name || '' })
        ));
      } else {
        bodyEl.append(el('div', { className: 'aglg-doc-empty' }, currentData.message || '暂不支持预览该文件类型'));
      }

      if (searchHits.length > 0) {
        currentHitIdx = 0;
        searchHits[0].classList.add('is-current');
        if (searchQuery.trim()) {
          searchHits[0].scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
      syncSearchCount();
    }

    async function loadPreview() {
      bodyEl.replaceChildren(el('div', { className: 'aglg-doc-loading' }, '正在解析并加载预览…'));
      try {
        const data = await callHost('file.preview', { uri });
        if (state.disposed) return;
        currentData = data;
        badgeEl.textContent = (data.kind || getFileExt(uri).slice(1) || 'FILE').toUpperCase();
        titleEl.textContent = data.name || getFileBaseName(uri);
        const parts = [fmtFileSize(data.size)];
        if (data.kind === 'docx' && data.stats) {
          parts.push(`${data.stats.paragraphs} 段`);
          if (data.stats.tables) parts.push(`${data.stats.tables} 表`);
        } else if (data.kind === 'xlsx' && data.sheets) {
          parts.push(`${data.sheets.length} 个工作表`);
        } else if (data.kind === 'pptx' && data.slides) {
          parts.push(`${data.slides.length} 页`);
        }
        metaEl.textContent = parts.join(' · ');
        renderBody();
        if (autoOpenSearch || (state.pendingSearchForUri && state.pendingSearchForUri.uri === uri && Date.now() - state.pendingSearchForUri.ts < 6000)) {
          state.pendingSearchForUri = null;
          toggleSearch(true);
        }
      } catch (err) {
        bodyEl.replaceChildren(el('div', { className: 'aglg-doc-empty is-error' }, err?.message || '读取文件预览失败'));
      }
    }

    void loadPreview();
    return {
      el: root,
      openSearch: () => toggleSearch(true)
    };
  }

  let sidePanelPreviewRafId = 0;

  function cancelSidePanelFilePreviewRaf() {
    if (sidePanelPreviewRafId) {
      cancelAnimationFrame(sidePanelPreviewRafId);
      sidePanelPreviewRafId = 0;
    }
  }

  function scheduleSidePanelFilePreviews() {
    if (state.disposed || sidePanelPreviewRafId) return;
    sidePanelPreviewRafId = requestAnimationFrame(() => {
      sidePanelPreviewRafId = 0;
      if (!state.disposed) mountSidePanelFilePreviews();
    });
  }

  cleanupFns.push(cancelSidePanelFilePreviewRaf);

  function mountSidePanelFilePreviews() {
    if (!isPluginUiActive()) {
      for (const overlay of document.querySelectorAll('[data-aglg-root="office-preview"]')) overlay.remove();
      for (const ph of document.querySelectorAll('[data-aglg-preview-replaced]')) delete ph.dataset.aglgPreviewReplaced;
      closeFallbackDrawer(true);
      return;
    }
    const sideBody = document.querySelector('[data-side-panel-body="true"]');
    if (!sideBody) return;

    // Clean up orphaned overlays whose host no-preview placeholder disappeared
    for (const overlay of sideBody.querySelectorAll('[data-aglg-root="office-preview"]')) {
      const parent = overlay.parentElement;
      const replaced = parent?.querySelector?.('[data-aglg-preview-replaced="1"]');
      if (!replaced) overlay.remove();
    }

    const placeholders = sideBody.querySelectorAll('[data-testid="binary-file-no-preview"], [data-testid="artifact-no-preview"]');
    for (const ph of placeholders) {
      if (ph.dataset.aglgPreviewReplaced === '1') continue;
      let uri = readFiberFileInfo(ph)?.uri || '';
      if (!uri && state.lastClickedFile && (Date.now() - state.lastClickedFile.ts) < 6000) {
        uri = state.lastClickedFile.uri;
      }
      if (!uri) continue;
      const ext = getFileExt(uri);
      if (!OFFICE_PREVIEW_EXTS.has(ext)) continue;

      const parent = ph.parentElement;
      if (!parent) continue;
      if (getComputedStyle(parent).position === 'static') {
        parent.style.position = 'relative';
      }

      ph.dataset.aglgPreviewReplaced = '1';
      const autoSearch = Boolean(
        state.pendingSearchForUri
        && state.pendingSearchForUri.uri === uri
        && (Date.now() - state.pendingSearchForUri.ts) < 6000
      );
      const viewer = buildDocumentViewer(uri, { showClose: false, autoOpenSearch: autoSearch });
      const overlay = el('div', {
        className: 'aglg-office-preview',
        'data-aglg-root': 'office-preview',
        'data-aglg-uri': uri
      }, viewer.el);
      overlay.__aglgOpenSearch = viewer.openSearch;
      parent.append(overlay);
    }
  }

  function closeFallbackDrawer(immediate = false) {
    if (!state.activeFallbackDrawer) return;
    const drawer = state.activeFallbackDrawer.el;
    state.activeFallbackDrawer = null;
    dismissAnimatedEl(drawer, { immediate, durationMs: 160 });
  }

  function openFallbackSidePreview(uri, { openSearch = false } = {}) {
    closeFallbackDrawer(true);
    const drawer = el('aside', {
      className: 'aglg-fallback-drawer',
      'data-aglg-root': 'fallback-drawer',
      'aria-label': `预览 ${getFileBaseName(uri)}`
    });
    const viewer = buildDocumentViewer(uri, {
      showClose: true,
      onClose: closeFallbackDrawer,
      autoOpenSearch: openSearch
    });
    drawer.append(viewer.el);
    document.body.append(drawer);
    state.activeFallbackDrawer = { el: drawer, uri };
  }

