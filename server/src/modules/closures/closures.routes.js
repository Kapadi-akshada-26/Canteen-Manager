import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../utils/AppError.js";
import { dateOnly, idParam } from "../../utils/validators.js";

const closureBody = z.object({
  date: dateOnly,
  name: z.string().trim().min(2, "Enter a name, such as Republic Day").max(100),
  type: z.enum(["NATIONAL_HOLIDAY", "CLOSURE"]).default("CLOSURE"),
});

const router = Router();

router.get("/", validate({ query: z.object({ from: dateOnly.optional() }) }), async (req, res) => {
  const { from } = req.valid.query;
  res.json({ closures: await prisma.closureDate.findMany({ where: from ? { date: { gte: from } } : {}, orderBy: { date: "asc" } }) });
});

// Orders that already exist for the date are not touched, so the owner is told how many there are
router.post("/", validate({ body: closureBody }), async (req, res) => {
  const { date } = req.valid.body;
  if (await prisma.closureDate.findUnique({ where: { date } })) throw new AppError(409, "This date is already on the list");
  const [closure, openOrders] = await Promise.all([
    prisma.closureDate.create({ data: req.valid.body }),
    prisma.order.count({ where: { orderDate: date, status: { in: ["PENDING", "CONFIRMED"] } } }),
  ]);
  res.status(201).json({ closure, openOrders });
});

router.delete("/:id", validate({ params: idParam }), async (req, res) => {
  await prisma.closureDate.delete({ where: { id: req.valid.params.id } });
  res.json({ message: "Date removed" });
});

export default router;
