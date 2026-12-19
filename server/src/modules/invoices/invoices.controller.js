import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import { buildDraft, createInvoice, deleteInvoice } from "./invoices.service.js";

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
        select: { id: true, orderNumber: true, orderDate: true, totalAmount: true },
      },
      payments: { orderBy: [{ paymentDate: "asc" }, { id: "asc" }] },
    },
  });
  if (!invoice) throw new AppError(404, "Invoice not found");
  res.json({ invoice });
}

export async function removeInvoice(req, res) {
  await deleteInvoice(req.valid.params.id);
  res.json({ message: "Invoice deleted. Its orders are unbilled again." });
}
