/* Подбор комплекта: читает форму, считает DTKit.kit, рисует результат. Состояние живёт в адресе страницы */
(() => {
const K = window.DTKit, data = window.DTKitData, root = document.querySelector('#kp'); if (!root || !K) return;
const $ = (s, r = root) => r.querySelector(s), $$ = (s, r = root) => [...r.querySelectorAll(s)], R = document.body.dataset.root, form = $('form'), S = window.DTShop;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const VEH = data.veh, TASK = { fuel: 'fuel', can: 'can', temp: 'temp', tilt: 'tilt' };
const NUM = Object.keys(K.LIMIT).filter(k => k !== 'n');
let cur, cat = null, access = '', touched = /[?&](type|task)=/.test(location.search), made = false, sayT;

const read = () => K.norm({ type: $('[name=type]:checked').value, tasks: $$('[name=task]:checked').map(i => i.value), fuelBy: $('[name=fuelBy]:checked').value, canBy: $('[name=canBy]:checked').value, v48: $('[name=v48]').checked, ip67: $('[name=ip67]').checked, n: $('#kp-n').value, ...Object.fromEntries(NUM.map(k => [k, $(`[name=${k}]`).value])) });
const write = x => {
  $$('[name=type]').forEach(i => { i.checked = i.value === x.type; }); $$('[name=task]').forEach(i => { i.checked = x.tasks.includes(i.value); });
  for (const n of ['fuelBy', 'canBy']) $$(`[name=${n}]`).forEach(i => { i.checked = i.value === x[n]; });
  $('[name=v48]').checked = x.v48; $('[name=ip67]').checked = x.ip67; $('#kp-n').value = x.n; NUM.forEach(k => { $(`[name=${k}]`).value = x[k]; });
};
const total = x => { // сумма комплекта на весь парк; null: у чего-то нет цены
  let s = 0; for (const [p, q] of K.items(cur)) { const it = cat?.items.find(i => i.sku === p.sku); if (!it || it.price == null) return null; s += it.price * q * x.n; } return s;
};
const prices = x => {
  const on = !!S?.on, l = K.items(cur), known = on && cat ? l.filter(([p]) => cat.items.some(i => i.sku === p.sku)) : [], sum = $('.kp-sum');
  const cart = $('#kp-cart'); cart.hidden = !on || !known.length || access === 'manager' || access === 'blocked';
  $$('.kp-p').forEach(e => { const it = cat?.items.find(i => i.sku === e.dataset.sku); e.textContent = on && access === 'approved' && it ? it.price == null ? 'цену уточнит менеджер' : S.money(it.price) : ''; });
  if (!sum || !on || !cat || !l.length) return;
  const t = access === 'approved' ? total(x) : null; sum.hidden = false;
  sum.innerHTML = access !== 'approved' ? access === 'guest' ? `<a href="${R}account/#register">Цена после регистрации B2B</a>` : access === 'pending' ? 'Цены откроются после проверки компании' : '' : t === null ? 'Общую сумму уточнит менеджер' : `<b>${S.money(t)}</b> за ${x.n} ${x.n % 10 === 1 && x.n % 100 !== 11 ? 'комплект' : x.n % 10 > 1 && x.n % 10 < 5 && (x.n % 100 < 12 || x.n % 100 > 14) ? 'комплекта' : 'комплектов'}, ваша цена`;
  sum.hidden = !sum.innerHTML;
};
const draw = user => {
  const x = read(), box = x.type === 'box', q = K.query(x); cur = K.kit(x, data);
  $$('.kp-s').forEach(e => { e.hidden = !x.tasks.includes(e.dataset.s); }); $('#kp-t').disabled = $('#kp-c').disabled = box;
  $('.kp-v').innerHTML = K.view(cur, { esc, link: id => `${R}catalog/${id}/` });
  // рисунок: показываем те приборы, для которых на этой технике есть место
  $$('.sc').forEach(s => {
    s.hidden = s.dataset.v !== VEH[x.type]; if (s.hidden) return;
    $('.trk', s).textContent = cur.model ? cur.model.name : 'Нет модели'; const on = {};
    if (cur.model && !box) { for (const m of cur.modules) if (TASK[m.task]) on[m.task] = [m.module.name, /RS-485/.test(m.module.values[2]) ? 'w' : 'b']; }
    $$('.pl2[data-t]', s).forEach(e => { const o = on[e.dataset.t]; e.hidden = !o; if (o) $('b', e).textContent = o[0]; });
    $$('.sn,.ld', s).forEach(e => e.classList.toggle('on', e.dataset.g === 'trk' || !!on[e.dataset.g])); $$('.lk', s).forEach(e => { const [g, k] = e.dataset.g.split('-'); e.classList.toggle('on', on[g]?.[1] === k); });
  });
  const ok = !!cur.model, text = K.text(cur), type = K.TYPES.find(t => t[0] === x.type)[1], ids = ok ? [cur.model, ...cur.others.map(o => o.model)].map(m => m.id) : [];
  $('.kp-a').hidden = !ok; $('#kp-go').href = `${form.dataset.href}?m=${encodeURIComponent(`${text}, ${type}`)}&q=${x.n}#contacts`;
  $('#kp-cmp').href = `${R}compare/?m=${(ids.length > 1 ? ids : data.models.filter(m => (m.status || 'active') === 'active').map(m => m.id).slice(0, 4)).join(',')}`;
  prices(x); const t = S?.on && access === 'approved' && ok ? total({ ...x, n: 1 }) : null; $('#kp-pay').href = `${R}payback/?n=${x.n}${t ? `&eq=${Math.round(t / 100)}` : ''}`;
  $('#kp-m b').textContent = ok ? text : 'Условия не сходятся';
  if (!user) return;
  history.replaceState(history.state, '', location.pathname + q + (new URLSearchParams(location.search).get('demo') ? '&demo=1' : '') + location.hash);
  clearTimeout(sayT); sayT = setTimeout(() => { $('[role=status]').textContent = ok ? `Комплект: ${text}` : 'Ни одна модель не закрывает все условия'; }, 500);
  if (ok && !made) { made = true; window.DTGoal?.('kit'); }
};

form.addEventListener('submit', e => e.preventDefault());
form.addEventListener('change', e => {
  const i = e.target;
  // пока задачи не трогали, у каждой техники свой обычный набор
  if (i.name === 'type' && !touched) { const t = K.TYPES.find(x => x[0] === i.value)[2]; if (i.value !== 'box') $$('[name=task]').forEach(b => { b.checked = t.includes(b.value); }); }
  if (i.name === 'task') touched = true;
  if (i.type === 'number') i.value = Math.min(+i.max, Math.max(1, Math.floor(+i.value) || 1));
  draw(true);
});
form.addEventListener('input', e => { if (e.target.type === 'number' && e.target.value) draw(true); });
$('#kp-copy').onclick = async e => { const b = e.currentTarget, t = b.dataset.t ??= b.textContent; const u = location.origin + location.pathname + K.query(read()); try { await navigator.clipboard.writeText(u); b.textContent = 'Ссылка скопирована'; } catch { prompt('Скопируйте ссылку', u); } setTimeout(() => { b.textContent = t; }, 2500); };
$('#kp-cart').onclick = e => {
  const x = read(), l = K.items(cur).filter(([p]) => cat?.items.some(i => i.sku === p.sku)); l.forEach(([p, q]) => S.cart.add(p.sku, q * x.n));
  const b = e.currentTarget; $('.kp-done')?.remove(); b.insertAdjacentHTML('afterend', `<a class="kp-done" href="${R}account/#cart">В корзине. Оформить заказ</a>`); $('[role=status]').textContent = `Добавлено в корзину: ${K.text(cur)}`;
};
// на телефоне результат ниже вопросов: снизу висит короткая строка с комплектом
const bar = $('#kp-m'); new IntersectionObserver(([e]) => { bar.hidden = e.isIntersecting; }, { rootMargin: '99999px 0px 0px' }).observe($('#kp-res'));
write(K.parse(location.search)); draw(); addEventListener('pageshow', e => { if (e.persisted) draw(); });
if (S?.on) S.catalog().then(c => { cat = c; access = c.access; draw(); }).catch(() => {});
})();
