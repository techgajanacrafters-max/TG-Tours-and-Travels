"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { requireModuleEditor } from "@/lib/auth/session";
import { calcTotals } from "@/lib/finance/tax";
import { buildMoneyEntry } from "@/lib/finance/fx";
import { percentToBps, toMinor } from "@/lib/finance/currency";
import { todayIST } from "@/lib/format";
import { COL, auditEntry, createMeta, isValidDocId, serializeDoc, updateMeta } from "@/lib/firestore/helpers";
import {
  GLOBAL_INVOICE_COUNTER_ID,
  formatInvoiceNumber,
  getInvoice,
  parseInvoiceSequence,
  suggestInvoiceNumber,
} from "@/lib/data/invoices";
import { invoiceInputSchema, type InvoiceInput } from "@/lib/validators/invoice";
import { getSettings } from "@/lib/settings";
import { getBooking } from "@/lib/data/bookings";
import {
  createInvoiceStorageConfig,
  deleteInvoiceStorageObjects,
  invoiceObjectStorageError,
} from "@/lib/r2/invoice-storage";
import type { Invoice, InvoiceAttachment, InvoicePayment, InvoiceStatus } from "@/types/models";
import type { Role } from "@/types/roles";

type Result = { ok: true; id: string; invoiceNo?: string; invoice?: Invoice } | { ok: false; error: string };
const MANAGE: Role[] = ["admin", "manager"];
const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;
const DOCUMENT_TYPES = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
} satisfies Record<InvoiceAttachment["contentType"], string>;

class InvoiceUserError extends Error {}

function isInvoiceDocumentType(contentType: string): contentType is InvoiceAttachment["contentType"] {
  return Object.hasOwn(DOCUMENT_TYPES, contentType);
}

function buildInvoice(
  input: InvoiceInput,
  invoiceNo: string,
  business: Invoice["business"],
  rates: Record<string, number>,
  previous?: Pick<Invoice, "payments" | "package">,
): Omit<Invoice, "id" | "createdAt" | "updatedAt" | "createdBy" | "updatedBy" | "isDeleted"> {
  const subtotal = toMinor(input.package.totalPrice);
  const discount = toMinor(input.discount);
  const tax = {
    enabled: input.taxEnabled,
    rateBps: percentToBps(input.taxRatePercent),
    mode: input.taxMode,
  } as const;
  const totals = calcTotals({ lineTotals: [subtotal], discount, tax });
  const payments: InvoicePayment[] = input.payments.map((payment, index) => {
    const amount = toMinor(payment.amount);
    const previousPayment = payment.paymentId
      ? previous?.payments.find((item) => item.paymentId === payment.paymentId)
      : previous?.payments[index];
    const money = previousPayment?.amount === amount && previousPayment.date === payment.date
      && previousPayment.money?.currency === input.currency
      ? previousPayment.money
      : buildMoneyEntry({
          currency: input.currency,
          amount,
          defaultRates: rates,
          defaultFeePercent: 0,
        });
    return {
      paymentId: previousPayment?.paymentId ?? randomUUID(),
      amount,
      date: payment.date,
      money,
    };
  });
  const amountPaid = payments.reduce((sum, payment) => sum + payment.amount, 0);
  const remainingBalance = Math.max(totals.total - amountPaid, 0);
  const packageCostAmount = toMinor(input.package.cost);
  const previousPackageCost = previous?.package.cost;
  const packageCost = packageCostAmount > 0
    ? previousPackageCost?.amount === packageCostAmount
      && previousPackageCost.currency === input.currency
      ? previousPackageCost
      : buildMoneyEntry({
          currency: input.currency,
          amount: packageCostAmount,
          defaultRates: rates,
          defaultFeePercent: 0,
        })
    : null;
  const status: InvoiceStatus = remainingBalance === 0 && totals.total > 0
    ? "paid"
    : amountPaid > 0 ? "partially_paid" : "sent";

  return {
    invoiceNo,
    bookingId: input.bookingId || null,
    issueDate: input.issueDate,
    tripDestination: input.tripDestination,
    tripStatus: input.tripStatus,
    customer: { id: null, ...input.customer },
    package: {
      ...input.package,
      totalPrice: subtotal,
      cost: packageCost,
    },
    business,
    currency: input.currency,
    discount,
    tax,
    subtotal,
    taxable: totals.taxable,
    taxAmount: totals.taxAmount,
    total: totals.total,
    payments,
    nextPaymentDue: input.nextPaymentDue.amount !== undefined && input.nextPaymentDue.date
      ? {
          amount: toMinor(input.nextPaymentDue.amount),
          date: input.nextPaymentDue.date,
        }
      : null,
    amountPaid,
    remainingBalance,
    status,
    paymentTerms: input.paymentTerms,
    cancellationPolicy: input.cancellationPolicy,
    termsAndConditions: input.termsAndConditions,
    importantNotes: input.importantNotes,
    attachments: input.attachments,
  };
}

