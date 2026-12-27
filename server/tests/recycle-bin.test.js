// Deleted records can be put back by the owner, and never in a way that makes a bill or balance wrong
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApi, TEST_ADMIN, uid } from "./helpers.js";

let api, co, poha;
const sfx = uid();
const ok = (r) => (assert.ok(r.status < 300, JSON.stringify(r.body)), r.body);
const order = async (extra = {}) =>
  ok(await api.call("POST", "/orders", { companyId: co.id, orderDate: "2026-10-05", mealSession: "LUNCH", items: [{ foodItemId: poha.id, quantity: 10 }], ...extra })).order;
const setStatus = async (o, status) => ok(await api.call("PATCH", `/orders/${o.id}/status`, { status }));
const getOrder = async (o) => ok(await api.call("GET", `/orders/${o.id}`)).order;
const del = (url, reason) => api.call("DELETE", url, { reason });
const inBin = async (label) => ok(await api.call("GET", "/recycle-bin?pageSize=100")).records.find((r) => r.label === label);
const restore = async (label) => api.call("POST", `/recycle-bin/${(await inBin(label)).id}/restore`);
const outstanding = async () => Number(ok(await api.call("GET", `/companies/${co.id}`)).stats.outstanding);

before(async () => {
  api = await startApi();
  await api.login();
  co = ok(await api.call("POST", "/companies", { name: `Bin ${sfx}`, contactPerson: "A B", phone: "9999999999" })).company;
  poha = ok(await api.call("POST", "/food-items", { name: `Bin poha ${sfx}`, category: "BREAKFAST", price: 25 })).item;
});
after(() => api.close());

test("the bin opens only with the owner's password", async () => {
  assert.equal((await api.call("GET", "/recycle-bin")).status, 403);
  assert.equal((await api.call("POST", "/recycle-bin/1/restore")).status, 403);
  assert.equal((await api.call("POST", "/recycle-bin/unlock", { password: "wrong" })).status, 403);
  const { token } = ok(await api.call("POST", "/recycle-bin/unlock", { password: TEST_ADMIN.password }));

  api.setToken(token);
  assert.equal((await api.call("GET", "/orders")).status, 401, "the bin's token is not a login");
  await api.login();
  api.setBinToken("junk");
  assert.equal((await api.call("GET", "/recycle-bin")).status, 403);
  api.setBinToken(token);
  assert.equal((await api.call("GET", "/recycle-bin")).status, 200);
});

test("an order comes back with its number, items and history", async () => {
  const o = await order({ placedAt: "2026-10-04T18:30:00+05:30", requestedDeliveryTime: "13:00", notes: "Less spicy" });
  const was = await getOrder(o);
  ok(await del(`/orders/${o.id}`, "Typed twice"));
  assert.equal((await api.call("GET", `/orders/${o.id}`)).status, 404);

  const row = await inBin(o.orderNumber);
  assert.equal(row.reason, "Typed twice");
  assert.ok(row.deletedBy);
  assert.equal(row.restoredAt, null);

  ok(await restore(o.orderNumber));
  const now = await getOrder(o);
  assert.deepEqual({ ...now, changes: 0, updatedAt: 0 }, { ...was, changes: 0, updatedAt: 0 });
  assert.deepEqual(now.changes.slice(0, was.changes.length), was.changes);
  assert.equal(now.changes.at(-1).action, "RESTORED");
  assert.match(now.changes.at(-1).reason, /Typed twice/);
  assert.equal((await api.call("POST", `/recycle-bin/${row.id}/restore`)).status, 409, "only once");
  assert.ok((await inBin(o.orderNumber)).restoredBy, "the record of the deletion stays");
});

