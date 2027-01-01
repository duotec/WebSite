(() => {
const D = window.DT, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const u = s => D.ui[s] || s, R = document.body.dataset.root, A = document.body.dataset.assets;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const X = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>', DN = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';
const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', b === on));
// цели Яндекс Метрики: без счётчика (src/metrika.js) вызов ничего не делает
window.DTGoal = window.DTGoal || (() => {});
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
// Тема и язык переходят между сайтом и порталами вместе с человеком (portals/README.md)
{
  const q = new URLSearchParams(location.search), lg = q.get('dt-lang');
  if (lg || q.has('dt-theme')) {
    q.delete('dt-theme'); q.delete('dt-lang'); if (/^(ru|en|es|kk)$/.test(lg)) try { localStorage.setItem('dt-lang', lg); } catch {}
    const rest = (q + '' ? '?' + q : '') + location.hash, to = lg && lg !== document.documentElement.lang && $$('[data-lang]').find(a => a.lang === lg);
    if (to) location.replace(to.href.split(/[?#]/)[0] + rest); else history.replaceState(history.state, '', location.pathname + rest);
  }
  const picked = () => { try { return localStorage.getItem('dt-lang') === 'ru'; } catch { return false; } };
  const tag = e => {
    const a = e.target.closest?.('a[href^="https://"]'); if (!a || !/^((hub|monitor|can)\.duotec\.ru|webconfigurator\.ru)$/.test(a.hostname)) return;
    const u = new URL(a.href), th = document.documentElement.dataset.theme, l = document.documentElement.lang;
    // только то, что человек выбрал: значение по умолчанию не должно стирать его выбор в портале
    if (/^(light|dark)$/.test(th)) u.searchParams.set('dt-theme', th);
    if (l !== 'ru' || picked()) u.searchParams.set('dt-lang', l); a.href = u;
  };
  ['click', 'auxclick'].forEach(k => document.addEventListener(k, tag, true));
}
$$('[data-lang]').forEach(a => a.addEventListener('click', () => { try { localStorage.setItem('dt-lang', a.lang); } catch {} a.href = a.href.split(/[?#]/)[0] + location.search + location.hash; }));

subs.forEach(s => s.addEventListener('mouseleave', () => s.classList.remove('noh')));
$('.hdr').addEventListener('focusout', e => { if (e.relatedTarget && !e.relatedTarget.closest('.hdr')) { openNav(false); closeSubs(); } });

/* поиск */
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u0305\u0307-\u036f]/g, '').normalize('NFC').replace(/[\s\u00a0\u2060-]+/g, '');
const T = u('Терминалы'), idx = [
  ...D.models.map(m => ({ g: 'Терминалы', h: `${R}catalog/${m.id}/`, b: m.n, s: m.v[1] + (m.st === 'active' ? '' : ' · ' + m.v[0]), k: m.v.join(' ') + ' ' + m.k + (m.s === 'X' && m.st === 'active' ? ' x-line' : ''), w: m.st === 'active' ? 0 : 1 })),
  ...D.modules.map(m => ({ g: 'Модули', h: `${R}catalog/${m.id}/`, b: m.n, s: m.d, k: m.k + (/dut/.test(m.id) ? ' топливо fuel' : ''), w: 0 })),
  ...D.places.map(p => ({ g: 'Города', h: `${R}coverage/?city=${encodeURIComponent(p.id)}`, b: p.c, s: `${p.n} · ${p.d}`, k: p.k, w: 0 })),
  ...D.docs.map(p => ({ g: 'Документация (Docs)', h: p[0], b: p[1], s: p[2], k: p[3], w: 0 })),
  ...D.pages.map(p => ({ g: 'Разделы', h: /^http/.test(p[0]) ? p[0] : R + p[0], b: p[1], s: '', k: p[2], w: 0 })),
].map(x => { const a = `${x.b} ${x.s} ${x.k}`; return { ...x, t: norm(x.b), k: norm(a), ws: a.toLowerCase().normalize('NFD').replace(/[\u0300-\u0305\u0307-\u036f]/g, '').normalize('NFC').split(/[^\p{L}\p{N}]+/u) }; });
// как пишут на слух: вифи, егтс, рс-485
// короткое слово ищем только с начала слова: CAN не должен находиться в «alcance»
const pre = (z, y) => z.startsWith(y) && !(y === 'can' && z.startsWith('cantid'));
const has = (x, y) => y.length < 4 ? x.ws.some(z => pre(z, y)) : x.k.includes(y);
const STOP = new Set('с и для на в к из по with for and the of con de para y el la en'.split(' '));
const AL = [['вифи', 'wifi'], ['вайфай', 'wifi'], ['блютуз', 'bluetooth'], ['блютус', 'bluetooth'], ['егтс', 'egts'], ['виалон', 'wialon'], ['рс485', 'rs485'], ['рс232', 'rs232'], ['канфд', 'canfd'], ['лте', 'lte'], ['юсб', 'usb']];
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
  if (!raw) { $('#sq').setAttribute('aria-expanded', false); box.removeAttribute('role'); say.textContent = ''; box.innerHTML = pop; return; }
  const look = q => { const full = AL.reduce((s, [a, b]) => s.replace(a, b), norm(q)).replace(/^кан$/, 'can'), w = q.split(/\s+/).filter(x => !STOP.has(x.toLowerCase())).map(norm).filter(Boolean); let h = idx.filter(x => full.length < 4 ? x.ws.some(y => pre(y, full)) || x.t.startsWith(full) : x.k.includes(full)); if (!h.length && w.length > 1) h = idx.filter(x => w.every(y => has(x, y))); return h.sort((a, b) => (b.t.startsWith(full) - a.t.startsWith(full)) || (b.t.includes(full) - a.t.includes(full)) || a.w - b.w); };
  const nm = model(norm(raw)); let guess = false, hit = look(raw); if (!hit.length) { const w = raw.split(/\s+/).filter(x => x.length > 2 && !STOP.has(x.toLowerCase())).map(y => norm(y.length > 6 ? y.slice(0, -1) : y)), sc = x => w.filter(y => has(x, y)).length; if (w.length) { hit = idx.filter(sc).sort((a, b) => sc(b) - sc(a) || a.w - b.w); const top = hit.length ? sc(hit[0]) : 0; hit = hit.filter(x => sc(x) === top); guess = !!hit.length; } }
  if (nm !== norm(raw)) { const m = idx.filter(x => /catalog\//.test(x.h) && x.t.includes(nm) && nm.length > 1); hit = [...m, ...hit.filter(x => !m.includes(x))]; }
  if (!hit.length) { hit = look(swap(raw)); guess = !!hit.length; }
  if (!hit.length && norm(raw).length > 2) { const q = norm(raw), qs = [q, model(q)]; hit = idx.filter(x => [x.t, x.t.replace('dtm', '')].some(t => qs.some(y => near(y, t)))); if (!hit.length) for (const y of ['CAN FD', 'RS-485', 'RS-232', 'Wi-Fi']) if (near(q, norm(y))) hit = look(y); guess = !!hit.length; }
  const by = {}; hit.forEach(x => (by[x.g] ??= []).push(x)); let n = 0; say.textContent = `${u('Найдено')}: ${hit.length}`;
  $('#sq').setAttribute('aria-expanded', !!hit.length); if (hit.length) { box.setAttribute('role', 'listbox'); box.innerHTML = (guess ? `<p class="empty">${u('Возможно, вы искали')}:</p>` : '') + Object.entries(by).map(([g, l]) => `<h3 role="presentation">${u(g)}</h3>${l.slice(0, 10).map(x => `<a role="option" aria-selected="false" id="so-${n++}" href="${x.h}"${/^http/.test(x.h) ? ' target="_blank" rel="noopener"' : ''}><b>${esc(x.b)}</b>${x.s ? `<span>${esc(x.s)}</span>` : ''}</a>`).join('')}${l.length > 10 ? `<p class="empty">${u('Ещё')} ${l.length - 10}. ${u('Уточните запрос')}</p>` : ''}`).join(''); }
  else { box.removeAttribute('role'); box.innerHTML = `<p class="empty">${u('Ничего не найдено. Проверьте написание или спросите инженера:')} <a href="tel:${D.tel.replace(/[^+\d]/g, '')}">${D.tel}</a>, <a href="mailto:${D.mail}">${D.mail}</a></p>${pop}`; }
  document.dispatchEvent(new CustomEvent('search:draw', { detail: { box, raw } }));   // магазин добавляет свои цены
}
$$('[data-search]').forEach(b => b.addEventListener('click', () => openSearch()));

/* печать раскрывает свёрнутые параметры */
addEventListener('beforeprint', () => $$('details:not([open])').forEach(d => { d.open = true; d.dataset.pr = 1; }));
addEventListener('afterprint', () => $$('details[data-pr]').forEach(d => { d.open = false; delete d.dataset.pr; }));

/* формы: на сервер, если он указан в data/config.json, иначе письмом */
// окно заявки открывается со всех кнопок запроса; без скрипта ссылка ведёт к форме контактов
const ask = $('#ask'); if (ask) {
  const f = $('form', ask), h = $('h2', ask), base = f.dataset.subject; let down = null;
  const openAsk = (topic, title) => { h.textContent = topic ? `${title}: ${topic}` : title; f.dataset.topic = topic; f.dataset.subject = topic ? `${base}: ${topic}` : title; $$('.fe', f).forEach(e => { e.hidden = true; }); $$('[aria-invalid]', f).forEach(e => { e.removeAttribute('aria-invalid'); e.removeAttribute('aria-describedby'); }); $('.f-msg', f).className = 'f-msg'; $('.f-msg', f).textContent = ''; $('#af-k').value = ''; if (!ask.open) ask.showModal(); ask.scrollTop = 0; $('input', f).focus(); };
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-ask],a[href*="#contacts"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || !a.closest('main')) return;
    const sp = new URL(a.href).searchParams, m = sp.get('m'), topic = a.dataset.ask || m; if (!topic && !a.classList.contains('btn')) return;
    e.preventDefault(); openAsk(topic || '', topic ? u('Запросить КП') : u('Вопрос инженеру')); if (sp.has('q')) $('#af-k').value = sp.get('q');
  });
  $('.ib', ask).addEventListener('click', () => ask.close());
  ask.addEventListener('pointerdown', e => { down = e.target; }); ask.addEventListener('click', e => { if (e.target === ask && down === ask) ask.close(); });
}
$$('[data-topic]:not(form)').forEach(a => a.addEventListener('click', () => { const m = $('#rd-m'); if (m && !m.value) m.value = `${a.dataset.topic}: `; }));
const want = new URLSearchParams(location.search).get('m'); const qty = new URLSearchParams(location.search).get('q'); if (want && $('#cf-m')) $('#cf-m').value = `${u('Интересует')}: ${want}${/^\d{1,6}$/.test(qty) ? ` × ${qty}` : ''}`;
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
      const w = document.createElement('span'); w.className = 'f-w'; w.append(c); [['Telegram', D.tg], ['MAX', D.max]].forEach(([n, h]) => { const a = document.createElement('a'); a.className = 'btn sm'; a.textContent = n; a.href = h; a.target = '_blank'; a.rel = 'noopener'; w.append(a); }); m.classList.add('wait'); m.append(w); m.scrollIntoView({ block: 'nearest' }); setTimeout(() => { busy = false; }, 1500); window.DTGoal('lead_mail');
      return;
    }
    b.setAttribute('aria-disabled', 'true'); m.textContent = u('Отправляем…');
    const stop = new AbortController(), tm = setTimeout(() => stop.abort(), 15000);
    try {
      const r = await fetch(D.form, { method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ form: f.id, lang: document.documentElement.lang, subject: f.dataset.subject, topic: f.dataset.topic, page: location.href, fields: Object.fromEntries(all.filter(e => e.dataset.k && e.value.trim()).map(e => [e.dataset.k, e.value.trim()])), text: o }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw 0;
      window.DTGoal('lead'); f.reset(); m.textContent = u('Заявка отправлена. Ответим по телефону или на почту.');
    } catch { m.classList.add('err'); m.textContent = `${u('Не удалось отправить. Напишите на')} ${D.mail}`; }
    m.scrollIntoView({ block: 'nearest' }); clearTimeout(tm); b.removeAttribute('aria-disabled'); busy = false;
  });
});

/* телеметрия: дорожки от прибора к каналам и события рейса */
const F = $('#f1');
if (F) {
  /*LIVE*/
  const RG = { speed: [0, 110], rpm: [0, 2400], fuel: [20, 90], temp: [-22, -4], lte: [-105, -55], gnss: [6, 18] };
  const rpmAt = s => 650 + s * (s < 25 ? 62 : s < 48 ? 36 : s < 72 ? 32 : 26.53) * .72;
  const liveAt = n => { const m = n + 13, s = 70 + 12 * Math.sin(m / 9) + 4.5 * Math.sin(m / 3.1); return { speed: s, rpm: rpmAt(s), fuel: 76.4 - n % 900 * .012, temp: -18.2 + .5 * Math.sin(n / 14), lte: -71 + 5 * Math.sin(n / 5), gnss: 12 + Math.round(1.6 * Math.sin(n / 11)) }; };
  const livePath = (id, a) => { const [lo, hi] = RG[id], p = a.map((v, i) => `${(i * 200 / (a.length - 1)).toFixed(1)},${(42 - 40 * Math.min(1, Math.max(0, (v - lo) / (hi - lo)))).toFixed(1)}`).join('L'); return { ln: 'M' + p, ar: `M0,44L${p}L200,44Z` }; };
  /*END*/
  const T = $('.f1-t', F), chs = $$('.ch', F), ids = chs.map(c => c.dataset.ch);
  const TH = { speed: 90, temp: -15 }, LG = JSON.parse(F.dataset.log);
  const lang = document.documentElement.lang.replace('kk', 'ru'), f = (v, d) => v.toLocaleString(lang, { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '\u2212');

  /* дорожки: от прибора к своему каналу, без пересечений */
  let tr = [];
  const route = p => p.map((q, i) => { if (!i || i === p.length - 1) return (i ? 'L' : 'M') + q.join(' '); const a = p[i - 1], b = p[i + 1], k = (m, n) => { const l = Math.hypot(n[0] - m[0], n[1] - m[1]) || 1, c = Math.min(9, l / 2); return [m[0] + (n[0] - m[0]) / l * c, m[1] + (n[1] - m[1]) / l * c].join(' '); }; return `L${k(q, a)}L${k(q, b)}`; }).join('');
  const wire = () => {
    const o = F.getBoundingClientRect(), R = e => { const r = e.getBoundingClientRect(); return { l: r.left - o.left, t: r.top - o.top, r: r.right - o.left, b: r.bottom - o.top, w: r.width, h: r.height }; };
    const im = R($('.dev img', F)), lv = R($('.f1-l', F)), g = innerWidth > 620 ? 7 : 6, wide = innerWidth > 1200, W = innerWidth, ph = W <= 900, sx = im.l + im.w * (W <= 620 ? .66 : ph ? .27 : wide ? .24 : .13), sy = im.t + im.h * (ph ? .6 : .45), E = wide ? (R($('.f1-l h2', F)).r + R($('.f1-e', F)).l) / 2 - 2.5 * g : 0;
    const top = R(chs[0]).t, xs = chs.map(c => R(c.firstElementChild).l + 5), bus = top - 58;
    T.innerHTML = ids.map((id, i) => {
      const x = sx + i * g, y1 = lv.t - 12 - (5 - i) * g; let p;
      if (wide) { const e = E + i * g, right = xs[i] > e, b = bus + (right ? 5 - i : i) * g; p = [[x, sy], [x, y1], [e, y1], [e, b], [xs[i], b], [xs[i], top - 8]]; }
      else { const w = R($('.f1-l .wrap', F)), e = w.l + 5 + i * (w.w - 10) / 5, lft = e < x; p = [[x, sy], [x, lv.t - 12 - (lft ? 5 - i : i) * g], [e, lv.t - 12 - (lft ? 5 - i : i) * g], [e, lv.t]]; }
      const d = route(p), z = p.at(-1);
      return `<g data-c="${id}"><path class="w" d="${d}"/><path class="z" pathLength="100" d="${d}"/><circle cx="${z[0]}" cy="${z[1]}" r="4.500"/></g>`;
    }).join('');
    tr = $$('g', T);
  };
  const pulse = () => { if (!calm.matches) tr.forEach((g, i) => $('.z', g).animate([{ strokeDasharray: '4 300', strokeDashoffset: 4 }, { strokeDasharray: '4 300', strokeDashoffset: -100 }], { duration: 620, delay: i * 45, easing: 'ease-in-out' })); };

  /* рейс: базовая модель сайта плюс событие */
  const N = 48, h = {}; let n = -N, ev = '', k = 0, stop = 0, dr = 0, tp = 0, fs = 0, paused = false, seen = true, buf = [], own = false, idle = 0, turn = 0;
  ids.forEach(i => { h[i] = []; });
  const next = () => {
    n++; if (ev) k++;
    const go = (ev === 'drain' && k < 9) || (ev === 'fill' && k < 8);
    stop += ((go ? 0 : 1) - stop) * .5; if (n < -N + 2) stop = 1;
    fs += ((ev === 'fast' && k < 8 ? 1 : 0) - fs) * .55; tp += ((ev === 'warm' && k < 9 ? 1 : 0) - tp) * .28;
    if (ev === 'drain' && k > 1 && k < 8) dr += 14 / 6; if (ev === 'fill' && k > 2) dr = Math.max(0, dr - full / 5);
    const a = liveAt(n), s = (a.speed + (96 - a.speed) * fs) * stop, sp = s < 1 ? 0 : s;
    return { ...a, speed: sp, rpm: go && k > 2 ? 0 : rpmAt(sp), fuel: a.fuel - dr, temp: a.temp + 9.5 * tp };
  };
  const put = a => ids.forEach(i => { h[i].push(a[i]); if (h[i].length > N) h[i].shift(); });
  const Y = (i, v) => 42 - 40 * Math.min(1, Math.max(0, (v - RG[i][0]) / (RG[i][1] - RG[i][0])));
  const draw = () => {
    chs.forEach(c => { const i = c.dataset.ch, a = h[i], p = livePath(i, a); $('.ln', c).setAttribute('d', p.ln); $('.ar', c).setAttribute('d', p.ar); if (TH[i] !== undefined) $('.th', c).setAttribute('d', `M0 ${Y(i, TH[i])}H200`); $('b', c).textContent = i === 'lte' && F.classList.contains('off') ? LG[0] : f(a.at(-1), i === 'fuel' || i === 'temp' ? 1 : 0); });
    $('#pos', F).textContent = `${(55.75338 + Math.sin(n / 60) * .01).toFixed(5)}, ${(37.60445 + n % 900 * .00021).toFixed(5)}`;
  };
  const alarm = (i, on) => [$(`.ch[data-ch=${i}]`, F), $(`g[data-c=${i}]`, T)].forEach(e => e && e.classList.toggle('al', on));
  let told = '', was = false, full = 0;
  const pin = $('.f1-al', F), flag = x => { if (x) pin.textContent = x; pin.classList.toggle('on', !!x); };
  const say = (b, t, ok, key = b) => { if (key !== told) { told = key; if (own) $('#f1-s').textContent = `${b} ${t}`; } $('.f1-g', F).innerHTML = `<time>${new Date().toLocaleTimeString(lang === 'en' ? 'en-GB' : lang, { hour: '2-digit', minute: '2-digit' })}</time><b${ok ? ' class="ok"' : ''}>${b}</b> ${t}`; };
  const CH = { drain: 'fuel', warm: 'temp', fast: 'speed' }, btns = $$('.f1-e button', F);
  const mark = () => btns.forEach(b => { b.setAttribute('aria-pressed', b.dataset.e === ev); });
  const end = () => { if (ev === 'warm') say(LG[16], '', 1); if (ev === 'fast') say(LG[17], '', 1); if (ev === 'fill') dr = 0; if (was) setP(true); was = own = false; idle = 0; flag(); ids.forEach(i => alarm(i, false)); ev = ''; mark(); };
  /* показ событий по кругу, как в рейсе; выбранное вручную прерывает текущее */
  const TOUR = ['drain', 'warm', 'fast', 'off', 'fill'];
  const cut = () => { F.classList.remove('off'); buf.splice(0).forEach(put); flag(); ids.forEach(i => alarm(i, false)); ev = ''; };
  const start = (e, hand) => {
    if (hand) { if (e === ev && ev) { setP(false); return; } was = paused || (own && was); cut(); own = true; setP(false); $('.f1-l', F).scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); }
    told = ''; ev = e; k = 0; turn = (TOUR.indexOf(e) + 1) % TOUR.length; full = dr;
    if (e === 'drain' && dr > 30) dr = 0;
    if (e === 'off') { buf = []; F.classList.add('off'); $('.f1-mem b', F).textContent = 0; draw(); say(LG[1], LG[2]); }
    else say({ drain: LG[3], warm: LG[4], fast: LG[5], fill: LG[3] }[e], LG[6]);
    mark();
  };
  const tick = () => {
    if (ev === 'off') {
      const a = next(); buf.push(a); $('.f1-mem b', F).textContent = buf.length;
      if (k > 8) {
        F.classList.remove('off'); say(LG[7], `${buf.length} ${LG[8]}`, 1);
        const q = buf; const run = () => { if (ev !== 'sync' || q !== buf) return; const x = q.shift(); if (!x) return end(); put(x); draw(); if (calm.matches) run(); else { pulse(); setTimeout(run, 110); } }; ev = 'sync'; mark(); run();
      }
      return;
    }
    if (ev === 'sync') return;
    if (!ev && ++idle > 4) { if (TOUR[turn] === 'fill' && !dr) turn = 0; start(TOUR[turn]); }
    const a = next(); pulse(); put(a); setTimeout(draw, calm.matches ? 0 : 560);
    if (ev === 'fast' && a.speed > 90) { alarm('speed', true); flag(LG[9]); if (k > 3) say(LG[9], `· ${LG[10]}. ${LG[11]}`); }
    if (ev === 'warm' && a.temp > -15) { alarm('temp', true); flag(`${LG[12]} ${f(a.temp, 1)} °C`); if (k < 11) say(`${LG[12]} ${f(a.temp, 1)} °C`, `· ${LG[13]}. ${LG[11]}`, 0, 'warm'); }
    if (ev === 'drain' && k > 3) { alarm('fuel', true); flag(k > 7 ? LG[14] : LG[18]); if (k > 7) say(LG[14], `· ${LG[15]}. ${LG[11]}`); }
    if (ev === 'fill' && k > 7) say(LG[19], LG[20], 1);
    if (ev && k > 15) end();
  };
  const pb = $('#live-btn', F), setP = p => { paused = p; $('.f1-l', F).classList.toggle('paused', p); pb.setAttribute('aria-label', p ? pb.dataset.r : pb.dataset.p); mark(); };
  pb.addEventListener('click', () => setP(!paused));
  btns.forEach(b => b.addEventListener('click', () => start(b.dataset.e, true))); mark();
  for (let i = 0; i < N; i++) put(next()); draw(); setP(false);
  new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; }).observe(F);
  const lay = () => { wire(); if (CH[ev]) alarm(CH[ev], $(`.ch[data-ch=${CH[ev]}]`, F).classList.contains('al')); };
  lay(); new ResizeObserver(lay).observe(F); document.fonts?.ready.then(lay);
  setInterval(() => { if (seen && !document.hidden && !paused) tick(); }, 1000);
}

