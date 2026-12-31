import { prisma, READ_LATEST } from "../../lib/prisma.js";
import { nextSequence } from "../../lib/sequence.js";
import { AppError } from "../../utils/AppError.js";
import { MEAL_LABEL } from "../../utils/validators.js";
import { changeStatus, createOrderIn, updateOrderIn } from "../orders/orders.service.js";

const columnSelect = {
  orderBy: { position: "asc" },
  select: { id: true, name: true, foodItemId: true, mealSession: true, foodItem: { select: { name: true, isActive: true } } },
};

export const listColumns = () => prisma.sheetColumn.findMany(columnSelect);

export async function saveColumns(columns) {
  return prisma.$transaction(async (tx) => {
    const found = await tx.foodItem.count({ where: { id: { in: [...new Set(columns.map((c) => c.foodItemId))] } } });
    if (found !== new Set(columns.map((c) => c.foodItemId)).size) throw new AppError(400, "One of the menu items no longer exists");
    await tx.sheetColumn.deleteMany();
    await tx.sheetColumn.createMany({ data: columns.map((c, position) => ({ ...c, position })) });
    return tx.sheetColumn.findMany(columnSelect);
  });
}

/** One day's sheet: active companies, the columns, and what is already ordered for that day. */
export async function getSheet(date) {
  const [columns, companies, orders] = await Promise.all([
    listColumns(),
    prisma.company.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.order.findMany({
      where: { orderDate: date, status: { not: "CANCELLED" } },
      orderBy: { id: "asc" },
      select: {
        id: true,
        companyId: true,
        mealSession: true,
        requestedDeliveryTime: true,
        status: true,
        deliveryStatus: true,
        invoiceId: true,
        items: { select: { foodItemId: true, quantity: true } },
      },
    }),
  ]);
  return { columns, companies, orders };
}

/** Saves one company's meal for a day: adds the order, or changes the one it already has. */
async function saveEntry(date, { companyId, mealSession, requestedDeliveryTime, items }, changedBy) {
  return prisma.$transaction(
    async (tx) => {
      // One save at a time, so pressing Save twice can't create the same order twice.
      await nextSequence(tx, "DAILY-SHEET");
      const orders = await tx.order.findMany({
        where: { companyId, orderDate: date, mealSession, status: { not: "CANCELLED" } },
        include: { items: true },
      });

      if (orders.length > 1) throw new AppError(409, `Has ${orders.length} orders for this meal. Change them on the Orders page.`);

      const [order] = orders;
      if (!order) {
        const wanted = items.filter((i) => i.quantity > 0);
        if (wanted.length === 0) throw new AppError(400, "Enter a quantity as well");
        await createOrderIn(
          tx,
          { companyId, orderDate: date, mealSession, requestedDeliveryTime: requestedDeliveryTime ?? null, notes: null, items: wanted },
          changedBy,
        );
        return "created";
      }

      // Items that aren't on the sheet stay on the order as they are
      const quantities = new Map(order.items.map((i) => [i.foodItemId, i.quantity]));
      for (const i of items) quantities.set(i.foodItemId, i.quantity);
      const wanted = [...quantities].filter(([, quantity]) => quantity > 0).map(([foodItemId, quantity]) => ({ foodItemId, quantity }));
      if (wanted.length === 0) throw new AppError(409, `Nothing would be left on ${order.orderNumber}. Cancel that order instead.`);

      await updateOrderIn(
        tx,
        order.id,
        {
          companyId,
          orderDate: date,
          mealSession,
          requestedDeliveryTime: requestedDeliveryTime === undefined ? order.requestedDeliveryTime : requestedDeliveryTime,
          notes: order.notes,
          items: wanted,
          reason: order.status === "PENDING" ? null : "Changed on the daily sheet",
        },
        changedBy,
      );
      return "updated";
    },
    { ...READ_LATEST, timeout: 15000 },
  );
}

async function withRetry(work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (err) {
      // The order number or a lock was taken by another request: try again
      if (attempt >= 3 || !["P2002", "P2034"].includes(err.code)) throw err;
    }
  }
}

/** Each entry is saved on its own, so one billed order doesn't stop the rest. */
export async function saveSheet(date, entries, changedBy) {
  const companies = await prisma.company.findMany({ where: { id: { in: entries.map((e) => e.companyId) } }, select: { id: true, name: true } });
  const names = new Map(companies.map((c) => [c.id, c.name]));
  const result = { created: 0, updated: 0, failed: [] };
  for (const entry of entries) {
    try {
      result[await withRetry(() => saveEntry(date, entry, changedBy))] += 1;
    } catch (err) {
      if (!(err instanceof AppError)) throw err; // what was saved before this stays; saving again continues from there
      result.failed.push({
        companyId: entry.companyId,
        mealSession: entry.mealSession,
        message: `${names.get(entry.companyId) ?? "Unknown company"}, ${MEAL_LABEL[entry.mealSession]}: ${err.message}`,
      });
    }
  }
  return result;
}

/** Marks every open order of a day delivered, except those marked as not delivered. */
export async function deliverDay(date, changedBy) {
  const orders = await prisma.order.findMany({
    where: { orderDate: date, status: { in: ["PENDING", "CONFIRMED"] }, deliveryStatus: "PENDING" },
    select: { id: true, orderNumber: true },
  });
  const result = { delivered: 0, failed: [] };
  for (const order of orders) {
    try {
      await withRetry(() => changeStatus(order.id, "DELIVERED", { changedBy }));
      result.delivered += 1;
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      result.failed.push(`${order.orderNumber}: ${err.message}`);
    }
  }
  return result;
}
