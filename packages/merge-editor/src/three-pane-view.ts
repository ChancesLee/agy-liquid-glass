import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching } from '@codemirror/language';
import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
import {
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Text
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers
} from '@codemirror/view';
import { languageForFile } from './languages.js';
import { vantageCodeMirrorTheme } from './theme.js';
import { computeThreeWay, type MergeSegment, splitLines } from './three-way.js';

export type HunkChoice =
  | 'unresolved'
  | 'left'
  | 'right'
  | 'both-lr'
  | 'both-rl'
  | 'empty'
  | 'manual';

export interface HunkState {
  id: number;
  index: number; // 1-based conflict index
  from: number;
  to: number;
  baseText: string;
  leftText: string;
  rightText: string;
  choice: HunkChoice;
  sideChanged: boolean;
}

export interface ThreePaneStats {
  totalConflicts: number;
  unresolvedConflicts: number;
  dirty: boolean;
}

export interface ThreePaneOptions {
  filePath: string;
  base: string | null;
  left: string;
  right: string;
  worktree?: string;
  /** When true, load `worktree` directly into center pane with 0 unresolved hunks */
  preferWorktree?: boolean;
  onStatsChange?: (stats: ThreePaneStats) => void;
  onChange?: (content: string, stats: ThreePaneStats) => void;
}

export interface ThreePaneController {
  getContent(): string;
  getStats(): ThreePaneStats;
  jumpConflict(delta: 1 | -1): void;
  applyAllUnresolved(choice: 'left' | 'right' | 'both-lr'): void;
  setSyncScroll(enabled: boolean): void;
  openSearch(): void;
  destroy(): void;
}

const applyHunkEffect = StateEffect.define<{
  id: number;
  choice: HunkChoice;
}>();

const resetHunksEffect = StateEffect.define<HunkState[]>();

const markUserAction = StateEffect.define<boolean>();

function joinLinesText(lines: string[]): string {
  return lines.join('\n');
}

function lineRangeToCharOffsets(
  doc: Text,
  startLine0: number,
  endLine0: number
): { from: number; to: number } {
  const totalLines = doc.lines;
  if (totalLines === 0) return { from: 0, to: 0 };

  if (startLine0 >= endLine0) {
    // Empty insertion point right before startLine0 (or at doc end)
    if (startLine0 >= totalLines) {
      const endPos = doc.length;
      return { from: endPos, to: endPos };
    }
    const line = doc.line(Math.max(1, startLine0 + 1));
    return { from: line.from, to: line.from };
  }

  const fromLine = doc.line(Math.max(1, Math.min(totalLines, startLine0 + 1)));
  const toLine = doc.line(Math.max(1, Math.min(totalLines, endLine0)));
  return { from: fromLine.from, to: toLine.to };
}

function buildChoiceText(hunk: HunkState, choice: Exclude<HunkChoice, 'manual'>): string {
  switch (choice) {
    case 'unresolved':
      return hunk.baseText;
    case 'left':
      return hunk.leftText;
    case 'right':
      return hunk.rightText;
    case 'both-lr':
      if (!hunk.leftText) return hunk.rightText;
      if (!hunk.rightText) return hunk.leftText;
      return `${hunk.leftText}\n${hunk.rightText}`;
    case 'both-rl':
      if (!hunk.rightText) return hunk.leftText;
      if (!hunk.leftText) return hunk.rightText;
      return `${hunk.rightText}\n${hunk.leftText}`;
    case 'empty':
      return '';
  }
}

function choiceLabel(choice: HunkChoice): string {
  switch (choice) {
    case 'left':
      return '已采用左侧';
    case 'right':
      return '已采用右侧';
    case 'both-lr':
      return '已保留两侧 (左→右)';
    case 'both-rl':
      return '已保留两侧 (右→左)';
    case 'empty':
      return '已忽略清空';
    case 'manual':
      return '已手动编辑';
    default:
      return '';
  }
}

class HunkBarWidget extends WidgetType {
  constructor(
    readonly hunkId: number,
    readonly index: number,
    readonly choice: HunkChoice,
    readonly onAction: (id: number, choice: Exclude<HunkChoice, 'manual'>) => void
  ) {
    super();
  }

  override eq(other: HunkBarWidget): boolean {
    return (
      other.hunkId === this.hunkId &&
      other.index === this.index &&
      other.choice === this.choice
    );
  }

