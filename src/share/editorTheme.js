import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { rust } from '@codemirror/lang-rust';
import { sql } from '@codemirror/lang-sql';
import { xml } from '@codemirror/lang-xml';

export const midnightEditorTheme = EditorView.theme(
  {
    '&': {
      color: '#f5f6f0',
      backgroundColor: '#07090d',
      height: '100%',
      fontSize: '14px',
      fontFamily: "ui-monospace, 'SFMono-Regular', Menlo, Monaco, Consolas, monospace",
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: '1.6',
      fontFamily: 'inherit',
    },
    '.cm-content': {
      caretColor: '#d8ff26',
      padding: '16px 0 60px 0',
      minHeight: '100%',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#d8ff26',
      borderLeftWidth: '2px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(216, 255, 38, 0.18)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.03)',
    },
    '.cm-gutters': {
      backgroundColor: '#06070a',
      color: '#5f687a',
      borderRight: '1px solid rgba(255, 255, 255, 0.08)',
      userSelect: 'none',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 12px 0 10px',
      minWidth: '40px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(216, 255, 38, 0.06)',
      color: '#d8ff26',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(78, 240, 255, 0.18)',
      outline: '1px solid rgba(78, 240, 255, 0.45)',
    },
    '.cm-line': {
      padding: '0 16px',
    },
    '.cm-peer-cursor': {
      position: 'relative',
      display: 'inline-block',
      width: '0',
      height: '1.25em',
      verticalAlign: 'text-bottom',
      pointerEvents: 'none',
      zIndex: 5,
    },
    '.cm-peer-caret': {
      position: 'absolute',
      left: '-1px',
      top: '0',
      bottom: '0',
      width: '2px',
    },
    '.cm-peer-flag': {
      position: 'absolute',
      left: '-1px',
      top: '-15px',
      padding: '1px 5px',
      borderRadius: '3px 3px 3px 0',
      fontSize: '10px',
      fontWeight: '700',
      lineHeight: '1.2',
      color: '#06070a',
      whiteSpace: 'nowrap',
      letterSpacing: '0.02em',
    },
  },
  { dark: true }
);

export const midnightHighlightStyle = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.comment, color: '#647084', fontStyle: 'italic' },
    { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword], color: '#d8ff26', fontWeight: '600' },
    { tag: [tags.operator, tags.operatorKeyword, tags.punctuation], color: '#98a2b3' },
    { tag: [tags.string, tags.docString, tags.character], color: '#6dff9e' },
    { tag: [tags.number, tags.integer, tags.float, tags.bool, tags.null, tags.atom], color: '#ffaa2b' },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#4ef0ff' },
    { tag: [tags.definition(tags.variableName), tags.labelName], color: '#f5f6f0' },
    { tag: [tags.typeName, tags.className, tags.namespace], color: '#ffe066' },
    { tag: [tags.propertyName, tags.attributeName], color: '#93e6ff' },
    { tag: [tags.tagName], color: '#ff6f7d' },
    { tag: [tags.regexp, tags.escape, tags.special(tags.string)], color: '#ffaa2b' },
    { tag: [tags.heading], color: '#d8ff26', fontWeight: '700' },
    { tag: [tags.strong], fontWeight: '700' },
    { tag: [tags.emphasis], fontStyle: 'italic' },
    { tag: [tags.link, tags.url], color: '#4ef0ff', textDecoration: 'underline' },
    { tag: tags.meta, color: '#98a2b3' },
    { tag: tags.invalid, color: '#ff5c7a', textDecoration: 'underline' },
  ])
);

export function getLanguageExtension(langId) {
  switch (langId) {
    case 'javascript':
      return javascript({ jsx: true });
    case 'typescript':
      return javascript({ jsx: true, typescript: true });
    case 'python':
      return python();
    case 'html':
      return html();
    case 'css':
      return css();
    case 'json':
      return json();
    case 'markdown':
      return markdown();
    case 'cpp':
      return cpp();
    case 'java':
      return java();
    case 'rust':
      return rust();
    case 'sql':
      return sql();
    case 'xml':
      return xml();
    case 'plain':
    default:
      return [];
  }
}
