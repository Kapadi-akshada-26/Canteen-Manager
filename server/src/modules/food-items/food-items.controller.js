import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import { adminName } from "../orders/orderHistory.js";
import { moveToBin, rupees } from "../recycle-bin/bin.js";
import { activeWhere } from "../../utils/validators.js";

export async function listFoodItems(req, res) {
  const { search, category, status } = req.valid.query;
  const items = await prisma.foodItem.findMany({
    where: {
      ...activeWhere(status),
      ...(category && { category }),
      ...(search && { name: { contains: search } }),
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
  res.json({ items });
}

export async function createFoodItem(req, res) {
  const item = await prisma.foodItem.create({ data: req.valid.body });
  res.status(201).json({ item });
}

// Changing the price affects new orders only: existing orders keep their saved unit price
export async function updateFoodItem(req, res) {
  const item = await prisma.foodItem.update({ where: { id: req.valid.params.id }, data: req.valid.body });
  res.json({ item });
}

export async function setFoodItemStatus(req, res) {
  const item = await prisma.foodItem.update({
    where: { id: req.valid.params.id },
    data: { isActive: req.valid.body.isActive },
  });
  res.json({ item });
}

// Only an item that was never used can be deleted. Others are deactivated, so old orders and bills stay complete.
export async function deleteFoodItem(req, res) {
  const { id } = req.valid.params;
  const deletedBy = await adminName(req);
  await prisma.$transaction(async (tx) => {
    const item = await tx.foodItem.findUnique({
      where: { id },
      include: { _count: { select: { orderItems: true, invoiceItems: true, scheduleItems: true } } },
    });
    if (!item) throw new AppError(404, "Menu item not found");
    const { _count, ...data } = item;
    const { orderItems, invoiceItems, scheduleItems } = _count;
    if (orderItems + invoiceItems + scheduleItems > 0) {
      throw new AppError(409, `${item.name} is used in orders, invoices or regular orders. Deactivate it instead.`);
    }
    await moveToBin(tx, {
      type: "FOOD_ITEM",
      data,
      label: item.name,
      summary: `Menu item, ${rupees(item.price)}`,
      reason: req.valid.body.reason,
      deletedBy,
    });
    await tx.foodItem.delete({ where: { id } });
  });
  res.json({ message: "Menu item deleted" });
}
