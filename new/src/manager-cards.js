/* Панель менеджера, раздел «Карточки»: характеристики, жизненный цикл, Excel и публикация сайта. Данные: GET /admin/cards */
(() => {
const M = window.DTManager; if (!M) return;
const { S, $, $$, W, F, cards, plural, when, esc, msg, say, toast, st, put, changed, dirty, fields, act, load, lost } = M;
const LIFE = { active: 'Актуальная', support: 'Поддержка', archive: 'Архив' }, KIND = { dtm: 'Терминал DTM', dta: 'Модуль DTA', special: 'Спецпроект' };
const ICONS = { bus: 'Автобус', sos: 'Кнопка SOS', truck: 'Грузовик', car: 'Автомобиль', crane: 'Кран', signal: 'Связь', chip: 'Плата', wrench: 'Инструмент' };
const ORDER = ['M', 'S', 'X', '', 'dta', 'special'], cat = c => c.kind === 'dtm' ? c.series : c.kind, rank = c => { const i = ORDER.indexOf(cat(c)); return i < 0 ? 3 + ' ' + cat(c) : String(i); };
const catName = c => c.kind === 'dtm' ? `DTM ${c.series} series` : c.kind === 'dta' ? 'Модули DTA' : 'Спецпроекты';
const PUB = () => M.D.publish.enabled && !S.demo ? ' Опубликуйте сайт, когда закончите.' : '', SENT = 'Отправлено на согласование. Ответ увидите в разделе «Согласование».', edit = () => M.can('cards.edit'), may = () => edit() || M.can('cards.propose');
let C = null, l = null, props = [], err = '', from = { kind: 'dtm', id: '' }, goSku = '', running = false, poll;
const byId = id => l.find(c => c.id === id), rowNames = k => k === 'dta' ? C.dta.rows.map(r => typeof r === 'string' ? { group: '', name: r } : r) : C.dtm.rows;
const slug = s => s.toUpperCase().replace(/ДУТ/g, 'DUT').replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, ''), letter = s => /^DTM\s+([A-Z])/i.exec(s.trim())?.[1].toUpperCase() || '';

const X0 = M.X.cards = {};

/* ---------- публикация ---------- */
const strip = () => {
  const p = M.D.publish, w = p.warnings?.length ? `<details data-fold="tr"><summary>${plural(p.warnings.length, 'замечание', 'замечания', 'замечаний')} к публикации</summary><p>Строки без перевода на английской, испанской и казахской версиях показаны по-русски. Перевод добавляет администратор сайта.</p><ul>${p.warnings.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '', b = t => M.can('publish') ? `<button class="btn pri sm" type="button" data-act="publish">${t}</button>` : '';
  return (S.demo ? '<p><b>Это демо.</b> Правки карточек остаются в этом браузере. На рабочем сайте здесь будет кнопка «Опубликовать на сайте».</p>'
    : !p.enabled ? '<p><b>Публикация ещё не настроена.</b> Правки сохраняются, но на сайт пока не попадут. Подключить её может администратор сайта.</p>'
    : p.running ? '<p><b>Публикуем сайт.</b> Можно продолжать работу.</p>'
    : p.error ? `<p class="mg-hl"><b>Опубликовать не получилось, сайт остался прежним.</b> Перешлите администратору: ${esc(p.error)}</p>${b('Попробовать ещё раз')}`
    : p.dirty ? `<p><b>Есть неопубликованные изменения.</b> На сайте их пока не видно.</p>${b('Опубликовать на сайте')}` : `<p class="mut">Изменений нет.${p.at ? ` Сайт опубликован ${when(p.at)}.` : ''}</p>`) + msg + w;
};
W.publish = b => { const n = [...cards].filter(([k, el]) => /^cards/.test(k) && dirty(el)).length; act(b.closest('[data-box]'), () => S.api('POST', '/admin/publish'), n ? 'Публикуем. Несохранённые карточки на сайт не попадут.' : 'Публикация началась'); };

/* ---------- жизненный цикл ---------- */
const deps = c => l.filter(x => x.replacement === c.id), subs = (c, cur) => l.filter(x => x.kind === c.kind && x.id !== c.id && (x.status === 'active' || x.id === cur)).map(x => `<option value="${x.id}"${x.id === cur ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
const swapTo = c => ({ active: 'На сайте среди актуальных.', support: 'Не продаётся, страница и документы остаются на сайте.', archive: 'Снята с производства, страница остаётся в архиве.' }[c.status]);
const life = c => {
  const pick = (s, t) => `<form class="mg-row mg-in" data-form="life" data-id="${c.id}" data-st="${s}" novalidate><div class="fld"><label for="cl-${c.id}-${s}">Чем заменить</label><select id="cl-${c.id}-${s}" name="rep-${s}"><option value="">Выберите модель</option>${subs(c, c.replacement)}</select></div><button class="btn sm pri" type="submit">${t}</button><button class="btn txt sm" type="button" data-act="unlife">Отмена</button>${msg}</form>`, to = byId(c.replacement);
  return `<section class="mc-life" data-box aria-label="Статус">${may() ? `<div class="seg" role="group" aria-label="Жизненный цикл">${Object.entries(LIFE).map(([k, t]) => `<button type="button" data-act="life" data-id="${c.id}" data-st="${k}" id="cs-${c.id}-${k}" aria-pressed="${k === c.status}">${t}</button>`).join('')}</div>` : ''}
<p>${swapTo(c)}${to && c.status !== 'active' ? ` Вместо неё советуем <a href="#cards/${to.id}">${esc(to.name)}</a>.` : ''}${may() && c.status !== 'active' && c.kind !== 'special' ? ` <button class="lnk" type="button" data-act="fold" data-to="to-${c.status}">${to ? 'Другая замена' : 'Указать замену'}</button>` : ''}</p>${msg}
${['support', 'archive'].map(s => c.kind === 'special' ? '' : `<div class="mg-ask" data-fold="to-${s}" hidden><p>На странице посоветуем другую модель. Выберите её.${s !== c.status && deps(c).length ? ` Сейчас ${esc(c.name)} советуют вместо ${deps(c).map(x => esc(x.name).replaceAll(' ', '\u00a0')).join(', ')}: там тоже поставим новую замену.` : ''}</p>${pick(s, s === c.status ? 'Сохранить замену' : s === 'archive' ? 'Перевести в архив' : 'Перевести на поддержку')}</div>`).join('')}</section>`;
};
W.unlife = b => { b.closest('[data-fold]').hidden = true; };
// Всё одним запросом: либо меняется целиком, либо остаётся как было. Автору вернётся предложение
const batch = async (changes, note) => { const r = await S.api('PATCH', '/admin/cards', { changes, ...(note ? { note } : {}) }); return r.proposal ? SENT : null; };
W.life = b => {
  const c = byId(b.dataset.id), s = b.dataset.st, box = b.closest('[data-box]'); if (s === c.status) return;
  $$('[data-fold]', box).forEach(f => { f.hidden = true; });
  if (s !== 'active' && (deps(c).length || c.kind === 'dtm' && byId(c.replacement)?.status !== 'active')) { const f = $(`[data-fold=to-${s}]`, box); if (f) { f.hidden = false; $('select', f).focus(); return; } }
  act(box, async () => await batch([{ id: c.id, rev: c.rev, status: s, ...(s === 'active' ? {} : { replacement: c.replacement }) }]) || `${c.name}: ${LIFE[s].toLowerCase()}`);
};
F.life = f => { const s = f.dataset.st, c = byId(f.dataset.id), v = $('select', f).value, old = s === c.status ? [] : deps(c); if (!v && (c.kind === 'dtm' || old.length)) return say(f, 'Выберите модель', 'err');
  // модель, которую советовали вместо других, снять нельзя: сначала ставим новую замену там
  act(f, async () => await batch([...old.map(x => ({ id: x.id, rev: x.rev, status: x.status, replacement: x.id === v ? null : v })), { id: c.id, rev: c.rev, status: s, replacement: v || null }]) || (s === c.status ? 'Замена сохранена' : `${c.name}: ${LIFE[s].toLowerCase()}`)); };

/* ---------- поля карточки ---------- */
const field = (id, name, label, v, o = {}) => `<div class="mg-f1"><label for="${id}">${esc(label)}</label><div>${o.area ? `<textarea id="${id}" name="${name}" rows="${o.area}" maxlength="2000">${esc(v)}</textarea>` : o.sel ? `<select id="${id}" name="${name}">${Object.entries(o.sel).map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : `<input id="${id}" name="${name}" maxlength="${o.max || 200}" autocomplete="off"${o.list ? ` list="${o.list}"` : ''} value="${esc(v)}">`}${o.hint ? `<p class="note">${o.hint}</p>` : ''}<p class="mg-was" hidden><span>Было: ${esc(v) || 'пусто'}</span> <button type="button" data-act="revert" data-to="${id}">Вернуть</button></p></div></div>`;
const lists = k => rowNames(k).map((_, i) => `<datalist id="dl-${k}-${i}">${[...new Set(C[k].cards.map(c => c.values[i]))].filter(x => x && x !== '—').map(x => `<option value="${esc(x)}">`).join('')}</datalist>`).join('');
const gid = (p, g) => `${p}-g-${g.replace(/[^\wа-яё]+/gi, '-')}`, head = (p, g) => `<h3 id="${gid(p, g)}" tabindex="-1" data-grp>${esc(g)}</h3>`;
const params = (k, p, v) => { let g = null; return rowNames(k).map((r, i) => k === 'dtm' && !i ? '' : ((r.group || 'Параметры') !== g ? head(p, g = r.group || 'Параметры') : '') + field(`${p}-${i}`, `v:${k}:${i}`, r.name, v[i] === '—' ? '' : v[i], { list: `dl-${k}-${i}` })).join(''); };
const spec = (p, s) => (s ||= {}, field(`${p}-t`, 's:title', 'Короткое название', s.title) + field(`${p}-n`, 's:name', 'Полное название', s.name) + field(`${p}-b`, 's:badge', 'Строка над названием', s.badge, { hint: 'Например, партнёр и норматив' }) + field(`${p}-x`, 's:text', 'Текст на главной странице', s.text, { area: 4 }) + field(`${p}-g`, 's:tags', 'Метки', (s.tags || []).join('\n'), { area: 4, hint: 'Каждая с новой строки' })
  + head(p, 'Документы') + field(`${p}-c0`, 's:c0', 'Сертификат', s.cert?.[0]) + field(`${p}-c1`, 's:c1', 'Номер и срок сертификата', s.cert?.[1], { area: 2 }) + field(`${p}-d`, 's:docs', 'Ссылка на документацию', s.docs) + field(`${p}-i`, 's:icon', 'Значок', s.icon || 'bus', { sel: { ...(s.icon && !ICONS[s.icon] ? { [s.icon]: s.icon } : {}), ...ICONS } }));
const readValues = (f, k) => rowNames(k).map((_, i) => f.elements[`v:${k}:${i}`]?.value.trim() || '—');
const readSpec = (f, was) => { const g = n => f.elements['s:' + n].value.trim(), c = [g('c0'), g('c1')]; return { ...was, title: g('title'), name: g('name'), badge: g('badge'), text: g('text'), tags: g('tags').split('\n').map(x => x.trim()).filter(Boolean), cert: c[0] || c[1] ? c : null, docs: g('docs') || null, icon: g('icon') }; };
const check = (f, k) => {
  const bad = (n, t) => { f.elements[n].focus(); say(f, t, 'err'); return false; };
  if (!f.elements.name.value.trim()) return bad('name', 'Укажите название');
  if (k === 'special') { const g = n => f.elements['s:' + n].value.trim(); if (!g('title')) return bad('s:title', 'Укажите короткое название'); if (!g('c0') !== !g('c1')) return bad(g('c0') ? 's:c1' : 's:c0', 'Заполните оба поля сертификата или очистите оба'); if (g('docs') && !/^https:\/\/\S+\.\S+/.test(g('docs'))) return bad('s:docs', 'Ссылка должна начинаться с https://'); }
  return true;
};
/* ---------- фото и описание ---------- */
const G = () => window.DTGrid, two = (id, t) => `<p class="mg-was" hidden><span>${t}</span> <button type="button" data-act="revert" data-to="${id}">Вернуть прежнее</button></p>`;
const media = (p, c) => `${head(p, 'Фото')}<div class="mc-f mg-f1"><div class="mc-ph"></div><textarea hidden name="photos" id="${p}-ph" aria-label="Фото">${esc(JSON.stringify((c.photos || [])))}</textarea><textarea hidden name="ups" aria-hidden="true"></textarea>${two(`${p}-ph`, 'Фото изменены.')}</div>
${head(p, 'Описание')}<div class="mg-f1"><label for="${p}-sh">Кратко</label><div><textarea id="${p}-sh" name="short" rows="2" maxlength="160" data-one placeholder="Одна фраза: что это и для чего">${esc(c.short)}</textarea><p class="note mc-hint"><span>Стоит под названием на странице модели.</span><span data-cnt="short"></span></p>${two(`${p}-sh`, 'Изменено.')}</div></div>
<div class="mc-f mg-f1"><div class="mc-ab"><div><label for="${p}-ab">Об устройстве</label><textarea id="${p}-ab" name="about" rows="10" maxlength="4000" placeholder="Что делает устройство, где его ставят, чем оно удобно">${esc(c.about)}</textarea><p class="note mc-hint"><span>Пустая строка начинает абзац. <button class="lnk" type="button" data-act="ul">Сделать списком</button></span><span data-cnt="about"></span></p></div><div class="mc-pv" role="group" aria-label="Как на сайте"><small>Как на сайте</small><div data-about></div></div></div>${two(`${p}-ab`, 'Изменено.')}</div>`;
const about = t => G().blocks(t).map(b => b.ul ? `<ul>${b.ul.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${b.p.map(esc).join('<br>')}</p>`).join('');
W.ul = b => {
  const t = $('[name=about]', b.closest('form')), v = t.value, a = v.lastIndexOf('\n', t.selectionStart - 1) + 1, e = v.indexOf('\n', t.selectionEnd), z = e < 0 ? v.length : e, on = v.slice(a, z).split('\n'), un = on.every(x => /^- /.test(x) || !x.trim());
  t.focus(); t.setRangeText(on.map(x => un ? x.replace(/^- /, '') : x.trim() && !/^- /.test(x) ? '- ' + x : x).join('\n'), a, z, 'end'); t.dispatchEvent(new Event('input', { bubbles: true }));
};
// Верх карточки: что это, где показывается и чего не хватает. Живёт от полей формы
const hero = (k, f, name, series) => {
  const ph = photosOf(f), v = k === 'special' ? null : readValues(f, k).slice(k === 'dtm' ? 1 : 0).map(x => G().clean(x)), p = v && G().percent(v), sh = f.elements.short.value.trim(), ab = f.elements.about.value.trim(), step = (g, ok, t) => `<li><button type="button" data-act="jump" data-g="${g}" class="${ok ? 'ok' : ''}">${t}</button></li>`;
  return { photo: ph[0] ? `<img src="${esc(M.photo(ph[0]))}" alt="${esc(ph[0].alt || name)}">` : `<span>Нет фото</span>`, text: sh ? `<p>${esc(sh)}</p>` : '<p class="mut">Краткого описания пока нет.</p>', steps: step('Фото', ph.length, ph.length ? plural(ph.length, 'фото', 'фото', 'фото') : 'Добавить фото') + step('Описание', sh && ab, sh && ab ? 'Описание есть' : ab ? 'Добавить краткое описание' : 'Добавить описание') + (v ? step($('[data-grp]:nth-of-type(n+4)', f)?.textContent || 'Параметры', p === 100, `Параметры ${p}\u00a0%`) : ''), pct: p };
};
const nav = (k, p) => `<nav class="mc-nav" aria-label="Группы карточки">${[...(/^cn/.test(p) ? ['Основное', 'Фото', 'Описание'] : ['Фото', 'Описание', 'Основное']), ...(k === 'special' ? ['Документы'] : [...new Set(rowNames(k).slice(k === 'dtm' ? 1 : 0).map(r => r.group || 'Параметры'))])].map(g => `<button type="button" data-act="jump" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</nav>`;
W.jump = b => { const a = b.closest('article'), h = $$('[data-grp]', a).find(x => x.textContent === b.dataset.g); if (!h) return; const f = $('.mg-card', a); if (f.classList.contains('mg-only')) W.only($('[data-act=only]', f)); h.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' }); h.focus({ preventScroll: true }); };
const spy = () => { const a = $$('[data-sec=cards] article').find(x => !x.hidden), n = a && $('.mc-nav', a); if (!n || !a.offsetParent) return; const y = n.getBoundingClientRect().bottom + 24, end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4, hs = $$('[data-grp]', a).filter(h => h.offsetParent), cur = (end ? hs.at(-1) : hs.filter(h => h.getBoundingClientRect().top <= y).at(-1))?.textContent; for (const b of $$('button', n)) { const on = b.dataset.g === cur; if (on === b.hasAttribute('aria-current')) continue; if (!on) b.removeAttribute('aria-current'); else { b.setAttribute('aria-current', 'true'); n.scrollTo({ left: b.offsetLeft - 40, behavior: 'instant' }); } } };
let spyT; addEventListener('scroll', () => { spyT ??= requestAnimationFrame(() => { spyT = null; spy(); }); }, { passive: true });

/* ---------- фото: уменьшаем в браузере, загружаем сразу, к карточке привязываем при сохранении ---------- */
const MAX = 10, ups = new Map(), local = new Map(); let upN = 0;   // ups: загрузки по карточкам, local: свежие фото показываем с этого компьютера
const keyOf = f => f.dataset.id || 'new', formOf = key => { const a = cards.get(`cards/${key}`); return a && $('form.mg-card', a); };
const photosOf = f => { try { return JSON.parse(f.elements.photos.value) || []; } catch { return []; } };
const setPhotos = (f, list) => { f.elements.photos.value = JSON.stringify(list); f.elements.photos.dispatchEvent(new Event('input', { bubbles: true })); };
const PRE = document.body.dataset.assets || '', API = window.DT?.shop?.api?.replace(/\/$/, '');
M.photo = p => local.get(p.id) || (p.builtin ? `${PRE}${p.src}-640.webp` : /^(https?:|blob:|data:)/.test(p.src || '') ? p.src : API ? `${API}/api/photos/${encodeURIComponent(p.id)}` : `${PRE}${p.src}`);
const shrink = async file => {
  if (!/^image\//.test(file.type) || /svg/.test(file.type)) throw new Error('Это не фото. Подойдут JPG, PNG и WebP'); if (file.size > 60 << 20) throw new Error('Файл больше 60 МБ');
  let im; try { im = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { try { im = new Image(); im.src = URL.createObjectURL(file); await im.decode(); URL.revokeObjectURL(im.src); } catch { throw new Error(/hei[cf]/i.test(file.type + file.name) ? 'Формат HEIC браузер не открыл. Сохраните фото как JPG' : 'Файл не открылся. Возможно, он повреждён'); } }
  const W0 = im.width, H0 = im.height; if (Math.min(W0, H0) < 200) throw new Error(`Фото слишком маленькое: ${W0} × ${H0}. Нужно от 200 точек по короткой стороне`);
  const draw = (side, type, q) => new Promise(ok => { const k = Math.min(1, side / Math.max(W0, H0)), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = Math.max(1, Math.round(W0 * k)); c.height = Math.max(1, Math.round(H0 * k)); if (type === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); } x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); c.toBlob(b => ok(b && { blob: b, w: c.width, h: c.height }), type, q); });
  for (const [side, q] of [[1600, .86], [1600, .7], [1280, .7], [1000, .6]]) { let r = await draw(side, 'image/webp', q); if (r?.blob.type !== 'image/webp') r = await draw(side, 'image/jpeg', q); if (r && r.blob.size <= 1.5 * 1048576) { im.close?.(); return r; } }
  throw new Error('Не получилось уменьшить фото');
};
const mark = key => { const f = formOf(key), l = ups.get(key) || []; if (!f) return; f.elements.ups.value = l.length ? String(l.length) : ''; X.live(f.closest('article')); };
const upload = async (key, u) => {
  u.err = ''; try { u.state = 'Готовим'; mark(key); if (!u.r) { u.r = await shrink(u.file); u.url = URL.createObjectURL(u.r.blob); } u.state = 'Загружаем'; mark(key); const p = await S.api('POST', '/admin/photos', u.r.blob); u.done = p; }
  catch (e) { if (e.status === 401) lost(e); u.err = e.message; u.again = e.status !== undefined && e.status !== 413 && e.status !== 415 && e.status !== 422; u.net = e.status === 0; mark(key); return; }
  const l = ups.get(key) || [], i = l.indexOf(u); if (i < 0) return; l.splice(i, 1); const f = formOf(key); if (!f) return; const list = photosOf(f); local.set(u.done.id, u.url);
  if (list.some(p => p.id === u.done.id)) tellPh(f, `${u.file.name}: такое фото уже есть`); else { setPhotos(f, [...list, { ...u.done, alt: '' }]); tellPh(f, 'Фото добавлено'); } mark(key);
};
// По очереди: порядок фото совпадает с порядком файлов
const queue = new Map(), enqueue = (key, u) => { const q = (queue.get(key) || Promise.resolve()).then(() => (ups.get(key) || []).includes(u) && upload(key, u)); queue.set(key, q); return q; };
const settled = async f => { const key = keyOf(f); await queue.get(key); if (ups.get(key)?.length) throw new Error('Не все фото загрузились. Повторите загрузку или уберите их'); };
const tellPh = (f, t) => { const e = $('.mc-say', f); if (e) e.textContent = t; };
const addFiles = (f, files) => { files = [...files]; const key = keyOf(f), l = ups.get(key) || []; ups.set(key, l); const room = MAX - photosOf(f).length - l.length, take = files.slice(0, Math.max(0, room)); for (const file of take) { const u = { n: ++upN, file, state: 'Ждёт очереди' }; l.push(u); enqueue(key, u); } mark(key); if (take.length < files.length) tellPh(formOf(key), `Больше ${MAX} фото не поместится. Не взяли: ${files.length - take.length}`); };
addEventListener('online', () => { for (const [key, l] of ups) for (const u of l) if (u.net && u.err) { u.err = ''; enqueue(key, u); } });
const A = (d, i) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const gallery = f => {
  const el = $('.mc-ph', f), list = photosOf(f), l = ups.get(keyOf(f)) || [], sig = JSON.stringify([list.map(p => p.id), l.map(u => [u.n, u.state, u.err, u.url])]); if (el._s === sig) return; const a = document.activeElement, had = el.contains(a) && a.dataset.k, sayT = $('.mc-say', el)?.textContent || ''; el._s = sig;
  el.innerHTML = `<ol class="mc-gl">${list.map((p, i) => `<li data-ph="${esc(p.id)}" draggable="true"><div class="mc-im"><img src="${esc(M.photo(p))}" alt="${esc(p.alt || `Фото ${i + 1}`)}" draggable="false" loading="lazy">${i ? '' : '<b>Главное</b>'}</div><div class="mc-bt">${[['left', 'm15 5-7 7 7 7', 'Левее', !i], ['right', 'm9 5 7 7-7 7', 'Правее', i === list.length - 1], ['main', 'm12 4 2.5 5.2 5.7.8-4.1 4 1 5.7L12 17l-5.1 2.7 1-5.7-4.1-4 5.7-.8z', 'Сделать главным', !i], ['del', 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 'Убрать', false]].map(([k, d, t, off]) => `<button class="ib" type="button" data-act="ph" data-k="${k}" title="${t}" aria-label="${t}: фото ${i + 1} из ${list.length}"${off ? ' aria-disabled="true"' : ''}>${A(d)}</button>`).join('')}</div><input data-alt data-k="alt" maxlength="200" autocomplete="off" aria-label="Подпись к фото ${i + 1}" placeholder="Что на фото" value="${esc(p.alt)}"></li>`).join('')}${l.map(u => `<li class="mc-up${u.err ? ' bad' : ''}" data-up="${u.n}"><div class="mc-im">${u.url ? `<img src="${esc(u.url)}" alt="">` : ''}${u.err ? '' : '<i></i>'}</div><p title="${esc(u.file.name)}">${esc(u.file.name)}</p>${u.err ? `<p class="fe">${esc(u.err)}</p>` : `<p class="note">${u.state}…</p>`}<div class="mg-row">${u.err && u.again ? '<button class="btn sm" type="button" data-act="upre">Повторить</button>' : ''}<button class="btn txt sm" type="button" data-act="upno">Убрать</button></div></li>`).join('')}
${list.length + l.length < MAX ? `<li class="mc-add"><label><input type="file" name="mcfile" accept="image/*" multiple aria-label="Добавить фото"><b>${list.length ? 'Добавить фото' : 'Выберите фото'}</b><span>или перетащите сюда, или вставьте из буфера</span></label></li>` : ''}</ol><p class="note mc-hint"><span>Первое фото главное: оно в каталоге и в ссылках. ${list.length > 1 ? 'Порядок меняется стрелками или мышью. ' : ''}Большие фото уменьшим сами.</span><span>${list.length} из ${MAX}</span></p><p class="mc-say" role="status">${esc(sayT)}</p>`;
  if (had) { const li = $(`[data-ph="${CSS.escape(el._f || '')}"]`, el) || $('[data-ph],.mc-add', el); $(`[data-k=${had}]:not([aria-disabled])`, li)?.focus() ?? $('[data-k]:not([aria-disabled]),input', li)?.focus(); }
};
W.ph = b => {
  const f = b.closest('form'), li = b.closest('[data-ph]'), id = li.dataset.ph, l = photosOf(f), i = l.findIndex(p => p.id === id), k = b.dataset.k, el = $('.mc-ph', f), [p] = l.splice(i, 1); el._f = id;
  if (k === 'del') el._f = (l[i] || l[i - 1])?.id; else l.splice(k === 'left' ? Math.max(0, i - 1) : k === 'right' ? i + 1 : 0, 0, p); setPhotos(f, l); tellPh(f, k === 'del' ? 'Фото убрали. Вернуть можно ссылкой ниже' : `Теперь фото ${l.indexOf(p) + 1} из ${l.length}`);
};
const upOf = b => { const f = b.closest('form'), key = keyOf(f), l = ups.get(key) || []; return [key, l, l.find(u => u.n === +b.closest('[data-up]').dataset.up)]; };
W.upre = b => { const [key, , u] = upOf(b); u.err = ''; u.state = 'Ждёт очереди'; mark(key); enqueue(key, u); }; W.upno = b => { const [key, l, u] = upOf(b), f = b.closest('form'); l.splice(l.indexOf(u), 1); mark(key); $('.mc-add input', f)?.focus(); };
// Раньше обработчика панели: подпись сразу уходит в общее поле, а файлы не считаются правкой
M.root.addEventListener('input', e => {
  const t = e.target, f = t.closest('form.mg-card'); if (!f) return;
  if ('alt' in t.dataset) { const l = photosOf(f), p = l.find(x => x.id === t.closest('[data-ph]').dataset.ph); p.alt = t.value; t.defaultValue = t.value; f.elements.photos.value = JSON.stringify(l); }
  if (t.name === 'mcfile') { const l = [...t.files]; t.value = ''; e.stopPropagation(); addFiles(f, l); }
}, true);
const here = () => { const a = /^#cards\/./.test(location.hash) && may() && $$('[data-sec=cards] article').find(x => !x.hidden); return a && a.offsetParent && $('form.mg-card', a); }, isFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
let moving = null, over; const lit = on => { $$('.mc-ph').forEach(x => x.classList.toggle('over', on && x.closest('article')?.hidden === false)); };
M.root.addEventListener('dragstart', e => { const li = e.target.closest?.('[data-ph]'); if (!li) return; moving = li; e.dataTransfer.setData('text/plain', ''); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => li.classList.add('mv')); });
document.addEventListener('dragover', e => { if (moving) { const li = e.target.closest?.('[data-ph]'); if (li && li !== moving && li.parentNode === moving.parentNode) { const r = li.getBoundingClientRect(), after = moving.compareDocumentPosition(li) & 4; if (after ? e.clientX > r.left + r.width * .3 : e.clientX < r.right - r.width * .3) li[after ? 'after' : 'before'](moving); } e.preventDefault(); return; } if (isFiles(e) && here()) { e.preventDefault(); lit(true); clearTimeout(over); over = setTimeout(() => lit(false), 300); } });
document.addEventListener('dragend', () => { if (!moving) return; const f = moving.closest('form'), l = photosOf(f), ids = $$('[data-ph]', moving.parentNode).map(x => x.dataset.ph); moving.classList.remove('mv'); moving = null; const now = ids.map(id => l.find(p => p.id === id)); $('.mc-ph', f)._s = ''; setPhotos(f, now); });
document.addEventListener('drop', e => { const f = here(); if (moving || !f || !isFiles(e) || e.target.closest?.('.mg-drop')) return; e.preventDefault(); lit(false); addFiles(f, e.dataTransfer.files); $('.mc-ph', f).scrollIntoView({ block: 'nearest', behavior: 'instant' }); });
document.addEventListener('paste', e => { const f = here(), l = [...(e.clipboardData?.files || [])].filter(x => /^image\//.test(x.type)); if (!f || !l.length || e.target.closest?.('input,textarea') && e.clipboardData.getData('text/plain')) return; e.preventDefault(); addFiles(f, l); $('.mc-ph', f).scrollIntoView({ block: 'nearest', behavior: 'instant' }); });

/* ---------- карточка ---------- */
const FIELDS = { name: 'название', series: 'серия', status: 'статус', replacement: 'замена', short: 'краткое описание', about: 'описание', photos: 'фото', special: 'данные спецпроекта' };
const waiting = c => props.filter(p => p.items.some(i => i.id === c.id)).map(p => { const n = p.items.find(i => i.id === c.id).changes, what = [...new Set(n.map(x => x.row != null ? 'характеристики' : FIELDS[x.field] || x.field))].join(', '); return `<p class="mc-wait"><b>${p.by?.email === M.D.me?.email ? 'Вы предложили правки' : `${esc(p.by?.name)} предлагает правки`}:</b> ${esc(what)}. <a href="#review">${edit() ? 'Рассмотреть' : 'Посмотреть'}</a></p>`; }).join('');
const save = (p, t) => `${edit() ? '' : `<div class="mc-note"><label class="vh" for="${p}-nt">Пояснение редактору</label><input id="${p}-nt" name="note" maxlength="500" autocomplete="off" placeholder="Пояснение редактору, необязательно"></div>`}<button class="btn pri sm" type="submit" id="${p}-ok">${edit() ? t : 'Отправить на согласование'}</button>`;
const card = id => {
  if (id === 'new') return blank(); const c = byId(id); if (!c) return null;
  const k = c.kind, p = `cf-${c.id}`, live = !M.D.publish.dirty && k !== 'special' ? `<a href="../catalog/${c.id}/" target="_blank">Страница на сайте ↗</a>` : '';
  return `<a class="mg-back" href="#cards">← Все карточки</a><header class="mc-h"><button class="mc-hp" type="button" data-act="jump" data-g="Фото" aria-label="Перейти к фото"></button><div><h2 tabindex="-1">${esc(c.name)}</h2>${st(c.status, LIFE[c.status])}<p class="mc-m">${catName(c)}, SKU ${esc(c.sku)}${c.updated_at ? `, изменена ${when(c.updated_at)}` : ''}</p><div data-short></div><ul class="mc-st" aria-label="Что заполнено"></ul>
<p class="mc-ln">${k === 'special' ? '' : `<a href="#table/${c.id}">Открыть в таблице</a>`}<button class="lnk" type="button" data-act="chist" data-id="${c.id}" id="${p}-hi">История</button>${may() && k !== 'special' ? `<a href="#cards/new" data-act="like" data-id="${c.id}">Создать по образцу</a>` : ''}${live}</p></div></header>${waiting(c)}${life(c)}${nav(k, p)}
<form class="mg-b mg-card" data-form="card" data-id="${c.id}" novalidate><fieldset class="mc-fs"${may() ? '' : ' disabled'}><legend class="vh">Карточка</legend>
${media(p, c)}${head(p, 'Основное')}${field(`${p}-nm`, 'name', k === 'special' ? 'Название товара' : 'Название', c.name, { max: 60 })}${k === 'dtm' ? field(`${p}-s`, 'series', 'Серия', c.series, { max: 4 }) : ''}${k === 'special' ? spec(p, c.special) : params(k, p, c.values)}</fieldset>
<div class="mg-save" hidden><p data-n></p>${save(p, 'Сохранить')}<button class="btn sm" type="button" data-act="only" aria-pressed="false">Только изменённое</button><button class="btn txt sm" type="button" data-act="drop">Отменить правки</button>${msg}<div class="mc-cf" hidden></div></div></form>`;
};
W.chist = b => M.historyOf(b.dataset.id);
// В запрос идут только изменённые поля: соседние может править другой человек
const diffOf = (f, c) => {
  const e = f.elements, o = { id: c.id, rev: f.closest('article')._rev ?? c.rev }, k = c.kind, name = e.name.value.trim();
  if (name !== c.name) o.name = name; if (k === 'dtm' && e.series.value.trim().toUpperCase() !== c.series) o.series = e.series.value.trim().toUpperCase();
  for (const x of ['short', 'about']) if (changed(e[x])) o[x] = text(e[x].value, x === 'short'); if (changed(e.photos)) o.photos = photosOf(f).map(({ id, alt }) => ({ id, alt: (alt || '').trim() }));
  if (k === 'special') { if (fields(f).some(x => x.name.startsWith('s:') && changed(x))) o.special = readSpec(f, c.special); }
  else rowNames(k).forEach((_, i) => { const x = e[`v:${k}:${i}`]; if (x && changed(x)) (o.cells ??= {})[i] = x.value.trim() || '—'; });
  return o;
};
const text = (t, one) => (one ? t.replace(/\s+/g, ' ') : t.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n')).trim();
F.card = (f, force) => {
  const c = byId(f.dataset.id); if (!may() || !check(f, c.kind)) return; $('.mc-cf', f).hidden = true;
  act(f, async () => {
    await settled(f); const o = diffOf(f, c), n = f.elements.note?.value.trim(); if (Object.keys(o).length < 3) return 'Менять нечего';
    let r; try { r = await S.api('PATCH', '/admin/cards', { changes: [o], ...(n ? { note: n } : {}), ...(force === true ? { force: true } : {}) }); } catch (e) { const l = e.data?.conflicts, bad = e.data?.errors; if (l) clash(f, l); if (bad?.length) e.message = bad.slice(0, 3).map(x => `${M.X.table.label(c.id, x)}: ${x.text}`).join('. '); throw e; }
    f.closest('article')._rev = null; return r.proposal ? SENT : 'Карточка сохранена.' + PUB();
  });
};
const clash = (f, l) => { const el = $('.mc-cf', f), T = M.X.table; el.hidden = false; el.innerHTML = `<ul>${l.map(x => `<li><b>${esc(T.label(x.id, x))}</b>: ${esc(x.by?.name || 'другой сотрудник')} поставил «${esc(T.text(x.id, x, x.theirs)).slice(0, 200) || 'пусто'}»</li>`).join('')}</ul><div class="mg-row"><button class="btn sm" type="button" data-act="cforce">Сохранить моё поверх</button><button class="btn txt sm" type="button" data-act="ctake" data-f="${esc(l.map(x => x.row != null ? `v:${byId(x.id).kind}:${x.row}` : x.field).join())}">Оставить их вариант</button></div>`; };
W.cforce = b => F.card(b.closest('form'), true);
W.ctake = async b => { const f = b.closest('form'), a = f.closest('article'), names = b.dataset.f.split(','); for (const x of fields(f)) if (names.includes(x.name) || names.includes('special') && x.name.startsWith('s:')) x.value = x.defaultValue; a._rev = null; await M.load(); $('.mc-cf', $('form.mg-card', a)).hidden = true; toast('Взяли их вариант. Остальные ваши правки на месте.'); };
// Забрать предложение обратно в форму: зовёт раздел «Согласование». id = null: новая карточка
X0.fill = async (id, v) => {
  if (!l) { X.on = true; await X.load(); } const key = `cards/${id || 'new'}`; if (!id) from = { kind: v.kind, id: '' };
  let a = cards.get(key); if (!a) { a = document.createElement('article'); a.hidden = true; $('[data-sec=cards] .mg-d').append(a); cards.set(key, a); put(a, card(id || 'new')); } else if (!id) redo();
  const f = $('form.mg-card', a), k = f.dataset.id ? byId(f.dataset.id).kind : from.kind, set = (n, x) => { if (f.elements[n]) f.elements[n].value = x ?? ''; };
  for (const n of ['name', 'series', 'sku', 'short', 'about']) if (n in v) set(n, v[n]); if (v.photos) { const all = new Map([...(byId(id)?.photos || []), ...v.photos].map(x => [x.id, x])); set('photos', JSON.stringify(v.photos.map(x => ({ ...all.get(x.id), ...x })))); }
  for (const [i, x] of Object.entries(v.cells || {})) set(`v:${k}:${i}`, G().clean(x)); if (v.special) { const z = v.special; for (const n of ['title', 'name', 'badge', 'text', 'docs', 'icon']) set('s:' + n, z[n]); set('s:tags', (z.tags || []).join('\n')); set('s:c0', z.cert?.[0]); set('s:c1', z.cert?.[1]); }
  X.live(a);
};
W.revert = b => { const i = document.getElementById(b.dataset.to); if (i.tagName === 'SELECT') i.selectedIndex = Math.max(0, [...i.options].findIndex(o => o.defaultSelected)); else i.value = i.defaultValue; i.focus(); i.dispatchEvent(new Event('input', { bubbles: true })); };
W.drop = b => { const f = b.closest('form'), a = b.closest('article'); a._html = null; const h = card(f.dataset.id); a.innerHTML = ''; put(a, h); M.list('cards'); };
W.only = b => { const f = b.closest('form'), on = f.classList.toggle('mg-only'); b.setAttribute('aria-pressed', on); };

/* ---------- новая карточка ---------- */
const blank = () => {
  const k = from.kind, same = l.filter(c => c.kind === k), s = same.find(c => c.id === from.id), p = `cn-${k}-${s?.id || ''}`;
  return `<a class="mg-back" href="#cards">← Все карточки</a><header class="mg-h"><h2 tabindex="-1">Новая карточка</h2></header>${nav(k, p)}<form class="mg-b mg-card" data-form="create" novalidate>
${head(p, 'Основное')}<div class="mg-f1"><span id="cn-k">Что добавляем</span><div class="seg wrapx" role="group" aria-labelledby="cn-k">${Object.entries(KIND).map(([x, t]) => `<button type="button" data-act="kind" data-k="${x}" id="cn-${x}" aria-pressed="${x === k}">${t}</button>`).join('')}</div></div>
<div class="mg-f1"><label for="cn-from">Взять за образец</label><div><select id="cn-from" data-from><option value="">Пустая карточка</option>${same.map(c => `<option value="${c.id}"${c === s ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div></div>
<div class="mg-f1"><label for="cn-nm">Название</label><div><input id="cn-nm" name="name" maxlength="60" autocomplete="off" placeholder="${{ dtm: 'DTM MD', dta: 'DTA BAS v2', special: 'Название товара' }[k]}"></div></div><div class="mg-f1"><label for="cn-sku">SKU</label><div><input id="cn-sku" name="sku" maxlength="40" autocomplete="off"><p class="note">По нему идут цены, заказы и обмен с 1С. Потом изменить нельзя.</p></div></div>${k === 'dtm' ? '<div class="mg-f1"><label for="cn-s">Серия</label><div><input id="cn-s" name="series" maxlength="4" autocomplete="off"></div></div>' : ''}
${media(p, {})}${k === 'special' ? head(p, 'Тексты') + spec(p, s?.special) : params(k, p, s?.values || [])}
<div class="mg-row mc-go">${save('cn', 'Создать карточку')}${msg}</div><p class="note">${edit() ? 'Карточка сразу станет актуальной и появится в ценах. На сайте её увидят после публикации.' : 'Карточка появится, когда редактор примет предложение.'}</p></form>`;
};
const redo = () => { const a = cards.get('cards/new'); if (a) put(a, blank()); };
W.kind = b => { from = { kind: b.dataset.k, id: '' }; redo(); };
W.like = b => { const c = byId(b.dataset.id); from = { kind: c.kind, id: c.id }; redo(); };
W.create = () => { from = { kind: 'dtm', id: '' }; redo(); location.hash = '#cards/new'; };
F.create = f => {
  const k = from.kind; if (!check(f, k)) return; const g = n => f.elements[n]?.value.trim(), sku = g('sku') || slug(g('name')), series = (g('series') || letter(g('name'))).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]+$/i.test(sku)) { f.elements.sku.focus(); return say(f, 'SKU: латинские буквы, цифры и дефис', 'err'); }
  if (k === 'dtm' && !series) { f.elements.series.focus(); return say(f, 'Укажите серию, например M', 'err'); }
  act(f, async () => { await settled(f); const r = await S.api('POST', '/admin/cards', { kind: k, sku, name: g('name'), status: 'active', short: text(f.elements.short.value, true), about: text(f.elements.about.value), photos: photosOf(f).map(({ id, alt }) => ({ id, alt: (alt || '').trim() })), ...(f.elements.note?.value.trim() ? { note: f.elements.note.value.trim() } : {}), ...(k === 'dtm' ? { series, values: [LIFE.active, ...readValues(f, k).slice(1)] } : k === 'dta' ? { values: readValues(f, k) } : { special: readSpec(f, {}) }) }); cards.get('cards/new')?.remove(); cards.delete('cards/new'); if (r.proposal) { location.hash = '#review'; return SENT; } goSku = sku; return 'Карточка создана. Теперь укажите цену в разделе «Цены».'; });
};

/* ---------- Excel ---------- */
let file = null;
W.xlsx = async b => { const box = b.closest('[data-box]'); say(box, 'Готовим файл…', 'wait'); try { M.dl(await S.api('GET', '/admin/cards.xlsx', null, { blob: true }), `DuoTEC_Data_Standard_${new Date().toLocaleDateString('sv')}.xlsx`); say(box, ''); } catch (e) { if (!lost(e)) say(box, e.message, 'err'); } };
W.xlclose = () => { const el = $('.mg-xl'); el.hidden = true; el.innerHTML = ''; file = null; };
const dry = async x => {
  const el = $('.mg-xl'), close = '<button class="btn txt sm" type="button" data-act="xlclose">Закрыть</button>'; file = x; el.hidden = false; el.innerHTML = '<p>Проверяем файл…</p>'; let r;
  if (x.size > 10 << 20 || !/\.xlsx$/i.test(x.name)) r = { errors: ['Нужен файл .xlsx до 10 МБ'], changes: [], added: [], warnings: [] };
  else try { r = await S.api('POST', '/admin/cards/import?dry=1', x); } catch (e) { if (lost(e)) return; r = { errors: [e.message], changes: [], added: [], warnings: [] }; }
  if (file !== x) return; const n = new Set(r.changes.map(c => c.id)).size, k = n + r.added.length, ul = (a, c) => a.length ? `<ul class="${c}">${a.slice(0, 50).map(t => `<li>${esc(t)}</li>`).join('')}${a.length > 50 ? `<li>и ещё ${a.length - 50}</li>` : ''}</ul>` : '';
  el.innerHTML = `<h2>${esc(x.name)}</h2>${r.errors.length ? `<p class="mg-hl"><b>В файле ошибки, загрузить нельзя.</b> Исправьте их и выберите файл снова.</p>${ul(r.errors, 'mg-hl')}` : `<p><b>${!k ? 'Менять нечего: в файле то же, что в карточках.' : [n ? `Изменится: ${plural(n, 'карточка', 'карточки', 'карточек')}` : '', r.added.length ? `добавится: ${r.added.map(a => esc(a.name)).join(', ')}` : ''].filter(Boolean).join('; ')}</b></p>`}${ul(r.warnings, 'note')}
${r.changes.length ? `<div class="tw"><table class="mg-t mg-xt"><thead><tr><th>Модель</th><th>Параметр</th><th>Было</th><th>Станет</th></tr></thead><tbody>${r.changes.map((c, i) => `<tr><td>${r.changes[i - 1]?.id === c.id ? '' : `<b>${esc(c.name)}</b>`}</td><td>${esc(c.field)}</td><td class="mut">${esc(c.from)}</td><td>${esc(c.to)}</td></tr>`).join('')}</tbody></table></div>` : ''}<div class="mg-row" data-box>${k && !r.errors.length ? '<button class="btn pri sm" type="button" data-act="xlgo">Загрузить в карточки</button>' : ''}${close}${msg}</div>`;
};
W.xlgo = b => act(b.closest('[data-box]'), async () => { await S.api('POST', '/admin/cards/import', file); W.xlclose(); return 'Карточки обновлены.' + PUB(); });

/* ---------- раздел ---------- */
const X = Object.assign(X0, {
  on: false, all: () => l, card,
  shell: list => list('cards', 'Модель, SKU, параметр', `<div class="mg-ct"><div class="mg-pub" data-box></div><div class="mg-tools" data-box>${may() ? '<button class="btn sm" type="button" data-act="create">Новая карточка</button>' : ''}<button class="btn sm" type="button" data-act="xlsx">Скачать Excel</button>${edit() ? '<label class="btn sm mg-file"><input type="file" data-xl accept=".xlsx"><span>Загрузить Excel</span></label>' : ''}${msg}</div><div class="mg-pane mg-xl" hidden></div></div>`),
  async load() { try { const [a, b] = await Promise.all([S.api('GET', '/admin/cards'), may() ? S.api('GET', '/admin/proposals?state=open').catch(e => { if (e.status === 401) throw e; return { proposals: [] }; }) : { proposals: [] }]); C = a; props = b.proposals; l = ['dtm', 'dta', 'special'].flatMap(k => C[k].cards.map(c => ({ ...c, kind: k }))).map((c, i) => [c, i]).sort(([a, i], [b, j]) => rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : i - j).map(x => x[0]); err = ''; } catch (e) { if (e.status === 401 || e.status === 403) throw e; err = e.message; } },
  async open() { X.on = true; $('[data-sec=cards] .mg-list').innerHTML = '<p class="empty">Загружаем…</p>'; try { await X.load(); M.draw(); } catch (e) { lost(e); } },
  draw() {
    const p = M.D.publish; put($('.mg-pub'), strip());
    if (running && !p.running) toast(p.error ? 'Опубликовать не получилось' : 'Сайт опубликован'); running = p.running; clearTimeout(poll); if (running) poll = setTimeout(() => M.refresh(), 2000);
    if (!X.on) return;
    if (!l) { $('[data-sec=cards] .mg-list').innerHTML = `<p class="empty">${esc(err)}</p>`; return; }
    if (goSku) { const c = l.find(c => c.sku.toLowerCase() === goSku.toLowerCase()); goSku = ''; if (c) { history.replaceState(null, '', `#cards/${c.id}`); M.toTop(); } }
    M.options('cards'); $$('[id^=dl-]', $('[data-sec=cards]')).forEach(x => x.remove()); $('.mg-ct').insertAdjacentHTML('beforeend', lists('dtm') + lists('dta'));
  },
  text: c => [c.id, c.name, c.sku, c.short, c.about, ...(c.values || []), ...(c.special ? [c.special.title, c.special.name, c.special.text, ...(c.special.tags || [])] : [])],
  item: (c, cur, d) => `<a href="#cards/${c.id}"${cur ? ' aria-current="true"' : ''} class="mc-i"><span class="mc-th">${c.photos?.[0] ? `<img src="${esc(M.photo(c.photos[0]))}" alt="" loading="lazy">` : esc(c.name.split(' ')[1]?.slice(0, 4))}</span><b>${esc(c.name)}</b><span class="mg-i">${st(c.status, LIFE[c.status])}${d ? '<em>не сохранено</em>' : ''}</span></a>`,
  groups: (a, item) => a.map((c, i) => (catName(a[i - 1] || { kind: '-' }) !== catName(c) || !i ? `<h2>${catName(c)}</h2>` : '') + item(c)).join(''),
  live(el) {
    const f = $('.mg-card', el); if (!f) return; const k = f.dataset.id ? byId(f.dataset.id).kind : from.kind, e = f.elements;
    gallery(f); for (const n of ['short', 'about']) $(`[data-cnt=${n}]`, f).textContent = `${e[n].value.length} из ${e[n].maxLength}`; const ab = $('[data-about]', f), h = about(e.about.value) || '<p class="mut">Здесь появится текст.</p>'; if (ab._h !== h) { ab._h = h; ab.innerHTML = h; }
    if (f.dataset.form === 'create') { const n = e.name.value; e.sku.placeholder = slug(n); if (e.series) e.series.placeholder = letter(n); return; }
    const c = byId(f.dataset.id), ch = fields(f).filter(x => x.name !== 'note' && x.name !== 'ups' && changed(x)); $('.mg-save', f).hidden = !ch.length && !e.ups.value; $('[data-n]', f).textContent = `Изменено: ${plural(ch.length, 'поле', 'поля', 'полей')}`; if (!ch.length) { f.classList.remove('mg-only'); $('[data-act=only]', f).setAttribute('aria-pressed', false); }
    if (ch.length) el._rev ??= c.rev; else el._rev = null;
    for (const i of fields(f)) { const r = i.closest('.mg-f1'), w = r && $('.mg-was', r); if (!w || i.name === 'ups') continue; const c = changed(i); r.classList.toggle('mg-ed', c); w.hidden = !c; }
    const z = hero(k, f, c.name), hp = $('.mc-hp', el); if (hp._h !== z.photo) { hp._h = z.photo; hp.innerHTML = z.photo; } $('[data-short]', el).innerHTML = z.text; const ul = $('.mc-st', el); if (ul._h !== z.steps) { ul._h = z.steps; ul.innerHTML = z.steps; } setTimeout(spy);
  },
});
M.root.addEventListener('change', e => { if (e.target.matches('[data-xl]')) { const x = e.target.files[0]; if (x) dry(x); e.target.value = ''; } if (e.target.matches('[data-from]')) { from.id = e.target.value; redo(); } });
})();
