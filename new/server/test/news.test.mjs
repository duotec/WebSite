// Журнал обновлений: первые записи из файла, кому можно, проверка полей, порядок, правки, файл сайта
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MANAGER, start } from './helpers.mjs';
import { news } from '../content.mjs';
import { openDb } from '../db.mjs';
import { registerNews } from '../news.mjs';

const open = async (t, env) => {
  const S = await start(t, env); S.as = (m, p, b, token = S.manager) => S.call(m, '/admin/news' + p, b, { token });
  S.must = async (...a) => { const r = await S.as(...a); assert.equal(r.status, 200, JSON.stringify([a.slice(0, 3), r.data])); return r.data.item; }; S.no = async (code, ...a) => { const r = await S.as(...a); assert.equal(r.status, code, JSON.stringify([a.slice(0, 3), r.data])); return r.data; };
  S.add = o => S.must('POST', '', { title: 'Т', text: 'x', enabled: true, ...o }); S.see = async () => (await S.ok('GET', '/news')).news.map(n => n.title); return S;
};

test('посетитель видит только показанные записи, без внутренних полей; новые сверху, без даты внизу', async t => {
  const S = await open(t); for (const [title, date] of [['без даты', ''], ['год', '2026'], ['март', '18.03.2025'], ['январь', '31.01.2026'], ['iso', '2026-02-01']]) await S.add({ title, date }); await S.add({ title: 'черновик', enabled: false, text: '' });
  assert.deepEqual(await S.see(), ['iso', 'январь', 'год', 'март', 'без даты']); const r = await S.call('GET', '/news'); assert.deepEqual(Object.keys(r.data.news[0]).sort(), ['date', 'id', 'link', 'tag', 'text', 'title']); assert.equal(r.data.news[0].date, '01.02.2026'); assert.ok(!JSON.stringify(r.data).includes(MANAGER)); assert.equal((await S.as('GET', '')).data.news.length, 6);
});

test('проверка полей: дата, ссылка, длина, подсказки шаблонов, лишнее', async t => {
  const S = await open(t);
  for (const b of [{}, { title: ' ' }, { title: 'x', date: '31.02.2026' }, { title: 'x', date: 'завтра' }, { title: 'x', date: 2026 }, { title: 'x', date: '1999' }, { title: 'я'.repeat(91) }, { title: 'x', text: 'я'.repeat(401) }, { title: 'x', tag: 'я'.repeat(25) }, { title: ['x'] }, { title: 'x', enabled: 1 }, { title: 'x', enabled: true }, { title: 'x', id: 7 }, { title: 'x', created_by: 'я' }, ...['http://a.ru', '//evil.ru', 'javascript:alert(1)', 'https://a:b@evil.ru', '/\\evil.ru', 'https://a.ru/"x', ''].map(url => ({ title: 'x', link: { label: 'Да', url } })), { title: 'x', link: { label: '', url: '/a' } }, { title: 'x', link: { label: 'a', url: {} } }, { title: 'x', link: 'https://a.ru' }]) assert.ok((await S.no(422, 'POST', '', b)).error, JSON.stringify(b));
  const d = await S.must('POST', '', { title: 'Прошивка [версия]', text: 'x', link: { label: 'Да', url: '/catalog/[адрес]/' } }); assert.equal(d.state, 'draft'); assert.equal((await S.no(422, 'PATCH', '/' + d.id, { rev: 1, enabled: true })).fields.title, 'Замените подсказки в квадратных скобках');
  const n = await S.add({ title: '<b>Две</b>\u0000 строки', text: ' а\nб ', link: { label: 'Каталог', url: '/catalog/#dtm' } }); assert.deepEqual([n.title, n.text, n.link], ['<b>Две</b> строки', 'а б', { label: 'Каталог', url: '/catalog/#dtm' }]);
});

test('правки: ревизия, чужая правка, скрыть, удалить, запись в журнале отправок', async t => {
  const S = await open(t), n = await S.add({ title: 'Первая', date: '2026' }), id = '/' + n.id; assert.deepEqual([n.rev, n.created_by.email], [1, MANAGER]);
  const p = await S.must('PATCH', id, { rev: 1, enabled: false }); assert.deepEqual([p.rev, p.state, p.date], [2, 'draft', '2026']); assert.deepEqual(await S.see(), []); assert.equal((await S.no(409, 'PATCH', id, { rev: 1, title: 'Поздно' })).item.rev, 2); await S.no(422, 'PATCH', id, { title: 'x' }); assert.equal((await S.must('PATCH', id, { rev: 2, title: 'Первая' })).rev, 2);
  await S.no(404, 'PATCH', '/999', { rev: 1 }); await S.as('DELETE', id); await S.no(404, 'DELETE', id); const { rows } = await S.ok('GET', '/admin/journal?kind=notice', undefined, { token: S.manager }); assert.deepEqual(rows.map(r => r.subject), ['удалено', 'убрано с сайта', 'добавлено на сайт'].map(x => `Журнал обновлений «Первая»: ${x}`));
});

test('первые записи берутся из data/journal.json один раз, файл сайта получается тот же и без черновиков', async t => {
  const src = mkdtempSync(join(tmpdir(), 'duotec-news-')); t.after(() => rmSync(src, { recursive: true, force: true })); mkdirSync(join(src, 'data'));
  const rows = [{ publish: true, date: '2026', tag: 'Релиз', title: 'А', text: 'а', link: ['/catalog/', 'Каталог'] }, { publish: true, date: '', tag: '', title: 'Б', text: 'б' }, { publish: false, date: '', tag: 'Кейс', title: 'Черновик', text: '[данные]' }]; writeFileSync(join(src, 'data/journal.json'), JSON.stringify(rows));
  const dir = mkdtempSync(join(tmpdir(), 'duotec-news-db-')), db = openDb(dir, []); t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  const make = () => registerNews(() => {}, { db, cfg: { siteSrc: src }, fail: (s, m) => { throw new Error(m); }, run: (q, ...a) => db.prepare(q).run(...a), get: (q, ...a) => db.prepare(q).get(...a), all: (q, ...a) => db.prepare(q).all(...a), now: () => new Date().toISOString(), box: { note() {} }, touch() {} });
  const N = make(); assert.deepEqual(N.files(), rows.slice(0, 2)); assert.equal(N.list().news.length, 3); for (const n of N.list().news) N.remove(String(n.id), { email: 'a@b.ru' }); assert.equal(make().list().news.length, 0);
});
