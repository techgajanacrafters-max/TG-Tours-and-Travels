"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { createVendorPayment, deleteVendorPayment } from "@/actions/vendor-payments";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CURRENCY_CODES, formatMoney, type CurrencyCode } from "@/lib/finance/currency";
import { formatDate } from "@/lib/format";
import type { Booking, FinanceExpense, Vendor, VendorPayment, VendorPaymentType } from "@/types/models";

const PAYMENT_TYPE_LABEL: Record<VendorPaymentType, string> = {
  advance: "Advance",
  additional: "Additional",
  refund: "Refund / Adjustment",
};

export function VendorSettlementPanel({
  vendor,
  assignedBookings,
  expenses,
  payments,
  canManage,
  today,
}: {
  vendor: Vendor;
  assignedBookings: Booking[];
  expenses: FinanceExpense[];
  payments: VendorPayment[];
  canManage: boolean;
  today: string;
}) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [bookingId, setBookingId] = useState<string>(assignedBookings[0]?.id ?? "");
  const [paymentType, setPaymentType] = useState<VendorPaymentType>("advance");
  const [date, setDate] = useState<string>(today);
  const [amount, setAmount] = useState<string>("");
  const [currency, setCurrency] = useState<CurrencyCode>("INR");
  const [method, setMethod] = useState<"cash" | "upi" | "bank" | "card" | "other">("bank");
  const [reference, setReference] = useState<string>("");
  const [note, setNote] = useState<string>("");

  const serviceLabel = vendor.type === "travels" ? "Travels Service" : "Hotel Service";

  const rows = assignedBookings.map((b) => {
    const bExpenses = expenses.filter((e) => e.bookingId === b.id);
    const bPayments = payments.filter((p) => p.bookingId === b.id);

    const totalExpense = bExpenses.reduce((s, e) => s + e.money.amount, 0);
    const advancePaid = bPayments
      .filter((p) => p.paymentType === "advance")
      .reduce((s, p) => s + p.amount, 0);
    const additionalPaid = bPayments
      .filter((p) => p.paymentType === "additional")
      .reduce((s, p) => s + p.amount, 0);
    const refunds = bPayments
      .filter((p) => p.paymentType === "refund")
      .reduce((s, p) => s + p.amount, 0);
    const totalPaid = advancePaid + additionalPaid - refunds;
    const pending = Math.max(0, totalExpense - totalPaid);
    const overpaid = Math.max(0, totalPaid - totalExpense);
    const rowCurrency = bExpenses[0]?.money.currency ?? bPayments[0]?.currency ?? b.currency ?? "INR";

    return {
      booking: b,
      totalExpense,
      advancePaid,
      additionalPaid,
      refunds,
      totalPaid,
      pending,
      overpaid,
      currency: rowCurrency,
    };
  });

  const summary = rows.reduce(
    (acc, r) => ({
      totalExpense: acc.totalExpense + r.totalExpense,
      advancePaid: acc.advancePaid + r.advancePaid,
      additionalPaid: acc.additionalPaid + r.additionalPaid,
      totalPaid: acc.totalPaid + r.totalPaid,
      pending: acc.pending + r.pending,
    }),
    { totalExpense: 0, advancePaid: 0, additionalPaid: 0, totalPaid: 0, pending: 0 },
  );

  function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    const num = Number(amount);
    if (!bookingId) {
      toast.error("Please select an assigned booking.");
      return;
    }
    if (!num || num <= 0) {
      toast.error("Enter a valid positive amount.");
      return;
    }
    startSaving(async () => {
      const res = await createVendorPayment({
        vendorId: vendor.id,
        bookingId,
        paymentType,
        date,
        amount: num,
        currency,
        method,
        reference,
        note,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Vendor payment recorded");
      setAmount("");
      setReference("");
      setNote("");
      router.refresh();
    });
  }

  async function handleDeletePayment(paymentId: string) {
    setDeletingId(paymentId);
    const res = await deleteVendorPayment(paymentId, vendor.id);
    setDeletingId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Payment deleted");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* Overall Financial Summary */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Wallet className="size-4 text-primary" />
            Overall Vendor Financial Summary
          </CardTitle>
          <CardDescription>
            Aggregated across all {assignedBookings.length} assigned booking{assignedBookings.length === 1 ? "" : "s"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="text-muted-foreground text-xs">Assigned Bookings</p>
            <p className="mt-1 text-lg font-bold">{assignedBookings.length}</p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="text-muted-foreground text-xs">Total Vendor Expenses</p>
            <p className="mt-1 text-lg font-bold">{formatMoney(summary.totalExpense, "INR")}</p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="text-muted-foreground text-xs">Total Advance Paid</p>
            <p className="mt-1 text-lg font-bold">{formatMoney(summary.advancePaid, "INR")}</p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="text-muted-foreground text-xs">Additional Payments</p>
            <p className="mt-1 text-lg font-bold">{formatMoney(summary.additionalPaid, "INR")}</p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="text-muted-foreground text-xs">Total Amount Paid</p>
            <p className="mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">
              {formatMoney(summary.totalPaid, "INR")}
            </p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="text-muted-foreground text-xs">Pending Settlement</p>
            <p className="mt-1 text-lg font-bold text-amber-600 dark:text-amber-400">
              {formatMoney(summary.pending, "INR")}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Booking-wise Settlement Breakdown */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Booking-wise Settlement Tracking</CardTitle>
          <CardDescription>
            Click any booking to open its details and expense breakdown.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              This vendor is not assigned to any bookings yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2.5 font-medium">Booking</th>
                    <th className="px-3 py-2.5 font-medium">Customer / Group</th>
                    <th className="px-3 py-2.5 font-medium">Service</th>
                    <th className="px-3 py-2.5 text-right font-medium">Vendor Expense</th>
                    <th className="px-3 py-2.5 text-right font-medium">Advance Paid</th>
                    <th className="px-3 py-2.5 text-right font-medium">Additional Paid</th>
                    <th className="px-3 py-2.5 text-right font-medium">Total Paid</th>
                    <th className="px-3 py-2.5 text-right font-medium">Pending Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.booking.id} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/bookings/${r.booking.id}`}
                          className="font-medium text-primary hover:underline block"
                        >
                          {r.booking.bookingNo}
                        </Link>
                        <span className="text-muted-foreground text-xs">{r.booking.title}</span>
                      </td>
                      <td className="px-3 py-2.5">{r.booking.contactName || "—"}</td>
                      <td className="px-3 py-2.5 text-xs">{serviceLabel}</td>
                      <td className="px-3 py-2.5 text-right font-medium">
                        {formatMoney(r.totalExpense, r.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {formatMoney(r.advancePaid, r.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {formatMoney(r.additionalPaid, r.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatMoney(r.totalPaid, r.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">
                        <span className={r.pending > 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}>
                          {formatMoney(r.pending, r.currency)}
                        </span>
                        {r.overpaid > 0 && (
                          <span className="block text-[11px] font-normal text-blue-600 dark:text-blue-400">
                            Overpaid: {formatMoney(r.overpaid, r.currency)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Record Payment + History */}
      {(canManage || payments.length > 0) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Vendor Payments &amp; History</CardTitle>
            <CardDescription>
              Payments are linked directly to a specific booking and vendor.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            {canManage && assignedBookings.length > 0 && (
              <form onSubmit={handleRecordPayment} className="space-y-3 rounded-lg border bg-muted/20 p-4">
                <h4 className="text-sm font-semibold">Record Vendor Payment</h4>
                <div className="space-y-1.5">
                  <Label htmlFor="vp-booking">Assigned Booking</Label>
                  <select
                    id="vp-booking"
                    value={bookingId}
                    onChange={(e) => setBookingId(e.target.value)}
                    className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
                  >
                    {assignedBookings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bookingNo} — {b.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="vp-type">Payment Type</Label>
                    <select
                      id="vp-type"
                      value={paymentType}
                      onChange={(e) => setPaymentType(e.target.value as VendorPaymentType)}
                      className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
                    >
                      <option value="advance">Advance</option>
                      <option value="additional">Additional Payment</option>
                      <option value="refund">Refund / Adjustment</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vp-date">Date</Label>
                    <Input
                      id="vp-date"
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="vp-amount">Amount</Label>
                    <Input
                      id="vp-amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vp-currency">Currency</Label>
                    <select
                      id="vp-currency"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                      className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
                    >
                      {CURRENCY_CODES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vp-method">Method</Label>
                    <select
                      id="vp-method"
                      value={method}
                      onChange={(e) => setMethod(e.target.value as typeof method)}
                      className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
                    >
                      <option value="bank">Bank Transfer</option>
                      <option value="upi">UPI</option>
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="vp-ref">Reference (optional)</Label>
                    <Input
                      id="vp-ref"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="UTR / Txn ID"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vp-note">Note (optional)</Label>
                    <Input
                      id="vp-note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Remarks"
                    />
                  </div>
                </div>
                <Button type="submit" disabled={saving} className="w-full sm:w-auto">
                  <Plus className="mr-1.5 size-4" />
                  {saving ? "Recording…" : "Record Payment"}
                </Button>
              </form>
            )}

            <div className="space-y-2.5">
              <h4 className="text-sm font-semibold">Payment History ({payments.length})</h4>
              {payments.length === 0 ? (
                <p className="text-muted-foreground text-sm">No vendor payments recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {payments.map((p) => (
                    <div key={p.id} className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/bookings/${p.bookingId}`} className="font-medium text-primary hover:underline">
                            {p.bookingNo}
                          </Link>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                            {PAYMENT_TYPE_LABEL[p.paymentType]}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            {formatDate(p.date)} · {p.method.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-muted-foreground text-xs truncate">
                          {p.bookingTitle}{p.reference ? ` · Ref: ${p.reference}` : ""}{p.note ? ` · ${p.note}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold">{formatMoney(p.amount, p.currency)}</span>
                        {canManage && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={deletingId === p.id}
                            onClick={() => handleDeletePayment(p.id)}
                            title="Delete payment"
                          >
                            <Trash2 className="size-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
