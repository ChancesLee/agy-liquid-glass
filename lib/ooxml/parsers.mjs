import { basename, extname, join } from 'node:path';
import {
  collectDescendants,
  extractZipEntry,
  findChild,
  findChildren,
  getAllText,
  getAttr,
  parseXmlTree,
  readZipIndex
} from './zip-xml.mjs';

export const MAX_DOCX_MEDIA_BYTES = 2 * 1024 * 1024;
export const MAX_DOCX_MEDIA_COUNT = 40;
export const MAX_PPTX_MEDIA_COUNT = 40;
export const MAX_XLSX_ROWS = 500;
export const MAX_XLSX_COLS = 50;

export const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.bmp']);

export const MIME_MAP = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
  ['.ico', 'image/x-icon'],
  ['.bmp', 'image/bmp'],
  ['.pdf', 'application/pdf'],
  ['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['.doc', 'application/msword'],
  ['.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['.xls', 'application/vnd.ms-excel'],
  ['.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ['.ppt', 'application/vnd.ms-powerpoint'],
  ['.rtf', 'application/rtf'],
  ['.odt', 'application/vnd.oasis.opendocument.text'],
  ['.json', 'application/json'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.md', 'text/markdown; charset=utf-8'],
  ['.csv', 'text/csv; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8']
]);

export function mediaBufferToDataUrl(buf, entryName) {
  const ext = extname(entryName).toLowerCase();
  const mime = MIME_MAP.get(ext) || 'application/octet-stream';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function resolveRelsTarget(baseDir, target) {
  if (!target) return '';
  if (target.startsWith('/')) return target.replace(/^\/+/, '');
  const joined = join(baseDir, target).replace(/\\/g, '/');
  const parts = [];
  for (const seg of joined.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function parseRelsMap(relsXml, baseDir = 'word') {
  const map = new Map();
  if (!relsXml) return map;
  const tree = parseXmlTree(relsXml);
  for (const rel of collectDescendants(tree, 'Relationship')) {
    const id = rel.attrs.Id;
    const target = rel.attrs.Target || '';
    const mode = rel.attrs.TargetMode || '';
    const type = rel.attrs.Type || '';
    if (!id) continue;
    map.set(id, {
      id,
      type,
      target: mode === 'External' ? target : resolveRelsTarget(baseDir, target),
      external: mode === 'External'
    });
  }
  return map;
}

// ---------------------------------------------------------------------------
// DOCX Parser
// ---------------------------------------------------------------------------
function parseDocxStyles(stylesXml) {
  const styles = new Map();
  if (!stylesXml) return styles;
  const tree = parseXmlTree(stylesXml);
  for (const st of collectDescendants(tree, 'style')) {
    const styleId = getAttr(st, 'styleId');
    if (!styleId) continue;
    const nameEl = findChild(st, 'name');
    const name = getAttr(nameEl, 'val') || '';
    const pPr = findChild(st, 'pPr');
    const outlineLvl = pPr ? findChild(pPr, 'outlineLvl') : null;
    const lvlRaw = outlineLvl ? Number(getAttr(outlineLvl, 'val')) : NaN;
    styles.set(styleId, { name, outlineLevel: Number.isFinite(lvlRaw) ? lvlRaw : null });
  }
  return styles;
}

function parseDocxNumbering(numXml) {
  const numMap = new Map();
  if (!numXml) return numMap;
  const tree = parseXmlTree(numXml);
  const absFormats = new Map();
  for (const abs of collectDescendants(tree, 'abstractNum')) {
    const absId = getAttr(abs, 'abstractNumId');
    if (!absId) continue;
    const lvls = new Map();
    for (const lvl of findChildren(abs, 'lvl')) {
      const ilvl = getAttr(lvl, 'ilvl') || '0';
      const fmtEl = findChild(lvl, 'numFmt');
      const fmt = getAttr(fmtEl, 'val') || 'bullet';
      lvls.set(ilvl, fmt === 'bullet' ? 'bullet' : 'ordered');
    }
    absFormats.set(absId, lvls);
  }
  for (const num of collectDescendants(tree, 'num')) {
    const numId = getAttr(num, 'numId');
    const absRef = findChild(num, 'abstractNumId');
    const absId = getAttr(absRef, 'val');
    if (numId && absId && absFormats.has(absId)) {
      numMap.set(numId, absFormats.get(absId));
    }
  }
  return numMap;
}

function extractRunStyle(rPr) {
  if (!rPr) return {};
  const style = {};
  const b = findChild(rPr, 'b');
  if (b && getAttr(b, 'val') !== '0' && getAttr(b, 'val') !== 'false') style.bold = true;
  const i = findChild(rPr, 'i');
  if (i && getAttr(i, 'val') !== '0' && getAttr(i, 'val') !== 'false') style.italic = true;
  const u = findChild(rPr, 'u');
  if (u && getAttr(u, 'val') !== 'none') style.underline = true;
  const strike = findChild(rPr, 'strike') || findChild(rPr, 'dstrike');
  if (strike && getAttr(strike, 'val') !== '0' && getAttr(strike, 'val') !== 'false') style.strike = true;
  const color = findChild(rPr, 'color');
  const colorVal = getAttr(color, 'val');
  if (colorVal && colorVal !== 'auto' && /^[0-9a-fA-F]{6}$/.test(colorVal)) {
    style.color = `#${colorVal}`;
  }
  return style;
}

function parseDocxRun(rNode, href, mediaCtx) {
  const rPr = findChild(rNode, 'rPr');
  const style = extractRunStyle(rPr);
  const runs = [];
  const images = [];
  let textAcc = '';

  const flushText = () => {
    if (!textAcc) return;
    runs.push({
      text: textAcc,
      ...(style.bold ? { bold: true } : {}),
      ...(style.italic ? { italic: true } : {}),
      ...(style.underline ? { underline: true } : {}),
      ...(style.strike ? { strike: true } : {}),
      ...(style.color ? { color: style.color } : {}),
      ...(href ? { href } : {})
    });
    textAcc = '';
  };

  for (const child of rNode.children || []) {
    const ln = child.localTag;
    if (ln === 't' || ln === 'delText' || ln === 'instrText') {
      if (ln !== 'instrText') textAcc += getAllText(child);
    } else if (ln === 'tab') {
      textAcc += '    ';
    } else if (ln === 'br' || ln === 'cr') {
      textAcc += '\n';
    } else if (ln === 'drawing' || ln === 'pict') {
      flushText();
      const blips = collectDescendants(child, 'blip');
      for (const blip of blips) {
        const embedId = getAttr(blip, 'embed') || getAttr(blip, 'link');
        if (embedId && mediaCtx.resolveImage) {
          const img = mediaCtx.resolveImage(embedId);
          if (img) images.push(img);
        }
      }
      const imagedata = collectDescendants(child, 'imagedata');
      for (const imd of imagedata) {
        const rid = getAttr(imd, 'id');
        if (rid && mediaCtx.resolveImage) {
          const img = mediaCtx.resolveImage(rid);
          if (img) images.push(img);
        }
      }
    }
  }
  flushText();
  return { runs, images };
}

function parseDocxParagraph(pNode, ctx) {
  const pPr = findChild(pNode, 'pPr');
  let level = null;
  let align = null;
  let listLevel = null;
  let listType = null;
  let isHr = false;

  if (pPr) {
    const pStyle = findChild(pPr, 'pStyle');
    const styleVal = getAttr(pStyle, 'val') || '';
    const styleInfo = ctx.styles.get(styleVal);
    const styleName = (styleInfo?.name || styleVal || '').toLowerCase();

    if (/^title$/i.test(styleName) || styleVal === 'Title') {
      level = 1;
    } else if (/^subtitle$/i.test(styleName) || styleVal === 'Subtitle') {
      level = 2;
    } else {
      const hm = styleName.match(/heading\s*([1-6])|标题\s*([1-6])|^h([1-6])$/i)
        || styleVal.match(/heading\s*([1-6])|^h([1-6])$/i);
      if (hm) {
        level = Number(hm[1] || hm[2] || hm[3]);
      } else if (styleInfo?.outlineLevel !== null && styleInfo?.outlineLevel !== undefined && styleInfo.outlineLevel <= 5) {
        level = styleInfo.outlineLevel + 1;
      }
    }

    const jc = findChild(pPr, 'jc');
    const jcVal = getAttr(jc, 'val');
    if (jcVal === 'center' || jcVal === 'right' || jcVal === 'both' || jcVal === 'left') {
      align = jcVal === 'both' ? 'justify' : jcVal;
    }

    const numPr = findChild(pPr, 'numPr');
    if (numPr) {
      const ilvlEl = findChild(numPr, 'ilvl');
      const numIdEl = findChild(numPr, 'numId');
      const ilvl = getAttr(ilvlEl, 'val') || '0';
      const numId = getAttr(numIdEl, 'val');
      if (numId && numId !== '0') {
        listLevel = Math.min(4, Math.max(0, Number(ilvl) || 0));
        listType = ctx.numbering.get(numId)?.get(ilvl) || 'bullet';
      }
    }

    const pBdr = findChild(pPr, 'pBdr');
    if (pBdr && findChild(pBdr, 'bottom') && !getAllText(pNode).trim()) {
      isHr = true;
    }
  }

  const runs = [];
  const images = [];
  for (const child of pNode.children || []) {
    const ln = child.localTag;
    if (ln === 'r') {
      const res = parseDocxRun(child, null, ctx);
      runs.push(...res.runs);
      images.push(...res.images);
    } else if (ln === 'hyperlink') {
      const rId = getAttr(child, 'id');
      const rel = rId ? ctx.rels.get(rId) : null;
      const href = rel?.external ? rel.target : undefined;
      for (const hr of findChildren(child, 'r')) {
        const res = parseDocxRun(hr, href, ctx);
        runs.push(...res.runs);
        images.push(...res.images);
      }
    } else if (ln === 'ins' || ln === 'smartTag' || ln === 'sdt') {
      for (const r of collectDescendants(child, 'r')) {
        const res = parseDocxRun(r, null, ctx);
        runs.push(...res.runs);
        images.push(...res.images);
      }
    }
  }

  return { level, align, listLevel, listType, isHr, runs, images };
}

function mergeAdjacentRuns(runs) {
  const merged = [];
  for (const r of runs) {
    if (!r.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev
      && prev.bold === r.bold
      && prev.italic === r.italic
      && prev.underline === r.underline
      && prev.strike === r.strike
      && prev.color === r.color
      && prev.href === r.href
    ) {
      prev.text += r.text;
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

export function parseDocxBuffer(buf, filePath, size) {
  const zipIndex = readZipIndex(buf);
  const docBuf = extractZipEntry(buf, zipIndex, 'word/document.xml');
  if (!docBuf) throw new Error('DOCX 中未找到 word/document.xml');

  const rels = parseRelsMap(extractZipEntry(buf, zipIndex, 'word/_rels/document.xml.rels')?.toString('utf8'), 'word');
  const styles = parseDocxStyles(extractZipEntry(buf, zipIndex, 'word/styles.xml')?.toString('utf8'));
  const numbering = parseDocxNumbering(extractZipEntry(buf, zipIndex, 'word/numbering.xml')?.toString('utf8'));

  const mediaCache = new Map();
  let mediaCount = 0;
  const resolveImage = rId => {
    const rel = rels.get(rId);
    if (!rel || rel.external || !rel.target) return null;
    if (mediaCache.has(rel.target)) return mediaCache.get(rel.target);
    if (mediaCount >= MAX_DOCX_MEDIA_COUNT) return null;
    const ext = extname(rel.target).toLowerCase();
    if (!IMAGE_EXTS.has(ext)) return null;
    const meta = zipIndex.get(rel.target);
    if (!meta || meta.uncompSize > MAX_DOCX_MEDIA_BYTES) return null;
    const mBuf = extractZipEntry(buf, zipIndex, rel.target);
    if (!mBuf || mBuf.length > MAX_DOCX_MEDIA_BYTES) return null;
    mediaCount += 1;
    const imgObj = {
      type: 'image',
      src: mediaBufferToDataUrl(mBuf, rel.target),
      alt: basename(rel.target)
    };
    mediaCache.set(rel.target, imgObj);
    return imgObj;
  };

  const ctx = { rels, styles, numbering, resolveImage };
  const tree = parseXmlTree(docBuf.toString('utf8'));
  const body = collectDescendants(tree, 'body')[0];
  const blocks = [];
  const plainLines = [];
  let paraCount = 0;
  let tableCount = 0;
  let imageCount = 0;

  if (body) {
    for (const child of body.children || []) {
      const ln = child.localTag;
      if (ln === 'p') {
        const parsed = parseDocxParagraph(child, ctx);
        const runs = mergeAdjacentRuns(parsed.runs);
        const text = runs.map(r => r.text).join('');
        if (parsed.isHr) {
          blocks.push({ type: 'hr' });
        } else if (text.trim()) {
          paraCount += 1;
          plainLines.push(text);
          if (parsed.level) {
            blocks.push({
              type: 'heading',
              level: parsed.level,
              ...(parsed.align ? { align: parsed.align } : {}),
              runs
            });
          } else {
            blocks.push({
              type: 'paragraph',
              ...(parsed.align ? { align: parsed.align } : {}),
              ...(parsed.listLevel !== null ? { listLevel: parsed.listLevel, listType: parsed.listType } : {}),
              runs
            });
          }
        }
        for (const img of parsed.images) {
          imageCount += 1;
          blocks.push(img);
        }
      } else if (ln === 'tbl') {
        const rows = [];
        const trs = findChildren(child, 'tr');
        for (let rIdx = 0; rIdx < trs.length; rIdx++) {
          const tr = trs[rIdx];
          const trPr = findChild(tr, 'trPr');
          const isHeaderRow = rIdx === 0 || Boolean(trPr && findChild(trPr, 'tblHeader'));
          const cells = [];
          for (const tc of findChildren(tr, 'tc')) {
            const tcPr = findChild(tc, 'tcPr');
            const gridSpanEl = tcPr ? findChild(tcPr, 'gridSpan') : null;
            const colSpan = Math.max(1, Number(getAttr(gridSpanEl, 'val')) || 1);
            const cellRuns = [];
            const cellParas = findChildren(tc, 'p');
            for (let pIdx = 0; pIdx < cellParas.length; pIdx++) {
              const pRes = parseDocxParagraph(cellParas[pIdx], ctx);
              const merged = mergeAdjacentRuns(pRes.runs);
              if (pIdx > 0 && cellRuns.length > 0 && merged.length > 0) {
                cellRuns.push({ text: '\n' });
              }
              cellRuns.push(...merged);
            }
            cells.push({
              runs: cellRuns,
              ...(colSpan > 1 ? { colSpan } : {}),
              ...(isHeaderRow ? { isHeader: true } : {})
            });
          }
          if (cells.length > 0) {
            rows.push({ cells });
            plainLines.push(cells.map(c => c.runs.map(r => r.text).join('').replace(/\n+/g, ' ')).join('\t'));
          }
        }
        if (rows.length > 0) {
          tableCount += 1;
          blocks.push({ type: 'table', rows });
        }
      }
    }
  }

  return {
    kind: 'docx',
    name: basename(filePath),
    path: filePath,
    size,
    blocks,
    plainText: plainLines.join('\n'),
    stats: {
      paragraphs: paraCount,
      tables: tableCount,
      images: imageCount
    }
  };
}

// ---------------------------------------------------------------------------
// XLSX Parser
// ---------------------------------------------------------------------------
function colLettersToIndex(letters) {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function parseSharedStrings(xmlStr) {
  if (!xmlStr) return [];
  const tree = parseXmlTree(xmlStr);
  const strings = [];
  for (const si of collectDescendants(tree, 'si')) {
    const tDirect = findChildren(si, 't');
    if (tDirect.length > 0) {
      strings.push(tDirect.map(getAllText).join(''));
    } else {
      const rNodes = findChildren(si, 'r');
      strings.push(rNodes.map(r => findChildren(r, 't').map(getAllText).join('')).join(''));
    }
  }
  return strings;
}

function countXmlOpenTags(xmlStr, tagName) {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}(?:\\s|>)`, 'g');
  let count = 0;
  while (re.exec(xmlStr) !== null) count++;
  return count;
}

export function parseXlsxBuffer(buf, filePath, size) {
  const zipIndex = readZipIndex(buf);

  const sharedStrings = parseSharedStrings(extractZipEntry(buf, zipIndex, 'xl/sharedStrings.xml')?.toString('utf8'));
  const wbBuf = extractZipEntry(buf, zipIndex, 'xl/workbook.xml');
  const wbRels = parseRelsMap(extractZipEntry(buf, zipIndex, 'xl/_rels/workbook.xml.rels')?.toString('utf8'), 'xl');

  const sheetDefs = [];
  if (wbBuf) {
    const wbTree = parseXmlTree(wbBuf.toString('utf8'));
    for (const sh of collectDescendants(wbTree, 'sheet')) {
      const name = sh.attrs.name || `Sheet ${sheetDefs.length + 1}`;
      const rId = getAttr(sh, 'id');
      const rel = rId ? wbRels.get(rId) : null;
      if (rel?.target && zipIndex.has(rel.target)) {
        sheetDefs.push({ name, entryName: rel.target });
      }
    }
  }
  if (sheetDefs.length === 0) {
    const fallbackNames = [...zipIndex.keys()]
      .filter(n => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    fallbackNames.forEach((entryName, i) => {
      sheetDefs.push({ name: `Sheet ${i + 1}`, entryName });
    });
  }

  const sheets = [];
  const plainChunks = [];

  for (const def of sheetDefs) {
    const shBuf = extractZipEntry(buf, zipIndex, def.entryName);
    if (!shBuf) continue;
    const shXml = shBuf.toString('utf8');
    const shTree = parseXmlTree(shXml, { maxTopLevelTag: 'row', maxTopLevelCount: MAX_XLSX_ROWS });
    const xmlRows = collectDescendants(shTree, 'row');
    const totalRows = shTree.truncated ? countXmlOpenTags(shXml, 'row') : xmlRows.length;
    let totalCols = 0;
    const rawGrid = [];
    let truncated = Boolean(shTree.truncated) || totalRows > MAX_XLSX_ROWS;

    for (let rIdx = 0; rIdx < Math.min(xmlRows.length, MAX_XLSX_ROWS); rIdx++) {
      const rowNode = xmlRows[rIdx];
      const rowValues = [];
      let fallbackCol = 0;
      for (const cNode of findChildren(rowNode, 'c')) {
        const ref = cNode.attrs.r || '';
        const colMatch = ref.match(/^([A-Z]+)/i);
        const colIdx = colMatch ? colLettersToIndex(colMatch[1].toUpperCase()) : fallbackCol;
        fallbackCol = colIdx + 1;
        totalCols = Math.max(totalCols, colIdx + 1);
        if (colIdx >= MAX_XLSX_COLS) {
          truncated = true;
          continue;
        }

        const t = cNode.attrs.t || '';
        let val = '';
        if (t === 's') {
          const v = findChild(cNode, 'v');
          const sIdx = Number(getAllText(v));
          val = Number.isInteger(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length ? sharedStrings[sIdx] : '';
        } else if (t === 'inlineStr') {
          const isEl = findChild(cNode, 'is');
          val = getAllText(isEl);
        } else if (t === 'b') {
          const v = getAllText(findChild(cNode, 'v'));
          val = v === '1' ? 'TRUE' : 'FALSE';
        } else {
          val = getAllText(findChild(cNode, 'v'));
        }
        rowValues[colIdx] = val;
      }
      rawGrid.push(rowValues);
    }

    const cappedCols = Math.min(totalCols, MAX_XLSX_COLS);
    const normalizedRows = rawGrid.map(row => {
      const out = new Array(cappedCols);
      for (let c = 0; c < cappedCols; c++) {
        out[c] = row[c] !== undefined ? String(row[c]) : '';
      }
      return out;
    });

    sheets.push({
      name: def.name,
      rows: normalizedRows,
      totalRows,
      totalCols,
      truncated
    });

    plainChunks.push(`[${def.name}]\n${normalizedRows.map(r => r.join('\t')).join('\n')}`);
  }

  return {
    kind: 'xlsx',
    name: basename(filePath),
    path: filePath,
    size,
    sheets,
    plainText: plainChunks.join('\n\n')
  };
}

// ---------------------------------------------------------------------------
// PPTX Parser
// ---------------------------------------------------------------------------
export function parsePptxBuffer(buf, filePath, size) {
  const zipIndex = readZipIndex(buf);

  const slideNames = [...zipIndex.keys()]
    .filter(n => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  const slides = [];
  const plainChunks = [];
  let mediaCount = 0;

  for (let i = 0; i < slideNames.length; i++) {
    const slideName = slideNames[i];
    const slideBuf = extractZipEntry(buf, zipIndex, slideName);
    if (!slideBuf) continue;

    const numMatch = slideName.match(/slide(\d+)\.xml/i);
    const slideNum = numMatch ? Number(numMatch[1]) : i + 1;
    const relsName = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
    const rels = parseRelsMap(extractZipEntry(buf, zipIndex, relsName)?.toString('utf8'), 'ppt/slides');

    const tree = parseXmlTree(slideBuf.toString('utf8'));
    let title = '';
    const paragraphs = [];
    const tables = [];
    const images = [];

    for (const sp of collectDescendants(tree, 'sp')) {
      const nvSpPr = findChild(sp, 'nvSpPr');
      const nvPr = nvSpPr ? findChild(nvSpPr, 'nvPr') : null;
      const ph = nvPr ? findChild(nvPr, 'ph') : null;
      const phType = getAttr(ph, 'type') || '';
      const isTitle = phType === 'title' || phType === 'ctrTitle';

      const txBody = findChild(sp, 'txBody');
      if (!txBody) continue;
      for (const p of findChildren(txBody, 'p')) {
        const text = collectDescendants(p, 't').map(getAllText).join('').trim();
        if (!text) continue;
        if (isTitle && !title) title = text;
        else paragraphs.push(text);
      }
    }

    for (const tbl of collectDescendants(tree, 'tbl')) {
      const rows = [];
      for (const tr of findChildren(tbl, 'tr')) {
        const row = [];
        for (const tc of findChildren(tr, 'tc')) {
          const text = collectDescendants(tc, 't').map(getAllText).join(' ').trim();
          row.push(text);
        }
        if (row.length) rows.push(row);
      }
      if (rows.length) tables.push(rows);
    }

    const seenImg = new Set();
    for (const blip of collectDescendants(tree, 'blip')) {
      if (mediaCount >= MAX_PPTX_MEDIA_COUNT) break;
      const rId = getAttr(blip, 'embed') || getAttr(blip, 'link');
      const rel = rId ? rels.get(rId) : null;
      if (!rel || rel.external || !rel.target || seenImg.has(rel.target)) continue;
      if (!IMAGE_EXTS.has(extname(rel.target).toLowerCase())) continue;
      const meta = zipIndex.get(rel.target);
      if (!meta || meta.uncompSize > MAX_DOCX_MEDIA_BYTES) continue;
      const mBuf = extractZipEntry(buf, zipIndex, rel.target);
      if (!mBuf || mBuf.length > MAX_DOCX_MEDIA_BYTES) continue;
      seenImg.add(rel.target);
      mediaCount += 1;
      images.push({
        src: mediaBufferToDataUrl(mBuf, rel.target),
        alt: basename(rel.target)
      });
    }

    slides.push({
      index: slideNum,
      title,
      paragraphs,
      tables,
      images
    });

    const lines = [`--- 第 ${slideNum} 页${title ? `：${title}` : ''} ---`, ...paragraphs];
    for (const tbl of tables) {
      lines.push(...tbl.map(r => r.join('\t')));
    }
    plainChunks.push(lines.join('\n'));
  }

  return {
    kind: 'pptx',
    name: basename(filePath),
    path: filePath,
    size,
    slides,
    plainText: plainChunks.join('\n\n')
  };
}
