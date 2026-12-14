import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fields, first, milliseconds, nested, string } from './protobuf.mjs';

let DatabaseSync = null;
try {
  ({ DatabaseSync } = process.getBuiltinModule?.('node:sqlite')
    || createRequire(import.meta.url)('node:sqlite'));
} catch {
  DatabaseSync = null;
}

export const hasSqlite = typeof DatabaseSync === 'function';

const KNOWN_MODEL_ENUMS = new Map([
  [342, 'GPT-OSS 120B (Medium)'],
  [1016, 'Gemini 3.1 Pro (High)'],
  [1026, 'Claude Opus 4.6 (Thinking)'],
  [1035, 'Claude Sonnet 4.6 (Thinking)'],
  [1071, 'Gemini 3.6 Flash (High)'],
  [1132, 'Gemini 3.5 Flash (High)'],
  [1298, 'Gemini 3.7 Flash'],
  [1318, 'Gemini 3.8 Flash (High)'],
  [1319, 'Gemini 3.8 Flash (Medium)'],
  [1320, 'Gemini 3.8 Flash'],
  [1401, 'Claude Opus 5.5 (Medium)'],
  [1402, 'Claude Opus 5.5 (High)'],
  [1417, 'Gemini 4 Argon (High)'],
  [1418, 'Gemini 4 Argon (Medium)'],
  [1419, 'Gemini 4 Argon (Low)'],
  [1427, 'Gemini 4 Carbon (High)'],
  [1437, 'Gemini 4 Carbon (Medium)'],
  [1525, 'Gemini 4 Hydrogen (High)'],
  [1526, 'Gemini 4 Hydrogen (Medium)'],
  [1527, 'Gemini 4 Hydrogen (Low)'],
  [1528, 'Gemini 4 Hydrogen (XHigh)'],
  [1530, 'Gemini 4 Hydrogen (High)'],
  [1531, 'Gemini 4 Hydrogen (XHigh)'],
  [1532, 'Gemini 4 Neon (High)'],
  [1533, 'Gemini 4 Neon (Medium)'],
  [1535, 'Gemini 4 Neon (XHigh)'],
  [1537, 'Orchestrator (Neon)'],
  [1667, 'Orchestrator (Carbon)'],
  [1668, 'Orchestrator (Argon)'],
  [1669, 'Gemini 4 Hydrogen (Orchestrator)']
]);

const CONV_CACHE = new Map();
const CACHE_LIMIT = 128;
let summariesCache = { stamp: '', map: new Map() };

export function getAppDataDir(env = process.env, home = homedir()) {
  return env.ANTIGRAVITY_APP_DATA_DIR || join(home, '.gemini', 'antigravity');
}

function fileStamp(path) {
  try {
    const st = statSync(path);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return '';
  }
}

function withReadOnlySnapshot(srcPath, fn) {
  if (!hasSqlite || !existsSync(srcPath)) return null;
  const stageDir = mkdtempSync(join(tmpdir(), 'aglg-db-'));
  const stagedPath = join(stageDir, 'snapshot.db');
  try {
    copyFileSync(srcPath, stagedPath);
    for (const suffix of ['-wal', '-shm']) {
      const sideSrc = `${srcPath}${suffix}`;
      if (existsSync(sideSrc)) {
        try { copyFileSync(sideSrc, `${stagedPath}${suffix}`); } catch {}
      }
    }
    const db = new DatabaseSync(stagedPath, { readOnly: true });
    try {
      return fn(db);
    } finally {
      try { db.close(); } catch {}
    }
  } catch {
    return null;
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }
}

function decodeStepIndices(rawList = []) {
  const out = [];
  for (const value of rawList) {
    if (typeof value === 'number') {
      out.push(value);
      continue;
    }
    let idx = 0;
    let shift = 0;
    for (const byte of value) {
      idx |= (byte & 127) << shift;
      if (byte & 128) {
        shift += 7;
      } else {
        out.push(idx);
        idx = 0;
        shift = 0;
      }
    }
  }
  return out;
}

