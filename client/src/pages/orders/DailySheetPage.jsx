import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Clock, Columns3, Download, Loader2, Save, Truck, Upload } from "lucide-react";
import { toast } from "sonner";
import { api, downloadFile, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { MEAL_SESSIONS, formatDate, mealLabel, todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/common";
import SheetColumnsDialog from "@/components/orders/SheetColumnsDialog";

const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
const qtyKey = (companyId, column) => `q|${companyId}|${column.mealSession}|${column.foodItemId}`;
const timeKey = (companyId, meal) => `t|${companyId}|${meal}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// All companies' quantities for one day in a single grid. Type, paste from Excel, or upload a file, then save once.
export default function DailySheetPage() {
  const [date, setDate] = useState(todayISO());
  const sheetQ = useFetch("/daily-sheet", { date });
  const sheet = sheetQ.data?.date === date ? sheetQ.data : null;

  const [draft, setDraft] = useState({}); // only cells the user changed
  const [showTimes, setShowTimes] = useState(false);
  const [dialog, setDialog] = useState(null); // { newNames, file } while the columns window is open
  const [unknown, setUnknown] = useState([]); // rows of the uploaded file whose company wasn't found
  const [notes, setNotes] = useState([]);
  const [busy, setBusy] = useState(null);
  const fileInput = useRef(null);
  const grid = useRef(null);

  const columns = useMemo(() => sheet?.columns ?? [], [sheet]);
  const companies = sheet?.companies ?? [];
  const meals = MEAL_SESSIONS.map((m) => m.value).filter((m) => columns.some((c) => c.mealSession === m));

  // What is saved now, and which company meals can't be changed here
  const { saved, locked } = useMemo(() => {
    const cells = {};
    const lock = {};
    const seen = new Set();
    for (const o of sheet?.orders ?? []) {
      const meal = timeKey(o.companyId, o.mealSession);
      if (o.invoiceId) lock[meal] = "Already billed";
      else if (seen.has(meal)) lock[meal] = "Several orders for this meal. Change them on the Orders page.";
      seen.add(meal);
      if (o.requestedDeliveryTime) cells[meal] = o.requestedDeliveryTime;
      for (const i of o.items) {
        const key = `q|${o.companyId}|${o.mealSession}|${i.foodItemId}`;
        cells[key] = String(Number(cells[key] ?? 0) + i.quantity);
      }
    }
    return { saved: cells, locked: lock };
  }, [sheet]);

  const valueOf = (key) => draft[key] ?? saved[key] ?? "";
  const isChanged = (key) => draft[key] !== undefined && (key[0] === "q" ? Number(draft[key]) !== Number(saved[key] ?? 0) : draft[key] !== (saved[key] ?? ""));
  const isBad = (key) => !/^\d*$/.test(valueOf(key)) || Number(valueOf(key)) > 100000;
  const changedCount = Object.keys(draft).filter(isChanged).length;
  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  useEffect(() => {
    if (changedCount === 0) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changedCount]);

  function changeDate(value) {
    if (!value) return;
    if (changedCount > 0 && !window.confirm("Leave this day without saving your changes?")) return;
    setDraft({});
    setUnknown([]);
    setNotes([]);
    setDate(value);
  }

  // ----- Excel -----
  function cellsFor(companyId, row, cols) {
    const cells = {};
    for (const [name, quantity] of Object.entries(row.quantities)) {
      const column = cols.find((c) => norm(c.name) === norm(name));
      if (column && !locked[timeKey(companyId, column.mealSession)]) cells[qtyKey(companyId, column)] = String(quantity);
    }
    for (const [name, time] of Object.entries(row.times)) {
      const meal = MEAL_SESSIONS.find((m) => norm(m.label) === norm(name))?.value ?? cols.find((c) => norm(c.name) === norm(name))?.mealSession;
      if (meal && !locked[timeKey(companyId, meal)]) cells[timeKey(companyId, meal)] = time;
    }
    return cells;
  }

  function fill(file, cols) {
    const cells = {};
    const missing = [];
    const messages = [...file.issues];
    for (const row of file.rows) {
      const company = companies.find((c) => norm(c.name) === norm(row.company));
      if (!company) {
        missing.push(row);
        continue;
      }
      Object.assign(cells, cellsFor(company.id, row, cols));
      const blocked = cols.some((c) => Object.keys(row.quantities).some((n) => norm(n) === norm(c.name)) && locked[timeKey(company.id, c.mealSession)]);
      if (blocked) messages.push(`${row.company}: some meals are locked on this day and were left as they are.`);
    }
    const ignored = file.columns.filter((n) => !cols.some((c) => norm(c.name) === norm(n)));
    if (ignored.length) messages.push(`Columns not used: ${ignored.join(", ")}.`);
    setDraft((d) => ({ ...d, ...cells }));
    if (Object.keys(cells).some((k) => k[0] === "t")) setShowTimes(true);
    setUnknown(missing);
    setNotes(messages);
    if (Object.keys(cells).length) toast.success("Sheet filled in. Check it, then press Save.");
    else toast.message("No quantities were filled in from this file.");
  }

  async function upload(e) {
    const picked = e.target.files?.[0];
    e.target.value = ""; // so the same file can be chosen again
    if (!picked) return;
    setBusy("upload");
    try {
      const { data: file } = await api.post("/daily-sheet/read", picked, { headers: { "Content-Type": "application/octet-stream" } });
      const newNames = file.columns.filter((n) => !columns.some((c) => norm(c.name) === norm(n)));
      if (newNames.length) setDialog({ newNames, file });
      else fill(file, columns);
    } catch (err) {
      toast.error(errorMessage(err, "Could not read the file"));
    } finally {
      setBusy(null);
    }
  }

  async function run(name, work, fallback) {
    setBusy(name);
    try {
      await work();
    } catch (err) {
      toast.error(errorMessage(err, fallback));
    } finally {
      setBusy(null);
    }
  }

  // ----- Save and deliver -----
  const save = () =>
    run(
      "save",
      async () => {
        const keys = Object.keys(draft).filter(isChanged);
        if (keys.some((k) => k[0] === "q" && isBad(k))) return toast.error("Quantities must be whole numbers");
        const entries = new Map();
        for (const key of keys) {
          const [kind, companyId, mealSession, foodItemId] = key.split("|");
          const id = timeKey(companyId, mealSession);
          if (!entries.has(id)) entries.set(id, { companyId: Number(companyId), mealSession, items: [] });
          if (kind === "q") entries.get(id).items.push({ foodItemId: Number(foodItemId), quantity: Number(draft[key]) });
          else entries.get(id).requestedDeliveryTime = draft[key];
        }
        const { data: r } = await api.post("/daily-sheet", { date, entries: [...entries.values()] });
        const failed = new Set(r.failed.map((f) => timeKey(f.companyId, f.mealSession)));
        // Keep only what could not be saved
        setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => failed.has(timeKey(...k.split("|").slice(1, 3))))));
        setNotes(r.failed.map((f) => f.message));
        if (r.created + r.updated > 0) toast.success(`${plural(r.created, "order")} added, ${r.updated} changed`);
        if (r.failed.length) toast.error(`${plural(r.failed.length, "entry").replace("entrys", "entries")} could not be saved. See the list above the sheet.`);
        sheetQ.reload();
      },
      "Could not save the sheet",
    );

  const open = (sheet?.orders ?? []).filter((o) => ["PENDING", "CONFIRMED"].includes(o.status) && o.deliveryStatus === "PENDING").length;
  const deliver = () => {
    if (!window.confirm(`Mark ${plural(open, "order")} of ${formatDate(date)} as delivered? Orders marked "not delivered" stay as they are.`)) return;
    run(
      "deliver",
      async () => {
        const { data: r } = await api.post("/daily-sheet/deliver", { date });
        toast.success(`${plural(r.delivered, "order")} marked delivered`);
        setNotes(r.failed);
        sheetQ.reload();
      },
      "Could not mark the orders delivered",
    );
  };

  // ----- Typing and pasting like in Excel -----
  const cellAt = (r, c) => grid.current?.querySelector(`[data-r="${r}"][data-c="${c}"]`);

  function onKeyDown(e) {
    const step = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || e.target.type === "time") return;
    e.preventDefault();
    const next = cellAt(Number(e.target.dataset.r) + step, e.target.dataset.c);
    next?.focus();
    next?.select();
  }

  function onPaste(e) {
    const text = e.clipboardData.getData("text").replace(/\r?\n$/, "");
    if (!/[\t\n]/.test(text) || e.target.dataset.c === undefined) return;
    e.preventDefault();
    const top = Number(e.target.dataset.r);
    const left = Number(e.target.dataset.c);
    const cells = {};
    text.split(/\r?\n/).forEach((line, i) =>
      line.split("\t").forEach((value, j) => {
        const company = companies[top + i];
        const column = columns[left + j];
        if (company && column && value.trim() !== "" && !locked[timeKey(company.id, column.mealSession)]) {
          cells[qtyKey(company.id, column)] = value.trim().replaceAll(",", "");
        }
      }),
    );
    setDraft((d) => ({ ...d, ...cells }));
  }

  const total = (column) => companies.reduce((sum, c) => sum + (Number(valueOf(qtyKey(c.id, column))) || 0), 0);
  const spin = (name, Icon) => (busy === name ? <Loader2 className="animate-spin" /> : <Icon />);

  return (
    <>
      <Link to="/orders" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Orders
      </Link>
      <PageHeader
        title="Daily sheet"
        description="All companies' quantities for one day. Type them, paste from Excel, or upload a file."
        actions={
          <>
            <Button variant="outline" disabled={!sheet || busy !== null} onClick={() => fileInput.current.click()}>
              {spin("upload", Upload)} Upload Excel
            </Button>
            <input ref={fileInput} type="file" accept=".xlsx" className="hidden" onChange={upload} aria-label="Excel file" />
            <Button
              variant="outline"
              disabled={columns.length === 0 || busy !== null}
              onClick={() => run("excel", () => downloadFile(`/daily-sheet/excel?date=${date}`, `Daily-sheet-${date}.xlsx`), "Could not make the Excel file")}
            >
              {spin("excel", Download)} Download Excel
            </Button>
            <Button disabled={changedCount === 0 || busy !== null} onClick={save}>
              {spin("save", Save)} Save{changedCount > 0 && ` (${changedCount})`}
            </Button>
          </>
        }
      />

      {(unknown.length > 0 || notes.length > 0) && (
        <Card className="mb-6 gap-3 border-amber-200 px-6">
          {unknown.map((row) => (
            <div key={row.company} className="flex flex-wrap items-center gap-2 text-sm">
              <span>
                <strong>{row.company}</strong> is not an active company here. Use its row for
              </span>
              <NativeSelect
                className="w-56"
                aria-label={`Company for ${row.company}`}
                value=""
                onChange={(e) => {
                  setDraft((d) => ({ ...d, ...cellsFor(Number(e.target.value), row, columns) }));
                  setUnknown((u) => u.filter((x) => x !== row));
                }}
              >
                <option value="">Choose a company…</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
              <span>
                or <Link to="/companies" className="underline">add the company</Link> and upload again.
              </span>
            </div>
          ))}
          {notes.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-3 border-b p-4">
          <Input type="date" className="w-44" aria-label="Date" value={date} onChange={(e) => changeDate(e.target.value)} />
          <Button variant="outline" size="sm" disabled={!sheet} onClick={() => setDialog({ newNames: [] })}>
            <Columns3 /> Columns
          </Button>
          {columns.length > 0 && (
            <Button variant="outline" size="sm" aria-pressed={showTimes} onClick={() => setShowTimes((s) => !s)}>
              <Clock /> {showTimes ? "Hide" : "Show"} delivery times
            </Button>
          )}
          {open > 0 && date <= todayISO() && (
            <Button
              variant="outline"
              size="sm"
              className="sm:ml-auto"
              disabled={busy !== null || changedCount > 0}
              title={changedCount > 0 ? "Save your changes first" : undefined}
              onClick={deliver}
            >
              {spin("deliver", Truck)} Mark all delivered ({open})
            </Button>
          )}
        </div>

        {sheetQ.error ? (
          <ErrorState message={sheetQ.error} onRetry={sheetQ.reload} />
        ) : !sheet ? (
          <LoadingState />
        ) : companies.length === 0 ? (
          <EmptyState title="No active companies" description="Add your companies first." />
        ) : columns.length === 0 ? (
          <EmptyState title="No columns yet" description="Upload your Excel sheet, or press Columns to choose the items you deliver." />
        ) : (
          <div ref={grid} onKeyDown={onKeyDown} onPaste={onPaste}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-10 bg-muted">Company</TableHead>
                  {columns.map((c) => (
                    <TableHead key={c.id} className="text-right">
                      {c.name}
                      <span className="block text-[11px] font-normal tracking-normal normal-case">
                        {c.foodItem.name}, {mealLabel(c.mealSession)}
                      </span>
                    </TableHead>
                  ))}
                  {showTimes && meals.map((m) => <TableHead key={m}>{mealLabel(m)} time</TableHead>)}
                </TableRow>
              </TableHeader>
              <TableBody>
                {companies.map((company, r) => (
                  <TableRow key={company.id}>
                    <TableCell className="sticky left-0 z-10 max-w-36 bg-card py-1.5 font-medium whitespace-normal sm:min-w-48 sm:max-w-64">{company.name}</TableCell>
                    {columns.map((column, c) => {
                      const key = qtyKey(company.id, column);
                      const lock = locked[timeKey(company.id, column.mealSession)];
                      return (
                        <TableCell key={column.id} className="py-1.5" title={lock}>
                          <Input
                            className={cn("ml-auto h-9 w-20 text-right tabular-nums", isChanged(key) && "border-primary bg-orange-50")}
                            inputMode="numeric"
                            autoComplete="off"
                            data-r={r}
                            data-c={c}
                            aria-label={`${company.name}, ${column.name}`}
                            aria-invalid={isBad(key)}
                            disabled={Boolean(lock)}
                            value={valueOf(key)}
                            onChange={(e) => set(key, e.target.value.trim())}
                          />
                        </TableCell>
                      );
                    })}
                    {showTimes &&
                      meals.map((m) => {
                        const key = timeKey(company.id, m);
                        return (
                          <TableCell key={m} className="py-1.5" title={locked[key]}>
                            <Input
                              type="time"
                              className={cn("h-9 w-32", isChanged(key) && "border-primary bg-orange-50")}
                              aria-label={`${company.name}, ${mealLabel(m)} delivery time`}
                              disabled={Boolean(locked[key])}
                              value={valueOf(key)}
                              onChange={(e) => set(key, e.target.value)}
                            />
                          </TableCell>
                        );
                      })}
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="sticky left-0 z-10 bg-muted">Total</TableCell>
                  {columns.map((c) => (
                    <TableCell key={c.id} className="pr-6 text-right tabular-nums">
                      {total(c)}
                    </TableCell>
                  ))}
                  {showTimes && meals.map((m) => <TableCell key={m} />)}
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
      </Card>

      <SheetColumnsDialog
        open={dialog !== null}
        columns={columns}
        newNames={dialog?.newNames}
        onClose={() => {
          if (dialog?.file) fill(dialog.file, columns);
          setDialog(null);
        }}
        onSaved={(saved) => {
          if (dialog?.file) fill(dialog.file, saved);
          else toast.success("Columns saved");
          setDialog(null);
          sheetQ.reload();
        }}
      />
    </>
  );
}
