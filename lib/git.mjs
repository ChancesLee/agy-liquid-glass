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

const SMART_COMMIT_JOB_TTL_MS = 10 * 60 * 1000;
const activeCommitJobsByRepo = new Map();
const activeCommitJobsById = new Map();

function normalizeConversationServiceBaseUrl(rawAddr = '') {
  const trimmed = String(rawAddr || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

async function callConversationService(method, body = {}, { env = process.env, timeoutMs = 15000 } = {}) {
  const baseUrl = normalizeConversationServiceBaseUrl(env?.ANTIGRAVITY_LS_ADDRESS || '');
  const csrfToken = String(env?.ANTIGRAVITY_CSRF_TOKEN || '').trim();
  if (!baseUrl || !csrfToken) {
    return { ok: false, error: '未检测到 Antigravity 本地服务凭据' };
  }
  try {
    const res = await fetch(`${baseUrl}/product.v1.ConversationService/${method}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrfToken
      },
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(timeoutMs)
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = null;
    }
    if (!res.ok) {
      return {
        ok: false,
        error: data?.message || data?.error || `ConversationService HTTP ${res.status}`
      };
    }
    return { ok: true, data: data || {} };
  } catch (err) {
    return { ok: false, error: err?.message || '调用 ConversationService 失败' };
  }
}

function buildSmartCommitPrompt(repoRoot, branchName, hasRemote, hasUpstream) {
  const branch = branchName || 'main';
  const pushLines = hasRemote
    ? [
        hasUpstream
          ? '4. 全部提交完成后确认 `git status -sb` 工作区干净，再执行 `git push` 推送到远端。'
          : `4. 全部提交完成后确认 \`git status -sb\` 工作区干净，再执行 \`git push -u origin ${branch}\` 推送到远端。`,
        '   - 若因远端有别人新推的提交导致 `git push` 被拒（non-fast-forward / fetch first），执行 `git pull --rebase` 同步远端提交：',
        '     * 若无冲突并 rebase 成功，继续执行 `git push`。',
        '     * 若出现任何冲突，严禁自行修改代码解决冲突，严禁执行 `git push --force` 或 `--force-with-lease`；必须立刻执行 `git rebase --abort` 恢复为提交后的干净状态并停止，在回复中说明冲突文件与原因。',
        '   - 严禁切换分支或 `git merge` 其他分支。'
      ]
    : ['4. 当前仓库未配置远端，全部提交完成后确认 `git status -sb` 工作区干净即可；严禁切换或合并其他分支。'];

  return [
    `请处理仓库 \`${repoRoot}\`（分支 \`${branch}\`）的所有未提交变更，按功能分别提交并推送 git（不要修改任何业务代码）：`,
    `1. 先进入 \`${repoRoot}\`，运行 \`git status -sb\` 与 \`git diff --stat\`（必要时查看关键文件 diff），了解所有修改与新增文件。`,
    '2. 按功能模块/职责拆分为多笔独立提交，串行执行 `git add <files> && git commit -m "<msg>"`（禁止并行 git commit，以免触发 index.lock 冲突）。',
    '3. 每条 commit message 必须为言简意赅的中文，采用 Conventional Commits 前缀，例如 `feat(分支栏): 新增按功能智能提交与推送`、`fix(上下文): 修复压缩后估算占比显示`、`style(弹窗): 优化暗色玻璃态对比度`，控制在 15~30 个汉字以内。',
    ...pushLines,
    '5. 完成后简短列出每笔提交的短 hash、中文说明以及推送结果。'
  ].join('\n');
}

function snapshotSmartCommitJob(job) {
  if (!job) return null;
  return {
    jobId: job.jobId,
    repoRoot: job.repoRoot,
    repoName: job.repoName,
    branch: job.branch,
    model: job.model,
    state: job.state,
    error: job.error || '',
    hasRemote: job.hasRemote,
    pushed: Boolean(job.pushed),
    initialDirtyCount: job.initialDirtyCount,
    dirtyCount: job.dirtyCount,
    aheadCount: job.aheadCount,
    runState: job.runState || '',
    commits: Array.isArray(job.commits) ? job.commits.slice() : [],
    startedAt: job.startedAt,
    finishedAt: job.finishedAt || 0
  };
}

/** Start a background Antigravity conversation to group changes by feature, commit with concise Chinese messages, and push. */
export async function startSmartCommitAndPush(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { model = '', workspaceDir = '', env = process.env } = {}
) {
  const repoRoot = await resolveRepoRoot(appDataDir, conversationId, workspaceDir);
  if (!repoRoot) return { ok: false, error: '当前工作区不是 Git 仓库' };

  const existing = activeCommitJobsByRepo.get(repoRoot);
  if (existing && existing.state === 'running' && Date.now() - existing.startedAt < SMART_COMMIT_JOB_TTL_MS) {
    return { ok: true, job: snapshotSmartCommitJob(existing), reused: true };
  }

  const status = await getGitBranchStatus(appDataDir, conversationId, { workspaceDir: repoRoot });
  if (!status.isGitRepo || !(Number(status.dirtyCount) > 0)) {
    return { ok: false, error: '当前工作区没有未提交的修改' };
  }

  const [headRes, remoteRes, upstreamRes] = await Promise.all([
    runGit(['rev-parse', 'HEAD'], repoRoot),
    runGit(['remote'], repoRoot),
    runGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], repoRoot)
  ]);

  const baseHead = headRes.ok ? headRes.stdout.trim() : '';
  const hasRemote = remoteRes.ok && remoteRes.stdout.trim().length > 0;
  const hasUpstream = upstreamRes.ok && upstreamRes.stdout.trim().length > 0;

  let projectId = '';
  let environmentId = '';
  if (conversationId) {
    const convRes = await callConversationService('GetConversation', { conversationId }, { env, timeoutMs: 6000 });
    if (convRes.ok) {
      projectId = String(convRes.data?.metadata?.projectId || '').trim();
      environmentId = String(convRes.data?.metadata?.environmentId || '').trim();
    }
  }

  const modelId = String(model || '').trim() || 'gemini-4-hydrogen-low';
  const promptText = buildSmartCommitPrompt(repoRoot, status.currentBranch, hasRemote, hasUpstream);
  const createPayload = {
    ...(projectId ? { projectId } : {}),
    ...(projectId && environmentId ? { environmentId } : {}),
    title: `Git 提交并推送 · ${status.repoName || basename(repoRoot)}`,
    model: modelId,
    tags: ['vantage-git-commit'],
    prompt: [{ text: promptText }]
  };

  const created = await callConversationService('CreateConversation', createPayload, { env, timeoutMs: 15000 });
  if (!created.ok) {
    return { ok: false, error: created.error || '启动后台提交任务失败' };
  }

  const convObj = created.data?.conversation || created.data;
  const jobId = String(convObj?.id || '').trim();
  if (!jobId) {
    return { ok: false, error: '后台提交任务未返回有效会话 ID' };
  }

  const job = {
    jobId,
    repoRoot,
    repoName: status.repoName || basename(repoRoot),
    branch: status.currentBranch || 'main',
    model: modelId,
    baseHead,
    hasRemote,
    hasUpstream,
    initialDirtyCount: Number(status.dirtyCount) || 0,
    dirtyCount: Number(status.dirtyCount) || 0,
    aheadCount: 0,
    commits: [],
    runState: String(convObj?.state?.runState || 'RUN_STATE_RUNNING'),
    state: 'running',
    pushed: false,
    error: '',
    archived: false,
    startedAt: Date.now(),
    finishedAt: 0
  };

  activeCommitJobsByRepo.set(repoRoot, job);
  activeCommitJobsById.set(jobId, job);

  return { ok: true, job: snapshotSmartCommitJob(job), status };
}

/** Poll status and commit progress for an active smart-commit job. */
export async function getSmartCommitStatus(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { jobId = '', workspaceDir = '', env = process.env } = {}
) {
  let job = jobId ? activeCommitJobsById.get(String(jobId).trim()) : null;
  if (!job) {
    const repoRoot = await resolveRepoRoot(appDataDir, conversationId, workspaceDir);
    if (repoRoot) job = activeCommitJobsByRepo.get(repoRoot) || null;
  }

  if (!job) {
    const status = await getGitBranchStatus(appDataDir, conversationId, { workspaceDir });
    return { ok: true, job: null, status };
  }

  if (job.state !== 'running') {
    const status = await getGitBranchStatus(appDataDir, conversationId, { workspaceDir: job.repoRoot });
    return { ok: true, job: snapshotSmartCommitJob(job), status };
  }

  const logArgs = job.baseHead
    ? ['log', `${job.baseHead}..HEAD`, '--format=%h%x09%s']
    : ['log', '-n', '20', '--format=%h%x09%s'];

  const [convRes, status, logRes, aheadRes] = await Promise.all([
    callConversationService('GetConversation', { conversationId: job.jobId }, { env, timeoutMs: 5000 }),
    getGitBranchStatus(appDataDir, conversationId, { workspaceDir: job.repoRoot }),
    runGit(logArgs, job.repoRoot),
    job.hasRemote ? runGit(['rev-list', '--count', '@{u}..HEAD'], job.repoRoot) : Promise.resolve({ ok: true, stdout: '0' })
  ]);

  const commits = [];
  if (logRes.ok && logRes.stdout) {
    for (const line of logRes.stdout.split(/\r?\n/)) {
      if (!line) continue;
      const tabIdx = line.indexOf('\t');
      if (tabIdx <= 0) continue;
      commits.push({
        hash: line.slice(0, tabIdx).trim(),
        subject: line.slice(tabIdx + 1).trim()
      });
    }
  }

  let aheadCount = 0;
  if (job.hasRemote) {
    if (aheadRes.ok) {
      aheadCount = Number(aheadRes.stdout.trim()) || 0;
    } else {
      aheadCount = commits.length > 0 ? 1 : 0;
    }
  }

  const dirtyCount = status.isGitRepo ? (Number(status.dirtyCount) || 0) : 0;
  const runState = convRes.ok ? String(convRes.data?.state?.runState || job.runState || '') : job.runState;
  const elapsed = Date.now() - job.startedAt;

  job.commits = commits;
  job.dirtyCount = dirtyCount;
  job.aheadCount = aheadCount;
  job.runState = runState;

  const archiveJob = () => {
    if (job.archived) return;
    job.archived = true;
    void callConversationService(
      'UpdateConversation',
      { conversationId: job.jobId, annotations: { archived: true } },
      { env, timeoutMs: 5000 }
    );
  };

  if (dirtyCount === 0 && commits.length > 0 && (!job.hasRemote || aheadCount === 0)) {
    job.state = 'done';
    job.pushed = Boolean(job.hasRemote && aheadCount === 0);
    job.finishedAt = Date.now();
    archiveJob();
  } else if (runState === 'RUN_STATE_IDLE' && elapsed > 5000) {
    if (dirtyCount === 0 && commits.length > 0 && job.hasRemote && aheadCount > 0) {
      job.state = 'error';
      job.error = `已提交 ${commits.length} 笔，远端存在冲突或推送被拒，已保留本地提交，请手动同步后推送`;
      job.finishedAt = Date.now();
    } else if (commits.length > 0 && dirtyCount > 0) {
      job.state = 'error';
      job.error = `已提交 ${commits.length} 笔，仍有 ${dirtyCount} 项未提交`;
      job.finishedAt = Date.now();
    } else if (dirtyCount === 0) {
      job.state = 'done';
      job.pushed = Boolean(job.hasRemote && aheadCount === 0);
      job.finishedAt = Date.now();
      archiveJob();
    } else {
      job.state = 'error';
      job.error = '后台提交未产生新提交，请查看后台会话';
      job.finishedAt = Date.now();
    }
  } else if (elapsed > SMART_COMMIT_JOB_TTL_MS) {
    job.state = 'error';
    job.error = '后台提交超时';
    job.finishedAt = Date.now();
  }

  return { ok: true, job: snapshotSmartCommitJob(job), status };
}
