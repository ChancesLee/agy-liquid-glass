import { execFile, spawn } from 'node:child_process';
import { constants as fsConstants } from 'node:fs';
import { access, copyFile, mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { MIME_MAP } from './ooxml/parsers.mjs';

const execFileAsync = promisify(execFile);
const MAX_BLOB_DOWNLOAD_BYTES = 20 * 1024 * 1024;

async function pathExists(p) {
  try {
    await access(p, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function uniqueDownloadTarget(dir, fileName) {
  const ext = extname(fileName);
  const stem = ext ? fileName.slice(0, -ext.length) : fileName;
  let candidate = join(dir, fileName);
  let idx = 1;
  while ((await pathExists(candidate)) && idx < 1000) {
    candidate = join(dir, `${stem} (${idx})${ext}`);
    idx += 1;
  }
  return candidate;
}

export async function prepareFileDownload(uriOrPath, statFn) {
  const st = statFn(uriOrPath);
  if (!st.exists) throw new Error('文件不存在或已被移动');
  if (!st.isFile) throw new Error('无法直接下载文件夹');

  if (st.size <= MAX_BLOB_DOWNLOAD_BYTES) {
    const buf = await readFile(st.path);
    return {
      mode: 'blob',
      name: st.name,
      mime: MIME_MAP.get(st.ext) || 'application/octet-stream',
      base64: buf.toString('base64')
    };
  }

  const downloadsDir = join(homedir(), 'Downloads');
  await mkdir(downloadsDir, { recursive: true });
  const targetPath = await uniqueDownloadTarget(downloadsDir, st.name);
  await copyFile(st.path, targetPath);
  return {
    mode: 'saved',
    name: basename(targetPath),
    savedPath: targetPath
  };
}

export async function revealLocalFile(uriOrPath, statFn) {
  const st = statFn(uriOrPath);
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

export async function openLocalFileExternal(uriOrPath, statFn) {
  const st = statFn(uriOrPath);
  if (!st.exists) throw new Error('文件不存在或已被移动');

  const filePath = resolve(st.path);
  if (process.platform === 'darwin') {
    await execFileAsync('open', [filePath]);
  } else if (process.platform === 'win32') {
    await execFileAsync('cmd.exe', ['/c', 'start', '', filePath], { windowsHide: true });
  } else {
    await execFileAsync('xdg-open', [filePath]);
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
export async function copyLocalFileToClipboard(uriOrPath, mode = 'file', statFn) {
  const st = statFn(uriOrPath);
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
