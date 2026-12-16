"use client";

import jsPDF from "jspdf";
import { formatDate } from "@/lib/format";
import { numberToIndianRupeesWords } from "@/lib/amount-in-words";
import type { QuotationInput } from "@/lib/validators/quotation";

const NAVY: [number, number, number] = [27, 54, 93];
const INK: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [100, 116, 139];
const BORDER: [number, number, number] = [203, 213, 225];
const ROW_ALT: [number, number, number] = [241, 245, 249];

function fmtINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

async function loadLogoPngDataUrl(): Promise<{ dataUrl: string; w: number; h: number } | null> {
  if (typeof window === "undefined") return null;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Logo load failed"));
      img.src = "/tg%20logo.jpeg";
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || 100;
    canvas.height = img.naturalHeight || 100;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return {
      dataUrl: canvas.toDataURL("image/png"),
      w: canvas.width,
      h: canvas.height,
    };
  } catch {
    return null;
  }
}

export async function downloadQuotationPdf(values: QuotationInput) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 12;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = margin;
    }
  };

  const drawSectionHeader = (title: string, rightText?: string) => {
    doc.setFillColor(...NAVY);
    doc.rect(margin, y, contentWidth, 5.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text(title, margin + 2.5, y + 3.8);
    if (rightText) {
      doc.text(rightText, pageWidth - margin - 2.5, y + 3.8, { align: "right" });
    }
    y += 5.5;
  };

  const drawCell = (
    x: number,
    cellY: number,
    w: number,
    h: number,
    label: string,
    value: string,
  ) => {
    doc.setDrawColor(...BORDER);
    doc.rect(x, cellY, w, h, "S");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text(label, x + 2, cellY + 3.2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(...INK);
    const lines = doc.splitTextToSize(value || "—", w - 4) as string[];
    doc.text(lines.slice(0, 2), x + 2, cellY + 7.2);
  };

  // Header
  const logo = await loadLogoPngDataUrl();
  const logoSize = 16;
  if (logo) {
    doc.addImage(logo.dataUrl, "PNG", margin, y, logoSize, logoSize, undefined, "FAST");
  }
  const textX = margin + (logo ? logoSize + 4 : 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  doc.text((values.company.name || "TG TOURS AND TRAVELS").toUpperCase(), textX, y + 5.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...INK);
  if (values.company.phone.trim()) {
    doc.text(`Booking: ${values.company.phone.trim()}`, textX, y + 10);
  }
  const webEmail = [values.company.website.trim(), values.company.email.trim()]
    .filter(Boolean)
    .join("  |  ");
  if (webEmail) {
    doc.text(webEmail, textX, y + 14.2);
  }

  // Vehicle Reg No Box
  const regW = 44;
  const regX = pageWidth - margin - regW;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...INK);
  doc.text("VEHICLE REG. NO", regX, y + 3.2);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.35);
  doc.rect(regX, y + 4.5, regW, 9.5, "S");
  doc.setFontSize(8.5);
  doc.text(values.company.vehicleRegNo.trim() || "—", regX + regW / 2, y + 10.5, {
    align: "center",
  });

  y += 18;
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.6);
  doc.line(margin, y, pageWidth - margin, y);
  doc.setLineWidth(0.2);
  y += 3;

  // Quotation Banner
  const bannerH = 10.5;
  const col1 = 42;
  const metaW = (contentWidth - col1) / 3;
  doc.setFillColor(...NAVY);
  doc.rect(margin, y, col1, bannerH, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text("QUOTATION", margin + col1 / 2, y + 6.8, { align: "center" });

  doc.setDrawColor(...NAVY);
  doc.rect(margin, y, contentWidth, bannerH, "S");
  drawCell(margin + col1, y, metaW, bannerH, "QUOTE NO", values.quotationNo || "—");
  drawCell(
    margin + col1 + metaW,
    y,
    metaW,
    bannerH,
    "QUOTE DATE",
    values.quoteDate ? formatDate(values.quoteDate) : "—",
  );
  drawCell(
    margin + col1 + metaW * 2,
    y,
    metaW,
    bannerH,
    "VALID TILL",
    values.validUntil ? formatDate(values.validUntil) : "—",
  );
  y += bannerH + 3;

  // QUOTATION TO
  drawSectionHeader("QUOTATION TO");
  const cLeftW = contentWidth * 0.64;
  const cRightW = contentWidth - cLeftW;
  drawCell(margin, y, cLeftW, 10.5, "CUSTOMER NAME", values.customer.name);
  drawCell(margin + cLeftW, y, cRightW, 10.5, "CUSTOMER MOBILE NO", values.customer.phone);
  y += 10.5;
  drawCell(margin, y, cLeftW, 11.5, "CUSTOMER ADDRESS", values.customer.address);
  drawCell(margin + cLeftW, y, cRightW, 11.5, "PURPOSE / OCCASION", values.customer.purpose);
  y += 11.5 + 3;

  // TRIP DETAILS
  drawSectionHeader("TRIP DETAILS");
  const tW = contentWidth / 3;
  const tH = 10;
  drawCell(margin, y, tW, tH, "TRIP START LOCATION (From)", values.trip.startLocation);
  drawCell(margin + tW, y, tW, tH, "TRIP END LOCATION (To)", values.trip.endLocation);
  drawCell(margin + tW * 2, y, tW, tH, "VIA / PLACES TO VISIT", values.trip.viaPlaces);
  y += tH;
  drawCell(margin, y, tW, tH, "START DATE & TIME", values.trip.startDateTime);
  drawCell(margin + tW, y, tW, tH, "RETURN DATE & TIME", values.trip.returnDateTime);
  drawCell(margin + tW * 2, y, tW, tH, "NO. OF DAYS", values.trip.noOfDays);
  y += tH;
  drawCell(margin, y, tW, tH, "NO. OF PASSENGERS", values.trip.noOfPassengers);
  drawCell(margin + tW, y, tW, tH, "APPROX. TOTAL KMS", values.trip.approxTotalKms);
  drawCell(margin + tW * 2, y, tW, tH, "VEHICLE TYPE", values.trip.vehicleType);
  y += tH + 3;

  // QUOTATION CHARGES
  ensureSpace(20);
  drawSectionHeader("QUOTATION CHARGES", "INR");
  const wNo = 9;
  const wDesc = 50;
  const wAmt = 32;
  const wCalc = contentWidth - wNo - wDesc - wAmt;
  const rowH = 6.5;

  const drawChargeHeader = () => {
    doc.setFillColor(...ROW_ALT);
    doc.rect(margin, y, contentWidth, rowH, "F");
    doc.setDrawColor(...NAVY);
    doc.rect(margin, y, contentWidth, rowH, "S");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...INK);
    doc.text("#", margin + wNo / 2, y + 4.5, { align: "center" });
    doc.text("DESCRIPTION", margin + wNo + 2, y + 4.5);
    doc.text("CALCULATION / DETAILS", margin + wNo + wDesc + 2, y + 4.5);
    doc.text("AMOUNT (INR)", pageWidth - margin - 2, y + 4.5, { align: "right" });
    y += rowH;
  };
  drawChargeHeader();

  values.charges.forEach((row, idx) => {
    if (y + rowH > bottomLimit) {
      doc.addPage();
      y = margin;
      drawChargeHeader();
    }
    doc.setDrawColor(...BORDER);
    doc.rect(margin, y, wNo, rowH, "S");
    doc.rect(margin + wNo, y, wDesc, rowH, "S");
    doc.rect(margin + wNo + wDesc, y, wCalc, rowH, "S");
    doc.rect(margin + wNo + wDesc + wCalc, y, wAmt, rowH, "S");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(String(idx + 1), margin + wNo / 2, y + 4.5, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setTextColor(...INK);
    doc.text(row.description.slice(0, 32), margin + wNo + 2, y + 4.5);

    doc.setFont("helvetica", "normal");
    doc.text((row.calculation || "—").slice(0, 58), margin + wNo + wDesc + 2, y + 4.5);

    const amtText = Number(row.amount) > 0 ? fmtINR(Number(row.amount)) : "—";
    doc.text(amtText, pageWidth - margin - 2, y + 4.5, { align: "right" });
    y += rowH;
  });

  const totalAmount = values.charges.reduce(
    (sum, r) => sum + (Number.isFinite(Number(r.amount)) ? Number(r.amount) : 0),
    0,
  );
  const advanceAmount = Math.max(0, Number(values.advanceAmount) || 0);
  const balancePayable = Math.max(0, totalAmount - advanceAmount);
  const amountInWords = values.amountInWords.trim()
    ? values.amountInWords.trim()
    : numberToIndianRupeesWords(totalAmount);

  const drawSummaryRow = (label: string, val: string, highlight = false) => {
    ensureSpace(rowH);
    if (highlight) {
      doc.setFillColor(...ROW_ALT);
      doc.rect(margin, y, contentWidth, rowH, "F");
    }
    doc.setDrawColor(...BORDER);
    doc.rect(margin, y, wNo, rowH, "S");
    doc.rect(margin + wNo, y, wDesc + wCalc, rowH, "S");
    doc.rect(margin + wNo + wDesc + wCalc, y, wAmt, rowH, "S");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...(highlight ? NAVY : INK));
    doc.text(label, margin + wNo + 2, y + 4.5);
    doc.text(val, pageWidth - margin - 2, y + 4.5, { align: "right" });
    y += rowH;
  };

  drawSummaryRow("TOTAL QUOTED AMOUNT", `Rs. ${fmtINR(totalAmount)}`, true);
  drawSummaryRow(
    "Advance to Confirm Booking",
    advanceAmount > 0 ? `Rs. ${fmtINR(advanceAmount)}` : "—",
  );
  drawSummaryRow("Balance Payable", `Rs. ${fmtINR(balancePayable)}`);

  ensureSpace(10);
  doc.setDrawColor(...NAVY);
  doc.rect(margin, y, contentWidth, 6.5, "S");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...INK);
  doc.text(`AMOUNT IN WORDS: ${amountInWords}`, margin + 2, y + 4.4);
  y += 6.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.8);
  doc.setTextColor(...MUTED);
  doc.text(
    'Calculation column: e.g. "420 KM x Rs.32" · "2 days x Rs.500" · "Included" / "Extra as actuals"',
    margin,
    y + 3.5,
  );
  y += 6;

  // TERMS & CONDITIONS + PAYMENT DETAILS
  const terms = values.terms.filter((t) => t.trim());
  const leftBoxW = contentWidth * 0.58;
  const gap = 3;
  const rightBoxW = contentWidth - leftBoxW - gap;
  const rightX = margin + leftBoxW + gap;

  const termLines: string[] = [];
  terms.forEach((term, i) => {
    const wrapped = doc.splitTextToSize(`${i + 1}. ${term}`, leftBoxW - 5) as string[];
    termLines.push(...wrapped);
  });
  const boxBodyH = Math.max(24, termLines.length * 3.8 + 5);
  ensureSpace(boxBodyH + 8);

  // Left box header
  doc.setFillColor(...NAVY);
  doc.rect(margin, y, leftBoxW, 5.5, "F");
  doc.rect(rightX, y, rightBoxW, 5.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text("TERMS & CONDITIONS", margin + 2.5, y + 3.8);
  doc.text("PAYMENT DETAILS", rightX + 2.5, y + 3.8);
  y += 5.5;

  doc.setDrawColor(...NAVY);
  doc.rect(margin, y, leftBoxW, boxBodyH, "S");
  doc.rect(rightX, y, rightBoxW, boxBodyH, "S");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  doc.setTextColor(...INK);
  doc.text(termLines, margin + 2.5, y + 4.2);

  const payRows: [string, string][] = [
    ["Bank", values.payment.bankName || "Not configured"],
    ["A/c No", values.payment.accountNo || "Not configured"],
    ["IFSC", values.payment.ifsc || "Not configured"],
    ["UPI ID", values.payment.upiId || "Not configured"],
  ];
  payRows.forEach(([k, v], i) => {
    const py = y + 5 + i * 5;
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...INK);
    doc.text(k, rightX + 2.5, py);
    doc.setFont("helvetica", "normal");
    doc.text(v.slice(0, 30), rightX + 16, py);
  });

  y += boxBodyH + 14;
  ensureSpace(22);

  // Signature area
  doc.setDrawColor(...MUTED);
  doc.line(margin + 12, y, margin + 78, y);
  doc.line(pageWidth - margin - 78, y, pageWidth - margin - 12, y);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...INK);
  doc.text("Customer Acceptance (Sign & Date)", margin + 45, y + 4.5, { align: "center" });
  doc.text(
    `For ${values.company.name || "TG Tours and Travels"} — Authorised Signatory`,
    pageWidth - margin - 45,
    y + 4.5,
    { align: "center" },
  );

  y += 10;
  doc.setDrawColor(...BORDER);
  doc.line(margin, y, pageWidth - margin, y);
  if (values.company.busFeatures.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(values.company.busFeatures.trim(), pageWidth / 2, y + 4, { align: "center" });
    y += 4;
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text(
    values.footerMessage || "Thank you for choosing TG Tours and Travels! Safe Travels.",
    pageWidth / 2,
    y + 4.5,
    { align: "center" },
  );

  const safeNo = (values.quotationNo || "quotation").replace(/[/\\?%*:|"<>]/g, "-");
  doc.save(`${safeNo}.pdf`);
}
