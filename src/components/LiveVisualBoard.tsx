import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  X,
  Image as ImageIcon,
  MessageSquare,
  Shield,
  Server,
  Cpu,
  Users,
  CheckCircle2,
  Loader2,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import type {
  LiveVisualBoard as LiveVisualBoardData,
  LiveVisualEdge,
  LiveVisualNode,
  LiveVisualStep,
} from '../types.ts';

interface LiveVisualBoardProps {
  board: LiveVisualBoardData;
  isEn?: boolean;
  isSpeaking?: boolean;
  isGeneratingImage?: boolean;
  onClose: () => void;
  onRequestIllustration?: (board: LiveVisualBoardData) => void;
  onAskAboutStep?: (step: LiveVisualStep, stepIndex: number) => void;
}

const CATEGORY_LABELS: Record<LiveVisualBoardData['category'], { id: string; en: string }> = {
  math: { id: 'Matematika & Hitungan', en: 'Math & Step Calculation' },
  diagram: { id: 'Diagram Sistem', en: 'System Diagram' },
  process: { id: 'Alur Proses', en: 'Process Flow' },
  comparison: { id: 'Perbandingan Visual', en: 'Visual Comparison' },
  code: { id: 'Alur Kode & Logika', en: 'Code & Logic Trace' },
  chart: { id: 'Grafik & Data', en: 'Chart & Graph' },
};

const TONE_MAP = {
  blue: {
    border: 'border-sky-300 dark:border-sky-500/40',
    surface: 'bg-sky-50/90 dark:bg-sky-950/35',
    text: 'text-sky-800 dark:text-sky-200',
    accent: 'text-sky-600 dark:text-sky-400',
    bar: 'bg-sky-500',
  },
  emerald: {
    border: 'border-emerald-300 dark:border-emerald-500/40',
    surface: 'bg-emerald-50/90 dark:bg-emerald-950/35',
    text: 'text-emerald-800 dark:text-emerald-200',
    accent: 'text-emerald-600 dark:text-emerald-400',
    bar: 'bg-emerald-500',
  },
  amber: {
    border: 'border-amber-300 dark:border-amber-500/40',
    surface: 'bg-amber-50/90 dark:bg-amber-950/35',
    text: 'text-amber-800 dark:text-amber-200',
    accent: 'text-amber-600 dark:text-amber-400',
    bar: 'bg-amber-500',
  },
  rose: {
    border: 'border-rose-300 dark:border-rose-500/40',
    surface: 'bg-rose-50/90 dark:bg-rose-950/35',
    text: 'text-rose-800 dark:text-rose-200',
    accent: 'text-rose-600 dark:text-rose-400',
    bar: 'bg-rose-500',
  },
  violet: {
    border: 'border-indigo-300 dark:border-indigo-500/40',
    surface: 'bg-indigo-50/90 dark:bg-indigo-950/35',
    text: 'text-indigo-800 dark:text-indigo-200',
    accent: 'text-indigo-600 dark:text-indigo-400',
    bar: 'bg-indigo-500',
  },
};

function renderNodeIcon(role?: LiveVisualNode['role']) {
  if (role === 'shield') return <Shield className="w-4 h-4 shrink-0" />;
  if (role === 'target') return <Server className="w-4 h-4 shrink-0" />;
  if (role === 'source') return <Users className="w-4 h-4 shrink-0" />;
  return <Cpu className="w-4 h-4 shrink-0" />;
}

