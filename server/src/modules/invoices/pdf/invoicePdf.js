import PDFDocument from "pdfkit";
import { Decimal } from "../../../lib/money.js";
import { MEAL_LABEL } from "../../../utils/validators.js";
import { discountLabel } from "./discountLabel.js";
import { amountInWords } from "../../../utils/words.js";

// Built-in PDF fonts have no ₹ glyph, so amounts are printed as "Rs. 1,234.50"
const money = (v) =>
  `Rs. ${Number(new Decimal(v ?? 0).toFixed(2)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (d) =>
  new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

const C = { primary: "#02332F", teal: "#0D9488", text: "#1F2A28", muted: "#5B6B66", line: "#D6DFDA", band: "#EEF5F2" };
const M = 40; // page margin

/**
 * Writes an invoice PDF to `stream`.
 * account = { previousBalance, totalPayable } for the account summary box.
 */
export function renderInvoicePdf(stream, { invoice, settings, account }) {
  const doc = new PDFDocument({ size: "A4", margin: M, info: { Title: `Invoice ${invoice.invoiceNumber}`, Author: settings.businessName } });
  doc.pipe(stream);
  const W = doc.page.width - M * 2;
  const right = doc.page.width - M;

  // ----- Header band -----
  doc.rect(0, 0, doc.page.width, 110).fill(C.primary);
  doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(20).text(settings.businessName, M, 30, { width: W * 0.6 });
  doc.font("Helvetica").fontSize(9).fillColor("#CFE3DD");
  const contact = [settings.address, [settings.phone, settings.email].filter(Boolean).join("  |  "), settings.gstNumber ? `GSTIN: ${settings.gstNumber}` : null]
    .filter(Boolean)
    .join("\n");
  doc.text(contact, M, doc.y + 4, { width: W * 0.6 });
  doc.font("Helvetica-Bold").fontSize(22).fillColor("#FFFFFF").text(invoice.gstEnabled ? "TAX INVOICE" : "INVOICE", M, 32, { width: W, align: "right" });
  doc.font("Helvetica").fontSize(10).fillColor("#CFE3DD").text(invoice.invoiceNumber, M, 60, { width: W, align: "right" });

  // ----- Bill to / invoice details -----
  let y = 135;
  const c = invoice.company;
  doc.fillColor(C.muted).font("Helvetica-Bold").fontSize(8).text("BILL TO", M, y);
  doc.fillColor(C.text).font("Helvetica-Bold").fontSize(11).text(c.name, M, y + 12, { width: W * 0.55 });
  doc.font("Helvetica").fontSize(9).fillColor(C.text);
  const billTo = [c.billingAddress || c.address, `Attn: ${c.contactPerson}  |  ${c.phone}`, c.gstNumber ? `GSTIN: ${c.gstNumber}` : null]
    .filter(Boolean)
    .join("\n");
  doc.text(billTo, M, doc.y + 2, { width: W * 0.55 });
  const leftBottom = doc.y;

  const details = [
    ["Invoice no.", invoice.invoiceNumber],
    ["Invoice date", date(invoice.invoiceDate)],
    ["Billing period", `${date(invoice.periodStart)} to ${date(invoice.periodEnd)}`],
    ["Orders included", String(invoice.orders.length)],
  ];
  let dy = y;
  for (const [k, v] of details) {
    doc.font("Helvetica").fontSize(9).fillColor(C.muted).text(k, M + W * 0.58, dy, { width: W * 0.17 });
    doc.font("Helvetica-Bold").fillColor(C.text).text(v, M + W * 0.75, dy, { width: W * 0.25, align: "right" });
    dy += 15;
  }
  y = Math.max(leftBottom, dy) + 20;

  // ----- Items table -----
  const cols = [
    { label: "#", x: M, w: 22, align: "left" },
    { label: "Item", x: M + 22, w: W - 22 - 60 - 80 - 90, align: "left" },
    { label: "Qty", x: right - 230, w: 60, align: "right" },
    { label: "Rate", x: right - 170, w: 80, align: "right" },
    { label: "Amount", x: right - 90, w: 90, align: "right" },
  ];
  const header = () => {
    doc.rect(M, y, W, 22).fill(C.band);
    doc.fillColor(C.primary).font("Helvetica-Bold").fontSize(9);
    for (const col of cols) doc.text(col.label, col.x + (col.align === "left" ? 6 : -6), y + 7, { width: col.w, align: col.align });
    y += 22;
  };
  header();
  doc.font("Helvetica").fontSize(9).fillColor(C.text);
  let session = null;
  invoice.items.forEach((it, i) => {
    const newSession = it.mealSession && it.mealSession !== session;
    if (y > doc.page.height - (newSession ? 220 : 200)) {
      doc.addPage();
      y = M;
      header();
      doc.font("Helvetica").fontSize(9).fillColor(C.text);
    }
    if (newSession) {
      session = it.mealSession;
      doc.font("Helvetica-Bold").fontSize(8).fillColor(C.teal).text(MEAL_LABEL[session].toUpperCase(), M + 6, y + 8, { lineBreak: false });
      doc.font("Helvetica").fontSize(9).fillColor(C.text);
      y += 20;
    }
    const cells = [String(i + 1), it.description, String(it.quantity), money(it.unitPrice), money(it.lineTotal)];
    cols.forEach((col, ci) => doc.text(cells[ci], col.x + (col.align === "left" ? 6 : -6), y + 7, { width: col.w, align: col.align }));
    y += 22;
    doc.moveTo(M, y).lineTo(right, y).lineWidth(0.5).strokeColor(C.line).stroke();
  });

  // ----- Totals -----
  y += 12;
  const tx = right - 230;
  const totalRow = (label, value, bold = false, color = C.text) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 11 : 9).fillColor(color);
    doc.text(label, tx, y, { width: 140, lineBreak: false });
    doc.text(value, tx + 130, y, { width: 100, align: "right", lineBreak: false });
    y += bold ? 18 : 15;
  };
  totalRow("Subtotal", money(invoice.subtotal));
  if (Number(invoice.discountAmount) > 0) totalRow(discountLabel(invoice), `- ${money(invoice.discountAmount)}`);
  if (invoice.gstEnabled) {
    const half = Number(invoice.gstRate) / 2;
    totalRow(`CGST @ ${half}%`, money(invoice.cgstAmount));
    totalRow(`SGST @ ${half}%`, money(invoice.sgstAmount));
  }
  doc.moveTo(tx, y).lineTo(right, y).lineWidth(0.8).strokeColor(C.primary).stroke();
  y += 6;
  totalRow("Invoice total", money(invoice.totalAmount), true, C.primary);
  totalRow("Payments received", `- ${money(invoice.amountPaid)}`);
  totalRow("Balance due", money(new Decimal(invoice.totalAmount).sub(invoice.amountPaid)), true);

  y += 6;
  doc.font("Helvetica-Oblique").fontSize(8.5).fillColor(C.muted).text(`Invoice total in words: ${amountInWords(invoice.totalAmount)}`, M, y, { width: W });
  y = doc.y + 16;

  // ----- Account summary (previous dues) -----
  if (Number(account.previousBalance) !== 0) {
    const boxW = 300;
    const bx = right - boxW;
    doc.roundedRect(bx, y, boxW, 66, 6).lineWidth(0.8).strokeColor(C.line).stroke();
    doc.font("Helvetica-Bold").fontSize(8).fillColor(C.muted).text("ACCOUNT SUMMARY", bx + 12, y + 10, { lineBreak: false });
    doc.font("Helvetica").fontSize(9).fillColor(C.text);
    doc.text("Previous outstanding balance", bx + 12, y + 26, { width: 170, lineBreak: false });
    doc.text(money(account.previousBalance), bx + boxW - 112, y + 26, { width: 100, align: "right", lineBreak: false });
    doc.font("Helvetica-Bold").fillColor(C.primary);
    doc.text("Total amount payable", bx + 12, y + 44, { width: 170, lineBreak: false });
    doc.text(money(account.totalPayable), bx + boxW - 112, y + 44, { width: 100, align: "right", lineBreak: false });
    y += 82;
  }

  // ----- Payment details & footer -----
  if (settings.paymentDetails) {
    doc.font("Helvetica-Bold").fontSize(9).fillColor(C.primary).text("PAYMENT DETAILS", M, y);
    doc.font("Helvetica").fontSize(9).fillColor(C.text).text(settings.paymentDetails, M, doc.y + 3, { width: W * 0.6 });
    y = doc.y + 12;
  }
  if (invoice.notes) {
    doc.font("Helvetica-Bold").fontSize(9).fillColor(C.primary).text("NOTES", M, y);
    doc.font("Helvetica").fontSize(9).fillColor(C.text).text(invoice.notes, M, doc.y + 3, { width: W });
  }

  const footer = settings.invoiceFooter || "Thank you for your business.";
  doc.font("Helvetica").fontSize(8).fillColor(C.muted).text(footer, M, doc.page.height - M - 24, { width: W, align: "center" });
  doc.text("This is a computer-generated invoice.", M, doc.page.height - M - 12, { width: W, align: "center" });

  renderOrderList(doc, invoice, { W, right });
  doc.end();
}

// Last pages: every order on the invoice, so the company can check each day's quantities
function renderOrderList(doc, invoice, { W, right }) {
  const bottom = doc.page.height - M;
  let y;
  const newPage = (title) => {
    doc.addPage();
    doc.font("Helvetica-Bold").fontSize(12).fillColor(C.primary).text(title, M, M);
    y = M + 24;
  };
  newPage(`Orders on ${invoice.invoiceNumber}`);
  for (const o of invoice.orders) {
    const lines = o.items.map((i) => `${i.itemName}: ${i.quantity} x ${money(i.unitPrice)}`).join("\n");
    doc.font("Helvetica").fontSize(9);
    const h = Math.max(doc.heightOfString(lines, { width: W * 0.45 }), 24);
    if (y + h + 12 > bottom) newPage(`Orders on ${invoice.invoiceNumber} (continued)`);
    doc.font("Helvetica-Bold").fillColor(C.text).text(date(o.orderDate), M, y + 6, { width: W * 0.35, lineBreak: false });
    doc.font("Helvetica").fontSize(8).fillColor(C.muted).text(`${MEAL_LABEL[o.mealSession]}  |  ${o.orderNumber}`, M, y + 18, { width: W * 0.35, lineBreak: false });
    doc.fontSize(9).fillColor(C.text).text(lines, M + W * 0.36, y + 6, { width: W * 0.45 });
    doc.font("Helvetica-Bold").text(money(o.totalAmount), right - 90, y + 6, { width: 90, align: "right", lineBreak: false });
    y += h + 12;
    doc.moveTo(M, y).lineTo(right, y).lineWidth(0.5).strokeColor(C.line).stroke();
  }
}
