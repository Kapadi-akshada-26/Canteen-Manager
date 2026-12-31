import { prisma, READ_LATEST } from "../../lib/prisma.js";
import { Decimal, sum } from "../../lib/money.js";
import { AppError } from "../../utils/AppError.js";
import { day, moveToBin, rupees } from "../recycle-bin/bin.js";

// Adds `delta` to an invoice's amountPaid and recalculates its status in one SQL statement.
// The WHERE clause refuses the change if it would take amountPaid above the total or below 0,
// so two payments recorded at the same moment can never overpay an invoice.
// status is set first and reads amountPaid + delta: MySQL applies SET items left to right,
// while TiDB (the hosted database) reads the old values, and this order is correct in both.
async function adjustInvoicePaid(tx, invoiceId, companyId, delta) {
  const d = new Decimal(delta).toFixed(2);
  return tx.$executeRaw`
    UPDATE Invoice
    SET status = CASE
          WHEN amountPaid + ${d} >= totalAmount THEN 'PAID'
          WHEN amountPaid + ${d} > 0 THEN 'PARTIALLY_PAID'
          ELSE 'UNPAID'
        END,
        amountPaid = amountPaid + ${d}
    WHERE id = ${invoiceId}
      AND companyId = ${companyId}
      AND amountPaid + ${d} <= totalAmount
      AND amountPaid + ${d} >= 0`;
}

// Opening balance still owed = opening balance - payments allocated to it
export async function openingBalanceDue(db, companyId) {
  const [company, paid] = await Promise.all([
    db.company.findUnique({ where: { id: companyId }, select: { openingBalance: true } }),
    db.paymentAllocation.aggregate({ where: { invoiceId: null, payment: { companyId } }, _sum: { amount: true } }),
  ]);
  return new Decimal(company?.openingBalance ?? 0).sub(paid._sum.amount ?? 0);
}

export const paymentInclude = {
  allocations: { orderBy: { id: "asc" }, include: { invoice: { select: { id: true, invoiceNumber: true } } } },
};

// Adds `invoice` for the usual case of a payment that is all for one invoice
export const presentPayment = (p) => ({ ...p, invoice: p.allocations.length === 1 ? p.allocations[0].invoice : null });

async function payInvoice(tx, companyId, invoiceId, amount) {
  const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice || invoice.companyId !== companyId) {
    throw new AppError(400, "That invoice does not belong to this company");
  }
  const changed = await adjustInvoicePaid(tx, invoiceId, companyId, amount);
  if (changed === 0) {
    const fresh = await tx.invoice.findUnique({ where: { id: invoiceId } });
    const due = new Decimal(fresh.totalAmount).sub(fresh.amountPaid);
    throw new AppError(
      400,
      due.lte(0)
        ? `${fresh.invoiceNumber} is already fully paid`
        : `Payment of ${rupees(amount)} is more than the ${rupees(due)} still due on ${fresh.invoiceNumber}`,
    );
  }
}

async function payOpeningBalance(tx, companyId, amount) {
  // Lock the company row so two opening-balance payments can't both pass the check
  await tx.$queryRaw`SELECT id FROM Company WHERE id = ${companyId} FOR UPDATE`;
  const due = await openingBalanceDue(tx, companyId);
  if (amount.gt(due)) {
    throw new AppError(
      400,
      due.lte(0)
        ? "This company has no opening balance left to pay. Choose an invoice."
        : `Payment of ${rupees(amount)} is more than the ${rupees(due)} opening balance still due`,
    );
  }
}

// Counts a payment towards its invoices and the opening balance, or refuses if any part is too much
export async function applyAllocations(tx, companyId, allocations) {
  // Always the same order, so two split payments can't wait for each other
  const parts = [...allocations].sort((a, b) => (a.invoiceId ?? 0) - (b.invoiceId ?? 0));
  for (const { invoiceId, amount } of parts) {
    if (invoiceId) await payInvoice(tx, companyId, invoiceId, new Decimal(amount));
    else await payOpeningBalance(tx, companyId, new Decimal(amount));
  }
}

export async function recordPayment({ allocations, ...data }) {
  return prisma.$transaction(async (tx) => {
    const company = await tx.company.findUnique({ where: { id: data.companyId } });
    if (!company) throw new AppError(400, "Company does not exist");

    await applyAllocations(tx, data.companyId, allocations);

    const payment = await tx.payment.create({
      data: { ...data, amount: new Decimal(data.amount), allocations: { create: allocations } },
      include: paymentInclude,
    });
    return presentPayment(payment);
  }, READ_LATEST);
}

// Moves a payment entered by mistake to the recycle bin and gives the amounts back to its invoices
export async function deletePayment(id, { reason, deletedBy }) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id },
      include: {
        company: { select: { name: true } },
        allocations: { orderBy: { invoiceId: "asc" }, include: { invoice: { select: { invoiceNumber: true } } } },
      },
    });
    if (!payment) throw new AppError(404, "Payment not found");
    for (const a of payment.allocations) {
      if (!a.invoiceId) continue;
      const changed = await adjustInvoicePaid(tx, a.invoiceId, payment.companyId, new Decimal(a.amount).neg());
      if (changed === 0) throw new AppError(409, "Could not update the invoice for this payment");
    }
    const { company, ...data } = payment;
    await moveToBin(tx, {
      type: "PAYMENT",
      data: { ...data, allocations: payment.allocations.map(({ invoice: _invoice, ...a }) => a) },
      label: `Payment of ${rupees(payment.amount)}`,
      summary: `${company.name}, ${day(payment.paymentDate)}, for ${payment.allocations.map((a) => a.invoice?.invoiceNumber ?? "opening balance").join(", ")}`,
      reason,
      deletedBy,
    });
    await tx.payment.delete({ where: { id } });
  });
}

export { sum };
