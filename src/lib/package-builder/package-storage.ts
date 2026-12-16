import { type BrochureData } from '@/lib/package-builder/brochure-defaults';

export const PACKAGES_STORAGE_KEY = 'adn_brochure_packages_v1';
export const LEGACY_DRAFT_STORAGE_KEY = 'adn_brochure_v1';

export type SavedBrochurePackage = {
  id: string;
  data: BrochureData;
  createdAt: string;
  updatedAt: string;
};

export function generatePackageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pkg_${crypto.randomUUID()}`;
  }
  return `pkg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getPackageDisplayName(data: BrochureData): string {
  const customPriceHeading = data.priceHeading?.trim();
  if (customPriceHeading) return customPriceHeading;
  const dest = data.cover.destination?.trim();
  const sub = data.cover.subtitle?.trim();
  if (dest && sub) return `${dest} ${sub}`;
  if (dest) return dest;
  return 'Untitled Package';
}

export function getPackageDurationLabel(data: BrochureData): string {
  const nights = String(data.cover.nights ?? '').trim();
  const days = String(data.cover.days ?? '').trim();
  if (!nights && !days) return '—';
  if (nights && days) return `${nights}N / ${days}D`;
  return nights ? `${nights} Nights` : `${days} Days`;
}

export function getPackageBasePrice(data: BrochureData): string {
  const firstRate = data.priceRows?.[0]?.rate?.trim();
  return firstRate || '—';
}

function readRawList(): SavedBrochurePackage[] {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(PACKAGES_STORAGE_KEY);
  if (raw) {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is SavedBrochurePackage =>
          Boolean(item && typeof item === 'object' && typeof item.id === 'string' && item.data),
      );
    }
    return [];
  }

  // Backward compatibility: import legacy single-package draft if present
  const legacyRaw =
    window.localStorage.getItem(LEGACY_DRAFT_STORAGE_KEY) ||
    window.sessionStorage.getItem(LEGACY_DRAFT_STORAGE_KEY);
  if (legacyRaw) {
    try {
      const legacyData = JSON.parse(legacyRaw) as BrochureData;
      if (legacyData && typeof legacyData === 'object' && legacyData.cover) {
        const now = new Date().toISOString();
        const migrated: SavedBrochurePackage[] = [
          {
            id: generatePackageId(),
            data: legacyData,
            createdAt: now,
            updatedAt: now,
          },
        ];
        window.localStorage.setItem(PACKAGES_STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    } catch {
      // ignore invalid legacy JSON
    }
  }

  return [];
}

function writeRawList(list: SavedBrochurePackage[]): void {
  window.localStorage.setItem(PACKAGES_STORAGE_KEY, JSON.stringify(list));
}

export function listSavedPackages(): SavedBrochurePackage[] {
  const list = readRawList();
  return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getSavedPackageById(id: string): SavedBrochurePackage | null {
  const list = readRawList();
  return list.find((item) => item.id === id) ?? null;
}

export function createSavedPackage(data: BrochureData): SavedBrochurePackage {
  const list = readRawList();
  const now = new Date().toISOString();
  const record: SavedBrochurePackage = {
    id: generatePackageId(),
    data: structuredClone(data),
    createdAt: now,
    updatedAt: now,
  };
  writeRawList([record, ...list]);
  return record;
}

export function updateSavedPackage(id: string, data: BrochureData): SavedBrochurePackage {
  const list = readRawList();
  const idx = list.findIndex((item) => item.id === id);
  if (idx === -1) {
    throw new Error('Package record not found. It may have been deleted.');
  }
  const existing = list[idx];
  const updated: SavedBrochurePackage = {
    ...existing,
    id: existing.id,
    data: structuredClone(data),
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  };
  const next = [...list];
  next[idx] = updated;
  writeRawList(next);
  return updated;
}

export function deleteSavedPackage(id: string): void {
  const list = readRawList();
  writeRawList(list.filter((item) => item.id !== id));
}
