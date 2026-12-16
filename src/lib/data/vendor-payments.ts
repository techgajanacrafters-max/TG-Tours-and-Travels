import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { VendorPayment } from "@/types/models";

export async function listVendorPayments(vendorId: string): Promise<VendorPayment[]> {
  const snap = await adminDb
    .collection(COL.vendorPayments)
    .where("vendorId", "==", vendorId)
    .get();
  return snap.docs
    .map((d) => serializeDoc<VendorPayment>(d))
    .filter((p) => !p.isDeleted)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}
