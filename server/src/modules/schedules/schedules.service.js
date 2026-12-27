import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import { businessToday, toISODate, weekdayIndex } from "../../utils/dates.js";
import { createOrderIn } from "../orders/orders.service.js";

const GENERATED_BY = "Recurring schedule";

export const scheduleInclude = {
  company: { select: { id: true, name: true, isActive: true } },
  items: { orderBy: { id: "asc" }, include: { foodItem: { select: { name: true, price: true, isActive: true } } } },
};

// API uses a list of weekdays (1 = Monday ... 7 = Sunday); the database stores one bit per day
export const toMask = (days) => days.reduce((mask, d) => mask | (1 << (d - 1)), 0);
export const present = ({ weekdays, ...s }) => ({ ...s, weekdays: [1, 2, 3, 4, 5, 6, 7].filter((d) => weekdays & (1 << (d - 1))) });

async function checkReferences(tx, { companyId, items }) {
  const company = await tx.company.findUnique({ where: { id: companyId } });
  if (!company) throw new AppError(400, "Company does not exist");
  const ids = items.map((i) => i.foodItemId);
  const foods = await tx.foodItem.findMany({ where: { id: { in: ids } }, select: { id: true } });
  if (foods.length !== ids.length) throw new AppError(400, "A menu item on this schedule does not exist");
}

export async function createSchedule({ items, weekdays, ...data }) {
  return prisma.$transaction(async (tx) => {
    await checkReferences(tx, { companyId: data.companyId, items });
    return tx.recurringOrderSchedule.create({
      data: { ...data, weekdays: toMask(weekdays), items: { create: items } },
      include: scheduleInclude,
    });
  });
}

// Changes the plan only. Orders it already created are left exactly as they are.
export async function updateSchedule(id, { items, weekdays, ...data }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.recurringOrderSchedule.findUnique({ where: { id } });
    if (!current) throw new AppError(404, "Schedule not found");
    if (current.status === "CANCELLED") throw new AppError(409, "This schedule is cancelled. Create a new one.");
    if (data.companyId !== current.companyId) throw new AppError(400, "A schedule can't be moved to another company");
    await checkReferences(tx, { companyId: data.companyId, items });
    await tx.recurringOrderScheduleItem.deleteMany({ where: { scheduleId: id } });
    return tx.recurringOrderSchedule.update({
      where: { id },
      data: { ...data, weekdays: toMask(weekdays), items: { create: items } },
      include: scheduleInclude,
    });
  });
}

export async function setScheduleStatus(id, status) {
  const { count } = await prisma.recurringOrderSchedule.updateMany({ where: { id, status: { not: "CANCELLED" } }, data: { status } });
  if (count === 0) {
    const exists = await prisma.recurringOrderSchedule.findUnique({ where: { id } });
    if (!exists) throw new AppError(404, "Schedule not found");
    throw new AppError(409, "This schedule is cancelled and can't be changed");
  }
  return prisma.recurringOrderSchedule.findUnique({ where: { id }, include: scheduleInclude });
}

/**
 * Creates one schedule's order for a date. Returns null if that order already exists.
 * The unique (scheduleId, scheduleDate) index decides, so two calls at the same moment
 * can't both create it.
 */
async function generateOne(schedule, date) {
  const items = schedule.items.filter((i) => i.foodItem.isActive);
  const leftOut = schedule.items.filter((i) => !i.foodItem.isActive).map((i) => i.foodItem.name);
  const notes = [schedule.notes, leftOut.length ? `Not on the menu now, left out: ${leftOut.join(", ")}` : null].filter(Boolean).join("\n");
  const key = { scheduleId: schedule.id, scheduleDate: date };

  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction((tx) =>
        createOrderIn(
          tx,
          {
            ...key,
            companyId: schedule.companyId,
            orderDate: date,
            mealSession: schedule.mealSession,
            requestedDeliveryTime: schedule.requestedDeliveryTime,
            notes: notes || null,
            items: items.map(({ foodItemId, quantity }) => ({ foodItemId, quantity })),
          },
          GENERATED_BY,
        ),
      );
    } catch (err) {
      if (await prisma.order.findUnique({ where: { scheduleId_scheduleDate: key }, select: { id: true } })) return null;
      // Another request may have taken the same order number or held a lock: try again
      if (attempt >= 3 || !["P2002", "P2034"].includes(err.code)) throw err;
    }
  }
}

/**
 * Creates the orders that active schedules call for on one date. Safe to run any number of times.
 * onlyAutomatic leaves out schedules the owner wants to generate by hand.
 */
export async function generateOrders(date, { onlyAutomatic = false, companyId } = {}) {
  const result = { date: toISODate(date), closedFor: null, created: [], skipped: [] };

  const closure = await prisma.closureDate.findUnique({ where: { date } });
  if (closure) return { ...result, closedFor: closure.name };

  const schedules = await prisma.recurringOrderSchedule.findMany({
    where: {
      status: "ACTIVE",
      startDate: { lte: date },
      OR: [{ endDate: null }, { endDate: { gte: date } }],
      ...(onlyAutomatic && { autoGenerate: true }),
      ...(companyId && { companyId }),
      orders: { none: { scheduleDate: date } },
    },
    orderBy: { id: "asc" },
    include: scheduleInclude,
  });

  const dayBit = 1 << weekdayIndex(date);
  for (const s of schedules.filter((x) => x.weekdays & dayBit)) {
    const skip = (reason) => result.skipped.push({ scheduleId: s.id, company: s.company.name, mealSession: s.mealSession, reason });
    if (!s.company.isActive) {
      skip("The company is inactive");
      continue;
    }
    if (!s.items.some((i) => i.foodItem.isActive)) {
      skip("None of its items are active on the menu");
      continue;
    }
    try {
      const order = await generateOne(s, date);
      if (order) result.created.push({ id: order.id, orderNumber: order.orderNumber, company: s.company.name, mealSession: s.mealSession });
    } catch (err) {
      // One bad schedule must not stop the other companies' orders
      console.error(`Schedule ${s.id} could not create its order for ${result.date}:`, err.message);
      skip("Could not be created. Try again.");
    }
  }
  return result;
}

// Runs at server start and every few minutes, so today's orders appear soon after midnight (or
// as soon as a sleeping free server wakes up). Past days are never filled in automatically.
export function startScheduleRunner(everyMs = 5 * 60 * 1000) {
  const run = () =>
    generateOrders(businessToday(), { onlyAutomatic: true }).catch((err) => console.error("Recurring orders:", err.message));
  run();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