/* сравнение */
const cmp = $('#cmp');
if (cmp) {
  const q = new URLSearchParams(location.search).get('m'), M = D.models, by = Object.assign(Object.create(null), Object.fromEntries(M.map(m => [m.id, m]))); by['dtm-x-line'] = by['dtm-x-series'];
  const live = M.filter(m => m.st === 'active'), of = s => live.filter(m => m.s === s), sers = [...new Set(['M', 'S', 'X', ...live.map(m => m.s)])].filter(s => of(s).length), many = sers.filter(s => of(s).length > 1), pick = ['dtm-mb', 'dtm-mc', 'dtm-sc'].filter(i => by[i]?.st === 'active');
  const st = { mode: 'series', ser: many[0] || sers[0], pick: pick.length > 1 ? pick : live.slice(0, 3).map(m => m.id), diff: new URLSearchParams(location.search).has('diff'), shut: new Set() }, SP = new URLSearchParams(location.search);
  if (SP.get('mode') === 'models') { st.mode = 'models'; if (many.includes(SP.get('s'))) st.ser = SP.get('s'); }
  if ('short' in cmp.dataset) [...new Set(D.rows.map(r => r[0]))].slice(2).forEach(g => st.shut.add(g));
  $('#diff').checked = st.diff;
  if (q) { const p = [...new Set(q.split(',').map(x => by[x]?.id).filter(Boolean))].slice(0, 6); if (p.length) { st.pick = p; st.mode = 'custom'; } }
  if ('short' in cmp.dataset && history.state?.cmp) { Object.assign(st, history.state.cmp); $('#diff').checked = st.diff; }
  const cols = () => st.mode === 'series' ? sers.map(s => ({ n: `DTM ${s} series`, g: of(s) })) : (st.mode === 'models' ? of(st.ser) : st.pick.map(i => by[i])).map(m => ({ n: m.n, g: [m] }));
  const cell = (c, i) => { const o = new Map(); c.g.forEach(m => o.set(m.v[i], [...(o.get(m.v[i]) || []), m.n.replace('DTM ', '')])); return [...o]; };
  const txt = c => c.map(([v, n]) => c.length > 1 ? `${v} (${n.join(', ')})` : v).join('; ');
  const model = () => { const C = cols(); return { C, L: D.rows.map(([g, n], i) => { const c = C.map(x => cell(x, i)); return { g, n, c, d: new Set(c.map(txt)).size > 1 }; }) }; };
  function sub() {
    const b = $('#cmp-sub');
    if (st.mode === 'series') b.innerHTML = '';
    else if (st.mode === 'models') { b.innerHTML = `<div class="chips">${many.map(s => `<button type="button" data-s="${s}" aria-pressed="${s === st.ser}">DTM ${s} series</button>`).join('')}</div>`; }
    else {
      const wasOpen = $('.pick', b)?.open ?? !q;
      b.innerHTML = `<details class="pick"${wasOpen ? ' open' : ''}><summary>${u('Выбрано моделей')}: ${st.pick.length} ${u('из')} 6. ${u('Изменить')}</summary>${[['active', 'Актуальные линейки'], ['support', 'На поддержке'], ['archive', 'Сняты с производства']].map(([k, n]) => `<h4>${u(n)}</h4><div class="chips">${M.filter(m => m.st === k).map(m => { const on = st.pick.includes(m.id); return `<button type="button" data-p="${m.id}" aria-pressed="${on}"${!on && st.pick.length > 5 ? ' disabled' : ''}>${m.n}</button>`; }).join('')}</div>`).join('')}</details>`;
    }
  }
  const fitT = () => { const box = $('#cmp-t'); box.classList.remove('fit'); if (innerWidth > 1000 && box.scrollWidth <= box.clientWidth + 1) box.classList.add('fit'); edge(); };
  const edge = () => { const b = $('#cmp-t'); b.classList.toggle('more-r', b.scrollLeft + b.clientWidth < b.scrollWidth - 4); };
  $('#cmp-t').addEventListener('scroll', edge, { passive: true });
  let fw = innerWidth; addEventListener('resize', () => { if (innerWidth !== fw) { fw = innerWidth; fitT(); } });
  function draw() {
    $$('[data-mode]', cmp).forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === st.mode)); sub();
    const { C, L } = model(), box = $('#cmp-t'), dn = L.filter(r => r.d).length, few = C.length < 2;
    $('#cmp-n').textContent = few ? u('Выберите от 2 до 6 моделей') : `${u('Строк с различиями')}: ${dn} ${u('из')} ${L.length}`;
    const rq = $('#rfq'), ser = st.mode === 'series'; rq.hidden = !C.length; rq.textContent = ser ? u('Помощь с выбором') : `${u('Запросить КП')}: ${C.map(c => c.n.replace('DTM ', '')).join(', ')}`; rq.href = ser ? `${R}about/#contacts` : `${R}about/?m=${encodeURIComponent(C.map(c => c.n).join(', '))}#contacts`;
    let g = '', h = '';
    L.forEach((r, i) => {
      const grp = L.filter(x => x.g === r.g && (!st.diff || x.d)); if (st.diff && !few && !r.d) return;
      if (r.g !== g) { g = r.g; h += `${h ? '</tbody><tbody>' : ''}<tr class="g"><th colspan="${C.length + 1}" scope="rowgroup"><button type="button" data-g="${esc(g)}" aria-expanded="${!st.shut.has(g)}">${DN}${g}</button></th></tr>`; }
      if (!st.shut.has(g)) h += `<tr${r.d || few ? '' : ' class="same"'}><th scope="row">${r.n}</th>${r.c.map(c => `<td>${c.map(([v, n]) => `<p>${c.length > 1 ? `<small>${n.join(', ')}</small>` : ''}${i === 3 ? esc(v).replace(/\([^()]*\bLATAM[^()]*\)/, m => `<span class="nw">${m}</span>`).replace(/\b(EMEA|LATAM|Global)\b/g, '<b class="bnd">$1</b>') : esc(v)}</p>`).join('')}</td>`).join('')}</tr>`;
    });
    box.innerHTML = `<table class="ct"><caption class="vh">${u('Сравнение трекеров')}</caption><thead><tr><th scope="col">${u('Параметр')}</th>${C.map(c => `<th scope="col">${c.g.length === 1 ? `<a href="${R}catalog/${c.g[0].id}/">${c.n}</a>` : c.n}${st.mode === 'custom' && C.length > 1 ? `<button class="rm" type="button" data-x="${c.g[0].id}" aria-label="${u('Убрать')} ${c.n}">${X}</button>` : ''}</th>`).join('')}</tr></thead><tbody>${h || `<tr><td colspan="${C.length + 1}">${u('Различий нет')}</td></tr>`}</tbody></table>`;
    fitT();
    const mb = $('.more', cmp); if (mb) mb.hidden = !st.shut.size;
    // магазин добавляет строку с ценами (src/shop.js)
    cmp.cols = C.map(c => c.g.map(m => m.id)); cmp.dispatchEvent(new Event('cmp:draw'));
  }
  const state = () => { const p = [st.mode === 'custom' && st.pick.length && 'm=' + st.pick.join(','), st.mode === 'models' && 'mode=models&s=' + st.ser, st.diff && 'diff=1'].filter(Boolean); return p.length ? '?' + p.join('&') : ''; };
  const url = () => { const f = $('.cmp-e a', cmp); if (f) { f.href = R + 'compare/' + state(); history.replaceState({ ...history.state, cmp: { mode: st.mode, ser: st.ser, pick: st.pick, diff: st.diff } }, ''); } else history.replaceState(null, '', location.pathname + state()); };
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
  addEventListener('pageshow', () => { if ($('#diff').checked !== st.diff) { st.diff = $('#diff').checked; draw(); } });
  $('#diff').addEventListener('change', e => { st.diff = e.target.checked; draw(); url(); });
  $('#csv').addEventListener('click', () => {
    const { C, L } = model(), sep = document.documentElement.lang === 'en' ? ',' : ';', c = s => `"${String(s).replace(/\u2060/g, '').replace(/\u00a0/g, ' ').replace(/^\s*[=+@-]/, "'$&").replace(/"/g, '""')}"`;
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
  const put = id => history.replaceState(null, '', location.pathname + location.search + (id === 'active' ? '' : '#' + id));
  l.forEach((b, i) => { b.onclick = () => { go(b.id.slice(2)); put(b.id.slice(2)); }; b.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); const id = l.at(e.key === 'Home' ? 0 : -1).id.slice(2); go(id, true); put(id); } if (d) { const id = l[(i + d + l.length) % l.length].id.slice(2); go(id, true); put(id); } }; });
  const hash = () => { const h = location.hash.slice(1); if (h === 'support' || h === 'archive') { go(h); $('#dtm').scrollIntoView(); } }; hash(); addEventListener('hashchange', hash);
}
const fl = $('[data-filter]');
if (fl) fl.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; press($$('button', fl), b); $$('#mods [data-cat]').forEach(m => { m.hidden = !!b.dataset.f && m.dataset.cat !== b.dataset.f; }); $('#mods-s').textContent = `${u('Найдено')}: ${$$('#mods [data-cat]:not([data-cat=""]):not([hidden])').length}`; });

