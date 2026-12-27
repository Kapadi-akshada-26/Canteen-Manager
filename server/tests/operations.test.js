// Meal sessions, order times, change history, recurring schedules, closures, company history and split payments
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApi, uid } from "./helpers.js";

let api, a, b, poha, meal, tea;
const sfx = uid();
const company = async (name, extra = {}) =>
  (await api.call("POST", "/companies", { name: `${name} ${sfx}`, contactPerson: "A B", phone: "9999999999", ...extra })).body.company;
const food = async (name, category, price) =>
  (await api.call("POST", "/food-items", { name: `${name} ${sfx}`, category, price })).body.item;
const line = (f, quantity) => ({ foodItemId: f.id, quantity });
async function order(co, orderDate, mealSession, items, extra = {}) {
  const r = await api.call("POST", "/orders", { companyId: co.id, orderDate, mealSession, items, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order;
}
const setStatus = (o, status, reason) => api.call("PATCH", `/orders/${o.id}/status`, { status, reason });
const list = async (q) => (await api.call("GET", `/orders?${q}`)).body.orders;

const todayIST = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const plus = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);

before(async () => {
  api = await startApi();
  await api.login();
  a = await company("Alpha");
  b = await company("Beta");
  poha = await food("Poha", "BREAKFAST", 25);
  meal = await food("Meal", "LUNCH", 80);
  tea = await food("Tea", "TEA", 10);
});
after(() => api.close());

test("quantities vary by day and meal, with several orders from one company on a day", async () => {
  const mon1 = await order(a, "2026-11-02", "BREAKFAST", [line(poha, 40), line(tea, 40)], { placedAt: "2026-11-02T07:10:00+05:30", requestedDeliveryTime: "08:30" });
  assert.equal(mon1.placedAt, "2026-11-02T01:40:00.000Z", "keeps the real time the order was given");
  assert.equal(mon1.requestedDeliveryTime, "08:30");
  assert.equal(mon1.deliveryStatus, "PENDING");
  assert.equal(mon1.totalAmount, "1400");
  await order(a, "2026-11-02", "LUNCH", [line(meal, 65)]);
  await order(a, "2026-11-02", "LUNCH", [line(meal, 5)]); // additional order, same meal
  await order(a, "2026-11-03", "BREAKFAST", [line(poha, 55)]);
  await order(a, "2026-11-08", "DINNER", [line(meal, 12)]); // a Sunday
  await order(b, "2026-11-02", "BREAKFAST", [line(poha, 7)]);

  assert.equal((await list(`companyId=${a.id}&date=2026-11-02`)).length, 3);
  assert.equal((await list(`companyId=${a.id}&date=2026-11-02&mealSession=LUNCH`)).length, 2);
  assert.equal((await list(`companyId=${a.id}&week=2026-11-04`)).length, 5, "the week runs Monday to Sunday");
  assert.equal((await list(`companyId=${a.id}&week=2026-11-09`)).length, 0);
  assert.equal((await list(`companyId=${a.id}&month=2026-11`)).length, 5);
  assert.equal((await list(`companyId=${a.id}&month=2026-10`)).length, 0);
});

test("a meal is required, and times are checked", async () => {
  const base = { companyId: a.id, orderDate: "2026-11-02", items: [line(tea, 1)] };
  const bad = async (extra) => (await api.call("POST", "/orders", { ...base, ...extra })).status;
  assert.equal(await bad({}), 400);
  assert.equal(await bad({ mealSession: "BRUNCH" }), 400);
  assert.equal(await bad({ mealSession: "LUNCH", requestedDeliveryTime: "25:00" }), 400);
  assert.equal(await bad({ mealSession: "LUNCH", placedAt: new Date(Date.now() + 3600e3).toISOString() }), 400, "not in the future");
  assert.equal(await bad({ mealSession: "LUNCH", items: [line(tea, 0)] }), 400);
  assert.equal(await bad({ mealSession: "LUNCH", items: [line(tea, 1.5)] }), 400);
});

test("every change is kept, and a confirmed order needs a reason to change", async () => {
  const o = await order(b, "2026-11-05", "LUNCH", [line(meal, 50), line(tea, 10)]);
  const put = (items, extra = {}) =>
    api.call("PUT", `/orders/${o.id}`, { companyId: b.id, orderDate: "2026-11-05", mealSession: "LUNCH", items, ...extra });

  assert.equal((await put([line(meal, 60), line(tea, 10)])).status, 200, "pending orders change freely");
  await setStatus(o, "CONFIRMED");
  let r = await put([line(meal, 45)]);
  assert.equal(r.status, 400);
  assert.equal(r.body.details[0].field, "reason");
  r = await put([line(meal, 45)], { reason: "Fewer staff today" });
  assert.equal(r.status, 200);
  assert.equal(r.body.order.totalAmount, "3600");
  await put([line(meal, 45)], { reason: "Nothing really changed" });

  const { changes } = (await api.call("GET", `/orders/${o.id}`)).body.order;
  assert.deepEqual(changes.map((c) => c.action), ["CREATED", "EDITED", "CONFIRMED", "EDITED"]);
  assert.deepEqual(changes[2].snapshot.items.map((i) => i.quantity), [60, 10], "the confirmed order is kept");
  assert.deepEqual(changes[3].changes, [
    { field: "quantity", item: meal.name, from: 60, to: 45 },
    { field: "quantity", item: tea.name, from: 10, to: 0 },
  ]);
  assert.equal(changes[3].reason, "Fewer staff today");
  assert.equal(changes[3].changedBy, "Test Admin");
});

test("orders that were not delivered are never billed", async () => {
  const co = await company("Gamma");
  const o = await order(co, "2026-11-06", "LUNCH", [line(meal, 10)]);
  await setStatus(o, "CONFIRMED");
  let r = await api.call("PATCH", `/orders/${o.id}/delivery`, { deliveryStatus: "UNDELIVERED", reason: "Gate closed" });
  assert.equal(r.status, 200);
  assert.equal(r.body.order.deliveryStatus, "UNDELIVERED");
  assert.equal((await list(`companyId=${co.id}&deliveryStatus=UNDELIVERED`)).length, 1);
  r = await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2026-11-01", periodEnd: "2026-11-30", invoiceDate: "2026-12-01" });
  assert.equal(r.status, 400, "nothing to bill");

  r = await setStatus(o, "DELIVERED");
  assert.equal(r.body.order.deliveryStatus, "DELIVERED");
  r = await api.call("PATCH", `/orders/${o.id}/delivery`, { deliveryStatus: "UNDELIVERED" });
  assert.equal(r.status, 409, "undo the delivery first");
  assert.equal((await api.call("PATCH", "/orders/999999/delivery", { deliveryStatus: "UNDELIVERED" })).status, 404);

  const c = await order(co, "2026-11-06", "DINNER", [line(meal, 1)]);
  r = await setStatus(c, "CANCELLED", "Shift cancelled");
  assert.equal(r.body.order.deliveryStatus, "CANCELLED");
  assert.equal(r.body.order.changes.at(-1).reason, "Shift cancelled");
});

const scheduleBody = (co, extra = {}) => ({
  companyId: co.id, mealSession: "BREAKFAST", weekdays: [1, 2, 3, 4, 5, 6, 7], startDate: "2026-01-01",
  requestedDeliveryTime: "08:00", autoGenerate: false, items: [line(poha, 40)], ...extra,
});
const generate = async (date, co) => (await api.call("POST", "/schedules/generate", { date, companyId: co.id })).body;

test("schedules create each day's order once, and changes leave existing orders alone", async () => {
  const co = await company("Delta");
  let r = await api.call("POST", "/schedules", scheduleBody(co));
  assert.equal(r.status, 201);
  const s = r.body.schedule;
  assert.deepEqual(s.weekdays, [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(r.body.generated.length, 0, "manual schedules create nothing by themselves");

  const runs = await Promise.all([1, 2, 3, 4].map(() => generate("2026-11-10", co)));
  assert.equal(runs.flatMap((x) => x.created).length, 1, "four runs at once create one order");
  assert.equal((await generate("2026-11-10", co)).created.length, 0);
  const [o] = await list(`companyId=${co.id}&date=2026-11-10`);
  assert.equal(o.status, "PENDING", "a schedule never means delivered");
  assert.equal(o.mealSession, "BREAKFAST");

  // One day's quantity changes; then the plan changes. The confirmed order stays as it is.
  await api.call("PUT", `/orders/${o.id}`, { companyId: co.id, orderDate: "2026-11-11", mealSession: "BREAKFAST", items: [line(poha, 55)] });
  await setStatus(o, "CONFIRMED");
  r = await api.call("PUT", `/schedules/${s.id}`, scheduleBody(co, { items: [line(poha, 70), line(tea, 70)] }));
  assert.equal(r.status, 200);
  assert.equal((await generate("2026-11-10", co)).created.length, 0, "moving the order to another date does not bring it back");
  assert.equal((await api.call("GET", `/orders/${o.id}`)).body.order.items[0].quantity, 55);
  const next = await generate("2026-11-12", co);
  const made = (await api.call("GET", `/orders/${next.created[0].id}`)).body.order;
  assert.deepEqual(made.items.map((i) => i.quantity), [70, 70]);
  assert.equal(made.changes[0].changedBy, "Recurring schedule");

  // An additional one-time order on a scheduled day
  await order(co, "2026-11-12", "BREAKFAST", [line(poha, 5)]);
  assert.equal((await list(`companyId=${co.id}&date=2026-11-12`)).length, 2);

  await api.call("PATCH", `/schedules/${s.id}/status`, { status: "PAUSED" });
  assert.equal((await generate("2026-11-13", co)).created.length, 0, "paused");
  await api.call("PATCH", `/schedules/${s.id}/status`, { status: "ACTIVE" });
  assert.equal((await generate("2026-11-13", co)).created.length, 1, "resumed");
  await api.call("PATCH", `/schedules/${s.id}/status`, { status: "CANCELLED" });
  assert.equal((await generate("2026-11-14", co)).created.length, 0, "cancelled");
  assert.equal((await api.call("PATCH", `/schedules/${s.id}/status`, { status: "ACTIVE" })).status, 409);
});

test("schedules follow weekdays, dates, closures, inactive companies and inactive items", async () => {
  const co = await company("Epsilon");
  const sundays = scheduleBody(co, { weekdays: [7], startDate: "2026-11-01", endDate: "2026-11-22" });
  assert.equal((await api.call("POST", "/schedules", { ...sundays, endDate: "2026-10-01" })).status, 400);
  assert.equal((await api.call("POST", "/schedules", { ...sundays, weekdays: [] })).status, 400);
  await api.call("POST", "/schedules", sundays);
  assert.equal((await generate("2026-11-15", co)).created.length, 1, "Sunday is a working day");
  assert.equal((await generate("2026-11-16", co)).created.length, 0, "not on Monday");
  assert.equal((await generate("2026-11-29", co)).created.length, 0, "after the end date");

  const closed = await api.call("POST", "/closures", { date: "2026-11-22", name: "Annual cleaning" });
  assert.equal(closed.status, 201);
  assert.equal((await api.call("POST", "/closures", { date: "2026-11-22", name: "Again" })).status, 409);
  let r = await generate("2026-11-22", co);
  assert.equal(r.closedFor, "Annual cleaning");
  assert.equal(r.created.length, 0);
  await order(co, "2026-11-22", "LUNCH", [line(meal, 3)]); // the owner can still take a special order
  await api.call("DELETE", `/closures/${closed.body.closure.id}`);
  assert.equal((await generate("2026-11-22", co)).created.length, 1);

  await api.call("PATCH", `/companies/${co.id}/status`, { isActive: false });
  r = await generate("2026-11-08", co);
  assert.equal(r.created.length, 0);
  assert.match(r.skipped[0].reason, /inactive/);

  const co2 = await company("Zeta");
  const old = await food("Upma", "BREAKFAST", 20);
  await api.call("POST", "/schedules", scheduleBody(co2, { items: [line(poha, 10), line(old, 10)] }));
  await api.call("PATCH", `/food-items/${old.id}/status`, { isActive: false });
  r = await generate("2026-11-08", co2);
  const made = (await api.call("GET", `/orders/${r.created[0].id}`)).body.order;
  assert.equal(made.items.length, 1);
  assert.match(made.notes, /Upma/, "the order says what was left out");
});

test("automatic schedules create today's order at once", async () => {
  const co = await company("Eta");
  const r = await api.call("POST", "/schedules", scheduleBody(co, { autoGenerate: true, startDate: todayIST }));
  assert.equal(r.body.generated.length, 1);
  assert.equal((await list(`companyId=${co.id}&date=${todayIST}`)).length, 1);
  const later = await api.call("POST", "/schedules", scheduleBody(co, { autoGenerate: true, startDate: plus(todayIST, 1) }));
  assert.equal(later.body.generated.length, 0);
  assert.equal((await api.call("POST", "/schedules/generate", { date: plus(todayIST, 40) })).status, 400);
});

test("one monthly bill groups all meals, and each amount traces back to its orders", async () => {
  const co = await company("Theta");
  for (const [date, meal_, items] of [
    ["2026-10-05", "BREAKFAST", [line(poha, 40), line(tea, 40)]],
    ["2026-10-05", "EVENING_SNACKS", [line(tea, 30)]],
    ["2026-10-06", "BREAKFAST", [line(poha, 55)]],
    ["2026-10-06", "LUNCH", [line(meal, 45)]],
  ]) await setStatus(await order(co, date, meal_, items), "DELIVERED");
  await setStatus(await order(co, "2026-10-07", "LUNCH", [line(meal, 99)]), "CANCELLED");

  const body = { companyId: co.id, periodStart: "2026-10-01", periodEnd: "2026-10-31", invoiceDate: "2026-11-01" };
  const both = await Promise.all([1, 2].map(() => api.call("POST", "/invoices", body)));
  assert.equal(both.filter((r) => r.status === 201).length, 1, "two clicks at once make one invoice");
  const { invoice } = (await api.call("GET", `/invoices/${both.find((r) => r.status === 201).body.invoice.id}`)).body;
  assert.deepEqual(
    invoice.items.map((i) => [i.mealSession, i.description, i.quantity]),
    [["BREAKFAST", poha.name, 95], ["BREAKFAST", tea.name, 40], ["LUNCH", meal.name, 45], ["EVENING_SNACKS", tea.name, 30]],
  );
  assert.equal(invoice.subtotal, String(95 * 25 + 40 * 10 + 45 * 80 + 30 * 10));
  assert.equal(invoice.orders.length, 4);
  for (const it of invoice.items) {
    const fromOrders = invoice.orders
      .filter((o) => o.mealSession === it.mealSession)
      .flatMap((o) => o.items)
      .filter((i) => i.itemName === it.description);
    assert.equal(fromOrders.reduce((n, i) => n + i.quantity, 0), it.quantity);
  }
  for (const size of ["a4", "80mm"]) {
    const pdf = await api.call("GET", `/invoices/${invoice.id}/pdf?size=${size}`, undefined, { raw: true });
    assert.equal(pdf.status, 200);
    assert.ok((await pdf.arrayBuffer()).byteLength > 1500);
  }

  const h = (await api.call("GET", `/companies/${co.id}/history?from=2026-10-01&to=2026-11-01`)).body;
  assert.deepEqual(h.days.map((d) => d.date), ["2026-10-07", "2026-10-06", "2026-10-05"]);
  assert.equal(h.summary.cancelled, 1);
  assert.equal(h.invoices.length, 1);
  assert.ok(h.days[1].orders[0].changes.length >= 2);
  const day = (await api.call("GET", `/companies/${co.id}/history?date=2026-10-05`)).body;
  assert.equal(day.days.length, 1);
  assert.equal(day.days[0].orders.length, 2);
  assert.equal(day.days[0].deliveredAmount, "1700");
  assert.equal((await api.call("GET", "/companies/999999/history")).status, 404);
  assert.equal((await api.call("GET", `/companies/${co.id}/history?from=2024-01-01&to=2026-01-01`)).status, 400);
});

test("one payment can be split over several invoices and the opening balance", async () => {
  const co = await company("Iota", { openingBalance: 100 });
  const bill = async (date) => {
    await setStatus(await order(co, date, "LUNCH", [line(meal, 10)]), "DELIVERED");
    return (await api.call("POST", "/invoices", { companyId: co.id, periodStart: date, periodEnd: date, invoiceDate: date })).body.invoice;
  };
  const [i1, i2] = [await bill("2026-10-01"), await bill("2026-10-02")]; // 800 each
  const pay = (amount, allocations) =>
    api.call("POST", "/payments", { companyId: co.id, amount, allocations, paymentDate: "2026-11-01", method: "UPI" });
  const parts = [{ invoiceId: i1.id, amount: 800 }, { invoiceId: i2.id, amount: 300 }, { invoiceId: null, amount: 100 }];

  assert.equal((await pay(1000, parts)).status, 400, "the split must add up");
  assert.equal((await pay(1000, [{ invoiceId: i1.id, amount: 100 }, { invoiceId: i2.id, amount: 900 }])).status, 400, "too much for one invoice");
  assert.equal((await api.call("GET", `/invoices/${i1.id}`)).body.invoice.amountPaid, "0", "a refused split changes nothing");

  const r = await pay(1200, parts);
  assert.equal(r.status, 201);
  const get = async (i) => (await api.call("GET", `/invoices/${i.id}`)).body.invoice;
  assert.equal((await get(i1)).status, "PAID");
  assert.equal((await get(i2)).status, "PARTIALLY_PAID");
  assert.equal((await get(i2)).payments[0].amount, "300");
  assert.equal((await api.call("GET", `/companies/${co.id}`)).body.stats.outstanding, "500");
  assert.equal((await api.call("GET", `/companies/${co.id}/payables`)).body.openingBalanceDue, "0");
  assert.equal((await api.call("GET", `/payments?invoiceId=${i2.id}`)).body.payments[0].allocations.length, 3);

  await api.call("DELETE", `/payments/${r.body.payment.id}`);
  assert.equal((await get(i1)).status, "UNPAID");
  assert.equal((await api.call("GET", `/companies/${co.id}`)).body.stats.outstanding, "1700");
});

test("orders: only unbilled pending or cancelled ones can be deleted", async () => {
  const co = await company("Delete orders");
  const del = (o) => api.call("DELETE", `/orders/${o.id}`);
  const pending = await order(co, "2026-10-05", "LUNCH", [line(meal, 3)]);
  assert.equal((await del(pending)).status, 200);
  assert.equal((await api.call("GET", `/orders/${pending.id}`)).status, 404);
  assert.equal((await del(pending)).status, 404);

  const o = await order(co, "2026-10-06", "LUNCH", [line(meal, 3)]);
  await setStatus(o, "CONFIRMED");
  assert.equal((await del(o)).status, 409);
  await setStatus(o, "DELIVERED");
  assert.equal((await del(o)).status, 409);
  const inv = (await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2026-10-01", periodEnd: "2026-10-31", invoiceDate: "2026-10-31" })).body.invoice;
  assert.match((await del(o)).body.message, /invoice/);
  assert.equal((await api.call("DELETE", `/invoices/${inv.id}`)).status, 200);
  await setStatus(o, "CONFIRMED");
  await setStatus(o, "CANCELLED");
  assert.equal((await del(o)).status, 200);
});

test("deleting today's scheduled order is refused while its schedule would create it again", async () => {
  const co = await company("Delete scheduled");
  const r = await api.call("POST", "/schedules", scheduleBody(co, { autoGenerate: true, startDate: todayIST }));
  const [o] = r.body.generated;
  assert.equal((await api.call("DELETE", `/orders/${o.id}`)).status, 409);
  await api.call("PATCH", `/schedules/${r.body.schedule.id}/status`, { status: "CANCELLED" });
  assert.equal((await api.call("DELETE", `/orders/${o.id}`)).status, 200);
  assert.equal((await generate(todayIST, co)).created.length, 0);
});

test("companies and menu items can be deleted only if they were never used", async () => {
  const co = await company("Delete company");
  const item = await food("Delete item", "LUNCH", 50);
  const o = await order(co, "2026-10-07", "LUNCH", [line(item, 1)]);
  assert.equal((await api.call("DELETE", `/companies/${co.id}`)).status, 409);
  assert.equal((await api.call("DELETE", `/food-items/${item.id}`)).status, 409);
  await api.call("DELETE", `/orders/${o.id}`);

  await api.call("POST", "/schedules", scheduleBody(co, { items: [line(item, 5)], startDate: plus(todayIST, 1) }));
  assert.equal((await api.call("DELETE", `/food-items/${item.id}`)).status, 409, "still on a regular order");
  assert.equal((await api.call("DELETE", `/companies/${co.id}`)).status, 200, "its regular orders go with it");
  assert.equal((await api.call("DELETE", `/food-items/${item.id}`)).status, 200);
  assert.equal((await api.call("GET", `/companies/${co.id}`)).status, 404);
});
