import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { requireModule } from "@/lib/auth/session";
import { getEmployeePerformanceProfile } from "@/lib/data/employee-performance";
import { EmployeeProfileView } from "@/components/employee-performance/employee-profile-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Employee Profile | Employee Performance | TG Tours and Travels",
};

export default async function EmployeePerformanceProfilePage({
  params,
}: {
  params: Promise<{ uid: string }>;
}) {
  const user = await requireModule("employee-performance", ["admin", "manager", "employee"]);
  const { uid } = await params;

  // Enforce strict server-side isolation: employees can only view their own profile
  if (user.role === "employee" && user.uid !== uid) {
    redirect(`/employee-performance/${user.uid}`);
  }

  const isManager = user.role === "admin" || user.role === "manager";
  const profile = await getEmployeePerformanceProfile(uid);
  if (!profile) notFound();

  return (
    <>
      <PageHeader
        title={profile.employee.name}
        description={
          [profile.employee.designation, profile.employee.department, profile.employee.email]
            .filter(Boolean)
            .join(" · ")
        }
        backHref={isManager ? "/employee-performance" : undefined}
        backLabel={isManager ? "Back to Employee Performance" : undefined}
      />
      <EmployeeProfileView profile={profile} isManager={isManager} />
    </>
  );
}
