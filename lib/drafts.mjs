import { copyFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson, defaultDataDir, readJsonSafe } from './settings.mjs';

export const MAX_DRAFT_SCOPES = 30;
export const MAX_DRAFTS_PER_SCOPE = 20;
export const MAX_SINGLE_MEDIA_JSON_BYTES = 1500 * 1024;
export const MAX_TOTAL_MEDIA_JSON_BYTES = 6 * 1024 * 1024;
const MAX_PLAINTEXT_CHARS = 200_000;

function toNonNegInt(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

function clonePlainJson(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  try {
    const parsed = JSON.parse(JSON.stringify(value));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function sanitizeMediaArray(rawMedia, budgetState) {
  if (!Array.isArray(rawMedia) || !rawMedia.length) return [];
  const out = [];
  for (const item of rawMedia) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    let json = '';
    let parsed = null;
    try {
      json = JSON.stringify(item);
      if (!json || Buffer.byteLength(json, 'utf8') > MAX_SINGLE_MEDIA_JSON_BYTES) continue;
      const bytes = Buffer.byteLength(json, 'utf8');
      if (budgetState.usedBytes + bytes > MAX_TOTAL_MEDIA_JSON_BYTES) continue;
      parsed = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      budgetState.usedBytes += bytes;
      out.push(parsed);
    } catch {
      continue;
    }
  }
  return out;
}

/** Normalize a single persisted draft record and enforce size/type invariants. */
export function normalizeDraftItem(raw, budgetState = { usedBytes: 0 }) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 128) : '';
  if (!id) return null;

  const rawTs = Number(raw.createdAt);
  const createdAt = Number.isFinite(rawTs) && rawTs > 0 ? Math.round(rawTs) : 0;
  const plainText = typeof raw.plainText === 'string' ? raw.plainText.slice(0, MAX_PLAINTEXT_CHARS) : '';
  const editorJson = clonePlainJson(raw.editorJson);
  const mentionCount = toNonNegInt(raw.mentionCount);
  const imageCount = toNonNegInt(raw.imageCount);
  const fileCount = toNonNegInt(raw.fileCount);
  const media = sanitizeMediaArray(raw.media, budgetState);
  const textOnlyFallback = Boolean((imageCount + fileCount) > media.length);

  return {
    id,
    createdAt,
    plainText,
    editorJson,
    mentionCount,
    imageCount,
    fileCount,
    media,
    textOnlyFallback
  };
}

/** Normalize a scope->drafts map, pruning empty scopes and enforcing scope/item limits. */
export function normalizeDraftsMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const budgetState = { usedBytes: 0 };
  const entries = [];

  for (const [rawKey, rawList] of Object.entries(raw)) {
    const scopeKey = typeof rawKey === 'string' ? rawKey.trim().slice(0, 200) : '';
    if (!scopeKey || !Array.isArray(rawList) || !rawList.length) continue;

    const seenIds = new Set();
    const list = [];
    for (const item of rawList) {
      const normalized = normalizeDraftItem(item, budgetState);
      if (!normalized || seenIds.has(normalized.id)) continue;
      seenIds.add(normalized.id);
      list.push(normalized);
      if (list.length >= MAX_DRAFTS_PER_SCOPE) break;
    }
    if (!list.length) continue;

    let newestAt = 0;
    for (const item of list) {
      if (item.createdAt > newestAt) newestAt = item.createdAt;
    }
    entries.push({ scopeKey, list, newestAt });
  }

  entries.sort((a, b) => b.newestAt - a.newestAt);
  const out = {};
  for (const entry of entries.slice(0, MAX_DRAFT_SCOPES)) {
    out[entry.scopeKey] = entry.list;
  }
  return out;
}

function fileStamp(filePath) {
  try {
    const st = statSync(filePath);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return '';
  }
}

/** Create an atomic, backup-protected disk store for composer drafts. */
export function createDraftsStore(directory = defaultDataDir()) {
  const filePath = join(directory, 'drafts.json');
  const backupPath = `${filePath}.bak`;
  let cached = { source: '', stamp: '', value: null };

  const writeNormalized = normalized => {
    atomicWriteJson(filePath, normalized);
    const nextStamp = fileStamp(filePath);
    cached = nextStamp
      ? { source: 'primary', stamp: nextStamp, value: normalized }
      : { source: '', stamp: '', value: null };
    try {
      copyFileSync(filePath, backupPath);
    } catch {}
    return normalized;
  };

  const get = () => {
    const primaryStamp = fileStamp(filePath);
    if (primaryStamp) {
      if (cached.source === 'primary' && cached.stamp === primaryStamp && cached.value) {
        return cached.value;
      }
      const primary = readJsonSafe(filePath);
      if (primary) {
        const normalized = normalizeDraftsMap(primary);
        cached = { source: 'primary', stamp: primaryStamp, value: normalized };
        return normalized;
      }
    }

    const backupStamp = fileStamp(backupPath);
    if (backupStamp) {
      if (cached.source === 'backup' && cached.stamp === backupStamp && cached.value) {
        return cached.value;
      }
      const backup = readJsonSafe(backupPath);
      if (backup) {
        const normalized = normalizeDraftsMap(backup);
        cached = { source: 'backup', stamp: backupStamp, value: normalized };
        return normalized;
      }
    }

    if (cached.source === 'empty' && cached.value) {
      return cached.value;
    }
    const empty = {};
    cached = { source: 'empty', stamp: '', value: empty };
    return empty;
  };

  const setScope = (scopeKey, list) => {
    const cleanKey = typeof scopeKey === 'string' ? scopeKey.trim().slice(0, 200) : '';
    const current = get();
    if (!cleanKey) return current;

    const nextRaw = { ...current };
    if (!Array.isArray(list) || list.length === 0) {
      delete nextRaw[cleanKey];
    } else {
      nextRaw[cleanKey] = list;
    }
    return writeNormalized(normalizeDraftsMap(nextRaw));
  };

  const merge = incomingMap => {
    const current = get();
    if (!incomingMap || typeof incomingMap !== 'object' || Array.isArray(incomingMap)) {
      return current;
    }
    const incomingNormalized = normalizeDraftsMap(incomingMap);
    const nextRaw = {};
    for (const [k, v] of Object.entries(current)) {
      nextRaw[k] = v.slice();
    }

    let changed = false;
    for (const [scopeKey, incomingList] of Object.entries(incomingNormalized)) {
      if (!incomingList.length) continue;
      const existing = Array.isArray(nextRaw[scopeKey]) ? nextRaw[scopeKey] : [];
      const existingIds = new Set(existing.map(d => d.id));
      const merged = existing.slice();
      for (const item of incomingList) {
        if (!existingIds.has(item.id)) {
          existingIds.add(item.id);
          merged.push(item);
          changed = true;
        }
      }
      if (merged.length) {
        nextRaw[scopeKey] = merged;
      }
    }

    if (!changed && existsSync(filePath)) {
      return current;
    }
    return writeNormalized(normalizeDraftsMap(nextRaw));
  };

  return { filePath, get, setScope, merge };
}
