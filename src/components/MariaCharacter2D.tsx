import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { MariaMood } from '../lib/mariaContextAnalyzer.ts';
import type { MariaRobotExpression } from '../types.ts';
import type { SidebarView } from './Sidebar.tsx';

export type MariaCharacterState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'explaining'
  | 'connecting'
  | 'muted'
  | 'error';

interface MariaCharacter2DProps {
  state?: MariaCharacterState;
  mood?: MariaMood;
  activeView?: SidebarView;
  spyGuardAlert?: boolean;
  energy?: number;
  getLiveEnergy?: () => number;
  expressionOverride?: MariaRobotExpression | null;
  pointingDirection?: 'right' | 'up' | 'none';
  speechCue?: string | null;
  size?: 'hero' | 'stage' | 'presenter' | 'companion' | 'compact';
  interactive?: boolean;
  suppressDefaultGreeting?: boolean;
  onActivate?: (message?: string) => void;
  className?: string;
}

const TAP_EXPRESSIONS = [
  { cls: 'happy', msg: 'Yeay! Kamu datang! ✦' },
  { cls: 'love', msg: 'Kamu luar biasa! ♥' },
  { cls: 'surprised', msg: 'Wah! Ada yang baru?' },
  { cls: 'curious', msg: 'Hmm... ada yang menarik?' },
  { cls: 'greeting', msg: 'Siap! Ada yang bisa Maria bantu?' },
] as const;

