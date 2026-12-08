import React, { useEffect } from 'react';
import {
  BookOpen,
  Calendar,
  FileText,
  ListChecks,
  MessageSquare,
  Moon,
  RotateCcw,
  Settings,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { GuideAndTestsModal } from './components/GuideAndTestsModal';
import { HardwareDigitalTwin } from './components/HardwareDigitalTwin';
import { HardwareStatusBar } from './components/HardwareStatusBar';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SwipeableTabScaffold, type TabDefinition } from './components/SwipeableTabScaffold';
import { usePWAInstall } from './hooks/usePWAInstall';
import { BiometricPermissionScreen } from './screens/auth/BiometricPermissionScreen';
import { OAuthOnboardingScreen } from './screens/auth/OAuthOnboardingScreen';
import { PinLockScreen } from './screens/auth/PinLockScreen';
import { ProfileWelcomeScreen } from './screens/auth/ProfileWelcomeScreen';
import { SplashScreen } from './screens/auth/SplashScreen';
import { WatchCompanionScreen } from './screens/WatchCompanionScreen';
import { KidDocsTab } from './screens/kid/KidDocsTab';
import { KidNoteMsgTab } from './screens/kid/KidNoteMsgTab';
import { KidRoutinesTab } from './screens/kid/KidRoutinesTab';
import { KidSchoolTab } from './screens/kid/KidSchoolTab';
import { ParentDirectTab } from './screens/parent/ParentDirectTab';
import { ParentDocsTab } from './screens/parent/ParentDocsTab';
import { ParentPlanningTab } from './screens/parent/ParentPlanningTab';
import { ParentRoutinesTab } from './screens/parent/ParentRoutinesTab';
import { ParentSettingsTab } from './screens/parent/ParentSettingsTab';
import { AuthService } from './services/AuthService';
import { useCapKidStore } from './store/useCapKidStore';
import type { KidTabId, ParentTabId, ViewMode } from './types/capkid';

const PARENT_TABS: TabDefinition<ParentTabId>[] = [
  { id: 'agenda', label: 'Planning', icon: <Calendar className="h-4 w-4" /> },
  { id: 'routines', label: 'Routines', icon: <ListChecks className="h-4 w-4" /> },
  { id: 'docs', label: 'Docs', icon: <FileText className="h-4 w-4" /> },
  { id: 'direct', label: 'Direct', icon: <Timer className="h-4 w-4" /> },
  { id: 'settings', label: 'Paramètres', icon: <Settings className="h-4 w-4" /> },
];

const KID_TABS: TabDefinition<KidTabId>[] = [
  { id: 'routines', label: 'Mes routines', icon: <ListChecks className="h-4 w-4" /> },
  { id: 'school', label: 'École', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'note', label: 'Note & Msg', icon: <MessageSquare className="h-4 w-4" /> },
  { id: 'docs', label: 'Docs', icon: <FileText className="h-4 w-4" /> },
];

