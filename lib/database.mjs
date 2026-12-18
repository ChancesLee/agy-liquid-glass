import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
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
const annotationMetaCache = new Map();
const CACHE_LIMIT = 512;
let summariesCache = {
  stamp: '',
  map: new Map(),
  runningProjects: { projects: {} }
};

export function getAppDataDir(env = process.env, home = homedir()) {
  return env.ANTIGRAVITY_APP_DATA_DIR || join(home, '.gemini', 'antigravity');
}

function statDbPair(dbPath) {
  let dbSt;
  try {
    dbSt = statSync(dbPath);
  } catch {
    return { exists: false, stamp: '', mtimeMs: 0, hasWal: false, hasShm: false };
  }
  let walStamp = '';
  let walMtime = 0;
  let hasWal = false;
  try {
    const walSt = statSync(`${dbPath}-wal`);
    hasWal = true;
    walMtime = walSt.mtimeMs;
    walStamp = `${walSt.mtimeMs}:${walSt.size}`;
  } catch {}
  const hasShm = existsSync(`${dbPath}-shm`);
  return {
    exists: true,
    stamp: `${dbSt.mtimeMs}:${dbSt.size}|${walStamp}`,
    mtimeMs: Math.max(dbSt.mtimeMs, walMtime),
    hasWal,
    hasShm
  };
}

