import { access } from '../content.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { outbox } from '../outbox.mjs';
import { createApp } from '../app.mjs';
import { goodUrl } from '../groups.mjs';
import { post } from '../http.mjs';
import { KEYS, mocks } from '../mocks.mjs';
import { start, listen, until, INN, INN2, KEY, MANAGER, SELLER } from './helpers.mjs';

const mock = async t => { const m = await mocks(); t.after(() => m.close()); return m; };
const api = S => ({
  list: async () => (await S.ok('GET', '/admin/integrations', undefined, { token: S.manager })).groups,
  group: async id => (await api(S).list()).find(g => g.id === id), field: async (id, k) => (await api(S).group(id)).fields.find(f => f.key === k),
  set: (id, b, token = S.manager) => S.call('PATCH', `/admin/integrations/${id}`, b, { token }), test: (id, token = S.manager) => S.call('POST', `/admin/integrations/${id}/test`, {}, { token }),
});

test('интеграции: вид ответа, панель важнее .env, пустое возвращает к .env, перезапуск не нужен', async t => {
  const m = await mock(t), S = await start(t, { DADATA_TOKEN: 'from-env-token', DADATA_BASE: m.env.DADATA_BASE }), A = api(S), groups = await A.list();
  assert.deepEqual(groups.map(g => g.id), ['mail', 'telegram', 'dadata', 'webconf', 'seller', 'onec', 'edo', 'site']);
  for (const g of groups) for (const f of g.fields) { assert.ok(f.label && f.hint && ['text', 'secret', 'url', 'select', 'number'].includes(f.type), `${g.id}.${f.key}`); assert.deepEqual([typeof f.set, typeof f.required], ['boolean', 'boolean']); if (f.type === 'secret') assert.equal(f.value, null); if (f.type === 'select') assert.ok(f.options.length); }
  assert.deepEqual(await A.field('dadata', 'token').then(f => [f.set, f.source, f.value]), [true, 'env', null]); assert.equal((await S.ok('GET', `/inn/${INN}`)).found, false);
  assert.equal((await A.set('dadata', { token: KEYS.dadata })).status, 200); assert.equal((await A.field('dadata', 'token')).source, 'panel'); assert.equal((await S.ok('GET', `/inn/${INN}`)).found, true);
  await A.set('dadata', {}); assert.equal((await A.field('dadata', 'token')).source, 'panel', 'чего нет в запросе, то не меняется'); await A.set('dadata', { token: null }); assert.equal((await A.field('dadata', 'token')).source, 'env'); assert.equal((await S.ok('GET', `/inn/${INN}`)).found, false);
  assert.equal((await A.field('seller', 'vat')).value, null); assert.equal((await A.group('seller')).state, 'off'); await A.set('seller', { name: 'ООО «А»' }); assert.equal((await A.group('seller')).state, 'partial'); await A.set('seller', SELLER); assert.equal((await A.group('seller')).state, 'on'); assert.equal((await A.test('seller')).data.ok, true);
  // письма о заказах идут на новый адрес, а почтовый сервер из панели не меняется
  await A.set('mail', { notify_email: 'new@duotec.test' }); await S.register('a@a.test'); await until(() => S.mails.find(x => x.to === 'new@duotec.test'), 'письмо на новый адрес');
  const r = await A.set('mail', { smtp: 'smtp://evil' }); assert.equal(r.status, 422); assert.match(r.data.fields.smtp, /\.env/); assert.equal((await A.field('mail', 'smtp')).readonly, true);
});

