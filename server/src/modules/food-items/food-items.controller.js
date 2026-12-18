import { prisma } from "../../lib/prisma.js";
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
