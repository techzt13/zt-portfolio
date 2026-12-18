import { useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import ShareHome from './ShareHome.jsx';
import ShareRoomPage from './ShareRoomPage.jsx';
import './share.css';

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
        <Route path="/*" element={<ShareRoomPage />} />
      </Routes>
    </BrowserRouter>
  );
}
