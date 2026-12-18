import * as THREE from 'three';
import gsap from 'gsap';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  createBrushedSteelTexture,
  createCarbonTexture,
  createHazardTexture,
  createPcbTexture,
  createTennisBallTexture,
  createContactShadowTexture,
} from './textures.js';
import zackAvatarUrl from './assets/zack-avatar-color.webp';
import zackDepthUrl from './assets/zack-avatar-depth.webp';
import zackPortraitUrl from './assets/zack-portrait.webp';

const PROJECTS = [
  {
    id: 'speakly',
    tab: '01 SPEAKLY',
    badge: 'HK HACKS 2026 // 3RD PLACE',
    title: 'SPEAKLY',
    summary: [
      'Free AAC communication web app built for autistic',
      'and non-speaking people to communicate faster.',
      'Instant symbol boards, sentence builder & speech',
      'output built open with zero paywalls.',
    ],
    tags: ['ACCESSIBILITY', 'SPEECH SYNTH', 'WEB APP', 'FREE FOREVER'],
    ctaLabel: 'OPEN GITHUB // SPEAKLY',
    ctaUrl: 'https://github.com/techzt13/speakly',
  },
  {
    id: 'bits',
    tab: '02 BITS & BOARDS',
    badge: 'FOUNDER & CREATOR',
    title: 'BITS & BOARDS',
    summary: [
      'Hardware and PCB hacking club created for young',
      'makers shipping real electronics.',
      'Learning SMD soldering, schematic capture, custom',
      'microcontroller boards & hands-on hardware builds.',
    ],
    tags: ['HARDWARE CLUB', 'CUSTOM PCBS', 'SOLDERING', 'FOUNDER'],
    ctaLabel: 'VISIT BITSANDBOARDS.XYZ',
    ctaUrl: 'https://bitsandboards.xyz',
  },
  {
    id: 'aios',
    tab: '03 AIOS',
    badge: 'AI SYSTEMS WORKBENCH',
    title: 'AIOS',
    summary: [
      'AI-native workspace & agent experimentation rig',
      'built for chaining local models, scripts & fast',
      'command workflows with zero sluggish bloat.',
      'Used to test uncensored models & AI tooling.',
    ],
    tags: ['AGENTS', 'LOCAL LLMS', 'WORKFLOW', 'PYTHON / TS'],
    ctaLabel: 'OPEN GITHUB // AIOS',
    ctaUrl: 'https://github.com/techzt13/AIOS',
  },
  {
    id: 'toolbox',
    tab: '04 TOOLBOX',
    badge: 'FAST DEV UTILITIES',
    title: 'TOOLBOX',
    summary: [
      'Tight collection of focused web and dev utilities',
      'built through fast vibe-coded prototypes.',
      'Built when off-the-shelf tools feel too noisy',
      'or overcomplicated for everyday shipping.',
    ],
    tags: ['VIBE CODED', 'WEB UTILS', 'GAMES & TOOLS', 'FAST BUILD'],
    ctaLabel: 'OPEN GITHUB // TOOLBOX',
    ctaUrl: 'https://github.com/techzt13/ToolBox',
  },
  {
    id: 'lablogs',
    tab: '05 LAB LOGS',
    badge: 'MATCH POINT UNLOCKED // FIELD NOTES',
    title: 'OVERCLOCK LOGS',
    summary: [
      '> Testing how web apps break (curiosity & puzzles)',
      '> Running uncensored quantized LLMs locally',
      '> Burning late-night hours fixing SMD solder bridges',
      '> Started by trying to jailbreak my first iPad Air',
    ],
    tags: ['WEB SECURITY', 'RAW WEIGHTS', 'HARDWARE LAB', 'NO PAYWALLS'],
    ctaLabel: 'EMAIL ZACKT.ATP@GMAIL.COM',
    ctaUrl: 'mailto:zackt.atp@gmail.com',
  },
];

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function createStations({ scene, maxAniso, arcadeGame, onProjectChange }) {
  const interactiveMeshes = [];
  const registerHit = (mesh, payload) => {
    mesh.userData = payload;
    interactiveMeshes.push(mesh);
  };

  const steelTex = createBrushedSteelTexture(maxAniso);
  const carbonTex = createCarbonTexture(maxAniso);
  const hazardTex = createHazardTexture(maxAniso, 4);
  const pcbTex = createPcbTexture(maxAniso);
  const ballTex = createTennisBallTexture(maxAniso);
  const aoTex = createContactShadowTexture();

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x181c24,
    map: steelTex,
    roughness: 0.4,
    metalness: 0.85,
  });
  const matteObsidianMat = new THREE.MeshStandardMaterial({
    color: 0x0e1116,
    roughness: 0.72,
    metalness: 0.35,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    roughness: 0.35,
    metalness: 0.55,
  });
  const voltMat = new THREE.MeshStandardMaterial({
    color: 0xd8ff26,
    emissive: 0xd8ff26,
    emissiveIntensity: 1.15,
    roughness: 0.25,
  });
  const satinVoltMat = new THREE.MeshStandardMaterial({
    color: 0xd8ff26,
    emissive: 0xd8ff26,
    emissiveIntensity: 0.38,
    roughness: 0.35,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: 0xffa629,
    emissive: 0xff9d1a,
    emissiveIntensity: 1.65,
    roughness: 0.28,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.55,
    metalness: 0.25,
  });

  // Texture loader helper
  const texLoader = new THREE.TextureLoader();

  // =========================================================================
  // COURTSIDE PLAYER 01: 3D DEPTH-DISPLACED AVATAR OF ZACK (-2.35, 0.26, 1.55)
  // =========================================================================
  const avatarStation = new THREE.Group();
  avatarStation.position.set(-2.35, 0.26, 1.55);

  // Hexagonal emitter pad
  const hexPad = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.055, 6), darkSteelMat);
  hexPad.position.y = 0.028;
  hexPad.castShadow = true;
  hexPad.receiveShadow = true;
  avatarStation.add(hexPad);

  const hexInner = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.06, 6), matteObsidianMat);
  hexInner.position.y = 0.03;
  avatarStation.add(hexInner);

  const hexRing = new THREE.Mesh(new THREE.TorusGeometry(0.59, 0.016, 6, 6), voltMat);
  hexRing.rotation.x = Math.PI / 2;
  hexRing.rotation.z = Math.PI / 6;
  hexRing.position.y = 0.058;
  avatarStation.add(hexRing);

  // Subtle upward holographic projection cone around shoes
  const padBeamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xd8ff26) },
      uOverclock: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOverclock;
      varying vec2 vUv;
      void main() {
        float fade = pow(1.0 - vUv.y, 1.9);
        float alpha = fade * (0.11 + uOverclock * 0.09);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const padBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.57, 0.52, 24, 1, true),
    padBeamMat
  );
  padBeam.position.y = 0.31;
  avatarStation.add(padBeam);

  // 42 rising micro holo-sparks around the pad
  const sparkCount = 42;
  const spPos = new Float32Array(sparkCount * 3);
  const spSeed = new Float32Array(sparkCount);
  for (let i = 0; i < sparkCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.28 + Math.random() * 0.32;
    spPos[i * 3] = Math.cos(a) * r;
    spPos[i * 3 + 1] = Math.random() * 1.75;
    spPos[i * 3 + 2] = Math.sin(a) * r;
    spSeed[i] = Math.random() * 6.28;
  }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  spGeo.setAttribute('aSeed', new THREE.BufferAttribute(spSeed, 1));
  const spMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOverclock: { value: 0 } },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform float uOverclock;
      varying float vFade;
      void main() {
        vec3 p = position;
        float cycle = fract(p.y * 0.52 + uTime * (0.18 + uOverclock * 0.16) + aSeed * 0.1);
        p.y = 0.08 + cycle * 1.72;
        p.x += sin(uTime * 1.6 + aSeed) * 0.04;
        p.z += cos(uTime * 1.3 + aSeed) * 0.04;
        vFade = sin(cycle * 3.14159) * (0.45 + uOverclock * 0.4);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(12.0 / -mv.z, 1.2, 4.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vFade;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = dot(d, d);
        if (r > 0.25) discard;
        gl_FragColor = vec4(vec3(0.85, 1.0, 0.15) * 1.3, smoothstep(0.25, 0.0, r) * vFade);
      }
    `,
  });
  const avatarSparks = new THREE.Points(spGeo, spMat);
  avatarStation.add(avatarSparks);

  // Depth-displaced real-face 3D hologram mesh (pivot damped smoothly toward camera yaw)
  const avatarPivot = new THREE.Group();
  avatarPivot.position.y = 0.056;
  avatarPivot.rotation.y = 0.48; // Face toward Overview camera initially

  const avatarColorTex = texLoader.load(zackAvatarUrl);
  avatarColorTex.colorSpace = THREE.SRGBColorSpace;
  avatarColorTex.anisotropy = Math.min(8, maxAniso);

  const avatarDepthTex = texLoader.load(zackDepthUrl);
  avatarDepthTex.colorSpace = THREE.NoColorSpace;
  avatarDepthTex.anisotropy = Math.min(8, maxAniso);

  // 3:4 aspect -> width 1.38, height 1.84 (subdivided 120 x 160 for true sculpted 3D relief)
  const avatarGeo = new THREE.PlaneGeometry(1.38, 1.84, 120, 160);
  avatarGeo.translate(0, 0.92, 0);

  const avatarMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: avatarColorTex },
      uDepth: { value: avatarDepthTex },
      uTime: { value: 0 },
      uOverclock: { value: 0 },
    },
    vertexShader: `
      uniform sampler2D uDepth;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vDepth;

      void main() {
        vUv = uv;
        float d = texture2D(uDepth, uv).r;
        vDepth = d;

        vec3 displaced = position;
        displaced.z += d * 0.34;

        // Compute smooth 3D relief normal from depth taps
        vec2 texel = vec2(1.0 / 512.0, 1.0 / 682.0) * 2.2;
        float dL = texture2D(uDepth, uv - vec2(texel.x, 0.0)).r;
        float dR = texture2D(uDepth, uv + vec2(texel.x, 0.0)).r;
        float dD = texture2D(uDepth, uv - vec2(0.0, texel.y)).r;
        float dU = texture2D(uDepth, uv + vec2(0.0, texel.y)).r;

        float sx = (dR - dL) * 0.34 / (texel.x * 1.38);
        float sy = (dU - dD) * 0.34 / (texel.y * 1.84);
        vec3 objNormal = normalize(vec3(-sx, -sy, 1.0));

        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * objNormal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uColor;
      uniform float uTime;
      uniform float uOverclock;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vDepth;

      void main() {
        vec4 tex = texture2D(uColor, vUv);
        if (tex.a < 0.08) discard;

        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.8);

        // Preserve Zack's authentic photo contrast without washing out dark clothes or blooming skin
        vec3 baseCol = tex.rgb * 1.02;

        // Crisp subtle optic-yellow stadium edge rim + balanced Overclock outline
        vec3 voltCol = vec3(0.76, 0.98, 0.05);
        vec3 col = baseCol + voltCol * fresnel * (0.22 + uOverclock * 0.42);

        // Gentle grounding hologram shimmer ONLY at ankle/shoe emitter zone (face stays 100% pure)
        float ankleMask = smoothstep(0.24, 0.0, vUv.y);
        float scan = 0.5 + 0.5 * sin(vUv.y * 240.0 - uTime * 9.0);
        col += voltCol * ankleMask * scan * (0.12 + uOverclock * 0.16);

        gl_FragColor = vec4(col, tex.a);
      }
    `,
  });

  const avatarMesh = new THREE.Mesh(avatarGeo, avatarMat);
  avatarPivot.add(avatarMesh);
  avatarStation.add(avatarPivot);

  const avatarHit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 1.85, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  avatarHit.position.y = 0.95;
  registerHit(avatarHit, { type: 'station', station: 'about', label: 'Zack Tudor — About & Tech Bench' });
  avatarStation.add(avatarHit);

  scene.add(avatarStation);

  // =========================================================================
  // STATION 1: PROJECTS — GIANT STEEL-TRUSS LED STADIUM JUMBOTRON
  // =========================================================================
  const jumbotron = new THREE.Group();
  jumbotron.position.set(-0.25, 0.26, -3.65);

  const buildTrussTower = (tx) => {
    const tGroup = new THREE.Group();
    tGroup.position.x = tx;
    const h = 3.55;
    const dx = 0.18;
    const dz = 0.18;

    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.56), darkSteelMat);
    basePlate.position.y = 0.04;
    basePlate.castShadow = true;
    tGroup.add(basePlate);

    const colGeo = new THREE.CylinderGeometry(0.028, 0.032, h, 8);
    for (const cx of [-dx, dx]) {
      for (const cz of [-dz, dz]) {
        const leg = new THREE.Mesh(colGeo, darkSteelMat);
        leg.position.set(cx, h * 0.5, cz);
        leg.castShadow = true;
        tGroup.add(leg);
      }
    }

    // Horizontal & diagonal zigzag bracing struts on front/side faces
    const braceMat = darkSteelMat;
    const levels = 6;
    const stepH = (h - 0.2) / levels;
    const addStrut = (p1, p2) => {
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, len, 6), braceMat);
      strut.position.addVectors(p1, p2).multiplyScalar(0.5);
      strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      tGroup.add(strut);
    };

    for (let i = 0; i < levels; i++) {
      const y0 = 0.12 + i * stepH;
      const y1 = y0 + stepH;
      // Front & back X diagonals
      addStrut(new THREE.Vector3(-dx, y0, dz), new THREE.Vector3(dx, y1, dz));
      addStrut(new THREE.Vector3(dx, y0, -dz), new THREE.Vector3(-dx, y1, -dz));
      // Left & right side diagonals
      addStrut(new THREE.Vector3(-dx, y0, -dz), new THREE.Vector3(-dx, y1, dz));
      addStrut(new THREE.Vector3(dx, y0, dz), new THREE.Vector3(dx, y1, -dz));
      // Horizontal ties
      addStrut(new THREE.Vector3(-dx, y1, dz), new THREE.Vector3(dx, y1, dz));
      addStrut(new THREE.Vector3(-dx, y1, -dz), new THREE.Vector3(dx, y1, -dz));
    }

    // Top yellow caution beacon
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.14, 12), amberMat);
    beacon.position.y = h + 0.07;
    tGroup.add(beacon);

    jumbotron.add(tGroup);
  };

  buildTrussTower(-2.12);
  buildTrussTower(2.12);

  // Top steel crossbeam spanning between truss towers
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(4.64, 0.16, 0.36), darkSteelMat);
  topBeam.position.set(0, 3.48, 0);
  topBeam.castShadow = true;
  jumbotron.add(topBeam);

  // Main screen housing + rear louver ribs
  const jumboHousing = new THREE.Mesh(
    new RoundedBoxGeometry(3.96, 2.24, 0.32, 3, 0.055),
    matteObsidianMat
  );
  jumboHousing.position.set(0, 2.15, 0);
  jumboHousing.castShadow = true;
  jumbotron.add(jumboHousing);

  // Volt-yellow top neon header plate ("ZACK TUDOR // WORK")
  const headerCanvas = makeCanvas(768, 96);
  const hctx = headerCanvas.getContext('2d');
  hctx.fillStyle = '#0c0e13';
  hctx.fillRect(0, 0, 768, 96);
  hctx.strokeStyle = '#d8ff26';
  hctx.lineWidth = 5;
  hctx.strokeRect(4, 4, 760, 88);
  hctx.fillStyle = '#d8ff26';
  hctx.font = '700 44px monospace';
  hctx.textAlign = 'center';
  hctx.textBaseline = 'middle';
  hctx.fillText('ZACK TUDOR // SELECTED WORK', 384, 50);

  const headerTex = new THREE.CanvasTexture(headerCanvas);
  headerTex.colorSpace = THREE.SRGBColorSpace;
  headerTex.anisotropy = Math.min(8, maxAniso);
  const headerPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(3.3, 0.36),
    new THREE.MeshBasicMaterial({ map: headerTex, color: 0xe6e6e6 })
  );
  headerPlate.position.set(0, 3.49, 0.185);
  jumbotron.add(headerPlate);

  // Interactive 1400 x 760 LED Screen
  const jumboW = 1400;
  const jumboH = 760;
  const jumboCanvas = makeCanvas(jumboW, jumboH);
  const jctx = jumboCanvas.getContext('2d');
  const jumboTex = new THREE.CanvasTexture(jumboCanvas);
  jumboTex.colorSpace = THREE.SRGBColorSpace;
  jumboTex.anisotropy = Math.min(8, maxAniso);

  let activeProjectIndex = 0;
  let overclockState = false;

  // Pixel bounds for clickable canvas rects -> UV lookup
  const JUMBO_TAB_RECTS = [];
  const JUMBO_CTA_RECT = { x: 64, y: 634, w: 500, h: 68 };

  function paintJumbotron() {
    const visibleProjects = overclockState ? PROJECTS : PROJECTS.slice(0, 4);
    if (activeProjectIndex >= visibleProjects.length) activeProjectIndex = 0;
    const proj = visibleProjects[activeProjectIndex];

    jctx.fillStyle = '#07090d';
    jctx.fillRect(0, 0, jumboW, jumboH);

    // Subtle dark stadium corner accents
    jctx.strokeStyle = 'rgba(216,255,38,0.22)';
    jctx.lineWidth = 3;
    jctx.strokeRect(20, 20, jumboW - 40, jumboH - 40);

    // Tab strip
    JUMBO_TAB_RECTS.length = 0;
    const tabCount = visibleProjects.length;
    const tabGap = 14;
    const stripW = jumboW - 88;
    const tabW = Math.floor((stripW - tabGap * (tabCount - 1)) / tabCount);
    const tabY = 44;
    const tabH = 66;

    for (let i = 0; i < tabCount; i++) {
      const tx = 44 + i * (tabW + tabGap);
      const isAct = i === activeProjectIndex;
      JUMBO_TAB_RECTS.push({ index: i, x: tx, y: tabY, w: tabW, h: tabH });

      jctx.fillStyle = isAct ? '#d8ff26' : '#12161f';
      jctx.fillRect(tx, tabY, tabW, tabH);
      jctx.strokeStyle = isAct ? '#d8ff26' : 'rgba(255,255,255,0.16)';
      jctx.lineWidth = 2;
      jctx.strokeRect(tx, tabY, tabW, tabH);

      jctx.fillStyle = isAct ? '#07080b' : '#b8c0cc';
      jctx.font = '700 22px monospace';
      jctx.textAlign = 'center';
      jctx.textBaseline = 'middle';
      jctx.fillText(visibleProjects[i].tab, tx + tabW * 0.5, tabY + tabH * 0.5, tabW - 18);
    }

    // Main project dossier block
    jctx.fillStyle = 'rgba(216,255,38,0.12)';
    jctx.fillRect(64, 148, 560, 42);
    jctx.fillStyle = '#d8ff26';
    jctx.font = '700 22px monospace';
    jctx.textAlign = 'left';
    jctx.fillText(proj.badge, 80, 170, 528);

    jctx.fillStyle = '#f5f6f0';
    jctx.font = '800 84px sans-serif';
    jctx.fillText(proj.title, 64, 265, 880);

    jctx.fillStyle = '#cfd5df';
    jctx.font = '400 32px sans-serif';
    proj.summary.forEach((line, idx) => {
      jctx.fillText(line, 64, 344 + idx * 46, 875);
    });

    // Tags
    let tagX = 64;
    const tagY = 554;
    for (const tag of proj.tags) {
      jctx.font = '700 19px monospace';
      const tw = jctx.measureText(tag).width + 34;
      jctx.fillStyle = '#131720';
      jctx.fillRect(tagX, tagY, tw, 42);
      jctx.strokeStyle = 'rgba(216,255,38,0.45)';
      jctx.lineWidth = 2;
      jctx.strokeRect(tagX, tagY, tw, 42);
      jctx.fillStyle = '#d8ff26';
      jctx.fillText(tag, tagX + 17, tagY + 22);
      tagX += tw + 14;
    }

    // Primary CTA pill
    jctx.fillStyle = '#d8ff26';
    jctx.fillRect(JUMBO_CTA_RECT.x, JUMBO_CTA_RECT.y, JUMBO_CTA_RECT.w, JUMBO_CTA_RECT.h);
    jctx.fillStyle = '#07080b';
    jctx.font = '700 24px monospace';
    jctx.textAlign = 'center';
    jctx.fillText(proj.ctaLabel + '  ->', JUMBO_CTA_RECT.x + JUMBO_CTA_RECT.w * 0.5, JUMBO_CTA_RECT.y + 35, JUMBO_CTA_RECT.w - 32);

    // Right-side scoreboard graphic card
    jctx.fillStyle = '#0d1017';
    jctx.fillRect(968, 152, 368, 550);
    jctx.strokeStyle = 'rgba(216,255,38,0.28)';
    jctx.strokeRect(968, 152, 368, 550);

    jctx.fillStyle = '#d8ff26';
    jctx.font = '700 20px monospace';
    jctx.textAlign = 'left';
    jctx.fillText('MATCH TELEMETRY', 996, 198);

    const rows = [
      ['BUILDER', 'ZACK TUDOR'],
      ['AGE / BASE', '13 // HK'],
      ['FOCUS', 'AI · HARDWARE · GAMES'],
      ['STACK', 'JS · PY · PCB · THREE'],
      ['TENNIS', 'TOURNAMENT PLAYER'],
      ['STATUS', overclockState ? 'OVERCLOCK ACTIVE' : 'ONLINE'],
    ];
    rows.forEach(([k, v], idx) => {
      const ry = 258 + idx * 72;
      jctx.fillStyle = '#7e8899';
      jctx.font = '700 16px monospace';
      jctx.fillText(k, 996, ry);
      jctx.fillStyle = k === 'STATUS' && overclockState ? '#d8ff26' : '#f2f4f8';
      jctx.font = '700 22px monospace';
      jctx.fillText(v, 996, ry + 26, 316);
    });

    // Subtle LED matrix grid lines (low alpha so text stays crisp)
    jctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < jumboH; y += 6) {
      jctx.fillRect(0, y, jumboW, 1.5);
    }

    jumboTex.needsUpdate = true;
  }

  paintJumbotron();

  // Calibrated slightly below bloom threshold so copy stays 100% readable
  const jumboScreenMat = new THREE.MeshBasicMaterial({ map: jumboTex, color: 0xe2e2e2 });
  const jumboScreen = new THREE.Mesh(new THREE.PlaneGeometry(3.68, 1.98), jumboScreenMat);
  jumboScreen.position.set(0, 2.15, 0.168);
  registerHit(jumboScreen, {
    type: 'jumbotron-screen',
    station: 'projects',
    label: 'Projects Scoreboard — Click tabs or buttons',
    onUvClick: (uv) => {
      const px = uv.x * jumboW;
      const py = (1 - uv.y) * jumboH;
      for (const r of JUMBO_TAB_RECTS) {
        if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
          setActiveProject(r.index);
          return { action: 'tab', index: r.index };
        }
      }
      if (
        px >= JUMBO_CTA_RECT.x &&
        px <= JUMBO_CTA_RECT.x + JUMBO_CTA_RECT.w &&
        py >= JUMBO_CTA_RECT.y &&
        py <= JUMBO_CTA_RECT.y + JUMBO_CTA_RECT.h
      ) {
        const list = overclockState ? PROJECTS : PROJECTS.slice(0, 4);
        const target = list[activeProjectIndex];
        return { action: 'link', url: target.ctaUrl };
      }
      return { action: 'focus' };
    },
  });
  jumbotron.add(jumboScreen);

  function setActiveProject(idx) {
    const visible = overclockState ? PROJECTS : PROJECTS.slice(0, 4);
    activeProjectIndex = Math.max(0, Math.min(visible.length - 1, idx));
    paintJumbotron();
    if (onProjectChange) onProjectChange(activeProjectIndex, visible);
  }

  scene.add(jumbotron);

  // =========================================================================
  // STATION 2: ABOUT — COURTSIDE HARDWARE & SOLDERING BENCH (-4.88, 0.26, -0.25)
  // =========================================================================
  const benchGroup = new THREE.Group();
  benchGroup.position.set(-4.88, 0.26, -0.25);
  benchGroup.rotation.y = Math.PI / 2; // Facing +X toward center court

  // Ground contact shadow beneath bench
  const benchAo = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 1.8),
    new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  benchAo.rotation.x = -Math.PI / 2;
  benchAo.position.y = 0.004;
  benchGroup.add(benchAo);

  // Heavy tubular steel legs & bottom stretcher
  for (const lx of [-1.42, 1.42]) {
    for (const lz of [-0.42, 0.42]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), darkSteelMat);
      leg.position.set(lx, 0.45, lz);
      leg.castShadow = true;
      benchGroup.add(leg);
    }
    const sideStrut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.88), darkSteelMat);
    sideStrut.position.set(lx, 0.22, 0);
    benchGroup.add(sideStrut);
  }
  const backStrut = new THREE.Mesh(new THREE.BoxGeometry(2.88, 0.06, 0.06), darkSteelMat);
  backStrut.position.set(0, 0.22, -0.42);
  benchGroup.add(backStrut);

  // Benchtop matte dark rubber ESD soldering mat surface
  const benchTop = new THREE.Mesh(
    new RoundedBoxGeometry(3.12, 0.075, 1.06, 2, 0.02),
    matteObsidianMat
  );
  benchTop.position.set(0, 0.93, 0);
  benchTop.castShadow = true;
  benchTop.receiveShadow = true;
  benchGroup.add(benchTop);

  // Front yellow accent edge strip along workbench
  const benchStrip = new THREE.Mesh(new THREE.BoxGeometry(3.04, 0.02, 0.02), satinVoltMat);
  benchStrip.position.set(0, 0.935, 0.535);
  benchGroup.add(benchStrip);

  // Back riser columns & cantilevered canopy roof
  for (const rx of [-1.44, 1.44]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.56, 0.08), darkSteelMat);
    upright.position.set(rx, 1.72, -0.44);
    upright.castShadow = true;
    benchGroup.add(upright);
  }

  const shelf = new THREE.Mesh(new RoundedBoxGeometry(2.96, 0.05, 0.36, 2, 0.01), darkSteelMat);
  shelf.position.set(0, 1.98, -0.32);
  shelf.castShadow = true;
  benchGroup.add(shelf);

  const canopy = new THREE.Mesh(new RoundedBoxGeometry(3.26, 0.12, 1.18, 2, 0.025), darkSteelMat);
  canopy.position.set(0, 2.52, -0.02);
  canopy.castShadow = true;
  benchGroup.add(canopy);

  // Under-canopy yellow light bar
  const underLed = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.025, 0.04), satinVoltMat);
  underLed.position.set(0, 2.45, 0.38);
  benchGroup.add(underLed);

  // Canopy front backlit nameplate ("ZACK // TECH BENCH")
  const fasciaCanvas = makeCanvas(640, 80);
  const fctx = fasciaCanvas.getContext('2d');
  fctx.fillStyle = '#0a0c10';
  fctx.fillRect(0, 0, 640, 80);
  fctx.fillStyle = '#d8ff26';
  fctx.fillRect(0, 0, 14, 80);
  fctx.font = '700 36px monospace';
  fctx.textAlign = 'center';
  fctx.textBaseline = 'middle';
  fctx.fillText('ZACK // TECH BENCH', 326, 42);
  const fasciaTex = new THREE.CanvasTexture(fasciaCanvas);
  fasciaTex.colorSpace = THREE.SRGBColorSpace;
  const fasciaSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.24),
    new THREE.MeshBasicMaterial({ map: fasciaTex, color: 0xe6e6e6 })
  );
  fasciaSign.position.set(0, 2.52, 0.575);
  benchGroup.add(fasciaSign);

  // LEFT BEVELED MONITOR (16:10 widescreen framing Zack's real untouched portrait)
  const monStandL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.06), darkSteelMat);
  monStandL.position.set(-0.68, 1.15, -0.26);
  benchGroup.add(monStandL);

  const monLeftGroup = new THREE.Group();
  monLeftGroup.position.set(-0.68, 1.46, -0.22);
  monLeftGroup.rotation.y = 0.14;

  const monFrameL = new THREE.Mesh(
    new RoundedBoxGeometry(0.94, 0.61, 0.055, 2, 0.015),
    darkSteelMat
  );
  monFrameL.castShadow = true;
  monLeftGroup.add(monFrameL);

  const monCanvasL = makeCanvas(1024, 640);
  const mlctx = monCanvasL.getContext('2d');
  const monTexL = new THREE.CanvasTexture(monCanvasL);
  monTexL.colorSpace = THREE.SRGBColorSpace;
  monTexL.anisotropy = Math.min(8, maxAniso);

  const portraitImg = new Image();
  portraitImg.src = zackPortraitUrl;
  const paintPortraitMonitor = () => {
    mlctx.fillStyle = '#080a0e';
    mlctx.fillRect(0, 0, 1024, 640);
    if (portraitImg.complete && portraitImg.naturalWidth > 0) {
      mlctx.drawImage(portraitImg, 0, 0, 1024, 640);
    }
    // Crisp dark studio footer bar with Builder ID
    mlctx.fillStyle = 'rgba(7,8,11,0.86)';
    mlctx.fillRect(0, 562, 1024, 78);
    mlctx.fillStyle = '#d8ff26';
    mlctx.fillRect(0, 562, 1024, 4);
    mlctx.font = '700 26px monospace';
    mlctx.textAlign = 'left';
    mlctx.fillText('PLAYER // ZACK TUDOR', 28, 608);
    mlctx.fillStyle = '#e8ecf2';
    mlctx.textAlign = 'right';
    mlctx.fillText('AGE 13 · HONG KONG', 996, 608);
    monTexL.needsUpdate = true;
  };
  portraitImg.onload = paintPortraitMonitor;
  paintPortraitMonitor();

  const monScreenL = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86, 0.54),
    new THREE.MeshBasicMaterial({ map: monTexL, color: 0xdddddd })
  );
  monScreenL.position.z = 0.03;
  monLeftGroup.add(monScreenL);
  registerHit(monFrameL, { type: 'station', station: 'about', label: 'Zack Tudor — Builder Profile' });
  benchGroup.add(monLeftGroup);

  // RIGHT BEVELED MONITOR (16:10 widescreen crisp About bio)
  const monStandR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.06), darkSteelMat);
  monStandR.position.set(0.38, 1.15, -0.26);
  benchGroup.add(monStandR);

  const monRightGroup = new THREE.Group();
  monRightGroup.position.set(0.38, 1.46, -0.22);
  monRightGroup.rotation.y = -0.1;

  const monFrameR = new THREE.Mesh(
    new RoundedBoxGeometry(1.02, 0.64, 0.055, 2, 0.015),
    darkSteelMat
  );
  monFrameR.castShadow = true;
  monRightGroup.add(monFrameR);

  const bioCanvas = makeCanvas(1024, 640);
  const bctx = bioCanvas.getContext('2d');
  bctx.fillStyle = '#07090d';
  bctx.fillRect(0, 0, 1024, 640);
  bctx.strokeStyle = 'rgba(216,255,38,0.35)';
  bctx.lineWidth = 4;
  bctx.strokeRect(14, 14, 996, 612);
  bctx.fillStyle = '#d8ff26';
  bctx.fillRect(14, 14, 996, 56);
  bctx.fillStyle = '#07080b';
  bctx.font = '700 28px monospace';
  bctx.fillText('SYSTEM BIO // TECHZT13', 36, 51);

  const bioLines = [
    ['WHO', 'Zack Tudor, 13. Living in Hong Kong.'],
    ['AI & DEV', 'Vibe coding, shipping games, testing uncensored LLMs.'],
    ['HARDWARE', 'Founder of Bits & Boards. Learning SMD & custom PCBs.'],
    ['SECURITY', 'Poking at web security for fun to see how things tick.'],
    ['TENNIS', 'Competitive tournament player. Fast, aggressive court mindset.'],
    ['ORIGIN', 'Got grounded trying to jailbreak my first iPad Air.'],
  ];
  bioLines.forEach(([k, v], i) => {
    const yy = 128 + i * 82;
    bctx.fillStyle = '#d8ff26';
    bctx.font = '700 22px monospace';
    bctx.fillText(k, 40, yy);
    bctx.fillStyle = '#e8ecf2';
    bctx.font = '400 25px sans-serif';
    bctx.fillText(v, 40, yy + 32);
  });

  const bioTex = new THREE.CanvasTexture(bioCanvas);
  bioTex.colorSpace = THREE.SRGBColorSpace;
  bioTex.anisotropy = Math.min(8, maxAniso);
  const monScreenR = new THREE.Mesh(
    new THREE.PlaneGeometry(0.94, 0.57),
    new THREE.MeshBasicMaterial({ map: bioTex, color: 0xe2e2e2 })
  );
  monScreenR.position.z = 0.03;
  monRightGroup.add(monScreenR);
  registerHit(monFrameR, { type: 'station', station: 'about', label: 'About Zack — Read Bio' });
  benchGroup.add(monRightGroup);

  // Precision Soldering Station (`350°C` digital box + tilted hot iron + rising flux smoke clear left of monitors)
  const solderBox = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.14, 0.2, 2, 0.015), darkSteelMat);
  solderBox.position.set(-1.32, 1.04, 0.24);
  solderBox.castShadow = true;
  benchGroup.add(solderBox);

  const oledCanv = makeCanvas(128, 64);
  const octx = oledCanv.getContext('2d');
  octx.fillStyle = '#07080b';
  octx.fillRect(0, 0, 128, 64);
  octx.fillStyle = '#d8ff26';
  octx.font = '700 34px monospace';
  octx.textAlign = 'center';
  octx.fillText('350 C', 64, 44);
  const oledTex = new THREE.CanvasTexture(oledCanv);
  oledTex.colorSpace = THREE.SRGBColorSpace;
  const oledDisplay = new THREE.Mesh(
    new THREE.PlaneGeometry(0.14, 0.065),
    new THREE.MeshBasicMaterial({ map: oledTex })
  );
  oledDisplay.position.set(-1.32, 1.05, 0.342);
  benchGroup.add(oledDisplay);

  const solderStand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.16), darkSteelMat);
  solderStand.position.set(-1.08, 0.98, 0.26);
  benchGroup.add(solderStand);

  const ironGroup = new THREE.Group();
  ironGroup.position.set(-1.08, 1.06, 0.26);
  ironGroup.rotation.set(-0.55, 0.2, -0.3);
  const ironGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.15, 10), matteObsidianMat);
  ironGroup.add(ironGrip);
  const ironShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.12, 8), darkSteelMat);
  ironShaft.position.y = 0.13;
  ironGroup.add(ironShaft);
  const ironTip = new THREE.Mesh(
    new THREE.ConeGeometry(0.007, 0.04, 8),
    new THREE.MeshStandardMaterial({
      color: 0xff8022,
      emissive: 0xff6200,
      emissiveIntensity: 2.0,
    })
  );
  ironTip.position.y = 0.205;
  ironGroup.add(ironTip);
  benchGroup.add(ironGroup);

  // Translucent rising solder flux-smoke particles clear left of portrait monitor
  const smokeCount = 14;
  const smPos = new Float32Array(smokeCount * 3);
  const smSeed = new Float32Array(smokeCount);
  for (let i = 0; i < smokeCount; i++) {
    smPos[i * 3] = 0;
    smPos[i * 3 + 1] = i / smokeCount;
    smPos[i * 3 + 2] = 0;
    smSeed[i] = Math.random() * 6.28;
  }
  const smGeo = new THREE.BufferGeometry();
  smGeo.setAttribute('position', new THREE.BufferAttribute(smPos, 3));
  smGeo.setAttribute('aSeed', new THREE.BufferAttribute(smSeed, 1));
  const smMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      varying float vAlpha;
      void main() {
        float life = fract(position.y + uTime * 0.26);
        vec3 p = vec3(
          sin(life * 7.0 + aSeed + uTime) * (0.012 + life * 0.035),
          life * 0.36,
          cos(life * 5.0 + aSeed) * (0.012 + life * 0.025)
        );
        vAlpha = sin(life * 3.14159) * 0.22;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((8.0 + life * 12.0) / -mv.z, 1.5, 9.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = dot(c, c);
        if (r > 0.25) discard;
        gl_FragColor = vec4(vec3(0.75, 0.8, 0.85), smoothstep(0.25, 0.0, r) * vAlpha);
      }
    `,
  });
  const fluxSmoke = new THREE.Points(smGeo, smMat);
  fluxSmoke.position.set(-1.12, 1.24, 0.22);
  benchGroup.add(fluxSmoke);

  // Custom PCB & curved TubeGeometry jumper wires
  const pcbBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.016, 0.36),
    new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.42, metalness: 0.38 })
  );
  pcbBoard.position.set(-0.2, 0.975, 0.16);
  benchGroup.add(pcbBoard);

  const wireColors = [0xd8ff26, 0xff9d1a, 0xffffff];
  for (let w = 0; w < 3; w++) {
    const wc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34 + w * 0.06, 0.985, 0.18),
      new THREE.Vector3(-0.26 + w * 0.06, 1.08 + w * 0.015, 0.12),
      new THREE.Vector3(-0.08 + w * 0.04, 0.985, 0.18),
    ]);
    const wMesh = new THREE.Mesh(
      new THREE.TubeGeometry(wc, 16, 0.0055, 6, false),
      new THREE.MeshStandardMaterial({ color: wireColors[w], roughness: 0.45 })
    );
    benchGroup.add(wMesh);
  }

  const pcbBlinkLeds = [];
  for (let i = 0; i < 3; i++) {
    const ledM = new THREE.MeshBasicMaterial({ color: i === 1 ? 0xffb32c : 0xd8ff26 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.016, 0.02), ledM);
    led.position.set(-0.3 + i * 0.09, 0.99, 0.06);
    benchGroup.add(led);
    pcbBlinkLeds.push(ledM);
  }

  // Jailbroken iPad Air on anodized angled stand
  const ipadStand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.18), darkSteelMat);
  ipadStand.position.set(0.92, 0.978, 0.15);
  benchGroup.add(ipadStand);

  const ipadGroup = new THREE.Group();
  ipadGroup.position.set(0.92, 1.13, 0.14);
  ipadGroup.rotation.set(-0.32, -0.25, 0);
  const ipadBody = new THREE.Mesh(
    new RoundedBoxGeometry(0.28, 0.38, 0.016, 2, 0.01),
    darkSteelMat
  );
  ipadBody.castShadow = true;
  ipadGroup.add(ipadBody);

  const ipadCanv = makeCanvas(256, 340);
  const ictx = ipadCanv.getContext('2d');
  ictx.fillStyle = '#07080b';
  ictx.fillRect(0, 0, 256, 340);
  ictx.fillStyle = '#d8ff26';
  ictx.font = '700 18px monospace';
  ictx.fillText('root@ipad-air:~#', 18, 42);
  ictx.fillStyle = '#cfd5df';
  ictx.font = '400 16px monospace';
  ictx.fillText('./jb_unlock --ok', 18, 76);
  ictx.fillText('access: GRANTED', 18, 108);
  ictx.fillStyle = '#ff9d1a';
  ictx.fillText('[!] parents_alert', 18, 152);
  ictx.fillStyle = '#d8ff26';
  ictx.fillRect(18, 178, 16, 22);
  const ipadTex = new THREE.CanvasTexture(ipadCanv);
  ipadTex.colorSpace = THREE.SRGBColorSpace;
  const ipadScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.34),
    new THREE.MeshBasicMaterial({ map: ipadTex, color: 0xe6e6e6 })
  );
  ipadScreen.position.z = 0.0095;
  ipadGroup.add(ipadScreen);
  registerHit(ipadBody, {
    type: 'toast',
    label: 'iPad Air — Got grounded trying to jailbreak this',
    message: 'Started tinkering on an iPad Air — got grounded trying to jailbreak it.',
  });
  benchGroup.add(ipadGroup);

  // HK Hacks 2026 3rd-Place Trophy on upper shelf
  const trophyGroup = new THREE.Group();
  trophyGroup.position.set(1.06, 2.02, -0.32);
  const tBase = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.14), matteObsidianMat);
  tBase.position.y = 0.04;
  trophyGroup.add(tBase);
  const tBlade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.11, 0.34, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffd24c,
      emissive: 0x705400,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.88,
    })
  );
  tBlade.position.y = 0.25;
  trophyGroup.add(tBlade);
  registerHit(tBlade, {
    type: 'toast',
    label: 'HK Hacks 2026 — 3rd Place (Speakly)',
    message: 'Speakly won 3rd place at HK Hacks 2026.',
  });
  benchGroup.add(trophyGroup);

  // Subtle courtside tour bag + wire ball hopper next to bench (+1.82 local X -> along -X apron)
  const bagGroup = new THREE.Group();
  bagGroup.position.set(1.9, 0, -0.15);
  const tourBag = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.72, 0.28, 2, 0.08), carbonMat);
  tourBag.position.y = 0.36;
  tourBag.rotation.z = 0.08;
  tourBag.castShadow = true;
  bagGroup.add(tourBag);
  const bagStripe = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.08, 0.29), satinVoltMat);
  bagStripe.position.y = 0.48;
  bagGroup.add(bagStripe);

  // Wire ball basket + 12 textured optic-yellow tennis balls
  const basket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.2, 0.32, 12, 1, true),
    darkSteelMat
  );
  basket.position.set(0.06, 0.17, 0.46);
  bagGroup.add(basket);
  const hopperBallMat = new THREE.MeshStandardMaterial({
    map: ballTex,
    roughness: 0.75,
    metalness: 0.04,
  });
  const hBallGeo = new THREE.SphereGeometry(0.065, 14, 12);
  for (let b = 0; b < 11; b++) {
    const bm = new THREE.Mesh(hBallGeo, hopperBallMat);
    const layer = Math.floor(b / 5);
    const ang = (b % 5) * 1.25 + layer * 0.5;
    const rad = b === 10 ? 0 : 0.1;
    bm.position.set(0.06 + Math.cos(ang) * rad, 0.14 + layer * 0.085, 0.46 + Math.sin(ang) * rad);
    bm.rotation.set(b, b * 1.3, 0);
    bagGroup.add(bm);
  }
  benchGroup.add(bagGroup);

  scene.add(benchGroup);

  // =========================================================================
  // STATION 3: ARCADE — SCULPTED CYBER-TENNIS CABINET (+4.85, 0.26, -1.15)
  // =========================================================================
  const arcadeGroup = new THREE.Group();
  arcadeGroup.position.set(4.85, 0.26, -1.15);
  arcadeGroup.rotation.y = -Math.PI / 2; // Facing -X toward center court

  const arcAo = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.4),
    new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  arcAo.rotation.x = -Math.PI / 2;
  arcAo.position.y = 0.004;
  arcadeGroup.add(arcAo);

  // Classic curved arcade silhouette along Y-Z then rotated so X is cabinet width
  const cabShape = new THREE.Shape();
  cabShape.moveTo(-0.48, 0.0);
  cabShape.lineTo(0.46, 0.0);
  cabShape.lineTo(0.46, 0.88);
  cabShape.lineTo(0.54, 0.94);
  cabShape.lineTo(0.32, 1.06);
  cabShape.lineTo(0.18, 1.62);
  cabShape.lineTo(0.42, 1.82);
  cabShape.lineTo(0.38, 2.08);
  cabShape.lineTo(-0.32, 2.08);
  cabShape.lineTo(-0.48, 1.56);
  cabShape.closePath();

  const cabGeo = new THREE.ExtrudeGeometry(cabShape, {
    depth: 0.88,
    bevelEnabled: true,
    bevelSize: 0.02,
    bevelThickness: 0.02,
  });
  cabGeo.translate(0, 0, -0.44);
  cabGeo.rotateY(-Math.PI / 2); // Front profile (+X) rotates cleanly onto +Z facing center court!

  const cabMesh = new THREE.Mesh(cabGeo, darkSteelMat);
  cabMesh.castShadow = true;
  cabMesh.receiveShadow = true;
  arcadeGroup.add(cabMesh);

  // Glowing optic-yellow side T-molding contour lines along both edges
  const tMoldPts = [
    new THREE.Vector3(0.46, 0.88, 0),
    new THREE.Vector3(0.54, 0.94, 0),
    new THREE.Vector3(0.32, 1.06, 0),
    new THREE.Vector3(0.18, 1.62, 0),
    new THREE.Vector3(0.42, 1.82, 0),
    new THREE.Vector3(0.38, 2.08, 0),
    new THREE.Vector3(-0.32, 2.08, 0),
  ];
  for (const sx of [-0.465, 0.465]) {
    const pts3 = tMoldPts.map((p) => new THREE.Vector3(sx, p.y, p.x));
    const tCurve = new THREE.CatmullRomCurve3(pts3);
    const tMesh = new THREE.Mesh(new THREE.TubeGeometry(tCurve, 28, 0.013, 6, false), satinVoltMat);
    arcadeGroup.add(tMesh);
  }

  // Front coin door + glowing yellow insert slot
  const coinDoor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.03), matteObsidianMat);
  coinDoor.position.set(0, 0.44, 0.475);
  arcadeGroup.add(coinDoor);
  for (const cx of [-0.1, 0.1]) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.04), amberMat);
    slot.position.set(cx, 0.5, 0.485);
    arcadeGroup.add(slot);
  }

  // Backlit Marquee ("COURT RALLY // 01")
  const marqCanv = makeCanvas(512, 128);
  const mqctx = marqCanv.getContext('2d');
  mqctx.fillStyle = '#07080b';
  mqctx.fillRect(0, 0, 512, 128);
  mqctx.strokeStyle = '#d8ff26';
  mqctx.lineWidth = 6;
  mqctx.strokeRect(8, 8, 496, 112);
  mqctx.fillStyle = '#d8ff26';
  mqctx.font = '800 44px sans-serif';
  mqctx.textAlign = 'center';
  mqctx.fillText('COURT RALLY', 256, 66);
  mqctx.fillStyle = '#f5f6f0';
  mqctx.font = '700 20px monospace';
  mqctx.fillText('PLAYABLE // TELEMETRY ARCADE', 256, 102);

  const marqTex = new THREE.CanvasTexture(marqCanv);
  marqTex.colorSpace = THREE.SRGBColorSpace;
  const marquee = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.24),
    new THREE.MeshBasicMaterial({ map: marqTex, color: 0xe6e6e6 })
  );
  marquee.position.set(0, 1.95, 0.425);
  marquee.rotation.x = 0.15;
  arcadeGroup.add(marquee);

  // Recessed dark CRT shroud bezel + live Playable 60fps CRT Screen angled cleanly inside bay
  const crtBezel = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.64, 0.03), matteObsidianMat);
  crtBezel.position.set(0, 1.35, 0.27);
  crtBezel.rotation.x = -0.245;
  arcadeGroup.add(crtBezel);

  const crtScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.58),
    new THREE.MeshBasicMaterial({ map: arcadeGame.texture, color: 0xe4e4e4 })
  );
  crtScreen.position.set(0, 1.35, 0.292);
  crtScreen.rotation.x = -0.245;
  arcadeGroup.add(crtScreen);

  registerHit(crtScreen, {
    type: 'arcade-screen',
    station: 'arcade',
    label: 'Play Court Rally Arcade',
    onUvHover: (uv) => arcadeGame.setPointerNorm(uv.x),
    onUvClick: (uv) => {
      arcadeGame.setPointerNorm(uv.x);
      arcadeGame.startOrServe();
    },
  });

  // Crisp Arcade side art decals seated strictly inside lower vertical cabinet bounds
  const sideArtCanv = makeCanvas(512, 512);
  const sctx = sideArtCanv.getContext('2d');
  sctx.fillStyle = '#0c0f15';
  sctx.fillRect(0, 0, 512, 512);
  sctx.fillStyle = '#d8ff26';
  sctx.fillRect(36, 44, 24, 424);
  sctx.fillRect(74, 44, 8, 424);
  sctx.fillStyle = '#f5f6f0';
  sctx.font = '800 54px sans-serif';
  sctx.textAlign = 'left';
  sctx.fillText('COURT', 118, 224);
  sctx.fillText('RALLY', 118, 282);
  sctx.fillStyle = '#d8ff26';
  sctx.font = '700 28px monospace';
  sctx.fillText('UNIT 01 // ARC', 118, 336);
  const sideArtTex = new THREE.CanvasTexture(sideArtCanv);
  sideArtTex.colorSpace = THREE.SRGBColorSpace;
  const sideArtMat = new THREE.MeshBasicMaterial({ map: sideArtTex, color: 0xe0e0e0 });
  for (const [sx, ry] of [
    [-0.464, -Math.PI / 2],
    [0.464, Math.PI / 2],
  ]) {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.66), sideArtMat);
    decal.position.set(sx, 0.49, -0.02);
    decal.rotation.y = ry;
    arcadeGroup.add(decal);
  }

  // Control Deck with matte beveled plate, non-blooming satinVolt joystick & clickable push buttons
  const controlDeckPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.032, 0.24),
    matteObsidianMat
  );
  controlDeckPlate.position.set(0, 0.985, 0.43);
  controlDeckPlate.rotation.x = 0.26;
  arcadeGroup.add(controlDeckPlate);

  const joystickPivot = new THREE.Group();
  joystickPivot.position.set(-0.18, 0.99, 0.43);
  const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.095, 8), darkSteelMat);
  stickShaft.position.y = 0.048;
  joystickPivot.add(stickShaft);
  const stickBall = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 12), satinVoltMat);
  stickBall.position.y = 0.1;
  joystickPivot.add(stickBall);
  arcadeGroup.add(joystickPivot);

  for (const [bx, bz, bmat] of [
    [0.14, 0.44, satinVoltMat],
    [0.24, 0.41, amberMat],
  ]) {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.025, 14), bmat);
    btn.position.set(bx, 1.005, bz);
    btn.rotation.x = 0.26;
    registerHit(btn, { type: 'arcade-serve', station: 'arcade', label: 'Serve / Restart Rally' });
    arcadeGroup.add(btn);
  }

  scene.add(arcadeGroup);

  // =========================================================================
  // STATION 4: CONTACT — UMPIRE COMMS TOWER & MATCH POINT LEVER (+4.85, 0.26, +1.45)
  // =========================================================================
  const contactGroup = new THREE.Group();
  contactGroup.position.set(4.85, 0.26, 1.45);
  contactGroup.rotation.y = -Math.PI / 2; // Facing -X

  const conAo = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  conAo.rotation.x = -Math.PI / 2;
  conAo.position.y = 0.004;
  contactGroup.add(conAo);

  const towerPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.22, 0.72), hazardMat);
  towerPlinth.position.y = 0.11;
  towerPlinth.castShadow = true;
  contactGroup.add(towerPlinth);

  const towerBody = new THREE.Mesh(
    new RoundedBoxGeometry(0.86, 2.05, 0.6, 2, 0.03),
    darkSteelMat
  );
  towerBody.position.y = 1.24;
  towerBody.castShadow = true;
  contactGroup.add(towerBody);

  // Sleek glowing volt crown accent on Comms Tower top
  const towerCrown = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 0.62), satinVoltMat);
  towerCrown.position.y = 2.24;
  contactGroup.add(towerCrown);

  // Industrial rear louver vent slats so back face looks crisp in Overview
  for (let v = 0; v < 5; v++) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.045, 0.03), matteObsidianMat);
    vent.position.set(0, 0.72 + v * 0.16, -0.305);
    contactGroup.add(vent);
  }

  // Double-sided glowing vertical blade neon ("TECHZT13") visible in both Overview & Contact
  const bladeFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.45, 0.28), matteObsidianMat);
  bladeFrame.position.set(0.47, 1.38, 0.06);
  contactGroup.add(bladeFrame);

  const bladeCanv = makeCanvas(128, 512);
  const blctx = bladeCanv.getContext('2d');
  blctx.fillStyle = '#07080b';
  blctx.fillRect(0, 0, 128, 512);
  blctx.strokeStyle = '#d8ff26';
  blctx.lineWidth = 6;
  blctx.strokeRect(8, 8, 112, 496);
  blctx.save();
  blctx.translate(64, 256);
  blctx.rotate(-Math.PI / 2);
  blctx.fillStyle = '#d8ff26';
  blctx.font = '800 54px monospace';
  blctx.textAlign = 'center';
  blctx.textBaseline = 'middle';
  blctx.fillText('TECHZT13', 0, 0);
  blctx.restore();
  const bladeTex = new THREE.CanvasTexture(bladeCanv);
  bladeTex.colorSpace = THREE.SRGBColorSpace;
  const bladeFaceMat = new THREE.MeshBasicMaterial({ map: bladeTex, color: 0xefefef });
  const bladeFace = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 1.38), bladeFaceMat);
  bladeFace.position.set(0.47, 1.38, 0.205);
  contactGroup.add(bladeFace);

  const bladeFaceBack = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 1.38), bladeFaceMat);
  bladeFaceBack.position.set(0.47, 1.38, -0.086);
  bladeFaceBack.rotation.y = Math.PI;
  contactGroup.add(bladeFaceBack);

  // Contact Terminal 512 x 640 CanvasTexture
  const cW = 512;
  const cH = 640;
  const conCanv = makeCanvas(cW, cH);
  const cctx = conCanv.getContext('2d');
  const conTex = new THREE.CanvasTexture(conCanv);
  conTex.colorSpace = THREE.SRGBColorSpace;
  conTex.anisotropy = Math.min(8, maxAniso);

  const CON_BTN_RECTS = [
    { id: 'email', y: 204, h: 96, url: 'mailto:zackt.atp@gmail.com', label: 'Copy Email zackt.atp@gmail.com' },
    { id: 'github', y: 318, h: 96, url: 'https://github.com/techzt13', label: 'Open GitHub @techzt13' },
    { id: 'club', y: 432, h: 96, url: 'https://bitsandboards.xyz', label: 'Visit bitsandboards.xyz' },
  ];

  function paintContactTerminal() {
    cctx.fillStyle = '#07090d';
    cctx.fillRect(0, 0, cW, cH);
    cctx.strokeStyle = overclockState ? '#d8ff26' : 'rgba(216,255,38,0.4)';
    cctx.lineWidth = 4;
    cctx.strokeRect(16, 16, cW - 32, cH - 32);

    cctx.fillStyle = '#d8ff26';
    cctx.font = '700 24px monospace';
    cctx.textAlign = 'left';
    cctx.fillText('COMMS TOWER // ZACK', 40, 68);

    cctx.fillStyle = '#9aa3b2';
    cctx.font = '400 20px sans-serif';
    cctx.fillText('Hong Kong · Click channel to connect', 40, 102);

    cctx.fillStyle = overclockState ? '#d8ff26' : '#1b2029';
    cctx.fillRect(40, 132, cW - 80, 44);
    cctx.fillStyle = overclockState ? '#07080b' : '#d8ff26';
    cctx.font = '700 18px monospace';
    cctx.fillText(
      overclockState ? 'MATCH POINT: OVERCLOCK ON' : 'GRID STATUS: STANDARD PACE',
      58,
      161
    );

    const cards = [
      ['EMAIL (CLICK TO COPY)', 'zackt.atp@gmail.com'],
      ['GITHUB', 'github.com/techzt13'],
      ['HARDWARE CLUB', 'bitsandboards.xyz'],
    ];
    cards.forEach(([k, v], i) => {
      const r = CON_BTN_RECTS[i];
      cctx.fillStyle = '#11151d';
      cctx.fillRect(40, r.y, cW - 80, r.h);
      cctx.strokeStyle = 'rgba(216,255,38,0.35)';
      cctx.lineWidth = 2;
      cctx.strokeRect(40, r.y, cW - 80, r.h);

      cctx.fillStyle = '#8b95a6';
      cctx.font = '700 15px monospace';
      cctx.fillText(k, 58, r.y + 32);
      cctx.fillStyle = '#f5f6f0';
      cctx.font = '700 24px monospace';
      cctx.fillText(v, 58, r.y + 68);
    });

    cctx.fillStyle = '#8b95a6';
    cctx.font = '700 16px monospace';
    cctx.fillText('SIDE SWITCH -> MATCH POINT OVERCLOCK', 40, 588);

    conTex.needsUpdate = true;
  }

  paintContactTerminal();

  const conScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.85),
    new THREE.MeshBasicMaterial({ map: conTex, color: 0xe2e2e2 })
  );
  conScreen.position.set(0, 1.5, 0.305);
  contactGroup.add(conScreen);

  registerHit(conScreen, {
    type: 'contact-screen',
    station: 'contact',
    label: 'Contact Zack Tudor',
    onUvClick: (uv) => {
      const py = (1 - uv.y) * cH;
      for (const r of CON_BTN_RECTS) {
        if (py >= r.y && py <= r.y + r.h) {
          return { action: r.id === 'email' ? 'copy-email' : 'link', url: r.url };
        }
      }
      return { action: 'focus' };
    },
  });

  // Physical 3D Illuminated Overclock / Match Point Switchbox on left flank of Comms Tower
  const switchBox = new THREE.Mesh(
    new RoundedBoxGeometry(0.24, 0.34, 0.24, 2, 0.02),
    darkSteelMat
  );
  switchBox.position.set(-0.52, 1.15, 0.06);
  contactGroup.add(switchBox);

  const leverPivot = new THREE.Group();
  leverPivot.position.set(-0.62, 1.15, 0.06);
  leverPivot.rotation.z = 0.62; // Off = angled downward cleanly

  const leverArm = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8), darkSteelMat);
  leverArm.rotation.z = Math.PI / 2;
  leverArm.position.x = -0.1;
  leverPivot.add(leverArm);

  // Isolated cloned material so Overclock lever transitions do not mutate amberMat globally
  const leverMat = amberMat.clone();
  const leverHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 12), leverMat);
  leverHandle.rotation.x = Math.PI / 2;
  leverHandle.position.set(-0.2, 0, 0);
  leverPivot.add(leverHandle);
  contactGroup.add(leverPivot);

  const switchHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.5, 0.45),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  switchHit.position.set(-0.58, 1.15, 0.06);
  registerHit(switchHit, {
    type: 'overclock-switch',
    label: 'Toggle Match Point // Overclock Mode',
  });
  contactGroup.add(switchHit);

  scene.add(contactGroup);

  function setOverclock(active) {
    overclockState = active;
    avatarMat.uniforms.uOverclock.value = active ? 1.0 : 0.0;
    padBeamMat.uniforms.uOverclock.value = active ? 1.0 : 0.0;
    spMat.uniforms.uOverclock.value = active ? 1.0 : 0.0;
    paintJumbotron();
    paintContactTerminal();
    if (onProjectChange) {
      const visible = active ? PROJECTS : PROJECTS.slice(0, 4);
      onProjectChange(activeProjectIndex, visible);
    }

    // Physically flip 3D toggle lever handle up/down
    gsap.to(leverPivot.rotation, {
      z: active ? -0.68 : 0.62,
      duration: 0.38,
      ease: 'back.out(1.6)',
    });
    const col = new THREE.Color(active ? 0xd8ff26 : 0xff9d1a);
    gsap.to(leverHandle.material.emissive, { r: col.r, g: col.g, b: col.b, duration: 0.3 });
  }

  // Smooth shortest-angle helper
  const avatarWorldPos = new THREE.Vector3();
  function shortestAngleDist(from, to) {
    const diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
    return diff < -Math.PI ? diff + Math.PI * 2 : diff;
  }

  function update(dt, elapsed, cameraPos) {
    const cdt = Math.min(dt, 0.05);
    avatarMat.uniforms.uTime.value = elapsed;
    spMat.uniforms.uTime.value = elapsed;
    smMat.uniforms.uTime.value = elapsed;

    // Blink PCB LEDs
    pcbBlinkLeds.forEach((m, idx) => {
      const pulse = Math.sin(elapsed * (3.5 + idx * 1.9)) > 0.15;
      m.color.setHex(pulse ? (idx === 1 ? 0xffb32c : 0xd8ff26) : 0x222618);
    });

    // Sync 3D joystick tilt smoothly with playable Arcade mini-game
    const joy = arcadeGame.getJoystickInput();
    joystickPivot.rotation.z = THREE.MathUtils.lerp(joystickPivot.rotation.z, -joy.x * 0.38, Math.min(1, cdt * 14));
    joystickPivot.rotation.x = THREE.MathUtils.lerp(joystickPivot.rotation.x, joy.y * 0.25, Math.min(1, cdt * 12));

    // Smoothly track camera azimuth on Zack's depth-displaced 3D avatar so orbiting 360 stays volumetric
    if (cameraPos) {
      avatarStation.getWorldPosition(avatarWorldPos);
      const desiredYaw = Math.atan2(cameraPos.x - avatarWorldPos.x, cameraPos.z - avatarWorldPos.z);
      const deltaYaw = shortestAngleDist(avatarPivot.rotation.y, desiredYaw);
      avatarPivot.rotation.y += deltaYaw * Math.min(1, cdt * 5.4);
    }
  }

  return {
    interactiveMeshes,
    setActiveProject,
    setOverclock,
    getVisibleProjects: () => (overclockState ? PROJECTS : PROJECTS.slice(0, 4)),
    getActiveProjectIndex: () => activeProjectIndex,
    update,
  };
}
