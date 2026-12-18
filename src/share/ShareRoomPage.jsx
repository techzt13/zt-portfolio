import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  SUPPORTED_LANGUAGES,
  detectLanguageFromSlug,
  normalizeSlug,
} from '../../shared/slug.js';
import {
  addRecentRoom,
  buildWsUrl,
  clearRoom,
  fetchRoom,
  lockRoom,
  rawUrl,
  removeLock,
  setRoomToken,
  unlockRoom,
  uploadFileChunked,
} from './api.js';
import CodeEditor from './CodeEditor.jsx';
import FilesPanel from './FilesPanel.jsx';
import { LockModal, PasscodeGate } from './PasscodeModal.jsx';

function formatExpiry(expiresAt, pinned) {
  if (pinned) return 'Pinned · Never expires';
  if (!expiresAt) return '7d after first edit';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Expiring soon';
  const totalHours = Math.floor(diff / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return `Expires in ${days}d ${hours}h`;
  return `Expires in ${Math.max(1, hours)}h`;
}

function downloadTextContent(slug, languageId, text) {
  const lang = SUPPORTED_LANGUAGES.find((l) => l.id === languageId);
  const baseName = slug.split('/').pop() || 'pad';
  const hasExt = /\.[a-z0-9]{1,8}$/i.test(baseName);
  const filename = hasExt ? baseName : `${baseName}.${lang?.ext || 'txt'}`;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default function ShareRoomPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const rawPath = location.pathname.replace(/^\/+/, '');
  const norm = normalizeSlug(rawPath);
  const slug = norm.ok ? norm.slug : '';

  const [bootState, setBootState] = useState({
    status: 'loading', // 'loading' | 'locked' | 'ready' | 'error'
    error: '',
    initialVersion: 0,
    initialContent: '',
    editorKey: '',
  });
  const [language, setLanguage] = useState(() =>
    slug ? detectLanguageFromSlug(slug) : 'plain'
  );
  const [files, setFiles] = useState([]);
  const [locked, setLocked] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [expiresAt, setExpiresAt] = useState(null);
  const [peers, setPeers] = useState([]);
  const [connStatus, setConnStatus] = useState('connecting');
  const [syncState, setSyncState] = useState('Saved');
  const [stats, setStats] = useState({ line: 1, col: 1, lines: 1, chars: 0 });
  const [lineWrap, setLineWrap] = useState(true);
  const [filesOpen, setFilesOpen] = useState(false);
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [copiedFlag, setCopiedFlag] = useState('');
  const [banner, setBanner] = useState(null);
  const [uploads, setUploads] = useState([]);
  const [dragOverlay, setDragOverlay] = useState(false);
  const [editingSlug, setEditingSlug] = useState(false);
  const [slugDraft, setSlugDraft] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  const editorRef = useRef(null);
  const wsRef = useRef(null);
  const localClientIdRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 12)
      : `c-${Math.random().toString(36).slice(2, 10)}`
  );
  const peerIdRef = useRef('');
  const peersRef = useRef([]);
  const pushingRef = useRef(false);
  const pushTimerRef = useRef(null);
  const pushSafetyRef = useRef(null);
  const pingTimerRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const presenceTimerRef = useRef(null);
  const dragDepthRef = useRef(0);
  const bannerTimerRef = useRef(null);

  const showBanner = useCallback((text, tone = 'info') => {
    clearTimeout(bannerTimerRef.current);
    setBanner({ text, tone });
    bannerTimerRef.current = setTimeout(() => setBanner(null), 4000);
  }, []);

  useEffect(() => {
    if (norm.ok && norm.slug !== rawPath) {
      navigate(`/${norm.slug}`, { replace: true });
    }
  }, [norm.ok, norm.slug, rawPath, navigate]);

  useEffect(() => {
    if (!slug) {
      document.title = 'Invalid Room — share.zacktudor.com';
      return;
    }
    document.title = `${slug} — share.zacktudor.com`;
  }, [slug]);

  const flushPush = useCallback(() => {
    const ws = wsRef.current;
    const editor = editorRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !editor) return;
    if (pushingRef.current) return;

    const { version, updates } = editor.getSendable();
    if (!updates || updates.length === 0) {
      setSyncState('Saved');
      return;
    }

    const batch = updates.slice(0, 40).map((u) => ({
      clientID: u.clientID,
      changes: u.changes.toJSON(),
    }));

    pushingRef.current = true;
    setSyncState('Syncing...');
    clearTimeout(pushSafetyRef.current);
    pushSafetyRef.current = setTimeout(() => {
      pushingRef.current = false;
      const sock = wsRef.current;
      const ed = editorRef.current;
      if (sock && sock.readyState === WebSocket.OPEN && ed) {
        sock.send(JSON.stringify({ type: 'pull', version: ed.getVersion() }));
      }
    }, 4500);

    ws.send(
      JSON.stringify({
        type: 'push',
        version,
        updates: batch,
      })
    );
  }, []);

  const schedulePush = useCallback(
    (delayMs = 40) => {
      clearTimeout(pushTimerRef.current);
      pushTimerRef.current = setTimeout(flushPush, delayMs);
    },
    [flushPush]
  );

  const handleDocChanged = useCallback(() => {
    setSyncState('Syncing...');
    schedulePush(40);
  }, [schedulePush]);

  const handleCursorStats = useCallback((nextStats) => {
    setStats((prev) =>
      prev.line === nextStats.line &&
      prev.col === nextStats.col &&
      prev.lines === nextStats.lines &&
      prev.chars === nextStats.chars
        ? prev
        : nextStats
    );

    clearTimeout(presenceTimerRef.current);
    presenceTimerRef.current = setTimeout(() => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'presence',
            cursor: { head: nextStats.head, anchor: nextStats.anchor },
          })
        );
      }
    }, 90);
  }, []);

  useEffect(() => {
    if (!slug) {
      setBootState({
        status: 'error',
        error: norm.error || 'Invalid room path.',
        initialVersion: 0,
        initialContent: '',
        editorKey: '',
      });
      return undefined;
    }

    let cancelled = false;
    setBootState({
      status: 'loading',
      error: '',
      initialVersion: 0,
      initialContent: '',
      editorKey: '',
    });
    setConnStatus('connecting');
    setPeers([]);
    peersRef.current = [];
    peerIdRef.current = '';

    fetchRoom(slug)
      .then((data) => {
        if (cancelled) return;
        if (data.locked && data.content === undefined) {
          setLocked(true);
          setPinned(Boolean(data.pinned));
          setExpiresAt(data.expiresAt || null);
          setBootState({
            status: 'locked',
            error: '',
            initialVersion: 0,
            initialContent: '',
            editorKey: '',
          });
          return;
        }

        addRecentRoom(slug);
        setLanguage(data.language || detectLanguageFromSlug(slug));
        setFiles(data.files || []);
        setLocked(Boolean(data.locked));
        setPinned(Boolean(data.pinned));
        setExpiresAt(data.expiresAt || null);
        setSyncState('Saved');
        setBootState({
          status: 'ready',
          error: '',
          initialVersion: data.version ?? 0,
          initialContent: data.content ?? '',
          editorKey: `${slug}:${reloadNonce}`,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setBootState({
          status: 'error',
          error: err.message || 'Could not load room.',
          initialVersion: 0,
          initialContent: '',
          editorKey: '',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [slug, reloadNonce, norm.error]);

  useEffect(() => {
    if (bootState.status !== 'ready' || !slug) return undefined;

    let disposed = false;
    let attempt = 0;

    function connect() {
      if (disposed) return;
      setConnStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(buildWsUrl(slug));
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        attempt = 0;
        pushingRef.current = false;
        setConnStatus('connected');
        clearInterval(pingTimerRef.current);
        pingTimerRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 30000);
        schedulePush(20);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        if (event.data === 'pong') return;

        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'init') {
          peerIdRef.current = msg.peerId || '';
          const nextPeers = Array.isArray(msg.peers) ? msg.peers : [];
          peersRef.current = nextPeers;
          setPeers(nextPeers);
          if (Array.isArray(msg.files)) setFiles(msg.files);
          if (msg.language) setLanguage(msg.language);
          setLocked(Boolean(msg.locked));
          setPinned(Boolean(msg.pinned));
          if (msg.expiresAt !== undefined) setExpiresAt(msg.expiresAt);

          const ed = editorRef.current;
          if (ed) {
            const { updates } = ed.getSendable();
            const currentVer = ed.getVersion();
            if (updates.length === 0) {
              if (
                msg.version !== currentVer ||
                msg.content !== ed.getContent()
              ) {
                ed.resetDocument(
                  msg.version ?? 0,
                  msg.content ?? '',
                  localClientIdRef.current
                );
              }
            } else if ((msg.version ?? 0) > currentVer) {
              ws.send(JSON.stringify({ type: 'pull', version: currentVer }));
            } else {
              schedulePush(0);
            }
            ed.setRemotePeers(
              nextPeers.filter((p) => p.peerId !== peerIdRef.current)
            );
          }
          return;
        }

        if (msg.type === 'updates') {
          pushingRef.current = false;
          clearTimeout(pushSafetyRef.current);
          if (msg.expiresAt !== undefined) setExpiresAt(msg.expiresAt);

          const ed = editorRef.current;
          if (ed && Array.isArray(msg.updates) && msg.updates.length > 0) {
            const currentVer = ed.getVersion();
            const expectedNext = currentVer + msg.updates.length;
            if (msg.version === expectedNext) {
              try {
                ed.applyRemoteUpdates(msg.updates);
              } catch {
                ws.send(JSON.stringify({ type: 'pull', version: currentVer }));
                return;
              }
            } else if (msg.version > expectedNext) {
              ws.send(JSON.stringify({ type: 'pull', version: currentVer }));
              return;
            }
          }

          const remaining = ed?.getSendable().updates.length ?? 0;
          if (remaining > 0) {
            schedulePush(0);
          } else {
            setSyncState('Saved');
          }
          return;
        }

        if (msg.type === 'snapshot') {
          pushingRef.current = false;
          clearTimeout(pushSafetyRef.current);
          editorRef.current?.resetDocument(
            msg.version ?? 0,
            msg.content ?? '',
            localClientIdRef.current
          );
          if (msg.language) setLanguage(msg.language);
          if (msg.expiresAt !== undefined) setExpiresAt(msg.expiresAt);
          setSyncState('Saved');
          return;
        }

        if (msg.type === 'language_changed') {
          if (msg.language) setLanguage(msg.language);
          if (msg.expiresAt !== undefined) setExpiresAt(msg.expiresAt);
          return;
        }

        if (msg.type === 'files_changed') {
          if (Array.isArray(msg.files)) setFiles(msg.files);
          if (msg.expiresAt !== undefined) setExpiresAt(msg.expiresAt);
          return;
        }

        if (msg.type === 'peers') {
          const nextPeers = Array.isArray(msg.peers) ? msg.peers : [];
          peersRef.current = nextPeers;
          setPeers(nextPeers);
          editorRef.current?.setRemotePeers(
            nextPeers.filter((p) => p.peerId !== peerIdRef.current)
          );
          return;
        }

        if (msg.type === 'presence') {
          const updated = peersRef.current.map((p) =>
            p.peerId === msg.peerId ? { ...p, cursor: msg.cursor || null } : p
          );
          peersRef.current = updated;
          setPeers(updated);
          editorRef.current?.setRemotePeers(
            updated.filter((p) => p.peerId !== peerIdRef.current)
          );
          return;
        }

        if (msg.type === 'lock_changed') {
          setLocked(Boolean(msg.locked));
          if (!msg.locked) setRoomToken(slug, '');
          if (msg.expiresAt !== undefined) setExpiresAt(msg.expiresAt);
          return;
        }

        if (msg.type === 'expiry_changed') {
          setPinned(Boolean(msg.pinned));
          if (msg.expiresAt !== undefined) setExpiresAt(msg.expiresAt);
          return;
        }

        if (msg.type === 'room_cleared' || msg.type === 'room_expired') {
          pushingRef.current = false;
          clearTimeout(pushSafetyRef.current);
          setFiles([]);
          setLocked(false);
          setPinned(false);
          setExpiresAt(null);
          setRoomToken(slug, '');
          editorRef.current?.resetDocument(0, '', localClientIdRef.current);
          setSyncState('Saved');
          showBanner(
            msg.type === 'room_expired'
              ? 'Room expired after 7 days of inactivity.'
              : 'Room cleared.'
          );
          return;
        }

        if (msg.type === 'error') {
          pushingRef.current = false;
          clearTimeout(pushSafetyRef.current);
          showBanner(msg.message || 'Sync error.', 'error');
        }
      };

      ws.onclose = (event) => {
        if (disposed) return;
        clearInterval(pingTimerRef.current);
        pushingRef.current = false;
        clearTimeout(pushSafetyRef.current);

        if (event.code === 4401) {
          setRoomToken(slug, '');
          setReloadNonce((n) => n + 1);
          return;
        }

        setConnStatus('reconnecting');
        const delay = Math.min(10000, 1000 * 2 ** Math.min(attempt, 3));
        attempt += 1;
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = setTimeout(connect, delay);
      };
    }

    connect();

    return () => {
      disposed = true;
      clearInterval(pingTimerRef.current);
      clearTimeout(reconnectTimerRef.current);
      clearTimeout(pushTimerRef.current);
      clearTimeout(pushSafetyRef.current);
      clearTimeout(presenceTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [bootState.status, bootState.editorKey, slug, schedulePush, showBanner]);

  const handleUploadFiles = useCallback(
    async (fileList) => {
      if (!slug || !fileList?.length) return;
      setFilesOpen(true);

      for (const file of fileList) {
        const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        setUploads((prev) => [
          ...prev,
          { localId, name: file.name || 'file', progress: 0, error: '' },
        ]);

        try {
          const res = await uploadFileChunked(slug, file, (pct) => {
            setUploads((prev) =>
              prev.map((item) =>
                item.localId === localId ? { ...item, progress: pct } : item
              )
            );
          });
          if (res?.files) setFiles(res.files);
          if (res?.expiresAt) setExpiresAt(res.expiresAt);
          setUploads((prev) => prev.filter((item) => item.localId !== localId));
        } catch (err) {
          setUploads((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? { ...item, error: err.message || 'Upload failed.' }
                : item
            )
          );
        }
      }
    },
    [slug]
  );

  function handleLanguageChange(nextLang) {
    setLanguage(nextLang);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'set_language', language: nextLang }));
    }
  }

  async function handleCopy(kind) {
    try {
      const value =
        kind === 'link'
          ? window.location.href
          : editorRef.current?.getContent() || '';
      await navigator.clipboard.writeText(value);
      setCopiedFlag(kind);
      setTimeout(() => setCopiedFlag(''), 1800);
    } catch {
      showBanner('Clipboard access blocked by browser.', 'error');
    }
  }

  async function handleClearRoom() {
    setClearConfirmOpen(false);
    try {
      await clearRoom(slug);
      setFiles([]);
      setLocked(false);
      setPinned(false);
      setExpiresAt(null);
      editorRef.current?.resetDocument(0, '', localClientIdRef.current);
      setSyncState('Saved');
      showBanner('Room cleared.');
    } catch (err) {
      showBanner(err.message || 'Could not clear room.', 'error');
    }
  }

  function handleJumpSlug(e) {
    e.preventDefault();
    const target = normalizeSlug(slugDraft);
    setEditingSlug(false);
    if (!target.ok) {
      showBanner(target.error, 'error');
      return;
    }
    if (target.slug !== slug) {
      navigate(`/${target.slug}`);
    }
  }

  function hasFilesTransfer(event) {
    const types = event.dataTransfer?.types;
    if (!types) return false;
    return Array.from(types).includes('Files');
  }

  if (!norm.ok) {
    return (
      <main className="share-gate-wrap">
        <div className="share-modal">
          <div className="share-modal-kicker">INVALID ROOM PATH</div>
          <h1 className="share-modal-title">/{rawPath}</h1>
          <p className="share-modal-sub">{norm.error}</p>
          <div className="share-modal-actions">
            <Link to="/" className="share-btn share-btn--volt">
              Go Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (bootState.status === 'loading') {
    return (
      <main className="share-gate-wrap">
        <div className="share-loading-card">
          <span className="share-kicker">CONNECTING // /{slug}</span>
          <div className="share-loading-bar">
            <span />
          </div>
        </div>
      </main>
    );
  }

  if (bootState.status === 'error') {
    return (
      <main className="share-gate-wrap">
        <div className="share-modal">
          <div className="share-modal-kicker">COULD NOT OPEN ROOM</div>
          <h1 className="share-modal-title">/{slug}</h1>
          <p className="share-modal-sub">{bootState.error}</p>
          <div className="share-modal-actions">
            <Link to="/" className="share-btn share-btn--ghost">
              Home
            </Link>
            <button
              type="button"
              className="share-btn share-btn--volt"
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              Retry
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (bootState.status === 'locked') {
    return (
      <PasscodeGate
        slug={slug}
        onUnlock={async (passcode) => {
          await unlockRoom(slug, passcode);
          setReloadNonce((n) => n + 1);
        }}
      />
    );
  }

  const peerCount = Math.max(1, peers.length);

  return (
    <div
      className="share-shell"
      onDragEnterCapture={(e) => {
        if (!hasFilesTransfer(e)) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDragOverlay(true);
      }}
      onDragOverCapture={(e) => {
        if (!hasFilesTransfer(e)) return;
        e.preventDefault();
      }}
      onDragLeaveCapture={(e) => {
        if (!hasFilesTransfer(e)) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragOverlay(false);
      }}
      onDropCapture={(e) => {
        if (!hasFilesTransfer(e)) return;
        e.preventDefault();
        e.stopPropagation();
        dragDepthRef.current = 0;
        setDragOverlay(false);
        const list = Array.from(e.dataTransfer?.files || []);
        if (list.length > 0) handleUploadFiles(list);
      }}
    >
      <header className="share-topbar">
        <div className="share-topbar-left">
          <Link to="/" className="share-brand" title="New pad">
            SHARE
          </Link>

          {editingSlug ? (
            <form className="share-slug-edit" onSubmit={handleJumpSlug}>
              <input
                type="text"
                className="share-slug-input"
                value={slugDraft}
                onChange={(e) => setSlugDraft(e.target.value)}
                onBlur={() => setEditingSlug(false)}
                autoFocus
                spellCheck={false}
              />
            </form>
          ) : (
            <button
              type="button"
              className="share-slug-pill"
              title="Click to switch room"
              onClick={() => {
                setSlugDraft(slug);
                setEditingSlug(true);
              }}
            >
              /{slug}
            </button>
          )}

          <div
            className={`share-conn-pill is-${connStatus}`}
            title={
              connStatus === 'connected'
                ? `${peerCount} connected`
                : 'Reconnecting to live sync'
            }
          >
            <span className="share-conn-dot" />
            <span>
              {connStatus === 'connected'
                ? `${peerCount} online`
                : connStatus === 'connecting'
                ? 'Connecting'
                : 'Reconnecting'}
            </span>
          </div>

          {peers.length > 1 && (
            <div className="share-peer-dots" aria-label="Active peers">
              {peers.slice(0, 6).map((p) => (
                <span
                  key={p.peerId}
                  className="share-peer-chip"
                  style={{ borderColor: p.color }}
                  title={
                    p.peerId === peerIdRef.current
                      ? `${p.label} (you)`
                      : p.label
                  }
                >
                  <i style={{ backgroundColor: p.color }} />
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="share-topbar-right">
          <select
            className="share-select"
            aria-label="Syntax language"
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
          >
            {SUPPORTED_LANGUAGES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="share-btn share-btn--ghost"
            onClick={() => handleCopy('link')}
          >
            {copiedFlag === 'link' ? 'Copied URL' : 'Copy Link'}
          </button>

          <button
            type="button"
            className="share-btn share-btn--ghost"
            onClick={() => handleCopy('text')}
          >
            {copiedFlag === 'text' ? 'Copied' : 'Copy Text'}
          </button>

          <a
            className="share-btn share-btn--ghost share-hide-sm"
            href={rawUrl(slug)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Raw
          </a>

          <button
            type="button"
            className="share-btn share-btn--ghost share-hide-sm"
            onClick={() =>
              downloadTextContent(
                slug,
                language,
                editorRef.current?.getContent() || ''
              )
            }
          >
            Download
          </button>

          <button
            type="button"
            className={`share-btn ${
              filesOpen ? 'share-btn--volt' : 'share-btn--ghost'
            }`}
            onClick={() => setFilesOpen((v) => !v)}
          >
            Files ({files.length})
          </button>

          <button
            type="button"
            className={`share-btn ${
              locked ? 'share-btn--amber' : 'share-btn--ghost'
            }`}
            onClick={() => setLockModalOpen(true)}
          >
            {locked ? 'Locked' : 'Lock'}
          </button>

          <button
            type="button"
            className="share-btn share-btn--danger"
            onClick={() => setClearConfirmOpen(true)}
          >
            Clear
          </button>
        </div>
      </header>

      {banner && (
        <div
          className={`share-banner is-${banner.tone}`}
          role="status"
        >
          <span>{banner.text}</span>
          <button
            type="button"
            className="share-link-btn"
            onClick={() => setBanner(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="share-workspace">
        <div className="share-editor-pane">
          <CodeEditor
            key={bootState.editorKey}
            ref={editorRef}
            initialContent={bootState.initialContent}
            initialVersion={bootState.initialVersion}
            clientID={localClientIdRef.current}
            language={language}
            lineWrap={lineWrap}
            onDocChanged={handleDocChanged}
            onCursorStats={handleCursorStats}
          />
        </div>

        {filesOpen && (
          <FilesPanel
            slug={slug}
            files={files}
            uploads={uploads}
            onUploadFiles={handleUploadFiles}
            onFilesUpdated={(nextFiles, nextExpiresAt) => {
              setFiles(nextFiles);
              if (nextExpiresAt) setExpiresAt(nextExpiresAt);
            }}
            onClose={() => setFilesOpen(false)}
          />
        )}
      </div>

      <footer className="share-statusbar">
        <div className="share-status-group">
          <span>
            Ln {stats.line}, Col {stats.col}
          </span>
          <span>{stats.lines} lines</span>
          <span>{stats.chars} chars</span>
        </div>
        <div className="share-status-group">
          <button
            type="button"
            className="share-status-btn"
            onClick={() => setLineWrap((w) => !w)}
          >
            Wrap: {lineWrap ? 'On' : 'Off'}
          </button>
          <span>{formatExpiry(expiresAt, pinned)}</span>
          <span
            className={`share-save-pill ${
              syncState === 'Saved' ? 'is-saved' : 'is-syncing'
            }`}
          >
            {syncState}
          </span>
        </div>
      </footer>

      {dragOverlay && (
        <div className="share-drop-overlay" aria-hidden="true">
          <div className="share-drop-overlay-box">
            <strong>Drop files to upload</strong>
            <span>Uploading into /{slug} (max 10 MB per file)</span>
          </div>
        </div>
      )}

      {lockModalOpen && (
        <LockModal
          slug={slug}
          locked={locked}
          onSetLock={async (passcode) => {
            const res = await lockRoom(slug, passcode, peerIdRef.current);
            setLocked(true);
            if (res?.expiresAt) setExpiresAt(res.expiresAt);
            showBanner('Room passcode saved.');
          }}
          onRemoveLock={async () => {
            await removeLock(slug);
            setLocked(false);
            showBanner('Room lock removed.');
          }}
          onClose={() => setLockModalOpen(false)}
        />
      )}

      {clearConfirmOpen && (
        <div
          className="share-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setClearConfirmOpen(false)}
        >
          <div
            className="share-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="share-modal-kicker">CLEAR ROOM</div>
            <h2 className="share-modal-title">/{slug}</h2>
            <p className="share-modal-sub">
              Wipes all text, uploaded files, and any passcode on this room for
              everyone connected right now.
            </p>
            <div className="share-modal-actions">
              <button
                type="button"
                className="share-btn share-btn--ghost"
                onClick={() => setClearConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="share-btn share-btn--danger"
                onClick={handleClearRoom}
              >
                Clear Everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
