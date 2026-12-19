import { z } from "zod";
import { dateOnly, optionalText } from "../../utils/validators.js";

export const ORDER_STATUSES = ["PENDING", "CONFIRMED", "DELIVERED", "CANCELLED"];

const orderItem = z.object({
  foodItemId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(100000),
});

export const orderBody = z.object({
  companyId: z.coerce.number().int().positive({ error: "Choose a company" }),
  orderDate: dateOnly,
  notes: optionalText(1000),
  items: z
    .array(orderItem)
    .min(1, "Add at least one item")
    .max(100)
    .refine((items) => new Set(items.map((i) => i.foodItemId)).size === items.length, {
      message: "Each item can appear only once. Increase its quantity instead.",
    }),
});

export const orderStatusBody = z.object({ status: z.enum(ORDER_STATUSES) });

export const orderListQuery = z.object({
  companyId: z.coerce.number().int().positive().optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  billed: z.enum(["yes", "no"]).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  search: z.string().trim().max(50).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
