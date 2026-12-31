import test from 'node:test';
import assert from 'node:assert/strict';
import { start, until, REQ, PDF, INN2, MANAGER } from './helpers.mjs';

const price = (d, sku) => d.items.find(i => i.sku === sku).price;

test('полный путь: регистрация, проверка, цены, заказ, счёт, статусы, повтор', async t => {
  const S = await start(t); await S.prices();
  const guest = await S.ok('GET', '/catalog');
  assert.equal(guest.access, 'guest'); assert.equal(guest.items.length, 4); assert.ok(guest.items.every(i => !('price' in i)));

  const token = await S.register('ivan@romashka.test');
  const sale = await until(() => S.mails.find(m => m.to === 'sales@duotec.test'), 'письмо менеджеру');
  assert.match(sale.subject, /новая регистрация, ООО «Ромашка»/); assert.match(sale.text, /7707083893/); assert.match(sale.text, /\+7 900 000-00-00/);
  const me = await S.ok('GET', '/me', undefined, { token });
  assert.equal(me.company.status, 'pending'); assert.ok(!('tier' in me.company)); assert.equal(me.company.requisites_ok, false);
  const pend = await S.ok('GET', '/catalog', undefined, { token });
  assert.equal(pend.access, 'pending'); assert.ok(pend.items.every(i => !('price' in i)));
  assert.equal((await S.order(token)).status, 403);

  const c = await S.company('ivan@romashka.test');
  for (const [tier, discount, mb, bcs] of [['base', 0, 100000, 33333], ['installer', 0, null, null], ['integrator', 0, 85000, 30000], ['dealer', 0, 75000, 20000], ['partner', 0, null, null], ['partner', 30, 70000, 23333], ['partner', 12.5, 87500, 29166]]) {
    await S.edit(c.id, { status: 'approved', tier, discount });
    const d = await S.ok('GET', '/catalog', undefined, { token });
    assert.equal(d.access, 'approved'); assert.equal(price(d, 'DTM-MB'), mb, tier); assert.equal(price(d, 'DTA-BCS'), bcs, tier); assert.equal(price(d, 'DTM-MC'), null);
  }
  assert.equal(S.mails.filter(m => /доступ к ценам/.test(m.subject)).length, 1, 'письмо об открытии доступа одно');
  await until(() => S.mails.some(m => /изменился уровень цен/.test(m.subject) && /Дилер/.test(m.text)), 'письмо о новом уровне');
  await S.ok('PUT', `/admin/companies/${c.id}/prices/DTM-MB`, { price: 55500 }, { token: S.manager });
  assert.equal(price(await S.ok('GET', '/catalog', undefined, { token }), 'DTM-MB'), 55500);
  await S.ok('PUT', `/admin/companies/${c.id}/prices/DTM-MB`, { price: null }, { token: S.manager });
  await S.edit(c.id, { tier: 'dealer' });

  const early = await S.order(token); assert.equal(early.status, 409); assert.equal(early.data.need, 'requisites');
  const bad = await S.call('PUT', '/me/requisites', { ...REQ, account: '40702810300000000001' }, { token }); assert.equal(bad.status, 422); assert.ok(bad.data.fields.account);
  await S.ok('PUT', '/me/requisites', REQ, { token });

  const r = await S.order(token, [{ sku: 'DTM-MB', qty: 2, price: 75000 }, { sku: 'DTA-BCS', qty: 1, price: 20000 }], { comment: 'Диапазоны LATAM\r\nПрошивка под Wialon' });
  assert.equal(r.status, 200); const o = r.data.order;
  assert.match(o.number, /^DT-\d{5}$/); assert.equal(o.status, 'new'); assert.equal(o.total, 170000); assert.equal(o.invoice, null);
  const own = await until(() => S.mails.find(m => m.to === 'ivan@romashka.test' && m.subject.includes(o.number)), 'письмо клиенту'); assert.match(own.text, /1 700,00 ₽/);
  const toMan = await until(() => S.mails.find(m => m.to === 'sales@duotec.test' && m.subject.includes(o.number)), 'письмо о заказе'); assert.match(toMan.text, /Дилер/); assert.match(toMan.text, /Диапазоны LATAM\nПрошивка под Wialon/);
  assert.equal((await S.call('GET', `/orders/${o.id}/invoice`, undefined, { token })).status, 404);

  assert.equal((await S.call('PATCH', `/admin/orders/${o.id}`, { status: 'invoiced' }, { token: S.manager })).status, 409, 'без PDF статус «Счёт выставлен» нельзя');
  await S.ok('PATCH', `/admin/orders/${o.id}`, { status: 'processing', prices: { 'DTM-MB': 74000 } }, { token: S.manager });
  assert.equal((await S.call('PUT', `/admin/orders/${o.id}/invoice`, Buffer.from('<html>'), { token: S.manager })).status, 422);
  await S.ok('PUT', `/admin/orders/${o.id}/invoice?number=${encodeURIComponent('СЧ-15')}`, PDF, { token: S.manager });
  assert.equal((await S.call('PATCH', `/admin/orders/${o.id}`, { prices: { 'DTM-MB': 1 } }, { token: S.manager })).status, 409, 'после счёта цены не меняются');
  const pdf = await S.call('GET', `/orders/${o.id}/invoice`, undefined, { token });
  assert.deepEqual(pdf.buf, PDF); assert.equal(pdf.headers.get('content-type'), 'application/pdf'); assert.match(pdf.headers.get('content-disposition'), /^attachment/);
  // Счёт можно заменить, клиент получит письмо и новый файл
  const pdf2 = Buffer.concat([PDF, PDF]); await S.ok('PUT', `/admin/orders/${o.id}/invoice`, pdf2, { token: S.manager });
  assert.deepEqual((await S.call('GET', `/orders/${o.id}/invoice`, undefined, { token })).buf, pdf2);
  await until(() => S.mails.find(m => /счёт обновлён/.test(m.subject)), 'письмо о новом счёте');
  for (const status of ['paid', 'assembling', 'shipped']) await S.ok('PATCH', `/admin/orders/${o.id}`, { status }, { token: S.manager });
  const [done] = (await S.ok('GET', '/orders', undefined, { token })).orders;
  assert.equal(done.status, 'shipped'); assert.equal(done.total, 168000); assert.deepEqual(done.events.map(e => e.status), ['new', 'processing', 'invoiced', 'paid', 'assembling', 'shipped']); assert.equal(done.payment_status, 'paid'); assert.equal(done.tracking, null); assert.equal(done.comment, 'Диапазоны LATAM\nПрошивка под Wialon'); assert.ok(!('actor' in done.events[0]) && !('buyer' in done));
  await until(() => S.mails.find(m => /: отгружен/.test(m.subject)), 'письмо об отгрузке');

  // «Повторить заказ» кладёт те же товары в корзину и берёт сегодняшние цены
  const again = await S.order(token, done.items.map(i => ({ sku: i.sku, qty: i.qty, price: i.sku === 'DTM-MB' ? 75000 : 20000 })));
  assert.equal(again.status, 200); assert.notEqual(again.data.order.number, o.number);
});

