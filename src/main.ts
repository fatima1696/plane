import * as THREE from 'three';
import shotsData from '../config/shots.json';
import { createDeltaJet } from './scenes/jetBuilder';
import { createAirfoilTunnel, createInstrumentChamber } from './scenes/diagrams';

interface HudCue {
  t: number;
  end: number;
  label: string;
  accent: string;
  pos: string;
}

interface ShotConfig {
  id: string;
  scene: string;
  start: number;
  end: number;
  camera: {
    from: [number, number, number];
    to: [number, number, number];
    lookAt: [number, number, number];
    fov: number;
  };
  hud: HudCue[];
}

const shots = shotsData.shots as ShotConfig[];
const duration = shotsData.meta.duration;

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const hudLayer = document.getElementById('hud-layer') as HTMLDivElement;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setSize(shotsData.meta.width, shotsData.meta.height, false);
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1520);
scene.fog = new THREE.FogExp2(0x162638, 0.018);

const camera = new THREE.PerspectiveCamera(
  42,
  shotsData.meta.width / shotsData.meta.height,
  0.1,
  200
);

// Three-point aerospace lighting
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.25);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff1e0, 2.2);
sunLight.position.set(12, 16, 10);
scene.add(sunLight);

const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
rimLight.position.set(-10, 4, -8);
scene.add(rimLight);

// Scene Group A: Outdoor Jet + Ocean / Desert Environment
const outdoorGroup = new THREE.Group();
const jetRig = createDeltaJet();
outdoorGroup.add(jetRig.group);

const groundGeo = new THREE.PlaneGeometry(160, 160, 48, 48);
groundGeo.rotateX(-Math.PI / 2);
const groundMat = new THREE.MeshStandardMaterial({
  color: 0x16324a,
  roughness: 0.35,
  metalness: 0.4,
});
const groundMesh = new THREE.Mesh(groundGeo, groundMat);
groundMesh.position.y = -4.2;
outdoorGroup.add(groundMesh);

// Subtle speed streaks in outdoor space
const streakCount = 90;
const streakGeo = new THREE.BoxGeometry(1.4, 0.025, 0.025);
const streakMat = new THREE.MeshBasicMaterial({
  color: 0xe0f2fe,
  transparent: true,
  opacity: 0.35,
});
const streaks = new THREE.InstancedMesh(streakGeo, streakMat, streakCount);
outdoorGroup.add(streaks);
const streakSeeds = Array.from({ length: streakCount }, (_, i) => ({
  x: ((i * 2.13) % 26) - 13,
  y: ((i * 0.71) % 7) - 3.0,
  z: ((i * 1.19) % 14) - 7,
}));

scene.add(outdoorGroup);

// Scene Group B: Airfoil Wind Tunnel & Shockwave Slice
const airfoilRig = createAirfoilTunnel();
scene.add(airfoilRig.group);

// Scene Group C: Barometric & Thermal Instrument Chamber
const instrumentRig = createInstrumentChamber();
scene.add(instrumentRig.group);

const dummy = new THREE.Object3D();

function renderHUD(t: number, activeShot: ShotConfig) {
  hudLayer.innerHTML = '';
  for (const cue of activeShot.hud) {
    if (t >= cue.t && t <= cue.end) {
      const el = document.createElement('div');
      el.className = `hud-badge pos-${cue.pos} accent-${cue.accent}`;
      el.textContent = cue.label;
      const fadeIn = THREE.MathUtils.clamp((t - cue.t) / 0.25, 0, 1);
      const fadeOut = THREE.MathUtils.clamp((cue.end - t) / 0.25, 0, 1);
      el.style.opacity = String(Math.min(fadeIn, fadeOut));
      hudLayer.appendChild(el);
    }
  }
}

