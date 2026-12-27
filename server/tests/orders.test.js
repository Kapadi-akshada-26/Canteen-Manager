import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApi, uid } from "./helpers.js";

let api, co, thali, tea, ord;
const sfx = uid();

before(async () => {
  api = await startApi();
  await api.login();
});
after(() => api.close());

test("companies: create, validate, block duplicates, update, search", async () => {
  let r = await api.call("POST", "/companies", {
    name: `Bosch Satpur ${sfx}`, contactPerson: "R. Patil", phone: "+91 98220 12345", email: "",
    gstNumber: "27aaacb1234f1z5", billingCycle: "MONTHLY", openingBalance: "1500.50",
  });
  assert.equal(r.status, 201);
  co = r.body.company;
  assert.equal(co.gstNumber, "27AAACB1234F1Z5");
  assert.equal(co.email, null);
  assert.equal(co.openingBalance, "1500.5");

  r = await api.call("POST", "/companies", { name: `Bosch Satpur ${sfx}`, contactPerson: "X Y", phone: "1234567" });
  assert.equal(r.status, 409, "duplicate name");

  r = await api.call("POST", "/companies", { name: "A", contactPerson: "", phone: "abc", email: "bad", gstNumber: "123", openingBalance: "1.234" });
  assert.equal(r.status, 400);
  assert.ok(r.body.details.length >= 5);

  r = await api.call("PUT", `/companies/${co.id}`, { ...co, phone: "0253 2350000", openingBalance: 0 });
  assert.equal(r.status, 200);
  assert.equal(r.body.company.phone, "0253 2350000");

  r = await api.call("GET", "/companies?search=BOSCH");
  assert.ok(r.body.companies.some((c) => c.id === co.id), "search is case-insensitive");

  r = await api.call("PUT", "/companies/999999", { ...co, name: "Nope zz" });
  assert.equal(r.status, 404);
});

test("menu: create, validate and filter food items", async () => {
  let r = await api.call("POST", "/food-items", { name: `Veg Thali ${sfx}`, category: "LUNCH", price: 80 });
  assert.equal(r.status, 201);
  thali = r.body.item;
  assert.equal(thali.price, "80");
  tea = (await api.call("POST", "/food-items", { name: `Cutting Chai ${sfx}`, category: "TEA", price: "12.50" })).body.item;

  r = await api.call("POST", "/food-items", { name: "Bad", category: "DINNER", price: 0 });
  assert.equal(r.status, 400);

  r = await api.call("GET", "/food-items?category=TEA&status=active");
  assert.ok(r.body.items.every((i) => i.category === "TEA"));
  assert.ok(r.body.items.some((i) => i.id === tea.id));
});

test("orders: totals, numbering and validation", async () => {
  let r = await api.call("POST", "/orders", {
    companyId: co.id, orderDate: "2026-12-18", mealSession: "LUNCH",
    items: [{ foodItemId: thali.id, quantity: 50 }, { foodItemId: tea.id, quantity: 100 }],
  });
  assert.equal(r.status, 201);
  ord = r.body.order;
  assert.equal(ord.totalAmount, "5250");
  assert.match(ord.orderNumber, /^ORD-\d{4}-\d{5}$/);
  assert.equal(ord.status, "PENDING");

  r = await api.call("POST", "/orders", { companyId: co.id, orderDate: "2026-12-18", mealSession: "LUNCH", items: [{ foodItemId: tea.id, quantity: 1 }, { foodItemId: tea.id, quantity: 2 }] });
  assert.equal(r.status, 400, "same item twice");

  r = await api.call("POST", "/orders", { companyId: co.id, orderDate: "18-12-2026", mealSession: "LUNCH", items: [] });
  assert.equal(r.status, 400);
  assert.equal(r.body.details.length, 2);
});

