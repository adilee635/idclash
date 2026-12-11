import React, { useRef, useState } from 'react';
import { Crosshair, Flame, Move, RotateCcw, Shield, ArrowUp, RefreshCw } from 'lucide-react';
import { MobileButtonLayout, MobileHudConfig } from '../game/types';

interface MobileControlsProps {
  config: MobileHudConfig;
  editMode: boolean;
  onUpdateConfig: (next: MobileHudConfig) => void;
  onExitEdit: () => void;
  onResetLayout: () => void;
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onFire: (firing: boolean) => void;
  onAim: (aiming: boolean) => void;
  onJump: () => void;
  onCrouch: () => void;
  onReload: () => void;
  onSwitchWeapon: () => void;
  onGrenade: () => void;
}

type ButtonKey = keyof Omit<MobileHudConfig, 'enabled'>;

export const MobileControls: React.FC<MobileControlsProps> = ({
  config,
  editMode,
  onUpdateConfig,
  onExitEdit,
  onResetLayout,
  onMove,
  onLook,
  onFire,
  onAim,
  onJump,
  onCrouch,
  onReload,
  onSwitchWeapon,
  onGrenade,
}) => {
  const [selectedKey, setSelectedKey] = useState<ButtonKey>('shoot');
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyTouchId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookTouch = useRef<{ id: number | null; x: number; y: number }>({ id: null, x: 0, y: 0 });
  const dragState = useRef<{ key: ButtonKey | null; startX: number; startY: number; origX: number; origY: number }>({
    key: null,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const handleLayoutDragStart = (key: ButtonKey, e: React.PointerEvent) => {
    if (!editMode) return;
    e.stopPropagation();
    setSelectedKey(key);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragState.current = {
      key,
      startX: e.clientX,
      startY: e.clientY,
      origX: config[key].x,
      origY: config[key].y,
    };
  };

  const handleLayoutDragMove = (e: React.PointerEvent) => {
    if (!editMode || !dragState.current.key) return;
    const key = dragState.current.key;
    const dxPct = ((e.clientX - dragState.current.startX) / window.innerWidth) * 100;
    const dyPct = ((e.clientY - dragState.current.startY) / window.innerHeight) * 100;
    const updated: MobileButtonLayout = {
      ...config[key],
      x: Math.max(6, Math.min(94, dragState.current.origX + dxPct)),
      y: Math.max(10, Math.min(92, dragState.current.origY + dyPct)),
    };
    onUpdateConfig({ ...config, [key]: updated });
  };

  const handleLayoutDragEnd = () => {
    dragState.current.key = null;
  };

  const renderPositionStyle = (layout: MobileButtonLayout): React.CSSProperties => ({
    position: 'fixed',
    left: `${layout.x}%`,
    top: `${layout.y}%`,
    transform: `translate(-50%, -50%) scale(${layout.scale})`,
    touchAction: 'none',
  });

  // Right-side look drag surface
  const handleLookTouchStart = (e: React.TouchEvent) => {
    if (editMode) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.clientX > window.innerWidth * 0.35 && lookTouch.current.id === null) {
        lookTouch.current = { id: t.identifier, x: t.clientX, y: t.clientY };
      }
    }
  };

  const handleLookTouchMove = (e: React.TouchEvent) => {
    if (editMode || lookTouch.current.id === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouch.current.id) {
        onLook(t.clientX - lookTouch.current.x, t.clientY - lookTouch.current.y);
        lookTouch.current.x = t.clientX;
        lookTouch.current.y = t.clientY;
      }
    }
  };

  const handleLookTouchEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouch.current.id) {
        lookTouch.current.id = null;
      }
    }
  };

  return (
    <div
      className={`fixed inset-0 z-30 ${editMode ? 'bg-black/65 pointer-events-auto' : 'pointer-events-none'}`}
      onPointerMove={handleLayoutDragMove}
      onPointerUp={handleLayoutDragEnd}
    >
      {/* Look Touch Surface */}
      {!editMode && (
        <div
          className="fixed inset-y-0 right-0 w-2/3 pointer-events-auto"
          onTouchStart={handleLookTouchStart}
          onTouchMove={handleLookTouchMove}
          onTouchEnd={handleLookTouchEnd}
        />
      )}

      {/* Edit Mode Toolbar */}
      {editMode && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-4 px-5 py-3 bg-[#11151C] border border-white/15 rounded-lg">
          <span className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400 whitespace-nowrap">
            HUD Layout Editor
          </span>
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span className="whitespace-nowrap">Scale ({selectedKey}):</span>
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.05}
              value={config[selectedKey].scale}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  [selectedKey]: { ...config[selectedKey], scale: Number(e.target.value) },
                })
              }
              className="w-24 accent-amber-500"
            />
          </div>
          <button
            onClick={onResetLayout}
            className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded border border-white/10 whitespace-nowrap"
          >
            Reset
          </button>
          <button
            onClick={onExitEdit}
            className="px-4 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded whitespace-nowrap"
          >
            Save Layout
          </button>
        </div>
      )}

      {/* Virtual Joystick */}
      <div
        style={renderPositionStyle(config.joystick)}
        onPointerDown={(e) => handleLayoutDragStart('joystick', e)}
        onTouchStart={(e) => {
          if (editMode) return;
          const t = e.changedTouches[0];
          const rect = e.currentTarget.getBoundingClientRect();
          joyTouchId.current = t.identifier;
          joyCenter.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }}
        onTouchMove={(e) => {
          if (editMode || joyTouchId.current === null) return;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === joyTouchId.current) {
              const maxR = 42;
              const dx = t.clientX - joyCenter.current.x;
              const dy = t.clientY - joyCenter.current.y;
              const dist = Math.hypot(dx, dy);
              const clamped = Math.min(dist, maxR);
              const ang = Math.atan2(dy, dx);
              const kx = Math.cos(ang) * clamped;
              const ky = Math.sin(ang) * clamped;
              setJoyKnob({ x: kx, y: ky });
              onMove(kx / maxR, ky / maxR);
            }
          }
        }}
        onTouchEnd={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === joyTouchId.current) {
              joyTouchId.current = null;
              setJoyKnob({ x: 0, y: 0 });
              onMove(0, 0);
            }
          }
        }}
        className={`pointer-events-auto w-28 h-28 rounded-full border-2 flex items-center justify-center ${
          editMode && selectedKey === 'joystick'
            ? 'border-amber-400 bg-amber-500/20'
            : 'border-white/25 bg-[#0B0E14]/55'
        }`}
      >
        <div
          style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
          className="w-12 h-12 rounded-full bg-slate-200/80 border border-white flex items-center justify-center"
        >
          <Move className="w-4 h-4 text-slate-900" />
        </div>
      </div>

      {/* Action Buttons */}
      {(
        [
          {
            key: 'shoot' as ButtonKey,
            label: 'FIRE',
            icon: <Flame className="w-6 h-6" />,
            size: 'w-20 h-20',
            activeCls: 'bg-amber-500/85 text-slate-950 border-amber-300',
            onStart: () => onFire(true),
            onEnd: () => onFire(false),
          },
          {
            key: 'aim' as ButtonKey,
            label: 'AIM',
            icon: <Crosshair className="w-5 h-5" />,
            size: 'w-14 h-14',
            activeCls: 'bg-[#121721]/80 text-slate-100 border-white/25',
            onStart: () => onAim(true),
            onEnd: () => onAim(false),
          },
          {
            key: 'jump' as ButtonKey,
            label: 'JUMP',
            icon: <ArrowUp className="w-5 h-5" />,
            size: 'w-14 h-14',
            activeCls: 'bg-[#121721]/80 text-slate-100 border-white/25',
            onStart: onJump,
          },
          {
            key: 'crouch' as ButtonKey,
            label: 'CROUCH',
            icon: <Shield className="w-4 h-4" />,
            size: 'w-12 h-12',
            activeCls: 'bg-[#121721]/80 text-slate-100 border-white/25',
            onStart: onCrouch,
          },
          {
            key: 'reload' as ButtonKey,
            label: 'RELOAD',
            icon: <RefreshCw className="w-4 h-4" />,
            size: 'w-12 h-12',
            activeCls: 'bg-[#121721]/80 text-slate-100 border-white/25',
            onStart: onReload,
          },
          {
            key: 'switchWeapon' as ButtonKey,
            label: 'SWAP',
            icon: <span className="text-[11px] font-display font-bold">SWAP</span>,
            size: 'w-12 h-12',
            activeCls: 'bg-[#121721]/80 text-slate-100 border-white/25',
            onStart: onSwitchWeapon,
          },
          {
            key: 'grenade' as ButtonKey,
            label: 'FRAG',
            icon: <span className="text-[11px] font-display font-bold">FRAG</span>,
            size: 'w-12 h-12',
            activeCls: 'bg-[#121721]/80 text-amber-300 border-amber-400/40',
            onStart: onGrenade,
          },
        ] as const
      ).map((btn) => (
        <button
          key={btn.key}
          type="button"
          style={renderPositionStyle(config[btn.key])}
          onPointerDown={(e) => {
            if (editMode) {
              handleLayoutDragStart(btn.key, e);
            } else {
              btn.onStart();
            }
          }}
          onPointerUp={() => {
            if (!editMode && 'onEnd' in btn && btn.onEnd) btn.onEnd();
          }}
          onPointerCancel={() => {
            if (!editMode && 'onEnd' in btn && btn.onEnd) btn.onEnd();
          }}
          className={`pointer-events-auto rounded-full border-2 flex flex-col items-center justify-center active:scale-95 transition-transform ${
            btn.size
          } ${
            editMode && selectedKey === btn.key
              ? 'border-amber-400 bg-amber-500/30 text-white'
              : btn.activeCls
          }`}
        >
          {btn.icon}
        </button>
      ))}
    </div>
  );
};
