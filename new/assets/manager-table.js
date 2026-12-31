/* Панель, раздел «Характеристики»: таблица «параметры × модели». Правки живут черновиком в этом браузере, пока их не сохранят.
   Логика без DOM: manager-grid.js. Окна сбоку и история: manager-history.js. Данные: GET /admin/cards, PATCH /admin/cards */
(() => {
const M = window.DTManager, G = window.DTGrid; if (!M || !G) return;
const { S, $, $$, W, F, X, plural, when, esc, msg, say, toast, st, put, act, lost } = M, can = M.can;
const LIFE = { active: 'Актуальная', support: 'Поддержка', archive: 'Архив' }, WORDS = { ...LIFE, active2: 'Актуальные', support2: 'На поддержке', archive2: 'Снята с производства' };
const KIND = { dtm: 'Терминалы DTM', dta: 'Модули DTA' }, FIELD = { name: 'Название', series: 'Серия', status: 'Статус', replacement: 'Замена', sort: 'Порядок', special: 'Данные спецпроекта', sku: 'SKU', short: 'Кратко', about: 'Описание', photos: 'Фото', title: 'Короткое название', full: 'Полное название', badge: 'Строка над названием', text: 'Текст на главной странице', tags: 'Метки', cert: 'Сертификат', docs: 'Документация', icon: 'Значок' }, TOP = 'Карточка и магазин', ORDER = ['M', 'S', 'X'];
const small = matchMedia('(max-width:760px)'), cells = n => plural(n, 'ячейка', 'ячейки', 'ячеек'), inCells = n => plural(n, 'ячейке', 'ячейках', 'ячейках'), models = n => plural(n, 'модели', 'моделях', 'моделях');
const ico = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, I = { undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', find: 'M4 7h11m-3-3 3 3-3 3M20 17H9m3-3-3 3 3 3', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', help: 'M9.2 9a3 3 0 1 1 4.3 2.7c-1 .5-1.5 1.1-1.5 2.3M12 17.5v.1M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19', clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', more: 'M5 12h.1M12 12h.1M19 12h.1', prev: 'm15 5-7 7 7 7', next: 'm9 5 7 7-7 7', fold: 'm6 9 6 6 6-6', folds: 'm7 4 5 5 5-5M7 20l5-5 5 5M4 12h16' };

/* ---------- данные ---------- */
let C = null, raw0 = '', all = [], ids = new Map(), props = new Map(), err = '', loading, seen, stale = false;
const view = { kind: 'dtm', status: 'active', series: '', hide: [], fold: [], pin: '', one: '', ...(() => { try { return JSON.parse(S.keep('table-view')); } catch {} })() }, keepView = () => S.keep('table-view', JSON.stringify(view));
let q = '', diff = false, empty = false, cols = [], rows = [], colAt = {}, rowAt = {}, pane = '';
const byId = id => ids.get(id), row0 = (k, i) => { const r = C[k].rows[i]; return typeof r === 'string' ? { group: 'Параметры', name: r } : { ...r, group: r.group || 'Параметры' }; };
const diffOf = id => M.D.publish?.diff?.find(x => x.id === id), money = c => { const v = c.product?.price_base; return v ? M.money(v) : 'нет цены'; };
// Верх таблицы: поля карточки и то, как модель выглядит в магазине
const META = [
  { key: 'name', name: 'Название' }, { key: 'series', name: 'Серия', kind: 'dtm' }, { key: 'status', name: 'Статус', strict: true }, { key: 'replacement', name: 'Замена', hint: 'Какую модель советуем вместо снятой', strict: true },
  { key: 'sale', name: 'В продаже', ro: 'Продажу включают в разделе «Цены»', get: c => c.product ? c.product.active ? 'Да' : 'Нет' : '' },
  { key: 'price', name: 'РРЦ', perm: 'prices', ro: 'Цены меняют в разделе «Цены»', get: money }, { key: 'price', name: 'Цена', no: 'prices', ro: 'Цены ведёт менеджер', get: c => c.product ? c.product.has_price ? 'Есть' : 'Нет' : '' },
  { key: 'orders', name: 'Открытые заказы', ro: 'Считается по заказам', get: c => c.product?.orders_open ? String(c.product.orders_open) : '' },
  { key: 'site', name: 'На сайте', ro: 'Обновится после публикации сайта', when: () => !!M.D.publish?.diff, get: c => { const d = diffOf(c.id); return !d ? 'Опубликовано' : `Не опубликовано${d.n ? `: ${d.n}` : ''}`; } },
];
const rowsOf = k => [...META.filter(r => (!r.kind || r.kind === k) && (!r.perm || can(r.perm)) && (!r.no || !can(r.no)) && (!r.when || r.when())).map(r => ({ ...r, group: TOP })), ...C[k].rows.map((_, i) => ({ ...row0(k, i), key: String(i) })).slice(k === 'dtm' ? 1 : 0)];
let table = {}; // строки обоих видов по ключу
const rowBy = (kind, key) => table[kind]?.get(String(key)), kindOf = id => byId(id)?.kind || (/^dtm/.test(id) ? 'dtm' : 'dta');
const statusOf = s => { const x = G.fold(s); return Object.entries(WORDS).find(([k, t]) => G.fold(t) === x || k === x)?.[0].replace('2', '') ?? s; }, idOf = (s, kind) => all.find(c => c.id === s || c.kind === kind && (G.fold(c.name) === G.fold(s) || G.fold(val(c, 'name')) === G.fold(s)))?.id ?? s;
const base = (c, key) => /^\d+$/.test(key) ? G.clean(c.values[key]) : rowBy(c.kind, key)?.get ? rowBy(c.kind, key).get(c) : String(c[key] ?? '');
const val = (c, key) => { const d = drafts[G.key(c.id, key)]; return d ? d.v : base(c, key); };
const human = (key, v) => key === 'status' ? LIFE[v] || v : key === 'replacement' ? (byId(v) ? val(byId(v), 'name') : v) : v, show = (c, key) => human(key, val(c, key));
const read = (c, key, t) => { t = G.clean(t); return !t ? '' : key === 'status' ? statusOf(t) : key === 'replacement' ? idOf(t, c.kind) : key === 'series' ? t.toUpperCase() : t; };
const locked = (c, r) => !can('cards.edit') && !can('cards.propose') ? 'У вас нет права менять карточки' : r.ro || (r.key === 'replacement' && val(c, 'status') === 'active' ? 'Замена нужна только снятой модели' : '');
const full = c => G.percent(rowsOf(c.kind).filter(r => /^\d+$/.test(r.key)).map(r => val(c, r.key)));
const options = (c, r) => r.key === 'status' ? Object.values(LIFE) : r.key === 'replacement' ? all.filter(x => x.kind === c.kind && x.id !== c.id && val(x, 'status') === 'active').map(x => val(x, 'name')) : /^\d+$/.test(r.key) ? (r.options || []).map(G.clean).filter(Boolean) : [];

/* ---------- черновики: свои у каждого сотрудника, общие для всех вкладок ---------- */
let drafts = {}, me = null, errs = {}, bad = {}, unsaved = false, saving = false, note = '', fail = ''; const steps = G.history(), store = () => `table-draft:${me}`;
const stored = () => { try { return JSON.parse(S.keep(store())) || {}; } catch { return {}; } };
// Пишем только тронутые ключи, чтобы две вкладки не затирали друг друга
const persist = keys => { const d = stored(); for (const k of keys) if (drafts[k]) d[k] = drafts[k]; else delete d[k]; const j = Object.keys(d).length ? JSON.stringify(d) : null; S.keep(store(), j); unsaved = S.keep(store()) !== j; };
addEventListener('storage', e => { if (!me || !e.key?.endsWith(store()) || !C) return; const was = Object.keys(drafts); drafts = stored(); repaint([...new Set([...was, ...Object.keys(drafts)])]); });
const cur = k => { const [id, row] = G.unkey(k), c = byId(id); return c && rowBy(c.kind, row) ? base(c, row) : undefined; };
const recheck = () => { const was = bad; bad = { ...G.check(drafts, { byId, val, name: c => val(c, 'name'), all }), ...errs }; return Object.keys({ ...was, ...bad }).filter(k => was[k] !== bad[k]); };
// list: [[ключ, новое значение]]. Возвращает, сколько ячеек изменилось
const write = (list, silent) => {
  const op = [], seenK = new Set(); fail = '';
  for (const [k, v] of list) { const [id, row] = G.unkey(k), c = byId(id); if (!c || seenK.has(k)) continue; seenK.add(k); const was = val(c, row); if (was === v) continue; G.set(drafts, k, v, base(c, row)); delete errs[k]; op.push([k, was, v]); }
  if (!silent) steps.push(op); const keys = op.map(x => x[0]); persist(keys); repaint(keys); return op.length;
};
const conflicts = () => Object.entries(drafts).filter(([, d]) => d.c).map(([k]) => k);

/* ---------- загрузка ---------- */
const load = () => loading ??= (async () => {
  try {
    const [c, p] = await Promise.all([S.api('GET', '/admin/cards'), can('cards.edit') || can('cards.propose') ? S.api('GET', '/admin/proposals?state=open').catch(e => { if (e.status === 401) throw e; return { proposals: [] }; }) : { proposals: [] }]);
    if (me !== M.D.me?.email) { me = M.D.me?.email; drafts = stored(); errs = {}; }
    const j = JSON.stringify([c, p, M.D.publish?.diff, M.D.me]); err = ''; if (j === raw0) return; raw0 = j; C = c; fill(p.proposals); stale = true;
  } catch (e) { if (e.status === 401) { lost(e); return; } err = e.message; } finally { loading = null; }
})();
const fill = list => {
  const rank = c => (c.status === 'active' ? 0 : 100) + (ORDER.indexOf(c.series) + 1 || 9);
  all = ['dtm', 'dta'].flatMap(k => C[k].cards.map((c, i) => [{ ...c, kind: k }, i]).sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j).map(x => x[0])); ids = new Map(all.map(c => [c.id, c]));
  table = Object.fromEntries(['dtm', 'dta'].map(k => [k, new Map(rowsOf(k).map(r => [r.key, r]))])); if (C.dtm.rows[0]) table.dtm.set('0', { ...row0('dtm', 0), key: '0', ro: 'Меняется вместе со статусом' });
  props = new Map(); for (const p of list) for (const x of p.items) if (x.id) for (const c of x.changes || []) props.set(G.key(x.id, T.rowOf(c)), { by: p.by, v: T.raw(c.to), mine: p.by?.email === me });
  persist(G.rebase(drafts, cur)); recheck();
};

/* ---------- что показываем ---------- */
// fresh: фильтр поменяли. Иначе видимое остаётся на месте: ячейка не убегает из «Пустых», как только её заполнили
const layout = fresh => {
  const mine = all.filter(c => c.kind === view.kind), was = { c: new Set(fresh ? [] : cols), r: new Set(fresh ? [] : rows.map(r => r.key)) }, words = G.words(q), named = words.length ? mine.filter(c => G.match(q, val(c, 'name')) || G.fold(c.sku) === G.fold(q.trim())) : [];
  if (view.series && !mine.some(c => c.series === view.series)) view.series = '';
  const fits = c => (!view.status || (view.status === 'site' ? !!diffOf(c.id) : c.status === view.status)) && (!view.series || c.series === view.series) && !view.hide.includes(c.id);
  let l = mine.filter(c => named.length ? named.includes(c) : fits(c) || was.c.has(c.id) && !view.hide.includes(c.id)); if (small.matches) l = named.length ? named : l;
  if (!fresh) l = [...cols.map(byId).filter(c => l.includes(c)), ...l.filter(c => !cols.includes(c.id))]; // после смены статуса столбец не прыгает
  const pin = !small.matches && byId(view.pin); if (pin && pin.kind === view.kind) l = [pin, ...l.filter(c => c !== pin)];
  cols = l.map(c => c.id); if (!cols.includes(view.one)) view.one = cols[0] || '';
  const seenCols = small.matches ? [byId(view.one)].filter(Boolean) : l;
  rows = rowsOf(view.kind).filter(r => {
    if (r.key === 'replacement' && !seenCols.some(c => val(c, 'status') !== 'active')) return false; // у актуальных моделей замены нет
    if (was.r.has(r.key)) return true; const v = seenCols.map(c => val(c, r.key));
    if (words.length && !named.length && !G.match(q, r.name, r.group) && !v.some(x => G.match(q, human(r.key, x)))) return false;
    return !(diff && !G.differs(v)) && !(empty && (r.ro || !/^\d+$/.test(r.key) || v.every(G.filled)));
  });
};
const open = r => !view.fold.includes(r.group) || !!q || diff || empty;
let R = []; // строки, по которым ходит курсор: свёрнутые группы выпадают

/* ---------- таблица ---------- */
let tds = [], heads = [], names = [], A = { r: 0, c: 0 }, B = { r: 0, c: 0 }, P = { r: 0, c: 0 }, ed = null, drag = null, hits = new Set();
const box = () => $('.mt'), wrap = () => $('.mt-w'), sel = () => G.rect(A, B), one = () => A.r === B.r && A.c === B.c, cellOf = (r, c) => [byId(cols[c]), R[r]], keyAt = (r, c) => G.key(cols[c], R[r].key);
const stateOf = (c, r) => { const k = G.key(c.id, r.key), d = drafts[k], p = props.get(k), v = human(r.key, d ? d.v : base(c, r.key)); return { k, d, p, v, e: bad[k] }; };
const cellCls = (c, r, s) => ['mt-c', r.ro || r.key === 'replacement' && val(c, 'status') === 'active' ? 'ro' : '', s.v ? '' : 'nil', s.d ? 'd' : '', s.d?.c ? 'x' : '', s.e ? 'bad' : '', s.p ? 'pr' : '', view.pin && byId(view.pin)?.kind === c.kind && c.id !== view.pin && !r.ro ? val(byId(view.pin), r.key) === val(c, r.key) ? 'same' : 'dif' : '', r.key === 'site' && diffOf(c.id) || r.key === 'price' && c.product?.active && !c.product.has_price && !c.product.price_base ? 'hot' : '', hits.has(s.k) ? 'hit' : ''].filter(Boolean).join(' ');
const cellIn = (c, r, s) => `<div>${r.key === 'status' && LIFE[val(c, 'status')] ? st(val(c, 'status'), s.v) : esc(s.v) || '—'}</div>${s.e || s.d || s.p ? `<span class="vh">${[s.d?.c ? 'расхождение' : s.d ? 'изменено' : '', s.e ? `ошибка: ${esc(s.e)}` : '', s.p ? 'есть предложение' : ''].filter(Boolean).join(', ')}</span>` : ''}`;
const headIn = c => { const p = full(c), n = Object.keys(drafts).filter(k => G.unkey(k)[0] === c.id).length; return `<div><b>${esc(val(c, 'name'))}</b><button type="button" tabindex="-1" data-act="tcol" data-id="${c.id}" aria-label="Действия: ${esc(c.name)}">${ico(I.more)}</button></div><small>${esc(c.sku)}</small>${st(c.status, LIFE[c.status])}<span class="mt-pc" title="Прочерки и «н/д» считаем незаполненными"><span class="vz-l" style="--w:${p}%"></span>${p}\u00a0%<span class="vh"> заполнено</span></span><span class="mt-fl">${[view.pin === c.id ? 'образец' : '', n ? `<em>правок: ${n}</em>` : '', diffOf(c.id) ? 'не на сайте' : ''].filter(Boolean).join(', ')}</span>`; };
const gridHtml = () => {
  let g = null, i = -1; R = rows.filter(open); const cs = cols.map(byId);
  return `<table class="mt-t" role="grid" aria-label="${KIND[view.kind]}: характеристики" aria-describedby="mt-hint" aria-multiselectable="true"${can('cards.edit') || can('cards.propose') ? '' : ' aria-readonly="true"'}><colgroup><col class="mt-c0">${cs.map(() => '<col>').join('')}</colgroup><thead><tr><th class="mt-x" scope="col"><button type="button" tabindex="-1" data-act="tall" title="Выделить всё, Ctrl+A">Параметр</button></th>${cs.map((c, k) => `<th scope="col" data-h="${k}"${view.pin === c.id ? ' class="mt-pn"' : ''}>${headIn(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => {
    const top = r.group === g ? '' : (g = r.group, `<tr class="mt-g"><th colspan="${cs.length + 1}" scope="colgroup"><button type="button" data-act="tfold" data-g="${esc(g)}" aria-expanded="${open(r)}">${ico(I.fold)}${esc(g)}</button></th></tr>`);
    if (!open(r)) return top; i++;
    return `${top}<tr><th scope="row" data-r="${i}"${r.hint ? ` title="${esc(r.hint)}"` : ''}>${esc(r.name)}</th>${cs.map((c, k) => { const s = stateOf(c, r); return `<td data-r="${i}" data-c="${k}" class="${cellCls(c, r, s)}${view.pin === c.id ? ' mt-pn' : ''}"${locked(c, r) ? ' aria-readonly="true"' : ''}>${cellIn(c, r, s)}</td>`; }).join('')}</tr>`;
  }).join('')}</tbody></table>`;
};
const paintAt = (r, c) => { const [m, x] = cellOf(r, c), s = stateOf(m, x), td = tds[r][c]; if (ed?.td === td) return; td.className = cellCls(m, x, s) + (view.pin === m.id ? ' mt-pn' : '') + (G.has(sel(), r, c) ? ' s' : ''); td.innerHTML = cellIn(m, x, s); if (locked(m, x)) td.setAttribute('aria-readonly', true); else td.removeAttribute('aria-readonly'); };
const repaint = keys => {
  if (!C || !$('.mt-w')) return; if (keys.some(k => k.endsWith(':status')) && !small.matches && !ed) { recheck(); return render(); } // появилась или ушла строка «Замена»
  const more = recheck(), list = new Set([...keys, ...more]), touched = new Set();
  for (const k of list) { const [id, row] = G.unkey(k), c = byId(id); if (!c) continue; touched.add(id); if (small.matches) { if (id === view.one) phonePaint(row); continue; } const r = rowAt[row], i = colAt[id]; if (r !== undefined && i !== undefined) paintAt(r, i); }
  if (small.matches) phoneHead(); else for (const id of touched) { const i = colAt[id]; if (i === undefined) continue; heads[i].innerHTML = headIn(byId(id)); for (const x of ['replacement', 'sale']) if (rowAt[x] !== undefined) paintAt(rowAt[x], i); if (id === view.pin) cols.forEach((_, c) => { for (const k of keys) { const r = rowAt[G.unkey(k)[1]]; if (r !== undefined) paintAt(r, c); } }); }
  if (!small.matches) { handle(); info(); } bar();
};
const render = fresh => {
  if (!C || !box()) return; const w = wrap(), act0 = R[P.r]?.key, id0 = cols[P.c], focus = w.contains(document.activeElement) && document.activeElement.tagName === 'TD', anchor = [R[A.r]?.key, cols[A.c], R[B.r]?.key, cols[B.c]];
  stale = false; layout(fresh); tools();
  if (small.matches) { w.innerHTML = phoneHtml(); w.classList.add('mt-ph'); R = rows; rowAt = {}; colAt = {}; $$('textarea', w).forEach(grow); bar(); return; }
  w.classList.remove('mt-ph');
  if (!cols.length || !rows.length) { R = []; tds = []; w.innerHTML = `<p class="mg-none">${!cols.length ? 'Ни одной модели по этим условиям.' : empty ? 'Пустых значений нет.' : diff ? 'Различий нет.' : 'Ничего не нашли.'} <button class="btn txt sm" type="button" data-act="treset">Сбросить фильтры</button></p>`; bar(); info(); return; }
  w.innerHTML = gridHtml(); tds = R.map(() => []); $$('td', w).forEach(td => { tds[td.dataset.r][td.dataset.c] = td; }); heads = $$('[data-h]', w); names = $$('th[data-r]', w); rowAt = Object.fromEntries(R.map((r, i) => [r.key, i])); colAt = Object.fromEntries(cols.map((c, i) => [c, i]));
  const at = (r, c) => ({ r: rowAt[r] ?? Math.min(P.r, Math.max(0, R.length - 1)), c: colAt[c] ?? Math.min(P.c, cols.length - 1) }); painted = null;
  if (R.length) { const p = at(act0, id0), whole = anchor.every((x, i) => (i % 2 ? colAt : rowAt)[x] !== undefined); A = whole ? at(anchor[0], anchor[1]) : p; B = whole ? at(anchor[2], anchor[3]) : p; P = p; mark(focus, true); } else info(); bar(); search();
};

/* ---------- выделение ---------- */
let painted = null, roving = null; const knob = Object.assign(document.createElement('i'), { className: 'mt-k' });
const handle = () => { const x = sel(), td = tds[x.r1]?.[x.c1]; if (td && !ed && (can('cards.edit') || can('cards.propose'))) td.append(knob); else knob.remove(); };
const mark = (focus = true, quiet) => {
  const x = sel(), old = painted;
  if (old) G.each(old, (r, c) => { if (!G.has(x, r, c) && tds[r]?.[c]) { tds[r][c].classList.remove('s'); tds[r][c].removeAttribute('aria-selected'); } });
  G.each(x, (r, c) => { if (!old || !G.has(old, r, c)) { tds[r][c].classList.add('s'); tds[r][c].setAttribute('aria-selected', true); } }); painted = x;
  names.forEach((e, i) => e.classList.toggle('on', i >= x.r0 && i <= x.r1)); heads.forEach((e, i) => e.classList.toggle('on', i >= x.c0 && i <= x.c1));
  const td = tds[P.r]?.[P.c]; if (!td) return; if (roving !== td) { roving?.removeAttribute('tabindex'); roving?.classList.remove('a'); roving = td; } td.tabIndex = 0; td.classList.add('a');
  if (focus) { td.focus({ preventScroll: true }); if (!quiet) (one() ? td : tds[B.r][B.c]).scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); }
  handle(); info();
};
let clicked = ''; // ячейка, куда уже щёлкнули: второй щелчок откроет правку, а пришли с клавиатуры, то нет
const to = (p, extend) => { clicked = ''; if (extend) B = p; else A = B = P = p; if (Date.now() - told > 1500) tell(''); mark(); };
const go = (id, row) => {
  const c = byId(id); if (!c) return false; const r = row === undefined ? undefined : rowBy(c.kind, row);
  if (small.matches) { view.kind = c.kind; view.one = id; if (!cols.includes(id)) { view.status = view.series = ''; view.hide = view.hide.filter(x => x !== id); } q = ''; empty = false; render(true); if (r) { const f = $(`[data-k="${r.key}"]`, wrap()); f?.scrollIntoView({ block: 'center', behavior: 'instant' }); $('textarea,select', f || wrap())?.focus({ preventScroll: true }); } return true; }
  if (view.kind !== c.kind || !cols.includes(id)) { view.kind = c.kind; q = ''; diff = empty = false; if (!(view.status === c.status || !view.status)) view.status = ''; if (view.series !== c.series) view.series = ''; view.hide = view.hide.filter(x => x !== id); render(true); }
  if (r && rowAt[r.key] === undefined) { q = ''; diff = empty = false; view.fold = view.fold.filter(g => g !== r.group); render(true); }
  to({ r: r ? rowAt[r.key] ?? 0 : 0, c: colAt[id] }); return true;
};

/* ---------- строка над таблицей: полный текст ячейки ---------- */
let told = 0; const tell = t => { const e = $('.mt-say'); if (e) { e.textContent = t; told = Date.now(); } };
const info = () => {
  const e = $('.mt-i'); if (!e || small.matches) return; let h = '';
  if (R.length && cols.length && tds.length) {
    const x = sel(), n = G.size(x);
    if (n > 1) { let f = 0, d = 0; G.each(x, (r, c) => { const s = stateOf(...cellOf(r, c)); if (G.filled(s.v)) f++; if (s.d) d++; }); h = `<p><b>Выделено: ${cells(n)}</b><span>заполнено ${f}${d ? `, изменено ${d}` : ''}</span></p><p class="mt-v">${esc(R[x.r0].name)}${x.r1 > x.r0 ? ` … ${esc(R[x.r1].name)}` : ''}</p>`; }
    else { const [c, r] = cellOf(P.r, P.c), s = stateOf(c, r), why = locked(c, r); h = `<p><b>${esc(val(c, 'name'))}</b><span>${esc(r.name)}</span></p><p class="mt-v">${s.e ? `<em>${esc(s.e)}</em> ` : ''}${esc(s.v) || '<i>пусто</i>'}${s.d?.c ? ` <em>${esc(s.d.c.by?.name || s.d.c.by || 'Другой сотрудник')} поменял на «${esc(human(r.key, s.d.c.v)) || 'пусто'}»</em>` : s.d ? ` <span>было: ${esc(human(r.key, s.d.b)) || 'пусто'}</span>` : s.p ? ` <span>${s.p.mine ? 'вы предложили' : `предлагает ${esc(s.p.by?.name || '')}`}: ${esc(human(r.key, s.p.v)) || 'пусто'}</span>` : why ? ` <span>${why}</span>` : ''}</p>`; }
  }
  if (e._h !== h) { e._h = h; e.innerHTML = h; }
};

/* ---------- редактор ячейки ---------- */
const input = Object.assign(document.createElement('textarea'), { className: 'mt-ed', rows: 1, spellcheck: false }); input.setAttribute('aria-autocomplete', 'list');
const list = Object.assign(document.createElement('div'), { className: 'mt-o', id: 'mt-o', hidden: true }); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Подсказки');
let opt = [], pick = -1, typed = false;
const grow = e => { e.style.height = 0; e.style.height = `${e.scrollHeight + 2}px`; };
const hideList = () => { list.hidden = true; opt = []; pick = -1; input.removeAttribute('aria-activedescendant'); input.removeAttribute('aria-controls'); };
const suggest = force => {
  if (!ed) return; const v = input.value.trim(), l = options(...cellOf(ed.r, ed.c)), r = R[ed.r]; opt = (typed && v ? l.filter(x => G.match(v, x)) : l).slice(0, 12); pick = -1; input.removeAttribute('aria-activedescendant');
  if (!opt.length || opt.length === 1 && G.fold(opt[0]) === G.fold(v) || !typed && !force && !r.strict && !['select', 'bool'].includes(r.type) || typed && !v && !r.strict) return hideList();
  list.innerHTML = opt.map((x, i) => `<div role="option" id="mt-o${i}" data-i="${i}" aria-selected="false">${esc(x)}</div>`).join(''); list.hidden = false; input.setAttribute('aria-controls', 'mt-o'); dock();
};
// список стоит вне таблицы, чтобы её край его не обрезал
const dock = () => {
  const b = ed.td.getBoundingClientRect(), i = input.getBoundingClientRect(), h = list.offsetHeight, up = i.bottom + h + 6 > innerHeight && b.top - h - 4 > 0; list.style.minWidth = `${b.width}px`; list.style.left = `${Math.max(4, Math.min(b.left, innerWidth - list.offsetWidth - 8))}px`; list.style.top = `${up ? b.top - h - 3 : i.bottom + 3}px`;
};
const choose = i => { pick = (i + opt.length) % opt.length; $$('[role=option]', list).forEach((e, k) => { e.setAttribute('aria-selected', k === pick); if (k === pick) e.scrollIntoView({ block: 'nearest', behavior: 'instant' }); }); input.setAttribute('aria-activedescendant', `mt-o${pick}`); };
// type: начали печатать поверх, стрелки сохраняют и уводят дальше. Иначе стрелки двигают курсор в тексте
const edit = (type, text) => {
  const td = tds[P.r]?.[P.c]; if (!td || ed) return; const [c, r] = cellOf(P.r, P.c), no = locked(c, r); if (no) { tell(no); return; }
  td.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); ed = { r: P.r, c: P.c, td, type, k: keyAt(P.r, P.c) }; typed = type; knob.remove(); td.classList.add('ed');
  input.value = text ?? (type ? '' : show(c, r.key)); input.maxLength = 300; input.setAttribute('aria-label', `${r.name}, ${val(c, 'name')}`); td.append(input); grow(input); input.focus({ preventScroll: true }); if (r.strict) input.select(); else if (!type) input.setSelectionRange(input.value.length, input.value.length); suggest();
};
const finish = keep => {
  if (!ed) return false; const { r, c, td, k } = ed, [m, x] = cellOf(r, c); let t = input.value;
  // в списке без свободного ввода хватает начала слова
  if (keep && x.strict && t.trim() && !options(m, x).some(o => G.fold(o) === G.fold(t.trim())) && opt.length === 1) t = opt[0];
  ed = null; hideList(); input.remove(); td.classList.remove('ed'); S.keep(store() + ':typing', null);
  if (keep) write([[k, read(m, x.key, t)]]); paintAt(r, c); handle(); return true;
};
const commit = () => { if (!ed) return; const f = document.activeElement === input; finish(true); if (f) tds[P.r]?.[P.c]?.focus({ preventScroll: true }); if (stale) render(); };
const walk = (down, back) => { const x = sel(), solo = G.size(x) === 1, whole = { r0: 0, c0: 0, r1: R.length - 1, c1: cols.length - 1 }; if (solo) { const p = down ? G.move(P, back ? -1 : 1, 0, R.length, cols.length) : G.next(P, whole, false, back, false); if (!p) return false; to(p); } else { P = G.next(P, x, down, back, true); mark(true, true); tds[P.r][P.c].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); } return true; };
input.addEventListener('input', () => { typed = true; grow(input); suggest(); S.keep(store() + ':typing', JSON.stringify([ed.k, input.value])); });
input.addEventListener('blur', () => { if (ed) { finish(true); if (stale) render(); } });
list.addEventListener('pointerdown', e => { e.preventDefault(); const o = e.target.closest('[data-i]'); if (o && ed) { input.value = opt[o.dataset.i]; hideList(); commit(); } });
input.addEventListener('keydown', e => {
  if (e.isComposing) return; const k = e.key, mod = e.ctrlKey || e.metaKey, shown = !list.hidden, take = () => { if (pick >= 0) input.value = opt[pick]; }; e.stopPropagation();
  const done = f => { e.preventDefault(); take(); finish(true); f?.(); if (stale) render(); };
  if (mod && e.code === 'KeyS') { done(() => { mark(true, true); save(); }); return; }
  if (k === 'Escape') { e.preventDefault(); if (shown && pick >= 0) { pick = -1; suggest(true); return; } finish(false); mark(true, true); if (stale) render(); return; }
  if (k === 'Enter' && mod) return done(() => { const x = sel(), v = val(byId(cols[P.c]), R[P.r].key), l = []; G.each(x, (r, c) => { const [m, y] = cellOf(r, c); if (!locked(m, y) && !!y.strict === !!R[P.r].strict && (!y.strict || r === P.r)) l.push([keyAt(r, c), v]); }); const n = write(l); mark(true, true); tell(`Заполнено: ${cells(n + 1)}`); });
  if (k === 'Enter') return done(() => { mark(true, true); walk(true, e.shiftKey); });
  if (k === 'Tab') return done(() => { mark(true, true); walk(false, e.shiftKey); });
  if ((k === 'ArrowDown' || k === 'ArrowUp') && e.altKey) { e.preventDefault(); typed = false; return suggest(true); }
  if ((k === 'ArrowDown' || k === 'ArrowUp') && shown) { e.preventDefault(); return choose(k === 'ArrowDown' ? pick + 1 : pick < 0 ? opt.length - 1 : pick - 1); }
  if (ed.type && /^Arrow/.test(k) && !e.shiftKey && !mod) return done(() => to(G.move(P, k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0, k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0, R.length, cols.length)));
  if (k === 'F2') { e.preventDefault(); ed.type = !ed.type; }
});

/* ---------- буфер обмена, заполнение, очистка ---------- */
const copyText = (x, headers) => { const l = []; for (let r = x.r0; r <= x.r1; r++) { const a = headers ? [R[r].name] : []; for (let c = x.c0; c <= x.c1; c++) a.push(show(...((m, y) => [m, y.key])(...cellOf(r, c)))); l.push(a); } if (headers) l.unshift(['Параметр', ...cols.slice(x.c0, x.c1 + 1).map(id => val(byId(id), 'name'))]); return G.build(l); };
// Общий путь для вставки, заполнения и замены: [[строка, столбец, текст]]
const lay = (l, word, cut = 0) => {
  const ok = [], n = { no: 0 }; for (const [r, c, t] of l) { const [m, y] = cellOf(r, c); if (locked(m, y)) { const next = y.key === 'replacement' && l.some(([a, b, v]) => b === c && R[a].key === 'status' && statusOf(G.clean(v)) !== 'active'); if (!next) { n.no++; continue; } } ok.push([G.key(m.id, y.key), read(m, y.key, t)]); }
  const done = write(ok); tell([done ? `${word}: ${cells(done)}` : 'Значения те же, менять нечего', n.no ? `пропущено ${n.no}: их здесь не меняют` : '', cut ? `не поместилось ${cut}` : ''].filter(Boolean).join(', ')); return done;
};
const paste = t => { if (!R.length || !t) return; const p = G.place(sel(), G.parse(t), R.length, cols.length); lay(p.cells, 'Вставлено', p.cut); A = { r: p.rect.r0, c: p.rect.c0 }; B = { r: p.rect.r1, c: p.rect.c1 }; P = A; mark(true, true); };
const clear = () => { const l = []; G.each(sel(), (r, c) => { if (!R[r].strict && R[r].key !== 'name' && R[r].key !== 'series') l.push([r, c, '']); }); lay(l, 'Очищено'); };
const fillTo = (from, x) => lay(G.fill(from, x).filter(([r, , a]) => R[r].strict || R[a].strict || !/^\d+$/.test(R[a].key) ? r === a : true).map(([r, c, a, b]) => [r, c, show(byId(cols[b]), R[a].key)]), 'Заполнено');
const fillDir = down => { const x = sel(), from = { ...x }; if (down) { from.r1 = from.r0; if (x.r0 === x.r1) { if (!x.r0) return; from.r0 = from.r1 = x.r0 - 1; } } else { from.c1 = from.c0; if (x.c0 === x.c1) { if (!x.c0) return; from.c0 = from.c1 = x.c0 - 1; } } fillTo(from, x); };
// Ячейку открыли щелчком и ещё не печатали: вставка таблицы относится к таблице, а не к тексту
input.addEventListener('paste', e => { const t = e.clipboardData.getData('text/plain'); if (typed || !/[\t\n]/.test(t.replace(/\r?\n$/, ''))) return; e.preventDefault(); finish(false); mark(true, true); paste(t); });
input.addEventListener('copy', e => { if (input.selectionStart !== input.selectionEnd) return; e.preventDefault(); e.clipboardData.setData('text/plain', input.value); });
const grid = e => R.length && !ed && e.target.closest?.('.mt-t') && !small.matches;
document.addEventListener('copy', e => { if (!grid(e)) return; e.preventDefault(); e.clipboardData.setData('text/plain', copyText(sel())); const x = sel(); tell(one() ? 'Скопировано' : `Скопировано: ${x.r1 - x.r0 + 1} × ${x.c1 - x.c0 + 1}`); });
document.addEventListener('cut', e => { if (!grid(e)) return; e.preventDefault(); e.clipboardData.setData('text/plain', copyText(sel())); clear(); });
document.addEventListener('paste', e => { if (!grid(e)) return; e.preventDefault(); paste(e.clipboardData.getData('text/plain')); });
const jump = op => { if (!op) return tell('Отменять больше нечего'); commit(); const l = op.map(([k, v]) => [k, v]), n = write(l, true), [id, row] = G.unkey(l[0][0]); if (!small.matches && colAt[id] !== undefined && rowAt[row] !== undefined) to({ r: rowAt[row], c: colAt[id] }); const hidden = !small.matches && (colAt[id] === undefined || rowAt[row] === undefined); tell(`Готово: ${cells(n)}${hidden ? `, сейчас скрыто: ${byId(id)?.name}` : ''}`); };
const undo = () => { commit(); jump(steps.undo()); }, redo = () => { commit(); jump(steps.redo()); };

/* ---------- клавиатура. Буквы берём по e.code: в русской раскладке Ctrl+Z это «я» ---------- */
document.addEventListener('keydown', e => {
  const t = e.target; if (!t.closest || !t.closest('.mt') || t.closest('dialog,.mt-m') || !C) return; const mod = e.ctrlKey || e.metaKey, code = e.code, k = e.key;
  if (mod && !e.altKey && code === 'KeyS') { e.preventDefault(); return void save(); }
  const field = t.closest('input,textarea,select');
  if (mod && !e.altKey && !field && (code === 'KeyZ' || code === 'KeyY')) { e.preventDefault(); return code === 'KeyY' || e.shiftKey ? redo() : undo(); }
  if (mod && !e.altKey && code === 'KeyH' && !small.matches) { e.preventDefault(); return void openPane('find'); }
  const td = t.closest('td'); if (!td || ed || !grid(e) || e.isComposing) return;
  const nR = R.length, nC = cols.length, at = e.shiftKey ? B : P, dir = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k], stop = f => { e.preventDefault(); f(); };
  const filled = (r, c) => !!val(byId(cols[c]), R[r].key), page = Math.max(1, Math.floor(wrap().clientHeight / 40) - 3);
  if (e.altKey && k === 'ArrowDown') return stop(() => { edit(false); suggest(true); });
  if (dir && !e.altKey) return stop(() => to(mod ? G.edge(at, ...dir, filled, nR, nC) : G.move(at, ...dir, nR, nC), e.shiftKey));
  if (k === 'Home' || k === 'End') return stop(() => to({ r: mod ? k === 'Home' ? 0 : nR - 1 : at.r, c: k === 'Home' ? 0 : nC - 1 }, e.shiftKey));
  if (k === 'PageUp' || k === 'PageDown') return stop(() => to(G.move(at, k === 'PageUp' ? -page : page, 0, nR, nC), e.shiftKey));
  if (k === 'Tab') { if (walk(false, e.shiftKey)) e.preventDefault(); return; }
  if (k === 'Enter' && !one()) return stop(() => walk(true, e.shiftKey));
  if (k === 'Enter' && e.shiftKey) return stop(() => walk(true, true));
  if (k === 'Enter' || k === 'F2') return stop(() => edit(false));
  if (k === 'Escape') return stop(() => to(P));
  if (k === 'F6') return stop(() => $('.mt-tl [data-act=tkind]').focus());
  if (k === 'Delete' || k === 'Backspace') return stop(clear);
  if (k === 'ContextMenu' || k === 'F10' && e.shiftKey) return stop(() => { const b = td.getBoundingClientRect(); menu(cellMenu(), b.left + 12, b.bottom); });
  if (code === 'Space' && (mod || e.shiftKey)) return stop(() => { const x = sel(); if (mod) { A = { r: 0, c: x.c0 }; B = { r: nR - 1, c: x.c1 }; } else { A = { r: x.r0, c: 0 }; B = { r: x.r1, c: nC - 1 }; } mark(true, true); });
  if (mod && !e.altKey) { const f = { KeyA: () => { A = { r: 0, c: 0 }; B = { r: nR - 1, c: nC - 1 }; mark(true, true); }, KeyD: () => fillDir(true), KeyR: () => fillDir(false), KeyF: () => $('.mt-q').focus() }[code]; if (f && !e.shiftKey) stop(f); return; }
  if (code === 'Space' && R[P.r].type === 'bool' && one()) return stop(() => { const [c, r] = cellOf(P.r, P.c), o = options(c, r), l = o.length > 1 ? o : [...o, '']; if (!locked(c, r)) write([[keyAt(P.r, P.c), l[(l.indexOf(val(c, r.key)) + 1) % l.length]]]); });
  if ((k.length === 1 && (!e.altKey || e.getModifierState('AltGraph'))) || k === 'Process' || k === 'Dead') edit(true);   // сама буква попадёт уже в редактор
});

/* ---------- мышь ---------- */
const spot = (x, y) => { const w = wrap().getBoundingClientRect(), h = heads[0]?.offsetHeight || 0, l = names[0]?.offsetWidth || 0, e = document.elementFromPoint(Math.max(w.left + l + 2, Math.min(x, w.right - 20)), Math.max(w.top + h + 2, Math.min(y, w.bottom - 20))); const td = e?.closest?.('.mt-t td'); return td && { r: +td.dataset.r, c: +td.dataset.c }; };
const dragOn = () => {
  if (!drag) return; const w = wrap(), b = w.getBoundingClientRect(), { x, y, head, side } = drag, sp = d => Math.max(-24, Math.min(24, d / 2)), dx = x > b.right - 12 ? x - b.right + 12 : x < b.left + (names[0]?.offsetWidth || 0) ? x - b.left - names[0].offsetWidth : 0, dy = y > b.bottom - 12 ? y - b.bottom + 12 : y < b.top + heads[0].offsetHeight ? y - b.top - heads[0].offsetHeight : 0;
  if (drag.moved) { if (dx && !side) w.scrollLeft += sp(dx); if (dy && !head) w.scrollTop += sp(dy); const p = spot(x, y); if (p) { if (drag.from) { const n = G.stretch(drag.from, p); A = { r: n.r0, c: n.c0 }; B = { r: n.r1, c: n.c1 }; } else B = head ? { r: R.length - 1, c: p.c } : side ? { r: p.r, c: cols.length - 1 } : p; const s = sel(); if (!painted || ['r0', 'c0', 'r1', 'c1'].some(k => s[k] !== painted[k])) mark(false); } }
  drag.raf = requestAnimationFrame(dragOn);
};
document.addEventListener('pointerdown', e => {
  if (m && !e.target.closest('.mt-m')) closeMenu();
  const w = $('.mt-w'), t = e.target; if (!w?.contains(t) || small.matches || e.button || t === input || t.closest('button')) return; const td = t.closest('td'), h = t.closest('[data-h]'), n = t.closest('th[data-r]'); if (!td && !h && !n) return;
  if (e.pointerType === 'touch') return; e.preventDefault(); if (ed) commit();
  const p = td ? { r: +td.dataset.r, c: +td.dataset.c } : null, from = t === knob ? sel() : null;
  if (from) drag = { from }; else if (td) { const again = !e.shiftKey && one() && p.r === P.r && p.c === P.c && clicked === keyAt(p.r, p.c) && document.activeElement === td; to(p, e.shiftKey); clicked = e.shiftKey ? '' : keyAt(p.r, p.c); drag = { again }; } else if (h) { const c = +h.dataset.h; if (!e.shiftKey) A = P = { r: 0, c }; else A = { r: 0, c: A.c }; B = { r: R.length - 1, c }; mark(true, true); drag = { head: true }; } else { const r = +n.dataset.r; if (!e.shiftKey) A = P = { r, c: 0 }; else A = { r: A.r, c: 0 }; B = { r, c: cols.length - 1 }; mark(true, true); drag = { side: true }; }
  Object.assign(drag, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }); drag.raf = requestAnimationFrame(dragOn);
});
document.addEventListener('pointermove', e => { if (!drag) return; drag.x = e.clientX; drag.y = e.clientY; if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 4) drag.moved = true; });
document.addEventListener('pointerup', () => { if (!drag) return; const d = drag; drag = null; cancelAnimationFrame(d.raf); if (d.from) { if (d.moved) { const x = sel(); fillTo(d.from, x); } mark(true, true); } else if (d.again && !d.moved) edit(false); });
document.addEventListener('dblclick', e => { const td = e.target.closest?.('.mt-t td'); if (td && !ed) edit(false); });
document.addEventListener('click', e => { if (small.matches) return; const td = e.pointerType === 'touch' && e.target.closest?.('.mt-t td'); if (!td || e.target === input) return; const p = { r: +td.dataset.r, c: +td.dataset.c }; if (ed) commit(); if (one() && p.r === P.r && p.c === P.c && document.activeElement === td) edit(false); else to(p); });
document.addEventListener('contextmenu', e => { const td = e.target.closest?.('.mt-t td'), h = e.target.closest?.('.mt-t [data-h]'); if (small.matches || e.target === input || !td && !h) return; e.preventDefault(); if (h) return menu(colMenu(cols[h.dataset.h]), e.clientX, e.clientY); if (ed) commit(); const p = { r: +td.dataset.r, c: +td.dataset.c }; if (!G.has(sel(), p.r, p.c)) to(p); menu(cellMenu(), e.clientX, e.clientY); });

/* ---------- меню ---------- */
let m = null, back = null;
const closeMenu = f => { if (!m) return; const x = m; m = null; x.remove(); if (f) (back?.isConnected ? back : tds[P.r]?.[P.c])?.focus({ preventScroll: true }); };
const menu = (items, x, y) => {
  closeMenu(); back = document.activeElement; m = Object.assign(document.createElement('div'), { className: 'mt-m' }); m._at = Date.now(); m.setAttribute('role', 'menu');
  m.innerHTML = items.filter(Boolean).map((i, n) => i === '-' ? '<hr>' : `<button type="button" role="menuitem" tabindex="-1" data-n="${n}"${i[2] ? ' disabled' : ''}>${i[0]}${i[3] ? `<kbd>${i[3]}</kbd>` : ''}</button>`).join(''); box().append(m);
  m.style.left = `${Math.max(4, Math.min(x, innerWidth - m.offsetWidth - 8))}px`; m.style.top = `${Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 8))}px`; const l = $$('button:not(:disabled)', m), real = items.filter(Boolean); l[0]?.focus();
  m.onclick = e => { const b = e.target.closest('[data-n]'); if (!b) return; closeMenu(true); real[b.dataset.n][1](); };
  m.onpointerover = e => e.target.closest('button:not(:disabled)')?.focus({ preventScroll: true });
  m.onkeydown = e => { const i = l.indexOf(document.activeElement), n = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: l.length - 1 }[e.key]; if (n !== undefined) { e.preventDefault(); l[(n + l.length) % l.length].focus(); } if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(true); } };
};
addEventListener('scroll', e => { if (e.target === list) return; if (ed && !list.hidden) dock(); if (m && !m.contains(e.target) && Date.now() - m._at > 150) closeMenu(); }, true);
const clip = async (t, ok) => { try { await navigator.clipboard.writeText(t); tell(ok); } catch { toast('Браузер не дал скопировать. Нажмите Ctrl+C.'); } };
const cellMenu = () => {
  const [c, r] = cellOf(P.r, P.c), rw = can('cards.edit') || can('cards.propose'), s = stateOf(c, r);
  return [['Копировать', () => clip(copyText(sel()), 'Скопировано'), 0, 'Ctrl+C'], ['Копировать с заголовками', () => clip(copyText(sel(), true), 'Скопировано с заголовками')], rw && ['Вставить', async () => { try { paste(await navigator.clipboard.readText()); } catch { toast('Браузер не дал прочитать буфер. Нажмите Ctrl+V.'); } }, 0, 'Ctrl+V'], rw && ['Очистить', clear, 0, 'Delete'], rw && '-', rw && ['Заполнить вправо', () => fillDir(false), 0, 'Ctrl+R'], rw && ['Заполнить вниз', () => fillDir(true), 0, 'Ctrl+D'], rw && s.d && ['Вернуть, как на сервере', () => { const l = []; G.each(sel(), (a, b) => { const k = keyAt(a, b); if (drafts[k]) l.push([k, drafts[k].c?.v ?? drafts[k].b]); }); write(l); }], '-', !r.ro && ['История значения', () => M.historyOf(c.id, r.key)], ...colMenu(c.id)];
};
const colMenu = id => { const c = byId(id), x = view.pin === id; return [['История модели', () => M.historyOf(id)], (can('cards.edit') || can('cards.propose')) && ['Создать копию модели', () => copyModel(id)], [x ? 'Убрать образец' : 'Сравнить остальные с этой', () => { view.pin = x ? '' : id; keepView(); render(); go(id); }], ['Скрыть столбец', () => { view.hide.push(id); keepView(); render(true); }, cols.length < 2], ['Открыть карточку', () => { location.hash = `#cards/${id}`; }], c.status === 'active' && !S.demo && ['Страница на сайте', () => window.open(`../catalog/${id}/`, '_blank', 'noopener')]]; };
W.tcol = b => { const r = b.getBoundingClientRect(); menu(colMenu(b.dataset.id), r.left, r.bottom); };

/* ---------- панель инструментов ---------- */
const TOG = (a, on, t, title = '') => `<button class="btn sm" type="button" data-act="${a}" id="mt-${a}" aria-pressed="${on}"${title ? ` title="${title}"` : ''}>${t}</button>`;
const tools = () => {
  const mine = all.filter(c => c.kind === view.kind), sr = [...new Set(mine.map(c => c.series).filter(Boolean))], n = s => mine.filter(c => c.status === s).length, site = mine.filter(c => diffOf(c.id)).length, o = (v, t, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`;
  put($('.mt-tl'), `<div class="seg" role="group" aria-label="Что показать">${Object.entries(KIND).map(([k, t]) => `<button type="button" data-act="tkind" data-k="${k}" id="mt-k-${k}" aria-pressed="${k === view.kind}">${t}</button>`).join('')}</div>
<select data-tf="status" id="mt-st" aria-label="Статус">${o('', `Все статусы (${mine.length})`, view.status)}${Object.entries({ active: 'Актуальные', support: 'На поддержке', archive: 'В архиве' }).filter(([k]) => n(k) || k === view.status).map(([k, t]) => o(k, `${t} (${n(k)})`, view.status)).join('')}${site || view.status === 'site' ? o('site', `Не опубликованы (${site})`, view.status) : ''}</select>${sr.length > 1 ? `<select data-tf="series" id="mt-sr" aria-label="Серия">${o('', 'Все серии', view.series)}${sr.map(s => o(esc(s), `${esc(s)} series`, view.series)).join('')}</select>` : ''}
<button class="btn sm mt-d" type="button" data-act="tpane" data-k="cols" id="mt-cols" aria-expanded="${pane === 'cols'}">Модели: ${cols.length} из ${mine.length}</button>${TOG('tdiff', diff, 'Различия', 'Только строки, где модели отличаются').replace('btn sm', 'btn sm mt-d')}${TOG('tempty', empty, 'Пустые', 'Только параметры, где у кого-то прочерк')}`);
  // селекты меняются программно, а put бережёт несохранённый ввод
  $$('[data-tf]').forEach(s => { s.value = view[s.dataset.tf]; }); const f = $('.mt-q'); if (f.value !== q) f.value = q;
};
const refilter = () => { keepView(); render(true); };
W.tkind = b => { commit(); view.kind = b.dataset.k; diff = empty = false; view.status = all.some(c => c.kind === view.kind && c.status === view.status) || !view.status ? view.status : ''; pane = ''; openPane(''); refilter(); };
W.tdiff = () => { diff = !diff; refilter(); }; W.tempty = () => { empty = !empty; refilter(); }; W.treset = () => { q = ''; diff = empty = false; view.status = view.series = ''; view.hide = []; refilter(); };
W.tfold = b => { const g = b.dataset.g; view.fold = view.fold.includes(g) ? view.fold.filter(x => x !== g) : [...view.fold, g]; if (q || diff || empty) { view.fold = view.fold.filter(x => x !== g); return tell('Пока включён фильтр, группы раскрыты'); } keepView(); render(); $$('[data-act=tfold]').find(x => x.dataset.g === g)?.focus({ preventScroll: true }); };
W.tfolds = () => { const g = [...new Set(rowsOf(view.kind).map(r => r.group))]; view.fold = view.fold.length ? [] : g; keepView(); render(); };
W.tall = () => { if (!R.length) return; A = P = { r: 0, c: 0 }; B = { r: R.length - 1, c: cols.length - 1 }; mark(true, true); };
W.tundo = undo; W.tredo = redo;
const fit = () => { const e = box(); if (e && !e.hidden) e.style.setProperty('--top', `${Math.round(e.getBoundingClientRect().top + scrollY)}px`); }; addEventListener('resize', fit);
W.tfull = b => {
  const on = !box().classList.contains('mt-full'); box().classList.toggle('mt-full', on); b.setAttribute('aria-pressed', on); document.documentElement.classList.toggle('mt-lock', on);
  // всё, что закрыто таблицей, уходит и с клавиатуры
  for (let e = box(); e !== document.body; e = e.parentElement) for (const x of e.parentElement.children) if (x !== e && !x.matches('.mg-toast,dialog,script')) x.inert = on; fit(); };
W.thelp = () => M.side('Как работать в таблице', `<dl class="mt-kb">${[['Enter, F2, второй щелчок', 'изменить ячейку'], ['Любая буква', 'написать поверх'], ['Enter, Shift+Enter', 'сохранить и вниз или вверх'], ['Tab, Shift+Tab', 'вправо или влево'], ['Esc', 'выйти без изменений'], ['Shift+стрелки, мышь', 'выделить несколько ячеек'], ['Ctrl+стрелки', 'к краю заполненного'], ['Ctrl+Пробел, Shift+Пробел', 'вся модель или вся строка'], ['Ctrl+C, Ctrl+X, Ctrl+V', 'обмен с Excel и Google Таблицами'], ['Ctrl+D, Ctrl+R', 'заполнить вниз или вправо'], ['Ctrl+Enter', 'написать во все выделенные'], ['Delete', 'очистить'], ['Ctrl+Z, Ctrl+Y', 'отменить, повторить'], ['Alt+↓', 'подсказки из других моделей'], ['Ctrl+H', 'найти и заменить'], ['Ctrl+F', 'поиск по таблице'], ['Ctrl+S', 'сохранить всё'], ['Shift+F10', 'меню ячейки и модели'], ['F6', 'выйти из таблицы к фильтрам']].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl><p class="note">На Mac вместо Ctrl клавиша ⌘. Черновик хранится в этом браузере, пока вы его не сохраните.</p>`);

/* ---------- выбор моделей, найти и заменить ---------- */
let rp = { find: '', to: '', whole: false, exact: false }, found = [], fi = -1;
const openPane = k => {
  const el = $('.mt-p'); pane = el.dataset.k = k; el.hidden = !k; hits = new Set(); $('#mt-cols')?.setAttribute('aria-expanded', k === 'cols'); $('#mt-find')?.setAttribute('aria-expanded', k === 'find');
  if (k === 'cols') { const mine = all.filter(c => c.kind === view.kind), g = [...new Set(mine.map(c => c.series || ''))]; el.innerHTML = `${g.map(s => `<fieldset class="mg-chips"><legend>${s ? `${esc(s)} series` : 'Модули'}</legend>${mine.filter(c => (c.series || '') === s).map(c => `<label><input type="checkbox" value="${c.id}"${cols.includes(c.id) ? ' checked' : ''}><span>${esc(c.name)}</span></label>`).join('')}</fieldset>`).join('')}<div class="mg-row"><button class="btn sm" type="button" data-act="tcols" data-k="all">Показать все</button><button class="btn sm" type="button" data-act="tcols" data-k="active">Только актуальные</button><button class="btn txt sm" type="button" data-act="tpane" data-k="">Закрыть</button></div>`; }
  if (k === 'find') { el.innerHTML = `<div class="mg-row mg-in"><div class="fld"><label for="mt-f1">Найти</label><input id="mt-f1" autocomplete="off" value="${esc(rp.find)}"></div><div class="fld"><label for="mt-f2">Заменить на</label><input id="mt-f2" autocomplete="off" value="${esc(rp.to)}"></div><label class="mt-ck"><input type="checkbox" id="mt-f3"${rp.whole ? ' checked' : ''}> Ячейка целиком</label><label class="mt-ck"><input type="checkbox" id="mt-f4"${rp.exact ? ' checked' : ''}> С учётом регистра</label></div><div class="mg-row"><button class="btn sm" type="button" data-act="tnext">Следующая</button><button class="btn sm" type="button" data-act="trep">Заменить</button><button class="btn sm" type="button" data-act="trepall">Заменить все</button><button class="btn txt sm" type="button" data-act="tpane" data-k="">Закрыть</button><p class="f-msg" role="status"></p></div>`; $('#mt-f1').focus(); }
  search();
};
const search = () => {
  const old = hits; hits = new Set(); found = [];
  if (!small.matches && R.length) for (let r = 0; r < R.length; r++) for (let c = 0; c < cols.length; c++) { const [a, y] = cellOf(r, c), v = show(a, y.key); if (pane === 'find' && rp.find ? !y.ro && G.swap(v, rp.find, '', rp) !== null : q && G.words(q).length && G.match(q, v)) { hits.add(G.key(a.id, y.key)); found.push([r, c]); } }
  for (const k of new Set([...old, ...hits])) { if (old.has(k) === hits.has(k)) continue; const [id, row] = G.unkey(k); tds[rowAt[row]]?.[colAt[id]]?.classList.toggle('hit', hits.has(k)); }
  if (pane === 'find') { const e = $('.mt-p .f-msg'); if (e) e.textContent = !rp.find ? '' : found.length ? `Найдено в ${inCells(found.length)}` : 'Не нашли среди показанных ячеек'; }
};
W.tpane = b => { const k = pane === b.dataset.k ? '' : b.dataset.k, was = pane; openPane(k); if (!k) (was === 'cols' ? $('#mt-cols') : $('#mt-find')).focus(); };
W.tcols = b => { const mine = all.filter(c => c.kind === view.kind); view.hide = view.hide.filter(id => !mine.some(c => c.id === id)); view.series = ''; view.status = b.dataset.k === 'active' ? 'active' : ''; refilter(); openPane('cols'); };
const pickNext = () => { search(); if (!found.length) return null; fi = found.findIndex(([r, c]) => r > P.r || r === P.r && c > P.c); if (fi < 0) fi = 0; const [r, c] = found[fi]; A = B = P = { r, c }; mark(false); tds[r][c].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); return [r, c]; };
W.tnext = pickNext; const swapAt = l => lay(l.map(([r, c]) => { const [a, y] = cellOf(r, c); return [r, c, G.swap(show(a, y.key), rp.find, rp.to, rp)]; }), 'Заменено');
W.trep = () => { search(); const h = found.find(([r, c]) => r === P.r && c === P.c); if (h) { swapAt([h]); search(); } pickNext(); };
W.trepall = () => { search(); if (!found.length) return; const n = swapAt(found); search(); $('.mt-p .f-msg').textContent = `Заменено в ${inCells(n)}. Отменить: Ctrl+Z`; };
M.root.addEventListener('input', e => {
  const t = e.target; if (!t.closest('.mt')) return;
  if (t.matches('.mt-q')) { q = t.value; clearTimeout(t._t); t._t = setTimeout(() => render(true), 120); }
  if (t.matches('[data-tf]')) { view[t.dataset.tf] = t.value; refilter(); }
  if (t.matches('.mt-p [type=checkbox][value^=dt],.mt-p [type=checkbox][value^=du]')) { const on = $$('.mt-p input', box()).filter(x => x.checked).map(x => x.value), mine = all.filter(c => c.kind === view.kind); if (!on.length) { t.checked = true; return; } view.status = view.series = ''; view.hide = [...view.hide.filter(id => !mine.some(c => c.id === id)), ...mine.map(c => c.id).filter(id => !on.includes(id))]; refilter(); }
  if (/^mt-f\d$/.test(t.id)) { rp = { find: $('#mt-f1').value, to: $('#mt-f2').value, whole: $('#mt-f3').checked, exact: $('#mt-f4').checked }; search(); }
});
document.addEventListener('keydown', e => { if (e.target.id === 'mt-f1' && e.key === 'Enter') { e.preventDefault(); pickNext(); } if (e.key === 'Escape' && e.target.closest?.('.mt-p')) { openPane(''); tds[P.r]?.[P.c]?.focus(); } if (e.target.matches?.('.mt-q') && e.key === 'Enter' && tds.length) { e.preventDefault(); mark(); } });

/* ---------- телефон: одна модель на экране ---------- */
const phoneIn = (c, r) => { const s = stateOf(c, r); return `${s.d ? `<p class="mg-was"><span>Было: ${esc(human(r.key, s.d.b)) || 'пусто'}</span> <button type="button" data-act="tback" data-k="${s.k}">Вернуть</button></p>` : ''}${s.d?.c ? `<p class="fe">${esc(s.d.c.by?.name || 'Другой сотрудник')} поменял на «${esc(human(r.key, s.d.c.v)) || 'пусто'}»</p>` : ''}${s.e ? `<p class="fe">${esc(s.e)}</p>` : ''}${s.p ? `<p class="note">${s.p.mine ? 'Вы предложили' : `Предлагает ${esc(s.p.by?.name || '')}`}: ${esc(human(r.key, s.p.v)) || 'пусто'}</p>` : ''}`; };
const phoneField = (c, r) => {
  const id = `mp-${r.key}`, no = locked(c, r), s = stateOf(c, r); if (r.key === 'replacement' && val(c, 'status') === 'active') return '';
  if (no) return `<div class="mt-f ro" data-k="${r.key}"><span class="mt-fn">${esc(r.name)}</span><p>${esc(s.v) || '—'}</p></div>`;
  return `<div class="mt-f${s.d ? ' d' : ''}${s.e || s.d?.c ? ' bad' : ''}" data-k="${r.key}"><div class="mt-fh"><label for="${id}">${esc(r.name)}</label><button class="ib" type="button" data-act="thist" data-k="${r.key}" aria-label="История: ${esc(r.name)}">${ico(I.clock)}</button></div>${r.strict ? `<select id="${id}" data-tv="${r.key}">${r.key === 'status' ? '' : '<option value="">Выберите модель</option>'}${(r.key === 'status' ? Object.entries(LIFE) : options(c, r).map(x => [idOf(x, c.kind), x])).map(([k, t]) => `<option value="${k}"${k === val(c, r.key) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : `<textarea id="${id}" rows="1" maxlength="300" data-tv="${r.key}" placeholder="—">${esc(s.v)}</textarea><div class="mt-ch"></div>`}<div class="mt-n">${phoneIn(c, r)}</div></div>`;
};
const phoneTop = c => { const i = cols.indexOf(c.id), p = full(c); return `<div class="mt-nav"><button class="btn sm" type="button" data-act="tstep" data-k="-1" aria-label="Предыдущая модель"${i ? '' : ' disabled'}>${ico(I.prev)}</button><select data-one aria-label="Модель">${cols.map(id => `<option value="${id}"${id === c.id ? ' selected' : ''}>${esc(val(byId(id), 'name'))}</option>`).join('')}</select><button class="btn sm" type="button" data-act="tstep" data-k="1" aria-label="Следующая модель"${i < cols.length - 1 ? '' : ' disabled'}>${ico(I.next)}</button></div><p class="mt-sum"><span>${esc(c.sku)}, ${i + 1} из ${cols.length}</span><span>Заполнено ${p}\u00a0%</span></p><span class="vz-l" style="--w:${p}%"></span>`; };
const phoneHtml = () => {
  const c = byId(view.one); if (!c) return '<p class="mg-none">Ни одной модели по этим условиям. <button class="btn txt sm" type="button" data-act="treset">Сбросить фильтры</button></p>'; let g = null;
  return `<div class="mt-pt">${phoneTop(c)}</div>${rows.map(r => (r.group === g ? '' : `<h3>${esc(g = r.group)}</h3>`) + phoneField(c, r)).join('') || '<p class="mg-none">Ничего не нашли.</p>'}<div class="mg-row mt-pa"><button class="btn sm" type="button" data-act="thist">История модели</button>${can('cards.edit') || can('cards.propose') ? '<button class="btn sm" type="button" data-act="tcopy">Создать копию</button>' : ''}</div>`;
};
const phoneHead = () => { const c = byId(view.one), e = $('.mt-sum'); if (c && e) { const p = full(c); e.lastElementChild.textContent = `Заполнено ${p}\u00a0%`; $('.mt-pt .vz-l').style.setProperty('--w', `${p}%`); } };
const phonePaint = key => {
  const c = byId(view.one), r = rowBy(c.kind, key), f = $(`.mt-f[data-k="${key}"]`), i = f && $('[data-tv]', f); if (!f || !i) return; const s = stateOf(c, r), v = i.tagName === 'SELECT' ? val(c, key) : s.v;
  f.classList.toggle('d', !!s.d); f.classList.toggle('bad', !!(s.e || s.d?.c)); if (i !== document.activeElement || i.tagName === 'SELECT') { i.value = v; if (i.tagName === 'TEXTAREA') grow(i); } $('.mt-n', f).innerHTML = phoneIn(c, r);
};
let was = null; const cellP = e => { const i = e.target.closest?.('[data-tv]'); return i && small.matches ? i : null; };
const chips = i => { const c = byId(view.one), r = rowBy(c.kind, i.dataset.tv), v = i.value.trim(), l = options(c, r).filter(x => x !== v).slice(0, 6), e = $('.mt-ch', i.closest('.mt-f')); if (e) e.innerHTML = l.map(x => `<button type="button" data-act="tchip">${esc(x)}</button>`).join(''); };
document.addEventListener('focusin', e => { const i = cellP(e); if (!i) return; was = [G.key(view.one, i.dataset.tv), val(byId(view.one), i.dataset.tv)]; $$('.mt-ch').forEach(x => { if (!x.contains(e.target)) x.innerHTML = ''; }); chips(i); });
// Каждая буква сразу в черновике, а шаг отмены один на всё поле
document.addEventListener('input', e => { const i = cellP(e); if (!i) return; const c = byId(view.one), key = i.dataset.tv; if (i.tagName === 'TEXTAREA') grow(i); if (i.tagName === 'SELECT') { write([[G.key(c.id, key), i.value]]); if (key === 'status') render(); return; } write([[G.key(c.id, key), read(c, key, i.value)]], true); });
document.addEventListener('focusout', e => { const i = cellP(e); if (!i || !was || i.tagName === 'SELECT') return; const [k, v] = was, [id, row] = G.unkey(k), now = val(byId(id), row); if (now !== v) steps.push([[k, v, now]]); was = null; bar(); if (stale) setTimeout(() => { if (!document.activeElement?.closest('.mt-f')) render(); }); });
document.addEventListener('change', e => { if (e.target.matches?.('[data-one]')) { view.one = e.target.value; keepView(); render(true); } });
document.addEventListener('pointerdown', e => { if (e.target.closest?.('.mt-ch button')) e.preventDefault(); });   // фокус остаётся в поле
W.tchip = b => { const f = b.closest('.mt-f'), i = $('textarea', f); i.value = b.textContent; i.dispatchEvent(new Event('input', { bubbles: true })); chips(i); };
W.tstep = b => { const d = +b.dataset.k; view.one = cols[Math.max(0, Math.min(cols.length - 1, cols.indexOf(view.one) + d))]; keepView(); render(true); ($(`[data-act=tstep][data-k="${d}"]:not(:disabled)`) || $('[data-one]')).focus({ preventScroll: true }); };
W.thist = b => M.historyOf(view.one, b.dataset.k); W.tcopy = () => copyModel(view.one);

/* ---------- полоса внизу: счётчик, сохранение, публикация ---------- */
const bar = () => {
  const el = $('.mt-b'); if (!el || !C) return; const t = G.total(Object.fromEntries(Object.entries(drafts).filter(([k]) => byId(G.unkey(k)[0])))), x = conflicts().length, e = Object.keys(bad).length, p = M.D.publish, edit = can('cards.edit'), dirtySite = p?.enabled && p.dirty && can('publish');
  el.classList.toggle('on', t.n > 0); $('.mt').classList.toggle('mt-has', t.n > 0);
  put($('.mt-bi'), t.n ? `<p class="mt-ct"><b>Изменено: ${cells(t.n)} в ${models(t.m)}</b>${unsaved ? '<em>Браузер не хранит черновик, сохраните правки</em>' : ''}</p>${x ? `<button class="btn sm mt-er" type="button" data-act="tconf" id="mt-cf">Расхождения: ${x}</button>` : ''}${e ? `<button class="btn sm mt-er" type="button" data-act="terr" id="mt-er">Ошибки: ${e}</button>` : ''}<button class="btn pri sm" type="button" data-act="tsave" id="mt-sv"${saving ? ' aria-disabled="true"' : ''}>${saving ? 'Сохраняем…' : edit ? 'Сохранить' : 'Отправить на согласование'}</button><button class="btn sm" type="button" data-act="tlook" id="mt-lk">Посмотреть</button><button class="btn txt sm" type="button" data-act="tdrop" id="mt-dr">Отменить всё</button><p class="f-msg err" role="status">${esc(fail)}</p>`
    : `<p class="mut mt-ct">${!edit && !can('cards.propose') ? 'Только просмотр.' : edit ? 'Правки сохраняются кнопкой, до этого лежат в черновике.' : 'Ваши правки уйдут редактору на согласование.'}</p>${p?.running ? '<p>Публикуем сайт…</p>' : dirtySite ? `<span class="mg-row" data-box><button class="btn sm" type="button" data-act="publish" id="mt-pb">Опубликовать на сайте${p.diff?.length ? ` (${p.diff.length})` : ''}</button>${msg}</span>` : ''}`);
  const [u, r] = steps.can; $('#mt-u').disabled = !u; $('#mt-r').disabled = !r;
};
W.tdrop = () => { commit(); const n = write(Object.keys(drafts).filter(k => cur(k) !== undefined).map(k => [k, drafts[k].c?.v ?? drafts[k].b])); errs = {}; repaint([]); toast(`Правки отменены: ${cells(n)}. Вернуть: Ctrl+Z`); };
let ei = -1; W.terr = () => { const l = Object.keys(bad).filter(k => cur(k) !== undefined); if (!l.length) return; ei = (ei + 1) % l.length; go(...G.unkey(l[ei])); };
W.tback = b => { write([[b.dataset.k, drafts[b.dataset.k]?.b ?? '']]); };

/* ---------- просмотр правок, расхождения ---------- */
const groups = keys => { const o = new Map(); for (const k of keys) { const [id] = G.unkey(k); if (byId(id)) o.set(id, [...(o.get(id) || []), k]); } return [...o].sort((a, b) => all.indexOf(byId(a[0])) - all.indexOf(byId(b[0]))); };
const place0 = k => { const [id, row] = G.unkey(k); return [byId(id), rowBy(kindOf(id), row)]; };
const look = () => {
  const html = () => `${groups(Object.keys(drafts)).map(([id, l]) => `<section><h3>${esc(val(byId(id), 'name'))} <small>${cells(l.length)}</small></h3><ul class="mt-cl">${l.map(k => { const [, r] = place0(k), d = drafts[k]; return `<li${bad[k] || d.c ? ' class="bad"' : ''}><button type="button" data-goto="${k}">${esc(r?.name)}</button>${M.diff(human(r.key, d.b), human(r.key, d.v))}<button class="mt-z" type="button" data-undo="${k}" aria-label="Вернуть прежнее: ${esc(r?.name)}, ${esc(byId(id).name)}">Вернуть</button>${bad[k] ? `<p class="fe">${esc(bad[k])}</p>` : ''}</li>`; }).join('')}</ul></section>`).join('') || '<p class="mg-none">Правок нет.</p>'}`;
  const edit = can('cards.edit'), d = M.side(edit ? 'Что изменится' : 'Отправить на согласование', `<div class="mt-lk"></div><form class="mt-sf" novalidate><div class="fld"><label for="mt-nt">${edit ? 'Пометка для истории' : 'Пояснение редактору'} <small>необязательно</small></label><textarea id="mt-nt" rows="2" maxlength="500">${esc(note)}</textarea></div><div class="mg-row"><button class="btn pri sm" type="submit">${edit ? 'Сохранить' : 'Отправить'}</button>${msg}</div></form>`), draw = () => { $('.mt-lk', d).innerHTML = html(); $('.mt-sf', d).hidden = !Object.keys(drafts).length; };
  draw(); $('textarea', d).oninput = e => { note = e.target.value; }; d.addEventListener('click', e => { const g = e.target.closest('[data-goto]'), u = e.target.closest('[data-undo]'); if (g) { d.close(); go(...G.unkey(g.dataset.goto)); } if (u) { const k = u.dataset.undo; write([[k, drafts[k].c?.v ?? drafts[k].b]]); draw(); $('h2', d).focus(); } });
  $('form', d).onsubmit = async e => { e.preventDefault(); e.stopPropagation(); if (saving) return; say(d, 'Сохраняем…', 'wait'); if (await send()) d.close(); else if (d.isConnected) { if (conflicts().length) { d.close(); clash(); } else { draw(); say(d, fail, 'err'); } } };
};
const clash = () => {
  const d = M.side('Расхождения', '', 'Пока вы правили, эти же ячейки изменил кто-то ещё. Выберите, что оставить.'), draw = () => { const l = conflicts(); if (!l.length) { d.close(); toast('Расхождений больше нет, можно сохранять'); return; } $('.mt-sb', d).innerHTML = `${l.length > 1 ? '<div class="mg-row"><button class="btn sm" type="button" data-all="1">Везде моё</button><button class="btn sm" type="button" data-all="">Везде их</button></div>' : ''}${l.map(k => { const [c, r] = place0(k), x = drafts[k], h = v => esc(human(r.key, v)) || '<i>пусто</i>'; return `<section class="mt-cf"><h3>${esc(val(c, 'name'))}, ${esc(r.name)}</h3><p class="note">Было: ${h(x.b)}</p><div><button type="button" data-c="${k}" data-m="1"><small>Моё</small>${h(x.v)}</button><button type="button" data-c="${k}" data-m=""><small>${esc(x.c.by?.name || x.c.by || 'Сейчас на сервере')}${x.c.at ? `, ${when(x.c.at)}` : ''}</small>${h(x.c.v)}</button></div></section>`; }).join('')}`; };
  draw(); d.addEventListener('click', e => { const b = e.target.closest('[data-c],[data-all]'); if (!b) return; const l = 'c' in b.dataset ? [b.dataset.c] : conflicts(), mine = !!(b.dataset.m ?? b.dataset.all); for (const k of l) G.settle(drafts, k, mine); persist(l); repaint(l); draw(); if (d.isConnected) $('h2', d).focus(); });
};
W.tlook = () => { commit(); look(); }; W.tconf = clash;

/* ---------- сохранение ---------- */
const save = () => { commit(); if (!Object.keys(drafts).length || saving) return; if (conflicts().length) return clash(); if (!can('cards.edit')) return look(); return send(); };
const send = async () => {
  if (conflicts().length) { fail = 'Сначала разберите расхождения'; bar(); return false; }
  errs = {}; repaint(Object.keys(bad)); if (Object.keys(bad).length) { fail = 'Исправьте отмеченные ячейки'; ei = -1; bar(); if (!$('.mt-side')) W.terr(); return false; }
  const sent = structuredClone(drafts), body = { changes: G.patch(drafts, byId), ...(note.trim() ? { note: note.trim() } : {}) }; if (!body.changes.length) return true; saving = true; fail = ''; bar(); let r;
  try { r = await S.api('PATCH', '/admin/cards', body); } catch (e) {
    saving = false; if (e.status === 401) { lost(e); return false; } const d = e.data || {}; fail = e.message;
    if (d.errors?.length) { for (const x of d.errors) errs[G.key(x.id, T.rowOf(x))] = x.text; fail = `Не сохранили, ошибок: ${d.errors.length}. Ваши правки на месте.`; ei = -1; repaint(Object.keys(errs)); if (!$('.mt-side')) W.terr(); }
    else if (e.status === 409) { await load(); const k = d.conflicts || []; for (const x of k) { const o = drafts[G.key(x.id, T.rowOf(x))]; if (o) o.c = { v: T.raw(x.theirs), by: x.by, at: x.at }; } if (k.length || conflicts().length) fail = `Кто-то изменил те же ячейки: ${conflicts().length}`; persist(Object.keys(drafts)); render(); if (!$('.mt-side') && conflicts().length) clash(); }
    bar(); return false;
  }
  saving = false; note = ''; const keys = Object.keys(sent), n = G.total(sent);
  for (const c of r.cards || []) { const i = all.findIndex(x => x.id === c.id); if (i >= 0) { all[i] = { ...all[i], ...c, kind: all[i].kind }; ids.set(c.id, all[i]); } }
  // Пока шёл запрос, ячейку могли поправить ещё раз: новое остаётся черновиком
  for (const k of keys) { const d = drafts[k]; if (!d) continue; if (d.v === sent[k].v) delete drafts[k]; else if (!r.proposal) d.b = cur(k) ?? sent[k].v; }
  persist(keys); repaint(keys); toast(r.proposal ? `Отправлено на согласование: ${cells(n.n)} в ${models(n.m)}` : `Сохранено: ${cells(n.n)} в ${models(n.m)}`); raw0 = ''; M.load().catch(lost); return true;
};
W.tsave = b => { if (b.getAttribute('aria-disabled') !== 'true') save(); };

/* ---------- копия модели ---------- */
const copyModel = id => {
  const c = byId(id), v = C[c.kind].rows.map((_, i) => val(c, String(i))), d = M.side('Создать копию модели', `<form class="mt-sf" novalidate><p>Перенесём все значения ${esc(val(c, 'name'))}, вам останется поправить отличия.</p>
<div class="fld"><label for="mc-n">Название</label><input id="mc-n" name="name" maxlength="60" autocomplete="off" value="${esc(val(c, 'name'))} "></div><div class="fld"><label for="mc-s">SKU</label><input id="mc-s" name="sku" maxlength="40" autocomplete="off"><p class="note">По нему идут цены и заказы. Потом изменить нельзя.</p></div>${c.kind === 'dtm' ? `<div class="fld"><label for="mc-r">Серия</label><input id="mc-r" name="series" maxlength="3" autocomplete="off" value="${esc(val(c, 'series'))}"></div>` : ''}
<div class="mg-row"><button class="btn pri sm" type="submit">${can('cards.edit') ? 'Создать' : 'Отправить на согласование'}</button>${msg}</div></form>`), f = $('form', d), e = f.elements, auto = () => { e.sku.placeholder = e.name.value.trim().toUpperCase().replace(/ДУТ/g, 'DUT').replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  auto(); e.name.oninput = auto; e.name.focus(); e.name.setSelectionRange(99, 99);
  f.onsubmit = async ev => {
    ev.preventDefault(); ev.stopPropagation(); if (f.busy) return; const name = e.name.value.trim(); if (!name || G.fold(name) === G.fold(val(c, 'name'))) { e.name.focus(); return say(f, 'Дайте копии своё название', 'err'); }
    f.busy = true; say(f, 'Создаём…', 'wait');
    try { const r = await S.api('POST', '/admin/cards', { kind: c.kind, name, sku: e.sku.value.trim() || e.sku.placeholder, status: 'active', ...(c.kind === 'dtm' ? { series: e.series.value.trim().toUpperCase() } : {}), values: v.map((x, i) => c.kind === 'dtm' && !i ? LIFE.active : x || '—') }); d.close(); raw0 = ''; await M.load(); await load(); render(true); if (r.card) { go(r.card.id, 'name'); toast(`${name}: карточка создана. Цену укажите в разделе «Цены».`); } else toast('Новая карточка отправлена на согласование'); }
    catch (x) { if (x.status === 401) return lost(x); const [k, t] = Object.entries(x.fields || {})[0] || []; e[k]?.focus(); say(f, t || x.message, 'err'); } finally { f.busy = false; }
  };
};

/* ---------- раздел ---------- */
const at = () => location.hash.split('/')[0] === '#table';
const enter = async jumpTo => {
  if (!at() || !M.D || !box()) return; if (!C && !err) wrap().innerHTML = '<p class="mg-none">Загружаем…</p>'; fit(); await load(); if (!C || !box()) { if (box() && err) wrap().innerHTML = `<p class="mg-none">${esc(err)}</p>`; return; }
  recover(); if (!wrap()._on || stale && !ed && !drag && !(small.matches && document.activeElement?.closest('.mt-f'))) { wrap()._on = true; render(); } else bar();
  const [, id, row] = location.hash.split('/'); if (jumpTo && id) go(decodeURIComponent(id), row); fit();
};
// Вкладку закрыли посреди набора: дописанное возвращаем в черновик
const recover = () => { const k = store() + ':typing'; let t; try { t = JSON.parse(S.keep(k)); } catch {} if (!t || ed) return; S.keep(k, null); const [id, row] = G.unkey(t[0]), c = byId(id); if (c && !locked(c, rowBy(c.kind, row))) write([[t[0], read(c, row, t[1])]]); };
addEventListener('hashchange', () => { if (!at()) { commit(); if (box()?.classList.contains('mt-full')) W.tfull($('#mt-fu')); closeMenu(); } enter(true); }); addEventListener('pagehide', commit); small.addEventListener('change', () => { finish(true); if (C && at()) { render(true); fit(); } });
const T = X.table = {
  shell: () => `<section class="mt" data-sec="table" aria-label="Характеристики" hidden><div class="mt-top"><input class="mt-q" type="search" aria-label="Поиск по параметрам и значениям" placeholder="Параметр, значение, модель"><div class="mt-tl"></div></div><div class="mg-pane mt-p" hidden></div>
<div class="mt-l"><div class="mt-i"></div><p class="mt-say" role="status"></p><div class="mt-ic">${[['tundo', 'mt-u', 'undo', 'Отменить, Ctrl+Z'], ['tredo', 'mt-r', 'redo', 'Повторить, Ctrl+Y'], ['tpane', 'mt-find', 'find', 'Найти и заменить, Ctrl+H', ' data-k="find" aria-expanded="false"'], ['tfolds', 'mt-fo', 'folds', 'Свернуть или раскрыть группы'], ['tfull', 'mt-fu', 'full', 'Во весь экран', ' aria-pressed="false"'], ['thelp', 'mt-he', 'help', 'Горячие клавиши']].map(([a, id, i, t, x = '']) => `<button class="ib" type="button" data-act="${a}" id="${id}" title="${t}" aria-label="${t}"${x}>${ico(I[i])}</button>`).join('')}</div></div>
<p class="vh" id="mt-hint">Стрелки двигают по ячейкам, Enter начинает правку, Shift+F10 открывает меню, F6 выводит из таблицы.</p><div class="mt-w"></div><div class="mt-b"><div class="mt-bi"></div></div></section>`,
  draw() { if (!list.isConnected) M.root.append(list); if (seen !== M.D) { seen = M.D; enter(!wrap()?._on); } }, dirty: () => Object.keys(drafts).length > 0 && !Object.keys(stored()).length,
  // для истории, согласования и карточек
  data: async () => { if (!C) await load(); }, put: write, go: (id, row) => { const h = `#table/${id}${row === undefined ? '' : '/' + row}`; if (at()) go(id, row); else location.hash = h; },
  editable: (id, row) => { const c = byId(id), r = c && rowBy(c.kind, row); return !!r && !locked(c, r); }, nameOf: id => byId(id)?.name || M.X.cards?.all?.()?.find(c => c.id === id)?.name || id, rowName: (kind, i) => C?.[kind]?.rows[i] ? row0(kind, i).name : `Параметр ${+i + 1}`,
  rowOf: c => c.row !== undefined && c.row !== null ? String(c.row) : c.field, label: (id, c) => { const k = T.rowOf(c); return rowBy(kindOf(id), k)?.name || FIELD[k] || k; },
  raw: v => G.clean(v), text: (id, c, v) => c.field === 'photos' || Array.isArray(v) && v[0]?.id ? v?.length ? `${v.length} фото` : '' : Array.isArray(v) ? v.join(', ') : ['short', 'about'].includes(T.rowOf(c)) ? String(v ?? '') : typeof v === 'object' && v ? JSON.stringify(v) : human(T.rowOf(c), T.raw(v)), now: (id, c) => { const x = byId(id) || M.X.cards.all()?.find(y => y.id === id), k = T.rowOf(c); return x && !/^\d+$/.test(k) && !rowBy(kindOf(id), k) ? T.text(id, c, x[k]) : byId(id) ? human(T.rowOf(c), base(x, T.rowOf(c))) : ''; },
};
})();
