// Демо в браузере (src/shop-demo.js) должно отвечать так же, как настоящий сервер.
// Один сценарий идёт на оба: база сервера заполняется начальными данными демо, поэтому ответы сравниваются целиком.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../config.mjs';
import { openDb } from '../db.mjs';
import { outbox } from '../outbox.mjs';
import { createApp } from '../app.mjs';

const file = p => readFileSync(new URL(p, import.meta.url), 'utf8'), products = JSON.parse(file('../products.json'));
const REQ = ['kpp', 'ogrn', 'legal_address', 'bank', 'bik', 'account', 'corr_account'];
const JPG = '/9j/4AAQSkZJRgABAQ==';

// quota: сколько символов помещается в хранилище
function loadDemo(init = {}, quota = 5e6) {
  const m = new Map(Object.entries(init)), own = { getItem: k => m.get(k) ?? null, removeItem: k => { m.delete(k); }, setItem: (k, v) => { let n = v.length; for (const [a, b] of m) if (a !== k) n += b.length; if (n > quota) throw new Error('QuotaExceededError'); m.set(k, String(v)); } };
  const localStorage = new Proxy(own, { ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (_, k) => m.has(k) ? { value: m.get(k), enumerable: true, configurable: true } : undefined });
  const g = new Proxy({ measureText: () => ({ width: 1 }) }, { get: (t, k) => t[k] ?? (() => {}), set: () => true });
  const window = {}, ctx = vm.createContext({ window, localStorage, crypto, Blob, URL, TextEncoder, btoa, atob, console, document: { createElement: () => ({ getContext: () => g, toDataURL: () => 'data:image/jpeg;base64,' + JPG }) } });
  vm.runInContext(file('../../assets/data.ru.js'), ctx); vm.runInContext(file('../../src/shop-demo.js'), ctx);
  return { demo: window.DTDemo, store: m };
}
const listen = s => new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s.address().port)));
const plain = async r => ({ status: r.status, data: r.data instanceof Blob ? r.data : JSON.parse(JSON.stringify(r.data)) });

// Общий вид: время и ключ входа у каждого свои; подсказка «Демо: …» есть только в демо
const norm = x => typeof x === 'string' ? (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(x) ? '<время>' : x.replace(/\.? Демо: .*$/, '').replace(/\.$/, '')) : Array.isArray(x) ? x.map(norm) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'token' ? '<ключ>' : k === 'services' ? Object.keys(v).sort() : norm(v)])) : x;

