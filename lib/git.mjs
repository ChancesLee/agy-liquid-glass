import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAppDataDir, readConversationSummaries } from './database.mjs';
import { detectGitConflictState, detectGitConflictStateFast } from './git-merge.mjs';

const CONV_WORKSPACE_CACHE_TTL_MS = 60 * 1000;
const CONV_WORKSPACE_CACHE_LIMIT = 128;
const REPO_STATUS_CACHE_LIMIT = 64;
const CONV_WORKSPACE_CACHE = new Map();
const REPO_STATUS_CACHE = new Map();

function setBoundedCache(map, key, value, maxSize) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

function parseWorkspaceUriList(workspaceUris) {
  if (Array.isArray(workspaceUris)) return workspaceUris;
  if (typeof workspaceUris !== 'string') return [];
  const trimmed = workspaceUris.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return [trimmed];
}

function decodeWorkspaceUri(rawUri) {
  if (typeof rawUri !== 'string') return '';
  const trimmed = rawUri.trim();
  if (!trimmed) return '';
  if (/^file:\/\//i.test(trimmed)) {
    try {
      return fileURLToPath(trimmed);
    } catch {
      let stripped = trimmed.replace(/^file:\/\//i, '');
      try {
        stripped = decodeURIComponent(stripped);
      } catch {}
      if (process.platform === 'win32') {
        stripped = stripped.replace(/^\/([a-zA-Z]:[\\/])/, '$1');
      }
      return stripped;
    }
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return '';
  return trimmed;
}

/** Resolve the first existing local workspace directory for a conversation. */
export function resolveConversationWorkspaceDir(appDataDir = getAppDataDir(), conversationId = '') {
  const id = String(conversationId || '').trim();
  if (!id) return '';

  const cacheKey = `${appDataDir}\0${id}`;
  const cached = CONV_WORKSPACE_CACHE.get(cacheKey);
  if (cached && (Date.now() - cached.at) < CONV_WORKSPACE_CACHE_TTL_MS) {
    try {
      if (existsSync(cached.dir)) {
        setBoundedCache(CONV_WORKSPACE_CACHE, cacheKey, cached, CONV_WORKSPACE_CACHE_LIMIT);
        return cached.dir;
      }
    } catch {}
    CONV_WORKSPACE_CACHE.delete(cacheKey);
  }

  const summaries = readConversationSummaries(appDataDir);
  const visited = new Set();
  let curId = id;
  for (let hop = 0; hop < 4 && curId && !visited.has(curId); hop++) {
    visited.add(curId);
    const item = summaries.get(curId);
    if (!item) break;
    if (item.workspaceUris) {
      for (const raw of parseWorkspaceUriList(item.workspaceUris)) {
        const dir = decodeWorkspaceUri(raw);
        if (!dir) continue;
        try {
          if (existsSync(dir) && statSync(dir).isDirectory()) {
            setBoundedCache(CONV_WORKSPACE_CACHE, cacheKey, { dir, at: Date.now() }, CONV_WORKSPACE_CACHE_LIMIT);
            return dir;
          }
        } catch {}
      }
    }
    curId = String(item.parentConversationId || '').trim();
  }
  return '';
}

const READ_ONLY_GIT_SUBCOMMANDS = new Set([
  'status',
  'diff',
  'for-each-ref',
  'rev-parse',
  'symbolic-ref',
  'remote',
  'show-ref',
  'check-ref-format'
]);

export function runGit(args, cwd, optionsOrTimeout = 4000) {
  const opts = typeof optionsOrTimeout === 'number'
    ? { timeoutMs: optionsOrTimeout }
    : (optionsOrTimeout || {});
  const timeoutMs = opts.timeoutMs ?? 4000;
  const effectiveTimeout = timeoutMs > 0 && Number.isFinite(timeoutMs) ? timeoutMs : 0;
  const maxBuffer = opts.maxBuffer ?? 1024 * 1024;
  const runEnv = opts.env ? buildAugmentedEnv({ ...process.env, ...opts.env }) : buildAugmentedEnv(process.env);
  const subcmd = Array.isArray(args) ? String(args[0] || '') : '';
  if (opts.noOptionalLocks || READ_ONLY_GIT_SUBCOMMANDS.has(subcmd)) {
    runEnv.GIT_OPTIONAL_LOCKS = '0';
  }
  return new Promise(resolve => {
    const child = execFile(
      'git',
      args,
      {
        cwd,
        timeout: effectiveTimeout,
        maxBuffer,
        windowsHide: true,
        env: runEnv
      },
      (err, stdout = '', stderr = '') => {
        if (!err) {
          resolve({ ok: true, code: 0, timedOut: false, signal: '', stdout: String(stdout), stderr: String(stderr), message: '' });
          return;
        }
        resolve({
          ok: false,
          code: err.code ?? 1,
          timedOut: Boolean(err.killed && err.signal),
          signal: err.signal || '',
          stdout: String(stdout),
          stderr: String(stderr || ''),
          message: String(err.message || '')
        });
      }
    );
    if (opts.stdin !== undefined && opts.stdin !== null && child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(opts.stdin);
    }
  });
}

function extractGitErrorDetail(resOrStderr) {
  const isObj = resOrStderr && typeof resOrStderr === 'object';
  const rawStderr = isObj ? String(resOrStderr.stderr || '') : String(resOrStderr || '');
  const rawStdout = isObj ? String(resOrStderr.stdout || '') : '';
  const combined = `${rawStderr}\n${rawStdout}`;
  const lines = combined
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .filter(l => !/^Command failed:\s*git\b/i.test(l))
    .filter(l => !/^(?:To\s+\S+|Enumerating objects:|Counting objects:|Delta compression|Compressing objects:|Writing objects:|Total\s+\d+|hint:|Everything up-to-date)/i.test(l));

  const priority = lines.find(l => /^(?:fatal:|error:|remote:|!\s*\[)/i.test(l));
  const picked = priority || lines[0] || '';
  return picked.replace(/^(?:error|fatal):\s*/i, '').trim();
}

export function formatGitError(resOrStderr, fallback = 'Git 操作失败', { isPush = false } = {}) {
  const isObj = resOrStderr && typeof resOrStderr === 'object';
  const timedOut = isObj ? Boolean(resOrStderr.timedOut) : false;
  const rawText = isObj
    ? `${resOrStderr.stderr || ''}\n${resOrStderr.stdout || ''}\n${resOrStderr.message || ''}`
    : String(resOrStderr || '');

  if (timedOut || /operation timed out|connection timed out|timed out/i.test(rawText)) {
    return isPush
      ? '推送超时，请检查网络连接、代理或 SSH 认证后重试'
      : 'Git 命令执行超时，请稍后重试';
  }
  if (/maxBuffer/i.test(rawText)) {
    return '工作区未跟踪或改动文件过多（超出输出缓冲），请检查 .gitignore 后重试';
  }
  if (/\bE2BIG\b/i.test(rawText)) {
    return '待提交文件过多（超出系统命令行参数上限 E2BIG），请先将 node_modules/构建产物加入 .gitignore 后重试';
  }
  if (/index\.lock.*File exists|Unable to create.*index\.lock/i.test(rawText)) {
    return '仓库索引被其他 Git 进程锁定（.git/index.lock），请稍后重试';
  }
  if (/Your local changes to the following files would be overwritten/i.test(rawText)) {
    return '当前工作区有未提交修改与目标分支冲突，请先提交或暂存后再切换';
  }
  if (/Please commit your changes or stash them/i.test(rawText)) {
    return '当前工作区有未提交修改与目标分支冲突，请先提交或暂存后再切换';
  }
  if (/already exists/i.test(rawText)) {
    return '分支已存在';
  }
  if (/not a git repository/i.test(rawText)) {
    return '当前工作区不是 Git 仓库';
  }
  if (/did not match any file\(s\) known to git|pathspec .* did not match/i.test(rawText)) {
    return '目标分支不存在';
  }
  if (isPush) {
    if (/Could not resolve host|unable to access|Failed to connect|Connection reset|Connection refused|Could not connect|\bSSL\b|LibreSSL|GnuTLS|Recv failure|Send failure/i.test(rawText)) {
      return '无法连接远端仓库，请检查网络或代理设置后重试';
    }
    if (/Authentication failed|Permission denied|could not read Username|could not read Password|Host key verification failed|Repository not found|terminal prompts disabled|Access denied/i.test(rawText)) {
      return '远端仓库认证失败，请检查 SSH 密钥或 Git 凭据配置';
    }
    if (/remote rejected|hook declined|protected branch|pre-receive/i.test(rawText)) {
      const detail = extractGitErrorDetail(resOrStderr);
      return detail ? `远端拒绝接收推送：${detail}` : '远端仓库拒绝了此次推送';
    }
    if (/non-fast-forward|fetch first|Updates were rejected because the tip of your current branch is behind|Updates were rejected because the remote contains work/i.test(rawText)) {
      return '远端存在更新提交，请先拉取合并后再重试推送';
    }
  }

  const detail = extractGitErrorDetail(resOrStderr);
  return detail || fallback;
}

function formatGitPushError(res, fallback = '推送远端失败') {
  return formatGitError(res, fallback, { isPush: true });
}

export async function validateBranchName(cwd, rawName) {
  const name = String(rawName || '').trim();
  if (!name || /[\s\x00-\x1f\x7f]/.test(name) || name.startsWith('-')) {
    return { ok: false, error: '分支名称不合法' };
  }
  const check = await runGit(['check-ref-format', '--branch', name], cwd);
  if (!check.ok) {
    return { ok: false, error: '分支名称格式不合法' };
  }
  return { ok: true, name };
}

const IGNORED_CHILD_REPO_DIRS = new Set([
  'node_modules', 'dist', 'build', 'out', 'target', 'vendor', '__pycache__', 'venv'
]);
const CHILD_REPO_SCAN_LIMIT = 128;
const CHILD_REPO_COLLECT_LIMIT = 32;

function normalizeRepoRootKey(rawPath) {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) return '';
  try {
    return realpathSync(resolve(trimmed));
  } catch {
    return resolve(trimmed);
  }
}

function readGitRepoActivityMs(gitDir, repoDir) {
  let latest = 0;
  for (const candidate of [
    join(gitDir, 'index'),
    join(gitDir, 'HEAD'),
    join(gitDir, 'logs', 'HEAD')
  ]) {
    try {
      const mtime = statSync(candidate).mtimeMs;
      if (mtime > latest) latest = mtime;
    } catch {}
  }
  if (latest > 0) return latest;
  try {
    return statSync(repoDir).mtimeMs || 0;
  } catch {
    return 0;
  }
}

function inspectExactGitDirFast(dir) {
  if (!dir) return null;
  let realDir = '';
  try {
    const resolvedDir = resolve(dir);
    if (!statSync(resolvedDir).isDirectory()) return null;
    realDir = realpathSync(resolvedDir);
  } catch {
    return null;
  }

  const dotGit = join(realDir, '.git');
  if (!existsSync(dotGit)) return null;

  let gitDir = '';
  try {
    const st = statSync(dotGit);
    if (st.isDirectory()) {
      gitDir = dotGit;
    } else if (st.isFile()) {
      const content = readFileSync(dotGit, 'utf8');
      const m = content.match(/^gitdir:\s*(.+)$/mi);
      if (m?.[1]) {
        gitDir = resolve(realDir, m[1].trim());
      }
    }
  } catch {
    return null;
  }
  if (!gitDir) return null;

  if (!existsSync(join(gitDir, 'objects')) && !existsSync(join(gitDir, 'commondir'))) {
    return null;
  }

  let headText = '';
  try {
    headText = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim();
  } catch {
    return null;
  }
  if (!headText) return null;

  let currentBranch = '';
  let detached = false;
  const headsMatch = headText.match(/^ref:\s*refs\/heads\/(.+)$/i);
  if (headsMatch?.[1]) {
    currentBranch = headsMatch[1].trim();
  } else {
    const refMatch = headText.match(/^ref:\s*refs\/(.+)$/i);
    if (refMatch?.[1]) {
      currentBranch = refMatch[1].trim();
    } else if (/^[0-9a-f]{7,40}$/i.test(headText)) {
      currentBranch = headText.slice(0, 7);
      detached = true;
    } else {
      return null;
    }
  }

  return {
    repoRoot: realDir,
    gitDir,
    repoName: basename(realDir),
    currentBranch,
    detached,
    activityMs: readGitRepoActivityMs(gitDir, realDir)
  };
}

export function inspectGitHeadFast(startDir) {
  if (!startDir || !existsSync(startDir)) return null;
  let dir = resolve(startDir);
  try {
    if (!statSync(dir).isDirectory()) dir = dirname(dir);
    dir = realpathSync(dir);
  } catch {
    return null;
  }

  for (let hop = 0; hop < 40; hop++) {
    const hit = inspectExactGitDirFast(dir);
    if (hit) return hit;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function discoverChildGitRepos(parentDir) {
  let realParentDir = '';
  try {
    realParentDir = realpathSync(resolve(parentDir));
    if (!statSync(realParentDir).isDirectory()) return { repos: [], defaultRepo: null };
  } catch {
    return { repos: [], defaultRepo: null };
  }

  let entries = [];
  try {
    entries = readdirSync(realParentDir, { withFileTypes: true });
  } catch {
    return { repos: [], defaultRepo: null };
  }

  const repos = [];
  const seen = new Set();
  let scanned = 0;
  for (const entry of entries) {
    if (scanned >= CHILD_REPO_SCAN_LIMIT || repos.length >= CHILD_REPO_COLLECT_LIMIT) break;
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const name = entry.name;
    if (!name || name.startsWith('.') || IGNORED_CHILD_REPO_DIRS.has(name.toLowerCase())) continue;
    scanned += 1;
    const hit = inspectExactGitDirFast(join(realParentDir, name));
    if (!hit || seen.has(hit.repoRoot)) continue;
    seen.add(hit.repoRoot);
    repos.push(hit);
  }

  repos.sort((a, b) => a.repoName.localeCompare(b.repoName, undefined, { sensitivity: 'base' }));

  let defaultRepo = null;
  for (const repo of repos) {
    if (!defaultRepo || repo.activityMs > defaultRepo.activityMs) {
      defaultRepo = repo;
    }
  }
  return { repos, defaultRepo };
}

export async function resolveRepoTarget(
  appDataDir,
  conversationId,
  { workspaceDir = '', repoRoot = '', allowSlowFallback = true } = {}
) {
  const cwd = String(workspaceDir || '').trim() || resolveConversationWorkspaceDir(appDataDir, conversationId);
  if (!cwd || !existsSync(cwd)) return { ok: false, reason: 'no-workspace' };

  const directFast = inspectGitHeadFast(cwd);
  if (directFast) {
    return {
      ok: true,
      workspaceDir: cwd,
      repoRoot: directFast.repoRoot,
      fastInfo: directFast,
      repos: [],
      isNestedRepo: false
    };
  }

  const { repos, defaultRepo } = discoverChildGitRepos(cwd);
  if (repos.length > 0) {
    const requestedKey = normalizeRepoRootKey(repoRoot);
    const selected = (requestedKey ? repos.find(item => item.repoRoot === requestedKey) : null) || defaultRepo || repos[0];
    return {
      ok: true,
      workspaceDir: cwd,
      repoRoot: selected.repoRoot,
      fastInfo: selected,
      repos: repos.map(item => ({
        repoRoot: item.repoRoot,
        repoName: item.repoName,
        currentBranch: item.currentBranch,
        detached: item.detached
      })),
      isNestedRepo: true
    };
  }

  if (allowSlowFallback) {
    const res = await runGit(['rev-parse', '--show-toplevel'], cwd);
    const fallbackRoot = res.ok ? res.stdout.trim() : '';
    if (fallbackRoot) {
      return {
        ok: true,
        workspaceDir: cwd,
        repoRoot: fallbackRoot,
        fastInfo: null,
        repos: [],
        isNestedRepo: false
      };
    }
  }

  return { ok: false, reason: 'not-git' };
}

function parseGitStatusBranchInfo(stdout = '') {
  const lines = String(stdout || '').split(/\r?\n/);
  const header = lines.find(l => l.startsWith('## ')) || '';
  const hasUpstream = Boolean(header && header.includes('...') && !/\[gone\]/i.test(header));
  const aheadMatch = header.match(/\[[^\]]*\bahead\s+(\d+)/i);
  const behindMatch = header.match(/\[[^\]]*\bbehind\s+(\d+)/i);
  const aheadCount = aheadMatch ? (Number(aheadMatch[1]) || 0) : 0;
  const behindCount = behindMatch ? (Number(behindMatch[1]) || 0) : 0;
  const dirtyCount = lines.filter(l => l.trim().length > 0 && !l.startsWith('## ')).length;
  return { dirtyCount, hasUpstream, aheadCount, behindCount };
}

/** Read current Git branch, local branches, and dirty file count for a conversation workspace. */
export async function getGitBranchStatus(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { workspaceDir = '', repoRoot = '', fast = false } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, {
    workspaceDir,
    repoRoot,
    allowSlowFallback: !fast
  });
  if (!target.ok) return { isGitRepo: false, reason: target.reason };

  const activeRepoRoot = target.repoRoot;
  const fastInfo = target.fastInfo;
  const isNestedRepo = Boolean(target.isNestedRepo);

  if (fast && fastInfo?.repoRoot && fastInfo.currentBranch) {
    const cached = REPO_STATUS_CACHE.get(activeRepoRoot);
    const activeCommitJob = getActiveSmartCommitSnapshot(activeRepoRoot, {
      currentBranch: fastInfo.currentBranch,
      dirtyCount: cached?.dirtyCount ?? 0,
      aheadCount: cached?.aheadCount ?? 0,
      hasUpstream: cached?.hasUpstream ?? false,
      partial: true
    });
    const conflictFast = fastInfo.gitDir ? detectGitConflictStateFast(fastInfo.gitDir) : null;
    return {
      isGitRepo: true,
      repoRoot: activeRepoRoot,
      repoName: fastInfo.repoName,
      currentBranch: fastInfo.currentBranch,
      detached: fastInfo.detached,
      dirtyCount: cached?.dirtyCount ?? 0,
      hasUpstream: cached?.hasUpstream ?? false,
      aheadCount: cached?.aheadCount ?? 0,
      behindCount: cached?.behindCount ?? 0,
      branches: cached?.branches ?? [],
      isNestedRepo,
      repos: target.repos,
      ...(conflictFast ? { conflict: conflictFast } : {}),
      ...(activeCommitJob ? { activeCommitJob } : {}),
      partial: true
    };
  }

  if (fast) {
    const symRes = await runGit(['symbolic-ref', '--short', '-q', 'HEAD'], activeRepoRoot);
    let detached = false;
    let currentBranch = symRes.ok ? symRes.stdout.trim() : '';
    if (!currentBranch) {
      detached = true;
      const headRes = await runGit(['rev-parse', '--short', 'HEAD'], activeRepoRoot);
      currentBranch = headRes.ok ? headRes.stdout.trim() : 'HEAD';
    }
    const cached = REPO_STATUS_CACHE.get(activeRepoRoot);
    const activeCommitJob = getActiveSmartCommitSnapshot(activeRepoRoot, {
      currentBranch,
      dirtyCount: cached?.dirtyCount ?? 0,
      aheadCount: cached?.aheadCount ?? 0,
      hasUpstream: cached?.hasUpstream ?? false,
      partial: true
    });
    return {
      isGitRepo: true,
      repoRoot: activeRepoRoot,
      repoName: basename(activeRepoRoot),
      currentBranch,
      detached,
      dirtyCount: cached?.dirtyCount ?? 0,
      hasUpstream: cached?.hasUpstream ?? false,
      aheadCount: cached?.aheadCount ?? 0,
      behindCount: cached?.behindCount ?? 0,
      branches: cached?.branches ?? [],
      isNestedRepo,
      repos: target.repos,
      ...(activeCommitJob ? { activeCommitJob } : {}),
      partial: true
    };
  }

  const prevCached = REPO_STATUS_CACHE.get(activeRepoRoot);
  const needSym = !fastInfo?.currentBranch;
  const [symRes, refsRes, statusRes, conflictState] = await Promise.all([
    needSym ? runGit(['symbolic-ref', '--short', '-q', 'HEAD'], activeRepoRoot) : Promise.resolve(null),
    runGit(
      ['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)%09%(HEAD)%09%(committerdate:relative)', 'refs/heads'],
      activeRepoRoot,
      { timeoutMs: 6000, maxBuffer: 4 * 1024 * 1024 }
    ),
    runGit(
      ['status', '--porcelain=v1', '--branch', '--no-renames', '--untracked-files=normal'],
      activeRepoRoot,
      { timeoutMs: 10000, maxBuffer: 8 * 1024 * 1024 }
    ),
    detectGitConflictState(activeRepoRoot)
  ]);

  let detached = false;
  let currentBranch = '';
  if (fastInfo?.currentBranch) {
    currentBranch = fastInfo.currentBranch;
    detached = fastInfo.detached;
  } else {
    currentBranch = symRes?.ok ? symRes.stdout.trim() : '';
    if (!currentBranch) {
      detached = true;
      const headRes = await runGit(['rev-parse', '--short', 'HEAD'], activeRepoRoot);
      currentBranch = headRes.ok ? headRes.stdout.trim() : 'HEAD';
    }
  }

  const branches = [];
  if (refsRes.ok) {
    for (const line of refsRes.stdout.split(/\r?\n/)) {
      if (!line) continue;
      const [name, headFlag, relDate = ''] = line.split('\t');
      if (!name) continue;
      branches.push({
        name,
        current: headFlag === '*' || (!detached && name === currentBranch),
        relDate
      });
    }
    branches.sort((a, b) => Number(b.current) - Number(a.current));
  } else if (Array.isArray(prevCached?.branches)) {
    branches.push(...prevCached.branches);
  }

  const dirtyUnknown = !statusRes.ok;
  const parsedStatus = statusRes.ok
    ? parseGitStatusBranchInfo(statusRes.stdout)
    : {
        dirtyCount: prevCached?.dirtyCount ?? 0,
        hasUpstream: prevCached?.hasUpstream ?? false,
        aheadCount: prevCached?.aheadCount ?? 0,
        behindCount: prevCached?.behindCount ?? 0
      };
  const { dirtyCount, hasUpstream, aheadCount, behindCount } = parsedStatus;

  setBoundedCache(
    REPO_STATUS_CACHE,
    activeRepoRoot,
    { dirtyCount, hasUpstream, aheadCount, behindCount, branches, at: Date.now() },
    REPO_STATUS_CACHE_LIMIT
  );
  const activeCommitJob = getActiveSmartCommitSnapshot(activeRepoRoot, {
    currentBranch,
    dirtyCount,
    aheadCount,
    hasUpstream,
    partial: false
  });
  const repos = target.repos.map(item => (
    item.repoRoot === activeRepoRoot
      ? { ...item, currentBranch, detached }
      : item
  ));

  return {
    isGitRepo: true,
    repoRoot: activeRepoRoot,
    repoName: basename(activeRepoRoot),
    currentBranch,
    detached,
    dirtyCount,
    hasUpstream,
    aheadCount,
    behindCount,
    isNestedRepo,
    repos,
    ...(conflictState?.inProgress ? {
      conflict: {
        inProgress: true,
        mode: conflictState.mode,
        unmergedCount: conflictState.unmergedCount,
        step: conflictState.step,
        totalSteps: conflictState.totalSteps,
        sourceLabel: conflictState.sourceLabel
      }
    } : {}),
    ...(dirtyUnknown ? { dirtyUnknown: true } : {}),
    ...(activeCommitJob ? { activeCommitJob } : {}),
    branches,
    partial: false
  };
}

/** Safely switch to an existing local Git branch without discarding local changes. */
export async function checkoutGitBranch(
  appDataDir = getAppDataDir(),
  conversationId = '',
  branchName = '',
  { workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const valid = await validateBranchName(targetRoot, branchName);
  if (!valid.ok) return valid;

  const refExists = await runGit(['show-ref', '--verify', '--quiet', `refs/heads/${valid.name}`], targetRoot);
  if (!refExists.ok) {
    return { ok: false, error: `本地分支 "${valid.name}" 不存在` };
  }

  const res = await runGit(['checkout', valid.name], targetRoot, 8000);
  if (!res.ok) {
    return { ok: false, error: formatGitError(res, '切换分支失败') };
  }

  if (activeCommitJobsByRepo.get(targetRoot)?.state === 'error') {
    activeCommitJobsByRepo.delete(targetRoot);
  }

  return {
    ok: true,
    status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
  };
}

/** Create a new local Git branch from HEAD and check it out. */
export async function createGitBranch(
  appDataDir = getAppDataDir(),
  conversationId = '',
  branchName = '',
  { workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const valid = await validateBranchName(targetRoot, branchName);
  if (!valid.ok) return valid;

  const refExists = await runGit(['show-ref', '--verify', '--quiet', `refs/heads/${valid.name}`], targetRoot);
  if (refExists.ok) {
    return { ok: false, error: '该分支已存在，可直接从列表切换' };
  }

  const res = await runGit(['checkout', '-b', valid.name], targetRoot, 8000);
  if (!res.ok) {
    return { ok: false, error: formatGitError(res, '创建分支失败') };
  }

  if (activeCommitJobsByRepo.get(targetRoot)?.state === 'error') {
    activeCommitJobsByRepo.delete(targetRoot);
  }

  return {
    ok: true,
    status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
  };
}

function getActiveSmartCommitSnapshot(
  repoRoot,
  { currentBranch = '', dirtyCount = 0, aheadCount = 0, hasUpstream = false, partial = false } = {}
) {
  if (!repoRoot) return null;
  const existing = activeCommitJobsByRepo.get(repoRoot);
  if (!existing) return null;
  const isPushing = existing.state === 'running' && existing.phase === 'pushing';
  if (!isPushing && Date.now() - existing.startedAt >= SMART_COMMIT_JOB_TTL_MS) return null;
  if (existing.state === 'running') {
    return snapshotSmartCommitJob(existing);
  }
  if (existing.state === 'error' && existing.failedPhase === 'pushing') {
    if (currentBranch && existing.branch && existing.branch !== currentBranch) {
      activeCommitJobsByRepo.delete(repoRoot);
      return null;
    }
    if (!partial && hasUpstream && Number(aheadCount) === 0 && Number(dirtyCount) === 0) {
      activeCommitJobsByRepo.delete(repoRoot);
      return null;
    }
    return snapshotSmartCommitJob(existing);
  }
  return null;
}

const SMART_COMMIT_JOB_TTL_MS = 10 * 60 * 1000;
const CLI_STATUS_CACHE_TTL_MS = 60 * 1000;
const CLI_USAGE_UNAVAILABLE_TTL_MS = 5 * 60 * 1000;
const activeCommitJobsByRepo = new Map();
const activeCommitJobsById = new Map();
const agyInstallState = { running: false, error: '' };
let cliStatusCache = { at: 0, value: null };
let cliUsageUnavailableUntil = 0;
let cliUsageInFlight = null;

export function clearRepoCommitJob(repoRoot, { onlyIfError = false } = {}) {
  if (!repoRoot) return;
  if (!onlyIfError || activeCommitJobsByRepo.get(repoRoot)?.state === 'error') {
    activeCommitJobsByRepo.delete(repoRoot);
  }
}

export function buildAugmentedEnv(env = process.env) {
  const srcEnv = env && typeof env === 'object' ? env : {};
  const home = homedir();
  const isWin = process.platform === 'win32';
  const pathKey = isWin
    ? (Object.keys(srcEnv).find(k => k.toLowerCase() === 'path') || 'PATH')
    : 'PATH';
  const extraPaths = isWin
    ? [
        'C:\\Program Files\\Git\\cmd',
        'C:\\Program Files (x86)\\Git\\cmd',
        join(srcEnv.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'Programs', 'Git', 'cmd'),
        join(home, 'scoop', 'shims'),
        join(home, '.local', 'bin'),
        join(home, '.antigravity', 'bin')
      ]
    : [
        join(home, '.local', 'bin'),
        join(home, '.antigravity', 'bin'),
        '/opt/homebrew/bin',
        '/usr/local/bin',
        '/usr/bin',
        '/bin'
      ];
  const curPath = String(srcEnv[pathKey] || '');
  const parts = curPath ? curPath.split(delimiter) : [];
  const merged = [];
  const seen = new Set();
  for (const p of [...extraPaths, ...parts]) {
    if (!p) continue;
    const normKey = isWin ? p.toLowerCase() : p;
    if (!seen.has(normKey)) {
      seen.add(normKey);
      merged.push(p);
    }
  }
  const nextEnv = { ...srcEnv };
  if (isWin) {
    for (const k of Object.keys(nextEnv)) {
      if (k.toLowerCase() === 'path' && k !== pathKey) delete nextEnv[k];
    }
  }
  nextEnv[pathKey] = merged.join(delimiter);
  nextEnv.GIT_TERMINAL_PROMPT = '0';
  return nextEnv;
}

function runCmd(cmd, args = [], { cwd, env = process.env, timeoutMs = 8000, maxBuffer = 2 * 1024 * 1024 } = {}) {
  return new Promise(resolve => {
    execFile(
      cmd,
      args,
      {
        ...(cwd ? { cwd } : {}),
        timeout: timeoutMs,
        maxBuffer,
        env: buildAugmentedEnv(env)
      },
      (err, stdout = '', stderr = '') => {
        if (!err) {
          resolve({ ok: true, code: 0, stdout: String(stdout), stderr: String(stderr) });
          return;
        }
        resolve({
          ok: false,
          code: err.code ?? 1,
          stdout: String(stdout),
          stderr: String(stderr || err.message || '')
        });
      }
    );
  });
}

async function findAgyCliPath(env = process.env) {
  const home = homedir();
  const candidates = [
    join(home, '.local', 'bin', 'agy'),
    join(home, '.antigravity', 'bin', 'agy'),
    '/opt/homebrew/bin/agy',
    '/usr/local/bin/agy'
  ];
  for (const candidate of candidates) {
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    } catch {}
  }
  const whichCmd = process.platform === 'win32' ? 'where' : 'which';
  const res = await runCmd(whichCmd, ['agy'], { env, timeoutMs: 2500 });
  if (res.ok) {
    const firstPath = res.stdout.split(/\r?\n/).map(s => s.trim()).find(Boolean);
    if (firstPath) return firstPath;
  }
  return '';
}

const ANSI_CSI_RE = /\x1b\[[0-9;]*[a-zA-Z]/g;

function parseAgyModelItems(rawText = '') {
  const items = [];
  const seen = new Set();
  for (const rawLine of String(rawText || '').replace(ANSI_CSI_RE, '').split('\n')) {
    // Spinner updates use bare '\r' before printing the first model on the same line
    const segments = rawLine.split('\r').map(s => s.trim()).filter(Boolean);
    if (!segments.length) continue;
    const trimmed = segments[segments.length - 1];
    if (!trimmed || /fetching\s+available\s+models/i.test(trimmed)) continue;
    if (/^(?:available|models|name|id|---)/i.test(trimmed)) continue;
    const cleaned = trimmed.replace(/^[*•-]\s+/, '').trim();
    const match = cleaned.match(/^([a-z0-9][a-z0-9._:/-]+)(?:\s+(.+))?$/i);
    if (!match) continue;
    const id = match[1].trim();
    const label = (match[2] || '').trim() || id;
    if (id && !seen.has(id)) {
      seen.add(id);
      items.push({ id, label });
    }
  }
  return items;
}

function parseAgyModelsOutput(rawText = '') {
  return parseAgyModelItems(rawText).map(m => m.id);
}

/** Inspect whether official `agy` CLI is installed and authenticated. */
export async function getAgyCliStatus({ env = process.env, force = false } = {}) {
  const now = Date.now();
  if (force) {
    cliUsageUnavailableUntil = 0;
  }
  if (!force && cliStatusCache.value && now - cliStatusCache.at < CLI_STATUS_CACHE_TTL_MS) {
    return {
      ...cliStatusCache.value,
      installing: agyInstallState.running,
      installError: agyInstallState.error
    };
  }

  const cliPath = await findAgyCliPath(env);
  if (!cliPath) {
    const status = {
      installed: false,
      path: '',
      version: '',
      authenticated: false,
      models: [],
      modelItems: [],
      installing: agyInstallState.running,
      installError: agyInstallState.error
    };
    cliStatusCache = { at: now, value: status };
    return status;
  }

  const [verRes, modelsRes] = await Promise.all([
    runCmd(cliPath, ['--version'], { env, timeoutMs: 5000 }),
    runCmd(cliPath, ['models'], { env, timeoutMs: 8000 })
  ]);

  const version = verRes.ok
    ? (verRes.stdout.split(/\r?\n/).map(s => s.trim()).find(Boolean) || '')
    : '';
  const combinedModelsOut = `${modelsRes.stdout}\n${modelsRes.stderr}`;
  const authFailed = /not\s+signed\s+in|please\s+(?:sign\s+in|log\s*in)|login\s+required|unauthorized|not\s+authenticated/i.test(combinedModelsOut);
  const modelItems = modelsRes.ok ? parseAgyModelItems(modelsRes.stdout) : [];
  const models = modelItems.map(m => m.id);
  const authenticated = Boolean(modelsRes.ok && !authFailed && modelsRes.stdout.trim().length > 0);

  const status = {
    installed: true,
    path: cliPath,
    version,
    authenticated,
    models,
    modelItems,
    installing: agyInstallState.running,
    installError: agyInstallState.error
  };
  cliStatusCache = { at: now, value: status };
  return status;
}

/** Install official Antigravity CLI (`agy`) using the documented installer script. */
export async function installAgyCli({ env = process.env } = {}) {
  if (agyInstallState.running) {
    return {
      ok: false,
      error: '正在安装 Antigravity CLI，请稍候...',
      status: await getAgyCliStatus({ env, force: false })
    };
  }
  if (process.platform === 'win32') {
    const status = await getAgyCliStatus({ env, force: true });
    return { ok: false, error: '暂不支持在 Windows 自动脚本安装，请参照官方文档安装 agy CLI', status };
  }

  agyInstallState.running = true;
  agyInstallState.error = '';
  try {
    const res = await runCmd(
      'bash',
      ['-lc', 'curl -fsSL https://antigravity.google/cli/install.sh | bash'],
      { env, timeoutMs: 120_000, maxBuffer: 4 * 1024 * 1024 }
    );
    cliStatusCache = { at: 0, value: null };
    cliUsageUnavailableUntil = 0;
    const status = await getAgyCliStatus({ env, force: true });
    if (!res.ok && !status.installed) {
      const detail = res.stderr.split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop() || '下载或安装脚本执行失败';
      agyInstallState.error = detail;
      return { ok: false, error: detail, status };
    }
    if (!status.installed) {
      agyInstallState.error = '安装脚本已执行，但未检测到 agy 可执行文件';
      return { ok: false, error: agyInstallState.error, status };
    }
    return { ok: true, error: '', status };
  } finally {
    agyInstallState.running = false;
  }
}

/** Open macOS Terminal running `agy` so the user can sign in once. */
export async function openAgyCliLogin({ env = process.env } = {}) {
  const cliPath = await findAgyCliPath(env);
  if (!cliPath) {
    return { ok: false, error: '尚未安装 Antigravity CLI，请先点击一键安装' };
  }
  if (process.platform !== 'darwin') {
    return { ok: false, error: `请在终端中执行 ${cliPath} 完成登录` };
  }
  const escapedShell = `'${cliPath.replace(/'/g, `'\\''`)}'`;
  const appleScriptCmd = `do script ${JSON.stringify(escapedShell)}`;
  const res = await runCmd(
    'osascript',
    ['-e', 'tell application "Terminal"', '-e', 'activate', '-e', appleScriptCmd, '-e', 'end tell'],
    { env, timeoutMs: 6000 }
  );
  if (!res.ok) {
    return { ok: false, error: res.stderr.trim() || `无法打开终端，请手动运行 ${cliPath} 登录` };
  }
  return { ok: true };
}

function parseAgyUsageJson(rawStdout = '') {
  const trimmed = String(rawStdout || '').trim();
  if (!trimmed) return null;
  const tryParse = str => {
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  };
  let parsed = tryParse(trimmed);
  if (!parsed) {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      parsed = tryParse(trimmed.slice(start, end + 1));
    }
  }
  const rawGroups = parsed?.command?.data?.groups || parsed?.data?.groups || parsed?.groups;
  if (!Array.isArray(rawGroups) || !rawGroups.length) return null;
  return rawGroups
    .filter(g => g && typeof g === 'object')
    .map(g => ({
      displayName: String(g.displayName || g.name || '').trim() || '模型额度',
      buckets: (Array.isArray(g.buckets) ? g.buckets : [])
        .filter(b => b && b.disabled !== true)
        .map(b => {
          const bucketId = String(b.bucketId || b.id || '');
          const win = b.window === 'weekly' || /weekly/i.test(bucketId) ? 'weekly' : '5h';
          const rawFrac = b.remaining_fraction ?? b.remainingFraction;
          const remainingFraction = typeof rawFrac === 'number' && Number.isFinite(rawFrac)
            ? Math.max(0, Math.min(1, rawFrac))
            : null;
          return {
            bucketId,
            window: win,
            remainingFraction,
            resetTime: b.reset_time || b.resetTime || null,
            description: String(b.description || '')
          };
        })
    }))
    .filter(g => g.buckets.length > 0);
}

/** Read account quota via official `agy usage --json`. */
export async function getAgyCliUsage({ env = process.env } = {}) {
  if (cliUsageInFlight) {
    return cliUsageInFlight;
  }
  if (Date.now() < cliUsageUnavailableUntil) {
    return { ok: false, fallback: true, reason: 'unavailable-cached' };
  }

  cliUsageInFlight = (async () => {
    try {
      const cliPath = await findAgyCliPath(env);
      if (!cliPath) {
        cliUsageUnavailableUntil = Date.now() + CLI_USAGE_UNAVAILABLE_TTL_MS;
        return { ok: false, fallback: true, reason: 'not-installed' };
      }

      const res = await runCmd(cliPath, ['usage', '--json'], {
        env,
        timeoutMs: 12_000,
        maxBuffer: 1024 * 1024
      });
      const combinedErr = `${res.stdout}\n${res.stderr}`;
      if (/unexpected argument|unknown command|unrecognized/i.test(combinedErr)) {
        cliUsageUnavailableUntil = Date.now() + CLI_USAGE_UNAVAILABLE_TTL_MS;
        return { ok: false, fallback: true, reason: 'unsupported' };
      }
      if (/not\s+signed\s+in|please\s+(?:sign\s+in|log\s*in)|login\s+required|unauthorized|not\s+authenticated/i.test(combinedErr)) {
        cliUsageUnavailableUntil = Date.now() + CLI_USAGE_UNAVAILABLE_TTL_MS;
        return { ok: false, fallback: true, reason: 'not-authenticated' };
      }
      if (!res.ok) {
        return { ok: false, fallback: true, reason: 'cli-failed' };
      }

      const groups = parseAgyUsageJson(res.stdout);
      if (!groups || !groups.length) {
        return { ok: false, fallback: true, reason: 'parse-failed' };
      }

      cliUsageUnavailableUntil = 0;
      return {
        ok: true,
        source: 'cli',
        fetchedAt: Date.now(),
        groups
      };
    } finally {
      cliUsageInFlight = null;
    }
  })();

  return cliUsageInFlight;
}

function parseGitStatusPorcelainZ(stdout = '') {
  const tokens = String(stdout || '').split('\0');
  const files = [];
  const renameSources = new Map();
  const fileStatuses = new Map();
  const seen = new Set();

  for (let i = 0; i < tokens.length; i++) {
    const entry = tokens[i];
    if (!entry || entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    const filePath = entry.slice(3);
    if (!filePath) continue;
    if (!seen.has(filePath)) {
      seen.add(filePath);
      files.push(filePath);
    }
    fileStatuses.set(filePath, xy);
    if (xy[0] === 'R' || xy[0] === 'C' || xy[1] === 'R' || xy[1] === 'C') {
      const origPath = tokens[i + 1];
      if (origPath) {
        renameSources.set(filePath, origPath);
        i += 1;
      }
    }
  }
  return { files, renameSources, fileStatuses };
}

async function collectRepoDiffContext(repoRoot, changedFiles, { hasHead, collapsedDirs = new Map() }) {
  const [statRes, cachedStatRes] = await Promise.all([
    runGit(['diff', '--stat'], repoRoot, 5000),
    runGit(['diff', '--cached', '--stat'], repoRoot, 5000)
  ]);

  const capText = (text, limit = 6000) => (
    text.length > limit ? `${text.slice(0, limit)}\n... (已截断)` : text
  );

  const sections = [];
  if (cachedStatRes.ok && cachedStatRes.stdout.trim()) {
    sections.push(`【已暂存统计】\n${capText(cachedStatRes.stdout.trim())}`);
  }
  if (statRes.ok && statRes.stdout.trim()) {
    sections.push(`【未暂存统计】\n${capText(statRes.stdout.trim())}`);
  }

  let budget = 34_000;
  for (const filePath of changedFiles) {
    if (budget <= 0) break;
    let snippet = '';
    if (filePath.endsWith('/')) {
      const info = collapsedDirs.get(filePath);
      snippet = info?.count > 0
        ? `[未跟踪目录，包含 ${info.count} 个文件，已折叠为目录条目]`
        : '[未跟踪目录，文件数量较多，已折叠为目录条目]';
    } else {
      const diffArgs = hasHead
        ? ['diff', 'HEAD', '--unified=2', '--', filePath]
        : ['diff', '--cached', '--unified=2', '--', filePath];
      const diffRes = await runGit(diffArgs, repoRoot, 4000);
      snippet = diffRes.ok ? diffRes.stdout.trim() : '';

      if (!snippet) {
        try {
          const absPath = join(repoRoot, filePath);
          if (existsSync(absPath) && statSync(absPath).isFile()) {
            const buf = readFileSync(absPath);
            if (!buf.subarray(0, 512).includes(0)) {
              const lines = buf.toString('utf8').split(/\r?\n/).slice(0, 60);
              snippet = `[新增文本文件前 ${lines.length} 行]\n${lines.join('\n')}`;
            } else {
              snippet = '[二进制或非文本文件]';
            }
          }
        } catch {}
      } else {
        const lines = snippet.split(/\r?\n/);
        if (lines.length > 110) {
          snippet = `${lines.slice(0, 110).join('\n')}\n... (已截断 ${lines.length - 110} 行)`;
        }
      }
    }

    if (snippet) {
      const block = `--- ${filePath} ---\n${snippet.slice(0, Math.min(snippet.length, 3200))}`;
      sections.push(block);
      budget -= block.length;
    }
  }

  return sections.join('\n\n');
}

function buildCliModelAttempts(rawModelId, availableModels = []) {
  const raw = String(rawModelId || '').trim() || 'gemini-4-hydrogen-low';
  const attempts = [];
  const pushAttempt = args => {
    const key = args.join('|');
    if (!attempts.some(a => a.join('|') === key)) attempts.push(args);
  };

  if (Array.isArray(availableModels) && availableModels.includes(raw)) {
    pushAttempt(['--model', raw]);
  }

  const m = raw.match(/^(.*?)-(low|medium|high|xhigh)$/i);
  if (m) {
    const base = m[1];
    const effort = m[2].toLowerCase() === 'xhigh' ? 'max' : m[2].toLowerCase();
    const matchedBase = Array.isArray(availableModels)
      ? availableModels.find(id => id.toLowerCase() === base.toLowerCase()) || base
      : base;
    pushAttempt(['--model', matchedBase, '--effort', effort]);
    pushAttempt(['--model', matchedBase]);
  } else {
    pushAttempt(['--model', raw]);
  }
  pushAttempt([]);
  return attempts;
}

function extractCommitPlanJson(rawStdout = '') {
  const candidates = [];
  const trimmed = String(rawStdout || '').trim();
  if (!trimmed) return null;

  const tryParse = str => {
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  };

  const inspectObj = obj => {
    if (!obj || typeof obj !== 'object') return null;
    if (Array.isArray(obj.commits)) return obj;
    for (const k of ['structured_output', 'output', 'result', 'response', 'text', 'content']) {
      const val = obj[k];
      if (!val) continue;
      if (typeof val === 'object' && Array.isArray(val.commits)) return val;
      if (typeof val === 'string') {
        const inner = extractCommitPlanJson(val);
        if (inner) return inner;
      }
    }
    return null;
  };

  const direct = tryParse(trimmed);
  if (direct) {
    const found = inspectObj(direct);
    if (found) return found;
  }

  for (const line of trimmed.split(/\r?\n/)) {
    const parsedLine = tryParse(line.trim());
    if (parsedLine) candidates.push(parsedLine);
  }
  for (let i = candidates.length - 1; i >= 0; i--) {
    const found = inspectObj(candidates[i]);
    if (found) return found;
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const parsedFence = tryParse(fenced[1].trim());
    const found = inspectObj(parsedFence);
    if (found) return found;
  }

  const braceStart = trimmed.indexOf('{');
  const braceEnd = trimmed.lastIndexOf('}');
  if (braceStart >= 0 && braceEnd > braceStart) {
    const parsedSlice = tryParse(trimmed.slice(braceStart, braceEnd + 1));
    const found = inspectObj(parsedSlice);
    if (found) return found;
  }

  return null;
}

function normalizeCommitGroups(rawPlan, changedFiles) {
  const validSet = new Set(changedFiles);
  const assigned = new Set();
  const groups = [];

  for (const item of Array.isArray(rawPlan?.commits) ? rawPlan.commits : []) {
    if (!item || typeof item !== 'object') continue;
    const msg = String(item.message || '').replace(/[\r\n]+/g, ' ').trim();
    if (!msg) continue;
    const files = [];
    for (const f of Array.isArray(item.files) ? item.files : []) {
      const clean = String(f || '').trim();
      if (!clean || !validSet.has(clean) || assigned.has(clean)) continue;
      assigned.add(clean);
      files.push(clean);
    }
    if (files.length > 0) {
      groups.push({ message: msg, files });
    }
  }

  const leftover = changedFiles.filter(f => !assigned.has(f));
  if (leftover.length > 0) {
    groups.push({
      message: groups.length === 0 ? 'chore(仓库): 提交工作区变更' : 'chore(仓库): 提交其余未分组变更',
      files: leftover
    });
  }
  return groups;
}

function snapshotSmartCommitJob(job) {
  if (!job) return null;
  return {
    jobId: job.jobId,
    kind: job.kind || 'smart-commit',
    repoRoot: job.repoRoot,
    repoName: job.repoName,
    branch: job.branch,
    model: job.model,
    state: job.state,
    phase: job.phase || '',
    failedPhase: job.failedPhase || '',
    code: job.code || '',
    error: job.error || '',
    hasRemote: job.hasRemote,
    pushed: Boolean(job.pushed),
    pushedCount: Number(job.pushedCount) || 0,
    totalPlanned: Number(job.totalPlanned) || 0,
    initialDirtyCount: job.initialDirtyCount,
    dirtyCount: job.dirtyCount,
    aheadCount: job.aheadCount,
    commits: Array.isArray(job.commits) ? job.commits.slice() : [],
    startedAt: job.startedAt,
    finishedAt: job.finishedAt || 0
  };
}

export async function resolvePushTarget(repoRoot, fallbackBranch = '') {
  const [remoteRes, upstreamRes, symRes] = await Promise.all([
    runGit(['remote'], repoRoot, 4000),
    runGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], repoRoot, 4000),
    runGit(['symbolic-ref', '--short', '-q', 'HEAD'], repoRoot, 4000)
  ]);

  const remotes = remoteRes.ok
    ? remoteRes.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    : [];
  const defaultRemote = remotes.includes('origin') ? 'origin' : (remotes[0] || '');
  const hasUpstream = upstreamRes.ok && Boolean(upstreamRes.stdout.trim());
  const currentBranch = (symRes.ok && symRes.stdout.trim()) || fallbackBranch || '';
  const detached = !symRes.ok || !symRes.stdout.trim();

  return { remotes, defaultRemote, hasRemote: remotes.length > 0, hasUpstream, currentBranch, detached };
}

function isNonFastForwardPushError(res) {
  const combined = `${res?.stderr || ''}\n${res?.stdout || ''}`;
  if (/remote rejected|hook declined|protected branch|pre-receive/i.test(combined)) {
    return false;
  }
  return /non-fast-forward|fetch first|Updates were rejected because the remote contains work|Updates were rejected because the tip of your current branch is behind/i.test(combined);
}

export async function executeGitPushForJob(job) {
  const target = await resolvePushTarget(job.repoRoot, job.branch);
  job.hasRemote = target.hasRemote;
  job.hasUpstream = target.hasUpstream;
  if (target.currentBranch) job.branch = target.currentBranch;

  if (!target.hasRemote) {
    return { ok: false, code: 'NO_REMOTE', error: '当前仓库未配置远端仓库，无法推送' };
  }
  if (target.detached && !target.hasUpstream) {
    return { ok: false, code: 'DETACHED_HEAD', error: '当前处于游离 HEAD 状态，请先切换到本地分支后再推送' };
  }

  const pushArgs = target.hasUpstream
    ? ['push']
    : ['push', '-u', target.defaultRemote, target.currentBranch];

  let pushRes = await runGit(pushArgs, job.repoRoot, { timeoutMs: 0, maxBuffer: 4 * 1024 * 1024 });
  if (!pushRes.ok && isNonFastForwardPushError(pushRes)) {
    const cleanCheck = await runGit(['status', '--porcelain=v1'], job.repoRoot, 5000);
    if (cleanCheck.ok && !cleanCheck.stdout.trim()) {
      const pullRes = await runGit(['pull', '--rebase'], job.repoRoot, { timeoutMs: 0, maxBuffer: 4 * 1024 * 1024 });
      if (!pullRes.ok) {
        const conflictState = await detectGitConflictState(job.repoRoot);
        const prefix = job.commits.length > 0 ? `已提交 ${job.commits.length} 笔，` : '';
        if (conflictState.inProgress && conflictState.unmergedCount > 0) {
          // Keep the rebase conflict state intact so the user can resolve it in the 3-pane modal
          return {
            ok: false,
            code: 'PUSH_CONFLICT',
            conflict: {
              inProgress: true,
              mode: conflictState.mode,
              unmergedCount: conflictState.unmergedCount,
              step: conflictState.step,
              totalSteps: conflictState.totalSteps,
              sourceLabel: conflictState.sourceLabel
            },
            error: `${prefix}远端存在冲突，请打开冲突解决面板处理（或放弃变基恢复原状）`
          };
        }
        if (conflictState.inProgress) {
          await runGit(['rebase', '--abort'], job.repoRoot, 8000);
        }
        return {
          ok: false,
          code: 'PUSH_FAILED',
          error: `${prefix}${formatGitError(pullRes, '同步远端失败，请手动拉取后重试')}`
        };
      }
      pushRes = await runGit(pushArgs, job.repoRoot, { timeoutMs: 0, maxBuffer: 4 * 1024 * 1024 });
    }
  }

  if (!pushRes.ok) {
    const prefix = job.commits.length > 0 ? `已提交 ${job.commits.length} 笔，但` : '';
    const detail = formatGitPushError(pushRes, '推送远端失败');
    return {
      ok: false,
      code: pushRes.timedOut ? 'PUSH_TIMEOUT' : 'PUSH_FAILED',
      error: prefix ? `${prefix}${detail}` : detail
    };
  }

  return { ok: true };
}

function isCachedOnlyRemovalGroup(repoRoot, group, fileStatuses) {
  for (const f of group.files || []) {
    if (fileStatuses?.get(f) === 'D ' && existsSync(join(repoRoot, f))) {
      return true;
    }
  }
  return false;
}

function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export async function stageAndCommitGroup(repoRoot, group, { renameSources = new Map(), fileStatuses = new Map() } = {}) {
  const pathspecs = [];
  const pathspecSet = new Set();
  const pushPathspec = p => {
    if (p && !pathspecSet.has(p)) {
      pathspecSet.add(p);
      pathspecs.push(p);
    }
  };

  const toAdd = [];
  const toAddDirs = [];
  const toRemove = [];
  for (const f of group.files || []) {
    pushPathspec(f);
    const orig = renameSources.get(f);
    if (orig) pushPathspec(orig);

    const xy = fileStatuses.get(f) || '';
    if (xy && xy[1] === ' ') {
      continue;
    }
    if (xy[1] === 'D') {
      toRemove.push(f);
    } else if (f.endsWith('/')) {
      toAddDirs.push(f);
    } else {
      toAdd.push(f);
    }
  }

  for (const chunk of chunkArray(toRemove, 200)) {
    const rmRes = await runGit(['rm', '--cached', '--ignore-unmatch', '--quiet', '--', ...chunk], repoRoot, 15_000);
    if (!rmRes.ok) {
      return { ok: false, error: formatGitError(rmRes, '暂存删除文件失败') };
    }
  }
  for (const chunk of chunkArray(toAdd, 200)) {
    const addRes = await runGit(['add', '-f', '--', ...chunk], repoRoot, 15_000);
    if (!addRes.ok) {
      return { ok: false, error: formatGitError(addRes, '暂存改动文件失败') };
    }
  }
  for (const chunk of chunkArray(toAddDirs, 50)) {
    const addDirRes = await runGit(['add', '--', ...chunk], repoRoot, 30_000);
    if (!addDirRes.ok) {
      return { ok: false, error: formatGitError(addDirRes, '暂存未跟踪目录失败') };
    }
  }

  const allStagedRes = await runGit(
    ['diff', '--cached', '--name-only', '-z'],
    repoRoot,
    { timeoutMs: 8000, maxBuffer: 8 * 1024 * 1024 }
  );
  const allStagedFiles = allStagedRes.ok
    ? allStagedRes.stdout.split('\0').filter(Boolean)
    : [];
  const dirPathspecs = pathspecs.filter(p => p.endsWith('/'));
  const matchesPathspec = p => pathspecSet.has(p) || dirPathspecs.some(d => p.startsWith(d));
  const groupStagedFiles = allStagedFiles.filter(matchesPathspec);
  if (!groupStagedFiles.length) {
    return { ok: true, skipped: true };
  }

  const hasOtherStaged = allStagedFiles.some(p => !matchesPathspec(p));
  const commitRes = !hasOtherStaged
    ? await runGit(['commit', '-m', group.message], repoRoot, 30_000)
    : (pathspecs.length <= 200
      ? await runGit(['commit', '--only', '-m', group.message, '--', ...pathspecs], repoRoot, 30_000)
      : await runGit(
          ['commit', '--only', '-m', group.message, '--pathspec-from-file=-', '--pathspec-file-nul'],
          repoRoot,
          { timeoutMs: 30_000, stdin: pathspecs.join('\0') }
        ));
  if (!commitRes.ok) {
    return { ok: false, error: formatGitError(commitRes, '执行 git commit 失败') };
  }

  const hashRes = await runGit(['rev-parse', '--short', 'HEAD'], repoRoot, 4000);
  return {
    ok: true,
    skipped: false,
    hash: hashRes.ok ? hashRes.stdout.trim() : ''
  };
}

async function runSilentCliCommitJob(job, { agyPath, changedFiles, renameSources, fileStatuses = new Map(), diffContext, hasHead, availableModels, env }) {
  try {
    const schemaJson = JSON.stringify({
      type: 'object',
      additionalProperties: false,
      required: ['commits'],
      properties: {
        commits: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['message', 'files'],
            properties: {
              message: { type: 'string', minLength: 4 },
              files: { type: 'array', minItems: 1, items: { type: 'string' } }
            }
          }
        }
      }
    });

    const prompt = [
      '你是 Git 提交规划助手。请根据下面的改动文件列表和 diff 摘要，把所有未提交文件按功能模块分组。',
      '要求：',
      '1. 只能输出 JSON（符合给定 schema），不要执行任何 shell 命令或修改文件。',
      '2. 必须覆盖清单中的每一个文件路径，每个文件只能出现一次，路径必须与清单完全一致。',
      '3. 每组 message 必须是言简意赅的中文 Conventional Commits，例如 `feat(分支栏): 新增按功能静默提交与推送`、`style(弹窗): 隐藏排队栏重复下拉箭头`，控制在 15~30 个汉字以内。',
      '',
      `【全部待提交文件路径（共 ${changedFiles.length} 项）】`,
      ...changedFiles.map(f => `- ${f}`),
      '',
      diffContext
    ].join('\n');

    const MAX_CLI_PROMPT_BYTES = 160 * 1024;
    const MAX_CLI_CHANGED_FILES = 500;
    if (changedFiles.length > MAX_CLI_CHANGED_FILES || Buffer.byteLength(prompt, 'utf8') > MAX_CLI_PROMPT_BYTES) {
      job.state = 'error';
      job.phase = 'error';
      job.failedPhase = 'analyzing';
      job.error = `待提交文件过多（共 ${changedFiles.length} 项），超出单次智能提交分析上限，请先将 node_modules/构建产物加入 .gitignore 或分批提交`;
      job.finishedAt = Date.now();
      return;
    }

    const attempts = buildCliModelAttempts(job.model, availableModels);
    let cliRes = null;
    for (const modelArgs of attempts) {
      cliRes = await runCmd(
        agyPath,
        [...modelArgs, '-p', prompt, '--disable-slash-commands', '--output-format', 'json', '--json-schema', schemaJson],
        { cwd: job.repoRoot, env, timeoutMs: 120_000, maxBuffer: 4 * 1024 * 1024 }
      );
      const errTxt = `${cliRes.stdout}\n${cliRes.stderr}`;
      if (cliRes.ok) break;
      if (/not\s+signed\s+in|please\s+(?:sign\s+in|log\s*in)|login\s+required|unauthorized|not\s+authenticated/i.test(errTxt)) {
        job.state = 'error';
        job.phase = 'error';
        job.failedPhase = 'analyzing';
        job.code = 'CLI_NOT_AUTH';
        job.error = 'Antigravity CLI 尚未登录，请在设置中点击「终端登录」后重试';
        job.finishedAt = Date.now();
        return;
      }
      if (!/unknown|invalid|unrecognized|unsupported|not\s+found/i.test(errTxt)) {
        break;
      }
    }

    if (!cliRes?.ok) {
      const detail = (cliRes?.stderr || cliRes?.stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop() || '';
      job.state = 'error';
      job.phase = 'error';
      job.failedPhase = 'analyzing';
      job.error = /\bE2BIG\b/i.test(detail)
        ? '待提交文件过多（超出系统命令行参数上限 E2BIG），请先将 node_modules/构建产物加入 .gitignore 后重试'
        : (detail || '调用 Antigravity CLI 分析变更失败');
      job.finishedAt = Date.now();
      return;
    }

    const parsedPlan = extractCommitPlanJson(cliRes.stdout);
    const groups = normalizeCommitGroups(parsedPlan, changedFiles);
    if (!groups.length) {
      job.state = 'error';
      job.phase = 'error';
      job.failedPhase = 'analyzing';
      job.error = 'CLI 未返回有效的提交分组方案';
      job.finishedAt = Date.now();
      return;
    }

    const orderedGroups = [...groups].sort((a, b) => (
      Number(isCachedOnlyRemovalGroup(job.repoRoot, a, fileStatuses))
      - Number(isCachedOnlyRemovalGroup(job.repoRoot, b, fileStatuses))
    ));

    job.phase = 'committing';
    job.totalPlanned = orderedGroups.length;

    for (const group of orderedGroups) {
      const outcome = await stageAndCommitGroup(job.repoRoot, group, { renameSources, fileStatuses });
      if (!outcome.ok) {
        job.state = 'error';
        job.phase = 'error';
        job.failedPhase = 'committing';
        job.error = outcome.error;
        job.finishedAt = Date.now();
        return;
      }
      if (outcome.skipped) continue;

      job.commits.unshift({
        hash: outcome.hash || '',
        subject: group.message
      });
      if (hasHead === false) hasHead = true;
    }

    job.dirtyCount = 0;

    if (job.hasRemote) {
      job.phase = 'pushing';
      const pushOutcome = await executeGitPushForJob(job);
      if (!pushOutcome.ok) {
        job.state = 'error';
        job.phase = 'error';
        job.failedPhase = 'pushing';
        job.code = pushOutcome.code || 'PUSH_FAILED';
        job.error = pushOutcome.error;
        job.finishedAt = Date.now();
        return;
      }
      job.pushed = true;
      job.pushedCount = job.commits.length;
    }

    job.aheadCount = 0;
    job.phase = 'done';
    job.state = 'done';
    job.finishedAt = Date.now();
  } catch (err) {
    const prevPhase = job.phase === 'pushing' ? 'pushing' : (job.phase === 'committing' ? 'committing' : 'analyzing');
    job.state = 'error';
    job.phase = 'error';
    job.failedPhase = prevPhase;
    job.error = err?.message || '后台静默提交异常';
    job.finishedAt = Date.now();
  }
}

async function runPushOnlyJob(job) {
  try {
    job.phase = 'pushing';
    const pushOutcome = await executeGitPushForJob(job);
    if (!pushOutcome.ok) {
      job.state = 'error';
      job.phase = 'error';
      job.failedPhase = 'pushing';
      job.code = pushOutcome.code || 'PUSH_FAILED';
      job.error = pushOutcome.error;
      job.finishedAt = Date.now();
      return;
    }
    job.pushed = true;
    job.pushedCount = Math.max(Number(job.aheadCount) || 0, job.commits.length);
    job.aheadCount = 0;
    job.phase = 'done';
    job.state = 'done';
    job.finishedAt = Date.now();
  } catch (err) {
    job.state = 'error';
    job.phase = 'error';
    job.failedPhase = 'pushing';
    job.error = err?.message || '推送远端异常';
    job.finishedAt = Date.now();
  }
}

const MAX_UNTRACKED_DIR_EXPAND_FILES = 60;

async function collectSmartCommitStatus(targetRoot) {
  const normalRes = await runGit(
    ['status', '--porcelain=v1', '--untracked-files=normal', '-z'],
    targetRoot,
    { timeoutMs: 12000, maxBuffer: 8 * 1024 * 1024 }
  );
  if (!normalRes.ok) {
    return { ok: false, error: formatGitError(normalRes, '读取工作区变更文件失败') };
  }

  const parsed = parseGitStatusPorcelainZ(normalRes.stdout);
  const files = [];
  const seen = new Set();
  const renameSources = new Map();
  const fileStatuses = new Map();
  const collapsedDirs = new Map();

  for (const f of parsed.files) {
    const xy = parsed.fileStatuses.get(f) || '';
    if (xy === '??' && f.endsWith('/')) {
      const subRes = await runGit(
        ['status', '--porcelain=v1', '-uall', '-z', '--', f],
        targetRoot,
        { timeoutMs: 6000, maxBuffer: 4 * 1024 * 1024 }
      );
      if (subRes.ok) {
        const sub = parseGitStatusPorcelainZ(subRes.stdout);
        if (sub.files.length > 0 && sub.files.length <= MAX_UNTRACKED_DIR_EXPAND_FILES) {
          for (const sf of sub.files) {
            if (!seen.has(sf)) {
              seen.add(sf);
              files.push(sf);
            }
            fileStatuses.set(sf, sub.fileStatuses.get(sf) || '??');
          }
          continue;
        }
        if (!seen.has(f)) {
          seen.add(f);
          files.push(f);
        }
        fileStatuses.set(f, '??');
        collapsedDirs.set(f, { count: sub.files.length, overflow: false });
        continue;
      }
      if (!seen.has(f)) {
        seen.add(f);
        files.push(f);
      }
      fileStatuses.set(f, '??');
      collapsedDirs.set(f, { count: 0, overflow: true });
      continue;
    }

    if (!seen.has(f)) {
      seen.add(f);
      files.push(f);
    }
    fileStatuses.set(f, xy);
    const orig = parsed.renameSources.get(f);
    if (orig) renameSources.set(f, orig);
  }

  return { ok: true, files, renameSources, fileStatuses, collapsedDirs };
}

/** Start a silent background `agy` CLI task to group changes by feature, commit with concise Chinese messages, and push. */
export async function startSmartCommitAndPush(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { model = '', workspaceDir = '', repoRoot = '', env = process.env } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const existing = activeCommitJobsByRepo.get(targetRoot);
  if (existing && existing.state === 'running' && (existing.phase === 'pushing' || Date.now() - existing.startedAt < SMART_COMMIT_JOB_TTL_MS)) {
    return { ok: true, job: snapshotSmartCommitJob(existing), reused: true };
  }

  const status = await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot });
  if (!status.isGitRepo || !(Number(status.dirtyCount) > 0)) {
    return { ok: false, error: '当前工作区没有未提交的修改' };
  }

  const cliStatus = await getAgyCliStatus({ env, force: false });
  if (!cliStatus.installed || !cliStatus.path) {
    return {
      ok: false,
      code: 'CLI_NOT_INSTALLED',
      error: '尚未安装 Antigravity CLI，请先在 Vantage 设置中一键安装'
    };
  }
  if (!cliStatus.authenticated) {
    return {
      ok: false,
      code: 'CLI_NOT_AUTH',
      error: 'Antigravity CLI 尚未登录，请在 Vantage 设置中点击「终端登录」'
    };
  }

  const [headRes, remoteRes, upstreamRes, statusCollection] = await Promise.all([
    runGit(['rev-parse', 'HEAD'], targetRoot),
    runGit(['remote'], targetRoot),
    runGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], targetRoot),
    collectSmartCommitStatus(targetRoot)
  ]);

  if (!statusCollection.ok) {
    return { ok: false, error: statusCollection.error };
  }

  const hasHead = headRes.ok && Boolean(headRes.stdout.trim());
  const hasRemote = remoteRes.ok && remoteRes.stdout.trim().length > 0;
  const hasUpstream = upstreamRes.ok && upstreamRes.stdout.trim().length > 0;
  const { files: changedFiles, renameSources, fileStatuses, collapsedDirs } = statusCollection;

  if (!changedFiles.length) {
    return { ok: false, error: '未检测到可提交的变更文件' };
  }

  const diffContext = await collectRepoDiffContext(targetRoot, changedFiles, { hasHead, collapsedDirs });
  const modelId = String(model || '').trim() || 'gemini-4-hydrogen-low';
  const jobId = randomUUID();

  const job = {
    jobId,
    kind: 'smart-commit',
    repoRoot: targetRoot,
    repoName: status.repoName || basename(targetRoot),
    branch: status.currentBranch || 'main',
    model: modelId,
    hasRemote,
    hasUpstream,
    initialDirtyCount: changedFiles.length,
    dirtyCount: changedFiles.length,
    aheadCount: Number(status.aheadCount) || 0,
    totalPlanned: 0,
    commits: [],
    phase: 'analyzing',
    failedPhase: '',
    state: 'running',
    pushed: false,
    pushedCount: 0,
    code: '',
    error: '',
    startedAt: Date.now(),
    finishedAt: 0
  };

  activeCommitJobsByRepo.set(targetRoot, job);
  activeCommitJobsById.set(jobId, job);

  void runSilentCliCommitJob(job, {
    agyPath: cliStatus.path,
    changedFiles,
    renameSources,
    fileStatuses,
    diffContext,
    hasHead,
    availableModels: cliStatus.models || [],
    env
  });

  return { ok: true, job: snapshotSmartCommitJob(job), status };
}

/** Start or retry a background `git push` task for local commits on the current branch. */
export async function startGitPush(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const existing = activeCommitJobsByRepo.get(targetRoot);
  if (existing && existing.state === 'running' && (existing.phase === 'pushing' || Date.now() - existing.startedAt < SMART_COMMIT_JOB_TTL_MS)) {
    return { ok: true, job: snapshotSmartCommitJob(existing), reused: true };
  }

  const status = await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot });
  if (!status.isGitRepo) {
    return { ok: false, error: '当前工作区不是 Git 仓库' };
  }
  if (status.detached) {
    return { ok: false, code: 'DETACHED_HEAD', error: '当前处于游离 HEAD 状态，请先切换到本地分支后再推送' };
  }

  const pushTarget = await resolvePushTarget(targetRoot, status.currentBranch || 'main');
  if (!pushTarget.hasRemote) {
    return { ok: false, code: 'NO_REMOTE', error: '当前仓库未配置远端仓库，无法推送' };
  }

  const canCarryPrev = Boolean(
    existing
    && existing.state === 'error'
    && existing.failedPhase === 'pushing'
    && (!existing.branch || existing.branch === status.currentBranch)
  );
  const carriedCommits = canCarryPrev && Array.isArray(existing.commits) ? existing.commits.slice() : [];
  const carriedDirty = canCarryPrev ? (Number(existing.initialDirtyCount) || 0) : 0;

  const jobId = randomUUID();
  const job = {
    jobId,
    kind: 'push',
    repoRoot: targetRoot,
    repoName: status.repoName || basename(targetRoot),
    branch: status.currentBranch || pushTarget.currentBranch || 'main',
    model: canCarryPrev ? (existing.model || '') : '',
    hasRemote: pushTarget.hasRemote,
    hasUpstream: pushTarget.hasUpstream,
    initialDirtyCount: carriedDirty,
    dirtyCount: Number(status.dirtyCount) || 0,
    aheadCount: Number(status.aheadCount) || 0,
    totalPlanned: carriedCommits.length,
    commits: carriedCommits,
    phase: 'pushing',
    failedPhase: '',
    state: 'running',
    pushed: false,
    pushedCount: 0,
    code: '',
    error: '',
    startedAt: Date.now(),
    finishedAt: 0
  };

  activeCommitJobsByRepo.set(targetRoot, job);
  activeCommitJobsById.set(jobId, job);

  void runPushOnlyJob(job);

  return { ok: true, job: snapshotSmartCommitJob(job), status };
}

/** Poll status and commit progress for an active smart-commit or push job. */
export async function getSmartCommitStatus(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { jobId = '', workspaceDir = '', repoRoot = '' } = {}
) {
  let job = jobId ? activeCommitJobsById.get(String(jobId).trim()) : null;
  let resolvedRepoRoot = '';
  if (!job) {
    const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
    if (target.ok) {
      resolvedRepoRoot = target.repoRoot;
      job = activeCommitJobsByRepo.get(target.repoRoot) || null;
    }
  }

  const targetRoot = job?.repoRoot || repoRoot || resolvedRepoRoot;
  const hasWorkspaceContext = Boolean(String(workspaceDir || '').trim() || resolveConversationWorkspaceDir(appDataDir, conversationId));
  const status = await getGitBranchStatus(
    appDataDir,
    conversationId,
    hasWorkspaceContext
      ? { workspaceDir, repoRoot: targetRoot }
      : { workspaceDir: targetRoot, repoRoot: targetRoot }
  );

  if (!job) {
    return { ok: true, job: null, status };
  }

  if (job.state === 'running' && job.phase !== 'pushing' && Date.now() - job.startedAt > SMART_COMMIT_JOB_TTL_MS) {
    job.failedPhase = job.phase === 'committing' ? 'committing' : 'analyzing';
    job.state = 'error';
    job.phase = 'error';
    job.error = '后台静默提交超时';
    job.finishedAt = Date.now();
  }

  if (status.isGitRepo) {
    job.dirtyCount = Number(status.dirtyCount) || 0;
    if (job.state !== 'done') {
      job.aheadCount = Number(status.aheadCount) || 0;
    }
  }

  return { ok: true, job: snapshotSmartCommitJob(job), status };
}
