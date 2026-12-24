#!/usr/bin/env node
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createAssetLoader } from '../lib/assets.mjs';

const ROOT = process.cwd();
const STYLES_DIR = join(ROOT, 'renderer', 'styles');

const REQUIRED_TOKENS = [
  '--aglg-l1-bg',
  '--aglg-l1-header-bg',
  '--aglg-l1-hover-bg',
  '--aglg-l1-border',
  '--aglg-l1-shadow',
  '--aglg-l1-btn-bg',
  '--aglg-l1-btn-hover-bg',
  '--aglg-l1-btn-border',
  '--aglg-l1-btn-shadow',
  '--aglg-l2-bg',
  '--aglg-l2-border',
  '--aglg-l2-shadow',
  '--aglg-ctrl-bg',
  '--aglg-ctrl-hover-bg',
  '--aglg-ctrl-active-bg',
  '--aglg-ctrl-border',
  '--aglg-l3-bg',
  '--aglg-l3-blur',
  '--aglg-l3-border',
  '--aglg-l3-shadow',
  '--aglg-l3-pill-bg',
  '--aglg-l3-pill-shadow',
  '--aglg-l4-bg',
  '--aglg-l4-blur',
  '--aglg-l4-border',
  '--aglg-l4-shadow',
  '--aglg-l4-backdrop',
  '--aglg-status-ok',
  '--aglg-status-warn',
  '--aglg-status-err',
  '--aglg-status-info',
  '--aglg-status-ok-bg',
  '--aglg-status-warn-bg',
  '--aglg-status-err-bg',
  '--aglg-status-info-bg'
];

const IGNORED_VAR_PREFIXES = [
  '--aglg-merge-',
  '--aglg-cm-',
  '--aglg-orb-',
  '--aglg-caret-',
  '--aglg-stream-',
  '--aglg-hm-',
  '--aglg-gallery-',
  '--aglg-toast-'
];

const IGNORED_VARS = new Set([
  '--aglg-mx',
  '--aglg-my',
  '--aglg-slot-h',
  '--aglg-refract-blur',
  '--aglg-glass-scale',
  '--aglg-branch-shift',
  '--aglg-tray-shift',
  '--aglg-pill-shift',
  '--aglg-thumb-x',
  '--aglg-thumb-w',
  '--aglg-seg-x',
  '--aglg-seg-w',
  '--aglg-tab-x',
  '--aglg-tab-w',
  '--aglg-slider-pct',
  '--aglg-prog',
  '--aglg-progress',
  '--aglg-delay',
  '--aglg-i',
  '--aglg-col',
  '--aglg-row',
  // Confirmed runtime JS-driven variables
  '--aglg-push-dist',
  '--aglg-clip-start',
  '--aglg-clip-end',
  '--aglg-push-start',
  '--aglg-push-end',
  '--aglg-branch-merged-top',
  '--aglg-branch-merged-right',
  '--aglg-branch-merged-clearance',
  '--aglg-update-pct',
  '--aglg-stagger-i',
  '--aglg-range-fill',
  '--aglg-timeline-gap'
]);

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseTopLevelBlocks(css) {
  const clean = stripComments(css);
  const blocks = [];
  let i = 0;
  while (i < clean.length) {
    const open = clean.indexOf('{', i);
    if (open < 0) break;
    const selector = clean.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < clean.length && depth > 0) {
      if (clean[j] === '{') depth++;
      else if (clean[j] === '}') depth--;
      j++;
    }
    const body = clean.slice(open + 1, j - 1);
    blocks.push({ selector, body });
    i = j;
  }
  return blocks;
}

function extractDefinedVars(text) {
  const set = new Set();
  for (const m of text.matchAll(/(--(?:aglg|studio)-[a-z0-9-]+)\s*:/g)) {
    set.add(m[1]);
  }
  return set;
}

function countBracesDiff(css) {
  const clean = stripComments(css);
  let diff = 0;
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === '{') diff++;
    else if (clean[i] === '}') diff--;
  }
  return diff;
}

let failed = false;

// 1. Validate 9 token blocks (6 in 01-tokens-host.css + 3 in 06-tokens-fallback.css)
const hostTokensCss = readFileSync(join(STYLES_DIR, '01-tokens-host.css'), 'utf8');
const fallbackTokensCss = readFileSync(join(STYLES_DIR, '06-tokens-fallback.css'), 'utf8');
const hostBlocks = parseTopLevelBlocks(hostTokensCss);
const fallbackBlocks = parseTopLevelBlocks(fallbackTokensCss);

