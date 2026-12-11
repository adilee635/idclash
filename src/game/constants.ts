import {
  GameModeId,
  GameSettings,
  MapId,
  OperatorCamoId,
  OperatorProfile,
  SkinId,
  WeaponId,
  WeaponLoadout,
  WeaponSpec,
} from './types';

export interface MapMetadata {
  id: MapId;
  name: string;
  region: string;
  description: string;
  tacticalNotes: string;
  sizeMeters: number;
  defaultWeather: 'clear' | 'rain' | 'fog' | 'snow';
  defaultTime: 'day' | 'sunset' | 'night';
  previewImage?: string;
  accentColor: string;
}

export const MAPS: Record<MapId, MapMetadata> = {
  modern_city: {
    id: 'modern_city',
    name: 'Modern City',
    region: 'Metro Sector 7',
    description: 'High-rise avenues, active construction scaffolding, APC roadblocks, and urban storefronts.',
    tacticalNotes: 'Close-to-mid range street corridors with elevated sightlines and vehicle cover.',
    sizeMeters: 160,
    defaultWeather: 'clear',
    defaultTime: 'day',
    previewImage: '/assets/aistudio/2_b0b2ace6.jpg',
    accentColor: '#38bdf8',
  },
  green_forest: {
    id: 'green_forest',
    name: 'Green Forest',
    region: 'Carpathian Ridge',
    description: 'Dense pine timberland, granite boulders, mountain valley, and a shallow river crossing.',
    tacticalNotes: 'Flank through tree lines and use terrain elevation; watch for distant ridge snipers.',
    sizeMeters: 180,
    defaultWeather: 'fog',
    defaultTime: 'sunset',
    previewImage: '/assets/aistudio/1_96def67b.jpg',
    accentColor: '#22c55e',
  },
  desert_base: {
    id: 'desert_base',
    name: 'Desert Military Base',
    region: 'Outpost Khamsin',
    description: 'Fortified FOB with HESCO blast walls, guard watchtowers, comms arrays, and sandbag trenches.',
    tacticalNotes: 'Balanced compound combat with central killzone and flanking shipping container alleys.',
    sizeMeters: 160,
    defaultWeather: 'clear',
    defaultTime: 'day',
    previewImage: '/assets/aistudio/4_8450751c.jpg',
    accentColor: '#f59e0b',
  },
  snow_mountain: {
    id: 'snow_mountain',
    name: 'Snow Mountain',
    region: 'Alpine Peak 4200',
    description: 'Frozen glacial basin surrounded by jagged snowy peaks, ice lake, and alpine bunkers.',
    tacticalNotes: 'Long-range engagements across the frozen lake with rocky flank routes.',
    sizeMeters: 180,
    defaultWeather: 'snow',
    defaultTime: 'day',
    previewImage: '/assets/aistudio/3_6fd154d2.jpg',
    accentColor: '#93c5fd',
  },
  abandoned_village: {
    id: 'abandoned_village',
    name: 'Abandoned Village',
    region: 'Old Pripyat Outskirts',
    description: 'Weathered timber cottages, cobblestone square, collapsed stone walls, and storage barns.',
    tacticalNotes: 'Tight house-to-house clearing with multiple doorway ambushes and courtyard crosses.',
    sizeMeters: 150,
    defaultWeather: 'rain',
    defaultTime: 'sunset',
    accentColor: '#a3e635',
  },
  industrial_zone: {
    id: 'industrial_zone',
    name: 'Industrial Zone',
    region: 'Port Refinery 9',
    description: 'Heavy steel factories, stacked cargo containers, overhead gantry cranes, and chemical silos.',
    tacticalNotes: 'Vertical catwalks and dense container mazes ideal for SMG and shotgun pushes.',
    sizeMeters: 160,
    defaultWeather: 'fog',
    defaultTime: 'night',
    accentColor: '#fb923c',
  },
};

