import { loadFile, saveFile, fingerprint } from "./etl/localFile";
import { Engine } from "./engine";
import { parseExport } from "./etl/parser";
import type { Dataset, Meta, Ticket, Line } from "./model";
let engine: Engine,
  base: Meta,
  version = 0;
async function manifest() {
  return (await (await fetch("/api/commercial/manifest.json")).json()) as Meta;
}
async function original(id: number): Promise<Dataset> {
  base = await manifest();
  const tickets: Ticket[] = [],
    lines: Line[] = [];
  async function readMonth(month: string) {
    const res = await fetch("/api/commercial/" + month + ".gz");
    if (!res.ok) throw Error("Не вдалося завантажити " + month);
    const b = new Uint8Array(await res.arrayBuffer()),
      blob = new Blob([b]);
    const raw =
      b[0] === 31
        ? await new Response(
            blob.stream().pipeThrough(new DecompressionStream("gzip")),
          ).text()
        : await blob.text();
    return JSON.parse(raw) as [[string, number, number, number][], Line[]];
  }
  for (let at = 0; at < base.months.length; at += 3) {
    if (id !== version) throw Error("Замінено новішим імпортом");
    const months = base.months.slice(at, at + 3);
    postMessage({ type: "progress", message: "Syrve · " + months.join(" / ") });
    const batch = await Promise.all(months.map(readMonth));
    for (const [j, [t, l]] of batch.entries()) {
      const month = months[j],
        offset = tickets.length;
      for (const x of t)
        tickets.push([
          x[0],
          month + "-" + String(x[1]).padStart(2, "0"),
          x[2],
          x[3],
        ]);
      for (const x of l) {
        x[0] += offset;
        lines.push(x);
      }
    }
  }
  return {
    meta: base,
    tickets,
    lines,
    source: "Syrve · річний зріз",
    ref: { net: 181635086.3, cost: 71370814.23, checks: 236351, lines: 605888 },
  };
}
self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === "load" || m.type === "import") {
      const id = ++version;
      let data: Dataset,
        key = "",
        persistent = true;
      if (m.type === "load" && m.fileKey) {
        const local = await loadFile(m.fileKey).catch(() => undefined);
        if (!local)
          throw Error(
            "Цей зріз використовує локальний файл Syrve. Імпортуйте той самий файл, щоб відновити вибір.",
          );
        base = await manifest().catch(() => ({
          stores: [],
          channels: [],
          products: [],
          months: [],
        }));
        data = parseExport(local.buffer, local.name, base);
        key = m.fileKey;
      } else if (m.type === "import") {
        if (!base)
          base = await manifest().catch(() => ({
            stores: [],
            channels: [],
            products: [],
            months: [],
          }));
        data = parseExport(m.buffer, m.name, base);
        key = await fingerprint(m.buffer);
        try {
          await saveFile(key, { name: m.name, buffer: m.buffer });
        } catch {
          persistent = false;
        }
      } else data = await original(id);
      if (id !== version) return;
      postMessage({ type: "progress", message: "Побудова індексу чеків…" });
      const next = new Engine(data);
      engine = next;
      postMessage({
        type: "ready",
        fileKey: key,
        persistent,
        span: next.span,
        info: next.skuInfo,
        source: data.source,
        imported: m.type === "import",
        values: next.values,
      });
    }
    if (m.type === "facet" || m.type === "resolve") engine.useStructure(m.state.structure, m.assignments || []);
    if (m.type === "query")
      postMessage({ type: "result", seq: m.seq, result: engine.run(m.state, m.assignments) });
    if (m.type === "facet")
      postMessage({
        type: "facet",
        seq: m.seq,
        dim: m.dim,
        rows: engine.facet(m.state, m.dim),
      });
    if (m.type === "receipt")
      postMessage({ type: "receipt", receipt: engine.receipt(m.id, m.rates) });
    if (m.type === "resolve") {
      const flags = Object.keys(m.state.p).filter((k) => k !== m.dim);
      let p = { ...m.state.p, [m.dim]: [m.value] };
      const possible = (p2: typeof p) => {
        const state = { ...m.state, p: p2 };
        const bits = engine.selection(state);
        const range = engine.dates.map((d) => d >= state.from && d <= state.to);
        for (let w = 0; w < bits.length; w++) {
          let v = bits[w];
          while (v) {
            const i = (w << 5) + 31 - Math.clz32(v & -v);
            if (i < engine.dateIndex.length && range[engine.dateIndex[i]])
              return true;
            v &= v - 1;
          }
        }
        return false;
      };
      if (!possible(p)) {
        p = { [m.dim]: [m.value] };
        for (const k of flags) {
          const trial = { ...p, [k]: m.state.p[k] };
          if (possible(trial)) p = trial;
        }
      }
      postMessage({ type: "resolved", p, seq: m.seq });
    }
  } catch (e) {
    postMessage({
      type: "error",
      message: (e as Error).message,
      retained: !!engine,
    });
  }
};
