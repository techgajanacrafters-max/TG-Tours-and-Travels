import { notFound } from "next/navigation";
import { requireModule } from "@/lib/auth/session";
import { listBookings } from "@/lib/data/bookings";
import { listExpenses } from "@/lib/data/expenses";
import { listVendorPayments } from "@/lib/data/vendor-payments";
import { getVendor } from "@/lib/data/vendors";
import { todayIST } from "@/lib/format";
import { canManageAssignedModules } from "@/types/roles";
import { VendorDetailView } from "../vendor-detail-view";

export default async function VendorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireModule("vendors");
  const canManage = canManageAssignedModules(user);

  const [vendor, allBookings, allExpenses, vendorPayments] = await Promise.all([
    getVendor(id),
    listBookings(),
    listExpenses(),
    listVendorPayments(id),
  ]);
  if (!vendor) notFound();

  const assignedBookings = allBookings.filter(
    (b) => b.vendorIds?.includes(id) || b.vendors?.some((v) => v.id === id),
  );
  const assignedBookingIds = new Set(assignedBookings.map((b) => b.id));
  const vendorNameLower = vendor.name.trim().toLowerCase();
  const vendorExpenses = allExpenses.filter(
    (e) =>
      e.bookingId &&
      assignedBookingIds.has(e.bookingId) &&
      (e.vendorId === id ||
        (!e.vendorId &&
          (e.vendor ?? "").trim().toLowerCase() === vendorNameLower)),
  );

  return (
    <VendorDetailView
      vendor={vendor}
      canManage={canManage}
      assignedBookings={assignedBookings}
      vendorExpenses={vendorExpenses}
      vendorPayments={vendorPayments}
      today={todayIST()}
    />
  );
}
