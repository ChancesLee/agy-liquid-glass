import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const LOG_TAIL_BYTES = 64 * 1024;
const HEAD_RETRY_COOLDOWN_MS = 15 * 1000;
const HEAD_CACHE_TTL_MS = 30 * 60 * 1000;
const SPEED_WINDOW_MS = 6000;
const MAX_SPEED_SAMPLES = 12;
const DOWNLOAD_STALE_MS = 20 * 60 * 1000;
const ERROR_STALE_MS = 10 * 60 * 1000;
const PENDING_PROMOTE_MS = 15 * 1000;

const LOG_LINE_RE = /^\[(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;
const LOG_LEVEL_RE = /^\[(?:info|warn|error|debug)\]\s*/i;

export function resolveUpdaterPaths({
  platform = process.platform,
  env = process.env,
  home = homedir()
} = {}) {
  if (platform === 'darwin') {
    return {
      logFile: join(home, 'Library', 'Logs', 'Antigravity', 'main.log'),
      pendingDir: join(home, 'Library', 'Caches', 'com.google.antigravity', 'pending')
    };
  }
  if (platform === 'win32') {
    const appData = env.APPDATA || join(home, 'AppData', 'Roaming');
    const localAppData = env.LOCALAPPDATA || join(home, 'AppData', 'Local');
    return {
      logFile: join(appData, 'Antigravity', 'logs', 'main.log'),
      pendingDir: join(localAppData, 'antigravity-updater', 'pending')
    };
  }
  const configHome = env.XDG_CONFIG_HOME || join(home, '.config');
  const cacheHome = env.XDG_CACHE_HOME || join(home, '.cache');
  return {
    logFile: join(configHome, 'Antigravity', 'logs', 'main.log'),
    pendingDir: join(cacheHome, 'antigravity-updater', 'pending')
  };
}

export function formatUpdaterErrorReason(rawError) {
  const raw = String(rawError || '').trim();
  if (!raw) return '';
  if (/ERR_NETWORK_CHANGED/i.test(raw)) return '网络切换中断';
  if (/ERR_CONNECTION_CLOSED|ERR_CONNECTION_RESET/i.test(raw)) return '连接意外断开';
  if (/ERR_TIMED_OUT|ERR_CONNECTION_TIMED_OUT/i.test(raw)) return '下载超时';
  if (/ERR_INTERNET_DISCONNECTED/i.test(raw)) return '网络已断开';
  if (/ERR_NAME_NOT_RESOLVED/i.test(raw)) return '域名解析失败';
  if (/ERR_PROXY_CONNECTION_FAILED/i.test(raw)) return '代理连接失败';
  const cleaned = raw.replace(/^Error:\s*/i, '').trim();
  return cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned;
}

function parseLocalTimestamp(match) {
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const ms = Number((match[7] || '0').padEnd(3, '0'));
  return new Date(year, month, day, hour, minute, second, ms).getTime();
}

export function parseUpdaterLogTail(text) {
  const out = {
    state: 'idle',
    version: '',
    downloadUrl: '',
    startedAt: 0,
    errorCode: '',
    errorReason: '',
    errorAt: 0,
    lastEventAt: 0
  };

  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const lineMatch = rawLine.match(LOG_LINE_RE);
    if (!lineMatch) continue;
    const ts = parseLocalTimestamp(lineMatch);
    const msg = lineMatch[8].replace(LOG_LEVEL_RE, '').trim();
    if (!msg) continue;

    let m;
    if (msg === '[AutoUpdater] Starting auto update checks' || msg === 'Checking for update' || /^\[AutoUpdater\] Checking for update/.test(msg)) {
      out.state = 'checking';
      out.errorCode = '';
      out.errorReason = '';
      out.lastEventAt = ts;
    } else if ((m = msg.match(/^Found version (\S+)\s+\(url:\s*(https?:\/\/[^\s)]+)\)/))) {
      out.version = m[1];
      out.downloadUrl = m[2];
      out.lastEventAt = ts;
    } else if ((m = msg.match(/^\[AutoUpdater\] Update available:\s*(\S+)/))) {
      out.state = 'available';
      out.version = m[1];
      out.errorCode = '';
      out.errorReason = '';
      out.lastEventAt = ts;
    } else if ((m = msg.match(/^Downloading update from (https?:\/\/\S+)/))) {
      out.state = 'downloading';
      out.downloadUrl = m[1];
      out.startedAt = ts;
      out.errorCode = '';
      out.errorReason = '';
      out.lastEventAt = ts;
    } else if ((m = msg.match(/^\[AutoUpdater\] Update downloaded:\s*(\S+)/))) {
      out.state = 'downloaded';
      out.version = m[1];
      out.errorCode = '';
      out.errorReason = '';
      out.lastEventAt = ts;
    } else if ((m = msg.match(/^\[AutoUpdater\] Up to date \(([^)]+)\)/))) {
      out.state = 'idle';
      out.version = m[1];
      out.errorCode = '';
      out.errorReason = '';
      out.lastEventAt = ts;
    } else if ((m = msg.match(/^\[AutoUpdater\] Error:\s*(.+)$/))) {
      out.state = 'error';
      out.errorCode = m[1].trim();
      out.errorReason = formatUpdaterErrorReason(m[1]);
      out.errorAt = ts;
      out.lastEventAt = ts;
    }
  }

  return out;
}