const need = $('#need');
if (need) {
  const c = $$('#active .mc'), q0 = new URLSearchParams(location.search).get('need'), act = () => $$('[aria-pressed=true]', need).map(x => x.dataset.n);
  const upd = now => {
    const w = act(), ok = c.filter(m => w.every(n => m.dataset.n.split(',').includes(n)));
    c.forEach(m => { (m.closest('.mcw') || m).hidden = !ok.includes(m); });
    $$('#active .fam').forEach(f => { f.hidden = !$$('.mc', f).some(m => ok.includes(m)); });
    // номера чипов: 6 = IP67, 7 = LATAM. В таблице это часто исполнение по заказу
    const opt = w.some(n => n === '6' || n === '7') && ok.length ? '. ' + u('IP67 и LATAM у части моделей делаем по заказу') : '';
    $('[role=status]', need).textContent = !w.length ? (now ? `${u('Подходит моделей')}: ${c.length}` : '') : ok.length ? `${u('Подходит моделей')}: ${ok.length}${opt}` : u('Таких моделей нет, снимите одно из условий');
    const a = $('a', need); a.hidden = !w.length || ok.length < 2; a.href = `${R}compare/?m=${ok.slice(0, 6).map(m => m.dataset.id).join(',')}`; $('[data-reset]', need).hidden = !w.length;
  };
  if (q0) $$('[data-n]', need).forEach(b => b.setAttribute('aria-pressed', q0.split(',').includes(b.dataset.n)));
  need.addEventListener('click', e => {
    const b = e.target.closest('[data-n]'), r = e.target.closest('[data-reset]'); if (!b && !r) return;
    if (r) { $$('[data-n]', need).forEach(x => x.setAttribute('aria-pressed', false)); $('[data-n]', need).focus(); } else b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    upd(1); const w = act(); history.replaceState(null, '', location.pathname + (w.length ? '?need=' + w.join(',') : '') + location.hash);
  });
  upd();
}

