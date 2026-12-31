import { Prisma } from "@prisma/client";
import { prisma, READ_LATEST } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import { orderInclude } from "../orders/orders.service.js";
import { recordChange } from "../orders/orderHistory.js";
import { applyAllocations } from "../payments/payments.service.js";

const MODEL = { INVOICE: "invoice", COMPANY: "company", FOOD_ITEM: "foodItem", CUSTOMER: "customer" };

// Child rows without the parent's id, for a nested create
const children = (rows, parentKey) => ({ create: rows.map(({ [parentKey]: _parent, ...row }) => row) });

// Refuses if a record this one points to is gone, and names it when it is in the bin too
async function needs(tx, type, ids) {
  const wanted = [...new Set(ids.filter(Boolean))];
  const found = await tx[MODEL[type]].findMany({ where: { id: { in: wanted } }, select: { id: true } });
  const have = new Set(found.map((r) => r.id));
  const missing = wanted.find((id) => !have.has(id));
  if (!missing) return;
  const binned = await tx.deletedRecord.findFirst({ where: { type, recordId: missing, restoredAt: null }, select: { label: true } });
  throw new AppError(409, binned ? `Restore ${binned.label} first.` : "Something this record needs no longer exists, so it can't be restored.");
}

const RESTORE = {
  // Records deleted before company rates existed have none
  async COMPANY(tx, { schedules, rates = [], ...company }) {
    if (await tx.company.findUnique({ where: { name: company.name } })) {
      throw new AppError(409, `Another company is now called ${company.name}. Rename that one first.`);
    }
    await needs(tx, "FOOD_ITEM", schedules.flatMap((s) => s.items.map((i) => i.foodItemId)));
    await tx.company.create({ data: company });
    const foods = new Set((await tx.foodItem.findMany({ select: { id: true } })).map((f) => f.id));
    await tx.companyRate.createMany({ data: rates.filter((r) => foods.has(r.foodItemId)) });
    for (const { items, ...schedule } of schedules) {
      await tx.recurringOrderSchedule.create({ data: { ...schedule, items: children(items, "scheduleId") } });
    }
  },

  async FOOD_ITEM(tx, { companyRates = [], ...item }) {
    if (await tx.foodItem.findFirst({ where: { name: item.name, category: item.category } })) {
      throw new AppError(409, `The menu already has another ${item.name} in this category. Rename that one first.`);
    }
    await tx.foodItem.create({ data: item });
    const companies = new Set((await tx.company.findMany({ select: { id: true } })).map((c) => c.id));
    await tx.companyRate.createMany({ data: companyRates.filter((r) => companies.has(r.companyId)) });
  },

  async ORDER(tx, { items, changes, ...order }, { deleted, restoredBy }) {
    await needs(tx, "COMPANY", [order.companyId]);
    await needs(tx, "FOOD_ITEM", items.map((i) => i.foodItemId));
    if (order.scheduleId && (await tx.order.findFirst({ where: { scheduleId: order.scheduleId, scheduleDate: order.scheduleDate } }))) {
      throw new AppError(409, "The regular order has already created a new order for this day.");
    }
    await tx.order.create({ data: { ...order, items: children(items, "orderId"), changes: children(changes, "orderId") } });
    const restored = await tx.order.findUnique({ where: { id: order.id }, include: orderInclude });
    await recordChange(tx, restored, {
      action: "RESTORED",
      reason: `Deleted by ${deleted.deletedBy}${deleted.reason ? `: ${deleted.reason}` : ""}`.slice(0, 500),
      changedBy: restoredBy,
    });
  },

  // Only if its orders are exactly as they were billed and are not on another invoice
  async INVOICE(tx, { items, orders, ...invoice }) {
    const ids = orders.map((o) => o.id);
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id IN (${Prisma.join(ids)}) FOR UPDATE`;
    const now = await tx.order.findMany({ where: { id: { in: ids } }, include: { items: true } });
    const byId = new Map(now.map((o) => [o.id, o]));
    for (const old of orders) {
      const order = byId.get(old.id);
      if (!order) throw new AppError(409, `Order ${old.orderNumber} was deleted. Restore it first.`);
      if (order.invoiceId) throw new AppError(409, `Order ${old.orderNumber} is already on another invoice.`);
      if (order.status !== "DELIVERED") throw new AppError(409, `Mark order ${old.orderNumber} as delivered first.`);
      if (billedState(order) !== billedState(old)) {
        throw new AppError(409, `Order ${old.orderNumber} has changed since this invoice was made. Generate a new invoice instead.`);
      }
    }
    await tx.invoice.create({ data: { ...invoice, items: children(items, "invoiceId") } });
    await tx.order.updateMany({ where: { id: { in: ids } }, data: { invoiceId: invoice.id } });
  },

  async PAYMENT(tx, { allocations, ...payment }) {
    await needs(tx, "COMPANY", [payment.companyId]);
    await needs(tx, "INVOICE", allocations.map((a) => a.invoiceId));
    await applyAllocations(tx, payment.companyId, allocations);
    await tx.payment.create({ data: { ...payment, allocations: children(allocations, "paymentId") } });
  },

  async CUSTOMER(tx, customer) {
    await tx.customer.create({ data: customer });
  },

  async CUSTOMER_PURCHASE(tx, { items, ...purchase }) {
    await needs(tx, "CUSTOMER", [purchase.customerId]);
    await needs(tx, "FOOD_ITEM", items.map((i) => i.foodItemId));
    await tx.customerPurchase.create({ data: purchase });
    await tx.customerPurchaseItem.createMany({ data: items });
  },

  async CUSTOMER_PAYMENT(tx, payment) {
    await needs(tx, "CUSTOMER", [payment.customerId]);
    await tx.customerPayment.create({ data: payment });
  },
};

// The parts of an order that decide what is billed, to whom and when
function billedState(o) {
  const order = JSON.parse(JSON.stringify(o));
  const lines = order.items.map((i) => [i.foodItemId, i.quantity, Number(i.unitPrice)]).sort((a, b) => a[0] - b[0]);
  return JSON.stringify([order.companyId, order.orderDate, order.mealSession, lines]);
}

/** Puts a deleted record back with its old number, or explains why it can't be done. */
export async function restoreRecord(id, restoredBy) {
  return prisma.$transaction(async (tx) => {
    // Claim it first, so two restores at once can't both run
    const { count } = await tx.deletedRecord.updateMany({ where: { id, restoredAt: null }, data: { restoredAt: new Date(), restoredBy } });
    const deleted = await tx.deletedRecord.findUnique({ where: { id } });
    if (!deleted) throw new AppError(404, "Not found in the recycle bin");
    if (count === 0) throw new AppError(409, `${deleted.label} was already restored`);
    await RESTORE[deleted.type](tx, deleted.data, { deleted, restoredBy });
    return deleted;
  }, READ_LATEST);
}
