import * as THREE from 'three';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { buildPizzeriaMap, BuiltMap, InteractiveObjectMeta } from './mapBuilder';
import { ANIMATRONIC_IDS, AnimatronicSystem } from './animatronics';
import {
  createRemotePlayerAvatar,
  RemotePlayerAvatar,
  updateRemotePlayerAvatar,
} from './playerAvatar';
import {
  AABB,
  createInitialBatteries,
  EAST_DOOR_COLLIDER,
  getRoomNameAt,
  PLAYER_SPAWN_POINTS,
  SECURITY_CAMERAS,
  SecurityCameraDef,
  WEST_DOOR_COLLIDER,
} from './mapData';
import {
  AnimatronicId,
  BatteryItemState,
  CameraId,
  GamePhase,
  HudSnapshot,
  JumpscareSourceId,
  OfficeState,
  PlayerSyncState,
  WorldSyncPayload,
} from './types';
import { audioEngine } from './audio';

// Module-level reusable math helpers -> ZERO per-frame GC allocations
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _screenCenter = new THREE.Vector2(0, 0);

const PLAYER_RADIUS = 0.36;
const EYE_HEIGHT = 1.65;
const WALK_SPEED = 4.6;
const SPRINT_SPEED = 7.4;
const JUMP_VELOCITY = 7.45;
const GRAVITY = -21.5;
const NIGHT_DURATION_SECONDS = 360; // 6 minutes = 60s per FNAF hour (12 AM -> 6 AM)
const BASE_MOUSE_RAD_PER_PX = 0.0024;
const MAX_PITCH = Math.PI * 0.47;
// Toned-down horror flashlight — illuminates ahead without washing out dark alleys
const FLASHLIGHT_INTENSITY = 9.8;

// Tense FNAF-style office power drain rates (% per second):
// Level 1 (idle): ~40% over 6 min. Level 2 (1 door/cam): ~1% per 2.9s.
// Level 3 (both doors closed): 1% every 1.5s (0.667%/s). Level 4: ~1% per 0.95s. Level 5: ~1% per 0.69s.
const OFFICE_DRAIN_RATES = [0, 0.11, 0.34, 1 / 1.5, 1.05, 1.45];

// Ultra-rare Golden Freddy roll: once every 30 minutes (1800s), 1-in-10 chance (10%)!
const GOLDEN_FREDDY_CHECK_INTERVAL = 1800;
const GOLDEN_FREDDY_CHANCE = 0.1;
const GOLDEN_FREDDY_STORAGE_KEY = 'fnaf3d_gf_elapsed';

// Periodic building lights outage (NOT office power): drops every 10–20 min, restores after 5–10 min!
const LIGHTS_OUT_MIN_INTERVAL = 600;
const LIGHTS_OUT_MAX_INTERVAL = 1200;
const LIGHTS_OUT_MIN_DURATION = 300;
const LIGHTS_OUT_MAX_DURATION = 600;
const LIGHTS_OUT_STORAGE_KEY = 'fnaf3d_lights_out_state';

export interface GameEngineCallbacks {
  hasConnectedClients: () => boolean;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onLocalPlayerTransform: (
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    flashlightOn: boolean,
    inCamera: boolean,
    alive: boolean
  ) => void;
  onOfficeAction: (
    action:
      | 'toggle_west_door'
      | 'toggle_east_door'
      | 'toggle_west_light'
      | 'toggle_east_light'
      | 'watch_pirate_cove'
  ) => void;
  onBatteryPickup: (batteryId: string) => void;
  onHostBroadcastWorld: (world: WorldSyncPayload) => void;
  onHostSoundEvent: (sound: string, x?: number, z?: number, excludePeerId?: string) => void;
  onOpenChatRequested: () => void;
  onToggleVoiceRequested: () => void;
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: GameEngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private playerCamera: THREE.PerspectiveCamera;
  private securityCamera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private map: BuiltMap;
  private animatronics: AnimatronicSystem;

  // Single ultra-bright wide-beam tactical SpotLight (brighter AND saves 1 per-pixel PointLight!)
  private flashlight: THREE.SpotLight;
  private flashlightTarget: THREE.Object3D;
  private jumpscareLight: THREE.PointLight;

  // Raycaster
  private raycaster = new THREE.Raycaster();

  // Direct zero-latency mouse look state
  private yaw = 0;
  private pitch = 0;
  private pointerLocked = false;
  private mouseSensitivity = 2.6;
  private paused = false;

  // Game & Authoritative State
  public isHost = true;
  public localPlayerId = 'host-local';
  public phase: GamePhase = 'lobby';
  public office: OfficeState = this.createDefaultOffice(1);
  public batteries: BatteryItemState[] = createInitialBatteries();
  public players: Record<string, PlayerSyncState> = {};

  private remoteAvatars = new Map<string, RemotePlayerAvatar>();
  private staleAvatarIds: string[] = [];

  // Local player physics (including Space jump!) & tools
  private keys = new Set<string>();
  private chatTyping = false;
  private flashlightOn = true;
  private flashlightBattery = 100;
  private stamina = 100;
  private bobTimer = 0;
  private playerFootY = 0;
  private velY = 0;
  private isGrounded = true;
  private localAlive = true;

  // Security Monitor State (restricted to inside Security Office!)
  private cameraOpen = false;
  private activeCamera: CameraId = 'CAM_1A';
  private activeCameraDef: SecurityCameraDef = SECURITY_CAMERAS[0];
  private pirateCovePingTimer = 0;

  // Contextual HUD notice (e.g., trying to open camera outside office)
  private noticeMessage: string | null = null;
  private noticeTimer = 0;

  // Jumpscare, Power Outage & Rare Golden Freddy State
  private jumpscareBy: JumpscareSourceId | null = null;
  private jumpscareTimer = 0;
  private powerOutTimer = 0;
  private powerOutStage = 0;
  private goldenFreddyElapsed = 0;
  private goldenFreddySaveTimer = 0;
  private goldenFreddyPending = false;
  private goldenFreddyActiveTimer = 0;
  private localGoldenFreddyStareTimer = 0;
  private localBeingChased = false;
  private facilityLightsOut = false;
  private facilityLightsTimer =
    LIGHTS_OUT_MIN_INTERVAL + Math.random() * (LIGHTS_OUT_MAX_INTERVAL - LIGHTS_OUT_MIN_INTERVAL);
  private facilityLightsSaveTimer = 0;

  // Spectating when dead in multiplayer
  private spectateTargetId: string | null = null;

  // Loop & throttling
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private hudTimer = 0;
  private raycastTimer = 0;
  private netSyncTimer = 0;
  private hostBroadcastTimer = 0;
  private currentPrompt: string | null = null;
  private currentHoverMeta: InteractiveObjectMeta | null = null;

