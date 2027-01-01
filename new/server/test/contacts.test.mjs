// Клиент сам меняет почту для входа и данные ЭДО
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, MANAGER } from './helpers.mjs';

test('новая почта: только с кодом, занятую и служебную не отдаём, чужие входы закрываются', async t => {
  const S = await start(t), a = await S.client('old@a.test'), T = { token: a.token }, b = await S.client('busy@a.test'), second = await S.login('old@a.test');
  const ask = async (email, x = T) => { const n = S.mails.length; assert.equal((await S.call('POST', '/me/email', { email }, x)).status, 200); let m; for (let i = 0; i < 100 && !(m = S.mails.slice(n).find(m => m.to === email)); i++) await new Promise(ok => setTimeout(ok, 10)); return m; };
  const put = (email, code, x = T) => S.call('POST', '/me/email/code', { email, code }, x);
  for (const email of ['busy@a.test', MANAGER]) { const m = await ask(email); assert.match(m.subject, /уже используется/); }
  const code = (await ask('new@a.test')).subject.match(/\d{6}/)[0], wrong = code === '000000' ? '111111' : '000000';
  assert.equal((await put('new@a.test', code, { token: b.token })).status, 422, 'чужой код не подходит'); assert.equal((await put('other@a.test', code)).status, 422); assert.equal((await put('new@a.test', wrong)).status, 422);
  assert.equal((await S.call('POST', '/code', { login: 'new@a.test', code })).status, 401, 'код смены не годится для входа');
  assert.equal((await put('new@a.test', code)).status, 200); assert.equal((await put('new@a.test', code)).status, 422);
  assert.equal((await S.ok('GET', '/me', undefined, T)).user.email, 'new@a.test'); assert.equal((await S.call('GET', '/me', undefined, { token: second })).status, 401, 'второй вход закрыт');
  assert.ok(S.mails.some(m => m.to === 'old@a.test' && /почта для входа изменена/.test(m.subject))); assert.ok(await S.login('new@a.test'));
  const c2 = (await ask('third@a.test')).subject.match(/\d{6}/)[0], bad = c2 === '000000' ? '111111' : '000000'; for (let i = 0; i < 5; i++) await put('third@a.test', bad); assert.equal((await put('third@a.test', c2)).status, 422, 'после пяти ошибок код сгорает');
});

test('ЭДО клиента попадает в заказ, менеджеру и в обмен', async t => {
  const S = await start(t); await S.prices(); const a = await S.client('a@a.test'), T = { token: a.token };
  for (const [b, k] of [[{ operator: 'Нет такого' }, 'operator'], [{ id: 'X-1' }, 'operator'], [{ operator: 'Диадок', id: '<b>' }, 'id']]) { const r = await S.call('PUT', '/me/edo', b, T); assert.equal(r.status, 422); assert.ok(r.data.fields[k]); }
  await S.ok('PUT', '/me/edo', { operator: 'Диадок', id: 'ABC-123' }, T); assert.deepEqual((await S.company('a@a.test')).edo, { operator: 'Диадок', id: 'ABC-123' });
  const o = (await S.order(a.token)).data.order, buyer = (await S.state()).orders.find(x => x.id === o.id).buyer; assert.equal(buyer.edo_operator, 'Диадок'); assert.equal(buyer.edo_id, 'ABC-123');
  await S.ok('PUT', '/me/edo', {}, T); assert.deepEqual((await S.ok('GET', '/me', undefined, T)).company.edo, { operator: '', id: '' });
});
