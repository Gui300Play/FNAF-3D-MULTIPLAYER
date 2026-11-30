import * as THREE from 'three';

export interface ProceduralTextureSet {
  checkeredFloor: THREE.CanvasTexture;
  fnafWall: THREE.CanvasTexture;
  kitchenTile: THREE.CanvasTexture;
  ceilingTile: THREE.CanvasTexture;
  stageWood: THREE.CanvasTexture;
  pirateCurtain: THREE.CanvasTexture;
  blastDoorSteel: THREE.CanvasTexture;
  plushTexture: THREE.CanvasTexture;
  endoMetal: THREE.CanvasTexture;
  celebratePoster: THREE.CanvasTexture;
  rulesPoster: THREE.CanvasTexture;
  itsMePoster: THREE.CanvasTexture;
  outOfOrderSign: THREE.CanvasTexture;
  chicaBib: THREE.CanvasTexture;
  tablecloth: THREE.CanvasTexture;
  dispose: () => void;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.minFilter = THREE.LinearMipmapNearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function addGrimeNoise(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  intensity = 18
): void {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * intensity;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const aniso = Math.min(2, renderer.capabilities.getMaxAnisotropy());
  const allTextures: THREE.CanvasTexture[] = [];

  const track = (t: THREE.CanvasTexture) => {
    allTextures.push(t);
    return t;
  };

  // 1. Classic Black & White Checkered Pizzeria Floor
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d')!;
  const tileSize = 128;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const isWhite = (x + y) % 2 === 0;
      fCtx.fillStyle = isWhite ? '#c9c4b8' : '#1b1b20';
      fCtx.fillRect(x * tileSize, y * tileSize, tileSize, tileSize);
      // Grout lines
      fCtx.strokeStyle = '#0d0d10';
      fCtx.lineWidth = 3;
      fCtx.strokeRect(x * tileSize, y * tileSize, tileSize, tileSize);
    }
  }
  // Subtle scuffs & grime blotches
  for (let i = 0; i < 18; i++) {
    fCtx.fillStyle = `rgba(30, 22, 16, ${0.05 + Math.random() * 0.08})`;
    fCtx.beginPath();
    fCtx.arc(Math.random() * 512, Math.random() * 512, 12 + Math.random() * 34, 0, Math.PI * 2);
    fCtx.fill();
  }
  addGrimeNoise(fCtx, 512, 512, 16);
  const checkeredFloor = track(finalizeTexture(floorCanvas, aniso, 10, 10));

  // 2. Classic FNAF 1 Wall (dark concrete upper, iconic red/white/black checkered band, dark brick lower)
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 512;
  wallCanvas.height = 512;
  const wCtx = wallCanvas.getContext('2d')!;
  // Upper dark plaster
  wCtx.fillStyle = '#2d2d34';
  wCtx.fillRect(0, 0, 512, 230);
  // Subtle vertical grime streaks
  for (let i = 0; i < 30; i++) {
    const gx = Math.random() * 512;
    wCtx.fillStyle = 'rgba(10, 10, 14, 0.14)';
    wCtx.fillRect(gx, 0, 4 + Math.random() * 14, 230);
  }
  // Red trim border top
  wCtx.fillStyle = '#8b1e24';
  wCtx.fillRect(0, 226, 512, 14);
  // Checkered middle stripe (2 rows of black & white squares)
  const sq = 32;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 16; c++) {
      wCtx.fillStyle = (r + c) % 2 === 0 ? '#d8d5cc' : '#141418';
      wCtx.fillRect(c * sq, 240 + r * sq, sq, sq);
    }
  }
  // Red trim border bottom
  wCtx.fillStyle = '#8b1e24';
  wCtx.fillRect(0, 304, 512, 14);
  // Lower gray-brown brick dado
  wCtx.fillStyle = '#1e1d22';
  wCtx.fillRect(0, 318, 512, 194);
  const brickH = 24;
  const brickW = 64;
  for (let row = 0; row < 9; row++) {
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < 9; col++) {
      const shade = 34 + Math.floor(Math.random() * 16);
      wCtx.fillStyle = `rgb(${shade}, ${shade - 2}, ${shade + 2})`;
      wCtx.fillRect(col * brickW + offset + 2, 320 + row * brickH + 2, brickW - 4, brickH - 4);
    }
  }
  addGrimeNoise(wCtx, 512, 512, 18);
  const fnafWall = track(finalizeTexture(wallCanvas, aniso, 1, 1));

  // 3. Kitchen / Restroom Tile
  const kCanvas = document.createElement('canvas');
  kCanvas.width = 256;
  kCanvas.height = 256;
  const kCtx = kCanvas.getContext('2d')!;
  kCtx.fillStyle = '#3a3c40';
  kCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const v = 54 + Math.floor(Math.random() * 14);
      kCtx.fillStyle = `rgb(${v},${v + 2},${v + 1})`;
      kCtx.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
    }
  }
  addGrimeNoise(kCtx, 256, 256, 14);
  const kitchenTile = track(finalizeTexture(kCanvas, aniso, 4, 4));

  // 4. Ceiling Acoustic Tiles
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 256;
  cCanvas.height = 256;
  const cCtx = cCanvas.getContext('2d')!;
  cCtx.fillStyle = '#18181c';
  cCtx.fillRect(0, 0, 256, 256);
  cCtx.strokeStyle = '#0d0d10';
  cCtx.lineWidth = 4;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      cCtx.strokeRect(x * 64, y * 64, 64, 64);
    }
  }
  addGrimeNoise(cCtx, 256, 256, 12);
  const ceilingTile = track(finalizeTexture(cCanvas, aniso, 14, 14));

  // 5. Show Stage Wooden Planks
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wdCtx = woodCanvas.getContext('2d')!;
  wdCtx.fillStyle = '#4a2e1b';
  wdCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) {
    wdCtx.fillStyle = i % 2 === 0 ? '#55341f' : '#402616';
    wdCtx.fillRect(0, i * 32, 256, 30);
    wdCtx.fillStyle = '#1e1008';
    wdCtx.fillRect(0, i * 32 + 30, 256, 2);
  }
  addGrimeNoise(wdCtx, 256, 256, 14);
  const stageWood = track(finalizeTexture(woodCanvas, aniso, 3, 2));

  // 6. Purple Starry Curtain (Show Stage & Pirate Cove)
  const curtCanvas = document.createElement('canvas');
  curtCanvas.width = 512;
  curtCanvas.height = 512;
  const cuCtx = curtCanvas.getContext('2d')!;
  // Vertical fabric folds
  for (let x = 0; x < 512; x += 2) {
    const wave = Math.sin((x / 512) * Math.PI * 12) * 0.5 + 0.5;
    const r = Math.floor(54 + wave * 34);
    const g = Math.floor(18 + wave * 16);
    const b = Math.floor(82 + wave * 42);
    cuCtx.fillStyle = `rgb(${r},${g},${b})`;
    cuCtx.fillRect(x, 0, 2, 512);
  }
  // Golden stars printed on curtain
  cuCtx.fillStyle = '#d9b44a';
  const drawStar = (cx: number, cy: number, r: number) => {
    cuCtx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const ang = (i * Math.PI) / 5 - Math.PI / 2;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) cuCtx.moveTo(px, py);
      else cuCtx.lineTo(px, py);
    }
    cuCtx.closePath();
    cuCtx.fill();
  };
  for (let i = 0; i < 42; i++) {
    drawStar(20 + Math.random() * 472, 20 + Math.random() * 472, 6 + Math.random() * 9);
  }
  addGrimeNoise(cuCtx, 512, 512, 12);
  const pirateCurtain = track(finalizeTexture(curtCanvas, aniso, 1, 1));

  // 7. Heavy Steel Blast Door
  const doorCanvas = document.createElement('canvas');
  doorCanvas.width = 256;
  doorCanvas.height = 512;
  const dCtx = doorCanvas.getContext('2d')!;
  dCtx.fillStyle = '#474c54';
  dCtx.fillRect(0, 0, 256, 512);
  // Horizontal reinforcement ribs
  for (let y = 0; y < 512; y += 48) {
    dCtx.fillStyle = '#5c626d';
    dCtx.fillRect(8, y + 6, 240, 12);
    dCtx.fillStyle = '#2d3138';
    dCtx.fillRect(8, y + 18, 240, 6);
  }
  // Hazard yellow-black stripe at bottom
  dCtx.save();
  dCtx.beginPath();
  dCtx.rect(0, 444, 256, 68);
  dCtx.clip();
  dCtx.fillStyle = '#c4961a';
  dCtx.fillRect(0, 444, 256, 68);
  dCtx.fillStyle = '#18181b';
  for (let x = -64; x < 320; x += 40) {
    dCtx.beginPath();
    dCtx.moveTo(x, 444);
    dCtx.lineTo(x + 20, 444);
    dCtx.lineTo(x - 10, 512);
    dCtx.lineTo(x - 30, 512);
    dCtx.closePath();
    dCtx.fill();
  }
  dCtx.restore();
  // Rivets
  dCtx.fillStyle = '#25282e';
  for (let y = 24; y < 440; y += 48) {
    dCtx.beginPath();
    dCtx.arc(16, y, 4, 0, Math.PI * 2);
    dCtx.arc(240, y, 4, 0, Math.PI * 2);
    dCtx.fill();
  }
  addGrimeNoise(dCtx, 256, 512, 16);
  const blastDoorSteel = track(finalizeTexture(doorCanvas, aniso, 1, 1));

  // 8. Decaying Matted Animatronic Plush Texture (filthy blotches, frayed fibers, dark oil/grime seams)
  const plushCanvas = document.createElement('canvas');
  plushCanvas.width = 256;
  plushCanvas.height = 256;
  const pCtx = plushCanvas.getContext('2d')!;
  pCtx.fillStyle = '#b4aea6';
  pCtx.fillRect(0, 0, 256, 256);
  // Uneven moldy / oily discoloration patches
  for (let i = 0; i < 42; i++) {
    const cx = Math.random() * 256;
    const cy = Math.random() * 256;
    const rad = 14 + Math.random() * 34;
    const g = pCtx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    const dark = Math.random() < 0.72;
    g.addColorStop(0, dark ? 'rgba(32,24,20,0.44)' : 'rgba(220,210,192,0.22)');
    g.addColorStop(1, 'rgba(32,24,20,0)');
    pCtx.fillStyle = g;
    pCtx.beginPath();
    pCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    pCtx.fill();
  }
  // Coarse matted fur strands
  for (let i = 0; i < 5200; i++) {
    const shade = 118 + Math.floor(Math.random() * 98);
    pCtx.fillStyle = `rgb(${shade},${Math.max(0, shade - 5)},${Math.max(0, shade - 10)})`;
    pCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 5);
  }
  // Subtle dark cracks / torn seam lines
  pCtx.strokeStyle = 'rgba(18,14,12,0.55)';
  pCtx.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    const sx = Math.random() * 256;
    const sy = Math.random() * 256;
    pCtx.beginPath();
    pCtx.moveTo(sx, sy);
    pCtx.lineTo(sx + (Math.random() - 0.5) * 38, sy + (Math.random() - 0.5) * 38);
    pCtx.stroke();
  }
  const plushTexture = track(finalizeTexture(plushCanvas, aniso, 2, 2));

  // 9. Rusted Oil-Stained Endoskeleton Metal
  const endoCanvas = document.createElement('canvas');
  endoCanvas.width = 256;
  endoCanvas.height = 256;
  const eCtx = endoCanvas.getContext('2d')!;
  eCtx.fillStyle = '#4a4d54';
  eCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = 54 + Math.floor(Math.random() * 44);
    eCtx.fillStyle = `rgb(${v},${v},${v + 4})`;
    eCtx.fillRect(0, y, 256, 1);
  }
  // Rust & grease streaks
  for (let i = 0; i < 28; i++) {
    eCtx.fillStyle = i % 2 === 0 ? 'rgba(84,32,16,0.34)' : 'rgba(14,14,18,0.42)';
    eCtx.fillRect(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 22, 16 + Math.random() * 44);
  }
  const endoMetal = track(finalizeTexture(endoCanvas, aniso, 2, 2));

  // 10. "CELEBRATE!" Poster (Office)
  const celCanvas = document.createElement('canvas');
  celCanvas.width = 512;
  celCanvas.height = 384;
  const clCtx = celCanvas.getContext('2d')!;
  clCtx.fillStyle = '#1b102c';
  clCtx.fillRect(0, 0, 512, 384);
  // Starburst behind gang
  const grad = clCtx.createRadialGradient(256, 210, 20, 256, 210, 240);
  grad.addColorStop(0, '#5a3a99');
  grad.addColorStop(1, '#120a1f');
  clCtx.fillStyle = grad;
  clCtx.fillRect(10, 10, 492, 364);
  // Bonnie silhouette left
  clCtx.fillStyle = '#4c4698';
  clCtx.beginPath();
  clCtx.arc(125, 225, 48, 0, Math.PI * 2);
  clCtx.fill();
  clCtx.fillRect(96, 125, 22, 65);
  clCtx.fillRect(132, 125, 22, 65);
  // Chica silhouette right
  clCtx.fillStyle = '#d4a62a';
  clCtx.beginPath();
  clCtx.arc(388, 225, 48, 0, Math.PI * 2);
  clCtx.fill();
  clCtx.fillStyle = '#e06c1f';
  clCtx.beginPath();
  clCtx.moveTo(368, 232);
  clCtx.lineTo(408, 232);
  clCtx.lineTo(388, 258);
  clCtx.fill();
  // Freddy center
  clCtx.fillStyle = '#754624';
  clCtx.beginPath();
  clCtx.arc(256, 225, 62, 0, Math.PI * 2);
  clCtx.fill();
  clCtx.beginPath();
  clCtx.arc(204, 174, 22, 0, Math.PI * 2);
  clCtx.arc(308, 174, 22, 0, Math.PI * 2);
  clCtx.fill();
  // Freddy top hat
  clCtx.fillStyle = '#121216';
  clCtx.fillRect(226, 126, 60, 40);
  clCtx.fillRect(212, 162, 88, 10);
  // Freddy snout & honkable nose
  clCtx.fillStyle = '#9c683d';
  clCtx.beginPath();
  clCtx.ellipse(256, 240, 34, 22, 0, 0, Math.PI * 2);
  clCtx.fill();
  clCtx.fillStyle = '#111114';
  clCtx.beginPath();
  clCtx.ellipse(256, 228, 14, 10, 0, 0, Math.PI * 2);
  clCtx.fill();
  // Eyes
  clCtx.fillStyle = '#ffffff';
  clCtx.beginPath();
  clCtx.arc(234, 206, 9, 0, Math.PI * 2);
  clCtx.arc(278, 206, 9, 0, Math.PI * 2);
  clCtx.fill();
  clCtx.fillStyle = '#2563eb';
  clCtx.beginPath();
  clCtx.arc(234, 206, 4.5, 0, Math.PI * 2);
  clCtx.arc(278, 206, 4.5, 0, Math.PI * 2);
  clCtx.fill();
  // Text "CELEBRATE!"
  clCtx.font = 'bold 62px Oswald, sans-serif';
  clCtx.textAlign = 'center';
  clCtx.fillStyle = '#f5c542';
  clCtx.strokeStyle = '#7c181d';
  clCtx.lineWidth = 6;
  clCtx.strokeText('CELEBRATE!', 256, 86);
  clCtx.fillText('CELEBRATE!', 256, 86);
  clCtx.font = 'bold 20px sans-serif';
  clCtx.fillStyle = '#e5e5e7';
  clCtx.fillText("FREDDY FAZBEAR'S PIZZA", 256, 355);
  addGrimeNoise(clCtx, 512, 384, 14);
  const celebratePoster = track(finalizeTexture(celCanvas, aniso, 1, 1));

  // 11. "RULES FOR SAFETY" Poster
  const ruleCanvas = document.createElement('canvas');
  ruleCanvas.width = 384;
  ruleCanvas.height = 512;
  const rCtx = ruleCanvas.getContext('2d')!;
  rCtx.fillStyle = '#d6cfb8';
  rCtx.fillRect(0, 0, 384, 512);
  rCtx.strokeStyle = '#7c181d';
  rCtx.lineWidth = 10;
  rCtx.strokeRect(14, 14, 356, 484);
  rCtx.fillStyle = '#7c181d';
  rCtx.font = 'bold 34px Oswald, sans-serif';
  rCtx.textAlign = 'center';
  rCtx.fillText('RULES FOR SAFETY', 192, 68);
  rCtx.fillStyle = '#1b1b20';
  rCtx.font = 'bold 20px monospace';
  rCtx.textAlign = 'left';
  const rules = [
    '1. Do not run.',
    '2. Do not yell.',
    '3. Do not scream.',
    '4. Stay close to mom.',
    '5. Do not touch Freddy.',
    '6. Do not hit.',
    '7. Leave before dark.',
  ];
  rules.forEach((line, idx) => {
    rCtx.fillText(line, 36, 132 + idx * 46);
  });
  addGrimeNoise(rCtx, 384, 512, 20);
  const rulesPoster = track(finalizeTexture(ruleCanvas, aniso, 1, 1));

  // 12. Eerie "IT'S ME" Hallucination Wall Sign
  const itsMeCanvas = document.createElement('canvas');
  itsMeCanvas.width = 512;
  itsMeCanvas.height = 256;
  const imCtx = itsMeCanvas.getContext('2d')!;
  imCtx.fillStyle = '#121216';
  imCtx.fillRect(0, 0, 512, 256);
  imCtx.fillStyle = '#dcd9cf';
  imCtx.font = 'bold 96px monospace';
  imCtx.textAlign = 'center';
  imCtx.fillText("IT'S ME", 256, 155);
  addGrimeNoise(imCtx, 512, 256, 36);
  const itsMePoster = track(finalizeTexture(itsMeCanvas, aniso, 1, 1));

  // 13. Pirate Cove "SORRY! OUT OF ORDER" Sign
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 384;
  signCanvas.height = 256;
  const sCtx = signCanvas.getContext('2d')!;
  sCtx.fillStyle = '#dfd8c2';
  sCtx.fillRect(0, 0, 384, 256);
  sCtx.strokeStyle = '#3b2414';
  sCtx.lineWidth = 14;
  sCtx.strokeRect(7, 7, 370, 242);
  sCtx.fillStyle = '#16161a';
  sCtx.textAlign = 'center';
  sCtx.font = 'bold 54px Oswald, sans-serif';
  sCtx.fillText('SORRY!', 192, 96);
  sCtx.font = 'bold 46px Oswald, sans-serif';
  sCtx.fillStyle = '#7c181d';
  sCtx.fillText('OUT OF ORDER', 192, 178);
  addGrimeNoise(sCtx, 384, 256, 22);
  const outOfOrderSign = track(finalizeTexture(signCanvas, aniso, 1, 1));

  // 14. Chica's Stained, Grimy "LET'S EAT!!!" Bib
  const bibCanvas = document.createElement('canvas');
  bibCanvas.width = 256;
  bibCanvas.height = 256;
  const bCtx = bibCanvas.getContext('2d')!;
  bCtx.fillStyle = '#c8bfa8';
  bCtx.fillRect(0, 0, 256, 256);
  // Confetti dots (faded & worn)
  const confetti = ['#9f1239', '#1e40af', '#166534', '#6b21a8'];
  for (let i = 0; i < 40; i++) {
    bCtx.fillStyle = confetti[i % confetti.length];
    bCtx.fillRect(Math.random() * 256, Math.random() * 256, 8, 8);
  }
  bCtx.textAlign = 'center';
  bCtx.font = 'bold 52px Oswald, sans-serif';
  bCtx.fillStyle = '#d49a00';
  bCtx.strokeStyle = '#4c1d95';
  bCtx.lineWidth = 5;
  bCtx.strokeText("LET'S", 128, 110);
  bCtx.fillText("LET'S", 128, 110);
  bCtx.strokeText('EAT!!!', 128, 172);
  bCtx.fillText('EAT!!!', 128, 172);
  // Dried grease, dark grime & unsettling crimson-brown smudges along bib edges
  for (let i = 0; i < 22; i++) {
    const sx = Math.random() * 256;
    const sy = Math.random() * 256;
    const r = 10 + Math.random() * 28;
    const grad = bCtx.createRadialGradient(sx, sy, 2, sx, sy, r);
    grad.addColorStop(0, i % 3 === 0 ? 'rgba(72,14,14,0.45)' : 'rgba(38,28,18,0.38)');
    grad.addColorStop(1, 'rgba(38,28,18,0)');
    bCtx.fillStyle = grad;
    bCtx.beginPath();
    bCtx.arc(sx, sy, r, 0, Math.PI * 2);
    bCtx.fill();
  }
  addGrimeNoise(bCtx, 256, 256, 26);
  const chicaBib = track(finalizeTexture(bibCanvas, aniso, 1, 1));

  // 15. Dining Tablecloth (White with classic FNAF colored star confetti & checkered edge)
  const tcCanvas = document.createElement('canvas');
  tcCanvas.width = 256;
  tcCanvas.height = 256;
  const tcCtx = tcCanvas.getContext('2d')!;
  tcCtx.fillStyle = '#d4d0c5';
  tcCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16; i++) {
    tcCtx.fillStyle = i % 2 === 0 ? '#18181c' : '#d4d0c5';
    tcCtx.fillRect(i * 16, 0, 16, 18);
    tcCtx.fillRect(i * 16, 238, 16, 18);
  }
  for (let i = 0; i < 24; i++) {
    tcCtx.fillStyle = ['#b91c1c', '#1d4ed8', '#a16207'][i % 3];
    tcCtx.beginPath();
    tcCtx.arc(20 + Math.random() * 216, 30 + Math.random() * 196, 5, 0, Math.PI * 2);
    tcCtx.fill();
  }
  addGrimeNoise(tcCtx, 256, 256, 14);
  const tablecloth = track(finalizeTexture(tcCanvas, aniso, 1, 1));

  return {
    checkeredFloor,
    fnafWall,
    kitchenTile,
    ceilingTile,
    stageWood,
    pirateCurtain,
    blastDoorSteel,
    plushTexture,
    endoMetal,
    celebratePoster,
    rulesPoster,
    itsMePoster,
    outOfOrderSign,
    chicaBib,
    tablecloth,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
