import "server-only";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import { listPayslips, listSalaryConfigs } from "@/lib/data/payslips";
import { listTargetsWithProgress } from "@/lib/data/targets";
import { isModuleKey, type EmployeeAccessMode, type ModuleKey } from "@/types/roles";
import type {
  Booking,
  EmployeeSalaryConfig,
  Payslip,
  TargetProgress,
} from "@/types/models";

export type PerformanceEmployeeRow = {
  uid: string;
  name: string;
  email: string;
  username: string;
  designation: string;
  department: string;
  joinedAt: string;
  disabled: boolean;
  accessMode: EmployeeAccessMode;
  modules: ModuleKey[];
  targetsCount: number;
  payslipsCount: number;
};

export type EmployeePerformanceProfile = {
  employee: PerformanceEmployeeRow;
  salaryConfig: EmployeeSalaryConfig | null;
  targets: TargetProgress[];
  targetSummary: {
    total: number;
    completed: number;
    pending: number;
    expired: number;
    paused: number;
    avgAchievementPct: number;
  };
  performance: {
    leadsHandled: number;
    leadsConverted: number;
    leadConversionPct: number;
    bookingsGenerated: number;
    completedBookings: number;
    customersAdded: number;
    revenueByCurrency: { currency: string; amount: number }[];
    recentBookings: Pick<Booking, "id" | "bookingNo" | "title" | "destination" | "totalAmount" | "currency" | "status" | "travelStart">[];
  };
  payslips: Payslip[];
};

export async function listPerformanceEmployees(): Promise<PerformanceEmployeeRow[]> {
  const [salaryConfigs, targetsSnap, payslipsSnap] = await Promise.all([
    listSalaryConfigs(),
    adminDb
      .collection(COL.targets)
      .where("isDeleted", "==", false)
      .select("employeeId")
      .get(),
    adminDb
      .collection(COL.payslips)
      .where("isDeleted", "==", false)
      .select("employeeId")
      .get(),
  ]);

  const configByUid = new Map(salaryConfigs.map((c) => [c.employeeId, c]));
  const targetCountByUid = new Map<string, number>();
  for (const doc of targetsSnap.docs) {
    const empId = doc.data()?.employeeId;
    if (typeof empId === "string") {
      targetCountByUid.set(empId, (targetCountByUid.get(empId) ?? 0) + 1);
    }
  }
  const payslipCountByUid = new Map<string, number>();
  for (const doc of payslipsSnap.docs) {
    const empId = doc.data()?.employeeId;
    if (typeof empId === "string") {
      payslipCountByUid.set(empId, (payslipCountByUid.get(empId) ?? 0) + 1);
    }
  }

  const rows: PerformanceEmployeeRow[] = [];
  let pageToken: string | undefined;
  do {
    const page = await adminAuth.listUsers(1000, pageToken);
    for (const user of page.users) {
      if (user.customClaims?.role !== "employee") continue;
      const cfg = configByUid.get(user.uid);
      const modules = Array.isArray(user.customClaims.modules)
        ? user.customClaims.modules.filter(isModuleKey)
        : [];
      const username =
        (user.customClaims?.username as string | undefined) ||
        (user.email ? user.email.split("@")[0].toLowerCase() : "");

      rows.push({
        uid: user.uid,
        name: user.displayName?.trim() || cfg?.employeeName || username || "Employee",
        email: user.email ?? "",
        username,
        designation: cfg?.designation || "",
        department: cfg?.department || "",
        joinedAt: user.metadata.creationTime || "",
        disabled: user.disabled,
        accessMode: user.customClaims.accessMode === "editor" ? "editor" : "viewer",
        modules,
        targetsCount: targetCountByUid.get(user.uid) ?? 0,
        payslipsCount: payslipCountByUid.get(user.uid) ?? 0,
      });
    }
    pageToken = page.pageToken;
  } while (pageToken);

  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
}

