import { requireModule } from "@/lib/auth/session";
import { listPayslipEmployees, listSalaryConfigs } from "@/lib/data/payslips";
import { todayIST } from "@/lib/format";
import { PayslipEditorView } from "@/components/payslips/payslip-editor-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Generate Payslip | TG Tours and Travels",
};

export default async function NewPayslipPage() {
  await requireModule("payslips", ["admin", "manager"]);
  const [employees, salaryConfigs] = await Promise.all([
    listPayslipEmployees(),
    listSalaryConfigs(),
  ]);

  return (
    <PayslipEditorView
      mode="create"
      employees={employees}
      salaryConfigs={salaryConfigs}
      today={todayIST()}
    />
  );
}

