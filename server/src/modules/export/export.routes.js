import { Router } from "express";
import { Prisma } from "@prisma/client";
import writeExcelFile from "write-excel-file/node";
import { prisma } from "../../lib/prisma.js";
import { businessDateString } from "../../utils/dates.js";
import { MEAL_LABEL } from "../../utils/validators.js";

// "PARTIALLY_PAID" -> "Partially paid"
const words = (code) => code.charAt(0) + code.slice(1).toLowerCase().replaceAll("_", " ");
const inIndia = (date) => date && new Date(date.getTime() + 5.5 * 60 * 60 * 1000); // Excel has no time zones

const column = (type, format, defaultWidth) => (header, value, width = defaultWidth) => ({
  header: { value: header, fontWeight: "bold" },
  width,
  cell: (row) => {
    const v = value(row);
    if (v === null || v === undefined || v === "") return null;
    return { type, value: type === Number ? Number(v) : v, ...(format && { format }) };
  },
});
const text = column(String, null, 20);
const number = column(Number, null, 10);
const rupees = column(Number, "#,##0.00", 14);
const date = column(Date, "dd mmm yyyy", 13);
const dateTime = column(Date, "dd mmm yyyy hh:mm", 19);

// What an order line cost to make, or null if the item has no cost price
const costOf = (item) => (item.unitCost ?? item.foodItem?.costPrice)?.mul(item.quantity) ?? null;

const company = { select: { name: true } };

