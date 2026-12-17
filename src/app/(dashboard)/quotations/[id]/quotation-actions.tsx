"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, Pencil, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteQuotation, updateQuotationStatus } from "@/actions/quotations";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { downloadQuotationPdf } from "@/lib/reports/quotation-pdf";
import {
  QUOTATION_STATUSES,
  type QuotationInput,
  type QuotationStatus,
} from "@/lib/validators/quotation";
import type { Quotation } from "@/types/models";

const STATUS_LABELS: Record<QuotationStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  rejected: "Rejected",
  expired: "Expired",
};

export function QuotationActions({
  quotation,
  values,
  canManage,
}: {
  quotation: Quotation;
  values: QuotationInput;
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [downloading, setDownloading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function handleDownload() {
    setDownloading(true);
    try {
      await downloadQuotationPdf(values);
    } catch (err) {
      console.error("Quotation PDF error:", err);
      toast.error("Could not generate PDF.");
    } finally {
      setDownloading(false);
    }
  }

  function handleStatusChange(nextStatus: QuotationStatus | null) {
    if (!nextStatus || nextStatus === quotation.status) return;
    startTransition(async () => {
      const res = await updateQuotationStatus(quotation.id, nextStatus);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Status updated to ${STATUS_LABELS[nextStatus as QuotationStatus]}`);
      router.refresh();
    });
  }

  function handleDelete() {
    startTransition(async () => {
      const res = await deleteQuotation(quotation.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Quotation deleted");
      router.replace("/quotations");
      router.refresh();
    });
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href="/quotations" className={buttonVariants({ variant: "outline" })}>
          <ArrowLeft className="mr-2 size-4" /> Back
        </Link>
        <Button type="button" variant="outline" onClick={() => window.print()}>
          <Printer className="mr-2 size-4" /> Print
        </Button>
        <Button type="button" variant="outline" disabled={downloading} onClick={handleDownload}>
          <Download className="mr-2 size-4" />
          {downloading ? "Generating…" : "Download PDF"}
        </Button>
        {canManage && (
          <>
            <Select
              value={quotation.status}
              onValueChange={handleStatusChange}
              disabled={pending}
            >
              <SelectTrigger className="w-32">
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
            <Link
              href={`/quotations/${quotation.id}/edit`}
              className={buttonVariants({ variant: "outline" })}
            >
              <Pencil className="mr-2 size-4" /> Edit
            </Link>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => setConfirmOpen(true)}
            >
              <Trash2 className="mr-2 size-4" /> Delete
            </Button>
          </>
        )}
      </div>

      {canManage && (
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Delete this quotation?"
          description={`Quotation ${quotation.quotationNo} will be removed from the quotation list.`}
          confirmLabel="Delete quotation"
          onConfirm={handleDelete}
        />
      )}
    </>
  );
}
