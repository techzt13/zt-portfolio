import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import {
  ChangeSet,
  Compartment,
  EditorState,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  WidgetType,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import { bracketMatching, indentOnInput } from '@codemirror/language';
import {
  collab,
  getSyncedVersion,
  receiveUpdates,
  sendableUpdates,
} from '@codemirror/collab';
import {
  getLanguageExtension,
  midnightEditorTheme,
  midnightHighlightStyle,
} from './editorTheme.js';

const setPeersEffect = StateEffect.define();

class PeerCursorWidget extends WidgetType {
  constructor(color, label) {
    super();
    this.color = color;
    this.label = label;
  }

  eq(other) {
    return other.color === this.color && other.label === this.label;
  }

  toDOM() {
    const wrap = document.createElement('span');
    wrap.className = 'cm-peer-cursor';
    wrap.setAttribute('aria-hidden', 'true');

    const caret = document.createElement('span');
    caret.className = 'cm-peer-caret';
    caret.style.backgroundColor = this.color || '#4ef0ff';

    const flag = document.createElement('span');
    flag.className = 'cm-peer-flag';
    flag.style.backgroundColor = this.color || '#4ef0ff';
    flag.textContent = this.label || 'Peer';

    wrap.appendChild(caret);
    wrap.appendChild(flag);
    return wrap;
  }
}

const peerCursorField = StateField.define({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    let next = tr.docChanged ? decos.map(tr.changes) : decos;
    for (const effect of tr.effects) {
      if (effect.is(setPeersEffect)) {
        const peers = Array.isArray(effect.value) ? effect.value : [];
        const docLen = tr.state.doc.length;
        const widgets = [];
        for (const peer of peers) {
          if (!peer?.cursor || typeof peer.cursor.head !== 'number') continue;
          const pos = Math.max(0, Math.min(docLen, peer.cursor.head));
          widgets.push(
            Decoration.widget({
              widget: new PeerCursorWidget(peer.color, peer.label),
              side: 1,
            }).range(pos)
          );
        }
        next = Decoration.set(widgets, true);
      }
    }
    return next;
  },
  provide(field) {
    return EditorView.decorations.from(field);
  },
});

const CodeEditor = forwardRef(function CodeEditor(
  {
    initialContent = '',
    initialVersion = 0,
    clientID,
    language = 'plain',
    lineWrap = true,
    onDocChanged,
    onCursorStats,
  },
  ref
) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const langCompRef = useRef(new Compartment());
  const wrapCompRef = useRef(new Compartment());
  const clientIdRef = useRef(clientID || 'local');
  const callbacksRef = useRef({ onDocChanged, onCursorStats });

  callbacksRef.current = { onDocChanged, onCursorStats };

  function buildExtensions(version, langId, wrapOn, idStr) {
    return [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      bracketMatching(),
      indentOnInput(),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      collab({ startVersion: version, clientID: idStr }),
      peerCursorField,
      langCompRef.current.of(getLanguageExtension(langId)),
      wrapCompRef.current.of(wrapOn ? EditorView.lineWrapping : []),
      midnightEditorTheme,
      midnightHighlightStyle,
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          callbacksRef.current.onDocChanged?.();
        }
        if (update.docChanged || update.selectionSet) {
          const state = update.state;
          const head = state.selection.main.head;
          const anchor = state.selection.main.anchor;
          const line = state.doc.lineAt(head);
          callbacksRef.current.onCursorStats?.({
            line: line.number,
            col: head - line.from + 1,
            lines: state.doc.lines,
            chars: state.doc.length,
            head,
            anchor,
          });
        }
      }),
    ];
  }

  useEffect(() => {
    if (!hostRef.current) return undefined;
    clientIdRef.current = clientID || 'local';

    const state = EditorState.create({
      doc: initialContent,
      extensions: buildExtensions(
        initialVersion,
        language,
        lineWrap,
        clientIdRef.current
      ),
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    const head = state.selection.main.head;
    const line = state.doc.lineAt(head);
    callbacksRef.current.onCursorStats?.({
      line: line.number,
      col: head - line.from + 1,
      lines: state.doc.lines,
      chars: state.doc.length,
      head,
      anchor: head,
    });

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Mount once per key change on parent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: langCompRef.current.reconfigure(getLanguageExtension(language)),
    });
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: wrapCompRef.current.reconfigure(
        lineWrap ? EditorView.lineWrapping : []
      ),
    });
  }, [lineWrap]);

  useImperativeHandle(ref, () => ({
    applyRemoteUpdates(rawUpdates) {
      const view = viewRef.current;
      if (!view || !Array.isArray(rawUpdates) || rawUpdates.length === 0) return;
      const mapped = rawUpdates.map((u) => ({
        clientID: u.clientID,
        changes: ChangeSet.fromJSON(u.changes),
      }));
      const tr = receiveUpdates(view.state, mapped);
      view.dispatch(tr);
    },
    resetDocument(nextVersion, nextContent, nextClientId) {
      const view = viewRef.current;
      if (!view) return;
      if (nextClientId) clientIdRef.current = nextClientId;
      const prevHead = view.state.selection.main.head;
      const clampedHead = Math.min(prevHead, nextContent.length);
      const nextState = EditorState.create({
        doc: nextContent,
        selection: { anchor: clampedHead },
        extensions: buildExtensions(
          nextVersion,
          language,
          lineWrap,
          clientIdRef.current
        ),
      });
      view.setState(nextState);
      const line = nextState.doc.lineAt(clampedHead);
      callbacksRef.current.onCursorStats?.({
        line: line.number,
        col: clampedHead - line.from + 1,
        lines: nextState.doc.lines,
        chars: nextState.doc.length,
        head: clampedHead,
        anchor: clampedHead,
      });
    },
    getSendable() {
      const view = viewRef.current;
      if (!view) return { version: 0, updates: [] };
      return {
        version: getSyncedVersion(view.state),
        updates: sendableUpdates(view.state),
      };
    },
    getVersion() {
      const view = viewRef.current;
      return view ? getSyncedVersion(view.state) : 0;
    },
    getContent() {
      const view = viewRef.current;
      return view ? view.state.doc.toString() : '';
    },
    setRemotePeers(peersList) {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({ effects: setPeersEffect.of(peersList || []) });
    },
    focus() {
      viewRef.current?.focus();
    },
  }));

  return <div className="share-editor-mount" ref={hostRef} />;
});

export default CodeEditor;
