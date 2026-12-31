import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:net';
import { config, hide } from '../config.mjs';
import { start, fake, listen, until, PDF, KEY, SECRET, MANAGER, INN2 } from './helpers.mjs';

// Наступило время повтора
const later = S => { S.db.prepare("UPDATE outbox SET next_at = '2020-01-01'").run(); return S.box.run(); };
const queue = S => S.db.prepare('SELECT * FROM outbox ORDER BY id').all();
const signed = c => assert.equal(c.headers['x-signature'], 'sha256=' + createHmac('sha256', SECRET).update(c.raw).digest('hex'));

test('WebConfigurator: создание компании, сбой, повтор', async t => {
  let up = false; const wc = await fake(t, () => up ? { body: { data: { id: 4521 } } } : { status: 503, body: { error: 'maintenance' } });
  const S = await start(t, { WEBCONF_URL: wc.url + '/companies', WEBCONF_KEY: 'wk', WEBCONF_ID_FIELD: 'data.id' });
  const token = await S.register('a@a.test'), me = async () => (await S.ok('GET', '/me', undefined, { token })).company;
  await until(() => S.errors.length, 'первая неудача'); assert.equal((await me()).webconf_state, 'pending'); assert.match((await S.state()).problems[0].error, /503/);
  up = true; await later(S); assert.equal((await me()).webconf_id, '4521'); assert.equal((await me()).webconf_state, 'created');
  const [x, y] = wc.calls; assert.equal(x.body.inn, '7707083893'); assert.equal(x.headers.authorization, 'Bearer wk');
  assert.equal(x.headers['idempotency-key'], y.headers['idempotency-key'], 'повтор не создаст вторую компанию');
  S.box.sweep(); await S.box.run(); assert.equal(wc.calls.length, 2);
});

test('WebConfigurator: попытки кончились, менеджер запускает заново; указанный ID и повтор ИНН не создают компанию', async t => {
  let body = {}; const wc = await fake(t, () => ({ body })); const S = await start(t, { WEBCONF_URL: wc.url, WEBCONF_KEY: 'wk' });
  await S.register('a@a.test'); await until(() => S.errors.length, 'неудача'); const c = await S.company('a@a.test');
  S.db.prepare('UPDATE outbox SET attempts = 35').run(); await later(S); assert.equal((await S.company('a@a.test')).webconf_state, 'failed');
  body = { id: 'c-9' }; await S.ok('POST', `/admin/companies/${c.id}/webconf`, {}, { token: S.manager }); await until(async () => (await S.company('a@a.test')).webconf_id === 'c-9', 'ID');
  assert.equal((await S.call('POST', `/admin/companies/${c.id}/webconf`, {}, { token: S.manager })).status, 409);
  const n = wc.calls.length; await S.register('b@a.test'); await S.register('c@c.test', { inn: INN2, webconf_id: 'my' }); await S.box.run(); assert.equal(wc.calls.length, n);
  assert.equal((await S.company('b@a.test')).webconf_state, 'duplicate'); assert.equal((await S.company('c@c.test')).webconf_state, 'claimed');
});

test('WebConfigurator: указанный ID привязывается, если ИНН тот же', async t => {
  const db = { good: { company: { tax: 7707083893 } }, alien: { company: { tax: '7736050003' } } }; let up = true;
  const wc = await fake(t, c => !up ? { status: 500 } : db[c.body.id] ? { body: db[c.body.id] } : { status: 404 });
  const S = await start(t, { WEBCONF_CHECK_URL: wc.url + '/check', WEBCONF_KEY: 'wk', WEBCONF_CHECK_INN_FIELD: 'company.tax' }), state = async e => { await S.box.run(); return (await S.company(e)).webconf_state; };
  await S.register('a@a.test', { webconf_id: 'good' }); assert.equal(await state('a@a.test'), 'linked'); assert.deepEqual(wc.calls[0].body, { id: 'good' }); assert.equal(wc.calls[0].headers.authorization, 'Bearer wk');
  await S.register('b@b.test', { inn: INN2, webconf_id: 'alien' }); assert.equal(await state('b@b.test'), 'claimed'); await S.register('c@c.test', { inn: INN2, webconf_id: 'нет такого' }); assert.equal(await state('c@c.test'), 'claimed'); assert.equal(queue(S).length, 0, 'чужой и неизвестный ID не повторяем');
  // ID указан позже, в профиле; во время сбоя проверка ждёт
  up = false; const token = await S.register('d@d.test'); await S.ok('PATCH', '/me', { name: 'Пётр', phone: '+7 900 111-11-11', webconf_id: 'good' }, { token }); assert.equal(await state('d@d.test'), 'claimed'); up = true; await later(S); assert.equal(await state('d@d.test'), 'linked');
});

