import { prisma } from "../../lib/prisma.js";
import { Decimal, sum } from "../../lib/money.js";
import { AppError } from "../../utils/AppError.js";
import { paymentInclude, presentPayment } from "../payments/payments.service.js";

const METHOD_LABEL = { CASH: "Cash", UPI: "UPI", BANK_TRANSFER: "Bank transfer", CHEQUE: "Cheque", OTHER: "Other" };

// "Payment for INV-2026-0001, INV-2026-0002" or "Payment against opening balance"
function paidFor(p) {
  const invoices = p.allocations.filter((a) => a.invoice).map((a) => a.invoice.invoiceNumber);
  if (invoices.length === 0) return "Payment against opening balance";
  return `Payment for ${invoices.join(", ")}${invoices.length < p.allocations.length ? " and opening balance" : ""}`;
}

/**
 * A company's account: opening balance, then invoices (amount owed goes up) and
 * payments (goes down) in date order, with a running balance.
 */
export async function getLedger(companyId) {
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) throw new AppError(404, "Company not found");

  const [invoices, payments, unbilled] = await Promise.all([
    prisma.invoice.findMany({ where: { companyId }, orderBy: [{ invoiceDate: "asc" }, { id: "asc" }] }),
    prisma.payment.findMany({
      where: { companyId },
      orderBy: [{ paymentDate: "asc" }, { id: "asc" }],
      include: paymentInclude,
    }),
    prisma.order.aggregate({
      where: { companyId, status: "DELIVERED", invoiceId: null },
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
  ]);

  const events = [
    ...invoices.map((i) => ({
      type: "INVOICE",
      id: i.id,
      date: i.invoiceDate,
      createdAt: i.createdAt,
      reference: i.invoiceNumber,
      description: `Invoice for ${i.periodStart.toISOString().slice(0, 10)} to ${i.periodEnd.toISOString().slice(0, 10)}`,
      debit: new Decimal(i.totalAmount),
      credit: new Decimal(0),
      status: i.status,
    })),
    ...payments.map((p) => ({
      type: "PAYMENT",
      id: p.id,
      date: p.paymentDate,
      createdAt: p.createdAt,
      reference: p.reference,
      description: `${paidFor(p)} (${METHOD_LABEL[p.method]})`,
      debit: new Decimal(0),
      credit: new Decimal(p.amount),
      invoiceId: presentPayment(p).invoice?.id ?? null,
    })),
  ].sort((a, b) => a.date - b.date || (a.type === b.type ? a.createdAt - b.createdAt : a.type === "INVOICE" ? -1 : 1));

  let balance = new Decimal(company.openingBalance);
  const entries = events.map((e) => {
    balance = balance.add(e.debit).sub(e.credit);
    return { ...e, balance };
  });

  const totalInvoiced = sum(invoices.map((i) => i.totalAmount));
  const totalPaid = sum(payments.map((p) => p.amount));

  return {
    company: { id: company.id, name: company.name },
    summary: {
      openingBalance: company.openingBalance,
      totalInvoiced,
      totalPaid,
      outstanding: new Decimal(company.openingBalance).add(totalInvoiced).sub(totalPaid),
      unbilledDelivered: { count: unbilled._count._all, amount: unbilled._sum.totalAmount ?? new Decimal(0) },
    },
    entries,
  };
}
