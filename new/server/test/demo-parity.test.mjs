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
import { orderExport } from '../orders.mjs';
import { createApp } from '../app.mjs';
import { editBook, readBook, zip } from '../xlsx.mjs';
import { access } from '../content.mjs';
import { pasted } from './sync.mjs';
import { IMG } from './pictures.mjs';

const bin = p => readFileSync(new URL(p, import.meta.url)), file = p => bin(p).toString(), products = JSON.parse(file('../products.json'));
const JPG = '/9j/4AAQSkZJRgABAQ==';

// quota: сколько символов помещается в хранилище
const offline = { on: false };
function loadDemo(init = {}, quota = 5e6) {
  const m = new Map(Object.entries(init)), own = { getItem: k => m.get(k) ?? null, removeItem: k => { m.delete(k); }, setItem: (k, v) => { let n = v.length; for (const [a, b] of m) if (a !== k) n += b.length; if (n > quota) throw new Error('QuotaExceededError'); m.set(k, String(v)); } };
  const localStorage = new Proxy(own, { ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (_, k) => m.has(k) ? { value: m.get(k), enumerable: true, configurable: true } : undefined });
  const g = new Proxy({ measureText: () => ({ width: 1 }) }, { get: (t, k) => t[k] ?? (() => {}), set: () => true });
  const window = { DT: { shop: { v: '1' } } }, ctx = vm.createContext({ window, Response, localStorage, crypto, Blob, URL, TextEncoder, TextDecoder, CompressionStream, DecompressionStream, btoa, atob, console, fetch: async u => { const f = /^\.\.\/((?:data|assets\/fonts)\/[\w-]+\.(?:json|xlsx|ttf))\?/.exec(u)[1]; if (offline.on) throw new Error('нет сети'); return { ok: true, json: async () => JSON.parse(file('../../' + f)), arrayBuffer: async () => new Uint8Array(bin('../../' + f)).buffer }; }, location: { href: 'http://x/' }, document: { body: { dataset: { assets: '../' } }, head: { append: el => { if (offline.on) return el.onerror(); const [, f] = /^\.\.\/assets\/(excel|invoice)\.js\?1$/.exec(el.src); vm.runInContext(file(`../../assets/${f}.js`), ctx); el.onload(); } }, createElement: () => ({ getContext: () => g, toDataURL: () => 'data:image/jpeg;base64,' + JPG }) } });
  vm.runInContext(file('../../src/shop-demo.js'), ctx);
  return { demo: window.DTDemo, store: m };
}
const listen = s => new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s.address().port)));
// Настройки у демо и у проверочного сервера разные, сравниваем описание полей. Продавца целиком
const groups = g => g.map(({ error, last, ...x }) => x.id === 'seller' ? { ...x, error, last } : { id: x.id, title: x.title, fields: x.fields.map(({ value, set, source, ...f }) => f) });
// Журнал демо хранит последние 60 записей и точный текст, сервер всё; в списке сверяем вид строк
const rowsOf = r => r.map(x => Object.keys(x).filter(k => k !== 'text').sort().join());
const plainOf = x => JSON.parse(JSON.stringify(x)), plain = async r => ({ status: r.status, data: r.data instanceof Blob ? r.data : JSON.parse(JSON.stringify(r.data)) });

// Общий вид: время и ключ входа у каждого свои; подсказка «Демо: …» есть только в демо
const norm = x => typeof x === 'string' ? (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(x) ? '<время>' : x.replace(/\.? Демо: .*$/, '').replace(/\.$/, '')) : Array.isArray(x) ? x.map(norm) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'token' ? '<ключ>' : k === 'services' || k === 'publish' && 'enabled' in v ? [Object.keys(v).sort(), v.diff] : k === 'edo' && v === 'signed' ? 'sent' : k === 'src' && /^(blob:|\/photos\/)/.test(v) ? '<фото>' : norm(v)])) : x;

