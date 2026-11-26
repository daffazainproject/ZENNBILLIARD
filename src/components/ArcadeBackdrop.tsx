import React from 'react';

interface ArcadeBackdropProps {
  variant?: 'home' | 'auth' | 'arena';
}

const SUNBURST_RAYS = Array.from({ length: 18 }, (_, i) => i * 20);

function PoolBallSvg({
  x,
  y,
  r,
  color,
  number,
  striped = false,
  cueBall = false,
}: {
  x: number;
  y: number;
  r: number;
  color: string;
  number?: number;
  striped?: boolean;
  cueBall?: boolean;
}) {
  const gradId = `ball-grad-${number ?? 'cue'}-${Math.round(x)}`;
  const clipId = `ball-clip-${number ?? 'cue'}-${Math.round(x)}`;
  return (
    <g transform={`translate(${x}, ${y})`}>
      <defs>
        <radialGradient id={gradId} cx='35%' cy='28%' r='70%'>
          <stop offset='0%' stopColor='#ffffff' stopOpacity='0.92' />
          <stop offset='26%' stopColor={cueBall ? '#f8fafc' : color} stopOpacity='1' />
          <stop offset='78%' stopColor={cueBall ? '#cbd5e1' : color} stopOpacity='1' />
          <stop offset='100%' stopColor='#020617' stopOpacity='0.82' />
        </radialGradient>
        <clipPath id={clipId}>
          <circle cx='0' cy='0' r={r} />
        </clipPath>
      </defs>

      {/* Drop shadow on felt */}
      <ellipse cx={r * 0.14} cy={r * 0.92} rx={r * 0.96} ry={r * 0.34} fill='rgba(2, 12, 34, 0.55)' />

      {/* Base sphere */}
      {striped ? (
        <g clipPath={`url(#${clipId})`}>
          <circle cx='0' cy='0' r={r} fill='#f8fafc' />
          <rect x={-r} y={-r * 0.48} width={r * 2} height={r * 0.96} fill={color} />
          <circle cx='0' cy='0' r={r} fill='rgba(2,6,23,0.16)' />
        </g>
      ) : (
        <circle cx='0' cy='0' r={r} fill={`url(#${gradId})`} />
      )}

      {/* Gloss specular */}
      <ellipse
        cx={-r * 0.32}
        cy={-r * 0.34}
        rx={r * 0.28}
        ry={r * 0.16}
        transform='rotate(-26)'
        fill='rgba(255,255,255,0.68)'
      />

      {/* Red pro cue ball spot or number badge */}
      {cueBall ? (
        <circle cx={r * 0.18} cy={-r * 0.08} r={r * 0.11} fill='#dc2626' opacity='0.82' />
      ) : number !== undefined ? (
        <g>
          <circle cx='0' cy='0' r={r * 0.42} fill='#f8fafc' />
          <text
            x='0'
            y={r * 0.14}
            textAnchor='middle'
            fill='#0f172a'
            fontSize={r * 0.58}
            fontWeight='900'
            fontFamily='JetBrains Mono, Inter, sans-serif'
          >
            {number}
          </text>
        </g>
      ) : null}
    </g>
  );
}

