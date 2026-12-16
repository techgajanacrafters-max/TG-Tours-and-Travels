import "server-only";
import { adminDb, type DocumentSnapshot } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import { todayIST } from "@/lib/format";
import type { Quotation } from "@/types/models";

const read = (doc: DocumentSnapshot) => serializeDoc<Quotation>(doc);

export async function listQuotations(): Promise<Quotation[]> {
  const snap = await adminDb
    .collection(COL.quotations)
    .where("isDeleted", "==", false)
    .get();
  return snap.docs
    .map(read)
    .sort((a, b) => b.quoteDate.localeCompare(a.quoteDate) || b.createdAt.localeCompare(a.createdAt));
}

export async function getQuotation(id: string): Promise<Quotation | null> {
  const snap = await adminDb.collection(COL.quotations).doc(id).get();
  if (!snap.exists || snap.data()?.isDeleted) return null;
  return read(snap);
}

export function fiscalYearShort(dateStr: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : todayIST();
  const year = Number(d.slice(0, 4));
  const month = Number(d.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}

export const GLOBAL_QUOTATION_COUNTER_ID = "quotation-global";

export function parseQuotationSequence(quotationNo: string, fy?: string): number | null {
  const escapedFy = fy ? fy.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "\\d{2}-\\d{2}";
  const match = new RegExp(`^TG\\/Q\\/${escapedFy}\\/(\\d+)$`).exec(quotationNo.trim());
  if (!match) return null;
  const seq = Number(match[1]);
  return Number.isSafeInteger(seq) && seq > 0 ? seq : null;
}

export function formatQuotationNumber(fy: string, seq: number): string {
  return `TG/Q/${fy}/${String(seq).padStart(4, "0")}`;
}

export async function suggestQuotationNumber(quoteDate: string): Promise<string> {
  const fy = fiscalYearShort(quoteDate);
  const existingSnap = await adminDb
    .collection(COL.quotations)
    .where("isDeleted", "==", false)
    .select("quotationNo")
    .get();
  let maxSeq = 0;
  for (const doc of existingSnap.docs) {
    const parsed = parseQuotationSequence(String(doc.data()?.quotationNo ?? ""), fy);
    if (parsed && parsed > maxSeq) maxSeq = parsed;
  }
  return formatQuotationNumber(fy, maxSeq + 1);
}
