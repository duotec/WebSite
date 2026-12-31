import test from 'node:test';
import assert from 'node:assert/strict';
import { effective, percentOf, priceFor } from '../prices.mjs';
import { start, KEY } from './helpers.mjs';

const M = S => ({ token: S.manager }), row = (st, sku) => st.products.find(p => p.sku === sku);
const catalog = async (S, token) => Object.fromEntries((await S.ok('GET', '/catalog', undefined, { token })).items.map(i => [i.sku, i.price]));
const rule = (category, tier, percent, round_to = 100) => ({ category, tier, percent, round_to });

test('расчёт цены: своя, формула, спеццена, скидка', () => {
  const p = { sku: 'X', category: 'dta', price_base: 123456, price_installer: null, price_integrator: 100, price_dealer: null, price_partner: null }, rules = [rule('dta', 'installer', -5, 1000), rule('dta', 'integrator', -50), rule('dta', 'partner', -30, 10000), rule('dtm:S', 'dealer', -25)];
  assert.deepEqual(effective(p, rules), { base: 123456, installer: 117000, integrator: 100, dealer: null, partner: 90000 });
  assert.deepEqual(effective({ ...p, price_base: null }, rules), { base: null, installer: null, integrator: 100, dealer: null, partner: null }, 'без РРЦ формула не считается');
  const c = { tier: 'partner', discount: 0 }, none = new Map(); assert.equal(priceFor(c, p, rules, none), 90000); assert.equal(priceFor({ ...c, discount: 12.5 }, p, rules, none), 108024); assert.equal(priceFor({ ...c, discount: 12.5 }, p, rules, new Map([['X', 7]])), 7); assert.equal(priceFor({ ...c, tier: 'dealer' }, p, rules, new Map([['X', 7]])), null);
  assert.equal(percentOf(100, -99, 10000), 1, 'не ниже копейки'); assert.equal(percentOf(100000, 10, 5000), 110000); assert.equal(percentOf(100000, 7.7, 5000), 110000);
});

test('формулы: клиент видит цену по формуле, своя цена товара важнее', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test', { tier: 'installer' }), put = rules => S.call('PUT', '/admin/rules', { rules }, M(S));
  assert.equal((await catalog(S, a.token))['DTM-MB'], null);
  assert.equal((await put([rule('dtm:M', 'installer', -10, 1000), rule('dta', 'dealer', -25), rule('dtm:M', 'dealer', -40)])).status, 200);
  assert.equal((await catalog(S, a.token))['DTM-MB'], 90000); assert.equal((await catalog(S, a.token))['DTA-BCS'], null);
  const st = await S.state(); assert.equal(row(st, 'DTM-MB').price_installer, null); assert.deepEqual(row(st, 'DTM-MB').effective, { base: 100000, installer: 90000, integrator: 85000, dealer: 75000, partner: null }); assert.equal(row(st, 'DTM-MB').category, 'dtm:M'); assert.equal(row(st, 'DTM-MB').series, 'M'); assert.equal(row(st, 'DTM-MB').status, 'active');
  assert.deepEqual(st.rules, [rule('dta', 'dealer', -25), rule('dtm:M', 'dealer', -40), rule('dtm:M', 'installer', -10, 1000)]); assert.equal(typeof st.publish.dirty, 'boolean');
  // заказ принимается по цене из формулы, после смены формулы нужна новая
  assert.equal((await S.order(a.token, [{ sku: 'DTM-MB', qty: 1, price: 90000 }])).status, 200); await put([rule('dtm:M', 'installer', -20)]); assert.equal((await S.order(a.token, [{ sku: 'DTM-MB', qty: 1, price: 90000 }])).data.need, 'prices');
  for (const bad of [[rule('dtm:Z', 'dealer', -5)], [rule('dta', 'base', -5)], [rule('dta', 'dealer', -100)], [rule('dta', 'dealer', 501)], [rule('dta', 'dealer', '-5')], [rule('dta', 'dealer', -5, 7)], [rule('dta', 'dealer', -5), rule('dta', 'dealer', -6)], [null], null]) assert.equal((await put(bad)).status, 422, JSON.stringify(bad));
  assert.equal((await S.state()).rules.length, 1, 'после ошибки прежние формулы на месте'); await put([]); assert.equal((await catalog(S, a.token))['DTM-MB'], null);
});

