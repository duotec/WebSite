import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { readFileSync, readdirSync, utimesSync } from 'node:fs';
import { Readable } from 'node:stream';
import { join } from 'node:path';
import { createApp } from '../app.mjs';
import { start, until, listen, PDF, INN2, KEY, SITE, MANAGER } from './helpers.mjs';

const wrong = c => String((+c + 1) % 1e6).padStart(6, '0');

test('код: 5 попыток, одноразовый, устаревает, новый отменяет прежний', async t => {
  const S = await start(t); await S.register('a@a.test'); const email = 'a@a.test', ask = async () => { const n = S.mails.length; await S.ok('POST', '/login', { login: email }); return S.code(email, n); }, enter = code => S.call('POST', '/code', { login: email, code });
  let code = await ask();
  for (let i = 0; i < 5; i++) assert.equal((await enter(wrong(code))).status, 401);
  assert.equal((await enter(code)).status, 401, 'после 5 ошибок верный код не принимается');
  const first = await ask(); code = await ask(); if (first !== code) assert.equal((await enter(first)).status, 401);
  assert.equal((await enter(` ${code.slice(0, 3)} ${code.slice(3)} `)).status, 200); assert.equal((await enter(code)).status, 401);
  code = await ask(); S.db.prepare("UPDATE codes SET expires_at = '2020-01-01'").run(); assert.equal((await enter(code)).status, 401);
  for (const bad of [null, 123456, {}, [], '', undefined]) assert.equal((await enter(bad)).status, 401);
});

test('коды нельзя запрашивать и перебирать без конца, но один IP не закроет вход владельцу', async t => {
  const S = await start(t), ip = '203.0.113.5', email = 'a@a.test'; await S.register(email);
  const st = []; for (let i = 0; i < 8; i++) st.push((await S.call('POST', '/login', { login: email }, { ip })).status);
  assert.deepEqual(st, [200, 200, 200, 200, 200, 429, 429, 429]);
  assert.equal((await S.call('POST', '/login', { login: email })).status, 200, 'с другого адреса войти можно');
  let n = 0; for (let i = 0; i < 20; i++) n += (await S.call('POST', '/login', { login: email })).status === 200; assert.ok(n < 10, 'общий предел на почту есть');
  const tries = []; for (let i = 0; i < 45; i++) tries.push((await S.call('POST', '/code', { login: `x${i}@a.test`, code: '000000' }, { ip })).status); assert.equal(tries.at(-1), 429);
  // у IPv6 считается вся сеть /64
  const v6 = []; for (let i = 1; i < 14; i++) v6.push((await S.call('POST', '/register', S.form(`v${i}@a.test`), { ip: `2001:db8:1:2::${i}` })).status); assert.equal(v6.at(-1), 429);
});

test('X-Forwarded-For: верим только последнему адресу и только за прокси', async t => {
  const hit = async (S, xff) => { const r = []; for (let i = 0; i < 25; i++) r.push((await S.call('POST', '/login', { login: `u${i}@a.test` }, { ip: xff(i) })).status); return r.at(-1); };
  assert.equal(await hit(await start(t), i => `1.1.1.${i}, 9.9.9.9`), 429, 'подделка первого адреса не помогает');
  assert.equal(await hit(await start(t), i => `9.9.9.9, 1.1.1.${i}`), 200);
  assert.equal(await hit(await start(t, { TRUST_PROXY: '' }), i => `1.1.1.${i}`), 429);
});

test('по ответам нельзя узнать, зарегистрирована ли почта или ИНН', async t => {
  const S = await start(t); await S.register('known@a.test');
  const strip = r => [r.status, r.data];
  assert.deepEqual(strip(await S.call('POST', '/login', { login: 'known@a.test' })), strip(await S.call('POST', '/login', { login: 'none@a.test' })));
  const enter = email => S.call('POST', '/code', { login: email, code: 'xxxxxx' }).then(strip);
  assert.deepEqual(await enter('known@a.test'), await enter('none@a.test'));
  assert.deepEqual(strip(await S.call('POST', '/register', S.form('known@a.test'))), strip(await S.call('POST', '/register', S.form('fresh@a.test'))));
  assert.ok(!S.mails.some(m => m.to === 'none@a.test'));
  const token = await S.register('spy@b.test'); const me = JSON.stringify(await S.ok('GET', '/me', undefined, { token })); assert.ok(!/duplicate/.test(me), 'клиент не видит, что ИНН повторяется');
});

