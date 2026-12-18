import { useEffect, useRef, useState } from 'react';
import { deleteFile, downloadUrl, fetchFileBlob, getRoomToken } from './api.js';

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
const MAX_ROOM_BYTES = 25 * 1024 * 1024;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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

export default function FilesPanel({
  slug,
  files,
  uploads,
  onUploadFiles,
  onFilesUpdated,
  onClose,
}) {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [panelError, setPanelError] = useState('');
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    return () => {
      if (preview?.objectUrl) {
        URL.revokeObjectURL(preview.objectUrl);
      }
    };
  }, [preview]);

  const usedBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
  const usedPct = Math.min(100, (usedBytes / MAX_ROOM_BYTES) * 100);

  async function handleDelete(file) {
    setPanelError('');
    setBusyId(file.id);
    try {
      const resp = await deleteFile(slug, file.id);
      if (resp?.files) {
        onFilesUpdated(resp.files, resp.expiresAt);
      }
    } catch (err) {
      setPanelError(err.message || 'Could not delete file.');
    } finally {
      setBusyId('');
    }
  }

  async function handleDownload(file, event) {
    if (!getRoomToken(slug)) {
      return;
    }
    event.preventDefault();
    setPanelError('');
    setBusyId(file.id);
    try {
      const blob = await fetchFileBlob(slug, file.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name || 'download';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setPanelError(err.message || 'Download failed.');
    } finally {
      setBusyId('');
    }
  }

  async function handlePreview(file) {
    const mode = isPreviewable(file);
    if (!mode) return;
    setPanelError('');
    setBusyId(file.id);
    try {
      const blob = await fetchFileBlob(slug, file.id);
      if (mode === 'image') {
        const objectUrl = URL.createObjectURL(blob);
        setPreview({ kind: 'image', name: file.name, objectUrl });
      } else {
        const text = await blob.text();
        setPreview({ kind: 'text', name: file.name, text });
      }
    } catch (err) {
      setPanelError(err.message || 'Preview failed.');
    } finally {
      setBusyId('');
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    setDragOver(false);
    const list = Array.from(event.dataTransfer?.files || []);
    if (list.length > 0) {
      onUploadFiles(list);
    }
  }

  return (
    <aside className="share-files-panel" aria-label="Room files">
      <div className="share-files-head">
        <div>
          <span className="share-files-kicker">FILES // ROOM STORAGE</span>
          <div className="share-files-quota">
            {formatBytes(usedBytes)} / 25 MB ({files.length}/20)
          </div>
        </div>
        <button
          type="button"
          className="share-btn share-btn--ghost share-btn--sm"
          onClick={onClose}
        >
          Close
        </button>
      </div>

      <div className="share-quota-bar" aria-hidden="true">
        <div
          className="share-quota-fill"
          style={{ width: `${usedPct}%` }}
        />
      </div>

      <div
        className={`share-dropzone ${dragOver ? 'is-dragover' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const list = Array.from(e.target.files || []);
            e.target.value = '';
            if (list.length > 0) onUploadFiles(list);
          }}
        />
        <span className="share-dropzone-title">
          Drop files here or click to upload
        </span>
        <span className="share-dropzone-sub">
          Up to 10 MB per file · auto-deletes after 7 days
        </span>
      </div>

      {panelError && <div className="share-inline-error">{panelError}</div>}

      {uploads.length > 0 && (
        <div className="share-upload-list">
          {uploads.map((up) => (
            <div className="share-upload-item" key={up.localId}>
              <div className="share-upload-top">
                <span className="share-file-name" title={up.name}>
                  {up.name}
                </span>
                <span className="share-upload-pct">
                  {up.error
                    ? 'Failed'
                    : `${Math.round((up.progress || 0) * 100)}%`}
                </span>
              </div>
              {up.error ? (
                <div className="share-inline-error">{up.error}</div>
              ) : (
                <div className="share-progress-track">
                  <div
                    className="share-progress-fill"
                    style={{ width: `${Math.round((up.progress || 0) * 100)}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="share-file-list">
        {files.length === 0 ? (
          <div className="share-empty-files">
            No files uploaded to this room yet.
          </div>
        ) : (
          files.map((file) => {
            const previewMode = isPreviewable(file);
            return (
              <div className="share-file-card" key={file.id}>
                <div className="share-file-info">
                  <div className="share-file-name" title={file.name}>
                    {file.name}
                  </div>
                  <div className="share-file-meta">
                    {formatBytes(file.size)} ·{' '}
                    {new Date(file.uploadedAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="share-file-actions">
                  {previewMode && (
                    <button
                      type="button"
                      className="share-btn share-btn--ghost share-btn--xs"
                      disabled={busyId === file.id}
                      onClick={() => handlePreview(file)}
                    >
                      View
                    </button>
                  )}
                  <a
                    className="share-btn share-btn--ghost share-btn--xs"
                    href={downloadUrl(slug, file.id)}
                    download={file.name}
                    onClick={(e) => handleDownload(file, e)}
                  >
                    Save
                  </a>
                  <button
                    type="button"
                    className="share-btn share-btn--danger share-btn--xs"
                    disabled={busyId === file.id}
                    onClick={() => handleDelete(file)}
                    aria-label={`Delete ${file.name}`}
                  >
                    Del
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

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
    </aside>
  );
}
