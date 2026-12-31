/* Обзоры кабинета и панели менеджера: линия хода заказа, столбцы закупок по месяцам, список моделей. window.DTViz */
(() => {
const S = window.DTShop; if (!S.on) return;
const { esc, money, STATUS } = S;
const STEPS = ['new', 'processing', 'invoiced', 'paid', 'assembling', 'shipped'];
const live = o => o.status !== 'cancelled', priced = l => l.filter(o => live(o) && o.total != null);
const total = l => priced(l).reduce((s, o) => s + o.total, 0);
// 121 150 ₽ -> 121 тыс. ₽: на графике и в плашках важен порядок, точная сумма в подсказке
const short = k => { const n = k / 100, f = (x, d) => x.toLocaleString('ru-RU', { maximumFractionDigits: d }); return n >= 1e9 ? `${f(n / 1e9, 1)}\u00a0млрд\u00a0₽` : n >= 1e6 ? `${f(n / 1e6, 1)}\u00a0млн\u00a0₽` : n >= 1e4 ? `${f(n / 1e3, 0)}\u00a0тыс.\u00a0₽` : money(k); };
const due = o => live(o) && o.payment_status === 'unpaid' && ['invoiced', 'assembling', 'shipped'].includes(o.status);

/* двенадцать последних месяцев, пустые тоже показываем */
const months = orders => {
  const now = new Date(), l = [...Array(12)].map((_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1); return { y: d.getFullYear(), m: d.getMonth(), sum: 0, n: 0, d }; });
  for (const o of priced(orders)) { const d = new Date(o.created_at), x = l.find(x => x.y === d.getFullYear() && x.m === d.getMonth()); if (x) { x.sum += o.total; x.n++; } }
  return l;
};
const step = max => { const p = 10 ** Math.floor(Math.log10(max || 1)); return [1, 2, 2.5, 5, 10].map(k => k * p).find(v => v >= max) || max; };
const chart = (orders, id) => {
  const l = months(orders), top = step(Math.max(...l.map(x => x.sum), 100)), name = (x, o) => x.d.toLocaleDateString('ru-RU', o).replace(/\s?г?\.$/, '');
  return `<figure class="vz-c" aria-labelledby="${id}"><div class="vz-y" aria-hidden="true"><span>${short(top)}</span><span>${short(top / 2)}</span><span>0</span></div><ul class="vz-b">${l.map((x, i) => `<li><button type="button" aria-label="${esc(name(x, { month: 'long', year: 'numeric' }))}: ${x.sum ? money(x.sum) : 'заказов с суммой нет'}, заказов: ${x.n}" style="--h:${(x.sum / top * 100).toFixed(2)}%;--i:${i}"><i></i><span class="vz-t"><b>${x.sum ? money(x.sum) : 'Нет заказов'}</b>${esc(name(x, { month: 'long', year: 'numeric' }))}${x.n ? `, заказов: ${x.n}` : ''}</span></button><small>${esc(name(x, { month: 'short' }))}</small></li>`).join('')}</ul></figure>`;
};
/* сколько каких моделей в заказах: { sku, name, qty, sum, at, last }, last: количество в последнем заказе */
const models = orders => {
  const m = new Map();
  for (const o of [...orders].filter(live).sort((a, b) => a.created_at < b.created_at ? 1 : -1)) for (const i of o.items) { const x = m.get(i.sku) || { sku: i.sku, name: i.name, qty: 0, sum: 0, at: o.created_at, last: i.qty }; x.qty += i.qty; x.sum += (i.price || 0) * i.qty; m.set(i.sku, x); }
  return [...m.values()].sort((a, b) => b.qty - a.qty);
};
const bar = (v, max) => `<i class="vz-l" style="--w:${Math.max(2, v / max * 100).toFixed(1)}%"></i>`;
/* ход одного заказа: пройденное сплошной линией, по текущему отрезку бежит сигнал */
const route = o => { const n = STEPS.indexOf(o.status); return `<ol class="vz-r" style="--n:${n}">${STEPS.map((s, i) => `<li class="${i < n || s === 'shipped' && i === n ? 'ok' : i === n ? 'now' : ''}"${i === n ? ' aria-current="step"' : ''}><span>${STATUS[s]}</span></li>`).join('')}</ol>`; };
const fig = (t, v, s = '') => `<div><dt>${t}</dt><dd>${v}</dd>${s ? `<dd class="s">${s}</dd>` : ''}</div>`;
window.DTViz = { STEPS, live, total, short, due, chart, models, bar, route, fig };
})();
