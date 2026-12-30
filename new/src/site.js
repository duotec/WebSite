(() => {
const D = window.DT, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const u = s => D.ui[s] || s, R = document.body.dataset.root, A = document.body.dataset.assets;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const X = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>', DN = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';
const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', b === on));
const calm = matchMedia('(prefers-reduced-motion:reduce)');

/* меню */
const subs = $$('.sub'), closeSubs = x => subs.forEach(s => { if (s !== x) { s.classList.remove('open'); $('button', s).setAttribute('aria-expanded', false); } });
subs.forEach(s => $('button', s).addEventListener('click', () => { closeSubs(s); $('button', s).setAttribute('aria-expanded', s.classList.toggle('open')); }));
const nav = $('#nav'), bg = $('.burger'), openNav = o => { nav.classList.toggle('open', o); bg.setAttribute('aria-expanded', o); };
bg.addEventListener('click', () => openNav(!nav.classList.contains('open')));
document.addEventListener('click', e => { if (!e.target.closest('.sub')) closeSubs(); if (!e.target.closest('.hdr') || e.target.closest('#nav a')) openNav(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { const o = $('.sub.open>button'); closeSubs(); subs.forEach(s => s.classList.add('noh')); if (o) o.focus(); else if (nav.classList.contains('open')) { openNav(false); bg.focus(); } }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); openSearch(); }
});
$('[data-theme-btn]').addEventListener('click', () => { const h = document.documentElement, d = h.dataset.theme === 'dark' ? 'light' : 'dark'; h.dataset.theme = d; try { localStorage.setItem('dt-theme', d); } catch {} });
$$('[data-lang]').forEach(a => a.addEventListener('click', () => { a.href = a.href.split(/[?#]/)[0] + location.search + location.hash; }));

subs.forEach(s => s.addEventListener('mouseleave', () => s.classList.remove('noh')));
$('.hdr').addEventListener('focusout', e => { if (e.relatedTarget && !e.relatedTarget.closest('.hdr')) { openNav(false); closeSubs(); } });

/* поиск */
const norm = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[\s\u00a0\u2060-]+/g, '');
const T = u('Терминалы'), idx = [
  ...D.models.map(m => ({ g: 'Терминалы', h: `${R}catalog/${m.id}/`, b: m.n, s: m.v[1] + (m.st === 'active' ? '' : ' · ' + m.v[0]), k: m.v.join(' ') + ' ' + (m.ru || '') + (m.s === 'X' && m.st === 'active' ? ' x-line' : ''), w: m.st === 'active' ? 0 : 1 })),
  ...D.modules.map(m => ({ g: 'Модули', h: `${R}catalog/${m.id}/`, b: m.n, s: m.d, k: m.k + (/dut/.test(m.id) ? ' топливо fuel' : ''), w: 0 })),
  ...D.places.map(p => ({ g: 'Города', h: `${R}coverage/?city=${encodeURIComponent(p.k)}`, b: p.c, s: `${p.n} · ${p.d}`, k: p.k + (/Алматы/.test(p.k) ? ' алма-ата' : ''), w: 0 })),
  ...D.docs.map(p => ({ g: 'Документация (Docs)', h: p[0], b: p[1], s: p[2], k: p[3], w: 0 })),
  ...D.pages.map(p => ({ g: 'Разделы', h: /^http/.test(p[0]) ? p[0] : R + p[0], b: p[1], s: '', k: p[2], w: 0 })),
].map(x => ({ ...x, t: norm(x.b), k: norm(x.b + ' ' + x.s + ' ' + x.k) }));
// ДТМ Б2 -> DTM B2, раскладка, опечатка в одну букву
const cyr = { 'д': 'd', 'т': 't', 'м': 'm', 'б': 'b', 'в': 'b', 'с': 'c', 'ф': 'f', 'а': 'a', 'л': 'l', 'х': 'x', 'п': 'p', 'р': 'p', 'е': 'e', 'о': 'o', 'к': 'k', 'н': 'h' };
const model = s => s.replace(/мс(?=$)/, 'mc').replace(/[а-я]/g, c => cyr[c] || c), QW = "qwertyuiop[]asdfghjkl;'zxcvbnm,.", RU = 'йцукенгшщзхъфывапролджэячсмитьбю';
const swap = s => [...s.toLowerCase()].map(c => { const a = QW.indexOf(c), b = RU.indexOf(c); return a > -1 ? RU[a] : b > -1 ? QW[b] : c; }).join('');
const near = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2)); };
let dlg, sel = -1;
function openSearch(q = '') {
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.className = 'sd'; dlg.setAttribute('aria-label', u('Поиск')); dlg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dlg.close(); } });
    dlg.innerHTML = `<div class="sd-q"><input type="search" id="sq" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="sd-r" aria-autocomplete="list" placeholder="${u('Модель, интерфейс, город')}" aria-label="${u('Поиск')}"><button class="ib" type="button" aria-label="${u('Закрыть')}">${X}</button></div><p class="vh" role="status"></p><div class="sd-r" id="sd-r"></div>`;
    document.body.append(dlg);
    $('.ib', dlg).onclick = () => dlg.close();
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); const c = e.target.closest('[data-q]'); if (c) { $('#sq').value = c.dataset.q; find(); $('#sq').focus(); } else if (e.target.closest('a')) dlg.close(); });
    $('#sq').addEventListener('input', find);
    $('#sq').addEventListener('keydown', e => {
      const l = $$('.sd-r [role=option]', dlg); if (!l.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[sel]?.classList.remove('on'); l[sel]?.setAttribute('aria-selected', false); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length; l[sel].classList.add('on'); l[sel].setAttribute('aria-selected', true); $('#sq').setAttribute('aria-activedescendant', l[sel].id); l[sel].scrollIntoView({ block: 'nearest' }); }
      if (e.key === 'Enter') { e.preventDefault(); l[Math.max(sel, 0)].click(); }
    });
  }
  if (!dlg.open) dlg.showModal(); $('#sq').value = q; find(); $('#sq').focus();
}
function find() {
  sel = -1; const raw = $('#sq').value.trim(), box = $('.sd-r', dlg), say = $('[role=status]', dlg); $('#sq').removeAttribute('aria-activedescendant');
  const pop = `<h3>${u('Частые запросы')}</h3><div class="chips">${['DTM MF', 'CAN FD', 'RS-485', 'BLE 5.0', '200 В', 'IP67', 'Wi-Fi', D.places[0].c].map(q => `<button type="button" data-q="${q}">${q}</button>`).join('')}</div>`;
  if (!raw) { box.removeAttribute('role'); say.textContent = ''; box.innerHTML = pop; return; }
  const look = q => { const full = norm(q), w = q.split(/\s+/).map(norm).filter(Boolean); let h = idx.filter(x => x.k.includes(full)); if (!h.length && w.length > 1) h = idx.filter(x => w.every(y => x.k.includes(y))); return h.sort((a, b) => (b.t.startsWith(full) - a.t.startsWith(full)) || (b.t.includes(full) - a.t.includes(full)) || a.w - b.w); };
  const nm = model(norm(raw)); let guess = false, hit = look(raw);
  if (nm !== norm(raw)) { const m = idx.filter(x => /catalog\//.test(x.h) && x.t.includes(nm) && nm.length > 1); hit = [...m, ...hit.filter(x => !m.includes(x))]; }
  if (!hit.length) { hit = look(swap(raw)); guess = !!hit.length; }
  if (!hit.length && norm(raw).length > 2) { const q = norm(raw), qs = [q, model(q)]; hit = idx.filter(x => [x.t, x.t.replace('dtm', '')].some(t => qs.some(y => near(y, t)))); if (!hit.length) for (const y of ['CAN FD', 'RS-485', 'RS-232', 'Wi-Fi']) if (near(q, norm(y))) hit = look(y); guess = !!hit.length; }
  const by = {}; hit.forEach(x => (by[x.g] ??= []).push(x)); let n = 0; say.textContent = `${u('Найдено')}: ${hit.length}`;
  $('#sq').setAttribute('aria-expanded', !!hit.length); if (hit.length) { box.setAttribute('role', 'listbox'); box.innerHTML = (guess ? `<p class="empty">${u('Возможно, вы искали')}:</p>` : '') + Object.entries(by).map(([g, l]) => `<h3 role="presentation">${u(g)}</h3>${l.slice(0, 10).map(x => `<a role="option" aria-selected="false" id="so-${n++}" href="${x.h}"${/^http/.test(x.h) ? ' target="_blank" rel="noopener"' : ''}><b>${esc(x.b)}</b>${x.s ? `<span>${esc(x.s)}</span>` : ''}</a>`).join('')}`).join(''); }
  else { box.removeAttribute('role'); box.innerHTML = `<p class="empty">${u('Ничего не найдено. Проверьте написание или спросите инженера:')} <a href="tel:${D.tel.replace(/[^+\d]/g, '')}">${D.tel}</a>, <a href="mailto:${D.mail}">${D.mail}</a></p>${pop}`; }
}
$$('[data-search]').forEach(b => b.addEventListener('click', () => openSearch()));

/* формы: на сервер, если он указан в data/config.json, иначе письмом */
// окно заявки открывается со всех кнопок запроса; без скрипта ссылка ведёт к форме контактов
const ask = $('#ask'); if (ask) {
  const f = $('form', ask), h = $('h2', ask), base = f.dataset.subject; let down = null;
  const openAsk = (topic, title) => { h.textContent = topic ? `${title}: ${topic}` : title; f.dataset.topic = topic; f.dataset.subject = topic ? `${base}: ${topic}` : title; if (!ask.open) ask.showModal(); $('input', f).focus(); };
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-ask],a[href*="#contacts"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || !a.closest('main')) return;
    const m = new URL(a.href).searchParams.get('m'), topic = a.dataset.ask || m; if (!topic && !a.classList.contains('btn')) return;
    e.preventDefault(); openAsk(topic || '', topic ? u('Запросить КП') : u('Вопрос инженеру'));
  });
  $('.ib', ask).addEventListener('click', () => ask.close());
  ask.addEventListener('pointerdown', e => { down = e.target; }); ask.addEventListener('click', e => { if (e.target === ask && down === ask) ask.close(); });
}
$$('[data-topic]:not(form)').forEach(a => a.addEventListener('click', () => { const m = $('#rd-m'); if (m && !m.value) m.value = `${a.dataset.topic}: `; }));
const want = new URLSearchParams(location.search).get('m'); if (want && $('#cf-m')) $('#cf-m').value = `${u('Интересует')}: ${want}`;
const ct = new URLSearchParams(location.search).get('city'); if (ct && $('#inf-g')) $('#inf-g').value = ct;
$$('form.form').forEach(f => {
  f.noValidate = true;
  const m = $('.f-msg', f), b = $('[type=submit]', f), all = $$('input,select,textarea', f);
  let busy = false;
  const digits = s => s.replace(/\D/g, '').length;
  const bad = e => {
    const v = e.value.trim();
    if (e.type === 'checkbox') return e.required && !e.checked ? 'Нужно согласие на обработку данных' : '';
    if (e.type === 'number') return e.validity.valid ? '' : 'Проверьте число';
    if (!v) return e.required ? 'Заполните это поле' : '';
    if (e.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Проверьте адрес, например name@company.ru';
    if (e.type === 'tel' && (digits(v) < 7 || digits(v) > 15)) return 'Укажите телефон с кодом, 7–15 цифр';
    return '';
  };
  const mark = (e, s) => {
    const id = e.id + '-err';
    let p = document.getElementById(id);
    if (!s) {
      if (p) p.hidden = true;
      e.removeAttribute('aria-invalid'); e.removeAttribute('aria-describedby');
      return;
    }
    if (!p) {
      p = document.createElement('p'); p.id = id; p.className = 'fe';
      const chk = e.closest('.chk');
      if (chk) chk.after(p); else e.closest('.fld').append(p);
    }
    p.hidden = false; p.textContent = u(s);
    e.setAttribute('aria-invalid', 'true'); e.setAttribute('aria-describedby', id);
  };
  all.forEach(e => e.addEventListener(e.type === 'checkbox' ? 'change' : 'input', () => {
    if (e.hasAttribute('aria-invalid') && !bad(e)) mark(e, '');
  }));
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (busy) return;
    let first;
    all.forEach(e => { const s = bad(e); mark(e, s); if (s && !first) first = e; });
    if (first) { first.focus({ preventScroll: true }); first.closest('.fld,.chk').scrollIntoView({ block: 'center' }); return; }
    const o = {};
    for (const [k, v0] of new FormData(f)) { const v = v0.trim(); if (v) o[k] = o[k] ? o[k] + ', ' + v : v; }
    if (f.dataset.topic) o[u('Интересует')] = f.dataset.topic; o[u('Страница')] = location.href; m.className = 'f-msg'; busy = true;
    if (!D.form) {
      const body = Object.entries(o).map(x => x.join(': ')).join('\r\n'), full = f.dataset.subject + '\r\n' + body;
      location.href = `mailto:${D.mail}?subject=${encodeURIComponent(f.dataset.subject)}&body=${encodeURIComponent(body)}`;
      m.textContent = `${u('Заявка ещё не отправлена. Нажмите «Отправить» в письме, которое откроется в почтовой программе. Если оно не открылось, скопируйте текст и пришлите нам в Telegram, MAX или на')} ${D.mail}. `;
      const c = document.createElement('button');
      c.type = 'button'; c.className = 'btn sm'; c.textContent = u('Скопировать текст заявки');
      c.onclick = async () => {
        try { await navigator.clipboard.writeText(full); c.textContent = u('Скопировано'); }
        catch {
          const t = document.createElement('textarea');
          t.value = full; t.readOnly = true; t.rows = 6; t.setAttribute('aria-label', c.textContent);
          c.replaceWith(t); t.focus(); t.select();
        }
      };
      const w = document.createElement('span'); w.className = 'f-w'; w.append(c); [['Telegram', D.tg], ['MAX', D.max]].forEach(([n, h]) => { const a = document.createElement('a'); a.className = 'btn sm'; a.textContent = n; a.href = h; a.target = '_blank'; a.rel = 'noopener'; w.append(a); }); m.classList.add('wait'); m.append(w); setTimeout(() => { busy = false; }, 1500);
      return;
    }
    b.setAttribute('aria-disabled', 'true'); m.textContent = u('Отправляем…');
    const stop = new AbortController(), tm = setTimeout(() => stop.abort(), 15000);
    try {
      const r = await fetch(D.form, { method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ form: f.id, lang: document.documentElement.lang, subject: f.dataset.subject, topic: f.dataset.topic, page: location.href, fields: Object.fromEntries(all.filter(e => e.dataset.k && e.value.trim()).map(e => [e.dataset.k, e.value.trim()])), text: o }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw 0;
      f.reset(); m.textContent = u('Заявка отправлена. Ответим по телефону или на почту.');
    } catch { m.classList.add('err'); m.textContent = `${u('Не удалось отправить. Напишите на')} ${D.mail}`; }
    clearTimeout(tm); b.removeAttribute('aria-disabled'); busy = false;
  });
});