test('интеграции: ошибки в полях, ничего не сохраняется наполовину', async t => {
  const S = await start(t), A = api(S), bad = async (id, b, ...keys) => { const r = await A.set(id, b); assert.equal(r.status, 422, JSON.stringify([id, b, r.data])); assert.deepEqual(Object.keys(r.data.fields).sort(), keys.sort()); };
  await bad('seller', { name: 'ООО «А»', inn: '7707083894' }, 'inn'); assert.equal((await A.field('seller', 'name')).set, false);
  await bad('seller', { bik: '044525225', account: '40702810200000000002' }, 'account'); await bad('seller', { vat: '18' }, 'vat'); await bad('seller', { payment_days: 0 }, 'payment_days'); await bad('seller', { inn: INN, ogrn: '304500116000157' }, 'ogrn'); await bad('seller', { nope: '1', name: ['x'] }, 'name', 'nope');
  for (const url of ['ftp://a.test', 'https://u:p@a.test', 'file:///etc/passwd', 'a.test', 'https://a.test/#x', 'https://a.test/ x']) await bad('onec', { url }, 'url'); await bad('onec', { secret: 'short' }, 'secret'); await bad('onec', { login: 'a:b', password: 'short' }, 'login', 'password');
  await bad('telegram', { token: 'ключ бота' }, 'token'); await bad('site', { metrika: '<script>', verify_yandex: '<meta name="yandex">' }, 'metrika', 'verify_yandex');
  assert.equal((await A.set('nope', {})).status, 404); assert.equal(S.db.prepare('SELECT count(*) n FROM settings').get().n, 0);
  assert.equal(goodUrl('https://1c.local:8080/hs/shop?x=1'), true);
});

test('интеграции: секреты зашифрованы и не видны нигде', async t => {
  const m = await mock(t), S = await start(t, { TELEGRAM_API_BASE: m.env.TELEGRAM_API_BASE, SMTP_URL: '', DADATA_BASE: m.env.DADATA_BASE }), A = api(S), all = { tg: '777000:TGSECRETVALUE', wc: 'WCSECRETVALUE', one: 'ONECSECRETVALUE'.repeat(3), key: 'INTEGRATIONSECRETVALUE'.repeat(2), pass: 'PASSWORDSECRETVALUE', edo: 'EDOSECRETVALUE', dd: 'DADATASECRETVALUE' }, seen = [];
  const keep = async r => { seen.push(JSON.stringify((await r).data)); };
  await keep(A.set('telegram', { token: all.tg, chat: '-5' })); await keep(A.set('webconf', { url: m.env.WEBCONF_URL, key: all.wc })); await keep(A.set('onec', { url: m.env.ONEC_WEBHOOK_URL, secret: all.one, integration_key: all.key, login: '1c', password: all.pass })); await keep(A.set('edo', { url: m.env.EDO_URL, key: all.edo, participant: 'P-1' })); await keep(A.set('dadata', { token: all.dd }));
  for (const id of ['telegram', 'webconf', 'onec', 'edo', 'dadata']) { const r = await A.test(id); assert.equal(r.data.ok, id === 'webconf', id); // без адреса проверки ID ключ проверить нечем
    await keep(r); } // ключи чужие
  await S.register('a@a.test'); await until(() => S.errors.length >= 2, 'сбои отправки'); await keep(S.call('GET', '/admin/integrations', undefined, { token: S.manager })); await keep(S.call('GET', '/admin/state', undefined, { token: S.manager })); await keep(S.call('GET', '/admin/journal', undefined, { token: S.manager }));
  assert.equal((await A.group('telegram')).state, 'error'); await keep(A.set('dadata', { token: all.dd + ' плохой' }));
  const text = seen.join() + S.errors.join() + JSON.stringify(S.db.prepare('SELECT * FROM settings').all()) + JSON.stringify(S.db.prepare('SELECT * FROM outbox').all()) + JSON.stringify(S.db.prepare('SELECT * FROM integration_tests').all());
  for (const [k, v] of Object.entries(all)) assert.ok(!text.includes(v), k); assert.ok(!/тело ответа|bad signature|Unauthorized/.test(text), 'тело чужого ответа не показываем');
  assert.equal(statSync(join(S.dir, 'settings.key')).mode & 0o777, 0o600); assert.equal((await S.call('GET', '/integration/orders', undefined, { key: all.key })).status, 200); assert.equal((await S.call('GET', '/integration/orders', undefined, { key: KEY })).status, 401, 'прежний ключ больше не подходит');
});

