import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { deflateSync, inflateSync } from 'node:zlib';
import { invoice as I } from '../invoice.mjs';
import { createHash } from 'node:crypto';
import { start, fake, until, INN2, KEY, SECRET, SELLER } from './helpers.mjs';

const f = x => readFileSync(new URL(`../invoice-${x}.ttf`, import.meta.url));
const make = o => Buffer.from(I.makeInvoice({ seller: SELLER, buyer: { name: 'ООО «Ромашка»', inn: INN2, kpp: '772801001', legal_address: 'г. Казань' }, number: 'ДТ-26-0001', date: '2026-02-27', font: f('regular'), fontBold: f('bold'), deflate: deflateSync, order: { number: 'DT-00001', items: [{ sku: 'DTM-MB', name: 'DTM MB', qty: 2, price: 75000 }] }, ...o }));
// Текст страниц через таблицы ToUnicode, как его копирует программа просмотра
function textOf(pdf) {
  const s = pdf.toString('latin1'), obj = new Map([...s.matchAll(/(\d+) 0 obj\n([^]*?)\nendobj/g)].map(m => [m[1], m[2]]));
  const data = b => { const i = b.indexOf('stream\n') + 7, x = Buffer.from(b.slice(i, b.lastIndexOf('\nendstream')), 'latin1'); return (b.includes('FlateDecode') ? inflateSync(x) : x).toString('latin1'); };
  const maps = {}; for (const [, k, id] of [...obj.values()].find(b => b.includes('/Type /Page ')).matchAll(/\/([rb]) (\d+) 0 R/g)) maps[k] = new Map([...data(obj.get(/ToUnicode (\d+)/.exec(obj.get(id))[1])).matchAll(/<(\w{4})> <(\w+)>/g)].map(m => [m[1], Buffer.from(m[2], 'hex').swap16().toString('utf16le')]));
  return [...obj.values()].filter(b => b.includes('/Type /Page ')).map(b => [...data(obj.get(/Contents (\d+)/.exec(b)[1])).matchAll(/\/([rb]) [\d.]+ Tf .*?<(\w+)> Tj/g)].map(m => m[2].match(/.{4}/g).map(c => maps[m[1]].get(c)).join('')).join('\n'));
}

test('счёт: текст ищется и копируется, суммы, НДС, срок', () => {
  const [p, more] = textOf(make()); assert.equal(more, undefined);
  for (const x of ['Счёт на оплату № ДТ-26-0001 от 27 февраля 2026 г.', 'БИК', '044525225', '30101810400000000225', '40702810200000000001', 'Заказ DT-00001', '1 500,00', 'В том числе НДС 22 %:', '270,49', 'Одна тысяча пятьсот рублей 00 копеек', 'Оплатить до 04.03.2026 включительно.', 'Руководитель', 'Тестов Т. Т.']) assert.ok(p.includes(x), x);
  assert.ok(!p.includes('Главный бухгалтер'));
  const no = textOf(make({ seller: { ...SELLER, vat: 'none', payment_days: '' } }))[0]; assert.match(no, /Без НДС/); assert.ok(!/В том числе НДС|Оплатить до/.test(no));
  assert.throws(() => make({ seller: { ...SELLER, vat: '' } }), /ставка НДС/); assert.throws(() => make({ order: { number: '1', items: [{ sku: 'a', name: 'b', qty: 1, price: null }] } }), /цена/);
});

test('счёт: 60 строк переносятся, шапка повторяется, длинные названия и редкие знаки не теряются', () => {
  const items = Array.from({ length: 60 }, (_, i) => ({ sku: `S-${i}`, name: `Товар номер ${i}`, qty: i + 1, price: 12345 })), pages = textOf(make({ order: { number: 'DT-2', items } }));
  assert.equal(pages.length, 2); for (const p of pages) assert.match(p, /Артикул\nТовар\nКол-во/); for (const i of items) assert.ok(pages.join('\n').includes(i.name + '\n')); assert.match(pages[1], /Всего к оплате[^]*страница 2 из 2/); assert.ok(!pages[0].includes('Всего к оплате'));
  const name = 'Сверхдлинноеслово'.repeat(12) + ' 漢😀 «ё»', long = textOf(make({ order: { number: 'DT-3', items: [{ sku: 'X', name, qty: 1, price: 1 }] } }))[0]; assert.ok(long.replace(/[\n ]/g, '').includes(name.replace(/ /g, '')));
  // файл одинаков при тех же данных, сжатие не обязательно
  assert.ok(make().equals(make())); assert.deepEqual(textOf(make({ deflate: undefined })), textOf(make()));
});

