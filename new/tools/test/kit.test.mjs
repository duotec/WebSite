// Подбор комплекта: node --test tools/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DTKit as K } from '../../src/kit.mjs';
import { INDUSTRIES, kitOf } from '../../src/pages/industries.mjs';

const json = f => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url)));
const dtm = json('dtm.json'), dta = json('dta.json'), models = dtm.models.map(m => ({ status: 'active', ...m })), data = { models, modules: dta.modules };
const { I, D } = K, ids = k => k.modules.map(m => m.module.id);

test('номера строк в подборе совпадают с таблицами характеристик', () => {
  const at = i => dtm.rows[i].name;
  assert.match(at(I.net), /сот|связ|GSM|сет/i); assert.match(at(I.can), /CAN/); assert.match(at(I.rs485), /485/); assert.match(at(I.rs232), /232/); assert.match(at(I.volt), /питани|напряж/i); assert.match(at(I.ip), /корпус|IP|защит/i); assert.match(at(I.ow), /1-Wire|iButton/i);
  assert.match(dta.rows[8], /совмест/i); assert.match(dta.rows[D.link], /интерф|подключ|связ/i);
});
test('каждая строка таблиц заполнена для всех моделей и модулей', () => { for (const m of models) assert.equal(m.values.length, dtm.rows.length, m.id); for (const m of dta.modules) assert.equal(m.values.length, dta.rows.length, m.id); });

// все сочетания: техника × задачи × способы подключения
const all = function* () {
  const T = K.TASKS.map(t => t[0]), sets = [[], ...T.map(t => [t]), ...T.flatMap((a, i) => T.slice(i + 1).map(b => [a, b])), T, T.filter(t => t !== 'serial'), ['fuel', 'can', 'temp', 'tilt', 'jam', 'eco']];
  for (const type of K.TYPES) for (const tasks of sets) for (const fuelBy of ['ble', 'wire']) for (const canBy of ['bcs', 'bus']) for (const lines of [1, 2, 3]) for (const [v48, ip67] of [[false, false], [true, false], [false, true]]) yield { type: type[0], tasks, fuelBy, canBy, lines, v48, ip67, tanks: 2, temps: 3 };
};
test('рекомендованные модули совместимы с рекомендованным терминалом, модели и модули выпускаются', () => {
  let made = 0;
  for (const x of all()) {
    const k = K.kit(x, data); if (!k.model) { assert.ok(Array.isArray(k.fixes)); continue; } made++;
    assert.equal(k.model.status, 'active'); for (const m of k.modules) { assert.ok(K.compat(m.module, k.model), `${m.module.name} и ${k.model.name}`); assert.ok(m.qty >= 1); assert.equal(m.module.status || 'active', 'active'); }
    for (const o of k.others) for (const m of k.modules) assert.ok(K.compat(m.module, o.model), `замена ${o.model.name} не работает с ${m.module.name}`);
    for (const o of k.optional) assert.ok(K.compat(o.module, k.model));
  }
  assert.ok(made > 1000);
});
test('терминал закрывает условия, которые видны в таблице', () => {
  for (const x of all()) {
    const { model: m, input: i } = K.kit(x, data); if (!m || i.type === 'box') continue; const v = m.values, on = t => i.tasks.includes(t);
    if (on('fuel') && i.fuelBy === 'wire' || on('can') && i.canBy === 'bcs') assert.match(v[I.rs485], /485/);
    if (on('serial')) assert.match(v[I.rs232], /232/);
    if (on('can') && i.canBy === 'bus') { assert.match(v[I.can], /CAN/); assert.notEqual(m.id, 'dtm-mb', 'в руководстве у MB нет CAN'); }
    if (i.ip67) assert.match(v[I.ip], /IP67/);
    if (i.v48) assert.ok(+/(\d+) ?В/.exec(v[I.volt])[1] >= 48, `${m.name}: ${v[I.volt]}`);
    assert.match(v[I.net], /4G|LTE/);
  }
});
test('три шины CAN и датчик по RS-485 вместе не предлагаем', () => {
  assert.equal(K.kit({ type: 'spec', tasks: ['fuel', 'can'], fuelBy: 'wire', canBy: 'bus', lines: 3 }, data).model, null);
  assert.equal(K.kit({ type: 'spec', tasks: ['fuel', 'can'], fuelBy: 'ble', canBy: 'bus', lines: 3 }, data).model?.id, 'dtm-mf');
});
test('технике без питания предлагаем только маяк на батарее', () => { const k = K.kit({ type: 'box', tasks: ['fuel', 'can'] }, data); assert.match(k.model.values[I.volt], /батаре/i); assert.deepEqual(ids(k), []); });
test('адрес страницы сохраняет подбор', () => { for (const x of all()) { const a = K.kit({ ...x, n: 25 }, data), q = K.query(a.input), b = K.kit(K.parse(q), data); assert.equal(K.text(b), K.text(a), q); assert.deepEqual(b.reasons, a.reasons); assert.equal(b.input.n, 25); } });
test('мусор в адресе не ломает подбор', () => { for (const q of ['?type=zzz&task=fuel.can.hack&n=-5', '?n=1e99&tanks=<b>&lines=99', '?task=....', '?type=__proto__']) { const x = K.parse(q); assert.ok(K.TYPES.some(t => t[0] === x.type)); assert.ok(x.n >= 1 && x.n <= K.LIMIT.n && x.lines <= K.LIMIT.lines); const k = K.kit(x, data); assert.ok(k.model || k.fixes.length); } });
test('у каждой отрасли рабочий комплект, ссылка открывает тот же', () => {
  assert.ok(INDUSTRIES.length >= 6);
  for (const x of INDUSTRIES) { const k = kitOf(x, data); assert.ok(k.model, x.id); assert.equal(k.skipped?.length || 0, 0, x.id); for (const m of k.modules) assert.ok(K.compat(m.module, k.model)); assert.equal(K.text(K.kit(K.parse(K.query(x.kit)), data)), K.text(k), x.id); if (!x.asn) for (const m of k.modules) assert.ok(x.see[m.task], `${x.id}: нет строки «В Monitor» для ${m.task}`); }
});
test('снятый с продажи прибор в комплект не попадает', () => {
  const less = { models, modules: dta.modules.map(m => m.id === 'dut-bls' ? { ...m, status: 'archive' } : m) }, k = K.kit({ type: 'truck', tasks: ['fuel'], fuelBy: 'ble' }, less); assert.ok(!ids(k).includes('dut-bls'));
  const noSC = { models: models.map(m => m.id === 'dtm-sc' ? { ...m, status: 'archive' } : m), modules: dta.modules }; for (const x of INDUSTRIES) assert.notEqual(kitOf(x, noSC).model?.id, 'dtm-sc');
});
