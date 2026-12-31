// Калькулятор окупаемости: чистый расчёт. Сборка, браузер (assets/payback.js, window.DTPay) и тесты используют один файл.
export const DTPay = (() => {
// ключ: [название, единица, пример, наибольшее значение, пояснение]. Примеры круглые и условные, это не статистика
const F = {
  n: ['Машин в парке', 'шт.', 10, 100000], eq: ['Оборудование на одну машину', '₽', 20000, 1e8, 'Возьмите из своего предложения. Пример не является ценой DuoTEC'], inst: ['Монтаж одной машины', '₽', 5000, 1e8], sub: ['Связь и система мониторинга, на машину', '₽ в месяц', 500, 1e7],
  liters: ['Расход одной машины', 'л в месяц', 1000, 1e6], price: ['Цена литра', '₽', 60, 10000], cut: ['Насколько снизите расход', '%', 3, 100, 'Сливы, лишние заправки, перерасход'],
  idle: ['Лишняя работа на холостом ходу', 'ч в месяц', 10, 744, 'На одну машину'], lph: ['Расход на холостом ходу', 'л в час', 3, 500],
  km: ['Пробег не по делу', 'км в месяц', 100, 100000, 'На одну машину'], kmr: ['Стоимость километра', '₽', 20, 10000, 'Без топлива, если оно уже учтено выше'],
  hours: ['Ручной учёт рейсов и топлива', 'ч в месяц', 20, 10000, 'На весь парк'], rate: ['Час работы сотрудника', '₽', 400, 100000],
};
const GROUPS = [['Парк и затраты', ['n', 'eq', 'inst', 'sub']], ['Топливо', ['liters', 'price', 'cut']], ['Холостой ход', ['idle', 'lph']], ['Лишний пробег', ['km', 'kmr']], ['Бумажная работа', ['hours', 'rate']]];
const KEYS = Object.keys(F), example = () => Object.fromEntries(KEYS.map(k => [k, F[k][2]]));
// «12 500,5» -> 12500.5; пустое поле -> 0, ошибка -> null
const read = (k, s) => { const t = String(s ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); if (!t) return 0; if (!/^\d+(\.\d+)?$/.test(t)) return null; const v = +t; return v > F[k][3] || (k === 'n' && !Number.isInteger(v)) ? null : v; };
const calc = p => {
  const save = { fuel: p.n * p.liters * p.cut / 100 * p.price, idle: p.n * p.idle * p.lph * p.price, km: p.n * p.km * p.kmr, work: p.hours * p.rate }, gross = Object.values(save).reduce((a, b) => a + b, 0);
  const once = p.n * (p.eq + p.inst), monthly = p.n * p.sub, net = gross - monthly, months = net > 0 ? once / net : null;
  const span = months === null ? 12 : Math.min(60, Math.max(12, Math.ceil(months / 6 * 1.5) * 6));
  return { save, gross, once, monthly, net, months, span, line: Array.from({ length: span + 1 }, (_, i) => net * i - once) };
};
/* в ссылке только числа посетителя: примеры не записываем, пустое поле пишем пустым */
const query = own => { const s = KEYS.filter(k => k in own).map(k => `${k}=${encodeURIComponent(own[k])}`).join('&'); return s ? '?' + s : ''; };
const parse = search => { const q = new URLSearchParams(search); return Object.fromEntries(KEYS.filter(k => q.has(k) && read(k, q.get(k)) !== null).map(k => [k, q.get(k).trim().slice(0, 12)])); };
const rub = n => Math.round(n).toLocaleString('ru-RU').replace(/\s/g, '\u00a0').replace('-', '−') + '\u00a0₽', nf = n => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/\s/g, '\u00a0');
const plural = (n, a) => a[n % 10 === 1 && n % 100 !== 11 ? 0 : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? 1 : 2];
const when = m => { if (m === null) return 'Не окупается'; const n = Math.ceil(m - 1e-9); return n <= 0 ? 'Сразу' : n > 600 ? 'Больше 50 лет' : `${n}\u00a0${plural(n, ['месяц', 'месяца', 'месяцев'])}`; };
/* формула с числами посетителя: [что считаем, запись] */
const steps = (p, r) => [
  p.liters * p.cut * p.price > 0 && ['Топливо', `${nf(p.n)} маш. × ${nf(p.liters)} л × ${nf(p.cut)} % × ${nf(p.price)} ₽ = ${rub(r.save.fuel)}`],
  r.save.idle > 0 && ['Холостой ход', `${nf(p.n)} маш. × ${nf(p.idle)} ч × ${nf(p.lph)} л × ${nf(p.price)} ₽ = ${rub(r.save.idle)}`],
  r.save.km > 0 && ['Лишний пробег', `${nf(p.n)} маш. × ${nf(p.km)} км × ${nf(p.kmr)} ₽ = ${rub(r.save.km)}`],
  r.save.work > 0 && ['Бумажная работа', `${nf(p.hours)} ч × ${nf(p.rate)} ₽ = ${rub(r.save.work)}`],
  ['Остаётся в месяц', `${rub(r.gross)} − ${nf(p.n)} маш. × ${nf(p.sub)} ₽ = ${rub(r.net)}`],
  ['Разовые затраты', `${nf(p.n)} маш. × (${nf(p.eq)} ₽ + ${nf(p.inst)} ₽) = ${rub(r.once)}`],
  ['Срок', r.months === null ? 'Экономия не покрывает абонентскую плату' : `${rub(r.once)} : ${rub(r.net)} = ${nf(r.months)} мес.`]].filter(Boolean);
/* график одной линией: накопленный итог, ноль и месяц окупаемости */
const G = { w: 560, h: 250, l: 68, r: 14, t: 16, b: 30 };
const scale = r => { const lo = Math.min(0, ...r.line), hi = Math.max(0, ...r.line), d = hi - lo || 1; return { x: i => G.l + i / r.span * (G.w - G.l - G.r), y: v => G.t + (hi - v) / d * (G.h - G.t - G.b), lo, hi }; };
const short = n => { const a = Math.abs(n), f = (x, u) => nf(+(n / x).toFixed(a / x < 10 ? 1 : 0)).replace('-', '−') + '\u00a0' + u; return a >= 1e9 ? f(1e9, 'млрд') : a >= 1e6 ? f(1e6, 'млн') : a >= 1000 ? f(1000, 'тыс.') : nf(Math.round(n)).replace('-', '−'); };
const chart = r => {
  const s = scale(r), y0 = s.y(0), pts = r.line.map((v, i) => `${s.x(i).toFixed(1)} ${s.y(v).toFixed(1)}`), step = r.span / 6, near = v => Math.abs(s.y(v) - y0) > 16, m = r.months, inside = m !== null && m > 0 && m <= r.span;
  return `<svg viewBox="0 0 ${G.w} ${G.h}" role="img" aria-label="График: накопленный итог от ${rub(r.line[0])} до ${rub(r.line.at(-1))} за ${r.span} мес."><g class="g">${[s.hi, s.lo].filter(near).map(v => `<path d="M${G.l} ${s.y(v).toFixed(1)}H${G.w - G.r}"/><text x="${G.l - 8}" y="${(s.y(v) + 4).toFixed(1)}" text-anchor="end">${short(v)}</text>`).join('')}<path class="z" d="M${G.l} ${y0.toFixed(1)}H${G.w - G.r}"/><text x="${G.l - 8}" y="${(y0 + 4).toFixed(1)}" text-anchor="end">0</text>${Array.from({ length: 7 }, (_, i) => `<text x="${s.x(i * step).toFixed(1)}" y="${G.h - 8}" text-anchor="middle">${i * step}</text>`).join('')}</g><path class="a" d="M${pts.join('L')}L${s.x(r.span).toFixed(1)} ${y0.toFixed(1)}L${s.x(0)} ${y0.toFixed(1)}Z"/><path class="n" d="M${pts.join('L')}"/>${inside ? `<circle cx="${s.x(m).toFixed(1)}" cy="${y0.toFixed(1)}" r="5"/>` : ''}<g class="h" hidden><path d="M0 ${G.t}V${G.h - G.b}"/><circle r="4"/></g></svg>`;
};
return { F, GROUPS, KEYS, G, scale, rub, when, steps, chart, example, read, calc, query, parse };
})();
