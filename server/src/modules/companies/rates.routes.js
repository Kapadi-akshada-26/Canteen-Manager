import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../utils/AppError.js";
import { idParam, money } from "../../utils/validators.js";

const router = Router();

const ratesBody = z.object({
  rates: z
    .array(
      z.object({
        foodItemId: z.coerce.number().int().positive(),
        // null = no own rate, use the menu price
        price: z.union([z.null(), money.refine((n) => n >= 0, "Rate cannot be negative").refine((n) => n < 1e8, "Rate is too large")]),
      }),
    )
    .max(500),
});

// Every menu item with this company's own rate, or null where it pays the menu price
async function ratesOf(companyId) {
  const [items, rates] = await Promise.all([
    prisma.foodItem.findMany({
      orderBy: [{ category: "asc" }, { name: "asc" }],
      select: { id: true, name: true, category: true, price: true, isActive: true },
    }),
    prisma.companyRate.findMany({ where: { companyId } }),
  ]);
  const byItem = new Map(rates.map((r) => [r.foodItemId, r.price]));
  return items.map((i) => ({ ...i, companyPrice: byItem.get(i.id) ?? null }));
}

router.get("/:id/rates", validate({ params: idParam }), async (req, res) => {
  const { id } = req.valid.params;
  if (!(await prisma.company.findUnique({ where: { id }, select: { id: true } }))) throw new AppError(404, "Company not found");
  res.json({ items: await ratesOf(id) });
});

// Changes only the items sent. New orders use the new rate; orders already entered keep their price.
router.put("/:id/rates", validate({ params: idParam, body: ratesBody }), async (req, res) => {
  const { id: companyId } = req.valid.params;
  await prisma.$transaction(async (tx) => {
    for (const { foodItemId, price } of req.valid.body.rates) {
      const key = { companyId, foodItemId };
      if (price === null) await tx.companyRate.deleteMany({ where: key });
      else await tx.companyRate.upsert({ where: { companyId_foodItemId: key }, create: { ...key, price }, update: { price } });
    }
  });
  res.json({ items: await ratesOf(companyId) });
});

export default router;
