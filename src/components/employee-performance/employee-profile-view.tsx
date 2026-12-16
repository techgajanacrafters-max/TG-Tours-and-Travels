"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Calendar,
  Download,
  Eye,
  FileSpreadsheet,
  ShieldCheck,
  Target,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { PayslipPreviewSheet } from "@/components/payslips/payslip-preview-sheet";
import { NAV_ITEMS } from "@/components/layout/nav-items";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney, fromMinor, type CurrencyCode } from "@/lib/finance/currency";
import { formatDate } from "@/lib/format";
import { downloadPayslipPdf } from "@/lib/reports/payslip-pdf";
import type { EmployeePerformanceProfile } from "@/lib/data/employee-performance";
import type { Payslip } from "@/types/models";

type TabKey = "overview" | "targets" | "performance" | "payslips" | "access";

const TABS: { key: TabKey; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "targets", label: "Targets" },
  { key: "performance", label: "Performance" },
  { key: "payslips", label: "Payslips" },
  { key: "access", label: "Access & Details" },
];

export function EmployeeProfileView({
  profile,
  isManager,
}: {
  profile: EmployeePerformanceProfile;
  isManager: boolean;
}) {
  const [tab, setTab] = useState<TabKey>("overview");
  const [viewingPayslip, setViewingPayslip] = useState<Payslip | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const { employee, salaryConfig, targets, targetSummary, performance, payslips } = profile;

  async function handleDownload(p: Payslip) {
    setDownloadingId(p.id);
    try {
      await downloadPayslipPdf(p);
    } catch {
      toast.error("Could not download payslip PDF");
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top KPI Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardDescription>Leads Handled / Converted</CardDescription>
              <CardTitle className="mt-1 text-2xl">
                {performance.leadsHandled} / {performance.leadsConverted}
              </CardTitle>
            </div>
            <Briefcase className="size-5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {performance.leadConversionPct}% conversion rate
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardDescription>Bookings Generated</CardDescription>
              <CardTitle className="mt-1 text-2xl">{performance.bookingsGenerated}</CardTitle>
            </div>
            <Calendar className="size-5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {performance.completedBookings} completed · {performance.customersAdded} customers added
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardDescription>Target Achievement</CardDescription>
              <CardTitle className="mt-1 text-2xl">{targetSummary.avgAchievementPct}%</CardTitle>
            </div>
            <Target className="size-5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {targetSummary.completed} completed · {targetSummary.pending} active
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardDescription>Payslips Issued</CardDescription>
              <CardTitle className="mt-1 text-2xl">{payslips.length}</CardTitle>
            </div>
            <FileSpreadsheet className="size-5 text-muted-foreground" />
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {payslips[0]
              ? `Latest: ${formatMoney(payslips[0].netSalary, payslips[0].currency)} (${payslips[0].salaryMonth})`
              : "No payslips issued yet"}
          </CardContent>
        </Card>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b pb-2">
        {TABS.map((t) => (
          <Button
            key={t.key}
            type="button"
            variant={tab === t.key ? "default" : "ghost"}
            size="sm"
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {/* A. Employee Overview */}
      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="size-4" /> Employee Overview
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs text-muted-foreground">Full Name</div>
                <div className="font-medium">{employee.name}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Employee ID</div>
                <div className="font-mono text-xs">{employee.uid}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Email</div>
                <div className="font-medium">{employee.email || "—"}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Username</div>
                <div className="font-medium">{employee.username || "—"}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Designation</div>
                <div className="font-medium">{employee.designation || "—"}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Department</div>
                <div className="font-medium">{employee.department || "—"}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Joining Date</div>
                <div className="font-medium">
                  {employee.joinedAt ? formatDate(employee.joinedAt) : "—"}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Employment Status</div>
                <Badge variant={employee.disabled ? "outline" : "default"}>
                  {employee.disabled ? "Disabled" : "Active"}
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="size-4" /> Revenue &amp; Salary Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <div className="mb-1 text-xs text-muted-foreground">Booking Revenue Generated</div>
                {performance.revenueByCurrency.length === 0 ? (
                  <div className="font-medium text-muted-foreground">No bookings recorded yet</div>
                ) : (
                  <div className="flex flex-wrap gap-3">
                    {performance.revenueByCurrency.map((rev) => (
                      <div key={rev.currency} className="rounded-md border bg-muted/40 px-3 py-2 font-semibold">
                        {formatMoney(rev.amount, rev.currency as CurrencyCode)}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1 text-xs text-muted-foreground">Configured Salary Profile</div>
                {salaryConfig ? (
                  <div className="space-y-1 rounded-md border p-3">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Earnings components</span>
                      <span className="font-medium">{salaryConfig.earnings.length}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Deductions components</span>
                      <span className="font-medium">{salaryConfig.deductions.length}</span>
                    </div>
                    <div className="flex justify-between border-t pt-1.5 text-xs font-semibold">
                      <span>Configured Net</span>
                      <span>
                        {formatMoney(
                          salaryConfig.earnings.reduce((s, e) => s + e.amount, 0) -
                            salaryConfig.deductions.reduce((s, d) => s + d.amount, 0),
                          salaryConfig.currency,
                        )}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-muted-foreground">No salary configuration set yet.</div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* B. Targets */}
      {tab === "targets" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assigned Targets</CardTitle>
            <CardDescription>
              {targetSummary.total} total · {targetSummary.completed} completed · {targetSummary.pending} in progress · {targetSummary.expired} expired
            </CardDescription>
          </CardHeader>
          <CardContent>
            {targets.length === 0 ? (
              <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                No targets assigned to this employee.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="bg-muted/70 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Title / Metric</th>
                      <th className="px-4 py-3 font-medium">Period</th>
                      <th className="px-4 py-3 text-right font-medium">Target</th>
                      <th className="px-4 py-3 text-right font-medium">Achieved</th>
                      <th className="px-4 py-3 text-right font-medium">Progress</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {targets.map((t) => {
                      const isMoney = t.metric === "revenue" || t.metric === "profit";
                      const currency = t.currency || "INR";
                      const targetVal = isMoney
                        ? formatMoney(t.targetValue, currency)
                        : String(t.targetValue);
                      const actualVal =
                        t.actualValue === null
                          ? "—"
                          : isMoney
                            ? formatMoney(t.actualValue, currency)
                            : String(t.actualValue);
                      const pctLabel =
                        t.progressPercent === null
                          ? "—"
                          : `${Math.round(t.progressPercent * 10) / 10}%`;
                      return (
                        <tr key={t.id} className="hover:bg-muted/40">
                          <td className="px-4 py-3">
                            <div className="font-medium">{t.name}</div>
                            <div className="text-xs capitalize text-muted-foreground">
                              {t.metric.replaceAll("_", " ")} · {t.period.replaceAll("_", " ")}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {formatDate(t.startDate)} – {formatDate(t.endDate)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium">{targetVal}</td>
                          <td className="px-4 py-3 text-right font-medium">{actualVal}</td>
                          <td className="px-4 py-3 text-right font-semibold">{pctLabel}</td>
                          <td className="px-4 py-3">
                            <Badge variant={t.displayStatus === "completed" ? "default" : "outline"}>
                              {t.displayStatus.replaceAll("_", " ")}
                            </Badge>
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
      )}

      {/* C. Performance */}
      {tab === "performance" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Bookings Created by {employee.name}</CardTitle>
              <CardDescription>
                Actual booking records linked to this employee account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {performance.recentBookings.length === 0 ? (
                <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                  No bookings created by this employee yet.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-muted/70 text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-medium">Booking</th>
                        <th className="px-4 py-3 font-medium">Destination</th>
                        <th className="px-4 py-3 font-medium">Travel Date</th>
                        <th className="px-4 py-3 text-right font-medium">Amount</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {performance.recentBookings.map((b) => (
                        <tr key={b.id} className="hover:bg-muted/40">
                          <td className="px-4 py-3 font-medium">
                            <Link href={`/bookings/${b.id}`} className="text-primary hover:underline">
                              {b.bookingNo}
                            </Link>
                            <div className="text-xs text-muted-foreground">{b.title}</div>
                          </td>
                          <td className="px-4 py-3">{b.destination}</td>
                          <td className="px-4 py-3">{formatDate(b.travelStart)}</td>
                          <td className="px-4 py-3 text-right font-medium">
                            {formatMoney(b.totalAmount, b.currency)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline">{b.status}</Badge>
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

      {/* D. Payslips */}
      {tab === "payslips" && (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Payslip History</CardTitle>
              <CardDescription>
                Monthly salary statements and PDF downloads for {employee.name}.
              </CardDescription>
            </div>
            {isManager && (
              <Link href="/payslips/new" className="text-sm font-medium text-primary hover:underline">
                + Generate Payslip
              </Link>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {salaryConfig && (
              <div className="rounded-lg border bg-muted/30 p-4 text-sm">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Configured Salary Structure ({salaryConfig.currency})
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-xs font-medium text-emerald-700">Earnings</div>
                    {salaryConfig.earnings.map((e, i) => (
                      <div key={i} className="flex justify-between text-xs py-0.5">
                        <span>{e.label}</span>
                        <span className="font-medium">{fromMinor(e.amount)} {salaryConfig.currency}</span>
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-medium text-rose-700">Deductions</div>
                    {salaryConfig.deductions.length === 0 ? (
                      <div className="text-xs text-muted-foreground">None</div>
                    ) : (
                      salaryConfig.deductions.map((d, i) => (
                        <div key={i} className="flex justify-between text-xs py-0.5">
                          <span>{d.label}</span>
                          <span className="font-medium">{fromMinor(d.amount)} {salaryConfig.currency}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {payslips.length === 0 ? (
              <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                No payslips generated for this employee yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="bg-muted/70 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Payslip No</th>
                      <th className="px-4 py-3 font-medium">Month / Year</th>
                      <th className="px-4 py-3 font-medium">Pay Date</th>
                      <th className="px-4 py-3 text-right font-medium">Net Salary</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {payslips.map((p) => (
                      <tr key={p.id} className="hover:bg-muted/40">
                        <td className="px-4 py-3 font-medium">{p.payslipNo}</td>
                        <td className="px-4 py-3">{p.salaryMonth}</td>
                        <td className="px-4 py-3">{formatDate(p.payDate)}</td>
                        <td className="px-4 py-3 text-right font-semibold">
                          {formatMoney(p.netSalary, p.currency)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={p.status === "paid" ? "default" : "outline"}>{p.status}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button type="button" size="sm" variant="outline" onClick={() => setViewingPayslip(p)}>
                              <Eye className="mr-1 size-3.5" /> View
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={downloadingId === p.id}
                              onClick={() => handleDownload(p)}
                            >
                              <Download className="mr-1 size-3.5" />
                              {downloadingId === p.id ? "PDF…" : "PDF"}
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
      )}

      {/* E. Additional Employee Information */}
      {tab === "access" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4" /> Module Permissions &amp; Account Details
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Access Mode</div>
              <div className="mt-1 font-medium capitalize">{employee.accessMode}</div>
            </div>
            <div>
              <div className="mb-2 text-xs text-muted-foreground">Assigned Sidebar Modules</div>
              <div className="flex flex-wrap gap-2">
                {employee.modules.length === 0 ? (
                  <span className="text-muted-foreground">No modules assigned</span>
                ) : (
                  employee.modules.map((mod) => (
                    <Badge key={mod} variant="secondary">
                      {NAV_ITEMS.find((n) => n.module === mod)?.label ?? mod}
                    </Badge>
                  ))
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Payslip Preview Modal */}
      <Dialog
        open={Boolean(viewingPayslip)}
        onOpenChange={(open) => {
          if (!open) setViewingPayslip(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {viewingPayslip ? `${viewingPayslip.payslipNo} · ${viewingPayslip.employeeName}` : "Payslip Preview"}
            </DialogTitle>
            <DialogDescription>Monthly salary statement preview.</DialogDescription>
          </DialogHeader>
          {viewingPayslip && (
            <div className="flex justify-center overflow-x-auto rounded-lg bg-slate-100 p-4">
              <div className="origin-top" style={{ zoom: 0.72 }}>
                <PayslipPreviewSheet payslip={viewingPayslip} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setViewingPayslip(null)}>
              Close
            </Button>
            {viewingPayslip && (
              <Button
                type="button"
                disabled={downloadingId === viewingPayslip.id}
                onClick={() => handleDownload(viewingPayslip)}
              >
                <Download className="mr-1.5 size-4" />
                {downloadingId === viewingPayslip.id ? "Downloading…" : "Download PDF"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
