"use client";

import jsPDF from "jspdf";
import { formatDate } from "@/lib/format";
import { formatReportAmount } from "@/lib/reports/pdf";
import type { Payslip } from "@/types/models";

const GOLD: [number, number, number] = [201, 146, 29];
const INK: [number, number, number] = [24, 24, 27];
const MUTED: [number, number, number] = [100, 116, 139];
const BORDER: [number, number, number] = [226, 232, 240];
const SURFACE: [number, number, number] = [248, 250, 252];

let cachedLogoDataUrl: string | null = null;
let cachedLogoDims: { w: number; h: number } | null = null;

async function loadBrandLogo(): Promise<{ dataUrl: string; w: number; h: number } | null> {
  if (cachedLogoDataUrl && cachedLogoDims) {
    return { dataUrl: cachedLogoDataUrl, ...cachedLogoDims };
  }
  if (typeof window === "undefined") return null;

  try {
    const res = await fetch("/tg%20logo.jpeg");
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    const dims = await new Promise<{ w: number; h: number }>((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 160, h: img.naturalHeight || 56 });
      img.onerror = () => resolve({ w: 160, h: 56 });
      img.src = dataUrl;
    });
    cachedLogoDataUrl = dataUrl;
    cachedLogoDims = dims;
    return { dataUrl, ...dims };
  } catch {
    return null;
  }
}

function formatMonthLabel(ym: string) {
  const [y, m] = ym.split("-");
  const year = Number(y);
  const month = Number(m);
  if (!year || !month) return ym;
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

function drawTableSection(
  doc: jsPDF,
  startY: number,
  margin: number,
  pageWidth: number,
  heading: string,
  rows: { label: string; amount: string; bold?: boolean }[],
  headerFill: [number, number, number],
): number {
  const tableWidth = pageWidth - margin * 2;
  const rowHeight = 22;
  let y = startY;

  doc.setFillColor(...headerFill);
  doc.rect(margin, y, tableWidth, rowHeight, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(heading, margin + 10, y + 14.5);
  doc.text("Amount", pageWidth - margin - 10, y + 14.5, { align: "right" });
  y += rowHeight;

  rows.forEach((row, idx) => {
    if (idx % 2 === 1 || row.bold) {
      doc.setFillColor(...SURFACE);
      doc.rect(margin, y, tableWidth, rowHeight, "F");
    }
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.5);
    doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);

    doc.setFont("helvetica", row.bold ? "bold" : "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...INK);
    doc.text(row.label, margin + 10, y + 14.5);
    doc.text(row.amount, pageWidth - margin - 10, y + 14.5, { align: "right" });
    y += rowHeight;
  });

  doc.setDrawColor(...BORDER);
  doc.rect(margin, startY, tableWidth, y - startY, "S");
  return y;
}

export async function downloadPayslipPdf(payslip: Payslip) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  let y = 40;

  const logo = await loadBrandLogo();
  if (logo) {
    const logoHeight = 32;
    const logoWidth = (logo.w / logo.h) * logoHeight;
    doc.addImage(logo.dataUrl, "JPEG", margin, y, logoWidth, logoHeight);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...INK);
    doc.text("TG Tours and Travels", margin + logoWidth + 10, y + 13);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text("Employee Salary Payslip", margin + logoWidth + 10, y + 25);
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(...INK);
    doc.text("TG Tours and Travels", margin, y + 16);
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...INK);
  doc.text("PAYSLIP", pageWidth - margin, y + 14, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  doc.text(payslip.payslipNo, pageWidth - margin, y + 28, { align: "right" });

  y += 44;
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 18;

  // Employee & Payslip metadata grid
  const boxWidth = pageWidth - margin * 2;
  const metaRows: [string, string, string, string][] = [
    ["Employee Name", payslip.employeeName, "Salary Month", formatMonthLabel(payslip.salaryMonth)],
    ["Email", payslip.employeeEmail || "—", "Pay Date", formatDate(payslip.payDate)],
    ["Designation", payslip.designation || "—", "Department", payslip.department || "—"],
    ["Status", payslip.status.toUpperCase(), "Currency", payslip.currency],
  ];
  const metaRowH = 22;
  const colW = boxWidth / 4;
  metaRows.forEach((row, rIdx) => {
    const ry = y + rIdx * metaRowH;
    doc.setFillColor(...SURFACE);
    doc.rect(margin, ry, colW * 0.9, metaRowH, "F");
    doc.rect(margin + colW * 2, ry, colW * 0.9, metaRowH, "F");
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.5);
    doc.rect(margin, ry, boxWidth, metaRowH, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(row[0], margin + 8, ry + 14);
    doc.text(row[2], margin + colW * 2 + 8, ry + 14);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(row[1], margin + colW * 0.9 + 8, ry + 14);
    doc.text(row[3], margin + colW * 2.9 + 8, ry + 14);
  });

  y += metaRows.length * metaRowH + 20;

  y = drawTableSection(
    doc,
    y,
    margin,
    pageWidth,
    "Earnings",
    [
      ...payslip.earnings.map((item) => ({
        label: item.label,
        amount: formatReportAmount(item.amount, payslip.currency),
      })),
      {
        label: "Total Earnings",
        amount: formatReportAmount(payslip.totalEarnings, payslip.currency),
        bold: true,
      },
    ],
    INK,
  ) + 16;

  y = drawTableSection(
    doc,
    y,
    margin,
    pageWidth,
    "Deductions",
    [
      ...(payslip.deductions.length > 0
        ? payslip.deductions.map((item) => ({
          label: item.label,
          amount: formatReportAmount(item.amount, payslip.currency),
        }))
        : [{ label: "No deductions", amount: formatReportAmount(0, payslip.currency) }]),
      {
        label: "Total Deductions",
        amount: formatReportAmount(payslip.totalDeductions, payslip.currency),
        bold: true,
      },
    ],
    [71, 85, 105],
  ) + 20;

  // Net Salary Summary Box
  doc.setFillColor(...SURFACE);
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(1);
  doc.roundedRect(margin, y, boxWidth, 48, 6, 6, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...INK);
  doc.text("NET SALARY PAYABLE", margin + 16, y + 29);
  doc.setFontSize(14);
  doc.text(
    formatReportAmount(payslip.netSalary, payslip.currency),
    pageWidth - margin - 16,
    y + 29,
    { align: "right" },
  );

  y += 68;
  if (payslip.notes) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text("Notes:", margin, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...MUTED);
    const lines = doc.splitTextToSize(payslip.notes, boxWidth);
    doc.text(lines, margin, y + 13);
  }

  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(
    "This is a computer-generated payslip from TG Tours and Travels.",
    margin,
    pageHeight - 28,
  );

  doc.save(`${payslip.payslipNo}-${payslip.salaryMonth}.pdf`);
}
