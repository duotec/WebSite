/* Калькулятор окупаемости: поля -> DTPay.calc -> цифры, формула, график. В адрес попадают только числа посетителя */
(() => {
const P = window.DTPay, root = document.querySelector('#pb'); if (!root || !P) return;
const $ = (s, r = root) => r.querySelector(s), form = $('form'), inp = k => form.elements[k], own = P.parse(location.search), ex = P.example();
const show = s => { const v = P.read('eq', s); return v === null || s === '' ? s : (v > 9999 ? v.toLocaleString('ru-RU', { maximumFractionDigits: 6 }) : String(v)).replace('.', ',').replace(/\s/g, '\u00a0'); };
let res, sayT, done = false;
const mark = (k, bad) => { const i = inp(k), id = `pb-${k}-e`; let p = document.getElementById(id); if (!bad) { p?.remove(); i.removeAttribute('aria-invalid'); if ($(`#pb-${k}-h`)) i.setAttribute('aria-describedby', `pb-${k}-h`); else i.removeAttribute('aria-describedby'); return; } if (!p) { p = document.createElement('p'); p.id = id; p.className = 'fe'; i.parentNode.after(p); } p.textContent = k === 'n' ? 'Нужно целое число машин' : `Число от 0 до ${P.F[k][3].toLocaleString('ru-RU')}`; i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', id); };
const draw = user => {
  const p = {}; let bad = false; for (const k of P.KEYS) { const v = P.read(k, inp(k).value); mark(k, v === null); if (v === null) bad = true; p[k] = v; }
  const left = P.KEYS.filter(k => !(k in own)).length, mine = P.KEYS.length - left;
  P.KEYS.forEach(k => inp(k).closest('.fld').classList.toggle('ex', !(k in own)));
  $('.pb-w span').textContent = !left ? 'Все числа ваши.' : mine ? `Из примера осталось полей: ${left}. Они отмечены словом «пример».` : 'В полях стоит пример, это не прогноз и не статистика. Замените его своими числами.';
  $('.pb-e').textContent = !left ? 'Расчёт по вашим числам' : mine ? 'Часть чисел из примера' : 'Расчёт по примеру'; $('.pb-r').classList.toggle('bad', bad);
  if (user) history.replaceState(history.state, '', location.pathname + P.query(own) + location.hash);
  if (bad) return;
  res = P.calc(p); const empty = !p.n || !res.once && !res.gross; $('#pb-when').textContent = empty ? 'Впишите числа' : P.when(res.months);
  for (const e of root.querySelectorAll('[data-o]')) e.textContent = P.rub(res[e.dataset.o]);
  $('#pb-g').innerHTML = P.chart(res) + '<div class="pb-tip" hidden></div>'; $('#pb-f').innerHTML = P.steps(p, res).map(s => `<li><b>${s[0]}</b> <span>${s[1]}</span></li>`).join('');
  $('#pb-t tbody').innerHTML = res.line.map((y, i) => `<tr><th scope="row">${i}</th><td>${P.rub(y)}</td></tr>`).join('');
  if (!user) return;
  clearTimeout(sayT); sayT = setTimeout(() => { $('#pb-s').textContent = `Срок окупаемости: ${$('#pb-when').textContent}. Остаётся в месяц ${P.rub(res.net)}`; }, 700);
  if (!done && !empty) { done = true; window.DTGoal?.('payback'); }
};
form.addEventListener('submit', e => e.preventDefault());
form.addEventListener('input', e => { const k = e.target.name; if (!P.F[k]) return; own[k] = e.target.value.replace(/[\s\u00a0\u202f]/g, ''); draw(true); });
form.addEventListener('focusin', e => { if (P.F[e.target.name] && !(e.target.name in own)) e.target.select(); });
form.addEventListener('focusout', e => { if (P.F[e.target.name]) e.target.value = show(e.target.value); });
$('#pb-0').onclick = () => { P.KEYS.forEach(k => { own[k] = ''; inp(k).value = ''; }); draw(true); inp('n').focus(); };
$('#pb-pr').onclick = () => print();
$('#pb-copy').onclick = async e => { const b = e.currentTarget, t = b.dataset.t ??= b.textContent, u = location.origin + location.pathname + P.query(own); try { await navigator.clipboard.writeText(u); b.textContent = 'Ссылка скопирована'; } catch { prompt('Скопируйте ссылку', u); } setTimeout(() => { b.textContent = t; }, 2500); };
// точка на графике: мышь, палец или стрелки на клавиатуре
const g = $('#pb-g'); let at = 0; g.tabIndex = 0; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'График по месяцам, стрелки влево и вправо меняют месяц');
const point = i => { at = Math.max(0, Math.min(res.span, i)); const s = P.scale(res), h = $('.h', g), t = $('.pb-tip', g), x = s.x(at), y = s.y(res.line[at]); h.removeAttribute('hidden'); $('path', h).setAttribute('transform', `translate(${x} 0)`); $('circle', h).setAttribute('cx', x); $('circle', h).setAttribute('cy', y); t.hidden = false; t.textContent = `${at} мес.: ${P.rub(res.line[at])}`; const w = g.clientWidth, half = t.offsetWidth / 2; t.style.left = Math.max(half, Math.min(w - half, x / P.G.w * w)) + 'px'; };
const off = () => { $('.h', g)?.setAttribute('hidden', ''); const t = $('.pb-tip', g); if (t) t.hidden = true; };
g.addEventListener('pointermove', e => { const r = g.getBoundingClientRect(); point(Math.round(((e.clientX - r.left) / r.width * P.G.w - P.G.l) / (P.G.w - P.G.l - P.G.r) * res.span)); });
g.addEventListener('pointerleave', off); g.addEventListener('blur', off); g.addEventListener('focus', () => { if (g.matches(':focus-visible')) point(at); });
g.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); point(at + d); $('#pb-s').textContent = $('.pb-tip', g).textContent; } });
P.KEYS.forEach(k => { inp(k).value = show(k in own ? own[k] : String(ex[k])); }); draw();
})();
