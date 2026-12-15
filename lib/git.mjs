import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAppDataDir, readConversationSummaries } from './database.mjs';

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
      const stripped = trimmed.replace(/^file:\/\//i, '');
      try {
        return decodeURIComponent(stripped);
      } catch {
        return stripped;
      }
    }
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return '';
  return trimmed;
}

/** Resolve the first existing local workspace directory for a conversation. */
export function resolveConversationWorkspaceDir(appDataDir = getAppDataDir(), conversationId = '') {
  const id = String(conversationId || '').trim();
  if (!id) return '';
  const summaries = readConversationSummaries(appDataDir);
  const item = summaries.get(id);
  if (!item?.workspaceUris) return '';
  for (const raw of parseWorkspaceUriList(item.workspaceUris)) {
    const dir = decodeWorkspaceUri(raw);
    if (!dir) continue;
    try {
      if (existsSync(dir) && statSync(dir).isDirectory()) return dir;
    } catch {}
  }
  return '';
}

function runGit(args, cwd, timeoutMs = 4000) {
  return new Promise(resolve => {
    execFile(
      'git',
      args,
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
      },
      (err, stdout = '', stderr = '') => {
        if (!err) {
          resolve({ ok: true, stdout: String(stdout), stderr: String(stderr) });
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

function formatGitError(stderr, fallback = 'Git 操作失败') {
  const raw = String(stderr || '').replace(/^error:\s*/im, '').trim();
  if (/Your local changes to the following files would be overwritten/i.test(raw)) {
    return '当前工作区有未提交修改与目标分支冲突，请先提交或暂存后再切换';
  }
  if (/Please commit your changes or stash them/i.test(raw)) {
    return '当前工作区有未提交修改与目标分支冲突，请先提交或暂存后再切换';
  }
  if (/already exists/i.test(raw)) {
    return '分支已存在';
  }
  if (/not a git repository/i.test(raw)) {
    return '当前工作区不是 Git 仓库';
  }
  if (/did not match any file\(s\) known to git|pathspec .* did not match/i.test(raw)) {
    return '目标分支不存在';
  }
  const firstLine = raw.split(/\r?\n/).find(Boolean)?.trim();
  return firstLine || fallback;
}

async function validateBranchName(cwd, rawName) {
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

async function resolveRepoRoot(appDataDir, conversationId, workspaceDir) {
  const cwd = String(workspaceDir || '').trim() || resolveConversationWorkspaceDir(appDataDir, conversationId);
  if (!cwd || !existsSync(cwd)) return '';
  const res = await runGit(['rev-parse', '--show-toplevel'], cwd);
  return res.ok ? res.stdout.trim() : '';
}

/** Read current Git branch, local branches, and dirty file count for a conversation workspace. */
export async function getGitBranchStatus(appDataDir = getAppDataDir(), conversationId = '', { workspaceDir } = {}) {
  const repoRoot = await resolveRepoRoot(appDataDir, conversationId, workspaceDir);
  if (!repoRoot) return { isGitRepo: false };

  const [symRes, refsRes, statusRes] = await Promise.all([
    runGit(['symbolic-ref', '--short', '-q', 'HEAD'], repoRoot),
    runGit(['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)%09%(HEAD)%09%(committerdate:relative)', 'refs/heads'], repoRoot),
    runGit(['status', '--porcelain=v1', '--untracked-files=normal'], repoRoot)
  ]);

  let detached = false;
  let currentBranch = symRes.ok ? symRes.stdout.trim() : '';
  if (!currentBranch) {
    detached = true;
    const headRes = await runGit(['rev-parse', '--short', 'HEAD'], repoRoot);
    currentBranch = headRes.ok ? headRes.stdout.trim() : 'HEAD';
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
  }

  const dirtyCount = statusRes.ok
    ? statusRes.stdout.split(/\r?\n/).filter(l => l.trim().length > 0).length
    : 0;

  return {
    isGitRepo: true,
    repoRoot,
    repoName: basename(repoRoot),
    currentBranch,
    detached,
    dirtyCount,
    branches
  };
}

/** Safely switch to an existing local Git branch without discarding local changes. */
export async function checkoutGitBranch(appDataDir = getAppDataDir(), conversationId = '', branchName = '', { workspaceDir } = {}) {
  const repoRoot = await resolveRepoRoot(appDataDir, conversationId, workspaceDir);
  if (!repoRoot) return { ok: false, error: '当前工作区不是 Git 仓库' };

  const valid = await validateBranchName(repoRoot, branchName);
  if (!valid.ok) return valid;

  const refExists = await runGit(['show-ref', '--verify', '--quiet', `refs/heads/${valid.name}`], repoRoot);
  if (!refExists.ok) {
    return { ok: false, error: `本地分支 "${valid.name}" 不存在` };
  }

  const res = await runGit(['checkout', valid.name], repoRoot, 8000);
  if (!res.ok) {
    return { ok: false, error: formatGitError(res.stderr, '切换分支失败') };
  }

  return {
    ok: true,
    status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir: repoRoot })
  };
}

/** Create a new local Git branch from HEAD and check it out. */
export async function createGitBranch(appDataDir = getAppDataDir(), conversationId = '', branchName = '', { workspaceDir } = {}) {
  const repoRoot = await resolveRepoRoot(appDataDir, conversationId, workspaceDir);
  if (!repoRoot) return { ok: false, error: '当前工作区不是 Git 仓库' };

  const valid = await validateBranchName(repoRoot, branchName);
  if (!valid.ok) return valid;

  const refExists = await runGit(['show-ref', '--verify', '--quiet', `refs/heads/${valid.name}`], repoRoot);
  if (refExists.ok) {
    return { ok: false, error: '该分支已存在，可直接从列表切换' };
  }

  const res = await runGit(['checkout', '-b', valid.name], repoRoot, 8000);
  if (!res.ok) {
    return { ok: false, error: formatGitError(res.stderr, '创建分支失败') };
  }

  return {
    ok: true,
    status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir: repoRoot })
  };
}
