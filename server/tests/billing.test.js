import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApi, uid } from "./helpers.js";

let api, co, thali, tea, o1, o4, inv, inv2, p1;
const sfx = uid();

async function order(date, items, status) {
  const o = (await api.call("POST", "/orders", { companyId: co.id, orderDate: date, mealSession: "LUNCH", items })).body.order;
  if (status) await api.call("PATCH", `/orders/${o.id}/status`, { status });
  return o;
}

before(async () => {
  api = await startApi();
  await api.login();
  co = (await api.call("POST", "/companies", { name: `Billing Co ${sfx}`, contactPerson: "A B", phone: "9999999999", openingBalance: 1000 })).body.company;
  thali = (await api.call("POST", "/food-items", { name: `Thali ${sfx}`, category: "LUNCH", price: 80 })).body.item;
  tea = (await api.call("POST", "/food-items", { name: `Tea ${sfx}`, category: "TEA", price: 10 })).body.item;

  o1 = await order("2026-11-03", [{ foodItemId: thali.id, quantity: 10 }, { foodItemId: tea.id, quantity: 20 }], "DELIVERED"); // 1000
  await api.call("PUT", `/food-items/${tea.id}`, { name: tea.name, category: "TEA", price: 12 });
  await order("2026-11-15", [{ foodItemId: tea.id, quantity: 25 }], "DELIVERED"); // 300 at the new price
  await order("2026-11-20", [{ foodItemId: thali.id, quantity: 5 }], "CANCELLED");
  o4 = await order("2026-11-21", [{ foodItemId: thali.id, quantity: 3 }]); // still pending
  await order("2026-12-02", [{ foodItemId: thali.id, quantity: 1 }], "DELIVERED"); // next month
});
after(() => api.close());

test("preview bills only delivered orders in the period, with GST split", async () => {
  const r = await api.call("GET", `/invoices/preview?companyId=${co.id}&periodStart=2026-11-01&periodEnd=2026-11-30&gstEnabled=true&gstRate=5`);
  assert.equal(r.status, 200);
  const pv = r.body.preview;
  assert.equal(pv.orders.length, 2);
  assert.equal(pv.items.filter((i) => i.description === tea.name).length, 2, "tea at two prices = two lines");
  assert.deepEqual([pv.subtotal, pv.cgstAmount, pv.sgstAmount, pv.totalAmount], ["1300", "32.5", "32.5", "1365"]);

  const bad = await api.call("GET", `/invoices/preview?companyId=${co.id}&periodStart=2026-11-30&periodEnd=2026-11-01`);
  assert.equal(bad.status, 400);
});

test("invoice links its orders, locks them and can't bill them twice", async () => {
  let r = await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2026-11-01", periodEnd: "2026-11-30", invoiceDate: "2026-12-01", gstEnabled: false });
  assert.equal(r.status, 201);
  inv = r.body.invoice;
  assert.equal(inv.totalAmount, "1300");
  assert.match(inv.invoiceNumber, /^INV-\d{4}-\d{4}$/);
  assert.equal(inv.status, "UNPAID");

  r = await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2026-11-01", periodEnd: "2026-11-30", invoiceDate: "2026-12-01" });
  assert.equal(r.status, 400, "nothing left to bill");

  r = await api.call("GET", `/orders/${o1.id}`);
  assert.equal(r.body.order.invoice?.id, inv.id);
  r = await api.call("PATCH", `/orders/${o1.id}/status`, { status: "CONFIRMED" });
  assert.equal(r.status, 409, "billed orders are locked");
  r = await api.call("PUT", `/orders/${o1.id}`, { companyId: co.id, orderDate: "2026-11-03", mealSession: "LUNCH", items: [{ foodItemId: tea.id, quantity: 1 }] });
  assert.equal(r.status, 409, "billed orders can't be edited");

  r = await api.call("GET", `/invoices/${inv.id}`);
  assert.equal(r.body.invoice.items.length, 3);
  assert.equal(r.body.invoice.orders.length, 2);
});

test("a late delivery gets its own supplementary invoice with GST", async () => {
  await api.call("PATCH", `/orders/${o4.id}/status`, { status: "DELIVERED" });
  let r = await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2026-11-01", periodEnd: "2026-11-30", invoiceDate: "2026-12-05", gstEnabled: true, gstRate: 5 });
  assert.equal(r.status, 201);
  inv2 = r.body.invoice;
  assert.equal(inv2.subtotal, "240");
  assert.equal(inv2.totalAmount, "252");

  r = await api.call("POST", "/invoices", { companyId: co.id, periodStart: "2026-11-01", periodEnd: "2026-11-30", invoiceDate: "2026-12-05", gstEnabled: true, gstRate: 0 });
  assert.equal(r.status, 400, "GST on needs a rate above 0");
});

