import { QuotationForm } from "@/components/quotations/quotation-form";
import { PageHeader } from "@/components/shared/page-header";
import { requireModuleEditor } from "@/lib/auth/session";
import { suggestQuotationNumber } from "@/lib/data/quotations";
import { todayIST } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import {
  DEFAULT_QUOTATION_CHARGES,
  DEFAULT_QUOTATION_TERMS,
  type QuotationInput,
} from "@/lib/validators/quotation";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "New Quotation | TG Tours and Travels",
};

export default async function NewQuotationPage() {
  await requireModuleEditor("quotations");
  const today = todayIST();
  const validDate = new Date(`${today}T00:00:00.000Z`);
  validDate.setUTCDate(validDate.getUTCDate() + 7);
  const validUntil = validDate.toISOString().slice(0, 10);

  const [quotationNo, settings] = await Promise.all([
    suggestQuotationNumber(today),
    getSettings(),
  ]);

  const initialValues: QuotationInput = {
    quotationNo,
    quoteDate: today,
    validUntil,
    status: "draft",
    company: {
      name: settings.business.name || "TG Tours and Travels",
      phone: "",
      website: "",
      email: "",
      vehicleRegNo: "",
      busFeatures: "",
    },
    customer: {
      name: "",
      phone: "",
      address: "",
      purpose: "",
    },
    trip: {
      startLocation: "",
      endLocation: "",
      viaPlaces: "",
      startDateTime: "",
      returnDateTime: "",
      noOfDays: "",
      noOfPassengers: "",
      approxTotalKms: "",
      vehicleType: "",
    },
    charges: DEFAULT_QUOTATION_CHARGES.map((c) => ({ ...c })),
    advanceAmount: 0,
    amountInWords: "",
    terms: [...DEFAULT_QUOTATION_TERMS],
    payment: {
      bankName: "",
      accountNo: "",
      ifsc: "",
      upiId: "",
    },
    footerMessage: `Thank you for choosing ${settings.business.name || "TG Tours and Travels"}! Safe Travels.`,
  };

  return (
    <>
      <PageHeader
        title="Create Quotation"
        description="Prepare a travel quotation with trip details, charges, terms, and payment info."
      />
      <QuotationForm mode="create" initialValues={initialValues} />
    </>
  );
}
