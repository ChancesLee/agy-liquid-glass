import { execFile, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { atomicWriteJson, readJsonSafe } from './settings.mjs';

const execFileAsync = promisify(execFile);

export const DEBUG_FLAG = '--remote-debugging-port=0';
export const AUTO_RELAUNCH_COOLDOWN_MS = 60 * 1000;
export const AUTO_RELAUNCH_MAX_CONSECUTIVE = 2;

const HAS_DEBUG_RE = /(?:^|\s)--remote-debugging-port(?:=\S+|\s+\d+|\b)/;
const STRIP_DEBUG_RE = /(?:^|\s+)--remote-debugging-port=0(?=\s|$)/g;

const SCRUB_ENV_EXACT = new Set([
  'ELECTRON_RUN_AS_NODE',
  'NODE_OPTIONS',
  'NODE_USE_ENV_PROXY',
  'ANTIGRAVITY_LS_ADDRESS',
  'ANTIGRAVITY_CSRF_TOKEN',
  'ANTIGRAVITY_AGENTAPI_EXE'
]);

const SCRUB_ENV_PREFIXES = [
  'ANTIGRAVITY_SIDECAR_',
  'VANTAGE_RELAUNCH_'
];

function writeJsonSafe(filePath, value) {
  if (!filePath) return;
  try {
    atomicWriteJson(filePath, value);
  } catch {}
}

export function isRemoteSshEnvironment({ env = process.env, platform = process.platform } = {}) {
  if (platform === 'win32') return false;
  if (env.DISPLAY || env.WAYLAND_DISPLAY) return false;
  return Boolean(
    env.ANTIGRAVITY_VSCODE_HOST === '1'
    || env.SSH_CONNECTION
    || env.SSH_CLIENT
    || env.SSH_TTY
  );
}

export function cleanGuiEnv(env = process.env) {
  const next = { ...(env || {}) };
  for (const key of Object.keys(next)) {
    const upper = key.toUpperCase();
    if (SCRUB_ENV_EXACT.has(upper) || SCRUB_ENV_PREFIXES.some(prefix => upper.startsWith(prefix))) {
      delete next[key];
    }
  }
  return next;
}

export function resolveAntigravityExecutable({
  platform = process.platform,
  env = process.env,
  home = homedir(),
  execPath = process.execPath
} = {}) {
  if (platform === 'darwin') {
    const match = String(execPath || '').match(/^(.*?\/[^/]+\.app)\/Contents\//i);
    if (match?.[1] && /antigravity/i.test(match[1]) && existsSync(match[1])) {
      return match[1];
    }
    const candidates = [
      '/Applications/Antigravity.app',
      join(home, 'Applications', 'Antigravity.app')
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate;
    }
    return '';
  }

  if (platform === 'linux') {
    const candidates = [
      '/usr/bin/antigravity',
      '/usr/local/bin/antigravity',
      '/opt/Antigravity/antigravity',
      join(home, '.local', 'bin', 'antigravity')
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate;
    }
    return '';
  }

  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || join(home, 'AppData', 'Local');
    const programFiles = env.ProgramFiles || 'C:\\Program Files';
    const candidates = [
      join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
      join(programFiles, 'Antigravity', 'Antigravity.exe')
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate;
    }
    return '';
  }

  return '';
}

export function patchDesktopEntry(content) {
  let changed = false;
  const lines = String(content || '').split(/\r?\n/).map(line => {
    if (!/^Exec\s*=/.test(line) || HAS_DEBUG_RE.test(line)) return line;
    const eq = line.indexOf('=');
    const prefix = line.slice(0, eq + 1);
    const cmd = line.slice(eq + 1).trim();
    if (!/antigravity/i.test(cmd)) return line;
    const match = cmd.match(/^("[^"]+"|\S+)([\s\S]*)$/);
    if (!match) return line;
    changed = true;
    const rest = match[2].trim();
    return `${prefix}${match[1]} ${DEBUG_FLAG}${rest ? ` ${rest}` : ''}`;
  });
  return { content: lines.join('\n'), changed };
}

export function unpatchDesktopEntry(content) {
  let changed = false;
  const lines = String(content || '').split(/\r?\n/).map(line => {
    if (!/^Exec\s*=/.test(line) || !line.includes(DEBUG_FLAG)) return line;
    const next = line
      .replace(STRIP_DEBUG_RE, ' ')
      .replace(/^(Exec\s*=\s*)/, '$1')
      .replace(/\s{2,}/g, ' ')
      .trimEnd();
    if (next !== line) changed = true;
    return next;
  });
  return { content: lines.join('\n'), changed };
}

function runPowerShell(script, env = process.env) {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    timeout: 30000,
    env
  });
  if (result.error || result.status !== 0) return null;
  return (result.stdout || '').trim();
}

