/* Мелочи отраслевых страниц и базы знаний: подсветка прибора, рисунок в списке отраслей, отбор статей, расшифровка вспышек, конструктор SMS */
(() => {
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
/* отрасль: строка комплекта подсвечивает прибор на рисунке */
$$('.ind-k').forEach(k => $$('[data-on]', k).forEach(li => { const g = li.dataset.on, set = on => () => { $$(`.ld[data-g=${g}],.sn[data-g=${g}],.lk[data-g^=${g}-],.pl2[data-t=${g}]`, k).concat(g === 'trk' ? $$('.tr,.pl2.trk', k) : []).forEach(e => e.classList.toggle('hl', on)); $('.sc', k).classList.toggle('dim', on); }; ['pointerenter', 'focusin'].forEach(e => li.addEventListener(e, set(true))); ['pointerleave', 'focusout'].forEach(e => li.addEventListener(e, set(false))); }));
/* список отраслей: рисунок меняется вслед за строкой */
const ind = $('.ind-g'); if (ind) $$('.ind-i a', ind).forEach(a => ['pointerenter', 'focus'].forEach(e => a.addEventListener(e, () => { $$('.ind-p>[data-v]', ind).forEach(p => { p.hidden = p.dataset.v !== a.dataset.v; }); $$('.ind-i a', ind).forEach(b => b.classList.toggle('on', a === b)); })));
if (ind) $('.ind-i a', ind).classList.add('on');
/* база знаний: тема и поиск */
const kn = $('#kn'); if (kn) {
  const L = $$('.kn-l>li', kn), q = $('input', kn), B = $$('[data-f]', kn), low = s => s.toLowerCase().replace(/ё/g, 'е'); L.forEach(li => { li.k = low(li.dataset.k); });
  const upd = user => {
    const f = $('[data-f][aria-pressed=true]', kn).dataset.f, w = low(q.value).split(/\s+/).filter(Boolean); let n = 0;
    L.forEach(li => { li.hidden = !(!f || li.dataset.t === f) || !w.every(x => li.k.includes(x)); n += !li.hidden; }); $('.kn-0', kn).hidden = !!n;
    if (!user) return; $('[role=status]', kn).textContent = `Статей: ${n}`; const p = new URLSearchParams(); if (f) p.set('topic', f); if (q.value.trim()) p.set('find', q.value.trim()); history.replaceState(history.state, '', location.pathname + (p.size ? '?' + p : ''));
  };
  const pick = f => B.forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f)), p = new URLSearchParams(location.search);
  B.forEach(b => b.addEventListener('click', () => { pick(b.dataset.f); upd(true); })); q.addEventListener('input', () => upd(true));
  if (B.some(b => b.dataset.f === p.get('topic'))) pick(p.get('topic')); if (p.get('find')) q.value = p.get('find'); upd();
}
/* вспышки индикатора: данные берём из таблиц статьи */
const led = $('#led'); if (led) {
  const T = $$('.kn-t', led.parentNode), col = $$('.seg [data-c]', led), ch = $$('.chips', led), D = $('.led-d', led), calm = matchMedia('(prefers-reduced-motion:reduce)');
  let tm; led.hidden = false;
  const blink = f => { clearTimeout(tm); const i = $('i', D), on = v => i.classList.toggle('on', v); if (f === 'L' && calm.matches) return on(true); if (calm.matches || f === '0') return on(false); const seq = f === 'L' ? [1200, 900] : [...Array(+f * 2 - 1).fill(180), 1100]; let n = 0; const go = () => { on(n % 2 === 0); tm = setTimeout(go, seq[n]); n = (n + 1) % seq.length; }; go(); };
  const show = (c, f) => {
    col.forEach(b => b.setAttribute('aria-pressed', b.dataset.c === c)); ch.forEach(e => { e.hidden = e.dataset.c !== c; $$('button', e).forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f)); });
    const x = LED.find(l => l[0] === c), r = x[3].find(v => v[0] === f); D.dataset.c = c; $('p', D).textContent = x[2]; $('.led-a h3', led).textContent = r[1]; $('.led-a p', led).textContent = r[2] || ''; blink(f);
  };
  const LED = JSON.parse(led.dataset.led);
  col.forEach(b => b.addEventListener('click', () => { const f = $('.chips:not([hidden]) [aria-pressed=true]', led)?.dataset.f; show(b.dataset.c, LED.find(l => l[0] === b.dataset.c)[3].some(v => v[0] === f) ? f : '2'); }));
  ch.forEach(e => e.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) show(e.dataset.c, b.dataset.f); })); show('red', '2');
}
/* команда SETP: адрес, порт, протокол */
const sms = $('#sms'); if (sms) {
  sms.hidden = false; const [h, o, p, w] = $$('input,select', sms), code = $('code', sms), say = $('[role=status]', sms), b = $('button', sms);
  const upd = () => {
    const a = h.value.trim(), port = o.value.trim(), pr = p.value, bad = a && !/^[A-Za-z0-9.-]{1,32}$/.test(a) ? 'В адресе только латиница, цифры, точка и дефис, без http://' : port && !(+port >= 1 && +port <= 65535 && /^\d+$/.test(port)) ? 'Порт: число от 1 до 65535' : w.value && !/^\d{6}$/.test(w.value) ? 'Пароль: шесть цифр' : pr && !port ? 'Чтобы сменить протокол, укажите и порт' : '';
    const t = `${w.value}*SETP*#1=${a || 'адрес'}${port ? ',' + port : ''}${pr ? ',' + pr : ''}`; code.textContent = t; b.disabled = !a || !!bad; say.textContent = bad || (a ? `${t.length} из 160 символов` : 'Впишите адрес сервера, и команда будет готова.'); say.classList.toggle('err', !!bad);
  };
  sms.addEventListener('input', upd); sms.addEventListener('submit', e => e.preventDefault()); upd();
  b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(code.textContent); b.textContent = 'Скопировано'; } catch { getSelection().selectAllChildren(code); b.textContent = 'Выделено'; } setTimeout(() => { b.textContent = 'Скопировать'; }, 2000); });
}
})();
