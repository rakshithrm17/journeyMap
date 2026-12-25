import { useEffect, useMemo, useRef, useState } from 'react';
import { Journey, type JourneyJSON, OutputMode } from './core';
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

const DRAFT_STORAGE_KEY = 'journeyMap.activeDraft';

export function App() {
  const themeService = useMemo(() => new ThemeService(), []);
  const storageRepo = useMemo(() => new LocalStorageRepository<JourneyJSON>(), []);
  const geocoder = useMemo(() => new PhotonGeocoderService(), []);
  const routeProvider = useMemo(() => new OsrmRouteService(), []);
  const photoProcessor = useMemo(() => new PhotoThumbnailProcessor(), []);

  const [theme, setTheme] = useState<ThemeMode>(() => themeService.getInitialTheme());
  const [view, setView] = useState<'home' | 'builder'>('home');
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

  useEffect(() => {
    themeService.applyTheme(theme);
  }, [themeService, theme]);

  const handleMutate = () => {
    storageRepo.save(DRAFT_STORAGE_KEY, journeyRef.current.toJSON());
    setRevision((prev) => prev + 1);
  };

  const handleSelectMode = (mode: OutputMode) => {
    const fresh = new Journey({
      outputMode: mode,
      defaultVehicle: journeyRef.current.defaultVehicle,
    });
    journeyRef.current = fresh;
    handleMutate();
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

      {view === 'home' ? (
        <HomePage onSelectMode={handleSelectMode} />
      ) : (
        <BuilderPage
          journey={journeyRef.current}
          revision={revision}
          isDarkTheme={theme === 'dark'}
          geocoder={geocoder}
          routeProvider={routeProvider}
          photoProcessor={photoProcessor}
          onMutate={handleMutate}
          onBackHome={() => setView('home')}
        />
      )}
    </>
  );
}