export const MariaCharacter2D: React.FC<MariaCharacter2DProps> = ({
  state = 'idle',
  mood = 'neutral',
  activeView = 'chat',
  spyGuardAlert = false,
  energy = 0,
  getLiveEnergy,
  expressionOverride = null,
  pointingDirection = 'none',
  speechCue = null,
  size = 'companion',
  interactive = true,
  suppressDefaultGreeting = false,
  onActivate,
  className = '',
}) => {
  const isCompact = size === 'compact';

  const eyeTrackRef = useRef<HTMLDivElement | null>(null);
  const mouthRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });

  const [phase, setPhase] = useState<'entering' | 'launch' | 'idle'>(() => {
    if (
      isCompact ||
      size === 'presenter' ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    ) {
      return 'idle';
    }
    return 'entering';
  });
  const [isBlinking, setIsBlinking] = useState(false);
  const [isGreeting, setIsGreeting] = useState(false);
  const [tapExpr, setTapExpr] = useState<string>('');
  const [speechBubble, setSpeechBubble] = useState<string>('');
  const tapIndexRef = useRef(0);
  const speechTimerRef = useRef<number | null>(null);
  const tapExprTimerRef = useRef<number | null>(null);

  const stateRef = useRef<MariaCharacterState>(state);
  const moodRef = useRef<MariaMood>(mood);
  const exprOverrideRef = useRef<MariaRobotExpression | null>(expressionOverride);
  const pointingRef = useRef<'right' | 'up' | 'none'>(pointingDirection);
  const energyRef = useRef<number>(energy);
  const getLiveEnergyRef = useRef<(() => number) | undefined>(getLiveEnergy);

  stateRef.current = state;
  moodRef.current = mood;
  exprOverrideRef.current = expressionOverride;
  pointingRef.current = pointingDirection;
  energyRef.current = energy;
  getLiveEnergyRef.current = getLiveEnergy;

  const getAmplitude = useCallback(() => {
    return getLiveEnergyRef.current ? getLiveEnergyRef.current() : energyRef.current;
  }, []);

  // Rocket landing entrance sequence
  useEffect(() => {
    if (phase !== 'entering') return;
    const timers: number[] = [];

    timers.push(
      window.setTimeout(() => {
        setPhase('launch');
      }, 60)
    );

    timers.push(
      window.setTimeout(() => {
        setPhase('idle');
        setIsGreeting(true);
        if (!suppressDefaultGreeting) {
          setSpeechBubble('Halo! Siap membantu! ✦');
          timers.push(window.setTimeout(() => setSpeechBubble(''), 2600));
        }
        timers.push(window.setTimeout(() => setIsGreeting(false), 1800));
      }, 2200)
    );

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [phase, suppressDefaultGreeting]);

  // Natural automatic eye blinking
  useEffect(() => {
    let active = true;
    let timerId = 0;

    const scheduleBlink = () => {
      timerId = window.setTimeout(() => {
        if (!active) return;
        setIsBlinking(true);
        timerId = window.setTimeout(() => {
          if (!active) return;
          setIsBlinking(false);
          scheduleBlink();
        }, 170);
      }, 2400 + Math.random() * 2600);
    };

    scheduleBlink();
    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, []);

  // Show speech cue emitted directly by Maria Live
  useEffect(() => {
    if (!speechCue || !speechCue.trim()) return;
    setSpeechBubble(speechCue.trim());
    if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
    speechTimerRef.current = window.setTimeout(() => setSpeechBubble(''), 3400);
  }, [speechCue]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
      if (tapExprTimerRef.current) window.clearTimeout(tapExprTimerRef.current);
    };
  }, []);

  // Smooth real-time lip-sync mouth & pointer eye tracking (zero React re-renders per frame)
  useEffect(() => {
    let rafId = 0;
    let smoothedAmp = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.max(0.001, Math.min((now - lastTime) / 1000, 0.05));
      lastTime = now;

      const curState = stateRef.current;
      const curMood = moodRef.current;
      const curOverride = exprOverrideRef.current;
      const isVoicedState = curState === 'speaking' || curState === 'explaining';
      const rawAmp = Math.max(0, Math.min(1, getAmplitude()));
      const targetAmp = isVoicedState ? rawAmp : 0;

      const rate = targetAmp > smoothedAmp ? 26 : 15;
      smoothedAmp += (targetAmp - smoothedAmp) * (1 - Math.exp(-rate * dt));

      const mouth = mouthRef.current;
      if (mouth) {
        if (isVoicedState && smoothedAmp > 0.03) {
          const flutter = 0.8 + 0.2 * Math.sin(now * 0.022);
          const open = Math.min(1, smoothedAmp * 1.18 * flutter);
          mouth.style.width = `${(26 + open * 16).toFixed(1)}px`;
          mouth.style.height = `${(9 + open * 20).toFixed(1)}px`;
          mouth.style.borderRadius = open > 0.45 ? '14px' : '6px 6px 18px 18px';
        } else if (curMood === 'alert' || curState === 'error' || curOverride === 'alert') {
          mouth.style.width = '28px';
          mouth.style.height = '6px';
          mouth.style.borderRadius = '16px 16px 4px 4px';
        } else if (curOverride === 'surprised' || curMood === 'idea') {
          mouth.style.width = '18px';
          mouth.style.height = '18px';
          mouth.style.borderRadius = '50%';
        } else if (curMood === 'calm' || curOverride === 'calm') {
          mouth.style.width = '28px';
          mouth.style.height = '8px';
          mouth.style.borderRadius = '4px 4px 16px 16px';
        } else {
          mouth.style.width = '34px';
          mouth.style.height = '12px';
          mouth.style.borderRadius = '4px 4px 20px 20px';
        }
      }

      const eyeTrack = eyeTrackRef.current;
      if (eyeTrack && pointingRef.current === 'none' && curState !== 'thinking' && curOverride !== 'thinking') {
        const tx = pointerRef.current.x * 7;
        const ty = pointerRef.current.y * 5;
        eyeTrack.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`;
      } else if (eyeTrack) {
        eyeTrack.style.transform = '';
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [getAmplitude]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
    pointerRef.current.x = nx;
    pointerRef.current.y = ny;
  };

  const handlePointerLeave = () => {
    pointerRef.current.x = 0;
    pointerRef.current.y = 0;
  };

  const triggerInteract = () => {
    if (!interactive) return;
    const next = TAP_EXPRESSIONS[tapIndexRef.current];
    tapIndexRef.current = (tapIndexRef.current + 1) % TAP_EXPRESSIONS.length;

    setTapExpr(next.cls);
    setSpeechBubble(next.msg);

    if (tapExprTimerRef.current) window.clearTimeout(tapExprTimerRef.current);
    if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);

    tapExprTimerRef.current = window.setTimeout(() => setTapExpr(''), 2300);
    speechTimerRef.current = window.setTimeout(() => setSpeechBubble(''), 2800);

    onActivate?.(next.msg);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (interactive && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      triggerInteract();
    }
  };

  const isAlert =
    spyGuardAlert || mood === 'alert' || state === 'error' || expressionOverride === 'alert';
  const isCalm = !isAlert && (mood === 'calm' || expressionOverride === 'calm');
  const isCoding = !isAlert && mood === 'coding';
  const isWorkspacePoint =
    !isAlert && (activeView === 'notebooks' || activeView === 'projects');
  const isThinking =
    state === 'thinking' || state === 'connecting' || expressionOverride === 'thinking';
  const isSpeaking = state === 'speaking' || state === 'explaining';

  let exprClass = tapExpr;
  if (!exprClass) {
    if (isAlert) exprClass = 'alert';
    else if (isCalm) exprClass = 'calm';
    else if (expressionOverride === 'celebrating' || mood === 'celebrating') exprClass = 'love';
    else if (expressionOverride === 'surprised' || mood === 'idea') exprClass = 'surprised';
    else if (expressionOverride === 'curious') exprClass = 'curious';
    else if (isThinking) exprClass = 'thinking';
    else if (
      isSpeaking ||
      expressionOverride === 'happy' ||
      expressionOverride === 'explaining' ||
      expressionOverride === 'pointing' ||
      mood === 'explaining' ||
      mood === 'coding'
    ) {
      exprClass = 'happy';
    }
  }

  const stageModeClass = isAlert ? 'mode-alert' : isCalm ? 'mode-calm' : '';
  const pointClass =
    pointingDirection === 'right'
      ? 'pointing-right'
      : pointingDirection === 'up'
      ? 'pointing-up'
      : isWorkspacePoint
      ? 'workspace-point'
      : '';

  const robotClasses = [
    phase === 'entering' ? 'entering rocket-active' : '',
    phase === 'launch' ? 'launch rocket-active' : '',
    phase === 'idle' ? 'idle' : '',
    isGreeting || tapExpr === 'greeting' ? 'greeting' : '',
    isSpeaking ? 'speaking' : '',
    isCoding ? 'coding' : '',
    pointClass,
    exprClass,
    isBlinking && exprClass !== 'love' ? 'blink' : '',
  ]
    .filter(Boolean)
    .join(' ');

  // Compact circular close-up Sparkle Robot head for PiP cards
  if (isCompact) {
    return (
      <div
        className={`sparkle-robot-stage ${stageModeClass} w-16 h-16 sm:w-20 sm:h-20 ${className}`}
      >
        <div className="relative w-14 h-14 sm:w-[68px] sm:h-[68px] rounded-full overflow-hidden border-2 border-sky-400/70 dark:border-sky-300/60 bg-gradient-to-b from-slate-900 to-slate-950 shadow-md flex items-center justify-center">
          <div className="sparkle-compact-head">
            <div className={`sparkle-robot ${robotClasses}`} style={{ width: '245px', height: 'auto' }}>
              <div className="sparkle-antenna" />
              <div className="sparkle-head">
                <div className="sparkle-head-side left" />
                <div className="sparkle-head-side right" />
                <div className="sparkle-face">
                  <div ref={eyeTrackRef} className="sparkle-eye-track">
                    <div className="sparkle-eye left">
                      <div className="sparkle-brow" />
                    </div>
                    <div className="sparkle-eye right">
                      <div className="sparkle-brow" />
                    </div>
                  </div>
                  <div ref={mouthRef} className="sparkle-mouth" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const outerSizeClass =
    size === 'hero'
      ? 'w-[240px] h-[300px] sm:w-[268px] sm:h-[336px]'
      : size === 'stage'
      ? 'w-[240px] h-[310px] sm:w-[272px] sm:h-[354px]'
      : size === 'presenter'
      ? 'w-[144px] h-[196px] sm:w-[208px] sm:h-[278px]'
      : 'w-[148px] h-[206px] sm:w-[168px] sm:h-[234px] md:w-[180px] md:h-[248px]';

  const sizeKey =
    size === 'hero'
      ? 'size-hero'
      : size === 'stage'
      ? 'size-stage'
      : size === 'presenter'
      ? 'size-presenter'
      : 'size-companion';

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={triggerInteract}
      onKeyDown={handleKeyDown}
      role={interactive ? 'button' : 'img'}
      tabIndex={interactive ? 0 : undefined}
      aria-label="Maria Sparkle Robot"
      className={`sparkle-robot-stage ${stageModeClass} ${outerSizeClass} select-none ${
        interactive ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {/* Crisp unscaled speech bubble */}
      <div className={`sparkle-speech ${speechBubble ? 'show' : ''}`}>
        {speechBubble}
      </div>

      {/* Concentric orbital rings behind Sparkle Robot */}
      <div className={`sparkle-orbit-layer ${sizeKey}`}>
        <div className="sparkle-orbit" />
        <div className="sparkle-orbit two" />
      </div>

      {/* Accent twinkling sparkles */}
      <div className="sparkle-star one">{exprClass === 'love' ? '♥' : '✦'}</div>
      <div className="sparkle-star two">{exprClass === 'love' ? '♥' : '✧'}</div>
      <div className="sparkle-star three">{exprClass === 'love' ? '♥' : '✦'}</div>

      {/* Soft ground shadow */}
      <div className="sparkle-shadow" />

      {/* Full Pure CSS/DOM Sparkle Robot anchored cleanly at bottom-center */}
      <div className={`sparkle-robot-anchor ${sizeKey}`}>
        <div className={`sparkle-robot ${robotClasses}`}>
          {/* Antenna */}
          <div className="sparkle-antenna" />

          {/* Head */}
          <div className="sparkle-head">
            <div className="sparkle-head-side left" />
            <div className="sparkle-head-side right" />
            <div className="sparkle-face">
              <div ref={eyeTrackRef} className="sparkle-eye-track">
                <div className="sparkle-eye left">
                  <div className="sparkle-brow" />
                </div>
                <div className="sparkle-eye right">
                  <div className="sparkle-brow" />
                </div>
              </div>
              <div ref={mouthRef} className="sparkle-mouth" />
            </div>
          </div>

          {/* Neck */}
          <div className="sparkle-neck" />

          {/* Torso & Articulated Arms */}
          <div className="sparkle-body">
            <div className="sparkle-chest-plate">
              <div className="sparkle-chest-label">MARIA</div>
              <div className="sparkle-chest-light" />
            </div>

            <div className="sparkle-shoulder left" />
            <div className="sparkle-shoulder right" />

            <div className="sparkle-arm left">
              <div className="sparkle-elbow left" />
              <div className="sparkle-hand">
                <div className="sparkle-finger one" />
                <div className="sparkle-finger two" />
                <div className="sparkle-finger three" />
                {isWorkspacePoint && (
                  <div className="sparkle-tablet" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                )}
              </div>
            </div>

            <div className="sparkle-arm right">
              <div className="sparkle-elbow right" />
              <div className="sparkle-hand">
                <div className="sparkle-finger one" />
                <div className="sparkle-finger two" />
                <div className="sparkle-finger three" />
                {isCoding && !pointingDirection.match(/right|up/) && (
                  <svg
                    viewBox="0 0 24 54"
                    className="sparkle-wrench"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M12 18v28"
                      stroke="currentColor"
                      strokeWidth="5"
                      strokeLinecap="round"
                      className="text-sky-300"
                    />
                    <path
                      d="M6.5 7.5a7 7 0 1 0 11 0l-3.2 4.8h-4.6L6.5 7.5Z"
                      fill="#e0f2fe"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                    />
                  </svg>
                )}
              </div>
            </div>
          </div>

          {/* Waist */}
          <div className="sparkle-waist" />

          {/* Legs & Jet Boots */}
          <div className="sparkle-legs">
            <div className="sparkle-leg">
              <div className="sparkle-knee" />
              <div className="sparkle-foot">
                <div className="sparkle-jet">
                  <div className="sparkle-jet-glow" />
                  <div className="sparkle-jet-flame" />
                </div>
              </div>
            </div>
            <div className="sparkle-leg">
              <div className="sparkle-knee" />
              <div className="sparkle-foot">
                <div className="sparkle-jet">
                  <div className="sparkle-jet-glow" />
                  <div className="sparkle-jet-flame" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle thinking dots indicator when thinking/connecting */}
      {isThinking && !isAlert && (
        <div className="maria-avatar-thinking" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      )}
    </div>
  );
};
