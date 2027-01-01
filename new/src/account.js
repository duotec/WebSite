/* Личный кабинет партнёра: вход, регистрация, корзина, заказы, реквизиты, профиль */
(() => {
const S = window.DTShop, D = window.DT, box = document.querySelector('#account'); if (!S.on || !box) return;
const { esc, cart, money, date } = S, R = document.body.dataset.root, $ = (s, r = box) => r.querySelector(s), $$ = (s, r = box) => [...r.querySelectorAll(s)];
const X = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>', OUT = '<svg class="i i-s" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16 17 7M9 7h8v8"/></svg>';
const st = { me: null, cat: null, orders: null, done: null, note: '', draft: {}, seen: 0 };
const pr = new Intl.PluralRules('ru'), many = (n, a, b, c) => `${n} ${{ one: a, few: b }[pr.select(n)] || c}`;
const tel = `<a class="nw" href="tel:${D.tel.replace(/[^+\d]/g, '')}">${D.tel}</a>`, contacts = `${tel} или <a href="mailto:${D.mail}">${D.mail}</a>`;
const status = () => st.me ? st.me.company.status : 'guest';

/* ---------- поля и отправка форм ---------- */
// черновик хранится по id поля: значения не теряются при переходе между разделами
const fld = (id, label, o = {}) => `<div class="fld${o.wide ? ' wide' : ''}"><label for="${id}">${label}${o.opt ? ' <small>необязательно</small>' : ''}</label>${o.area ? `<textarea id="${id}" rows="3" maxlength="2000"${o.hint ? ` aria-describedby="${id}-h"` : ''}>${esc(st.draft[id] ?? o.v ?? '')}</textarea>` : `<input id="${id}" name="${o.name || id}" type="${o.type || 'text'}" value="${esc(st.draft[id] ?? o.v ?? '')}"${o.num ? ' inputmode="numeric"' : ''}${o.ac ? ` autocomplete="${o.ac}"` : ''}${o.max ? ` maxlength="${o.max}"` : ''}${o.hint ? ` aria-describedby="${id}-h"` : ''}>`}${o.hint ? `<p class="hint" id="${id}-h"${o.live ? ' role="status"' : ''}>${o.hint}</p>` : ''}</div>`;
const mark = (e, s) => {
  const id = e.id + '-e'; let p = document.getElementById(id); const ids = (e.getAttribute('aria-describedby') || '').split(' ').filter(x => x && x !== id);
  if (s) { if (!p) { p = document.createElement('p'); p.id = id; p.className = 'fe'; e.closest('.chk') ? e.closest('.chk').after(p) : e.closest('.fld').append(p); } p.textContent = s; ids.push(id); e.setAttribute('aria-invalid', 'true'); } else { p?.remove(); e.removeAttribute('aria-invalid'); }
  ids.length ? e.setAttribute('aria-describedby', ids.join(' ')) : e.removeAttribute('aria-describedby');
};
const showErr = (f, e) => {
  const list = $$('input,select,textarea', f).filter(i => e.fields?.[i.name]);
  $$('input,textarea', f).forEach(i => mark(i, e.fields?.[i.name] ? i.type !== 'checkbox' && !i.value.trim() ? 'Заполните это поле' : e.fields[i.name] : ''));
  const m = $('.f-msg', f); m.className = 'f-msg err'; m.textContent = e.message;
  if (list[0]) { list[0].focus({ preventScroll: true }); list[0].closest('.fld,.chk').scrollIntoView({ block: 'center' }); }
};
const fixed = i => { if (!i.hasAttribute('aria-invalid')) return; mark(i, ''); const f = i.form; if (f && !$('[aria-invalid]', f)) $('.f-msg', f).textContent = ''; };
box.addEventListener('input', e => { if (e.target.type !== 'checkbox' && e.target.id) st.draft[e.target.id] = e.target.value; fixed(e.target); });
box.addEventListener('change', e => { if (e.target.type === 'checkbox') fixed(e.target); });
const forget = (...ids) => ids.forEach(i => delete st.draft[i]);
const val = id => $('#' + id)?.value.trim() || '';
const submit = (f, fn) => {
  if (!f) return; f.noValidate = true; let busy = false; const b = $('[type=submit]', f), m = $('.f-msg', f);
  f.addEventListener('submit', async ev => {
    ev.preventDefault(); if (busy) return; busy = true; b.setAttribute('aria-disabled', 'true'); m.className = 'f-msg wait'; m.textContent = 'Отправляем…';
    try { const t = await fn(m); if (m.isConnected) { m.className = 'f-msg'; m.textContent = t || ''; } } catch (e) { if (!expired(e)) { if (!e.status && !(e instanceof S.ApiError)) console.error(e); if (f.isConnected) showErr(f, e); } }
    busy = false; b.removeAttribute('aria-disabled');
  });
};
const expired = e => { if (e.status !== 401 || S.token) return false; if (!st.me) return false; st.me = st.orders = null; S.who(''); st.note = 'Сессия закончилась. Войдите снова: корзина и заполненные поля на месте.'; S.reload(); show(); return true; };

/* ---------- данные ---------- */
const refresh = async () => {
  const cat = await S.catalog(true); st.cat = cat;
  if (cat.access === 'manager') { location.replace(R + 'manager/'); return new Promise(() => {}); }
  if (cat.access === 'guest') { const had = !!st.me || S.token; S.token = null; st.me = st.orders = null; S.who(''); if (had) st.note = 'Сессия закончилась. Войдите снова: корзина на месте.'; return; }
  const [me, o] = await Promise.all([S.api('GET', '/me'), S.api('GET', '/orders')]); st.me = me; st.orders = o.orders; st.seen = Date.now(); S.who(me.company.name);
};
async function boot() {
  box.innerHTML = '<div class="ac-sk" role="status"><span class="vh">Загружаем кабинет</span><i class="sk"></i><i class="sk"></i><i class="sk"></i></div>';
  try { if (S.token) await refresh(); else st.cat = await S.catalog().catch(() => null); show(); }
  catch (e) { if (e.status === 401) { st.note = 'Сессия закончилась. Войдите снова: корзина на месте.'; S.who(''); return show(); } box.innerHTML = `<div class="ac-e"><h2>Кабинет не загрузился</h2><p>${esc(e.message)}</p><div class="acts"><button type="button" class="btn pri">Повторить</button></div></div>`; $('.btn').onclick = boot; }
}

// короткие слова не остаются в конце строки, как и на остальных страницах
const tie = () => { const w = document.createTreeWalker(box, 4); for (let n; n = w.nextNode();) if (!n.parentNode.closest('textarea,.ac-n')) n.data = n.data.replace(/(^|[\s(«])([а-яё]{1,3}) /gi, '$1$2\u00a0').replace(/(^|[\s\u00a0])([а-яё]{1,2}) /gi, '$1$2\u00a0'); };
/* ---------- разделы ---------- */
const VIEWS = { home: ['Обзор', el => H.home(el)], orders: ['Мои заказы', orders], cart: ['Корзина', cartView], company: ['Реквизиты', company], profile: ['Профиль и WebConfigurator', profile] }, OUTS = { login: ['Вход', login], register: ['Регистрация', register], cart: VIEWS.cart };
const views = () => st.me ? VIEWS : OUTS;
const cur = () => { const h = location.hash.slice(1); return Object.hasOwn(views(), h) ? h : st.me ? h.startsWith('orders/') ? 'orders' : 'home' : 'login'; };
const go = h => { if (location.hash === '#' + h) show(true); else location.hash = h; };
const cnt = () => cart.count ? ` <b>${cart.count}</b>` : '';
const banner = () => status() === 'pending' ? `<div class="ac-b"><h2>Проверяем компанию</h2><p>Когда менеджер откроет цены, вам придёт письмо на ${esc(st.me.user.email)}. Пока можно собрать корзину и заполнить реквизиты.</p></div>`
  : status() === 'blocked' ? `<div class="ac-b"><h2>Доступ приостановлен</h2><p>Цены и новые заказы сейчас недоступны. Напишите или позвоните менеджеру: ${contacts}.</p></div>` : '';
function show(focus) {
  const v = cur(), V = views(), c = st.me?.company;
  box.innerHTML = `${c ? `<p class="ac-h"><b>${esc(c.name)}</b><span>ИНН ${esc(c.inn)}</span>${c.tier_name ? `<span>Уровень цен: ${esc(c.tier_name)}</span>` : ''}</p>` : ''}<nav class="ac-n" aria-label="Разделы кабинета">${Object.entries(V).filter(([k]) => st.me || k !== 'cart' || cart.count || v === 'cart').map(([k, x]) => `<a href="#${k}"${k === v ? ' aria-current="page"' : ''}>${x[0]}${k === 'cart' ? cnt() : ''}</a>`).join('')}</nav>${banner()}${st.note ? `<p class="rep" role="status">${esc(st.note)}</p>` : ''}<section class="ac-s" aria-labelledby="ac-t"></section>`;
  st.note = ''; const s = $('.ac-s'); V[v][1](s); tie(); if (focus) { const h = $('#ac-t'); h.tabIndex = -1; h.focus({ preventScroll: true }); if (box.getBoundingClientRect().top < 0) box.scrollIntoView(); }
}
addEventListener('hashchange', () => { if (cur() !== 'cart') st.done = null; if (!box.querySelector('.ac-sk,.ac-e')) show(true); });
// вернулись на вкладку: вдруг менеджер открыл цены или сменил статус. Начатый ввод не трогаем
const sync = async () => {
  if (document.hidden || !st.me || Date.now() - st.seen < 15000) return;
  st.seen = Date.now(); const was = JSON.stringify([st.me, st.orders, st.cat]); await refresh().catch(expired);
  if (st.me && was !== JSON.stringify([st.me, st.orders, st.cat]) && !st.done && !$('.ac-ne:not([hidden])') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { S.reload(); show(); }
  else if ($('.ah-u')) $('.ah-u').textContent = `Обновлено в ${new Date(st.seen).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
};
document.addEventListener('visibilitychange', sync); setInterval(() => { if (st.me && status() === 'pending' || /home|orders/.test(cur())) sync(); }, 45e3);

/* ---------- вход ---------- */
const WAIT = 60, pend = () => { try { const c = JSON.parse(S.keep('code')); return c && Date.now() - c.at < 6e5 ? c : null; } catch { return null; } };
const setPend = c => S.keep('code', c && JSON.stringify(c));
const side = '<aside class="ac-a"><h2>Что даёт кабинет</h2><ol><li><h3>Регистрация</h3><p>Нужны ИНН и контакты. Пароль придумывать не надо: вход по коду из письма.</p></li><li><h3>Проверка</h3><p>Менеджер проверит компанию и назначит уровень цен.</p></li><li><h3>Свои цены и заказы</h3><p>Цены видны в каталоге и в сравнении. Заказ, счёт и статус отгрузки хранятся в кабинете.</p></li></ol></aside>';
const frame = (el, h, f) => { el.innerHTML = `<div class="ac-g"><div class="ac-f"><h2 id="ac-t">${h}</h2>${f}</div>${side}</div>`; };
function login(el) {
  if (pend()) return code(el);
  frame(el, 'Вход', `${demoBox()}<p>Введите почту или телефон, указанные при регистрации. Код придёт на почту.</p><form class="form one">${fld('l-login', 'Email или телефон', { name: 'login', ac: 'username' })}<div class="f-end"><button class="btn pri" type="submit">Получить код</button><p class="f-msg" role="status"></p></div></form><p class="ac-q">Ещё нет кабинета? <a href="#register">Зарегистрируйте компанию</a></p>`);
  submit($('form', el), async () => { const login = val('l-login'); await S.api('POST', '/login', { login }); setPend({ login, at: Date.now() }); code(el, true); });
}
// демо: готовые участники вместо писем с кодом
const demoBox = () => S.demo && window.DTDemo?.accounts ? `<div class="ac-dm"><h3>Демо: войти без письма</h3>${DTDemo.accounts.map(([mail, about]) => { const [who, what] = about.split(': '); return `<button type="button" data-as="${esc(mail)}"><b>${esc(who)}</b><span>${esc(mail)}: ${esc(what).replace(/\+7[\d -]+/, '<span class="nw">$&</span>')}</span></button>`; }).join('')}<button type="button" class="lnk" data-reset>Начать демо заново</button></div>` : '';
box.addEventListener('click', async e => {
  const b = e.target.closest('[data-as],[data-reset],[data-req]'); if (!b) return;
  if ('reset' in b.dataset) { DTDemo.reset(); location.reload(); return; }
  if ('req' in b.dataset) { const d = DTDemo.requisites(st.me.company.inn); REQ.forEach(([k]) => { const i = $('#q-' + k); if (i && d[k]) { i.value = st.draft[i.id] = d[k]; fixed(i); } }); return; }
  try { await S.api('POST', '/login', { login: b.dataset.as }); await enter(b.dataset.as, '111111'); } catch (x) { showErr($('form'), x); }
});
async function enter(login, code) {
  S.token = (await S.api('POST', '/code', { login, code })).token;
  setPend(null); Object.keys(st.draft).filter(k => /^[rl]-/.test(k)).forEach(k => forget(k)); history.replaceState(null, '', cart.count ? '#cart' : '#home'); await S.reload(); await boot(); $('#ac-t')?.focus();
}
function register(el) {
  if (pend()?.reg) return code(el);
  frame(el, 'Регистрация компании', `<form class="form">${fld('r-inn', 'ИНН', { name: 'inn', num: 1, max: 14, hint: '10 цифр у компании, 12 у ИП', live: 1 })}${fld('r-company', 'Название компании', { name: 'company', ac: 'organization' })}${fld('r-city', 'Город', { name: 'city', ac: 'address-level2' })}${fld('r-name', 'Контактное лицо, ФИО', { name: 'name', ac: 'name' })}${fld('r-phone', 'Телефон', { name: 'phone', type: 'tel', ac: 'tel' })}${fld('r-email', 'Email', { name: 'email', type: 'email', ac: 'email' })}${fld('r-wc', 'Уже есть аккаунт в WebConfigurator? Укажите\u00a0ID', { name: 'webconf_id', opt: 1, wide: 1, max: 60, hint: 'Если аккаунта нет, создадим его при регистрации' })}<label class="chk wide"><input type="checkbox" id="r-ok" name="consent"> <span>Даю согласие на обработку персональных данных</span></label><div class="wide f-end"><button class="btn pri" type="submit">Зарегистрироваться</button><p class="f-msg" role="status"></p></div></form><p class="ac-q">Уже есть кабинет? <a href="#login">Войдите</a></p>`);
  lookup($('#r-inn'), { name: 'r-company', city: 'r-city' });
  submit($('form', el), async () => {
    const b = { inn: val('r-inn'), company: val('r-company'), city: val('r-city'), name: val('r-name'), phone: val('r-phone'), email: val('r-email'), webconf_id: val('r-wc'), consent: $('#r-ok').checked };
    await S.api('POST', '/register', b); window.DTGoal?.('registration'); setPend({ login: b.email, reg: 1, at: Date.now() }); code(el, true);
  });
}
// подсказка по ИНН: заполняем пустое и то, что подставили сами; введённое человеком не трогаем
const auto = {};
const fillIn = (d, map) => Object.entries(map).forEach(([k, id]) => { const i = $('#' + id); if (i && d[k] && (!i.value.trim() || i.value === auto[id])) { i.value = st.draft[id] = auto[id] = d[k]; if (i.hasAttribute('aria-invalid')) mark(i, ''); } });
function lookup(i, map) {
  const h = $(`#${i.id}-h`), base = h.textContent; let last = '', tm;
  const say = (t, bad) => { h.textContent = t; h.classList.toggle('bad', !!bad); };
  const run = async () => {
    const n = i.value.replace(/\D/g, ''); if (n === last) return; last = n; if (n.length !== 10 && n.length !== 12) return say(base);
    say('Ищем компанию…');
    try { const d = await S.api('GET', '/inn/' + n); if (last !== n || !i.isConnected) return; if (!d.found) return say('Не нашли автоматически, заполните поля сами'); fillIn(d, map); say(d.closed ? `${d.name}: по данным реестра компания закрыта или закрывается. Проверьте ИНН` : `Нашли: ${d.name}`, d.closed); }
    catch (e) { if (last !== n || !i.isConnected) return; say(base); if (e.status === 422) mark(i, e.message); }
  };
  i.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 400); }); if (i.value) run();
}
function code(el, focus) {
  const c = pend(); let tm;
  frame(el, 'Код из письма', `<p>${S.demo ? 'Это демо, писем нет: введите любые 6 цифр.' : `${c.reg ? `Отправили код на <b>${esc(c.login)}</b>.` : c.login.includes('@') ? `Если почта <b>${esc(c.login)}</b> зарегистрирована, код придёт в течение минуты.` : `Если телефон <b class="nw">${esc(c.login)}</b> есть в вашем кабинете, код придёт на почту этого кабинета. Не пришёл? Войдите по почте.`} Не видите письма? Загляните в «Спам».`}</p><form class="form one">${fld('c-code', 'Код, 6 цифр', { name: 'code', num: 1, max: 6, ac: 'one-time-code' })}<div class="f-end"><button class="btn pri" type="submit">Войти</button><p class="f-msg" role="status"></p></div></form><p class="ac-q"><button type="button" class="lnk" data-re></button><button type="button" class="lnk" data-back>${c.reg ? 'Изменить данные' : 'Войти иначе'}</button></p>`);
  const f = $('form', el), i = $('#c-code'), re = $('[data-re]', el); i.value = ''; forget('c-code');
  const tick = () => { const s = WAIT - Math.floor((Date.now() - c.at) / 1000); re.setAttribute('aria-disabled', s > 0); re.textContent = s > 0 ? `Отправить ещё раз через ${s} с` : 'Отправить код ещё раз'; if (s <= 0 || !re.isConnected) clearInterval(tm); };
  tick(); tm = setInterval(tick, 1000);
  re.onclick = async () => { if (Date.now() - c.at < WAIT * 1000) return; const m = $('.f-msg', f); try { await S.api('POST', '/login', { login: c.login }); c.at = Date.now(); setPend(c); m.className = 'f-msg'; m.textContent = 'Отправили новый код. Прежний больше не действует.'; tick(); tm = setInterval(tick, 1000); i.focus(); } catch (e) { showErr(f, e); } };
  $('[data-back]', el).onclick = () => { setPend(null); st.draft['l-login'] ??= c.login; go(c.reg ? 'register' : 'login'); };
  submit(f, async () => {
    const v = i.value.replace(/\D/g, ''); if (v.length < 6) throw Object.assign(new Error('Введите 6 цифр из письма'), { status: 1, fields: { code: 'Введите 6 цифр из письма' } });
    try { await enter(c.login, v); } catch (e) { if (e.status === 401) { setTimeout(() => i.select()); e.fields = { code: e.message }; e.message = ''; } throw e; }
  });
  i.addEventListener('input', () => { if (i.value.replace(/\D/g, '').length === 6) f.requestSubmit(); });
  tie(); if (focus) i.focus();
}

/* ---------- корзина ---------- */
const slugHref = i => i.kind === 'special' ? `${R}#${i.slug}` : `${R}catalog/${i.slug}/`;
const lines = () => { const by = Object.fromEntries((st.cat?.items || []).map(i => [i.sku, i])); return Object.entries(cart.all()).map(([sku, qty]) => ({ sku, qty, it: by[sku] })); };
const total = l => l.some(x => x.it.price == null) ? null : l.reduce((s, x) => s + x.it.price * x.qty, 0);
const sum = n => n === null ? 'уточнит менеджер' : money(n);
function cartView(el) {
  if (st.done) return done(el);
  if (!cart.count) { el.innerHTML = '<h2 id="ac-t">Корзина пуста</h2><p class="ac-p">Добавьте трекеры и датчики из каталога: кнопка «В заказ» есть в каждой карточке.</p><div class="acts"><a class="btn pri" href="' + R + 'catalog/">Открыть каталог</a></div>'; if (st.cat) H.extras(el); return; }
  if (!st.cat) { el.innerHTML = `<h2 id="ac-t">Корзина</h2><p class="ac-p">Не удалось загрузить каталог. Корзина на месте: ${many(cart.count, 'позиция', 'позиции', 'позиций')}.</p><div class="acts"><button type="button" class="btn pri">Повторить</button></div>`; $('.btn', el).onclick = boot; return; }
  const gone = lines().filter(x => !x.it); if (gone.length) { gone.forEach(x => cart.set(x.sku, 0)); el.insertAdjacentHTML('beforebegin', `<p class="rep" role="status">Убрали из корзины то, что больше не продаётся: ${gone.map(x => esc(x.sku)).join(', ')}.</p>`); return cartView(el); }
  const l = lines(), ok = status() === 'approved', req = ok && !st.me.company.requisites_ok;
  const panel = { guest: `<h3>Чтобы отправить заказ, нужен кабинет</h3><p>Менеджер проверит компанию и откроет ваши цены. Корзина сохранится.</p><div class="acts"><a class="btn pri" href="#register">Зарегистрироваться</a><a class="btn" href="#login">Войти</a></div>`, pending: '<h3>Заказ откроется после проверки</h3><p>Корзина сохранится. Чтобы не ждать потом, заполните реквизиты для счёта сейчас.</p><div class="acts"><a class="btn" href="#company">Заполнить реквизиты</a></div>', blocked: `<h3>Заказ сейчас недоступен</h3><p>Доступ приостановлен. Свяжитесь с менеджером: ${contacts}.</p>` }[status()];
  el.innerHTML = `<h2 id="ac-t">Корзина</h2><form class="ac-c"><div><ul class="ci">${l.map(x => `<li data-sku="${esc(x.sku)}"><div class="ci-n"><a href="${esc(slugHref(x.it))}">${esc(x.it.name)}</a>${ok ? `<span>${x.it.price === null ? 'Цену уточнит менеджер' : `${money(x.it.price)} за шт.`}</span>` : ''}</div>${S.stepper(x.qty, x.it.name)}${ok ? '<b class="ci-s"></b>' : ''}<button type="button" class="ib" data-del aria-label="Убрать: ${esc(x.it.name)}">${X}</button></li>`).join('')}</ul>${req ? `<fieldset class="ac-r"><legend>Реквизиты для счёта</legend><p>Нужны один раз, потом их можно изменить в разделе «Реквизиты».</p><div class="form">${reqFields()}</div></fieldset>` : ''}${ok ? `<div class="ac-m">${fld('o-comment', 'Комментарий к заказу', { area: 1, opt: 1, hint: 'Например: диапазон EMEA или LATAM, прошивка под Wialon или DuoTEC Monitor' })}</div>` : ''}</div><aside class="ac-t">${ok ? '<dl><div><dt>Позиций</dt><dd data-n></dd></div><div class="tot"><dt>Итого</dt><dd data-sum></dd></div></dl><button class="btn pri" type="submit">Отправить заказ</button><p class="f-msg" role="status"></p><p class="note">Это заявка, платить сейчас не нужно. Менеджер проверит заказ и выставит счёт.</p>' : panel}</aside></form>`;
  if (req) prefill();
  const f = $('form', el); f.addEventListener('submit', e => e.preventDefault());
  if (ok) { const c = $('#o-comment'); c.value ||= S.keep('comment') || ''; c.addEventListener('input', () => S.keep('comment', c.value || null)); submit(f, () => order(f)); }
  f.addEventListener('change', e => { const li = e.target.closest('[data-sku]'); if (li) cart.set(li.dataset.sku, S.qty(e.target)); });
  $$('.stp input', el).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); i.dispatchEvent(new Event('change', { bubbles: true })); } }));
  f.addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; const li = b.closest('li'), k = $$('.ci li', el).indexOf(li), name = $('a', li).textContent; cart.set(li.dataset.sku, 0); S.say(`${name}: убрано из корзины`); const r = $$('[data-del]')[Math.min(k, $$('[data-del]').length - 1)]; if (r) r.focus(); else { const h = $('#ac-t'); h.tabIndex = -1; h.focus(); } });
  H.extras(el); sums();
}
function sums() {
  const l = lines(), by = Object.fromEntries(l.map(x => [x.sku, x]));
  $$('.ci li').forEach(li => { const x = by[li.dataset.sku], s = $('.ci-s', li), i = $('input', li); if (+i.value !== x.qty) i.value = x.qty; $('[data-d="-1"]', li).setAttribute('aria-disabled', x.qty < 2); if (s) s.textContent = x.it.price === null ? '' : money(x.it.price * x.qty); });
  if ($('[data-sum]')) { const t = total(l), d = $('[data-sum]'); d.textContent = sum(t); d.classList.toggle('ask', t === null); $('[data-n]').textContent = l.length; }
}
document.addEventListener('shop:cart', () => {
  const a = $('.ac-n [href="#cart"]'); if (a) a.innerHTML = 'Корзина' + cnt(); if (cur() !== 'cart' || !$('.ac-s') || st.done) return;
  const now = Object.keys(cart.all()).join(), shown = $$('.ci li').map(l => l.dataset.sku).join(); if (now === shown && now) sums(); else $('.ac-n') && show();
});
// ключ живёт, пока этот же заказ не принят: повторная отправка после обрыва связи не создаст второй
const orderKey = mark => { let k; try { k = JSON.parse(S.keep('order')); } catch {} if (k?.mark !== mark) { k = { mark, key: [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('') }; S.keep('order', JSON.stringify(k)); } return k.key; };
async function order(f) {
  if ($('.ac-r', f)) { await S.api('PUT', '/me/requisites', reqValues()); st.me.company.requisites = reqValues(); st.me.company.requisites_ok = true; REQ.forEach(r => forget('q-' + r[0])); $('.ac-r', f).remove(); }
  const items = lines().map(x => ({ sku: x.sku, qty: x.qty, price: x.it.price })), comment = val('o-comment');
  try {
    const { order: o } = await S.api('POST', '/orders', { key: orderKey(JSON.stringify([st.me.company.id, items.map(i => [i.sku, i.qty]), comment])), items, comment });
    window.DTGoal?.('order'); S.keep('order', null); S.keep('comment', null); forget('o-comment'); st.done = o; st.orders = [o, ...(st.orders || []).filter(x => x.id !== o.id)]; cart.clear(); show(true);
  } catch (e) {
    if (!e.status) { e.message = 'Не дождались ответа сервера. Нажмите «Отправить заказ» ещё раз: повторно заказ не создастся.'; throw e; }
    if (!e.need && e.status !== 403) throw e;
    // сервер знает новее: перечитываем цены, каталог и реквизиты, показываем корзину заново
    st.me && await refresh(); S.reload(); st.note = e.need === 'cart' ? '' : e.message; show(); $('.rep')?.scrollIntoView({ block: 'center' });
  }
}
function done(el) {
  const o = st.done;
  el.innerHTML = `<div class="ac-d"><h2 id="ac-t">Заказ ${esc(o.number)} принят</h2><p>${many(o.items.length, 'позиция', 'позиции', 'позиций')}, итого: <b>${sum(o.total)}</b></p><ol><li><b>Менеджер проверит заказ</b><span>Если появятся вопросы, свяжется с вами.</span></li><li><b>Выставит счёт</b><span>PDF появится в заказе. О каждом новом статусе придёт письмо.</span></li><li><b>После оплаты отгрузим</b><span>Статус и трек-номер будут в разделе «Мои заказы».</span></li></ol><div class="acts"><a class="btn pri" href="#orders">Мои заказы</a><a class="btn" href="${R}catalog/">Вернуться в каталог</a></div></div>`;
}

/* ---------- заказы ---------- */
const STEPS = ['new', 'processing', 'invoiced', 'paid', 'assembling', 'shipped'], NEXT = { new: 'Менеджер проверит заказ и выставит счёт.', processing: 'Менеджер занимается заказом. Счёт появится здесь.', invoiced: 'Счёт готов. Когда оплата придёт, статус обновится.', paid: 'Оплата получена, передаём заказ в сборку.', assembling: 'Собираем заказ. Когда отправим, здесь появится трек-номер.', shipped: 'Заказ отгружен.' };
const day = s => new Date(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
// отсрочка: заказ собирают или уже отправили, а оплаты ещё нет
const owed = o => o.payment_status === 'unpaid' && ['assembling', 'shipped'].includes(o.status);
const track = o => {
  if (o.status === 'cancelled') return `<p class="ac-p">Заказ отменён${o.events.length ? ` ${date(o.events.at(-1).at).replace(/\.$/, '')}` : ''}. Если это ошибка, свяжитесь с менеджером: ${contacts}.</p>`;
  const n = STEPS.indexOf(o.status), at = s => o.events.filter(e => e.status === s).at(-1)?.at, text = [o.prices_hidden && n < 3 ? '' : NEXT[o.status], owed(o) ? 'Оплата пока не поступила.' : ''].filter(Boolean).join(' ');
  return `<ol class="trk">${STEPS.map((s, i) => { const wait = s === 'paid' && owed(o), t = i <= n && !wait && at(s); return `<li class="${wait || i > n ? '' : i < n || s === 'shipped' ? 'ok' : 'now'}"${i === n ? ' aria-current="step"' : ''}><b>${S.STATUS[s]}</b>${t ? `<time datetime="${esc(t)}">${day(t)}</time>` : ''}</li>`; }).join('')}</ol>${text ? `<p class="ac-p">${text}</p>` : ''}`;
};
// счёт заменили, если файл новее отметки «Счёт выставлен»
const bill = o => { if (!o.invoice) return ''; const e = o.events.find(e => e.status === 'invoiced'), again = e && new Date(o.invoice.at) - new Date(e.at) > 60000; return `${o.invoice.number ? `№ ${esc(o.invoice.number)} ` : ''}${again ? `обновлён ${date(o.invoice.at)}${o.payment_status === 'unpaid' && o.status !== 'cancelled' ? ', оплачивайте по новому файлу' : ''}` : `от ${date(o.invoice.at)}`}`; };
const facts = o => {
  const t = o.tracking, l = [o.invoice && ['Счёт', bill(o)], o.payment_status === 'paid' && o.status !== 'paid' && ['Оплата', 'Получена'],
    t && ['Доставка', `${[t.carrier && esc(t.carrier), t.number && `трек-номер <span class="nw">${esc(t.number)}</span>`].filter(Boolean).join(', ')}${/^https?:\/\//i.test(t.url || '') ? ` <a class="nw" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">Отследить${OUT}</a>` : ''}`], o.comment && ['Комментарий', `<span class="pre">${esc(o.comment)}</span>`]].filter(Boolean);
  return l.length ? `<dl class="o-f">${l.map(x => `<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')}</dl>` : '';
};
// компания на проверке или заблокирована: сервер не отдаёт цены и счета
const HIDDEN = { pending: 'Цены и счета в заказах скрыты, пока менеджер проверяет компанию.', blocked: 'Доступ приостановлен, поэтому цены и счета в заказах скрыты.' };
const table = o => o.prices_hidden ? `<table class="o-i two"><thead><tr><th scope="col">Товар</th><th scope="col">Кол-во</th></tr></thead><tbody>${o.items.map(i => `<tr><th scope="row">${esc(i.name)}</th><td>${i.qty} шт.</td></tr>`).join('')}</tbody></table>`
  : `<table class="o-i"><thead><tr><th scope="col">Товар</th><th scope="col">Кол-во</th><th scope="col">Цена</th><th scope="col">Сумма</th></tr></thead><tbody>${o.items.map(i => `<tr><th scope="row">${esc(i.name)}</th><td data-l="Кол-во">${i.qty}</td>${i.price === null ? '<td class="no">цена уточняется</td><td></td>' : `<td>${money(i.price)}</td><td>${money(i.price * i.qty)}</td>`}</tr>`).join('')}</tbody></table>`;
const invoice = async (o, b, m) => {
  if (b.ariaDisabled === 'true') return; b.ariaDisabled = 'true'; m.className = 'f-msg wait'; m.textContent = 'Скачиваем…';
  try { const u = URL.createObjectURL(await S.api('GET', `/orders/${o.id}/invoice`, undefined, { blob: true })), a = document.createElement('a'); a.href = u; a.download = `Счёт ${o.invoice.number || o.number}.pdf`.replace(/[\\/:*?"<>|]/g, '-'); a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); m.className = 'f-msg'; m.textContent = 'Счёт скачан'; } catch (e) { if (expired(e)) return; m.className = 'f-msg err'; m.textContent = e.message; }
  b.ariaDisabled = null;
};
function orders(el) {
  const want = st.orders.find(o => location.hash === `#orders/${o.id}`)?.id;
  if (!st.orders.length) { el.innerHTML = `<h2 id="ac-t">Заказов пока нет</h2><p class="ac-p">${status() === 'approved' ? 'Добавьте оборудование из каталога в корзину и отправьте заказ. Здесь появятся его статус и счёт.' : 'Здесь появятся ваши заказы, их статусы и счета.'}</p><div class="acts">${cart.count ? '<a class="btn pri" href="#cart">Перейти в корзину</a>' : ''}<a class="btn${cart.count ? '' : ' pri'}" href="${R}catalog/">Открыть каталог</a></div>`; return; }
  el.innerHTML = `<h2 id="ac-t">Мои заказы</h2>${st.orders.some(o => o.prices_hidden) ? `<p class="ac-p">${HIDDEN[status()] || ''}</p>` : ''}<div class="ords">${st.orders.map((o, k) => `<details class="ord" data-o="${o.id}"${(want ? o.id === want : !k) ? ' open' : ''}><summary><b>${esc(o.number)}</b><time datetime="${esc(o.created_at)}">${date(o.created_at)}</time><span class="stt s-${esc(o.status)}">${esc(S.STATUS[o.status] || o.status)}</span><span class="o-t">${o.prices_hidden ? 'Цены скрыты' : o.total === null ? 'Сумму уточнит менеджер' : money(o.total)}</span></summary><div class="o-b">${track(o)}${facts(o)}${table(o)}<div class="acts">${o.invoice ? '<button type="button" class="btn sm pri" data-inv>Скачать счёт</button>' : ''}${status() === 'blocked' ? '' : '<button type="button" class="btn sm" data-rep>Повторить заказ</button>'}<p class="f-msg" role="status"></p></div></div></details>`).join('')}</div>`;
  $$('.ord', el).forEach(d => {
    const o = st.orders.find(x => x.id === +d.dataset.o), m = $('.f-msg', d), inv = $('[data-inv]', d);
    if (inv) inv.onclick = () => invoice(o, inv, m);
    if (o.id === want) requestAnimationFrame(() => d.scrollIntoView({ block: 'center' }));
    const rep = $('[data-rep]', d); if (rep) rep.onclick = () => { const on = new Set(st.cat.items.map(i => i.sku)), no = o.items.filter(i => !on.has(i.sku)), yes = o.items.filter(i => on.has(i.sku)); if (!yes.length) { m.className = 'f-msg err'; m.textContent = 'Товары из этого заказа больше не продаются'; return; } yes.forEach(i => cart.add(i.sku, i.qty)); st.note = `Товары из заказа ${o.number} добавлены в корзину${status() === 'approved' ? ', цены текущие' : ''}.${no.length ? ` Больше не продаются: ${no.map(i => i.name).join(', ')}.` : ''}`; go('cart'); };
  });
}

/* ---------- реквизиты ---------- */
const REQ = [['kpp', 'КПП', { num: 1, max: 9 }], ['ogrn', 'ОГРН', { num: 1, max: 15 }], ['legal_address', 'Юридический адрес', { wide: 1 }], ['bank', 'Банк', { wide: 1 }], ['bik', 'БИК', { num: 1, max: 9 }], ['corr_account', 'Корреспондентский счёт', { num: 1, max: 20 }], ['account', 'Расчётный счёт', { num: 1, max: 20, wide: 1 }]];
const ip = () => st.me.company.inn.length === 12, reqList = () => REQ.filter(r => r[0] !== 'kpp' || !ip());
const reqFields = () => (S.demo && window.DTDemo?.requisites ? '<p class="wide"><button type="button" class="lnk" data-req>Демо: подставить вымышленные реквизиты</button></p>' : '') + reqList().map(([k, n, o]) => fld('q-' + k, k === 'ogrn' && ip() ? 'ОГРНИП' : n, { ...o, name: k, max: o.max && o.max + 8, v: st.me.company.requisites[k] })).join('');
const reqValues = () => Object.fromEntries(reqList().map(([k, , o]) => [k, o.num ? val('q-' + k).replace(/\s/g, '') : val('q-' + k)]));
const prefill = async () => { if (st.inn || Object.values(st.me.company.requisites).some(Boolean)) return; st.inn = 1; const d = await S.api('GET', '/inn/' + st.me.company.inn).catch(() => ({})); if (d.found) fillIn(d, { kpp: 'q-kpp', ogrn: 'q-ogrn', legal_address: 'q-legal_address' }); };
/* Контакты: один блок на две вкладки. Почта это вход, поэтому новую подтверждают кодом */
const contactBox = () => { const u = st.me.user; return `<form class="form" data-f="me">${fld('p-name', 'Контактное лицо, ФИО', { name: 'name', ac: 'name', v: u.name, wide: 1 })}${fld('p-phone', 'Телефон', { name: 'phone', type: 'tel', ac: 'tel', v: u.phone })}<div class="ac-em"><span>Почта для входа и писем о заказах</span><b>${esc(u.email)}</b><button type="button" class="lnk" data-mail aria-expanded="false">Изменить почту</button></div><div class="wide f-end"><button class="btn pri" type="submit">Сохранить контакты</button><p class="f-msg" role="status"></p></div></form><div class="ac-ne" hidden></div>`; };
function contactsOn(el) {
  submit($('[data-f=me]', el), async () => { const name = val('p-name'), phone = val('p-phone'); await S.api('PATCH', '/me', { name, phone }); forget('p-name', 'p-phone'); Object.assign(st.me.user, { name, phone }); $$('[data-f=me] [aria-invalid]', el).forEach(i => mark(i, '')); return 'Контакты сохранены'; });
  const b = $('[data-mail]', el), d = $('.ac-ne', el), close = () => { d.hidden = true; d.innerHTML = ''; b.setAttribute('aria-expanded', false); forget('e-mail', 'e-code'); };
  const ask = () => {
    d.innerHTML = `<form class="form one">${fld('e-mail', 'Новая почта', { name: 'email', type: 'email', ac: 'email', hint: 'Пришлём на неё код. До подтверждения вход останется по прежней почте.' })}<div class="f-end"><button class="btn pri" type="submit">Получить код</button><button class="btn txt" type="button" data-no>Отмена</button><p class="f-msg" role="status"></p></div></form>`;
    $('[data-no]', d).onclick = () => { close(); b.focus(); }; $('#e-mail').focus();
    submit($('form', d), async () => { const email = val('e-mail').toLowerCase(); await S.api('POST', '/me/email', { email }); confirm(email); });
  };
  const confirm = email => {
    d.innerHTML = `<form class="form one"><p>${S.demo ? 'Это демо, писем нет: введите любые 6 цифр.' : `Отправили код на <b>${esc(email)}</b>, он действует 10 минут. Если письма нет, посмотрите в спаме и проверьте, не занята ли эта почта другим кабинетом.`}</p>${fld('e-code', 'Код из письма, 6 цифр', { name: 'code', num: 1, max: 6, ac: 'one-time-code' })}<div class="f-end"><button class="btn pri" type="submit">Подтвердить почту</button><button class="btn txt" type="button" data-no>Другая почта</button><p class="f-msg" role="status"></p></div></form>`;
    $('[data-no]', d).onclick = () => { forget('e-code'); ask(); }; $('#e-code').focus();
    submit($('form', d), async () => { await S.api('POST', '/me/email/code', { email, code: val('e-code') }); st.me.user.email = email; $('.ac-em b', el).textContent = email; close(); const m = $('[data-f=me] .f-msg', el); m.className = 'f-msg'; m.textContent = 'Почта изменена. Входите теперь по ней.'; b.focus(); });
  };
  b.onclick = () => { if (!d.hidden) return close(); d.hidden = false; b.setAttribute('aria-expanded', true); ask(); };
}
const EDO_OPS = ['Диадок', 'Saby (СБИС)', 'Такском', 'Калуга Астрал', 'Другой'];   // как в server/app.mjs
function company(el) {
  const c = st.me.company, op = st.draft['q-edo-op'] ?? c.edo.operator;
  el.innerHTML = `<h2 id="ac-t">Реквизиты компании</h2><dl class="ac-dl"><div><dt>Название</dt><dd>${esc(c.name)}</dd></div><div><dt>ИНН</dt><dd>${esc(c.inn)}</dd></div><div><dt>Город</dt><dd>${esc(c.city)}</dd></div></dl><p class="note">Чтобы изменить название, ИНН или город, напишите менеджеру: <a href="mailto:${D.mail}">${D.mail}</a>.</p><section class="ac-w"><h3>Контакты</h3>${contactBox()}</section><section class="ac-w"><h3>Платёжные реквизиты</h3><form class="form" data-f="req">${reqFields()}<div class="wide f-end"><button class="btn pri" type="submit">Сохранить реквизиты</button><p class="f-msg" role="status"></p></div></form></section><section class="ac-w"><h3>Электронный документооборот (ЭДО)</h3><p class="note">Укажите, если хотите получать документы через ЭДО. Можно выбрать только оператора: найдём вас по ИНН.</p><form class="form" data-f="edo"><div class="fld"><label for="q-edo-op">Оператор</label><select id="q-edo-op" name="operator"><option value="">Не используем</option>${EDO_OPS.map(x => `<option${x === op ? ' selected' : ''}>${x}</option>`).join('')}</select></div>${fld('q-edo-id', 'Идентификатор участника ЭДО', { name: 'id', opt: 1, max: 100, v: c.edo.id, hint: 'Есть в личном кабинете оператора' })}<div class="wide f-end"><button class="btn pri" type="submit">Сохранить ЭДО</button><p class="f-msg" role="status"></p></div></form></section>`;
  prefill(); contactsOn(el);
  submit($('[data-f=edo]', el), async () => { const v = { operator: val('q-edo-op'), id: val('q-edo-id').replace(/\s/g, '') }; await S.api('PUT', '/me/edo', v); c.edo = v; forget('q-edo-op', 'q-edo-id'); $$('[data-f=edo] [aria-invalid]', el).forEach(i => mark(i, '')); return 'Данные ЭДО сохранены'; });
  submit($('[data-f=req]', el), async () => { const r = reqValues(); await S.api('PUT', '/me/requisites', r); Object.assign(c.requisites, r); c.requisites_ok = true; REQ.forEach(x => forget('q-' + x[0])); $$('[aria-invalid]', el).forEach(i => mark(i, '')); return 'Реквизиты сохранены'; });
}

/* ---------- профиль ---------- */
const WC = { claimed: 'Вы указали этот ID сами, мы его проверяем.', linked: 'Компания привязана.', created: 'Компанию в WebConfigurator создали при регистрации.', pending: 'Подключаем компанию к WebConfigurator. ID появится здесь.', failed: 'Создать компанию автоматически не получилось. Менеджер сделает это сам.' };
function profile(el) {
  const { user: u, company: c } = st.me;
  el.innerHTML = `<h2 id="ac-t">Профиль и WebConfigurator</h2><div class="ac-pf"><div>${contactBox()}</div><div class="ac-wc"><h3>WebConfigurator</h3><p class="ac-id"><span>ID компании</span>${c.webconf_id ? esc(c.webconf_id) : 'пока нет'}</p><p>${WC[c.webconf_state] || ''}</p>${c.webconf_id ? '' : `<form class="form one" data-f="wc">${fld('p-wc', 'Уже есть аккаунт в WebConfigurator? Укажите\u00a0ID', { name: 'webconf_id', opt: 1, max: 60 })}<div class="f-end"><button class="btn sm" type="submit">Сохранить ID</button><p class="f-msg" role="status"></p></div></form>`}<div class="acts"><a class="btn sm" href="https://webconfigurator.ru/" target="_blank" rel="noopener">Открыть WebConfigurator${OUT}</a></div></div></div><div class="ac-x"><button type="button" class="btn sm">Выйти из кабинета</button></div>`;
  contactsOn(el);
  submit($('[data-f=wc]', el), async () => { const wc = val('p-wc'); if (!wc) throw new S.ApiError(422, { error: 'Укажите ID', fields: { webconf_id: 'Укажите ID' } }); await S.api('PATCH', '/me', { name: u.name, phone: u.phone, webconf_id: wc }); forget('p-wc'); st.me = await S.api('GET', '/me'); st.note = 'ID сохранён, мы его проверим.'; show(); });
  $('.ac-x .btn', el).onclick = async () => { await S.api('POST', '/logout').catch(() => {}); S.token = null; st.me = st.orders = st.inn = null; st.draft = {}; S.keep('comment', null); S.keep('order', null); S.who(''); await S.reload(); st.cat = await S.catalog().catch(() => null); st.note = 'Вы вышли из кабинета.'; history.replaceState(null, '', '#login'); show(true); };
}
const H = window.DTHome({ S, st, R, many, NEXT, go, status, invoice });
boot();
})();
