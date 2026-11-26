import React, { useRef } from 'react';

interface SpinControlProps {
  spinX: number; // -1..1
  spinY: number; // -1..1
  disabled: boolean;
  variant?: 'default' | 'compact';
  onChange: (spinX: number, spinY: number) => void;
}

export const SpinControl: React.FC<SpinControlProps> = ({
  spinX,
  spinY,
  disabled,
  variant = 'default',
  onChange,
}) => {
  const padRef = useRef<HTMLDivElement>(null);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el || disabled) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = (clientX - cx) / maxR;
    let dy = -(clientY - cy) / maxR;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    onChange(Number(dx.toFixed(2)), Number(dy.toFixed(2)));
  };

  const label =
    Math.hypot(spinX, spinY) < 0.15
      ? 'Center'
      : [
          spinY > 0.25 ? 'Top' : spinY < -0.25 ? 'Draw' : '',
          spinX < -0.25 ? 'Left' : spinX > 0.25 ? 'Right' : '',
        ]
          .filter(Boolean)
          .join(' ');

  const isCompact = variant === 'compact';

  return (
    <div className={`flex flex-col items-center select-none pointer-events-auto ${isCompact ? 'gap-0.5' : 'gap-1.5'}`}>
      <div
        ref={padRef}
        role="group"
        aria-label="Cue Ball Spin Control"
        data-testid="spin-control"
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (disabled || e.buttons === 0) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        className={`relative rounded-full border-2 shadow-xl cursor-pointer touch-none ${
          isCompact
            ? 'w-11 h-11 sm:w-12 sm:h-12 border-slate-300/75'
            : 'w-14 h-14 sm:w-16 sm:h-16 border-amber-300/60'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        style={{
          background:
            'radial-gradient(circle at 32% 28%, #ffffff 0%, #e2e8f0 58%, #94a3b8 100%)',
        }}
      >
        {/* Crosshair */}
        <div className="absolute inset-x-2 top-1/2 h-px bg-slate-400/50 pointer-events-none" />
        <div className="absolute inset-y-2 left-1/2 w-px bg-slate-400/50 pointer-events-none" />

        {/* Strike Contact Dot */}
        <div
          className={`absolute rounded-full bg-red-600 border-2 border-white shadow pointer-events-none ${
            isCompact ? 'w-3 h-3' : 'w-3.5 h-3.5'
          }`}
          style={{
            left: `calc(50% + ${spinX * 32}% - ${isCompact ? 6 : 7}px)`,
            top: `calc(50% - ${spinY * 32}% - ${isCompact ? 6 : 7}px)`,
          }}
        />
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(0, 0)}
        className={`font-bold text-slate-200 bg-[#081911]/95 border border-amber-400/35 rounded-md hover:border-amber-400 transition-colors ${
          isCompact ? 'text-[9px] px-1.5 py-0' : 'text-[10px] px-2 py-0.5'
        }`}
      >
        {label}
      </button>
    </div>
  );
};
