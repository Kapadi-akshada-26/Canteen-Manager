import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import authRoutes from "../modules/auth/auth.routes.js";

const router = Router();

// Public: confirms the API is up and can reach MySQL
router.get("/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: "ok", database: "connected", time: new Date().toISOString() });
});

router.use("/auth", authRoutes);

// Business modules (companies, menu, orders, billing, payments, reports) are added here, behind requireAuth.

export default router;
