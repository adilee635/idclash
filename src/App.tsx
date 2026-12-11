import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Map as MapIcon,
  Play,
  Settings,
  Shield,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GameHud } from './components/GameHud';
import { MenuShowcase3D } from './components/MenuShowcase3D';
import { MobileControls } from './components/MobileControls';
import { MultiplayerPanel } from './components/MultiplayerPanel';
import { SettingsModal } from './components/SettingsModal';
import { audioEngine } from './game/audio';
import {
  CAMPAIGN_MISSIONS,
  DEFAULT_LOADOUT,
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  GAME_MODES,
  MAPS,
  MAP_LIST,
  OPERATOR_CAMOS,
  PRIMARY_WEAPON_IDS,
  SKINS,
  WEAPONS,
} from './game/constants';
import { ShadowStrikeEngine } from './game/GameEngine';
import { mpClient } from './game/multiplayerClient';
import {
  BarrelId,
  FriendInvite,
  GameModeId,
  GameSettings,
  HelmetStyle,
  HudState,
  MagId,
  MapId,
  MatchConfig,
  OperatorCamoId,
  OperatorProfile,
  OpticId,
  RoomDetails,
  RoomSummary,
  SkinId,
  TeamId,
  WeaponId,
  WeaponLoadout,
} from './game/types';

type MenuTab = 'play' | 'multiplayer' | 'arsenal' | 'maps' | 'profile';

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