export const MAP_LIST: MapMetadata[] = Object.values(MAPS);

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  m4a1: {
    id: 'm4a1',
    name: 'M4A1 Tactical',
    weaponClass: 'ar',
    slot: 'primary',
    damage: 27,
    headshotMult: 1.9,
    fireRateMs: 92,
    reloadTimeMs: 1850,
    magSize: 30,
    reserveAmmo: 150,
    pellets: 1,
    spreadHip: 0.028,
    spreadAds: 0.005,
    recoilKick: 0.018,
    range: 140,
    adsFov: 52,
    moveSpeedMult: 0.96,
    automatic: true,
    description: 'Balanced NATO carbine with reliable accuracy, controllable recoil, and modular rails.',
  },
  ak47: {
    id: 'ak47',
    name: 'AK-47 Vanguard',
    weaponClass: 'ar',
    slot: 'primary',
    damage: 34,
    headshotMult: 2.0,
    fireRateMs: 112,
    reloadTimeMs: 2050,
    magSize: 30,
    reserveAmmo: 150,
    pellets: 1,
    spreadHip: 0.036,
    spreadAds: 0.008,
    recoilKick: 0.026,
    range: 145,
    adsFov: 54,
    moveSpeedMult: 0.94,
    automatic: true,
    description: 'High-caliber 7.62mm assault rifle delivering heavy stopping power per shot.',
  },
  ax50: {
    id: 'ax50',
    name: 'AX-50 Longshot',
    weaponClass: 'sniper',
    slot: 'primary',
    damage: 96,
    headshotMult: 2.5,
    fireRateMs: 1100,
    reloadTimeMs: 2500,
    magSize: 5,
    reserveAmmo: 30,
    pellets: 1,
    spreadHip: 0.075,
    spreadAds: 0.0008,
    recoilKick: 0.06,
    range: 240,
    adsFov: 24,
    moveSpeedMult: 0.88,
    automatic: false,
    description: 'Anti-materiel bolt-action sniper rifle capable of one-shot headshots across the map.',
  },
  m870: {
    id: 'm870',
    name: 'M870 Breacher',
    weaponClass: 'shotgun',
    slot: 'primary',
    damage: 18,
    headshotMult: 1.5,
    fireRateMs: 680,
    reloadTimeMs: 2150,
    magSize: 8,
    reserveAmmo: 48,
    pellets: 8,
    spreadHip: 0.068,
    spreadAds: 0.044,
    recoilKick: 0.045,
    range: 42,
    adsFov: 58,
    moveSpeedMult: 0.95,
    automatic: false,
    description: '12-gauge tactical pump shotgun firing 8 buckshot pellets for devastating room clearing.',
  },
  mp7: {
    id: 'mp7',
    name: 'MP7 Shadow',
    weaponClass: 'smg',
    slot: 'primary',
    damage: 21,
    headshotMult: 1.75,
    fireRateMs: 66,
    reloadTimeMs: 1550,
    magSize: 40,
    reserveAmmo: 200,
    pellets: 1,
    spreadHip: 0.025,
    spreadAds: 0.011,
    recoilKick: 0.013,
    range: 85,
    adsFov: 58,
    moveSpeedMult: 1.04,
    automatic: true,
    description: 'High-velocity submachine gun built for aggressive flanking and rapid close-quarters fire.',
  },
  p226: {
    id: 'p226',
    name: 'P226 Sidearm',
    weaponClass: 'pistol',
    slot: 'secondary',
    damage: 28,
    headshotMult: 1.9,
    fireRateMs: 185,
    reloadTimeMs: 1250,
    magSize: 15,
    reserveAmmo: 75,
    pellets: 1,
    spreadHip: 0.022,
    spreadAds: 0.006,
    recoilKick: 0.016,
    range: 75,
    adsFov: 60,
    moveSpeedMult: 1.06,
    automatic: false,
    description: 'Dependable 9mm tactical sidearm with crisp trigger response and fast draw speed.',
  },
};

