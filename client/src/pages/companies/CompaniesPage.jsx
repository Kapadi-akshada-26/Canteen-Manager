import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search, Pencil, Power } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useDebounced, useFetch } from "@/hooks/useFetch";
import { cycleLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActiveBadge, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/common";
import CompanyFormDialog from "@/components/companies/CompanyFormDialog";

export default function CompaniesPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const debounced = useDebounced(search);
  const { data, loading, error, reload } = useFetch("/companies", { search: debounced || undefined, status });
  const [dialog, setDialog] = useState({ open: false, company: null });

  async function toggleActive(company) {
    try {
      await api.patch(`/companies/${company.id}/status`, { isActive: !company.isActive });
      toast.success(`${company.name} ${company.isActive ? "deactivated" : "activated"}`);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const companies = data?.companies ?? [];

  return (
    <>
      <PageHeader
        title="Companies"
        description="Corporate customers you supply meals to."
        actions={
          <Button onClick={() => setDialog({ open: true, company: null })}>
            <Plus /> Add company
          </Button>
        }
      />

      <Card className="gap-0 py-0">
        <div className="flex flex-col gap-3 border-b p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name, contact or phone"
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <NativeSelect className="sm:w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All companies</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </NativeSelect>
        </div>

        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : companies.length === 0 ? (
          <EmptyState
            title={debounced || status !== "all" ? "No companies match" : "No companies yet"}
            description={debounced || status !== "all" ? "Try a different search or filter." : "Add your first corporate customer."}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Billing</TableHead>
                <TableHead className="text-right">Orders</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link to={`/companies/${c.id}`} className="font-medium text-primary hover:underline">
                      {c.name}
                    </Link>
                    {c.gstNumber && <p className="text-xs text-muted-foreground">GST {c.gstNumber}</p>}
                  </TableCell>
                  <TableCell>{c.contactPerson}</TableCell>
                  <TableCell>{c.phone}</TableCell>
                  <TableCell>{cycleLabel(c.billingCycle)}</TableCell>
                  <TableCell className="text-right tabular-nums">{c._count.orders}</TableCell>
                  <TableCell>
                    <ActiveBadge active={c.isActive} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setDialog({ open: true, company: c })}>
                        <Pencil /> Edit
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => toggleActive(c)}>
                        <Power /> {c.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <CompanyFormDialog
        open={dialog.open}
        company={dialog.company}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        onSaved={reload}
      />
    </>
  );
}
