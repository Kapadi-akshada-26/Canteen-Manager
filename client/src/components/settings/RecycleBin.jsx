import { useState } from "react";
import { Loader2, Lock, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/common";

// Everything deleted in the app. The password is asked every time the page is opened, so staff
// using a screen the owner left logged in can't open it.
export default function RecycleBin() {
  const [password, setPassword] = useState("");
  const [token, setToken] = useState(null); // valid for 15 minutes
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);

  async function load(page, withToken = token) {
    const res = await api.get("/recycle-bin", { params: { page }, headers: { "X-Recycle-Bin-Token": withToken } });
    setData(res.data);
  }

  async function run(name, action) {
    setBusy(name);
    try {
      await action();
    } catch (err) {
      toast.error(errorMessage(err));
      if (err.response?.status === 403) lock();
    } finally {
      setBusy(null);
    }
  }

  function lock() {
    setToken(null);
    setData(null);
    setPassword("");
  }

  const unlock = (e) => {
    e.preventDefault();
    run("unlock", async () => {
      const res = await api.post("/recycle-bin/unlock", { password });
      await load(1, res.data.token);
      setToken(res.data.token);
      setPassword("");
    });
  };

  const restore = (r) =>
    run(r.id, async () => {
      await api.post(`/recycle-bin/${r.id}/restore`, null, { headers: { "X-Recycle-Bin-Token": token } });
      toast.success(`${r.label} restored`);
      await load(data.pagination.page);
    });

  return (
    <Card className="mt-6 max-w-3xl">
      <CardHeader>
        <CardTitle>Recycle bin</CardTitle>
        <CardDescription>Deleted orders, invoices, payments, companies, menu items, customers and their entries. Only the owner can open it.</CardDescription>
      </CardHeader>
      <CardContent>
        {!data ? (
          <form onSubmit={unlock} className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-xs">
              <Label htmlFor="b-password">Owner password</Label>
              <Input
                id="b-password"
                type="password"
                required
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type="submit" variant="outline" disabled={busy !== null}>
              {busy ? <Loader2 className="animate-spin" /> : <Lock />} Open
            </Button>
          </form>
        ) : (
          <>
            {data.records.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing has been deleted.</p>
            ) : (
              <ul className="divide-y border-t text-sm">
                {data.records.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-medium">{r.label}</p>
                      <p>{r.summary}</p>
                      {r.reason && <p>Reason: {r.reason}</p>}
                      <p className="text-xs text-muted-foreground">
                        Deleted {formatDateTime(r.deletedAt)} by {r.deletedBy}
                      </p>
                      {r.restoredAt && (
                        <p className="text-xs text-muted-foreground">
                          Restored {formatDateTime(r.restoredAt)} by {r.restoredBy}
                        </p>
                      )}
                    </div>
                    {!r.restoredAt && (
                      <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => restore(r)}>
                        {busy === r.id ? <Loader2 className="animate-spin" /> : <RotateCcw />} Restore
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Pagination pagination={data.pagination} onPage={(page) => run("page", () => load(page))} />
            <Button variant="ghost" size="sm" className="mt-3" onClick={lock}>
              <Lock /> Close the bin
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
