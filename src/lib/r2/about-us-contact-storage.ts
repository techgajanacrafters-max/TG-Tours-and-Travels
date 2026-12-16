import 'server-only';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import {
  type AboutPhotoSlotId,
} from '@/lib/package-builder/about-photo-slots';

export const ABOUT_PHOTO_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

type PackageStorageConfig = {
  client: S3Client;
  bucketName: string;
};

let cachedConfig: PackageStorageConfig | undefined;

export function getAboutUsContactStorageConfig(): PackageStorageConfig {
  if (cachedConfig) return cachedConfig;

  const endpointValue = process.env.R2_PACKAGE_ENDPOINT;
  const bucketName = process.env.R2_PACKAGE_BUCKET_NAME;
  const accessKeyId = process.env.R2_PACKAGE_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_PACKAGE_SECRET_ACCESS_KEY;
  const missing = [
    !endpointValue && 'R2_PACKAGE_ENDPOINT',
    !bucketName && 'R2_PACKAGE_BUCKET_NAME',
    !accessKeyId && 'R2_PACKAGE_ACCESS_KEY_ID',
    !secretAccessKey && 'R2_PACKAGE_SECRET_ACCESS_KEY',
  ].filter((value): value is string => Boolean(value));

  if (missing.length) {
    throw new Error(`Configure About Us image storage: ${missing.join(', ')}.`);
  }
  if (!endpointValue || !bucketName || !accessKeyId || !secretAccessKey) {
    throw new Error('About Us image storage is not fully configured.');
  }

  let endpoint: URL;
  try {
    endpoint = new URL(endpointValue);
  } catch {
    throw new Error('R2_PACKAGE_ENDPOINT must be a valid HTTPS Cloudflare R2 endpoint.');
  }

  if (
    endpoint.protocol !== 'https:'
    || !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/i.test(endpoint.hostname)
    || !['', '/', `/${bucketName}`].includes(endpoint.pathname.replace(/\/+$/, ''))
    || endpoint.search
    || endpoint.hash
    || endpoint.username
    || endpoint.password
  ) {
    throw new Error('R2_PACKAGE_ENDPOINT must be an HTTPS Cloudflare R2 S3 endpoint.');
  }
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucketName)) {
    throw new Error('R2_PACKAGE_BUCKET_NAME is not a valid R2 bucket name.');
  }

  cachedConfig = {
    bucketName,
    client: new S3Client({
      region: 'auto',
      endpoint: endpoint.origin,
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
  return cachedConfig;
}

export function createAboutPhotoObjectKey(
  namespace: string,
  slotId: AboutPhotoSlotId,
  contentType: string,
): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(namespace)) {
    throw new Error('Invalid About Us photo storage namespace.');
  }
  const extension = contentType === 'image/jpeg'
    ? 'jpg'
    : contentType === 'image/png'
      ? 'png'
      : 'webp';
  return `about-us-contact/${namespace}/${slotId}/${randomUUID()}.${extension}`;
}

export function isAboutPhotoObjectKey(
  namespace: string,
  slotId: AboutPhotoSlotId,
  objectKey: unknown,
): objectKey is string {
  if (
    typeof objectKey !== 'string'
    || !/^[A-Za-z0-9_-]{1,128}$/.test(namespace)
  ) {
    return false;
  }
  const prefix = `about-us-contact/${namespace}/${slotId}/`;
  if (!objectKey.startsWith(prefix)) return false;
  const fileName = objectKey.slice(prefix.length);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(fileName);
}

export async function putAboutPhotoObject(
  objectKey: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  const { client, bucketName } = getAboutUsContactStorageConfig();
  await client.send(new PutObjectCommand({
    Bucket: bucketName,
    Key: objectKey,
    Body: body,
    ContentLength: body.byteLength,
    ContentType: contentType,
    CacheControl: 'private, no-store',
  }));
}

export async function getAboutPhotoObject(objectKey: string): Promise<Uint8Array> {
  const { client, bucketName } = getAboutUsContactStorageConfig();
  const response = await client.send(new GetObjectCommand({
    Bucket: bucketName,
    Key: objectKey,
  }));
  if (!response.Body) {
    throw new Error('Cloudflare R2 returned an empty image body.');
  }
  return response.Body.transformToByteArray();
}

export async function deleteAboutPhotoObject(objectKey: string): Promise<void> {
  const { client, bucketName } = getAboutUsContactStorageConfig();
  await client.send(new DeleteObjectCommand({
    Bucket: bucketName,
    Key: objectKey,
  }));
}
