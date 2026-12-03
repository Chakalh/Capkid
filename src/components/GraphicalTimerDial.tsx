import React, { useRef, useState } from 'react';

interface GraphicalTimerDialProps {
  seconds: number;
  running: boolean;
  onChangeSeconds: (seconds: number) => void;
}

export const GraphicalTimerDial: React.FC<GraphicalTimerDialProps> = ({
  seconds,
  running,
  onChangeSeconds,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const clamped = Math.max(0, Math.min(3600, seconds));
  const fraction = clamped / 3600;
  const angleDeg = fraction * 360;
  const rad = ((angleDeg - 90) * Math.PI) / 180;

  const cx = 120;
  const cy = 120;
  const handRadius = 92;
  const sectorRadius = 94;

  const kx = cx + handRadius * Math.cos(rad);
  const ky = cy + handRadius * Math.sin(rad);

  const sectorPath = (() => {
    if (fraction <= 0) return '';
    if (fraction >= 0.999) {
      return `M${cx},${cy} m-${sectorRadius},0 a${sectorRadius},${sectorRadius} 0 1,0 ${sectorRadius * 2},0 a${sectorRadius},${sectorRadius} 0 1,0 -${sectorRadius * 2},0`;
    }
    const sx = cx + sectorRadius * Math.cos(-Math.PI / 2);
    const sy = cy + sectorRadius * Math.sin(-Math.PI / 2);
    const ex = cx + sectorRadius * Math.cos(rad);
    const ey = cy + sectorRadius * Math.sin(rad);
    const largeArc = angleDeg > 180 ? 1 : 0;
    return `M ${cx} ${cy} L ${sx} ${sy} A ${sectorRadius} ${sectorRadius} 0 ${largeArc} 1 ${ex} ${ey} Z`;
  })();

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    const mins = Math.round((deg / 360) * 60);
    onChangeSeconds(mins * 60);
  };

  const mm = String(Math.floor(clamped / 60)).padStart(2, '0');
  const ss = String(clamped % 60).padStart(2, '0');

  return (
    <div
      ref={containerRef}
      data-no-swipe="true"
      onPointerDown={(e) => {
        e.stopPropagation();
        setDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        e.stopPropagation();
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        setDragging(false);
      }}
      onPointerCancel={() => setDragging(false)}
      role="slider"
      aria-label="Minuteur circulaire CapKid (0 à 60 minutes)"
      aria-valuemin={0}
      aria-valuemax={60}
      aria-valuenow={Math.ceil(clamped / 60)}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          onChangeSeconds(Math.min(3600, clamped + 60));
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChangeSeconds(Math.max(0, clamped - 60));
        }
      }}
      className="relative mx-auto my-2 h-[212px] w-[212px] touch-none select-none cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-orange-600 rounded-full"
    >
      <svg viewBox="0 0 240 240" className="h-full w-full block">
        <circle
          cx={cx}
          cy={cy}
          r={102}
          className="fill-slate-100 dark:fill-slate-800/80 stroke-slate-300 dark:stroke-slate-700"
          strokeWidth={4}
        />
        {sectorPath && (
          <path
            d={sectorPath}
            className="fill-orange-500/25 dark:fill-orange-400/25 transition-[d] duration-75"
          />
        )}
        {Array.from({ length: 12 }).map((_, idx) => {
          const tickAngle = ((idx * 5) / 60) * 360 - 90;
          const tickRad = (tickAngle * Math.PI) / 180;
          const isQuarter = idx % 3 === 0;
          const rInner = isQuarter ? 84 : 89;
          const rOuter = 98;
          return (
            <line
              key={idx}
              x1={cx + rInner * Math.cos(tickRad)}
              y1={cy + rInner * Math.sin(tickRad)}
              x2={cx + rOuter * Math.cos(tickRad)}
              y2={cy + rOuter * Math.sin(tickRad)}
              className={
                isQuarter
                  ? 'stroke-slate-500 dark:stroke-slate-400'
                  : 'stroke-slate-400 dark:stroke-slate-600'
              }
              strokeWidth={isQuarter ? 2.5 : 1.75}
              strokeLinecap="round"
            />
          );
        })}
        <line
          x1={cx}
          y1={cy}
          x2={kx}
          y2={ky}
          className="stroke-orange-600 dark:stroke-orange-500"
          strokeWidth={4}
          strokeLinecap="round"
        />
        <circle
          cx={kx}
          cy={ky}
          r={11}
          className="fill-orange-600 dark:fill-orange-500 stroke-white dark:stroke-slate-900"
          strokeWidth={3}
        />
      </svg>

      <div className="pointer-events-none absolute inset-[52px] flex flex-col items-center justify-center rounded-full border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
          {mm}:{ss}
        </span>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {Math.ceil(clamped / 60)} min · {running ? 'Actif' : 'Prêt'}
        </span>
      </div>
    </div>
  );
};
