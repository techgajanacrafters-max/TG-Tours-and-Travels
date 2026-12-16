"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  Eye,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  createPayslip,
  deletePayslip,
  saveEmployeeSalaryConfig,
  updatePayslipStatus,
} from "@/actions/payslips";
import { PayslipPreviewSheet } from "@/components/payslips/payslip-preview-sheet";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PayslipEmployee } from "@/lib/data/payslips";
import { CURRENCIES, CURRENCY_CODES, formatMoney, fromMinor, toMinor, type CurrencyCode } from "@/lib/finance/currency";
import { formatDate } from "@/lib/format";
import { downloadPayslipPdf } from "@/lib/reports/payslip-pdf";
import type { EmployeeSalaryConfig, Payslip, PayslipStatus } from "@/types/models";

type EditableComponent = { label: string; amount: string };

type Props = {
  payslips: Payslip[];
  employees: PayslipEmployee[];
  salaryConfigs: EmployeeSalaryConfig[];
  isManager: boolean;
  today: string;
};

const STATUS_BADGE: Record<PayslipStatus, { label: string; variant: "outline" | "secondary" | "default" }> = {
  draft: { label: "Draft", variant: "outline" },
  issued: { label: "Issued", variant: "secondary" },
  paid: { label: "Paid", variant: "default" },
};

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

