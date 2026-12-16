import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { BrochureData } from "@/lib/package-builder/brochure-defaults";

export type BrochurePackageRecord = {
  id: string;
  name: string;
  destination: string;
  duration: string;
  basePrice: string;
  data: BrochureData;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
};

export type BrochurePackageSummary = Omit<BrochurePackageRecord, "data">;

const ASSET_PREFIX = "asset://";

async function rehydrateAssets(
  docId: string,
  value: unknown,
  assetMap?: Map<string, string>,
): Promise<unknown> {
  if (typeof value === "string" && value.startsWith(ASSET_PREFIX)) {
    const key = value.slice(ASSET_PREFIX.length);
    return assetMap?.get(key) ?? null;
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => rehydrateAssets(docId, item, assetMap)));
  }
  if (value && typeof value === "object") {
    const entries = await Promise.all(
      Object.entries(value as Record<string, unknown>).map(async ([k, v]) => [
        k,
        await rehydrateAssets(docId, v, assetMap),
      ]),
    );
    return Object.fromEntries(entries);
  }
  return value;
}

export async function listBrochurePackages(): Promise<BrochurePackageSummary[]> {
  const snap = await adminDb
    .collection(COL.brochurePackages)
    .where("isDeleted", "==", false)
    .select("name", "destination", "duration", "basePrice", "createdAt", "updatedAt", "createdBy", "updatedBy", "isDeleted")
    .get();

  return snap.docs
    .map((doc) => serializeDoc<BrochurePackageSummary>(doc))
    .sort((a, b) => (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || ""));
}

export async function getBrochurePackage(id: string): Promise<BrochurePackageRecord | null> {
  const ref = adminDb.collection(COL.brochurePackages).doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.isDeleted) return null;

  const record = serializeDoc<BrochurePackageRecord>(snap);
  const assetsSnap = await ref.collection("assets").get();
  if (assetsSnap.empty) return record;

  const assetMap = new Map<string, string>();
  for (const assetDoc of assetsSnap.docs) {
    const content = assetDoc.data()?.dataUrl;
    if (typeof content === "string") {
      assetMap.set(assetDoc.id, content);
    }
  }

  const hydratedData = (await rehydrateAssets(id, record.data, assetMap)) as BrochureData;
  return { ...record, data: hydratedData };
}
