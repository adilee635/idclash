import * as THREE from 'three';
import { OPERATOR_CAMOS, SKINS } from './constants';
import {
  BarrelId,
  HelmetStyle,
  MagId,
  OperatorCamoId,
  OpticId,
  SkinId,
  TeamId,
  WeaponId,
} from './types';

export interface WeaponVisualHandle {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  slideOrBolt: THREE.Object3D;
  dispose: () => void;
}

export interface OperatorRigHandle {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  headHitbox: THREE.Mesh;
  bodyHitbox: THREE.Mesh;
  nameSprite?: THREE.Sprite;
  updateAnimation: (
    dt: number,
    moveSpeed: number,
    isCrouching: boolean,
    isDead: boolean,
    pitch: number,
    recoil: number,
  ) => void;
  setWeapon: (weaponId: WeaponId, skinId: SkinId, opticId: OpticId, barrelId: BarrelId, magId: MagId) => void;
  dispose: () => void;
}

export function buildWeaponModel(
  weaponId: WeaponId,
  skinId: SkinId = 'carbon',
  opticId: OpticId = 'red_dot',
  barrelId: BarrelId = 'standard',
  magId: MagId = 'standard',
  includeHands = false,
): WeaponVisualHandle {
  const group = new THREE.Group();
  const skin = SKINS[skinId];

  const primaryMat = new THREE.MeshStandardMaterial({
    color: skin.primaryHex,
    roughness: skin.roughness,
    metalness: skin.metalness,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: skin.accentHex,
    roughness: Math.min(0.9, skin.roughness + 0.25),
    metalness: Math.max(0.1, skin.metalness - 0.35),
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1b2028,
    roughness: 0.28,
    metalness: 0.88,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x14161a,
    roughness: 0.88,
    metalness: 0.08,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x22d3ee,
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.38,
    clearcoat: 1.0,
  });
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });

  const disposables: Array<{ dispose: () => void }> = [
    primaryMat,
    accentMat,
    steelMat,
    gripMat,
    lensMat,
    dotMat,
  ];
  const addGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  const slideOrBolt = new THREE.Group();
  const muzzlePoint = new THREE.Object3D();

  const magScaleY = magId === 'extended' ? 1.38 : 1.0;

  if (weaponId === 'p226') {
    // Pistol frame
    const frame = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.036, 0.032, 0.18)), gripMat);
    frame.position.set(0, 0.01, -0.04);
    group.add(frame);

    const slide = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.038, 0.034, 0.195)), primaryMat);
    slide.position.set(0, 0.038, -0.045);
    slideOrBolt.add(slide);
    group.add(slideOrBolt);

    const barrel = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10)), steelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.036, -0.155);
    group.add(barrel);

    const grip = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.033, 0.11, 0.044)), gripMat);
    grip.position.set(0, -0.048, 0.025);
    grip.rotation.x = 0.24;
    group.add(grip);

    const mag = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.026, 0.105 * magScaleY, 0.034)), accentMat);
    mag.position.set(0, -0.062 * magScaleY, 0.027);
    mag.rotation.x = 0.24;
    group.add(mag);

    const triggerGuard = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.014, 0.025, 0.042)), gripMat);
    triggerGuard.position.set(0, -0.015, -0.02);
    group.add(triggerGuard);

    if (barrelId === 'suppressor') {
      const supp = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 12)), steelMat);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.036, -0.24);
      group.add(supp);
      muzzlePoint.position.set(0, 0.036, -0.32);
    } else {
      muzzlePoint.position.set(0, 0.036, -0.18);
    }
  } else {
    const isSniper = weaponId === 'ax50';
    const isShotgun = weaponId === 'm870';
    const isSmg = weaponId === 'mp7';
    const isAk = weaponId === 'ak47';

    const recLen = isSniper ? 0.34 : isSmg ? 0.22 : 0.27;
    const barrelLen = isSniper ? 0.56 : isShotgun ? 0.42 : isSmg ? 0.16 : 0.32;

    // 1. Upper & Lower Receiver
    const receiver = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.054, 0.072, recLen)), primaryMat);
    receiver.position.set(0, 0.015, -0.02);
    group.add(receiver);

    // 2. Picatinny top rail
    const rail = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.028, 0.012, recLen + 0.12)), steelMat);
    rail.position.set(0, 0.056, -0.07);
    group.add(rail);

    // 3. Bolt / charging handle
    const bolt = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.018, 0.016, 0.05)), steelMat);
    bolt.position.set(0.03, 0.03, -0.02);
    slideOrBolt.add(bolt);
    group.add(slideOrBolt);

    // 4. Handguard / Pump
    const hgColor = isAk ? new THREE.MeshStandardMaterial({ color: 0x6c4628, roughness: 0.72, metalness: 0.08 }) : accentMat;
    if (isAk) disposables.push(hgColor);

    const handguard = new THREE.Mesh(
      addGeo(new THREE.BoxGeometry(0.05, 0.056, isSmg ? 0.14 : 0.24)),
      hgColor,
    );
    handguard.position.set(0, 0.018, -recLen * 0.5 - (isSmg ? 0.06 : 0.11));
    group.add(handguard);

    // 5. Barrel
    const barrelZ = -recLen * 0.5 - (isSmg ? 0.12 : 0.21) - barrelLen * 0.5;
    const barrel = new THREE.Mesh(
      addGeo(new THREE.CylinderGeometry(isSniper ? 0.015 : 0.012, isSniper ? 0.018 : 0.013, barrelLen, 12)),
      steelMat,
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.026, barrelZ);
    group.add(barrel);

    // Shotgun under-tube
    if (isShotgun) {
      const magTube = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.013, 0.013, barrelLen * 0.88, 10)), steelMat);
      magTube.rotation.x = Math.PI / 2;
      magTube.position.set(0, -0.002, barrelZ + 0.02);
      group.add(magTube);
    }

    // Muzzle / Suppressor
    const muzzleTipZ = barrelZ - barrelLen * 0.5;
    if (barrelId === 'suppressor') {
      const supp = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.021, 0.021, 0.18, 14)), steelMat);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0, 0.026, muzzleTipZ - 0.085);
      group.add(supp);
      muzzlePoint.position.set(0, 0.026, muzzleTipZ - 0.18);
    } else {
      const brake = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.026, 0.026, 0.045)), steelMat);
      brake.position.set(0, 0.026, muzzleTipZ - 0.02);
      group.add(brake);
      muzzlePoint.position.set(0, 0.026, muzzleTipZ - 0.05);
    }

    // 6. Stock
    const stock = new THREE.Mesh(
      addGeo(new THREE.BoxGeometry(0.042, 0.075, isSmg ? 0.12 : 0.22)),
      isAk ? hgColor : gripMat,
    );
    stock.position.set(0, 0.0, recLen * 0.5 + (isSmg ? 0.05 : 0.1));
    group.add(stock);

    const buttPad = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.045, 0.095, 0.025)), gripMat);
    buttPad.position.set(0, -0.006, recLen * 0.5 + (isSmg ? 0.11 : 0.21));
    group.add(buttPad);

    // 7. Pistol Grip
    const pGrip = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.034, 0.105, 0.045)), gripMat);
    pGrip.position.set(0, -0.058, 0.06);
    pGrip.rotation.x = 0.28;
    group.add(pGrip);

    // 8. Magazine
    if (!isShotgun) {
      const magH = (isSniper ? 0.09 : isSmg ? 0.16 : 0.15) * magScaleY;
      const mag = new THREE.Mesh(
        addGeo(new THREE.BoxGeometry(0.03, magH, isSniper ? 0.085 : isSmg ? 0.036 : 0.058)),
        accentMat,
      );
      mag.position.set(0, -0.065 - (magScaleY - 1) * 0.03, -0.055);
      mag.rotation.x = isAk ? -0.22 : -0.08;
      group.add(mag);
    }

    // 9. Sniper Bipod
    if (isSniper) {
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.006, 0.005, 0.17, 8)), steelMat);
        leg.position.set(side * 0.045, -0.065, -0.34);
        leg.rotation.z = side * 0.25;
        leg.rotation.x = -0.15;
        group.add(leg);
      }
    }

    // 10. Optic Attachment
    if (opticId === 'red_dot' || opticId === 'holo') {
      const housing = new THREE.Mesh(
        addGeo(new THREE.BoxGeometry(0.038, 0.036, opticId === 'holo' ? 0.068 : 0.05)),
        steelMat,
      );
      housing.position.set(0, 0.078, -0.03);
      group.add(housing);

      const glass = new THREE.Mesh(addGeo(new THREE.PlaneGeometry(0.028, 0.024)), lensMat);
      glass.position.set(0, 0.081, -0.03);
      group.add(glass);

      const dot = new THREE.Mesh(addGeo(new THREE.SphereGeometry(0.0022, 8, 8)), dotMat);
      dot.position.set(0, 0.081, -0.032);
      group.add(dot);
    } else if (opticId === 'acog' || isSniper) {
      const scopeTube = new THREE.Mesh(
        addGeo(new THREE.CylinderGeometry(0.019, 0.019, isSniper ? 0.22 : 0.13, 14)),
        steelMat,
      );
      scopeTube.rotation.x = Math.PI / 2;
      scopeTube.position.set(0, 0.084, -0.04);
      group.add(scopeTube);

      const scopeFront = new THREE.Mesh(
        addGeo(new THREE.CylinderGeometry(0.024, 0.019, 0.045, 14)),
        steelMat,
      );
      scopeFront.rotation.x = Math.PI / 2;
      scopeFront.position.set(0, 0.084, isSniper ? -0.155 : -0.11);
      group.add(scopeFront);

      const lens = new THREE.Mesh(addGeo(new THREE.CircleGeometry(0.017, 12)), lensMat);
      lens.position.set(0, 0.084, isSniper ? 0.072 : 0.026);
      group.add(lens);
    }

    // 11. Tactical Side Laser Module
    const laserBox = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.024, 0.02, 0.06)), gripMat);
    laserBox.position.set(0.032, 0.022, -0.22);
    group.add(laserBox);
  }

  // Optional First-Person Tactical Sleeves & Gloved Hands
  if (includeHands) {
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x2c362c, roughness: 0.86, metalness: 0.05 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.8, metalness: 0.1 });
    disposables.push(sleeveMat, gloveMat);

    // Right trigger hand & forearm
    const rForearm = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.042, 0.048, 0.28, 10)), sleeveMat);
    rForearm.rotation.x = Math.PI / 2.2;
    rForearm.rotation.z = -0.22;
    rForearm.position.set(0.085, -0.105, 0.17);
    group.add(rForearm);

    const rGlove = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.048, 0.058, 0.075)), gloveMat);
    rGlove.position.set(0.008, -0.055, 0.055);
    group.add(rGlove);

    // Left support hand & forearm
    const lForearm = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.04, 0.046, 0.34, 10)), sleeveMat);
    lForearm.rotation.x = Math.PI / 2.4;
    lForearm.rotation.z = 0.55;
    lForearm.position.set(-0.15, -0.095, -0.06);
    group.add(lForearm);

    const lGlove = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.054, 0.048, 0.078)), gloveMat);
    lGlove.position.set(-0.015, -0.015, -0.21);
    group.add(lGlove);
  }

  // Muzzle Flash Starburst
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffb733,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  disposables.push(flashMat);
  const flashGeo = addGeo(new THREE.ConeGeometry(0.045, 0.16, 6));
  flashGeo.rotateX(-Math.PI / 2);
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;

  group.add(muzzlePoint);
  group.add(muzzleFlash);

  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = !includeHands;
      obj.receiveShadow = true;
    }
  });

  return {
    group,
    muzzlePoint,
    muzzleFlash,
    slideOrBolt,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function createNameplateSprite(name: string, team: TeamId): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  const color = team === 'alpha' ? '#38bdf8' : team === 'bravo' ? '#ef4444' : '#f59e0b';
  ctx.fillStyle = 'rgba(9, 11, 14, 0.72)';
  ctx.fillRect(16, 12, 224, 40);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 12, 224, 40);

  ctx.font = 'bold 22px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(name.slice(0, 14), 128, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.5, 0.38, 1);
  sprite.position.set(0, 2.28, 0);
  return sprite;
}