export async function getEmployeePerformanceProfile(
  uid: string,
): Promise<EmployeePerformanceProfile | null> {
  const authUser = await adminAuth.getUser(uid).catch(() => null);
  if (!authUser || authUser.customClaims?.role !== "employee") {
    return null;
  }

  const [salaryConfigs, empTargets, payslips, bookingsSnap, customersSnap, crmLeadsOwnerSnap, crmLeadsCreatorSnap] =
    await Promise.all([
      listSalaryConfigs(),
      listTargetsWithProgress({ employeeId: uid }),
      listPayslips(uid),
      adminDb
        .collection(COL.bookings)
        .where("createdBy", "==", uid)
        .where("isDeleted", "==", false)
        .get(),
      adminDb
        .collection(COL.customers)
        .where("createdBy", "==", uid)
        .where("isDeleted", "==", false)
        .select("createdAt")
        .get(),
      adminDb
        .collection(COL.crmLeads)
        .where("ownerId", "==", uid)
        .where("isDeleted", "==", false)
        .select("status", "convertedBookingId", "convertedAt")
        .get(),
      adminDb
        .collection(COL.crmLeads)
        .where("createdBy", "==", uid)
        .where("isDeleted", "==", false)
        .select("status", "convertedBookingId", "convertedAt")
        .get(),
    ]);

  const salaryConfig = salaryConfigs.find((c) => c.employeeId === uid) ?? null;

  const completed = empTargets.filter((t) => t.displayStatus === "completed").length;
  const pending = empTargets.filter((t) => t.displayStatus === "in_progress").length;
  const expired = empTargets.filter((t) => t.displayStatus === "expired").length;
  const paused = empTargets.filter((t) => t.displayStatus === "paused").length;
  const measurableTargets = empTargets.filter((t) => t.progressPercent !== null);
  const avgAchievementPct =
    measurableTargets.length > 0
      ? Math.round(
          (measurableTargets.reduce((sum, t) => sum + (t.progressPercent ?? 0), 0) /
            measurableTargets.length) *
            10,
        ) / 10
      : 0;

  // Deduplicate leads handled where employee is owner or creator
  const leadsMap = new Map<string, { status?: string; convertedBookingId?: string | null; convertedAt?: unknown }>();
  for (const doc of [...crmLeadsOwnerSnap.docs, ...crmLeadsCreatorSnap.docs]) {
    leadsMap.set(doc.id, doc.data());
  }
  const leadsHandled = leadsMap.size;
  let leadsConverted = 0;
  for (const lead of leadsMap.values()) {
    if (lead.convertedBookingId || lead.convertedAt || lead.status === "converted" || lead.status === "won") {
      leadsConverted += 1;
    }
  }
  const leadConversionPct =
    leadsHandled > 0 ? Math.round((leadsConverted / leadsHandled) * 1000) / 10 : 0;

  const bookings = bookingsSnap.docs.map((doc) => serializeDoc<Booking>(doc));
  const nonCancelledBookings = bookings.filter((b) => b.status !== "cancelled");
  const completedBookings = nonCancelledBookings.filter((b) => b.status === "completed").length;
  const revenueMap = new Map<string, number>();
  for (const b of nonCancelledBookings) {
    revenueMap.set(b.currency, (revenueMap.get(b.currency) ?? 0) + (b.totalAmount || 0));
  }
  const revenueByCurrency = Array.from(revenueMap, ([currency, amount]) => ({
    currency,
    amount,
  }));

  const recentBookings = [...bookings]
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
    .slice(0, 10)
    .map((b) => ({
      id: b.id,
      bookingNo: b.bookingNo,
      title: b.title,
      destination: b.destination,
      totalAmount: b.totalAmount,
      currency: b.currency,
      status: b.status,
      travelStart: b.travelStart,
    }));

  const modules = Array.isArray(authUser.customClaims.modules)
    ? authUser.customClaims.modules.filter(isModuleKey)
    : [];
  const username =
    (authUser.customClaims?.username as string | undefined) ||
    (authUser.email ? authUser.email.split("@")[0].toLowerCase() : "");

  return {
    employee: {
      uid: authUser.uid,
      name: authUser.displayName?.trim() || salaryConfig?.employeeName || username || "Employee",
      email: authUser.email ?? "",
      username,
      designation: salaryConfig?.designation || "",
      department: salaryConfig?.department || "",
      joinedAt: authUser.metadata.creationTime || "",
      disabled: authUser.disabled,
      accessMode: authUser.customClaims.accessMode === "editor" ? "editor" : "viewer",
      modules,
      targetsCount: empTargets.length,
      payslipsCount: payslips.length,
    },
    salaryConfig,
    targets: empTargets,
    targetSummary: {
      total: empTargets.length,
      completed,
      pending,
      expired,
      paused,
      avgAchievementPct,
    },
    performance: {
      leadsHandled,
      leadsConverted,
      leadConversionPct,
      bookingsGenerated: nonCancelledBookings.length,
      completedBookings,
      customersAdded: customersSnap.size,
      revenueByCurrency,
      recentBookings,
    },
    payslips,
  };
}