/* галерея, разъём */
$$('[data-gal]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('[data-src]'); if (!b) return; press($$('[data-src]', g), b); const i = $('img', g), n = b.dataset.src, s = `${A}assets/${n}`; if (/\.\w+$/.test(n)) { i.removeAttribute('srcset'); i.src = s; } else { i.srcset = `${s}-640.webp 640w, ${n === 'dtm-mf-angle' ? `${s}-900.webp 900w, ` : ''}${s}-1300.webp 1300w`; i.src = `${s}-640.webp`; } i.alt = b.dataset.alt; }));
$$('[data-pinout]').forEach(p => { const pins = $$('.pin', p), show = b => { press(pins, b); $('h3', p).textContent = b.textContent; $('.pd', p).textContent = b.dataset.d; $('.pu', p).textContent = b.dataset.u; }; pins.forEach(b => b.addEventListener('click', () => show(b))); show(pins.find(b => b.getAttribute('aria-pressed') === 'true') || pins[0]); });

/* «Что внутри»: 3D грузится, когда блок близко */
const inside = $('#inside');
if (inside) { const bls = inside.dataset.model === 'bls', add = n => new Promise((ok, no) => { const s = document.createElement('script'); s.src = `${A}assets/${n}.js?${inside.dataset.v}`; s.onload = ok; s.onerror = no; document.head.append(s); }), io = new IntersectionObserver(e => { if (e[0].isIntersecting) { io.disconnect(); const run = () => Promise.all(['three.min', bls ? 'dut-bls-model' : 'dtm-x-model'].map(add)).then(() => add(bls ? 'inside-bls' : 'inside')).catch(() => {}); 'requestIdleCallback' in window ? requestIdleCallback(run, { timeout: 1500 }) : setTimeout(run, 200); } }, { rootMargin: '0px' }); if (!navigator.connection?.saveData) io.observe(inside); }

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
    const pick = (i, scroll, user = true) => { on = i; pts.forEach((c, j) => c.classList.toggle('on', j === i)); btns.forEach(b => { const y = +b.dataset.i === i; b.classList.toggle('on', y); b.setAttribute('aria-pressed', y); if (y && scroll) { const l = $('#cities'); l.scrollTop += b.getBoundingClientRect().top - l.getBoundingClientRect().top - 60; } }); $('.go', map)?.remove(); if (user) { const a = document.createElement('a'); a.className = 'btn sm go'; a.href = `${R}partners/?city=${encodeURIComponent(P[i].c)}#install`; a.textContent = map.dataset.cta; btns[i === +btns[i]?.dataset.i ? i : btns.findIndex(b => +b.dataset.i === i)].after(a); } if (user) { const l = $('#cities'), d = $('.go', map).getBoundingClientRect().bottom + 12 - l.getBoundingClientRect().bottom; if (d > 0) l.scrollTop += d; } tip.innerHTML = `<b>${esc(P[i].c)}</b>${esc(P[i].d)}`; size(); };
    const filter = () => { const q = norm($('#city-q').value); let n = 0; btns.forEach(b => { const p = P[+b.dataset.i], ok = (!reg || p.r === reg) && (!q || norm(p.k + p.c + p.n).includes(q)); b.hidden = !ok; pts[+b.dataset.i].classList.toggle('off', !ok); n += ok; }); $$('[data-c]').forEach(c => { c.hidden = !$('button:not([hidden])', c); }); $('.empty', map).hidden = !!n; if (on >= 0 && pts[on].classList.contains('off')) { on = -1; place(); } };
    btns.forEach(b => b.addEventListener('click', () => pick(+b.dataset.i)));
    svg.addEventListener('click', e => { let best = 24, hit = -1; pts.forEach((c, i) => { if (c.classList.contains('off')) return; const b = c.getBoundingClientRect(), d = Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY); if (d < best) { best = d; hit = i; } }); if (hit >= 0) pick(hit, true); });
    $$('[data-reg]', map).forEach(b => b.addEventListener('click', () => { press($$('[data-reg]', map), b); reg = b.dataset.reg; filter(); fly(fit()); }));
    let ctm; $('#city-q').addEventListener('input', e => { if (reg && e.target.value.trim()) { reg = ''; press($$('[data-reg]', map), $('[data-reg=""]', map)); fly(HOME); } filter(); clearTimeout(ctm); ctm = setTimeout(() => { const l = btns.filter(b => !b.hidden); $('#city-s').textContent = `${u('Найдено')}: ${l.length}`; if (l.length === 1 && norm(e.target.value).length > 2) pick(+l[0].dataset.i, false); }, 400); });
    svg.setAttribute('viewBox', vb.join(' ')); const mapRo = new ResizeObserver(size); mapRo.observe(svg);
    const c = new URLSearchParams(location.search).get('city'), i = P.findIndex(p => p.id === c); if (i >= 0) { $(`[data-reg="${P[i].r}"]`, map).click(); pick(i, true); } else pick(0, false, false);
  }
}

