import { Suspense, lazy } from 'react';
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router-dom';
import CourtPage from './pages/CourtPage.jsx';
import { ToolDetailPage, ToolsPage } from './pages/ToolsPage.jsx';
import { isShareHost } from './share/isShareHost.js';

const ShareApp = lazy(() => import('./share/ShareApp.jsx'));

export default function App() {
  if (isShareHost()) {
    return (
      <Suspense fallback={<div className="share-boot">Loading share...</div>}>
        <ShareApp />
      </Suspense>
    );
  }

  const isFileProtocol =
    typeof window !== 'undefined' && window.location.protocol === 'file:';
  const Router = isFileProtocol ? MemoryRouter : BrowserRouter;

  return (
    <Router>
      <Routes>
        <Route path="/" element={<CourtPage />} />
        <Route path="/tools" element={<ToolsPage />} />
        <Route path="/tools/:slug" element={<ToolDetailPage />} />
        <Route path="*" element={<CourtPage />} />
      </Routes>
    </Router>
  );
}
