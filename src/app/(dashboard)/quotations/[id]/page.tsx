import { notFound } from "next/navigation";
import { QuotationDocument } from "@/components/quotations/quotation-document";
import { PageHeader } from "@/components/shared/page-header";
import { requireModule } from "@/lib/auth/session";
import { getQuotation } from "@/lib/data/quotations";
import type { QuotationInput } from "@/lib/validators/quotation";
import { canManageAssignedModules } from "@/types/roles";
import { QuotationActions } from "./quotation-actions";

export const metadata = {
  title: "View Quotation | TG Tours and Travels",
};

export default async function ViewQuotationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireModule("quotations");
  const { id } = await params;
  const quotation = await getQuotation(id);
  if (!quotation) notFound();

  const values: QuotationInput = {
    quotationNo: quotation.quotationNo,
    quoteDate: quotation.quoteDate,
    validUntil: quotation.validUntil,
    status: quotation.status,
    company: quotation.company,
    customer: quotation.customer,
    trip: quotation.trip,
    charges: quotation.charges,
    advanceAmount: quotation.advanceAmount,
    amountInWords: quotation.amountInWords,
    terms: quotation.terms,
    payment: quotation.payment,
    footerMessage: quotation.footerMessage,
  };

  return (
    <>
      <PageHeader
        title={quotation.quotationNo}
        description={`${quotation.customer.name}${quotation.trip.endLocation ? ` · ${quotation.trip.endLocation}` : ""}`}
        actions={
          <QuotationActions
            quotation={quotation}
            values={values}
            canManage={canManageAssignedModules(user)}
          />
        }
      />
      <QuotationDocument values={values} />
    </>
  );
}