export function buildOperatorModel(
  actorId: string,
  team: TeamId,
  camoId: OperatorCamoId,
  helmet: HelmetStyle,
  weaponId: WeaponId,
  nameLabel?: string,
  showNameplate = true,
): OperatorRigHandle {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const camo = OPERATOR_CAMOS[camoId] || OPERATOR_CAMOS.urban_slate;
  const teamAccent = team === 'alpha' ? 0x0284c7 : team === 'bravo' ? 0xdc2626 : 0xd97706;

  const clothMat = new THREE.MeshStandardMaterial({
    color: camo.bodyHex,
    roughness: 0.85,
    metalness: 0.05,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: camo.vestHex,
    roughness: 0.72,
    metalness: 0.18,
  });
  const gearMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    roughness: 0.65,
    metalness: 0.35,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.14,
    metalness: 0.88,
  });
  const teamBandMat = new THREE.MeshStandardMaterial({
    color: teamAccent,
    roughness: 0.45,
    metalness: 0.2,
    emissive: teamAccent,
    emissiveIntensity: 0.18,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xb98c72,
    roughness: 0.78,
    metalness: 0.02,
  });

  const disposables: Array<{ dispose: () => void }> = [
    clothMat,
    vestMat,
    gearMat,
    visorMat,
    teamBandMat,
    skinMat,
  ];
  const addGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  // Legs (pivoted at hip y = 0.86)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.14, 0.86, 0);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14, 0.86, 0);

  for (const leg of [leftLeg, rightLeg]) {
    const thigh = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.19, 0.42, 0.21)), clothMat);
    thigh.position.set(0, -0.21, 0);
    leg.add(thigh);

    const kneePad = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.16, 0.12, 0.23)), gearMat);
    kneePad.position.set(0, -0.44, -0.01);
    leg.add(kneePad);

    const shin = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.16, 0.34, 0.18)), clothMat);
    shin.position.set(0, -0.64, 0);
    leg.add(shin);

    const boot = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.17, 0.14, 0.26)), gearMat);
    boot.position.set(0, -0.79, -0.035);
    leg.add(boot);

    bodyPivot.add(leg);
  }

  // Torso + Tactical Vest
  const torso = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.46, 0.56, 0.26)), clothMat);
  torso.position.set(0, 1.16, 0);
  bodyPivot.add(torso);

  const vest = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.5, 0.46, 0.31)), vestMat);
  vest.position.set(0, 1.18, 0);
  bodyPivot.add(vest);

  // Chest mag pouches + team armband
  const pouch = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.36, 0.16, 0.08)), gearMat);
  pouch.position.set(0, 1.07, -0.17);
  bodyPivot.add(pouch);

  const backpack = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.34, 0.4, 0.14)), vestMat);
  backpack.position.set(0, 1.2, 0.19);
  bodyPivot.add(backpack);

  // Head & Helmet (pivoted at neck y = 1.48)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.48, 0);
  bodyPivot.add(headGroup);

  const head = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.24, 0.26, 0.25)), skinMat);
  head.position.set(0, 0.14, 0);
  headGroup.add(head);

  if (helmet === 'ops_core') {
    const dome = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.28, 0.16, 0.29)), vestMat);
    dome.position.set(0, 0.24, 0.01);
    headGroup.add(dome);

    const nvgMount = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.08, 0.07, 0.08)), gearMat);
    nvgMount.position.set(0, 0.25, -0.15);
    headGroup.add(nvgMount);

    const visor = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.22, 0.08, 0.06)), visorMat);
    visor.position.set(0, 0.17, -0.13);
    headGroup.add(visor);
  } else if (helmet === 'ballistic_mask') {
    const mask = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.26, 0.26, 0.27)), gearMat);
    mask.position.set(0, 0.15, -0.01);
    headGroup.add(mask);

    const eyeSlit = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.22, 0.06, 0.04)), teamBandMat);
    eyeSlit.position.set(0, 0.17, -0.14);
    headGroup.add(eyeSlit);
  } else {
    // Recon Boonie hat
    const brim = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.24, 0.26, 0.03, 14)), clothMat);
    brim.position.set(0, 0.23, 0);
    headGroup.add(brim);

    const crown = new THREE.Mesh(addGeo(new THREE.CylinderGeometry(0.14, 0.16, 0.1, 12)), clothMat);
    crown.position.set(0, 0.28, 0);
    headGroup.add(crown);

    const shades = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.21, 0.055, 0.04)), visorMat);
    shades.position.set(0, 0.17, -0.13);
    headGroup.add(shades);
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.31, 1.38, 0);
  const rightArm = new THREE.Group();
  rightArm.position.set(0.31, 1.38, 0);

  for (const [idx, arm] of [leftArm, rightArm].entries()) {
    const sleeve = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.14, 0.44, 0.15)), clothMat);
    sleeve.position.set(0, -0.18, -0.12);
    sleeve.rotation.x = 0.85;
    arm.add(sleeve);

    const band = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.15, 0.07, 0.16)), teamBandMat);
    band.position.set(0, -0.06, -0.04);
    band.rotation.x = 0.85;
    arm.add(band);

    const glove = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.11, 0.12, 0.12)), gearMat);
    glove.position.set(idx === 0 ? 0.12 : -0.04, -0.27, -0.34);
    arm.add(glove);

    bodyPivot.add(arm);
  }

  // Weapon Mount attached to bodyPivot
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.18, 1.16, -0.36);
  bodyPivot.add(weaponMount);

  let currentWeaponHandle = buildWeaponModel(weaponId, 'carbon', 'red_dot', 'standard', 'standard', false);
  weaponMount.add(currentWeaponHandle.group);

  // Invisible Raycast Hitboxes (tagged for instant body vs headshot evaluation)
  const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
  disposables.push(hitboxMat);

  const headHitbox = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.38, 0.36, 0.38)), hitboxMat);
  headHitbox.position.set(0, 1.63, 0);
  headHitbox.userData = { actorId, isHead: true };
  bodyPivot.add(headHitbox);

  const bodyHitbox = new THREE.Mesh(addGeo(new THREE.BoxGeometry(0.68, 1.42, 0.46)), hitboxMat);
  bodyHitbox.position.set(0, 0.76, 0);
  bodyHitbox.userData = { actorId, isHead: false };
  bodyPivot.add(bodyHitbox);

  let nameSprite: THREE.Sprite | undefined;
  if (showNameplate && nameLabel) {
    nameSprite = createNameplateSprite(nameLabel, team);
    root.add(nameSprite);
  }

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj !== headHitbox && obj !== bodyHitbox) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  let walkCycle = 0;

  return {
    root,
    bodyPivot,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    headHitbox,
    bodyHitbox,
    nameSprite,
    updateAnimation: (dt, moveSpeed, isCrouching, isDead, pitch, recoil) => {
      if (isDead) {
        bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, -Math.PI / 2, 10, dt);
        bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, 0.25, 10, dt);
        if (nameSprite) nameSprite.visible = false;
        return;
      }

      if (nameSprite) nameSprite.visible = true;
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 0, 12, dt);

      const targetCrouchY = isCrouching ? -0.34 : 0;
      bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, targetCrouchY, 12, dt);

      if (moveSpeed > 0.25) {
        walkCycle += dt * (moveSpeed * 1.9);
        const swing = Math.sin(walkCycle) * Math.min(0.65, moveSpeed * 0.09);
        leftLeg.rotation.x = swing;
        rightLeg.rotation.x = -swing;
        leftArm.rotation.x = -swing * 0.25;
        rightArm.rotation.x = swing * 0.25;
      } else {
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0, 10, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, 0, 10, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, 0, 10, dt);
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, 0, 10, dt);
      }

      headGroup.rotation.x = THREE.MathUtils.clamp(pitch, -0.7, 0.7);
      weaponMount.rotation.x = THREE.MathUtils.clamp(pitch, -0.7, 0.7) + recoil * 1.4;
    },
    setWeapon: (wId, sId, oId, bId, mId) => {
      weaponMount.remove(currentWeaponHandle.group);
      currentWeaponHandle.dispose();
      currentWeaponHandle = buildWeaponModel(wId, sId, oId, bId, mId, false);
      weaponMount.add(currentWeaponHandle.group);
    },
    dispose: () => {
      currentWeaponHandle.dispose();
      disposables.forEach((d) => d.dispose());
      if (nameSprite) {
        (nameSprite.material as THREE.SpriteMaterial).map?.dispose();
        nameSprite.material.dispose();
      }
    },
  };
}
