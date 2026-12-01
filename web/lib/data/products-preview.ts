import { openDemoProductStore } from "@/lib/products/store";

export const productDimensions = {
  location: { north: "Демо-заклад Північ", south: "Демо-заклад Південь" },
  channel: { hall: "Заклад", delivery: "Доставка", pickup: "Самовивіз", glovo: "Glovo", unknown: "Невизначений" },
  catalog: { main: "Основне меню", online: "Онлайн-меню" },
  group: { boxes: "Бокси для компаній", burgers: "Бургери", ready: "Готова продукція", grill: "Шашлики" },
  loyalty: { member: "Учасник програми", guest: "Підтверджено без участі", unknown: "Невідомо" },
  rule: { none: "Без знижки", club: "Клубна пропозиція", promo: "Промо Syrve · демо", unknown: "Невідомо" },
  zone: { north: "Демо-зона Північ", south: "Демо-зона Південь", unknown: "Без даних про зону" }
} as const;
export const productDemoPeriod = { from: "2026-11-16", to: "2026-11-20" };
type Group = keyof typeof productDimensions.group;
type Filters = Partial<Record<keyof typeof productDimensions, string>> & typeof productDemoPeriod;
type Product = {sku: string; name: string; quantity: number; revenueKopiykas: number; uniqueReceipts: number;
  gross: number | null; discount: number | null; cost: number | null};
type Detail = {day: string; receipt: string; line_id: string; sku: string; raw_order_type: string;
  loyalty: keyof typeof productDimensions.loyalty; city: string | null; zone: keyof typeof productDimensions.zone;
  delivery_address: string | null; catalog_name: string; list_price: number | null;
  rule_name: string | null; conditions: string | null; net: number; quantity: number; cost: number | null};

export function readProductReport(filters: Filters) {
  const db = openDemoProductStore();
  try {
    const columns = {location: "r.location", channel: "coalesce(m.channel,'unknown')", catalog: "s.catalog",
      group: "i.group_id", loyalty: "r.loyalty", rule: "coalesce(s.rule,'unknown')", zone: "coalesce(r.zone,'unknown')"};
    const terms = ["r.day BETWEEN ? AND ?"];
    const bindings = [filters.from, filters.to];
    for (const key of Object.keys(columns) as (keyof typeof columns)[]) {
      if (filters[key]) {
        terms.push(columns[key] + " = ?");
        bindings.push(filters[key]!);
      }
    }
    const slice = ` FROM sale s JOIN receipt r ON r.id=s.receipt JOIN item i ON i.sku=s.sku
      LEFT JOIN channel_map m ON m.raw_order_type=r.raw_order_type
      JOIN catalog c ON c.id=s.catalog LEFT JOIN discount_rule d ON d.id=s.rule
      WHERE ${terms.join(" AND ")}`;
    const products = db.prepare(`SELECT s.sku,i.name,SUM(quantity) quantity,SUM(net) revenueKopiykas,
      COUNT(DISTINCT receipt) uniqueReceipts,
      CASE WHEN COUNT(gross)=COUNT(*) THEN SUM(gross) END gross,
      CASE WHEN COUNT(discount)=COUNT(*) THEN SUM(discount) END discount,
      CASE WHEN COUNT(cost)=COUNT(*) THEN SUM(cost) END cost
      ${slice} GROUP BY s.sku,i.name ORDER BY revenueKopiykas DESC,s.sku`).all(...bindings) as Product[];
    const days = db.prepare(`SELECT day,group_id,SUM(net) revenue ${slice} GROUP BY day,group_id ORDER BY day,group_id`)
      .all(...bindings) as {day: string; group_id: Group; revenue: number}[];
    const trend = new Map<string, Partial<Record<Group, number>>>();
    for (const row of days) {
      const values = trend.get(row.day) ?? {};
      values[row.group_id] = row.revenue;
      trend.set(row.day, values);
    }
    const details = db.prepare(`SELECT r.day,s.receipt,s.line_id,s.sku,r.raw_order_type,r.loyalty,r.city,
      coalesce(r.zone,'unknown') zone,r.delivery_address,c.name catalog_name,d.label rule_name,d.conditions,
      s.net,s.quantity,s.cost,(SELECT unit_price FROM offer
        WHERE sku=s.sku AND catalog=s.catalog AND valid_from<=r.day ORDER BY valid_from DESC LIMIT 1) list_price
      ${slice} ORDER BY r.day,s.receipt,s.line_id`).all(...bindings) as Detail[];
    return {products, trend: [...trend], details, uniqueReceipts: new Set(details.map(row => row.receipt)).size};
  } finally {
    db.close();
  }
}