test('сумма прописью и НДС внутри цены', () => {
  for (const [k, s] of [[0, 'Ноль рублей 00 копеек'], [100, 'Один рубль 00 копеек'], [210012, 'Две тысячи сто рублей 12 копеек'], [1111101, 'Одиннадцать тысяч сто одиннадцать рублей 01 копейка'], [2100002100, 'Двадцать один миллион двадцать один рубль 00 копеек'], [100000000022, 'Один миллиард рублей 22 копейки']]) assert.equal(I.words(k), s);
  assert.equal(I.vatOf(12200, '22'), 2200); assert.equal(I.vatOf(10500, '5'), 500); assert.equal(I.vatOf(100, 'none'), null);
});

test('платёжная строка по ГОСТ Р 56042-2014', () => {
  const s = I.payment(SELLER, 150000, 'Оплата'); assert.equal(s, 'ST00012|Name=ООО «Тест Продавец»|PersonalAcc=40702810200000000001|BankName=ПАО Сбербанк|BIC=044525225|CorrespAcc=30101810400000000225|PayeeINN=7707083893|KPP=773601001|Sum=150000|Purpose=Оплата');
  assert.match(I.payment({ ...SELLER, name: 'А|Б' }, 1, 'x'), /^ST00012~Name=А\|Б~PersonalAcc/, 'разделитель встретился в названии'); assert.equal(/Purpose=(.*)$/.exec(I.payment(SELLER, 1, 'я'.repeat(500)))[1].length, 210);
});

test('QR: служебные узоры, формат, рисунок не изменился', () => {
  for (const text of ['A', I.payment(SELLER, 150000, 'Оплата по счёту'), 'я'.repeat(700)]) {
    const m = I.qr(text), n = m.length, v = (n - 17) / 4; for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]]) assert.equal(m.slice(y, y + 7).map(r => r.slice(x, x + 7).join('')).join('/'), '1111111/1000001/1011101/1011101/1011101/1000001/1111111');
    let f = 0; for (let i = 0; i < 15; i++) { const [x, y] = i < 6 ? [8, i] : i < 8 ? [8, i + 1] : i === 8 ? [7, 8] : [14 - i, 8]; f |= m[y][x] << i; } f ^= 0x5412; assert.equal(f >> 13, 0, 'уровень M'); let r = f >> 10; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >> 9) * 0x537; assert.equal(r, f & 1023);
    assert.ok(v >= 1 && v <= 40);
  }
  // Этот рисунок прочитан сторонним декодером ZXing. Изменился код QR: проверьте счёт им снова
  assert.equal(createHash('sha256').update(JSON.stringify(I.qr(I.payment(SELLER, 150000, 'Оплата по счёту № ДТ-26-0001')))).digest('hex'), 'c70311e2a8c0349d5510cd3372c4a02c9fb28e06d6e1af4daf62185d42234090');
  assert.throws(() => I.qr('я'.repeat(2000)), /много данных/);
});

const seller = (S, o = {}) => S.ok('PATCH', '/admin/integrations/seller', { ...SELLER, ...o }, { token: S.manager });

