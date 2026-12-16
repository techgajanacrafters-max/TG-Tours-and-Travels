import { z } from "zod";

export const QUOTATION_STATUSES = [
  "draft",
  "sent",
  "accepted",
  "rejected",
  "expired",
] as const;

export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const quotationChargeSchema = z.object({
  id: z.string().min(1),
  description: z.string().trim().min(1, "Charge description is required"),
  calculation: z.string().trim().default(""),
  amount: z.coerce.number().min(0, "Amount cannot be negative").default(0),
});

export const quotationInputSchema = z.object({
  quotationNo: z.string().trim().min(1, "Quotation number is required"),
  quoteDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid quotation date is required"),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid until date is required"),
  status: z.enum(QUOTATION_STATUSES).default("draft"),
  company: z.object({
    name: z.string().trim().min(1, "Company name is required"),
    phone: z.string().trim().default(""),
    website: z.string().trim().default(""),
    email: z.string().trim().default(""),
    vehicleRegNo: z.string().trim().default(""),
    busFeatures: z.string().trim().default(""),
  }),
  customer: z.object({
    name: z.string().trim().min(1, "Customer name is required"),
    phone: z.string().trim().default(""),
    address: z.string().trim().default(""),
    purpose: z.string().trim().default(""),
  }),
  trip: z.object({
    startLocation: z.string().trim().default(""),
    endLocation: z.string().trim().default(""),
    viaPlaces: z.string().trim().default(""),
    startDateTime: z.string().trim().default(""),
    returnDateTime: z.string().trim().default(""),
    noOfDays: z.string().trim().default(""),
    noOfPassengers: z.string().trim().default(""),
    approxTotalKms: z.string().trim().default(""),
    vehicleType: z.string().trim().default(""),
  }),
  charges: z.array(quotationChargeSchema).min(1, "At least one charge row is required"),
  advanceAmount: z.coerce.number().min(0, "Advance cannot be negative").default(0),
  amountInWords: z.string().trim().default(""),
  terms: z.array(z.string().trim()).default([]),
  payment: z.object({
    bankName: z.string().trim().default(""),
    accountNo: z.string().trim().default(""),
    ifsc: z.string().trim().default(""),
    upiId: z.string().trim().default(""),
  }),
  footerMessage: z
    .string()
    .trim()
    .default("Thank you for choosing TG Tours and Travels! Safe Travels."),
});

export type QuotationInput = z.infer<typeof quotationInputSchema>;

export const DEFAULT_QUOTATION_CHARGES: QuotationInput["charges"] = [
  { id: "bus-rent", description: "Bus Rent", calculation: "", amount: 0 },
  { id: "driver-bata", description: "Driver Bata", calculation: "", amount: 0 },
  { id: "toll-parking", description: "Toll & Parking", calculation: "", amount: 0 },
  { id: "police-permit", description: "Police & Permit", calculation: "", amount: 0 },
  { id: "extra-km-hours", description: "Extra KM / Extra Hours", calculation: "", amount: 0 },
  { id: "other-charges", description: "Other Charges", calculation: "", amount: 0 },
];

export const DEFAULT_QUOTATION_TERMS: string[] = [
  "KMs are counted from our starting point and back (garage to garage).",
  'Toll, parking and permit are extra as actuals unless marked "Included".',
  "Booking is confirmed only after the advance is received.",
  "Extra KM / hours beyond the plan are charged at the rates above.",
  "Any damage to the vehicle caused by passengers will be charged.",
  "Rates may change if diesel prices change before the trip date.",
];
