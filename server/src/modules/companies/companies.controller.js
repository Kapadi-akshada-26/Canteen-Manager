import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import { Decimal } from "../../lib/money.js";
import { activeWhere } from "../../utils/validators.js";

export async function listCompanies(req, res) {
  const { search, status } = req.valid.query;
  const companies = await prisma.company.findMany({
    where: {
      ...activeWhere(status),
      ...(search && {
        OR: [
          { name: { contains: search } },
          { contactPerson: { contains: search } },
          { phone: { contains: search } },
        ],
      }),
    },
    orderBy: { name: "asc" },
    include: { _count: { select: { orders: true } } },
  });
  res.json({ companies });
}

export async function getCompany(req, res) {
  const { id } = req.valid.params;
  const company = await prisma.company.findUnique({ where: { id } });
  if (!company) throw new AppError(404, "Company not found");

  // Order figures by status, plus delivered orders that are not billed yet
  const [byStatus, unbilled, recentOrders, invoiced, paid] = await Promise.all([
    prisma.order.groupBy({
      by: ["status"],
      where: { companyId: id },
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    prisma.order.aggregate({
      where: { companyId: id, status: "DELIVERED", invoiceId: null },
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    prisma.order.findMany({
      where: { companyId: id },
      orderBy: [{ orderDate: "desc" }, { id: "desc" }],
      take: 10,
      select: { id: true, orderNumber: true, orderDate: true, status: true, totalAmount: true, invoiceId: true },
    }),
    prisma.invoice.aggregate({ where: { companyId: id }, _sum: { totalAmount: true } }),
    prisma.payment.aggregate({ where: { companyId: id }, _sum: { amount: true } }),
  ]);

  // Outstanding = opening balance + invoices - payments
  const outstanding = new Decimal(company.openingBalance)
    .add(invoiced._sum.totalAmount ?? 0)
    .sub(paid._sum.amount ?? 0);

  res.json({
    company,
    stats: {
      ordersByStatus: Object.fromEntries(
        byStatus.map((s) => [s.status, { count: s._count._all, amount: s._sum.totalAmount ?? "0" }]),
      ),
      unbilledDelivered: { count: unbilled._count._all, amount: unbilled._sum.totalAmount ?? "0" },
      outstanding,
    },
    recentOrders,
  });
}

export async function createCompany(req, res) {
  const company = await prisma.company.create({ data: req.valid.body });
  res.status(201).json({ company });
}

export async function updateCompany(req, res) {
  const company = await prisma.company.update({ where: { id: req.valid.params.id }, data: req.valid.body });
  res.json({ company });
}

export async function setCompanyStatus(req, res) {
  const company = await prisma.company.update({
    where: { id: req.valid.params.id },
    data: { isActive: req.valid.body.isActive },
  });
  res.json({ company });
}
