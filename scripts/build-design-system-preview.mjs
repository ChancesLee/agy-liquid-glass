#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = process.cwd();
const STYLES = join(ROOT, 'renderer', 'styles');
const OUT = process.argv[2] || '/Users/leebylee/.gemini/antigravity/brain/1f8763cd-0ea0-4ee6-b134-ced4351a28be/vantage-design-system.html';

const sharedCss = readFileSync(join(STYLES, '00-tokens-shared.css'), 'utf8');
const keyframesCss = readFileSync(join(STYLES, '02-keyframes.css'), 'utf8');
const hostTokensCss = readFileSync(join(STYLES, '01-tokens-host.css'), 'utf8');
const fallbackTokensCss = readFileSync(join(STYLES, '06-tokens-fallback.css'), 'utf8');
const primitivesCss = readFileSync(join(STYLES, '06b-primitives.css'), 'utf8');
const chatCss = readFileSync(join(STYLES, '04-host-composer-chat.css'), 'utf8');
const dashboardCss = readFileSync(join(STYLES, '08-dashboard.css'), 'utf8');
const overlaysCss = readFileSync(join(STYLES, '05-host-overlays.css'), 'utf8');
const layoutCss = readFileSync(join(STYLES, '10-layout-refinement.css'), 'utf8');

function sliceSection(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  if (s < 0) return '';
  const e = endMarker ? src.indexOf(endMarker, s) : src.length;
  return src.slice(s, e > s ? e : src.length);
}

const l1CardsCss = [
  sliceSection(chatCss, 'body[data-agy-theme] .files-changed-header {', 'body[data-agy-theme] .agy-scroll-bottom'),
  sliceSection(chatCss, '[data-testid="agent-response"] pre:has(> .md-code-surface) {', '/* Subtle warm translucent scrollbars */')
].join('\n\n');

const cartoonCss = [
  sliceSection(dashboardCss, '/* 2D Cartoon Theme Heatmap & Bar Palettes', '.aglg-activity-head {'),
  sliceSection(overlaysCss, '/* ==========================================================================\n   2D Cartoon Themes — Unified Host Surface & Control Layer'),
  sliceSection(layoutCss, '/* ==========================================================================\n   2D Cartoon Themes — Unified Widgets, Dashboard & Native Settings Layer')
].join('\n\n');

