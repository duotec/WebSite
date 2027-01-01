import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clean, editBook, readBook, slug, zip } from '../xlsx.mjs';
import { start } from './helpers.mjs';

const SITE = new URL('../..', import.meta.url).pathname, TEMPLATE = readFileSync(SITE + 'data/DuoTEC_Data_Standard_2026.xlsx'), json = f => JSON.parse(readFileSync(SITE + 'data/' + f, 'utf8'));
const DTM = '1_Трекеры_DTM', OLD = '4_Поддержка_и_архив', DTA = '2_Модули_DTA';
const open = async (t, env) => {
  const S = await start(t, { SITE_SRC: SITE, ...env }), M = { token: S.manager };
  S.go = (m, p, b) => S.call(m, '/admin' + p, b, M); S.must = async (m, p, b) => { const r = await S.go(m, p, b); assert.equal(r.status, 200, `${m} ${p}: ${JSON.stringify(r.data)}`); return r.data; };
  S.cards = async () => { const c = await S.must('GET', '/cards'); return Object.assign(id => [...c.dtm.cards, ...c.dta.cards, ...c.special.cards].find(x => x.id === id), c); };
  S.export = async () => (await S.go('GET', '/cards.xlsx')).buf;
  S.product = async sku => (await S.state()).products.find(p => p.sku === sku);
  return S;
};
// Правка книги: fn(строки) меняет значения ячеек
const tweak = (buf, sheet, fn) => { const e = editBook(buf), g = e.book.sheet(sheet), rows = Array.from(g.rows, r => Array.from(r, c => c ? { v: c.v, s: c.s } : { v: '', s: 0 })); fn(rows); e.put(sheet, { cols: rows[0].map(() => 20), rows: rows.map(cells => ({ ht: 20, cells })) }); return e.save(); };
const raw = (buf, fn) => { const z = readBook(buf).zip, m = new Map(z.names.map(n => [n, z.get(n)])); fn(m); return zip(m); };
const col = (rows, name) => rows[0].findIndex(c => c.v.startsWith(name));

test('первый запуск: все карточки сайта в базе, значения не изменились', async t => {
  const S = await open(t), c = await S.cards();
  assert.deepEqual(c.dtm.rows.map(({ group, name }) => ({ group, name })), json('dtm.json').rows); assert.deepEqual(c.dta.rows.map(r => r.name), json('dta.json').rows);
  for (const m of [...json('dtm.json').models, ...json('legacy.json'), ...json('dta.json').modules]) assert.deepEqual(c(m.id).values, m.values, m.id);
  assert.equal(c.dtm.cards.length, 24); assert.equal(c.special.cards.length, 2); assert.equal(c('dtm-x-series').sku, 'DTM-X'); assert.equal(c('asn').sku, 'ASN-BG24-M2'); assert.equal(c('dtm-l1').status, 'archive'); assert.equal(c('dtm-c4').replacement, 'dtm-sc');
  assert.deepEqual(Object.keys(c('dtm-mb')), ['id', 'kind', 'sku', 'name', 'series', 'status', 'replacement', 'values', 'short', 'about', 'photos', 'sort', 'rev', 'updated_at', 'product']); assert.deepEqual(Object.keys(c('asn').special).sort(), ['badge', 'cert', 'docs', 'icon', 'name', 'tags', 'text', 'title']);
  for (const [m, p] of [['GET', '/cards'], ['GET', '/cards.xlsx'], ['POST', '/cards'], ['POST', '/publish'], ['POST', '/cards/import']]) assert.equal((await S.call(m, '/admin' + p)).status, 401);
});

test('без файлов сайта магазин работает, карточки объясняют причину', async t => {
  const S = await start(t); assert.equal((await S.state()).publish.enabled, false);
  const r = await S.call('GET', '/admin/cards', undefined, { token: S.manager }); assert.equal(r.status, 409); assert.match(r.data.error, /SITE_SRC/);
});

