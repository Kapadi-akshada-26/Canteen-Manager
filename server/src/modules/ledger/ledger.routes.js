import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { idParam } from "../../utils/validators.js";
import { getLedger } from "./ledger.service.js";
import { openingBalanceDue } from "../payments/payments.service.js";
import { prisma } from "../../lib/prisma.js";

const router = Router();

// GET /api/companies/:id/ledger
router.get("/:id/ledger", validate({ params: idParam }), async (req, res) => {
  res.json({ ledger: await getLedger(req.valid.params.id) });
});

// GET /api/companies/:id/payables: what can be paid now (open invoices and opening balance due)
router.get("/:id/payables", validate({ params: idParam }), async (req, res) => {
  const companyId = req.valid.params.id;
  const [invoices, openingDue] = await Promise.all([
    prisma.invoice.findMany({
      where: { companyId, status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
      orderBy: [{ invoiceDate: "asc" }, { id: "asc" }],
      select: { id: true, invoiceNumber: true, invoiceDate: true, totalAmount: true, amountPaid: true, status: true },
    }),
    openingBalanceDue(prisma, companyId),
  ]);
  res.json({ invoices, openingBalanceDue: openingDue });
});

export default router;