async function realServer(t, state, demo) {
  const dir = mkdtempSync(join(tmpdir(), 'duotec-parity-')), codes = {};
  // Внешние сервисы: DaData и WebConfigurator отвечают как в демо
  const ext = createServer(async (q, r) => {
    let t = ''; for await (const d of q) t += d; const b = JSON.parse(t); r.setHeader('Content-Type', 'application/json');
    if (q.url === '/edo') return r.end('{}');
    if (q.url === '/wc') return r.end(JSON.stringify({ id: `DEMO-${1020 + +q.headers['idempotency-key'].split('-').at(-1)}` }));
    const d = (await demo.handle('GET', '/inn/' + b.query)).data;
    r.end(JSON.stringify({ suggestions: [{ value: d.name, data: { kpp: d.kpp, ogrn: d.ogrn, state: { status: 'ACTIVE' }, address: { unrestricted_value: d.legal_address, data: { city: d.city } } } }] }));
  });
  t.after(() => { ext.close(); ext.closeAllConnections(); });
  const ep = await listen(ext), cfg = config({ DEV: '1', DATA_DIR: dir, SITE_URL: 'http://x', TRUST_PROXY: '1', MANAGER_EMAILS: 'manager@demo.ru', DADATA_TOKEN: 't', DADATA_BASE: `http://127.0.0.1:${ep}`, WEBCONF_KEY: 'k', WEBCONF_URL: `http://127.0.0.1:${ep}/wc` });
  const sent = [], db = openDb(dir, products), box = outbox(db, cfg, { log() {}, error: console.error }), add = box.add; t.after(async () => { await box.stop(); db.close(); rmSync(dir, { recursive: true }); }); writeFileSync(join(dir, 'invoices/demo'), '%PDF-1.4');
  box.add = (kind, p, id, till) => { const w = kind === 'onec' ? { event: p.event, order: p.order_id } : kind === 'webconf' ? { check: !!p.check, id } : p; if (!till) sent.push({ kind, ...w }); const m = kind === 'mail' && /Код для входа: (\d{6})/.exec(p.text); if (m) codes[p.to] = m[1]; add(kind, p, id, till); };
  const note = box.note; box.note = (kind, to, subject, ...a) => { sent.push({ kind, to, subject }); note(kind, to, subject, ...a); };
  const insert = (t, o) => db.prepare(`INSERT INTO ${t} (${Object.keys(o)}) VALUES (${Object.keys(o).map(() => '?')})`).run(...Object.values(o));
  for (const p of state.products) db.prepare('UPDATE products SET price_base = ?, price_dealer = ? WHERE sku = ?').run(p.price_base, p.price_dealer, p.sku);
  for (const x of state.rules) insert('price_rules', x);
  for (const { prices, ...c } of state.companies) { insert('companies', { ...c, consent_at: c.created_at }); for (const [sku, price] of Object.entries(prices)) insert('company_prices', { company_id: c.id, sku, price }); }
  for (const u of state.users) insert('users', u);
  for (const [i, x] of state.staff.entries()) if (i) insert('staff', { email: x.email, name: x.name, role: x.role, active: 1, created_at: '0' + i, created_by: 'демо' });
  for (const { items, events, buyer, edo, edo_at, ...o } of state.orders) { insert('orders', { ...o, tracking: JSON.stringify(o.tracking), buyer: JSON.stringify(buyer), updated_at: o.created_at }); for (const i of items) insert('order_items', { order_id: o.id, ...i }); for (const e of events) insert('order_events', { order_id: o.id, ...e }); }
  const { server } = createApp({ db, cfg, box });
  for (const { created_by, link, enabled, closable, ...n } of state.notices) insert('notices', { ...Object.fromEntries(Object.entries(n).map(([k, v]) => [`"${k}"`, v])), created_by: JSON.stringify(created_by), link: link && JSON.stringify(link), enabled: +enabled, closable: +closable });
  for (const c of state.cards) db.prepare('UPDATE cards SET rev = ?, site_rev = ?, updated_at = ? WHERE id = ?').run(c.rev, c.site_rev, c.updated_at, c.id);
  for (const { by, decided_by, changes, ...r } of state.history) insert('history', { ...r, by_email: by.email, by_name: by.name, changes: JSON.stringify(changes), decided_by: JSON.stringify(decided_by) });
  for (const { by, decided_by, items, mailed, ...p } of state.proposals) insert('proposals', { ...p, by_email: by.email, by_name: by.name, items: JSON.stringify(items), decided_by: JSON.stringify(decided_by), mailed: mailed ? 1 : 0 });
  const port = await listen(server); t.after(() => { server.close(); server.closeAllConnections(); }); let n = 0;
  return {
    codes, sent: () => sent.splice(0), order: id => orderExport(db, db.prepare('SELECT * FROM orders WHERE id = ?').get(id), 'https://адрес-сервера'), company: id => db.prepare('SELECT c.*, u.name AS person, u.phone, u.email FROM companies c LEFT JOIN users u ON u.company_id = c.id WHERE c.id = ? ORDER BY u.id LIMIT 1').get(id), idle: async () => {
      const end = Date.now() + 3000; let l;
      while ((l = db.prepare('SELECT kind, error FROM outbox').all()).length) { if (l[0].error || Date.now() > end) assert.fail(`очередь не опустела: ${JSON.stringify(l)}`); await new Promise(ok => setTimeout(ok, 2)); }
    },
    // ЭДО подключаем поздно: счета демо до этого никуда не уходили
    edo: () => Object.assign(cfg, { edoUrl: `http://127.0.0.1:${ep}/edo`, edoKey: 'k', edoParticipant: 'DEMO-0000' }),
    async handle(method, path, body, token) {
      const bin = body instanceof Blob, r = await fetch(`http://127.0.0.1:${port}/api${path}`, { method, headers: { 'X-Forwarded-For': `10.0.0.${++n % 250}`, ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body && !bin ? JSON.stringify(body) : body });
      return { status: r.status, data: /pdf|spreadsheetml|image/.test(r.headers.get('content-type')) ? await r.blob() : await r.json() };
    },
  };
}

test('демо отвечает как сервер', { timeout: 60000 }, async t => {
  const { demo, store } = loadDemo(); await demo.handle('GET', '/health');
  let logged = Math.max(...demo.log().map(x => x.id)), compared = 0;
  const real = await realServer(t, JSON.parse(store.get('dt-demo-state')), demo);
  const tok = { none: null }, seen = new Set(); let made = false; // made: дальше сравниваем счета, собранные самим магазином, у них разное сжатие
  // Один и тот же запрос на оба сервера, ответы должны совпасть; возвращает ответ демо
  const both = async (who, method, path, body, status = 200) => {
    const [t1, t2] = tok[who] || [], a = await real.handle(method, path, body, t1); await real.idle();
    const b = await plain(await demo.handle(method, path, body, t2)), at = `${who} ${method} ${path} ${body instanceof Blob ? 'файл' : JSON.stringify(body)?.slice(0, 200) ?? ''}`;
    assert.equal(b.status, status, `${at}: демо ${JSON.stringify(b.data)}`); assert.equal(a.status, status, `${at}: сервер ${JSON.stringify(a.data)}`);
    if (a.data instanceof Blob) { assert.ok(b.data instanceof Blob, at); assert.equal(b.data.type, a.data.type); if (path !== seedInvoice && !made) assert.deepEqual(await b.data.bytes?.() ?? new Uint8Array(await b.data.arrayBuffer()), new Uint8Array(await a.data.arrayBuffer()), at); }
    else if (path.startsWith('/admin/journal') && status === 200) assert.deepEqual([...new Set(rowsOf(b.data.rows))], [...new Set(rowsOf(a.data.rows))], at);
    else if (a.data.groups) assert.deepEqual(norm(groups(b.data.groups)), norm(groups(a.data.groups)), at);
    else assert.deepEqual(norm(b.data), norm(a.data), at);
    journal(at);     seen.add(method + ' ' + path.split('?')[0].replace(/\/(\d+|[A-Z]+-[\w-]+|(?<=cards\/)(?!import)[\w-]+|(?<=(?:staff|integrations)\/)[^/]+|[0-9a-f]{32})(?=\/|$)/g, '/:x')); return b.data;
  };
  // Журнал демо: те же письма, сообщения и тела запросов, что ставит в очередь сервер. Письма с кодами входа не показываем
  const journal = at => {
    const a = real.sent().map(x => x.kind === 'onec' ? { kind: x.kind, event: x.event, order: norm(real.order(x.order)) } : x.kind === 'edo' ? { kind: x.kind } : x.kind === 'webconf' ? (c => ({ kind: x.kind, body: x.check ? { id: c.webconf_id } : { name: c.name, inn: c.inn, city: c.city, contact: c.person, phone: c.phone, email: c.email } }))(real.company(x.id)) : x);
    const b = demo.log().filter(x => x.id > logged).map(({ kind, to, subject, text }) => { if (kind === 'onec') { const { event, order } = JSON.parse(text); return { kind, event, order: norm(order) }; } return kind === 'edo' ? { kind } : kind === 'webconf' ? { kind, body: JSON.parse(text) } : kind === 'notice' ? { kind, to, subject } : kind === 'mail' ? { kind, to, subject, text } : { kind, text }; });
    const by = l => Array.from(l, x => JSON.stringify(x)).sort(); assert.deepEqual(by(b), by(JSON.parse(JSON.stringify(a))), `журнал: ${at}`); compared += a.length; logged = Math.max(logged, ...demo.log().map(x => x.id));
  };
  const code = async (who, email) => {
    const a = await real.handle('POST', '/code', { login: email, code: real.codes[email] }), b = await demo.handle('POST', '/code', { login: email, code: '123 456' }); await real.idle();
    assert.equal(a.status, 200); assert.equal(b.status, 200, JSON.stringify(b.data)); assert.match(b.data.token, /^[\w-]{43}$/); assert.deepEqual(Object.keys(a.data), Object.keys(b.data)); tok[who] = [a.data.token, b.data.token]; journal('code ' + email);
  };
  const login = async (who, email) => { await both('none', 'POST', '/login', { login: email }); await code(who, email); };
  const reg = (email, inn, o) => ({ email, inn, company: 'ООО «Проверка»', city: 'Демоград', name: 'Иван Тестов', phone: '+7 000 111-22-33', consent: true, ...o });
  const states = async () => { for (const who of Object.keys(tok)) { const g = who === 'none', m = ['manager', 'sales', 'editor', 'author'].includes(who); await both(who, 'GET', '/catalog'); await both(who, 'GET', '/me', undefined, g ? 401 : m ? 403 : 200); await both(who, 'GET', '/orders', undefined, g ? 401 : m ? 403 : 200); await both(who, 'GET', '/admin/state', undefined, g ? 401 : m ? 200 : 403); } };
  const seedInvoice = '/orders/6/invoice', pdf = (s = 'тест') => new Blob(['%PDF-1.4\n', s]), key = n => `ключ-заказа-номер-${n}`;

  // вход
  await both('none', 'GET', '/health'); await both('none', 'GET', '/nope', undefined, 404); await both('none', 'POST', '/catalog', {}, 404);
  await both('none', 'POST', '/login', { login: 'nope' }, 422); await both('none', 'POST', '/login', {}, 422); await both('none', 'POST', '/login', [1], 400);
  await both('none', 'POST', '/login', { login: 'client@demo.ru' }); await both('none', 'POST', '/code', { login: 'client@demo.ru', code: '12' }, 401);
  await both('none', 'POST', '/code', { login: 'nobody@demo.ru', code: '123456' }, 401); await both('none', 'POST', '/code', {}, 401);
  await login('client', 'client@demo.ru'); await login('partner', 'partner@demo.ru'); await login('fresh', 'new@demo.ru'); await login('manager', 'manager@demo.ru'); await login('sales', 'sales@demo.ru'); await login('editor', 'editor@demo.ru'); await login('author', 'author@demo.ru');
  await both('none', 'POST', '/code', { login: 'client@demo.ru', code: '123456' }, 401);   // код одноразовый
  // по телефону: номер одного человека подходит в любой записи
  await both('none', 'POST', '/login', { login: '8 (000) 000-00-01' });
  { const a = await real.handle('POST', '/code', { login: '+70000000001', code: real.codes['client@demo.ru'] }), b = await demo.handle('POST', '/code', { login: '+70000000001', code: '654321' }); assert.equal(a.status, 200); assert.equal(b.status, 200); tok.phone = [a.data.token, b.data.token]; assert.equal((await both('phone', 'GET', '/me')).user.email, 'client@demo.ru'); }
  await both('none', 'POST', '/login', { login: '+7 999 000 00 00' }); await both('none', 'POST', '/code', { login: '+7 999 000 00 00', code: '123456' }, 401); await both('none', 'POST', '/login', { login: 'тел. 5' }, 422); await both('none', 'POST', '/login', { email: 'client@demo.ru' }, 422);
  await states();
  assert.deepEqual((await both('client', 'GET', '/orders')).orders[2].tracking.number, 'DEMO-0001-7788');
  await both('client', 'GET', seedInvoice); await both('partner', 'GET', seedInvoice, undefined, 404); await both('client', 'GET', '/orders/7/invoice', undefined, 404);

  // пять неверных попыток гасят код
  await both('none', 'POST', '/login', { login: 'new@demo.ru' }); for (let i = 0; i < 5; i++) await both('none', 'POST', '/code', { login: 'new@demo.ru', code: 'x' }, 401);
  await both('none', 'POST', '/code', { login: 'new@demo.ru', code: 'x' }, 401);

  // регистрация
  const A = '9600004042', B = '9600005053', inn = [...Array(10).keys()].map(d => A.slice(0, 9) + d), ok = [];
  for (const x of inn) if ((await demo.handle('GET', '/inn/' + x)).status === 200) ok.push(x); assert.equal(ok.length, 1);
  const inn2 = (await Promise.all([...Array(10).keys()].map(async d => [B.slice(0, 9) + d, (await demo.handle('GET', '/inn/' + B.slice(0, 9) + d)).status]))).find(x => x[1] === 200)[0], ip = '960000000099';
  for (const x of inn) await both('none', 'GET', '/inn/' + x, undefined, x === ok[0] ? 200 : 422);
  await both('none', 'GET', '/inn/' + ip); await both('none', 'GET', '/inn/0000000000', undefined, 422); await both('none', 'GET', '/inn/%D1%8F', undefined, 422); await both('none', 'GET', '/inn/%FF', undefined, 400);
  await both('none', 'POST', '/register', undefined, 422); await both('none', 'POST', '/register', reg('bad', '123', { phone: '1', consent: 'да', name: ' \n ' }), 422);
  await both('none', 'POST', '/register', reg('a@demo.test', ok[0])); await both('none', 'POST', '/register', reg('a@demo.test', ok[0], { company: 'ООО «Поправка»' })); await code('a', 'a@demo.test');
  await both('none', 'POST', '/register', reg('a@demo.test', inn2, { company: 'Чужая' }));   // подтверждённую компанию повторная регистрация не меняет
  await both('none', 'POST', '/register', reg('b@demo.test', ok[0], { name: 'Второй сотрудник' })); await code('b', 'b@demo.test');
  await both('none', 'POST', '/register', reg('c@demo.test', ip, { webconf_id: ' WC-7 ' })); await code('c', 'c@demo.test');
  await both('none', 'POST', '/login', { login: '+7 000 111-22-33' }); await both('none', 'POST', '/code', { login: '+7 000 111-22-33', code: '123456' }, 401);   // номер у трёх человек
  await both('none', 'POST', '/register', reg('waiting@demo.test', inn2));   // почта не подтверждена: менеджер её не видит
  await states();
  const st = await both('manager', 'GET', '/admin/state'), idOf = e => st.companies.find(c => c.users.some(u => u.email === e)).id, a = idOf('a@demo.test'), b = idOf('b@demo.test'), c = idOf('c@demo.test');
  const co = id => st.companies.find(c => c.id === id); assert.match(co(a).webconf_id, /^DEMO-\d+$/); assert.equal(co(a).webconf_state, 'created'); assert.equal(co(b).webconf_state, 'duplicate'); assert.equal((await both('b', 'GET', '/me')).company.webconf_state, 'pending'); assert.deepEqual(co(b).same_inn, [a]); assert.equal(co(c).webconf_state, 'claimed');
  assert.ok(!st.companies.some(c => c.users.some(u => u.email === 'waiting@demo.test')));

  // профиль и реквизиты
  await both('a', 'PATCH', '/me', { name: '', phone: '1' }, 422); await both('a', 'PATCH', '/me', { name: 'Пётр', phone: '+7 000 222-33-44', webconf_id: 'ЧУЖОЙ' }); await both('b', 'PATCH', '/me', { name: 'Олег', phone: '+7 000 222-33-44', webconf_id: 'WC-9' });
  await both('a', 'PUT', '/me/edo', { operator: '', id: 'X' }, 422); await both('a', 'PUT', '/me/edo', { operator: 'Кто-то', id: 'не то' }, 422); await both('a', 'PUT', '/me/edo', { operator: 'Диадок', id: ' DEMO-1 ' }); assert.deepEqual(plainOf((await both('a', 'GET', '/me')).company.edo), { operator: 'Диадок', id: 'DEMO-1' });
  for (const email of ['', 'криво', 'client@demo.ru', 'manager@demo.ru']) await both('a', 'POST', '/me/email', { email }, email.includes('@') ? 200 : 422); await both('a', 'POST', '/me/email/code', { email: 'client@demo.ru', code: '111111' }, 422);
  const cart = async (who, n = 3, sku) => { const { items } = (await demo.handle('GET', '/catalog', undefined, tok[who][1])).data; return items.filter(i => !sku || sku.includes(i.sku)).slice(0, n).map((i, k) => ({ sku: i.sku, qty: k + 1, price: i.price })); };
  await both('a', 'POST', '/orders', { key: key(1), items: [] }, 403); await both('a', 'POST', '/orders', { key: 'мало' }, 422);
  // цены на каждом уровне
  for (const x of [{ status: 'nope' }, { tier: 'vip' }, { discount: 100 }, { discount: '5' }]) await both('manager', 'PATCH', `/admin/companies/${a}`, x, 422);
  await both('manager', 'PATCH', '/admin/companies/999', {}, 404); await both('client', 'PATCH', `/admin/companies/${a}`, {}, 403);
  const price = async sku => (await both('a', 'GET', '/catalog')).items.find(i => i.sku === sku).price, P = st.products.find(p => p.sku === 'DTM-MC');
  assert.deepEqual(P.effective, { base: 700000, installer: 630000, integrator: 595000, dealer: 500000, partner: 490000 }); assert.equal(P.price_installer, null);
  for (const tier of ['base', 'installer', 'integrator', 'dealer', 'partner']) { await both('manager', 'PATCH', `/admin/companies/${a}`, { status: 'approved', tier }); assert.equal(await price('DTM-MC'), P.effective[tier]); assert.equal(await price('ASN-BG24-M2'), null); }
  await both('manager', 'PATCH', `/admin/companies/${a}`, { tier: 'partner', discount: 33.3, note: ' Проверено\r\nтри \t строки\n' }); assert.equal(await price('DTM-MC'), Math.round(P.price_base * .667));
  await both('manager', 'PUT', `/admin/companies/${a}/prices/DTM-MC`, { price: 123456 }); assert.equal(await price('DTM-MC'), 123456);
  await both('manager', 'PUT', `/admin/companies/${a}/prices/ASN-BG24-M2`, { price: 777700 }); await both('manager', 'PUT', `/admin/companies/${a}/prices/ASN-BG24-M2`, { price: null }); assert.equal(await price('ASN-BG24-M2'), null);
  for (const [x, s] of [['DTM-MC', { price: 0 }], ['DTM-MC', { price: 1.5 }]]) await both('manager', 'PUT', `/admin/companies/${a}/prices/${x}`, s, 422); await both('manager', 'PUT', `/admin/companies/${a}/prices/NOPE`, { price: 5 }, 404);
  await both('manager', 'PATCH', `/admin/companies/${c}`, { status: 'approved', tier: 'dealer' }); await states();

  // заказ
  const items = await cart('a', 9, ['DTM-MC', 'DTM-MB', 'ASN-BG24-M2']);
  assert.equal((await both('a', 'POST', '/orders', { key: key(1), items }, 409)).need, 'requisites');
  const req = demo.requisites(ok[0]); await both('a', 'PUT', '/me/requisites', {}, 422);
  for (const [k, v] of Object.entries({ kpp: '1', ogrn: req.ogrn.slice(0, -1) + (9 - req.ogrn.at(-1)), legal_address: 'коротко', bank: '', bik: '144525225', account: req.account.slice(0, -1) + '1', corr_account: req.corr_account.slice(0, -1) + '1' })) assert.deepEqual(Object.keys((await both('a', 'PUT', '/me/requisites', { ...req, [k]: v }, 422)).fields), [k]);
  await both('a', 'PUT', '/me/requisites', req); await both('c', 'PUT', '/me/requisites', { ...demo.requisites(ip), kpp: 'лишний' }); await both('c', 'PUT', '/me/requisites', req, 422);
  await both('a', 'POST', '/orders', { key: key(1) }, 422);
  for (const [bad, need, s] of [[{ sku: 'DTM-L1' }, 'cart', 409], [{ sku: 'NOPE' }, 'cart', 409], [{ qty: 0 }, undefined, 422], [{ qty: 1.5 }, undefined, 422], [{ price: 1 }, 'prices', 409]]) assert.equal((await both('a', 'POST', '/orders', { key: key(1), items: [{ ...items[0], ...bad }] }, s)).need, need);
  await both('a', 'POST', '/orders', { key: key(1), items: [items[0], items[0]] }, 422); await both('a', 'POST', '/orders', { key: key(1), items: [null] }, 409);
  const { order } = await both('a', 'POST', '/orders', { key: key(1), items, comment: ' Срочно\r\n\u0001EMEA ' }); assert.equal(order.total, null); assert.equal(order.comment, 'Срочно\n EMEA'); assert.equal(order.payment_status, 'unpaid'); assert.equal(order.tracking, null);
  assert.equal((await both('a', 'POST', '/orders', { key: key(1), items: [] })).order.id, order.id);   // повтор с тем же ключом
  await both('c', 'POST', '/orders', { key: key(1), items: await cart('c', 2) }); await both('manager', 'POST', '/orders', { key: key(1) }, 403); await states();

  // статусы и счёт
  const O = `/admin/orders/${order.id}`; await both('manager', 'PATCH', '/admin/orders/999', {}, 404); await both('manager', 'PATCH', O, { status: 'lost' }, 422); await both('manager', 'PATCH', O, { status: 'invoiced' }, 409);
  await both('manager', 'PATCH', O, { prices: { 'DTM-MC': 999999, 'ASN-BG24-M2': -1 } }, 422);   // всё или ничего
  await both('manager', 'PATCH', O, { prices: { 'ASN-BG24-M2': 500000, NOPE: 5 } }, 422); await both('manager', 'PATCH', O, { prices: 5 }, 422); await both('manager', 'PATCH', O, { prices: { 'ASN-BG24-M2': 500000 }, status: 'processing', external_id: 'Док-1' }); await both('manager', 'PATCH', O, { external_id: 5 }, 422);
  await both('manager', 'PUT', O + '/invoice', new Blob(['не pdf']), 422); await both('manager', 'PUT', O + '/invoice', undefined, 422); await both('a', 'PUT', O + '/invoice', pdf(), 403); await both('manager', 'GET', O + '/invoice', undefined, 404);
  await both('manager', 'PUT', O + '/invoice?number=' + encodeURIComponent('Т-15'), pdf()); await both('a', 'GET', `/orders/${order.id}/invoice`); await both('c', 'GET', `/orders/${order.id}/invoice`, undefined, 404);
  await both('manager', 'PUT', O + '/invoice', pdf('новый')); await both('manager', 'GET', O + '/invoice'); await both('manager', 'PATCH', O, { prices: { 'DTM-MC': 5 } }, 409);
  for (const x of [{ carrier: 'СДЭК' }, { carrier: 'СДЭК', number: '1', url: 'javascript:alert(1)' }, 'да', false]) await both('manager', 'PATCH', O, { tracking: x }, 422);
  for (const status of ['paid', 'paid', 'assembling', 'shipped']) await both('manager', 'PATCH', O, { status }); const mine = (await both('a', 'GET', '/orders')).orders[0]; assert.deepEqual(mine.events.map(e => e.status), ['new', 'processing', 'invoiced', 'paid', 'assembling', 'shipped']); assert.ok(mine.total > 0); assert.equal(mine.payment_status, 'paid');
  await both('manager', 'PATCH', O, { tracking: { carrier: ' СДЭК ', number: '10-20', url: 'https://track.test/10-20' } }); await both('manager', 'PATCH', O, { tracking: { carrier: 'ПЭК', number: '7' } }); assert.deepEqual((await both('a', 'GET', '/orders')).orders[0].tracking, { carrier: 'ПЭК', number: '7', url: null }); await both('manager', 'PATCH', O, { tracking: null });
  // отгрузили с отсрочкой, оплату отметили потом
  await both('manager', 'PATCH', '/admin/orders/6', { status: 'shipped' }); await both('manager', 'PATCH', '/admin/orders/6', { payment_status: 'half' }, 422); await both('manager', 'PATCH', '/admin/orders/6', { payment_status: 'paid' }); await both('manager', 'PATCH', '/admin/orders/6', { payment_status: 'paid' }); await both('manager', 'PATCH', '/admin/orders/6', { payment_status: 'unpaid' }); await states();
  await both('manager', 'PATCH', '/admin/orders/7', { status: 'cancelled' }); await both('manager', 'PUT', '/admin/orders/7/invoice', pdf(), 409); await both('manager', 'PATCH', '/admin/orders/7', { status: 'new' });

  // объединение и ID WebConfigurator
  await both('manager', 'POST', `/admin/companies/${b}/webconf`, {}, 409); await both('manager', 'PATCH', `/admin/companies/${b}`, { webconf_id: '' }); await both('manager', 'POST', `/admin/companies/${b}/webconf`, {}); await both('manager', 'PATCH', `/admin/companies/${b}`, { webconf_id: 'WC-10', status: 'approved', note: 'Второй' });
  await both('b', 'PUT', '/me/requisites', req); await both('b', 'POST', '/orders', { key: key(1), items: await cart('b', 1) });
  await both('manager', 'POST', `/admin/companies/${b}/merge`, { into: c }, 422); await both('manager', 'POST', `/admin/companies/${b}/merge`, { into: b }, 422); await both('manager', 'POST', `/admin/companies/${b}/merge`, { into: String(a) }, 404); await both('manager', 'POST', `/admin/companies/${b}/merge`, {}, 404);
  await both('manager', 'POST', `/admin/companies/${b}/merge`, { into: a }); assert.equal((await both('b', 'GET', '/me')).company.id, a); assert.equal((await both('b', 'GET', '/orders')).orders.length, 2); await states();
  await both('manager', 'PATCH', `/admin/companies/${a}`, { status: 'blocked' }); await both('a', 'POST', '/orders', { key: key(9), items }, 403); await both('a', 'GET', `/orders/${order.id}/invoice`, undefined, 403); assert.ok((await both('a', 'GET', '/orders')).orders.every(o => o.prices_hidden && o.total === null)); await states();

  // перенос ID WebConfigurator и реквизитов при объединении
  await both('none', 'POST', '/register', reg('d@demo.test', ip)); await code('d', 'd@demo.test'); const d = (await both('d', 'GET', '/me')).company.id; await both('manager', 'PATCH', `/admin/companies/${d}`, { status: 'approved' }); await both('manager', 'POST', `/admin/companies/${c}/merge`, { into: d });
  const md = (await both('d', 'GET', '/me')).company; assert.equal(md.webconf_id, 'WC-7'); assert.ok(md.requisites_ok); await states();

  // товары и загрузка прайса
  await both('manager', 'PATCH', '/admin/products/DTM-MB', { price_base: 111100, external_1c_id: 'guid-1', active: false }); await both('manager', 'PATCH', '/admin/products/DTM-MC', { external_1c_id: 'guid-1' }, 409); await both('manager', 'PATCH', '/admin/products/DTM-MC', { external_1c_id: 5 }, 422); await both('manager', 'PATCH', '/admin/products/DTM-MC', { price_dealer: 'дорого' }, 422); await both('manager', 'PATCH', '/admin/products/NOPE', {}, 404);
  await both('manager', 'POST', '/admin/prices', {}, 422); await both('manager', 'POST', '/admin/prices', { rows: [{ sku: 'DTM-SA', price_base: 1000 }, { sku: 'DTM-SB', price_base: -5 }] }, 422);
  const list = { rows: [{ sku: 'DTM-SA', price_base: 200000, price_dealer: '', active: true }, { sku: 'ASN-BG24-M2', price_partner: 300000 }, { sku: 'Нет такого' }, null] }, was = await both('manager', 'GET', '/admin/state');
  const dry = await both('manager', 'POST', '/admin/prices', { ...list, dry: true }); assert.deepEqual(dry, { updated: 2, unknown: ['Нет такого', ''], changes: [{ sku: 'DTM-SA', name: 'DTM SA', tier: 'base', from: 500000, to: 200000 }, { sku: 'ASN-BG24-M2', name: 'АСН БГ24-АСН-М2', tier: 'partner', from: null, to: 300000 }] });
  assert.deepEqual(await both('manager', 'GET', '/admin/state'), was); assert.deepEqual(await both('manager', 'POST', '/admin/prices', list), dry);
  await both('manager', 'POST', '/admin/prices', { rows: [{ sku: 'DTM-MB', external_1c_id: 'guid-2' }, { sku: 'DTM-MC', external_1c_id: 'guid-1' }] }); await both('manager', 'POST', '/admin/prices', { rows: [{ sku: 'DTM-MB', external_1c_id: 'guid-1' }, { sku: 'DTM-MC', external_1c_id: 'guid-2' }] });   // обмен
  await both('manager', 'PATCH', '/admin/products/DTM-L1', { active: true });

  // цены категории и формулы
  const bulk = o => ({ categories: ['dtm:M', 'dta'], tiers: ['base', 'dealer'], percent: 7.5, round_to: 5000, ...o });
  for (const x of [{ categories: [] }, { categories: ['dtm:Q'] }, { tiers: ['vip'] }, { percent: -100 }, { percent: '5' }, { round_to: 1 }]) await both('manager', 'POST', '/admin/prices/bulk', bulk(x), 422);
  const plan = await both('manager', 'POST', '/admin/prices/bulk', bulk({ dry: true })); assert.ok(plan.changes.length > 9 && plan.changes.every(x => x.to % 5000 === 0)); await states(); assert.deepEqual(await both('manager', 'POST', '/admin/prices/bulk', bulk()), plan); await states();
  const rule = o => ({ category: 'dta', tier: 'dealer', percent: -25, round_to: 100, ...o });
  for (const x of [undefined, [rule({ tier: 'base' })], [rule({ category: 'x' })], [rule({ percent: 501 })], [rule({ round_to: 7 })], [rule(), rule()], [null]]) await both('manager', 'PUT', '/admin/rules', { rules: x }, 422);
  await both('manager', 'PUT', '/admin/rules', { rules: [rule({ percent: -99, round_to: 10000 }), rule({ category: 'special', tier: 'installer', percent: 10.5 }), rule({ category: 'dtm:M', tier: 'installer', percent: -12.5 })] }); await states();

  // карточки
  const cards = await both('manager', 'GET', '/admin/cards'); assert.equal(cards.dtm.rows.length, 30); assert.equal(cards.dta.rows.length, 10); assert.equal(cards.special.cards.length, 2); await both('client', 'GET', '/admin/cards', undefined, 403);
  const vals = n => ['Любое', 'Проверочная модель', ...Array(n - 2).fill('')], C = '/admin/cards', mk = o => ({ kind: 'dtm', name: 'DTM MT', values: vals(30), ...o });
  for (const [x, st] of [[{ kind: 'x' }, 422], [{ name: 'MT' }, 422], [{ name: 'dtm mb' }, 422], [{ name: 'DTM mb' }, 409], [{ values: vals(29) }, 422], [{ values: Array(30).fill('') }, 422], [{ values: vals(30).with(5, 'я'.repeat(301)) }, 422], [{ sku: 'ж' }, 422], [{ sku: 'DTM-MB' }, 409], [{ id: 'dtm-mb' }, 409], [{ id: 'mt' }, 422], [{ series: '7' }, 422], [{ status: 'support' }, 422], [{ status: 'support', replacement: 'dtm-l1' }, 422], [{ status: 'x' }, 422]]) await both('manager', 'POST', C, mk(x), st);
  const mt = (await both('manager', 'POST', C, mk({ name: ' DTM   MT ' }))).card; assert.equal(mt.id, 'dtm-mt'); assert.equal(mt.sku, 'DTM-MT'); assert.equal(mt.series, 'M'); assert.equal(mt.values[0], 'Актуальная'); assert.equal(mt.values[5], '—');
  await both('manager', 'POST', C, mk({ name: 'DTM X9', sku: 'x9.a', status: 'archive', replacement: 'dtm-mt' })); await both('manager', 'POST', C, { kind: 'dta', name: 'ДУТ Новый', values: vals(10) });
  const sp = { title: 'Проект', name: 'Полное имя', text: 'Описание', tags: ['Один', ''], cert: ['Документ', '№ 1'], docs: 'https://docs.test/' };
  for (const x of [undefined, { ...sp, title: '' }, { ...sp, docs: 'ftp://x' }, { ...sp, cert: ['Один'] }, { ...sp, tags: 'x' }]) await both('manager', 'POST', C, { kind: 'special', name: 'Новый проект', special: x }, 422);
  await both('manager', 'POST', C, { kind: 'special', name: 'Новый проект', special: sp }); await both('manager', 'PATCH', C + '/novyy-proekt', { special: { cert: ['', ''], badge: 'Новое' } }); await states();
  await both('manager', 'PATCH', C + '/nope', {}, 404); await both('manager', 'PATCH', C + '/dtm-mt', { name: 'DTM MB' }, 409); await both('manager', 'PATCH', C + '/dtm-mt', { sort: 1.5 }, 422); await both('manager', 'PATCH', C + '/dtm-mt', { name: 'DTM MT2', series: 'm', sort: 5, values: vals(30).with(3, 'Диапазон'), sku: 'ИНОЙ' });
  assert.deepEqual((await both('manager', 'PATCH', C + '/dtm-mt', { status: 'support', replacement: 'dtm-mb' }, 409)).used_by, [{ id: 'dtm-x9', name: 'DTM X9' }]);
  await both('manager', 'PATCH', C + '/dtm-x9', { replacement: 'dtm-x9' }, 422); await both('manager', 'PATCH', C + '/dtm-x9', { replacement: 'dtm-mb' }); await both('manager', 'PATCH', C + '/dtm-mt', { status: 'support' }, 422);
  const sup = (await both('manager', 'PATCH', C + '/dtm-mt', { status: 'support', replacement: 'dtm-mc' })).card; assert.equal(sup.values[0], 'На поддержке'); let st2 = await both('manager', 'GET', '/admin/state'); assert.equal(st2.products.find(p => p.sku === 'DTM-MT').active, 0); assert.equal(st2.products.find(p => p.sku === 'DTM-MT').status, 'support'); assert.equal(st2.publish.dirty, true); await states();
  await both('manager', 'PATCH', C + '/dtm-mt', { status: 'archive' }); await both('manager', 'PATCH', C + '/dtm-mt', { status: 'active' }); await both('manager', 'PATCH', C + '/dta-bcs', { status: 'support' }); await both('manager', 'PATCH', C + '/asn', { status: 'archive', replacement: 'uveos' });
  assert.deepEqual((await both('manager', 'GET', C)).dtm.cards.filter(c => /dtm-(mt|x9)/.test(c.id)).map(c => c.status), ['active', 'archive']); await states();

  // Excel: книга одинаковая до последней части, ответы на загрузку тоже
  const X = C + '.xlsx', I = C + '/import', parts = b => { const z = readBook(b).zip; return new Map(z.names.map(n => [n, z.get(n)])); }, blob = b => new Blob([b]);
  const get = async () => { const [a, b] = [await real.handle('GET', X, undefined, tok.manager[0]), await demo.handle('GET', X, undefined, tok.manager[1])].map(r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; }); assert.equal(b.type, a.type); const [x, y] = [Buffer.from(await a.arrayBuffer()), Buffer.from(await b.arrayBuffer())]; assert.deepEqual(parts(y), parts(x)); seen.add('GET ' + X); return y; };
  const load = async (b, st = 200, bad = 422) => { const d = await both('manager', 'POST', I + '?dry=1', b && blob(b), st); await both('manager', 'POST', I, b && blob(b), st === 200 && d.errors.length ? bad : st); return d; };
  const tweak = (buf, n, fn) => { const e = editBook(buf), s = e.book.sheets[n], rows = Array.from(e.book.sheet(s).rows, r => Array.from(r, c => ({ v: c?.v ?? '', s: c?.s ?? 0 }))); fn(rows, name => rows[0].findIndex(c => c.v.startsWith(name))); e.put(s, { cols: rows[0].map(() => 20), rows: rows.map(cells => ({ ht: 20, cells })) }); return e.save(); };
  const none = { changes: [], added: [], errors: [], warnings: [] }, own = await get(); assert.deepEqual(await load(own), none); await load(bin('../../data/DuoTEC_Data_Standard_2026.xlsx'));
  const edited = tweak(tweak(tweak(own, 0, (r, at) => { r[3][at('DTM MB')].v = 'DuoTec 5G & <LTE> 😀'; const mc = at('DTM MC'); r.forEach((x, i) => x.push({ v: i ? x[mc].v : 'DTM NEW (N-серия)', s: x[mc].s })); }), 3, (r, at) => { r[1][at('DTM C4')].v = 'Актуальная'; }), 1, (r, at) => { r[4][at('DTA BWS')].v = ''; });
  const before = await both('manager', 'GET', C), seenX = await both('manager', 'POST', I + '?dry=1', blob(edited)); assert.deepEqual(await both('manager', 'GET', C), before);   // пробный прогон ничего не пишет
  assert.equal(seenX.changes.length, 3); assert.deepEqual(seenX.added, [{ id: 'dtm-new', name: 'DTM NEW', kind: 'dtm' }]); assert.deepEqual(await both('manager', 'POST', I, blob(edited)), seenX);
  const now = (await both('manager', 'GET', C)).dtm.cards; assert.equal(now.find(c => c.id === 'dtm-mb').values[2], 'DuoTEC 5G & <LTE> 😀'); assert.equal(now.find(c => c.id === 'dtm-new').series, 'N'); await states(); assert.deepEqual(await load(await get()), none);
  // ошибки в книге: адрес занят другой карточкой, статус, формула, лишний параметр
  await both('manager', 'PATCH', C + '/dtm-new', { name: 'DTM Иное' }, 422); await both('manager', 'PATCH', C + '/dtm-new', { name: 'DTM OTHER' });
  assert.match((await load(edited, 200, 409)).errors[0], /занят/); assert.match((await load(tweak(own, 0, r => { r[1][4].v = 'Скоро'; r[7][5].v = 'x'.repeat(301); }))).errors.join(), /непонятен.*длиннее/); assert.match((await load(tweak(own, 0, r => { r[5][2].v = 'Свой'; }))).errors[0], /«Свой» нет/);
  const part = (n, fn) => { const m = parts(own); m.set(n, Buffer.from(fn(String(m.get(n))))); return zip(m); }, S1 = 'xl/worksheets/sheet1.xml';
  assert.match((await load(part(S1, s => s.replace(/<c r="D5"[^>]*?(\/>|>.*?<\/c>)/, '<c r="D5"><f>1+1</f><v>2</v></c>')))).errors[0], /D5: формула/); assert.equal((await load(part('xl/workbook.xml', s => s.replace(/<sheet [^>]*2_Модули_DTA[^>]*\/>/, '')))).warnings.length, 1);
  // негодные файлы
  const xls = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600)]), bomb = part(S1, () => ' '.repeat(100 << 20)), at = bomb.indexOf(Buffer.from(S1), bomb.length - 3000) - 46, liar = Buffer.from(bomb); liar.writeUInt32LE(1000, at + 24);
  for (const [b, re] of [[undefined, /не файл Excel/], [Buffer.from('%PDF-1.4'), /не файл Excel/], [xls, /старый формат \.xls/], [zip(new Map([['a.xml', Buffer.from('<a/>')]])), /не книга Excel/], [own.subarray(0, own.length - 200), /повреждён/], [bomb, /слишком большой/], [liar, /слишком большой/]]) assert.match((await load(b, 422)).error, re);
  for (let i = 0, x = 1; i < 60; i++) { const b = Buffer.from(own); for (let j = 0; j < 3; j++) { x = x * 48271 % 2147483647; b[i % 3 ? b.length - 1 - x % 2500 : x % b.length] = x & 255; } const [p, q] = [await real.handle('POST', I + '?dry=1', blob(b), tok.manager[0]), await demo.handle('POST', I + '?dry=1', blob(b), tok.manager[1])]; assert.deepEqual(norm(await plain(q)), norm(p), `порча ${i}`); }
  for (const [m, p] of [['GET', X], ['POST', I]]) { await both('a', m, p, undefined, 403); await both('none', m, p, undefined, 401); }
  // сотрудники
  const T = '/admin/staff'; await both('manager', 'GET', T); for (const who of ['sales', 'editor', 'author', 'client']) await both(who, 'GET', T, undefined, 403);
  for (const [e, x, st] of [['плохо', { name: 'А', role: 'author' }, 422], ['n@demo.test', {}, 422], ['n@demo.test', { name: 'Новый', role: 'x' }, 422], ['manager@demo.ru', { active: false }, 409], ['manager@demo.ru', { role: 'editor' }, 409]]) await both('manager', 'PUT', `${T}/${encodeURIComponent(e)}`, x, st);
  await both('manager', 'PUT', `${T}/n@demo.test`, { name: 'Новый', role: 'editor' }); await login('n', 'n@demo.test'); await both('n', 'GET', '/admin/state'); await both('manager', 'PUT', `${T}/n@demo.test`, { role: 'author' }); await both('n', 'POST', '/admin/cards/import', undefined, 403); await both('manager', 'PUT', `${T}/n@demo.test`, { active: false }); await both('n', 'GET', '/admin/state', undefined, 401); await both('none', 'POST', '/login', { login: 'n@demo.test' }); await code('n', 'n@demo.test'); await both('n', 'GET', '/admin/state', undefined, 403); delete tok.n;

  // таблица, история, согласование
  const H = '/admin/history', Q = '/admin/proposals', rev = async id => (await both('author', 'GET', C)).dtm.cards.find(c => c.id === id), sa = await rev('dtm-sa'), send = (who, changes, st, o) => both(who, 'PATCH', C, { changes, ...o }, st);
  assert.equal((await both('editor', 'GET', Q)).proposals.length, 1); assert.equal((await both('sales', 'GET', Q)).proposals.length, 0); await both('author', 'GET', H + '?limit=3'); await both('author', 'GET', H + '?limit=0', undefined, 422);
  await send('editor', [{ id: 'dtm-sa', rev: sa.rev, cells: { 5: 'BLE 9', 6: 'есть' }, short: 'Кратко', about: 'Абзац\r\n\r\n\r\n• пункт' }], 200, { note: 'проба' }); await send('manager', [{ id: 'dtm-sa', rev: sa.rev, cells: { 5: 'BLE 8' } }], 409); await send('manager', [{ id: 'dtm-sa', rev: sa.rev, cells: { 5: 'BLE 8' } }], 200, { force: true });
  await send('editor', [{ id: 'dtm-sa', rev: sa.rev, cells: { 0: 'x', 1: '', 44: 'x' }, name: 'нет', status: 'x', short: 'я'.repeat(161), photos: [{ id: 'нет' }] }, { id: 'нет', rev: 1 }], 422); await send('editor', [], 422); await send('editor', [{ id: 'dtm-sa', name: 'DTM' }], 422); await send('sales', [{ id: 'dtm-sa', rev: sa.rev, sort: 3 }], 200); await send('client', [], 403);
  const pr = (await send('author', [{ id: 'dtm-sa', rev: (await rev('dtm-sa')).rev, cells: { 7: 'Любые' } }, { id: 'dtm-sb', rev: (await rev('dtm-sb')).rev, sort: 777 }], 200, { note: 'Пояснение' })).proposal; await both('author', 'POST', C, { kind: 'dta', name: 'DTA ZZ', values: vals(10) }); await both('author', 'PATCH', C + '/dtm-sb', { series: 'Z' }); await states();
  await both('author', 'POST', `${Q}/${pr.id}/accept`, {}, 403); await both('editor', 'POST', `${Q}/${pr.id}/withdraw`, {}, 403); await both('sales', 'POST', `${Q}/${pr.id}/withdraw`, {}, 404); await send('editor', [{ id: 'dtm-sa', rev: 1, cells: { 7: 'Свои' } }], 200, { force: true }); await both('editor', 'GET', Q);
  await both('editor', 'POST', `${Q}/${pr.id}/accept`, { only: [5] }, 422); await both('editor', 'POST', `${Q}/${pr.id}/accept`, { only: [1], answer: 'Часть' }); await both('editor', 'POST', `${Q}/${pr.id}/accept`, {}, 409); await both('editor', 'POST', `${Q}/${pr.id + 1}/accept`, {}); await both('editor', 'POST', `${Q}/${pr.id + 2}/reject`, {}, 422); await both('editor', 'POST', `${Q}/${pr.id + 2}/reject`, { answer: 'Нет' }); await both('author', 'GET', Q + '?state=all'); await both('author', 'GET', Q + '?state=x', undefined, 422);
  await both('author', 'POST', `${Q}/1/withdraw`); const top = (await both('editor', 'GET', H + '?card=dtm-sa')).rows; await both('editor', 'POST', `${H}/${top.at(-1).id}/undo`, {}, 409); await both('editor', 'POST', `${H}/${top.at(-1).id}/undo`, { force: true }); await both('author', 'POST', `${H}/${top[0].id}/undo`, {}, 403); await both('editor', 'POST', `${H}/9999/undo`, {}, 404); await both('editor', 'GET', `${H}?limit=20&before=${top[0].id}`); await states();

  // интеграции, счёт магазина, ЭДО, журнал
  const G = '/admin/integrations'; for (const who of ['sales', 'editor', 'author']) await both(who, 'GET', G, undefined, 403); const seller = Object.fromEntries(Object.entries(JSON.parse(store.get('dt-demo-state')).settings).filter(([k]) => k.startsWith('seller.')).map(([k, v]) => [k.slice(7), v]));
  await both('manager', 'PATCH', `${G}/seller`, seller); await both('manager', 'GET', G); for (const x of [{ inn: '1' }, { нет: 1 }, { account: '40702810000000001009' }, { payment_days: 0 }]) await both('manager', 'PATCH', `${G}/seller`, x, 422); await both('manager', 'PATCH', `${G}/nope`, {}, 404); await both('manager', 'PATCH', `${G}/mail`, { smtp: 'x' }, 422); await both('manager', 'POST', `${G}/seller/test`, {}); await both('manager', 'PATCH', `${G}/seller`, { vat: null });
  await both('manager', 'PATCH', '/admin/companies/1', { tier: 'dealer' }); made = true; const X1 = '/admin/orders/2'; assert.equal((await both('sales', 'POST', X1 + '/invoice', {}, 409)).need, 'seller'); await both('manager', 'POST', `${G}/seller/test`, {}); await both('manager', 'PATCH', `${G}/seller`, { vat: '22' });
  assert.equal((await both('sales', 'POST', X1 + '/invoice', {})).number, `ДЕМО-${new Date().getUTCFullYear() % 100}-0001`); await both('sales', 'POST', X1 + '/invoice', {}); await both('sales', 'POST', '/admin/orders/3/invoice', { number: 'СВОЙ-1' }); await both('sales', 'POST', X1 + '/invoice', { number: 'СВОЙ-1' }, 409); await both('sales', 'POST', X1 + '/invoice', { number: 5 }, 422); await both('sales', 'GET', X1 + '/invoice'); await both('editor', 'POST', X1 + '/invoice', {}, 403); await both('sales', 'POST', '/admin/orders/7/invoice', {}, 409);
  real.edo(); await both('sales', 'POST', X1 + '/edo', {}); await both('sales', 'POST', X1 + '/edo', {}, 409); await both('sales', 'POST', '/admin/orders/7/edo', {}, 409); await states(); await both('sales', 'POST', X1 + '/invoice', {}); await states();
  for (const q of ['?kind=x', '?limit=0']) await both('sales', 'GET', '/admin/journal' + q, undefined, 422); for (const q of ['', '?kind=mail&limit=20', '?kind=edo']) { const r = await both('sales', 'GET', '/admin/journal' + q); assert.ok(r.rows.length); } await both('editor', 'GET', '/admin/journal', undefined, 403);

  // публикации в демо нет
  { const x = await demo.handle('POST', '/admin/publish', undefined, tok.manager[1]); assert.equal(x.status, 501); assert.match(x.data.error, /В демо/); assert.equal((await demo.handle('POST', '/admin/publish', undefined, tok.a[1])).status, 403); seen.add('POST /admin/publish'); }

  assert.ok(compared > 50, `сравнили отправок: ${compared}`);

  // выход
  await both('client', 'POST', '/logout'); await both('client', 'GET', '/me', undefined, 401); await both('client', 'POST', '/logout', undefined, 401);

  // каждый адрес сервера, кроме /integration, проверен
  // фото: ответы, отказы, карточка и предложение с фото
  await login('client', 'client@demo.ru'); await login('partner', 'partner@demo.ru');
  const pic = (b, type = 'image/webp') => new Blob([b], { type }), UP = '/admin/photos'; { const p = await both('editor', 'POST', UP, pic(IMG.webp)); await both('author', 'POST', UP, pic(IMG.webp)); await both('author', 'POST', UP, pic(IMG.jpg, 'image/jpeg'));
    for (const [b, type, code] of [[IMG.png, 'image/webp', 422], [IMG.png, 'image/png', 415], [IMG.jpg, 'image/webp', 415], [IMG.wide, 'image/webp', 422], [new Uint8Array(1.5 * 2 ** 20 + 1), 'image/webp', 413]]) await both('editor', 'POST', UP, pic(b, type), code);
    await both('client', 'POST', UP, pic(IMG.webp), 403); await both('none', 'GET', '/photos/' + p.id); await both('none', 'GET', '/photos/' + 'f'.repeat(32), undefined, 404); await both('editor', 'PATCH', '/admin/cards/dtm-sa', { photos: [{ id: p.id, alt: ' Спереди ' }] }); await both('author', 'PATCH', '/admin/cards/dtm-sa', { photos: [] }); await both('editor', 'GET', '/admin/cards'); await both('author', 'GET', '/admin/history'); await both('author', 'GET', '/admin/proposals'); }
  // объявления
  const N = '/admin/notices', faces = async () => { for (const who of ['none', 'client', 'partner', 'fresh', 'editor']) await both(who, 'GET', '/notices'); }; await faces(); { const l = await both('editor', 'GET', N); assert.deepEqual(l.notices.map(n => [n.place, n.state]).sort(), [['catalog', 'planned'], ['top', 'live']]); } await both('author', 'GET', N, undefined, 403); await both('client', 'POST', N, {}, 403);
  const a1 = (await both('editor', 'POST', N, { title: ' Для  интеграторов ', audience: 'integrator', place: 'account', enabled: true })).notice, a2 = (await both('sales', 'POST', N, { title: 'Скидка [сколько] %', link: { label: 'Запись', url: 'https://[адрес]' }, to: '2099-01-31T10:00' })).notice; assert.equal(a2.to, '2099-01-31T07:00:00.000Z'); await faces();
  for (const b of [{}, { title: 'x', enabled: 'да' }, { title: 'я'.repeat(81) }, { title: 'x', link: { label: 'a', url: 'javascript:alert(1)' } }, { title: 'x', link: { label: '', url: '/a' } }, { title: 'x', from: '2026-02-01', sort: 1.5 }, { title: 'x', views: 5 }, { title: 'x', place: 'account', audience: 'guests' }, { title: '[x]', enabled: true }]) await both('editor', 'POST', N, b, 422);
  await both('editor', 'PATCH', `${N}/${a2.id}`, { rev: 1, enabled: true }, 422); await both('editor', 'PATCH', `${N}/${a2.id}`, { rev: 1, title: 'Скидка', link: null, enabled: true, audience: 'guests' }); await both('sales', 'PATCH', `${N}/${a2.id}`, { rev: 1, title: 'Поздно' }, 409); await both('sales', 'PATCH', `${N}/${a2.id}`, { title: 'x' }, 422); await both('sales', 'PATCH', `${N}/${a2.id}`, { rev: 2 }); await faces();
  for (const [who, id, kind, code] of [['none', a1.id, 'view'], ['client', a1.id, 'click'], ['editor', a1.id, 'view'], ['none', 999, 'view'], ['none', a1.id, 'x', 422], ['none', 2, 'view']]) await both(who, 'POST', `/notices/${id}/hit`, { kind }, code); await both('editor', 'GET', N); await both('editor', 'DELETE', `${N}/${a1.id}`); await both('editor', 'DELETE', `${N}/${a1.id}`, undefined, 404); await both('sales', 'GET', '/admin/journal?kind=notice'); await faces();
  // журнал обновлений: первые записи у обоих из data/journal.json
  const J = '/admin/news'; assert.equal((await both('none', 'GET', '/news')).news.length, 3); await both('editor', 'GET', J); await both('author', 'GET', J, undefined, 403); await both('client', 'POST', J, {}, 403);
  const j1 = (await both('editor', 'POST', J, { tag: ' Релиз ', date: '2099-01-31', title: ' Две  строки ', text: 'x', link: { label: 'Каталог', url: '/catalog/' }, enabled: true })).item, j2 = (await both('sales', 'POST', J, { title: 'Прошивка [версия]' })).item; assert.equal(j1.date, '31.01.2099'); assert.equal((await both('client', 'GET', '/news')).news[0].id, j1.id);
  for (const b of [{}, { title: 'x', date: '31.02.2026' }, { title: 'x', enabled: true }, { title: 'x', link: { label: 'a', url: 'javascript:alert(1)' } }, { title: 'x', rev: 1 }, { title: 5, tag: 5 }]) await both('editor', 'POST', J, b, 422);
  await both('editor', 'PATCH', `${J}/${j2.id}`, { rev: 1, text: 'x', enabled: true }, 422); await both('sales', 'PATCH', `${J}/${j2.id}`, { rev: 1, title: 'Прошивка', text: 'x', enabled: true }); await both('editor', 'PATCH', `${J}/${j2.id}`, { rev: 1, title: 'y' }, 409); await both('editor', 'DELETE', `${J}/${j2.id}`); await both('editor', 'DELETE', `${J}/${j2.id}`, undefined, 404); await both('editor', 'GET', J); await both('none', 'GET', '/news'); await both('sales', 'GET', '/admin/journal?kind=notice');
  const all = [...file('../app.mjs').matchAll(/ on\('(?!api|exchange)[\w.|]+', '(\w+)', '([^']+)'/g), ...['../notices.mjs', '../news.mjs'].flatMap(f => [...file(f).matchAll(/ on\('[\w.|]+', '(\w+)', '([^']+)'/g)]), ...file('../cards.mjs').matchAll(/ (?:m|on)\((?:'[\w.|]+'|PROPOSE), '(\w+)', '([^']+)'/g)].map(m => `${m[1]} ${m[2].replace(/:\w+/g, ':x')}`); assert.ok(all.length > 20); assert.deepEqual(all.filter(x => !seen.has(x)), []);
});

