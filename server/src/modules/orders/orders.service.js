import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { nextSequence } from "../../lib/sequence.js";
import { AppError } from "../../utils/AppError.js";
import { businessToday } from "../../utils/dates.js";
import { MEAL_LABEL } from "../../utils/validators.js";
import { day, moveToBin, rupees } from "../recycle-bin/bin.js";
import { diffSnapshots, orderSnapshot, recordChange } from "./orderHistory.js";

const { Decimal } = Prisma;

// Which status changes are allowed. Billed orders cannot change at all (checked separately).
const TRANSITIONS = {
  PENDING: ["CONFIRMED", "DELIVERED", "CANCELLED"],
  CONFIRMED: ["PENDING", "DELIVERED", "CANCELLED"],
  DELIVERED: ["CONFIRMED"], // undo a delivery marked by mistake
  CANCELLED: ["PENDING"], // restore a cancelled order
};
// The delivery status that goes with each order status
const DELIVERY_FOR = { PENDING: "PENDING", CONFIRMED: "PENDING", DELIVERED: "DELIVERED", CANCELLED: "CANCELLED" };

const STATUS_ACTION = { CONFIRMED: "CONFIRMED", DELIVERED: "DELIVERED", CANCELLED: "CANCELLED", PENDING: "REOPENED" };

export const orderInclude = {
  company: { select: { id: true, name: true, isActive: true } },
  items: { orderBy: { id: "asc" } },
  invoice: { select: { id: true, invoiceNumber: true } },
  changes: { orderBy: { id: "asc" } },
};

/**
 * Builds order lines with prices snapshotted from the menu.
 * Items already on the order keep their saved price (existing), so editing an order never
 * re-prices it, unless it moves to another company. New items take the company's own rate,
 * or the menu price if it has none, and must be active.
 */
async function buildLines(tx, companyId, items, existing = null) {
  const ids = items.map((i) => i.foodItemId);
  const foods = await tx.foodItem.findMany({ where: { id: { in: ids } } });
  const byId = new Map(foods.map((f) => [f.id, f]));
  const rates = new Map(
    (await tx.companyRate.findMany({ where: { companyId, foodItemId: { in: ids } } })).map((r) => [r.foodItemId, r.price]),
  );
  const existingItems = new Map((existing?.items ?? []).map((i) => [i.foodItemId, i]));
  const keepPrices = existing?.companyId === companyId;

  let total = new Decimal(0);
  const lines = items.map(({ foodItemId, quantity }) => {
    const food = byId.get(foodItemId);
    if (!food) throw new AppError(400, `Menu item #${foodItemId} does not exist`);

    const saved = existingItems.get(foodItemId);
    if (!saved && !food.isActive) throw new AppError(400, `"${food.name}" is inactive and cannot be ordered`);

    const unitPrice = saved && keepPrices ? saved.unitPrice : (rates.get(foodItemId) ?? food.price);
    const unitCost = saved ? saved.unitCost : food.costPrice;
    const itemName = saved ? saved.itemName : food.name;
    const lineTotal = new Decimal(unitPrice).mul(quantity);
    total = total.add(lineTotal);
    return { foodItemId, itemName, unitPrice, unitCost, quantity, lineTotal };
  });

  return { lines, total };
}

export async function createOrder(data, changedBy) {
  return prisma.$transaction((tx) => createOrderIn(tx, data, changedBy));
}

/**
 * Creates an order inside an existing transaction. Used by the order form and by recurring
 * schedules, which also pass scheduleId and scheduleDate.
 */
export async function createOrderIn(tx, { companyId, items, orderDate, ...rest }, changedBy) {
  const company = await tx.company.findUnique({ where: { id: companyId } });
  if (!company) throw new AppError(400, "Company does not exist");
  if (!company.isActive) throw new AppError(400, `${company.name} is inactive. Activate it before adding orders.`);

  const { lines, total } = await buildLines(tx, companyId, items);
  const year = orderDate.getUTCFullYear();
  const seq = await nextSequence(tx, `ORD-${year}`);

  const order = await tx.order.create({
    data: {
      ...rest,
      orderNumber: `ORD-${year}-${String(seq).padStart(5, "0")}`,
      companyId,
      orderDate,
      totalAmount: total,
      items: { create: lines },
    },
    include: orderInclude,
  });
  await recordChange(tx, order, { action: "CREATED", changedBy });
  return tx.order.findUnique({ where: { id: order.id }, include: orderInclude });
}

// Throws if the order is billed or cancelled. Returns the current order.
async function loadEditable(tx, id) {
  const order = await tx.order.findUnique({ where: { id }, include: orderInclude });
  if (!order) throw new AppError(404, "Order not found");
  if (order.invoiceId) throw new AppError(409, "This order is already billed and locked");
  if (order.status === "CANCELLED") throw new AppError(409, "Restore the cancelled order before editing it");
  return order;
}

// Pending orders can be changed freely. Once confirmed (or delivered), a change needs a reason.
// Every change is kept in the order's history either way.
export async function updateOrder(id, data, changedBy) {
  return prisma.$transaction((tx) => updateOrderIn(tx, id, data, changedBy));
}