async function runPowerShellAsync(script, env = process.env) {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 30000,
        env
      }
    );
    return (stdout || '').trim();
  } catch {
    return null;
  }
}

function buildWindowsPatchScript() {
  return [
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    '$dirs = $env:VANTAGE_LNK_DIRS | ConvertFrom-Json',
    '$paths = @()',
    'foreach ($d in $dirs) {',
    '  if (-not $d -or -not (Test-Path -LiteralPath $d)) { continue }',
    '  try {',
    '    Get-ChildItem -LiteralPath $d -File -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object { $paths += $_.FullName }',
    '    Get-ChildItem -LiteralPath $d -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match "^antigravity$" } | ForEach-Object {',
    '      Get-ChildItem -LiteralPath $_.FullName -File -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object { $paths += $_.FullName }',
    '    }',
    '  } catch {}',
    '}',
    '$ws = New-Object -ComObject WScript.Shell',
    '$changed = @()',
    'foreach ($p in ($paths | Select-Object -Unique)) {',
    '  try {',
    '    $s = $ws.CreateShortcut($p)',
    '    $leaf = Split-Path -Leaf $s.TargetPath',
    '    if ($leaf -match "^antigravity\\.exe$") {',
    '      $args = [string]$s.Arguments',
    '      if ($args -notmatch "(?:^|\\s)--remote-debugging-port(?:=\\S+|\\s+\\d+|\\b)") {',
    '        $s.Arguments = ($args + " --remote-debugging-port=0").Trim()',
    '        $s.Save()',
    '        $changed += $p',
    '      }',
    '    }',
    '  } catch {}',
    '}',
    'ConvertTo-Json -Compress @($changed)'
  ].join('\n');
}

function prepareConfigureContext(options = {}) {
  const {
    home = homedir(),
    dataDir,
    platform = process.platform,
    env = process.env,
    sandbox = resolve(home) !== resolve(homedir()),
    systemApplicationsDir = sandbox ? '' : '/usr/share/applications'
  } = options;
  const stateFile = dataDir ? join(dataDir, 'launcher-state.json') : '';
  const state = stateFile ? readJsonSafe(stateFile, { shortcuts: [], desktopEntries: [] }) : { shortcuts: [], desktopEntries: [] };
  if (!Array.isArray(state.shortcuts)) state.shortcuts = [];
  if (!Array.isArray(state.desktopEntries)) state.desktopEntries = [];
  return { home, dataDir, platform, env, sandbox, systemApplicationsDir, stateFile, state };
}

