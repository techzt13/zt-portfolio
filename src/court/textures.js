import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTex(tex, maxAniso, srgb = true, repeatX = 1, repeatY = 1) {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAniso || 4);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createCourtTextures(maxAniso = 4) {
  const W = 2048;
  const H = 1024;
  const rand = mulberry32(1337);

  const albedoCanvas = makeCanvas(W, H);
  const actx = albedoCanvas.getContext('2d');

  const roughCanvas = makeCanvas(W, H);
  const rctx = roughCanvas.getContext('2d');

  const bumpCanvas = makeCanvas(W, H);
  const bctx = bumpCanvas.getContext('2d');

  // Outer perimeter apron
  actx.fillStyle = '#090b0f';
  actx.fillRect(0, 0, W, H);

  rctx.fillStyle = 'rgb(168,168,168)';
  rctx.fillRect(0, 0, W, H);

  bctx.fillStyle = 'rgb(122,122,122)';
  bctx.fillRect(0, 0, W, H);

  // Inner playable court rectangle (8.4 x 6.0 centered on 10.6 x 7.2 UV surface -> x: 10.4%..89.6%, y: 8.3%..91.7%)
  const padX = Math.round(W * 0.085);
  const padY = Math.round(H * 0.085);
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;

  const grad = actx.createRadialGradient(W * 0.5, H * 0.5, innerH * 0.08, W * 0.5, H * 0.5, W * 0.55);
  grad.addColorStop(0, '#14171f');
  grad.addColorStop(0.65, '#101319');
  grad.addColorStop(1, '#0b0d12');
  actx.fillStyle = grad;
  actx.fillRect(padX, padY, innerW, innerH);

  // Matte high-grip inner roughness
  rctx.fillStyle = 'rgb(218,218,218)';
  rctx.fillRect(padX, padY, innerW, innerH);

  // Granular acrylic aggregate grit
  for (let i = 0; i < 42000; i++) {
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * H);
    const s = 1 + Math.floor(rand() * 2);
    const b = rand() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.055)';
    actx.fillStyle = b;
    actx.fillRect(x, y, s, s);

    const bv = 112 + Math.floor(rand() * 34);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, s, s);
  }

  // Subtle baseline rally wear & shoe scuff marks
  for (const bx of [padX + innerW * 0.06, padX + innerW * 0.94]) {
    const wgrad = actx.createRadialGradient(bx, H * 0.5, 10, bx, H * 0.5, innerH * 0.38);
    wgrad.addColorStop(0, 'rgba(216,255,38,0.035)');
    wgrad.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = wgrad;
    actx.fillRect(bx - 160, padY, 320, innerH);

    // Subtle matte polish streaks in roughness
    const rgrad = rctx.createRadialGradient(bx, H * 0.5, 10, bx, H * 0.5, innerH * 0.35);
    rgrad.addColorStop(0, 'rgba(135,135,135,0.55)');
    rgrad.addColorStop(1, 'rgba(218,218,218,0)');
    rctx.fillStyle = rgrad;
    rctx.fillRect(bx - 160, padY, 320, innerH);
  }

  // Subtle diagonal technical hatch marks on apron corners
  actx.strokeStyle = 'rgba(216,255,38,0.07)';
  actx.lineWidth = 2;
  for (let i = -H; i < W; i += 44) {
    actx.beginPath();
    actx.moveTo(i, 0);
    actx.lineTo(i + 72, 72);
    actx.stroke();
    actx.beginPath();
    actx.moveTo(i, H);
    actx.lineTo(i + 72, H - 72);
    actx.stroke();
  }

  // Subtle painted baseline court mark accents
  actx.fillStyle = 'rgba(216,255,38,0.22)';
  actx.font = '700 18px monospace';
  actx.textAlign = 'center';
  actx.fillText('ZT // COURT 01', W * 0.5, padY * 0.52);
  actx.fillText('MATCH SPEC // 2026', W * 0.5, H - padY * 0.42);

  return {
    map: configureTex(new THREE.CanvasTexture(albedoCanvas), maxAniso, true),
    roughnessMap: configureTex(new THREE.CanvasTexture(roughCanvas), maxAniso, false),
    bumpMap: configureTex(new THREE.CanvasTexture(bumpCanvas), maxAniso, false),
  };
}

