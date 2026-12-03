import { margin, type Row } from "./model";

export function locationComparison(rows: Row[], universe: Row[], mode: "gm" | "cm") {
  const base = (r: Row) => mode === "gm" ? r.net : r.knownNet;
  const gain = (r: Row) => mode === "gm" ? margin(r) : r.knownGP;
  const valid = universe.filter(r => base(r) > 0);
  const net = valid.reduce((sum, r) => sum + base(r), 0);
  const allNet = universe.reduce((sum, r) => sum + r.net, 0);
  const profit = valid.reduce((sum, r) => sum + gain(r), 0);
  return rows.map(r => {
    const included = base(r) > 0;
    const rate = included ? 100 * gain(r) / base(r) : null;
    const otherNet = net - (included ? base(r) : 0);
    const peer = valid.length > Number(included) && otherNet > 0
      ? 100 * (profit - (included ? gain(r) : 0)) / otherNet : null;
    const peerCoverage = mode === "cm" && allNet > r.net ? 100 * otherNet / (allNet - r.net) : null;
    return {r, rate, peer, peerCoverage, gap: rate === null || peer === null ? null : rate - peer};
  }).sort((a, b) => (a.gap ?? Infinity) - (b.gap ?? Infinity) || b.r.net - a.r.net);
}
