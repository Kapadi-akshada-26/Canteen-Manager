// Company rates and the daily sheet
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import writeExcelFile from "write-excel-file/node";
import { startApi, uid } from "./helpers.js";
import { readDailySheet, readTime } from "../src/modules/daily-sheet/readSheet.js";

let api, a, b, tea, lunch;
const sfx = uid();
const DAY = "2026-05-04";
const ok = (r) => (assert.ok(r.status < 300, JSON.stringify(r.body)), r.body);
const newCompany = async (name) => ok(await api.call("POST", "/companies", { name: `${name} ${sfx}`, contactPerson: "A B", phone: "9999999999" })).company;
const setRate = (company, foodItemId, price) => api.call("PUT", `/companies/${company.id}/rates`, { rates: [{ foodItemId, price }] });
const save = (date, ...entries) => api.call("POST", "/daily-sheet", { date, entries });
const entry = (company, mealSession, quantities, more = {}) => ({ companyId: company.id, mealSession, items: quantities.map(([f, quantity]) => ({ foodItemId: f.id, quantity })), ...more });
const ordersOn = async (date, company) => ok(await api.call("GET", `/daily-sheet?date=${date}`)).orders.filter((o) => o.companyId === company.id);
const order = async (id) => ok(await api.call("GET", `/orders/${id}`)).order;

before(async () => {
  api = await startApi();
  await api.login();
  a = await newCompany("Sheet A");
  b = await newCompany("Sheet B");
  tea = ok(await api.call("POST", "/food-items", { name: `Sheet tea ${sfx}`, category: "TEA", price: 10 })).item;
  lunch = ok(await api.call("POST", "/food-items", { name: `Sheet lunch ${sfx}`, category: "LUNCH", price: 80 })).item;
});
after(() => api.close());

test("a company's own rate is used for new orders only, and only for that company", async () => {
  const body = (c) => ({ companyId: c.id, orderDate: "2026-05-01", mealSession: "LUNCH", items: [{ foodItemId: lunch.id, quantity: 2 }] });
  const old = ok(await api.call("POST", "/orders", body(a))).order;
  ok(await setRate(a, lunch.id, 72.5));
  const fresh = ok(await api.call("POST", "/orders", body(a))).order;
  const other = ok(await api.call("POST", "/orders", body(b))).order;
  assert.deepEqual([old.totalAmount, fresh.totalAmount, other.totalAmount], ["160", "145", "160"]);

  const edit = (o, c, quantity) => api.call("PUT", `/orders/${o.id}`, { ...body(c), items: [{ foodItemId: lunch.id, quantity }] });
  assert.equal(ok(await edit(old, a, 3)).order.totalAmount, "240", "an edited order keeps its price");
  assert.equal(ok(await edit(other, a, 2)).order.totalAmount, "145", "an order moved to another company takes that company's rate");

  assert.equal((await setRate(a, lunch.id, -1)).status, 400);
  assert.equal((await api.call("GET", "/companies/99999999/rates")).status, 404);
  const { items } = ok(await setRate(a, lunch.id, null));
  assert.equal(items.find((i) => i.id === lunch.id).companyPrice, null);
  ok(await setRate(a, lunch.id, 72.5));
});

test("a deleted company comes back with its rates", async () => {
  const c = await newCompany("Rates back");
  ok(await setRate(c, tea.id, 8));
  ok(await api.call("DELETE", `/companies/${c.id}`, {}));
  const row = await api.prisma.deletedRecord.findFirst({ where: { type: "COMPANY", recordId: c.id } });
  const { restoreRecord } = await import("../src/modules/recycle-bin/restore.js");
  await restoreRecord(row.id, "Test");
  assert.equal(ok(await api.call("GET", `/companies/${c.id}/rates`)).items.find((i) => i.id === tea.id).companyPrice, "8");
});

test("one save makes an order per company and meal, and saving again changes them", async () => {
  let r = ok(await save(DAY, entry(a, "BREAKFAST", [[tea, 40]]), entry(a, "LUNCH", [[lunch, 25]], { requestedDeliveryTime: "13:00" }), entry(b, "LUNCH", [[lunch, 10]])));
  assert.deepEqual(r, { created: 3, updated: 0, failed: [] });
  const [, l] = await ordersOn(DAY, a);
  assert.equal(l.requestedDeliveryTime, "13:00");
  assert.equal((await order(l.id)).totalAmount, "1812.5");

  r = ok(await save(DAY, entry(a, "LUNCH", [[lunch, 30], [tea, 5]])));
  assert.deepEqual(r, { created: 0, updated: 1, failed: [] });
  const now = await order(l.id);
  assert.deepEqual([now.requestedDeliveryTime, now.items.length, now.totalAmount], ["13:00", 2, "2225"]);

  ok(await save(DAY, entry(a, "LUNCH", [[tea, 0]])));
  assert.deepEqual((await order(l.id)).items.map((i) => i.quantity), [30], "zero takes an item off, the rest stays");
});

test("a problem with one company does not stop the others", async () => {
  const [bl] = await ordersOn(DAY, b);
  ok(await api.call("PATCH", `/orders/${bl.id}/status`, { status: "DELIVERED" }));
  ok(await api.call("POST", "/invoices", { companyId: b.id, periodStart: DAY, periodEnd: DAY, invoiceDate: DAY }));
  const r = ok(await save(DAY, entry(b, "LUNCH", [[lunch, 99]]), entry(a, "LUNCH", [[lunch, 0]]), entry(b, "DINNER", [[lunch, 7]])));
  assert.equal(r.created, 1);
  assert.deepEqual(r.failed.map((f) => f.message.replace(/ORD-\d+-\d+/, "ORD")), [
    `Sheet B ${sfx}, Lunch: This order is already billed and locked`,
    `Sheet A ${sfx}, Lunch: Nothing would be left on ORD. Cancel that order instead.`,
  ]);
  assert.equal((await order(bl.id)).items[0].quantity, 10);
});

