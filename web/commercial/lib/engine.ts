import type {Assignment} from "./site-import";
import {categoryPath, type Structure} from "./taxonomy";
import {
  baskets,
  cm,
  dims,
  type Dataset,
  type Dim,
  type Group,
  type Rates,
  type Result,
  type Row,
  type State,
} from "./model";
const keys = Object.keys(dims) as Dim[];
const empty = (key: string): Row => ({
  key,
  gross: 0,
  net: 0,
  cost: 0,
  disc: 0,
  inc: 0,
  ret: 0,
  fee: 0,
  delivery: 0,
  pack: 0,
  missing: 0,
  knownNet: 0,
  knownGP: 0,
  checks: 0,
  n: 0,
  kg: 0,
  pcs: 0,
  serv: 0,
  q: 0,
  last: -1,
  min: Infinity,
  max: -Infinity,
});
type Charge = [number | null, number | null, number | null];
export function rates(channel: string[], r: Rates): Charge {
  const [ch, det, raw] = channel,
    d = (det + " " + raw).toLowerCase();
  if (/наша доставка курьерами глово|власна доставка кур’єрами glovo/.test(d))
    return [0, r.ownGlovo, r.packDelivery];
  if (ch === "Агрегатор" || /маркетплейс|bolt food|^glovo /.test(d))
    return [
      /glovo/i.test(d) ? r.glovo : /bolt/i.test(d) ? r.bolt : r.other,
      0,
      r.pack,
    ];
  if (/самовив|collection|самовыв/.test(d)) return [0, 0, r.pack];
  if (ch === "Доставка" || /курьер|кур’єр/.test(d))
    return [0, r.courier, r.packDelivery];
  return ch === "Заклад" || /заклад/.test(d) ? [0, 0, 0] : [null, null, null];
}
function earlier(s: State) {
  const base = new Date(s.from + "T00:00:00Z"),
    end = new Date(s.to + "T00:00:00Z"),
    d = 86400000,
    iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  if (!Number.isFinite(+base) || !Number.isFinite(+end) || end < base)
    return ["", ""];
  if (s.compare === "week") return [iso(+base - 7 * d), iso(+end - 7 * d)];
  if (
    s.compare === "month" ||
    (base.getUTCDate() === 1 && new Date(+end + d).getUTCDate() === 1)
  ) {
    const count =
      s.compare === "month"
        ? 1
        : (end.getUTCFullYear() - base.getUTCFullYear()) * 12 +
          end.getUTCMonth() -
          base.getUTCMonth() +
          1;
    const shift = (v: Date) => {
      const first = new Date(
        Date.UTC(v.getUTCFullYear(), v.getUTCMonth() - count, 1),
      );
      const last = new Date(
        Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
      ).getUTCDate();
      first.setUTCDate(
        new Date(+v + d).getUTCDate() === 1
          ? last
          : Math.min(v.getUTCDate(), last),
      );
      return iso(+first);
    };
    return [shift(base), shift(end)];
  }
  return [iso(+base - (+end - +base + d)), iso(+base - d)];
}
export class Engine {
  data: Dataset;
  index: Record<string, Uint32Array> = {};
  values: Record<string, string[]> = {};
  masks = new Map<string, Uint32Array>();
  absolute: Float64Array;
  ticketLines: Uint32Array;
  starts: Uint32Array;
  span: string[];
  dates: string[];
  dateIndex: Uint16Array;
  verified: boolean;
  errors: string[] = [];
  net = 0;
  cost = 0;
  skuInfo: Record<string, string[]> = {};
  variance = new Set<string>();
  queryCache = new Map<string, Result>();
  refs: string;
  unit: Uint8Array;
  constructor(d: Dataset) {
    this.data = d;
    d.lines.sort((a, b) => a[0] - b[0]);
    const n = d.lines.length,
      t = d.tickets.length;
    this.absolute = new Float64Array(t);
    this.ticketLines = new Uint32Array(t);
    this.starts = new Uint32Array(t + 1);
    this.unit = new Uint8Array(n);
    const sales = new Float64Array(t),
      days = [...new Set(d.tickets.map((t) => t[1]))].sort();
    this.dates = days;
    this.dateIndex = new Uint16Array(n);
    this.span = [days[0], days.at(-1)!];
    const dayIds = new Map(days.map((v, i) => [v, i]));
    const dictionaries = new Map(
      keys.map((k) => [k, new Map<string, number>()]),
    );
    for (const k of keys) {
      this.index[k] = new Uint32Array(n);
      this.values[k] = [];
    }
    const flagSet = new Map<string, Set<string>>();
    const observed = new Map<string, number>();
    for (const x of d.lines) {
      const [k, p, qty, , , net, cost] = x;
      sales[k] += net;
      this.absolute[k] += Math.abs(net);
      this.ticketLines[k]++;
      this.net += net;
      this.cost += cost;
      const product = d.meta.products[p];
      if (qty > 0 && net > 0) {
        const group = product[0] + "|" + product[4],
          v = Math.round(cost / qty / 10000);
        if (!observed.has(group)) observed.set(group, v);
        else if (observed.get(group) !== v) this.variance.add(group);
      }
    }
    for (let i = 0; i < t; i++)
      this.starts[i + 1] = this.starts[i] + this.ticketLines[i];
    for (let i = 0; i < n; i++) {
      const x = d.lines[i],
        ticket = d.tickets[x[0]],
        s = d.meta.stores[ticket[2]],
        c = d.meta.channels[ticket[3]],
        p = d.meta.products[x[1]],
        v = sales[x[0]] / 100;
      const sku = p[0];
      this.skuInfo[sku] = p;
      this.unit[i] = /^(кг|kg)$/i.test(p[4])
        ? 1
        : /^(serv|порц.*)$/i.test(p[4])
          ? 2
          : /^(pcs|шт.*|пл.*|уп.*)$/i.test(p[4])
            ? 3
            : 0;
      const flags = [];
      if (x[6] === 0 && x[5] > 0) flags.push("Нульова собівартість");
      if (x[5] * 10000 < x[6]) flags.push("Від’ємна маржа");
      if (x[7]) flags.push("Повернення");
      if (x[4] !== 0) flags.push("Є знижка");
      if (x[9] !== 0) flags.push("Є надбавка");
      if (x[6] !== 0) flags.push("Ненульова собівартість");
      if (this.variance.has(sku + "|" + p[4])) flags.push("Різна собівартість");
      const flag = flags.join(" / ") || "Без позначок";
      if (!flagSet.has(flag)) flagSet.set(flag, new Set(flags));
      const fields: Record<Dim, string> = {
        brand: s[1],
        owner: s[2],
        store: s[0],
        channel: c[0],
        detail:
          c[2] === "Наша доставка курьерами Глово"
            ? "Власна доставка кур’єрами Glovo"
            : c[1],
        group: p[11] || "Потребує мапінгу",
        sub: p[12] || p[8] || "Без підгрупи",
        sku,
        unit: p[4],
        state:
          p[6] ||
          (p[11] === "Стейки" ? "Потребує уточнення" : "Не застосовується"),
        basket:
          baskets[v < 300 ? 0 : v < 600 ? 1 : v < 1200 ? 2 : v < 2500 ? 3 : 4],
        flag,
      };
      this.dateIndex[i] = dayIds.get(ticket[1])!;
      for (const k of keys) {
        const m = dictionaries.get(k)!;
        const val = fields[k] || "Не вказано";
        let id = m.get(val);
        if (id === undefined) {
          id = m.size;
          m.set(val, id);
          this.values[k].push(val);
        }
        this.index[k][i] = id;
      }
    }
    this.verified =
      !!d.ref &&
      this.net === Math.round(d.ref.net * 100) &&
      t === d.ref.checks &&
      n === d.ref.lines &&
      Math.abs(this.cost / 1e6 - d.ref.cost) < 0.011;
    this.refs = d.ref
      ? "Виручка, собівартість, чеки й позиції звірені з контролем Syrve."
      : "Для цього імпорту незалежний контроль не надано.";
  }
  private hierarchyKey = "";
  useStructure(structure: Structure, assignments: Assignment[]) {
    const key = JSON.stringify([structure, assignments]);
    if (this.hierarchyKey === key) return;
    const overrides = new Map(assignments.map(a=>[a[0],a]));
    const paths = this.data.meta.products.map(p => {const a=overrides.get(p[0]);return categoryPath(p,structure,a?.[1],a?.[2]);});
    for (const [level, dim] of (["group","sub"] as const).entries()) {
      const labels = [...new Set(paths.map(path => path[level]))];
      const ids = new Map(labels.map((label, id) => [label, id]));
      const productIds = paths.map(path => ids.get(path[level])!);
      const index = this.index[dim];
      this.data.lines.forEach((line,i) => {index[i] = productIds[line[1]];});
      this.values[dim] = labels;
    }
    for (const token of this.masks.keys()) if (token.startsWith("group\0") || token.startsWith("sub\0")) this.masks.delete(token);
    this.hierarchyKey = key;
  }
  mask(k: Dim, v: string) {
    const token = k + "\0" + v;
    let m = this.masks.get(token);
    if (m) return m;
    const ids = this.values[k],
      index = this.index[k];
    m = new Uint32Array(Math.ceil(index.length / 32));
    const yes = new Set(
      ids.flatMap((s, i) =>
        (k === "flag" ? s.split(" / ").includes(v) : s === v) ? [i] : [],
      ),
    );
    for (let i = 0; i < index.length; i++)
      if (yes.has(index[i])) m[i >>> 5] |= 1 << (i & 31);
    if (this.masks.size >= 160)
      this.masks.delete(this.masks.keys().next().value!);
    this.masks.set(token, m);
    return m;
  }
  selection(s: State, omit?: Dim) {
    const a = new Uint32Array(Math.ceil(this.data.lines.length / 32));
    a.fill(0xffffffff);
    for (const k of keys) {
      if (k === omit || !s.p[k]?.length) continue;
      const combined = new Uint32Array(a.length);
      for (const v of s.p[k]!) {
        const m = this.mask(k, v);
        for (let w = 0; w < a.length; w++) combined[w] |= m[w];
      }
      for (let w = 0; w < a.length; w++) a[w] &= combined[w];
    }
    if (s.clean) {
      const m = this.mask("flag", "Нульова собівартість");
      for (let w = 0; w < a.length; w++) a[w] &= ~m[w];
    }
    return a;
  }
  each(bits: Uint32Array, fn: (i: number) => void) {
    for (let w = 0; w < bits.length; w++) {
      let v = bits[w];
      while (v) {
        const b = v & -v,
          i = (w << 5) + 31 - Math.clz32(b);
        if (i < this.data.lines.length) fn(i);
        v ^= b;
      }
    }
  }
  calculator(r: Rates) {
    const ds = this.data,
      fees = ds.meta.channels.map((c) => rates(c, r));
    return (i: number) => {
      const x = ds.lines[i],
        k = x[0],
        n = x[5] / 100,
        c = x[6] / 1e6,
        fee = fees[ds.tickets[k][3]],
        share = this.absolute[k]
          ? Math.abs(x[5]) / this.absolute[k]
          : 1 / this.ticketLines[k];
      return [
        n,
        c,
        fee[0] === null || fee[1] === null || fee[2] === null ? 1 : 0,
        (n * (fee[0] ?? 0)) / 100,
        (fee[1] ?? 0) * share,
        (fee[2] ?? 0) * share,
      ];
    };
  }
  add(b: Row, i: number, z: number[]) {
    const x = this.data.lines[i];
    b.net += z[0];
    b.cost += z[1];
    b.missing += z[2];
    b.fee += z[3];
    b.delivery += z[4];
    b.pack += z[5];
    if (!z[2]) {
      b.knownNet += z[0];
      b.knownGP += z[0] - z[1] - z[3] - z[4] - z[5];
    }
    b.gross += x[3] / 100;
    b.disc += x[4] / 100;
    b.inc += x[9] / 100;
    b.ret += x[7] / 100;
    b.n += x[8];
    b.q += x[2];
    if (this.unit[i] === 1) b.kg += x[2];
    if (this.unit[i] === 2) b.serv += x[2];
    if (this.unit[i] === 3) b.pcs += x[2];
    if (b.last !== x[0]) {
      b.checks++;
      b.last = x[0];
    }
    if (x[2] > 0 && x[5] > 0) {
      const per = z[1] / x[2];
      b.min = Math.min(b.min, per);
      b.max = Math.max(b.max, per);
    }
  }
  facet(s: State, k: Dim) {
    if (k === "flag") {
      const bits = this.selection(s, k),
        acc = new Map<string, Row>(),
        calc = this.calculator(s.r);
      this.each(bits, (i) => {
        const day = this.dates[this.dateIndex[i]];
        if (day < s.from || day > s.to) return;
        const z = calc(i);
        for (const f of this.values.flag[this.index.flag[i]].split(" / ")) {
          const r = acc.get(f) ?? empty(f);
          acc.set(f, r);
          this.add(r, i, z);
        }
      });
      return [...new Set(this.values.flag.flatMap((x) => x.split(" / ")))]
        .map((f) => acc.get(f) || empty(f))
        .sort((a, b) => b.net - a.net);
    }
    const bits = this.selection(s, k),
      acc: Row[] = [],
      calc = this.calculator(s.r),
      range = this.dates.map((d) => d >= s.from && d <= s.to);
    this.each(bits, (i) => {
      if (!range[this.dateIndex[i]]) return;
      const id = this.index[k][i];
      const row = (acc[id] ??= empty(this.values[k][id]));
      this.add(row, i, calc(i));
    });
    return this.values[k]
      .map((v, i) => acc[i] || empty(v))
      .sort((a, b) => b.net - a.net);
  }
  run(s: State, assignments: Assignment[] = []): Result {
    this.useStructure(s.structure, assignments);
    const start = performance.now(),
      catalogKey = JSON.stringify([s.structure, assignments]),
      cacheKey = JSON.stringify(s) + catalogKey;
    const hit = this.queryCache.get(cacheKey);
    if (hit) return { ...hit, ms: performance.now() - start };
    const [a, b] = earlier(s),
      prevOk = a >= this.span[0] && b <= this.span[1],
      period = this.dates.map((d) => [
        d >= s.from && d <= s.to,
        prevOk && d >= a && d <= b,
      ]),
      bits = this.selection(s),
      calc = this.calculator(s.r);
    const all = empty("Усі"),
      prior = empty("Попередній"),
      scope = empty("Усі"),
      grouped: Record<string, Map<string, Row>> = {},
      receipts: string[] = [],
      issues: string[] = [];
    let prevCheck = -1,
      scenarioNet = 0,
      scenarioCost = 0,
      scenarioFees = 0,
      unknown = false;
    const d = this.data,
      calendar = this.dates.map((day) => {
        if (s.grain === "day") return day;
        if (s.grain === "month") return day.slice(0, 7);
        const date = new Date(day + "T00:00:00Z");
        date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
        return date.toISOString().slice(0, 10);
      });
    const val = (k: Dim, i: number) => this.values[k][this.index[k][i]];
    this.each(bits, (i) => {
      const [cur, previous] = period[this.dateIndex[i]];
      if (!cur && !previous) return;
      const z = calc(i);
      const dim = (g: string, key: string) => {
        const map = (grouped[g] ??= new Map());
        let obj = map.get(key);
        if (!obj) {
          obj = empty(key);
          map.set(key, obj);
        }
        this.add(obj, i, z);
      };
      if (previous) {
        this.add(prior, i, z);
        if (s.screen === 0) dim("previousGroup", val("group", i));
      }
      if (!cur) return;
      const x = d.lines[i],
        k = x[0];
      this.add(all, i, z);
      const dt = calendar[this.dateIndex[i]],
        loc = val("store", i),
        detail = val("detail", i),
        grp = val("group", i);
      dim("trend", dt);
      dim("daily", this.dates[this.dateIndex[i]]);
      if (s.screen === 0) {
        dim("matrix", loc + "\t" + detail);
        const subgroup = val("sub", i);
        dim("overviewSub", JSON.stringify([grp, subgroup]));
        dim(
          "overviewSku",
          JSON.stringify([grp, subgroup, val("sku", i), val("unit", i)]),
        );
        dim("group", grp);
        dim("store", loc);
        dim("detail", detail);
      }
      if (s.screen === 1) {
        dim("store", loc);
        dim("brand", val("brand", i));
        dim("group", grp);
        dim("format", val("owner", i) + " · " + val("brand", i));
      }
      if (s.screen === 2) {
        dim("detail", detail);
        dim("basket", val("basket", i));
        dim("basketDetail", val("basket", i) + "\t" + detail);
        dim("group", grp);
        dim("sku", val("sku", i));
        dim("store", loc);
      }
      if (s.screen === 3) {
        dim("catalogSku", JSON.stringify([grp, val("sku", i), val("unit", i)]));
        dim("categoryChannel", grp + "\t" + detail);
        dim("group", grp);
        dim("sub", val("sub", i));
        dim("skuUnit", val("sku", i) + "\t" + val("unit", i));
        dim("store", loc);
        dim("detail", detail);
      }
      if (s.screen === 4) {
        if (x[6] === 0 && x[5] > 0) dim("zero", val("sku", i));
        if (this.variance.has(val("sku", i) + "|" + val("unit", i)))
          dim("variance", val("sku", i) + "\t" + val("unit", i));
        for (const f of val("flag", i).split(" / ")) dim("flag", f);
        const vol = Math.max(0, 1 + (s.elastic * s.price) / 100),
          net =
            (z[0] + ((x[4] / 100) * s.discount) / 100) *
            (1 + s.price / 100) *
            vol;
        scenarioNet += net;
        scenarioCost += z[1] * vol;
        const chan = d.meta.channels[d.tickets[k][3]],
          shift = chan[0] === "Агрегатор" ? s.shift / 100 : 0,
          share = this.absolute[k]
            ? Math.abs(x[5]) / this.absolute[k]
            : 1 / this.ticketLines[k];
        const coeff = rates(chan, s.r)[0];
        if (
          (z[2] && shift < 1) ||
          (shift && (s.r.courier === null || s.r.packDelivery === null))
        )
          unknown = true;
        scenarioFees +=
          (1 - shift) * ((net * (coeff ?? 0)) / 100 + (z[4] + z[5]) * vol) +
          shift * share * ((s.r.courier ?? 0) + (s.r.packDelivery ?? 0)) * vol;
      }
      if (k !== prevCheck && receipts.length < 80) {
        receipts.push(d.tickets[k][0]);
        prevCheck = k;
      }
    });
    if (s.screen === 0 && s.p.store?.length) {
      const peers = (grouped.benchmarkStore = new Map<string, Row>());
      const byChannel = (grouped.benchmarkMatrix = new Map<string, Row>());
      this.each(this.selection(s, "store"), (i) => {
        if (!period[this.dateIndex[i]][0]) return;
        const location = val("store", i),
          key = location + "\t" + val("detail", i),
          z = calc(i);
        const store = peers.get(location) ?? empty(location),
          cell = byChannel.get(key) ?? empty(key);
        peers.set(location, store);
        byChannel.set(key, cell);
        this.add(store, i, z);
        this.add(cell, i, z);
      });
    }
    if (s.screen === 1 && s.p.store?.length) {
      const peerState = {
        ...s,
        p: { ...s.p, store: [], brand: [], owner: ["Власні"] },
      };
      this.each(this.selection(peerState), (i) => {
        if (!period[this.dateIndex[i]][0]) return;
        const key = val("group", i);
        const g = (grouped.peer ??= new Map());
        const x = g.get(key) ?? empty(key);
        g.set(key, x);
        this.add(x, i, calc(i));
        this.add(scope, i, calc(i));
      });
    }
    if (all.missing)
      issues.push(
        "У частини позицій відсутня ставка. Додайте ставки у витратах каналів, щоб отримати повний Net CM.",
      );
    const rows = Object.fromEntries(
      Object.entries(grouped).map(([k, m]) => [
        k,
        [...m.values()].sort((a, b) =>
          k === "trend" || k === "daily"
            ? a.key.localeCompare(b.key)
            : b.net - a.net,
        ),
      ]),
    );
    const result: Result = {
      catalogKey,
      all,
      prev: prevOk ? prior : null,
      rows,
      ms: performance.now() - start,
      span: this.span,
      source: d.source,
      verified: this.verified,
      hasControl: !!d.ref,
      refs: this.refs,
      units: {},
      names: {},
      skuInfo: {},
      skuVariance: [],
      scope,
      issues,
      receiptIds: receipts,
      comparison: a + " … " + b,
      rawLines: d.lines.length,
      scenario: {
        net: scenarioNet,
        cost: scenarioCost,
        fees: scenarioFees,
        cm: unknown ? null : scenarioNet - scenarioCost - scenarioFees,
      },
    };
    if (this.queryCache.size >= 12)
      this.queryCache.delete(this.queryCache.keys().next().value!);
    this.queryCache.set(cacheKey, result);
    return result;
  }
  receipt(id: string, r: Rates) {
    const needle = id.trim().toLowerCase();
    if (!needle) return null;
    const matches = this.data.tickets
      .map((t, i) => (t[0].toLowerCase().startsWith(needle) ? i : -1))
      .filter((i) => i >= 0);
    if (matches.length !== 1) return null;
    const k = matches[0];
    id = this.data.tickets[k][0];
    const t = this.data.tickets[k],
      calc = this.calculator(r),
      b = empty(id);
    const rows = [];
    for (let i = this.starts[k]; i < this.starts[k + 1]; i++) {
      const x = this.data.lines[i],
        p = this.data.meta.products[x[1]];
      this.add(b, i, calc(i));
      rows.push([
        p[0],
        p[1],
        p[4],
        x[2],
        x[3] / 100,
        x[4] / 100,
        x[5] / 100,
        x[6] / 1e6,
      ]);
    }
    return {
      charge: rates(this.data.meta.channels[t[3]], r),
      id,
      date: t[1],
      store: this.data.meta.stores[t[2]][0],
      detail: this.data.meta.channels[t[3]][1],
      total: b,
      rows,
    };
  }
}