  constructor(container: HTMLElement, callbacks: GameEngineCallbacks, initialSensitivity = 2.6) {
    this.container = container;
    this.callbacks = callbacks;
    this.mouseSensitivity = initialSensitivity;

    // Restore persisted Golden Freddy 30-minute roll timer across sessions/nights.
    // Building lights ALWAYS start ON at the beginning of a session/game (never starts in blackout!).
    try {
      const savedGf = localStorage.getItem(GOLDEN_FREDDY_STORAGE_KEY);
      const parsedGf = savedGf ? parseFloat(savedGf) : 0;
      if (Number.isFinite(parsedGf) && parsedGf >= 0 && parsedGf < GOLDEN_FREDDY_CHECK_INTERVAL) {
        this.goldenFreddyElapsed = parsedGf;
      }
    } catch {
      // ignore storage failure
    }

    // Software WebGL detection
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // Standard synchronized WebGL2 context (removing desynchronized eliminates 1-frame render flicker/tearing!)
    const canvas = document.createElement('canvas');
    const glCtx = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
    }) as WebGL2RenderingContext | null;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context: glCtx ?? undefined,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = false;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );

    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030305);
    // Clearer base fog when lights are ON; dynamically deepens when building lights go out!
    this.scene.fog = new THREE.FogExp2(0x030306, 0.044);

    const aspect =
      (container.clientWidth || window.innerWidth) /
      (container.clientHeight || window.innerHeight);
    // Clean 0.12 near plane prevents close-up face z-fighting; 38m far plane matches deep fog!
    this.playerCamera = new THREE.PerspectiveCamera(74, aspect, 0.12, 38);
    this.playerCamera.rotation.order = 'YXZ';
    this.playerCamera.position.set(0, EYE_HEIGHT, 11.4);

    this.securityCamera = new THREE.PerspectiveCamera(68, aspect, 0.12, 42);
    this.applySecurityCameraPose(this.activeCamera);

    // Focused moody horror flashlight beam — tight cone & realistic decay so shadows stay scary!
    this.flashlight = new THREE.SpotLight(
      0xfff4dd,
      FLASHLIGHT_INTENSITY,
      21,
      Math.PI / 4.4,
      0.68,
      1.35
    );
    this.flashlight.position.set(0.14, -0.12, 0.05);
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0, -0.04, -10);
    this.playerCamera.add(this.flashlight);
    this.playerCamera.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Jumpscare strobe light
    this.jumpscareLight = new THREE.PointLight(0xff1e1e, 0, 5.5, 1.1);
    this.jumpscareLight.position.set(0, 0.2, -0.35);
    this.playerCamera.add(this.jumpscareLight);
    this.scene.add(this.playerCamera);

    this.textures = createProceduralTextures(this.renderer);
    this.map = buildPizzeriaMap(this.textures, this.isSoftwareGl);
    this.scene.add(this.map.root);
    this.map.updateBatteries(this.batteries, 0);

    this.animatronics = new AnimatronicSystem(
      this.scene,
      this.textures,
      this.map.staticColliders
    );

    // Pre-compile all shaders upfront so there are ZERO runtime shader-compilation hitches!
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.playerCamera);
    }

    this.bindEvents();
    this.startLoop();
  }

  private createDefaultOffice(nightNumber: number): OfficeState {
    return {
      westDoorClosed: false,
      eastDoorClosed: false,
      westLightOn: false,
      eastLightOn: false,
      power: 100,
      powerOut: false,
      lightsOut: this.facilityLightsOut,
      usageLevel: 1,
      hour: 0,
      nightTimeSeconds: 0,
      nightDurationSeconds: NIGHT_DURATION_SECONDS,
      nightNumber,
      goldenFreddyActive: false,
    };
  }

  private saveFacilityLightsState(): void {
    try {
      localStorage.setItem(
        LIGHTS_OUT_STORAGE_KEY,
        JSON.stringify({
          lightsOut: this.facilityLightsOut,
          timer: Math.round(this.facilityLightsTimer),
        })
      );
    } catch {
      // ignore storage failure
    }
  }

  private isPlayerInOffice(): boolean {
    const x = this.playerCamera.position.x;
    const z = this.playerCamera.position.z;
    return x > -4.45 && x < 4.45 && z > 7.55 && z < 13.95;
  }

  private showNotice(msg: string, duration = 2.4): void {
    this.noticeMessage = msg;
    this.noticeTimer = duration;
    this.emitHud();
  }

  public setMouseSensitivity(value: number): void {
    this.mouseSensitivity = Math.max(0.4, Math.min(6.0, value));
  }

  public getMouseSensitivity(): number {
    return this.mouseSensitivity;
  }

  public setPaused(nextPaused: boolean): void {
    if (this.phase !== 'playing') return;
    this.paused = nextPaused;
    if (nextPaused) {
      this.keys.clear();
      this.unlockPointer();
      if (!this.callbacks.hasConnectedClients()) {
        audioEngine.setChaseHeartbeat(false);
      }
    } else {
      this.lockPointer();
    }
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase !== 'playing' || this.chatTyping) return;
    if (this.cameraOpen) {
      this.cameraOpen = false;
    }
    this.setPaused(!this.paused);
  }

  public setChatTyping(typing: boolean): void {
    this.chatTyping = typing;
    if (typing) {
      this.keys.clear();
      this.unlockPointer();
    }
  }

  public lockPointer(): void {
    if (this.phase !== 'playing' || this.cameraOpen || this.chatTyping || this.paused) return;
    audioEngine.init();
    audioEngine.startAmbience();
    const el = this.renderer.domElement as HTMLCanvasElement & {
      requestPointerLock: (opts?: { unadjustedMovement?: boolean }) => Promise<void> | void;
    };
    try {
      const res = el.requestPointerLock({ unadjustedMovement: true });
      if (res && typeof (res as Promise<void>).catch === 'function') {
        (res as Promise<void>).catch(() => {
          try {
            el.requestPointerLock();
          } catch {
            // ignore
          }
        });
      }
    } catch {
      try {
        el.requestPointerLock();
      } catch {
        // ignore
      }
    }
  }

  public unlockPointer(): void {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
  }

  public startNight(
    nightNumber: number,
    isHost: boolean,
    localId: string,
    spawnIndex = 0,
    preserveOffice = false
  ): void {
    this.isHost = isHost;
    this.localPlayerId = localId;
    this.phase = 'playing';
    this.paused = false;
    this.localAlive = true;
    this.jumpscareBy = null;
    this.jumpscareTimer = 0;
    this.jumpscareLight.intensity = 0;
    this.powerOutTimer = 0;
    this.powerOutStage = 0;
    this.cameraOpen = false;
    this.flashlightOn = true;
    this.flashlightBattery = 100;
    this.stamina = 100;
    this.playerFootY = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.noticeMessage = null;
    this.noticeTimer = 0;
    this.goldenFreddyActiveTimer = 0;
    this.localGoldenFreddyStareTimer = 0;
    this.localBeingChased = false;
    audioEngine.stopToreadorMusicBox();
    audioEngine.setChaseHeartbeat(false);
    this.spectateTargetId = null;
    this.keys.clear();

    if (isHost) {
      // Lights ALWAYS start ON at the beginning of a shift; blackouts can only occur later!
      this.facilityLightsOut = false;
      this.facilityLightsTimer =
        LIGHTS_OUT_MIN_INTERVAL +
        Math.random() * (LIGHTS_OUT_MAX_INTERVAL - LIGHTS_OUT_MIN_INTERVAL);
      this.facilityLightsSaveTimer = 0;
      this.saveFacilityLightsState();

      this.office = this.createDefaultOffice(nightNumber);
      this.batteries = createInitialBatteries();
      this.animatronics.reset(nightNumber);
      let idx = 0;
      for (const pid in this.players) {
        const p = this.players[pid];
        const sp = PLAYER_SPAWN_POINTS[idx % PLAYER_SPAWN_POINTS.length];
        p.x = sp[0];
        p.y = sp[1];
        p.z = sp[2];
        p.alive = true;
        p.inCamera = false;
        idx++;
      }
    } else if (!preserveOffice) {
      this.office.powerOut = false;
      this.office.lightsOut = false;
      this.office.goldenFreddyActive = false;
      this.office.westDoorClosed = false;
      this.office.eastDoorClosed = false;
      this.office.westLightOn = false;
      this.office.eastLightOn = false;
      this.office.power = 100;
      this.office.hour = 0;
      this.office.nightNumber = nightNumber;
    }

    const sp = PLAYER_SPAWN_POINTS[spawnIndex % PLAYER_SPAWN_POINTS.length];
    this.playerCamera.position.set(sp[0], EYE_HEIGHT, sp[2]);
    this.yaw = 0;
    this.pitch = 0;
    this.playerCamera.rotation.set(0, 0, 0, 'YXZ');

    // Sync initial spawn immediately so Host knows every client's exact coordinates on frame 1!
    const me = this.players[this.localPlayerId];
    if (me) {
      me.x = sp[0];
      me.y = EYE_HEIGHT;
      me.z = sp[2];
      me.alive = true;
      me.inCamera = false;
    }
    this.callbacks.onLocalPlayerTransform(
      sp[0],
      EYE_HEIGHT,
      sp[2],
      0,
      0,
      true,
      false,
      true
    );

    audioEngine.init();
    audioEngine.startAmbience();
    this.emitHud();
  }

  public returnToLobby(): void {
    this.phase = 'lobby';
    this.paused = false;
    this.cameraOpen = false;
    this.jumpscareBy = null;
    this.jumpscareLight.intensity = 0;
    this.noticeMessage = null;
    this.noticeTimer = 0;
    this.keys.clear();
    this.localBeingChased = false;
    this.facilityLightsOut = false;
    this.office.lightsOut = false;
    this.office.powerOut = false;
    this.office.goldenFreddyActive = false;
    this.players = {};
    this.remoteAvatars.forEach((av) => av.dispose());
    this.remoteAvatars.clear();
    this.animatronics.reset(1);
    audioEngine.stopToreadorMusicBox();
    audioEngine.setChaseHeartbeat(false);
    this.unlockPointer();
    this.emitHud();
  }

  public toggleCameraMonitor(forceState?: boolean): void {
    if (this.phase !== 'playing' || !this.localAlive || this.paused) return;
    if (this.office.powerOut) {
      this.cameraOpen = false;
      this.emitHud();
      return;
    }

    const next = forceState !== undefined ? forceState : !this.cameraOpen;
    if (next === this.cameraOpen) return;

    // Players can ONLY view security cameras from inside the Security Office!
    if (next && !this.isPlayerInOffice()) {
      audioEngine.playFlashlightClick(false);
      this.showNotice('Você precisa estar dentro do Escritório de Segurança para ver as câmeras!');
      return;
    }

    this.cameraOpen = next;
    audioEngine.playCameraSwitch();

    if (this.cameraOpen) {
      this.keys.clear();
      this.unlockPointer();
      this.applySecurityCameraPose(this.activeCamera);
      // Classic FNAF 1 counterplay: pulling up the cameras immediately dismisses Golden Freddy!
      this.localGoldenFreddyStareTimer = 0;
      if (this.isHost && this.office.goldenFreddyActive) {
        this.office.goldenFreddyActive = false;
        this.goldenFreddyActiveTimer = 0;
      }
      if (this.activeCamera === 'CAM_1C') {
        this.notifyWatchPirateCove();
      }
    } else {
      this.lockPointer();
    }
    this.emitHud();
  }

  public selectSecurityCamera(camId: CameraId): void {
    this.activeCamera = camId;
    this.applySecurityCameraPose(camId);
    audioEngine.playCameraSwitch();
    if (camId === 'CAM_1C') {
      this.notifyWatchPirateCove();
    }
    this.emitHud();
  }

  private notifyWatchPirateCove(): void {
    if (this.isHost) {
      this.animatronics.notifyPirateCoveWatched();
    } else {
      this.callbacks.onOfficeAction('watch_pirate_cove');
    }
  }

  private applySecurityCameraPose(camId: CameraId): void {
    const def = SECURITY_CAMERAS.find((c) => c.id === camId) ?? SECURITY_CAMERAS[0];
    this.activeCameraDef = def;
    this.securityCamera.position.set(def.pos[0], def.pos[1], def.pos[2]);
    this.securityCamera.lookAt(def.lookAt[0], def.lookAt[1], def.lookAt[2]);
  }

  public handleHostOfficeAction(
    action:
      | 'toggle_west_door'
      | 'toggle_east_door'
      | 'toggle_west_light'
      | 'toggle_east_light'
      | 'watch_pirate_cove',
    fromPeerId?: string
  ): void {
    if (!this.isHost) return;
    if (action === 'watch_pirate_cove') {
      this.animatronics.notifyPirateCoveWatched();
      return;
    }
    if (this.office.powerOut) return;

    if (action === 'toggle_west_door') {
      this.office.westDoorClosed = !this.office.westDoorClosed;
      audioEngine.playDoorSlam();
      this.callbacks.onHostSoundEvent('door_slam', undefined, undefined, fromPeerId);
    } else if (action === 'toggle_east_door') {
      this.office.eastDoorClosed = !this.office.eastDoorClosed;
      audioEngine.playDoorSlam();
      this.callbacks.onHostSoundEvent('door_slam', undefined, undefined, fromPeerId);
    } else if (action === 'toggle_west_light') {
      this.office.westLightOn = !this.office.westLightOn;
      if (this.office.westLightOn) this.office.eastLightOn = false;
      audioEngine.playLightBuzz(this.office.westLightOn);
      this.callbacks.onHostSoundEvent(
        this.office.westLightOn ? 'light_buzz_on' : 'light_buzz_off',
        undefined,
        undefined,
        fromPeerId
      );
    } else if (action === 'toggle_east_light') {
      this.office.eastLightOn = !this.office.eastLightOn;
      if (this.office.eastLightOn) this.office.westLightOn = false;
      audioEngine.playLightBuzz(this.office.eastLightOn);
      this.callbacks.onHostSoundEvent(
        this.office.eastLightOn ? 'light_buzz_on' : 'light_buzz_off',
        undefined,
        undefined,
        fromPeerId
      );
    }
    if (!fromPeerId && this.callbacks.hasConnectedClients()) {
      this.callbacks.onHostBroadcastWorld(this.getWorldSyncPayload());
    }
    this.emitHud();
  }

  public handleHostBatteryPickup(batteryId: string): boolean {
    if (!this.isHost) return false;
    const item = this.batteries.find((b) => b.id === batteryId);
    if (!item || item.collected) return false;
    item.collected = true;
    // Scarce batteries take longer to reappear, forcing careful flashlight conservation!
    item.respawnTimer = 75 + Math.random() * 25;
    return true;
  }

  public applyRemoteWorldState(world: WorldSyncPayload): void {
    if (this.isHost) return;

    const wasPowerOut = this.office.powerOut;
    const wasLightsOut = this.office.lightsOut;
    this.office = { ...world.office };
    if (this.office.powerOut && !wasPowerOut) {
      this.onLocalPowerOutTriggered();
    } else if (!this.office.powerOut && this.phase === 'playing') {
      if (this.office.lightsOut && !wasLightsOut) {
        this.showNotice(
          'As luzes do prédio apagaram! Use a lanterna (F) — a energia do escritório continua ativa.',
          4.5
        );
      } else if (!this.office.lightsOut && wasLightsOut) {
        this.showNotice('A iluminação do prédio foi restaurada!', 3.2);
      }
    }

    // Update batteries in place (avoids per-packet array reallocation)
    if (this.batteries.length === world.batteries.length) {
      for (let i = 0; i < world.batteries.length; i++) {
        this.batteries[i].collected = world.batteries[i].collected;
        this.batteries[i].respawnTimer = world.batteries[i].respawnTimer;
      }
    } else {
      this.batteries = world.batteries.map((b) => ({ ...b }));
    }

    this.animatronics.applyRemoteStates(world.animatronics);

    for (const id in this.players) {
      if (!(id in world.players) && id !== this.localPlayerId) {
        delete this.players[id];
      }
    }
    for (const id in world.players) {
      if (id === this.localPlayerId) continue;
      this.players[id] = world.players[id];
    }

    if (world.phase === 'victory' && this.phase !== 'victory') {
      this.triggerVictory();
    }
  }

  public updateRemotePlayer(p: PlayerSyncState): void {
    this.players[p.id] = { ...p };
  }

  public removePlayer(id: string): void {
    delete this.players[id];
    const av = this.remoteAvatars.get(id);
    if (av) {
      av.dispose();
      this.remoteAvatars.delete(id);
    }
  }

  public playNetworkSound(sound: string, x?: number, z?: number): void {
    const dist =
      x !== undefined && z !== undefined
        ? Math.hypot(this.playerCamera.position.x - x, this.playerCamera.position.z - z)
        : 4;
    if (sound === 'door_slam') audioEngine.playDoorSlam();
    else if (sound === 'light_buzz' || sound === 'light_buzz_on') audioEngine.playLightBuzz(true);
    else if (sound === 'light_buzz_off') audioEngine.playLightBuzz(false);
    else if (sound === 'step') audioEngine.playAnimatronicStep(dist);
    else if (sound === 'foxy_knock') {
      audioEngine.playFoxyKnock();
      this.map.triggerDoorBang('west');
    } else if (sound === 'door_bang_west') {
      audioEngine.playDoorBang();
      this.map.triggerDoorBang('west');
    } else if (sound === 'door_bang_east') {
      audioEngine.playDoorBang();
      this.map.triggerDoorBang('east');
    } else if (sound === 'door_bang') {
      audioEngine.playDoorBang();
    } else if (sound === 'chase_alert') {
      // Strictly play chase alert ONLY when an animatronic is chasing YOU!
      let chasingMe = false;
      for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
        const st = this.animatronics.states[ANIMATRONIC_IDS[i]];
        if (st.isChasing && st.chasingPlayerId === this.localPlayerId) {
          chasingMe = true;
          break;
        }
      }
      if (chasingMe) {
        audioEngine.playChaseAlert();
      }
    } else if (sound === 'ambush_sting') {
      let ambushingMe = false;
      for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
        const st = this.animatronics.states[ANIMATRONIC_IDS[i]];
        if (st.isChasing && st.chasingPlayerId === this.localPlayerId) {
          ambushingMe = true;
          break;
        }
      }
      if (ambushingMe) {
        audioEngine.playAmbushSting();
      }
    } else if (sound === 'freddy_laugh') audioEngine.playFreddyLaugh();
    else if (sound === 'golden_freddy_appear') audioEngine.playGoldenFreddyGiggle();
    else if (sound === 'facility_lights_out') audioEngine.playFacilityLightsOut();
    else if (sound === 'facility_lights_on') audioEngine.playFacilityLightsOn();
    else if (sound === 'power_out') this.onLocalPowerOutTriggered();
  }

  public cycleSpectateTarget(): void {
    const aliveTeammates: PlayerSyncState[] = [];
    for (const id in this.players) {
      const p = this.players[id];
      if (id !== this.localPlayerId && p.alive) aliveTeammates.push(p);
    }
    if (aliveTeammates.length === 0) {
      this.spectateTargetId = null;
      return;
    }
    const curIdx = aliveTeammates.findIndex((p) => p.id === this.spectateTargetId);
    const next = aliveTeammates[(curIdx + 1) % aliveTeammates.length];
    this.spectateTargetId = next.id;
    this.emitHud();
  }

  public getWorldSyncPayload(): WorldSyncPayload {
    return {
      office: { ...this.office },
      animatronics: {
        freddy: { ...this.animatronics.states.freddy },
        bonnie: { ...this.animatronics.states.bonnie },
        chica: { ...this.animatronics.states.chica },
        foxy: { ...this.animatronics.states.foxy },
      },
      batteries: this.batteries.map((b) => ({ ...b })),
      players: this.players,
      phase: this.phase === 'victory' ? 'victory' : this.phase === 'lobby' ? 'lobby' : 'playing',
    };
  }

  private onLocalPowerOutTriggered(): void {
    this.cameraOpen = false;
    audioEngine.playPowerDown();
    this.powerOutStage = 1;
    this.powerOutTimer = 0;
    setTimeout(() => {
      if (this.phase === 'playing' && this.office.powerOut) {
        audioEngine.startToreadorMusicBox();
      }
    }, 1600);
  }

  private triggerJumpscare(by: JumpscareSourceId): void {
    if (this.phase === 'jumpscare' || this.phase === 'dead' || this.phase === 'victory') return;
    this.phase = 'jumpscare';
    this.paused = false;
    this.localAlive = false;
    this.cameraOpen = false;
    this.jumpscareBy = by;
    this.jumpscareTimer = 1.85;
    this.localGoldenFreddyStareTimer = 0;
    this.localBeingChased = false;
    audioEngine.setChaseHeartbeat(false);
    if (by === 'golden_freddy' && this.isHost) {
      this.office.goldenFreddyActive = false;
      this.goldenFreddyActiveTimer = 0;
    }

    // Immediately notify Host that this player died so animatronics stop chasing a dead client!
    const me = this.players[this.localPlayerId];
    if (me) {
      me.alive = false;
      me.inCamera = false;
    }
    this.callbacks.onLocalPlayerTransform(
      this.playerCamera.position.x,
      this.playerCamera.position.y,
      this.playerCamera.position.z,
      this.yaw,
      this.pitch,
      false,
      false,
      false
    );

    this.unlockPointer();
    if (by === 'golden_freddy') {
      audioEngine.playGoldenFreddyJumpscare();
    } else {
      audioEngine.playJumpscare();
    }
    this.emitHud();
  }

  private triggerVictory(): void {
    this.phase = 'victory';
    this.paused = false;
    this.cameraOpen = false;
    this.jumpscareLight.intensity = 0;
    this.unlockPointer();
    audioEngine.playVictoryChime();
    this.emitHud();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize, { passive: true });
    window.addEventListener('keydown', this.onKeyDown, { capture: true });
    window.addEventListener('keyup', this.onKeyUp, { capture: true });
    window.addEventListener('blur', this.onWindowBlur, { passive: true });
    window.addEventListener('mousemove', this.onMouseMove, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('mousedown', this.onCanvasMouseDown);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private onWindowBlur = () => {
    this.keys.clear();
  };

  private onPointerLockChange = () => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.pointerLocked = locked;
    if (locked) {
      this.paused = false;
    }
    this.emitHud();
  };

  private onMouseMove = (e: MouseEvent) => {
    if (
      this.phase !== 'playing' ||
      !this.localAlive ||
      this.cameraOpen ||
      this.paused ||
      this.chatTyping
    ) {
      return;
    }

    if (!this.pointerLocked && (e.buttons & 1) === 0) return;

    const mx = e.movementX || 0;
    const my = e.movementY || 0;

    if (Math.abs(mx) > 320 || Math.abs(my) > 320) return;

    const scale = BASE_MOUSE_RAD_PER_PX * this.mouseSensitivity;
    this.yaw -= mx * scale;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch - my * scale));
    this.playerCamera.rotation.set(this.pitch, this.yaw, this.playerCamera.rotation.z, 'YXZ');
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.playerCamera.aspect = w / h;
    this.playerCamera.updateProjectionMatrix();
    this.securityCamera.aspect = w / h;
    this.securityCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  // Left-click locks pointer only (doors/lights strictly require E while aiming at the right button!)
  private onCanvasMouseDown = () => {
    if (this.phase !== 'playing' || this.chatTyping || this.cameraOpen || this.paused) return;
    if (!this.pointerLocked) {
      this.lockPointer();
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.chatTyping) return;

    const isRepeat = e.repeat;

    if (e.code === 'KeyP' && this.phase === 'playing') {
      if (!isRepeat) {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }

    if (e.code === 'Enter' && (this.phase === 'playing' || this.phase === 'dead') && !this.paused) {
      if (!isRepeat) {
        e.preventDefault();
        this.callbacks.onOpenChatRequested();
      }
      return;
    }

    if (e.code === 'KeyV' && (this.phase === 'playing' || this.phase === 'dead') && !this.paused) {
      if (!isRepeat) {
        e.preventDefault();
        this.callbacks.onToggleVoiceRequested();
      }
      return;
    }

    if (this.phase !== 'playing' || this.paused) return;

    if (e.code === 'Tab' || e.code === 'KeyC') {
      e.preventDefault();
      if (!isRepeat) this.toggleCameraMonitor();
      return;
    }

    if (e.code === 'Escape' && this.cameraOpen) {
      e.preventDefault();
      if (!isRepeat) this.toggleCameraMonitor(false);
      return;
    }

    if (!this.localAlive) return;

    // Jump immediately on Space!
    if (e.code === 'Space' && !this.cameraOpen) {
      e.preventDefault();
      if (!isRepeat && this.isGrounded) {
        this.velY = JUMP_VELOCITY;
        this.isGrounded = false;
      }
      return;
    }

    this.keys.add(e.code);

    if (isRepeat || this.cameraOpen) return;

    if (e.code === 'KeyF') {
      if (this.flashlightBattery > 1) {
        this.flashlightOn = !this.flashlightOn;
        this.flashlight.intensity = this.flashlightOn ? FLASHLIGHT_INTENSITY : 0;
        audioEngine.playFlashlightClick(this.flashlightOn);
      } else {
        this.flashlightOn = false;
        this.flashlight.intensity = 0;
        audioEngine.playFlashlightClick(false);
      }
      this.emitHud();
      return;
    }

    // ONLY E operates door buttons, hall light buttons, monitor, batteries & poster!
    if (e.code === 'KeyE') {
      this.tryInteract();
      return;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private dispatchOfficeAction(
    action:
      | 'toggle_west_door'
      | 'toggle_east_door'
      | 'toggle_west_light'
      | 'toggle_east_light'
  ): void {
    if (this.isHost) {
      this.handleHostOfficeAction(action);
    } else {
      if (!this.office.powerOut) {
        if (action === 'toggle_west_door') {
          this.office.westDoorClosed = !this.office.westDoorClosed;
          audioEngine.playDoorSlam();
        } else if (action === 'toggle_east_door') {
          this.office.eastDoorClosed = !this.office.eastDoorClosed;
          audioEngine.playDoorSlam();
        } else if (action === 'toggle_west_light') {
          this.office.westLightOn = !this.office.westLightOn;
          if (this.office.westLightOn) this.office.eastLightOn = false;
          audioEngine.playLightBuzz(this.office.westLightOn);
        } else if (action === 'toggle_east_light') {
          this.office.eastLightOn = !this.office.eastLightOn;
          if (this.office.eastLightOn) this.office.westLightOn = false;
          audioEngine.playLightBuzz(this.office.eastLightOn);
        }
        this.emitHud();
      }
      this.callbacks.onOfficeAction(action);
    }
  }

  private tryInteract(): void {
    this.updateRaycastPrompt();
    const meta = this.currentHoverMeta;
    if (!meta) return;

    if (meta.type === 'west_door_btn') {
      this.dispatchOfficeAction('toggle_west_door');
    } else if (meta.type === 'east_door_btn') {
      this.dispatchOfficeAction('toggle_east_door');
    } else if (meta.type === 'west_light_btn') {
      this.dispatchOfficeAction('toggle_west_light');
    } else if (meta.type === 'east_light_btn') {
      this.dispatchOfficeAction('toggle_east_light');
    } else if (meta.type === 'monitor') {
      this.toggleCameraMonitor(true);
    } else if (meta.type === 'honk') {
      audioEngine.playHonk();
    } else if (meta.type === 'battery' && meta.id) {
      const bat = this.batteries.find((b) => b.id === meta.id);
      if (bat && !bat.collected) {
        if (this.isHost) {
          this.handleHostBatteryPickup(meta.id);
        } else {
          bat.collected = true;
          this.callbacks.onBatteryPickup(meta.id);
        }
        this.flashlightBattery = Math.min(100, this.flashlightBattery + 38);
        audioEngine.playBatteryPickup();
        this.emitHud();
      }
    }
  }

  private updateRaycastPrompt(): void {
    if (!this.localAlive || this.cameraOpen || this.phase !== 'playing' || this.paused) {
      this.currentPrompt = null;
      this.currentHoverMeta = null;
      return;
    }

    this.raycaster.setFromCamera(_screenCenter, this.playerCamera);
    this.raycaster.far = 3.8;
    const hits = this.raycaster.intersectObjects(this.map.interactables, false);

    for (let i = 0; i < hits.length; i++) {
      const obj = hits[i].object;
      if (obj.parent && !obj.parent.visible) continue;
      const meta = obj.userData.interactive as InteractiveObjectMeta | undefined;
      if (meta) {
        this.currentHoverMeta = meta;
        this.currentPrompt = meta.label;
        return;
      }
    }

    this.currentHoverMeta = null;
    this.currentPrompt = null;
  }

  private collidesAt(x: number, z: number, footY: number): boolean {
    const colliders = this.map.staticColliders;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      // Allow jumping cleanly over and onto tables, desks & stages once feet clear their top surface!
      if (box.maxY !== undefined && footY >= box.maxY - 0.14) continue;
      if (
        x + PLAYER_RADIUS > box.minX &&
        x - PLAYER_RADIUS < box.maxX &&
        z + PLAYER_RADIUS > box.minZ &&
        z - PLAYER_RADIUS < box.maxZ
      ) {
        return true;
      }
    }
    if (
      this.office.westDoorClosed &&
      !this.office.powerOut &&
      x + PLAYER_RADIUS > WEST_DOOR_COLLIDER.minX &&
      x - PLAYER_RADIUS < WEST_DOOR_COLLIDER.maxX &&
      z + PLAYER_RADIUS > WEST_DOOR_COLLIDER.minZ &&
      z - PLAYER_RADIUS < WEST_DOOR_COLLIDER.maxZ
    ) {
      return true;
    }
    if (
      this.office.eastDoorClosed &&
      !this.office.powerOut &&
      x + PLAYER_RADIUS > EAST_DOOR_COLLIDER.minX &&
      x - PLAYER_RADIUS < EAST_DOOR_COLLIDER.maxX &&
      z + PLAYER_RADIUS > EAST_DOOR_COLLIDER.minZ &&
      z - PLAYER_RADIUS < EAST_DOOR_COLLIDER.maxZ
    ) {
      return true;
    }
    return false;
  }

  private getSupportHeightAt(x: number, z: number, currentFootY: number): number {
    let supportY = 0;
    const colliders = this.map.staticColliders;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.maxY === undefined || box.maxY > currentFootY + 0.16) continue;
      if (
        x + PLAYER_RADIUS > box.minX &&
        x - PLAYER_RADIUS < box.maxX &&
        z + PLAYER_RADIUS > box.minZ &&
        z - PLAYER_RADIUS < box.maxZ
      ) {
        if (box.maxY > supportY) supportY = box.maxY;
      }
    }
    return supportY;
  }

  private updateLocalMovement(dt: number): void {
    // Auto-close cameras if player somehow leaves the Security Office
    if (this.cameraOpen && !this.isPlayerInOffice()) {
      this.cameraOpen = false;
      this.emitHud();
    }

    if (!this.localAlive || this.cameraOpen || this.paused || this.chatTyping) {
      this.stamina = Math.min(100, this.stamina + dt * 16);
      return;
    }

    const fwd =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const side =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    const wantsSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const isMoving = fwd !== 0 || side !== 0;
    const sprinting = wantsSprint && isMoving && this.stamina > 4;

    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 23);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * 18);
    }

    if (isMoving) {
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      _forward.set(-sinY, 0, -cosY);
      _right.set(cosY, 0, -sinY);

      _move.set(0, 0, 0);
      _move.addScaledVector(_forward, fwd);
      _move.addScaledVector(_right, side);
      const lenSq = _move.lengthSq();
      if (lenSq > 0.0001) _move.multiplyScalar(1 / Math.sqrt(lenSq));

      const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
      const dx = _move.x * speed * dt;
      const dz = _move.z * speed * dt;

      const curX = this.playerCamera.position.x;
      const curZ = this.playerCamera.position.z;
      if (!this.collidesAt(curX + dx, curZ, this.playerFootY)) {
        this.playerCamera.position.x += dx;
      }
      if (!this.collidesAt(this.playerCamera.position.x, curZ + dz, this.playerFootY)) {
        this.playerCamera.position.z += dz;
      }
    }

    // 3D Vertical Jump, Table-Landing & Gravity Physics (Spacebar!)
    const px = this.playerCamera.position.x;
    const pz = this.playerCamera.position.z;
    const prevFootY = this.playerFootY;
    const supportY = this.getSupportHeightAt(px, pz, prevFootY);

    if (!this.isGrounded || this.velY > 0 || this.playerFootY > supportY + 0.005) {
      this.isGrounded = false;
      this.velY += GRAVITY * dt;
      this.playerFootY += this.velY * dt;
      const landY = this.getSupportHeightAt(px, pz, Math.max(prevFootY, this.playerFootY));
      if (this.velY <= 0 && this.playerFootY <= landY) {
        this.playerFootY = landY;
        this.velY = 0;
        this.isGrounded = true;
      }
      this.playerCamera.position.y = EYE_HEIGHT + this.playerFootY;
    } else {
      this.playerFootY = supportY;
      const baseEyeY = EYE_HEIGHT + this.playerFootY;
      if (isMoving) {
        this.bobTimer += dt * (sprinting ? 13 : 8.5);
        this.playerCamera.position.y =
          baseEyeY + Math.sin(this.bobTimer) * (sprinting ? 0.045 : 0.025);
      } else {
        this.playerCamera.position.y = THREE.MathUtils.damp(
          this.playerCamera.position.y,
          baseEyeY,
          14,
          dt
        );
      }
    }
  }

  private updateFlashlight(dt: number): void {
    if (this.phase !== 'playing' || !this.localAlive || this.cameraOpen) {
      this.flashlight.intensity = 0;
      return;
    }

    if (this.flashlightOn && this.flashlightBattery > 0) {
      // Slower, fairer flashlight drain (~160s continuous use)
      this.flashlightBattery = Math.max(0, this.flashlightBattery - dt * 0.62);
      if (this.flashlightBattery <= 0) {
        this.flashlightOn = false;
        audioEngine.playFlashlightClick(false);
      }
      const lowFlicker =
        this.flashlightBattery < 14 && Math.random() < 0.14 ? 0.18 : 1.0;
      this.flashlight.intensity = FLASHLIGHT_INTENSITY * lowFlicker;
    } else {
      this.flashlight.intensity = 0;
    }
  }

  private updateHostSimulation(dt: number): void {
    const hasClients = this.callbacks.hasConnectedClients();
    if (
      !this.isHost ||
      (this.phase !== 'playing' &&
        this.phase !== 'dead' &&
        !(this.phase === 'jumpscare' && hasClients))
    ) {
      return;
    }

    // In Solo mode, Pause truly freezes the shift & animatronics!
    if (this.paused && !hasClients) return;

    this.office.nightTimeSeconds += dt;
    const progress = this.office.nightTimeSeconds / this.office.nightDurationSeconds;
    const newHour = Math.min(6, Math.floor(progress * 6));
    this.office.hour = newHour;
    if (this.office.hour >= 6) {
      this.triggerVictory();
      if (hasClients) {
        this.callbacks.onHostBroadcastWorld(this.getWorldSyncPayload());
      }
      return;
    }

    // === ULTRA-RARE GOLDEN FREDDY ROLL (Once every 30 minutes = 1800s -> 1 in 10 chance!) ===
    this.goldenFreddyElapsed += dt;
    this.goldenFreddySaveTimer += dt;
    if (this.goldenFreddyElapsed >= GOLDEN_FREDDY_CHECK_INTERVAL) {
      this.goldenFreddyElapsed -= GOLDEN_FREDDY_CHECK_INTERVAL;
      if (Math.random() < GOLDEN_FREDDY_CHANCE) {
        this.goldenFreddyPending = true;
      }
      try {
        localStorage.setItem(GOLDEN_FREDDY_STORAGE_KEY, String(Math.floor(this.goldenFreddyElapsed)));
      } catch {
        // ignore storage errors
      }
      this.goldenFreddySaveTimer = 0;
    } else if (this.goldenFreddySaveTimer >= 20) {
      this.goldenFreddySaveTimer = 0;
      try {
        localStorage.setItem(GOLDEN_FREDDY_STORAGE_KEY, String(Math.floor(this.goldenFreddyElapsed)));
      } catch {
        // ignore storage errors
      }
    }

    // === PERIODIC BUILDING LIGHTS OUTAGE (Every 10–20 min, restores after 5–10 min; office power stays ON!) ===
    if (!this.office.powerOut) {
      this.facilityLightsTimer -= dt;
      this.facilityLightsSaveTimer += dt;
      if (this.facilityLightsTimer <= 0) {
        this.facilityLightsOut = !this.facilityLightsOut;
        this.office.lightsOut = this.facilityLightsOut;
        this.facilityLightsTimer = this.facilityLightsOut
          ? LIGHTS_OUT_MIN_DURATION +
            Math.random() * (LIGHTS_OUT_MAX_DURATION - LIGHTS_OUT_MIN_DURATION)
          : LIGHTS_OUT_MIN_INTERVAL +
            Math.random() * (LIGHTS_OUT_MAX_INTERVAL - LIGHTS_OUT_MIN_INTERVAL);
        this.facilityLightsSaveTimer = 0;
        this.saveFacilityLightsState();

        const snd = this.facilityLightsOut ? 'facility_lights_out' : 'facility_lights_on';
        this.playNetworkSound(snd);
        if (hasClients) {
          this.callbacks.onHostSoundEvent(snd);
          this.callbacks.onHostBroadcastWorld(this.getWorldSyncPayload());
        }
        this.showNotice(
          this.facilityLightsOut
            ? 'As luzes do prédio apagaram! Use a lanterna (F) — a energia do escritório continua ativa.'
            : 'A iluminação do prédio foi restaurada!',
          this.facilityLightsOut ? 4.5 : 3.2
        );
      } else if (this.facilityLightsSaveTimer >= 20) {
        this.facilityLightsSaveTimer = 0;
        this.saveFacilityLightsState();
      }
    }

    let usage = 1;
    if (this.office.westDoorClosed) usage++;
    if (this.office.eastDoorClosed) usage++;
    if (this.office.westLightOn || this.office.eastLightOn) usage++;
    let anyCamOpen = this.cameraOpen;
    if (!anyCamOpen) {
      for (const pid in this.players) {
        const p = this.players[pid];
        if (p.alive && p.inCamera) {
          anyCamOpen = true;
          break;
        }
      }
    }
    if (anyCamOpen) usage++;
    this.office.usageLevel = Math.min(5, usage);

    if (!this.office.powerOut) {
      this.office.power = Math.max(
        0,
        this.office.power - OFFICE_DRAIN_RATES[this.office.usageLevel] * dt
      );
      if (this.office.power <= 0) {
        this.office.powerOut = true;
        this.office.westDoorClosed = false;
        this.office.eastDoorClosed = false;
        this.office.westLightOn = false;
        this.office.eastLightOn = false;
        this.office.goldenFreddyActive = false;
        this.onLocalPowerOutTriggered();
        if (hasClients) this.callbacks.onHostSoundEvent('power_out');
      }
    } else {
      this.powerOutTimer += dt;
      if (this.powerOutTimer > 12.5) {
        const f = this.animatronics.states.freddy;
        f.x = 0;
        f.y = 0;
        f.z = 10.6;
        f.waypointId = 'office_center';
        f.targetWaypointId = 'office_center';
        f.isAttacking = true;
      }
    }

    for (let i = 0; i < this.batteries.length; i++) {
      const bat = this.batteries[i];
      if (bat.collected && bat.respawnTimer > 0) {
        bat.respawnTimer -= dt;
        if (bat.respawnTimer <= 0) {
          bat.collected = false;
          bat.respawnTimer = 0;
        }
      }
    }

    // Keep local Host player coordinates fresh every frame so chase AI tracks Host + all Clients equally!
    const hostMe = this.players[this.localPlayerId];
    if (hostMe) {
      hostMe.x = this.playerCamera.position.x;
      hostMe.y = this.playerCamera.position.y;
      hostMe.z = this.playerCamera.position.z;
      hostMe.yaw = this.yaw;
      hostMe.pitch = this.pitch;
      hostMe.flashlightOn = this.flashlightOn;
      hostMe.inCamera = this.cameraOpen;
      hostMe.alive = this.localAlive;
    }

    // Spawn or dismiss Golden Freddy inside the Security Office
    let anyAliveInOffice = false;
    let anyOfficePlayerUsingCam = false;
    for (const pid in this.players) {
      const p = this.players[pid];
      if (p.alive && p.x > -4.45 && p.x < 4.45 && p.z > 7.55 && p.z < 13.95) {
        anyAliveInOffice = true;
        if (p.inCamera) anyOfficePlayerUsingCam = true;
      }
    }

    if (this.goldenFreddyPending && !this.office.goldenFreddyActive && !this.office.powerOut && anyAliveInOffice && !anyOfficePlayerUsingCam) {
      this.goldenFreddyPending = false;
      this.office.goldenFreddyActive = true;
      this.goldenFreddyActiveTimer = 0;
      this.playNetworkSound('golden_freddy_appear', 0, 10.25);
      if (hasClients) this.callbacks.onHostSoundEvent('golden_freddy_appear', 0, 10.25);
      this.emitHud();
    } else if (this.office.goldenFreddyActive) {
      this.goldenFreddyActiveTimer += dt;
      // Dismiss Golden Freddy if office player pulls up CCTV cameras, everyone leaves office, or timeout passes!
      if (!anyAliveInOffice || anyOfficePlayerUsingCam || this.goldenFreddyActiveTimer > 10) {
        this.office.goldenFreddyActive = false;
        this.goldenFreddyActiveTimer = 0;
        this.emitHud();
      }
    }

    this.animatronics.updateHostAI(
      dt,
      this.office,
      this.players,
      (sound, x, z) => {
        // Push world state BEFORE chase/ambush sound so targeted multiplayer clients immediately know st.chasingPlayerId === localId!
        if (hasClients && (sound === 'chase_alert' || sound === 'ambush_sting')) {
          this.callbacks.onHostBroadcastWorld(this.getWorldSyncPayload());
        }
        this.playNetworkSound(sound, x, z);
        if (hasClients) this.callbacks.onHostSoundEvent(sound, x, z);
      },
      (drainAmt) => {
        this.office.power = Math.max(0, this.office.power - drainAmt);
      }
    );

    // Only serialize & broadcast WorldSyncPayload when multiplayer clients are actually connected (0 GC in Solo!)
    if (hasClients) {
      this.hostBroadcastTimer += dt;
      if (this.hostBroadcastTimer >= 0.066) {
        this.hostBroadcastTimer = 0;
        this.callbacks.onHostBroadcastWorld(this.getWorldSyncPayload());
      }
    }
  }

  private checkAnimatronicThreat(dt: number): void {
    if (this.phase !== 'playing' || !this.localAlive) {
      this.localBeingChased = false;
      audioEngine.setChaseHeartbeat(false);
      return;
    }

    const px = this.playerCamera.position.x;
    const pz = this.playerCamera.position.z;
    const playerInOffice = this.isPlayerInOffice();

    // Classic Golden Freddy threat: staring at him in the office for 5s without opening cameras or leaving triggers jumpscare!
    if (this.office.goldenFreddyActive && playerInOffice && !this.cameraOpen && !this.paused) {
      this.localGoldenFreddyStareTimer += dt;
      if (this.localGoldenFreddyStareTimer >= 5.0) {
        this.triggerJumpscare('golden_freddy');
        return;
      }
    } else {
      this.localGoldenFreddyStareTimer = 0;
    }

    let chasedNow = false;
    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      const id = ANIMATRONIC_IDS[i];
      const st = this.animatronics.states[id];
      const dist = Math.hypot(px - st.x, pz - st.z);

      // Strictly personal chase check: in multiplayer, heartbeat & warning trigger ONLY for the chased player!
      if (st.isChasing && st.chasingPlayerId === this.localPlayerId) {
        chasedNow = true;
      }

      // Stationary/hiding animatronic does NOTHING until it lunges into chase or enters office!
      if (st.isAttacking && st.waypointId === 'office_center' && playerInOffice && dist < 2.75) {
        this.triggerJumpscare(id);
        return;
      }

      if ((st.isChasing || st.isAttacking) && dist < 1.25) {
        // Prevent through-door jumpscare when player stands right next to a closed blast door!
        const animInOffice = st.x > -4.45 && st.x < 4.45 && st.z > 7.55 && st.z < 13.95;
        if (playerInOffice && !animInOffice && !this.office.powerOut) {
          if ((st.x < 0 && this.office.westDoorClosed) || (st.x >= 0 && this.office.eastDoorClosed)) {
            continue;
          }
        }
        this.triggerJumpscare(id);
        return;
      }
    }

    const pausedSolo = this.paused && !this.callbacks.hasConnectedClients();
    this.localBeingChased = chasedNow;
    audioEngine.setChaseHeartbeat(chasedNow && !pausedSolo);
  }

  private updateJumpscareSequence(dt: number, elapsed: number): void {
    if (this.phase !== 'jumpscare' || !this.jumpscareBy) return;

    const rig =
      this.jumpscareBy === 'golden_freddy'
        ? this.animatronics.goldenFreddyRig
        : this.animatronics.rigs[this.jumpscareBy];
    this.playerCamera.getWorldDirection(_camDir);

    const dist = 0.7 + Math.sin(elapsed * 52) * 0.08;
    rig.root.position.set(
      this.playerCamera.position.x + _camDir.x * dist + (Math.random() - 0.5) * 0.09,
      this.playerCamera.position.y - 2.15 + (Math.random() - 0.5) * 0.09,
      this.playerCamera.position.z + _camDir.z * dist + (Math.random() - 0.5) * 0.09
    );
    rig.root.lookAt(
      this.playerCamera.position.x,
      rig.root.position.y,
      this.playerCamera.position.z
    );

    this.jumpscareLight.color.setHex(this.jumpscareBy === 'golden_freddy' ? 0xfacc15 : 0xff1e1e);
    this.jumpscareLight.intensity = Math.sin(elapsed * 68) > 0 ? 14 : 3;

    this.jumpscareTimer -= dt;
    if (this.jumpscareTimer <= 0) {
      this.jumpscareLight.intensity = 0;
      this.phase = 'dead';
      this.cycleSpectateTarget();
      this.emitHud();
    }
  }

  private updateSpectatorCamera(dt: number): void {
    if (this.phase !== 'dead' || !this.spectateTargetId) return;
    const target = this.players[this.spectateTargetId];
    if (!target || !target.alive) {
      this.cycleSpectateTarget();
      return;
    }
    this.playerCamera.position.x = THREE.MathUtils.damp(this.playerCamera.position.x, target.x, 12, dt);
    this.playerCamera.position.y = THREE.MathUtils.damp(this.playerCamera.position.y, target.y || EYE_HEIGHT, 12, dt);
    this.playerCamera.position.z = THREE.MathUtils.damp(this.playerCamera.position.z, target.z, 12, dt);
    this.playerCamera.rotation.set(target.pitch, target.yaw, 0, 'YXZ');
  }

  private syncRemoteAvatars(dt: number): void {
    // Zero-allocation fast path!
    for (const id in this.players) {
      if (id === this.localPlayerId) continue;
      const p = this.players[id];
      let avatar = this.remoteAvatars.get(id);
      if (!avatar) {
        avatar = createRemotePlayerAvatar(p, this.scene);
        this.remoteAvatars.set(id, avatar);
      }
      updateRemotePlayerAvatar(avatar, p, dt);
    }

    if (this.remoteAvatars.size > 0) {
      this.staleAvatarIds.length = 0;
      this.remoteAvatars.forEach((_av, id) => {
        if (!(id in this.players) || id === this.localPlayerId) {
          this.staleAvatarIds.push(id);
        }
      });
      for (let i = 0; i < this.staleAvatarIds.length; i++) {
        const sid = this.staleAvatarIds[i];
        const av = this.remoteAvatars.get(sid);
        if (av) {
          av.dispose();
          this.remoteAvatars.delete(sid);
        }
      }
    }
  }

  private updateLobbyCamera(elapsed: number): void {
    this.playerCamera.position.set(
      Math.sin(elapsed * 0.25) * 3.8,
      2.2,
      -17.2 + Math.cos(elapsed * 0.18) * 1.2
    );
    this.playerCamera.lookAt(0, 1.85, -23.6);
  }

  private emitHud(): void {
    let playersCount = 0;
    let aliveCount = 0;
    for (const id in this.players) {
      playersCount++;
      if (this.players[id].alive) aliveCount++;
    }
    if (playersCount === 0) {
      playersCount = 1;
      aliveCount = this.localAlive ? 1 : 0;
    }

    const specPlayer = this.spectateTargetId ? this.players[this.spectateTargetId] : null;
    const px = this.playerCamera.position.x;
    const pz = this.playerCamera.position.z;

    // Show chase warning strictly when an animatronic is chasing THIS player!
    let chasedBy: AnimatronicId | null = null;
    for (let i = 0; i < ANIMATRONIC_IDS.length; i++) {
      const st = this.animatronics.states[ANIMATRONIC_IDS[i]];
      if (st.isChasing && st.chasingPlayerId === this.localPlayerId) {
        chasedBy = st.id;
        break;
      }
    }

    this.callbacks.onHudUpdate({
      flashlightOn: this.flashlightOn,
      flashlightBattery: this.flashlightBattery,
      stamina: this.stamina,
      office: { ...this.office },
      currentRoomName: getRoomNameAt(px, pz),
      inOffice: this.isPlayerInOffice(),
      interactionPrompt: this.currentPrompt,
      noticeMessage: this.noticeMessage,
      pointerLocked: this.pointerLocked,
      paused: this.paused,
      cameraOpen: this.cameraOpen,
      activeCamera: this.activeCamera,
      playersCount,
      aliveCount,
      spectatingName: specPlayer?.name ?? null,
      jumpscareBy: this.jumpscareBy,
      chasedBy,
      phase: this.phase,
      powerOutStage: this.powerOutStage,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const dt = Math.min(0.05, this.clock.getDelta());
      const elapsed = this.clock.getElapsedTime();

      if (this.noticeTimer > 0) {
        this.noticeTimer -= dt;
        if (this.noticeTimer <= 0) {
          this.noticeMessage = null;
          this.noticeTimer = 0;
          this.emitHud();
        }
      }

      if (this.phase === 'lobby') {
        this.updateLobbyCamera(elapsed);
      } else if (this.phase === 'playing') {
        this.updateLocalMovement(dt);
        this.updateFlashlight(dt);
        this.updateHostSimulation(dt);

        // Throttled hover raycast (18 Hz) to save CPU; pressing E still raycasts immediately
        this.raycastTimer += dt;
        if (this.raycastTimer >= 0.055) {
          this.raycastTimer = 0;
          const prevPrompt = this.currentPrompt;
          this.updateRaycastPrompt();
          if (prevPrompt !== this.currentPrompt) {
            this.emitHud();
          }
        }

        this.checkAnimatronicThreat(dt);

        // Subtle unsettling horror roll micro-tremor during an active chase!
        if (!this.cameraOpen && !this.paused) {
          const targetRoll = this.localBeingChased
            ? Math.sin(elapsed * 27) * 0.012 + Math.sin(elapsed * 43) * 0.006
            : 0;
          this.playerCamera.rotation.z = THREE.MathUtils.damp(
            this.playerCamera.rotation.z,
            targetRoll,
            16,
            dt
          );
        }

        if (this.cameraOpen && this.activeCamera === 'CAM_1C') {
          this.pirateCovePingTimer += dt;
          if (this.pirateCovePingTimer >= 1.5) {
            this.pirateCovePingTimer = 0;
            this.notifyWatchPirateCove();
          }
        }

        // Send local player transform at ~20 Hz (only needed when connected as client or when Host has clients!)
        if (!this.isHost || this.callbacks.hasConnectedClients()) {
          this.netSyncTimer += dt;
          if (this.netSyncTimer >= 0.05) {
            this.netSyncTimer = 0;
            const me = this.players[this.localPlayerId];
            if (me) {
              me.x = this.playerCamera.position.x;
              me.y = this.playerCamera.position.y;
              me.z = this.playerCamera.position.z;
              me.yaw = this.yaw;
              me.pitch = this.pitch;
              me.flashlightOn = this.flashlightOn;
              me.inCamera = this.cameraOpen;
              me.alive = this.localAlive;
            }
            if (!this.isHost) {
              this.callbacks.onLocalPlayerTransform(
                this.playerCamera.position.x,
                this.playerCamera.position.y,
                this.playerCamera.position.z,
                this.yaw,
                this.pitch,
                this.flashlightOn,
                this.cameraOpen,
                this.localAlive
              );
            }
          }
        }
      } else if (this.phase === 'jumpscare') {
        if (this.isHost && this.callbacks.hasConnectedClients()) {
          this.updateHostSimulation(dt);
        }
        this.updateJumpscareSequence(dt, elapsed);
      } else if (this.phase === 'dead') {
        this.updateHostSimulation(dt);
        this.updateSpectatorCamera(dt);
      }

      // Visual updates every frame
      const effectiveLightsOut = this.phase === 'lobby' ? false : this.office.lightsOut;
      this.map.updateOfficeVisuals(
        this.office.westDoorClosed,
        this.office.eastDoorClosed,
        this.office.westLightOn,
        this.office.eastLightOn,
        this.office.powerOut,
        effectiveLightsOut,
        dt,
        elapsed
      );
      const sceneFog = this.scene.fog as THREE.FogExp2 | null;
      if (sceneFog) {
        const targetFogDensity =
          this.phase === 'lobby'
            ? 0.044
            : this.office.powerOut
            ? 0.092
            : effectiveLightsOut
            ? 0.082
            : 0.044;
        sceneFog.density = THREE.MathUtils.damp(sceneFog.density, targetFogDensity, 5, dt);
      }
      this.map.updateBatteries(this.batteries, elapsed);
      this.animatronics.syncMeshesFromState(
        dt,
        elapsed,
        this.jumpscareBy,
        this.playerCamera.position.x,
        this.playerCamera.position.z,
        this.office.goldenFreddyActive
      );
      this.syncRemoteAvatars(dt);

      if (this.cameraOpen) {
        const def = this.activeCameraDef;
        this.securityCamera.position.set(def.pos[0], def.pos[1], def.pos[2]);
        this.securityCamera.lookAt(
          def.lookAt[0] + Math.sin(elapsed * 0.45) * 1.4,
          def.lookAt[1],
          def.lookAt[2]
        );
      }

      const activeCam = this.cameraOpen ? this.securityCamera : this.playerCamera;
      this.renderer.render(this.scene, activeCam);

      // Low-overhead React HUD updates (5 Hz for bars; discrete inputs still push immediately!)
      this.hudTimer += dt;
      if (this.hudTimer >= 0.2) {
        this.hudTimer = 0;
        this.emitHud();
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown, { capture: true });
    window.removeEventListener('keyup', this.onKeyUp, { capture: true });
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('mousedown', this.onCanvasMouseDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.remoteAvatars.forEach((a) => a.dispose());
    this.remoteAvatars.clear();
    this.textures.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