export function createNetTexture(maxAniso = 4) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  // Dark braided nylon square mesh
  const step = 32;
  ctx.lineCap = 'round';
  for (let x = 0; x <= 256; x += step) {
    ctx.strokeStyle = '#181c24';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();

    ctx.strokeStyle = '#3b4454';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 1, 0);
    ctx.lineTo(x - 1, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += step) {
    ctx.strokeStyle = '#151921';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();

    ctx.strokeStyle = '#384152';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y - 1);
    ctx.lineTo(256, y - 1);
    ctx.stroke();
  }

  return configureTex(new THREE.CanvasTexture(c), maxAniso, true, 22, 3);
}

export function createChainLinkTexture(maxAniso = 4) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  const step = 32;
  for (let i = -256; i < 512; i += step) {
    ctx.strokeStyle = '#3d4554';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();

    ctx.strokeStyle = '#5c667a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(i - 1, 0);
    ctx.lineTo(i + 255, 256);
    ctx.stroke();

    ctx.strokeStyle = '#2c3340';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(i, 256);
    ctx.lineTo(i + 256, 0);
    ctx.stroke();

    ctx.strokeStyle = '#4e586b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(i + 1, 256);
    ctx.lineTo(i + 257, 0);
    ctx.stroke();
  }

  return configureTex(new THREE.CanvasTexture(c), maxAniso, true, 9, 3.6);
}