function withReadOnlySnapshot(srcPath, fn, pairInfo = null) {
  if (!hasSqlite) return null;
  const info = pairInfo || statDbPair(srcPath);
  if (!info.exists) return null;

  const stageDir = mkdtempSync(join(tmpdir(), 'aglg-db-'));
  const stagedPath = join(stageDir, 'snapshot.db');
  try {
    copyFileSync(srcPath, stagedPath);
    if (info.hasWal) {
      try { copyFileSync(`${srcPath}-wal`, `${stagedPath}-wal`); } catch {}
    }
    if (info.hasShm) {
      try { copyFileSync(`${srcPath}-shm`, `${stagedPath}-shm`); } catch {}
    }
    let db;
    try {
      db = new DatabaseSync(stagedPath, { readOnly: true });
    } catch {
      try { rmSync(`${stagedPath}-shm`, { force: true }); } catch {}
      db = new DatabaseSync(stagedPath);
    }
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

function estimateCheckpointTokensFromMap(cp, summaryText = null) {
  if (!cp || !cp.size) return 0;
  const summary = summaryText !== null ? summaryText : string(cp, 5);
  let tokens = estimateTextTokens(summary);
  for (const reqBuf of cp.get(30) || []) {
    if (typeof reqBuf === 'number') continue;
    tokens += estimateTextTokens(string(fields(reqBuf), 1));
  }
  const artifactCount = (cp.get(14) || []).length;
  tokens += Math.min(artifactCount, 200) * 35;
  return tokens > 0 ? Math.max(500, tokens) : 0;
}

export function decodeCheckpointTokens(stepPayload) {
  if (!stepPayload || !stepPayload.length) return 0;
  try {
    const payload = fields(stepPayload);
    const cp = nested(payload, 30);
    return estimateCheckpointTokensFromMap(cp);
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
        const summary = string(cp, 5);
        if (summary) {
          return {
            isCompaction: true,
            summaryTokens: estimateCheckpointTokensFromMap(cp, summary)
          };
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

function extractSidecarProjectLabels(rawSummary) {
  if (!rawSummary || !rawSummary.length) return { sidecarId: '', displayName: '' };
  try {
    const root = fields(Buffer.from(rawSummary));
    const meta = nested(root, 17);
    const srcMeta = meta ? nested(meta, 12) : null;
    const sidecar = srcMeta ? nested(srcMeta, 2) : null;
    if (!sidecar) return { sidecarId: '', displayName: '' };
    const sidecarId = string(sidecar, 1).trim();
    const cfg = nested(sidecar, 2);
    const displayName = cfg ? string(cfg, 8).trim() : '';
    return { sidecarId, displayName };
  } catch {
    return { sidecarId: '', displayName: '' };
  }
}

function resolveItemProjectLabels(item) {
  if (Array.isArray(item?.projectLabels) && item.projectLabels.length > 0) {
    return item.projectLabels;
  }
  return extractWorkspaceLabels(item?.workspaceUris);
}

function buildRunningProjectsMap(summariesMap) {
  const projects = {};
  for (const item of summariesMap.values()) {
    if (!/RUNNING/i.test(item.status || '')) continue;
    const labels = resolveItemProjectLabels(item);
    for (const label of labels) {
      if (!projects[label]) {
        projects[label] = { count: 0, ids: [], titles: [] };
      }
      projects[label].count++;
      if (item.id && !projects[label].ids.includes(item.id)) {
        projects[label].ids.push(item.id);
      }
      if (item.title && !projects[label].titles.includes(item.title)) {
        projects[label].titles.push(item.title);
      }
    }
  }
  return { projects };
}

export function readConversationSummaries(appDataDir = getAppDataDir()) {
  const dbPath = join(appDataDir, 'conversation_summaries.db');
  const pair = statDbPair(dbPath);
  if (!pair.exists) return new Map();
  if (summariesCache.stamp === pair.stamp) return summariesCache.map;

  const result = withReadOnlySnapshot(dbPath, db => {
    const colNames = new Set();
    try {
      for (const col of db.prepare('PRAGMA table_info(conversation_summaries)').all()) {
        if (col?.name) colNames.add(String(col.name));
      }
    } catch {}

    const hasProjectId = colNames.has('project_id');
    const hasRawSummary = colNames.has('raw_summary');
    const selectCols = [
      'conversation_id',
      'title',
      'last_modified_time',
      'status',
      'step_count',
      'workspace_uris',
      'parent_conversation_id',
      'nesting_depth',
      ...(hasProjectId ? ['project_id'] : []),
      ...(hasRawSummary ? ["CASE WHEN workspace_uris = '' OR workspace_uris = '[]' THEN raw_summary ELSE NULL END AS raw_summary"] : [])
    ];
    const rows = db.prepare(`SELECT ${selectCols.join(', ')} FROM conversation_summaries`).all();

    const ftsProjectByConvId = new Map();
    try {
      for (const ftsRow of db.prepare("SELECT DISTINCT conversation_id, project FROM conversations_fts WHERE project != ''").all()) {
        const cid = String(ftsRow.conversation_id || '');
        const proj = String(ftsRow.project || '').trim();
        if (cid && proj && !ftsProjectByConvId.has(cid)) {
          ftsProjectByConvId.set(cid, proj);
        }
      }
    } catch {}

    const sidecarByConvId = new Map();
    const projectNameByProjectId = new Map();
    const ignoredProjectIds = new Set(['outside-of-project', 'default-cli-project']);

    for (const row of rows) {
      const id = String(row.conversation_id || '');
      if (!id) continue;
      const ws = String(row.workspace_uris || '');
      const projectId = hasProjectId ? String(row.project_id || '').trim() : '';
      const sidecar = hasRawSummary && row.raw_summary
        ? extractSidecarProjectLabels(row.raw_summary)
        : { sidecarId: '', displayName: '' };
      if (sidecar.sidecarId || sidecar.displayName) {
        sidecarByConvId.set(id, sidecar);
      }
      if (projectId && !ignoredProjectIds.has(projectId) && !projectNameByProjectId.has(projectId)) {
        const candidate = ftsProjectByConvId.get(id) || sidecar.sidecarId || extractWorkspaceLabels(ws)[0] || '';
        if (candidate) projectNameByProjectId.set(projectId, candidate);
      }
    }

    const map = new Map();
    for (const row of rows) {
      const id = String(row.conversation_id || '');
      if (!id) continue;
      const modifiedMs = Date.parse(String(row.last_modified_time || ''));
      const workspaceUris = String(row.workspace_uris || '');
      const projectId = hasProjectId ? String(row.project_id || '').trim() : '';

      const projectLabels = [];
      const seenLabels = new Set();
      const pushLabel = raw => {
        const clean = String(raw || '').trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        if (seenLabels.has(key)) return;
        seenLabels.add(key);
        projectLabels.push(clean);
      };

      for (const lbl of extractWorkspaceLabels(workspaceUris)) {
        pushLabel(lbl);
      }
      const ftsProject = ftsProjectByConvId.get(id)
        || (projectId && !ignoredProjectIds.has(projectId) ? projectNameByProjectId.get(projectId) : '')
        || '';
      if (ftsProject) {
        pushLabel(ftsProject);
      }
      const isEmptyWorkspace = !workspaceUris.trim() || workspaceUris.trim() === '[]';
      if (isEmptyWorkspace) {
        const sidecar = sidecarByConvId.get(id);
        if (sidecar?.sidecarId) pushLabel(sidecar.sidecarId);
        if (!ftsProject && sidecar?.displayName) pushLabel(sidecar.displayName);
      }

      map.set(id, {
        id,
        title: String(row.title || '').trim(),
        modifiedMs: Number.isFinite(modifiedMs) ? modifiedMs : 0,
        status: String(row.status || ''),
        stepCount: Number(row.step_count) || 0,
        workspaceUris,
        projectId,
        projectLabels,
        parentConversationId: String(row.parent_conversation_id || ''),
        nestingDepth: Number(row.nesting_depth) || 0
      });
    }
    return map;
  }, pair);

  if (result) {
    summariesCache = {
      stamp: pair.stamp,
      map: result,
      runningProjects: buildRunningProjectsMap(result)
    };
    return result;
  }
  return summariesCache.map;
}

function readAnnotationMeta(appDataDir, convId) {
  const annPath = join(appDataDir, 'annotations', `${convId}.pbtxt`);
  try {
    const st = statSync(annPath);
    const cached = annotationMetaCache.get(annPath);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return cached;
    }
    const text = readFileSync(annPath, 'utf8');
    const archived = /\barchived:\s*true\b/i.test(text);
    const m = text.match(/last_user_view_time:\s*\{\s*seconds:\s*(\d+)(?:\s+nanos:\s*(\d+))?\s*\}/);
    const viewMs = m ? Number(m[1]) * 1000 + Math.floor(Number(m[2] || 0) / 1e6) : 0;
    const entry = { exists: true, mtimeMs: st.mtimeMs, size: st.size, archived, viewMs };
    annotationMetaCache.set(annPath, entry);
    return entry;
  } catch {
    annotationMetaCache.delete(annPath);
    return { exists: false, archived: false, viewMs: 0 };
  }
}

function buildUnreadProjectsMap(summariesMap, appDataDir) {
  const unreadProjects = {};
  for (const item of summariesMap.values()) {
    if (/RUNNING/i.test(item.status || '')) continue;
    if (item.parentConversationId || item.nestingDepth > 0) continue;
    if (!item.title || item.stepCount <= 0 || item.modifiedMs <= 0) continue;
    const ann = readAnnotationMeta(appDataDir, item.id);
    if (ann.archived) continue;
    const isUnread = ann.viewMs > 0 ? (item.modifiedMs > ann.viewMs + 1500) : true;
    if (!isUnread) continue;
    const labels = resolveItemProjectLabels(item);
    for (const label of labels) {
      if (!unreadProjects[label]) {
        unreadProjects[label] = { count: 0, ids: [], items: [], titles: [] };
      }
      unreadProjects[label].count++;
      if (item.id && !unreadProjects[label].ids.includes(item.id)) {
        unreadProjects[label].ids.push(item.id);
        unreadProjects[label].items.push({ id: item.id, modifiedMs: item.modifiedMs });
      }
      if (item.title && !unreadProjects[label].titles.includes(item.title)) {
        unreadProjects[label].titles.push(item.title);
      }
    }
  }
  return unreadProjects;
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
  const running = summaries === summariesCache.map
    ? summariesCache.runningProjects
    : buildRunningProjectsMap(summaries);
  return {
    projects: running.projects,
    unreadProjects: buildUnreadProjectsMap(summaries, appDataDir)
  };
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
      let walMtime = 0;
      try {
        walMtime = statSync(`${dbPath}-wal`).mtimeMs;
      } catch {}
      entries.push({ id, mtimeMs: Math.max(st.mtimeMs, walMtime), size: st.size });
    } catch {}
  }
  entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return entries;
}

function resolvePrecedingModel(genModelsByStep, stepIdx, modelEnum) {
  let best = null;
  let matchingEnum = null;
  const later = (a, b) => !b || a.step > b.step || (a.step === b.step && a.genIndex > b.genIndex);
  for (const item of genModelsByStep) {
    if (item.step < 0 || item.step >= stepIdx) continue;
    if (later(item, best)) best = item;
    if (modelEnum && item.modelEnum === modelEnum && later(item, matchingEnum)) matchingEnum = item;
  }
  return matchingEnum?.modelName || KNOWN_MODEL_ENUMS.get(modelEnum) || best?.modelName || '';
}

function resolveGenTimestamp(gen, stepTimes, fallbackMs) {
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
  return Math.round(timestampMs || fallbackMs);
}

function processGenerationRows(rows, state) {
  const added = [];
  for (const row of rows) {
    if (row.idx >= state.maxGenIdx) {
      state.maxGenIdx = row.idx;
      state.maxGenLen = row.data ? (row.data.byteLength ?? row.data.length ?? 0) : 0;
    }
    if (!row.data) continue;
    try {
      const gen = decodeGeneration(row.data);
      const entry = { index: row.idx, ...gen };
      state.generations.push(entry);
      added.push(entry);
      let maxStep = -1;
      for (const stepIdx of gen.stepIndices) {
        state.coveredSteps.add(stepIdx);
        if (stepIdx > maxStep) maxStep = stepIdx;
        if (stepIdx > state.latestGenMaxStepIdx) state.latestGenMaxStepIdx = stepIdx;
      }
      if (gen.requestId) state.coveredRequestIds.add(gen.requestId);
      if (gen.modelName) {
        state.genModelsByStep.push({
          step: maxStep,
          genIndex: row.idx,
          modelEnum: gen.modelEnum || null,
          modelName: gen.modelName
        });
      }
    } catch {}
  }
  return added;
}

function processStepRows(rows, state, fallbackMs) {
  const checkpointRows = [];
  for (const row of rows) {
    if (row.idx > state.maxStepIdx) state.maxStepIdx = row.idx;
    let ts = null;
    let finishedMs = null;
    let completedMs = null;
    let startedMs = null;
    let meta = null;
    const isCheckpoint = state.hasStepType && row.step_type === 23;
    const metaLen = row.metadata ? (row.metadata.byteLength ?? row.metadata.length ?? 0) : 0;
    const payloadLen = row.step_payload ? (row.step_payload.byteLength ?? row.step_payload.length ?? 0) : 0;

    if (row.metadata) {
      try {
        meta = fields(row.metadata);
        const rawTs = milliseconds(first(meta, 1));
        if (typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 1_000_000_000_000) {
          ts = rawTs;
          state.stepTimes.set(row.idx, ts);
        }
        if (isCheckpoint) {
          finishedMs = milliseconds(first(meta, 7));
          completedMs = milliseconds(first(meta, 8));
          startedMs = milliseconds(first(meta, 32));
        }
      } catch {}
    }

    if (isCheckpoint) {
      checkpointRows.push({
        idx: row.idx,
        status: state.hasStatus ? row.status : null,
        stepPayload: row.step_payload ?? null,
        meta,
        metaLen,
        payloadLen,
        createdMs: ts,
        finishedMs,
        completedMs,
        startedMs
      });
    } else if ((state.hasStatus && row.status !== 3) || !ts) {
      state.watchedSteps.set(row.idx, {
        isCheckpoint: false,
        sig: `${state.hasStatus ? (row.status ?? '') : ''}:${metaLen}:0`
      });
      if (state.watchedSteps.size > 24) {
        const firstNonCp = [...state.watchedSteps.entries()].find(([, v]) => !v.isCheckpoint)?.[0];
        if (firstNonCp !== undefined) state.watchedSteps.delete(firstNonCp);
      }
    }
  }

  for (const row of checkpointRows) {
    const { isCompaction, summaryTokens: decodedSummaryTokens } = classifyCheckpoint(row.stepPayload, {
      status: row.status,
      hasStatus: state.hasStatus,
      hasPayload: state.hasPayload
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

    if ((state.hasStatus && row.status !== 3) || !isCompaction || summaryTokens <= 0) {
      state.watchedSteps.set(row.idx, {
        isCheckpoint: true,
        sig: `${state.hasStatus ? (row.status ?? '') : ''}:${row.metaLen}:${row.payloadLen}`
      });
    } else {
      state.watchedSteps.delete(row.idx);
    }

    if (isCompaction) {
      state.compactionSteps.push(row.idx);
      if (!state.hasStatus || row.status === 3) {
        state.latestCheckpoint = {
          idx: row.idx,
          timestampMs: Math.round(row.createdMs || fallbackMs),
          summaryTokens
        };
      }
    }

    if (meta && !state.coveredSteps.has(row.idx)) {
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
        if ((inputTokens > 0 || outputTokens > 0 || cacheReadTokens > 0) && (!requestId || !state.coveredRequestIds.has(requestId))) {
          const endMs = row.completedMs ?? row.finishedMs;
          const startAnchorMs = Number.isFinite(row.createdMs) ? row.createdMs : row.startedMs;
          const durationMs = Number.isFinite(startAnchorMs) && Number.isFinite(endMs) && endMs >= startAnchorMs
            ? endMs - startAnchorMs
            : null;
          if (requestId) state.coveredRequestIds.add(requestId);
          state.checkpointRequests.push({
            stepIndex: row.idx,
            modelEnum,
            modelName: resolvePrecedingModel(state.genModelsByStep, row.idx, modelEnum),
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
}

export function readConversationDatabase(appDataDir, conversationId) {
  if (!conversationId) return null;
  const dbPath = join(appDataDir, 'conversations', `${conversationId}.db`);
  const pair = statDbPair(dbPath);
  if (!pair.exists) return null;

  const cached = CONV_CACHE.get(conversationId);
  if (cached && cached.stamp === pair.stamp) {
    // Refresh LRU order
    CONV_CACHE.delete(conversationId);
    CONV_CACHE.set(conversationId, cached);
    return cached.data;
  }

  const fallbackMs = pair.mtimeMs;
  const prevState = cached?.state || null;

  const parsedResult = withReadOnlySnapshot(dbPath, db => {
    const cols = db.prepare('PRAGMA table_info(steps)').all().map(col => col.name);
    const hasStepType = cols.includes('step_type');
    const hasStatus = cols.includes('status');
    const hasPayload = cols.includes('step_payload');

    const stepCols = hasStepType
      ? `idx, step_type${hasStatus ? ', status' : ''}, metadata${hasPayload ? ', CASE WHEN step_type = 23 THEN step_payload ELSE NULL END AS step_payload' : ''}`
      : 'idx, metadata';

    let state = null;
    let canIncremental = false;

    if (
      prevState
      && prevState.hasStepType === hasStepType
      && prevState.hasStatus === hasStatus
      && prevState.hasPayload === hasPayload
    ) {
      const genStats = db.prepare('SELECT COUNT(*) AS cnt, COALESCE(MAX(idx), -1) AS maxIdx FROM gen_metadata').get();
      const stepStats = db.prepare('SELECT COUNT(*) AS cnt, COALESCE(MAX(idx), -1) AS maxIdx FROM steps').get();
      let inPlaceMutated = false;
      const refreshedOrdinarySteps = [];

      if (prevState.maxGenIdx >= 0) {
        const prevMaxGen = db.prepare('SELECT length(data) AS len FROM gen_metadata WHERE idx = ?').get(prevState.maxGenIdx);
        if (!prevMaxGen || (prevMaxGen.len ?? 0) !== prevState.maxGenLen) {
          inPlaceMutated = true;
        }
      }

      if (!inPlaceMutated && prevState.watchedSteps?.size > 0) {
        const stepCheckStmt = db.prepare(
          `SELECT idx${hasStepType ? ', step_type' : ''}${hasStatus ? ', status' : ''}, metadata, COALESCE(length(metadata), 0) AS metaLen${hasPayload ? ', CASE WHEN step_type = 23 THEN COALESCE(length(step_payload), 0) ELSE 0 END AS payloadLen' : ''} FROM steps WHERE idx = ?`
        );
        for (const [wIdx, wInfo] of prevState.watchedSteps.entries()) {
          const cur = stepCheckStmt.get(wIdx);
          if (!cur) {
            inPlaceMutated = true;
            break;
          }
          const isCpNow = wInfo.isCheckpoint || Boolean(hasStepType && cur.step_type === 23);
          const curSig = `${hasStatus ? (cur.status ?? '') : ''}:${cur.metaLen || 0}:${isCpNow && hasPayload ? (cur.payloadLen || 0) : 0}`;
          if (curSig !== wInfo.sig) {
            if (isCpNow) {
              inPlaceMutated = true;
              break;
            }
            refreshedOrdinarySteps.push({ row: cur, settled: !hasStatus || cur.status === 3 });
          }
        }
      }

      if (
        !inPlaceMutated
        && genStats && stepStats
        && genStats.cnt >= prevState.genCount
        && genStats.maxIdx >= prevState.maxGenIdx
        && stepStats.cnt >= prevState.stepCountRaw
        && stepStats.maxIdx >= prevState.maxStepIdx
      ) {
        canIncremental = true;
        state = {
          ...prevState,
          genCount: genStats.cnt,
          stepCountRaw: stepStats.cnt
        };
        for (const item of refreshedOrdinarySteps) {
          const { row, settled } = item;
          let ts = state.stepTimes.get(row.idx) || null;
          if (row.metadata) {
            try {
              const rawTs = milliseconds(first(fields(row.metadata), 1));
              if (typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs > 1_000_000_000_000) {
                ts = rawTs;
                state.stepTimes.set(row.idx, ts);
              }
            } catch {}
          }
          if (settled && ts) {
            state.watchedSteps.delete(row.idx);
          } else {
            state.watchedSteps.set(row.idx, {
              isCheckpoint: false,
              sig: `${hasStatus ? (row.status ?? '') : ''}:${row.metaLen || 0}:0`
            });
          }
        }
        const newGens = genStats.cnt > prevState.genCount || genStats.maxIdx > prevState.maxGenIdx
          ? db.prepare('SELECT idx, data FROM gen_metadata WHERE idx > ? ORDER BY idx').all(prevState.maxGenIdx)
          : [];
        const newSteps = stepStats.cnt > prevState.stepCountRaw || stepStats.maxIdx > prevState.maxStepIdx
          ? db.prepare(`SELECT ${stepCols} FROM steps WHERE idx > ? ORDER BY idx`).all(prevState.maxStepIdx)
          : [];
        const addedGens = processGenerationRows(newGens, state);
        processStepRows(newSteps, state, fallbackMs);
        for (const gen of addedGens) {
          gen.timestampMs = resolveGenTimestamp(gen, state.stepTimes, fallbackMs);
        }
      }
    }

    if (!canIncremental) {
      const genRows = db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx').all();
      const stepRows = db.prepare(`SELECT ${stepCols} FROM steps ORDER BY idx`).all();
      state = {
        genCount: genRows.length,
        maxGenIdx: -1,
        maxGenLen: 0,
        stepCountRaw: stepRows.length,
        maxStepIdx: -1,
        hasStepType,
        hasStatus,
        hasPayload,
        latestGenMaxStepIdx: -1,
        stepTimes: new Map(),
        watchedSteps: new Map(),
        coveredSteps: new Set(),
        coveredRequestIds: new Set(),
        genModelsByStep: [],
        compactionSteps: [],
        checkpointRequests: [],
        latestCheckpoint: null,
        generations: []
      };
      processGenerationRows(genRows, state);
      processStepRows(stepRows, state, fallbackMs);
      for (const gen of state.generations) {
        gen.timestampMs = resolveGenTimestamp(gen, state.stepTimes, fallbackMs);
      }
    }

    return {
      state,
      data: {
        conversationId,
        stamp: pair.stamp,
        mtimeMs: fallbackMs,
        stepCount: state.stepTimes.size,
        latestGenMaxStepIdx: state.latestGenMaxStepIdx,
        compactionCount: state.compactionSteps.length,
        compactionSteps: state.compactionSteps,
        latestCheckpoint: state.latestCheckpoint,
        checkpointRequests: state.checkpointRequests,
        generations: state.generations
      }
    };
  }, pair);

  if (!parsedResult) return null;

  if (CONV_CACHE.has(conversationId)) {
    CONV_CACHE.delete(conversationId);
  } else if (CONV_CACHE.size >= CACHE_LIMIT) {
    const oldestKey = CONV_CACHE.keys().next().value;
    if (oldestKey) CONV_CACHE.delete(oldestKey);
  }
  CONV_CACHE.set(conversationId, { stamp: pair.stamp, state: parsedResult.state, data: parsedResult.data });
  return parsedResult.data;
}