const tokenChecks = [
  { name: 'Host: Warm Stone', blocks: hostBlocks, match: s => s.includes('body.theme-light') && !s.includes('data-aglg-') },
  { name: 'Host: Dark', blocks: hostBlocks, match: s => s.includes('data-aglg-color-mode="dark"') && !s.includes('onyx') && !s.includes('flat') },
  { name: 'Host: Warm Onyx', blocks: hostBlocks, match: s => s.includes('data-aglg-dark-tone="onyx"') },
  { name: 'Host: Pure White', blocks: hostBlocks, match: s => s.includes('data-aglg-color-mode="white"') && !s.includes('refract') },
  { name: 'Host: White Refract', blocks: hostBlocks, match: s => s.includes('data-aglg-glass-style="refract"') },
  { name: 'Host: Flat', blocks: hostBlocks, match: s => s.includes('data-aglg-ui-style="flat"') },
  { name: 'Host: Cartoon Toy', blocks: hostBlocks, match: s => s.includes('data-aglg-cartoon="toy"') },
  { name: 'Host: Cartoon Sticker', blocks: hostBlocks, match: s => s.includes('data-aglg-cartoon="sticker"') },
  { name: 'Host: Cartoon Cel', blocks: hostBlocks, match: s => s.includes('data-aglg-cartoon="cel"') },
  { name: 'Host: Cartoon Clay', blocks: hostBlocks, match: s => s.includes('data-aglg-cartoon="clay"') },
  { name: 'Host: Cartoon Cozy Dark', blocks: hostBlocks, match: s => s.includes('data-aglg-cartoon="cozy-dark"') },
  { name: 'Fallback: Light', blocks: fallbackBlocks, match: s => !s.includes('data-aglg-color-mode="dark"') && !s.includes('onyx') },
  { name: 'Fallback: Dark', blocks: fallbackBlocks, match: s => s.includes('data-aglg-color-mode="dark"') },
  { name: 'Fallback: Onyx', blocks: fallbackBlocks, match: s => s.includes('data-aglg-dark-tone="onyx"') }
];

console.log('=== 1. Token Contract (14 Theme States) ===');
for (const check of tokenChecks) {
  const blk = check.blocks.find(b => check.match(b.selector));
  if (!blk) {
    console.log(`  FAIL ${check.name}: block not found`);
    failed = true;
    continue;
  }
  const defs = extractDefinedVars(blk.body);
  const missing = REQUIRED_TOKENS.filter(t => !defs.has(t));
  if (missing.length) {
    console.log(`  FAIL ${check.name}: missing ${missing.length} -> ${missing.join(', ')}`);
    failed = true;
  } else {
    console.log(`  OK   ${check.name} (${REQUIRED_TOKENS.length}/${REQUIRED_TOKENS.length})`);
  }
}

// 2. Validate bundle + brace balance + UI syntax
console.log('\n=== 2. Asset Bundle & Syntax ===');
const assets = createAssetLoader(ROOT)();
const hostBraceDiff = countBracesDiff(assets.hostCss);
const cssBraceDiff = countBracesDiff(assets.css);
console.log(`  hostCss: ${assets.hostCss.length} bytes, braceDiff: ${hostBraceDiff}`);
console.log(`  css:     ${assets.css.length} bytes, braceDiff: ${cssBraceDiff}`);
if (hostBraceDiff !== 0 || cssBraceDiff !== 0) failed = true;
try {
  new Function(assets.ui);
  console.log(`  ui.js:   ${assets.ui.length} bytes, syntax OK`);
} catch (err) {
  console.log(`  FAIL ui.js syntax error: ${err.message}`);
  failed = true;
}

// 3. Collect all defined vars & check undefined references + per-file stats
const files = readdirSync(STYLES_DIR).filter(f => f.endsWith('.css')).sort();
const allDefined = new Set();
const fileData = [];
for (const f of files) {
  const raw = readFileSync(join(STYLES_DIR, f), 'utf8');
  const clean = stripComments(raw);
  for (const v of extractDefinedVars(clean)) allDefined.add(v);
  const themeOverrides = (raw.match(/data-aglg-color-mode="white"|data-aglg-color-mode="dark"|data-aglg-dark-tone="onyx"|data-aglg-ui-style="flat"|data-aglg-glass-style="refract"/g) || []).length;
  const hardcodedColors = (clean.match(/rgba?\(|#[0-9a-fA-F]{3,8}\b/g) || []).length;
  const braceDiff = countBracesDiff(raw);
  if (braceDiff !== 0) failed = true;
  fileData.push({ f, lines: raw.split('\n').length, themeOverrides, hardcodedColors, braceDiff, clean });
}

const undefinedRefs = [];
for (const item of fileData) {
  const seen = new Set();
  for (const m of item.clean.matchAll(/var\(\s*(--(?:aglg|studio)-[a-z0-9-]+)/g)) {
    const name = m[1];
    if (allDefined.has(name) || IGNORED_VARS.has(name) || IGNORED_VAR_PREFIXES.some(p => name.startsWith(p))) continue;
    if (!seen.has(name)) {
      seen.add(name);
      undefinedRefs.push({ file: item.f, varName: name });
    }
  }
}

console.log('\n=== 3. Undefined Token References ===');
if (undefinedRefs.length === 0) {
  console.log('  OK   0 undefined --aglg-* / --studio-* references');
} else {
  for (const ref of undefinedRefs) {
    console.log(`  WARN ${ref.file}: ${ref.varName}`);
  }
  failed = true;
}

console.log('\n=== 4. Style Metrics Summary ===');
let totalLines = 0;
let totalTheme = 0;
let totalColors = 0;
for (const item of fileData) {
  totalLines += item.lines;
  const isTokenFile = item.f === '01-tokens-host.css' || item.f === '06-tokens-fallback.css';
  if (!isTokenFile) {
    totalTheme += item.themeOverrides;
    totalColors += item.hardcodedColors;
  }
  console.log(`  ${item.f.padEnd(28)} lines:${String(item.lines).padStart(5)}  themeSel:${String(item.themeOverrides).padStart(4)}  colors:${String(item.hardcodedColors).padStart(4)}  brace:${item.braceDiff}`);
}
console.log(`  ${'TOTAL (excl. token files)'.padEnd(28)} lines:${String(totalLines).padStart(5)}  themeSel:${String(totalTheme).padStart(4)}  colors:${String(totalColors).padStart(4)}`);

process.exit(failed ? 1 : 0);