/* телеметрия */
const lv = $('.live');
if (lv) {
  /*LIVE*/
  const liveAt = m => { const n = m + 13, s = Math.max(0, 62 + 24 * Math.sin(n / 9) + 9 * Math.sin(n / 3.1)), gear = s < 25 ? 62 : s < 48 ? 36 : s < 72 ? 32 : 26.53; return { speed: s, rpm: 650 + s * gear * .72, fuel: 76.4 - m % 900 * .012, temp: -18.2 + .5 * Math.sin(m / 14), lte: -71 + 5 * Math.sin(m / 5), gnss: 12 + Math.round(1.6 * Math.sin(m / 11)) }; };
  const livePath = (id, a) => { const [lo, hi] = { speed: [0, 100], rpm: [600, 2400], fuel: [60, 80], temp: [-20, -16], lte: [-95, -55], gnss: [6, 18] }[id], p = a.map((v, i) => `${(i * 200 / (a.length - 1)).toFixed(1)},${(42 - 40 * Math.min(1, Math.max(0, (v - lo) / (hi - lo)))).toFixed(1)}`).join('L'); return { ln: 'M' + p, ar: `M0,44L${p}L200,44Z` }; };
  /*END*/
  const N = 48, k = {}; let n = -N, seen = true;
  const step = () => { n++; const a = liveAt(n); for (const c in a) { (k[c] ??= []).push(a[c]); if (k[c].length > N) k[c].shift(); } };
  const lang = document.documentElement.lang.replace('kk', 'ru'), f = (v, d = 0) => v.toLocaleString(lang, { minimumFractionDigits: d, maximumFractionDigits: d });
  const draw = () => {
    $$('.ch', lv).forEach(c => { const id = c.dataset.ch, a = k[id], p = livePath(id, a); $('.ln', c).setAttribute('d', p.ln); $('.ar', c).setAttribute('d', p.ar); $('b', c).textContent = f(a.at(-1), id === 'fuel' || id === 'temp' ? 1 : 0).replace('-', '−'); });
    $('#pos').textContent = `${(55.75338 + Math.sin(n / 60) * .01).toFixed(5)}, ${(37.60445 + n % 900 * .00021).toFixed(5)}`;
  };
  for (let i = 0; i < N; i++) step(); draw();
  const lb = $('#live-btn'), set = p => { lv.classList.toggle('paused', p); lb.setAttribute('aria-label', p ? lb.dataset.r : lb.dataset.p); };
  set(calm.matches); lb.addEventListener('click', () => set(!lv.classList.contains('paused')));
  const liveIo = new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; }); liveIo.observe(lv);
  setInterval(() => { if (seen && !document.hidden && !lv.classList.contains('paused')) { step(); draw(); } }, 1000);
}

