import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { downloadFile, errorMessage } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function ExcelDownload() {
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      await downloadFile("/export", `MealFlow-${todayISO()}.xlsx`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not make the Excel file"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mt-6 max-w-3xl">
      <CardHeader>
        <CardTitle>Your data in Excel</CardTitle>
        <CardDescription>One file with a sheet each for companies, menu, orders, order items, bills, payments and credit customers.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" disabled={busy} onClick={download}>
          {busy ? <Loader2 className="animate-spin" /> : <Download />} Download Excel
        </Button>
      </CardContent>
    </Card>
  );
}
