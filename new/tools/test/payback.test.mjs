// Окупаемость: node --test tools/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { DTPay as P } from '../../src/payback.mjs';

const zero = Object.fromEntries(P.KEYS.map(k => [k, 0]));
test('пример считается по формуле на странице', () => { const r = P.calc(P.example()); assert.deepEqual(r.save, { fuel: 18000, idle: 18000, km: 20000, work: 8000 }); assert.equal(r.gross, 64000); assert.equal(r.once, 250000); assert.equal(r.net, 59000); assert.ok(Math.abs(r.months - 250000 / 59000) < 1e-9); });
test('расчёт руками', () => { const r = P.calc({ ...zero, n: 2, eq: 10000, inst: 2000, sub: 300, liters: 500, price: 70, cut: 10 }); assert.equal(r.gross, 7000); assert.equal(r.monthly, 600); assert.equal(r.once, 24000); assert.equal(r.net, 6400); assert.equal(r.months, 3.75); });
test('экономии нет: срока нет, а не бесконечность', () => { const r = P.calc({ ...zero, n: 5, eq: 1000, sub: 100 }); assert.equal(r.months, null); assert.ok(P.when(r.months)); assert.ok(r.line.every(Number.isFinite)); assert.ok(!/NaN|Infinity|undefined/.test(P.chart(r))); });
test('пустые поля считаются нулём, ошибки видны', () => { assert.equal(P.read('eq', ''), 0); assert.equal(P.read('eq', '20 000,5'), 20000.5); for (const s of ['abc', '-1', '1e400']) assert.equal(P.read('eq', s), null, s); assert.equal(P.read('n', '2,5'), null); const r = P.calc(zero); assert.ok(!/NaN|undefined/.test(P.chart(r) + JSON.stringify(P.steps(zero, r)))); });
test('график: первая точка затраты, дальше прибавляется остаток', () => { const r = P.calc(P.example()); assert.equal(r.line[0], -r.once); r.line.slice(1).forEach((y, i) => assert.ok(Math.abs(y - r.line[i] - r.net) < 1e-6)); assert.ok(r.span >= 12 && r.span <= 60 && r.line.length === r.span + 1); assert.ok(r.line[r.span] > 0); });
test('в ссылку попадают только числа посетителя', () => { assert.equal(P.query({}), ''); const own = { n: '25', price: '61,5' }, back = P.parse(P.query(own)); assert.equal(P.read('n', back.n), 25); assert.equal(P.read('price', back.price), 61.5); assert.deepEqual(Object.keys(back).sort(), ['n', 'price']); assert.deepEqual(Object.keys(P.parse('?evil=1&n=<script>')).includes('evil'), false); });