/* сравнение */
const cmp = $('#cmp');
if (cmp) {
  const q = new URLSearchParams(location.search).get('m'), M = D.models, by = Object.assign(Object.create(null), Object.fromEntries(M.map(m => [m.id, m]))); by['dtm-x-line'] = by['dtm-x-series'];
  const st = { mode: 'series', ser: 'M', pick: ['dtm-mb', 'dtm-mc', 'dtm-sc'], diff: new URLSearchParams(location.search).has('diff'), shut: new Set() };
  if ('short' in cmp.dataset) [...new Set(D.rows.map(r => r[0]))].slice(2).forEach(g => st.shut.add(g));
  $('#diff').checked = st.diff;
  if (q) { const p = [...new Set(q.split(',').map(x => by[x]?.id).filter(Boolean))].slice(0, 6); if (p.length) { st.pick = p; st.mode = 'custom'; } }
  const names = { M: 'M series', S: 'S series', X: 'X series' };
  const cols = () => st.mode === 'series' ? ['M', 'S', 'X'].map(s => ({ n: 'DTM ' + names[s], g: M.filter(m => m.s === s && m.st === 'active') })) : (st.mode === 'models' ? M.filter(m => m.s === st.ser && m.st === 'active') : st.pick.map(i => by[i])).map(m => ({ n: m.n, g: [m] }));
  const cell = (c, i) => { const o = new Map(); c.g.forEach(m => o.set(m.v[i], [...(o.get(m.v[i]) || []), m.n.replace('DTM ', '')])); return [...o]; };
  const txt = c => c.map(([v, n]) => c.length > 1 ? `${v} (${n.join(', ')})` : v).join('; ');
  const model = () => { const C = cols(); return { C, L: D.rows.map(([g, n], i) => { const c = C.map(x => cell(x, i)); return { g, n, c, d: new Set(c.map(txt)).size > 1 }; }) }; };
  function sub() {
    const b = $('#cmp-sub');
    if (st.mode === 'series') b.innerHTML = '';
    else if (st.mode === 'models') { b.innerHTML = `<div class="chips">${['M', 'S'].map(s => `<button type="button" data-s="${s}" aria-pressed="${s === st.ser}">DTM ${names[s]}</button>`).join('')}</div>`; }
    else {
      const wasOpen = $('.pick', b)?.open ?? !q;
      b.innerHTML = `<details class="pick"${wasOpen ? ' open' : ''}><summary>${u('Выбрано моделей')}: ${st.pick.length} ${u('из')} 6. ${u('Изменить')}</summary>${[['active', 'Актуальные линейки'], ['support', 'На поддержке'], ['archive', 'Сняты с производства']].map(([k, n]) => `<h4>${u(n)}</h4><div class="chips">${M.filter(m => m.st === k).map(m => { const on = st.pick.includes(m.id); return `<button type="button" data-p="${m.id}" aria-pressed="${on}"${!on && st.pick.length > 5 ? ' disabled' : ''}>${m.n}</button>`; }).join('')}</div>`).join('')}</details>`;
    }
  }
  function draw() {
    $$('[data-mode]', cmp).forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === st.mode)); sub();
    const { C, L } = model(), box = $('#cmp-t'), dn = L.filter(r => r.d).length, few = C.length < 2;
    $('#cmp-n').textContent = few ? u('Выберите от 2 до 6 моделей') : `${u('Строк с различиями')}: ${dn} ${u('из')} ${L.length}`;
    const rq = $('#rfq'); rq.hidden = !C.length; rq.href = `${R}about/?m=${encodeURIComponent(C.map(c => c.n).join(', '))}#contacts`;
    let g = '', h = '';
    L.forEach((r, i) => {
      const grp = L.filter(x => x.g === r.g && (!st.diff || x.d)); if (st.diff && !few && !r.d) return;
      if (r.g !== g) { g = r.g; h += `${h ? '</tbody><tbody>' : ''}<tr class="g"><th colspan="${C.length + 1}" scope="rowgroup"><button type="button" data-g="${esc(g)}" aria-expanded="${!st.shut.has(g)}">${DN}${g}</button></th></tr>`; }
      if (!st.shut.has(g)) h += `<tr${r.d || few ? '' : ' class="same"'}><th scope="row">${r.n}</th>${r.c.map(c => `<td>${c.map(([v, n]) => `<p>${c.length > 1 ? `<small>${n.join(', ')}</small>` : ''}${i === 3 ? esc(v).replace(/\([^()]*\bLATAM[^()]*\)/, m => `<span class="nw">${m}</span>`).replace(/\b(EMEA|LATAM|Global)\b/g, '<b class="bnd">$1</b>') : esc(v)}</p>`).join('')}</td>`).join('')}</tr>`;
    });
    box.innerHTML = `<table class="ct"><caption class="vh">${u('Сравнение трекеров')}</caption><thead><tr><th scope="col">${u('Параметр')}</th>${C.map(c => `<th scope="col">${c.g.length === 1 ? `<a href="${R}catalog/${c.g[0].id}/">${c.n}</a>` : c.n}${st.mode === 'custom' && C.length > 1 ? `<button class="rm" type="button" data-x="${c.g[0].id}" aria-label="${u('Убрать')} ${c.n}">${X}</button>` : ''}</th>`).join('')}</tr></thead><tbody>${h || `<tr><td colspan="${C.length + 1}">${u('Различий нет')}</td></tr>`}</tbody></table>`;
    const mb = $('.more', cmp); if (mb) mb.hidden = !st.shut.size;
  }
  const url = () => { if (/compare/.test(location.pathname)) { const p = [st.mode === 'custom' && 'm=' + st.pick.join(','), st.diff && 'diff=1'].filter(Boolean); history.replaceState(null, '', p.length ? '?' + p.join('&') : location.pathname); } };
  cmp.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset; let key;
    if (d.mode) st.mode = d.mode, key = `[data-mode=${d.mode}]`;
    else if (d.s) st.ser = d.s, key = `[data-s=${d.s}]`;
    else if (d.p) { st.pick = st.pick.includes(d.p) ? st.pick.filter(x => x !== d.p) : [...st.pick, d.p]; key = `[data-p="${d.p}"]`; }
    else if (d.x) { st.pick = st.pick.filter(x => x !== d.x); key = '.pick summary'; }
    else if (d.g) { st.shut.has(d.g) ? st.shut.delete(d.g) : st.shut.add(d.g); key = `[data-g="${CSS.escape(d.g)}"]`; }
    else if ('all' in d) { st.shut.clear(); key = '#cmp-t'; }
    else return;
    draw(); url(); $(key, cmp)?.focus({ preventScroll: true });
  });
  $('#diff').addEventListener('change', e => { st.diff = e.target.checked; draw(); url(); });
  $('#csv').addEventListener('click', () => {
    const { C, L } = model(), sep = document.documentElement.lang === 'en' ? ',' : ';', c = s => `"${String(s).replace(/^[=+@\t]/, "'$&").replace(/\u2060/g, '').replace(/\u00a0/g, ' ').replace(/"/g, '""')}"`;
    const s = [['', u('Параметр'), ...C.map(x => x.n)], ...L.filter(r => !st.diff || r.d).map(r => [r.g, r.n, ...r.c.map(txt)])].map(r => r.map(c).join(sep)).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + s], { type: 'text/csv;charset=utf-8' })); a.download = 'duotec-compare.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('#pdf').addEventListener('click', () => { const s = new Set(st.shut); st.shut.clear(); draw(); document.body.classList.add('pr'); addEventListener('afterprint', () => { document.body.classList.remove('pr'); st.shut = s; draw(); }, { once: true }); print(); });
  $('#cmp-t').addEventListener('focusin', e => { if (e.target.closest('thead') && e.target.matches(':focus-visible')) e.target.scrollIntoView({ block: 'nearest', inline: 'center' }); });
  $('#pr-d').textContent = new Date().toLocaleDateString(document.documentElement.lang === 'kk' ? 'ru' : document.documentElement.lang);
  draw();
}