test('повторная регистрация на чужую почту не меняет данные компании', async t => {
  const S = await start(t), token = await S.register('a@a.test'); await S.ok('POST', '/register', S.form('a@a.test', { company: 'Чужая', inn: INN2, phone: '+7 999 999-99-99' }));
  const me = await S.ok('GET', '/me', undefined, { token }); assert.equal(me.company.name, 'ООО «Ромашка»'); assert.equal(me.user.phone, '+7 900 000-00-00');
  // без подтверждения почты компания не видна менеджеру и удаляется через сутки
  await S.ok('POST', '/register', S.form('ghost@a.test')); assert.equal((await S.state()).companies.length, 1);
  S.db.prepare("UPDATE companies SET created_at = '2020-01-01' WHERE status = 'unverified'").run(); S.clean(); assert.equal(S.db.prepare("SELECT count(*) n FROM users WHERE email = 'ghost@a.test'").get().n, 0);
});

test('цены не видит никто, кроме проверенной компании', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test'), o = (await S.order(a.token, undefined, { key: 'order-key-0123456789' })).data.order;
  await S.ok('PUT', `/admin/orders/${o.id}/invoice`, PDF, { token: S.manager });
  const noMoney = r => assert.ok(!/75000|150000|100000|85000/.test(r.buf), r.buf.toString());
  for (const status of ['blocked', 'pending']) {
    await S.edit(a.id, { status });
    for (const [m, p, b] of [['GET', '/catalog'], ['GET', '/me'], ['GET', '/orders'], ['GET', `/orders/${o.id}/invoice`], ['POST', '/orders', { key: 'order-key-0123456789', items: [{ sku: 'DTM-MB', qty: 1, price: 1 }] }], ['POST', '/orders', { key: 'order-key-new-0123456', items: [{ sku: 'DTM-MB', qty: 1, price: 1 }] }]]) noMoney(await S.call(m, p, b, { token: a.token }));
    assert.equal((await S.call('GET', `/orders/${o.id}/invoice`, undefined, { token: a.token })).status, 403);
    const [v] = (await S.ok('GET', '/orders', undefined, { token: a.token })).orders; assert.equal(v.total, null); assert.equal(v.prices_hidden, true); assert.equal(v.invoice, null);
  }
  noMoney(await S.call('GET', '/catalog')); noMoney(await S.call('GET', '/catalog', undefined, { token: 'x'.repeat(43) }));
  await S.edit(a.id, { status: 'approved' }); assert.equal((await S.ok('GET', '/orders', undefined, { token: a.token })).orders[0].total, 150000);
});

