import * as THREE from 'three';
import { PlayerSyncState } from './types';

export interface RemotePlayerAvatar {
  id: string;
  root: THREE.Group;
  head: THREE.Group;
  beamCone: THREE.Mesh;
  nameSprite: THREE.Sprite;
  dispose: () => void;
}

const EYE_HEIGHT = 1.65;

// Shared ultra-fast MeshLambertMaterial + geometries across all remote players (zero shader/geo duplication!)
const sharedUniformMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
const sharedPantsMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
const sharedSkinMat = new THREE.MeshLambertMaterial({ color: 0xdcb494 });
const sharedBadgeMat = new THREE.MeshLambertMaterial({ color: 0xeab308 });
const sharedTorchMat = new THREE.MeshLambertMaterial({ color: 0x27272a });
const sharedBeamMat = new THREE.MeshBasicMaterial({
  color: 0xfff5d6,
  transparent: true,
  opacity: 0.14,
  depthWrite: false,
  side: THREE.DoubleSide,
});

const sharedLegGeo = new THREE.CylinderGeometry(0.08, 0.075, 0.82, 6);
const sharedTorsoGeo = new THREE.BoxGeometry(0.46, 0.62, 0.26);
const sharedBadgeGeo = new THREE.BoxGeometry(0.07, 0.08, 0.03);
const sharedBandGeo = new THREE.BoxGeometry(0.48, 0.07, 0.28);
const sharedSkullGeo = new THREE.SphereGeometry(0.16, 8, 6);
const sharedCapTopGeo = new THREE.CylinderGeometry(0.17, 0.16, 0.12, 8);
const sharedCapBrimGeo = new THREE.BoxGeometry(0.24, 0.025, 0.16);
const sharedTorchGeo = new THREE.CylinderGeometry(0.03, 0.025, 0.22, 6);
const sharedBeamGeo = new THREE.ConeGeometry(1.15, 5.5, 8, 1, true);

function createNameTagSprite(name: string, accentColor: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(10, 11, 15, 0.78)';
  ctx.fillRect(8, 12, 240, 40);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 12, 240, 40);

  ctx.fillStyle = '#f3f4f6';
  ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.25, 0.32, 1);
  sprite.position.y = 2.15;
  return sprite;
}

export function createRemotePlayerAvatar(
  player: PlayerSyncState,
  scene: THREE.Scene
): RemotePlayerAvatar {
  const root = new THREE.Group();
  root.position.set(player.x, Math.max(0, player.y - EYE_HEIGHT), player.z);

  const bandMat = new THREE.MeshLambertMaterial({ color: player.color });

  const legL = new THREE.Mesh(sharedLegGeo, sharedPantsMat);
  legL.position.set(-0.12, 0.41, 0);
  const legR = new THREE.Mesh(sharedLegGeo, sharedPantsMat);
  legR.position.set(0.12, 0.41, 0);
  root.add(legL, legR);

  const torso = new THREE.Mesh(sharedTorsoGeo, sharedUniformMat);
  torso.position.y = 1.13;
  root.add(torso);

  const badge = new THREE.Mesh(sharedBadgeGeo, sharedBadgeMat);
  badge.position.set(0.12, 1.24, -0.14);
  root.add(badge);

  const band = new THREE.Mesh(sharedBandGeo, bandMat);
  band.position.y = 1.43;
  root.add(band);

  const head = new THREE.Group();
  head.position.y = 1.65;
  head.add(new THREE.Mesh(sharedSkullGeo, sharedSkinMat));

  const capTop = new THREE.Mesh(sharedCapTopGeo, sharedUniformMat);
  capTop.position.y = 0.12;
  const capBrim = new THREE.Mesh(sharedCapBrimGeo, sharedPantsMat);
  capBrim.position.set(0, 0.07, -0.14);
  head.add(capTop, capBrim);

  const torch = new THREE.Mesh(sharedTorchGeo, sharedTorchMat);
  torch.rotation.x = Math.PI / 2;
  torch.position.set(0.26, -0.22, -0.22);
  head.add(torch);

  const beamCone = new THREE.Mesh(sharedBeamGeo, sharedBeamMat);
  beamCone.rotation.x = Math.PI / 2;
  beamCone.position.set(0.26, -0.22, -3.05);
  head.add(beamCone);

  root.add(head);

  const nameSprite = createNameTagSprite(player.name, player.color);
  root.add(nameSprite);

  scene.add(root);

  return {
    id: player.id,
    root,
    head,
    beamCone,
    nameSprite,
    dispose: () => {
      scene.remove(root);
      bandMat.dispose();
      (nameSprite.material as THREE.SpriteMaterial).map?.dispose();
      nameSprite.material.dispose();
    },
  };
}

export function updateRemotePlayerAvatar(
  avatar: RemotePlayerAvatar,
  state: PlayerSyncState,
  dt: number
): void {
  avatar.root.visible = state.alive;
  if (!state.alive) return;

  avatar.root.position.x = THREE.MathUtils.damp(avatar.root.position.x, state.x, 16, dt);
  avatar.root.position.y = THREE.MathUtils.damp(
    avatar.root.position.y,
    Math.max(0, state.y - EYE_HEIGHT),
    18,
    dt
  );
  avatar.root.position.z = THREE.MathUtils.damp(avatar.root.position.z, state.z, 16, dt);

  let diff = state.yaw - avatar.root.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  avatar.root.rotation.y += diff * Math.min(1, dt * 16);

  avatar.head.rotation.x = THREE.MathUtils.damp(avatar.head.rotation.x, state.pitch, 16, dt);
  avatar.beamCone.visible = state.flashlightOn;
}
