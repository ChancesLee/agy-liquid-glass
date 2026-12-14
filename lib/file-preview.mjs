import { execFile, execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { inflateRawSync } from 'node:zlib';

const execFileAsync = promisify(execFile);

const MAX_ZIP_ENTRY_BYTES = 12 * 1024 * 1024;
const MAX_DOCX_MEDIA_BYTES = 2 * 1024 * 1024;
const MAX_DOCX_MEDIA_COUNT = 40;
const MAX_XLSX_ROWS = 500;
const MAX_XLSX_COLS = 50;
const MAX_TEXT_PREVIEW_BYTES = 512 * 1024;
const MAX_TEXT_COPY_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_PREVIEW_BYTES = 10 * 1024 * 1024;
const MAX_BLOB_DOWNLOAD_BYTES = 20 * 1024 * 1024;

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.bmp']);
const TEXT_EXTS = new Set([
  '.txt', '.md', '.markdown', '.mdx', '.json', '.jsonc', '.jsonl', '.yaml', '.yml', '.toml',
  '.xml', '.html', '.htm', '.css', '.scss', '.less', '.js', '.mjs', '.cjs', '.jsx', '.ts',
  '.tsx', '.mts', '.cts', '.py', '.pyi', '.rb', '.go', '.rs', '.java', '.kt', '.kts', '.swift',
  '.c', '.h', '.cpp', '.hpp', '.cc', '.cs', '.php', '.sh', '.bash', '.zsh', '.fish', '.ps1',
  '.sql', '.csv', '.tsv', '.ini', '.conf', '.cfg', '.env', '.log', '.gitignore', '.gitattributes',
  '.editorconfig', '.dockerfile', '.graphql', '.gql', '.proto', '.vue', '.svelte', '.astro'
]);

const MIME_MAP = new Map([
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

function stripLineSuffix(p) {
  return String(p || '').replace(/#.*$/, '');
}

/**
 * Normalize a file:// URI or local absolute path to a decoded local file path.
 * Returns null for non-local schemes (http/https/data/etc.) or empty values.
 */
export function uriToLocalPath(uriOrPath) {
  if (typeof uriOrPath !== 'string') return null;
  let raw = uriOrPath.trim();
  if (!raw) return null;

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    if (!/^file:\/\//i.test(raw)) return null;
    try {
      const u = new URL(raw);
      if (u.protocol !== 'file:') return null;
      u.hash = '';
      u.search = '';
      if (process.platform === 'win32' || /^\/[a-zA-Z]:/.test(u.pathname)) {
        if (process.platform === 'win32') {
          return fileURLToPath(u);
        }
        return decodeURIComponent(u.pathname).replace(/^\/([a-zA-Z]:)/, '$1');
      }
      return fileURLToPath(u);
    } catch {
      raw = raw.replace(/^file:\/\//i, '');
      raw = raw.split('#')[0].split('?')[0];
      try {
        raw = decodeURIComponent(raw);
      } catch {}
      if (/^\/[a-zA-Z]:/.test(raw)) raw = raw.slice(1);
      return raw || null;
    }
  }

  raw = stripLineSuffix(raw).split('?')[0];
  try {
    raw = decodeURIComponent(raw);
  } catch {}
  if (/^\/[a-zA-Z]:/.test(raw)) raw = raw.slice(1);
  if (isAbsolute(raw) || /^[a-zA-Z]:[\\/]/.test(raw)) {
    return raw;
  }
  return null;
}

function looksLikeTextFile(filePath) {
  let fd = null;
  try {
    fd = openSync(filePath, 'r');
    const sample = Buffer.alloc(4096);
    const bytesRead = readSync(fd, sample, 0, sample.length, 0);
    if (bytesRead === 0) return true;
    for (let i = 0; i < bytesRead; i++) {
      if (sample[i] === 0) return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try { closeSync(fd); } catch {}
    }
  }
}

function classifyPreviewKind(filePath, isFile, size) {
  if (!isFile) return 'binary';
  const ext = extname(filePath).toLowerCase();
  if (ext === '.docx') return 'docx';
  if (ext === '.xlsx') return 'xlsx';
  if (ext === '.pptx') return 'pptx';
  if (ext === '.doc' || ext === '.rtf' || ext === '.odt') return 'richtext';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (ext === '.pdf') return 'pdf';
  if (TEXT_EXTS.has(ext)) return 'text';
  if (size <= 2 * 1024 * 1024 && looksLikeTextFile(filePath)) return 'text';
  return 'binary';
}

/**
 * Inspect local file metadata and preview capabilities.
 */
export function statLocalFile(uriOrPath) {
  const filePath = uriToLocalPath(uriOrPath);
  if (!filePath) {
    return {
      exists: false,
      isFile: false,
      isDirectory: false,
      path: '',
      name: '',
      ext: '',
      size: 0,
      mtimeMs: 0,
      previewKind: 'binary',
      canCopyText: false
    };
  }
  const name = basename(filePath);
  const ext = extname(filePath).toLowerCase();
  if (!existsSync(filePath)) {
    return {
      exists: false,
      isFile: false,
      isDirectory: false,
      path: filePath,
      name,
      ext,
      size: 0,
      mtimeMs: 0,
      previewKind: 'binary',
      canCopyText: false
    };
  }
  const st = statSync(filePath);
  const isFile = st.isFile();
  const isDirectory = st.isDirectory();
  const previewKind = classifyPreviewKind(filePath, isFile, st.size);
  const canCopyText = Boolean(
    isFile && (previewKind === 'text' || previewKind === 'docx' || previewKind === 'xlsx' || previewKind === 'pptx' || previewKind === 'richtext')
  );
  return {
    exists: true,
    isFile,
    isDirectory,
    path: filePath,
    name,
    ext,
    size: st.size,
    mtimeMs: st.mtimeMs,
    previewKind,
    isImage: Boolean(isFile && previewKind === 'image'),
    canCopyFile: true,
    canCopyText
  };
}

// ---------------------------------------------------------------------------
// Minimal zero-dependency ZIP reader (node:zlib)
// ---------------------------------------------------------------------------
function findEocdOffset(buf) {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (
      buf[i] === 0x50
      && buf[i + 1] === 0x4b
      && buf[i + 2] === 0x05
      && buf[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
}

function readZipEntries(buf, filterFn) {
  const eocdOffset = findEocdOffset(buf);
  if (eocdOffset < 0) throw new Error('无效的 ZIP / Office 文档结构');
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (cdOffset >= buf.length) throw new Error('ZIP 中央目录偏移越界');

  const entries = new Map();
  let offset = cdOffset;
  for (let i = 0; i < totalEntries && offset + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buf.readUInt16LE(offset + 10);
    const compSize = buf.readUInt32LE(offset + 20);
    const uncompSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const entryName = buf.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;

    if (filterFn && !filterFn(entryName)) continue;
    if (uncompSize > MAX_ZIP_ENTRY_BYTES || compSize > MAX_ZIP_ENTRY_BYTES * 2) continue;
    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) continue;

    const slice = buf.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      data = Buffer.from(slice);
    } else if (method === 8) {
      data = inflateRawSync(slice, { maxOutputLength: MAX_ZIP_ENTRY_BYTES });
    } else {
      continue;
    }
    entries.set(entryName, data);
  }
  return entries;
}

// ---------------------------------------------------------------------------
// Minimal lightweight XML utilities
// ---------------------------------------------------------------------------
function decodeXmlEntities(str) {
  if (!str || !str.includes('&')) return str || '';
  return str.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (_, ent) => {
    if (ent === 'amp') return '&';
    if (ent === 'lt') return '<';
    if (ent === 'gt') return '>';
    if (ent === 'quot') return '"';
    if (ent === 'apos') return "'";
    if (ent.startsWith('#x') || ent.startsWith('#X')) {
      const cp = Number.parseInt(ent.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    }
    const cp = Number.parseInt(ent.slice(1), 10);
    return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
  });
}

function parseXmlAttrs(attrStr) {
  const attrs = {};
  if (!attrStr) return attrs;
  const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function parseXmlTree(xml) {
  const clean = String(xml || '').replace(/^\uFEFF/, '');
  const root = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const tokenRe = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<(\/?)([a-zA-Z0-9:_-]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(clean)) !== null) {
    if (m[1] !== undefined) {
      stack[stack.length - 1].children.push({ tag: '#text', text: m[1] });
      continue;
    }
    if (m[6] !== undefined) {
      const decoded = decodeXmlEntities(m[6]);
      if (decoded) {
        stack[stack.length - 1].children.push({ tag: '#text', text: decoded });
      }
      continue;
    }
    if (m[3]) {
      const isClose = m[2] === '/';
      const tag = m[3];
      const selfClose = m[5] === '/';
      if (isClose) {
        for (let i = stack.length - 1; i >= 1; i--) {
          if (stack[i].tag === tag) {
            stack.length = i;
            break;
          }
        }
      } else {
        const node = { tag, attrs: parseXmlAttrs(m[4]), children: [] };
        stack[stack.length - 1].children.push(node);
        if (!selfClose) stack.push(node);
      }
    }
  }
  return root;
}

function localTagName(tag) {
  if (!tag || tag === '#text' || tag === '#root') return tag;
  const idx = tag.indexOf(':');
  return idx >= 0 ? tag.slice(idx + 1) : tag;
}

function findChildren(node, name) {
  if (!node?.children) return [];
  return node.children.filter(c => localTagName(c.tag) === name);
}

function findChild(node, name) {
  if (!node?.children) return null;
  return node.children.find(c => localTagName(c.tag) === name) || null;
}

function collectDescendants(node, name, out = []) {
  if (!node?.children) return out;
  for (const child of node.children) {
    if (localTagName(child.tag) === name) out.push(child);
    if (child.children?.length) collectDescendants(child, name, out);
  }
  return out;
}

function getAttr(node, key) {
  if (!node?.attrs) return undefined;
  if (key in node.attrs) return node.attrs[key];
  const suffix = `:${key}`;
  for (const [k, v] of Object.entries(node.attrs)) {
    if (k.endsWith(suffix)) return v;
  }
  return undefined;
}

function getAllText(node) {
  if (!node) return '';
  if (node.tag === '#text') return node.text || '';
  let out = '';
  for (const child of node.children || []) {
    if (child.tag === '#text') out += child.text || '';
    else if (localTagName(child.tag) === 'tab') out += '\t';
    else if (localTagName(child.tag) === 'br' || localTagName(child.tag) === 'cr') out += '\n';
    else out += getAllText(child);
  }
  return out;
}

// ---------------------------------------------------------------------------
// DOCX Parser
// ---------------------------------------------------------------------------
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

function mediaBufferToDataUrl(buf, entryName) {
  const ext = extname(entryName).toLowerCase();
  const mime = MIME_MAP.get(ext) || 'application/octet-stream';
  return `data:${mime};base64,${buf.toString('base64')}`;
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
    const ln = localTagName(child.tag);
    if (ln === 't' || ln === 'delText' || ln === 'instrText') {
      if (ln !== 'instrText') textAcc += getAllText(child);
    } else if (ln === 'tab') {
      textAcc += '    ';
    } else if (ln === 'br' || ln === 'cr') {
      const brType = getAttr(child, 'type');
      textAcc += brType === 'page' ? '\n' : '\n';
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
    const ln = localTagName(child.tag);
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

function parseDocxBuffer(buf, filePath, size) {
  const entries = readZipEntries(buf, name => (
    name === 'word/document.xml'
    || name === 'word/_rels/document.xml.rels'
    || name === 'word/styles.xml'
    || name === 'word/numbering.xml'
    || name.startsWith('word/media/')
  ));

  const docBuf = entries.get('word/document.xml');
  if (!docBuf) throw new Error('DOCX 中未找到 word/document.xml');

  const rels = parseRelsMap(entries.get('word/_rels/document.xml.rels')?.toString('utf8'), 'word');
  const styles = parseDocxStyles(entries.get('word/styles.xml')?.toString('utf8'));
  const numbering = parseDocxNumbering(entries.get('word/numbering.xml')?.toString('utf8'));

  const mediaCache = new Map();
  let mediaCount = 0;
  const resolveImage = rId => {
    const rel = rels.get(rId);
    if (!rel || rel.external || !rel.target) return null;
    if (mediaCache.has(rel.target)) return mediaCache.get(rel.target);
    if (mediaCount >= MAX_DOCX_MEDIA_COUNT) return null;
    const mBuf = entries.get(rel.target);
    if (!mBuf || mBuf.length > MAX_DOCX_MEDIA_BYTES) return null;
    const ext = extname(rel.target).toLowerCase();
    if (!IMAGE_EXTS.has(ext)) return null;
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
      const ln = localTagName(child.tag);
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

function parseXlsxBuffer(buf, filePath, size) {
  const entries = readZipEntries(buf, name => (
    name === 'xl/workbook.xml'
    || name === 'xl/_rels/workbook.xml.rels'
    || name === 'xl/sharedStrings.xml'
    || /^xl\/worksheets\/sheet\d+\.xml$/i.test(name)
  ));

  const sharedStrings = parseSharedStrings(entries.get('xl/sharedStrings.xml')?.toString('utf8'));
  const wbBuf = entries.get('xl/workbook.xml');
  const wbRels = parseRelsMap(entries.get('xl/_rels/workbook.xml.rels')?.toString('utf8'), 'xl');

  const sheetDefs = [];
  if (wbBuf) {
    const wbTree = parseXmlTree(wbBuf.toString('utf8'));
    for (const sh of collectDescendants(wbTree, 'sheet')) {
      const name = sh.attrs.name || `Sheet ${sheetDefs.length + 1}`;
      const rId = getAttr(sh, 'id');
      const rel = rId ? wbRels.get(rId) : null;
      if (rel?.target && entries.has(rel.target)) {
        sheetDefs.push({ name, entryName: rel.target });
      }
    }
  }
  if (sheetDefs.length === 0) {
    const fallbackNames = [...entries.keys()]
      .filter(n => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    fallbackNames.forEach((entryName, i) => {
      sheetDefs.push({ name: `Sheet ${i + 1}`, entryName });
    });
  }

  const sheets = [];
  const plainChunks = [];

  for (const def of sheetDefs) {
    const shBuf = entries.get(def.entryName);
    if (!shBuf) continue;
    const shTree = parseXmlTree(shBuf.toString('utf8'));
    const xmlRows = collectDescendants(shTree, 'row');
    const totalRows = xmlRows.length;
    let totalCols = 0;
    const rawGrid = [];
    let truncated = totalRows > MAX_XLSX_ROWS;

    for (let rIdx = 0; rIdx < Math.min(totalRows, MAX_XLSX_ROWS); rIdx++) {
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
function parsePptxBuffer(buf, filePath, size) {
  const entries = readZipEntries(buf, name => (
    /^ppt\/slides\/slide\d+\.xml$/i.test(name)
    || /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/i.test(name)
    || name.startsWith('ppt/media/')
  ));

  const slideNames = [...entries.keys()]
    .filter(n => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  const slides = [];
  const plainChunks = [];

  for (let i = 0; i < slideNames.length; i++) {
    const slideName = slideNames[i];
    const numMatch = slideName.match(/slide(\d+)\.xml/i);
    const slideNum = numMatch ? Number(numMatch[1]) : i + 1;
    const relsName = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
    const rels = parseRelsMap(entries.get(relsName)?.toString('utf8'), 'ppt/slides');

    const tree = parseXmlTree(entries.get(slideName).toString('utf8'));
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
      const rId = getAttr(blip, 'embed') || getAttr(blip, 'link');
      const rel = rId ? rels.get(rId) : null;
      if (!rel || rel.external || !rel.target || seenImg.has(rel.target)) continue;
      const mBuf = entries.get(rel.target);
      if (!mBuf || mBuf.length > MAX_DOCX_MEDIA_BYTES) continue;
      if (!IMAGE_EXTS.has(extname(rel.target).toLowerCase())) continue;
      seenImg.add(rel.target);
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

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export function previewLocalFile(uriOrPath) {
  const st = statLocalFile(uriOrPath);
  if (!st.exists) {
    throw new Error('文件不存在或已被移动');
  }
  if (!st.isFile) {
    throw new Error('当前路径是文件夹，无法直接预览内容');
  }

  if (st.previewKind === 'docx') {
    const buf = readFileSync(st.path);
    return parseDocxBuffer(buf, st.path, st.size);
  }
  if (st.previewKind === 'xlsx') {
    const buf = readFileSync(st.path);
    return parseXlsxBuffer(buf, st.path, st.size);
  }
  if (st.previewKind === 'pptx') {
    const buf = readFileSync(st.path);
    return parsePptxBuffer(buf, st.path, st.size);
  }
  if (st.previewKind === 'richtext') {
    if (process.platform === 'darwin' && existsSync('/usr/bin/textutil')) {
      try {
        const txt = execFileSync('/usr/bin/textutil', ['-convert', 'txt', '-stdout', st.path], {
          encoding: 'utf8',
          maxBuffer: 8 * 1024 * 1024,
          timeout: 8000
        });
        const paragraphs = txt.split(/\r?\n/).map(l => l.trimEnd()).filter((l, idx, arr) => l || (idx > 0 && arr[idx - 1]));
        return {
          kind: 'richtext',
          name: st.name,
          path: st.path,
          size: st.size,
          paragraphs,
          plainText: txt
        };
      } catch (err) {
        return {
          kind: 'binary',
          name: st.name,
          path: st.path,
          size: st.size,
          ext: st.ext,
          message: `暂无法解析该富文本格式：${err?.message || '转换失败'}`
        };
      }
    }
    return {
      kind: 'binary',
      name: st.name,
      path: st.path,
      size: st.size,
      ext: st.ext,
      message: '当前平台暂不支持离线预览此旧版文档格式，可下载或在文件管理器中打开。'
    };
  }
  if (st.previewKind === 'text') {
    const truncated = st.size > MAX_TEXT_PREVIEW_BYTES;
    const readLen = Math.min(st.size, MAX_TEXT_PREVIEW_BYTES);
    const fd = openSync(st.path, 'r');
    try {
      const buf = Buffer.alloc(readLen);
      readSync(fd, buf, 0, readLen, 0);
      return {
        kind: 'text',
        name: st.name,
        path: st.path,
        size: st.size,
        text: buf.toString('utf8'),
        truncated
      };
    } finally {
      try { closeSync(fd); } catch {}
    }
  }
  if (st.previewKind === 'image') {
    if (st.size > MAX_IMAGE_PREVIEW_BYTES) {
      return {
        kind: 'binary',
        name: st.name,
        path: st.path,
        size: st.size,
        ext: st.ext,
        message: '图片体积超过 10 MB 预览上限，请下载或使用访达查看。'
      };
    }
    const buf = readFileSync(st.path);
    return {
      kind: 'image',
      name: st.name,
      path: st.path,
      size: st.size,
      dataUrl: mediaBufferToDataUrl(buf, st.path)
    };
  }

  return {
    kind: 'binary',
    name: st.name,
    path: st.path,
    size: st.size,
    ext: st.ext,
    message: '暂不支持直接预览此文件类型，可点击下载或在访达中显示。'
  };
}

export function readFileTextForCopy(uriOrPath) {
  const st = statLocalFile(uriOrPath);
  if (!st.exists) throw new Error('文件不存在或已被移动');
  if (!st.isFile) throw new Error('文件夹不支持复制文本内容');

  if (st.previewKind === 'text') {
    const truncated = st.size > MAX_TEXT_COPY_BYTES;
    const readLen = Math.min(st.size, MAX_TEXT_COPY_BYTES);
    const fd = openSync(st.path, 'r');
    try {
      const buf = Buffer.alloc(readLen);
      readSync(fd, buf, 0, readLen, 0);
      return { text: buf.toString('utf8'), name: st.name, truncated };
    } finally {
      try { closeSync(fd); } catch {}
    }
  }

  if (st.previewKind === 'docx' || st.previewKind === 'xlsx' || st.previewKind === 'pptx' || st.previewKind === 'richtext') {
    const preview = previewLocalFile(st.path);
    if (typeof preview.plainText === 'string' && preview.plainText.length > 0) {
      return { text: preview.plainText, name: st.name, truncated: false };
    }
    throw new Error('文档中未提取到可复制的文本内容');
  }

  throw new Error('该文件类型不支持复制文本内容');
}

function uniqueDownloadTarget(dir, fileName) {
  const ext = extname(fileName);
  const stem = ext ? fileName.slice(0, -ext.length) : fileName;
  let candidate = join(dir, fileName);
  let idx = 1;
  while (existsSync(candidate) && idx < 1000) {
    candidate = join(dir, `${stem} (${idx})${ext}`);
    idx += 1;
  }
  return candidate;
}

export function prepareFileDownload(uriOrPath) {
  const st = statLocalFile(uriOrPath);
  if (!st.exists) throw new Error('文件不存在或已被移动');
  if (!st.isFile) throw new Error('无法直接下载文件夹');

  if (st.size <= MAX_BLOB_DOWNLOAD_BYTES) {
    const buf = readFileSync(st.path);
    return {
      mode: 'blob',
      name: st.name,
      mime: MIME_MAP.get(st.ext) || 'application/octet-stream',
      base64: buf.toString('base64')
    };
  }

  const downloadsDir = join(homedir(), 'Downloads');
  mkdirSync(downloadsDir, { recursive: true });
  const targetPath = uniqueDownloadTarget(downloadsDir, st.name);
  copyFileSync(st.path, targetPath);
  return {
    mode: 'saved',
    name: basename(targetPath),
    savedPath: targetPath
  };
}

export async function revealLocalFile(uriOrPath) {
  const st = statLocalFile(uriOrPath);
  if (!st.exists) throw new Error('文件不存在或已被移动');

  const filePath = resolve(st.path);
  if (process.platform === 'darwin') {
    await execFileAsync('open', ['-R', filePath]);
  } else if (process.platform === 'win32') {
    await execFileAsync('explorer.exe', [`/select,${filePath}`]);
  } else {
    const targetDir = st.isDirectory ? filePath : dirname(filePath);
    await execFileAsync('xdg-open', [targetDir]);
  }
  return { ok: true, path: filePath };
}

function writeLinuxClipboardStdin(cmd, args, inputText) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr?.on('data', chunk => { stderr += String(chunk); });
    child.on('error', rejectPromise);
    child.on('close', code => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(stderr.trim() || `${cmd} exited with code ${code}`));
    });
    child.stdin.end(inputText);
  });
}

/**
 * Copy a local file (or image bitmap + file reference) to the OS clipboard.
 */
export async function copyLocalFileToClipboard(uriOrPath, mode = 'file') {
  const st = statLocalFile(uriOrPath);
  if (!st.exists) throw new Error('文件不存在或已被移动');

  const filePath = resolve(st.path);
  const copyMode = mode === 'image' ? 'image' : 'file';

  if (process.platform === 'darwin') {
    const jxaScript = copyMode === 'image'
      ? `ObjC.import('AppKit');
function run(argv) {
  var p = argv[0];
  var img = $.NSImage.alloc.initWithContentsOfFile(p);
  var pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  if (img && !img.isNil()) {
    var tiff = img.TIFFRepresentation;
    if (tiff && !tiff.isNil()) {
      pb.setDataForType(tiff, $.NSPasteboardTypeTIFF);
      return 'image';
    }
  }
  var url = $.NSURL.fileURLWithPath(p);
  if (!pb.writeObjects($([url]))) throw new Error('写入系统剪贴板失败');
  return 'file';
}`
      : `ObjC.import('AppKit');
function run(argv) {
  var p = argv[0];
  var url = $.NSURL.fileURLWithPath(p);
  var pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  if (!pb.writeObjects($([url]))) throw new Error('写入系统剪贴板失败');
  return 'file';
}`;
    await execFileAsync('osascript', ['-l', 'JavaScript', '-e', jxaScript, '--', filePath], { timeout: 8000 });
  } else if (process.platform === 'win32') {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -LiteralPath $env:AGLG_COPY_PATH'],
      { env: { ...process.env, AGLG_COPY_PATH: filePath }, timeout: 8000 }
    );
  } else {
    const uriList = `${pathToFileURL(filePath).href}\n`;
    try {
      await writeLinuxClipboardStdin('wl-copy', ['--type', 'text/uri-list'], uriList);
    } catch {
      await writeLinuxClipboardStdin('xclip', ['-selection', 'clipboard', '-t', 'text/uri-list'], uriList);
    }
  }

  return { ok: true, mode: copyMode, name: st.name, path: filePath };
}
