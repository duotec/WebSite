import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readdirSync, statSync, unlinkSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as check from './checks.mjs';
import { STATUS, orderExport, orderView } from './orders.mjs';

const TIERS = ['base', 'integrator', 'dealer', 'partner'];
const TIER_NAMES = { base: 'Базовый (РРЦ)', integrator: 'Интегратор', dealer: 'Дилер', partner: 'Партнёр / Спеццена' };
const REQ = ['kpp', 'ogrn', 'legal_address', 'bank', 'bik', 'account', 'corr_account'];
const DAY = 864e5;

class Fail extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const fail = (...a) => { throw new Fail(...a); };
const sha = s => createHash('sha256').update(s).digest('hex');
const same = (a, b) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
const now = () => new Date().toISOString(), later = ms => new Date(Date.now() + ms).toISOString();
const str = (v, max = 200) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
// Адрес для ограничений: у IPv6 одному клиенту принадлежит вся сеть /64
const net = ip => {
  ip = ip.replace(/^::ffff:(?=\d+\.)/, ''); if (!ip.includes(':')) return ip;
  const [a, b] = ip.split('::').map(x => x ? x.split(':') : []);
  return (b ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a).slice(0, 4).join(':');
};
const rub = k => k === null ? 'цена уточняется' : new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2 }).format(k / 100).replace(/[\u00a0\u202f]/g, ' ') + ' ₽';

