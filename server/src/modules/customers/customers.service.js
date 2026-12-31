import { prisma } from "../../lib/prisma.js";
import { Decimal } from "../../lib/money.js";
import { AppError } from "../../utils/AppError.js";
import { activeWhere } from "../../utils/validators.js";
import { day, moveToBin, rupees } from "../recycle-bin/bin.js";

const balanceOf = (customer, bought, paid) => new Decimal(customer.openingBalance).add(bought ?? 0).sub(paid ?? 0);

/** Matching customers with what each owes, and the totals over all customers. */
export async function listCustomers({ search, status }) {
  const [all, matches, purchases, payments] = await Promise.all([
    prisma.customer.findMany({ select: { id: true, openingBalance: true } }),
    prisma.customer.findMany({
      where: { ...activeWhere(status), ...(search && { OR: [{ name: { contains: search } }, { phone: { contains: search } }] }) },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.customerPurchase.groupBy({ by: ["customerId"], _sum: { totalAmount: true }, _max: { purchaseDate: true } }),
    prisma.customerPayment.groupBy({ by: ["customerId"], _sum: { amount: true }, _max: { paymentDate: true } }),
  ]);
  const bought = new Map(purchases.map((p) => [p.customerId, p]));
  const paid = new Map(payments.map((p) => [p.customerId, p]));
  const balances = new Map(all.map((c) => [c.id, balanceOf(c, bought.get(c.id)?._sum.totalAmount, paid.get(c.id)?._sum.amount)]));

  const totals = { owed: new Decimal(0), owing: 0, advance: new Decimal(0) };
  for (const balance of balances.values()) {
    if (balance.gt(0)) {
      totals.owed = totals.owed.add(balance);
      totals.owing += 1;
    } else totals.advance = totals.advance.sub(balance);
  }
  return {
    customers: matches.map((c) => ({
      ...c,
      balance: balances.get(c.id) ?? new Decimal(c.openingBalance),
      lastPurchase: bought.get(c.id)?._max.purchaseDate ?? null,
      lastPayment: paid.get(c.id)?._max.paymentDate ?? null,
    })),
    totals,
  };
}

async function findCustomer(db, id) {
  const customer = await db.customer.findUnique({ where: { id } });
  if (!customer) throw new AppError(404, "Customer not found");
  return customer;
}

/** One customer with everything they bought and paid, newest first, and the balance after each entry. */
export async function getCustomer(id) {
  const customer = await findCustomer(prisma, id);
  const [purchases, payments] = await Promise.all([
    prisma.customerPurchase.findMany({ where: { customerId: id }, include: { items: { orderBy: { id: "asc" } } } }),
    prisma.customerPayment.findMany({ where: { customerId: id } }),
  ]);
  const entries = [
    ...purchases.map((p) => ({ type: "PURCHASE", id: p.id, date: p.purchaseDate, amount: p.totalAmount, items: p.items, notes: p.notes, createdBy: p.createdBy, createdAt: p.createdAt })),
    ...payments.map((p) => ({ type: "PAYMENT", id: p.id, date: p.paymentDate, amount: p.amount, method: p.method, notes: p.notes, createdBy: p.createdBy, createdAt: p.createdAt })),
  ].sort((a, b) => a.date - b.date || a.createdAt - b.createdAt || a.id - b.id);

  let balance = new Decimal(customer.openingBalance);
  let bought = new Decimal(0);
  let paid = new Decimal(0);
  for (const e of entries) {
    if (e.type === "PURCHASE") {
      bought = bought.add(e.amount);
      balance = balance.add(e.amount);
    } else {
      paid = paid.add(e.amount);
      balance = balance.sub(e.amount);
    }
    e.balance = balance;
  }
  return { customer, balance, bought, paid, entries: entries.reverse() };
}

// Two people can share a name, but then the phone number must tell them apart
async function refuseTwin({ name, phone }, exceptId) {
  const twin = await prisma.customer.findFirst({ where: { name, phone, ...(exceptId && { id: { not: exceptId } }) } });
  if (twin) {
    throw new AppError(409, `There is already a customer called ${twin.name}${phone ? " with this phone number" : ". Add a phone number to tell them apart"}.`);
  }
}

export async function createCustomer(data) {
  await refuseTwin(data);
  return prisma.customer.create({ data });
}

export async function updateCustomer(id, data) {
  await refuseTwin(data, id);
  return prisma.customer.update({ where: { id }, data });
}

export async function deleteCustomer(id, { reason, deletedBy }) {
  await prisma.$transaction(async (tx) => {
    const found = await tx.customer.findUnique({ where: { id }, include: { _count: { select: { purchases: true, payments: true } } } });
    if (!found) throw new AppError(404, "Customer not found");
    const { _count, ...customer } = found;
    if (_count.purchases + _count.payments > 0) {
      throw new AppError(409, `${customer.name} has purchases or payments. Deactivate them instead, so the history is kept.`);
    }
    await moveToBin(tx, {
      type: "CUSTOMER",
      data: customer,
      label: customer.name,
      summary: `Credit customer, old balance ${rupees(customer.openingBalance)}`,
      reason,
      deletedBy,
    });
    await tx.customer.delete({ where: { id } });
  });
}

/** Adds what a customer took on credit, at today's menu prices. */
export async function addPurchase(customerId, { purchaseDate, notes, items }, createdBy) {
  return prisma.$transaction(async (tx) => {
    const customer = await findCustomer(tx, customerId);
    if (!customer.isActive) throw new AppError(400, `${customer.name} is inactive. Activate them before adding purchases.`);
    const foods = await tx.foodItem.findMany({ where: { id: { in: items.map((i) => i.foodItemId).filter(Boolean) } } });
    const byId = new Map(foods.map((f) => [f.id, f]));

    const lines = items.map(({ foodItemId, name, price, quantity }) => {
      const food = foodItemId ? byId.get(foodItemId) : { name, price, costPrice: null };
      if (!food) throw new AppError(400, `Menu item #${foodItemId} does not exist`);
      if (food.isActive === false) throw new AppError(400, `"${food.name}" is inactive and cannot be sold`);
      const unitPrice = new Decimal(food.price);
      return { foodItemId: foodItemId ?? null, itemName: food.name, unitPrice, unitCost: food.costPrice, quantity, lineTotal: unitPrice.mul(quantity) };
    });
    return tx.customerPurchase.create({
      data: {
        customerId,
        purchaseDate,
        notes,
        createdBy,
        totalAmount: lines.reduce((sum, l) => sum.add(l.lineTotal), new Decimal(0)),
        items: { create: lines },
      },
      include: { items: true },
    });
  });
}

export async function addPayment(customerId, data, createdBy) {
  await findCustomer(prisma, customerId);
  return prisma.customerPayment.create({ data: { ...data, customerId, createdBy } });
}

export async function deletePurchase(id, { reason, deletedBy }) {
  await prisma.$transaction(async (tx) => {
    const found = await tx.customerPurchase.findUnique({ where: { id }, include: { items: true, customer: { select: { name: true } } } });
    if (!found) throw new AppError(404, "Purchase not found");
    const { customer, ...data } = found;
    await moveToBin(tx, {
      type: "CUSTOMER_PURCHASE",
      data,
      label: `Purchase of ${rupees(data.totalAmount)}`,
      summary: `${customer.name}, ${day(data.purchaseDate)}, ${data.items.map((i) => `${i.quantity} x ${i.itemName}`).join(", ")}`,
      reason,
      deletedBy,
    });
    await tx.customerPurchase.delete({ where: { id } });
  });
}

export async function deletePayment(id, { reason, deletedBy }) {
  await prisma.$transaction(async (tx) => {
    const found = await tx.customerPayment.findUnique({ where: { id }, include: { customer: { select: { name: true } } } });
    if (!found) throw new AppError(404, "Payment not found");
    const { customer, ...data } = found;
    await moveToBin(tx, {
      type: "CUSTOMER_PAYMENT",
      data,
      label: `Payment of ${rupees(data.amount)}`,
      summary: `${customer.name}, ${day(data.paymentDate)}, credit customer`,
      reason,
      deletedBy,
    });
    await tx.customerPayment.delete({ where: { id } });
  });
}
