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
  for (const [tier, discount, mb, bcs] of [['base', 0, 100000, 33333], ['integrator', 0, 85000, 30000], ['dealer', 0, 75000, 20000], ['partner', 30, 70000, 23333], ['partner', 12.5, 87500, 29166]]) {
    await S.edit(c.id, { status: 'approved', tier, discount });
    const d = await S.ok('GET', '/catalog', undefined, { token });
    assert.equal(d.access, 'approved'); assert.equal(price(d, 'DTM-MB'), mb, tier); assert.equal(price(d, 'DTA-BCS'), bcs, tier); assert.equal(price(d, 'DTM-MC'), null);
  }
  assert.equal(S.mails.filter(m => /доступ к ценам/.test(m.subject)).length, 1, 'письмо об открытии доступа одно');
  await S.ok('PUT', `/admin/companies/${c.id}/prices/DTM-MB`, { price: 55500 }, { token: S.manager });
  assert.equal(price(await S.ok('GET', '/catalog', undefined, { token }), 'DTM-MB'), 55500);
  await S.ok('PUT', `/admin/companies/${c.id}/prices/DTM-MB`, { price: null }, { token: S.manager });
  await S.edit(c.id, { tier: 'dealer' });

  const early = await S.order(token); assert.equal(early.status, 409); assert.equal(early.data.need, 'requisites');
  const bad = await S.call('PUT', '/me/requisites', { ...REQ, account: '40702810300000000001' }, { token }); assert.equal(bad.status, 422); assert.ok(bad.data.fields.account);
  await S.ok('PUT', '/me/requisites', REQ, { token });

  const r = await S.order(token, [{ sku: 'DTM-MB', qty: 2, price: 75000 }, { sku: 'DTA-BCS', qty: 1, price: 20000 }], { comment: 'Нужно к пятнице' });
  assert.equal(r.status, 200); const o = r.data.order;
  assert.match(o.number, /^DT-\d{5}$/); assert.equal(o.status, 'new'); assert.equal(o.total, 170000); assert.equal(o.invoice, null);
  const own = await until(() => S.mails.find(m => m.to === 'ivan@romashka.test' && m.subject.includes(o.number)), 'письмо клиенту'); assert.match(own.text, /1 700,00 ₽/);
  const toMan = await until(() => S.mails.find(m => m.to === 'sales@duotec.test' && m.subject.includes(o.number)), 'письмо о заказе'); assert.match(toMan.text, /Дилер/); assert.match(toMan.text, /Нужно к пятнице/);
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
  for (const status of ['paid', 'shipped']) await S.ok('PATCH', `/admin/orders/${o.id}`, { status }, { token: S.manager });
  const [done] = (await S.ok('GET', '/orders', undefined, { token })).orders;
  assert.equal(done.status, 'shipped'); assert.equal(done.total, 168000); assert.deepEqual(done.events.map(e => e.status), ['new', 'processing', 'invoiced', 'paid', 'shipped']); assert.ok(!('actor' in done.events[0]) && !('buyer' in done));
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
  const token = await S.register('second@a.test', { webconf_id: 'WC-77' }), dup = await S.company('second@a.test');
  assert.deepEqual(dup.same_inn, [first.id]);
  const alien = await S.register('other@b.test', { inn: INN2 }), other = await S.company('other@b.test');
  assert.equal((await S.call('POST', `/admin/companies/${other.id}/merge`, { into: first.id }, { token: S.manager })).status, 422, 'ИНН разные');
  for (const into of [dup.id, null, {}, 'x', 99999]) assert.ok([404, 422].includes((await S.call('POST', `/admin/companies/${dup.id}/merge`, { into }, { token: S.manager })).status));

  await S.ok('POST', `/admin/companies/${dup.id}/merge`, { into: first.id }, { token: S.manager });
  await until(() => S.mails.find(m => m.to === 'second@a.test' && /доступ к ценам/.test(m.subject)), 'письмо второму сотруднику');
  const c = await S.company('boss@a.test'); assert.equal(c.users.length, 2); assert.equal(c.webconf_id, 'WC-77'); assert.equal(c.note, 'Договор 5'); assert.deepEqual(c.same_inn, []);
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
  const { token } = await S.ok('POST', '/code', { email: MANAGER, code: await S.code(MANAGER, n) });
  assert.equal((await S.ok('GET', '/catalog', undefined, { token })).access, 'manager'); assert.deepEqual((await S.state()).companies, []);
});
