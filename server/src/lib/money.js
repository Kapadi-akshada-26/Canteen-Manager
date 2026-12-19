import { Prisma } from "@prisma/client";

export const Decimal = Prisma.Decimal;

// Rounds to paise using normal commercial rounding (0.005 -> 0.01)
export function round2(value) {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function sum(values) {
  return values.reduce((acc, v) => acc.add(v ?? 0), new Decimal(0));
}

// Invoice payment status from its total and amount paid
export function invoiceStatus(total, paid) {
  const t = new Decimal(total);
  const p = new Decimal(paid);
  if (p.gte(t)) return "PAID";
  if (p.gt(0)) return "PARTIALLY_PAID";
  return "UNPAID";
}