test('хранилище: порча, другая версия, нехватка места, сброс', { timeout: 60000 }, async () => {
  const START = JSON.parse((await (async () => { const d = loadDemo(); await d.demo.handle('GET', '/health'); return d.store; })()).get('dt-demo-state'));
  const enter = async d => { await d.handle('POST', '/login', { login: 'manager@demo.ru' }); return (await d.handle('POST', '/code', { login: 'manager@demo.ru', code: '000000' })).data.token; };
  for (const bad of ['{', 'null', '[]', '{"v":2}', JSON.stringify({ ...START, v: 1 }), JSON.stringify({ ...START, orders: [null] }), JSON.stringify({ ...START, companies: {} })]) {
    const { demo, store } = loadDemo({ 'dt-demo-state': bad, 'dt-demo-pdf-old': 'x' }), r = await demo.handle('GET', '/catalog', undefined, 'старый ключ'); assert.equal(r.status, 200, bad); assert.equal(r.data.access, 'guest'); assert.ok(!store.has('dt-demo-pdf-old')); assert.equal((await demo.handle('GET', '/admin/state', undefined, await enter(demo))).data.orders.length, 7);
  }
  const pdf = n => new Blob(['%PDF-', 'x'.repeat(n)]);
  // счёт переживает перезагрузку; не поместившийся заменяется демо-листом; данные заказа целы
  for (const [quota, size, same] of [[5e6, 5e4, true], [JSON.stringify(START).length + 9e3, 5e4, false], [100, 5e4, false], [5e6, 3e6, false]]) {
    const { demo, store } = loadDemo({}, quota), t = await enter(demo); assert.equal((await demo.handle('PUT', '/admin/orders/7/invoice?number=7', pdf(size), t)).status, 200);
    assert.equal((await demo.handle('GET', '/admin/orders/7/invoice', undefined, t)).data.size, size + 5);
    if (quota === 100) continue;   // не помещается ничего: всё живёт до перезагрузки
    const r = await loadDemo(Object.fromEntries(store)).demo.handle('GET', '/admin/orders/7/invoice', undefined, t); assert.equal(r.status, 200); assert.equal(r.data.size === size + 5, same); assert.match(await r.data.text(), /^%PDF-/);
  }
  const { demo, store } = loadDemo({ 'dt-demo': '1' }), t = await enter(demo); assert.equal((await demo.handle('PUT', '/admin/orders/7/invoice', pdf(11 << 20), t)).status, 413);
  await demo.handle('PATCH', '/admin/orders/7', { status: 'cancelled' }, t); store.set('dt-demo-cart', '{}'); demo.reset(); assert.deepEqual([...store.keys()], ['dt-demo']); await demo.handle('GET', '/health'); assert.equal(JSON.parse(store.get('dt-demo-state')).orders[6].status, 'new'); assert.equal((await demo.handle('GET', '/admin/state', undefined, t)).status, 401);
  assert.match((await (await demo.handle('POST', '/login', { login: demo.accounts[0][0] }), demo.handle('POST', '/code', { login: demo.accounts[0][0], code: '1' }))).data.error, new RegExp(demo.hint));
});

