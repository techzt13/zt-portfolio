import { useMemo, useState } from 'react';
import {
  GO_PUBLIC_ORIGIN,
  generateShortCode,
  normalizeShortSlug,
  validateTargetUrl,
} from '../../shared/shortlink.js';
import { createLink, deleteLink, updateLink } from './adminApi.js';
import QrModal from './QrModal.jsx';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function formatRelativeTime(ts) {
  if (!ts) return 'Never';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < ONE_DAY_MS) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / ONE_DAY_MS)}d ago`;
}

function formatLinkExpiry(link) {
  if (!link.expiresAt) return 'Never';
  const diff = link.expiresAt - Date.now();
  if (diff <= 0) return 'Expired';
  const hours = Math.floor(diff / 3_600_000);
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  if (days > 0) return `${days}d ${remHours}h`;
  return `${Math.max(1, hours)}h left`;
}

function truncateUrl(url, max = 46) {
  const clean = url.replace(/^https?:\/\//i, '');
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function StatusBadge({ link }) {
  if (link.status === 'active') {
    return <span className="admin-badge admin-badge--volt">ACTIVE</span>;
  }
  if (link.status === 'paused') {
    return <span className="admin-badge">PAUSED</span>;
  }
  if (link.status === 'expired') {
    return <span className="admin-badge admin-badge--danger">EXPIRED</span>;
  }
  return <span className="admin-badge admin-badge--amber">LIMIT</span>;
}

export default function ShortLinksTab({ links, stats, onRefresh, showToast }) {
  const [targetUrl, setTargetUrl] = useState('');
  const [slugInput, setSlugInput] = useState('');
  const [title, setTitle] = useState('');
  const [expiryMode, setExpiryMode] = useState('never');
  const [customDays, setCustomDays] = useState('14');
  const [maxClicks, setMaxClicks] = useState('');
  const [passcode, setPasscode] = useState('');
  const [creating, setCreating] = useState(false);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [busySlug, setBusySlug] = useState('');

  const [qrLink, setQrLink] = useState(null);
  const [confirmDeleteLink, setConfirmDeleteLink] = useState(null);

  const [editing, setEditing] = useState(null);
  const [editTargetUrl, setEditTargetUrl] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editMaxClicks, setEditMaxClicks] = useState('');
  const [editExpiryMode, setEditExpiryMode] = useState('keep');
  const [editCustomDays, setEditCustomDays] = useState('14');
  const [editPasscode, setEditPasscode] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  async function handleCopyUrl(url) {
    try {
      await navigator.clipboard.writeText(url);
      showToast(`Copied ${url}`);
    } catch {
      showToast('Clipboard blocked.', 'error');
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    const urlCheck = validateTargetUrl(targetUrl);
    if (!urlCheck.ok) {
      showToast(urlCheck.error, 'error');
      return;
    }

    let finalSlug = '';
    if (slugInput.trim()) {
      const slugCheck = normalizeShortSlug(slugInput);
      if (!slugCheck.ok) {
        showToast(slugCheck.error, 'error');
        return;
      }
      finalSlug = slugCheck.slug;
    }

    let expiresDays = null;
    if (expiryMode === '1' || expiryMode === '7' || expiryMode === '30') {
      expiresDays = Number(expiryMode);
    } else if (expiryMode === 'custom') {
      const parsed = Number(customDays);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 3650) {
        showToast('Enter between 1 and 3650 expiry days.', 'error');
        return;
      }
      expiresDays = parsed;
    }

    let maxClicksVal = null;
    if (maxClicks.trim()) {
      const n = Number(maxClicks);
      if (!Number.isInteger(n) || n < 1 || n > 1_000_000) {
        showToast('Max clicks must be a whole number (1–1,000,000).', 'error');
        return;
      }
      maxClicksVal = n;
    }

    if (passcode && (passcode.length < 4 || passcode.length > 64)) {
      showToast('Passcode must be between 4 and 64 characters.', 'error');
      return;
    }

    setCreating(true);
    try {
      const payload = {
        targetUrl: urlCheck.url,
        title: title.trim(),
        expiresDays,
        maxClicks: maxClicksVal,
      };
      if (finalSlug) payload.slug = finalSlug;
      if (passcode) payload.passcode = passcode;

      const res = await createLink(payload);
      setTargetUrl('');
      setSlugInput('');
      setTitle('');
      setExpiryMode('never');
      setMaxClicks('');
      setPasscode('');
      await onRefresh();
      if (res?.link) {
        showToast(`Created ${GO_PUBLIC_ORIGIN}/${res.link.slug}`);
        setQrLink(res.link);
      }
    } catch (err) {
      showToast(err.message || 'Could not create link.', 'error');
    } finally {
      setCreating(false);
    }
  }

  async function handleTogglePause(link) {
    setBusySlug(link.slug);
    try {
      const nextEnabled = !link.enabled;
      await updateLink(link.slug, { enabled: nextEnabled });
      await onRefresh();
      showToast(
        nextEnabled
          ? `Resumed /${link.slug}.`
          : `Paused /${link.slug}.`
      );
    } catch (err) {
      showToast(err.message || 'Could not update link status.', 'error');
    } finally {
      setBusySlug('');
    }
  }

  async function handleDelete(link) {
    setConfirmDeleteLink(null);
    setBusySlug(link.slug);
    try {
      await deleteLink(link.slug);
      await onRefresh();
      showToast(`Deleted /${link.slug}.`);
    } catch (err) {
      showToast(err.message || 'Could not delete link.', 'error');
    } finally {
      setBusySlug('');
    }
  }

  function openEdit(link) {
    setEditing(link);
    setEditTargetUrl(link.targetUrl);
    setEditTitle(link.title || '');
    setEditMaxClicks(link.maxClicks === null ? '' : String(link.maxClicks));
    setEditExpiryMode('keep');
    setEditCustomDays('14');
    setEditPasscode('');
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editing) return;

    const urlCheck = validateTargetUrl(editTargetUrl);
    if (!urlCheck.ok) {
      showToast(urlCheck.error, 'error');
      return;
    }

    let maxClicksVal = null;
    if (editMaxClicks.trim()) {
      const n = Number(editMaxClicks);
      if (!Number.isInteger(n) || n < 1 || n > 1_000_000) {
        showToast('Max clicks must be a whole number (1–1,000,000).', 'error');
        return;
      }
      maxClicksVal = n;
    }

    const payload = {
      targetUrl: urlCheck.url,
      title: editTitle.trim(),
      maxClicks: maxClicksVal,
    };

    if (editExpiryMode === 'never') {
      payload.expiresDays = null;
    } else if (
      editExpiryMode === '1' ||
      editExpiryMode === '7' ||
      editExpiryMode === '30'
    ) {
      payload.expiresDays = Number(editExpiryMode);
    } else if (editExpiryMode === 'custom') {
      const d = Number(editCustomDays);
      if (!Number.isFinite(d) || d <= 0 || d > 3650) {
        showToast('Enter between 1 and 3650 expiry days.', 'error');
        return;
      }
      payload.expiresDays = d;
    }

    if (editPasscode) {
      if (editPasscode.length < 4 || editPasscode.length > 64) {
        showToast('Passcode must be between 4 and 64 characters.', 'error');
        return;
      }
      payload.passcode = editPasscode;
    }

    setSavingEdit(true);
    try {
      await updateLink(editing.slug, payload);
      setEditing(null);
      await onRefresh();
      showToast(`Updated /${editing.slug}.`);
    } catch (err) {
      showToast(err.message || 'Could not update link.', 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleRemoveLock() {
    if (!editing) return;
    setSavingEdit(true);
    try {
      const res = await updateLink(editing.slug, { passcode: '' });
      if (res?.link) setEditing(res.link);
      await onRefresh();
      showToast(`Removed passcode lock on /${editing.slug}.`);
    } catch (err) {
      showToast(err.message || 'Could not remove lock.', 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleResetClicks() {
    if (!editing) return;
    setSavingEdit(true);
    try {
      const res = await updateLink(editing.slug, { resetClicks: true });
      if (res?.link) setEditing(res.link);
      await onRefresh();
      showToast(`Reset click count for /${editing.slug}.`);
    } catch (err) {
      showToast(err.message || 'Could not reset clicks.', 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  const visibleLinks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = links.filter((link) => {
      if (q) {
        const matchSlug = link.slug.toLowerCase().includes(q);
        const matchTitle = (link.title || '').toLowerCase().includes(q);
        const matchTarget = link.targetUrl.toLowerCase().includes(q);
        if (!matchSlug && !matchTitle && !matchTarget) return false;
      }
      if (filter === 'active') return link.status === 'active';
      if (filter === 'locked') return link.locked;
      if (filter === 'paused') return link.status === 'paused';
      if (filter === 'inactive') {
        return link.status === 'expired' || link.status === 'limit_reached';
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'clicks') return b.clicks - a.clicks;
      if (sortBy === 'lastClicked') {
        return (b.lastClickedAt || 0) - (a.lastClickedAt || 0);
      }
      if (sortBy === 'slug') return a.slug.localeCompare(b.slug);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });

    return list;
  }, [links, search, filter, sortBy]);

  return (
    <>
      <section className="admin-kpis" aria-label="Short link stats">
        <div className="admin-kpi">
          <span className="admin-kpi-label">SHORT LINKS</span>
          <div className="admin-kpi-value">{stats.linkCount}</div>
          <span className="admin-kpi-sub">
            {stats.activeCount} active · {stats.lockedCount} locked
          </span>
        </div>

        <div className="admin-kpi">
          <span className="admin-kpi-label">TOTAL CLICKS</span>
          <div className="admin-kpi-value">{stats.totalClicks}</div>
          <span className="admin-kpi-sub">across all go links</span>
        </div>

        <div className="admin-kpi">
          <span className="admin-kpi-label">SHORT DOMAIN</span>
          <div className="admin-kpi-value admin-kpi-value--sm">
            go.zacktudor.com
          </div>
          <span className="admin-kpi-sub">public redirect · admin create</span>
        </div>

        <div className="admin-kpi">
          <span className="admin-kpi-label">PAUSED / STOPPED</span>
          <div className="admin-kpi-value">{stats.inactiveCount}</div>
          <span className="admin-kpi-sub">
            {stats.pausedCount} paused · rest expired or limit hit
          </span>
        </div>
      </section>

      <section className="admin-create-card" aria-label="Create short link">
        <div className="admin-section-title" style={{ marginBottom: 10 }}>
          NEW SHORT LINK
        </div>
        <form onSubmit={handleCreate} className="admin-create-form">
          <div className="admin-create-primary">
            <input
              type="url"
              className="share-input admin-create-url"
              placeholder="Destination URL (https://...)"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              required
            />
            <div className="admin-slug-prefix-wrap">
              <span className="admin-slug-prefix">go.zacktudor.com/</span>
              <input
                type="text"
                className="admin-slug-input"
                placeholder="custom-slug"
                value={slugInput}
                onChange={(e) => setSlugInput(e.target.value)}
                aria-label="Custom short link slug"
              />
              <button
                type="button"
                className="share-btn share-btn--xs share-btn--ghost"
                onClick={() => setSlugInput(generateShortCode(6))}
              >
                Random
              </button>
            </div>
            <button
              type="submit"
              className="share-btn share-btn--volt admin-create-submit"
              disabled={creating}
            >
              {creating ? 'Creating...' : 'Create Link'}
            </button>
          </div>

          <div className="admin-create-options">
            <label className="admin-field">
              <span>Label (optional)</span>
              <input
                type="text"
                className="share-input"
                placeholder="e.g. GitHub profile"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
              />
            </label>

            <label className="admin-field">
              <span>Expiry</span>
              <div className="admin-inline-pair">
                <select
                  className="share-select"
                  value={expiryMode}
                  onChange={(e) => setExpiryMode(e.target.value)}
                  style={{ flex: 1 }}
                >
                  <option value="never">Never</option>
                  <option value="1">1 day</option>
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="custom">Custom days</option>
                </select>
                {expiryMode === 'custom' && (
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    className="share-input"
                    value={customDays}
                    onChange={(e) => setCustomDays(e.target.value)}
                    style={{ width: 78 }}
                    aria-label="Custom expiry days"
                  />
                )}
              </div>
            </label>

            <label className="admin-field">
              <span>Max Clicks</span>
              <input
                type="number"
                min={1}
                max={1000000}
                className="share-input"
                placeholder="Unlimited"
                value={maxClicks}
                onChange={(e) => setMaxClicks(e.target.value)}
              />
            </label>

            <label className="admin-field">
              <span>Passcode Lock</span>
              <input
                type="password"
                className="share-input"
                placeholder="Optional (4+ chars)"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                autoComplete="new-password"
              />
            </label>
          </div>
        </form>
      </section>

      <section className="admin-toolbar">
        <div className="admin-toolbar-group">
          <input
            type="search"
            className="share-input admin-search"
            placeholder="Search slug, label, or URL..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="admin-filter-pills">
            {[
              ['all', 'All'],
              ['active', 'Active'],
              ['locked', 'Locked'],
              ['paused', 'Paused'],
              ['inactive', 'Expired / Limit'],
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
        </div>

        <select
          aria-label="Sort short links"
          className="share-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
        >
          <option value="newest">Newest First</option>
          <option value="clicks">Most Clicks</option>
          <option value="lastClicked">Recently Clicked</option>
          <option value="slug">Slug A–Z</option>
        </select>
      </section>

      <section className="admin-table-card">
        {visibleLinks.length === 0 ? (
          <div className="admin-empty">
            {links.length === 0
              ? 'No short links yet. Paste a destination URL above to create your first go.zacktudor.com link.'
              : 'No short links match the current filter.'}
          </div>
        ) : (
          <>
            <div className="admin-table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Short Link</th>
                    <th>Destination</th>
                    <th>Clicks</th>
                    <th>Last Click</th>
                    <th>Expires</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLinks.map((link) => {
                    const shortUrl = `${GO_PUBLIC_ORIGIN}/${link.slug}`;
                    return (
                      <tr key={link.slug}>
                        <td>
                          <div className="admin-room-cell">
                            <span className="admin-room-slug">/{link.slug}</span>
                            {link.title && (
                              <span className="admin-kpi-sub">{link.title}</span>
                            )}
                            <div className="admin-badges">
                              <StatusBadge link={link} />
                              {link.locked && (
                                <span className="admin-badge admin-badge--amber">
                                  LOCKED
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          <a
                            href={link.targetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="admin-url-cell"
                            title={link.targetUrl}
                          >
                            {truncateUrl(link.targetUrl)}
                          </a>
                        </td>
                        <td className="admin-mono">
                          {link.clicks}
                          {link.maxClicks !== null ? ` / ${link.maxClicks}` : ''}
                        </td>
                        <td className="admin-muted">
                          {formatRelativeTime(link.lastClickedAt)}
                        </td>
                        <td className="admin-muted">
                          {formatLinkExpiry(link)}
                        </td>
                        <td>
                          <div className="admin-row-actions">
                            <button
                              type="button"
                              className="share-btn share-btn--xs share-btn--ghost"
                              onClick={() => handleCopyUrl(shortUrl)}
                            >
                              Copy
                            </button>
                            <button
                              type="button"
                              className="share-btn share-btn--xs share-btn--volt"
                              onClick={() => setQrLink(link)}
                            >
                              QR
                            </button>
                            <button
                              type="button"
                              className="share-btn share-btn--xs share-btn--ghost"
                              onClick={() => openEdit(link)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="share-btn share-btn--xs share-btn--ghost"
                              disabled={busySlug === link.slug}
                              onClick={() => handleTogglePause(link)}
                            >
                              {link.enabled ? 'Pause' : 'Resume'}
                            </button>
                            <button
                              type="button"
                              className="share-btn share-btn--xs share-btn--danger"
                              disabled={busySlug === link.slug}
                              onClick={() => setConfirmDeleteLink(link)}
                            >
                              Del
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="admin-mobile-list">
              {visibleLinks.map((link) => {
                const shortUrl = `${GO_PUBLIC_ORIGIN}/${link.slug}`;
                return (
                  <div className="admin-mobile-card" key={link.slug}>
                    <div className="admin-room-cell">
                      <span className="admin-room-slug">/{link.slug}</span>
                      {link.title && (
                        <span className="admin-kpi-sub">{link.title}</span>
                      )}
                      <a
                        href={link.targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="admin-url-cell"
                      >
                        {truncateUrl(link.targetUrl, 38)}
                      </a>
                      <div className="admin-badges">
                        <StatusBadge link={link} />
                        {link.locked && (
                          <span className="admin-badge admin-badge--amber">
                            LOCKED
                          </span>
                        )}
                        <span className="admin-badge">
                          {link.clicks}
                          {link.maxClicks !== null ? `/${link.maxClicks}` : ''}{' '}
                          {link.clicks === 1 && link.maxClicks === null ? 'click' : 'clicks'}
                        </span>
                        <span className="admin-badge">
                          {formatLinkExpiry(link)}
                        </span>
                      </div>
                    </div>
                    <div className="admin-row-actions">
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--ghost"
                        onClick={() => handleCopyUrl(shortUrl)}
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--volt"
                        onClick={() => setQrLink(link)}
                      >
                        QR
                      </button>
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--ghost"
                        onClick={() => openEdit(link)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--ghost"
                        disabled={busySlug === link.slug}
                        onClick={() => handleTogglePause(link)}
                      >
                        {link.enabled ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        className="share-btn share-btn--xs share-btn--danger"
                        disabled={busySlug === link.slug}
                        onClick={() => setConfirmDeleteLink(link)}
                      >
                        Del
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {qrLink && (
        <QrModal
          link={qrLink}
          onClose={() => setQrLink(null)}
          onCopy={handleCopyUrl}
        />
      )}

      {editing && (
        <div
          className="share-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditing(null)}
        >
          <div
            className="share-modal admin-edit-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="share-modal-head">
              <div>
                <div className="share-modal-kicker">EDIT SHORT LINK</div>
                <h2 className="share-modal-title">/{editing.slug}</h2>
              </div>
              <button
                type="button"
                className="share-btn share-btn--ghost share-btn--sm"
                onClick={() => setEditing(null)}
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="admin-edit-form">
              <label className="admin-field">
                <span>Destination URL</span>
                <input
                  type="url"
                  className="share-input"
                  value={editTargetUrl}
                  onChange={(e) => setEditTargetUrl(e.target.value)}
                  required
                />
              </label>

              <label className="admin-field">
                <span>Label</span>
                <input
                  type="text"
                  className="share-input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={120}
                />
              </label>

              <div className="admin-edit-pair">
                <label className="admin-field">
                  <span>Max Clicks (blank = unlimited)</span>
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    className="share-input"
                    placeholder="Unlimited"
                    value={editMaxClicks}
                    onChange={(e) => setEditMaxClicks(e.target.value)}
                  />
                </label>

                <label className="admin-field">
                  <span>Expiry</span>
                  <div className="admin-inline-pair">
                    <select
                      className="share-select"
                      value={editExpiryMode}
                      onChange={(e) => setEditExpiryMode(e.target.value)}
                      style={{ flex: 1 }}
                    >
                      <option value="keep">
                        Keep ({formatLinkExpiry(editing)})
                      </option>
                      <option value="never">Never expire</option>
                      <option value="1">1 day from now</option>
                      <option value="7">7 days from now</option>
                      <option value="30">30 days from now</option>
                      <option value="custom">Custom days</option>
                    </select>
                    {editExpiryMode === 'custom' && (
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        className="share-input"
                        value={editCustomDays}
                        onChange={(e) => setEditCustomDays(e.target.value)}
                        style={{ width: 78 }}
                      />
                    )}
                  </div>
                </label>
              </div>

              <label className="admin-field">
                <span>
                  {editing.locked
                    ? 'Replace Passcode (leave blank to keep current)'
                    : 'Set Passcode Lock (optional, 4+ chars)'}
                </span>
                <input
                  type="password"
                  className="share-input"
                  placeholder={editing.locked ? 'New passcode...' : 'Optional passcode'}
                  value={editPasscode}
                  onChange={(e) => setEditPasscode(e.target.value)}
                  autoComplete="new-password"
                />
              </label>

              <div className="admin-edit-utilities">
                <button
                  type="button"
                  className="share-btn share-btn--xs share-btn--ghost"
                  disabled={savingEdit}
                  onClick={handleResetClicks}
                >
                  Reset Clicks ({editing.clicks})
                </button>
                {editing.locked && (
                  <button
                    type="button"
                    className="share-btn share-btn--xs share-btn--amber"
                    disabled={savingEdit}
                    onClick={handleRemoveLock}
                  >
                    Remove Passcode Lock
                  </button>
                )}
              </div>

              <div className="share-modal-actions">
                <button
                  type="button"
                  className="share-btn share-btn--ghost"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="share-btn share-btn--volt"
                  disabled={savingEdit}
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDeleteLink && (
        <div
          className="share-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmDeleteLink(null)}
        >
          <div className="share-modal" onClick={(e) => e.stopPropagation()}>
            <div className="share-modal-kicker">CONFIRM LINK DELETE</div>
            <h2 className="share-modal-title">
              go.zacktudor.com/{confirmDeleteLink.slug}
            </h2>
            <p className="share-modal-sub">
              Permanently removes this short link and its click count.
            </p>
            <div className="share-modal-actions">
              <button
                type="button"
                className="share-btn share-btn--ghost"
                onClick={() => setConfirmDeleteLink(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="share-btn share-btn--danger"
                onClick={() => handleDelete(confirmDeleteLink)}
              >
                Delete Link
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
