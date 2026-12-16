import { requireModule } from "@/lib/auth/session";
import { listCrmLeads } from "@/lib/data/crm";
import { LeadsView } from "./leads-view";

export const metadata = {
  title: "Leads Management | CRM",
};

export default async function LeadsPage() {
  const user = await requireModule("crm");
  const leads = await listCrmLeads(
    user.role === "employee" ? { viewerUid: user.uid } : undefined
  );
  return <LeadsView initialLeads={leads} />;
}
