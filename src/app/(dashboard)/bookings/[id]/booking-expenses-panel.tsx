"use client";

import { Fragment, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FileText, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createExpense, deleteExpense } from "@/actions/expenses";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  CURRENCIES,
  CURRENCY_CODES,
  formatMoney,
  type CurrencyCode,
} from "@/lib/finance/currency";
import { formatDate } from "@/lib/format";
import type { FinanceExpense } from "@/types/models";

export function BookingExpensesPanel({
  bookingId,
  bookingTitle,
  currency,
  expenses,
  vendors = [],
  today,
}: {
  bookingId: string;
  bookingTitle?: string;
  currency: CurrencyCode;
  expenses: FinanceExpense[];
  vendors?: { id: string; name: string; type?: string }[];
  today: string;
}) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [deleting, startDeleting] = useTransition();
  const [expenseToDelete, setExpenseToDelete] = useState<string | null>(null);
  const [selectedVendorKey, setSelectedVendorKey] = useState<string>("");
  const [customVendorName, setCustomVendorName] = useState<string>("");

  const selectedVendorObj = vendors.find((v) => v.id === selectedVendorKey);
  const resolvedVendorName =
    selectedVendorKey === "custom"
      ? customVendorName.trim()
      : selectedVendorObj?.name ?? "";

  const isVendorAssigned = (expense: FinanceExpense) =>
    Boolean(expense.vendorId?.trim() || expense.vendor?.trim());
  const vendorExpenses = expenses.filter(isVendorAssigned);
  const commonExpenses = expenses.filter((expense) => !isVendorAssigned(expense));
  const totalByCurrency = (items: FinanceExpense[]) =>
    items.reduce((totals, expense) => {
      totals.set(
        expense.money.currency,
        (totals.get(expense.money.currency) ?? 0) + expense.money.amount,
      );
      return totals;
    }, new Map<CurrencyCode, number>());

  const vendorTotals = totalByCurrency(vendorExpenses);
  const commonTotals = totalByCurrency(commonExpenses);
  const overallTotals = new Map(vendorTotals);
  for (const [expenseCurrency, amount] of commonTotals) {
    overallTotals.set(
      expenseCurrency,
      (overallTotals.get(expenseCurrency) ?? 0) + amount,
    );
  }

  const vendorGroups = Array.from(
    vendorExpenses.reduce((map, exp) => {
      const vendorId = exp.vendorId?.trim() ?? "";
      const vendorName = exp.vendor?.trim() ?? "";
      const key = vendorId
        ? `id:${vendorId}`
        : `name:${vendorName.toLowerCase()}`;
      const label =
        vendorName ||
        vendors.find((v) => v.id === vendorId)?.name ||
        "Vendor";
      const current = map.get(key) ?? {
        key,
        vendorName: label,
        items: [] as FinanceExpense[],
        totalsByCurrency: new Map<CurrencyCode, number>(),
      };
      current.items.push(exp);
      current.totalsByCurrency.set(
        exp.money.currency,
        (current.totalsByCurrency.get(exp.money.currency) ?? 0) +
          exp.money.amount,
      );
      map.set(key, current);
      return map;
    }, new Map<string, { key: string; vendorName: string; items: FinanceExpense[]; totalsByCurrency: Map<CurrencyCode, number> }>()).values(),
  );

  function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    startSaving(async () => {
      try {
        const result = await createExpense(formData);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success("Expense recorded");
        form.reset();
        setSelectedVendorKey("");
        setCustomVendorName("");
        router.refresh();
      } catch (error) {
        console.error("Booking expense creation action failed:", error);
        toast.error("Could not save the expense. Please try again.");
      }
    });
  }

  function removeExpense(id: string) {
    startDeleting(async () => {
      try {
        const result = await deleteExpense(id);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success("Expense removed");
        router.refresh();
      } catch (error) {
        console.error("Booking expense deletion action failed:", error);
        toast.error("Could not remove the expense. Please try again.");
      }
    });
  }

  return (
    <>
      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Booking expenses</CardTitle>
          <CardDescription>
            Record costs for this booking. Expenses are also included in Finance
            reports.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid items-start gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <form className="space-y-4" onSubmit={submitExpense}>
            <input type="hidden" name="bookingId" value={bookingId} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="booking-expense-date">Date</Label>
                <Input
                  id="booking-expense-date"
                  name="date"
                  type="date"
                  defaultValue={today}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="booking-expense-category">Category</Label>
                <Input
                  id="booking-expense-category"
                  name="category"
                  maxLength={80}
                  placeholder="Transport, lodging…"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="booking-expense-description">Description</Label>
              <Input
                id="booking-expense-description"
                name="description"
                maxLength={160}
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="booking-expense-amount">Amount</Label>
                <Input
                  id="booking-expense-amount"
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="booking-expense-currency">Currency</Label>
                <select
                  id="booking-expense-currency"
                  name="currency"
                  defaultValue={currency}
                  className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
                >
                  {CURRENCY_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code} ({CURRENCIES[code].name})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="booking-expense-vendor-select">Vendor (optional)</Label>
              <select
                id="booking-expense-vendor-select"
                value={selectedVendorKey}
                onChange={(e) => {
                  setSelectedVendorKey(e.target.value);
                  if (e.target.value !== "custom") setCustomVendorName("");
                }}
                className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
              >
                <option value="">Select vendor (optional)</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} {v.type ? `(${v.type === "travels" ? "Travels" : "Hotel"})` : ""}
                  </option>
                ))}
                <option value="custom">Other / Custom Vendor</option>
              </select>
              {selectedVendorKey === "custom" && (
                <Input
                  id="booking-expense-vendor"
                  placeholder="Enter vendor name (e.g. Food Vendor)"
                  value={customVendorName}
                  onChange={(e) => setCustomVendorName(e.target.value)}
                  maxLength={120}
                />
              )}
              <input
                type="hidden"
                name="vendorId"
                value={selectedVendorObj ? selectedVendorObj.id : ""}
              />
              <input type="hidden" name="vendor" value={resolvedVendorName} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="booking-expense-note">Notes (optional)</Label>
              <Textarea
                id="booking-expense-note"
                name="note"
                maxLength={1000}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="booking-expense-receipt">
                Receipt (optional)
              </Label>
              <Input
                id="booking-expense-receipt"
                name="receipt"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
              />
              <p className="text-muted-foreground text-xs">
                PDF, JPEG, PNG, or WebP up to 10 MB.
              </p>
            </div>
            <Button type="submit" disabled={saving}>
              <Plus className="mr-2 size-4" />{" "}
              {saving ? "Saving…" : "Add expense"}
            </Button>
          </form>

          <div className="space-y-4">
            <section className="space-y-3 rounded-lg border bg-muted/20 p-3.5">
              <div>
                <h4 className="text-sm font-semibold">
                  Vendor-wise Expenses{bookingTitle ? ` — ${bookingTitle}` : ""}
                </h4>
                <p className="text-muted-foreground text-xs">
                  Expenses assigned to a vendor.
                </p>
              </div>
              <div className="grid gap-2 rounded-md bg-muted/40 p-3 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground block">
                    Vendor-wise Expense Total
                  </span>
                  <span className="font-semibold">
                    {Array.from(vendorTotals.entries())
                      .map(([cur, amt]) => formatMoney(amt, cur))
                      .join(" + ") || formatMoney(0, currency)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">
                    Overall Booking Expense Total
                  </span>
                  <span className="font-bold text-primary">
                    {Array.from(overallTotals.entries())
                      .map(([cur, amt]) => formatMoney(amt, cur))
                      .join(" + ") || formatMoney(0, currency)}
                  </span>
                </div>
              </div>
              {vendorExpenses.length === 0 ? (
                <p className="text-muted-foreground rounded-md border bg-background p-3 text-sm">
                  No vendor-linked expenses recorded for this booking.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-md border bg-background">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left text-muted-foreground">
                        <th className="px-3 py-2 font-medium">Vendor</th>
                        <th className="px-3 py-2 font-medium">Expense Description</th>
                        <th className="px-3 py-2 text-right font-medium">Amount</th>
                        <th className="px-3 py-2 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {vendorGroups.map((group) => (
                        <Fragment key={group.key}>
                          {group.items.map((item, idx) => (
                            <tr key={item.id}>
                              <td className="px-3 py-2 font-medium">
                                {idx === 0 ? group.vendorName : ""}
                              </td>
                              <td className="px-3 py-2 text-muted-foreground">
                                <p>{item.description}</p>
                                <p className="text-muted-foreground/80 text-[11px]">
                                  {formatDate(item.date)} · {item.category}
                                </p>
                                {item.note && (
                                  <p className="text-muted-foreground/80 mt-1 text-[11px]">
                                    {item.note}
                                  </p>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right font-medium">
                                {formatMoney(item.money.amount, item.money.currency)}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  {item.receipt && (
                                    <a
                                      className="text-muted-foreground hover:text-foreground inline-flex size-8 items-center justify-center"
                                      href={`/api/finance/expenses/${item.id}/receipt`}
                                      target="_blank"
                                      rel="noreferrer"
                                      aria-label={`Open receipt for ${item.description}`}
                                    >
                                      {item.receipt.contentType === "application/pdf" ? (
                                        <FileText className="size-4" />
                                      ) : (
                                        <Receipt className="size-4" />
                                      )}
                                    </a>
                                  )}
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Delete ${item.description}`}
                                    disabled={deleting}
                                    onClick={() => setExpenseToDelete(item.id)}
                                  >
                                    <Trash2 className="size-4" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {group.items.length > 1 && (
                            <tr key={`${group.key}-total`} className="bg-muted/20 font-semibold">
                              <td className="px-3 py-1.5" colSpan={3}>
                                {group.vendorName} Total
                              </td>
                              <td className="px-3 py-1.5 text-right">
                                {Array.from(group.totalsByCurrency.entries())
                                  .map(([cur, amt]) => formatMoney(amt, cur))
                                  .join(" + ")}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="space-y-3 rounded-lg border bg-muted/20 p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold">Common Booking Expenses</h4>
                  <p className="text-muted-foreground text-xs">
                    Expenses without a vendor assignment.
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-muted-foreground block text-[11px]">
                    Common Booking Expense Total
                  </span>
                  <span className="text-sm font-bold">
                    {Array.from(commonTotals.entries())
                      .map(([cur, amt]) => formatMoney(amt, cur))
                      .join(" + ") || formatMoney(0, currency)}
                  </span>
                </div>
              </div>
              {commonExpenses.length === 0 ? (
                <p className="text-muted-foreground rounded-md border bg-background p-3 text-sm">
                  No common booking expenses.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-md border bg-background">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left text-muted-foreground">
                        <th className="px-3 py-2 font-medium">Expense Date</th>
                        <th className="px-3 py-2 font-medium">Expense Description</th>
                        <th className="px-3 py-2 text-right font-medium">Amount</th>
                        <th className="px-3 py-2 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {commonExpenses.map((expense) => (
                        <tr key={expense.id}>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {formatDate(expense.date)}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">
                            <p>{expense.description}</p>
                            <p className="text-muted-foreground/80 text-[11px]">
                              {expense.category}
                            </p>
                            {expense.note && (
                              <p className="text-muted-foreground/80 mt-1 text-[11px]">
                                {expense.note}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-medium whitespace-nowrap">
                            {formatMoney(expense.money.amount, expense.money.currency)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {expense.receipt && (
                                <a
                                  className="text-muted-foreground hover:text-foreground inline-flex size-8 items-center justify-center"
                                  href={`/api/finance/expenses/${expense.id}/receipt`}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={`Open receipt for ${expense.description}`}
                                >
                                  {expense.receipt.contentType === "application/pdf" ? (
                                    <FileText className="size-4" />
                                  ) : (
                                    <Receipt className="size-4" />
                                  )}
                                </a>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Delete ${expense.description}`}
                                disabled={deleting}
                                onClick={() => setExpenseToDelete(expense.id)}
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={expenseToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setExpenseToDelete(null);
        }}
        title="Delete this expense?"
        description="The expense will be removed from finance reports. The change will be recorded in the audit log."
        confirmLabel="Delete expense"
        onConfirm={() => {
          if (expenseToDelete) removeExpense(expenseToDelete);
          setExpenseToDelete(null);
        }}
      />
    </>
  );
}
