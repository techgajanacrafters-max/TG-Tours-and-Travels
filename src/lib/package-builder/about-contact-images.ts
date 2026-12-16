import 'server-only';
import { randomUUID } from 'node:crypto';
import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type DocumentSnapshot,
  type Transaction,
} from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { COL, auditEntry } from '@/lib/firestore/helpers';
import {
  ABOUT_PHOTO_SLOT_IDS,
  MAX_ABOUT_PHOTO_BYTES,
  getAboutPhotoSlotUrl,
  isAboutPhotoSlotId,
  type AboutPhotoSlotId,
  type SharedAboutPhotoState,
} from '@/lib/package-builder/about-photo-slots';
import type { GalleryItem } from '@/lib/package-builder/brochure-defaults';
import type { SessionUser } from '@/types/roles';
import {
  ABOUT_PHOTO_CONTENT_TYPES,
  createAboutPhotoObjectKey,
  deleteAboutPhotoObject,
  getAboutPhotoObject,
  isAboutPhotoObjectKey,
  putAboutPhotoObject,
} from '@/lib/r2/about-us-contact-storage';

const SHARED_COLLECTION = 'aboutUsContactPhotos';
const SHARED_DOCUMENT_ID = 'shared';
const RESERVATION_TTL_MS = 15 * 60 * 1000;

type StoredPhoto = {
  objectKey: string;
  contentType: string;
  fileName: string;
  size: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
  updatedBy: string;
};

type SlotReservation = {
  operationId: string;
  operation: 'add' | 'replace';
  objectKey: string;
  contentType: string;
  fileName: string;
  size: number;
  createdAt: Timestamp;
  createdBy: string;
};

type CleanupRecord = {
  slotId: AboutPhotoSlotId;
  objectKey: string;
  queuedAt: Timestamp;
};

type StoreState = {
  slots: Record<AboutPhotoSlotId, StoredPhoto | null>;
  reservations: Partial<Record<AboutPhotoSlotId, SlotReservation>>;
  cleanupPending: CleanupRecord[];
  createdAt?: Timestamp;
};

export class AboutContactImageError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'AboutContactImageError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function emptySlots(): StoreState['slots'] {
  return {
    'slot-1': null,
    'slot-2': null,
    'slot-3': null,
    'slot-4': null,
    'slot-5': null,
    'slot-6': null,
  };
}

function emptyState(): StoreState {
  return { slots: emptySlots(), reservations: {}, cleanupPending: [] };
}

function assertSlotId(slotId: string): AboutPhotoSlotId {
  if (!isAboutPhotoSlotId(slotId)) {
    throw new AboutContactImageError('Invalid About Us photo slot.', 400);
  }
  return slotId;
}

function readStoredPhoto(
  value: unknown,
  namespace: string,
  slotId: AboutPhotoSlotId,
): StoredPhoto {
  if (!isRecord(value)) {
    throw new AboutContactImageError('The shared About Us photo record is invalid.', 500);
  }
  const size = value.size;
  if (
    !isAboutPhotoObjectKey(namespace, slotId, value.objectKey)
    || typeof value.contentType !== 'string'
    || !ABOUT_PHOTO_CONTENT_TYPES.has(value.contentType)
    || typeof value.fileName !== 'string'
    || typeof size !== 'number'
    || !Number.isInteger(size)
    || size < 1
    || size > MAX_ABOUT_PHOTO_BYTES
    || !(value.createdAt instanceof Timestamp)
    || !(value.updatedAt instanceof Timestamp)
    || typeof value.createdBy !== 'string'
    || typeof value.updatedBy !== 'string'
  ) {
    throw new AboutContactImageError('The shared About Us photo metadata is invalid.', 500);
  }
  return {
    objectKey: value.objectKey,
    contentType: value.contentType,
    fileName: value.fileName,
    size,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    createdBy: value.createdBy,
    updatedBy: value.updatedBy,
  };
}