test('интеграции: после перезапуска значения на месте; без ключа шифрования сервер работает и объясняет, что делать', async t => {
  const S = await start(t); await api(S).set('dadata', { token: 'SECRETTOKEN1' }); const again = () => { const cfg = { ...S.cfg, dadataToken: '', seller: {}, site: {}, priceTypes: {} }, box = outbox(S.db, cfg, { log() {}, error() {} }); createApp({ db: S.db, cfg, box }); return cfg; };
  assert.equal(again().dadataToken, 'SECRETTOKEN1'); const err = console.error, log = []; console.error = x => log.push(x); t.after(() => { console.error = err; });
  // шифр нельзя переставить в другое поле
  S.db.exec("INSERT INTO settings SELECT 'telegram.token', value, updated_at, updated_by FROM settings"); assert.equal(again().tgToken, ''); assert.match(log.join(), /telegram\.token/); unlinkSync(join(S.dir, 'settings.key')); assert.equal(again().dadataToken, ''); assert.match(log.join(), /dadata\.token/); assert.ok(!/SECRETTOKEN1/.test(log.join())); assert.ok(existsSync(join(S.dir, 'settings.key')));
});

test('интеграции: права администратора', async t => {
  const S = await start(t, { MANAGER_EMAILS: MANAGER + ',second@duotec.test', ADMIN_EMAILS: MANAGER }), second = await S.login('second@duotec.test'), A = api(S);
  assert.deepEqual((await S.state()).me, { email: MANAGER, name: 'Администратор', role: 'admin', admin: true, can: access.CAN.admin }); assert.deepEqual((await S.ok('GET', '/admin/state', undefined, { token: second })).me, { email: 'second@duotec.test', name: 'Менеджер', role: 'manager', admin: false, can: access.CAN.manager });
  const client = await S.register('a@a.test'); for (const token of [second, client]) { assert.equal((await S.call('GET', '/admin/integrations', undefined, { token })).status, 403); assert.equal((await A.set('dadata', { token: null }, token)).status, 403); assert.equal((await A.test('mail', token)).status, 403); }
  assert.equal((await S.call('GET', '/admin/integrations')).status, 401); assert.equal((await S.call('GET', '/admin/journal', undefined, { token: second })).status, 200); assert.equal((await S.call('GET', '/admin/journal', undefined, { token: client })).status, 403);
});

test('кнопка «Проверить»: настоящий запрос, компания не создаётся, итог запоминается, частота ограничена', async t => {
  const m = await mock(t), S = await start(t, { ...m.env }), A = api(S);
  for (const id of ['mail', 'telegram', 'dadata', 'webconf', 'onec', 'edo']) { const r = await A.test(id); assert.deepEqual([r.status, r.data.ok], [200, true], `${id}: ${r.data.text}`); assert.equal((await A.group(id)).last.text, r.data.text); }
  assert.ok(S.mails.some(x => x.to === MANAGER && /проверка связи/.test(x.subject))); assert.equal(m.of('telegram')[0].body.text, 'Проверка связи'); assert.equal(m.of('onec')[0].body.event, 'ping'); assert.equal(m.companies.size, 0); assert.deepEqual(m.of('webconf').map(c => c.method), ['POST', 'OPTIONS']);
  m.fail.edo = 503; const r = await A.test('edo'); assert.deepEqual(r.data, { ok: false, text: 'HTTP 503' }); assert.equal((await A.group('edo')).state, 'error'); delete m.fail.edo; await A.set('edo', { participant: 'NEW-1' }); assert.deepEqual([(await A.group('edo')).state, (await A.group('edo')).last], ['on', null], 'после правки прежняя проверка не считается');
  await A.set('telegram', { chat: '-9' }); assert.match((await A.test('telegram')).data.text, /не нашёл чат/); assert.equal((await A.test('site')).status, 409); await A.set('site', { metrika: '12345678' }); assert.equal((await A.test('site')).data.ok, true); assert.equal((await S.state()).publish.dirty, true);
  let last; for (let i = 0; i < 11; i++) last = await A.test('dadata'); assert.equal(last.status, 429); assert.equal((await A.test('seller')).data.ok, false);
});

