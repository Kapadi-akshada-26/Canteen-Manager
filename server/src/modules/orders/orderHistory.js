import { prisma } from "../../lib/prisma.js";
import { toISODate } from "../../utils/dates.js";

// The state of an order as plain JSON, stored with every change
export function orderSnapshot(order) {
  return {
    companyId: order.companyId,
    company: order.company?.name,
    orderDate: toISODate(order.orderDate),
    mealSession: order.mealSession,
    requestedDeliveryTime: order.requestedDeliveryTime,
    status: order.status,
    deliveryStatus: order.deliveryStatus,
    notes: order.notes,
    totalAmount: order.totalAmount.toFixed(2),
    items: order.items.map((i) => ({
      foodItemId: i.foodItemId,
      itemName: i.itemName,
      quantity: i.quantity,
      unitPrice: i.unitPrice.toFixed(2),
      lineTotal: i.lineTotal.toFixed(2),
    })),
  };
}

const HEADER_FIELDS = ["company", "orderDate", "mealSession", "requestedDeliveryTime", "notes"];

// Lists what differs between two snapshots. A new item has from: 0, a removed one has to: 0.
export function diffSnapshots(before, after) {
  const changes = HEADER_FIELDS.filter((f) => (before[f] ?? null) !== (after[f] ?? null)).map((field) => ({
    field,
    from: before[field] ?? null,
    to: after[field] ?? null,
  }));
  const old = new Map(before.items.map((i) => [i.foodItemId, i]));
  for (const item of after.items) {
    const from = old.get(item.foodItemId)?.quantity ?? 0;
    if (from !== item.quantity) changes.push({ field: "quantity", item: item.itemName, from, to: item.quantity });
    old.delete(item.foodItemId);
  }
  for (const gone of old.values()) changes.push({ field: "quantity", item: gone.itemName, from: gone.quantity, to: 0 });
  return changes;
}

export async function recordChange(tx, order, { action, changes = [], reason = null, changedBy }) {
  await tx.orderChange.create({
    data: { orderId: order.id, action, changes, snapshot: orderSnapshot(order), reason, changedBy },
  });
}

// The logged-in admin's name, saved with each change
export async function adminName(req) {
  const admin = await prisma.admin.findUnique({ where: { id: req.admin.id }, select: { name: true } });
  return admin?.name ?? "Admin";
}