test('новая карточка создаёт товар, правка меняет его, статус закрывает продажу', async t => {
  const S = await open(t), v = (await S.cards())('dtm-mc').values;
  const { card } = await S.must('POST', '/cards', { kind: 'dtm', sku: 'dtm-mt', name: 'DTM  MT', values: v });
  assert.deepEqual([card.id, card.sku, card.name, card.series, card.status, card.values[0]], ['dtm-mt', 'DTM-MT', 'DTM MT', 'M', 'active', 'Актуальная']);
  let p = await S.product('DTM-MT'); assert.deepEqual([p.slug, p.kind, p.category, p.active, p.price_base], ['dtm-mt', 'dtm', 'dtm:M', 1, null]);
  const ids = (await S.cards()).dtm.cards.map(c => c.id); assert.equal(ids.indexOf('dtm-mt'), ids.indexOf('dtm-mf') + 1);
  // снять можно только с заменой, замена должна быть актуальной
  for (const b of [{ status: 'archive' }, { status: 'support', replacement: 'dtm-mt' }, { status: 'support', replacement: 'dtm-l1' }, { status: 'support', replacement: 'dta-bcs' }, { status: 'support', replacement: 'нет' }]) assert.equal((await S.go('PATCH', '/cards/dtm-mt', b)).status, 422, JSON.stringify(b));
  assert.equal((await S.go('PATCH', '/cards/dtm-mt', { status: 'gone' })).status, 422);
  let r = await S.must('PATCH', '/cards/dtm-mt', { status: 'archive', replacement: 'dtm-mc' }); assert.equal(r.card.values[0], 'Снята с производства');
  p = await S.product('DTM-MT'); assert.deepEqual([p.active, p.status], [0, 'archive']);
  // чья-то замена остаётся актуальной, пока её не сменят
  r = await S.go('PATCH', '/cards/dtm-sc', { status: 'support', replacement: 'dtm-mc' }); assert.equal(r.status, 409); assert.ok(r.data.used_by.some(x => x.id === 'dtm-c4')); assert.match(r.data.error, /DTM C4/);
  r = await S.must('PATCH', '/cards/dtm-mt', { status: 'active', name: 'DTM MT2', series: 't' }); assert.deepEqual([r.card.replacement, r.card.values[0], r.card.id, r.card.sku], [null, 'Актуальная', 'dtm-mt', 'DTM-MT']);
  p = await S.product('DTM-MT'); assert.deepEqual([p.active, p.name, p.category], [1, 'DTM MT2', 'dtm:T']);
  // статус в значениях ведёт сервер
  const w = [...v]; w[0] = 'Что угодно'; w[3] = ' <b>Global</b>\n "x" '; r = await S.must('PATCH', '/cards/dtm-mt', { values: w }); assert.equal(r.card.values[0], 'Актуальная'); assert.equal(r.card.values[3], '<b>Global</b> "x"');
  assert.equal((await S.go('PATCH', '/cards/dtm-zz', {})).status, 404);
});

test('продажу, которую выключил менеджер, правка карточки не включает', async t => {
  const S = await open(t); await S.must('PATCH', '/products/DTM-MB', { active: false }); const v = (await S.cards())('dtm-mb').values; v[4] = 'x'; await S.must('PATCH', '/cards/dtm-mb', { values: v }); assert.equal((await S.product('DTM-MB')).active, 0);
});

