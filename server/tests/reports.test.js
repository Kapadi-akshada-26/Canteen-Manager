import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApi, uid } from "./helpers.js";

// Uses March 2025 so no other test file has data in the same dates
let api, co, item;
const sfx = uid();

before(async () => {
  api = await startApi();
  await api.login();
  co = (await api.call("POST", "/companies", { name: `Reports Co ${sfx}`, contactPerson: "R C", phone: "7777777777" })).body.company;
  item = (await api.call("POST", "/food-items", { name: `Poha ${sfx}`, category: "BREAKFAST", price: 25 })).body.item;
  const mk = async (date, qty, status) => {
    const o = (await api.call("POST", "/orders", { companyId: co.id, orderDate: date, mealSession: "LUNCH", items: [{ foodItemId: item.id, quantity: qty }] })).body.order;
    await api.call("PATCH", `/orders/${o.id}/status`, { status });
  };
  await mk("2025-03-03", 4, "DELIVERED"); // 100, week of Mon 3 Mar
  await mk("2025-03-05", 2, "DELIVERED"); // 50, same week
  await mk("2025-03-04", 40, "CANCELLED"); // never counted
  await mk("2025-03-12", 8, "DELIVERED"); // 200, week of Mon 10 Mar
  const inv = (await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2025-03-01", periodEnd: "2025-03-31", invoiceDate: "2025-03-31" })).body.invoice;
  await api.call("POST", "/payments", { companyId: co.id, invoiceId: inv.id, amount: 100, paymentDate: "2025-03-31", method: "UPI" });
});
after(() => api.close());

const report = (groupBy) => api.call("GET", `/reports?from=2025-03-01&to=2025-03-31&groupBy=${groupBy}`);
const total = (rows) => rows.reduce((s, r) => s + Number(r.amount), 0);

test("sales by day fill every day and add up to delivered orders only", async () => {
  const r = await report("day");
  assert.equal(r.status, 200);
  assert.equal(r.body.sales.length, 31);
  assert.equal(total(r.body.sales), 350);
  assert.equal(r.body.sales.find((s) => s.period === "2025-03-04").amount, "0", "cancelled order not counted");
});

test("week and month grouping give the same total", async () => {
  const week = (await report("week")).body.sales;
  assert.equal(week[0].period, "2025-02-24", "weeks start on Monday");
  assert.equal(week.find((w) => w.period === "2025-03-03").amount, "150");
  assert.equal(week.find((w) => w.period === "2025-03-10").amount, "200");
  assert.equal(total(week), 350);
  const month = (await report("month")).body.sales;
  assert.deepEqual(month.map((m) => [m.period, m.amount, m.orders]), [["2025-03-01", "350", 3]]);
});

test("company revenue, top items and collections", async () => {
  const r = (await report("day")).body;
  assert.deepEqual(r.companies.map((c) => [c.name, c.amount, c.orders]), [[co.name, "350", 3]]);
  assert.deepEqual(r.items.map((i) => [i.name, i.quantity, i.amount]), [[item.name, 14, "350"]]);
  assert.deepEqual(r.collections.byMonth.map((m) => [m.period, m.amount]), [["2025-03-01", "100"]]);
  assert.deepEqual(r.collections.byMethod.map((m) => [m.method, m.amount]), [["UPI", "100"]]);
  assert.ok(r.outstanding.some((o) => o.companyId === co.id && o.outstanding === "250"));
});

test("reports reject a backwards date range", async () => {
  const r = await api.call("GET", "/reports?from=2025-03-31&to=2025-03-01");
  assert.equal(r.status, 400);
});

test("dashboard returns 30 days of sales ending today (India time)", async () => {
  const r = await api.call("GET", "/dashboard");
  assert.equal(r.status, 200);
  const todayIST = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  assert.equal(r.body.today, todayIST);
  assert.equal(r.body.last30Days.length, 30);
  assert.equal(r.body.last30Days.at(-1).date, todayIST);
  assert.ok(Number(r.body.totalOutstanding) >= 250);
});

test("business settings: defaults, validation and save", async () => {
  let r = await api.call("GET", "/settings");
  assert.equal(r.status, 200);
  assert.ok(r.body.settings.businessName);

  r = await api.call("PUT", "/settings", { businessName: "MealFlow Kitchen", gstNumber: "1234" });
  assert.equal(r.status, 400);

  r = await api.call("PUT", "/settings", {
    businessName: "MealFlow Kitchen", address: "Plot 12, Satpur MIDC, Nashik", phone: "0253 2350000",
    email: "", gstNumber: "27abcde1234f1z5", paymentDetails: "UPI: mealflow@upi", invoiceFooter: "",
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.settings.gstNumber, "27ABCDE1234F1Z5");
  assert.equal(r.body.settings.email, null);
  r = await api.call("GET", "/settings");
  assert.equal(r.body.settings.businessName, "MealFlow Kitchen");
});

test("dashboard cards: today's open orders, menu picks, top companies and invoice summary", async () => {
  const todayIST = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  const o = (await api.call("POST", "/orders", { companyId: co.id, orderDate: todayIST, mealSession: "LUNCH", items: [{ foodItemId: item.id, quantity: 2 }] })).body.order;
  const r = await api.call("GET", "/dashboard");
  assert.equal(r.status, 200);
  const q = r.body.queue.orders.find((x) => x.id === o.id);
  assert.ok(q, "today's pending order is in the queue");
  assert.equal(q.company.name, co.name);
  assert.equal(q.itemCount, 1);
  assert.ok(r.body.queue.count >= 1);

  assert.ok(r.body.menuPicks.length >= 1 && r.body.menuPicks.length <= 3);
  assert.ok(r.body.menuPicks.every((m) => m.price && m.category));
  assert.ok(Array.isArray(r.body.topCompanies));
  assert.ok(r.body.invoiceSummary.latest.length >= 1);
  const m = r.body.invoiceSummary.month;
  assert.equal(Number(m.total) - Number(m.paid), Number(m.due));

  await api.call("PATCH", `/orders/${o.id}/status`, { status: "CANCELLED" });
  const after = await api.call("GET", "/dashboard");
  assert.ok(!after.body.queue.orders.some((x) => x.id === o.id), "cancelled orders leave the queue");
});

test("profit uses the cost each order had, and is left empty when no cost is known", async () => {
  const lunch = (await api.call("POST", "/food-items", { name: `Thali ${sfx}`, category: "LUNCH", price: 80 })).body.item;
  assert.equal(lunch.costPrice, null);
  const setCost = (costPrice) => api.call("PUT", `/food-items/${lunch.id}`, { name: lunch.name, category: "LUNCH", price: 80, costPrice });
  const sell = async (quantity) => {
    const o = (await api.call("POST", "/orders", { companyId: co.id, orderDate: "2025-04-10", mealSession: "LUNCH", items: [{ foodItemId: lunch.id, quantity }] })).body.order;
    await api.call("PATCH", `/orders/${o.id}/status`, { status: "DELIVERED" });
    return o;
  };
  const row = async () => {
    const i = (await api.call("GET", "/reports?from=2025-04-10&to=2025-04-10")).body.items.find((x) => x.foodItemId === lunch.id);
    return [i.quantity, i.amount, i.cost, i.profit];
  };

  await sell(10);
  assert.deepEqual(await row(), [10, "800", null, null]);
  await setCost(50.5);
  assert.deepEqual(await row(), [10, "800", "505", "295"], "a cost entered later counts for earlier orders");

  const second = await sell(2); // 160, cost 101
  await setCost(90);
  await api.call("PUT", `/orders/${second.id}`, { companyId: co.id, orderDate: "2025-04-10", mealSession: "LUNCH", items: [{ foodItemId: lunch.id, quantity: 4 }], reason: "More people" });
  const [quantity, amount, cost, profit] = await row();
  assert.deepEqual([quantity, amount, cost, profit], [14, "1120", "707", "413"], "a new cost never changes earlier orders");
  assert.equal((await setCost(-1)).status, 400);
});
