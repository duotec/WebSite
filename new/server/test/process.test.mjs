import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../config.mjs';
import { until, listen, start, PDF, KEY } from './helpers.mjs';
import { createServer } from 'node:net';

const file = f => new URL('../' + f, import.meta.url).pathname;
const good = { SITE_URL: 'https://a.test', ALLOWED_ORIGINS: 'https://a.test', MANAGER_EMAILS: 'M@A.test', SMTP_URL: 'smtp://127.0.0.1:1', MAIL_FROM: 'x@a.test' };

test('настройки: сервер объясняет, чего не хватает', () => {
  assert.throws(() => config({}), /SITE_URL.*ALLOWED_ORIGINS.*MANAGER_EMAILS.*SMTP_URL.*MAIL_FROM/);
  assert.throws(() => config({ ...good, INTEGRATION_KEY: 'short' }), /INTEGRATION_KEY/); assert.throws(() => config({ ...good, ONEC_WEBHOOK_URL: 'http://x' }), /ONEC_WEBHOOK_SECRET/); assert.throws(() => config({ ...good, WEBCONF_URL: 'http://x' }), /WEBCONF_KEY/); assert.throws(() => config({ ...good, INTEGRATION_KEY: 'k'.repeat(32) }), /API_URL/);
  assert.deepEqual(config(good).managers, ['m@a.test']);
  // каждая настройка из кода описана в примере
  const names = [...readFileSync(file('config.mjs'), 'utf8').matchAll(/env\.([A-Z_]+)/g)].map(m => m[1]).filter(x => x !== 'DEV'), ex = readFileSync(file('.env.example'), 'utf8'); for (const n of names) assert.match(ex, new RegExp(`^#?${n}=`, 'm'), n);
});

test('сервер запускается, останавливается по SIGTERM и не теряет очередь', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'duotec-test-')); t.after(() => rmSync(dir, { recursive: true }));
  const free = createServer(), port = await listen(free); await new Promise(ok => free.close(ok));
  const p = spawn(process.execPath, [file('server.mjs')], { env: { ...process.env, ...good, PORT: port, DATA_DIR: dir }, stdio: 'pipe' }); let log = ''; p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); t.after(() => p.kill('SIGKILL'));
  const url = `http://127.0.0.1:${port}/api`; await until(() => fetch(url + '/health').then(r => r.ok, () => false), 'запуск: ' + log);
  await fetch(url + '/login', { method: 'POST', body: JSON.stringify({ login: 'm@a.test' }) }); await until(() => /\[mail\] попытка 1/.test(log), 'сбой почты');
  p.kill('SIGTERM'); assert.equal(await new Promise(ok => p.on('exit', ok)), 0); const db = new DatabaseSync(join(dir, 'shop.db')); assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n, 1); db.close(); assert.ok(!existsSync(join(dir, 'shop.db-wal')));
});

test('первая версия сайта публикуется сама при запуске', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'duotec-test-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const out = join(dir, 'www');
  const free = createServer(), port = await listen(free); await new Promise(ok => free.close(ok));
  const p = spawn(process.execPath, [file('server.mjs')], { env: { ...process.env, ...good, PORT: port, DATA_DIR: join(dir, 'data'), SITE_SRC: file('..'), SITE_OUT: out }, stdio: 'ignore' });
  await until(() => existsSync(join(out, 'current/manager/index.html')), 'первая публикация', 30000);
  p.kill('SIGTERM'); assert.equal(await new Promise(ok => p.on('exit', ok)), 0);
});

test('резервная копия на ходу: база целая, счета на месте, старые копии удаляются', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test'), o = (await S.order(a.token)).data.order; await S.ok('PUT', `/integration/orders/${o.number}/invoice`, PDF, { key: KEY });
  const root = join(S.dir, 'backups'), go = () => spawnSync(process.execPath, [file('backup.mjs'), '1'], { env: { ...process.env, DATA_DIR: S.dir }, encoding: 'utf8' });
  let r = go(); assert.equal(r.status, 0, r.stderr); const [first] = readdirSync(root); writeFileSync(join(root, 'README'), 'x'); await new Promise(ok => setTimeout(ok, 1100)); r = go(); assert.equal(r.status, 0, r.stderr);
  const left = readdirSync(root).filter(x => x !== 'README'); assert.equal(left.length, 1); assert.notEqual(left[0], first);
  const db = new DatabaseSync(join(root, left[0], 'shop.db')), row = db.prepare('SELECT * FROM orders').get(); db.close(); assert.equal(row.number, o.number); assert.deepEqual(readFileSync(join(root, left[0], 'invoices', row.invoice_file)), PDF);
});

test('восстановление возвращает базу, счета и фото, прежнюю базу откладывает', t => {
  const dir = mkdtempSync(join(tmpdir(), 'duotec-test-')); t.after(() => rmSync(dir, { recursive: true })); const run = (...a) => spawnSync(process.execPath, [file('backup.mjs'), ...a], { env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8' });
  assert.equal(run().status, 1); const put = v => { const d = new DatabaseSync(join(dir, 'shop.db')); d.exec(`PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS x (v); DELETE FROM x; INSERT INTO x VALUES (${v})`); d.close(); }, get = () => { const d = new DatabaseSync(join(dir, 'shop.db')), v = d.prepare('SELECT v FROM x').get().v; d.close(); return v; };
  mkdirSync(join(dir, 'invoices')); writeFileSync(join(dir, 'invoices', 'a.pdf'), PDF); mkdirSync(join(dir, 'photos')); writeFileSync(join(dir, 'photos', 'a.webp'), 'x'); put(1); assert.equal(run().status, 0); const [name] = readdirSync(join(dir, 'backups')); put(2); rmSync(join(dir, 'invoices', 'a.pdf')); rmSync(join(dir, 'photos'), { recursive: true });
  assert.equal(run('restore', 'нет').status, 1); assert.equal(get(), 2); const r = run('restore', name); assert.equal(r.status, 0, r.stderr); assert.equal(get(), 1); for (const f of ['invoices/a.pdf', 'photos/a.webp']) assert.ok(existsSync(join(dir, f)), f); assert.ok(readdirSync(dir).some(x => x.startsWith('before-restore')));
});

test('dev.mjs: сайт, магазин и поддельные сервисы работают вместе', async t => {
  const free = createServer(), port = await listen(free); await new Promise(ok => free.close(ok));
  const p = spawn(process.execPath, [file('dev.mjs'), port], { stdio: 'ignore' }); t.after(() => p.kill('SIGKILL')); const site = `http://localhost:${port}`, api = `http://localhost:${port + 1}/api`;
  await until(() => fetch(api + '/health').then(r => r.ok, () => false), 'запуск'); const co = await fetch(api + '/inn/7736050003').then(r => r.json()); assert.equal(co.found, true); assert.match(co.name, /Тестовая компания/);
  await until(async () => (await fetch(site + '/dev/mocks').then(r => r.json())).calls.filter(c => c.path === '/webconf/companies').length === 4, 'компании в WebConfigurator'); assert.deepEqual((await fetch(site + '/dev/mocks?onec=503').then(r => r.json())).fail, { onec: 503 }); assert.deepEqual((await fetch(site + '/dev/mocks?onec=0').then(r => r.json())).fail, {});
});
