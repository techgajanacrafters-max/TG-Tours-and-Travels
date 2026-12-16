"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PdfReportChartBar } from "@/lib/reports/pdf";

const BAR_COLORS = [
  "bg-amber-500",
  "bg-blue-600",
  "bg-emerald-600",
  "bg-rose-500",
  "bg-violet-600",
];

export function ReportChartCard({
  title,
  description,
  bars,
}: {
  title: string;
  description?: string;
  bars: PdfReportChartBar[];
}) {
  const maxVal = Math.max(1, ...bars.map((b) => Math.abs(b.value)));

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        {bars.length === 0 ? (
          <p className="text-muted-foreground text-sm">No data available for this period.</p>
        ) : (
          <div className="space-y-3">
            {bars.map((bar, idx) => {
              const pct = Math.max(2, Math.round((Math.abs(bar.value) / maxVal) * 100));
              const colorClass = BAR_COLORS[idx % BAR_COLORS.length];
              return (
                <div key={bar.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="truncate font-medium text-foreground">{bar.label}</span>
                    <span className="shrink-0 font-semibold text-muted-foreground">
                      {bar.formattedValue ?? bar.value.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="bg-muted h-2.5 w-full overflow-hidden rounded-full">
                    <div
                      className={`h-full rounded-full transition-all ${colorClass}`}
                      style={{ width: `${bar.value === 0 ? 0 : pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
