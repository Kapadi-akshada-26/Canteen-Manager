import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { validate } from "../../middleware/validate.js";
import { addDays, businessToday } from "../../utils/dates.js";
import { clockTime, dateOnly, idParam, itemLines, MEAL_SESSIONS, optionalText } from "../../utils/validators.js";
import { createSchedule, generateOrders, present, scheduleInclude, setScheduleStatus, updateSchedule } from "./schedules.service.js";

const companyId = z.coerce.number().int().positive({ error: "Choose a company" });

const scheduleBody = z
  .object({
    companyId,
    mealSession: z.enum(MEAL_SESSIONS, { error: "Choose a meal" }),
    weekdays: z
      .array(z.coerce.number().int().min(1).max(7))
      .min(1, "Choose at least one day")
      .transform((days) => [...new Set(days)]),
    startDate: dateOnly,
    endDate: z.union([z.literal("").transform(() => null), dateOnly]).nullish().transform((v) => v ?? null),
    requestedDeliveryTime: clockTime,
    notes: optionalText(1000),
    autoGenerate: z.boolean().default(true),
    items: itemLines,
  })
  .refine((v) => !v.endDate || v.startDate <= v.endDate, { message: "The end date must be on or after the start date", path: ["endDate"] });

const listQuery = z.object({
  companyId: companyId.optional(),
  status: z.enum(["ACTIVE", "PAUSED", "CANCELLED"]).optional(),
});

const generateBody = z.object({
  date: dateOnly.refine((d) => d <= addDays(businessToday(), 31), "Choose a date within the next 31 days"),
  companyId: companyId.optional(),
});

// If the schedule already applies today, create today's order now instead of waiting for the next run
async function todayFor(schedule) {
  const { created } = await generateOrders(businessToday(), { onlyAutomatic: true, companyId: schedule.companyId });
  return created;
}

const router = Router();

router.get("/", validate({ query: listQuery }), async (req, res) => {
  const { companyId: forCompany, status } = req.valid.query;
  const schedules = await prisma.recurringOrderSchedule.findMany({
    where: { ...(forCompany && { companyId: forCompany }), ...(status && { status }) },
    orderBy: [{ companyId: "asc" }, { mealSession: "asc" }, { id: "asc" }],
    include: scheduleInclude,
  });
  res.json({ schedules: schedules.map(present) });
});

router.post("/", validate({ body: scheduleBody }), async (req, res) => {
  const schedule = await createSchedule(req.valid.body);
  res.status(201).json({ schedule: present(schedule), generated: await todayFor(schedule) });
});

// Creates the orders due on one date, including for schedules that are not automatic
router.post("/generate", validate({ body: generateBody }), async (req, res) => {
  res.json(await generateOrders(req.valid.body.date, { companyId: req.valid.body.companyId }));
});

router.put("/:id", validate({ params: idParam, body: scheduleBody }), async (req, res) => {
  const schedule = await updateSchedule(req.valid.params.id, req.valid.body);
  res.json({ schedule: present(schedule), generated: await todayFor(schedule) });
});

router.patch("/:id/status", validate({ params: idParam, body: z.object({ status: z.enum(["ACTIVE", "PAUSED", "CANCELLED"]) }) }), async (req, res) => {
  const schedule = await setScheduleStatus(req.valid.params.id, req.valid.body.status);
  res.json({ schedule: present(schedule), generated: await todayFor(schedule) });
});

export default router;