test('чужие заказы и счета закрыты, роли разделены', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test'), b = await S.client('b@b.test', { inn: INN2 });
  const o = (await S.order(a.token)).data.order; await S.ok('PUT', `/admin/orders/${o.id}/invoice`, PDF, { token: S.manager });
  assert.equal((await S.call('GET', `/orders/${o.id}/invoice`, undefined, { token: b.token })).status, 404);
  const adm = [['GET', '/admin/state'], ['PATCH', `/admin/companies/${b.id}`, { tier: 'dealer' }], ['PUT', `/admin/companies/${b.id}/prices/DTM-MB`, { price: 1 }], ['POST', `/admin/companies/${b.id}/webconf`, {}], ['POST', `/admin/companies/${b.id}/merge`, { into: a.id }], ['PATCH', `/admin/orders/${o.id}`, { status: 'paid' }], ['PUT', `/admin/orders/${o.id}/invoice`, PDF], ['GET', `/admin/orders/${o.id}/invoice`], ['PATCH', '/admin/products/DTM-MB', { price_base: 1 }], ['POST', '/admin/prices', { rows: [] }], ['POST', '/admin/prices/bulk', {}], ['PUT', '/admin/rules', { rules: [] }], ['GET', '/admin/cards.xlsx']];
  for (const [m, p, x] of adm) { assert.equal((await S.call(m, p, x, { token: b.token })).status, 403, p); assert.equal((await S.call(m, p, x)).status, 401, p); assert.equal((await S.call(m, p, x, { key: KEY })).status, 401, p); }
  for (const [m, p, x] of [['GET', '/me'], ['PATCH', '/me', {}], ['PUT', '/me/requisites', {}], ['GET', '/orders'], ['POST', '/orders', {}], ['POST', '/logout', {}]]) assert.equal((await S.call(m, p, x)).status, 401, p);
  for (const [m, p, x] of [['GET', '/integration/orders'], ['PATCH', `/integration/orders/${o.number}`, { status: 'paid' }], ['PUT', `/integration/orders/${o.number}/invoice`, PDF], ['GET', `/integration/orders/${o.number}/invoice`], ['PUT', '/integration/products', { items: [] }]]) { assert.equal((await S.call(m, p, x, { token: S.manager })).status, 401, p); assert.equal((await S.call(m, p, x, { key: KEY + 'x' })).status, 401, p); }
  assert.equal((await S.call('GET', '/me', undefined, { token: S.manager })).status, 403);
});

test('без INTEGRATION_KEY доступ для 1С закрыт совсем', async t => {
  const S = await start(t, { INTEGRATION_KEY: '' }); assert.equal((await S.call('GET', '/integration/orders')).status, 401); assert.equal((await S.call('GET', '/integration/orders', undefined, { headers: { 'X-Api-Key': '' } })).status, 401);
});

test('сессия: выход, срок, в базе нет токенов и кодов', async t => {
  const S = await start(t), token = await S.register('a@a.test'), second = await S.login('a@a.test');
  assert.ok(!JSON.stringify(S.db.prepare('SELECT * FROM sessions').all()).includes(token));
  await S.ok('POST', '/logout', {}, { token }); assert.equal((await S.call('GET', '/me', undefined, { token })).status, 401); await S.ok('GET', '/me', undefined, { token: second });
  S.db.prepare("UPDATE sessions SET expires_at = '2020-01-01'").run(); assert.equal((await S.call('GET', '/me', undefined, { token: second })).status, 401);
  // уволенный менеджер теряет доступ, как только его убрали из настроек
  const m = await S.login(MANAGER); S.cfg.managers.length = 0; assert.equal((await S.call('GET', '/admin/state', undefined, { token: m })).status, 403);
});

