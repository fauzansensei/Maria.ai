import React, { useId } from 'react';

interface MariaStarburstEmblemProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  spinning?: boolean;
  className?: string;
}

/**
 * Minimalist 3D glowing orbital clock-disc emblem for active Maria AI responses.
 * Recreates the luminous cobalt-blue outer halo, sweeping crescent ring arcs,
 * morphing liquid teardrop hand, and 3D perspective tilt using GPU-only transforms.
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

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass} ${className}`}
    >
      {/* Soft ambient cobalt-blue outer aura */}
      <span
        className={`absolute inset-0 rounded-full bg-blue-600/45 blur-[6px] pointer-events-none ${
          spinning ? 'maria-orb-halo' : ''
        }`}
      />

      {/* 3D Perspective Stage */}
      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`relative w-full h-full overflow-visible drop-shadow-[0_0_5px_rgba(37,99,235,0.65)] ${
          spinning ? 'maria-orb-stage' : ''
        }`}
      >
        <defs>
          <radialGradient id={`maria-orb-disc-${uid}`} cx="50%" cy="46%" r="54%">
            <stop offset="0%" stopColor="#121d3b" />
            <stop offset="68%" stopColor="#070c1b" />
            <stop offset="100%" stopColor="#02040a" />
          </radialGradient>

          <radialGradient id={`maria-orb-core-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="62%" stopColor="#dbeafe" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`maria-orb-drop-${uid}`} x1="50%" y1="38%" x2="50%" y2="86%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="66%" stopColor="#e0f2fe" />
            <stop offset="100%" stopColor="#93c5fd" />
          </linearGradient>
        </defs>

        {/* Deep obsidian sphere face (ensures crisp contrast in both light & dark modes) */}
        <circle
          cx="50"
          cy="50"
          r="37"
          fill={`url(#maria-orb-disc-${uid})`}
        />

        {/* Subtle inner tracking ring (appears briefly during arc split) */}
        <circle
          cx="50"
          cy="50"
          r="23.5"
          stroke="#bfdbfe"
          strokeOpacity="0.6"
          strokeWidth="1.8"
          fill="none"
          className={spinning ? 'maria-orb-inner-ring' : 'opacity-0'}
        />

        {/* Cobalt blue outer rim glow + crisp luminous white outer ring */}
        <g className={spinning ? 'maria-orb-full-ring' : ''}>
          <circle
            cx="50"
            cy="50"
            r="37"
            stroke="#2563eb"
            strokeOpacity="0.7"
            strokeWidth="10"
            fill="none"
          />
          <circle
            cx="50"
            cy="50"
            r="37"
            stroke="#f4f9ff"
            strokeWidth="4.6"
            fill="none"
          />
        </g>

        {/* Opposite sweeping luminous crescent arcs */}
        {spinning && (
          <g className="maria-orb-split-arc">
            <circle
              cx="50"
              cy="50"
              r="37"
              stroke="#3b82f6"
              strokeOpacity="0.82"
              strokeWidth="9"
              strokeDasharray="66 50"
              strokeLinecap="round"
              fill="none"
            />
            <circle
              cx="50"
              cy="50"
              r="37"
              stroke="#ffffff"
              strokeWidth="4.8"
              strokeDasharray="66 50"
              strokeLinecap="round"
              fill="none"
            />
          </g>
        )}

        {/* Luminous center orb */}
        <g className={spinning ? 'maria-orb-dot' : ''}>
          <circle cx="50" cy="50" r="15" fill={`url(#maria-orb-core-${uid})`} opacity="0.65" />
          <circle cx="50" cy="50" r="8" fill="#ffffff" />
        </g>

        {/* Morphing bottom-anchored liquid pendulum / clock-hand droplet + 6-o'clock blue flare */}
        {spinning && (
          <g className="maria-orb-teardrop">
            <circle cx="50" cy="85" r="12" fill="#3b82f6" opacity="0.55" />
            <path
              d="M35.5 84.5 C43 81.2 46 71 44.5 56.5 C43.2 47 44.2 38.5 50 38.5 C55.8 38.5 56.8 47 55.5 56.5 C54 71 57 81.2 64.5 84.5 Q50 86.8 35.5 84.5 Z"
              fill="#3b82f6"
              opacity="0.48"
            />
            <path
              d="M38 84.5 C44.2 81.2 46.6 71 45.2 56.8 C44.2 47.8 45 40 50 40 C55 40 55.8 47.8 54.8 56.8 C53.4 71 55.8 81.2 62 84.5 Q50 86 38 84.5 Z"
              fill={`url(#maria-orb-drop-${uid})`}
            />
          </g>
        )}
      </svg>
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
            ? 'opacity-0 scale-75 -rotate-12 pointer-events-none'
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

      {/* Active Glowing 3D Orbital Response Emblem (smoothly morphs in when responding) */}
      <div
        className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ease-out ${
          isResponding
            ? 'opacity-100 scale-100 rotate-0'
            : 'opacity-0 scale-75 rotate-12 pointer-events-none'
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