  override toDOM(): HTMLElement {
    const bar = document.createElement('div');
    bar.className = `aglg-cm-hunk-bar is-${this.choice === 'unresolved' ? 'unresolved' : 'resolved'}`;

    const badge = document.createElement('span');
    badge.className = 'aglg-cm-hunk-badge';
    badge.textContent =
      this.choice === 'unresolved'
        ? `冲突 #${this.index}`
        : `冲突 #${this.index} · ${choiceLabel(this.choice)}`;
    bar.appendChild(badge);

    const actions = document.createElement('span');
    actions.className = 'aglg-cm-hunk-actions';

    const makeBtn = (
      label: string,
      title: string,
      choice: Exclude<HunkChoice, 'manual'>,
      extraClass = ''
    ) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `aglg-cm-hunk-btn${extraClass ? ` ${extraClass}` : ''}`;
      btn.textContent = label;
      btn.title = title;
      btn.addEventListener('mousedown', ev => {
        ev.preventDefault();
        ev.stopPropagation();
      });
      btn.addEventListener('click', ev => {
        ev.preventDefault();
        ev.stopPropagation();
        this.onAction(this.hunkId, choice);
      });
      return btn;
    };

    if (this.choice === 'unresolved') {
      actions.append(
        makeBtn('采用左', '使用左侧内容替换此冲突块', 'left', 'is-left'),
        makeBtn('采用右', '使用右侧内容替换此冲突块', 'right', 'is-right'),
        makeBtn('左+右', '保留两侧内容（左侧在前）', 'both-lr'),
        makeBtn('右+左', '保留两侧内容（右侧在前）', 'both-rl'),
        makeBtn('清空', '删除此冲突块内容', 'empty')
      );
    } else {
      actions.append(makeBtn('撤销', '恢复为未解决冲突状态', 'unresolved'));
    }

    bar.appendChild(actions);
    return bar;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

class SideApplyWidget extends WidgetType {
  constructor(
    readonly hunkId: number,
    readonly side: 'left' | 'right',
    readonly onApply: (id: number, side: 'left' | 'right') => void
  ) {
    super();
  }

  override eq(other: SideApplyWidget): boolean {
    return other.hunkId === this.hunkId && other.side === this.side;
  }

