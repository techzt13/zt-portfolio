import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import ShareHome from './ShareHome.jsx';
import ShareRoomPage from './ShareRoomPage.jsx';
import './share.css';

const AdminPage = lazy(() => import('./AdminPage.jsx'));

const adminFallbackStyle = {
  minHeight: '100dvh',
  display: 'grid',
  placeItems: 'center',
  background: '#06070a',
  color: '#98a2b3',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: '13px',
};

export default function ShareApp() {
  useEffect(() => {
    let meta = document.querySelector('meta[name="robots"]');
    const created = !meta;
    const prevContent = meta ? meta.getAttribute('content') : null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex, nofollow');
    document.title = 'share.zacktudor.com';

    return () => {
      if (created) {
        meta.remove();
      } else if (prevContent !== null) {
        meta.setAttribute('content', prevContent);
      }
    };
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<ShareHome />} />
        <Route
          path="/_admin"
          element={
            <Suspense fallback={<div style={adminFallbackStyle}>Loading admin...</div>}>
              <AdminPage />
            </Suspense>
          }
        />
        <Route
          path="/_admin/*"
          element={
            <Suspense fallback={<div style={adminFallbackStyle}>Loading admin...</div>}>
              <AdminPage />
            </Suspense>
          }
        />
        <Route path="/*" element={<ShareRoomPage />} />
      </Routes>
    </BrowserRouter>
  );
}
