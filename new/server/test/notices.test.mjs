// Объявления: кому видны, сроки, проверка ссылок, расхождения, счётчики, журнал
import test from 'node:test';
import assert from 'node:assert/strict';
import { MANAGER, start } from './helpers.mjs';

const open = async t => {
  const S = await start(t); S.as = (m, p, b, token = S.manager) => S.call(m, '/admin/notices' + p, b, { token });
  S.must = async (...a) => { const r = await S.as(...a); assert.equal(r.status, 200, JSON.stringify([a.slice(0, 3), r.data])); return r.data.notice; }; S.no = async (code, ...a) => { const r = await S.as(...a); assert.equal(r.status, code, JSON.stringify([a.slice(0, 3), r.data])); return r.data; };
  S.add = o => S.must('POST', '', { title: 'Т', enabled: true, ...o }); S.see = async token => (await S.ok('GET', '/notices', undefined, { token })).notices.map(n => n.title); return S;
};
const at = min => new Date(Date.now() + min * 60e3).toISOString();

test('видят только свои: гость, клиент, уровень цен, сотрудник; внутренних полей нет', async t => {
  const S = await open(t); for (const audience of ['all', 'guests', 'clients', 'base', 'dealer', 'partner']) await S.add({ title: audience, audience });
  const dealer = (await S.client('d@duotec.test')).token, pending = await S.register('p@duotec.test', { inn: '7728168971' }), blocked = await S.client('b@duotec.test', { inn: '7736050003' }); await S.edit(blocked.id, { status: 'blocked' });
  const is = async (token, l) => assert.deepEqual((await S.see(token)).sort(), l); await is(undefined, ['all', 'guests']); await is(dealer, ['all', 'clients', 'dealer']); await is(pending, ['all', 'clients']); await is(blocked.token, ['all', 'clients']); await is(S.manager, ['all']); await is('x'.repeat(43), ['all', 'guests']);
  const r = await S.call('GET', '/notices'); assert.deepEqual(Object.keys(r.data.notices[0]).sort(), ['closable', 'from', 'id', 'link', 'place', 'rev', 'sort', 'text', 'title', 'to', 'tone', 'updated_at']); assert.ok(!JSON.stringify(r.data).includes(MANAGER)); assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('сроки: московское время, четыре состояния, порядок показа', async t => {
  const S = await open(t), n = await S.add({ title: 'мск', from: '2026-03-01T09:30', to: '2099-03-01 '.trim() + 'T09:30:00+05:00' }); assert.deepEqual([n.from, n.to], ['2026-03-01T06:30:00.000Z', '2099-03-01T04:30:00.000Z']);
  await S.must('DELETE', '/' + n.id); const st = async o => (await S.add(o)).state; assert.equal(await st({ title: 'выкл', enabled: false, to: at(-5) }), 'draft'); assert.equal(await st({ title: 'план', from: at(60) }), 'planned'); assert.equal(await st({ title: 'конец', to: at(-1) }), 'ended'); assert.equal(await st({ title: 'идёт', from: at(-9), to: at(9) }), 'live'); await S.add({ title: 'важное', sort: 10 }); await S.add({ title: 'новое' });
  assert.deepEqual(await S.see(), ['важное', 'новое', 'идёт']); assert.equal((await S.as('GET', '')).data.notices.length, 6);
  for (const o of [{ from: 'завтра' }, { from: 5 }, { to: '2026-13-45T00:00' }, { to: '1999-01-01T00:00' }, { from: at(9), to: at(5) }, { from: at(5), to: at(5).replace('Z', '+00:00') }]) await S.no(422, 'POST', '', { title: 'x', ...o });
});

test('проверка полей: ссылки, длина, типы, подсказки шаблонов, разметка остаётся текстом', async t => {
  const S = await open(t), link = async url => (await S.as('POST', '', { title: 'x', enabled: true, link: { label: 'Да', url } })).status;
  for (const u of ['https://duotec.ru/a?b=1#c', '/catalog/', '/', '/catalog/dtm-mc/?x=1']) assert.equal(await link(u), 200, u);
  for (const u of ['http://duotec.ru', '//evil.ru', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'catalog/', '/\\evil.ru', '\\\\evil.ru', 'https://a:b@evil.ru', 'https://evil', 'https://a.ru/"onclick', 'https://a.ru/ b', 'https:evil.ru', 'mailto:a@b.ru', 5, null, 'https://a.ru/' + 'я'.repeat(300)]) assert.equal(await link(u), 422, String(u));
  for (const b of [{}, { title: ' ', text: '' }, { title: 'я'.repeat(81) }, { text: 'я'.repeat(201) }, { title: ['x'] }, { title: 'x', place: 'left' }, { title: 'x', tone: '__proto__' }, { title: 'x', audience: 'vip' }, { title: 'x', enabled: 1 }, { title: 'x', closable: null }, { title: 'x', sort: 1.5 }, { title: 'x', link: 'https://a.ru' }, { title: 'x', link: { url: '/a' } }, { title: 'x', id: 7 }, { title: 'x', views: 99 }, { title: 'x', created_by: 'я' }, { title: 'x', audience: 'guests', place: 'account' }]) assert.ok((await S.no(422, 'POST', '', b)).error, JSON.stringify(b));
  const n = await S.add({ title: '<b>Скидка</b>\u0000\u2028 &', text: ' две\nстроки ', link: { label: '', url: '' } }); assert.deepEqual([n.title, n.text, n.link], ['<b>Скидка</b> &', 'две строки', null]);
  // черновик по шаблону сохраняется, включить его нельзя
  const d = await S.must('POST', '', { title: 'Скидка [сколько] %', text: 'x', link: { label: 'Да', url: 'https://[адрес регистрации]' } }); assert.equal((await S.no(422, 'PATCH', '/' + d.id, { rev: 1, enabled: true })).fields.title, 'Замените подсказки в квадратных скобках'); await S.no(422, 'PATCH', '/' + d.id, { rev: 1, title: 'x', enabled: true }); await S.no(422, 'POST', '', { title: 'x', link: { label: 'Да', url: 'javascript:[x]' } });
});

test('правки: ревизия, чужая правка, частичная правка, удаление, журнал', async t => {
  const S = await open(t), n = await S.add({ title: 'Первое', text: 'текст', sort: 3 }), id = '/' + n.id; assert.deepEqual([n.rev, n.created_by.email, n.views, n.clicks], [1, MANAGER, 0, 0]);
  const p = await S.must('PATCH', id, { rev: 1, enabled: false }); assert.deepEqual([p.rev, p.state, p.text, p.sort], [2, 'draft', 'текст', 3]); assert.deepEqual(await S.see(), []);
  const c = await S.no(409, 'PATCH', id, { rev: 1, title: 'Поздно' }); assert.equal(c.notice.rev, 2); await S.no(422, 'PATCH', id, { title: 'x' }); await S.no(422, 'PATCH', id, { rev: '2', title: 'x' }); assert.equal((await S.must('PATCH', id, { rev: 2, title: 'Первое' })).rev, 2);
  const two = await Promise.all([1, 2].map(i => S.as('PATCH', id, { rev: 2, title: 'Двое ' + i }))); assert.deepEqual(two.map(r => r.status).sort(), [200, 409]);
  await S.no(404, 'PATCH', '/999', { rev: 1 }); await S.no(404, 'DELETE', '/x'); await S.must('DELETE', id); await S.no(404, 'DELETE', id);
  const { rows } = await S.ok('GET', '/admin/journal?kind=notice', undefined, { token: S.manager }); assert.deepEqual(rows.map(r => [r.to, r.subject.replace(/Двое \d/, 'Двое'), r.state]), [[MANAGER, 'Объявление «Двое»: удалено', 'sent'], [MANAGER, 'Объявление «Двое»: изменено', 'sent'], [MANAGER, 'Объявление «Первое»: выключено', 'sent'], [MANAGER, 'Объявление «Первое»: создано и включено', 'sent']]); assert.equal(S.db.prepare('SELECT count(*) n FROM outbox').get().n, 0);
});

test('счётчики: показы и переходы, сотрудники не в счёт, частые запросы молча пропускаются', async t => {
  const S = await open(t), n = await S.add({ audience: 'dealer' }), off = await S.add({ enabled: false }), hit = (id, kind, o) => S.call('POST', `/notices/${id}/hit`, { kind }, o), now = async id => { const x = (await S.as('GET', '')).data.notices.find(x => x.id === id); return [x.views, x.clicks, x.rev]; };
  for (const k of ['view', 'view', 'click']) assert.deepEqual((await hit(n.id, k)).data, { ok: true }); await hit(n.id, 'view', { token: S.manager }); await hit(off.id, 'view'); assert.deepEqual((await hit(12345, 'view')).data, { ok: true }); assert.deepEqual((await hit('__proto__', 'view')).data, { ok: true }); assert.equal((await hit(n.id, 'constructor')).status, 422);
  assert.deepEqual(await now(n.id), [2, 1, 1]); assert.deepEqual(await now(off.id), [0, 0, 1]); for (let i = 0; i < 310; i++) await hit(n.id, 'view', { ip: '10.9.9.9' }); assert.deepEqual(await now(n.id), [302, 1, 1]);
  assert.ok(!JSON.stringify(S.db.prepare('SELECT * FROM notices').all()).includes('10.9.9.9'));
});
