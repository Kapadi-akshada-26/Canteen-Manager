import { prisma } from "../../lib/prisma.js";
import { Decimal, sum } from "../../lib/money.js";
import { AppError } from "../../utils/AppError.js";

// ₹12,345.50 (Indian digit grouping)
const fmt = (d) => `₹${Number(new Decimal(d).toFixed(2)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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

// Opening balance still owed = opening balance - payments not linked to an invoice
export async function openingBalanceDue(db, companyId) {
  const [company, paid] = await Promise.all([
    db.company.findUnique({ where: { id: companyId }, select: { openingBalance: true } }),
    db.payment.aggregate({ where: { companyId, invoiceId: null }, _sum: { amount: true } }),
  ]);
  return new Decimal(company?.openingBalance ?? 0).sub(paid._sum.amount ?? 0);
}

export async function recordPayment(data) {
  return prisma.$transaction(async (tx) => {
    const company = await tx.company.findUnique({ where: { id: data.companyId } });
    if (!company) throw new AppError(400, "Company does not exist");
    const amount = new Decimal(data.amount);

    if (data.invoiceId) {
      const invoice = await tx.invoice.findUnique({ where: { id: data.invoiceId } });
      if (!invoice || invoice.companyId !== data.companyId) {
        throw new AppError(400, "That invoice does not belong to this company");
      }
      const changed = await adjustInvoicePaid(tx, data.invoiceId, data.companyId, amount);
      if (changed === 0) {
        const fresh = await tx.invoice.findUnique({ where: { id: data.invoiceId } });
        const due = new Decimal(fresh.totalAmount).sub(fresh.amountPaid);
        throw new AppError(
          400,
          due.lte(0)
            ? `${fresh.invoiceNumber} is already fully paid`
            : `Payment of ${fmt(amount)} is more than the ${fmt(due)} still due on ${fresh.invoiceNumber}`,
        );
      }
    } else {
      // Lock the company row so two opening-balance payments can't both pass the check
      await tx.$queryRaw`SELECT id FROM Company WHERE id = ${data.companyId} FOR UPDATE`;
      const due = await openingBalanceDue(tx, data.companyId);
      if (amount.gt(due)) {
        throw new AppError(
          400,
          due.lte(0)
            ? "This company has no opening balance left to pay. Choose an invoice."
            : `Payment of ${fmt(amount)} is more than the ${fmt(due)} opening balance still due`,
        );
      }
    }

    return tx.payment.create({
      data: { ...data, amount },
      include: { invoice: { select: { id: true, invoiceNumber: true } } },
    });
  });
}

// Deletes a payment entered by mistake and gives the amount back to the invoice
export async function deletePayment(id) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id } });
    if (!payment) throw new AppError(404, "Payment not found");
    if (payment.invoiceId) {
      const changed = await adjustInvoicePaid(tx, payment.invoiceId, payment.companyId, new Decimal(payment.amount).neg());
      if (changed === 0) throw new AppError(409, "Could not update the invoice for this payment");
    }
    await tx.payment.delete({ where: { id } });
  });
}

export { sum };