test('неправильные карточки не проходят', async t => {
  const S = await open(t), v = json('dtm.json').models[0].values, ok = { kind: 'dtm', sku: 'DTM-Q1', name: 'DTM Q1', values: v }, n = (await S.cards()).dtm.cards.length;
  for (const [b, code, field] of [[{ kind: 'x' }, 422, 'kind'], [{ name: '' }, 422, 'name'], [{ name: 'DTM <b>' }, 422, 'name'], [{ name: 'MT' }, 422, 'name'], [{ name: 'dtm sa' }, 422, 'name'], [{ name: 'DTM sa' }, 409, 'name'], [{ name: 'DTM X-Line' }, 409, 'name'], [{ sku: 'АБВ' }, 422, 'sku'], [{ sku: 'DTM-SA' }, 409, 'sku'], [{ series: 'Ю' }, 422, 'series'], [{ id: '../etc' }, 422, 'id'], [{ id: 'dtm-x-line' }, 422, 'id'], [{ values: v.slice(1) }, 422], [{ values: [...v.slice(1), 5] }, 422], [{ values: v.map(() => 'x'.repeat(301)) }, 422], [{ values: v.map(() => '') }, 422], [{ status: 'support' }, 422, 'replacement']]) {
    const r = await S.go('POST', '/cards', { ...ok, ...b }); assert.equal(r.status, code, JSON.stringify([b, r.data])); if (field) assert.ok(r.data.fields[field], JSON.stringify([b, r.data]));
  }
  assert.equal((await S.cards()).dtm.cards.length, n); assert.equal(await S.product('DTM-Q1'), undefined);
});

test('спецпроекты: метки, документ, ссылка только http', async t => {
  const S = await open(t), sp = { title: 'Тахограф', name: 'Новый проект', badge: 'DuoTEC', text: 'Описание', tags: ['A', ' B '], cert: ['Сертификат', '№ 1'], docs: 'https://docs.duotec.ru/x?a=1&b=2', icon: 'bus' };
  const { card } = await S.must('POST', '/cards', { kind: 'special', sku: 'TAHO-1', name: 'Тахограф Т1', special: sp }); assert.equal(card.id, 'tahograf-t1'); assert.deepEqual(card.special, { ...sp, tags: ['A', 'B'] }); assert.equal((await S.product('TAHO-1')).category, 'special');
  for (const docs of ['javascript:alert(1)', 'data:text/html,x', '//evil', 'https://a.ru/"onclick=x', 'https://u:p@a.ru/']) { const r = await S.go('PATCH', '/cards/asn', { special: { docs } }); assert.equal(r.status, 422, docs); assert.ok(r.data.fields.docs); }
  assert.equal((await S.go('PATCH', '/cards/asn', { special: { cert: ['Только имя', ''] } })).status, 422); assert.equal((await S.go('PATCH', '/cards/asn', { special: { tags: 'x' } })).status, 422); assert.ok((await S.go('PATCH', '/cards/asn', { special: { text: 'x'.repeat(2001) } })).data.fields.text); assert.equal((await S.go('PATCH', '/cards/asn', { special: { title: '' } })).data.fields.title, 'Заполните это поле');
  assert.equal((await S.must('PATCH', '/cards/asn', { special: { cert: null, title: 'АСН 2' } })).card.special.cert, null); assert.match((await S.cards())('asn').special.text, /БГ24/); // остальные поля целы
  assert.equal((await S.go('POST', '/cards', { kind: 'special', sku: 'C1', name: 'Compare', special: sp })).status, 422); // такой раздел уже есть на главной
  // УВЭОС не продаётся, пока его не включат; снятие и возврат статуса меняют продажу
  assert.equal((await S.product('UVEOS')).active, 0); await S.must('PATCH', '/cards/uveos', { status: 'archive' }); await S.must('PATCH', '/cards/uveos', { status: 'active' }); assert.equal((await S.product('UVEOS')).active, 1);
});

