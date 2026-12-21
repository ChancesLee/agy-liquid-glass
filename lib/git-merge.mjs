import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { getAppDataDir } from './database.mjs';
import {
  buildAugmentedEnv,
  clearRepoCommitJob,
  executeGitPushForJob,
  formatGitError,
  getGitBranchStatus,
  resolvePushTarget,
  resolveRepoTarget,
  runGit,
  validateBranchName
} from './git.mjs';

const MAX_CONFLICT_FILE_BYTES = 2 * 1024 * 1024;
const MAX_STAGE_BUFFER_BYTES = 4 * 1024 * 1024;
const CONFLICT_MARKER_RE = /^<{7}\s/m;

function runGitBuffer(args, cwd, { timeoutMs = 8000, maxBuffer = MAX_STAGE_BUFFER_BYTES } = {}) {
  return new Promise(resolvePromise => {
    execFile(
      'git',
      args,
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer,
        encoding: 'buffer',
        windowsHide: true,
        env: buildAugmentedEnv(process.env)
      },
      (err, stdout = Buffer.alloc(0), stderr = Buffer.alloc(0)) => {
        if (!err) {
          resolvePromise({
            ok: true,
            stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || ''),
            stderr: Buffer.isBuffer(stderr) ? stderr.toString('utf8') : String(stderr || '')
          });
          return;
        }
        resolvePromise({
          ok: false,
          code: err.code ?? 1,
          stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || ''),
          stderr: Buffer.isBuffer(stderr) ? stderr.toString('utf8') : String(stderr || ''),
          message: String(err.message || '')
        });
      }
    );
  });
}

function readTrimmedFile(filePath) {
  try {
    if (!existsSync(filePath)) return '';
    return readFileSync(filePath, 'utf8').trim();
  } catch {
    return '';
  }
}

function resolveGitDirSync(repoRoot) {
  if (!repoRoot) return '';
  const dotGit = join(repoRoot, '.git');
  try {
    if (!existsSync(dotGit)) return '';
    const st = statSync(dotGit);
    if (st.isDirectory()) return dotGit;
    if (st.isFile()) {
      const content = readFileSync(dotGit, 'utf8');
      const m = content.match(/^gitdir:\s*(.+)$/mi);
      if (m?.[1]) return resolve(repoRoot, m[1].trim());
    }
  } catch {}
  return '';
}

async function resolveGitDir(repoRoot) {
  const fast = resolveGitDirSync(repoRoot);
  if (fast) return fast;
  const res = await runGit(['rev-parse', '--git-dir'], repoRoot, 4000);
  if (!res.ok) return '';
  const raw = res.stdout.trim();
  return raw ? resolve(repoRoot, raw) : '';
}

function isBinaryBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return false;
  const checkLen = Math.min(buf.length, 8192);
  for (let i = 0; i < checkLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function detectEol(text) {
  if (typeof text !== 'string' || !text) return '\n';
  return text.includes('\r\n') ? '\r\n' : '\n';
}

function normalizeEol(text, targetEol) {
  const lf = String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return targetEol === '\r\n' ? lf.replace(/\n/g, '\r\n') : lf;
}

function normalizeSafeRelPath(repoRoot, rawPath) {
  const rel = String(rawPath || '').replace(/\\/g, '/').trim();
  if (!rel || rel.includes('\0') || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) {
    return null;
  }
  const parts = rel.split('/');
  if (parts.some(p => !p || p === '..' || p === '.')) {
    return null;
  }
  let realRoot = '';
  try {
    realRoot = realpathSync(resolve(repoRoot));
  } catch {
    realRoot = resolve(repoRoot);
  }
  const abs = resolve(realRoot, rel);
  if (!abs.startsWith(realRoot + sep)) {
    return null;
  }
  // Check symlink escape if target or nearest existing parent exists
  let probe = abs;
  while (probe.startsWith(realRoot + sep) && !existsSync(probe)) {
    const parent = dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  if (existsSync(probe)) {
    try {
      const realProbe = realpathSync(probe);
      if (realProbe !== realRoot && !realProbe.startsWith(realRoot + sep)) {
        return null;
      }
    } catch {
      return null;
    }
  }
  return { relPath: rel, absPath: abs };
}

function mapUnmergedKind(xy, mode) {
  const isRebase = mode === 'rebase';
  switch (xy) {
    case 'UU':
      return 'both-modified';
    case 'AA':
      return 'both-added';
    case 'DD':
      return 'both-deleted';
    case 'UD':
      return isRebase ? 'deleted-by-us' : 'deleted-by-them';
    case 'DU':
      return isRebase ? 'deleted-by-them' : 'deleted-by-us';
    case 'AU':
      return isRebase ? 'added-by-them' : 'added-by-us';
    case 'UA':
      return isRebase ? 'added-by-us' : 'added-by-them';
    default:
      return 'both-modified';
  }
}

function readRebaseMeta(gitDir) {
  const rebaseMergeDir = join(gitDir, 'rebase-merge');
  if (existsSync(rebaseMergeDir)) {
    const step = Number(readTrimmedFile(join(rebaseMergeDir, 'msgnum'))) || 0;
    const totalSteps = Number(readTrimmedFile(join(rebaseMergeDir, 'end'))) || 0;
    const commitMessage = readTrimmedFile(join(rebaseMergeDir, 'message'));
    const headName = readTrimmedFile(join(rebaseMergeDir, 'head-name')).replace(/^refs\/heads\//, '');
    const onto = readTrimmedFile(join(rebaseMergeDir, 'onto')).slice(0, 7);
    return {
      mode: 'rebase',
      rebaseDir: rebaseMergeDir,
      step,
      totalSteps,
      commitMessage,
      sourceLabel: onto ? `远端/目标 (${onto})` : '远端最新',
      targetBranch: headName
    };
  }
  const rebaseApplyDir = join(gitDir, 'rebase-apply');
  if (existsSync(rebaseApplyDir)) {
    const step = Number(readTrimmedFile(join(rebaseApplyDir, 'next'))) || 0;
    const totalSteps = Number(readTrimmedFile(join(rebaseApplyDir, 'last'))) || 0;
    const commitMessage = readTrimmedFile(join(rebaseApplyDir, 'msg-clean'));
    const headName = readTrimmedFile(join(rebaseApplyDir, 'head-name')).replace(/^refs\/heads\//, '');
    const onto = readTrimmedFile(join(rebaseApplyDir, 'onto')).slice(0, 7);
    return {
      mode: 'rebase',
      rebaseDir: rebaseApplyDir,
      step,
      totalSteps,
      commitMessage,
      sourceLabel: onto ? `远端/目标 (${onto})` : '远端最新',
      targetBranch: headName
    };
  }
  return null;
}

function getMergeCommitMessage(gitDir, mode, fallback = '') {
  if (mode === 'merge') {
    const mergeMsg = readTrimmedFile(join(gitDir, 'MERGE_MSG'));
    if (mergeMsg) {
      // Strip commented conflict file list lines so the user gets a clean default commit message
      const cleaned = mergeMsg
        .split(/\r?\n/)
        .filter(line => !line.startsWith('#'))
        .join('\n')
        .trim();
      return cleaned || fallback;
    }
  }
  if (mode === 'cherry-pick') {
    return readTrimmedFile(join(gitDir, 'MERGE_MSG')) || fallback;
  }
  return fallback;
}

function parseMergeSourceLabel(gitDir, mergeMsg) {
  if (mergeMsg) {
    const first = mergeMsg.split(/\r?\n/)[0] || '';
    const m = first.match(/^Merge\s+(?:remote-tracking\s+)?branch\s+'([^']+)'/i);
    if (m?.[1]) return m[1];
  }
  const mergeHead = readTrimmedFile(join(gitDir, 'MERGE_HEAD'));
  return mergeHead ? mergeHead.slice(0, 7) : '合入分支';
}

function buildSideLabels(mode, currentBranch, sourceLabel) {
  if (mode === 'rebase') {
    return {
      leftLabel: currentBranch ? `你的提交 (${currentBranch})` : '你的提交',
      rightLabel: sourceLabel || '远端最新'
    };
  }
  return {
    leftLabel: currentBranch ? `本地 (${currentBranch})` : '本地分支',
    rightLabel: sourceLabel || '合入分支'
  };
}

function getStageNumbers(mode) {
  // In rebase, git swaps :2 (upstream/onto) and :3 (the user's replayed commit).
  if (mode === 'rebase') {
    return { baseStage: 1, leftStage: 3, rightStage: 2 };
  }
  return { baseStage: 1, leftStage: 2, rightStage: 3 };
}

/** Fast synchronous check (<1ms) for active merge / rebase / cherry-pick state. */
export function detectGitConflictStateFast(gitDir) {
  if (!gitDir) return null;
  try {
    const rebaseMeta = readRebaseMeta(gitDir);
    if (rebaseMeta) {
      return {
        inProgress: true,
        mode: 'rebase',
        step: rebaseMeta.step,
        totalSteps: rebaseMeta.totalSteps,
        sourceLabel: rebaseMeta.sourceLabel
      };
    }
    if (existsSync(join(gitDir, 'MERGE_HEAD'))) {
      return {
        inProgress: true,
        mode: 'merge',
        step: 0,
        totalSteps: 0,
        sourceLabel: ''
      };
    }
    if (existsSync(join(gitDir, 'CHERRY_PICK_HEAD'))) {
      return {
        inProgress: true,
        mode: 'cherry-pick',
        step: 0,
        totalSteps: 0,
        sourceLabel: ''
      };
    }
  } catch {}
  return null;
}

const UNMERGED_XY_CODES = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);

function parseUnmergedFilesFromStatusZ(stdout, mode) {
  const entries = String(stdout || '').split('\0');
  const files = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    const filePath = entry.slice(3);
    if (!UNMERGED_XY_CODES.has(xy)) {
      if (xy[0] === 'R' || xy[0] === 'C') i++;
      continue;
    }
    files.push({
      path: filePath,
      xy,
      kind: mapUnmergedKind(xy, mode)
    });
  }
  return files;
}

/** Detect active Git merge/rebase/cherry-pick conflict state and unmerged file list. */
export async function detectGitConflictState(repoRoot) {
  const gitDir = await resolveGitDir(repoRoot);
  if (!gitDir) {
    return {
      inProgress: false,
      mode: '',
      gitDir: '',
      unmergedFiles: [],
      unmergedCount: 0,
      sourceLabel: '',
      step: 0,
      totalSteps: 0,
      commitMessage: ''
    };
  }

  let mode = '';
  let step = 0;
  let totalSteps = 0;
  let sourceLabel = '';
  let commitMessage = '';
  let targetBranch = '';

  const rebaseMeta = readRebaseMeta(gitDir);
  if (rebaseMeta) {
    mode = 'rebase';
    step = rebaseMeta.step;
    totalSteps = rebaseMeta.totalSteps;
    sourceLabel = rebaseMeta.sourceLabel;
    commitMessage = rebaseMeta.commitMessage;
    targetBranch = rebaseMeta.targetBranch;
  } else if (existsSync(join(gitDir, 'MERGE_HEAD'))) {
    mode = 'merge';
    commitMessage = getMergeCommitMessage(gitDir, 'merge');
    sourceLabel = parseMergeSourceLabel(gitDir, commitMessage);
  } else if (existsSync(join(gitDir, 'CHERRY_PICK_HEAD'))) {
    mode = 'cherry-pick';
    commitMessage = getMergeCommitMessage(gitDir, 'cherry-pick');
    sourceLabel = readTrimmedFile(join(gitDir, 'CHERRY_PICK_HEAD')).slice(0, 7) || '挑选提交';
  }

  if (!mode) {
    return {
      inProgress: false,
      mode: '',
      gitDir,
      unmergedFiles: [],
      unmergedCount: 0,
      sourceLabel: '',
      step: 0,
      totalSteps: 0,
      commitMessage: ''
    };
  }

  const statusRes = await runGit(
    ['status', '--porcelain=v1', '-z', '--untracked-files=no'],
    repoRoot,
    { timeoutMs: 8000, maxBuffer: 4 * 1024 * 1024 }
  );
  const unmergedFiles = statusRes.ok ? parseUnmergedFilesFromStatusZ(statusRes.stdout, mode) : [];

  return {
    inProgress: true,
    mode,
    gitDir,
    unmergedFiles,
    unmergedCount: unmergedFiles.length,
    sourceLabel,
    step,
    totalSteps,
    commitMessage,
    targetBranch
  };
}

async function buildConflictOverview(repoRoot) {
  const [conflict, pushTarget, symRes] = await Promise.all([
    detectGitConflictState(repoRoot),
    resolvePushTarget(repoRoot),
    runGit(['symbolic-ref', '--short', '-q', 'HEAD'], repoRoot, 4000)
  ]);
  const currentBranch = (symRes.ok && symRes.stdout.trim()) || conflict.targetBranch || pushTarget.currentBranch || 'HEAD';
  const { leftLabel, rightLabel } = buildSideLabels(conflict.mode, currentBranch, conflict.sourceLabel);

  return {
    ok: true,
    repoRoot,
    repoName: basename(repoRoot),
    currentBranch,
    hasRemote: pushTarget.hasRemote,
    inProgress: conflict.inProgress,
    mode: conflict.mode,
    step: conflict.step,
    totalSteps: conflict.totalSteps,
    sourceLabel: conflict.sourceLabel,
    leftLabel,
    rightLabel,
    commitMessage: conflict.commitMessage,
    unmergedCount: conflict.unmergedCount,
    files: conflict.unmergedFiles
  };
}

/** Merge a local or remote-tracking branch into the current branch. */
export async function mergeGitBranch(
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

  const existingConflict = await detectGitConflictState(targetRoot);
  if (existingConflict.inProgress) {
    return {
      ok: false,
      code: 'ALREADY_CONFLICTED',
      error: '当前仓库存在未完成的合并或变基，请先解决或放弃',
      conflict: await buildConflictOverview(targetRoot)
    };
  }

  const cleanCheck = await runGit(['status', '--porcelain=v1'], targetRoot, 6000);
  if (!cleanCheck.ok) {
    return { ok: false, error: formatGitError(cleanCheck, '检查工作区状态失败') };
  }
  if (cleanCheck.stdout.trim()) {
    return {
      ok: false,
      code: 'DIRTY_WORKTREE',
      error: '当前工作区有未提交修改，请先提交或暂存后再合并'
    };
  }

  const [localRef, remoteRef] = await Promise.all([
    runGit(['show-ref', '--verify', '--quiet', `refs/heads/${valid.name}`], targetRoot, 4000),
    runGit(['show-ref', '--verify', '--quiet', `refs/remotes/${valid.name}`], targetRoot, 4000)
  ]);
  if (!localRef.ok && !remoteRef.ok) {
    return { ok: false, error: `分支 "${valid.name}" 不存在` };
  }

  const mergeRes = await runGit(['merge', '--no-edit', valid.name], targetRoot, {
    timeoutMs: 30000,
    maxBuffer: 4 * 1024 * 1024
  });

  if (mergeRes.ok) {
    clearRepoCommitJob(targetRoot, { onlyIfError: true });
    return {
      ok: true,
      merged: true,
      conflicted: false,
      status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
    };
  }

  const afterConflict = await detectGitConflictState(targetRoot);
  if (afterConflict.inProgress && afterConflict.unmergedCount > 0) {
    const overview = await buildConflictOverview(targetRoot);
    return {
      ok: true,
      merged: false,
      conflicted: true,
      conflict: overview,
      status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
    };
  }

  return {
    ok: false,
    error: formatGitError(mergeRes, '合并分支失败')
  };
}

/** Read current conflict overview for a repository. */
export async function getGitConflictOverview(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  return buildConflictOverview(target.repoRoot);
}

/** Read base/left/right/worktree contents for a single conflicted file. */
export async function getGitConflictFile(
  appDataDir = getAppDataDir(),
  conversationId = '',
  filePath = '',
  { workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const safe = normalizeSafeRelPath(targetRoot, filePath);
  if (!safe) return { ok: false, error: '非法的冲突文件路径' };

  const overview = await buildConflictOverview(targetRoot);
  const entry = overview.files.find(f => f.path === safe.relPath);
  const mode = overview.mode || 'merge';
  const { baseStage, leftStage, rightStage } = getStageNumbers(mode);

  const [baseRes, leftRes, rightRes] = await Promise.all([
    runGitBuffer(['show', `:${baseStage}:${safe.relPath}`], targetRoot),
    runGitBuffer(['show', `:${leftStage}:${safe.relPath}`], targetRoot),
    runGitBuffer(['show', `:${rightStage}:${safe.relPath}`], targetRoot)
  ]);

  let worktreeBuf = null;
  let worktreeExists = false;
  try {
    if (existsSync(safe.absPath) && statSync(safe.absPath).isFile()) {
      worktreeExists = true;
      const st = statSync(safe.absPath);
      if (st.size <= MAX_CONFLICT_FILE_BYTES) {
        worktreeBuf = readFileSync(safe.absPath);
      } else {
        return {
          ok: true,
          path: safe.relPath,
          xy: entry?.xy || '',
          kind: entry?.kind || 'both-modified',
          resolved: !entry,
          isBinary: false,
          isTooLarge: true,
          sizeBytes: st.size,
          leftExists: leftRes.ok,
          rightExists: rightRes.ok,
          baseExists: baseRes.ok,
          eol: '\n',
          hasConflictMarkers: false,
          leftLabel: overview.leftLabel,
          rightLabel: overview.rightLabel,
          base: null,
          left: '',
          right: '',
          worktree: ''
        };
      }
    }
  } catch {}

  const maxStageSize = Math.max(
    baseRes.ok ? baseRes.stdout.length : 0,
    leftRes.ok ? leftRes.stdout.length : 0,
    rightRes.ok ? rightRes.stdout.length : 0,
    worktreeBuf ? worktreeBuf.length : 0
  );
  const isTooLarge = maxStageSize > MAX_CONFLICT_FILE_BYTES;
  const isBinary =
    (baseRes.ok && isBinaryBuffer(baseRes.stdout)) ||
    (leftRes.ok && isBinaryBuffer(leftRes.stdout)) ||
    (rightRes.ok && isBinaryBuffer(rightRes.stdout)) ||
    (worktreeBuf ? isBinaryBuffer(worktreeBuf) : false);

  if (isBinary || isTooLarge) {
    return {
      ok: true,
      path: safe.relPath,
      xy: entry?.xy || '',
      kind: entry?.kind || 'both-modified',
      resolved: !entry,
      isBinary,
      isTooLarge,
      sizeBytes: maxStageSize,
      leftExists: leftRes.ok,
      rightExists: rightRes.ok,
      baseExists: baseRes.ok,
      eol: '\n',
      hasConflictMarkers: false,
      leftLabel: overview.leftLabel,
      rightLabel: overview.rightLabel,
      base: null,
      left: '',
      right: '',
      worktree: ''
    };
  }

  const baseText = baseRes.ok ? baseRes.stdout.toString('utf8') : null;
  const leftText = leftRes.ok ? leftRes.stdout.toString('utf8') : '';
  const rightText = rightRes.ok ? rightRes.stdout.toString('utf8') : '';
  const worktreeText = worktreeExists && worktreeBuf ? worktreeBuf.toString('utf8') : '';
  const eol = detectEol(worktreeText || leftText || rightText || baseText || '\n');

  return {
    ok: true,
    path: safe.relPath,
    xy: entry?.xy || '',
    kind: entry?.kind || 'both-modified',
    resolved: !entry,
    isBinary: false,
    isTooLarge: false,
    sizeBytes: maxStageSize,
    leftExists: leftRes.ok,
    rightExists: rightRes.ok,
    baseExists: baseRes.ok,
    eol,
    hasConflictMarkers: CONFLICT_MARKER_RE.test(worktreeText),
    leftLabel: overview.leftLabel,
    rightLabel: overview.rightLabel,
    base: baseText,
    left: leftText,
    right: rightText,
    worktree: worktreeText
  };
}

/** Resolve a single conflicted file by writing merged content, taking one side, or deleting. */
export async function resolveGitConflictFile(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { path: filePath = '', action = 'write', content = '', eol = '\n', workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const safe = normalizeSafeRelPath(targetRoot, filePath);
  if (!safe) return { ok: false, error: '非法的冲突文件路径' };

  const conflict = await detectGitConflictState(targetRoot);
  if (!conflict.inProgress) {
    return { ok: false, error: '当前仓库不处于合并或变基冲突状态' };
  }

  const { leftStage, rightStage } = getStageNumbers(conflict.mode);

  if (action === 'write') {
    const out = normalizeEol(content, eol === '\r\n' ? '\r\n' : '\n');
    mkdirSync(dirname(safe.absPath), { recursive: true });
    writeFileSync(safe.absPath, out, 'utf8');
    const addRes = await runGit(['add', '--', safe.relPath], targetRoot, 8000);
    if (!addRes.ok) {
      return { ok: false, error: formatGitError(addRes, '暂存解决结果失败') };
    }
  } else if (action === 'take-left' || action === 'take-right') {
    const stage = action === 'take-left' ? leftStage : rightStage;
    const stageRes = await runGitBuffer(['show', `:${stage}:${safe.relPath}`], targetRoot);
    if (stageRes.ok) {
      mkdirSync(dirname(safe.absPath), { recursive: true });
      writeFileSync(safe.absPath, stageRes.stdout);
      const addRes = await runGit(['add', '--', safe.relPath], targetRoot, 8000);
      if (!addRes.ok) {
        return { ok: false, error: formatGitError(addRes, '暂存所选版本失败') };
      }
    } else {
      const rmRes = await runGit(['rm', '-f', '--ignore-unmatch', '--', safe.relPath], targetRoot, 8000);
      if (!rmRes.ok) {
        return { ok: false, error: formatGitError(rmRes, '删除冲突文件失败') };
      }
    }
  } else if (action === 'delete') {
    const rmRes = await runGit(['rm', '-f', '--ignore-unmatch', '--', safe.relPath], targetRoot, 8000);
    if (!rmRes.ok) {
      return { ok: false, error: formatGitError(rmRes, '删除冲突文件失败') };
    }
  } else {
    return { ok: false, error: `未知的冲突解决操作：${action}` };
  }

  return {
    ok: true,
    overview: await buildConflictOverview(targetRoot)
  };
}

/** Reopen a previously staged conflict file back into unmerged conflict state. */
export async function unresolveGitConflictFile(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { path: filePath = '', workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const safe = normalizeSafeRelPath(targetRoot, filePath);
  if (!safe) return { ok: false, error: '非法的冲突文件路径' };

  let res = await runGit(['checkout', '-m', '--', safe.relPath], targetRoot, 8000);
  if (!res.ok) {
    res = await runGit(['update-index', '--unresolve', '--', safe.relPath], targetRoot, 8000);
  }
  if (!res.ok) {
    return { ok: false, error: formatGitError(res, '恢复冲突状态失败') };
  }

  return {
    ok: true,
    overview: await buildConflictOverview(targetRoot)
  };
}

async function finishOptionalPush(repoRoot) {
  const pushTarget = await resolvePushTarget(repoRoot);
  if (!pushTarget.hasRemote) {
    return { pushed: false, pushError: '' };
  }
  const pseudoJob = {
    repoRoot,
    branch: pushTarget.currentBranch,
    hasRemote: pushTarget.hasRemote,
    hasUpstream: pushTarget.hasUpstream,
    commits: []
  };
  const outcome = await executeGitPushForJob(pseudoJob);
  if (!outcome.ok) {
    return { pushed: false, pushError: outcome.error || '推送远端失败', pushCode: outcome.code || '' };
  }
  return { pushed: true, pushError: '', pushCode: '' };
}

/** Finalize an in-progress merge/cherry-pick commit or advance/complete a rebase. */
export async function completeGitConflict(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { message = '', pushAfter = false, workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const conflict = await detectGitConflictState(targetRoot);
  if (!conflict.inProgress) {
    return { ok: false, error: '当前仓库没有待完成的合并或变基' };
  }
  if (conflict.unmergedCount > 0) {
    return {
      ok: false,
      code: 'UNRESOLVED_FILES',
      error: `仍有 ${conflict.unmergedCount} 个冲突文件未标记已解决`,
      overview: await buildConflictOverview(targetRoot)
    };
  }

  const trimmedMsg = String(message || '').trim();

  if (conflict.mode === 'rebase') {
    if (trimmedMsg) {
      const mergeMsgFile = join(conflict.gitDir, 'rebase-merge', 'message');
      const applyMsgFile = join(conflict.gitDir, 'rebase-apply', 'msg-clean');
      if (existsSync(join(conflict.gitDir, 'rebase-merge'))) {
        writeFileSync(mergeMsgFile, `${trimmedMsg}\n`, 'utf8');
      } else if (existsSync(join(conflict.gitDir, 'rebase-apply'))) {
        writeFileSync(applyMsgFile, `${trimmedMsg}\n`, 'utf8');
      }
    }

    const res = await runGit(['-c', 'core.editor=true', 'rebase', '--continue'], targetRoot, {
      timeoutMs: 30000,
      maxBuffer: 4 * 1024 * 1024,
      env: { GIT_EDITOR: 'true' }
    });

    const nextState = await detectGitConflictState(targetRoot);
    if (nextState.inProgress && nextState.unmergedCount > 0) {
      return {
        ok: true,
        done: false,
        nextStep: true,
        overview: await buildConflictOverview(targetRoot),
        status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
      };
    }

    if (!res.ok) {
      const combined = `${res.stderr || ''}\n${res.stdout || ''}`;
      if (nextState.inProgress && /empty|no changes|did you forget/i.test(combined)) {
        return {
          ok: false,
          code: 'REBASE_EMPTY_COMMIT',
          error: '当前变基提交合并后为空，可点击「跳过此提交」继续',
          overview: await buildConflictOverview(targetRoot),
          status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
        };
      }
      return {
        ok: false,
        error: formatGitError(res, '继续变基失败'),
        overview: nextState.inProgress ? await buildConflictOverview(targetRoot) : null,
        status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
      };
    }

    clearRepoCommitJob(targetRoot, { onlyIfError: true });
    let pushed = false;
    let pushError = '';
    if (pushAfter) {
      const pRes = await finishOptionalPush(targetRoot);
      pushed = pRes.pushed;
      pushError = pRes.pushError;
    }
    return {
      ok: true,
      done: true,
      pushed,
      pushError,
      status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
    };
  }

  // merge or cherry-pick
  const commitArgs = trimmedMsg
    ? ['commit', '-m', trimmedMsg]
    : ['commit', '--no-edit'];
  const commitRes = await runGit(commitArgs, targetRoot, {
    timeoutMs: 20000,
    maxBuffer: 4 * 1024 * 1024,
    env: { GIT_EDITOR: 'true' }
  });
  if (!commitRes.ok) {
    return {
      ok: false,
      error: formatGitError(commitRes, '提交合并结果失败'),
      overview: await buildConflictOverview(targetRoot)
    };
  }

  clearRepoCommitJob(targetRoot, { onlyIfError: true });
  let pushed = false;
  let pushError = '';
  if (pushAfter) {
    const pRes = await finishOptionalPush(targetRoot);
    pushed = pRes.pushed;
    pushError = pRes.pushError;
  }
  return {
    ok: true,
    done: true,
    pushed,
    pushError,
    status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
  };
}

/** Skip the current rebase step (e.g. when a commit becomes empty after conflict resolution). */
export async function skipGitRebaseStep(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { pushAfter = false, workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const conflict = await detectGitConflictState(targetRoot);
  if (!conflict.inProgress || conflict.mode !== 'rebase') {
    return { ok: false, error: '当前不处于变基状态' };
  }

  const res = await runGit(['-c', 'core.editor=true', 'rebase', '--skip'], targetRoot, {
    timeoutMs: 30000,
    maxBuffer: 4 * 1024 * 1024,
    env: { GIT_EDITOR: 'true' }
  });

  const nextState = await detectGitConflictState(targetRoot);
  if (nextState.inProgress && nextState.unmergedCount > 0) {
    return {
      ok: true,
      done: false,
      nextStep: true,
      overview: await buildConflictOverview(targetRoot),
      status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      error: formatGitError(res, '跳过变基提交失败'),
      overview: nextState.inProgress ? await buildConflictOverview(targetRoot) : null,
      status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
    };
  }

  clearRepoCommitJob(targetRoot, { onlyIfError: true });
  let pushed = false;
  let pushError = '';
  if (pushAfter) {
    const pRes = await finishOptionalPush(targetRoot);
    pushed = pRes.pushed;
    pushError = pRes.pushError;
  }
  return {
    ok: true,
    done: true,
    pushed,
    pushError,
    status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
  };
}

/** Abort an active merge, rebase, or cherry-pick operation and restore prior HEAD. */
export async function abortGitConflict(
  appDataDir = getAppDataDir(),
  conversationId = '',
  { workspaceDir = '', repoRoot = '' } = {}
) {
  const target = await resolveRepoTarget(appDataDir, conversationId, { workspaceDir, repoRoot });
  if (!target.ok) return { ok: false, error: '当前工作区不是 Git 仓库' };
  const targetRoot = target.repoRoot;

  const conflict = await detectGitConflictState(targetRoot);
  if (!conflict.inProgress) {
    return {
      ok: true,
      status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
    };
  }

  const abortCmd =
    conflict.mode === 'rebase'
      ? ['rebase', '--abort']
      : conflict.mode === 'cherry-pick'
        ? ['cherry-pick', '--abort']
        : ['merge', '--abort'];
  const res = await runGit(abortCmd, targetRoot, 10000);
  if (!res.ok) {
    return { ok: false, error: formatGitError(res, '放弃操作失败') };
  }

  clearRepoCommitJob(targetRoot, { onlyIfError: true });
  return {
    ok: true,
    status: await getGitBranchStatus(appDataDir, conversationId, { workspaceDir, repoRoot: targetRoot })
  };
}
