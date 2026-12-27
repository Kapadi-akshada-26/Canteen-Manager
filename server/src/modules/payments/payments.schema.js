import { z } from "zod";
import { dateOnly, money, optionalText } from "../../utils/validators.js";

export const PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "OTHER"];

const amount = money.refine((n) => n > 0, "Amount must be more than 0");
// null = the company's opening balance
const invoiceId = z.coerce.number().int().positive().nullable();

export const paymentBody = z
  .object({
  companyId: z.coerce.number().int().positive({ error: "Choose a company" }),
  // What the payment is for: one invoice (or null)...
  invoiceId: invoiceId.optional().default(null),
  // ...or a split over several invoices
  allocations: z.array(z.object({ invoiceId, amount })).min(1).max(50).optional(),
  amount,
  paymentDate: dateOnly,
  method: z.enum(PAYMENT_METHODS, { error: "Choose a payment method" }),
  reference: optionalText(100),
  notes: optionalText(1000),
  })
  .transform(({ invoiceId: single, allocations, ...v }) => ({
    ...v,
    allocations: allocations ?? [{ invoiceId: single, amount: v.amount }],
  }))
  .refine((v) => new Set(v.allocations.map((a) => a.invoiceId)).size === v.allocations.length, {
    message: "Each invoice can appear only once",
    path: ["allocations"],
  })
  .refine((v) => v.allocations.reduce((s, a) => s + Math.round(a.amount * 100), 0) === Math.round(v.amount * 100), {
    message: "The split must add up to the payment amount",
    path: ["allocations"],
  });

export const paymentListQuery = z.object({
  companyId: z.coerce.number().int().positive().optional(),
  invoiceId: z.coerce.number().int().positive().optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
