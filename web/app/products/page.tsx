import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardSidebar } from "@/components/DashboardSidebar";
import { productDemoPeriod, productDimensions, readProductReport } from "@/lib/data/products-preview";
import { snapshotDate } from "@/lib/digital-quality";
import { productsAvailable } from "@/lib/products-availability";
import styles from "./products.module.css";

export const dynamic = "force-dynamic";

const dimensionLabels = {
  location: "Заклад",
  channel: "Фактичний канал",
  catalog: "Каталог",
  group: "Група",
  loyalty: "Лояльність клієнта",
  rule: "Знижка",
  zone: "Зона доставки"
} as const;
const dimensions = Object.keys(dimensionLabels) as Array<keyof typeof dimensionLabels>;
const groups = Object.keys(productDimensions.group) as Array<keyof typeof productDimensions.group>;
const money = new Intl.NumberFormat("uk-UA", { style: "currency", currency: "UAH", minimumFractionDigits: 0 });

const amount = (kopecks: number | null) => kopecks === null ? "Немає даних" : money.format(kopecks / 100);

export default async function ProductsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!productsAvailable()) notFound();

  const params = await searchParams;
  const input = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value : "";
  };
  const filters = {
    from: input("from") || productDemoPeriod.from,
    to: input("to") || productDemoPeriod.to,
    location: input("location"),
    channel: input("channel"),
    catalog: input("catalog"),
    group: input("group"),
    loyalty: input("loyalty"),
    rule: input("rule"),
    zone: input("zone")
  };
  const report = snapshotDate(filters.from, filters.to) ? readProductReport(filters) : null;
  const chartMax = Math.max(1, ...(report?.trend.flatMap(([, day]) => Object.values(day)) ?? []));

  return (
    <main className="shell">
      <DashboardSidebar activeHref="/products" lfl={false} statusTitle="Товари" statusDetail="Синтетичні дані" />
      <section className={`workspace ${styles.report}`}>
        <header>
          <h1>Товари / Каталоги / Страви</h1>
          <p className={styles.source}><strong>Синтетичні дані.</strong> Демонстраційні продажі за 16–20 листопада 2026 року. Суми після знижок, у гривнях.</p>
        </header>

        <form className={`panel ${styles.controls}`} method="get" action="/products" aria-label="Фільтри товарів">
          {(["from", "to"] as const).map(key => (
            <label key={key}>{key === "from" ? "Дата від" : "Дата до"}
              <input type="date" name={key} defaultValue={filters[key]} required />
            </label>
          ))}
          {dimensions.map((key) => (
            <label key={key}>
              {dimensionLabels[key]}
              <select name={key} defaultValue={filters[key]}>
                <option value="">Усі</option>
                {Object.entries(productDimensions[key]).map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </label>
          ))}
          <div className={styles.actions}>
            <button type="submit" className="apply-filter">Застосувати</button>
            <Link href="/products" className="clear-filter" prefetch={false}>Скинути</Link>
          </div>
        </form>

        {!report ? (
          <p className="panel" role="status">Виберіть коректний діапазон дат. Початкова дата має передувати кінцевій або збігатися з нею.</p>
        ) : report.products.length === 0 ? (
          <p className="panel" role="status">За вибраними фільтрами синтетичних продажів немає.</p>
        ) : (
          <>
            <section className="panel" aria-labelledby="product-trend">
              <h2 id="product-trend">Динаміка виручки за групами</h2>
              <p>Щоденна виручка у гривнях за дні з продажами у вибраному зрізі.</p>
              <ul className={styles.chart}>
                {report.trend.map(([date, revenue]) => (
                  <li key={date} className={styles.day}>
                    <time dateTime={date}>{date.slice(8)}.{date.slice(5, 7)}</time>
                    <div className={styles.bars}>
                      {groups.map((group) => {
                        const value = revenue[group];
                        if (value === undefined) return null;
                        return (
                          <div key={group} className={styles.barRow}>
                            <span>{productDimensions.group[group]}</span>
                            <span className={styles.track} aria-hidden="true">
                              <span className={styles[group]} style={{ width: `${value / chartMax * 100}%` }} />
                            </span>
                            <strong>{money.format(value / 100)}</strong>
                          </div>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="panel" aria-labelledby="product-skus">
              <h2 id="product-skus">Продажі за артикулами</h2>
              <p>Унікальні чеки за вибраним зрізом — <strong>{report.uniqueReceipts}</strong>. Один чек може містити кілька артикулів.</p>
              <div className={styles.scrollRegion} tabIndex={0} role="region" aria-labelledby="product-skus">
                <table className={styles.table} aria-labelledby="product-skus">
                  <thead>
                    <tr>
                      <th scope="col">Артикул</th>
                      <th scope="col">Оригінальна назва</th>
                      <th scope="col">Кількість</th>
                      <th scope="col">Виручка після знижок</th>
                      <th scope="col">До знижок</th>
                      <th scope="col">Знижка</th>
                      <th scope="col">Середня ціна продажу</th>
                      <th scope="col">Собівартість</th>
                      <th scope="col">Унікальні чеки</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.products.map((product) => (
                      <tr key={product.sku}>
                        <th scope="row">{product.sku}</th>
                        <td>{product.name}</td>
                        <td>{product.quantity}</td>
                        <td>{money.format(product.revenueKopiykas / 100)}</td>
                        <td>{amount(product.gross)}</td>
                        <td>{amount(product.discount)}</td>
                        <td>{amount(product.revenueKopiykas / product.quantity)}</td>
                        <td>{amount(product.cost)}</td>
                        <td>{product.uniqueReceipts}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <details className="panel">
              <summary>Деталізація цін, знижок і доставок · {report.details.length} позицій</summary>
              <p>Ціна каталогу діє на дату продажу. Собівартість і ціна продажу наведені за одиницю. Адреси в цьому прикладі вигадані.</p>
              <div className={styles.scrollRegion} tabIndex={0} role="region" aria-label="Дані за позиціями чеків">
                <table className={styles.table}>
                  <thead><tr>{["Дата", "Чек / позиція", "Артикул", "Каталог", "Тип замовлення Syrve", "Ціна каталогу",
                    "Ціна продажу", "Собівартість одиниці", "Знижка", "Умова знижки", "Лояльність", "Місто", "Зона", "Адреса доставки"
                  ].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
                  <tbody>{report.details.map(row => (
                    <tr key={row.receipt + "/" + row.line_id}>
                      <td>{row.day}</td><td>{row.receipt} / {row.line_id}</td><td>{row.sku}</td>
                      <td>{row.catalog_name}</td><td>{row.raw_order_type}</td><td>{amount(row.list_price)}</td>
                      <td>{amount(row.net / row.quantity)}</td><td>{amount(row.cost === null ? null : row.cost / row.quantity)}</td>
                      <td>{row.rule_name ?? "Невідомо"}</td><td>{row.conditions ?? (row.rule_name === productDimensions.rule.none ? "—" : "Умову не підтверджено")}</td>
                      <td>{productDimensions.loyalty[row.loyalty]}</td><td>{row.city ?? "—"}</td>
                      <td>{productDimensions.zone[row.zone]}</td><td>{row.delivery_address ?? "—"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </section>
    </main>
  );
}