test('данные сайта: артикулы как в products.json, новая сборка, нет сети', { timeout: 60000 }, async () => {
  const { demo, store } = loadDemo(); await Promise.all([demo.handle('GET', '/health'), demo.handle('POST', '/login', { login: 'manager@demo.ru' }), demo.handle('GET', '/catalog')]);
  const s = JSON.parse(store.get('dt-demo-state')); assert.ok(s.codes['manager@demo.ru']); assert.deepEqual(s.products.map(({ sku, slug, kind, category, series, status, name, active }) => ({ sku, slug, kind, category, ...(series ? { series } : {}), status, name, active: !!active })), products);
  // после пересборки добавляется только новое, правки остаются
  s.site = 'прежняя'; s.cards = s.cards.filter(c => c.id !== 'dtm-mc'); s.products = s.products.filter(p => p.slug !== 'dtm-mc'); s.cards[0].name = 'DTM Правка';
  const d = loadDemo({ 'dt-demo-state': JSON.stringify(s) }); await d.demo.handle('GET', '/health'); const n = JSON.parse(d.store.get('dt-demo-state')); assert.equal(n.cards[0].name, 'DTM Правка'); assert.ok(n.cards.some(c => c.id === 'dtm-mc') && n.products.some(p => p.sku === 'DTM-MC')); assert.equal(n.companies.length, 3);
  const o = loadDemo(); offline.on = true; assert.equal((await o.demo.handle('GET', '/catalog')).status, 503); offline.on = false; assert.equal((await o.demo.handle('GET', '/catalog')).status, 200);
});

