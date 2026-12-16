"use server";

import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { requireModule } from "@/lib/auth/session";
import { CURRENCY_CODES } from "@/lib/finance/currency";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { auditEntry, COL, createMeta, isValidDocId, updateMeta } from "@/lib/firestore/helpers";
import type { PayslipStatus, SalaryComponent } from "@/types/models";

const componentSchema = z.object({
  label: z.string().trim().min(1, "Component name is required").max(80),
  amount: z.number().int().min(0, "Amount cannot be negative").max(10_000_000_00),
});

const salaryConfigSchema = z.object({
  employeeId: z.string().trim().min(1, "Select an employee"),
  designation: z.string().trim().max(80).default(""),
  department: z.string().trim().max(80).default(""),
  currency: z.enum(CURRENCY_CODES).default("INR"),
  earnings: z.array(componentSchema).min(1, "Add at least one earning component"),
  deductions: z.array(componentSchema).default([]),
});

const createPayslipSchema = z.object({
  employeeId: z.string().trim().min(1, "Select an employee"),
  designation: z.string().trim().max(80).default(""),
  department: z.string().trim().max(80).default(""),
  salaryMonth: z.string().regex(/^\d{4}-\d{2}$/, "Select a valid salary month (YYYY-MM)"),
  payDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid pay date"),
  currency: z.enum(CURRENCY_CODES).default("INR"),
  earnings: z.array(componentSchema).min(1, "Add at least one earning component"),
  deductions: z.array(componentSchema).default([]),
  status: z.enum(["draft", "issued", "paid"]).default("issued"),
  notes: z.string().trim().max(500).default(""),
});

type Result = { ok: true; id?: string } | { ok: false; error: string };

function sumComponents(items: SalaryComponent[]) {
  return items.reduce((sum, item) => sum + item.amount, 0);
}

async function resolveEmployeeProfile(employeeId: string) {
  const authUser = await adminAuth.getUser(employeeId);
  return {
    name: authUser.displayName?.trim() || authUser.email?.split("@")[0] || "Employee",
    email: authUser.email || "",
  };
}

export async function saveEmployeeSalaryConfig(raw: unknown): Promise<Result> {
  const user = await requireModule("payslips", ["admin", "manager"]);
  const parsed = salaryConfigSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid salary configuration" };
  }

  const d = parsed.data;
  const profile = await resolveEmployeeProfile(d.employeeId).catch(() => null);
  if (!profile) return { ok: false, error: "Employee account not found" };

  const ref = adminDb.collection(COL.salaryConfigs).doc(d.employeeId);
  const existing = await ref.get();
  const meta = existing.exists ? updateMeta(user) : createMeta(user);

  const batch = adminDb.batch();
  batch.set(
    ref,
    {
      employeeId: d.employeeId,
      employeeName: profile.name,
      employeeEmail: profile.email,
      designation: d.designation,
      department: d.department,
      currency: d.currency,
      earnings: d.earnings,
      deductions: d.deductions,
      isDeleted: false,
      ...meta,
    },
    { merge: true },
  );
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "salary_config.save", "salaryConfig", d.employeeId, {
      employeeName: profile.name,
      currency: d.currency,
    }),
  );
  await batch.commit();

  revalidatePath("/payslips");
  return { ok: true, id: d.employeeId };
}

export async function createPayslip(raw: unknown): Promise<Result> {
  const user = await requireModule("payslips", ["admin", "manager"]);
  const parsed = createPayslipSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid payslip data" };
  }

  const d = parsed.data;
  const profile = await resolveEmployeeProfile(d.employeeId).catch(() => null);
  if (!profile) return { ok: false, error: "Employee account not found" };

  // Prevent duplicate payslips for the same employee and salary month
  const dupSnap = await adminDb
    .collection(COL.payslips)
    .where("employeeId", "==", d.employeeId)
    .where("salaryMonth", "==", d.salaryMonth)
    .where("isDeleted", "==", false)
    .limit(1)
    .get();

  if (!dupSnap.empty) {
    return {
      ok: false,
      error: `A payslip for ${profile.name} (${d.salaryMonth}) already exists.`,
    };
  }

  const totalEarnings = sumComponents(d.earnings);
  const totalDeductions = sumComponents(d.deductions);
  const netSalary = totalEarnings - totalDeductions;

  const counterRef = adminDb.collection(COL.counters).doc("payslips");
  const payslipRef = adminDb.collection(COL.payslips).doc();

  await adminDb.runTransaction(async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const nextSeq = Number(counterSnap.data()?.seq ?? 0) + 1;
    const payslipNo = `ADN-PAY-${String(nextSeq).padStart(4, "0")}`;

    tx.set(
      counterRef,
      { seq: nextSeq, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );

    tx.set(payslipRef, {
      payslipNo,
      employeeId: d.employeeId,
      employeeName: profile.name,
      employeeEmail: profile.email,
      designation: d.designation,
      department: d.department,
      salaryMonth: d.salaryMonth,
      payDate: d.payDate,
      currency: d.currency,
      earnings: d.earnings,
      deductions: d.deductions,
      totalEarnings,
      totalDeductions,
      netSalary,
      status: d.status,
      notes: d.notes,
      ...createMeta(user),
    });

    tx.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "payslip.create", "payslip", payslipRef.id, {
        payslipNo,
        employeeId: d.employeeId,
        salaryMonth: d.salaryMonth,
        netSalary,
      }),
    );
  });

  revalidatePath("/payslips");
  return { ok: true, id: payslipRef.id };
}