const INITIAL_HUD: HudState = {
  health: 100,
  maxHealth: 100,
  armor: 50,
  maxArmor: 100,
  ammo: 30,
  magSize: 30,
  reserveAmmo: 150,
  grenades: 2,
  weaponId: 'm4a1',
  weaponName: 'M4A1 Tactical',
  weaponSlot: 'primary',
  isReloading: false,
  reloadProgress: 0,
  isAiming: false,
  isSprinting: false,
  isCrouching: false,
  cameraMode: 'fps',
  spread: 0.028,
  hitmarker: 'none',
  damageIndicatorAngle: null,
  timeRemainingSec: 360,
  alphaScore: 0,
  bravoScore: 0,
  playerKills: 0,
  playerDeaths: 0,
  playerScore: 0,
  waveNumber: 1,
  campaignObjective: '',
  campaignProgress: '',
  respawnTimer: 0,
  isDead: false,
  fps: 60,
  pingMs: 0,
  pointerLocked: false,
  killFeed: [],
  scoreboard: [],
  radarBlips: [],
  playerYaw: 0,
  playerPos: { x: 0, z: 0 },
  matchPhase: 'countdown',
  countdownSec: 3,
  winnerText: '',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<MenuTab>('play');
  const [profile, setProfile] = useState<OperatorProfile>(() =>
    loadStored('ss_profile_v1', DEFAULT_PROFILE),
  );
  const [loadout, setLoadout] = useState<WeaponLoadout>(() =>
    loadStored('ss_loadout_v1', DEFAULT_LOADOUT),
  );
  const [settings, setSettings] = useState<GameSettings>(() =>
    loadStored('ss_settings_v1', DEFAULT_SETTINGS),
  );

  // Deployment selection
  const [selectedMode, setSelectedMode] = useState<GameModeId>('tdm');
  const [selectedMap, setSelectedMap] = useState<MapId>('modern_city');
  const [campaignStage, setCampaignStage] = useState(1);
  const [selectedTeam, setSelectedTeam] = useState<TeamId>('alpha');

  // UI overlays
  const [showSettings, setShowSettings] = useState(false);
  const [musicActive, setMusicActive] = useState(false);
  const [hudEditMode, setHudEditMode] = useState(false);

  // Match state
  const [activeMatch, setActiveMatch] = useState<MatchConfig | null>(null);
  const [matchKey, setMatchKey] = useState(0);
  const [hudState, setHudState] = useState<HudState>(INITIAL_HUD);
  const [paused, setPaused] = useState(false);

  // Multiplayer state
  const [mpConnected, setMpConnected] = useState(false);
  const [mpPlayerId, setMpPlayerId] = useState('');
  const [mpRooms, setMpRooms] = useState<RoomSummary[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const [activeRoom, setActiveRoom] = useState<RoomDetails | null>(null);
  const [incomingInvite, setIncomingInvite] = useState<FriendInvite | null>(null);
  const [mpError, setMpError] = useState('');
  const [newFriendInput, setNewFriendInput] = useState('');

  const gameMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ShadowStrikeEngine | null>(null);
  const activeMatchRef = useRef<MatchConfig | null>(null);
  activeMatchRef.current = activeMatch;

  // Persist user preferences
  useEffect(() => {
    try {
      localStorage.setItem('ss_profile_v1', JSON.stringify(profile));
    } catch {}
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem('ss_loadout_v1', JSON.stringify(loadout));
    } catch {}
  }, [loadout]);

  useEffect(() => {
    try {
      localStorage.setItem('ss_settings_v1', JSON.stringify(settings));
    } catch {}
    engineRef.current?.updateSettings(settings);
    audioEngine.setVolumes(settings.masterVolume, settings.sfxVolume, settings.musicVolume);
  }, [settings]);

  // Connect WebSocket Multiplayer Client
  useEffect(() => {
    mpClient.setListeners({
      onConnectionChange: (connected, playerId) => {
        setMpConnected(connected);
        setMpPlayerId(playerId);
        if (connected) {
          const urlRoom = new URLSearchParams(window.location.search).get('room');
          if (urlRoom) {
            mpClient.joinRoom({ code: urlRoom });
            setActiveTab('multiplayer');
          }
        }
      },
      onRoomsUpdate: (rooms, users) => {
        setMpRooms(rooms);
        setOnlineUsers(users);
      },
      onRoomDetails: (room) => {
        setActiveRoom(room);
        setMpError('');
      },
      onInviteReceived: (inv) => {
        setIncomingInvite(inv);
      },
      onMatchStarted: ({ room, team, timeRemainingSec }) => {
        const cfg: MatchConfig = {
          mode: room.mode,
          mapId: room.mapId,
          isMultiplayer: true,
          roomId: room.id,
          roomCode: room.code,
          team,
          botCount: room.withBots ? 4 : 0,
          matchDurationSec: timeRemainingSec,
          scoreLimit: room.mode === 'ffa' ? 25 : 40,
          withBots: room.withBots,
        };
        setPaused(false);
        setActiveMatch(cfg);
        setMatchKey((k) => k + 1);
      },
      onMatchState: (data) => {
        engineRef.current?.syncRemotePlayers(data.players);
      },
      onRemoteFire: (data) => {
        engineRef.current?.handleRemoteFire(data.shooterId, data.weaponId, data.origin, data.dir);
      },
      onRemoteGrenade: (data) => {
        engineRef.current?.spawnRemoteGrenade(
          data.origin,
          data.vel,
          data.ownerId,
          data.ownerName,
          data.ownerTeam,
        );
      },
      onTakeDamage: (data) => {
        engineRef.current?.applyIncomingDamage(
          data.amount,
          data.attackerName,
          data.attackerTeam,
          data.attackerPos,
          data.weaponName,
          data.isHeadshot,
        );
      },
      onKillEvent: (data) => {
        engineRef.current?.applyServerKillEvent(data.entry, data.alphaScore, data.bravoScore);
      },
      onMatchEnd: (data) => {
        engineRef.current?.applyServerMatchEnd(data.winnerText);
      },
      onError: (msg) => {
        setMpError(msg);
      },
    });

    mpClient.connect(profile, loadout.primaryId);
    return () => {
      mpClient.dispose();
    };
  }, []);

  // Identify updates when username/camo/weapon changes
  useEffect(() => {
    if (mpConnected) {
      mpClient.identify(profile, loadout.primaryId);
    }
  }, [mpConnected, profile.username, profile.camoId, profile.helmet, loadout.primaryId]);

  const handleMatchEnd = useCallback((finalHud: HudState) => {
    const xpGain = Math.max(120, finalHud.playerKills * 100 + 250);
    const won = /VICTORY|ACCOMPLISHED|WINS|SURVIVED/i.test(finalHud.winnerText);
    setProfile((prev) => {
      const nextXp = prev.xp + xpGain;
      const nextLevel = 1 + Math.floor(nextXp / 1000);
      return {
        ...prev,
        xp: nextXp,
        level: nextLevel,
        kills: prev.kills + finalHud.playerKills,
        deaths: prev.deaths + finalHud.playerDeaths,
        wins: prev.wins + (won ? 1 : 0),
        matchesPlayed: prev.matchesPlayed + 1,
      };
    });
  }, []);

  // Mount & lifecycle of the 3D ShadowStrikeEngine during active match
  useEffect(() => {
    if (!activeMatch || !gameMountRef.current) return;

    const mpBridge = activeMatch.isMultiplayer
      ? {
          localPlayerId: mpClient.getPlayerId(),
          sendState: (s: {
            x: number;
            y: number;
            z: number;
            yaw: number;
            pitch: number;
            crouch: boolean;
            weaponId: WeaponId;
          }) => mpClient.sendState(s),
          sendFire: (w: WeaponId, o: [number, number, number], d: [number, number, number]) =>
            mpClient.sendFire(w, o, d),
          sendHit: (t: string, dmg: number, hs: boolean, w: WeaponId) =>
            mpClient.sendHit(t, dmg, hs, w),
          sendGrenade: (o: [number, number, number], v: [number, number, number]) =>
            mpClient.sendGrenade(o, v),
        }
      : null;

    const engine = new ShadowStrikeEngine({
      container: gameMountRef.current,
      config: activeMatch,
      settings,
      loadout,
      profile,
      mpBridge,
      onHudUpdate: (h) => setHudState(h),
      onMatchEnd: handleMatchEnd,
      onPauseToggle: () => {
        setPaused((p) => {
          const next = !p;
          engineRef.current?.setPaused(next);
          return next;
        });
      },
    });

    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [activeMatch, matchKey]);

  const launchSoloMatch = () => {
    audioEngine.playUiClick();
    if (selectedMode === 'custom') {
      setActiveTab('multiplayer');
      return;
    }

    const mission = CAMPAIGN_MISSIONS[campaignStage - 1] || CAMPAIGN_MISSIONS[0];
    const mapToLoad = selectedMode === 'campaign' ? mission.mapId : selectedMap;
    const modeMeta = GAME_MODES[selectedMode];

    const cfg: MatchConfig = {
      mode: selectedMode,
      mapId: mapToLoad,
      isMultiplayer: false,
      team: selectedMode === 'ffa' ? 'none' : selectedTeam,
      botCount: selectedMode === 'campaign' ? mission.botCount : selectedMode === 'ffa' ? 7 : 5,
      campaignStage,
      matchDurationSec: modeMeta.defaultDurationSec,
      scoreLimit: selectedMode === 'campaign' ? mission.targetKills : modeMeta.defaultScoreLimit,
    };

    // Apply map's default atmosphere if desired, respecting user setting
    setPaused(false);
    setActiveMatch(cfg);
    setMatchKey((k) => k + 1);
  };

  const leaveMatch = () => {
    audioEngine.playUiClick();
    setPaused(false);
    setHudEditMode(false);
    setActiveMatch(null);
  };

  const toggleMusic = () => {
    audioEngine.playUiClick();
    if (musicActive) {
      audioEngine.stopMusic();
      setMusicActive(false);
    } else {
      audioEngine.startMusic();
      setMusicActive(true);
    }
  };

  const isTouchDevice =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  const showMobileControls =
    activeMatch !== null &&
    !paused &&
    hudState.matchPhase !== 'ended' &&
    (settings.mobileHud.enabled === 'always' ||
      (settings.mobileHud.enabled === 'auto' && isTouchDevice) ||
      hudEditMode);

  // =========================================================================
  // ACTIVE 3D GAMEPLAY VIEWPORT
  // =========================================================================
  if (activeMatch) {
    return (
      <div className="fixed inset-0 w-full h-full bg-[#090B0E] overflow-hidden">
        <div ref={gameMountRef} className="w-full h-full" />

        <GameHud
          hud={hudState}
          config={activeMatch}
          settings={settings}
          paused={paused}
          onResume={() => {
            setPaused(false);
            engineRef.current?.setPaused(false);
            engineRef.current?.requestLock();
          }}
          onPause={() => {
            setPaused(true);
            engineRef.current?.setPaused(true);
          }}
          onToggleCamera={() => engineRef.current?.toggleCameraMode()}
          onOpenSettings={() => setShowSettings(true)}
          onOpenHudEditor={() => {
            setPaused(false);
            engineRef.current?.setPaused(false);
            setHudEditMode(true);
          }}
          onLeaveMatch={leaveMatch}
          onPlayAgain={() => {
            setPaused(false);
            setMatchKey((k) => k + 1);
          }}
          onLockPointer={() => engineRef.current?.requestLock()}
        />

        {showMobileControls && (
          <MobileControls
            config={settings.mobileHud}
            editMode={hudEditMode}
            onUpdateConfig={(nextHud) => setSettings((s) => ({ ...s, mobileHud: nextHud }))}
            onExitEdit={() => setHudEditMode(false)}
            onResetLayout={() =>
              setSettings((s) => ({ ...s, mobileHud: DEFAULT_SETTINGS.mobileHud }))
            }
            onMove={(x, y) => engineRef.current?.setTouchMove(x, y)}
            onLook={(dx, dy) => engineRef.current?.addTouchLook(dx, dy)}
            onFire={(f) => engineRef.current?.setTouchFire(f)}
            onAim={(a) => engineRef.current?.setTouchAim(a)}
            onJump={() => engineRef.current?.triggerJump()}
            onCrouch={() => engineRef.current?.triggerCrouch()}
            onReload={() => engineRef.current?.triggerReload()}
            onSwitchWeapon={() => engineRef.current?.switchWeapon()}
            onGrenade={() => engineRef.current?.throwGrenade()}
          />
        )}

        {showSettings && (
          <SettingsModal
            settings={settings}
            onChange={setSettings}
            onClose={() => setShowSettings(false)}
            onOpenHudEditor={() => {
              setShowSettings(false);
              setPaused(false);
              engineRef.current?.setPaused(false);
              setHudEditMode(true);
            }}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // MAIN MENU / TACTICAL LOBBY
  // =========================================================================
  const equippedWeapon = WEAPONS[loadout.primaryId];
  const kdRatio =
    profile.deaths > 0 ? (profile.kills / profile.deaths).toFixed(2) : profile.kills.toFixed(2);

  return (
    <div className="relative w-screen h-screen bg-[#090B0E] text-slate-100 flex flex-col overflow-hidden">
      {/* Background 3D Showcase for Play / Arsenal / Profile */}
      <div className="fixed inset-0 pointer-events-none">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 70% 45%, rgba(245, 158, 11, 0.08), rgba(9, 11, 14, 0.96) 65%)',
          }}
        />
        {(activeTab === 'play' || activeTab === 'arsenal' || activeTab === 'profile') && (
          <div className="absolute inset-y-0 right-0 w-full lg:w-[58%] opacity-90">
            <MenuShowcase3D
              mode={activeTab === 'arsenal' ? 'weapon' : 'operator'}
              loadout={loadout}
              profile={profile}
            />
          </div>
        )}
      </div>

      {/* Incoming Friend Invite Toast */}
      {incomingInvite && (
        <div className="fixed top-20 right-6 z-50 w-80 bg-[#11161E] border border-amber-500/50 rounded-xl p-4 shadow-2xl">
          <div className="text-xs font-display font-bold uppercase tracking-wider text-amber-400">
            Squad Invitation
          </div>
          <p className="text-xs text-slate-200 mt-1">
            <span className="font-semibold text-white">{incomingInvite.fromName}</span> invited you to{' '}
            {incomingInvite.roomName} ({MAPS[incomingInvite.mapId]?.name})
          </p>
          <div className="flex items-center justify-end gap-2 mt-3">
            <button
              type="button"
              onClick={() => setIncomingInvite(null)}
              className="px-3 py-1.5 text-xs text-slate-300 bg-slate-800 rounded"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={() => {
                mpClient.joinRoom({ code: incomingInvite.roomCode });
                setIncomingInvite(null);
                setActiveTab('multiplayer');
              }}
              className="px-3 py-1.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded"
            >
              Join Squad
            </button>
          </div>
        </div>
      )}

      {/* Top Bar Contract: 3 Clean Zones */}
      <header className="relative z-20 flex items-center justify-between gap-8 px-6 lg:px-10 py-4 border-b border-white/10 bg-[#090B0E]/90">
        {/* Zone 1: Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('play')}
          className="text-xl font-display font-bold tracking-wider uppercase text-white whitespace-nowrap shrink-0"
        >
          Shadow Strike
        </button>

        {/* Zone 2: 5 Clean Single-Line Nav Tabs */}
        <nav className="flex items-center gap-5 lg:gap-7 overflow-x-auto">
          {(
            [
              { id: 'play', label: 'Play' },
              { id: 'multiplayer', label: 'Multiplayer' },
              { id: 'arsenal', label: 'Arsenal' },
              { id: 'maps', label: 'Maps' },
              { id: 'profile', label: 'Profile' },
            ] as Array<{ id: MenuTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                setActiveTab(tab.id);
              }}
              className={`py-1 text-sm font-display font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'text-amber-400 border-amber-400'
                  : 'text-slate-400 border-transparent hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleMusic}
            className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300"
            title={musicActive ? 'Mute Tactical Music' : 'Play Tactical Music'}
          >
            {musicActive ? <Volume2 className="w-4 h-4 text-amber-400" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiClick();
              setShowSettings(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-white/12 rounded-lg text-xs font-display font-semibold uppercase tracking-wider text-white whitespace-nowrap shrink-0"
          >
            <Settings className="w-4 h-4 text-amber-400" />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 overflow-y-auto px-6 lg:px-10 py-6">
        <div className="max-w-7xl mx-auto h-full">
          {/* TAB 1: PLAY */}
          {activeTab === 'play' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 flex flex-col gap-5">
                <div className="bg-[#10141B]/92 border border-white/12 rounded-xl p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div>
                      <h1 className="text-2xl font-display font-bold uppercase tracking-wide text-white">
                        Combat Deployment
                      </h1>
                      <div className="text-xs text-slate-400 mt-0.5">
                        Operator {profile.username} · Level {profile.level} · {equippedWeapon.name}
                      </div>
                    </div>
                  </div>

                  {/* Mode Selector */}
                  <div>
                    <div className="text-xs font-display font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      Select Game Mode
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {(Object.keys(GAME_MODES) as GameModeId[]).map((mId) => (
                        <button
                          key={mId}
                          type="button"
                          onClick={() => {
                            audioEngine.playUiClick();
                            setSelectedMode(mId);
                          }}
                          className={`px-3 py-2.5 rounded-lg text-left border transition-colors ${
                            selectedMode === mId
                              ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                              : 'bg-slate-900/80 text-slate-200 border-white/10 hover:bg-slate-800'
                          }`}
                        >
                          <div className="text-xs font-display font-bold uppercase truncate">
                            {GAME_MODES[mId].shortName}
                          </div>
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-slate-300 mt-2">{GAME_MODES[selectedMode].description}</p>
                  </div>

                  {/* Campaign Mission Picker OR Map Picker */}
                  {selectedMode === 'campaign' ? (
                    <div>
                      <div className="text-xs font-display font-semibold uppercase tracking-wider text-slate-400 mb-2">
                        Campaign Operation
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {CAMPAIGN_MISSIONS.map((m) => (
                          <button
                            key={m.stage}
                            type="button"
                            onClick={() => setCampaignStage(m.stage)}
                            className={`p-3 rounded-lg border text-left ${
                              campaignStage === m.stage
                                ? 'bg-sky-500/20 border-sky-400 text-white'
                                : 'bg-slate-900/80 border-white/10 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <div className="text-xs font-display font-bold text-amber-400">
                              Stage 0{m.stage} · {MAPS[m.mapId].name}
                            </div>
                            <div className="text-sm font-semibold mt-0.5">{m.title}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">{m.objective}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-display font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                          Combat Zone
                        </label>
                        <select
                          value={selectedMap}
                          onChange={(e) => setSelectedMap(e.target.value as MapId)}
                          className="w-full px-3 py-2.5 bg-slate-900 border border-white/12 rounded-lg text-xs text-white"
                        >
                          {MAP_LIST.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} — {m.region}
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedMode !== 'ffa' && (
                        <div>
                          <label className="text-xs font-display font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                            Squad Assignment
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            {(['alpha', 'bravo'] as const).map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => setSelectedTeam(t)}
                                className={`py-2 rounded-lg text-xs font-display font-bold uppercase border ${
                                  selectedTeam === t
                                    ? t === 'alpha'
                                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                                      : 'bg-red-500 text-white border-red-400'
                                    : 'bg-slate-900 text-slate-300 border-white/10'
                                }`}
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Quick Perspective & Atmosphere Strip */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          cameraMode: s.cameraMode === 'fps' ? 'tps' : 'fps',
                        }))
                      }
                      className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-lg text-xs text-slate-200"
                    >
                      View: <span className="font-bold text-amber-400">{settings.cameraMode.toUpperCase()}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const order: GameSettings['timeOfDay'][] = ['day', 'sunset', 'night', 'dynamic'];
                        const idx = (order.indexOf(settings.timeOfDay) + 1) % order.length;
                        setSettings((s) => ({ ...s, timeOfDay: order[idx] }));
                      }}
                      className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-lg text-xs text-slate-200 capitalize"
                    >
                      Time: <span className="font-bold text-sky-400">{settings.timeOfDay}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const order: GameSettings['weather'][] = ['clear', 'rain', 'fog', 'snow'];
                        const idx = (order.indexOf(settings.weather) + 1) % order.length;
                        setSettings((s) => ({ ...s, weather: order[idx] }));
                      }}
                      className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-lg text-xs text-slate-200 capitalize"
                    >
                      Weather: <span className="font-bold text-emerald-400">{settings.weather}</span>
                    </button>
                  </div>

                  {/* Primary Launch Button */}
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={launchSoloMatch}
                      className="flex-1 py-3.5 px-6 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider text-base rounded-lg flex items-center justify-center gap-2 transition-colors"
                    >
                      <Play className="w-5 h-5" />
                      <span>
                        {selectedMode === 'custom' ? 'Open Custom Lobby' : 'Deploy to Combat'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('multiplayer')}
                      className="py-3.5 px-5 bg-slate-800 hover:bg-slate-700 text-white font-display font-semibold uppercase tracking-wider text-sm rounded-lg border border-white/12 flex items-center gap-2"
                    >
                      <Users className="w-4 h-4 text-sky-400" />
                      <span>Online</span>
                    </button>
                  </div>
                </div>

                {/* Controls Quick Reference */}
                <div className="bg-[#10141B]/88 border border-white/10 rounded-xl p-4 text-xs text-slate-300 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div><span className="text-amber-400 font-mono-tabular font-semibold">WASD</span> Move</div>
                  <div><span className="text-amber-400 font-mono-tabular font-semibold">LMB / RMB</span> Fire / Aim</div>
                  <div><span className="text-amber-400 font-mono-tabular font-semibold">Space / Shift</span> Jump / Run</div>
                  <div><span className="text-amber-400 font-mono-tabular font-semibold">R / C / G / V</span> Reload / Crouch / Frag / Cam</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MULTIPLAYER */}
          {activeTab === 'multiplayer' && (
            <MultiplayerPanel
              connected={mpConnected}
              localPlayerId={mpPlayerId}
              pingMs={mpClient.getPing()}
              rooms={mpRooms}
              onlineUsers={onlineUsers}
              activeRoom={activeRoom}
              profile={profile}
              errorMsg={mpError}
            />
          )}

          {/* TAB 3: ARSENAL */}
          {activeTab === 'arsenal' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 bg-[#10141B]/94 border border-white/12 rounded-xl p-5 flex flex-col gap-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <h2 className="text-xl font-display font-bold uppercase tracking-wider text-white">
                      Tactical Arsenal
                    </h2>
                    <p className="text-xs text-slate-400">
                      Customize primary weapons, skins, optics, barrels, and magazines
                    </p>
                  </div>
                  <Crosshair className="w-5 h-5 text-amber-400" />
                </div>

                {/* Primary Weapon Picker */}
                <div>
                  <div className="text-xs font-display font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Primary Weapon
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {PRIMARY_WEAPON_IDS.map((id) => {
                      const w = WEAPONS[id];
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            audioEngine.playUiClick();
                            setLoadout((l) => ({ ...l, primaryId: id }));
                          }}
                          className={`p-2.5 rounded-lg border text-left ${
                            loadout.primaryId === id
                              ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                              : 'bg-slate-900 text-slate-200 border-white/10 hover:bg-slate-800'
                          }`}
                        >
                          <div className="text-xs font-display font-bold">{w.name}</div>
                          <div
                            className={`text-[11px] uppercase ${
                              loadout.primaryId === id ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {w.weaponClass}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Weapon Stats */}
                <div className="p-3.5 bg-slate-900/80 border border-white/10 rounded-lg flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-display font-bold text-white">{equippedWeapon.name}</span>
                    <span className="text-xs font-mono-tabular text-amber-400">
                      {equippedWeapon.magSize} Rd Mag · {equippedWeapon.damage} DMG
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{equippedWeapon.description}</p>
                  <div className="grid grid-cols-3 gap-3 mt-1 text-[11px]">
                    <div>
                      <div className="text-slate-400 mb-1">Damage</div>
                      <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                        <div
                          className="h-full bg-amber-400"
                          style={{ width: `${Math.min(100, equippedWeapon.damage)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 mb-1">Fire Rate</div>
                      <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                        <div
                          className="h-full bg-sky-400"
                          style={{ width: `${Math.min(100, (120 / equippedWeapon.fireRateMs) * 65)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 mb-1">Range</div>
                      <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                        <div
                          className="h-full bg-emerald-400"
                          style={{ width: `${Math.min(100, (equippedWeapon.range / 240) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Weapon Skins */}
                <div>
                  <div className="text-xs font-display font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Finish & Skin
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(SKINS) as SkinId[]).map((sId) => {
                      const s = SKINS[sId];
                      return (
                        <button
                          key={sId}
                          type="button"
                          onClick={() => setLoadout((l) => ({ ...l, skinId: sId }))}
                          className={`flex items-center gap-2 p-2 rounded-lg border text-xs ${
                            loadout.skinId === sId
                              ? 'bg-slate-800 border-amber-400 text-white font-semibold'
                              : 'bg-slate-900 border-white/10 text-slate-300'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/20"
                            style={{ backgroundColor: s.swatch }}
                          />
                          <span className="truncate">{s.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Attachments */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Optic</label>
                    <select
                      value={loadout.opticId}
                      onChange={(e) => setLoadout((l) => ({ ...l, opticId: e.target.value as OpticId }))}
                      className="w-full px-2.5 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs text-white"
                    >
                      <option value="iron">Iron Sights</option>
                      <option value="red_dot">Red Dot</option>
                      <option value="holo">Holographic</option>
                      <option value="acog">ACOG 4x</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Barrel</label>
                    <select
                      value={loadout.barrelId}
                      onChange={(e) => setLoadout((l) => ({ ...l, barrelId: e.target.value as BarrelId }))}
                      className="w-full px-2.5 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs text-white"
                    >
                      <option value="standard">Flash Hider</option>
                      <option value="suppressor">Suppressor</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Magazine</label>
                    <select
                      value={loadout.magId}
                      onChange={(e) => setLoadout((l) => ({ ...l, magId: e.target.value as MagId }))}
                      className="w-full px-2.5 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs text-white"
                    >
                      <option value="standard">Standard Mag</option>
                      <option value="extended">Extended (+35%)</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: MAPS */}
          {activeTab === 'maps' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 pb-6">
              {MAP_LIST.map((m) => {
                const isSelected = selectedMap === m.id;
                return (
                  <div
                    key={m.id}
                    className={`bg-[#10141B] border rounded-xl overflow-hidden flex flex-col ${
                      isSelected ? 'border-amber-400' : 'border-white/12'
                    }`}
                  >
                    <div className="relative h-44 bg-slate-900 overflow-hidden">
                      {m.previewImage ? (
                        <img
                          src={m.previewImage}
                          alt={m.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div
                          className="w-full h-full flex flex-col items-center justify-center p-4 text-center"
                          style={{
                            background: `linear-gradient(135deg, #111827 0%, ${m.accentColor}26 100%)`,
                          }}
                        >
                          <MapIcon className="w-10 h-10 mb-2" style={{ color: m.accentColor }} />
                          <span className="text-xs font-mono-tabular text-slate-300">
                            {m.sizeMeters}m x {m.sizeMeters}m Sector
                          </span>
                        </div>
                      )}
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(to top, rgba(16,20,27,0.95) 5%, rgba(16,20,27,0.1) 60%)',
                        }}
                      />
                      <div className="absolute bottom-3 left-4 right-4">
                        <div className="text-xs text-amber-400 font-display font-semibold uppercase">
                          {m.region} · {m.sizeMeters}m
                        </div>
                        <h3 className="text-lg font-display font-bold text-white">{m.name}</h3>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-300 leading-relaxed">{m.description}</p>
                        <p className="text-[11px] text-slate-400 mt-2">{m.tacticalNotes}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.playUiClick();
                          setSelectedMap(m.id);
                          setActiveTab('play');
                        }}
                        className={`w-full py-2 px-4 rounded-lg text-xs font-display font-bold uppercase tracking-wider ${
                          isSelected
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 hover:bg-slate-700 text-white border border-white/10'
                        }`}
                      >
                        {isSelected ? 'Selected Combat Zone' : 'Select Zone'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 5: PROFILE */}
          {activeTab === 'profile' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 bg-[#10141B]/94 border border-white/12 rounded-xl p-5 flex flex-col gap-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <h2 className="text-xl font-display font-bold uppercase tracking-wider text-white">
                      Operator Dossier
                    </h2>
                    <div className="text-xs text-slate-400">
                      Rank Level {profile.level} · {profile.xp} XP
                    </div>
                  </div>
                  <Shield className="w-5 h-5 text-sky-400" />
                </div>

                <div>
                  <label className="text-xs text-slate-400 block mb-1">Operator Callsign</label>
                  <input
                    type="text"
                    maxLength={18}
                    value={profile.username}
                    onChange={(e) => setProfile((p) => ({ ...p, username: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-900 border border-white/12 rounded-lg text-sm font-display font-semibold text-white"
                  />
                </div>

                <div className="grid grid-cols-4 gap-2.5 text-center">
                  <div className="p-3 bg-slate-900 border border-white/10 rounded-lg">
                    <div className="text-[11px] text-slate-400">Kills</div>
                    <div className="text-lg font-display font-bold font-mono-tabular text-white">
                      {profile.kills}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-900 border border-white/10 rounded-lg">
                    <div className="text-[11px] text-slate-400">K/D</div>
                    <div className="text-lg font-display font-bold font-mono-tabular text-amber-400">
                      {kdRatio}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-900 border border-white/10 rounded-lg">
                    <div className="text-[11px] text-slate-400">Wins</div>
                    <div className="text-lg font-display font-bold font-mono-tabular text-emerald-400">
                      {profile.wins}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-900 border border-white/10 rounded-lg">
                    <div className="text-[11px] text-slate-400">Matches</div>
                    <div className="text-lg font-display font-bold font-mono-tabular text-white">
                      {profile.matchesPlayed}
                    </div>
                  </div>
                </div>

                {/* Operator Camo & Helmet */}
                <div>
                  <div className="text-xs font-display font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Combat Uniform Camo
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(Object.keys(OPERATOR_CAMOS) as OperatorCamoId[]).map((cId) => {
                      const c = OPERATOR_CAMOS[cId];
                      return (
                        <button
                          key={cId}
                          type="button"
                          onClick={() => setProfile((p) => ({ ...p, camoId: cId }))}
                          className={`flex items-center gap-2 p-2 rounded-lg border text-xs ${
                            profile.camoId === cId
                              ? 'bg-slate-800 border-amber-400 text-white font-semibold'
                              : 'bg-slate-900 border-white/10 text-slate-300'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/20"
                            style={{ backgroundColor: c.swatch }}
                          />
                          <span className="truncate">{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-display font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Headgear & Helmet
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'ops_core', label: 'Ops-Core NVG' },
                        { id: 'ballistic_mask', label: 'Ballistic Mask' },
                        { id: 'recon_boonie', label: 'Recon Boonie' },
                      ] as Array<{ id: HelmetStyle; label: string }>
                    ).map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setProfile((p) => ({ ...p, helmet: h.id }))}
                        className={`py-2 px-2 rounded-lg border text-xs font-medium ${
                          profile.helmet === h.id
                            ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                            : 'bg-slate-900 text-slate-300 border-white/10'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Squad Friends */}
                <div className="border-t border-white/10 pt-3">
                  <div className="text-xs font-display font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Saved Friends ({profile.friends.length})
                  </div>
                  <div className="flex gap-2 mb-2">
                    <input
                      type="text"
                      value={newFriendInput}
                      onChange={(e) => setNewFriendInput(e.target.value)}
                      placeholder="Add friend callsign..."
                      className="flex-1 px-3 py-1.5 bg-slate-900 border border-white/12 rounded-lg text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newFriendInput.trim()) return;
                        setProfile((p) => ({
                          ...p,
                          friends: Array.from(new Set([...p.friends, newFriendInput.trim()])),
                        }));
                        setNewFriendInput('');
                      }}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs text-white rounded-lg border border-white/10"
                    >
                      Add
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {profile.friends.map((f) => {
                      const isOnline = onlineUsers.includes(f);
                      return (
                        <div
                          key={f}
                          className="flex items-center gap-2 px-3 py-1 bg-slate-900 border border-white/10 rounded text-xs text-slate-200"
                        >
                          <span>{f}</span>
                          <span className={isOnline ? 'text-emerald-400' : 'text-slate-500'}>
                            {isOnline ? 'Online' : 'Offline'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {showSettings && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