export function createHazardTexture(maxAniso = 4, repeatX = 6) {
  const c = makeCanvas(512, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#111318';
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = '#d8ff26';
  for (let x = -128; x < 640; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x - 32, 128);
    ctx.lineTo(x - 64, 128);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle scuff vignette along top/bottom
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(0,0,0,0.45)');
  g.addColorStop(0.18, 'rgba(0,0,0,0)');
  g.addColorStop(0.82, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 128);

  return configureTex(new THREE.CanvasTexture(c), maxAniso, true, repeatX, 1);
}

export function createBrushedSteelTexture(maxAniso = 4) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rand = mulberry32(808);
  ctx.fillStyle = '#191d24';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y++) {
    const shade = 20 + Math.floor(rand() * 22);
    ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 7})`;
    ctx.fillRect(0, y, 512, 1);
  }
  for (let i = 0; i < 450; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const len = 30 + rand() * 140;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, len, 1);
  }
  return configureTex(new THREE.CanvasTexture(c), maxAniso, true, 2, 2);
}

export function createCarbonTexture(maxAniso = 4) {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const cell = 16;
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 128; x += cell) {
      const diag = ((x / cell + y / cell) & 1) === 0;
      const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
      if (diag) {
        g.addColorStop(0, '#101216');
        g.addColorStop(0.5, '#252a33');
        g.addColorStop(1, '#121418');
      } else {
        g.addColorStop(0, '#171a20');
        g.addColorStop(0.5, '#0b0d10');
        g.addColorStop(1, '#1c2028');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x, y, cell, cell);
    }
  }
  return configureTex(new THREE.CanvasTexture(c), maxAniso, true, 4, 4);
}

export function createPcbTexture(maxAniso = 4) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rand = mulberry32(404);

  // Matte stealth black solder mask
  ctx.fillStyle = '#0c0e12';
  ctx.fillRect(0, 0, 512, 512);

  // Fine copper/gold orthogonal & 45deg traces
  ctx.strokeStyle = '#9a8218';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 42; i++) {
    let x = 32 + Math.floor(rand() * 14) * 32;
    let y = 32 + Math.floor(rand() * 14) * 32;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let seg = 0; seg < 4; seg++) {
      const dx = (Math.floor(rand() * 5) - 2) * 32;
      const dy = (Math.floor(rand() * 5) - 2) * 32;
      x = Math.max(24, Math.min(488, x + dx));
      y = Math.max(24, Math.min(488, y + dy));
      ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Gold ENIG via pad at ends
    ctx.fillStyle = '#ffdf2a';
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central microcontroller package + solder pins
  ctx.fillStyle = '#15181e';
  ctx.strokeStyle = '#2d333d';
  ctx.lineWidth = 2;
  ctx.fillRect(190, 190, 132, 132);
  ctx.strokeRect(190, 190, 132, 132);

  ctx.fillStyle = '#d8ff26';
  for (let p = 202; p <= 310; p += 12) {
    ctx.fillRect(p, 180, 6, 10);
    ctx.fillRect(p, 322, 6, 10);
    ctx.fillRect(180, p, 10, 6);
    ctx.fillRect(322, p, 10, 6);
  }

  ctx.fillStyle = '#d8ff26';
  ctx.font = '700 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('B&B // REV4', 256, 252);
  ctx.fillStyle = '#9aa3b2';
  ctx.font = '600 13px monospace';
  ctx.fillText('TECHZT13', 256, 274);

  return configureTex(new THREE.CanvasTexture(c), maxAniso, true);
}

export function createTennisBallTexture(maxAniso = 4) {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rand = mulberry32(991);

  ctx.fillStyle = '#d4f722';
  ctx.fillRect(0, 0, W, H);

  // Fuzzy woven optic-yellow felt grain
  for (let i = 0; i < 14000; i++) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(255,255,255,0.16)' : 'rgba(95,112,0,0.22)';
    ctx.fillRect(x, y, 2, 1.5);
  }

  // Exact parametric figure-8 tennis ball seam mapped onto equirectangular UV
  const steps = 420;
  ctx.strokeStyle = '#f5f6f0';
  ctx.lineWidth = 7.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let prevU = null;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const sx = Math.sin(t) + 2.0 * Math.sin(2 * t);
    const sy = Math.cos(t) - 2.0 * Math.cos(2 * t);
    const sz = -Math.sin(3 * t) * 1.45;
    const len = Math.hypot(sx, sy, sz);
    const nx = sx / len;
    const ny = sy / len;
    const nz = sz / len;

    const u = (Math.atan2(nz, nx) / (Math.PI * 2) + 0.5) * W;
    const v = (0.5 - Math.asin(Math.max(-1, Math.min(1, ny))) / Math.PI) * H;
    if (prevU !== null && Math.abs(u - prevU) > W * 0.45) {
      ctx.moveTo(u, v);
    } else if (i === 0) {
      ctx.moveTo(u, v);
    } else {
      ctx.lineTo(u, v);
    }
    prevU = u;
  }
  ctx.stroke();

  return configureTex(new THREE.CanvasTexture(c), maxAniso, true);
}

export function createWetAsphaltOverlay(maxAniso = 4) {
  const W = 512;
  const H = 512;
  const alphaCanvas = makeCanvas(W, H);
  const actx = alphaCanvas.getContext('2d');
  const rand = mulberry32(2026);

  // Dark solid outside court fading radially to dark puddle pockets inside
  actx.fillStyle = '#ffffff';
  actx.fillRect(0, 0, W, H);

  // Cut translucent wet reflection window around center court apron
  const rgrad = actx.createRadialGradient(W * 0.5, H * 0.5, 68, W * 0.5, H * 0.5, W * 0.48);
  rgrad.addColorStop(0.0, 'rgba(92,92,92,1)');
  rgrad.addColorStop(0.32, 'rgba(130,130,130,1)');
  rgrad.addColorStop(0.68, 'rgba(218,218,218,1)');
  rgrad.addColorStop(1.0, 'rgba(255,255,255,1)');
  actx.fillStyle = rgrad;
  actx.fillRect(0, 0, W, H);

  // Organic damp asphalt puddle patches (darker = glossier reflection showing through)
  for (let i = 0; i < 65; i++) {
    const px = W * (0.18 + rand() * 0.64);
    const py = H * (0.18 + rand() * 0.64);
    const rad = 14 + rand() * 34;
    const g = actx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, 'rgba(35,35,35,0.45)');
    g.addColorStop(1, 'rgba(35,35,35,0)');
    actx.fillStyle = g;
    actx.beginPath();
    actx.arc(px, py, rad, 0, Math.PI * 2);
    actx.fill();
  }

  return configureTex(new THREE.CanvasTexture(alphaCanvas), maxAniso, false);
}

export function createContactShadowTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 14, 128, 128, 124);
  g.addColorStop(0, 'rgba(0,0,0,0.86)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.44)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