export function decodeGeneration(bytes) {
  const generation = fields(bytes);
  const chat = nested(generation, 1);
  const plannerConfig = nested(generation, 3);
  const planExecute = nested(plannerConfig, 60);
  const usage = nested(chat, 4);
  const start = nested(chat, 9);
  const context = nested(start, 10);
  const breakdown = nested(context, 3);

  const modelEnum = first(chat, 3, 0) || null;
  const executionModelEnum = first(planExecute, 1, 0) || null;

  let requestId = '';
  for (const entryBytes of chat.get(20) || []) {
    try {
      const entry = fields(entryBytes);
      if (string(entry, 1) === 'request_id') {
        requestId = string(entry, 2);
        break;
      }
    } catch {}
  }

  const retryErrors = (chat.get(17) || [])
    .map(b => {
      try { return string(fields(b), 3); } catch { return ''; }
    })
    .filter(Boolean);

  const maxCtx = first(context, 4, 0);
  const parsedContext = maxCtx > 0
    ? {
        usedTokens: first(context, 1, 0),
        maxTokens: maxCtx,
        categories: (breakdown.get(1) || []).map((groupBytes, index) => {
          const group = fields(groupBytes);
          const children = (group.get(5) || []).map(childBytes => {
            const child = fields(childBytes);
            return {
              label: string(child, 1) || '明细',
              tokens: first(child, 3, 0)
            };
          });
          return {
            key: `group-${index}`,
            label: string(group, 1) || `分类 ${index + 1}`,
            tokens: first(group, 4, 0),
            children
          };
        })
      }
    : null;

  const modelName = string(chat, 21) || string(chat, 19) || KNOWN_MODEL_ENUMS.get(modelEnum) || '';

  return {
    executionId: string(generation, 4),
    error: string(generation, 5),
    stepIndices: decodeStepIndices(generation.get(2) || []),
    modelName,
    responseModel: string(chat, 19),
    responseModelFull: string(chat, 22),
    modelEnum,
    executionModelEnum,
    role: executionModelEnum ? (modelEnum === executionModelEnum ? 'execution' : 'planner') : '',
    providerInputTokens: usage.has(2) || usage.has(5) ? first(usage, 2, 0) + first(usage, 5, 0) : null,
    inputTokens: first(usage, 2, 0),
    cacheReadTokens: first(usage, 5, 0),
    outputTokens: first(usage, 3, 0),
    thinkingTokens: first(usage, 9, 0),
    responseTokens: first(usage, 10, 0),
    requestId,
    retries: first(chat, 14, 0),
    retryErrors,
    ttftMs: milliseconds(first(chat, 11)),
    streamingMs: milliseconds(first(chat, 12)),
    context: parsedContext
  };
}

export function estimateTextTokens(text = '') {
  if (!text) return 0;
  let cjk = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x4E00 && code <= 0x9FFF) ||
      (code >= 0x3400 && code <= 0x4DBF) ||
      (code >= 0x3000 && code <= 0x303F) ||
      (code >= 0xFF00 && code <= 0xFFEF)
    ) {
      cjk++;
    }
  }
  const other = text.length - cjk;
  return Math.ceil(cjk * 1.15 + other / 3.8);
}

export function decodeCheckpointTokens(stepPayload) {
  if (!stepPayload || !stepPayload.length) return 0;
  try {
    const payload = fields(stepPayload);
    const cp = nested(payload, 30);
    if (!cp || !cp.size) return 0;
    const summary = string(cp, 5);
    let tokens = estimateTextTokens(summary);
    for (const reqBuf of cp.get(30) || []) {
      if (typeof reqBuf === 'number') continue;
      tokens += estimateTextTokens(string(fields(reqBuf), 1));
    }
    const artifactCount = (cp.get(14) || []).length;
    tokens += Math.min(artifactCount, 200) * 35;
    return tokens > 0 ? Math.max(500, tokens) : 0;
  } catch {
    return 0;
  }
}

