import { LocalStorageRepository, type StorageLike } from '../storage/LocalStorageRepository';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'journeyMap.theme';

export class ThemeService {
  private readonly repo: LocalStorageRepository<ThemeMode>;

  public constructor(storage?: StorageLike | null) {
    this.repo = new LocalStorageRepository<ThemeMode>(storage);
  }

  public getInitialTheme(): ThemeMode {
    const saved = this.repo.load(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
    if (
      typeof globalThis.matchMedia === 'function' &&
      globalThis.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
    return 'light';
  }

  public applyTheme(theme: ThemeMode): void {
    this.repo.save(THEME_STORAGE_KEY, theme);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }

  public toggle(current: ThemeMode): ThemeMode {
    const next: ThemeMode = current === 'light' ? 'dark' : 'light';
    this.applyTheme(next);
    return next;
  }
}
