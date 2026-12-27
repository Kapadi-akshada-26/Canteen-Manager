import { z } from "zod";
import { clockTime, dateOnly, itemLines, MEAL_SESSIONS, optionalText } from "../../utils/validators.js";

export const ORDER_STATUSES = ["PENDING", "CONFIRMED", "DELIVERED", "CANCELLED"];

export const DELIVERY_STATUSES = ["PENDING", "DELIVERED", "UNDELIVERED", "CANCELLED"];

const orderFields = {
  companyId: z.coerce.number().int().positive({ error: "Choose a company" }),
  orderDate: dateOnly,
  mealSession: z.enum(MEAL_SESSIONS, { error: "Choose a meal" }),
  requestedDeliveryTime: clockTime,
  notes: optionalText(1000),
  items: itemLines,
};

export const orderBody = z.object({
  ...orderFields,
  // When the company gave the order (ISO date and time with a time zone). Left out = now.
  placedAt: z.iso
    .datetime({ offset: true, error: "Enter a valid date and time" })
    .transform((s) => new Date(s))
    .refine((d) => d.getTime() <= Date.now() + 5 * 60 * 1000, "The order can't be received in the future")
    .optional(),
});

// placedAt can't be changed later: it is part of the record
export const orderUpdateBody = z.object({ ...orderFields, reason: optionalText(500) });

export const orderStatusBody = z.object({ status: z.enum(ORDER_STATUSES), reason: optionalText(500) });

export const orderDeliveryBody = z.object({ deliveryStatus: z.enum(["PENDING", "UNDELIVERED"]), reason: optionalText(500) });

export const orderListQuery = z.object({
  companyId: z.coerce.number().int().positive().optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  deliveryStatus: z.enum(DELIVERY_STATUSES).optional(),
  mealSession: z.enum(MEAL_SESSIONS).optional(),
  // One of: a single day, the Monday-Sunday week holding a date, a month ("YYYY-MM"), or from/to
  date: dateOnly.optional(),
  week: dateOnly.optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use the format YYYY-MM").optional(),
  billed: z.enum(["yes", "no"]).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  search: z.string().trim().max(50).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