test("payments: partial, overpay refused, concurrent overpay refused, then paid", async () => {
  let r = await api.call("POST", "/payments", { companyId: co.id, invoiceId: inv.id, amount: 500, paymentDate: "2026-12-10", method: "UPI", reference: "UTR123" });
  assert.equal(r.status, 201);
  p1 = r.body.payment;
  r = await api.call("GET", `/invoices/${inv.id}`);
  assert.equal(r.body.invoice.status, "PARTIALLY_PAID");
  assert.equal(r.body.invoice.amountPaid, "500");

  r = await api.call("POST", "/payments", { companyId: co.id, invoiceId: inv.id, amount: 800.01, paymentDate: "2026-12-11", method: "CASH" });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /800\.01.*800\.00/, "message names the amount and what is due");

  const both = await Promise.all([1, 2].map(() =>
    api.call("POST", "/payments", { companyId: co.id, invoiceId: inv.id, amount: 500, paymentDate: "2026-12-12", method: "CASH" })));
  assert.deepEqual(both.map((b) => b.status).sort(), [201, 400], "only one of two simultaneous payments fits");

  r = await api.call("POST", "/payments", { companyId: co.id, invoiceId: inv.id, amount: 300, paymentDate: "2026-12-13", method: "CHEQUE", reference: "CHQ 445" });
  assert.equal(r.status, 201);
  r = await api.call("GET", `/invoices/${inv.id}`);
  assert.equal(r.body.invoice.status, "PAID");
  assert.equal(r.body.invoice.amountPaid, "1300");

  r = await api.call("POST", "/payments", { companyId: co.id, invoiceId: inv.id, amount: 1, paymentDate: "2026-12-13", method: "CASH" });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /fully paid/);
});

test("opening balance payments and another company's invoice", async () => {
  let r = await api.call("POST", "/payments", { companyId: co.id, amount: 1200, paymentDate: "2026-12-14", method: "CASH" });
  assert.equal(r.status, 400, "more than the opening balance");
  r = await api.call("POST", "/payments", { companyId: co.id, amount: 400, paymentDate: "2026-12-14", method: "BANK_TRANSFER" });
  assert.equal(r.status, 201);
  r = await api.call("GET", `/companies/${co.id}/payables`);
  assert.equal(r.body.invoices.length, 1);
  assert.equal(r.body.invoices[0].id, inv2.id);
  assert.equal(r.body.openingBalanceDue, "600");

  const other = (await api.call("POST", "/companies", { name: `Other Co ${sfx}`, contactPerson: "C D", phone: "8888888888" })).body.company;
  r = await api.call("POST", "/payments", { companyId: other.id, invoiceId: inv2.id, amount: 10, paymentDate: "2026-12-14", method: "CASH" });
  assert.equal(r.status, 400);
});

test("ledger running balance matches opening + invoices − payments", async () => {
  // 1000 + 1300 + 252 − (500 + 500 + 300) − 400 = 852
  const L = (await api.call("GET", `/companies/${co.id}/ledger`)).body.ledger;
  assert.equal(L.summary.outstanding, "852");
  assert.equal(L.summary.totalInvoiced, "1552");
  assert.equal(L.summary.totalPaid, "1700");
  assert.equal(L.entries.length, 6);
  assert.equal(L.entries.at(-1).balance, "852");
  assert.equal(L.summary.unbilledDelivered.count, 1);
  assert.equal(L.summary.unbilledDelivered.amount, "80");
  const c = await api.call("GET", `/companies/${co.id}`);
  assert.equal(c.body.stats.outstanding, "852");
});

test("invoice PDF downloads as a real PDF", async () => {
  const res = await api.call("GET", `/invoices/${inv.id}/pdf`, undefined, { raw: true });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.match(res.headers.get("content-disposition"), new RegExp(`${inv.invoiceNumber}\\.pdf`));
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.ok(bytes.length > 1500);
});

test("small bill is a single 80 mm wide page", async () => {
  const res = await api.call("GET", `/invoices/${inv.id}/pdf?size=80mm`, undefined, { raw: true });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition"), new RegExp(`${inv.invoiceNumber}-bill\\.pdf`));
  const pdf = Buffer.from(await res.arrayBuffer()).toString("latin1");
  const pages = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
  assert.equal(pages.length, 1);
  assert.equal(Math.round((Number(pages[0][1]) / 72) * 25.4), 80);

  const bad = await api.call("GET", `/invoices/${inv.id}/pdf?size=huge`);
  assert.equal(bad.status, 400);
});

test("deleting a payment re-opens the invoice; invoices with payments can't be deleted", async () => {
  await api.call("DELETE", `/payments/${p1.id}`);
  let r = await api.call("GET", `/invoices/${inv.id}`);
  assert.equal(r.body.invoice.status, "PARTIALLY_PAID");
  assert.equal(r.body.invoice.amountPaid, "800");

  r = await api.call("DELETE", `/invoices/${inv.id}`);
  assert.equal(r.status, 409);
  r = await api.call("DELETE", `/invoices/${inv2.id}`);
  assert.equal(r.status, 200);
  r = await api.call("GET", `/orders/${o4.id}`);
  assert.equal(r.body.order.invoice, null, "its order can be billed again");
});

test("invoice and payment list filters", async () => {
  let r = await api.call("GET", `/invoices?companyId=${co.id}&open=yes`);
  assert.equal(r.body.invoices.length, 1);
  assert.equal(r.body.invoices[0].id, inv.id);
  r = await api.call("GET", `/payments?companyId=${co.id}&method=CASH`);
  assert.ok(r.body.payments.every((p) => p.method === "CASH"));
  assert.equal(r.body.pagination.total, 1);
});
