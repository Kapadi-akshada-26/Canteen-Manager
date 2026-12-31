import { Router } from "express";
import { z } from "zod";
import { validate } from "../../middleware/validate.js";
import { dateOnly } from "../../utils/validators.js";
import * as r from "./reports.service.js";

const range = z
  .object({ from: dateOnly, to: dateOnly, groupBy: z.enum(["day", "week", "month"]).default("day") })
  .refine((v) => v.from <= v.to, { message: "From must be on or before To", path: ["to"] });

const router = Router();

// One call returns every report for the chosen range
router.get("/", validate({ query: range }), async (req, res) => {
  const { from, to, groupBy } = req.valid.query;
  const [sales, companies, items, outstanding, collected] = await Promise.all([
    r.salesOverTime(from, to, groupBy),
    r.companyRevenue(from, to),
    r.itemProfit(from, to),
    r.outstandingByCompany(),
    r.collections(from, to),
  ]);
  res.json({ sales, companies, items, outstanding, collections: collected });
});

export default router;
