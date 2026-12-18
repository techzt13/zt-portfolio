import * as THREE from 'three';
import gsap from 'gsap';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const PRESETS = {
  overview: {
    pos: [5.4, 5.45, 11.75],
    target: [0.0, 1.25, -0.45],
    minDistance: 5.5,
  },
  projects: {
    pos: [-0.25, 2.52, 1.38],
    target: [-0.25, 2.18, -3.65],
    minDistance: 2.2,
  },
  about: {
    pos: [-0.95, 1.96, -0.02],
    target: [-4.88, 1.56, -0.25],
    minDistance: 2.0,
  },
  arcade: {
    pos: [2.12, 1.94, -0.82],
    target: [4.75, 1.46, -1.15],
    minDistance: 1.8,
  },
  contact: {
    pos: [2.15, 1.86, 1.72],
    target: [4.75, 1.48, 1.45],
    minDistance: 1.8,
  },
};

export function createCameraRig({ camera, domElement, onStationChange }) {
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minPolarAngle = 0.22;
  controls.maxPolarAngle = 1.48;
  controls.minDistance = 4.2;
  controls.maxDistance = 21.5;
  controls.enablePan = true;
  controls.panSpeed = 0.65;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.85;

  let activeStation = 'overview';
  let tweening = false;
  let camTween = null;
  let tgtTween = null;
  let lastAspect = (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 800);

  function computeResponsivePose(name) {
    const base = PRESETS[name] || PRESETS.overview;
    const aspect = (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 800);
    const pos = new THREE.Vector3(...base.pos);
    const target = new THREE.Vector3(...base.target);

    // Pull camera cleanly back along look vector on narrow portrait mobile viewports so wide displays fit edge-to-edge
    if (aspect < 1.05) {
      const pull = Math.min(2.15, 1.05 / Math.max(0.44, aspect));
      const offset = pos.clone().sub(target);
      offset.multiplyScalar(name === 'overview' ? 0.96 + pull * 0.45 : 0.78 + pull * 0.56);
      pos.copy(target).add(offset);
    }

    return { pos, target, minDistance: base.minDistance };
  }

  function applyImmediate(name) {
    const pose = computeResponsivePose(name);
    camera.position.copy(pose.pos);
    controls.target.copy(pose.target);
    controls.minDistance = pose.minDistance;
    controls.update();
    activeStation = name;
  }

  function goTo(name, duration = 1.15) {
    const station = PRESETS[name] ? name : 'overview';
    const pose = computeResponsivePose(station);

    if (camTween) camTween.kill();
    if (tgtTween) tgtTween.kill();
    tweening = true;

    activeStation = station;
    controls.minDistance = pose.minDistance;
    if (onStationChange) onStationChange(station);

    camTween = gsap.to(camera.position, {
      x: pose.pos.x,
      y: pose.pos.y,
      z: pose.pos.z,
      duration,
      ease: 'power3.inOut',
      onComplete: () => {
        tweening = false;
      },
    });

    tgtTween = gsap.to(controls.target, {
      x: pose.target.x,
      y: pose.target.y,
      z: pose.target.z,
      duration,
      ease: 'power3.inOut',
    });
  }

  function setOrbitLocked(locked) {
    controls.enableRotate = !locked;
    controls.enablePan = !locked;
  }

  function handleResize() {
    const aspect = (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 800);
    const crossedThreshold = (lastAspect < 1.05) !== (aspect < 1.05);
    lastAspect = aspect;
    if (crossedThreshold || activeStation !== 'overview') {
      goTo(activeStation, 0.35);
    }
  }

  // Cancel scripted swoop cleanly if user grabs orbit manually
  controls.addEventListener('start', () => {
    if (tweening) {
      if (camTween) camTween.kill();
      if (tgtTween) tgtTween.kill();
      tweening = false;
    }
  });

  applyImmediate('overview');

  return {
    controls,
    goTo,
    applyImmediate,
    setOrbitLocked,
    handleResize,
    isTweening: () => tweening,
    getActiveStation: () => activeStation,
    update: () => {
      controls.update();
    },
    dispose: () => {
      if (camTween) camTween.kill();
      if (tgtTween) tgtTween.kill();
      tweening = false;
      controls.dispose();
    },
  };
}