test('общий код сервера вставлен в демо', () => assert.equal(file('../../src/shop-demo.js'), pasted(), 'запустите npm run demo'));

test('Excel в демо: нет сети, общий код в server/ и assets/ свежий, запрос во время разбора не теряется', { timeout: 60000 }, async () => {
  const src = file('../../src/excel.mjs'); assert.equal(file('../excel.mjs'), src, 'запустите node tools/build.mjs'); assert.equal(file('../../assets/excel.js'), src.replace('export const excel =', 'window.DTExcel ='), 'запустите node tools/build.mjs');
  const { demo } = loadDemo(); await demo.handle('POST', '/login', { login: 'manager@demo.ru' }); const t = (await demo.handle('POST', '/code', { login: 'manager@demo.ru', code: '000000' })).data.token, go = (m, p, b) => demo.handle(m, '/admin/cards' + p, b, t);
  offline.on = true; assert.equal((await go('GET', '.xlsx')).status, 503); offline.on = false; const f = Buffer.from(await (await go('GET', '.xlsx')).data.arrayBuffer());
  const e = editBook(f), s = e.book.sheets[0], rows = e.book.sheet(s).rows.map(r => r.map(c => ({ v: c.v, s: c.s }))); rows[3][3].v = 'Из Excel'; e.put(s, { cols: rows[0].map(() => 20), rows: rows.map(cells => ({ ht: 20, cells })) });
  const [a, b] = await Promise.all([go('POST', '/import', new Blob([e.save()])), go('PATCH', '/dta-bws', { sort: 7 })]); assert.equal(a.status, 200); assert.equal(b.status, 200);
  const c = (await go('GET', '')).data; assert.ok(c.dtm.cards.some(x => x.values[2] === 'Из Excel')); assert.ok(c.dta.cards.some(x => x.id === 'dta-bws' && x.sort === 7));
});

