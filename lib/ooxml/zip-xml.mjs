import { inflateRawSync } from 'node:zlib';

export const MAX_ZIP_ENTRY_BYTES = 12 * 1024 * 1024;

const ATTR_RE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const XML_ENTITY_RE = /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g;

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

/**
 * Index central directory entries without decompressing payloads upfront.
 */
export function readZipIndex(buf) {
  const eocdOffset = findEocdOffset(buf);
  if (eocdOffset < 0) throw new Error('无效的 ZIP / Office 文档结构');
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (cdOffset >= buf.length) throw new Error('ZIP 中央目录偏移越界');

  const index = new Map();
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

    index.set(entryName, { method, compSize, uncompSize, localHeaderOffset });
  }
  return index;
}

export function extractZipEntry(buf, zipIndex, entryName) {
  const meta = zipIndex.get(entryName);
  if (!meta) return null;
  const { method, compSize, uncompSize, localHeaderOffset } = meta;
  if (uncompSize > MAX_ZIP_ENTRY_BYTES || compSize > MAX_ZIP_ENTRY_BYTES * 2) return null;
  if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;

  const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
  const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
  const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + compSize;
  if (dataEnd > buf.length) return null;

  const slice = buf.subarray(dataStart, dataEnd);
  if (method === 0) return Buffer.from(slice);
  if (method === 8) return inflateRawSync(slice, { maxOutputLength: MAX_ZIP_ENTRY_BYTES });
  return null;
}

export function decodeXmlEntities(str) {
  if (!str || !str.includes('&')) return str || '';
  return str.replace(XML_ENTITY_RE, (_, ent) => {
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
  ATTR_RE.lastIndex = 0;
  let m;
  while ((m = ATTR_RE.exec(attrStr)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

export function localTagName(tag) {
  if (!tag || tag === '#text' || tag === '#root') return tag;
  const idx = tag.indexOf(':');
  return idx >= 0 ? tag.slice(idx + 1) : tag;
}

export function parseXmlTree(xml, { maxTopLevelTag = '', maxTopLevelCount = 0 } = {}) {
  const clean = String(xml || '').replace(/^\uFEFF/, '');
  const root = { tag: '#root', localTag: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const tokenRe = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<(\/?)([a-zA-Z0-9:_-]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  let limitCount = 0;
  let truncated = false;

  while ((m = tokenRe.exec(clean)) !== null) {
    if (m[1] !== undefined) {
      stack[stack.length - 1].children.push({ tag: '#text', localTag: '#text', text: m[1] });
      continue;
    }
    if (m[6] !== undefined) {
      const decoded = decodeXmlEntities(m[6]);
      if (decoded) {
        stack[stack.length - 1].children.push({ tag: '#text', localTag: '#text', text: decoded });
      }
      continue;
    }
    if (m[3]) {
      const isClose = m[2] === '/';
      const tag = m[3];
      const selfClose = m[5] === '/';
      const lt = localTagName(tag);
      if (isClose) {
        for (let i = stack.length - 1; i >= 1; i--) {
          if (stack[i].tag === tag) {
            stack.length = i;
            break;
          }
        }
      } else {
        if (maxTopLevelTag && maxTopLevelCount > 0 && lt === maxTopLevelTag) {
          if (limitCount >= maxTopLevelCount) {
            truncated = true;
            break;
          }
          limitCount += 1;
        }
        const node = { tag, localTag: lt, attrs: parseXmlAttrs(m[4]), children: [] };
        stack[stack.length - 1].children.push(node);
        if (!selfClose) stack.push(node);
      }
    }
  }
  root.truncated = truncated;
  return root;
}

export function findChildren(node, name) {
  if (!node?.children) return [];
  const out = [];
  for (const c of node.children) {
    if (c.localTag === name) out.push(c);
  }
  return out;
}

export function findChild(node, name) {
  if (!node?.children) return null;
  for (const c of node.children) {
    if (c.localTag === name) return c;
  }
  return null;
}

export function collectDescendants(node, name, out = []) {
  if (!node?.children) return out;
  for (const child of node.children) {
    if (child.localTag === name) out.push(child);
    if (child.children?.length) collectDescendants(child, name, out);
  }
  return out;
}

export function getAttr(node, key) {
  if (!node?.attrs) return undefined;
  if (key in node.attrs) return node.attrs[key];
  const suffix = `:${key}`;
  for (const k in node.attrs) {
    if (k.endsWith(suffix)) return node.attrs[k];
  }
  return undefined;
}

export function getAllText(node) {
  if (!node) return '';
  if (node.localTag === '#text') return node.text || '';
  let out = '';
  for (const child of node.children || []) {
    if (child.localTag === '#text') out += child.text || '';
    else if (child.localTag === 'tab') out += '\t';
    else if (child.localTag === 'br' || child.localTag === 'cr') out += '\n';
    else out += getAllText(child);
  }
  return out;
}
