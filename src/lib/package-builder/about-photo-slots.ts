import type { GalleryItem } from './brochure-defaults';

export const ABOUT_PHOTO_SLOT_IDS = [
  'slot-1',
  'slot-2',
  'slot-3',
  'slot-4',
  'slot-5',
  'slot-6',
] as const;

export const MAX_ABOUT_PHOTO_BYTES = 8 * 1024 * 1024;

export type AboutPhotoSlotId = (typeof ABOUT_PHOTO_SLOT_IDS)[number];
export type AboutPhotoSlotStatus = 'empty' | 'uploading' | 'active';

export type SharedAboutPhotoState = {
  photos: GalleryItem[];
  slots: Record<AboutPhotoSlotId, AboutPhotoSlotStatus>;
  cleanupPendingCount: number;
};

export function isAboutPhotoSlotId(value: unknown): value is AboutPhotoSlotId {
  return typeof value === 'string'
    && ABOUT_PHOTO_SLOT_IDS.some((slotId) => slotId === value);
}

export function getAboutPhotoSlotUrl(
  slotId: AboutPhotoSlotId,
  version: string | number,
): string {
  return `/api/about-us-contact/images/${slotId}?v=${encodeURIComponent(String(version))}`;
}

export function emptySharedAboutPhotoState(): SharedAboutPhotoState {
  return {
    photos: [],
    slots: {
      'slot-1': 'empty',
      'slot-2': 'empty',
      'slot-3': 'empty',
      'slot-4': 'empty',
      'slot-5': 'empty',
      'slot-6': 'empty',
    },
    cleanupPendingCount: 0,
  };
}

export function isSharedAboutPhotoState(value: unknown): value is SharedAboutPhotoState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<SharedAboutPhotoState>;
  if (
    !Array.isArray(state.photos)
    || state.photos.length > ABOUT_PHOTO_SLOT_IDS.length
    || !state.slots
    || typeof state.slots !== 'object'
  ) {
    return false;
  }
  if (!Number.isInteger(state.cleanupPendingCount) || (state.cleanupPendingCount ?? -1) < 0) return false;

  if (!ABOUT_PHOTO_SLOT_IDS.every((slotId) => {
    const status = state.slots?.[slotId];
    return status === 'empty' || status === 'uploading' || status === 'active';
  })) {
    return false;
  }

  const validPhotos = state.photos.every((photo) => (
    Boolean(photo)
    && isAboutPhotoSlotId(photo.id)
    && typeof photo.img === 'string'
    && photo.img.startsWith(`/api/about-us-contact/images/${photo.id}?v=`)
  ));
  return validPhotos && new Set(state.photos.map((photo) => photo.id)).size === state.photos.length;
}
