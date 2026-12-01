import type { DatabaseSync } from "node:sqlite";

// The caller maps source product/portion, catalog and rule independently.
// The event identifier is a candidate grain until reconciled against Syrve receipts.
export type SyrveProductSale = {
  "UniqOrderId.Id": string; "ItemSaleEvent.Id": string; DishAmountInt: number;
  DishSumInt: number | null; DishDiscountSumInt: number;
  DiscountSum: number | null; "ProductCostBase.ProductCost": number | null;
};
type SaleMapping = {sku: string; catalog: string; rule: string | null};

function kopecks(value: number | null) {
  if (value === null) return null;
  const rounded = Math.round(value * 100);
  if (!Number.isSafeInteger(rounded) || Math.abs(value * 100 - rounded) > 0.00001) {
    throw new Error("Expected a monetary amount in UAH with at most two decimal places");
  }
  return rounded;
}

export function recordProductSale(db: DatabaseSync, row: SyrveProductSale, mapping: SaleMapping) {
  const receipt = row["UniqOrderId.Id"];
  const event = row["ItemSaleEvent.Id"];
  if (!receipt?.trim() || !event?.trim() || !Number.isFinite(row.DishAmountInt) || row.DishAmountInt <= 0 ||
      row.DishDiscountSumInt == null) throw new Error("Incomplete sale identity, quantity or net revenue");
  const fact = {
    sku: mapping.sku, catalog: mapping.catalog, quantity: row.DishAmountInt,
    gross: kopecks(row.DishSumInt), net: kopecks(row.DishDiscountSumInt), discount: kopecks(row.DiscountSum),
    cost: kopecks(row["ProductCostBase.ProductCost"]), rule: mapping.rule
  };
  const result = db.prepare(`INSERT INTO sale(receipt,line_id,sku,catalog,quantity,gross,net,discount,cost,rule)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(receipt,line_id) DO NOTHING`).run(receipt, event, ...Object.values(fact));
  if (result.changes) return;
  const saved = db.prepare("SELECT * FROM sale WHERE receipt=? AND line_id=?").get(receipt, event);
  if (!saved || Object.entries(fact).some(([key, value]) => saved[key] !== value)) {
    throw new Error("Conflicting versions of one sale event in this snapshot");
  }
}
