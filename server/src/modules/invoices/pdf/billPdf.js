import PDFDocument from "pdfkit";
import { Decimal } from "../../../lib/money.js";
import { MEAL_LABEL } from "../../../utils/validators.js";
import { discountLabel } from "./discountLabel.js";
import { amountInWords } from "../../../utils/words.js";

// Small bill for an 80 mm receipt (thermal) printer. Black only, because these printers have no colour.
const MM = 72 / 25.4;
const PAGE_W = 80 * MM;
const M = 4 * MM; // receipt printers can print about 72 of the 80 mm
const W = PAGE_W - M * 2;
const MAX_H = 14000; // a PDF page can't be taller than 14,400 points

const num = (v) =>
  Number(new Decimal(v ?? 0).toFixed(2)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (d) =>
  new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

/** Draws the bill and returns the y position where it ends. */
function draw(doc, { invoice, settings, account }) {
  let y = M;
  const font = (bold, size) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size);
  const para = (text, { bold = false, size = 8, align = "left", gap = 2 } = {}) => {
    if (!text) return;
    font(bold, size).text(text, M, y, { width: W, align });
    y = doc.y + gap;
  };
  // A label on the left (wraps if long) and a value on the right
  const row = (label, value, { bold = false, size = 8, gap = 3 } = {}) => {
    font(bold, size);
    const valueW = doc.widthOfString(value) + 1;
    const labelW = W - valueW - 6;
    const h = doc.heightOfString(label, { width: labelW });
    doc.text(label, M, y, { width: labelW });
    doc.text(value, PAGE_W - M - valueW, y, { width: valueW, align: "right", lineBreak: false });
    y += h + gap;
  };
  const rule = (dashed = true) => {
    y += 2;
    doc.moveTo(M, y).lineTo(PAGE_W - M, y).lineWidth(dashed ? 0.6 : 1);
    if (dashed) doc.dash(2, { space: 2 });
    doc.stroke().undash();
    y += 5;
  };

  doc.fillColor("#000000").strokeColor("#000000");

  // Canteen
  para(settings.businessName, { bold: true, size: 13, align: "center", gap: 3 });
  para(settings.address, { align: "center" });
  para([settings.phone, settings.email].filter(Boolean).join("  |  "), { align: "center" });
  if (settings.gstNumber) para(`GSTIN: ${settings.gstNumber}`, { align: "center" });
  rule();

  // Bill and customer
  para(invoice.gstEnabled ? "TAX INVOICE" : "INVOICE", { bold: true, size: 10, align: "center", gap: 4 });
  row("Bill no.", invoice.invoiceNumber, { bold: true });
  row("Date", date(invoice.invoiceDate));
  row("Period", `${date(invoice.periodStart)} to ${date(invoice.periodEnd)}`);
  row("Orders", String(invoice.orders.length));
  rule();
  const c = invoice.company;
  para(c.name, { bold: true, size: 9 });
  para(c.billingAddress || c.address);
  if (c.gstNumber) para(`GSTIN: ${c.gstNumber}`);
  rule();

  // Items: name on one line, quantity x rate and amount below it
  row("Item", "Amount (Rs.)", { bold: true });
  rule();
  let session = null;
  for (const it of invoice.items) {
    if (it.mealSession && it.mealSession !== session) {
      session = it.mealSession;
      para(MEAL_LABEL[session].toUpperCase(), { size: 7, gap: 3 });
    }
    para(it.description, { bold: true, size: 8.5, gap: 1 });
    row(`${it.quantity} x ${num(it.unitPrice)}`, num(it.lineTotal), { size: 8.5, gap: 5 });
  }
  rule();

  // Totals
  row("Subtotal", num(invoice.subtotal));
  if (Number(invoice.discountAmount) > 0) row(discountLabel(invoice), `- ${num(invoice.discountAmount)}`);
  if (invoice.gstEnabled) {
    const half = Number(invoice.gstRate) / 2;
    row(`CGST @ ${half}%`, num(invoice.cgstAmount));
    row(`SGST @ ${half}%`, num(invoice.sgstAmount));
  }
  rule(false);
  row("TOTAL", `Rs. ${num(invoice.totalAmount)}`, { bold: true, size: 12, gap: 0 });
  rule(false);
  para(amountInWords(invoice.totalAmount), { size: 7, gap: 4 });
  if (Number(invoice.amountPaid) > 0) {
    row("Paid", num(invoice.amountPaid));
    row("Balance due", num(new Decimal(invoice.totalAmount).sub(invoice.amountPaid)), { bold: true, size: 9 });
  }
  if (Number(account.previousBalance) !== 0) {
    row("Previous balance", num(account.previousBalance));
    row("Total payable", num(account.totalPayable), { bold: true, size: 9 });
  }

  if (settings.paymentDetails) {
    rule();
    para("Pay to", { bold: true });
    para(settings.paymentDetails);
  }
  if (invoice.notes) {
    rule();
    para(invoice.notes);
  }
  rule();
  para(settings.invoiceFooter || "Thank you for your business.", { align: "center" });
  return y + M;
}

/** Writes the 80 mm bill to `stream`. The page is exactly as long as the bill, so no paper is wasted. */
export function renderBillPdf(stream, data) {
  const open = (height) =>
    new PDFDocument({ size: [PAGE_W, height], margin: 0, info: { Title: `Bill ${data.invoice.invoiceNumber}`, Author: data.settings.businessName } });
  const height = Math.min(Math.ceil(draw(open(MAX_H), data)), MAX_H);
  const doc = open(height);
  doc.pipe(stream);
  draw(doc, data);
  doc.end();
}
