import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ProceduralTextureSet } from './textures';
import {
  AnimatronicId,
  AnimatronicSyncState,
  JumpscareSourceId,
  OfficeState,
  PlayerSyncState,
} from './types';
import {
  AABB,
  EAST_DOOR_COLLIDER,
  WAYPOINTS,
  WEST_DOOR_COLLIDER,
} from './mapData';

export interface AnimatronicRig {
  id: JumpscareSourceId;
  root: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  pupilMats: THREE.MeshBasicMaterial[];
  pupilMeshes: THREE.Mesh[];
  eyeballMat: THREE.MeshLambertMaterial | null;
}

export const ANIMATRONIC_IDS: readonly AnimatronicId[] = ['freddy', 'bonnie', 'chica', 'foxy'];

// Each animatronic chases at its own distinct speed! (Player walk = 4.6, sprint = 7.4)
export const ANIMATRONIC_CHASE_SPEEDS: Record<AnimatronicId, number> = {
  chica: 4.85,
  bonnie: 5.55,
  freddy: 6.1,
  foxy: 6.95,
};

const ANIMATRONIC_PATROL_SPEEDS: Record<AnimatronicId, number> = {
  chica: 2.35,
  bonnie: 2.75,
  freddy: 2.9,
  foxy: 7.4,
};

const CHASE_DETECT_RADIUS = 9.2;
const ANIMATRONIC_RADIUS = 0.42;
const MIN_SEPARATION_DIST = 1.85;

// Reusable math objects for one-time geometry baking inside PartBatcher
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

// Merges all sub-parts sharing a material inside each articulated bone group -> cuts ~360 draw calls down to ~40!
class PartBatcher {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  public add(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    px = 0,
    py = 0,
    pz = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1
  ): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    _pos.set(px, py, pz);
    _euler.set(rx, ry, rz);
    _quat.setFromEuler(_euler);
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, _quat, _scale);
    g.applyMatrix4(_mat4);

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
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      if (merged) {
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, mat);
        // Prevents 1-frame frustum-culling pop/flicker when animatronic bones rotate close to camera!
        mesh.frustumCulled = false;
        parent.add(mesh);
      }
    });
    this.buckets.clear();
  }
}

function isStageWaypoint(wpId: string): boolean {
  return (
    wpId === 'stage_freddy' ||
    wpId === 'stage_bonnie' ||
    wpId === 'stage_chica' ||
    wpId === 'pirate_cove_hidden'
  );
}

function getOwnStageWaypoint(id: AnimatronicId): string {
  if (id === 'freddy') return 'stage_freddy';
  if (id === 'bonnie') return 'stage_bonnie';
  if (id === 'chica') return 'stage_chica';
  return 'pirate_cove_hidden';
}

interface SharedAnimatronicMats {
  endoMat: THREE.MeshLambertMaterial;
  hookMat: THREE.MeshLambertMaterial;
  silverMat: THREE.MeshLambertMaterial;
  cavityMat: THREE.MeshBasicMaterial;
  teethMat: THREE.MeshLambertMaterial;
  stainMat: THREE.MeshLambertMaterial;
  redWireMat: THREE.MeshLambertMaterial;
  blueWireMat: THREE.MeshLambertMaterial;
  blackMat: THREE.MeshLambertMaterial;
  guitarRedMat: THREE.MeshLambertMaterial;
  guitarTrimMat: THREE.MeshLambertMaterial;
  orangeBeakMat: THREE.MeshLambertMaterial;
  cupcakePinkMat: THREE.MeshLambertMaterial;
  cupcakeWrapMat: THREE.MeshLambertMaterial;
  candleMat: THREE.MeshBasicMaterial;
  flameMat: THREE.MeshBasicMaterial;
  cupcakeEyeMat: THREE.MeshBasicMaterial;
  chicaBibMat: THREE.MeshLambertMaterial;
  foxyShortsMat: THREE.MeshLambertMaterial;
}

