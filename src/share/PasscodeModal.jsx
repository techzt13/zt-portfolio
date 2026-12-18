import { useState } from 'react';

export function PasscodeGate({ slug, onUnlock }) {
  const [passcode, setPasscode] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!passcode) {
      setError('Enter the room passcode.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onUnlock(passcode);
    } catch (err) {
      setError(err.message || 'Wrong passcode.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="share-gate-wrap">
      <form className="share-modal" onSubmit={handleSubmit}>
        <div className="share-modal-kicker">LOCKED ROOM</div>
        <h1 className="share-modal-title">/{slug}</h1>
        <p className="share-modal-sub">
          Enter the passcode to view, edit, or download files from this pad.
        </p>

        <div className="share-input-row">
          <input
            type={show ? 'text' : 'password'}
            className="share-input"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Passcode"
            autoFocus
            autoComplete="off"
          />
          <button
            type="button"
            className="share-btn share-btn--ghost"
            onClick={() => setShow((v) => !v)}
          >
            {show ? 'Hide' : 'Show'}
          </button>
        </div>

        {error && <div className="share-inline-error">{error}</div>}

        <div className="share-modal-actions">
          <button
            type="submit"
            className="share-btn share-btn--volt"
            disabled={busy}
          >
            {busy ? 'Checking...' : 'Unlock'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function LockModal({ slug, locked, onSetLock, onRemoveLock, onClose }) {
  const [passcode, setPasscode] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (passcode.length < 4 || passcode.length > 64) {
      setError('Passcode must be 4 to 64 characters.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSetLock(passcode);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not update passcode.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    setError('');
    try {
      await onRemoveLock();
      onClose();
    } catch (err) {
      setError(err.message || 'Could not remove lock.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="share-modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        className="share-modal"
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="share-modal-kicker">
          {locked ? 'PASSCODE ACTIVE' : 'PROTECT ROOM'}
        </div>
        <h2 className="share-modal-title">/{slug}</h2>
        <p className="share-modal-sub">
          {locked
            ? 'Set a new passcode or remove the lock so anyone with the URL can enter.'
            : 'Require a passcode before anyone can view, edit, or download from this URL.'}
        </p>

        <div className="share-input-row">
          <input
            type={show ? 'text' : 'password'}
            className="share-input"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder={locked ? 'New passcode (4+ chars)' : 'Choose passcode (4+ chars)'}
            autoFocus
            autoComplete="new-password"
          />
          <button
            type="button"
            className="share-btn share-btn--ghost"
            onClick={() => setShow((v) => !v)}
          >
            {show ? 'Hide' : 'Show'}
          </button>
        </div>

        {error && <div className="share-inline-error">{error}</div>}

        <div className="share-modal-actions">
          <button
            type="button"
            className="share-btn share-btn--ghost"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          {locked && (
            <button
              type="button"
              className="share-btn share-btn--danger"
              disabled={busy}
              onClick={handleRemove}
            >
              Remove Lock
            </button>
          )}
          <button
            type="submit"
            className="share-btn share-btn--volt"
            disabled={busy}
          >
            {busy ? 'Saving...' : locked ? 'Change Passcode' : 'Lock Room'}
          </button>
        </div>
      </form>
    </div>
  );
}
