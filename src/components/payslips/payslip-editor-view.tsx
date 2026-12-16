"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, FileText, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createPayslip, updatePayslip } from "@/actions/payslips";
import { PayslipPreviewSheet } from "@/components/payslips/payslip-preview-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PayslipEmployee } from "@/lib/data/payslips";
import {
  CURRENCIES,
  CURRENCY_CODES,
  formatMoney,
  fromMinor,
  toMinor,
  type CurrencyCode,
} from "@/lib/finance/currency";
import { downloadPayslipPdf } from "@/lib/reports/payslip-pdf";
import type { EmployeeSalaryConfig, Payslip, PayslipStatus } from "@/types/models";

type EditableComponent = { label: string; amount: string };

const DEFAULT_EARNINGS: EditableComponent[] = [
  { label: "Basic Salary", amount: "25000" },
  { label: "HRA", amount: "5000" },
];

const DEFAULT_DEDUCTIONS: EditableComponent[] = [
  { label: "Professional Tax", amount: "0" },
];

function toEditable(items: { label: string; amount: number }[]): EditableComponent[] {
  return items.map((i) => ({ label: i.label, amount: String(fromMinor(i.amount)) }));
}

function toMinorList(items: EditableComponent[]) {
  return items
    .map((item) => ({
      label: item.label.trim(),
      amount: toMinor(Number(item.amount) || 0),
    }))
    .filter((item) => item.label.length > 0);
}

const PREVIEW_WIDTH = 794;
const PREVIEW_HEIGHT = 1123;

