import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';
import { GraphicsQuality, MapId } from './types';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface MapBuildResult {
  group: THREE.Group;
  colliders: ColliderBox[];
  worldHitMeshes: THREE.Object3D[];
  alphaSpawns: THREE.Vector3[];
  bravoSpawns: THREE.Vector3[];
  ffaSpawns: THREE.Vector3[];
  waypoints: THREE.Vector3[];
  bounds: number;
  groundHeightAt: (x: number, z: number) => number;
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

// Deterministic pseudo-random helper for reproducible maps
function mulberry32(seed: number) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildMapScene(
  mapId: MapId,
  textures: ProceduralTexturePack,
  quality: GraphicsQuality,
): MapBuildResult {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const worldHitMeshes: THREE.Object3D[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const dynamicUpdaters: Array<(elapsed: number, dt: number) => void> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const bounds = mapId === 'green_forest' || mapId === 'snow_mountain' ? 84 : 74;

  // Height function per map
  const groundHeightAt = (x: number, z: number): number => {
    if (mapId === 'green_forest') {
      // River valley along x ≈ 0, rising hills on flanks and outer mountains
      const riverDip = -1.1 * Math.exp(-(x * x) / 48);
      const hills =
        Math.sin(x * 0.045) * Math.cos(z * 0.04) * 2.2 +
        Math.sin(x * 0.09 + 1.1) * 0.7;
      const dist = Math.hypot(x, z);
      const rim = dist > 78 ? (dist - 78) * 0.45 : 0;
      return riverDip + hills + rim;
    }
    if (mapId === 'snow_mountain') {
      const dist = Math.hypot(x, z);
      const lakeFlat = dist < 24 ? -0.45 : 0;
      const slopes =
        dist >= 24
          ? Math.sin(x * 0.05) * Math.cos(z * 0.05) * 2.4 + (dist - 24) * 0.08
          : 0;
      const peaks = dist > 76 ? (dist - 76) * 0.65 : 0;
      return lakeFlat + slopes + peaks;
    }
    if (mapId === 'desert_base') {
      const dist = Math.max(Math.abs(x), Math.abs(z));
      if (dist < 62) return 0;
      return Math.sin(x * 0.07) * Math.cos(z * 0.07) * 2.5 + (dist - 62) * 0.25;
    }
    if (mapId === 'abandoned_village') {
      const hills = Math.sin(x * 0.035) * Math.cos(z * 0.035) * 0.65;
      const dist = Math.hypot(x, z);
      const rim = dist > 72 ? (dist - 72) * 0.35 : 0;
      return hills + rim;
    }
    return 0;
  };

  const addBoxCollider = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    castShadow = true,
    registerCollider = true,
  ) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    worldHitMeshes.push(mesh);
    if (registerCollider) {
      colliders.push({
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minY: cy - h / 2,
        maxY: cy + h / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
      });
    }
    return mesh;
  };

  // Build Continuous Sculpted Ground Mesh (extends far to 360m horizon)
  const terrainSize = 360;
  const segs = mapId === 'green_forest' || mapId === 'snow_mountain' ? 96 : 48;
  const groundGeo = trackGeo(new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs));
  groundGeo.rotateX(-Math.PI / 2);
  const posAttr = groundGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(vx, vz));
  }
  groundGeo.computeVertexNormals();

  const groundTex =
    mapId === 'modern_city'
      ? textures.asphalt
      : mapId === 'green_forest'
        ? textures.grass
        : mapId === 'desert_base'
          ? textures.sand
          : mapId === 'snow_mountain'
            ? textures.snow
            : mapId === 'abandoned_village'
              ? textures.grass
              : textures.concrete;

  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: mapId === 'snow_mountain' ? 0.65 : 0.9,
      metalness: 0.04,
    }),
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);
  worldHitMeshes.push(groundMesh);

  // Outer Perimeter Mountain / Skyline Silhouette Ring so world feels expansive
  const rand = mulberry32(
    mapId === 'modern_city'
      ? 101
      : mapId === 'green_forest'
        ? 202
        : mapId === 'desert_base'
          ? 303
          : mapId === 'snow_mountain'
            ? 404
            : mapId === 'abandoned_village'
              ? 505
              : 606,
  );

  const detailScale = quality === 'low' ? 0.5 : quality === 'medium' ? 0.75 : 1.0;

  // Shared helper for instanced pine or broadleaf trees
  const populateTrees = (
    positions: Array<{ x: number; z: number; scale: number }>,
    pine: boolean,
    snowy: boolean,
  ) => {
    if (positions.length === 0) return;
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 3.2, 7));
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x463222, roughness: 0.92 }));

    const crown1Geo = trackGeo(
      pine ? new THREE.ConeGeometry(1.75, 4.4, 7) : new THREE.DodecahedronGeometry(1.9, 1),
    );
    crown1Geo.translate(0, pine ? 4.4 : 4.2, 0);
    const crown2Geo = trackGeo(
      pine ? new THREE.ConeGeometry(1.3, 3.4, 7) : new THREE.DodecahedronGeometry(1.4, 1),
    );
    crown2Geo.translate(0, pine ? 6.4 : 5.4, 0);

    const foliageColor = snowy ? 0xdbe7f0 : pine ? 0x264428 : 0x3b5f2a;
    const foliageMat = trackMat(
      new THREE.MeshStandardMaterial({ color: foliageColor, roughness: 0.86, metalness: 0.02 }),
    );
    const upperMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: snowy ? 0xf1f5f9 : pine ? 0x2f5331 : 0x4b7434,
        roughness: 0.82,
      }),
    );

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, positions.length);
    const crowns1 = new THREE.InstancedMesh(crown1Geo, foliageMat, positions.length);
    const crowns2 = new THREE.InstancedMesh(crown2Geo, upperMat, positions.length);
    trunks.castShadow = true;
    crowns1.castShadow = true;
    crowns1.receiveShadow = true;
    crowns2.castShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    positions.forEach((p, idx) => {
      const y = groundHeightAt(p.x, p.z);
      dummy.position.set(p.x, y, p.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      crowns1.setMatrixAt(idx, dummy.matrix);
      crowns2.setMatrixAt(idx, dummy.matrix);

      const shade = 0.85 + rand() * 0.3;
      tint.setHex(foliageColor).multiplyScalar(shade);
      crowns1.setColorAt(idx, tint);

      // Register trunk collider for playable area trees
      if (Math.abs(p.x) < bounds && Math.abs(p.z) < bounds) {
        colliders.push({
          minX: p.x - 0.45 * p.scale,
          maxX: p.x + 0.45 * p.scale,
          minY: y,
          maxY: y + 4 * p.scale,
          minZ: p.z - 0.45 * p.scale,
          maxZ: p.z + 0.45 * p.scale,
        });
      }
    });

    trunks.instanceMatrix.needsUpdate = true;
    crowns1.instanceMatrix.needsUpdate = true;
    crowns2.instanceMatrix.needsUpdate = true;
    if (crowns1.instanceColor) crowns1.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns1.computeBoundingSphere();
    crowns2.computeBoundingSphere();

    group.add(trunks, crowns1, crowns2);
    worldHitMeshes.push(trunks, crowns1);
  };

  // Helper for instanced rocks
  const populateRocks = (count: number, minDist: number, maxDist: number, colorHex: number) => {
    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.4, 1));
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.9, metalness: 0.05 }));
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, count);
    rocks.castShadow = true;
    rocks.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = minDist + rand() * (maxDist - minDist);
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      const sx = 0.8 + rand() * 1.9;
      const sy = 0.6 + rand() * 1.5;
      const sz = 0.8 + rand() * 1.9;
      const y = groundHeightAt(x, z) + sy * 0.45;
      dummy.position.set(x, y, z);
      dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);

      if (Math.abs(x) < bounds && Math.abs(z) < bounds) {
        colliders.push({
          minX: x - sx * 1.05,
          maxX: x + sx * 1.05,
          minY: y - sy,
          maxY: y + sy * 0.95,
          minZ: z - sz * 1.05,
          maxZ: z + sz * 1.05,
        });
      }
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.computeBoundingSphere();
    group.add(rocks);
    worldHitMeshes.push(rocks);
  };

  // Helper: Build multi-part military vehicle (APC or Truck)
  const addMilitaryVehicle = (x: number, y: number, z: number, rotY: number, isApc: boolean) => {
    const veh = new THREE.Group();
    veh.position.set(x, y, z);
    veh.rotation.y = rotY;

    const hullMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isApc ? 0x4b5340 : 0x2f3b4a,
        roughness: 0.58,
        metalness: 0.42,
      }),
    );
    const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.92 }));
    const glassMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.8 }),
    );

    // Hull
    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.35, 5.4)), hullMat);
    hull.position.y = 1.05;
    hull.castShadow = true;
    hull.receiveShadow = true;
    veh.add(hull);

    // Cabin / Turret
    const top = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(isApc ? 1.5 : 2.3, isApc ? 0.7 : 0.9, isApc ? 1.8 : 2.2)),
      hullMat,
    );
    top.position.set(0, 2.0, isApc ? -0.3 : 0.7);
    top.castShadow = true;
    veh.add(top);

    if (isApc) {
      const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8)), tireMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 2.05, -1.9);
      veh.add(barrel);
    } else {
      const windshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.55, 0.1)), glassMat);
      windshield.position.set(0, 2.05, -0.42);
      veh.add(windshield);
    }

    // Wheels
    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.52, 0.52, 0.36, 12));
    wheelGeo.rotateZ(Math.PI / 2);
    const zOffsets = isApc ? [-1.8, -0.6, 0.6, 1.8] : [-1.5, 1.5];
    for (const wz of zOffsets) {
      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.position.set(side * 1.32, 0.52, wz);
        w.castShadow = true;
        veh.add(w);
      }
    }

    group.add(veh);
    worldHitMeshes.push(hull, top);
    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    const halfW = (2.8 * cos + 5.6 * sin) / 2;
    const halfD = (2.8 * sin + 5.6 * cos) / 2;
    colliders.push({
      minX: x - halfW,
      maxX: x + halfW,
      minY: y,
      maxY: y + 2.3,
      minZ: z - halfD,
      maxZ: z + halfD,
    });
  };

  // Helper: Patrol Helicopter
  const addPatrolHelicopter = (orbitRadius: number, height: number, speed: number, phase: number) => {
    const heli = new THREE.Group();
    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4438, roughness: 0.5, metalness: 0.45 }));
    const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.85 }));

    const fuselage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.8, 1.6, 6.2)), bodyMat);
    const cockpit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 1.1, 1.6)), glassMat);
    cockpit.position.set(0, -0.1, -3.4);
    const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.6, 4.8)), bodyMat);
    tail.position.set(0, 0.35, 5.2);
    const rotorHub = new THREE.Group();
    rotorHub.position.set(0, 1.0, 0);
    const blade1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.5, 0.06, 0.32)), glassMat);
    const blade2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.06, 9.5)), glassMat);
    rotorHub.add(blade1, blade2);

    heli.add(fuselage, cockpit, tail, rotorHub);
    group.add(heli);

    dynamicUpdaters.push((elapsed) => {
      const a = elapsed * speed + phase;
      const nx = Math.cos(a) * orbitRadius;
      const nz = Math.sin(a) * orbitRadius;
      heli.position.set(nx, height + Math.sin(elapsed * 1.4 + phase) * 1.2, nz);
      heli.rotation.y = -a;
      heli.rotation.z = 0.12;
      rotorHub.rotation.y = elapsed * 24;
    });
  };

  // =========================================================================
  // MAP-SPECIFIC ARCHITECTURE
  // =========================================================================
  let alphaSpawns: THREE.Vector3[] = [];
  let bravoSpawns: THREE.Vector3[] = [];
  let ffaSpawns: THREE.Vector3[] = [];
  let waypoints: THREE.Vector3[] = [];

  if (mapId === 'modern_city') {
    const buildingMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.concrete, color: 0xc2b9ae, roughness: 0.82 }),
    );
    const brickMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.brick, color: 0xb28876, roughness: 0.85 }),
    );
    const glassMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e3346, roughness: 0.12, metalness: 0.88 }),
    );
    const sidewalkMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.concrete, color: 0x9ca3af, roughness: 0.9 }),
    );
    const barrierMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.88 }));

    // Raised Sidewalks flanking main avenue
    addBoxCollider(-28, 0.15, 0, 26, 0.3, 144, sidewalkMat, false, false);
    addBoxCollider(28, 0.15, 0, 26, 0.3, 144, sidewalkMat, false, false);

    // Road divider markings (polygonOffset prevents z-fighting)
    const stripeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xeab308,
        roughness: 0.7,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    for (let z = -60; z <= 60; z += 12) {
      const stripe = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.45, 5)), stripeMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(0, 0.03, z);
      group.add(stripe);
    }

    // Perimeter & Interior City Buildings (with shopfronts & glass window bands)
    const cityBlocks = [
      { x: -34, z: -42, w: 20, h: 24, d: 22, mat: brickMat },
      { x: -34, z: 0, w: 18, h: 18, d: 20, mat: buildingMat },
      { x: -34, z: 42, w: 20, h: 28, d: 22, mat: brickMat },
      { x: 34, z: -42, w: 20, h: 26, d: 22, mat: buildingMat },
      { x: 34, z: 0, w: 18, h: 16, d: 20, mat: brickMat },
      { x: 34, z: 42, w: 20, h: 22, d: 22, mat: buildingMat },
      // Construction skeleton skyscraper at north end
      { x: 0, z: -64, w: 30, h: 32, d: 18, mat: buildingMat },
      // South plaza tower
      { x: 0, z: 66, w: 34, h: 22, d: 14, mat: brickMat },
    ];

    cityBlocks.forEach((b) => {
      addBoxCollider(b.x, b.h / 2, b.z, b.w, b.h, b.d, b.mat);
      // Window glass bands
      for (let fy = 4; fy < b.h - 2; fy += 4.5) {
        const band = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(b.w + 0.16, 1.8, b.d + 0.16)),
          glassMat,
        );
        band.position.set(b.x, fy, b.z);
        group.add(band);
      }
    });

    // Tower Crane overlooking the construction building
    const craneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.55 }));
    const mast = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 44, 1.6)), craneMat);
    mast.position.set(16, 22, -62);
    const jib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(28, 1.4, 1.4)), craneMat);
    jib.position.set(6, 43, -62);
    group.add(mast, jib);

    // Street cover: APC, Cars, Jersey barriers, Kiosks
    addMilitaryVehicle(-2.5, 0, -6, 0.32, true);
    addMilitaryVehicle(7.5, 0, 18, -0.25, false);
    addMilitaryVehicle(-9.0, 0, 28, 1.4, false);

    const coverBarriers = [
      [-8, 0.7, -22, 5.5, 1.4, 1.2],
      [8, 0.7, -26, 5.5, 1.4, 1.2],
      [10, 0.7, 4, 1.4, 1.4, 6.0],
      [-12, 0.7, 10, 1.4, 1.4, 6.0],
      [-4, 1.1, 40, 4.2, 2.2, 3.0],
      [11, 1.1, -40, 4.2, 2.2, 3.0],
    ];
    coverBarriers.forEach(([x, y, z, w, h, d]) => {
      addBoxCollider(x, y, z, w, h, d, barrierMat);
    });

    // Urban perimeter skyscrapers & outer ring
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const r = 92 + rand() * 25;
      const h = 24 + rand() * 38;
      addBoxCollider(Math.cos(ang) * r, h / 2, Math.sin(ang) * r, 16, h, 16, buildingMat, false, false);
    }

    // Perimeter containment walls
    addBoxCollider(-bounds - 2, 3, 0, 4, 6, bounds * 2, barrierMat);
    addBoxCollider(bounds + 2, 3, 0, 4, 6, bounds * 2, barrierMat);
    addBoxCollider(0, 3, -bounds - 2, bounds * 2, 6, 4, barrierMat);
    addBoxCollider(0, 3, bounds + 2, bounds * 2, 6, 4, barrierMat);

    // Street trees
    const treePts = [];
    for (let z = -48; z <= 48; z += 16) {
      treePts.push({ x: -19, z, scale: 0.9 });
      treePts.push({ x: 19, z, scale: 0.95 });
    }
    populateTrees(treePts, false, false);

    alphaSpawns = [
      new THREE.Vector3(-12, 0.2, 54),
      new THREE.Vector3(0, 0.2, 56),
      new THREE.Vector3(12, 0.2, 54),
      new THREE.Vector3(-18, 0.4, 46),
    ];
    bravoSpawns = [
      new THREE.Vector3(-12, 0.2, -50),
      new THREE.Vector3(0, 0.2, -52),
      new THREE.Vector3(12, 0.2, -50),
      new THREE.Vector3(18, 0.4, -42),
    ];
  } else if (mapId === 'green_forest') {
    // Reflective winding river at x ≈ 0
    const waterGeo = trackGeo(new THREE.PlaneGeometry(14, 220, 8, 24));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x1a4d5c,
        roughness: 0.12,
        metalness: 0.25,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.88,
      }),
    );
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(0, -0.45, 0);
    water.receiveShadow = true;
    group.add(water);

    // Wooden Tactical Bridges across river
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.85 }));
    for (const bz of [-28, 0, 28]) {
      addBoxCollider(0, -0.1, bz, 15, 0.4, 5.2, woodMat, true, true);
      // Bridge side rails
      addBoxCollider(0, 0.65, bz - 2.4, 15, 0.7, 0.25, woodMat, true, true);
      addBoxCollider(0, 0.65, bz + 2.4, 15, 0.7, 0.25, woodMat, true, true);
    }

    // Forest Sandbag & Timber Bunkers
    const sandbagMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.sand, color: 0x7c7054, roughness: 0.92 }),
    );
    const bunkers = [
      [-24, -18],
      [-28, 22],
      [24, -22],
      [28, 18],
      [-14, 0],
      [14, 0],
    ];
    bunkers.forEach(([bx, bz]) => {
      const by = groundHeightAt(bx, bz);
      addBoxCollider(bx, by + 0.75, bz, 5.2, 1.5, 1.4, sandbagMat);
      addBoxCollider(bx, by + 0.75, bz + 3.2, 1.4, 1.5, 3.8, woodMat);
    });

    // Dense Pine & Broadleaf Trees (Playable + dense outer forest perimeter)
    const pineCount = Math.floor(155 * detailScale);
    const pinePts: Array<{ x: number; z: number; scale: number }> = [];
    for (let i = 0; i < pineCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 16 + rand() * 115;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (Math.abs(x) < 10) continue; // Keep river clear
      if (Math.abs(z) < 8 && Math.abs(x) < 20) continue;
      pinePts.push({ x, z, scale: 0.85 + rand() * 0.65 });
    }
    populateTrees(pinePts, true, false);
    populateRocks(Math.floor(42 * detailScale), 12, 82, 0x5c6166);

    // Two patrolling helicopters in the valley sky
    addPatrolHelicopter(62, 28, 0.14, 0);
    addPatrolHelicopter(85, 34, 0.11, Math.PI);

    alphaSpawns = [
      new THREE.Vector3(-42, groundHeightAt(-42, 34) + 0.3, 34),
      new THREE.Vector3(-46, groundHeightAt(-46, 0) + 0.3, 0),
      new THREE.Vector3(-42, groundHeightAt(-42, -34) + 0.3, -34),
      new THREE.Vector3(-32, groundHeightAt(-32, 42) + 0.3, 42),
    ];
    bravoSpawns = [
      new THREE.Vector3(42, groundHeightAt(42, 34) + 0.3, 34),
      new THREE.Vector3(46, groundHeightAt(46, 0) + 0.3, 0),
      new THREE.Vector3(42, groundHeightAt(42, -34) + 0.3, -34),
      new THREE.Vector3(32, groundHeightAt(32, -42) + 0.3, -42),
    ];
  } else if (mapId === 'desert_base') {
    const hescoMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.sand, color: 0xb7a078, roughness: 0.92 }),
    );
    const steelMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.corrugated, color: 0x5d6658, roughness: 0.6, metalness: 0.4 }),
    );
    const tanContainerMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.corrugated, color: 0x9b8259, roughness: 0.65, metalness: 0.3 }),
    );
    const towerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.5, metalness: 0.7 }));
    const tarpMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x48523d, roughness: 0.9 }));

    // Fortified Perimeter HESCO Walls
    addBoxCollider(-62, 2.2, 0, 2.4, 4.4, 124, hescoMat);
    addBoxCollider(62, 2.2, 0, 2.4, 4.4, 124, hescoMat);
    addBoxCollider(0, 2.2, -62, 124, 4.4, 2.4, hescoMat);
    addBoxCollider(0, 2.2, 62, 124, 4.4, 2.4, hescoMat);

    // Military Barracks & Command Buildings
    addBoxCollider(-36, 2.8, -32, 14, 5.6, 20, hescoMat);
    addBoxCollider(36, 2.8, 32, 14, 5.6, 20, hescoMat);
    addBoxCollider(-34, 2.4, 28, 12, 4.8, 16, tarpMat);
    addBoxCollider(34, 2.4, -28, 12, 4.8, 16, tarpMat);

    // Shipping Containers (single & stacked)
    addBoxCollider(-14, 1.5, -14, 3.2, 3.0, 8.2, steelMat);
    addBoxCollider(-14, 4.5, -14, 3.2, 3.0, 8.2, tanContainerMat);
    addBoxCollider(14, 1.5, 14, 3.2, 3.0, 8.2, tanContainerMat);
    addBoxCollider(16, 1.5, -16, 8.2, 3.0, 3.2, steelMat);
    addBoxCollider(-16, 1.5, 16, 8.2, 3.0, 3.2, tanContainerMat);

    // Central Sandbag Bunker & Watchtowers + Comms Radio Towers
    addBoxCollider(0, 0.75, -5, 7, 1.5, 1.5, hescoMat);
    addBoxCollider(0, 0.75, 5, 7, 1.5, 1.5, hescoMat);
    addMilitaryVehicle(0, 0, 0, 0.55, true);

    for (const [tx, tz] of [
      [-48, -48],
      [48, -48],
      [-48, 48],
      [48, 48],
    ]) {
      addBoxCollider(tx, 3.5, tz, 4.2, 7.0, 4.2, hescoMat);
      const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.4, 5.2)), tarpMat);
      roof.position.set(tx, 9.2, tz);
      group.add(roof);
      for (const cx of [-1.8, 1.8]) {
        for (const cz of [-1.8, 1.8]) {
          const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 2.2, 0.22)), towerMat);
          post.position.set(tx + cx, 8.1, tz + cz);
          group.add(post);
        }
      }
    }

    // Tall Steel Lattice Comms Towers
    for (const [rx, rz] of [
      [-22, -46],
      [22, 46],
    ]) {
      const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.25, 1.1, 26, 4)), towerMat);
      mast.position.set(rx, 13, rz);
      mast.castShadow = true;
      group.add(mast);
      const dish = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.1, 10, 8, 0, Math.PI)), steelMat);
      dish.position.set(rx, 21, rz);
      group.add(dish);
    }

    populateRocks(Math.floor(28 * detailScale), 68, 125, 0xa8916b);

    alphaSpawns = [
      new THREE.Vector3(-44, 0.2, 42),
      new THREE.Vector3(-18, 0.2, 48),
      new THREE.Vector3(10, 0.2, 48),
      new THREE.Vector3(-50, 0.2, 16),
    ];
    bravoSpawns = [
      new THREE.Vector3(44, 0.2, -42),
      new THREE.Vector3(18, 0.2, -48),
      new THREE.Vector3(-10, 0.2, -48),
      new THREE.Vector3(50, 0.2, -16),
    ];
  } else if (mapId === 'snow_mountain') {
    // Frozen Alpine Lake in central basin
    const iceGeo = trackGeo(new THREE.CircleGeometry(24, 32));
    iceGeo.rotateX(-Math.PI / 2);
    const iceMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x9ec5e6,
        roughness: 0.14,
        metalness: 0.15,
        clearcoat: 1.0,
      }),
    );
    const iceLake = new THREE.Mesh(iceGeo, iceMat);
    iceLake.position.set(0, -0.38, 0);
    iceLake.receiveShadow = true;
    group.add(iceLake);

    // Alpine Concrete Bunkers & Radar Stations
    const bunkerMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.concrete, color: 0x7c8794, roughness: 0.85 }),
    );
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.88 }));

    for (const [bx, bz] of [
      [-32, -26],
      [32, 26],
      [-28, 30],
      [28, -30],
    ]) {
      const by = groundHeightAt(bx, bz);
      addBoxCollider(bx, by + 2.0, bz, 8.5, 4.0, 7.5, bunkerMat);
      addBoxCollider(bx, by + 4.2, bz, 9.2, 0.5, 8.2, bunkerMat);
    }

    // Center Ice Island Cover Rocks & Crates
    addBoxCollider(-6, -0.2 + 0.9, 4, 3.2, 1.8, 3.2, woodMat);
    addBoxCollider(6, -0.2 + 0.9, -4, 3.2, 1.8, 3.2, woodMat);

    // Frosted Pine Trees & Alpine Boulders
    const snowTreeCount = Math.floor(110 * detailScale);
    const snowTrees: Array<{ x: number; z: number; scale: number }> = [];
    for (let i = 0; i < snowTreeCount; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 27 + rand() * 82;
      snowTrees.push({
        x: Math.cos(ang) * dist,
        z: Math.sin(ang) * dist,
        scale: 0.9 + rand() * 0.7,
      });
    }
    populateTrees(snowTrees, true, true);
    populateRocks(Math.floor(48 * detailScale), 10, 92, 0x6b7b8c);

    // Towering Jagged Mountain Peaks Ring
    const peakMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 }));
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const r = 115 + rand() * 35;
      const h = 38 + rand() * 36;
      const peak = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(24 + rand() * 14, h, 5)), peakMat);
      peak.position.set(Math.cos(ang) * r, h / 2 - 2, Math.sin(ang) * r);
      peak.rotation.y = rand() * Math.PI;
      group.add(peak);
    }

    alphaSpawns = [
      new THREE.Vector3(-42, groundHeightAt(-42, 38) + 0.3, 38),
      new THREE.Vector3(-48, groundHeightAt(-48, 0) + 0.3, 0),
      new THREE.Vector3(0, groundHeightAt(0, 48) + 0.3, 48),
      new THREE.Vector3(-34, groundHeightAt(-34, -36) + 0.3, -36),
    ];
    bravoSpawns = [
      new THREE.Vector3(42, groundHeightAt(42, -38) + 0.3, -38),
      new THREE.Vector3(48, groundHeightAt(48, 0) + 0.3, 0),
      new THREE.Vector3(0, groundHeightAt(0, -48) + 0.3, -48),
      new THREE.Vector3(34, groundHeightAt(34, 36) + 0.3, 36),
    ];
  } else if (mapId === 'abandoned_village') {
    const brickMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.brick, roughness: 0.9 }));
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.wood, roughness: 0.88 }));
    const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b352a, roughness: 0.85 }));
    const stoneMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.concrete, color: 0x7a766d, roughness: 0.92 }));

    // Cobblestone road down center
    const road = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(12, 140)), stoneMat);
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.25;
    road.receiveShadow = true;
    group.add(road);

    const addCottage = (cx: number, cz: number, w: number, d: number, rotY: number) => {
      const cy = groundHeightAt(cx, cz);
      const h = 4.4;
      addBoxCollider(cx, cy + h / 2, cz, w, h, d, brickMat);
      // Pitched Roof
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 3.0, 4)), roofMat);
      roof.position.set(cx, cy + h + 1.4, cz);
      roof.rotation.y = Math.PI / 4 + rotY;
      roof.castShadow = true;
      group.add(roof);
    };

    const houses = [
      [-22, -32, 10, 9, 0],
      [-24, 0, 11, 10, 0],
      [-22, 32, 10, 9, 0],
      [22, -30, 10, 10, 0],
      [24, 4, 12, 9, 0],
      [22, 34, 10, 9, 0],
      [-44, -14, 14, 12, 0], // Storage Barn
      [44, 16, 14, 12, 0], // Warehouse
    ];
    houses.forEach(([x, z, w, d, r]) => addCottage(x, z, w, d, r));

    // Ruined stone walls & wooden carts for street cover
    for (const [wx, wz, ww, wd] of [
      [-8, -16, 5, 1.2],
      [8, 16, 5, 1.2],
      [0, 0, 4.5, 4.5],
      [-10, 22, 1.2, 6],
      [10, -22, 1.2, 6],
    ]) {
      const wy = groundHeightAt(wx, wz);
      addBoxCollider(wx, wy + 0.85, wz, ww, 1.7, wd, stoneMat);
    }

    // Village Trees
    const vTrees: Array<{ x: number; z: number; scale: number }> = [];
    for (let i = 0; i < Math.floor(85 * detailScale); i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 34 + rand() * 72;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (Math.abs(x) < 12) continue;
      vTrees.push({ x, z, scale: 0.8 + rand() * 0.6 });
    }
    populateTrees(vTrees, false, false);
    populateRocks(Math.floor(24 * detailScale), 18, 72, 0x6e6a61);

    // Timber Perimeter Fences
    addBoxCollider(-bounds, 1.5, 0, 1.5, 3, bounds * 2, woodMat);
    addBoxCollider(bounds, 1.5, 0, 1.5, 3, bounds * 2, woodMat);
    addBoxCollider(0, 1.5, -bounds, bounds * 2, 3, 1.5, woodMat);
    addBoxCollider(0, 1.5, bounds, bounds * 2, 3, 1.5, woodMat);

    alphaSpawns = [
      new THREE.Vector3(-8, 0.6, 52),
      new THREE.Vector3(8, 0.6, 52),
      new THREE.Vector3(-34, 0.6, 46),
      new THREE.Vector3(34, 0.6, 46),
    ];
    bravoSpawns = [
      new THREE.Vector3(-8, 0.6, -52),
      new THREE.Vector3(8, 0.6, -52),
      new THREE.Vector3(-34, 0.6, -46),
      new THREE.Vector3(34, 0.6, -46),
    ];
  } else {
    // INDUSTRIAL ZONE
    const factoryMat = trackMat(
      new THREE.MeshStandardMaterial({ map: textures.corrugated, color: 0x3f4956, roughness: 0.55, metalness: 0.55 }),
    );
    const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.8 }));
    const craneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.5 }));
    const containerMats = [0xb91c1c, 0x1d4ed8, 0x3f6212, 0xc2410c].map((c) =>
      trackMat(new THREE.MeshStandardMaterial({ map: textures.corrugated, color: c, roughness: 0.55, metalness: 0.4 })),
    );

    // Perimeter industrial walls
    addBoxCollider(-bounds - 1, 4, 0, 2, 8, bounds * 2, factoryMat);
    addBoxCollider(bounds + 1, 4, 0, 2, 8, bounds * 2, factoryMat);
    addBoxCollider(0, 4, -bounds - 1, bounds * 2, 8, 2, factoryMat);
    addBoxCollider(0, 4, bounds + 1, bounds * 2, 8, 2, factoryMat);

    // Factory Halls + Smokestacks
    addBoxCollider(-46, 7, -38, 22, 14, 28, factoryMat);
    addBoxCollider(46, 7, 38, 22, 14, 28, factoryMat);
    for (const [sx, sz] of [
      [-52, -46],
      [-40, -46],
      [40, 46],
      [52, 46],
    ]) {
      const stack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.4, 1.9, 32, 14)), steelMat);
      stack.position.set(sx, 16, sz);
      stack.castShadow = true;
      group.add(stack);
    }

    // Chemical Silos
    for (const [sx, sz] of [
      [42, -32],
      [50, -32],
      [-42, 32],
      [-50, 32],
    ]) {
      const silo = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.4, 3.4, 14, 16)), steelMat);
      silo.position.set(sx, 7, sz);
      silo.castShadow = true;
      group.add(silo);
      worldHitMeshes.push(silo);
      colliders.push({
        minX: sx - 3.4,
        maxX: sx + 3.4,
        minY: 0,
        maxY: 14,
        minZ: sz - 3.4,
        maxZ: sz + 3.4,
      });
    }

    // Shipping Container Maze (Ground & Double-Stacked)
    const containers: Array<[number, number, number, boolean, number]> = [
      [-16, 1.5, -18, false, 0],
      [-16, 4.5, -18, false, 1],
      [16, 1.5, 18, false, 2],
      [16, 4.5, 18, false, 3],
      [0, 1.5, 0, true, 1],
      [-18, 1.5, 16, true, 3],
      [18, 1.5, -16, true, 0],
      [0, 1.5, -34, false, 2],
      [0, 1.5, 34, false, 0],
    ];
    containers.forEach(([x, y, z, rotated, matIdx]) => {
      const w = rotated ? 8.2 : 3.2;
      const d = rotated ? 3.2 : 8.2;
      addBoxCollider(x, y, z, w, 3.0, d, containerMats[matIdx % containerMats.length]);
    });

    // Overhead Gantry Crane spanning center yard
    for (const side of [-26, 26]) {
      const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 16, 1.4)), craneMat);
      leg.position.set(side, 8, 0);
      group.add(leg);
    }
    const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(56, 1.8, 2.4)), craneMat);
    beam.position.set(0, 15.5, 0);
    beam.castShadow = true;
    group.add(beam);

    alphaSpawns = [
      new THREE.Vector3(-24, 0.2, 54),
      new THREE.Vector3(0, 0.2, 56),
      new THREE.Vector3(24, 0.2, 54),
      new THREE.Vector3(-34, 0.2, 42),
    ];
    bravoSpawns = [
      new THREE.Vector3(-24, 0.2, -54),
      new THREE.Vector3(0, 0.2, -56),
      new THREE.Vector3(24, 0.2, -54),
      new THREE.Vector3(34, 0.2, -42),
    ];
  }

  // Common FFA & Waypoint grid
  ffaSpawns = [
    ...alphaSpawns,
    ...bravoSpawns,
    new THREE.Vector3(-28, groundHeightAt(-28, 0) + 0.3, 0),
    new THREE.Vector3(28, groundHeightAt(28, 0) + 0.3, 0),
  ];

  waypoints = [
    new THREE.Vector3(0, groundHeightAt(0, 0), 0),
    new THREE.Vector3(-20, groundHeightAt(-20, -20), -20),
    new THREE.Vector3(20, groundHeightAt(20, -20), -20),
    new THREE.Vector3(-20, groundHeightAt(-20, 20), 20),
    new THREE.Vector3(20, groundHeightAt(20, 20), 20),
    new THREE.Vector3(0, groundHeightAt(0, -35), -35),
    new THREE.Vector3(0, groundHeightAt(0, 35), 35),
    new THREE.Vector3(-38, groundHeightAt(-38, 0), 0),
    new THREE.Vector3(38, groundHeightAt(38, 0), 0),
  ];

  return {
    group,
    colliders,
    worldHitMeshes,
    alphaSpawns,
    bravoSpawns,
    ffaSpawns,
    waypoints,
    bounds,
    groundHeightAt,
    update: (elapsed, dt) => {
      for (const fn of dynamicUpdaters) fn(elapsed, dt);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