export const PRIMARY_WEAPON_IDS: WeaponId[] = ['m4a1', 'ak47', 'ax50', 'm870', 'mp7'];
export const SECONDARY_WEAPON_IDS: WeaponId[] = ['p226'];

export const SKINS: Record<
  SkinId,
  { id: SkinId; name: string; primaryHex: number; accentHex: number; roughness: number; metalness: number; swatch: string }
> = {
  carbon: {
    id: 'carbon',
    name: 'Matte Carbon',
    primaryHex: 0x1e242b,
    accentHex: 0x3b424c,
    roughness: 0.55,
    metalness: 0.5,
    swatch: '#1e242b',
  },
  desert_tan: {
    id: 'desert_tan',
    name: 'Desert Tan',
    primaryHex: 0x9b825d,
    accentHex: 0x4b4234,
    roughness: 0.65,
    metalness: 0.25,
    swatch: '#9b825d',
  },
  arctic_frost: {
    id: 'arctic_frost',
    name: 'Arctic Frost',
    primaryHex: 0xd1dbe6,
    accentHex: 0x475569,
    roughness: 0.42,
    metalness: 0.35,
    swatch: '#cbd5e1',
  },
  forest_camo: {
    id: 'forest_camo',
    name: 'Woodland Green',
    primaryHex: 0x3d5238,
    accentHex: 0x2a3327,
    roughness: 0.68,
    metalness: 0.25,
    swatch: '#3d5238',
  },
  crimson_ops: {
    id: 'crimson_ops',
    name: 'Crimson Spec-Ops',
    primaryHex: 0x20232a,
    accentHex: 0xb91c1c,
    roughness: 0.36,
    metalness: 0.72,
    swatch: '#b91c1c',
  },
  titanium: {
    id: 'titanium',
    name: 'Brushed Titanium',
    primaryHex: 0x7c8694,
    accentHex: 0xd97706,
    roughness: 0.24,
    metalness: 0.88,
    swatch: '#7c8694',
  },
};

export const OPERATOR_CAMOS: Record<
  OperatorCamoId,
  { id: OperatorCamoId; name: string; bodyHex: number; vestHex: number; swatch: string }
> = {
  urban_slate: {
    id: 'urban_slate',
    name: 'Urban Slate',
    bodyHex: 0x334155,
    vestHex: 0x1e293b,
    swatch: '#334155',
  },
  woodland: {
    id: 'woodland',
    name: 'Woodland Recon',
    bodyHex: 0x3f4f36,
    vestHex: 0x293224,
    swatch: '#3f4f36',
  },
  desert_coyote: {
    id: 'desert_coyote',
    name: 'Desert Coyote',
    bodyHex: 0x927855,
    vestHex: 0x5c4b34,
    swatch: '#927855',
  },
  arctic_alpine: {
    id: 'arctic_alpine',
    name: 'Arctic Alpine',
    bodyHex: 0xcbd5e1,
    vestHex: 0x64748b,
    swatch: '#cbd5e1',
  },
  night_ops: {
    id: 'night_ops',
    name: 'Night Ops',
    bodyHex: 0x18181b,
    vestHex: 0x27272a,
    swatch: '#18181b',
  },
};

export interface GameModeMeta {
  id: GameModeId;
  name: string;
  shortName: string;
  description: string;
  defaultDurationSec: number;
  defaultScoreLimit: number;
}

