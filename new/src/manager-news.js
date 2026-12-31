/* Панель, раздел «Журнал обновлений»: записи на странице «О компании». Видны на сайте сразу, без публикации. Данные: /admin/news */
(() => {
const M = window.DTManager; if (!M) return;
const { S, $, $$, W, F, X, esc, msg, say, put, changed, fields, act, lost } = M, BOX = '[data-sec=news]', STATE = { live: ['ok', 'На сайте'], draft: ['', 'Черновик'] };
// Что подставить, стоит в квадратных скобках: пока они есть, запись на сайт не выйдет
const T = {
  fw: ['Прошивка', { tag: 'Прошивка', title: 'Прошивка [версия] для [модели]', text: 'Что нового: [список]. Обновить можно через DuoTEC HUB.', link: { label: 'Обновить через HUB', url: '/hub/' } }],
  model: ['Новая модель', { tag: 'Релиз', title: '[Название модели]', text: '[Чем отличается и для каких машин].', link: { label: 'Подробнее', url: '/catalog/[адрес страницы]/' } }],
  cert: ['Сертификат', { tag: 'Сертификат', title: '[Прибор] получил сертификат', text: '[Название документа]. Действует до [дата].', link: { label: 'Документация', url: 'https://docs.duotec.ru/' } }],
  story: ['Кейс клиента', { tag: 'Кейс', title: '[Задача клиента]', text: '[Кто и сколько машин]. Результат: [цифры за период].', link: null }],
};
const NEW = { tag: '', date: '', title: '', text: '', link: null, enabled: false }, today = () => new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric' }), HOLE = /\[[^\]]*\]/;
let list = null, err = '', seq = 0, base = { ...NEW }; const eds = new Map(), byId = id => list?.find(n => String(n.id) === id), at = () => location.hash.split('/')[0] === '#news', cur = () => location.hash.split('/')[1] || '', q = s => $(`${BOX} ${s}`);

const row = n => `<li class="mn-i" data-box><div class="mn-t"><a href="#news/${n.id}"><b>${esc(n.title)}</b></a>${n.text ? `<p>${esc(n.text)}</p>` : ''}<p class="mn-m"><span class="mg-st ${STATE[n.state][0]}">${STATE[n.state][1]}</span>${[n.tag, n.date || 'без даты'].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</p>${msg}</div><span></span>
<div class="mn-a"><button class="mn-sw" type="button" role="switch" aria-checked="${n.enabled}" aria-label="${esc(n.title)}: показывать на сайте" data-act="wtoggle" data-id="${n.id}" id="ws-${n.id}"><i></i>${n.enabled ? 'Показана' : 'Скрыта'}</button><button class="btn txt sm" type="button" data-act="wdel" data-id="${n.id}" id="wd-${n.id}">Удалить</button></div></li>`;
const isDirty = el => fields(el).some(changed) || !!el._dirty;
const paint = () => {
  const open = cur(); $(BOX).classList.toggle('open', !!open);
  if (!open) put(q('.mn-l'), !list ? `<p class="mg-none">${esc(err) || 'Загружаем…'}</p>` : list.length ? `<ul>${list.map(row).join('')}</ul>` : '<p class="mg-none">Записей пока нет. Пока журнал пуст, на сайте его блока тоже нет.</p>');
  for (const [k, el] of eds) { if (k !== open && !isDirty(el)) { el.remove(); eds.delete(k); } else el.hidden = k !== open; }
  if (!open || !list) return; const n = open === 'new' ? base : byId(open);
  if (!n) { location.hash = '#news'; return; } let el = eds.get(open); if (!el) { el = document.createElement('article'); q('.mn-e').append(el); eds.set(open, el); }
  put(el, editor(n, open)); live(el);
};
const editor = (n, k) => { const p = `nw-${k}`; return `<a class="mn-b" href="#news">← Все записи</a><header class="mg-h"><h2 tabindex="-1">${k === 'new' ? 'Новая запись' : esc(n.title)}</h2>${n.state ? `<span class="mg-st ${STATE[n.state][0]}">${STATE[n.state][1]}</span>` : ''}</header>
<div class="mn-2"><form data-form="news" data-k="${k}" novalidate>
<div class="mn-r"><div class="fld"><label for="${p}-g">Метка <small>необязательно</small></label><input id="${p}-g" name="tag" maxlength="24" autocomplete="off" list="nw-tags" placeholder="Прошивка" value="${esc(n.tag)}"></div><div class="fld"><label for="${p}-d">Дата <small>необязательно</small></label><input id="${p}-d" name="date" maxlength="10" autocomplete="off" placeholder="31.01.2026 или 2026" value="${esc(n.date)}"></div></div>
<div class="fld"><label for="${p}-t">Заголовок</label><input id="${p}-t" name="title" maxlength="90" autocomplete="off" value="${esc(n.title)}"><p class="note mc-hint"><span></span><span data-cnt="title"></span></p></div>
<div class="fld"><label for="${p}-x">Текст</label><textarea id="${p}-x" name="text" rows="4" maxlength="400">${esc(n.text)}</textarea><p class="note mc-hint"><span></span><span data-cnt="text"></span></p></div>
<div class="mn-r"><div class="fld"><label for="${p}-ll">Ссылка <small>необязательно</small></label><input id="${p}-ll" name="label" maxlength="40" autocomplete="off" placeholder="Подробнее" value="${esc(n.link?.label)}"></div><div class="fld"><label for="${p}-lu">Куда ведёт</label><input id="${p}-lu" name="url" maxlength="300" autocomplete="off" list="nw-to" placeholder="/catalog/ или https://…" value="${esc(n.link?.url)}"></div></div>
<p class="note">Самые новые записи стоят первыми, запись без даты ниже остальных.</p>
<div class="mg-row mn-go"><button class="btn pri sm" type="submit" id="${p}-ok" data-on="1">${n.enabled ? 'Сохранить' : 'Сохранить и показать'}</button><button class="btn sm" type="submit" id="${p}-no" data-on="0">${n.enabled ? 'Сохранить и скрыть' : 'Сохранить черновик'}</button>${msg}</div></form>
<section class="mn-p" aria-label="Как это увидят"><div class="mn-ph"><h3>Как это увидят</h3></div><div class="mn-v"></div></section></div>`; };
const read = f => { const e = f.elements, url = e.url.value.trim(), label = e.label.value.trim(); return { tag: e.tag.value.trim(), date: e.date.value.trim(), title: e.title.value.trim(), text: e.text.value.replace(/\s+/g, ' ').trim(), link: url || label ? { label, url } : null }; };
const live = el => {
  const f = $('form', el), n = read(f), h = n.title || n.text ? ['light', 'dark'].map(t => `<div class="mn-w ${t}"><div class="mw" inert>${window.DTNews.html([{ ...n, link: n.link?.label ? { label: n.link.label, url: '/' } : null }])}</div></div>`).join('') : '<p class="mn-0">Напишите заголовок и текст</p>', v = $('.mn-v', el);
  if (v._h !== h) { v._h = h; v.innerHTML = h; } for (const k of ['title', 'text']) $(`[data-cnt=${k}]`, f).textContent = `${f.elements[k].value.length} из ${f.elements[k].maxLength}`;
};
// Правила проверяет сервер, здесь ставим курсор в поле с ошибкой
const KEY = { link: 'url' };
F.news = f => {
  const k = f.dataset.k, on = f._on !== '0', body = { ...read(f), enabled: on };
  act(f.closest('article'), async () => {
    const old = byId(k);
    try { await (k === 'new' ? S.api('POST', '/admin/news', body) : S.api('PATCH', `/admin/news/${k}`, { rev: old.rev, ...body })); } catch (e) {
      if (e.status === 409) { await load(); e.message = 'Запись только что изменил другой сотрудник. Ваш текст на месте: проверьте и сохраните ещё раз.'; }
      const bad = Object.entries(e.data?.fields || e.fields || {})[0]; if (bad) { e.message = bad[1]; f.elements[KEY[bad[0]] || bad[0]]?.focus(); } throw e;
    }
    eds.get(k)?.remove(); eds.delete(k); await load(); history.replaceState(null, '', '#news'); paint(); M.toTop(); return on ? 'Запись на сайте' : 'Сохранено, на сайте записи нет';
  });
};
M.root.addEventListener('click', e => { const b = e.target.closest('[data-form=news] [type=submit]'); if (b) b.form._on = b.dataset.on; }, true);
M.root.addEventListener('input', e => { const el = e.target.closest(`${BOX} .mn-e article`); if (el) { live(el); say(el, ''); } });
W.wnew = b => { eds.get('new')?.remove(); eds.delete('new'); const o = T[b.dataset.k]?.[1]; base = { ...NEW, date: today(), ...o }; if (cur() === 'new') paint(); else location.hash = '#news/new'; setTimeout(() => { const n = eds.get('new'); if (n) n._dirty = !!o; }); };
W.wtoggle = b => { const n = byId(b.dataset.id), on = !n.enabled; if (on && HOLE.test([n.tag, n.title, n.text, n.link?.label, n.link?.url].join(' '))) { location.hash = `#news/${n.id}`; M.toast('Сначала замените подсказки в квадратных скобках'); return; } act(b.closest('[data-box]'), async () => { try { await S.api('PATCH', `/admin/news/${n.id}`, { rev: n.rev, enabled: on }); } catch (e) { if (e.status === 409) { await load(); return 'Запись только что изменил другой сотрудник. Проверьте её и повторите'; } throw e; } await load(); }, on ? 'Запись на сайте' : 'Запись убрана с сайта'); };
W.wdel = b => { if (!b._sure) { b._sure = 1; b.textContent = 'Точно удалить?'; b.classList.add('mt-er'); setTimeout(() => { b._sure = 0; b.textContent = 'Удалить'; b.classList.remove('mt-er'); }, 4000); return; } act(b.closest('[data-box]'), async () => { await S.api('DELETE', `/admin/news/${b.dataset.id}`); await load(); }, 'Запись удалена'); };

const load = async () => { const n = ++seq; try { const r = await S.api('GET', '/admin/news'); if (n !== seq) return; list = r.news; err = ''; } catch (e) { if (n !== seq) return; if (e.status === 401) { lost(e); return; } err = e.message; } if (at()) paint(); };
const enter = () => { if (!at() || !M.D || !$(BOX)) return; paint(); load(); };
addEventListener('hashchange', () => { enter(); if (at() && cur()) { scrollTo({ top: 0, behavior: 'instant' }); q('.mn-e article:not([hidden]) h2')?.focus({ preventScroll: true }); } });
X.news = { shell: () => `<section class="mn" data-sec="news" aria-label="Журнал обновлений" hidden><div class="mn-top"><p>Записи видны на странице <a href="../about/#journal" target="_blank" rel="noopener">«О компании»</a><span class="vh"> (в новой вкладке)</span>, на русской версии сразу. Первыми стоят три самые новые, остальные раскрываются по кнопке.</p><div class="mg-row"><button class="btn pri sm" type="button" data-act="wnew">Новая запись</button><span class="mut">или шаблон:</span>${Object.entries(T).map(([k, [t]]) => `<button class="btn sm" type="button" data-act="wnew" data-k="${k}">${t}</button>`).join('')}</div></div><div class="mn-l"></div><div class="mn-e"></div><datalist id="nw-tags">${['Релиз', 'Прошивка', 'Сертификат', 'Практика', 'Кейс', 'Сервис'].map(x => `<option value="${x}">`).join('')}</datalist><datalist id="nw-to">${['/catalog/', '/hub/', '/monitor/', '/can/', '/ecosystem/'].map(x => `<option value="${x}">`).join('')}</datalist></section>`, draw: enter, dirty: () => [...eds.values()].some(isDirty) };
})();
