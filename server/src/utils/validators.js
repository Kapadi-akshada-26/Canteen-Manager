import { z } from "zod";

// Reusable Zod building blocks shared by all modules

export const idParam = z.object({ id: z.coerce.number().int().positive() });

// Empty strings from forms become null, so optional fields are stored as NULL
export const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

// Money as a number with at most 2 decimals
export const money = z.coerce
  .number({ error: "Enter a valid amount" })
  .refine((n) => Number.isFinite(n), "Enter a valid amount")
  .refine((n) => /^-?\d+(\.\d{1,2})?$/.test(String(n)), "Use at most 2 decimal places")
  .refine((n) => Math.abs(n) < 1e10, "Amount is too large");

// Calendar date as "YYYY-MM-DD", turned into a Date at UTC midnight (matches MySQL DATE)
export const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .transform((s) => new Date(`${s}T00:00:00.000Z`))
  .refine((d) => !Number.isNaN(d.getTime()), "Invalid date");

// "true"/"false"/"all" status filter in query strings
export const activeFilter = z.enum(["active", "inactive", "all"]).default("all");

export function activeWhere(status) {
  if (status === "active") return { isActive: true };
  if (status === "inactive") return { isActive: false };
  return {};
}