test('цены на процент: предпросмотр и применение', async t => {
  const S = await start(t); await S.prices(); const b = { categories: ['dtm:M', 'dta'], tiers: ['base', 'installer', 'dealer'], percent: 10, round_to: 1000 }, go = x => S.call('POST', '/admin/prices/bulk', { ...b, ...x }, M(S));
  const dry = (await go({ dry: true })).data.changes; assert.deepEqual(dry, [{ sku: 'DTM-MB', name: 'DTM MB', tier: 'base', from: 100000, to: 110000 }, { sku: 'DTM-MB', name: 'DTM MB', tier: 'dealer', from: 75000, to: 83000 }, { sku: 'DTA-BCS', name: 'DTA BCS', tier: 'base', from: 33333, to: 37000 }, { sku: 'DTA-BCS', name: 'DTA BCS', tier: 'dealer', from: 20000, to: 22000 }]);
  assert.equal(row(await S.state(), 'DTM-MB').price_base, 100000); assert.deepEqual((await go()).data.changes, dry); const p = row(await S.state(), 'DTM-MB'); assert.deepEqual([p.price_base, p.price_installer, p.price_integrator, p.price_dealer], [110000, null, 85000, 83000]);
  for (const bad of [{ categories: [] }, { categories: ['нет'] }, { tiers: [] }, { tiers: ['vip'] }, { percent: null }, { percent: 1000 }, { round_to: 1 }]) assert.equal((await go(bad)).status, 422, JSON.stringify(bad));
});

test('загрузка прайса: предпросмотр, новые колонки, обмен ID 1С', async t => {
  const S = await start(t); await S.prices(); const load = b => S.call('POST', '/admin/prices', b, M(S)), ids = async () => { const st = await S.state(); return [row(st, 'DTM-MB').external_1c_id, row(st, 'DTM-MC').external_1c_id]; };
  const rows = [{ sku: 'DTM-MB', price_base: 90000, price_installer: 80000, price_partner: 60000, price_dealer: null }, { sku: 'НЕТ' }], r = (await load({ rows, dry: true })).data;
  assert.deepEqual(r, { updated: 1, unknown: ['НЕТ'], changes: [['base', 100000, 90000], ['installer', null, 80000], ['dealer', 75000, null], ['partner', null, 60000]].map(([tier, from, to]) => ({ sku: 'DTM-MB', name: 'DTM MB', tier, from, to })) });
  assert.equal(row(await S.state(), 'DTM-MB').price_base, 100000); await load({ rows }); assert.equal(row(await S.state(), 'DTM-MB').price_partner, 60000); assert.deepEqual((await load({ rows })).data.changes, []);
  const set = (b, c) => load({ rows: [{ sku: 'DTM-MB', external_1c_id: b }, { sku: 'DTM-MC', external_1c_id: c }] }); await set('A', 'B'); await set('B', 'A'); assert.deepEqual(await ids(), ['B', 'A']);
  assert.equal((await set('C', 'C')).status, 409); assert.equal((await load({ rows: [{ sku: 'DTM-MB', external_1c_id: 'A' }] })).status, 409); assert.deepEqual(await ids(), ['B', 'A']);
  await S.ok('PUT', '/integration/products', { items: [{ external_1c_id: 'B', installer: 10.5, partner: 9 }, { sku: 'DTM-MB', external_1c_id: 'A' }, { sku: 'DTM-MC', external_1c_id: 'B' }] }, { key: KEY });
  const p = row(await S.state(), 'DTM-MB'); assert.deepEqual([p.price_installer, p.price_partner, p.external_1c_id], [1050, 900, 'A']);
});

test('модули сервера подключаются через on: файл с русским именем и двоичное тело', async t => {
  const S = await start(t, { SITE_SRC: new URL('../..', import.meta.url).pathname }), f = await S.call('GET', '/admin/cards.xlsx', undefined, M(S)); assert.equal(f.status, 200); assert.match(f.headers.get('content-type'), /spreadsheetml/); assert.match(f.headers.get('content-disposition'), /^attachment; filename\*=UTF-8''\S+\.xlsx$/);
});