test("orders keep the price they were placed at", async () => {
  await api.call("PUT", `/food-items/${tea.id}`, { name: tea.name, category: "TEA", price: 15 });
  let r = await api.call("GET", `/orders/${ord.id}`);
  assert.equal(r.body.order.totalAmount, "5250");
  assert.equal(r.body.order.items.find((i) => i.foodItemId === tea.id).unitPrice, "12.5");

  r = await api.call("PUT", `/orders/${ord.id}`, {
    companyId: co.id, orderDate: "2026-12-18", mealSession: "LUNCH", notes: "Extra tea",
    items: [{ foodItemId: thali.id, quantity: 50 }, { foodItemId: tea.id, quantity: 120 }],
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.order.totalAmount, "5500", "edit keeps the original tea price");
  assert.equal(r.body.order.notes, "Extra tea");
});

test("inactive items can't be ordered but stay editable on existing orders", async () => {
  await api.call("PATCH", `/food-items/${thali.id}/status`, { isActive: false });
  let r = await api.call("POST", "/orders", { companyId: co.id, orderDate: "2026-12-18", mealSession: "LUNCH", items: [{ foodItemId: thali.id, quantity: 1 }] });
  assert.equal(r.status, 400);
  r = await api.call("PUT", `/orders/${ord.id}`, {
    companyId: co.id, orderDate: "2026-12-18", mealSession: "LUNCH",
    items: [{ foodItemId: thali.id, quantity: 40 }, { foodItemId: tea.id, quantity: 120 }],
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.order.totalAmount, "4700");
  await api.call("PATCH", `/food-items/${thali.id}/status`, { isActive: true });
});

test("order status follows Pending → Confirmed → Delivered", async () => {
  let r = await api.call("PATCH", `/orders/${ord.id}/status`, { status: "CONFIRMED" });
  assert.equal(r.body.order.status, "CONFIRMED");
  r = await api.call("PATCH", `/orders/${ord.id}/status`, { status: "DELIVERED" });
  assert.equal(r.body.order.status, "DELIVERED");
  assert.ok(r.body.order.deliveredAt);
  r = await api.call("PATCH", `/orders/${ord.id}/status`, { status: "CANCELLED" });
  assert.equal(r.status, 409, "delivered orders can't be cancelled");
  r = await api.call("PATCH", `/orders/${ord.id}/status`, { status: "BOGUS" });
  assert.equal(r.status, 400);

  const o2 = (await api.call("POST", "/orders", { companyId: co.id, orderDate: "2026-12-17", mealSession: "LUNCH", items: [{ foodItemId: tea.id, quantity: 10 }] })).body.order;
  assert.equal(o2.totalAmount, "150", "new orders use the new price");
  await api.call("PATCH", `/orders/${o2.id}/status`, { status: "CANCELLED" });
  r = await api.call("PUT", `/orders/${o2.id}`, { companyId: co.id, orderDate: "2026-12-17", mealSession: "LUNCH", items: [{ foodItemId: tea.id, quantity: 1 }] });
  assert.equal(r.status, 409, "cancelled orders can't be edited");
});

test("company stats, order filters and pagination", async () => {
  let r = await api.call("GET", `/companies/${co.id}`);
  assert.equal(r.body.stats.unbilledDelivered.count, 1);
  assert.equal(r.body.stats.unbilledDelivered.amount, "4700");
  assert.equal(r.body.stats.ordersByStatus.CANCELLED.count, 1);

  r = await api.call("GET", `/orders?companyId=${co.id}&status=DELIVERED&billed=no&from=2026-12-01&to=2026-12-31`);
  assert.equal(r.body.orders.length, 1);
  assert.equal(r.body.orders[0].id, ord.id);
  assert.equal(r.body.totalAmount, "4700");

  r = await api.call("GET", `/orders?companyId=${co.id}&pageSize=1&page=2`);
  assert.equal(r.body.orders.length, 1);
  assert.equal(r.body.pagination.total, 2);
  assert.equal(r.body.pagination.pages, 2);
});

test("inactive companies can't receive new orders", async () => {
  await api.call("PATCH", `/companies/${co.id}/status`, { isActive: false });
  let r = await api.call("POST", "/orders", { companyId: co.id, orderDate: "2026-12-18", mealSession: "LUNCH", items: [{ foodItemId: tea.id, quantity: 1 }] });
  assert.equal(r.status, 400);
  r = await api.call("GET", "/companies?status=inactive");
  assert.ok(r.body.companies.some((c) => c.id === co.id));
  await api.call("PATCH", `/companies/${co.id}/status`, { isActive: true });
});
