import * as XLSX from "xlsx";
import type { Dataset, Meta, Ticket, Line } from "../model";
export function numeric(x: unknown): number {
  const s = String(x ?? "")
    .trim()
    .replace(/[\s\u00a0\u202f]/g, "")
    .replace(",", ".")
    .replace(/^\((.+)\)$/, "-$1");
  if (!s || !Number.isFinite(Number(s)))
    throw Error("Некоректне число «" + String(x ?? "") + "»");
  return Number(s);
}
const norm = (s: unknown) =>
  String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/[’ʼ]/g, "'")
    .replace(/\s+/g, " ");
function day(value: unknown) {
  if (typeof value === "number") {
    const d = XLSX.SSF.parse_date_code(value);
    return d ? date(d.y, d.m, d.d) : "";
  }
  const v = String(value).trim(),
    a = v.match(/^(\d{4})-(\d\d)-(\d\d)(?:$|[T ])/),
    b = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  return a ? date(+a[1], +a[2], +a[3]) : b ? date(+b[3], +b[2], +b[1]) : "";
}
function date(y: number, m: number, d: number) {
  const v = new Date(Date.UTC(y, m - 1, d));
  return v.getUTCFullYear() === y &&
    v.getUTCMonth() === m - 1 &&
    v.getUTCDate() === d
    ? v.toISOString().slice(0, 10)
    : "";
}
export function parseExport(
  buf: ArrayBuffer,
  name: string,
  base?: Meta,
): Dataset {
  const csv = /\.csv$/i.test(name);
  const wb = XLSX.read(csv ? new TextDecoder().decode(buf) : buf, {
    type: csv ? "string" : "array",
    raw: true,
    cellText: true,
    cellDates: false,
  });
  const required = {
    day: ["Обліковий день", "Дата", "OpenDate.Typed"],
    store: ["Локація", "Заклад"],
    owner: ["Власність"],
    brand: ["Бренд"],
    channel: ["Канал"],
    detail: ["Деталізація каналу"],
    check: ["Ключ чека", "ID чека", "UniqOrderId.Id"],
    sku: ["Артикул", "Артикул Syrve", "DishCode"],
    name: ["Назва страви", "Страва", "Товар", "Страва / товар"],
    unit: [
      "Од. виміру",
      "Од. Syrve",
      "Одиниця Syrve",
      "Од.",
      "Од. виміру Syrve",
      "Одиниця виміру",
      "Одиниця",
    ],
    qty: ["Кількість", "Кількість (у вих. од.)", "DishAmountInt"],
    net: [
      "Виручка, грн",
      "Після знижок, грн",
      "Після знижки, грн",
      "DishDiscountSumInt",
    ],
    gross: ["До знижок, грн", "До знижки, грн", "DishSumInt"],
    discount: ["Знижки, грн", "Знижка, грн", "DiscountSum"],
    cost: ["Собівартість, грн", "ProductCostBase.ProductCost"],
  };
  const optional = {
    id: ["DishId"],
    size: ["Розмір"],
    group: ["Управлінська категорія", "Ручна група", "Аналітична група"],
    sub: ["Підгрупа", "Група для аналізу"],
    rawgroup: ["Група Syrve", "Група страви Syrve"],
    category: ["Категорія Syrve"],
    state: ["Стан стейка"],
    raw: ["OrderType", "Тип замовлення Syrve"],
    ret: ["Повернення Syrve, грн", "Повернення, грн"],
    inc: ["Надбавки, грн", "Надбавка, грн"],
    item: ["ItemSaleEvent.Id", "ID позиції"],
    count: ["Позиції чека", "Кількість позицій", "OrderItems"],
  };
  let sheet: XLSX.WorkSheet | undefined,
    head = 0,
    headers: string[] = [],
    missing: string[] = [];
  for (const n of wb.SheetNames) {
    const sh = wb.Sheets[n];
    const bounds = XLSX.utils.decode_range(sh["!ref"] || "A1:A1");
    for (let r = bounds.s.r; r <= Math.min(bounds.e.r, 12); r++) {
      const h = Array.from({ length: bounds.e.c + 1 }, (_, c) =>
        norm(sh[XLSX.utils.encode_cell({ r, c })]?.v),
      );
      const absent = Object.values(required)
        .filter((opts) => !opts.some((a) => h.includes(norm(a))))
        .map((o) => o[0]);
      if (!missing.length || absent.length < missing.length) missing = absent;
      if (!absent.length) {
        sheet = sh;
        head = r;
        headers = h;
        break;
      }
    }
    if (sheet) break;
  }
  if (!sheet)
    throw Error(
      "Немає аркуша з обов’язковими колонками. Перевірте: " +
        missing.join(", "),
    );
  const ix = Object.fromEntries(
    Object.entries({ ...required, ...optional }).map(([k, arr]) => [
      k,
      headers.findIndex((h) => arr.map(norm).includes(h)),
    ]),
  );
  const tables: Meta = { stores: [], channels: [], products: [], months: [] },
    tickets: Ticket[] = [],
    lines: Line[] = [],
    seen = new Set<string>(),
    ids = new Map<string, number>(),
    pmap = new Map<string, number>(),
    smap = new Map<string, number>(),
    cmap = new Map<string, number>();
  const index = (map: Map<string, number>, list: string[][], v: string[]) => {
    const key = JSON.stringify(v);
    let i = map.get(key);
    if (i === undefined) {
      i = list.length;
      map.set(key, i);
      list.push(v);
    }
    return i;
  };
  const lookup = new Map<string, string[] | null>();
  for (const p of base?.products || []) {
    for (const key of [p[7] + "|" + p[9], p[0] + "|" + p[9], p[0]]) {
      const old = lookup.get(key);
      if (old === undefined) lookup.set(key, p);
      else if (
        old &&
        (old[11] !== p[11] || old[12] !== p[12] || old[6] !== p[6])
      )
        lookup.set(key, null);
    }
  }
  const range = XLSX.utils.decode_range(sheet["!ref"]!);
  for (let r = head + 1; r <= range.e.r; r++) {
    const val = (k: string, formatted = false) => {
      if (ix[k] < 0) return "";
      const cell = sheet![XLSX.utils.encode_cell({ r, c: ix[k] })];
      return cell ? (formatted ? (cell.w ?? cell.v) : cell.v) : "";
    };
    const str = (k: string) => String(val(k, true)).trim();
    if (!Object.keys(required).some((k) => String(val(k) ?? "").trim()))
      continue;
    try {
      const dt = day(val("day")),
        ck = str("check"),
        sku = str("sku"),
        unit = str("unit"),
        pid = str("id") || sku;
      if (!dt || !ck || !sku || !unit || !str("store") || !str("detail"))
        throw Error("Відсутній ключ, одиниця, заклад, деталізація або дата");
      const ref =
        lookup.get(pid + "|" + str("size")) ??
        lookup.get(sku + "|" + str("size")) ??
        lookup.get(sku);
      const prod = [
        sku,
        str("name"),
        ref?.[2] || str("rawgroup"),
        str("category"),
        unit,
        ref?.[5] || "Товар / страва",
        str("state") || ref?.[6] || "",
        pid,
        str("rawgroup"),
        str("size"),
        "Імпорт",
        str("group") || ref?.[11] || "Потребує мапінгу",
        str("sub") || ref?.[12] || str("rawgroup") || "Без підгрупи",
      ];
      const p = index(pmap, tables.products, prod),
        s = index(smap, tables.stores, [
          str("store"),
          str("brand"),
          str("owner"),
          str("store"),
        ]),
        c = index(cmap, tables.channels, [
          str("channel"),
          str("detail"),
          str("raw"),
          "",
        ]);
      let k = ids.get(ck);
      if (k === undefined) {
        k = tickets.length;
        ids.set(ck, k);
        tickets.push([ck, dt, s, c]);
      } else if (
        tickets[k][1] !== dt ||
        tickets[k][2] !== s ||
        tickets[k][3] !== c
      )
        throw Error("Ключ чека повторюється в різних умовах");
      const item = str("item");
      if (item && seen.has(item)) throw Error("Повторний ID позиції");
      if (item) seen.add(item);
      const amount = (key: string) => Math.round(numeric(val(key)) * 100),
        optionalAmount = (key: string) => (ix[key] < 0 ? 0 : amount(key));
      const gross = amount("gross"),
        net = amount("net"),
        disc = amount("discount"),
        inc = ix.inc < 0 ? net - gross + disc : amount("inc");
      if (Math.abs(gross - disc + inc - net) > 1)
        throw Error("Суми до/після знижок не узгоджуються");
      lines.push([
        k,
        p,
        numeric(val("qty")),
        gross,
        disc,
        net,
        Math.round(numeric(val("cost")) * 1e6),
        optionalAmount("ret"),
        ix.count < 0 ? 1 : numeric(val("count")),
        inc,
      ]);
    } catch (e) {
      throw Error("Рядок " + (r + 1) + ": " + (e as Error).message);
    }
  }
  if (!lines.length) throw Error("Файл не містить продажів");
  return { meta: tables, tickets, lines, source: name };
}
