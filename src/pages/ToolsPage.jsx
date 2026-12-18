import { Link, useParams } from 'react-router-dom';
import { TOOLS } from '../tools/registry.js';

export function ToolsPage() {
  return (
    <main className="tools-shell">
      <div className="tools-wrap">
        <nav className="tools-nav" aria-label="Tools Navigation">
          <Link to="/" className="tools-link">
            ← Back to 3D Court
          </Link>
          <a
            href="https://github.com/techzt13/ToolBox"
            target="_blank"
            rel="noopener noreferrer"
            className="tools-link"
          >
            GitHub // ToolBox
          </a>
        </nav>

        <header className="tools-header">
          <span className="tools-kicker">ZACK TUDOR // TOOLS</span>
          <h1 className="tools-h1">Browser Tools &amp; Utilities</h1>
          <p className="tools-sub">
            Modular tools added to <code>src/tools/registry.js</code> render directly under{' '}
            <code>/tools/&lt;slug&gt;</code> while keeping the main 3D court untouched.
          </p>
        </header>

        <section className="tools-grid" aria-label="Registered Tools">
          {TOOLS.length > 0 ? (
            TOOLS.map((tool) => (
              <Link key={tool.slug} to={`/tools/${tool.slug}`} className="tool-card">
                <div>
                  <span className="tool-card__tag">{tool.tag}</span>
                  <h2 className="tool-card__title">{tool.name}</h2>
                  <p className="tool-card__desc">{tool.summary}</p>
                </div>
                <span className="tool-card__tag">OPEN TOOL -&gt;</span>
              </Link>
            ))
          ) : (
            <div className="tool-card">
              <div>
                <span className="tool-card__tag">READY TO EXTEND</span>
                <h2 className="tool-card__title">ToolBox Hub</h2>
                <p className="tool-card__desc">
                  This route is wired for standalone tools. Drop a React component into{' '}
                  <code>src/tools/</code> and add an entry to <code>TOOLS</code> in{' '}
                  <code>src/tools/registry.js</code> to publish it here.
                </p>
              </div>
              <a
                href="https://github.com/techzt13/ToolBox"
                target="_blank"
                rel="noopener noreferrer"
                className="tools-link"
                style={{ width: 'fit-content' }}
              >
                View existing utilities on GitHub -&gt;
              </a>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export function ToolDetailPage() {
  const { slug } = useParams();
  const tool = TOOLS.find((t) => t.slug === slug);

  if (!tool) {
    return (
      <main className="tools-shell">
        <div className="tools-wrap">
          <nav className="tools-nav" aria-label="Tools Navigation">
            <Link to="/tools" className="tools-link">
              ← All Tools
            </Link>
            <Link to="/" className="tools-link">
              3D Court
            </Link>
          </nav>
          <div className="tool-panel">
            <span className="tool-card__tag">404 // ROUTE</span>
            <h1 className="tools-h1">Tool not found</h1>
            <p className="tools-sub">
              No tool is registered under <code>/tools/{slug}</code> yet.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const ToolComponent = tool.component;
  return (
    <main className="tools-shell">
      <div className="tools-wrap">
        <nav className="tools-nav" aria-label="Tools Navigation">
          <Link to="/tools" className="tools-link">
            ← All Tools
          </Link>
          <Link to="/" className="tools-link">
            3D Court
          </Link>
        </nav>
        <header className="tools-header">
          <span className="tools-kicker">{tool.tag}</span>
          <h1 className="tools-h1">{tool.name}</h1>
          <p className="tools-sub">{tool.summary}</p>
        </header>
        <section className="tool-panel">
          <ToolComponent />
        </section>
      </div>
    </main>
  );
}
