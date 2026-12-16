import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requireModule } from "@/lib/auth/session";
import { listQuotations } from "@/lib/data/quotations";
import { canManageAssignedModules } from "@/types/roles";
import { QuotationsView } from "./quotations-view";

export const metadata = {
  title: "Quotation | TG Tours and Travels",
};

export default async function QuotationsPage() {
  const user = await requireModule("quotations");
  const quotations = await listQuotations();
  const canManage = canManageAssignedModules(user);

  return (
    <>
      <PageHeader
        title="Quotations"
        description="Create, manage, print, and download travel quotations."
        actions={
          canManage ? (
            <Link href="/quotations/new" className={buttonVariants()}>
              <Plus className="mr-2 size-4" /> Create Quotation
            </Link>
          ) : undefined
        }
      />
      <QuotationsView quotations={quotations} canManage={canManage} />
    </>
  );
}
