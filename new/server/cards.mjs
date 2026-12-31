// Карточки товаров: создание, правка, статусы, Excel по шаблону владельца. Публикация сайта: publish.mjs
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { XlsxError, colName, editBook, readBook } from './xlsx.mjs';
import { publisher } from './publish.mjs';

const N = { dtm: 30, dta: 10 }, STATE = { active: 'Актуальная', support: 'На поддержке', archive: 'Снята с производства' };
const SHEETS = { dtm: '1_Трекеры_DTM', dta: '2_Модули_DTA', places: '3_Карта_покрытия', old: '4_Поддержка_и_архив' }, XLSX = 'DuoTEC_Data_Standard_2026.xlsx';
const TEXT = 300;
// Замены в тексте: те же и в том же порядке, что в tools/import_xlsx.py
const FIX = [['подъема', 'подъёма'], ['DuoTec', 'DuoTEC'], ['X-Line', 'X series'], ['защиты и температуры', 'защиты и температура'], ['подъёма кузова, стрелы, угла', 'подъёма кузова и стрелы, угла наклона'], ['Беспроводной контроль топлива без кабеля', 'Контроль уровня топлива по Bluetooth, без кабеля'], ['Высокоточный контроль холодовой цепи', 'Точный контроль температуры в холодовой цепи'], ['Детекция помех GPS/ГЛОНАСС', 'Обнаружение помех GPS / ГЛОНАСС'], ['р/сут', 'раза в сутки'], ['2.4 ГГц', '2,4 ГГц']];
// Служебные символы убираем: сборка сайта прячет в них знаки разметки
export const clean = s => FIX.reduce((x, [a, b]) => x.replaceAll(a, b), String(s ?? '').replace(/(?<! ) *[\u0000-\u001f\u007f\u2028\u2029\ue000-\uf8ff]+ */g, ' ').trim());
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya' };
export const slug = s => s.toLowerCase().replace(/[а-яё]/g, c => LAT[c] ?? '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const seriesOf = name => { const k = name.replace('DTM ', '').toUpperCase(); return k.startsWith('X') ? 'X' : k[0]; };
const NAME = { dtm: [/^DTM [A-Za-z0-9][A-Za-z0-9 .+-]{0,29}$/, 'Название начинается с «DTM», дальше латинские буквы и цифры, например DTM MT'], dta: [/^(DTA|ДУТ) [A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9 .+-]{0,29}$/, 'Название начинается с «DTA» или «ДУТ», дальше буквы и цифры, например DTA BWS'], special: [/^[^<>&"]{2,80}$/, 'Название от 2 до 80 знаков, без < > & и прямых кавычек'] };
const ID = { dtm: /^dtm-[a-z0-9][a-z0-9-]{0,40}$/, dta: /^(dta|dut)-[a-z0-9][a-z0-9-]{0,40}$/, special: /^[a-z][a-z0-9-]{1,40}$/ };
// Карточка спецпроекта это раздел главной страницы, эти имена на ней и в адресах заняты
const TAKEN = new Set(['dtm-x-line', 'main', 'nav', 'ask', 'bar', 'live', 'live-btn', 'pos', 'map', 'world', 'tip', 'cities', 'cmp', 'cmp-sub', 'compare', 'diff', 'csv', 'pdf', 'rfq', 'cab', 'day', 'day-r', 'ecosystem', 'open', 'special', 'rd', 'rd-block', 'in', 'lg', 'catalog', 'coverage', 'custom', 'partners', 'about', 'news', 'contacts', 'dta', 'equipment', 'custom-order', 'sq', 'k2', 'f1']);

export function registerCards(on, { db, cfg, fail, str, run, get, all, now }) {
  db.exec(readFileSync(new URL('./cards.sql', import.meta.url), 'utf8'));
  const src = f => join(cfg.siteSrc, 'data', f), json = f => JSON.parse(readFileSync(src(f), 'utf8'));
  const ready = ['dtm.json', 'dta.json', 'legacy.json', 'specials.json', XLSX].every(f => existsSync(src(f)));
  if (!ready && !cfg.dev) console.error(`[карточки] нет файлов сайта в ${cfg.siteSrc}, задайте SITE_SRC. Карточки и публикация выключены`);
  const names = ready ? { dtm: json('dtm.json').rows, dta: json('dta.json').rows } : { dtm: [], dta: [] };
  const need = () => { if (!ready) fail(409, 'Сервер не нашёл файлы сайта. Администратору: проверьте настройку SITE_SRC'); };

  /* ---------- хранение ---------- */
  const one = id => { const c = get('SELECT * FROM cards WHERE id = ?', id); return c && { ...c, data: JSON.parse(c.data) }; };
  const list = kind => all('SELECT * FROM cards WHERE kind = ? ORDER BY sort, id', kind).map(c => ({ ...c, data: JSON.parse(c.data) }));
  const view = c => ({ id: c.id, kind: c.kind, sku: c.sku, name: c.name, ...(c.kind === 'dtm' ? { series: c.series } : {}), status: c.status, replacement: c.replacement, ...(c.kind === 'special' ? { special: c.data } : { values: c.data }), sort: c.sort, updated_at: c.updated_at });
  const category = c => c.kind === 'dtm' ? 'dtm:' + c.series : c.kind;
  const insert = c => {
    // Товар мог уже прийти из products.json: тогда его цены и продажа остаются как есть
    run('INSERT INTO products (sku, slug, kind, category, series, status, name, active) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(sku) DO NOTHING', c.sku, c.id, c.kind, category(c), c.series, c.status, c.name, c.active ?? (c.status === 'active' ? 1 : 0));
    run('INSERT INTO cards (id, kind, sku, name, series, status, replacement, data, price, sort, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', c.id, c.kind, c.sku, c.name, c.series, c.status, c.replacement, JSON.stringify(c.data), c.price || '', c.sort, now());
  };
  const save = (c, old) => {
    run('UPDATE cards SET name = ?, series = ?, status = ?, replacement = ?, data = ?, sort = ?, updated_at = ? WHERE id = ?', c.name, c.series, c.status, c.replacement, JSON.stringify(c.data), c.sort, now(), c.id);
    run('UPDATE products SET name = ?, series = ?, category = ?, status = ? WHERE sku = ?', c.name, c.series, category(c), c.status, c.sku);
    // В продаже только актуальные. Пока статус не меняли, продажу включает и выключает менеджер
    if (c.status !== old.status) run('UPDATE products SET active = ? WHERE sku = ?', c.status === 'active' ? 1 : 0, c.sku);
  };
  const lastSort = kind => get('SELECT max(sort) n FROM cards WHERE kind = ?', kind).n ?? 0;
  // Первый запуск: карточки из файлов сайта. Потом файлы только добавляют то, чего в базе нет
  if (ready) db.tx(() => {
    const known = new Map(JSON.parse(readFileSync(new URL('./products.json', import.meta.url), 'utf8')).map(p => [p.slug, p]));
    const add = (kind, x, status, data) => {
      if (get('SELECT 1 FROM cards WHERE id = ?', x.id)) return;
      const own = known.get(x.id), sku = x.sku || own?.sku || x.id.toUpperCase(); if (get('SELECT 1 FROM cards WHERE sku = ?', sku)) { console.error(`[карточки] ${x.id}: артикул ${sku} занят, пропущена`); return; }
      insert({ id: x.id, kind, sku, name: kind === 'special' ? x.product : x.name, series: x.series ?? null, status, replacement: x.replacement || null, data, price: x.price, sort: lastSort(kind) + 100, active: own && (own.active ? 1 : 0) });
    };
    for (const m of json('dtm.json').models) add('dtm', m, 'active', m.values);
    for (const m of json('legacy.json')) add('dtm', m, m.status, m.values);
    for (const m of json('dta.json').modules) add('dta', m, m.status || 'active', m.values);
    for (const { id, product, status, sku, ...s } of json('specials.json')) add('special', { id, product, sku }, status || 'active', { cert: null, docs: '', ...s });
  });
  const site = publisher({ db, cfg, get, run, now, ready, list });
  const changed = fn => db.tx(() => { const r = fn(); site.touch(); return r; });

  /* ---------- проверка ---------- */
  const bad = (field, msg) => fail(422, msg, { fields: { [field]: msg } });
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const checkName = (kind, raw, id) => {
    const name = clean(raw).replace(/\s+/g, ' '); if (!NAME[kind][0].test(name)) bad('name', NAME[kind][1]);
    if (list(kind).some(c => c.id !== id && same(c.name, name))) fail(409, `Карточка «${name}» уже есть`, { fields: { name: 'Такая карточка уже есть' } });
    return name;
  };
  const checkSeries = s => { const x = str(s, 10).toUpperCase(); if (!/^[A-Z][A-Z0-9]{0,2}$/.test(x)) bad('series', 'Серия: латинская буква, можно с цифрой, например M или C4'); return x; };
  const checkValues = (kind, v) => {
    if (!Array.isArray(v) || v.length !== N[kind] || v.some(x => typeof x !== 'string')) fail(422, `Нужны все параметры: ${N[kind]}`);
    const long = v.findIndex(x => x.length > TEXT); if (long >= 0) fail(422, `«${rowName(kind, long)}»: не длиннее ${TEXT} знаков`);
    v = v.map(x => clean(x) || '—'); if (v[1] === '—') fail(422, `Заполните «${rowName(kind, 1)}»: этот текст стоит под названием на сайте`);
    return v;
  };
  const rowName = (kind, i) => names[kind][i].name ?? names[kind][i];
  const link = s => { try { const u = new URL(s); return ['http:', 'https:'].includes(u.protocol) && !/[\s"'<>\\]/.test(s) && !u.username; } catch { return false; } };
  const checkSpecial = s => {
    if (!s || typeof s !== 'object' || Array.isArray(s)) fail(422, 'Заполните карточку спецпроекта');
    const e = {}, t = (k, max) => { const x = typeof s[k] === 'string' ? clean(s[k]) : ''; if (x.length > max) e[k] = `Не длиннее ${max} знаков`; return x; }, o = { icon: /^[a-z0-9]{0,20}$/.test(s.icon ?? '') ? s.icon ?? '' : '', title: t('title', 80), name: t('name', 200), badge: t('badge', 120), text: t('text', 2000), tags: [], cert: null, docs: t('docs', 500) };
    if (!o.title) e.title = 'Заполните это поле'; if (!o.name) e.name = 'Заполните это поле'; if (!o.text) e.text = 'Заполните это поле';
    if (s.tags != null) { if (!Array.isArray(s.tags) || s.tags.length > 12 || s.tags.some(x => typeof x !== 'string' || x.length > 60)) e.tags = 'До 12 меток, каждая до 60 знаков'; else o.tags = s.tags.map(clean).filter(Boolean); }
    if (s.cert != null) { const c = Array.isArray(s.cert) ? s.cert.map(x => typeof x === 'string' ? clean(x) : '') : []; if (c.some(x => x.length > 300)) e.cert = 'Не длиннее 300 знаков'; else if (c.length !== 2 || !c[0] !== !c[1]) e.cert = 'Заполните название документа и его номер или оставьте оба поля пустыми'; else if (c[0]) o.cert = c; }
    if (o.docs && !link(o.docs)) e.docs = 'Ссылка должна начинаться с https://';
    if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
    return o;
  };
  const users = id => all('SELECT id, name FROM cards WHERE replacement = ? ORDER BY sort', id).map(x => ({ ...x }));
  // Статус и замена вместе. Для DTM снятая модель без замены запрещена, у модулей замена по желанию, у спецпроектов её нет
  const checkStatus = (c, status, replacement) => {
    if (typeof status !== 'string' || !Object.hasOwn(STATE, status)) bad('status', 'Неизвестный статус');
    if (status === 'active' || c.kind === 'special') return { status, replacement: null };
    const used = c.status === 'active' && users(c.id); if (used?.length) fail(409, `${c.name} указана как замена у ${used.map(x => x.name).join(', ')}. Сначала выберите им другую замену`, { used_by: used });
    const r = replacement == null || replacement === '' ? null : one(str(replacement, 80));
    if (!r && (replacement || c.kind === 'dtm')) bad('replacement', 'Выберите модель на замену');
    if (r && (r.kind !== c.kind || r.id === c.id || r.status !== 'active')) bad('replacement', 'Заменой может быть только другая актуальная модель');
    return { status, replacement: r?.id ?? null };
  };
  const withStatus = (c, s) => ({ ...c, ...s, data: c.kind === 'dtm' && s.status !== c.status ? [STATE[s.status], ...c.data.slice(1)] : c.data });
  // Новая модель встаёт после последней актуальной своей серии
  const place = (kind, series) => { const l = list(kind), i = l.findLastIndex(c => c.status === 'active' && c.series === series); if (i < 0) return lastSort(kind) + 100; const a = l[i].sort, b = l[i + 1]?.sort ?? a + 200; return b - a > 1 ? Math.floor((a + b) / 2) : a; };
  const create = b => {
    const kind = b.kind; if (typeof kind !== 'string' || !Object.hasOwn(NAME, kind)) bad('kind', 'Выберите вид карточки');
    const name = checkName(kind, b.name), id = b.id ? str(b.id, 60).toLowerCase() : slug(name);
    if (!ID[kind].test(id) || TAKEN.has(id)) bad(b.id ? 'id' : 'name', 'Из этого названия не получается адрес страницы. Выберите другое');
    if (one(id)) fail(409, `Адрес «${id}» занят другой карточкой`, { fields: { name: 'Адрес страницы занят другой карточкой' } });
    const sku = (str(b.sku, 60) || id).toUpperCase(); if (!/^[A-Z0-9][A-Z0-9._-]{1,39}$/.test(sku)) bad('sku', 'Артикул: латинские буквы, цифры, точка и дефис, от 2 до 40 знаков');
    if (get('SELECT 1 FROM products WHERE sku = ?', sku)) fail(409, `Артикул ${sku} уже есть`, { fields: { sku: 'Такой артикул уже есть' } });
    const series = kind === 'dtm' ? checkSeries(b.series || seriesOf(name)) : null, status = b.status ?? 'active';
    let c = { id, kind, sku, name, series, status: 'active', replacement: null, data: kind === 'special' ? checkSpecial(b.special) : checkValues(kind, b.values), sort: place(kind, series) };
    if (kind === 'dtm') c.data[0] = STATE.active;
    c = withStatus(c, checkStatus(c, status, b.replacement)); insert(c);
    return c;
  };
  const edit = (old, b) => {
    let c = { ...old };
    if (b.name !== undefined) c.name = checkName(c.kind, b.name, c.id);
    if (b.series !== undefined && c.kind === 'dtm') c.series = checkSeries(b.series);
    if (b.sort !== undefined) { if (!Number.isSafeInteger(b.sort) || Math.abs(b.sort) > 1e9) bad('sort', 'Порядок: целое число'); c.sort = b.sort; }
    if (c.kind === 'special') { if (b.special !== undefined) c.data = checkSpecial({ ...c.data, ...b.special }); }
    else if (b.values !== undefined) { c.data = checkValues(c.kind, b.values); if (c.kind === 'dtm') c.data[0] = old.data[0]; }
    if (b.status !== undefined || b.replacement !== undefined) c = withStatus(c, checkStatus(old, b.status ?? c.status, b.replacement === undefined ? c.replacement : b.replacement));
    const diff = ['name', 'series', 'status', 'replacement', 'sort'].some(k => c[k] !== old[k]) || JSON.stringify(c.data) !== JSON.stringify(old.data);
    if (diff) save(c, old);
    return diff;
  };

  /* ---------- Excel ---------- */
  const template = () => editBook(readFileSync(src(XLSX)));
  const head = x => clean(x?.v).split('(')[0].trim();
  function exportBook() {
    const t = template(), dtm = list('dtm'), act = dtm.filter(c => c.status === 'active'), old = dtm.filter(c => c.status !== 'active'), title = id => dtm.find(c => c.id === id)?.name;
    // from: первый столбец с моделями. Столбцы шаблона остаются на местах, новые модели встают перед столбцом-примером
    const sheet = (name, from, cards, extra, keep = true) => {
      const g = t.book.sheet(name), w = t.widths(name), H = g.rows[0], cols = [], left = new Set(cards);
      for (let i = from; keep && i < H.length; i++) {
        const n = head(H[i]); if (!n) continue;
        const c = cards.find(c => same(c.name, n) || c.id === slug(n)); if (c && left.delete(c)) cols.push([c, same(c.name, n) ? H[i].v : `${c.name} (${extra(c)})`, w[i]]); else if (!c && (n.includes('/') || n.startsWith('Модуль №'))) cols.push([null, i, w[i]]);
      }
      const at = cols.findIndex(x => !x[0]); cols.splice(at < 0 ? cols.length : at, 0, ...[...left].map(c => [c, `${c.name} (${extra(c)})`, 24]));
      return {
        cols: [...w.slice(0, from), ...cols.map(x => x[2] || 24)],
        rows: g.rows.map((r, y) => {
          const cells = r.slice(0, from).map((x, i) => ({ v: !i && y ? y : x.v, s: x.s }));
          for (const [c, h] of cols) cells.push(!c ? { v: r[h]?.v ?? '', s: r[h]?.s ?? 0 } : y ? { v: c.data[y - 1], s: t.textStyle(r[from].s) } : { v: h, s: H[from].s });
          // высоту строк шаблона увеличиваем, только если текст в неё не помещается
          const lines = Math.max(1, ...cells.slice(from).map((x, i) => Math.ceil(String(x.v).length / (cols[i][2] || 24)))); return { ht: Math.max(g.ht[y] || 24, lines > 2 ? lines * 13.5 : 0), cells };
        }),
      };
    };
    const d1 = sheet(SHEETS.dtm, 3, act, c => c.series + '-серия'), d2 = sheet(SHEETS.dta, 2, list('dta'), c => c.data[0]);
    const d4 = sheet(SHEETS.dtm, 3, old, c => `${c.status === 'archive' ? 'архив' : 'поддержка'}, замена ${title(c.replacement) ?? 'не выбрана'}`, false);
    t.put(SHEETS.dtm, d1); t.put(SHEETS.dta, d2); t.add(SHEETS.old, SHEETS.dtm, d4);
    return t.save();
  }
  // Разбор книги: { changes, added, errors, warnings } и что записать в базу
  function readImport(buf) {
    const book = readBook(buf), out = { changes: [], added: [], errors: [], warnings: [] }, todo = [], fresh = [], seen = new Map(), E = m => out.errors.push(m), W = m => out.warnings.push(m);
    const find = n => book.sheets.find(s => same(s.trim(), n)), parts = [['dtm', SHEETS.dtm, 3], ['dtm', SHEETS.old, 3], ['dta', SHEETS.dta, 2]].filter(p => find(p[1]));
    if (!parts.length) throw new XlsxError(`В книге нет листов «${SHEETS.dtm}» и «${SHEETS.dta}». Скачайте шаблон кнопкой выгрузки и заполните его`);
    for (const [kind, sheet, from] of parts) {
      const { rows } = book.sheet(find(sheet)), H = rows[0] || [], tab = `Лист «${sheet}»`, at = new Map(), cards = list(kind), before = out.errors.length;
      if (!clean(H[from - 1]?.v).startsWith('Параметр')) { E(`${tab}: в первой строке нет столбца «Параметр». Не меняйте первые столбцы шаблона`); continue; }
      rows.slice(1).forEach((r, y) => {
        const l = clean(r[from - 1]?.v?.slice(0, TEXT)); if (!l) { if (r.some((x, i) => i >= from && x?.v.trim())) E(`${tab}, строка ${y + 2}: нет названия параметра`); return; }
        const i = names[kind].findIndex((_, i) => rowName(kind, i) === l); if (i < 0) E(`${tab}, строка ${y + 2}: параметра «${l.slice(0, 80)}» нет в стандарте`); else if (at.has(i)) E(`${tab}, строка ${y + 2}: параметр «${l}» повторяется`); else at.set(i, r);
      });
      const lost = names[kind].map((_, i) => i).filter(i => !at.has(i)); if (lost.length) E(`${tab}: нет строк ${lost.slice(0, 5).map(i => `«${rowName(kind, i)}»`).join(', ')}${lost.length > 5 ? ` и ещё ${lost.length - 5}` : ''}`);
      if (out.errors.length > before) continue;
      const width = Math.max(H.length, ...rows.map(r => r.length));
      for (let c = from; c < width; c++) {
        const h = clean(H[c]?.v?.slice(0, TEXT)), name = head({ v: h }), col = `${tab}, столбец ${colName(c)}`, cells = names[kind].map((_, i) => at.get(i)[c]);
        if (H[c]?.bad) { E(`${tab}, ячейка ${H[c].ref}: нужно название модели текстом`); continue; }
        if (!name) { if (cells.some(x => x?.v.trim())) W(`${col}: нет названия модели, столбец пропущен`); continue; }
        if (kind === 'dtm' ? name.includes('/') : name.startsWith('Модуль №')) continue; // примеры в шаблоне
        const key = kind + name.toLowerCase(); if (seen.has(key)) { E(`${col}: «${name}» уже есть, ${seen.get(key)}`); continue; } seen.set(key, `столбец ${colName(c)} листа «${sheet}»`);
        const wrong = cells.map(x => x?.bad ? `${tab}, ячейка ${x.ref}: ${{ formula: 'формула. Вставьте значение текстом', date: 'Excel превратил значение в дату. Задайте ячейке формат «Текстовый» и введите его ещё раз', error: 'ошибка формулы. Вставьте значение текстом' }[x.bad]}` : x?.v.length > TEXT ? `${tab}, ячейка ${x.ref}: текст длиннее ${TEXT} знаков` : '').filter(Boolean);
        if (wrong.length) { wrong.slice(0, 10).forEach(E); continue; }
        const v = cells.map(x => clean(x?.v) || '—'), old = cards.find(x => same(x.name, name)), st = kind === 'dtm' && (v[0] === '—' ? 'active' : /^Актуальн/i.test(v[0]) ? 'active' : /поддержк/i.test(v[0]) ? 'support' : /снят|архив/i.test(v[0]) ? 'archive' : null);
        if (st === null) { E(`${col}, ${name}: статус «${v[0].slice(0, 60)}» непонятен. Нужен «${Object.values(STATE).join('», «')}»`); continue; }
        if (!old) {
          if (st && st !== 'active') E(`${col}: новую модель «${name}» можно добавить только актуальной. Снять её с производства и выбрать замену можно потом в карточке`);
          else if (!NAME[kind][0].test(name)) E(`${col}: «${name.slice(0, 60)}». ${NAME[kind][1]}`); else if (v[1] === '—') E(`${col}, ${name}: заполните «${rowName(kind, 1)}»`);
          else { fresh.push({ kind, name, series: kind === 'dtm' ? /\(([A-Z][A-Z0-9]?)-серия/.exec(h)?.[1] : undefined, values: v }); if (cards.some(x => x.status === 'active')) W(`${name}: такой карточки нет, будет создана новая. Если вы переименовали модель, меняйте название в карточке`); }
          continue;
        }
        if (v[1] === '—') { E(`${col}, ${name}: заполните «${rowName(kind, 1)}»`); continue; }
        const patch = { values: v.map((x, i) => x === clean(old.data[i]) ? old.data[i] : x) };
        if (kind === 'dtm') { patch.values[0] = old.data[0]; if (st !== old.status) { if (old.status === 'active') { E(`${name}: снять модель с производства можно в карточке, там выбирают замену`); continue; } patch.status = st; patch.values[0] = STATE[st]; } }
        const ch = patch.values.flatMap((x, i) => x === old.data[i] ? [] : [{ id: old.id, name: old.name, field: rowName(kind, i), from: old.data[i], to: x }]);
        if (ch.length) { out.changes.push(...ch); todo.push([old.id, patch]); }
      }
    }
    if (!parts.some(p => p[1] === SHEETS.dtm)) W(`Листа «${SHEETS.dtm}» нет, эти модели не менялись`); if (!parts.some(p => p[0] === 'dta')) W(`Листа «${SHEETS.dta}» нет, модули не менялись`);
    if (find(SHEETS.places)) { const g = b => JSON.stringify(b.rows.map(r => Array.from(r, x => clean(x?.v))).filter(r => r.some(Boolean)).map(r => r.join('|').replace(/\|+$/, ''))); if (g(book.sheet(find(SHEETS.places))) !== g(template().book.sheet(SHEETS.places))) W(`Лист «${SHEETS.places}» изменён, но города из Excel не загружаются: для нового города нужны координаты. Передайте список разработчику`); }
    return { out, todo, fresh };
  }
  const applyImport = ({ out, todo, fresh }) => { for (const [id, p] of todo) edit(one(id), p); out.added = fresh.map(f => { const c = create(f); return { id: c.id, name: c.name, kind: c.kind }; }); return out; };

  /* ---------- маршруты ---------- */
  const m = (method, path, fn) => on('manager', method, path, async x => { need(); return fn(x); });
  m('GET', '/admin/cards', () => ({ dtm: { rows: names.dtm, cards: list('dtm').map(view) }, dta: { rows: names.dta, cards: list('dta').map(view) }, special: { cards: list('special').map(view) } }));
  m('GET', '/admin/cards.xlsx', () => ({ file: exportBook(), name: `DuoTEC_Data_Standard_${now().slice(0, 10)}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  m('POST', '/admin/cards', ({ b }) => ({ card: view(changed(() => one(create(b).id))) }));
  m('POST', '/admin/cards/import', ({ raw, q }) => {
    const dry = q.get('dry') === '1'; let r;
    try { r = readImport(raw); } catch (e) { if (e instanceof XlsxError) fail(422, e.message); throw e; }
    if (r.out.errors.length) { if (dry) return { ...r.out, added: r.fresh.map(f => ({ id: slug(f.name), name: f.name, kind: f.kind })) }; fail(422, 'Файл не загружен. Исправьте ошибки и загрузите его ещё раз', r.out); }
    if (!r.todo.length && !r.fresh.length) return r.out;
    // Пробный прогон делает то же самое и откатывает: он найдёт и занятый артикул, и занятый адрес
    if (!dry) return changed(() => applyImport(r));
    const back = new Error(); try { db.tx(() => { applyImport(r); throw back; }); } catch (e) { if (e === back) return r.out; if (e.status) return { ...r.out, errors: [e.message] }; throw e; }
  });
  m('PATCH', '/admin/cards/:id', ({ p, b }) => {
    const old = one(p.id) || fail(404, 'Карточка не найдена');
    db.tx(() => { if (edit(old, b)) site.touch(); });
    return { ok: true, card: view(one(p.id)) };
  });
  m('POST', '/admin/publish', () => { if (!site.enabled) fail(409, 'Публикация не настроена. Администратору: задайте SITE_OUT'); if (!site.start()) fail(409, 'Сайт уже публикуется'); return { ok: true, publish: site.state() }; });
  return { publish: site.state, first: site.first, stop: site.stop };
}