test('ID, указанные до подключения проверки, проверяются при запуске', async t => {
  const wc = await fake(t, () => ({ body: { inn: '7707083893' } })), S = await start(t); await S.register('a@a.test', { webconf_id: 'x' }); assert.equal((await S.company('a@a.test')).webconf_state, 'claimed');
  Object.assign(S.cfg, { webconfCheckUrl: wc.url, webconfKey: 'k' }); S.box.wake(); await S.box.run(); assert.equal((await S.company('a@a.test')).webconf_state, 'linked');
});

test('компании, которые ждали подключения API, создаются после его появления', async t => {
  const S = await start(t); await S.register('a@a.test'); assert.equal((await S.company('a@a.test')).webconf_state, 'pending');
  const wc = await fake(t, () => ({ body: { id: 7 } })); Object.assign(S.cfg, { webconfUrl: wc.url, webconfKey: 'k' }); S.box.sweep(); S.box.sweep(); await S.box.run();
  assert.equal((await S.company('a@a.test')).webconf_id, '7'); assert.equal(wc.calls.length, 1);
});

test('Telegram: сообщения без персональных данных, токен не попадает в журнал', async t => {
  let up = true; const tg = await fake(t, c => up ? {} : { status: 401, body: { description: 'bad ' + c.url } }); const S = await start(t, { TELEGRAM_BOT_TOKEN: '123:SECRET', TELEGRAM_CHAT_ID: '-100', TELEGRAM_API_BASE: tg.url });
  await S.prices(); const a = await S.client('ivan@a.test'); await S.order(a.token); await S.box.run();
  const all = tg.calls.map(c => c.body.text).join('\n'); assert.equal(tg.calls.length, 2); assert.equal(tg.calls[0].url, '/bot123:SECRET/sendMessage'); assert.equal(tg.calls[0].body.chat_id, '-100');
  assert.match(all, /Новая регистрация/); assert.match(all, /Новый заказ DT-00001.*1 500,00/); assert.ok(!/Петров|\+7|ivan@/.test(all));
  await S.register('ip@b.test', { inn: '500100732259', company: 'ИП Сидоров Пётр' }); await S.box.run(); assert.ok(!/Сидоров/.test(tg.calls.at(-1).body.text));
  up = false; await S.register('c@c.test', { inn: INN2 }); await until(() => S.errors.length, 'ошибка Telegram'); assert.ok(!/SECRET/.test(S.errors.join() + JSON.stringify(await S.state())));
});