export function PayslipsView({
  payslips,
  employees,
  salaryConfigs,
  isManager,
  today,
}: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [monthFilter, setMonthFilter] = useState("all");
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Payslip | null>(null);
  const [viewing, setViewing] = useState<Payslip | null>(null);
  const [pending, startTransition] = useTransition();

  // Generate Payslip Dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [selectedEmpId, setSelectedEmpId] = useState(employees[0]?.uid ?? "");
  const [designation, setDesignation] = useState("");
  const [department, setDepartment] = useState("");
  const [salaryMonth, setSalaryMonth] = useState(today.slice(0, 7));
  const [payDate, setPayDate] = useState(today);
  const [currency, setCurrency] = useState<CurrencyCode>("INR");
  const [status, setStatus] = useState<PayslipStatus>("issued");
  const [notes, setNotes] = useState("");
  const [earnings, setEarnings] = useState<EditableComponent[]>(DEFAULT_EARNINGS);
  const [deductions, setDeductions] = useState<EditableComponent[]>(DEFAULT_DEDUCTIONS);

  const configByEmp = useMemo(
    () => new Map(salaryConfigs.map((c) => [c.employeeId, c])),
    [salaryConfigs],
  );

  const months = useMemo(
    () => Array.from(new Set(payslips.map((p) => p.salaryMonth))).sort((a, b) => b.localeCompare(a)),
    [payslips],
  );

  const filteredPayslips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payslips.filter((p) => {
      if (monthFilter !== "all" && p.salaryMonth !== monthFilter) return false;
      if (employeeFilter !== "all" && p.employeeId !== employeeFilter) return false;
      if (!q) return true;
      return (
        p.employeeName.toLowerCase().includes(q)
        || p.payslipNo.toLowerCase().includes(q)
        || p.designation.toLowerCase().includes(q)
      );
    });
  }, [payslips, search, monthFilter, employeeFilter]);

  function loadEmployeeIntoForm(empId: string) {
    setSelectedEmpId(empId);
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

  function openGenerateDialog() {
    const firstId = selectedEmpId || employees[0]?.uid || "";
    if (firstId) loadEmployeeIntoForm(firstId);
    setSalaryMonth(today.slice(0, 7));
    setPayDate(today);
    setStatus("issued");
    setNotes("");
    setCreateOpen(true);
  }

  function openConfigDialog() {
    const firstId = selectedEmpId || employees[0]?.uid || "";
    if (firstId) loadEmployeeIntoForm(firstId);
    setConfigOpen(true);
  }

  const parsedEarnings = toMinorList(earnings);
  const parsedDeductions = toMinorList(deductions);
  const totalEarnings = parsedEarnings.reduce((sum, i) => sum + i.amount, 0);
  const totalDeductions = parsedDeductions.reduce((sum, i) => sum + i.amount, 0);
  const netSalary = totalEarnings - totalDeductions;

  function handleSaveConfig() {
    if (!selectedEmpId) {
      toast.error("Select an employee first");
      return;
    }
    startTransition(async () => {
      const res = await saveEmployeeSalaryConfig({
        employeeId: selectedEmpId,
        designation,
        department,
        currency,
        earnings: parsedEarnings,
        deductions: parsedDeductions,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Salary configuration saved");
      setConfigOpen(false);
      router.refresh();
    });
  }

  function handleCreatePayslip() {
    if (!selectedEmpId) {
      toast.error("Select an employee first");
      return;
    }
    startTransition(async () => {
      const res = await createPayslip({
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
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Payslip generated");
      setCreateOpen(false);
      router.refresh();
    });
  }

  async function handleDownload(payslip: Payslip) {
    setDownloadingId(payslip.id);
    try {
      await downloadPayslipPdf(payslip);
    } catch (error) {
      console.error("Failed to generate payslip PDF:", error);
      toast.error("Could not download payslip PDF");
    } finally {
      setDownloadingId(null);
    }
  }

  function handleStatusChange(id: string, nextStatus: PayslipStatus) {
    startTransition(async () => {
      const res = await updatePayslipStatus(id, nextStatus);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Payslip status updated");
      router.refresh();
    });
  }

  function handleDelete() {
    if (!deleting) return;
    const id = deleting.id;
    startTransition(async () => {
      const res = await deletePayslip(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Payslip deleted");
      setDeleting(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div className="space-y-1">
              <CardDescription>Total payslips</CardDescription>
              <CardTitle className="text-2xl">{payslips.length}</CardTitle>
            </div>
            <FileSpreadsheet className="size-5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {isManager ? "Across all employees" : "Issued to your account"}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div className="space-y-1">
              <CardDescription>Latest net salary</CardDescription>
              <CardTitle className="text-2xl">
                {payslips[0] ? formatMoney(payslips[0].netSalary, payslips[0].currency) : "—"}
              </CardTitle>
            </div>
            <Wallet className="size-5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {payslips[0] ? `${payslips[0].salaryMonth} · ${payslips[0].employeeName}` : "No payslips generated yet"}
          </CardContent>
        </Card>
        {isManager && (
          <Card>
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div className="space-y-1">
                <CardDescription>Salary profiles</CardDescription>
                <CardTitle className="text-2xl">{salaryConfigs.length}</CardTitle>
              </div>
              <Users className="size-5 text-muted-foreground" />
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {employees.length} eligible employees in directory
            </CardContent>
          </Card>
        )}
      </div>

      {/* Actions & Filters */}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Payslip register</CardTitle>
            <CardDescription>
              {isManager
                ? "Generate monthly payslips, manage status, and download TG Tours and Travels PDFs."
                : "Review your monthly salary breakdowns and download PDF copies."}
            </CardDescription>
          </div>
          {isManager && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={openConfigDialog} disabled={employees.length === 0}>
                <Settings2 className="mr-2 size-4" /> Salary Setup
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search payslip no. or employee…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="border-input bg-background h-9 rounded-md border px-3 text-sm"
            >
              <option value="all">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            {isManager && (
              <select
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="border-input bg-background h-9 rounded-md border px-3 text-sm"
              >
                <option value="all">All employees</option>
                {employees.map((emp) => (
                  <option key={emp.uid} value={emp.uid}>{emp.name}</option>
                ))}
              </select>
            )}
          </div>

          {filteredPayslips.length === 0 ? (
            <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
              No payslips found matching the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Payslip</th>
                    <th className="py-2 pr-3 font-medium">Employee Name</th>
                    <th className="py-2 pr-3 font-medium">Employee ID</th>
                    <th className="py-2 pr-3 font-medium">Month</th>
                    <th className="py-2 pr-3 font-medium">Year</th>
                    <th className="py-2 pr-3 font-medium">Generated Date</th>
                    <th className="py-2 pr-3 text-right font-medium">Net Salary</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPayslips.map((p) => {
                    const badge = STATUS_BADGE[p.status];
                    const [yearPart = "—", monthPart = ""] = p.salaryMonth.split("-");
                    const monthNum = Number(monthPart);
                    const monthName = monthNum
                      ? new Intl.DateTimeFormat("en", { month: "short" }).format(
                          new Date(Date.UTC(Number(yearPart) || 2026, monthNum - 1, 1)),
                        )
                      : p.salaryMonth;
                    return (
                      <tr key={p.id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-3 pr-3 font-medium">{p.payslipNo}</td>
                        <td className="py-3 pr-3">
                          <span className="block font-medium">{p.employeeName}</span>
                          {p.designation && (
                            <span className="text-xs text-muted-foreground">{p.designation}</span>
                          )}
                        </td>
                        <td className="py-3 pr-3 font-mono text-xs text-muted-foreground">
                          {p.employeeId}
                        </td>
                        <td className="py-3 pr-3">{monthName}</td>
                        <td className="py-3 pr-3">{yearPart}</td>
                        <td className="py-3 pr-3">{formatDate(p.createdAt || p.payDate)}</td>
                        <td className="py-3 pr-3 text-right font-semibold">
                          {formatMoney(p.netSalary, p.currency)}
                        </td>
                        <td className="py-3 pr-3">
                          {isManager ? (
                            <select
                              value={p.status}
                              disabled={pending}
                              onChange={(e) => handleStatusChange(p.id, e.target.value as PayslipStatus)}
                              className="border-input bg-background h-7 rounded border px-2 text-xs"
                            >
                              <option value="draft">Draft</option>
                              <option value="issued">Issued</option>
                              <option value="paid">Paid</option>
                            </select>
                          ) : (
                            <Badge variant={badge.variant}>{badge.label}</Badge>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setViewing(p)}
                            >
                              <Eye className="mr-1 size-3.5" />
                              View
                            </Button>
                            {isManager && (
                              <Link
                                href={`/payslips/${p.id}/edit`}
                                className={buttonVariants({ size: "sm", variant: "outline" })}
                              >
                                <Pencil className="mr-1 size-3.5" />
                                Edit
                              </Link>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={downloadingId === p.id}
                              onClick={() => handleDownload(p)}
                            >
                              <Download className="mr-1.5 size-3.5" />
                              {downloadingId === p.id ? "PDF…" : "PDF"}
                            </Button>
                            {isManager && (
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                className="text-destructive hover:text-destructive"
                                onClick={() => setDeleting(p)}
                                aria-label={`Delete ${p.payslipNo}`}
                              >
                                <Trash2 className="size-4" />
                              </Button>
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
        </CardContent>
      </Card>

      {/* Generate Payslip OR Salary Setup Dialog */}
      {(createOpen || configOpen) && (
        <Dialog
          open={createOpen || configOpen}
          onOpenChange={(open) => {
            if (!open) {
              setCreateOpen(false);
              setConfigOpen(false);
            }
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {configOpen ? "Configure Employee Salary" : "Generate Monthly Payslip"}
              </DialogTitle>
              <DialogDescription>
                {configOpen
                  ? "Save default earnings and deductions for an employee so monthly payslips pre-fill automatically."
                  : "Review earnings and deductions for the selected salary month. Duplicate payslips for the same employee and month are prevented."}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-emp">Employee</Label>
                  <select
                    id="payslip-emp"
                    value={selectedEmpId}
                    onChange={(e) => loadEmployeeIntoForm(e.target.value)}
                    className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                  >
                    {employees.map((emp) => (
                      <option key={emp.uid} value={emp.uid}>
                        {emp.name} ({emp.email})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-currency">Currency</Label>
                  <select
                    id="payslip-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
                  >
                    {CURRENCY_CODES.map((code) => (
                      <option key={code} value={code}>
                        {code} — {CURRENCIES[code].name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-designation">Designation</Label>
                  <Input
                    id="payslip-designation"
                    placeholder="e.g. Travel Executive"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-department">Department</Label>
                  <Input
                    id="payslip-department"
                    placeholder="e.g. Operations"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                  />
                </div>
              </div>

              {createOpen && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="payslip-month">Salary Month</Label>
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
              )}

              {/* Earnings */}
              <div className="space-y-2 rounded-lg border p-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold">Earnings</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setEarnings((prev) => [...prev, { label: "", amount: "0" }])}
                  >
                    <Plus className="mr-1 size-3.5" /> Add earning
                  </Button>
                </div>
                {earnings.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_8rem_auto] gap-2">
                    <Input
                      placeholder="Component name"
                      value={item.label}
                      onChange={(e) =>
                        setEarnings((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row)),
                        )
                      }
                    />
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Amount"
                      value={item.amount}
                      onChange={(e) =>
                        setEarnings((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, amount: e.target.value } : row)),
                        )
                      }
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={earnings.length <= 1}
                      onClick={() => setEarnings((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>

              {/* Deductions */}
              <div className="space-y-2 rounded-lg border p-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold">Deductions</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDeductions((prev) => [...prev, { label: "", amount: "0" }])}
                  >
                    <Plus className="mr-1 size-3.5" /> Add deduction
                  </Button>
                </div>
                {deductions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No deductions added.</p>
                ) : (
                  deductions.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-[1fr_8rem_auto] gap-2">
                      <Input
                        placeholder="Deduction name"
                        value={item.label}
                        onChange={(e) =>
                          setDeductions((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, label: e.target.value } : row)),
                          )
                        }
                      />
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Amount"
                        value={item.amount}
                        onChange={(e) =>
                          setDeductions((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, amount: e.target.value } : row)),
                          )
                        }
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => setDeductions((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))
                )}
              </div>

              {/* Live Totals */}
              <div className="grid gap-2 rounded-lg bg-muted/50 p-3 text-sm sm:grid-cols-3">
                <div>
                  <span className="text-xs text-muted-foreground">Total Earnings</span>
                  <p className="font-semibold">{formatMoney(totalEarnings, currency)}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Total Deductions</span>
                  <p className="font-semibold">{formatMoney(totalDeductions, currency)}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground">Net Salary</span>
                  <p className="font-bold text-primary">{formatMoney(netSalary, currency)}</p>
                </div>
              </div>

              {createOpen && (
                <div className="space-y-1.5">
                  <Label htmlFor="payslip-notes">Notes (optional)</Label>
                  <Textarea
                    id="payslip-notes"
                    rows={2}
                    placeholder="Payment remarks or bank transfer reference…"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCreateOpen(false);
                  setConfigOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={pending}
                onClick={configOpen ? handleSaveConfig : handleCreatePayslip}
              >
                {pending
                  ? "Saving…"
                  : configOpen
                    ? "Save Salary Config"
                    : "Generate Payslip"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* View Payslip Dialog */}
      <Dialog
        open={Boolean(viewing)}
        onOpenChange={(open) => {
          if (!open) setViewing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {viewing ? `${viewing.payslipNo} · ${viewing.employeeName}` : "Payslip Preview"}
            </DialogTitle>
            <DialogDescription>
              Preview of the generated payslip statement.
            </DialogDescription>
          </DialogHeader>
          {viewing && (
            <div className="flex justify-center overflow-x-auto rounded-lg bg-slate-100 p-4">
              <div className="origin-top" style={{ zoom: 0.72 }}>
                <PayslipPreviewSheet payslip={viewing} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setViewing(null)}>
              Close
            </Button>
            {viewing && (
              <Button
                type="button"
                disabled={downloadingId === viewing.id}
                onClick={() => handleDownload(viewing)}
              >
                <Download className="mr-1.5 size-4" />
                {downloadingId === viewing.id ? "Downloading…" : "Download PDF"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => { if (!open) setDeleting(null); }}
        title={`Delete ${deleting?.payslipNo ?? "payslip"}?`}
        description="This payslip will be removed from the register. You can generate a replacement for that month afterward."
        confirmLabel="Delete"
        onConfirm={handleDelete}
      />
    </div>
  );
}
