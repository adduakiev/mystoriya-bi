"use client";
import { useMemo, useRef, useState } from "react";
import { BarChart3, FileDown, Filter, Layers, ReceiptText } from "lucide-react";
import {
  baskets,
  cm,
  format,
  margin,
  percent,
  type Dim,
  type Result,
  type Row,
  type State,
} from "../lib/model";
import {
  columns,
  download,
  Grid,
  palette,
  ratio,
  Viz,
  type GridCol,
} from "./Widgets";
import { Locations, Categories } from "./OverviewBreakdowns";
import {matrixDetails,unitLabel} from "../lib/menu-labels";
import type { EChartsOption } from "echarts";
type Props = {
  data: Result;
  state: State;
  change: (s: State) => void;
  pick: (d: Dim, v: string[]) => void;
  info: Record<string, string[]>;
  openReceipt: (id: string) => void;
  showRates: () => void;
};
const axis = {
  axisLine: { lineStyle: { color: "#344254" } },
  axisLabel: { color: "#9eacbd" },
  splitLine: { lineStyle: { color: "#222c38" } },
};
const compact = (n: number) =>
  Math.abs(n) >= 1e6
    ? format(n / 1e6, 1) + " млн"
    : Math.abs(n) >= 1000
      ? format(n / 1000, 0) + " тис."
      : format(n);
