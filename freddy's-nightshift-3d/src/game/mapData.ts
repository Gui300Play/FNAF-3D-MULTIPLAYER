import { AnimatronicId, CameraId, BatteryItemState } from './types';

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY?: number;
  kind?: 'wall' | 'table' | 'stage' | 'prop';
  id?: string;
}

export interface WallSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height?: number;
  thickness?: number;
  material?: 'fnaf' | 'kitchen' | 'dark';
  hasWindow?: {
    offsetStart: number; // along segment
    offsetEnd: number;
    bottomY: number;
    topY: number;
  };
}

export interface RoomZone {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface SecurityCameraDef {
  id: CameraId;
  label: string;
  roomName: string;
  pos: [number, number, number];
  lookAt: [number, number, number];
  audioOnly?: boolean;
  mapX: number; // 0-100% for minimap UI
  mapY: number; // 0-100% for minimap UI
}

export interface WaypointDef {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  roomName: string;
  isAmbushSpot?: boolean;
  next: Record<AnimatronicId, string[]>;
}

export const WALL_HEIGHT = 4.2;
export const WALL_THICKNESS = 0.34;

export const ROOM_ZONES: RoomZone[] = [
  { id: 'stage', name: 'Palco Principal (Show Stage)', minX: -6, maxX: 6, minZ: -26, maxZ: -20 },
  { id: 'dining', name: 'Área de Jantar (Dining Area)', minX: -12, maxX: 12, minZ: -20, maxZ: -2 },
  { id: 'backstage', name: 'Bastidores (Backstage)', minX: -20, maxX: -12, minZ: -20, maxZ: -13.5 },
  { id: 'pirate_cove', name: 'Enseada do Pirata (Pirate Cove)', minX: -20, maxX: -12, minZ: -13.5, maxZ: -5.5 },
  { id: 'restrooms', name: 'Banheiros (Restrooms)', minX: 12, maxX: 20, minZ: -20, maxZ: -12 },
  { id: 'kitchen', name: 'Cozinha (Kitchen)', minX: 12, maxX: 20, minZ: -12, maxZ: -3 },
  { id: 'west_hall', name: 'Corredor Oeste (West Hall)', minX: -8.5, maxX: -4.5, minZ: -2, maxZ: 14 },
  { id: 'supply_closet', name: 'Armário de Suprimentos', minX: -14, maxX: -8.5, minZ: 1.5, maxZ: 6.5 },
  { id: 'east_hall', name: 'Corredor Leste (East Hall)', minX: 4.5, maxX: 8.5, minZ: -2, maxZ: 14 },
  { id: 'office', name: 'Escritório de Segurança', minX: -4.5, maxX: 4.5, minZ: 7.5, maxZ: 14 },
];

export const WALL_SEGMENTS: WallSegment[] = [
  // Show Stage perimeter
  { x1: -6, z1: -26, x2: 6, z2: -26 },
  { x1: -6, z1: -26, x2: -6, z2: -20 },
  { x1: 6, z1: -26, x2: 6, z2: -20 },

  // Dining Area North flanks
  { x1: -12, z1: -20, x2: -6, z2: -20 },
  { x1: 6, z1: -20, x2: 12, z2: -20 },

  // Dining Area West wall (gaps for Backstage -18.2..-15.6 & Pirate Cove -12.2..-6.8)
  { x1: -12, z1: -20, x2: -12, z2: -18.2 },
  { x1: -12, z1: -15.6, x2: -12, z2: -12.2 },
  { x1: -12, z1: -6.8, x2: -12, z2: -2.0 },

  // Dining Area East wall (gaps for Restrooms -17.5..-14.8 & Kitchen -8.8..-6.2)
  { x1: 12, z1: -20, x2: 12, z2: -17.5 },
  { x1: 12, z1: -14.8, x2: 12, z2: -8.8 },
  { x1: 12, z1: -6.2, x2: 12, z2: -2.0 },

  // Dining Area South wall (gaps for West Hall -8.5..-4.5 & East Hall 4.5..8.5)
  { x1: -12, z1: -2.0, x2: -8.5, z2: -2.0 },
  { x1: -4.5, z1: -2.0, x2: 4.5, z2: -2.0 },
  { x1: 8.5, z1: -2.0, x2: 12, z2: -2.0 },

  // Backstage outer walls
  { x1: -20, z1: -20, x2: -12, z2: -20, material: 'dark' },
  { x1: -20, z1: -20, x2: -20, z2: -13.5, material: 'dark' },
  { x1: -20, z1: -13.5, x2: -12, z2: -13.5, material: 'dark' },

  // Pirate Cove outer walls
  { x1: -20, z1: -13.5, x2: -20, z2: -5.5 },
  { x1: -20, z1: -5.5, x2: -12, z2: -5.5 },

  // Restrooms outer walls
  { x1: 12, z1: -20, x2: 20, z2: -20, material: 'kitchen' },
  { x1: 20, z1: -20, x2: 20, z2: -12, material: 'kitchen' },
  { x1: 12, z1: -12, x2: 20, z2: -12, material: 'kitchen' },

  // Kitchen outer walls
  { x1: 20, z1: -12, x2: 20, z2: -3, material: 'kitchen' },
  { x1: 12, z1: -3, x2: 20, z2: -3, material: 'kitchen' },

  // West Hall outer West wall (gap for Supply Closet 2.8..5.2)
  { x1: -8.5, z1: -2.0, x2: -8.5, z2: 2.8 },
  { x1: -8.5, z1: 5.2, x2: -8.5, z2: 14.0 },
  { x1: -8.5, z1: 14.0, x2: -4.5, z2: 14.0 },

  // West Hall East wall / Security Office West wall (door gap 8.4..10.4, window 10.9..12.8)
  { x1: -4.5, z1: -2.0, x2: -4.5, z2: 8.4 },
  {
    x1: -4.5,
    z1: 10.4,
    x2: -4.5,
    z2: 14.0,
    hasWindow: { offsetStart: 0.5, offsetEnd: 2.4, bottomY: 1.15, topY: 2.65 },
  },

  // Supply Closet outer walls
  { x1: -14.0, z1: 1.5, x2: -8.5, z2: 1.5, material: 'dark' },
  { x1: -14.0, z1: 1.5, x2: -14.0, z2: 6.5, material: 'dark' },
  { x1: -14.0, z1: 6.5, x2: -8.5, z2: 6.5, material: 'dark' },

  // East Hall outer East wall & South wall
  { x1: 8.5, z1: -2.0, x2: 8.5, z2: 14.0 },
  { x1: 4.5, z1: 14.0, x2: 8.5, z2: 14.0 },

  // East Hall West wall / Security Office East wall (door gap 8.4..10.4, window 10.9..12.8)
  { x1: 4.5, z1: -2.0, x2: 4.5, z2: 8.4 },
  {
    x1: 4.5,
    z1: 10.4,
    x2: 4.5,
    z2: 14.0,
    hasWindow: { offsetStart: 0.5, offsetEnd: 2.4, bottomY: 1.15, topY: 2.65 },
  },

  // Security Office North (front wall) and South (back wall)
  { x1: -4.5, z1: 7.5, x2: 4.5, z2: 7.5 },
  { x1: -4.5, z1: 14.0, x2: 4.5, z2: 14.0 },
];

export const SECURITY_CAMERAS: SecurityCameraDef[] = [
  {
    id: 'CAM_1A',
    label: 'CAM 1A',
    roomName: 'Palco Principal',
    pos: [0, 3.65, -18.8],
    lookAt: [0, 1.8, -24.0],
    mapX: 50,
    mapY: 12,
  },
  {
    id: 'CAM_1B',
    label: 'CAM 1B',
    roomName: 'Área de Jantar',
    pos: [-10.8, 3.7, -3.2],
    lookAt: [2.0, 1.1, -14.5],
    mapX: 50,
    mapY: 34,
  },
  {
    id: 'CAM_1C',
    label: 'CAM 1C',
    roomName: 'Enseada do Pirata',
    pos: [-12.6, 3.3, -6.4],
    lookAt: [-17.5, 1.5, -10.5],
    mapX: 24,
    mapY: 42,
  },
  {
    id: 'CAM_5',
    label: 'CAM 5',
    roomName: 'Bastidores',
    pos: [-13.0, 3.4, -14.5],
    lookAt: [-18.2, 1.3, -18.0],
    mapX: 20,
    mapY: 24,
  },
  {
    id: 'CAM_7',
    label: 'CAM 7',
    roomName: 'Banheiros',
    pos: [13.0, 3.4, -13.0],
    lookAt: [18.5, 1.3, -17.5],
    mapX: 80,
    mapY: 25,
  },
  {
    id: 'CAM_6',
    label: 'CAM 6',
    roomName: 'Cozinha (Somente Áudio)',
    pos: [13.0, 3.4, -4.0],
    lookAt: [18.0, 1.2, -9.0],
    audioOnly: true,
    mapX: 80,
    mapY: 48,
  },
  {
    id: 'CAM_2A',
    label: 'CAM 2A',
    roomName: 'Corredor Oeste',
    pos: [-6.5, 3.6, -1.2],
    lookAt: [-6.5, 1.2, 11.5],
    mapX: 35,
    mapY: 66,
  },
  {
    id: 'CAM_2B',
    label: 'CAM 2B',
    roomName: 'Esquina Oeste',
    pos: [-8.0, 3.4, 13.4],
    lookAt: [-5.2, 1.5, 8.8],
    mapX: 35,
    mapY: 82,
  },
  {
    id: 'CAM_3',
    label: 'CAM 3',
    roomName: 'Armário de Suprimentos',
    pos: [-9.2, 3.4, 5.8],
    lookAt: [-13.0, 1.1, 2.5],
    mapX: 18,
    mapY: 72,
  },
  {
    id: 'CAM_4A',
    label: 'CAM 4A',
    roomName: 'Corredor Leste',
    pos: [6.5, 3.6, -1.2],
    lookAt: [6.5, 1.2, 11.5],
    mapX: 65,
    mapY: 66,
  },
  {
    id: 'CAM_4B',
    label: 'CAM 4B',
    roomName: 'Esquina Leste',
    pos: [8.0, 3.4, 13.4],
    lookAt: [5.2, 1.5, 8.8],
    mapX: 65,
    mapY: 82,
  },
];

// Classic FNAF 1 Waypoint Graph
export const WAYPOINTS: Record<string, WaypointDef> = {
  stage_freddy: {
    id: 'stage_freddy',
    x: 0,
    y: 0.65,
    z: -23.6,
    yaw: 0,
    roomName: 'Palco Principal',
    next: { freddy: ['stage_exit'], bonnie: [], chica: [], foxy: [] },
  },
  stage_bonnie: {
    id: 'stage_bonnie',
    x: -2.4,
    y: 0.65,
    z: -23.2,
    yaw: 0.12,
    roomName: 'Palco Principal',
    next: { freddy: [], bonnie: ['stage_exit'], chica: [], foxy: [] },
  },
  stage_chica: {
    id: 'stage_chica',
    x: 2.4,
    y: 0.65,
    z: -23.2,
    yaw: -0.12,
    roomName: 'Palco Principal',
    next: { freddy: [], bonnie: [], chica: ['stage_exit'], foxy: [] },
  },
  stage_exit: {
    id: 'stage_exit',
    x: 0,
    y: 0,
    z: -19.2,
    yaw: 0,
    roomName: 'Área de Jantar',
    next: {
      freddy: ['dining_east', 'stage_freddy'],
      bonnie: ['dining_west', 'backstage_door', 'stage_bonnie'],
      chica: ['dining_east', 'restrooms_door', 'stage_chica'],
      foxy: [],
    },
  },
  dining_west: {
    id: 'dining_west',
    x: -7.5,
    y: 0,
    z: -14.2,
    yaw: 0.45,
    roomName: 'Área de Jantar',
    next: {
      freddy: [],
      bonnie: ['backstage_door', 'alley_dining_west', 'west_hall_entry', 'stage_exit'],
      chica: [],
      foxy: [],
    },
  },
  alley_dining_west: {
    id: 'alley_dining_west',
    x: -10.8,
    y: 0,
    z: -3.8,
    yaw: 0.95,
    roomName: 'Beco Escuro (Oeste)',
    isAmbushSpot: true,
    next: {
      freddy: [],
      bonnie: ['west_hall_entry', 'dining_west'],
      chica: [],
      foxy: [],
    },
  },
  backstage_door: {
    id: 'backstage_door',
    x: -11.0,
    y: 0,
    z: -16.9,
    yaw: 0.85,
    roomName: 'Área de Jantar',
    next: {
      freddy: [],
      bonnie: ['backstage_inside', 'dining_west'],
      chica: [],
      foxy: [],
    },
  },
  backstage_inside: {
    id: 'backstage_inside',
    x: -14.6,
    y: 0,
    z: -16.9,
    yaw: Math.PI / 2,
    roomName: 'Bastidores',
    isAmbushSpot: true,
    next: {
      freddy: [],
      bonnie: ['backstage_door'],
      chica: [],
      foxy: [],
    },
  },
  dining_east: {
    id: 'dining_east',
    x: 7.5,
    y: 0,
    z: -14.2,
    yaw: -0.45,
    roomName: 'Área de Jantar',
    next: {
      freddy: ['restrooms_door', 'alley_dining_east', 'east_hall_entry', 'stage_exit'],
      bonnie: [],
      chica: ['restrooms_door', 'kitchen_door', 'alley_dining_east', 'east_hall_entry', 'stage_exit'],
      foxy: [],
    },
  },
  alley_dining_east: {
    id: 'alley_dining_east',
    x: 10.8,
    y: 0,
    z: -3.8,
    yaw: -0.95,
    roomName: 'Beco Escuro (Leste)',
    isAmbushSpot: true,
    next: {
      freddy: ['east_hall_entry', 'dining_east'],
      bonnie: [],
      chica: ['east_hall_entry', 'dining_east'],
      foxy: [],
    },
  },
  restrooms_door: {
    id: 'restrooms_door',
    x: 11.2,
    y: 0,
    z: -16.1,
    yaw: -0.85,
    roomName: 'Área de Jantar',
    next: {
      freddy: ['restrooms_inside', 'east_hall_entry'],
      bonnie: [],
      chica: ['restrooms_inside', 'kitchen_door'],
      foxy: [],
    },
  },
  restrooms_inside: {
    id: 'restrooms_inside',
    x: 15.2,
    y: 0,
    z: -16.1,
    yaw: -Math.PI / 2,
    roomName: 'Banheiros',
    isAmbushSpot: true,
    next: {
      freddy: ['restrooms_door'],
      bonnie: [],
      chica: ['restrooms_door'],
      foxy: [],
    },
  },
  kitchen_door: {
    id: 'kitchen_door',
    x: 11.2,
    y: 0,
    z: -7.5,
    yaw: -0.85,
    roomName: 'Área de Jantar',
    next: {
      freddy: ['kitchen_inside', 'east_hall_entry'],
      bonnie: [],
      chica: ['kitchen_inside', 'east_hall_entry'],
      foxy: [],
    },
  },
  kitchen_inside: {
    id: 'kitchen_inside',
    x: 14.4,
    y: 0,
    z: -7.5,
    yaw: -Math.PI / 2,
    roomName: 'Cozinha',
    isAmbushSpot: true,
    next: {
      freddy: ['kitchen_door'],
      bonnie: [],
      chica: ['kitchen_door'],
      foxy: [],
    },
  },
  pirate_cove_hidden: {
    id: 'pirate_cove_hidden',
    x: -17.6,
    y: 0.45,
    z: -9.5,
    yaw: Math.PI / 2,
    roomName: 'Enseada do Pirata',
    next: { freddy: [], bonnie: [], chica: [], foxy: ['pirate_cove_peek'] },
  },
  pirate_cove_peek: {
    id: 'pirate_cove_peek',
    x: -16.2,
    y: 0.45,
    z: -9.5,
    yaw: Math.PI / 2,
    roomName: 'Enseada do Pirata',
    next: { freddy: [], bonnie: [], chica: [], foxy: ['pirate_cove_out'] },
  },
  pirate_cove_out: {
    id: 'pirate_cove_out',
    x: -13.6,
    y: 0,
    z: -9.5,
    yaw: Math.PI / 2,
    roomName: 'Enseada do Pirata',
    next: { freddy: [], bonnie: [], chica: [], foxy: ['west_hall_entry'] },
  },
  west_hall_entry: {
    id: 'west_hall_entry',
    x: -6.5,
    y: 0,
    z: -1.5,
    yaw: 0.2,
    roomName: 'Corredor Oeste',
    next: {
      freddy: [],
      bonnie: ['west_hall_mid', 'alley_dining_west', 'dining_west'],
      chica: [],
      foxy: ['west_door_outside'],
    },
  },
  west_hall_mid: {
    id: 'west_hall_mid',
    x: -6.5,
    y: 0,
    z: 4.0,
    yaw: 0.3,
    roomName: 'Corredor Oeste',
    next: {
      freddy: [],
      bonnie: ['supply_closet_inside', 'west_hall_corner', 'west_door_outside', 'west_hall_entry'],
      chica: [],
      foxy: ['west_door_outside'],
    },
  },
  supply_closet_inside: {
    id: 'supply_closet_inside',
    x: -10.8,
    y: 0,
    z: 4.0,
    yaw: Math.PI / 2,
    roomName: 'Armário de Suprimentos',
    isAmbushSpot: true,
    next: {
      freddy: [],
      bonnie: ['west_hall_mid'],
      chica: [],
      foxy: [],
    },
  },
  west_hall_corner: {
    id: 'west_hall_corner',
    x: -7.3,
    y: 0,
    z: 12.6,
    yaw: Math.PI * 0.72,
    roomName: 'Esquina Oeste',
    isAmbushSpot: true,
    next: {
      freddy: [],
      bonnie: ['west_door_outside'],
      chica: [],
      foxy: [],
    },
  },
  west_door_outside: {
    id: 'west_door_outside',
    x: -5.6,
    y: 0,
    z: 9.4,
    yaw: Math.PI / 2,
    roomName: 'Porta Oeste',
    next: {
      freddy: [],
      bonnie: ['office_center', 'dining_west'],
      chica: [],
      foxy: ['office_center', 'pirate_cove_hidden'],
    },
  },
  east_hall_entry: {
    id: 'east_hall_entry',
    x: 6.5,
    y: 0,
    z: -1.5,
    yaw: -0.2,
    roomName: 'Corredor Leste',
    next: {
      freddy: ['east_hall_mid', 'alley_dining_east', 'dining_east'],
      bonnie: [],
      chica: ['east_hall_mid', 'alley_dining_east', 'dining_east'],
      foxy: [],
    },
  },
  east_hall_mid: {
    id: 'east_hall_mid',
    x: 6.5,
    y: 0,
    z: 5.0,
    yaw: -0.3,
    roomName: 'Corredor Leste',
    next: {
      freddy: ['east_hall_corner', 'east_door_outside', 'east_hall_entry'],
      bonnie: [],
      chica: ['east_hall_corner', 'east_door_outside', 'east_hall_entry'],
      foxy: [],
    },
  },
  east_hall_corner: {
    id: 'east_hall_corner',
    x: 7.3,
    y: 0,
    z: 12.6,
    yaw: -Math.PI * 0.72,
    roomName: 'Esquina Leste',
    isAmbushSpot: true,
    next: {
      freddy: ['east_door_outside'],
      bonnie: [],
      chica: ['east_door_outside'],
      foxy: [],
    },
  },
  east_door_outside: {
    id: 'east_door_outside',
    x: 5.6,
    y: 0,
    z: 9.4,
    yaw: -Math.PI / 2,
    roomName: 'Porta Leste',
    next: {
      freddy: ['office_center', 'east_hall_mid'],
      bonnie: [],
      chica: ['office_center', 'dining_east'],
      foxy: [],
    },
  },
  office_center: {
    id: 'office_center',
    x: 0,
    y: 0,
    z: 11.2,
    yaw: 0,
    roomName: 'Escritório de Segurança',
    next: {
      freddy: ['east_hall_mid'],
      bonnie: ['west_hall_mid'],
      chica: ['east_hall_mid'],
      foxy: ['pirate_cove_hidden'],
    },
  },
};

// Only 4 scarce batteries hidden in risky areas — conserve your flashlight!
export function createInitialBatteries(): BatteryItemState[] {
  return [
    { id: 'bat_dining_center', x: 0.0, y: 0.96, z: -11.0, collected: false, respawnTimer: 0 },
    { id: 'bat_backstage', x: -17.5, y: 0.95, z: -15.0, collected: false, respawnTimer: 0 },
    { id: 'bat_kitchen', x: 16.5, y: 1.02, z: -5.2, collected: false, respawnTimer: 0 },
    { id: 'bat_supply', x: -12.2, y: 0.2, z: 3.0, collected: false, respawnTimer: 0 },
  ];
}

export function getRoomNameAt(x: number, z: number): string {
  for (const room of ROOM_ZONES) {
    if (x >= room.minX && x <= room.maxX && z >= room.minZ && z <= room.maxZ) {
      return room.name;
    }
  }
  return "Freddy Fazbear's Pizza";
}

export const WEST_DOOR_COLLIDER: AABB = {
  id: 'west_door',
  minX: -4.75,
  maxX: -4.25,
  minZ: 8.35,
  maxZ: 10.45,
};

export const EAST_DOOR_COLLIDER: AABB = {
  id: 'east_door',
  minX: 4.25,
  maxX: 4.75,
  minZ: 8.35,
  maxZ: 10.45,
};

export const PLAYER_SPAWN_POINTS: Array<[number, number, number]> = [
  [0.0, 1.65, 11.4],
  [-1.6, 1.65, 11.8],
  [1.6, 1.65, 11.8],
  [-2.6, 1.65, 12.4],
  [2.6, 1.65, 12.4],
  [0.0, 1.65, 12.7],
];
