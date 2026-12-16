"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Pencil, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import {
  createInvoice,
  createStrangerInvoice,
  deleteInvoice,
  finishStrangerSession,
  getSuggestedInvoiceNumberForDate,
  updateInvoice,
  uploadInvoiceDocument,
} from "@/actions/invoices";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CURRENCIES, CURRENCY_CODES, formatMoney, percentToBps, toMinor, type CurrencyCode } from "@/lib/finance/currency";
import { convertMinorAmount } from "@/lib/finance/fx";
import { calcTotals } from "@/lib/finance/tax";
import { formatDate, formatDuration } from "@/lib/format";
import { invoiceInputSchema, type InvoiceInput } from "@/lib/validators/invoice";
import type { Invoice, InvoiceAttachment, InvoiceBookingOption } from "@/types/models";
import type { AppSettings } from "@/lib/validators/settings";
import { InvoiceDocument } from "./invoice-document";
import { InvoicePdfButton } from "./invoice-pdf-button";

const selectClass = "border-input bg-background h-10 w-full min-w-0 rounded-md border px-3 text-sm";
const dateValue = (date: string) => date.slice(0, 10);
const durationCounts = (duration: string) => ({
  nights: duration.match(/(\d+)\s*nights?/i)?.[1] ?? "",
  days: duration.match(/(\d+)\s*days?/i)?.[1] ?? "",
});
const formatPackageDuration = (nights: string, days: string) => {
  if (!nights || !days) return "";
  const nightCount = Number(nights);
  const dayCount = Number(days);
  return `${nightCount} ${nightCount === 1 ? "night" : "nights"} / ${dayCount} ${dayCount === 1 ? "day" : "days"}`;
};
const DEFAULT_PAYMENT_TERMS = "- 40% advance payment is due on or before booking confirmation.\n- Remaining amount is due on or before the travel date.";
const DEFAULT_CANCELLATION = "- Cancellation made more than 7 days before travel: 75% of the package amount will be deducted.\n- Cancellation made within 3 days of travel: 100% of the package amount will be deducted.\n- No refund is provided for last-minute cancellations or no-shows.\n- Eligible refunds are processed within 7-10 working days.";
const DEFAULT_TERMS = "- Guide charges must be paid; otherwise, guidance will be provided remotely.\n- Rates are applicable for group bookings; participant changes may affect the cost.\n- Hotel check-in and check-out timings are subject to hotel policies.\n- Rooms are provided on a sharing basis, subject to availability.\n- Sightseeing is covered as per itinerary; sequence may change due to conditions.\n- The company is not responsible for delays due to natural or unforeseen circumstances.\n- Personal expenses are not included unless mentioned.\n- Clients must carry valid government-issued ID proof.\n- Any damages will be chargeable to the client.\n- Management reserves the right to modify the itinerary.";
const DEFAULT_NOTES = "- Rates are calculated based on group size.\n- Changes in itinerary may affect the cost.\n- Entry tickets and personal expenses are not included.";

function ErrorText({ message }: { message?: string }) {
  return message ? <p className="text-destructive text-xs">{message}</p> : null;
}

function AttachmentPreview({
  attachment,
  invoiceId,
  file,
}: {
  attachment: InvoiceAttachment;
  invoiceId?: string;
  file?: File;
}) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!attachment.contentType.startsWith("image/") && attachment.contentType !== "application/pdf") {
      return;
    }

    let objectUrl: string | undefined;
    const controller = new AbortController();
    const loadPreview = async () => {
      try {
        const blob = file ?? await (async () => {
          if (!invoiceId) throw new Error("Saved attachment is unavailable");
          const response = await fetch(
            `/api/invoices/${invoiceId}/attachments/${attachment.id}`,
            { signal: controller.signal },
          );
          if (!response.ok) throw new Error("Attachment preview failed to load");
          return response.blob();
        })();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) setError("Preview could not be loaded.");
      }
    };

    void loadPreview();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.contentType, attachment.id, file, invoiceId]);

  if (!attachment.contentType.startsWith("image/") && attachment.contentType !== "application/pdf") {
    return <p className="mt-2 text-xs text-muted-foreground">Preview isn’t available for this document type.</p>;
  }
  if (error) return <p className="mt-2 text-xs text-destructive">{error}</p>;
  if (!previewUrl) return <p className="mt-2 text-xs text-muted-foreground">Loading preview…</p>;

  return attachment.contentType === "application/pdf" ? (
    <iframe
      src={previewUrl}
      title={`Preview of ${attachment.name}`}
      className="mt-3 h-72 w-full rounded-md border bg-white"
    />
  ) : (
    <Image
      src={previewUrl}
      alt={`Preview of ${attachment.name}`}
      width={800}
      height={600}
      unoptimized
      className="mt-3 max-h-72 w-full rounded-md border bg-white object-contain"
    />
  );
}

