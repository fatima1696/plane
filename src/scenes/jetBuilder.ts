import * as THREE from 'three';

export interface JetRig {
  group: THREE.Group;
  coneGroup: THREE.Group;
  coneShell: THREE.Mesh;
  coneInner: THREE.Mesh;
  afterburners: THREE.Mesh[];
  update: (t: number, coneOpacity: number) => void;
}

export function createDeltaJet(): JetRig {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x8d99a6,
    metalness: 0.42,
    roughness: 0.36,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x26313d,
    metalness: 0.55,
    roughness: 0.4,
  });
  const accentStripeMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    metalness: 0.2,
    roughness: 0.35,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e3a5f,
    metalness: 0.25,
    roughness: 0.08,
    transmission: 0.35,
    clearcoat: 1.0,
  });
  const burnerMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.9,
  });

  // Main fuselage (elongated aerodynamic body along X axis: nose at +X, tail at -X)
  const fuselageGeo = new THREE.CylinderGeometry(0.32, 0.46, 5.2, 24);
  fuselageGeo.rotateZ(-Math.PI / 2);
  const fuselage = new THREE.Mesh(fuselageGeo, bodyMat);
  group.add(fuselage);

  // Nose cone
  const noseGeo = new THREE.ConeGeometry(0.32, 1.9, 24);
  noseGeo.rotateZ(-Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, darkTrimMat);
  nose.position.set(3.55, -0.02, 0);
  group.add(nose);

  // Canopy bubble
  const canopyGeo = new THREE.SphereGeometry(0.34, 24, 16);
  canopyGeo.scale(2.5, 0.78, 0.82);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(1.55, 0.34, 0);
  group.add(canopy);

  // Swept delta wings (custom extruded shape for original silhouette)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(1.2, 0.35);
  wingShape.lineTo(-1.8, 3.15);
  wingShape.lineTo(-2.35, 3.05);
  wingShape.lineTo(-2.1, 0.38);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);

  const leftWing = new THREE.Mesh(wingGeo, bodyMat);
  leftWing.position.set(0.15, 0.02, 0);
  group.add(leftWing);

  const rightWing = leftWing.clone();
  rightWing.scale.z = -1;
  group.add(rightWing);

  // Forward canards (gives distinct non-F/A-18 Euro-delta profile)
  const canardShape = new THREE.Shape();
  canardShape.moveTo(0.45, 0.3);
  canardShape.lineTo(-0.35, 1.15);
  canardShape.lineTo(-0.62, 1.05);
  canardShape.lineTo(-0.32, 0.3);
  canardShape.closePath();

  const canardGeo = new THREE.ExtrudeGeometry(canardShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  canardGeo.rotateX(Math.PI / 2);

  const leftCanard = new THREE.Mesh(canardGeo, accentStripeMat);
  leftCanard.position.set(1.9, 0.06, 0);
  group.add(leftCanard);

  const rightCanard = leftCanard.clone();
  rightCanard.scale.z = -1;
  group.add(rightCanard);

  // Twin canted vertical stabilizers
  const finShape = new THREE.Shape();
  finShape.moveTo(0.6, 0);
  finShape.lineTo(-0.7, 1.38);
  finShape.lineTo(-1.25, 1.32);
  finShape.lineTo(-1.0, 0);
  finShape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.02,
    bevelSegments: 2,
  });

  [-0.36, 0.36].forEach((zOff) => {
    const fin = new THREE.Mesh(finGeo, darkTrimMat);
    fin.position.set(-1.75, 0.25, zOff);
    fin.rotation.x = zOff > 0 ? 0.22 : -0.22;
    group.add(fin);
  });

  // Twin exhaust nozzles & afterburners
  const afterburners: THREE.Mesh[] = [];
  [-0.22, 0.22].forEach((zOff) => {
    const nozzleGeo = new THREE.CylinderGeometry(0.19, 0.24, 0.55, 18);
    nozzleGeo.rotateZ(-Math.PI / 2);
    const nozzle = new THREE.Mesh(nozzleGeo, darkTrimMat);
    nozzle.position.set(-2.78, -0.02, zOff);
    group.add(nozzle);

    const flameGeo = new THREE.ConeGeometry(0.15, 0.85, 16);
    flameGeo.rotateZ(Math.PI / 2);
    const flame = new THREE.Mesh(flameGeo, burnerMat.clone());
    flame.position.set(-3.38, -0.02, zOff);
    group.add(flame);
    afterburners.push(flame);
  });

  // Layered translucent volumetric vapor cone with razor-sharp trailing edge
  const coneGroup = new THREE.Group();
  const outerConeGeo = new THREE.CylinderGeometry(0.45, 2.25, 2.35, 48, 12, true);
  outerConeGeo.rotateZ(-Math.PI / 2);
  const outerConeMat = new THREE.MeshPhysicalMaterial({
    color: 0xeaf6ff,
    roughness: 0.85,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coneShell = new THREE.Mesh(outerConeGeo, outerConeMat);
  coneShell.position.set(-0.35, 0.05, 0);
  coneGroup.add(coneShell);

  const innerConeGeo = new THREE.CylinderGeometry(0.28, 1.85, 2.2, 36, 8, true);
  innerConeGeo.rotateZ(-Math.PI / 2);
  const innerConeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coneInner = new THREE.Mesh(innerConeGeo, innerConeMat);
  coneInner.position.set(-0.38, 0.05, 0);
  coneGroup.add(coneInner);

  // Back-edge condensation disc (highlights the razor-sharp normal shock cutoff)
  const rimGeo = new THREE.RingGeometry(0.55, 2.24, 48);
  rimGeo.rotateY(Math.PI / 2);
  const rimMat = new THREE.MeshBasicMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rimDisc = new THREE.Mesh(rimGeo, rimMat);
  rimDisc.position.set(-1.52, 0.05, 0);
  coneGroup.add(rimDisc);

  group.add(coneGroup);

  const update = (t: number, coneOpacity: number) => {
    const pulse = 1 + Math.sin(t * 28) * 0.06;
    afterburners.forEach((f, idx) => {
      f.scale.set(pulse + idx * 0.02, 1, 1);
    });
    coneGroup.visible = coneOpacity > 0.01;
    (coneShell.material as THREE.MeshPhysicalMaterial).opacity = 0.72 * coneOpacity;
    (coneInner.material as THREE.MeshBasicMaterial).opacity = 0.34 * coneOpacity;
    rimMat.opacity = 0.45 * coneOpacity;
    coneShell.rotation.x = t * 1.4;
    coneInner.rotation.x = -t * 1.9;
  };

  return { group, coneGroup, coneShell, coneInner, afterburners, update };
}