function createAnimatronicRig(
  id: JumpscareSourceId,
  textures: ProceduralTextureSet,
  shared: SharedAnimatronicMats
): AnimatronicRig {
  const isGolden = id === 'golden_freddy';
  const baseType: AnimatronicId = isGolden ? 'freddy' : id;

  const root = new THREE.Group();
  // Taller, broader, more imposing silhouette towering over the player's eye level!
  root.scale.set(1.13, 1.24, 1.13);

  // Grittier, darker, desaturated classic FNAF 1 horror palettes (creepy aged animatronics, not bright toys!)
  const palette: Record<
    JumpscareSourceId,
    {
      primary: number;
      secondary: number;
      innerEar: number;
      eyelid: number;
      pupil: number;
      accent: number;
    }
  > = {
    freddy: {
      primary: 0x6b3c14,
      secondary: 0x996129,
      innerEar: 0x2d1607,
      eyelid: 0x522c0d,
      pupil: 0x93c5fd,
      accent: 0x0a0a0d,
    },
    golden_freddy: {
      primary: 0xa68319,
      secondary: 0xc2a442,
      innerEar: 0x4d3906,
      eyelid: 0x826510,
      pupil: 0xffffff,
      accent: 0x08080b,
    },
    bonnie: {
      primary: 0x3b3375,
      secondary: 0x7670a6,
      innerEar: 0x5e5696,
      eyelid: 0x2c255c,
      pupil: 0xff2b4f,
      accent: 0x7d0d16,
    },
    chica: {
      primary: 0x9e7d12,
      secondary: 0xb5550c,
      innerEar: 0x9e7d12,
      eyelid: 0x73590a,
      pupil: 0xf0abfc,
      accent: 0xb8b2a2,
    },
    foxy: {
      primary: 0x781b15,
      secondary: 0x9c5c52,
      innerEar: 0x380c08,
      eyelid: 0x54110c,
      pupil: 0xfde047,
      accent: 0x381e0e,
    },
  };

  const p = palette[id];
  const plushMat = new THREE.MeshLambertMaterial({ map: textures.plushTexture, color: p.primary });
  const secondaryMat = new THREE.MeshLambertMaterial({
    map: textures.plushTexture,
    color: p.secondary,
  });
  const innerEarMat = new THREE.MeshLambertMaterial({ color: p.innerEar });
  const eyelidMat = new THREE.MeshLambertMaterial({ color: p.eyelid });
  const darkAccentMat = new THREE.MeshLambertMaterial({ color: p.accent });

  const {
    endoMat,
    hookMat,
    silverMat,
    cavityMat,
    teethMat,
    stainMat,
    redWireMat,
    blueWireMat,
    blackMat,
    guitarRedMat,
    guitarTrimMat,
    orangeBeakMat,
    cupcakePinkMat,
    cupcakeWrapMat,
    candleMat,
    flameMat,
    cupcakeEyeMat,
    chicaBibMat,
    foxyShortsMat,
  } = shared;

  // === TORSO / PELVIS / NECK (Batched into root -> minimal draw calls!) ===
  const bodyBatch = new PartBatcher();

  // Classic FNAF 1 rounded mascot pelvis + dark mechanical hip axle
  bodyBatch.add(
    new THREE.SphereGeometry(0.28, 9, 6),
    baseType === 'foxy' ? foxyShortsMat : plushMat,
    0,
    0.96,
    0,
    0,
    0,
    0,
    1.04,
    0.58,
    0.88
  );
  bodyBatch.add(
    new THREE.CylinderGeometry(0.052, 0.052, 0.54, 6),
    endoMat,
    0,
    0.92,
    0,
    0,
    0,
    Math.PI / 2
  );
  // Mechanical waist cylinder linking pelvis & torso
  bodyBatch.add(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 7), endoMat, 0, 1.07, 0);

  if (baseType === 'foxy') {
    // Foxy's gaunt tapered crimson fox torso with torn dusty-peach chest & exposed black rib cavity!
    bodyBatch.add(new THREE.CylinderGeometry(0.32, 0.25, 0.78, 9), plushMat, 0, 1.48, 0, 0.04, 0, 0);
    bodyBatch.add(new THREE.SphereGeometry(0.31, 8, 6), plushMat, 0, 1.79, 0, 0, 0, 0, 1.06, 0.42, 0.88);
    // Dusty pinkish-peach chest patch
    bodyBatch.add(
      new THREE.SphereGeometry(0.24, 8, 6),
      secondaryMat,
      0,
      1.45,
      0.21,
      0,
      0,
      0,
      0.96,
      1.22,
      0.42
    );
    // Diagonal rip in upper-left/center chest exposing hollow black cavity + metallic endo ribs!
    bodyBatch.add(new THREE.BoxGeometry(0.3, 0.32, 0.08), cavityMat, -0.04, 1.56, 0.275, 0, 0, 0.28);
    bodyBatch.add(new THREE.BoxGeometry(0.22, 0.14, 0.075), cavityMat, -0.1, 1.18, 0.25, 0, 0, -0.2);
    for (let r = 0; r < 3; r++) {
      bodyBatch.add(
        new THREE.CylinderGeometry(0.015, 0.015, 0.28, 5),
        endoMat,
        -0.02,
        1.48 + r * 0.085,
        0.3,
        0,
        0,
        Math.PI / 2 + 0.14
      );
    }
    // Signature Foxy shoulder fur spikes!
    for (const side of [-1, 1]) {
      bodyBatch.add(new THREE.ConeGeometry(0.036, 0.14, 4), plushMat, side * 0.34, 1.88, 0.02, 0, 0, -side * 0.55);
      bodyBatch.add(new THREE.ConeGeometry(0.032, 0.12, 4), plushMat, side * 0.39, 1.84, 0.02, 0, 0, -side * 0.85);
    }
  } else {
    // Classic chunky pear-shaped FNAF 1 mascot torso (Freddy, Golden Freddy, Bonnie, Chica)
    bodyBatch.add(
      new THREE.SphereGeometry(0.37, 10, 8),
      plushMat,
      0,
      1.45,
      0,
      0,
      0,
      0,
      1.02,
      1.18,
      0.86
    );
    // Slightly fuller lower belly curve
    bodyBatch.add(
      new THREE.SphereGeometry(0.34, 9, 7),
      plushMat,
      0,
      1.3,
      0.03,
      0,
      0,
      0,
      1.04,
      0.72,
      0.88
    );

    if (baseType === 'chica') {
      // Iconic wide white confetti "LET'S EAT!!!" bib draped across Chica's chest!
      bodyBatch.add(
        new THREE.BoxGeometry(0.5, 0.48, 0.065),
        chicaBibMat,
        0,
        1.53,
        0.315,
        -0.08,
        0,
        0
      );
      bodyBatch.add(
        new THREE.SphereGeometry(0.24, 8, 6),
        chicaBibMat,
        0,
        1.32,
        0.31,
        0,
        0,
        0,
        1.04,
        0.48,
        0.2
      );
    } else {
      // Lighter tan/lavender rounded belly oval (Freddy, Golden Freddy, Bonnie)
      bodyBatch.add(
        new THREE.SphereGeometry(0.27, 9, 7),
        secondaryMat,
        0,
        1.42,
        0.24,
        0,
        0,
        0,
        1.0,
        1.22,
        0.44
      );
      // Iconic bow tie (glossy black for Freddy/Golden Freddy, crimson red for Bonnie!)
      bodyBatch.add(
        new THREE.ConeGeometry(0.085, 0.16, 5),
        darkAccentMat,
        -0.095,
        1.8,
        0.315,
        0,
        0,
        -Math.PI / 2
      );
      bodyBatch.add(
        new THREE.ConeGeometry(0.085, 0.16, 5),
        darkAccentMat,
        0.095,
        1.8,
        0.315,
        0,
        0,
        Math.PI / 2
      );
      bodyBatch.add(new THREE.SphereGeometry(0.048, 6, 5), darkAccentMat, 0, 1.8, 0.33);
    }
  }

  // Subtle dark casing rips, dried oil/rust stains & frayed wires around torso seams for dilapidated horror look
  if (baseType !== 'foxy') {
    bodyBatch.add(new THREE.BoxGeometry(0.14, 0.11, 0.06), cavityMat, 0.22, 1.56, 0.24, 0, 0.35, -0.25);
    bodyBatch.add(new THREE.CylinderGeometry(0.014, 0.014, 0.13, 4), endoMat, 0.22, 1.56, 0.255, 0, 0.35, Math.PI / 2);
    bodyBatch.add(new THREE.BoxGeometry(0.11, 0.08, 0.05), stainMat, -0.18, 1.24, 0.29, 0, -0.25, 0.18);
  } else {
    // Extra dried rust/stain around Foxy's torn chest ribs + loose dangling wires
    bodyBatch.add(new THREE.BoxGeometry(0.18, 0.14, 0.04), stainMat, 0.1, 1.38, 0.265, 0, 0.1, -0.2);
    bodyBatch.add(new THREE.CylinderGeometry(0.011, 0.011, 0.26, 4), redWireMat, -0.11, 1.46, 0.31, 0.22, 0, 0.3);
    bodyBatch.add(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 4), blueWireMat, 0.05, 1.52, 0.31, -0.18, 0, -0.28);
  }

  // Exposed mechanical neck piston + tangled frayed wires
  bodyBatch.add(new THREE.CylinderGeometry(0.075, 0.088, 0.26, 7), endoMat, 0, 1.94, 0);
  bodyBatch.add(new THREE.CylinderGeometry(0.017, 0.017, 0.25, 4), redWireMat, -0.09, 1.93, 0.04, 0.12, 0, 0.18);
  bodyBatch.add(new THREE.CylinderGeometry(0.017, 0.017, 0.25, 4), blueWireMat, 0.09, 1.93, 0.04, -0.12, 0, -0.16);
  bodyBatch.add(new THREE.CylinderGeometry(0.013, 0.013, 0.22, 4), redWireMat, 0.02, 1.91, 0.08, 0.25, 0, 0.3);
  bodyBatch.flushInto(root);

  // === ARTICULATED LEGS (Each batched into leftLeg / rightLeg!) ===
  // Note: Animatronics face +Z, so xSign = -1 is viewer's LEFT (character's RIGHT), xSign = +1 is viewer's RIGHT (character's LEFT).
  const buildLeg = (xSign: number) => {
    const leg = new THREE.Group();
    leg.position.set(xSign * 0.2, 0.92, 0);
    const lb = new PartBatcher();

    if (baseType === 'foxy') {
      // Tattered brown pirate shorts on upper thighs + jagged ripped hems!
      lb.add(new THREE.CylinderGeometry(0.13, 0.115, 0.36, 7), foxyShortsMat, 0, -0.2, 0);
      lb.add(new THREE.BoxGeometry(0.11, 0.12, 0.12), cavityMat, xSign * 0.04, -0.32, 0.05);
      // Bare thin dark-metallic endoskeleton knee joint & twin hydraulic shin rods!
      lb.add(new THREE.CylinderGeometry(0.055, 0.055, 0.13, 7), endoMat, 0, -0.44, 0);
      lb.add(new THREE.CylinderGeometry(0.036, 0.032, 0.4, 6), endoMat, 0, -0.66, 0);
      lb.add(new THREE.CylinderGeometry(0.018, 0.018, 0.36, 5), silverMat, 0, -0.66, 0.048);
      // Flat mechanical endoskeleton feet with twin metallic toe plates
      lb.add(new THREE.BoxGeometry(0.2, 0.075, 0.34), endoMat, 0, -0.87, 0.07);
      lb.add(new THREE.BoxGeometry(0.068, 0.055, 0.13), endoMat, -0.055, -0.88, 0.26);
      lb.add(new THREE.BoxGeometry(0.068, 0.055, 0.13), endoMat, 0.055, -0.88, 0.26);
    } else {
      // Chunky segmented rounded mascot upper thigh (Freddy, Bonnie, Chica)
      lb.add(
        new THREE.SphereGeometry(0.14, 8, 6),
        plushMat,
        0,
        -0.21,
        0,
        0,
        0,
        0,
        0.96,
        1.52,
        0.96
      );
      // Dark mechanical knee joint
      lb.add(new THREE.SphereGeometry(0.075, 6, 5), endoMat, 0, -0.44, 0);
      // Lower shin: BRIGHT ORANGE for Chica (just like original FNAF 1!), plush for Freddy & Bonnie!
      const shinMat = baseType === 'chica' ? orangeBeakMat : plushMat;
      lb.add(
        new THREE.CylinderGeometry(
          baseType === 'chica' ? 0.088 : 0.125,
          baseType === 'chica' ? 0.08 : 0.112,
          0.38,
          8
        ),
        shinMat,
        0,
        -0.66,
        0
      );
      // Rounded cuff ring above ankle
      lb.add(new THREE.SphereGeometry(0.068, 6, 5), endoMat, 0, -0.82, 0);

      // Wide classic 3-toed animatronic feet
      const footMat = baseType === 'chica' ? orangeBeakMat : plushMat;
      lb.add(new THREE.BoxGeometry(0.24, 0.11, 0.32), footMat, 0, -0.86, 0.05);
      for (let t = -1; t <= 1; t++) {
        lb.add(
          new THREE.SphereGeometry(0.052, 6, 5),
          footMat,
          t * 0.076,
          -0.87,
          0.22,
          0,
          0,
          0,
          0.95,
          0.78,
          1.38
        );
        // Chica has gleaming silver claws on her 3 orange toes!
        if (baseType === 'chica') {
          lb.add(
            new THREE.ConeGeometry(0.022, 0.07, 4),
            silverMat,
            t * 0.076,
            -0.885,
            0.31,
            Math.PI / 2,
            0,
            0
          );
        }
      }
    }

    lb.flushInto(leg);
    root.add(leg);
    return leg;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // === ARTICULATED ARMS + SIGNATURE FNAF 1 PROPS (Batched into leftArm / rightArm!) ===
  // xSign = -1 is viewer's LEFT (character's RIGHT arm): Freddy's Mic, Chica's Cupcake, Foxy's Hook!
  // xSign = +1 is viewer's RIGHT (character's LEFT arm): Foxy's bare endo hand, Bonnie's guitar neck hand!
  const buildArm = (xSign: number) => {
    const arm = new THREE.Group();
    arm.position.set(xSign * 0.45, 1.74, 0);
    const ab = new PartBatcher();

    // Mechanical shoulder ball joint
    ab.add(new THREE.SphereGeometry(0.095, 7, 5), endoMat, 0, 0, 0);

    if (baseType === 'foxy') {
      // Foxy's gaunt ripped crimson upper & lower arms
      ab.add(new THREE.CylinderGeometry(0.088, 0.072, 0.36, 7), plushMat, 0, -0.21, 0);
      ab.add(new THREE.SphereGeometry(0.062, 6, 5), endoMat, 0, -0.42, 0);
      ab.add(new THREE.CylinderGeometry(0.076, 0.062, 0.34, 7), plushMat, 0, -0.62, 0);

      if (xSign === -1) {
        // Wicked oversized dark-stained curved pirate hook on Foxy's right arm!
        ab.add(new THREE.CylinderGeometry(0.068, 0.078, 0.13, 7), blackMat, 0, -0.82, 0);
        ab.add(
          new THREE.TorusGeometry(0.185, 0.028, 6, 12, Math.PI * 1.58),
          hookMat,
          0,
          -1.04,
          0.1,
          0,
          Math.PI / 2,
          0.35
        );
        ab.add(new THREE.ConeGeometry(0.03, 0.15, 5), stainMat, 0, -0.99, 0.28, -0.78, 0, 0);
      } else {
        // Foxy's bare sharp-clawed dark-metallic endoskeleton left hand!
        ab.add(new THREE.BoxGeometry(0.11, 0.13, 0.055), endoMat, 0, -0.84, 0);
        for (let f = 0; f < 4; f++) {
          ab.add(
            new THREE.CylinderGeometry(0.012, 0.008, 0.17, 4),
            silverMat,
            -0.044 + f * 0.029,
            -0.97,
            0.032,
            0.34,
            0,
            0
          );
        }
      }
    } else {
      // Classic chunky rounded mascot upper & lower arms with worn exposed joint seams
      ab.add(
        new THREE.SphereGeometry(0.12, 8, 6),
        plushMat,
        0,
        -0.21,
        0,
        0,
        0,
        0,
        0.92,
        1.58,
        0.92
      );
      ab.add(new THREE.SphereGeometry(0.072, 6, 5), endoMat, 0, -0.43, 0);
      ab.add(
        new THREE.SphereGeometry(0.11, 8, 6),
        plushMat,
        0,
        -0.63,
        0,
        0,
        0,
        0,
        0.9,
        1.48,
        0.9
      );
      // Exposed frayed shoulder wire + worn metal cuff
      ab.add(new THREE.CylinderGeometry(0.011, 0.011, 0.18, 4), redWireMat, xSign * 0.06, -0.43, 0.06, 0.2, 0, xSign * 0.35);
      ab.add(new THREE.SphereGeometry(0.058, 6, 5), endoMat, 0, -0.78, 0);
      // Grimy mascot hand + longer clutching fingers with exposed dark endoskeleton tips/claws!
      ab.add(new THREE.SphereGeometry(0.088, 7, 6), plushMat, 0, -0.86, 0.01, 0, 0, 0, 1.0, 0.95, 0.72);
      for (let f = 0; f < 4; f++) {
        ab.add(
          new THREE.CylinderGeometry(0.018, 0.015, 0.135, 5),
          plushMat,
          -0.05 + f * 0.033,
          -0.96,
          0.045,
          0.46,
          0,
          0
        );
        ab.add(
          new THREE.ConeGeometry(0.013, 0.052, 4),
          endoMat,
          -0.05 + f * 0.033,
          -1.03,
          0.078,
          Math.PI + 0.52,
          0,
          0
        );
      }
    }

    // Bake signature FNAF 1 props into the character's exact authentic hand!
    if (baseType === 'freddy' && xSign === -1) {
      // Freddy's chunky black & silver-grille microphone held upright in his right hand!
      ab.add(new THREE.CylinderGeometry(0.032, 0.024, 0.26, 7), blackMat, 0.02, -0.82, 0.14, 0.25, 0, 0);
      ab.add(new THREE.SphereGeometry(0.068, 8, 6), silverMat, 0.02, -0.68, 0.18);
      ab.add(new THREE.TorusGeometry(0.066, 0.012, 4, 10), blackMat, 0.02, -0.68, 0.18, Math.PI / 2, 0, 0);
    } else if (baseType === 'bonnie' && xSign === -1) {
      // Bonnie's iconic Crimson Flying-V Electric Guitar held diagonally across his chest!
      // Positioned from right hand (-X) angling upward across torso toward left hand (+X)!
      // Main V-body + twin crimson points + white pickguard trim
      ab.add(new THREE.BoxGeometry(0.32, 0.34, 0.06), guitarRedMat, 0.08, -0.78, 0.26, -0.15, 0.18, -0.92);
      ab.add(new THREE.ConeGeometry(0.115, 0.44, 4), guitarRedMat, -0.16, -0.82, 0.24, -0.15, 0.18, 1.25);
      ab.add(new THREE.ConeGeometry(0.115, 0.44, 4), guitarRedMat, -0.02, -1.04, 0.28, -0.15, 0.18, 2.35);
      ab.add(new THREE.BoxGeometry(0.16, 0.22, 0.066), guitarTrimMat, 0.11, -0.76, 0.27, -0.15, 0.18, -0.92);
      // Black fretboard angling up-right + silver bridge/frets + pointed white-trimmed headstock!
      ab.add(new THREE.BoxGeometry(0.082, 0.88, 0.045), blackMat, 0.48, -0.48, 0.28, -0.15, 0.18, -0.92);
      for (let fr = 0; fr < 5; fr++) {
        ab.add(
          new THREE.BoxGeometry(0.086, 0.016, 0.05),
          silverMat,
          0.26 + fr * 0.12,
          -0.64 + fr * 0.09,
          0.285,
          -0.15,
          0.18,
          -0.92
        );
      }
      ab.add(new THREE.ConeGeometry(0.11, 0.24, 3), blackMat, 0.88, -0.18, 0.3, -0.15, 0.18, -0.92);
      ab.add(new THREE.ConeGeometry(0.075, 0.18, 3), guitarTrimMat, 0.87, -0.19, 0.32, -0.15, 0.18, -0.92);
    } else if (baseType === 'chica' && xSign === -1) {
      // Chica's iconic Carl the Cupcake on a silver plate in her right hand (viewer's left)!
      ab.add(new THREE.CylinderGeometry(0.19, 0.15, 0.026, 10), silverMat, -0.02, -0.84, 0.2);
      ab.add(new THREE.CylinderGeometry(0.115, 0.09, 0.15, 9), cupcakeWrapMat, -0.02, -0.75, 0.2);
      ab.add(new THREE.SphereGeometry(0.125, 9, 7), cupcakePinkMat, -0.02, -0.66, 0.2, 0, 0, 0, 1.05, 0.78, 1.05);
      // Striped birthday candle + glowing orange flame!
      ab.add(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6), candleMat, -0.02, -0.54, 0.2);
      ab.add(new THREE.ConeGeometry(0.024, 0.075, 5), flameMat, -0.02, -0.44, 0.2);
      // Uncanny staring hollow-socket cupcake eyes + tiny yellow pinpricks + stained teeth!
      ab.add(new THREE.SphereGeometry(0.036, 6, 5), cavityMat, -0.068, -0.65, 0.308);
      ab.add(new THREE.SphereGeometry(0.036, 6, 5), cavityMat, 0.028, -0.65, 0.308);
      ab.add(new THREE.SphereGeometry(0.012, 5, 4), cupcakeEyeMat, -0.068, -0.65, 0.342);
      ab.add(new THREE.SphereGeometry(0.012, 5, 4), cupcakeEyeMat, 0.028, -0.65, 0.342);
      ab.add(new THREE.BoxGeometry(0.026, 0.036, 0.02), teethMat, -0.036, -0.71, 0.322);
      ab.add(new THREE.BoxGeometry(0.026, 0.036, 0.02), teethMat, -0.004, -0.71, 0.322);
    }

    ab.flushInto(arm);
    root.add(arm);
    return arm;
  };
  const leftArm = buildArm(-1); // Character's RIGHT arm (viewer's left)
  const rightArm = buildArm(1); // Character's LEFT arm (viewer's right)

  if (baseType === 'freddy') {
    leftArm.rotation.set(-0.66, 0, 0.14);
    rightArm.rotation.set(-0.08, 0, -0.1);
  } else if (baseType === 'bonnie') {
    leftArm.rotation.set(-0.36, 0, 0.12);
    rightArm.rotation.set(-0.68, 0, -0.26);
  } else if (baseType === 'chica') {
    leftArm.rotation.set(-0.74, 0, 0.1);
    rightArm.rotation.set(-0.1, 0, -0.14);
  } else if (baseType === 'foxy') {
    leftArm.rotation.set(-0.56, 0, 0.24);
    rightArm.rotation.set(-0.14, 0, -0.2);
  }

  // === FAITHFUL CLASSIC FNAF 1 HEAD ASSEMBLY (Batched into head, keeping dynamic pupilMats!) ===
  const head = new THREE.Group();
  head.position.set(0, 2.22, 0.04);
  const hb = new PartBatcher();

  // Main upper cranium (slightly narrower & taller for classic FNAF 1 pear-shaped head!)
  hb.add(
    new THREE.SphereGeometry(0.285, 11, 9),
    plushMat,
    0,
    0.05,
    0,
    0,
    0,
    0,
    baseType === 'bonnie' ? 1.02 : baseType === 'chica' ? 1.06 : 1.04,
    baseType === 'bonnie' ? 1.08 : 1.0,
    0.98
  );

  // Classic FNAF 1 wide puffy lower cheeks (or Foxy's 3 flaring fox cheek tufts per side!)
  if (baseType !== 'foxy') {
    const cheekW = baseType === 'bonnie' ? 0.21 : baseType === 'chica' ? 0.18 : 0.19;
    hb.add(new THREE.SphereGeometry(0.175, 8, 6), plushMat, -cheekW, -0.085, 0.1, 0, 0, 0, 1.08, 0.86, 0.88);
    hb.add(new THREE.SphereGeometry(0.175, 8, 6), plushMat, cheekW, -0.085, 0.1, 0, 0, 0, 1.08, 0.86, 0.88);
  } else {
    // Foxy's unmistakable 3 sharp flaring fox cheek-fur tufts on EACH side + small crown tuft!
    for (const side of [-1, 1]) {
      hb.add(new THREE.ConeGeometry(0.085, 0.3, 4), plushMat, side * 0.34, -0.03, 0.06, 0, 0, -side * (Math.PI / 2 - 0.12));
      hb.add(new THREE.ConeGeometry(0.075, 0.27, 4), plushMat, side * 0.33, -0.1, 0.07, 0, 0, -side * (Math.PI / 2 + 0.15));
      hb.add(new THREE.ConeGeometry(0.065, 0.22, 4), plushMat, side * 0.29, -0.17, 0.08, 0, 0, -side * (Math.PI / 2 + 0.45));
    }
    // Small jagged red fur tuft between Foxy's ears
    hb.add(new THREE.ConeGeometry(0.03, 0.15, 4), plushMat, 0, 0.38, 0.04, 0.15, 0, 0.1);
    hb.add(new THREE.ConeGeometry(0.025, 0.12, 4), plushMat, 0.04, 0.36, 0.04, 0.1, 0, -0.25);
  }

  // Deep pitch-black mouth interior + menacing recessed metallic endoskeleton upper jaw teeth + dark stain rim!
  hb.add(
    new THREE.BoxGeometry(0.35, baseType === 'foxy' ? 0.28 : 0.22, 0.28),
    cavityMat,
    0,
    baseType === 'foxy' ? -0.18 : -0.145,
    0.13
  );
  hb.add(new THREE.BoxGeometry(0.28, 0.045, 0.06), stainMat, 0, -0.105, 0.245);
  // Inner endoskeleton upper teeth (clearly visible inside the unhinged mouth!)
  for (let t = -2; t <= 2; t++) {
    hb.add(new THREE.BoxGeometry(0.036, 0.056, 0.03), silverMat, t * 0.052, -0.112, 0.205);
  }

  // Aggressive upper teeth (jagged fangs for Foxy, menacing yellowed teeth for Freddy/Bonnie/Chica!)
  if (baseType === 'foxy') {
    for (let t = -3; t <= 3; t++) {
      hb.add(
        new THREE.ConeGeometry(0.023, 0.105 + (Math.abs(t) % 2) * 0.022, 4),
        teethMat,
        t * 0.042,
        -0.118,
        0.295,
        Math.PI,
        0,
        0
      );
    }
  } else if (baseType === 'chica') {
    // Classic terrifying Chica double-jaw: creepy inner teeth visible inside her wide orange beak!
    for (let t = -2; t <= 2; t++) {
      hb.add(new THREE.BoxGeometry(0.036, 0.048, 0.03), teethMat, t * 0.044, -0.105, 0.265);
    }
  } else {
    for (let t = -3; t <= 3; t++) {
      hb.add(
        new THREE.BoxGeometry(0.036, 0.044, 0.028),
        teethMat,
        t * 0.044,
        -0.118,
        0.262
      );
    }
  }

  // Snout / Beak
  if (baseType === 'chica') {
    // Classic FNAF 1 curved orange upper chicken beak + 3 yellow crown feathers!
    hb.add(
      new THREE.ConeGeometry(0.135, 0.25, 7),
      orangeBeakMat,
      0,
      -0.025,
      0.34,
      Math.PI / 2 + 0.18,
      0,
      0
    );
    hb.add(new THREE.SphereGeometry(0.11, 7, 5), orangeBeakMat, 0, -0.025, 0.25, 0, 0, 0, 1.15, 0.62, 0.85);
    for (let f = -1; f <= 1; f++) {
      hb.add(
        new THREE.ConeGeometry(0.048, 0.2, 5),
        plushMat,
        f * 0.058,
        0.38,
        0.02,
        -0.08,
        0,
        -f * 0.44
      );
    }
  } else if (baseType === 'foxy') {
    // Long pointed crimson fox snout + glossy black nose tip + cheek freckles!
    hb.add(new THREE.SphereGeometry(0.145, 9, 6), plushMat, 0, -0.045, 0.34, 0, 0, 0, 1.0, 0.56, 1.75);
    hb.add(new THREE.SphereGeometry(0.052, 7, 5), blackMat, 0, 0.005, 0.57, 0, 0, 0, 1.15, 0.82, 0.88);
    for (const side of [-1, 1]) {
      hb.add(new THREE.SphereGeometry(0.01, 4, 4), blackMat, side * 0.09, -0.045, 0.44);
      hb.add(new THREE.SphereGeometry(0.01, 4, 4), blackMat, side * 0.11, -0.065, 0.39);
    }
  } else {
    // Classic Freddy / Golden Freddy / Bonnie twin-lobed puffy muzzle + wide black oval nose!
    hb.add(new THREE.SphereGeometry(0.155, 9, 7), secondaryMat, -0.078, -0.068, 0.25, 0, 0, 0, 0.96, 0.68, 0.92);
    hb.add(new THREE.SphereGeometry(0.155, 9, 7), secondaryMat, 0.078, -0.068, 0.25, 0, 0, 0, 0.96, 0.68, 0.92);
    hb.add(new THREE.SphereGeometry(0.06, 8, 6), blackMat, 0, 0.002, 0.385, 0, 0, 0, 1.42, 0.84, 0.84);

    // Classic Freddy / Golden Freddy 3 dark freckle dots on each cheek of snout
    if (baseType === 'freddy') {
      for (const side of [-1, 1]) {
        hb.add(new THREE.SphereGeometry(0.011, 4, 4), blackMat, side * 0.105, -0.045, 0.382);
        hb.add(new THREE.SphereGeometry(0.011, 4, 4), blackMat, side * 0.15, -0.068, 0.365);
        hb.add(new THREE.SphereGeometry(0.011, 4, 4), blackMat, side * 0.118, -0.095, 0.372);
      }
    }
  }

  // === MACABRE SUNKEN FNAF 1 EYES: Wide Hollow Black Sockets + Weathered Eyeballs (snap to pitch-black nightmare voids!) + Heavy Aggressive Scowling Lids! ===
  const pupilMats: THREE.MeshBasicMaterial[] = [];
  const pupilMeshes: THREE.Mesh[] = [];
  // Aged yellowed sclera that snaps to pitch-black void during chases, ambushes, and eerie stares!
  const eyeballMat = isGolden ? null : new THREE.MeshLambertMaterial({ color: 0xd9cdb8 });

  for (const side of [-1, 1]) {
    // Deeper, wider hollow black eye socket rim for stark uncanny skull-like contrast!
    hb.add(
      new THREE.SphereGeometry(0.112, 9, 7),
      cavityMat,
      side * 0.114,
      0.092,
      0.228,
      0,
      0,
      0,
      1.12,
      1.2,
      0.68
    );
    // Dark oil/ichor weeping stain dripping down from each eye socket!
    hb.add(new THREE.PlaneGeometry(0.056, 0.17), cavityMat, side * 0.114, -0.032, 0.298);
    hb.add(new THREE.PlaneGeometry(0.026, 0.11), stainMat, side * 0.114, -0.05, 0.301);

    if (!isGolden && eyeballMat) {
      // Sunken animatronic eyeball nestled deep inside the black hollow
      hb.add(new THREE.SphereGeometry(0.068, 8, 6), eyeballMat, side * 0.114, 0.092, 0.254);
      // Heavy aggressively angled upper eyelid (menacing predatory glare!)
      hb.add(
        new THREE.SphereGeometry(0.078, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.54),
        eyelidMat,
        side * 0.114,
        0.102,
        0.258,
        0.34,
        0,
        baseType === 'bonnie' ? side * -0.18 : side * -0.32
      );
      // Thin dark lower rim bag beneath eye for exhausted, lifeless dread look
      hb.add(
        new THREE.BoxGeometry(0.11, 0.02, 0.04),
        cavityMat,
        side * 0.114,
        0.024,
        0.282
      );
    }

    // Thick aggressive furrowed V-angled eyebrows (Freddy, Chica & Foxy scowl deeply; Bonnie stays creepily eyebrow-less!)
    if (baseType !== 'bonnie') {
      hb.add(
        new THREE.BoxGeometry(0.16, 0.044, 0.055),
        blackMat,
        side * 0.112,
        0.194,
        0.285,
        0.12,
        0,
        baseType === 'foxy' ? side * -0.44 : side * -0.32
      );
    }

    // Glowing Horror Pinprick / Iris (pierces through the dark when eyes go hollow!)
    const pupilMat = new THREE.MeshBasicMaterial({
      color: isGolden ? 0x050507 : p.pupil,
    });
    pupilMats.push(pupilMat);
    const irisMesh = new THREE.Mesh(
      new THREE.SphereGeometry(isGolden ? 0.017 : 0.032, 7, 5),
      pupilMat
    );
    irisMesh.position.set(side * 0.114, 0.088, isGolden ? 0.308 : 0.308);
    irisMesh.scale.set(1, 1, 0.45);
    irisMesh.frustumCulled = false;
    head.add(irisMesh);
    pupilMeshes.push(irisMesh);

    if (!isGolden) {
      // Tiny dark pupil center dot inside the iris
      hb.add(
        new THREE.SphereGeometry(0.012, 6, 4),
        blackMat,
        side * 0.114,
        0.088,
        0.322,
        0,
        0,
        0,
        1,
        1,
        0.35
      );
    }
  }

  // === ICONIC EARS & HEADGEAR ===
  if (baseType === 'freddy') {
    // Round Bear Ears + dark inner pads + Classic Sleek Black Top Hat!
    for (const side of [-1, 1]) {
      hb.add(
        new THREE.SphereGeometry(0.105, 8, 6),
        plushMat,
        side * 0.255,
        0.285,
        0,
        0,
        0,
        0,
        1.0,
        1.0,
        0.46
      );
      hb.add(
        new THREE.SphereGeometry(0.065, 6, 5),
        innerEarMat,
        side * 0.255,
        0.285,
        0.028,
        0,
        0,
        0,
        1.0,
        1.0,
        0.42
      );
    }
    hb.add(new THREE.CylinderGeometry(0.175, 0.175, 0.03, 10), blackMat, 0, 0.35, 0);
    hb.add(new THREE.CylinderGeometry(0.118, 0.125, 0.23, 10), blackMat, 0, 0.465, 0);
  } else if (baseType === 'bonnie') {
    // Tall 2-segment iconic Bonnie Bunny Ears (both upper tips gently angled inward/forward like classic FNAF 1!)
    for (const side of [-1, 1]) {
      // Lower upright ear segment
      hb.add(
        new THREE.CylinderGeometry(0.065, 0.072, 0.34, 7),
        plushMat,
        side * 0.145,
        0.46,
        0,
        0,
        0,
        -side * 0.16
      );
      hb.add(
        new THREE.BoxGeometry(0.06, 0.25, 0.02),
        innerEarMat,
        side * 0.145,
        0.46,
        0.06,
        0,
        0,
        -side * 0.16
      );
      // Exposed dark metal hinge joint between ear segments
      hb.add(new THREE.SphereGeometry(0.042, 6, 5), endoMat, side * 0.175, 0.635, 0.01);
      // Upper ear segment bent inward/forward (left ear bends more sharply forward like reference!)
      hb.add(
        new THREE.CylinderGeometry(0.056, 0.064, 0.3, 7),
        plushMat,
        side * (side === -1 ? 0.175 : 0.195),
        side === -1 ? 0.72 : 0.77,
        side === -1 ? 0.12 : 0.05,
        side === -1 ? 0.85 : 0.32,
        0,
        side === -1 ? 0.22 : -0.15
      );
      hb.add(
        new THREE.BoxGeometry(0.05, 0.2, 0.018),
        innerEarMat,
        side * (side === -1 ? 0.175 : 0.195),
        side === -1 ? 0.72 : 0.77,
        side === -1 ? 0.17 : 0.105,
        side === -1 ? 0.85 : 0.32,
        0,
        side === -1 ? 0.22 : -0.15
      );
    }
  } else if (baseType === 'foxy') {
    // Tall Pointed Fox Ears + dark inner hollows + Classic Black Pirate Eyepatch over RIGHT eye (side = -1, viewer's left)!
    for (const side of [-1, 1]) {
      hb.add(
        new THREE.ConeGeometry(0.1, 0.34, 5),
        plushMat,
        side * 0.22,
        0.39,
        0,
        0,
        0,
        -side * 0.38
      );
      hb.add(
        new THREE.ConeGeometry(0.058, 0.23, 4),
        innerEarMat,
        side * 0.22,
        0.38,
        0.046,
        0,
        0,
        -side * 0.38
      );
    }
    // Eyepatch over Foxy's RIGHT eye (viewer's left: side = -1!)
    hb.add(
      new THREE.CylinderGeometry(0.096, 0.096, 0.03, 9),
      blackMat,
      -0.112,
      0.092,
      0.325,
      Math.PI / 2,
      0,
      0
    );
    hb.add(
      new THREE.TorusGeometry(0.295, 0.017, 4, 14),
      blackMat,
      0,
      0.13,
      0,
      Math.PI / 2 + 0.22,
      0,
      0
    );
  }

  hb.flushInto(head);

  // === HINGED LOWER JAW (Batched into jaw!) ===
  const jaw = new THREE.Group();
  jaw.position.set(0, baseType === 'foxy' ? -0.22 : -0.195, 0.04);
  const jb = new PartBatcher();

  if (baseType === 'chica') {
    // Classic hinged orange lower chicken beak!
    jb.add(new THREE.BoxGeometry(0.22, 0.095, 0.32), orangeBeakMat, 0, -0.045, 0.16);
    jb.add(new THREE.SphereGeometry(0.11, 7, 5), orangeBeakMat, 0, -0.045, 0.28, 0, 0, 0, 1.0, 0.45, 0.9);
  } else if (baseType === 'foxy') {
    // Foxy's long dramatic lower jaw with sharp jagged lower fangs!
    jb.add(new THREE.BoxGeometry(0.28, 0.11, 0.44), plushMat, 0, -0.06, 0.19);
    jb.add(new THREE.BoxGeometry(0.22, 0.08, 0.38), cavityMat, 0, -0.005, 0.18);
  } else {
    // Rounded chunky bear/bunny lower jaw (Freddy, Golden Freddy, Bonnie)
    jb.add(new THREE.BoxGeometry(0.35, 0.13, 0.32), plushMat, 0, -0.065, 0.12);
    jb.add(new THREE.SphereGeometry(0.175, 8, 6), plushMat, 0, -0.075, 0.22, 0, 0, 0, 1.05, 0.46, 0.72);
  }
  jb.add(new THREE.BoxGeometry(0.22, 0.07, 0.22), endoMat, 0, 0.01, 0.1);
  // Inner metallic endoskeleton lower teeth + dried dark stain along lower jaw rim
  jb.add(new THREE.BoxGeometry(0.24, 0.035, 0.06), stainMat, 0, 0.015, 0.22);
  for (let t = -2; t <= 2; t++) {
    jb.add(new THREE.BoxGeometry(0.034, 0.056, 0.028), silverMat, t * 0.052, 0.058, 0.175);
  }
  // Outer lower teeth (longer, grittier, more predatory!)
  if (baseType === 'foxy') {
    for (let t = -3; t <= 3; t++) {
      jb.add(
        new THREE.ConeGeometry(0.023, 0.112, 4),
        teethMat,
        t * 0.04,
        0.058,
        0.315
      );
    }
  } else if (baseType === 'chica') {
    for (let t = -2; t <= 2; t++) {
      jb.add(new THREE.BoxGeometry(0.036, 0.058, 0.03), teethMat, t * 0.044, 0.048, 0.245);
    }
  } else {
    // Menacing weathered animatronic lower teeth (Freddy, Golden Freddy, Bonnie)
    for (let t = -3; t <= 3; t++) {
      jb.add(new THREE.BoxGeometry(0.04, 0.068, 0.034), teethMat, t * 0.045, 0.055, 0.248);
    }
  }

  jb.flushInto(jaw);
  head.add(jaw);
  root.add(head);

  // Pose Golden Freddy slumped lifelessly sitting on the Security Office floor!
  if (isGolden) {
    leftLeg.rotation.set(-Math.PI / 2 + 0.12, 0, -0.26);
    rightLeg.rotation.set(-Math.PI / 2 + 0.12, 0, 0.26);
    leftArm.rotation.set(-0.22, 0, -0.28);
    rightArm.rotation.set(-0.35, 0, 0.26);
    head.rotation.set(0.26, -0.14, 0.44);
    jaw.rotation.x = 0.24;
    root.position.set(0, -0.78, 10.25);
    root.rotation.y = 0;
    root.visible = false;
  }

  return {
    id,
    root,
    head,
    jaw,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    pupilMats,
    pupilMeshes,
    eyeballMat,
  };
}

