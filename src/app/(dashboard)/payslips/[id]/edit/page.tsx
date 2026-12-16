import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requireModule } from "@/lib/auth/session";
import { getPayslipById, listPayslipEmployees, listSalaryConfigs } from "@/lib/data/payslips";
import { todayIST } from "@/lib/format";
import { PayslipEditorView } from "@/components/payslips/payslip-editor-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Edit Payslip | TG Tours and Travels",
};

export default async function EditPayslipPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireModule("payslips", ["admin", "manager"]);
  const { id } = await params;

  const [payslip, employees, salaryConfigs] = await Promise.all([
    getPayslipById(id),
    listPayslipEmployees(),
    listSalaryConfigs(),
  ]);

  if (!payslip) {
    return (
      <div className="rounded-xl border border-dashed p-8 text-center">
        <h2 className="text-lg font-semibold">Payslip not found</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The requested payslip record could not be found or has been deleted.
        </p>
        <Link href="/payslips" className={`${buttonVariants({ variant: "outline" })} mt-4`}>
          <ArrowLeft className="mr-1.5 size-4" /> Back to Payslips
        </Link>
      </div>
    );
  }

  return (
    <PayslipEditorView
      mode="edit"
      initialPayslip={payslip}
      employees={employees}
      salaryConfigs={salaryConfigs}
      today={todayIST()}
    />
  );
}

