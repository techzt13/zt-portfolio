import * as THREE from 'three';

const BEST_KEY = 'zt_court_rally_best_v1';

export function createArcadeGame({ onHit, onWall, onPoint } = {}) {
  const W = 512;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  let bestScore = 0;
  try {
    bestScore = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  } catch {
    bestScore = 0;
  }

  let focused = false;
  let playing = false;
  let overclock = false;
  let keyboardDir = 0;
  let pointerTargetX = null;

  const paddleW = 104;
  const paddleH = 14;
  const player = { x: W * 0.5, prevX: W * 0.5, y: H - 52, vx: 0 };
  const cpu = { x: W * 0.5, prevX: W * 0.5, y: 74, vx: 0 };
  const ball = { x: W * 0.5, y: H * 0.5, vx: 195, vy: 285, r: 8, trail: [] };

  let rally = 0;
  let totalPoints = 0;
  let flashTimer = 0;
  let flashColor = '#d8ff26';
  let shakeAmp = 0;
  let statusBanner = 'CLICK OR PRESS SPACE';
  let statusTimer = 0;

  const sparks = [];

  function saveBest(val) {
    if (val > bestScore) {
      bestScore = val;
      try {
        localStorage.setItem(BEST_KEY, String(bestScore));
      } catch {
        // ignore storage restrictions
      }
    }
  }

  function spawnSparks(x, y, col, count = 12) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 210;
      sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.25 + Math.random() * 0.25,
        maxLife: 0.5,
        color: col,
      });
    }
  }

  function resetBall(towardPlayer = true) {
    ball.x = W * 0.5 + (Math.random() - 0.5) * 80;
    ball.y = H * 0.5;
    const baseSpeed = overclock ? 345 : 275;
    const angle = (Math.random() - 0.5) * 0.85;
    ball.vx = Math.sin(angle) * baseSpeed;
    ball.vy = (towardPlayer ? 1 : -1) * Math.cos(angle) * baseSpeed;
    ball.trail = [];
  }

  function startOrServe() {
    if (!playing) {
      playing = true;
      rally = 0;
      resetBall(true);
      statusBanner = overclock ? 'TURBO RALLY' : 'MATCH LIVE';
      statusTimer = 1.2;
    } else {
      resetBall(true);
    }
  }

  function setFocused(val) {
    focused = val;
    if (!val && playing) {
      playing = false;
      statusBanner = 'CLICK SCREEN TO PLAY';
    }
  }

  function setOverclock(val) {
    overclock = val;
    if (playing) {
      statusBanner = val ? 'OVERCLOCK TURBO' : 'STANDARD PACE';
      statusTimer = 1.3;
    }
  }

  function setPointerNorm(normX) {
    if (typeof normX === 'number' && Number.isFinite(normX)) {
      pointerTargetX = Math.max(paddleW * 0.5 + 16, Math.min(W - paddleW * 0.5 - 16, normX * W));
    }
  }

  function setKeyboardInput(dir) {
    keyboardDir = dir;
    if (focused && !playing && dir !== 0) {
      startOrServe();
    }
  }

  function getJoystickInput() {
    const dx = Math.max(-1, Math.min(1, player.vx / 480));
    const dy = flashTimer > 0 ? 0.45 : 0;
    return { x: dx, y: dy };
  }

  let frameCounter = 0;

  function update(dt) {
    const cdt = Math.min(dt, 0.04);
    frameCounter++;

    player.prevX = player.x;
    cpu.prevX = cpu.x;

    if (playing) {
      if (keyboardDir !== 0) {
        pointerTargetX = null;
        player.x += keyboardDir * (overclock ? 560 : 470) * cdt;
      } else if (pointerTargetX !== null) {
        player.x += (pointerTargetX - player.x) * Math.min(1, cdt * 16);
      }
    } else {
      // Attract mode auto-rally
      const attractTarget = ball.vy > 0 ? ball.x + Math.sin(frameCounter * 0.05) * 26 : W * 0.5;
      player.x += (attractTarget - player.x) * Math.min(1, cdt * 5.2);
    }
    player.x = Math.max(paddleW * 0.5 + 16, Math.min(W - paddleW * 0.5 - 16, player.x));
    player.vx = (player.x - player.prevX) / Math.max(0.001, cdt);

    // CPU opponent tracks ball smoothly
    const cpuSpeed = playing ? (overclock ? 420 : 340) : 290;
    const cpuTarget = ball.vy < 0 ? ball.x : W * 0.5;
    const cpuDelta = cpuTarget - cpu.x;
    cpu.x += Math.sign(cpuDelta) * Math.min(Math.abs(cpuDelta), cpuSpeed * cdt);
    cpu.x = Math.max(paddleW * 0.5 + 16, Math.min(W - paddleW * 0.5 - 16, cpu.x));
    cpu.vx = (cpu.x - cpu.prevX) / Math.max(0.001, cdt);

    // Ball motion
    const speedScale = overclock ? 1.18 : 1.0;
    ball.x += ball.vx * speedScale * cdt;
    ball.y += ball.vy * speedScale * cdt;
    ball.trail.unshift({ x: ball.x, y: ball.y });
    if (ball.trail.length > 14) ball.trail.length = 14;

    // Side court wall bounces
    if (ball.x - ball.r < 18) {
      ball.x = 18 + ball.r;
      ball.vx = Math.abs(ball.vx);
      spawnSparks(ball.x, ball.y, '#d8ff26', 6);
      if (playing && onWall) onWall();
    } else if (ball.x + ball.r > W - 18) {
      ball.x = W - 18 - ball.r;
      ball.vx = -Math.abs(ball.vx);
      spawnSparks(ball.x, ball.y, '#d8ff26', 6);
      if (playing && onWall) onWall();
    }

    // Player paddle collision
    if (
      ball.vy > 0 &&
      ball.y + ball.r >= player.y - paddleH * 0.5 &&
      ball.y - ball.r <= player.y + paddleH * 0.5 &&
      Math.abs(ball.x - player.x) <= paddleW * 0.5 + ball.r + 4
    ) {
      const hitOffset = (ball.x - player.x) / (paddleW * 0.5);
      const speed = Math.min(620, Math.hypot(ball.vx, ball.vy) * 1.045 + 12);
      const outAngle = hitOffset * 0.92 + Math.max(-0.22, Math.min(0.22, player.vx * 0.0006));
      ball.vx = Math.sin(outAngle) * speed;
      ball.vy = -Math.abs(Math.cos(outAngle) * speed);
      ball.y = player.y - paddleH * 0.5 - ball.r - 1;
      flashTimer = 0.14;
      flashColor = '#d8ff26';
      shakeAmp = Math.abs(hitOffset) > 0.6 || speed > 440 ? 4 : 2;
      spawnSparks(ball.x, player.y - paddleH * 0.5, '#d8ff26', 14);
      if (playing) {
        rally += overclock ? 2 : 1;
        saveBest(rally);
        if (onHit) onHit();
      }
    }

    // CPU paddle collision
    if (
      ball.vy < 0 &&
      ball.y - ball.r <= cpu.y + paddleH * 0.5 &&
      ball.y + ball.r >= cpu.y - paddleH * 0.5 &&
      Math.abs(ball.x - cpu.x) <= paddleW * 0.5 + ball.r + 4
    ) {
      const hitOffset = (ball.x - cpu.x) / (paddleW * 0.5);
      const speed = Math.min(600, Math.hypot(ball.vx, ball.vy) * 1.02 + 8);
      const outAngle = hitOffset * 0.85;
      ball.vx = Math.sin(outAngle) * speed;
      ball.vy = Math.abs(Math.cos(outAngle) * speed);
      ball.y = cpu.y + paddleH * 0.5 + ball.r + 1;
      spawnSparks(ball.x, cpu.y + paddleH * 0.5, '#ffdf38', 10);
      if (playing && onWall) onWall();
    }

    // Missed ball handling
    if (ball.y > H + 20) {
      if (playing) {
        rally = 0;
        statusBanner = 'MISSED — KEEP GOING';
        statusTimer = 1.1;
        flashTimer = 0.18;
        flashColor = '#ff8c24';
        if (onPoint) onPoint(false);
      }
      resetBall(false);
    } else if (ball.y < -20) {
      if (playing) {
        rally += overclock ? 5 : 3;
        totalPoints++;
        saveBest(rally);
        statusBanner = 'ACE WINNER +3!';
        statusTimer = 1.25;
        flashTimer = 0.22;
        flashColor = '#d8ff26';
        shakeAmp = 5;
        if (onPoint) onPoint(true);
      }
      resetBall(true);
    }

    // Update sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.x += sp.vx * cdt;
      sp.y += sp.vy * cdt;
      sp.life -= cdt;
      if (sp.life <= 0) sparks.splice(i, 1);
    }

    if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - cdt);
    if (statusTimer > 0) statusTimer = Math.max(0, statusTimer - cdt);
    shakeAmp *= 0.82;

    // Render CRT Frame
    ctx.save();
    if (shakeAmp > 0.2) {
      ctx.translate((Math.random() - 0.5) * shakeAmp, (Math.random() - 0.5) * shakeAmp);
    }

    // Deep obsidian CRT backdrop
    ctx.fillStyle = '#07080b';
    ctx.fillRect(0, 0, W, H);

    // Subtle court boundaries
    ctx.strokeStyle = overclock ? 'rgba(216,255,38,0.45)' : 'rgba(216,255,38,0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 28, W - 36, H - 56);

    // Net dashed line across middle
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(18, H * 0.5);
    ctx.lineTo(W - 18, H * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    // Service T markings
    ctx.strokeStyle = 'rgba(216,255,38,0.16)';
    ctx.beginPath();
    ctx.moveTo(W * 0.5, 130);
    ctx.lineTo(W * 0.5, H - 130);
    ctx.moveTo(96, 130);
    ctx.lineTo(W - 96, 130);
    ctx.moveTo(96, H - 130);
    ctx.lineTo(W - 96, H - 130);
    ctx.stroke();

    // Top HUD bar
    ctx.fillStyle = 'rgba(14,17,22,0.88)';
    ctx.fillRect(18, 6, W - 36, 26);
    ctx.fillStyle = '#d8ff26';
    ctx.font = '700 15px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`RALLY ${String(rally).padStart(2, '0')}`, 26, 24);
    ctx.fillStyle = '#f5f6f0';
    ctx.textAlign = 'center';
    ctx.fillText(overclock ? 'TURBO 2X' : 'COURT RALLY', W * 0.5, 24);
    ctx.fillStyle = '#ffdf38';
    ctx.textAlign = 'right';
    ctx.fillText(`BEST ${String(bestScore).padStart(2, '0')}`, W - 26, 24);

    // Ball motion ribbon trail
    for (let i = 1; i < ball.trail.length; i++) {
      const p = ball.trail[i];
      const frac = 1 - i / ball.trail.length;
      ctx.fillStyle = `rgba(216,255,38,${(frac * 0.45).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, ball.r * frac, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sparks
    for (const sp of sparks) {
      ctx.fillStyle = sp.color;
      ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
      ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    // CPU Paddle
    ctx.fillStyle = '#f2f4f8';
    ctx.fillRect(cpu.x - paddleW * 0.5, cpu.y - paddleH * 0.5, paddleW, paddleH);
    ctx.fillStyle = '#ffdf38';
    ctx.fillRect(cpu.x - paddleW * 0.3, cpu.y - 2, paddleW * 0.6, 4);

    // Player Paddle (glowing optic volt yellow)
    ctx.fillStyle = '#d8ff26';
    ctx.fillRect(player.x - paddleW * 0.5, player.y - paddleH * 0.5, paddleW, paddleH);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(player.x - paddleW * 0.25, player.y - 2, paddleW * 0.5, 4);

    // Glowing ball
    ctx.fillStyle = '#d8ff26';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x - 2, ball.y - 2, 3, 0, Math.PI * 2);
    ctx.fill();

    // Status or Attract Banner
    if (!playing || statusTimer > 0) {
      ctx.fillStyle = 'rgba(7,8,11,0.78)';
      ctx.fillRect(88, H * 0.5 - 26, W - 176, 52);
      ctx.strokeStyle = '#d8ff26';
      ctx.lineWidth = 2;
      ctx.strokeRect(88, H * 0.5 - 26, W - 176, 52);
      ctx.fillStyle = '#d8ff26';
      ctx.font = '700 18px monospace';
      ctx.textAlign = 'center';
      const label = playing ? statusBanner : focused ? 'CLICK SCREEN OR MOVE TO PLAY' : 'DEMO // ZOOM IN TO PLAY';
      ctx.fillText(label, W * 0.5, H * 0.5 + 6);
    }

    // Subtle CRT scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let y = 0; y < H; y += 4) {
      ctx.fillRect(0, y, W, 1);
    }

    // Smash flash tint
    if (flashTimer > 0) {
      ctx.fillStyle = flashColor;
      ctx.globalAlpha = flashTimer * 0.45;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
    texture.needsUpdate = true;
  }

  // Initial paint so frame 0 isn't blank
  update(0.016);

  return {
    texture,
    update,
    startOrServe,
    setFocused,
    setOverclock,
    setPointerNorm,
    setKeyboardInput,
    getJoystickInput,
    isPlaying: () => playing,
    getStats: () => ({ rally, bestScore, totalPoints, playing }),
  };
}
