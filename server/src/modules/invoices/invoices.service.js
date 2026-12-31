import { prisma, READ_LATEST } from "../../lib/prisma.js";
import { nextSequence } from "../../lib/sequence.js";
import { Decimal, invoiceStatus, round2, sum } from "../../lib/money.js";
import { AppError } from "../../utils/AppError.js";
import { MEAL_SESSIONS } from "../../utils/validators.js";
import { day, moveToBin, rupees } from "../recycle-bin/bin.js";

// Only delivered orders that are not on any invoice yet, inside the period
const billableWhere = (companyId, periodStart, periodEnd) => ({
  companyId,
  status: "DELIVERED",
  invoiceId: null,
  orderDate: { gte: periodStart, lte: periodEnd },
});

// Discount, GST and total for a subtotal. GST is charged on what is left after the discount.
function totalsFor(subtotal, { discountType, discountValue, gstEnabled, gstRate }) {
  const percent = discountType === "PERCENT";
  const discountAmount = percent ? round2(new Decimal(subtotal).mul(discountValue).div(100)) : new Decimal(discountValue);
  if (discountAmount.gt(subtotal)) {
    throw new AppError(400, `The discount cannot be more than the subtotal of ${rupees(subtotal)}`, [
      { field: "discountValue", message: "More than the subtotal" },
    ]);
  }
  const taxable = new Decimal(subtotal).sub(discountAmount);
  const halfTax = gstEnabled ? round2(taxable.mul(gstRate).div(200)) : new Decimal(0);
  return {
    discountRate: percent && Number(discountValue) > 0 ? new Decimal(discountValue) : null,
    discountAmount,
    cgstAmount: halfTax,
    sgstAmount: halfTax,
    totalAmount: taxable.add(halfTax).add(halfTax),
  };
}

/**
 * Works out what an invoice would contain, without saving anything.
 * Lines are grouped by meal, item and saved unit price, so the same item at two prices shows as two lines.
 */
export async function buildDraft(db, { companyId, periodStart, periodEnd, gstEnabled, gstRate, discountType, discountValue }) {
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
      const key = `${order.mealSession}|${it.foodItemId}|${it.unitPrice.toFixed(2)}`;
      const g = groups.get(key) ?? {
        mealSession: order.mealSession,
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
    .sort(
      (a, b) =>
        MEAL_SESSIONS.indexOf(a.mealSession) - MEAL_SESSIONS.indexOf(b.mealSession) || a.description.localeCompare(b.description) || a.unitPrice.cmp(b.unitPrice),
    );

  const subtotal = sum(items.map((i) => i.lineTotal));
  const rate = gstEnabled ? new Decimal(gstRate) : new Decimal(0);
  // With nothing to bill yet, a fixed discount would only cause an error in the preview
  const discount = orders.length === 0 ? { discountValue: 0 } : discountType ? { discountType, discountValue } : { discountType: "PERCENT", discountValue: company.discountRate };

  return {
    company,
    orders: orders.map((o) => ({ id: o.id, orderNumber: o.orderNumber, orderDate: o.orderDate, mealSession: o.mealSession, totalAmount: o.totalAmount })),
    items,
    subtotal,
    gstEnabled,
    gstRate: rate,
    ...totalsFor(subtotal, { ...discount, gstEnabled, gstRate: rate }),
  };
}

export async function createInvoice({ invoiceDate, notes, ...params }) {
  return prisma.$transaction(async (tx) => {
    // Lock the orders first, so none can be edited between adding them up and billing them
    const locked = await tx.$queryRaw`
      SELECT id FROM \`Order\`
      WHERE companyId = ${params.companyId} AND status = 'DELIVERED' AND invoiceId IS NULL
        AND orderDate BETWEEN ${params.periodStart} AND ${params.periodEnd}
      FOR UPDATE`;
    const draft = await buildDraft(tx, params);
    if (draft.orders.length === 0) {
      throw new AppError(400, "No delivered, unbilled orders for this company in the chosen period");
    }
    const lockedIds = new Set(locked.map((o) => Number(o.id)));
    if (draft.orders.some((o) => !lockedIds.has(o.id))) {
      throw new AppError(409, "Some orders changed while the invoice was being created. Please try again.");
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
        discountRate: draft.discountRate,
        discountAmount: draft.discountAmount,
        gstEnabled: draft.gstEnabled,
        gstRate: draft.gstRate,
        cgstAmount: draft.cgstAmount,
        sgstAmount: draft.sgstAmount,
        totalAmount: draft.totalAmount,
        notes,
        items: {
          create: draft.items.map((i) => ({
            mealSession: i.mealSession,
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
  }, READ_LATEST);
}

// Moves an invoice created by mistake to the recycle bin. Its orders become unbilled again.
export async function deleteInvoice(id, { reason, deletedBy }) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({
      where: { id },
      include: {
        items: true,
        orders: { include: { items: true } },
        company: { select: { name: true } },
        _count: { select: { allocations: true } },
      },
    });
    if (!invoice) throw new AppError(404, "Invoice not found");
    if (invoice._count.allocations > 0) {
      throw new AppError(409, "This invoice has payments. Delete those payments first.");
    }
    const { company, _count, ...data } = invoice;
    await moveToBin(tx, {
      type: "INVOICE",
      data,
      label: invoice.invoiceNumber,
      summary: `${company.name}, ${day(invoice.periodStart)} to ${day(invoice.periodEnd)}, ${invoice.orders.length} order(s), ${rupees(invoice.totalAmount)}`,
      reason,
      deletedBy,
    });
    await tx.order.updateMany({ where: { invoiceId: id }, data: { invoiceId: null } });
    await tx.invoice.delete({ where: { id } });
  });
}

// Changes the discount of an invoice, also after part of it was paid. The total can't go below what was paid.
export async function setDiscount(id, { discountType, discountValue, reason }, changedBy) {
  return prisma.$transaction(async (tx) => {
    // Lock it, so a payment recorded at the same moment is counted
    await tx.$queryRaw`SELECT id FROM Invoice WHERE id = ${id} FOR UPDATE`;
    const invoice = await tx.invoice.findUnique({ where: { id } });
    if (!invoice) throw new AppError(404, "Invoice not found");
    const totals = totalsFor(invoice.subtotal, { ...invoice, discountType, discountValue });
    if (totals.totalAmount.lt(invoice.amountPaid)) {
      throw new AppError(409, `${rupees(invoice.amountPaid)} is already paid, and this discount would bring the total down to ${rupees(totals.totalAmount)}. Give a smaller discount.`);
    }
    return tx.invoice.update({
      where: { id },
      data: {
        ...totals,
        status: invoiceStatus(totals.totalAmount, invoice.amountPaid),
        discountReason: reason,
        discountBy: changedBy,
        discountAt: new Date(),
      },
    });
  }, READ_LATEST);
}
