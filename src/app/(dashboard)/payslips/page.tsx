import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requireModule } from "@/lib/auth/session";
import { listPayslipEmployees, listPayslips, listSalaryConfigs } from "@/lib/data/payslips";
import { todayIST } from "@/lib/format";
import { PayslipsView } from "./payslips-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Payslips | TG Tours and Travels",
};

export default async function PayslipsPage() {
  const user = await requireModule("payslips", ["admin", "manager", "employee"]);
  const isManager = user.role === "admin" || user.role === "manager";

  const [payslips, employees, salaryConfigs] = await Promise.all([
    listPayslips(isManager ? undefined : user.uid),
    isManager ? listPayslipEmployees() : Promise.resolve([]),
    isManager ? listSalaryConfigs() : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title="Payslips"
        description={
          isManager
            ? "Configure employee salary components, generate monthly payslips, and download PDF statements."
            : "View and download your monthly salary payslips."
        }
        actions={
          isManager ? (
            <Link href="/payslips/new" className={buttonVariants()}>
              <Plus className="mr-2 size-4" /> Generate Payslip
            </Link>
          ) : undefined
        }
      />
      <PayslipsView
        payslips={payslips}
        employees={employees}
        salaryConfigs={salaryConfigs}
        isManager={isManager}
        today={todayIST()}
      />
    </>
  );
}
