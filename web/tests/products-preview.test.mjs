import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {moduleLoader, React, renderToStaticMarkup} from './support/bi-preview-harness.mjs';

const require = createRequire(import.meta.url);
const {NextRequest} = require('next/server');
let salesStatusReads = 0;
const load = moduleLoader({
  'node:sqlite': require('node:sqlite'),
  'next/link': require('next/link'),
  'next/navigation': require('next/navigation'),
  '@/lib/data/source': {
    loadSalesDataStatus: async () => {
      salesStatusReads++;
      return {source: 'unknown', status: 'unavailable', cutoffDate: null};
    }
  }
});
const {productDemoPeriod, readProductReport} = load('lib/data/products-preview.ts');
const {default: ProductsPage} = load('app/products/page.tsx');
const {DashboardSidebar} = load('components/DashboardSidebar.tsx');
const all = {...productDemoPeriod, location: '', channel: '', catalog: '', group: ''};
const renderPage = async (query = {}) => renderToStaticMarkup(await ProductsPage({searchParams: Promise.resolve(query)}));

function setEnvironment(t, values) {
  for (const [name, value] of Object.entries(values)) {
    const original = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
    t.after(() => {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    });
  }
}

test('dates, location, actual channel, catalog and group intersect with inclusive dates', () => {
  const report = readProductReport({
    from: '2026-11-18', to: '2026-11-19', location: 'north', channel: 'delivery', catalog: 'online', group: 'boxes'
  });
  assert.deepEqual({products: report.products.map(row => ({...row})), trend: report.trend, uniqueReceipts: report.uniqueReceipts}, {
    products: [{sku: 'DEMO-BOX-4', name: 'Бокс «Гриль» (4 порції)', quantity: 2, revenueKopiykas: 258000, uniqueReceipts: 1, gross: 258000, discount: 0, cost: 135000}],
    trend: [['2026-11-19', {boxes: 258000}]],
    uniqueReceipts: 1
  });
});

test('catalog and channel are independent and the Д prefix preserves the source name', () => {
  const reports = ['hall', 'delivery'].map(channel => readProductReport({
    ...all, location: 'north', channel, catalog: 'main', group: 'burgers'
  }));
  for (const report of reports) {
    assert.equal(report.products.find(p => p.sku === 'DEMO-BRG-D').name, 'Д Бургер «Класичний»');
  }
  assert.deepEqual(reports.map(report => report.products.find(p => p.sku === 'DEMO-BRG-D').quantity), [3, 1]);
  assert.deepEqual(readProductReport({
    ...all, location: 'north', channel: 'hall', catalog: 'online', group: 'boxes'
  }).trend, [['2026-11-18', {boxes: 158000}]]);
});

test('line identity deduplicates sales, SKU preserves portions and receipt counts are distinct at each grain', () => {
  const report = readProductReport({...all, to: '2026-11-16'});
  assert.deepEqual(report.products.map(p => [p.sku, p.quantity, p.revenueKopiykas, p.uniqueReceipts]), [
    ['DEMO-BOX-2', 1, 79000, 1],
    ['DEMO-BRG-D', 3, 71700, 1]
  ]);
  assert.deepEqual(report.trend, [['2026-11-16', {boxes: 79000, burgers: 71700}]]);
  assert.equal(report.uniqueReceipts, 1);

  const full = readProductReport(all);
  assert.equal(full.uniqueReceipts, 11);
  assert.deepEqual(full.products.filter(p => p.name === 'Бургер «Класичний»').map(p => p.sku), ['DEMO-BRG-1', 'DEMO-BRG-2']);
  assert.deepEqual(full.products.find(p => p.sku === 'DEMO-BRG-D').uniqueReceipts, 2);
});

test('route renders the selected synthetic slice and distinguishes empty results from invalid dates', async t => {
  setEnvironment(t, {NODE_ENV: 'production', VERCEL_ENV: 'preview'});
  const initialStatusReads = salesStatusReads;
  const filter = {from: '2026-11-18', to: '2026-11-19', location: 'north', channel: 'delivery', catalog: 'online', group: 'boxes'};
  const html = await renderPage(filter);
  assert.match(html, /Синтетичні дані/);
  assert.match(html, /Динаміка виручки за групами/);
  assert.match(html, /<time dateTime="2026-11-19">/i);
  assert.match(html, /<option value="delivery" selected=""/);
  assert.match(html, /<option value="online" selected=""/);
  assert.match(html, /<th scope="row">DEMO-BOX-4<\/th><td>Бокс «Гриль» \(4 порції\)<\/td><td>2<\/td><td>2[^0-9]580/);
  assert.match(html, /Унікальні чеки за вибраним зрізом — <strong>1<\/strong>/);
  assert.doesNotMatch(html, /DEMO-BOX-2|DEMO-BRG/);
  const empty = await renderPage({...filter, group: 'burgers'});
  assert.match(empty, /role="status">За вибраними фільтрами синтетичних продажів немає/);
  assert.doesNotMatch(empty, /<table|product-trend/);
  const invalid = await renderPage({from: '2026-11-21', to: '2026-11-20'});
  assert.match(invalid, /role="status">Виберіть коректний діапазон дат/);
  assert.doesNotMatch(invalid, /<table|product-trend/);
  assert.equal(salesStatusReads, initialStatusReads);
});

