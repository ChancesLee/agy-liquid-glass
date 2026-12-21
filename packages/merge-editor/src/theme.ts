import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

const vantageEditorTheme = EditorView.theme({
  '&': {
    height: '100%',
    color: 'var(--studio-ink)',
    backgroundColor: 'var(--aglg-merge-editor-bg)',
    fontSize: '12.5px',
    fontFamily:
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'inherit',
    lineHeight: '1.58'
  },
  '.cm-content': {
    padding: '8px 0 36px',
    caretColor: 'var(--studio-ink)'
  },
  '.cm-line': {
    padding: '0 10px'
  },
  '.cm-gutters': {
    backgroundColor: 'var(--aglg-merge-gutter-bg)',
    color: 'var(--studio-ink-muted)',
    borderRight: '1px solid var(--studio-line-faint)',
    minWidth: '38px'
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 8px 0 6px',
    fontSize: '11px',
    fontVariantNumeric: 'tabular-nums',
    opacity: '0.78'
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--aglg-merge-active-line)'
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--aglg-merge-active-line)',
    color: 'var(--studio-ink)'
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--aglg-merge-selection) !important'
  },
  '&.cm-focused': {
    outline: 'none'
  },
  '&.cm-focused .cm-selectionBackground': {
    backgroundColor: 'var(--aglg-merge-selection) !important'
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--studio-ink)'
  },
  '.cm-matchingBracket': {
    backgroundColor: 'var(--aglg-merge-bracket-bg)',
    outline: '1px solid var(--studio-line)'
  },
  '.cm-panels': {
    backgroundColor: 'var(--aglg-merge-gutter-bg)',
    color: 'var(--studio-ink)',
    borderBottom: '1px solid var(--studio-line-faint)'
  },
  '.cm-search': {
    padding: '6px 10px',
    fontSize: '12px',
    fontFamily: 'inherit',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
    alignItems: 'center'
  },
  '.cm-textfield': {
    backgroundColor: 'var(--studio-field-bg)',
    color: 'var(--studio-ink)',
    border: '1px solid var(--studio-line)',
    borderRadius: '6px',
    padding: '3px 7px',
    fontSize: '12px',
    outline: 'none'
  },
  '.cm-button': {
    backgroundImage: 'none',
    backgroundColor: 'var(--studio-surface-2)',
    color: 'var(--studio-ink)',
    border: '1px solid var(--studio-line-faint)',
    borderRadius: '6px',
    padding: '3px 8px',
    fontSize: '11.5px',
    cursor: 'pointer'
  },
  '.cm-button:hover': {
    backgroundColor: 'var(--studio-surface-3)'
  }
});

const vantageHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.definitionKeyword], color: 'var(--aglg-cm-keyword)' },
  { tag: [t.string, t.special(t.string), t.regexp, t.docString], color: 'var(--aglg-cm-string)' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--aglg-cm-comment)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--aglg-cm-function)' },
  { tag: [t.typeName, t.className, t.namespace, t.labelName], color: 'var(--aglg-cm-type)' },
  { tag: [t.number, t.integer, t.float, t.bool, t.null, t.atom], color: 'var(--aglg-cm-number)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--aglg-cm-property)' },
  { tag: [t.operator, t.punctuation, t.separator, t.bracket], color: 'var(--aglg-cm-operator)' },
  { tag: [t.tagName], color: 'var(--aglg-cm-tag)' },
  { tag: [t.variableName, t.definition(t.variableName)], color: 'var(--aglg-cm-variable)' },
  { tag: [t.heading], color: 'var(--aglg-cm-keyword)', fontWeight: '600' },
  { tag: [t.link, t.url], color: 'var(--aglg-cm-function)', textDecoration: 'underline' }
]);

export function vantageCodeMirrorTheme(): Extension {
  return [vantageEditorTheme, syntaxHighlighting(vantageHighlightStyle)];
}