/* нижняя плашка на телефоне: видна, когда основные кнопки ушли с экрана */
const bar = $('#bar');
if (bar) {
  const els = [$('.pd-t .acts'), $('.end'), $('.ftr')].filter(Boolean), vis = e => { const r = e.getBoundingClientRect(); return r.bottom > 60 && r.top < innerHeight; };
  let tick = 0; const upd = () => { tick = 0; bar.hidden = !bar.contains(document.activeElement) && (scrollY < 300 || els.some(vis)); };
  addEventListener('scroll', () => { tick ||= requestAnimationFrame(upd); }, { passive: true }); upd();
}

/* один день машины */
const dayEl = $('#day');
if (dayEl) {
  const T = JSON.parse(dayEl.dataset.trip), r = $('#day-r'), rt = $('.rt', dayEl), len = rt.getTotalLength(), V = k => $(`[data-v=${k}]`, dayEl), dec = document.documentElement.lang === 'en' ? '.' : ',';
  const at = h => { let i = 1; while (i < T.length - 1 && T[i][0] < h) i++; const p = T[i - 1], q = T[i], k = Math.min(1, Math.max(0, (h - p[0]) / (q[0] - p[0]))); return p.map((x, n) => x + (q[n] - x) * k); };
  const hm = h => { const m = Math.round(h * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const set = h => {
    const [, f, s, l, c] = at(h), p = rt.getPointAtLength(len * f), sp = Math.round(s), fu = Math.round(l);
    $('.me', dayEl).setAttribute('transform', `translate(${p.x} ${p.y})`); $('.rt2', dayEl).setAttribute('stroke-dasharray', `${f} 2`);
    V('t').textContent = hm(h); V('s').textContent = sp; V('f').textContent = fu; V('c').textContent = c.toFixed(1).replace('.', dec).replace('-', '−'); $('.day-g i', dayEl).style.left = (h - 7) / 12 * 100 + '%'; r.setAttribute('aria-valuetext', `${hm(h)}, ${sp} ${u('км/ч')}, ${fu} ${u('л')}`);
    $$('.day-e button', dayEl).forEach(b => b.setAttribute('aria-pressed', Math.abs(b.dataset.h - h) < .03));
  };
  r.addEventListener('input', () => set(+r.value));
  $$('.day-e button', dayEl).forEach(b => b.addEventListener('click', () => { r.value = b.dataset.h; set(+b.dataset.h); }));
  set(+r.value); addEventListener('pageshow', () => set(+r.value));
}
/* экраны Monitor и шаги телеметрии */
$$('[data-vw]').forEach(w => {
  const B = $$('.vw-l button', w), F = $$('.vw-f', w), nav = $$('[data-step]', w), id = b => `${w.dataset.vw}-${b.dataset.k}`, say = $('.vw-n [role=status]', w);
  let cur = 0;
  const load = n => F[n] && $$('img', F[n]).forEach(i => { if (!i.closest(document.documentElement.dataset.theme === 'dark' ? '.on-light' : '.on-dark')) i.loading = 'eager'; });
  const go = n => {
    cur = n; B.forEach((b, i) => b.setAttribute('aria-pressed', i === n)); F.forEach((f, i) => f.classList.toggle('on', i === n));
    const l = B[n].parentNode; if (l.scrollWidth > l.clientWidth) l.scrollLeft = B[n].offsetLeft - l.offsetLeft - 24;
    nav.forEach(b => { b.disabled = b.dataset.step < 0 ? !n : n === B.length - 1; });
  };
  const pick = n => { load(n); go(n); history.replaceState(history.state, '', '#' + id(B[n])); };
  B.forEach((b, i) => { b.addEventListener('click', () => pick(i)); ['pointerenter', 'focus'].forEach(e => b.addEventListener(e, () => load(i))); });
  nav.forEach(b => b.addEventListener('click', () => { const d = +b.dataset.step; pick(Math.min(B.length - 1, Math.max(0, cur + d))); load(cur + d); if (say) say.textContent = $('h3', F[cur]).textContent; if (b.disabled) nav.find(x => x !== b).focus(); }));
  $$('.scr', w).forEach(a => a.addEventListener('click', () => { const s = $('img', a).currentSrc; if (s.endsWith('-m.webp')) a.href = s; }));
  const at = () => B.findIndex(b => '#' + id(b) === location.hash);
  go(Math.max(0, at()));
  addEventListener('hashchange', () => { const n = at(); if (n >= 0) { go(n); F[n].scrollIntoView(); } else if (!location.hash) go(0); });
});
/* комплект на технике */
const k2 = $('#k2');
if (k2) {
  const k = k2, C = JSON.parse(k.dataset.c), q = (s, r = k) => [...r.querySelectorAll(s)];
  const tabs = q('[role=tab]');
  const upd = v => {
    const pic = q(`.k2-p[data-v=${v}]`)[0], pane = q(`.k2-k[data-v=${v}]`)[0], box = q('input', pane), on = box.filter(i => i.checked);
    box.forEach(i => {
      q(`[data-g=${i.value}]`, pic).forEach(g => g.classList.toggle('on', i.checked));
      q(`[data-t=${i.value}]`, pic)[0].setAttribute('aria-pressed', i.checked);
    });
    const c = q('.k2-c', pane)[0], wire = on.some(i => i.dataset.w === 'w');
    if (box.length) c.textContent = C[!on.length ? 3 : wire ? pane.dataset.n === 'DTM SC' ? 0 : 1 : 2];
    q('[data-jam]', pane).forEach(e => { e.hidden = !on.some(i => i.value === 'jam'); }); const go = q('[data-go]', pane)[0];
    go.href = go.getAttribute('href').replace(/[?#].*/, '') + '?m=' + encodeURIComponent([pane.dataset.n, ...on.map(i => i.dataset.n)].join(', ')) + '#contacts';
  };
  const show = (v, f) => {
    tabs.forEach(t => { const s = t.dataset.v === v; t.setAttribute('aria-selected', s); t.tabIndex = s ? 0 : -1; if (s && f) t.focus(); });
    q('.k2-p,.k2-k').forEach(e => { e.hidden = e.dataset.v !== v; });
    history.replaceState({ ...history.state, k2: v }, '');
  };
  if (tabs.some(t => t.dataset.v === history.state?.k2)) show(history.state.k2);
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(t.dataset.v));
    t.addEventListener('keydown', e => { if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); show(tabs.at(e.key === 'Home' ? 0 : -1).dataset.v, 1); } const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); show(tabs[(i + d + tabs.length) % tabs.length].dataset.v, 1); } });
  });
  q('.k2-k').forEach(p => { p.addEventListener('change', () => upd(p.dataset.v)); upd(p.dataset.v); });
  q('.pl2[data-t]').forEach(b => {
    const v = b.closest('.k2-p').dataset.v, i = q(`.k2-k[data-v=${v}] input[value=${b.dataset.t}]`)[0], li = i.closest('li');
    b.addEventListener('click', () => { i.checked = !i.checked; upd(v); });
    const hl = o => () => { li.classList.toggle('hl', o); b.classList.toggle('hl', o); };
    [b, li].forEach(e => { e.addEventListener('pointerenter', hl(1)); e.addEventListener('pointerleave', hl(0)); });
  });
  addEventListener('pageshow', () => q('.k2-k').forEach(p => upd(p.dataset.v)));
  requestAnimationFrame(() => k.classList.add('go'));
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
    show('[data-jam]', () => ts.includes('jam')); show('[data-none]', e => !ts.length && (e.dataset.none === 'box') === box); show('[data-w]', e => (e.dataset.w === '0') === own);
    $('#kb-n').textContent = sys.dataset.n; $('#kb-m').style.visibility = box ? 'hidden' : '';
    const names = $$('[data-d],[data-k]', kb).filter(e => !e.hidden).map(e => e.dataset.n).concat(sys.dataset.n);
    $('#kb-go').href = `${kb.dataset.href}?m=${encodeURIComponent(names.join(', '))}&q=${Math.max(1, Math.floor(+$('#kb-q').value) || 1)}#contacts`;
  };
  // высота карточки постоянная: выбор датчиков не двигает страницу
  const fix = () => { const r = $('.kb-r', kb), sh = $$('[data-k]', kb), h = sh.map(e => e.hidden); r.style.minHeight = ''; if (innerWidth > 900) { sh.forEach(e => { e.hidden = false; }); r.style.minHeight = r.offsetHeight + 'px'; sh.forEach((e, i) => { e.hidden = h[i]; }); kb.style.minHeight = r.style.minHeight; r.style.minHeight = ''; } else kb.style.minHeight = ''; };
  kb.addEventListener('change', upd); $('#kb-q').addEventListener('input', upd); $('#kb-q').addEventListener('change', e => { e.target.value = Math.max(1, Math.floor(+e.target.value) || 1); }); upd(); addEventListener('pageshow', upd); fix(); document.fonts?.ready.then(fix); let kw = innerWidth; addEventListener('resize', () => { if (innerWidth !== kw) { kw = innerWidth; fix(); } });
}
})();