export function createApp({ db, cfg, box }) {
  const get = (q, ...a) => db.prepare(q).get(...a), all = (q, ...a) => db.prepare(q).all(...a), run = (q, ...a) => db.prepare(q).run(...a);

  /* ---------- ограничение частоты ---------- */
  const hits = new Map();
  const limit = (key, max, ms) => {
    const t = Date.now(), h = hits.get(key);
    if (!h || h.until < t) { hits.set(key, { n: 1, until: t + ms }); return; }
    if (++h.n > max) fail(429, 'Слишком много попыток. Подождите немного и повторите.');
  };

  /* ---------- уведомления ---------- */
  const mail = (to, subject, text, expires) => box.add('mail', { to, subject: `DuoTEC: ${subject}`, text: `${text}\n\nDuoTEC\n${cfg.siteUrl}` }, null, expires);
  // В Telegram не отправляем ФИО, телефон и почту: это персональные данные на зарубежном сервере
  const tgName = c => c.inn.length === 12 ? `ИП, компания № ${c.id}` : c.name;
  const toManager = (subject, text, tg) => { mail(cfg.notifyEmail, subject, text); box.add('telegram', { text: tg }); };
  const adminUrl = `${cfg.siteUrl}manager/`, accountUrl = `${cfg.siteUrl}account/`;
  const emails = id => all('SELECT email FROM users WHERE company_id = ? ORDER BY id', id).map(u => u.email);
  const mailOpen = (to, c, tier) => to.forEach(x => mail(x, 'доступ к ценам открыт', `Компания ${c.name} проверена. Ваш уровень цен: ${TIER_NAMES[tier]}.\nКаталог с вашими ценами: ${cfg.siteUrl}catalog/`));

  /* ---------- вход ---------- */
  const isManager = u => !!u && cfg.managers.includes(u.email);
  // Код 6 цифр, 5 попыток. Не больше 30 кодов в сутки на адрес: подобрать нереально. Предел на адрес с одного IP ниже,
  // чтобы посторонний не занял весь запас и не закрыл владельцу вход
  const limitCode = (email, ip) => { limit(`code ${email} ${ip}`, 5, 3600e3); limit('codeh ' + email, 10, 3600e3); limit('coded ' + email, 30, DAY); };
  const sendCode = email => db.tx(() => {
    if (cfg.managers.includes(email)) run("INSERT INTO users (email, name) VALUES (?, 'Менеджер') ON CONFLICT(email) DO NOTHING", email);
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
  const priceFor = (c, p, fixed) => {
    if (c.tier !== 'partner') return p[`price_${c.tier}`];
    if (fixed.has(p.sku)) return fixed.get(p.sku);
    return p.price_base && Math.max(1, Math.round(p.price_base * (100 - c.discount) / 100));
  };
  const fixedOf = id => new Map(all('SELECT sku, price FROM company_prices WHERE company_id = ?', id).map(x => [x.sku, x.price]));

  /* ---------- вид данных наружу ---------- */
  // Клиенту не говорим, что такой ИНН уже есть: иначе по чужому ИНН можно узнать, кто у нас покупает
  const companyView = c => ({ id: c.id, inn: c.inn, name: c.name, city: c.city, status: c.status, webconf_id: c.webconf_id, webconf_state: c.webconf_state === 'duplicate' ? 'pending' : c.webconf_state, ...(c.status === 'approved' ? { tier: c.tier, tier_name: TIER_NAMES[c.tier] } : {}), requisites: Object.fromEntries(REQ.map(k => [k, c[k] || ''])), requisites_ok: !Object.keys(check.requisites(c, c.inn)).length });
  // Метка изменения строго растёт: 1С по ней забирает новые заказы и не должна пропустить два в одну миллисекунду
  let last = 0; const stamp = () => new Date(last = Math.max(Date.now(), last + 1)).toISOString();
  const toOnec = (event, id) => box.add('onec', { event, order_id: id });
  const setStatus = (o, status, actor) => {
    if (typeof status !== 'string' || !Object.hasOwn(STATUS, status)) fail(422, 'Неизвестный статус');
    if (o.status === status) return;
    if (status === 'invoiced' && !o.invoice_file) fail(409, 'Сначала прикрепите PDF счёта');
    run('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', status, stamp(), o.id);
    run('INSERT INTO order_events (order_id, status, actor, at) VALUES (?,?,?,?)', o.id, status, actor, now());
    const u = get('SELECT email FROM users WHERE id = ?', o.user_id);
    if (u) mail(u.email, `заказ ${o.number}: ${STATUS[status].toLowerCase()}`, `Статус заказа ${o.number}: ${STATUS[status]}.\n${status === 'invoiced' ? 'Счёт можно скачать в личном кабинете' : 'Подробности в личном кабинете'}: ${accountUrl}`);
    if (actor !== '1С') toOnec('order.status', o.id);
  };
  const saveInvoice = async (o, pdf, number, source) => {
    if (pdf.length < 5 || pdf.subarray(0, 5).toString('latin1') !== '%PDF-') fail(422, 'Нужен файл счёта в формате PDF');
    const file = randomBytes(16).toString('hex') + '.pdf';
    await writeFile(join(cfg.dataDir, 'invoices', file), pdf, { flag: 'wx', flush: true });
    db.tx(() => {
      o = get('SELECT * FROM orders WHERE id = ?', o.id); // пока писали файл, заказ мог измениться
      if (o.status === 'cancelled') fail(409, 'Заказ отменён');
      run('UPDATE orders SET invoice_file = ?, invoice_number = ?, invoice_source = ?, invoice_at = ?, updated_at = ? WHERE id = ?', file, str(number, 60) || null, source, now(), stamp(), o.id);
      if (['new', 'processing'].includes(o.status)) setStatus({ ...o, invoice_file: file }, 'invoiced', source === '1c' ? '1С' : 'Менеджер');
      else { const u = get('SELECT email FROM users WHERE id = ?', o.user_id); if (u) mail(u.email, `заказ ${o.number}: счёт обновлён`, `Мы обновили счёт к заказу ${o.number}. Скачать: ${accountUrl}`); }
    }); // прежний файл уберёт clean
  };
  const kop = v => { if (v === null || v === '') return null; if (!Number.isSafeInteger(v) || v <= 0 || v > 1e11) fail(422, 'Проверьте цену: она должна быть больше нуля'); return v; };
  const rubToKop = v => { if (v === null) return null; if (typeof v !== 'number' || !Number.isFinite(v)) fail(422, 'Цена должна быть числом'); return kop(Math.round(v * 100)); };
  const updateProduct = (p, b) => {
    const n = { ...p };
    for (const k of ['price_base', 'price_integrator', 'price_dealer']) if (k in b) n[k] = kop(b[k]);
    if ('code_1c' in b) { if (b.code_1c !== null && typeof b.code_1c !== 'string') fail(422, 'Код 1С должен быть строкой'); n.code_1c = str(b.code_1c, 60) || null; if (n.code_1c && get('SELECT 1 FROM products WHERE code_1c = ? AND sku <> ?', n.code_1c, p.sku)) fail(409, `Код 1С ${n.code_1c} уже есть у другого товара`); }
    if ('active' in b) n.active = b.active ? 1 : 0;
    run('UPDATE products SET price_base = ?, price_integrator = ?, price_dealer = ?, code_1c = ?, active = ? WHERE sku = ?', n.price_base, n.price_integrator, n.price_dealer, n.code_1c, n.active, p.sku);
  };

  /* ---------- маршруты ---------- */
  const R = [];
  const on = (role, method, path, fn) => R.push({ role, method, re: new RegExp('^/api' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

  on('any', 'GET', '/health', () => { get('SELECT 1'); return { ok: true }; });

  on('any', 'GET', '/inn/:inn', async ({ p, ip }) => {
    limit('inn ' + ip, 20, 3600e3);
    if (!check.inn(p.inn)) fail(422, 'Проверьте ИНН: контрольные цифры не сходятся');
    if (!cfg.dadataToken) return { found: false };
    try {
      const r = await fetch(cfg.dadataBase + '/findById/party', { method: 'POST', signal: AbortSignal.timeout(6000), headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Token ' + cfg.dadataToken }, body: JSON.stringify({ query: p.inn, count: 1, branch_type: 'MAIN' }) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = (await r.json()).suggestions?.[0]; if (!d) return { found: false };
      const a = d.data.address?.data;
      return { found: true, name: d.value, city: a?.city || a?.settlement || a?.region_with_type || '', closed: ['LIQUIDATED', 'LIQUIDATING', 'BANKRUPT'].includes(d.data.state?.status), kpp: d.data.kpp || '', ogrn: d.data.ogrn || '', legal_address: d.data.address?.unrestricted_value || d.data.address?.value || '' };
    } catch (e) { console.error('[dadata]', e.message); return { found: false }; }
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
      if (cfg.managers.includes(email) || u && u.status !== 'unverified') return;
      if (u) run('DELETE FROM companies WHERE id = ?', u.company_id);
      const id = run("INSERT INTO companies (inn, name, city, webconf_id, webconf_state, consent_at, created_at) VALUES (?,?,?,?,?,?,?)", v.inn, v.name, v.city, v.wc || null, v.wc ? 'claimed' : 'pending', now(), now()).lastInsertRowid;
      run('INSERT INTO users (company_id, email, name, phone) VALUES (?,?,?,?)', id, email, v.person, v.phone);
    });
    sendCode(email);
    return { ok: true };
  });

  on('any', 'POST', '/login', ({ b, ip }) => {
    const email = str(b.email).toLowerCase();
    if (!check.email(email)) fail(422, 'Проверьте адрес, например name@company.ru', { fields: { email: 'Проверьте адрес, например name@company.ru' } });
    limit('login ' + ip, 20, 3600e3); limitCode(email, ip); sendCode(email);
    return { ok: true };
  });

  on('any', 'POST', '/code', ({ b, ip }) => {
    limit('try ' + ip, 40, 3600e3);
    const email = str(b.email).toLowerCase(), c = get('SELECT * FROM codes WHERE email = ? AND expires_at > ?', email, now());
    // Ответ один на все случаи: по нему нельзя узнать, есть ли такой адрес в базе
    const no = () => fail(401, 'Код неверный или устарел. Проверьте его или запросите новый.');
    if (!c || c.tries >= 5) no();
    run('UPDATE codes SET tries = tries + 1 WHERE email = ?', email);
    if (!same(c.hash, sha(email + str(b.code).replace(/\s/g, '')))) no();
    const u = get('SELECT * FROM users WHERE email = ?', email); if (!u) no();
    const token = randomBytes(32).toString('base64url');
    db.tx(() => {
      run('DELETE FROM codes WHERE email = ?', email);
      run('INSERT INTO sessions (hash, user_id, expires_at) VALUES (?,?,?)', sha(token), u.id, later(isManager(u) ? 7 * DAY : 30 * DAY));
      const c = u.company_id && get("SELECT * FROM companies WHERE id = ? AND status = 'unverified'", u.company_id); if (!c) return;
      const dup = get("SELECT id FROM companies WHERE inn = ? AND id <> ? AND status <> 'unverified'", c.inn, c.id);
      run("UPDATE companies SET status = 'pending', webconf_state = CASE WHEN webconf_id IS NULL AND ? THEN 'duplicate' ELSE webconf_state END WHERE id = ?", dup ? 1 : 0, c.id);
      if (!c.webconf_id && !dup) box.add('webconf', {}, c.id);
      toManager(`новая регистрация, ${c.name}`, `Компания: ${c.name}\nИНН: ${c.inn}${dup ? ` (уже есть у компании № ${dup.id})` : ''}\nГород: ${c.city}\nКонтакт: ${u.name}, ${u.phone}, ${u.email}\nID WebConfigurator: ${c.webconf_id || (dup ? 'не создан, ИНН повторяется' : 'создаётся автоматически')}\n\nПроверить и назначить уровень цен: ${adminUrl}#companies`, `Новая регистрация: ${tgName(c)}, ${c.city}${dup ? '. ИНН уже есть в базе' : ''}\n${adminUrl}#companies`);
    });
    return { token };
  });

  on('user', 'POST', '/logout', ({ req }) => { run('DELETE FROM sessions WHERE hash = ?', sha(req.headers.authorization.slice(7))); return { ok: true }; });

  // Каталог открыт всем, цены только проверенным компаниям
  on('any', 'GET', '/catalog', ({ user, company }) => {
    const ok = company?.status === 'approved', fixed = ok && fixedOf(company.id);
    return { access: isManager(user) ? 'manager' : !company ? 'guest' : company.status, items: all('SELECT * FROM products WHERE active = 1 ORDER BY rowid').map(p => ({ sku: p.sku, slug: p.slug, kind: p.kind, name: p.name, ...(ok ? { price: priceFor(company, p, fixed) } : {}) })) };
  });

  on('client', 'GET', '/me', ({ user, company }) => ({ user: { name: user.name, phone: user.phone, email: user.email }, company: companyView(company) }));
  on('client', 'PATCH', '/me', ({ user, company, b }) => {
    const name = str(b.name, 120), phone = str(b.phone, 40), wc = str(b.webconf_id, 60), e = {};
    if (!name) e.name = 'Заполните это поле'; if (!check.phone(phone)) e.phone = 'Укажите телефон с кодом, 7–15 цифр';
    if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
    run('UPDATE users SET name = ?, phone = ? WHERE id = ?', name, phone, user.id);
    // Указать ID можно, пока он не привязан; дальше меняет менеджер
    if (wc && !company.webconf_id) run("UPDATE companies SET webconf_id = ?, webconf_state = 'claimed' WHERE id = ? AND webconf_id IS NULL", wc, company.id);
    return { ok: true };
  });
  on('client', 'PUT', '/me/requisites', ({ company, b }) => {
    const r = Object.fromEntries(REQ.map(k => [k, str(b[k], 300)])); if (company.inn.length === 12) r.kpp = '';
    const e = check.requisites(r, company.inn); if (Object.keys(e).length) fail(422, 'Проверьте реквизиты', { fields: e });
    run(`UPDATE companies SET ${REQ.map(k => k + ' = ?').join(', ')} WHERE id = ?`, ...REQ.map(k => r[k]), company.id);
    return { ok: true };
  });

  // Цены в заказах, как и в каталоге, видит только проверенная компания
  const myOrder = (o, c) => orderView(db, o, { prices: c.status === 'approved' });
  on('client', 'GET', '/orders', ({ company }) => ({ orders: all('SELECT * FROM orders WHERE company_id = ? ORDER BY id DESC', company.id).map(o => myOrder(o, company)) }));
  on('client', 'POST', '/orders', ({ user, company, b }) => {
    const key = str(b.key, 60); if (key.length < 16) fail(422, 'Нет ключа запроса');
    const old = get('SELECT * FROM orders WHERE company_id = ? AND request_key = ?', company.id, key); if (old) return { order: myOrder(old, company) };
    if (company.status !== 'approved') fail(403, 'Заказ можно оформить после проверки компании менеджером');
    if (!companyView(company).requisites_ok) fail(409, 'Заполните реквизиты компании', { need: 'requisites' });
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 200) fail(422, 'Корзина пуста');
    const fixed = fixedOf(company.id), seen = new Set();
    const items = b.items.map(i => {
      const p = get('SELECT * FROM products WHERE sku = ? AND active = 1', str(i?.sku)); if (!p) fail(409, `Товар ${str(i?.sku, 60)} больше не продаётся, уберите его из корзины`, { need: 'cart' });
      if (!Number.isInteger(i.qty) || i.qty < 1 || i.qty > 100000 || seen.has(p.sku)) fail(422, `Проверьте количество: ${p.name}`); seen.add(p.sku);
      const price = priceFor(company, p, fixed);
      if ((i.price ?? null) !== price) fail(409, 'Цены изменились. Проверьте корзину и отправьте заказ ещё раз.', { need: 'prices' });
      return { sku: p.sku, name: p.name, qty: i.qty, price };
    });
    const buyer = JSON.stringify({ inn: company.inn, name: company.name, city: company.city, ...Object.fromEntries(REQ.map(k => [k, company[k]])), webconf_id: company.webconf_id, contact: { name: user.name, phone: user.phone, email: user.email } });
    limit('order ' + company.id, 30, 3600e3);
    const at = stamp();
    return db.tx(() => {
      const id = Number(run('INSERT INTO orders (company_id, user_id, request_key, comment, buyer, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', company.id, user.id, key, str(b.comment, 2000), buyer, at, at).lastInsertRowid);
      run('UPDATE orders SET number = ? WHERE id = ?', `DT-${String(id).padStart(5, '0')}`, id);
      for (const i of items) run('INSERT INTO order_items (order_id, sku, name, qty, price) VALUES (?,?,?,?,?)', id, i.sku, i.name, i.qty, i.price);
      run("INSERT INTO order_events (order_id, status, actor, at) VALUES (?, 'new', 'Клиент', ?)", id, at);
      const o = get('SELECT * FROM orders WHERE id = ?', id), v = orderView(db, o), lines = v.items.map(i => `${i.sku}  ${i.name}  × ${i.qty}  ${rub(i.price)}`).join('\n'), sum = v.total === null ? 'сумму уточнит менеджер' : rub(v.total);
      toManager(`новый заказ ${o.number}, ${company.name}`, `Заказ ${o.number}\nКомпания: ${company.name}, ИНН ${company.inn}\nУровень цен: ${TIER_NAMES[company.tier]}\nКонтакт: ${user.name}, ${user.phone}, ${user.email}\n\n${lines}\n\nИтого: ${sum}${o.comment ? `\nКомментарий: ${o.comment}` : ''}\n\n${adminUrl}#orders`, `Новый заказ ${o.number}: ${tgName(company)}, ${sum}\n${adminUrl}#orders`);
      mail(user.email, `заказ ${o.number} принят`, `Мы получили заказ ${o.number}.\n\n${lines}\n\nИтого: ${sum}\n\nМенеджер проверит его и выставит счёт. Следить за заказом: ${accountUrl}`);
      toOnec('order.created', o.id);
      return { order: v };
    });
  });
  const invoice = async o => { if (!o?.invoice_file) fail(404, 'Счёта пока нет'); return { file: await readFile(join(cfg.dataDir, 'invoices', o.invoice_file)), name: `invoice-${o.number}.pdf` }; };
  on('client', 'GET', '/orders/:id/invoice', ({ company, p }) => {
    if (company.status !== 'approved') fail(403, 'Счета доступны после проверки компании менеджером');
    return invoice(get('SELECT * FROM orders WHERE id = ? AND company_id = ?', p.id, company.id));
  });

  /* ---------- менеджер ---------- */
  const companyOf = p => get("SELECT * FROM companies WHERE id = ? AND status <> 'unverified'", p.id) || fail(404, 'Компания не найдена');
  const orderOf = p => get('SELECT * FROM orders WHERE id = ?', p.id) || fail(404, 'Заказ не найден');
  on('manager', 'GET', '/admin/state', () => ({
    companies: all("SELECT * FROM companies WHERE status <> 'unverified' ORDER BY status = 'pending' DESC, id DESC").map(c => ({ ...companyView(c), webconf_state: c.webconf_state, tier: c.tier, discount: c.discount, note: c.note, created_at: c.created_at, users: all('SELECT name, phone, email FROM users WHERE company_id = ? ORDER BY id', c.id), prices: Object.fromEntries(fixedOf(c.id)), same_inn: all("SELECT id FROM companies WHERE inn = ? AND id <> ? AND status <> 'unverified'", c.inn, c.id).map(x => x.id), orders: get('SELECT count(*) n FROM orders WHERE company_id = ?', c.id).n })),
    orders: all('SELECT * FROM orders ORDER BY id DESC LIMIT 1000').map(o => orderView(db, o, { admin: true })),
    products: all('SELECT * FROM products ORDER BY active DESC, rowid'),
    problems: all('SELECT kind, count(*) AS n, max(error) AS error FROM outbox WHERE attempts > 0 GROUP BY kind'),
    services: { dadata: !!cfg.dadataToken, webconf: !!cfg.webconfUrl, telegram: !!cfg.tgToken, mail: !!cfg.smtpUrl, onec: !!cfg.onecUrl },
  }));
  on('manager', 'PATCH', '/admin/companies/:id', ({ p, b }) => {
    const c = companyOf(p), n = { status: b.status ?? c.status, tier: b.tier ?? c.tier, discount: b.discount ?? c.discount, note: 'note' in b ? str(b.note, 2000) : c.note, wc: 'webconf_id' in b ? str(b.webconf_id, 60) || null : c.webconf_id };
    if (!['pending', 'approved', 'blocked'].includes(n.status) || !TIERS.includes(n.tier)) fail(422, 'Неизвестный статус или уровень');
    if (typeof n.discount !== 'number' || !(n.discount >= 0 && n.discount < 100)) fail(422, 'Скидка от 0 до 99,9 %');
    let st = c.webconf_state; if (n.wc !== c.webconf_id) st = n.wc ? 'linked' : 'failed'; else if (st === 'claimed' && n.status === 'approved' && (c.status !== 'approved' || 'webconf_id' in b)) st = 'linked'; // менеджер проверил ID
    run('UPDATE companies SET status = ?, tier = ?, discount = ?, note = ?, webconf_id = ?, webconf_state = ? WHERE id = ?', n.status, n.tier, n.discount, n.note, n.wc, st, c.id);
    if (n.status === 'approved' && c.status !== 'approved') mailOpen(emails(c.id), c, n.tier);
    return { ok: true };
  });
  on('manager', 'PUT', '/admin/companies/:id/prices/:sku', ({ p, b }) => {
    const c = companyOf(p), v = kop(b.price ?? null); if (!get('SELECT 1 FROM products WHERE sku = ?', p.sku)) fail(404, 'Товар не найден');
    if (v === null) run('DELETE FROM company_prices WHERE company_id = ? AND sku = ?', c.id, p.sku);
    else run('INSERT INTO company_prices (company_id, sku, price) VALUES (?,?,?) ON CONFLICT DO UPDATE SET price = excluded.price', c.id, p.sku, v);
    return { ok: true };
  });
  on('manager', 'POST', '/admin/companies/:id/webconf', ({ p }) => {
    const c = companyOf(p); if (c.webconf_id) fail(409, 'ID уже привязан'); if (!cfg.webconfUrl) fail(409, 'API WebConfigurator ещё не подключён. Впишите ID вручную.');
    run("DELETE FROM outbox WHERE kind = 'webconf' AND company_id = ?", c.id); run("UPDATE companies SET webconf_state = 'pending' WHERE id = ?", c.id); box.add('webconf', {}, c.id);
    return { ok: true };
  });
  // Второй сотрудник той же компании: переносим его в уже проверенную запись
  on('manager', 'POST', '/admin/companies/:id/merge', ({ p, b }) => {
    const c = companyOf(p), to = companyOf({ id: Number.isInteger(b.into) ? b.into : null }); if (c.id === to.id || c.inn !== to.inn) fail(422, 'Объединить можно только компании с одним ИНН');
    db.tx(() => {
      if (to.status === 'approved' && c.status !== 'approved') mailOpen(emails(c.id), to, to.tier);
      if (!to.webconf_id && c.webconf_id) run('UPDATE companies SET webconf_id = ?, webconf_state = ? WHERE id = ?', c.webconf_id, c.webconf_state, to.id);
      if (c.note) run('UPDATE companies SET note = ? WHERE id = ?', [to.note, c.note].filter(Boolean).join('. '), to.id);
      run('UPDATE users SET company_id = ? WHERE company_id = ?', to.id, c.id); run("UPDATE orders SET company_id = ?, request_key = id || '-' || request_key WHERE company_id = ?", to.id, c.id);
      run('DELETE FROM companies WHERE id = ?', c.id);
    });
    return { ok: true };
  });
  on('manager', 'PATCH', '/admin/orders/:id', ({ p, b }) => {
    const o = orderOf(p);
    db.tx(() => {
      if (b.prices != null) {
        if (typeof b.prices !== 'object') fail(422, 'Неверный список цен');
        if (!['new', 'processing'].includes(o.status)) fail(409, 'Цены можно менять до выставления счёта');
        for (const [sku, v] of Object.entries(b.prices)) if (!run('UPDATE order_items SET price = ? WHERE order_id = ? AND sku = ?', kop(v), o.id, sku).changes) fail(422, `В заказе нет товара ${sku.slice(0, 60)}`);
        run('UPDATE orders SET updated_at = ? WHERE id = ?', stamp(), o.id); toOnec('order.updated', o.id);
      }
      if (b.status != null) setStatus(o, b.status, 'Менеджер');
    });
    return { ok: true };
  });
  on('manager', 'PUT', '/admin/orders/:id/invoice', async ({ p, raw, q }) => { await saveInvoice(orderOf(p), raw, q.get('number') || '', 'manager'); return { ok: true }; });
  on('manager', 'GET', '/admin/orders/:id/invoice', ({ p }) => invoice(orderOf(p)));
  on('manager', 'PATCH', '/admin/products/:sku', ({ p, b }) => { updateProduct(get('SELECT * FROM products WHERE sku = ?', p.sku) || fail(404, 'Товар не найден'), b); return { ok: true }; });
  on('manager', 'POST', '/admin/prices', ({ b }) => {
    if (!Array.isArray(b.rows) || b.rows.length > 5000) fail(422, 'Нет строк');
    const unknown = []; let n = 0;
    db.tx(() => { for (const r of b.rows) { const p = get('SELECT * FROM products WHERE sku = ?', str(r?.sku)); if (!p) unknown.push(str(r?.sku, 60)); else { updateProduct(p, r); n++; } } });
    return { updated: n, unknown };
  });

  /* ---------- 1С / ЭДО, ключ в заголовке X-Api-Key ---------- */
  const orderByNo = p => get('SELECT * FROM orders WHERE number = ?', p.number) || fail(404, 'Заказ не найден');
  on('api', 'GET', '/integration/orders', ({ q }) => {
    const since = new Date(q.get('since') || 0); if (isNaN(since)) fail(422, 'since: дата вида 2026-01-31T09:00:00.000Z');
    return { orders: all('SELECT * FROM orders WHERE updated_at > ? ORDER BY updated_at LIMIT 200', since.toISOString()).map(o => orderExport(db, o)) };
  });
  on('api', 'PATCH', '/integration/orders/:number', ({ p, b }) => { const o = orderByNo(p); db.tx(() => { if (str(b.external_id)) run('UPDATE orders SET external_id = ?, updated_at = ? WHERE id = ?', str(b.external_id, 100), stamp(), o.id); if (b.status != null) setStatus(o, b.status, '1С'); }); return { ok: true }; });
  on('api', 'PUT', '/integration/orders/:number/invoice', async ({ p, raw, q }) => { await saveInvoice(orderByNo(p), raw, q.get('number') || '', '1c'); return { ok: true }; });
  on('api', 'PUT', '/integration/products', ({ b }) => {
    if (!Array.isArray(b.items) || b.items.length > 5000) fail(422, 'Нужен массив items');
    const unknown = []; let n = 0;
    db.tx(() => { for (const i of b.items) { if (!i || typeof i !== 'object') fail(422, 'Строка items должна быть объектом'); const p = i.sku ? get('SELECT * FROM products WHERE sku = ?', str(i.sku)) : get('SELECT * FROM products WHERE code_1c = ?', str(i.code_1c)); if (!p) { unknown.push(str(i.sku || i.code_1c, 60)); continue; } const u = {}; for (const k of ['base', 'integrator', 'dealer']) if (k in i) u['price_' + k] = rubToKop(i[k]); if ('code_1c' in i) u.code_1c = i.code_1c; updateProduct(p, u); n++; } });
    return { updated: n, unknown };
  });

  /* ---------- HTTP ---------- */
  const body = (req, max) => new Promise((ok, no) => {
    const parts = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > max) { no(new Fail(413, 'Файл или запрос слишком большой')); req.pause(); } else parts.push(d); });
    req.on('end', () => ok(Buffer.concat(parts))); req.on('error', () => no(new Fail(400, 'Запрос прерван')));
  });
  let warned = false;
  const handle = async (req, url) => {
    if (!cfg.trustProxy && req.headers['x-forwarded-for'] && !warned) { warned = true; console.error('Сервер стоит за прокси, но TRUST_PROXY не равен 1: ограничения частоты считают всех клиентов одним'); }
    const ip = cfg.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() || req.socket.remoteAddress || '';
    let r, m; for (const x of R) if (x.method === req.method && (m = x.re.exec(url.pathname))) { r = x; break; }
    if (!r) fail(404, 'Нет такого адреса');
    let user, company;
    if (r.role === 'api' && !(cfg.integrationKey && same(String(req.headers['x-api-key'] || ''), cfg.integrationKey))) { limit('key ' + net(ip), 20, 3600e3); fail(401, 'Неверный ключ'); }
    const access = () => {
      user = r.role === 'api' ? null : auth(req); company = user?.company_id ? get('SELECT * FROM companies WHERE id = ?', user.company_id) : null;
      if (['user', 'client', 'manager'].includes(r.role) && !user) fail(401, 'Войдите в кабинет');
      if (r.role === 'client' && !company) fail(403, 'Это раздел клиента');
      if (r.role === 'manager' && !isManager(user)) fail(403, 'Раздел доступен менеджерам');
    };
    access();
    const pdf = /invoice$/.test(url.pathname) && req.method === 'PUT', raw = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await body(req, pdf ? 10 << 20 : ['manager', 'api'].includes(r.role) ? 2 << 20 : 100 << 10) : null;
    if (raw) access(); // пока шло тело запроса, менеджер мог закрыть доступ или сменить уровень
    let b = {}; if (raw && !pdf && raw.length) { try { b = JSON.parse(raw); } catch { fail(400, 'Неверный JSON'); } if (!b || typeof b !== 'object' || Array.isArray(b)) fail(400, 'Неверный JSON'); }
    let p; try { p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])); } catch { fail(400, 'Неверный адрес'); }
    return r.fn({ req, p, b, raw, q: url.searchParams, ip: net(ip), user, company });
  };
  const server = createServer(async (req, res) => {
    const o = req.headers.origin; res.setHeader('Vary', 'Origin'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    if (o && cfg.origins.includes(o)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH'); res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type'); res.setHeader('Access-Control-Max-Age', '600'); }
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    const json = (s, x) => { res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8', ...(s === 413 ? { Connection: 'close' } : {}) }).end(JSON.stringify(x)); };
    try {
      if (!URL.canParse(req.url, 'http://x')) fail(400, 'Неверный адрес');
      const x = await handle(req, new URL(req.url, 'http://x'));
      if (x.file) res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${x.name}"` }).end(x.file); else json(200, x);
    } catch (e) {
      if (e instanceof Fail) json(e.status, { error: e.message, ...e.extra });
      else { console.error(e); json(500, { error: 'Ошибка сервера. Попробуйте ещё раз.' }); }
    }
  });
  const clean = () => {
    const t = Date.now(); for (const [k, h] of hits) if (h.until < t) hits.delete(k);
    run('DELETE FROM sessions WHERE expires_at < ?', now()); run('DELETE FROM codes WHERE expires_at < ?', now()); run("DELETE FROM companies WHERE status = 'unverified' AND created_at < ?", later(-DAY));
    run('DELETE FROM outbox WHERE created_at < ?', later(-30 * DAY));
    // Заменённые счета и файлы от прерванных загрузок
    const dir = join(cfg.dataDir, 'invoices'), used = new Set(all('SELECT invoice_file f FROM orders WHERE invoice_file IS NOT NULL').map(x => x.f));
    for (const f of readdirSync(dir)) if (!used.has(f) && statSync(join(dir, f)).mtimeMs < t - DAY) unlinkSync(join(dir, f));
  };
  return { server, clean };
}