export function PayslipEditorView({
  mode,
  initialPayslip,
  employees,
  salaryConfigs,
  today,
}: {
  mode: "create" | "edit";
  initialPayslip?: Payslip;
  employees: PayslipEmployee[];
  salaryConfigs: EmployeeSalaryConfig[];
  today: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const configByEmp = useMemo(
    () => new Map(salaryConfigs.map((c) => [c.employeeId, c])),
    [salaryConfigs],
  );

  const initialEmpId =
    initialPayslip?.employeeId ?? employees[0]?.uid ?? "";
  const initialConfig = initialEmpId ? configByEmp.get(initialEmpId) : undefined;

  const [selectedEmpId, setSelectedEmpId] = useState(initialEmpId);
  const [designation, setDesignation] = useState(
    initialPayslip?.designation ?? initialConfig?.designation ?? "",
  );
  const [department, setDepartment] = useState(
    initialPayslip?.department ?? initialConfig?.department ?? "",
  );
  const [salaryMonth, setSalaryMonth] = useState(
    initialPayslip?.salaryMonth ?? today.slice(0, 7),
  );
  const [payDate, setPayDate] = useState(
    initialPayslip?.payDate?.slice(0, 10) ?? today,
  );
  const [currency, setCurrency] = useState<CurrencyCode>(
    initialPayslip?.currency ?? initialConfig?.currency ?? "INR",
  );
  const [status, setStatus] = useState<PayslipStatus>(
    initialPayslip?.status ?? "issued",
  );
  const [notes, setNotes] = useState(initialPayslip?.notes ?? "");
  const [earnings, setEarnings] = useState<EditableComponent[]>(() =>
    initialPayslip?.earnings?.length
      ? toEditable(initialPayslip.earnings)
      : initialConfig?.earnings?.length
        ? toEditable(initialConfig.earnings)
        : DEFAULT_EARNINGS,
  );
  const [deductions, setDeductions] = useState<EditableComponent[]>(() =>
    initialPayslip
      ? toEditable(initialPayslip.deductions)
      : initialConfig
        ? toEditable(initialConfig.deductions)
        : DEFAULT_DEDUCTIONS,
  );

  const previewWrap = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.6);

  useEffect(() => {
    const fit = () => {
      if (!previewWrap.current) return;
      const w = previewWrap.current.clientWidth - 48;
      setScale(Math.max(0.25, Math.min(1, w / PREVIEW_WIDTH)));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  function handleEmployeeChange(empId: string) {
    setSelectedEmpId(empId);
    if (mode === "edit") return;
    const cfg = configByEmp.get(empId);
    if (cfg) {
      setDesignation(cfg.designation);
      setDepartment(cfg.department);
      setCurrency(cfg.currency);
      setEarnings(cfg.earnings.length ? toEditable(cfg.earnings) : DEFAULT_EARNINGS);
      setDeductions(toEditable(cfg.deductions));
    } else {
      setDesignation("");
      setDepartment("");
      setCurrency("INR");
      setEarnings(DEFAULT_EARNINGS);
      setDeductions(DEFAULT_DEDUCTIONS);
    }
  }

  const parsedEarnings = toMinorList(earnings);
  const parsedDeductions = toMinorList(deductions);
  const totalEarnings = parsedEarnings.reduce((sum, i) => sum + i.amount, 0);
  const totalDeductions = parsedDeductions.reduce((sum, i) => sum + i.amount, 0);
  const netSalary = totalEarnings - totalDeductions;

  const selectedEmployee = employees.find((e) => e.uid === selectedEmpId);

  const previewPayslip: Payslip = {
    id: initialPayslip?.id ?? "preview",
    payslipNo: initialPayslip?.payslipNo ?? "NEW",
    employeeId: selectedEmpId,
    employeeName:
      selectedEmployee?.name ?? initialPayslip?.employeeName ?? "Select Employee",
    employeeEmail:
      selectedEmployee?.email ?? initialPayslip?.employeeEmail ?? "",
    designation,
    department,
    salaryMonth,
    payDate,
    currency,
    earnings: parsedEarnings,
    deductions: parsedDeductions,
    totalEarnings,
    totalDeductions,
    netSalary,
    status,
    notes,
    createdAt: initialPayslip?.createdAt ?? today,
    createdBy: initialPayslip?.createdBy ?? "",
    updatedAt: today,
    updatedBy: "",
    isDeleted: false,
  };

  function handleSave() {
    if (saving || pending) return;
    if (!selectedEmpId) {
      toast.error("Select an employee first");
      return;
    }
    if (parsedEarnings.length === 0) {
      toast.error("Add at least one earning component");
      return;
    }
    setSaving(true);
    startTransition(async () => {
      try {
        const payload = {
          employeeId: selectedEmpId,
          designation,
          department,
          salaryMonth,
          payDate,
          currency,
          earnings: parsedEarnings,
          deductions: parsedDeductions,
          status,
          notes,
        };
        const res =
          mode === "edit" && initialPayslip
            ? await updatePayslip(initialPayslip.id, payload)
            : await createPayslip(payload);
        if (!res.ok) {
          toast.error(res.error);
          setSaving(false);
          return;
        }
        toast.success(
          mode === "edit" ? "Payslip updated" : "Payslip generated and saved",
        );
        router.push("/payslips");
        router.refresh();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Failed to save payslip.",
        );
        setSaving(false);
      }
    });
  }

  async function handleDownloadPdf() {
    setDownloading(true);
    try {
      await downloadPayslipPdf(previewPayslip);
      toast.success(`Downloaded ${previewPayslip.payslipNo}.pdf`);
    } catch {
      toast.error("Failed to generate PDF");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex h-[calc(100vh-5rem)] min-h-[720px] w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <Link
            href="/payslips"
            className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </Link>
          <div
            className="flex h-9 w-9 items-center justify-center rounded-md"
            style={{ background: "#C9921D" }}
          >
            <FileText className="text-white" size={20} />
          </div>
          <div>
            <h1
              className="text-base font-bold text-slate-800"
              style={{ fontFamily: "Playfair Display, Georgia, serif" }}
            >
              TG Tours and Travels
            </h1>
            <p className="text-xs text-slate-500">
              {mode === "edit" && initialPayslip
                ? `Edit Payslip · ${initialPayslip.payslipNo}`
                : "Generate New Payslip"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadPdf}
            disabled={downloading}
          >
            {downloading ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Download className="mr-1.5 size-4" />
            )}
            Download PDF
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving || pending || employees.length === 0}
            style={{ background: "#C9921D" }}
            className="text-white hover:opacity-95"
          >
            {saving || pending ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Save className="mr-1.5 size-4" />
            )}
            {saving || pending
              ? mode === "edit"
                ? "Updating…"
                : "Saving…"
              : mode === "edit"
                ? "Update Payslip"
                : "Save Payslip"}
          </Button>
        </div>
      </header>

      {/* Split Screen */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Side: Editor */}
        <aside className="w-full shrink-0 overflow-y-auto border-b border-slate-200 bg-white p-5 lg:w-[440px] lg:border-r lg:border-b-0">
          <div className="space-y-5">
            <div className="space-y-3">
              <h2 className="border-b border-slate-200 pb-1.5 text-sm font-bold text-slate-800">
                Employee Details
              </h2>
              <div className="space-y-1.5">
                <Label htmlFor="payslip-employee">Employee</Label>
                <select
                  id="payslip-employee"
                  value={selectedEmpId}
                  onChange={(e) => handleEmployeeChange(e.target.value)}
                  className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                >
                  {employees.length === 0 && (
                    <option value="">No eligible employees found</option>
                  )}
                  {employees.map((emp) => (
                    <option key={emp.uid} value={emp.uid}>
                      {emp.name} ({emp.email || emp.uid})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="payslip-emp-id">Employee ID</Label>
                <Input
                  id="payslip-emp-id"
                  value={selectedEmpId || "—"}
                  readOnly
                  className="bg-slate-50 font-mono text-xs text-slate-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-designation">Designation</Label>
                  <Input
                    id="payslip-designation"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Tour Coordinator"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-department">Department</Label>
                  <Input
                    id="payslip-department"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. Operations"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="border-b border-slate-200 pb-1.5 text-sm font-bold text-slate-800">
                Pay Period &amp; Status
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-month">Payslip Month &amp; Year</Label>
                  <Input
                    id="payslip-month"
                    type="month"
                    value={salaryMonth}
                    onChange={(e) => setSalaryMonth(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-paydate">Pay Date</Label>
                  <Input
                    id="payslip-paydate"
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-currency">Currency</Label>
                  <select
                    id="payslip-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                  >
                    {CURRENCY_CODES.map((c) => (
                      <option key={c} value={c}>
                        {c} ({CURRENCIES[c].symbol})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-status">Status</Label>
                  <select
                    id="payslip-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as PayslipStatus)}
                    className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                  >
                    <option value="draft">Draft</option>
                    <option value="issued">Issued</option>
                    <option value="paid">Paid</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Earnings */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                <h2 className="text-sm font-bold text-slate-800">Earnings</h2>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setEarnings((prev) => [...prev, { label: "", amount: "0" }])
                  }
                >
                  <Plus className="mr-1 size-3.5" /> Add Earning
                </Button>
              </div>
              {earnings.map((row, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_110px_auto] gap-2">
                  <Input
                    placeholder="Component name"
                    value={row.label}
                    onChange={(e) =>
                      setEarnings((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, label: e.target.value } : item,
                        ),
                      )
                    }
                  />
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Amount"
                    value={row.amount}
                    onChange={(e) =>
                      setEarnings((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, amount: e.target.value } : item,
                        ),
                      )
                    }
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={earnings.length <= 1}
                    onClick={() =>
                      setEarnings((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2 className="size-4 text-muted-foreground" />
                  </Button>
                </div>
              ))}
            </div>

            {/* Deductions */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                <h2 className="text-sm font-bold text-slate-800">Deductions</h2>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setDeductions((prev) => [...prev, { label: "", amount: "0" }])
                  }
                >
                  <Plus className="mr-1 size-3.5" /> Add Deduction
                </Button>
              </div>
              {deductions.length === 0 ? (
                <p className="text-xs text-muted-foreground">No deductions added.</p>
              ) : (
                deductions.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_110px_auto] gap-2">
                    <Input
                      placeholder="Deduction name"
                      value={row.label}
                      onChange={(e) =>
                        setDeductions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Amount"
                      value={row.amount}
                      onChange={(e) =>
                        setDeductions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, amount: e.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        setDeductions((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                ))
              )}
            </div>

            {/* Summary */}
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-slate-50 p-3 text-xs">
              <div>
                <div className="text-muted-foreground">Total Earnings</div>
                <div className="font-semibold text-emerald-700">
                  {formatMoney(totalEarnings, currency)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Total Deductions</div>
                <div className="font-semibold text-rose-700">
                  {formatMoney(totalDeductions, currency)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Net Salary</div>
                <div className="font-bold text-slate-900">
                  {formatMoney(netSalary, currency)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="payslip-notes">Notes (optional)</Label>
              <Textarea
                id="payslip-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any remarks shown on the payslip"
              />
            </div>
          </div>
        </aside>

        {/* Right Side: Live A4 Preview */}
        <main
          ref={previewWrap}
          className="flex flex-1 flex-col items-center overflow-y-auto bg-slate-200/75 p-6"
        >
          <div className="mb-3 text-xs font-medium text-slate-500">
            Live Payslip Preview · Portrait A4
          </div>
          <div
            style={{
              width: PREVIEW_WIDTH * scale,
              height: PREVIEW_HEIGHT * scale,
            }}
          >
            <div
              style={{
                width: PREVIEW_WIDTH,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              }}
            >
              <PayslipPreviewSheet payslip={previewPayslip} />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

