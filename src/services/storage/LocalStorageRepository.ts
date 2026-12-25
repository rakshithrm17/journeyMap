import type { IStorageRepository } from '../../core';
import { Logger } from '../../utils/logger';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class LocalStorageRepository<T> implements IStorageRepository<T> {
  private readonly logger = new Logger('LocalStorageRepo');
  private readonly storage: StorageLike | null;

  public constructor(storage?: StorageLike | null) {
    this.storage =
      storage !== undefined
        ? storage
        : typeof globalThis.localStorage !== 'undefined'
          ? globalThis.localStorage
          : null;
  }

  public save(key: string, data: T): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(key, JSON.stringify(data));
    } catch (error) {
      this.logger.warn(`Failed to persist key "${key}"`, error);
    }
  }

  public load(key: string): T | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch (error) {
      this.logger.warn(`Failed to parse stored key "${key}"`, error);
      return null;
    }
  }

  public remove(key: string): void {
    if (!this.storage) return;
    try {
      this.storage.removeItem(key);
    } catch (error) {
      this.logger.warn(`Failed to remove key "${key}"`, error);
    }
  }
}
