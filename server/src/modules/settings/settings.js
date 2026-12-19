import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { validate } from "../../middleware/validate.js";
import { optionalText } from "../../utils/validators.js";

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const settingsBody = z.object({
  businessName: z.string().trim().min(2, "Business name is required").max(150),
  address: optionalText(1000),
  phone: optionalText(30),
  email: optionalText(191).refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email"),
  gstNumber: optionalText(15)
    .transform((v) => (v ? v.toUpperCase() : null))
    .refine((v) => v === null || GSTIN.test(v), "GST number must be a valid 15-character GSTIN"),
  paymentDetails: optionalText(1000),
  invoiceFooter: optionalText(500),
});

// Returns the single settings row, creating it with defaults the first time
export async function getSettings(db = prisma) {
  return db.businessSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}

const router = Router();

router.get("/", async (_req, res) => {
  res.json({ settings: await getSettings() });
});

router.put("/", validate({ body: settingsBody }), async (req, res) => {
  const settings = await prisma.businessSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...req.valid.body },
    update: req.valid.body,
  });
  res.json({ settings });
});

export default router;
