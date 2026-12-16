"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Eye, Pencil, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { deleteQuotation } from "@/actions/quotations";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { downloadQuotationPdf } from "@/lib/reports/quotation-pdf";
import type { Quotation, QuotationStatus } from "@/types/models";

const STATUS_META: Record<
  QuotationStatus,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  draft: { label: "Draft", variant: "secondary" },
  sent: { label: "Sent", variant: "outline" },
  accepted: { label: "Accepted", variant: "default" },
  rejected: { label: "Rejected", variant: "destructive" },
  expired: { label: "Expired", variant: "secondary" },
};

function formatINR(amount: number): string {
  return `₹ ${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)}`;
}

export function QuotationsView({
  quotations,
  canManage,
}: {
  quotations: Quotation[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<QuotationStatus | "all">("all");
  const [deleteTarget, setDeleteTarget] = useState<Quotation | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quotations.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.quotationNo.toLowerCase().includes(q) ||
        item.customer.name.toLowerCase().includes(q) ||
        item.customer.phone.toLowerCase().includes(q) ||
        item.trip.endLocation.toLowerCase().includes(q)
      );
    });
  }, [quotations, query, statusFilter]);

  async function handlePdf(q: Quotation) {
    setDownloadingId(q.id);
    try {
      await downloadQuotationPdf({
        quotationNo: q.quotationNo,
        quoteDate: q.quoteDate,
        validUntil: q.validUntil,
        status: q.status,
        company: q.company,
        customer: q.customer,
        trip: q.trip,
        charges: q.charges,
        advanceAmount: q.advanceAmount,
        amountInWords: q.amountInWords,
        terms: q.terms,
        payment: q.payment,
        footerMessage: q.footerMessage,
      });
    } catch (err) {
      console.error("Quotation PDF error:", err);
      toast.error("Could not generate PDF.");
    } finally {
      setDownloadingId(null);
    }
  }

  function handleDelete() {
    if (!deleteTarget) return;
    startTransition(async () => {
      const res = await deleteQuotation(deleteTarget.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Quotation deleted");
      setDeleteTarget(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search quote no, customer, phone, destination…"
            className="pl-9 pr-8"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2.5 -translate-y-1/2"
              aria-label="Clear search"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["all", "draft", "sent", "accepted", "rejected", "expired"] as const).map((s) => (
            <Button
              key={s}
              type="button"
              size="sm"
              variant={statusFilter === s ? "default" : "outline"}
              onClick={() => setStatusFilter(s)}
            >
              {s === "all" ? "All" : STATUS_META[s].label}
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <p className="text-sm font-medium text-muted-foreground">
            {quotations.length === 0
              ? "No quotations yet. Create your first quotation to get started."
              : "No quotations match your search or filter."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Quote No</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Route / Vehicle</th>
                <th className="px-4 py-3">Quote Date</th>
                <th className="px-4 py-3">Valid Till</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((q) => {
                const meta = STATUS_META[q.status] ?? STATUS_META.draft;
                const route =
                  [q.trip.startLocation, q.trip.endLocation].filter(Boolean).join(" → ") || "—";
                return (
                  <tr key={q.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-semibold">
                      <Link href={`/quotations/${q.id}`} className="hover:underline">
                        {q.quotationNo}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{q.customer.name}</div>
                      {q.customer.phone && (
                        <div className="text-xs text-muted-foreground">{q.customer.phone}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div>{route}</div>
                      {q.trip.vehicleType && (
                        <div className="text-xs text-muted-foreground">{q.trip.vehicleType}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(q.quoteDate)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(q.validUntil)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatINR(q.totalAmount)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Link
                          href={`/quotations/${q.id}`}
                          className={buttonVariants({ variant: "ghost", size: "icon" })}
                          title="View Quotation"
                        >
                          <Eye className="size-4" />
                        </Link>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={downloadingId === q.id}
                          onClick={() => handlePdf(q)}
                          title="Download PDF"
                        >
                          <Download className="size-4" />
                        </Button>
                        {canManage && (
                          <>
                            <Link
                              href={`/quotations/${q.id}/edit`}
                              className={buttonVariants({ variant: "ghost", size: "icon" })}
                              title="Edit Quotation"
                            >
                              <Pencil className="size-4" />
                            </Link>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={pending}
                              onClick={() => setDeleteTarget(q)}
                              title="Delete Quotation"
                            >
                              <Trash2 className="size-4 text-destructive" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {canManage && (
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null);
          }}
          title="Delete this quotation?"
          description={
            deleteTarget
              ? `Quotation ${deleteTarget.quotationNo} for ${deleteTarget.customer.name} will be deleted.`
              : ""
          }
          confirmLabel="Delete quotation"
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}
