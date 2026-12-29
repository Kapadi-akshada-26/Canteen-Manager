import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import { buildDraft, createInvoice, deleteInvoice, setDiscount } from "./invoices.service.js";
import { adminName } from "../orders/orderHistory.js";
import { renderBillPdf } from "./pdf/billPdf.js";
import { renderInvoicePdf } from "./pdf/invoicePdf.js";
import { getSettings } from "../settings/settings.js";
import { Decimal } from "../../lib/money.js";

// An order on an invoice with its lines, so every billed amount can be traced back
const billedOrder = {
  id: true,
  orderNumber: true,
  orderDate: true,
  mealSession: true,
  totalAmount: true,
  items: { orderBy: { id: "asc" }, select: { id: true, itemName: true, quantity: true, unitPrice: true, lineTotal: true } },
};

export async function previewInvoice(req, res) {
  const draft = await buildDraft(prisma, req.valid.query);
  const { company, ...rest } = draft;
  res.json({ preview: { ...rest, company: { id: company.id, name: company.name, billingCycle: company.billingCycle } } });
}

export async function postInvoice(req, res) {
  const invoice = await createInvoice(req.valid.body);
  res.status(201).json({ invoice });
}

export async function listInvoices(req, res) {
  const { companyId, status, open, from, to, search, page, pageSize } = req.valid.query;
  const where = {
    ...(companyId && { companyId }),
    ...(status && { status }),
    ...(open && { status: { in: ["UNPAID", "PARTIALLY_PAID"] } }),
    ...((from || to) && { invoiceDate: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
    ...(search && { invoiceNumber: { contains: search } }),
  };

  const [total, invoices, sums] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { company: { select: { id: true, name: true } } },
    }),
    prisma.invoice.aggregate({ where, _sum: { totalAmount: true, amountPaid: true } }),
  ]);

  res.json({
    invoices,
    pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
    totals: { totalAmount: sums._sum.totalAmount ?? "0", amountPaid: sums._sum.amountPaid ?? "0" },
  });
}

export async function getInvoice(req, res) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: req.valid.params.id },
    include: {
      company: true,
      items: { orderBy: { id: "asc" } },
      orders: {
        orderBy: [{ orderDate: "asc" }, { id: "asc" }],
        select: { ...billedOrder, placedAt: true, deliveredAt: true },
      },
      allocations: { orderBy: [{ payment: { paymentDate: "asc" } }, { id: "asc" }], include: { payment: true } },
    },
  });
  if (!invoice) throw new AppError(404, "Invoice not found");
  // Each payment is shown with the part of it that went to this invoice
  const { allocations, ...rest } = invoice;
  res.json({ invoice: { ...rest, payments: allocations.map(({ payment, amount }) => ({ ...payment, paymentTotal: payment.amount, amount })) } });
}

export async function putDiscount(req, res) {
  const invoice = await setDiscount(req.valid.params.id, req.valid.body, await adminName(req));
  res.json({ invoice });
}

export async function removeInvoice(req, res) {
  await deleteInvoice(req.valid.params.id, {
    reason: req.valid.body.reason,
    deletedBy: await adminName(req),
  });
  res.json({ message: "Invoice deleted. Its orders are unbilled again." });
}

// GET /api/invoices/:id/pdf: the invoice as a PDF. ?size=80mm gives the small receipt-printer bill, otherwise A4
export async function invoicePdf(req, res) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: req.valid.params.id },
    include: {
      company: true,
      items: { orderBy: { id: "asc" } },
      orders: { orderBy: [{ orderDate: "asc" }, { id: "asc" }], select: billedOrder },
    },
  });
  if (!invoice) throw new AppError(404, "Invoice not found");

  // Previous balance = everything the company owes apart from this invoice's remaining due
  const [settings, invoiced, paid] = await Promise.all([
    getSettings(),
    prisma.invoice.aggregate({ where: { companyId: invoice.companyId }, _sum: { totalAmount: true } }),
    prisma.payment.aggregate({ where: { companyId: invoice.companyId }, _sum: { amount: true } }),
  ]);
  const outstanding = new Decimal(invoice.company.openingBalance).add(invoiced._sum.totalAmount ?? 0).sub(paid._sum.amount ?? 0);
  const thisDue = new Decimal(invoice.totalAmount).sub(invoice.amountPaid);
  const account = { previousBalance: outstanding.sub(thisDue), totalPayable: outstanding };

  res.setHeader("Content-Type", "application/pdf");
  const small = req.valid.query.size === "80mm";
  res.setHeader("Content-Disposition", `attachment; filename="${invoice.invoiceNumber}${small ? "-bill" : ""}.pdf"`);
  (small ? renderBillPdf : renderInvoicePdf)(res, { invoice, settings, account });
}