for (const [nodeEnv, vercelEnv, enabled] of [
  ['development', undefined, true],
  ['production', 'preview', true],
  ['production', 'production', false],
  ['production', undefined, false],
  ['test', 'development', false],
  [undefined, undefined, false]
]) {
  test(`route and sidebar availability with NODE_ENV=${nodeEnv}, VERCEL_ENV=${vercelEnv}`, async t => {
    setEnvironment(t, {NODE_ENV: nodeEnv, VERCEL_ENV: vercelEnv});
    const nav = renderToStaticMarkup(React.createElement(DashboardSidebar, {
      activeHref: '/', lfl: true, statusTitle: 'Status'
    }));
    assert.equal(nav.includes('href="/products"'), enabled);
    assert.doesNotMatch(nav, /href="\/products\?lfl/);
    if (enabled) {
      assert.match(await renderPage(), /<a (?=[^>]*href="\/products")(?=[^>]*aria-current="page")/);
    } else {
      await assert.rejects(() => renderPage(), {digest: 'NEXT_HTTP_ERROR_FALLBACK;404'});
    }
  });
}

test('middleware preserves login and returns 404 to authenticated users outside Preview and development', async t => {
  const password = 'SYNTHETIC-products-auth-test-only';
  setEnvironment(t, {NODE_ENV: 'production', VERCEL_ENV: 'preview', BI_ACCESS_PASSWORD: password});
  const {config, middleware} = load('middleware.ts');
  const {AUTH_COOKIE_NAME, createAccessToken} = load('lib/auth.ts');
  const path = '/products?channel=delivery&catalog=main';
  const url = `https://preview.invalid${path}`;
  assert.ok(config.matcher.some(pattern => new RegExp(`^${pattern}$`).test('/products')));
  const anonymous = await middleware(new NextRequest(url));
  assert.equal(anonymous.status, 307);
  const login = new URL(anonymous.headers.get('location'));
  assert.equal(login.pathname, '/login');
  assert.equal(login.searchParams.get('next'), path);

  const token = await createAccessToken(password);
  const requestWithSession = () => new NextRequest(url, {headers: {cookie: `${AUTH_COOKIE_NAME}=${token}`}});
  const authenticated = await middleware(requestWithSession());
  assert.equal(authenticated.headers.get('x-middleware-next'), '1');

  process.env.VERCEL_ENV = 'production';
  assert.equal((await middleware(requestWithSession())).status, 404);
  assert.equal((await middleware(new NextRequest(url))).headers.get('location'), anonymous.headers.get('location'));
});

test('prices at sale date, weighted unit value, and unknown costs and loyalty remain distinct', () => {
  const report = readProductReport(all);
  const rows = report.details.filter(row => row.sku === 'DEMO-BRG-D');
  assert.deepEqual(rows.map(row => row.list_price), [23900, 23900, 25900]);
  const burger = report.products.find(p => p.sku === 'DEMO-BRG-D');
  assert.equal(burger.gross - burger.revenueKopiykas, burger.discount);
  assert.equal(burger.revenueKopiykas / burger.quantity, 23900);
  assert.equal(report.products.find(p => p.sku === 'DEMO-BRG-1').cost, null);
  const club = readProductReport({...all, loyalty: 'member', rule: 'club', zone: 'north'});
  assert.equal(club.details.length, 1);
  assert.match(club.details[0].conditions, /20 грн/);
  assert.equal(club.details[0].delivery_address, 'Демо-адреса А');
  const glovo = readProductReport({...all, channel:'glovo', loyalty:'unknown', rule:'promo'});
  assert.equal(glovo.details.length, 1);
  assert.equal(glovo.details[0].conditions, null);
  assert.equal(glovo.details[0].delivery_address, null);
  assert.equal(readProductReport({...all, channel:'pickup'}).uniqueReceipts, 1);
  assert.equal(readProductReport({...all, channel:"' OR 1=1 --"}).uniqueReceipts, 0);
});

test('product store deduplicates exact source events and rejects conflicts without replacing the first row', () => {
  const db = load('lib/products/store.ts').openDemoProductStore();
  const {recordProductSale} = load('lib/products/syrve-sale.ts');
  const mapping = {sku:'DEMO-BRG-D',catalog:'main',rule:'none'};
  const row = {'UniqOrderId.Id':'demo-01', 'ItemSaleEvent.Id':'2', DishAmountInt:2, DishSumInt:478,
    DishDiscountSumInt:478, DiscountSum:0, 'ProductCostBase.ProductCost':211};
  try {
    const count = () => db.prepare('SELECT COUNT(*) n FROM sale').get().n;
    const before = count();
    recordProductSale(db, row, mapping);
    assert.equal(count(), before);
    assert.throws(() => recordProductSale(db, {...row, DishAmountInt:3}, mapping), /Conflicting/);
    assert.throws(() => recordProductSale(db, {...row, DishDiscountSumInt:478.002}, mapping), /decimal/);
    assert.throws(() => recordProductSale(db, {...row, 'ItemSaleEvent.Id':''}, mapping), /identity/);
    assert.equal(count(), before);
  } finally { db.close(); }
});

test('each product database is private to its reader and contains only its mapped receipts', () => {
  const {openDemoProductStore} = load('lib/products/store.ts');
  const first = openDemoProductStore();
  const second = openDemoProductStore();
  try {
    assert.equal(first.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(first.prepare('PRAGMA foreign_key_check').all(), []);
    first.exec("DELETE FROM sale WHERE receipt='demo-01'");
    assert.equal(first.prepare("SELECT count(*) n FROM sale WHERE receipt='demo-01'").get().n, 0);
    assert.equal(second.prepare("SELECT count(*) n FROM sale WHERE receipt='demo-01'").get().n, 3);
    assert.deepEqual(second.prepare('PRAGMA database_list').all().map(database => database.name), ['main']);
  } finally {
    first.close();
    second.close();
  }
});
