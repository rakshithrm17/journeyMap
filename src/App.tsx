import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Journey,
  type JourneyJSON,
  OutputMode,
  YearRecap,
  type YearRecapJSON,
} from './core';
import {
  LocalStorageRepository,
  OsrmRouteService,
  PhotoThumbnailProcessor,
  PhotonGeocoderService,
  ThemeService,
  type ThemeMode,
} from './services';
import { ThemeToggle } from './components/common/ThemeToggle';
import { HomePage } from './pages/HomePage';
import { BuilderPage } from './pages/BuilderPage';
import { RecapBuilderPage } from './pages/RecapBuilderPage';

const DRAFT_STORAGE_KEY = 'journeyMap.activeDraft';
const RECAP_STORAGE_KEY = 'journeyMap.activeRecap';

type AppView = 'home' | 'builder' | 'recap';

export function App() {
  const themeService = useMemo(() => new ThemeService(), []);
  const storageRepo = useMemo(() => new LocalStorageRepository<JourneyJSON>(), []);
  const recapRepo = useMemo(() => new LocalStorageRepository<YearRecapJSON>(), []);
  const geocoder = useMemo(() => new PhotonGeocoderService(), []);
  const routeProvider = useMemo(() => new OsrmRouteService(), []);
  const photoProcessor = useMemo(() => new PhotoThumbnailProcessor(), []);

  const [theme, setTheme] = useState<ThemeMode>(() => themeService.getInitialTheme());
  const [view, setView] = useState<AppView>('home');
  const [revision, setRevision] = useState(0);

  const journeyRef = useRef<Journey>(
    (() => {
      const saved = storageRepo.load(DRAFT_STORAGE_KEY);
      if (saved) {
        try {
          return Journey.fromJSON(saved);
        } catch {
          return new Journey({ outputMode: OutputMode.VIDEO });
        }
      }
      return new Journey({ outputMode: OutputMode.VIDEO });
    })(),
  );

  const recapRef = useRef<YearRecap>(
    (() => {
      const saved = recapRepo.load(RECAP_STORAGE_KEY);
      if (saved) {
        try {
          return YearRecap.fromJSON(saved);
        } catch {
          return new YearRecap();
        }
      }
      return new YearRecap();
    })(),
  );

  useEffect(() => {
    themeService.applyTheme(theme);
  }, [themeService, theme]);

  const handleMutateJourney = () => {
    storageRepo.save(DRAFT_STORAGE_KEY, journeyRef.current.toJSON());
    setRevision((prev) => prev + 1);
  };

  const handleMutateRecap = () => {
    recapRepo.save(RECAP_STORAGE_KEY, recapRef.current.toJSON());
    setRevision((prev) => prev + 1);
  };

  const handleSelectMode = (mode: OutputMode) => {
    journeyRef.current = new Journey({
      outputMode: mode,
      defaultVehicle: journeyRef.current.defaultVehicle,
    });
    handleMutateJourney();
    setView('builder');
  };

  return (
    <>
      <header className="app-header">
        <button type="button" className="brand-btn" onClick={() => setView('home')}>
          <span className="brand-badge" aria-hidden="true">
            ✈
          </span>
          <span>journeyMap</span>
        </button>

        <div className="header-actions">
          <ThemeToggle
            theme={theme}
            onToggle={() => setTheme((current) => themeService.toggle(current))}
          />
        </div>
      </header>

      {view === 'home' && (
        <HomePage
          onSelectMode={handleSelectMode}
          onSelectRecap={() => setView('recap')}
        />
      )}

      {view === 'builder' && (
        <BuilderPage
          journey={journeyRef.current}
          revision={revision}
          isDarkTheme={theme === 'dark'}
          geocoder={geocoder}
          routeProvider={routeProvider}
          photoProcessor={photoProcessor}
          onMutate={handleMutateJourney}
          onBackHome={() => setView('home')}
        />
      )}

      {view === 'recap' && (
        <RecapBuilderPage
          recap={recapRef.current}
          revision={revision}
          isDarkTheme={theme === 'dark'}
          geocoder={geocoder}
          routeProvider={routeProvider}
          photoProcessor={photoProcessor}
          onMutate={handleMutateRecap}
          onBackHome={() => setView('home')}
        />
      )}
    </>
  );
}