export const ArcadeBackdrop: React.FC<ArcadeBackdropProps> = ({ variant = 'home' }) => {
  if (variant === 'arena') {
    return (
      <div className='fixed inset-0 pointer-events-none overflow-hidden' aria-hidden='true'>
        <div
          className='absolute inset-0'
          style={{
            background:
              'radial-gradient(circle at 50% 42%, #1d4ed8 0%, #1e3a8a 42%, #0f172a 100%)',
          }}
        />
        <div
          className='absolute inset-0 opacity-25'
          style={{
            background:
              'radial-gradient(circle at 20% 18%, rgba(250, 204, 21, 0.36) 0%, transparent 45%), radial-gradient(circle at 82% 84%, rgba(220, 38, 38, 0.32) 0%, transparent 48%)',
          }}
        />
      </div>
    );
  }

  return (
    <div className='fixed inset-0 pointer-events-none overflow-hidden select-none' aria-hidden='true'>
      {/* Bright Golden-Orange & Royal Blue Sunburst Sky (Inspired by classic arcade pool) */}
      <div
        className='absolute inset-0'
        style={{
          background:
            variant === 'auth'
              ? 'radial-gradient(circle at 50% 24%, #fde047 0%, #f59e0b 30%, #ea580c 60%, #1e3a8a 100%)'
              : 'radial-gradient(circle at 50% 26%, #fef08a 0%, #f59e0b 28%, #ea580c 58%, #9a3412 88%)',
        }}
      />

      {/* Crisp Sunburst Light Rays */}
      <svg
        viewBox='0 0 1600 900'
        preserveAspectRatio='xMidYMid slice'
        className='absolute inset-0 w-full h-full'
      >
        <defs>
          <radialGradient id='sunCenterGlow' cx='50%' cy='24%' r='58%'>
            <stop offset='0%' stopColor='#fffbeb' stopOpacity='0.78' />
            <stop offset='45%' stopColor='#fbbf24' stopOpacity='0.28' />
            <stop offset='100%' stopColor='#7c2d12' stopOpacity='0.18' />
          </radialGradient>
          <linearGradient id='cobaltFeltGrad' x1='0%' y1='0%' x2='0%' y2='100%'>
            <stop offset='0%' stopColor='#2563eb' />
            <stop offset='45%' stopColor='#1d4ed8' />
            <stop offset='100%' stopColor='#0f2b7a' />
          </linearGradient>
          <linearGradient id='cushionLipGrad' x1='0%' y1='0%' x2='100%' y2='0%'>
            <stop offset='0%' stopColor='#1e40af' />
            <stop offset='50%' stopColor='#38bdf8' />
            <stop offset='100%' stopColor='#1e40af' />
          </linearGradient>
          <linearGradient id='railTrimGrad' x1='0%' y1='0%' x2='100%' y2='0%'>
            <stop offset='0%' stopColor='#7f1d1d' />
            <stop offset='25%' stopColor='#b91c1c' />
            <stop offset='50%' stopColor='#991b1b' />
            <stop offset='75%' stopColor='#dc2626' />
            <stop offset='100%' stopColor='#7f1d1d' />
          </linearGradient>
        </defs>

        <g transform='translate(800, 210)'>
          {SUNBURST_RAYS.map((deg, idx) => (
            <polygon
              key={deg}
              points='0,0 -110,-1200 110,-1200'
              fill={idx % 2 === 0 ? 'rgba(255, 251, 235, 0.24)' : 'rgba(194, 65, 12, 0.22)'}
              transform={`rotate(${deg})`}
            />
          ))}
        </g>

        <rect width='1600' height='900' fill='url(#sunCenterGlow)' />

        {/* Subtle Player & Cue Silhouettes in Background Light */}
        <g opacity='0.14' fill='#451a03'>
          <ellipse cx='245' cy='460' rx='66' ry='115' />
          <circle cx='248' cy='325' r='34' />
          <line x1='150' y1='495' x2='338' y2='240' stroke='#451a03' strokeWidth='12' strokeLinecap='round' />
          <ellipse cx='1340' cy='465' rx='72' ry='122' />
          <circle cx='1335' cy='322' r='36' />
          <line x1='1245' y1='490' x2='1170' y2='220' stroke='#451a03' strokeWidth='12' strokeLinecap='round' />
        </g>

        {/* Perspective Crimson & Gold Championship Rail + Royal Cobalt Felt Foreground */}
        <polygon points='0,565 1600,565 1600,900 0,900' fill='url(#railTrimGrad)' />
        <polygon points='0,565 1600,565 1600,582 0,582' fill='#fbbf24' opacity='0.9' />
        <polygon points='0,592 1600,592 1600,900 0,900' fill='url(#cobaltFeltGrad)' />
        <polygon points='0,592 1600,592 1600,606 0,606' fill='url(#cushionLipGrad)' opacity='0.85' />

        {/* Corner Pocket Cutout Accent */}
        <ellipse cx='1465' cy='610' rx='68' ry='22' fill='#090d16' stroke='#facc15' strokeWidth='3' />

        {/* Glossy Arcade Pool Balls on Cobalt Felt Horizon */}
        <PoolBallSvg x={175} y={712} r={54} color='#f8fafc' cueBall />
        <PoolBallSvg x={410} y={668} r={42} color='#16a34a' number={14} striped />
        <PoolBallSvg x={1120} y={644} r={27} color='#facc15' number={1} />
        <PoolBallSvg x={1228} y={672} r={34} color='#2563eb' number={2} />
        <PoolBallSvg x={1418} y={705} r={42} color='#dc2626' number={3} />
        <PoolBallSvg x={965} y={626} r={22} color='#09090b' number={8} />
      </svg>

      {variant === 'auth' && (
        <div
          className='absolute inset-0'
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(255, 255, 255, 0.22) 0%, rgba(15, 23, 42, 0.28) 100%)',
          }}
        />
      )}
    </div>
  );
};