test('мусор в запросах даёт понятную ошибку, а не 500', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test'), o = (await S.order(a.token)).data.order;
  const junk = [null, 0, 1, -1, 1.5, 1e400, true, '', 'x', 'toString', '__proto__', [], ['new'], {}, { a: 1 }, [null], '\ud800', '\u0000'];
  const T = { token: a.token }, M = { token: S.manager }, K = { key: KEY };
  const spec = [['POST', '/register', ['inn', 'company', 'city', 'name', 'phone', 'email', 'consent', 'webconf_id'], {}, S.form('z@a.test')], ['POST', '/login', ['login'], {}], ['POST', '/code', ['login', 'code'], {}], ['PATCH', '/me', ['name', 'phone', 'webconf_id'], T], ['PUT', '/me/requisites', ['kpp', 'bik', 'account'], T], ['POST', '/orders', ['key', 'items', 'comment'], T, { key: 'k'.repeat(20), items: [{ sku: 'DTM-MB', qty: 1, price: 75000 }] }],
    ['PATCH', `/admin/companies/${a.id}`, ['status', 'tier', 'discount', 'note', 'webconf_id'], M], ['PUT', `/admin/companies/${a.id}/prices/DTM-MB`, ['price'], M], ['POST', `/admin/companies/${a.id}/merge`, ['into'], M], ['PATCH', `/admin/orders/${o.id}`, ['prices', 'status', 'payment_status', 'tracking', 'external_id'], M], ['PUT', '/admin/rules', ['rules'], M], ['POST', '/admin/prices/bulk', ['categories', 'tiers', 'percent', 'round_to', 'dry'], M, { categories: ['dta'], tiers: ['base'], percent: 0, round_to: 100, dry: true }], ['PATCH', '/admin/products/DTM-MB', ['price_base', 'price_partner', 'external_1c_id', 'active'], M], ['POST', '/admin/prices', ['rows'], M],
    ['PATCH', `/integration/orders/${o.number}`, ['status', 'external_id', 'payment_status', 'tracking'], K], ['PUT', '/integration/products', ['items'], K]];
  for (const [m, p, fields, auth, base = {}] of spec) for (const f of fields) for (const v of junk) { const r = await S.call(m, p, { ...base, [f]: v }, auth); assert.notEqual(r.status, 500, `${m} ${p} ${f}=${JSON.stringify(v)}`); assert.ok(r.data.ok || r.data.error || r.data.order || 'updated' in r.data || r.data.changes); }
  for (const v of junk) assert.notEqual((await S.call('PUT', '/integration/products', { items: [{ sku: 'DTM-MB', external_1c_id: v, base: v }] }, K)).status, 500);
  for (const s of ['{', '[]', '1', 'null', '"x"', '{"a":']) assert.equal((await S.call('POST', '/login', s)).status, 400, s);
  for (const p of ['/admin/companies/%E0%A4%A', '/orders/%/invoice']) assert.ok([400, 404].includes((await S.call('GET', p, undefined, /admin/.test(p) ? M : T)).status));
  for (const p of ['/orders/1%20OR%201=1/invoice', "/orders/'/invoice", '/nope']) assert.equal((await S.call('GET', p, undefined, T)).status, 404);
  const raw = path => new Promise((ok, no) => request(S.base, { path, method: 'GET' }, r => { r.resume(); ok(r.statusCode); }).on('error', no).end()); assert.equal(await raw('//'), 400);
});

test('размер запроса ограничен', async t => {
  const S = await start(t), big = n => Buffer.alloc(n, 32);
  assert.equal((await S.call('POST', '/login', big(200 << 10))).status, 413);
  await S.prices(); const a = await S.client('a@a.test'), o = (await S.order(a.token)).data.order;
  assert.equal((await S.call('PUT', `/admin/orders/${o.id}/invoice`, Buffer.concat([PDF, big(9 << 20)]), { token: S.manager })).status, 200);
  // сервер отвечает, не дожидаясь остатка, поэтому клиент может увидеть и 413, и обрыв
  const r = await S.call('PUT', `/admin/orders/${o.id}/invoice`, Buffer.concat([PDF, big(11 << 20)]), { token: S.manager }).catch(() => ({ status: 413 })); assert.equal(r.status, 413);
  assert.equal((await S.call('GET', '/health')).status, 200);
});

test('CORS: только адрес сайта', async t => {
  const S = await start(t), h = async (method, Origin) => (await fetch(S.base + '/api/catalog', { method, headers: { Origin } })).headers.get('access-control-allow-origin');
  assert.equal(await h('OPTIONS', SITE), SITE); assert.equal(await h('GET', SITE), SITE);
  for (const o of ['https://evil.test', SITE + '.evil.test', 'null', 'http://site.test']) { assert.equal(await h('GET', o), null); assert.equal(await h('OPTIONS', o), null); }
});

test('пока идёт тело запроса, доступ перепроверяется', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test');
  const body = JSON.stringify({ key: 'slow-order-key-12345', items: [{ sku: 'DTM-MB', qty: 1, price: 75000 }] });
  const slow = new Promise((ok, no) => { const q = request(S.base + '/api/orders', { method: 'POST', headers: { Authorization: 'Bearer ' + a.token, 'Content-Length': body.length } }, r => { r.resume(); ok(r.statusCode); }).on('error', no); q.write(body.slice(0, 10)); S.finish = () => q.end(body.slice(10)); });
  await new Promise(r => setTimeout(r, 100)); await S.edit(a.id, { status: 'blocked' }); S.finish(); assert.equal(await slow, 403);
});