function isInsideOffice(x: number, z: number): boolean {
  return x > -4.45 && x < 4.45 && z > 7.55 && z < 13.95;
}

export class AnimatronicSystem {
  public rigs: Record<AnimatronicId, AnimatronicRig>;
  public goldenFreddyRig: AnimatronicRig;
  public states: Record<AnimatronicId, AnimatronicSyncState>;
  private timers: Record<AnimatronicId, number>;
  private stepCooldowns: Record<AnimatronicId, number>;
  private foxyWatchedTimer = 0;
  private doorWaitTimers: Record<AnimatronicId, number>;
  private doorBangTimers: Record<AnimatronicId, number>;
  private chaseCooldown: Record<AnimatronicId, number>;
  private returningToStage: Record<AnimatronicId, boolean>;
  private roamTimers: Record<AnimatronicId, number>;
  private hideTimers: Record<AnimatronicId, number>;
  private ambushGlobalCooldown = 42;
  private stageExitCooldown = 9;
  private staticColliders: AABB[];
  // Pre-allocated scratch buffers -> ZERO per-frame GC allocations!
  private alivePlayersBuf: PlayerSyncState[] = [];
  private freeChoicesBuf: string[] = [];

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    staticColliders: AABB[]
  ) {
    this.staticColliders = staticColliders;

    const sharedMats: SharedAnimatronicMats = {
      endoMat: new THREE.MeshLambertMaterial({ map: textures.endoMetal, color: 0x3b4049 }),
      hookMat: new THREE.MeshLambertMaterial({ map: textures.endoMetal, color: 0xdde4ee }),
      silverMat: new THREE.MeshLambertMaterial({ map: textures.endoMetal, color: 0xbac3d0 }),
      cavityMat: new THREE.MeshBasicMaterial({ color: 0x020204 }),
      teethMat: new THREE.MeshLambertMaterial({ color: 0xd4c9a8 }),
      stainMat: new THREE.MeshLambertMaterial({ color: 0x3b090b }),
      redWireMat: new THREE.MeshLambertMaterial({ color: 0x991b1b }),
      blueWireMat: new THREE.MeshLambertMaterial({ color: 0x1d4ed8 }),
      blackMat: new THREE.MeshLambertMaterial({ color: 0x0b0b0e }),
      guitarRedMat: new THREE.MeshLambertMaterial({ color: 0x9e1118 }),
      guitarTrimMat: new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }),
      orangeBeakMat: new THREE.MeshLambertMaterial({ color: 0xd96b10 }),
      cupcakePinkMat: new THREE.MeshLambertMaterial({ color: 0xe63b8c }),
      cupcakeWrapMat: new THREE.MeshLambertMaterial({ color: 0xd95f18 }),
      candleMat: new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      flameMat: new THREE.MeshBasicMaterial({ color: 0xffa61a }),
      cupcakeEyeMat: new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      chicaBibMat: new THREE.MeshLambertMaterial({ map: textures.chicaBib }),
      foxyShortsMat: new THREE.MeshLambertMaterial({ map: textures.plushTexture, color: 0x462814 }),
    };

    this.rigs = {
      freddy: createAnimatronicRig('freddy', textures, sharedMats),
      bonnie: createAnimatronicRig('bonnie', textures, sharedMats),
      chica: createAnimatronicRig('chica', textures, sharedMats),
      foxy: createAnimatronicRig('foxy', textures, sharedMats),
    };
    this.goldenFreddyRig = createAnimatronicRig('golden_freddy', textures, sharedMats);

    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      scene.add(this.rigs[ANIMATRONIC_IDS[i]].root);
    }
    scene.add(this.goldenFreddyRig.root);

    this.states = this.createInitialStates();
    this.timers = { freddy: 28, bonnie: 8, chica: 18, foxy: 24 };
    this.stepCooldowns = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.doorWaitTimers = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.doorBangTimers = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.chaseCooldown = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.returningToStage = { freddy: false, bonnie: false, chica: false, foxy: false };
    this.roamTimers = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.hideTimers = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.syncMeshesFromState(0.016, 0, null, 0, 11.4, false);
  }

  public createInitialStates(): Record<AnimatronicId, AnimatronicSyncState> {
    const mk = (id: AnimatronicId, name: string, wpId: string): AnimatronicSyncState => {
      const wp = WAYPOINTS[wpId];
      return {
        id,
        name,
        x: wp.x,
        y: wp.y,
        z: wp.z,
        yaw: wp.yaw,
        waypointId: wpId,
        targetWaypointId: wpId,
        isMoving: false,
        isChasing: false,
        chasingPlayerId: null,
        foxyStage: 0,
        isAttacking: false,
        isHiding: false,
      };
    };

    return {
      freddy: mk('freddy', 'Freddy Fazbear', 'stage_freddy'),
      bonnie: mk('bonnie', 'Bonnie', 'stage_bonnie'),
      chica: mk('chica', 'Chica', 'stage_chica'),
      foxy: mk('foxy', 'Foxy', 'pirate_cove_hidden'),
    };
  }

  public reset(nightNumber: number): void {
    this.states = this.createInitialStates();
    const speedFactor = Math.max(0.45, 1.12 - (nightNumber - 1) * 0.15);
    this.timers = {
      bonnie: 8.5 * speedFactor,
      chica: 22 * speedFactor,
      foxy: 30 * speedFactor,
      freddy: 40 * speedFactor,
    };
    this.doorWaitTimers = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.doorBangTimers = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.chaseCooldown = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.returningToStage = { freddy: false, bonnie: false, chica: false, foxy: false };
    this.roamTimers = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.hideTimers = { freddy: 0, bonnie: 0, chica: 0, foxy: 0 };
    this.ambushGlobalCooldown = 35 + Math.random() * 25;
    this.stageExitCooldown = 6 * speedFactor;
    this.foxyWatchedTimer = 0;
  }

  public notifyPirateCoveWatched(): void {
    this.foxyWatchedTimer = 7.0;
  }

  private getAnimatronicGroundY(x: number, z: number): number {
    let bestY = 0;
    for (let i = 0; i < this.staticColliders.length; i++) {
      const box = this.staticColliders[i];
      if (box.kind !== 'stage' || box.maxY === undefined) continue;
      if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) {
        if (box.maxY > bestY) bestY = box.maxY;
      }
    }
    return bestY;
  }

  private collidesAt(
    x: number,
    z: number,
    office: OfficeState,
    curX?: number,
    curZ?: number
  ): boolean {
    for (let i = 0; i < this.staticColliders.length; i++) {
      const box = this.staticColliders[i];
      // Stage & Pirate Cove platforms never trap animatronics — they walk & chase cleanly off them!
      if (box.kind === 'stage') continue;
      if (
        x + ANIMATRONIC_RADIUS > box.minX &&
        x - ANIMATRONIC_RADIUS < box.maxX &&
        z + ANIMATRONIC_RADIUS > box.minZ &&
        z - ANIMATRONIC_RADIUS < box.maxZ
      ) {
        // Overlap-escape safeguard: if already overlapping this box, allow stepping strictly outward
        if (
          curX !== undefined &&
          curZ !== undefined &&
          curX + ANIMATRONIC_RADIUS > box.minX &&
          curX - ANIMATRONIC_RADIUS < box.maxX &&
          curZ + ANIMATRONIC_RADIUS > box.minZ &&
          curZ - ANIMATRONIC_RADIUS < box.maxZ
        ) {
          const cx = (box.minX + box.maxX) * 0.5;
          const cz = (box.minZ + box.maxZ) * 0.5;
          const curDistSq = (curX - cx) * (curX - cx) + (curZ - cz) * (curZ - cz);
          const nextDistSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
          if (nextDistSq > curDistSq) continue;
        }
        return true;
      }
    }
    if (
      office.westDoorClosed &&
      !office.powerOut &&
      x + ANIMATRONIC_RADIUS > WEST_DOOR_COLLIDER.minX &&
      x - ANIMATRONIC_RADIUS < WEST_DOOR_COLLIDER.maxX &&
      z + ANIMATRONIC_RADIUS > WEST_DOOR_COLLIDER.minZ &&
      z - ANIMATRONIC_RADIUS < WEST_DOOR_COLLIDER.maxZ
    ) {
      return true;
    }
    if (
      office.eastDoorClosed &&
      !office.powerOut &&
      x + ANIMATRONIC_RADIUS > EAST_DOOR_COLLIDER.minX &&
      x - ANIMATRONIC_RADIUS < EAST_DOOR_COLLIDER.maxX &&
      z + ANIMATRONIC_RADIUS > EAST_DOOR_COLLIDER.minZ &&
      z - ANIMATRONIC_RADIUS < EAST_DOOR_COLLIDER.maxZ
    ) {
      return true;
    }
    return false;
  }

  private isWaypointOccupied(wpId: string, selfId: AnimatronicId): boolean {
    // Own stage pedestal is reserved exclusively for that animatronic
    if (wpId === getOwnStageWaypoint(selfId)) return false;
    const wp = WAYPOINTS[wpId];
    if (!wp) return false;
    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      const otherId = ANIMATRONIC_IDS[i];
      if (otherId === selfId) continue;
      const ost = this.states[otherId];
      if (ost.waypointId === wpId || ost.targetWaypointId === wpId) return true;
      if (Math.hypot(ost.x - wp.x, ost.z - wp.z) < 2.15) return true;
    }
    return false;
  }

  private countActiveMovers(): number {
    let count = 0;
    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      const st = this.states[ANIMATRONIC_IDS[i]];
      if (st.isMoving || st.isChasing) count++;
    }
    return count;
  }

  private countOffStage(): number {
    let count = 0;
    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      const st = this.states[ANIMATRONIC_IDS[i]];
      if (!isStageWaypoint(st.waypointId)) count++;
    }
    return count;
  }

  private canStartNewMove(id: AnimatronicId, office: OfficeState): boolean {
    const st = this.states[id];
    const activeMovers = this.countActiveMovers();

    // Always allow an animatronic that is actively returning to the Show Stage to step home cleanly
    if (this.returningToStage[id]) {
      return activeMovers < 2;
    }

    if (activeMovers >= 2) return false;

    if (activeMovers === 1) {
      const secondMoverChance = Math.min(
        0.48,
        0.18 + (office.nightNumber - 1) * 0.06 + office.hour * 0.04
      );
      if (Math.random() > secondMoverChance) return false;
    }

    if (isStageWaypoint(st.waypointId)) {
      if (this.stageExitCooldown > 0) return false;
      const offStage = this.countOffStage();
      const maxOffStage = office.hour >= 3 || office.nightNumber >= 3 ? 3 : 2;
      if (offStage >= maxOffStage) return false;
    }

    return true;
  }

  private findClosestWaypointId(x: number, z: number, id: AnimatronicId): string {
    const candidates =
      id === 'foxy'
        ? ['west_hall_entry', 'pirate_cove_hidden']
        : id === 'bonnie'
        ? ['dining_west', 'west_hall_entry', 'west_hall_mid', 'west_door_outside']
        : ['dining_east', 'east_hall_entry', 'east_hall_mid', 'east_door_outside'];

    let bestId = candidates[0];
    let bestD = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const cid = candidates[i];
      if (this.isWaypointOccupied(cid, id)) continue;
      const wp = WAYPOINTS[cid];
      const d = Math.hypot(wp.x - x, wp.z - z);
      if (d < bestD) {
        bestD = d;
        bestId = cid;
      }
    }
    return bestId;
  }

  private isDoorBlockingTarget(
    animX: number,
    animZ: number,
    targetX: number,
    targetZ: number,
    office: OfficeState
  ): boolean {
    const targetInOffice = isInsideOffice(targetX, targetZ);
    const animInOffice = isInsideOffice(animX, animZ);
    if (!targetInOffice || animInOffice) return false;
    if (office.powerOut) return false;

    if (animX <= -4.3 && office.westDoorClosed) return true;
    if (animX >= 4.3 && office.eastDoorClosed) return true;
    if (office.westDoorClosed && office.eastDoorClosed) return true;
    return false;
  }

  private chooseSmartNextWaypoint(
    id: AnimatronicId,
    choices: string[],
    alivePlayers: PlayerSyncState[],
    office: OfficeState
  ): string | null {
    this.freeChoicesBuf.length = 0;
    for (let i = 0; i < choices.length; i++) {
      const c = choices[i];
      if (!this.isWaypointOccupied(c, id)) {
        this.freeChoicesBuf.push(c);
      }
    }

    if (this.freeChoicesBuf.length === 0) return null;
    if (this.freeChoicesBuf.length === 1) return this.freeChoicesBuf[0];

    const ownStage = getOwnStageWaypoint(id);
    const wantsStage = this.returningToStage[id];

    let bestChoice = this.freeChoicesBuf[0];
    let bestScore = -Infinity;

    for (let i = 0; i < this.freeChoicesBuf.length; i++) {
      const c = this.freeChoicesBuf[i];
      const wp = WAYPOINTS[c];

      if (wantsStage) {
        // Walk deliberately NORTH (-Z) all the way back to the Show Stage pedestal!
        let score = -wp.z * 1.15 + Math.random() * 1.2;
        if (c === ownStage) score += 100;
        else if (c === 'stage_exit') score += 45;
        if (score > bestScore) {
          bestScore = score;
          bestChoice = c;
        }
        continue;
      }

      // Outbound patrol: only occasionally slip into dark alleys when ambush cooldown is ready
      let score = wp.z * 0.4 + Math.random() * 5.2;
      if (c === ownStage) score -= 22;
      if (wp.isAmbushSpot && this.ambushGlobalCooldown <= 0 && !this.hasAnyHidingAnimatronic()) {
        score += 0.4;
      }

      if (c === 'west_door_outside' && !office.westDoorClosed) score += 6.5;
      if (c === 'east_door_outside' && !office.eastDoorClosed) score += 6.5;
      if (c === 'west_door_outside' && office.westDoorClosed) score -= 2.5;
      if (c === 'east_door_outside' && office.eastDoorClosed) score -= 2.5;

      for (let j = 0; j < alivePlayers.length; j++) {
        const pl = alivePlayers[j];
        const d = Math.hypot(wp.x - pl.x, wp.z - pl.z);
        if (d < 10) score += (10 - d) * 0.55;
      }

      if (score > bestScore) {
        bestScore = score;
        bestChoice = c;
      }
    }

    return bestChoice;
  }

  private hasAnyHidingAnimatronic(): boolean {
    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      if (this.states[ANIMATRONIC_IDS[i]].isHiding) return true;
    }
    return false;
  }

  private applySeparation(dt: number, office: OfficeState): void {
    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      const idA = ANIMATRONIC_IDS[i];
      const a = this.states[idA];
      if (isStageWaypoint(a.waypointId) && !a.isMoving) continue;

      for (let j = i + 1; j < ANIMATRONIC_IDS.length; j++) {
        const idB = ANIMATRONIC_IDS[j];
        const b = this.states[idB];
        if (isStageWaypoint(b.waypointId) && !b.isMoving) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < MIN_SEPARATION_DIST) {
          const push = (MIN_SEPARATION_DIST - dist) * Math.min(1, dt * 6) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          if (!this.collidesAt(a.x - nx * push, a.z - nz * push, office)) {
            a.x -= nx * push;
            a.z -= nz * push;
          }
          if (!this.collidesAt(b.x + nx * push, b.z + nz * push, office)) {
            b.x += nx * push;
            b.z += nz * push;
          }
        }
      }
    }
  }

  public updateHostAI(
    dt: number,
    office: OfficeState,
    players: Record<string, PlayerSyncState>,
    onSoundEvent: (sound: string, x?: number, z?: number) => void,
    onFoxyDrainPower: (amount: number) => void
  ): void {
    if (this.foxyWatchedTimer > 0) {
      this.foxyWatchedTimer = Math.max(0, this.foxyWatchedTimer - dt);
    }
    if (this.stageExitCooldown > 0) {
      this.stageExitCooldown = Math.max(0, this.stageExitCooldown - dt);
    }
    if (this.ambushGlobalCooldown > 0) {
      this.ambushGlobalCooldown = Math.max(0, this.ambushGlobalCooldown - dt);
    }

    this.alivePlayersBuf.length = 0;
    for (const key in players) {
      const p = players[key];
      if (p && p.alive) {
        this.alivePlayersBuf.push(p);
      }
    }

    const nightScale = 1 + (office.nightNumber - 1) * 0.28 + office.hour * 0.14;

    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      const id = ANIMATRONIC_IDS[i];
      const st = this.states[id];
      if (this.chaseCooldown[id] > 0) {
        this.chaseCooldown[id] = Math.max(0, this.chaseCooldown[id] - dt);
      }

      // Night progression gates: Foxy stays hidden on Night 1 (leaves Night 2+); Freddy stays on Stage until Night 5!
      if (id === 'foxy' && office.nightNumber < 2) {
        continue;
      }
      if (id === 'freddy' && office.nightNumber < 5 && !office.powerOut) {
        continue;
      }

      // Track how long Freddy/Bonnie/Chica have been roaming off-stage so they cycle back to Show Stage!
      if (id !== 'foxy') {
        if (!isStageWaypoint(st.waypointId)) {
          this.roamTimers[id] += dt;
          if (this.roamTimers[id] > 42 && !st.isChasing && !st.isAttacking && !this.returningToStage[id]) {
            this.returningToStage[id] = true;
          }
        } else {
          this.roamTimers[id] = 0;
          this.returningToStage[id] = false;
        }
      }

      // === DARK ALLEY AMBUSH LOGIC: Hiding silently in shadows waiting to lunge at passing players! ===
      if (st.isHiding) {
        this.hideTimers[id] -= dt;
        // Face slowly toward the nearest passing player so they stare straight out of the dark alley!
        let ambushVictim: PlayerSyncState | null = null;
        let victimDist = 6.2;
        for (let pIdx = 0; pIdx < this.alivePlayersBuf.length; pIdx++) {
          const pl = this.alivePlayersBuf[pIdx];
          if (this.isDoorBlockingTarget(st.x, st.z, pl.x, pl.z, office)) continue;
          const d = Math.hypot(pl.x - st.x, pl.z - st.z);
          if (d < 11.5) {
            st.yaw = Math.atan2(pl.x - st.x, pl.z - st.z);
          }
          if (d < victimDist) {
            victimDist = d;
            ambushVictim = pl;
          }
        }

        if (ambushVictim) {
          // SURPRISE AMBUSH! Lunge violently out of the dark corner!
          st.isHiding = false;
          this.hideTimers[id] = 0;
          this.ambushGlobalCooldown = 65 + Math.random() * 45;
          st.isChasing = true;
          st.isAttacking = true;
          st.isMoving = true;
          st.chasingPlayerId = ambushVictim.id;
          this.returningToStage[id] = false;
          onSoundEvent('ambush_sting', st.x, st.z);
          if (id === 'freddy') onSoundEvent('freddy_laugh', st.x, st.z);
        } else if (this.hideTimers[id] <= 0) {
          // Nobody walked past — leave the ambush spot and resume patrol
          st.isHiding = false;
          this.ambushGlobalCooldown = 55 + Math.random() * 40;
          this.timers[id] = 1.5;
        } else {
          continue;
        }
      }

      // === OFF-STAGE PLAYER FACING: Prevent Bonnie & others from ever standing awkwardly with their back turned! ===
      if (!st.isMoving && !st.isChasing && !isStageWaypoint(st.waypointId) && this.alivePlayersBuf.length > 0) {
        let nearestP: PlayerSyncState | null = null;
        let nearestD = 11.0;
        for (let pIdx = 0; pIdx < this.alivePlayersBuf.length; pIdx++) {
          const pl = this.alivePlayersBuf[pIdx];
          const d = Math.hypot(pl.x - st.x, pl.z - st.z);
          if (d < nearestD) {
            nearestD = d;
            nearestP = pl;
          }
        }
        if (nearestP) {
          st.yaw = Math.atan2(nearestP.x - st.x, nearestP.z - st.z);
        }
      }

      // === CHASE TRIGGER RULE (Host + ALL connected multiplayer players equally!) ===
      // Note: When Foxy is sprinting back home to Pirate Cove (returningToStage), he ignores distractions and heads straight back.
      if (
        st.isMoving &&
        !st.isChasing &&
        !(id === 'foxy' && this.returningToStage.foxy) &&
        this.chaseCooldown[id] <= 0 &&
        this.alivePlayersBuf.length > 0
      ) {
        let closestPlayer: PlayerSyncState | null = null;
        let closestDist = CHASE_DETECT_RADIUS;

        for (let pIdx = 0; pIdx < this.alivePlayersBuf.length; pIdx++) {
          const pl = this.alivePlayersBuf[pIdx];
          if (this.isDoorBlockingTarget(st.x, st.z, pl.x, pl.z, office)) continue;
          const d = Math.hypot(pl.x - st.x, pl.z - st.z);
          if (d < closestDist) {
            closestDist = d;
            closestPlayer = pl;
          }
        }

        if (closestPlayer) {
          st.isHiding = false;
          st.isChasing = true;
          st.isAttacking = true;
          st.chasingPlayerId = closestPlayer.id;
          this.returningToStage[id] = false;
          onSoundEvent('chase_alert', st.x, st.z);
          if (id === 'freddy') onSoundEvent('freddy_laugh', st.x, st.z);
        }
      }

      // === ACTIVE CHASE BEHAVIOR ===
      if (st.isChasing) {
        let target = st.chasingPlayerId ? players[st.chasingPlayerId] : null;
        if (!target || !target.alive) {
          target = null;
          let bestD = 12;
          for (let pIdx = 0; pIdx < this.alivePlayersBuf.length; pIdx++) {
            const pl = this.alivePlayersBuf[pIdx];
            if (this.isDoorBlockingTarget(st.x, st.z, pl.x, pl.z, office)) continue;
            const d = Math.hypot(pl.x - st.x, pl.z - st.z);
            if (d < bestD) {
              bestD = d;
              target = pl;
            }
          }
          st.chasingPlayerId = target ? target.id : null;
        } else {
          const curDist = Math.hypot(target.x - st.x, target.z - st.z);
          for (let pIdx = 0; pIdx < this.alivePlayersBuf.length; pIdx++) {
            const pl = this.alivePlayersBuf[pIdx];
            if (pl.id === target.id) continue;
            if (this.isDoorBlockingTarget(st.x, st.z, pl.x, pl.z, office)) continue;
            const d = Math.hypot(pl.x - st.x, pl.z - st.z);
            if (d < curDist - 2.2) {
              target = pl;
              st.chasingPlayerId = pl.id;
              break;
            }
          }
        }

        if (!target) {
          st.isChasing = false;
          st.isAttacking = false;
          st.chasingPlayerId = null;
          this.returningToStage[id] = true;
          if (id === 'foxy') {
            // Foxy never idles in the hallway — run straight back to Pirate Cove!
            st.foxyStage = 0;
            this.chaseCooldown.foxy = 12;
            st.targetWaypointId = st.z > -1.5 ? 'west_hall_entry' : 'pirate_cove_out';
            st.isMoving = true;
          } else {
            st.isMoving = false;
            st.waypointId = this.findClosestWaypointId(st.x, st.z, id);
            st.targetWaypointId = st.waypointId;
          }
          continue;
        }

        if (this.isDoorBlockingTarget(st.x, st.z, target.x, target.z, office)) {
          const isWestSide = st.x < 0;
          const doorX = isWestSide ? -5.35 : 5.35;
          const doorZ = 9.4;
          const distToDoor = Math.hypot(doorX - st.x, doorZ - st.z);

          if (distToDoor < 1.85) {
            onSoundEvent(
              id === 'foxy' ? 'foxy_knock' : isWestSide ? 'door_bang_west' : 'door_bang_east',
              st.x,
              st.z
            );
            if (id === 'foxy') onFoxyDrainPower(2);

            st.isChasing = false;
            st.isAttacking = false;
            st.chasingPlayerId = null;
            this.chaseCooldown[id] = 12.0;

            if (id === 'foxy') {
              // Bang on the closed door and immediately run straight back to Pirate Cove!
              st.foxyStage = 0;
              this.returningToStage.foxy = true;
              st.waypointId = 'west_door_outside';
              st.targetWaypointId = 'west_hall_entry';
              st.isMoving = true;
            } else {
              // Bang once more outside closed door, then march ALL THE WAY BACK to the Show Stage!
              st.waypointId = isWestSide ? 'west_door_outside' : 'east_door_outside';
              st.targetWaypointId = st.waypointId;
              st.isMoving = false;
              this.returningToStage[id] = true;
              this.doorWaitTimers[id] = 2.4;
              this.doorBangTimers[id] = 1.15;
            }
            continue;
          }
        }

        let goalX = target.x;
        let goalZ = target.z;
        const targetInOffice = isInsideOffice(target.x, target.z);
        const animInOffice = isInsideOffice(st.x, st.z);

        if (targetInOffice && !animInOffice) {
          const preferWest =
            (!office.westDoorClosed && (st.x < 0 || office.eastDoorClosed)) ||
            (office.westDoorClosed && office.eastDoorClosed && st.x < 0);
          const hallX = preferWest ? -6.5 : 6.5;

          if (st.z < -1.5) {
            goalX = hallX;
            goalZ = -1.0;
          } else if (Math.abs(st.z - 9.4) > 1.0 && Math.abs(st.x) > 4.4) {
            goalX = hallX;
            goalZ = 9.4;
          } else {
            goalX = target.x;
            goalZ = target.z;
          }
        } else if (st.z < -2.2 && target.z > -1.0 && Math.abs(st.x) < 4.4) {
          goalX = target.x < 0 ? -6.5 : 6.5;
          goalZ = -1.2;
        }

        const dx = goalX - st.x;
        const dz = goalZ - st.z;
        const dist = Math.hypot(dx, dz);
        const chaseSpeed = ANIMATRONIC_CHASE_SPEEDS[id];

        if (dist > 0.15) {
          const vx = (dx / dist) * chaseSpeed * dt;
          const vz = (dz / dist) * chaseSpeed * dt;

          let moved = false;
          if (!this.collidesAt(st.x + vx, st.z, office, st.x, st.z)) {
            st.x += vx;
            moved = true;
          }
          if (!this.collidesAt(st.x, st.z + vz, office, st.x, st.z)) {
            st.z += vz;
            moved = true;
          }
          if (!moved) {
            const perpX = (-dz / dist) * chaseSpeed * dt;
            const perpZ = (dx / dist) * chaseSpeed * dt;
            if (!this.collidesAt(st.x + perpX, st.z + perpZ, office, st.x, st.z)) {
              st.x += perpX;
              st.z += perpZ;
            } else if (!this.collidesAt(st.x - perpX, st.z - perpZ, office, st.x, st.z)) {
              st.x -= perpX;
              st.z -= perpZ;
            }
          }

          const targetGroundY = this.getAnimatronicGroundY(st.x, st.z);
          st.y = THREE.MathUtils.lerp(st.y, targetGroundY, Math.min(1, dt * 10));
          st.yaw = Math.atan2(dx, dz);

          this.stepCooldowns[id] -= dt;
          if (this.stepCooldowns[id] <= 0) {
            this.stepCooldowns[id] = Math.max(0.2, 1.55 / chaseSpeed);
            onSoundEvent('step', st.x, st.z);
          }
        }
        continue;
      }

      // === STANDARD WAYPOINT MOVEMENT ===
      if (st.isMoving && st.targetWaypointId !== st.waypointId) {
        const target = WAYPOINTS[st.targetWaypointId];
        const dx = target.x - st.x;
        const dz = target.z - st.z;
        const dist = Math.hypot(dx, dz);

        const moveSpeed =
          id === 'foxy' && (st.foxyStage >= 3 || this.returningToStage.foxy)
            ? ANIMATRONIC_CHASE_SPEEDS.foxy + 1.0
            : this.returningToStage[id]
            ? ANIMATRONIC_PATROL_SPEEDS[id] * 1.18
            : ANIMATRONIC_PATROL_SPEEDS[id];

        if (dist <= moveSpeed * dt + 0.08) {
          st.x = target.x;
          st.y = target.y;
          st.z = target.z;
          st.yaw = target.yaw;
          st.waypointId = st.targetWaypointId;
          st.isMoving = false;

          // Reached home pedestal on Show Stage -> rest cleanly before next patrol!
          if (st.waypointId === getOwnStageWaypoint(id) && id !== 'foxy') {
            this.returningToStage[id] = false;
            this.roamTimers[id] = 0;
            this.timers[id] = (20 + Math.random() * 12) / Math.sqrt(nightScale);
            continue;
          }

          // Foxy non-stop hallway sprint & non-stop retreat back to Pirate Cove (NEVER pauses in corridor!)
          if (id === 'foxy') {
            if (this.returningToStage.foxy) {
              if (st.waypointId === 'west_door_outside') {
                st.targetWaypointId = 'west_hall_entry';
                st.isMoving = true;
              } else if (st.waypointId === 'west_hall_entry') {
                st.targetWaypointId = 'pirate_cove_out';
                st.isMoving = true;
              } else if (st.waypointId === 'pirate_cove_out') {
                st.targetWaypointId = 'pirate_cove_hidden';
                st.isMoving = true;
              } else if (st.waypointId === 'pirate_cove_hidden') {
                this.returningToStage.foxy = false;
                st.foxyStage = 0;
                st.isAttacking = false;
                this.timers.foxy = (20 + Math.random() * 8) / Math.sqrt(nightScale);
              } else {
                st.targetWaypointId = 'pirate_cove_hidden';
                st.isMoving = true;
              }
              continue;
            }

            if (st.waypointId === 'west_hall_entry' && st.foxyStage >= 3) {
              // Sprint straight down the West Hall to the office door with ZERO stop!
              st.targetWaypointId = 'west_door_outside';
              st.isMoving = true;
              continue;
            }

            if (st.waypointId === 'west_door_outside') {
              if (office.westDoorClosed && !office.powerOut) {
                onSoundEvent('foxy_knock', st.x, st.z);
                onFoxyDrainPower(2);
                st.foxyStage = 0;
                st.isAttacking = false;
                this.chaseCooldown.foxy = 12;
                this.returningToStage.foxy = true;
                st.targetWaypointId = 'west_hall_entry';
                st.isMoving = true;
              } else {
                st.targetWaypointId = 'office_center';
                st.isMoving = true;
                st.isAttacking = true;
              }
              continue;
            }
          }

          if (
            st.waypointId === 'west_door_outside' ||
            st.waypointId === 'east_door_outside'
          ) {
            const isWest = st.waypointId === 'west_door_outside';
            const doorClosed = isWest
              ? office.westDoorClosed && !office.powerOut
              : office.eastDoorClosed && !office.powerOut;
            this.doorWaitTimers[id] = 3.4 + Math.random() * 1.8;
            if (doorClosed) {
              onSoundEvent(isWest ? 'door_bang_west' : 'door_bang_east', st.x, st.z);
              this.doorBangTimers[id] = 1.6 + Math.random() * 0.7;
            } else {
              this.doorBangTimers[id] = 1.3;
            }
          } else if (st.waypointId === 'office_center') {
            st.isAttacking = true;
            this.doorWaitTimers[id] = 4.6;
          } else if (this.returningToStage[id]) {
            // Short pause between steps on the way back to the Show Stage!
            this.timers[id] = 1.1 + Math.random() * 1.0;
          } else if (
            id !== 'foxy' &&
            target.isAmbushSpot &&
            this.ambushGlobalCooldown <= 0 &&
            !this.hasAnyHidingAnimatronic() &&
            Math.random() < 0.18
          ) {
            // Occasionally crouch silently inside this dark alley/corner to surprise a passing player!
            st.isHiding = true;
            this.hideTimers[id] = 18 + Math.random() * 12;
            this.ambushGlobalCooldown = 65 + Math.random() * 45;
          }
        } else {
          const step = moveSpeed * dt;
          st.x += (dx / dist) * step;
          st.z += (dz / dist) * step;
          st.y = THREE.MathUtils.lerp(st.y, target.y, Math.min(1, dt * 6));
          st.yaw = Math.atan2(dx, dz);

          this.stepCooldowns[id] -= dt;
          if (this.stepCooldowns[id] <= 0) {
            this.stepCooldowns[id] = id === 'foxy' && st.foxyStage >= 3 ? 0.21 : 0.56;
            onSoundEvent('step', st.x, st.z);
          }
        }
        continue;
      }

      // === DOOR WAITING, BANGING ON CLOSED DOORS, & RETURNING TO SHOW STAGE ===
      if (st.waypointId === 'west_door_outside' || st.waypointId === 'east_door_outside') {
        const isWest = st.waypointId === 'west_door_outside';
        const doorClosed = isWest
          ? office.westDoorClosed && !office.powerOut
          : office.eastDoorClosed && !office.powerOut;

        if (doorClosed) {
          this.doorBangTimers[id] -= dt;
          if (this.doorBangTimers[id] <= 0) {
            onSoundEvent(isWest ? 'door_bang_west' : 'door_bang_east', st.x, st.z);
            this.doorBangTimers[id] = 1.8 + Math.random() * 1.0;
          }
        }

        this.doorWaitTimers[id] -= dt;
        if (this.doorWaitTimers[id] <= 0) {
          if (!doorClosed) {
            if (!this.isWaypointOccupied('office_center', id)) {
              st.targetWaypointId = 'office_center';
              st.isMoving = true;
              st.isAttacking = true;
              if (id === 'freddy') onSoundEvent('freddy_laugh', st.x, st.z);
            } else {
              this.doorWaitTimers[id] = 2.0;
            }
          } else {
            // Door held firm! Give one last loud bang, then head ALL THE WAY BACK to the Show Stage!
            onSoundEvent(isWest ? 'door_bang_west' : 'door_bang_east', st.x, st.z);
            this.returningToStage[id] = true;
            this.chaseCooldown[id] = 9.0;
            const retreatCandidates =
              id === 'bonnie'
                ? ['west_hall_entry', 'dining_west']
                : ['east_hall_entry', 'dining_east'];
            const retreatWp =
              retreatCandidates.find((c) => !this.isWaypointOccupied(c, id)) ??
              retreatCandidates[0];
            st.targetWaypointId = retreatWp;
            st.isMoving = true;
            st.isAttacking = false;
          }
        }
        continue;
      }

      if (st.waypointId === 'office_center') {
        this.doorWaitTimers[id] -= dt;
        if (this.doorWaitTimers[id] <= 0) {
          st.isAttacking = false;
          if (id === 'foxy') {
            st.foxyStage = 0;
            this.returningToStage.foxy = true;
            this.chaseCooldown.foxy = 12;
            st.targetWaypointId = 'west_hall_entry';
          } else if (id === 'bonnie') {
            this.returningToStage[id] = true;
            st.targetWaypointId = 'west_hall_entry';
          } else {
            this.returningToStage[id] = true;
            st.targetWaypointId = 'east_hall_entry';
          }
          st.isMoving = true;
        }
        continue;
      }

      // === FOXY PIRATE COVE LOGIC ===
      if (id === 'foxy') {
        // Safety safeguard: Foxy can NEVER stand idle outside Pirate Cove!
        if (
          st.waypointId !== 'pirate_cove_hidden' &&
          st.waypointId !== 'pirate_cove_peek' &&
          st.waypointId !== 'pirate_cove_out'
        ) {
          if (st.foxyStage >= 3 && !this.returningToStage.foxy) {
            st.targetWaypointId = 'west_door_outside';
          } else {
            this.returningToStage.foxy = true;
            st.foxyStage = 0;
            st.targetWaypointId = st.waypointId === 'west_hall_entry' ? 'pirate_cove_out' : 'west_hall_entry';
          }
          st.isMoving = true;
          continue;
        }

        if (this.foxyWatchedTimer > 0) continue;
        this.timers.foxy -= dt;
        if (this.timers.foxy <= 0) {
          if (!this.canStartNewMove('foxy', office)) {
            this.timers.foxy = 3.5;
            continue;
          }
          this.timers.foxy = (13 + Math.random() * 6) / Math.sqrt(nightScale);
          if (st.foxyStage === 0) {
            st.foxyStage = 1;
            st.targetWaypointId = 'pirate_cove_peek';
            st.isMoving = true;
            this.stageExitCooldown = 14 + Math.random() * 6;
          } else if (st.foxyStage === 1) {
            st.foxyStage = 2;
            st.targetWaypointId = 'pirate_cove_out';
            st.isMoving = true;
          } else if (st.foxyStage === 2) {
            // Launch full-speed sprint straight down the West Hall to the office door!
            st.foxyStage = 3;
            this.returningToStage.foxy = false;
            st.targetWaypointId = 'west_hall_entry';
            st.isMoving = true;
            onSoundEvent('step', st.x, st.z);
          }
        }
        continue;
      }

      // === STAGGERED PATROL & STAGE-RETURN DECISIONS FOR FREDDY, BONNIE, CHICA ===
      if (id === 'freddy' && office.nightNumber < 5 && !office.powerOut) {
        continue;
      }

      this.timers[id] -= dt;
      if (this.timers[id] <= 0) {
        if (!this.canStartNewMove(id, office)) {
          this.timers[id] = 2.8 + Math.random() * 2.5;
          continue;
        }

        const baseInterval = this.returningToStage[id]
          ? 2.2
          : id === 'bonnie'
          ? 8.5
          : id === 'chica'
          ? 10.5
          : 12.5;
        this.timers[id] =
          (baseInterval + Math.random() * (this.returningToStage[id] ? 1.5 : 5.0)) /
          Math.sqrt(nightScale);

        const currentWp = WAYPOINTS[st.waypointId];
        const choices = currentWp?.next[id] ?? [];
        if (choices.length > 0) {
          const nextWp = this.chooseSmartNextWaypoint(id, choices, this.alivePlayersBuf, office);
          if (nextWp) {
            if (isStageWaypoint(st.waypointId)) {
              this.stageExitCooldown = 15 + Math.random() * 7;
            }
            st.targetWaypointId = nextWp;
            st.isMoving = true;
            if (id === 'freddy' && !this.returningToStage[id]) {
              onSoundEvent('freddy_laugh', st.x, st.z);
            }
          }
        }
      }
    }

    this.applySeparation(dt, office);
  }

  public applyRemoteStates(remote: Record<AnimatronicId, AnimatronicSyncState>): void {
    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      const id = ANIMATRONIC_IDS[i];
      const r = remote[id];
      if (r) {
        const dst = this.states[id];
        dst.x = r.x;
        dst.y = r.y;
        dst.z = r.z;
        dst.yaw = r.yaw;
        dst.waypointId = r.waypointId;
        dst.targetWaypointId = r.targetWaypointId;
        dst.isMoving = r.isMoving;
        dst.isChasing = r.isChasing;
        dst.chasingPlayerId = r.chasingPlayerId;
        dst.foxyStage = r.foxyStage;
        dst.isAttacking = r.isAttacking;
        dst.isHiding = !!r.isHiding;
      }
    }
  }

  public syncMeshesFromState(
    dt: number,
    elapsed: number,
    jumpscareId: JumpscareSourceId | null = null,
    localPlayerX = 0,
    localPlayerZ = 11.4,
    goldenFreddyActive = false
  ): void {
    // Sync ultra-rare Golden Freddy sitting slumped in the Security Office!
    const gfRig = this.goldenFreddyRig;
    if (jumpscareId === 'golden_freddy') {
      gfRig.root.visible = true;
      gfRig.jaw.rotation.x = 0.65 + Math.sin(elapsed * 55) * 0.25;
      gfRig.head.rotation.set(0, 0, (Math.random() - 0.5) * 0.34);
      for (let p = 0; p < gfRig.pupilMats.length; p++) {
        gfRig.pupilMats[p].color.setHex(Math.sin(elapsed * 50) > 0 ? 0xffffff : 0x040406);
      }
    } else if (goldenFreddyActive) {
      gfRig.root.visible = true;
      gfRig.root.position.set(0, -0.78, 10.25);
      gfRig.root.rotation.set(0, 0, 0);
      const twitch = Math.sin(elapsed * 7.5) > 0.94 ? (Math.random() - 0.5) * 0.34 : 0;
      gfRig.head.rotation.set(0.26, -0.14, 0.44 + twitch);
      gfRig.jaw.rotation.x = 0.26 + (twitch !== 0 ? 0.24 : 0);
      const eerieGlint = Math.sin(elapsed * 19) > 0.9 ? 0xffffff : 0x050507;
      for (let p = 0; p < gfRig.pupilMats.length; p++) {
        gfRig.pupilMats[p].color.setHex(eerieGlint);
      }
    } else {
      gfRig.root.visible = false;
    }

    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      const id = ANIMATRONIC_IDS[i];
      const st = this.states[id];
      const rig = this.rigs[id];
      const offStage = !isStageWaypoint(st.waypointId);
      const dPlayer = Math.hypot(localPlayerX - st.x, localPlayerZ - st.z);
      // Uncanny FNAF 1 dread stare: even when looming or stalking off-stage near you,
      // their eyes periodically go completely hollow pitch-black with tiny glowing pinpricks!
      const eerieStarePulse =
        offStage && dPlayer < 13 && Math.sin(elapsed * 1.45 + i * 2.1) > 0.25;
      const horrorEyes =
        st.isChasing || st.isHiding || jumpscareId === id || eerieStarePulse;

      if (rig.eyeballMat) {
        rig.eyeballMat.color.setHex(horrorEyes ? 0x020204 : 0xd9cdb8);
      }
      const eyeColor =
        jumpscareId === id || st.isChasing
          ? Math.sin(elapsed * 26 + i) > 0.2
            ? 0xff1111
            : 0xffffff
          : st.isHiding
          ? Math.sin(elapsed * 11 + i) > 0.4
            ? 0xff1e1e
            : 0xffffff
          : eerieStarePulse
          ? 0xffffff
          : id === 'freddy'
          ? 0x60a5fa
          : id === 'bonnie'
          ? 0xf43f5e
          : id === 'chica'
          ? 0xe879f9
          : 0xfacc15;
      const pupilScale = horrorEyes ? 0.48 : 0.92;
      for (let p = 0; p < rig.pupilMats.length; p++) {
        rig.pupilMats[p].color.setHex(eyeColor);
        rig.pupilMeshes[p].scale.set(pupilScale, pupilScale, 0.45);
      }

      if (jumpscareId === id) {
        rig.jaw.rotation.x = 0.78 + Math.sin(elapsed * 68) * 0.26;
        rig.leftArm.rotation.set(-2.05, 0, 0.34);
        rig.rightArm.rotation.set(-2.05, 0, -0.34);
        rig.head.rotation.z = (Math.random() - 0.5) * 0.58;
        rig.head.rotation.x = -0.1;
        continue;
      }

      const targetY = st.isHiding ? st.y - 0.2 : st.y;
      rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, st.x, 14, dt);
      rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, targetY, 12, dt);
      rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, st.z, 14, dt);

      let angleDiff = st.yaw - rig.root.rotation.y;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      rig.root.rotation.y += angleDiff * Math.min(1, dt * 11);

      // Predatory forward torso lean: hunches aggressively toward prey when chasing, hiding, or looming off-stage!
      const isFrenziedChase =
        st.isChasing || (id === 'foxy' && st.foxyStage >= 3 && st.isMoving);
      const targetBodyLean = isFrenziedChase
        ? 0.2
        : st.isHiding
        ? 0.28
        : st.isMoving
        ? 0.11
        : offStage
        ? 0.1
        : 0.02;
      rig.root.rotation.x = THREE.MathUtils.damp(
        rig.root.rotation.x,
        targetBodyLean,
        9,
        dt
      );

      // Deterministic erratic servo-glitch spike per animatronic (feels genuinely haunted & broken!)
      const glitchWave =
        Math.sin(elapsed * 4.7 + i * 2.3) * Math.sin(elapsed * 13.1 + i * 4.1);
      const hardSnap = glitchWave > 0.82 ? Math.sign(Math.sin(elapsed * 19.3 + i)) : 0;

      if (isFrenziedChase) {
        // TERRIFYING FRENZIED CHASE: Hunched sprint, violent crooked neck snaps, wide unhinged jaw & clawing arms!
        const freq = 15.4 + (ANIMATRONIC_CHASE_SPEEDS[id] - 4.5) * 2.6;
        const swing = Math.sin(elapsed * freq) * 1.0;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = -1.68 + Math.sin(elapsed * freq * 1.15) * 0.34;
        rig.rightArm.rotation.x = -1.62 - Math.cos(elapsed * freq * 1.15) * 0.36;
        rig.leftArm.rotation.z = 0.28 + hardSnap * 0.22;
        rig.rightArm.rotation.z = -0.28 - hardSnap * 0.22;
        // Uncanny crooked head violently jolting sideways while locking eyes on victim!
        rig.head.rotation.z = Math.sin(elapsed * freq * 0.72) * 0.3 + hardSnap * 0.48;
        rig.head.rotation.x = 0.08 + (hardSnap !== 0 ? -0.18 : 0);
        rig.head.rotation.y = hardSnap * 0.26;
        rig.jaw.rotation.x =
          (id === 'foxy' ? 0.72 : 0.58) +
          Math.abs(Math.sin(elapsed * freq * 1.25)) * 0.3;
      } else if (st.isHiding) {
        // CREEPY DARK-ALLEY AMBUSH POSE: Deeply hunched, clawed arms poised to lunge, broken sideways neck tilt, jaw trembling!
        rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, -0.38, 8, dt);
        rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0.28, 8, dt);
        rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -1.22, 7, dt);
        rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -1.14, 7, dt);
        rig.leftArm.rotation.z = 0.32;
        rig.rightArm.rotation.z = -0.32;
        const tremor = Math.sin(elapsed * 32 + i) * 0.055;
        rig.head.rotation.x = 0.14;
        rig.head.rotation.y = Math.sin(elapsed * 1.1 + i) * 0.14;
        rig.head.rotation.z = (i % 2 === 0 ? 0.52 : -0.52) + tremor + hardSnap * 0.2;
        rig.jaw.rotation.x = 0.46 + Math.abs(Math.sin(elapsed * 18 + i)) * 0.16;
      } else if (st.isMoving) {
        // BIZARRE MECHANICAL LIMP WALK: Asymmetric stalking gait, dragging arms & sudden crooked head snaps!
        const freq = 6.8;
        const swing = Math.sin(elapsed * freq) * 0.5;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing * 0.8;
        const leftRest =
          id === 'chica' ? -0.82 : id === 'freddy' ? -0.72 : id === 'foxy' ? -0.68 : -0.5;
        const rightRest = id === 'bonnie' ? -0.72 : -0.3;
        rig.leftArm.rotation.x = -swing * 0.42 + leftRest + hardSnap * 0.26;
        rig.rightArm.rotation.x = swing * 0.48 + rightRest - hardSnap * 0.24;
        rig.leftArm.rotation.z = 0.16;
        rig.rightArm.rotation.z = -0.18;
        rig.head.rotation.z = Math.sin(elapsed * freq * 0.5) * 0.18 + hardSnap * 0.48;
        rig.head.rotation.x = 0.04 + (hardSnap !== 0 ? 0.14 : 0);
        rig.head.rotation.y = hardSnap * 0.3;
        rig.jaw.rotation.x =
          (id === 'foxy' ? 0.52 : 0.26) +
          Math.abs(Math.sin(elapsed * freq)) * 0.2 +
          (hardSnap !== 0 ? 0.24 : 0);
      } else {
        // IDLE MALFUNCTIONING SERVOS: Looming off-stage slack-jawed stare, crooked broken neck & erratic servo twitches!
        rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 8, dt);
        rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 8, dt);
        const leftIdle = offStage
          ? id === 'chica'
            ? -0.88
            : id === 'freddy'
            ? -0.78
            : id === 'foxy'
            ? -0.74
            : -0.52
          : id === 'chica'
          ? -0.74
          : id === 'freddy'
          ? -0.66
          : id === 'foxy'
          ? -0.56
          : -0.36;
        const rightIdle = offStage
          ? id === 'bonnie'
            ? -0.76
            : -0.28
          : id === 'bonnie'
          ? -0.68
          : -0.1;
        rig.leftArm.rotation.x = THREE.MathUtils.damp(
          rig.leftArm.rotation.x,
          leftIdle + hardSnap * 0.2,
          10,
          dt
        );
        rig.rightArm.rotation.x = THREE.MathUtils.damp(
          rig.rightArm.rotation.x,
          rightIdle - hardSnap * 0.18,
          10,
          dt
        );
        rig.leftArm.rotation.z = offStage ? 0.18 : 0.12;
        rig.rightArm.rotation.z = offStage ? -0.18 : -0.14;

        let desiredHeadY = Math.sin(elapsed * 0.65 + st.z) * 0.22;
        if (dPlayer < 13.5) {
          const toPlayerYaw = Math.atan2(localPlayerX - st.x, localPlayerZ - st.z);
          let relYaw = toPlayerYaw - rig.root.rotation.y;
          while (relYaw > Math.PI) relYaw -= Math.PI * 2;
          while (relYaw < -Math.PI) relYaw += Math.PI * 2;
          desiredHeadY = Math.max(-1.0, Math.min(1.0, relYaw));
        }
        rig.head.rotation.y = THREE.MathUtils.damp(
          rig.head.rotation.y,
          desiredHeadY + hardSnap * 0.28,
          10,
          dt
        );
        rig.head.rotation.x = THREE.MathUtils.damp(
          rig.head.rotation.x,
          (offStage ? 0.08 : 0.04) + (hardSnap !== 0 ? 0.16 : 0),
          12,
          dt
        );

        const idleTilt = offStage
          ? (i % 2 === 0 ? 0.24 : -0.24) + Math.sin(elapsed * 0.8 + i) * 0.06
          : Math.sin(elapsed * 0.9 + i) * 0.08;
        const targetTilt = hardSnap !== 0 ? hardSnap * 0.58 : idleTilt;
        rig.head.rotation.z = THREE.MathUtils.damp(rig.head.rotation.z, targetTilt, 20, dt);

        // Slack unhinged jaw off-stage + occasional rapid mechanical jaw chattering!
        const chatter = hardSnap !== 0 ? Math.abs(Math.sin(elapsed * 46)) * 0.36 : 0;
        const baseJaw = id === 'foxy' ? 0.52 : offStage ? 0.28 : 0.12;
        rig.jaw.rotation.x =
          baseJaw +
          Math.max(0, Math.sin(elapsed * 1.4 + i)) * 0.16 +
          chatter;
      }
    }
  }
}
