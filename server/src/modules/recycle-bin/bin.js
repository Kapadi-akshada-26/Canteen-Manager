import { toISODate } from "../../utils/dates.js";

export const RECORD_TYPES = ["ORDER", "INVOICE", "PAYMENT", "COMPANY", "FOOD_ITEM", "CUSTOMER", "CUSTOMER_PURCHASE", "CUSTOMER_PAYMENT"];

// For the summary texts: "₹1,250.00" and "05 Dec 2026"
export const rupees = (d) => `₹${Number(d).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const day = (d) =>
  new Date(toISODate(d)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * Saves a full copy of a record in the recycle bin. Call it in the same transaction, just before the
 * record is deleted. `data` is the record with everything that is deleted along with it.
 */
export async function moveToBin(tx, { type, data, label, summary, reason = null, deletedBy }) {
  await tx.deletedRecord.create({
    data: {
      type,
      recordId: data.id,
      label: label.slice(0, 191),
      summary: summary.slice(0, 500),
      data: JSON.parse(JSON.stringify(data)), // dates and decimals become text
      reason,
      deletedBy,
    },
  });
}
