import { readSheet } from "read-excel-file/node";
import { AppError } from "../../utils/AppError.js";

const text = (v) => (v === null || v === undefined || v instanceof Date ? "" : String(v).replace(/\s+/g, " ").trim());
const pad = (n) => String(n).padStart(2, "0");

// "1:30 pm", "13.30", an Excel time or a fraction of a day -> "13:30". Returns null if it is not a time.
export function readTime(value) {
  if (value instanceof Date || typeof value === "number") {
    const ms = value instanceof Date ? value.getTime() : (value % 1) * 86400000;
    const minutes = ((Math.round(ms / 60000) % 1440) + 1440) % 1440;
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }
  const m = /^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*(am|pm)?$/i.exec(text(value));
  if (!m || (!m[2] && !m[3])) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  if (m[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0);
  }
  return hour < 24 && minute < 60 ? `${pad(hour)}:${pad(minute)}` : null;
}

/**
 * Reads the first sheet of an Excel file: one row per company, one column per food.
 * The heading row is the first one with a "Company" cell. A heading that ends in "time" holds
 * delivery times for the column or meal it names, e.g. "lunch time".
 * Nothing is saved here; whatever can't be read is listed in `issues`.
 */
export async function readDailySheet(buffer) {
  let grid;
  try {
    grid = await readSheet(buffer);
  } catch {
    throw new AppError(400, "This file could not be read. Save it in Excel as .xlsx and try again.");
  }
  const top = grid.slice(0, 20).findIndex((row) => row.some((c) => /^company\b/i.test(text(c))));
  if (top === -1) throw new AppError(400, 'No "Company Name" heading was found on the first sheet.');

  const issues = [];
  const headings = grid[top].map(text);
  const companyAt = headings.findIndex((h) => /^company\b/i.test(h));
  const columns = [];
  headings.forEach((name, at) => {
    if (!name || at === companyAt) return;
    if (columns.some((c) => c.heading.toLowerCase() === name.toLowerCase())) return issues.push(`Two columns are called "${name}". Only the first was used.`);
    const time = /^(.+?)\s+(?:time|timing|timings)$/i.exec(name);
    columns.push({ at, heading: name, name: (time ? time[1] : name).slice(0, 100), isTime: Boolean(time) });
  });

  const rows = [];
  grid.slice(top + 1).forEach((cells, i) => {
    const row = top + 2 + i;
    const company = text(cells[companyAt]);
    const filled = columns.filter((c) => text(cells[c.at]) || cells[c.at] instanceof Date);
    if (!company) {
      if (filled.length) issues.push(`Row ${row} has no company name, so it was left out.`);
      return;
    }
    if (/^(grand )?total\b/i.test(company)) return;
    if (rows.some((r) => r.company.toLowerCase() === company.toLowerCase())) {
      issues.push(`${company} is on two rows. Row ${row} was left out.`);
      return;
    }
    const quantities = {};
    const times = {};
    for (const c of filled) {
      const value = cells[c.at];
      if (c.isTime) {
        const time = readTime(value);
        if (time) times[c.name] = time;
        else issues.push(`${company}, ${c.heading}: "${text(value)}" is not a time.`);
      } else {
        const n = value instanceof Date ? NaN : Number(text(value).replaceAll(",", ""));
        if (Number.isInteger(n) && n >= 0 && n <= 100000) quantities[c.name] = n;
        else issues.push(`${company}, ${c.heading}: "${value instanceof Date ? "a date" : text(value)}" is not a whole number.`);
      }
    }
    rows.push({ company, quantities, times });
  });
  return { columns: columns.filter((c) => !c.isTime).map((c) => c.name), rows, issues };
}
