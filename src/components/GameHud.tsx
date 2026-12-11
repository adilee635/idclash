import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Pause,
  Play,
  Settings,
  Sliders,
  Trophy,
  Users,
  LogOut,
  RotateCcw,
} from 'lucide-react';
import { GAME_MODES, MAPS } from '../game/constants';
import { GameSettings, HudState, MatchConfig } from '../game/types';

interface GameHudProps {
  hud: HudState;
  config: MatchConfig;
  settings: GameSettings;
  paused: boolean;
  onResume: () => void;
  onPause: () => void;
  onToggleCamera: () => void;
  onOpenSettings: () => void;
  onOpenHudEditor: () => void;
  onLeaveMatch: () => void;
  onPlayAgain: () => void;
  onLockPointer: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  config,
  settings,
  paused,
  onResume,
  onPause,
  onToggleCamera,
  onOpenSettings,
  onOpenHudEditor,
  onLeaveMatch,
  onPlayAgain,
  onLockPointer,
}) => {
  const radarRef = useRef<HTMLCanvasElement>(null);
  const [showScoreboard, setShowScoreboard] = useState(false);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setShowScoreboard(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        setShowScoreboard(false);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Render Tactical Radar Minimap
  useEffect(() => {
    const canvas = radarRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = 124;
    const half = size / 2;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(11, 14, 20, 0.85)';
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.fill();

    // Grid rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(half, half, 26, 0, Math.PI * 2);
    ctx.arc(half, half, 48, 0, Math.PI * 2);
    ctx.stroke();

    // FOV Cone
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, 48, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    ctx.closePath();
    ctx.fill();

    // Blips rotated by playerYaw
    const scale = 0.72;
    const cos = Math.cos(hud.playerYaw);
    const sin = Math.sin(hud.playerYaw);

    for (const blip of hud.radarBlips) {
      const dx = (blip.x - hud.playerPos.x) * scale;
      const dz = (blip.z - hud.playerPos.z) * scale;
      const rx = dx * cos - dz * sin;
      const ry = dx * sin + dz * cos;
      const dist = Math.hypot(rx, ry);
      const clamped = Math.min(dist, half - 8);
      const ang = Math.atan2(ry, rx);
      const bx = half + Math.cos(ang) * clamped;
      const by = half + Math.sin(ang) * clamped;

      ctx.fillStyle = blip.isHostile ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(bx, by, blip.isHostile ? 3.2 : 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center local player triangle
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(half, half - 5);
    ctx.lineTo(half - 4, half + 4);
    ctx.lineTo(half + 4, half + 4);
    ctx.closePath();
    ctx.fill();
  }, [hud.radarBlips, hud.playerPos.x, hud.playerPos.z, hud.playerYaw]);

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const isSniperScope = hud.isAiming && hud.weaponId === 'ax50' && hud.cameraMode === 'fps' && !hud.isDead;
  const crosshairGap = Math.round(6 + hud.spread * 260);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Sniper Scope Overlay */}
      {isSniperScope && (
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center">
          <div
            className="w-full h-full"
            style={{
              background:
                'radial-gradient(circle at center, transparent 28%, rgba(4,6,10,0.96) 36%, rgba(4,6,10,1) 100%)',
            }}
          />
          <div className="absolute inset-x-0 top-1/2 h-[1px] bg-black/80" />
          <div className="absolute inset-y-0 left-1/2 w-[1px] bg-black/80" />
          <div className="absolute w-3 h-3 rounded-full border border-red-500/80" />
        </div>
      )}

      {/* Dynamic Crosshair */}
      {!isSniperScope && !hud.isDead && !paused && hud.matchPhase !== 'ended' && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="relative w-16 h-16 flex items-center justify-center">
            <div className="w-1 h-1 rounded-full bg-white/90" />
            {!hud.isAiming && (
              <>
                <div
                  style={{ transform: `translateY(-${crosshairGap}px)` }}
                  className="absolute w-[2px] h-2.5 bg-white/85"
                />
                <div
                  style={{ transform: `translateY(${crosshairGap}px)` }}
                  className="absolute w-[2px] h-2.5 bg-white/85"
                />
                <div
                  style={{ transform: `translateX(-${crosshairGap}px)` }}
                  className="absolute w-2.5 h-[2px] bg-white/85"
                />
                <div
                  style={{ transform: `translateX(${crosshairGap}px)` }}
                  className="absolute w-2.5 h-[2px] bg-white/85"
                />
              </>
            )}

            {/* Hitmarker */}
            {hud.hitmarker !== 'none' && (
              <div
                className={`absolute inset-0 flex items-center justify-center ${
                  hud.hitmarker === 'kill' || hud.hitmarker === 'head' ? 'text-red-500' : 'text-white'
                }`}
              >
                <div className="w-5 h-[2px] bg-current rotate-45 absolute" />
                <div className="w-5 h-[2px] bg-current -rotate-45 absolute" />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Directional Damage Indicator */}
      {hud.damageIndicatorAngle !== null && !hud.isDead && (
        <div
          className="fixed inset-0 flex items-center justify-center pointer-events-none"
          style={{ transform: `rotate(${hud.damageIndicatorAngle}rad)` }}
        >
          <div className="w-44 h-44 border-t-4 border-red-500/80 rounded-full" />
        </div>
      )}

      {/* Top-Left: Radar + FPS/Ping */}
      <div className="fixed top-4 left-4 flex flex-col items-start gap-2">
        <div className="relative w-[124px] h-[124px] rounded-full border border-white/15 overflow-hidden">
          <canvas ref={radarRef} width={124} height={124} />
        </div>
        <div className="flex items-center gap-2 px-2.5 py-1 bg-[#0B0E14]/85 border border-white/10 rounded text-[11px] font-mono-tabular text-slate-300">
          {settings.showFps && <span>{hud.fps} FPS</span>}
          {settings.showFps && config.isMultiplayer && <span className="text-slate-600">·</span>}
          {config.isMultiplayer && (
            <span className={hud.pingMs < 80 ? 'text-emerald-400' : 'text-amber-400'}>{hud.pingMs} ms</span>
          )}
          <span className="text-slate-600">·</span>
          <span>{MAPS[config.mapId].name}</span>
        </div>
      </div>

      {/* Top-Center: Match Scoreboard Bar & Timer */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-4 px-5 py-2 bg-[#0B0E14]/88 border border-white/12 rounded-lg">
          {config.mode === 'tdm' || config.mode === 'custom' ? (
            <>
              <div className="flex items-center gap-2">
                <span className="text-xs font-display font-semibold text-sky-400 uppercase tracking-wider">
                  Alpha
                </span>
                <span className="text-xl font-display font-bold font-mono-tabular text-white">
                  {hud.alphaScore}
                </span>
              </div>
              <div className="px-3 py-0.5 bg-slate-900 border border-white/10 rounded text-sm font-mono-tabular font-semibold text-amber-400">
                {formatTime(hud.timeRemainingSec)}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-display font-bold font-mono-tabular text-white">
                  {hud.bravoScore}
                </span>
                <span className="text-xs font-display font-semibold text-red-400 uppercase tracking-wider">
                  Bravo
                </span>
              </div>
            </>
          ) : (
            <>
              <span className="text-xs font-display font-semibold text-amber-400 uppercase tracking-wider">
                {GAME_MODES[config.mode].shortName}
              </span>
              <div className="px-3 py-0.5 bg-slate-900 border border-white/10 rounded text-sm font-mono-tabular font-semibold text-white">
                {formatTime(hud.timeRemainingSec)}
              </div>
              <span className="text-xs font-mono-tabular text-slate-200">
                {config.mode === 'survival'
                  ? `Wave ${hud.waveNumber}`
                  : config.mode === 'campaign'
                    ? hud.campaignProgress
                    : `${hud.playerKills} Kills`}
              </span>
            </>
          )}
        </div>
        {hud.campaignObjective && (
          <div className="px-3 py-1 bg-[#0B0E14]/80 border border-white/10 rounded text-xs text-slate-200">
            {hud.campaignObjective}
          </div>
        )}
      </div>

      {/* Top-Right: Utility Buttons & Kill Feed */}
      <div className="fixed top-4 right-4 flex flex-col items-end gap-2">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onToggleCamera}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0E14]/85 hover:bg-slate-800 border border-white/12 rounded text-xs font-display font-semibold text-slate-200 whitespace-nowrap"
            title="Switch FPS / TPS Camera (V)"
          >
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            <span>{hud.cameraMode.toUpperCase()}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowScoreboard((s) => !s)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0E14]/85 hover:bg-slate-800 border border-white/12 rounded text-xs font-display font-semibold text-slate-200 whitespace-nowrap"
            title="Scoreboard (Tab)"
          >
            <Users className="w-3.5 h-3.5 text-sky-400" />
            <span>Scoreboard</span>
          </button>
          <button
            type="button"
            onClick={onPause}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0B0E14]/85 hover:bg-slate-800 border border-white/12 rounded text-xs font-display font-semibold text-slate-200 whitespace-nowrap"
            title="Pause Menu (Esc)"
          >
            <Pause className="w-3.5 h-3.5" />
            <span>Pause</span>
          </button>
        </div>

        {/* Kill Feed */}
        <div className="flex flex-col items-end gap-1 mt-1">
          {hud.killFeed.slice(0, 5).map((k) => (
            <div
              key={k.id}
              className="flex items-center gap-2 px-2.5 py-1 bg-[#0B0E14]/82 border border-white/10 rounded text-xs"
            >
              <span className={k.killerTeam === 'alpha' ? 'text-sky-400 font-semibold' : 'text-amber-400 font-semibold'}>
                {k.killer}
              </span>
              <span className="text-slate-500 font-mono-tabular">
                [{k.weapon}{k.isHeadshot ? ' HS' : ''}]
              </span>
              <span className={k.victimTeam === 'alpha' ? 'text-sky-300' : 'text-red-400'}>{k.victim}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom-Left: Health & Armor */}
      <div className="fixed bottom-5 left-5 hidden sm:flex flex-col gap-2 w-60 p-3.5 bg-[#0B0E14]/85 border border-white/12 rounded-lg">
        <div className="flex items-center justify-between text-xs">
          <span className="font-display font-semibold text-slate-300 uppercase tracking-wider">Armor</span>
          <span className="font-mono-tabular font-bold text-sky-400">{hud.armor}</span>
        </div>
        <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
          <div
            className="h-full bg-sky-400 transition-all duration-150"
            style={{ width: `${(hud.armor / hud.maxArmor) * 100}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-xs mt-1">
          <span className="font-display font-semibold text-slate-300 uppercase tracking-wider">Health</span>
          <span
            className={`font-mono-tabular text-lg font-bold ${
              hud.health <= 30 ? 'text-red-400' : 'text-emerald-400'
            }`}
          >
            {hud.health}
          </span>
        </div>
        <div className="h-2.5 bg-slate-800 rounded overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${hud.health <= 30 ? 'bg-red-500' : 'bg-emerald-500'}`}
            style={{ width: `${(hud.health / hud.maxHealth) * 100}%` }}
          />
        </div>
      </div>

      {/* Compact Mobile Top-Bottom Health Strip */}
      <div className="fixed top-[148px] left-4 flex sm:hidden items-center gap-3 px-3 py-1.5 bg-[#0B0E14]/85 border border-white/10 rounded text-xs font-mono-tabular">
        <span className="text-emerald-400 font-bold">HP {hud.health}</span>
        <span className="text-slate-600">·</span>
        <span className="text-sky-400 font-bold">AP {hud.armor}</span>
        <span className="text-slate-600">·</span>
        <span className="text-amber-300 font-bold">
          {hud.ammo}/{hud.reserveAmmo}
        </span>
      </div>

      {/* Bottom-Right: Weapon & Ammo */}
      <div className="fixed bottom-5 right-5 hidden sm:flex flex-col items-end gap-1.5 min-w-[220px] p-3.5 bg-[#0B0E14]/85 border border-white/12 rounded-lg">
        <div className="flex items-center justify-between w-full gap-4">
          <span className="text-xs font-display font-semibold text-amber-400 uppercase tracking-wider">
            {hud.weaponSlot === 'primary' ? '1 · Primary' : '2 · Sidearm'}
          </span>
          <span className="text-xs font-mono-tabular text-slate-300">Frag (G): {hud.grenades}</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-display font-bold font-mono-tabular text-white">{hud.ammo}</span>
          <span className="text-sm font-mono-tabular text-slate-400">/ {hud.reserveAmmo}</span>
        </div>
        <div className="text-xs font-medium text-slate-300">{hud.weaponName}</div>
        {hud.isReloading && (
          <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden mt-1">
            <div className="h-full bg-amber-400" style={{ width: `${hud.reloadProgress * 100}%` }} />
          </div>
        )}
      </div>

      {/* Subtle Controls Helper Bar at bottom center (Desktop) */}
      {!paused && hud.matchPhase === 'active' && !hud.isDead && !hud.pointerLocked && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 hidden md:flex items-center gap-3 px-4 py-2 bg-[#0B0E14]/90 border border-amber-500/40 rounded-lg pointer-events-auto">
          <span className="text-xs text-slate-200">Click the battlefield to lock mouse aim</span>
          <button
            type="button"
            onClick={onLockPointer}
            className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded whitespace-nowrap"
          >
            Engage
          </button>
        </div>
      )}

      {/* Match Start Countdown */}
      {hud.matchPhase === 'countdown' && hud.countdownSec > 0 && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="px-10 py-6 bg-[#0B0E14]/90 border border-amber-500/40 rounded-xl text-center">
            <div className="text-xs font-display uppercase tracking-widest text-amber-400">Deploying Squads</div>
            <div className="text-6xl font-display font-bold font-mono-tabular text-white mt-1">
              {hud.countdownSec}
            </div>
          </div>
        </div>
      )}

      {/* Respawn Overlay */}
      {hud.isDead && hud.matchPhase === 'active' && (
        <div className="fixed inset-0 bg-red-950/30 flex items-center justify-center pointer-events-none">
          <div className="px-8 py-5 bg-[#0B0E14]/92 border border-red-500/40 rounded-xl text-center">
            <div className="text-sm font-display font-semibold uppercase tracking-widest text-red-400">
              Operator Down
            </div>
            <div className="text-2xl font-display font-bold font-mono-tabular text-white mt-1">
              Redeploying in {hud.respawnTimer}s
            </div>
          </div>
        </div>
      )}

      {/* Tab Scoreboard Modal */}
      {showScoreboard && !paused && hud.matchPhase !== 'ended' && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none px-4">
          <div className="w-full max-w-2xl bg-[#0B0E14]/95 border border-white/15 rounded-xl p-5 pointer-events-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
              <h3 className="text-base font-display font-bold uppercase tracking-wider text-white">
                Live Tactical Scoreboard · {MAPS[config.mapId].name}
              </h3>
              <span className="text-xs font-mono-tabular text-slate-400">
                {GAME_MODES[config.mode].name}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-white/10">
                    <th className="py-2">Operator</th>
                    <th className="py-2">Team</th>
                    <th className="py-2 text-right">Kills</th>
                    <th className="py-2 text-right">Deaths</th>
                    <th className="py-2 text-right">Score</th>
                    <th className="py-2 text-right">Ping</th>
                  </tr>
                </thead>
                <tbody>
                  {hud.scoreboard.map((row) => (
                    <tr
                      key={row.id}
                      className={`border-b border-white/5 ${
                        row.isLocal ? 'bg-amber-500/12 text-amber-300 font-semibold' : 'text-slate-200'
                      }`}
                    >
                      <td className="py-2">{row.name}</td>
                      <td className="py-2">
                        <span
                          className={
                            row.team === 'alpha'
                              ? 'text-sky-400'
                              : row.team === 'bravo'
                                ? 'text-red-400'
                                : 'text-amber-400'
                          }
                        >
                          {row.team === 'none' ? 'Solo' : row.team.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2 text-right font-mono-tabular">{row.kills}</td>
                      <td className="py-2 text-right font-mono-tabular">{row.deaths}</td>
                      <td className="py-2 text-right font-mono-tabular">{row.score}</td>
                      <td className="py-2 text-right font-mono-tabular">
                        {row.isBot ? 'BOT' : `${row.ping} ms`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu */}
      {paused && hud.matchPhase !== 'ended' && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center pointer-events-auto p-4 z-40">
          <div className="w-full max-w-md bg-[#10141B] border border-white/15 rounded-xl p-6 flex flex-col gap-3">
            <div className="border-b border-white/10 pb-3">
              <h2 className="text-xl font-display font-bold uppercase tracking-wider text-white">
                Match Paused
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {MAPS[config.mapId].name} · {GAME_MODES[config.mode].name}
              </p>
            </div>
            <button
              type="button"
              onClick={onResume}
              className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider rounded-lg flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4" />
              <span>Resume Combat</span>
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium rounded-lg border border-white/10 flex items-center justify-center gap-2"
            >
              <Camera className="w-4 h-4 text-sky-400" />
              <span>Switch Perspective ({hud.cameraMode.toUpperCase()})</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium rounded-lg border border-white/10 flex items-center justify-center gap-2"
            >
              <Settings className="w-4 h-4 text-slate-300" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={onOpenHudEditor}
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium rounded-lg border border-white/10 flex items-center justify-center gap-2"
            >
              <Sliders className="w-4 h-4 text-amber-400" />
              <span>Customize Touch HUD</span>
            </button>
            <button
              type="button"
              onClick={onLeaveMatch}
              className="w-full py-2.5 px-4 bg-red-950/70 hover:bg-red-900/80 text-red-200 text-sm font-medium rounded-lg border border-red-500/30 flex items-center justify-center gap-2 mt-1"
            >
              <LogOut className="w-4 h-4" />
              <span>Return to Main Menu</span>
            </button>
          </div>
        </div>
      )}

      {/* Match Results Screen */}
      {hud.matchPhase === 'ended' && (
        <div className="fixed inset-0 bg-black/82 flex items-center justify-center pointer-events-auto p-4 z-50">
          <div className="w-full max-w-2xl bg-[#10141B] border border-white/15 rounded-xl p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <div className="text-xs font-display font-semibold uppercase tracking-widest text-amber-400">
                  After Action Report
                </div>
                <h2 className="text-2xl font-display font-bold text-white mt-1">{hud.winnerText}</h2>
              </div>
              <Trophy className="w-10 h-10 text-amber-400 shrink-0" />
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 bg-slate-900/80 border border-white/10 rounded-lg">
                <div className="text-xs text-slate-400">Eliminations</div>
                <div className="text-2xl font-display font-bold font-mono-tabular text-white mt-1">
                  {hud.playerKills}
                </div>
              </div>
              <div className="p-3 bg-slate-900/80 border border-white/10 rounded-lg">
                <div className="text-xs text-slate-400">Deaths</div>
                <div className="text-2xl font-display font-bold font-mono-tabular text-white mt-1">
                  {hud.playerDeaths}
                </div>
              </div>
              <div className="p-3 bg-slate-900/80 border border-white/10 rounded-lg">
                <div className="text-xs text-slate-400">XP Earned</div>
                <div className="text-2xl font-display font-bold font-mono-tabular text-amber-400 mt-1">
                  +{Math.max(120, hud.playerKills * 100 + 250)}
                </div>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto border border-white/10 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/90 text-slate-400">
                  <tr>
                    <th className="py-2 px-3">Operator</th>
                    <th className="py-2 px-3">Team</th>
                    <th className="py-2 px-3 text-right">Kills</th>
                    <th className="py-2 px-3 text-right">Deaths</th>
                    <th className="py-2 px-3 text-right">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {hud.scoreboard.slice(0, 8).map((row) => (
                    <tr
                      key={row.id}
                      className={`border-t border-white/5 ${
                        row.isLocal ? 'bg-amber-500/10 text-amber-300 font-semibold' : 'text-slate-200'
                      }`}
                    >
                      <td className="py-2 px-3">{row.name}</td>
                      <td className="py-2 px-3 uppercase">{row.team === 'none' ? 'Solo' : row.team}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{row.kills}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{row.deaths}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{row.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onLeaveMatch}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-lg border border-white/10"
              >
                Return to Lobby
              </button>
              {!config.isMultiplayer && (
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider text-sm rounded-lg flex items-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Play Again</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
