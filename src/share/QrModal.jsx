import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { GO_PUBLIC_ORIGIN } from '../../shared/shortlink.js';

const QR_THEMES = {
  standard: {
    label: 'Standard White',
    color: { dark: '#06070a', light: '#ffffff' },
  },
  volt: {
    label: 'Midnight Volt',
    color: { dark: '#d8ff26', light: '#06070a' },
  },
};

export default function QrModal({ link, onClose, onCopy }) {
  const [theme, setTheme] = useState('standard');
  const [svgMarkup, setSvgMarkup] = useState('');
  const [error, setError] = useState('');
  const [busyPng, setBusyPng] = useState(false);

  const shortUrl = `${GO_PUBLIC_ORIGIN}/${link.slug}`;
  const activeColor = QR_THEMES[theme].color;

  useEffect(() => {
    let cancelled = false;
    setError('');
    QRCode.toString(shortUrl, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'M',
      color: activeColor,
    })
      .then((svg) => {
        if (!cancelled) setSvgMarkup(svg);
      })
      .catch(() => {
        if (!cancelled) setError('Could not generate QR code.');
      });

    return () => {
      cancelled = true;
    };
  }, [shortUrl, activeColor]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleDownloadPng() {
    setBusyPng(true);
    try {
      const dataUrl = await QRCode.toDataURL(shortUrl, {
        width: 1024,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: activeColor,
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${link.slug}-qr.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      setError('Could not export PNG.');
    } finally {
      setBusyPng(false);
    }
  }

  function handleDownloadSvg() {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${link.slug}-qr.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const svgDataUri = svgMarkup
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`
    : '';

  return (
    <div
      className="share-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`QR code for ${link.slug}`}
      onClick={onClose}
    >
      <div
        className="share-modal admin-qr-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="share-modal-head">
          <div>
            <div className="share-modal-kicker">QR CODE</div>
            <h2 className="share-modal-title">go.zacktudor.com/{link.slug}</h2>
          </div>
          <button
            type="button"
            className="share-btn share-btn--ghost share-btn--sm"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        {link.title && <p className="share-modal-sub">{link.title}</p>}

        <div className="admin-qr-themes" role="group" aria-label="QR color theme">
          {Object.entries(QR_THEMES).map(([id, item]) => (
            <button
              key={id}
              type="button"
              className={`admin-pill ${theme === id ? 'is-active' : ''}`}
              onClick={() => setTheme(id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div
          className={`admin-qr-box ${theme === 'volt' ? 'is-volt' : 'is-light'}`}
        >
          {error ? (
            <div className="admin-empty">{error}</div>
          ) : svgDataUri ? (
            <img
              className="admin-qr-img"
              src={svgDataUri}
              alt={`QR code pointing to ${shortUrl}`}
            />
          ) : (
            <div className="admin-empty">Generating...</div>
          )}
        </div>

        <div className="admin-qr-url">{shortUrl}</div>

        <div className="share-modal-actions admin-qr-actions">
          <button
            type="button"
            className="share-btn share-btn--ghost"
            onClick={() => onCopy(shortUrl)}
          >
            Copy URL
          </button>
          <button
            type="button"
            className="share-btn share-btn--ghost"
            disabled={!svgMarkup}
            onClick={handleDownloadSvg}
          >
            Download SVG
          </button>
          <button
            type="button"
            className="share-btn share-btn--volt"
            disabled={busyPng}
            onClick={handleDownloadPng}
          >
            {busyPng ? 'Rendering...' : 'Download PNG'}
          </button>
        </div>
      </div>
    </div>
  );
}