test("payment, invoice and order can be undone and restored in turn, with the same balance", async () => {
  const o = await order({ orderDate: "2026-09-10" });
  await setStatus(o, "DELIVERED");
  const inv = ok(await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2026-09-01", periodEnd: "2026-09-30", invoiceDate: "2026-09-30" })).invoice;
  const pay = ok(await api.call("POST", "/payments", { companyId: co.id, invoiceId: inv.id, amount: 100, paymentDate: "2026-10-01", method: "UPI" })).payment;
  assert.equal(await outstanding(), 150);

  ok(await del(`/payments/${pay.id}`));
  ok(await del(`/invoices/${inv.id}`));
  await setStatus(o, "CONFIRMED");
  await setStatus(o, "CANCELLED");
  ok(await del(`/orders/${o.id}`));
  assert.equal(await outstanding(), 0);

  const payLabel = (await inBin("Payment of ₹100.00")).label;
  assert.match((await restore(payLabel)).body.message, new RegExp(inv.invoiceNumber));
  assert.match((await restore(inv.invoiceNumber)).body.message, new RegExp(o.orderNumber));
  ok(await restore(o.orderNumber));
  assert.match((await restore(inv.invoiceNumber)).body.message, /delivered/);
  await setStatus(o, "PENDING");
  await setStatus(o, "DELIVERED");
  ok(await restore(inv.invoiceNumber));
  assert.equal((await getOrder(o)).invoice.invoiceNumber, inv.invoiceNumber);
  assert.equal(await outstanding(), 250);
  ok(await restore(payLabel));
  assert.equal(await outstanding(), 150);
  const after = ok(await api.call("GET", `/invoices/${inv.id}`)).invoice;
  assert.equal(after.status, "PARTIALLY_PAID");
  assert.equal(Number(after.amountPaid), 100);
});

test("an invoice is not restored if its orders were billed again or changed", async () => {
  const bill = async () => ok(await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2026-08-01", periodEnd: "2026-08-31", invoiceDate: "2026-08-31" })).invoice;
  const o = await order({ orderDate: "2026-08-10" });
  await setStatus(o, "DELIVERED");
  const first = await bill();
  ok(await del(`/invoices/${first.id}`));
  const second = await bill();
  assert.match((await restore(first.invoiceNumber)).body.message, /another invoice/);
  ok(await del(`/invoices/${second.id}`));
  ok(await api.call("PUT", `/orders/${o.id}`, { companyId: co.id, orderDate: "2026-08-10", mealSession: "LUNCH", items: [{ foodItemId: poha.id, quantity: 12 }], reason: "Recount" }));
  assert.match((await restore(second.invoiceNumber)).body.message, /changed/);
  assert.equal((await inBin(second.invoiceNumber)).restoredAt, null, "a refused restore leaves it in the bin");
});

test("a payment is not restored if it would overpay the invoice", async () => {
  const o = await order({ orderDate: "2026-07-10" });
  await setStatus(o, "DELIVERED");
  const inv = ok(await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2026-07-01", periodEnd: "2026-07-31", invoiceDate: "2026-07-31" })).invoice;
  const pay = async (amount) => ok(await api.call("POST", "/payments", { companyId: co.id, invoiceId: inv.id, amount, paymentDate: "2026-08-01", method: "CASH" })).payment;
  ok(await del(`/payments/${(await pay(201)).id}`));
  await pay(250);
  assert.match((await restore("Payment of ₹201.00")).body.message, /fully paid/);
});

test("companies come back with their regular orders, and menu items by name", async () => {
  const name = `Bin co ${sfx}`;
  const body = { name, contactPerson: "A B", phone: "9999999999", openingBalance: 500 };
  const c = ok(await api.call("POST", "/companies", body)).company;
  const tea = ok(await api.call("POST", "/food-items", { name: `Bin tea ${sfx}`, category: "TEA", price: 10 })).item;
  ok(await api.call("POST", "/schedules", { companyId: c.id, mealSession: "BREAKFAST", weekdays: [1, 3], startDate: "2027-02-01", autoGenerate: true, items: [{ foodItemId: tea.id, quantity: 30 }] }));
  ok(await del(`/companies/${c.id}`));
  ok(await del(`/food-items/${tea.id}`));

  assert.match((await restore(name)).body.message, /Bin tea/, "says what to restore first");
  ok(await restore(tea.name));
  const other = ok(await api.call("POST", "/companies", body)).company;
  assert.match((await restore(name)).body.message, /Another company/);
  ok(await api.call("PUT", `/companies/${other.id}`, { ...body, name: `${name} 2` }));
  ok(await restore(name));

  assert.equal(Number(ok(await api.call("GET", `/companies/${c.id}`)).company.openingBalance), 500);
  const [s] = ok(await api.call("GET", `/schedules?companyId=${c.id}`)).schedules;
  assert.deepEqual(s.weekdays, [1, 3]);
  assert.equal(s.items[0].quantity, 30);
});

test("a menu item's photo can be added, changed, removed and restored with the item", async () => {
  const jpeg = (n) => `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, n]).toString("base64")}`;
  const body = { name: `Photo item ${sfx}`, category: "LUNCH", price: 60 };
  const photo = (key) => api.call("GET", `/menu-images/${key}`, undefined, { raw: true });

  let item = ok(await api.call("POST", "/food-items", { ...body, image: jpeg(1) })).item;
  const first = item.imageKey;
  const res = await photo(first);
  assert.equal(res.headers.get("content-type"), "image/jpeg");
  assert.equal(res.headers.get("cross-origin-resource-policy"), "cross-origin");
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [0xff, 0xd8, 0xff, 1]);

  item = ok(await api.call("PUT", `/food-items/${item.id}`, { ...body, price: 65 })).item;
  assert.equal(item.imageKey, first, "editing the price keeps the photo");
  item = ok(await api.call("PUT", `/food-items/${item.id}`, { ...body, image: jpeg(2) })).item;
  assert.notEqual(item.imageKey, first);
  assert.equal((await photo(first)).status, 404, "the old photo is gone");

  ok(await del(`/food-items/${item.id}`));
  ok(await restore(item.name));
  assert.equal((await photo(item.imageKey)).status, 200);

  item = ok(await api.call("PUT", `/food-items/${item.id}`, { ...body, image: null })).item;
  assert.equal(item.imageKey, null);

  for (const image of ["data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64,PHN2Zz4=", `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(501 * 1024)]).toString("base64")}`]) {
    assert.equal((await api.call("PUT", `/food-items/${item.id}`, { ...body, image })).status, 400);
  }
});
