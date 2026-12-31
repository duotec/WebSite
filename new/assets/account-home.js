/* Кабинет: раздел «Обзор», быстрый заказ списком и подбор датчиков к трекерам. Подключает account.js: DTHome(общее) */
(() => {
const V = window.DTViz; if (!V) return;
window.DTHome = A => {
const { S, st, R, many, NEXT, go, status } = A, { esc, cart, money } = S;
const json = id => { try { return JSON.parse(document.getElementById(id).textContent); } catch { return {}; } }, kit = json('ac-kit');
const items = () => st.cat?.items || [], bySku = sku => items().find(i => i.sku === sku);
const price = i => status() !== 'approved' ? '' : i.price == null ? 'цену уточнит менеджер' : money(i.price);

/* ---------- обзор ---------- */
// Сначала то, где ждут клиента: счёт к оплате, потом остальные, новые выше
const active = () => st.orders.filter(o => V.live(o) && o.status !== 'shipped').sort((a, b) => (b.status === 'invoiced') - (a.status === 'invoiced') || b.id - a.id);
function home(el) {
  const l = st.orders, now = active(), hid = status() !== 'approved', due = l.filter(V.due), got = V.models(l.filter(o => o.status === 'shipped')), pcs = got.reduce((s, x) => s + x.qty, 0), all = V.models(l), year = l.filter(o => Date.now() - new Date(o.created_at) < 365 * 864e5);
  const row = o => `<li><div class="ah-o"><a href="#orders/${o.id}">${esc(o.number)}</a><span>${many(o.items.reduce((s, i) => s + i.qty, 0), 'устройство', 'устройства', 'устройств')}</span><b>${hid || o.prices_hidden ? '' : o.total === null ? 'сумму уточнит менеджер' : money(o.total)}</b></div>${V.route(o)}<div class="ah-n"><p>${hid && ['new', 'processing', 'invoiced'].includes(o.status) ? 'Продолжим, когда откроется доступ.' : NEXT[o.status]}</p>${o.invoice ? `<button type="button" class="btn sm pri" data-inv="${o.id}">Скачать счёт</button>` : ''}</div><p class="f-msg" role="status"></p></li>`;
  el.innerHTML = `<h2 id="ac-t" class="vh">Обзор</h2><div class="ah-nt"></div><section class="ah" aria-label="Заказы в работе"><div class="ah-h"><span class="dot"></span><h3>${now.length ? 'Заказы в работе' : l.length ? 'Сейчас всё отгружено' : 'Заказов пока нет'}</h3><span class="ah-u">Обновлено в ${new Date(st.seen).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span></div>
${now.length ? `<ul class="ah-l">${now.slice(0, 3).map(row).join('')}</ul>${now.length > 3 ? `<p class="ah-m"><a href="#orders">Ещё в работе: ${now.length - 3}</a></p>` : ''}` : `<p class="ah-e">${l.length ? 'Новый заказ появится здесь, и вы увидите каждый его шаг.' : 'Отправьте первый заказ, и здесь появится каждый его шаг: от проверки до трек-номера.'}</p><p class="ah-m"><a href="${R}catalog/">Открыть каталог</a></p>`}
${l.length ? `<dl class="ah-f">${hid ? '' : V.fig('К оплате', V.short(V.total(due)), due.length ? many(due.length, 'счёт', 'счёта', 'счетов') : 'неоплаченных счетов нет') + V.fig('Заказано за год', V.short(V.total(year)), many(year.filter(V.live).length, 'заказ', 'заказа', 'заказов'))}${V.fig('Получено устройств', pcs.toLocaleString('ru-RU'), got.length ? many(got.length, 'модель', 'модели', 'моделей') : '')}</dl>` : ''}</section>
<div class="ah-g">${hid ? '' : `<section><h3 id="ah-c">Заказы по месяцам</h3><p class="note">Без отменённых и заказов без суммы.</p>${V.chart(l, 'ah-c')}</section>`}
<section><h3>Моё оборудование</h3>${all.length ? `<ul class="ah-q">${all.slice(0, 6).map(x => { const on = bySku(x.sku); return `<li><div><b>${esc(x.name)}</b><span>${x.qty.toLocaleString('ru-RU')} шт.</span></div>${V.bar(x.qty, all[0].qty)}<div><small>Последний заказ ${S.date(x.at)}</small>${on && status() !== 'blocked' ? `<button type="button" class="lnk" data-more="${esc(x.sku)}" data-n="${x.last}">Заказать ещё ${x.last}</button>` : on ? '' : '<small>больше не продаётся</small>'}</div></li>`; }).join('')}</ul>` : '<p class="ac-p">Здесь соберутся модели, которые вы заказывали, чтобы повторить покупку в одно нажатие.</p>'}</section></div>${quickBox()}`;
  el.onclick = e => {
    const m = e.target.closest('[data-more]'), i = e.target.closest('[data-inv]');
    if (m) { cart.add(m.dataset.more, +m.dataset.n); m.textContent = `В корзине: ${cart.all()[m.dataset.more]}. Добавить ещё ${m.dataset.n}`; S.say(`${bySku(m.dataset.more).name}: добавлено, ${m.dataset.n} шт.`); }
    if (i) A.invoice(st.orders.find(o => o.id === +i.dataset.inv), i, i.closest('li').querySelector('.f-msg'));
  };
  window.DTNotices?.account(el.querySelector('.ah-nt')); quick(el);
}

/* ---------- быстрый заказ ---------- */
// «ДТМ МВ», «dtm-mb» и «MB» это одна модель: похожие русские буквы приводим к латинским, а «С» пробуем и как C, и как S
const CYR = { А: 'A', В: 'B', Б: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P', П: 'P', Т: 'T', Х: 'X', У: 'Y', Д: 'D', Ф: 'F', Л: 'L' };
const norm = s => s.toUpperCase().replace(/[А-ЯЁ]/g, c => CYR[c] || c).replace(/[^A-ZА-ЯЁ0-9]/g, '');
const keys = () => {
  const m = new Map(), put = (k, i) => { if (k.length > 1) m.set(k, m.has(k) && m.get(k) !== i ? null : i); };   // два товара на один ключ: не угадываем
  for (const i of items()) for (const k of new Set([i.name, i.sku, i.name.replace(/^\S+ /, ''), i.name.replace(/ series$/i, ''), i.name.split(' ')[0]].map(norm))) put(k, i);
  return m;
};
const parse = text => {
  const K = keys(), find = s => { const n = norm(s); return K.get(n) || (/[СсSs]/.test(s) && K.get(n.replace(/^(DTM)?C/, "$1S"))) || null; }, out = [];
  for (const raw of text.split(/[\n\r;]+|,(?=\s)/)) {
    const s = raw.trim(); if (!s) continue; let i = null, n = 1;
    if (s.includes('\t')) { const c = s.split('\t').map(x => x.trim()), k = c.findIndex(find); if (k >= 0) { i = find(c[k]); const q = c.find((x, j) => j !== k && /^\d[\d\s\u00a0]*$/.test(x)); if (q) n = +q.replace(/\D/g, ''); } }
    if (!i && !(i = find(s))) {
      const a = /^(.+?)[\sxх×*:=,–—-]+(\d{1,6})\s*(?:шт\.?|штук[аи]?)?$/i.exec(s), b = /^(\d{1,6})\s*(?:шт\.?)?[\sxх×*]+(.+)$/i.exec(s);
      if (a && (i = find(a[1]))) n = +a[2]; else if (b && (i = find(b[2]))) n = +b[1];
    }
    const same = i && out.find(x => x.i === i); if (same) same.n = Math.min(1e5, same.n + n); else out.push({ s, i, n: Math.min(1e5, n) });
  }
  return out;
};
const quickBox = () => status() === 'blocked' ? '' : `<section class="ah-z"><div><h3>Быстрый заказ</h3><p>Вставьте список из Excel или письма: модель и количество в каждой строке. Понимаем артикулы, названия и русскую раскладку.</p></div><div class="fld"><label for="z-t">Список</label><textarea id="z-t" rows="4" maxlength="20000" spellcheck="false" placeholder="DTM MB 20&#10;ДТМ СА — 5 шт.&#10;DTA BWS × 10">${esc(st.draft['z-t'] || '')}</textarea></div><div class="ah-p" aria-live="polite"></div></section>`;
function quick(el) {
  const t = el.querySelector('#z-t'), out = el.querySelector('.ah-p'); if (!t) return;
  const draw = () => {
    const l = parse(t.value), ok = l.filter(x => x.i && x.n > 0), sum = ok.reduce((s, x) => s === null || x.i.price == null ? null : s + x.i.price * x.n, 0);
    out.innerHTML = !l.length ? '' : `<ul>${l.map(x => x.i && x.n ? `<li class="ok"><b>${esc(x.i.name)}</b><span>${x.n.toLocaleString('ru-RU')} шт.</span><span>${x.i.price ? money(x.i.price * x.n) : price(x.i)}</span></li>` : `<li class="no"><b>${esc(x.s.slice(0, 60))}</b><span>${x.i ? 'укажите количество' : 'не нашли такую модель'}</span></li>`).join('')}</ul>${ok.length ? `<button type="button" class="btn pri" data-z>Добавить в корзину: ${many(ok.length, 'позиция', 'позиции', 'позиций')}${status() === 'approved' && sum !== null ? `, ${money(sum)}` : ''}</button>` : ''}`;
    const b = out.querySelector('[data-z]'); if (b) b.onclick = () => { const bad = l.filter(x => !ok.includes(x)); ok.forEach(x => cart.add(x.i.sku, x.n)); t.value = st.draft['z-t'] = bad.map(x => x.s).join('\n'); st.note = `Добавили в корзину: ${many(ok.length, 'позиция', 'позиции', 'позиций')}.${bad.length ? ' Нераспознанные строки остались в «Быстром заказе».' : ''}`; go('cart'); };
  };
  t.addEventListener('input', draw); if (t.value) draw();
}

/* ---------- корзина: что подходит к выбранным трекерам ---------- */
function extras(el) {
  const c = cart.all(), track = Object.keys(c).filter(s => kit.fit?.[s]), fit = {};
  track.forEach(s => kit.fit[s].forEach(m => { if (!c[m] && bySku(m)) (fit[m] ??= []).push(bySku(s)?.name || s); }));
  const l = Object.entries(fit).sort((a, b) => b[1].length - a[1].length);
  el.insertAdjacentHTML('beforeend', `${l.length ? `<section class="ah-k"><h3>Датчики, которые подходят к вашим трекерам</h3><ul>${l.map(([sku, to]) => `<li><b>${esc(bySku(sku).name)}</b><p>${esc(kit.about[sku] || '')}</p><small>Работает с ${esc(to.join(', '))}</small><div><span>${price(bySku(sku))}</span><button type="button" class="btn sm" data-kit="${esc(sku)}" aria-label="Добавить: ${esc(bySku(sku).name)}">Добавить</button></div></li>`).join('')}</ul></section>` : ''}${quickBox()}`);
  el.querySelectorAll('[data-kit]').forEach(b => { b.onclick = () => { cart.add(b.dataset.kit, 1); S.say('Добавлено в корзину'); }; });
  quick(el);
}
return { home, extras, parse };
};
})();