test('зависшие Telegram, 1С и WebConfigurator не задерживают коды входа', async t => {
  const hang = await fake(t, () => new Promise(ok => setTimeout(() => ok({}), 2000)));
  const S = await start(t, { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1', TELEGRAM_API_BASE: hang.url, WEBCONF_URL: hang.url, WEBCONF_KEY: 'k', ONEC_WEBHOOK_URL: hang.url, ONEC_WEBHOOK_SECRET: SECRET });
  await S.prices(); const a = await S.client('a@a.test'); await S.order(a.token); await until(() => hang.calls.length >= 3, 'все сервисы заняты');
  const at = Date.now(); await S.login('a@a.test'); assert.ok(Date.now() - at < 1000);
});

// Простейший почтовый сервер
async function smtp(t, delay = 0) {
  const got = [], s = createServer(c => { let data = false, m = ''; c.on('error', () => {}); c.write('220 ok\r\n'); c.on('data', async d => { m += d; if (data) { if (!m.endsWith('\r\n.\r\n')) return; data = false; got.push(m); m = ''; await new Promise(r => setTimeout(r, delay)); c.write('250 ok\r\n'); return; } for (const l of m.split('\r\n').slice(0, -1)) { if (/^RCPT/i.test(l)) got.rcpt = l; if (/^DATA/i.test(l)) { data = true; c.write('354 go\r\n'); } else c.write('250 ok\r\n'); } m = ''; }); });
  const port = await listen(s); t.after(() => s.close()); return { got, url: `smtp://127.0.0.1:${port}?ignoreTLS=true` };
}

test('SMTP: письмо уходит адресату, код обгоняет очередь', async t => {
  const m = await smtp(t, 30), S = await start(t); // менеджер вошёл, теперь письма идут через SMTP
  const { outbox } = await import('../outbox.mjs'); const box = outbox(S.db, { ...S.cfg, smtpUrl: m.url, mailFrom: 'DuoTEC <shop@duotec.test>' }, { log() {}, error: e => S.errors.push(e) });
  for (let i = 0; i < 5; i++) box.add('mail', { to: `n${i}@a.test`, subject: 'Обычное', text: 'x' });
  box.add('mail', { to: 'code@a.test', subject: 'Срочное', text: 'x' }, null, new Date(Date.now() + 6e5).toISOString());
  await until(() => m.got.length === 6, 'письма'); assert.deepEqual(S.errors, []);
  assert.ok(m.got.findIndex(x => /^To: code@a\.test/m.test(x)) <= 1); assert.match(m.got[0], /^From: DuoTEC <shop@duotec\.test>/m); assert.match(m.got.rcpt, /^RCPT TO:<n4@a\.test>/); await box.stop();
});

test('просроченный код не уходит и не остаётся в очереди, новый заменяет старый', async t => {
  const S = await start(t); await S.register('a@a.test'); const { outbox } = await import('../outbox.mjs');
  // почта лежит: порт закрыт
  const errs = [], box = outbox(S.db, { ...S.cfg, smtpUrl: 'smtp://127.0.0.1:1', mailFrom: 'x@x.test' }, { log() {}, error: e => errs.push(e) }), now = Date.now();
  box.add('mail', { to: 'a@a.test', subject: 'код для входа 111111', text: '' }, null, new Date(now + 6e5).toISOString()); await until(() => errs.length, 'сбой почты');
  assert.equal(queue(S).length, 1); await S.login('a@a.test'); assert.ok(!JSON.stringify(queue(S)).includes('111111'));
  box.add('mail', { to: 'a@a.test', subject: 'код для входа 222222', text: '' }, null, new Date(now - 1).toISOString()); await box.run(); assert.equal(queue(S).length, 0);
});

test('1С: события заказа с подписью, после сбоя приходит свежее состояние', async t => {
  let up = true; const one = await fake(t, () => up ? {} : { status: 500 }), S = await start(t, { ONEC_WEBHOOK_URL: one.url + '/hook', ONEC_WEBHOOK_SECRET: SECRET });
  await S.prices(); await S.ok('PATCH', '/admin/products/DTM-MB', { external_1c_id: '00-001' }, { token: S.manager }); const a = await S.client('a@a.test');
  const o = (await S.order(a.token, [{ sku: 'DTM-MB', qty: 2, price: 75000 }, { sku: 'DTM-MC', qty: 1, price: null }])).data.order; await S.box.run();
  const [c] = one.calls; signed(c); assert.equal(c.body.event, 'order.created'); assert.deepEqual(c.body.order.items[0], { sku: 'DTM-MB', external_1c_id: '00-001', name: 'DTM MB', qty: 2, price: 750 }); assert.equal(c.body.order.total, null); assert.equal(c.body.order.buyer.bik, '044525225');
  up = false; await S.ok('PATCH', `/admin/orders/${o.id}`, { prices: { 'DTM-MC': 123450 } }, { token: S.manager }); await until(() => S.errors.length, 'сбой 1С');
  await S.ok('PATCH', `/admin/orders/${o.id}`, { status: 'processing' }, { token: S.manager }); await until(() => S.errors.length === 2, 'второй сбой'); const failedId = one.calls.at(-1).body.event_id;
  up = true; await later(S); const [u, s] = one.calls.slice(-2); [u, s].forEach(signed); assert.deepEqual([u.body.event, s.body.event], ['order.updated', 'order.status']);
  assert.equal(u.body.order.status, 'processing'); assert.equal(u.body.order.total, 2734.5); assert.equal(s.body.event_id, failedId, 'номер события при повторе тот же'); assert.equal(queue(S).length, 0);
});

test('после недели неудач задание остаётся в базе и уходит после перезапуска', async t => {
  let up = false; const one = await fake(t, () => up ? {} : { status: 500 }), S = await start(t, { ONEC_WEBHOOK_URL: one.url, ONEC_WEBHOOK_SECRET: SECRET }); await S.prices(); const a = await S.client('a@a.test'); await S.order(a.token); await until(() => S.errors.length, 'сбой');
  S.db.prepare('UPDATE outbox SET attempts = 35').run(); await later(S); const n = one.calls.length; await later(S); assert.equal(one.calls.length, n); assert.equal((await S.state()).problems[0].kind, 'onec');
  up = true; S.box.wake(); await S.box.run(); assert.equal(queue(S).length, 0);
});

test('API для 1С: заказы, статус, счёт, цены и коды', async t => {
  const one = await fake(t), S = await start(t, { ONEC_WEBHOOK_URL: one.url, ONEC_WEBHOOK_SECRET: SECRET }), K = { key: KEY };
  const up = await S.ok('PUT', '/integration/products', { items: [{ sku: 'DTM-MB', external_1c_id: 'A1', base: 1000, integrator: 850.5, dealer: 750 }, { sku: 'NOPE', base: 1 }] }, K); assert.deepEqual(up, { updated: 1, unknown: ['NOPE'] });
  await S.ok('PUT', '/integration/products', { items: [{ external_1c_id: 'A1', dealer: 740.1 }] }, K); const p = (await S.state()).products.find(x => x.sku === 'DTM-MB'); assert.deepEqual([p.price_base, p.price_integrator, p.price_dealer, p.external_1c_id], [100000, 85050, 74010, 'A1']);
  // ошибка в одной строке отменяет всю загрузку
  assert.equal((await S.call('PUT', '/integration/products', { items: [{ sku: 'DTM-MB', base: 5 }, { sku: 'DTM-MC', external_1c_id: 'A1' }] }, K)).status, 409); assert.equal((await S.state()).products.find(x => x.sku === 'DTM-MB').price_base, 100000);
  const a = await S.client('a@a.test'), o = []; for (let i = 0; i < 3; i++) o.push((await S.order(a.token, [{ sku: 'DTM-MB', qty: 1, price: 74010 }])).data.order);
  let list = (await S.ok('GET', '/integration/orders', undefined, K)).orders; assert.deepEqual(list.map(x => x.number), o.map(x => x.number)); assert.equal(list[0].total, 740.1);
  assert.equal(new Set(list.map(x => x.updated_at)).size, 3, 'метки не повторяются, ни один заказ не потеряется'); const since = list.at(-1).updated_at;
  assert.deepEqual((await S.ok('GET', '/integration/orders?since=' + since, undefined, K)).orders, []); assert.equal((await S.call('GET', '/integration/orders?since=вчера', undefined, K)).status, 422);
  await S.box.run(); const n = one.calls.length, num = o[0].number;
  await S.ok('PATCH', `/integration/orders/${num}`, { external_id: 'guid-1', status: 'processing' }, K); assert.equal((await S.call('PATCH', `/integration/orders/${num}`, { status: 'invoiced' }, K)).status, 409);
  await S.ok('PUT', `/integration/orders/${num}/invoice?number=15`, PDF, K); await S.ok('PATCH', `/integration/orders/${num}`, { status: 'paid' }, K);
  list = (await S.ok('GET', '/integration/orders?since=' + since, undefined, K)).orders; assert.equal(list.length, 1); assert.equal(list[0].external_id, 'guid-1'); assert.equal(list[0].invoice.number, '15'); assert.equal(list[0].invoice.pdf_url, `https://api.test/api/integration/orders/${num}/invoice`); assert.deepEqual((await S.call('GET', new URL(list[0].invoice.pdf_url).pathname.slice(4), undefined, K)).buf, PDF); assert.equal(list[0].status, 'paid'); assert.equal(list[0].payment_status, 'paid');
  assert.equal((await S.call('GET', `/integration/orders/${o[1].number}/invoice`, undefined, K)).status, 404); await S.ok('PATCH', `/integration/orders/${o[1].number}`, { payment_status: 'paid', tracking: { carrier: 'ПЭК', number: 'М-1' } }, K); const two = (await S.ok('GET', '/integration/orders?since=' + list[0].updated_at, undefined, K)).orders[0]; assert.equal(two.payment_status, 'paid'); assert.equal(two.status, 'new'); assert.deepEqual(two.tracking, { carrier: 'ПЭК', number: 'М-1', url: null });
  const mine = (await S.ok('GET', '/orders', undefined, { token: a.token })).orders.at(-1); await until(() => S.mails.find(m => /номер отправления/.test(m.subject)), 'письмо о доставке'); assert.deepEqual(mine.events.map(e => e.status), ['new', 'processing', 'invoiced', 'paid']); assert.deepEqual((await S.call('GET', `/orders/${o[0].id}/invoice`, undefined, { token: a.token })).buf, PDF);
  await S.box.run(); assert.equal(one.calls.length, n, '1С не получает обратно свои же изменения'); assert.equal((await S.call('PATCH', '/integration/orders/DT-99999', {}, K)).status, 404);
});

test('DaData: реквизиты по ИНН, сбой не мешает регистрации', async t => {
  let r = { body: { suggestions: [{ value: 'ПАО СБЕРБАНК', data: { kpp: '773601001', ogrn: '1027700132195', state: { status: 'ACTIVE' }, address: { value: 'г Москва', unrestricted_value: '117312, г Москва, ул Вавилова, д 19', data: { city: 'Москва' } } } }] } };
  const d = await fake(t, () => r), S = await start(t, { DADATA_TOKEN: 'dt', DADATA_BASE: d.url }), get = () => S.ok('GET', '/inn/7707083893');
  assert.deepEqual(await get(), { found: true, name: 'ПАО СБЕРБАНК', city: 'Москва', closed: false, kpp: '773601001', ogrn: '1027700132195', legal_address: '117312, г Москва, ул Вавилова, д 19' });
  assert.equal(d.calls[0].headers.authorization, 'Token dt'); assert.equal(d.calls[0].url, '/findById/party'); assert.equal(d.calls[0].body.query, '7707083893');
  for (r of [{ status: 403 }, { body: { suggestions: [] } }, { body: null }, { body: { suggestions: [{ value: 'x' }] } }]) assert.deepEqual(await get(), { found: false });
  assert.equal((await S.call('GET', '/inn/7707083894')).status, 422); const st = []; for (let i = 0; i < 21; i++) st.push((await S.call('GET', '/inn/7707083893', undefined, { ip: '5.5.5.5' })).status); assert.equal(st.at(-1), 429);
});

test('в журнал и панель не попадают ключи, пароли, почта и телефоны', async t => {
  const c = { tgToken: '1:TG', webconfKey: 'WCKEY', dadataToken: '', integrationKey: '', onecSecret: '' };
  assert.equal(hide('Headers.append: "Bearer WCKEY\nx" is an invalid header value.', c), 'Headers.append: "Bearer ***\nx" is an invalid header value.');
  assert.equal(hide('Failed: https://user:pa$s@1c.local/hs', c), 'Failed: https://***@1c.local/hs'); assert.equal(hide('550 <ivan@a.test> no such user, +7 (900) 123-45-67', c), '550 <***@a.test> no such user, +***');
  const wc = await fake(t, x => ({ status: 422, body: { bad: x.body } })), S = await start(t, { WEBCONF_URL: wc.url, WEBCONF_KEY: 'WCKEY' }); await S.register('ivan@a.test'); await until(() => S.errors.length, 'ошибка WebConfigurator');
  const all = S.errors.join() + JSON.stringify((await S.state()).problems); assert.match(all, /HTTP 422/); assert.ok(!/ivan@|\+7|WCKEY/.test(all), all);
  for (const url of ['https://user:pass@1c.test/hs', 'file:///etc/passwd', 'мусор']) assert.throws(() => config({ DEV: '1', ONEC_WEBHOOK_URL: url, ONEC_WEBHOOK_SECRET: 's'.repeat(32) }), e => /ONEC_WEBHOOK_URL/.test(e.message) && !/pass@/.test(e.message));
});
