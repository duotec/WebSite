/* Демо магазина: тот же ответ, что у server/app.mjs, но всё хранится в этом браузере. Правила меняются там и здесь вместе, расхождение ловит server/test/demo-parity.test.mjs.
   Не имитируются: письма, Telegram, 1С (/integration/*) и ограничение частоты запросов. Компании, цены и реквизиты выдуманы. window.DTDemo */
(() => {
const V = 1, NS = 'dt-demo-', KEY = NS + 'state', PDF = NS + 'pdf-', HINT = 'Демо: введите любые 6 цифр', MANAGER = 'manager@demo.ru';
const TIERS = { base: 'Базовый (РРЦ)', integrator: 'Интегратор', dealer: 'Дилер', partner: 'Партнёр / Спеццена' };
const STATUS = ['new', 'processing', 'invoiced', 'paid', 'shipped', 'cancelled'];
const REQ = ['kpp', 'ogrn', 'legal_address', 'bank', 'bik', 'account', 'corr_account'];
const DAY = 864e5, EMPTY = 'Заполните это поле', OLD_CODE = 'Код устарел. Запросите новый.';

class Fail extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const fail = (...a) => { throw new Fail(...a); };
const now = () => new Date().toISOString(), later = ms => new Date(Date.now() + ms).toISOString();
const str = (v, max = 200) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const rnd = n => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

/* ---------- проверки, копия server/checks.mjs ---------- */
const digits = (s, n) => typeof s === 'string' && new RegExp(`^\\d{${n}}$`).test(s), sum = (s, w) => w.reduce((a, k, i) => a + k * s[i], 0) % 11 % 10;
const okInn = s => digits(s, 10) ? sum(s, [2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[9] : digits(s, 12) && sum(s, [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[10] && sum(s, [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[11];
const ogrnEnd = s => String(Number(BigInt(s) % (s.length === 12 ? 11n : 13n)) % 10), okOgrn = s => (digits(s, 13) || digits(s, 15)) && ogrnEnd(s.slice(0, -1)) === s.at(-1);
const okAccount = (rs, bik) => digits(rs, 20) && digits(bik, 9) && [...(bik.slice(6) + rs)].reduce((a, c, i) => a + c * [7, 1, 3][i % 3], 0) % 10 === 0;
const okEmail = s => s.length < 200 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/.test(s), okPhone = s => { const n = s.replace(/\D/g, '').length; return n >= 7 && n <= 15; };
const checkReq = (r, inn) => {
  const e = {}, ip = inn.length === 12;
  if (!ip && !digits(r.kpp, 9)) e.kpp = 'КПП: 9 цифр';
  if (!okOgrn(r.ogrn) || r.ogrn.length !== (ip ? 15 : 13)) e.ogrn = ip ? 'Проверьте ОГРНИП: 15 цифр' : 'Проверьте ОГРН: 13 цифр';
  if ((r.legal_address || '').length < 10) e.legal_address = 'Укажите полный юридический адрес';
  if (!r.bank) e.bank = 'Укажите банк';
  if (!digits(r.bik, 9)) e.bik = 'БИК: 9 цифр';
  else if (!okAccount(r.account, r.bik)) e.account = 'Проверьте расчётный счёт: он не подходит к этому БИК';
  if (!digits(r.corr_account, 20)) e.corr_account = 'Корреспондентский счёт: 20 цифр';
  return e;
};

/* ---------- начальные данные ---------- */
// Регионов 00 и записей ОГРН на 99 не бывает: совпасть с настоящей компанией эти номера не могут
const sample = inn => ({ kpp: inn.length === 12 ? '' : '000001001', ogrn: '99' + inn + ogrnEnd('99' + inn), legal_address: '000000, г. Демоград, ул. Примерная, д. 1', bank: 'Демо Банк (выдуманный)', bik: '000000999', account: '40702810000000001008', corr_account: '30101810000000000999' });
// Артикулы как в src/shop.mjs
const SKU = { 'dtm-x-series': 'DTM-X' }, pageProducts = () => [
  ...window.DT.models.map(m => ({ slug: m.id, kind: 'dtm', name: m.n, active: m.st === 'active' ? 1 : 0 })),
  ...window.DT.modules.map(m => ({ slug: m.id, kind: 'dta', name: m.n, active: 1 })),
].map(p => ({ sku: SKU[p.slug] || p.slug.toUpperCase(), ...p, name: p.name.replace(/\u2060/g, '') })).concat({ sku: 'ASN-BG24-M2', slug: 'asn', kind: 'asn', name: 'АСН БГ24-АСН-М2', active: 1 });
// Новые модели с сайта добавляются сами, правки менеджера остаются
const syncProducts = s => { for (const p of pageProducts()) { const x = s.products.find(x => x.sku === p.sku); if (x) { x.slug = p.slug; x.name = p.name; } else s.products.push({ ...p, code_1c: null, price_base: null, price_integrator: null, price_dealer: null }); } return s; };

const addCompany = (s, u, c) => {
  const id = ++s.seq.company, at = now();
  s.companies.push({ id, status: 'unverified', tier: 'base', discount: 0, webconf_id: null, webconf_state: 'pending', note: '', prices: {}, created_at: at, ...Object.fromEntries(REQ.map(k => [k, null])), ...c });
  s.users.push({ id: ++s.seq.user, company_id: id, ...u });
  return s.companies.at(-1);
};
const addOrder = (s, c, u, o, at = now()) => {
  const id = ++s.seq.order;
  s.orders.push({ id, number: `DT-${String(id).padStart(5, '0')}`, company_id: c.id, user_id: u.id, status: 'new', external_id: null, invoice_file: null, invoice_number: null, invoice_at: null, created_at: at, updated_at: at, events: [{ status: 'new', actor: 'Клиент', at }],
    buyer: { inn: c.inn, name: c.name, city: c.city, ...Object.fromEntries(REQ.map(k => [k, c[k]])), webconf_id: c.webconf_id, contact: { name: u.name, phone: u.phone, email: u.email } }, ...o });
  return s.orders.at(-1);
};
const setStatus = (o, status, at = now()) => {
  if (!STATUS.includes(status)) fail(422, 'Неизвестный статус');
  if (o.status === status) return;
  o.status = status; o.updated_at = at; o.events.push({ status, actor: 'Менеджер', at });
};
const webconf = c => { c.webconf_id = `DEMO-${1020 + c.id}`; c.webconf_state = 'created'; };

const seed = () => {
  const s = syncProducts({ v: V, seq: { company: 0, user: 0, order: 0 }, products: [], companies: [], users: [], orders: [], codes: {}, sessions: [] });
  // Цену АСН оставляем пустой: видно, как работает «Цену уточнит менеджер»
  s.products.filter(p => p.active && p.kind !== 'asn').forEach((p, i) => { p.price_base = 500000 + i * 50000; p.price_integrator = p.price_base * .9; p.price_dealer = p.price_base * .8; });
  const phone = '+7 000 000-00-00', dtm = s.products.filter(p => p.active && p.kind === 'dtm'), dta = s.products.filter(p => p.active && p.kind === 'dta'), asn = s.products.filter(p => p.kind === 'asn');
  const a = addCompany(s, { email: 'client@demo.ru', name: 'Иван Примеров', phone }, { inn: '0000001011', name: 'ООО «Демо Интегратор»', city: 'Демоград', status: 'approved', tier: 'integrator', ...sample('0000001011'), created_at: later(-60 * DAY) });
  const b = addCompany(s, { email: 'partner@demo.ru', name: 'Анна Образцова', phone }, { inn: '0000002022', name: 'ООО «Демо Партнёр»', city: 'Демоград', status: 'approved', tier: 'partner', discount: 25, created_at: later(-30 * DAY) });
  const c = addCompany(s, { email: 'new@demo.ru', name: 'Пётр Новиков', phone }, { inn: '0000003033', name: 'ООО «Демо Новичок»', city: 'Демоград', status: 'pending', created_at: later(-DAY) });
  [a, b, c].forEach(webconf);
  if (dtm[0]) b.prices[dtm[0].sku] = 350000;
  s.users.push({ id: ++s.seq.user, company_id: null, email: MANAGER, name: 'Менеджер', phone: '' });
  const order = (days, list, statuses, comment = '') => {
    const t = i => later(-days * DAY + i * DAY / 3), items = list.filter(([p]) => p).map(([p, qty]) => ({ sku: p.sku, name: p.name, qty, price: priceFor(a, p) })), o = addOrder(s, a, s.users[0], { request_key: rnd(16), comment, items }, t(0));
    statuses.forEach((x, i) => { setStatus(o, x, t(i + 1)); if (x === 'invoiced') Object.assign(o, { invoice_file: 'demo', invoice_number: `ДЕМО-${o.id}`, invoice_at: t(i + 1) }); });
  };
  order(40, [[dtm[0], 20], [dta[0], 5]], ['processing', 'invoiced', 'paid', 'shipped']);
  order(9, [[dtm[3], 10], [dta[3], 10]], ['processing', 'invoiced'], 'Нужна доставка до склада');
  order(1, [[dtm[1], 3], [asn[0], 2]], []);
  return s;
};

/* ---------- хранение ---------- */
// Если место в браузере кончилось, данные живут в памяти до перезагрузки страницы
let mem = null; const files = new Map();
const put = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const drop = prefix => { try { Object.keys(localStorage).filter(k => k.startsWith(prefix)).forEach(k => localStorage.removeItem(k)); } catch {} };
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x), rows = (a, ok) => Array.isArray(a) && a.every(x => isObj(x) && ok(x));
const valid = s => isObj(s) && s.v === V && isObj(s.codes) && isObj(s.seq) && ['company', 'user', 'order'].every(k => Number.isInteger(s.seq[k])) && rows(s.products, p => typeof p.sku === 'string') && rows(s.companies, c => c.id && typeof c.inn === 'string' && isObj(c.prices)) && rows(s.users, u => u.id && typeof u.email === 'string') && rows(s.sessions, x => x.token) && rows(s.orders, o => o.id && rows(o.items, i => i.sku) && rows(o.events, e => e.status) && isObj(o.buyer));
const save = s => {
  const t = JSON.stringify(s); mem = null;
  if (put(KEY, t)) return;
  drop(PDF); if (!put(KEY, t)) mem = t;   // счета уступают место данным
};
const load = () => {
  let s = null; try { s = JSON.parse(mem || read(KEY)); } catch {}
  if (valid(s)) return syncProducts(s);
  drop(PDF); files.clear(); s = seed(); save(s); return s;
};
const keepFile = bytes => {
  const id = rnd(9); files.set(id, bytes);
  if (bytes.length <= 1 << 20) { let b = ''; for (let i = 0; i < bytes.length; i += 8192) b += String.fromCharCode(...bytes.subarray(i, i + 8192)); put(PDF + id, btoa(b)); }
  return id;
};
const dropFile = id => { files.delete(id); try { localStorage.removeItem(PDF + id); } catch {} };
const readFile = id => { if (files.has(id)) return files.get(id); try { const t = read(PDF + id); return t && Uint8Array.from(atob(t), c => c.charCodeAt(0)); } catch { return null; } };

/* ---------- демо-счёт: лист рисуется на canvas (так в PDF без встроенных шрифтов есть кириллица) ---------- */
const demoPdf = o => {
  const W = 1000, H = 1414, cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = W; cv.height = H;
  const line = (t, x, y, size = 24, w = 400, color = '#111', align = 'left') => { g.font = `${w} ${size}px "Golos Text", Arial, sans-serif`; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y, W - 140); }, money = k => k === null ? 'уточняется' : (k / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2 }) + ' ₽';
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.save(); g.translate(W / 2, H * .62); g.rotate(-.6); line('ДЕМО', 0, 0, 260, 700, '#f0f0f0', 'center'); g.restore();
  g.fillStyle = '#b42318'; g.fillRect(70, 70, W - 140, 100); line('Демо. Это не платёжный документ', W / 2, 132, 36, 700, '#fff', 'center');
  line(o.invoice_file === 'demo' ? `Образец счёта ${o.invoice_number}` : `Счёт ${o.invoice_number || ''}`.trim(), 70, 250, 40, 700); line(`Заказ ${o.number} от ${new Date(o.created_at).toLocaleDateString('ru-RU')}`, 70, 295);
  line(`Покупатель: ${o.buyer.name}, ИНН ${o.buyer.inn}`, 70, 345);
  if (o.invoice_file !== 'demo') line('Загруженный файл не поместился в память браузера, вместо него этот лист.', 70, 390, 22);
  let y = 450; o.items.slice(0, 20).forEach(i => { line(`${i.name}, ${i.qty} шт.`, 70, y); line(money(i.price), W - 70, y, 24, 400, '#111', 'right'); y += 40; });
  if (o.items.length > 20) { line(`и ещё ${o.items.length - 20}`, 70, y); y += 40; }
  const total = totalOf(o); line('Итого', 70, y + 20, 28, 700); line(money(total), W - 70, y + 20, 28, 700, '#111', 'right');
  line('Компания и цены выдуманы. Оплатить по этому листу ничего нельзя.', 70, H - 80, 22, 400, '#555');
  const jpg = Uint8Array.from(atob(cv.toDataURL('image/jpeg', .85).split(',')[1]), c => c.charCodeAt(0)), draw = 'q 595 0 0 842 0 0 cm /I Do Q', parts = [], at = []; let n = 0;
  const add = x => { const b = typeof x === 'string' ? new TextEncoder().encode(x) : x; parts.push(b); n += b.length; }, obj = (...x) => { at.push(n); add(`${at.length} 0 obj\n`); x.forEach(add); add('\nendobj\n'); };
  add('%PDF-1.4\n');
  obj('<</Type/Catalog/Pages 2 0 R>>'); obj('<</Type/Pages/Kids[3 0 R]/Count 1>>'); obj('<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>');
  obj(`<</Length ${draw.length}>>stream\n${draw}\nendstream`); obj(`<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`, jpg, '\nendstream');
  const x = n; add(`xref\n0 6\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
};

/* ---------- правила и вид данных ---------- */
const priceFor = (c, p) => c.tier !== 'partner' ? p[`price_${c.tier}`] : c.prices[p.sku] ?? (p.price_base && Math.max(1, Math.round(p.price_base * (100 - c.discount) / 100)));
const totalOf = o => o.items.some(i => i.price === null) ? null : o.items.reduce((s, i) => s + i.price * i.qty, 0);
const companyView = c => ({ id: c.id, inn: c.inn, name: c.name, city: c.city, status: c.status, webconf_id: c.webconf_id, webconf_state: c.webconf_state, ...(c.status === 'approved' ? { tier: c.tier, tier_name: TIERS[c.tier] } : {}), requisites: Object.fromEntries(REQ.map(k => [k, c[k] || ''])), requisites_ok: !Object.keys(checkReq(c, c.inn)).length });
const orderView = (o, admin) => ({ id: o.id, number: o.number, status: o.status, comment: o.comment, created_at: o.created_at, items: o.items, total: totalOf(o), invoice: o.invoice_file ? { number: o.invoice_number, at: o.invoice_at } : null, events: o.events.map(e => admin ? e : { status: e.status, at: e.at }), ...(admin ? { company_id: o.company_id, buyer: o.buyer, external_id: o.external_id } : {}) });
const kop = v => { if (v === null || v === '') return null; if (!Number.isSafeInteger(v) || v <= 0 || v > 1e11) fail(422, 'Цена должна быть больше нуля'); return v; };
const updateProduct = (s, p, b) => {
  for (const k of ['price_base', 'price_integrator', 'price_dealer']) if (k in b) p[k] = kop(b[k]);
  if ('code_1c' in b) { p.code_1c = str(b.code_1c, 60) || null; if (p.code_1c && s.products.some(x => x !== p && x.code_1c === p.code_1c)) fail(409, `Код 1С ${p.code_1c} уже есть у другого товара`); }
  if ('active' in b) p.active = b.active ? 1 : 0;
};
const byId = (list, id) => list.find(x => x.id === Number(id));
const bySku = (s, sku) => s.products.find(p => p.sku === sku);

/* ---------- маршруты. Изменения записываются, только если обработчик не вернул ошибку ---------- */
const R = [], on = (role, method, path, fn) => R.push({ role, method, re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });
on('any', 'GET', '/health', () => ({ ok: true }));
on('any', 'GET', '/inn/:inn', ({ s, p: { inn } }) => {
  if (!okInn(inn)) fail(422, 'Проверьте ИНН: контрольные цифры не сходятся');
  const c = s.companies.find(c => c.inn === inn && c.status !== 'unverified'), { kpp, ogrn, legal_address } = sample(inn);
  return { found: true, name: c?.name || (inn.length === 12 ? 'ИП Примеров Демо Демович' : `ООО «Демо Компания ${inn.slice(-4)}»`), city: c?.city || 'Демоград', closed: false, kpp, ogrn, legal_address };
});

on('any', 'POST', '/register', ({ s, b }) => {
  const email = str(b.email).toLowerCase(), v = { inn: str(b.inn).replace(/\s/g, ''), name: str(b.company), city: str(b.city, 100), person: str(b.name, 120), phone: str(b.phone, 40), wc: str(b.webconf_id, 60) }, e = {};
  if (!okInn(v.inn)) e.inn = 'Проверьте ИНН: контрольные цифры не сходятся';
  if (!v.name) e.company = EMPTY; if (!v.city) e.city = EMPTY; if (!v.person) e.name = EMPTY;
  if (!okPhone(v.phone)) e.phone = 'Укажите телефон с кодом, 7–15 цифр'; if (!okEmail(email)) e.email = 'Проверьте адрес, например name@company.ru';
  if (b.consent !== true) e.consent = 'Нужно согласие на обработку данных';
  if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
  s.codes[email] = { tries: 0, expires_at: later(6e5) };
  const u = s.users.find(u => u.email === email), old = u && byId(s.companies, u.company_id);
  if (email === MANAGER || u && old?.status !== 'unverified') return { ok: true };   // почта уже подтверждена: это просто вход
  if (u) { s.companies = s.companies.filter(c => c !== old); s.users = s.users.filter(x => x !== u); }
  addCompany(s, { email, name: v.person, phone: v.phone }, { inn: v.inn, name: v.name, city: v.city, webconf_id: v.wc || null, webconf_state: v.wc ? 'claimed' : 'pending' });
  return { ok: true };
});
on('any', 'POST', '/login', ({ s, b }) => {
  const email = str(b.email).toLowerCase(), m = 'Проверьте адрес, например name@company.ru';
  if (!okEmail(email)) fail(422, m, { fields: { email: m } });
  if (s.users.some(u => u.email === email)) s.codes[email] = { tries: 0, expires_at: later(6e5) };
  return { ok: true };
});
on('any', 'POST', '/code', ({ s, b }) => {
  const email = str(b.email).toLowerCase(), u = s.users.find(u => u.email === email), c = Object.hasOwn(s.codes, email) && s.codes[email];
  if (!u) fail(401, `${OLD_CODE} Демо: такой почты здесь нет. Зарегистрируйтесь или войдите как client@demo.ru`);
  if (!c || c.expires_at <= now() || c.tries >= 5) fail(401, OLD_CODE);
  if (!/^\d{6}$/.test(str(b.code))) { c.tries++; save(s); fail(401, `Неверный код. ${HINT}`); }
  delete s.codes[email];
  const token = rnd(32); s.sessions = s.sessions.filter(x => x.expires_at > now()); s.sessions.push({ token, user_id: u.id, expires_at: later((email === MANAGER ? 7 : 30) * DAY) });
  const x = byId(s.companies, u.company_id);
  if (x?.status === 'unverified') {
    const dup = s.companies.some(y => y !== x && y.inn === x.inn && y.status !== 'unverified');
    x.status = 'pending'; if (!x.webconf_id) dup ? x.webconf_state = 'duplicate' : webconf(x);
  }
  return { token };
});
on('user', 'POST', '/logout', ({ s, token }) => { s.sessions = s.sessions.filter(x => x.token !== token); return { ok: true }; });

on('any', 'GET', '/catalog', ({ s, user, company }) => ({ access: user?.email === MANAGER ? 'manager' : !company ? 'guest' : company.status, items: s.products.filter(p => p.active).map(p => ({ sku: p.sku, slug: p.slug, kind: p.kind, name: p.name, ...(company?.status === 'approved' ? { price: priceFor(company, p) } : {}) })) }));

on('client', 'GET', '/me', ({ user, company }) => ({ user: { name: user.name, phone: user.phone, email: user.email }, company: companyView(company) }));
on('client', 'PATCH', '/me', ({ user, company, b }) => {
  const name = str(b.name, 120), phone = str(b.phone, 40), wc = str(b.webconf_id, 60), e = {};
  if (!name) e.name = EMPTY; if (!okPhone(phone)) e.phone = 'Укажите телефон с кодом, 7–15 цифр';
  if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
  Object.assign(user, { name, phone }); if (wc && !company.webconf_id) Object.assign(company, { webconf_id: wc, webconf_state: 'claimed' });
  return { ok: true };
});
on('client', 'PUT', '/me/requisites', ({ company, b }) => {
  const r = Object.fromEntries(REQ.map(k => [k, str(b[k], 300)])); if (company.inn.length === 12) r.kpp = '';
  const e = checkReq(r, company.inn); if (Object.keys(e).length) fail(422, 'Проверьте реквизиты', { fields: e });
  Object.assign(company, r); return { ok: true };
});

on('client', 'GET', '/orders', ({ s, company }) => ({ orders: s.orders.filter(o => o.company_id === company.id).reverse().map(o => orderView(o)) }));
on('client', 'POST', '/orders', ({ s, user, company, b }) => {
  const key = str(b.key, 60); if (key.length < 16) fail(422, 'Нет ключа запроса');
  const old = s.orders.find(o => o.company_id === company.id && o.request_key === key); if (old) return { order: orderView(old) };
  if (company.status !== 'approved') fail(403, 'Заказ можно оформить после проверки компании менеджером');
  if (!companyView(company).requisites_ok) fail(409, 'Заполните реквизиты компании', { need: 'requisites' });
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 200) fail(422, 'Корзина пуста');
  const seen = new Set(), items = b.items.map(i => {
    const p = bySku(s, str(i?.sku)); if (!p?.active) fail(409, `Товар ${str(i?.sku, 60)} больше не продаётся, уберите его из корзины`, { need: 'cart' });
    if (!Number.isInteger(i.qty) || i.qty < 1 || i.qty > 100000 || seen.has(p.sku)) fail(422, `Проверьте количество: ${p.name}`); seen.add(p.sku);
    const price = priceFor(company, p); if ((i.price ?? null) !== price) fail(409, 'Цены изменились. Проверьте корзину и отправьте заказ ещё раз.', { need: 'prices' });
    return { sku: p.sku, name: p.name, qty: i.qty, price };
  });
  return { order: orderView(addOrder(s, company, user, { request_key: key, comment: str(b.comment, 2000), items })) };
});
const invoice = o => { if (!o?.invoice_file) fail(404, 'Счёта пока нет'); const f = readFile(o.invoice_file); return f ? new Blob([f], { type: 'application/pdf' }) : demoPdf(o); };
on('client', 'GET', '/orders/:id/invoice', ({ s, company, p }) => { const o = byId(s.orders, p.id); return invoice(o?.company_id === company.id ? o : null); });

const companyOf = (s, id) => s.companies.find(c => c.id === Number(id) && c.status !== 'unverified') || fail(404, 'Компания не найдена');
const orderOf = (s, id) => byId(s.orders, id) || fail(404, 'Заказ не найден');
on('manager', 'GET', '/admin/state', ({ s }) => {
  const cs = s.companies.filter(c => c.status !== 'unverified');
  return {
    companies: cs.sort((a, b) => (b.status === 'pending') - (a.status === 'pending') || b.id - a.id).map(c => ({ ...companyView(c), tier: c.tier, discount: c.discount, note: c.note, created_at: c.created_at, users: s.users.filter(u => u.company_id === c.id).map(({ name, phone, email }) => ({ name, phone, email })), prices: c.prices, same_inn: cs.filter(x => x !== c && x.inn === c.inn).map(x => x.id).sort((a, b) => a - b), orders: s.orders.filter(o => o.company_id === c.id).length })),
    orders: s.orders.slice(-1000).reverse().map(o => orderView(o, true)),
    products: [...s.products].sort((a, b) => b.active - a.active),
    problems: [],
    services: { dadata: true, webconf: true, telegram: true, mail: true, onec: false },
  };
});
on('manager', 'PATCH', '/admin/companies/:id', ({ s, p, b }) => {
  const c = companyOf(s, p.id), n = { status: b.status ?? c.status, tier: b.tier ?? c.tier, discount: b.discount ?? c.discount, note: 'note' in b ? str(b.note, 2000) : c.note, webconf_id: 'webconf_id' in b ? str(b.webconf_id, 60) || null : c.webconf_id };
  if (!['pending', 'approved', 'blocked'].includes(n.status) || !Object.hasOwn(TIERS, n.tier)) fail(422, 'Неизвестный статус или уровень');
  if (typeof n.discount !== 'number' || !(n.discount >= 0 && n.discount < 100)) fail(422, 'Скидка от 0 до 99,9 %');
  if (n.webconf_id !== c.webconf_id) n.webconf_state = n.webconf_id ? 'linked' : 'failed'; else if (c.webconf_state === 'claimed' && n.status === 'approved') n.webconf_state = 'linked';
  Object.assign(c, n); return { ok: true };
});
on('manager', 'PUT', '/admin/companies/:id/prices/:sku', ({ s, p, b }) => {
  const c = companyOf(s, p.id), v = kop(b.price ?? null); if (!bySku(s, p.sku)) fail(404, 'Товар не найден');
  if (v === null) delete c.prices[p.sku]; else c.prices[p.sku] = v;
  return { ok: true };
});
on('manager', 'POST', '/admin/companies/:id/webconf', ({ s, p }) => { const c = companyOf(s, p.id); if (c.webconf_id) fail(409, 'ID уже привязан'); webconf(c); return { ok: true }; });
on('manager', 'POST', '/admin/companies/:id/merge', ({ s, p, b }) => {
  const c = companyOf(s, p.id), to = companyOf(s, b.into); if (c === to || c.inn !== to.inn) fail(422, 'Объединить можно только компании с одним ИНН');
  for (const u of s.users) if (u.company_id === c.id) u.company_id = to.id;
  for (const o of s.orders) if (o.company_id === c.id) { o.company_id = to.id; o.request_key = `${o.id}-${o.request_key}`; }
  s.companies = s.companies.filter(x => x !== c); return { ok: true };
});
on('manager', 'PATCH', '/admin/orders/:id', ({ s, p, b }) => {
  const o = orderOf(s, p.id);
  if (b.prices) {
    if (!['new', 'processing'].includes(o.status)) fail(409, 'Цены можно менять до выставления счёта');
    for (const [sku, v] of Object.entries(b.prices)) { const k = kop(v), i = o.items.find(i => i.sku === sku); if (i) i.price = k; }
    o.updated_at = now();
  }
  if (b.status) { if (b.status === 'invoiced' && !o.invoice_file) fail(409, 'Сначала прикрепите PDF счёта'); setStatus(o, b.status); }
  return { ok: true };
});
on('manager', 'PUT', '/admin/orders/:id/invoice', ({ s, p, raw, q }) => {
  const o = orderOf(s, p.id);
  if (String.fromCharCode(...raw.subarray(0, 5)) !== '%PDF-') fail(422, 'Нужен файл счёта в формате PDF');
  if (o.status === 'cancelled') fail(409, 'Заказ отменён');
  if (o.invoice_file) dropFile(o.invoice_file);
  o.invoice_file = keepFile(raw); o.invoice_number = str(q.get('number') || '', 60) || null; o.invoice_at = o.updated_at = now();
  if (['new', 'processing'].includes(o.status)) setStatus(o, 'invoiced');
  return { ok: true };
});
on('manager', 'GET', '/admin/orders/:id/invoice', ({ s, p }) => invoice(orderOf(s, p.id)));
on('manager', 'PATCH', '/admin/products/:sku', ({ s, p, b }) => { updateProduct(s, bySku(s, p.sku) || fail(404, 'Товар не найден'), b); return { ok: true }; });
on('manager', 'POST', '/admin/prices', ({ s, b }) => {
  if (!Array.isArray(b.rows) || b.rows.length > 5000) fail(422, 'Нет строк');
  const unknown = []; let updated = 0;
  for (const r of b.rows) { const p = bySku(s, str(r.sku)); if (p) { updateProduct(s, p, r); updated++; } else unknown.push(str(r.sku, 60)); }
  return { updated, unknown };
});

const handle = async (method, path, body, token) => {
  try {
    const url = new URL(path, 'http://x'), bin = typeof body?.arrayBuffer === 'function', raw = bin && body.size <= 10 << 20 ? new Uint8Array(await body.arrayBuffer()) : new Uint8Array();
    let r, m; for (const x of R) if (x.method === method && (m = x.re.exec(url.pathname))) { r = x; break; }
    if (!r) fail(404, 'Нет такого адреса');
    const s = load(), ses = token && s.sessions.find(x => x.token === token && x.expires_at > now()), user = ses ? byId(s.users, ses.user_id) : null, company = user?.company_id ? byId(s.companies, user.company_id) : null;
    if (r.role !== 'any' && !user) fail(401, 'Войдите в кабинет');
    if (r.role === 'client' && !company) fail(403, 'Это раздел клиента');
    if (r.role === 'manager' && user.email !== MANAGER) fail(403, 'Раздел доступен менеджерам');
    if (bin && body.size > 10 << 20) fail(413, 'Файл или запрос слишком большой');
    // Как по сети: undefined исчезает, объекты копируются
    const b = body && !bin ? JSON.parse(JSON.stringify(body)) : {}; if (!isObj(b)) fail(400, 'Неверный JSON');
    let p; try { p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])); } catch { fail(400, 'Неверный адрес'); }
    const data = r.fn({ s, p, b, raw, q: url.searchParams, user, company, token });
    if (method !== 'GET') save(s);
    return { status: 200, data };
  } catch (e) {
    if (e instanceof Fail) return { status: e.status, data: { error: e.message, ...e.extra } };
    console.error(e); return { status: 500, data: { error: 'Ошибка сервера. Попробуйте ещё раз.' } };
  }
};

window.DTDemo = {
  handle, hint: HINT,
  accounts: [['client@demo.ru', 'Интегратор: свои цены, заказы и счёт'], ['partner@demo.ru', 'Партнёр: скидка 25 % и спеццена, реквизиты не заполнены'], ['new@demo.ru', 'Новая компания: на проверке, цены скрыты'], [MANAGER, 'Менеджер: компании, заказы, цены']],
  requisites: sample,   // requisites(инн): выдуманные реквизиты, которые проходят проверку
  // Начальное состояние: вместе с заказами уходят вход и корзина, после вызова страницу нужно перезагрузить
  reset() { mem = null; files.clear(); drop(NS); save(seed()); },
};
})();
