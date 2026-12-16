import "server-only";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { EmployeeSalaryConfig, Payslip } from "@/types/models";

export type PayslipEmployee = {
  uid: string;
  name: string;
  email: string;
  disabled: boolean;
};

export async function listPayslipEmployees(): Promise<PayslipEmployee[]> {
  const employees: PayslipEmployee[] = [];
  let pageToken: string | undefined;

  do {
    const page = await adminAuth.listUsers(1000, pageToken);
    for (const user of page.users) {
      const role = user.customClaims?.role;
      if (role !== "employee" && role !== "staff" && role !== "manager") continue;
      employees.push({
        uid: user.uid,
        name: user.displayName?.trim() || user.email?.split("@")[0] || "Employee",
        email: user.email || "",
        disabled: user.disabled,
      });
    }
    pageToken = page.pageToken;
  } while (pageToken);

  return employees.sort((a, b) => a.name.localeCompare(b.name));
}

export async function listSalaryConfigs(): Promise<EmployeeSalaryConfig[]> {
  const snap = await adminDb
    .collection(COL.salaryConfigs)
    .where("isDeleted", "==", false)
    .get();

  return snap.docs
    .map((doc) => serializeDoc<EmployeeSalaryConfig>(doc))
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
}

export async function getPayslipById(id: string): Promise<Payslip | null> {
  const snap = await adminDb.collection(COL.payslips).doc(id).get();
  if (!snap.exists || snap.data()?.isDeleted) return null;
  return serializeDoc<Payslip>(snap);
}

export async function listPayslips(employeeId?: string): Promise<Payslip[]> {
  let q = adminDb.collection(COL.payslips).where("isDeleted", "==", false);
  if (employeeId) {
    q = q.where("employeeId", "==", employeeId);
  }
  const snap = await q.get();
  return snap.docs
    .map((doc) => serializeDoc<Payslip>(doc))
    .sort((a, b) => {
      const monthCmp = b.salaryMonth.localeCompare(a.salaryMonth);
      if (monthCmp !== 0) return monthCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });
}
