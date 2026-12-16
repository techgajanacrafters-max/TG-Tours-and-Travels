import Link from "next/link";
import { Users } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requireModule } from "@/lib/auth/session";
import { listInvoices } from "@/lib/data/invoices";
import { todayIST } from "@/lib/format";
import { canDownloadReports, canManageAssignedModules } from "@/types/roles";
import { InvoiceSearch } from "./invoice-search";

export default async function InvoicesPage() {
  const user = await requireModule("invoices");
  const invoices = await listInvoices();
  const canManage = canManageAssignedModules(user);

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Create and manage travel invoices, payments, and supporting documents."
        actions={
          canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/invoices/new" className={buttonVariants()}>
                + Create Invoice
              </Link>
              <Link
                href="/invoices/strangers"
                className={`${buttonVariants({ variant: "outline" })} border-amber-500/40 bg-amber-50 text-amber-900 hover:bg-amber-100 hover:text-amber-950 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/60`}
              >
                <Users className="mr-1.5 size-4" />
                Strangers
              </Link>
            </div>
          ) : undefined
        }
      />
      <InvoiceSearch
        invoices={invoices}
        canManage={canManage}
        canDownload={canDownloadReports(user)}
        today={todayIST()}
      />
    </>
  );
}