function initialValues(
  today: string,
  initial: Invoice | null,
  defaultTax: AppSettings["gst"],
  suggestedInvoiceNo: string,
): InvoiceInput {
  if (initial) {
    return {
      invoiceNo: initial.invoiceNo,
      bookingId: initial.bookingId ?? "",
      issueDate: dateValue(initial.issueDate),
      tripDestination: initial.tripDestination,
      tripStatus: initial.tripStatus,
      customer: {
        name: initial.customer.name,
        phone: initial.customer.phone,
        address: initial.customer.address,
      },
      package: {
        name: initial.package.name ?? "",
        destination: initial.package.destination,
        startDate: dateValue(initial.package.startDate),
        endDate: dateValue(initial.package.endDate),
        duration: initial.package.duration ?? formatDuration(initial.package.startDate, initial.package.endDate),
        memberCount: initial.package.memberCount,
        totalPrice: initial.package.totalPrice / 100,
        cost: initial.package.cost ? initial.package.cost.amount / 100 : 0,
      },
      currency: initial.currency,
      discount: initial.discount / 100,
      taxEnabled: initial.tax.enabled,
      taxRatePercent: initial.tax.rateBps / 100,
      taxMode: initial.tax.mode,
      payments: initial.payments.map((payment) => ({
        paymentId: payment.paymentId,
        amount: payment.amount / 100,
        date: dateValue(payment.date),
      })),
      nextPaymentDue: {
        amount: initial.nextPaymentDue ? initial.nextPaymentDue.amount / 100 : undefined,
        date: initial.nextPaymentDue ? dateValue(initial.nextPaymentDue.date) : "",
      },
      paymentTerms: initial.paymentTerms,
      cancellationPolicy: initial.cancellationPolicy,
      termsAndConditions: initial.termsAndConditions,
      importantNotes: initial.importantNotes,
      attachments: initial.attachments,
    };
  }

  return {
    invoiceNo: suggestedInvoiceNo,
    bookingId: "",
    issueDate: today,
    tripDestination: "",
    tripStatus: "upcoming",
    customer: { name: "", phone: "", address: "" },
    package: { name: "", destination: "", startDate: "", endDate: "", duration: "", memberCount: 1, totalPrice: 0, cost: 0 },
    currency: "INR",
    discount: 0,
    taxEnabled: defaultTax.enabled,
    taxRatePercent: defaultTax.defaultRatePercent,
    taxMode: defaultTax.mode,
    payments: [],
    nextPaymentDue: { amount: undefined, date: "" },
    paymentTerms: DEFAULT_PAYMENT_TERMS,
    cancellationPolicy: DEFAULT_CANCELLATION,
    termsAndConditions: DEFAULT_TERMS,
    importantNotes: DEFAULT_NOTES,
    attachments: [],
  };
}

