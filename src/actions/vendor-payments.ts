"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminDb } from "@/lib/firebase/admin";
import { requireModuleEditor } from "@/lib/auth/session";
import { CURRENCY_CODES, toMinor } from "@/lib/finance/currency";
import { COL, auditEntry, createMeta, isValidDocId } from "@/lib/firestore/helpers";
import type { Role } from "@/types/roles";

const MANAGE: Role[] = ["admin", "manager"];
type Result = { ok: true; id: string } | { ok: false; error: string };

const vendorPaymentSchema = z.object({
  vendorId: z.string().min(1, "Vendor is required"),
  bookingId: z.string().min(1, "Select a booking"),
  paymentType: z.enum(["advance", "additional", "refund"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date"),
  amount: z.number().positive("Amount must be greater than zero").max(1_000_000_000),
  currency: z.enum(CURRENCY_CODES).default("INR"),
  method: z.enum(["cash", "upi", "bank", "card", "other"]).default("bank"),
  reference: z.string().trim().max(120).default(""),
  note: z.string().trim().max(300).default(""),
});

export async function createVendorPayment(input: unknown): Promise<Result> {
  try {
    const user = await requireModuleEditor("vendors", MANAGE);
    const parsed = vendorPaymentSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0].message };
    }
    const d = parsed.data;

    const [vendorSnap, bookingSnap] = await Promise.all([
      adminDb.collection(COL.vendors).doc(d.vendorId).get(),
      adminDb.collection(COL.bookings).doc(d.bookingId).get(),
    ]);

    if (!vendorSnap.exists || vendorSnap.data()?.isDeleted) {
      return { ok: false, error: "Vendor not found" };
    }
    if (!bookingSnap.exists || bookingSnap.data()?.isDeleted) {
      return { ok: false, error: "Booking not found" };
    }

    const vendorData = vendorSnap.data()!;
    const bookingData = bookingSnap.data()!;
    const ref = adminDb.collection(COL.vendorPayments).doc();
    const batch = adminDb.batch();

    batch.set(ref, {
      vendorId: d.vendorId,
      vendorName: String(vendorData.name || ""),
      bookingId: d.bookingId,
      bookingNo: String(bookingData.bookingNo || ""),
      bookingTitle: String(bookingData.title || ""),
      paymentType: d.paymentType,
      date: d.date,
      amount: toMinor(d.amount),
      currency: d.currency,
      method: d.method,
      reference: d.reference,
      note: d.note,
      ...createMeta(user),
    });

    batch.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "vendor.payment.create", "vendor", d.vendorId, {
        bookingId: d.bookingId,
        paymentType: d.paymentType,
        amount: toMinor(d.amount),
      }),
    );

    await batch.commit();
    revalidatePath(`/vendors/${d.vendorId}`);
    revalidatePath(`/bookings/${d.bookingId}`);
    return { ok: true, id: ref.id };
  } catch (err) {
    console.error("[createVendorPayment]", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not record vendor payment.",
    };
  }
}

export async function deleteVendorPayment(paymentId: string, vendorId: string): Promise<Result> {
  if (!isValidDocId(paymentId)) return { ok: false, error: "Invalid payment ID" };
  try {
    const user = await requireModuleEditor("vendors", MANAGE);
    const ref = adminDb.collection(COL.vendorPayments).doc(paymentId);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.isDeleted) {
      return { ok: false, error: "Payment record not found" };
    }
    const batch = adminDb.batch();
    batch.delete(ref);
    batch.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "vendor.payment.delete", "vendor", vendorId, { paymentId }),
    );
    await batch.commit();
    revalidatePath(`/vendors/${vendorId}`);
    return { ok: true, id: paymentId };
  } catch (err) {
    console.error("[deleteVendorPayment]", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not delete vendor payment.",
    };
  }
}
