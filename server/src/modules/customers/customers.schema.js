import { z } from "zod";
import { businessToday } from "../../utils/dates.js";
import { activeFilter, dateOnly, money, optionalText } from "../../utils/validators.js";
import { PAYMENT_METHODS } from "../payments/payments.schema.js";

const pastDate = dateOnly.refine((d) => d <= businessToday(), "The date can't be in the future");
const quantity = z.coerce.number().int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(10000);
const amount = money.refine((n) => n > 0, "Enter an amount more than 0");

export const customerBody = z.object({
  name: z.string().trim().min(2, "Name is required").max(100),
  phone: optionalText(20).refine((v) => v === null || /^[0-9+\-\s()]{7,20}$/.test(v), "Enter a valid phone number"),
  notes: optionalText(1000),
  openingBalance: money.default(0),
});

export const customerStatusBody = z.object({ isActive: z.boolean() });

export const customerListQuery = z.object({ search: z.string().trim().max(100).optional(), status: activeFilter });

export const purchaseBody = z.object({
  purchaseDate: pastDate,
  notes: optionalText(500),
  items: z
    .array(
      z.union([
        z.object({ foodItemId: z.number().int().positive(), quantity }),
        // Something that is not on the menu
        z.object({ name: z.string().trim().min(1).max(100), price: amount.refine((n) => n < 1e8, "Amount is too large"), quantity }),
      ]),
    )
    .min(1, "Add at least one item")
    .max(50)
    .refine((items) => {
      const ids = items.map((i) => i.foodItemId).filter(Boolean);
      return new Set(ids).size === ids.length;
    }, "Each item can appear only once. Increase its quantity instead."),
});

export const customerPaymentBody = z.object({
  paymentDate: pastDate,
  amount,
  method: z.enum(PAYMENT_METHODS, { error: "Choose a payment method" }),
  notes: optionalText(500),
});
