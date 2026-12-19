import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import authRoutes from "../modules/auth/auth.routes.js";
import companyRoutes from "../modules/companies/companies.routes.js";
import foodItemRoutes from "../modules/food-items/food-items.routes.js";
import orderRoutes from "../modules/orders/orders.routes.js";
import invoiceRoutes from "../modules/invoices/invoices.routes.js";
import paymentRoutes from "../modules/payments/payments.routes.js";
import ledgerRoutes from "../modules/ledger/ledger.routes.js";

const router = Router();

// Public: confirms the API is up and can reach MySQL
router.get("/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: "ok", database: "connected", time: new Date().toISOString() });
});

router.use("/auth", authRoutes);

// Everything below requires a logged-in admin
router.use("/companies", requireAuth, companyRoutes, ledgerRoutes);
router.use("/food-items", requireAuth, foodItemRoutes);
router.use("/orders", requireAuth, orderRoutes);
router.use("/invoices", requireAuth, invoiceRoutes);
router.use("/payments", requireAuth, paymentRoutes);
// Reports are added here in a later milestone

export default router;