export function classifyCheckpoint(stepPayload, { status = null, hasStatus = false, hasPayload = true } = {}) {
  if (!hasPayload) {
    return { isCompaction: !hasStatus || status === 3 || status === 5, summaryTokens: 0 };
  }
  if (stepPayload && stepPayload.length) {
    try {
      const payload = fields(stepPayload);
      const cp = nested(payload, 30);
      if (cp && cp.size) {
        if (string(cp, 5)) {
          return { isCompaction: true, summaryTokens: decodeCheckpointTokens(stepPayload) };
        }
        return { isCompaction: false, summaryTokens: 0 };
      }
      if (hasStatus && status === 5) {
        return { isCompaction: true, summaryTokens: 0 };
      }
      return { isCompaction: false, summaryTokens: 0 };
    } catch {
      return { isCompaction: false, summaryTokens: 0 };
    }
  }
  if (hasStatus && status === 5) {
    return { isCompaction: true, summaryTokens: 0 };
  }
  return { isCompaction: false, summaryTokens: 0 };
}

export function readConversationSummaries(appDataDir = getAppDataDir()) {
  const dbPath = join(appDataDir, 'conversation_summaries.db');
  const stamp = `${fileStamp(dbPath)}|${fileStamp(`${dbPath}-wal`)}`;
  if (!stamp || stamp === '|') return new Map();
  if (summariesCache.stamp === stamp) return summariesCache.map;

  const result = withReadOnlySnapshot(dbPath, db => {
    const map = new Map();
    const rows = db.prepare(
      'SELECT conversation_id, title, last_modified_time, status, step_count, workspace_uris FROM conversation_summaries'
    ).all();
    for (const row of rows) {
      const id = String(row.conversation_id || '');
      if (!id) continue;
      const modifiedMs = Date.parse(String(row.last_modified_time || ''));
      map.set(id, {
        id,
        title: String(row.title || '').trim(),
        modifiedMs: Number.isFinite(modifiedMs) ? modifiedMs : 0,
        status: String(row.status || ''),
        stepCount: Number(row.step_count) || 0,
        workspaceUris: String(row.workspace_uris || '')
      });
    }
    return map;
  });

  if (result) {
    summariesCache = { stamp, map: result };
    return result;
  }
  return summariesCache.map;
}

export function extractWorkspaceLabels(workspaceUris) {
  let rawList = [];
  if (Array.isArray(workspaceUris)) {
    rawList = workspaceUris;
  } else if (typeof workspaceUris === 'string') {
    const trimmed = workspaceUris.trim();
    if (trimmed) {
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) rawList = parsed;
        } catch {
          rawList = [trimmed];
        }
      } else {
        rawList = [trimmed];
      }
    }
  }

  const labels = [];
  const seen = new Set();
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    let pathStr = item.trim().replace(/^file:\/\//i, '');
    if (!pathStr) continue;
    try {
      pathStr = decodeURIComponent(pathStr);
    } catch {}
    pathStr = pathStr.replace(/[/\\]+$/, '');
    const label = pathStr.split(/[/\\]/).pop()?.trim();
    if (label && !seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  }
  return labels;
}

export function getRunningProjects(appDataDir = getAppDataDir()) {
  const summaries = readConversationSummaries(appDataDir);
  const projects = {};

  for (const item of summaries.values()) {
    if (!/RUNNING/i.test(item.status || '')) continue;
    const labels = extractWorkspaceLabels(item.workspaceUris);
    for (const label of labels) {
      if (!projects[label]) {
        projects[label] = { count: 0, titles: [] };
      }
      projects[label].count++;
      if (item.title && !projects[label].titles.includes(item.title)) {
        projects[label].titles.push(item.title);
      }
    }
  }

  return { projects };
}

export function listConversationIds(appDataDir = getAppDataDir()) {
  const convDir = join(appDataDir, 'conversations');
  if (!existsSync(convDir)) return [];
  const entries = [];
  for (const name of readdirSync(convDir)) {
    if (!name.endsWith('.db')) continue;
    const id = name.slice(0, -3);
    const dbPath = join(convDir, name);
    try {
      const st = statSync(dbPath);
      const walPath = `${dbPath}-wal`;
      const walMtime = existsSync(walPath) ? statSync(walPath).mtimeMs : 0;
      entries.push({ id, mtimeMs: Math.max(st.mtimeMs, walMtime), size: st.size });
    } catch {}
  }
  entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return entries;
}