/* вкладки и фильтр каталога */
const tabs = $('[data-tabs]');
if (tabs) {
  const l = $$('[role=tab]', tabs), go = (id, focus) => l.forEach(b => { const on = b.id === 't-' + id; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; document.getElementById(b.getAttribute('aria-controls')).hidden = !on; if (on && focus) b.focus(); });
  l.forEach((b, i) => { b.onclick = () => go(b.id.slice(2)); b.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); go(l.at(e.key === 'Home' ? 0 : -1).id.slice(2), true); } if (d) go(l[(i + d + l.length) % l.length].id.slice(2), true); }; });
  const hash = () => { const h = location.hash.slice(1); if (h === 'support' || h === 'archive') { go(h); $('#dtm').scrollIntoView(); } }; hash(); addEventListener('hashchange', hash);
}
const fl = $('[data-filter]');
if (fl) fl.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; press($$('button', fl), b); $$('#mods [data-cat]').forEach(m => { m.hidden = !!b.dataset.f && m.dataset.cat !== b.dataset.f; }); $('#mods-s').textContent = `${u('Найдено')}: ${$$('#mods [data-cat]:not([data-cat=""]):not([hidden])').length}`; });

const need = $('#need');
if (need) need.addEventListener('click', e => {
  const b = e.target.closest('[data-n]'); if (!b) return; b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
  const w = $$('[aria-pressed=true]', need).map(x => x.dataset.n), c = $$('#active .mc'), ok = c.filter(m => w.every(n => m.dataset.n.split(',').includes(n)));
  c.forEach(m => m.classList.toggle('dim', !ok.includes(m))); $('[role=status]', need).textContent = !w.length ? '' : ok.length ? `${u('Подходит моделей')}: ${ok.length}` : u('Таких моделей нет, снимите одно из условий');
  const a = $('a', need); a.hidden = !w.length || ok.length < 2; a.href = `${R}compare/?m=${ok.slice(0, 6).map(m => m.dataset.id).join(',')}`;
});