test('заказ: повтор запроса, изменившаяся цена, цена не задана, снятый товар', async t => {
  const S = await start(t); await S.prices(); const { token } = await S.client('a@a.test');
  const body = { key: 'same-key-1234567890', items: [{ sku: 'DTM-MB', qty: 1, price: 75000 }] };
  const rs = await Promise.all(Array.from({ length: 5 }, () => S.ok('POST', '/orders', body, { token })));
  assert.equal(new Set(rs.map(r => r.order.id)).size, 1); assert.equal((await S.ok('GET', '/orders', undefined, { token })).orders.length, 1);

  const old = await S.order(token, [{ sku: 'DTM-MB', qty: 1, price: 74999 }]); assert.equal(old.status, 409); assert.equal(old.data.need, 'prices');
  const cheat = await S.order(token, [{ sku: 'DTM-MC', qty: 1, price: 1 }]); assert.equal(cheat.status, 409);
  const mixed = await S.order(token, [{ sku: 'DTM-MB', qty: 1, price: 75000 }, { sku: 'DTM-MC', qty: 3, price: null }]);
  assert.equal(mixed.status, 200); assert.equal(mixed.data.order.total, null);
  await S.ok('PATCH', `/admin/orders/${mixed.data.order.id}`, { prices: { 'DTM-MC': 10000 } }, { token: S.manager });
  assert.equal((await S.ok('GET', '/orders', undefined, { token })).orders[0].total, 105000);

  await S.ok('PATCH', '/admin/products/DTM-MB', { active: false }, { token: S.manager });
  const gone = await S.order(token); assert.equal(gone.status, 409); assert.equal(gone.data.need, 'cart');
  for (const items of [[], null, 'x', {}, [{ sku: 'DTA-BCS', qty: 0, price: 20000 }], [{ sku: 'DTA-BCS', qty: 1.5, price: 20000 }], [{ sku: 'DTA-BCS', qty: '1', price: 20000 }], [{ sku: 'DTA-BCS', qty: 1, price: 20000 }, { sku: 'DTA-BCS', qty: 1, price: 20000 }]]) assert.equal((await S.order(token, items)).status, 422, JSON.stringify(items));
  assert.equal((await S.order(token, [{ sku: 'DTA-BCS', qty: 1, price: 20000 }], { key: 'short' })).status, 422);
});

