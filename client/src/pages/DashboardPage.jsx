import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// Revenue, orders and dues cards are added in Milestone 6, once orders and billing exist.
// Until then this page shows only real data: the logged-in admin and the live API/database status.
export default function DashboardPage() {
  const { admin } = useAuth();
  const [health, setHealth] = useState({ state: "loading" });

  useEffect(() => {
    api
      .get("/health")
      .then((res) => setHealth({ state: "ok", data: res.data }))
      .catch((err) => setHealth({ state: "error", message: errorMessage(err) }));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Welcome, {admin?.name}</h2>
        <p className="text-sm text-muted-foreground">Business figures appear here once orders and billing are built.</p>
      </div>

      <Card className="max-w-md">
        <CardHeader>
          <CardTitle>System status</CardTitle>
          <CardDescription>Live check of the API and MySQL connection</CardDescription>
        </CardHeader>
        <CardContent>
          {health.state === "loading" && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Checking…
            </p>
          )}
          {health.state === "ok" && (
            <p className="flex items-center gap-2 text-sm font-medium text-brand-emerald">
              <CheckCircle2 className="size-4" /> API online, database {health.data.database}
            </p>
          )}
          {health.state === "error" && (
            <p className="flex items-center gap-2 text-sm font-medium text-destructive">
              <XCircle className="size-4" /> {health.message}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