async function sheets() {
  const [companies, menu, orders, invoices, payments, customers] = await Promise.all([
    prisma.company.findMany({ orderBy: { name: "asc" } }),
    prisma.foodItem.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }] }),
    prisma.order.findMany({
      orderBy: [{ orderDate: "asc" }, { id: "asc" }],
      include: { company, items: { orderBy: { id: "asc" }, include: { foodItem: { select: { costPrice: true } } } }, invoice: { select: { invoiceNumber: true } } },
    }),
    prisma.invoice.findMany({ orderBy: [{ invoiceDate: "asc" }, { id: "asc" }], include: { company } }),
    prisma.payment.findMany({
      orderBy: [{ paymentDate: "asc" }, { id: "asc" }],
      include: { company, allocations: { orderBy: { id: "asc" }, include: { invoice: { select: { invoiceNumber: true } } } } },
    }),
    prisma.customer.findMany({
      orderBy: { name: "asc" },
      include: { purchases: { include: { items: { include: { foodItem: { select: { costPrice: true } } } } } }, payments: true },
    }),
  ]);
  const total = (rows, key) => rows.reduce((sum, r) => sum.add(r[key]), new Prisma.Decimal(0));
  const byDate = (key) => (a, b) => a[key] - b[key] || a.id - b.id;

  return [
    {
      sheet: "Companies",
      objects: companies,
      columns: [
        text("Company", (c) => c.name, 30),
        text("Contact person", (c) => c.contactPerson),
        text("Phone", (c) => c.phone, 16),
        text("Email", (c) => c.email, 26),
        text("GST number", (c) => c.gstNumber),
        text("Address", (c) => c.address, 40),
        text("Billing", (c) => words(c.billingCycle), 12),
        number("Usual discount %", (c) => c.discountRate, 17),
        rupees("Opening balance", (c) => c.openingBalance, 17),
        text("Status", (c) => (c.isActive ? "Active" : "Inactive"), 10),
      ],
    },
    {
      sheet: "Menu",
      objects: menu,
      columns: [
        text("Item", (f) => f.name, 30),
        text("Category", (f) => words(f.category)),
        rupees("Price", (f) => f.price),
        rupees("Cost", (f) => f.costPrice),
        text("Status", (f) => (f.isActive ? "Active" : "Inactive"), 10),
      ],
    },
    {
      sheet: "Orders",
      objects: orders,
      columns: [
        text("Order", (o) => o.orderNumber, 18),
        date("Date", (o) => o.orderDate),
        text("Company", (o) => o.company.name, 30),
        text("Meal", (o) => MEAL_LABEL[o.mealSession]),
        dateTime("Received", (o) => inIndia(o.placedAt)),
        text("Deliver by", (o) => o.requestedDeliveryTime, 11),
        text("Status", (o) => words(o.status), 12),
        text("Delivery", (o) => words(o.deliveryStatus), 12),
        rupees("Amount", (o) => o.totalAmount),
        text("Bill", (o) => o.invoice?.invoiceNumber, 16),
        text("Notes", (o) => o.notes, 30),
      ],
    },
    {
      sheet: "Order items",
      objects: orders.flatMap((o) => o.items.map((item) => ({ ...item, order: o }))),
      columns: [
        text("Order", (i) => i.order.orderNumber, 18),
        date("Date", (i) => i.order.orderDate),
        text("Company", (i) => i.order.company.name, 30),
        text("Meal", (i) => MEAL_LABEL[i.order.mealSession]),
        text("Status", (i) => words(i.order.status), 12),
        text("Item", (i) => i.itemName, 30),
        number("Quantity", (i) => i.quantity),
        rupees("Price", (i) => i.unitPrice),
        rupees("Amount", (i) => i.lineTotal),
        rupees("Cost", (i) => costOf(i)),
        rupees("Profit", (i) => costOf(i) && i.lineTotal.sub(costOf(i))),
      ],
    },
    {
      sheet: "Bills",
      objects: invoices,
      columns: [
        text("Bill", (i) => i.invoiceNumber, 16),
        date("Date", (i) => i.invoiceDate),
        text("Company", (i) => i.company.name, 30),
        date("From", (i) => i.periodStart),
        date("To", (i) => i.periodEnd),
        rupees("Subtotal", (i) => i.subtotal),
        rupees("Discount", (i) => i.discountAmount),
        rupees("GST", (i) => i.cgstAmount.add(i.sgstAmount)),
        rupees("Total", (i) => i.totalAmount),
        rupees("Paid", (i) => i.amountPaid),
        rupees("Due", (i) => i.totalAmount.sub(i.amountPaid)),
        text("Status", (i) => words(i.status), 15),
      ],
    },
    {
      sheet: "Payments",
      objects: payments,
      columns: [
        date("Date", (p) => p.paymentDate),
        text("Company", (p) => p.company.name, 30),
        rupees("Amount", (p) => p.amount),
        text("Method", (p) => (p.method === "UPI" ? "UPI" : words(p.method)), 15),
        text("For", (p) => p.allocations.map((a) => a.invoice?.invoiceNumber ?? "Opening balance").join(", "), 24),
        text("Reference", (p) => p.reference),
        text("Notes", (p) => p.notes, 30),
      ],
    },
    {
      sheet: "Credit customers",
      objects: customers,
      columns: [
        text("Customer", (c) => c.name, 30),
        text("Phone", (c) => c.phone, 16),
        rupees("Old balance", (c) => c.openingBalance),
        rupees("Purchases", (c) => total(c.purchases, "totalAmount")),
        rupees("Paid", (c) => total(c.payments, "amount")),
        rupees("Owes", (c) => c.openingBalance.add(total(c.purchases, "totalAmount")).sub(total(c.payments, "amount"))),
        text("Status", (c) => (c.isActive ? "Active" : "Inactive"), 10),
        text("Notes", (c) => c.notes, 30),
      ],
    },
    {
      sheet: "Customer purchases",
      objects: customers
        .flatMap((c) => c.purchases.map((p) => ({ ...p, customer: c })))
        .sort(byDate("purchaseDate"))
        .flatMap((p) => p.items.map((item) => ({ ...item, purchase: p }))),
      columns: [
        date("Date", (i) => i.purchase.purchaseDate),
        text("Customer", (i) => i.purchase.customer.name, 30),
        text("Item", (i) => i.itemName, 30),
        number("Quantity", (i) => i.quantity),
        rupees("Price", (i) => i.unitPrice),
        rupees("Amount", (i) => i.lineTotal),
        rupees("Cost", (i) => costOf(i)),
        rupees("Profit", (i) => costOf(i) && i.lineTotal.sub(costOf(i))),
      ],
    },
    {
      sheet: "Customer payments",
      objects: customers.flatMap((c) => c.payments.map((p) => ({ ...p, customer: c }))).sort(byDate("paymentDate")),
      columns: [
        date("Date", (p) => p.paymentDate),
        text("Customer", (p) => p.customer.name, 30),
        rupees("Amount", (p) => p.amount),
        text("Method", (p) => (p.method === "UPI" ? "UPI" : words(p.method)), 15),
        text("Notes", (p) => p.notes, 30),
      ],
    },
  ].map(({ sheet, objects, columns }) => ({
    sheet,
    data: [columns.map((c) => c.header), ...objects.map((row) => columns.map((c) => c.cell(row)))],
    columns: columns.map(({ width }) => ({ width })),
    stickyRowsCount: 1,
  }));
}

const router = Router();

// Everything in one Excel file, one sheet per kind of record. Deleted records are not included.
router.get("/", async (_req, res) => {
  const file = await writeExcelFile(await sheets()).toBuffer();
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="MealFlow-${businessDateString()}.xlsx"`);
  res.send(file);
});

export default router;