test("saving the same sheet twice at once makes one order", async () => {
  const day = "2026-05-05";
  const results = await Promise.all([1, 2, 3, 4].map(() => save(day, entry(a, "LUNCH", [[lunch, 12]]))));
  results.forEach(ok);
  const orders = await ordersOn(day, a);
  assert.equal(orders.length, 1);
  assert.equal(orders[0].items[0].quantity, 12);
});

test("a whole day is marked delivered, except what was not delivered", async () => {
  const day = "2026-05-06";
  ok(await save(day, entry(a, "BREAKFAST", [[tea, 5]]), entry(a, "LUNCH", [[lunch, 5]]), entry(b, "LUNCH", [[lunch, 5]])));
  const [missed] = await ordersOn(day, b);
  ok(await api.call("PATCH", `/orders/${missed.id}/delivery`, { deliveryStatus: "UNDELIVERED" }));
  assert.deepEqual(ok(await api.call("POST", "/daily-sheet/deliver", { date: day })), { delivered: 2, failed: [] });
  assert.ok((await ordersOn(day, a)).every((o) => o.status === "DELIVERED"));
  assert.equal((await order(missed.id)).status, "PENDING");
  assert.equal((await api.call("POST", "/daily-sheet/deliver", { date: "2099-01-01" })).status, 400);
});

test("columns are saved once each and must be different", async () => {
  const col = (name, f, mealSession) => ({ name, foodItemId: f.id, mealSession });
  const put = (...columns) => api.call("PUT", "/daily-sheet/columns", { columns });
  const { columns } = ok(await put(col("Tea", tea, "BREAKFAST"), col("eve tea", tea, "EVENING_SNACKS"), col("lunch", lunch, "LUNCH")));
  assert.deepEqual(columns.map((c) => c.name), ["Tea", "eve tea", "lunch"]);
  assert.equal((await put(col("Tea", tea, "LUNCH"), col("tea ", tea, "DINNER"))).status, 400);
  assert.equal((await put(col("x", tea, "LUNCH"), col("y", tea, "LUNCH"))).status, 400);
  assert.equal((await put({ name: "x", foodItemId: 99999999, mealSession: "LUNCH" })).status, 400);

  // The downloaded sheet can be uploaded as it is
  const file = await api.call("GET", `/daily-sheet/excel?date=${DAY}`, undefined, { raw: true });
  const read = await readDailySheet(Buffer.from(await file.arrayBuffer()));
  assert.deepEqual(read.columns, ["Tea", "eve tea", "lunch"]);
  assert.deepEqual(read.issues, []);
  assert.deepEqual(read.rows.find((r) => r.company === a.name), { company: a.name, quantities: { Tea: 40, lunch: 30 }, times: { Lunch: "13:00" } });
});

test("an Excel file laid out by hand is read, and mistakes in it are named", async () => {
  const text = (value) => value && { type: String, value };
  const file = await writeExcelFile([
    {
      sheet: "Sheet1",
      data: [
        [text("My canteen")],
        ["Company Name", null, "Tea", "lunch", "Lunch timing"].map(text),
        [text("Sweta  print pack"), null, { type: Number, value: 40 }, text("1,200"), text("1:15 pm")],
        [text("pure mech"), null, text("ten"), { type: Number, value: 2.5 }, text("soon")],
        [text("PURE MECH"), null, { type: Number, value: 3 }],
        [null, null, { type: Number, value: 9 }],
        [text("Total"), null, { type: Number, value: 52 }],
      ],
    },
  ]).toBuffer();
  const res = await fetch(`${api.base}/daily-sheet/read`, { method: "POST", headers: { authorization: `Bearer ${api.token()}` }, body: file });
  const read = await res.json();
  assert.equal(res.status, 200, JSON.stringify(read));
  assert.deepEqual(read.columns, ["Tea", "lunch"]);
  assert.deepEqual(read.rows, [
    { company: "Sweta print pack", quantities: { Tea: 40, lunch: 1200 }, times: { Lunch: "13:15" } },
    { company: "pure mech", quantities: {}, times: {} },
  ]);
  assert.equal(read.issues.length, 5);

  await assert.rejects(readDailySheet(Buffer.from("not an excel file")), /could not be read/);
  assert.deepEqual([0.5625, "13.30", "12:05 AM", "7 pm", "25:00", "7"].map(readTime), ["13:30", "13:30", "00:05", "19:00", null, null]);
});

test("an order changed while it is being billed is billed at its new amount", async () => {
  for (let i = 1; i <= 8; i++) {
    const day = `2026-04-${String(i).padStart(2, "0")}`;
    ok(await save(day, entry(b, "LUNCH", [[lunch, 10]])));
    ok(await api.call("POST", "/daily-sheet/deliver", { date: day }));
    const [o] = await ordersOn(day, b);
    const [, billed] = await Promise.all([
      save(day, entry(b, "LUNCH", [[lunch, 11]])),
      api.call("POST", "/invoices", { companyId: b.id, periodStart: day, periodEnd: day, invoiceDate: day }),
    ]);
    if (billed.status === 201) assert.equal(billed.body.invoice.subtotal, (await order(o.id)).totalAmount);
  }
});
