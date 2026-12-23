// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_VAULTS_PAGE_SIZE,
  DEFAULT_VALIDATION_HISTORY_PAGE_SIZE,
  VAULTS_PAGE_SIZE_OPTIONS,
  VAULTS_PAGE_SIZE_STORAGE_KEY,
  VALIDATION_HISTORY_PAGE_SIZE_OPTIONS,
  VALIDATION_HISTORY_PAGE_SIZE_STORAGE_KEY,
  isValidationHistoryPageSize,
  isVaultsPageSize,
  persistVaultsPageSize,
  persistValidationHistoryPageSize,
  readVaultsPageSize,
  readValidationHistoryPageSize,
} from '../pageSizePref';

describe('pageSizePref', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('accepts only supported validation history page sizes', () => {
    expect(VALIDATION_HISTORY_PAGE_SIZE_OPTIONS).toEqual([10, 25, 50]);
    expect(isValidationHistoryPageSize(10)).toBe(true);
    expect(isValidationHistoryPageSize(25)).toBe(true);
    expect(isValidationHistoryPageSize(50)).toBe(true);
    expect(isValidationHistoryPageSize(5)).toBe(false);
  });

  it('reads the default size when storage is empty', () => {
    expect(readValidationHistoryPageSize()).toBe(DEFAULT_VALIDATION_HISTORY_PAGE_SIZE);
  });

  it('reads a valid stored page size', () => {
    window.localStorage.setItem(VALIDATION_HISTORY_PAGE_SIZE_STORAGE_KEY, '25');

    expect(readValidationHistoryPageSize()).toBe(25);
  });

  it('falls back to the default for invalid stored values', () => {
    window.localStorage.setItem(VALIDATION_HISTORY_PAGE_SIZE_STORAGE_KEY, '999');

    expect(readValidationHistoryPageSize()).toBe(DEFAULT_VALIDATION_HISTORY_PAGE_SIZE);
  });

  it('persists valid page sizes', () => {
    expect(persistValidationHistoryPageSize(50)).toBe(50);
    expect(window.localStorage.getItem(VALIDATION_HISTORY_PAGE_SIZE_STORAGE_KEY)).toBe('50');
  });

  it('normalizes invalid persisted values to the default', () => {
    expect(persistValidationHistoryPageSize(7)).toBe(DEFAULT_VALIDATION_HISTORY_PAGE_SIZE);
    expect(window.localStorage.getItem(VALIDATION_HISTORY_PAGE_SIZE_STORAGE_KEY)).toBe('10');
  });

  it('handles storage read failures', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(readValidationHistoryPageSize()).toBe(DEFAULT_VALIDATION_HISTORY_PAGE_SIZE);
  });

  it('handles storage write failures', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(persistValidationHistoryPageSize(25)).toBe(25);
  });

  it('accepts only supported vaults page sizes', () => {
    expect(VAULTS_PAGE_SIZE_OPTIONS).toEqual([12, 24, 48]);
    expect(DEFAULT_VAULTS_PAGE_SIZE).toBe(12);
    expect(isVaultsPageSize(12)).toBe(true);
    expect(isVaultsPageSize(24)).toBe(true);
    expect(isVaultsPageSize(48)).toBe(true);
    expect(isVaultsPageSize(13)).toBe(false);
  });

  it('reads the default vaults page size when storage is empty', () => {
    expect(readVaultsPageSize()).toBe(12);
  });

  it('reads a valid stored vaults page size', () => {
    window.localStorage.setItem(VAULTS_PAGE_SIZE_STORAGE_KEY, '24');

    expect(readVaultsPageSize()).toBe(24);
  });

  it('falls back to 12 for invalid stored vaults page sizes', () => {
    window.localStorage.setItem(VAULTS_PAGE_SIZE_STORAGE_KEY, '13');

    expect(readVaultsPageSize()).toBe(12);
  });

  it('persists valid vaults page sizes', () => {
    expect(persistVaultsPageSize(48)).toBe(48);
    expect(window.localStorage.getItem(VAULTS_PAGE_SIZE_STORAGE_KEY)).toBe('48');
  });

  it('normalizes invalid persisted vaults page sizes to 12', () => {
    expect(persistVaultsPageSize(13)).toBe(12);
    expect(window.localStorage.getItem(VAULTS_PAGE_SIZE_STORAGE_KEY)).toBe('12');
  });

  it('handles vaults storage failures', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readVaultsPageSize()).toBe(12);

    vi.restoreAllMocks();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(persistVaultsPageSize(24)).toBe(24);
  });
});