// The same inside an existing transaction. Also used by the daily sheet.
export async function updateOrderIn(tx, id, { companyId, orderDate, mealSession, requestedDeliveryTime, notes, items, reason }, changedBy) {
  const order = await loadEditable(tx, id);
  if (order.status !== "PENDING" && !reason) {
    throw new AppError(400, "This order is already confirmed. Enter a reason for the change.", [
      { field: "reason", message: "Enter a reason for the change" },
    ]);
  }

  if (companyId !== order.companyId) {
    const company = await tx.company.findUnique({ where: { id: companyId } });
    if (!company) throw new AppError(400, "Company does not exist");
    if (!company.isActive) throw new AppError(400, `${company.name} is inactive`);
  }

  const { lines, total } = await buildLines(tx, companyId, items, order);

  // Guard against the order being billed between the check above and this write
  const { count } = await tx.order.updateMany({
    where: { id, invoiceId: null, updatedAt: order.updatedAt },
    data: { companyId, orderDate, mealSession, requestedDeliveryTime, notes, totalAmount: total },
  });
  if (count === 0) throw new AppError(409, "This order changed while you were editing. Reload and try again.");

  await tx.orderItem.deleteMany({ where: { orderId: id } });
  await tx.orderItem.createMany({ data: lines.map((l) => ({ ...l, orderId: id })) });

  const updated = await tx.order.findUnique({ where: { id }, include: orderInclude });
  const changes = diffSnapshots(orderSnapshot(order), orderSnapshot(updated));
  if (changes.length === 0) return updated;
  await recordChange(tx, updated, { action: "EDITED", changes, reason, changedBy });

  return tx.order.findUnique({ where: { id }, include: orderInclude });
}

export async function changeStatus(id, status, { reason = null, changedBy }) {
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
      data: { status, deliveryStatus: DELIVERY_FOR[status], deliveredAt: status === "DELIVERED" ? new Date() : null },
    });
    if (count === 0) throw new AppError(409, "This order changed meanwhile. Reload and try again.");

    const updated = await tx.order.findUnique({ where: { id }, include: orderInclude });
    await recordChange(tx, updated, {
      action: STATUS_ACTION[status],
      changes: [{ field: "status", from: order.status, to: status }],
      reason,
      changedBy,
    });
    return tx.order.findUnique({ where: { id }, include: orderInclude });
  });
}

/**
 * Marks an open order as not delivered (it reached nobody, so it is never billed), or undoes that.
 * "Delivered" itself is set with changeStatus.
 */
export async function setUndelivered(id, undelivered, { reason = null, changedBy }) {
  const [from, to] = undelivered ? ["PENDING", "UNDELIVERED"] : ["UNDELIVERED", "PENDING"];
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id, invoiceId: null, status: { in: ["PENDING", "CONFIRMED"] }, deliveryStatus: from },
      data: { deliveryStatus: to },
    });
    if (count === 0) {
      const exists = await tx.order.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new AppError(404, "Order not found");
      throw new AppError(409, undelivered ? "Only an open order can be marked not delivered" : "This order is not marked as not delivered");
    }
    const updated = await tx.order.findUnique({ where: { id }, include: orderInclude });
    await recordChange(tx, updated, {
      action: undelivered ? "UNDELIVERED" : "REOPENED",
      changes: [{ field: "deliveryStatus", from, to }],
      reason,
      changedBy,
    });
    return tx.order.findUnique({ where: { id }, include: orderInclude });
  });
}

/**
 * Moves an order entered by mistake to the recycle bin, together with its history. Orders the canteen acted on
 * (confirmed, delivered or billed) must be undone or cancelled first.
 */
export async function deleteOrder(id, { reason, deletedBy }) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id },
      include: { items: true, changes: true, company: { select: { name: true } }, schedule: { select: { status: true } } },
    });
    if (!order) throw new AppError(404, "Order not found");
    if (order.invoiceId) throw new AppError(409, "This order is on an invoice. Delete the invoice first.");
    if (order.status === "DELIVERED") throw new AppError(409, "This order was delivered. Undo the delivery and cancel it first.");
    if (order.status === "CONFIRMED") throw new AppError(409, "This order is confirmed. Cancel it first.");
    // The schedule would create the order again, because nothing is left to show it already did
    if (order.schedule && order.schedule.status !== "CANCELLED" && order.scheduleDate >= businessToday()) {
      throw new AppError(409, "This order comes from a regular order, which would create it again. Cancel the order instead.");
    }
    const { company, schedule: _schedule, ...data } = order;
    await moveToBin(tx, {
      type: "ORDER",
      data,
      label: order.orderNumber,
      summary: `${company.name}, ${day(order.orderDate)}, ${MEAL_LABEL[order.mealSession]}, ${rupees(order.totalAmount)}`,
      reason,
      deletedBy,
    });
    const { count } = await tx.order.deleteMany({ where: { id, invoiceId: null, updatedAt: order.updatedAt } });
    if (count === 0) throw new AppError(409, "This order changed meanwhile. Reload and try again.");
  });
}