function invoiceYear(issueDate: string) {
  return /^\d{4}-/.test(issueDate) ? issueDate.slice(0, 4) : todayIST().slice(0, 4);
}

export async function getSuggestedInvoiceNumberForDate(
  issueDate: string,
): Promise<{ ok: true; invoiceNo: string; year: string } | { ok: false; error: string }> {
  await requireModuleEditor("invoices", MANAGE);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
    return { ok: false, error: "Invalid invoice date" };
  }
  const invoiceNo = await suggestInvoiceNumber(issueDate);
  return { ok: true, invoiceNo, year: issueDate.slice(0, 4) };
}

export async function createInvoice(input: unknown): Promise<Result> {
  const user = await requireModuleEditor("invoices", MANAGE);
  const parsed = invoiceInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const data = parsed.data;
  if (data.attachments.some((attachment) => !attachment.objectPath.startsWith(`invoice-documents/${user.uid}/`))) {
    return { ok: false, error: "Invalid invoice attachment" };
  }
  const settings = await getSettings();
  if (
    (data.package.cost > 0 || data.payments.length > 0) && data.currency !== "INR"
    && (!settings.fx.rates[data.currency] || settings.fx.rates[data.currency] <= 0)
  ) {
    return { ok: false, error: `Set an exchange rate for ${data.currency} in Settings before recording invoice payments or package costs` };
  }
  const business = {
    name: settings.business.name,
    tagline: settings.business.tagline,
    gstin: settings.business.gstin,
    address: settings.business.address,
  };
  if (data.bookingId && !(await getBooking(data.bookingId))) {
    return { ok: false, error: "The selected booking could not be found" };
  }
  const globalCounterRef = adminDb.collection(COL.counters).doc(GLOBAL_INVOICE_COUNTER_ID);
  const legacyCounterRef = adminDb.collection(COL.counters).doc(`invoice-${todayIST().slice(0, 4)}`);
  const invoiceRef = adminDb.collection(COL.invoices).doc();
  const invoices = adminDb.collection(COL.invoices);

  try {
    const invoiceNo = await adminDb.runTransaction(async (tx) => {
      const year = invoiceYear(data.issueDate);
      const [globalCounterSnap, legacyCounterSnap, activeInvoicesSnap] = await Promise.all([
        tx.get(globalCounterRef),
        tx.get(legacyCounterRef),
        tx.get(invoices.where("isDeleted", "==", false).select("invoiceNo")),
      ]);
      let maxExistingSeq = 0;
      const existingNos = new Set<string>();
      for (const doc of activeInvoicesSnap.docs) {
        const no = String(doc.data()?.invoiceNo ?? "");
        if (no) existingNos.add(no);
        const parsedSeq = parseInvoiceSequence(no);
        if (parsedSeq && parsedSeq.seq > maxExistingSeq) {
          maxExistingSeq = parsedSeq.seq;
        }
      }
      const currentVal = Math.max(
        (globalCounterSnap.data()?.value as number | undefined) ?? 0,
        (legacyCounterSnap.data()?.value as number | undefined) ?? 0,
        maxExistingSeq,
      );
      const next = currentVal + 1;
      const parsedInputNo = data.invoiceNo ? parseInvoiceSequence(data.invoiceNo) : null;
      // If invoiceNo is empty or carries an auto-format year that differs from the selected issueDate year,
      // generate the authoritative global sequence number with the selected issueDate year.
      const candidate =
        !data.invoiceNo || (parsedInputNo && parsedInputNo.year !== year)
          ? formatInvoiceNumber(year, next)
          : data.invoiceNo;
      if (existingNos.has(candidate)) throw new Error("An invoice with this number already exists");

      const parsedCandidate = parseInvoiceSequence(candidate);
      const nextCounterVal = parsedCandidate
        ? Math.max(currentVal, parsedCandidate.seq)
        : next;

      const invoice = buildInvoice(data, candidate, business, settings.fx.rates);
      tx.set(globalCounterRef, { value: nextCounterVal }, { merge: true });
      tx.set(invoiceRef, { ...invoice, ...createMeta(user) });
      tx.set(
        adminDb.collection(COL.auditLogs).doc(),
        auditEntry(user, "invoice.create", "invoice", invoiceRef.id, {
          invoiceNo: candidate, total: invoice.total,
        }),
      );
      return candidate;
    });
    revalidatePath("/invoices");
    revalidatePath("/invoices/new");
    revalidatePath("/finance");
    revalidatePath("/");
    return { ok: true, id: invoiceRef.id, invoiceNo };
  } catch (error) {
    if (error instanceof Error && error.message === "An invoice with this number already exists") {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function createStrangerInvoice(input: unknown, sessionId: string): Promise<Result> {
  const user = await requireModuleEditor("invoices", MANAGE);
  if (!sessionId) {
    return { ok: false, error: "Stranger session is not active. Please start a new session." };
  }
  const parsed = invoiceInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const data = parsed.data;
  if (data.attachments.some((attachment) => !attachment.objectPath.startsWith(`invoice-documents/${user.uid}/`))) {
    return { ok: false, error: "Invalid invoice attachment" };
  }
  const settings = await getSettings();
  if (
    (data.package.cost > 0 || data.payments.length > 0) && data.currency !== "INR"
    && (!settings.fx.rates[data.currency] || settings.fx.rates[data.currency] <= 0)
  ) {
    return { ok: false, error: `Set an exchange rate for ${data.currency} in Settings before recording invoice payments or package costs` };
  }
  const business = {
    name: settings.business.name,
    tagline: settings.business.tagline,
    gstin: settings.business.gstin,
    address: settings.business.address,
  };
  if (data.bookingId && !(await getBooking(data.bookingId))) {
    return { ok: false, error: "The selected booking could not be found" };
  }

  const sessionRef = adminDb.collection(COL.counters).doc("invoice-stranger-session");
  const invoiceRef = adminDb.collection(COL.invoices).doc();

  try {
    const invoiceNo = await adminDb.runTransaction(async (tx) => {
      const sessionSnap = await tx.get(sessionRef);
      const session = sessionSnap.data();
      if (!session?.active || session.sessionId !== sessionId || typeof session.invoiceNo !== "string" || !session.invoiceNo) {
        throw new Error("Stranger session is no longer active. Please return to Invoices and start a new session.");
      }

      const assignedNo = session.invoiceNo;
      const sessionSeq = typeof session.seq === "number" ? session.seq : 0;
      const counterRef = adminDb.collection(COL.counters).doc(GLOBAL_INVOICE_COUNTER_ID);
      const counterSnap = await tx.get(counterRef);
      const currentCounterVal = (counterSnap.data()?.value as number | undefined) ?? 0;

      const invoice = {
        ...buildInvoice(data, assignedNo, business, settings.fx.rates),
        isStranger: true,
        strangerSessionId: sessionId,
      };
      const nextCount = (typeof session.invoiceCount === "number" ? session.invoiceCount : 0) + 1;

      if (sessionSeq > currentCounterVal) {
        tx.set(counterRef, { value: sessionSeq }, { merge: true });
      }
      tx.set(invoiceRef, { ...invoice, ...createMeta(user) });
      tx.set(sessionRef, { invoiceCount: nextCount, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.set(
        adminDb.collection(COL.auditLogs).doc(),
        auditEntry(user, "invoice.create", "invoice", invoiceRef.id, {
          invoiceNo: assignedNo,
          total: invoice.total,
          isStranger: true,
          strangerSessionId: sessionId,
        }),
      );
      return assignedNo;
    });

    const savedSnap = await invoiceRef.get();
    const savedInvoice = savedSnap.exists ? serializeDoc<Invoice>(savedSnap) : undefined;

    revalidatePath("/invoices");
    revalidatePath("/invoices/strangers");
    revalidatePath("/finance");
    revalidatePath("/");
    return { ok: true, id: invoiceRef.id, invoiceNo, invoice: savedInvoice };
  } catch (error) {
    if (error instanceof Error && error.message.includes("Stranger session")) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function finishStrangerSession(
  sessionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireModuleEditor("invoices", MANAGE);
  const sessionRef = adminDb.collection(COL.counters).doc("invoice-stranger-session");

  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(sessionRef);
    const data = snap.data();
    if (!data?.active) return;
    if (sessionId && data.sessionId !== sessionId) return;

    tx.set(
      sessionRef,
      {
        active: false,
        endedAt: FieldValue.serverTimestamp(),
        endedBy: user.uid,
      },
      { merge: true },
    );
    tx.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "invoice.stranger_session_finish", "counter", "invoice-stranger-session", {
        sessionId: data.sessionId ?? sessionId,
        invoiceNo: data.invoiceNo ?? "",
        invoiceCount: data.invoiceCount ?? 0,
      }),
    );
  });

  revalidatePath("/invoices");
  revalidatePath("/invoices/strangers");
  return { ok: true };
}

export async function toggleInvoiceActivation(enabled: boolean): Promise<
  | { ok: true; enabled: boolean; activeInvoiceNo: string }
  | { ok: false; error: string }
> {
  const user = await requireModuleEditor("invoices", MANAGE);
  const year = todayIST().slice(0, 4);
  const counterRef = adminDb.collection(COL.counters).doc(`invoice-${year}`);
  const activationRef = adminDb.collection(COL.counters).doc("invoice-activation");

  try {
    const result = await adminDb.runTransaction(async (tx) => {
      const [activationSnap, counterSnap] = await Promise.all([
        tx.get(activationRef),
        tx.get(counterRef),
      ]);
      const prev = activationSnap.data();

      if (enabled) {
        const nextSeq = ((counterSnap.data()?.value as number | undefined) ?? 0) + 1;
        const activeInvoiceNo = `ADN-${year}-${String(nextSeq).padStart(4, "0")}`;

        tx.set(counterRef, { value: nextSeq }, { merge: true });
        tx.set(
          activationRef,
          {
            enabled: true,
            activeInvoiceNo,
            updatedAt: FieldValue.serverTimestamp(),
            updatedBy: user.uid,
          },
          { merge: true },
        );
        tx.set(
          adminDb.collection(COL.auditLogs).doc(),
          auditEntry(user, "invoice.activation_on", "counter", "invoice-activation", {
            activeInvoiceNo,
          }),
        );
        return { enabled: true, activeInvoiceNo };
      }

      const activeInvoiceNo = typeof prev?.activeInvoiceNo === "string" ? prev.activeInvoiceNo : "";
      tx.set(
        activationRef,
        {
          enabled: false,
          activeInvoiceNo,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: user.uid,
        },
        { merge: true },
      );
      tx.set(
        adminDb.collection(COL.auditLogs).doc(),
        auditEntry(user, "invoice.activation_off", "counter", "invoice-activation", {
          activeInvoiceNo,
        }),
      );
      return { enabled: false, activeInvoiceNo };
    });

    revalidatePath("/invoices");
    revalidatePath("/invoices/new");
    return { ok: true, ...result };
  } catch (error) {
    console.error("Failed to toggle invoice activation:", error);
    return { ok: false, error: "Could not update invoice number activation" };
  }
}

export async function updateInvoice(id: string, input: unknown): Promise<Result> {
  const user = await requireModuleEditor("invoices", MANAGE);
  const parsed = invoiceInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const old = await getInvoice(id);
  if (!old) return { ok: false, error: "Invoice not found" };
  if (
    parsed.data.bookingId
    && parsed.data.bookingId !== old.bookingId
    && !(await getBooking(parsed.data.bookingId))
  ) {
    return { ok: false, error: "The selected booking could not be found" };
  }
  const previousPaths = new Set(old.attachments.map((attachment) => attachment.objectPath));
  if (parsed.data.attachments.some((attachment) =>
    !attachment.objectPath.startsWith(`invoice-documents/${user.uid}/`)
    && !previousPaths.has(attachment.objectPath))) {
    return { ok: false, error: "Invalid invoice attachment" };
  }
  const settings = await getSettings();
  const costAmount = toMinor(parsed.data.package.cost);
  const previousCost = old.package.cost;
  const packageCostNeedsRate = costAmount > 0
    && (previousCost?.amount !== costAmount || previousCost.currency !== parsed.data.currency);
  const paymentNeedsRate = parsed.data.payments.some((payment, index) => {
    const previousPayment = payment.paymentId
      ? old.payments.find((item) => item.paymentId === payment.paymentId)
      : old.payments[index];
    return previousPayment?.amount !== toMinor(payment.amount)
      || previousPayment.date !== payment.date
      || previousPayment.money?.currency !== parsed.data.currency;
  });
  if (
    (packageCostNeedsRate || paymentNeedsRate) && parsed.data.currency !== "INR"
    && (!settings.fx.rates[parsed.data.currency] || settings.fx.rates[parsed.data.currency] <= 0)
  ) {
    return { ok: false, error: `Set an exchange rate for ${parsed.data.currency} in Settings before recording invoice payments or package costs` };
  }
  const business = {
    name: settings.business.name || old.business.name,
    tagline: settings.business.tagline ?? old.business.tagline,
    gstin: settings.business.gstin ?? old.business.gstin,
    address: settings.business.address ?? old.business.address,
  };
  const invoice = buildInvoice(
    parsed.data,
    old.invoiceNo,
    business,
    settings.fx.rates,
    old,
  );
  const ref = adminDb.collection(COL.invoices).doc(id);

  try {
    await adminDb.runTransaction(async (tx) => {
      const current = await tx.get(ref);
      if (!current.exists || current.data()?.isDeleted) {
        throw new Error("Invoice not found");
      }
      if (!old.isStranger) {
        const duplicate = await tx.get(
          adminDb.collection(COL.invoices)
            .where("invoiceNo", "==", invoice.invoiceNo)
            .where("isDeleted", "==", false),
        );
        if (duplicate.docs.some((doc) => doc.id !== id)) {
          throw new Error("An invoice with this number already exists");
        }
      }
      tx.update(ref, {
        ...invoice,
        ...(old.isStranger ? { isStranger: true } : {}),
        ...(old.strangerSessionId ? { strangerSessionId: old.strangerSessionId } : {}),
        ...updateMeta(user),
      });
      tx.set(
        adminDb.collection(COL.auditLogs).doc(),
        auditEntry(user, "invoice.update", "invoice", id, {
          invoiceNo: invoice.invoiceNo, total: invoice.total,
        }),
      );
    });
  } catch (error) {
    if (error instanceof Error && error.message === "Invoice not found") {
      return { ok: false, error: error.message };
    }
    if (error instanceof Error && error.message === "An invoice with this number already exists") {
      return { ok: false, error: error.message };
    }
    throw error;
  }

  const updatedSnap = await ref.get();
  const updatedInvoice = updatedSnap.exists ? serializeDoc<Invoice>(updatedSnap) : undefined;

  revalidatePath("/invoices");
  revalidatePath("/invoices/strangers");
  revalidatePath("/finance");
  revalidatePath("/");
  revalidatePath(`/invoices/${id}`);
  revalidatePath(`/invoices/${id}/edit`);
  return { ok: true, id, invoiceNo: invoice.invoiceNo, invoice: updatedInvoice };
}

export async function uploadInvoiceDocument(formData: FormData) {
  const user = await requireModuleEditor("invoices", MANAGE);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false as const, error: "Choose a document to upload" };
  }
  if (!isInvoiceDocumentType(file.type) || file.size > MAX_DOCUMENT_SIZE) {
    return { ok: false as const, error: "Use a PDF, JPEG, PNG, WebP, or DOCX file up to 10 MB" };
  }
  const extension = DOCUMENT_TYPES[file.type];
  const storage = createInvoiceStorageConfig();
  if (!storage.ok) return { ok: false as const, error: storage.error };

  const objectPath = `invoice-documents/${user.uid}/${randomUUID()}.${extension}`;
  try {
    await storage.client.send(new PutObjectCommand({
      Bucket: storage.bucketName,
      Key: objectPath,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type,
      CacheControl: "private, no-store",
      Metadata: { "uploaded-by": user.uid },
    }));
  } catch (error) {
    console.error("Invoice document upload failed:", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return { ok: false as const, error: invoiceObjectStorageError(error) };
  } finally {
    storage.client.destroy();
  }

  const attachment: InvoiceAttachment = {
    id: randomUUID(),
    name: file.name.slice(0, 180),
    objectPath,
    contentType: file.type,
    size: file.size,
  };
  return { ok: true as const, attachment };
}

export async function deleteInvoice(id: string): Promise<Result> {
  if (!isValidDocId(id)) return { ok: false, error: "Invalid invoice ID" };
  try {
    const user = await requireModuleEditor("invoices", MANAGE);
    const invoiceRef = adminDb.collection(COL.invoices).doc(id);
    const invoicesCol = adminDb.collection(COL.invoices);
    const sessionRef = adminDb.collection(COL.counters).doc("invoice-stranger-session");

    const deletedInvoice = await adminDb.runTransaction(async (tx) => {
      const invoiceSnap = await tx.get(invoiceRef);
      if (!invoiceSnap.exists || invoiceSnap.data()?.isDeleted) {
        throw new InvoiceUserError("Invoice not found");
      }

      const invoice = serializeDoc<Invoice>(invoiceSnap);
      const parsedNo = parseInvoiceSequence(invoice.invoiceNo);
      const globalCounterRef = adminDb.collection(COL.counters).doc(GLOBAL_INVOICE_COUNTER_ID);

      const [globalCounterSnap, sessionSnap, activeInvoicesSnap] = await Promise.all([
        tx.get(globalCounterRef),
        tx.get(sessionRef),
        parsedNo
          ? tx.get(invoicesCol.where("isDeleted", "==", false).select("invoiceNo"))
          : Promise.resolve(null),
      ]);

      if (parsedNo && activeInvoicesSnap) {
        const currentGlobalVal = (globalCounterSnap.data()?.value as number | undefined) ?? 0;
        if (parsedNo.seq >= currentGlobalVal) {
          let maxRemainingSeq = 0;
          for (const doc of activeInvoicesSnap.docs) {
            if (doc.id === id) continue;
            const other = parseInvoiceSequence(String(doc.data()?.invoiceNo ?? ""));
            if (other && other.seq > maxRemainingSeq) {
              maxRemainingSeq = other.seq;
            }
          }
          tx.set(globalCounterRef, { value: maxRemainingSeq }, { merge: true });
        }
      }

      const sessionData = sessionSnap.data();
      if (
        invoice.strangerSessionId
        && sessionData?.active
        && sessionData.sessionId === invoice.strangerSessionId
      ) {
        const currentCount = typeof sessionData.invoiceCount === "number" ? sessionData.invoiceCount : 0;
        tx.set(
          sessionRef,
          {
            invoiceCount: Math.max(0, currentCount - 1),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      }

      tx.delete(invoiceRef);
      tx.set(
        adminDb.collection(COL.auditLogs).doc(),
        auditEntry(user, "invoice.delete", "invoice", id, {
          invoiceNo: invoice.invoiceNo,
          total: invoice.total,
        }),
      );
      return invoice;
    });

    const attachmentPaths = (deletedInvoice.attachments ?? [])
      .map((a) => a.objectPath)
      .filter((p): p is string => typeof p === "string" && p.startsWith("invoice-documents/"));
    await deleteInvoiceStorageObjects(attachmentPaths, "deleteInvoice");

    revalidatePath("/invoices");
    revalidatePath("/invoices/new");
    revalidatePath("/invoices/strangers");
    revalidatePath("/finance");
    revalidatePath("/");
    revalidatePath(`/invoices/${id}`);
    return { ok: true, id };
  } catch (error) {
    if (error instanceof InvoiceUserError) {
      return { ok: false, error: error.message };
    }
    console.error("[deleteInvoice]", error);
    return { ok: false, error: "Could not delete invoice. Please try again." };
  }
}
