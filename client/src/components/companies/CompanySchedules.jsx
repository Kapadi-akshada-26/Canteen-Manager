import { useState } from "react";
import { Ban, Pause, Pencil, Play, Plus } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { WEEKDAYS, formatDate, formatTime, mealLabel } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState } from "@/components/common";
import ScheduleFormDialog from "@/components/companies/ScheduleFormDialog";

const STATUS = { ACTIVE: ["Active", "success"], PAUSED: ["Paused", "warning"], CANCELLED: ["Cancelled", "muted"] };
const daysText = (days) => (days.length === 7 ? "Every day" : WEEKDAYS.filter((d) => days.includes(d.value)).map((d) => d.label).join(", "));

// The company's usual orders. Each one creates a normal, editable order for the day.
export default function CompanySchedules({ companyId, canAdd, onOrdersCreated }) {
  const { data, loading, error, reload } = useFetch("/schedules", { companyId });
  const [editing, setEditing] = useState(null); // null = closed, {} = new, or a schedule
  const schedules = (data?.schedules ?? []).filter((s) => s.status !== "CANCELLED");

  function saved(generated) {
    reload();
    if (!generated?.length) return;
    toast.success(`Today's order ${generated.map((o) => o.orderNumber).join(", ")} was created`);
    onOrdersCreated?.();
  }

  async function setStatus(s, status) {
    if (status === "CANCELLED" && !window.confirm(`Cancel the ${mealLabel(s.mealSession).toLowerCase()} schedule? Orders it already created stay.`)) return;
    try {
      const res = await api.patch(`/schedules/${s.id}/status`, { status });
      saved(res.data.generated);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="flex flex-row items-center justify-between pb-4">
        <CardTitle>Regular orders</CardTitle>
        {canAdd && (
          <Button variant="outline" size="sm" onClick={() => setEditing({})}>
            <Plus /> Add schedule
          </Button>
        )}
      </CardHeader>
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : schedules.length === 0 ? (
        <EmptyState title="No regular orders" description="Add a schedule if this company orders the same meals most days. You can still change any day's quantities." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Meal</TableHead>
              <TableHead>Days</TableHead>
              <TableHead>Usual items</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {schedules.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="align-top font-medium">
                  {mealLabel(s.mealSession)}
                  {s.requestedDeliveryTime && (
                    <p className="text-xs font-normal text-muted-foreground">Deliver by {formatTime(s.requestedDeliveryTime)}</p>
                  )}
                </TableCell>
                <TableCell className="align-top">
                  {daysText(s.weekdays)}
                  <p className="text-xs text-muted-foreground">
                    From {formatDate(s.startDate)}
                    {s.endDate && ` to ${formatDate(s.endDate)}`}
                  </p>
                </TableCell>
                <TableCell className="min-w-40 align-top whitespace-normal">
                  {s.items.map((i) => (
                    <span key={i.id} className="block">
                      {i.quantity} × {i.foodItem.name}
                      {!i.foodItem.isActive && <span className="text-muted-foreground"> (inactive)</span>}
                    </span>
                  ))}
                </TableCell>
                <TableCell className="align-top">
                  <Badge variant={STATUS[s.status][1]}>{STATUS[s.status][0]}</Badge>
                  <p className="mt-1 text-xs text-muted-foreground">{s.autoGenerate ? "Automatic" : "By hand"}</p>
                </TableCell>
                <TableCell className="text-right align-top">
                  <Button variant="ghost" size="icon" aria-label="Edit schedule" onClick={() => setEditing(s)}>
                    <Pencil className="text-muted-foreground" />
                  </Button>
                  {s.status === "ACTIVE" ? (
                    <Button variant="ghost" size="icon" aria-label="Pause schedule" onClick={() => setStatus(s, "PAUSED")}>
                      <Pause className="text-muted-foreground" />
                    </Button>
                  ) : (
                    <Button variant="ghost" size="icon" aria-label="Resume schedule" onClick={() => setStatus(s, "ACTIVE")}>
                      <Play className="text-muted-foreground" />
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" aria-label="Cancel schedule" onClick={() => setStatus(s, "CANCELLED")}>
                    <Ban className="text-muted-foreground" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <ScheduleFormDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        companyId={companyId}
        schedule={editing?.id ? editing : null}
        onSaved={saved}
      />
    </Card>
  );
}
