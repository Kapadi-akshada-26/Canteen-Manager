// Formatting helpers and labels shared across pages

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

export function formatCurrency(value) {
  return inr.format(Number(value ?? 0));
}

// MySQL DATE values arrive as "2026-12-18T00:00:00.000Z"; show the calendar date as stored
export function formatDate(value) {
  if (!value) return "—";
  const [y, m, d] = String(value).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
}

// "YYYY-MM-DD" for <input type="date">
export function toDateInput(value) {
  return value ? String(value).slice(0, 10) : "";
}

export function todayISO() {
  return nowInIndia().slice(0, 10);
}

// The date and time in India right now as "YYYY-MM-DDTHH:MM", for <input type="datetime-local">
export function nowInIndia() {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

// "13:30" -> "1:30 pm"
export function formatTime(value) {
  if (!value) return "—";
  const [h, m] = value.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

export const CATEGORIES = [
  { value: "BREAKFAST", label: "Breakfast" },
  { value: "TEA", label: "Tea" },
  { value: "LUNCH", label: "Lunch" },
  { value: "EVENING_SNACKS", label: "Evening Snacks" },
  { value: "OTHERS", label: "Others" },
];
export const categoryLabel = (v) => CATEGORIES.find((c) => c.value === v)?.label ?? v;

export const MEAL_SESSIONS = [
  { value: "BREAKFAST", label: "Breakfast" },
  { value: "MID_MORNING", label: "Mid-morning snacks" },
  { value: "LUNCH", label: "Lunch" },
  { value: "EVENING_SNACKS", label: "Evening snacks" },
  { value: "DINNER", label: "Dinner" },
  { value: "OTHER", label: "Other" },
];
export const mealLabel = (v) => MEAL_SESSIONS.find((m) => m.value === v)?.label ?? v;

export const DELIVERY_STATUSES = [
  { value: "PENDING", label: "Not delivered yet" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "UNDELIVERED", label: "Not delivered (failed)" },
  { value: "CANCELLED", label: "Cancelled" },
];
export const deliveryLabel = (v) => DELIVERY_STATUSES.find((s) => s.value === v)?.label ?? v;

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => ({ value: i + 1, label }));

// "Discount (5%)", or "Discount" when a fixed amount was given
export const discountLabel = (rate) => (rate === null ? "Discount" : `Discount (${Number(rate)}%)`);

export const BILLING_CYCLES = [
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
];
export const cycleLabel = (v) => BILLING_CYCLES.find((c) => c.value === v)?.label ?? v;

export const ORDER_STATUSES = [
  { value: "PENDING", label: "Pending", variant: "warning" },
  { value: "CONFIRMED", label: "Confirmed", variant: "info" },
  { value: "DELIVERED", label: "Delivered", variant: "success" },
  { value: "CANCELLED", label: "Cancelled", variant: "danger" },
];
export const statusInfo = (v) => ORDER_STATUSES.find((s) => s.value === v) ?? { label: v, variant: "muted" };

// Mirrors the server's allowed status changes (server/src/modules/orders/orders.service.js)
export const STATUS_TRANSITIONS = {
  PENDING: ["CONFIRMED", "DELIVERED", "CANCELLED"],
  CONFIRMED: ["PENDING", "DELIVERED", "CANCELLED"],
  DELIVERED: ["CONFIRMED"],
  CANCELLED: ["PENDING"],
};

export const INVOICE_STATUSES = [
  { value: "UNPAID", label: "Unpaid", variant: "danger" },
  { value: "PARTIALLY_PAID", label: "Partially paid", variant: "warning" },
  { value: "PAID", label: "Paid", variant: "success" },
];
export const invoiceStatusInfo = (v) => INVOICE_STATUSES.find((s) => s.value === v) ?? { label: v, variant: "muted" };

export const PAYMENT_METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "OTHER", label: "Other" },
];
export const methodLabel = (v) => PAYMENT_METHODS.find((m) => m.value === v)?.label ?? v;

// ----- Billing periods (all as "YYYY-MM-DD" strings in local time) -----
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

// The billing period containing `dateStr` for a cycle. Weeks run Monday to Sunday.
export function periodFor(cycle, dateStr) {
  const d = parse(dateStr);
  if (cycle === "DAILY") return { start: dateStr, end: dateStr };
  if (cycle === "WEEKLY") {
    const offset = (d.getDay() + 6) % 7; // days since Monday
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    return { start: iso(start), end: iso(end) };
  }
  const start = new Date(d.getFullYear(), d.getMonth(), 1);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { start: iso(start), end: iso(end) };
}

// The most recent complete period before today (e.g. last month for monthly billing)
export function previousPeriod(cycle) {
  const today = parse(todayISO());
  if (cycle === "DAILY") return periodFor(cycle, iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)));
  if (cycle === "WEEKLY") return periodFor(cycle, iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7)));
  return periodFor(cycle, iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)));
}
