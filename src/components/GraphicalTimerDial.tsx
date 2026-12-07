import React, { useEffect, useId, useRef, useState } from 'react';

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
  const gradId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const clamped = Math.max(0, Math.min(3600, seconds));
  const [visualSeconds, setVisualSeconds] = useState<number>(clamped);
  const visualRef = useRef<number>(clamped);
  const anchorRef = useRef<{ base: number; startedAt: number }>({
    base: clamped,
    startedAt: typeof performance !== 'undefined' ? performance.now() : 0,
  });

  useEffect(() => {
    anchorRef.current = {
      base: clamped,
      startedAt: typeof performance !== 'undefined' ? performance.now() : 0,
    };
  }, [clamped, running]);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (dragging || prefersReducedMotion) {
      visualRef.current = clamped;
      setVisualSeconds(clamped);
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      let target = clamped;
      if (running && clamped > 0) {
        const elapsedSinceTick = Math.min(
          0.98,
          Math.max(0, (now - anchorRef.current.startedAt) / 1000),
        );
        target = Math.max(0, anchorRef.current.base - elapsedSinceTick);
      }

      const diff = target - visualRef.current;
      const speed = running ? 16 : 14;
      const factor = 1 - Math.exp(-dt * speed);
      const next = Math.abs(diff) < 0.015 && !running ? target : visualRef.current + diff * factor;

      visualRef.current = next;
      setVisualSeconds(next);

      if (running || Math.abs(target - next) >= 0.015) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [clamped, running, dragging]);

  const visualFraction = Math.max(0, Math.min(1, visualSeconds / 3600));
  const visualAngleDeg = visualFraction * 360;
  const visualMinutes = visualSeconds / 60;
  const isFinalMinute = running && clamped > 0 && clamped <= 60;

  const cx = 120;
  const cy = 120;
  const handRadius = 90;
  const sectorRadius = 92;
  const progressRingRadius = 102;
  const progressCircumference = 2 * Math.PI * progressRingRadius;
  const progressOffset = progressCircumference * (1 - visualFraction);

  const subSecondMod = visualSeconds % 60;
  const secondFraction =
    visualSeconds <= 0 ? 0 : subSecondMod === 0 ? 1 : subSecondMod / 60;
  const secondAngleDeg = secondFraction * 360;
  const secondRingRadius = 60;
  const secondCircumference = 2 * Math.PI * secondRingRadius;
  const secondOffset = secondCircumference * (1 - secondFraction);

  const sectorPath = (() => {
    if (visualFraction <= 0.0005) return '';
    if (visualFraction >= 0.999) {
      return `M${cx},${cy} m-${sectorRadius},0 a${sectorRadius},${sectorRadius} 0 1,0 ${sectorRadius * 2},0 a${sectorRadius},${sectorRadius} 0 1,0 -${sectorRadius * 2},0`;
    }
    const rad = ((visualAngleDeg - 90) * Math.PI) / 180;
    const sx = cx + sectorRadius * Math.cos(-Math.PI / 2);
    const sy = cy + sectorRadius * Math.sin(-Math.PI / 2);
    const ex = cx + sectorRadius * Math.cos(rad);
    const ey = cy + sectorRadius * Math.sin(rad);
    const largeArc = visualAngleDeg > 180 ? 1 : 0;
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
      className="relative mx-auto my-2 h-[222px] w-[222px] touch-none select-none cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-orange-600 rounded-full"
    >
      {/* Ambient running / final-minute halo */}
      {running && clamped > 0 && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-2 rounded-full transition-opacity duration-300 motion-safe:animate-pulse ${
            isFinalMinute
              ? 'bg-red-500/12 ring-2 ring-red-400/40'
              : 'bg-orange-500/10 ring-1 ring-orange-400/30'
          }`}
        />
      )}

      <svg viewBox="0 0 240 240" className="relative h-full w-full block">
        <defs>
          <radialGradient id={gradId} cx="50%" cy="50%" r="55%">
            <stop
              offset="20%"
              stopColor={isFinalMinute ? '#ef4444' : '#f97316'}
              stopOpacity="0.14"
            />
            <stop
              offset="100%"
              stopColor={isFinalMinute ? '#dc2626' : '#ea580c'}
              stopOpacity="0.34"
            />
          </radialGradient>
        </defs>

        {/* Outer dial base track */}
        <circle
          cx={cx}
          cy={cy}
          r={progressRingRadius}
          className="fill-slate-50 dark:fill-slate-800/85 stroke-slate-200 dark:stroke-slate-700"
          strokeWidth={5}
        />

        {/* Filled Time-Timer Wedge */}
        {sectorPath && <path d={sectorPath} fill={`url(#${gradId})`} />}

        {/* Smooth Outer Progress Arc */}
        {visualFraction > 0.0005 && (
          <circle
            cx={cx}
            cy={cy}
            r={progressRingRadius}
            fill="none"
            stroke={isFinalMinute ? '#ef4444' : '#ea580c'}
            strokeWidth={5}
            strokeLinecap="round"
            strokeDasharray={progressCircumference}
            strokeDashoffset={progressOffset}
            transform={`rotate(-90 ${cx} ${cy})`}
          />
        )}

        {/* 60 Minute Ticks (illuminated inside active sector) */}
        {Array.from({ length: 60 }).map((_, idx) => {
          const isMajor = idx % 5 === 0;
          const isQuarter = idx % 15 === 0;
          const tickAngle = (idx / 60) * 360 - 90;
          const tickRad = (tickAngle * Math.PI) / 180;
          const rInner = isQuarter ? 82 : isMajor ? 86 : 91;
          const rOuter = 96;
          const isLit = idx > 0 && idx <= Math.ceil(visualMinutes);

          return (
            <line
              key={idx}
              x1={cx + rInner * Math.cos(tickRad)}
              y1={cy + rInner * Math.sin(tickRad)}
              x2={cx + rOuter * Math.cos(tickRad)}
              y2={cy + rOuter * Math.sin(tickRad)}
              className={
                isLit
                  ? isFinalMinute
                    ? 'stroke-red-500 dark:stroke-red-400'
                    : 'stroke-orange-600 dark:stroke-orange-400'
                  : isMajor
                    ? 'stroke-slate-500 dark:stroke-slate-400'
                    : 'stroke-slate-300 dark:stroke-slate-600'
              }
              strokeWidth={isQuarter ? 2.6 : isMajor ? 2 : 1.1}
              strokeLinecap="round"
            />
          );
        })}

        {/* Cardinal Minute Numbers (0, 15, 30, 45) */}
        {[
          { label: '0', deg: -90 },
          { label: '15', deg: 0 },
          { label: '30', deg: 90 },
          { label: '45', deg: 180 },
        ].map((item) => {
          const rNum = 72;
          const r = (item.deg * Math.PI) / 180;
          return (
            <text
              key={item.label}
              x={cx + rNum * Math.cos(r)}
              y={cy + rNum * Math.sin(r)}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-slate-500 dark:fill-slate-400 font-mono text-[9.5px] font-bold"
            >
              {item.label}
            </text>
          );
        })}

        {/* Inner 60-second sweep ring & orbiting second dot when running */}
        {running && clamped > 0 && (
          <>
            <circle
              cx={cx}
              cy={cy}
              r={secondRingRadius}
              fill="none"
              className="stroke-teal-500/20 dark:stroke-teal-400/20"
              strokeWidth={2.5}
            />
            <circle
              cx={cx}
              cy={cy}
              r={secondRingRadius}
              fill="none"
              className={
                isFinalMinute
                  ? 'stroke-red-500 dark:stroke-red-400'
                  : 'stroke-teal-600 dark:stroke-teal-400'
              }
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeDasharray={secondCircumference}
              strokeDashoffset={secondOffset}
              transform={`rotate(-90 ${cx} ${cy})`}
            />
            <g transform={`rotate(${secondAngleDeg} ${cx} ${cy})`}>
              <circle
                cx={cx}
                cy={cy - secondRingRadius}
                r={3.5}
                className={
                  isFinalMinute
                    ? 'fill-red-500 dark:fill-red-400'
                    : 'fill-teal-600 dark:fill-teal-400'
                }
              />
            </g>
          </>
        )}

        {/* Rotating Main Clock Hand + Tactile Drag Handle */}
        <g transform={`rotate(${visualAngleDeg} ${cx} ${cy})`}>
          <line
            x1={cx}
            y1={cy}
            x2={cx}
            y2={cy - handRadius}
            className={
              isFinalMinute
                ? 'stroke-red-600 dark:stroke-red-500'
                : 'stroke-orange-600 dark:stroke-orange-500'
            }
            strokeWidth={4}
            strokeLinecap="round"
          />
          {dragging && (
            <circle
              cx={cx}
              cy={cy - handRadius}
              r={16}
              className="fill-orange-500/25"
            />
          )}
          <circle
            cx={cx}
            cy={cy - handRadius}
            r={dragging ? 12.5 : 10.5}
            className={`${
              isFinalMinute
                ? 'fill-red-600 dark:fill-red-500'
                : 'fill-orange-600 dark:fill-orange-500'
            } stroke-white dark:stroke-slate-900 transition-[r] duration-150`}
            strokeWidth={3}
          />
        </g>
      </svg>

      {/* Center Digital Hub */}
      <div
        className={`pointer-events-none absolute inset-[57px] flex flex-col items-center justify-center rounded-full border-2 bg-white/95 dark:bg-slate-900/95 shadow-sm transition-colors duration-300 ${
          isFinalMinute
            ? 'border-red-400 dark:border-red-500/70'
            : running
              ? 'border-teal-500/50 dark:border-teal-400/50'
              : 'border-slate-200 dark:border-slate-700'
        }`}
      >
        <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
          {mm}:{ss}
        </span>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {Math.ceil(clamped / 60)} min · {running ? 'En cours' : 'Prêt'}
        </span>
      </div>
    </div>
  );
};