export const GAME_MODES: Record<GameModeId, GameModeMeta> = {
  campaign: {
    id: 'campaign',
    name: 'Single Player Campaign',
    shortName: 'Campaign',
    description: 'Multi-stage tactical operations against entrenched enemy squads with escalating objectives.',
    defaultDurationSec: 420,
    defaultScoreLimit: 25,
  },
  tdm: {
    id: 'tdm',
    name: 'Team Deathmatch (5v5)',
    shortName: 'TDM 5v5',
    description: 'Alpha vs Bravo 5v5 squad combat. First team to 40 eliminations claims victory.',
    defaultDurationSec: 360,
    defaultScoreLimit: 40,
  },
  ffa: {
    id: 'ffa',
    name: 'Free For All',
    shortName: 'Free For All',
    description: 'Every operator for themselves. High-tempo solo combat to 25 kills.',
    defaultDurationSec: 300,
    defaultScoreLimit: 25,
  },
  survival: {
    id: 'survival',
    name: 'Team Survival',
    shortName: 'Survival',
    description: 'Hold the sector with allied operators against increasingly armored waves of hostiles.',
    defaultDurationSec: 480,
    defaultScoreLimit: 100,
  },
  practice: {
    id: 'practice',
    name: 'Practice Mode',
    shortName: 'Practice',
    description: 'Zero-pressure tactical range with live targets, weapon testing, and camera tuning.',
    defaultDurationSec: 600,
    defaultScoreLimit: 999,
  },
  custom: {
    id: 'custom',
    name: 'Custom Private Room',
    shortName: 'Custom',
    description: 'Configurable multiplayer lobby with invite codes, team selection, and optional bots.',
    defaultDurationSec: 360,
    defaultScoreLimit: 40,
  },
};

export const CAMPAIGN_MISSIONS: Array<{
  stage: number;
  title: string;
  mapId: MapId;
  objective: string;
  targetKills: number;
  botCount: number;
}> = [
  {
    stage: 1,
    title: 'Operation Sandstorm',
    mapId: 'desert_base',
    objective: 'Eliminate hostile garrison at Outpost Khamsin',
    targetKills: 12,
    botCount: 5,
  },
  {
    stage: 2,
    title: 'Operation Timberline',
    mapId: 'green_forest',
    objective: 'Clear enemy recon scouts across Carpathian Ridge',
    targetKills: 15,
    botCount: 6,
  },
  {
    stage: 3,
    title: 'Operation Blackout',
    mapId: 'modern_city',
    objective: 'Secure Metro Sector 7 from armored vanguard',
    targetKills: 18,
    botCount: 7,
  },
  {
    stage: 4,
    title: 'Operation Frostbite',
    mapId: 'snow_mountain',
    objective: 'Neutralize alpine sniper division at Peak 4200',
    targetKills: 20,
    botCount: 8,
  },
];

export const DEFAULT_LOADOUT: WeaponLoadout = {
  primaryId: 'm4a1',
  secondaryId: 'p226',
  skinId: 'carbon',
  opticId: 'red_dot',
  barrelId: 'standard',
  magId: 'standard',
};

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'high',
  adaptiveResolution: true,
  resolutionScale: 1.0,
  fov: 78,
  sensitivity: 1.0,
  cameraMode: 'fps',
  timeOfDay: 'day',
  weather: 'clear',
  masterVolume: 0.75,
  sfxVolume: 0.85,
  musicVolume: 0.35,
  showFps: true,
  invertY: false,
  mobileHud: {
    enabled: 'auto',
    joystick: { x: 14, y: 74, scale: 1.0 },
    shoot: { x: 86, y: 72, scale: 1.1 },
    aim: { x: 74, y: 66, scale: 0.95 },
    jump: { x: 88, y: 50, scale: 0.95 },
    crouch: { x: 75, y: 84, scale: 0.9 },
    reload: { x: 64, y: 82, scale: 0.9 },
    switchWeapon: { x: 86, y: 34, scale: 0.9 },
    grenade: { x: 64, y: 64, scale: 0.9 },
  },
};

export const DEFAULT_PROFILE: OperatorProfile = {
  username: `Shadow-${Math.floor(100 + Math.random() * 899)}`,
  level: 1,
  xp: 0,
  kills: 0,
  deaths: 0,
  wins: 0,
  matchesPlayed: 0,
  camoId: 'urban_slate',
  helmet: 'ops_core',
  friends: ['Ghost-01', 'Valkyrie-7', 'Nomad-3'],
};