function readLogTailText(logFile, maxBytes = LOG_TAIL_BYTES) {
  let fd;
  try {
    const st = statSync(logFile);
    if (!st.isFile() || st.size <= 0) return '';
    const start = Math.max(0, st.size - maxBytes);
    const len = st.size - start;
    const buf = Buffer.allocUnsafe(len);
    fd = openSync(logFile, 'r');
    const bytesRead = readSync(fd, buf, 0, len, start);
    let text = buf.subarray(0, bytesRead).toString('utf8');
    if (start > 0) {
      const nl = text.indexOf('\n');
      if (nl >= 0) text = text.slice(nl + 1);
    }
    return text;
  } catch {
    return '';
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
}

function readPendingDownloadInfo(pendingDir) {
  const empty = { downloadedBytes: 0, pendingMtimeMs: 0, pendingFileName: '' };
  if (!pendingDir || !existsSync(pendingDir)) return empty;
  let entries;
  try {
    entries = readdirSync(pendingDir, { withFileTypes: true });
  } catch {
    return empty;
  }

  let best = null;
  for (const entry of entries) {
    if (!entry.name || entry.name.startsWith('.')) continue;
    const fullPath = join(pendingDir, entry.name);
    let st;
    try {
      st = statSync(fullPath);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    if (
      !best
      || st.mtimeMs > best.pendingMtimeMs
      || (st.mtimeMs === best.pendingMtimeMs && st.size > best.downloadedBytes)
    ) {
      best = {
        downloadedBytes: st.size,
        pendingMtimeMs: st.mtimeMs,
        pendingFileName: entry.name
      };
    }
  }
  return best || empty;
}

export function createUpdaterMonitor(options = {}) {
  const defaults = resolveUpdaterPaths();
  const logFile = options.logFile || defaults.logFile;
  const pendingDir = options.pendingDir || defaults.pendingDir;
  const fetchFn = options.fetchFn || globalThis.fetch;
  const nowFn = options.nowFn || (() => Date.now());

  let cachedLogMtimeMs = -1;
  let cachedLogSize = -1;
  let cachedParsed = parseUpdaterLogTail('');

  const sizeCache = new Map();
  const inFlightHead = new Set();

  let samples = [];
  let lastSampleUrl = '';
  let lastSampleBytes = 0;
  let lastDownloadingBytes = 0;
  let lastDownloadingKey = '';

  function readParsedLog() {
    if (!logFile) return cachedParsed;
    let st;
    try {
      st = statSync(logFile);
    } catch {
      cachedLogMtimeMs = -1;
      cachedLogSize = -1;
      cachedParsed = parseUpdaterLogTail('');
      return cachedParsed;
    }
    if (!st.isFile()) return cachedParsed;
    if (st.mtimeMs === cachedLogMtimeMs && st.size === cachedLogSize) {
      return cachedParsed;
    }
    const text = readLogTailText(logFile);
    cachedParsed = parseUpdaterLogTail(text);
    cachedLogMtimeMs = st.mtimeMs;
    cachedLogSize = st.size;
    return cachedParsed;
  }

  function ensureTotalSizeRequested(downloadUrl, now) {
    if (!downloadUrl || !downloadUrl.startsWith('https://') || typeof fetchFn !== 'function') return 0;
    const cached = sizeCache.get(downloadUrl);
    if (cached?.totalBytes > 0 && (now - cached.fetchedAt) < HEAD_CACHE_TTL_MS) {
      return cached.totalBytes;
    }
    if (cached?.failedAt && (now - cached.failedAt) < HEAD_RETRY_COOLDOWN_MS) {
      return cached.totalBytes || 0;
    }
    if (inFlightHead.has(downloadUrl)) {
      return cached?.totalBytes || 0;
    }

    inFlightHead.add(downloadUrl);
    Promise.resolve()
      .then(() => fetchFn(downloadUrl, {
        method: 'HEAD',
        signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(5000) : undefined
      }))
      .then(res => {
        const lenHeader = res?.headers?.get?.('content-length')
          || res?.headers?.get?.('x-goog-stored-content-length')
          || '';
        const totalBytes = Number(lenHeader);
        if (res?.ok && Number.isInteger(totalBytes) && totalBytes > 0) {
          sizeCache.set(downloadUrl, { totalBytes, fetchedAt: nowFn(), failedAt: 0 });
        } else {
          sizeCache.set(downloadUrl, {
            totalBytes: cached?.totalBytes || 0,
            fetchedAt: cached?.fetchedAt || 0,
            failedAt: nowFn()
          });
        }
      })
      .catch(() => {
        sizeCache.set(downloadUrl, {
          totalBytes: cached?.totalBytes || 0,
          fetchedAt: cached?.fetchedAt || 0,
          failedAt: nowFn()
        });
      })
      .finally(() => {
        inFlightHead.delete(downloadUrl);
      });

    return cached?.totalBytes || 0;
  }

  function computeSpeedAndEta(effectiveState, downloadUrl, downloadedBytes, totalBytes, now) {
    if (effectiveState !== 'downloading') {
      samples = [];
      lastSampleUrl = '';
      lastSampleBytes = 0;
      return { bytesPerSecond: 0, etaSeconds: null };
    }

    if (downloadUrl !== lastSampleUrl || downloadedBytes < lastSampleBytes) {
      samples = [];
    }
    lastSampleUrl = downloadUrl;
    lastSampleBytes = downloadedBytes;

    const last = samples[samples.length - 1];
    if (!last || downloadedBytes !== last.bytes || (now - last.ts) >= 900) {
      samples.push({ ts: now, bytes: downloadedBytes });
    }
    samples = samples.filter(s => (now - s.ts) <= SPEED_WINDOW_MS);
    if (samples.length > MAX_SPEED_SAMPLES) {
      samples = samples.slice(samples.length - MAX_SPEED_SAMPLES);
    }

    let bytesPerSecond = 0;
    if (samples.length >= 2) {
      const first = samples[0];
      const newest = samples[samples.length - 1];
      const dt = newest.ts - first.ts;
      if (dt >= 800) {
        bytesPerSecond = Math.max(0, Math.round(((newest.bytes - first.bytes) * 1000) / dt));
      }
    }

    let etaSeconds = null;
    if (totalBytes > 0 && bytesPerSecond > 0 && downloadedBytes < totalBytes) {
      etaSeconds = Math.ceil((totalBytes - downloadedBytes) / bytesPerSecond);
    }
    return { bytesPerSecond, etaSeconds };
  }

  function getStatus() {
    const now = nowFn();
    const parsed = readParsedLog();
    const pending = readPendingDownloadInfo(pendingDir);
    let effectiveState = parsed.state;

    if (
      effectiveState === 'downloading'
      && !pending.pendingFileName
      && parsed.lastEventAt > 0
      && (now - parsed.lastEventAt) > DOWNLOAD_STALE_MS
    ) {
      effectiveState = 'idle';
    } else if (
      (effectiveState === 'checking' || effectiveState === 'available')
      && pending.pendingFileName
      && pending.downloadedBytes > 0
      && (now - pending.pendingMtimeMs) < PENDING_PROMOTE_MS
    ) {
      effectiveState = 'downloading';
    } else if (
      effectiveState === 'error'
      && parsed.errorAt > 0
      && (now - parsed.errorAt) > ERROR_STALE_MS
    ) {
      effectiveState = 'idle';
    }

    const activeAttemptKey = `${parsed.startedAt || 0}|${parsed.downloadUrl || ''}`;
    let downloadedBytes = pending.downloadedBytes;
    if (effectiveState === 'downloading') {
      if (pending.downloadedBytes > 0) {
        lastDownloadingBytes = pending.downloadedBytes;
        lastDownloadingKey = activeAttemptKey;
      } else if (lastDownloadingKey !== activeAttemptKey) {
        lastDownloadingBytes = 0;
        lastDownloadingKey = activeAttemptKey;
      }
    } else if (effectiveState === 'error') {
      if (downloadedBytes <= 0 && lastDownloadingKey && lastDownloadingKey === activeAttemptKey) {
        downloadedBytes = lastDownloadingBytes;
      }
    } else {
      lastDownloadingBytes = 0;
      lastDownloadingKey = '';
      if (effectiveState === 'idle') downloadedBytes = 0;
    }

    let totalBytes = 0;
    if (effectiveState === 'downloading' || effectiveState === 'available') {
      totalBytes = ensureTotalSizeRequested(parsed.downloadUrl, now);
    } else if (parsed.downloadUrl && sizeCache.has(parsed.downloadUrl)) {
      totalBytes = sizeCache.get(parsed.downloadUrl)?.totalBytes || 0;
    }

    const { bytesPerSecond, etaSeconds } = computeSpeedAndEta(
      effectiveState,
      parsed.downloadUrl,
      downloadedBytes,
      totalBytes,
      now
    );

    let percent = null;
    if (effectiveState === 'downloaded') {
      percent = 100;
    } else if (effectiveState === 'downloading' && totalBytes > 0) {
      percent = Math.min(99, Math.max(0, Math.round((downloadedBytes / totalBytes) * 100)));
    }

    return {
      state: effectiveState,
      version: parsed.version || '',
      downloadedBytes,
      totalBytes,
      percent,
      bytesPerSecond,
      etaSeconds,
      errorCode: effectiveState === 'error' ? parsed.errorCode : '',
      errorReason: effectiveState === 'error' ? parsed.errorReason : '',
      errorAt: effectiveState === 'error' ? parsed.errorAt : 0,
      updatedAt: now
    };
  }

  return { getStatus };
}
