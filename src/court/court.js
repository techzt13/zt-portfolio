import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  createCourtTextures,
  createNetTexture,
  createChainLinkTexture,
  createHazardTexture,
  createBrushedSteelTexture,
  createTennisBallTexture,
  createContactShadowTexture,
} from './textures.js';

export function createCourt({ scene, maxAniso }) {
  const group = new THREE.Group();

  // Textures
  const courtTex = createCourtTextures(maxAniso);
  const netTex = createNetTexture(maxAniso);
  const fenceTex = createChainLinkTexture(maxAniso);
  const hazardTex = createHazardTexture(maxAniso, 10);
  const steelTex = createBrushedSteelTexture(maxAniso);
  const ballTex = createTennisBallTexture(maxAniso);
  const aoTex = createContactShadowTexture();

  // Ground contact AO beneath floating slab
  const slabAo = new THREE.Mesh(
    new THREE.PlaneGeometry(13.2, 9.8),
    new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  slabAo.rotation.x = -Math.PI / 2;
  slabAo.position.y = 0.002;
  group.add(slabAo);

  // Chamfered obsidian concrete & steel court slab (11.4 x 8.2, height 0.26)
  const slabMat = new THREE.MeshStandardMaterial({
    color: 0x101319,
    map: steelTex,
    roughness: 0.62,
    metalness: 0.45,
  });
  const slab = new THREE.Mesh(new RoundedBoxGeometry(11.4, 0.26, 8.2, 3, 0.07), slabMat);
  slab.position.y = 0.13;
  slab.castShadow = true;
  slab.receiveShadow = true;
  group.add(slab);

  // Hazard bezel trim around front & side base plinth edges
  const hazardMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.55,
    metalness: 0.2,
  });
  const trimFront = new THREE.Mesh(new THREE.BoxGeometry(10.9, 0.06, 0.05), hazardMat);
  trimFront.position.set(0, 0.075, 4.105);
  group.add(trimFront);

  const trimBack = new THREE.Mesh(new THREE.BoxGeometry(10.9, 0.06, 0.05), hazardMat);
  trimBack.position.set(0, 0.075, -4.105);
  group.add(trimBack);

  // Recessed glowing optic-yellow perimeter underglow strip
  const underGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd8ff26,
    emissive: 0xd8ff26,
    emissiveIntensity: 1.08,
    roughness: 0.25,
  });
  const rimStrip = new THREE.Mesh(new THREE.BoxGeometry(11.42, 0.012, 8.22), underGlowMat);
  rimStrip.position.y = 0.018;
  group.add(rimStrip);

  // Matte black acrylic hard-court surface (10.8 x 7.6)
  const surfaceMat = new THREE.MeshStandardMaterial({
    map: courtTex.map,
    roughnessMap: courtTex.roughnessMap,
    bumpMap: courtTex.bumpMap,
    bumpScale: 0.008,
    roughness: 0.92,
    metalness: 0.06,
  });
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 7.6), surfaceMat);
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = 0.262;
  surface.receiveShadow = true;
  group.add(surface);

  // Raised physical glowing optic-yellow court markings (7.8 x 4.7 doubles, 1.76 singles)
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xd8ff26,
    emissive: 0xd8ff26,
    emissiveIntensity: 1.28,
    roughness: 0.25,
  });
  const lineGroup = new THREE.Group();
  lineGroup.position.y = 0.268;

  const addLine = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.01, d), lineMat);
    m.position.set(x, 0, z);
    lineGroup.add(m);
  };
  const lw = 0.048;
  // Baselines
  addLine(lw, 4.75, -3.9, 0);
  addLine(lw, 4.75, 3.9, 0);
  // Doubles sidelines
  addLine(7.85, lw, 0, -2.35);
  addLine(7.85, lw, 0, 2.35);
  // Singles sidelines
  addLine(7.85, lw, 0, -1.76);
  addLine(7.85, lw, 0, 1.76);
  // Service lines
  addLine(lw, 3.56, -2.05, 0);
  addLine(lw, 3.56, 2.05, 0);
  // Center service line
  addLine(4.1, lw, 0, 0);
  // Center marks
  addLine(0.18, lw, -3.81, 0);
  addLine(0.18, lw, 3.81, 0);
  group.add(lineGroup);

  // Backstop chain-link fences flanking left & right of Jumbotron along z = -3.15
  const fenceGroup = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x1e232c,
    map: steelTex,
    roughness: 0.4,
    metalness: 0.85,
  });
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x12151b,
    roughness: 0.82,
    metalness: 0.15,
  });
  const meshMat = new THREE.MeshStandardMaterial({
    map: fenceTex,
    transparent: true,
    alphaTest: 0.18,
    side: THREE.DoubleSide,
    roughness: 0.45,
    metalness: 0.78,
  });

  const buildFenceSegment = (x0, x1, zPos) => {
    const segLen = Math.abs(x1 - x0);
    const midX = (x0 + x1) * 0.5;
    const h = 1.68;

    for (const px of [x0, midX, x1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, h + 0.05, 10), postMat);
      post.position.set(px, 0.26 + h * 0.5, zPos);
      post.castShadow = true;
      fenceGroup.add(post);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.04, 10), underGlowMat);
      cap.position.set(px, 0.26 + h + 0.02, zPos);
      fenceGroup.add(cap);
    }

    // Top & bottom rail bars
    for (const ry of [0.26 + 0.34, 0.26 + h]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, segLen, 8), postMat);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(midX, ry, zPos);
      fenceGroup.add(rail);
    }

    // Padded dark apron skirt along bottom of fence
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.32, 0.05), padMat);
    skirt.position.set(midX, 0.26 + 0.16, zPos);
    skirt.castShadow = true;
    fenceGroup.add(skirt);

    const yellowStripe = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.028, 0.056), underGlowMat);
    yellowStripe.position.set(midX, 0.26 + 0.31, zPos);
    fenceGroup.add(yellowStripe);

    const wirePanel = new THREE.Mesh(new THREE.PlaneGeometry(segLen, h - 0.36), meshMat);
    wirePanel.position.set(midX, 0.26 + 0.34 + (h - 0.36) * 0.5, zPos);
    fenceGroup.add(wirePanel);
  };

  buildFenceSegment(-4.8, -2.15, -3.15);
  buildFenceSegment(1.65, 4.8, -3.15);
  group.add(fenceGroup);

  // Tennis Net across center line (x = 0, z = -2.55 .. +2.55)
  const netGroup = new THREE.Group();
  const netSpanZ = 5.1;
  const netHalf = netSpanZ * 0.5;
  const postHeightEdge = 0.72;
  const dip = 0.11;

  for (const side of [-1, 1]) {
    const pz = side * (netHalf + 0.08);
    const flange = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.16), postMat);
    flange.position.set(0, 0.28, pz);
    netGroup.add(flange);

    const netPost = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, postHeightEdge + 0.08, 12), postMat);
    netPost.position.set(0, 0.26 + (postHeightEdge + 0.08) * 0.5, pz);
    netPost.castShadow = true;
    netGroup.add(netPost);

    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.04, 12), underGlowMat);
    finial.position.set(0, 0.26 + postHeightEdge + 0.09, pz);
    netGroup.add(finial);
  }

  // Brass crank winch on +Z net post
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe2b93b, roughness: 0.32, metalness: 0.85 });
  const crankBody = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 10), brassMat);
  crankBody.rotation.z = Math.PI / 2;
  crankBody.position.set(0.06, 0.78, netHalf + 0.08);
  netGroup.add(crankBody);
  const crankHandle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.02), brassMat);
  crankHandle.position.set(0.11, 0.82, netHalf + 0.08);
  netGroup.add(crankHandle);

  // Deformed catenary net mesh
  const netGeo = new THREE.PlaneGeometry(netSpanZ, 0.68, 40, 8);
  netGeo.rotateY(Math.PI / 2);
  const netPosAttr = netGeo.attributes.position;
  for (let i = 0; i < netPosAttr.count; i++) {
    const z = netPosAttr.getZ(i);
    const y = netPosAttr.getY(i);
    const t = Math.abs(z) / netHalf;
    const catenary = (1 - t * t) * dip;
    const topFactor = (y + 0.34) / 0.68;
    netPosAttr.setY(i, y - catenary * topFactor);
  }
  netGeo.computeVertexNormals();

  const netMesh = new THREE.Mesh(
    netGeo,
    new THREE.MeshStandardMaterial({
      map: netTex,
      transparent: true,
      alphaTest: 0.18,
      side: THREE.DoubleSide,
      roughness: 0.7,
    })
  );
  netMesh.position.set(0, 0.26 + 0.36, 0);
  netGroup.add(netMesh);

  // Catenary glowing optic-yellow top net tape spline
  const tapePts = [];
  for (let i = 0; i <= 32; i++) {
    const u = (i / 32) * 2 - 1;
    const z = u * netHalf;
    const sag = (1 - u * u) * dip;
    tapePts.push(new THREE.Vector3(0, 0.26 + postHeightEdge - 0.02 - sag, z));
  }
  const tapeCurve = new THREE.CatmullRomCurve3(tapePts);
  const tapeGeo = new THREE.TubeGeometry(tapeCurve, 40, 0.022, 8, false);
  const tapeMesh = new THREE.Mesh(
    tapeGeo,
    new THREE.MeshStandardMaterial({
      color: 0xd8ff26,
      emissive: 0xd8ff26,
      emissiveIntensity: 1.45,
      roughness: 0.3,
    })
  );
  netGroup.add(tapeMesh);

  // Center net anchor strap
  const centerStrap = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, postHeightEdge - dip, 0.045),
    new THREE.MeshStandardMaterial({ color: 0xefefef, roughness: 0.6 })
  );
  centerStrap.position.set(0, 0.26 + (postHeightEdge - dip) * 0.5, 0);
  netGroup.add(centerStrap);
  group.add(netGroup);

  // Center emitter puck + upward volumetric hologram projection cone
  const emitterPuck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.06, 24), postMat);
  emitterPuck.position.set(0, 0.29, 0);
  group.add(emitterPuck);
  const emitterRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.016, 8, 28), underGlowMat);
  emitterRing.rotation.x = Math.PI / 2;
  emitterRing.position.set(0, 0.322, 0);
  group.add(emitterRing);

  // ==========================================================
  // FLOATING 3D WIREFRAME / POINT-CLOUD HOLOGRAM ABOVE THE NET
  // ==========================================================
  const holoRoot = new THREE.Group();
  holoRoot.position.set(0, 2.55, 0);

  // 1,600-point Fibonacci spherical tennis ball
  const dotCount = 1600;
  const dotPos = new Float32Array(dotCount * 3);
  const dotPhase = new Float32Array(dotCount);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const ballR = 0.64;

  for (let i = 0; i < dotCount; i++) {
    const y = 1 - (i / (dotCount - 1)) * 2;
    const radiusAtY = Math.sqrt(1 - y * y);
    const theta = goldenAngle * i;
    dotPos[i * 3] = Math.cos(theta) * radiusAtY * ballR;
    dotPos[i * 3 + 1] = y * ballR;
    dotPos[i * 3 + 2] = Math.sin(theta) * radiusAtY * ballR;
    dotPhase[i] = y;
  }

  const holoBallGeo = new THREE.BufferGeometry();
  holoBallGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3));
  holoBallGeo.setAttribute('aPhase', new THREE.BufferAttribute(dotPhase, 1));

  const holoShaderMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOverclock: { value: 0 },
      uBaseColor: { value: new THREE.Color(0xd8ff26) },
      uHotColor: { value: new THREE.Color(0xfff4a8) },
    },
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      uniform float uOverclock;
      varying float vScan;
      void main() {
        vec3 p = position;
        float pulse = 1.0 + 0.025 * sin(uTime * 3.0 + aPhase * 8.0) * (1.0 + uOverclock);
        p *= pulse;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((19.0 + uOverclock * 6.0) / -mvPosition.z, 1.6, 5.5);
        vScan = smoothstep(0.65, 1.0, sin(aPhase * 10.0 - uTime * 3.2));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uHotColor;
      uniform float uOverclock;
      varying float vScan;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = dot(c, c);
        if (d > 0.25) discard;
        float core = smoothstep(0.25, 0.02, d);
        vec3 col = mix(uBaseColor, uHotColor, vScan * 0.75 + uOverclock * 0.25) * 1.45;
        gl_FragColor = vec4(col, core * (0.72 + vScan * 0.28));
      }
    `,
  });

  const holoBallPoints = new THREE.Points(holoBallGeo, holoShaderMat);
  holoRoot.add(holoBallPoints);

  // Parametric figure-8 tennis ball seam curve
  const seamPts = [];
  for (let i = 0; i <= 140; i++) {
    const t = (i / 140) * Math.PI * 2;
    const sx = Math.sin(t) + 2 * Math.sin(2 * t);
    const sy = Math.cos(t) - 2 * Math.cos(2 * t);
    const sz = -Math.sin(3 * t) * 1.45;
    const len = Math.hypot(sx, sy, sz);
    seamPts.push(new THREE.Vector3((sx / len) * 0.658, (sy / len) * 0.658, (sz / len) * 0.658));
  }
  const seamCurve = new THREE.CatmullRomCurve3(seamPts, true);
  const seamTube = new THREE.Mesh(
    new THREE.TubeGeometry(seamCurve, 140, 0.011, 6, true),
    new THREE.MeshBasicMaterial({ color: 0xfffce0 })
  );
  holoRoot.add(seamTube);

  // Counter-rotating microchip / PCB trace ring around the holographic ball
  const chipRingGroup = new THREE.Group();
  chipRingGroup.rotation.set(0.32, 0, -0.22);

  const chipWirePts = [];
  const halfChip = 0.96;
  const chamfer = 0.22;
  const poly = [
    [-halfChip + chamfer, 0, -halfChip],
    [halfChip - chamfer, 0, -halfChip],
    [halfChip, 0, -halfChip + chamfer],
    [halfChip, 0, halfChip - chamfer],
    [halfChip - chamfer, 0, halfChip],
    [-halfChip + chamfer, 0, halfChip],
    [-halfChip, 0, halfChip - chamfer],
    [-halfChip, 0, -halfChip + chamfer],
  ];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    chipWirePts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  }
  // Inner circular IC trace ring
  const innerSegs = 40;
  for (let i = 0; i < innerSegs; i++) {
    const a0 = (i / innerSegs) * Math.PI * 2;
    const a1 = ((i + 1) / innerSegs) * Math.PI * 2;
    chipWirePts.push(
      Math.cos(a0) * 0.82,
      0,
      Math.sin(a0) * 0.82,
      Math.cos(a1) * 0.82,
      0,
      Math.sin(a1) * 0.82
    );
  }
  // Chip pin leads outward
  for (let i = -3; i <= 3; i += 2) {
    const d = i * 0.16;
    chipWirePts.push(d, 0, -halfChip, d, 0, -halfChip - 0.16);
    chipWirePts.push(d, 0, halfChip, d, 0, halfChip + 0.16);
    chipWirePts.push(-halfChip, 0, d, -halfChip - 0.16, 0, d);
    chipWirePts.push(halfChip, 0, d, halfChip + 0.16, 0, d);
  }

  const chipWireGeo = new THREE.BufferGeometry();
  chipWireGeo.setAttribute('position', new THREE.Float32BufferAttribute(chipWirePts, 3));
  const chipWireMat = new THREE.LineBasicMaterial({
    color: 0xd8ff26,
    transparent: true,
    opacity: 0.78,
  });
  const chipLines = new THREE.LineSegments(chipWireGeo, chipWireMat);
  chipRingGroup.add(chipLines);

  // Small glowing IC pin nodes
  const pinGeo = new THREE.BoxGeometry(0.036, 0.036, 0.036);
  const pinMat = new THREE.MeshBasicMaterial({ color: 0xffe84d });
  for (let i = -3; i <= 3; i += 2) {
    const d = i * 0.16;
    for (const [px, pz] of [
      [d, -halfChip - 0.18],
      [d, halfChip + 0.18],
      [-halfChip - 0.18, d],
      [halfChip + 0.18, d],
    ]) {
      const node = new THREE.Mesh(pinGeo, pinMat);
      node.position.set(px, 0, pz);
      chipRingGroup.add(node);
    }
  }
  holoRoot.add(chipRingGroup);

  // Crackling electric lightning arcs visible during Match Point / Overclock
  const arcGroup = new THREE.Group();
  arcGroup.visible = false;
  const arcLines = [];
  for (let a = 0; a < 4; a++) {
    const pts = new Float32Array(12 * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xfff480,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(geo, mat);
    arcGroup.add(line);
    arcLines.push({ line, geo, phase: a * 1.57 });
  }
  holoRoot.add(arcGroup);
  group.add(holoRoot);

  // ==========================================================
  // PHYSICS BALL VOLLEY SYSTEM (Triggered on Overclock / Volley)
  // ==========================================================
  const ballPool = [];
  const ballGeo = new THREE.SphereGeometry(0.09, 20, 16);
  const ballMat = new THREE.MeshStandardMaterial({
    map: ballTex,
    emissive: 0x627300,
    emissiveIntensity: 0.65,
    roughness: 0.72,
    metalness: 0.04,
  });
  const TRAIL_LEN = 14;

  for (let i = 0; i < 12; i++) {
    const mesh = new THREE.Mesh(ballGeo, ballMat);
    mesh.castShadow = true;
    mesh.visible = false;
    group.add(mesh);

    const trailPos = new Float32Array(TRAIL_LEN * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
    const trailMat = new THREE.LineBasicMaterial({
      color: 0xd8ff26,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
    });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    trailLine.visible = false;
    trailLine.frustumCulled = false;
    group.add(trailLine);

    ballPool.push({
      mesh,
      trailLine,
      trailGeo,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      spin: new THREE.Vector3(),
      history: [],
      life: 0,
      maxLife: 4.5,
      active: false,
    });
  }

  let volleyTimer = 0;
  let burstRemaining = 0;
  let overclockMode = false;
  let onBounceCallback = null;

  function spawnOneBall(b) {
    const fromLeft = Math.random() > 0.5;
    const xStart = fromLeft ? -3.7 : 3.7;
    const zStart = (Math.random() - 0.5) * 3.1;
    const zTarget = (Math.random() - 0.5) * 3.2;
    const xSpeed = (fromLeft ? 1 : -1) * (4.2 + Math.random() * 2.2);

    b.pos.set(xStart, 0.95 + Math.random() * 0.45, zStart);
    b.vel.set(xSpeed, 2.2 + Math.random() * 1.4, (zTarget - zStart) * 0.75);
    b.spin.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
    b.life = 0;
    b.maxLife = 3.2 + Math.random() * 1.2;
    b.history = [];
    b.active = true;
    b.mesh.visible = true;
    b.trailLine.visible = true;
  }

  function triggerVolley(burstCount = 8) {
    burstRemaining = Math.max(burstRemaining, burstCount);
    volleyTimer = 0;
  }

  function setOverclock(active) {
    overclockMode = active;
    arcGroup.visible = active;
    holoShaderMat.uniforms.uOverclock.value = active ? 1.0 : 0.0;
    underGlowMat.emissiveIntensity = active ? 1.45 : 1.08;
    lineMat.emissiveIntensity = active ? 1.72 : 1.28;
    tapeMesh.material.emissiveIntensity = active ? 1.85 : 1.45;
    if (active) {
      triggerVolley(12);
    }
  }

  function setHologramVisible(val) {
    holoRoot.visible = val;
    emitterRing.visible = val;
  }

  let arcTick = 0;
  function update(dt, elapsed) {
    const clampedDt = Math.min(dt, 0.05);
    holoShaderMat.uniforms.uTime.value = elapsed;

    // Smoothly levitate and spin centerpiece wireframe tennis hologram
    const spinMult = overclockMode ? 2.35 : 1.0;
    holoRoot.position.y = 2.55 + Math.sin(elapsed * 1.5) * 0.09;
    holoBallPoints.rotation.y += clampedDt * 0.48 * spinMult;
    holoBallPoints.rotation.x = Math.sin(elapsed * 0.5) * 0.22;
    seamTube.rotation.copy(holoBallPoints.rotation);
    chipRingGroup.rotation.y -= clampedDt * 0.72 * spinMult;
    chipRingGroup.rotation.z = -0.22 + Math.sin(elapsed * 0.9) * 0.08;

    // Update overclock lightning arcs around the floating ball
    if (overclockMode) {
      arcTick += clampedDt;
      if (arcTick > 0.045) {
        arcTick = 0;
        for (const arc of arcLines) {
          const arr = arc.geo.attributes.position.array;
          const a0 = elapsed * 2.5 + arc.phase;
          const r = 0.72;
          for (let s = 0; s < 12; s++) {
            const frac = s / 11;
            const ang = a0 + frac * 1.9;
            const jitter = (s === 0 || s === 11 ? 0 : 1) * (Math.random() - 0.5) * 0.22;
            arr[s * 3] = Math.cos(ang) * (r + jitter);
            arr[s * 3 + 1] = Math.sin(frac * Math.PI * 2 + arc.phase) * 0.42 + jitter;
            arr[s * 3 + 2] = Math.sin(ang) * (r + jitter);
          }
          arc.geo.attributes.position.needsUpdate = true;
        }
      }
    }

    // Spawn staggered balls in volley
    if (overclockMode || burstRemaining > 0) {
      volleyTimer -= clampedDt;
      if (volleyTimer <= 0) {
        const free = ballPool.find((b) => !b.active);
        if (free) {
          spawnOneBall(free);
          if (!overclockMode && burstRemaining > 0) burstRemaining--;
          volleyTimer = overclockMode ? 0.34 : 0.18;
        }
      }
    }

    // Step physics balls
    const floorY = 0.262 + 0.09;
    const gravity = -11.5;
    for (const b of ballPool) {
      if (!b.active) continue;
      b.life += clampedDt;
      b.vel.y += gravity * clampedDt;
      b.pos.addScaledVector(b.vel, clampedDt);
      b.mesh.rotation.x += b.spin.x * clampedDt;
      b.mesh.rotation.y += b.spin.y * clampedDt;

      // Court bounce
      if (
        b.pos.y <= floorY &&
        b.vel.y < 0 &&
        Math.abs(b.pos.x) < 5.2 &&
        Math.abs(b.pos.z) < 3.5
      ) {
        b.pos.y = floorY;
        b.vel.y = Math.abs(b.vel.y) * 0.78;
        b.vel.x *= 0.96;
        if (onBounceCallback) onBounceCallback(b);
      }

      // Soft net deflect if below net top
      if (Math.abs(b.pos.x) < 0.09 && b.pos.y < 0.92 && Math.abs(b.pos.z) < 2.55) {
        b.vel.x *= -0.55;
        b.pos.x = b.pos.x >= 0 ? 0.1 : -0.1;
      }

      b.mesh.position.copy(b.pos);

      b.history.unshift(b.pos.clone());
      if (b.history.length > TRAIL_LEN) b.history.length = TRAIL_LEN;
      const arr = b.trailGeo.attributes.position.array;
      for (let i = 0; i < TRAIL_LEN; i++) {
        const pt = b.history[Math.min(i, b.history.length - 1)];
        arr[i * 3] = pt.x;
        arr[i * 3 + 1] = pt.y;
        arr[i * 3 + 2] = pt.z;
      }
      b.trailGeo.attributes.position.needsUpdate = true;

      if (b.life >= b.maxLife || b.pos.y < -1.5 || Math.abs(b.pos.x) > 7.5) {
        b.active = false;
        b.mesh.visible = false;
        b.trailLine.visible = false;
      }
    }
  }

  scene.add(group);

  return {
    group,
    ballTex,
    steelTex,
    hazardTex,
    aoTex,
    triggerVolley,
    setOverclock,
    setHologramVisible,
    onBounce(cb) {
      onBounceCallback = cb;
    },
    update,
  };
}