export function readConversationDatabase(appDataDir, conversationId) {
  if (!conversationId) return null;
  const dbPath = join(appDataDir, 'conversations', `${conversationId}.db`);
  if (!existsSync(dbPath)) return null;

  const stamp = `${fileStamp(dbPath)}|${fileStamp(`${dbPath}-wal`)}`;
  const cached = CONV_CACHE.get(conversationId);
  if (cached && cached.stamp === stamp) {
    // Refresh LRU order
    CONV_CACHE.delete(conversationId);
    CONV_CACHE.set(conversationId, cached);
    return cached.data;
  }

  let fallbackMs = 0;
  try {
    const st = statSync(dbPath);
    const walPath = `${dbPath}-wal`;
    const walMtime = existsSync(walPath) ? statSync(walPath).mtimeMs : 0;
    fallbackMs = Math.max(st.mtimeMs, walMtime);
  } catch {}

  const parsed = withReadOnlySnapshot(dbPath, db => {
    const generations = [];
    const coveredSteps = new Set();
    const coveredRequestIds = new Set();
    let latestGenMaxStepIdx = -1;
    const genModelsByStep = [];

    for (const row of db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx').all()) {
      if (!row.data) continue;
      try {
        const gen = decodeGeneration(row.data);
        generations.push({ index: row.idx, ...gen });
        let maxStep = -1;
        for (const stepIdx of gen.stepIndices) {
          coveredSteps.add(stepIdx);
          if (stepIdx > maxStep) maxStep = stepIdx;
          if (stepIdx > latestGenMaxStepIdx) latestGenMaxStepIdx = stepIdx;
        }
        if (gen.requestId) coveredRequestIds.add(gen.requestId);
        if (gen.modelName) {
          genModelsByStep.push({
            step: maxStep,
            genIndex: row.idx,
            modelEnum: gen.modelEnum || null,
            modelName: gen.modelName
          });
        }
      } catch {}
    }

    const resolvePrecedingModel = (stepIdx, modelEnum) => {
      let best = null;
      let matchingEnum = null;
      const later = (a, b) => !b || a.step > b.step || (a.step === b.step && a.genIndex > b.genIndex);
      for (const item of genModelsByStep) {
        if (item.step < 0 || item.step >= stepIdx) continue;
        if (later(item, best)) best = item;
        if (modelEnum && item.modelEnum === modelEnum && later(item, matchingEnum)) matchingEnum = item;
      }
      return matchingEnum?.modelName || KNOWN_MODEL_ENUMS.get(modelEnum) || best?.modelName || '';
    };

    const cols = db.prepare('PRAGMA table_info(steps)').all().map(col => col.name);
    const hasStepType = cols.includes('step_type');
    const hasStatus = cols.includes('status');
    const hasPayload = cols.includes('step_payload');
    const stepQuery = hasStepType
      ? `SELECT idx, step_type${hasStatus ? ', status' : ''}, metadata FROM steps ORDER BY idx`
      : 'SELECT idx, metadata FROM steps ORDER BY idx';

    const stepTimes = new Map();
    const checkpointRows = [];
    for (const row of db.prepare(stepQuery).all()) {
      let ts = null;
      let finishedMs = null;
      let completedMs = null;
      let startedMs = null;
      let meta = null;
      if (row.metadata) {
        try {
          meta = fields(row.metadata);
          const rawTs = milliseconds(first(meta, 1));
          if (typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 1_000_000_000_000) {
            ts = rawTs;
            stepTimes.set(row.idx, ts);
          }
          finishedMs = milliseconds(first(meta, 7));
          completedMs = milliseconds(first(meta, 8));
          startedMs = milliseconds(first(meta, 32));
        } catch {}
      }
      if (hasStepType && row.step_type === 23) {
        checkpointRows.push({
          idx: row.idx,
          status: hasStatus ? row.status : null,
          meta,
          createdMs: ts,
          finishedMs,
          completedMs,
          startedMs
        });
      }
    }

    const compactionSteps = [];
    const checkpointRequests = [];
    let latestCheckpoint = null;
    const payloadStmt = hasPayload && checkpointRows.length
      ? db.prepare('SELECT step_payload FROM steps WHERE idx = ?')
      : null;

    for (const row of checkpointRows) {
      let stepPayload = null;
      if (payloadStmt) {
        try { stepPayload = payloadStmt.get(row.idx)?.step_payload ?? null; } catch {}
      }
      const { isCompaction, summaryTokens: decodedSummaryTokens } = classifyCheckpoint(stepPayload, {
        status: row.status,
        hasStatus,
        hasPayload
      });
      const meta = row.meta;
      let fallbackMetaTokens = 0;
      if (meta) {
        try {
          const cpUsage = nested(meta, 9);
          fallbackMetaTokens = first(cpUsage, 10, 0) || first(cpUsage, 3, 0) || 0;
        } catch {}
      }
      const summaryTokens = decodedSummaryTokens > 0 ? decodedSummaryTokens : fallbackMetaTokens;

      if (isCompaction) {
        compactionSteps.push(row.idx);
        if (!hasStatus || row.status === 3) {
          latestCheckpoint = {
            idx: row.idx,
            timestampMs: Math.round(row.createdMs || fallbackMs),
            summaryTokens
          };
        }
      }

      if (meta && !coveredSteps.has(row.idx)) {
        const usage9 = meta.has(9) ? nested(meta, 9) : null;
        const hasUsage9 = Boolean(
          usage9 && usage9.size &&
          (first(usage9, 2, 0) > 0 || first(usage9, 3, 0) > 0 || first(usage9, 5, 0) > 0)
        );
        const usage = hasUsage9 ? usage9 : nested(nested(meta, 28), 2);
        if (usage && usage.size) {
          const modelEnum = first(usage, 1, 0) || null;
          const inputTokens = first(usage, 2, 0);
          const outputTokens = first(usage, 3, 0);
          const cacheReadTokens = first(usage, 5, 0);
          const thinkingTokens = first(usage, 9, 0);
          const responseTokens = first(usage, 10, 0);
          const requestId = string(usage, 7) || string(usage, 11) || string(meta, 35) || '';
          if ((inputTokens > 0 || outputTokens > 0 || cacheReadTokens > 0) && (!requestId || !coveredRequestIds.has(requestId))) {
            const endMs = row.completedMs ?? row.finishedMs;
            const startAnchorMs = Number.isFinite(row.createdMs) ? row.createdMs : row.startedMs;
            const durationMs = Number.isFinite(startAnchorMs) && Number.isFinite(endMs) && endMs >= startAnchorMs
              ? endMs - startAnchorMs
              : null;
            if (requestId) coveredRequestIds.add(requestId);
            checkpointRequests.push({
              stepIndex: row.idx,
              modelEnum,
              modelName: resolvePrecedingModel(row.idx, modelEnum),
              requestId,
              timestampMs: Math.round(Number.isFinite(startAnchorMs) ? startAnchorMs : (Number.isFinite(endMs) ? endMs : fallbackMs)),
              durationMs,
              inputTokens,
              cacheReadTokens,
              outputTokens,
              thinkingTokens,
              responseTokens,
              isCompaction
            });
          }
        }
      }
    }

    for (const gen of generations) {
      let timestampMs = null;
      for (const stepIdx of gen.stepIndices) {
        const t = stepTimes.get(stepIdx);
        if (t) {
          timestampMs = t;
          break;
        }
      }
      if (!timestampMs) {
        for (let s = gen.index; s >= 0; s--) {
          if (stepTimes.has(s)) {
            timestampMs = stepTimes.get(s);
            break;
          }
        }
      }
      gen.timestampMs = Math.round(timestampMs || fallbackMs);
    }

    return {
      conversationId,
      mtimeMs: fallbackMs,
      stepCount: stepTimes.size,
      latestGenMaxStepIdx,
      compactionCount: compactionSteps.length,
      compactionSteps,
      latestCheckpoint,
      checkpointRequests,
      generations
    };
  });

  if (!parsed) return null;

  if (CONV_CACHE.size >= CACHE_LIMIT) {
    const oldestKey = CONV_CACHE.keys().next().value;
    if (oldestKey) CONV_CACHE.delete(oldestKey);
  }
  CONV_CACHE.set(conversationId, { stamp, data: parsed });
  return parsed;
}
