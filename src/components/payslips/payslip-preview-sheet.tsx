"use client";

import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/finance/currency";
import type { Payslip } from "@/types/models";

function formatMonthLabel(ym: string) {
  const [y, m] = ym.split("-");
  const year = Number(y);
  const month = Number(m);
  if (!year || !month) return ym || "—";
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

export function PayslipPreviewSheet({ payslip }: { payslip: Payslip }) {
  const safePayDate = payslip.payDate ? formatDate(payslip.payDate) : "—";

  return (
    <div
      className="relative flex flex-col bg-white text-zinc-900 shadow-xl"
      style={{
        width: 794,
        minHeight: 1123,
        padding: "46px 46px 36px",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 pb-4">
        <div className="flex items-center gap-3">
          <img
            src="/tg logo.jpeg"
            alt="TG Tours and Travels"
            className="h-9 w-auto rounded object-contain"
          />
          <div>
            <div className="text-sm font-bold text-zinc-900">TG Tours and Travels</div>
            <div className="text-xs text-slate-500">Employee Salary Payslip</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold tracking-wide text-zinc-900">PAYSLIP</div>
          <div className="text-xs text-slate-500">{payslip.payslipNo || "NEW"}</div>
        </div>
      </div>

      {/* Gold accent rule */}
      <div className="mb-5 h-[2px] w-full" style={{ backgroundColor: "#C9921D" }} />

      {/* Employee & Payslip Metadata Grid */}
      <div className="mb-6 overflow-hidden border border-slate-200 text-xs">
        <div className="grid grid-cols-[135px_1fr_135px_1fr] border-b border-slate-200">
          <div className="bg-slate-50 px-3 py-2 font-bold text-slate-500">Employee Name</div>
          <div className="px-3 py-2 text-zinc-900">{payslip.employeeName || "—"}</div>
          <div className="border-l border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-500">
            Salary Month
          </div>
          <div className="px-3 py-2 text-zinc-900">{formatMonthLabel(payslip.salaryMonth)}</div>
        </div>
        <div className="grid grid-cols-[135px_1fr_135px_1fr] border-b border-slate-200">
          <div className="bg-slate-50 px-3 py-2 font-bold text-slate-500">Email</div>
          <div className="truncate px-3 py-2 text-zinc-900">{payslip.employeeEmail || "—"}</div>
          <div className="border-l border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-500">
            Pay Date
          </div>
          <div className="px-3 py-2 text-zinc-900">{safePayDate}</div>
        </div>
        <div className="grid grid-cols-[135px_1fr_135px_1fr] border-b border-slate-200">
          <div className="bg-slate-50 px-3 py-2 font-bold text-slate-500">Designation</div>
          <div className="px-3 py-2 text-zinc-900">{payslip.designation || "—"}</div>
          <div className="border-l border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-500">
            Department
          </div>
          <div className="px-3 py-2 text-zinc-900">{payslip.department || "—"}</div>
        </div>
        <div className="grid grid-cols-[135px_1fr_135px_1fr]">
          <div className="bg-slate-50 px-3 py-2 font-bold text-slate-500">Status</div>
          <div className="px-3 py-2 font-medium uppercase text-zinc-900">{payslip.status}</div>
          <div className="border-l border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-500">
            Employee ID
          </div>
          <div className="truncate px-3 py-2 font-mono text-[11px] text-zinc-900">
            {payslip.employeeId || "—"}
          </div>
        </div>
      </div>

      {/* Earnings Table */}
      <div className="mb-5 overflow-hidden border border-slate-200 text-xs">
        <div className="flex items-center justify-between bg-zinc-900 px-3 py-2 font-bold text-white">
          <span>Earnings</span>
          <span>Amount</span>
        </div>
        {payslip.earnings.length === 0 ? (
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-slate-500">
            <span>No earnings added</span>
            <span>{formatMoney(0, payslip.currency)}</span>
          </div>
        ) : (
          payslip.earnings.map((item, idx) => (
            <div
              key={`${item.label}-${idx}`}
              className={`flex items-center justify-between border-b border-slate-200 px-3 py-2 ${
                idx % 2 === 1 ? "bg-slate-50" : "bg-white"
              }`}
            >
              <span>{item.label}</span>
              <span>{formatMoney(item.amount, payslip.currency)}</span>
            </div>
          ))
        )}
        <div className="flex items-center justify-between bg-slate-50 px-3 py-2 font-bold text-zinc-900">
          <span>Total Earnings</span>
          <span>{formatMoney(payslip.totalEarnings, payslip.currency)}</span>
        </div>
      </div>

      {/* Deductions Table */}
      <div className="mb-6 overflow-hidden border border-slate-200 text-xs">
        <div className="flex items-center justify-between bg-slate-600 px-3 py-2 font-bold text-white">
          <span>Deductions</span>
          <span>Amount</span>
        </div>
        {payslip.deductions.length === 0 ? (
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-slate-500">
            <span>No deductions</span>
            <span>{formatMoney(0, payslip.currency)}</span>
          </div>
        ) : (
          payslip.deductions.map((item, idx) => (
            <div
              key={`${item.label}-${idx}`}
              className={`flex items-center justify-between border-b border-slate-200 px-3 py-2 ${
                idx % 2 === 1 ? "bg-slate-50" : "bg-white"
              }`}
            >
              <span>{item.label}</span>
              <span>{formatMoney(item.amount, payslip.currency)}</span>
            </div>
          ))
        )}
        <div className="flex items-center justify-between bg-slate-50 px-3 py-2 font-bold text-zinc-900">
          <span>Total Deductions</span>
          <span>{formatMoney(payslip.totalDeductions, payslip.currency)}</span>
        </div>
      </div>

      {/* Net Salary Box */}
      <div
        className="mb-6 flex items-center justify-between rounded-md border bg-slate-50 px-5 py-4"
        style={{ borderColor: "#C9921D" }}
      >
        <span className="text-sm font-bold tracking-wide text-zinc-900">NET SALARY PAYABLE</span>
        <span className="text-lg font-bold text-zinc-900">
          {formatMoney(payslip.netSalary, payslip.currency)}
        </span>
      </div>

      {/* Notes */}
      {payslip.notes.trim() && (
        <div className="mb-6 text-xs">
          <div className="mb-1 font-bold text-zinc-900">Notes:</div>
          <p className="whitespace-pre-wrap leading-relaxed text-slate-500">{payslip.notes}</p>
        </div>
      )}

      {/* Footer */}
      <div className="mt-auto border-t border-slate-100 pt-3 text-[11px] text-slate-500">
        This is a computer-generated payslip from TG Tours and Travels.
      </div>
    </div>
  );
}