test('«Поделиться демо»: правки доезжают до другого браузера, чужая разметка и подделка нет', async () => {
  const enter = async (d, login = 'manager@demo.ru') => { await d.handle('POST', '/login', { login }); return (await d.handle('POST', '/code', { login, code: '111111' })).data.token; };
  const a = loadDemo().demo, t = await enter(a), call = async (d, k, m, p, b) => { const r = await d.handle(m, p, b, k); assert.equal(r.status, 200, `${m} ${p}: ${r.data.error}`); return r.data; };
  assert.deepEqual(JSON.parse(JSON.stringify((await a.pack()).d)), { o: {} }, 'без правок передавать нечего');
  const c = (await call(a, t, 'GET', '/admin/cards')).dtm.cards[0];
  await call(a, t, 'PATCH', '/admin/cards', { changes: [{ id: c.id, rev: c.rev, cells: { 2: '4G "новый"' } }] }); await call(a, t, 'PATCH', '/admin/orders/7', { status: 'processing' });
  const n = (await call(a, t, 'GET', '/admin/notices')).notices.length, one = (await call(a, t, 'GET', '/admin/notices')).notices[0]; await call(a, t, 'DELETE', `/admin/notices/${one.id}`);
  const { used, ...x } = await a.pack(), link = await a.zip(JSON.stringify(x)); assert.ok(link.length < 3000, `длина ${link.length}`);
  const b = loadDemo().demo; await b.accept(await b.readShared(link)); const k = await enter(b), s = await call(b, k, 'GET', '/admin/state');
  assert.equal((await call(b, k, 'GET', '/admin/cards')).dtm.cards.find(y => y.id === c.id).values[2], '4G «новый»'); assert.equal(s.orders.find(o => o.id === 7).status, 'processing'); assert.equal((await call(b, k, 'GET', '/admin/notices')).notices.length, n - 1); assert.equal(s.orders.length, 7);

  const evil = { v: x.v, d: JSON.parse('{"o":{"__proto__":{"=":{"bad":1}},"sessions":{"=":[{"token":"чужой","user_id":4,"expires_at":"2999"}]},"companies":{"k":"id","o":{"1":{"o":{"name":{"=":"\\"><img src=x onerror=alert(1)>"}}}}},"notices":{"k":"id","o":{"1":{"o":{"link":{"=":{"label":"x","url":" javascript:alert(1)"}}}}}}}}') };
  const e = loadDemo(), d = e.demo; await d.accept(await d.readShared(await d.zip(JSON.stringify(evil)))); assert.doesNotMatch(e.store.get('dt-demo-state'), /<img|javascript:|чужой/); assert.equal({}.bad, undefined);
  for (const bad of ['abc', await d.zip('{}'), await d.zip('{"v":1,"d":{}}'), await d.zip(' '.repeat(4e6))]) await assert.rejects(d.readShared(bad));
  const was = e.store.get('dt-demo-state'); await assert.rejects(d.accept({ v: x.v, d: { o: { cards: { '=': 5 } } } })); assert.equal(e.store.get('dt-demo-state'), was, 'испорченный файл ничего не меняет');
});