function Panel({
  title,
  children,
  extra,
  sub,
}: {
  title: string;
  children: React.ReactNode;
  extra?: React.ReactNode;
  sub?: string;
}) {
  return (
    <section className="panel">
      <header className="panelhead">
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {extra}
      </header>
      {children}
    </section>
  );
}
function metricRows(rows: Row[], act: (r: Row) => void, title: string) {
  return (
    <Panel
      title={title}
      extra={
        <button
          className="icon"
          onClick={() => download(rows)}
          aria-label="Експорт CSV"
        >
          <FileDown size={16} />
        </button>
      }
    >
      <Grid items={rows} cols={columns} onPick={act} label={title} />
    </Panel>
  );
}
const periodEnd = (v: string, g: State["grain"]) => {
  if (g === "day") return v;
  if (g === "month")
    return new Date(Date.UTC(+v.slice(0, 4), +v.slice(5, 7), 0))
      .toISOString()
      .slice(0, 10);
  const d = new Date(v + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
};
export default function Reports({
  data: D,
  state: s,
  change,
  pick,
  info,
  openReceipt,
  showRates,
}: Props) {
  const a = D.all,
    g = (k: string) => D.rows[k] || [],
    [lookup, setLookup] = useState(""),
    [hier, setHier] = useState("group");
  const [waterUnit, setWaterUnit] = useState<"uah" | "pct">("uah");
  const brushBase = useRef<{
    from: string;
    to: string;
    appliedFrom: string;
    appliedTo: string;
  } | null>(null);
  const hasPeriod = s.from !== D.span[0] || s.to !== D.span[1];
  const clearPeriod = () => {
    const prior = brushBase.current;
    const undo = prior?.appliedFrom === s.from && prior.appliedTo === s.to;
    brushBase.current = null;
    change({
      ...s,
      from: undo ? prior.from : D.span[0],
      to: undo ? prior.to : D.span[1],
    });
  };
  const netCM = cm(a);
  const days = g("daily");
  const currentSku = useMemo(() => {
    const rows = D.rows.skuUnit || [],
      out = new Map<string, { abc: string; bcg: string }>(),
      sorted = [...rows].sort((a, b) => b.knownGP - a.knownGP),
      sum = sorted.reduce((n, r) => n + Math.max(0, r.knownGP), 0);
    let cumul = 0;
    const units = new Map<string, Row[]>();
    for (const r of rows) {
      const u = r.key.split("\t")[1];
      if (!units.has(u)) units.set(u, []);
      if (cm(r) !== null && r.q > 0) units.get(u)!.push(r);
    }
    const med = (v: number[]) => {
      v.sort((a, b) => a - b);
      return v.length % 2
        ? v[v.length >> 1]
        : (v[v.length / 2] + v[v.length / 2 - 1]) / 2;
    };
    const thresholds = new Map(
      [...units].map(([k, v]) => [
        k,
        [med(v.map((r) => r.q)), med(v.map((r) => cm(r)! / r.q))],
      ]),
    );
    for (const r of sorted) {
      const abc = r.missing
        ? "Неповні ставки"
        : r.knownGP <= 0
          ? "≤ 0"
          : cumul < sum * 0.8
            ? "A"
            : cumul < sum * 0.95
              ? "B"
              : "C";
      cumul += Math.max(0, r.knownGP);
      const t = thresholds.get(r.key.split("\t")[1])!,
        c = cm(r);
      out.set(r.key, {
        abc,
        bcg:
          c === null || r.q <= 0
            ? "—"
            : r.q >= t[0]
              ? c / r.q >= t[1]
                ? "Зірка"
                : "Робоча конячка"
              : c / r.q >= t[1]
                ? "Загадка"
                : "Низький внесок",
      });
    }
    return out;
  }, [D.rows.skuUnit]);
  const period = (labels: string[]) => {
    if (!labels.length) return;
    const a = [...labels].sort(),
      from = a[0].length === 7 ? a[0] + "-01" : a[0],
      to = periodEnd(a.at(-1)!, s.grain);
    const appliedFrom = from < s.from ? s.from : from,
      appliedTo = to > s.to ? s.to : to;
    if (
      appliedFrom > appliedTo ||
      (appliedFrom === s.from && appliedTo === s.to)
    )
      return;
    const old = brushBase.current,
      keep = old?.appliedFrom === s.from && old.appliedTo === s.to;
    brushBase.current = {
      from: keep ? old.from : s.from,
      to: keep ? old.to : s.to,
      appliedFrom,
      appliedTo,
    };
    change({ ...s, from: appliedFrom, to: appliedTo });
  };
  const gridA = (v: string) => ({
    type: "value" as const,
    ...axis,
    name: v,
    axisLabel: { color: "#9eacbd", formatter: compact },
  });
  const receiptPanel = (
    <Panel
      title="Чеки у вибраному зрізі"
      sub="Відкрийте чек, щоб побачити всі його позиції й витрати каналу."
    >
      <form
        className="receiptfind"
        onSubmit={(e) => {
          e.preventDefault();
          if (lookup.trim()) openReceipt(lookup.trim());
        }}
      >
        <input
          value={lookup}
          onChange={(e) => setLookup(e.target.value)}
          placeholder="Повний ID чека або його початок"
        />
        <button className="control">Відкрити чек</button>
      </form>
      <div className="tickets">
        {D.receiptIds.slice(0, 12).map((id) => (
          <button key={id} onClick={() => openReceipt(id)}>
            <ReceiptText size={12} />
            {id.slice(0, 8)}
          </button>
        ))}
      </div>
    </Panel>
  );
  if (s.screen === 0) {
    const levels = [
        a.gross,
        -a.disc,
        a.inc,
        a.net,
        -a.cost,
        margin(a),
        -a.fee,
        -a.delivery,
        -a.pack,
        netCM,
      ],
      labels = [
        "До знижок",
        "Знижки",
        "Надбавки",
        "Виручка",
        "Собівартість",
        "GP Syrve",
        "Комісії",
        "Кур’єри",
        "Пакування",
        "Net CM",
      ];
    const scaled = levels.map((v) =>
      v === null ? null : waterUnit === "uah" ? v : ratio(v, a.net),
    );
    let balance = 0;
    const bars = scaled.map((v, i) => {
      if (v === null) return { start: null, end: null };
      const start = [0, 3, 5, 9].includes(i) ? 0 : balance;
      balance = start + v;
      return { start, end: balance };
    });
    const trend = g("trend");
    const loc = g("store")[0],
      pickUp = g("detail").find((x) => x.key === "Доставка самовивіз");
    return (
      <>
        {(loc || pickUp) && (
          <div className="signals">
            {loc && (
              <button onClick={() => pick("store", [loc.key])}>
                <BarChart3 size={14} />
                {loc.key} · {percent(loc.net, a.net)} виручки
              </button>
            )}
            {pickUp && (
              <button onClick={() => pick("detail", [pickUp.key])}>
                <Filter size={14} />
                Самовивіз · знижка {percent(pickUp.disc, pickUp.gross)}
              </button>
            )}
            <button
              onClick={() => {
                change({
                  ...s,
                  screen: 4,
                  p: { ...s.p, flag: ["Нульова собівартість"] },
                });
              }}
            >
              Перевірити позиції без собівартості
            </button>
          </div>
        )}
        <div className="pair">
          <Panel
            title="Від виручки до чистого внеску"
            sub={
              waterUnit === "uah"
                ? "Суми в гривнях. Витрати показано зі знаком мінус."
                : "100% — виручка після знижок. GM і Net CM мають ту саму базу, що й картки KPI."
            }
            extra={
              <div className="ovseg" aria-label="Одиниця каскаду">
                {(["uah", "pct"] as const).map((v) => (
                  <button
                    key={v}
                    aria-pressed={waterUnit === v}
                    onClick={() => setWaterUnit(v)}
                  >
                    {v === "uah" ? "Грн" : "%"}
                  </button>
                ))}
              </div>
            }
          >
            <Viz
              label="Каскад прибутковості"
              onPick={(label) => {
                if (label === "Знижки") pick("flag", ["Є знижка"]);
                else if (label === "Надбавки") pick("flag", ["Є надбавка"]);
                else if (label === "Собівартість")
                  pick("flag", ["Ненульова собівартість"]);
                else if (label === "Комісії") pick("channel", ["Агрегатор"]);
                else if (label === "Кур’єри")
                  pick("detail", [
                    "Доставка курьером",
                    "Власна доставка кур’єрами Glovo",
                  ]);
                else if (label === "Пакування")
                  pick("channel", ["Агрегатор", "Доставка"]);
                else if (label === "Net CM") showRates();
                else change({ ...s, screen: label === "GP Syrve" ? 3 : 1 });
              }}
              height={310}
              opt={{
                grid: {
                  left: 9,
                  right: 20,
                  bottom: 8,
                  top: 8,
                  containLabel: true,
                },
                tooltip: {
                  trigger: "item",
                  confine: true,
                  renderMode: "richText",
                  formatter: (p) => {
                    const item = Array.isArray(p) ? p[0] : p,
                      i = item.dataIndex,
                      value = levels[i];
                    if (value == null)
                      return labels[i] + " · немає повних ставок";
                    const other = percent(value, a.net);
                    return (
                      labels[i] +
                      "\n" +
                      (waterUnit === "uah" ? format(value, 2) + " ₴" : other) +
                      "\n" +
                      (waterUnit === "uah"
                        ? other + " від виручки"
                        : format(value, 2) + " ₴")
                    );
                  },
                },
                xAxis:
                  waterUnit === "uah"
                    ? gridA("")
                    : {
                        type: "value",
                        ...axis,
                        axisLabel: {
                          formatter: (v: number) => format(v, 0) + "%",
                        },
                      },
                yAxis: {
                  type: "category",
                  inverse: true,
                  data: labels,
                  ...axis,
                },
                series: [
                  {
                    type: "custom",
                    encode: { x: [1, 2], y: 0 },
                    renderItem: (_params, api) => {
                      const start = api.coord([api.value(1), api.value(0)]),
                        end = api.coord([api.value(2), api.value(0)]);
                      if (
                        !Number.isFinite(start[0]) ||
                        !Number.isFinite(end[0])
                      )
                        return;
                      const i = Number(api.value(0));
                      return {
                        type: "rect",
                        shape: {
                          x: Math.min(start[0], end[0]),
                          y: start[1] - 7,
                          width: Math.max(0.8, Math.abs(end[0] - start[0])),
                          height: 14,
                          r: 2,
                        },
                        style: {
                          fill: [0, 3].includes(i)
                            ? palette.amber
                            : i === 5
                              ? palette.blue
                              : i === 9
                                ? palette.green
                                : palette.red,
                        },
                      };
                    },
                    data: bars.map((bar, i) => ({
                      name: labels[i],
                      value: [i, bar.start ?? NaN, bar.end ?? NaN],
                    })),
                  },
                ],
              }}
            />
          </Panel>
          <Locations data={D} state={s} change={change} showRates={showRates} />
        </div>
        <div>
          <Panel
            title="Динаміка продажів"
            sub="Виручка у гривнях та Net CM у відсотках"
            extra={
              <div className="ovcontrols">
                <button
                  className="control"
                  disabled={!hasPeriod}
                  onClick={clearPeriod}
                  aria-label="Скинути період графіка"
                >
                  × Скинути період
                </button>
                <select
                  aria-label="Інтервал динаміки"
                  value={s.grain}
                  onChange={(e) =>
                    change({ ...s, grain: e.target.value as State["grain"] })
                  }
                >
                  <option value="day">Дні</option>
                  <option value="week">Тижні</option>
                  <option value="month">Місяці</option>
                </select>
              </div>
            }
          >
            <Viz
              label="Виручка та чистий внесок у часі"
              onPick={(v) => period([v])}
              onBrush={period}
              opt={{
                toolbox: {
                  right: 10,
                  feature: { brush: { type: ["lineX"] } },
                },
                brush: { xAxisIndex: 0, brushMode: "single" },
                xAxis: {
                  type: "category",
                  data: trend.map((r) => r.key),
                  ...axis,
                },
                yAxis: [gridA("₴"), { type: "value", name: "%", ...axis }],
                series: [
                  {
                    name: "Виручка",
                    type: "bar",
                    data: trend.map((r) => r.net),
                    barMaxWidth: 27,
                    itemStyle: { borderRadius: [3, 3, 0, 0] },
                  },
                  {
                    name: "Net CM %",
                    type: "line",
                    yAxisIndex: 1,
                    data: trend.map((r) => ratio(cm(r), r.net)),
                  },
                ],
              }}
            />
          </Panel>
          <Categories data={D} state={s} change={change} info={info} />
        </div>
        {receiptPanel}
      </>
    );
  }
  if (s.screen === 1) {
    const peer = new Map(g("peer").map((x) => [x.key, x]));
    return (
      <>
        <div className="formatgrid">
          {g("format").map((r) => (
            <button
              className="panel"
              key={r.key}
              onClick={() => {
                const [owner, brand] = r.key.split(" · ");
                change({ ...s, p: { ...s.p, owner: [owner], brand: [brand] } });
              }}
            >
              <span>{r.key}</span>
              <strong>{compact(r.net)} ₴</strong>
              <small>
                GM {percent(margin(r), r.net)} · Net CM {percent(cm(r), r.net)}
              </small>
            </button>
          ))}
        </div>
        {metricRows(
          g("store"),
          (r) => pick("store", [r.key]),
          "Рейтинг локацій",
        )}
        <Panel
          title="Структура категорій"
          sub="Виберіть локацію для порівняння з усіма власними закладами."
        >
          <Grid
            items={g("group")}
            cols={[
              columns[0],
              columns[1],
              {
                name: "Частка виторгу",
                value: (r) => ratio(r.net, a.net),
                kind: "pct",
              },
              {
                name: "Частка у власних",
                value: (r) =>
                  peer.size
                    ? ratio(peer.get(r.key)?.net ?? 0, D.scope.net)
                    : null,
                kind: "pct",
              },
              columns[2],
              columns[3],
              columns[6],
            ]}
            onPick={(r) => pick("group", [r.key])}
          />
        </Panel>
        {receiptPanel}
      </>
    );
  }
  if (s.screen === 2) {
    const details = g("detail"),
      heat = g("basketDetail"),
      skus = g("sku");
    return (
      <>
        {metricRows(
          details,
          (r) => pick("detail", [r.key]),
          "Економіка каналів",
        )}
        <div className="pair">
          <Panel
            title="Розподіл чеків за сумою"
            sub="Кошик визначається за повною сумою чека до товарних фільтрів."
          >
            <Viz
              label="Кошики за каналами"
              onPick={(v) => pick("basket", [v])}
              opt={{
                xAxis: { type: "category", data: baskets, ...axis },
                yAxis: gridA("Чеки"),
                series: details.map((x) => ({
                  type: "bar",
                  stack: "checks",
                  name: x.key,
                  data: baskets.map(
                    (b) =>
                      heat.find((r) => r.key === b + "\t" + x.key)?.checks || 0,
                  ),
                })),
              }}
            />
          </Panel>
          <Panel title="Страви у вибраних кошиках">
            <Grid
              items={skus}
              cols={[
                { name: "Страва", value: (r) => info[r.key]?.[1] || r.key },
                columns[1],
                columns[3],
                columns[5],
              ]}
              onPick={(r) => pick("sku", [r.key])}
            />
          </Panel>
        </div>
        {metricRows(
          g("store"),
          (r) => pick("store", [r.key]),
          "Знижки та повернення за локаціями",
        )}
        {receiptPanel}
      </>
    );
  }
  if (s.screen === 3) {
    const sku = g("skuUnit"),
      unit =
        s.p.unit?.length === 1
          ? s.p.unit[0]
          : Object.entries(
              sku.reduce(
                (a, r) => {
                  const u = r.key.split("\t")[1];
                  a[u] = (a[u] || 0) + r.net;
                  return a;
                },
                {} as Record<string, number>,
              ),
            ).sort((a, b) => b[1] - a[1])[0]?.[0];
    const scatter = sku.filter(
      (r) => r.key.split("\t")[1] === unit && r.q > 0 && cm(r) !== null,
    );
    const med = (v: number[]) => {
      v.sort((a, b) => a - b);
      return v.length % 2
        ? v[v.length >> 1]
        : (v[v.length / 2] + v[v.length / 2 - 1]) / 2;
    };
    const selected =
      hier === "skuUnit" || s.p.sku?.length || s.p.sub?.length
        ? "skuUnit"
        : s.p.group?.length
          ? "sub"
          : hier;
    const menuCols: GridCol<Row>[] = [
      {
        name: "Назва",
        value: (r) =>
          selected === "skuUnit"
            ? info[r.key.split("\t")[0]]?.[1] || r.key
            : r.key,
      },
      {
        name: "Артикул / од.",
        value: (r) =>
          selected === "skuUnit" ? r.key.replace("\t", " / ") : "—",
      },
      ...columns.slice(1, 7),
      {
        name: "Кількість",
        value: (r) => (selected === "skuUnit" ? r.q : null),
        kind: "qty",
      },
      {
        name: "Ціна / од.",
        value: (r) => (selected === "skuUnit" && r.q ? r.net / r.q : null),
        kind: "num",
      },
      {
        name: "Собівартість / од.",
        value: (r) => (selected === "skuUnit" && r.q ? r.cost / r.q : null),
        kind: "num",
      },
      { name: "ABC", value: (r) => currentSku.get(r.key)?.abc ?? "—" },
      { name: "Матриця", value: (r) => currentSku.get(r.key)?.bcg ?? "—" },
      {
        name: "Розкид C / од., ₴",
        value: (r) =>
          selected === "skuUnit" && Number.isFinite(r.max - r.min)
            ? r.max - r.min
            : null,
        kind: "num",
      },
    ];
    return (
      <>
        <Panel
          title="Матриця меню"
          sub={
            "По горизонталі — кількість продажу (" + unitLabel(unit || "") + "), по вертикалі — чистий внесок на одиницю. Розмір бульбашки залежить від суми чистого внеску за модулем." +
            (scatter.length > 1 ? " Пунктир показує медіани вибраного асортименту." : "")
          }
        >
          <Viz
            label="Матриця популярності й чистого внеску"
            onPick={(v) => pick("sku", [v])}
            onBrush={(v) => pick("sku", v)}
            opt={{
              toolbox: { feature: { brush: { type: ["polygon", "clear"] } } },
              brush: { xAxisIndex: 0, yAxisIndex: 0, brushMode: "single" },
              tooltip: {
                trigger:"item", confine:true, renderMode:"html", backgroundColor:"#17212d", borderColor:"#455464", textStyle:{color:"#f4f7fb"},
                formatter: (params) => {
                  const hit=Array.isArray(params) ? params[0] : params;
                  const r=scatter[hit.dataIndex];
                  const el=document.createElement("div");
                  if(r && hit.componentType==="series") {
                    const lines=matrixDetails(r,info[r.key.split("\t")[0]]?.[1] || hit.name);
                    for(const [i,line] of lines.entries()){
                      const text=document.createElement(i===0?"strong":"div");text.textContent=line;el.appendChild(text);
                    }
                  }
                  return el;
                }
              },
              xAxis: gridA(unitLabel(unit || "")),
              yAxis: gridA("грн/" + unitLabel(unit || "")),
              series: [
                {
                  type: "scatter",
                  data: scatter.map((r) => ({
                    name: r.key.split("\t")[0],
                    value: [r.q, cm(r)! / r.q],
                    symbolSize: Math.max(
                      6,
                      Math.min(34, Math.sqrt(Math.abs(cm(r)!)) / 30),
                    ),
                    itemStyle: {
                      color:
                        currentSku.get(r.key)?.bcg === "Зірка"
                          ? palette.green
                          : palette.blue,
                    },
                  })),
                  markLine: scatter.length > 1
                    ? {
                        silent: true,
                        symbol: "none",
                        label: { show: false },
                        lineStyle: { type: "dashed", color: "#a1acb9" },
                        data: [
                          { xAxis: med(scatter.map((r) => r.q)) },
                          { yAxis: med(scatter.map((r) => cm(r)! / r.q)) },
                        ],
                      }
                    : undefined,
                },
              ],
            }}
          />
          {scatter.length === 1 && <p className="ovnote">{matrixDetails(scatter[0], info[scatter[0].key.split("\t")[0]]?.[1] || "").filter((_,i)=>i!==1).join(" · ")}</p>}
          {!scatter.length && <p className="ovnote">У цьому зрізі для матриці потрібні додатна кількість продажу та відомі ставки витрат каналу.</p>}
        </Panel>
        <Panel
          title="Асортимент"
          extra={
            <select
              aria-label="Рівень асортименту"
              value={selected}
              onChange={(e) => {
                setHier(e.target.value);
                if (e.target.value === "group")
                  change({ ...s, p: { ...s.p, group: [], sub: [], sku: [] } });
              }}
            >
              <option value="group">Категорії</option>
              <option value="sub">Підгрупи</option>
              <option value="skuUnit">Страви та артикули</option>
            </select>
          }
        >
          <Grid
            items={g(selected)}
            cols={menuCols}
            search={(r) =>
              (info[r.key.split("\t")[0]]?.[1] || "") + " " + r.key
            }
            onPick={(r) =>
              pick(selected === "skuUnit" ? "sku" : (selected as Dim), [
                r.key.split("\t")[0],
              ])
            }
          />
        </Panel>
        <Panel
          title="Категорії за каналами"
          sub="Виручка після знижок, грн. Натисніть суму, щоб відкрити категорію в конкретному каналі."
        >
          <div className="heatScroll">
            <table className="simple">
              <thead>
                <tr>
                  <th>Категорія</th>
                  {g("detail").map((d) => (
                    <th key={d.key}>{d.key}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g("group").map((gr) => (
                  <tr key={gr.key}>
                    <th>{gr.key}</th>
                    {g("detail").map((d) => {
                      const r = g("categoryChannel").find(
                        (r) => r.key === gr.key + "\t" + d.key,
                      );
                      return (
                        <td key={d.key}>
                          {r ? (
                            <button
                              className="numberlink"
                              onClick={() =>
                                change({
                                  ...s,
                                  p: {
                                    ...s.p,
                                    group: [gr.key],
                                    detail: [d.key],
                                  },
                                })
                              }
                            >
                              {format(r.net)}
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        {s.p.sku?.length ? (
          <>
            {metricRows(
              g("store"),
              (r) => pick("store", [r.key]),
              "Страва за локаціями",
            )}
            {metricRows(
              g("detail"),
              (r) => pick("detail", [r.key]),
              "Страва за каналами",
            )}
          </>
        ) : null}
        {receiptPanel}
      </>
    );
  }
  const what = D.scenario;
  return (
    <>
      <div className="pair">
        <Panel
          title="Сценарій на вибраному зрізі"
          sub="Гіпотеза попиту. Ставки каналів редагуються у верхній панелі."
        >
          <div className="sliders">
            {(
              [
                ["price", "Зміна ціни, %", -10, 20, 1],
                ["elastic", "Еластичність попиту", -4, 0, 0.1],
                ["discount", "Скорочення суми знижок, %", 0, 100, 1],
                [
                  "shift",
                  "Переведення замовлень агрегаторів у власну доставку, %",
                  0,
                  100,
                  1,
                ],
              ] as const
            ).map(([k, label, min, max, step]) => (
              <label key={k}>
                {label}
                <b>{format(s[k], step === 0.1 ? 1 : 0)}</b>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={s[k]}
                  onChange={(e) => change({ ...s, [k]: +e.target.value })}
                />
              </label>
            ))}
          </div>
          <button className="control" onClick={showRates}>
            Змінити витрати каналів
          </button>
        </Panel>
        <Panel title="Факт і сценарій">
          <table className="simple">
            <thead>
              <tr>
                <th>Показник</th>
                <th>Факт</th>
                <th>Сценарій</th>
                <th>Зміна</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Виручка, ₴", a.net, what.net],
                ["Net CM, ₴", netCM, what.cm],
                ["Net CM, %", ratio(netCM, a.net), ratio(what.cm, what.net)],
              ].map(([name, x, y]) => (
                <tr key={String(name)}>
                  <th>{name}</th>
                  <td>{format(x as number | null, 2)}</td>
                  <td>{format(y as number | null, 2)}</td>
                  <td>
                    {x === null || y === null
                      ? "—"
                      : format(Number(y) - Number(x), 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
      <Panel title="Звірка джерела">
        <p>
          {D.refs} {D.rawLines.toLocaleString("uk-UA")} позицій. {D.source}.
        </p>
        <p>
          Комісія застосовується до чистої виручки. Фіксовані витрати чека
          розподіляються пропорційно абсолютній сумі його позицій. Для нульового
          чека — рівними частками. Сценарій зберігає витрати на одиницю та
          моделює обсяг за заданою еластичністю.
        </p>
      </Panel>
      {metricRows(
        g("zero").map((r) => ({
          ...r,
          key: r.key + " · " + (info[r.key]?.[1] || ""),
        })),
        (r) => pick("sku", [r.key.split(" · ")[0]]),
        "Додатна виручка без собівартості",
      )}
      <Panel
        title="Різна собівартість одного SKU"
        sub="Показано розкид собівартості одиниці в поточному зрізі. Він може відображати зміну техкарти або закупівельної ціни."
      >
        <Grid
          items={g("variance").filter((r) => r.max - r.min > 0.01)}
          cols={[
            { name: "Артикул / од.", value: (r) => r.key.replace("\t", " / ") },
            { name: "Найменша, ₴", value: (r) => r.min, kind: "num" },
            { name: "Найбільша, ₴", value: (r) => r.max, kind: "num" },
            { name: "Розкид, ₴", value: (r) => r.max - r.min, kind: "num" },
            columns[1],
          ]}
          onPick={(r) => pick("sku", [r.key.split("\t")[0]])}
        />
      </Panel>
      {receiptPanel}
    </>
  );
}
