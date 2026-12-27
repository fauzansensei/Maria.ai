import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { generateImageWithQuota, isSafeGeneratedImageDataUrl } from '../lib/generateImage.ts';

const STAGES = ['Membuat sketsa', 'Membuat draf pertama', 'Menata adegan', 'Menyempurnakan detail'];

export function DotLoader({ progress, compact = false }: { progress: number; compact?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const c = canvas.getContext('2d');
    if (!c) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const w = canvas.width;
    const h = canvas.height;
    let raf = 0;

    const draw = (t: number) => {
      c.clearRect(0, 0, w, h);
      const cx = w / 2 + Math.cos(t / 900) * (w * 0.27);
      const cy = h / 2 + Math.sin(t / 1300) * (h * 0.3);
      const maxDist = Math.hypot(w, h) * 0.4;
      const step = compact ? 14 : 12;
      c.fillStyle = '#4c8dff';

      for (let x = step / 2; x < w; x += step) {
        for (let y = step / 2; y < h; y += step) {
          const a = Math.max(0.08, 1 - Math.hypot(x - cx, y - cy) / maxDist);
          c.globalAlpha = a;
          c.beginPath();
          c.arc(x, y, 0.8 + a * 2, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.globalAlpha = 1;
      if (!still) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [compact]);

  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const stage = STAGES[Math.min(3, Math.floor(clamped / 25))];

  return (
    <div
      className={`mx-auto ${compact ? 'w-full max-w-[260px]' : 'w-[min(300px,80%)]'}`}
      role="status"
      aria-live="polite"
    >
      <p className="mb-1.5 text-center text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
        {stage}
      </p>
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-950/70">
        <canvas
          ref={ref}
          width={300}
          height={compact ? 220 : 400}
          className="block w-full h-auto"
        />
        <span className="absolute right-2.5 bottom-2.5 rounded-full bg-slate-900/85 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
          {clamped}%
        </span>
      </div>
    </div>
  );
}

export interface ImageGenProps {
  prompt: string;
  onGenerated?: (imageUrl: string, prompt: string, meta?: { remaining?: number; limit?: number }) => void;
}

export default function ImageGen({ prompt, onGenerated }: ImageGenProps) {
  const [current, setCurrent] = useState(prompt);
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [change, setChange] = useState('');
  const [quotaInfo, setQuotaInfo] = useState<{ remaining?: number; limit?: number } | null>(null);

  useEffect(() => {
    setCurrent(prompt);
  }, [prompt]);

  useEffect(() => {
    let alive = true;
    setSrc('');
    setError('');
    setProgress(0);
    // Persen ini perkiraan karena API tidak mengirim progres asli
    const timer = window.setInterval(
      () => setProgress((p) => Math.min(95, p + Math.ceil((95 - p) / 15))),
      400
    );

    generateImageWithQuota(current)
      .then((res) => {
        if (!alive) return;
        if (!isSafeGeneratedImageDataUrl(res.image)) {
          setError('Gambar gagal dibuat');
          return;
        }
        setProgress(100);
        setSrc(res.image);
        setQuotaInfo({ remaining: res.remaining, limit: res.limit });
        onGenerated?.(res.image, current, { remaining: res.remaining, limit: res.limit });
      })
      .catch((e: unknown) => {
        if (!alive) return;
        const msg = e instanceof Error ? e.message : 'Gambar gagal dibuat';
        setError(msg);
      })
      .finally(() => window.clearInterval(timer));

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [current, onGenerated]);

  if (error) {
    return (
      <p
        role="alert"
        className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-300"
      >
        {error}
      </p>
    );
  }

  if (!src) {
    return <DotLoader progress={progress} />;
  }

  const redo = () => {
    const trimmed = change.trim();
    if (!trimmed) return;
    setCurrent(`${current}. ${trimmed}`.slice(0, 2000));
    setChange('');
    setOpen(false);
    setZoom(false);
  };

  return (
    <div className="space-y-1.5">
      <img
        src={src}
        alt={current}
        onClick={() => setOpen(true)}
        className="w-[min(360px,100%)] rounded-[14px] cursor-zoom-in border border-slate-200 dark:border-slate-800 shadow-sm"
      />
      {typeof quotaInfo?.remaining === 'number' && typeof quotaInfo?.limit === 'number' && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Sisa kuota hari ini: {quotaInfo.remaining}/{quotaInfo.limit}
        </p>
      )}
      {open && (
        <div
          className="fixed inset-0 z-[100] bg-black flex flex-col p-3 gap-3"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau gambar"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setZoom(false);
              }}
              aria-label="Tutup"
              className="inline-flex items-center justify-center rounded-full bg-neutral-800 hover:bg-neutral-700 text-white px-4 py-2.5 text-sm font-medium cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <a
              href={src}
              download="maria.jpg"
              className="inline-flex items-center gap-1.5 rounded-full bg-neutral-800 hover:bg-neutral-700 text-white px-4 py-2.5 text-sm font-medium no-underline"
            >
              <Download className="w-4 h-4" />
              <span>Unduh</span>
            </a>
          </div>
          <div className="flex-1 overflow-auto flex">
            <img
              src={src}
              alt={current}
              onClick={() => setZoom((z) => !z)}
              className={`m-auto object-contain ${
                zoom
                  ? 'w-[220%] max-w-none max-h-none cursor-zoom-out'
                  : 'w-full max-h-full cursor-zoom-in'
              }`}
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={change}
              onChange={(e) => setChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && redo()}
              placeholder="Minta perubahan"
              maxLength={500}
              className="flex-1 min-w-0 rounded-full bg-neutral-800 text-white placeholder:text-neutral-400 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={redo}
              className="rounded-full bg-neutral-800 hover:bg-neutral-700 text-white px-5 py-2.5 text-sm font-medium cursor-pointer shrink-0"
            >
              Kirim
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