/* ---------- технические блоки: подсветка по кругу и поиск CAN-программы ---------- */
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* сценки по кругу: шаги внутри, затем следующая. При отключённых анимациях виден итог, а переключают кнопками */
  document.querySelectorAll('[data-scn]').forEach(root => {
    const art = [...root.querySelectorAll('.scn-a')], tab = [...root.querySelectorAll('.scn-t .seg button')], btn = root.querySelector('[data-pause]'), ok = +(root.dataset.ok || 0), last = art.map(a => a.querySelectorAll('[data-i]').length - 1);
    let a = 0, k = 0, timer, seen = false, paused = still;
    const show = (i, j) => {
      a = i; k = j;
      art.forEach((x, n) => x.classList.toggle('on', n === a)); tab.forEach((x, n) => x.setAttribute('aria-pressed', n === a));
      art[a].querySelectorAll('[data-i]').forEach(x => { x.classList.toggle('cur', +x.dataset.i === k && !paused); x.classList.toggle('wait', +x.dataset.i > k); });
      art[a].classList.toggle('bad', k < ok);
    };
    const run = () => { clearTimeout(timer); if (seen && !paused && !document.hidden) timer = setTimeout(() => { k < last[a] ? show(a, k + 1) : show((a + 1) % art.length, 0); run(); }, k === last[a] ? 4200 : ok ? 2300 : 900); };
    const label = () => { root.classList.toggle('paused', paused); btn.setAttribute('aria-label', paused ? btn.dataset.r : btn.dataset.p); };
    root.classList.add('scn-on'); btn.hidden = false; label(); show(0, paused ? last[0] : 0);
    btn.addEventListener('click', () => { paused = !paused; label(); if (paused) show(a, last[a]); else show(a, k < last[a] ? k : 0); run(); });
    tab.forEach((x, i) => x.addEventListener('click', () => { show(i, paused ? last[i] : 0); run(); }));
    new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; root.classList.toggle('seen', seen); run(); }, { threshold: .25 }).observe(root);
    document.addEventListener('visibilitychange', run);
  });

  const cf = document.getElementById('can-find'); if (!cf) return;
  const $ = s => cf.querySelector(s), T = JSON.parse(cf.dataset.t), brand = $('#cf-b'), q = $('#cf-s'), list = $('.cf-l'), det = $('.cf-d'), cnt = $('.cf-n'), more = $('[data-more]');
  const RU = T.ru, fold = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[–—]/g, '-');
  const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  let data, hits = [], max = 12, cur = -1, wait, auto = true;   // auto: марку для примера подставил сайт, а не посетитель
  const name = x => `${x[0]} ${x[1]}`.trim();
  const card = i => {
    const x = data[i], fit = T.dev.filter(d => d[2] >= x[6] && (!(x[5] & 4) || d[3]));
    det.innerHTML = `<h3>${esc(name(x))}${x[2] ? ` <small>${esc(x[2])}</small>` : ''}</h3><p class="cf-g"><span>${T.prog}</span><b>${x[3]}</b></p>
<h4>${T.reads} <small>${x[4]}</small></h4>${x[7].length ? `<ul class="cf-p">${x[7].map(j => `<li>${T.p[j]}</li>`).join('')}</ul>` : ''}${x[4] > x[7].length ? `<p class="note">${x[7].length ? T.extra.replace('{0}', x[4] - x[7].length) : T.none}</p>` : ''}
${x[8] ? `<h4>${T.cmd}</h4><ul class="cf-p cmd">${x[8].map(j => `<li>${T.c[j]}</li>`).join('')}</ul>` : ''}
<h4>${T.fit}</h4><p class="tags">${fit.map(d => `<a href="${cf.dataset.root}catalog/${d[0]}/">${d[1]}</a>`).join('')}</p>
${x[5] & 3 ? `<p class="cf-s">${x[5] & 1 && x[5] & 2 ? T.both : x[5] & 1 ? T.schema : T.points}</p>` : ''}
<div class="acts"><a class="btn pri" href="${cf.dataset.root}about/?m=${encodeURIComponent(`DuoTEC CAN: ${name(x)} ${x[2]}, ${T.prog.toLowerCase()} ${x[3]}`)}#contacts">${T.ask}</a><a class="btn" href="${T.url}" target="_blank" rel="noopener">${T.open}</a></div>`;
  };
  const draw = () => {
    list.innerHTML = hits.slice(0, max).map(i => { const x = data[i]; return `<li><button type="button" data-v="${i}" aria-pressed="${i === cur}"><b>${esc(name(x))}</b><span>${esc(x[2])}</span><i>${T.no} ${x[3]}</i></button></li>`; }).join('');
    more.hidden = hits.length <= max;
    cnt.textContent = `${T.found}: ${hits.length}`;
  };
  const find = () => {
    const w = fold(q.value).split(/[\s,]+/).filter(Boolean).map(s => [s, ...Object.keys(RU).filter(r => s.length > 1 && r.startsWith(s)).flatMap(r => RU[r].map(fold))]);
    // сначала слова, которые начинаются с запроса, и только потом совпадения внутри слова
    const by = test => data.map((x, i) => i).filter(i => (!brand.value || data[i][0] === brand.value) && w.every(a => a.some(s => test(data[i].s, s))));
    hits = by((t, s) => (' ' + t).includes(' ' + s)); if (!hits.length) hits = by((t, s) => t.includes(s));
    max = 12; if (!hits.includes(cur)) cur = hits.length ? hits[0] : -1;
    draw();
    if (cur >= 0) card(cur); else det.innerHTML = `<h3>${T.empty}</h3><p>${T.log}</p><div class="acts"><a class="btn pri" href="#log">${T.how}</a></div>`;
  };
  const start = () => { if (data) return; data = window.DTCAN.v; data.forEach(x => { x.s = fold(`${x[0]} ${x[1]} ${x[2]}`); }); brand.value = /^(ru|kk)/.test(document.documentElement.lang) ? 'Kamaz' : 'Scania'; if (q.value) brand.value = ''; find(); };
  const load = () => { if (load.on) return; load.on = 1; const s = document.createElement('script'); s.src = cf.dataset.src; s.onload = start; s.onerror = () => { cnt.innerHTML = `<a href="${T.url}">${T.open}</a>`; }; document.head.append(s); };
  brand.addEventListener('change', () => { auto = false; if (data) { cur = -1; find(); } });
  q.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => { if (!data) return; if (auto && q.value.trim()) { brand.value = ''; auto = false; } cur = -1; find(); }, 120); });
  list.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; cur = +b.dataset.v; list.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x === b)); card(cur); if (innerWidth < 901) det.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); });
  more.addEventListener('click', () => { const from = max; max += 24; draw(); list.querySelectorAll('[data-v]')[from]?.focus(); });
  new IntersectionObserver((e, o) => { if (e.at(-1).isIntersecting) { o.disconnect(); load(); } }, { rootMargin: '600px' }).observe(cf);
})();