export default function App() {
  const authStep = useCapKidStore((s) => s.authStep);
  const activeProfileId = useCapKidStore((s) => s.activeProfileId);
  const parentTab = useCapKidStore((s) => s.parentTab);
  const kidTab = useCapKidStore((s) => s.kidTab);
  const viewMode = useCapKidStore((s) => s.viewMode);
  const theme = useCapKidStore((s) => s.settings.theme);
  const docsModalOpen = useCapKidStore((s) => s.docsModalOpen);
  const pushBanner = useCapKidStore((s) => s.pushBanner);
  const toastMessage = useCapKidStore((s) => s.toastMessage);

  const setParentTab = useCapKidStore((s) => s.setParentTab);
  const setKidTab = useCapKidStore((s) => s.setKidTab);
  const setViewMode = useCapKidStore((s) => s.setViewMode);
  const setDocsModalOpen = useCapKidStore((s) => s.setDocsModalOpen);
  const quickOpenKid = useCapKidStore((s) => s.quickOpenKid);
  const openProfileWelcome = useCapKidStore((s) => s.openProfileWelcome);
  const toggleTheme = useCapKidStore((s) => s.toggleTheme);
  const hidePushBanner = useCapKidStore((s) => s.hidePushBanner);
  const resetDemo = useCapKidStore((s) => s.resetDemo);
  const tickTimerSecond = useCapKidStore((s) => s.tickTimerSecond);

  useEffect(() => {
    const interval = setInterval(() => {
      tickTimerSecond();
    }, 1000);
    return () => clearInterval(interval);
  }, [tickTimerSecond]);

  const [watchPairParam, setWatchPairParam] = React.useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('watchPair');
    return raw ? raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : null;
  });

  const parents = useCapKidStore((s) => s.parents);
  const { isInstalled } = usePWAInstall();
  const isParent = AuthService.isParentProfile(activeProfileId);
  const anyParentVerified = parents.maman.firstLoginDone || parents.papa.firstLoginDone;
  const anyParentLocked = Boolean(
    parents.maman.pinLockedOut ||
      parents.papa.pinLockedOut ||
      (parents.maman.tempLockedUntilMs ?? 0) > Date.now() ||
      (parents.papa.tempLockedUntilMs ?? 0) > Date.now(),
  );
  const canResetApp = !anyParentLocked && (!anyParentVerified || (authStep === 'active' && isParent));

  if (watchPairParam !== null) {
    return (
      <WatchCompanionScreen
        initialCode={watchPairParam}
        onExitWatchMode={() => {
          setWatchPairParam(null);
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.delete('watchPair');
            window.history.replaceState({}, '', url.toString());
          }
        }}
      />
    );
  }

  const effectiveViewMode: ViewMode = isInstalled && viewMode === 'split' ? 'app' : viewMode;

  const gridClass =
    effectiveViewMode === 'split'
      ? 'grid-cols-1 lg:grid-cols-[418px_1fr]'
      : effectiveViewMode === 'app'
        ? 'grid-cols-1 sm:max-w-[440px] sm:mx-auto'
        : 'grid-cols-1 max-w-4xl mx-auto';

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-[#060a12] text-slate-900 dark:text-slate-100 transition-colors">
      {/* 3-Zone Top Bar */}
      <header className="capkid-safe-top border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3 sm:px-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              openProfileWelcome();
            }}
            className="text-lg font-extrabold tracking-tight text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0"
          >
            CapKid
          </a>

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={openProfileWelcome}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Profils
            </button>
            <button
              type="button"
              onClick={quickOpenKid}
              className="hover:text-sky-600 dark:hover:text-sky-400 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Espace Enfant
            </button>
            <button
              type="button"
              onClick={() => setDocsModalOpen(true)}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Architecture &amp; Tests
            </button>
            {canResetApp && (
              <button
                type="button"
                onClick={resetDemo}
                className="hover:text-orange-600 dark:hover:text-orange-400 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Réinitialiser
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={toggleTheme}
              className="flex min-h-[40px] items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 text-xs font-bold text-white transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? 'Mode Clair' : 'Mode Sombre'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Toolbar (desktop / simulator controls; compact on mobile & standalone PWA) */}
      <div className={`${isInstalled ? 'hidden sm:block' : ''} mx-auto max-w-7xl px-3 pt-2.5 sm:px-6 sm:pt-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            {(
              [
                { id: 'split', label: 'Écran + Matériel' },
                { id: 'app', label: 'Écran seul' },
                { id: 'hw', label: 'Matériel seul' },
              ] as Array<{ id: ViewMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === m.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={quickOpenKid}
              className="min-h-[36px] rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 px-3 text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0"
            >
              🧒 Aperçu Enfant
            </button>
            <button
              type="button"
              onClick={() => setDocsModalOpen(true)}
              className="md:hidden min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              Architecture &amp; Tests
            </button>
            {canResetApp && (
              <button
                type="button"
                onClick={resetDemo}
                aria-label="Réinitialiser la démonstration"
                className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-orange-500 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Réinitialiser</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Responsive Split Studio */}
      <main
        className={`mx-auto grid max-w-7xl gap-4 sm:gap-5 ${
          isInstalled ? 'p-0 sm:px-6 sm:py-4' : 'px-0 pt-2 pb-0 sm:px-6 sm:py-4'
        } items-start ${gridClass}`}
      >
        {/* Mobile App Frame (edge-to-edge on Android/mobile & standalone PWA, bezel frame only in desktop browser simulator) */}
        {effectiveViewMode !== 'hw' && (
          <section aria-label="Application mobile CapKid" className="flex justify-center w-full">
            <div
              className={
                isInstalled
                  ? 'w-full sm:max-w-[418px] sm:rounded-[32px]'
                  : 'w-full sm:max-w-[418px] sm:rounded-[42px] sm:border-[3px] sm:border-slate-700 dark:sm:border-slate-800 sm:bg-slate-900 sm:p-2.5 sm:shadow-2xl'
              }
            >
              {!isInstalled && (
                <div className="hidden sm:flex mx-auto mb-1.5 h-3.5 w-28 items-center justify-center rounded-b-xl bg-slate-950">
                  <div className="h-1 w-11 rounded-full bg-slate-800" />
                </div>
              )}

              <div
                className={`relative flex w-full flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 ${
                  isInstalled
                    ? 'capkid-safe-bottom h-[calc(100dvh-65px)] sm:h-[780px] sm:rounded-[32px] sm:border sm:border-slate-200 dark:sm:border-slate-800'
                    : 'h-[calc(100dvh-118px)] min-h-[580px] sm:h-[780px] sm:rounded-[32px] sm:border sm:border-slate-200 dark:sm:border-slate-800'
                }`}
              >
                <SplashScreen />

                {/* Push Notification Banner */}
                <div
                  className={`absolute left-2.5 right-2.5 top-2.5 z-40 rounded-2xl border border-orange-500 bg-slate-900/95 p-3 text-white shadow-xl transition-all duration-200 ${
                    pushBanner.visible
                      ? 'translate-y-0 opacity-100'
                      : '-translate-y-32 opacity-0 pointer-events-none'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{pushBanner.title}</span>
                    <button
                      type="button"
                      onClick={hidePushBanner}
                      aria-label="Fermer la notification"
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-300">{pushBanner.body}</p>
                </div>

                {/* Toast Feedback */}
                {toastMessage && (
                  <div className="pointer-events-none absolute bottom-16 left-3 right-3 z-40 rounded-xl border border-slate-700 bg-slate-900/95 px-3 py-2 text-center text-xs font-semibold text-white shadow-lg">
                    {toastMessage}
                  </div>
                )}

                {/* Screen Router */}
                {authStep === 'welcome' && <ProfileWelcomeScreen />}
                {authStep === 'oauth' && <OAuthOnboardingScreen />}
                {authStep === 'biometric_setup' && <BiometricPermissionScreen />}
                {authStep === 'lock' && <PinLockScreen />}

                {authStep === 'active' && (
                  <>
                    <HardwareStatusBar />

                    {isParent ? (
                      <SwipeableTabScaffold
                        tabs={PARENT_TABS}
                        activeTab={parentTab}
                        onSelectTab={setParentTab}
                        accent="parent"
                      >
                        {parentTab === 'agenda' && <ParentPlanningTab />}
                        {parentTab === 'routines' && <ParentRoutinesTab />}
                        {parentTab === 'docs' && <ParentDocsTab />}
                        {parentTab === 'direct' && <ParentDirectTab />}
                        {parentTab === 'settings' && <ParentSettingsTab />}
                      </SwipeableTabScaffold>
                    ) : (
                      <SwipeableTabScaffold
                        tabs={KID_TABS}
                        activeTab={kidTab}
                        onSelectTab={setKidTab}
                        accent="kid"
                      >
                        {kidTab === 'routines' && <KidRoutinesTab />}
                        {kidTab === 'school' && <KidSchoolTab />}
                        {kidTab === 'note' && <KidNoteMsgTab />}
                        {kidTab === 'docs' && <KidDocsTab />}
                      </SwipeableTabScaffold>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Hardware Digital Twin Column */}
        {effectiveViewMode !== 'app' && <HardwareDigitalTwin />}
      </main>

      <GuideAndTestsModal open={docsModalOpen} onClose={() => setDocsModalOpen(false)} />
      <OfflineIndicator />
    </div>
  );
}
