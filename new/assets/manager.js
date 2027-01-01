/* Панель менеджера: вход, каркас, компании и заказы. Цены: manager-prices.js, карточки товаров: manager-cards.js.
   Компании, заказы и цены приходят одним запросом GET /admin/state */
(() => {
const root = document.getElementById('manager'), S = window.DTShop; if (!root || !S) return;
const { esc, money, STATUS, TIERS } = S;
const $ = (s, r = root) => r.querySelector(s), $$ = (s, r = root) => [...r.querySelectorAll(s)];
const wide = matchMedia('(min-width:1001px)'), TITLE = document.title;
const CO = { pending: 'На проверке', approved: 'Доступ открыт', blocked: 'Доступ закрыт' };
const DOT = { pending: 'new', approved: 'ok', blocked: 'off', new: 'new', processing: 'new', invoiced: 'mid', paid: 'new', assembling: 'new', shipped: 'ok', cancelled: 'off', active: 'ok', support: 'mid', archive: 'off' };
const TODO = ['new', 'processing', 'paid', 'assembling'];   // в счёте ждём клиента, остальное за менеджером
const REQ = [['kpp', 'КПП'], ['ogrn', 'ОГРН'], ['legal_address', 'Юридический адрес'], ['bank', 'Банк'], ['bik', 'БИК'], ['account', 'Расчётный счёт'], ['corr_account', 'Корр. счёт']];

/* ---------- мелочи ---------- */
const plural = (n, a, b, c) => `${n}\u00a0${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const when = s => { const d = new Date(s); return d.toLocaleString('ru-RU', { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }), hour: '2-digit', minute: '2-digit' }); };
// «1 234,5» → 123450 копеек, пусто → null, ошибка → NaN. Больше двух знаков после запятой не угадываем
const rub = v => { const s = String(v).replace(/\s|₽|руб\.?$|р\.?$/gi, ''), m = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(s), k = m ? m[1] * 100 + +(m[2] || '').padEnd(2, '0') : 0; return s ? k || NaN : null; };
const fmt = k => k === null || k === undefined ? '' : money(k).slice(0, -2);
const sum = k => k === null ? 'сумму уточнит менеджер' : money(k);
const partner = (p, d) => d > 0 && p.price_base ? Math.max(1, Math.round(p.price_base * (100 - d) / 100)) : d > 0 ? null : p.effective.partner;   // как priceFor в server/app.mjs
const pct = v => { const n = +String(v).replace(/[\s%]/g, '').replace(',', '.'); return n >= 0 && n < 100 ? n : NaN; };
const st = (k, t) => `<span class="mg-st ${DOT[k] || k}">${t}</span>`;
const copy = (text, what) => `<button class="mg-cp" type="button" data-copy="${esc(text)}" aria-label="Скопировать: ${what}" title="Скопировать"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/></svg></button>`;
const row = (t, v, cp) => `<div><dt>${t}</dt><dd>${v}${cp ? copy(cp, t) : ''}</dd></div>`;
const people = l => l.map(u => `<div class="mg-who"><dt>${esc(u.name)}</dt><dd><a href="tel:${esc(u.phone.replace(/[^\d+]/g, ''))}">${esc(u.phone)}</a> <a href="mailto:${esc(u.email)}">${esc(u.email)}</a></dd></div>`).join('');
const msg = '<p class="f-msg" role="status"></p>';
const say = (box, text, c = '') => { const m = $('.f-msg', box); if (m) { m.className = 'f-msg ' + c; m.textContent = text; } };
let toastT; const toast = text => { const t = $('.mg-toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 5000); };

/* ---------- перерисовка, которая не трогает набранное ---------- */
const fields = el => $$('input,select,textarea', el);
const changed = f => f.type === 'file' ? !!f.files.length : /radio|checkbox/.test(f.type) ? f.checked !== f.defaultChecked : f.tagName === 'SELECT' ? f.selectedIndex !== Math.max(0, [...f.options].findIndex(o => o.defaultSelected))
  : 'rub' in f.dataset ? rub(f.value) !== rub(f.defaultValue) : f.value !== f.defaultValue;
const dirty = el => !!el && fields(el).some(changed);
const keyOf = f => f.name + (f.type === 'radio' ? '=' + f.value : '');
// saved: форма, которую только что сохранили, её поля берём с сервера
const put = (el, html, saved) => {
  if (!el.contains(saved || null)) saved = null; if (el._html === html && !saved) return;
  const old = fields(el).filter(f => changed(f) && !saved?.contains(f)), folds = $$('[data-fold]', el), a = document.activeElement, had = el.contains(a), id = had && a.id, pos = had && a.selectionStart;
  el._html = html; el.innerHTML = html;
  const now = new Map(fields(el).map(f => [keyOf(f), f]));
  for (const f of old) { const n = now.get(keyOf(f)); if (!n) continue; if (f.type === 'file') n.files = f.files; else if (/radio|checkbox/.test(f.type)) { if (f.checked || f.type === 'checkbox') n.checked = f.checked; } else n.value = f.value; }
  for (const f of folds) { const n = $(`[data-fold="${f.dataset.fold}"]`, el); if (!n) continue; if (n.tagName === 'DETAILS') n.open = f.open; else if (!saved) n.hidden = f.hidden; }
  live(el);
  if (had) { const n = id && document.getElementById(id) || $('h2', el); n?.focus({ preventScroll: true }); if (typeof pos === 'number' && n?.setSelectionRange) try { n.setSelectionRange(pos, pos); } catch {} }
};

/* ---------- данные ---------- */
let D = null, seq = 0, at = 0, busy = false, rights = '';
const can = p => !!D?.me.can.includes(p);
const X = {};   // разделы из соседних файлов: X[раздел] = { shell, draw, dirty, live, … }
const load = async saved => {
  const n = ++seq, d = await S.api('GET', '/admin/state').catch(e => { e.out = true; throw e; }); if (n !== seq) return;
  D = d; at = Date.now(); const c = D.me.can.join(); if (c !== rights) { rights = c; allow(); $('.mg-p')?.remove(); cards.clear(); X.cards.on = false; } if (!$('.mg-tabs')) shell(); if (X.cards.on) await X.cards.load(); if (n === seq) draw(saved);
};
// Действие: сообщение об ошибке остаётся рядом с кнопкой, успех виден внизу экрана
const act = async (box, fn, done) => {
  if (busy) return; busy = true;
  const b = $$('button', box); b.forEach(x => x.setAttribute('aria-disabled', true)); say(box, 'Сохраняем…', 'wait');
  try {
    const text = await fn(box); say(box, '');
    try { await load(box); } catch (e) { if (!lost(e)) toast('Сохранено, но список обновить не удалось'); return; }
    toast(typeof text === 'string' ? text : done);
  } catch (e) { if (lost(e)) say(box, ''); else { if (e.partial) await load().catch(() => {});
    // Сервер назвал поле: ставим туда курсор и говорим, что исправить
    const [k, why] = Object.entries(e.fields || {})[0] || [], i = k && $(`[name="${k}"],[name="s:${k}"]`, box); i?.focus(); say(box, i && i.labels?.[0] ? `${i.labels[0].textContent}: ${why}` : e.message, 'err');
    const to = { seller: 'integrations/seller', edo: 'integrations/edo' }[e.need]; if (to && SEC.integrations) $('.f-msg', box)?.insertAdjacentHTML('beforeend', ` <a href="#${to}">Открыть настройки</a>`); } }
  finally { busy = false; b.forEach(x => x.removeAttribute('aria-disabled')); }
};
const lost = e => { if (e.status !== 401 && !(e.status === 403 && (e.out || !D))) return false;   // 403 на одно действие: просто нет права, из панели не выгоняем
  e.status === 401 ? gate('Время входа истекло. Войдите ещё раз, несохранённое останется на месте.') : foreign(); return true; };
const refresh = async () => { const u = $('.mg-upd span:not(.mg-me)'); try { await load(); } catch (e) { if (!lost(e) && u) u.textContent = `Нет связи, данные на ${clock()}`; } };
const clock = () => new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

const dl = (blob, name) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10e3); };

/* ---------- вход ---------- */
const panel = v => { const p = $('.mg-p'), g = $('.mg-gate'); if (p) p.hidden = !v; if (g) g.hidden = v; };
const door = html => { let g = $('.mg-gate'); if (!g) { if (!$('.mg-p')) root.innerHTML = ''; root.append(g = Object.assign(document.createElement('div'), { className: 'mg-gate' })); } g.innerHTML = html; panel(false); return g; };
const gate = (note = '') => {
  if (S.demo) note ||= 'Это демо, писем нет. Войдите сразу или введите manager@demo.ru и любые 6 цифр.';
  const g = door(`<form class="form" novalidate><p class="wide">${note || 'Введите рабочую почту, пришлём код для входа.'}</p><div class="fld wide"><label for="mg-e">Почта</label><input id="mg-e" type="email" autocomplete="email" required></div><div class="wide f-end">${S.demo ? '<button class="btn pri" type="button">Войти без письма</button>' : ''}<button class="btn${S.demo ? '' : ' pri'}" type="submit">Получить код</button>${msg}</div></form>`), f = $('form', g);
  if (S.demo) $('[type=button]', f).onclick = () => S.enter('manager@demo.ru');
  $('input', f).focus({ preventScroll: true });
  f.onsubmit = async e => { e.preventDefault(); const email = $('input', f).value.trim(); if (busy) return; busy = true; say(f, 'Отправляем…', 'wait'); try { await S.api('POST', '/login', { login: email }); code(email); } catch (x) { say(f, x.message, 'err'); $('input', f).focus(); } finally { busy = false; } };
};
const code = email => {
  const g = door(`<form class="form" novalidate><p class="wide">${S.demo ? 'Это демо, писем нет: введите любые 6 цифр.' : `Если почта <b>${esc(email)}</b> есть в списке, на неё придёт код из 6 цифр. Он действует 10 минут.`}</p><div class="fld wide"><label for="mg-c">Код из письма</label><input id="mg-c" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></div><div class="wide f-end"><button class="btn pri" type="submit">Войти</button><button class="btn txt" type="button">Другая почта или новый код</button>${msg}</div></form>`), f = $('form', g), i = $('input', f);
  i.focus({ preventScroll: true }); $('[type=button]', f).onclick = () => gate();
  i.oninput = () => { i.value = i.value.replace(/\D/g, ''); if (i.value.length === 6) f.requestSubmit(); };
  f.onsubmit = async e => {
    e.preventDefault(); if (busy) return; if (i.value.length < 6) return say(f, 'Введите 6 цифр из письма', 'err'); busy = true; say(f, 'Проверяем…', 'wait');
    try { S.token = (await S.api('POST', '/code', { login: email, code: i.value })).token; await load(); panel(true); S.reload(); } catch (x) { if (x.status === 403) foreign(); else { say(f, x.message, 'err'); i.select(); } } finally { busy = false; }
  };
};
const foreign = () => { const g = door(`<p class="lead">Это раздел для сотрудников DuoTEC. Ваши цены и заказы лежат в личном кабинете.</p><div class="acts"><a class="btn pri" href="../account/">Открыть личный кабинет</a><button class="btn" type="button">Войти с другой почтой</button></div>`); $('button', g).onclick = logout; };
const logout = async () => { try { await S.api('POST', '/logout'); } catch {} S.token = null; S.who(''); D = null; rights = ''; cards.clear(); root.innerHTML = ''; document.title = TITLE; gate('Вы вышли. Чтобы вернуться, введите рабочую почту.'); };

/* ---------- каркас и навигация ---------- */
// Раздел: название и право, без которого его не видно. Права проверяет сервер, здесь только вид
const GROUPS = {
  'Продажи': { home: ['Обзор', 'shop'], companies: ['Компании', 'shop'], orders: ['Заказы', 'shop'], products: ['Цены', 'prices'], log: ['Журнал', 'shop'] },
  'Сайт': { cards: ['Карточки', 'cards.read'], table: ['Характеристики', 'cards.read'], review: ['Согласование', 'cards.read'], notices: ['Объявления', 'notices'], news: ['Журнал обновлений', 'notices'] },
  'Настройки': { staff: ['Доступ', 'staff'], integrations: ['Интеграции', 'integrations'] },
};
const SEC = {}, cards = new Map();
const allow = () => { for (const k in SEC) delete SEC[k]; for (const g of Object.values(GROUPS)) for (const [k, [t, p]] of Object.entries(g)) if (can(p)) SEC[k] = t; };
const at0 = () => { const [s, id] = location.hash.slice(1).split('/'); return { sec: SEC[s] ? s : Object.keys(SEC)[0], id: id && s === 'cards' ? id : +id || null }; };
const shell = () => {
  const list = (s, ph, top = '') => `<section class="mg-2" data-sec="${s}" aria-label="${SEC[s]}">${top}<div class="mg-l"><div class="mg-f"><input type="search" data-q aria-label="Поиск" placeholder="${ph}"><select data-flt aria-label="Показать"></select></div><div class="mg-list"></div></div><div class="mg-d"></div></section>`;
  shown = ''; const p = Object.assign(document.createElement('div'), { className: 'mg-p' });
  p.innerHTML = `<div class="mg-bar"><nav class="mg-tabs" aria-label="Разделы панели">${Object.entries(GROUPS).map(([g, l], i) => [g, Object.keys(l).filter(k => SEC[k]), i]).filter(x => x[1].length).map(([g, l, i]) => `<div role="group" aria-labelledby="mg-g${i}"><span id="mg-g${i}">${g}</span>${l.map(k => `<a href="#${k}">${SEC[k]}<b hidden></b></a>`).join('')}</div>`).join('')}</nav><div class="mg-go"><label class="vh" for="mg-go">Раздел панели</label><select id="mg-go" data-go>${Object.entries(GROUPS).map(([g, l]) => { const o = Object.keys(l).filter(k => SEC[k]).map(k => `<option value="${k}">${SEC[k]}</option>`).join(''); return o && `<optgroup label="${g}">${o}</optgroup>`; }).join('')}</select></div><div class="mg-upd"><span class="mg-me" title="${esc(D.me.email)}">${esc(D.me.name || D.me.email)}</span><span></span><button type="button" data-act="reload">Обновить</button><button type="button" data-act="logout">Выйти</button></div></div><div class="mg-warn"></div>
${Object.keys(SEC).map(k => k === 'companies' ? list(k, 'Название, ИНН, город, почта, ID') : k === 'orders' ? list(k, 'Номер, компания, ИНН, SKU, трек') : X[k].shell(list)).join('')}
<p class="mg-toast" role="status"></p>`;
  if (!$('.mg-gate')) root.innerHTML = '';
  root.append(p); panel(true);
};
const draw = saved => {
  const n = { companies: D.companies.filter(c => c.status === 'pending').length, orders: D.orders.filter(o => TODO.includes(o.status)).length, products: can('prices') ? D.products.filter(p => p.active && p.effective.base === null).length : 0, cards: can('publish') && D.publish.enabled && D.publish.dirty ? '•' : 0, review: D.proposals };
  const T = { products: ['Без цены', 'без цены'], cards: ['Есть неопубликованные изменения', 'есть неопубликованные изменения'], review: ['Ждут решения', 'ждут решения'] };
  $$('.mg-tabs a').forEach(a => { const k = a.hash.slice(1), b = $('b', a); b.hidden = !n[k]; b.innerHTML = `${n[k]}<span class="vh"> ${T[k]?.[1] || 'ждут действия'}</span>`; b.title = T[k]?.[0] || 'Ждут действия'; });
  $$('[data-go] option').forEach(o => { const k = o.value; o.textContent = SEC[k] + (typeof n[k] === 'number' && n[k] ? ` (${n[k]})` : n[k] ? ' •' : ''); });
  document.title = (n.companies + n.orders ? `(${n.companies + n.orders}) ` : '') + TITLE;
  $('.mg-upd span:not(.mg-me)').textContent = `Обновлено в ${clock()}`;
  put($('.mg-warn'), warnings());
  if (SEC.orders) for (const s of ['companies', 'orders']) options(s);
  for (const k in SEC) X[k]?.draw?.(saved);
  for (const [k, el] of cards) { const h = card(...k.split('/')); if (h === null) { el.remove(); cards.delete(k); } else put(el, h, saved); }
  show();
};
const card = (s, id) => { if (s === 'cards') return X.cards.card(id); const x = D[s].find(x => x.id === +id); return x ? s === 'companies' ? company(x) : order(x) : null; };
let shown = '';
const show = () => {
  const { sec, id: want } = at0(); let id = want;
  $$('.mg-tabs a').forEach(a => a.hash === '#' + sec ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); if ($('[data-go]')) $('[data-go]').value = sec;
  if (shown !== sec || !X[sec]?.visit) { shown = sec; X[sec]?.visit?.(); }
  $$('[data-sec]').forEach(x => { x.hidden = x.dataset.sec !== sec; });
  if (sec === 'cards' && !X.cards.on) return void X.cards.open(); if (sec === 'products' || !all(sec)) return;
  // На широком экране сразу открываем первую запись, на телефоне сначала список
  if (!id && wide.matches && (id = found(sec)[0]?.id)) history.replaceState(null, '', `#${sec}/${id}`);
  const box = $(`[data-sec=${sec}]`), d = $('.mg-d', box), key = `${sec}/${id}`; box.classList.toggle('open', !!id);
  for (const [k, el] of cards) if (k !== key && !dirty(el)) { el.remove(); cards.delete(k); } else el.hidden = k !== key;
  $('.mg-none', d)?.remove();
  if (!cards.has(key)) {
    const h = id && card(sec, id);
    if (!h) d.insertAdjacentHTML('beforeend', `<p class="mg-none">${id ? 'Такой записи нет. Возможно, её объединили с другой.' : sec === 'cards' ? 'Карточек пока нет.' : sec === 'orders' ? 'Когда клиент оформит заказ, он появится здесь.' : 'Когда компания зарегистрируется, она появится здесь.'}</p>`);
    else { const el = document.createElement('article'); d.append(el); cards.set(key, el); put(el, h); }
  }
  list(sec);
};
// Верх раздела, если его уже прокрутили: после сохранения и перехода человек должен видеть, куда попал
const toTop = () => { const b = $('.mg-bar'); if (b?.getBoundingClientRect().top < 68) b.scrollIntoView({ behavior: 'instant' }); };
addEventListener('hashchange', () => {
  if (!D || $('.mg-p')?.hidden !== false) return; show();
  const { sec, id } = at0(), box = $(`[data-sec=${sec}]`);
  if (!wide.matches) { scrollTo({ top: 0, behavior: 'instant' }); if (id) $('.mg-d article:not([hidden]) h2', box)?.focus({ preventScroll: true }); }
  else if ($('.mg-bar').getBoundingClientRect().bottom < 0) $('.mg-bar').scrollIntoView({ behavior: 'instant' });
});

/* ---------- списки ---------- */
const byId = id => D.companies.find(c => c.id === id);
const FLT = {
  companies: { ...CO, dup: 'ИНН повторяется', wc: 'Нет ID WebConfigurator' },
  orders: { todo: 'Ждут действия', ...STATUS, debt: 'Отправлены без оплаты' },
  cards: { active: 'Актуальные', support: 'На поддержке', archive: 'В архиве' },
};
const fits = (s, x, f) => !f || (f === 'todo' ? TODO.includes(x.status) : f === 'dup' ? x.same_inn.length : f === 'wc' ? !x.webconf_id : f === 'debt' ? x.status === 'shipped' && x.payment_status === 'unpaid' : x.status === f);
const all = s => s === 'cards' ? X.cards.all() : D[s];
const options = s => { const e = $(`[data-sec=${s}] [data-flt]`), v = e.value; e.innerHTML = `<option value="">Все (${all(s).length})</option>` + Object.entries(FLT[s]).map(([k, t]) => [k, t, all(s).filter(x => fits(s, x, k)).length]).filter(([k, , n]) => n || k === v).map(([k, t, n]) => `<option value="${k}">${t} (${n})</option>`).join(''); e.value = v; };
const text = (s, x) => (s === 'cards' ? X.cards.text(x) : s === 'companies' ? [x.id, x.name, x.inn, x.city, x.webconf_id, x.note, ...x.users.flatMap(u => [u.name, u.email, u.phone.replace(/\D/g, '')])] : [x.number, x.buyer.name, byId(x.company_id)?.name, x.buyer.inn, x.buyer.contact?.email, x.external_id, x.invoice?.number, x.tracking?.number, ...x.items.flatMap(i => [i.sku, i.name])]).join('\n').toLowerCase().replaceAll('ё', 'е');
const waits = (s, x) => s === 'cards' ? false : s === 'companies' ? x.status === 'pending' : TODO.includes(x.status);
const found = s => {
  const b = $(`[data-sec=${s}]`), q = $('[data-q]', b).value.trim().toLowerCase().replaceAll('ё', 'е').split(/\s+/), f = $('[data-flt]', b).value;
  const l = all(s).filter(x => { if (!fits(s, x, f)) return false; const t = text(s, x); return q.every(w => t.includes(w)); });
  return [...l.filter(x => waits(s, x)), ...l.filter(x => !waits(s, x))];
};
const WCS = { claimed: 'ID от клиента', created: 'ID создан', linked: 'ID проверен', pending: 'ID ещё не создан', failed: 'нет ID', duplicate: '' };
const list = s => {
  const box = $(`[data-sec=${s}]`), el = $('.mg-list', box), { sec, id } = at0(), l = found(s), n = l.filter(x => waits(s, x)).length, f = document.activeElement?.closest?.('.mg-list a')?.hash;
  const item = x => s === 'cards' ? X.cards.item(x, sec === s && id === x.id, dirty(cards.get(`cards/${x.id}`))) : `<a href="#${s}/${x.id}"${sec === s && id === x.id ? ' aria-current="true"' : ''}>${s === 'companies'
    ? `<b>${esc(x.name)}</b><span>${x.inn} · ${esc(x.city)}</span><span class="mg-i">${st(x.status, x.status === 'approved' ? TIERS[x.tier] : CO[x.status])}${x.same_inn.length ? '<em>ИНН повторяется</em>' : ''}${x.status === 'pending' && WCS[x.webconf_state] ? `<span>${WCS[x.webconf_state]}</span>` : ''}`
    : `<b>${x.number}<i>${x.total === null ? 'без суммы' : money(x.total)}</i></b><span>${esc(byId(x.company_id)?.name || x.buyer.name)}</span><span class="mg-i">${st(x.status, STATUS[x.status])}<time>${when(x.created_at)}</time>`}${dirty(cards.get(`${s}/${x.id}`)) ? '<em>не сохранено</em>' : ''}</span></a>`;
  const html = l.length && s === 'cards' ? X.cards.groups(l, item) : !l.length ? `<p class="empty">${all(s).length ? 'Ничего не нашли. Проверьте запрос или выберите «Все».' : 'Пока пусто.'}</p>`
    : (n ? `<h2>${s === 'companies' ? 'Ждут проверки' : 'Ждут действия'}</h2>${l.slice(0, n).map(item).join('')}` : '') + (l.length > n ? `<h2>Остальные</h2>${l.slice(n).map(item).join('')}` : '');
  if (el._html === html) return; el._html = html; el.innerHTML = html; if (f) $$('a', el).find(a => a.hash === f)?.focus({ preventScroll: true });
};

/* ---------- что не работает ---------- */
const warnings = () => {
  if (!can('shop')) return '';
  const P = { mail: n => `Не уходят письма: ${n}. Клиенты могли не получить код входа или новости о заказе.`, telegram: n => `Не уходят сообщения в Telegram: ${n}. Новые заявки смотрите здесь и в почте.`, webconf: n => `Не создаются компании в WebConfigurator: ${n}. Впишите ID вручную, если клиент ждёт.`, onec: n => `Не передаются данные в 1С: ${n}. Сверьте последние заказы.`, edo: n => `Не уходят счета в ЭДО: ${n}. Клиенты видят их в кабинете, но в ЭДО их нет.` };
  const V = { mail: 'Почта: коды входа и письма клиентам не отправляются', telegram: 'Telegram: о новых заявках сообщаем только на почту', webconf: 'WebConfigurator: ID новых компаний вписывает менеджер', onec: '1С: заказы не передаются сами, переносите их вручную', dadata: 'DaData: клиент сам вводит название и реквизиты' }, off = Object.keys(V).filter(k => !D.services[k]);
  return (D.problems.length ? `<div class="mg-bad"><h2>Нужна помощь администратора</h2><ul>${D.problems.map(p => `<li>${P[p.kind](p.n)} <small>Ответ сервиса: ${esc(p.error)}</small></li>`).join('')}</ul><p>Сервер повторяет отправку сам. Если сообщение не исчезает, перешлите его администратору сайта.</p></div>` : '')
    + (off.length ? `<details data-fold="off"><summary>Ещё не подключено: ${off.map(k => V[k].split(':')[0].replace('Почта', 'почта')).join(', ')}</summary><ul>${off.map(k => `<li>${V[k]}</li>`).join('')}</ul></details>` : '');
};

/* ---------- карточка компании ---------- */
const back = s => `<a class="mg-back" href="#${s}">← ${s === 'companies' ? 'Все компании' : 'Все заказы'}</a>`;
const edoRow = b => b.edo_operator ? row('ЭДО', `${esc(b.edo_operator)}${b.edo_id ? `, ${esc(b.edo_id)}` : ''}`, b.edo_id) : '', withEdo = c => ({ ...c.requisites, edo_operator: c.edo.operator, edo_id: c.edo.id });
const reqText = (b, contact) => [`${b.name}`, `ИНН ${b.inn}`, ...REQ.filter(([k]) => b[k]).map(([k, t]) => `${t}: ${b[k]}`), ...(b.edo_operator ? [`ЭДО: ${b.edo_operator}${b.edo_id ? `, ${b.edo_id}` : ''}`] : []), ...(contact ? [`Контакт: ${contact.name}, ${contact.phone}, ${contact.email}`] : [])].join('\n');
const reqList = b => REQ.filter(([k]) => b[k]).map(([k, t]) => row(k === 'ogrn' && b.ogrn.length === 15 ? 'ОГРНИП' : t, esc(b[k]), b[k])).join('') + edoRow(b);
// Проверка ИНН по реестру: ответ помним, чтобы не спрашивать дважды
const inns = new Map(), innHtml = c => {
  const r = inns.get(c.inn), nalog = '<a href="https://egrul.nalog.ru/" target="_blank" rel="noopener">Проверить на сайте налоговой ↗</a>';
  return !D.services.dadata ? `<p>${nalog}</p>` : !r ? `<button class="btn sm" type="button" data-act="inn" data-inn="${c.inn}">Проверить ИНН в реестре</button>`
    : !r.found ? `<p>В реестре не нашли эту компанию. ${nalog}</p>` : `<p${r.closed ? ' class="mg-hl"' : ''}>В реестре: <b>${esc(r.name)}</b>${r.city ? `, ${esc(r.city)}` : ''}. ${r.closed ? 'Компания ликвидирована, закрывается или банкрот.' : 'Компания действует.'}</p>`;
};
const company = c => {
  const id = `c${c.id}`, dup = c.same_inn.map(byId).filter(Boolean), orders = D.orders.filter(o => o.company_id === c.id), filled = REQ.some(([k]) => c.requisites[k]) || !!c.edo.operator, shown = D.products.filter(p => p.active || p.sku in c.prices), queue = D.companies.filter(x => x.status === 'pending'), next = queue[(queue.indexOf(c) + 1) % queue.length], fixed = Object.keys(c.prices).length;
  const brief = x => `№ ${x.id}, ${esc(x.name)}, ${x.status === 'approved' ? 'уровень ' + TIERS[x.tier] : CO[x.status].toLowerCase()}, заказов: ${x.orders}`;
  const WC = {
    claimed: ['Указал клиент, нужно проверить', `Найдите компанию в WebConfigurator и сверьте ID. ${c.status === 'approved' ? '' : 'Когда откроете цены, ID будет считаться проверенным.'}`],
    linked: ['Проверен менеджером', ''], created: ['Создан автоматически', ''],
    pending: ['Ещё не создан', D.services.webconf ? 'Сервер создаёт компанию в WebConfigurator, ID появится здесь сам.' : 'Автоматическое создание не подключено. Заведите компанию в WebConfigurator и впишите ID.'],
    failed: ['Не привязан', D.services.webconf ? 'Создать компанию автоматически не удалось, или ID убрали. Попробуйте ещё раз или впишите ID.' : 'Впишите ID компании из WebConfigurator.'],
    duplicate: ['Не создан: ИНН повторяется', 'Вторую компанию с тем же ИНН не создаём. Объедините карточки или впишите ID.'],
  }[c.webconf_state];
  return `${back('companies')}<header class="mg-h"><h2 tabindex="-1">${esc(c.name)}</h2>${st(c.status, CO[c.status])}<p>№ ${c.id}, регистрация ${when(c.created_at)}${c.status === 'pending' ? `. Заявка ${queue.indexOf(c) + 1} из ${queue.length}${next !== c ? `, <a href="#companies/${next.id}">следующая</a>` : ''}` : queue.length ? `. <a href="#companies/${queue[0].id}">Ждут проверки: ${queue.length}</a>` : ''}</p></header>
${dup.length ? `<section class="mg-dup" data-box><h3>Такой ИНН уже есть</h3>${dup.map(x => `<p><a href="#companies/${x.id}">${brief(x)}</a></p>
<button class="btn sm" type="button" data-act="fold" data-to="m${x.id}" id="${id}-m${x.id}">Объединить</button><div class="mg-ask" data-fold="m${x.id}" hidden><p>Какую карточку оставить? Сотрудники, заказы и заметка второй перейдут в неё, недостающие реквизиты и ID тоже. Уровень и личные цены второй пропадут. Отменить нельзя.</p><div class="mg-row">${[c, x].sort((a, b) => (b.status === 'approved') - (a.status === 'approved') || a.id - b.id).map((k, i) => `<button class="btn sm${i ? '' : ' pri'}" type="button" data-act="merge" data-into="${k.id}" data-from="${k === c ? x.id : c.id}">Оставить № ${k.id}</button>`).join('')}<button class="btn txt sm" type="button" data-act="fold" data-to="m${x.id}">Отмена</button></div></div>`).join('')}${msg}</section>` : ''}
<dl class="mg-dl">${row('ИНН', c.inn, c.inn)}${row('Город', esc(c.city))}${people(c.users)}</dl>
${c.status === 'pending' ? `<div class="mg-inn" data-box>${innHtml(c)}${msg}</div>` : ''}
<form class="mg-b mg-tier" data-form="tier" data-id="${c.id}" novalidate><h3>${c.status === 'approved' ? 'Уровень цен' : c.status === 'pending' ? 'Проверьте компанию и выберите уровень цен' : 'Доступ закрыт. Чтобы вернуть его, выберите уровень цен'}</h3>
<div class="mg-opts" role="radiogroup" aria-label="Уровень цен">${Object.entries(TIERS).map(([k, t]) => `<label><input type="radio" name="tier" value="${k}" id="${id}-t-${k}"${k === c.tier ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>
<div data-partner hidden><div class="fld mg-disc"><label for="${id}-d">Личная скидка от РРЦ, %</label><input id="${id}-d" name="discount" inputmode="decimal" value="${String(c.discount).replace('.', ',')}"></div><p class="note">Если скидка 0, действуют цены из столбца «Партнёр / OEM».</p>
<details data-fold="fx"${fixed ? ' open' : ''}><summary>Фиксированные цены на отдельные товары${fixed ? `: ${fixed}` : ''}</summary><p class="note">Фиксированная цена важнее скидки. Чтобы убрать её, очистите поле.</p><div class="tw"><table class="mg-t"><thead><tr><th>Товар</th><th class="r mg-m0">РРЦ</th><th class="r">Фикс. цена, ₽</th><th class="r">Цена клиента</th></tr></thead><tbody>${shown.map(p => `<tr><td><b>${esc(p.name)}</b><small>${p.sku}<span class="mg-m1">РРЦ ${p.effective.base ? money(p.effective.base) : 'нет'}</span></small></td><td class="r mg-m0">${p.effective.base ? money(p.effective.base) : 'нет'}</td><td class="r"><input data-rub name="fx:${p.sku}" id="${id}-fx-${p.sku}" inputmode="decimal" autocomplete="off" aria-label="Фиксированная цена, ${esc(p.name)}" value="${fmt(c.prices[p.sku])}"></td><td class="r" data-res="${p.sku}"></td></tr>`).join('')}</tbody></table></div></details></div>
<p class="note" data-hint></p><div class="mg-row"><button class="btn pri sm" type="submit" id="${id}-ok"></button>${c.status === 'blocked' ? '' : `<button class="btn txt sm" type="button" data-act="fold" data-to="block" id="${id}-bl">${c.status === 'pending' ? 'Отклонить' : 'Закрыть доступ'}</button>`}${msg}</div></form>
<div class="mg-ask" data-fold="block" data-box hidden><p>${c.status === 'pending' ? 'Отклонить заявку?' : 'Закрыть доступ?'} Компания не увидит цены и не сможет заказывать. Письмо клиенту не отправим. Доступ можно вернуть.</p><div class="mg-row"><button class="btn sm" type="button" data-act="block" data-id="${c.id}">${c.status === 'pending' ? 'Да, отклонить' : 'Да, закрыть'}</button><button class="btn txt sm" type="button" data-act="fold" data-to="block">Отмена</button>${msg}</div></div>
<form class="mg-b" data-form="wc" data-id="${c.id}" data-box novalidate><h3>WebConfigurator</h3><p>${WC[0]}.${WC[1] ? ` <span class="mut">${WC[1]}</span>` : ''}</p>
<div class="mg-row mg-in"><div class="fld"><label for="${id}-wc">ID компании</label><input id="${id}-wc" name="wc" maxlength="60" autocomplete="off" value="${esc(c.webconf_id || '')}"></div><button class="btn sm" type="submit" id="${id}-wcs">Сохранить ID</button>${c.webconf_state === 'claimed' && c.status === 'approved' ? `<button class="btn sm" type="button" data-act="wcok" data-id="${c.id}">ID верный</button>` : ''}${!c.webconf_id && D.services.webconf && ['failed', 'duplicate'].includes(c.webconf_state) ? `<button class="btn sm" type="button" data-act="wcnew" data-id="${c.id}">${c.webconf_state === 'failed' ? 'Создать' : 'Всё равно создать'}</button>` : ''}<a class="btn txt sm" href="https://webconfigurator.ru/" target="_blank" rel="noopener">Открыть WebConfigurator ↗</a></div>${msg}</form>
<form class="mg-b" data-form="note" data-id="${c.id}" novalidate><h3><label for="${id}-n">Заметка</label></h3><textarea id="${id}-n" name="note" rows="2" maxlength="2000" placeholder="Видят только менеджеры">${esc(c.note)}</textarea><div class="mg-row"><button class="btn sm" type="submit" id="${id}-ns">Сохранить заметку</button>${msg}</div></form>
<section class="mg-b"><h3>Реквизиты</h3>${filled ? `<dl class="mg-dl">${reqList(withEdo(c))}</dl><button class="btn sm" type="button" data-copy="${esc(reqText({ ...c, ...withEdo(c) }))}">Скопировать всё</button>` : '<p class="mut">Клиент заполнит их при первом заказе.</p>'}</section>
<section class="mg-b"><h3>Заказы</h3>${orders.length ? `<ul class="mg-ol">${orders.map(o => `<li><a href="#orders/${o.id}">${o.number}</a>${st(o.status, STATUS[o.status])}<span>${sum(o.total)}</span><time>${when(o.created_at)}</time></li>`).join('')}</ul>` : '<p class="mut">Заказов пока нет.</p>'}</section>`;
};

/* ---------- карточка заказа ---------- */
const CAR = ['СДЭК', 'Почта России', 'Деловые Линии', 'ПЭК', 'Самовывоз'];
// Адреса отслеживания подставляем только те, что постоянны; для остальных перевозчиков менеджер вставляет ссылку сам
const trackUrl = (c, n) => !n ? '' : /сд[эе]к|cdek/i.test(c) ? `https://www.cdek.ru/ru/tracking?order_id=${encodeURIComponent(n)}` : /почта/i.test(c) ? `https://www.pochta.ru/tracking?barcode=${encodeURIComponent(n)}` : '';
const EDO = { queued: ['mid', 'ЭДО: в очереди'], sent: ['mid', 'ЭДО: отправлен'], signed: ['ok', 'ЭДО: подписан'], rejected: ['off', 'ЭДО: отклонён'], failed: ['new', 'ЭДО: не ушёл'] };
const order = o => {
  const id = `o${o.id}`, c = byId(o.company_id), b = o.buyer, edit = ['new', 'processing'].includes(o.status), none = o.items.filter(i => i.price === null).length, k1 = s => D.products.find(p => p.sku === s)?.external_1c_id || '', paid = o.payment_status === 'paid', late = ['paid', 'assembling', 'shipped'].includes(o.status), tr = o.tracking;
  const NEXT = {
    new: ['Проверьте состав и цены, затем возьмите заказ в работу или сразу создайте счёт.', 'processing', 'Взять в работу'], processing: ['Создайте или прикрепите счёт ниже: статус сменится сам, клиент получит письмо.'],
    invoiced: ['Счёт у клиента. Когда придут деньги, отметьте оплату.', 'paid', 'Отметить оплату'], paid: ['Деньги пришли, можно собирать заказ.', 'assembling', 'Начать сборку'], assembling: ['Соберите заказ, впишите трек-номер в разделе «Доставка» и отметьте отгрузку.', 'shipped', 'Отметить отгрузку'],
    shipped: [paid ? 'Заказ отправлен и оплачен.' : 'Заказ отправлен, оплаты ещё нет.'], cancelled: ['Заказ отменён.', 'processing', 'Вернуть в работу'],
  }[o.status];
  return `${back('orders')}<header class="mg-h"><h2 tabindex="-1">Заказ ${o.number}</h2>${st(o.status, STATUS[o.status])}<p>${when(o.created_at)}, <a href="#companies/${o.company_id}">${esc(c?.name || b.name)}</a>${c ? `, ${c.status === 'approved' ? TIERS[c.tier] : CO[c.status].toLowerCase()}` : ''}</p></header>
<form class="mg-b mg-next" data-form="status" data-id="${o.id}" novalidate><p>${NEXT[0]}</p><div class="mg-row">${NEXT[1] ? `<button class="btn pri sm" type="button" data-act="to" data-id="${o.id}" data-st="${NEXT[1]}" id="${id}-next">${NEXT[2]}</button>` : ''}<span class="mg-sel"><label class="mut" for="${id}-s">Статус</label><select id="${id}-s" name="status">${Object.entries(STATUS).map(([k, t]) => `<option value="${k}"${k === o.status ? ' selected' : ''}${k === 'invoiced' && !o.invoice ? ' disabled' : ''}>${t}${k === 'invoiced' && !o.invoice ? ' (нужен PDF)' : ''}</option>`).join('')}</select></span><button class="btn sm" type="submit" id="${id}-ss" hidden>Сменить статус</button>${msg}</div>${late || paid || o.status === 'invoiced' ? `<p class="mg-row"><span>${paid ? 'Оплата получена' : 'Оплаты пока нет'}</span>${o.status === 'invoiced' && !paid ? '' : `<button class="btn txt sm" type="button" data-act="pay" data-id="${o.id}" data-st="${paid ? 'unpaid' : 'paid'}" id="${id}-pay">${paid ? 'Отменить отметку' : 'Отметить оплату'}</button>`}</p>` : ''}<p class="note">О каждой смене статуса клиент получает письмо.</p></form>
<form class="mg-b" data-form="prices" data-id="${o.id}" novalidate><h3>Состав</h3>${none && edit ? `<p class="mg-hl">Укажите цену: ${plural(none, 'позиция', 'позиции', 'позиций')} без цены.</p>` : ''}<div class="tw"><table class="mg-t"><thead><tr><th>Товар</th><th class="r">Кол-во</th><th class="r">Цена, ₽</th><th class="r">Сумма</th></tr></thead><tbody>${o.items.map(i => `<tr data-qty="${i.qty}"${i.price === null ? '' : ` data-price="${i.price}"`}><td><b>${esc(i.name)}</b><small>${i.sku}</small></td><td class="r">${i.qty}</td><td class="r">${edit ? `<input data-rub name="pr:${i.sku}" id="${id}-p-${i.sku}" inputmode="decimal" autocomplete="off" aria-label="Цена, ${esc(i.name)}" placeholder="нет цены" value="${fmt(i.price)}">` : i.price === null ? 'нет' : fmt(i.price)}</td><td class="r" data-sum></td></tr>`).join('')}</tbody><tfoot><tr><th colspan="2">Итого</th><td class="r" colspan="2" data-total></td></tr></tfoot></table></div>
<div class="mg-row">${edit ? `<button class="btn sm" type="submit" id="${id}-ps" hidden>Сохранить цены</button>` : ''}<button class="btn txt sm" type="button" data-copy="${esc(['SKU\tID 1С\tНаименование\tКол-во\tЦена', ...o.items.map(i => [i.sku, k1(i.sku), i.name, i.qty, fmt(i.price).replace(/\s/g, '')].join('\t'))].join('\n'))}">Скопировать для Excel</button>${msg}</div>${edit ? '' : ['invoiced', 'paid'].includes(o.status) ? '<p class="note">Чтобы исправить цены, верните статус «В обработке», а потом замените счёт.</p>' : ''}
${o.comment ? `<div class="mg-com"><b>Комментарий клиента</b><p>${esc(o.comment)}</p></div>` : ''}</form>
<form class="mg-b" data-form="invoice" data-id="${o.id}" novalidate><h3>Счёт</h3>${o.invoice ? `<p class="mg-row"><b>${o.invoice.number ? `№ ${esc(o.invoice.number)}` : 'Без номера'}</b><span class="mut">добавлен ${when(o.invoice.at)}</span><button class="btn sm" type="button" data-act="pdf" data-id="${o.id}" id="${id}-dl">Скачать PDF</button></p>` : ''}${o.status === 'cancelled' ? '<p class="mut">К отменённому заказу счёт не прикрепить.</p>' + msg : `${o.invoice && !edit ? '' : `<p>Магазин сам соберёт PDF с вашими реквизитами и QR-кодом для оплаты и отправит клиенту.</p>`}<div class="mg-row mg-in"><button class="btn sm${o.invoice ? '' : ' pri'}" type="button" data-act="mkinv" data-id="${o.id}" id="${id}-mk">${o.invoice ? 'Создать заново' : 'Создать счёт'}</button>${o.invoice ? EDO[o.edo] ? st(EDO[o.edo][0], EDO[o.edo][1]) : '' : ''}${o.invoice && !['queued', 'sent', 'signed'].includes(o.edo) ? `<button class="btn txt sm" type="button" data-act="edo" data-id="${o.id}" id="${id}-edo">${o.edo ? 'Отправить в ЭДО ещё раз' : 'Отправить в ЭДО'}</button>` : ''}</div><details data-fold="own"><summary>Прикрепить свой PDF, например из 1С</summary>
<label class="mg-drop"><input type="file" name="file" accept="application/pdf,.pdf" id="${id}-f"><span data-file></span></label><div class="mg-row mg-in"><div class="fld"><label for="${id}-n">Номер счёта</label><input id="${id}-n" name="number" maxlength="60" autocomplete="off" placeholder="Например, 145"></div><button class="btn sm" type="submit" id="${id}-is">${o.invoice ? 'Заменить счёт' : 'Прикрепить счёт'}</button></div>${edit ? '' : '<p class="note">Если заменить счёт, статус не изменится, а клиент получит письмо об обновлённом счёте.</p>'}</details>${msg}`}</form>
<form class="mg-b" data-form="track" data-id="${o.id}" novalidate><details data-fold="track${+(late || !!tr)}"${late || tr ? ' open' : ''}><summary><h3>Доставка</h3></summary><div class="mg-3"><div class="fld"><label for="${id}-tc">Перевозчик</label><input id="${id}-tc" name="carrier" list="mg-car" maxlength="60" autocomplete="off" value="${esc(tr?.carrier)}"></div><div class="fld"><label for="${id}-tn">Трек-номер</label><input id="${id}-tn" name="number" maxlength="60" autocomplete="off" value="${esc(tr?.number)}"></div><div class="fld"><label for="${id}-tu">Ссылка для клиента <small>необязательно</small></label><input id="${id}-tu" name="url" type="url" maxlength="300" autocomplete="off" value="${tr && tr.url !== trackUrl(tr.carrier, tr.number) ? esc(tr.url) : ''}"></div></div><datalist id="mg-car">${CAR.map(x => `<option value="${x}">`).join('')}</datalist>
<p class="note" data-track></p><div class="mg-row"><button class="btn sm" type="submit" id="${id}-ts">${tr ? 'Сохранить доставку' : 'Добавить трек-номер'}</button>${tr ? `<button class="btn txt sm" type="button" data-act="untrack" data-id="${o.id}">Убрать</button>` : ''}${tr?.url ? `<a class="btn txt sm" href="${esc(/^https?:/.test(tr.url) ? tr.url : '#')}" target="_blank" rel="noopener">Где посылка ↗</a>` : ''}${msg}</div></details></form>
<form class="mg-b" data-form="ext" data-id="${o.id}" novalidate><div class="mg-row mg-in"><div class="fld"><label for="${id}-x">Номер заказа в 1С</label><input id="${id}-x" name="ext" maxlength="100" autocomplete="off" value="${esc(o.external_id)}"></div><button class="btn sm" type="submit" id="${id}-xs">Сохранить номер</button>${msg}</div></form>
<section class="mg-b"><h3>Покупатель</h3><p class="note">Реквизиты на момент заказа</p><dl class="mg-dl">${row('Название', esc(b.name), b.name)}${row('ИНН', esc(b.inn), b.inn)}${reqList(b)}${b.webconf_id ? row('ID WebConfigurator', esc(b.webconf_id), b.webconf_id) : ''}${b.contact ? people([b.contact]) : ''}</dl><button class="btn sm" type="button" data-copy="${esc(reqText(b, b.contact))}">Скопировать всё для счёта</button></section>
<section class="mg-b"><h3>История</h3><ol class="mg-ol">${o.events.map(e => `<li>${st(e.status, STATUS[e.status])}<span>${esc(e.actor)}</span><time>${when(e.at)}</time></li>`).join('')}</ol></section>`;
};

/* ---------- подсказки по ходу ввода ---------- */
const live = el => {
  if (SEC.products) X.products.live(el); X.cards.live(el);
  const t = $('[data-form=tier]', el);
  if (t) {
    const c = byId(+t.dataset.id), tier = t.elements.tier.value, d = pct(t.elements.discount.value), on = D.products.filter(p => p.active), prices = {};
    $('[data-partner]', t).hidden = tier !== 'partner';
    for (const td of $$('[data-res]', t)) { const p = D.products.find(p => p.sku === td.dataset.res), v = rub(t.elements['fx:' + p.sku].value), r = v ?? (Number.isNaN(d) ? NaN : partner(p, d)); prices[p.sku] = r; td.textContent = Number.isNaN(r) ? '?' : r === null ? 'уточнит менеджер' : money(r); td.classList.toggle('mg-fix', v !== null); }
    const none = on.filter(p => (tier === 'partner' ? prices[p.sku] : p.effective[tier]) === null).length, b = $('[type=submit]', t), ch = dirty(t);
    b.textContent = c.status === 'approved' ? 'Сохранить уровень цен' : c.status === 'pending' ? 'Открыть цены' : 'Вернуть доступ'; b.hidden = c.status === 'approved' && !ch;
    $('[data-hint]', t).textContent = (c.status === 'approved' ? ch ? 'Новые цены клиент увидит сразу. Если сменится уровень, он получит письмо.' : '' : 'Клиент получит письмо, что цены открыты.') + (none ? ` Без цены на этом уровне: ${plural(none, 'товар', 'товара', 'товаров')}. Вместо неё клиент увидит «Цену уточнит менеджер».` : '');
  }
  const p = $('[data-form=prices]', el);
  if (p) {
    let total = 0;
    for (const tr of $$('tr[data-qty]', p)) { const i = $('input', tr), v = i ? rub(i.value) : +tr.dataset.price || null, ok = v !== null && !Number.isNaN(v); $('[data-sum]', tr).textContent = ok ? money(v * tr.dataset.qty) : Number.isNaN(v) ? '?' : 'нет'; total = ok && total !== null ? total + v * tr.dataset.qty : null; }
    $('[data-total]', p).textContent = total === null ? 'не хватает цен' : money(total); const b = $('[type=submit]', p); if (b) { b.hidden = !dirty(p); b.classList.toggle('pri', !b.hidden); }
  }
  const s = $('[data-form=status]', el); if (s) $('[type=submit]', s).hidden = !changed(s.elements.status);
  const f = $('[data-file]', el); if (f) { const x = $('[type=file]', el).files[0]; f.innerHTML = x ? `<b>${esc(x.name)}</b> Нажмите, чтобы выбрать другой` : '<b>Выберите PDF</b> или перетащите его сюда, до 10 МБ'; f.closest('form').querySelector('[type=submit]').classList.toggle('pri', !!x); }
  const k = $('[data-form=track]', el);
  if (k) { const { carrier, number, url } = k.elements, u = trackUrl(carrier.value, number.value.trim()); url.placeholder = u; $('[data-track]', k).textContent = !dirty(k) ? '' : u && !url.value ? `Ссылку подставим сами: ${u}` : 'Клиент получит письмо с трек-номером.'; }
};
root.addEventListener('change', e => { if (e.target.matches('[data-go]')) location.hash = e.target.value; });
root.addEventListener('input', e => {
  const el = e.target.closest('.mg-d article'), f = e.target.closest('[data-sec]')?.dataset.sec;
  if (e.target.matches('[data-q],[data-flt]')) return list(f); if (!el) return;
  live(el); say(e.target.closest('form') || el, ''); list(f);
});

/* ---------- действия ---------- */
const boxOf = b => b.closest('[data-box],form'), W = {
  reload: () => refresh(), logout: () => logout(),
  fold: b => { const f = $(`[data-fold="${b.dataset.to}"]`, b.closest('article')); f.hidden = !f.hidden; if (!f.hidden) f.scrollIntoView({ block: 'nearest' }); },
  merge: b => { const { into, from } = b.dataset; act(boxOf(b), async () => { await S.api('POST', `/admin/companies/${from}/merge`, { into: +into }); const el = cards.get('companies/' + from); el?.remove(); cards.delete('companies/' + from); history.replaceState(null, '', `#companies/${into}`); }, 'Карточки объединены'); },
  block: b => act(boxOf(b), () => S.api('PATCH', `/admin/companies/${b.dataset.id}`, { status: 'blocked' }), 'Доступ закрыт'),
  wcok: b => act(boxOf(b), () => S.api('PATCH', `/admin/companies/${b.dataset.id}`, { status: 'approved' }), 'ID отмечен как проверенный'),
  wcnew: b => act(boxOf(b), () => S.api('POST', `/admin/companies/${b.dataset.id}/webconf`), 'Создаём компанию, ID появится сам'),
  to: b => act(boxOf(b), () => S.api('PATCH', `/admin/orders/${b.dataset.id}`, { status: b.dataset.st }), `Статус: ${STATUS[b.dataset.st]}`),
  pdf: async b => { const f = boxOf(b); if (busy) return; busy = true; say(f, 'Скачиваем…', 'wait'); try { dl(await S.api('GET', `/admin/orders/${b.dataset.id}/invoice`, null, { blob: true }), `invoice-${D.orders.find(o => o.id === +b.dataset.id).number}.pdf`); say(f, ''); } catch (e) { if (!lost(e)) say(f, e.message, 'err'); } finally { busy = false; } },
  // Набранные цены сохраняем сами: отдельной кнопки перед счётом не требуем
  mkinv: b => {
    const f = boxOf(b), p = $('[data-form=prices]', f.closest('article')), all = p ? $$('[data-rub]', p) : [], hole = all.find(i => !rub(i.value)), l = all.filter(changed), url = `/admin/orders/${b.dataset.id}`;
    if (hole) { hole.focus({ preventScroll: true }); hole.scrollIntoView({ block: 'center' }); return say(p, 'Укажите цену у каждого товара, потом создайте счёт', 'err'); }
    act(f, async () => {
      if (l.length) await S.api('PATCH', url, { prices: Object.fromEntries(l.map(i => [i.name.slice(3), rub(i.value)])) });
      try { return `Счёт ${(await S.api('POST', url + '/invoice', {})).number} создан и отправлен клиенту`; } catch (e) { e.partial = l.length > 0; throw e; }
    });
  },
  edo: b => act(boxOf(b), () => S.api('POST', `/admin/orders/${b.dataset.id}/edo`), 'Счёт передан в ЭДО'),
  pay: b => act(boxOf(b), () => S.api('PATCH', `/admin/orders/${b.dataset.id}`, { payment_status: b.dataset.st }), b.dataset.st === 'paid' ? 'Оплата отмечена' : 'Отметка об оплате снята'),
  untrack: b => act(boxOf(b), () => S.api('PATCH', `/admin/orders/${b.dataset.id}`, { tracking: null }), 'Трек-номер убран'),
  inn: b => act(boxOf(b), async () => { inns.set(b.dataset.inn, await S.api('GET', `/inn/${b.dataset.inn}`)); }, 'ИНН проверен'),
};
const F = {
  tier(f) {
    const id = f.dataset.id, tier = f.elements.tier.value, d = pct(f.elements.discount.value), fx = tier === 'partner' ? $$('[data-rub]', f).filter(changed) : [], bad = fx.find(i => Number.isNaN(rub(i.value)));
    if (tier === 'partner' && Number.isNaN(d)) { f.elements.discount.focus(); return say(f, 'Скидка: число от 0 до 99,9', 'err'); }
    if (bad) { bad.focus(); return say(f, `Проверьте цену: ${bad.name.slice(3)}`, 'err'); }
    const was = byId(+id).status;
    // Сначала цены, потом доступ: письмо клиенту уходит, когда всё готово
    act(f, async () => {
      let n = 0; try { for (const i of fx) { await S.api('PUT', `/admin/companies/${id}/prices/${encodeURIComponent(i.name.slice(3))}`, { price: rub(i.value) }); n++; } await S.api('PATCH', `/admin/companies/${id}`, { status: 'approved', tier, ...(tier === 'partner' ? { discount: d } : {}) }); } catch (e) { e.partial = n > 0; throw e; }
    }, was === 'approved' ? 'Уровень цен сохранён' : `Цены открыты: ${TIERS[tier]}`);
  },
  wc: f => act(f, () => S.api('PATCH', `/admin/companies/${f.dataset.id}`, { webconf_id: f.elements.wc.value.trim() }), 'ID сохранён'),
  note: f => act(f, () => S.api('PATCH', `/admin/companies/${f.dataset.id}`, { note: f.elements.note.value }), 'Заметка сохранена'),
  status: f => act(f, () => S.api('PATCH', `/admin/orders/${f.dataset.id}`, { status: f.elements.status.value }), `Статус: ${STATUS[f.elements.status.value]}`),
  prices(f) {
    const l = $$('[data-rub]', f).filter(changed), bad = l.find(i => Number.isNaN(rub(i.value))); if (bad) { bad.focus(); return say(f, `Проверьте цену: ${bad.name.slice(3)}`, 'err'); }
    act(f, () => S.api('PATCH', `/admin/orders/${f.dataset.id}`, { prices: Object.fromEntries(l.map(i => [i.name.slice(3), rub(i.value)])) }), 'Цены сохранены');
  },
  invoice(f) {
    const x = f.elements.file.files[0], n = f.elements.number.value.trim(), p = $('[data-form=prices]', f.closest('article')), o = D.orders.find(o => o.id === +f.dataset.id);
    if (dirty(p)) return say(f, 'Сначала сохраните цены в составе заказа', 'err');
    if (o.total === null && ['new', 'processing'].includes(o.status)) return say(f, 'Сначала укажите цены на все позиции: после счёта их не изменить', 'err');
    if (!x) return say(f, 'Выберите файл PDF', 'err'); if (x.size > 10 << 20) return say(f, 'Файл больше 10 МБ', 'err');
    if (!n) { f.elements.number.focus(); return say(f, 'Укажите номер счёта', 'err'); }
    act(f, () => S.api('PUT', `/admin/orders/${f.dataset.id}/invoice?number=${encodeURIComponent(n)}`, x), 'Счёт прикреплён');
  },
  track(f) {
    const c = f.elements.carrier.value.trim(), n = f.elements.number.value.trim(), u = f.elements.url.value.trim() || trackUrl(c, n);
    if (!c || !n) { f.elements[c ? 'number' : 'carrier'].focus(); return say(f, 'Укажите перевозчика и трек-номер', 'err'); }
    if (u && !/^https?:\/\/\S+\.\S+/i.test(u)) { f.elements.url.focus(); return say(f, 'Ссылка должна начинаться с https://', 'err'); }
    act(f, () => S.api('PATCH', `/admin/orders/${f.dataset.id}`, { tracking: { carrier: c, number: n, url: u || null } }), 'Доставка сохранена');
  },
  ext: f => act(f, () => S.api('PATCH', `/admin/orders/${f.dataset.id}`, { external_id: f.elements.ext.value.trim() }), 'Номер в 1С сохранён'),
};
root.addEventListener('click', async e => {
  const c = e.target.closest('[data-copy]'), b = e.target.closest('[data-act]');
  if (c) try { await navigator.clipboard.writeText(c.dataset.copy); toast('Скопировано'); } catch { toast('Браузер не дал скопировать. Выделите текст вручную.'); }
  if (b && b.getAttribute('aria-disabled') !== 'true') W[b.dataset.act](b);
});
root.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (f) { e.preventDefault(); if (!busy) F[f.dataset.form](f); } });
// Промах мимо поля не должен открыть PDF вместо панели
root.addEventListener('dragover', e => { e.preventDefault(); $$('.mg-drop.over').forEach(x => x.classList.remove('over')); e.target.closest('.mg-drop')?.classList.add('over'); });
root.addEventListener('drop', e => { e.preventDefault(); const d = e.target.closest('.mg-drop'); d?.classList.remove('over'); if (d && e.dataTransfer.files[0]) { const t = new DataTransfer(), i = $('input', d); t.items.add(e.dataTransfer.files[0]); i.files = t.files; i.dispatchEvent(new Event('input', { bubbles: true })); } });
addEventListener('beforeunload', e => { if (D && ([...cards.values()].some(dirty) || Object.keys(SEC).some(k => X[k]?.dirty?.()))) e.preventDefault(); });

/* ---------- запуск ---------- */
const fresh = () => { if (D && !busy && !document.hidden && $('.mg-p')?.hidden === false && Date.now() - at > 55e3) refresh(); };
setInterval(fresh, 60e3); document.addEventListener('visibilitychange', fresh);
const start = async () => { try { await load(); } catch (e) { if (lost(e)) return; const g = door(`<p class="lead">${esc(e.message)}</p><div class="acts"><button class="btn" type="button">Повторить</button></div>`); $('button', g).onclick = start; } };
const boot = () => {
if (!S.on) door('<p class="lead">Магазин на сайте ещё не подключён. Панель заработает, когда в настройках сайта появится адрес сервера.</p>');
else if (S.token) start(); else gate();
};
window.DTManager = { root, S, $, $$, X, W, F, cards, plural, when, rub, fmt, money, esc, msg, say, toast, st, put, changed, dirty, fields, act, load, refresh, lost, options, list, show, draw, dl, toTop, can, get D() { return D; }, get busy() { return busy; } };
document.addEventListener('DOMContentLoaded', boot);   // после manager-prices.js и manager-cards.js
})();
