import { structures, type Structure } from "./taxonomy";
export const dims = {
  brand: "Бренд",
  owner: "Власність",
  store: "Локація",
  channel: "Канал",
  detail: "Деталізація каналу",
  group: "Категорія",
  sub: "Підгрупа",
  sku: "Артикул",
  unit: "Одиниця",
  state: "Стан стейка",
  basket: "Кошик чека",
  flag: "Якість",
};
export type Dim = keyof typeof dims;
export type Picks = Partial<Record<Dim, string[]>>;
export const controls = {
  glovo: ["Glovo, %", 28],
  bolt: ["Bolt Food, %", 25],
  courier: ["Кур’єр, грн/чек", 157.2],
  ownGlovo: ["Кур’єр Glovo, грн/чек", null],
  pack: ["Пакування на виніс, грн/чек", 15],
  packDelivery: ["Пакування доставки, грн/чек", 20],
  other: ["Інші агрегатори, %", null],
} as const;
export type Rates = Record<keyof typeof controls, number | null>;
export const initialRates = Object.fromEntries(
  Object.entries(controls).map(([k, v]) => [k, v[1]]),
) as Rates;
export { screens } from "../screens";
export type State = {
  structure: Structure;
  p: Picks;
  from: string;
  to: string;
  clean: boolean;
  screen: number;
  r: Rates;
  price: number;
  elastic: number;
  discount: number;
  shift: number;
  grain: "day" | "week" | "month";
  compare: "period" | "week" | "month";
};
export const initial: State = {
  structure: "managed",
  p: {},
  from: "2026-01-01",
  to: "2026-11-30",
  clean: false,
  screen: 0,
  r: initialRates,
  price: 0,
  elastic: -1,
  discount: 0,
  shift: 0,
  grain: "month",
  compare: "period",
};
export const baskets = [
  "< 300",
  "300–600",
  "600–1 200",
  "1 200–2 500",
  "≥ 2 500",
];
export type Meta = {
  stores: string[][];
  channels: string[][];
  products: string[][];
  months: string[];
};
export type Ticket = [string, string, number, number];
export type Line = number[];
export type Dataset = {
  meta: Meta;
  tickets: Ticket[];
  lines: Line[];
  source: string;
  ref?: { net: number; checks: number; lines: number; cost: number };
};
export type Row = {
  key: string;
  gross: number;
  net: number;
  cost: number;
  disc: number;
  inc: number;
  ret: number;
  fee: number;
  delivery: number;
  pack: number;
  missing: number;
  knownNet: number;
  knownGP: number;
  checks: number;
  n: number;
  kg: number;
  pcs: number;
  serv: number;
  q: number;
  last: number;
  min: number;
  max: number;
};
export type Group = Record<string, Row>;
export type Result = {
  catalogKey: string;
  all: Row;
  prev: Row | null;
  rows: Record<string, Row[]>;
  ms: number;
  span: string[];
  source: string;
  verified: boolean;
  hasControl: boolean;
  refs: string;
  units: Record<string, string>;
  names: Record<string, string>;
  baseline?: Row;
  issues: string[];
  receiptIds: string[];
  skuInfo: Record<string, string[]>;
  skuVariance: string[];
  scope: Row;
  comparison: string;
  scenario: { net: number; cost: number; fees: number; cm: number | null };
  rawLines: number;
};
export const margin = (a: Row) => a.net - a.cost;
export const cm = (a: Row) =>
  a.missing ? null : margin(a) - a.fee - a.delivery - a.pack;
export const format = (v: number | null | undefined, d = 0) =>
  v == null || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("uk-UA", {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      });
export const percent = (v: number | null, b: number) =>
  v === null || !b ? "—" : format((v * 100) / b, 1) + "%";
export function fromURL(search: string): State {
  const q = new URLSearchParams(search),
    s = structuredClone(initial);
  for (const k of Object.keys(dims) as Dim[]) {
    const a = q.getAll(k).filter(Boolean);
    if (a.length) s.p[k] = [...new Set(a)];
  }
  for (const k of ["from", "to"] as const) {
    const v = q.get(k);
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) s[k] = v;
  }
  const requested = q.get("structure");
  if (requested && Object.hasOwn(structures, requested)) s.structure = requested as Structure;
  s.clean = q.get("clean") === "1";
  s.screen = Math.min(4, Math.max(0, Math.trunc(Number(q.get("tab")) || 0)));
  for (const k of Object.keys(controls) as (keyof Rates)[]) {
    if (q.has(k)) {
      const val = q.get(k),
        n = Number(val);
      s.r[k] =
        val === ""
          ? null
          : Number.isFinite(n) &&
              n >= 0 &&
              n <= (["glovo", "bolt", "other"].includes(k) ? 100 : 10000)
            ? n
            : s.r[k];
    }
  }
  for (const [key, min, max] of [
    ["price", -10, 20],
    ["elastic", -4, 0],
    ["discount", 0, 100],
    ["shift", 0, 100],
  ] as const) {
    const n = Number(q.get(key));
    if (q.has(key) && Number.isFinite(n))
      s[key] = Math.max(min, Math.min(max, n));
  }
  if (q.get("grain") === "day" || q.get("grain") === "week")
    s.grain = q.get("grain") as State["grain"];
  if (q.get("compare") === "month" || q.get("compare") === "week")
    s.compare = q.get("compare") as State["compare"];
  return s;
}
export function toURL(s: State) {
  const q = new URLSearchParams();
  for (const k of Object.keys(dims) as Dim[])
    for (const v of s.p[k] || []) q.append(k, v);
  for (const k of [
    "from",
    "to",
    "structure",
    "grain",
    "compare",
    "price",
    "elastic",
    "discount",
    "shift",
  ] as const)
    if (s[k] !== initial[k]) q.set(k, String(s[k]));
  if (s.clean) q.set("clean", "1");
  if (s.screen) q.set("tab", String(s.screen));
  for (const k of Object.keys(controls) as (keyof Rates)[])
    if (s.r[k] !== initialRates[k]) q.set(k, String(s.r[k] ?? ""));
  return q.toString();
}
