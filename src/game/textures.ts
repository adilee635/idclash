import * as THREE from 'three';

export interface ProceduralTexturePack {
  asphalt: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  snow: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  corrugated: THREE.CanvasTexture;
  brick: THREE.CanvasTexture;
  camo: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTexturePack(maxAnisotropy = 4): ProceduralTexturePack {
  // 1. Asphalt with subtle aggregate & lane speckles
  const [asphaltCanvas, actx] = makeCanvas(256);
  actx.fillStyle = '#26292e';
  actx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const v = 28 + Math.floor(Math.random() * 28);
    actx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    actx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  actx.strokeStyle = 'rgba(18,20,24,0.35)';
  actx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    actx.beginPath();
    actx.moveTo(Math.random() * 256, Math.random() * 256);
    actx.lineTo(Math.random() * 256, Math.random() * 256);
    actx.stroke();
  }
  const asphalt = finalizeTexture(asphaltCanvas, 12, 12, maxAnisotropy);

  // 2. Concrete panels
  const [concCanvas, cctx] = makeCanvas(256);
  cctx.fillStyle = '#8b8f94';
  cctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3500; i++) {
    const v = 115 + Math.floor(Math.random() * 35);
    cctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    cctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  cctx.strokeStyle = 'rgba(40,44,50,0.45)';
  cctx.lineWidth = 2;
  cctx.strokeRect(2, 2, 124, 124);
  cctx.strokeRect(130, 2, 124, 124);
  cctx.strokeRect(2, 130, 124, 124);
  cctx.strokeRect(130, 130, 124, 124);
  const concrete = finalizeTexture(concCanvas, 4, 4, maxAnisotropy);

  // 3. Desert Sand ripples
  const [sandCanvas, sctx] = makeCanvas(256);
  sctx.fillStyle = '#b99c6b';
  sctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    sctx.fillStyle = y % 16 === 0 ? 'rgba(145,115,72,0.22)' : 'rgba(218,195,148,0.16)';
    sctx.fillRect(0, y, 256, 4);
  }
  for (let i = 0; i < 3600; i++) {
    const shade = Math.random() > 0.5 ? 'rgba(235,215,175,0.22)' : 'rgba(110,88,55,0.22)';
    sctx.fillStyle = shade;
    sctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const sand = finalizeTexture(sandCanvas, 18, 18, maxAnisotropy);

  // 4. Snow / Ice crystalline surface
  const [snowCanvas, snctx] = makeCanvas(256);
  snctx.fillStyle = '#dce7f2';
  snctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3400; i++) {
    snctx.fillStyle = Math.random() > 0.35 ? 'rgba(255,255,255,0.45)' : 'rgba(165,188,215,0.28)';
    snctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  const snow = finalizeTexture(snowCanvas, 16, 16, maxAnisotropy);

  // 5. Woodland Grass / Soil
  const [grassCanvas, gctx] = makeCanvas(256);
  gctx.fillStyle = '#3c5130';
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4800; i++) {
    const r = 42 + Math.floor(Math.random() * 35);
    const g = 65 + Math.floor(Math.random() * 48);
    const b = 32 + Math.floor(Math.random() * 25);
    gctx.fillStyle = `rgb(${r},${g},${b})`;
    gctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 4);
  }
  const grass = finalizeTexture(grassCanvas, 20, 20, maxAnisotropy);

  // 6. Weathered Wood planks
  const [woodCanvas, wctx] = makeCanvas(256);
  wctx.fillStyle = '#5e4531';
  wctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    const v = (Math.random() - 0.5) * 18;
    wctx.fillStyle = `rgb(${94 + v},${69 + v},${49 + v})`;
    wctx.fillRect(0, y, 256, 30);
    wctx.fillStyle = '#2c1e14';
    wctx.fillRect(0, y + 30, 256, 2);
  }
  for (let i = 0; i < 900; i++) {
    wctx.fillStyle = 'rgba(30,20,12,0.16)';
    wctx.fillRect(Math.random() * 256, Math.random() * 256, 18, 1);
  }
  const wood = finalizeTexture(woodCanvas, 2, 2, maxAnisotropy);

  // 7. Corrugated shipping container / industrial steel
  const [corrCanvas, crctx] = makeCanvas(256);
  crctx.fillStyle = '#475569';
  crctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    crctx.fillStyle = 'rgba(255,255,255,0.12)';
    crctx.fillRect(x, 0, 6, 256);
    crctx.fillStyle = 'rgba(0,0,0,0.22)';
    crctx.fillRect(x + 8, 0, 6, 256);
  }
  const corrugated = finalizeTexture(corrCanvas, 2, 1, maxAnisotropy);

  // 8. Weathered Brick
  const [brickCanvas, bctx] = makeCanvas(256);
  bctx.fillStyle = '#5a5550';
  bctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const offset = row % 2 === 0 ? 0 : 32;
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + offset;
      const tone = 95 + Math.floor(Math.random() * 35);
      bctx.fillStyle = `rgb(${tone + 20},${tone - 15},${tone - 22})`;
      bctx.fillRect(x + 2, y + 2, 60, 28);
    }
  }
  const brick = finalizeTexture(brickCanvas, 3, 2, maxAnisotropy);

  // 9. Tactical Camo pattern
  const [camoCanvas, cmctx] = makeCanvas(256);
  cmctx.fillStyle = '#3d4a36';
  cmctx.fillRect(0, 0, 256, 256);
  const blotches = ['#263022', '#5c6649', '#4a3f30', '#1f261c'];
  for (let i = 0; i < 48; i++) {
    cmctx.fillStyle = blotches[i % blotches.length];
    cmctx.beginPath();
    cmctx.ellipse(
      Math.random() * 256,
      Math.random() * 256,
      14 + Math.random() * 26,
      8 + Math.random() * 18,
      Math.random() * Math.PI,
      0,
      Math.PI * 2,
    );
    cmctx.fill();
  }
  const camo = finalizeTexture(camoCanvas, 1, 1, maxAnisotropy);

  const all = [asphalt, concrete, sand, snow, grass, wood, corrugated, brick, camo];

  return {
    asphalt,
    concrete,
    sand,
    snow,
    grass,
    wood,
    corrugated,
    brick,
    camo,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
