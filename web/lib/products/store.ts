import { DatabaseSync } from "node:sqlite";
import { recordProductSale } from "./syrve-sale.ts";

type DemoSale = [receipt: string, event: string, sku: string, catalog: string, quantity: number,
  grossUAH: number, netUAH: number, discountUAH: number, costUAH: number | null, rule: string];
const demoSales: DemoSale[] = [
  ["demo-01", "1", "DEMO-BOX-2", "main", 1, 790.0, 790.0, 0.0, 345.0, "none"],
  ["demo-01", "2", "DEMO-BRG-D", "main", 2, 478.0, 478.0, 0.0, 211.0, "none"],
  ["demo-01", "3", "DEMO-BRG-D", "main", 1, 239.0, 239.0, 0.0, 105.5, "none"],
  ["demo-02", "1", "DEMO-BRG-D", "main", 1, 259.0, 239.0, 20.0, 108.0, "club"],
  ["demo-03", "1", "DEMO-BOX-4", "online", 1, 1290.0, 1290.0, 0.0, 670.0, "none"],
  ["demo-04", "1", "DEMO-BOX-2", "online", 2, 1580.0, 1580.0, 0.0, 702.0, "none"],
  ["demo-05", "1", "DEMO-BRG-1", "online", 3, 747.0, 747.0, 0.0, null, "none"],
  ["demo-06", "1", "DEMO-BRG-2", "main", 2, 658.0, 658.0, 0.0, 301.0, "none"],
  ["demo-07", "1", "DEMO-BOX-4", "online", 2, 2580.0, 2580.0, 0.0, 1350.0, "none"],
  ["demo-08", "1", "DEMO-BOX-2", "main", 1, 790.0, 790.0, 0.0, 340.0, "none"],
  ["demo-09", "1", "DEMO-BRG-1", "main", 4, 996.0, 996.0, 0.0, 415.0, "none"],
  ["demo-10", "1", "DEMO-READY", "online", 2, 360.0, 330.0, 30.0, 160.0, "promo"],
  ["demo-11", "1", "DEMO-GRILL", "main", 1, 360.0, 360.0, 0.0, 160.0, "none"],
];

