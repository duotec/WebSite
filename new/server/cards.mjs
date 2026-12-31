// Карточки товаров: создание, правка, статусы, Excel по шаблону владельца. Публикация сайта: publish.mjs
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NAME, STATE, TEXT, clean, exportBook, importCards, slug } from './xlsx.mjs';
import { publisher } from './publish.mjs';

const N = { dtm: 30, dta: 10 }, XLSX = 'DuoTEC_Data_Standard_2026.xlsx';
const seriesOf = name => { const k = name.replace('DTM ', '').toUpperCase(); return k.startsWith('X') ? 'X' : k[0]; };
const ID = { dtm: /^dtm-[a-z0-9][a-z0-9-]{0,40}$/, dta: /^(dta|dut)-[a-z0-9][a-z0-9-]{0,40}$/, special: /^[a-z][a-z0-9-]{1,40}$/ };
// Карточка спецпроекта это раздел главной страницы, эти имена на ней и в адресах заняты
const TAKEN = new Set(['dtm-x-line', 'main', 'nav', 'ask', 'bar', 'live', 'live-btn', 'pos', 'map', 'world', 'tip', 'cities', 'cmp', 'cmp-sub', 'compare', 'diff', 'csv', 'pdf', 'rfq', 'cab', 'day', 'day-r', 'ecosystem', 'open', 'special', 'rd', 'rd-block', 'in', 'lg', 'catalog', 'coverage', 'custom', 'partners', 'about', 'news', 'contacts', 'dta', 'equipment', 'custom-order', 'sq', 'k2', 'f1']);

export function registerCards(on, { db, cfg, fail, str, run, get, all, now }) {
  db.exec(readFileSync(new URL('./cards.sql', import.meta.url), 'utf8'));
  const src = f => join(cfg.siteSrc, 'data', f), json = f => JSON.parse(readFileSync(src(f), 'utf8'));
  const ready = ['dtm.json', 'dta.json', 'legacy.json', 'specials.json', XLSX].every(f => existsSync(src(f)));
  if (!ready && !cfg.dev) console.error(`[карточки] нет файлов сайта в ${cfg.siteSrc}, задайте SITE_SRC. Карточки и публикация выключены`);
  const names = ready ? { dtm: json('dtm.json').rows, dta: json('dta.json').rows } : { dtm: [], dta: [] };
  const template = () => readFileSync(src(XLSX));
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

  /* ---------- маршруты ---------- */
  const m = (method, path, fn) => on('manager', method, path, async x => { need(); return fn(x); });
  m('GET', '/admin/cards', () => ({ dtm: { rows: names.dtm, cards: list('dtm').map(view) }, dta: { rows: names.dta, cards: list('dta').map(view) }, special: { cards: list('special').map(view) } }));
  m('GET', '/admin/cards.xlsx', () => ({ file: exportBook(template(), list).save(), name: `DuoTEC_Data_Standard_${now().slice(0, 10)}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  m('POST', '/admin/cards', ({ b }) => ({ card: view(changed(() => one(create(b).id))) }));
  m('POST', '/admin/cards/import', ({ raw, q }) => {
    const dry = q.get('dry') === '1', write = (todo, fresh) => { for (const [id, p] of todo) edit(one(id), p); return fresh.map(create); };
    // Пробный прогон делает то же самое и откатывает
    const test = (...a) => { const back = new Error(); let r; try { db.tx(() => { r = write(...a); throw back; }); } catch (e) { if (e !== back) throw e; } return r; };
    return importCards(raw, { dry, fail, list, names, template, save: dry ? test : (...a) => changed(() => write(...a)) });
  });
  m('PATCH', '/admin/cards/:id', ({ p, b }) => {
    const old = one(p.id) || fail(404, 'Карточка не найдена');
    db.tx(() => { if (edit(old, b)) site.touch(); });
    return { ok: true, card: view(one(p.id)) };
  });
  m('POST', '/admin/publish', () => { if (!site.enabled) fail(409, 'Публикация не настроена. Администратору: задайте SITE_OUT'); if (!site.start()) fail(409, 'Сайт уже публикуется'); return { ok: true, publish: site.state() }; });
  return { publish: site.state, touch: site.touch, first: site.first, stop: site.stop };
}
