// Локальный запуск для разработки: node server/dev.mjs [порт]. Сайт на http://localhost:ПОРТ, API на ПОРТ+1.
// Внешние сервисы поддельные (mocks.mjs, порт ПОРТ+2): вся цепочка работает без интернета. Сломать и починить: /dev/mocks?webconf=503, /dev/mocks?webconf=0.
// База временная, письма не уходят: GET /dev/mail показывает последние (там же код входа). Не для рабочего сервера.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, normalize, extname } from 'node:path';
import { config } from './config.mjs';
import { openDb } from './db.mjs';
import { outbox } from './outbox.mjs';
import { createApp } from './app.mjs';
import { mocks } from './mocks.mjs';

const port = +process.argv[2] || 4100, ROOT = new URL('..', import.meta.url).pathname, site = `http://localhost:${port}`, mails = [], KEY = 'dev'.repeat(12);
const ext = await mocks({ port: port + 2, api: `http://localhost:${port + 1}`, integrationKey: KEY, delay: 3000 });
const cfg = config({ DEV: '1', PORT: String(port + 1), DATA_DIR: mkdtempSync(join(tmpdir(), 'duotec-shop-')), SITE_URL: site, API_URL: `http://localhost:${port + 1}`, ALLOWED_ORIGINS: site, MANAGER_EMAILS: 'manager@duotec.test', NOTIFY_EMAIL: 'sales@duotec.test', INTEGRATION_KEY: KEY, ONEC_LOGIN: '1c', ONEC_PASSWORD: 'dev-password-1c', ...ext.env, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(WEBCONF|ONEC|TELEGRAM|DADATA|EDO|ADMIN_EMAILS|SITE_OUT|SITE_SRC)/.test(k))) });
const db = openDb(cfg.dataDir, JSON.parse(readFileSync(new URL('./products.json', import.meta.url), 'utf8')));
// Выдуманный продавец, чтобы счета создавались сразу. Стереть и увидеть пустую настройку: панель, «Продавец и счета»
for (const [k, v] of Object.entries({ name: 'ООО «Тест Продавец»', inn: '7707083893', kpp: '770701001', ogrn: '1027700132195', address: '101000, г. Москва, ул. Тестовая, д. 1', bank: 'Тестовый банк', bik: '044525225', account: '40702810200000000001', corr_account: '30101810400000000225', director: 'Тестов Т. Т.', vat: '22', payment_days: '5', prefix: 'ТЕСТ-' })) db.prepare("INSERT INTO settings VALUES (?,?,?,'dev')").run('seller.' + k, v, new Date().toISOString());
const box = outbox(db, cfg, { log: m => mails.push(m), error: console.error }), { server } = createApp({ db, cfg, box });
// Выдуманные цены и компании для проверки
db.prepare("SELECT sku FROM products WHERE active = 1 AND kind <> 'special'").all().forEach((p, i) => db.prepare('UPDATE products SET price_base = ? WHERE sku = ?').run(300000 + i * 45000, p.sku));
db.prepare("UPDATE products SET price_dealer = 199000 WHERE sku = 'DTM-SA'").run(); // своя цена важнее формулы
for (const { category } of db.prepare('SELECT DISTINCT category FROM products').all()) for (const [tier, percent] of [['installer', -5], ['integrator', -15], ['dealer', -25], ['partner', -30]]) db.prepare('INSERT INTO price_rules (category, tier, percent, round_to) VALUES (?,?,?,1000)').run(category, tier, percent);
const add = (inn, name, city, status, tier, discount, email) => { const id = db.prepare("INSERT INTO companies (inn, name, city, status, tier, discount, webconf_state, consent_at, created_at) VALUES (?,?,?,?,?,?,'pending',?,?)").run(inn, name, city, status, tier, discount, new Date().toISOString(), new Date().toISOString()).lastInsertRowid; db.prepare("INSERT INTO users (company_id, email, name, phone) VALUES (?,?,'Иван Петров',?)").run(id, email, `+7 900 000-00-0${id}`); };
add('7707083893', 'ООО «Тест Интегратор»', 'Казань', 'approved', 'integrator', 0, 'client@duotec.test');
add('7728168971', 'ООО «Тест Партнёр»', 'Омск', 'approved', 'partner', 30, 'partner@duotec.test');
add('7702070139', 'ООО «Тест Монтаж»', 'Самара', 'approved', 'installer', 0, 'installer@duotec.test');
add('7736050003', 'ООО «Тест Новый»', 'Пермь', 'pending', 'base', 0, 'pending@duotec.test');
for (const [email, name, role] of [['editor@duotec.test', 'Редактор', 'editor'], ['author@duotec.test', 'Автор', 'author'], ['sales@duotec.test', 'Менеджер', 'manager']]) db.prepare("INSERT INTO staff VALUES (?,?,?,1,?,'dev')").run(email, name, role, new Date().toISOString());
box.sweep(); setInterval(() => { box.sweep(); box.run(); }, 5000);
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
createServer(async (q, r) => {
  const p = decodeURIComponent(new URL(q.url, site).pathname);
  if (p === '/dev/mail') { r.setHeader('Content-Type', 'application/json; charset=utf-8'); return r.end(JSON.stringify(mails.slice(-20))); }
  if (p === '/dev/mocks') { for (const [k, v] of new URL(q.url, site).searchParams) if (+v) ext.fail[k] = +v; else delete ext.fail[k]; r.setHeader('Content-Type', 'application/json; charset=utf-8'); return r.end(JSON.stringify({ fail: ext.fail, calls: ext.calls.slice(-20).map(c => ({ name: c.name, method: c.method, path: c.path, body: c.name === 'edo' ? { ...c.body, document: undefined } : c.body })) })); }
  try { let b = await readFile(join(ROOT, normalize(p), p.endsWith('/') ? 'index.html' : '')); if (/\/(data\.ru|notices)\.js$/.test(p) && !process.env.NO_API) b = String(b).replace(/("shop":|DTNoticeData=)\{"api":""/, `$1{"api":"http://localhost:${port + 1}"`); r.setHeader('Content-Type', T[extname(p) || '.html'] || 'application/octet-stream'); r.end(b); } catch { r.writeHead(404).end('404'); }
}).listen(port, '127.0.0.1', () => console.log(`${site}  клиент client@duotec.test, администратор manager@duotec.test, ещё editor@, author@, sales@ (${site}/manager/), коды: ${site}/dev/mail`));
server.listen(port + 1, '127.0.0.1');
