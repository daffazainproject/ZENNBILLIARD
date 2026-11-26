import React, { useRef, useState } from 'react';
import { audioEngine } from '../services/audio.ts';

interface PowerBarProps {
  disabled: boolean;
  power: number; // 0..1
  onPowerChange: (power: number) => void;
  onShoot: (power: number) => void;
}

export const PowerBar: React.FC<PowerBarProps> = ({
  disabled,
  power,
  onPowerChange,
  onShoot,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef(0);
  const lastQuarterRef = useRef(0);

  const computePull = (clientY: number) => {
    const track = trackRef.current;
    if (!track) return 0;
    const height = track.getBoundingClientRect().height || 180;
    const delta = Math.max(0, clientY - startYRef.current);
    return Math.max(0, Math.min(1, delta / (height * 0.72)));
  };

  const maybePlayQuarterTick = (nextPower: number) => {
    const quarter = Math.floor(nextPower * 4);
    if (quarter !== lastQuarterRef.current) {
      lastQuarterRef.current = quarter;
      audioEngine.playAimTick();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    audioEngine.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    startYRef.current = e.clientY;
    lastQuarterRef.current = 0;
    setDragging(true);
    onPowerChange(0.05);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || disabled) return;
    const nextPower = computePull(e.clientY);
    maybePlayQuarterTick(nextPower);
    onPowerChange(nextPower);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    const finalPower = computePull(e.clientY);
    onPowerChange(0);
    if (!disabled && finalPower >= 0.04) {
      onShoot(finalPower);
    }
  };

  const pct = Math.round(power * 100);
  const isCancelZone = dragging && power < 0.04;
  const isMaxBreak = pct >= 90;
  const powerTierLabel = isCancelZone
    ? 'CANCEL'
    : pct === 0
      ? 'PULL'
      : pct < 35
        ? 'SOFT'
        : pct < 65
          ? 'MEDIUM'
          : pct < 90
            ? 'FIRM'
            : 'MAX';

  return (
    <div className="flex flex-col items-center gap-1.5 select-none touch-none pointer-events-auto">
      <div
        className={`text-[10px] sm:text-[11px] font-mono-tabular font-extrabold px-2 py-0.5 rounded-lg border transition-colors min-w-[46px] text-center ${
          isCancelZone
            ? 'bg-rose-950/90 border-rose-400/70 text-rose-200'
            : isMaxBreak
              ? 'bg-rose-950/90 border-rose-400 text-rose-200'
              : 'bg-[#081911]/95 border-amber-400/40 text-amber-300'
        }`}
      >
        {isCancelZone ? 'ABORT' : isMaxBreak ? 'MAX' : `${pct}%`}
      </div>

      <div
        ref={trackRef}
        role="slider"
        aria-label="Shot Power"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        tabIndex={disabled ? -1 : 0}
        data-testid="power-bar"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onShoot(power > 0.05 ? power : 0.65);
            onPowerChange(0);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            onPowerChange(Math.min(1, power + 0.08));
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            onPowerChange(Math.max(0, power - 0.08));
          }
        }}
        className={`relative w-11 sm:w-12 h-52 sm:h-72 rounded-2xl border-2 overflow-hidden transition-colors cursor-grab active:cursor-grabbing shadow-2xl ${
          disabled
            ? 'bg-slate-900/60 border-slate-700/60 opacity-45 cursor-not-allowed'
            : isCancelZone
              ? 'bg-gradient-to-b from-rose-950/80 to-[#040d09] border-rose-400/70'
              : 'bg-gradient-to-b from-[#071610] to-[#040d09] border-amber-400/55'
        }`}
      >
        {/* Meter Fill */}
        <div
          className="absolute inset-x-0 top-0 transition-none pointer-events-none"
          style={{
            height: `${pct}%`,
            background: isCancelZone
              ? 'rgba(244, 63, 94, 0.5)'
              : pct > 78
                ? 'linear-gradient(to bottom, #f59e0b, #ef4444)'
                : pct > 42
                  ? 'linear-gradient(to bottom, #10b981, #fbbf24)'
                  : 'linear-gradient(to bottom, #34d399, #10b981)',
          }}
        />

        {/* Tick marks */}
        <div className="absolute inset-0 flex flex-col justify-between py-3 px-2 pointer-events-none">
          {[0, 25, 50, 75, 100].map((mark) => (
            <div key={mark} className="w-full h-px bg-white/18" />
          ))}
        </div>

        {/* Sleek Cue Butt Handle sliding down with pullback */}
        <div
          className="absolute inset-x-1 h-14 sm:h-16 rounded-xl border border-amber-200/80 bg-gradient-to-b from-amber-100 via-amber-500 to-amber-950 shadow-lg pointer-events-none flex flex-col items-center justify-between py-2"
          style={{
            transform: `translateY(${Math.min(188, power * 188)}px)`,
          }}
        >
          <div className="w-5 h-1.5 bg-sky-400 rounded-full shadow-sm" />
          <div className="w-6 h-0.5 bg-slate-950/80 rounded" />
          <div className="w-6 h-0.5 bg-slate-950/80 rounded" />
        </div>
      </div>

      <span
        className={`text-[9px] sm:text-[10px] uppercase tracking-wider font-extrabold ${
          isCancelZone ? 'text-rose-300' : 'text-amber-200/90'
        }`}
      >
        {powerTierLabel}
      </span>
    </div>
  );
};
