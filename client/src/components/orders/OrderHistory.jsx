import { formatDate, formatDateTime, formatTime, mealLabel } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const ACTIONS = {
  CREATED: "Order created",
  EDITED: "Order changed",
  CONFIRMED: "Confirmed",
  DELIVERED: "Delivered",
  UNDELIVERED: "Marked not delivered",
  CANCELLED: "Cancelled",
  REOPENED: "Reopened",
  RESTORED: "Restored from the recycle bin",
};
const FIELDS = {
  company: ["Company"],
  orderDate: ["Date", formatDate],
  mealSession: ["Meal", mealLabel],
  requestedDeliveryTime: ["Deliver by", formatTime],
  notes: ["Notes"],
};

// One line per change, such as "Poha: 40 → 55"
export function describeChange({ field, item, from, to }) {
  if (field === "quantity") return `${item}: ${from} → ${to}`;
  if (!FIELDS[field]) return null; // the action's name already says it
  const [label, format = (v) => v || "—"] = FIELDS[field];
  return `${label}: ${format(from)} → ${format(to)}`;
}

const itemsText = (snapshot) => snapshot.items.map((i) => `${i.quantity} × ${i.itemName}`).join(", ");

// Everything that happened to an order, oldest first
export default function OrderHistory({ changes }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Order history</CardTitle>
      </CardHeader>
      <CardContent>
        {changes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Changes made from now on are listed here.</p>
        ) : (
          <ol className="grid gap-4 text-sm">
            {changes.map((c) => (
              <li key={c.id}>
                <p className="font-medium">{ACTIONS[c.action]}</p>
                {["CREATED", "CONFIRMED"].includes(c.action) && <p>{itemsText(c.snapshot)}</p>}
                {c.changes.map(describeChange).filter(Boolean).map((text) => (
                  <p key={text}>{text}</p>
                ))}
                {c.reason && <p>Reason: {c.reason}</p>}
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(c.createdAt)} · {c.changedBy}
                </p>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
