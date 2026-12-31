import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import authRoutes from "../modules/auth/auth.routes.js";
import companyRoutes from "../modules/companies/companies.routes.js";
import companyHistoryRoutes from "../modules/companies/history.routes.js";
import rateRoutes from "../modules/companies/rates.routes.js";
import customerRoutes from "../modules/customers/customers.routes.js";
import dailySheetRoutes from "../modules/daily-sheet/daily-sheet.routes.js";
import exportRoutes from "../modules/export/export.routes.js";
import foodItemRoutes from "../modules/food-items/food-items.routes.js";
import menuImageRoutes from "../modules/food-items/menuImages.js";
import orderRoutes from "../modules/orders/orders.routes.js";
import invoiceRoutes from "../modules/invoices/invoices.routes.js";
import paymentRoutes from "../modules/payments/payments.routes.js";
import ledgerRoutes from "../modules/ledger/ledger.routes.js";
import scheduleRoutes from "../modules/schedules/schedules.routes.js";
import closureRoutes from "../modules/closures/closures.routes.js";
import recycleBinRoutes from "../modules/recycle-bin/recycle-bin.routes.js";
import settingsRoutes from "../modules/settings/settings.js";
import dashboardRoutes from "../modules/dashboard/dashboard.routes.js";
import reportRoutes from "../modules/reports/reports.routes.js";

const router = Router();

// Public: confirms the API is up and can reach MySQL
router.get("/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: "ok", database: "connected", time: new Date().toISOString() });
});

router.use("/auth", authRoutes);
router.use("/menu-images", menuImageRoutes);

// Everything below requires a logged-in admin
router.use("/companies", requireAuth, companyRoutes, companyHistoryRoutes, ledgerRoutes, rateRoutes);
router.use("/food-items", requireAuth, foodItemRoutes);
router.use("/customers", requireAuth, customerRoutes);
router.use("/daily-sheet", requireAuth, dailySheetRoutes);
router.use("/orders", requireAuth, orderRoutes);
router.use("/invoices", requireAuth, invoiceRoutes);
router.use("/payments", requireAuth, paymentRoutes);
router.use("/schedules", requireAuth, scheduleRoutes);
router.use("/closures", requireAuth, closureRoutes);
router.use("/recycle-bin", requireAuth, recycleBinRoutes);
router.use("/export", requireAuth, exportRoutes);
router.use("/settings", requireAuth, settingsRoutes);
router.use("/dashboard", requireAuth, dashboardRoutes);
router.use("/reports", requireAuth, reportRoutes);

export default router;
