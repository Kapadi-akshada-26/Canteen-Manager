import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "@/lib/format";

// Single-series charts in the brand tangerine. One series = no legend; the card title names it.
const SERIES = "#FF5A1F";
const GRID = "#ECEEF1";
const AXIS = { fontSize: 12, fill: "#6B7280" };

const compactINR = (v) => {
  const n = Number(v);
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(1)}Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)}L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
  return `₹${n}`;
};

function ChartTooltip({ active, payload, label, labelFormatter, extra }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-xl border bg-card px-3 py-2 text-sm shadow-lg">
      <p className="text-xs text-muted-foreground">{labelFormatter ? labelFormatter(label) : label}</p>
      <p className="font-semibold tabular-nums">{formatCurrency(payload[0].value)}</p>
      {extra && <p className="text-xs text-muted-foreground">{extra(row)}</p>}
    </div>
  );
}

// Sales over time (area with crosshair tooltip)
export function TrendChart({ data, xKey, yKey, tickFormatter, labelFormatter, extra, height = 260 }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SERIES} stopOpacity={0.22} />
            <stop offset="100%" stopColor={SERIES} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey={xKey} tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} tickFormatter={tickFormatter} minTickGap={24} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={compactINR} width={56} />
        <Tooltip
          cursor={{ stroke: "#6B7280", strokeDasharray: "3 3" }}
          content={<ChartTooltip labelFormatter={labelFormatter} extra={extra} />}
        />
        <Area type="linear" dataKey={yKey} stroke={SERIES} strokeWidth={2} fill="url(#trendFill)" activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// Ranked horizontal bars (companies, items)
export function RankBarChart({ data, labelKey, valueKey, valueFormatter = formatCurrency, extra }) {
  const height = Math.max(120, data.length * 36 + 20);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={8}>
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={valueFormatter === formatCurrency ? compactINR : undefined} />
        <YAxis type="category" dataKey={labelKey} tick={AXIS} tickLine={false} axisLine={false} width={140} />
        <Tooltip
          cursor={{ fill: "rgba(255,90,31,0.06)" }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <div className="rounded-xl border bg-card px-3 py-2 text-sm shadow-lg">
                <p className="text-xs text-muted-foreground">{payload[0].payload[labelKey]}</p>
                <p className="font-semibold tabular-nums">{valueFormatter(payload[0].value)}</p>
                {extra && <p className="text-xs text-muted-foreground">{extra(payload[0].payload)}</p>}
              </div>
            ) : null
          }
        />
        <Bar dataKey={valueKey} fill={SERIES} radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}