test('счета: одновременная загрузка, отменённый заказ, уборка старых файлов', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test'), o = (await S.order(a.token)).data.order, put = b => S.call('PUT', `/admin/orders/${o.id}/invoice`, b, { token: S.manager }), dir = join(S.dir, 'invoices');
  const files = Array.from({ length: 4 }, (_, i) => Buffer.concat([PDF, Buffer.from(String(i))])); for (const r of await Promise.all(files.map(put))) assert.equal(r.status, 200);
  const got = await S.call('GET', `/orders/${o.id}/invoice`, undefined, { token: a.token }); assert.ok(files.some(f => f.equals(got.buf)));
  assert.equal((await S.ok('GET', '/orders', undefined, { token: a.token })).orders[0].events.filter(e => e.status === 'invoiced').length, 1);
  S.clean(); assert.equal(readdirSync(dir).length, 4, 'свежие файлы не трогаем: их может ждать резервная копия');
  for (const f of readdirSync(dir)) utimesSync(join(dir, f), 1, 1); S.clean(); assert.equal(readdirSync(dir).length, 1); assert.deepEqual((await S.call('GET', `/orders/${o.id}/invoice`, undefined, { token: a.token })).buf, got.buf);
  await S.ok('PATCH', `/admin/orders/${o.id}`, { status: 'cancelled' }, { token: S.manager }); assert.equal((await put(PDF)).status, 409);
});

test('поток заказов от одной компании ограничен', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test'), st = []; for (let i = 0; i < 31; i++) st.push((await S.order(a.token)).status); assert.equal(st[29], 200); assert.equal(st[30], 429);
  await until(() => S.db.prepare('SELECT count(*) n FROM outbox').get().n === 0, 'письма ушли');
});

test('вход по телефону: любой вид номера, код уходит на почту', async t => {
  const S = await start(t); await S.register('a@a.test', { phone: '+7 (900) 123-45-67' });
  for (const login of ['8 900 123 45 67', '79001234567', '+7-900-123-45-67']) { const n = S.mails.length; await S.ok('POST', '/login', { login }); const { token } = await S.ok('POST', '/code', { login: '8(900)1234567', code: await S.code('a@a.test', n) }); assert.equal((await S.ok('GET', '/me', undefined, { token })).user.email, 'a@a.test'); }
  // номер у двух человек: непонятно, кому слать, поэтому ответ обычный, а писем нет
  await S.register('b@b.test', { inn: INN2, phone: '89001234567' }); const n = S.mails.length;
  await S.ok('POST', '/login', { login: '+79001234567' }); await S.box.run(); assert.equal(S.mails.length, n);
  for (const login of ['', '123', 'abc1234567', '8900123456789012']) assert.ok((await S.call('POST', '/login', { login })).data.fields.login, login);
});

test('вход по телефону не выдаёт, что номер есть в базе и чей он', async t => {
  const S = await start(t); await S.register('a@a.test', { phone: '+7 900 123-45-67' }); await S.ok('POST', '/register', S.form('ghost@a.test', { phone: '+7 900 765-43-21' }));
  const seen = async login => { const r = []; for (let i = 0; i < 12; i++) { const x = await S.call('POST', '/login', { login }); r.push([x.status, x.data]); } const x = await S.call('POST', '/code', { login, code: 'x' }); return [...r, [x.status, x.data]]; };
  const known = await seen('+7 900 123-45-67'); assert.deepEqual(known, await seen('+7 900 000-11-11')); assert.equal(known[11][0], 429);
  assert.deepEqual(known, await seen('+7 900 765-43-21'), 'неподтверждённая регистрация тоже не видна');
  // предел по телефону исчерпан, но по почте ответ прежний: связь номера и почты не видна. Писем при этом не больше 10 в час
  assert.equal((await S.call('POST', '/login', { login: 'a@a.test' })).status, 200); await S.box.run(); assert.ok(S.mails.filter(m => m.to === 'a@a.test').length <= 10);
});

