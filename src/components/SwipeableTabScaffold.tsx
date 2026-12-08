import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface TabDefinition<T extends string> {
  id: T;
  label: string;
  icon: React.ReactNode;
}

interface SwipeableTabScaffoldProps<T extends string> {
  tabs: TabDefinition<T>[];
  activeTab: T;
  onSelectTab: (tab: T) => void;
  accent: 'parent' | 'kid';
  children: React.ReactNode;
}

export function SwipeableTabScaffold<T extends string>({
  tabs,
  activeTab,
  onSelectTab,
  accent,
  children,
}: SwipeableTabScaffoldProps<T>) {
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [swipeHint, setSwipeHint] = useState<'prev' | 'next' | null>(null);

  const currentIndex = tabs.findIndex((t) => t.id === activeTab);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-no-swipe="true"]')) {
      startRef.current = null;
      return;
    }
    startRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!startRef.current) return;
    const dx = e.touches[0].clientX - startRef.current.x;
    const dy = e.touches[0].clientY - startRef.current.y;
    if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      if (dx > 0 && currentIndex > 0) setSwipeHint('prev');
      else if (dx < 0 && currentIndex < tabs.length - 1) setSwipeHint('next');
      else setSwipeHint(null);
    } else {
      setSwipeHint(null);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!startRef.current) {
      setSwipeHint(null);
      return;
    }
    const dx = e.changedTouches[0].clientX - startRef.current.x;
    const dy = e.changedTouches[0].clientY - startRef.current.y;
    startRef.current = null;
    setSwipeHint(null);

    if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && currentIndex < tabs.length - 1) {
        onSelectTab(tabs[currentIndex + 1].id);
      } else if (dx > 0 && currentIndex > 0) {
        onSelectTab(tabs[currentIndex - 1].id);
      }
    }
  };

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {/* Subtle lateral swipe hints */}
      {swipeHint === 'prev' && currentIndex > 0 && (
        <div className="pointer-events-none absolute left-2 top-1/2 z-40 -translate-y-1/2 flex items-center gap-1 rounded-xl bg-slate-900/90 px-2.5 py-1.5 text-xs font-bold text-white shadow-md">
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>{tabs[currentIndex - 1].label}</span>
        </div>
      )}
      {swipeHint === 'next' && currentIndex < tabs.length - 1 && (
        <div className="pointer-events-none absolute right-2 top-1/2 z-40 -translate-y-1/2 flex items-center gap-1 rounded-xl bg-slate-900/90 px-2.5 py-1.5 text-xs font-bold text-white shadow-md">
          <span>{tabs[currentIndex + 1].label}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </div>
      )}

      {/* Scrollable Body */}
      <div
        className="capkid-scroll flex-1 overflow-y-auto overflow-x-hidden p-3 space-y-3"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {children}
      </div>

      {/* Bottom Thumb Navigation Bar */}
      <nav
        aria-label={accent === 'parent' ? 'Navigation Parent' : 'Navigation Enfant'}
        className={`grid ${tabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4'} border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shrink-0`}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          const activeStyles =
            accent === 'parent'
              ? 'text-orange-600 dark:text-orange-400 border-t-2 border-orange-600 dark:border-orange-400'
              : 'text-sky-600 dark:text-sky-400 border-t-2 border-sky-600 dark:border-sky-400';

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? activeStyles
                  : 'border-t-2 border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.icon}
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
