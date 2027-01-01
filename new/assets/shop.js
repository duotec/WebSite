/* Витрина магазина: кнопки в шапке, цены и «В заказ» в карточках, цены в сравнении. Поля количества нужны и кабинету (account.js) */
(() => {
const S = window.DTShop, html = document.documentElement, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
html.classList.toggle('shop', S.on); html.classList.toggle('demo', S.demo);
if (!S.on) return;
$$('template[data-shop-a]').forEach(t => t.replaceWith(t.content));
const R = document.body.dataset.root, { esc, cart } = S, account = R + 'account/';
const say = document.createElement('p'); say.className = 'vh'; say.setAttribute('role', 'status'); document.body.append(say);
S.say = t => { say.textContent = ''; setTimeout(() => { say.textContent = t; }, 60); };

/* поле количества: − число +. После любого изменения на input срабатывает change */
S.stepper = (n, name, min = 1) => `<span class="stp"><button type="button" data-d="-1" aria-label="Меньше: ${esc(name)}">−</button><input type="text" inputmode="numeric" maxlength="6" value="${n}" data-min="${min}" aria-label="Количество: ${esc(name)}"><button type="button" data-d="1" aria-label="Больше: ${esc(name)}">+</button></span>`;
document.addEventListener('click', e => {
  const b = e.target.closest('.stp button'); if (!b) return;
  const i = $('input', b.parentNode), n = Math.max(+i.dataset.min, Math.min(100000, (parseInt(i.value, 10) || 0) + +b.dataset.d));
  if (n !== +i.value) { i.value = n; i.dispatchEvent(new Event('change', { bubbles: true })); }
});
const read = i => { const n = parseInt(i.value.replace(/\D/g, ''), 10); return i.value = Number.isNaN(n) ? Math.max(1, +i.dataset.min) : Math.max(+i.dataset.min, Math.min(100000, n)); };
S.qty = read;

/* шапка */
// прошлый доступ показываем сразу, чтобы карточки не меняли высоту, пока идёт ответ
let access = S.token ? S.keep('access') || '' : 'guest';
const roles = $$('.demo-s [data-enter]'), enter = $$('.b2b,.b2b-t'), base = enter.map(a => a.innerHTML);
const head = () => {
  const n = cart.count, c = $('.cart'), m = access === 'manager', who = S.token ? m ? 'Панель менеджера' : S.keep('who') || 'Кабинет' : '';
  $('b', c).hidden = !n; $('b', c).textContent = n > 99 ? '99+' : n; c.setAttribute('aria-label', n ? `Корзина, позиций: ${n}` : 'Корзина'); c.hidden = m;
  enter.forEach((a, i) => { if (!who) a.innerHTML = base[i]; else if ($('span', a)) $('span', a).textContent = who; else a.textContent = who; a.classList.toggle('in', !!who); if (who) a.title = who; else a.removeAttribute('title'); a.href = m ? R + 'manager/' : account; });
  roles.forEach(b => { b.hidden = !!who && b.dataset.enter.startsWith('manager') === m; });
};
// кабинет сообщает имя компании после входа и пустую строку после выхода
S.who = name => { S.keep('who', name || null); if (!S.token) { S.keep('access', null); access = 'guest'; } head(); };

/* демо: вход одним нажатием из жёлтой строки и из панели менеджера */
S.enter = async (login, path) => {
  S.token = null; await S.api('POST', '/login', { login }); S.token = (await S.api('POST', '/code', { login, code: '111111' })).token; ['who', 'access'].forEach(k => S.keep(k, null));
  const to = new URL(path ? R + path : login.startsWith('manager') ? R + 'manager/' : account, location.href);
  if (to.pathname !== location.pathname) return location.assign(to);
  history.replaceState(null, '', to); location.reload();
};
roles.forEach(b => { b.onclick = () => S.enter(b.dataset.enter).catch(e => { b.textContent = e.message; }); });

const guide = $('.demo-s [data-guide]');
if (S.demo && guide) guide.onclick = () => S.api('GET', '/health').then(() => DTDemo.guide()).catch(e => { guide.textContent = e.message; });

const shareB = $('.demo-s [data-share]'), got = /^#demo=([\w-]+)$/.exec(location.hash);
if (S.demo && shareB) shareB.onclick = () => S.api('GET', '/health').then(() => DTDemo.share()).catch(e => { shareB.textContent = e.message; });
// Ссылка от коллеги: содержимое сразу убираем из адреса, чтобы обновление страницы не спрашивало снова
if (S.demo && got) { history.replaceState(null, '', location.pathname + location.search); S.api('GET', '/catalog').catch(() => {}).then(() => DTDemo.openLink(got[1])); }

/* поиск Ctrl K: личная цена у товаров и переходы в кабинет */
const GO = [['account/#home', 'Обзор кабинета', 'обзор кабинет ход заказов'], ['account/#orders', 'Мои заказы', 'мои заказы заказ счёт счет трек'], ['account/#cart', 'Корзина и быстрый заказ', 'корзина быстрый заказ список excel'], ['account/#company', 'Реквизиты', 'реквизиты инн банк']];
document.addEventListener('search:draw', ({ detail: { box, raw } }) => {
  if (!S.token || access === 'manager' || access === 'guest') return;
  if (access === 'approved' && cat) $$('a[href*="catalog/"]', box).forEach(a => { const i = cat.items.find(i => a.getAttribute('href').endsWith(`catalog/${i.slug}/`)); if (i) a.insertAdjacentHTML('beforeend', `<span class="sd-p">${i.price === null ? 'по запросу' : S.money(i.price)}</span>`); });
  const q = raw.toLowerCase(), l = GO.filter(x => q.length > 2 && x[2].split(' ').some(w => w.startsWith(q)) || /^dt-?\d/.test(q) && x[1] === 'Мои заказы'); if (!l.length) return;
  if (!$('[role=option]', box)) box.innerHTML = '';
  box.setAttribute('role', 'listbox'); $('#sq').setAttribute('aria-expanded', true);
  box.insertAdjacentHTML('afterbegin', `<h3 role="presentation">Кабинет</h3>${l.map((x, i) => `<a role="option" aria-selected="false" id="sk-${i}" href="${R}${x[0]}"><b>${x[1]}</b></a>`).join('')}`);
});

/* цены */
const PLATE = { guest: [`${account}#register`, 'Цена после регистрации B2B'], pending: [account, 'Оптовая цена\u00a0— после\u00a0проверки компании'], blocked: [account, 'Доступ к ценам приостановлен'], manager: [R + 'manager/', 'Цены видны в панели менеджера'] };
const plate = () => { const p = PLATE[access] || PLATE.guest; return `<a href="${p[0]}">${p[1]}</a>`; };
const price = p => p === null ? '<b class="ask-p">Цену уточнит менеджер</b>' : `<b>${S.money(p)}</b>`;
const slots = $$('[data-buy]').map(el => ({ el, sku: el.dataset.buy, name: el.closest('article,.mcw,.pd-t')?.querySelector('h1,h3,h4')?.firstChild.textContent.trim() || el.dataset.buy }));
slots.forEach(s => { s.el.innerHTML = `<p class="buy-p"></p><div class="buy-a">${S.stepper(1, s.name)}<button type="button" class="btn sm pri" data-add>В заказ</button><a class="btn sm" href="${account}#cart" hidden></a></div>`; s.at = 0; });
const drawSlot = s => {
  const n = cart.all()[s.sku] || 0, i = $('.stp input', s.el), add = $('[data-add]', s.el), a = $('.buy-a>a', s.el), was = document.activeElement === add;
  add.hidden = !!n; a.hidden = !n; i.dataset.min = n ? 0 : 1; $('[data-d="-1"]', s.el).setAttribute('aria-disabled', !n && +i.value < 2);
  if (n) { i.value = n; a.innerHTML = n > 999 ? 'В корзине' : `<i>В корзине:</i> ${n}`; if (was) a.focus({ preventScroll: true }); } else if (s.n) i.value = 1;
  s.n = n;
};
const drawPrices = cat => {
  const items = cat && Object.fromEntries(cat.items.map(i => [i.sku, i]));
  slots.forEach(s => {
    const it = items?.[s.sku], p = $('.buy-p', s.el); if (cat) s.el.hidden = !it;
    p.innerHTML = access === 'approved' ? it ? price(it.price) + (it.price === null ? '' : '<small>ваша цена</small>') : cat ? '' : '<i class="sk"></i>' : access ? plate() : access === null ? 'Нет связи. <button type="button" data-again>Повторить</button>' : '<i class="sk"></i>';
    $('.buy-a', s.el).hidden = access === 'blocked' || access === 'manager';
  });
};
slots.forEach(s => {
  s.el.addEventListener('click', e => {
    if (e.target.closest('[data-again]')) return load(true);
    if (e.target.closest('[data-add]')) { const n = read($('.stp input', s.el)); s.at = Date.now(); cart.set(s.sku, n); S.say(`${s.name}: добавлено в корзину, ${n} шт.`); }
    // второй клик двойного нажатия приходится уже на ссылку
    if (e.target.closest('.buy-a>a') && Date.now() - s.at < 700) e.preventDefault();
  });
  $('.stp input', s.el).addEventListener('change', e => { const n = read(e.target); if (!s.n) return drawSlot(s); cart.set(s.sku, n); S.say(n ? `${s.name}: в корзине ${n} шт.` : `${s.name}: убрано из корзины`); });
});

/* строка цен в таблице сравнения: cols — массив колонок, в каждой id моделей */
const cmp = $('#cmp');
let cat = null;
const drawCmp = () => {
  if (!cmp?.cols) return; $('.cp', cmp)?.remove(); if (!cmp.cols.length) return;
  const by = Object.fromEntries((cat?.items || []).map(i => [i.slug, i])), own = access === 'approved', short = id => window.DT.models.find(m => m.id === id).n.replace('DTM ', '');
  const cell = g => { const l = g.map(id => [short(id), !by[id] ? 'Не продаётся' : by[id].price === null ? 'Уточнит менеджер' : S.money(by[id].price)]); return new Set(l.map(x => x[1])).size === 1 ? l[0][1] : l.map(x => `<p><small>${x[0]}</small>${x[1]}</p>`).join(''); };
  $('thead', cmp).insertAdjacentHTML('afterend', `<tbody class="cp"><tr><th scope="row">${own ? 'Ваша цена' : 'Цена'}</th>${own && cat ? cmp.cols.map(g => `<td>${cell(g)}</td>`).join('') : `<td colspan="${cmp.cols.length}">${access && !own ? plate() : access === null ? 'Не загрузилась' : '<i class="sk"></i>'}</td>`}</tr></tbody>`);
};
cmp?.addEventListener('cmp:draw', drawCmp);

const draw = () => { head(); drawPrices(cat); slots.forEach(drawSlot); drawCmp(); };
async function load(fresh) {
  try { cat = await S.catalog(fresh); access = cat.access; if (access === 'guest' && S.token) { S.token = null; S.keep('who', null); } S.keep('access', S.token ? access : null); } catch { cat = null; access = S.token ? null : 'guest'; }
  draw();
}
S.reload = () => load(true);
document.addEventListener('shop:cart', () => { const c = $('.cart'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); head(); slots.forEach(drawSlot); });
addEventListener('pageshow', e => { if (e.persisted) load(true); });
draw(); load();
})();