export function InvoiceForm({
  mode = "normal",
  strangerSession,
  initialSessionInvoices = [],
  bookings,
  business,
  defaultTax,
  fxRates,
  suggestedInvoiceNo,
  today,
  invoice = null,
  showPageHeader = false,
  headerTitle,
  headerDescription,
  backHref,
  backLabel,
}: {
  mode?: "normal" | "stranger";
  strangerSession?: { sessionId: string; invoiceNo: string; invoiceCount: number };
  initialSessionInvoices?: Invoice[];
  bookings: InvoiceBookingOption[];
  business: AppSettings["business"];
  defaultTax: AppSettings["gst"];
  fxRates: Record<string, number>;
  suggestedInvoiceNo: string;
  today: string;
  invoice?: Invoice | null;
  showPageHeader?: boolean;
  headerTitle?: string;
  headerDescription?: string;
  backHref?: string;
  backLabel?: string;
}) {
  const isStrangerMode = mode === "stranger" && Boolean(strangerSession);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [finishing, setFinishing] = useState(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [sessionInvoices, setSessionInvoices] = useState<Invoice[]>(initialSessionInvoices);
  const [editingStrangerInvoice, setEditingStrangerInvoice] = useState<Invoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [filterCustomer, setFilterCustomer] = useState("");
  const submitLockRef = useRef(false);
  const yearCacheRef = useRef<Record<string, string>>({
    [today.slice(0, 4)]: suggestedInvoiceNo,
  });
  const lastSuggestedNoRef = useRef(suggestedInvoiceNo);
  const latestDateReqRef = useRef(0);
  const [uploading, setUploading] = useState(false);
  const [localAttachmentFiles, setLocalAttachmentFiles] = useState<Record<string, File>>({});
  const effectiveInvoiceNo = isStrangerMode && strangerSession ? strangerSession.invoiceNo : suggestedInvoiceNo;
  const defaultValues = initialValues(today, invoice, defaultTax, effectiveInvoiceNo);
  const [durationNights, setDurationNights] = useState(() => durationCounts(defaultValues.package.duration).nights);
  const [durationDays, setDurationDays] = useState(() => durationCounts(defaultValues.package.duration).days);
  const { register, control, handleSubmit, setValue, reset, formState: { errors, isDirty } } = useForm<InvoiceInput>({
    resolver: zodResolver(invoiceInputSchema),
    defaultValues,
  });
  const payments = useFieldArray({ control, name: "payments" });
  const attachments = useFieldArray({ control, name: "attachments", keyName: "fieldKey" });
  const values = useWatch({ control }) as InvoiceInput;

  useEffect(() => {
    if (invoice || isStrangerMode) return;
    const issueDate = values.issueDate;
    if (!issueDate || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) return;

    const selectedYear = issueDate.slice(0, 4);
    const currentNo = (values.invoiceNo ?? "").trim();
    const autoMatch = /^ADN-(\d{4})-(\d+)$/.exec(currentNo);
    const isAutoManaged = !currentNo || currentNo === lastSuggestedNoRef.current || Boolean(autoMatch);
    if (!isAutoManaged) return;
    if (autoMatch && autoMatch[1] === selectedYear) return;

    // Immediately keep the global sequence and update only the year segment in the UI
    if (autoMatch) {
      const immediateNo = `ADN-${selectedYear}-${autoMatch[2]}`;
      yearCacheRef.current[selectedYear] = immediateNo;
      lastSuggestedNoRef.current = immediateNo;
      setValue("invoiceNo", immediateNo, { shouldDirty: false, shouldValidate: true });
    }

    const reqId = ++latestDateReqRef.current;
    void getSuggestedInvoiceNumberForDate(issueDate)
      .then((res) => {
        if (reqId !== latestDateReqRef.current || !res.ok) return;
        yearCacheRef.current[selectedYear] = res.invoiceNo;
        lastSuggestedNoRef.current = res.invoiceNo;
        setValue("invoiceNo", res.invoiceNo, { shouldDirty: false, shouldValidate: true });
      })
      .catch(() => {
        // Backend createInvoice still enforces the selected issueDate year + global sequence on submit.
      });
  }, [invoice, isStrangerMode, setValue, values.invoiceNo, values.issueDate]);
  const totals = calcTotals({
    lineTotals: [toMinor(Number(values.package.totalPrice) || 0)],
    discount: toMinor(Number(values.discount) || 0),
    tax: {
      enabled: values.taxEnabled,
      rateBps: percentToBps(Number(values.taxRatePercent) || 0),
      mode: values.taxMode,
    },
  });
  const remaining = Math.max(
    totals.total - values.payments.reduce((sum, payment) => sum + toMinor(Number(payment.amount) || 0), 0),
    0,
  );
  const currencyField = register("currency");

  function updateDuration(nights: string, days: string) {
    setDurationNights(nights);
    setDurationDays(days);
    setValue("package.duration", formatPackageDuration(nights, days), { shouldDirty: true });
  }

  function convertInvoiceCurrency(nextCurrency: CurrencyCode) {
    const currentCurrency = values.currency;
    if (currentCurrency === nextCurrency) return true;

    const hasAmounts = Number(values.package.totalPrice) > 0
      || Number(values.package.cost) > 0
      || Number(values.discount) > 0
      || Number(values.nextPaymentDue.amount) > 0
      || values.payments.some((payment) => Number(payment.amount) > 0);
    const sourceRate = currentCurrency === "INR" ? 1 : fxRates[currentCurrency];
    const targetRate = nextCurrency === "INR" ? 1 : fxRates[nextCurrency];
    if (hasAmounts && (!sourceRate || !targetRate || sourceRate <= 0 || targetRate <= 0)) {
      toast.error("Configure exchange rates before changing the currency for an invoice with amounts");
      return false;
    }

    const convert = (amount: number) => hasAmounts
      ? convertMinorAmount(toMinor(Number(amount) || 0), sourceRate, targetRate) / 100
      : Number(amount) || 0;
    setValue("package.totalPrice", convert(values.package.totalPrice));
    setValue("package.cost", convert(values.package.cost));
    setValue("discount", convert(values.discount));
    if (values.nextPaymentDue.amount !== undefined) {
      setValue("nextPaymentDue.amount", convert(values.nextPaymentDue.amount));
    }
    values.payments.forEach((payment, index) => {
      setValue(`payments.${index}.amount`, convert(payment.amount));
    });
    setValue("currency", nextCurrency);
    return true;
  }

  function changeCurrency(event: ChangeEvent<HTMLSelectElement>) {
    const nextCurrency = event.target.value as CurrencyCode;
    if (!convertInvoiceCurrency(nextCurrency)) {
      event.currentTarget.value = values.currency;
      return;
    }
    currencyField.onChange(event);
  }

  function selectBooking(id: string) {
    const booking = bookings.find((item) => item.id === id);
    if (booking && !convertInvoiceCurrency(booking.currency)) return;
    setValue("bookingId", id);
    if (!booking) return;
    setValue("tripDestination", booking.destination);
    setValue("tripStatus", booking.status === "completed" ? "completed" : booking.status === "cancelled" ? "cancelled" : "upcoming");
    setValue("customer.name", booking.contactName || "");
    setValue("package.name", booking.packageName || "");
    setValue("package.destination", booking.destination);
    setValue("package.startDate", dateValue(booking.travelStart));
    setValue("package.endDate", dateValue(booking.travelEnd));
    const duration = formatDuration(booking.travelStart, booking.travelEnd);
    const counts = durationCounts(duration);
    setDurationNights(counts.nights);
    setDurationDays(counts.days);
    setValue("package.duration", formatPackageDuration(counts.nights, counts.days));
    setValue("package.memberCount", Math.max(booking.memberCount, 1));
    setValue("package.totalPrice", booking.totalAmount / 100);
    setValue("package.cost", (booking.defaultPackageCost ?? 0) / 100);
    setValue("currency", booking.currency);
    if (booking.packageCostConversionMissing) {
      toast.error("Could not convert the package default cost to the invoice currency. Enter the cost manually.");
    }
  }

  async function uploadDocuments(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files);
    if (attachments.fields.length + selected.length > 10) {
      toast.error("You can attach up to 10 documents");
      return;
    }
    setUploading(true);
    try {
      for (const file of selected) {
        const data = new FormData();
        data.set("file", file);
        const result = await uploadInvoiceDocument(data);
        if (!result.ok) {
          toast.error(`${file.name}: ${result.error}`);
          continue;
        }
        setLocalAttachmentFiles((current) => ({ ...current, [result.attachment.id]: file }));
        attachments.append(result.attachment);
      }
    } catch {
      toast.error("Document upload failed. Try again.");
    } finally {
      setUploading(false);
    }
  }

  function executeFinishSession() {
    if (!strangerSession || finishing) return;
    setFinishing(true);
    startTransition(async () => {
      try {
        const res = await finishStrangerSession(strangerSession.sessionId);
        if (!res.ok) {
          toast.error(res.error);
          setFinishing(false);
          return;
        }
        toast.success(`Stranger session (${strangerSession.invoiceNo}) finished`);
        router.push("/invoices");
        router.refresh();
      } catch {
        toast.error("Could not finish stranger session. Please try again.");
        setFinishing(false);
      }
    });
  }

  useEffect(() => {
    if (isStrangerMode) {
      setSessionInvoices(initialSessionInvoices);
    }
  }, [initialSessionInvoices, isStrangerMode]);

  const hasSessionFilters = Boolean(filterCustomer.trim());
  const filteredSessionInvoices = useMemo(() => {
    const custQ = filterCustomer.trim().toLocaleLowerCase();
    if (!custQ) return sessionInvoices;
    return sessionInvoices.filter((inv) =>
      inv.customer.name.toLocaleLowerCase().includes(custQ),
    );
  }, [sessionInvoices, filterCustomer]);

  function startEditStrangerInvoice(target: Invoice) {
    setEditingStrangerInvoice(target);
    const editValues = initialValues(today, target, defaultTax, target.invoiceNo);
    reset(editValues);
    setDurationNights(durationCounts(editValues.package.duration).nights);
    setDurationDays(durationCounts(editValues.package.duration).days);
    setLocalAttachmentFiles({});
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEditStrangerInvoice() {
    if (!strangerSession) return;
    setEditingStrangerInvoice(null);
    const freshDefaults = initialValues(today, null, defaultTax, strangerSession.invoiceNo);
    reset(freshDefaults);
    setDurationNights(durationCounts(freshDefaults.package.duration).nights);
    setDurationDays(durationCounts(freshDefaults.package.duration).days);
    setLocalAttachmentFiles({});
  }

  function handleFinishClick() {
    if (isDirty) {
      setConfirmFinishOpen(true);
      return;
    }
    executeFinishSession();
  }

  function onSubmit(data: InvoiceInput) {
    if (submitLockRef.current || pending) return;
    submitLockRef.current = true;
    startTransition(async () => {
      try {
        if (isStrangerMode && strangerSession) {
          if (editingStrangerInvoice) {
            const result = await updateInvoice(editingStrangerInvoice.id, {
              ...data,
              invoiceNo: editingStrangerInvoice.invoiceNo,
            });
            if (!result.ok) {
              toast.error(result.error);
              return;
            }
            toast.success(`Stranger invoice ${editingStrangerInvoice.invoiceNo} updated`);
            if (result.invoice) {
              setSessionInvoices((prev) =>
                prev.map((item) => (item.id === editingStrangerInvoice.id ? result.invoice! : item)),
              );
            }
            setEditingStrangerInvoice(null);
            const nextDefaults = initialValues(today, null, defaultTax, strangerSession.invoiceNo);
            reset(nextDefaults);
            setDurationNights(durationCounts(nextDefaults.package.duration).nights);
            setDurationDays(durationCounts(nextDefaults.package.duration).days);
            setLocalAttachmentFiles({});
            router.refresh();
            return;
          }

          const result = await createStrangerInvoice(
            { ...data, invoiceNo: strangerSession.invoiceNo },
            strangerSession.sessionId,
          );
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          const savedNo = result.invoiceNo || strangerSession.invoiceNo;
          toast.success(`Stranger invoice ${savedNo} saved`);
          if (result.invoice) {
            setSessionInvoices((prev) => [result.invoice!, ...prev]);
          }
          const nextDefaults = initialValues(today, null, defaultTax, strangerSession.invoiceNo);
          reset(nextDefaults);
          setDurationNights(durationCounts(nextDefaults.package.duration).nights);
          setDurationDays(durationCounts(nextDefaults.package.duration).days);
          setLocalAttachmentFiles({});
          router.refresh();
          return;
        }

        const result = invoice
          ? await updateInvoice(invoice.id, data)
          : await createInvoice(data);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(invoice ? "Invoice updated" : "Invoice created");
        router.push(`/invoices/${result.id}`);
        router.refresh();
      } catch (error) {
        console.error("Invoice save failed:", error);
        toast.error("Invoice could not be saved. Please try again.");
      } finally {
        submitLockRef.current = false;
      }
    });
  }

  return (
    <>
      {showPageHeader && (
        <PageHeader
          title={headerTitle || (invoice ? `Edit ${invoice.invoiceNo}` : "Create Invoice")}
          description={headerDescription}
          backHref={backHref || (invoice ? `/invoices/${invoice.id}` : "/invoices")}
          backLabel={backLabel || "Back to Invoices"}
          hasUnsavedChanges={isDirty}
          confirmTitle="Unsaved Changes"
          confirmMessage="You have unsaved changes. Are you sure you want to leave this page?"
          actions={
            isStrangerMode && strangerSession ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="font-mono text-xs">
                  Stranger Invoice Mode · {strangerSession.invoiceNo}
                </Badge>
                <Button
                  type="button"
                  onClick={handleFinishClick}
                  disabled={finishing || pending}
                >
                  <CheckCircle2 className="mr-1.5 size-4" />
                  {finishing ? "Finishing…" : "Finish"}
                </Button>
              </div>
            ) : undefined
          }
        />
      )}
      {isStrangerMode && strangerSession && (
        <div className="mb-5 space-y-4">
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-950 dark:text-amber-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>Stranger Invoice Mode Active:</strong> Every invoice saved before clicking{" "}
                <strong>Finish</strong> will use invoice number{" "}
                <span className="font-mono font-semibold">{strangerSession.invoiceNo}</span>.{" "}
                <span className="text-xs opacity-80">
                  ({sessionInvoices.length} saved in this session)
                </span>
              </div>
              {editingStrangerInvoice && (
                <div className="flex items-center gap-2">
                  <Badge variant="outline">
                    Editing: {editingStrangerInvoice.customer.name}
                  </Badge>
                  <Button type="button" size="sm" variant="outline" onClick={cancelEditStrangerInvoice}>
                    Cancel Edit
                  </Button>
                </div>
              )}
            </div>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Stranger Session Invoices</CardTitle>
              <CardDescription>
                Invoices created during this active Stranger session ({strangerSession.invoiceNo}).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <div className="space-y-1.5">
                  <Label htmlFor="stranger-filter-customer">Customer Name</Label>
                  <div className="relative">
                    <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="stranger-filter-customer"
                      type="search"
                      value={filterCustomer}
                      onChange={(e) => setFilterCustomer(e.target.value)}
                      placeholder="Search by customer name"
                      className="pl-9"
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!hasSessionFilters}
                  onClick={() => setFilterCustomer("")}
                >
                  <X className="mr-1.5 size-4" /> Clear
                </Button>
              </div>

              {sessionInvoices.length === 0 ? (
                <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                  No stranger invoices saved in this session yet. Fill out the form below to create one.
                </div>
              ) : filteredSessionInvoices.length === 0 ? (
                <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
                  No session invoices match your customer name search.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-muted/70 text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Invoice Number</th>
                        <th className="px-4 py-2.5 font-medium">Customer Name</th>
                        <th className="px-4 py-2.5 font-medium">Date</th>
                        <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                        <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {filteredSessionInvoices.map((inv) => (
                        <tr
                          key={inv.id}
                          className={`hover:bg-muted/40 ${
                            editingStrangerInvoice?.id === inv.id ? "bg-amber-50/60 dark:bg-amber-950/20" : ""
                          }`}
                        >
                          <td className="px-4 py-2.5 font-mono font-medium">
                            <Link
                              href={`/invoices/${inv.id}`}
                              className="text-primary underline-offset-4 hover:underline"
                            >
                              {inv.invoiceNo}
                            </Link>
                          </td>
                          <td className="px-4 py-2.5">
                            <div>{inv.customer.name}</div>
                            {inv.customer.phone && (
                              <div className="text-xs text-muted-foreground">{inv.customer.phone}</div>
                            )}
                          </td>
                          <td className="px-4 py-2.5">{formatDate(inv.issueDate)}</td>
                          <td className="px-4 py-2.5 text-right font-medium">
                            {formatMoney(inv.total, inv.currency)}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => startEditStrangerInvoice(inv)}
                              >
                                <Pencil className="mr-1.5 size-3.5" />
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                onClick={() => setDeleteTarget(inv)}
                              >
                                <Trash2 className="mr-1.5 size-3.5" />
                                Delete
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      <form
        noValidate
        onSubmit={handleSubmit(onSubmit, () => toast.error("Please correct the highlighted fields before saving."))}
        className="space-y-5"
      >
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader><CardTitle>Invoice Details</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="invoiceNo">Invoice Number</Label>
                <Input
                  id="invoiceNo"
                  readOnly={isStrangerMode || Boolean(invoice)}
                  className={isStrangerMode || Boolean(invoice) ? "bg-muted font-mono" : undefined}
                  {...register("invoiceNo")}
                />
                <ErrorText message={errors.invoiceNo?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="issueDate">Invoice Date</Label>
                <Input id="issueDate" type="date" {...register("issueDate")} />
                <ErrorText message={errors.issueDate?.message} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="bookingId">Prefill from booking (optional)</Label>
                <input type="hidden" {...register("bookingId")} />
                <select id="bookingId" className={selectClass} value={values.bookingId} onChange={(event) => selectBooking(event.target.value)}>
                  <option value="">Create a manual invoice</option>
                  {bookings.map((booking) => (
                    <option key={booking.id} value={booking.id}>
                      {booking.bookingNo} · {booking.title} · {booking.contactName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="tripDestination">Trip Destination</Label>
                <Input id="tripDestination" {...register("tripDestination")} />
                <ErrorText message={errors.tripDestination?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tripStatus">Trip Status</Label>
                <select id="tripStatus" className={selectClass} {...register("tripStatus")}>
                  <option value="upcoming">Upcoming</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Client Details</CardTitle><CardDescription>Client information printed on the invoice.</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="clientName">Client Name</Label>
                <Input id="clientName" autoComplete="name" {...register("customer.name")} />
                <ErrorText message={errors.customer?.name?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="clientPhone">Mobile Number</Label>
                <Input id="clientPhone" type="tel" autoComplete="tel" {...register("customer.phone")} />
                <ErrorText message={errors.customer?.phone?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="clientAddress">Address</Label>
                <Textarea id="clientAddress" rows={3} {...register("customer.address")} />
                <ErrorText message={errors.customer?.address?.message} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Package Details</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="packageDestination">Package Destination</Label>
                <Input id="packageDestination" {...register("package.destination")} />
                <ErrorText message={errors.package?.destination?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="packageStart">Package Start Date</Label>
                <Input id="packageStart" type="date" {...register("package.startDate")} />
                <ErrorText message={errors.package?.startDate?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="packageEnd">Package End Date</Label>
                <Input id="packageEnd" type="date" {...register("package.endDate")} />
                <ErrorText message={errors.package?.endDate?.message} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="packageNights">Duration</Label>
                <div className="grid grid-cols-2 gap-3">
                  <div className="relative">
                    <Input
                      id="packageNights"
                      type="number"
                      min={0}
                      step={1}
                      className="pr-16"
                      value={durationNights}
                      onChange={(event) => updateDuration(event.target.value, durationDays)}
                      aria-label="Duration in nights"
                      placeholder="0"
                    />
                    <span className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">Nights</span>
                  </div>
                  <div className="relative">
                    <Input
                      id="packageDays"
                      type="number"
                      min={0}
                      step={1}
                      className="pr-12"
                      value={durationDays}
                      onChange={(event) => updateDuration(durationNights, event.target.value)}
                      aria-label="Duration in days"
                      placeholder="0"
                    />
                    <span className="absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">Days</span>
                  </div>
                </div>
                <ErrorText message={errors.package?.duration?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="membersCount">Number of Members</Label>
                <Input id="membersCount" type="number" min={1} {...register("package.memberCount", { valueAsNumber: true })} />
                <ErrorText message={errors.package?.memberCount?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="currency">Currency</Label>
                <select id="currency" className={selectClass} {...currencyField} onChange={changeCurrency}>
                  {CURRENCY_CODES.map((code) => <option key={code} value={code}>{code} ({CURRENCIES[code].name})</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="packageTotal">Total Package Price ({CURRENCIES[values.currency].symbol})</Label>
                <Input id="packageTotal" type="number" min={0} step="0.01" {...register("package.totalPrice", { valueAsNumber: true })} />
                <ErrorText message={errors.package?.totalPrice?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="discount">Discount ({CURRENCIES[values.currency].symbol})</Label>
                <Input id="discount" type="number" min={0} step="0.01" {...register("discount", { valueAsNumber: true })} />
                <ErrorText message={errors.discount?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="taxEnabled">GST</Label>
                <select id="taxEnabled" className={selectClass} {...register("taxEnabled", { setValueAs: (value) => value === "true" })}>
                  <option value="false">No GST</option>
                  <option value="true">Add GST</option>
                </select>
              </div>
              {values.taxEnabled && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="taxRate">GST Rate (%)</Label>
                    <Input id="taxRate" type="number" min={0} max={100} step="0.01" {...register("taxRatePercent", { valueAsNumber: true })} />
                    <ErrorText message={errors.taxRatePercent?.message} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="taxMode">GST Mode</Label>
                    <select id="taxMode" className={selectClass} {...register("taxMode")}>
                      <option value="exclusive">Exclusive</option>
                      <option value="inclusive">Inclusive</option>
                    </select>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div><CardTitle>Payments</CardTitle><CardDescription>Record each advance or later payment with its date.</CardDescription></div>
              <Button type="button" variant="outline" size="sm" onClick={() => payments.append({ amount: 0, date: today })}>
                <Plus className="mr-1 size-4" /> Add Payment
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {payments.fields.map((field, index) => (
                <div key={field.id} className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_1fr_auto]">
                  <input type="hidden" {...register(`payments.${index}.paymentId`)} />
                  <div className="space-y-2">
                    <Label htmlFor={`payment-${index}`}>Advance Paid ({CURRENCIES[values.currency].symbol})</Label>
                    <Input id={`payment-${index}`} type="number" min={0.01} step="0.01" {...register(`payments.${index}.amount`, { valueAsNumber: true })} />
                    <ErrorText message={errors.payments?.[index]?.amount?.message} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`payment-date-${index}`}>Date</Label>
                    <Input id={`payment-date-${index}`} type="date" {...register(`payments.${index}.date`)} />
                    <ErrorText message={errors.payments?.[index]?.date?.message} />
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove payment" onClick={() => payments.remove(index)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <ErrorText message={errors.payments?.root?.message} />
              <p className="rounded-md bg-amber-500/10 p-3 text-sm font-medium">
                Remaining Balance: {formatMoney(remaining, values.currency)}
              </p>
              <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="nextPaymentAmount">Next Payment Amount (optional)</Label>
                  <Input
                    id="nextPaymentAmount"
                    type="number"
                    min={0.01}
                    step="0.01"
                    {...register("nextPaymentDue.amount", {
                      setValueAs: (value: string) => value === "" ? undefined : Number(value),
                    })}
                  />
                  <ErrorText message={errors.nextPaymentDue?.amount?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="nextPaymentDate">Next Payment Due Date (optional)</Label>
                  <Input id="nextPaymentDate" type="date" {...register("nextPaymentDue.date")} />
                  <ErrorText message={errors.nextPaymentDue?.date?.message} />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Terms &amp; Conditions</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <TextAreaField label="Payment Terms" name="paymentTerms" register={register} />
              <TextAreaField label="Cancellation Policy" name="cancellationPolicy" register={register} />
              <TextAreaField label="Terms and Conditions" name="termsAndConditions" register={register} />
              <TextAreaField label="Important Notes" name="importantNotes" register={register} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Attach Documents</CardTitle><CardDescription>PDF, JPEG, PNG, WebP, or DOCX; up to 10 MB each. Images are added as pages to the invoice PDF.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <Label htmlFor="invoice-documents" className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
                <Upload className="size-4" /> {uploading ? "Uploading…" : "Choose files"}
              </Label>
              <Input
                id="invoice-documents"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.docx"
                multiple
                disabled={uploading}
                className="sr-only"
                onChange={(event) => {
                  void uploadDocuments(event.currentTarget.files);
                  event.currentTarget.value = "";
                }}
              />
              {attachments.fields.map((attachment, index) => (
                <div key={attachment.fieldKey} className="min-w-0 rounded-md bg-muted px-3 py-2 text-sm">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{attachment.name}</span>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${attachment.name}`} onClick={() => attachments.remove(index)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <AttachmentPreview
                    attachment={attachment}
                    invoiceId={invoice?.id}
                    file={localAttachmentFiles[attachment.id]}
                  />
                </div>
              ))}
              <ErrorText message={errors.attachments?.message} />
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 xl:sticky xl:top-20">
          <InvoiceDocument values={values} business={business} />
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button type="submit" className="w-full sm:w-auto" disabled={pending || uploading || finishing}>
          {pending
            ? "Saving…"
            : invoice
              ? "Save Invoice"
              : editingStrangerInvoice
                ? "Update Stranger Invoice"
                : isStrangerMode
                  ? "Save Stranger Invoice"
                  : "Create Invoice"}
        </Button>
        {editingStrangerInvoice ? (
          <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={cancelEditStrangerInvoice}>
            Cancel Edit
          </Button>
        ) : (
          <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => router.back()}>Cancel</Button>
        )}
        <InvoicePdfButton
          invoiceNo={values.invoiceNo}
          invoiceId={editingStrangerInvoice?.id ?? invoice?.id}
          attachments={values.attachments}
          localAttachmentFiles={localAttachmentFiles}
          className="w-full sm:ml-auto sm:w-auto"
        />
      </div>
      </form>
      {isStrangerMode && strangerSession && (
        <>
          <ConfirmDialog
            open={confirmFinishOpen}
            onOpenChange={setConfirmFinishOpen}
            title="Finish Stranger Invoice Mode?"
            description={`You have unsaved changes in the current form. Any previously saved invoices (${strangerSession.invoiceNo}) will be kept. Do you want to close this stranger session and return to Invoices?`}
            confirmLabel="Finish Session"
            onConfirm={executeFinishSession}
          />
          <ConfirmDialog
            open={Boolean(deleteTarget)}
            onOpenChange={(open) => {
              if (!open) setDeleteTarget(null);
            }}
            title={deleteTarget ? `Delete invoice ${deleteTarget.invoiceNo}?` : "Delete invoice?"}
            description={
              deleteTarget
                ? `Invoice ${deleteTarget.invoiceNo} for ${deleteTarget.customer.name} will be removed from this Stranger session. Other invoices sharing ${deleteTarget.invoiceNo} will not be affected.`
                : ""
            }
            confirmLabel="Delete"
            onConfirm={async () => {
              if (!deleteTarget) return;
              const targetId = deleteTarget.id;
              const res = await deleteInvoice(targetId);
              if (!res.ok) {
                toast.error(res.error);
                return;
              }
              toast.success(`Stranger invoice ${deleteTarget.invoiceNo} deleted`);
              setSessionInvoices((prev) => prev.filter((item) => item.id !== targetId));
              if (editingStrangerInvoice?.id === targetId) {
                cancelEditStrangerInvoice();
              }
              setDeleteTarget(null);
              router.refresh();
            }}
          />
        </>
      )}
    </>
  );
}

function TextAreaField({
  label, name, register,
}: {
  label: string;
  name: "paymentTerms" | "cancellationPolicy" | "termsAndConditions" | "importantNotes";
  register: ReturnType<typeof useForm<InvoiceInput>>["register"];
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Textarea id={name} rows={5} {...register(name)} />
    </div>
  );
}