export function renderAtTime(rawT: number) {
  const t = THREE.MathUtils.clamp(rawT, 0, duration - 0.001);
  const activeShot =
    shots.find((s) => t >= s.start && t < s.end) || shots[shots.length - 1];
  const localT = (t - activeShot.start) / Math.max(0.001, activeShot.end - activeShot.start);
  const eased = localT * localT * (3 - 2 * localT);

  // Camera interpolation
  camera.fov = activeShot.camera.fov;
  camera.updateProjectionMatrix();
  camera.position.set(
    THREE.MathUtils.lerp(activeShot.camera.from[0], activeShot.camera.to[0], eased),
    THREE.MathUtils.lerp(activeShot.camera.from[1], activeShot.camera.to[1], eased),
    THREE.MathUtils.lerp(activeShot.camera.from[2], activeShot.camera.to[2], eased)
  );
  camera.lookAt(
    activeShot.camera.lookAt[0],
    activeShot.camera.lookAt[1],
    activeShot.camera.lookAt[2]
  );

  // Toggle scene rigs cleanly
  const isOutdoor = ['ocean_flyby', 'humid_sea_pass', 'topdown_cycle', 'desert_contrast'].includes(
    activeShot.scene
  );
  const isAirfoil = ['airfoil_tunnel', 'shockwave_slice'].includes(activeShot.scene);
  const isInstrument = activeShot.scene === 'instrument_chamber';

  outdoorGroup.visible = isOutdoor;
  airfoilRig.group.visible = isAirfoil;
  instrumentRig.group.visible = isInstrument;

  if (isOutdoor) {
    let coneOpacity = 1.0;
    if (activeShot.scene === 'desert_contrast') {
      const desertMix = THREE.MathUtils.smoothstep(localT, 0.35, 0.55);
      coneOpacity = 1.0 - desertMix;
      const oceanCol = new THREE.Color(0x16324a);
      const desertCol = new THREE.Color(0x9a6338);
      groundMat.color.copy(oceanCol).lerp(desertCol, desertMix);
      groundMat.roughness = THREE.MathUtils.lerp(0.32, 0.92, desertMix);
      const skyOcean = new THREE.Color(0x162638);
      const skyDesert = new THREE.Color(0x3a2618);
      scene.background = skyOcean.clone().lerp(skyDesert, desertMix);
      (scene.fog as THREE.FogExp2).color.copy(scene.background as THREE.Color);
    } else if (activeShot.scene === 'humid_sea_pass') {
      coneOpacity = THREE.MathUtils.smoothstep(localT, 0.25, 0.65);
      groundMat.color.setHex(0x143854);
      groundMat.roughness = 0.3;
      scene.background = new THREE.Color(0x1b344d);
      (scene.fog as THREE.FogExp2).color.setHex(0x1b344d);
    } else if (activeShot.scene === 'topdown_cycle') {
      coneOpacity = 1.0;
      groundMat.color.setHex(0x0b1f33);
      scene.background = new THREE.Color(0x0b1f33);
      (scene.fog as THREE.FogExp2).color.setHex(0x0b1f33);
    } else {
      coneOpacity = 1.0;
      groundMat.color.setHex(0x16324a);
      groundMat.roughness = 0.32;
      scene.background = new THREE.Color(0x192a3e);
      (scene.fog as THREE.FogExp2).color.setHex(0x192a3e);
    }

    jetRig.group.position.y = Math.sin(t * 2.2) * 0.08;
    jetRig.group.rotation.x = Math.sin(t * 1.4) * 0.04;
    jetRig.update(t, coneOpacity);

    // Move speed streaks backward relative to jet nose (+X)
    for (let i = 0; i < streakCount; i++) {
      const s = streakSeeds[i];
      const x = ((((s.x - t * 18) % 26) + 26) % 26) - 13;
      dummy.position.set(x, s.y, s.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      streaks.setMatrixAt(i, dummy.matrix);
    }
    streaks.instanceMatrix.needsUpdate = true;
  } else if (isAirfoil) {
    scene.background = new THREE.Color(0x0d1520);
    (scene.fog as THREE.FogExp2).color.setHex(0x0d1520);
    airfoilRig.update(t, activeShot.scene === 'shockwave_slice');
  } else if (isInstrument) {
    scene.background = new THREE.Color(0x0b121c);
    (scene.fog as THREE.FogExp2).color.setHex(0x0b121c);
    instrumentRig.update(localT);
  }

  renderHUD(t, activeShot);
  renderer.render(scene, camera);
}

// Expose deterministic frame hook for Playwright headless renderer
declare global {
  interface Window {
    __setRenderTime?: (t: number) => void;
    __VIDEO_META__?: typeof shotsData.meta;
  }
}

window.__setRenderTime = renderAtTime;
window.__VIDEO_META__ = shotsData.meta;

// Interactive preview loop when opened normally in browser
const params = new URLSearchParams(window.location.search);
if (!params.has('render')) {
  const startMs = performance.now();
  const loop = (now: number) => {
    const elapsed = ((now - startMs) / 1000) % duration;
    renderAtTime(elapsed);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
} else {
  renderAtTime(0);
}
