// Роли, таблица характеристик, история и согласование
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { access } from '../content.mjs';
import { INN, KEY, MANAGER, REQ, start, until } from './helpers.mjs';

const SITE = new URL('../..', import.meta.url).pathname, E = { author: 'author@duotec.test', editor: 'editor@duotec.test', manager: 'sales2@duotec.test', admin: 'boss@duotec.test' };
const open = async (t, env) => {
  const S = await start(t, { SITE_SRC: SITE, ...env }); S.tok = { root: S.manager };
  S.as = (who, m, p, b) => S.call(m, '/admin' + p, b, { token: S.tok[who] }); S.must = async (who, m, p, b) => { const r = await S.as(who, m, p, b); assert.equal(r.status, 200, `${who} ${m} ${p}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
  S.no = async (code, who, m, p, b) => { const r = await S.as(who, m, p, b); assert.equal(r.status, code, `${who} ${m} ${p}: ${r.status} ${JSON.stringify(r.data)}`); assert.ok(r.data.error); return r.data; };
  S.hire = async (role, email = E[role]) => { await S.must('root', 'PUT', `/staff/${email}`, { name: `Сотрудник ${role}`, role, active: true }); S.tok[role] = await S.login(email); };
  S.card = async (id, who = 'root') => { const c = await S.must(who, 'GET', '/cards'); return [...c.dtm.cards, ...c.dta.cards, ...c.special.cards].find(x => x.id === id); };
  S.mailTo = (email, re) => S.mails.filter(m => m.to === email && re.test(m.subject));
  return S;
};

test('права: каждый адрес сервера проверен для каждой роли', async t => {
  const S = await open(t); for (const r of Object.keys(E)) await S.hire(r); S.tok.client = (await S.client('c@duotec.test')).token;
  const src = ['app', 'cards', 'notices', 'news'].map(f => { try { return readFileSync(new URL(`../${f}.mjs`, import.meta.url), 'utf8'); } catch { return ''; } }).join('\n');
  const routes = [...src.matchAll(/\b(?:on|m)\((?:'([\w.|]+)'|(PROPOSE)), '(\w+)', '(\/admin[^']*)'/g)].map(m => [m[1] || 'cards.edit|cards.propose', m[3], m[4].replace(/:sku|:id/g, '999').replace(':email', 'x@y.zz')]); assert.ok(routes.length > 30, routes.length);
  for (const [need, method, path] of routes) {
    const p = '/api' + path, call = who => S.call(method, path, ['GET', 'DELETE'].includes(method) ? undefined : {}, { token: S.tok[who] });
    assert.equal((await S.call(method, path)).status, 401, p); assert.equal((await S.call(method, path, undefined, { key: KEY })).status, 401, p); assert.equal((await call('client')).status, 403, `client ${method} ${p}`);
    for (const role of Object.keys(E)) { const ok = need === 'team' || need.split('|').some(x => access.CAN[role].includes(x)), r = await call(role); assert.equal(r.status !== 403, ok, `${role} ${method} ${p}: ${r.status} ${JSON.stringify(r.data)}`); if (!ok) assert.match(r.data.error, /[а-яё]{4}/i); }
  }
});

test('кто не ведёт магазин, не видит компаний, заказов, цен и контактов', async t => {
  const S = await open(t); for (const r of ['author', 'editor', 'manager']) await S.hire(r);
  const c = await S.register('buyer@duotec.test'); await S.call('PUT', '/me/requisites', REQ, { token: c }); const id = (await S.company('buyer@duotec.test')).id; await S.edit(id, { status: 'approved', note: 'тайная заметка' });
  await S.must('root', 'PATCH', '/products/DTM-MB', { price_base: 777700, external_1c_id: 'guid-77' }); await S.must('root', 'PUT', '/rules', { rules: [{ category: 'dtm:M', tier: 'dealer', percent: -25, round_to: 100 }] });
  await S.ok('POST', '/orders', { key: 'к'.repeat(20), items: [{ sku: 'DTM-MB', qty: 1, price: 777700 }] }, { token: c });
  for (const who of ['author', 'editor']) {
    const s = await S.must(who, 'GET', '/state'), all = JSON.stringify([s, await S.must(who, 'GET', '/cards'), await S.must(who, 'GET', '/history'), await S.must(who, 'GET', '/proposals')]);
    assert.deepEqual([s.companies, s.orders, s.rules, s.problems], [[], [], [], []]); assert.ok(s.products.length > 5); for (const x of ['7777', 'guid-77', 'тайная', 'buyer@', INN, 'price_base', 'effective', 'external_1c', 'Ромашка']) assert.ok(!all.includes(x), `${who}: ${x}`);
    assert.deepEqual((await S.card('dtm-mb', who)).product, { active: true, has_price: true, orders_open: 1 }); assert.deepEqual(s.me, { email: E[who], name: `Сотрудник ${who}`, role: who, admin: false, can: access.CAN[who] });
    const cat = await S.ok('GET', '/catalog', undefined, { token: S.tok[who] }); assert.equal(cat.access, 'manager'); assert.ok(cat.items.every(i => !('price' in i)));
  }
  const m = await S.must('manager', 'GET', '/state'); assert.equal(m.companies.length, 1); assert.equal(m.orders.length, 1); assert.deepEqual((await S.card('dtm-mb', 'manager')).product, { active: true, has_price: true, orders_open: 1, price_base: 777700 });
  await S.must('root', 'PATCH', '/orders/1', { status: 'cancelled' }); assert.equal((await S.card('dtm-mb')).product.orders_open, 0);
});

test('сотрудники: письмо, смена роли и отключение сразу, себя и .env изменить нельзя', async t => {
  const S = await open(t, { MANAGER_EMAILS: 'env-m@duotec.test', ADMIN_EMAILS: MANAGER }); await S.hire('author'); assert.match(S.mailTo(E.author, /доступ к панели/)[0].text, /Роль: Автор[^]*manager\//); S.tok.m = await S.login('env-m@duotec.test');
  assert.equal((await S.must('m', 'GET', '/state')).me.role, 'manager'); await S.no(403, 'm', 'GET', '/staff'); assert.equal((await S.must('root', 'GET', '/state')).me.role, 'admin');
  const put = (email, b) => S.as('root', 'PUT', `/staff/${email}`, b);
  for (const [email, b, code] of [['плохо', { name: 'А', role: 'author' }, 422], [E.editor, { name: '', role: 'author' }, 422], [E.editor, { name: 'А', role: 'бог' }, 422], [E.editor, { name: 'А', role: '__proto__' }, 422], [E.editor, { name: 'А', role: 'author', active: 'да' }, 422], ['env-m@duotec.test', { role: 'admin' }, 409], ['env-m@duotec.test', { active: false }, 409], [MANAGER, { role: 'manager' }, 409], [MANAGER, { active: false }, 409]]) assert.equal((await put(email, b)).status, code, JSON.stringify([email, b]));
  assert.equal((await put('env-m@duotec.test', { name: 'Ольга' })).status, 200); const { staff } = await S.must('root', 'GET', '/staff');
  assert.deepEqual(staff.map(x => [x.email, x.name, x.role, x.active, x.source, !!x.last_at]), [[MANAGER, 'Администратор', 'admin', true, 'env', true], ['env-m@duotec.test', 'Ольга', 'manager', true, 'env', true], [E.author, 'Сотрудник author', 'author', true, 'panel', true]]);
  await S.hire('admin'); assert.equal((await S.as('admin', 'PUT', `/staff/${E.admin}`, { role: 'editor' })).status, 409); assert.equal((await S.as('admin', 'PUT', `/staff/${MANAGER}`, { active: false })).status, 409);
  // роль меняется в открытой сессии, отключение удаляет вход
  await S.no(403, 'author', 'PATCH', '/orders/1', {}); await put(E.author, { role: 'manager' }); await S.no(404, 'author', 'PATCH', '/orders/1', {}); await put(E.author, { active: false }); await S.no(401, 'author', 'GET', '/state');
  assert.equal((await S.as('root', 'GET', '/staff')).data.staff.find(x => x.email === E.author).active, false); const n = S.mails.length; await S.ok('POST', '/login', { login: E.author }); await new Promise(r => setTimeout(r, 50)); const c = S.mails.slice(n).find(m => m.to === E.author);
  if (c) { const { token } = await S.ok('POST', '/code', { login: E.author, code: c.subject.match(/\d{6}/)[0] }); assert.equal((await S.call('GET', '/admin/state', undefined, { token })).status, 403); }
});

test('клиент компании стал сотрудником: прежний вход укорочен, право появилось сразу', async t => {
  const S = await open(t), token = await S.register('both@duotec.test'); S.tok.both = token; await S.no(403, 'both', 'GET', '/state');
  await S.must('root', 'PUT', '/staff/both@duotec.test', { name: 'Клиент и редактор', role: 'editor' }); assert.equal((await S.must('both', 'GET', '/state')).me.role, 'editor'); assert.equal((await S.ok('GET', '/catalog', undefined, { token })).access, 'manager');
  assert.ok(S.db.prepare("SELECT max(expires_at) t FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = 'both@duotec.test'").get().t < new Date(Date.now() + 7.1 * 864e5).toISOString());
  const n = S.mails.length; await S.ok('POST', '/register', S.form('both@duotec.test', { company: 'Чужая' })); await until(() => S.mails.length > n); assert.equal(S.db.prepare('SELECT count(*) n FROM companies').get().n, 1);
});

test('таблица: несколько моделей сразу, все ошибки вместе, всё или ничего', async t => {
  const S = await open(t); await S.hire('editor'); const mb = await S.card('dtm-mb'), bws = await S.card('dta-bas');
  const r = await S.must('editor', 'PATCH', '/cards', { note: ' Уточнили по паспорту ', changes: [{ id: 'dtm-mb', rev: mb.rev, cells: { 5: 'BLE 5.2', 3: mb.values[3] }, name: 'DTM MB2' }, { id: 'dta-bas', rev: bws.rev, cells: { 0: 'Угол', 9: '' } }] });
  assert.deepEqual(r.changes, [{ id: 'dtm-mb', name: 'DTM MB2', field: 'name', from: 'DTM MB', to: 'DTM MB2' }, { id: 'dtm-mb', name: 'DTM MB2', field: 'cells', row: 5, from: mb.values[5], to: 'BLE 5.2' }, { id: 'dta-bas', name: 'DTA BAS', field: 'cells', row: 0, from: bws.values[0], to: 'Угол' }, { id: 'dta-bas', name: 'DTA BAS', field: 'cells', row: 9, from: bws.values[9], to: '—' }]);
  assert.deepEqual(r.cards.map(c => c.rev), [mb.rev + 1, bws.rev + 1]); assert.equal(((await S.state()).products.find(p => p.sku === 'DTM-MB')).name, 'DTM MB2');
  const { rows } = await S.must('editor', 'GET', '/history'); assert.equal(rows.length, 2); assert.deepEqual([rows[1].card, rows[1].kind, rows[1].note, rows[1].by, rows[1].changes.length], ['dtm-mb', 'edit', 'Уточнили по паспорту', { email: E.editor, name: 'Сотрудник editor' }, 2]);
  const bad = await S.no(422, 'editor', 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 1, cells: { 4: 'x'.repeat(301), 1: ' ', 0: 'Архив', 77: 'x', 6: 5, 7: 'годится' }, series: 'Ю' }, { id: 'dtm-mb', rev: 2, name: 'dtm mc', status: 'archive' }, { id: 'нет', rev: 1, cells: {} }] });
  assert.deepEqual(bad.errors.map(e => [e.id, e.field, e.row]).sort(), [['dtm-mc', 'cells', 0], ['dtm-mc', 'cells', 1], ['dtm-mc', 'cells', 4], ['dtm-mc', 'cells', 6], ['dtm-mc', 'cells', 77], ['dtm-mc', 'series', undefined], ['dtm-mb', 'name', undefined], ['dtm-mb', 'replacement', undefined], ['нет', 'id', undefined]].sort()); assert.ok(bad.errors.every(e => e.text.length > 5));
  assert.equal((await S.card('dtm-mc')).rev, 1); assert.equal((await S.must('root', 'GET', '/history')).rows.length, 2);
  for (const b of [{}, { changes: [] }, { changes: [null] }, { changes: [{ rev: 1 }] }, { changes: [{ id: 'dtm-mc', name: 'DTM Q' }] }, { changes: [{ id: 'dtm-mc', rev: 1, sku: 'X' }] }, { changes: [{ id: 'dtm-mc', rev: 1 }, { id: 'dtm-mc', rev: 1 }] }, { changes: [{ id: 'dtm-mc', rev: 1, cells: [] }] }]) await S.no(422, 'editor', 'PATCH', '/cards', b);
  // dry считает, но не пишет
  const d = await S.must('editor', 'PATCH', '/cards', { dry: true, changes: [{ id: 'dtm-mc', rev: 1, sort: 5 }] }); assert.equal(d.changes.length, 1); assert.equal((await S.card('dtm-mc')).rev, 1);
  // правка без изменений ничего не пишет
  assert.deepEqual(await S.must('editor', 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 1, series: 'm' }] }), { cards: [], changes: [] });
});

test('таблица: снять модель и сразу переставить замену, обменять названия', async t => {
  const S = await open(t), old = (await S.must('root', 'GET', '/cards')).dtm.cards.filter(c => c.replacement === 'dtm-sc'); assert.ok(old.length);
  await S.no(422, 'root', 'PATCH', '/cards', { changes: [{ id: 'dtm-sc', rev: 1, status: 'archive', replacement: 'dtm-mc' }] });
  const r = await S.must('root', 'PATCH', '/cards', { changes: [{ id: 'dtm-sc', rev: 1, status: 'archive', replacement: 'dtm-mc' }, ...old.map(c => ({ id: c.id, rev: 1, replacement: 'dtm-mc' })), { id: 'dtm-mb', rev: 1, name: 'DTM MF' }, { id: 'dtm-mf', rev: 1, name: 'DTM MB' }] });
  assert.equal(r.cards.find(c => c.id === 'dtm-sc').values[0], 'Снята с производства'); assert.ok(!r.changes.some(c => c.row === 0)); assert.equal((await S.state()).products.find(p => p.sku === 'DTM-SC').active, 0);
});

test('расхождения: только в той же ячейке, с автором и чужим значением; force записывает поверх', async t => {
  const S = await open(t); await S.hire('editor'); const c = await S.card('dtm-mc'), send = (who, cells, o = {}) => S.as(who, 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 1, cells, ...o.f }], ...o.b });
  assert.equal((await send('root', { 5: 'моё', 6: 'шесть' })).status, 200); assert.equal((await send('editor', { 7: 'другая ячейка' })).status, 200); assert.equal((await send('editor', { 5: 'моё' })).status, 200);
  const r = await send('editor', { 5: 'чужое', 8: 'ещё' }); assert.equal(r.status, 409); const { at, ...x } = r.data.conflicts[0]; assert.deepEqual(x, { id: 'dtm-mc', name: 'DTM MC', field: 'cells', row: 5, yours: 'чужое', theirs: 'моё', by: { email: MANAGER, name: 'Администратор' } }); assert.match(at, /^\d{4}-/); assert.equal(r.data.conflicts.length, 1);
  assert.equal((await S.card('dtm-mc')).values[8], c.values[8]); assert.equal((await send('editor', { 5: 'чужое', 8: 'ещё' }, { b: { force: true } })).status, 200); assert.equal((await S.card('dtm-mc')).values[5], 'чужое');
  // вернули как было: спорить не о чем
  assert.equal((await S.as('root', 'PATCH', '/cards/dtm-mc', { values: c.values })).status, 200); assert.equal((await send('editor', { 5: 'снова' })).status, 200);
  // одиночная правка с rev спорит так же, без rev работает как раньше
  assert.equal((await S.as('editor', 'PATCH', '/cards/dtm-mc', { rev: 1, values: c.values.with(5, 'поздно') })).status, 409); assert.equal((await S.as('editor', 'PATCH', '/cards/dtm-mc', { values: c.values.with(5, 'поздно') })).status, 200);
  // у спецпроекта спорят отдельные поля
  await S.must('root', 'PATCH', '/cards/asn', { special: { title: 'АСН А' } }); assert.equal((await S.as('editor', 'PATCH', '/cards', { changes: [{ id: 'asn', rev: 1, special: { badge: 'Новое' } }] })).status, 200);
  const s = await S.as('editor', 'PATCH', '/cards', { changes: [{ id: 'asn', rev: 1, special: { title: 'АСН Б', badge: 'Новое' } }] }); assert.deepEqual([s.status, s.data.conflicts[0].yours, s.data.conflicts[0].theirs], [409, { title: 'АСН Б' }, { title: 'АСН А' }]);
});

test('история: страницы, возврат правки, возврат поверх чужой правки только с force', async t => {
  const S = await open(t); for (let i = 0; i < 5; i++) await S.must('root', 'PATCH', '/cards/dtm-mc', { sort: 1000 + i }); await S.must('root', 'PATCH', '/cards/dta-bas', { sort: 1 });
  const h = q => S.must('root', 'GET', '/history?' + q), a = (await h('card=dtm-mc&limit=2')).rows; assert.equal(a.length, 2); const b = (await h(`card=dtm-mc&limit=10&before=${a[1].id}`)).rows; assert.equal(b.length, 3); assert.ok(b[0].id < a[1].id); assert.equal((await h('')).rows.length, 6);
  for (const q of ['limit=0', 'limit=x', 'before=-1', 'before=1.5']) await S.no(422, 'root', 'GET', '/history?' + q); assert.deepEqual(Object.keys(a[0]), ['id', 'at', 'by', 'card', 'name', 'kind', 'note', 'changes']);
  const undo = (id, o = {}) => S.as('root', 'POST', `/history/${id}/undo`, o); let r = await undo(a[1].id); assert.equal(r.status, 409); assert.deepEqual([r.data.conflicts[0].yours, r.data.conflicts[0].theirs], [1002, 1004]);
  r = await undo(a[1].id, { force: true }); assert.equal(r.data.cards[0].sort, 1002); assert.equal((await h('limit=1')).rows[0].kind, 'restore'); assert.equal((await undo(999)).status, 404); assert.equal((await undo('x')).status, 422);
  // статус возвращается вместе с заменой и продажей
  await S.must('root', 'PATCH', '/cards/dta-bas', { status: 'archive', replacement: 'dta-bcs' }); const top = (await h('limit=1')).rows[0]; assert.deepEqual(top.changes.map(c => c.field), ['status', 'replacement']); await undo(top.id); const c = await S.card('dta-bas'); assert.deepEqual([c.status, c.replacement, c.product.active], ['active', null, true]);
  const n = await S.must('root', 'POST', '/cards', { kind: 'dta', name: 'DTA NEW', values: (await S.card('dta-bcs')).values }); const cr = (await h('limit=1')).rows[0]; assert.deepEqual([cr.kind, cr.card, cr.changes], ['create', n.card.id, []]); assert.equal((await undo(cr.id)).status, 409);
});

test('предложения: автор ничего не меняет сам, редактор принимает всё, часть или отклоняет', async t => {
  const S = await open(t); for (const r of ['author', 'editor', 'manager']) await S.hire(r); const mc = await S.card('dtm-mc');
  const send = (who, changes, note) => S.must(who, 'PATCH', '/cards', { changes, note }), P = q => S.must('editor', 'GET', '/proposals?state=' + q).then(r => r.proposals);
  const { proposal: p, cards } = await send('author', [{ id: 'dtm-mc', rev: 1, cells: { 5: 'BLE 6' } }, { id: 'dtm-mb', rev: 1, name: 'DTM MB3' }], 'По новому паспорту'); assert.equal(cards, undefined);
  assert.deepEqual([p.state, p.note, p.by.email, p.items.map(i => i.id), p.items[0].changes], ['open', 'По новому паспорту', E.author, ['dtm-mc', 'dtm-mb'], [{ field: 'cells', row: 5, from: mc.values[5], to: 'BLE 6', stale: false }]]); assert.equal((await S.card('dtm-mc')).rev, 1);
  // письмо всем, кто решает, и не чаще раза в час от одного автора
  await send('author', [{ id: 'dtm-sa', rev: 1, sort: 7 }]); await until(() => S.mailTo(E.editor, /новое предложение/).length); await S.box.run(); assert.equal(S.mailTo(E.editor, /новое предложение/).length, 1); assert.equal(S.mailTo(MANAGER, /новое предложение/).length, 1); assert.equal(S.mailTo(E.manager, /новое предложение/).length, 0);
  assert.equal((await S.must('editor', 'GET', '/state')).proposals, 2); assert.equal((await S.must('author', 'GET', '/state')).proposals, 2); assert.equal((await S.must('manager', 'GET', '/state')).proposals, 0); assert.deepEqual((await S.must('manager', 'GET', '/proposals')).proposals, []);
  // ошибки автор видит сразу; пустое предложение не создаётся
  await S.no(422, 'author', 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 1, cells: { 1: '' } }] }); await S.no(422, 'author', 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 1, series: 'M' }] });
  // чужое решать и отзывать нельзя
  await S.no(403, 'author', 'POST', `/proposals/${p.id}/accept`, {}); await S.no(404, 'manager', 'POST', `/proposals/${p.id}/withdraw`, {}); await S.no(403, 'editor', 'POST', `/proposals/${p.id}/withdraw`, {}); await S.no(422, 'editor', 'POST', `/proposals/${p.id}/reject`, { answer: ' ' });
  await S.must('root', 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 1, cells: { 5: 'BLE 5.4' } }] }); assert.equal((await P('open')).find(x => x.id === p.id).items[0].changes[0].stale, true);
  for (const only of [[], [2], ['0'], 'x']) await S.no(422, 'editor', 'POST', `/proposals/${p.id}/accept`, { only });
  const done = await S.must('editor', 'POST', `/proposals/${p.id}/accept`, { only: [1], answer: 'Название беру' }); assert.deepEqual([done.proposal.state, done.proposal.decided_by.email, done.proposal.items.map(i => !!i.skipped)], ['accepted', E.editor, [true, false]]); assert.equal((await S.card('dtm-mb')).name, 'DTM MB3'); assert.equal((await S.card('dtm-mc')).values[5], 'BLE 5.4');
  const h = (await S.must('author', 'GET', '/history?limit=1')).rows[0]; assert.deepEqual([h.kind, h.by.email, h.decided_by.email, h.note], ['proposal', E.author, E.editor, 'По новому паспорту']);
  await S.no(409, 'editor', 'POST', `/proposals/${p.id}/accept`, {}); await S.no(409, 'root', 'POST', `/proposals/${p.id}/reject`, { answer: 'поздно' }); await until(() => S.mailTo(E.author, /предложение принято/).length); assert.match(S.mailTo(E.author, /предложение принято/)[0].text, /DTM MB\b[^]*Не вошло: DTM MC[^]*Название беру/);
  const q = (await P('open'))[0]; await S.must('author', 'POST', `/proposals/${q.id}/withdraw`, {}); assert.equal((await P('open')).length, 0); assert.equal((await P('all')).length, 2); await S.no(422, 'editor', 'GET', '/proposals?state=x');
  // новая карточка от автора и правка одной карточки
  const n = await S.must('author', 'POST', '/cards', { kind: 'dtm', name: 'DTM ZZ', values: mc.values }); assert.equal(n.proposal.items[0].id, null); assert.equal(n.proposal.items[0].create.sku, 'DTM-ZZ'); assert.equal(await S.card('dtm-zz'), undefined); await S.must('editor', 'POST', `/proposals/${n.proposal.id}/accept`, {}); assert.equal((await S.card('dtm-zz')).name, 'DTM ZZ');
  const one = await S.must('author', 'PATCH', '/cards/dtm-zz', { series: 'Q' }); assert.equal(one.proposal.items[0].changes[0].to, 'Q'); await S.must('editor', 'POST', `/proposals/${one.proposal.id}/reject`, { answer: 'Серия верная' }); await until(() => S.mailTo(E.author, /отклонено/).length); await S.no(403, 'author', 'POST', '/cards/import', undefined);
});

test('принять предложение не может тот, кто потерял право; двое одновременно примут его один раз', async t => {
  const S = await open(t); for (const r of ['author', 'editor']) await S.hire(r); const make = async sort => (await S.must('author', 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 1, sort }] })).proposal.id;
  const id = await make(5); await S.must('root', 'PUT', `/staff/${E.editor}`, { role: 'author' }); await S.no(403, 'editor', 'POST', `/proposals/${id}/accept`, {}); await S.must('root', 'PUT', `/staff/${E.editor}`, { active: false }); await S.no(401, 'editor', 'POST', `/proposals/${id}/accept`, {}); assert.equal((await S.card('dtm-mc')).rev, 1);
  const two = await Promise.all([1, 2].map(() => S.as('root', 'POST', `/proposals/${id}/accept`, {}))); assert.deepEqual(two.map(r => r.status).sort(), [200, 409]); assert.equal((await S.card('dtm-mc')).rev, 2);
  // предложение, которое уже не проходит проверку, целиком остаётся открытым
  const n = async name => (await S.must('author', 'POST', '/cards', { kind: 'dta', name, values: (await S.card('dta-bcs')).values })).proposal.id, x = await n('DTA QQ'); await S.must('root', 'POST', '/cards', { kind: 'dta', name: 'DTA QQ', values: (await S.card('dta-bcs')).values }); await S.no(409, 'root', 'POST', `/proposals/${x}/accept`, {}); assert.equal((await S.must('root', 'GET', '/state')).proposals, 1);
});

test('Excel пишет историю, неопубликованные правки считаются по значениям', async t => {
  const S = await open(t); assert.deepEqual((await S.state()).publish.diff, []); const c = await S.card('dtm-mc'); await S.must('root', 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 1, cells: { 5: 'а', 6: 'б' } }] }); assert.deepEqual((await S.state()).publish.diff, [{ id: 'dtm-mc', name: 'DTM MC', n: 2 }]);
  await S.must('root', 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 2, cells: { 5: c.values[5] } }] }); assert.equal((await S.state()).publish.diff[0].n, 1); await S.must('root', 'PATCH', '/cards', { changes: [{ id: 'dtm-mc', rev: 3, cells: { 6: c.values[6] } }] }); assert.deepEqual((await S.state()).publish.diff, []);
});
