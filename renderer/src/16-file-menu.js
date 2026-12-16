  // ---------------------------------------------------------------------------
  // Context Menu Actions & Liquid Glass Menu (Figure 2)
  // ---------------------------------------------------------------------------
  async function imageUrlToPngBlob(src) {
    if (!src) throw new Error('未找到图片源');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise((resolvePromise, rejectPromise) => {
      img.onload = resolvePromise;
      img.onerror = () => rejectPromise(new Error('加载图片失败'));
      img.src = src;
    });
    const w = Math.max(1, img.naturalWidth || img.width || 1);
    const h = Math.max(1, img.naturalHeight || img.height || 1);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建图片画布');
    ctx.drawImage(img, 0, 0, w, h);
    return new Promise((resolvePromise, rejectPromise) => {
      canvas.toBlob(blob => {
        if (blob) resolvePromise(blob);
        else rejectPromise(new Error('图片编码失败'));
      }, 'image/png');
    });
  }

  async function runCopyImageAction(fileTarget) {
    const uri = fileTarget?.uri || '';
    let src = fileTarget?.imgSrc || '';
    try {
      if (!src && uri) {
        const preview = await callHost('file.preview', { uri });
        if (preview?.kind === 'image' && preview.dataUrl) {
          src = preview.dataUrl;
        }
      }
      if (src && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        try {
          const pngBlob = await imageUrlToPngBlob(src);
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
          showToast('已复制图片');
          return;
        } catch {}
      }
      if (uri) {
        await callHost('file.copy', { uri, mode: 'image' });
        showToast('已复制图片');
        return;
      }
      showToast('复制图片失败', true);
    } catch (err) {
      showToast(err?.message || '复制图片失败', true);
    }
  }

  async function runCopyFileAction(uri) {
    try {
      const res = await callHost('file.copy', { uri, mode: 'file' });
      showToast(res?.name ? `已复制文件 ${res.name}` : '已复制文件');
    } catch (err) {
      showToast(err?.message || '复制文件失败', true);
    }
  }

  async function runDownloadImageDataAction(imgSrc, fallbackName = '') {
    try {
      const res = await fetch(imgSrc);
      if (!res.ok) throw new Error(`下载失败 (${res.status})`);
      const blob = await res.blob();
      const mimeExt = (blob.type || '').split('/')[1]?.split(';')[0]?.split('+')[0] || 'png';
      const ext = mimeExt === 'jpeg' ? 'jpg' : mimeExt;
      const base = String(fallbackName || '').replace(/[\\/:*?"<>|]/g, '_').trim();
      const fileName = base ? (/\.[a-z0-9]+$/i.test(base) ? base : `${base}.${ext}`) : `image.${ext}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      showToast(`已开始下载 ${fileName}`);
    } catch (err) {
      showToast(err?.message || '下载图片失败', true);
    }
  }

  async function runCopyContentAction(uri) {
    try {
      const res = await callHost('file.readText', { uri });
      const ok = await writeClipboardText(res?.text || '');
      showToast(ok ? (res?.truncated ? '已复制前 2 MB 文本内容' : '已复制内容') : '写入剪贴板失败', !ok);
    } catch (err) {
      showToast(err?.message || '复制内容失败', true);
    }
  }

  async function runDownloadAction(uri) {
    try {
      const res = await callHost('file.download', { uri });
      if (res?.mode === 'blob' && res.base64) {
        const binStr = atob(res.base64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        const blob = new Blob([bytes], { type: res.mime || 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.name || getFileBaseName(uri) || 'download';
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        showToast(`已开始下载 ${a.download}`);
      } else if (res?.mode === 'saved') {
        showToast(`已保存到下载目录：${res.name}`);
      } else {
        showToast('下载失败', true);
      }
    } catch (err) {
      showToast(err?.message || '下载文件失败', true);
    }
  }

  async function runCopyPathAction(uri) {
    const filePath = decodeFileUriToPath(uri) || uri;
    const ok = await writeClipboardText(filePath);
    showToast(ok ? '已复制路径' : '复制路径失败', !ok);
  }

  async function runRevealAction(uri) {
    try {
      await callHost('file.reveal', { uri });
    } catch (err) {
      showToast(err?.message || '打开所在文件夹失败', true);
    }
  }

  function makeMenuIcon(kind) {
    if (kind === 'copy_image') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('rect', { x: '3.2', y: '4', width: '13.6', height: '12', rx: '2' }),
        svgEl('circle', { cx: '7.4', cy: '8.2', r: '1.2' }),
        svgEl('path', { d: 'm4.5 14.5 3.6-3.6 2.5 2.5 2.1-2.1 2.8 3.2' })
      );
    }
    if (kind === 'copy_file') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('rect', { x: '6.5', y: '3.2', width: '9.8', height: '11.6', rx: '1.8' }),
        svgEl('path', { d: 'M4 6.8v8.4A1.6 1.6 0 0 0 5.6 16.8h7.2' })
      );
    }
    if (kind === 'copy_content') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M7 4.5h6.5L16.5 7.5V14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 14V6A1.5 1.5 0 0 1 7 4.5Z' }),
        svgEl('path', { d: 'M13 4.5V7.5h3.5' }),
        svgEl('path', { d: 'M3.5 8v8a1.5 1.5 0 0 0 1.5 1.5h7.5' })
      );
    }
    if (kind === 'download') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('path', { d: 'M10 3.2v9.3' }),
        svgEl('path', { d: 'M6.5 9.3 10 12.8l3.5-3.5' }),
        svgEl('path', { d: 'M3.8 14.2v1.6a1.4 1.4 0 0 0 1.4 1.4h9.6a1.4 1.4 0 0 0 1.4-1.4v-1.6' })
      );
    }
    if (kind === 'copy_path') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('rect', { x: '6.5', y: '3.2', width: '9', height: '11.2', rx: '1.6' }),
        svgEl('path', { d: 'M4.2 6.8v8.4a1.6 1.6 0 0 0 1.6 1.6H12' })
      );
    }
    if (kind === 'search') {
      return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
        svgEl('circle', { cx: '8.8', cy: '8.8', r: '5.2' }),
        svgEl('path', { d: 'm12.8 12.8 3.8 3.8' })
      );
    }
    if (detectOsPlatform() === 'macos') {
      return svgEl('svg', { viewBox: '0 0 512 512', width: '16', height: '16', 'aria-hidden': 'true', className: 'aglg-finder-icon' },
        svgEl('defs', {},
          svgEl('linearGradient', { id: 'aglg-finder-a', x2: '0', y1: '100%' },
            svgEl('stop', { offset: '0', 'stop-color': '#1e73f2' }),
            svgEl('stop', { offset: '1', 'stop-color': '#19d3fd' })
          ),
          svgEl('linearGradient', { id: 'aglg-finder-b', x2: '0', y1: '100%' },
            svgEl('stop', { offset: '0', 'stop-color': '#dbe9f4' }),
            svgEl('stop', { offset: '1', 'stop-color': '#f7f6f6' })
          )
        ),
        svgEl('rect', { width: '512', height: '512', rx: '15%', fill: 'url(#aglg-finder-a)' }),
        svgEl('path', { fill: 'url(#aglg-finder-b)', d: 'M435.2 0H274.4c-21.2 49.2-59.2 129.6-60.8 283.4a9.9 9.9 0 0010 10.1h58.7a9.9 9.9 0 019.9 10.2A933.3 933.3 0 00311.3 512h123.9a76.8 76.8 0 0076.8-76.8V76.8A76.8 76.8 0 00435.2 0z' }),
        svgEl('path', { fill: 'none', stroke: '#000000', 'stroke-linecap': 'round', 'stroke-width': '24', d: 'M371 149v34m-229-34v34m263.4 147.2a215.2 215.2 0 01-298.8 0' })
      );
    }
    return svgEl('svg', { viewBox: '0 0 20 20', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M3 5.5A1.5 1.5 0 0 1 4.5 4h3.8l1.6 1.8h5.6A1.5 1.5 0 0 1 17 7.3v7.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5v-9Z' })
    );
  }

  function closeFileMenu(immediate = false) {
    if (!state.activeFileMenu) return;
    const fm = state.activeFileMenu;
    state.activeFileMenu = null;
    fm.cleanup?.();
    dismissAnimatedEl(fm.el, { immediate, durationMs: 130 });
  }

  function positionFileMenu(menuEl, clientX, clientY, anchorEl = null) {
    const pad = 10;
    let x = clientX;
    let y = clientY;
    // Windows keyboard ContextMenu / Shift+F10 dispatches (0, 0); anchor to target element
    if ((!x && !y) && anchorEl?.getBoundingClientRect) {
      const aRect = anchorEl.getBoundingClientRect();
      if (aRect.width > 0 || aRect.height > 0) {
        x = aRect.left + Math.min(24, aRect.width / 2);
        y = aRect.bottom + 4;
      }
    }
    const menuW = menuEl.offsetWidth || 200;
    const menuH = menuEl.offsetHeight || 160;
    let left = x + 2;
    let top = y + 2;
    if (left + menuW > window.innerWidth - pad) {
      left = Math.max(pad, x - menuW - 2);
    }
    if (top + menuH > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - menuH - pad);
    }
    const finalLeft = Math.max(pad, Math.round(left));
    const finalTop = Math.max(pad, Math.round(top));
    menuEl.style.left = `${finalLeft}px`;
    menuEl.style.top = `${finalTop}px`;
    const originX = finalLeft < x ? 'right' : 'left';
    const originY = finalTop < y ? 'bottom' : 'top';
    menuEl.style.transformOrigin = `${originY} ${originX}`;
  }

  function openFileContextMenu(fileTarget, clientX, clientY) {
    closeFileMenu(true);
    closePopover();
    closeDropdown();

    const uri = fileTarget.uri || '';
    const hasLocalUri = Boolean(uri);
    const isImage = Boolean(fileTarget.isImage || (hasLocalUri && isImageUri(uri)));
    const openedAt = performance.now();
    const itemsDef = isImage
      ? [
          { id: 'copy_image', label: '复制图片', onRun: () => void runCopyImageAction(fileTarget) },
          ...(hasLocalUri ? [{ id: 'copy_file', label: '复制文件', onRun: () => void runCopyFileAction(uri) }] : []),
          {
            id: 'download',
            label: '下载图片',
            onRun: () => (hasLocalUri
              ? void runDownloadAction(uri)
              : void runDownloadImageDataAction(fileTarget.imgSrc, fileTarget.el?.getAttribute?.('alt') || ''))
          },
          ...(hasLocalUri ? [{ id: 'copy_path', label: '复制路径', onRun: () => void runCopyPathAction(uri) }] : []),
          ...(hasLocalUri ? [{ id: 'reveal', label: getRevealMenuLabel(), onRun: () => void runRevealAction(uri) }] : [])
        ]
      : [
          { id: 'copy_file', label: '复制文件', onRun: () => void runCopyFileAction(uri) },
          { id: 'copy_content', label: '复制文本内容', onRun: () => void runCopyContentAction(uri) },
          { id: 'download', label: '下载文件', onRun: () => void runDownloadAction(uri) },
          { id: 'copy_path', label: '复制路径', onRun: () => void runCopyPathAction(uri) },
          { id: 'search', label: '搜索', onRun: () => openFileInRightPanel(fileTarget, { openSearch: true }) },
          { id: 'reveal', label: getRevealMenuLabel(), onRun: () => void runRevealAction(uri) }
        ];

    const menuEl = el('div', {
      className: 'aglg-file-menu',
      'data-aglg-root': 'file-menu',
      role: 'menu',
      'aria-label': isImage && !hasLocalUri ? '图片操作' : `文件操作：${getFileBaseName(uri)}`
    });

    const itemBtns = new Map();
    for (const def of itemsDef) {
      const btn = el('button', {
        type: 'button',
        className: 'aglg-file-menu-item',
        role: 'menuitem',
        'data-action-id': def.id,
        onClick: e => {
          e.preventDefault();
          e.stopPropagation();
          if (btn.disabled) return;
          closeFileMenu();
          def.onRun();
        }
      },
        el('span', { className: 'aglg-file-menu-icon' }, makeMenuIcon(def.id)),
        el('span', { className: 'aglg-file-menu-label' }, def.label)
      );
      itemBtns.set(def.id, btn);
      menuEl.append(btn);
    }

    const onMenuKeyDown = e => {
      const activeBtns = [...itemBtns.values()].filter(b => !b.disabled);
      if (!activeBtns.length) return;
      const curIdx = activeBtns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeBtns[(curIdx + 1) % activeBtns.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeBtns[(curIdx - 1 + activeBtns.length) % activeBtns.length].focus();
      } else if (e.key === 'Enter' && curIdx >= 0) {
        e.preventDefault();
        activeBtns[curIdx].click();
      }
    };
    const onOutsidePointerDown = e => {
      if (menuEl.contains(e.target)) return;
      // Right-click or macOS Ctrl+click is handled by contextmenu (reopen or close)
      if (e.button === 2 || (e.button === 0 && e.ctrlKey)) return;
      closeFileMenu();
    };
    const onScroll = e => {
      if (performance.now() - openedAt < 220) return;
      const scroller = e.target;
      if (scroller && menuEl.contains(scroller)) return;
      if (
        scroller === document
        || scroller === document.documentElement
        || scroller === document.body
        || (scroller?.contains && fileTarget.el && scroller.contains(fileTarget.el))
      ) {
        closeFileMenu();
      }
    };
    const onBlur = () => {
      if (performance.now() - openedAt < 120) return;
      closeFileMenu();
    };
    menuEl.addEventListener('keydown', onMenuKeyDown);
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('blur', onBlur);

    document.body.append(menuEl);
    positionFileMenu(menuEl, clientX, clientY, fileTarget.el);
    const firstBtn = [...itemBtns.values()].find(b => !b.disabled);
    firstBtn?.focus?.({ preventScroll: true });

    state.activeFileMenu = {
      el: menuEl,
      uri,
      openedAt,
      cleanup: () => {
        menuEl.removeEventListener('keydown', onMenuKeyDown);
        document.removeEventListener('pointerdown', onOutsidePointerDown, true);
        window.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('blur', onBlur);
      }
    };

    if (hasLocalUri) {
      void callHost('file.stat', { uri }).then(st => {
        if (state.disposed || state.activeFileMenu?.el !== menuEl || !st) return;
        const removeMenuItem = id => {
          const btn = itemBtns.get(id);
          if (btn) {
            btn.remove();
            itemBtns.delete(id);
          }
        };
        if (!st.exists) {
          for (const id of ['copy_image', 'copy_file', 'copy_content', 'download', 'search', 'reveal']) {
            const btn = itemBtns.get(id);
            if (btn) {
              btn.disabled = true;
              btn.title = '文件不存在或已被移动';
            }
          }
        } else if (st.isDirectory) {
          removeMenuItem('copy_content');
          removeMenuItem('download');
          removeMenuItem('search');
        } else {
          if (!st.canCopyText) {
            removeMenuItem('copy_content');
          }
          if (st.previewKind === 'binary' || st.previewKind === 'pdf') {
            removeMenuItem('search');
          }
        }
        positionFileMenu(menuEl, clientX, clientY, fileTarget.el);
      }).catch(() => {});
    }
  }

  syncI18nState();
  runMount();
  void refreshActiveTelemetry();
  void refreshRunningProjects();
