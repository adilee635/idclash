import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audioEngine } from './audio';
import { CAMPAIGN_MISSIONS, MAPS, WEAPONS } from './constants';
import { ColliderBox, MapBuildResult, buildMapScene } from './maps';
import { OperatorRigHandle, WeaponVisualHandle, buildOperatorModel, buildWeaponModel } from './models';
import { ProceduralTexturePack, createProceduralTexturePack } from './textures';
import {
  CameraMode,
  GameSettings,
  HudState,
  KillFeedEntry,
  MatchConfig,
  OperatorProfile,
  RadarBlip,
  ScoreboardEntry,
  TeamId,
  WeaponId,
  WeaponLoadout,
} from './types';

export interface RemotePlayerSnapshot {
  id: string;
  name: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouch: boolean;
  hp: number;
  armor: number;
  kills: number;
  deaths: number;
  score: number;
  ping: number;
  weaponId: WeaponId;
  camoId: OperatorProfile['camoId'];
  helmet: OperatorProfile['helmet'];
  alive: boolean;
}

export interface MultiplayerBridge {
  localPlayerId: string;
  sendState: (state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouch: boolean;
    weaponId: WeaponId;
  }) => void;
  sendFire: (weaponId: WeaponId, origin: [number, number, number], dir: [number, number, number]) => void;
  sendHit: (targetId: string, damage: number, isHeadshot: boolean, weaponId: WeaponId) => void;
  sendGrenade: (origin: [number, number, number], vel: [number, number, number]) => void;
}

interface BotActor {
  id: string;
  name: string;
  team: TeamId;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  armor: number;
  kills: number;
  deaths: number;
  score: number;
  alive: boolean;
  respawnTimer: number;
  weaponId: WeaponId;
  rig: OperatorRigHandle;
  waypointIdx: number;
  fireCooldown: number;
  strafeDir: number;
  strafeTimer: number;
  recoil: number;
}

interface RemoteActor {
  id: string;
  snapshot: RemotePlayerSnapshot;
  displayPos: THREE.Vector3;
  displayYaw: number;
  displayPitch: number;
  rig: OperatorRigHandle;
  recoil: number;
}

interface TracerFX {
  line: THREE.Line;
  life: number;
}

interface ImpactParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface GrenadeEntity {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  ownerId: string;
  ownerName: string;
  ownerTeam: TeamId;
}

// Module-level reusable math objects (zero GC churn inside render loop)
const _vec3 = new THREE.Vector3();
const _vec3b = new THREE.Vector3();
const _vec3c = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _skyDay = new THREE.Color(0x87b8de);
const _skySunset = new THREE.Color(0xc97b54);
const _skyNight = new THREE.Color(0x0c1424);
const _fogColor = new THREE.Color();

