// The business runs in India: "today" and "this month" are worked out in IST,
// whatever time zone the server itself runs in (Render uses UTC).
export const BUSINESS_TZ = "Asia/Kolkata";

// "YYYY-MM-DD" for a moment in the business time zone
export function businessDateString(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

// A "YYYY-MM-DD" calendar date as a Date at UTC midnight (how MySQL DATE values come back)
export const dateOnlyUTC = (s) => new Date(`${s}T00:00:00.000Z`);

export function addDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export function monthStart(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export const toISODate = (d) => d.toISOString().slice(0, 10);
