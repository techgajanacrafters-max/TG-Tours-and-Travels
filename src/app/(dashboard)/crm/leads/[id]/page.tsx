import { notFound } from "next/navigation";
import { requireModule } from "@/lib/auth/session";
import { getLeadDetailWithChatter, listCrmStages } from "@/lib/data/crm";
import { listOrderSources } from "@/lib/data/order-sources";
import { LeadDetailView } from "./lead-detail-view";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Lead Details | TG Tours and Travels",
};

export default async function LeadDetailPage({ params }: PageProps) {
  const user = await requireModule("crm");
  const { id } = await params;

  const [{ lead, chatter, activities }, stages, orderSources] = await Promise.all([
    getLeadDetailWithChatter(id, user.role === "employee" ? user.uid : undefined),
    listCrmStages(),
    listOrderSources(),
  ]);

  if (!lead) {
    notFound();
  }

  return (
    <LeadDetailView
      initialLead={lead}
      stages={stages}
      initialChatter={chatter}
      initialActivities={activities}
      orderSources={orderSources
        .filter((s) => s.active)
        .map((s) => ({ id: s.id, name: s.name }))}
    />
  );
}
