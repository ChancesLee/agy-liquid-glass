export type SegmentKind =
  | 'equal'
  | 'left-change'
  | 'right-change'
  | 'both-same'
  | 'conflict';

export interface MergeSegment {
  id: number;
  kind: SegmentKind;
  baseLines: string[];
  leftLines: string[];
  rightLines: string[];
  /** 0-based line range [start, end) in left doc */
  leftStart: number;
  leftEnd: number;
  /** 0-based line range [start, end) in right doc */
  rightStart: number;
  rightEnd: number;
  /** 0-based line range [start, end) in initial center doc */
  centerStart: number;
  centerEnd: number;
}

export interface ThreeWayResult {
  segments: MergeSegment[];
  leftText: string;
  rightText: string;
  initialCenterText: string;
  conflictCount: number;
  hasBase: boolean;
}

interface DiffEdit {
  baseStart: number;
  baseEnd: number;
  targetLines: string[];
}

export function splitLines(text: string): string[] {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  // Treat a single trailing newline as line terminator rather than an extra blank line
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

function linesEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Compute line-level diff edits from `a` to `b` using Myers O((N+M)D) with
 * common prefix/suffix trimming and a safe fallback for very large diverging files.
 */
function diffLinesToEdits(a: string[], b: string[]): DiffEdit[] {
  const nTotal = a.length;
  const mTotal = b.length;

  let prefix = 0;
  while (prefix < nTotal && prefix < mTotal && a[prefix] === b[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < nTotal - prefix &&
    suffix < mTotal - prefix &&
    a[nTotal - 1 - suffix] === b[mTotal - 1 - suffix]
  ) {
    suffix++;
  }

  const aMid = a.slice(prefix, nTotal - suffix);
  const bMid = b.slice(prefix, mTotal - suffix);
  const n = aMid.length;
  const m = bMid.length;

  if (n === 0 && m === 0) return [];
  if (n === 0 || m === 0) {
    return [{ baseStart: prefix, baseEnd: prefix + n, targetLines: bMid }];
  }

  const maxD = Math.min(n + m, 1800);
  // If matrix/search bound is likely huge, fall back to a single hunk edit
  if (n + m > 20000) {
    return [{ baseStart: prefix, baseEnd: prefix + n, targetLines: bMid }];
  }

  const offset = maxD;
  const v = new Int32Array(2 * maxD + 1);
  v.fill(-1);
  const trace: Int32Array[] = [];
  let foundD = -1;

  for (let d = 0; d <= maxD; d++) {
    const snap = new Int32Array(2 * d + 1);
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
        x = v[offset + k + 1];
      } else {
        x = v[offset + k - 1] + 1;
      }
      if (x < 0) x = 0;
      let y = x - k;
      while (x < n && y < m && aMid[x] === bMid[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      snap[k + d] = x;
      if (x >= n && y >= m) {
        foundD = d;
        break;
      }
    }
    trace.push(snap);
    if (foundD >= 0) break;
  }

  if (foundD < 0) {
    return [{ baseStart: prefix, baseEnd: prefix + n, targetLines: bMid }];
  }

  // Backtrack to collect matching line pairs (ai, bi)
  const matches: Array<[number, number]> = [];
  let x = n;
  let y = m;
  for (let d = foundD; d > 0; d--) {
    const k = x - y;
    const prevSnap = trace[d - 1];
    const getPrevX = (pk: number): number => {
      if (pk < -(d - 1) || pk > d - 1) return -1;
      return prevSnap[pk + (d - 1)];
    };
    let prevK: number;
    if (k === -d || (k !== d && getPrevX(k - 1) < getPrevX(k + 1))) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = getPrevX(prevK);
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      x--;
      y--;
      matches.push([x, y]);
    }
    if (x > prevX) {
      x--;
    } else if (y > prevY) {
      y--;
    }
  }
  while (x > 0 && y > 0 && aMid[x - 1] === bMid[y - 1]) {
    x--;
    y--;
    matches.push([x, y]);
  }
  matches.reverse();

  const edits: DiffEdit[] = [];
  let aPos = 0;
  let bPos = 0;
  for (const [am, bm] of matches) {
    if (am > aPos || bm > bPos) {
      edits.push({
        baseStart: prefix + aPos,
        baseEnd: prefix + am,
        targetLines: bMid.slice(bPos, bm)
      });
    }
    aPos = am + 1;
    bPos = bm + 1;
  }
  if (aPos < n || bPos < m) {
    edits.push({
      baseStart: prefix + aPos,
      baseEnd: prefix + n,
      targetLines: bMid.slice(bPos, m)
    });
  }
  return edits;
}

function applyEditsSlice(
  baseLines: string[],
  edits: DiffEdit[],
  winStart: number,
  winEnd: number
): string[] {
  const out: string[] = [];
  let pos = winStart;
  for (const e of edits) {
    if (e.baseEnd < winStart) continue;
    if (e.baseStart > winEnd) break;
    if (e.baseStart > pos) {
      out.push(...baseLines.slice(pos, e.baseStart));
    }
    out.push(...e.targetLines);
    pos = e.baseEnd;
  }
  if (pos < winEnd) {
    out.push(...baseLines.slice(pos, winEnd));
  }
  return out;
}

function computeTwoWay(leftLines: string[], rightLines: string[]): ThreeWayResult {
  const edits = diffLinesToEdits(leftLines, rightLines);
  const segments: MergeSegment[] = [];
  let leftPos = 0;
  let rightPos = 0;
  let centerPos = 0;
  let nextId = 1;
  let conflictCount = 0;

  for (const e of edits) {
    if (e.baseStart > leftPos) {
      const eq = leftLines.slice(leftPos, e.baseStart);
      segments.push({
        id: nextId++,
        kind: 'equal',
        baseLines: [],
        leftLines: eq,
        rightLines: eq.slice(),
        leftStart: leftPos,
        leftEnd: leftPos + eq.length,
        rightStart: rightPos,
        rightEnd: rightPos + eq.length,
        centerStart: centerPos,
        centerEnd: centerPos + eq.length
      });
      leftPos += eq.length;
      rightPos += eq.length;
      centerPos += eq.length;
    }

    const lChunk = leftLines.slice(e.baseStart, e.baseEnd);
    const rChunk = e.targetLines;
    // Start unresolved conflict with left lines? Empty/base placeholder avoids accidental leftover
    // code while still making the conflict clearly visible via inline action bar.
    const cChunk: string[] = [];
    conflictCount++;
    segments.push({
      id: nextId++,
      kind: 'conflict',
      baseLines: [],
      leftLines: lChunk,
      rightLines: rChunk,
      leftStart: leftPos,
      leftEnd: leftPos + lChunk.length,
      rightStart: rightPos,
      rightEnd: rightPos + rChunk.length,
      centerStart: centerPos,
      centerEnd: centerPos + cChunk.length
    });
    leftPos += lChunk.length;
    rightPos += rChunk.length;
    centerPos += cChunk.length;
  }

  if (leftPos < leftLines.length) {
    const eq = leftLines.slice(leftPos);
    segments.push({
      id: nextId++,
      kind: 'equal',
      baseLines: [],
      leftLines: eq,
      rightLines: eq.slice(),
      leftStart: leftPos,
      leftEnd: leftPos + eq.length,
      rightStart: rightPos,
      rightEnd: rightPos + eq.length,
      centerStart: centerPos,
      centerEnd: centerPos + eq.length
    });
  }

  const centerLines: string[] = [];
  for (const s of segments) {
    if (s.kind === 'equal') centerLines.push(...s.leftLines);
  }

  return {
    segments,
    leftText: leftLines.join('\n'),
    rightText: rightLines.join('\n'),
    initialCenterText: centerLines.join('\n'),
    conflictCount,
    hasBase: false
  };
}

export function computeThreeWay(
  base: string | null,
  left: string,
  right: string
): ThreeWayResult {
  const leftLines = splitLines(left);
  const rightLines = splitLines(right);

  if (base === null) {
    return computeTwoWay(leftLines, rightLines);
  }

  const baseLines = splitLines(base);
  const leftEdits = diffLinesToEdits(baseLines, leftLines);
  const rightEdits = diffLinesToEdits(baseLines, rightLines);

  interface EditCluster {
    start: number;
    end: number;
    left: DiffEdit[];
    right: DiffEdit[];
  }

  const all: Array<{ side: 'left' | 'right'; edit: DiffEdit }> = [
    ...leftEdits.map(edit => ({ side: 'left' as const, edit })),
    ...rightEdits.map(edit => ({ side: 'right' as const, edit }))
  ].sort((x, y) => {
    if (x.edit.baseStart !== y.edit.baseStart) return x.edit.baseStart - y.edit.baseStart;
    if (x.edit.baseEnd !== y.edit.baseEnd) return x.edit.baseEnd - y.edit.baseEnd;
    return x.side === 'left' ? -1 : 1;
  });

  const clusters: EditCluster[] = [];
  for (const item of all) {
    const prev = clusters[clusters.length - 1];
    const touches =
      prev &&
      (item.edit.baseStart < prev.end ||
        (item.edit.baseStart === prev.end &&
          (item.edit.baseStart === item.edit.baseEnd || prev.start === prev.end)));
    if (prev && touches) {
      prev.end = Math.max(prev.end, item.edit.baseEnd);
      if (item.side === 'left') prev.left.push(item.edit);
      else prev.right.push(item.edit);
    } else {
      clusters.push({
        start: item.edit.baseStart,
        end: item.edit.baseEnd,
        left: item.side === 'left' ? [item.edit] : [],
        right: item.side === 'right' ? [item.edit] : []
      });
    }
  }

  const segments: MergeSegment[] = [];
  const centerLines: string[] = [];
  let basePos = 0;
  let leftPos = 0;
  let rightPos = 0;
  let centerPos = 0;
  let nextId = 1;
  let conflictCount = 0;

  const pushEqual = (until: number) => {
    if (until <= basePos) return;
    const eq = baseLines.slice(basePos, until);
    segments.push({
      id: nextId++,
      kind: 'equal',
      baseLines: eq,
      leftLines: eq.slice(),
      rightLines: eq.slice(),
      leftStart: leftPos,
      leftEnd: leftPos + eq.length,
      rightStart: rightPos,
      rightEnd: rightPos + eq.length,
      centerStart: centerPos,
      centerEnd: centerPos + eq.length
    });
    centerLines.push(...eq);
    basePos = until;
    leftPos += eq.length;
    rightPos += eq.length;
    centerPos += eq.length;
  };

  for (const cluster of clusters) {
    pushEqual(cluster.start);

    const bChunk = baseLines.slice(cluster.start, cluster.end);
    const lChunk = cluster.left.length > 0
      ? applyEditsSlice(baseLines, cluster.left, cluster.start, cluster.end)
      : bChunk.slice();
    const rChunk = cluster.right.length > 0
      ? applyEditsSlice(baseLines, cluster.right, cluster.start, cluster.end)
      : bChunk.slice();

    let kind: SegmentKind;
    let cChunk: string[];
    if (cluster.left.length > 0 && cluster.right.length === 0) {
      kind = 'left-change';
      cChunk = lChunk;
    } else if (cluster.right.length > 0 && cluster.left.length === 0) {
      kind = 'right-change';
      cChunk = rChunk;
    } else if (linesEqual(lChunk, rChunk)) {
      kind = 'both-same';
      cChunk = lChunk;
    } else {
      kind = 'conflict';
      // Populate unresolved conflict with base lines (or empty if pure insertion conflict)
      cChunk = bChunk.slice();
      conflictCount++;
    }

    segments.push({
      id: nextId++,
      kind,
      baseLines: bChunk,
      leftLines: lChunk,
      rightLines: rChunk,
      leftStart: leftPos,
      leftEnd: leftPos + lChunk.length,
      rightStart: rightPos,
      rightEnd: rightPos + rChunk.length,
      centerStart: centerPos,
      centerEnd: centerPos + cChunk.length
    });
    centerLines.push(...cChunk);

    basePos = cluster.end;
    leftPos += lChunk.length;
    rightPos += rChunk.length;
    centerPos += cChunk.length;
  }

  pushEqual(baseLines.length);

  return {
    segments,
    leftText: leftLines.join('\n'),
    rightText: rightLines.join('\n'),
    initialCenterText: centerLines.join('\n'),
    conflictCount,
    hasBase: true
  };
}