async function realServer(state, demo) {
  const dir = mkdtempSync(join(tmpdir(), 'duotec-parity-')), codes = {};
  // Внешние сервисы: DaData и WebConfigurator отвечают как в демо
  const ext = createServer(async (q, r) => {
    let t = ''; for await (const d of q) t += d; const b = JSON.parse(t); r.setHeader('Content-Type', 'application/json');
    if (q.url === '/wc') return r.end(JSON.stringify({ id: `DEMO-${1020 + +q.headers['idempotency-key'].split('-').at(-1)}` }));
    const d = (await demo.handle('GET', '/inn/' + b.query)).data;
    r.end(JSON.stringify({ suggestions: [{ value: d.name, data: { kpp: d.kpp, ogrn: d.ogrn, state: { status: 'ACTIVE' }, address: { unrestricted_value: d.legal_address, data: { city: d.city } } } }] }));
  });
  const ep = await listen(ext), cfg = config({ DEV: '1', DATA_DIR: dir, SITE_URL: 'http://x', TRUST_PROXY: '1', MANAGER_EMAILS: 'manager@demo.ru', DADATA_TOKEN: 't', DADATA_BASE: `http://127.0.0.1:${ep}`, WEBCONF_URL: `http://127.0.0.1:${ep}/wc` });
  const db = openDb(dir, products), box = outbox(db, cfg, { log() {}, error: console.error }), add = box.add; writeFileSync(join(dir, 'invoices/demo'), '%PDF-1.4');
  box.add = (kind, p, id) => { const m = kind === 'mail' && /Код для входа: (\d{6})/.exec(p.text); if (m) codes[p.to] = m[1]; add(kind, p, id); };
  const insert = (t, o) => db.prepare(`INSERT INTO ${t} (${Object.keys(o)}) VALUES (${Object.keys(o).map(() => '?')})`).run(...Object.values(o));
  for (const p of state.products) db.prepare('UPDATE products SET price_base = ?, price_integrator = ?, price_dealer = ? WHERE sku = ?').run(p.price_base, p.price_integrator, p.price_dealer, p.sku);
  for (const { prices, ...c } of state.companies) { insert('companies', { ...c, consent_at: c.created_at }); for (const [sku, price] of Object.entries(prices)) insert('company_prices', { company_id: c.id, sku, price }); }
  for (const u of state.users) insert('users', u);
  for (const { items, events, buyer, ...o } of state.orders) { insert('orders', { ...o, buyer: JSON.stringify(buyer) }); for (const i of items) insert('order_items', { order_id: o.id, ...i }); for (const e of events) insert('order_events', { order_id: o.id, ...e }); }
  const { server } = createApp({ db, cfg, box }), port = await listen(server); let n = 0;
  return {
    codes, idle: async () => { do { await new Promise(setImmediate); await box.run(); } while (db.prepare('SELECT count(*) n FROM outbox').get().n); },
    async handle(method, path, body, token) {
      const bin = body instanceof Blob, r = await fetch(`http://127.0.0.1:${port}/api${path}`, { method, headers: { 'X-Forwarded-For': `10.0.0.${++n % 250}`, ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body && !bin ? JSON.stringify(body) : body });
      return { status: r.status, data: r.headers.get('content-type') === 'application/pdf' ? await r.blob() : await r.json() };
    },
    close: async () => { await box.run(); server.close(); server.closeAllConnections(); ext.close(); ext.closeAllConnections(); db.close(); rmSync(dir, { recursive: true }); },
  };
}

test('демо отвечает как сервер', async t => {
  const { demo, store } = loadDemo(); await demo.handle('GET', '/health');
  const real = await realServer(JSON.parse(store.get('dt-demo-state')), demo); t.after(() => real.close());
  const tok = { none: null }, seen = new Set();
  // Один и тот же запрос на оба сервера, ответы должны совпасть; возвращает ответ демо
  const both = async (who, method, path, body, status = 200) => {
    const [t1, t2] = tok[who] || [], a = await real.handle(method, path, body, t1); await real.idle();
    const b = await plain(await demo.handle(method, path, body, t2)), at = `${who} ${method} ${path} ${body instanceof Blob ? 'файл' : JSON.stringify(body)?.slice(0, 200) ?? ''}`;
    assert.equal(b.status, status, `${at}: демо ${JSON.stringify(b.data)}`); assert.equal(a.status, status, `${at}: сервер ${JSON.stringify(a.data)}`);
    if (a.data instanceof Blob) { assert.ok(b.data instanceof Blob, at); assert.equal(b.data.type, 'application/pdf'); if (path !== seedInvoice) assert.deepEqual(await b.data.bytes?.() ?? new Uint8Array(await b.data.arrayBuffer()), new Uint8Array(await a.data.arrayBuffer()), at); }
    else assert.deepEqual(norm(b.data), norm(a.data), at);
    seen.add(method + ' ' + path.split('?')[0].replace(/\/(\d+|[A-Z]+-[\w-]+)(?=\/|$)/g, '/:x')); return b.data;
  };
  const code = async (who, email) => {
    const a = await real.handle('POST', '/code', { email, code: real.codes[email] }), b = await demo.handle('POST', '/code', { email, code: '123456' }); await real.idle();
    assert.equal(a.status, 200); assert.equal(b.status, 200, JSON.stringify(b.data)); assert.match(b.data.token, /^[\w-]{43}$/); assert.deepEqual(Object.keys(a.data), Object.keys(b.data)); tok[who] = [a.data.token, b.data.token];
  };
  const login = async (who, email) => { await both('none', 'POST', '/login', { email }); await code(who, email); };
  const reg = (email, inn, o) => ({ email, inn, company: 'ООО «Проверка»', city: 'Демоград', name: 'Иван Тестов', phone: '+7 000 111-22-33', consent: true, ...o });
  const states = async () => { for (const who of Object.keys(tok)) { const g = who === 'none', m = who === 'manager'; await both(who, 'GET', '/catalog'); await both(who, 'GET', '/me', undefined, g ? 401 : m ? 403 : 200); await both(who, 'GET', '/orders', undefined, g ? 401 : m ? 403 : 200); await both(who, 'GET', '/admin/state', undefined, g ? 401 : m ? 200 : 403); } };
  const seedInvoice = '/orders/2/invoice', pdf = (s = 'тест') => new Blob(['%PDF-1.4\n', s]), key = n => `ключ-заказа-номер-${n}`;

  // вход
  await both('none', 'GET', '/health'); await both('none', 'GET', '/nope', undefined, 404); await both('none', 'POST', '/catalog', {}, 404);
  await both('none', 'POST', '/login', { email: 'nope' }, 422); await both('none', 'POST', '/login', {}, 422); await both('none', 'POST', '/login', [1], 400);
  await both('none', 'POST', '/login', { email: 'client@demo.ru' }); await both('none', 'POST', '/code', { email: 'client@demo.ru', code: '12' }, 401);
  await both('none', 'POST', '/code', { email: 'nobody@demo.ru', code: '123456' }, 401); await both('none', 'POST', '/code', {}, 401);
  await login('client', 'client@demo.ru'); await login('partner', 'partner@demo.ru'); await login('fresh', 'new@demo.ru'); await login('manager', 'manager@demo.ru');
  await both('none', 'POST', '/code', { email: 'client@demo.ru', code: '123456' }, 401);   // код одноразовый
  await states();
  await both('client', 'GET', seedInvoice); await both('partner', 'GET', seedInvoice, undefined, 404); await both('client', 'GET', '/orders/3/invoice', undefined, 404);

  // пять неверных попыток гасят код
  await both('none', 'POST', '/login', { email: 'new@demo.ru' }); for (let i = 0; i < 5; i++) await both('none', 'POST', '/code', { email: 'new@demo.ru', code: 'x' }, 401);
  await both('none', 'POST', '/code', { email: 'new@demo.ru', code: 'x' }, 401);

  // регистрация
  const A = '0000004044', B = '0000005055', inn = [...Array(10).keys()].map(d => A.slice(0, 9) + d), ok = [];
  for (const x of inn) if ((await demo.handle('GET', '/inn/' + x)).status === 200) ok.push(x); assert.equal(ok.length, 1);
  const inn2 = (await Promise.all([...Array(10).keys()].map(async d => [B.slice(0, 9) + d, (await demo.handle('GET', '/inn/' + B.slice(0, 9) + d)).status]))).find(x => x[1] === 200)[0], ip = '000000000000';
  for (const x of inn) await both('none', 'GET', '/inn/' + x, undefined, x === ok[0] ? 200 : 422);
  await both('none', 'GET', '/inn/' + ip); await both('none', 'GET', '/inn/%D1%8F', undefined, 422); await both('none', 'GET', '/inn/%FF', undefined, 400);
  await both('none', 'POST', '/register', undefined, 422); await both('none', 'POST', '/register', reg('bad', '123', { phone: '1', consent: 'да', name: ' \n ' }), 422);
  await both('none', 'POST', '/register', reg('a@demo.test', ok[0])); await both('none', 'POST', '/register', reg('a@demo.test', ok[0], { company: 'ООО «Поправка»' })); await code('a', 'a@demo.test');
  await both('none', 'POST', '/register', reg('a@demo.test', inn2, { company: 'Чужая' }));   // подтверждённую компанию повторная регистрация не меняет
  await both('none', 'POST', '/register', reg('b@demo.test', ok[0], { name: 'Второй сотрудник' })); await code('b', 'b@demo.test');
  await both('none', 'POST', '/register', reg('c@demo.test', ip, { webconf_id: ' WC-7 ' })); await code('c', 'c@demo.test');
  await both('none', 'POST', '/register', reg('waiting@demo.test', inn2));   // почта не подтверждена: менеджер её не видит
  await states();
  const st = await both('manager', 'GET', '/admin/state'), idOf = e => st.companies.find(c => c.users.some(u => u.email === e)).id, a = idOf('a@demo.test'), b = idOf('b@demo.test'), c = idOf('c@demo.test');
  const co = id => st.companies.find(c => c.id === id); assert.match(co(a).webconf_id, /^DEMO-\d+$/); assert.equal(co(a).webconf_state, 'created'); assert.equal(co(b).webconf_state, 'duplicate'); assert.deepEqual(co(b).same_inn, [a]); assert.equal(co(c).webconf_state, 'claimed');
  assert.ok(!st.companies.some(c => c.users.some(u => u.email === 'waiting@demo.test')));

  // профиль и реквизиты
  await both('a', 'PATCH', '/me', { name: '', phone: '1' }, 422); await both('a', 'PATCH', '/me', { name: 'Пётр', phone: '+7 000 222-33-44', webconf_id: 'ЧУЖОЙ' }); await both('b', 'PATCH', '/me', { name: 'Олег', phone: '+7 000 222-33-44', webconf_id: 'WC-9' });
  const cart = async (who, n = 3, sku) => { const { items } = (await demo.handle('GET', '/catalog', undefined, tok[who][1])).data; return items.filter(i => !sku || sku.includes(i.sku)).slice(0, n).map((i, k) => ({ sku: i.sku, qty: k + 1, price: i.price })); };
  await both('a', 'POST', '/orders', { key: key(1), items: [] }, 403); await both('a', 'POST', '/orders', { key: 'мало' }, 422);
  // цены на каждом уровне
  for (const x of [{ status: 'nope' }, { tier: 'vip' }, { discount: 100 }, { discount: '5' }]) await both('manager', 'PATCH', `/admin/companies/${a}`, x, 422);
  await both('manager', 'PATCH', '/admin/companies/999', {}, 404); await both('client', 'PATCH', `/admin/companies/${a}`, {}, 403);
  const price = async sku => (await both('a', 'GET', '/catalog')).items.find(i => i.sku === sku).price, P = st.products.find(p => p.sku === 'DTM-MC');
  for (const tier of ['base', 'integrator', 'dealer']) { await both('manager', 'PATCH', `/admin/companies/${a}`, { status: 'approved', tier }); assert.equal(await price('DTM-MC'), P['price_' + tier]); }
  await both('manager', 'PATCH', `/admin/companies/${a}`, { tier: 'partner', discount: 33.3, note: 'Проверено' }); assert.equal(await price('DTM-MC'), Math.round(P.price_base * .667));
  await both('manager', 'PUT', `/admin/companies/${a}/prices/DTM-MC`, { price: 123456 }); assert.equal(await price('DTM-MC'), 123456);
  await both('manager', 'PUT', `/admin/companies/${a}/prices/ASN-BG24-M2`, { price: 777700 }); await both('manager', 'PUT', `/admin/companies/${a}/prices/ASN-BG24-M2`, { price: null }); assert.equal(await price('ASN-BG24-M2'), null);
  for (const [x, s] of [['DTM-MC', { price: 0 }], ['DTM-MC', { price: 1.5 }]]) await both('manager', 'PUT', `/admin/companies/${a}/prices/${x}`, s, 422); await both('manager', 'PUT', `/admin/companies/${a}/prices/NOPE`, { price: 5 }, 404);
  await both('manager', 'PATCH', `/admin/companies/${c}`, { status: 'approved', tier: 'dealer' }); await states();

  // заказ
  const items = await cart('a', 9, ['DTM-MC', 'DTM-MB', 'ASN-BG24-M2']);
  assert.equal((await both('a', 'POST', '/orders', { key: key(1), items }, 409)).need, 'requisites');
  const req = demo.requisites(ok[0]); await both('a', 'PUT', '/me/requisites', {}, 422);
  for (const [k, v] of Object.entries({ kpp: '1', ogrn: req.ogrn.slice(0, -1) + (9 - req.ogrn.at(-1)), legal_address: 'коротко', bank: '', bik: 'x', account: req.account.slice(0, -1) + '1', corr_account: '' })) assert.deepEqual(Object.keys((await both('a', 'PUT', '/me/requisites', { ...req, [k]: v }, 422)).fields), [k]);
  await both('a', 'PUT', '/me/requisites', req); await both('c', 'PUT', '/me/requisites', { ...demo.requisites(ip), kpp: 'лишний' }); await both('c', 'PUT', '/me/requisites', req, 422);
  await both('a', 'POST', '/orders', { key: key(1) }, 422);
  for (const [bad, need, s] of [[{ sku: 'DTM-L1' }, 'cart', 409], [{ sku: 'NOPE' }, 'cart', 409], [{ qty: 0 }, undefined, 422], [{ qty: 1.5 }, undefined, 422], [{ price: 1 }, 'prices', 409]]) assert.equal((await both('a', 'POST', '/orders', { key: key(1), items: [{ ...items[0], ...bad }] }, s)).need, need);
  await both('a', 'POST', '/orders', { key: key(1), items: [items[0], items[0]] }, 422); await both('a', 'POST', '/orders', { key: key(1), items: [null] }, 409);
  const { order } = await both('a', 'POST', '/orders', { key: key(1), items, comment: ' Срочно ' }); assert.equal(order.total, null); assert.equal(order.comment, 'Срочно');
  assert.equal((await both('a', 'POST', '/orders', { key: key(1), items: [] })).order.id, order.id);   // повтор с тем же ключом
  await both('c', 'POST', '/orders', { key: key(1), items: await cart('c', 2) }); await both('manager', 'POST', '/orders', { key: key(1) }, 403); await states();

  // статусы и счёт
  const O = `/admin/orders/${order.id}`; await both('manager', 'PATCH', '/admin/orders/999', {}, 404); await both('manager', 'PATCH', O, { status: 'lost' }, 422); await both('manager', 'PATCH', O, { status: 'invoiced' }, 409);
  await both('manager', 'PATCH', O, { prices: { 'DTM-MC': 999999, 'ASN-BG24-M2': -1 } }, 422);   // всё или ничего
  await both('manager', 'PATCH', O, { prices: { 'ASN-BG24-M2': 500000, NOPE: 5 }, status: 'processing' });
  await both('manager', 'PUT', O + '/invoice', new Blob(['не pdf']), 422); await both('manager', 'PUT', O + '/invoice', undefined, 422); await both('a', 'PUT', O + '/invoice', pdf(), 403); await both('manager', 'GET', O + '/invoice', undefined, 404);
  await both('manager', 'PUT', O + '/invoice?number=' + encodeURIComponent('Т-15'), pdf()); await both('a', 'GET', `/orders/${order.id}/invoice`); await both('c', 'GET', `/orders/${order.id}/invoice`, undefined, 404);
  await both('manager', 'PUT', O + '/invoice', pdf('новый')); await both('manager', 'GET', O + '/invoice'); await both('manager', 'PATCH', O, { prices: { 'DTM-MC': 5 } }, 409);
  for (const status of ['paid', 'paid', 'shipped']) await both('manager', 'PATCH', O, { status }); const mine = (await both('a', 'GET', '/orders')).orders[0]; assert.deepEqual(mine.events.map(e => e.status), ['new', 'processing', 'invoiced', 'paid', 'shipped']); assert.ok(mine.total > 0);
  await both('manager', 'PATCH', '/admin/orders/3', { status: 'cancelled' }); await both('manager', 'PUT', '/admin/orders/3/invoice', pdf(), 409); await both('manager', 'PATCH', '/admin/orders/3', { status: 'new' });

  // объединение и ID WebConfigurator
  await both('manager', 'POST', `/admin/companies/${b}/webconf`, {}, 409); await both('manager', 'PATCH', `/admin/companies/${b}`, { webconf_id: '' }); await both('manager', 'POST', `/admin/companies/${b}/webconf`, {}); await both('manager', 'PATCH', `/admin/companies/${b}`, { webconf_id: 'WC-10', status: 'approved' });
  await both('b', 'PUT', '/me/requisites', req); await both('b', 'POST', '/orders', { key: key(1), items: await cart('b', 1) });
  await both('manager', 'POST', `/admin/companies/${b}/merge`, { into: c }, 422); await both('manager', 'POST', `/admin/companies/${b}/merge`, { into: b }, 422); await both('manager', 'POST', `/admin/companies/${b}/merge`, {}, 404);
  await both('manager', 'POST', `/admin/companies/${b}/merge`, { into: a }); assert.equal((await both('b', 'GET', '/me')).company.id, a); assert.equal((await both('b', 'GET', '/orders')).orders.length, 2); await states();
  await both('manager', 'PATCH', `/admin/companies/${a}`, { status: 'blocked' }); await both('a', 'POST', '/orders', { key: key(9), items }, 403); await states();

  // товары и загрузка прайса
  await both('manager', 'PATCH', '/admin/products/DTM-MB', { price_base: 111100, code_1c: '00-01', active: false }); await both('manager', 'PATCH', '/admin/products/DTM-MC', { code_1c: '00-01' }, 409); await both('manager', 'PATCH', '/admin/products/DTM-MC', { price_dealer: 'дорого' }, 422); await both('manager', 'PATCH', '/admin/products/NOPE', {}, 404);
  await both('manager', 'POST', '/admin/prices', {}, 422); await both('manager', 'POST', '/admin/prices', { rows: [{ sku: 'DTM-SA', price_base: 1000 }, { sku: 'DTM-SB', price_base: -5 }] }, 422);
  assert.deepEqual(await both('manager', 'POST', '/admin/prices', { rows: [{ sku: 'DTM-SA', price_base: 200000, price_dealer: '', active: true }, { sku: 'ASN-BG24-M2', price_integrator: 300000 }, { sku: 'Нет такого' }] }), { updated: 2, unknown: ['Нет такого'] });
  await both('manager', 'PATCH', '/admin/products/DTM-L1', { active: true }); await states();

  // выход
  await both('client', 'POST', '/logout'); await both('client', 'GET', '/me', undefined, 401); await both('client', 'POST', '/logout', undefined, 401);

  // каждый адрес сервера, кроме /integration, проверен
  const all = [...file('../app.mjs').matchAll(/on\('(any|user|client|manager)', '(\w+)', '([^']+)'/g)].map(m => `${m[2]} ${m[3].replace(/:\w+/g, ':x')}`); assert.ok(all.length > 20); assert.deepEqual(all.filter(x => !seen.has(x)), []);
});

test('хранилище: порча, другая версия, нехватка места, сброс', async () => {
  const START = JSON.parse((await (async () => { const d = loadDemo(); await d.demo.handle('GET', '/health'); return d.store; })()).get('dt-demo-state'));
  const enter = async d => { await d.handle('POST', '/login', { email: 'manager@demo.ru' }); return (await d.handle('POST', '/code', { email: 'manager@demo.ru', code: '000000' })).data.token; };
  for (const bad of ['{', 'null', '[]', '{"v":1}', JSON.stringify({ ...START, v: 0 }), JSON.stringify({ ...START, orders: [null] }), JSON.stringify({ ...START, companies: {} })]) {
    const { demo, store } = loadDemo({ 'dt-demo-state': bad, 'dt-demo-pdf-old': 'x' }), r = await demo.handle('GET', '/catalog', undefined, 'старый ключ'); assert.equal(r.status, 200, bad); assert.equal(r.data.access, 'guest'); assert.ok(!store.has('dt-demo-pdf-old')); assert.equal((await demo.handle('GET', '/admin/state', undefined, await enter(demo))).data.orders.length, 3);
  }
  const pdf = n => new Blob(['%PDF-', 'x'.repeat(n)]);
  // счёт переживает перезагрузку; не поместившийся заменяется демо-листом; данные заказа целы
  for (const [quota, size, same] of [[5e6, 5e4, true], [4e4, 5e4, false], [100, 5e4, false], [5e6, 3e6, false]]) {
    const { demo, store } = loadDemo({}, quota), t = await enter(demo); assert.equal((await demo.handle('PUT', '/admin/orders/3/invoice?number=7', pdf(size), t)).status, 200);
    assert.equal((await demo.handle('GET', '/admin/orders/3/invoice', undefined, t)).data.size, size + 5);
    if (quota === 100) continue;   // не помещается ничего: всё живёт до перезагрузки
    const r = await loadDemo(Object.fromEntries(store)).demo.handle('GET', '/admin/orders/3/invoice', undefined, t); assert.equal(r.status, 200); assert.equal(r.data.size === size + 5, same); assert.match(await r.data.text(), /^%PDF-/);
  }
  const { demo, store } = loadDemo({ 'dt-demo': '1' }), t = await enter(demo); assert.equal((await demo.handle('PUT', '/admin/orders/3/invoice', pdf(11 << 20), t)).status, 413);
  await demo.handle('PATCH', '/admin/orders/3', { status: 'cancelled' }, t); store.set('dt-demo-cart', '{}'); demo.reset(); assert.deepEqual([...store.keys()], ['dt-demo', 'dt-demo-state']); assert.equal(JSON.parse(store.get('dt-demo-state')).orders[2].status, 'new'); assert.equal((await demo.handle('GET', '/admin/state', undefined, t)).status, 401);
  assert.match((await (await demo.handle('POST', '/login', { email: demo.accounts[0][0] }), demo.handle('POST', '/code', { email: demo.accounts[0][0], code: '1' }))).data.error, new RegExp(demo.hint));
});

test('артикулы и видимость совпадают с products.json', async () => {
  const { demo, store } = loadDemo(); await demo.handle('GET', '/health');
  assert.deepEqual(JSON.parse(store.get('dt-demo-state')).products.map(({ sku, slug, kind, name, active }) => ({ sku, slug, kind, name, active: !!active })), products);
});
