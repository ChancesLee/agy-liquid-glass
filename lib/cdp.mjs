import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function resolveUserDataDir({ platform = process.platform, env = process.env, home = homedir() } = {}) {
  if (env.ANTIGRAVITY_USER_DATA_DIR) return env.ANTIGRAVITY_USER_DATA_DIR;
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'Antigravity');
  if (platform === 'win32') return join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'Antigravity');
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), 'Antigravity');
}

export function resolveDevToolsPortFile(options = {}) {
  const env = options.env || process.env;
  return env.ANTIGRAVITY_CDP_PORT_FILE
    || env.AGY_BROWSER_ACTIVE_PORT_FILE
    || join(resolveUserDataDir(options), 'DevToolsActivePort');
}

export function readDebugPort(options = {}) {
  const portFile = resolveDevToolsPortFile(options);
  if (!existsSync(portFile)) return null;
  try {
    const raw = readFileSync(portFile, 'utf8').trim();
    const firstLine = raw.split(/\r?\n/)[0]?.trim();
    const port = Number(firstLine);
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
  } catch {
    return null;
  }
}

export async function isDebugPortAlive(port, timeoutMs = 1500) {
  if (!port) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    return Boolean(res.ok);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function listCdpTargets(port, timeoutMs = 2500) {
  if (!port) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return [];
    const list = await res.json();
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function isAntigravityHubTarget(target) {
  if (!target || target.type !== 'page' || !target.webSocketDebuggerUrl) return false;
  const url = String(target.url || '');
  if (!url || url.startsWith('devtools://') || url.startsWith('chrome-devtools://')) return false;
  if (/swarm/i.test(url)) return false;
  return /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(url);
}

export function isSwarmTarget(target) {
  if (!target || (target.type !== 'page' && target.type !== 'iframe') || !target.webSocketDebuggerUrl) return false;
  const url = String(target.url || '');
  return /swarm/i.test(url) && !url.startsWith('devtools://');
}

export function isEmbedIframeTarget(target) {
  if (!target || target.type !== 'iframe' || !target.webSocketDebuggerUrl) return false;
  return String(target.url || '') === 'about:srcdoc';
}

export class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
  }

  async connect(timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        reject(new Error(`CDP connect timeout: ${this.wsUrl}`));
      }, timeoutMs);

      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(this);
      });

      ws.addEventListener('error', err => {
        clearTimeout(timer);
        if (!this.closed) reject(err instanceof Error ? err : new Error('CDP WebSocket error'));
      });

      ws.addEventListener('message', event => {
        let msg;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (typeof msg.id === 'number') {
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) entry.reject(new Error(msg.error.message || 'CDP error'));
          else entry.resolve(msg.result);
        } else if (msg.method) {
          const handlers = this.listeners.get(msg.method);
          if (handlers) {
            for (const fn of handlers) {
              try { fn(msg.params || {}); } catch {}
            }
          }
        }
      });

      ws.addEventListener('close', () => {
        this.closed = true;
        for (const entry of this.pending.values()) {
          clearTimeout(entry.timer);
          entry.reject(new Error('CDP connection closed'));
        }
        this.pending.clear();
        const closeHandlers = this.listeners.get('close');
        if (closeHandlers) {
          for (const fn of closeHandlers) {
            try { fn(); } catch {}
          }
        }
      });
    });
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  send(method, params = {}, timeoutMs = 8000) {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP socket is not open'));
    }
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  close() {
    this.closed = true;
    try { this.ws?.close(); } catch {}
  }
}
