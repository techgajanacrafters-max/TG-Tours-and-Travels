"use server";

import { revalidatePath } from "next/cache";
import { adminDb, FieldValue } from "@/lib/firebase/admin";
import { requireModuleEditor } from "@/lib/auth/session";
import { numberToIndianRupeesWords } from "@/lib/amount-in-words";
import {
  fiscalYearShort,
  formatQuotationNumber,
  parseQuotationSequence,
} from "@/lib/data/quotations";
import {
  auditEntry,
  COL,
  createMeta,
  deleteMeta,
  isValidDocId,
  updateMeta,
} from "@/lib/firestore/helpers";
import {
  QUOTATION_STATUSES,
  quotationInputSchema,
  type QuotationInput,
  type QuotationStatus,
} from "@/lib/validators/quotation";
import type { ActionResult } from "@/types/action";

function computeQuotationTotals(data: QuotationInput) {
  const totalAmount = data.charges.reduce(
    (sum, row) => sum + (Number.isFinite(row.amount) ? row.amount : 0),
    0,
  );
  const advanceAmount = Math.max(0, Number(data.advanceAmount) || 0);
  const balancePayable = Math.max(0, totalAmount - advanceAmount);
  const amountInWords = data.amountInWords.trim()
    ? data.amountInWords.trim()
    : numberToIndianRupeesWords(totalAmount);

  return {
    totalAmount,
    advanceAmount,
    balancePayable,
    amountInWords,
  };
}

export async function createQuotation(
  input: unknown,
): Promise<{ ok: true; id: string; quotationNo: string } | { ok: false; error: string }> {
  const user = await requireModuleEditor("quotations");
  const parsed = quotationInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  const data = parsed.data;
  const totals = computeQuotationTotals(data);
  const fy = fiscalYearShort(data.quoteDate);

  try {
    const created = await adminDb.runTransaction(async (tx) => {
      const counterRef = adminDb.collection(COL.counters).doc(`quotation-${fy}`);
      const [, existingSnap] = await Promise.all([
        tx.get(counterRef),
        tx.get(
          adminDb
            .collection(COL.quotations)
            .where("isDeleted", "==", false)
            .select("quotationNo"),
        ),
      ]);

      let maxSeq = 0;
      const existingNos = new Set<string>();
      for (const doc of existingSnap.docs) {
        const no = String(doc.data()?.quotationNo ?? "").trim();
        if (no) existingNos.add(no);
        const seq = parseQuotationSequence(no, fy);
        if (seq && seq > maxSeq) maxSeq = seq;
      }

      let quotationNo = data.quotationNo.trim();
      let nextCounter = maxSeq;
      if (!quotationNo || existingNos.has(quotationNo)) {
        nextCounter = maxSeq + 1;
        quotationNo = formatQuotationNumber(fy, nextCounter);
      } else {
        const parsedSeq = parseQuotationSequence(quotationNo, fy);
        if (parsedSeq && parsedSeq > nextCounter) nextCounter = parsedSeq;
      }

      const ref = adminDb.collection(COL.quotations).doc();
      tx.set(
        counterRef,
        { value: nextCounter, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      tx.set(ref, {
        ...data,
        quotationNo,
        ...totals,
        ...createMeta(user),
      });
      tx.set(
        adminDb.collection(COL.auditLogs).doc(),
        auditEntry(user, "quotation.create", "quotation", ref.id, {
          quotationNo,
          customerName: data.customer.name,
          totalAmount: totals.totalAmount,
        }),
      );
      return { id: ref.id, quotationNo };
    });

    revalidatePath("/quotations");
    return { ok: true, id: created.id, quotationNo: created.quotationNo };
  } catch (error) {
    console.error("[createQuotation]", error);
    return { ok: false, error: "Could not save quotation. Please try again." };
  }
}

export async function updateQuotation(
  id: string,
  input: unknown,
): Promise<ActionResult> {
  if (!isValidDocId(id)) return { ok: false, error: "Invalid quotation ID" };
  const user = await requireModuleEditor("quotations");

  const parsed = quotationInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  const ref = adminDb.collection(COL.quotations).doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.isDeleted) {
    return { ok: false, error: "Quotation not found" };
  }

  const data = parsed.data;
  const totals = computeQuotationTotals(data);

  const batch = adminDb.batch();
  batch.update(ref, {
    ...data,
    ...totals,
    ...updateMeta(user),
  });
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "quotation.update", "quotation", id, {
      quotationNo: data.quotationNo,
      status: data.status,
      totalAmount: totals.totalAmount,
    }),
  );
  await batch.commit();

  revalidatePath("/quotations");
  revalidatePath(`/quotations/${id}`);
  return { ok: true };
}

export async function updateQuotationStatus(
  id: string,
  status: QuotationStatus,
): Promise<ActionResult> {
  if (!isValidDocId(id)) return { ok: false, error: "Invalid quotation ID" };
  if (!QUOTATION_STATUSES.includes(status)) {
    return { ok: false, error: "Invalid quotation status" };
  }
  const user = await requireModuleEditor("quotations");

  const ref = adminDb.collection(COL.quotations).doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.isDeleted) {
    return { ok: false, error: "Quotation not found" };
  }

  const batch = adminDb.batch();
  batch.update(ref, { status, ...updateMeta(user) });
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "quotation.status", "quotation", id, { status }),
  );
  await batch.commit();

  revalidatePath("/quotations");
  revalidatePath(`/quotations/${id}`);
  return { ok: true };
}

export async function deleteQuotation(id: string): Promise<ActionResult> {
  if (!isValidDocId(id)) return { ok: false, error: "Invalid quotation ID" };
  const user = await requireModuleEditor("quotations");

  const outcome = await adminDb.runTransaction(async (tx) => {
    const ref = adminDb.collection(COL.quotations).doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data()?.isDeleted) {
      throw new Error("NOT_FOUND");
    }

    const quoteDate = String(snap.data()?.quoteDate ?? "");
    const fy = fiscalYearShort(quoteDate);
    const counterRef = adminDb.collection(COL.counters).doc(`quotation-${fy}`);
    const existingSnap = await tx.get(
      adminDb
        .collection(COL.quotations)
        .where("isDeleted", "==", false)
        .select("quotationNo"),
    );

    let maxRemainingSeq = 0;
    for (const doc of existingSnap.docs) {
      if (doc.id === id) continue;
      const seq = parseQuotationSequence(String(doc.data()?.quotationNo ?? ""), fy);
      if (seq && seq > maxRemainingSeq) maxRemainingSeq = seq;
    }

    tx.update(ref, deleteMeta(user));
    tx.set(
      counterRef,
      { value: maxRemainingSeq, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    tx.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "quotation.delete", "quotation", id, {
        quotationNo: snap.data()?.quotationNo,
      }),
    );
    return "OK" as const;
  }).catch((err) => {
    if (err instanceof Error && err.message === "NOT_FOUND") return "NOT_FOUND" as const;
    throw err;
  });

  if (outcome === "NOT_FOUND") {
    return { ok: false, error: "Quotation not found" };
  }

  revalidatePath("/quotations");
  revalidatePath(`/quotations/${id}`);
  return { ok: true };
}
