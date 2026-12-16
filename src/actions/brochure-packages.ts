"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import { requireModuleEditor } from "@/lib/auth/session";
import {
  COL,
  auditEntry,
  createMeta,
  isValidDocId,
  updateMeta,
} from "@/lib/firestore/helpers";
import type { BrochureData } from "@/lib/package-builder/brochure-defaults";
import type { Role } from "@/types/roles";

type Result = { ok: true; id: string } | { ok: false; error: string };
const MANAGE: Role[] = ["admin", "manager", "staff"];
const ASSET_PREFIX = "asset://";
const INLINE_DATA_URL_THRESHOLD = 40_000; // offload large base64 images to subcollection so main doc stays well under 1 MiB

function extractSummary(data: BrochureData) {
  const customHeading = data.priceHeading?.trim();
  const dest = data.cover?.destination?.trim() || "";
  const sub = data.cover?.subtitle?.trim() || "";
  const name = customHeading || (dest && sub ? `${dest} ${sub}` : dest || "Untitled Package");

  const nights = String(data.cover?.nights ?? "").trim();
  const days = String(data.cover?.days ?? "").trim();
  const duration =
    nights && days ? `${nights}N / ${days}D` : nights ? `${nights} Nights` : days ? `${days} Days` : "—";

  const basePrice = data.priceRows?.[0]?.rate?.trim() || "—";
  return { name, destination: dest || "—", duration, basePrice };
}

function splitLargeAssets(
  value: unknown,
  assets: Map<string, string>,
): unknown {
  if (typeof value === "string" && value.startsWith("data:") && value.length > INLINE_DATA_URL_THRESHOLD) {
    const key = randomUUID();
    assets.set(key, value);
    return `${ASSET_PREFIX}${key}`;
  }
  if (Array.isArray(value)) {
    return value.map((item) => splitLargeAssets(item, assets));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        splitLargeAssets(v, assets),
      ]),
    );
  }
  return value;
}

export async function createBrochurePackage(data: BrochureData): Promise<Result> {
  const user = await requireModuleEditor("package-builder", MANAGE);
  if (!data || typeof data !== "object" || !data.cover) {
    return { ok: false, error: "Invalid package data" };
  }

  const ref = adminDb.collection(COL.brochurePackages).doc();
  const assets = new Map<string, string>();
  const cleanData = splitLargeAssets(data, assets) as BrochureData;
  const summary = extractSummary(data);

  const batch = adminDb.batch();
  batch.set(ref, {
    ...summary,
    data: cleanData,
    ...createMeta(user),
  });
  for (const [assetId, dataUrl] of assets) {
    batch.set(ref.collection("assets").doc(assetId), { dataUrl });
  }
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "brochure_package.create", "brochurePackage", ref.id, {
      name: summary.name,
      destination: summary.destination,
    }),
  );
  await batch.commit();

  revalidatePath("/package-builder");
  return { ok: true, id: ref.id };
}

export async function updateBrochurePackage(id: string, data: BrochureData): Promise<Result> {
  const user = await requireModuleEditor("package-builder", MANAGE);
  if (!id || !data || typeof data !== "object" || !data.cover) {
    return { ok: false, error: "Invalid package data" };
  }

  const ref = adminDb.collection(COL.brochurePackages).doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.isDeleted) {
    return { ok: false, error: "Package not found in Firestore" };
  }

  const assets = new Map<string, string>();
  const cleanData = splitLargeAssets(data, assets) as BrochureData;
  const summary = extractSummary(data);

  const existingAssets = await ref.collection("assets").get();
  const batch = adminDb.batch();
  for (const doc of existingAssets.docs) {
    batch.delete(doc.ref);
  }
  for (const [assetId, dataUrl] of assets) {
    batch.set(ref.collection("assets").doc(assetId), { dataUrl });
  }
  batch.update(ref, {
    ...summary,
    data: cleanData,
    ...updateMeta(user),
  });
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "brochure_package.update", "brochurePackage", id, {
      name: summary.name,
      destination: summary.destination,
    }),
  );
  await batch.commit();

  revalidatePath("/package-builder");
  revalidatePath(`/package-builder/${id}/edit`);
  return { ok: true, id };
}

export async function deleteBrochurePackage(id: string): Promise<Result> {
  if (!isValidDocId(id)) return { ok: false, error: "Invalid package ID" };
  try {
    const user = await requireModuleEditor("package-builder", MANAGE);
    const ref = adminDb.collection(COL.brochurePackages).doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.isDeleted) {
      return { ok: false, error: "Package not found" };
    }

    const assetsSnap = await ref.collection("assets").get();
    const batch = adminDb.batch();
    for (const assetDoc of assetsSnap.docs) {
      batch.delete(assetDoc.ref);
    }
    batch.delete(ref);
    batch.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "brochure_package.delete", "brochurePackage", id),
    );
    await batch.commit();

    revalidatePath("/package-builder");
    revalidatePath(`/package-builder/${id}/edit`);
    return { ok: true, id };
  } catch (error) {
    console.error("[deleteBrochurePackage]", error);
    return { ok: false, error: "Could not delete package. Please try again." };
  }
}
