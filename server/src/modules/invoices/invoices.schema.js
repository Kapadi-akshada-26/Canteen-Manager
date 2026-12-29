import { z } from "zod";
import { dateOnly, money, optionalText } from "../../utils/validators.js";

const gst = {
  gstEnabled: z.coerce.boolean().default(false),
  gstRate: z.coerce.number().min(0).max(28, "GST rate cannot be more than 28%").default(5),
};

// Left out = the company's usual discount
const discount = {
  discountType: z.enum(["PERCENT", "AMOUNT"]).optional(),
  discountValue: money.refine((n) => n >= 0, "Discount cannot be negative").default(0),
};
const validPercent = [(v) => v.discountType !== "PERCENT" || v.discountValue <= 100, { message: "Discount cannot be more than 100%", path: ["discountValue"] }];

export const discountBody = z
  .object({ ...discount, discountType: z.enum(["PERCENT", "AMOUNT"]), reason: optionalText(500) })
  .refine(...validPercent);

const period = z
  .object({
    companyId: z.coerce.number().int().positive({ error: "Choose a company" }),
    periodStart: dateOnly,
    periodEnd: dateOnly,
    ...gst,
    ...discount,
  })
  .refine(...validPercent)
  .refine((v) => v.periodStart <= v.periodEnd, { message: "Period start must be on or before period end", path: ["periodEnd"] })
  .refine((v) => !v.gstEnabled || v.gstRate > 0, { message: "Enter a GST rate above 0", path: ["gstRate"] });

// Query strings carry booleans as text
export const previewQuery = z
  .object({
    companyId: z.coerce.number().int().positive(),
    periodStart: dateOnly,
    periodEnd: dateOnly,
    gstEnabled: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
    gstRate: gst.gstRate,
    ...discount,
  })
  .refine(...validPercent)
  .refine((v) => v.periodStart <= v.periodEnd, { message: "Period start must be on or before period end", path: ["periodEnd"] });

export const createInvoiceBody = period.and(
  z.object({
    invoiceDate: dateOnly,
    notes: optionalText(1000),
  }),
);

export const invoiceListQuery = z.object({
  companyId: z.coerce.number().int().positive().optional(),
  status: z.enum(["UNPAID", "PARTIALLY_PAID", "PAID"]).optional(),
  open: z.enum(["yes"]).optional(), // unpaid or partially paid
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  search: z.string().trim().max(50).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});

export const pdfQuery = z.object({ size: z.enum(["a4", "80mm"]).default("a4") });