export async function updatePayslip(id: string, raw: unknown): Promise<Result> {
  const user = await requireModule("payslips", ["admin", "manager"]);
  const parsed = createPayslipSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid payslip data" };
  }

  const ref = adminDb.collection(COL.payslips).doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.isDeleted) {
    return { ok: false, error: "Payslip not found" };
  }

  const d = parsed.data;
  const profile = await resolveEmployeeProfile(d.employeeId).catch(() => null);
  if (!profile) return { ok: false, error: "Employee account not found" };

  // Prevent duplicate payslips for another record with the same employee + month
  const dupSnap = await adminDb
    .collection(COL.payslips)
    .where("employeeId", "==", d.employeeId)
    .where("salaryMonth", "==", d.salaryMonth)
    .where("isDeleted", "==", false)
    .get();

  const hasOtherDuplicate = dupSnap.docs.some((doc) => doc.id !== id);
  if (hasOtherDuplicate) {
    return {
      ok: false,
      error: `Another payslip for ${profile.name} (${d.salaryMonth}) already exists.`,
    };
  }

  const totalEarnings = sumComponents(d.earnings);
  const totalDeductions = sumComponents(d.deductions);
  const netSalary = totalEarnings - totalDeductions;

  const batch = adminDb.batch();
  batch.update(ref, {
    employeeId: d.employeeId,
    employeeName: profile.name,
    employeeEmail: profile.email,
    designation: d.designation,
    department: d.department,
    salaryMonth: d.salaryMonth,
    payDate: d.payDate,
    currency: d.currency,
    earnings: d.earnings,
    deductions: d.deductions,
    totalEarnings,
    totalDeductions,
    netSalary,
    status: d.status,
    notes: d.notes,
    ...updateMeta(user),
  });
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "payslip.update", "payslip", id, {
      employeeId: d.employeeId,
      salaryMonth: d.salaryMonth,
      netSalary,
    }),
  );
  await batch.commit();

  revalidatePath("/payslips");
  revalidatePath(`/payslips/${id}/edit`);
  return { ok: true, id };
}

export async function updatePayslipStatus(
  id: string,
  status: PayslipStatus,
): Promise<Result> {
  const user = await requireModule("payslips", ["admin", "manager"]);
  const ref = adminDb.collection(COL.payslips).doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.isDeleted) {
    return { ok: false, error: "Payslip not found" };
  }

  const batch = adminDb.batch();
  batch.update(ref, { status, ...updateMeta(user) });
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "payslip.status", "payslip", id, { status }),
  );
  await batch.commit();

  revalidatePath("/payslips");
  return { ok: true, id };
}

export async function deletePayslip(id: string): Promise<Result> {
  if (!isValidDocId(id)) return { ok: false, error: "Invalid payslip ID" };
  try {
    const user = await requireModule("payslips", ["admin", "manager"]);
    const ref = adminDb.collection(COL.payslips).doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.isDeleted) {
      return { ok: false, error: "Payslip not found" };
    }

    const batch = adminDb.batch();
    batch.delete(ref);
    batch.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "payslip.delete", "payslip", id),
    );
    await batch.commit();

    revalidatePath("/payslips");
    return { ok: true, id };
  } catch (error) {
    console.error("[deletePayslip]", error);
    return { ok: false, error: "Could not delete payslip. Please try again." };
  }
}
