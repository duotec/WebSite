/* Общее для магазина: связь с сервером, вход, корзина, деньги. window.DTShop */
(() => {
const D = window.DT, ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const q = new URLSearchParams(location.search).get('demo'); if (q !== null) ls.set('dt-demo', q === '0' ? null : '1');
// Демо работает только пока сервер не подключён: данные лежат в этом браузере
const demo = !D.shop.api && ls.get('dt-demo') === '1', on = !!D.shop.api || demo, NS = demo ? 'dt-demo-' : 'dt-shop-';
let demoReady;
const loadDemo = () => demoReady ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = `${document.body.dataset.assets}assets/shop-demo.js?${D.shop.v}`; s.onload = () => ok(window.DTDemo); s.onerror = no; document.head.append(s); });
class ApiError extends Error { constructor(status, d) { super(d.error || 'Не удалось связаться с сервером. Проверьте интернет и повторите.'); this.status = status; this.fields = d.fields || {}; this.need = d.need; this.data = d; } }
const S = window.DTShop = {
  on, demo, ApiError,
  get token() { return ls.get(NS + 'token'); }, set token(v) { ls.set(NS + 'token', v); },
  /* api('POST', '/orders', {...}) -> объект; ошибка: ApiError { status, message, fields, need }. File/Blob уходит как есть. { blob: true } вернёт файл */
  async api(method, path, body, o = {}) {
    const token = S.token; let r;
    if (demo) { const x = await (await loadDemo()).handle(method, path, body, token); if (x.status === 401 && token) S.token = null; if (x.status >= 400) throw new ApiError(x.status, x.data); return x.data; }
    const bin = body instanceof Blob;
    try { r = await fetch(D.shop.api.replace(/\/$/, '') + '/api' + path, { method, signal: AbortSignal.timeout(bin ? 60000 : 20000), headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body && !bin ? { 'Content-Type': 'application/json' } : {}) }, body: body && !bin ? JSON.stringify(body) : body }); } catch { throw new ApiError(0, {}); }
    if (r.status === 401 && token) S.token = null;
    if (!r.ok) throw new ApiError(r.status, await r.json().catch(() => ({})));
    return o.blob ? r.blob() : r.json();
  },
  /* мелочи этого магазина в браузере (черновики, ключ заказа): keep(имя) читает, keep(имя, строка) пишет, keep(имя, null) удаляет */
  keep: (k, v) => v === undefined ? ls.get(NS + k) : ls.set(NS + k, v),
  esc: s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  money: k => (k / 100).toLocaleString('ru-RU', { minimumFractionDigits: k % 100 ? 2 : 0, maximumFractionDigits: 2 }) + '\u00a0₽',
  date: s => new Date(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }),
  STATUS: { new: 'Новый', processing: 'В обработке', invoiced: 'Счёт выставлен', paid: 'Оплачен', assembling: 'В сборке', shipped: 'Отгружен', cancelled: 'Отменён' },
  TIERS: { base: 'Базовый / РРЦ', installer: 'Монтажная организация', integrator: 'Интегратор', dealer: 'Дилер', partner: 'Партнёр / OEM' },
  /* корзина в браузере: { SKU: количество }. Событие document «shop:cart» после каждого изменения, в том числе в другой вкладке */
  cart: {
    all() { try { const o = JSON.parse(ls.get(NS + 'cart')) || {}; return Object.fromEntries(Object.entries(o).filter(([, n]) => Number.isInteger(n) && n > 0)); } catch { return {}; } },
    set(sku, n) { const c = S.cart.all(); n = Math.min(100000, Math.floor(n) || 0); if (n > 0) c[sku] = n; else delete c[sku]; ls.set(NS + 'cart', JSON.stringify(c)); document.dispatchEvent(new Event('shop:cart')); },
    add(sku, n) { S.cart.set(sku, (S.cart.all()[sku] || 0) + n); },
    clear() { ls.set(NS + 'cart', null); document.dispatchEvent(new Event('shop:cart')); },
    get count() { return Object.keys(S.cart.all()).length; },
  },
  /* каталог с моими ценами: { access: 'guest'|'pending'|'approved'|'blocked'|'manager', items: [{sku, slug, kind, name, price?}] }. price null: цену уточняет менеджер */
  catalog(fresh) { if (fresh || !S._cat) S._cat = S.api('GET', '/catalog').catch(e => { S._cat = null; throw e; }); return S._cat; },
};
addEventListener('storage', e => { if (e.key === NS + 'cart') document.dispatchEvent(new Event('shop:cart')); });
})();
