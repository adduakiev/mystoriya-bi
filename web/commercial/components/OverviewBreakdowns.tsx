"use client";
import { useRef, useEffect, useState } from "react";
import {
  format,
  margin,
  cm,
  percent,
  type Row,
  type Result,
  type State,
} from "../lib/model";
import { Grid, Viz, ratio, columns, type GridCol } from "./Widgets";
import { locationComparison } from "../lib/location-comparison";
import { MetricHelp } from "./MetricHelp";
type Props = { data: Result; state: State; change: (s: State) => void };
const changePct = (now: number, before: number | undefined) =>
  before === undefined || before === 0
    ? null
    : (100 * (now - before)) / Math.abs(before);
const signed = (n: number, d = 1) => (n > 0 ? "+" : "") + format(n, d);
const tone = (n: number | null) =>
  n === null
    ? "#374454"
    : n > 0
      ? n >= 10
        ? "#17624d"
        : "#265246"
      : n < 0
        ? n <= -10
          ? "#783c49"
          : "#573743"
        : "#374454";
export function Locations({ data: D, state: s, change, showRates }: Props & {showRates: () => void}) {
  const [mode, setMode] = useState<"gm" | "cm">("gm"),
    [focus, setFocus] = useState("");
  const matrix = D.rows.matrix || [],
    channels = (D.rows.detail || []).map((r) => r.key),
    detail = channels.includes(focus) ? focus : "";
  const rows = detail
    ? matrix
        .filter((r) => r.key.endsWith("\t" + detail))
        .map((r) => ({ ...r, key: r.key.split("\t")[0] }))
    : D.rows.store || [];
  const universe = detail
    ? (D.rows.benchmarkMatrix || matrix).filter((r) =>
        r.key.endsWith("\t" + detail),
      )
    : D.rows.benchmarkStore || rows;
  const ranked = locationComparison(rows, universe, mode);
  const offline = detail === "Заклад" || (!detail && channels.length === 1 && channels[0] === "Заклад");
  const missingChannels = [...new Set(matrix.filter(r => r.missing && (!detail || r.key.endsWith("\t"+detail))).map(r => r.key.split("\t")[1]))];
  const noPeers = !ranked.some(r => r.gap !== null);
  const low = ranked.find((x) => x.gap !== null && x.gap < -0.05);
  return (
    <section className="panel">
      <header className="panelhead">
        <div>
          <h2>Де маржа нижча за інші заклади?</h2>
          <p>
            Кожен заклад порівнюється з іншими закладами за той самий період,
            канал і решту фільтрів. Найбільше відставання — вгорі.
          </p>
        </div>
      </header>
      <div className="ovcontrols">
        <div className="ovseg" aria-label="Показник для порівняння закладів">
          {(["gm", "cm"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={v === mode}
              onClick={() => setMode(v)}
            >
              {v === "gm" ? "GM Syrve" : "Net CM"}
            </button>
          ))}
        </div>
        <select
          aria-label="Канал порівняння закладів"
          value={detail}
          onChange={(e) => setFocus(e.target.value)}
        >
          <option value="">Усі вибрані канали</option>
          {channels.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <p className="ovnote">{offline
        ? "У каналі «Заклад» модель враховує 0 грн комісії, доставки й пакування. Тому GM Syrve та Net CM тут однакові."
        : "GM показує залишок після собівартості. Net CM додатково віднімає комісію, доставку й пакування. Перемикач обирає показник для порівняння з рештою закладів."}</p>
      {low ? (
        <p className="ovinsight">
          <b>{low.r.key}</b> · {format(low.rate, 1)}% проти{" "}
          {format(low.peer, 1)}% у решти закладів. Різниця {signed(low.gap!)}{" "}
          в.п.
        </p>
      ) : (
        <p className="ovnote">
          {noPeers
            ? "У цьому зрізі немає пари закладів із додатною базою для порівняння."
            : "Відставання понад 0,05 в.п. немає."}
        </p>
      )}
      <div className="ovscroll">
        <table className="simple ovtable">
          <thead>
            <tr>
              <th>Локація</th>
              <th>
                Виручка, ₴ <MetricHelp name="Виручка, ₴" />
              </th>
              <th>
                GM <MetricHelp name="GM Syrve" />
              </th>
              <th>Net CM <MetricHelp name="Net CM за відомими ставками" explanation="Чистий внесок позицій з повним набором ставок поділено на виручку саме цих позицій. За часткового покриття це оцінка тільки охоплених продажів." /></th>
              <th>Покриття <MetricHelp name="Покриття Net CM" explanation="Частка виручки закладу від позицій з усіма ставками каналу. У підказці клітинки є сума охопленої виручки. GM враховує всі продажі." /></th>
              <th>
                Решта · {mode === "gm" ? "GM" : "CM"}{" "}
                <MetricHelp
                  name="Решта"
                  explanation="Фільтр локації визначає рядки таблиці. Для колонки «Решта» знімаємо лише цей фільтр і виключаємо сам заклад. Для GM ділимо сумарний валовий прибуток решти на виручку. Для Net CM беремо внесок і виручку тільки за відомими ставками. До порівняння входять лише заклади з додатною виручкою та відомим показником."
                />
              </th>
              <th>
                Δ, в.п. <MetricHelp name="Різниця, в.п." />
              </th>
            </tr>
          </thead>
          <tbody>
            {ranked.map(({ r, peer, peerCoverage, gap }) => (
              <tr key={r.key}>
                <th>
                  <button
                    className="numberlink"
                    onClick={() =>
                      change({
                        ...s,
                        p: {
                          ...s.p,
                          store: [r.key],
                          ...(detail ? { detail: [detail] } : {}),
                        },
                      })
                    }
                  >
                    {r.key} ›
                  </button>
                </th>
                <td>{format(r.net)}</td>
                <td className={mode === "gm" ? "chosenmetric" : ""}>{r.net > 0 ? percent(margin(r), r.net) : "—"}</td>
                <td className={mode === "cm" ? "chosenmetric" : ""}>{r.knownNet > 0 ? percent(r.knownGP, r.knownNet) : r.missing ? "Немає бази¹" : "—"}</td>
                <td title={format(r.knownNet) + " грн з " + format(r.net) + " грн"}>{r.net > 0 ? percent(r.knownNet, r.net) : "—"}</td>
                <td>{peer === null ? "—" : format(peer, 1) + "%"}{peerCoverage !== null && Math.abs(peerCoverage - 100) > 0.05 && <small className="peercover">покр. {format(peerCoverage,1)}%</small>}</td>
                <td className={gap === null ? "" : gap < 0 ? "down" : "up"}>
                  {gap === null ? "—" : signed(gap)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ovnote">
        {missingChannels.length > 0 && <>¹ Бракує ставок для каналів «{missingChannels.join("», «")}». Net CM охоплює лише продажі з відомими ставками. <button className="numberlink" onClick={showRates}>Уточнити ставки</button>{" "}</>}
        Тире означає, що немає додатної бази для розрахунку. Натисніть назву закладу, щоб відкрити його зріз.
      </p>
    </section>
  );
}
export function Categories({
  data: D,
  state: s,
  change,
  info,
}: { info: Record<string, string[]> } & Props) {
  const [category, setCat] = useState(""),
    [sub, setSub] = useState(""),
    [mode, setMode] = useState<"sales" | "profit" | "checks">("sales");
  const detailRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (category)
      detailRef.current?.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      });
  }, [category]);
  const groups = D.rows.group || [],
    active = groups.find((r) => r.key === category),
    prev = new Map((D.rows.previousGroup || []).map((r) => [r.key, r.net]));
  const children = (D.rows.overviewSub || []).flatMap((r) => {
    const [g, sg] = JSON.parse(r.key) as string[];
    return g === active?.key ? [{ ...r, key: sg }] : [];
  });
  const selectedSub = children.some((r) => r.key === sub) ? sub : "";
  const lower = (D.rows.overviewSku || []).flatMap((r) => {
    const [g, sg, code, u] = JSON.parse(r.key) as string[];
    return g === active?.key && (!selectedSub || selectedSub === sg)
      ? [{ ...r, code, u, sg }]
      : [];
  });
  const delta = (r: Row) => (D.prev ? changePct(r.net, prev.get(r.key)) : null),
    measure =
      mode === "sales"
        ? "виручка"
        : mode === "profit"
          ? "валовий прибуток"
          : "кількість чеків",
    val = (r: Row) =>
      mode === "sales" ? r.net : mode === "profit" ? margin(r) : r.checks;
  const choose = (v: string) => {
    setCat(v);
    setSub("");
  };
  const metrics: GridCol<Row>[] = [
    { name: "Назва", value: (r) => r.key },
    columns[1],
    {
      name: "Частка виторгу",
      value: (r) => ratio(r.net, D.all.net),
      kind: "pct",
    },
    columns[5],
    {
      name: "Частка чеків",
      value: (r) => ratio(r.checks, D.all.checks),
      kind: "pct",
    },
    { name: "GP, ₴", value: margin },
    columns[2],
    { name: "Націнка, %", value: (r) => ratio(margin(r), r.cost), kind: "pct" },
    columns[4],
    { name: "Зміна виручки", value: delta, kind: "pct" },
  ];
  return (
    <section className="panel">
      <header className="panelhead">
        <div>
          <h2>Категорії за внеском</h2>
          <p>
            Площа плитки — {measure}. Колір — зміна виручки проти періоду
            порівняння. Виберіть категорію для деталізації нижче.
          </p>
        </div>
        <select
          aria-label="Площа плитки"
          value={mode}
          onChange={(e) => setMode(e.target.value as typeof mode)}
        >
          <option value="sales">Площа · виручка</option>
          <option value="profit">Площа · валовий прибуток</option>
          <option value="checks">Площа · чеки</option>
        </select>
      </header>
      <div className="ovlegend">
        <span className="up">▲ Зростання</span>
        <span className="down">▼ Зниження</span>
        <span>Сірий · без зміни або без бази</span>
      </div>
      {!D.prev && (
        <p className="ovnote">
          У джерелі немає повного періоду порівняння {D.comparison}. Щоб
          побачити динаміку за місяць, оберіть «Останній місяць».
        </p>
      )}
      {groups.some((r) => val(r) > 0) && (
        <Viz
          label="Карта часток категорій"
          height={280}
          onPick={choose}
          opt={{
            tooltip: {
              renderMode: "richText",
              confine: true,
              formatter: (p) => {
                const obj = Array.isArray(p) ? p[0] : p;
                const row = groups.find((r) => r.key === obj.name);
                return row
                  ? row.key +
                      "\nВиручка: " +
                      format(row.net, 2) +
                      " ₴\nЧастка: " +
                      percent(row.net, D.all.net) +
                      "\nЧеки: " +
                      format(row.checks) +
                      "\nЗміна виручки: " +
                      (delta(row) === null
                        ? "немає бази"
                        : signed(delta(row)!) + "%")
                  : "";
              },
            },
            series: [
              {
                type: "treemap",
                roam: false,
                nodeClick: false,
                breadcrumb: { show: false },
                visibleMin: 0,
                left: 0,
                right: 0,
                top: 3,
                bottom: 0,
                label: {
                  show: true,
                  color: "#f4f7fb",
                  fontSize: 12,
                  overflow: "truncate",
                  formatter: (p) => {
                    const r = groups.find((r) => r.key === p.name);
                    return r
                      ? r.key +
                          "\n" +
                          (delta(r) === null ? "—" : signed(delta(r)!) + "%")
                      : "";
                  },
                },
                itemStyle: {
                  borderColor: "#111820",
                  gapWidth: 2,
                  borderWidth: 1,
                },
                data: groups
                  .filter((r) => val(r) > 0)
                  .map((r) => ({
                    name: r.key,
                    value: val(r),
                    itemStyle: {
                      color: tone(delta(r)),
                      borderColor:
                        r.key === active?.key ? "#f5a623" : "#111820",
                    },
                  })),
              },
            ],
          }}
        />
      )}
      <p className="ovnote">
        У таблиці є всі категорії. На карті площу отримують додатні значення.
        Чек із кількома категоріями входить до кожної з них.
      </p>
      <Grid
        label="Показники категорій"
        items={groups}
        cols={metrics}
        onPick={(r) => choose(r.key)}
        max={295}
      />
      {active && (
        <div ref={detailRef} className="ovdetail" aria-live="polite">
          <header className="panelhead">
            <div>
              <h3>{active.key} · склад категорії</h3>
              <p>
                {format(active.net, 2)} ₴ · {percent(active.net, D.all.net)}{" "}
                виручки зрізу · {format(active.checks)} чеків
              </p>
            </div>
            <button
              className="control"
              onClick={() => choose("")}
              aria-label="Закрити склад категорії"
            >
              Закрити ×
            </button>
          </header>
          <div className="ovcontrols">
            <label>
              Підгрупа{" "}
              <select
                aria-label="Підгрупа в категорії"
                value={selectedSub}
                onChange={(e) => setSub(e.target.value)}
              >
                <option value="">Усі підгрупи</option>
                {children.map((r) => (
                  <option key={r.key}>{r.key}</option>
                ))}
              </select>
            </label>
          </div>
          <Grid
            label="Страви категорії"
            items={lower}
            cols={[
              { name: "Страва", value: (r) => info[r.code]?.[1] || r.code },
              { name: "Підгрупа", value: (r) => r.sg },
              { name: "Артикул / од.", value: (r) => r.code + " / " + r.u },
              { name: "Кількість", value: (r) => r.q, kind: "qty" },
              ...columns.slice(1, 6),
            ]}
            search={(r) => r.code + " " + (info[r.code]?.[1] || "")}
            onPick={(r) =>
              change({
                ...s,
                p: {
                  ...s.p,
                  group: [active.key],
                  sub: [r.sg],
                  sku: [r.code],
                  unit: [r.u],
                },
              })
            }
            max={300}
          />
        </div>
      )}
    </section>
  );
}
