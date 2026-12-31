// Credit (Udhari) customers. Uses February 2025 so no other test file has data in the same dates.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApi, uid } from "./helpers.js";

let api, ramesh, tea, lunch;
const sfx = uid();
const ok = (r) => (assert.ok(r.status < 300, JSON.stringify(r.body)), r.body);
const add = (body) => api.call("POST", "/customers", { name: `Customer ${uid()}`, ...body });
const buy = (c, purchaseDate, ...items) => api.call("POST", `/customers/${c.id}/purchases`, { purchaseDate, items });
const pay = (c, paymentDate, amount) => api.call("POST", `/customers/${c.id}/payments`, { paymentDate, amount, method: "CASH" });
const open = async (c) => ok(await api.call("GET", `/customers/${c.id}`));
const of = (f, quantity) => ({ foodItemId: f.id, quantity });
const restore = async (type, recordId) => {
  const { restoreRecord } = await import("../src/modules/recycle-bin/restore.js");
  const row = await api.prisma.deletedRecord.findFirst({ where: { type, recordId }, orderBy: { id: "desc" } });
  return restoreRecord(row.id, "Test");
};

before(async () => {
  api = await startApi();
  await api.login();
  const food = async (name, category, price, costPrice) => ok(await api.call("POST", "/food-items", { name: `${name} ${sfx}`, category, price, costPrice })).item;
  tea = await food("Udhari tea", "TEA", 10, 4);
  lunch = await food("Udhari lunch", "LUNCH", 80, null);
  ramesh = ok(await add({ name: `Ramesh ${sfx}`, phone: "9876543210", openingBalance: 100 })).customer;
});
after(() => api.close());

test("the balance goes up with purchases and down with payments, in date order", async () => {
  ok(await buy(ramesh, "2025-02-03", of(tea, 2), { name: "Extra roti", price: 7.5, quantity: 2 }));
  ok(await pay(ramesh, "2025-02-05", 60));
  ok(await buy(ramesh, "2025-02-04", of(lunch, 1))); // entered late
  const r = await open(ramesh);
  assert.deepEqual([r.balance, r.bought, r.paid], ["155", "115", "60"]);
  assert.deepEqual(r.entries.map((e) => [e.type, e.date.slice(0, 10), e.amount, e.balance]), [
    ["PAYMENT", "2025-02-05", "60", "155"],
    ["PURCHASE", "2025-02-04", "80", "215"],
    ["PURCHASE", "2025-02-03", "35", "135"],
  ]);
});

test("a customer can pay in advance, and a later menu price doesn't change old purchases", async () => {
  const c = ok(await add()).customer;
  ok(await pay(c, "2025-02-01", 500));
  ok(await buy(c, "2025-02-02", of(tea, 3)));
  assert.equal((await open(c)).balance, "-470");
  ok(await api.call("PUT", `/food-items/${tea.id}`, { name: tea.name, category: "TEA", price: 12 }));
  assert.equal((await open(c)).balance, "-470");
  ok(await api.call("PUT", `/food-items/${tea.id}`, { name: tea.name, category: "TEA", price: 10 }));
});

test("customers are found by name or phone, with totals over everyone", async () => {
  const find = async (search) => ok(await api.call("GET", `/customers?search=${encodeURIComponent(search)}`));
  const { customers, totals } = await find(`ramesh ${sfx}`);
  assert.deepEqual(customers.map((c) => [c.id, c.balance, c.lastPayment.slice(0, 10)]), [[ramesh.id, "155", "2025-02-05"]]);
  assert.ok((await find("98765")).customers.some((c) => c.id === ramesh.id));
  assert.deepEqual([totals.owed, totals.owing, totals.advance], ["155", 1, "470"]);
  assert.equal((await find("nobody like this")).customers.length, 0);
});

test("wrong entries are refused", async () => {
  assert.equal((await add({ name: `Ramesh ${sfx}`, phone: "9876543210" })).status, 409);
  ok(await add({ name: `Ramesh ${sfx}`, phone: "9000000001" }));
  assert.equal((await pay(ramesh, "2025-02-05", 0)).status, 400);
  assert.equal((await pay(ramesh, "2099-01-01", 10)).status, 400);
  assert.equal((await buy(ramesh, "2025-02-05")).status, 400);
  assert.equal((await buy(ramesh, "2025-02-05", of(tea, 1), of(tea, 1))).status, 400);
  assert.equal((await buy(ramesh, "2025-02-05", { foodItemId: 99999999, quantity: 1 })).status, 400);
  assert.equal((await buy({ id: 99999999 }, "2025-02-05", of(tea, 1))).status, 404);
  const c = ok(await add()).customer;
  ok(await api.call("PATCH", `/customers/${c.id}/status`, { isActive: false }));
  assert.equal((await buy(c, "2025-02-05", of(tea, 1))).status, 400);
  ok(await pay(c, "2025-02-05", 1));
});

test("deleted entries leave the balance and come back from the recycle bin", async () => {
  const c = ok(await add({ openingBalance: 10 })).customer;
  const { purchase } = ok(await buy(c, "2025-01-10", of(tea, 1), { name: "Banana", price: 5, quantity: 1 }));
  const { payment } = ok(await pay(c, "2025-01-11", 20));
  assert.equal((await api.call("DELETE", `/customers/${c.id}`, {})).status, 409);
  ok(await api.call("DELETE", `/customers/purchases/${purchase.id}`, { reason: "Wrong person" }));
  ok(await api.call("DELETE", `/customers/payments/${payment.id}`, {}));
  assert.equal((await open(c)).balance, "10");
  ok(await api.call("DELETE", `/customers/${c.id}`, {}));
  assert.equal((await api.call("GET", `/customers/${c.id}`)).status, 404);

  await assert.rejects(restore("CUSTOMER_PURCHASE", purchase.id), /Restore .* first/);
  await restore("CUSTOMER", c.id);
  await restore("CUSTOMER_PURCHASE", purchase.id);
  await restore("CUSTOMER_PAYMENT", payment.id);
  const back = await open(c);
  assert.equal(back.balance, "5");
  assert.equal(back.entries[1].items.length, 2);
});

test("purchases count in sales and item profit, and the menu item can't be deleted", async () => {
  const r = ok(await api.call("GET", "/reports?from=2025-02-01&to=2025-02-28&groupBy=month"));
  assert.deepEqual(r.sales, [{ period: "2025-02-01", orders: 0, amount: "145", customerAmount: "145" }]);
  assert.deepEqual(
    r.items.map((i) => [i.name, i.quantity, i.amount, i.cost, i.profit]),
    [
      [tea.name, 5, "50", "20", "30"],
      ["Extra roti", 2, "15", null, null],
      [lunch.name, 1, "80", null, null],
    ],
  );
  assert.equal((await api.call("DELETE", `/food-items/${lunch.id}`, {})).status, 409);
  assert.equal((await api.call("GET", "/export", undefined, { raw: true })).status, 200);
});
