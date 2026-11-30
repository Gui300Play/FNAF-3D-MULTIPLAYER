import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ProceduralTextureSet } from './textures';
import {
  AABB,
  WALL_HEIGHT,
  WALL_SEGMENTS,
  WALL_THICKNESS,
  SECURITY_CAMERAS,
} from './mapData';
import { BatteryItemState } from './types';

export interface InteractiveObjectMeta {
  type:
    | 'west_door_btn'
    | 'east_door_btn'
    | 'west_light_btn'
    | 'east_light_btn'
    | 'monitor'
    | 'honk'
    | 'battery';
  label: string;
  id?: string;
}

export interface BuiltMap {
  root: THREE.Group;
  staticColliders: AABB[];
  interactables: THREE.Object3D[];
  westDoorMesh: THREE.Mesh;
  eastDoorMesh: THREE.Mesh;
  westHallLight: THREE.PointLight;
  eastHallLight: THREE.PointLight;
  officeMainLight: THREE.PointLight;
  ambientLights: THREE.Light[];
  flickerLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }>;
  fanBlades: THREE.Group;
  buttonIndicators: {
    westDoor: THREE.MeshBasicMaterial;
    eastDoor: THREE.MeshBasicMaterial;
    westLight: THREE.MeshBasicMaterial;
    eastLight: THREE.MeshBasicMaterial;
  };
  batteryMeshes: Map<string, THREE.Group>;
  triggerDoorBang: (side: 'west' | 'east') => void;
  updateBatteries: (items: BatteryItemState[], elapsed: number) => void;
  updateOfficeVisuals: (
    westClosed: boolean,
    eastClosed: boolean,
    westLightOn: boolean,
    eastLightOn: boolean,
    powerOut: boolean,
    lightsOut: boolean,
    dt: number,
    elapsed: number
  ) => void;
}

// Helper to batch static geometries by material -> cuts draw calls from ~140 down to ~18!
class GeometryBatcher {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  public add(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rotY = 0): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (rotY !== 0) g.rotateY(rotY);
    g.translate(x, y, z);
    let list = this.buckets.get(mat);
    if (!list) {
      list = [];
      this.buckets.set(mat, list);
    }
    list.push(g);
    geo.dispose();
  }

  public flushInto(parent: THREE.Object3D): void {
    this.buckets.forEach((geos, mat) => {
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (merged) {
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, mat);
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        mesh.frustumCulled = false;
        parent.add(mesh);
      }
    });
    this.buckets.clear();
  }
}

