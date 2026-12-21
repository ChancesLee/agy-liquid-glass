import { execFile } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { configureLaunchers, scheduleRelaunchWithDebugPort } from './launcher.mjs';
import { readJsonSafe } from './settings.mjs';

const execFileAsync = promisify(execFile);

export const DEFAULT_REPO_URL = 'https://gitee.com/lee4cloud/agy-liquid-glass.git';
export const DEFAULT_REF = 'main';
export const PLUGIN_ID = 'vantage';
export const INSTALL_META_FILE = '.vantage-meta.json';
const SHA40_RE = /^[0-9a-f]{40}$/i;

let updateInFlight = false;

const copyFilter = src => {
  const base = src.split(/[\\/]/).pop() || '';
  return base !== '.DS_Store' && !base.startsWith('._') && base !== '__MACOSX' && base !== '.git';
};

export function parseGiteeRepo(repoUrl = DEFAULT_REPO_URL) {
  const match = String(repoUrl || '').trim().match(/gitee\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  if (match) {
    return { owner: match[1], repo: match[2] };
  }
  return { owner: 'lee4cloud', repo: 'agy-liquid-glass' };
}

export function compareSemver(a, b) {
  const parse = v => {
    const clean = String(v || '').trim().replace(/^v/i, '').split('-')[0];
    const parts = clean.split('.').map(part => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function parseChangelogSection(markdown, targetVersion) {
  const ver = String(targetVersion || '').trim().replace(/^v/i, '');
  if (!ver || !markdown) return null;
  const escapedVer = ver.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const headingRe = new RegExp(`^#{2,3}\\s+\\[?v?${escapedVer}\\]?(?:\\s|$|\\()`, 'i');
  const nextHeadingRe = /^#{1,3}\s+/;
  const lines = String(markdown).split(/\r?\n/);

  let inSection = false;
  const notes = [];
  for (const line of lines) {
    if (!inSection) {
      if (headingRe.test(line.trim())) {
        inSection = true;
      }
      continue;
    }
    const trimmed = line.trim();
    if (nextHeadingRe.test(trimmed)) break;
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      const clean = bulletMatch[1].replace(/\*\*/g, '').trim();
      if (clean) notes.push(clean);
    }
  }
  return notes.length ? { notes: notes.slice(0, 12), source: 'changelog' } : null;
}

export function parseCommitNotes(commits, limit = 6) {
  if (!Array.isArray(commits)) return [];
  const seen = new Set();
  const out = [];
  const skipRe = /^(?:Merge\b|(?:chore|release)(?:\([^)]*\))?:\s*(?:bump|v?\d+\.\d+))/i;

  for (const item of commits) {
    const rawMsg = item?.commit?.message ?? item?.message ?? '';
    const firstLine = String(rawMsg).split(/\r?\n/)[0]?.trim() || '';
    if (!firstLine || skipRe.test(firstLine) || seen.has(firstLine)) continue;
    seen.add(firstLine);
    out.push(firstLine);
    if (out.length >= limit) break;
  }
  return out;
}

function isSymlinkPath(targetPath) {
  try {
    return Boolean(targetPath && lstatSync(targetPath).isSymbolicLink());
  } catch {
    return false;
  }
}

function readPackedRefSha(gitDir, refName) {
  const packedPath = join(gitDir, 'packed-refs');
  if (!existsSync(packedPath)) return '';
  try {
    const lines = readFileSync(packedPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (!line || line.startsWith('#') || line.startsWith('^')) continue;
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 2 && parts[1] === refName && SHA40_RE.test(parts[0])) {
        return parts[0].toLowerCase();
      }
    }
  } catch {}
  return '';
}

export function readGitHeadShaSync(repoDir) {
  if (!repoDir) return '';
  const dotGit = join(repoDir, '.git');
  if (!existsSync(dotGit)) return '';
  let gitDir = '';
  try {
    const st = lstatSync(dotGit);
    if (st.isDirectory()) {
      gitDir = dotGit;
    } else if (st.isFile()) {
      const content = readFileSync(dotGit, 'utf8');
      const m = content.match(/^gitdir:\s*(.+)$/mi);
      if (m?.[1]) {
        gitDir = join(repoDir, m[1].trim());
        if (m[1].trim().startsWith('/') || /^[a-zA-Z]:[\\/]/.test(m[1].trim())) {
          gitDir = m[1].trim();
        }
      }
    }
  } catch {
    return '';
  }
  if (!gitDir) return '';

  let commonDir = gitDir;
  const commonFile = join(gitDir, 'commondir');
  if (existsSync(commonFile)) {
    try {
      const rel = readFileSync(commonFile, 'utf8').trim();
      if (rel) {
        commonDir = (rel.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(rel)) ? rel : join(gitDir, rel);
      }
    } catch {}
  }

  let headText = '';
  try {
    headText = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim();
  } catch {
    return '';
  }
  if (SHA40_RE.test(headText)) return headText.toLowerCase();

  const refMatch = headText.match(/^ref:\s*(refs\/.+)$/i);
  if (!refMatch?.[1]) return '';
  const refName = refMatch[1].trim();
  for (const baseDir of commonDir === gitDir ? [gitDir] : [gitDir, commonDir]) {
    const refPath = join(baseDir, refName);
    if (existsSync(refPath)) {
      try {
        const refSha = readFileSync(refPath, 'utf8').trim();
        if (SHA40_RE.test(refSha)) return refSha.toLowerCase();
      } catch {}
    }
  }
  for (const baseDir of commonDir === gitDir ? [gitDir] : [gitDir, commonDir]) {
    const packed = readPackedRefSha(baseDir, refName);
    if (packed) return packed;
  }
  return '';
}

export function writeInstallMeta(targetDir, { commit = '', ref = DEFAULT_REF } = {}) {
  const cleanCommit = String(commit || '').trim().toLowerCase();
  if (!targetDir || !SHA40_RE.test(cleanCommit)) return false;
  const metaPath = join(targetDir, INSTALL_META_FILE);
  const payload = {
    commit: cleanCommit,
    ref: String(ref || DEFAULT_REF).trim() || DEFAULT_REF,
    installedAt: Date.now()
  };
  writeFileSync(metaPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return true;
}

function readInstalledCommit(pluginRoot) {
  if (!pluginRoot) return '';
  const meta = readJsonSafe(join(pluginRoot, INSTALL_META_FILE), null);
  const metaCommit = String(meta?.commit || '').trim().toLowerCase();
  if (SHA40_RE.test(metaCommit)) return metaCommit;
  if (existsSync(join(pluginRoot, '.git'))) {
    return readGitHeadShaSync(pluginRoot);
  }
  return '';
}

async function isAncestorCommit(repoDir, ancestorSha) {
  const clean = String(ancestorSha || '').trim().toLowerCase();
  if (!repoDir || !SHA40_RE.test(clean)) return false;
  try {
    await execFileAsync('git', ['merge-base', '--is-ancestor', clean, 'HEAD'], {
      cwd: repoDir,
      timeout: 4000,
      windowsHide: true
    });
    return true;
  } catch {
    return false;
  }
}

export function getLocalPluginInfo(pluginRoot, { home = homedir(), installDir } = {}) {
  const manifest = readJsonSafe(join(pluginRoot, 'plugin.json'), {});
  const currentVersion = String(manifest?.version || '0.0.0').trim().replace(/^v/i, '') || '0.0.0';
  const resolvedInstallDir = installDir || join(home, '.gemini', 'config', 'plugins', PLUGIN_ID);
  const isSymlink = existsSync(resolvedInstallDir)
    ? isSymlinkPath(resolvedInstallDir)
    : isSymlinkPath(pluginRoot);
  return {
    currentVersion,
    currentCommit: readInstalledCommit(pluginRoot),
    pluginRoot,
    installDir: resolvedInstallDir,
    isSymlink
  };
}

export async function checkForPluginUpdate({
  pluginRoot,
  repoUrl = DEFAULT_REPO_URL,
  ref = DEFAULT_REF,
  fetchImpl = fetch,
  currentVersionOverride = '',
  home = homedir(),
  installDir
} = {}) {
  const local = getLocalPluginInfo(pluginRoot, { home, installDir });
  const currentVersion = currentVersionOverride
    ? String(currentVersionOverride).trim().replace(/^v/i, '')
    : local.currentVersion;

  const { owner, repo } = parseGiteeRepo(repoUrl);
  const refEncoded = encodeURIComponent(ref);
  const manifestUrl = `https://gitee.com/${owner}/${repo}/raw/${refEncoded}/plugin.json?t=${Date.now()}`;

  let remoteRes;
  try {
    remoteRes = await fetchImpl(manifestUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
  } catch (err) {
    throw new Error(`无法连接 Gitee 检查更新：${err?.message || '网络请求失败'}`);
  }
  if (!remoteRes.ok) {
    throw new Error(`检查更新失败：Gitee 返回 HTTP ${remoteRes.status}`);
  }

  let remoteManifest;
  try {
    remoteManifest = await remoteRes.json();
  } catch {
    throw new Error('检查更新失败：远端 plugin.json 格式无效');
  }

  const latestVersion = String(remoteManifest?.version || '').trim().replace(/^v/i, '');
  if (!latestVersion) {
    throw new Error('检查更新失败：远端 plugin.json 缺少 version 字段');
  }

  const versionCmp = compareSemver(latestVersion, currentVersion);
  const hasVersionUpdate = versionCmp > 0;
  let remoteCommits = [];
  let latestCommit = '';

  if (hasVersionUpdate || (versionCmp === 0 && Boolean(local.currentCommit))) {
    try {
      const commitsUrl = `https://gitee.com/api/v5/repos/${owner}/${repo}/commits?sha=${refEncoded}&per_page=12`;
      const cRes = await fetchImpl(commitsUrl, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000)
      });
      if (cRes.ok) {
        const commits = await cRes.json();
        if (Array.isArray(commits)) {
          remoteCommits = commits;
          const headSha = String(commits[0]?.sha || '').trim().toLowerCase();
          if (SHA40_RE.test(headSha)) latestCommit = headSha;
        }
      }
    } catch {}
  }

  let hasCommitUpdate = false;
  if (
    !hasVersionUpdate
    && versionCmp === 0
    && local.currentCommit
    && latestCommit
    && latestCommit !== local.currentCommit
  ) {
    if (pluginRoot && existsSync(join(pluginRoot, '.git'))) {
      hasCommitUpdate = !(await isAncestorCommit(pluginRoot, latestCommit));
    } else {
      hasCommitUpdate = true;
    }
  }

  const hasUpdate = hasVersionUpdate || hasCommitUpdate;
  const updateKind = hasVersionUpdate ? 'version' : (hasCommitUpdate ? 'commit' : 'none');
  let notes = [];
  let notesSource = 'none';

  if (hasVersionUpdate) {
    try {
      const changelogUrl = `https://gitee.com/${owner}/${repo}/raw/${refEncoded}/CHANGELOG.md?t=${Date.now()}`;
      const clRes = await fetchImpl(changelogUrl, { signal: AbortSignal.timeout(8000) });
      if (clRes.ok) {
        const md = await clRes.text();
        const parsed = parseChangelogSection(md, latestVersion);
        if (parsed) {
          notes = parsed.notes;
          notesSource = parsed.source;
        }
      }
    } catch {}

    if (!notes.length && remoteCommits.length) {
      const parsedCommits = parseCommitNotes(remoteCommits, 6);
      if (parsedCommits.length) {
        notes = parsedCommits;
        notesSource = 'commits';
      }
    }
  } else if (hasCommitUpdate && remoteCommits.length) {
    const curIdx = remoteCommits.findIndex(
      item => String(item?.sha || '').trim().toLowerCase() === local.currentCommit
    );
    const deltaCommits = curIdx > 0 ? remoteCommits.slice(0, curIdx) : remoteCommits;
    const parsedCommits = parseCommitNotes(deltaCommits, 6);
    if (parsedCommits.length) {
      notes = parsedCommits;
      notesSource = 'commits';
    }
  }

  return {
    ok: true,
    currentVersion,
    latestVersion,
    currentCommit: local.currentCommit,
    latestCommit,
    updateKind,
    hasUpdate,
    isSymlink: local.isSymlink,
    notes,
    notesSource,
    repoUrl,
    checkedAt: Date.now()
  };
}

function validateClonedRepo(cloneDir) {
  const manifest = readJsonSafe(join(cloneDir, 'plugin.json'), null);
  const version = String(manifest?.version || '').trim().replace(/^v/i, '');
  if (!manifest || !version) {
    throw new Error('拉取的代码缺少有效的 plugin.json');
  }
  for (const rel of ['lib', 'renderer', 'sidecars/hub/main.mjs']) {
    if (!existsSync(join(cloneDir, rel))) {
      throw new Error(`拉取的代码缺少关键文件：${rel}`);
    }
  }
  return version;
}

function stagePluginCopy(cloneDir, stageDir, { commit = '', ref = DEFAULT_REF } = {}) {
  mkdirSync(stageDir, { recursive: true });
  copyFileSync(join(cloneDir, 'plugin.json'), join(stageDir, 'plugin.json'));
  for (const dirName of ['lib', 'renderer', 'sidecars']) {
    cpSync(join(cloneDir, dirName), join(stageDir, dirName), {
      recursive: true,
      filter: copyFilter
    });
  }
  writeInstallMeta(stageDir, { commit, ref });
}

function replaceInstalledPlugin(stageDir, targetDir) {
  const parentDir = dirname(targetDir);
  mkdirSync(parentDir, { recursive: true });
  const stamp = `${process.pid}.${Date.now()}`;
  const backupDir = join(parentDir, `.vantage-backup-${stamp}`);

  if (!existsSync(targetDir)) {
    renameSync(stageDir, targetDir);
    return;
  }

  try {
    renameSync(targetDir, backupDir);
  } catch (err) {
    if (process.platform === 'win32' && (err?.code === 'EPERM' || err?.code === 'EBUSY')) {
      cpSync(targetDir, backupDir, { recursive: true });
      try {
        cpSync(stageDir, targetDir, { recursive: true, force: true });
      } catch (copyErr) {
        try { cpSync(backupDir, targetDir, { recursive: true, force: true }); } catch {}
        rmSync(backupDir, { recursive: true, force: true });
        throw copyErr;
      }
      rmSync(backupDir, { recursive: true, force: true });
      rmSync(stageDir, { recursive: true, force: true });
      return;
    }
    throw err;
  }

  try {
    renameSync(stageDir, targetDir);
  } catch (swapErr) {
    try { renameSync(backupDir, targetDir); } catch {}
    throw swapErr;
  }
  rmSync(backupDir, { recursive: true, force: true });
}

export async function applyPluginUpdate({
  pluginRoot,
  dataDir,
  repoUrl = DEFAULT_REPO_URL,
  ref = DEFAULT_REF,
  installDir,
  home = homedir(),
  relaunchFn = scheduleRelaunchWithDebugPort
} = {}) {
  if (updateInFlight) {
    return { ok: false, error: '正在执行更新，请稍候' };
  }
  updateInFlight = true;

  const targetDir = installDir || join(home, '.gemini', 'config', 'plugins', PLUGIN_ID);
  if (isSymlinkPath(targetDir) || (!existsSync(targetDir) && isSymlinkPath(pluginRoot))) {
    updateInFlight = false;
    return {
      ok: false,
      error: '当前为本地开发软链接模式（--link），请直接在源码目录执行 git pull 更新'
    };
  }

  try {
    await execFileAsync('git', ['--version'], { timeout: 5000, windowsHide: true });
  } catch {
    updateInFlight = false;
    return {
      ok: false,
      error: '未检测到 Git，无法自动拉取更新。请安装 Git 或手动下载源码后执行 node scripts/install.mjs'
    };
  }

  const tmpDir = mkdtempSync(join(tmpdir(), 'vantage-update-'));
  const cloneDir = join(tmpDir, 'repo');
  const stageDir = join(dirname(targetDir), `.vantage-stage-${process.pid}-${Date.now()}`);

  try {
    try {
      await execFileAsync(
        'git',
        ['clone', '--depth', '1', '--branch', ref, repoUrl, cloneDir],
        {
          timeout: 90000,
          windowsHide: true,
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
        }
      );
    } catch (err) {
      const detail = String(err?.stderr || err?.message || '').trim();
      return {
        ok: false,
        error: `拉取更新失败，请检查网络连接${detail ? `（${detail.split(/\r?\n/)[0]}）` : ''}`
      };
    }

    const updatedVersion = validateClonedRepo(cloneDir);
    const updatedCommit = readGitHeadShaSync(cloneDir);
    stagePluginCopy(cloneDir, stageDir, { commit: updatedCommit, ref });
    replaceInstalledPlugin(stageDir, targetDir);

    try {
      configureLaunchers({ dataDir, home });
    } catch {}

    let relaunchRes = { scheduled: false, reason: '' };
    try {
      relaunchRes = relaunchFn({ dataDir, home, delayMs: 800 }) || { scheduled: false, reason: '' };
    } catch (err) {
      relaunchRes = { scheduled: false, reason: err?.message || 'relaunch-failed' };
    }

    return {
      ok: true,
      updatedVersion,
      updatedCommit,
      relaunched: Boolean(relaunchRes?.scheduled),
      relaunchReason: relaunchRes?.reason || ''
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || '更新插件文件失败'
    };
  } finally {
    updateInFlight = false;
    try { rmSync(stageDir, { recursive: true, force: true }); } catch {}
    try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}
