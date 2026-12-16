import { requireModule } from "@/lib/auth/session";
import { listCrmActivities, listCrmEmployees, listCrmStages, listPipelineLeads } from "@/lib/data/crm";
import { listOrderSources } from "@/lib/data/order-sources";
import { CrmKanbanPipeline } from "./crm-kanban-pipeline";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "CRM Pipeline | TG Tours and Travels",
};

export default async function CrmPage() {
  const user = await requireModule("crm");
  const isEmployeeView = user.role === "employee";
  const viewerUid = isEmployeeView ? user.uid : undefined;
  const [stages, leads, employees, activities, orderSources] = await Promise.all([
    listCrmStages(),
    listPipelineLeads(viewerUid),
    isEmployeeView ? Promise.resolve([]) : listCrmEmployees(),
    listCrmActivities(viewerUid ? { viewerUid } : undefined),
    listOrderSources(),
  ]);

  return (
    <CrmKanbanPipeline
      initialStages={stages}
      initialLeads={leads}
      initialEmployees={employees}
      initialActivities={activities}
      initialOrderSources={orderSources
        .filter((s) => s.active)
        .map((s) => ({ id: s.id, name: s.name }))}
      isEmployeeView={isEmployeeView}
    />
  );
}

