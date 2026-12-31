import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search, ShoppingBasket, Wallet } from "lucide-react";
import { useDebounced, useFetch } from "@/hooks/useFetch";
import { formatCurrency, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/common";
import Balance from "@/components/customers/Balance";
import CustomerFormDialog from "@/components/customers/CustomerFormDialog";
import CustomerPaymentDialog from "@/components/customers/CustomerPaymentDialog";
import PurchaseDialog from "@/components/customers/PurchaseDialog";

// People who eat on credit (Udhari)
export default function CustomersPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("active");
  const [sort, setSort] = useState("name");
  const debounced = useDebounced(search);
  const { data, loading, error, reload } = useFetch("/customers", { search: debounced || undefined, status });
  const [dialog, setDialog] = useState({ kind: null, customer: null });

  const customers = [...(data?.customers ?? [])];
  if (sort === "balance") customers.sort((a, b) => Number(b.balance) - Number(a.balance));
  const filtered = Boolean(debounced) || status !== "active";
  const show = (kind, customer = null) => setDialog({ kind, customer });
  const dialogProps = (kind) => ({
    open: dialog.kind === kind,
    onOpenChange: (open) => !open && setDialog((d) => ({ ...d, kind: null })),
    onSaved: reload,
  });

  return (
    <>
      <PageHeader
        title="Customers"
        description="People who eat on credit (Udhari) and pay later."
        actions={
          <Button onClick={() => show("add")}>
            <Plus /> Add customer
          </Button>
        }
      />

      {data && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <StatCard label="Total owed to you" value={formatCurrency(data.totals.owed)} hint={`By ${data.totals.owing} customer(s)`} />
          <StatCard label="Paid in advance" value={formatCurrency(data.totals.advance)} />
        </div>
      )}

      <Card className="gap-0 py-0">
        <div className="flex flex-col gap-3 border-b p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search by name or phone" className="pl-9" autoFocus value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <NativeSelect className="sm:w-44" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="name">Name, A to Z</option>
            <option value="balance">Owes most first</option>
          </NativeSelect>
          <NativeSelect className="sm:w-44" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
            <option value="all">All customers</option>
          </NativeSelect>
        </div>

        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : customers.length === 0 ? (
          <EmptyState title={filtered ? "No customers match" : "No customers yet"} description={filtered ? "Try a different search or filter." : "Add the people from your credit notebook."} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead className="text-right">Owes</TableHead>
                <TableHead>Last purchase</TableHead>
                <TableHead>Last payment</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {customers.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="whitespace-normal">
                    <Link to={`/customers/${c.id}`} className="font-medium text-primary hover:underline">
                      {c.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {c.phone}
                      {!c.isActive && " Inactive"}
                    </p>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    <Balance value={c.balance} />
                  </TableCell>
                  <TableCell>{formatDate(c.lastPurchase)}</TableCell>
                  <TableCell>{formatDate(c.lastPayment)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {c.isActive && (
                        <Button variant="ghost" size="sm" onClick={() => show("purchase", c)}>
                          <ShoppingBasket /> Add purchase
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => show("payment", c)}>
                        <Wallet /> Payment
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <CustomerFormDialog {...dialogProps("add")} />
      <PurchaseDialog {...dialogProps("purchase")} customer={dialog.customer} balance={dialog.customer?.balance ?? 0} />
      <CustomerPaymentDialog {...dialogProps("payment")} customer={dialog.customer} balance={dialog.customer?.balance ?? 0} />
    </>
  );
}