const DiagramCanvas: React.FC<{
  nodes: LiveVisualNode[];
  edges: LiveVisualEdge[];
}> = ({ nodes, edges }) => {
  const positioned = useMemo(() => {
    const sources = nodes.filter((n) => n.role === 'source');
    const middles = nodes.filter((n) => n.role === 'shield' || n.role === 'process' || !n.role);
    const targets = nodes.filter((n) => n.role === 'target');

    // Fallback: if all nodes fell into one bucket, distribute cleanly in columns
    const columns: LiveVisualNode[][] = [];
    if (sources.length > 0 || targets.length > 0) {
      if (sources.length > 0) columns.push(sources);
      if (middles.length > 0) columns.push(middles);
      if (targets.length > 0) columns.push(targets);
    } else {
      const perCol = Math.ceil(nodes.length / Math.min(3, Math.max(1, nodes.length)));
      for (let i = 0; i < nodes.length; i += perCol) {
        columns.push(nodes.slice(i, i + perCol));
      }
    }

    const width = 620;
    const height = 230;
    const colCount = Math.max(1, columns.length);
    const posMap = new Map<string, { x: number; y: number; node: LiveVisualNode }>();

    columns.forEach((col, colIdx) => {
      const x =
        colCount === 1
          ? width / 2
          : 92 + (colIdx * (width - 184)) / Math.max(1, colCount - 1);
      const count = col.length;
      col.forEach((node, rowIdx) => {
        const y =
          count === 1
            ? height / 2
            : 46 + (rowIdx * (height - 92)) / Math.max(1, count - 1);
        posMap.set(node.id, { x, y, node });
      });
    });

    return { width, height, posMap };
  }, [nodes]);

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080d17] p-2 sm:p-3">
      <svg
        viewBox={`0 0 ${positioned.width} ${positioned.height}`}
        className="w-full h-[180px] sm:h-[215px]"
        role="img"
        aria-label="Interactive system flow diagram"
      >
        <defs>
          <marker
            id="arrow-flow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#0ea5e9" />
          </marker>
          <marker
            id="arrow-attack"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
          </marker>
          <marker
            id="arrow-blocked"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
          </marker>
        </defs>

        {/* Subtle coordinate grid */}
        <pattern id="boardGrid" width="28" height="28" patternUnits="userSpaceOnUse">
          <path
            d="M 28 0 L 0 0 0 28"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.6"
            className="text-slate-200/70 dark:text-slate-800/70"
          />
        </pattern>
        <rect width={positioned.width} height={positioned.height} fill="url(#boardGrid)" />

        {/* Animated edges */}
        {edges.map((edge, idx) => {
          const fromPos = positioned.posMap.get(edge.from);
          const toPos = positioned.posMap.get(edge.to);
          if (!fromPos || !toPos) return null;

          const dx = toPos.x - fromPos.x;
          const dy = toPos.y - fromPos.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          const ux = dx / len;
          const uy = dy / len;
          const pad = 54;
          const x1 = fromPos.x + ux * Math.min(pad, len * 0.3);
          const y1 = fromPos.y + uy * Math.min(26, len * 0.3);
          const x2 = toPos.x - ux * Math.min(pad, len * 0.3);
          const y2 = toPos.y - uy * Math.min(26, len * 0.3);

          const color =
            edge.style === 'attack'
              ? '#f43f5e'
              : edge.style === 'blocked'
              ? '#10b981'
              : '#0ea5e9';

          const marker =
            edge.style === 'attack'
              ? 'url(#arrow-attack)'
              : edge.style === 'blocked'
              ? 'url(#arrow-blocked)'
              : 'url(#arrow-flow)';

          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2 - 8;

          return (
            <g key={`${edge.from}-${edge.to}-${idx}`}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={color}
                strokeWidth="2.5"
                strokeLinecap="round"
                markerEnd={marker}
                className="live-board-flow-edge"
              />
              {edge.label && (
                <text
                  x={mx}
                  y={my}
                  textAnchor="middle"
                  className="fill-slate-600 dark:fill-slate-300 text-[10px] font-medium"
                >
                  {edge.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Node boxes rendered cleanly inside SVG foreignObject */}
        {Array.from(positioned.posMap.values()).map(({ x, y, node }) => {
          const statusCls =
            node.status === 'warning'
              ? 'border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-500/70 dark:bg-rose-950/75 dark:text-rose-100'
              : node.status === 'success'
              ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-500/70 dark:bg-emerald-950/75 dark:text-emerald-100'
              : 'border-sky-300 bg-white text-slate-900 dark:border-sky-500/45 dark:bg-[#11192a] dark:text-slate-100';

          return (
            <foreignObject key={node.id} x={x - 66} y={y - 26} width={132} height={52}>
              <div
                className={`w-full h-full rounded-xl border px-2 py-1 flex items-center gap-1.5 shadow-sm ${statusCls}`}
              >
                <div className="shrink-0 opacity-85">{renderNodeIcon(node.role)}</div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[10.5px] font-semibold truncate">{node.label}</div>
                  {node.sublabel && (
                    <div className="text-[9px] opacity-75 truncate">{node.sublabel}</div>
                  )}
                </div>
              </div>
            </foreignObject>
          );
        })}
      </svg>
    </div>
  );
};

const CoordinateGraphCanvas: React.FC<{
  graphData: NonNullable<LiveVisualStep['graphData']>;
}> = ({ graphData }) => {
  const { width, height, pathD, zeroX, zeroY, mappedHighlights, bounds } = useMemo(() => {
    const w = 520;
    const h = 210;
    const pad = 28;
    const pts = graphData.points?.length ? graphData.points : [{ x: 0, y: 0 }];

    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = graphData.xMin ?? Math.min(...xs, -1);
    const maxX = graphData.xMax ?? Math.max(...xs, 1);
    const rawMinY = Math.min(...ys, 0);
    const rawMaxY = Math.max(...ys, 0);
    const ySpan = Math.max(1, rawMaxY - rawMinY);
    const minY = rawMinY - ySpan * 0.14;
    const maxY = rawMaxY + ySpan * 0.14;

    const toPxX = (x: number) =>
      pad + ((x - minX) / Math.max(0.0001, maxX - minX)) * (w - pad * 2);
    const toPxY = (y: number) =>
      h - pad - ((y - minY) / Math.max(0.0001, maxY - minY)) * (h - pad * 2);

    const d = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toPxX(p.x).toFixed(1)} ${toPxY(p.y).toFixed(1)}`)
      .join(' ');

    const highlights = (graphData.highlights || []).map((pt) => ({
      ...pt,
      px: toPxX(pt.x),
      py: toPxY(pt.y),
    }));

    return {
      width: w,
      height: h,
      pathD: d,
      zeroX: minX <= 0 && maxX >= 0 ? toPxX(0) : null,
      zeroY: minY <= 0 && maxY >= 0 ? toPxY(0) : null,
      mappedHighlights: highlights,
      bounds: { minX, maxX, minY: rawMinY, maxY: rawMaxY },
    };
  }, [graphData]);

  return (
    <div className="relative w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080d17] p-2.5">
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1 mb-1">
        <span className="font-mono font-medium text-sky-700 dark:text-sky-300">
          {graphData.fnLabel || 'y = f(x)'}
        </span>
        <span className="font-mono tabular-nums">
          x ∈ [{bounds.minX.toFixed(1)}, {bounds.maxX.toFixed(1)}]
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[170px] sm:h-[200px]"
        role="img"
        aria-label={graphData.fnLabel || 'Mathematical curve graph'}
      >
        <pattern id="mathGrid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path
            d="M 24 0 L 0 0 0 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.6"
            className="text-slate-200/80 dark:text-slate-800/80"
          />
        </pattern>
        <rect width={width} height={height} fill="url(#mathGrid)" />

        {zeroY !== null && (
          <line
            x1={20}
            y1={zeroY}
            x2={width - 20}
            y2={zeroY}
            stroke="currentColor"
            strokeWidth="1.3"
            className="text-slate-400 dark:text-slate-600"
          />
        )}
        {zeroX !== null && (
          <line
            x1={zeroX}
            y1={16}
            x2={zeroX}
            y2={height - 16}
            stroke="currentColor"
            strokeWidth="1.3"
            className="text-slate-400 dark:text-slate-600"
          />
        )}

        <path
          d={pathD}
          fill="none"
          stroke="#0ea5e9"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {mappedHighlights.map((pt, idx) => (
          <g key={`${pt.label}-${idx}`}>
            <circle cx={pt.px} cy={pt.py} r="5.5" fill="#0284c7" stroke="#ffffff" strokeWidth="2" />
            <text
              x={Math.min(width - 60, Math.max(40, pt.px))}
              y={Math.max(18, pt.py - 10)}
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 text-[10.5px] font-mono font-semibold"
            >
              {pt.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export const LiveVisualBoard: React.FC<LiveVisualBoardProps> = ({
  board,
  isEn = false,
  isSpeaking = false,
  isGeneratingImage = false,
  onClose,
  onRequestIllustration,
  onAskAboutStep,
}) => {
  const steps = board.steps?.length ? board.steps : [];
  const [activeIndex, setActiveIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [imgError, setImgError] = useState(false);

  // Reset to step 0 when a brand-new board arrives
  useEffect(() => {
    setActiveIndex(0);
    setIsAutoPlaying(true);
    setImgError(false);
  }, [board.id]);

  // Smooth step progression while Maria speaks/presents
  useEffect(() => {
    if (!isAutoPlaying || steps.length <= 1) return;
    const intervalMs = isSpeaking ? 3800 : 5200;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        if (prev + 1 >= steps.length) {
          setIsAutoPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isAutoPlaying, isSpeaking, steps.length]);

  const currentStep = steps[activeIndex] || steps[0];
  const tone = TONE_MAP[currentStep?.highlightColor || 'blue'] || TONE_MAP.blue;
  const catMeta = CATEGORY_LABELS[board.category] || CATEGORY_LABELS.math;
  const isFinalStep = steps.length > 0 && activeIndex === steps.length - 1;

  return (
    <section
      aria-label={board.title}
      className={`w-full rounded-3xl border border-slate-200 dark:border-white/12 bg-white/95 dark:bg-[#0d121d]/95 backdrop-blur-md shadow-2xl flex flex-col overflow-hidden transition-all duration-200 ${
        isExpanded ? 'fixed inset-3 sm:inset-8 z-50' : 'max-h-[48vh] sm:max-h-[58vh]'
      }`}
    >
      {/* Top Board Header (zero-pill metadata + clean controls) */}
      <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/10 flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span className="text-sky-600 dark:text-sky-400 font-semibold">
              {isEn ? catMeta.en : catMeta.id}
            </span>
            {steps.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {isEn ? `Step ${activeIndex + 1} of ${steps.length}` : `Langkah ${activeIndex + 1} dari ${steps.length}`}
                </span>
              </>
            )}
            {board.subtitle && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{board.subtitle}</span>
              </>
            )}
          </div>
          <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white leading-snug text-balance mt-0.5">
            {board.title}
          </h3>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onRequestIllustration && (
            <button
              type="button"
              onClick={() => onRequestIllustration(board)}
              disabled={isGeneratingImage}
              title={isEn ? 'Generate AI illustration' : 'Buat ilustrasi visual AI'}
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 hover:bg-slate-100 dark:bg-white/6 dark:hover:bg-white/12 text-slate-700 dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
            >
              {isGeneratingImage ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-500" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 text-sky-500" />
              )}
              <span className="hidden sm:inline">{isEn ? 'Illustrate' : 'Ilustrasi'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            title={isExpanded ? (isEn ? 'Exit full view' : 'Perkecil papan') : (isEn ? 'Expand board' : 'Perbesar papan')}
            aria-label={isExpanded ? 'Minimize board' : 'Expand board'}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 hover:bg-slate-100 dark:bg-white/6 dark:hover:bg-white/12 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            title={isEn ? 'Close visual board' : 'Tutup papan visual'}
            aria-label={isEn ? 'Close visual board' : 'Tutup papan visual'}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 dark:bg-white/6 dark:hover:bg-rose-500/20 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Interactive Canvas Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
        {/* Core Formula Banner (when present) */}
        {board.formula && (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080d17] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {isEn ? 'Core Formula' : 'Rumus Utama'}
            </span>
            <code className="font-mono tabular-nums text-xs sm:text-sm font-semibold text-sky-700 dark:text-sky-300 break-words">
              {board.formula}
            </code>
          </div>
        )}

        {/* AI Generated Illustration (if generated) */}
        {board.generatedImageUrl && !imgError && (
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-white/12 bg-slate-100 dark:bg-[#080d17]">
            <img
              src={board.generatedImageUrl}
              alt={board.generatedImageCaption || board.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full max-h-[210px] object-cover"
            />
            {board.generatedImageCaption && (
              <p className="px-3 py-1.5 text-[11px] text-slate-600 dark:text-slate-300 border-t border-slate-200/80 dark:border-white/10">
                {board.generatedImageCaption}
              </p>
            )}
          </div>
        )}

        {/* Active Step Card */}
        {currentStep && (
          <div className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors duration-200 ${tone.border} ${tone.surface}`}>
            <div className="flex items-center justify-between gap-2">
              <div className={`text-xs sm:text-sm font-semibold ${tone.text}`}>
                {currentStep.label}
              </div>
              {onAskAboutStep && (
                <button
                  type="button"
                  onClick={() => onAskAboutStep(currentStep, activeIndex)}
                  className="px-2.5 py-1 rounded-lg bg-white/80 hover:bg-white dark:bg-black/30 dark:hover:bg-black/50 border border-slate-200/80 dark:border-white/10 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <MessageSquare className="w-3 h-3 text-sky-500" />
                  <span>{isEn ? 'Explain more' : 'Tanya langkah ini'}</span>
                </button>
              )}
            </div>

            {/* Step Math Expression / Calculation Box */}
            {currentStep.mathExpression && (
              <div className="rounded-xl bg-white/95 dark:bg-[#080d17] border border-slate-200/90 dark:border-white/10 px-3 py-2.5 overflow-x-auto">
                <pre className="font-mono tabular-nums text-xs sm:text-[13.5px] font-semibold text-slate-900 dark:text-sky-200 whitespace-pre-wrap leading-relaxed">
                  {currentStep.mathExpression}
                </pre>
              </div>
            )}

            {/* Step Animated Nodes/Edges Diagram */}
            {currentStep.nodes && currentStep.nodes.length > 0 && (
              <DiagramCanvas
                nodes={currentStep.nodes}
                edges={currentStep.edges || []}
              />
            )}

            {/* Step SVG Coordinate Curve Plot */}
            {currentStep.graphData && currentStep.graphData.points?.length > 1 && (
              <CoordinateGraphCanvas graphData={currentStep.graphData} />
            )}

            {/* Step Proportional Bars */}
            {currentStep.bars && currentStep.bars.length > 0 && (
              <div className="space-y-2 rounded-xl bg-white/90 dark:bg-[#080d17] border border-slate-200/80 dark:border-white/10 p-3">
                {currentStep.bars.map((bar, bIdx) => {
                  const maxVal =
                    bar.maxValue ||
                    Math.max(...currentStep.bars!.map((b) => Math.abs(b.value)), 1);
                  const pct = Math.max(4, Math.min(100, (Math.abs(bar.value) / maxVal) * 100));
                  const barTone = TONE_MAP[bar.tone || 'blue']?.bar || 'bg-sky-500';
                  return (
                    <div key={`${bar.label}-${bIdx}`} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-medium">
                        <span className="text-slate-700 dark:text-slate-200 truncate pr-2">
                          {bar.label}
                        </span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-white shrink-0">
                          {bar.value}
                          {bar.unit ? ` ${bar.unit}` : ''}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${barTone}`}
                          style={{ width: `${pct.toFixed(1)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Concise Narration Text */}
            <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">
              {currentStep.explanation}
            </p>
          </div>
        )}

        {/* Step Timeline Overview Strip */}
        {steps.length > 1 && (
          <div className="space-y-1.5">
            {steps.map((st, idx) => {
              const isDone = idx < activeIndex;
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={st.id || idx}
                  type="button"
                  onClick={() => {
                    setIsAutoPlaying(false);
                    setActiveIndex(idx);
                  }}
                  className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isCurrent
                      ? 'border-sky-400 bg-sky-50/70 text-slate-900 dark:border-sky-400/50 dark:bg-sky-500/12 dark:text-white'
                      : isDone
                      ? 'border-slate-200/80 bg-slate-50/60 text-slate-700 dark:border-white/8 dark:bg-white/[0.03] dark:text-slate-300'
                      : 'border-slate-200/60 bg-transparent text-slate-500 hover:bg-slate-50 dark:border-white/6 dark:text-slate-400 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-md text-[11px] font-mono tabular-nums font-semibold flex items-center justify-center shrink-0 ${
                        isCurrent
                          ? 'bg-sky-600 text-white'
                          : isDone
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200/80 text-slate-600 dark:bg-white/10 dark:text-slate-400'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="text-xs font-medium truncate">{st.label}</span>
                  </div>
                  {st.mathExpression && (
                    <span className="hidden sm:inline font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[42%]">
                      {st.mathExpression.split('\n')[0]}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Final Solution Box */}
        {board.finalAnswer && (isFinalStep || steps.length <= 1) && (
          <div className="rounded-2xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/35 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                {isEn ? 'Final Solution' : 'Hasil Akhir'}
              </span>
            </div>
            <code className="font-mono tabular-nums text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-100 text-right">
              {board.finalAnswer}
            </code>
          </div>
        )}
      </div>

      {/* Step Playback Footer */}
      {steps.length > 1 && (
        <div className="px-4 py-2.5 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2 shrink-0 bg-slate-50/70 dark:bg-[#090d16]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIsAutoPlaying(false);
                setActiveIndex((prev) => Math.max(0, prev - 1));
              }}
              disabled={activeIndex === 0}
              aria-label={isEn ? 'Previous step' : 'Langkah sebelumnya'}
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-white/6 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsAutoPlaying((prev) => !prev)}
              aria-label={isAutoPlaying ? 'Pause' : 'Play'}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-white/6 text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {isAutoPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-sky-500" />
                  <span>{isEn ? 'Pause' : 'Jeda'}</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-sky-500" />
                  <span>{isEn ? 'Auto' : 'Putar'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsAutoPlaying(false);
                setActiveIndex((prev) => Math.min(steps.length - 1, prev + 1));
              }}
              disabled={activeIndex >= steps.length - 1}
              aria-label={isEn ? 'Next step' : 'Langkah berikutnya'}
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-white/6 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setIsAutoPlaying(false);
                  setActiveIndex(idx);
                }}
                aria-label={`Step ${idx + 1}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === activeIndex
                    ? 'w-5 bg-sky-500'
                    : 'w-2 bg-slate-300 dark:bg-slate-700 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
