import { useEffect, useRef, useState } from 'react';
import { mountCourt } from '../court/mountCourt.js';

export default function CourtPage() {
  const canvasRef = useRef(null);
  const apiRef = useRef(null);
  const toastTimerRef = useRef(null);

  const [loaded, setLoaded] = useState(false);
  const [station, setStation] = useState('overview');
  const [projects, setProjects] = useState([]);
  const [activeProjectIdx, setActiveProjectIdx] = useState(0);
  const [overclock, setOverclock] = useState(false);
  const [sfxOn, setSfxOn] = useState(false);
  const [hoverTip, setHoverTip] = useState({ visible: false, text: '', x: 0, y: 0 });
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const api = mountCourt(canvas, {
      onLoaded: () => setLoaded(true),
      onStationChange: (st, visibleProjs, activeIdx) => {
        setStation(st);
        if (visibleProjs) setProjects(visibleProjs);
        if (typeof activeIdx === 'number') setActiveProjectIdx(activeIdx);
      },
      onProjectsChange: (visibleProjs, activeIdx) => {
        setProjects(visibleProjs);
        setActiveProjectIdx(activeIdx);
      },
      onOverclockChange: (val) => setOverclock(val),
      onSfxChange: (val) => setSfxOn(val),
      onHoverTip: (tip) => setHoverTip((prev) => ({ ...prev, ...tip })),
      onToast: (msg) => {
        setToastMsg(msg);
        setToastVisible(true);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => {
          setToastVisible(false);
        }, 2600);
      },
    });

    apiRef.current = api;

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      api.dispose();
      apiRef.current = null;
    };
  }, []);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText('zackt.atp@gmail.com');
      setToastMsg('Copied zackt.atp@gmail.com');
      setToastVisible(true);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToastVisible(false), 2600);
    } catch {
      window.location.href = 'mailto:zackt.atp@gmail.com';
    }
  };

  const activeProj = projects[activeProjectIdx];

  return (
    <main className="court-shell">
      <canvas
        id="courtCanvas"
        ref={canvasRef}
        aria-label="Interactive 3D Night Court Portfolio"
      />

      <div id="loader" className={`loader${loaded ? ' is-done' : ''}`} role="status" aria-live="polite">
        <div className="loader__card">
          <div className="loader__mark">ZT // 01</div>
          <div className="loader__text">INITIALIZING COURT RIG</div>
          <div className="loader__bar">
            <span className="loader__fill" />
          </div>
        </div>
      </div>

      <header className="hud-top">
        <div className="hud-brand">
          <span className="hud-kicker">COURT 01 // HK</span>
          <h1 className="hud-title">Zack Tudor</h1>
        </div>
        <div className="hud-hint" aria-hidden="true">
          Drag to orbit · Scroll to zoom · Click stations
        </div>
      </header>

      <div
        id="hoverTip"
        className={`hover-tip${hoverTip.visible ? ' is-visible' : ''}`}
        style={hoverTip.visible ? { left: `${hoverTip.x}px`, top: `${hoverTip.y}px` } : undefined}
        aria-hidden="true"
      >
        {hoverTip.text}
      </div>

      <div
        id="toast"
        className={`toast${toastVisible ? ' is-show' : ''}`}
        role="status"
        aria-live="polite"
      >
        {toastMsg}
      </div>

      <div className="hud-bottom">
        <div id="contextBar" className="context-bar" hidden={station === 'overview'}>
          {station === 'projects' &&
            projects.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                className={`ctx-btn${idx === activeProjectIdx ? ' is-active' : ''}`}
                onClick={() => apiRef.current?.setProjectTab(idx)}
              >
                {p.tab}
              </button>
            ))}

          {station === 'projects' && activeProj && (
            <a
              className="ctx-btn"
              href={activeProj.ctaUrl}
              target={activeProj.ctaUrl.startsWith('mailto:') ? undefined : '_blank'}
              rel={activeProj.ctaUrl.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
            >
              {activeProj.ctaLabel}
            </a>
          )}

          {station === 'about' && (
            <span className="ctx-note">Hardware Bench · Bits &amp; Boards Founder · HK Hacks 2026 #3</span>
          )}

          {station === 'arcade' && (
            <>
              <button
                type="button"
                className="ctx-btn is-active"
                onClick={() => apiRef.current?.startArcade()}
              >
                Serve / Restart
              </button>
              <span className="ctx-note">Move cursor on screen or press A / D or Arrows</span>
            </>
          )}

          {station === 'contact' && (
            <>
              <button type="button" className="ctx-btn is-active" onClick={handleCopyEmail}>
                Copy zackt.atp@gmail.com
              </button>
              <a
                className="ctx-btn"
                href="https://github.com/techzt13"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub @techzt13
              </a>
              <a
                className="ctx-btn"
                href="https://bitsandboards.xyz"
                target="_blank"
                rel="noopener noreferrer"
              >
                bitsandboards.xyz
              </a>
            </>
          )}

          {station !== 'overview' && (
            <button
              type="button"
              className="ctx-btn"
              onClick={() => apiRef.current?.navigateTo('overview')}
            >
              Back to Court
            </button>
          )}
        </div>

        <nav className="hud-dock" aria-label="Station Navigation">
          {['overview', 'projects', 'about', 'arcade', 'contact'].map((st) => (
            <button
              key={st}
              type="button"
              className={`dock-btn${station === st ? ' is-active' : ''}`}
              data-station={st}
              onClick={() => apiRef.current?.navigateTo(st)}
            >
              {st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
          <span className="dock-sep" aria-hidden="true" />
          <button
            type="button"
            className={`dock-btn dock-btn--volt${overclock ? ' is-overclock' : ''}`}
            id="matchPointBtn"
            aria-pressed={overclock}
            onClick={() => apiRef.current?.toggleOverclock()}
          >
            Match Point
          </button>
          <button
            type="button"
            className="dock-btn"
            id="volleyBtn"
            title="Fire ball volley (B)"
            onClick={() => apiRef.current?.triggerVolley(8)}
          >
            Volley
          </button>
          <button
            type="button"
            className={`dock-btn${sfxOn ? ' is-active' : ''}`}
            id="sfxBtn"
            aria-pressed={sfxOn}
            onClick={() => apiRef.current?.toggleSfx()}
          >
            {sfxOn ? 'SFX: On' : 'SFX: Off'}
          </button>
        </nav>
      </div>
    </main>
  );
}
