// Discounts on invoices, and the Excel download
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApi, uid } from "./helpers.js";

let api, co, meal;
const sfx = uid();
const ok = (r) => (assert.ok(r.status < 300, JSON.stringify(r.body)), r.body);
let month = 0;
// Bills one delivered order of ₹1,000 in a month of its own
async function invoice(extra = {}) {
  const m = `2026-0${++month}`;
  const o = ok(await api.call("POST", "/orders", { companyId: co.id, orderDate: `${m}-10`, mealSession: "LUNCH", items: [{ foodItemId: meal.id, quantity: 10 }] })).order;
  ok(await api.call("PATCH", `/orders/${o.id}/status`, { status: "DELIVERED" }));
  const body = { companyId: co.id, periodStart: `${m}-01`, periodEnd: `${m}-28`, invoiceDate: `${m}-28`, ...extra };
  return { body, res: await api.call("POST", "/invoices", body) };
}
const discount = (inv, discountType, discountValue, reason) => api.call("PUT", `/invoices/${inv.id}/discount`, { discountType, discountValue, reason });
const pay = (inv, amount) => api.call("POST", "/payments", { companyId: co.id, invoiceId: inv.id, amount, paymentDate: "2026-12-01", method: "UPI" });

before(async () => {
  api = await startApi();
  await api.login();
  co = ok(await api.call("POST", "/companies", { name: `Discount ${sfx}`, contactPerson: "A B", phone: "9999999999", discountRate: 5 })).company;
  meal = ok(await api.call("POST", "/food-items", { name: `Discount meal ${sfx}`, category: "LUNCH", price: 100 })).item;
});
after(() => api.close());

test("the company's usual discount is used unless another is given, and GST comes after it", async () => {
  let inv = ok((await invoice()).res).invoice;
  assert.deepEqual([inv.subtotal, inv.discountRate, inv.discountAmount, inv.totalAmount], ["1000", "5", "50", "950"]);

  inv = ok((await invoice({ discountType: "AMOUNT", discountValue: 200, gstEnabled: true, gstRate: 5 })).res).invoice;
  assert.deepEqual([inv.discountRate, inv.discountAmount, inv.cgstAmount, inv.sgstAmount, inv.totalAmount], [null, "200", "20", "20", "840"]);

  inv = ok((await invoice({ discountType: "PERCENT", discountValue: 0 })).res).invoice;
  assert.equal(inv.totalAmount, "1000");
});

test("a discount that is too large is refused, in the preview too", async () => {
  const { body, res } = await invoice({ discountType: "AMOUNT", discountValue: 1000.01 });
  assert.equal(res.status, 400);
  assert.equal((await api.call("GET", `/invoices/preview?${new URLSearchParams(body)}`)).status, 400);
  assert.equal((await api.call("POST", "/invoices", { ...body, discountType: "PERCENT", discountValue: 101 })).status, 400);
  assert.equal((await api.call("POST", "/invoices", { ...body, discountValue: -1 })).status, 400);
  assert.equal((await api.call("PUT", `/companies/${co.id}`, { ...co, discountRate: 101 })).status, 400);
});

test("a discount after part payment settles the invoice, and never goes below what was paid", async () => {
  const inv = ok((await invoice({ discountType: "PERCENT", discountValue: 0 })).res).invoice;
  const outstanding = async () => Number(ok(await api.call("GET", `/companies/${co.id}`)).stats.outstanding);
  const before = await outstanding();
  ok(await pay(inv, 950));
  let r = await discount(inv, "AMOUNT", 60);
  assert.equal(r.status, 409);
  assert.match(r.body.message, /950\.00 is already paid/);

  r = ok(await discount(inv, "AMOUNT", 50, "Agreed on phone")).invoice;
  assert.deepEqual([r.totalAmount, r.status, r.discountReason], ["950", "PAID", "Agreed on phone"]);
  assert.ok(r.discountBy);
  assert.equal(await outstanding(), before - 1000);

  r = ok(await discount(inv, "PERCENT", 2)).invoice;
  assert.deepEqual([r.totalAmount, r.discountAmount, r.status], ["980", "20", "PARTIALLY_PAID"]);
  assert.equal((await pay(inv, 31)).status, 400, "a payment is checked against the new total");
  ok(await pay(inv, 30));
});

test("a payment and a discount at the same moment can't take the total below what was paid", async () => {
  const inv = ok((await invoice({ discountType: "PERCENT", discountValue: 0 })).res).invoice;
  for (let i = 0; i < 15; i++) {
    const [paid] = await Promise.all([pay(inv, 1000), discount(inv, "AMOUNT", 100)]);
    const now = ok(await api.call("GET", `/invoices/${inv.id}`)).invoice;
    assert.ok(Number(now.amountPaid) <= Number(now.totalAmount), `${now.amountPaid} of ${now.totalAmount}`);
    if (paid.status === 201) ok(await api.call("DELETE", `/payments/${paid.body.payment.id}`, {}));
    ok(await discount(inv, "AMOUNT", 0));
  }
});

test("payments at the same moment can't pay an opening balance twice", async () => {
  for (let i = 0; i < 5; i++) {
    const c = ok(await api.call("POST", "/companies", { name: `Opening ${i} ${sfx}`, contactPerson: "A B", phone: "9999999999", openingBalance: 500 })).company;
    const body = { companyId: c.id, invoiceId: null, amount: 400, paymentDate: "2026-12-01", method: "CASH" };
    const all = await Promise.all([1, 2, 3].map(() => api.call("POST", "/payments", body)));
    assert.equal(all.filter((r) => r.status === 201).length, 1, JSON.stringify(all.map((r) => r.body.message)));
  }
});

test("all data downloads as an Excel file", async () => {
  const res = await api.call("GET", "/export", undefined, { raw: true });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition"), /MealFlow-\d{4}-\d\d-\d\d\.xlsx/);
  assert.equal(Buffer.from(await res.arrayBuffer()).subarray(0, 2).toString(), "PK");
});
