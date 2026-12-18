import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router-dom';
import CourtPage from './pages/CourtPage.jsx';
import { ToolDetailPage, ToolsPage } from './pages/ToolsPage.jsx';

export default function App() {
  const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:';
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
