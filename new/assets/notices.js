window.DTNoticeData={"api":"","list":[]};
/* Объявления: полоса над шапкой, блок в каталоге и в кабинете. window.DTNotices
   Скрипт стоит в разметке сразу после места для полосы и рисует её до первого показа страницы, поэтому страница не прыгает.
   Есть сервер (shopApi) или демо: берём GET /notices через DTShop.api, до ответа показываем прошлый ответ из браузера.
   Нет сервера: список из data/notices.json встроен сюда сборкой */
window.DTNotices = (() => {
const DAY = 864e5, TONES = ['promo', 'info', 'warn'];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* время без пояса считаем московским; у «до» без часов берём конец дня */
const time = (s, end) => {
  if (!s) return null; let x = String(s).trim().replace(' ', 'T').replace(/(:\d\d(?:\.\d+)?[+-]\d\d)$/, '$1:00'); const day = /^\d{4}-\d\d-\d\d$/.test(x);
  if (day) x += 'T00:00'; if (!/(Z|[+-]\d\d:?\d\d)$/i.test(x)) x += '+03:00'; const n = Date.parse(x); return n + (day && end ? DAY : 0);
};
// непонятная дата (NaN) не даёт объявлению выйти
const live = (n, now = Date.now()) => { const a = time(n.from), b = time(n.to, true); return n.enabled !== false && !!(n.title || n.text) && (a === null || a <= now) && (b === null || now < b); };
const order = l => [...l].sort((a, b) => (b.sort || 0) - (a.sort || 0) || (time(b.from || b.updated_at) || 0) - (time(a.from || a.updated_at) || 0));
/* https или путь внутри сайта; всё остальное не ссылка */
const url = (u, root = '') => { u = String(u || '').trim(); if (/^https:\/\/[^\s\\]+$/i.test(u)) return u; if (!u || /[\s\\]/.test(u) || /^\/\//.test(u) || /^[a-z][a-z0-9+.-]*:/i.test(u)) return ''; return /^[?#]/.test(u) ? u : (root || './') + u.replace(/^\/+/, ''); };
const X = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
/* разметка одного объявления: её же берут предпросмотр в панели и сборка. o: { root: путь до корня сайта, still: без кнопки закрытия } */
const html = (n, place = n.place, o = {}) => {
  const h = n.link && n.link.label && url(n.link.url, o.root), ext = /^https:/i.test(h || ''), top = place === 'top', tone = TONES.includes(n.tone) ? n.tone : 'info';
  const text = `<p>${n.title ? `<b>${esc(n.title)}</b> ` : ''}${n.text ? `<span>${esc(n.text)}</span>` : ''}${top && h ? ` <a href="${esc(h)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${esc(n.link.label)}</a>` : ''}</p>`;
  const x = n.closable && !o.still ? `<button type="button" class="nt-x" aria-label="Закрыть объявление">${X}</button>` : '';
  return top ? `<section class="nt nt-${tone}" data-nt="${esc(n.id)}" aria-label="Объявление">${text}${x}</section>`
    : `<section class="promo nt-b nt-${tone}" data-nt="${esc(n.id)}" aria-label="Объявление"><div class="wrap">${text}${h ? `<a class="btn sm" href="${esc(h)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${esc(n.link.label)}</a>` : ''}${x}</div></section>`;
};
const pure = { time, live, order, url, html }; if (typeof document === 'undefined') return pure;

const { api, list: own } = window.DTNoticeData, store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const root = () => document.body.dataset.root, demo = !api && document.documentElement.classList.contains('demo'), remote = !!api || demo, NS = demo ? 'dt-demo-' : 'dt-shop-';
// у вошедшего и у гостя объявления разные: чужой запас не показываем. Сам ключ входа не храним, только короткую метку
const who = () => { let t = ''; try { t = localStorage.getItem(NS + 'token') || ''; } catch {} let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };
const saved = () => { const c = store.get(NS + 'notices'); return c && c.who === who() && Date.now() - c.at < 7 * DAY && Array.isArray(c.list) ? c.list : []; };
let all = remote ? saved() : own || [], timer; const VIEWS = NS + 'notices-seen', slots = {}, seen = new Set((() => { try { return JSON.parse(sessionStorage.getItem(VIEWS)) || []; } catch { return []; } })()), key = n => `${n.id}:${n.rev || 0}`;
const closed = () => store.get('dt-notices-closed') || [], fit = place => order(all.filter(n => n.place === place && live(n) && !(n.closable && closed().includes(key(n)))));

const hit = (n, kind) => {
  if (!remote || !n) return; if (kind === 'view') { if (seen.has(key(n))) return; seen.add(key(n)); try { sessionStorage.setItem(VIEWS, JSON.stringify([...seen])); } catch {} }
  const path = `/notices/${encodeURIComponent(n.id)}/hit`;
  // клик уводит со страницы: keepalive даёт запросу дойти
  if (kind === 'click' && api) return void fetch(api.replace(/\/$/, '') + '/api' + path, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }) }).catch(() => {});
  window.DTShop?.api('POST', path, { kind }).catch(() => {});
};
const eye = remote && 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && window.DTShop) { eye.unobserve(e.target); hit(all.find(n => String(n.id) === e.target.dataset.nt), 'view'); } }), { threshold: .5 }) : null;
const draw = (place, el) => {
  const l = fit(place).slice(0, place === 'top' ? 1 : 3), h = l.map(n => html(n, place, { root: root() })).join('');
  if (el.ntHtml === h) return l.length; const was = el.offsetHeight; el.innerHTML = el.ntHtml = h; el.ntList = l;
  // полоса появилась или ушла, когда страницу уже прокрутили: текст под глазами не должен сдвинуться (в Safari нет scroll anchoring)
  if (place === 'top' && scrollY > was && !CSS.supports('overflow-anchor', 'auto')) scrollBy(0, el.offsetHeight - was);
  if (eye && window.DTShop) el.querySelectorAll('[data-nt]').forEach(e => eye.observe(e)); return l.length;
};
// полоса и блоки сами появляются и исчезают в срок, даже если вкладка открыта
const plan = () => { clearTimeout(timer); const now = Date.now(), t = all.flatMap(n => [time(n.from), time(n.to, true)]).filter(x => x > now); if (t.length) timer = setTimeout(show, Math.min(Math.min(...t) - now + 50, DAY)); };
const show = () => { for (const [p, el] of Object.entries(slots)) if (el.isConnected) draw(p, el); plan(); };
const load = async () => {
  if (!remote || !window.DTShop) return; const w = who();
  try { const r = await window.DTShop.api('GET', '/notices'), l = Array.isArray(r) ? r : r.notices; if (!Array.isArray(l) || w !== who()) return; all = l; store.set(NS + 'notices', { who: w, at: Date.now(), list: l }); show(); } catch {}
};
const slot = (place, el) => {
  if (!el) return 0; slots[place] = el;
  if (!el.ntOn) { el.ntOn = true; el.addEventListener('click', e => {
    const b = e.target.closest('[data-nt]'), n = b && el.ntList.find(x => String(x.id) === b.dataset.nt); if (!n) return; if (e.target.closest('a')) return hit(n, 'click'); if (!e.target.closest('.nt-x')) return;
    store.set('dt-notices-closed', [...closed().filter(k => k !== key(n)), key(n)].slice(-50)); el.ntList = el.ntList.filter(x => x !== n); b.remove(); el.ntHtml = null;
    // следующее объявление сразу не подставляем; фокус клавиатуры переходит на то, что стояло за закрытым
    const next = el.querySelector('a,button') || (place === 'top' ? document.querySelector('.top a') : el.parentElement?.closest('main')?.querySelector('a,button')); next?.focus({ preventScroll: true });
  }); }
  const n = draw(place, el); plan(); return n;
};
document.addEventListener('DOMContentLoaded', () => { if (Object.keys(slots).length && remote) { for (const el of Object.values(slots)) el.querySelectorAll('[data-nt]').forEach(e => eye?.observe(e)); load(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) show(); });
return { ...pure, slot, load,
  /* кабинет: рисует объявления места «account» в el и возвращает их число. Зовите после входа, каждый раз, когда раздел открыт */
  account: async el => { slot('account', el); await load(); return el.querySelectorAll('[data-nt]').length; } };
})();