function applyLinuxLauncherPatch(ctx, updated) {
  const appsDir = join(ctx.sandbox ? join(ctx.home, '.local', 'share') : (ctx.env.XDG_DATA_HOME || join(ctx.home, '.local', 'share')), 'applications');
  const userDesktop = join(appsDir, 'antigravity.desktop');
  const systemDesktop = ctx.systemApplicationsDir ? join(ctx.systemApplicationsDir, 'antigravity.desktop') : '';
  if (existsSync(userDesktop)) {
    const patched = patchDesktopEntry(readFileSync(userDesktop, 'utf8'));
    if (patched.changed) {
      writeFileSync(userDesktop, patched.content, 'utf8');
      updated.push(userDesktop);
      if (!ctx.state.desktopEntries.some(e => e.path === userDesktop)) {
        ctx.state.desktopEntries.push({ path: userDesktop, mode: 'patched' });
      }
    }
  } else if (systemDesktop && existsSync(systemDesktop)) {
    const patched = patchDesktopEntry(readFileSync(systemDesktop, 'utf8'));
    if (patched.changed) {
      mkdirSync(appsDir, { recursive: true });
      writeFileSync(userDesktop, patched.content, 'utf8');
      updated.push(userDesktop);
      ctx.state.desktopEntries = [
        ...ctx.state.desktopEntries.filter(e => e.path !== userDesktop),
        { path: userDesktop, mode: 'created' }
      ];
    }
  }
}

function buildWindowsLauncherDirs(ctx) {
  const appData = ctx.sandbox ? join(ctx.home, 'AppData', 'Roaming') : (ctx.env.APPDATA || join(ctx.home, 'AppData', 'Roaming'));
  const dirs = [
    join(ctx.home, 'Desktop'),
    join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar')
  ];
  if (!ctx.sandbox) {
    if (ctx.env.OneDrive) dirs.push(join(ctx.env.OneDrive, 'Desktop'));
    if (ctx.env.OneDriveCommercial) dirs.push(join(ctx.env.OneDriveCommercial, 'Desktop'));
  }
  return dirs;
}

function recordWindowsShortcutUpdates(out, ctx, updated) {
  try {
    for (const item of JSON.parse(out || '[]')) {
      if (typeof item === 'string' && item) {
        updated.push(item);
        if (!ctx.state.shortcuts.includes(item)) ctx.state.shortcuts.push(item);
      }
    }
  } catch {}
}

export function configureLaunchers(options = {}) {
  const updated = [];
  const ctx = prepareConfigureContext(options);
  if (ctx.platform === 'darwin') return { updated };

  if (ctx.platform === 'linux') {
    applyLinuxLauncherPatch(ctx, updated);
  } else if (ctx.platform === 'win32') {
    const dirs = buildWindowsLauncherDirs(ctx);
    const out = runPowerShell(buildWindowsPatchScript(), { ...ctx.env, VANTAGE_LNK_DIRS: JSON.stringify(dirs) });
    recordWindowsShortcutUpdates(out, ctx, updated);
  }

  if (ctx.stateFile && (updated.length || existsSync(ctx.stateFile))) {
    writeJsonSafe(ctx.stateFile, ctx.state);
  }
  return { updated };
}

export async function configureLaunchersAsync(options = {}) {
  const updated = [];
  const ctx = prepareConfigureContext(options);
  if (ctx.platform === 'darwin') return { updated };

  if (ctx.platform === 'linux') {
    applyLinuxLauncherPatch(ctx, updated);
  } else if (ctx.platform === 'win32') {
    const dirs = buildWindowsLauncherDirs(ctx);
    const out = await runPowerShellAsync(buildWindowsPatchScript(), { ...ctx.env, VANTAGE_LNK_DIRS: JSON.stringify(dirs) });
    recordWindowsShortcutUpdates(out, ctx, updated);
  }

  if (ctx.stateFile && (updated.length || existsSync(ctx.stateFile))) {
    writeJsonSafe(ctx.stateFile, ctx.state);
  }
  return { updated };
}

