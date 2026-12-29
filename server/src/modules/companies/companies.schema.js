import { z } from "zod";
import { activeFilter, money, optionalText } from "../../utils/validators.js";

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const companyBody = z.object({
  name: z.string().trim().min(2, "Company name is required").max(191),
  contactPerson: z.string().trim().min(2, "Contact person is required").max(100),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s()]{7,20}$/, "Enter a valid phone number"),
  email: optionalText(191).refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email"),
  address: optionalText(1000),
  billingAddress: optionalText(1000),
  gstNumber: optionalText(15)
    .transform((v) => (v ? v.toUpperCase() : null))
    .refine((v) => v === null || GSTIN.test(v), "GST number must be a valid 15-character GSTIN"),
  billingCycle: z.enum(["DAILY", "WEEKLY", "MONTHLY"]).default("MONTHLY"),
  openingBalance: money.default(0),
  discountRate: money.refine((n) => n >= 0 && n <= 100, "Enter a discount from 0 to 100%").default(0),
});

export const companyStatusBody = z.object({ isActive: z.boolean() });

export const companyListQuery = z.object({
  search: z.string().trim().max(100).optional(),
  status: activeFilter,
});