// Private to /products. A fresh, synthetic, transactionally seeded database is made for
// each report. The preview deliberately has no database URL or external write path.
export function openDemoProductStore() {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      BEGIN;
      CREATE TABLE item (
        sku TEXT PRIMARY KEY, dish_id TEXT NOT NULL, size_id TEXT NOT NULL,
        name TEXT NOT NULL, group_id TEXT NOT NULL, UNIQUE(dish_id, size_id)
      ) STRICT;
      CREATE TABLE channel_map (raw_order_type TEXT PRIMARY KEY, channel TEXT NOT NULL) STRICT;
      CREATE TABLE catalog (id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
      CREATE TABLE offer (
        catalog TEXT NOT NULL REFERENCES catalog, sku TEXT NOT NULL REFERENCES item,
        valid_from TEXT NOT NULL, unit_price INTEGER NOT NULL,
        PRIMARY KEY(catalog, sku, valid_from)
      ) STRICT;
      CREATE TABLE discount_rule (
        id TEXT PRIMARY KEY, label TEXT NOT NULL, conditions TEXT
      ) STRICT;
      CREATE TABLE receipt (
        id TEXT PRIMARY KEY, day TEXT NOT NULL, location TEXT NOT NULL, raw_order_type TEXT NOT NULL,
        loyalty TEXT NOT NULL CHECK(loyalty IN ('member','guest','unknown')),
        city TEXT, zone TEXT, delivery_address TEXT
      ) STRICT;
      CREATE TABLE sale (
        receipt TEXT NOT NULL REFERENCES receipt, line_id TEXT NOT NULL,
        sku TEXT NOT NULL REFERENCES item, catalog TEXT NOT NULL REFERENCES catalog,
        quantity REAL NOT NULL CHECK(quantity > 0), gross INTEGER, net INTEGER NOT NULL,
        discount INTEGER, cost INTEGER, rule TEXT REFERENCES discount_rule,
        PRIMARY KEY(receipt,line_id)
      ) STRICT;

      INSERT INTO item VALUES
        ('DEMO-BOX-2','box','small','Бокс «Гриль» (2 порції)','boxes'),
        ('DEMO-BOX-4','box','large','Бокс «Гриль» (4 порції)','boxes'),
        ('DEMO-BRG-1','classic','std','Бургер «Класичний»','burgers'),
        ('DEMO-BRG-2','classic','double','Бургер «Класичний»','burgers'),
        ('DEMO-BRG-D','d-classic','std','Д Бургер «Класичний»','burgers'),
        ('DEMO-READY','ready','std','Готова страва · демо','ready'),
        ('DEMO-GRILL','grill','std','Шашлик · демо','grill');
      INSERT INTO channel_map VALUES ('Обычный заказ','hall'),('Доставка курьером','delivery'),
        ('Наша доставка курьерами Глово','delivery'),('Collection','pickup'),('Glovo','glovo');
      INSERT INTO catalog VALUES ('main','Основне меню'),('online','Онлайн-меню');
      INSERT INTO offer VALUES
        ('main','DEMO-BRG-D','2026-11-01',23900),('main','DEMO-BRG-D','2026-11-17',25900),
        ('main','DEMO-BOX-2','2026-11-01',79000),('online','DEMO-BOX-2','2026-11-01',79000),
        ('online','DEMO-BOX-4','2026-11-01',129000),('main','DEMO-BRG-2','2026-11-01',32900),
        ('online','DEMO-BRG-1','2026-11-01',24900),('main','DEMO-BRG-1','2026-11-01',24900),
        ('online','DEMO-READY','2026-11-01',18000),('main','DEMO-GRILL','2026-11-01',36000);
      INSERT INTO discount_rule VALUES ('none','Без знижки',NULL),
        ('club','Клубна пропозиція','Демоумова: для учасника клубу, 20 грн на відповідний бургер'),
        ('promo','Промо Syrve · демо',NULL);
      INSERT INTO receipt VALUES
        ('demo-01','2026-11-16','north','Обычный заказ','unknown',NULL,NULL,NULL),
        ('demo-02','2026-11-17','north','Наша доставка курьерами Глово','member','Демо-місто','north','Демо-адреса А'),
        ('demo-03','2026-11-17','south','Доставка курьером','guest','Демо-місто','south','Демо-адреса Б'),
        ('demo-04','2026-11-18','north','Обычный заказ','member',NULL,NULL,NULL),
        ('demo-05','2026-11-18','south','Доставка курьером','unknown','Демо-місто',NULL,NULL),
        ('demo-06','2026-11-19','south','Обычный заказ','guest',NULL,NULL,NULL),
        ('demo-07','2026-11-19','north','Доставка курьером','member','Демо-місто','north','Демо-адреса А'),
        ('demo-08','2026-11-20','south','Обычный заказ','guest',NULL,NULL,NULL),
        ('demo-09','2026-11-20','north','Доставка курьером','unknown','Демо-місто',NULL,NULL),
        ('demo-10','2026-11-20','north','Glovo','unknown',NULL,NULL,NULL),
        ('demo-11','2026-11-20','north','Collection','member',NULL,NULL,NULL);

    `);
    for (const [receipt, event, sku, catalog, quantity, gross, net, discount, cost, rule] of demoSales) {
      recordProductSale(db, {"UniqOrderId.Id": receipt, "ItemSaleEvent.Id": event, DishAmountInt: quantity,
        DishSumInt: gross, DishDiscountSumInt: net, DiscountSum: discount, "ProductCostBase.ProductCost": cost},
        {sku, catalog, rule});
    }
    db.exec("COMMIT");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
