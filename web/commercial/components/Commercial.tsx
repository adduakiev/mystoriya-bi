"use client";
import { MetricHelp } from "./MetricHelp";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  ChartNoAxesCombined,
  Check,
  CheckCheck,
  ChevronDown,
  CircleDollarSign,
  ClipboardCheck,
  Clock3,
  Filter,
  Layers3,
  LayoutDashboard,
  MapPin,
  Menu as MenuIcon,
  RotateCcw,
  Settings2,
  ShoppingBag,
  SlidersHorizontal,
  Upload,
  Utensils,
  X,
} from "lucide-react";
import {
  cm,
  controls,
  dims,
  format,
  fromURL,
  initial,
  margin,
  percent,
  screens,
  toURL,
  type Dim,
  type Picks,
  type Rates,
  type Result,
  type Row,
  type State,
} from "../lib/model";
import Reports from "./Reports";
import {SiteImport} from "./SiteImport";
import {matchSite,type SiteRow,type Assignment} from "../lib/site-import";
import { structures, structureNotes, type Structure } from "../lib/taxonomy";
import { CustomCatalog, storageKey, type Assignments } from "./CustomCatalog";
const icons = [
    LayoutDashboard,
    MapPin,
    ShoppingBag,
    Utensils,
    SlidersHorizontal,
  ],
  fmt = (n: number | null) => format(n, 0);
