"use client";
import { MetricHelp } from "./MetricHelp";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactECharts from "echarts-for-react";
import type { EChartsOption } from "echarts";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowUpDown, Search } from "lucide-react";
import { format, cm, margin, percent, type Row } from "../lib/model";
export const palette = {
  amber: "#F5A623",
  green: "#57D38C",
  blue: "#79A9FF",
  red: "#FF7885",
  grey: "#98A7B8",
};
export function Viz({
  opt,
  onPick,
  onBrush,
  height = 254,
  label,
}: {
  opt: EChartsOption;
  onPick?: (key: string) => void;
  onBrush?: (a: string[]) => void;
  height?: number;
  label: string;
}) {
  const select = useRef(onBrush);
  useEffect(() => {
    select.current = onBrush;
  }, [onBrush]);
  const events = useMemo(
    () => ({
      click: (e: { name: string }) => onPick?.(e.name),
      brushEnd: (e: { areas?: { coordRange?: number[] }[] }) => {
        const axis = (Array.isArray(opt.xAxis) ? opt.xAxis[0] : opt.xAxis) as
          { data?: string[] } | undefined;
        const range = e.areas?.[0]?.coordRange;
        if (range && axis?.data) {
          const items = axis.data.slice(
            Math.ceil(range[0]),
            Math.floor(range[1]) + 1,
          );
          if (items.length) select.current?.(items);
        }
      },
      brushSelected: (e: {
        batch?: { selected?: { dataIndex: number[] }[] }[];
      }) => {
        if (!Array.isArray(opt.series)) return;
        const series = opt.series[0] as {
          type?: string;
          data?: { name?: string }[];
        };
        if (series?.type !== "scatter") return;
        const ix = e.batch?.[0]?.selected?.[0]?.dataIndex;
        if (ix?.length)
          select.current?.(
            ix.map((i) => series.data?.[i]?.name || "").filter(Boolean),
          );
      },
    }),
    [onPick, opt],
  );
  return (
    <div role="img" aria-label={label} className="chart">
      <ReactECharts
        option={{
          backgroundColor: "transparent",
          color: [palette.amber, palette.green, palette.blue, palette.red],
          textStyle: {
            color: "#aab6c6",
            fontFamily: "Inter,system-ui,sans-serif",
            fontSize: 11,
          },
          animation: false,
          tooltip: {
            trigger: "item",
            confine: true,
            backgroundColor: "#17212d",
            borderColor: "#364556",
            textStyle: { color: "#f4f7fb" },
            renderMode: "richText",
          },
          grid: {
            left: 50,
            right: 20,
            top: 25,
            bottom: 38,
            containLabel: true,
          },
          ...opt,
        }}
        notMerge
        onEvents={events}
        style={{ height, width: "100%" }}
      />
    </div>
  );
}
export type GridCol<T> = {
  name: string;
  value: (r: T) => string | number | null;
  kind?: "num" | "pct" | "qty" | "text";
  size?: number;
};
export function Grid<T>({
  items,
  cols,
  onPick,
  search,
  label = "Рядки",
  max = 370,
}: {
  items: T[];
  cols: GridCol<T>[];
  onPick?: (r: T) => void;
  search?: (r: T) => string;
  label?: string;
  max?: number;
}) {
  const [sort, setSort] = useState<SortingState>([]),
    [term, setTerm] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const data = useMemo(
    () =>
      search && term
        ? items.filter((x) =>
            search(x).toLowerCase().includes(term.toLowerCase()),
          )
        : items,
    [items, term, search],
  );
  const columns = useMemo<ColumnDef<T>[]>(
    () =>
      cols.map((c, i) => ({
        id: String(i),
        header: c.name,
        accessorFn: c.value,
        cell: (info) => {
          const v = info.getValue() as string | number | null;
          return typeof v === "number"
            ? c.kind === "pct"
              ? format(v, 1) + "%"
              : format(v, c.kind === "qty" ? 3 : c.kind === "num" ? 2 : 0)
            : (v ?? "—");
        },
        size: c.size || (i ? 125 : 210),
      })),
    [cols],
  );
  const grid = useReactTable({
    data,
    columns,
    state: { sorting: sort },
    onSortingChange: setSort,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  const rows = grid.getRowModel().rows,
    v = useVirtualizer({
      count: rows.length,
      getScrollElement: () => scroll.current,
      estimateSize: () => 34,
      overscan: 8,
    });
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [term, items]);
  return (
    <>
      {search && (
        <label className="search">
          <Search size={15} />
          <input
            placeholder="Назва або артикул"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
      )}
      <div className="scrollgrid" ref={scroll} style={{ maxHeight: max }}>
        <table aria-label={label}>
          <thead>
            {grid.getHeaderGroups().map((g) => (
              <tr key={g.id}>
                {g.headers.map((h, i) => (
                  <th key={h.id} className={i ? "right" : ""}>
                    <button onClick={h.column.getToggleSortingHandler()}>
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      <ArrowUpDown size={10} />
                    </button>{" "}
                    <MetricHelp name={cols[i].name} />
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {v.getVirtualItems()[0]?.start > 0 && (
              <tr aria-hidden>
                <td
                  colSpan={cols.length}
                  style={{ height: v.getVirtualItems()[0].start, padding: 0 }}
                />
              </tr>
            )}
            {v.getVirtualItems().map((u) => {
              const r = rows[u.index];
              return (
                <tr
                  key={r.id}
                  tabIndex={onPick ? 0 : undefined}
                  className={onPick ? "clickable" : ""}
                  onClick={() => onPick?.(r.original)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onPick?.(r.original);
                  }}
                >
                  {r.getVisibleCells().map((c, i) => (
                    <td key={c.id} className={i ? "right" : ""}>
                      {flexRender(c.column.columnDef.cell, c.getContext())}
                    </td>
                  ))}
                </tr>
              );
            })}
            {v.getVirtualItems().length > 0 && (
              <tr aria-hidden>
                <td
                  colSpan={cols.length}
                  style={{
                    height: Math.max(
                      0,
                      v.getTotalSize() - v.getVirtualItems().at(-1)!.end,
                    ),
                    padding: 0,
                    border: 0,
                  }}
                />
              </tr>
            )}
          </tbody>
        </table>
        {!rows.length && <p className="empty">За цим відбором немає рядків.</p>}
      </div>
    </>
  );
}
export const columns: GridCol<Row>[] = [
  { name: "Назва", value: (r) => r.key },
  { name: "Виручка, ₴", value: (r) => r.net },
  {
    name: "GM Syrve",
    value: (r) => (r.net ? (margin(r) * 100) / r.net : null),
    kind: "pct",
  },
  {
    name: "Net CM",
    value: (r) => (r.net && cm(r) !== null ? (cm(r)! * 100) / r.net : null),
    kind: "pct",
  },
  { name: "Net CM, ₴", value: cm },
  { name: "Чеки", value: (r) => r.checks },
  {
    name: "Знижка",
    value: (r) => (r.gross ? (r.disc * 100) / r.gross : null),
    kind: "pct",
  },
  {
    name: "Середній чек, ₴",
    value: (r) => (r.checks ? r.net / r.checks : null),
    kind: "num",
  },
  { name: "Собівартість, ₴", value: (r) => r.cost },
  { name: "Знижка, ₴", value: (r) => r.disc },
  {
    name: "Повернення",
    value: (r) => (r.gross ? (r.ret * 100) / r.gross : null),
    kind: "pct",
  },
];
export function download(rows: Row[]) {
  const list = [
    columns.map((c) => c.name),
    ...rows.map((r) => columns.map((c) => c.value(r))),
  ];
  const escape = (v: unknown) => {
    let text = String(v ?? "");
    if (typeof v === "string" && /^[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const url = URL.createObjectURL(
    new Blob(
      ["\ufeff", list.map((r) => r.map(escape).join(";")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "commercial.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ratio(a: number | null, b: number) {
  return a === null || !b ? null : (a * 100) / b;
}
export function Money({ v }: { v: number | null }) {
  return <>{v === null ? "—" : format(v, 2) + " ₴"}</>;
}
export function Summary({ r }: { r: Row }) {
  return (
    <span>
      Виручка {format(r.net, 2)} ₴ · GM {percent(margin(r), r.net)} · Net CM{" "}
      {percent(cm(r), r.net)}
    </span>
  );
}
