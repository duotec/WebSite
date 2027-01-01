import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import * as check from './checks.mjs';
import { hide } from './config.mjs';
import { registerCards } from './cards.mjs';
import { access, upload } from './content.mjs';
import { commerceml } from './commerceml.mjs';
import { invoice as pdf } from './invoice.mjs';
import { STATUS, orderExport, orderView } from './orders.mjs';
import { ROUND, TIERS, TIER_NAMES, badPercent, effective, percentOf, priceFor } from './prices.mjs';
import { registerNotices } from './notices.mjs';
import { registerNews } from './news.mjs';
import { settings } from './settings.mjs';
import { staff } from './staff.mjs';

const EDO_OPS = ['Диадок', 'Saby (СБИС)', 'Такском', 'Калуга Астрал', 'Другой']; // такой же список в src/account.js и src/shop-demo.js
const EDO_ID = /^[\w.@-]{3,100}$/, edoCheck = (b, str, fail) => {
  const operator = str(b.operator, 40), id = str(b.id, 100).replace(/\s/g, ''), e = {};
  if (operator ? !EDO_OPS.includes(operator) : id) e.operator = 'Выберите оператора'; if (id && !EDO_ID.test(id)) e.id = 'Только латинские буквы, цифры, дефис и точка, от 3 знаков';
  if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e }); return { operator, id };
};
const REQ = ['kpp', 'ogrn', 'legal_address', 'bank', 'bik', 'account', 'corr_account'];
const DAY = 864e5, FONT = ['regular', 'bold'].map(f => readFileSync(new URL(`./invoice-${f}.ttf`, import.meta.url)));
const moscow = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date()); // ГГГГ-ММ-ДД

class Fail extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const fail = (...a) => { throw new Fail(...a); };
const sha = s => createHash('sha256').update(s).digest('hex');
const same = (a, b) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
const now = () => new Date().toISOString(), later = ms => new Date(Date.now() + ms).toISOString();
const str = (v, max = 200) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
// Многострочное поле: переносы строк остаются
const text = (v, max) => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
// Адрес для ограничений: у IPv6 одному клиенту принадлежит вся сеть /64
const net = ip => {
  ip = ip.replace(/^::ffff:(?=\d+\.)/, ''); if (!ip.includes(':')) return ip;
  const [a, b] = ip.split('::').map(x => x ? x.split(':') : []);
  return (b ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a).slice(0, 4).join(':');
};
const rub = k => k === null ? 'цена уточняется' : new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2 }).format(k / 100).replace(/[\u00a0\u202f]/g, ' ') + ' ₽';

