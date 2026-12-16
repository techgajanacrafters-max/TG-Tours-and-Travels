import { notFound } from "next/navigation";
import { QuotationForm } from "@/components/quotations/quotation-form";
import { PageHeader } from "@/components/shared/page-header";
import { requireModuleEditor } from "@/lib/auth/session";
import { getQuotation } from "@/lib/data/quotations";
import type { QuotationInput } from "@/lib/validators/quotation";

export const metadata = {
  title: "Edit Quotation | TG Tours and Travels",
};

export default async function EditQuotationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireModuleEditor("quotations");
  const { id } = await params;
  const quotation = await getQuotation(id);
  if (!quotation) notFound();

  const initialValues: QuotationInput = {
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
        title={`Edit ${quotation.quotationNo}`}
        description={`Updating quotation for ${quotation.customer.name}`}
      />
      <QuotationForm mode="edit" quotationId={quotation.id} initialValues={initialValues} />
    </>
  );
}
