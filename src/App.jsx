import { Suspense, lazy } from 'react';
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router-dom';
import { isShareHost } from './share/isShareHost.js';

const CourtPage = lazy(() => import('./pages/CourtPage.jsx'));
const ToolsPage = lazy(() =>
  import('./pages/ToolsPage.jsx').then((m) => ({ default: m.ToolsPage }))
);
const ToolDetailPage = lazy(() =>
  import('./pages/ToolsPage.jsx').then((m) => ({ default: m.ToolDetailPage }))
);
const ShareApp = lazy(() => import('./share/ShareApp.jsx'));

const shareFallbackStyle = {
  minHeight: '100dvh',
  display: 'grid',
  placeItems: 'center',
  background: '#06070a',
  color: '#98a2b3',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: '13px',
};

const courtFallbackStyle = {
  position: 'fixed',
  inset: 0,
  background: '#06070a',
};

export default function App() {
  if (isShareHost()) {
    return (
      <Suspense fallback={<div style={shareFallbackStyle}>Loading share...</div>}>
        <ShareApp />
      </Suspense>
    );
  }

  const isFileProtocol =
    typeof window !== 'undefined' && window.location.protocol === 'file:';
  const Router = isFileProtocol ? MemoryRouter : BrowserRouter;

  return (
    <Router>
      <Suspense fallback={<div style={courtFallbackStyle} />}>
        <Routes>
          <Route path="/" element={<CourtPage />} />
          <Route path="/tools" element={<ToolsPage />} />
          <Route path="/tools/:slug" element={<ToolDetailPage />} />
          <Route path="*" element={<CourtPage />} />
        </Routes>
      </Suspense>
    </Router>
  );
}