test('второй сотрудник: объединение с проверенной компанией', async t => {
  const S = await start(t); await S.prices(); const first = await S.client('boss@a.test');
  await S.ok('PATCH', `/admin/companies/${first.id}`, { note: 'Договор 5' }, { token: S.manager });
  const token = await S.register('second@a.test', { webconf_id: 'WC-77' }), n = S.mails.length, dup = await S.company('second@a.test');
  assert.deepEqual(dup.same_inn, [first.id]);
  const alien = await S.register('other@b.test', { inn: INN2 }), other = await S.company('other@b.test');
  assert.equal((await S.call('POST', `/admin/companies/${other.id}/merge`, { into: first.id }, { token: S.manager })).status, 422, 'ИНН разные');
  for (const into of [dup.id, null, {}, 'x', 99999]) assert.ok([404, 422].includes((await S.call('POST', `/admin/companies/${dup.id}/merge`, { into }, { token: S.manager })).status));

  await S.ok('PATCH', `/admin/companies/${dup.id}`, { note: 'Отдел закупок' }, { token: S.manager });
  await S.ok('POST', `/admin/companies/${dup.id}/merge`, { into: first.id }, { token: S.manager });
  await S.box.run(); assert.ok(!S.mails.slice(n).some(m => /@a\.test/.test(m.to) && !/код для/.test(m.subject)), 'объединение никому не пишет');
  const c = await S.company('boss@a.test'); assert.equal(c.users.length, 2); assert.equal(c.webconf_id, 'WC-77'); assert.equal(c.note, 'Договор 5\nОтдел закупок'); assert.deepEqual(c.same_inn, []);
  assert.equal(price(await S.ok('GET', '/catalog', undefined, { token }), 'DTM-MB'), 75000);
  const o = (await S.order(token)).data.order;
  assert.equal((await S.ok('GET', '/orders', undefined, { token: first.token })).orders[0].id, o.id, 'заказы компании общие');
  assert.deepEqual((await S.ok('GET', '/orders', undefined, { token: alien })).orders, []);
});

test('объединение переносит заказы, даже если ключи запросов совпали', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test'), b = await S.client('b@a.test');
  for (const token of [a.token, b.token]) assert.equal((await S.order(token, undefined, { key: 'one-and-the-same-key' })).status, 200);
  await S.ok('POST', `/admin/companies/${b.id}/merge`, { into: a.id }, { token: S.manager });
  assert.equal((await S.ok('GET', '/orders', undefined, { token: a.token })).orders.length, 2);
});

test('профиль и ID WebConfigurator', async t => {
  const S = await start(t), token = await S.register('a@a.test'), me = () => S.ok('GET', '/me', undefined, { token });
  assert.equal((await S.call('PATCH', '/me', { name: '', phone: '1' }, { token })).status, 422);
  await S.ok('PATCH', '/me', { name: 'Пётр', phone: '+7 900 111-11-11', webconf_id: 'WC-1' }, { token });
  assert.equal((await me()).company.webconf_id, 'WC-1'); assert.equal((await me()).company.webconf_state, 'claimed');
  await S.ok('PATCH', '/me', { name: 'Пётр', phone: '+7 900 111-11-11', webconf_id: 'WC-2' }, { token });
  assert.equal((await me()).company.webconf_id, 'WC-1', 'привязанный ID меняет только менеджер');
  const c = await S.company('a@a.test'); await S.edit(c.id, { status: 'approved' }); assert.equal((await me()).company.webconf_state, 'linked');
  await S.edit(c.id, { webconf_id: 'WC-3' }); assert.equal((await me()).company.webconf_id, 'WC-3');
});

