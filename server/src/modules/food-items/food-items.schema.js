import { z } from "zod";
import { activeFilter, money } from "../../utils/validators.js";
import { menuImage } from "./menuImages.js";

export const CATEGORIES = ["BREAKFAST", "TEA", "LUNCH", "EVENING_SNACKS", "OTHERS"];

export const foodItemBody = z.object({
  name: z.string().trim().min(2, "Item name is required").max(100),
  category: z.enum(CATEGORIES, { error: "Choose a category" }),
  price: money.refine((n) => n > 0, "Price must be more than 0"),
  // null = not known. Left out = unchanged.
  costPrice: z.union([z.null(), money.refine((n) => n >= 0, "Cost cannot be negative")]).optional(),
  image: menuImage,
});

export const foodItemStatusBody = z.object({ isActive: z.boolean() });

export const foodItemListQuery = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  status: activeFilter,
});