export function createApp({ db, cfg, box }) {
  const get = (q, ...a) => db.prepare(q).get(...a), all = (q, ...a) => db.prepare(q).all(...a), run = (q, ...a) => db.prepare(q).run(...a);
  const conf = settings({ db, cfg, fail, now });

  /* ---------- ограничение частоты ---------- */
  const hits = new Map();
  const over = (key, max, ms) => {
    const t = Date.now(), h = hits.get(key);
    if (!h || h.until < t) { hits.set(key, { n: 1, until: t + ms }); return false; }
    return ++h.n > max;
  };
  const limit = (...a) => { if (over(...a)) fail(429, 'Слишком много попыток. Подождите немного и повторите.'); };

  /* ---------- уведомления ---------- */
  const mail = (to, subject, text, expires) => box.add('mail', { to, subject: `DuoTEC: ${subject}`, text: `${text}\n\nDuoTEC\n${cfg.siteUrl}` }, null, expires);
  // В Telegram не отправляем ФИО, телефон и почту: это персональные данные на зарубежном сервере
  const tgName = c => c.inn.length === 12 ? `ИП, компания № ${c.id}` : c.name;
  const toManager = (subject, text, tg) => { mail(cfg.notifyEmail, subject, text); box.add('telegram', { text: tg }); };
  const adminUrl = `${cfg.siteUrl}manager/`, accountUrl = `${cfg.siteUrl}account/`;
  const team = staff({ db, cfg, get, all, run, fail, str, now, mail, adminUrl });
  const emails = id => all('SELECT email FROM users WHERE company_id = ? ORDER BY id', id).map(u => u.email);
  const mailOpen = (to, c, tier) => to.forEach(x => mail(x, 'доступ к ценам открыт', `Компания ${c.name} проверена. Ваш уровень цен: ${TIER_NAMES[tier]}.\nКаталог с вашими ценами: ${cfg.siteUrl}catalog/`));

  /* ---------- вход ---------- */
  const checkWc = id => box.add('webconf', { check: true }, id);
  // Код 6 цифр, 5 попыток. Не больше 30 кодов в сутки на адрес: подобрать нереально. Предел на адрес с одного IP ниже,
  // чтобы посторонний не занял весь запас и не закрыл владельцу вход
  const limitCode = (login, ip) => { limit(`code ${login} ${ip}`, 5, 3600e3); limit('codeh ' + login, 10, 3600e3); limit('coded ' + login, 30, DAY); };
  // Войти можно по почте или телефону. Код всегда уходит на почту; номер подходит, если он в базе у одного человека
  const loginOf = b => { const s = str(b.login).toLowerCase(); return s.includes('@') ? check.email(s) ? s : '' : /^[\d\s()+.-]+$/.test(s) && check.phone(s) ? check.phoneKey(s) : ''; };
  const emailOf = login => {
    if (login.includes('@')) return login;
    const u = all("SELECT u.email, u.phone FROM users u JOIN companies c ON c.id = u.company_id WHERE c.status <> 'unverified'").filter(u => check.phoneKey(u.phone) === login);
    return u.length === 1 ? u[0].email : '';
  };
  const sendCode = email => db.tx(() => {
    // Общий предел писем на почту молчит: ошибка подсказала бы, что телефон и почта принадлежат одному человеку
    if (!email || over('sendh ' + email, 10, 3600e3) || over('sendd ' + email, 30, DAY)) return;
    const person = team.of(email); if (person) run('INSERT INTO users (email, name) VALUES (?,?) ON CONFLICT(email) DO NOTHING', email, person.name);
    if (!get('SELECT 1 FROM users WHERE email = ?', email)) return;
    const code = String(randomInt(0, 1e6)).padStart(6, '0'), till = later(10 * 60e3);
    run('INSERT INTO codes (email, hash, tries, expires_at) VALUES (?,?,0,?) ON CONFLICT(email) DO UPDATE SET hash = excluded.hash, tries = 0, expires_at = excluded.expires_at', email, sha(email + code), till);
    run("DELETE FROM outbox WHERE expires_at IS NOT NULL AND payload ->> 'to' = ?", email);
    mail(email, `код для входа ${code}`, `Код для входа: ${code}\nОн действует 10 минут. Если вы не запрашивали вход, просто удалите это письмо.`, till);
  });
  const auth = req => {
    const m = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization || '');
    return m && get('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires_at > ?', sha(m[1]), now());
  };

  /* ---------- цены ---------- */
  const rules = () => all('SELECT * FROM price_rules ORDER BY category, tier');
  const fixedOf = id => new Map(all('SELECT sku, price FROM company_prices WHERE company_id = ?', id).map(x => [x.sku, x.price]));

  /* ---------- вид данных наружу ---------- */
  // Клиенту не говорим, что такой ИНН уже есть: иначе по чужому ИНН можно узнать, кто у нас покупает
  const companyView = c => ({ id: c.id, inn: c.inn, name: c.name, city: c.city, status: c.status, webconf_id: c.webconf_id, webconf_state: c.webconf_state === 'duplicate' ? 'pending' : c.webconf_state, ...(c.status === 'approved' ? { tier: c.tier, tier_name: TIER_NAMES[c.tier] } : {}), edo: { operator: c.edo_operator || '', id: c.edo_id || '' }, requisites: Object.fromEntries(REQ.map(k => [k, c[k] || ''])), requisites_ok: !Object.keys(check.requisites(c, c.inn)).length });
  // Метка изменения строго растёт: 1С по ней забирает новые заказы и не должна пропустить два в одну миллисекунду
  let last = Date.parse(get('SELECT max(updated_at) t FROM orders').t) || 0; const stamp = () => new Date(last = Math.max(Date.now(), last + 1)).toISOString();
  const toOnec = (event, id) => box.add('onec', { event, order_id: id });
  // 1С уже знает о своей правке: если остальное она забрала раньше, второй раз этот заказ не отдаём
  const fromOnec = (o, actor) => { if (actor === '1С') run('UPDATE orders SET cml_sent = updated_at WHERE id = ? AND cml_sent >= ?', o.id, o.updated_at); };
  const mailBuyer = (o, subject, body) => { const u = get('SELECT email FROM users WHERE id = ?', o.user_id); if (u) mail(u.email, `заказ ${o.number}: ${subject}`, body); };
  const trackText = t => `Доставка: ${t.carrier}, номер отправления ${t.number}.${t.url ? `\nОтследить: ${t.url}` : ''}`;
  const setStatus = (o, status, actor) => {
    if (typeof status !== 'string' || !Object.hasOwn(STATUS, status)) fail(422, 'Неизвестный статус');
    if (o.status === status) return;
    if (status === 'invoiced' && !o.invoice_file) fail(409, 'Сначала прикрепите PDF счёта');
    run('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', status, stamp(), o.id);
    run('INSERT INTO order_events (order_id, status, actor, at) VALUES (?,?,?,?)', o.id, status, actor, now());
    if (status === 'paid') run("UPDATE orders SET payment_status = 'paid' WHERE id = ?", o.id);
    const track = status === 'shipped' && JSON.parse(o.tracking);
    mailBuyer(o, STATUS[status].toLowerCase(), `Статус заказа ${o.number}: ${STATUS[status]}.\n${track ? trackText(track) + '\n' : ''}${status === 'invoiced' ? 'Счёт можно скачать в личном кабинете' : 'Подробности в личном кабинете'}: ${accountUrl}`);
    if (actor !== '1С') toOnec('order.status', o.id); else fromOnec(o, actor);
  };
  // source: manager, 1c или auto. rev: updated_at заказа, по которому собран счёт
  const saveInvoice = async (o, pdf, number, source, actor = source === '1c' ? '1С' : 'Менеджер', rev) => {
    if (pdf.length < 5 || pdf.subarray(0, 5).toString('latin1') !== '%PDF-') fail(422, 'Нужен файл счёта в формате PDF');
    const file = randomBytes(16).toString('hex') + '.pdf';
    await writeFile(join(cfg.dataDir, 'invoices', file), pdf, { flag: 'wx', flush: true });
    db.tx(() => {
      o = get('SELECT * FROM orders WHERE id = ?', o.id); // пока писали файл, заказ мог измениться
      if (o.status === 'cancelled') fail(409, 'Заказ отменён');
      if (rev && o.updated_at !== rev) fail(409, 'Заказ только что изменился. Создайте счёт ещё раз');
      if (o.edo_state) { run('UPDATE orders SET edo_state = NULL WHERE id = ?', o.id); run("DELETE FROM outbox WHERE kind = 'edo' AND payload ->> 'order_id' = ?", o.id); } // в ЭДО уходил прежний файл
      run('UPDATE orders SET invoice_file = ?, invoice_number = ?, invoice_source = ?, invoice_at = ?, updated_at = ? WHERE id = ?', file, str(number, 60) || null, source, now(), stamp(), o.id); if (source === '1c') fromOnec(o, '1С');
      if (['new', 'processing'].includes(o.status)) setStatus({ ...o, invoice_file: file }, 'invoiced', actor);
      else mailBuyer(o, 'счёт обновлён', `Мы обновили счёт к заказу ${o.number}. Скачать: ${accountUrl}`);
    }); // прежний файл уберёт clean
  };
  /* ---------- счёт в PDF ---------- */
  // Свой номер заказ получает один раз и держит его при повторах. Год внутри номера: счётчик каждый год начинается с 1
  const numberFor = (o, given) => db.tx(() => {
    const busy = n => get('SELECT 1 FROM invoice_numbers WHERE number = ? AND order_id <> ? UNION SELECT 1 FROM orders WHERE invoice_number = ? AND id <> ?', n, o.id, n, o.id);
    if (given) { if (busy(given)) fail(409, `Номер ${given} уже у другого заказа`); run('INSERT INTO invoice_numbers (number, order_id) VALUES (?,?) ON CONFLICT(order_id) DO UPDATE SET number = excluded.number', given, o.id); return given; }
    const own = get('SELECT number FROM invoice_numbers WHERE order_id = ?', o.id); if (own) return own.number;
    const year = +moscow().slice(0, 4); let n; do n = `${cfg.seller.prefix || ''}${year % 100}-${String(get('INSERT INTO invoice_seq (year, last) VALUES (?, 1) ON CONFLICT(year) DO UPDATE SET last = last + 1 RETURNING last', year).last).padStart(4, '0')}`; while (busy(n));
    run('INSERT INTO invoice_numbers (number, order_id) VALUES (?,?)', n, o.id); return n;
  });
  const making = new Set();
  const issue = async (id, given, actor) => {
    if (making.has(id)) fail(409, 'Счёт уже создаётся'); making.add(id);
    try {
      const o = get('SELECT * FROM orders WHERE id = ?', id), v = orderView(db, o, { admin: true });
      if (o.status === 'cancelled') fail(409, 'Заказ отменён');
      const miss = pdf.missing(cfg.seller); if (miss.length) fail(409, `Заполните данные продавца: ${miss.map(x => x[1]).join(', ')}`, { need: 'seller' });
      if (v.total === null) fail(409, 'Сначала укажите цену у каждого товара', { need: 'prices' });
      if (!Number.isSafeInteger(v.total)) fail(422, 'Слишком большая сумма заказа');
      const number = numberFor(o, given), file = pdf.makeInvoice({ seller: cfg.seller, buyer: v.buyer, order: v, number, date: moscow(), font: FONT[0], fontBold: FONT[1], deflate: deflateSync });
      await saveInvoice(o, Buffer.from(file), number, 'auto', actor, o.updated_at); return number;
    } finally { making.delete(id); }
  };
  // Общее для панели и 1С: номер документа, доставка, оплата, статус. changed: до этого уже поменяли цены
  const editOrder = (o, b, actor, changed = false) => {
    const set = (k, v) => { run(`UPDATE orders SET ${k} = ? WHERE id = ?`, v, o.id); changed = true; };
    if (b.external_id !== undefined) { if (b.external_id !== null && typeof b.external_id !== 'string') fail(422, 'Номер документа должен быть строкой'); const v = str(b.external_id, 100) || null; if (v !== o.external_id) set('external_id', v); }
    if (b.tracking !== undefined) {
      const t = b.tracking && { carrier: str(b.tracking.carrier, 60), number: str(b.tracking.number, 60), url: str(b.tracking.url, 500) || null };
      if (b.tracking !== null && !(t.carrier && t.number)) fail(422, 'Укажите перевозчика и номер отправления');
      if (t?.url && !/^https?:\/\/[^\s"<>]+$/i.test(t.url)) fail(422, 'Ссылка должна начинаться с https://');
      if (JSON.stringify(t) !== o.tracking) { set('tracking', JSON.stringify(t)); if (t && !(b.status === 'shipped' && o.status !== 'shipped')) mailBuyer(o, 'номер отправления', `Заказ ${o.number}. ${trackText(t)}`); }
    }
    // Оплата отдельно от статуса: например, товар отгружен с отсрочкой. Статус «Оплачен» отметит её сам
    if (b.payment_status != null) {
      if (!['unpaid', 'paid'].includes(b.payment_status)) fail(422, 'Неизвестное состояние оплаты');
      if (b.payment_status !== o.payment_status && b.status !== 'paid') { set('payment_status', b.payment_status); if (b.payment_status === 'paid') run("INSERT INTO order_events (order_id, status, actor, at) VALUES (?, 'paid', ?, ?)", o.id, actor, now()); }
    }
    if (changed) { run('UPDATE orders SET updated_at = ? WHERE id = ?', stamp(), o.id); if (actor !== '1С') toOnec('order.updated', o.id); else fromOnec(o, actor); }
    if (b.status != null) setStatus(get('SELECT * FROM orders WHERE id = ?', o.id), b.status, actor);
  };
  const kop = v => { if (v === null || v === '') return null; if (!Number.isSafeInteger(v) || v <= 0 || v > 1e11) fail(422, 'Проверьте цену: она должна быть больше нуля'); return v; };
  const rubToKop = v => { if (v === null) return null; if (typeof v !== 'number' || !Number.isFinite(v)) fail(422, 'Цена должна быть числом'); return kop(Math.round(v * 100)); };
  // Изменения товаров применяются набором: [[товар, поля]]. Поэтому два товара могут обменяться ID 1С в одном запросе.
  // Возвращает изменения своих цен; dry только считает их
  const updateProducts = (list, dry = false) => db.tx(() => {
    const was = new Map(all('SELECT * FROM products').map(p => [p.sku, p])), next = new Map();
    for (const [p, b] of list) {
      const n = next.get(p.sku) || { ...p }; next.set(p.sku, n);
      for (const t of TIERS) if (`price_${t}` in b) n[`price_${t}`] = kop(b[`price_${t}`]);
      if ('external_1c_id' in b) { if (b.external_1c_id !== null && typeof b.external_1c_id !== 'string') fail(422, 'ID 1С должен быть строкой'); n.external_1c_id = str(b.external_1c_id, 60) || null; }
      if ('active' in b) n.active = b.active ? 1 : 0;
    }
    const ids = new Set(); for (const p of was.values()) { const id = (next.get(p.sku) || p).external_1c_id; if (id && ids.has(id)) fail(409, `ID 1С ${id} указан у двух товаров`); ids.add(id); }
    if (!dry) {
      for (const sku of next.keys()) run('UPDATE products SET external_1c_id = NULL WHERE sku = ?', sku);
      for (const n of next.values()) run(`UPDATE products SET ${TIERS.map(t => `price_${t} = ?`).join(', ')}, external_1c_id = ?, active = ? WHERE sku = ?`, ...TIERS.map(t => n[`price_${t}`]), n.external_1c_id, n.active, n.sku);
    }
    return [...next.values()].flatMap(n => TIERS.map(t => ({ sku: n.sku, name: n.name, tier: t, from: was.get(n.sku)[`price_${t}`], to: n[`price_${t}`] })).filter(c => c.from !== c.to));
  });
  const productOf = sku => get('SELECT * FROM products WHERE sku = ?', sku);

  /* ---------- маршруты ---------- */
  // Кому открыт адрес: any, user, client, api, exchange; team: любой сотрудник; остальное это права из content.mjs, «a|b»: хватит одного
  const R = [];
  const on = (role, method, path, fn) => R.push({ role, method, re: new RegExp('^/api' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

  on('any', 'GET', '/health', () => { get('SELECT 1'); return { ok: true }; });

  on('any', 'GET', '/inn/:inn', async ({ p, ip }) => {
    limit('inn ' + ip, 20, 3600e3);
    if (!check.inn(p.inn)) fail(422, 'Проверьте ИНН: контрольные цифры не сходятся');
    if (!cfg.dadataToken) return { found: false };
    try {
      const d = await box.party(p.inn); if (!d) return { found: false };
      const a = d.data.address?.data;
      return { found: true, name: d.value, city: a?.city || a?.settlement || a?.region_with_type || '', closed: ['LIQUIDATED', 'LIQUIDATING', 'BANKRUPT'].includes(d.data.state?.status), kpp: d.data.kpp || '', ogrn: d.data.ogrn || '', legal_address: d.data.address?.unrestricted_value || d.data.address?.value || '' };
    } catch (e) { console.error('[dadata]', hide(e.message, cfg)); return { found: false }; }
  });

  on('any', 'POST', '/register', ({ b, ip }) => {
    const email = str(b.email).toLowerCase(), v = { inn: str(b.inn).replace(/\s/g, ''), name: str(b.company), city: str(b.city, 100), person: str(b.name, 120), phone: str(b.phone, 40), wc: str(b.webconf_id, 60) }, e = {};
    if (!check.inn(v.inn)) e.inn = 'Проверьте ИНН: контрольные цифры не сходятся';
    if (!v.name) e.company = 'Заполните это поле'; if (!v.city) e.city = 'Заполните это поле'; if (!v.person) e.name = 'Заполните это поле';
    if (!check.phone(v.phone)) e.phone = 'Укажите телефон с кодом, 7–15 цифр'; if (!check.email(email)) e.email = 'Проверьте адрес, например name@company.ru';
    if (b.consent !== true) e.consent = 'Нужно согласие на обработку данных';
    if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
    limit('reg ' + ip, 10, 3600e3); limitCode(email, ip);
    db.tx(() => {
      const u = get('SELECT u.id, u.company_id, c.status FROM users u LEFT JOIN companies c ON c.id = u.company_id WHERE u.email = ?', email);
      // Почта уже подтверждена: ответ тот же, но придёт код входа, а данные компании не меняются
      if (team.of(email) || u && u.status !== 'unverified') return;
      if (u) run('DELETE FROM companies WHERE id = ?', u.company_id);
      const id = run("INSERT INTO companies (inn, name, city, webconf_id, webconf_state, consent_at, created_at) VALUES (?,?,?,?,?,?,?)", v.inn, v.name, v.city, v.wc || null, v.wc ? 'claimed' : 'pending', now(), now()).lastInsertRowid;
      run('INSERT INTO users (company_id, email, name, phone) VALUES (?,?,?,?)', id, email, v.person, v.phone);
    });
    sendCode(email);
    return { ok: true };
  });

  on('any', 'POST', '/login', ({ b, ip }) => {
    const login = loginOf(b), msg = 'Укажите почту или телефон из регистрации';
    if (!login) fail(422, msg, { fields: { login: msg } });
    limit('login ' + ip, 20, 3600e3); limitCode(login, ip);
    // Код готовим после ответа: иначе по времени ответа видно, есть ли такой адрес в базе
    setImmediate(() => { try { sendCode(emailOf(login)); } catch (e) { console.error(e); } });
    return { ok: true };
  });

  on('any', 'POST', '/code', ({ b, ip }) => {
    limit('try ' + ip, 40, 3600e3);
    const email = emailOf(loginOf(b)), c = get('SELECT * FROM codes WHERE email = ? AND expires_at > ?', email, now());
    // Ответ один на все случаи: по нему нельзя узнать, есть ли такой адрес в базе
    const no = () => fail(401, 'Код неверный или устарел. Проверьте его или запросите новый.');
    // Пустая строка пишется, чтобы отказ без кода занимал столько же времени, сколько неверный код
    if (!c || c.tries >= 5) { run("INSERT INTO codes (email, hash, tries, expires_at) VALUES ('', '', 1, '') ON CONFLICT(email) DO UPDATE SET tries = tries + 1"); no(); }
    run('UPDATE codes SET tries = tries + 1 WHERE email = ?', email);
    if (!same(c.hash, sha(email + str(b.code).replace(/\s/g, '')))) no();
    const u = get('SELECT * FROM users WHERE email = ?', email); if (!u) no();
    const token = randomBytes(32).toString('base64url');
    db.tx(() => {
      run('DELETE FROM codes WHERE email = ?', email);
      run('INSERT INTO sessions (hash, user_id, expires_at) VALUES (?,?,?)', sha(token), u.id, later(team.of(email) ? 7 * DAY : 30 * DAY)); run('UPDATE users SET last_at = ? WHERE id = ?', now(), u.id);
      const c = u.company_id && get("SELECT * FROM companies WHERE id = ? AND status = 'unverified'", u.company_id); if (!c) return;
      const dup = get("SELECT id FROM companies WHERE inn = ? AND id <> ? AND status <> 'unverified'", c.inn, c.id);
      run("UPDATE companies SET status = 'pending', webconf_state = CASE WHEN webconf_id IS NULL AND ? THEN 'duplicate' ELSE webconf_state END WHERE id = ?", dup ? 1 : 0, c.id);
      if (c.webconf_id) checkWc(c.id); else if (!dup) box.add('webconf', {}, c.id);
      toManager(`новая регистрация, ${c.name}`, `Компания: ${c.name}\nИНН: ${c.inn}${dup ? ` (уже есть у компании № ${dup.id})` : ''}\nГород: ${c.city}\nКонтакт: ${u.name}, ${u.phone}, ${u.email}\nID WebConfigurator: ${c.webconf_id || (dup ? 'не создан, ИНН повторяется' : 'создаётся автоматически')}\n\nПроверить и назначить уровень цен: ${adminUrl}#companies`, `Новая регистрация: ${tgName(c)}, ${c.city}${dup ? '. ИНН уже есть в базе' : ''}\n${adminUrl}#companies`);
    });
    return { token };
  });

  on('user', 'POST', '/logout', ({ req }) => { run('DELETE FROM sessions WHERE hash = ?', sha(req.headers.authorization.slice(7))); return { ok: true }; });

  // Каталог открыт всем, цены только проверенным компаниям
  on('any', 'GET', '/catalog', ({ user, company }) => {
    const ok = company?.status === 'approved', fixed = ok && fixedOf(company.id), rs = ok && rules();
    return { access: team.of(user?.email) ? 'manager' : !company ? 'guest' : company.status, items: all('SELECT * FROM products WHERE active = 1 ORDER BY rowid').map(p => ({ sku: p.sku, slug: p.slug, kind: p.kind, name: p.name, ...(ok ? { price: priceFor(company, p, rs, fixed) } : {}) })) };
  });

  on('client', 'GET', '/me', ({ user, company }) => ({ user: { name: user.name, phone: user.phone, email: user.email }, company: companyView(company) }));
  on('client', 'PATCH', '/me', ({ user, company, b }) => {
    const name = str(b.name, 120), phone = str(b.phone, 40), wc = str(b.webconf_id, 60), e = {};
    if (!name) e.name = 'Заполните это поле'; if (!check.phone(phone)) e.phone = 'Укажите телефон с кодом, 7–15 цифр';
    if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
    run('UPDATE users SET name = ?, phone = ? WHERE id = ?', name, phone, user.id);
    // Указать ID можно, пока он не привязан; дальше меняет менеджер
    if (wc && !company.webconf_id) { run("UPDATE companies SET webconf_id = ?, webconf_state = 'claimed' WHERE id = ?", wc, company.id); checkWc(company.id); }
    return { ok: true };
  });
  on('client', 'PUT', '/me/requisites', ({ company, b }) => {
    const r = Object.fromEntries(REQ.map(k => [k, str(b[k], 300)])); if (company.inn.length === 12) r.kpp = '';
    const e = check.requisites(r, company.inn); if (Object.keys(e).length) fail(422, 'Проверьте реквизиты', { fields: e });
    run(`UPDATE companies SET ${REQ.map(k => k + ' = ?').join(', ')} WHERE id = ?`, ...REQ.map(k => r[k]), company.id);
    return { ok: true };
  });

  on('client', 'PUT', '/me/edo', ({ company, b }) => { const v = edoCheck(b, str, fail); run('UPDATE companies SET edo_operator = ?, edo_id = ? WHERE id = ?', v.operator || null, v.id || null, company.id); return { ok: true }; });
  /* Почта это вход в кабинет: новую подтверждают кодом. Занята ли она, в ответе не говорим, об этом узнает только её владелец */
  const taken = email => !!team.of(email) || !!get('SELECT 1 FROM users WHERE email = ?', email), changeKey = (user, email) => `смена ${user.id} ${email}`;
  const newEmail = (user, b) => { const email = str(b.email).toLowerCase(), bad = !check.email(email) ? 'Проверьте адрес, например name@company.ru' : email === user.email ? 'Это ваша нынешняя почта' : ''; if (bad) fail(422, bad, { fields: { email: bad } }); return email; };
  on('client', 'POST', '/me/email', ({ user, b, ip }) => {
    const email = newEmail(user, b); limit('change ' + user.id, 5, 3600e3); limitCode(email, ip);
    if (over('sendh ' + email, 10, 3600e3) || over('sendd ' + email, 30, DAY)) return { ok: true };
    if (taken(email)) { mail(email, 'почта уже используется', 'Эту почту хотели указать в другом кабинете магазина DuoTEC. Она уже занята, поэтому ничего не изменилось. Если это были не вы, просто удалите письмо.'); return { ok: true }; }
    const code = String(randomInt(0, 1e6)).padStart(6, '0'), till = later(10 * 60e3), key = changeKey(user, email);
    db.tx(() => {
      run('DELETE FROM codes WHERE email LIKE ?', `смена ${user.id} %`); run('INSERT INTO codes (email, hash, tries, expires_at) VALUES (?,?,0,?)', key, sha(key + code), till);
      mail(email, `код для смены почты ${code}`, `Код для смены почты: ${code}\nОн действует 10 минут. Если вы не меняли почту в кабинете DuoTEC, просто удалите это письмо.`, till);
    });
    return { ok: true };
  });
  on('client', 'POST', '/me/email/code', ({ user, b, ip, req }) => {
    const email = newEmail(user, b), key = changeKey(user, email), bad = 'Код неверный или устарел. Проверьте его или запросите новый.', no = () => fail(422, bad, { fields: { code: bad } }); limit('try ' + ip, 40, 3600e3);
    const c = get('SELECT * FROM codes WHERE email = ? AND expires_at > ?', key, now()); if (!c || c.tries >= 5) no();
    run('UPDATE codes SET tries = tries + 1 WHERE email = ?', key); if (!same(c.hash, sha(key + str(b.code).replace(/\s/g, '')))) no();
    if (taken(email)) no();
    db.tx(() => {
      run('DELETE FROM codes WHERE email IN (?, ?)', key, user.email); run('UPDATE users SET email = ? WHERE id = ?', email, user.id);
      run('DELETE FROM sessions WHERE user_id = ? AND hash <> ?', user.id, sha(req.headers.authorization.slice(7)));
      mail(user.email, 'почта для входа изменена', `Теперь вход в кабинет магазина и письма о заказах идут на ${email}. Если это сделали не вы, сразу напишите нам: ${cfg.notifyEmail}`);
    });
    return { ok: true };
  });

  // Цены в заказах, как и в каталоге, видит только проверенная компания
  const myOrder = (o, c) => orderView(db, o, { prices: c.status === 'approved' });
  on('client', 'GET', '/orders', ({ company }) => ({ orders: all('SELECT * FROM orders WHERE company_id = ? ORDER BY id DESC', company.id).map(o => myOrder(o, company)) }));
  on('client', 'POST', '/orders', async ({ user, company, b }) => {
    const key = str(b.key, 60); if (key.length < 16) fail(422, 'Нет ключа запроса');
    const old = get('SELECT * FROM orders WHERE company_id = ? AND request_key = ?', company.id, key); if (old) return { order: myOrder(old, company) };
    if (company.status !== 'approved') fail(403, 'Заказ можно оформить после проверки компании менеджером');
    if (!companyView(company).requisites_ok) fail(409, 'Заполните реквизиты компании', { need: 'requisites' });
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 200) fail(422, 'Корзина пуста');
    const fixed = fixedOf(company.id), rs = rules(), seen = new Set();
    const items = b.items.map(i => {
      const p = get('SELECT * FROM products WHERE sku = ? AND active = 1', str(i?.sku)); if (!p) fail(409, `Товар ${str(i?.sku, 60)} больше не продаётся, уберите его из корзины`, { need: 'cart' });
      if (!Number.isInteger(i.qty) || i.qty < 1 || i.qty > 100000 || seen.has(p.sku)) fail(422, `Проверьте количество: ${p.name}`); seen.add(p.sku);
      const price = priceFor(company, p, rs, fixed);
      if ((i.price ?? null) !== price) fail(409, 'Цены изменились. Проверьте корзину и отправьте заказ ещё раз.', { need: 'prices' });
      return { sku: p.sku, name: p.name, qty: i.qty, price };
    });
    const buyer = JSON.stringify({ inn: company.inn, name: company.name, city: company.city, ...Object.fromEntries(REQ.map(k => [k, company[k]])), edo_operator: company.edo_operator, edo_id: company.edo_id, webconf_id: company.webconf_id, contact: { name: user.name, phone: user.phone, email: user.email } });
    limit('order ' + company.id, 30, 3600e3);
    const at = stamp();
    const made = db.tx(() => {
      const id = Number(run('INSERT INTO orders (company_id, user_id, request_key, comment, buyer, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', company.id, user.id, key, text(b.comment, 2000), buyer, at, at).lastInsertRowid);
      run('UPDATE orders SET number = ? WHERE id = ?', `DT-${String(id).padStart(5, '0')}`, id);
      for (const i of items) run('INSERT INTO order_items (order_id, sku, name, qty, price) VALUES (?,?,?,?,?)', id, i.sku, i.name, i.qty, i.price);
      run("INSERT INTO order_events (order_id, status, actor, at) VALUES (?, 'new', 'Клиент', ?)", id, at);
      const o = get('SELECT * FROM orders WHERE id = ?', id), v = orderView(db, o), lines = v.items.map(i => `${i.sku}  ${i.name}  × ${i.qty}  ${rub(i.price)}`).join('\n'), sum = v.total === null ? 'сумму уточнит менеджер' : rub(v.total);
      toManager(`новый заказ ${o.number}, ${company.name}`, `Заказ ${o.number}\nКомпания: ${company.name}, ИНН ${company.inn}\nУровень цен: ${TIER_NAMES[company.tier]}\nКонтакт: ${user.name}, ${user.phone}, ${user.email}\n\n${lines}\n\nИтого: ${sum}${o.comment ? `\nКомментарий: ${o.comment}` : ''}\n\n${adminUrl}#orders`, `Новый заказ ${o.number}: ${tgName(company)}, ${sum}\n${adminUrl}#orders`);
      mail(user.email, `заказ ${o.number} принят`, `Мы получили заказ ${o.number}.\n\n${lines}\n\nИтого: ${sum}\n\nМенеджер проверит его и выставит счёт. Следить за заказом: ${accountUrl}`);
      toOnec('order.created', o.id);
      return { order: v };
    });
    // Счёт сразу после заказа. Если не вышло, заказ уже принят, а счёт создаст менеджер
    if (cfg.seller.auto === '1' && made.order.total !== null && !pdf.missing(cfg.seller).length) try { await issue(made.order.id, '', 'Магазин'); return { order: myOrder(get('SELECT * FROM orders WHERE id = ?', made.order.id), company) }; } catch (e) { console.error('[счёт]', hide(e.message, cfg)); }
    return made;
  });
  const invoice = async o => { if (!o?.invoice_file) fail(404, 'Счёта пока нет'); return { file: await readFile(join(cfg.dataDir, 'invoices', o.invoice_file)), type: 'application/pdf', name: `invoice-${o.number}.pdf` }; };
  on('client', 'GET', '/orders/:id/invoice', ({ company, p }) => {
    if (company.status !== 'approved') fail(403, 'Счета доступны после проверки компании менеджером');
    return invoice(get('SELECT * FROM orders WHERE id = ? AND company_id = ?', p.id, company.id));
  });

  /* ---------- менеджер ---------- */
  const companyOf = p => get("SELECT * FROM companies WHERE id = ? AND status <> 'unverified'", p.id) || fail(404, 'Компания не найдена');
  const orderOf = p => get('SELECT * FROM orders WHERE id = ?', p.id) || fail(404, 'Заказ не найден');
  // Открыто каждому сотруднику, но без права «shop» и «prices» в ответе нет ни компаний, ни заказов, ни цен
  on('team', 'GET', '/admin/state', ({ who }) => { const shop = who.can.includes('shop'), prices = who.can.includes('prices'); return {
    me: { email: who.email, name: who.name, role: who.role, admin: who.role === 'admin', can: who.can },
    companies: !shop ? [] : all("SELECT * FROM companies WHERE status <> 'unverified' ORDER BY status = 'pending' DESC, id DESC").map(c => ({ ...companyView(c), webconf_state: c.webconf_state, tier: c.tier, discount: c.discount, note: c.note, created_at: c.created_at, users: all('SELECT name, phone, email FROM users WHERE company_id = ? ORDER BY id', c.id), prices: Object.fromEntries(fixedOf(c.id)), same_inn: all("SELECT id FROM companies WHERE inn = ? AND id <> ? AND status <> 'unverified'", c.inn, c.id).map(x => x.id), orders: get('SELECT count(*) n FROM orders WHERE company_id = ?', c.id).n })),
    orders: !shop ? [] : all('SELECT * FROM orders ORDER BY id DESC LIMIT 1000').map(o => orderView(db, o, { admin: true })),
    products: all('SELECT * FROM products ORDER BY active DESC, rowid').map(p => prices ? { ...p, effective: effective(p, rules()) } : { sku: p.sku, slug: p.slug, kind: p.kind, category: p.category, series: p.series, status: p.status, name: p.name, active: p.active }),
    rules: prices ? rules() : [], publish: cards.publish(), proposals: cards.count(who),
    problems: !shop ? [] : all('SELECT kind, count(*) AS n, max(error) AS error FROM outbox WHERE attempts > 0 GROUP BY kind'),
    services: { dadata: !!cfg.dadataToken, webconf: !!(cfg.webconfUrl && cfg.webconfKey), telegram: !!(cfg.tgToken && cfg.tgChat), mail: !!cfg.smtpUrl, onec: !!cfg.onecUrl },
  }; });
  on('staff', 'GET', '/admin/staff', () => team.list());
  on('staff', 'PUT', '/admin/staff/:email', ({ p, b, who }) => team.put(p.email, b, who.email));
  on('shop', 'PATCH', '/admin/companies/:id', ({ p, b }) => {
    const c = companyOf(p), n = { status: b.status ?? c.status, tier: b.tier ?? c.tier, discount: b.discount ?? c.discount, note: 'note' in b ? text(b.note, 2000) : c.note, wc: 'webconf_id' in b ? str(b.webconf_id, 60) || null : c.webconf_id };
    if (!['pending', 'approved', 'blocked'].includes(n.status) || !TIERS.includes(n.tier)) fail(422, 'Неизвестный статус или уровень');
    if (typeof n.discount !== 'number' || !(n.discount >= 0 && n.discount < 100)) fail(422, 'Скидка от 0 до 99,9 %');
    let st = c.webconf_state; if (n.wc !== c.webconf_id) st = n.wc ? 'linked' : 'failed'; else if (st === 'claimed' && n.status === 'approved' && (c.status !== 'approved' || 'webconf_id' in b)) st = 'linked'; // менеджер проверил ID
    run('UPDATE companies SET status = ?, tier = ?, discount = ?, note = ?, webconf_id = ?, webconf_state = ? WHERE id = ?', n.status, n.tier, n.discount, n.note, n.wc, st, c.id);
    if (n.status === 'approved' && c.status !== 'approved') mailOpen(emails(c.id), c, n.tier);
    else if (n.status === 'approved' && c.tier !== n.tier) emails(c.id).forEach(x => mail(x, 'изменился уровень цен', `Новый уровень цен компании ${c.name}: ${TIER_NAMES[n.tier]}.\nКаталог с вашими ценами: ${cfg.siteUrl}catalog/`));
    return { ok: true };
  });
  on('prices', 'PUT', '/admin/companies/:id/prices/:sku', ({ p, b }) => {
    const c = companyOf(p), v = kop(b.price ?? null); if (!get('SELECT 1 FROM products WHERE sku = ?', p.sku)) fail(404, 'Товар не найден');
    if (v === null) run('DELETE FROM company_prices WHERE company_id = ? AND sku = ?', c.id, p.sku);
    else run('INSERT INTO company_prices (company_id, sku, price) VALUES (?,?,?) ON CONFLICT DO UPDATE SET price = excluded.price', c.id, p.sku, v);
    return { ok: true };
  });
  on('shop', 'POST', '/admin/companies/:id/webconf', ({ p }) => {
    const c = companyOf(p); if (c.webconf_id) fail(409, 'ID уже привязан'); if (!cfg.webconfUrl || !cfg.webconfKey) fail(409, 'API WebConfigurator ещё не подключён. Впишите ID вручную.');
    run("DELETE FROM outbox WHERE kind = 'webconf' AND company_id = ?", c.id); run("UPDATE companies SET webconf_state = 'pending' WHERE id = ?", c.id); box.add('webconf', {}, c.id);
    return { ok: true };
  });
  // Второй сотрудник той же компании: переносим его в уже проверенную запись
  on('shop', 'POST', '/admin/companies/:id/merge', ({ p, b }) => {
    const c = companyOf(p), to = companyOf({ id: Number.isInteger(b.into) ? b.into : null }); if (c.id === to.id || c.inn !== to.inn) fail(422, 'Объединить можно только компании с одним ИНН');
    db.tx(() => {
      if (!to.webconf_id && c.webconf_id) { run('UPDATE companies SET webconf_id = ?, webconf_state = ? WHERE id = ?', c.webconf_id, c.webconf_state, to.id); checkWc(to.id); }
      if (!to.edo_operator && c.edo_operator) run('UPDATE companies SET edo_operator = ?, edo_id = ? WHERE id = ?', c.edo_operator, c.edo_id, to.id);
      if (!to.bik && c.bik) run(`UPDATE companies SET ${REQ.map(k => k + ' = ?').join(', ')} WHERE id = ?`, ...REQ.map(k => c[k]), to.id);
      if (c.note) run('UPDATE companies SET note = ? WHERE id = ?', [to.note, c.note].filter(Boolean).join('\n'), to.id);
      run('UPDATE users SET company_id = ? WHERE company_id = ?', to.id, c.id); run("UPDATE orders SET company_id = ?, request_key = id || '-' || request_key WHERE company_id = ?", to.id, c.id);
      run('DELETE FROM companies WHERE id = ?', c.id);
    });
    return { ok: true };
  });
  on('shop', 'PATCH', '/admin/orders/:id', ({ p, b }) => {
    const o = orderOf(p);
    db.tx(() => {
      if (b.prices != null) {
        if (typeof b.prices !== 'object') fail(422, 'Неверный список цен');
        if (!['new', 'processing'].includes(o.status)) fail(409, 'Цены можно менять до выставления счёта');
        for (const [sku, v] of Object.entries(b.prices)) if (!run('UPDATE order_items SET price = ? WHERE order_id = ? AND sku = ?', kop(v), o.id, sku).changes) fail(422, `В заказе нет товара ${sku.slice(0, 60)}`);
      }
      editOrder(o, b, 'Менеджер', b.prices != null);
    });
    return { ok: true };
  });
  on('shop', 'PUT', '/admin/orders/:id/invoice', async ({ p, raw, q }) => { await saveInvoice(orderOf(p), raw, q.get('number') || '', 'manager'); return { ok: true }; });
  on('shop', 'GET', '/admin/orders/:id/invoice', ({ p }) => invoice(orderOf(p)));
  on('shop', 'POST', '/admin/orders/:id/invoice', async ({ p, b }) => {
    if (b.number != null && typeof b.number !== 'string') fail(422, 'Номер счёта должен быть строкой');
    return { ok: true, number: await issue(orderOf(p).id, str(b.number, 60), 'Менеджер') };
  });
  on('shop', 'POST', '/admin/orders/:id/edo', ({ p }) => {
    const o = orderOf(p); if (conf.state('edo') !== 'on') fail(409, 'ЭДО не подключён. Заполните раздел «ЭДО» в настройках', { need: 'edo' });
    if (o.status === 'cancelled') fail(409, 'Заказ отменён'); if (!o.invoice_file) fail(409, 'Сначала нужен счёт');
    if (['queued', 'sent', 'signed'].includes(o.edo_state)) fail(409, 'Этот счёт уже отправлен в ЭДО');
    db.tx(() => { run("DELETE FROM outbox WHERE kind = 'edo' AND payload ->> 'order_id' = ?", o.id); run("UPDATE orders SET edo_state = 'queued' WHERE id = ?", o.id); box.add('edo', { order_id: o.id, file: o.invoice_file }); });
    return { ok: true, edo: 'queued' };
  });
  on('shop', 'GET', '/admin/journal', ({ q }) => {
    const kind = q.get('kind') || '', n = +(q.get('limit') || 100); if (kind && !['mail', 'telegram', 'webconf', 'onec', 'edo', 'notice'].includes(kind)) fail(422, 'Неизвестный вид записи');
    if (!Number.isInteger(n) || n < 1) fail(422, 'limit: целое число от 1 до 500');
    return { rows: box.journal(kind, Math.min(n, 500)) };
  });

  /* ---------- настройки интеграций ---------- */
  on('integrations', 'GET', '/admin/integrations', () => conf.list());
  on('integrations', 'PATCH', '/admin/integrations/:id', ({ p, b, who }) => {
    if (conf.set(p.id, b, who.email)) { if (p.id === 'site') cards.touch(); else if (['telegram', 'webconf', 'onec', 'edo'].includes(p.id)) box.wake(p.id); }
    return conf.list();
  });
  on('integrations', 'POST', '/admin/integrations/:id/test', async ({ p, user }) => {
    const g = conf.group(p.id), st = conf.state(g.id); limit(`test ${user.id} ${g.id}`, 10, 600e3);
    if (g.id === 'seller') { const m = pdf.missing(cfg.seller); return conf.remember(g.id, !m.length, m.length ? `Не хватает: ${m.map(x => x[1]).join(', ')}` : 'Реквизиты сходятся, счета можно выставлять'); }
    if (g.id !== 'mail' && st !== 'on') fail(409, st === 'off' ? 'Сначала заполните и сохраните настройки' : 'Заполнены не все обязательные поля');
    return conf.remember(g.id, ...await box.test(g.id, user.email));
  });
  on('prices', 'PATCH', '/admin/products/:sku', ({ p, b }) => { updateProducts([[productOf(p.sku) || fail(404, 'Товар не найден'), b]]); return { ok: true }; });
  on('prices', 'POST', '/admin/prices', ({ b }) => {
    if (!Array.isArray(b.rows) || b.rows.length > 5000) fail(422, 'Нет строк');
    const unknown = [], list = []; for (const r of b.rows) { const p = productOf(str(r?.sku)); if (p) list.push([p, r]); else unknown.push(str(r?.sku, 60)); }
    return { updated: list.length, unknown, changes: updateProducts(list, b.dry === true) };
  });
  const categories = () => new Set(all('SELECT DISTINCT category FROM products').map(x => x.category));
  on('prices', 'POST', '/admin/prices/bulk', ({ b }) => {
    const known = categories(), few = (v, ok) => Array.isArray(v) && v.length && v.every(ok);
    if (!few(b.categories, c => known.has(c)) || !few(b.tiers, t => TIERS.includes(t))) fail(422, 'Выберите категории и уровни цен');
    if (badPercent(b.percent) || !ROUND.includes(b.round_to)) fail(422, 'Процент от -99 до 500, округление до 1, 10, 50 или 100 ₽');
    const list = all('SELECT * FROM products ORDER BY rowid').filter(p => b.categories.includes(p.category)).map(p => [p, Object.fromEntries(b.tiers.map(t => `price_${t}`).filter(k => p[k] !== null).map(k => [k, percentOf(p[k], b.percent, b.round_to)]))]);
    return { changes: updateProducts(list, b.dry === true) };
  });
  // Формулы «колонка = РРЦ ± процент» для категорий. Список заменяется целиком
  on('prices', 'PUT', '/admin/rules', ({ b }) => {
    if (!Array.isArray(b.rules) || b.rules.length > 1000) fail(422, 'Нужен массив rules');
    const known = categories(), seen = new Set();
    for (const r of b.rules) {
      if (!known.has(r?.category) || !TIERS.slice(1).includes(r.tier)) fail(422, 'Неизвестная категория или уровень');
      if (badPercent(r.percent) || !ROUND.includes(r.round_to)) fail(422, 'Процент от -99 до 500, округление до 1, 10, 50 или 100 ₽');
      const k = r.category + ' ' + r.tier; if (seen.has(k)) fail(422, 'Для одной категории и уровня может быть только одна формула'); seen.add(k);
    }
    db.tx(() => { run('DELETE FROM price_rules'); for (const r of b.rules) run('INSERT INTO price_rules (category, tier, percent, round_to) VALUES (?,?,?,?)', r.category, r.tier, r.percent, r.round_to); });
    return { ok: true };
  });
  const notices = registerNotices(on, { db, fail, run, get, all, now, box, team, over, tiers: TIERS, touch: () => cards.touch('notices') });
  const news = registerNews(on, { db, cfg, fail, run, get, all, now, box, touch: () => cards.touch('news') });
  const cards = registerCards(on, { db, cfg, fail, run, get, all, now, mail, adminUrl, team, limit, notices: notices.files, news: news.files });

  /* ---------- 1С / ЭДО, ключ в заголовке X-Api-Key ---------- */
  const orderByNo = p => get('SELECT * FROM orders WHERE number = ?', p.number) || fail(404, 'Заказ не найден');
  on('api', 'GET', '/integration/orders', ({ q }) => {
    const since = new Date(q.get('since') || 0); if (isNaN(since)) fail(422, 'since: дата вида 2026-01-31T09:00:00.000Z');
    return { orders: all('SELECT * FROM orders WHERE updated_at > ? ORDER BY updated_at LIMIT 200', since.toISOString()).map(o => orderExport(db, o, cfg.apiUrl)) };
  });
  on('api', 'PATCH', '/integration/orders/:number', ({ p, b }) => {
    const o = orderByNo(p);
    db.tx(() => {
      if (b.edo_state !== undefined) {
        if (!['sent', 'signed', 'rejected', 'failed'].includes(b.edo_state)) fail(422, 'edo_state: sent, signed, rejected или failed');
        if (!o.edo_state) fail(409, 'Счёт этого заказа не отправляли в ЭДО'); run('UPDATE orders SET edo_state = ? WHERE id = ?', b.edo_state, o.id);
      }
      editOrder(o, b, '1С');
    });
    return { ok: true };
  });
  on('api', 'GET', '/integration/orders/:number/invoice', ({ p }) => invoice(orderByNo(p)));
  on('api', 'PUT', '/integration/orders/:number/invoice', async ({ p, raw, q }) => { await saveInvoice(orderByNo(p), raw, q.get('number') || '', '1c'); return { ok: true }; });
  on('api', 'PUT', '/integration/products', ({ b }) => {
    if (!Array.isArray(b.items) || b.items.length > 5000) fail(422, 'Нужен массив items');
    const unknown = [], list = [];
    for (const i of b.items) {
      if (!i || typeof i !== 'object') fail(422, 'Строка items должна быть объектом');
      const p = i.sku ? productOf(str(i.sku)) : get('SELECT * FROM products WHERE external_1c_id = ?', str(i.external_1c_id)); if (!p) { unknown.push(str(i.sku || i.external_1c_id, 60)); continue; }
      list.push([p, { ...Object.fromEntries(TIERS.filter(t => t in i).map(t => [`price_${t}`, rubToKop(i[t])])), ...('external_1c_id' in i ? { external_1c_id: i.external_1c_id } : {}) }]);
    }
    updateProducts(list); return { updated: list.length, unknown };
  });

  // Стандартный обмен 1С с сайтом. Вход и ответы у него свои, см. commerceml.mjs
  const exchange = commerceml({ db, cfg, box, get, all, run, limit, editOrder, updateProducts });
  for (const m of ['GET', 'POST']) on('exchange', m, '/1c/exchange', exchange);

  /* ---------- HTTP ---------- */
  const body = (req, max, msg = 'Файл или запрос слишком большой') => new Promise((ok, no) => {
    const parts = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > max) { no(new Fail(413, msg)); req.pause(); } else parts.push(d); });
    req.on('end', () => ok(Buffer.concat(parts))); req.on('error', () => no(new Fail(400, 'Запрос прерван')));
  });
  let warned = false;
  const handle = async (req, url) => {
    if (!cfg.trustProxy && req.headers['x-forwarded-for'] && !warned) { warned = true; console.error('Сервер стоит за прокси, но TRUST_PROXY не равен 1: ограничения частоты считают всех клиентов одним'); }
    const ip = cfg.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() || req.socket.remoteAddress || '';
    let r, m; for (const x of R) if (x.method === req.method && (m = x.re.exec(url.pathname))) { r = x; break; }
    if (!r) fail(404, 'Нет такого адреса');
    if (r.role === 'exchange') return r.fn({ req, q: url.searchParams, ip: net(ip), body: max => body(req, max) });
    let user, company, who;
    if (r.role === 'api' && !(cfg.integrationKey && same(String(req.headers['x-api-key'] || ''), cfg.integrationKey))) { limit('key ' + net(ip), 20, 3600e3); fail(401, 'Неверный ключ'); }
    const allow = () => {
      user = r.role === 'api' ? null : auth(req); company = user?.company_id ? get('SELECT * FROM companies WHERE id = ?', user.company_id) : null;
      if (['any', 'api'].includes(r.role)) return; if (!user) fail(401, 'Войдите в кабинет');
      if (r.role === 'client' && !company) fail(403, 'Это раздел клиента'); if (['user', 'client'].includes(r.role)) return;
      who = team.of(user.email); if (!who) fail(403, 'Раздел доступен сотрудникам');
      if (r.role !== 'team' && !r.role.split('|').some(x => who.can.includes(x))) fail(403, access.NO[r.role.split('|').at(-1)]);
      if (!user.last_at || user.last_at < later(-36e5)) run('UPDATE users SET last_at = ? WHERE id = ?', now(), user.id);
    };
    allow();
    const file = /\/(invoice|cards\/import)$/.test(url.pathname) && !(r.role === 'shop' && req.method === 'POST' && url.pathname.endsWith('/invoice')), photo = url.pathname === '/api/admin/photos', raw = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await body(req, photo ? upload.MAX : file ? 10 << 20 : ['any', 'user', 'client'].includes(r.role) ? 100 << 10 : 2 << 20, photo ? upload.BIG : undefined) : null;
    if (raw) allow(); // пока шло тело запроса, доступ могли закрыть, а роль сменить
    let b = {}; if (raw && !file && !photo && raw.length) { try { b = JSON.parse(raw); } catch { fail(400, 'Неверный JSON'); } if (!b || typeof b !== 'object' || Array.isArray(b)) fail(400, 'Неверный JSON'); }
    let p; try { p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])); } catch { fail(400, 'Неверный адрес'); }
    return r.fn({ req, p, b, raw, q: url.searchParams, ip: net(ip), user, company, who });
  };
  const server = createServer(async (req, res) => {
    const o = req.headers.origin; res.setHeader('Vary', 'Origin'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    if (o && cfg.origins.includes(o)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE'); res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type'); res.setHeader('Access-Control-Max-Age', '600'); }
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    const json = (s, x) => { res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8', ...(s === 413 ? { Connection: 'close' } : {}) }).end(JSON.stringify(x)); };
    try {
      if (!URL.canParse(req.url, 'http://x')) fail(400, 'Неверный адрес');
      const x = await handle(req, new URL(req.url, 'http://x'));
      if (x.file) res.writeHead(x.status || 200, { 'Content-Type': x.type, ...x.headers, ...(x.name ? { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(x.name)}` } : {}) }).end(x.file); else json(200, x);
    } catch (e) {
      if (e instanceof Fail) json(e.status, { error: e.message, ...e.extra });
      else { console.error(e); json(500, { error: 'Ошибка сервера. Попробуйте ещё раз.' }); }
    }
  });
  const clean = () => {
    const t = Date.now(); for (const [k, h] of hits) if (h.until < t) hits.delete(k);
    run('DELETE FROM sessions WHERE expires_at < ?', now()); run('DELETE FROM codes WHERE expires_at < ?', now()); run("DELETE FROM companies WHERE status = 'unverified' AND created_at < ?", later(-DAY));
    run('DELETE FROM outbox WHERE created_at < ?', later(-30 * DAY)); run('DELETE FROM journal WHERE at < ?', later(-30 * DAY));
    // Заменённые счета и файлы от прерванных загрузок
    const dir = join(cfg.dataDir, 'invoices'), used = new Set(all('SELECT invoice_file f FROM orders WHERE invoice_file IS NOT NULL').map(x => x.f));
    for (const f of readdirSync(dir)) if (!used.has(f) && statSync(join(dir, f)).mtimeMs < t - DAY) unlinkSync(join(dir, f));
    cards.clean();
  };
  return { server, clean, firstPublish: cards.first, stopPublish: cards.stop };
}