test('Excel: выгрузка и загрузка без правок ничего не меняют, шаблон владельца тоже', async t => {
  const S = await open(t), none = { changes: [], added: [], errors: [], warnings: [] }, x = await S.go('GET', '/cards.xlsx'); assert.match(x.headers.get('content-type'), /spreadsheetml/); assert.match(x.headers.get('content-disposition'), /\.xlsx/);
  const before = (await S.state()).publish.dirty, all = await S.cards();
  for (const f of [x.buf, TEMPLATE]) { assert.deepEqual(await S.must('POST', '/cards/import?dry=1', f), none); assert.deepEqual(await S.must('POST', '/cards/import', f), none); }
  assert.deepEqual({ ...await S.cards() }, { ...all }); assert.equal((await S.state()).publish.dirty, before);
  // вид шаблона: листы, порядок столбцов, ширины, стили; лист с городами нетронут
  const a = readBook(x.buf), b = readBook(TEMPLATE); assert.deepEqual(a.sheets, [...b.sheets, OLD]); assert.deepEqual(a.zip.get(a.path(b.sheets[2])), b.zip.get(b.path(b.sheets[2])));
  for (const s of [DTM, DTA]) { const [p, q] = [a.sheet(s), b.sheet(s)]; assert.deepEqual(p.rows[0].map(c => c.v), q.rows[0].map(c => c.v)); assert.deepEqual(p.rows.slice(0, -2).map(r => r.length), q.rows.map(r => r.length)); assert.deepEqual(p.rows.slice(-2).map(r => r[s === DTM ? 2 : 1].v), ['Кратко', 'Описание']); q.ht.forEach((h, i) => assert.ok(p.ht[i] >= h)); assert.deepEqual(editBook(x.buf).widths(s), editBook(TEMPLATE).widths(s)); }
  assert.equal(a.sheet(OLD).rows[0].length, 3 + 17); assert.equal(a.sheet(OLD).rows.length, 33);
});

test('Excel: правки, новая модель, архивный лист; пробный прогон ничего не пишет', async t => {
  const S = await open(t); let f = await S.export();
  f = tweak(f, DTM, r => { r[3][col(r, 'DTM MB')].v = 'DuoTec 5G & <LTE>'; const mc = col(r, 'DTM MC'); r.forEach((x, i) => x.push({ v: i ? x[mc].v : 'DTM MT (M-серия, новый)', s: x[mc].s })); });
  f = tweak(f, OLD, r => { r[4][col(r, 'DTM L1')].v = 'EMEA'; r[1][col(r, 'DTM C4')].v = 'Актуальная'; }); f = tweak(f, DTA, r => { r[4][col(r, 'DTA BAS')].v = ''; });
  const d = await S.must('POST', '/cards/import?dry=1', f), ch = Object.fromEntries(d.changes.map(c => [`${c.id} ${c.field}`, [c.from, c.to]]));
  assert.deepEqual(d.errors, []); assert.deepEqual(d.added, [{ id: 'dtm-mt', name: 'DTM MT', kind: 'dtm' }]);
  assert.deepEqual(ch, { 'dtm-mb Поколение и стандарт связи': ['4G LTE Cat.1 + 2G', 'DuoTEC 5G & <LTE>'], 'dtm-l1 Региональные диапазоны (Bands)': ['н/д', 'EMEA'], 'dtm-c4 Статус жизненного цикла': ['Поддержка', 'Актуальная'], 'dta-bas Измеряемый параметр и точность': ['Точность угла ±1°', '—'] });
  let c = await S.cards(); assert.equal(c('dtm-mt'), undefined); assert.equal(c('dtm-c4').status, 'support');
  assert.deepEqual(await S.must('POST', '/cards/import', f), d);
  c = await S.cards(); assert.equal(c('dtm-mt').series, 'M'); assert.equal(c('dtm-mb').values[2], 'DuoTEC 5G & <LTE>'); assert.deepEqual([c('dtm-c4').status, c('dtm-c4').replacement], ['active', null]); assert.equal((await S.product('DTM-C4')).active, 1); assert.ok(await S.product('DTM-MT'));
  // выгрузка с новой моделью снова сходится, пример из шаблона остаётся последним
  const again = await S.export(), H = readBook(again).sheet(DTM).rows[0].map(x => x.v); assert.ok(H.includes('DTM MT (M-серия)') && H.includes('DTM C4 (C4-серия)')); assert.match(H.at(-1), /^DTM A \/ B \/ C/); assert.deepEqual((await S.must('POST', '/cards/import?dry=1', again)).changes, []);
  // книга только с одним листом: остальные модели не трогаем
  const part = raw(again, m => m.set('xl/workbook.xml', Buffer.from(m.get('xl/workbook.xml').toString().replace(/<sheet [^>]*2_Модули_DTA[^>]*\/>/, '')))); const w = await S.must('POST', '/cards/import?dry=1', part); assert.deepEqual([w.changes, w.errors, w.warnings.length], [[], [], 1]);
});

