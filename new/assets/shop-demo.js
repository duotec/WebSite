/* Демо магазина: тот же ответ, что у server/app.mjs и server/cards.mjs, но всё хранится в этом браузере. Правила меняются там и здесь вместе, расхождение ловит server/test/demo-parity.test.mjs.
   Письма, Telegram, 1С и WebConfigurator никуда не уходят: их точные тексты копятся в журнале s.log, его показывает src/manager-demo.js.
   Не имитируются: ответы 1С (/integration/*), публикация сайта и ограничение частоты запросов. Компании, цены и реквизиты выдуманы, карточки товаров настоящие, из data/*.json. window.DTDemo */
(() => {
const V = 4, NS = 'dt-demo-', KEY = NS + 'state', PDF = NS + 'pdf-', HINT = 'Демо: введите любые 6 цифр', MANAGER = 'manager@demo.ru';
const TIERS = { base: 'Базовый / РРЦ', installer: 'Монтажная организация', integrator: 'Интегратор', dealer: 'Дилер', partner: 'Партнёр / OEM' };
const TIER = Object.keys(TIERS), ROUND = [100, 1000, 5000, 10000], STATUS = ['new', 'processing', 'invoiced', 'paid', 'assembling', 'shipped', 'cancelled'];
const REQ = ['kpp', 'ogrn', 'legal_address', 'bank', 'bik', 'account', 'corr_account'];
const DAY = 864e5, EMPTY = 'Заполните это поле', BAD_CODE = 'Код неверный или устарел. Проверьте его или запросите новый.';

class Fail extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const fail = (...a) => { throw new Fail(...a); };
const now = () => new Date().toISOString(), later = ms => new Date(Date.now() + ms).toISOString();
const text = (v, max) => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const str = (v, max = 200) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const rnd = n => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

/* ---------- проверки, копия server/checks.mjs ---------- */
const digits = (s, n) => typeof s === 'string' && new RegExp(`^\\d{${n}}$`).test(s), sum = (s, w) => w.reduce((a, k, i) => a + k * s[i], 0) % 11 % 10;
const okInn = s => typeof s === 'string' && !s.startsWith('00') && (digits(s, 10) ? sum(s, [2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[9] : digits(s, 12) && sum(s, [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[10] && sum(s, [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[11]);
const ogrnEnd = s => String(Number(BigInt(s) % (s.length === 12 ? 11n : 13n)) % 10), okOgrn = s => (digits(s, 13) && /^[15]/.test(s) || digits(s, 15) && s[0] === '3') && ogrnEnd(s.slice(0, -1)) === s.at(-1);
const keyed = (acc, prefix) => [...(prefix + acc)].reduce((a, c, i) => a + c * [7, 1, 3][i % 3], 0) % 10 === 0, rkc = b => '0' + b.slice(4, 6), okBik = s => digits(s, 9) && s[0] === '0';
const okAccount = (a, b) => +a > 0 && (b.startsWith('01') || keyed(a, /00[0-2]$/.test(b) ? rkc(b) : b.slice(6))), okCorr = (a, b) => +a > 0 && (b.startsWith('01') || keyed(a, rkc(b)));
const okEmail = s => s.length < 200 && /^[^\s@,;:<>()[\]\\"]+@[^\s@,;:<>()[\]\\"]+\.[^\s@.,;:<>()[\]\\"]{2,}$/.test(s), okPhone = s => { const n = s.replace(/\D/g, '').length; return n >= 7 && n <= 15; }, phoneKey = s => s.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7');
const checkReq = (r, inn) => {
  const e = {}, ip = inn.length === 12;
  if (!ip && !/^\d{4}[\dA-Z]{2}\d{3}$/.test(r.kpp || '')) e.kpp = 'КПП: 9 цифр';
  if (!okOgrn(r.ogrn) || r.ogrn.length !== (ip ? 15 : 13)) e.ogrn = ip ? 'Проверьте ОГРНИП: 15 цифр' : 'Проверьте ОГРН: 13 цифр';
  if ((r.legal_address || '').length < 10) e.legal_address = 'Укажите полный юридический адрес';
  if (!r.bank) e.bank = 'Укажите банк';
  if (!okBik(r.bik)) e.bik = 'БИК: 9 цифр, первая 0';
  if (!digits(r.account, 20)) e.account = 'Расчётный счёт: 20 цифр';
  else if (!e.bik && !okAccount(r.account, r.bik)) e.account = 'Проверьте расчётный счёт: он не подходит к этому БИК';
  if (!digits(r.corr_account, 20)) e.corr_account = 'Корреспондентский счёт: 20 цифр';
  else if (!e.bik && !okCorr(r.corr_account, r.bik)) e.corr_account = 'Проверьте корреспондентский счёт: он не подходит к этому БИК';
  return e;
};

/* ---------- журнал отправок: тексты те же, что в server/app.mjs ---------- */
// cur: состояние, с которым работает текущий запрос. Запросы выполняются без ожиданий, поэтому не смешиваются
let cur = null;
const STATUS_RU = { new: 'Новый', processing: 'В обработке', invoiced: 'Счёт выставлен', paid: 'Оплачен', assembling: 'В сборке', shipped: 'Отгружен', cancelled: 'Отменён' };
const siteUrl = () => new URL(document.body.dataset.assets, location.href).href.replace(/[^/]*$/, ''), adminUrl = () => siteUrl() + 'manager/', accountUrl = () => siteUrl() + 'account/';
const send = (kind, x, at = now()) => { cur.log.push({ id: ++cur.seq.log, kind, at, ...x }); if (cur.log.length > 60) cur.log.splice(0, cur.log.length - 60); };
const mail = (to, subject, body, at) => send('mail', { to, subject: `DuoTEC: ${subject}`, text: `${body}\n\nDuoTEC\n${siteUrl()}` }, at);
const tgName = c => c.inn.length === 12 ? `ИП, компания № ${c.id}` : c.name;
const toManager = (subject, body, tg, at) => { mail('sales@duotec.ru', subject, body, at); send('telegram', { text: tg }, at); };
const rubles = k => k === null ? 'цена уточняется' : new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2 }).format(k / 100).replace(/[\u00a0\u202f]/g, ' ') + ' ₽';
const mailBuyer = (o, subject, body, at) => { const u = byId(cur.users, o.user_id); if (u) mail(u.email, `заказ ${o.number}: ${subject}`, body, at); };
const trackText = t => `Доставка: ${t.carrier}, номер отправления ${t.number}.${t.url ? `\nОтследить: ${t.url}` : ''}`;
const toOnec = (event, o, at) => send('onec', { event, order: o.id }, at);
// Как orderExport в server/orders.mjs: рубли, SKU и ID номенклатуры
const orderExport = o => { const v = orderView(o, { admin: true }), rub = k => k === null ? null : k / 100; return { number: v.number, status: v.status, payment_status: v.payment_status, created_at: v.created_at, updated_at: o.updated_at || v.created_at, external_id: v.external_id, comment: v.comment, buyer: v.buyer, total: rub(v.total), invoice: v.invoice && { ...v.invoice, pdf_url: `https://адрес-сервера/api/integration/orders/${v.number}/invoice` }, tracking: v.tracking, items: v.items.map(i => ({ sku: i.sku, external_1c_id: bySku(cur, i.sku)?.external_1c_id ?? null, name: i.name, qty: i.qty, price: rub(i.price) })) }; };
// Тело для 1С собираем в конце запроса: сервер тоже берёт заказ из базы в момент отправки
const fillOnec = () => cur.log.forEach(x => { if (!x.order) return; const { event, order, ...r } = x; Object.keys(x).forEach(k => delete x[k]); Object.assign(x, r, { subject: event, text: JSON.stringify({ event, event_id: r.id, sent_at: r.at, order: orderExport(byId(cur.orders, order)) }, null, 2) }); });
const orderSent = (o, c, u, at) => {
  const v = orderView(o), lines = v.items.map(i => `${i.sku}  ${i.name}  × ${i.qty}  ${rubles(i.price)}`).join('\n'), sum = v.total === null ? 'сумму уточнит менеджер' : rubles(v.total);
  toManager(`новый заказ ${o.number}, ${c.name}`, `Заказ ${o.number}\nКомпания: ${c.name}, ИНН ${c.inn}\nУровень цен: ${TIERS[c.tier]}\nКонтакт: ${u.name}, ${u.phone}, ${u.email}\n\n${lines}\n\nИтого: ${sum}${o.comment ? `\nКомментарий: ${o.comment}` : ''}\n\n${adminUrl()}#orders`, `Новый заказ ${o.number}: ${tgName(c)}, ${sum}\n${adminUrl()}#orders`, at);
  mail(u.email, `заказ ${o.number} принят`, `Мы получили заказ ${o.number}.\n\n${lines}\n\nИтого: ${sum}\n\nМенеджер проверит его и выставит счёт. Следить за заказом: ${accountUrl()}`, at);
  toOnec('order.created', o, at); return o;
};
const regSent = (c, u, dup, at) => toManager(`новая регистрация, ${c.name}`, `Компания: ${c.name}\nИНН: ${c.inn}${dup ? ` (уже есть у компании № ${dup.id})` : ''}\nГород: ${c.city}\nКонтакт: ${u.name}, ${u.phone}, ${u.email}\nID WebConfigurator: ${c.webconf_state === 'claimed' ? c.webconf_id : dup ? 'не создан, ИНН повторяется' : 'создаётся автоматически'}\n\nПроверить и назначить уровень цен: ${adminUrl()}#companies`, `Новая регистрация: ${tgName(c)}, ${c.city}${dup ? '. ИНН уже есть в базе' : ''}\n${adminUrl()}#companies`, at);
const checkWc = (c, at) => send('webconf', { subject: 'проверить ID', text: JSON.stringify({ id: c.webconf_id }, null, 2) }, at);

/* ---------- начальные данные ---------- */
// Номера выдуманы, но проходят проверку: «99» в ОГРН это 1999 год, а реестр ведут с 2002-го, региона 00 в БИК нет
const sample = inn => { const ip = inn.length === 12, o = (ip ? '39996' : '19996') + inn.slice(ip ? -9 : -7); return { kpp: ip ? '' : '960001001', ogrn: o + ogrnEnd(o), legal_address: '000000, г. Демоград, ул. Примерная, д. 1', bank: 'Демо Банк (выдуманный)', bik: '040000999', account: '40702810000000001008', corr_account: '30101810500000000999' }; };
// Карточки и артикулы те же, что соберёт сервер: data/*.json и правило SKU из src/shop.mjs
const SKU = { 'dtm-x-series': 'DTM-X', asn: 'ASN-BG24-M2' }, FILES = ['dtm', 'dta', 'legacy', 'specials'], category = c => c.kind === 'dtm' ? 'dtm:' + c.series : c.kind;
let loading; const site = () => loading ??= Promise.all(FILES.map(f => fetch(`${document.body.dataset.assets}data/${f}.json?${window.DT.shop.v}`).then(r => { if (!r.ok) throw new Error(f); return r.json(); }))).catch(e => { loading = null; throw e; });
const addCard = (s, c) => {
  s.cards.push({ ...c, updated_at: now() });
  if (!bySku(s, c.sku)) s.products.push({ sku: c.sku, external_1c_id: null, slug: c.id, kind: c.kind, category: category(c), series: c.series, status: c.status, name: c.name, active: c.status === 'active' ? 1 : 0, ...Object.fromEntries(TIER.map(t => ['price_' + t, null])) });
};
// Новые модели с сайта добавляются сами, правки менеджера остаются
const syncCards = (s, [dtm, dta, legacy, specials]) => {
  const add = (kind, x, status, data, name = x.name) => { if (!cardOf(s, x.id)) addCard(s, { id: x.id, kind, sku: SKU[x.id] || x.id.toUpperCase(), name, series: x.series ?? null, status, replacement: x.replacement || null, data, sort: lastSort(s, kind) + 100 }); };
  dtm.models.forEach(m => add('dtm', m, 'active', m.values)); legacy.forEach(m => add('dtm', m, m.status, m.values)); dta.modules.forEach(m => add('dta', m, m.status || 'active', m.values));
  specials.forEach(({ id, product, status, sku, ...d }) => { const p = !cardOf(s, id); add('special', { id }, status || 'active', { cert: null, docs: '', ...d }, product); if (p && id === 'uveos') bySku(s, 'UVEOS').active = 0; });
  s.rows = { dtm: dtm.rows, dta: dta.rows }; s.site = window.DT.shop.v; return s;
};

const addCompany = (s, u, c) => {
  const id = ++s.seq.company, at = now();
  s.companies.push({ id, status: 'unverified', tier: 'base', discount: 0, webconf_id: null, webconf_state: 'pending', note: '', prices: {}, created_at: at, ...Object.fromEntries(REQ.map(k => [k, null])), ...c });
  s.users.push({ id: ++s.seq.user, company_id: id, ...u });
  return s.companies.at(-1);
};
const addOrder = (s, c, u, o, at = now()) => {
  const id = ++s.seq.order;
  s.orders.push({ id, number: `DT-${String(id).padStart(5, '0')}`, company_id: c.id, user_id: u.id, status: 'new', payment_status: 'unpaid', tracking: null, external_id: null, invoice_file: null, invoice_number: null, invoice_at: null, created_at: at, events: [{ status: 'new', actor: 'Клиент', at }],
    buyer: { inn: c.inn, name: c.name, city: c.city, ...Object.fromEntries(REQ.map(k => [k, c[k]])), webconf_id: c.webconf_id, contact: { name: u.name, phone: u.phone, email: u.email } }, ...o });
  return s.orders.at(-1);
};
const setStatus = (o, status, at = now()) => {
  if (!STATUS.includes(status)) fail(422, 'Неизвестный статус');
  if (o.status === status) return;
  if (status === 'invoiced' && !o.invoice_file) fail(409, 'Сначала прикрепите PDF счёта');
  if (status === 'paid') o.payment_status = 'paid';
  o.status = status; o.updated_at = at; o.events.push({ status, actor: 'Менеджер', at });
  mailBuyer(o, STATUS_RU[status].toLowerCase(), `Статус заказа ${o.number}: ${STATUS_RU[status]}.\n${status === 'shipped' && o.tracking ? trackText(o.tracking) + '\n' : ''}${status === 'invoiced' ? 'Счёт можно скачать в личном кабинете' : 'Подробности в личном кабинете'}: ${accountUrl()}`, at);
  toOnec('order.status', o, at);
};
const webconf = (c, at) => { const u = cur.users.find(u => u.company_id === c.id); send('webconf', { subject: 'создать компанию', text: JSON.stringify({ name: c.name, inn: c.inn, city: c.city, contact: u?.name, phone: u?.phone, email: u?.email }, null, 2) }, at); c.webconf_id = `DEMO-${1020 + c.id}`; c.webconf_state = 'created'; };

const seed = files => {
  const s = syncCards({ v: V, seq: { company: 0, user: 0, order: 0, log: 0 }, log: [], dirty: false, cards: [], products: [], rules: [], companies: [], users: [], orders: [], codes: {}, sessions: [] }, files); cur = s;
  // Своя только РРЦ, остальное считают формулы. Цену АСН оставляем пустой: видно, как работает «Цену уточнит менеджер»
  const sold = k => s.products.filter(p => p.active && p.kind === k), dtm = sold('dtm'), dta = sold('dta'), asn = sold('special');
  [...dtm, ...dta].forEach((p, i) => { p.price_base = 500000 + i * 50000; });
  if (dtm[4]) dtm[4].price_dealer = 500000;
  for (const c of new Set([...dtm, ...dta].map(p => p.category))) for (const [tier, percent] of [['installer', -10], ['integrator', -15], ['dealer', -25], ['partner', -30]]) s.rules.push({ category: c, tier, percent, round_to: 1000 });
  s.rules.sort(byRule);
  const a = addCompany(s, { email: 'client@demo.ru', name: 'Иван Примеров', phone: '+7 000 000-00-01' }, { inn: '9600001010', name: 'ООО «Демо Интегратор»', city: 'Демоград', status: 'approved', tier: 'integrator', ...sample('9600001010'), created_at: later(-330 * DAY) });
  const b = addCompany(s, { email: 'partner@demo.ru', name: 'Анна Образцова', phone: '+7 000 000-00-02' }, { inn: '9600002020', name: 'ООО «Демо Партнёр»', city: 'Демоград', status: 'approved', tier: 'partner', discount: 25, created_at: later(-30 * DAY) });
  const c = addCompany(s, { email: 'new@demo.ru', name: 'Пётр Новиков', phone: '+7 000 000-00-03' }, { inn: '9600003031', name: 'ООО «Демо Новичок»', city: 'Демоград', status: 'pending', created_at: later(-DAY) });
  [a, b, c].forEach(x => { const u = s.users.find(u => u.company_id === x.id); regSent(x, u, null, x.created_at); webconf(x, x.created_at); });
  if (dtm[0]) b.prices[dtm[0].sku] = 350000;
  s.users.push({ id: ++s.seq.user, company_id: null, email: MANAGER, name: 'Менеджер', phone: '' });
  const order = (days, list, statuses, comment = '', tracking = null) => {
    const t = i => later(-days * DAY + i * DAY / 3), items = list.filter(([p]) => p).map(([p, qty]) => ({ sku: p.sku, name: p.name, qty, price: priceFor(s, a, p) })), o = addOrder(s, a, s.users[0], { request_key: rnd(16), comment, items }, t(0)); orderSent(o, a, s.users[0], t(0)); fillOnec();
    statuses.forEach((x, i) => { if (x === 'invoiced') Object.assign(o, { invoice_file: 'demo', invoice_number: `ДЕМО-${o.id}`, invoice_at: t(i + 1) }); if (x === 'shipped') o.tracking = tracking; setStatus(o, x, t(i + 1)); fillOnec(); });
    return o;
  };
  // прежние поставки: без них обзор пустой. Их отправки в журнал не пишем, он про свежее
  const ship = n => ({ carrier: 'Демо Доставка', number: `DEMO-000${n}-1000`, url: null }), done = ['processing', 'invoiced', 'paid', 'assembling', 'shipped'], log = s.log.slice();
  order(310, [[dtm[3], 12], [dta[0], 4]], done, '', ship(1)); order(215, [[dtm[0], 30], [dta[5], 30]], done, '', ship(2)); order(150, [[dtm[4], 8], [dtm[0], 10]], done, '', ship(3)); order(95, [[dtm[0], 25], [dta[2], 40]], done, '', ship(4));
  s.log = log;
  order(40, [[dtm[0], 20], [dta[0], 5]], ['processing', 'invoiced', 'paid', 'assembling', 'shipped'], '', { carrier: 'Демо Доставка', number: 'DEMO-0001-7788', url: 'https://example.com/track/DEMO-0001-7788' });
  order(9, [[dtm[3], 10], [dta[3], 10]], ['processing', 'invoiced'], 'Прошивка под Wialon.\nНужна доставка до склада');
  order(1, [[dtm[1], 3], [asn[0], 2]], []);
  s.log.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.id - b.id);
  return s;
};

/* ---------- хранение ---------- */
// Если место в браузере кончилось, данные живут в памяти до перезагрузки страницы
let mem = null; const files = new Map();
const put = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const drop = prefix => { try { Object.keys(localStorage).filter(k => k.startsWith(prefix)).forEach(k => localStorage.removeItem(k)); } catch {} };
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x), rows = (a, ok) => Array.isArray(a) && a.every(x => isObj(x) && ok(x));
const valid = s => isObj(s) && s.v === V && isObj(s.codes) && isObj(s.rows) && isObj(s.seq) && ['company', 'user', 'order', 'log'].every(k => Number.isInteger(s.seq[k])) && rows(s.log, x => x.kind) && rows(s.cards, c => c.id && c.sku && c.data) && rows(s.products, p => typeof p.sku === 'string') && rows(s.rules, r => r.category) && rows(s.companies, c => c.id && typeof c.inn === 'string' && isObj(c.prices)) && rows(s.users, u => u.id && typeof u.email === 'string' && typeof u.phone === 'string') && rows(s.sessions, x => x.token) && rows(s.orders, o => o.id && rows(o.items, i => i.sku) && rows(o.events, e => e.status) && isObj(o.buyer));
const save = s => {
  const t = JSON.stringify(s); mem = null;
  if (put(KEY, t)) return;
  drop(PDF); if (!put(KEY, t) && !put(KEY, JSON.stringify({ ...s, log: [] }))) mem = t;   // счета, а потом и журнал уступают место данным
};
const stored = () => { try { const s = JSON.parse(mem || read(KEY)); return valid(s) ? s : null; } catch { return null; } };
// Файлы сайта нужны при первом входе и после пересборки сайта. После ожидания читаем хранилище заново: его мог заполнить соседний запрос
const fresh = () => { const s = stored(); return s?.site === window.DT.shop.v && s; };
const ready = async () => {
  if (fresh()) return;
  let f; try { f = await site(); } catch { fail(503, 'Не удалось загрузить данные демо. Проверьте интернет и повторите.'); }
  if (fresh()) return;
  const s = stored(); if (s) syncCards(s, f); else { drop(PDF); files.clear(); }
  save(s || seed(f));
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
const percentOf = (price, percent, step = 1) => Math.max(1, Math.round(price * (100 + percent) / 100 / step) * step), badPercent = v => typeof v !== 'number' || !(v >= -99 && v <= 500);
const byRule = (a, b) => a.category + ' ' + a.tier < b.category + ' ' + b.tier ? -1 : 1;
const effective = (s, p) => Object.fromEntries(TIER.map(t => { const r = p['price_' + t] === null && p.price_base && s.rules.find(r => r.category === p.category && r.tier === t); return [t, r ? percentOf(p.price_base, r.percent, r.round_to) : p['price_' + t]]; }));
const priceFor = (s, c, p) => c.tier !== 'partner' ? effective(s, p)[c.tier] : c.prices[p.sku] ?? (c.discount > 0 ? p.price_base && percentOf(p.price_base, -c.discount) : effective(s, p).partner);
const totalOf = o => o.items.some(i => i.price === null) ? null : o.items.reduce((s, i) => s + i.price * i.qty, 0);
const companyView = c => ({ id: c.id, inn: c.inn, name: c.name, city: c.city, status: c.status, webconf_id: c.webconf_id, webconf_state: c.webconf_state === 'duplicate' ? 'pending' : c.webconf_state, ...(c.status === 'approved' ? { tier: c.tier, tier_name: TIERS[c.tier] } : {}), requisites: Object.fromEntries(REQ.map(k => [k, c[k] || ''])), requisites_ok: !Object.keys(checkReq(c, c.inn)).length });
const orderView = (o, { admin = false, prices = true } = {}) => { const items = prices ? o.items : o.items.map(i => ({ ...i, price: null })); return { id: o.id, number: o.number, status: o.status, payment_status: o.payment_status, comment: o.comment, created_at: o.created_at, items, total: totalOf({ items }), invoice: o.invoice_file && prices ? { number: o.invoice_number, at: o.invoice_at } : null, tracking: o.tracking, events: o.events.map(e => admin ? e : { status: e.status, at: e.at }), ...(prices ? {} : { prices_hidden: true }), ...(admin ? { company_id: o.company_id, buyer: o.buyer, external_id: o.external_id } : {}) }; };
const myOrder = (o, c) => orderView(o, { prices: c.status === 'approved' });
const kop = v => { if (v === null || v === '') return null; if (!Number.isSafeInteger(v) || v <= 0 || v > 1e11) fail(422, 'Проверьте цену: она должна быть больше нуля'); return v; };
// [[товар, поля]] применяются набором: два товара могут обменяться ID 1С. Возвращает изменения своих цен
const updateProducts = (s, list, dry) => {
  const next = new Map();
  for (const [p, b] of list) {
    const n = next.get(p) || { ...p }; next.set(p, n);
    for (const t of TIER) if (`price_${t}` in b) n[`price_${t}`] = kop(b[`price_${t}`]);
    if ('external_1c_id' in b) { if (b.external_1c_id !== null && typeof b.external_1c_id !== 'string') fail(422, 'ID 1С должен быть строкой'); n.external_1c_id = str(b.external_1c_id, 60) || null; }
    if ('active' in b) n.active = b.active ? 1 : 0;
  }
  const ids = new Set(); for (const p of s.products) { const id = (next.get(p) || p).external_1c_id; if (id && ids.has(id)) fail(409, `ID 1С ${id} указан у двух товаров`); ids.add(id); }
  const changes = [...next].flatMap(([p, n]) => TIER.map(t => ({ sku: p.sku, name: p.name, tier: t, from: p[`price_${t}`], to: n[`price_${t}`] })).filter(c => c.from !== c.to));
  if (!dry) for (const [p, n] of next) Object.assign(p, n);
  return changes;
};
const editOrder = (o, b, changed = false) => {
  if (b.external_id !== undefined) { if (b.external_id !== null && typeof b.external_id !== 'string') fail(422, 'Номер документа должен быть строкой'); const v = str(b.external_id, 100) || null; if (v !== o.external_id) { o.external_id = v; changed = true; } }
  if (b.tracking !== undefined) {
    const t = b.tracking && { carrier: str(b.tracking.carrier, 60), number: str(b.tracking.number, 60), url: str(b.tracking.url, 500) || null };
    if (b.tracking !== null && !(t.carrier && t.number)) fail(422, 'Укажите перевозчика и номер отправления');
    if (t?.url && !/^https?:\/\/[^\s"<>]+$/i.test(t.url)) fail(422, 'Ссылка должна начинаться с https://');
    if (JSON.stringify(t) !== JSON.stringify(o.tracking)) { o.tracking = t; changed = true; if (t && !(b.status === 'shipped' && o.status !== 'shipped')) mailBuyer(o, 'номер отправления', `Заказ ${o.number}. ${trackText(t)}`); }
  }
  if (b.payment_status != null) {
    if (!['unpaid', 'paid'].includes(b.payment_status)) fail(422, 'Неизвестное состояние оплаты');
    if (b.payment_status !== o.payment_status && b.status !== 'paid') { o.payment_status = b.payment_status; changed = true; if (b.payment_status === 'paid') o.events.push({ status: 'paid', actor: 'Менеджер', at: now() }); }
  }
  if (changed) { o.updated_at = now(); toOnec('order.updated', o); }
  if (b.status != null) setStatus(o, b.status);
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
// Вход по почте или телефону: номер подходит, если он в базе у одного человека
const loginOf = b => { const s = str(b.login).toLowerCase(); return s.includes('@') ? okEmail(s) ? s : '' : /^[\d\s()+.-]+$/.test(s) && okPhone(s) ? phoneKey(s) : ''; };
const userOf = (s, login) => { if (login.includes('@')) return s.users.find(u => u.email === login); const l = login ? s.users.filter(u => phoneKey(u.phone) === login && (byId(s.companies, u.company_id)?.status ?? 'unverified') !== 'unverified') : []; return l.length === 1 ? l[0] : undefined; };
on('any', 'POST', '/login', ({ s, b }) => {
  const login = loginOf(b), m = 'Укажите почту или телефон из регистрации'; if (!login) fail(422, m, { fields: { login: m } });
  const u = userOf(s, login); if (u) s.codes[u.email] = { tries: 0, expires_at: later(6e5) };
  return { ok: true };
});
on('any', 'POST', '/code', ({ s, b }) => {
  const u = userOf(s, loginOf(b)), email = u?.email, c = u && s.codes[email];
  if (!u) fail(401, `${BAD_CODE} Демо: такой почты или телефона здесь нет. Зарегистрируйтесь или войдите как client@demo.ru`);
  if (!c || c.expires_at <= now() || c.tries >= 5) fail(401, BAD_CODE);
  if (!/^\d{6}$/.test(str(b.code).replace(/\s/g, ''))) { c.tries++; save(s); fail(401, `${BAD_CODE} ${HINT}`); }
  delete s.codes[email];
  const token = rnd(32); s.sessions = s.sessions.filter(x => x.expires_at > now()); s.sessions.push({ token, user_id: u.id, expires_at: later((email === MANAGER ? 7 : 30) * DAY) });
  const x = byId(s.companies, u.company_id);
  if (x?.status === 'unverified') {
    const dup = s.companies.find(y => y !== x && y.inn === x.inn && y.status !== 'unverified');
    x.status = 'pending'; if (x.webconf_id) checkWc(x); else if (dup) x.webconf_state = 'duplicate'; else webconf(x);
    regSent(x, u, dup);
  }
  return { token };
});
on('user', 'POST', '/logout', ({ s, token }) => { s.sessions = s.sessions.filter(x => x.token !== token); return { ok: true }; });

on('any', 'GET', '/catalog', ({ s, user, company }) => ({ access: user?.email === MANAGER ? 'manager' : !company ? 'guest' : company.status, items: s.products.filter(p => p.active).map(p => ({ sku: p.sku, slug: p.slug, kind: p.kind, name: p.name, ...(company?.status === 'approved' ? { price: priceFor(s, company, p) } : {}) })) }));

on('client', 'GET', '/me', ({ user, company }) => ({ user: { name: user.name, phone: user.phone, email: user.email }, company: companyView(company) }));
on('client', 'PATCH', '/me', ({ user, company, b }) => {
  const name = str(b.name, 120), phone = str(b.phone, 40), wc = str(b.webconf_id, 60), e = {};
  if (!name) e.name = EMPTY; if (!okPhone(phone)) e.phone = 'Укажите телефон с кодом, 7–15 цифр';
  if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
  Object.assign(user, { name, phone }); if (wc && !company.webconf_id) { Object.assign(company, { webconf_id: wc, webconf_state: 'claimed' }); checkWc(company); }
  return { ok: true };
});
on('client', 'PUT', '/me/requisites', ({ company, b }) => {
  const r = Object.fromEntries(REQ.map(k => [k, str(b[k], 300)])); if (company.inn.length === 12) r.kpp = '';
  const e = checkReq(r, company.inn); if (Object.keys(e).length) fail(422, 'Проверьте реквизиты', { fields: e });
  Object.assign(company, r); return { ok: true };
});

on('client', 'GET', '/orders', ({ s, company }) => ({ orders: s.orders.filter(o => o.company_id === company.id).reverse().map(o => myOrder(o, company)) }));
on('client', 'POST', '/orders', ({ s, user, company, b }) => {
  const key = str(b.key, 60); if (key.length < 16) fail(422, 'Нет ключа запроса');
  const old = s.orders.find(o => o.company_id === company.id && o.request_key === key); if (old) return { order: myOrder(old, company) };
  if (company.status !== 'approved') fail(403, 'Заказ можно оформить после проверки компании менеджером');
  if (!companyView(company).requisites_ok) fail(409, 'Заполните реквизиты компании', { need: 'requisites' });
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 200) fail(422, 'Корзина пуста');
  const seen = new Set(), items = b.items.map(i => {
    const p = bySku(s, str(i?.sku)); if (!p?.active) fail(409, `Товар ${str(i?.sku, 60)} больше не продаётся, уберите его из корзины`, { need: 'cart' });
    if (!Number.isInteger(i.qty) || i.qty < 1 || i.qty > 100000 || seen.has(p.sku)) fail(422, `Проверьте количество: ${p.name}`); seen.add(p.sku);
    const price = priceFor(s, company, p); if ((i.price ?? null) !== price) fail(409, 'Цены изменились. Проверьте корзину и отправьте заказ ещё раз.', { need: 'prices' });
    return { sku: p.sku, name: p.name, qty: i.qty, price };
  });
  return { order: orderView(orderSent(addOrder(s, company, user, { request_key: key, comment: text(b.comment, 2000), items }), company, user)) };
});
const invoice = o => { if (!o?.invoice_file) fail(404, 'Счёта пока нет'); const f = readFile(o.invoice_file); return f ? new Blob([f], { type: 'application/pdf' }) : demoPdf(o); };
on('client', 'GET', '/orders/:id/invoice', ({ s, company, p }) => { if (company.status !== 'approved') fail(403, 'Счета доступны после проверки компании менеджером'); const o = byId(s.orders, p.id); return invoice(o?.company_id === company.id ? o : null); });

const companyOf = (s, id) => s.companies.find(c => c.id === Number(id) && c.status !== 'unverified') || fail(404, 'Компания не найдена');
const orderOf = (s, id) => byId(s.orders, id) || fail(404, 'Заказ не найден');
on('manager', 'GET', '/admin/state', ({ s }) => {
  const cs = s.companies.filter(c => c.status !== 'unverified');
  return {
    companies: cs.sort((a, b) => (b.status === 'pending') - (a.status === 'pending') || b.id - a.id).map(c => ({ ...companyView(c), webconf_state: c.webconf_state, tier: c.tier, discount: c.discount, note: c.note, created_at: c.created_at, users: s.users.filter(u => u.company_id === c.id).map(({ name, phone, email }) => ({ name, phone, email })), prices: c.prices, same_inn: cs.filter(x => x !== c && x.inn === c.inn).map(x => x.id).sort((a, b) => a - b), orders: s.orders.filter(o => o.company_id === c.id).length })),
    orders: s.orders.slice(-1000).reverse().map(o => orderView(o, { admin: true })),
    products: [...s.products].sort((a, b) => b.active - a.active).map(p => ({ ...p, effective: effective(s, p) })),
    rules: s.rules, publish: { dirty: s.dirty, at: null, running: false, error: null, warnings: [], enabled: false },
    problems: [],
    services: { dadata: true, webconf: true, telegram: true, mail: true, onec: false },
  };
});
on('manager', 'PATCH', '/admin/companies/:id', ({ s, p, b }) => {
  const c = companyOf(s, p.id), n = { status: b.status ?? c.status, tier: b.tier ?? c.tier, discount: b.discount ?? c.discount, note: 'note' in b ? text(b.note, 2000) : c.note, webconf_id: 'webconf_id' in b ? str(b.webconf_id, 60) || null : c.webconf_id };
  if (!['pending', 'approved', 'blocked'].includes(n.status) || !Object.hasOwn(TIERS, n.tier)) fail(422, 'Неизвестный статус или уровень');
  if (typeof n.discount !== 'number' || !(n.discount >= 0 && n.discount < 100)) fail(422, 'Скидка от 0 до 99,9 %');
  if (n.webconf_id !== c.webconf_id) n.webconf_state = n.webconf_id ? 'linked' : 'failed'; else if (c.webconf_state === 'claimed' && n.status === 'approved' && (c.status !== 'approved' || 'webconf_id' in b)) n.webconf_state = 'linked';
  const was = { ...c }; Object.assign(c, n);
  if (c.status === 'approved') for (const u of s.users.filter(u => u.company_id === c.id)) {
    if (was.status !== 'approved') mail(u.email, 'доступ к ценам открыт', `Компания ${c.name} проверена. Ваш уровень цен: ${TIERS[c.tier]}.\nКаталог с вашими ценами: ${siteUrl()}catalog/`);
    else if (was.tier !== c.tier) mail(u.email, 'изменился уровень цен', `Новый уровень цен компании ${c.name}: ${TIERS[c.tier]}.\nКаталог с вашими ценами: ${siteUrl()}catalog/`);
  }
  return { ok: true };
});
on('manager', 'PUT', '/admin/companies/:id/prices/:sku', ({ s, p, b }) => {
  const c = companyOf(s, p.id), v = kop(b.price ?? null); if (!bySku(s, p.sku)) fail(404, 'Товар не найден');
  if (v === null) delete c.prices[p.sku]; else c.prices[p.sku] = v;
  return { ok: true };
});
on('manager', 'POST', '/admin/companies/:id/webconf', ({ s, p }) => { const c = companyOf(s, p.id); if (c.webconf_id) fail(409, 'ID уже привязан'); webconf(c); return { ok: true }; });
on('manager', 'POST', '/admin/companies/:id/merge', ({ s, p, b }) => {
  const c = companyOf(s, p.id), to = companyOf(s, Number.isInteger(b.into) ? b.into : NaN); if (c === to || c.inn !== to.inn) fail(422, 'Объединить можно только компании с одним ИНН');
  if (!to.webconf_id && c.webconf_id) Object.assign(to, { webconf_id: c.webconf_id, webconf_state: c.webconf_state }), checkWc(to);
  if (!to.bik && c.bik) for (const k of REQ) to[k] = c[k];
  if (c.note) to.note = [to.note, c.note].filter(Boolean).join('\n');
  for (const u of s.users) if (u.company_id === c.id) u.company_id = to.id;
  for (const o of s.orders) if (o.company_id === c.id) { o.company_id = to.id; o.request_key = `${o.id}-${o.request_key}`; }
  s.companies = s.companies.filter(x => x !== c); return { ok: true };
});
on('manager', 'PATCH', '/admin/orders/:id', ({ s, p, b }) => {
  const o = orderOf(s, p.id);
  if (b.prices != null) {
    if (typeof b.prices !== 'object') fail(422, 'Неверный список цен');
    if (!['new', 'processing'].includes(o.status)) fail(409, 'Цены можно менять до выставления счёта');
    for (const [sku, v] of Object.entries(b.prices)) { const k = kop(v), i = o.items.find(i => i.sku === sku); if (!i) fail(422, `В заказе нет товара ${sku.slice(0, 60)}`); i.price = k; }
  }
  editOrder(o, b, b.prices != null);
  return { ok: true };
});
on('manager', 'PUT', '/admin/orders/:id/invoice', ({ s, p, raw, q }) => {
  const o = orderOf(s, p.id);
  if (String.fromCharCode(...raw.subarray(0, 5)) !== '%PDF-') fail(422, 'Нужен файл счёта в формате PDF');
  if (o.status === 'cancelled') fail(409, 'Заказ отменён');
  if (o.invoice_file) dropFile(o.invoice_file);
  o.invoice_file = keepFile(raw); o.invoice_number = str(q.get('number') || '', 60) || null; o.invoice_at = now();
  if (['new', 'processing'].includes(o.status)) setStatus(o, 'invoiced'); else mailBuyer(o, 'счёт обновлён', `Мы обновили счёт к заказу ${o.number}. Скачать: ${accountUrl()}`);
  return { ok: true };
});
on('manager', 'GET', '/admin/orders/:id/invoice', ({ s, p }) => invoice(orderOf(s, p.id)));
on('manager', 'PATCH', '/admin/products/:sku', ({ s, p, b }) => { updateProducts(s, [[bySku(s, p.sku) || fail(404, 'Товар не найден'), b]]); return { ok: true }; });
on('manager', 'POST', '/admin/prices', ({ s, b }) => {
  if (!Array.isArray(b.rows) || b.rows.length > 5000) fail(422, 'Нет строк');
  const unknown = [], list = []; for (const r of b.rows) { const p = bySku(s, str(r?.sku)); if (p) list.push([p, r]); else unknown.push(str(r?.sku, 60)); }
  return { updated: list.length, unknown, changes: updateProducts(s, list, b.dry === true) };
});
const known = s => new Set(s.products.map(p => p.category)), PERCENT = 'Процент от -99 до 500, округление до 1, 10, 50 или 100 ₽';
on('manager', 'POST', '/admin/prices/bulk', ({ s, b }) => {
  const cats = known(s), few = (v, ok) => Array.isArray(v) && v.length && v.every(ok);
  if (!few(b.categories, c => cats.has(c)) || !few(b.tiers, t => TIER.includes(t))) fail(422, 'Выберите категории и уровни цен');
  if (badPercent(b.percent) || !ROUND.includes(b.round_to)) fail(422, PERCENT);
  return { changes: updateProducts(s, s.products.filter(p => b.categories.includes(p.category)).map(p => [p, Object.fromEntries(b.tiers.map(t => `price_${t}`).filter(k => p[k] !== null).map(k => [k, percentOf(p[k], b.percent, b.round_to)]))]), b.dry === true) };
});
on('manager', 'PUT', '/admin/rules', ({ s, b }) => {
  if (!Array.isArray(b.rules) || b.rules.length > 1000) fail(422, 'Нужен массив rules');
  const cats = known(s), seen = new Set();
  for (const r of b.rules) {
    if (!cats.has(r?.category) || !TIER.slice(1).includes(r.tier)) fail(422, 'Неизвестная категория или уровень');
    if (badPercent(r.percent) || !ROUND.includes(r.round_to)) fail(422, PERCENT);
    const k = r.category + ' ' + r.tier; if (seen.has(k)) fail(422, 'Для одной категории и уровня может быть только одна формула'); seen.add(k);
  }
  s.rules = b.rules.map(({ category, tier, percent, round_to }) => ({ category, tier, percent, round_to })).sort(byRule);
  return { ok: true };
});

/* ---------- карточки, копия правил server/cards.mjs ---------- */
const N = { dtm: 30, dta: 10 }, STATE = { active: 'Актуальная', support: 'На поддержке', archive: 'Снята с производства' };
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya' };
const slug = s => s.toLowerCase().replace(/[а-яё]/g, c => LAT[c] ?? '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), clean = s => String(s ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029\ue000-\uf8ff]+/g, ' ').trim();
const NAME = { dtm: [/^DTM [A-Za-z0-9][A-Za-z0-9 .+-]{0,29}$/, 'Название начинается с «DTM», дальше латинские буквы и цифры, например DTM MT'], dta: [/^(DTA|ДУТ) [A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9 .+-]{0,29}$/, 'Название начинается с «DTA» или «ДУТ», дальше буквы и цифры, например DTA BWS'], special: [/^[^<>&"]{2,80}$/, 'Название от 2 до 80 знаков, без < > & и прямых кавычек'] };
const ID = { dtm: /^dtm-[a-z0-9][a-z0-9-]{0,40}$/, dta: /^(dta|dut)-[a-z0-9][a-z0-9-]{0,40}$/, special: /^[a-z][a-z0-9-]{1,40}$/ };
const cardOf = (s, id) => s.cards.find(c => c.id === id), listOf = (s, kind) => s.cards.filter(c => c.kind === kind).sort((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : 1)), lastSort = (s, kind) => Math.max(0, ...listOf(s, kind).map(c => c.sort));
const cardView = c => ({ id: c.id, kind: c.kind, sku: c.sku, name: c.name, ...(c.kind === 'dtm' ? { series: c.series } : {}), status: c.status, replacement: c.replacement, ...(c.kind === 'special' ? { special: c.data } : { values: c.data }), sort: c.sort, updated_at: c.updated_at });
const bad = (field, msg) => fail(422, msg, { fields: { [field]: msg } }), rowName = (s, kind, i) => s.rows[kind][i].name ?? s.rows[kind][i];
const checkName = (s, kind, raw, id) => {
  const name = clean(raw).replace(/\s+/g, ' '); if (!NAME[kind][0].test(name)) bad('name', NAME[kind][1]);
  if (listOf(s, kind).some(c => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) fail(409, `Карточка «${name}» уже есть`, { fields: { name: 'Такая карточка уже есть' } });
  return name;
};
const checkSeries = v => { const x = str(v, 10).toUpperCase(); if (!/^[A-Z][A-Z0-9]{0,2}$/.test(x)) bad('series', 'Серия: латинская буква, можно с цифрой, например M или C4'); return x; };
const checkValues = (s, kind, v) => {
  if (!Array.isArray(v) || v.length !== N[kind] || v.some(x => typeof x !== 'string')) fail(422, `Нужны все параметры: ${N[kind]}`);
  const long = v.findIndex(x => x.length > 300); if (long >= 0) fail(422, `«${rowName(s, kind, long)}»: не длиннее 300 знаков`);
  v = v.map(x => clean(x) || '—'); if (v[1] === '—') fail(422, `Заполните «${rowName(s, kind, 1)}»: этот текст стоит под названием на сайте`);
  return v;
};
const link = v => { try { const u = new URL(v); return ['http:', 'https:'].includes(u.protocol) && !/[\s"'<>\\]/.test(v) && !u.username; } catch { return false; } };
const checkSpecial = x => {
  if (!isObj(x)) fail(422, 'Заполните карточку спецпроекта');
  const t = (k, max) => clean(str(x[k], max)), e = {}, o = { icon: /^[a-z0-9]{0,20}$/.test(x.icon ?? '') ? x.icon ?? '' : '', title: t('title', 60), name: t('name', 150), badge: t('badge', 80), text: t('text', 800), tags: [], cert: null, docs: t('docs', 500) };
  if (!o.title) e.title = EMPTY; if (!o.name) e.name = EMPTY; if (!o.text) e.text = EMPTY;
  if (x.tags != null) { if (!Array.isArray(x.tags) || x.tags.length > 12 || x.tags.some(y => typeof y !== 'string' || y.length > 60)) e.tags = 'До 12 меток, каждая до 60 знаков'; else o.tags = x.tags.map(clean).filter(Boolean); }
  if (x.cert != null) { const c = Array.isArray(x.cert) ? x.cert.map(y => clean(str(y, 300))) : []; if (c.length !== 2 || !c[0] !== !c[1]) e.cert = 'Заполните название документа и его номер или оставьте оба поля пустыми'; else if (c[0]) o.cert = c; }
  if (o.docs && !link(o.docs)) e.docs = 'Ссылка должна начинаться с https://';
  if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
  return o;
};
// Снятой модели DTM нужна актуальная замена, модулю она по желанию, у спецпроектов её нет
const checkStatus = (s, c, status, replacement) => {
  if (typeof status !== 'string' || !Object.hasOwn(STATE, status)) bad('status', 'Неизвестный статус');
  if (status === 'active' || c.kind === 'special') return { status, replacement: null };
  const used = c.status === 'active' ? s.cards.filter(x => x.replacement === c.id).sort((a, b) => a.sort - b.sort).map(({ id, name }) => ({ id, name })) : []; if (used.length) fail(409, `${c.name} указана как замена у ${used.map(x => x.name).join(', ')}. Сначала выберите им другую замену`, { used_by: used });
  const r = replacement == null || replacement === '' ? null : cardOf(s, str(replacement, 80));
  if (!r && (replacement || c.kind === 'dtm')) bad('replacement', 'Выберите модель на замену');
  if (r && (r.kind !== c.kind || r.id === c.id || r.status !== 'active')) bad('replacement', 'Заменой может быть только другая актуальная модель');
  return { status, replacement: r?.id ?? null };
};
const withStatus = (c, st) => ({ ...c, ...st, data: c.kind === 'dtm' && st.status !== c.status ? [STATE[st.status], ...c.data.slice(1)] : c.data });
const place = (s, kind, series) => { const l = listOf(s, kind), i = l.findLastIndex(c => c.status === 'active' && c.series === series); if (i < 0) return lastSort(s, kind) + 100; const a = l[i].sort, b = l[i + 1]?.sort ?? a + 200; return b - a > 1 ? Math.floor((a + b) / 2) : a; };
on('manager', 'GET', '/admin/cards', ({ s }) => { const of = k => listOf(s, k).map(cardView); return { dtm: { rows: s.rows.dtm, cards: of('dtm') }, dta: { rows: s.rows.dta, cards: of('dta') }, special: { cards: of('special') } }; });
const createCard = (s, b) => {
  const kind = b.kind; if (typeof kind !== 'string' || !Object.hasOwn(NAME, kind)) bad('kind', 'Выберите вид карточки');
  const name = checkName(s, kind, b.name), id = b.id ? str(b.id, 60).toLowerCase() : slug(name);
  if (!ID[kind].test(id)) bad(b.id ? 'id' : 'name', 'Из этого названия не получается адрес страницы. Выберите другое');
  if (cardOf(s, id)) fail(409, `Адрес «${id}» занят другой карточкой`, { fields: { name: 'Адрес страницы занят другой карточкой' } });
  const sku = (str(b.sku, 60) || id).toUpperCase(); if (!/^[A-Z0-9][A-Z0-9._-]{1,39}$/.test(sku)) bad('sku', 'Артикул: латинские буквы, цифры, точка и дефис, от 2 до 40 знаков');
  if (bySku(s, sku)) fail(409, `Артикул ${sku} уже есть`, { fields: { sku: 'Такой артикул уже есть' } });
  const key = name.replace('DTM ', '').toUpperCase(), series = kind === 'dtm' ? checkSeries(b.series || (key.startsWith('X') ? 'X' : key[0])) : null;
  const c = { id, kind, sku, name, series, status: 'active', replacement: null, data: kind === 'special' ? checkSpecial(b.special) : checkValues(s, kind, b.values), sort: place(s, kind, series) };
  if (kind === 'dtm') c.data[0] = STATE.active;
  addCard(s, withStatus(c, checkStatus(s, c, b.status ?? 'active', b.replacement))); s.dirty = true;
  return s.cards.at(-1);
};
const editCard = (s, id, b) => {
  const old = cardOf(s, id) || fail(404, 'Карточка не найдена'); let c = { ...old };
  if (b.name !== undefined) c.name = checkName(s, c.kind, b.name, c.id);
  if (b.series !== undefined && c.kind === 'dtm') c.series = checkSeries(b.series);
  if (b.sort !== undefined) { if (!Number.isSafeInteger(b.sort) || Math.abs(b.sort) > 1e9) bad('sort', 'Порядок: целое число'); c.sort = b.sort; }
  if (c.kind === 'special') { if (b.special !== undefined) c.data = checkSpecial({ ...c.data, ...b.special }); }
  else if (b.values !== undefined) { c.data = checkValues(s, c.kind, b.values); if (c.kind === 'dtm') c.data[0] = old.data[0]; }
  if (b.status !== undefined || b.replacement !== undefined) c = withStatus(c, checkStatus(s, old, b.status ?? c.status, b.replacement === undefined ? c.replacement : b.replacement));
  if (JSON.stringify(c) !== JSON.stringify(old)) {
    const x = bySku(s, c.sku); Object.assign(x, { name: c.name, series: c.series, category: category(c), status: c.status }); if (c.status !== old.status) x.active = c.status === 'active' ? 1 : 0;
    Object.assign(old, c, { updated_at: now() }); s.dirty = true;
  }
  return old;
};
on('manager', 'POST', '/admin/cards', ({ s, b }) => ({ card: cardView(createCard(s, b)) }));
on('manager', 'PATCH', '/admin/cards/:id', ({ s, p, b }) => ({ ok: true, card: cardView(editCard(s, p.id, b)) }));
on('manager', 'POST', '/admin/publish', () => fail(501, 'В демо сайт не публикуется'));

/* ---------- Excel: общий с сервером код из src/excel.mjs, загружается при первом обращении ---------- */
const crc32 = b => { let c = -1; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 && 0xedb88320); } return ~c >>> 0; };
// Сжатие в браузере только асинхронное, поэтому готовим куски заранее. null: распакованное больше предела, как в server/xlsx.mjs
const flate = async (Kind, data, left = Infinity) => {
  const r = new Blob([data]).stream().pipeThrough(new Kind('deflate-raw')).getReader(), out = [];
  try { for (let x; !(x = await r.read()).done;) { out.push(x.value); if ((left -= x.value.length) < 0) { r.cancel().catch(() => {}); return null; } } } catch {}   // порчу заметит проверка crc32
  return new Uint8Array(await new Blob(out).arrayBuffer());
};
let template; const once = f => { let p; return () => p ??= f().catch(() => { p = null; fail(503, 'Не удалось загрузить данные демо. Проверьте интернет и повторите.'); }); };
const loadExcel = once(() => new Promise((ok, no) => { const el = document.createElement('script'); el.src = `${document.body.dataset.assets}assets/excel.js?${window.DT.shop.v}`; el.onload = ok; el.onerror = no; document.head.append(el); }));
const loadTemplate = once(async () => { const r = await fetch(`${document.body.dataset.assets}data/DuoTEC_Data_Standard_2026.xlsx?${window.DT.shop.v}`); if (!r.ok) throw new Error(r.status); template = new Uint8Array(await r.arrayBuffer()); });
const openExcel = async (...books) => {
  await loadExcel(); await loadTemplate();
  const parts = [], E = window.DTExcel({ crc32, alloc: n => new Uint8Array(n), deflate: d => parts.find(p => p.from === d).to, inflate: raw => parts.find(p => p.from.buffer === raw.buffer && p.from.byteOffset === raw.byteOffset && p.from.length === raw.length).to });
  let left = 64 << 20;   // на всю книгу, чтобы вкладке хватило памяти
  for (const b of [template, ...books]) { let l = []; try { l = E.unzip(b).packed(); } catch {} for (const from of l) { const to = await flate(DecompressionStream, from, Math.min(left, 8 << 20)); left -= to?.length || 0; parts.push({ from, to }); } }   // негодный файл объяснит importCards
  return { E, pack: async t => { for (const from of t.files.values()) parts.push({ from, to: await flate(CompressionStream, from) }); return new Blob([t.save()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); } };
};
// Пока шло ожидание, данные мог поменять соседний запрос: читаем их заново и дальше не ждём
on('manager', 'GET', '/admin/cards.xlsx', async () => { const { E, pack } = await openExcel(), s = stored(); return pack(E.exportBook(template, k => listOf(s, k))); });
on('manager', 'POST', '/admin/cards/import', async ({ raw, q }) => {
  const { E } = await openExcel(raw), s = stored(), dry = q.get('dry') === '1';
  return E.importCards(raw, { dry, fail, list: k => listOf(s, k), names: s.rows, template: () => template, save: (todo, fresh) => { for (const [id, p] of todo) editCard(s, id, p); const added = fresh.map(f => createCard(s, f)); if (!dry) save(s); return added; } });
});

const handle = async (method, path, body, token) => {
  try {
    const url = new URL(path, 'http://x'), bin = typeof body?.arrayBuffer === 'function', raw = bin && body.size <= 10 << 20 ? new Uint8Array(await body.arrayBuffer()) : new Uint8Array();
    let r, m; for (const x of R) if (x.method === method && (m = x.re.exec(url.pathname))) { r = x; break; }
    if (!r) fail(404, 'Нет такого адреса');
    await ready(); // дальше без ожиданий, чтобы соседний запрос не вклинился между чтением и записью
    const s = cur = stored(), ses = token && s.sessions.find(x => x.token === token && x.expires_at > now()), user = ses ? byId(s.users, ses.user_id) : null, company = user?.company_id ? byId(s.companies, user.company_id) : null;
    if (r.role !== 'any' && !user) fail(401, 'Войдите в кабинет');
    if (r.role === 'client' && !company) fail(403, 'Это раздел клиента');
    if (r.role === 'manager' && user.email !== MANAGER) fail(403, 'Раздел доступен менеджерам');
    if (bin && body.size > 10 << 20) fail(413, 'Файл или запрос слишком большой');
    // Как по сети: undefined исчезает, объекты копируются
    const b = body && !bin ? JSON.parse(JSON.stringify(body)) : {}; if (!isObj(b)) fail(400, 'Неверный JSON');
    let p; try { p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])); } catch { fail(400, 'Неверный адрес'); }
    const data = r.fn({ s, p, b, raw, q: url.searchParams, user, company, token });
    if (data instanceof Promise) return { status: 200, data: await data };   // Excel: сохраняет сам
    fillOnec(); if (method !== 'GET') save(s);
    return { status: 200, data };
  } catch (e) {
    if (e instanceof Fail) return { status: e.status, data: { error: e.message, ...e.extra } };
    console.error(e); return { status: 500, data: { error: 'Ошибка сервера. Попробуйте ещё раз.' } };
  }
};

/* ---------- «Что посмотреть»: короткий маршрут, каждый шаг сам входит под нужной ролью ---------- */
const CLIENT = 'client@demo.ru', STEPS = [['Как клиент', CLIENT, [
  ['account/#home', 'Обзор кабинета', 'Живой ход заказов, суммы по месяцам, своё оборудование'],
  ['catalog/', 'Каталог со своими ценами', 'Цены интегратора в карточках, кнопка «В заказ»'],
  ['compare/', 'Сравнение моделей', 'В таблице та же личная цена'],
  ['account/#cart', 'Корзина и быстрый заказ', 'Вставьте список моделей текстом, добавьте подходящие датчики и отправьте заказ'],
  ['account/#orders', 'Мои заказы', 'Статусы, счёт в PDF, трек-номер, повтор заказа']]],
['Как менеджер', MANAGER, [
  ['manager/#home', 'Обзор', 'Что ждёт менеджера, воронка и суммы заказов'],
  ['manager/#companies/3', 'Новая компания', 'Проверьте заявку и назначьте уровень цен'],
  ['manager/#orders/7', 'Новый заказ', 'Укажите цену на АСН и прикрепите любой PDF как счёт'],
  ['manager/#products', 'Цены', 'Формулы «Дилер = РРЦ − 25%» и изменение на процент'],
  ['manager/#cards', 'Карточки товаров', 'Параметры, статус с заменой, загрузка и выгрузка Excel'],
  ['manager/#log', 'Отправки', 'Письма, Telegram и данные для 1С после каждого действия']]]];
let dlg;
const guide = () => {
  if (!dlg) {
    dlg = Object.assign(document.createElement('dialog'), { className: 'ask dg' }); dlg.setAttribute('aria-labelledby', 'dg-h');
    dlg.innerHTML = `<div class="ask-h"><h2 id="dg-h">Что посмотреть в демо</h2><button class="btn txt sm" type="button" data-x>Закрыть</button></div><p>Нажмите на шаг: вход под нужной ролью произойдёт сам.</p>${STEPS.map(([who, login, l]) => `<h3>${who}</h3><ul>${l.map(([to, t, d]) => `<li><button type="button" data-login="${login}" data-to="${to}"><b>${t}</b><span>${d}</span></button></li>`).join('')}</ul>`).join('')}<p class="f-msg" role="status"></p><button class="btn sm" type="button" data-reset>Начать демо заново</button>`;
    document.body.append(dlg);
    dlg.onclick = e => {
      const b = e.target.closest('button'); if (e.target === dlg || b && 'x' in b.dataset) return dlg.close(); if (!b) return;
      if ('reset' in b.dataset) { window.DTDemo.reset(); return location.reload(); }
      window.DTShop.enter(b.dataset.login, b.dataset.to).catch(x => { dlg.querySelector('.f-msg').textContent = x.message; });
    };
  }
  dlg.showModal();
};

window.DTDemo = {
  handle, guide, hint: HINT, log: () => stored()?.log || [],
  accounts: [['client@demo.ru', 'Интегратор: свои цены, заказы и счёт. Можно войти по телефону +7 000 000-00-01'], ['partner@demo.ru', 'Партнёр: скидка 25 % и спеццена, реквизиты не заполнены'], ['new@demo.ru', 'Новая компания: на проверке, цены скрыты'], [MANAGER, 'Менеджер: компании, заказы, цены, карточки']],
  requisites: sample,   // requisites(инн): выдуманные реквизиты, которые проходят проверку
  // Начальное состояние: вместе с заказами уходят вход и корзина, после вызова страницу нужно перезагрузить
  reset() { mem = null; files.clear(); drop(NS); },
};
})();