function readReservation(
  value: unknown,
  namespace: string,
  slotId: AboutPhotoSlotId,
): SlotReservation {
  if (!isRecord(value)) {
    throw new AboutContactImageError('The shared About Us photo reservation is invalid.', 500);
  }
  const size = value.size;
  if (
    typeof value.operationId !== 'string'
    || (value.operation !== 'add' && value.operation !== 'replace')
    || !isAboutPhotoObjectKey(namespace, slotId, value.objectKey)
    || typeof value.contentType !== 'string'
    || !ABOUT_PHOTO_CONTENT_TYPES.has(value.contentType)
    || typeof value.fileName !== 'string'
    || typeof size !== 'number'
    || !Number.isInteger(size)
    || size < 1
    || size > MAX_ABOUT_PHOTO_BYTES
    || !(value.createdAt instanceof Timestamp)
    || typeof value.createdBy !== 'string'
  ) {
    throw new AboutContactImageError('The shared About Us photo reservation metadata is invalid.', 500);
  }
  return {
    operationId: value.operationId,
    operation: value.operation,
    objectKey: value.objectKey,
    contentType: value.contentType,
    fileName: value.fileName,
    size,
    createdAt: value.createdAt,
    createdBy: value.createdBy,
  };
}

function readStoreSnapshot(
  snapshot: DocumentSnapshot,
  namespace: string,
): StoreState {
  if (!snapshot.exists) return emptyState();

  const data = snapshot.data();
  const rawSlots = data?.slots;
  const rawReservations = data?.reservations;
  const rawCleanup = data?.cleanupPending;
  if (
    (rawSlots !== undefined && !isRecord(rawSlots))
    || (rawReservations !== undefined && !isRecord(rawReservations))
    || (rawCleanup !== undefined && !Array.isArray(rawCleanup))
  ) {
    throw new AboutContactImageError('The shared About Us photo document is invalid.', 500);
  }

  const slotData = isRecord(rawSlots) ? rawSlots : {};
  const reservationData = isRecord(rawReservations) ? rawReservations : {};
  if (
    Object.keys(slotData).some((key) => !isAboutPhotoSlotId(key))
    || Object.keys(reservationData).some((key) => !isAboutPhotoSlotId(key))
  ) {
    throw new AboutContactImageError('The shared About Us photo document contains an unknown slot.', 500);
  }

  const state = emptyState();
  for (const slotId of ABOUT_PHOTO_SLOT_IDS) {
    const storedPhoto = slotData[slotId];
    if (storedPhoto !== undefined && storedPhoto !== null) {
      state.slots[slotId] = readStoredPhoto(storedPhoto, namespace, slotId);
    }

    const reservation = reservationData[slotId];
    if (reservation !== undefined) {
      state.reservations[slotId] = readReservation(reservation, namespace, slotId);
    }
  }

  state.cleanupPending = (Array.isArray(rawCleanup) ? rawCleanup : []).map((value) => {
    if (!isRecord(value) || !isAboutPhotoSlotId(value.slotId)) {
      throw new AboutContactImageError('The shared About Us photo cleanup list is invalid.', 500);
    }
    const slotId = value.slotId;
    if (!isAboutPhotoObjectKey(namespace, slotId, value.objectKey)) {
      throw new AboutContactImageError('The shared About Us photo cleanup key is invalid.', 500);
    }
    return {
      slotId,
      objectKey: value.objectKey,
      queuedAt: value.queuedAt instanceof Timestamp ? value.queuedAt : Timestamp.now(),
    };
  });
  state.createdAt = data?.createdAt instanceof Timestamp ? data.createdAt : undefined;
  return state;
}

function serializeState(
  transaction: Transaction,
  reference: DocumentReference,
  state: StoreState,
  user: SessionUser,
): void {
  transaction.set(reference, {
    slots: state.slots,
    reservations: state.reservations,
    cleanupPending: state.cleanupPending,
    createdAt: state.createdAt ?? FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: user.uid,
  });
}

