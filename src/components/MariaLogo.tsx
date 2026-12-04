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
      className={`relative inline-flex items-center justify-center shrink-0 maria-orb-perspective ${sizeClass} ${className}`}
    >
      {/* Ambient cobalt-blue outer aura */}
      <span
        className={`absolute -inset-0.5 rounded-full bg-blue-600/50 blur-[6px] pointer-events-none ${
          spinning ? 'maria-orb-halo' : ''
        }`}
      />

      {/* HTML 3D Orbital Stage (reliable across Android WebView & desktop browsers) */}
      <span
        className={`relative w-[84%] h-[84%] rounded-full flex items-center justify-center ${
          spinning ? 'maria-orb-stage' : ''
        }`}
      >
        {/* Obsidian sphere face */}
        <span
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 50% 44%, #132042 0%, #070d1d 68%, #02040a 100%)',
            boxShadow:
              '0 0 10px rgba(37, 99, 235, 0.85), inset 0 0 8px rgba(59, 130, 246, 0.4)',
          }}
        />

        {/* Subtle inner tracking ring (appears during crescent arc split) */}
        <span
          className={`absolute inset-[22%] rounded-full border border-blue-200/70 pointer-events-none ${
            spinning ? 'maria-orb-inner-ring' : 'opacity-0'
          }`}
        />

        {/* Luminous white + cobalt-blue outer ring */}
        <span
          className={`absolute inset-0 rounded-full border-[2.2px] border-[#f4f9ff] pointer-events-none ${
            spinning ? 'maria-orb-full-ring' : ''
          }`}
          style={{
            boxShadow:
              '0 0 8px 1px rgba(59, 130, 246, 0.9), inset 0 0 5px rgba(96, 165, 250, 0.65)',
          }}
        />

        {/* Two opposite sweeping luminous crescent arcs */}
        {spinning && (
          <span
            className="absolute inset-0 rounded-full border-[2.5px] border-transparent border-t-white border-b-white pointer-events-none maria-orb-split-arc"
            style={{
              filter: 'drop-shadow(0 0 4px rgba(59, 130, 246, 0.95))',
            }}
          />
        )}

        {/* Glowing white center orb */}
        <span
          className={`absolute left-1/2 top-1/2 w-[24%] h-[24%] rounded-full bg-white pointer-events-none ${
            spinning ? 'maria-orb-dot' : '-translate-x-1/2 -translate-y-1/2'
          }`}
          style={{
            boxShadow:
              '0 0 6px 2px rgba(255, 255, 255, 0.95), 0 0 12px 4px rgba(59, 130, 246, 0.85)',
          }}
        />

        {/* Morphing bottom-anchored liquid pendulum / clock-hand droplet + 6-o'clock cobalt flare */}
        {spinning && (
          <span className="absolute inset-0 pointer-events-none maria-orb-teardrop">
            <svg viewBox="0 0 100 100" fill="none" className="w-full h-full overflow-visible">
              <defs>
                <linearGradient id={`maria-orb-drop-${uid}`} x1="50%" y1="34%" x2="50%" y2="92%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="68%" stopColor="#e0f2fe" />
                  <stop offset="100%" stopColor="#93c5fd" />
                </linearGradient>
              </defs>
              <circle cx="50" cy="92" r="14" fill="#3b82f6" opacity="0.7" />
              <path
                d="M32 94 C41 88 45 74 43.2 56 C41.8 44 43 34 50 34 C57 34 58.2 44 56.8 56 C55 74 59 88 68 94 Q50 97 32 94 Z"
                fill={`url(#maria-orb-drop-${uid})`}
              />
            </svg>
          </span>
        )}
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
