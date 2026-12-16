import * as THREE from 'three';

export interface AirfoilSceneRig {
  group: THREE.Group;
  update: (t: number, showShock: boolean) => void;
}

export function createAirfoilTunnel(): AirfoilSceneRig {
  const group = new THREE.Group();

  // Subtle dark slate engineering backdrop grid (distinct from blue/yellow reference)
  const grid = new THREE.GridHelper(24, 24, 0x1e3a5f, 0x152538);
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -2.2;
  group.add(grid);

  // Sculpted airfoil cross-section
  const foilShape = new THREE.Shape();
  foilShape.moveTo(-2.8, -0.35);
  foilShape.bezierCurveTo(-1.8, 0.95, 0.8, 0.92, 2.8, -0.28);
  foilShape.bezierCurveTo(1.1, -0.42, -1.2, -0.45, -2.8, -0.35);

  const foilGeo = new THREE.ExtrudeGeometry(foilShape, {
    depth: 1.4,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 4,
  });
  foilGeo.translate(0, -0.5, -0.7);
  const foilMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.45,
    roughness: 0.32,
  });
  const foilMesh = new THREE.Mesh(foilGeo, foilMat);
  group.add(foilMesh);

  // Cyan upper-surface leading edge highlight
  const trimBar = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.08, 0.12),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  trimBar.position.set(0, 2.25, 0);
  group.add(trimBar);

  const trimBarBottom = trimBar.clone();
  trimBarBottom.position.set(0, -1.65, 0);
  group.add(trimBarBottom);

  // Instanced flow droplets / air molecules
  const count = 240;
  const sphereGeo = new THREE.SphereGeometry(0.075, 10, 10);
  const sphereMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.25,
    metalness: 0.1,
  });
  const particles = new THREE.InstancedMesh(sphereGeo, sphereMat, count);
  group.add(particles);

  const seeds = Array.from({ length: count }, (_, i) => ({
    x0: ((i * 1.37) % 8.4) - 4.2,
    lane: 0.18 + ((i * 0.6180339) % 1) * 1.85,
    z: (((i * 0.43) % 1) - 0.5) * 0.9,
    speed: 2.2 + ((i * 0.29) % 1) * 1.1,
  }));

  // Glowing coral-amber normal shockwave plane
  const shockPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.14, 3.6),
    new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    })
  );
  shockPlane.position.set(0.65, 0.45, 0.85);
  group.add(shockPlane);

  const shockGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 3.6),
    new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  shockGlow.position.set(0.65, 0.45, 0.82);
  group.add(shockGlow);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const update = (t: number, showShock: boolean) => {
    shockPlane.visible = showShock;
    shockGlow.visible = showShock;
    if (showShock) {
      shockPlane.scale.x = 1 + Math.sin(t * 24) * 0.18;
    }

    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      const rawX = ((s.x0 + t * s.speed + 4.2) % 8.4) - 4.2;
      // Foil bump lift
      const bump = Math.exp(-Math.pow((rawX + 0.15) / 1.75, 2)) * 0.82;
      const y = -0.15 + s.lane + bump * (1 - s.lane * 0.25);

      let scale = 0.7;
      if (showShock) {
        if (rawX > -1.35 && rawX < 0.65) {
          // Condensed frost droplets before shockwave
          scale = 1.45;
          color.setHex(0xf0f9ff);
        } else if (rawX >= 0.65) {
          // Evaporated warm air behind shockwave
          scale = 0.45;
          color.setHex(0xfdba74);
        } else {
          scale = 0.72;
          color.setHex(0x38bdf8);
        }
      } else {
        // Accelerating transonic pocket over camber
        const inFastZone = rawX > -1.4 && rawX < 1.2;
        scale = inFastZone ? 1.15 : 0.72;
        color.setHex(inFastZone ? 0x7dd3fc : 0x38bdf8);
      }

      dummy.position.set(rawX, y, s.z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      particles.setMatrixAt(i, dummy.matrix);
      particles.setColorAt(i, color);
    }
    particles.instanceMatrix.needsUpdate = true;
    if (particles.instanceColor) particles.instanceColor.needsUpdate = true;
  };

  return { group, update };
}

export interface InstrumentRig {
  group: THREE.Group;
  update: (progress: number) => void;
}

export function createInstrumentChamber(): InstrumentRig {
  const group = new THREE.Group();

  const grid = new THREE.GridHelper(22, 22, 0x1e3a5f, 0x111e2e);
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -2.4;
  group.add(grid);

  // Left: Radial Barometric Pressure Ring
  const gaugeGroup = new THREE.Group();
  gaugeGroup.position.set(-1.35, 0.5, 0);

  const ringBase = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.12, 16, 48),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.3 })
  );
  gaugeGroup.add(ringBase);

  const dialFace = new THREE.Mesh(
    new THREE.CircleGeometry(1.06, 48),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
  );
  dialFace.position.z = -0.02;
  gaugeGroup.add(dialFace);

  const needlePivot = new THREE.Group();
  const needle = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.88, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  needle.position.y = 0.36;
  needlePivot.add(needle);
  needlePivot.position.z = 0.08;
  gaugeGroup.add(needlePivot);

  const centerCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.12, 20),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.2 })
  );
  centerCap.rotation.x = Math.PI / 2;
  centerCap.position.z = 0.09;
  gaugeGroup.add(centerCap);
  group.add(gaugeGroup);

  // Center-right: Glass Expansion Chamber with condensing vapor column
  const chamberGroup = new THREE.Group();
  chamberGroup.position.set(1.15, -0.1, 0);

  const glassCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 2.8, 32, 1, true),
    new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.22,
      roughness: 0.1,
      metalness: 0.1,
      side: THREE.DoubleSide,
    })
  );
  chamberGroup.add(glassCyl);

  const capMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.3 });
  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.16, 32), capMat);
  topCap.position.y = 1.44;
  chamberGroup.add(topCap);

  const botCap = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.12, 0.28, 32), capMat);
  botCap.position.y = -1.48;
  chamberGroup.add(botCap);

  const mistMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.0,
    roughness: 0.9,
  });
  const mistCore = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 2.55, 28), mistMat);
  chamberGroup.add(mistCore);
  group.add(chamberGroup);

  // Far-right: Thermal Column dropping past Dew Point line
  const thermoGroup = new THREE.Group();
  thermoGroup.position.set(2.45, -0.1, 0.2);
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 2.6, 16),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, transparent: true, opacity: 0.55 })
  );
  thermoGroup.add(tube);

  const mercuryMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const mercury = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 16), mercuryMat);
  mercury.position.y = -1.2;
  thermoGroup.add(mercury);

  const dewLine = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.05, 0.05),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  dewLine.position.y = -0.15;
  thermoGroup.add(dewLine);
  group.add(thermoGroup);

  const update = (progress: number) => {
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    const drop = THREE.MathUtils.smoothstep(p, 0.12, 0.75);
    // Needle swings counter-clockwise from 1.0 bar (-0.75 rad) to 0.75 bar (+0.65 rad)
    needlePivot.rotation.z = THREE.MathUtils.lerp(-0.75, 0.65, drop);
    // Mercury column drops from warm (height 0.92) to cold (height 0.30)
    const level = THREE.MathUtils.lerp(0.92, 0.28, drop);
    mercury.scale.y = level;
    mercury.position.y = -1.2 + level * 1.2;
    mercuryMat.color.setHex(drop > 0.52 ? 0x38bdf8 : 0xf97316);
    // Mist blooms once below dew point
    mistMat.opacity = THREE.MathUtils.smoothstep(p, 0.45, 0.85) * 0.82;
  };

  return { group, update };
}