type Receipt = {
  charge: (number | null)[];
  id: string;
  date: string;
  store: string;
  detail: string;
  total: Row;
  rows: (string | number)[][];
};
function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values),
    range = Math.max(...values) - min || 1;
  const pts = values
    .map((v, i) =>
      [(i / (values.length - 1)) * 108, 22 - ((v - min) / range) * 18].join(
        ",",
      ),
    )
    .join(" ");
  return (
    <svg aria-hidden viewBox="0 0 108 25" preserveAspectRatio="none">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.35"
        vectorEffect="non-scaling-stroke"
        points={pts}
      />
    </svg>
  );
}
export default function Commercial() {
  const [s, setS] = useState<State>(initial),
    [data, setData] = useState<Result | null>(null),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(true),
    [msg, setMsg] = useState("Завантаження річного зрізу…"),
    [error, setError] = useState(""),
    [info, setInfo] = useState<Record<string, string[]>>({}),
    [facet, setFacet] = useState<Dim | null>(null),
    [choices, setChoices] = useState<Row[]>([]),
    [search, setSearch] = useState(""),
    [drawer, setDrawer] = useState<Receipt | null>(null),
    [ratesOpen, setRatesOpen] = useState(false),
    [selOpen, setSelOpen] = useState(true),
    [mobile, setMobile] = useState(false),
    [drag, setDrag] = useState(false),
    [base, setBase] = useState<{
      s: State;
      net: number;
      cm: number | null;
    } | null>(null),
    [span, setSpan] = useState<string[]>([initial.from, initial.to]),
    [history, setHistory] = useState({ past: 0, future: 0 });
  const w = useRef<Worker | null>(null),
    state = useRef<State>(initial),
    seq = useRef(0),
    fseq = useRef(0),
    dialog = useRef<HTMLDialogElement>(null),
    restoreFocus = useRef<HTMLElement | null>(null),
    source = useRef(""),
    file = useRef<HTMLInputElement>(null),
    historyList = useRef<State[]>([]),
    idx = useRef(0),
    pickHandler = useRef<(p: Picks) => void>(() => {});
  const [dictionaries, setDictionaries] = useState<Record<Structure, Assignments>>({raw:[],managed:[],site:[],broad:[]});
  const [siteRows,setSiteRows] = useState<SiteRow[]>([]);
  const siteMatch = useMemo(()=>matchSite(siteRows,info),[siteRows,info]);
  const manual = dictionaries[s.structure];
  const assignments = useMemo<Assignment[]>(()=>{
    if(s.structure !== "site") return manual;
    const merged = new Map(siteMatch.assignments.map(a=>[a[0],a]));
    for(const a of manual) if(merged.get(a[0])?.[1] !== a[1]) merged.set(a[0],a);
    return [...merged.values()];
  },[s.structure,manual,siteMatch]);
  const siteKey = "myastoriya:site-file:v1";
  function saveSite(rows:SiteRow[]) {
    setSiteRows(rows);
    try{localStorage.setItem(siteKey,JSON.stringify(rows));return true;}catch{return false;}
  }
  const keyFor = (structure: Structure) => structure === "broad" ? storageKey : storageKey + ":" + structure;
  useEffect(() => {
    const loaded: Record<Structure, Assignments> = {raw:[],managed:[],site:[],broad:[]};
    for (const k of ["managed","site","broad"] as const) {
      try {
        const items = JSON.parse(localStorage.getItem(keyFor(k)) || "[]");
        if (Array.isArray(items) && items.every(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === "string"))) loaded[k] = items;
      } catch { /* Independent dictionaries remain available. */ }
    }
    try {
      const rows=JSON.parse(localStorage.getItem(siteKey)||"[]");
      if(Array.isArray(rows) && rows.every(r=>r && [r.name,r.group,r.sku,r.sub].every(v=>typeof v==="string"))) setSiteRows(rows);
    } catch { /* An uploaded file can restore the catalog. */ }
    setDictionaries(loaded);
  }, []);
  function saveAssignments(items: Assignments) {
    setDictionaries(old => ({...old, [s.structure]:items}));
    try {localStorage.setItem(keyFor(s.structure), JSON.stringify(items)); return true;}
    catch {return false;}
  }
  const [version, setVersion] = useState(0);
  function push(next: State, record = true) {
    state.current = next;
    setS(next);
    setDrawer(null);
    if (record) {
      const q = toURL(next);
      if (
        historyList.current.length &&
        q === toURL(historyList.current[idx.current])
      )
        return;
      historyList.current = historyList.current.slice(0, idx.current + 1);
      historyList.current.push(next);
      idx.current = historyList.current.length - 1;
      const u = new URLSearchParams(q);
      const local = new URLSearchParams(location.search).get("source");
      if (local) u.set("source", local);
      window.history.pushState(
        null,
        "",
        location.pathname + (u.size ? "?" + u : ""),
      );
      setHistory({ past: idx.current, future: 0 });
    }
  }
  pickHandler.current = (p) => push({ ...state.current, p });
  useEffect(() => {
    setSelOpen(!window.matchMedia("(max-width:720px)").matches);
    const init = fromURL(location.search);
    state.current = init;
    setS(init);
    historyList.current = [init];
    idx.current = 0;
    const pop = () => {
      const next = fromURL(location.search),
        i = historyList.current.findIndex((h) => toURL(h) === toURL(next));
      if (i >= 0) idx.current = i;
      else {
        historyList.current = [next];
        idx.current = 0;
      }
      setHistory({
        past: idx.current,
        future: historyList.current.length - idx.current - 1,
      });
      push(next, false);
    };
    window.addEventListener("popstate", pop);
    const worker = new Worker("/commercial-worker.js");
    w.current = worker;
    worker.onerror = (e) => {
      setBusy(false);
      setError(e.message || "Помилка фонового розрахунку");
    };
    worker.onmessage = ({ data: m }) => {
      if (m.type === "progress") setMsg(m.message);
      if (m.type === "ready") {
        const u = new URL(location.href);
        const priorKey = u.searchParams.get("source");
        if (m.fileKey) u.searchParams.set("source", m.fileKey);
        else u.searchParams.delete("source");
        window.history.replaceState(null, "", u.pathname + u.search);
        source.current = m.source;
        setInfo(m.info);
        setSpan(m.span);
        setReady(true);
        setVersion((v) => v + 1);
        setError(
          m.persistent === false
            ? "Імпорт працює в цій вкладці. Браузер не зміг зберегти файл для повторного відкриття."
            : "",
        );
        setBase(null);
        setDrawer(null);
        if (
          (m.imported && m.fileKey !== priorKey) ||
          state.current.from < m.span[0] ||
          state.current.to > m.span[1]
        )
          push({ ...structuredClone(initial), from: m.span[0], to: m.span[1] });
      }
      if (m.type === "result" && m.seq === seq.current) {
        setData(m.result);
        setBusy(false);
        setMsg("");
      }
      if (m.type === "facet" && m.seq === fseq.current) setChoices(m.rows);
      if (m.type === "receipt") {
        if (m.receipt) {
          restoreFocus.current = document.activeElement as HTMLElement;
          setDrawer(m.receipt);
        } else
          setError(
            "Чек не знайдено або початок ID відповідає кільком чекам. Уточніть ID.",
          );
      }
      if (m.type === "resolved" && m.seq === fseq.current)
        pickHandler.current(m.p);
      if (m.type === "error") {
        setError(m.message);
        setBusy(false);
        setMsg("");
      }
    };
    worker.postMessage({
      type: "load",
      fileKey: new URLSearchParams(location.search).get("source"),
    });
    return () => {
      worker.terminate();
      window.removeEventListener("popstate", pop);
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    setBusy(true);
    w.current?.postMessage({ type: "query", seq: ++seq.current, state: s, assignments });
  }, [s, ready, version, assignments]);
  useEffect(() => {
    if (!facet || !ready) return;
    setChoices([]);
    w.current?.postMessage({
      type: "facet", assignments,
      dim: facet,
      state: s,
      seq: ++fseq.current,
    });
  }, [s, ready, facet, version, assignments]);
  useEffect(() => {
    if (drawer) dialog.current?.showModal();
    else if (dialog.current?.open) {
      dialog.current.close();
      restoreFocus.current?.focus();
    }
  }, [drawer]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFacet(null);
        setMobile(false);
        setRatesOpen(false);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);
  function pick(k: Dim, v: string[]) {
    push({ ...s, p: { ...s.p, [k]: v } });
  }
  function upload(f?: File) {
    if (!f) return;
    if (!/\.(csv|xlsx)$/i.test(f.name)) {
      setError("Оберіть файл Syrve у форматі XLSX або CSV.");
      return;
    }
    setBusy(true);
    setMsg("Читаю " + f.name);
    setError("");
    setFacet(null);
    f.arrayBuffer()
      .then((buffer) =>
        w.current?.postMessage({ type: "import", name: f.name, buffer }, [
          buffer,
        ]),
      )
      .catch(() => {
        setError("Не вдалося прочитати файл");
        setBusy(false);
      });
    if (file.current) file.current.value = "";
  }
  const show = (i: number) => {
    push({ ...s, screen: i });
    setFacet(null);
    setMobile(false);
  };
  const reset = () => {
    push({
      ...structuredClone(initial),
      screen: s.screen,
      structure: s.structure,
      from: span[0],
      to: span[1],
      r: s.r,
    });
    setFacet(null);
  };
  const a = data?.all,
    prev = data?.prev,
    ds = data?.rows.daily || [],
    current = a ? cm(a) : null;
  const openReceipt = (id: string) =>
    w.current?.postMessage({ type: "receipt", id, rates: s.r });
  const metrics = a
    ? [
        {
          label: "Виручка після знижок",
          value: fmt(a.net),
          extra: "грн",
          field: (r: Row) => r.net,
          color: "#f5a623",
        },
        {
          label: "Валовий прибуток Syrve",
          value: fmt(margin(a)),
          extra: percent(margin(a), a.net) + " маржі",
          field: margin,
          color: "#79a9ff",
        },
        {
          label: "Чистий внесок · Net CM",
          value: fmt(current),
          extra:
            current === null
              ? "Потрібні ставки"
              : percent(current, a.net) + " виручки",
          field: cm,
          color: "#57d38c",
        },
        {
          label: "Унікальні чеки",
          value: fmt(a.checks),
          extra: format(a.checks ? a.n / a.checks : null, 2) + " позиції / чек",
          field: (r: Row) => r.checks,
          color: "#aab8ca",
        },
        {
          label: "Середній чек",
          value: format(a.checks ? a.net / a.checks : null, 2),
          extra: "грн / чек",
          field: (r: Row) => (r.checks ? r.net / r.checks : null),
          color: "#bac6e0",
        },
        {
          label: "Знижки",
          value: fmt(a.disc),
          extra: percent(a.disc, a.gross) + " до знижок",
          field: (r: Row) => r.disc,
          color: "#ff848c",
        },
      ]
    : [];
  const selected = Object.entries(s.p).filter(([, v]) => v?.length) as [
    Dim,
    string[],
  ][];
  return (
    <div
      className="shell"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDrag(true);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        upload(e.dataTransfer.files[0]);
      }}
    >
      {drag && (
        <div className="drop" onDragLeave={() => setDrag(false)}>
          <Upload />
          Відпустіть файл Syrve для імпорту
        </div>
      )}
      <aside className={"sidebar " + (mobile ? "isopen" : "")}>
        <a className="brand" href="/">
          <img src="/myastoriya-mark.png" alt="" />
          <div>
            <strong>МʼЯСТОРІЯ</strong>
            <small>CONTROL CENTER</small>
          </div>
        </a>
        <div className="source">
          <i />
          <div>
            <b>
              {ready
                ? "Дані по " + span[1].split("-").reverse().join(".")
                : "Завантаження"}
            </b>
            <small>{source.current || "Syrve"}</small>
          </div>
        </div>
        <details open className="report-navigation"><summary className="navlabel"><Utensils size={15} /> МЕНЮ <ChevronDown size={14} /></summary>
        <nav>
          {screens.map((n, i) => {
            const Icon = icons[i];
            return (
              <button
                key={n}
                className={s.screen === i ? "active" : ""}
                aria-current={s.screen === i ? "page" : undefined}
                onClick={() => show(i)}
              >
                <Icon size={17} />
                {n}
              </button>
            );
          })}
        </nav>
        </details>
        <a className="return" href="/">
          <ArrowUpRight size={16} />
          Основний BI
        </a>
      </aside>
      {mobile && (
        <button
          className="backdrop"
          aria-label="Закрити меню"
          onClick={() => setMobile(false)}
        />
      )}
      <main className="workspace">
        <header className="topbar">
          <div>
            <div className="eyebrow">
              <button
                className="mobilemenu icon"
                aria-label="Меню"
                onClick={() => setMobile(true)}
              >
                <MenuIcon size={18} />
              </button>
              КОМЕРЦІЙНА АНАЛІТИКА <span> / </span> SYRVE
            </div>
            <h1>{screens[s.screen]}</h1>
          </div>
          <div className="toolbar">
            <button
              className="control"
              disabled={!history.past}
              title="Назад"
              aria-label="Назад"
              onClick={() => window.history.back()}
            >
              <ArrowLeft size={16} />
            </button>
            <button
              className="control"
              disabled={!history.future}
              title="Вперед"
              aria-label="Вперед"
              onClick={() => window.history.forward()}
            >
              <ArrowRight size={16} />
            </button>
            <button
              className="control"
              title="Зафіксувати базовий зріз"
              onClick={() => {
                if (a)
                  setBase({ s: structuredClone(s), net: a.net, cm: cm(a) });
              }}
            >
              <Bookmark size={14} />
              <span>База</span>
            </button>
            <button className="gold" onClick={() => file.current?.click()}>
              <Upload size={15} />
              Імпорт Syrve
            </button>
            <input
              type="file"
              hidden
              ref={file}
              accept=".xlsx,.csv"
              onChange={(e) => upload(e.target.files?.[0])}
            />
          </div>
        </header>
        {error && (
          <div role="alert" className="error">
            {error}
            <button
              className="icon"
              aria-label="Закрити помилку"
              onClick={() => setError("")}
            >
              <X size={15} />
            </button>
          </div>
        )}
        <div className="command">
          <div className="commandhead">
            <button
              className="plain"
              aria-expanded={selOpen}
              onClick={() => setSelOpen(!selOpen)}
            >
              <Filter size={15} />
              Фільтри
              <ChevronDown size={13} />
            </button>
            <div className="badges">
              <button
                onClick={() => show(4)}
                className={"badge " + (data?.verified ? "success" : "")}
              >
                <ClipboardCheck size={13} />
                {data?.verified
                  ? "Звірено 100%"
                  : data?.hasControl
                    ? "Розбіжність"
                    : data
                      ? "Імпорт без контролю"
                      : "Перевірка"}
              </button>
              <button
                className="badge"
                onClick={() => setRatesOpen(!ratesOpen)}
                aria-expanded={ratesOpen}
              >
                <Settings2 size={14} />
                Витрати каналів
              </button>
            </div>
          </div>
          <div className="structurepick">
            <label>Структура довідника
              <select value={s.structure} onChange={e => {
                const structure = e.target.value as Structure;
                const {group, sub, ...other} = s.p;
                setFacet(null);
                push({...s, structure, p: other});
              }}>
                {(Object.entries(structures)).map(([key,label])=><option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <small>{structureNotes[s.structure]}</small>
          </div>
          {selOpen && (
            <div className="filterbody">
              <div className="dates">
                <label>
                  Від
                  <input
                    type="date"
                    value={s.from}
                    min={span[0]}
                    max={s.to}
                    onChange={(e) =>
                      e.target.value && push({ ...s, from: e.target.value })
                    }
                  />
                </label>
                <label>
                  До
                  <input
                    type="date"
                    value={s.to}
                    min={s.from}
                    max={span[1]}
                    onChange={(e) =>
                      e.target.value && push({ ...s, to: e.target.value })
                    }
                  />
                </label>
                <label>
                  Порівняння
                  <select
                    value={s.compare}
                    onChange={(e) =>
                      push({
                        ...s,
                        compare: e.target.value as State["compare"],
                      })
                    }
                  >
                    <option value="period">Попередній період</option>
                    <option value="month">Зсув на місяць</option>
                    <option value="week">Зсув на тиждень</option>
                  </select>
                </label>
                <button
                  className="quick"
                  onClick={() => {
                    const m = span[1].slice(0, 7);
                    push({ ...s, from: m + "-01", to: span[1] });
                  }}
                >
                  Останній місяць
                </button>
                <button
                  className="quick"
                  onClick={() => push({ ...s, from: span[0], to: span[1] })}
                >
                  Весь період
                </button>
              </div>
              <div className="selectors">
                {(Object.keys(dims) as Dim[]).map((k) => (
                  <button
                    key={k}
                    className={s.p[k]?.length ? "selected" : ""}
                    disabled={!ready}
                    aria-expanded={facet === k}
                    onClick={() => {
                      setSearch("");
                      setFacet(facet === k ? null : k);
                    }}
                  >
                    {dims[k]}
                    {s.p[k]?.length ? <b>{s.p[k]!.length}</b> : null}
                    <ChevronDown size={12} />
                  </button>
                ))}
              </div>
            </div>
          )}
          {facet && (
            <section className="picker" aria-label={"Вибір · " + dims[facet]}>
              <header>
                <b>
                  {dims[facet]} <MetricHelp name={dims[facet]} />
                </b>
                <button
                  className="icon"
                  aria-label="Закрити список"
                  onClick={() => setFacet(null)}
                >
                  <X size={15} />
                </button>
              </header>
              <input
                autoFocus
                placeholder="Пошук у списку"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <small>Значення · виручка, ₴ · Net CM %</small>
              <div>
                {choices
                  .filter((r) =>
                    (
                      r.key +
                      " " +
                      (facet === "sku" ? info[r.key]?.[1] || "" : "")
                    )
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .slice(0, 120)
                  .map((r) => {
                    const v = r.key,
                      checked = s.p[facet]?.includes(v),
                      cl = checked
                        ? "on"
                        : !r.n
                          ? "off"
                          : s.p[facet]?.length
                            ? "alt"
                            : "available";
                    return (
                      <button
                        className={cl}
                        key={v}
                        onClick={() => {
                          if (!r.n && !checked)
                            w.current?.postMessage({
                              type: "resolve", assignments,
                              seq: ++fseq.current,
                              state: s,
                              dim: facet,
                              value: v,
                            });
                          else
                            pick(
                              facet,
                              checked
                                ? s.p[facet]!.filter((x) => x !== v)
                                : [...(s.p[facet] || []), v],
                            );
                        }}
                      >
                        <i>{checked && <Check size={11} />}</i>
                        <span>
                          {v}
                          {facet === "sku" && <small>{info[v]?.[1]}</small>}
                        </span>
                        <b>{fmt(r.net)}</b>
                        <small>{percent(cm(r), r.net)}</small>
                      </button>
                    );
                  })}
              </div>
            </section>
          )}
          <div className="selections">
            {(s.from !== span[0] || s.to !== span[1]) && (
              <span>
                <button
                  aria-label="Скинути лише дати до всього періоду"
                  onClick={() => push({ ...s, from: span[0], to: span[1] })}
                >
                  {s.from} — {s.to} ×
                </button>
              </span>
            )}
            {selected.map(([k, vs]) => (
              <span key={k}>
                <button
                  onClick={() => {
                    setFacet(k);
                    setSearch("");
                  }}
                >
                  {dims[k]} ·{" "}
                  {vs.length > 2 ? vs.length + " обрано" : vs.map(v=>k==="sku" && info[v] ? info[v][1]+" · "+v : v).join(", ")}
                </button>
                <button
                  aria-label={"Зняти " + dims[k]}
                  onClick={() => pick(k, [])}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            <label className="clean">
              <input
                type="checkbox"
                checked={s.clean}
                onChange={(e) => push({ ...s, clean: e.target.checked })}
              />
              Виключити продажі з нульовою собівартістю
            </label>
            <MetricHelp name="Нульова собівартість" />
            <button className="reset" onClick={reset}>
              <RotateCcw size={12} />
              Скинути
            </button>
          </div>
          {ratesOpen && (
            <div className="rates">
              <div>
                <b>Сценарні ставки</b>
                <small>
                  Комісії від виручки. Фіксовані витрати — один раз на чек.
                  Порожня ставка потребує уточнення.
                </small>
              </div>
              <div className="ratefields">
                {(Object.keys(controls) as (keyof Rates)[]).map((k) => (
                  <label key={k}>
                    {controls[k][0]}
                    <input
                      type="number"
                      min={0}
                      max={["glovo", "bolt", "other"].includes(k) ? 100 : 10000}
                      step="any"
                      value={s.r[k] ?? ""}
                      placeholder="Введіть ставку"
                      onChange={(e) => {
                        if (e.target.validity.valid)
                          push({
                            ...s,
                            r: {
                              ...s.r,
                              [k]:
                                e.target.value === "" ? null : +e.target.value,
                            },
                          });
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="context" role="status">
          <span className={busy ? "pulse" : ""} />
          {msg || [s.from, s.to].join(" — ")}
          {!msg && data && " · " + format(data.rawLines) + " позицій у джерелі"}
          {busy && !msg ? " · перерахунок…" : ""}
        </div>
        {!!s.p.sku?.length && <section className="productfocus" aria-label="Вибрані товари"><small>{s.p.sku.length===1?"Вибраний товар":"Вибрані товари · "+s.p.sku.length}</small>
          {s.p.sku.slice(0,3).map(code=><div key={code}><strong>{info[code]?.[1] || "Товар"}</strong><span>Артикул {code}</span></div>)}
          {s.p.sku.length>3 && <details><summary>Ще {s.p.sku.length-3}</summary>{s.p.sku.slice(3).map(code=><div key={code}>{info[code]?.[1]} · {code}</div>)}</details>}
        </section>}
        {base && a && (
          <div className="baseline">
            <Bookmark size={14} />
            Від бази · виручка {format(a.net - base.net, 2)} ₴ · Net CM{" "}
            {format(
              current !== null && base.cm !== null ? current - base.cm : null,
              2,
            )}{" "}
            ₴<button onClick={() => push(base.s)}>Відновити</button>
            <button aria-label="Прибрати базу" onClick={() => setBase(null)}>
              <X size={12} />
            </button>
          </div>
        )}
        {!data ? (
          <div className="skeleton" aria-busy>
            <div />
            <div />
            <div />
          </div>
        ) : (
          <>
            <div className="kpis">
              {metrics.map((m, i) => {
                const v = m.field(a!),
                  p = prev ? m.field(prev) : null,
                  delta =
                    v !== null && p !== null && p !== 0
                      ? ((v - p) * 100) / Math.abs(p)
                      : null,
                  spark = ds
                    .map(m.field)
                    .filter((x): x is number => x !== null);
                return (
                  <div className="kpicell" key={m.label}>
                    <MetricHelp name={m.label} />
                    <button
                      className={"kpi " + (i === 2 ? "cm" : "")}
                      title={
                        i === 2 ? "Налаштувати ставки" : "Відкрити деталізацію"
                      }
                      onClick={() => {
                        if (i === 2) setRatesOpen(true);
                        else show([1, 3, 2, 2, 2, 4][i]);
                      }}
                    >
                      <small>{m.label}</small>
                      <strong>{m.value}</strong>
                      <span>{m.extra}</span>
                      <div className="spark">
                        <em title={data.comparison}>
                          {delta === null
                            ? ""
                            : (delta > 0 ? "+" : "") + format(delta, 1) + "%"}
                        </em>
                        <Spark values={spark} color={m.color} />
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
            {a?.missing ? (
              <div className="coverage">
                <CircleDollarSign size={15} />
                <span>
                  Внесок за відомими ставками <b>{fmt(a.knownGP)} ₴</b> ·
                  покриття {percent(a.knownNet, a.net)} виручки.
                </span>
                <button onClick={() => setRatesOpen(true)}>
                  Уточнити ставки
                </button>
              </div>
            ) : null}
            {s.screen === 3 && <CustomCatalog key={"catalog-" + s.structure} structure={s.structure} info={info} data={data} entries={manual} effective={assignments} save={saveAssignments} siteImport={s.structure==="site" ? <SiteImport rows={siteRows} statuses={siteMatch.statuses} count={siteMatch.assignments.length} save={saveSite}/> : undefined}/>}
            {a?.n ? (
              <Reports key={"reports-" + s.structure}
                data={data}
                state={s}
                change={push}
                pick={pick}
                info={info}
                openReceipt={openReceipt}
                showRates={() => setRatesOpen(true)}
              />
            ) : (
              <div className="panel empty">
                За вибраними фільтрами немає продажів.{" "}
                <button className="quick" onClick={reset}>
                  Скинути фільтри
                </button>
              </div>
            )}
            {source.current !== "Syrve · річний зріз" && (
              <button
                className="control"
                onClick={() => {
                  setBusy(true);
                  w.current?.postMessage({ type: "load" });
                }}
              >
                Повернути річний зріз Syrve
              </button>
            )}
          </>
        )}
      </main>
      <dialog
        ref={dialog}
        onCancel={() => setDrawer(null)}
        onClick={(e) => {
          if (e.target === dialog.current) setDrawer(null);
        }}
      >
        <div className="drawer">
          {drawer && (
            <>
              <header>
                <div className="eyebrow">ІНСПЕКТОР ЧЕКА</div>
                <button
                  className="icon"
                  aria-label="Закрити чек"
                  onClick={() => setDrawer(null)}
                >
                  <X size={18} />
                </button>
              </header>
              <h2>{drawer.store}</h2>
              <p>
                {drawer.date} · {drawer.detail}
              </p>
              <code>{drawer.id}</code>
              <div className="inspects">
                {[
                  ["Виручка", drawer.total.net],
                  ["Валовий прибуток", margin(drawer.total)],
                  [
                    "Комісія",
                    drawer.charge[0] === null ? null : drawer.total.fee,
                  ],
                  [
                    "Кур’єр",
                    drawer.charge[1] === null ? null : drawer.total.delivery,
                  ],
                  [
                    "Пакування",
                    drawer.charge[2] === null ? null : drawer.total.pack,
                  ],
                  ["Net CM", cm(drawer.total)],
                ].map(([title, val]) => (
                  <div key={String(title)}>
                    <small>
                      {title}{" "}
                      <MetricHelp
                        name={String(title)}
                        explanation={
                          title === "Net CM"
                            ? "Валовий прибуток цього чека мінус комісія каналу, кур’єр і пакування."
                            : title === "Комісія"
                              ? "Комісія за ставкою цього каналу від виручки чека."
                              : title === "Кур’єр" || title === "Пакування"
                                ? "Витрати на весь чек за ставкою каналу."
                                : undefined
                        }
                      />
                    </small>
                    <b>{format(val as number | null, 2)} ₴</b>
                  </div>
                ))}
              </div>
              <h3>Позиції · {format(drawer.total.n)}</h3>
              <div className="heatScroll">
                <table className="simple">
                  <thead>
                    <tr>
                      {[
                        "Артикул",
                        "Страва",
                        "Од.",
                        "К-сть",
                        "До знижок",
                        "Знижка",
                        "Виручка",
                        "Собівартість",
                      ].map((x) => (
                        <th key={x}>
                          {x} <MetricHelp name={x} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {drawer.rows.map((r, i) => (
                      <tr key={i}>
                        {r.map((v, j) => (
                          <td key={j}>
                            {typeof v === "number"
                              ? format(v, j === 3 ? 3 : 2)
                              : v}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}
