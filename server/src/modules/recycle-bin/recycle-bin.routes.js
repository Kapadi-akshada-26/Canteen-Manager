import bcrypt from "bcryptjs";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../utils/AppError.js";
import { idParam } from "../../utils/validators.js";
import { adminName } from "../orders/orderHistory.js";
import { RECORD_TYPES } from "./bin.js";
import { restoreRecord } from "./restore.js";

// A different secret from the login's, so neither token can be used as the other
const BIN_SECRET = `${env.JWT_SECRET}:recycle-bin`;

const unlockLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  key: (req) => `recycle-bin|${req.admin.id}`,
  skipSuccessful: true,
  message: "Too many wrong passwords. Wait 15 minutes and try again.",
});

const listQuery = z.object({
  type: z.enum(RECORD_TYPES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// The password is asked again, because staff may be using a screen the owner left logged in.
// These errors are 403 and not 401, which would log the user out.
function requireUnlocked(req, _res, next) {
  try {
    const { sub } = jwt.verify(req.headers["x-recycle-bin-token"] ?? "", BIN_SECRET);
    if (Number(sub) !== req.admin.id) throw new Error("another login");
    next();
  } catch {
    next(new AppError(403, "Enter the owner password to open the recycle bin"));
  }
}

const router = Router();

router.post("/unlock", unlockLimit, validate({ body: z.object({ password: z.string().min(1, "Enter your password") }) }), async (req, res) => {
  const admin = await prisma.admin.findUnique({ where: { id: req.admin.id } });
  if (!admin || !(await bcrypt.compare(req.valid.body.password, admin.passwordHash))) throw new AppError(403, "Wrong password");
  res.json({ token: jwt.sign({ sub: String(admin.id) }, BIN_SECRET, { expiresIn: "15m" }) });
});

router.get("/", requireUnlocked, validate({ query: listQuery }), async (req, res) => {
  const { type, page, pageSize } = req.valid.query;
  const where = type ? { type } : {};
  const [total, records] = await Promise.all([
    prisma.deletedRecord.count({ where }),
    prisma.deletedRecord.findMany({
      where,
      orderBy: { id: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      omit: { data: true },
    }),
  ]);
  res.json({ records, pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) } });
});

router.post("/:id/restore", requireUnlocked, validate({ params: idParam }), async (req, res) => {
  const { label } = await restoreRecord(req.valid.params.id, await adminName(req));
  res.json({ message: `${label} restored` });
});

export default router;
