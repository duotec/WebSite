/* Панель, раздел «Объявления»: полоса над шапкой, плашка в каталоге и сообщение в кабинете. Включаются сразу, без публикации сайта. Данные: /admin/notices */
(() => {
const M = window.DTManager, G = window.DTGrid; if (!M || !G) return;
const { S, $, $$, W, F, X, plural, esc, msg, say, put, changed, fields, act, lost } = M;
const PLACE = { top: 'Полоса над шапкой', catalog: 'В каталоге', account: 'В кабинете клиента' }, TONE = { promo: 'Акция', info: 'Новость', warn: 'Важно' }, WHO = { all: 'Всем', guests: 'Только гостям', clients: 'Всем клиентам', ...Object.fromEntries(Object.entries(S.TIERS).map(([k, t]) => [k, `Уровень «${t}»`])) }, RANK = { 0: 'Обычная', 10: 'Выше обычной', 20: 'Самая высокая' };
const STATE = { live: ['ok', 'Идёт'], planned: ['new', 'Запланировано'], draft: ['', 'Выключено'], ended: ['off', 'Закончилось'] };
// Всё, что нужно подставить, стоит в квадратных скобках: с ними объявление не запустить
const T = {
  sale: ['Акция со скидкой', { tone: 'promo', place: 'top', audience: 'all', title: '[Название акции]', text: 'Скидка [сколько] % на [какие товары] до [дата].', link: { label: 'Смотреть товары', url: '/catalog/' } }],
  fresh: ['Новинка', { tone: 'promo', place: 'catalog', audience: 'all', title: '[Название модели] уже в продаже', text: '[Одна фраза: чем она полезна].', link: { label: 'Подробнее', url: '/catalog/[адрес страницы]/' } }],
  days: ['График в праздники', { tone: 'info', place: 'top', audience: 'all', title: 'График работы в праздники', text: 'Не работаем с [дата] по [дата]. Заказы принимаем, ответим [дата].', link: null }],
  tech: ['Технические работы', { tone: 'warn', place: 'account', audience: 'clients', title: 'Технические работы [дата]', text: 'С [время] до [время] по Москве кабинет может не открываться. Заказы сохранятся.', link: null }],
  web: ['Вебинар', { tone: 'info', place: 'account', audience: 'clients', title: 'Вебинар: [тема]', text: '[Дата] в [время] по Москве. Участие [условия].', link: { label: 'Записаться', url: 'https://[адрес регистрации]' } }],
};
const NEW = { title: '', text: '', link: null, place: 'top', tone: 'promo', audience: 'all', from: null, to: null, enabled: false, closable: true, sort: 0 };
let list = null, err = '', seq = 0, base = { ...NEW }, wide = true; const eds = new Map(), byId = id => list?.find(n => String(n.id) === id), at = () => location.hash.split('/')[0] === '#notices', cur = () => location.hash.split('/')[1] || '';
const msk = iso => new Date(iso).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), ends = n => n.from && n.to ? `${msk(n.from)} – ${msk(n.to)}` : n.from ? `с ${msk(n.from)}` : n.to ? `до ${msk(n.to)}` : 'без срока';

/* ---------- список ---------- */
const row = n => `<li class="mn-i${n.state === 'ended' ? ' off' : ''}" data-box><div class="mn-t"><a href="#notices/${n.id}"><b>${esc(n.title || 'Без заголовка')}</b></a>${n.text ? `<p>${esc(n.text)}</p>` : ''}<p class="mn-m"><span class="mg-st ${STATE[n.state]?.[0] || ''}">${STATE[n.state]?.[1] || ''}</span><span>${PLACE[n.place]}</span><span>${esc(WHO[n.audience] || n.audience)}</span><span>${ends(n)}</span></p>${msg}</div>
<p class="mn-n"><b>${(n.views || 0).toLocaleString('ru-RU')}</b> ${plural(n.views || 0, 'показ', 'показа', 'показов').split('\u00a0')[1]}${n.link ? `<br> <b>${(n.clicks || 0).toLocaleString('ru-RU')}</b> ${plural(n.clicks || 0, 'переход', 'перехода', 'переходов').split('\u00a0')[1]}` : ''}</p>
<div class="mn-a"><button class="mn-sw" type="button" role="switch" aria-checked="${!!n.enabled}" aria-label="${esc(n.title)}: показывать" data-act="ntoggle" data-id="${n.id}" id="ns-${n.id}"><i></i>${n.enabled ? 'Включено' : 'Выключено'}</button><button class="btn txt sm" type="button" data-act="ncopy" data-id="${n.id}" id="nc-${n.id}">Копия</button><button class="btn txt sm" type="button" data-act="ndel" data-id="${n.id}" id="nd-${n.id}">Удалить</button></div></li>`;
const ORDER = ['live', 'planned', 'draft', 'ended'], paint = () => {
  const open = cur(); $('.mn').classList.toggle('open', !!open);
  if (!open) put($('.mn-l'), !list ? `<p class="mg-none">${esc(err) || 'Загружаем…'}</p>` : list.length ? `<ul>${[...list].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (b.sort || 0) - (a.sort || 0) || String(b.updated_at).localeCompare(String(a.updated_at))).map(row).join('')}</ul>` : '<p class="mg-none">Объявлений пока нет. Начните с шаблона или с пустого.</p>');
  for (const [k, el] of eds) { if (k !== open && !isDirty(el)) { el.remove(); eds.delete(k); } else el.hidden = k !== open; }
  if (!open || !list) return; const n = open === 'new' ? base : byId(open);
  if (!n) { location.hash = '#notices'; return; } let el = eds.get(open); if (!el) { el = document.createElement('article'); $('.mn-e').append(el); eds.set(open, el); }
  put(el, editor(n, open)); live(el);
};

/* ---------- редактор ---------- */
const isDirty = el => fields(el).some(changed) || !!el._dirty;
const opts = (o, v) => Object.entries(v in o ? o : { ...o, [v]: v }).map(([k, t]) => `<option value="${esc(k)}"${k === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join(''), chips = (name, o, v, p) => Object.entries(o).map(([k, t]) => `<label><input type="radio" name="${name}" value="${k}" id="${p}-${name}-${k}"${k === v ? ' checked' : ''}><span>${t}</span></label>`).join('');
const editor = (n, k) => { const p = `nt-${k}`; return `<a class="mn-b" href="#notices">← Все объявления</a><header class="mg-h"><h2 tabindex="-1">${k === 'new' ? 'Новое объявление' : esc(n.title || 'Без заголовка')}</h2>${n.state ? `<span class="mg-st ${STATE[n.state][0]}">${STATE[n.state][1]}</span>` : ''}</header>
<div class="mn-2"><form data-form="notice" data-k="${k}" novalidate>
<fieldset class="mg-chips"><legend>Где показать</legend>${chips('place', PLACE, n.place, p)}</fieldset><fieldset class="mg-chips"><legend>Характер</legend>${chips('tone', TONE, n.tone, p)}</fieldset>
<div class="fld"><label for="${p}-t">Заголовок</label><input id="${p}-t" name="title" maxlength="80" autocomplete="off" value="${esc(n.title)}"><p class="note mc-hint"><span></span><span data-cnt="title"></span></p></div>
<div class="fld"><label for="${p}-x">Текст</label><textarea id="${p}-x" name="text" rows="3" maxlength="200">${esc(n.text)}</textarea><p class="note mc-hint"><span></span><span data-cnt="text"></span></p></div>
<div class="mn-r"><div class="fld"><label for="${p}-ll">Кнопка <small>необязательно</small></label><input id="${p}-ll" name="label" maxlength="40" autocomplete="off" placeholder="Подробнее" value="${esc(n.link?.label)}"></div><div class="fld"><label for="${p}-lu">Куда ведёт</label><input id="${p}-lu" name="url" maxlength="300" autocomplete="off" list="mn-to" placeholder="/catalog/ или https://…" value="${esc(n.link?.url)}"></div></div>
<div class="mn-r"><div class="fld"><label for="${p}-a">Кому</label><select id="${p}-a" name="audience">${opts(WHO, n.audience)}</select></div><div class="fld"><label for="${p}-s">Важность</label><select id="${p}-s" name="sort">${opts(RANK, n.sort || 0)}</select></div></div>
<div class="mn-r"><div class="fld"><label for="${p}-f">Начало, по Москве</label><input id="${p}-f" name="from" type="datetime-local" value="${G.msk(n.from)}"></div><div class="fld"><label for="${p}-e">Конец, по Москве</label><input id="${p}-e" name="to" type="datetime-local" value="${G.msk(n.to)}"></div></div>
<label class="mt-ck"><input type="checkbox" name="closable" id="${p}-c"${n.closable ? ' checked' : ''}> Посетитель может закрыть</label><p class="note" data-hint></p>
<div class="mg-row mn-go"><button class="btn pri sm" type="submit" id="${p}-ok" data-on="${n.enabled ? '' : 1}">${n.enabled ? 'Сохранить' : 'Сохранить и включить'}</button><button class="btn sm" type="submit" id="${p}-no" data-on="0">${n.enabled ? 'Сохранить и выключить' : 'Сохранить без показа'}</button>${msg}</div></form>
<section class="mn-p" aria-label="Как это увидят"><div class="mn-ph"><h3>Как это увидят</h3><div class="seg" role="group" aria-label="Ширина экрана"><button type="button" data-act="nwide" data-w="1" aria-pressed="${wide}">Компьютер</button><button type="button" data-act="nwide" data-w="" aria-pressed="${!wide}">Телефон</button></div></div><div class="mn-v"></div></section></div>`; };
const read = f => { const e = f.elements, u = e.url.value.trim(), t = e.label.value.trim(); return { title: e.title.value.trim(), text: e.text.value.replace(/\s+/g, ' ').trim(), link: u || t ? { label: t, url: u } : null, place: e.place.value, tone: e.tone.value, audience: e.audience.value, from: G.utc(e.from.value), to: G.utc(e.to.value), closable: e.closable.checked, sort: +e.sort.value }; };
const X1 = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const strip = n => { const top = n.place === 'top', k = n.link?.label ? ` <span class="mn-k">${esc(n.link.label)}</span>` : ''; return `<div class="mn-s ${top ? 'mn-bar' : 'mn-box'} is-${n.tone}"><p>${n.title ? `<b>${esc(n.title)}</b> ` : ''}${esc(n.text)}${!n.title && !n.text ? '<span>Напишите заголовок или текст</span>' : ''}${top ? k : ''}</p>${top ? '' : k}${n.closable ? `<span class="mn-x">${X1}</span>` : ''}</div>`; };
const page = n => { const bar = '<div class="mn-hd"><i></i><span></span><span></span><span></span></div>', lines = '<div class="mn-ln"><i></i><i></i></div>'; return n.place === 'top' ? strip(n) + bar + lines : bar + (n.place === 'account' ? '<div class="mn-ln"><i></i></div>' : '') + strip(n) + lines; };
const live = el => {
  const f = $('form', el), n = read(f), h = ['light', 'dark'].map(t => `<div class="mn-w ${t}" role="img" aria-label="${t === 'dark' ? 'Тёмная' : 'Светлая'} тема: ${esc(`${n.title} ${n.text}`)}">${page(n)}</div>`).join(''), v = $('.mn-v', el);
  v.classList.toggle('phone', !wide); if (v._h !== h) { v._h = h; v.innerHTML = h; } for (const k of ['title', 'text']) $(`[data-cnt=${k}]`, f).textContent = `${f.elements[k].value.length} из ${f.elements[k].maxLength}`;
  const now = new Date().toISOString(), rival = n.place === 'top' && list?.find(x => x.state === 'live' && x.place === 'top' && String(x.id) !== f.dataset.k);
  $('[data-hint]', f).textContent = [n.to && n.to < now ? 'Срок уже прошёл: объявление не покажется.' : n.from && n.from > now ? `Появится само ${msk(n.from)}${n.to ? `, уберётся ${msk(n.to)}` : ''} по Москве.` : n.to ? `Появится сразу после включения, уберётся ${msk(n.to)} по Москве.` : 'Появится сразу после включения и будет висеть, пока не выключите.', rival ? `Над шапкой уже идёт «${rival.title}». Посетитель увидит одно: то, что важнее, а при равной важности то, что новее.` : ''].filter(Boolean).join(' ');
};
const check = (f, n, on) => {
  const bad = (k, t) => { f.elements[k].focus(); say(f, t, 'err'); return false; };
  if (!n.title && !n.text) return bad('title', 'Напишите заголовок или текст'); if (n.link && !n.link.label) return bad('label', 'Напишите текст кнопки'); if (n.link && !n.link.url) return bad('url', 'Укажите, куда ведёт кнопка');
  if (n.from && n.to && n.to <= n.from) return bad('to', 'Конец должен быть позже начала'); const hole = ['title', 'text', 'label', 'url'].find(k => /\[[^\]]*\]/.test(f.elements[k].value));
  if (on && hole) return bad(hole, 'Замените подсказки в квадратных скобках'); if (n.link && !(hole === 'url') && !/^(https:\/\/[^\s"'<>\\]+\.[^\s"'<>\\]+|\/(?![\/\\])[^\s"'<>\\]*)$/.test(n.link.url)) return bad('url', 'Ссылка: https://… или страница сайта, например /catalog/');
  if (on && n.to && n.to < new Date().toISOString()) return bad('to', 'Этот срок уже прошёл'); return true;
};
F.notice = f => {
  const k = f.dataset.k, on = f._on !== '0', n = read(f); if (!check(f, n, on)) return;
  // коробка: статья целиком, форму внутри load() перерисует, и сообщение об ошибке пропало бы вместе с ней
  act(f.closest('article'), async () => {
    const old = byId(k), body = { ...n, enabled: on }; let r;
    // rev: чужую правку не затираем молча. Набранное остаётся в полях, «Сохранить» ещё раз запишет поверх
    try { r = await (k === 'new' ? S.api('POST', '/admin/notices', body) : S.api('PATCH', `/admin/notices/${k}`, { rev: old.rev, ...body })); } catch (e) { if (e.status === 409) { await load(); e.message = 'Объявление только что изменил другой сотрудник. Ваш текст на месте: проверьте и сохраните ещё раз.'; } throw e; }
    const el = eds.get(k); el?.remove(); eds.delete(k); await load(); history.replaceState(null, '', '#notices'); paint(); return on ? n.from && n.from > new Date().toISOString() ? 'Запланировано' : 'Объявление на сайте' : r && 'Сохранено, на сайте его нет';
  });
};
M.root.addEventListener('click', e => { const b = e.target.closest('[data-form=notice] [type=submit]'); if (b) b.form._on = b.dataset.on; }, true);
M.root.addEventListener('input', e => { const el = e.target.closest('.mn-e article'); if (el) { live(el); say(el, ''); } });
W.nwide = b => { wide = !!b.dataset.w; const el = b.closest('article'); $$('[data-act=nwide]', el).forEach(x => x.setAttribute('aria-pressed', !!x.dataset.w === wide)); live(el); };
const start = o => { const el = eds.get('new'); el?.remove(); eds.delete('new'); base = { ...NEW, ...o, enabled: false, from: null, to: null, id: undefined, state: undefined }; if (cur() === 'new') paint(); else location.hash = '#notices/new'; const a = () => { const n = eds.get('new'); if (n) n._dirty = !!o; }; setTimeout(a); };
W.nnew = b => start(T[b.dataset.k]?.[1]); W.ncopy = b => { const n = byId(b.dataset.id); start({ ...n, title: n.title }); };
W.ntoggle = b => { const n = byId(b.dataset.id), on = !n.enabled; if (on && (n.state === 'ended' || n.to && n.to < new Date().toISOString() || /\[[^\]]*\]/.test(n.title + n.text + (n.link?.label || '') + (n.link?.url || '')))) { location.hash = `#notices/${n.id}`; M.toast(n.to && n.to < new Date().toISOString() ? 'Срок прошёл. Поставьте новый и включите.' : 'Сначала замените подсказки в квадратных скобках'); return; } act(b.closest('[data-box]'), async () => { try { await S.api('PATCH', `/admin/notices/${n.id}`, { rev: n.rev, enabled: on }); } catch (e) { if (e.status === 409) { await load(); return 'Объявление только что изменил другой сотрудник. Проверьте его и повторите'; } throw e; } await load(); }, on ? 'Объявление включено' : 'Объявление убрано с сайта'); };
W.ndel = b => { if (!b._sure) { b._sure = 1; b.textContent = 'Точно удалить?'; b.classList.add('mt-er'); setTimeout(() => { b._sure = 0; b.textContent = 'Удалить'; b.classList.remove('mt-er'); }, 4000); return; } act(b.closest('[data-box]'), async () => { await S.api('DELETE', `/admin/notices/${b.dataset.id}`); await load(); }, 'Объявление удалено'); };

/* ---------- раздел ---------- */
const load = async () => { const n = ++seq; try { const r = await S.api('GET', '/admin/notices'); if (n !== seq) return; list = r.notices; err = ''; } catch (e) { if (n !== seq) return; if (e.status === 401) { lost(e); return; } err = e.message; } if (at()) paint(); };
const enter = () => { if (!at() || !M.D || !$('.mn')) return; paint(); load(); };
addEventListener('hashchange', () => { enter(); if (at() && cur()) { scrollTo({ top: 0, behavior: 'instant' }); $('.mn-e article:not([hidden]) h2')?.focus({ preventScroll: true }); } });
X.notices = { shell: () => `<section class="mn" data-sec="notices" aria-label="Объявления" hidden><div class="mn-top"><p>Объявления появляются на сайте сразу, публиковать сайт не нужно.</p><div class="mg-row"><button class="btn pri sm" type="button" data-act="nnew">Новое объявление</button><span class="mut">или шаблон:</span>${Object.entries(T).map(([k, [t]]) => `<button class="btn sm" type="button" data-act="nnew" data-k="${k}">${t}</button>`).join('')}</div></div><div class="mn-l"></div><div class="mn-e"></div><datalist id="mn-to">${['/catalog/', '/kit/', '/partners/', '/account/', '/payback/'].map(x => `<option value="${x}">`).join('')}</datalist></section>`, draw: enter, dirty: () => [...eds.values()].some(isDirty) };
})();
