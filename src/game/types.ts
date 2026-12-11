export type GameModeId =
  | 'campaign'
  | 'tdm'
  | 'ffa'
  | 'survival'
  | 'practice'
  | 'custom';

export type MapId =
  | 'modern_city'
  | 'green_forest'
  | 'desert_base'
  | 'snow_mountain'
  | 'abandoned_village'
  | 'industrial_zone';

export type WeaponClass = 'ar' | 'sniper' | 'shotgun' | 'smg' | 'pistol';

export type WeaponId =
  | 'm4a1'
  | 'ak47'
  | 'ax50'
  | 'm870'
  | 'mp7'
  | 'p226';

export type SkinId =
  | 'carbon'
  | 'desert_tan'
  | 'arctic_frost'
  | 'forest_camo'
  | 'crimson_ops'
  | 'titanium';

export type OpticId = 'iron' | 'red_dot' | 'holo' | 'acog';
export type BarrelId = 'standard' | 'suppressor';
export type MagId = 'standard' | 'extended';

export type OperatorCamoId =
  | 'urban_slate'
  | 'woodland'
  | 'desert_coyote'
  | 'arctic_alpine'
  | 'night_ops';

export type HelmetStyle = 'ops_core' | 'ballistic_mask' | 'recon_boonie';

export type CameraMode = 'fps' | 'tps';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type TimeOfDay = 'day' | 'sunset' | 'night' | 'dynamic';

export type WeatherType = 'clear' | 'rain' | 'fog' | 'snow';

export type TeamId = 'alpha' | 'bravo' | 'none';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  weaponClass: WeaponClass;
  slot: 'primary' | 'secondary';
  damage: number;
  headshotMult: number;
  fireRateMs: number;
  reloadTimeMs: number;
  magSize: number;
  reserveAmmo: number;
  pellets: number;
  spreadHip: number;
  spreadAds: number;
  recoilKick: number;
  range: number;
  adsFov: number;
  moveSpeedMult: number;
  automatic: boolean;
  description: string;
}

export interface WeaponLoadout {
  primaryId: WeaponId;
  secondaryId: WeaponId;
  skinId: SkinId;
  opticId: OpticId;
  barrelId: BarrelId;
  magId: MagId;
}

export interface OperatorProfile {
  username: string;
  level: number;
  xp: number;
  kills: number;
  deaths: number;
  wins: number;
  matchesPlayed: number;
  camoId: OperatorCamoId;
  helmet: HelmetStyle;
  friends: string[];
}

export interface MobileButtonLayout {
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  scale: number; // 0.7 - 1.4
}

export interface MobileHudConfig {
  enabled: 'auto' | 'always' | 'off';
  joystick: MobileButtonLayout;
  shoot: MobileButtonLayout;
  aim: MobileButtonLayout;
  jump: MobileButtonLayout;
  crouch: MobileButtonLayout;
  reload: MobileButtonLayout;
  switchWeapon: MobileButtonLayout;
  grenade: MobileButtonLayout;
}

export interface GameSettings {
  quality: GraphicsQuality;
  adaptiveResolution: boolean;
  resolutionScale: number;
  fov: number;
  sensitivity: number;
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  showFps: boolean;
  invertY: boolean;
  mobileHud: MobileHudConfig;
}

export interface MatchConfig {
  mode: GameModeId;
  mapId: MapId;
  isMultiplayer: boolean;
  roomId?: string;
  roomCode?: string;
  team: TeamId;
  botCount: number;
  campaignStage?: number;
  matchDurationSec: number;
  scoreLimit: number;
  withBots?: boolean;
}

export interface HudState {
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  grenades: number;
  weaponId: WeaponId;
  weaponName: string;
  weaponSlot: 'primary' | 'secondary';
  isReloading: boolean;
  reloadProgress: number;
  isAiming: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
  cameraMode: CameraMode;
  spread: number;
  hitmarker: 'none' | 'body' | 'head' | 'kill';
  damageIndicatorAngle: number | null;
  timeRemainingSec: number;
  alphaScore: number;
  bravoScore: number;
  playerKills: number;
  playerDeaths: number;
  playerScore: number;
  waveNumber: number;
  campaignObjective: string;
  campaignProgress: string;
  respawnTimer: number;
  isDead: boolean;
  fps: number;
  pingMs: number;
  pointerLocked: boolean;
  killFeed: KillFeedEntry[];
  scoreboard: ScoreboardEntry[];
  radarBlips: RadarBlip[];
  playerYaw: number;
  playerPos: { x: number; z: number };
  matchPhase: 'countdown' | 'active' | 'ended';
  countdownSec: number;
  winnerText: string;
}

export interface KillFeedEntry {
  id: string;
  killer: string;
  victim: string;
  weapon: string;
  isHeadshot: boolean;
  killerTeam: TeamId;
  victimTeam: TeamId;
  timestamp: number;
}

export interface ScoreboardEntry {
  id: string;
  name: string;
  team: TeamId;
  kills: number;
  deaths: number;
  score: number;
  ping: number;
  isLocal: boolean;
  isBot: boolean;
  alive: boolean;
}

export interface RadarBlip {
  id: string;
  x: number;
  z: number;
  team: TeamId;
  isHostile: boolean;
}

export interface RoomSummary {
  id: string;
  code: string;
  name: string;
  hostName: string;
  mode: GameModeId;
  mapId: MapId;
  playerCount: number;
  maxPlayers: number;
  isPrivate: boolean;
  status: 'lobby' | 'playing';
  withBots: boolean;
}

export interface RoomPlayerInfo {
  id: string;
  name: string;
  team: TeamId;
  ready: boolean;
  isHost: boolean;
  ping: number;
  camoId: OperatorCamoId;
  weaponId: WeaponId;
}

export interface RoomDetails {
  id: string;
  code: string;
  name: string;
  hostId: string;
  mode: GameModeId;
  mapId: MapId;
  isPrivate: boolean;
  status: 'lobby' | 'playing';
  withBots: boolean;
  maxPlayers: number;
  players: RoomPlayerInfo[];
}

export interface FriendInvite {
  id: string;
  fromName: string;
  roomCode: string;
  roomName: string;
  mapId: MapId;
  mode: GameModeId;
  timestamp: number;
}