test('адреса из панели: без переадресаций и служебных адресов, новый адрес не получает прежний ключ', async t => {
  let hits = 0; const inner = createServer((q, r) => { hits++; r.end('{"secret":"внутренний ответ"}'); }), ip = await listen(inner), hop = createServer((q, r) => r.writeHead(302, { Location: `http://127.0.0.1:${ip}/` }).end()), hp = await listen(hop); t.after(() => { inner.close(); hop.close(); });
  const S = await start(t), A = api(S); await A.set('edo', { url: `http://127.0.0.1:${hp}/x`, key: 'edo-key-1', participant: 'P-1' }); const r = await A.test('edo'); assert.equal(r.data.ok, false); assert.match(r.data.text, /перенаправляет/); assert.equal(hits, 0);
  for (const u of ['http://169.254.169.254/latest/meta-data', 'http://0.0.0.0/', 'http://[fe80::1]/', 'http://[::ffff:169.254.169.254]/', 'http://2852039166/', 'http://100.100.100.200/']) await assert.rejects(post(u, '{}'), /запрещён/, u);
  let x = await A.set('edo', { url: 'https://other.test/x' }); assert.equal(x.status, 422); assert.match(x.data.fields.key, /ещё раз/); assert.equal((await A.set('edo', { url: `http://127.0.0.1:${hp}/y` })).status, 200, 'тот же сервер'); x = await A.set('edo', { url: 'https://other.test/x', key: 'edo-key-2' }); assert.equal(x.status, 200);
  // большой ответ обрывается
  const big = createServer((q, r) => { const b = Buffer.alloc(1 << 20); const go = () => { while (r.write(b)); }; r.on('drain', go); go(); }), bp = await listen(big); t.after(() => { big.closeAllConnections(); big.close(); }); await assert.rejects(post(`http://127.0.0.1:${bp}/`, '{}'), /большой ответ/);
});

test('интеграции: ключ из .env не уходит на чужой адрес, даже если ключ панели стёрт', async t => {
  const m = await mock(t), S = await start(t, { WEBCONF_URL: m.env.WEBCONF_URL, WEBCONF_KEY: KEYS.webconf, EDO_URL: m.env.EDO_URL, EDO_KEY: KEYS.edo, EDO_PARTICIPANT: 'P-1' }), A = api(S), seen = [];
  const evil = createServer((q, r) => { seen.push(q.headers.authorization); r.end('{}'); }), url = `http://127.0.0.1:${await listen(evil)}/`; t.after(() => { evil.closeAllConnections(); evil.close(); });
  for (const [id, k] of [['webconf', 'url'], ['webconf', 'check_url'], ['edo', 'url']]) for (const key of [null, '', ' ']) { const r = await A.set(id, { [k]: url, key }); assert.equal(r.status, 422, `${id}.${k}`); assert.match(r.data.fields.key, /\.env/); }
  // в два шага: сначала адрес со своим ключом, потом ключ стирают
  assert.equal((await A.set('edo', { url, key: 'own-edo-key' })).status, 200); assert.equal((await A.test('edo')).data.ok, true); assert.equal((await A.set('edo', { key: null })).status, 422);
  await A.test('webconf'); await A.test('edo'); assert.deepEqual([...new Set(seen)], ['Bearer own-edo-key']);
  assert.equal((await A.set('edo', { url: null, key: null })).status, 200, 'вернуть всё к .env можно'); assert.equal((await A.field('edo', 'key')).source, 'env'); assert.equal((await A.test('edo')).data.ok, true);
});

test('WebConfigurator и 1С подключили в панели: ждавшее уходит сразу', async t => {
  const m = await mock(t), S = await start(t), A = api(S); await S.register('a@a.test'); await S.register('b@b.test', { inn: INN2, webconf_id: '900' }); m.companies.set('900', { id: '900', inn: INN2 });
  assert.equal((await A.set('webconf', { url: m.env.WEBCONF_URL, check_url: m.env.WEBCONF_CHECK_URL })).status, 200); assert.equal((await A.group('webconf')).state, 'partial'); assert.equal((await A.set('webconf', { url: m.env.WEBCONF_URL, key: KEYS.webconf })).status, 200);
  await until(async () => (await S.company('a@a.test')).webconf_state === 'created' && (await S.company('b@b.test')).webconf_state === 'linked', 'WebConfigurator');
});

