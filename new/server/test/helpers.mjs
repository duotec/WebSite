// Настоящий сервер на временной базе и поддельные внешние сервисы
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../config.mjs';
import { openDb } from '../db.mjs';
import { outbox } from '../outbox.mjs';
import { createApp } from '../app.mjs';

export const MANAGER = 'manager@duotec.test', KEY = 'k'.repeat(32), SECRET = 's'.repeat(32), SITE = 'https://site.test';
export const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
// Настоящие открытые реквизиты Сбербанка; расчётный счёт выдуман, контрольная цифра верная
export const INN = '7707083893', INN2 = '7728168971', INN3 = '7736050003';
export const REQ = { kpp: '773601001', ogrn: '1027700132195', legal_address: 'г. Москва, ул. Вавилова, д. 19', bank: 'ПАО Сбербанк', bik: '044525225', account: '40702810200000000001', corr_account: '30101810400000000225' };
// Продавец для счетов, выдуман
export const SELLER = { name: 'ООО «Тест Продавец»', inn: INN, kpp: '773601001', address: 'г. Москва, ул. Вавилова, д. 19', bank: 'ПАО Сбербанк', bik: '044525225', account: '40702810200000000001', corr_account: '30101810400000000225', director: 'Тестов Т. Т.', vat: '22', payment_days: '5', prefix: 'ДТ-' };
const PRODUCTS = [['DTM-MB', 'dtm', 'M'], ['DTM-MC', 'dtm', 'M'], ['DTA-BCS', 'dta'], ['ASN-1', 'special']].map(([sku, kind, series]) => ({ sku, slug: sku.toLowerCase(), kind, series, category: series ? `${kind}:${series}` : kind, status: 'active', name: sku.replace('-', ' '), active: true }));

export const listen = server => new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server.address().port)));
export async function until(fn, what = 'условие', ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 10))) { const x = await fn(); if (x) return x; }
  assert.fail(`не дождались: ${what}`);
}
// Поддельный внешний сервис: запоминает запросы, отвечает тем, что вернёт reply(запрос)
export async function fake(t, reply = () => ({})) {
  const calls = [], s = createServer((q, r) => { const p = []; q.on('data', d => p.push(d)).on('end', async () => {
    const c = { method: q.method, url: q.url, headers: q.headers, raw: Buffer.concat(p).toString() }; try { c.body = JSON.parse(c.raw); } catch {}
    calls.push(c); const x = await reply(c, calls.length); r.writeHead(x.status || 200, { 'Content-Type': 'application/json' }).end(JSON.stringify(x.body ?? {}));
  }); });
  const url = `http://127.0.0.1:${await listen(s)}`; t.after(() => { s.closeAllConnections(); s.close(); });
  return { url, calls };
}

export async function start(t, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'duotec-test-')), mails = [], errors = [];
  const cfg = config({ DEV: '1', DATA_DIR: dir, SITE_URL: SITE, API_URL: 'https://api.test/', ALLOWED_ORIGINS: SITE + '/', MANAGER_EMAILS: MANAGER, NOTIFY_EMAIL: 'sales@duotec.test', INTEGRATION_KEY: KEY, TRUST_PROXY: '1', SITE_SRC: dir, ...env });
  const db = openDb(dir, PRODUCTS), box = outbox(db, cfg, { log: m => { const [, to, subject, text] = /^\[письмо\] (\S+): (.*)\n([^]*)$/.exec(m); mails.push({ to, subject, text }); }, error: m => errors.push(m) });
  const { server, clean } = createApp({ db, cfg, box }), base = `http://127.0.0.1:${await listen(server)}`;
  t.after(async () => { server.closeAllConnections(); server.close(); await box.stop(); db.close(); rmSync(dir, { recursive: true }); });
  let ip = 0;
  // Каждый запрос идёт с нового адреса, чтобы ограничения частоты мешали только там, где их проверяют
  const call = async (method, path, body, o = {}) => {
    const bin = Buffer.isBuffer(body) || typeof body === 'string';
    const r = await fetch(base + (o.root ? '' : '/api') + path, { method, headers: { 'X-Forwarded-For': o.ip || `10.0.${++ip >> 8}.${ip & 255}`, ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}), ...(o.key ? { 'X-Api-Key': o.key } : {}), ...o.headers }, body: body === undefined ? undefined : bin ? body : JSON.stringify(body) });
    const buf = Buffer.from(await r.arrayBuffer()); let data; try { data = JSON.parse(buf); } catch {}
    return { status: r.status, data, buf, headers: r.headers };
  };
  const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a[0]} ${a[1]}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
  const code = async (email, from = 0) => (await until(() => mails.slice(from).findLast(m => m.to === email && /код для входа/.test(m.subject)), `код для ${email}`)).subject.match(/\d{6}/)[0];
  const login = async email => { const n = mails.length; await ok('POST', '/login', { login: email }); return (await ok('POST', '/code', { login: email, code: await code(email, n) })).token; };
  const form = (email, o = {}) => ({ inn: INN, company: 'ООО «Ромашка»', city: 'Казань', name: 'Иван Петров', phone: '+7 900 000-00-00', email, consent: true, ...o });
  const register = async (email, o) => { const n = mails.length; await ok('POST', '/register', form(email, o)); return (await ok('POST', '/code', { login: email, code: await code(email, n) })).token; };
  const S = { dir, cfg, db, box, mails, errors, base, clean, call, ok, code, login, form, register, manager: await login(MANAGER) };
  S.state = () => ok('GET', '/admin/state', undefined, { token: S.manager });
  S.company = async email => (await S.state()).companies.find(c => c.users.some(u => u.email === email));
  S.edit = (id, b) => ok('PATCH', `/admin/companies/${id}`, b, { token: S.manager });
  S.prices = async () => ok('POST', '/admin/prices', { rows: [{ sku: 'DTM-MB', price_base: 100000, price_integrator: 85000, price_dealer: 75000 }, { sku: 'DTA-BCS', price_base: 33333, price_integrator: 30000, price_dealer: 20000 }] }, { token: S.manager });
  // Проверенный клиент с реквизитами, готов заказывать
  S.client = async (email, o = {}) => { const token = await register(email, o), c = await S.company(email); await S.edit(c.id, { status: 'approved', tier: o.tier || 'dealer', discount: o.discount || 0 }); await ok('PUT', '/me/requisites', REQ, { token }); return { token, id: c.id }; };
  let n = 0; S.order = (token, items = [{ sku: 'DTM-MB', qty: 2, price: 75000 }], o = {}) => call('POST', '/orders', { key: `test-key-${String(++n).padStart(12, '0')}`, items, ...o }, { token });
  return S;
}
