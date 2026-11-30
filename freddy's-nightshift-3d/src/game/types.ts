export type AnimatronicId = 'freddy' | 'bonnie' | 'chica' | 'foxy';
export type JumpscareSourceId = AnimatronicId | 'golden_freddy';

export type CameraId =
  | 'CAM_1A'
  | 'CAM_1B'
  | 'CAM_1C'
  | 'CAM_2A'
  | 'CAM_2B'
  | 'CAM_3'
  | 'CAM_4A'
  | 'CAM_4B'
  | 'CAM_5'
  | 'CAM_6'
  | 'CAM_7';

export type GamePhase = 'lobby' | 'playing' | 'jumpscare' | 'dead' | 'victory';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerSyncState {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  flashlightOn: boolean;
  alive: boolean;
  inCamera: boolean;
  isHost: boolean;
  voiceActive: boolean;
}

export interface OfficeState {
  westDoorClosed: boolean;
  eastDoorClosed: boolean;
  westLightOn: boolean;
  eastLightOn: boolean;
  power: number; // 0 to 100
  powerOut: boolean;
  lightsOut: boolean; // Periodic building lights blackout (office power & doors remain active!)
  usageLevel: number; // 1 to 5
  hour: number; // 0 (12 AM) to 6 (6 AM)
  nightTimeSeconds: number;
  nightDurationSeconds: number;
  nightNumber: number; // 1 to 5
  goldenFreddyActive: boolean;
}

export interface AnimatronicSyncState {
  id: AnimatronicId;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  waypointId: string;
  targetWaypointId: string;
  isMoving: boolean;
  isChasing: boolean;
  chasingPlayerId: string | null;
  foxyStage: number; // 0: hidden, 1: peeking, 2: stepping out, 3: sprinting
  isAttacking: boolean;
  isHiding: boolean;
}

export interface BatteryItemState {
  id: string;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  respawnTimer: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface WorldSyncPayload {
  office: OfficeState;
  animatronics: Record<AnimatronicId, AnimatronicSyncState>;
  batteries: BatteryItemState[];
  players: Record<string, PlayerSyncState>;
  phase: 'lobby' | 'playing' | 'victory';
}

export interface HudSnapshot {
  flashlightOn: boolean;
  flashlightBattery: number;
  stamina: number;
  office: OfficeState;
  currentRoomName: string;
  inOffice: boolean;
  interactionPrompt: string | null;
  noticeMessage: string | null;
  pointerLocked: boolean;
  paused: boolean;
  cameraOpen: boolean;
  activeCamera: CameraId;
  playersCount: number;
  aliveCount: number;
  spectatingName: string | null;
  jumpscareBy: JumpscareSourceId | null;
  chasedBy: AnimatronicId | null;
  phase: GamePhase;
  powerOutStage: number;
}

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  isHost: boolean;
  color: string;
  voiceActive: boolean;
}

export type NetMessage =
  | { type: 'join_request'; name: string; color: string }
  | { type: 'join_accepted'; yourId: string; world: WorldSyncPayload }
  | { type: 'join_rejected'; reason: string }
  | { type: 'world_state'; world: WorldSyncPayload }
  | {
      type: 'player_update';
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      flashlightOn: boolean;
      inCamera: boolean;
      alive: boolean;
      voiceActive: boolean;
    }
  | {
      type: 'office_action';
      action:
        | 'toggle_west_door'
        | 'toggle_east_door'
        | 'toggle_west_light'
        | 'toggle_east_light'
        | 'watch_pirate_cove';
    }
  | { type: 'pickup_battery'; batteryId: string }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'start_game'; nightNumber: number }
  | { type: 'restart_game'; nightNumber: number }
  | { type: 'sound_event'; sound: string; x?: number; z?: number }
  | { type: 'player_left'; id: string; name: string };
