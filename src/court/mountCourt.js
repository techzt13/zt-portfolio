import * as THREE from 'three';
import { createEnvironment } from './environment.js';
import { createCourt } from './court.js';
import { createArcadeGame } from './arcadeGame.js';
import { createStations } from './stations.js';
import { createCameraRig } from './camera.js';
import { createSfx } from './sfx.js';

export function mountCourt(canvas, callbacks = {}) {
  const {
    onLoaded,
    onStationChange,
    onProjectsChange,
    onOverclockChange,
    onSfxChange,
    onHoverTip,
    onToast,
  } = callbacks;

  let disposed = false;
  let rafId = null;
  let overclockActive = false;

  const sfx = createSfx();
  const env = createEnvironment(canvas);
  const court = createCourt({ scene: env.scene, maxAniso: env.maxAniso });

  const arcadeGame = createArcadeGame({
    onHit: () => sfx.playPongHit(310),
    onWall: () => sfx.playPongHit(190),
    onPoint: (won) => sfx.playClick(won ? 1040 : 420),
  });

  let cameraRig = null;
  let stations = null;

  const emitToast = (msg) => {
    if (!disposed && onToast) onToast(msg);
  };

  const emitHoverTip = (payload) => {
    if (!disposed && onHoverTip) onHoverTip(payload);
  };

  const emitStation = (station) => {
    if (!disposed && onStationChange && stations) {
      onStationChange(
        station,
        stations.getVisibleProjects(),
        stations.getActiveProjectIndex()
      );
    }
  };

  function navigateTo(station) {
    if (!cameraRig || disposed) return;
    emitHoverTip({ visible: false });
    sfx.playSwoosh();
    cameraRig.goTo(station);
    cameraRig.setOrbitLocked(station === 'arcade');
    arcadeGame.setFocused(station === 'arcade');
    court.setHologramVisible(station !== 'projects');
    emitStation(station);
  }

  function toggleOverclock(forceVal) {
    if (disposed || !cameraRig) return false;
    const next = typeof forceVal === 'boolean' ? forceVal : !overclockActive;
    if (next === overclockActive) return overclockActive;
    overclockActive = next;
    env.setOverclockVisuals(overclockActive);
    court.setOverclock(overclockActive);
    stations.setOverclock(overclockActive);
    arcadeGame.setOverclock(overclockActive);
    sfx.playOverclock(overclockActive);
    if (onOverclockChange) onOverclockChange(overclockActive);
    emitToast(
      overclockActive
        ? 'MATCH POINT OVERCLOCK ON — Lab Logs unlocked & ball volley active'
        : 'Standard court pace restored'
    );
    emitStation(cameraRig.getActiveStation());
    return overclockActive;
  }

  function triggerVolley(count = 8) {
    if (disposed) return;
    sfx.playPongHit(280);
    court.triggerVolley(count);
    emitToast('Launching court ball volley');
  }

  function toggleSfx() {
    if (disposed) return false;
    const on = sfx.toggle();
    if (on) sfx.playClick(980);
    if (onSfxChange) onSfxChange(on);
    return on;
  }

  function setProjectTab(idx) {
    if (disposed || !stations) return;
    sfx.playClick(820 + idx * 60);
    stations.setActiveProject(idx);
  }

  function startArcade() {
    if (disposed) return;
    sfx.playClick(960);
    arcadeGame.startOrServe();
  }

  stations = createStations({
    scene: env.scene,
    maxAniso: env.maxAniso,
    arcadeGame,
    onProjectChange: (activeIdx, visible) => {
      if (!disposed && onProjectsChange) {
        onProjectsChange(visible, activeIdx);
      }
    },
  });

  cameraRig = createCameraRig({
    camera: env.camera,
    domElement: env.renderer.domElement,
    onStationChange: (st) => {
      court.setHologramVisible(st !== 'projects');
      cameraRig.setOrbitLocked(st === 'arcade');
      arcadeGame.setFocused(st === 'arcade');
      emitStation(st);
    },
  });

  court.onBounce(() => {
    if (sfx.isEnabled() && Math.random() > 0.45) {
      sfx.playPongHit(150);
    }
  });

  // Sync initial UI state
  emitStation('overview');

  // Raycasting hover & click handling
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = null;

  function updatePointer(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  const onPointerDown = (e) => {
    downPos = { x: e.clientX, y: e.clientY };
  };

  const onPointerLeave = () => {
    emitHoverTip({ visible: false });
  };

  const onPointerMove = (e) => {
    if (cameraRig.isTweening()) {
      emitHoverTip({ visible: false });
      return;
    }
    updatePointer(e.clientX, e.clientY);
    raycaster.setFromCamera(pointer, env.camera);
    const hits = raycaster.intersectObjects(stations.interactiveMeshes, false);
    const activeSt = cameraRig.getActiveStation();
    if (hits.length > 0) {
      const hit = hits[0];
      const data = hit.object.userData;
      const isPlayingArcadeScreen =
        data.type === 'arcade-screen' && activeSt === 'arcade';

      canvas.style.cursor = isPlayingArcadeScreen ? 'crosshair' : 'pointer';
      if (isPlayingArcadeScreen && hit.uv) {
        data.onUvHover(hit.uv);
        emitHoverTip({ visible: false });
        return;
      }

      if (activeSt === 'arcade' && data.type !== 'arcade-serve') {
        emitHoverTip({ visible: false });
        return;
      }

      if (data.label) {
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        emitHoverTip({
          visible: true,
          text: data.label,
          x: Math.min(vw - 230, Math.max(12, e.clientX)),
          y: Math.min(vh - 36, Math.max(24, e.clientY)),
        });
      } else {
        emitHoverTip({ visible: false });
      }
    } else {
      canvas.style.cursor = activeSt === 'arcade' ? 'default' : 'grab';
      emitHoverTip({ visible: false });
    }
  };

  const onPointerUp = (e) => {
    if (!downPos) return;
    const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    downPos = null;
    if (dist > 8) return; // Ignore orbit drags

    updatePointer(e.clientX, e.clientY);
    raycaster.setFromCamera(pointer, env.camera);
    const hits = raycaster.intersectObjects(stations.interactiveMeshes, false);
    if (hits.length === 0) return;

    const hit = hits[0];
    const data = hit.object.userData;

    if (data.type === 'overclock-switch') {
      toggleOverclock();
      return;
    }

    if (data.type === 'toast') {
      sfx.playClick(920);
      emitToast(data.message);
      return;
    }

    if (data.type === 'jumbotron-screen') {
      if (cameraRig.getActiveStation() !== 'projects') {
        navigateTo('projects');
        return;
      }
      if (hit.uv) {
        const res = data.onUvClick(hit.uv);
        if (res?.action === 'tab') {
          sfx.playClick(860);
        } else if (res?.action === 'link' && res.url) {
          sfx.playClick(980);
          if (res.url.startsWith('mailto:')) {
            window.location.href = res.url;
          } else {
            window.open(res.url, '_blank', 'noopener,noreferrer');
          }
        }
      }
      return;
    }

    if (data.type === 'arcade-screen') {
      if (cameraRig.getActiveStation() !== 'arcade') {
        navigateTo('arcade');
      }
      if (hit.uv) {
        sfx.playClick(960);
        data.onUvClick(hit.uv);
      }
      return;
    }

    if (data.type === 'arcade-serve') {
      if (cameraRig.getActiveStation() !== 'arcade') {
        navigateTo('arcade');
      }
      startArcade();
      return;
    }

    if (data.type === 'contact-screen') {
      if (cameraRig.getActiveStation() !== 'contact') {
        navigateTo('contact');
        return;
      }
      if (hit.uv) {
        const res = data.onUvClick(hit.uv);
        if (res?.action === 'copy-email') {
          sfx.playClick(980);
          navigator.clipboard?.writeText('zackt.atp@gmail.com').then(
            () => emitToast('Copied zackt.atp@gmail.com'),
            () => {
              window.location.href = res.url;
            }
          );
        } else if (res?.action === 'link' && res.url) {
          sfx.playClick(980);
          window.open(res.url, '_blank', 'noopener,noreferrer');
        }
      }
      return;
    }

    if (data.station) {
      navigateTo(data.station);
    }
  };

  function handleArcadeTouch(e) {
    if (cameraRig.getActiveStation() !== 'arcade' || e.touches.length !== 1) return;
    const t = e.touches[0];
    const norm = Math.max(0, Math.min(1, t.clientX / (window.innerWidth || 390)));
    if (!arcadeGame.isPlaying()) arcadeGame.startOrServe();
    arcadeGame.setPointerNorm(norm);
  }

  const keysHeld = new Set();
  const onKeyDown = (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === '1') navigateTo('overview');
    else if (e.key === '2') navigateTo('projects');
    else if (e.key === '3') navigateTo('about');
    else if (e.key === '4') navigateTo('arcade');
    else if (e.key === '5') navigateTo('contact');
    else if (e.key === 'Escape') navigateTo('overview');
    else if (e.key === 'm' || e.key === 'M') toggleOverclock();
    else if (e.key === 'b' || e.key === 'B') triggerVolley(8);
    else if (e.key === ' ' && cameraRig.getActiveStation() === 'arcade') {
      e.preventDefault();
      arcadeGame.startOrServe();
    }

    if (['ArrowLeft', 'ArrowRight', 'a', 'A', 'd', 'D'].includes(e.key)) {
      keysHeld.add(e.key.toLowerCase());
      const dir =
        (keysHeld.has('arrowright') || keysHeld.has('d') ? 1 : 0) -
        (keysHeld.has('arrowleft') || keysHeld.has('a') ? 1 : 0);
      arcadeGame.setKeyboardInput(dir);
    }
  };

  const onKeyUp = (e) => {
    keysHeld.delete(e.key.toLowerCase());
    const dir =
      (keysHeld.has('arrowright') || keysHeld.has('d') ? 1 : 0) -
      (keysHeld.has('arrowleft') || keysHeld.has('a') ? 1 : 0);
    arcadeGame.setKeyboardInput(dir);
  };

  const onResize = () => {
    env.resize(window.innerWidth || 1280, window.innerHeight || 800);
    cameraRig.handleResize();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('touchstart', handleArcadeTouch, { passive: true });
  canvas.addEventListener('touchmove', handleArcadeTouch, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);

  window.__ZACK_COURT__ = {
    goTo: (s) => navigateTo(s),
    getStation: () => cameraRig.getActiveStation(),
    setProjectTab: (i) => setProjectTab(i),
    isOverclock: () => overclockActive,
    toggleOverclock: () => toggleOverclock(),
    triggerVolley: () => triggerVolley(10),
    startArcade: () => startArcade(),
    getArcadeStats: () => arcadeGame.getStats(),
  };

  const clock = new THREE.Clock();
  let firstFrameDrawn = false;

  function tick() {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    if (document.hidden) {
      clock.getDelta();
      return;
    }
    const dt = clock.getDelta();
    const elapsed = clock.elapsedTime;

    arcadeGame.update(dt);
    court.update(dt, elapsed);
    stations.update(dt, elapsed, env.camera.position);
    cameraRig.update();
    env.update(dt, elapsed);
    env.render();

    if (!firstFrameDrawn) {
      firstFrameDrawn = true;
      requestAnimationFrame(() => {
        if (!disposed && onLoaded) onLoaded();
      });
    }
  }

  tick();

  return {
    navigateTo,
    toggleOverclock,
    triggerVolley,
    toggleSfx,
    setProjectTab,
    startArcade,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('touchstart', handleArcadeTouch);
      canvas.removeEventListener('touchmove', handleArcadeTouch);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      if (window.__ZACK_COURT__) delete window.__ZACK_COURT__;
      cameraRig.dispose();
      arcadeGame.texture.dispose();
      env.dispose();
    },
  };
}