export function buildPizzeriaMap(
  textures: ProceduralTextureSet,
  _isSoftwareGl: boolean
): BuiltMap {
  const root = new THREE.Group();
  const staticColliders: AABB[] = [];
  const interactables: THREE.Object3D[] = [];
  const ambientLights: THREE.Light[] = [];
  const flickerLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];
  const batcher = new GeometryBatcher();

  // Ultra-fast MeshLambertMaterial for static architecture (3x cheaper fragment shader than PBR!)
  const floorMat = new THREE.MeshLambertMaterial({ map: textures.checkeredFloor });
  const kitchenFloorMat = new THREE.MeshLambertMaterial({ map: textures.kitchenTile });
  const ceilingMat = new THREE.MeshLambertMaterial({ map: textures.ceilingTile });
  const wallMatBase = new THREE.MeshLambertMaterial({ map: textures.fnafWall });
  const kitchenWallMat = new THREE.MeshLambertMaterial({
    map: textures.kitchenTile,
    color: 0x9aa0a6,
  });
  const darkWallMat = new THREE.MeshLambertMaterial({ color: 0x222228 });
  const woodMat = new THREE.MeshLambertMaterial({ map: textures.stageWood });
  const metalMat = new THREE.MeshLambertMaterial({ map: textures.endoMetal });
  const darkMetalMat = new THREE.MeshLambertMaterial({ color: 0x1d1f24 });
  const curtainMat = new THREE.MeshLambertMaterial({
    map: textures.pirateCurtain,
    side: THREE.DoubleSide,
  });
  const tableClothMat = new THREE.MeshLambertMaterial({ map: textures.tablecloth });
  const chairMat = new THREE.MeshLambertMaterial({ color: 0x3b2c26 });
  const stallMat = new THREE.MeshLambertMaterial({ color: 0x3f434a });
  const crtBodyMat = new THREE.MeshLambertMaterial({ color: 0x2a2c32 });

  const makeTiledWallMat = (repeatX: number) => {
    const tex = textures.fnafWall.clone();
    tex.needsUpdate = true;
    tex.repeat.set(repeatX, 1);
    return new THREE.MeshLambertMaterial({ map: tex });
  };
  const wallMatMed = makeTiledWallMat(2);
  const wallMatLong = makeTiledWallMat(4);

  // 1. Floor & Ceiling
  const mainFloor = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), floorMat);
  mainFloor.rotation.x = -Math.PI / 2;
  mainFloor.position.set(0, 0, -6);
  mainFloor.matrixAutoUpdate = false;
  mainFloor.updateMatrix();
  root.add(mainFloor);

  const eastRoomsFloor = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 17.2), kitchenFloorMat);
  eastRoomsFloor.rotation.x = -Math.PI / 2;
  eastRoomsFloor.position.set(16, 0.02, -11.5);
  eastRoomsFloor.matrixAutoUpdate = false;
  eastRoomsFloor.updateMatrix();
  root.add(eastRoomsFloor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, WALL_HEIGHT, -6);
  ceiling.matrixAutoUpdate = false;
  ceiling.updateMatrix();
  root.add(ceiling);

  // Lightweight unlit transparent glass for office windows (zero shader overhead)
  const glassMat = new THREE.MeshBasicMaterial({
    color: 0x8fb8cc,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });

  const addBoxWall = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    matType: 'fnaf' | 'kitchen' | 'dark' = 'fnaf'
  ) => {
    let mat: THREE.Material = wallMatBase;
    if (matType === 'kitchen') mat = kitchenWallMat;
    else if (matType === 'dark') mat = darkWallMat;
    else {
      const length = Math.max(w, d);
      if (length > 9.5) mat = wallMatLong;
      else if (length > 4.4) mat = wallMatMed;
    }
    batcher.add(new THREE.BoxGeometry(w, h, d), mat, cx, cy, cz);
  };

  for (const seg of WALL_SEGMENTS) {
    const h = seg.height ?? WALL_HEIGHT;
    const t = seg.thickness ?? WALL_THICKNESS;
    const dx = seg.x2 - seg.x1;
    const dz = seg.z2 - seg.z1;
    const isHorizontal = Math.abs(dx) >= Math.abs(dz);
    const length = Math.hypot(dx, dz);

    staticColliders.push({
      minX: Math.min(seg.x1, seg.x2) - (isHorizontal ? 0 : t / 2),
      maxX: Math.max(seg.x1, seg.x2) + (isHorizontal ? 0 : t / 2),
      minZ: Math.min(seg.z1, seg.z2) - (isHorizontal ? t / 2 : 0),
      maxZ: Math.max(seg.z1, seg.z2) + (isHorizontal ? t / 2 : 0),
    });

    if (!seg.hasWindow) {
      const cx = (seg.x1 + seg.x2) / 2;
      const cz = (seg.z1 + seg.z2) / 2;
      const w = isHorizontal ? length + t * 0.5 : t;
      const d = isHorizontal ? t : length + t * 0.5;
      addBoxWall(cx, h / 2, cz, w, h, d, seg.material ?? 'fnaf');
    } else {
      const win = seg.hasWindow;
      const dirZ = Math.sign(dz) || 1;
      const zStart = seg.z1;
      const winZ1 = zStart + dirZ * win.offsetStart;
      const winZ2 = zStart + dirZ * win.offsetEnd;
      const winLen = Math.abs(winZ2 - winZ1);
      const winMidZ = (winZ1 + winZ2) / 2;

      if (win.offsetStart > 0.05) {
        addBoxWall(seg.x1, h / 2, zStart + dirZ * (win.offsetStart / 2), t, h, win.offsetStart, 'fnaf');
      }
      const rem = length - win.offsetEnd;
      if (rem > 0.05) {
        addBoxWall(seg.x1, h / 2, winZ2 + dirZ * (rem / 2), t, h, rem, 'fnaf');
      }
      addBoxWall(seg.x1, win.bottomY / 2, winMidZ, t, win.bottomY, winLen, 'fnaf');
      const topH = h - win.topY;
      addBoxWall(seg.x1, win.topY + topH / 2, winMidZ, t, topH, winLen, 'fnaf');

      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, win.topY - win.bottomY, winLen),
        glassMat
      );
      glass.position.set(seg.x1, (win.bottomY + win.topY) / 2, winMidZ);
      glass.renderOrder = 3;
      root.add(glass);

      batcher.add(
        new THREE.BoxGeometry(t + 0.08, 0.08, winLen + 0.08),
        darkMetalMat,
        seg.x1,
        win.bottomY,
        winMidZ
      );
    }
  }

  // Door frames
  const addDoorFrame = (xPos: number) => {
    addBoxWall(xPos, 3.575, 9.4, WALL_THICKNESS, 1.25, 2.05, 'fnaf');
    batcher.add(new THREE.BoxGeometry(0.42, 2.95, 0.14), darkMetalMat, xPos, 1.475, 8.42);
    batcher.add(new THREE.BoxGeometry(0.42, 2.95, 0.14), darkMetalMat, xPos, 1.475, 10.38);
  };
  addDoorFrame(-4.5);
  addDoorFrame(4.5);

  // 3. Heavy Steel Animated Blast Doors
  const doorMat = new THREE.MeshLambertMaterial({ map: textures.blastDoorSteel });
  const westDoorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.9, 1.94), doorMat);
  westDoorMesh.position.set(-4.5, 4.35, 9.4);
  root.add(westDoorMesh);

  const eastDoorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.9, 1.94), doorMat);
  eastDoorMesh.position.set(4.5, 4.35, 9.4);
  root.add(eastDoorMesh);

  // 4. Interactive Office Door & Light Button Panels (bright unlit buttons for instant readability)
  const makeButtonPanel = (
    side: 'west' | 'east',
    xPos: number,
    zPos: number,
    facingX: number
  ) => {
    batcher.add(new THREE.BoxGeometry(0.12, 0.74, 0.36), darkMetalMat, xPos, 1.45, zPos);

    const doorBtnMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
    const doorBtn = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.26), doorBtnMat);
    doorBtn.position.set(xPos + facingX * 0.085, 1.62, zPos);
    doorBtn.userData.interactive = {
      type: side === 'west' ? 'west_door_btn' : 'east_door_btn',
      label: side === 'west' ? 'Porta Oeste [E]' : 'Porta Leste [E]',
    } as InteractiveObjectMeta;
    root.add(doorBtn);
    interactables.push(doorBtn);

    const lightBtnMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd });
    const lightBtn = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.26), lightBtnMat);
    lightBtn.position.set(xPos + facingX * 0.085, 1.28, zPos);
    lightBtn.userData.interactive = {
      type: side === 'west' ? 'west_light_btn' : 'east_light_btn',
      label: side === 'west' ? 'Luz Corredor Oeste [E]' : 'Luz Corredor Leste [E]',
    } as InteractiveObjectMeta;
    root.add(lightBtn);
    interactables.push(lightBtn);

    return { doorBtnMat, lightBtnMat };
  };

  const westPanel = makeButtonPanel('west', -4.28, 10.62, 1);
  const eastPanel = makeButtonPanel('east', 4.28, 10.62, -1);

  // 5. Security Office Desk, CRT Monitors, Oscillating Fan & Posters
  batcher.add(new THREE.BoxGeometry(3.2, 0.1, 1.15), darkMetalMat, 0, 0.88, 8.35);
  batcher.add(new THREE.BoxGeometry(0.16, 0.88, 1.0), darkMetalMat, -1.45, 0.44, 8.35);
  batcher.add(new THREE.BoxGeometry(0.16, 0.88, 1.0), darkMetalMat, 1.45, 0.44, 8.35);
  batcher.add(new THREE.BoxGeometry(2.8, 0.65, 0.08), darkMetalMat, 0, 0.45, 7.93);
  staticColliders.push({ minX: -1.65, maxX: 1.65, minZ: 7.72, maxZ: 9.0, maxY: 0.93, kind: 'table' });

  const crtScreenMat = new THREE.MeshBasicMaterial({ color: 0x1e5c70 });
  const buildCRT = (x: number, y: number, z: number, rotY: number) => {
    batcher.add(new THREE.BoxGeometry(0.54, 0.44, 0.46), crtBodyMat, x, y, z, rotY);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.32), crtScreenMat);
    scr.position.set(x + Math.sin(rotY) * 0.235, y + 0.02, z + Math.cos(rotY) * 0.235);
    scr.rotation.y = rotY;
    scr.userData.interactive = {
      type: 'monitor',
      label: 'Monitor de Câmeras [E / Tab]',
    } as InteractiveObjectMeta;
    root.add(scr);
    interactables.push(scr);
  };
  buildCRT(-0.95, 1.15, 8.25, 0.22);
  buildCRT(-0.38, 1.15, 8.2, 0.05);
  buildCRT(-0.68, 1.59, 8.23, 0.12);

  // Oscillating Desk Fan
  batcher.add(new THREE.CylinderGeometry(0.13, 0.16, 0.05, 10), darkMetalMat, 0.35, 0.93, 8.4);
  batcher.add(new THREE.CylinderGeometry(0.025, 0.03, 0.24, 6), darkMetalMat, 0.35, 1.07, 8.4);
  batcher.add(new THREE.TorusGeometry(0.2, 0.015, 6, 14), metalMat, 0.35, 1.27, 8.43);

  const fanBlades = new THREE.Group();
  fanBlades.position.set(0.35, 1.27, 8.43);
  const bladeGeo = new THREE.BoxGeometry(0.05, 0.34, 0.01);
  const b1 = new THREE.Mesh(bladeGeo, darkMetalMat);
  const b2 = new THREE.Mesh(bladeGeo, darkMetalMat);
  b2.rotation.z = Math.PI / 2;
  fanBlades.add(b1, b2);
  root.add(fanBlades);

  // Soda cup
  const cupMat = new THREE.MeshLambertMaterial({ color: 0xb91c1c });
  batcher.add(new THREE.CylinderGeometry(0.06, 0.045, 0.18, 8), cupMat, 1.05, 1.02, 8.55);

  // Posters
  const celebrateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 1.55),
    new THREE.MeshLambertMaterial({ map: textures.celebratePoster })
  );
  celebrateMesh.position.set(0, 2.38, 7.69);
  celebrateMesh.userData.interactive = { type: 'honk', label: 'Pôster Freddy [E]' } as InteractiveObjectMeta;
  root.add(celebrateMesh);
  interactables.push(celebrateMesh);

  const rulesMat = new THREE.MeshLambertMaterial({ map: textures.rulesPoster });
  batcher.add(new THREE.PlaneGeometry(1.1, 1.45), rulesMat, -8.31, 2.1, 10.5, Math.PI / 2);
  batcher.add(new THREE.PlaneGeometry(1.1, 1.45), rulesMat, 8.31, 2.1, 6.0, -Math.PI / 2);

  const itsMeMat = new THREE.MeshLambertMaterial({ map: textures.itsMePoster });
  batcher.add(new THREE.PlaneGeometry(2.2, 1.05), itsMeMat, 8.31, 2.25, 11.4, -Math.PI / 2);

  // 6. Show Stage
  batcher.add(new THREE.BoxGeometry(9.6, 0.65, 4.4), woodMat, 0, 0.325, -23.6);
  staticColliders.push({ minX: -4.85, maxX: 4.85, minZ: -25.85, maxZ: -21.4, maxY: 0.65, kind: 'stage' });
  batcher.add(new THREE.BoxGeometry(1.5, WALL_HEIGHT, 0.35), curtainMat, -5.1, WALL_HEIGHT / 2, -21.3);
  batcher.add(new THREE.BoxGeometry(1.5, WALL_HEIGHT, 0.35), curtainMat, 5.1, WALL_HEIGHT / 2, -21.3);
  batcher.add(new THREE.BoxGeometry(11.6, 0.85, 0.4), curtainMat, 0, WALL_HEIGHT - 0.425, -21.3);

  // 7. Dining Area Tables (All batched into merged geometries!)
  const hatMats = [0xdc2626, 0x2563eb, 0xca8a04, 0x9333ea].map(
    (c) => new THREE.MeshLambertMaterial({ color: c })
  );
  const tablePositions: Array<[number, number]> = [
    [-4.2, -16.2],
    [4.2, -16.2],
    [-4.2, -11.0],
    [4.2, -11.0],
    [-4.2, -5.8],
    [4.2, -5.8],
  ];

  tablePositions.forEach(([tx, tz], idx) => {
    batcher.add(new THREE.BoxGeometry(3.4, 0.14, 1.55), tableClothMat, tx, 0.86, tz);
    batcher.add(new THREE.BoxGeometry(3.3, 0.36, 1.46), tableClothMat, tx, 0.64, tz);
    batcher.add(new THREE.BoxGeometry(2.6, 0.55, 0.7), darkMetalMat, tx, 0.275, tz);

    for (let h = 0; h < 3; h++) {
      batcher.add(
        new THREE.ConeGeometry(0.1, 0.25, 7),
        hatMats[(idx + h) % hatMats.length],
        tx - 1.0 + h * 1.0,
        1.05,
        tz + (h % 2 === 0 ? 1 : -1) * 0.25
      );
    }

    for (let s = -1; s <= 1; s += 2) {
      for (let side = -1; side <= 1; side += 2) {
        batcher.add(
          new THREE.CylinderGeometry(0.22, 0.22, 0.48, 7),
          chairMat,
          tx + s * 0.9,
          0.24,
          tz + side * 1.02
        );
      }
    }

    staticColliders.push({
      minX: tx - 1.75,
      maxX: tx + 1.75,
      minZ: tz - 0.92,
      maxZ: tz + 0.92,
      maxY: 0.93,
      kind: 'table',
    });
  });

  // 8. Pirate Cove
  batcher.add(new THREE.BoxGeometry(4.2, 0.45, 5.2), woodMat, -17.7, 0.225, -9.5);
  staticColliders.push({ minX: -19.8, maxX: -15.6, minZ: -12.1, maxZ: -6.9, maxY: 0.45, kind: 'stage' });
  batcher.add(new THREE.BoxGeometry(0.3, WALL_HEIGHT, 2.0), curtainMat, -15.5, WALL_HEIGHT / 2, -11.6);
  batcher.add(new THREE.BoxGeometry(0.3, WALL_HEIGHT, 2.0), curtainMat, -15.5, WALL_HEIGHT / 2, -7.4);
  batcher.add(new THREE.BoxGeometry(0.35, 0.9, 6.2), curtainMat, -15.5, WALL_HEIGHT - 0.45, -9.5);

  batcher.add(new THREE.CylinderGeometry(0.05, 0.07, 1.35, 6), woodMat, -14.2, 0.675, -11.4);
  const signMat = new THREE.MeshLambertMaterial({ map: textures.outOfOrderSign });
  batcher.add(new THREE.BoxGeometry(0.08, 0.8, 1.15), signMat, -14.2, 1.38, -11.4, 0.25);

  // 9. Backstage Workbench & Spare Heads
  batcher.add(new THREE.BoxGeometry(4.2, 0.9, 1.25), darkMetalMat, -17.4, 0.45, -18.8);
  staticColliders.push({ minX: -19.6, maxX: -15.2, minZ: -19.5, maxZ: -18.1 });
  [0x754624, 0x4b4799, 0xc89a20].forEach((col, i) => {
    const sm = new THREE.MeshLambertMaterial({ map: textures.plushTexture, color: col });
    batcher.add(new THREE.SphereGeometry(0.28, 8, 6), sm, -18.6 + i * 1.1, 1.18, -18.8);
  });

  // 10. Kitchen Counters & Stove
  batcher.add(new THREE.BoxGeometry(5.2, 0.95, 1.2), metalMat, 16.8, 0.475, -4.2);
  staticColliders.push({ minX: 14.1, maxX: 19.5, minZ: -4.9, maxZ: -3.5 });
  batcher.add(new THREE.BoxGeometry(1.4, 1.05, 3.8), darkMetalMat, 19.0, 0.525, -8.5);
  staticColliders.push({ minX: 18.2, maxX: 19.8, minZ: -10.5, maxZ: -6.5 });

  // 11. Restrooms Stalls
  for (let i = 0; i < 3; i++) {
    batcher.add(new THREE.BoxGeometry(2.2, 2.2, 0.1), stallMat, 18.7, 1.25, -18.6 + i * 2.1);
    staticColliders.push({
      minX: 17.5,
      maxX: 19.9,
      minZ: -18.75 + i * 2.1,
      maxZ: -18.45 + i * 2.1,
    });
  }

  // 12. Supply Closet Shelf & Bucket
  batcher.add(new THREE.BoxGeometry(1.1, 2.4, 3.4), darkMetalMat, -13.2, 1.2, 4.0);
  staticColliders.push({ minX: -13.85, maxX: -12.55, minZ: 2.2, maxZ: 5.8 });
  const bucketMat = new THREE.MeshLambertMaterial({ color: 0xca8a04 });
  batcher.add(new THREE.CylinderGeometry(0.24, 0.18, 0.36, 8), bucketMat, -10.5, 0.18, 2.2);

  // 13. Ceiling Security Camera Props
  const camLedMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
  SECURITY_CAMERAS.forEach((camDef) => {
    const yaw = Math.atan2(camDef.lookAt[0] - camDef.pos[0], camDef.lookAt[2] - camDef.pos[2]);
    batcher.add(
      new THREE.BoxGeometry(0.22, 0.16, 0.34),
      darkMetalMat,
      camDef.pos[0],
      camDef.pos[1] + 0.18,
      camDef.pos[2],
      yaw
    );
    batcher.add(
      new THREE.SphereGeometry(0.03, 5, 5),
      camLedMat,
      camDef.pos[0] + Math.sin(yaw) * 0.18,
      camDef.pos[1] + 0.22,
      camDef.pos[2] + Math.cos(yaw) * 0.18
    );
  });

  // 14. Balanced Atmospheric Lighting Rig (4 dynamic PointLights max for ultra-high FPS!)
  // Slightly brighter main pizzeria so players see clearly normally, while dark alleys/side rooms stay shadowy!
  const hemi = new THREE.HemisphereLight(0x36435e, 0x16110e, 0.44);
  root.add(hemi);
  ambientLights.push(hemi);

  const warmBulbMat = new THREE.MeshBasicMaterial({ color: 0xe8bc88 });
  const purpleBulbMat = new THREE.MeshBasicMaterial({ color: 0x8b6ad6 });
  const redBulbMat = new THREE.MeshBasicMaterial({ color: 0xc22222 });

  const addLampFixtureOnly = (x: number, z: number, mat: THREE.Material = warmBulbMat) => {
    batcher.add(new THREE.CylinderGeometry(0.26, 0.34, 0.11, 8), darkMetalMat, x, WALL_HEIGHT - 0.07, z);
    batcher.add(new THREE.SphereGeometry(0.1, 6, 6), mat, x, WALL_HEIGHT - 0.16, z);
  };

  const addCeilingLamp = (
    x: number,
    z: number,
    color: number,
    intensity: number,
    distance: number,
    flicker = false
  ) => {
    addLampFixtureOnly(x, z, warmBulbMat);
    const light = new THREE.PointLight(color, intensity, distance, 1.35);
    light.position.set(x, WALL_HEIGHT - 0.35, z);
    root.add(light);
    ambientLights.push(light);
    if (flicker) {
      flickerLights.push({ light, baseIntensity: intensity, phase: Math.random() * 10 });
    }
    return light;
  };

  // Warm pool over central Dining Area & Show Stage — leaves side alleys, Backstage, Supply & Kitchen shadowy!
  addCeilingLamp(0, -16.8, 0xf6cc99, 3.85, 25, true);
  addLampFixtureOnly(0, -22.5, warmBulbMat);
  addLampFixtureOnly(-15.2, -9.5, purpleBulbMat);
  addLampFixtureOnly(-6.5, 2.0, warmBulbMat);
  addLampFixtureOnly(6.5, 2.0, warmBulbMat);
  addLampFixtureOnly(15.5, -16.0, warmBulbMat);
  addLampFixtureOnly(-16.5, -16.8, warmBulbMat);
  addLampFixtureOnly(16.0, -7.5, redBulbMat);

  // Darkened corner floor shadow patches in the recessed dark alleys (0 extra draw calls via batcher!)
  const alleyShadowMat = new THREE.MeshBasicMaterial({
    color: 0x040407,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const addDarkAlleyShadow = (x: number, z: number, w: number, d: number) => {
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI / 2);
    batcher.add(geo, alleyShadowMat, x, 0.03, z);
  };
  addDarkAlleyShadow(-11.0, -5.2, 4.2, 4.4);
  addDarkAlleyShadow(11.0, -5.2, 4.2, 4.4);
  addDarkAlleyShadow(-11.4, 3.8, 4.6, 5.2); // Supply Closet dark pocket
  addDarkAlleyShadow(-16.6, -16.8, 6.2, 6.4); // Backstage dark pocket
  addDarkAlleyShadow(16.0, -7.6, 6.8, 7.2); // Kitchen dark pocket

  const officeMainLight = addCeilingLamp(0, 10.6, 0xf7dbb2, 4.0, 13.5, false);

  const westHallLight = new THREE.PointLight(0xdcebff, 0, 10.5, 1.3);
  westHallLight.position.set(-6.0, 2.9, 10.2);
  root.add(westHallLight);

  const eastHallLight = new THREE.PointLight(0xdcebff, 0, 10.5, 1.3);
  eastHallLight.position.set(6.0, 2.9, 10.2);
  root.add(eastHallLight);

  // Flush all batched static map meshes in one shot -> ultra-low draw calls!
  batcher.flushInto(root);

  // 15. Collectible Flashlight Battery Props
  const batteryMeshes = new Map<string, THREE.Group>();
  const batBodyMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const batCapMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const batBodyGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.24, 8);
  const batCapGeo = new THREE.CylinderGeometry(0.087, 0.087, 0.06, 8);
  const hitProxyGeo = new THREE.SphereGeometry(0.36, 6, 6);

  const buildBatteryMesh = (item: BatteryItemState): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(item.x, item.y, item.z);

    const body = new THREE.Mesh(batBodyGeo, batBodyMat);
    g.add(body);
    const cap = new THREE.Mesh(batCapGeo, batCapMat);
    cap.position.y = 0.14;
    g.add(cap);

    const hitProxy = new THREE.Mesh(hitProxyGeo, hitProxyMat);
    hitProxy.userData.interactive = {
      type: 'battery',
      id: item.id,
      label: 'Pegar Pilha (+38% Lanterna) [E]',
    } as InteractiveObjectMeta;
    g.add(hitProxy);
    interactables.push(hitProxy);

    root.add(g);
    return g;
  };

  const updateBatteries = (items: BatteryItemState[], elapsed: number) => {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      let mesh = batteryMeshes.get(item.id);
      if (!mesh) {
        mesh = buildBatteryMesh(item);
        batteryMeshes.set(item.id, mesh);
      }
      mesh.visible = !item.collected;
      if (!item.collected) {
        mesh.rotation.y = elapsed * 1.4;
        mesh.position.y = item.y + Math.sin(elapsed * 2.6 + item.x) * 0.04;
      }
    }
  };

  let westDoorShake = 0;
  let eastDoorShake = 0;

  const triggerDoorBang = (side: 'west' | 'east') => {
    if (side === 'west') westDoorShake = 0.45;
    else eastDoorShake = 0.45;
  };

  const updateOfficeVisuals = (
    westClosed: boolean,
    eastClosed: boolean,
    westLightOn: boolean,
    eastLightOn: boolean,
    powerOut: boolean,
    lightsOut: boolean,
    dt: number,
    elapsed: number
  ) => {
    const targetWestY = westClosed && !powerOut ? 1.45 : 4.35;
    const targetEastY = eastClosed && !powerOut ? 1.45 : 4.35;
    westDoorMesh.position.y = THREE.MathUtils.damp(westDoorMesh.position.y, targetWestY, 26, dt);
    eastDoorMesh.position.y = THREE.MathUtils.damp(eastDoorMesh.position.y, targetEastY, 26, dt);

    if (westDoorShake > 0) {
      westDoorShake = Math.max(0, westDoorShake - dt);
      westDoorMesh.position.x = -4.5 + Math.sin(elapsed * 75) * 0.055 * (westDoorShake / 0.45);
    } else {
      westDoorMesh.position.x = -4.5;
    }

    if (eastDoorShake > 0) {
      eastDoorShake = Math.max(0, eastDoorShake - dt);
      eastDoorMesh.position.x = 4.5 + Math.sin(elapsed * 75) * 0.055 * (eastDoorShake / 0.45);
    } else {
      eastDoorMesh.position.x = 4.5;
    }

    if (powerOut) {
      westPanel.doorBtnMat.color.setHex(0x1f1f24);
      eastPanel.doorBtnMat.color.setHex(0x1f1f24);
      westPanel.lightBtnMat.color.setHex(0x1f1f24);
      eastPanel.lightBtnMat.color.setHex(0x1f1f24);
      officeMainLight.intensity = 0;
      hemi.intensity = 0.07;
      westHallLight.intensity = 0;
      eastHallLight.intensity = 0;
      warmBulbMat.color.setHex(0x181512);
      purpleBulbMat.color.setHex(0x14101c);
      redBulbMat.color.setHex(0x1c0a0a);
      for (const f of flickerLights) f.light.intensity = 0;
    } else {
      // Office doors, buttons, fan, and hallway lights ALWAYS work even during building lightsOut!
      westPanel.doorBtnMat.color.setHex(westClosed ? 0x22c55e : 0xdc2626);
      eastPanel.doorBtnMat.color.setHex(eastClosed ? 0x22c55e : 0xdc2626);
      westPanel.lightBtnMat.color.setHex(westLightOn ? 0xffffff : 0x60a5fa);
      eastPanel.lightBtnMat.color.setHex(eastLightOn ? 0xffffff : 0x60a5fa);

      const buzzFlicker = 0.88 + Math.sin(elapsed * 32) * 0.12;
      westHallLight.intensity = westLightOn ? 7.8 * buzzFlicker : 0;
      eastHallLight.intensity = eastLightOn ? 7.8 * buzzFlicker : 0;
      fanBlades.rotation.z += dt * 18;

      if (lightsOut) {
        // Periodic building lighting outage: ceiling lights drop out so players need their flashlight (F)!
        officeMainLight.intensity = 0.24;
        hemi.intensity = 0.085;
        warmBulbMat.color.setHex(0x1c1814);
        purpleBulbMat.color.setHex(0x161121);
        redBulbMat.color.setHex(0x240b0b);
        for (const f of flickerLights) f.light.intensity = 0;
      } else {
        officeMainLight.intensity = 4.0 + Math.sin(elapsed * 9) * 0.08;
        hemi.intensity = 0.44;
        warmBulbMat.color.setHex(0xe8bc88);
        purpleBulbMat.color.setHex(0x8b6ad6);
        redBulbMat.color.setHex(0xc22222);
        // Smooth eerie voltage breathing instead of harsh 1-frame flashing glitches!
        for (const f of flickerLights) {
          const hum = 0.88 + Math.sin(elapsed * 2.4 + f.phase) * 0.08 + Math.sin(elapsed * 7.3 + f.phase) * 0.04;
          f.light.intensity = f.baseIntensity * hum;
        }
      }
    }
  };

  return {
    root,
    staticColliders,
    interactables,
    westDoorMesh,
    eastDoorMesh,
    westHallLight,
    eastHallLight,
    officeMainLight,
    ambientLights,
    flickerLights,
    fanBlades,
    buttonIndicators: {
      westDoor: westPanel.doorBtnMat,
      eastDoor: eastPanel.doorBtnMat,
      westLight: westPanel.lightBtnMat,
      eastLight: eastPanel.lightBtnMat,
    },
    batteryMeshes,
    triggerDoorBang,
    updateBatteries,
    updateOfficeVisuals,
  };
}
