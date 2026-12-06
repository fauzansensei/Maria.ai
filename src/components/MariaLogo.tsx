import React, { useId } from 'react';

interface MariaStarburstEmblemProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  spinning?: boolean;
  className?: string;
}

/**
 * Hollow segmented luminous orbital HUD barrier emblem for active Maria AI responses.
 * Purely stroke-based (zero dark/black fill or core disc) with opposing sweeping outer arcs,
 * micro-dash orbital wisps, and a counter-rotating dotted reticle with radial tick marks.
 */
export const MariaStarburstEmblem: React.FC<MariaStarburstEmblemProps> = ({
  size = 'sm',
  spinning = true,
  className = '',
}) => {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const sizeClass =
    size === 'xs'
      ? 'w-6 h-6'
      : size === 'sm'
      ? 'w-8 h-8'
      : size === 'md'
      ? 'w-10 h-10'
      : 'w-12 h-12';

  // 12 radial ticks around r=26.5 reticle (4 prominent cardinal + 8 subtle intermediate ticks)
  const ticks = Array.from({ length: 12 }, (_, idx) => {
    const angleDeg = idx * 30;
    const rad = (angleDeg * Math.PI) / 180;
    const isCardinal = idx % 3 === 0;
    const innerR = isCardinal ? 20.5 : 23.5;
    const outerR = isCardinal ? 28.5 : 27;
    return {
      isCardinal,
      x1: Number((50 + Math.cos(rad) * innerR).toFixed(2)),
      y1: Number((50 + Math.sin(rad) * innerR).toFixed(2)),
      x2: Number((50 + Math.cos(rad) * outerR).toFixed(2)),
      y2: Number((50 + Math.sin(rad) * outerR).toFixed(2)),
    };
  });

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex items-center justify-center shrink-0 bg-transparent maria-hud-enter ${sizeClass} ${className}`}
      style={{
        filter: 'drop-shadow(0 0 3px rgba(37, 99, 235, 0.45))',
      }}
    >
      {/* Layer 1: Fast clockwise sweeping hollow blue barrier arcs */}
      <span
        className={`absolute inset-0 pointer-events-none ${
          spinning ? 'maria-hud-outer-spin' : ''
        }`}
      >
        <svg viewBox="0 0 100 100" fill="none" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id={`maria-hud-arc-a-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="50%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.25" />
            </linearGradient>
            <linearGradient id={`maria-hud-arc-b-${uid}`} x1="85%" y1="90%" x2="15%" y2="10%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="50%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.25" />
            </linearGradient>
          </defs>

          {/* Outer sweeping arc A (top-right) */}
          <path
            d="M 27 14.5 A 42 42 0 0 1 91.5 55.5"
            stroke={`url(#maria-hud-arc-a-${uid})`}
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d="M 41 9.8 A 42 42 0 0 1 84.5 30"
            stroke="#60a5fa"
            strokeOpacity="0.9"
            strokeWidth="1.8"
            strokeLinecap="round"
          />

          {/* Outer sweeping arc B (bottom-left) */}
          <path
            d="M 73 85.5 A 42 42 0 0 1 8.5 44.5"
            stroke={`url(#maria-hud-arc-b-${uid})`}
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d="M 59 90.2 A 42 42 0 0 1 15.5 70"
            stroke="#60a5fa"
            strokeOpacity="0.9"
            strokeWidth="1.8"
            strokeLinecap="round"
          />

          {/* Outer segmented orbital energy wisps */}
          <circle
            cx="50"
            cy="50"
            r="46"
            stroke="#38bdf8"
            strokeOpacity="0.85"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeDasharray="16 12 7 18 22 75"
            transform="rotate(-16 50 50)"
          />
        </svg>
      </span>

      {/* Layer 2: Counter-sweeping thin orbital ring */}
      <span
        className={`absolute inset-0 pointer-events-none ${
          spinning ? 'maria-hud-mid-counter' : ''
        }`}
      >
        <svg viewBox="0 0 100 100" fill="none" className="w-full h-full overflow-visible">
          <circle
            cx="50"
            cy="50"
            r="36.5"
            stroke="#3b82f6"
            strokeOpacity="0.72"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray="24 72 14 95"
          />
        </svg>
      </span>

      {/* Layer 3: Counter-rotating hollow inner dotted precision reticle & radial ticks */}
      <span
        className={`absolute inset-0 pointer-events-none ${
          spinning ? 'maria-hud-dial-spin' : ''
        }`}
      >
        <svg viewBox="0 0 100 100" fill="none" className="w-full h-full overflow-visible">
          <circle
            cx="50"
            cy="50"
            r="26.5"
            stroke="#2563eb"
            strokeOpacity="0.88"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeDasharray="0.8 4.4"
          />

          {ticks.map((t, idx) => (
            <line
              key={`tick-${idx}`}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isCardinal ? '#2563eb' : '#60a5fa'}
              strokeOpacity={t.isCardinal ? 0.95 : 0.85}
              strokeWidth={t.isCardinal ? 3.1 : 1.7}
              strokeLinecap="round"
            />
          ))}
        </svg>
      </span>
    </span>
  );
};

