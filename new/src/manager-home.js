/* Панель менеджера, раздел «Обзор»: очередь дел, воронка заказов, суммы по месяцам и модели. Всё считается из GET /admin/state */
(() => {
const M = window.DTManager, V = window.DTViz; if (!M || !V) return;
const { S, $, put, plural, esc, money } = M, { STATUS } = S;
const draw = () => {
  const D = M.D, o = D.orders, act = o.filter(V.live), by = s => o.filter(x => x.status === s), wait = D.companies.filter(c => c.status === 'pending').length, bare = D.products.filter(p => p.active && p.effective.base === null).length;
  const month = act.filter(x => { const a = new Date(x.created_at), b = new Date(); return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear(); }), due = o.filter(V.due), top = V.models(o).slice(0, 6), max = Math.max(1, ...V.STEPS.map(s => by(s).length));
  const todo = [[wait, 'companies', plural(wait, 'компания ждёт', 'компании ждут', 'компаний ждут') + ' проверки'], [by('new').length, 'orders?new', plural(by('new').length, 'новый заказ', 'новых заказа', 'новых заказов')], [by('paid').length, 'orders?paid', plural(by('paid').length, 'оплаченный заказ', 'оплаченных заказа', 'оплаченных заказов') + ' пора собирать'], [bare, 'products', plural(bare, 'товар', 'товара', 'товаров') + ' без цены']].filter(x => x[0]);
  put($('.mg-home'), `<section class="ah" aria-label="Заказы по этапам"><div class="ah-h"><span class="dot"></span><h2>${todo.length ? 'Ждут вас' : 'Все дела разобраны'}</h2></div>${todo.length ? `<ul class="mh-t">${todo.map(([, to, t]) => `<li><a href="#${to.split('?')[0]}" data-act="flt" data-to="${to}">${t}</a></li>`).join('')}</ul>` : ''}
<ol class="mh-f">${V.STEPS.map(s => { const l = by(s); return `<li style="--w:${(l.length / max * 100).toFixed(1)}%"><a href="#orders" data-act="flt" data-to="orders?${s}"><b>${l.length}</b><span>${STATUS[s]}</span><i></i><small>${l.length ? V.short(V.total(l)) : '\u2014'}</small></a></li>`; }).join('')}</ol>
<dl class="ah-f">${V.fig('Заказы этого месяца', V.short(V.total(month)), plural(month.length, 'заказ', 'заказа', 'заказов'))}${V.fig('Ждём оплату', V.short(V.total(due)), plural(due.length, 'счёт', 'счёта', 'счетов'))}${V.fig('Компании с доступом', D.companies.filter(c => c.status === 'approved').length)}</dl></section>
<div class="ah-g"><section><h3 id="mh-c">Заказы по месяцам</h3><p class="note">Без отменённых и заказов без суммы.${o.length > 999 ? ' По последней тысяче заказов.' : ''}</p>${V.chart(o, 'mh-c')}</section><section><h3>Что заказывают</h3>${top.length ? `<ul class="ah-q">${top.map(x => `<li><div><b>${esc(x.name)}</b><span>${x.qty.toLocaleString('ru-RU')} шт.</span></div>${V.bar(x.qty, top[0].qty)}<div><small>${x.sum ? money(x.sum) : 'без цены'}</small></div></li>`).join('')}</ul>` : '<p class="mut">Заказов пока нет.</p>'}</section></div>`);
};
M.W.flt = b => { const [s, f] = b.dataset.to.split('?'); if (f) { const e = $(`[data-sec=${s}] [data-flt]`); e.value = f; $(`[data-sec=${s}] [data-q]`).value = ''; M.list(s); } location.hash = s; };
M.X.home = { draw, shell: () => '<section data-sec="home" aria-label="Обзор" class="mg-home"></section>' };
})();
