"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, Eye, EyeOff, Plus, Printer, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createQuotation, updateQuotation } from "@/actions/quotations";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { numberToIndianRupeesWords } from "@/lib/amount-in-words";
import { downloadQuotationPdf } from "@/lib/reports/quotation-pdf";
import {
  QUOTATION_STATUSES,
  type QuotationInput,
  type QuotationStatus,
} from "@/lib/validators/quotation";
import { QuotationDocument } from "./quotation-document";

const STATUS_LABELS: Record<QuotationStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  rejected: "Rejected",
  expired: "Expired",
};

export function QuotationForm({
  mode,
  quotationId,
  initialValues,
}: {
  mode: "create" | "edit";
  quotationId?: string;
  initialValues: QuotationInput;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [values, setValues] = useState<QuotationInput>(initialValues);
  const [customWords, setCustomWords] = useState(
    Boolean(initialValues.amountInWords.trim()),
  );

  const totalAmount = useMemo(
    () =>
      values.charges.reduce(
        (sum, r) => sum + (Number.isFinite(Number(r.amount)) ? Number(r.amount) : 0),
        0,
      ),
    [values.charges],
  );
  const advanceAmount = Math.max(0, Number(values.advanceAmount) || 0);
  const balancePayable = Math.max(0, totalAmount - advanceAmount);
  const computedWords = useMemo(
    () => numberToIndianRupeesWords(totalAmount),
    [totalAmount],
  );

  const displayValues: QuotationInput = useMemo(
    () => ({
      ...values,
      amountInWords: customWords ? values.amountInWords : computedWords,
    }),
    [computedWords, customWords, values],
  );

  function updateCompany(field: keyof QuotationInput["company"], val: string) {
    setValues((prev) => ({ ...prev, company: { ...prev.company, [field]: val } }));
  }

  function updateCustomer(field: keyof QuotationInput["customer"], val: string) {
    setValues((prev) => ({ ...prev, customer: { ...prev.customer, [field]: val } }));
  }

  function updateTrip(field: keyof QuotationInput["trip"], val: string) {
    setValues((prev) => ({ ...prev, trip: { ...prev.trip, [field]: val } }));
  }

  function updatePayment(field: keyof QuotationInput["payment"], val: string) {
    setValues((prev) => ({ ...prev, payment: { ...prev.payment, [field]: val } }));
  }

  function updateCharge(index: number, field: "description" | "calculation" | "amount", val: string) {
    setValues((prev) => {
      const next = [...prev.charges];
      const row = { ...next[index] };
      if (field === "amount") {
        row.amount = Math.max(0, Number(val) || 0);
      } else {
        row[field] = val;
      }
      next[index] = row;
      return { ...prev, charges: next };
    });
  }

  function addChargeRow() {
    setValues((prev) => ({
      ...prev,
      charges: [
        ...prev.charges,
        {
          id: `charge-${Date.now()}-${prev.charges.length + 1}`,
          description: "",
          calculation: "",
          amount: 0,
        },
      ],
    }));
  }

  function removeChargeRow(index: number) {
    setValues((prev) => {
      if (prev.charges.length <= 1) return prev;
      return {
        ...prev,
        charges: prev.charges.filter((_, i) => i !== index),
      };
    });
  }

  function updateTerm(index: number, val: string) {
    setValues((prev) => {
      const next = [...prev.terms];
      next[index] = val;
      return { ...prev, terms: next };
    });
  }

  function addTerm() {
    setValues((prev) => ({ ...prev, terms: [...prev.terms, ""] }));
  }

  function removeTerm(index: number) {
    setValues((prev) => ({
      ...prev,
      terms: prev.terms.filter((_, i) => i !== index),
    }));
  }

  async function handleDownloadPdf() {
    setDownloadingPdf(true);
    try {
      await downloadQuotationPdf(displayValues);
    } catch (err) {
      console.error("Quotation PDF error:", err);
      toast.error("Could not generate PDF. Please try again.");
    } finally {
      setDownloadingPdf(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const payload: QuotationInput = {
        ...displayValues,
        terms: displayValues.terms.map((t) => t.trim()).filter(Boolean),
      };
      const result =
        mode === "create"
          ? await createQuotation(payload)
          : await updateQuotation(quotationId!, payload);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(mode === "create" ? "Quotation created" : "Quotation updated");
      const targetId =
        mode === "create" && "id" in result ? result.id : quotationId;
      router.push(targetId ? `/quotations/${targetId}` : "/quotations");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href="/quotations" className={buttonVariants({ variant: "outline" })}>
          <ArrowLeft className="mr-2 size-4" /> Back to Quotations
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowPreview((p) => !p)}
          >
            {showPreview ? <EyeOff className="mr-2 size-4" /> : <Eye className="mr-2 size-4" />}
            {showPreview ? "Hide A4 Preview" : "Show A4 Preview"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setShowPreview(true);
              setTimeout(() => window.print(), 100);
            }}
          >
            <Printer className="mr-2 size-4" /> Print
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={downloadingPdf}
            onClick={handleDownloadPdf}
          >
            <Download className="mr-2 size-4" />
            {downloadingPdf ? "Generating PDF…" : "Download PDF"}
          </Button>
          <Button type="submit" form="quotation-form" disabled={pending}>
            <Save className="mr-2 size-4" />
            {pending ? "Saving…" : mode === "create" ? "Save Quotation" : "Update Quotation"}
          </Button>
        </div>
      </div>

      {showPreview && (
        <div className="rounded-lg border bg-muted/30 p-3 sm:p-6 print:border-0 print:bg-transparent print:p-0">
          <QuotationDocument values={displayValues} />
        </div>
      )}

      <form id="quotation-form" onSubmit={handleSubmit} className="space-y-6 print:hidden">
        {/* A & B: Company & Quotation Info */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Company Details</CardTitle>
              <CardDescription>Displayed in the quotation header.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="companyName">Company Name</Label>
                <Input
                  id="companyName"
                  value={values.company.name}
                  onChange={(e) => updateCompany("name", e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="companyPhone">Booking Phone(s)</Label>
                <Input
                  id="companyPhone"
                  placeholder="+91 98765 43210"
                  value={values.company.phone}
                  onChange={(e) => updateCompany("phone", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vehicleRegNo">Vehicle Reg. No</Label>
                <Input
                  id="vehicleRegNo"
                  placeholder="PY 01 AB 1234"
                  value={values.company.vehicleRegNo}
                  onChange={(e) => updateCompany("vehicleRegNo", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="companyWebsite">Website</Label>
                <Input
                  id="companyWebsite"
                  placeholder="www.tgtoursandtravels.com"
                  value={values.company.website}
                  onChange={(e) => updateCompany("website", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="companyEmail">Email</Label>
                <Input
                  id="companyEmail"
                  type="email"
                  placeholder="info@tgtoursandtravels.com"
                  value={values.company.email}
                  onChange={(e) => updateCompany("email", e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="busFeatures">Vehicle Features Line (Optional Footer)</Label>
                <Input
                  id="busFeatures"
                  placeholder="e.g. 21 Seater Pushback · AC · Music System"
                  value={values.company.busFeatures}
                  onChange={(e) => updateCompany("busFeatures", e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quotation Information</CardTitle>
              <CardDescription>Number, validity dates, and current status.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="quotationNo">Quotation Number</Label>
                <Input
                  id="quotationNo"
                  value={values.quotationNo}
                  onChange={(e) => setValues((p) => ({ ...p, quotationNo: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quoteDate">Quotation Date</Label>
                <Input
                  id="quoteDate"
                  type="date"
                  value={values.quoteDate}
                  onChange={(e) => setValues((p) => ({ ...p, quoteDate: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="validUntil">Valid Until</Label>
                <Input
                  id="validUntil"
                  type="date"
                  value={values.validUntil}
                  onChange={(e) => setValues((p) => ({ ...p, validUntil: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="status">Status</Label>
                <Select
                  value={values.status}
                  onValueChange={(v) => {
                    if (v) setValues((p) => ({ ...p, status: v as QuotationStatus }));
                  }}
                >
                  <SelectTrigger id="status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUOTATION_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* C: Customer Details */}
        <Card>
          <CardHeader>
            <CardTitle>Customer Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="custName">Customer Name *</Label>
              <Input
                id="custName"
                value={values.customer.name}
                onChange={(e) => updateCustomer("name", e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="custPhone">Customer Mobile No</Label>
              <Input
                id="custPhone"
                value={values.customer.phone}
                onChange={(e) => updateCustomer("phone", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="custAddress">Customer Address</Label>
              <Textarea
                id="custAddress"
                rows={2}
                value={values.customer.address}
                onChange={(e) => updateCustomer("address", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="custPurpose">Purpose / Occasion</Label>
              <Input
                id="custPurpose"
                placeholder="e.g. Family Tour / College Trip / Wedding"
                value={values.customer.purpose}
                onChange={(e) => updateCustomer("purpose", e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* D: Trip Details */}
        <Card>
          <CardHeader>
            <CardTitle>Trip Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="startLocation">Trip Start Location (From)</Label>
              <Input
                id="startLocation"
                value={values.trip.startLocation}
                onChange={(e) => updateTrip("startLocation", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="endLocation">Trip End Location (To)</Label>
              <Input
                id="endLocation"
                value={values.trip.endLocation}
                onChange={(e) => updateTrip("endLocation", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="viaPlaces">Via / Places to Visit</Label>
              <Input
                id="viaPlaces"
                value={values.trip.viaPlaces}
                onChange={(e) => updateTrip("viaPlaces", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="startDateTime">Start Date &amp; Time</Label>
              <Input
                id="startDateTime"
                placeholder="e.g. 20 Dec 2026, 06:00 AM"
                value={values.trip.startDateTime}
                onChange={(e) => updateTrip("startDateTime", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="returnDateTime">Return Date &amp; Time</Label>
              <Input
                id="returnDateTime"
                placeholder="e.g. 22 Dec 2026, 10:00 PM"
                value={values.trip.returnDateTime}
                onChange={(e) => updateTrip("returnDateTime", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="noOfDays">No. of Days</Label>
              <Input
                id="noOfDays"
                placeholder="e.g. 3 Days / 2 Nights"
                value={values.trip.noOfDays}
                onChange={(e) => updateTrip("noOfDays", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="noOfPassengers">No. of Passengers</Label>
              <Input
                id="noOfPassengers"
                placeholder="e.g. 21"
                value={values.trip.noOfPassengers}
                onChange={(e) => updateTrip("noOfPassengers", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="approxTotalKms">Approx. Total KMs</Label>
              <Input
                id="approxTotalKms"
                placeholder="e.g. 420 KM"
                value={values.trip.approxTotalKms}
                onChange={(e) => updateTrip("approxTotalKms", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vehicleType">Vehicle Type</Label>
              <Input
                id="vehicleType"
                placeholder="e.g. 21 Seater AC Pushback"
                value={values.trip.vehicleType}
                onChange={(e) => updateTrip("vehicleType", e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* E: Quotation Charges */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Quotation Charges (₹)</CardTitle>
              <CardDescription>
                Totals, balance payable, and amount in words update automatically.
              </CardDescription>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addChargeRow}>
              <Plus className="mr-1.5 size-4" /> Add Row
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {values.charges.map((row, idx) => (
                <div
                  key={row.id}
                  className="grid grid-cols-1 gap-2 rounded-md border p-3 sm:grid-cols-12 sm:items-center sm:border-0 sm:p-0"
                >
                  <div className="text-xs font-medium text-muted-foreground sm:col-span-1 sm:text-center">
                    #{idx + 1}
                  </div>
                  <div className="sm:col-span-4">
                    <Input
                      placeholder="Description"
                      value={row.description}
                      onChange={(e) => updateCharge(idx, "description", e.target.value)}
                      required
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <Input
                      placeholder='e.g. "420 KM × ₹32" or "Included"'
                      value={row.calculation}
                      onChange={(e) => updateCharge(idx, "calculation", e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="0"
                      value={row.amount || ""}
                      onChange={(e) => updateCharge(idx, "amount", e.target.value)}
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={values.charges.length <= 1}
                      onClick={() => removeChargeRow(idx)}
                      aria-label="Remove charge row"
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 rounded-lg border bg-muted/30 p-4 sm:grid-cols-3">
              <div>
                <Label className="text-xs text-muted-foreground">Total Quoted Amount</Label>
                <p className="mt-1 text-lg font-bold">
                  ₹ {totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="advanceAmount" className="text-xs text-muted-foreground">
                  Advance to Confirm Booking (₹)
                </Label>
                <Input
                  id="advanceAmount"
                  type="number"
                  min={0}
                  step="0.01"
                  value={values.advanceAmount || ""}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      advanceAmount: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Balance Payable</Label>
                <p className="mt-1 text-lg font-bold text-primary">
                  ₹ {balancePayable.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="space-y-1 sm:col-span-3">
                <div className="flex items-center justify-between">
                  <Label htmlFor="amountInWords" className="text-xs text-muted-foreground">
                    Amount in Words
                  </Label>
                  {customWords && (
                    <button
                      type="button"
                      className="text-xs text-primary hover:underline"
                      onClick={() => setCustomWords(false)}
                    >
                      Reset to auto
                    </button>
                  )}
                </div>
                <Input
                  id="amountInWords"
                  value={customWords ? values.amountInWords : computedWords}
                  onChange={(e) => {
                    setCustomWords(true);
                    setValues((p) => ({ ...p, amountInWords: e.target.value }));
                  }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* F & G: Terms & Payment Details */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle>Terms &amp; Conditions</CardTitle>
              <Button type="button" variant="outline" size="sm" onClick={addTerm}>
                <Plus className="mr-1.5 size-4" /> Add Term
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {values.terms.map((term, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-5 text-xs text-muted-foreground">{idx + 1}.</span>
                  <Input
                    value={term}
                    onChange={(e) => updateTerm(idx, e.target.value)}
                    placeholder="Enter term..."
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeTerm(idx)}
                    aria-label="Remove term"
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payment Details</CardTitle>
              <CardDescription>
                Enter your TG Tours and Travels bank / UPI details to display on the quotation.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="bankName">Bank Name &amp; Branch</Label>
                <Input
                  id="bankName"
                  placeholder="e.g. State Bank of India, Puducherry"
                  value={values.payment.bankName}
                  onChange={(e) => updatePayment("bankName", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="accountNo">Account Number</Label>
                <Input
                  id="accountNo"
                  placeholder="Enter account number"
                  value={values.payment.accountNo}
                  onChange={(e) => updatePayment("accountNo", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ifsc">IFSC Code</Label>
                <Input
                  id="ifsc"
                  placeholder="e.g. SBIN0000001"
                  value={values.payment.ifsc}
                  onChange={(e) => updatePayment("ifsc", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="upiId">UPI ID</Label>
                <Input
                  id="upiId"
                  placeholder="e.g. tgtoursandtravels@upi"
                  value={values.payment.upiId}
                  onChange={(e) => updatePayment("upiId", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="footerMessage">Footer Thank-You Message</Label>
                <Input
                  id="footerMessage"
                  value={values.footerMessage}
                  onChange={(e) => setValues((p) => ({ ...p, footerMessage: e.target.value }))}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="flex justify-end gap-3">
          <Link href="/quotations" className={buttonVariants({ variant: "outline" })}>
            Cancel
          </Link>
          <Button type="submit" disabled={pending}>
            <Save className="mr-2 size-4" />
            {pending ? "Saving…" : mode === "create" ? "Save Quotation" : "Update Quotation"}
          </Button>
        </div>
      </form>
    </div>
  );
}