test('журнал: кому, о чём, чем кончилось; без кодов и текстов; хранится 30 дней', async t => {
  const m = await mock(t), S = await start(t, { ...m.env }), rows = async q => (await S.ok('GET', '/admin/journal' + (q || ''), undefined, { token: S.manager })).rows; m.fail.telegram = 500;
  await S.prices(); const a = await S.client('ivan@a.test'); await S.order(a.token); await until(async () => (await rows('?kind=onec')).length && (await rows('?kind=telegram')).filter(r => r.attempts).length === 2, 'записи');
  const all = await rows(), text = JSON.stringify(all); assert.deepEqual(Object.keys(all[0]).sort(), ['at', 'attempts', 'error', 'id', 'kind', 'state', 'subject', 'to']); assert.equal(new Set(all.map(r => r.id)).size, all.length); assert.ok(!/\b\d{6}\b|Петров|\+7/.test(text.replace(/"id":\d+/g, '')), text);
  const tg = all.filter(r => r.kind === 'telegram'); assert.deepEqual([tg[0].state, tg[0].attempts, tg[0].error], ['waiting', 1, 'HTTP 500']); assert.ok(all.some(r => r.kind === 'mail' && r.to === 'ivan@a.test' && r.state === 'sent')); assert.deepEqual((await rows('?limit=2')).length, 2); assert.equal((await S.call('GET', '/admin/journal?kind=x', undefined, { token: S.manager })).status, 422); assert.equal((await S.call('GET', '/admin/journal?limit=0', undefined, { token: S.manager })).status, 422);
  S.db.prepare("UPDATE outbox SET attempts = 11, next_at = '2020'").run(); await S.box.run(); assert.equal((await rows('?kind=telegram'))[0].state, 'failed');
  S.db.prepare("UPDATE journal SET at = '2020-01-01T00:00:00.000Z'").run(); S.clean(); assert.equal((await rows('?kind=mail')).length, 0);
});

test('ЭДО: отправка, подпись, отказ, замена счёта', async t => {
  const m = await mock(t), S = await start(t, { ...m.env }), M = { token: S.manager }, A = api(S); await S.prices(); await A.set('seller', SELLER); const a = await S.client('a@a.test'), o = (await S.order(a.token)).data.order;
  const send = () => S.call('POST', `/admin/orders/${o.id}/edo`, {}, M), edo = async () => (await S.state()).orders[0].edo, patch = edo_state => S.call('PATCH', `/integration/orders/${o.number}`, { edo_state }, { key: KEY });
  assert.equal((await send()).status, 409); assert.equal((await patch('signed')).status, 409); await S.ok('POST', `/admin/orders/${o.id}/invoice`, {}, M); assert.equal(await edo(), null);
  assert.equal((await send()).data.edo, 'queued'); assert.equal((await send()).status, 409); await until(async () => await edo() === 'sent', 'отправка'); const c = m.of('edo')[0].body; assert.equal(c.event, 'document.send'); assert.equal(Buffer.from(c.document.content_base64, 'base64').subarray(0, 5).toString(), '%PDF-'); assert.equal(c.seller.participant_id, 'TEST-PARTICIPANT'); assert.equal(c.buyer.inn, INN); assert.equal(c.document.number, c.order.invoice.number); assert.match(c.document.date, /^\d{4}-\d\d-\d\d$/);
  assert.equal((await patch('queued')).status, 422); assert.equal((await patch('rejected')).status, 200); assert.equal(await edo(), 'rejected'); assert.equal((await send()).status, 200); await until(async () => await edo() === 'sent', 'повтор'); await patch('signed'); assert.equal(await edo(), 'signed'); assert.equal((await send()).status, 409);
  await S.ok('POST', `/admin/orders/${o.id}/invoice`, {}, M); assert.equal(await edo(), null, 'новый счёт ещё не отправляли'); assert.ok(!('edo' in (await S.ok('GET', '/orders', undefined, { token: a.token })).orders[0]));
  m.fail.edo = 500; await send(); await until(() => S.errors.length, 'сбой'); assert.equal(await edo(), 'queued'); S.db.prepare("UPDATE outbox SET attempts = 35, next_at = '2020'").run(); await S.box.run(); assert.equal(await edo(), 'failed'); delete m.fail.edo; S.box.wake('edo'); await until(async () => await edo() === 'sent', 'после починки');
  const S2 = await start(t); assert.equal((await S2.call('POST', '/admin/orders/1/edo', {}, { token: S2.manager })).status, 404);
});