export function restoreLaunchers({
  dataDir,
  platform = process.platform,
  env = process.env
} = {}) {
  const restored = [];
  if (!dataDir) return { restored };
  const stateFile = join(dataDir, 'launcher-state.json');
  const state = readJsonSafe(stateFile, null);
  if (!state) return { restored };

  if (platform === 'linux' && Array.isArray(state.desktopEntries)) {
    for (const entry of state.desktopEntries) {
      const entryPath = entry?.path;
      if (!entryPath || !existsSync(entryPath)) continue;
      if (entry.mode === 'created') {
        try {
          rmSync(entryPath, { force: true });
          restored.push(entryPath);
        } catch {}
      } else {
        try {
          const unpatched = unpatchDesktopEntry(readFileSync(entryPath, 'utf8'));
          if (unpatched.changed) {
            writeFileSync(entryPath, unpatched.content, 'utf8');
            restored.push(entryPath);
          }
        } catch {}
      }
    }
  } else if (platform === 'win32' && Array.isArray(state.shortcuts) && state.shortcuts.length) {
    const psEnv = { ...env, VANTAGE_LNK_LIST: JSON.stringify(state.shortcuts) };
    const script = [
      '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
      '$paths = $env:VANTAGE_LNK_LIST | ConvertFrom-Json',
      '$ws = New-Object -ComObject WScript.Shell',
      '$restored = @()',
      'foreach ($p in $paths) {',
      '  try {',
      '    if (-not (Test-Path -LiteralPath $p)) { continue }',
      '    $s = $ws.CreateShortcut($p)',
      '    $args = [string]$s.Arguments',
      '    $next = ($args -replace "(?:^|\\s+)--remote-debugging-port=0(?=\\s|$)", " ").Trim()',
      '    if ($next -ne $args) {',
      '      $s.Arguments = $next',
      '      $s.Save()',
      '      $restored += $p',
      '    }',
      '  } catch {}',
      '}',
      'ConvertTo-Json -Compress @($restored)'
    ].join('\n');
    const out = runPowerShell(script, psEnv);
    try {
      for (const item of JSON.parse(out || '[]')) {
        if (typeof item === 'string' && item) restored.push(item);
      }
    } catch {}
  }

  try { rmSync(stateFile, { force: true }); } catch {}
  return { restored };
}

export function recordDebugPortReady(dataDir) {
  if (!dataDir) return;
  const stateFile = join(dataDir, 'relaunch-state.json');
  const prev = readJsonSafe(stateFile, null);
  if (!prev) return;
  if (!prev.consecutiveAutoRelaunches && !prev.lastAutoRelaunchAt && !prev.lastRelaunchAt) return;
  writeJsonSafe(stateFile, {
    ...prev,
    consecutiveAutoRelaunches: 0,
    lastAutoRelaunchAt: 0,
    lastRelaunchAt: 0
  });
}

export function shouldAutoRelaunchMac({
  dataDir,
  platform = process.platform,
  env = process.env,
  enabled = true,
  macAutoRelaunch = true,
  now = Date.now()
} = {}) {
  if (platform !== 'darwin') return { relaunch: false, reason: 'not-darwin' };
  if (!enabled || !macAutoRelaunch) return { relaunch: false, reason: 'disabled' };
  if (isRemoteSshEnvironment({ platform, env })) return { relaunch: false, reason: 'ssh-remote' };
  if (!env.ANTIGRAVITY_LS_ADDRESS || env.ELECTRON_OZONE_PLATFORM_HINT === 'headless' || env.VANTAGE_NO_AUTO_RELAUNCH === '1') {
    return { relaunch: false, reason: 'non-interactive' };
  }
  if (dataDir) {
    const state = readJsonSafe(join(dataDir, 'relaunch-state.json'), {});
    if (state.lastAutoRelaunchLsAddress && state.lastAutoRelaunchLsAddress === env.ANTIGRAVITY_LS_ADDRESS) {
      return { relaunch: false, reason: 'already-attempted-session' };
    }
    if ((state.lastAutoRelaunchAt && now - state.lastAutoRelaunchAt < AUTO_RELAUNCH_COOLDOWN_MS)
      || (state.lastRelaunchAt && now - state.lastRelaunchAt < AUTO_RELAUNCH_COOLDOWN_MS)) {
      return { relaunch: false, reason: 'cooldown' };
    }
    if ((state.consecutiveAutoRelaunches || 0) >= AUTO_RELAUNCH_MAX_CONSECUTIVE) {
      return { relaunch: false, reason: 'circuit-open' };
    }
  }
  return { relaunch: true, reason: 'ready' };
}

