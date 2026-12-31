import express, { Router } from "express";
import writeExcelFile from "write-excel-file/node";
import { z } from "zod";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../utils/AppError.js";
import { businessToday, toISODate } from "../../utils/dates.js";
import { clockTime, dateOnly, MEAL_LABEL, MEAL_SESSIONS } from "../../utils/validators.js";
import { adminName } from "../orders/orderHistory.js";
import { deliverDay, getSheet, saveColumns, saveSheet } from "./daily-sheet.service.js";
import { readDailySheet } from "./readSheet.js";

const id = z.coerce.number().int().positive();
const meal = z.enum(MEAL_SESSIONS, { error: "Choose a meal" });
const unique = (list, key) => new Set(list.map(key)).size === list.length;

const dayQuery = z.object({ date: dateOnly });

const columnsBody = z.object({
  columns: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Enter a column name").max(100),
        foodItemId: z.coerce.number({ error: "Choose a menu item" }).int().positive("Choose a menu item"),
        mealSession: meal,
      }),
    )
    .max(60)
    .refine((c) => unique(c, (x) => x.name.toLowerCase()), "Two columns have the same name")
    .refine((c) => unique(c, (x) => `${x.foodItemId}|${x.mealSession}`), "Two columns have the same item and meal"),
});

const sheetBody = z.object({
  date: dateOnly,
  entries: z
    .array(
      z.object({
        companyId: id,
        mealSession: meal,
        requestedDeliveryTime: z.union([z.undefined(), clockTime]).optional(), // left out = don't change it
        items: z
          .array(z.object({ foodItemId: id, quantity: z.coerce.number().int("Quantities must be whole numbers").min(0).max(100000) }))
          .max(60)
          .refine((i) => unique(i, (x) => x.foodItemId), "An item appears twice"),
      }),
    )
    .min(1, "Nothing has changed")
    .max(1000)
    .refine((e) => unique(e, (x) => `${x.companyId}|${x.mealSession}`), "A company's meal appears twice"),
});

const router = Router();

router.get("/", validate({ query: dayQuery }), async (req, res) => {
  const { date } = req.valid.query;
  res.json({ date: toISODate(date), ...(await getSheet(date)) });
});

router.put("/columns", validate({ body: columnsBody }), async (req, res) => {
  res.json({ columns: await saveColumns(req.valid.body.columns) });
});

// Reads an uploaded .xlsx file. It only returns what is in it; POST / saves.
router.post("/read", express.raw({ type: () => true, limit: "5mb" }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new AppError(400, "Choose an Excel file");
  res.json(await readDailySheet(req.body));
});

router.post("/", validate({ body: sheetBody }), async (req, res) => {
  const { date, entries } = req.valid.body;
  res.json(await saveSheet(date, entries, await adminName(req)));
});

router.post("/deliver", validate({ body: dayQuery }), async (req, res) => {
  const { date } = req.valid.body;
  if (date > businessToday()) throw new AppError(400, "Orders for a future day can't be marked delivered yet");
  res.json(await deliverDay(date, await adminName(req)));
});

// The day's sheet as an Excel file that can be filled in and uploaded again
router.get("/excel", validate({ query: dayQuery }), async (req, res) => {
  const { date } = req.valid.query;
  const { columns, companies, orders } = await getSheet(date);
  const meals = MEAL_SESSIONS.filter((m) => columns.some((c) => c.mealSession === m));
  const heading = (value) => ({ value, fontWeight: "bold" });
  const ordersOf = (company, m) => orders.filter((o) => o.companyId === company.id && o.mealSession === m);

  const data = [
    [heading("Company Name"), ...columns.map((c) => heading(c.name)), ...meals.map((m) => heading(`${MEAL_LABEL[m]} time`))],
    ...companies.map((company) => [
      { type: String, value: company.name },
      ...columns.map((c) => {
        const quantity = ordersOf(company, c.mealSession)
          .flatMap((o) => o.items)
          .filter((i) => i.foodItemId === c.foodItemId)
          .reduce((sum, i) => sum + i.quantity, 0);
        return quantity ? { type: Number, value: quantity } : null;
      }),
      ...meals.map((m) => {
        const time = ordersOf(company, m).find((o) => o.requestedDeliveryTime)?.requestedDeliveryTime;
        return time ? { type: String, value: time } : null;
      }),
    ]),
  ];
  const file = await writeExcelFile([
    { sheet: "Daily sheet", data, columns: [{ width: 32 }, ...columns.map((c) => ({ width: Math.max(10, c.name.length + 3) })), ...meals.map(() => ({ width: 20 }))], stickyRowsCount: 1, stickyColumnsCount: 1 },
  ]).toBuffer();
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="Daily-sheet-${toISODate(date)}.xlsx"`);
  res.send(file);
});

export default router;
