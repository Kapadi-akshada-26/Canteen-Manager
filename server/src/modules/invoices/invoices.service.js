import { prisma } from "../../lib/prisma.js";
import { nextSequence } from "../../lib/sequence.js";
import { Decimal, round2, sum } from "../../lib/money.js";
import { AppError } from "../../utils/AppError.js";

// Only delivered orders that are not on any invoice yet, inside the period
const billableWhere = (companyId, periodStart, periodEnd) => ({
  companyId,
  status: "DELIVERED",
  invoiceId: null,
  orderDate: { gte: periodStart, lte: periodEnd },
});

/**
 * Works out what an invoice would contain, without saving anything.
 * Lines are grouped by item and saved unit price, so the same item at two prices shows as two lines.
 */
export async function buildDraft(db, { companyId, periodStart, periodEnd, gstEnabled, gstRate }) {
  const company = await db.company.findUnique({ where: { id: companyId } });
  if (!company) throw new AppError(404, "Company not found");

  const orders = await db.order.findMany({
    where: billableWhere(companyId, periodStart, periodEnd),
    orderBy: [{ orderDate: "asc" }, { id: "asc" }],
    include: { items: true },
  });

  const groups = new Map();
  for (const order of orders) {
    for (const it of order.items) {
      const key = `${it.foodItemId}|${it.unitPrice.toFixed(2)}`;
      const g = groups.get(key) ?? {
        foodItemId: it.foodItemId,
        description: it.itemName,
        unitPrice: new Decimal(it.unitPrice),
        quantity: 0,
      };
      g.quantity += it.quantity;
      groups.set(key, g);
    }
  }
  const items = [...groups.values()]
    .map((g) => ({ ...g, lineTotal: g.unitPrice.mul(g.quantity) }))
    .sort((a, b) => a.description.localeCompare(b.description) || a.unitPrice.cmp(b.unitPrice));

  const subtotal = sum(items.map((i) => i.lineTotal));
  const rate = gstEnabled ? new Decimal(gstRate) : new Decimal(0);
  const halfTax = gstEnabled ? round2(subtotal.mul(rate).div(200)) : new Decimal(0);
  const totalAmount = subtotal.add(halfTax).add(halfTax);

  return {
    company,
    orders: orders.map((o) => ({ id: o.id, orderNumber: o.orderNumber, orderDate: o.orderDate, totalAmount: o.totalAmount })),
    items,
    subtotal,
    gstEnabled,
    gstRate: rate,
    cgstAmount: halfTax,
    sgstAmount: halfTax,
    totalAmount,
  };
}

export async function createInvoice({ invoiceDate, notes, ...params }) {
  return prisma.$transaction(async (tx) => {
    const draft = await buildDraft(tx, params);
    if (draft.orders.length === 0) {
      throw new AppError(400, "No delivered, unbilled orders for this company in the chosen period");
    }

    const year = invoiceDate.getUTCFullYear();
    const seq = await nextSequence(tx, `INV-${year}`);

    const invoice = await tx.invoice.create({
      data: {
        invoiceNumber: `INV-${year}-${String(seq).padStart(4, "0")}`,
        companyId: params.companyId,
        invoiceDate,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        subtotal: draft.subtotal,
        gstEnabled: draft.gstEnabled,
        gstRate: draft.gstRate,
        cgstAmount: draft.cgstAmount,
        sgstAmount: draft.sgstAmount,
        totalAmount: draft.totalAmount,
        notes,
        items: {
          create: draft.items.map((i) => ({
            foodItemId: i.foodItemId,
            description: i.description,
            unitPrice: i.unitPrice,
            quantity: i.quantity,
            lineTotal: i.lineTotal,
          })),
        },
      },
    });

    // Link the orders. The invoiceId: null condition means an order billed by a parallel
    // request is not taken twice; if any were, the whole invoice is rolled back.
    const ids = draft.orders.map((o) => o.id);
    const { count } = await tx.order.updateMany({
      where: { id: { in: ids }, invoiceId: null, status: "DELIVERED" },
      data: { invoiceId: invoice.id },
    });
    if (count !== ids.length) {
      throw new AppError(409, "Some orders changed while the invoice was being created. Please try again.");
    }

    return invoice;
  });
}

// Removes an invoice created by mistake. Its orders become unbilled again.
export async function deleteInvoice(id) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id }, include: { _count: { select: { payments: true } } } });
    if (!invoice) throw new AppError(404, "Invoice not found");
    if (invoice._count.payments > 0) {
      throw new AppError(409, "This invoice has payments. Delete those payments first.");
    }
    await tx.order.updateMany({ where: { invoiceId: id }, data: { invoiceId: null } });
    await tx.invoice.delete({ where: { id } });
  });
}
