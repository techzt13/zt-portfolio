import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  adminDownloadUrl,
  deleteRoom,
  deleteRoomFile,
  fetchAdminFileBlob,
  forceUnlockRoom,
  getLinks,
  getOverview,
  getRoomDetail,
  syncRoom,
  updateRoomExpiry,
  updateSettings,
} from './adminApi.js';
import { normalizeSlug } from '../../shared/slug.js';
import ShortLinksTab from './ShortLinksTab.jsx';
import './admin.css';

const RASTER_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'js', 'mjs', 'cjs', 'jsx',
  'ts', 'tsx', 'py', 'css', 'scss', 'html', 'htm', 'xml', 'csv',
  'log', 'yaml', 'yml', 'sh', 'rs', 'java', 'cpp', 'cc', 'c',
  'h', 'hpp', 'sql', 'ini', 'toml', 'env',
]);

const MAX_TEXT_PREVIEW_BYTES = 200 * 1024;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatRelativeTime(ts) {
  if (!ts) return '—';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < ONE_DAY_MS) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / ONE_DAY_MS)}d ago`;
}

function formatExpiryLabel(room) {
  if (room.pinned) return 'Pinned (never)';
  if (!room.expiresAt) return '—';
  const diff = room.expiresAt - Date.now();
  if (diff <= 0) return 'Expiring';
  const hours = Math.floor(diff / 3_600_000);
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  if (days > 0) return `${days}d ${remHours}h`;
  return `${Math.max(1, hours)}h left`;
}

function isExpiringSoon(room) {
  if (room.pinned || !room.expiresAt) return false;
  return room.expiresAt - Date.now() < ONE_DAY_MS;
}

function isPreviewable(file) {
  if (!file) return false;
  if (RASTER_IMAGE_TYPES.has((file.mimeType || '').toLowerCase())) {
    return 'image';
  }
  const dot = file.name?.lastIndexOf('.') ?? -1;
  const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '';
  if (TEXT_EXTENSIONS.has(ext) && file.size <= MAX_TEXT_PREVIEW_BYTES) {
    return 'text';
  }
  return false;
}

export default function AdminPage() {
  const [authError, setAuthError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [adminEmail, setAdminEmail] = useState('');
  const [rooms, setRooms] = useState([]);
  const [stats, setStats] = useState({
    roomCount: 0,
    pinnedCount: 0,
    lockedCount: 0,
    fileCount: 0,
    totalTextBytes: 0,
    totalFileBytes: 0,
    totalBytes: 0,
    quotaBytes: 5 * 1024 * 1024 * 1024,
  });
  const [settings, setSettings] = useState({
    defaultTtlDays: 7,
    uploadsEnabled: true,
  });

  const [activeTab, setActiveTab] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('tab') === 'links' ? 'links' : 'rooms';
    } catch {
      return 'rooms';
    }
  });
  const [links, setLinks] = useState([]);
  const [linkStats, setLinkStats] = useState({
    linkCount: 0,
    activeCount: 0,
    lockedCount: 0,
    pausedCount: 0,
    inactiveCount: 0,
    totalClicks: 0,
  });

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('updated');
  const [syncInput, setSyncInput] = useState('');
  const [selectedSlug, setSelectedSlug] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [customDays, setCustomDays] = useState('14');
  const [busyKey, setBusyKey] = useState('');
  const [banner, setBanner] = useState(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState('');
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    document.title = 'Admin — share.zacktudor.com';
  }, []);

  useEffect(() => {
    return () => {
      if (preview?.objectUrl) {
        URL.revokeObjectURL(preview.objectUrl);
      }
    };
  }, [preview]);

  const showToast = useCallback((text, tone = 'info') => {
    setBanner({ text, tone });
  }, []);

  const switchTab = useCallback((nextTab) => {
    setActiveTab(nextTab);
    try {
      const nextUrl = new URL(window.location.href);
      if (nextTab === 'links') {
        nextUrl.searchParams.set('tab', 'links');
      } else {
        nextUrl.searchParams.delete('tab');
      }
      window.history.replaceState({}, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    } catch {
      // Ignore history restrictions
    }
  }, []);

  const refreshOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [data, linksData] = await Promise.all([getOverview(), getLinks()]);
      setAuthError(null);
      setAdminEmail(data.adminEmail || 'zackt.atp@gmail.com');
      setRooms(data.rooms || []);
      if (data.stats) setStats(data.stats);
      if (data.settings) setSettings(data.settings);
      setLinks(linksData?.links || []);
      if (linksData?.stats) setLinkStats(linksData.stats);
    } catch (err) {
      setAuthError({
        status: err.status || 500,
        code: err.code || '',
        email: err.email || '',
        message: err.message || 'Unable to verify admin session.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  const loadDetail = useCallback(
    async (slug) => {
      setSelectedSlug(slug);
      setDetailLoading(true);
      try {
        const data = await getRoomDetail(slug);
        if (!data.exists) {
          setDetail(null);
          setSelectedSlug('');
          showToast(`/${slug} is already empty or expired.`);
          await refreshOverview();
          return;
        }
        setDetail(data);
      } catch (err) {
        showToast(err.message || 'Could not inspect room.', 'error');
      } finally {
        setDetailLoading(false);
      }
    },
    [refreshOverview, showToast]
  );

  async function handleToggleUploads() {
    setBusyKey('settings:uploads');
    try {
      const next = !settings.uploadsEnabled;
      const res = await updateSettings({ uploadsEnabled: next });
      if (res?.settings) setSettings(res.settings);
      showToast(
        next ? 'File uploads resumed.' : 'File uploads paused globally.'
      );
    } catch (err) {
      showToast(err.message || 'Failed to update setting.', 'error');
    } finally {
      setBusyKey('');
    }
  }

  async function handleDefaultTtlChange(nextDays) {
    setBusyKey('settings:ttl');
    try {
      const res = await updateSettings({ defaultTtlDays: Number(nextDays) });
      if (res?.settings) setSettings(res.settings);
      showToast(`Default retention set to ${nextDays} days.`);
    } catch (err) {
      showToast(err.message || 'Failed to update default TTL.', 'error');
    } finally {
      setBusyKey('');
    }
  }

  async function handleSyncRoom(e) {
    e.preventDefault();
    const norm = normalizeSlug(syncInput);
    if (!norm.ok) {
      showToast(norm.error, 'error');
      return;
    }
    setBusyKey('sync');
    try {
      const res = await syncRoom(norm.slug);
      setSyncInput('');
      await refreshOverview();
      if (res?.exists) {
        setSelectedSlug(norm.slug);
        setDetail(res);
        showToast(`Synced /${norm.slug} into index.`);
      } else {
        showToast(`/${norm.slug} has no stored data.`);
      }
    } catch (err) {
      showToast(err.message || 'Sync failed.', 'error');
    } finally {
      setBusyKey('');
    }
  }

  async function handleExpiryAction(slug, payload, successMsg) {
    setBusyKey(`expiry:${slug}`);
    try {
      const res = await updateRoomExpiry(slug, payload);
      if (res?.room && selectedSlug === slug) {
        setDetail(res.room);
      }
      await refreshOverview();
      showToast(successMsg);
    } catch (err) {
      showToast(err.message || 'Could not update expiry.', 'error');
    } finally {
      setBusyKey('');
    }
  }

  async function handleForceUnlock(slug) {
    setBusyKey(`unlock:${slug}`);
    try {
      await forceUnlockRoom(slug);
      if (selectedSlug === slug) {
        await loadDetail(slug);
      }
      await refreshOverview();
      showToast(`Unlocked /${slug}.`);
    } catch (err) {
      showToast(err.message || 'Could not unlock room.', 'error');
    } finally {
      setBusyKey('');
    }
  }

  async function handleDeleteRoom(slug) {
    setConfirmDeleteSlug('');
    setBusyKey(`del:${slug}`);
    try {
      await deleteRoom(slug);
      if (selectedSlug === slug) {
        setSelectedSlug('');
        setDetail(null);
      }
      await refreshOverview();
      showToast(`Deleted /${slug} and its files.`);
    } catch (err) {
      showToast(err.message || 'Could not delete room.', 'error');
    } finally {
      setBusyKey('');
    }
  }

  async function handleDeleteFile(slug, fileId, fileName) {
    setBusyKey(`file:${fileId}`);
    try {
      await deleteRoomFile(slug, fileId);
      if (selectedSlug === slug) {
        await loadDetail(slug);
      }
      await refreshOverview();
      showToast(`Deleted ${fileName}.`);
    } catch (err) {
      showToast(err.message || 'Could not delete file.', 'error');
    } finally {
      setBusyKey('');
    }
  }

  async function handlePreviewFile(slug, file) {
    const mode = isPreviewable(file);
    if (!mode) return;
    setBusyKey(`preview:${file.id}`);
    try {
      const blob = await fetchAdminFileBlob(slug, file.id);
      if (mode === 'image') {
        const objectUrl = URL.createObjectURL(blob);
        setPreview({ kind: 'image', name: file.name, objectUrl });
      } else {
        const text = await blob.text();
        setPreview({ kind: 'text', name: file.name, text });
      }
    } catch (err) {
      showToast(err.message || 'Preview failed.', 'error');
    } finally {
      setBusyKey('');
    }
  }

  const visibleRooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rooms.filter((r) => {
      if (q && !r.slug.toLowerCase().includes(q)) return false;
      if (filter === 'files') return r.fileCount > 0;
      if (filter === 'locked') return r.locked;
      if (filter === 'pinned') return r.pinned;
      if (filter === 'expiring') return isExpiringSoon(r);
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'expires') {
        if (a.pinned && !b.pinned) return 1;
        if (!a.pinned && b.pinned) return -1;
        return (a.expiresAt || 0) - (b.expiresAt || 0);
      }
      if (sortBy === 'size') return b.totalBytes - a.totalBytes;
      if (sortBy === 'slug') return a.slug.localeCompare(b.slug);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    return list;
  }, [rooms, search, filter, sortBy]);

  if (loading && !adminEmail && !authError) {
    return (
      <main className="share-gate-wrap">
        <div className="share-loading-card">
          <span className="share-kicker">VERIFYING ADMIN ACCESS...</span>
          <div className="share-loading-bar">
            <span />
          </div>
        </div>
      </main>
    );
  }

  if (authError) {
    const isSetup = authError.code === 'ACCESS_NOT_CONFIGURED';
    const isWrongEmail = authError.code === 'FORBIDDEN_EMAIL';

    return (
      <main className="share-gate-wrap">
        <div className="share-modal">
          <div className="share-modal-kicker">
            {isSetup
              ? 'CLOUDFLARE ACCESS SETUP NEEDED'
              : isWrongEmail
              ? 'ACCESS DENIED'
              : 'ADMIN SIGN-IN REQUIRED'}
          </div>
          <h1 className="share-modal-title">share.zacktudor.com/_admin</h1>
          <p className="share-modal-sub">{authError.message}</p>

          {isWrongEmail && authError.email && (
            <p className="share-modal-sub">
              Signed in as <code>{authError.email}</code>. Only{' '}
              <code>zackt.atp@gmail.com</code> is allowed.
            </p>
          )}

          {isSetup && (
            <ol className="admin-setup-steps">
              <li>
                In Cloudflare Zero Trust → <strong>Access → Applications</strong>
                , protect <code>share.zacktudor.com/_admin*</code>.
              </li>
              <li>
                Set the Allow policy selector to Emails:{' '}
                <code>zackt.atp@gmail.com</code> with One-Time PIN login.
              </li>
              <li>
                In Worker <code>zt-portfolio</code> →{' '}
                <strong>Settings → Variables and Secrets</strong>, set{' '}
                <code>CF_ACCESS_TEAM_DOMAIN</code> and <code>CF_ACCESS_AUD</code>.
              </li>
            </ol>
          )}

          <div className="share-modal-actions">
            <a href="/" className="share-btn share-btn--ghost">
              Back to Share
            </a>
            {isWrongEmail ? (
              <a
                href="/cdn-cgi/access/logout"
                className="share-btn share-btn--amber"
              >
                Sign out
              </a>
            ) : !isSetup ? (
              <a
                href="/cdn-cgi/access/login"
                className="share-btn share-btn--volt"
              >
                Sign in with Cloudflare Access
              </a>
            ) : (
              <button
                type="button"
                className="share-btn share-btn--volt"
                onClick={refreshOverview}
              >
                Check Again
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  const quotaPct = Math.min(
    100,
    stats.quotaBytes ? (stats.totalBytes / stats.quotaBytes) * 100 : 0
  );

  return (
    <main className="admin-shell">
      <div className="admin-container">
        <header className="admin-header">
          <div className="admin-header-left">
            <div>
              <span className="share-kicker">ADMIN // SHARE.ZACKTUDOR.COM</span>
              <h1 className="admin-title">Share &amp; Links Admin</h1>
            </div>
            <span className="admin-email-badge">{adminEmail}</span>
          </div>

          <div className="admin-header-actions">
            <button
              type="button"
              className="share-btn share-btn--ghost"
              disabled={loading}
              onClick={refreshOverview}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
            <a href="/" className="share-btn share-btn--ghost">
              Open Share
            </a>
            <a href="/cdn-cgi/access/logout" className="share-btn share-btn--amber">
              Sign Out
            </a>
          </div>
        </header>

        <nav className="admin-tabs" aria-label="Admin sections">
          <button
            type="button"
            className={`admin-tab ${activeTab === 'rooms' ? 'is-active' : ''}`}
            onClick={() => switchTab('rooms')}
          >
            <span>Rooms &amp; Files</span>
            <span className="admin-tab-count">{stats.roomCount}</span>
          </button>
          <button
            type="button"
            className={`admin-tab ${activeTab === 'links' ? 'is-active' : ''}`}
            onClick={() => switchTab('links')}
          >
            <span>Short Links (go)</span>
            <span className="admin-tab-count">{linkStats.linkCount}</span>
          </button>
        </nav>

        {banner && (
          <div className={`share-banner is-${banner.tone}`} role="status">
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

        {activeTab === 'links' ? (
          <ShortLinksTab
            links={links}
            stats={linkStats}
            onRefresh={refreshOverview}
            showToast={showToast}
          />
        ) : (
          <>
        <section className="admin-kpis" aria-label="Storage and room stats">
          <div className="admin-kpi">
            <span className="admin-kpi-label">ACTIVE ROOMS</span>
            <div className="admin-kpi-value">{stats.roomCount}</div>
            <span className="admin-kpi-sub">
              {stats.pinnedCount} pinned · {stats.lockedCount} locked
            </span>
          </div>

          <div className="admin-kpi">
            <span className="admin-kpi-label">UPLOADED FILES</span>
            <div className="admin-kpi-value">{stats.fileCount}</div>
            <span className="admin-kpi-sub">
              {formatBytes(stats.totalFileBytes)} across all rooms
            </span>
          </div>

          <div className="admin-kpi">
            <span className="admin-kpi-label">TOTAL STORAGE</span>
            <div className="admin-kpi-value">{formatBytes(stats.totalBytes)}</div>
            <div className="share-quota-bar" aria-hidden="true">
              <div
                className="share-quota-fill"
                style={{ width: `${Math.max(1, quotaPct)}%` }}
              />
            </div>
            <span className="admin-kpi-sub">
              {formatBytes(stats.totalTextBytes)} text · 5 GB free DO limit
            </span>
          </div>

          <div className="admin-kpi">
            <span className="admin-kpi-label">GLOBAL CONTROLS</span>
            <div className="admin-controls-row">
              <button
                type="button"
                className={`share-btn share-btn--sm ${
                  settings.uploadsEnabled
                    ? 'share-btn--volt'
                    : 'share-btn--danger'
                }`}
                disabled={busyKey === 'settings:uploads'}
                onClick={handleToggleUploads}
              >
                Uploads: {settings.uploadsEnabled ? 'On' : 'Paused'}
              </button>
              <select
                aria-label="Default retention days"
                className="share-select"
                value={settings.defaultTtlDays}
                disabled={busyKey === 'settings:ttl'}
                onChange={(e) => handleDefaultTtlChange(e.target.value)}
              >
                <option value={1}>Default 1d</option>
                <option value={7}>Default 7d</option>
                <option value={14}>Default 14d</option>
                <option value={30}>Default 30d</option>
              </select>
            </div>
          </div>
        </section>

        <section className="admin-toolbar">
          <div className="admin-toolbar-group">
            <input
              type="search"
              className="share-input admin-search"
              placeholder="Filter rooms by path..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="admin-filter-pills">
              {[
                ['all', 'All'],
                ['files', 'Has Files'],
                ['locked', 'Locked'],
                ['pinned', 'Pinned'],
                ['expiring', '< 24h'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`admin-pill ${filter === id ? 'is-active' : ''}`}
                  onClick={() => setFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              aria-label="Sort rooms"
              className="share-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="updated">Recently Updated</option>
              <option value="expires">Expiring Soon</option>
              <option value="size">Largest First</option>
              <option value="slug">Path A–Z</option>
            </select>
          </div>

          <form className="admin-toolbar-group" onSubmit={handleSyncRoom}>
            <input
              type="text"
              className="share-input"
              placeholder="Sync room (e.g. test)"
              value={syncInput}
              onChange={(e) => setSyncInput(e.target.value)}
              style={{ width: 175 }}
            />
            <button
              type="submit"
              className="share-btn share-btn--ghost"
              disabled={busyKey === 'sync' || !syncInput.trim()}
            >
              {busyKey === 'sync' ? 'Syncing...' : 'Sync'}
            </button>
          </form>
        </section>

        <section className={`admin-grid ${selectedSlug ? 'has-inspector' : ''}`}>
          <div className="admin-table-card">
            {visibleRooms.length === 0 ? (
              <div className="admin-empty">
                No indexed rooms match the current filter. Rooms appear automatically on edits/uploads, or use Sync above for earlier rooms.
              </div>
            ) : (
              <>
                <div className="admin-table-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Room</th>
                        <th>Files</th>
                        <th>Text</th>
                        <th>Updated</th>
                        <th>Expires</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRooms.map((room) => (
                        <tr
                          key={room.slug}
                          className={
                            selectedSlug === room.slug ? 'is-selected' : ''
                          }
                        >
                          <td>
                            <div className="admin-room-cell">
                              <span className="admin-room-slug">/{room.slug}</span>
                              <div className="admin-badges">
                                <span className="admin-badge admin-badge--cyan">
                                  {room.language}
                                </span>
                                {room.pinned && (
                                  <span className="admin-badge admin-badge--volt">
                                    PINNED
                                  </span>
                                )}
                                {room.locked && (
                                  <span className="admin-badge admin-badge--amber">
                                    LOCKED
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td>
                            {room.fileCount} ({formatBytes(room.fileBytes)})
                          </td>
                          <td>{formatBytes(room.textBytes)}</td>
                          <td>{formatRelativeTime(room.updatedAt)}</td>
                          <td>
                            <span
                              className={
                                room.pinned
                                  ? 'admin-badge admin-badge--volt'
                                  : isExpiringSoon(room)
                                  ? 'admin-badge admin-badge--amber'
                                  : ''
                              }
                            >
                              {formatExpiryLabel(room)}
                            </span>
                          </td>
                          <td>
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                className="share-btn share-btn--xs share-btn--ghost"
                                onClick={() => loadDetail(room.slug)}
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                className="share-btn share-btn--xs share-btn--ghost"
                                disabled={busyKey === `expiry:${room.slug}`}
                                onClick={() =>
                                  handleExpiryAction(
                                    room.slug,
                                    { mode: 'extend', days: 7 },
                                    `Extended /${room.slug} by +7 days.`
                                  )
                                }
                              >
                                +7d
                              </button>
                              <button
                                type="button"
                                className="share-btn share-btn--xs share-btn--ghost"
                                disabled={busyKey === `expiry:${room.slug}`}
                                onClick={() =>
                                  handleExpiryAction(
                                    room.slug,
                                    { mode: room.pinned ? 'unpin' : 'pin' },
                                    room.pinned
                                      ? `Unpinned /${room.slug}.`
                                      : `Pinned /${room.slug} (never expires).`
                                  )
                                }
                              >
                                {room.pinned ? 'Unpin' : 'Pin'}
                              </button>
                              <button
                                type="button"
                                className="share-btn share-btn--xs share-btn--danger"
                                onClick={() => setConfirmDeleteSlug(room.slug)}
                              >
                                Del
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="admin-mobile-list">
                  {visibleRooms.map((room) => (
                    <div
                      key={room.slug}
                      className={`admin-mobile-card ${
                        selectedSlug === room.slug ? 'is-selected' : ''
                      }`}
                    >
                      <div className="admin-room-cell">
                        <span className="admin-room-slug">/{room.slug}</span>
                        <div className="admin-badges">
                          <span className="admin-badge admin-badge--cyan">
                            {room.language}
                          </span>
                          {room.pinned && (
                            <span className="admin-badge admin-badge--volt">
                              PINNED
                            </span>
                          )}
                          {room.locked && (
                            <span className="admin-badge admin-badge--amber">
                              LOCKED
                            </span>
                          )}
                          <span className="admin-badge">
                            {room.fileCount} files · {formatBytes(room.totalBytes)}
                          </span>
                          <span className="admin-badge">
                            {formatExpiryLabel(room)}
                          </span>
                        </div>
                      </div>
                      <div className="admin-row-actions">
                        <button
                          type="button"
                          className="share-btn share-btn--xs share-btn--volt"
                          onClick={() => loadDetail(room.slug)}
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          className="share-btn share-btn--xs share-btn--ghost"
                          onClick={() =>
                            handleExpiryAction(
                              room.slug,
                              { mode: 'extend', days: 7 },
                              `Extended /${room.slug} by +7 days.`
                            )
                          }
                        >
                          +7d
                        </button>
                        <button
                          type="button"
                          className="share-btn share-btn--xs share-btn--ghost"
                          onClick={() =>
                            handleExpiryAction(
                              room.slug,
                              { mode: room.pinned ? 'unpin' : 'pin' },
                              room.pinned
                                ? `Unpinned /${room.slug}.`
                                : `Pinned /${room.slug} (never expires).`
                            )
                          }
                        >
                          {room.pinned ? 'Unpin' : 'Pin'}
                        </button>
                        <button
                          type="button"
                          className="share-btn share-btn--xs share-btn--danger"
                          onClick={() => setConfirmDeleteSlug(room.slug)}
                        >
                          Del
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {selectedSlug && (
            <aside className="admin-inspector" aria-label="Room inspector">
              <div className="admin-inspector-head">
                <div>
                  <span className="share-kicker">INSPECTOR</span>
                  <h2 className="share-modal-title">/{selectedSlug}</h2>
                </div>
                <div className="admin-row-actions">
                  <a
                    href={`/${selectedSlug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="share-btn share-btn--xs share-btn--ghost"
                  >
                    Open Room
                  </a>
                  <button
                    type="button"
                    className="share-btn share-btn--xs share-btn--ghost"
                    onClick={() => {
                      setSelectedSlug('');
                      setDetail(null);
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>

              {detailLoading || !detail ? (
                <div className="admin-empty">Loading room details...</div>
              ) : (
                <>
                  <div className="admin-inspector-meta">
                    <div className="admin-meta-box">
                      Status
                      <strong>
                        {detail.onlineCount} online ·{' '}
                        {detail.locked ? 'Locked' : 'Open'}
                      </strong>
                    </div>
                    <div className="admin-meta-box">
                      Retention
                      <strong>
                        {detail.pinned
                          ? 'Pinned (never expires)'
                          : detail.expiresAt
                          ? new Date(detail.expiresAt).toLocaleString()
                          : '—'}
                      </strong>
                    </div>
                  </div>

                  <div>
                    <h3 className="admin-section-title">RETENTION &amp; LOCK</h3>
                    <div className="admin-row-actions">
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--ghost"
                        disabled={busyKey === `expiry:${detail.slug}`}
                        onClick={() =>
                          handleExpiryAction(
                            detail.slug,
                            { mode: 'extend', days: 7 },
                            `Extended /${detail.slug} by +7 days.`
                          )
                        }
                      >
                        +7d
                      </button>
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--ghost"
                        disabled={busyKey === `expiry:${detail.slug}`}
                        onClick={() =>
                          handleExpiryAction(
                            detail.slug,
                            { mode: 'extend', days: 30 },
                            `Extended /${detail.slug} by +30 days.`
                          )
                        }
                      >
                        +30d
                      </button>
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--ghost"
                        disabled={busyKey === `expiry:${detail.slug}`}
                        onClick={() =>
                          handleExpiryAction(
                            detail.slug,
                            { mode: 'extend', days: 90 },
                            `Extended /${detail.slug} by +90 days.`
                          )
                        }
                      >
                        +90d
                      </button>
                      <button
                        type="button"
                        className={`share-btn share-btn--xs ${
                          detail.pinned ? 'share-btn--volt' : 'share-btn--ghost'
                        }`}
                        disabled={busyKey === `expiry:${detail.slug}`}
                        onClick={() =>
                          handleExpiryAction(
                            detail.slug,
                            { mode: detail.pinned ? 'unpin' : 'pin' },
                            detail.pinned
                              ? `Unpinned /${detail.slug}.`
                              : `Pinned /${detail.slug} (never expires).`
                          )
                        }
                      >
                        {detail.pinned ? 'Unpin' : 'Pin Forever'}
                      </button>
                    </div>

                    <form
                      className="admin-custom-days"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const days = Number(customDays);
                        if (!Number.isFinite(days) || days < 1 || days > 3650) {
                          showToast('Enter between 1 and 3650 days.', 'error');
                          return;
                        }
                        handleExpiryAction(
                          detail.slug,
                          { mode: 'set_days', days },
                          `Set /${detail.slug} expiry to ${Math.round(days)} days from now.`
                        );
                      }}
                    >
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        className="share-input"
                        value={customDays}
                        onChange={(e) => setCustomDays(e.target.value)}
                      />
                      <button type="submit" className="share-btn share-btn--xs share-btn--ghost">
                        Set Days From Now
                      </button>
                    </form>

                    <div className="admin-row-actions" style={{ marginTop: 10 }}>
                      {detail.locked && (
                        <button
                          type="button"
                          className="share-btn share-btn--xs share-btn--amber"
                          disabled={busyKey === `unlock:${detail.slug}`}
                          onClick={() => handleForceUnlock(detail.slug)}
                        >
                          Force Unlock
                        </button>
                      )}
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--danger"
                        onClick={() => setConfirmDeleteSlug(detail.slug)}
                      >
                        Delete Entire Room
                      </button>
                    </div>
                  </div>

                  <div>
                    <h3 className="admin-section-title">
                      FILES ({detail.files.length})
                    </h3>
                    {detail.files.length === 0 ? (
                      <div className="admin-kpi-sub">No uploaded files.</div>
                    ) : (
                      <div className="share-file-list">
                        {detail.files.map((file) => {
                          const canPreview = isPreviewable(file);
                          return (
                            <div className="share-file-card" key={file.id}>
                              <div className="share-file-info">
                                <div className="share-file-name" title={file.name}>
                                  {file.name}
                                </div>
                                <div className="share-file-meta">
                                  {formatBytes(file.size)} ·{' '}
                                  {new Date(file.uploadedAt).toLocaleString()}
                                </div>
                              </div>
                              <div className="share-file-actions">
                                {canPreview && (
                                  <button
                                    type="button"
                                    className="share-btn share-btn--xs share-btn--ghost"
                                    disabled={busyKey === `preview:${file.id}`}
                                    onClick={() =>
                                      handlePreviewFile(detail.slug, file)
                                    }
                                  >
                                    View
                                  </button>
                                )}
                                <a
                                  href={adminDownloadUrl(detail.slug, file.id)}
                                  download={file.name}
                                  className="share-btn share-btn--xs share-btn--ghost"
                                >
                                  Save
                                </a>
                                <button
                                  type="button"
                                  className="share-btn share-btn--xs share-btn--danger"
                                  disabled={busyKey === `file:${file.id}`}
                                  onClick={() =>
                                    handleDeleteFile(
                                      detail.slug,
                                      file.id,
                                      file.name
                                    )
                                  }
                                >
                                  Del
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="admin-row-actions" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                      <h3 className="admin-section-title" style={{ margin: 0 }}>
                        TEXT CONTENT ({formatBytes(detail.textBytes)})
                      </h3>
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--ghost"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              detail.content || ''
                            );
                            showToast('Copied room text.');
                          } catch {
                            showToast('Clipboard blocked.', 'error');
                          }
                        }}
                      >
                        Copy Text
                      </button>
                    </div>
                    <pre className="admin-text-box">
                      {detail.content || '(empty)'}
                    </pre>
                  </div>
                </>
              )}
            </aside>
          )}
        </section>
          </>
        )}
      </div>

      {confirmDeleteSlug && (
        <div
          className="share-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmDeleteSlug('')}
        >
          <div className="share-modal" onClick={(e) => e.stopPropagation()}>
            <div className="share-modal-kicker">CONFIRM ROOM DELETE</div>
            <h2 className="share-modal-title">/{confirmDeleteSlug}</h2>
            <p className="share-modal-sub">
              Permanently deletes this room, its text history, all uploaded files,
              and disconnects active users.
            </p>
            <div className="share-modal-actions">
              <button
                type="button"
                className="share-btn share-btn--ghost"
                onClick={() => setConfirmDeleteSlug('')}
              >
                Cancel
              </button>
              <button
                type="button"
                className="share-btn share-btn--danger"
                onClick={() => handleDeleteRoom(confirmDeleteSlug)}
              >
                Delete Room
              </button>
            </div>
          </div>
        </div>
      )}

      {preview && (
        <div
          className="share-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreview(null)}
        >
          <div
            className="share-modal share-modal--wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="share-modal-head">
              <span className="share-file-name">{preview.name}</span>
              <button
                type="button"
                className="share-btn share-btn--ghost share-btn--sm"
                onClick={() => setPreview(null)}
              >
                Close
              </button>
            </div>
            {preview.kind === 'image' ? (
              <img
                className="share-preview-img"
                src={preview.objectUrl}
                alt={preview.name}
              />
            ) : (
              <pre className="share-preview-text">{preview.text}</pre>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