  override toDOM(): HTMLElement {
    const row = document.createElement('div');
    row.className = `aglg-cm-side-bar is-${this.side}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `aglg-cm-side-apply is-${this.side}`;
    btn.textContent = this.side === 'left' ? '采用到结果 »' : '« 采用到结果';
    btn.title = this.side === 'left' ? '采用左侧这一块到中间合并结果' : '采用右侧这一块到中间合并结果';
    btn.addEventListener('mousedown', ev => {
      ev.preventDefault();
      ev.stopPropagation();
    });
    btn.addEventListener('click', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      this.onApply(this.hunkId, this.side);
    });
    row.appendChild(btn);
    return row;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function buildSideDecorations(
  doc: Text,
  segments: MergeSegment[],
  side: 'left' | 'right',
  onApply: (id: number, side: 'left' | 'right') => void
): DecorationSet {
  const entries: Array<{ from: number; to: number; deco: Decoration }> = [];
  const totalLines = doc.lines;
  const lineBg = side === 'left' ? 'aglg-cm-line-left' : 'aglg-cm-line-right';

  for (const seg of segments) {
    if (seg.kind === 'equal') continue;
    const isConflict = seg.kind === 'conflict';
    const isThisSideChange =
      isConflict ||
      seg.kind === 'both-same' ||
      (side === 'left' ? seg.kind === 'left-change' : seg.kind === 'right-change');

    if (!isThisSideChange) continue;

    const start0 = side === 'left' ? seg.leftStart : seg.rightStart;
    const end0 = side === 'left' ? seg.leftEnd : seg.rightEnd;

    if (isConflict) {
      const anchorLineNum = Math.max(1, Math.min(totalLines, start0 + 1));
      const anchorLine = doc.line(anchorLineNum);
      entries.push({
        from: anchorLine.from,
        to: anchorLine.from,
        deco: Decoration.widget({
          widget: new SideApplyWidget(seg.id, side, onApply),
          block: true,
          side: -1
        })
      });
    }

    const lineClass = isConflict ? 'aglg-cm-line-conflict' : lineBg;
    if (start0 < end0) {
      for (let ln = start0; ln < end0; ln++) {
        if (ln + 1 < 1 || ln + 1 > totalLines) continue;
        const line = doc.line(ln + 1);
        entries.push({
          from: line.from,
          to: line.from,
          deco: Decoration.line({ class: lineClass })
        });
      }
    } else if (isConflict) {
      const ln = Math.max(1, Math.min(totalLines, start0 + 1));
      const line = doc.line(ln);
      entries.push({
        from: line.from,
        to: line.from,
        deco: Decoration.line({ class: 'aglg-cm-line-conflict-empty' })
      });
    }
  }

  entries.sort((a, b) => a.from - b.from || (a.deco.startSide || 0) - (b.deco.startSide || 0));
  const builder = new RangeSetBuilder<Decoration>();
  for (const item of entries) {
    builder.add(item.from, item.to, item.deco);
  }
  return builder.finish();
}

export function mountThreePane(
  container: HTMLElement,
  options: ThreePaneOptions
): ThreePaneController {
  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'aglg-merge-panes';

  const leftWrap = document.createElement('div');
  leftWrap.className = 'aglg-cm-pane is-left';
  const centerWrap = document.createElement('div');
  centerWrap.className = 'aglg-cm-pane is-center';
  const rightWrap = document.createElement('div');
  rightWrap.className = 'aglg-cm-pane is-right';
  root.append(leftWrap, centerWrap, rightWrap);
  container.appendChild(root);

  const threeWay = computeThreeWay(options.base, options.left, options.right);
  const useWorktreeDirectly = Boolean(options.preferWorktree && typeof options.worktree === 'string');
  const initialCenterText = useWorktreeDirectly
    ? splitLines(options.worktree || '').join('\n')
    : threeWay.initialCenterText;

  const langExt = languageForFile(options.filePath);
  const themeExt = vantageCodeMirrorTheme();

  let syncScrollEnabled = true;
  let activeScrollSource: HTMLElement | null = null;
  let scrollResetTimer = 0;
  let dirty = false;
  let jumpCursor = -1;

  // Build initial hunk state from a temporary center doc
  const buildInitialHunks = (doc: Text): HunkState[] => {
    if (useWorktreeDirectly) return [];
    const hunks: HunkState[] = [];
    let idx = 1;
    for (const seg of threeWay.segments) {
      if (seg.kind !== 'conflict') continue;
      const { from, to } = lineRangeToCharOffsets(doc, seg.centerStart, seg.centerEnd);
      hunks.push({
        id: seg.id,
        index: idx++,
        from,
        to,
        baseText: joinLinesText(seg.baseLines),
        leftText: joinLinesText(seg.leftLines),
        rightText: joinLinesText(seg.rightLines),
        choice: 'unresolved',
        sideChanged: false
      });
    }
    return hunks;
  };

  let centerView: EditorView;

  const applyHunkChoice = (id: number, choice: Exclude<HunkChoice, 'manual'>) => {
    const hunks = centerView.state.field(hunksField);
    const target = hunks.find(h => h.id === id);
    if (!target) return;
    const replacement = buildChoiceText(target, choice);
    centerView.dispatch({
      changes: { from: target.from, to: target.to, insert: replacement },
      effects: [applyHunkEffect.of({ id, choice }), markUserAction.of(true)],
      selection: { anchor: target.from + replacement.length },
      scrollIntoView: true
    });
    centerView.focus();
  };

  const applySideHunk = (id: number, side: 'left' | 'right') => {
    applyHunkChoice(id, side);
  };

  const hunksField = StateField.define<HunkState[]>({
    create(state) {
      return buildInitialHunks(state.doc);
    },
    update(prev, tr) {
      for (const eff of tr.effects) {
        if (eff.is(resetHunksEffect)) return eff.value;
      }
      const applied = new Map<number, HunkChoice>();
      for (const eff of tr.effects) {
        if (eff.is(applyHunkEffect)) applied.set(eff.value.id, eff.value.choice);
      }
      if (!tr.docChanged && applied.size === 0) return prev;

      const userEdited = tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('undo') || tr.isUserEvent('redo');
      const next: HunkState[] = [];
      for (const h of prev) {
        const effChoice = applied.get(h.id);
        let from: number;
        let to: number;
        if (effChoice !== undefined) {
          // Explicit replacement of hunk: map start with -1 and end with +1 to span new text
          from = tr.changes.mapPos(h.from, -1);
          to = tr.changes.mapPos(h.to, 1);
          if (from > to) to = from;
          next.push({ ...h, from, to, choice: effChoice });
          continue;
        }
        from = tr.changes.mapPos(h.from, h.from === h.to ? -1 : 1);
        to = tr.changes.mapPos(h.to, -1);
        if (to < from) to = from;

        let touched = false;
        if (userEdited && tr.docChanged) {
          tr.changes.iterChangedRanges((chFrom, chTo) => {
            if (chTo >= h.from && chFrom <= h.to) touched = true;
          });
        }

        const nextChoice: HunkChoice =
          touched && h.choice === 'unresolved' ? 'manual' : h.choice;
        next.push({ ...h, from, to, choice: nextChoice });
      }
      return next;
    }
  });

  const buildCenterDecorations = (state: EditorState): DecorationSet => {
    const hunks = state.field(hunksField);
    const entries: Array<{ from: number; to: number; side: number; deco: Decoration }> = [];
    const doc = state.doc;

    for (const h of hunks) {
      const startLine = doc.lineAt(Math.max(0, Math.min(doc.length, h.from)));
      entries.push({
        from: startLine.from,
        to: startLine.from,
        side: -2,
        deco: Decoration.widget({
          widget: new HunkBarWidget(h.id, h.index, h.choice, applyHunkChoice),
          block: true,
          side: -1
        })
      });

      const lineClass =
        h.choice === 'unresolved'
          ? 'aglg-cm-line-conflict'
          : 'aglg-cm-line-resolved';

      if (h.to > h.from) {
        const firstLine = doc.lineAt(h.from).number;
        const lastLine = doc.lineAt(Math.max(h.from, h.to - 1)).number;
        for (let ln = firstLine; ln <= lastLine; ln++) {
          const line = doc.line(ln);
          entries.push({
            from: line.from,
            to: line.from,
            side: 0,
            deco: Decoration.line({ class: lineClass })
          });
        }
      } else {
        entries.push({
          from: startLine.from,
          to: startLine.from,
          side: 0,
          deco: Decoration.line({
            class:
              h.choice === 'unresolved'
                ? 'aglg-cm-line-conflict-empty'
                : 'aglg-cm-line-resolved-empty'
          })
        });
      }
    }

    entries.sort((a, b) => a.from - b.from || a.side - b.side);
    const builder = new RangeSetBuilder<Decoration>();
    for (const item of entries) {
      builder.add(item.from, item.to, item.deco);
    }
    return builder.finish();
  };

  const centerDecoField = StateField.define<DecorationSet>({
    create: buildCenterDecorations,
    update(prev, tr) {
      if (
        tr.docChanged ||
        tr.effects.some(
          e => e.is(applyHunkEffect) || e.is(resetHunksEffect)
        )
      ) {
        return buildCenterDecorations(tr.state);
      }
      return prev;
    },
    provide: f => EditorView.decorations.from(f)
  });

  const getStats = (): ThreePaneStats => {
    const hunks = centerView.state.field(hunksField);
    const unresolvedConflicts = hunks.filter(h => h.choice === 'unresolved').length;
    return {
      totalConflicts: hunks.length,
      unresolvedConflicts,
      dirty
    };
  };

  const emitStats = (docChanged: boolean) => {
    const stats = getStats();
    options.onStatsChange?.(stats);
    if (docChanged) {
      options.onChange?.(centerView.state.doc.toString(), stats);
    }
  };

  const leftView = new EditorView({
    parent: leftWrap,
    state: EditorState.create({
      doc: threeWay.leftText,
      extensions: [
        lineNumbers(),
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        langExt,
        themeExt,
        EditorView.decorations.of(
          buildSideDecorations(
            EditorState.create({ doc: threeWay.leftText }).doc,
            threeWay.segments,
            'left',
            applySideHunk
          )
        )
      ]
    })
  });

  const rightView = new EditorView({
    parent: rightWrap,
    state: EditorState.create({
      doc: threeWay.rightText,
      extensions: [
        lineNumbers(),
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        langExt,
        themeExt,
        EditorView.decorations.of(
          buildSideDecorations(
            EditorState.create({ doc: threeWay.rightText }).doc,
            threeWay.segments,
            'right',
            applySideHunk
          )
        )
      ]
    })
  });

  centerView = new EditorView({
    parent: centerWrap,
    state: EditorState.create({
      doc: initialCenterText,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        bracketMatching(),
        history(),
        search({ top: true }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        langExt,
        themeExt,
        hunksField,
        centerDecoField,
        EditorView.updateListener.of(update => {
          const hadEffect = update.transactions.some(tr =>
            tr.effects.some(
              e => e.is(applyHunkEffect) || e.is(resetHunksEffect) || e.is(markUserAction)
            )
          );
          if (update.docChanged) dirty = true;
          if (update.docChanged || hadEffect) {
            emitStats(update.docChanged);
          }
        })
      ]
    })
  });

  const scrollers = [
    leftView.scrollDOM,
    centerView.scrollDOM,
    rightView.scrollDOM
  ];

  const onScroll = (source: HTMLElement) => {
    if (!syncScrollEnabled) return;
    if (activeScrollSource && activeScrollSource !== source) return;
    activeScrollSource = source;
    if (scrollResetTimer) window.clearTimeout(scrollResetTimer);
    scrollResetTimer = window.setTimeout(() => {
      activeScrollSource = null;
    }, 60);

    const maxSrc = Math.max(1, source.scrollHeight - source.clientHeight);
    const ratio = source.scrollTop / maxSrc;
    for (const target of scrollers) {
      if (target === source) continue;
      const maxDst = Math.max(0, target.scrollHeight - target.clientHeight);
      const nextTop = ratio * maxDst;
      if (Math.abs(target.scrollTop - nextTop) > 1) {
        target.scrollTop = nextTop;
      }
      if (Math.abs(target.scrollLeft - source.scrollLeft) > 1) {
        target.scrollLeft = source.scrollLeft;
      }
    }
  };

  const scrollHandlers = scrollers.map(sc => {
    const fn = () => onScroll(sc);
    sc.addEventListener('scroll', fn, { passive: true });
    return { sc, fn };
  });

  // Notify initial stats synchronously after mount
  emitStats(false);

  const jumpConflict = (delta: 1 | -1) => {
    const hunks = centerView.state.field(hunksField);
    if (hunks.length === 0) return;
    const unresolved = hunks.filter(h => h.choice === 'unresolved');
    const pool = unresolved.length > 0 ? unresolved : hunks;
    jumpCursor = (jumpCursor + delta + pool.length) % pool.length;
    const target = pool[jumpCursor];
    centerView.dispatch({
      selection: { anchor: Math.max(0, Math.min(centerView.state.doc.length, target.from)) },
      effects: EditorView.scrollIntoView(target.from, { y: 'center' })
    });
    // Also scroll left/right panes to the matching conflict segment
    const seg = threeWay.segments.find(s => s.id === target.id);
    if (seg) {
      const leftPos = lineRangeToCharOffsets(leftView.state.doc, seg.leftStart, seg.leftStart).from;
      const rightPos = lineRangeToCharOffsets(rightView.state.doc, seg.rightStart, seg.rightStart).from;
      leftView.dispatch({ effects: EditorView.scrollIntoView(leftPos, { y: 'center' }) });
      rightView.dispatch({ effects: EditorView.scrollIntoView(rightPos, { y: 'center' }) });
    }
  };

  const applyAllUnresolved = (choice: 'left' | 'right' | 'both-lr') => {
    const hunks = centerView.state.field(hunksField);
    const pending = hunks.filter(h => h.choice === 'unresolved');
    if (pending.length === 0) return;
    // Apply from end to start so earlier offsets remain exact
    const sorted = pending.slice().sort((a, b) => b.from - a.from);
    const changes = sorted.map(h => ({
      from: h.from,
      to: h.to,
      insert: buildChoiceText(h, choice)
    }));
    const effects = [
      ...sorted.map(h => applyHunkEffect.of({ id: h.id, choice })),
      markUserAction.of(true)
    ];
    centerView.dispatch({ changes, effects });
  };

  return {
    getContent: () => centerView.state.doc.toString(),
    getStats,
    jumpConflict,
    applyAllUnresolved,
    setSyncScroll(enabled: boolean) {
      syncScrollEnabled = Boolean(enabled);
    },
    openSearch() {
      openSearchPanel(centerView);
    },
    destroy() {
      if (scrollResetTimer) window.clearTimeout(scrollResetTimer);
      for (const { sc, fn } of scrollHandlers) {
        sc.removeEventListener('scroll', fn);
      }
      leftView.destroy();
      centerView.destroy();
      rightView.destroy();
      root.remove();
    }
  };
}