export function scheduleRelaunchWithDebugPort({
  dataDir,
  home = homedir(),
  platform = process.platform,
  env = process.env,
  execPath = process.execPath,
  now = Date.now(),
  spawnProcess = spawn,
  targetOverride = '',
  delayMs = 0
} = {}) {
  if (!['darwin', 'win32', 'linux'].includes(platform)) {
    return { scheduled: false, reason: 'unsupported-platform' };
  }
  const target = targetOverride || resolveAntigravityExecutable({ platform, env, home, execPath });
  if (!target) {
    return { scheduled: false, reason: 'executable-not-found' };
  }

  if (dataDir) {
    const stateFile = join(dataDir, 'relaunch-state.json');
    const prev = readJsonSafe(stateFile, {});
    writeJsonSafe(stateFile, { ...prev, lastRelaunchAt: now });
  }

  const safeDelayMs = Math.max(0, Math.round(Number(delayMs) || 0));
  const delaySec = (safeDelayMs / 1000).toFixed(2);

  if (platform === 'win32') {
    const psScript = [
      safeDelayMs > 0 ? `Start-Sleep -Milliseconds ${safeDelayMs}` : '',
      "$procs = Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue",
      'if ($procs) {',
      '  foreach ($p in $procs) { try { [void]$p.CloseMainWindow() } catch {} }',
      '  $deadline = (Get-Date).AddSeconds(6)',
      "  while ((Get-Date) -lt $deadline -and (Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue)) { Start-Sleep -Milliseconds 250 }",
      "  Get-Process -Name 'Antigravity' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
      '  Start-Sleep -Milliseconds 600',
      '}',
      "Start-Process -FilePath $env:VANTAGE_RELAUNCH_TARGET -ArgumentList '--remote-debugging-port=0'"
    ].filter(Boolean).join('\n');
    const child = spawnProcess(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
      {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: { ...cleanGuiEnv(env), VANTAGE_RELAUNCH_TARGET: target }
      }
    );
    child?.unref?.();
    return { scheduled: true, target };
  }

  if (platform === 'linux') {
    const linuxSteps = [
      safeDelayMs > 0 ? `sleep ${delaySec}` : '',
      'pkill -TERM -f "$VANTAGE_RELAUNCH_TARGET" >/dev/null 2>&1 || pkill -TERM -x antigravity >/dev/null 2>&1 || true',
      'i=0; while [ $i -lt 20 ] && pgrep -f "$VANTAGE_RELAUNCH_TARGET" >/dev/null 2>&1; do sleep 0.25; i=$((i+1)); done',
      'pkill -KILL -f "$VANTAGE_RELAUNCH_TARGET" >/dev/null 2>&1 || true',
      'sleep 0.6',
      'target="$VANTAGE_RELAUNCH_TARGET"; unset VANTAGE_RELAUNCH_TARGET',
      '"$target" --remote-debugging-port=0 >/dev/null 2>&1 &'
    ].filter(Boolean).join('\n');
    const script = `trap '' HUP TERM\n(\n${linuxSteps}\n) </dev/null >/dev/null 2>&1 &`;
    const child = spawnProcess('/bin/sh', ['-c', script], {
      detached: true,
      stdio: 'ignore',
      env: { ...cleanGuiEnv(env), VANTAGE_RELAUNCH_TARGET: target }
    });
    child?.unref?.();
    return { scheduled: true, target };
  }

  const drainAndLaunchScript = [
    safeDelayMs > 0 ? `sleep ${delaySec}` : '',
    'bundle_pids() { /bin/ps -axww -o pid=,comm= | /usr/bin/awk -v self="$$" -v p="$1" \'BEGIN { lp = tolower(p) } { pid=$1; sub(/^ *[0-9]+ +/, ""); if (pid != self && index(tolower($0), lp) == 1) print pid }\'; }',
    'bundle_alive() { /bin/ps -axww -o pid=,comm= | /usr/bin/awk -v self="$$" -v p="$VANTAGE_RELAUNCH_TARGET/Contents/" \'BEGIN { lp = tolower(p) } { pid=$1; sub(/^ *[0-9]+ +/, ""); if (pid != self && index(tolower($0), lp) == 1) found=1 } END { exit !found }\'; }',
    'main_pids=$(bundle_pids "$VANTAGE_RELAUNCH_TARGET/Contents/MacOS/")',
    'if [ -n "$main_pids" ]; then kill -TERM $main_pids >/dev/null 2>&1 || true; fi',
    'i=0; while [ $i -lt 40 ] && bundle_alive; do sleep 0.25; i=$((i+1)); done',
    'pids=$(bundle_pids "$VANTAGE_RELAUNCH_TARGET/Contents/")',
    'if [ -n "$pids" ]; then kill -TERM $pids >/dev/null 2>&1 || true; i=0; while [ $i -lt 8 ] && bundle_alive; do sleep 0.25; i=$((i+1)); done; pids=$(bundle_pids "$VANTAGE_RELAUNCH_TARGET/Contents/"); if [ -n "$pids" ]; then kill -KILL $pids >/dev/null 2>&1 || true; i=0; while [ $i -lt 15 ] && bundle_alive; do sleep 0.2; i=$((i+1)); done; fi; fi',
    'sleep 1.0',
    'target="$VANTAGE_RELAUNCH_TARGET"; unset VANTAGE_RELAUNCH_TARGET',
    '/usr/bin/open -a "$target" --args --remote-debugging-port=0 >/dev/null 2>&1'
  ].filter(Boolean).join('\n');

  const script = `trap '' HUP TERM\n(\n${drainAndLaunchScript}\n) </dev/null >/dev/null 2>&1 &`;
  const child = spawnProcess('/bin/sh', ['-c', script], {
    detached: true,
    stdio: 'ignore',
    env: { ...cleanGuiEnv(env), VANTAGE_RELAUNCH_TARGET: target }
  });
  child?.unref?.();
  return { scheduled: true, target };
}