/* галерея, разъём */
$$('[data-gal]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('[data-src]'); if (!b) return; press($$('[data-src]', g), b); const i = $('img', g), s = `${A}assets/${b.dataset.src}`; i.srcset = `${s}-640.webp 640w, ${b.dataset.src === 'dtm-mf-angle' ? `${s}-900.webp 900w, ` : ''}${s}-1300.webp 1300w`; i.src = `${s}-640.webp`; i.alt = b.getAttribute('aria-label'); }));
$$('[data-pinout]').forEach(p => { const pins = $$('.pin', p), show = b => { press(pins, b); $('h3', p).textContent = b.textContent; $('.pd', p).textContent = b.dataset.d; $('.pu', p).textContent = b.dataset.u; }; pins.forEach(b => b.addEventListener('click', () => show(b))); show(pins.find(b => b.getAttribute('aria-pressed') === 'true') || pins[0]); });

/* «Что внутри»: 3D грузится, когда блок близко */
const inside = $('#inside');
if (inside) { const add = n => new Promise((ok, no) => { const s = document.createElement('script'); s.src = `${A}assets/${n}.js?${inside.dataset.v}`; s.onload = ok; s.onerror = no; document.head.append(s); }), io = new IntersectionObserver(e => { if (e[0].isIntersecting) { io.disconnect(); const run = () => Promise.all(['three.min', 'dtm-x-model'].map(add)).then(() => add('inside')).catch(() => {}); 'requestIdleCallback' in window ? requestIdleCallback(run, { timeout: 1500 }) : setTimeout(run, 200); } }, { rootMargin: '0px' }); if (!navigator.connection?.saveData) io.observe(inside); }

/* карта: контуры и точки уже в HTML, здесь выбор города и приближение */
const map = $('#map');
if (map) {
  const mapIo = new IntersectionObserver(e => { if (e[0].isIntersecting) { mapIo.disconnect(); init(); } }, { rootMargin: '600px' }); mapIo.observe(map);
  function init() {
    const HOME = [-150, -118, 372, 214], svg = $('#world'), tip = $('#tip'), P = D.places.map((p, i) => { const c = $(`.pt[data-i="${i}"]`, svg); return { ...p, q: [+c.getAttribute('cx'), +c.getAttribute('cy')] }; });
    let reg = '', on = -1, vb = HOME.slice(), raf;
    const pts = $$('.pt', svg), size = () => { const b = svg.getBoundingClientRect(), k = Math.max(vb[2] / b.width, vb[3] / b.height); pts.forEach((c, i) => c.setAttribute('r', (i === on ? 8 : 5.5) * k)); place(); };
    const place = () => { if (on < 0) { tip.hidden = true; return; } const m = pts[on].getScreenCTM(), b = map.querySelector('.map-r').getBoundingClientRect(), p = P[on]; const x = m.a * p.q[0] + m.e - b.left, y = m.d * p.q[1] + m.f - b.top; tip.hidden = x < 0 || x > b.width || y < 0 || y > b.height; tip.style.left = Math.min(b.width - 112, Math.max(112, x)) + 'px'; const low = y < 78; tip.style.top = y + 'px'; tip.style.transform = low ? 'translate(-50%,16px)' : ''; };
    const fly = to => { cancelAnimationFrame(raf); const fr = vb.slice(), t0 = performance.now(), dur = calm.matches ? 1 : 500; const f = t => { const e = Math.min(1, Math.max(0, (t - t0) / dur)), z = 1 - (1 - e) ** 3; vb = fr.map((v, i) => v + (to[i] - v) * z); svg.setAttribute('viewBox', vb.join(' ')); size(); if (e < 1) raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); };
    const fit = () => { if (!reg) return HOME; const l = P.filter(p => p.r === reg).map(p => p.q), xs = l.map(p => p[0]), ys = l.map(p => p[1]), pad = 16, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad; return [x0, y0, Math.max(...xs) + pad - x0, Math.max(...ys) + pad - y0]; };
    const btns = $$('[data-i]', $('#cities'));
    const pick = (i, scroll, user = true) => { on = i; pts.forEach((c, j) => c.classList.toggle('on', j === i)); btns.forEach(b => { const y = +b.dataset.i === i; b.classList.toggle('on', y); b.setAttribute('aria-pressed', y); if (y && scroll) { const l = $('#cities'); l.scrollTop += b.getBoundingClientRect().top - l.getBoundingClientRect().top - 60; } }); $('.go', map)?.remove(); if (user) { const a = document.createElement('a'); a.className = 'btn sm go'; a.href = `${R}partners/?city=${encodeURIComponent(P[i].c)}#install`; a.textContent = map.dataset.cta; btns[i === +btns[i]?.dataset.i ? i : btns.findIndex(b => +b.dataset.i === i)].after(a); } tip.innerHTML = `<b>${esc(P[i].c)}</b>${esc(P[i].d)}`; size(); };
    const filter = () => { const q = norm($('#city-q').value); let n = 0; btns.forEach(b => { const p = P[+b.dataset.i], ok = (!reg || p.r === reg) && (!q || norm(p.k + p.c + p.n).includes(q)); b.hidden = !ok; pts[+b.dataset.i].classList.toggle('off', !ok); n += ok; }); $$('[data-c]').forEach(c => { c.hidden = !$('button:not([hidden])', c); }); $('.empty', map).hidden = !!n; if (on >= 0 && pts[on].classList.contains('off')) { on = -1; place(); } };
    btns.forEach(b => b.addEventListener('click', () => pick(+b.dataset.i)));
    svg.addEventListener('click', e => { let best = 24, hit = -1; pts.forEach((c, i) => { if (c.classList.contains('off')) return; const b = c.getBoundingClientRect(), d = Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY); if (d < best) { best = d; hit = i; } }); if (hit >= 0) pick(hit, true); });
    $$('[data-reg]', map).forEach(b => b.addEventListener('click', () => { press($$('[data-reg]', map), b); reg = b.dataset.reg; filter(); fly(fit()); }));
    let ctm; $('#city-q').addEventListener('input', e => { if (reg && e.target.value.trim()) { reg = ''; press($$('[data-reg]', map), $('[data-reg=""]', map)); fly(HOME); } filter(); clearTimeout(ctm); ctm = setTimeout(() => { const l = btns.filter(b => !b.hidden); $('#city-s').textContent = `${u('Найдено')}: ${l.length}`; if (l.length === 1 && norm(e.target.value).length > 2) pick(+l[0].dataset.i, false); }, 400); });
    svg.setAttribute('viewBox', vb.join(' ')); const mapRo = new ResizeObserver(size); mapRo.observe(svg);
    const c = new URLSearchParams(location.search).get('city'), i = P.findIndex(p => p.k === c); if (i >= 0) { $(`[data-reg="${P[i].r}"]`, map).click(); pick(i, true); } else pick(0, false, false);
  }
}

