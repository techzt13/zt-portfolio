import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { generateRandomSlug, normalizeSlug } from '../../shared/slug.js';
import { clearRecentRooms, getRecentRooms } from './api.js';

export default function ShareHome() {
  const navigate = useNavigate();
  const [slugInput, setSlugInput] = useState('');
  const [error, setError] = useState('');
  const [recents, setRecents] = useState(() => getRecentRooms());

  function openSlug(raw) {
    const norm = normalizeSlug(raw);
    if (!norm.ok) {
      setError(norm.error);
      return;
    }
    setError('');
    navigate(`/${norm.slug}`);
  }

  function handleSubmit(e) {
    e.preventDefault();
    openSlug(slugInput);
  }

  return (
    <main className="share-home">
      <div className="share-home-card">
        <div className="share-kicker">SHARE // ZACKTUDOR.COM</div>
        <h1 className="share-home-title">Instant live code &amp; file pad</h1>
        <p className="share-home-sub">
          Type any path to open or create a shared room. Send the URL to edit
          together in real time or drop files.
        </p>

        <form className="share-url-form" onSubmit={handleSubmit}>
          <div className="share-url-field">
            <span className="share-url-prefix">share.zacktudor.com/</span>
            <input
              type="text"
              className="share-url-input"
              value={slugInput}
              onChange={(e) => {
                setSlugInput(e.target.value);
                if (error) setError('');
              }}
              placeholder="notes or script.py"
              autoFocus
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
            />
          </div>
          <div className="share-url-actions">
            <button type="submit" className="share-btn share-btn--volt">
              Open
            </button>
            <button
              type="button"
              className="share-btn share-btn--ghost"
              onClick={() => openSlug(generateRandomSlug())}
            >
              Random
            </button>
          </div>
        </form>

        {error && <div className="share-inline-error">{error}</div>}

        {recents.length > 0 && (
          <section className="share-recents">
            <div className="share-recents-head">
              <span>RECENT IN THIS BROWSER</span>
              <button
                type="button"
                className="share-link-btn"
                onClick={() => {
                  clearRecentRooms();
                  setRecents([]);
                }}
              >
                Clear
              </button>
            </div>
            <div className="share-recents-list">
              {recents.map((item) => (
                <button
                  type="button"
                  key={item}
                  className="share-recent-pill"
                  onClick={() => openSlug(item)}
                >
                  /{item}
                </button>
              ))}
            </div>
          </section>
        )}

        <footer className="share-home-foot">
          Auto-deletes after 7 days inactive · 10 MB max/file · Optional
          passcode lock
        </footer>
      </div>
    </main>
  );
}
