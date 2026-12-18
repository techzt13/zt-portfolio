import * as THREE from 'three';
import gsap from 'gsap';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createWetAsphaltOverlay, createBrushedSteelTexture } from './textures.js';

function createVolumetricConeMaterial(baseColor, baseOpacity = 0.085) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(baseColor) },
      uOpacity: { value: baseOpacity },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        // Smoothly fade cylinder silhouette edges so cone looks volumetric
        float edge = pow(abs(dot(n, v)), 1.9);
        // Fade from top emitter (vUv.y = 1) down toward floor (vUv.y = 0)
        float distFade = smoothstep(0.0, 0.25, vUv.y) * pow(vUv.y, 1.15);
        float beamSweep = 0.92 + 0.08 * sin(vUv.x * 18.849 + uTime * 0.45);
        float alpha = edge * distFade * beamSweep * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

function buildStadiumEnvTexture(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x050608);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x07090d, side: THREE.BackSide })
  );
  envScene.add(dome);

  // Overhead cool-white & optic-yellow stadium light strips for specular PBR highlights
  const stripMatWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const stripMatVolt = new THREE.MeshBasicMaterial({ color: 0xd8ff26 });
  const stripGeom = new THREE.PlaneGeometry(7.5, 1.3);

  const positions = [
    [0, 12, -8, 0.55, 0, stripMatWhite],
    [0, 12, 8, -0.55, 0, stripMatWhite],
    [-11, 10, 0, 0, Math.PI / 2, stripMatVolt],
    [11, 10, 0, 0, -Math.PI / 2, stripMatVolt],
  ];
  for (const [x, y, z, rx, ry, mat] of positions) {
    const m = new THREE.Mesh(stripGeom, mat);
    m.position.set(x, y, z);
    m.rotation.set(Math.PI / 2 + rx, ry, 0);
    envScene.add(m);
  }

  // Subtle horizon yellow accent band
  const horizonRing = new THREE.Mesh(
    new THREE.CylinderGeometry(17, 17, 0.45, 32, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x454e12, side: THREE.BackSide })
  );
  horizonRing.position.y = 1.4;
  envScene.add(horizonRing);

  const rt = pmrem.fromScene(envScene, 0.04);
  dome.geometry.dispose();
  dome.material.dispose();
  stripGeom.dispose();
  stripMatWhite.dispose();
  stripMatVolt.dispose();
  horizonRing.geometry.dispose();
  horizonRing.material.dispose();
  pmrem.dispose();

  return rt.texture;
}