interface MariaLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';
  className?: string;
  glow?: boolean;
  withOnlineDot?: boolean;
  isResponding?: boolean;
  lowMotion?: boolean;
}

export const MariaLogo: React.FC<MariaLogoProps> = ({
  size = 'md',
  className = '',
  glow = false,
  withOnlineDot = false,
  isResponding = false,
  lowMotion = false,
}) => {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const sizeMap = {
    xs: 'w-6 h-6',
    sm: 'w-8 h-8',
    md: 'w-10 h-10',
    lg: 'w-12 h-12',
    xl: 'w-16 h-16',
    hero: 'w-20 h-20 sm:w-24 sm:h-24',
  };

  const currentSize = sizeMap[size];
  const orbSize: 'xs' | 'sm' | 'md' | 'lg' =
    size === 'xs' ? 'xs' : size === 'sm' ? 'sm' : size === 'md' ? 'md' : 'lg';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${currentSize} ${className} ${
        glow && !isResponding ? 'drop-shadow-[0_4px_16px_rgba(20,24,38,0.25)]' : ''
      }`}
    >
      {/* Standard Maria AI Brand Logo (smoothly morphs out when responding) */}
      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`w-full h-full transition-all duration-300 ease-out ${
          isResponding
            ? 'opacity-0 scale-75 -rotate-45 pointer-events-none'
            : 'opacity-100 scale-100 rotate-0'
        }`}
      >
        <defs>
          <linearGradient id={`maria-logo-bg-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1a233e" />
            <stop offset="100%" stopColor="#13192f" />
          </linearGradient>
        </defs>

        {/* Outer Squircle Dark Navy Background */}
        <rect
          x="2"
          y="2"
          width="96"
          height="96"
          rx="26"
          fill={`url(#maria-logo-bg-${uid})`}
        />

        {/* Inner Silver-Blue Circle Ring */}
        <circle
          cx="50"
          cy="50"
          r="28.5"
          stroke="#b8c5d6"
          strokeWidth="2"
          fill="none"
        />

        {/* Diagonal Coral Pink Slash (Bottom-Left to Top-Right with gap for M) */}
        <line
          x1="29.5"
          y1="77"
          x2="45.5"
          y2="61"
          stroke="#f39296"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <line
          x1="58.5"
          y1="36"
          x2="70.5"
          y2="24"
          stroke="#f39296"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Top-Right 4-Point Sparkle Star */}
        <path
          d="M76.5 30.5 Q76.5 33.5 79.5 33.5 Q76.5 33.5 76.5 36.5 Q76.5 33.5 73.5 33.5 Q76.5 33.5 76.5 30.5 Z"
          fill="#f39296"
        />

        {/* Solid Bold Capital Letter M */}
        <path
          d="M40 39 H44.2 L50 51.5 L55.8 39 H60 V61 H56.2 V45.2 L51.6 55.2 H48.4 L43.8 45.2 V61 H40 Z"
          fill="#ffffff"
        />
      </svg>

      {/* Active Orbital Barrier HUD Response Emblem (smoothly morphs in when responding) */}
      <div
        className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ease-out ${
          isResponding
            ? 'opacity-100 scale-100 rotate-0'
            : 'opacity-0 scale-75 rotate-45 pointer-events-none'
        }`}
      >
        {isResponding && (
          <MariaStarburstEmblem size={orbSize} spinning={!lowMotion} />
        )}
      </div>

      {/* Online indicator dot on the corner */}
      {withOnlineDot && !isResponding && (
        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#10b981] ring-2 ring-white dark:ring-[#111218]" />
      )}
    </div>
  );
};
