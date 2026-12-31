/* Панель менеджера, раздел «Карточки»: характеристики, жизненный цикл, Excel и публикация сайта. Данные: GET /admin/cards */
(() => {
const M = window.DTManager; if (!M) return;
const { S, $, $$, W, F, cards, plural, when, esc, msg, say, toast, st, put, changed, dirty, fields, act, load, lost } = M;
const LIFE = { active: 'Актуальная', support: 'Поддержка', archive: 'Архив' }, KIND = { dtm: 'Терминал DTM', dta: 'Модуль DTA', special: 'Спецпроект' };
const ICONS = { bus: 'Автобус', sos: 'Кнопка SOS', truck: 'Грузовик', car: 'Автомобиль', crane: 'Кран', signal: 'Связь', chip: 'Плата', wrench: 'Инструмент' };
const ORDER = ['M', 'S', 'X', '', 'dta', 'special'], cat = c => c.kind === 'dtm' ? c.series : c.kind, rank = c => { const i = ORDER.indexOf(cat(c)); return i < 0 ? 3 + ' ' + cat(c) : String(i); };
const catName = c => c.kind === 'dtm' ? `DTM ${c.series} series` : c.kind === 'dta' ? 'Модули DTA' : 'Спецпроекты';
let C = null, l = null, err = '', from = { kind: 'dtm', id: '' }, goSku = '', running = false, poll;
const byId = id => l.find(c => c.id === id), rowNames = k => k === 'dta' ? C.dta.rows.map(name => ({ group: '', name })) : C.dtm.rows;
const slug = s => s.toUpperCase().replace(/ДУТ/g, 'DUT').replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, ''), letter = s => /^DTM\s+([A-Z])/i.exec(s.trim())?.[1].toUpperCase() || '';

/* ---------- публикация ---------- */
const strip = () => {
  const p = M.D.publish, w = p.warnings?.length ? `<details data-fold="tr"><summary>${plural(p.warnings.length, 'замечание', 'замечания', 'замечаний')} к публикации</summary><p>Строки без перевода на английской, испанской и казахской версиях показаны по-русски. Перевод добавляет администратор сайта.</p><ul>${p.warnings.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '', b = t => `<button class="btn pri sm" type="button" data-act="publish">${t}</button>`;
  return (S.demo ? '<p><b>Это демо.</b> Правки карточек остаются в этом браузере, Excel здесь не работает. На рабочем сайте тут будет кнопка «Опубликовать на сайте».</p>'
    : !p.enabled ? '<p><b>Публикация ещё не настроена.</b> Правки сохраняются, но на сайт пока не попадут. Подключить её может администратор сайта.</p>'
    : p.running ? '<p><b>Публикуем сайт.</b> Можно продолжать работу.</p>'
    : p.error ? `<p class="mg-hl"><b>Опубликовать не получилось, сайт остался прежним.</b> Перешлите администратору: ${esc(p.error)}</p>${b('Попробовать ещё раз')}`
    : p.dirty ? `<p><b>Есть неопубликованные изменения.</b> На сайте их пока не видно.</p>${b('Опубликовать на сайте')}` : `<p class="mut">Изменений нет.${p.at ? ` Сайт опубликован ${when(p.at)}.` : ''}</p>`) + msg + w;
};
W.publish = b => { const n = [...cards].filter(([k, el]) => /^cards/.test(k) && dirty(el)).length; act(b.closest('[data-box]'), () => S.api('POST', '/admin/publish'), n ? 'Публикуем. Несохранённые карточки на сайт не попадут.' : 'Публикация началась'); };

/* ---------- жизненный цикл ---------- */
const deps = c => l.filter(x => x.replacement === c.id), subs = (c, cur) => l.filter(x => x.kind === c.kind && x.id !== c.id && (x.status === 'active' || x.id === cur)).map(x => `<option value="${x.id}"${x.id === cur ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
const life = c => {
  const pick = (s, t) => `<form class="mg-row mg-in" data-form="life" data-id="${c.id}" data-st="${s}" novalidate><div class="fld"><label for="cl-${c.id}-${s}">Чем заменить</label><select id="cl-${c.id}-${s}" name="rep-${s}"><option value="">Выберите модель</option>${subs(c, c.replacement)}</select></div><button class="btn sm${s === c.status ? '' : ' pri'}" type="submit">${t}</button>${msg}</form>`;
  return `<section class="mg-b mg-next" data-box><div class="seg" role="group" aria-label="Жизненный цикл">${Object.entries(LIFE).map(([k, t]) => `<button type="button" data-act="life" data-id="${c.id}" data-st="${k}" id="cs-${c.id}-${k}" aria-pressed="${k === c.status}">${t}</button>`).join('')}</div>
<p class="note">${{ active: 'На сайте среди актуальных.', support: 'Не продаётся, страница и документы остаются на сайте.', archive: 'Снята с производства, страница остаётся в архиве.' }[c.status]}${c.replacement && c.status === 'active' ? ` Замена на случай снятия: ${esc(byId(c.replacement)?.name)}.` : ''}</p>${msg}
${c.status !== 'active' && c.kind !== 'special' ? pick(c.status, 'Сохранить замену') : ''}${['support', 'archive'].filter(s => s !== c.status).map(s => `<div class="mg-ask" data-fold="to-${s}" hidden><p>На странице посоветуем другую модель. Выберите её.${deps(c).length ? ` Сейчас ${esc(c.name)} советуют вместо ${deps(c).map(x => esc(x.name).replaceAll(' ', '\u00a0')).join(', ')}: там тоже поставим новую замену.` : ''}</p>${pick(s, s === 'archive' ? 'Перевести в архив' : 'Перевести на поддержку')}</div>`).join('')}</section>`;
};
W.life = b => {
  const c = byId(b.dataset.id), s = b.dataset.st, box = b.closest('[data-box]'); if (s === c.status) return;
  $$('[data-fold]', box).forEach(f => { f.hidden = true; });
  if (s !== 'active' && (deps(c).length || c.kind === 'dtm' && byId(c.replacement)?.status !== 'active')) { const f = $(`[data-fold=to-${s}]`, box); f.hidden = false; $('select', f).focus(); return; }
  act(box, () => S.api('PATCH', `/admin/cards/${c.id}`, { status: s, ...(s === 'active' ? {} : { replacement: c.replacement }) }), `${c.name}: ${LIFE[s].toLowerCase()}`);
};
F.life = f => { const s = f.dataset.st, c = byId(f.dataset.id), v = $('select', f).value, old = s === c.status ? [] : deps(c); if (!v && (c.kind === 'dtm' || old.length)) return say(f, 'Выберите модель', 'err');
  // модель, которую советовали вместо других, снять нельзя: сначала ставим новую замену там
  act(f, async () => { let n = 0; try { for (const x of old) { await S.api('PATCH', `/admin/cards/${x.id}`, { status: x.status, replacement: x.id === v ? null : v }); n++; } await S.api('PATCH', `/admin/cards/${c.id}`, { status: s, replacement: v || null }); } catch (e) { e.partial = n > 0; throw e; } }, s === c.status ? 'Замена сохранена' : `${c.name}: ${LIFE[s].toLowerCase()}`); };

/* ---------- поля карточки ---------- */
const field = (id, name, label, v, o = {}) => `<div class="mg-f1"><label for="${id}">${esc(label)}</label><div>${o.area ? `<textarea id="${id}" name="${name}" rows="${o.area}" maxlength="2000">${esc(v)}</textarea>` : o.sel ? `<select id="${id}" name="${name}">${Object.entries(o.sel).map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : `<input id="${id}" name="${name}" maxlength="${o.max || 200}" autocomplete="off"${o.list ? ` list="${o.list}"` : ''} value="${esc(v)}">`}${o.hint ? `<p class="note">${o.hint}</p>` : ''}<p class="mg-was" hidden><span>Было: ${esc(v) || 'пусто'}</span> <button type="button" data-act="revert" data-to="${id}">Вернуть</button></p></div></div>`;
const lists = k => rowNames(k).map((_, i) => `<datalist id="dl-${k}-${i}">${[...new Set(C[k].cards.map(c => c.values[i]))].filter(x => x && x !== '—').map(x => `<option value="${esc(x)}">`).join('')}</datalist>`).join('');
const params = (k, p, v) => { let g = null; return rowNames(k).map((r, i) => k === 'dtm' && !i ? '' : (r.group && r.group !== g ? `<h3>${esc(g = r.group)}</h3>` : '') + field(`${p}-${i}`, `v:${k}:${i}`, r.name, v[i] === '—' ? '' : v[i], { list: `dl-${k}-${i}` })).join(''); };
const spec = (p, s) => field(`${p}-t`, 's:title', 'Короткое название', s.title) + field(`${p}-n`, 's:name', 'Полное название', s.name) + field(`${p}-b`, 's:badge', 'Строка над названием', s.badge, { hint: 'Например, партнёр и норматив' }) + field(`${p}-x`, 's:text', 'Описание', s.text, { area: 4 }) + field(`${p}-g`, 's:tags', 'Метки', (s.tags || []).join('\n'), { area: 4, hint: 'Каждая с новой строки' })
  + field(`${p}-c0`, 's:c0', 'Сертификат', s.cert?.[0]) + field(`${p}-c1`, 's:c1', 'Номер и срок сертификата', s.cert?.[1], { area: 2 }) + field(`${p}-d`, 's:docs', 'Ссылка на документацию', s.docs) + field(`${p}-i`, 's:icon', 'Значок', s.icon || 'bus', { sel: { ...(s.icon && !ICONS[s.icon] ? { [s.icon]: s.icon } : {}), ...ICONS } });
const readValues = (f, k) => rowNames(k).map((_, i) => f.elements[`v:${k}:${i}`]?.value.trim() || '—');
const readSpec = (f, was) => { const g = n => f.elements['s:' + n].value.trim(), c = [g('c0'), g('c1')]; return { ...was, title: g('title'), name: g('name'), badge: g('badge'), text: g('text'), tags: g('tags').split('\n').map(x => x.trim()).filter(Boolean), cert: c[0] || c[1] ? c : null, docs: g('docs') || null, icon: g('icon') }; };
const check = (f, k) => {
  const bad = (n, t) => { f.elements[n].focus(); say(f, t, 'err'); return false; };
  if (!f.elements.name.value.trim()) return bad('name', 'Укажите название');
  if (k === 'special') { const g = n => f.elements['s:' + n].value.trim(); if (!g('title')) return bad('s:title', 'Укажите короткое название'); if (!g('c0') !== !g('c1')) return bad(g('c0') ? 's:c1' : 's:c0', 'Заполните оба поля сертификата или очистите оба'); if (g('docs') && !/^https:\/\/\S+\.\S+/.test(g('docs'))) return bad('s:docs', 'Ссылка должна начинаться с https://'); }
  return true;
};
const card = id => {
  if (id === 'new') return blank(); const c = byId(id); if (!c) return null;
  const k = c.kind, p = `cf-${c.id}`, live = !M.D.publish.dirty && k !== 'special' ? `<a href="../catalog/${c.id}/" target="_blank">Страница на сайте ↗</a>` : '';
  return `<a class="mg-back" href="#cards">← Все карточки</a><header class="mg-h"><h2 tabindex="-1">${esc(c.name)}</h2>${st(c.status, LIFE[c.status])}<p>${catName(c)}, SKU ${esc(c.sku)}${c.updated_at ? `, изменена ${when(c.updated_at)}` : ''}. ${live}</p></header>${life(c)}
<form class="mg-b mg-card" data-form="card" data-id="${c.id}" novalidate><div class="mg-row mg-ch0"><p class="note">${k === 'special' ? 'Цена и продажа настраиваются в разделе «Цены».' : 'Пустое поле на сайте показано прочерком. Подсказки берутся из других моделей.'}</p>${k === 'special' ? '' : `<a class="btn txt sm" href="#cards/new" data-act="like" data-id="${c.id}">Создать по образцу</a>`}</div>
${field(`${p}-nm`, 'name', k === 'special' ? 'Название товара' : 'Название', c.name, { max: 60 })}${k === 'dtm' ? field(`${p}-s`, 'series', 'Серия', c.series, { max: 4 }) : ''}${k === 'special' ? spec(p, c.special) : params(k, p, c.values)}
<div class="mg-save" hidden><p data-n></p><button class="btn pri sm" type="submit" id="${p}-ok">Сохранить</button><button class="btn sm" type="button" data-act="only" aria-pressed="false">Только изменённое</button><button class="btn txt sm" type="button" data-act="drop">Отменить правки</button>${msg}</div></form>`;
};
F.card = f => {
  const c = byId(f.dataset.id); if (!check(f, c.kind)) return;
  const b = { name: f.elements.name.value.trim(), ...(c.kind === 'dtm' ? { series: f.elements.series.value.trim().toUpperCase() } : {}), ...(c.kind === 'special' ? { special: readSpec(f, c.special) } : { values: c.kind === 'dtm' ? [c.values[0], ...readValues(f, 'dtm').slice(1)] : readValues(f, 'dta') }) };
  act(f, () => S.api('PATCH', `/admin/cards/${c.id}`, b), 'Карточка сохранена. Опубликуйте сайт, когда закончите.');
};
W.revert = b => { const i = document.getElementById(b.dataset.to); if (i.tagName === 'SELECT') i.selectedIndex = Math.max(0, [...i.options].findIndex(o => o.defaultSelected)); else i.value = i.defaultValue; i.focus(); i.dispatchEvent(new Event('input', { bubbles: true })); };
W.drop = b => { const f = b.closest('form'), a = b.closest('article'); a._html = null; const h = card(f.dataset.id); a.innerHTML = ''; put(a, h); M.list('cards'); };
W.only = b => { const f = b.closest('form'), on = f.classList.toggle('mg-only'); b.setAttribute('aria-pressed', on); };

/* ---------- новая карточка ---------- */
const blank = () => {
  const k = from.kind, same = l.filter(c => c.kind === k), s = same.find(c => c.id === from.id), p = `cn-${k}-${s?.id || ''}`;
  return `<a class="mg-back" href="#cards">← Все карточки</a><header class="mg-h"><h2 tabindex="-1">Новая карточка</h2></header><form class="mg-b mg-card" data-form="create" novalidate>
<div class="mg-f1"><span id="cn-k">Что добавляем</span><div class="seg wrapx" role="group" aria-labelledby="cn-k">${Object.entries(KIND).map(([x, t]) => `<button type="button" data-act="kind" data-k="${x}" id="cn-${x}" aria-pressed="${x === k}">${t}</button>`).join('')}</div></div>
<div class="mg-f1"><label for="cn-from">Взять за образец</label><div><select id="cn-from" data-from><option value="">Пустая карточка</option>${same.map(c => `<option value="${c.id}"${c === s ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div></div>
<div class="mg-f1"><label for="cn-nm">Название</label><div><input id="cn-nm" name="name" maxlength="60" autocomplete="off" placeholder="${{ dtm: 'DTM MD', dta: 'DTA BWS v2', special: 'Название товара' }[k]}"></div></div><div class="mg-f1"><label for="cn-sku">SKU</label><div><input id="cn-sku" name="sku" maxlength="40" autocomplete="off"><p class="note">По нему идут цены, заказы и обмен с 1С. Потом изменить нельзя.</p></div></div>${k === 'dtm' ? '<div class="mg-f1"><label for="cn-s">Серия</label><div><input id="cn-s" name="series" maxlength="4" autocomplete="off"></div></div>' : ''}
${k === 'special' ? spec(p, s?.special || {}) : params(k, p, s?.values || [])}
<div class="mg-row"><button class="btn pri sm" type="submit" id="cn-ok">Создать карточку</button>${msg}</div><p class="note">Карточка сразу станет актуальной и появится в ценах. На сайте её увидят после публикации.</p></form>`;
};
const redo = () => { const a = cards.get('cards/new'); if (a) put(a, blank()); };
W.kind = b => { from = { kind: b.dataset.k, id: '' }; redo(); };
W.like = b => { const c = byId(b.dataset.id); from = { kind: c.kind, id: c.id }; redo(); };
W.create = () => { from = { kind: 'dtm', id: '' }; redo(); location.hash = '#cards/new'; };
F.create = f => {
  const k = from.kind; if (!check(f, k)) return; const g = n => f.elements[n]?.value.trim(), sku = g('sku') || slug(g('name')), series = (g('series') || letter(g('name'))).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]+$/i.test(sku)) { f.elements.sku.focus(); return say(f, 'SKU: латинские буквы, цифры и дефис', 'err'); }
  if (k === 'dtm' && !series) { f.elements.series.focus(); return say(f, 'Укажите серию, например M', 'err'); }
  act(f, async () => { await S.api('POST', '/admin/cards', { kind: k, sku, name: g('name'), status: 'active', ...(k === 'dtm' ? { series, values: [LIFE.active, ...readValues(f, k).slice(1)] } : k === 'dta' ? { values: readValues(f, k) } : { special: readSpec(f, {}) }) }); cards.get('cards/new')?.remove(); cards.delete('cards/new'); goSku = sku; return 'Карточка создана. Теперь укажите цену в разделе «Цены».'; });
};

/* ---------- Excel ---------- */
let file = null;
W.xlsx = async b => { const box = b.closest('[data-box]'); say(box, 'Готовим файл…', 'wait'); try { M.dl(await S.api('GET', '/admin/cards.xlsx', null, { blob: true }), `DuoTEC_Data_Standard_${new Date().toLocaleDateString('sv')}.xlsx`); say(box, ''); } catch (e) { if (!lost(e)) say(box, e.message, e.status === 501 ? 'wait' : 'err'); } };
W.xlclose = () => { const el = $('.mg-xl'); el.hidden = true; el.innerHTML = ''; file = null; };
const dry = async x => {
  const el = $('.mg-xl'), close = '<button class="btn txt sm" type="button" data-act="xlclose">Закрыть</button>'; file = x; el.hidden = false; el.innerHTML = '<p>Проверяем файл…</p>'; let r;
  if (x.size > 10 << 20 || !/\.xlsx$/i.test(x.name)) r = { errors: ['Нужен файл .xlsx до 10 МБ'], changes: [], added: [], warnings: [] };
  else try { r = await S.api('POST', '/admin/cards/import?dry=1', x); } catch (e) { if (lost(e)) return; if (e.status === 501) { W.xlclose(); return say($('.mg-ct .mg-tools'), e.message, 'wait'); } r = { errors: [e.message], changes: [], added: [], warnings: [] }; }
  if (file !== x) return; const n = new Set(r.changes.map(c => c.id)).size, k = n + r.added.length, ul = (a, c) => a.length ? `<ul class="${c}">${a.slice(0, 50).map(t => `<li>${esc(t)}</li>`).join('')}${a.length > 50 ? `<li>и ещё ${a.length - 50}</li>` : ''}</ul>` : '';
  el.innerHTML = `<h2>${esc(x.name)}</h2>${r.errors.length ? `<p class="mg-hl"><b>В файле ошибки, загрузить нельзя.</b> Исправьте их и выберите файл снова.</p>${ul(r.errors, 'mg-hl')}` : `<p><b>${!k ? 'Менять нечего: в файле то же, что в карточках.' : [n ? `Изменится: ${plural(n, 'карточка', 'карточки', 'карточек')}` : '', r.added.length ? `добавится: ${r.added.map(a => esc(a.name)).join(', ')}` : ''].filter(Boolean).join('; ')}</b></p>`}${ul(r.warnings, 'note')}
${r.changes.length ? `<div class="tw"><table class="mg-t mg-xt"><thead><tr><th>Модель</th><th>Параметр</th><th>Было</th><th>Станет</th></tr></thead><tbody>${r.changes.map((c, i) => `<tr><td>${r.changes[i - 1]?.id === c.id ? '' : `<b>${esc(c.name)}</b>`}</td><td>${esc(c.field)}</td><td class="mut">${esc(c.from)}</td><td>${esc(c.to)}</td></tr>`).join('')}</tbody></table></div>` : ''}<div class="mg-row" data-box>${k && !r.errors.length ? '<button class="btn pri sm" type="button" data-act="xlgo">Загрузить в карточки</button>' : ''}${close}${msg}</div>`;
};
W.xlgo = b => act(b.closest('[data-box]'), async () => { await S.api('POST', '/admin/cards/import', file); W.xlclose(); return 'Карточки обновлены. Опубликуйте сайт, когда закончите.'; });

/* ---------- раздел ---------- */
const X = M.X.cards = {
  on: false, all: () => l, card,
  shell: list => list('cards', 'Модель, SKU, параметр', `<div class="mg-ct"><div class="mg-pub" data-box></div><div class="mg-tools" data-box><button class="btn sm" type="button" data-act="create">Новая карточка</button><button class="btn sm" type="button" data-act="xlsx">Скачать Excel</button><label class="btn sm mg-file"><input type="file" data-xl accept=".xlsx"><span>Загрузить Excel</span></label>${msg}</div><div class="mg-pane mg-xl" hidden></div></div>`),
  async load() { try { C = await S.api('GET', '/admin/cards'); l = ['dtm', 'dta', 'special'].flatMap(k => C[k].cards.map(c => ({ ...c, kind: k }))).map((c, i) => [c, i]).sort(([a, i], [b, j]) => rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : i - j).map(x => x[0]); err = ''; } catch (e) { if (e.status === 401 || e.status === 403) throw e; err = e.message; } },
  async open() { X.on = true; $('[data-sec=cards] .mg-list').innerHTML = '<p class="empty">Загружаем…</p>'; try { await X.load(); M.draw(); } catch (e) { lost(e); } },
  draw() {
    const p = M.D.publish; put($('.mg-pub'), strip());
    if (running && !p.running) toast(p.error ? 'Опубликовать не получилось' : 'Сайт опубликован'); running = p.running; clearTimeout(poll); if (running) poll = setTimeout(() => M.refresh(), 2000);
    if (!X.on) return;
    if (!l) { $('[data-sec=cards] .mg-list').innerHTML = `<p class="empty">${esc(err)}</p>`; return; }
    if (goSku) { const c = l.find(c => c.sku.toLowerCase() === goSku.toLowerCase()); goSku = ''; if (c) history.replaceState(null, '', `#cards/${c.id}`); }
    M.options('cards'); $$('[id^=dl-]', $('[data-sec=cards]')).forEach(x => x.remove()); $('.mg-ct').insertAdjacentHTML('beforeend', lists('dtm') + lists('dta'));
  },
  text: c => [c.id, c.name, c.sku, ...(c.values || []), ...(c.special ? [c.special.title, c.special.name, c.special.text, ...(c.special.tags || [])] : [])],
  item: (c, cur, d) => `<a href="#cards/${c.id}"${cur ? ' aria-current="true"' : ''}><b>${esc(c.name)}</b><span class="mg-i">${st(c.status, LIFE[c.status])}${d ? '<em>не сохранено</em>' : ''}</span></a>`,
  groups: (a, item) => a.map((c, i) => (catName(a[i - 1] || { kind: '-' }) !== catName(c) || !i ? `<h2>${catName(c)}</h2>` : '') + item(c)).join(''),
  live(el) {
    const f = $('.mg-card', el); if (!f) return;
    if (f.dataset.form === 'create') { const n = f.elements.name.value; f.elements.sku.placeholder = slug(n); if (f.elements.series) f.elements.series.placeholder = letter(n); return; }
    const ch = fields(f).filter(changed); $('.mg-save', f).hidden = !ch.length; $('[data-n]', f).textContent = `Изменено: ${plural(ch.length, 'поле', 'поля', 'полей')}`; if (!ch.length) { f.classList.remove('mg-only'); $('[data-act=only]', f).setAttribute('aria-pressed', false); }
    for (const i of fields(f)) { const r = i.closest('.mg-f1'), c = changed(i); r.classList.toggle('mg-ed', c); $('.mg-was', r).hidden = !c; }
  },
};
M.root.addEventListener('change', e => { if (e.target.matches('[data-xl]')) { const x = e.target.files[0]; if (x) dry(x); e.target.value = ''; } if (e.target.matches('[data-from]')) { from.id = e.target.value; redo(); } });
})();