const html = `<!doctype html>
<html lang="zh-CN" data-aglg-glass="on" data-aglg-color-mode="light" data-aglg-ui-style="default" data-aglg-layout="on">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vantage Design System — 14 态材质与组件样板</title>
<style>
${sharedCss}
${keyframesCss}
${hostTokensCss}
${fallbackTokensCss}
${primitivesCss}

/* Real repo L1 chat stream card rules */
${l1CardsCss}

/* Real repo 2D Cartoon theme rules */
${cartoonCss}

/* Preview chrome only */
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  min-height: 100vh;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--studio-ink-body);
  background: var(--studio-bg-solid, #656360);
  background-image: var(--studio-stage-bg, none);
  background-attachment: fixed;
  transition: background-color 180ms ease;
}
html[data-aglg-ui-style="flat"]:not([data-aglg-color-mode="white"]) body {
  background: var(--background);
  background-image: none;
}
html:not([data-aglg-glass="on"]) body {
  background: var(--studio-bg-solid);
  background-image: none;
}
html[data-aglg-cartoon] body {
  background-color: var(--aglg-c-bg);
  background-image: var(--aglg-c-pattern);
  background-size: var(--aglg-c-pattern-size);
  background-position: var(--aglg-c-pattern-pos);
  background-repeat: repeat;
  background-attachment: fixed;
  font-family: var(--aglg-c-font);
  color: var(--aglg-c-ink);
}
.ds-switch-demo {
  display: inline-flex;
  align-items: center;
  width: 34px;
  height: 20px;
  padding: 2px;
  border-radius: 999px;
  border: 0;
  background: var(--studio-line-strong);
  cursor: pointer;
}
.ds-switch-demo[aria-checked="true"] {
  background: var(--studio-token-decision);
}
.ds-switch-demo .aglg-switch-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  transition: transform 200ms ease;
}
.ds-switch-demo[aria-checked="true"] .aglg-switch-thumb {
  transform: translateX(14px);
}
.ds-quota-demo {
  height: 8px;
  border-radius: 999px;
  background: var(--studio-surface-2);
  overflow: hidden;
}
.ds-quota-demo .aglg-quota-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--studio-token-decision);
}
.ds-hm-demo {
  display: flex;
  align-items: center;
  gap: 5px;
}
.ds-hm-demo .aglg-heatmap-cell {
  width: 18px;
  height: 18px;
  border-radius: 3px;
  background: var(--aglg-hm-0, var(--studio-surface-2));
}
.ds-hm-demo .aglg-heatmap-cell[data-level="1"] { background: var(--aglg-hm-1, var(--aglg-status-ok-bg)); }
.ds-hm-demo .aglg-heatmap-cell[data-level="2"] { background: var(--aglg-hm-2, var(--aglg-status-ok)); opacity: 0.65; }
.ds-hm-demo .aglg-heatmap-cell[data-level="3"] { background: var(--aglg-hm-3, var(--aglg-status-ok)); opacity: 0.85; }
.ds-hm-demo .aglg-heatmap-cell[data-level="4"] { background: var(--aglg-hm-4, var(--aglg-status-ok)); }
.ds-seg {
  display: inline-flex;
  align-items: center;
  padding: 3px;
  gap: 3px;
  border-radius: var(--aglg-r-ctrl, 8px);
  background: var(--studio-surface-2);
}
.ds-seg button {
  height: 26px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--aglg-r-micro, 6px);
  background: transparent;
  color: var(--studio-ink-muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.ds-range-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ds-range-row .aglg-range {
  -webkit-appearance: none;
  appearance: none;
  flex: 1;
  height: 5px;
  border-radius: 999px;
  background: linear-gradient(to right, var(--studio-token-decision) 0%, var(--studio-token-decision) var(--aglg-range-fill, 64%), var(--studio-surface-2) var(--aglg-range-fill, 64%), var(--studio-surface-2) 100%);
  outline: none;
  cursor: pointer;
}
.ds-range-row .aglg-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--studio-accent-bg);
  cursor: pointer;
}
.ds-topbar {
  position: sticky;
  top: 0;
  z-index: 100;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 24px;
  background: var(--aglg-l3-bg);
  backdrop-filter: var(--aglg-l3-blur);
  -webkit-backdrop-filter: var(--aglg-l3-blur);
  border-bottom: 1px solid var(--studio-line-faint);
}
.ds-brand {
  font-weight: 650;
  color: var(--studio-ink);
  margin-right: 10px;
  white-space: nowrap;
}
.ds-switcher { display: flex; flex-wrap: wrap; gap: 6px; }
.ds-switcher button {
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: var(--aglg-ctrl-border);
  background: var(--aglg-ctrl-bg);
  color: var(--studio-ink-body);
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
}
.ds-switcher button:hover { background: var(--aglg-ctrl-hover-bg); color: var(--studio-ink); }
.ds-switcher button.is-active {
  background: var(--studio-accent-bg);
  color: var(--studio-accent-ink);
  border-color: transparent;
}
.ds-page { max-width: 1080px; margin: 0 auto; padding: 28px 24px 72px; display: flex; flex-direction: column; gap: 32px; }
.ds-sec-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 12px; border-bottom: 1px solid var(--studio-line-faint); padding-bottom: 6px; }
.ds-sec-head h2 { margin: 0; font-size: 15px; font-weight: 650; color: var(--studio-ink); }
.ds-sec-head span { font-size: 12px; color: var(--studio-ink-muted); }
.ds-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; }
.ds-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ds-col { display: flex; flex-direction: column; gap: 12px; }
.ds-card-pad { padding: 14px 16px; }
.ds-muted { color: var(--studio-ink-muted); font-size: 12px; }
.ds-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
.ds-token-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.ds-token-table th, .ds-token-table td { padding: 6px 10px; border-bottom: 1px solid var(--studio-line-faint); text-align: left; }
.ds-token-table th { color: var(--studio-ink-muted); font-weight: 600; background: var(--aglg-l1-header-bg); }
.ds-swatch { display: inline-block; width: 16px; height: 16px; border-radius: 4px; vertical-align: middle; margin-right: 6px; border: 1px solid var(--studio-line); }
.ds-step-list { list-style: none; margin: 0; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.ds-step-list li { display: flex; align-items: center; gap: 8px; color: var(--studio-ink-body); font-size: 13px; }
.ds-dot { width: 14px; height: 14px; border-radius: 999px; border: 1px dashed var(--studio-ink-muted); display: inline-flex; align-items: center; justify-content: center; font-size: 9px; flex-shrink: 0; }
.ds-dot.done { border-style: solid; border-color: var(--aglg-status-ok); color: var(--aglg-status-ok); }
.ds-dot.run { border-style: solid; border-color: var(--studio-ink); }
.ds-qa-q { font-weight: 600; color: var(--studio-ink); font-size: 12.5px; margin-bottom: 2px; }
.ds-qa-a { color: var(--studio-ink-body); font-size: 12.5px; }
.ds-file-row { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; border-radius: 8px; font-size: 12px; }
.ds-file-row:hover { background: var(--aglg-ctrl-bg); }
.ds-plus { color: var(--aglg-status-ok); }
.ds-minus { color: var(--aglg-status-err); }
.ds-toast-demo { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 14px 0 10px; border-radius: 999px; background: var(--aglg-l3-pill-bg); backdrop-filter: var(--aglg-l3-blur); -webkit-backdrop-filter: var(--aglg-l3-blur); border: var(--aglg-l3-border); box-shadow: var(--aglg-l3-pill-shadow); color: var(--studio-ink); font-size: 12.5px; font-weight: 500; }
.ds-toast-demo.is-err { color: var(--aglg-status-err); }
.ds-modal-stage { padding: 28px; border-radius: 16px; background: var(--aglg-l4-backdrop); display: flex; align-items: center; justify-content: center; }
.ds-modal-mock { width: min(560px, 100%); overflow: hidden; }
.ds-modal-mock-head, .ds-modal-mock-foot { padding: 10px 14px; background: var(--aglg-l1-header-bg); display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.ds-modal-mock-head { border-bottom: 1px solid var(--studio-line-faint); }
.ds-modal-mock-foot { border-top: 1px solid var(--studio-line-faint); }
.ds-modal-mock-body { padding: 16px; }
</style>
</head>
<body data-agy-theme="default" class="theme-light">
  <header class="ds-topbar">
    <div class="ds-brand">Vantage Design System</div>
    <div class="ds-switcher" id="switcher"></div>
  </header>

  <main class="ds-page">
    <section>
      <div class="ds-sec-head">
        <h2>1. L1 聊天流内容面（沉底、无外投影、统一圆角）</h2>
        <span>--aglg-l1-* · 代码块 / 表格 / 步骤卡 / 问答卡 / 文件变更卡 / Artifact 卡</span>
      </div>
      <div class="ds-col" data-testid="agent-response">
        <div data-testid="step-plan">
          <ul class="ds-step-list">
            <li data-testid="step-plan-item" data-status="done"><span class="ds-dot done">✓</span><span class="ds-muted">建立 5 级材质 Token 与公共基类</span></li>
            <li data-testid="step-plan-item" data-status="in_progress"><span class="ds-dot run"></span><span>收敛 14 个样式文件与 Flat/Fallback 分支</span></li>
            <li data-testid="step-plan-item" data-status="pending"><span class="ds-dot"></span><span>运行体检脚本并核查实测样式</span></li>
          </ul>
        </div>

        <div class="rounded-xl border">
          <div class="border-b" style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--studio-ink-muted);border-bottom:1px solid var(--studio-line-faint);">
            <span>?</span><span>2 个问题</span>
          </div>
          <div data-testid="ask-question-entry-readonly" style="border-bottom:1px solid var(--studio-line-faint);">
            <div class="ds-qa-q">这次体系化重构你希望按什么节奏推进？</div>
            <div class="ds-qa-a">直接全量重构：连续推进 Phase 1 → 2 → 3</div>
          </div>
          <div data-testid="ask-question-entry-readonly">
            <div class="ds-qa-q">是否配套生成一个全主题设计体系预览页？</div>
            <div class="ds-qa-a">(Recommended) 需要，支持一键切换全部运行态</div>
          </div>
        </div>

        <div data-testid="changed-files-card">
          <div data-testid="changed-files-card-header" class="files-changed-header cursor-pointer" style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px 8px 14px;">
            <span><strong>14 个文件已更改</strong> <span class="ds-plus">+261</span> <span class="ds-minus">-575</span> ›</span>
            <button type="button" style="height:24px;padding:0 10px;border-radius:6px;cursor:pointer;">审查</button>
          </div>
        </div>

        <div data-testid="changed-files-card">
          <div data-testid="changed-files-card-header" class="files-changed-header rounded-t-xl cursor-pointer" style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px 8px 14px;">
            <span><strong>已展开 · 3 个核心文件</strong> <span class="ds-plus">+388</span> <span class="ds-minus">-512</span> ⌄</span>
            <button type="button" style="height:24px;padding:0 10px;border-radius:6px;cursor:pointer;">审查</button>
          </div>
          <div class="border-card-border" style="padding:6px;">
            <div class="ds-file-row"><span class="ds-mono">renderer/styles/01-tokens-host.css</span><span><span class="ds-plus">+278</span> <span class="ds-minus">-0</span></span></div>
            <div class="ds-file-row"><span class="ds-mono">renderer/styles/04-host-composer-chat.css</span><span><span class="ds-plus">+30</span> <span class="ds-minus">-158</span></span></div>
            <div class="ds-file-row"><span class="ds-mono">renderer/styles/11-file-office-viewer.css</span><span><span class="ds-plus">+37</span> <span class="ds-minus">-230</span></span></div>
          </div>
        </div>

        <div class="ds-grid-2">
          <div class="md-code-surface">
            <div class="border-b" style="display:flex;justify-content:space-between;align-items:center;"><span class="font-sans">css</span><span class="ds-muted">复制</span></div>
            <pre style="margin:0;padding:12px 14px;overflow:auto;font-size:12px;color:var(--studio-ink-body);"><code>.my-card {
  background: var(--aglg-l1-bg);
  border: var(--aglg-l1-border);
  box-shadow: var(--aglg-l1-shadow);
}</code></pre>
          </div>
          <div>
            <table>
              <thead><tr><th>层级</th><th>用途</th><th>代表元素</th></tr></thead>
              <tbody>
                <tr><td>L1</td><td>内容面</td><td>代码块、步骤卡、变更卡</td></tr>
                <tr><td>L2</td><td>面板卡</td><td>Dashboard 卡、设置卡</td></tr>
                <tr><td>L3</td><td>浮层</td><td>Popover、菜单、Toast</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div data-testid="artifact-card" style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;">
          <div>
            <div style="font-weight:600;color:var(--studio-ink);">vantage-design-system.html</div>
            <div class="ds-muted">悬停查看 L1 微提亮反馈（Artifact 卡片）</div>
          </div>
          <span class="aglg-badge aglg-badge--ok">已就绪</span>
        </div>
      </div>
    </section>

    <section>
      <div class="ds-sec-head">
        <h2>2. L2 面板卡片与公共基类（06b-primitives.css）</h2>
        <span>.aglg-surface-l2 · .aglg-btn* · .aglg-badge* · .aglg-input · .aglg-menu-item</span>
      </div>
      <div class="ds-grid-2">
        <div class="aglg-surface-l2 ds-card-pad ds-col">
          <div style="font-weight:600;color:var(--studio-ink);">按钮与输入基类</div>
          <div class="ds-row">
            <button class="aglg-btn aglg-btn--primary">主操作</button>
            <button class="aglg-btn">默认按钮</button>
            <button class="aglg-btn aglg-btn--subtle">次级微底</button>
            <button class="aglg-btn aglg-btn--ghost">幽灵按钮</button>
            <button class="aglg-btn aglg-btn--danger">危险操作</button>
            <button class="aglg-btn aglg-btn--sm">小号</button>
          </div>
          <div class="ds-row">
            <input class="aglg-input" style="flex:1;min-width:180px;" placeholder="搜索模型、会话或文件…" />
          </div>
          <div class="ds-row">
            <div class="aglg-theme-segmented ds-seg" role="group" aria-label="分段控件预览">
              <button type="button" class="aglg-theme-seg-btn" aria-pressed="true">软糖</button>
              <button type="button" class="aglg-theme-seg-btn" aria-pressed="false">赛璐璐</button>
              <button type="button" class="aglg-theme-seg-btn" aria-pressed="false">贴纸</button>
            </div>
          </div>
          <div class="ds-range-row">
            <span class="ds-muted" style="min-width:28px;">弹性</span>
            <input id="ds-demo-range" class="aglg-range" type="range" min="0" max="100" value="66" style="--aglg-range-fill:66%;" />
            <span id="ds-demo-range-val" class="ds-mono" style="min-width:34px;text-align:right;">1.32</span>
          </div>
          <div class="ds-row" style="gap:14px;">
            <button type="button" class="aglg-switch ds-switch-demo" role="switch" aria-checked="true" aria-label="开关预览"><span class="aglg-switch-thumb"></span></button>
            <div class="aglg-quota-track ds-quota-demo" style="flex:1;min-width:120px;"><div class="aglg-quota-fill" style="width:68%;"></div></div>
            <div class="aglg-activity-card ds-hm-demo" aria-label="热力图色阶预览">
              <span class="aglg-heatmap-cell" data-level="0"></span>
              <span class="aglg-heatmap-cell" data-level="1"></span>
              <span class="aglg-heatmap-cell" data-level="2"></span>
              <span class="aglg-heatmap-cell" data-level="3"></span>
              <span class="aglg-heatmap-cell" data-level="4"></span>
            </div>
          </div>
        </div>
        <div class="aglg-surface-l2 ds-card-pad ds-col">
          <div style="font-weight:600;color:var(--studio-ink);">状态徽章与菜单项</div>
          <div class="ds-row">
            <span class="aglg-badge">默认</span>
            <span class="aglg-badge aglg-badge--ok">已完成</span>
            <span class="aglg-badge aglg-badge--warn">待处理</span>
            <span class="aglg-badge aglg-badge--err">冲突</span>
            <span class="aglg-badge aglg-badge--info">有更新</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:2px;">
            <button class="aglg-menu-item">常规菜单项</button>
            <button class="aglg-menu-item" aria-selected="true">高亮选中菜单项</button>
          </div>
        </div>
      </div>
    </section>

    <section>
      <div class="ds-sec-head">
        <h2>3. L3 悬浮玻璃层与 L4 模态大窗</h2>
        <span>--aglg-l3-* · --aglg-l4-* · Toast / Popover / Modal</span>
      </div>
      <div class="ds-grid-2">
        <div class="aglg-surface-l3 ds-card-pad ds-col">
          <div style="font-weight:600;color:var(--studio-ink);">L3 悬浮弹层（Popover / Menu）</div>
          <div class="ds-muted">统一使用 --aglg-l3-bg / blur / border / shadow</div>
          <div class="ds-row">
            <span class="ds-toast-demo">● 已同步 23 个实时模型</span>
            <span class="ds-toast-demo is-err">● 合并存在 2 处冲突</span>
          </div>
        </div>
        <div class="ds-modal-stage">
          <div class="aglg-surface-l4 ds-modal-mock">
            <div class="ds-modal-mock-head">
              <strong style="color:var(--studio-ink);font-size:13px;">L4 模态大窗</strong>
              <span class="aglg-badge aglg-badge--warn">Rebase</span>
            </div>
            <div class="ds-modal-mock-body ds-muted">设置大窗、Dashboard、3 栏冲突解决器与独立预览抽屉均共享这套材质。</div>
            <div class="ds-modal-mock-foot">
              <button class="aglg-btn aglg-btn--danger aglg-btn--sm">放弃</button>
              <button class="aglg-btn aglg-btn--primary aglg-btn--sm">完成并推送</button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section>
      <div class="ds-sec-head">
        <h2>4. 当前运行态实时 Token 数值</h2>
        <span id="state-label"></span>
      </div>
      <div class="aglg-surface-l1" style="overflow:hidden;">
        <table class="ds-token-table">
          <thead><tr><th>Token</th><th>当前实时值</th></tr></thead>
          <tbody id="token-rows"></tbody>
        </table>
      </div>
    </section>
  </main>

<script>
const STATES = [
  { id: 'warm', label: 'Warm Stone 暖石', attrs: { glass: 'on', mode: 'light', tone: '', style: '', ui: 'default' }, bodyClass: 'theme-light' },
  { id: 'dark', label: 'Dark 石墨', attrs: { glass: 'on', mode: 'dark', tone: '', style: '', ui: 'default' }, bodyClass: 'theme-dark dark' },
  { id: 'onyx', label: 'Warm Onyx 黑金', attrs: { glass: 'on', mode: 'dark', tone: 'onyx', style: '', ui: 'default' }, bodyClass: 'theme-dark dark' },
  { id: 'white', label: 'Pure White 纯白', attrs: { glass: 'on', mode: 'white', tone: '', style: '', ui: 'default' }, bodyClass: 'theme-light' },
  { id: 'refract', label: 'White Refract 折射', attrs: { glass: 'on', mode: 'white', tone: '', style: 'refract', ui: 'default' }, bodyClass: 'theme-light' },
  { id: 'flat-warm', label: 'Flat 暖石', attrs: { glass: 'on', mode: 'light', tone: '', style: '', ui: 'flat' }, bodyClass: 'theme-light' },
  { id: 'flat-dark', label: 'Flat 深色', attrs: { glass: 'on', mode: 'dark', tone: '', style: '', ui: 'flat' }, bodyClass: 'theme-dark dark' },
  { id: 'flat-onyx', label: 'Flat 黑金', attrs: { glass: 'on', mode: 'dark', tone: 'onyx', style: '', ui: 'flat', cartoon: '' }, bodyClass: 'theme-dark dark' },
  { id: 'toy', label: '软糖多邻国', attrs: { glass: 'on', mode: 'white', tone: '', style: '', ui: 'cartoon', cartoon: 'toy' }, bodyClass: 'theme-light' },
  { id: 'sticker', label: '奶油贴纸', attrs: { glass: 'on', mode: 'white', tone: '', style: '', ui: 'cartoon', cartoon: 'sticker' }, bodyClass: 'theme-light' },
  { id: 'cel', label: '赛璐璐漫绘', attrs: { glass: 'on', mode: 'white', tone: '', style: '', ui: 'cartoon', cartoon: 'cel' }, bodyClass: 'theme-light' },
  { id: 'clay', label: '软陶棉花糖', attrs: { glass: 'on', mode: 'white', tone: '', style: '', ui: 'cartoon', cartoon: 'clay' }, bodyClass: 'theme-light' },
  { id: 'cozy-dark', label: '暗夜独立游戏', attrs: { glass: 'on', mode: 'dark', tone: '', style: '', ui: 'cartoon', cartoon: 'cozy-dark' }, bodyClass: 'theme-dark dark' },
  { id: 'fb-light', label: 'Fallback 浅', attrs: { glass: 'off', mode: 'light', tone: '', style: '', ui: 'default', cartoon: '' }, bodyClass: 'theme-light' },
  { id: 'fb-dark', label: 'Fallback 深', attrs: { glass: 'off', mode: 'dark', tone: '', style: '', ui: 'default' }, bodyClass: 'theme-dark dark' },
  { id: 'fb-onyx', label: 'Fallback 黑金', attrs: { glass: 'off', mode: 'dark', tone: 'onyx', style: '', ui: 'default' }, bodyClass: 'theme-dark dark' }
];
const INSPECT_TOKENS = [
  '--aglg-l1-bg', '--aglg-l1-header-bg', '--aglg-l1-border', '--aglg-l1-shadow', '--aglg-l1-btn-bg',
  '--aglg-l2-bg', '--aglg-l2-border', '--aglg-ctrl-bg', '--aglg-ctrl-hover-bg',
  '--aglg-l3-bg', '--aglg-l3-pill-bg', '--aglg-l3-border',
  '--aglg-l4-bg', '--aglg-l4-border', '--aglg-l4-backdrop',
  '--aglg-status-ok', '--aglg-status-warn', '--aglg-status-err', '--aglg-status-info'
];

const switcher = document.getElementById('switcher');
const stateLabel = document.getElementById('state-label');
const tokenRows = document.getElementById('token-rows');
const sampleEl = document.querySelector('.aglg-surface-l1');

function setAttr(el, name, val) {
  if (val) el.setAttribute(name, val);
  else el.removeAttribute(name);
}

function applyState(st) {
  const html = document.documentElement;
  setAttr(html, 'data-aglg-glass', st.attrs.glass);
  setAttr(html, 'data-aglg-color-mode', st.attrs.mode);
  setAttr(html, 'data-aglg-dark-tone', st.attrs.tone);
  setAttr(html, 'data-aglg-glass-style', st.attrs.style);
  setAttr(html, 'data-aglg-ui-style', st.attrs.ui);
  setAttr(html, 'data-aglg-cartoon', st.attrs.cartoon);
  html.classList.toggle('dark', st.attrs.mode === 'dark');
  document.body.className = st.bodyClass;
  stateLabel.textContent = st.label;
  for (const btn of switcher.querySelectorAll('button')) {
    btn.classList.toggle('is-active', btn.dataset.id === st.id);
  }
  requestAnimationFrame(() => {
    const cs = getComputedStyle(sampleEl);
    tokenRows.innerHTML = INSPECT_TOKENS.map(tok => {
      const val = cs.getPropertyValue(tok).trim() || '(unset)';
      const isColor = /^(rgb|#|color-mix)/.test(val);
      const swatch = isColor ? '<span class="ds-swatch" style="background:' + val.replace(/"/g, '&quot;') + ';"></span>' : '';
      return '<tr><td class="ds-mono">' + tok + '</td><td class="ds-mono">' + swatch + val.replace(/</g, '&lt;') + '</td></tr>';
    }).join('');
  });
}

for (const st of STATES) {
  const b = document.createElement('button');
  b.textContent = st.label;
  b.dataset.id = st.id;
  b.onclick = () => applyState(st);
  switcher.appendChild(b);
}
applyState(STATES[0]);
const dsRange = document.getElementById('ds-demo-range');
const dsRangeVal = document.getElementById('ds-demo-range-val');
if (dsRange && dsRangeVal) {
  dsRange.addEventListener('input', () => {
    const v = Number(dsRange.value);
    dsRange.style.setProperty('--aglg-range-fill', v + '%');
    dsRangeVal.textContent = (v / 50).toFixed(2);
  });
}
for (const btn of document.querySelectorAll('.ds-seg button')) {
  btn.addEventListener('click', () => {
    for (const sibling of btn.parentElement.querySelectorAll('button')) {
      sibling.setAttribute('aria-pressed', sibling === btn ? 'true' : 'false');
    }
  });
}
for (const sw of document.querySelectorAll('.ds-switch-demo')) {
  sw.addEventListener('click', () => {
    sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
  });
}
</script>
</body>
</html>
`;

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, html, 'utf8');
console.log('Generated design system preview:', OUT, `(${html.length} bytes)`);
