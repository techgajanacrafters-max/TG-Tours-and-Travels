import Image from "next/image";
import { formatDate } from "@/lib/format";
import { numberToIndianRupeesWords } from "@/lib/amount-in-words";
import type { QuotationInput } from "@/lib/validators/quotation";

function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function QuotationDocument({ values }: { values: QuotationInput }) {
  const totalAmount = values.charges.reduce(
    (sum, row) => sum + (Number.isFinite(Number(row.amount)) ? Number(row.amount) : 0),
    0,
  );
  const advanceAmount = Math.max(0, Number(values.advanceAmount) || 0);
  const balancePayable = Math.max(0, totalAmount - advanceAmount);
  const amountInWords = values.amountInWords.trim()
    ? values.amountInWords.trim()
    : numberToIndianRupeesWords(totalAmount);

  const webLine = [values.company.website.trim(), values.company.email.trim()]
    .filter(Boolean)
    .join("  |  ");

  return (
    <article
      id="quotation-preview"
      className="mx-auto w-full max-w-[794px] bg-white p-5 text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-7 print:max-w-none print:p-0 print:shadow-none print:ring-0"
    >
      {/* Header */}
      <header className="flex flex-col gap-4 border-b-2 border-[#1B365D] pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="size-16 shrink-0 overflow-hidden rounded border border-slate-200 bg-white p-0.5">
            <Image
              src="/tg logo.jpeg"
              alt="TG Tours and Travels"
              width={1600}
              height={1600}
              unoptimized
              className="size-full object-contain"
              priority
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold tracking-wide text-[#1B365D] uppercase sm:text-xl">
              {values.company.name || "TG TOURS AND TRAVELS"}
            </h1>
            {values.company.phone.trim() && (
              <p className="mt-0.5 text-xs text-slate-700">
                Booking: {values.company.phone.trim()}
              </p>
            )}
            {webLine && (
              <p className="text-xs text-slate-600">{webLine}</p>
            )}
          </div>
        </div>

        <div className="w-full shrink-0 sm:w-44">
          <p className="mb-1 text-[10px] font-bold tracking-wider text-slate-700 uppercase">
            VEHICLE REG. NO
          </p>
          <div className="flex min-h-9 items-center justify-center border border-[#1B365D] px-2 py-1 text-center text-xs font-bold tracking-wider text-slate-900 uppercase">
            {values.company.vehicleRegNo.trim() || "—"}
          </div>
        </div>
      </header>

      {/* Quotation Banner + Meta */}
      <section className="mt-3 grid grid-cols-1 border border-[#1B365D] sm:grid-cols-4">
        <div className="flex items-center justify-center bg-[#1B365D] px-4 py-2.5 text-lg font-extrabold tracking-widest text-white uppercase">
          QUOTATION
        </div>
        <div className="border-t border-[#1B365D] px-3 py-1.5 sm:border-t-0 sm:border-l">
          <p className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">QUOTE NO</p>
          <p className="mt-0.5 text-xs font-bold text-slate-900">{values.quotationNo || "—"}</p>
        </div>
        <div className="border-t border-[#1B365D] px-3 py-1.5 sm:border-t-0 sm:border-l">
          <p className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">QUOTE DATE</p>
          <p className="mt-0.5 text-xs font-semibold text-slate-900">
            {values.quoteDate ? formatDate(values.quoteDate) : "—"}
          </p>
        </div>
        <div className="border-t border-[#1B365D] px-3 py-1.5 sm:border-t-0 sm:border-l">
          <p className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">VALID TILL</p>
          <p className="mt-0.5 text-xs font-semibold text-slate-900">
            {values.validUntil ? formatDate(values.validUntil) : "—"}
          </p>
        </div>
      </section>

      {/* QUOTATION TO */}
      <section className="mt-3 border border-[#1B365D]">
        <div className="bg-[#1B365D] px-3 py-1 text-[10px] font-bold tracking-wider text-white uppercase">
          QUOTATION TO
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3">
          <div className="border-b border-slate-300 px-3 py-1.5 sm:col-span-2 sm:border-r">
            <p className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">
              CUSTOMER NAME
            </p>
            <p className="mt-0.5 min-h-4 text-xs font-semibold text-slate-900">
              {values.customer.name || "—"}
            </p>
          </div>
          <div className="border-b border-slate-300 px-3 py-1.5">
            <p className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">
              CUSTOMER MOBILE NO
            </p>
            <p className="mt-0.5 min-h-4 text-xs font-semibold text-slate-900">
              {values.customer.phone || "—"}
            </p>
          </div>
          <div className="border-b border-slate-300 px-3 py-1.5 sm:col-span-2 sm:border-r sm:border-b-0">
            <p className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">
              CUSTOMER ADDRESS
            </p>
            <p className="mt-0.5 min-h-4 whitespace-pre-line text-xs text-slate-800">
              {values.customer.address || "—"}
            </p>
          </div>
          <div className="px-3 py-1.5">
            <p className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">
              PURPOSE / OCCASION
            </p>
            <p className="mt-0.5 min-h-4 text-xs text-slate-800">
              {values.customer.purpose || "—"}
            </p>
          </div>
        </div>
      </section>

      {/* TRIP DETAILS */}
      <section className="mt-3 border border-[#1B365D]">
        <div className="bg-[#1B365D] px-3 py-1 text-[10px] font-bold tracking-wider text-white uppercase">
          TRIP DETAILS
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3">
          <TripCell label="TRIP START LOCATION (From)" value={values.trip.startLocation} borderRight />
          <TripCell label="TRIP END LOCATION (To)" value={values.trip.endLocation} borderRight />
          <TripCell label="VIA / PLACES TO VISIT" value={values.trip.viaPlaces} />
          <TripCell label="START DATE & TIME" value={values.trip.startDateTime} borderRight />
          <TripCell label="RETURN DATE & TIME" value={values.trip.returnDateTime} borderRight />
          <TripCell label="NO. OF DAYS" value={values.trip.noOfDays} />
          <TripCell label="NO. OF PASSENGERS" value={values.trip.noOfPassengers} borderRight noBottom />
          <TripCell label="APPROX. TOTAL KMS" value={values.trip.approxTotalKms} borderRight noBottom />
          <TripCell label="VEHICLE TYPE" value={values.trip.vehicleType} noBottom />
        </div>
      </section>

      {/* QUOTATION CHARGES */}
      <section className="mt-3 border border-[#1B365D]">
        <div className="flex items-center justify-between bg-[#1B365D] px-3 py-1 text-[10px] font-bold tracking-wider text-white uppercase">
          <span>QUOTATION CHARGES</span>
          <span>₹</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1B365D] bg-slate-100 text-[10px] font-bold text-slate-800 uppercase">
                <th className="w-9 border-r border-slate-300 px-2 py-1.5 text-center">#</th>
                <th className="w-48 border-r border-slate-300 px-2.5 py-1.5 text-left">DESCRIPTION</th>
                <th className="border-r border-slate-300 px-2.5 py-1.5 text-left">CALCULATION / DETAILS</th>
                <th className="w-32 px-2.5 py-1.5 text-right">AMOUNT (₹)</th>
              </tr>
            </thead>
            <tbody>
              {values.charges.map((row, index) => (
                <tr key={row.id} className="border-b border-slate-300">
                  <td className="border-r border-slate-300 px-2 py-1.5 text-center text-slate-600">
                    {index + 1}
                  </td>
                  <td className="border-r border-slate-300 px-2.5 py-1.5 font-semibold text-slate-900">
                    {row.description}
                  </td>
                  <td className="border-r border-slate-300 px-2.5 py-1.5 text-slate-700">
                    {row.calculation || "—"}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-medium tabular-nums text-slate-900">
                    {Number(row.amount) > 0 ? formatINR(Number(row.amount)) : "—"}
                  </td>
                </tr>
              ))}
              <tr className="border-b border-slate-300 bg-slate-100 font-bold text-[#1B365D]">
                <td className="border-r border-slate-300 px-2 py-1.5" />
                <td colSpan={2} className="border-r border-slate-300 px-2.5 py-1.5 uppercase">
                  TOTAL QUOTED AMOUNT
                </td>
                <td className="px-2.5 py-1.5 text-right tabular-nums">
                  ₹ {formatINR(totalAmount)}
                </td>
              </tr>
              <tr className="border-b border-slate-300 font-semibold text-slate-800">
                <td className="border-r border-slate-300 px-2 py-1.5" />
                <td colSpan={2} className="border-r border-slate-300 px-2.5 py-1.5">
                  Advance to Confirm Booking
                </td>
                <td className="px-2.5 py-1.5 text-right tabular-nums">
                  {advanceAmount > 0 ? `₹ ${formatINR(advanceAmount)}` : "—"}
                </td>
              </tr>
              <tr className="border-b border-slate-300 font-bold text-slate-900">
                <td className="border-r border-slate-300 px-2 py-1.5" />
                <td colSpan={2} className="border-r border-slate-300 px-2.5 py-1.5">
                  Balance Payable
                </td>
                <td className="px-2.5 py-1.5 text-right tabular-nums">
                  ₹ {formatINR(balancePayable)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="px-3 py-1.5 text-xs">
          <span className="font-bold text-slate-800 uppercase">AMOUNT IN WORDS: </span>
          <span className="font-medium text-slate-900">{amountInWords}</span>
        </div>
      </section>

      <p className="mt-1 text-[10px] text-slate-500">
        Calculation column: e.g. &ldquo;420 KM × ₹32&rdquo; · &ldquo;2 days × ₹500&rdquo; · &ldquo;Included&rdquo; / &ldquo;Extra as actuals&rdquo;
      </p>

      {/* TERMS & CONDITIONS + PAYMENT DETAILS */}
      <section className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
        <div className="border border-[#1B365D] sm:col-span-7">
          <div className="bg-[#1B365D] px-3 py-1 text-[10px] font-bold tracking-wider text-white uppercase">
            TERMS &amp; CONDITIONS
          </div>
          <ol className="space-y-1 p-2.5 text-[11px] leading-snug text-slate-700">
            {values.terms
              .filter((t) => t.trim())
              .map((term, i) => (
                <li key={i}>
                  {i + 1}. {term}
                </li>
              ))}
          </ol>
        </div>

        <div className="border border-[#1B365D] sm:col-span-5">
          <div className="bg-[#1B365D] px-3 py-1 text-[10px] font-bold tracking-wider text-white uppercase">
            PAYMENT DETAILS
          </div>
          <div className="space-y-1.5 p-2.5 text-[11px] text-slate-800">
            <PaymentRow label="Bank" value={values.payment.bankName} />
            <PaymentRow label="A/c No" value={values.payment.accountNo} />
            <PaymentRow label="IFSC" value={values.payment.ifsc} />
            <PaymentRow label="UPI ID" value={values.payment.upiId} />
          </div>
        </div>
      </section>

      {/* Acceptance & Signature */}
      <section className="mt-10 grid grid-cols-2 gap-8 px-2 text-center text-xs">
        <div>
          <div className="mx-auto mb-1.5 w-52 border-b border-slate-500" />
          <p className="font-bold text-slate-800">Customer Acceptance (Sign &amp; Date)</p>
        </div>
        <div>
          <div className="mx-auto mb-1.5 w-52 border-b border-slate-500" />
          <p className="font-bold text-slate-800">
            For {values.company.name || "TG Tours and Travels"} — Authorised Signatory
          </p>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-5 border-t border-slate-300 pt-2 text-center">
        {values.company.busFeatures.trim() && (
          <p className="text-[10px] text-slate-600">{values.company.busFeatures.trim()}</p>
        )}
        <p className="mt-1 text-[11px] font-medium text-slate-500">
          {values.footerMessage || "Thank you for choosing TG Tours and Travels! Safe Travels."}
        </p>
      </footer>
    </article>
  );
}

function TripCell({
  label,
  value,
  borderRight,
  noBottom,
}: {
  label: string;
  value?: string;
  borderRight?: boolean;
  noBottom?: boolean;
}) {
  return (
    <div
      className={[
        "px-3 py-1.5",
        noBottom ? "border-b border-slate-300 sm:border-b-0" : "border-b border-slate-300",
        borderRight ? "sm:border-r" : "",
      ].join(" ")}
    >
      <p className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">{label}</p>
      <p className="mt-0.5 min-h-4 text-xs font-medium text-slate-900">{value?.trim() || "—"}</p>
    </div>
  );
}

function PaymentRow({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex gap-2">
      <span className="w-14 shrink-0 font-bold text-slate-700">{label}</span>
      <span className="min-w-0 break-all text-slate-900">{value?.trim() || "Not configured"}</span>
    </div>
  );
}