test('менеджер входит и через форму регистрации, клиентом не становится', async t => {
  const S = await start(t); const n = S.mails.length; await S.ok('POST', '/register', S.form(MANAGER));
  const { token } = await S.ok('POST', '/code', { login: MANAGER, code: await S.code(MANAGER, n) });
  assert.equal((await S.ok('GET', '/catalog', undefined, { token })).access, 'manager'); assert.deepEqual((await S.state()).companies, []);
});

test('объединение переносит реквизиты, если у основной компании их нет', async t => {
  const S = await start(t); await S.register('boss@a.test'); const first = await S.company('boss@a.test'), token = await S.register('acc@a.test'); await S.ok('PUT', '/me/requisites', REQ, { token });
  const dup = await S.company('acc@a.test'); await S.ok('POST', `/admin/companies/${dup.id}/merge`, { into: first.id }, { token: S.manager });
  assert.deepEqual((await S.company('boss@a.test')).requisites, REQ); assert.equal((await S.company('boss@a.test')).requisites_ok, true);
  const other = await S.register('new@a.test'); await S.ok('PUT', '/me/requisites', { ...REQ, bank: 'Другой банк' }, { token: other }); const d2 = await S.company('new@a.test');
  await S.ok('POST', `/admin/companies/${d2.id}/merge`, { into: first.id }, { token: S.manager }); assert.equal((await S.company('boss@a.test')).requisites.bank, REQ.bank, 'заполненные реквизиты не затираются');
});

test('оплата с отсрочкой и номер отправления', async t => {
  const S = await start(t); await S.prices(); const { token } = await S.client('a@a.test'), o = (await S.order(token)).data.order;
  const edit = (b, st = 200) => S.call('PATCH', `/admin/orders/${o.id}`, b, { token: S.manager }).then(r => assert.equal(r.status, st, JSON.stringify(r.data))), mine = async () => (await S.ok('GET', '/orders', undefined, { token })).orders[0], mails = async re => { await S.box.run(); return S.mails.filter(m => m.to === 'a@a.test' && re.test(m.subject)); };
  assert.equal(o.payment_status, 'unpaid'); assert.equal(o.tracking, null);
  const tracking = { carrier: 'СДЭК', number: '1234567890', url: 'https://www.cdek.ru/ru/tracking?order_id=1234567890' };
  await edit({ status: 'shipped', tracking }); assert.deepEqual((await mine()).tracking, tracking); assert.equal((await mine()).payment_status, 'unpaid');
  const [m] = await mails(/отгружен/); assert.match(m.text, /СДЭК, номер отправления 1234567890/); assert.equal((await mails(/номер отправления/)).length, 0, 'одно письмо, а не два');
  await edit({ tracking }); assert.equal((await mails(/номер отправления/)).length, 0); await edit({ tracking: { carrier: 'СДЭК', number: '777' } }); assert.equal((await mails(/номер отправления/)).length, 1); assert.equal((await mine()).tracking.url, null);
  await edit({ payment_status: 'paid' }); await edit({ payment_status: 'paid' }); const v = await mine(); assert.equal(v.status, 'shipped'); assert.equal(v.payment_status, 'paid'); assert.deepEqual(v.events.map(e => e.status), ['new', 'shipped', 'paid']);
  await edit({ payment_status: 'unpaid', tracking: null, external_id: 'УТ-15' }); const w = await mine(); assert.equal(w.payment_status, 'unpaid'); assert.equal(w.tracking, null); assert.equal((await S.state()).orders[0].external_id, 'УТ-15');
  for (const bad of [{ payment_status: 'half' }, { tracking: { carrier: 'СДЭК' } }, { tracking: { number: '1' } }, { tracking: 'x' }, { tracking: { ...tracking, url: 'javascript:alert(1)' } }, { tracking: { ...tracking, url: 'https://a b' } }, { external_id: 5 }]) await edit(bad, 422);
});
