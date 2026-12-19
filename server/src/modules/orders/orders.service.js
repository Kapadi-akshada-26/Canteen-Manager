import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { nextSequence } from "../../lib/sequence.js";
import { AppError } from "../../utils/AppError.js";

const { Decimal } = Prisma;

// Which status changes are allowed. Billed orders cannot change at all (checked separately).
const TRANSITIONS = {
  PENDING: ["CONFIRMED", "DELIVERED", "CANCELLED"],
  CONFIRMED: ["PENDING", "DELIVERED", "CANCELLED"],
  DELIVERED: ["CONFIRMED"], // undo a delivery marked by mistake
  CANCELLED: ["PENDING"], // restore a cancelled order
};

export const orderInclude = {
  company: { select: { id: true, name: true, isActive: true } },
  items: { orderBy: { id: "asc" } },
  invoice: { select: { id: true, invoiceNumber: true } },
};

/**
 * Builds order lines with prices snapshotted from the menu.
 * Items already on the order keep their saved price (existingPrices), so editing an
 * order never re-prices it. New items take the current menu price and must be active.
 */
async function buildLines(tx, items, existingPrices = new Map()) {
  const foods = await tx.foodItem.findMany({ where: { id: { in: items.map((i) => i.foodItemId) } } });
  const byId = new Map(foods.map((f) => [f.id, f]));

  let total = new Decimal(0);
  const lines = items.map(({ foodItemId, quantity }) => {
    const food = byId.get(foodItemId);
    if (!food) throw new AppError(400, `Menu item #${foodItemId} does not exist`);

    const saved = existingPrices.get(foodItemId);
    if (!saved && !food.isActive) throw new AppError(400, `"${food.name}" is inactive and cannot be ordered`);

    const unitPrice = saved ? saved.unitPrice : food.price;
    const itemName = saved ? saved.itemName : food.name;
    const lineTotal = new Decimal(unitPrice).mul(quantity);
    total = total.add(lineTotal);
    return { foodItemId, itemName, unitPrice, quantity, lineTotal };
  });

  return { lines, total };
}

export async function createOrder({ companyId, orderDate, notes, items }) {
  return prisma.$transaction(async (tx) => {
    const company = await tx.company.findUnique({ where: { id: companyId } });
    if (!company) throw new AppError(400, "Company does not exist");
    if (!company.isActive) throw new AppError(400, `${company.name} is inactive. Activate it before adding orders.`);

    const { lines, total } = await buildLines(tx, items);
    const year = orderDate.getUTCFullYear();
    const seq = await nextSequence(tx, `ORD-${year}`);

    return tx.order.create({
      data: {
        orderNumber: `ORD-${year}-${String(seq).padStart(5, "0")}`,
        companyId,
        orderDate,
        notes,
        totalAmount: total,
        items: { create: lines },
      },
      include: orderInclude,
    });
  });
}

// Throws if the order is billed or cancelled. Returns the current order.
async function loadEditable(tx, id) {
  const order = await tx.order.findUnique({ where: { id }, include: { items: true } });
  if (!order) throw new AppError(404, "Order not found");
  if (order.invoiceId) throw new AppError(409, "This order is already billed and locked");
  if (order.status === "CANCELLED") throw new AppError(409, "Restore the cancelled order before editing it");
  return order;
}

export async function updateOrder(id, { companyId, orderDate, notes, items }) {
  return prisma.$transaction(async (tx) => {
    const order = await loadEditable(tx, id);

    if (companyId !== order.companyId) {
      const company = await tx.company.findUnique({ where: { id: companyId } });
      if (!company) throw new AppError(400, "Company does not exist");
      if (!company.isActive) throw new AppError(400, `${company.name} is inactive`);
    }

    const existingPrices = new Map(order.items.map((i) => [i.foodItemId, i]));
    const { lines, total } = await buildLines(tx, items, existingPrices);

    // Guard against the order being billed between the check above and this write
    const { count } = await tx.order.updateMany({
      where: { id, invoiceId: null, updatedAt: order.updatedAt },
      data: { companyId, orderDate, notes, totalAmount: total },
    });
    if (count === 0) throw new AppError(409, "This order changed while you were editing. Reload and try again.");

    await tx.orderItem.deleteMany({ where: { orderId: id } });
    await tx.orderItem.createMany({ data: lines.map((l) => ({ ...l, orderId: id })) });

    return tx.order.findUnique({ where: { id }, include: orderInclude });
  });
}

export async function changeStatus(id, status) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id } });
    if (!order) throw new AppError(404, "Order not found");
    if (order.invoiceId) throw new AppError(409, "This order is already billed and its status can no longer change");
    if (order.status === status) return tx.order.findUnique({ where: { id }, include: orderInclude });
    if (!TRANSITIONS[order.status].includes(status)) {
      throw new AppError(409, `Cannot change an order from ${order.status} to ${status}`);
    }

    const { count } = await tx.order.updateMany({
      where: { id, invoiceId: null, status: order.status },
      data: { status, deliveredAt: status === "DELIVERED" ? new Date() : null },
    });
    if (count === 0) throw new AppError(409, "This order changed meanwhile. Reload and try again.");

    return tx.order.findUnique({ where: { id }, include: orderInclude });
  });
}
