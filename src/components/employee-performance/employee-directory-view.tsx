"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Search, UserCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/format";
import type { PerformanceEmployeeRow } from "@/lib/data/employee-performance";

export function EmployeeDirectoryView({
  employees,
}: {
  employees: PerformanceEmployeeRow[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "disabled">("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return employees.filter((emp) => {
      if (statusFilter === "active" && emp.disabled) return false;
      if (statusFilter === "disabled" && !emp.disabled) return false;
      if (!q) return true;
      return (
        emp.name.toLocaleLowerCase().includes(q) ||
        emp.email.toLocaleLowerCase().includes(q) ||
        emp.username.toLocaleLowerCase().includes(q) ||
        emp.designation.toLocaleLowerCase().includes(q) ||
        emp.department.toLocaleLowerCase().includes(q)
      );
    });
  }, [employees, search, statusFilter]);

  const hasFilters = Boolean(search.trim() || statusFilter !== "all");

  return (
    <div className="space-y-4">
      <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(9rem,0.8fr)_auto] sm:items-end">
        <div className="space-y-2">
          <Label htmlFor="emp-perf-search">Search employee</Label>
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="emp-perf-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, email, designation, or department…"
              className="pl-9"
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="emp-perf-status">Status</Label>
          <select
            id="emp-perf-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "disabled")}
            className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
          >
            <option value="all">All employees</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={!hasFilters}
          onClick={() => {
            setSearch("");
            setStatusFilter("all");
          }}
        >
          <X className="mr-2 size-4" /> Clear
        </Button>
      </div>

      {employees.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center sm:p-12">
          <UserCheck className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-2 text-lg font-semibold">No employees found</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Create employee accounts in Settings → Employees to view their targets, performance, and payslips here.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
          No employees match your current search or filters.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-sm text-muted-foreground">
            <span>
              Showing {filtered.length} of {employees.length} employees (A–Z)
            </span>
          </div>
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="bg-muted/70 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Employee</th>
                <th className="px-4 py-3 font-medium">Designation / Dept</th>
                <th className="px-4 py-3 font-medium">Joining Date</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Targets</th>
                <th className="px-4 py-3 text-right font-medium">Payslips</th>
                <th className="px-4 py-3 text-right font-medium">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((emp) => (
                <tr key={emp.uid} className="hover:bg-muted/40">
                  <td className="px-4 py-3">
                    <Link
                      href={`/employee-performance/${emp.uid}`}
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {emp.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">{emp.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{emp.designation || "—"}</div>
                    {emp.department && (
                      <div className="text-xs text-muted-foreground">{emp.department}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {emp.joinedAt ? formatDate(emp.joinedAt) : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={emp.disabled ? "outline" : "default"}>
                      {emp.disabled ? "Disabled" : "Active"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-medium">{emp.targetsCount}</td>
                  <td className="px-4 py-3 text-right font-medium">{emp.payslipsCount}</td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/employee-performance/${emp.uid}`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      View Profile <ArrowRight className="ml-1.5 size-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