function toClientState(state: StoreState): SharedAboutPhotoState {
  const photos: GalleryItem[] = [];
  const slots: SharedAboutPhotoState['slots'] = {
    'slot-1': 'empty',
    'slot-2': 'empty',
    'slot-3': 'empty',
    'slot-4': 'empty',
    'slot-5': 'empty',
    'slot-6': 'empty',
  };

  for (const slotId of ABOUT_PHOTO_SLOT_IDS) {
    const photo = state.slots[slotId];
    const reservation = state.reservations[slotId];
    slots[slotId] = reservation ? 'uploading' : photo ? 'active' : 'empty';
    if (!photo) continue;

    const version = photo.updatedAt.toMillis();
    photos.push({
      id: slotId,
      img: getAboutPhotoSlotUrl(slotId, `${version}-${photo.objectKey}`),
      name: photo.fileName,
    });
  }

  return {
    photos,
    slots,
    cleanupPendingCount: state.cleanupPending.length,
  };
}

function safeFileName(fileName: string): string {
  const name = fileName
    .normalize('NFKC')
    .replace(/[\\/\u0000-\u001f\u007f]/g, '_')
    .trim()
    .slice(0, 120);
  return name || 'image';
}

function hasValidImageSignature(bytes: Uint8Array, contentType: string): boolean {
  if (contentType === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (contentType === 'image/png') {
    return bytes.length >= 8
      && bytes[0] === 0x89
      && bytes[1] === 0x50
      && bytes[2] === 0x4e
      && bytes[3] === 0x47
      && bytes[4] === 0x0d
      && bytes[5] === 0x0a
      && bytes[6] === 0x1a
      && bytes[7] === 0x0a;
  }
  return contentType === 'image/webp'
    && bytes.length >= 12
    && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
    && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
}

export function validateAboutContactImage(bytes: Uint8Array, contentType: string): void {
  if (!ABOUT_PHOTO_CONTENT_TYPES.has(contentType)) {
    throw new AboutContactImageError('Use a JPG, PNG, or WebP image.', 415);
  }
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_ABOUT_PHOTO_BYTES) {
    throw new AboutContactImageError('Image must be no larger than 8 MB.', 413);
  }
  if (!hasValidImageSignature(bytes, contentType)) {
    throw new AboutContactImageError('The selected file does not match its image type.', 415);
  }
}

export const sharedAboutPhotoReference = adminDb
  .collection(SHARED_COLLECTION)
  .doc(SHARED_DOCUMENT_ID);