test('код готовится после ответа, а отказ без кода стоит одной записи, как и неверный код', async t => {
  const S = await start(t); await S.register('a@a.test'); const writes = async (path, b) => { const n = S.db.prepare('SELECT total_changes() n'), was = n.get().n; await S.call('POST', path, b); return n.get().n - was; };
  // запись в базу в той же задаче, что и ответ, видна по времени ответа
  const real = S.db.tx; let busy = false, during = 0; S.db.tx = fn => { if (busy) during++; return real(fn); };
  const { server } = createApp({ db: S.db, cfg: S.cfg, box: S.box }), sent = []; const res = { setHeader() {}, writeHead() { return this; }, end(x) { busy = false; sent.push(x); } };
  const req = Object.assign(Readable.from([Buffer.from('{"login":"a@a.test"}')]), { method: 'POST', url: '/api/login', headers: {}, socket: { remoteAddress: '1.1.1.1' } });
  busy = true; server.emit('request', req, res); await until(() => sent.length, 'ответ'); assert.equal(sent[0], '{"ok":true}'); assert.equal(during, 0); S.db.tx = real;
  await S.code('a@a.test', S.mails.length - 1); await S.box.run();
  assert.equal(await writes('/code', { login: 'a@a.test', code: '-' }), 1); assert.equal(await writes('/code', { login: 'none@a.test', code: '-' }), 1);
});

test('часы сервера перевели назад: 1С всё равно увидит новый заказ', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test'); await S.order(a.token); const soon = new Date(Date.now() + 3600e3).toISOString(); S.db.prepare('UPDATE orders SET updated_at = ?').run(soon);
  // новый запуск на той же базе
  const { server } = createApp({ db: S.db, cfg: S.cfg, box: S.box }), port = await listen(server); t.after(() => { server.closeAllConnections(); server.close(); });
  const send = (m, p, h, b) => fetch(`http://127.0.0.1:${port}/api${p}`, { method: m, headers: h, body: b }).then(r => r.json());
  await send('POST', '/orders', { Authorization: 'Bearer ' + a.token }, JSON.stringify({ key: 'after-restart-0001', items: [{ sku: 'DTM-MB', qty: 1, price: 75000 }] }));
  assert.deepEqual((await send('GET', '/integration/orders?since=' + soon, { 'X-Api-Key': KEY })).orders.map(o => o.number), ['DT-00002']);
});

const source = f => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
test('панель открывается, какая бы отправка ни сломалась', () => {
  const body = /const warnings = \(\) => \{([^]*?)\n\};/.exec(source('manager.js'))[1], kinds = /^const MAX = \{(.*)\};/m.exec(readFileSync(new URL('../outbox.mjs', import.meta.url), 'utf8'))[1].match(/\w+(?=:)/g); assert.ok(kinds.includes('edo'));
  for (const kind of kinds) assert.match(new Function('can', 'D', 'esc', body)(() => true, { problems: [{ kind, n: 2, error: 'HTTP 503' }], services: {} }, x => x), /<li>[^<]+: 2\./, kind);
});

test('CSV сравнения: значение из карточки не станет формулой в Excel', () => {
  const cell = new Function(`return ${/ c = (s => `"\$\{.*?\}"`);/.exec(source('site.js'))[1]}`)();
  for (const s of ['=1+1', '+1', '-1+1', '@SUM(A1)', '\u2060=1+1', '\u00a0=1+1', '\t=1+1']) assert.match(cell(s), /^"'/, JSON.stringify(s));
  assert.equal(cell('до\u00a08 "x"'), '"до 8 ""x"""'); assert.equal(cell('CAN\u2060-\u2060FD'), '"CAN-FD"');
});
