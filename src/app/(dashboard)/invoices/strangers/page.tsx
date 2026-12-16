import { requireModuleEditor } from "@/lib/auth/session";
import { listBookings } from "@/lib/data/bookings";
import { ensureActiveStrangerSession, listStrangerSessionInvoices } from "@/lib/data/invoices";
import { listPackages } from "@/lib/data/packages";
import { convertMoneyEntryAmount } from "@/lib/finance/fx";
import { todayIST } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import type { InvoiceBookingOption } from "@/types/models";
import { InvoiceForm } from "../invoice-form";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Stranger Invoice Mode | TG Tours and Travels",
};

export default async function StrangersInvoicePage() {
  const user = await requireModuleEditor("invoices", ["admin", "manager"]);
  const today = todayIST();
  const [bookings, packages, settings, session] = await Promise.all([
    listBookings(),
    listPackages(),
    getSettings(),
    ensureActiveStrangerSession(user.uid),
  ]);
  const sessionInvoices = await listStrangerSessionInvoices(session.sessionId);

  const packageById = new Map(packages.map((pkg) => [pkg.id, pkg]));
  const options: InvoiceBookingOption[] = bookings.map((booking) => {
    const packageCost = packageById.get(booking.packageId)?.cost;
    const defaultPackageCost = packageCost
      ? convertMoneyEntryAmount(packageCost, booking.currency, settings.fx.rates)
      : undefined;
    return {
      id: booking.id,
      bookingNo: booking.bookingNo,
      title: booking.title,
      contactName: booking.contactName,
      destination: booking.destination,
      packageName: packageById.get(booking.packageId)?.name,
      travelStart: booking.travelStart,
      travelEnd: booking.travelEnd,
      memberCount: booking.memberCount,
      totalAmount: booking.totalAmount,
      currency: booking.currency,
      defaultPackageCost,
      packageCostConversionMissing: Boolean(packageCost && defaultPackageCost === undefined),
      status: booking.status,
    };
  });

  return (
    <InvoiceForm
      mode="stranger"
      strangerSession={{
        sessionId: session.sessionId,
        invoiceNo: session.invoiceNo,
        invoiceCount: sessionInvoices.length,
      }}
      initialSessionInvoices={sessionInvoices}
      bookings={options}
      business={settings.business}
      defaultTax={settings.gst}
      fxRates={settings.fx.rates}
      today={today}
      suggestedInvoiceNo={session.invoiceNo}
      showPageHeader
      headerTitle="Stranger Invoice Mode"
      headerDescription={`All invoices created in this session share invoice number ${session.invoiceNo} until you click Finish.`}
      backHref="/invoices"
      backLabel="Back to Invoices"
    />
  );
}
