// Таблица характеристик: выделение, буфер, черновики. node --test tools/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../src/manager-grid.js';
const G = globalThis.DTGrid, eq = assert.deepEqual, R = (r0, c0, r1, c1) => ({ r0, c0, r1, c1 });

test('TSV из Excel: табуляция, кавычки, перенос внутри ячейки, последний перевод строки', () => {
  eq(G.parse('a\tb\r\nc\td\r\n'), [['a', 'b'], ['c', 'd']]);
  eq(G.parse('"две\r\nстроки"\t"он сказал ""да"""\r\n'), [['две\nстроки', 'он сказал "да"']]);
  eq(G.parse('a\n\n'), [['a'], ['']]); eq(G.parse(''), [['']]); eq(G.parse('\n'), [['']]); eq(G.parse('\t'), [['', '']]);
  eq(G.parse('\t\tx'), [['', '', 'x']]); eq(G.parse('\ufeffa'), [['a']]);
});
test('кавычка, которая ничего не открывает, остаётся в тексте', () => { eq(G.parse('"DTM" S\tb'), [['"DTM" S', 'b']]); eq(G.parse('"не закрыта\tb'), [['"не закрыта', 'b']]); eq(G.parse('5" экран\tb'), [['5" экран', 'b']]); });
test('что скопировали, то и вставили', () => { const d = [['a', '', 'с "кавычкой"'], ['"в кавычках"', 'две\nстроки', 'таб\tвнутри']]; eq(G.parse(G.build(d)), d); eq(G.parse(G.build(d) + '\n'), d); for (const x of [[['a'], ['']], [['']], [[''], ['']]]) eq(G.parse(G.build(x)), x); });
test('большая вставка разбирается быстро', () => { const t = Array(200).fill(Array(50).fill('"значение"').join('\t')).join('\r\n'), a = performance.now(); assert.equal(G.parse(t).flat().length, 10000); assert.ok(performance.now() - a < 200); });
test('значение: прочерк это пусто, переносы становятся пробелом', () => { eq(['—', ' – ', '-', null, ' a\r\nb ', '-40 °C'].map(G.clean), ['', '', '', '', 'a b', '-40 °C']); });
test('заполнено и различия', () => { assert.equal(G.percent(['a', '', 'н/д', 'b']), 50); assert.equal(G.differs(['a', 'a']), false); assert.equal(G.differs(['a', '']), true); });
test('поиск без учёта регистра и ё', () => { assert.ok(G.match('чер ящик', 'Встроенная память (чёрный ящик)')); assert.ok(!G.match('wifi', 'BLE')); assert.ok(G.match('', 'x')); });
test('замена: регистр, вся ячейка, знак $', () => {
  assert.equal(G.swap('BLE 4.2 и ble 5', 'ble', 'BT'), 'BT 4.2 и BT 5'); assert.equal(G.swap('BLE ble', 'ble', 'x', { exact: true }), 'BLE x');
  assert.equal(G.swap('Есть', 'есть', 'Да', { whole: true }), 'Да'); assert.equal(G.swap('Есть всё', 'есть', 'Да', { whole: true }), null);
  assert.equal(G.swap('a', 'a', '$&'), '$&'); assert.equal(G.swap('a', '', 'x'), null); assert.equal(G.swap('aaa', 'a', 'aa'), 'aaaaaa');
});
test('разница по словам', () => { eq(G.split('BLE 4.2 (до 4 датчиков)', 'BLE 5.0 (до 4 датчиков)'), ['BLE ', '4.2', '5.0', ' (до 4 датчиков)']); eq(G.split('', 'a'), ['', '', 'a', '']); eq(G.split('a a', 'a'), ['a', ' a', '', '']); eq(G.split('a', 'a'), ['a', '', '', '']); });
test('выделение и движение', () => {
  eq(G.rect({ r: 3, c: 1 }, { r: 1, c: 4 }), R(1, 1, 3, 4)); assert.equal(G.size(R(1, 1, 3, 4)), 12); eq(G.move({ r: 0, c: 0 }, -1, 5, 3, 3), { r: 0, c: 2 });
  eq(G.next({ r: 1, c: 1 }, R(0, 0, 1, 1), true, false, true), { r: 0, c: 0 }); eq(G.next({ r: 0, c: 0 }, R(0, 0, 1, 1), false, true, true), { r: 1, c: 1 }); eq(G.next({ r: 0, c: 1 }, R(0, 0, 1, 1), false, false, true), { r: 1, c: 0 }); eq(G.next({ r: 1, c: 1 }, R(0, 0, 1, 1), false, false, false), null);
});
test('Ctrl+стрелка идёт до края куска', () => { const f = [1, 1, 1, 0, 0, 1], full = (r, c) => !!f[c], go = c => G.edge({ r: 0, c }, 0, 1, full, 1, 6).c; eq([0, 2, 3, 5].map(go), [2, 5, 5, 5]); assert.equal(G.edge({ r: 0, c: 1 }, 0, 1, () => false, 1, 6).c, 5); });
test('вставка: размножение, края, рваные строки', () => {
  assert.equal(G.place(R(0, 0, 2, 1), [['x']], 9, 9).cells.length, 6); assert.equal(G.place(R(0, 0, 3, 1), [['a', 'b'], ['c', 'd']], 9, 9).cells.length, 8);
  const odd = G.place(R(0, 0, 2, 0), [['a'], ['b']], 9, 9); assert.equal(odd.cells.length, 2); eq(odd.rect, R(0, 0, 1, 0));
  const cut = G.place(R(8, 8, 8, 8), [['a', 'b'], ['c', 'd']], 9, 9); eq(cut.cells, [[8, 8, 'a']]); assert.equal(cut.cut, 3); eq(cut.rect, R(8, 8, 8, 8));
  eq(G.place(R(0, 0, 0, 0), [['a', 'b'], ['c']], 9, 9).cells, [[0, 0, 'a'], [0, 1, 'b'], [1, 0, 'c']]);
});
test('заполнение вниз, вправо, вверх с повтором', () => {
  eq(G.fill(R(0, 0, 0, 1), R(0, 0, 1, 1)), [[1, 0, 0, 0], [1, 1, 0, 1]]); eq(G.fill(R(0, 0, 1, 0), R(0, 0, 4, 0)).map(x => x[2]), [0, 1, 0]); eq(G.fill(R(2, 0, 3, 0), R(0, 0, 3, 0)).map(x => x[2]), [2, 3]);
  eq(G.stretch(R(1, 1, 2, 2), { r: 5, c: 3 }), R(1, 1, 5, 2)); eq(G.stretch(R(1, 1, 2, 2), { r: 2, c: 0 }), R(1, 0, 2, 2)); eq(G.stretch(R(1, 1, 2, 2), { r: 1, c: 1 }), R(1, 1, 2, 2));
});
test('черновик исчезает, когда вернули прежнее', () => { const d = {}; G.set(d, 'm:2', 'b', 'a'); eq(d, { 'm:2': { v: 'b', b: 'a' } }); G.set(d, 'm:2', 'c', 'a'); assert.equal(d['m:2'].b, 'a'); G.set(d, 'm:2', 'a', 'a'); eq(d, {}); });
test('чужая правка: та же ячейка это расхождение, соседняя нет', () => {
  const d = { 'm:2': { v: 'моё', b: 'a' }, 'm:3': { v: 'x', b: 'y' }, 'm:4': { v: 'одно', b: 'b' }, 'нет:1': { v: '1', b: '2' } }, cur = { 'm:2': 'их', 'm:3': 'y', 'm:4': 'одно' };
  eq(G.rebase(d, k => cur[k]).sort(), ['m:2', 'm:4']); eq(d['m:2'], { v: 'моё', b: 'a', c: { v: 'их' } }); assert.equal(d['m:4'], undefined); assert.ok(d['нет:1']);
  d['m:2'].c.by = 'Анна'; eq(G.rebase(d, k => cur[k]), []); assert.equal(d['m:2'].c.by, 'Анна');
  const mine = structuredClone(d); G.settle(mine, 'm:2', true); eq(mine['m:2'], { v: 'моё', b: 'их' }); G.settle(d, 'm:2', false); assert.equal(d['m:2'], undefined);
  const e = { 'm:2': { v: 'моё', b: 'a', c: { v: 'их' } } }; G.set(e, 'm:2', 'их', 'их'); eq(e, {}); const f = { 'm:2': { v: 'моё', b: 'a', c: { v: 'их' } } }; G.rebase(f, () => 'a'); eq(f, { 'm:2': { v: 'моё', b: 'a' } });
});
test('тело запроса', () => { const c = { m: { id: 'm', rev: 7 }, n: { id: 'n', rev: 1 } }; eq(G.patch({ 'm:2': { v: '', b: 'a' }, 'm:name': { v: 'DTM MX', b: '' }, 'n:replacement': { v: '', b: 'm' }, 'x:1': { v: '1', b: '' } }, id => c[id]), [{ id: 'm', rev: 7, cells: { 2: '—' }, name: 'DTM MX' }, { id: 'n', rev: 1, replacement: null }]); eq(G.total({ 'm:2': {}, 'm:3': {}, 'n:1': {} }), { n: 3, m: 2 }); });
test('отмена и повтор', () => { const h = G.history(2); h.push([['a', '1', '2']]); h.push([['a', '2', '3']]); eq(h.undo(), [['a', '2']]); eq(h.undo(), [['a', '1']]); assert.equal(h.undo(), undefined); eq(h.redo(), [['a', '2']]); h.push([['b', '', 'x']]); assert.equal(h.redo(), undefined); h.push([]); h.push([['c', '', '1']]); h.undo(); h.undo(); assert.equal(h.undo(), undefined); });
test('проверка до отправки', () => {
  const all = [{ id: 'a', kind: 'dtm', name: 'DTM A', status: 'active', replacement: '' }, { id: 'b', kind: 'dtm', name: 'DTM B', status: 'archive', replacement: 'a' }], run = d => G.check(d, { all, byId: id => all.find(x => x.id === id), name: x => x.name, val: (c, r) => d[`${c.id}:${r}`]?.v ?? c[r] ?? '' }), D = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { v, b: '' }]));
  eq(run(D({ 'a:3': 'ок' })), {}); eq(Object.keys(run(D({ 'a:3': 'x'.repeat(301), 'a:1': '', 'a:name': 'dtm b' }))).sort(), ['a:1', 'a:3', 'a:name']);
  eq(Object.keys(run(D({ 'a:status': 'support' }))).sort(), ['a:replacement', 'a:status']); assert.match(run(D({ 'a:status': 'чтo-то' }))['a:status'], /из списка/); eq(run(D({ 'b:status': 'active' })), {});
});
test('описание: абзацы и списки', () => { eq(G.blocks('a\nb\n\n- x\n- y\nc'), [{ p: ['a', 'b'] }, { ul: ['x', 'y'] }, { p: ['c'] }]); eq(G.blocks(''), []); eq(G.blocks('-40 °C\n-'), [{ p: ['-40 °C', '-'] }]); });
test('московское время', () => { assert.equal(G.utc('2027-01-01T00:00'), '2026-12-31T21:00:00.000Z'); assert.equal(G.msk('2026-12-31T21:00:00.000Z'), '2027-01-01T00:00'); assert.equal(G.utc(''), null); assert.equal(G.msk(null), ''); });