test('Excel: ошибки с адресом ячейки, загрузка всё или ничего', async t => {
  const S = await open(t), f = await S.export(), errs = async b => { const d = await S.must('POST', '/cards/import?dry=1', b), r = await S.go('POST', '/cards/import', b); assert.equal(r.status, 422, JSON.stringify(d)); assert.deepEqual(r.data.errors, d.errors); return d.errors.join('\n'); }, before = JSON.stringify({ ...await S.cards() });
  const both = fn => tweak(f, DTM, r => { r[3][3].v = 'правка, которая не должна сохраниться'; fn(r); });
  assert.match(await errs(both(r => { r[1][4].v = 'Скоро'; })), /DTM SB: статус «Скоро» непонятен/); assert.match(await errs(both(r => { r[1][4].v = 'Снята с производства'; })), /в карточке, там выбирают замену/);
  assert.match(await errs(both(r => { r[0][5].v = 'DTM SB'; })), /«DTM SB» уже есть, столбец E/); assert.match(await errs(both(r => { r[5][2].v = 'Свой параметр'; })), /строка 6: параметра «Свой параметр» нет[^]*нет строк «Количество и формат SIM»/);
  assert.match(await errs(both(r => { r[6][2].v = r[5][2].v; })), /повторяется/); assert.match(await errs(both(r => { r[0][5].v = 'Терминал'; })), /начинается с «DTM»/); assert.match(await errs(both(r => { r[2][5].v = ' '; })), /DTM SC: заполните/); assert.match(await errs(both(r => { r[7][5].v = 'x'.repeat(301); })), /ячейка F8: текст длиннее/); assert.match(await errs(both(r => { r[0][2].v = 'Моё'; })), /«Параметр»/);
  const cell = (fr, to) => raw(f, m => { const k = 'xl/worksheets/sheet1.xml', s = m.get(k).toString(), z = s.replace(new RegExp(`<c r="${fr}"[^>]*?(/>|>.*?</c>)`), to); assert.notEqual(z, s); m.set(k, Buffer.from(z)); });
  assert.match(await errs(cell('D5', '<c r="D5"><f>HYPERLINK("http://x")</f><v>1</v></c>')), /ячейка D5: формула/); assert.match(await errs(cell('D5', '<c r="D5" t="e"><v>#REF!</v></c>')), /D5: ошибка/);
  const st = editBook(f), styles = readBook(f).zip.get('xl/styles.xml').toString(), nx = +/<cellXfs count="(\d+)"/.exec(styles)[1]; assert.ok(st);
  const dated = raw(cell('D5', `<c r="D5" s="${nx}"><v>45000</v></c>`), m => m.set('xl/styles.xml', Buffer.from(styles.replace(/<cellXfs count="\d+"/, `<cellXfs count="${nx + 1}"`).replace('</cellXfs>', '<xf numFmtId="14"/></cellXfs>')))); assert.match(await errs(dated), /D5: Excel превратил значение в дату/);
  // число вместо текста не ошибка
  assert.deepEqual((await S.must('POST', '/cards/import?dry=1', cell('D31', '<c r="D31"><v>1000.5</v></c>'))).changes.map(c => c.to), ['1000,5']);
  assert.equal(JSON.stringify({ ...await S.cards() }), before);
});

