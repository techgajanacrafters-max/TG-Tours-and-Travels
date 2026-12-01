import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getServerEnv } from "@/lib/firebase/server-env";

export function createVendorStorageConfig(preferBucket?: string) {
  const accountId = getServerEnv("R2_ACCOUNT_ID");
  const endpoint =
    getServerEnv("R2_ENDPOINT") ||
    `https://${accountId}.r2.cloudflarestorage.com`;
  const accessKeyId =
    getServerEnv("R2_VENDORS_ACCESS_KEY_ID") ||
    getServerEnv("R2_ACCESS_KEY_ID") ||
    getServerEnv("R2_INVOICE_ACCESS_KEY_ID");
  const secretAccessKey =
    getServerEnv("R2_VENDORS_SECRET_ACCESS_KEY") ||
    getServerEnv("R2_SECRET_ACCESS_KEY") ||
    getServerEnv("R2_INVOICE_SECRET_ACCESS_KEY");
  const bucket =
    preferBucket || getServerEnv("R2_VENDORS_BUCKET_NAME") || "vendors";

  if (!accessKeyId || !secretAccessKey) {
    throw new Error("Missing R2 credentials in environment variables");
  }

  const client = new S3Client({
    region: "auto",
    endpoint,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  return { client, bucket };
}

export async function uploadVendorImageToR2(
  fileBuffer: Buffer,
  fileName: string,
  contentType: string,
  vendorType: "travels" | "hotel"
): Promise<{ objectKey: string; url: string }> {
  const primaryBucket = getServerEnv("R2_VENDORS_BUCKET_NAME") || "vendors";
  const { client } = createVendorStorageConfig();

  const timestamp = Date.now();
  const safeName = fileName.replace(/[^a-zA-Z0-9.-]/g, "_");
  const randomStr = Math.random().toString(36).substring(2, 8);
  const relativeKey = `${vendorType}/${timestamp}-${randomStr}-${safeName}`;

  try {
    // Attempt 1: Upload to primary bucket
    await client.send(
      new PutObjectCommand({
        Bucket: primaryBucket,
        Key: relativeKey,
        Body: fileBuffer,
        ContentType: contentType,
      })
    );

    const url = `/api/vendors/images?key=${encodeURIComponent(relativeKey)}`;
    return { objectKey: relativeKey, url };
  } catch (err: unknown) {
    const isAccessDenied =
      err &&
      typeof err === "object" &&
      ("name" in err && (err as { name: string }).name === "AccessDenied" ||
        "message" in err && String((err as { message: string }).message).includes("Access Denied"));

    const invoiceBucket = getServerEnv("R2_INVOICE_BUCKET_NAME");
    // Fallback: If primary bucket is not accessible with current credentials, use configured bucket under vendors/
    if (
      isAccessDenied &&
      invoiceBucket &&
      primaryBucket !== invoiceBucket
    ) {
      const fallbackBucket = invoiceBucket;
      const fallbackKey = `vendors/${relativeKey}`;

      await client.send(
        new PutObjectCommand({
          Bucket: fallbackBucket,
          Key: fallbackKey,
          Body: fileBuffer,
          ContentType: contentType,
        })
      );

      const url = `/api/vendors/images?key=${encodeURIComponent(fallbackKey)}`;
      return { objectKey: fallbackKey, url };
    }

    throw err;
  }
}

export async function getVendorImageFromR2(
  objectKey: string
): Promise<{ body: any; contentType: string }> {
  const { client } = createVendorStorageConfig();
  const invoiceBucket = getServerEnv("R2_INVOICE_BUCKET_NAME");
  const vendorsBucket = getServerEnv("R2_VENDORS_BUCKET_NAME") || "vendors";
  const primaryBucket = objectKey.startsWith("vendors/") && invoiceBucket
    ? invoiceBucket
    : vendorsBucket;

  try {
    const res = await client.send(
      new GetObjectCommand({
        Bucket: primaryBucket,
        Key: objectKey,
      })
    );
    return {
      body: res.Body,
      contentType: res.ContentType || "image/jpeg",
    };
  } catch (err: unknown) {
    // Fallback attempt with the other bucket
    if (
      invoiceBucket &&
      primaryBucket !== invoiceBucket
    ) {
      const altKey = objectKey.startsWith("vendors/") ? objectKey : `vendors/${objectKey}`;
      const res = await client.send(
        new GetObjectCommand({
          Bucket: invoiceBucket,
          Key: altKey,
        })
      );
      return {
        body: res.Body,
        contentType: res.ContentType || "image/jpeg",
      };
    }
    throw err;
  }
}

export async function deleteVendorImageFromR2(
  objectKey: string
): Promise<void> {
  const { client } = createVendorStorageConfig();
  const invoiceBucket = getServerEnv("R2_INVOICE_BUCKET_NAME");
  const vendorsBucket = getServerEnv("R2_VENDORS_BUCKET_NAME") || "vendors";
  const bucket =
    objectKey.startsWith("vendors/") && invoiceBucket
      ? invoiceBucket
      : vendorsBucket;

  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: objectKey,
      })
    );
  } catch {
    // Try alternate bucket if available
    if (
      invoiceBucket &&
      bucket !== invoiceBucket
    ) {
      const altKey = objectKey.startsWith("vendors/")
        ? objectKey
        : `vendors/${objectKey}`;
      await client
        .send(
          new DeleteObjectCommand({
            Bucket: invoiceBucket,
            Key: altKey,
          })
        )
        .catch(() => {});
    }
  }
}
