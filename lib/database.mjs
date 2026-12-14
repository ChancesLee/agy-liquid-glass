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
    const stepTimes = new Map();
    let latestCheckpoint = null;
    for (const row of db.prepare('SELECT idx, step_type, metadata, length(step_payload) AS payload_len FROM steps ORDER BY idx').all()) {
      let ts = null;
      let meta = null;
      if (row.metadata) {
        try {
          meta = fields(row.metadata);
          const rawTs = milliseconds(first(meta, 1));
          if (typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 1_000_000_000_000) {
            ts = rawTs;
            stepTimes.set(row.idx, ts);
          }
        } catch {}
      }
      if (row.step_type === 23) {
        let summaryTokens = 0;
        if (meta) {
          try {
            const cpUsage = nested(meta, 9);
            summaryTokens = first(cpUsage, 10, 0) || first(cpUsage, 3, 0) || 0;
          } catch {}
        }
        latestCheckpoint = {
          idx: row.idx,
          timestampMs: Math.round(ts || fallbackMs),
          summaryTokens,
          payloadBytes: Number(row.payload_len) || 0
        };
      }
    }

    const generations = [];
    let latestGenMaxStepIdx = -1;
    for (const row of db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx').all()) {
      if (!row.data) continue;
      try {
        const gen = decodeGeneration(row.data);
        let timestampMs = null;
        for (const stepIdx of gen.stepIndices) {
          if (stepIdx > latestGenMaxStepIdx) latestGenMaxStepIdx = stepIdx;
          const t = stepTimes.get(stepIdx);
          if (t) {
            timestampMs = t;
            break;
          }
        }
        if (!timestampMs) {
          // Interpolate from nearest earlier step if stepIndices empty
          for (let s = row.idx; s >= 0; s--) {
            if (stepTimes.has(s)) {
              timestampMs = stepTimes.get(s);
              break;
            }
          }
        }
        generations.push({
          index: row.idx,
          timestampMs: Math.round(timestampMs || fallbackMs),
          ...gen
        });
      } catch {}
    }

    return {
      conversationId,
      mtimeMs: fallbackMs,
      stepCount: stepTimes.size,
      latestGenMaxStepIdx,
      latestCheckpoint,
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