test('Excel: чужие, повреждённые и раздутые файлы отклоняются понятно', async t => {
  const S = await open(t), f = await S.export(), no = async (b, re) => { const r = await S.go('POST', '/cards/import?dry=1', b); assert.equal(r.status, 422, JSON.stringify(r.data)); assert.match(r.data.error, re); };
  await no(Buffer.from('%PDF-1.4 не то'), /не файл Excel/); await no(Buffer.alloc(0), /не файл Excel/); await no(Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(600)]), /старый формат \.xls/); await no(zip(new Map([['word/document.xml', Buffer.from('<a/>')]])), /не книга Excel/);
  await no(f.subarray(0, f.length - 200), /повреждён/); await no(raw(f, m => m.set('xl/workbook.xml', Buffer.from(m.get('xl/workbook.xml').toString().replace(/name="\d_/g, 'name="лист ')))), /нет листов/);
  const sheet = 'xl/worksheets/sheet1.xml', bomb = raw(f, m => m.set(sheet, Buffer.alloc(200 << 20, 0x20))); assert.ok(bomb.length < 2e6); await no(bomb, /слишком большой/);
  // тот же файл, но в заголовке указан маленький размер
  const at = bomb.indexOf(Buffer.from(sheet), bomb.length - 3000) - 46, liar = Buffer.from(bomb); liar.writeUInt32LE(1000, at + 24); const t0 = Date.now(); await no(liar, /слишком большой/); assert.ok(Date.now() - t0 < 1500);
  await no(raw(f, m => m.set(sheet, Buffer.from(`<worksheet><sheetData>${'<row><c><v>1</v></c></row>'.repeat(5000)}</sheetData></worksheet>`))), /слишком много данных/); await no(raw(f, m => m.set(sheet, Buffer.from('<!DOCTYPE x [<!ENTITY a "b">]><worksheet/>'))), /повреждён/); await no(raw(f, m => m.set(sheet, Buffer.from('<worksheet><sheetData><row')))  , /повреждён/);
  // случайная порча байтов не роняет сервер
  for (let i = 0, x = 1; i < 150; i++) { const b = Buffer.from(f); for (let j = 0; j < 4; j++) { x = x * 48271 % 2147483647; b[i % 3 ? b.length - 1 - x % 2500 : x % b.length] = x & 255; } const r = await S.go('POST', '/cards/import?dry=1', b); assert.ok([200, 422].includes(r.status), `${i}: ${r.status}`); }
  assert.deepEqual(S.errors, []);
});

test('чистка текста и адреса страниц', () => {
  assert.equal(clean(' DuoTec\u0007 HUB \ue000'), 'DuoTEC HUB'); assert.equal(clean('X-Line 1–24 р/сут'), 'X series 1–24 раза в сутки'); for (const x of ['подъема кузова, стрелы, угла', 'Детекция помех GPS/ГЛОНАСС']) assert.equal(clean(clean(x)), clean(x));
  assert.equal(slug('ДУТ HLS'), 'dut-hls'); assert.equal(slug('АСН БГ24-М2'), 'asn-bg24-m2'); assert.equal(slug('DTM A4 MAX'), 'dtm-a4-max');
});

test('файл или текст, который раньше вешал сервер, разбирается быстро', async t => {
  const S = await open(t), f = await S.export(), sheet = x => raw(f, m => m.set('xl/worksheets/sheet1.xml', Buffer.from(`<worksheet><sheetData><row r="1">${x}</row></sheetData></worksheet>`))), quick = async b => { const t0 = Date.now(), r = await S.go('POST', '/cards/import?dry=1', b); assert.ok([200, 422].includes(r.status)); assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} мс`); };
  await quick(sheet(`<c r="${'Z'.repeat(400)}1"><v>1</v></c>`)); await quick(sheet(`<c ${'a'.repeat(4e6)}></c>`)); await quick(sheet(`<c r="A1" t="inlineStr"><is><t>x${' '.repeat(4e6)}x</t></is></c>`));
  const t0 = Date.now(); assert.equal((await S.go('POST', '/cards', { kind: 'dtm', name: 'x' + ' '.repeat(1.5e6) + 'x' })).status, 422); assert.ok(Date.now() - t0 < 3000);
});
