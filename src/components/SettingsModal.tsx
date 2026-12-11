import React from 'react';
import { X, Sliders } from 'lucide-react';
import { CameraMode, GameSettings, GraphicsQuality, TimeOfDay, WeatherType } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
  onOpenHudEditor?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onClose,
  onOpenHudEditor,
}) => {
  const update = <K extends keyof GameSettings>(key: K, val: GameSettings[K]) => {
    onChange({ ...settings, [key]: val });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-[#10141B] border border-white/15 rounded-xl p-6 flex flex-col gap-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="text-xl font-display font-bold uppercase tracking-wider text-white">
            System & Tactical Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            aria-label="Close Settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Graphics & Performance */}
        <section className="flex flex-col gap-3">
          <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
            Graphics & Optimization
          </h3>
          <div className="grid grid-cols-4 gap-2">
            {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => update('quality', q)}
                className={`py-2 px-3 rounded-lg text-xs font-semibold uppercase border transition-colors ${
                  settings.quality === q
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-white/10 hover:bg-slate-800'
                }`}
              >
                {q}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-1">
            <label className="flex items-center justify-between p-3 bg-slate-900/70 border border-white/10 rounded-lg text-xs text-slate-200 cursor-pointer">
              <span>Adaptive Resolution Scaling</span>
              <input
                type="checkbox"
                checked={settings.adaptiveResolution}
                onChange={(e) => update('adaptiveResolution', e.target.checked)}
                className="accent-amber-500 w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between p-3 bg-slate-900/70 border border-white/10 rounded-lg text-xs text-slate-200 cursor-pointer">
              <span>Show FPS Counter</span>
              <input
                type="checkbox"
                checked={settings.showFps}
                onChange={(e) => update('showFps', e.target.checked)}
                className="accent-amber-500 w-4 h-4"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-4 text-xs text-slate-300">
            <span>Render Scale ({Math.round(settings.resolutionScale * 100)}%)</span>
            <input
              type="range"
              min={0.6}
              max={1.0}
              step={0.05}
              value={settings.resolutionScale}
              onChange={(e) => update('resolutionScale', Number(e.target.value))}
              className="w-48 accent-amber-500"
            />
          </div>
        </section>

        {/* Camera & Environment */}
        <section className="flex flex-col gap-3 border-t border-white/10 pt-4">
          <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
            Camera & Atmosphere
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {(['fps', 'tps'] as CameraMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => update('cameraMode', mode)}
                className={`py-2 px-3 rounded-lg text-xs font-semibold uppercase border ${
                  settings.cameraMode === mode
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-slate-900 text-slate-300 border-white/10 hover:bg-slate-800'
                }`}
              >
                {mode === 'fps' ? 'First Person (FPS)' : 'Third Person (TPS)'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-2">
            {(['day', 'sunset', 'night', 'dynamic'] as TimeOfDay[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => update('timeOfDay', t)}
                className={`py-2 px-2 rounded-lg text-xs font-medium capitalize border ${
                  settings.timeOfDay === t
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-white/10 hover:bg-slate-800'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-2">
            {(['clear', 'rain', 'fog', 'snow'] as WeatherType[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => update('weather', w)}
                className={`py-2 px-2 rounded-lg text-xs font-medium capitalize border ${
                  settings.weather === w
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-slate-900 text-slate-300 border-white/10 hover:bg-slate-800'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </section>

        {/* Controls & Audio */}
        <section className="flex flex-col gap-3 border-t border-white/10 pt-4">
          <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
            Controls & Audio
          </h3>

          <div className="flex items-center justify-between gap-4 text-xs text-slate-300">
            <span>Field of View ({settings.fov}°)</span>
            <input
              type="range"
              min={68}
              max={105}
              step={1}
              value={settings.fov}
              onChange={(e) => update('fov', Number(e.target.value))}
              className="w-48 accent-amber-500"
            />
          </div>

          <div className="flex items-center justify-between gap-4 text-xs text-slate-300">
            <span>Aim Sensitivity ({settings.sensitivity.toFixed(2)}x)</span>
            <input
              type="range"
              min={0.3}
              max={2.5}
              step={0.05}
              value={settings.sensitivity}
              onChange={(e) => update('sensitivity', Number(e.target.value))}
              className="w-48 accent-amber-500"
            />
          </div>

          <div className="flex items-center justify-between gap-4 text-xs text-slate-300">
            <span>Master Volume ({Math.round(settings.masterVolume * 100)}%)</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.masterVolume}
              onChange={(e) => update('masterVolume', Number(e.target.value))}
              className="w-48 accent-amber-500"
            />
          </div>

          <div className="flex items-center justify-between gap-4 text-xs text-slate-300">
            <span>SFX Volume ({Math.round(settings.sfxVolume * 100)}%)</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => update('sfxVolume', Number(e.target.value))}
              className="w-48 accent-amber-500"
            />
          </div>

          <div className="flex items-center justify-between gap-4 text-xs text-slate-300">
            <span>Music Volume ({Math.round(settings.musicVolume * 100)}%)</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => update('musicVolume', Number(e.target.value))}
              className="w-48 accent-amber-500"
            />
          </div>
        </section>

        {/* Mobile Touch Controls */}
        <section className="flex flex-col gap-3 border-t border-white/10 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
              Mobile Touch Controls
            </h3>
            {onOpenHudEditor && (
              <button
                type="button"
                onClick={onOpenHudEditor}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs text-amber-300 rounded border border-white/10"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Customize Layout</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['auto', 'always', 'off'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => update('mobileHud', { ...settings.mobileHud, enabled: opt })}
                className={`py-2 px-3 rounded-lg text-xs font-medium capitalize border ${
                  settings.mobileHud.enabled === opt
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-white/10 hover:bg-slate-800'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