export function maybeAutoRelaunchMac({
  dataDir,
  home = homedir(),
  platform = process.platform,
  env = process.env,
  execPath = process.execPath,
  enabled = true,
  macAutoRelaunch = true,
  now = Date.now(),
  relaunch = scheduleRelaunchWithDebugPort,
  spawnProcess = spawn,
  targetOverride = ''
} = {}) {
  const decision = shouldAutoRelaunchMac({ dataDir, platform, env, enabled, macAutoRelaunch, now });
  if (!decision.relaunch) return { relaunched: false, reason: decision.reason };
  const target = targetOverride || resolveAntigravityExecutable({ platform, env, home, execPath });
  if (!target) return { relaunched: false, reason: 'executable-not-found' };

  if (dataDir) {
    const stateFile = join(dataDir, 'relaunch-state.json');
    const prev = readJsonSafe(stateFile, {});
    writeJsonSafe(stateFile, {
      ...prev,
      lastAutoRelaunchAt: now,
      lastAutoRelaunchLsAddress: env.ANTIGRAVITY_LS_ADDRESS,
      consecutiveAutoRelaunches: (prev.consecutiveAutoRelaunches || 0) + 1
    });
  }

  try {
    const res = relaunch({ dataDir, home, platform, env, execPath, now, spawnProcess, targetOverride: target });
    return {
      relaunched: Boolean(res?.scheduled),
      target,
      reason: res?.scheduled ? 'scheduled' : (res?.reason || 'launch-failed')
    };
  } catch (error) {
    return { relaunched: false, reason: 'launch-failed', error: error.message };
  }
}