test('счёт из панели: номер, статус, письмо, повтор, замена', async t => {
  const S = await start(t), M = { token: S.manager }; await S.prices(); const a = await S.client('a@a.test'), o = (await S.order(a.token)).data.order, go = (id, b = {}) => S.call('POST', `/admin/orders/${id}/invoice`, b, M);
  let r = await go(o.id); assert.equal(r.status, 409); assert.equal(r.data.need, 'seller'); await seller(S, { vat: null }); r = await go(o.id); assert.equal(r.data.need, 'seller'); assert.match(r.data.error, /НДС/);
  await seller(S); r = await go(o.id); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.match(r.data.number, /^ДТ-\d\d-0001$/);
  const x = (await S.state()).orders[0]; assert.equal(x.status, 'invoiced'); assert.equal(x.invoice.number, r.data.number); await until(() => S.mails.find(m => /счёт выставлен/.test(m.subject)), 'письмо');
  const file = await S.call('GET', `/orders/${o.id}/invoice`, undefined, { token: a.token }), text = textOf(file.buf).join(); assert.ok(text.includes(r.data.number)); assert.match(text, /ООО «Ромашка», ИНН 7707083893/);
  // повтор держит номер, параллельные запросы не плодят номера
  const many = await Promise.all(Array.from({ length: 6 }, () => go(o.id))); assert.ok(many.some(x => x.status === 200)); for (const x of many) assert.ok(x.status === 409 || x.data.number === r.data.number);
  const others = []; for (let i = 0; i < 5; i++) others.push((await S.order(a.token)).data.order.id); const nums = (await Promise.all(others.map(id => go(id)))).map(x => x.data.number); assert.deepEqual(nums.map(x => x.slice(-4)).sort(), ['0002', '0003', '0004', '0005', '0006']);
  // свой номер: занятый нельзя
  assert.equal((await go(others[0], { number: r.data.number })).status, 409); assert.equal((await go(others[0], { number: 'СЧ/7' })).data.number, 'СЧ/7'); assert.equal((await go(others[0])).data.number, 'СЧ/7'); assert.equal((await go(others[0], { number: 5 })).status, 422);
  const p = (await S.order(a.token, [{ sku: 'DTM-MC', qty: 1, price: null }])).data.order; r = await go(p.id); assert.equal(r.status, 409); assert.equal(r.data.need, 'prices');
  await S.ok('PATCH', `/admin/orders/${p.id}`, { status: 'cancelled' }, M); assert.equal((await go(p.id)).status, 409); assert.equal((await go(999)).status, 404); assert.equal((await S.call('POST', `/admin/orders/${o.id}/invoice`, {}, { token: a.token })).status, 403);
});

test('счёт сам после заказа, если это включено и у всех товаров есть цена', async t => {
  const one = await fake(t), S = await start(t, { ONEC_WEBHOOK_URL: one.url, ONEC_WEBHOOK_SECRET: SECRET }); await S.prices(); await seller(S, { auto: '1' }); const a = await S.client('a@a.test');
  const o = (await S.order(a.token)).data.order; assert.equal(o.status, 'invoiced'); assert.match(o.invoice.number, /-0001$/); assert.equal((await S.state()).orders[0].events[1].actor, 'Магазин');
  assert.equal((await S.order(a.token, [{ sku: 'DTM-MC', qty: 1, price: null }])).data.order.status, 'new'); await S.box.run(); assert.equal(one.calls.at(-1).body.order.invoice === null, true);
  const pdf = (await S.ok('GET', '/integration/orders', undefined, { key: KEY })).orders[0].invoice.pdf_url; assert.equal(textOf((await S.call('GET', new URL(pdf).pathname.slice(4), undefined, { key: KEY })).buf).length, 1);
  await seller(S, { auto: '0' }); assert.equal((await S.order(a.token)).data.order.status, 'new');
});

test('счёт в браузере: тот же файл, что на сервере, без возможностей Node', async () => {
  const src = readFileSync(new URL('../../src/invoice.mjs', import.meta.url), 'utf8'), web = readFileSync(new URL('../../assets/invoice.js', import.meta.url), 'utf8');
  assert.equal(readFileSync(new URL('../invoice.mjs', import.meta.url), 'utf8'), src, 'запустите node tools/build.mjs'); assert.equal(web, src.replace('export const invoice =', 'window.DTInvoice ='));
  const window = {}; vm.runInContext(web, vm.createContext({ window, TextEncoder })); const o = { seller: SELLER, buyer: { name: 'А', inn: INN2 }, number: '1', date: '2026-01-01', order: { number: 'DT-1', items: [{ sku: 'a', name: 'б', qty: 1, price: 1 }] }, font: new Uint8Array(f('regular')), fontBold: new Uint8Array(f('bold')) };
  assert.ok(Buffer.from(window.DTInvoice.makeInvoice(o)).equals(Buffer.from(I.makeInvoice(o))));
});