export function createEnvironment(canvas) {
  const width = window.innerWidth || 1280;
  const height = window.innerHeight || 800;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050608);
  scene.fog = new THREE.FogExp2(0x050608, 0.021);
  scene.environment = buildStadiumEnvTexture(renderer);
  scene.environmentIntensity = 0.78;

  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
  camera.position.set(8.6, 5.4, 10.6);

  // HalfFloat EffectComposer so selective bloom (> 0.96 threshold) shines only on emissives
  const renderTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(width * dpr)),
    Math.max(1, Math.floor(height * dpr)),
    { type: THREE.HalfFloatType }
  );
  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(dpr);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.42,
    0.38,
    0.96
  );
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  // Wet reflective dark asphalt floor + vignette overlay
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const reflector = new Reflector(new THREE.PlaneGeometry(36, 36), {
    clipBias: 0.003,
    textureWidth: 512,
    textureHeight: 512,
    color: 0x171a22,
    multisample: 0,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = -0.02;
  scene.add(reflector);

  const wetAlphaMap = createWetAsphaltOverlay(maxAniso);
  const wetOverlay = new THREE.Mesh(
    new THREE.PlaneGeometry(36.2, 36.2),
    new THREE.MeshBasicMaterial({
      color: 0x050608,
      alphaMap: wetAlphaMap,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  wetOverlay.rotation.x = -Math.PI / 2;
  wetOverlay.position.y = -0.005;
  scene.add(wetOverlay);

  // Stadium lighting rig
  const hemi = new THREE.HemisphereLight(0x283246, 0x060708, 0.62);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff6e5, 1.55);
  keyLight.position.set(6.8, 11.8, 7.6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 32;
  keyLight.shadow.camera.left = -7.6;
  keyLight.shadow.camera.right = 7.6;
  keyLight.shadow.camera.top = 7.6;
  keyLight.shadow.camera.bottom = -7.6;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.022;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xd8ff26, 0.72);
  rimLight.position.set(-6.5, 7.0, -8.5);
  scene.add(rimLight);

  const centerVoltLight = new THREE.PointLight(0xd8ff26, 1.25, 9.5, 1.8);
  centerVoltLight.position.set(0, 2.7, 0);
  scene.add(centerVoltLight);

  const benchWarmLight = new THREE.PointLight(0xffdf78, 1.35, 7.5, 1.7);
  benchWarmLight.position.set(-3.6, 2.35, 0.35);
  scene.add(benchWarmLight);

  const arcadeLight = new THREE.PointLight(0xd8ff26, 1.1, 6.2, 1.8);
  arcadeLight.position.set(4.1, 2.1, -0.9);
  scene.add(arcadeLight);

  // 4 Corner Stadium Floodlight Towers
  const steelTex = createBrushedSteelTexture(maxAniso);
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e26,
    map: steelTex,
    roughness: 0.42,
    metalness: 0.82,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x12151b,
    roughness: 0.78,
    metalness: 0.25,
  });
  const yellowTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd8ff26,
    emissive: 0xd8ff26,
    emissiveIntensity: 1.25,
    roughness: 0.3,
  });
  const lampPodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff8dc,
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });

  const towerGroup = new THREE.Group();
  const coneMaterials = [];
  const towerPositions = [
    [-5.95, -4.35],
    [5.95, -4.35],
    [-6.25, 3.85],
    [7.45, 3.55],
  ];

  const poleBottomGeo = new THREE.CylinderGeometry(0.11, 0.145, 2.7, 12);
  const poleTopGeo = new THREE.CylinderGeometry(0.075, 0.105, 2.5, 12);
  const collarGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.14, 12);
  const plinthGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.32, 8);
  const yellowBandGeo = new THREE.CylinderGeometry(0.30, 0.30, 0.06, 8);
  const coneGeo = new THREE.CylinderGeometry(0.34, 3.05, 8.2, 28, 1, true);
  // Shift cylinder so top sits at local origin and opens down -Y
  coneGeo.translate(0, -4.1, 0);

  for (const [tx, tz] of towerPositions) {
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);

    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = 0.16;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    tower.add(plinth);

    const band = new THREE.Mesh(yellowBandGeo, yellowTrimMat);
    band.position.y = 0.27;
    tower.add(band);

    const poleBot = new THREE.Mesh(poleBottomGeo, mastMat);
    poleBot.position.y = 1.65;
    poleBot.castShadow = true;
    tower.add(poleBot);

    const collar = new THREE.Mesh(collarGeo, mastMat);
    collar.position.y = 2.98;
    tower.add(collar);

    const poleTop = new THREE.Mesh(poleTopGeo, mastMat);
    poleTop.position.y = 4.22;
    poleTop.castShadow = true;
    tower.add(poleTop);

    // Rig head rotated inward toward court center
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 5.45, 0);
    const dirToCenter = new THREE.Vector3(-tx, -4.8, -tz).normalize();
    const targetQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, -1, 0),
      dirToCenter
    );
    headPivot.quaternion.copy(targetQuat);

    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 0.42), mastMat);
    rack.position.y = 0.1;
    headPivot.add(rack);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.05, 0.56), plinthMat);
    visor.position.set(0, 0.19, 0.04);
    headPivot.add(visor);

    for (let p = -1.5; p <= 1.5; p += 1) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.26), lampPodMat);
      pod.position.set(p * 0.26, 0.0, 0);
      headPivot.add(pod);
    }

    const coneMat = createVolumetricConeMaterial(0xeaf2ff, 0.048);
    coneMaterials.push(coneMat);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.y = -0.05;
    headPivot.add(cone);

    tower.add(headPivot);
    towerGroup.add(tower);
  }
  scene.add(towerGroup);

  // Floating atmospheric stadium dust motes
  const moteCount = 220;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 14.5;
    motePos[i * 3 + 1] = 0.35 + Math.random() * 5.2;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 10.5;
    moteSeed[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 1));

  const moteMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uBoost: { value: 0 },
      uColor: { value: new THREE.Color(0xd8ff26) },
    },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform float uBoost;
      varying float vAlpha;
      void main() {
        vec3 pos = position;
        float speed = mix(0.25, 0.85, uBoost);
        pos.x += sin(uTime * speed + aSeed) * 0.22;
        pos.y += mod(uTime * speed * 0.35 + aSeed * 1.5, 4.8) * 0.14;
        pos.z += cos(uTime * speed * 0.8 + aSeed) * 0.22;
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp((16.0 + uBoost * 10.0) / -mvPosition.z, 1.5, 6.5);
        vAlpha = 0.26 + 0.24 * sin(uTime * 1.4 + aSeed) + uBoost * 0.25;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = dot(c, c);
        if (r > 0.25) discard;
        float soft = smoothstep(0.25, 0.0, r);
        gl_FragColor = vec4(uColor, soft * vAlpha);
      }
    `,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  let isOverclock = false;

  function setOverclockVisuals(active) {
    isOverclock = active;
    const ocColor = new THREE.Color(active ? 0xd8ff26 : 0xeaf2ff);
    const lampColor = new THREE.Color(active ? 0xd8ff26 : 0xfff8dc);
    const rimTarget = new THREE.Color(active ? 0xffdf00 : 0xd8ff26);

    gsap.to(bloomPass, {
      strength: active ? 0.58 : 0.42,
      radius: active ? 0.46 : 0.38,
      duration: 0.75,
      ease: 'power2.out',
    });
    gsap.to(centerVoltLight, {
      intensity: active ? 1.85 : 1.25,
      duration: 0.65,
    });
    gsap.to(rimLight, {
      intensity: active ? 1.15 : 0.72,
      duration: 0.65,
    });
    gsap.to(rimLight.color, {
      r: rimTarget.r,
      g: rimTarget.g,
      b: rimTarget.b,
      duration: 0.65,
    });
    gsap.to(lampPodMat.emissive, {
      r: lampColor.r,
      g: lampColor.g,
      b: lampColor.b,
      duration: 0.65,
    });
    gsap.to(moteMat.uniforms.uBoost, {
      value: active ? 1.0 : 0.0,
      duration: 0.75,
    });

    for (const mat of coneMaterials) {
      gsap.to(mat.uniforms.uColor.value, {
        r: ocColor.r,
        g: ocColor.g,
        b: ocColor.b,
        duration: 0.65,
      });
      gsap.to(mat.uniforms.uOpacity, {
        value: active ? 0.072 : 0.048,
        duration: 0.65,
      });
    }
  }

  function resize(w, h) {
    const px = Math.min(window.devicePixelRatio || 1, 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(px);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(px);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
  }

  function update(dt, elapsed) {
    moteMat.uniforms.uTime.value = elapsed;
    for (const mat of coneMaterials) {
      mat.uniforms.uTime.value = elapsed;
    }
    if (isOverclock) {
      centerVoltLight.intensity = 2.45 + Math.sin(elapsed * 8.5) * 0.28;
    }
  }

  function render() {
    composer.render();
  }

  function dispose() {
    gsap.killTweensOf([bloomPass, centerVoltLight, rimLight, rimLight.color, lampPodMat.emissive, moteMat.uniforms.uBoost]);
    for (const mat of coneMaterials) {
      gsap.killTweensOf([mat.uniforms.uColor.value, mat.uniforms.uOpacity]);
    }
    reflector.dispose?.();
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        for (const val of Object.values(m)) {
          if (val && typeof val === 'object' && val.isTexture) {
            val.dispose();
          }
        }
        m.dispose();
      }
    });
    if (scene.environment) scene.environment.dispose();
    composer.dispose();
    renderTarget.dispose();
    renderer.dispose();
  }

  return {
    renderer,
    scene,
    camera,
    composer,
    bloomPass,
    maxAniso,
    setOverclockVisuals,
    resize,
    update,
    render,
    dispose,
  };
}
