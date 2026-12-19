import { z } from "zod";
import { dateOnly, money, optionalText } from "../../utils/validators.js";

export const PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "OTHER"];

export const paymentBody = z.object({
  companyId: z.coerce.number().int().positive({ error: "Choose a company" }),
  // null = payment against the company's opening balance
  invoiceId: z.coerce.number().int().positive().nullable().optional().default(null),
  amount: money.refine((n) => n > 0, "Amount must be more than 0"),
  paymentDate: dateOnly,
  method: z.enum(PAYMENT_METHODS, { error: "Choose a payment method" }),
  reference: optionalText(100),
  notes: optionalText(1000),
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
