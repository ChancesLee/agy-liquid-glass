import { execFile } from 'node:child_process';
import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { basename, extname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  copyLocalFileToClipboard as copyAction,
  openLocalFileExternal as openExternalAction,
  prepareFileDownload as downloadAction,
  revealLocalFile as revealAction
} from './file-actions.mjs';
import {
  IMAGE_EXTS,
  mediaBufferToDataUrl,
  parseDocxBuffer,
  parsePptxBuffer,
  parseXlsxBuffer
} from './ooxml/parsers.mjs';

const execFileAsync = promisify(execFile);

const MAX_TEXT_PREVIEW_BYTES = 512 * 1024;
const MAX_TEXT_COPY_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_PREVIEW_BYTES = 10 * 1024 * 1024;
const MAX_OFFICE_BYTES = 30 * 1024 * 1024;
const PREVIEW_CACHE_LIMIT = 12;

const PREVIEW_CACHE = new Map();

const TEXT_EXTS = new Set([
  '.txt', '.md', '.markdown', '.mdx', '.json', '.jsonc', '.jsonl', '.yaml', '.yml', '.toml',
  '.xml', '.html', '.htm', '.css', '.scss', '.less', '.js', '.mjs', '.cjs', '.jsx', '.ts',
  '.tsx', '.mts', '.cts', '.py', '.pyi', '.rb', '.go', '.rs', '.java', '.kt', '.kts', '.swift',
  '.c', '.h', '.cpp', '.hpp', '.cc', '.cs', '.php', '.sh', '.bash', '.zsh', '.fish', '.ps1',
  '.sql', '.csv', '.tsv', '.ini', '.conf', '.cfg', '.env', '.log', '.gitignore', '.gitattributes',
  '.editorconfig', '.dockerfile', '.graphql', '.gql', '.proto', '.vue', '.svelte', '.astro'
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
  let st;
  try {
    st = statSync(filePath);
  } catch {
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

async function readHeadUtf8(filePath, maxBytes, totalSize) {
  const truncated = totalSize > maxBytes;
  const readLen = Math.min(totalSize, maxBytes);
  const handle = await open(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(readLen);
    let offset = 0;
    while (offset < readLen) {
      const { bytesRead } = await handle.read(buf, offset, readLen - offset, offset);
      if (bytesRead <= 0) break;
      offset += bytesRead;
    }
    return { text: buf.subarray(0, offset).toString('utf8'), truncated };
  } finally {
    await handle.close().catch(() => {});
  }
}

function getCachedPreview(key) {
  const hit = PREVIEW_CACHE.get(key);
  if (!hit) return null;
  PREVIEW_CACHE.delete(key);
  PREVIEW_CACHE.set(key, hit);
  return hit;
}

function setCachedPreview(key, value) {
  if (PREVIEW_CACHE.has(key)) {
    PREVIEW_CACHE.delete(key);
  } else if (PREVIEW_CACHE.size >= PREVIEW_CACHE_LIMIT) {
    const oldest = PREVIEW_CACHE.keys().next().value;
    if (oldest) PREVIEW_CACHE.delete(oldest);
  }
  PREVIEW_CACHE.set(key, value);
}

export async function previewLocalFile(uriOrPath) {
  const st = statLocalFile(uriOrPath);
  if (!st.exists) {
    throw new Error('文件不存在或已被移动');
  }
  if (!st.isFile) {
    throw new Error('当前路径是文件夹，无法直接预览内容');
  }

  const cacheKey = `${st.path}:${st.mtimeMs}:${st.size}`;
  const cached = getCachedPreview(cacheKey);
  if (cached) return cached;

  let result;
  if (st.previewKind === 'docx' || st.previewKind === 'xlsx' || st.previewKind === 'pptx') {
    if (st.size > MAX_OFFICE_BYTES) {
      return {
        kind: 'binary',
        name: st.name,
        path: st.path,
        size: st.size,
        ext: st.ext,
        message: '文档体积超过 30 MB 在线预览上限，请下载或使用本地应用打开。'
      };
    }
    const buf = await readFile(st.path);
    if (st.previewKind === 'docx') result = parseDocxBuffer(buf, st.path, st.size);
    else if (st.previewKind === 'xlsx') result = parseXlsxBuffer(buf, st.path, st.size);
    else result = parsePptxBuffer(buf, st.path, st.size);
    setCachedPreview(cacheKey, result);
    return result;
  }

  if (st.previewKind === 'richtext') {
    if (process.platform === 'darwin' && existsSync('/usr/bin/textutil')) {
      try {
        const { stdout: txt } = await execFileAsync('/usr/bin/textutil', ['-convert', 'txt', '-stdout', st.path], {
          encoding: 'utf8',
          maxBuffer: 8 * 1024 * 1024,
          timeout: 8000
        });
        const paragraphs = txt.split(/\r?\n/).map(l => l.trimEnd()).filter((l, idx, arr) => l || (idx > 0 && arr[idx - 1]));
        result = {
          kind: 'richtext',
          name: st.name,
          path: st.path,
          size: st.size,
          paragraphs,
          plainText: txt
        };
        setCachedPreview(cacheKey, result);
        return result;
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
    const { text, truncated } = await readHeadUtf8(st.path, MAX_TEXT_PREVIEW_BYTES, st.size);
    result = {
      kind: 'text',
      name: st.name,
      path: st.path,
      size: st.size,
      text,
      truncated
    };
    setCachedPreview(cacheKey, result);
    return result;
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
    const buf = await readFile(st.path);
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

export async function readFileTextForCopy(uriOrPath) {
  const st = statLocalFile(uriOrPath);
  if (!st.exists) throw new Error('文件不存在或已被移动');
  if (!st.isFile) throw new Error('文件夹不支持复制文本内容');

  if (st.previewKind === 'text') {
    const { text, truncated } = await readHeadUtf8(st.path, MAX_TEXT_COPY_BYTES, st.size);
    return { text, name: st.name, truncated };
  }

  if (st.previewKind === 'docx' || st.previewKind === 'xlsx' || st.previewKind === 'pptx' || st.previewKind === 'richtext') {
    const preview = await previewLocalFile(st.path);
    if (typeof preview.plainText === 'string' && preview.plainText.length > 0) {
      return { text: preview.plainText, name: st.name, truncated: false };
    }
    throw new Error('文档中未提取到可复制的文本内容');
  }

  throw new Error('该文件类型不支持复制文本内容');
}

export async function prepareFileDownload(uriOrPath) {
  return downloadAction(uriOrPath, statLocalFile);
}

export async function revealLocalFile(uriOrPath) {
  return revealAction(uriOrPath, statLocalFile);
}

export async function openLocalFileExternal(uriOrPath) {
  return openExternalAction(uriOrPath, statLocalFile);
}

export async function copyLocalFileToClipboard(uriOrPath, mode = 'file') {
  return copyAction(uriOrPath, mode, statLocalFile);
}