export function createAboutContactImageStore(reference: DocumentReference) {
  const namespace = reference.id;

  function readSnapshot(snapshot: DocumentSnapshot): StoreState {
    return readStoreSnapshot(snapshot, namespace);
  }

  async function getState(): Promise<SharedAboutPhotoState> {
    return toClientState(readSnapshot(await reference.get()));
  }

  async function save(transaction: Transaction, state: StoreState, user: SessionUser): Promise<void> {
    serializeState(transaction, reference, state, user);
  }

  function queueCleanup(state: StoreState, slotId: AboutPhotoSlotId, objectKey: string): void {
    if (!state.cleanupPending.some((entry) => entry.objectKey === objectKey)) {
      state.cleanupPending.push({ slotId, objectKey, queuedAt: Timestamp.now() });
    }
  }

  async function clearReservation(
    slotId: AboutPhotoSlotId,
    operationId: string,
    objectKey: string,
    user: SessionUser,
    cleanupNeeded: boolean,
  ): Promise<void> {
    await adminDb.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(reference);
      const state = readSnapshot(snapshot);
      const reservation = state.reservations[slotId];
      if (reservation?.operationId !== operationId) return;
      delete state.reservations[slotId];
      if (cleanupNeeded) queueCleanup(state, slotId, objectKey);
      await save(transaction, state, user);
    });
  }

  async function reserveSlot(
    slotId: AboutPhotoSlotId,
    operation: 'add' | 'replace',
    operationId: string,
    objectKey: string,
    contentType: string,
    fileName: string,
    size: number,
    user: SessionUser,
  ): Promise<void> {
    await adminDb.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(reference);
      const state = readSnapshot(snapshot);
      const now = Date.now();

      for (const reservedSlotId of ABOUT_PHOTO_SLOT_IDS) {
        const reservation = state.reservations[reservedSlotId];
        if (reservation && now - reservation.createdAt.toMillis() > RESERVATION_TTL_MS) {
          delete state.reservations[reservedSlotId];
          queueCleanup(state, reservedSlotId, reservation.objectKey);
        }
      }

      if (state.reservations[slotId]) {
        throw new AboutContactImageError('This image slot is already being changed. Try again shortly.', 409);
      }

      const currentPhoto = state.slots[slotId];
      if (operation === 'add' && currentPhoto) {
        throw new AboutContactImageError('This shared image slot is already filled.', 409);
      }
      if (operation === 'replace' && !currentPhoto) {
        throw new AboutContactImageError('This shared image slot is empty. Add an image instead.', 409);
      }

      const occupiedSlots = ABOUT_PHOTO_SLOT_IDS.filter(
        (id) => state.slots[id] !== null || state.reservations[id] !== undefined,
      ).length;
      if (operation === 'add' && occupiedSlots >= ABOUT_PHOTO_SLOT_IDS.length) {
        throw new AboutContactImageError('All six shared image slots are occupied.', 409);
      }

      state.reservations[slotId] = {
        operationId,
        operation,
        objectKey,
        contentType,
        fileName,
        size,
        createdAt: Timestamp.now(),
        createdBy: user.uid,
      };
      await save(transaction, state, user);
    });
  }

  async function processCleanupQueue(user: SessionUser): Promise<boolean> {
    const initialState = readSnapshot(await reference.get());
    for (const item of initialState.cleanupPending) {
      try {
        const currentState = readSnapshot(await reference.get());
        const stillReferenced = ABOUT_PHOTO_SLOT_IDS.some((slotId) => (
          currentState.slots[slotId]?.objectKey === item.objectKey
          || currentState.reservations[slotId]?.objectKey === item.objectKey
        ));
        if (stillReferenced) {
          throw new Error('Cleanup key is still referenced by an active slot.');
        }

        await deleteAboutPhotoObject(item.objectKey);
        await adminDb.runTransaction(async (transaction) => {
          const snapshot = await transaction.get(reference);
          const state = readSnapshot(snapshot);
          state.cleanupPending = state.cleanupPending.filter(
            (pending) => pending.objectKey !== item.objectKey,
          );
          await save(transaction, state, user);
        });
      } catch (error) {
        console.error(
          'About Us photo cleanup is pending:',
          item.objectKey,
          error instanceof Error ? error.message : 'Unknown cleanup error',
        );
      }
    }
    return readSnapshot(await reference.get()).cleanupPending.length > 0;
  }

  async function cleanupAfterCommit(user: SessionUser): Promise<boolean> {
    try {
      return await processCleanupQueue(user);
    } catch (error) {
      console.error(
        'The About Us photo change was committed, but R2 cleanup status could not be checked:',
        error instanceof Error ? error.message : 'Unknown cleanup error',
      );
      return true;
    }
  }

  async function addOrReplace(
    rawSlotId: string,
    operation: 'add' | 'replace',
    bytes: Buffer,
    contentType: string,
    fileName: string,
    user: SessionUser,
  ): Promise<{ cleanupPending: boolean }> {
    const slotId = assertSlotId(rawSlotId);
    validateAboutContactImage(bytes, contentType);
    const safeName = safeFileName(fileName);
    const objectKey = createAboutPhotoObjectKey(namespace, slotId, contentType);
    const operationId = randomUUID();

    await reserveSlot(
      slotId,
      operation,
      operationId,
      objectKey,
      contentType,
      safeName,
      bytes.byteLength,
      user,
    );

    try {
      await putAboutPhotoObject(objectKey, bytes, contentType);
      const uploadedBytes = await getAboutPhotoObject(objectKey);
      if (
        uploadedBytes.byteLength !== bytes.byteLength
        || Buffer.compare(Buffer.from(uploadedBytes), bytes) !== 0
        || !hasValidImageSignature(uploadedBytes, contentType)
      ) {
        throw new Error('R2 upload verification did not match the selected image.');
      }
    } catch (error) {
      let cleanupFailed = false;
      try {
        await deleteAboutPhotoObject(objectKey);
      } catch (cleanupError) {
        cleanupFailed = true;
        console.error(
          'Could not remove an uncommitted About Us image:',
          objectKey,
          cleanupError instanceof Error ? cleanupError.message : 'Unknown storage error',
        );
      }
      try {
        await clearReservation(slotId, operationId, objectKey, user, cleanupFailed);
      } catch (reservationError) {
        console.error(
          'Could not clear the About Us photo reservation:',
          slotId,
          reservationError instanceof Error ? reservationError.message : 'Unknown Firestore error',
        );
      }
      console.error(
        'About Us image upload/verification failed:',
        error instanceof Error ? error.message : 'Unknown storage error',
      );
      throw new AboutContactImageError(
        cleanupFailed
          ? 'Image upload failed and R2 cleanup is pending. The previous shared image was preserved.'
          : 'Image upload or verification failed. The previous shared image was preserved.',
        502,
      );
    }

    try {
      await adminDb.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(reference);
        const state = readSnapshot(snapshot);
        const reservation = state.reservations[slotId];
        if (
          reservation?.operationId !== operationId
          || reservation.objectKey !== objectKey
        ) {
          throw new AboutContactImageError('The image slot changed during upload. Refresh and retry.', 409);
        }

        const previousPhoto = state.slots[slotId];
        if (operation === 'add' && previousPhoto) {
          throw new AboutContactImageError('This shared image slot is already filled.', 409);
        }
        if (operation === 'replace' && !previousPhoto) {
          throw new AboutContactImageError('This shared image slot is empty. Add an image instead.', 409);
        }

        const now = Timestamp.now();
        state.slots[slotId] = {
          objectKey,
          contentType,
          fileName: safeName,
          size: bytes.byteLength,
          createdAt: now,
          updatedAt: now,
          createdBy: user.uid,
          updatedBy: user.uid,
        };
        delete state.reservations[slotId];
        if (previousPhoto) queueCleanup(state, slotId, previousPhoto.objectKey);
        await save(transaction, state, user);
        transaction.set(
          adminDb.collection(COL.auditLogs).doc(),
          auditEntry(
            user,
            `about_us_contact_photo.${operation}`,
            'aboutUsContactPhotos',
            reference.id,
            { slotId },
          ),
        );
      });
    } catch (error) {
      let latestState: StoreState;
      try {
        latestState = readSnapshot(await reference.get());
      } catch (verificationError) {
        console.error(
          'Could not confirm About Us image metadata after a Firestore error:',
          objectKey,
          verificationError instanceof Error ? verificationError.message : 'Unknown Firestore error',
        );
        throw new AboutContactImageError(
          'The Firestore save result is uncertain. Keep this editor open and verify the shared slot before retrying.',
          503,
        );
      }

      if (latestState.slots[slotId]?.objectKey !== objectKey) {
        let cleanupFailed = false;
        try {
          await deleteAboutPhotoObject(objectKey);
        } catch (cleanupError) {
          cleanupFailed = true;
          console.error(
            'Could not clean up an uncommitted About Us image:',
            objectKey,
            cleanupError instanceof Error ? cleanupError.message : 'Unknown storage error',
          );
        }
        try {
          await clearReservation(slotId, operationId, objectKey, user, cleanupFailed);
        } catch (reservationError) {
          console.error(
            'Could not clear an uncommitted About Us photo reservation:',
            slotId,
            reservationError instanceof Error ? reservationError.message : 'Unknown Firestore error',
          );
        }
        if (error instanceof AboutContactImageError && !cleanupFailed) throw error;
        throw new AboutContactImageError(
          cleanupFailed
            ? 'The shared image reference could not be saved and R2 cleanup is pending.'
            : 'The shared image reference could not be saved. The previous image was preserved.',
          500,
        );
      }
      console.warn('Confirmed About Us image metadata after an uncertain Firestore response:', objectKey);
    }

    return { cleanupPending: await cleanupAfterCommit(user) };
  }

  async function remove(
    rawSlotId: string,
    user: SessionUser,
  ): Promise<{ cleanupPending: boolean }> {
    const slotId = assertSlotId(rawSlotId);
    try {
      await adminDb.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(reference);
        const state = readSnapshot(snapshot);
        if (state.reservations[slotId]) {
          throw new AboutContactImageError('This image slot is being changed. Try removal again shortly.', 409);
        }
        const photo = state.slots[slotId];
        if (!photo) {
          throw new AboutContactImageError('The shared image slot is already empty.', 404);
        }

        state.slots[slotId] = null;
        queueCleanup(state, slotId, photo.objectKey);
        await save(transaction, state, user);
        transaction.set(
          adminDb.collection(COL.auditLogs).doc(),
          auditEntry(
            user,
            'about_us_contact_photo.remove',
            'aboutUsContactPhotos',
            reference.id,
            { slotId },
          ),
        );
      });
    } catch (error) {
      if (error instanceof AboutContactImageError) throw error;
      try {
        const latestState = readSnapshot(await reference.get());
        if (latestState.slots[slotId] !== null) throw error;
      } catch (verificationError) {
        if (verificationError === error) throw error;
        console.error(
          'Could not confirm About Us image removal:',
          slotId,
          verificationError instanceof Error ? verificationError.message : 'Unknown Firestore error',
        );
        throw new AboutContactImageError(
          'The image removal result is uncertain. Refresh and verify the shared slot.',
          503,
        );
      }
      console.warn('Confirmed About Us image removal after an uncertain Firestore response:', reference.id, slotId);
    }

    return { cleanupPending: await cleanupAfterCommit(user) };
  }

  async function getPhoto(rawSlotId: string): Promise<{ bytes: Uint8Array; contentType: string }> {
    const slotId = assertSlotId(rawSlotId);
    const state = readSnapshot(await reference.get());
    const photo = state.slots[slotId];
    if (!photo) throw new AboutContactImageError('Shared About Us image not found.', 404);
    if (!isAboutPhotoObjectKey(namespace, slotId, photo.objectKey)) {
      throw new AboutContactImageError('The stored About Us image reference is invalid.', 500);
    }

    try {
      const bytes = await getAboutPhotoObject(photo.objectKey);
      if (
        bytes.byteLength !== photo.size
        || !hasValidImageSignature(bytes, photo.contentType)
      ) {
        throw new Error('Stored image verification failed.');
      }
      return { bytes, contentType: photo.contentType };
    } catch (error) {
      console.error(
        'Could not read About Us image from R2:',
        photo.objectKey,
        error instanceof Error ? error.message : 'Unknown storage error',
      );
      throw new AboutContactImageError('Could not fetch the saved image from Cloudflare R2.', 502);
    }
  }

  async function retryCleanup(user: SessionUser): Promise<{ cleanupPending: boolean }> {
    return { cleanupPending: await processCleanupQueue(user) };
  }

  return {
    addOrReplace,
    getPhoto,
    getState,
    getStateFromSnapshot: (snapshot: DocumentSnapshot) => toClientState(readSnapshot(snapshot)),
    remove,
    retryCleanup,
  };
}

export const sharedAboutContactImageStore = createAboutContactImageStore(sharedAboutPhotoReference);
