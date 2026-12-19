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
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

// "YYYY-MM-DD" for <input type="date">
export function toDateInput(value) {
  return value ? String(value).slice(0, 10) : "";
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const CATEGORIES = [
  { value: "BREAKFAST", label: "Breakfast" },
  { value: "TEA", label: "Tea" },
  { value: "LUNCH", label: "Lunch" },
  { value: "EVENING_SNACKS", label: "Evening Snacks" },
  { value: "OTHERS", label: "Others" },
];
export const categoryLabel = (v) => CATEGORIES.find((c) => c.value === v)?.label ?? v;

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