export class ShadowStrikeEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private mapData: MapBuildResult;
  private isSoftwareGl: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private muzzleLight: THREE.PointLight;
  private weatherPoints: THREE.Points | null = null;
  private weatherVelocities: Float32Array | null = null;

  private config: MatchConfig;
  private settings: GameSettings;
  private loadout: WeaponLoadout;
  private profile: OperatorProfile;
  private mpBridge: MultiplayerBridge | null = null;

  private onHudUpdate: (hud: HudState) => void;
  private onMatchEnd: (hud: HudState) => void;
  private onPauseToggle: () => void;

  // Player state
  private playerPos = new THREE.Vector3(0, 1, 45);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0;
  private playerPitch = 0;
  private isGrounded = false;
  private isCrouching = false;
  private isSprinting = false;
  private isAiming = false;
  private isFiring = false;
  private cameraMode: CameraMode;

  private health = 100;
  private maxHealth = 100;
  private armor = 50;
  private maxArmor = 100;
  private grenades = 2;
  private playerKills = 0;
  private playerDeaths = 0;
  private playerScore = 0;
  private isDead = false;
  private respawnTimer = 0;

  // Weapons
  private activeSlot: 'primary' | 'secondary' = 'primary';
  private ammoState: Record<'primary' | 'secondary', { mag: number; reserve: number }> = {
    primary: { mag: 30, reserve: 150 },
    secondary: { mag: 15, reserve: 75 },
  };
  private fireCooldown = 0;
  private isReloading = false;
  private reloadElapsed = 0;
  private recoilOffset = 0;
  private screenShake = 0;
  private walkBobPhase = 0;
  private footstepTimer = 0;
  private muzzleFlashTimer = 0;

  private fpsWeaponHandle: WeaponVisualHandle | null = null;
  private localTpsRig: OperatorRigHandle | null = null;

  // Actors & FX
  private bots: BotActor[] = [];
  private remotes = new Map<string, RemoteActor>();
  private tracers: TracerFX[] = [];
  private particles: ImpactParticle[] = [];
  private activeGrenades: GrenadeEntity[] = [];
  private tracerGeoPool: THREE.BufferGeometry[] = [];

  // Match state
  private matchPhase: 'countdown' | 'active' | 'ended' = 'countdown';
  private countdownSec = 3;
  private timeRemainingSec = 360;
  private alphaScore = 0;
  private bravoScore = 0;
  private waveNumber = 1;
  private waveSpawnPending = false;
  private killFeed: KillFeedEntry[] = [];
  private hitmarkerState: 'none' | 'body' | 'head' | 'kill' = 'none';
  private hitmarkerTimer = 0;
  private damageIndicatorAngle: number | null = null;
  private damageIndicatorTimer = 0;
  private winnerText = '';

  // Input
  private keys: Record<string, boolean> = {};
  private pointerLocked = false;
  private paused = false;
  private touchMove = { x: 0, y: 0 };
  private disposed = false;

  // Loop & Timing
  private frameId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private hudSyncAccum = 0;
  private mpSyncAccum = 0;
  private fpsSamples: number[] = [];
  private currentFps = 60;
  private currentPing = 18;
  private currentResScale = 1.0;
  private timeCycleOffset = 0;

  // Reusable shared particle geometry/material
  private sparkGeo: THREE.BoxGeometry;
  private sparkMat: THREE.MeshBasicMaterial;
  private grenadeGeo: THREE.SphereGeometry;
  private grenadeMat: THREE.MeshStandardMaterial;

  constructor(params: {
    container: HTMLElement;
    config: MatchConfig;
    settings: GameSettings;
    loadout: WeaponLoadout;
    profile: OperatorProfile;
    mpBridge?: MultiplayerBridge | null;
    onHudUpdate: (hud: HudState) => void;
    onMatchEnd: (hud: HudState) => void;
    onPauseToggle: () => void;
  }) {
    this.container = params.container;
    this.config = params.config;
    this.settings = params.settings;
    this.loadout = params.loadout;
    this.profile = params.profile;
    this.mpBridge = params.mpBridge || null;
    this.onHudUpdate = params.onHudUpdate;
    this.onMatchEnd = params.onMatchEnd;
    this.onPauseToggle = params.onPauseToggle;
    this.cameraMode = params.settings.cameraMode;
    this.timeRemainingSec = params.config.matchDurationSec;
    this.currentResScale = params.settings.resolutionScale;

    // 1. Software WebGL detection (only regulates rendering cost)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.settings.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.applyQualitySettings();
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // Scene & Studio PMREM Environment
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87b8de);
    this.scene.fog = new THREE.FogExp2(0x87b8de, 0.0085);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera (must be added to scene so FPS weapon viewmodel renders!)
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, w / h, 0.08, 320);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // 3-Point Sky & Sun Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0xbbe0ff, 0x3b332a, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
    this.sunLight.position.set(55, 85, 40);
    this.sunLight.castShadow = !this.isSoftwareGl && this.settings.quality !== 'low';
    const shadowSize =
      this.settings.quality === 'ultra' ? 2048 : this.settings.quality === 'high' ? 1536 : 1024;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 220;
    const d = 82;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    this.muzzleLight = new THREE.PointLight(0xffaa33, 0, 12, 2);
    this.camera.add(this.muzzleLight);
    this.muzzleLight.position.set(0.2, -0.1, -0.9);

    // Shared FX resources
    this.sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb84d });
    this.grenadeGeo = new THREE.SphereGeometry(0.11, 10, 10);
    this.grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3f4f36, roughness: 0.6, metalness: 0.35 });

    // Textures & Map
    this.textures = createProceduralTexturePack(this.renderer.capabilities.getMaxAnisotropy());
    this.mapData = buildMapScene(this.config.mapId, this.textures, this.settings.quality);
    this.scene.add(this.mapData.group);

    // Initialize Player Weapons & TPS Rig
    this.initAmmo();
    this.rebuildPlayerWeapons();

    // Weather & Time of day
    this.buildWeatherSystem();
    this.updateAtmosphere(0);

    // Spawn Local Player & Bots
    this.respawnLocalPlayer(true);
    this.spawnInitialBots();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Audio Ambience
    audioEngine.setVolumes(this.settings.masterVolume, this.settings.sfxVolume, this.settings.musicVolume);
    audioEngine.startAmbience(this.settings.weather);

    // Events
    this.bindEvents();

    // Start Game Loop
    this.lastTime = performance.now();
    this.loop();
  }

  private initAmmo() {
    const pSpec = WEAPONS[this.loadout.primaryId];
    const sSpec = WEAPONS[this.loadout.secondaryId];
    const magMult = this.loadout.magId === 'extended' ? 1.35 : 1.0;
    const pMag = Math.round(pSpec.magSize * magMult);
    const sMag = Math.round(sSpec.magSize * magMult);
    this.ammoState = {
      primary: { mag: pMag, reserve: pSpec.reserveAmmo },
      secondary: { mag: sMag, reserve: sSpec.reserveAmmo },
    };
  }

  private getCurrentWeaponId(): WeaponId {
    return this.activeSlot === 'primary' ? this.loadout.primaryId : this.loadout.secondaryId;
  }

  private getCurrentMagMax(): number {
    const spec = WEAPONS[this.getCurrentWeaponId()];
    const magMult = this.loadout.magId === 'extended' ? 1.35 : 1.0;
    return Math.round(spec.magSize * magMult);
  }

  private rebuildPlayerWeapons() {
    if (this.fpsWeaponHandle) {
      this.camera.remove(this.fpsWeaponHandle.group);
      this.fpsWeaponHandle.dispose();
    }
    const wId = this.getCurrentWeaponId();
    this.fpsWeaponHandle = buildWeaponModel(
      wId,
      this.loadout.skinId,
      this.loadout.opticId,
      this.loadout.barrelId,
      this.loadout.magId,
      true,
    );
    this.fpsWeaponHandle.group.position.set(0.24, -0.22, -0.42);
    this.fpsWeaponHandle.group.visible = this.cameraMode === 'fps';
    this.camera.add(this.fpsWeaponHandle.group);

    if (!this.localTpsRig) {
      this.localTpsRig = buildOperatorModel(
        'local',
        this.config.team,
        this.profile.camoId,
        this.profile.helmet,
        wId,
        undefined,
        false,
      );
      this.scene.add(this.localTpsRig.root);
    } else {
      this.localTpsRig.setWeapon(
        wId,
        this.loadout.skinId,
        this.loadout.opticId,
        this.loadout.barrelId,
        this.loadout.magId,
      );
    }
    this.localTpsRig.root.visible = this.cameraMode === 'tps' && !this.isDead;
  }

  public applyQualitySettings() {
    const q = this.settings.quality;
    const baseRatio =
      q === 'low' ? 0.72 : q === 'medium' ? 0.85 : q === 'high' ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5);
    const ratio = this.isSoftwareGl ? 1.0 : Math.max(0.55, baseRatio * this.currentResScale);
    this.renderer.setPixelRatio(ratio);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.sunLight) {
      this.sunLight.castShadow = !this.isSoftwareGl && q !== 'low';
    }
  }

  public updateSettings(next: GameSettings) {
    const prevWeather = this.settings.weather;
    this.settings = next;
    this.cameraMode = next.cameraMode;
    if (this.fpsWeaponHandle) {
      this.fpsWeaponHandle.group.visible = this.cameraMode === 'fps' && !this.isDead;
    }
    if (this.localTpsRig) {
      this.localTpsRig.root.visible = this.cameraMode === 'tps' && !this.isDead;
    }
    this.applyQualitySettings();
    audioEngine.setVolumes(next.masterVolume, next.sfxVolume, next.musicVolume);
    if (prevWeather !== next.weather) {
      this.buildWeatherSystem();
      audioEngine.startAmbience(next.weather);
    }
  }

  public toggleCameraMode() {
    this.cameraMode = this.cameraMode === 'fps' ? 'tps' : 'fps';
    this.settings = { ...this.settings, cameraMode: this.cameraMode };
    if (this.fpsWeaponHandle) {
      this.fpsWeaponHandle.group.visible = this.cameraMode === 'fps' && !this.isDead;
    }
    if (this.localTpsRig) {
      this.localTpsRig.root.visible = this.cameraMode === 'tps' && !this.isDead;
    }
  }

  public setPaused(p: boolean) {
    this.paused = p;
    if (p && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.isFiring = false;
    this.isAiming = false;
    this.keys = {};
  }

  public requestLock() {
    if (this.paused || this.matchPhase === 'ended') return;
    if (this.renderer.domElement.requestPointerLock) {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch {
        // Mobile or sandboxed iframe fallback
      }
    }
  }

  // Mobile touch input API
  public setTouchMove(x: number, y: number) {
    this.touchMove.x = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMove.y = THREE.MathUtils.clamp(y, -1, 1);
  }

  public addTouchLook(dx: number, dy: number) {
    const sens = 0.0032 * this.settings.sensitivity * (this.isAiming ? 0.55 : 1.0);
    this.playerYaw -= dx * sens;
    this.playerPitch = THREE.MathUtils.clamp(
      this.playerPitch - dy * sens * (this.settings.invertY ? -1 : 1),
      -1.45,
      1.45,
    );
  }

  public setTouchFire(firing: boolean) {
    this.isFiring = firing;
    if (firing && !WEAPONS[this.getCurrentWeaponId()].automatic) {
      this.tryFireWeapon();
    }
  }

  public setTouchAim(aiming: boolean) {
    this.isAiming = aiming;
  }

  public triggerJump() {
    if (this.isGrounded && !this.isDead) {
      this.playerVel.y = 8.4;
      this.isGrounded = false;
      this.isCrouching = false;
    }
  }

  public triggerCrouch() {
    this.isCrouching = !this.isCrouching;
  }

  public triggerReload() {
    if (this.isDead || this.isReloading) return;
    const slot = this.ammoState[this.activeSlot];
    const maxMag = this.getCurrentMagMax();
    if (slot.mag >= maxMag || slot.reserve <= 0) return;
    this.isReloading = true;
    this.reloadElapsed = 0;
    this.isAiming = false;
    audioEngine.playReload();
  }

  public switchWeapon() {
    if (this.isDead) return;
    this.activeSlot = this.activeSlot === 'primary' ? 'secondary' : 'primary';
    this.isReloading = false;
    this.isAiming = false;
    this.rebuildPlayerWeapons();
    audioEngine.playUiClick();
  }

  public throwGrenade() {
    if (this.isDead || this.grenades <= 0 || this.matchPhase !== 'active') return;
    this.grenades--;

    const eyeY = this.playerPos.y + (this.isCrouching ? 1.05 : 1.62);
    _dir.set(0, 0, -1).applyEuler(new THREE.Euler(this.playerPitch, this.playerYaw, 0, 'YXZ')).normalize();
    const origin = new THREE.Vector3(this.playerPos.x, eyeY, this.playerPos.z).addScaledVector(_dir, 0.7);
    const vel = _dir.clone().multiplyScalar(17.5);
    vel.y += 4.2;

    this.spawnGrenadeEntity(origin, vel, this.mpBridge?.localPlayerId || 'local', this.profile.username, this.config.team);
    this.mpBridge?.sendGrenade([origin.x, origin.y, origin.z], [vel.x, vel.y, vel.z]);
    audioEngine.playUiClick();
  }

  public spawnRemoteGrenade(
    origin: [number, number, number],
    vel: [number, number, number],
    ownerId: string,
    ownerName: string,
    ownerTeam: TeamId,
  ) {
    this.spawnGrenadeEntity(
      new THREE.Vector3(origin[0], origin[1], origin[2]),
      new THREE.Vector3(vel[0], vel[1], vel[2]),
      ownerId,
      ownerName,
      ownerTeam,
    );
  }

  private spawnGrenadeEntity(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    ownerId: string,
    ownerName: string,
    ownerTeam: TeamId,
  ) {
    const mesh = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
    mesh.position.copy(pos);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.activeGrenades.push({ mesh, pos, vel, fuse: 2.1, ownerId, ownerName, ownerTeam });
  }

  // Multiplayer Sync Receivers
  public syncRemotePlayers(snapshots: RemotePlayerSnapshot[]) {
    if (this.disposed) return;
    const seen = new Set<string>();
    const localId = this.mpBridge?.localPlayerId;

    for (const snap of snapshots) {
      if (snap.id === localId) {
        this.currentPing = snap.ping;
        continue;
      }
      seen.add(snap.id);
      let remote = this.remotes.get(snap.id);
      if (!remote) {
        const rig = buildOperatorModel(
          snap.id,
          snap.team,
          snap.camoId,
          snap.helmet,
          snap.weaponId,
          snap.name,
          true,
        );
        rig.root.position.set(snap.x, snap.y, snap.z);
        this.scene.add(rig.root);
        remote = {
          id: snap.id,
          snapshot: snap,
          displayPos: new THREE.Vector3(snap.x, snap.y, snap.z),
          displayYaw: snap.yaw,
          displayPitch: snap.pitch,
          rig,
          recoil: 0,
        };
        this.remotes.set(snap.id, remote);
      } else {
        if (remote.snapshot.weaponId !== snap.weaponId) {
          remote.rig.setWeapon(snap.weaponId, 'carbon', 'red_dot', 'standard', 'standard');
        }
        remote.snapshot = snap;
      }
    }

    for (const [id, remote] of this.remotes.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(remote.rig.root);
        remote.rig.dispose();
        this.remotes.delete(id);
      }
    }
  }

  public handleRemoteFire(shooterId: string, weaponId: WeaponId, origin: [number, number, number], dir: [number, number, number]) {
    const o = new THREE.Vector3(origin[0], origin[1], origin[2]);
    const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
    const spec = WEAPONS[weaponId] || WEAPONS.m4a1;
    audioEngine.playGunshot(spec.weaponClass, false, o);
    const end = o.clone().addScaledVector(d, 45);
    this.spawnTracer(o, end);
    const remote = this.remotes.get(shooterId);
    if (remote) remote.recoil = 0.08;
  }

  public applyIncomingDamage(amount: number, attackerName: string, attackerTeam: TeamId, attackerPos?: [number, number, number], weaponName = 'M4A1 Tactical', isHeadshot = false) {
    if (this.isDead || this.matchPhase !== 'active') return;
    if (attackerPos) {
      const dx = attackerPos[0] - this.playerPos.x;
      const dz = attackerPos[2] - this.playerPos.z;
      const worldAngle = Math.atan2(dx, -dz);
      this.damageIndicatorAngle = worldAngle + this.playerYaw;
      this.damageIndicatorTimer = 1.1;
    }

    // Armor absorbs 55% until depleted
    let remaining = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, Math.round(amount * 0.55));
      this.armor -= absorbed;
      remaining -= absorbed;
    }
    this.health = Math.max(0, this.health - remaining);
    this.screenShake = Math.min(0.06, this.screenShake + 0.025);

    if (this.health <= 0) {
      this.isDead = true;
      this.respawnTimer = 3.2;
      this.playerDeaths++;
      this.isAiming = false;
      this.isFiring = false;
      if (this.fpsWeaponHandle) this.fpsWeaponHandle.group.visible = false;
      if (this.localTpsRig) this.localTpsRig.root.visible = true;

      if (attackerTeam === 'alpha') this.alphaScore++;
      else if (attackerTeam === 'bravo') this.bravoScore++;

      this.pushKillFeed(attackerName, this.profile.username, weaponName, isHeadshot, attackerTeam, this.config.team);
    }
  }

  public applyServerKillEvent(entry: KillFeedEntry, alphaScore: number, bravoScore: number) {
    this.killFeed = [entry, ...this.killFeed].slice(0, 6);
    this.alphaScore = alphaScore;
    this.bravoScore = bravoScore;
  }

  public applyServerMatchEnd(winnerText: string) {
    this.matchPhase = 'ended';
    this.winnerText = winnerText;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.onMatchEnd(this.buildHudState());
  }

  private buildWeatherSystem() {
    if (this.weatherPoints) {
      this.scene.remove(this.weatherPoints);
      this.weatherPoints.geometry.dispose();
      (this.weatherPoints.material as THREE.Material).dispose();
      this.weatherPoints = null;
      this.weatherVelocities = null;
    }

    const w = this.settings.weather;
    if (w !== 'rain' && w !== 'snow') return;

    const count = this.isSoftwareGl ? 320 : this.settings.quality === 'low' ? 400 : 1200;
    const positions = new Float32Array(count * 3);
    const vels = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 60;
      positions[i * 3 + 1] = Math.random() * 24;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 60;
      vels[i] = w === 'rain' ? 22 + Math.random() * 8 : 2.2 + Math.random() * 1.6;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: w === 'rain' ? 0xb4d4f0 : 0xf1f5f9,
      size: w === 'rain' ? 0.16 : 0.24,
      transparent: true,
      opacity: w === 'rain' ? 0.55 : 0.85,
      depthWrite: false,
    });

    this.weatherPoints = new THREE.Points(geo, mat);
    this.weatherPoints.frustumCulled = false;
    this.weatherVelocities = vels;
    this.scene.add(this.weatherPoints);
  }

  private updateAtmosphere(dt: number) {
    const mode = this.settings.timeOfDay;
    let sunElev = 0.72; // 0 = horizon, 1 = zenith
    let skyCol = _skyDay;
    let sunIntensity = 2.0;

    if (mode === 'sunset') {
      sunElev = 0.22;
      skyCol = _skySunset;
      sunIntensity = 1.45;
      this.sunLight.color.setHex(0xffb570);
    } else if (mode === 'night') {
      sunElev = 0.35;
      skyCol = _skyNight;
      sunIntensity = 0.55;
      this.sunLight.color.setHex(0x8bb4e8);
    } else if (mode === 'dynamic') {
      this.timeCycleOffset += dt * 0.045; // Smooth cycle
      const t = (Math.sin(this.timeCycleOffset) + 1) * 0.5; // 0..1
      if (t > 0.45) {
        skyCol = _fogColor.copy(_skySunset).lerp(_skyDay, (t - 0.45) / 0.55);
        sunElev = 0.22 + ((t - 0.45) / 0.55) * 0.6;
        sunIntensity = 1.3 + ((t - 0.45) / 0.55) * 0.8;
        this.sunLight.color.setHex(0xfff1d6);
      } else {
        skyCol = _fogColor.copy(_skyNight).lerp(_skySunset, t / 0.45);
        sunElev = 0.15 + (t / 0.45) * 0.15;
        sunIntensity = 0.5 + (t / 0.45) * 0.9;
        this.sunLight.color.setHex(0xffb570);
      }
    } else {
      this.sunLight.color.setHex(0xfff1d6);
    }

    // Weather fog adjustments
    let fogDensity = 0.0055;
    if (this.settings.weather === 'fog') fogDensity = 0.019;
    else if (this.settings.weather === 'rain') fogDensity = 0.011;
    else if (this.settings.weather === 'snow') fogDensity = 0.012;

    if (this.mapData && this.config.mapId === 'snow_mountain' && mode === 'day') {
      skyCol = _fogColor.setHex(0xb8d1e8);
    }

    (this.scene.background as THREE.Color).copy(skyCol);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(skyCol);
      this.scene.fog.density = fogDensity;
    }

    this.sunLight.intensity = sunIntensity;
    this.sunLight.position.set(Math.cos(sunElev) * 80, Math.sin(sunElev) * 95 + 15, 45);
    this.hemiLight.intensity = mode === 'night' ? 0.38 : 0.72;

    // Update Weather Particle Field around player
    if (this.weatherPoints && this.weatherVelocities) {
      const attr = this.weatherPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const isSnow = this.settings.weather === 'snow';
      const px = this.playerPos.x;
      const pz = this.playerPos.z;
      for (let i = 0; i < this.weatherVelocities.length; i++) {
        const idx = i * 3;
        arr[idx + 1] -= this.weatherVelocities[i] * dt;
        if (isSnow) {
          arr[idx] += Math.sin(this.elapsed * 1.8 + i) * dt * 0.9;
        }
        if (arr[idx + 1] < this.playerPos.y - 2) {
          arr[idx] = px + (Math.random() - 0.5) * 56;
          arr[idx + 1] = this.playerPos.y + 18 + Math.random() * 8;
          arr[idx + 2] = pz + (Math.random() - 0.5) * 56;
        }
      }
      attr.needsUpdate = true;
    }
  }

  private getSpawnPoint(team: TeamId): THREE.Vector3 {
    const list =
      this.config.mode === 'ffa'
        ? this.mapData.ffaSpawns
        : team === 'alpha'
          ? this.mapData.alphaSpawns
          : this.mapData.bravoSpawns;
    const base = list[Math.floor(Math.random() * list.length)] || new THREE.Vector3(0, 1, 0);
    return base.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 0.2, (Math.random() - 0.5) * 4));
  }

  private respawnLocalPlayer(initial = false) {
    const sp = this.getSpawnPoint(this.config.team);
    this.playerPos.copy(sp);
    this.playerPos.y = Math.max(sp.y, this.mapData.groundHeightAt(sp.x, sp.z));
    this.playerVel.set(0, 0, 0);
    this.playerYaw = this.config.team === 'bravo' ? Math.PI : 0;
    this.playerPitch = 0;
    this.health = 100;
    this.armor = 50;
    this.grenades = 2;
    this.isDead = false;
    this.isCrouching = false;
    if (initial) {
      this.initAmmo();
    } else {
      // Refill primary mag on respawn
      this.ammoState.primary.mag = Math.round(
        WEAPONS[this.loadout.primaryId].magSize * (this.loadout.magId === 'extended' ? 1.35 : 1),
      );
      this.ammoState.primary.reserve = WEAPONS[this.loadout.primaryId].reserveAmmo;
    }
    if (this.fpsWeaponHandle) {
      this.fpsWeaponHandle.group.visible = this.cameraMode === 'fps';
    }
    if (this.localTpsRig) {
      this.localTpsRig.root.visible = this.cameraMode === 'tps';
    }
  }

  private spawnInitialBots() {
    // In online multiplayer without bots enabled, skip local bots
    if (this.config.isMultiplayer && !this.config.withBots) return;

    const botWeapons: WeaponId[] = ['m4a1', 'ak47', 'mp7', 'm870', 'ax50'];
    const callsigns = [
      'Viper-1', 'Kestrel', 'Reaper-4', 'Spectre', 'Raptor', 'Bishop', 'Hawk-9', 'Nomad', 'Titan', 'Frost',
    ];

    let totalEnemyBots = this.config.botCount;
    let allyBots = 0;

    if (this.config.mode === 'tdm' || this.config.mode === 'custom') {
      allyBots = 4;
      totalEnemyBots = 5;
    } else if (this.config.mode === 'survival') {
      allyBots = 2;
      totalEnemyBots = 4 + this.waveNumber * 2;
    } else if (this.config.mode === 'campaign') {
      const mission = CAMPAIGN_MISSIONS[(this.config.campaignStage || 1) - 1] || CAMPAIGN_MISSIONS[0];
      allyBots = 1;
      totalEnemyBots = mission.botCount;
    } else if (this.config.mode === 'practice') {
      allyBots = 0;
      totalEnemyBots = 5;
    }

    const spawnBot = (idx: number, team: TeamId) => {
      const id = `bot_${team}_${idx}_${Date.now()}`;
      const name = team === 'alpha' ? `Ally-${callsigns[idx % callsigns.length]}` : callsigns[idx % callsigns.length];
      const sp = this.getSpawnPoint(team);
      const weaponId = botWeapons[idx % botWeapons.length];
      const camo =
        this.config.mapId === 'snow_mountain'
          ? 'arctic_alpine'
          : this.config.mapId === 'desert_base'
            ? 'desert_coyote'
            : this.config.mapId === 'green_forest'
              ? 'woodland'
              : 'urban_slate';

      const rig = buildOperatorModel(id, team, camo, idx % 2 === 0 ? 'ops_core' : 'ballistic_mask', weaponId, name, true);
      rig.root.position.copy(sp);
      this.scene.add(rig.root);

      const waveScale = this.config.mode === 'survival' ? 1 + (this.waveNumber - 1) * 0.2 : 1;

      this.bots.push({
        id,
        name,
        team,
        pos: sp.clone(),
        vel: new THREE.Vector3(),
        yaw: Math.random() * Math.PI * 2,
        pitch: 0,
        hp: Math.round(100 * waveScale),
        maxHp: Math.round(100 * waveScale),
        armor: this.config.mode === 'survival' ? 30 * this.waveNumber : 25,
        kills: 0,
        deaths: 0,
        score: 0,
        alive: true,
        respawnTimer: 0,
        weaponId,
        rig,
        waypointIdx: Math.floor(Math.random() * this.mapData.waypoints.length),
        fireCooldown: 0.4 + Math.random() * 0.8,
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        strafeTimer: 1.5,
        recoil: 0,
      });
    };

    for (let i = 0; i < allyBots; i++) {
      spawnBot(i, this.config.team);
    }
    const enemyTeam: TeamId = this.config.team === 'alpha' ? 'bravo' : this.config.team === 'bravo' ? 'alpha' : 'none';
    for (let i = 0; i < totalEnemyBots; i++) {
      spawnBot(i + 5, enemyTeam);
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.disposed) return;
    this.keys[e.code] = true;

    if (e.code === 'Escape') {
      this.onPauseToggle();
      return;
    }
    if (this.paused || this.matchPhase === 'ended') return;

    if (e.code === 'KeyR') this.triggerReload();
    if (e.code === 'KeyC') this.triggerCrouch();
    if (e.code === 'KeyV') this.toggleCameraMode();
    if (e.code === 'KeyG') this.throwGrenade();
    if (e.code === 'KeyQ') this.switchWeapon();
    if (e.code === 'Digit1' && this.activeSlot !== 'primary') this.switchWeapon();
    if (e.code === 'Digit2' && this.activeSlot !== 'secondary') this.switchWeapon();
    if (e.code === 'Space') this.triggerJump();
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.paused || this.matchPhase === 'ended') return;
    if (!this.pointerLocked && (e.buttons & 1) === 0 && (e.buttons & 2) === 0) return;
    if (!this.pointerLocked) return;

    const sens = 0.0021 * this.settings.sensitivity * (this.isAiming ? 0.55 : 1.0);
    this.playerYaw -= e.movementX * sens;
    this.playerPitch = THREE.MathUtils.clamp(
      this.playerPitch - e.movementY * sens * (this.settings.invertY ? -1 : 1),
      -1.45,
      1.45,
    );
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.paused || this.matchPhase === 'ended') return;
    if (e.target !== this.renderer.domElement) return;

    if (!this.pointerLocked) {
      this.requestLock();
    }
    if (e.button === 0) {
      this.isFiring = true;
      if (!WEAPONS[this.getCurrentWeaponId()].automatic) {
        this.tryFireWeapon();
      }
    } else if (e.button === 2) {
      this.isAiming = true;
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.isFiring = false;
    if (e.button === 2) this.isAiming = false;
  };

  private tryFireWeapon() {
    if (this.isDead || this.isReloading || this.fireCooldown > 0 || this.matchPhase !== 'active') return;
    const weaponId = this.getCurrentWeaponId();
    const spec = WEAPONS[weaponId];
    const slot = this.ammoState[this.activeSlot];

    if (slot.mag <= 0) {
      this.triggerReload();
      return;
    }

    slot.mag--;
    this.fireCooldown = spec.fireRateMs / 1000;
    this.recoilOffset = Math.min(0.14, this.recoilOffset + spec.recoilKick);
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch + spec.recoilKick * 0.45, -1.45, 1.45);
    this.screenShake = Math.min(0.03, this.screenShake + 0.008);

    const suppressed = this.loadout.barrelId === 'suppressor';
    audioEngine.playGunshot(spec.weaponClass, suppressed);

    // Muzzle flash
    if (this.fpsWeaponHandle) {
      this.fpsWeaponHandle.muzzleFlash.visible = true;
      this.fpsWeaponHandle.muzzleFlash.rotation.z = Math.random() * Math.PI;
    }
    this.muzzleFlashTimer = 0.045;
    this.muzzleLight.intensity = suppressed ? 1.5 : 4.5;

    // Origin for raycast (always center screen from camera forward)
    const camPos = this.camera.getWorldPosition(_vec3);
    const camDir = this.camera.getWorldDirection(_vec3b);

    // Collect enemy hitboxes (bots + remote players)
    const enemyHitboxes: THREE.Object3D[] = [];
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      if (this.config.mode !== 'ffa' && bot.team === this.config.team) continue;
      enemyHitboxes.push(bot.rig.headHitbox, bot.rig.bodyHitbox);
    }
    for (const remote of this.remotes.values()) {
      if (!remote.snapshot.alive) continue;
      if (this.config.mode !== 'ffa' && remote.snapshot.team === this.config.team) continue;
      enemyHitboxes.push(remote.rig.headHitbox, remote.rig.bodyHitbox);
    }

    const spread = this.isAiming ? spec.spreadAds : spec.spreadHip;

    // Muzzle world position for visual tracer start
    const muzzleWorld = new THREE.Vector3();
    if (this.cameraMode === 'fps' && this.fpsWeaponHandle) {
      this.fpsWeaponHandle.muzzlePoint.getWorldPosition(muzzleWorld);
    } else {
      muzzleWorld.copy(camPos).addScaledVector(camDir, 1.2);
    }

    for (let p = 0; p < spec.pellets; p++) {
      _dir
        .copy(camDir)
        .add(
          _vec3c.set(
            (Math.random() - 0.5) * spread * 2,
            (Math.random() - 0.5) * spread * 2,
            (Math.random() - 0.5) * spread * 2,
          ),
        )
        .normalize();

      if (p === 0) {
        this.mpBridge?.sendFire(weaponId, [camPos.x, camPos.y, camPos.z], [_dir.x, _dir.y, _dir.z]);
      }

      _raycaster.set(camPos, _dir);
      _raycaster.near = 0.2;
      _raycaster.far = spec.range;

      const worldHits = _raycaster.intersectObjects(this.mapData.worldHitMeshes, false);
      const worldDist = worldHits.length > 0 ? worldHits[0].distance : spec.range;

      const actorHits = _raycaster.intersectObjects(enemyHitboxes, false);
      let hitEndPoint = camPos.clone().addScaledVector(_dir, worldDist);

      if (actorHits.length > 0 && actorHits[0].distance < worldDist) {
        const hit = actorHits[0];
        hitEndPoint = hit.point.clone();
        const { actorId, isHead } = hit.object.userData as { actorId: string; isHead: boolean };
        const dmg = Math.round(spec.damage * (isHead ? spec.headshotMult : 1.0));
        this.spawnImpactParticles(hit.point, 0xef4444, 5);

        const targetBot = this.bots.find((b) => b.id === actorId);
        if (targetBot) {
          this.damageBot(targetBot, dmg, isHead, spec.name);
        } else if (this.remotes.has(actorId)) {
          this.mpBridge?.sendHit(actorId, dmg, isHead, weaponId);
          this.triggerHitmarker(isHead ? 'head' : 'body');
        }
      } else if (worldHits.length > 0) {
        this.spawnImpactParticles(worldHits[0].point, 0xfbbf24, 4);
      }

      this.spawnTracer(muzzleWorld, hitEndPoint);
    }

    if (slot.mag === 0 && slot.reserve > 0) {
      this.triggerReload();
    }
  }

  private damageBot(bot: BotActor, damage: number, isHeadshot: boolean, weaponName: string) {
    if (!bot.alive) return;
    let rem = damage;
    if (bot.armor > 0) {
      const abs = Math.min(bot.armor, Math.round(damage * 0.5));
      bot.armor -= abs;
      rem -= abs;
    }
    bot.hp -= rem;

    if (bot.hp <= 0) {
      bot.hp = 0;
      bot.alive = false;
      bot.deaths++;
      bot.respawnTimer = this.config.mode === 'survival' ? 999 : 4.0;

      this.playerKills++;
      this.playerScore += isHeadshot ? 150 : 100;
      if (this.config.team === 'alpha') this.alphaScore++;
      else if (this.config.team === 'bravo') this.bravoScore++;
      else this.alphaScore++; // FFA tracking

      this.triggerHitmarker('kill');
      this.pushKillFeed(this.profile.username, bot.name, weaponName, isHeadshot, this.config.team, bot.team);
    } else {
      this.triggerHitmarker(isHeadshot ? 'head' : 'body');
    }
  }

  private triggerHitmarker(type: 'body' | 'head' | 'kill') {
    this.hitmarkerState = type;
    this.hitmarkerTimer = 0.16;
    audioEngine.playHitmarker(type === 'head' || type === 'kill');
  }

  private pushKillFeed(
    killer: string,
    victim: string,
    weapon: string,
    isHeadshot: boolean,
    killerTeam: TeamId,
    victimTeam: TeamId,
  ) {
    const entry: KillFeedEntry = {
      id: `${Date.now()}_${Math.random()}`,
      killer,
      victim,
      weapon,
      isHeadshot,
      killerTeam,
      victimTeam,
      timestamp: Date.now(),
    };
    this.killFeed = [entry, ...this.killFeed].slice(0, 6);
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3) {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.78 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.055 });
  }

  private spawnImpactParticles(point: THREE.Vector3, colorHex: number, count: number) {
    for (let i = 0; i < count; i++) {
      const mat = this.sparkMat.clone();
      mat.color.setHex(colorHex);
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(point);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 7,
          2 + Math.random() * 5,
          (Math.random() - 0.5) * 7,
        ),
        life: 0.25 + Math.random() * 0.2,
      });
    }
  }

  // Sliding AABB collision resolver
  private resolveActorCollision(pos: THREE.Vector3, vel: THREE.Vector3, radius: number, height: number) {
    const b = this.mapData.bounds;
    pos.x = THREE.MathUtils.clamp(pos.x, -b, b);
    pos.z = THREE.MathUtils.clamp(pos.z, -b, b);

    let floorY = this.mapData.groundHeightAt(pos.x, pos.z);

    for (const c of this.mapData.colliders) {
      if (pos.x + radius > c.minX && pos.x - radius < c.maxX && pos.z + radius > c.minZ && pos.z - radius < c.maxZ) {
        // Standing on top of box/bridge/crate
        if (pos.y >= c.maxY - 0.45 && vel.y <= 0.1) {
          floorY = Math.max(floorY, c.maxY);
          continue;
        }
        // Horizontal push-out if overlapping vertically
        if (pos.y + height > c.minY + 0.1 && pos.y < c.maxY - 0.15) {
          const penLeft = pos.x + radius - c.minX;
          const penRight = c.maxX - (pos.x - radius);
          const penFront = pos.z + radius - c.minZ;
          const penBack = c.maxZ - (pos.z - radius);
          const minPen = Math.min(penLeft, penRight, penFront, penBack);

          if (minPen === penLeft) pos.x = c.minX - radius;
          else if (minPen === penRight) pos.x = c.maxX + radius;
          else if (minPen === penFront) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }

    if (pos.y <= floorY) {
      pos.y = floorY;
      vel.y = 0;
      return true;
    }
    return false;
  }

  private updatePlayer(dt: number) {
    if (this.isDead) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.respawnLocalPlayer(false);
      }
      if (this.localTpsRig) {
        this.localTpsRig.root.position.copy(this.playerPos);
        this.localTpsRig.root.rotation.y = this.playerYaw;
        this.localTpsRig.updateAnimation(dt, 0, this.isCrouching, true, this.playerPitch, 0);
      }
      return;
    }

    const spec = WEAPONS[this.getCurrentWeaponId()];
    const forwardInput = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0) - this.touchMove.y;
    const strafeInput = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0) + this.touchMove.x;

    const moving = Math.abs(forwardInput) > 0.05 || Math.abs(strafeInput) > 0.05;
    this.isSprinting = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) && moving && !this.isAiming && !this.isCrouching;

    const baseSpeed = this.isCrouching ? 3.8 : this.isSprinting ? 9.6 : this.isAiming ? 4.4 : 6.4;
    const speed = baseSpeed * spec.moveSpeedMult;

    _forward.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));

    _vec3.set(0, 0, 0).addScaledVector(_forward, forwardInput).addScaledVector(_right, strafeInput);
    if (_vec3.lengthSq() > 1) _vec3.normalize();

    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, _vec3.x * speed, 14, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, _vec3.z * speed, 14, dt);
    this.playerVel.y -= 22 * dt;

    this.playerPos.addScaledVector(this.playerVel, dt);
    this.isGrounded = this.resolveActorCollision(this.playerPos, this.playerVel, 0.48, this.isCrouching ? 1.2 : 1.78);

    // Footsteps
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.isGrounded && horizSpeed > 1.5) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        audioEngine.playFootstep(this.isSprinting);
        this.footstepTimer = this.isSprinting ? 0.3 : 0.46;
      }
      this.walkBobPhase += dt * (this.isSprinting ? 13 : 8.5);
    } else {
      this.walkBobPhase = 0;
    }

    // Weapon cooldown & reload
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.isFiring && spec.automatic && this.matchPhase === 'active') {
      this.tryFireWeapon();
    }
    if (this.isReloading) {
      this.reloadElapsed += dt * 1000;
      if (this.reloadElapsed >= spec.reloadTimeMs) {
        const slot = this.ammoState[this.activeSlot];
        const maxMag = this.getCurrentMagMax();
        const needed = maxMag - slot.mag;
        const take = Math.min(needed, slot.reserve);
        slot.mag += take;
        slot.reserve -= take;
        this.isReloading = false;
        this.reloadElapsed = 0;
      }
    }

    // Recoil & muzzle flash decay
    this.recoilOffset = THREE.MathUtils.damp(this.recoilOffset, 0, 14, dt);
    this.screenShake = THREE.MathUtils.damp(this.screenShake, 0, 16, dt);
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        if (this.fpsWeaponHandle) this.fpsWeaponHandle.muzzleFlash.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Camera Positioning (Smooth FPS vs TPS)
    const targetFov = this.isAiming ? spec.adsFov : this.settings.fov + (this.isSprinting ? 5 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }

    const eyeHeight = this.isCrouching ? 1.08 : 1.66;
    const shakeX = (Math.random() - 0.5) * this.screenShake;
    const shakeY = (Math.random() - 0.5) * this.screenShake;

    if (this.cameraMode === 'fps') {
      const bobY = this.isGrounded && horizSpeed > 1 ? Math.sin(this.walkBobPhase) * 0.035 : 0;
      this.camera.position.set(
        this.playerPos.x + shakeX,
        this.playerPos.y + eyeHeight + bobY + shakeY,
        this.playerPos.z,
      );
      this.camera.rotation.set(this.playerPitch, this.playerYaw, 0, 'YXZ');

      // FPS Viewmodel damping (ADS centering + reload dip + recoil)
      if (this.fpsWeaponHandle) {
        const isSniperAds = this.isAiming && this.getCurrentWeaponId() === 'ax50';
        this.fpsWeaponHandle.group.visible = !isSniperAds;
        const targetX = this.isAiming ? 0.0 : 0.24;
        const targetY = this.isReloading ? -0.38 : this.isAiming ? -0.145 : -0.22;
        const targetZ = this.isAiming ? -0.32 : -0.42;

        const g = this.fpsWeaponHandle.group;
        g.position.x = THREE.MathUtils.damp(g.position.x, targetX + Math.cos(this.walkBobPhase * 0.5) * 0.008, 16, dt);
        g.position.y = THREE.MathUtils.damp(g.position.y, targetY + Math.sin(this.walkBobPhase) * 0.009, 16, dt);
        g.position.z = THREE.MathUtils.damp(g.position.z, targetZ + this.recoilOffset * 0.55, 18, dt);
        g.rotation.x = THREE.MathUtils.damp(
          g.rotation.x,
          (this.isReloading ? -0.45 : 0) + this.recoilOffset * 1.1,
          16,
          dt,
        );
      }
    } else {
      // Third-Person Over-the-Shoulder Camera with wall pull-in
      const shoulderAnchor = _vec3.set(
        this.playerPos.x + Math.cos(this.playerYaw) * 0.65,
        this.playerPos.y + 1.65,
        this.playerPos.z - Math.sin(this.playerYaw) * 0.65,
      );
      const backDir = _vec3b
        .set(0, 0, 1)
        .applyEuler(new THREE.Euler(this.playerPitch, this.playerYaw, 0, 'YXZ'))
        .normalize();
      let camDist = this.isAiming ? 1.9 : 3.2;

      _raycaster.set(shoulderAnchor, backDir);
      _raycaster.near = 0.2;
      _raycaster.far = camDist;
      const camBlocks = _raycaster.intersectObjects(this.mapData.worldHitMeshes, false);
      if (camBlocks.length > 0) {
        camDist = Math.max(0.65, camBlocks[0].distance - 0.25);
      }

      this.camera.position.copy(shoulderAnchor).addScaledVector(backDir, camDist);
      this.camera.position.x += shakeX;
      this.camera.position.y += shakeY;
      this.camera.rotation.set(this.playerPitch, this.playerYaw, 0, 'YXZ');

      if (this.localTpsRig) {
        this.localTpsRig.root.position.copy(this.playerPos);
        this.localTpsRig.root.rotation.y = this.playerYaw;
        this.localTpsRig.updateAnimation(dt, horizSpeed, this.isCrouching, false, this.playerPitch, this.recoilOffset);
      }
    }

    audioEngine.updateListener(this.playerPos, this.playerYaw);
  }

  private updateBots(dt: number) {
    if (this.bots.length === 0) return;

    for (const bot of this.bots) {
      if (!bot.alive) {
        bot.rig.updateAnimation(dt, 0, false, true, 0, 0);
        if (this.config.mode !== 'survival') {
          bot.respawnTimer -= dt;
          if (bot.respawnTimer <= 0) {
            const sp = this.getSpawnPoint(bot.team);
            bot.pos.copy(sp);
            bot.hp = bot.maxHp;
            bot.armor = 25;
            bot.alive = true;
          }
        }
        continue;
      }

      bot.recoil = THREE.MathUtils.damp(bot.recoil, 0, 12, dt);
      if (bot.fireCooldown > 0) bot.fireCooldown -= dt;

      // Find nearest hostile (local player or opposing bots)
      let targetPos: THREE.Vector3 | null = null;
      let targetIsLocal = false;
      let targetBot: BotActor | null = null;
      let bestDist = 75;

      const isHostileToLocal = this.config.mode === 'ffa' || bot.team !== this.config.team;
      if (isHostileToLocal && !this.isDead && this.config.mode !== 'practice') {
        const d = bot.pos.distanceTo(this.playerPos);
        if (d < bestDist) {
          bestDist = d;
          targetPos = this.playerPos;
          targetIsLocal = true;
        }
      }

      for (const other of this.bots) {
        if (!other.alive || other.id === bot.id) continue;
        if (this.config.mode !== 'ffa' && other.team === bot.team) continue;
        const d = bot.pos.distanceTo(other.pos);
        if (d < bestDist) {
          bestDist = d;
          targetPos = other.pos;
          targetIsLocal = false;
          targetBot = other;
        }
      }

      // Check Line of Sight
      let hasLos = false;
      if (targetPos && this.matchPhase === 'active') {
        const eyeOrigin = _vec3.set(bot.pos.x, bot.pos.y + 1.5, bot.pos.z);
        const aimAt = _vec3b.set(targetPos.x, targetPos.y + 1.35, targetPos.z);
        _dir.subVectors(aimAt, eyeOrigin);
        const dist = _dir.length();
        _dir.normalize();
        _raycaster.set(eyeOrigin, _dir);
        _raycaster.near = 0.4;
        _raycaster.far = dist;
        const blockers = _raycaster.intersectObjects(this.mapData.worldHitMeshes, false);
        hasLos = blockers.length === 0;
      }

      let moveSpeed = 4.5;
      if (hasLos && targetPos) {
        // Aim smoothly toward target & strafe tactically
        const dx = targetPos.x - bot.pos.x;
        const dz = targetPos.z - bot.pos.z;
        const desiredYaw = Math.atan2(-dx, -dz);
        bot.yaw = desiredYaw;

        bot.strafeTimer -= dt;
        if (bot.strafeTimer <= 0) {
          bot.strafeDir = -bot.strafeDir;
          bot.strafeTimer = 1.2 + Math.random() * 1.5;
        }

        const approach = bestDist > 22 ? 0.6 : bestDist < 10 ? -0.4 : 0;
        _forward.set(-Math.sin(bot.yaw), 0, -Math.cos(bot.yaw));
        _right.set(Math.cos(bot.yaw), 0, -Math.sin(bot.yaw));
        _vec3c.set(0, 0, 0).addScaledVector(_forward, approach).addScaledVector(_right, bot.strafeDir * 0.7);
        if (_vec3c.lengthSq() > 0.01) _vec3c.normalize();

        bot.vel.x = THREE.MathUtils.damp(bot.vel.x, _vec3c.x * 3.8, 8, dt);
        bot.vel.z = THREE.MathUtils.damp(bot.vel.z, _vec3c.z * 3.8, 8, dt);

        // Fire burst
        if (bot.fireCooldown <= 0) {
          const spec = WEAPONS[bot.weaponId];
          bot.fireCooldown = Math.max(0.28, (spec.fireRateMs / 1000) * 2.6 + Math.random() * 0.35);
          bot.recoil = 0.09;

          const muzzle = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.45, bot.pos.z);
          audioEngine.playGunshot(spec.weaponClass, false, muzzle);

          // Accuracy scaled by distance
          const hitChance = Math.max(0.18, 0.58 - bestDist * 0.008);
          const endPt = targetPos.clone().add(
            new THREE.Vector3((Math.random() - 0.5) * 1.4, 1.2 + (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.4),
          );
          this.spawnTracer(muzzle, endPt);

          if (Math.random() < hitChance) {
            const botDmg = Math.round(spec.damage * 0.42);
            if (targetIsLocal) {
              this.applyIncomingDamage(botDmg, bot.name, bot.team, [bot.pos.x, bot.pos.y, bot.pos.z], spec.name, false);
              if (this.isDead) {
                bot.kills++;
                bot.score += 100;
              }
            } else if (targetBot) {
              targetBot.hp -= botDmg;
              if (targetBot.hp <= 0) {
                targetBot.alive = false;
                targetBot.deaths++;
                targetBot.respawnTimer = 4.0;
                bot.kills++;
                bot.score += 100;
                if (bot.team === 'alpha') this.alphaScore++;
                else this.bravoScore++;
                this.pushKillFeed(bot.name, targetBot.name, spec.name, false, bot.team, targetBot.team);
              }
            }
          }
        }
      } else {
        // Patrol waypoints
        const wp = this.mapData.waypoints[bot.waypointIdx % this.mapData.waypoints.length];
        const dx = wp.x - bot.pos.x;
        const dz = wp.z - bot.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 3.5) {
          bot.waypointIdx = (bot.waypointIdx + 1 + Math.floor(Math.random() * 3)) % this.mapData.waypoints.length;
        }
        bot.yaw = Math.atan2(-dx, -dz);
        moveSpeed = this.config.mode === 'practice' ? 1.8 : 4.8;
        bot.vel.x = THREE.MathUtils.damp(bot.vel.x, (dx / Math.max(1, dist)) * moveSpeed, 6, dt);
        bot.vel.z = THREE.MathUtils.damp(bot.vel.z, (dz / Math.max(1, dist)) * moveSpeed, 6, dt);
      }

      bot.vel.y -= 22 * dt;
      bot.pos.addScaledVector(bot.vel, dt);
      this.resolveActorCollision(bot.pos, bot.vel, 0.45, 1.75);

      bot.rig.root.position.copy(bot.pos);
      bot.rig.root.rotation.y = bot.yaw;
      const spd = Math.hypot(bot.vel.x, bot.vel.z);
      bot.rig.updateAnimation(dt, spd, false, false, bot.pitch, bot.recoil);
    }

    // Survival Wave Progression
    if (this.config.mode === 'survival' && !this.waveSpawnPending && this.matchPhase === 'active') {
      const aliveEnemies = this.bots.filter((b) => b.team !== this.config.team && b.alive).length;
      if (aliveEnemies === 0) {
        this.waveSpawnPending = true;
        setTimeout(() => {
          if (this.disposed) return;
          this.waveNumber++;
          this.armor = Math.min(100, this.armor + 35);
          this.grenades = Math.min(3, this.grenades + 1);
          // Clear old dead enemies & spawn new wave
          this.bots = this.bots.filter((b) => {
            if (b.team !== this.config.team) {
              this.scene.remove(b.rig.root);
              b.rig.dispose();
              return false;
            }
            return true;
          });
          const enemyTeam: TeamId = this.config.team === 'alpha' ? 'bravo' : 'alpha';
          const count = 4 + this.waveNumber * 2;
          const botWeapons: WeaponId[] = ['m4a1', 'ak47', 'mp7', 'm870', 'ax50'];
          for (let i = 0; i < count; i++) {
            const id = `bot_w${this.waveNumber}_${i}`;
            const sp = this.getSpawnPoint(enemyTeam);
            const wId = botWeapons[i % botWeapons.length];
            const rig = buildOperatorModel(id, enemyTeam, 'night_ops', 'ballistic_mask', wId, `Squad-${i + 1}`, true);
            rig.root.position.copy(sp);
            this.scene.add(rig.root);
            this.bots.push({
              id,
              name: `Squad-${i + 1}`,
              team: enemyTeam,
              pos: sp.clone(),
              vel: new THREE.Vector3(),
              yaw: 0,
              pitch: 0,
              hp: 100 + this.waveNumber * 18,
              maxHp: 100 + this.waveNumber * 18,
              armor: 20 + this.waveNumber * 10,
              kills: 0,
              deaths: 0,
              score: 0,
              alive: true,
              respawnTimer: 999,
              weaponId: wId,
              rig,
              waypointIdx: i % this.mapData.waypoints.length,
              fireCooldown: 0.6,
              strafeDir: 1,
              strafeTimer: 1.4,
              recoil: 0,
            });
          }
          this.waveSpawnPending = false;
        }, 2000);
      }
    }
  }

  private updateRemotes(dt: number) {
    for (const remote of this.remotes.values()) {
      const s = remote.snapshot;
      remote.displayPos.x = THREE.MathUtils.damp(remote.displayPos.x, s.x, 14, dt);
      remote.displayPos.y = THREE.MathUtils.damp(remote.displayPos.y, s.y, 14, dt);
      remote.displayPos.z = THREE.MathUtils.damp(remote.displayPos.z, s.z, 14, dt);
      remote.displayYaw = THREE.MathUtils.damp(remote.displayYaw, s.yaw, 14, dt);
      remote.displayPitch = THREE.MathUtils.damp(remote.displayPitch, s.pitch, 14, dt);
      remote.recoil = THREE.MathUtils.damp(remote.recoil, 0, 12, dt);

      const moveDist = remote.displayPos.distanceTo(_vec3.set(s.x, s.y, s.z));
      remote.rig.root.position.copy(remote.displayPos);
      remote.rig.root.rotation.y = remote.displayYaw;
      remote.rig.updateAnimation(dt, moveDist * 10, s.crouch, !s.alive, remote.displayPitch, remote.recoil);
    }
  }

  private updateFxAndGrenades(dt: number) {
    // Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= dt;
      if (this.tracers[i].life <= 0) {
        const t = this.tracers[i];
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    // Impact particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= 16 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }

    // Active Frag Grenades
    for (let i = this.activeGrenades.length - 1; i >= 0; i--) {
      const g = this.activeGrenades[i];
      g.fuse -= dt;
      g.vel.y -= 18 * dt;
      g.pos.addScaledVector(g.vel, dt);
      const groundY = this.mapData.groundHeightAt(g.pos.x, g.pos.z) + 0.12;
      if (g.pos.y < groundY) {
        g.pos.y = groundY;
        g.vel.y = -g.vel.y * 0.42;
        g.vel.x *= 0.65;
        g.vel.z *= 0.65;
      }
      g.mesh.position.copy(g.pos);

      if (g.fuse <= 0) {
        this.detonateGrenade(g);
        this.scene.remove(g.mesh);
        this.activeGrenades.splice(i, 1);
      }
    }
  }

  private detonateGrenade(g: GrenadeEntity) {
    audioEngine.playExplosion(g.pos);
    this.spawnImpactParticles(g.pos, 0xff7722, 18);

    const blastRadius = 9.5;
    const distLocal = g.pos.distanceTo(this.playerPos);
    if (distLocal < blastRadius) {
      this.screenShake = Math.min(0.12, (1 - distLocal / blastRadius) * 0.12);
      const dmg = Math.round((1 - distLocal / blastRadius) * 115);
      if (dmg > 5 && (g.ownerId === 'local' || g.ownerId === this.mpBridge?.localPlayerId || g.ownerTeam !== this.config.team || this.config.mode === 'ffa')) {
        this.applyIncomingDamage(dmg, g.ownerName, g.ownerTeam, [g.pos.x, g.pos.y, g.pos.z], 'M67 Frag', false);
      }
    }

    // Damage bots in radius
    if (g.ownerId === 'local' || g.ownerId === this.mpBridge?.localPlayerId) {
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        if (this.config.mode !== 'ffa' && bot.team === this.config.team) continue;
        const d = g.pos.distanceTo(bot.pos);
        if (d < blastRadius) {
          const dmg = Math.round((1 - d / blastRadius) * 125);
          this.damageBot(bot, dmg, false, 'M67 Frag');
        }
      }
    }
  }

  private updateMatchFlow(dt: number) {
    if (this.matchPhase === 'countdown') {
      this.countdownSec -= dt;
      if (this.countdownSec <= 0) {
        this.countdownSec = 0;
        this.matchPhase = 'active';
      }
      return;
    }

    if (this.matchPhase !== 'active') return;

    this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);

    // Offline / Solo win conditions
    if (!this.config.isMultiplayer) {
      if (this.config.mode === 'campaign') {
        const mission = CAMPAIGN_MISSIONS[(this.config.campaignStage || 1) - 1] || CAMPAIGN_MISSIONS[0];
        if (this.playerKills >= mission.targetKills) {
          this.finishMatch('MISSION ACCOMPLISHED — SECTOR SECURED');
          return;
        }
      } else if (this.config.mode === 'tdm' || this.config.mode === 'custom') {
        if (this.alphaScore >= this.config.scoreLimit) {
          this.finishMatch('ALPHA SQUAD VICTORY');
          return;
        }
        if (this.bravoScore >= this.config.scoreLimit) {
          this.finishMatch('BRAVO SQUAD VICTORY');
          return;
        }
      } else if (this.config.mode === 'ffa') {
        if (this.playerKills >= this.config.scoreLimit) {
          this.finishMatch(`${this.profile.username} WINS FREE FOR ALL`);
          return;
        }
      }

      if (this.timeRemainingSec <= 0) {
        if (this.config.mode === 'campaign') {
          this.finishMatch('OPERATION FAILED — TIME EXPIRED');
        } else if (this.config.mode === 'survival') {
          this.finishMatch(`SURVIVED ${this.waveNumber} WAVES`);
        } else if (this.alphaScore === this.bravoScore) {
          this.finishMatch('MATCH DRAW');
        } else {
          this.finishMatch(this.alphaScore > this.bravoScore ? 'ALPHA SQUAD VICTORY' : 'BRAVO SQUAD VICTORY');
        }
      }
    }
  }

  private finishMatch(winnerText: string) {
    this.matchPhase = 'ended';
    this.winnerText = winnerText;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.onMatchEnd(this.buildHudState());
  }

  private buildHudState(): HudState {
    const wId = this.getCurrentWeaponId();
    const spec = WEAPONS[wId];
    const slot = this.ammoState[this.activeSlot];

    const scoreboard: ScoreboardEntry[] = [
      {
        id: this.mpBridge?.localPlayerId || 'local',
        name: this.profile.username,
        team: this.config.team,
        kills: this.playerKills,
        deaths: this.playerDeaths,
        score: this.playerScore,
        ping: this.config.isMultiplayer ? this.currentPing : 0,
        isLocal: true,
        isBot: false,
        alive: !this.isDead,
      },
      ...this.bots.map((b) => ({
        id: b.id,
        name: b.name,
        team: b.team,
        kills: b.kills,
        deaths: b.deaths,
        score: b.score,
        ping: 0,
        isLocal: false,
        isBot: true,
        alive: b.alive,
      })),
      ...Array.from(this.remotes.values()).map((r) => ({
        id: r.id,
        name: r.snapshot.name,
        team: r.snapshot.team,
        kills: r.snapshot.kills,
        deaths: r.snapshot.deaths,
        score: r.snapshot.score,
        ping: r.snapshot.ping,
        isLocal: false,
        isBot: false,
        alive: r.snapshot.alive,
      })),
    ].sort((a, b) => b.score - a.score || b.kills - a.kills);

    const radarBlips: RadarBlip[] = [
      ...this.bots
        .filter((b) => b.alive)
        .map((b) => ({
          id: b.id,
          x: b.pos.x,
          z: b.pos.z,
          team: b.team,
          isHostile: this.config.mode === 'ffa' || b.team !== this.config.team,
        })),
      ...Array.from(this.remotes.values())
        .filter((r) => r.snapshot.alive)
        .map((r) => ({
          id: r.id,
          x: r.displayPos.x,
          z: r.displayPos.z,
          team: r.snapshot.team,
          isHostile: this.config.mode === 'ffa' || r.snapshot.team !== this.config.team,
        })),
    ];

    const mission = CAMPAIGN_MISSIONS[(this.config.campaignStage || 1) - 1] || CAMPAIGN_MISSIONS[0];

    return {
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      armor: Math.round(this.armor),
      maxArmor: this.maxArmor,
      ammo: slot.mag,
      magSize: this.getCurrentMagMax(),
      reserveAmmo: slot.reserve,
      grenades: this.grenades,
      weaponId: wId,
      weaponName: spec.name,
      weaponSlot: this.activeSlot,
      isReloading: this.isReloading,
      reloadProgress: this.isReloading ? Math.min(1, this.reloadElapsed / spec.reloadTimeMs) : 0,
      isAiming: this.isAiming,
      isSprinting: this.isSprinting,
      isCrouching: this.isCrouching,
      cameraMode: this.cameraMode,
      spread: (this.isAiming ? spec.spreadAds : spec.spreadHip) + this.recoilOffset * 0.5,
      hitmarker: this.hitmarkerState,
      damageIndicatorAngle: this.damageIndicatorAngle,
      timeRemainingSec: Math.ceil(this.timeRemainingSec),
      alphaScore: this.alphaScore,
      bravoScore: this.bravoScore,
      playerKills: this.playerKills,
      playerDeaths: this.playerDeaths,
      playerScore: this.playerScore,
      waveNumber: this.waveNumber,
      campaignObjective:
        this.config.mode === 'campaign'
          ? mission.objective
          : this.config.mode === 'practice'
            ? `${MAPS[this.config.mapId].name} Tactical Range`
            : '',
      campaignProgress:
        this.config.mode === 'campaign'
          ? `${this.playerKills} / ${mission.targetKills} Hostiles`
          : '',
      respawnTimer: Math.ceil(this.respawnTimer),
      isDead: this.isDead,
      fps: Math.round(this.currentFps),
      pingMs: this.config.isMultiplayer ? this.currentPing : 0,
      pointerLocked: this.pointerLocked,
      killFeed: this.killFeed,
      scoreboard,
      radarBlips,
      playerYaw: this.playerYaw,
      playerPos: { x: this.playerPos.x, z: this.playerPos.z },
      matchPhase: this.matchPhase,
      countdownSec: Math.ceil(this.countdownSec),
      winnerText: this.winnerText,
    };
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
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

  private loop = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.06, Math.max(0.001, rawDt));
    this.elapsed += dt;

    // FPS tracking & Adaptive Resolution
    const instFps = 1 / Math.max(0.001, rawDt);
    this.fpsSamples.push(instFps);
    if (this.fpsSamples.length > 30) {
      this.fpsSamples.shift();
      const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
      this.currentFps = avg;

      if (this.settings.adaptiveResolution && !this.isSoftwareGl) {
        if (avg < 40 && this.currentResScale > 0.65) {
          this.currentResScale = Math.max(0.65, this.currentResScale - 0.1);
          this.applyQualitySettings();
        } else if (avg > 56 && this.currentResScale < this.settings.resolutionScale) {
          this.currentResScale = Math.min(this.settings.resolutionScale, this.currentResScale + 0.05);
          this.applyQualitySettings();
        }
      }
    }

    if (!this.paused && this.matchPhase !== 'ended') {
      this.updateMatchFlow(dt);
      this.updatePlayer(dt);
      this.updateBots(dt);
      this.updateRemotes(dt);
      this.updateFxAndGrenades(dt);
      this.mapData.update(this.elapsed, dt);
      this.updateAtmosphere(dt);

      if (this.hitmarkerTimer > 0) {
        this.hitmarkerTimer -= dt;
        if (this.hitmarkerTimer <= 0) this.hitmarkerState = 'none';
      }
      if (this.damageIndicatorTimer > 0) {
        this.damageIndicatorTimer -= dt;
        if (this.damageIndicatorTimer <= 0) this.damageIndicatorAngle = null;
      }

      // Send 20Hz state sync in multiplayer
      if (this.mpBridge) {
        this.mpSyncAccum += dt;
        if (this.mpSyncAccum >= 0.05) {
          this.mpSyncAccum = 0;
          this.mpBridge.sendState({
            x: this.playerPos.x,
            y: this.playerPos.y,
            z: this.playerPos.z,
            yaw: this.playerYaw,
            pitch: this.playerPitch,
            crouch: this.isCrouching,
            weaponId: this.getCurrentWeaponId(),
          });
        }
      }
    }

    this.renderer.render(this.scene, this.camera);

    // Sync HUD to React at ~20Hz so React state never bottlenecks 60fps WebGL
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.05) {
      this.hudSyncAccum = 0;
      this.onHudUpdate(this.buildHudState());
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }

    audioEngine.stopAmbience();

    this.fpsWeaponHandle?.dispose();
    this.localTpsRig?.dispose();
    this.bots.forEach((b) => b.rig.dispose());
    this.remotes.forEach((r) => r.rig.dispose());
    this.tracers.forEach((t) => {
      t.line.geometry.dispose();
      (t.line.material as THREE.Material).dispose();
    });
    this.particles.forEach((p) => (p.mesh.material as THREE.Material).dispose());
    this.tracerGeoPool.forEach((g) => g.dispose());

    if (this.weatherPoints) {
      this.weatherPoints.geometry.dispose();
      (this.weatherPoints.material as THREE.Material).dispose();
    }
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.grenadeGeo.dispose();
    this.grenadeMat.dispose();

    this.mapData.dispose();
    this.textures.dispose();

    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
