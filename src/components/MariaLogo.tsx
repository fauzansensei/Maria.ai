import React, { useId } from 'react';

interface MariaStarburstEmblemProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  spinning?: boolean;
  className?: string;
}

/**
 * Segmented luminous orbital HUD barrier emblem for active Maria AI responses.
 * Features dual asymmetric sweeping outer energy arcs, segmented orbital wisps,
 * and a counter-rotating dotted precision dial with radial tick marks.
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

  // Primary cardinal & secondary diagonal radial tick coordinates on r=28 dial
  const cardinalTicks = [
    { x1: 50, y1: 21.5, x2: 50, y2: 29.5 },
    { x1: 78.5, y1: 50, x2: 70.5, y2: 50 },
    { x1: 50, y1: 78.5, x2: 50, y2: 70.5 },
    { x1: 21.5, y1: 50, x2: 29.5, y2: 50 },
  ];
  const diagonalTicks = [
    { x1: 69.8, y1: 30.2, x2: 65.9, y2: 34.1 },
    { x1: 69.8, y1: 69.8, x2: 65.9, y2: 65.9 },
    { x1: 30.2, y1: 69.8, x2: 34.1, y2: 65.9 },
    { x1: 30.2, y1: 30.2, x2: 34.1, y2: 34.1 },
  ];

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex items-center justify-center shrink-0 maria-hud-enter ${sizeClass} ${className}`}
    >
      {/* Ambient electric-blue bloom */}
      <span
        className={`absolute -inset-1 rounded-full bg-blue-500/45 blur-[6px] pointer-events-none ${
          spinning ? 'maria-hud-aura' : ''
        }`}
      />

      {/* Crisp dark obsidian core disc so neon blue arcs stay razor-sharp on Light & Dark modes */}
      <span
        className="absolute inset-[4%] rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, #091d3e 0%, #040e22 70%, #020612 100%)',
          boxShadow:
            '0 0 10px rgba(59, 130, 246, 0.78), inset 0 0 8px rgba(37, 99, 235, 0.48)',
        }}
      />

      {/* Layer 1: Fast clockwise sweeping neon blue barrier arcs */}
      <span
        className={`absolute inset-0 pointer-events-none ${
          spinning ? 'maria-hud-outer-spin' : ''
        }`}
      >
        <svg viewBox="0 0 100 100" fill="none" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id={`maria-hud-arc-a-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#f0f9ff" />
              <stop offset="40%" stopColor="#60a5fa" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.22" />
            </linearGradient>
            <linearGradient id={`maria-hud-arc-b-${uid}`} x1="85%" y1="90%" x2="15%" y2="10%">
              <stop offset="0%" stopColor="#f0f9ff" />
              <stop offset="40%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.22" />
            </linearGradient>
          </defs>

          {/* Top-right sweeping barrier arc */}
          <path
            d="M 27 14.5 A 42 42 0 0 1 91.5 55.5"
            stroke="#2563eb"
            strokeOpacity="0.58"
            strokeWidth="7.2"
            strokeLinecap="round"
          />
          <path
            d="M 27 14.5 A 42 42 0 0 1 91.5 55.5"
            stroke={`url(#maria-hud-arc-a-${uid})`}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <path
            d="M 43 9.2 A 42 42 0 0 1 83 27.5"
            stroke="#ffffff"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Bottom-left opposing sweeping barrier arc */}
          <path
            d="M 73 85.5 A 42 42 0 0 1 8.5 44.5"
            stroke="#0284c7"
            strokeOpacity="0.58"
            strokeWidth="7.2"
            strokeLinecap="round"
          />
          <path
            d="M 73 85.5 A 42 42 0 0 1 8.5 44.5"
            stroke={`url(#maria-hud-arc-b-${uid})`}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <path
            d="M 57 90.8 A 42 42 0 0 1 17 72.5"
            stroke="#ffffff"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Outer orbital segmented micro-dash energy wisps */}
          <circle
            cx="50"
            cy="50"
            r="46"
            stroke="#bae6fd"
            strokeOpacity="0.88"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeDasharray="18 11 8 15 24 72"
            transform="rotate(-18 50 50)"
          />
        </svg>
      </span>

      {/* Layer 2: Counter-sweeping secondary blue energy ring */}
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
            stroke="#60a5fa"
            strokeOpacity="0.65"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="28 86 16 100"
          />
        </svg>
      </span>

      {/* Layer 3: Counter-rotating inner precision dotted HUD dial & tick marks */}
      <span
        className={`absolute inset-0 pointer-events-none ${
          spinning ? 'maria-hud-dial-spin' : ''
        }`}
      >
        <svg viewBox="0 0 100 100" fill="none" className="w-full h-full overflow-visible">
          <circle
            cx="50"
            cy="50"
            r="27.5"
            stroke="#e0f2fe"
            strokeOpacity="0.94"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeDasharray="0.9 4.5"
          />

          {cardinalTicks.map((t, idx) => (
            <g key={`c-${idx}`}>
              <line
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke="#38bdf8"
                strokeOpacity="0.72"
                strokeWidth="5.2"
                strokeLinecap="round"
              />
              <line
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke="#ffffff"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </g>
          ))}

          {diagonalTicks.map((t, idx) => (
            <line
              key={`d-${idx}`}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="#bae6fd"
              strokeOpacity="0.92"
              strokeWidth="1.8"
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