/* один день машины */
const dayEl = $('#day');
if (dayEl) {
  const P = JSON.parse(dayEl.dataset.prog), F = JSON.parse(dayEl.dataset.fuel), r = $('#day-r'), rt = $('.rt', dayEl), len = rt.getTotalLength(), V = k => $(`[data-v=${k}]`, dayEl);
  const at = (a, x) => { let i = 1; while (i < a.length - 1 && a[i][0] < x) i++; const [x0, y0] = a[i - 1], [x1, y1] = a[i]; return y0 + (y1 - y0) * Math.min(1, Math.max(0, (x - x0) / (x1 - x0))); };
  const hm = h => { const m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const set = h => {
    const f = at(P, h), p = rt.getPointAtLength(len * f), go = at(P, Math.min(h + .05, 19)) > f && f < 1, sp = !go ? 0 : Math.abs(h - 9.5) < .15 ? 96 : Math.round(68 + 14 * Math.sin(h * 3));
    $('.me', dayEl).setAttribute('cx', p.x); $('.me', dayEl).setAttribute('cy', p.y); $('.rt2', dayEl).style.strokeDasharray = `${f} 2`;
    V('t').textContent = hm(h); V('s').textContent = sp; V('f').textContent = Math.round(at(F, h)); $('.day-g i', dayEl).style.left = (h - 7) / 12 * 100 + '%'; r.setAttribute('aria-valuetext', `${hm(h)}, ${sp} ${u('км/ч')}, ${Math.round(at(F, h))} ${u('л')}`);
    $$('.day-e button', dayEl).forEach(b => b.setAttribute('aria-pressed', Math.abs(b.dataset.h - h) < .03));
  };
  r.addEventListener('input', () => set(+r.value));
  $$('.day-e button', dayEl).forEach(b => b.addEventListener('click', () => { r.value = b.dataset.h; set(+b.dataset.h); }));
  set(+r.value); addEventListener('pageshow', () => set(+r.value));
}
/* подбор комплекта */
const kb = $('#kb');
if (kb) {
  const show = (sel, f) => $$(sel, kb).forEach(e => { e.hidden = !f(e); });
  const upd = () => {
    const box = $('[name=kb-o]:checked', kb).value === 'box', ts = box ? [] : $$('#kb-t input:checked', kb).map(i => i.value), sys = $('[name=kb-s]:checked', kb), own = sys.value === '0';
    const d = box ? 'dtm-x-series' : ts.some(x => x === 'can' || x === 'jam') ? 'dtm-sc' : 'dtm-sb';
    $('#kb-t').disabled = box;
    show('[data-d]', e => e.dataset.d === d); show('[data-k]', e => ts.includes(e.dataset.k));
    show('[data-none]', e => !ts.length && (e.dataset.none === 'box') === box); show('[data-w]', e => (e.dataset.w === '0') === own);
    $('#kb-n').textContent = sys.dataset.n; $('#kb-m').style.visibility = box ? 'hidden' : '';
    const names = $$('[data-d],[data-k]', kb).filter(e => !e.hidden).map(e => e.dataset.n).concat(sys.dataset.n);
    $('#kb-go').href = `${kb.dataset.href}?m=${encodeURIComponent(names.join(', '))}#contacts`;
  };
  // высота карточки постоянная: выбор датчиков не двигает страницу
  const fix = () => { const r = $('.kb-r', kb), sh = $$('[data-k]', kb), h = sh.map(e => e.hidden); r.style.minHeight = ''; if (innerWidth > 900) { sh.forEach(e => { e.hidden = false; }); r.style.minHeight = r.offsetHeight + 'px'; sh.forEach((e, i) => { e.hidden = h[i]; }); } };
  kb.addEventListener('change', upd); upd(); addEventListener('pageshow', upd); fix(); document.fonts?.ready.then(fix); let kw = innerWidth; addEventListener('resize', () => { if (innerWidth !== kw) { kw = innerWidth; fix(); } });
}
})();
