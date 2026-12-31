// Обмен с 1С по CommerceML 2: стандартный «Обмен с сайтом», программировать в 1С ничего не нужно.
// Протокол: https://v8.1c.ru/tekhnologii/obmen-dannymi-i-integratsiya/standarty-i-formaty/protokol-obmena-s-saytom/
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { orderView, STATUS } from './orders.mjs';
import { TIERS, TIER_NAMES } from './prices.mjs';

export const PART = 10 << 20; // file_limit: больше 1С присылает частями
const TOTAL = 16 << 20, NODES = 4e5, DEPTH = 40, HOUR = 3600e3, SESSIONS = 5, COOKIE = 'dtexchange', ROOT = 'КоммерческаяИнформация';
const sha = s => createHash('sha256').update(s).digest('hex'), same = (a, b) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
class Bad extends Error {} // текст для 1С

/* ---------- XML ---------- */
export function decode(buf) {
  let enc = 'utf-8', b = buf;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  else { const m = /^\s*<\?xml[^>]*?encoding\s*=\s*["']([\w-]+)["']/i.exec(b.subarray(0, 200).toString('latin1')); if (m) enc = m[1].toLowerCase(); }
  if (!['utf-8', 'utf8', 'windows-1251', 'cp1251'].includes(enc)) throw new Bad(`Кодировка ${enc} не поддерживается, нужна UTF-8 или windows-1251`);
  try { return new TextDecoder(enc === 'cp1251' ? 'windows-1251' : enc, { fatal: true }).decode(b); } catch { throw new Bad('Текст файла не в той кодировке, что указана в заголовке'); }
}
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const plain = s => s.includes('&') ? s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));|&/gi, (_, d, h, n) => {
  if (n && Object.hasOwn(ENT, n)) return ENT[n];
  const c = d ? +d : h ? parseInt(h, 16) : 0; if (!c || c > 0x10ffff) throw new Bad('В файле есть неизвестные сущности XML'); return String.fromCodePoint(c);
}) : s;
// Узел: { n: имя, a: атрибуты, k: вложенные, t: текст }. DTD и свои сущности запрещены, поэтому раздуть файл нечем
export function parseXml(s) {
  const top = { n: '', a: {}, k: [], t: '' }, stack = [top]; let p = 0, nodes = 0; const broken = () => { throw new Bad('Файл XML повреждён или загружен не полностью'); };
  const end = (mark, from) => { const i = s.indexOf(mark, from); return i < 0 ? broken() : i; };
  while (p < s.length) {
    const cur = stack.at(-1);
    if (s[p] !== '<') { const e = s.indexOf('<', p), t = s.slice(p, e < 0 ? s.length : e); if (stack.length > 1) cur.t += plain(t); else if (t.trim()) broken(); p = e < 0 ? s.length : e; continue; }
    if (s.startsWith('<!--', p)) { p = end('-->', p + 4) + 3; continue; }
    if (s.startsWith('<![CDATA[', p)) { if (stack.length < 2) broken(); const e = end(']]>', p); cur.t += s.slice(p + 9, e); p = e + 3; continue; }
    if (s[p + 1] === '!') throw new Bad('DTD и сущности в файле запрещены');
    if (s[p + 1] === '?') { p = end('?>', p) + 2; continue; }
    if (s[p + 1] === '/') { const e = end('>', p); if (stack.length < 2 || s.slice(p + 2, e).trim() !== cur.n) broken(); stack.pop(); p = e + 1; continue; }
    let e = p + 1, q = ''; for (; e < s.length && (q || s[e] !== '>'); e++) { const c = s[e]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '<') broken(); } if (e >= s.length) broken();
    const self = s[e - 1] === '/', body = s.slice(p + 1, self ? e - 1 : e), m = /^[^\s/=<>"']+/.exec(body); if (!m || body.length > 1e4) broken();
    if (++nodes > NODES || stack.length > DEPTH) throw new Bad('Файл слишком большой. Выгружайте только товары магазина');
    // Имя атрибута ищем только с начала слова: иначе длинная строка без «=» разбирается квадратично и держит весь сервер
    const el = { n: m[0], a: {}, k: [], t: '' }; for (const x of body.slice(m[0].length).matchAll(/(?<![^\s"'])([^\s="']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) el.a[x[1]] = plain(x[2] ?? x[3]);
    cur.k.push(el); if (!self) stack.push(el); p = e + 1;
  }
  if (stack.length > 1 || top.k.length !== 1) broken();
  if (top.k[0].n !== ROOT) throw new Bad('Это не файл CommerceML'); return top.k[0];
}
const kid = (x, ...path) => path.reduce((e, n) => e?.k.find(k => k.n === n), x), kids = (x, n) => x ? x.k.filter(k => k.n === n) : [], val = (x, ...path) => kid(x, ...path)?.t.trim() || '';
const walk = function* (x, n) { for (const k of x.k) if (k.n === n) yield k; else yield* walk(k, n); };
// В XML 1.0 управляющие знаки запрещены даже в виде сущностей
const esc = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
const tag = (n, v) => v === null || v === undefined || v === '' ? '' : `<${n}>${v}</${n}>`, t = (n, v) => tag(n, esc(v));
const props = list => tag('ЗначенияРеквизитов', list.filter(x => x[1] !== '' && x[1] != null).map(([k, v]) => `<ЗначениеРеквизита>${t('Наименование', k)}${t('Значение', v)}</ЗначениеРеквизита>`).join(''));
const msk = iso => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(iso)).split(' ');
const rub = k => (k / 100).toFixed(2);

export function ordersXml(db, list) {
  const guid = db.prepare('SELECT external_1c_id FROM products WHERE sku = ?');
  const doc = o => {
    const v = orderView(db, o, { admin: true }), b = v.buyer, [date, time] = msk(o.created_at), noPrice = v.total === null;
    const note = [v.comment, noPrice && 'Цены уточняет менеджер: товары без цены выгружены с ценой 0'].filter(Boolean).join('\n');
    const buyer = `<Контрагент>${t('Ид', `duotec-company-${o.company_id}`)}${t('Наименование', b.name)}${t('ОфициальноеНаименование', b.name)}${t('ПолноеНаименование', b.name)}${t('Роль', 'Покупатель')}${t('ИНН', b.inn)}${t('КПП', b.kpp)}${b.inn.length === 10 ? t('ОГРН', b.ogrn) : ''}${b.legal_address ? `<ЮридическийАдрес>${t('Представление', b.legal_address)}</ЮридическийАдрес>` : ''}`
      + (b.account ? `<РасчетныеСчета><РасчетныйСчет>${t('НомерСчета', b.account)}<Банк>${t('Наименование', b.bank)}${t('СчетКорреспондентский', b.corr_account)}${t('БИК', b.bik)}</Банк></РасчетныйСчет></РасчетныеСчета>` : '')
      + `<Контакты><Контакт>${t('Тип', 'Почта')}${t('Значение', b.contact.email)}</Контакт><Контакт>${t('Тип', 'ТелефонРабочий')}${t('Значение', b.contact.phone)}</Контакт></Контакты><Представители><Представитель><Контрагент>${t('Отношение', 'Контактное лицо')}${t('Ид', `duotec-user-${o.user_id ?? 0}`)}${t('Наименование', b.contact.name)}</Контрагент></Представитель></Представители></Контрагент>`;
    const goods = v.items.map(i => `<Товар>${t('Ид', guid.get(i.sku).external_1c_id || i.sku)}${t('Артикул', i.sku)}${t('Наименование', i.name)}<БазоваяЕдиница Код="796" НаименованиеПолное="Штука" МеждународноеСокращение="PCE">шт</БазоваяЕдиница>${tag('ЦенаЗаЕдиницу', rub(i.price ?? 0))}${tag('Количество', String(i.qty))}${tag('Сумма', rub((i.price ?? 0) * i.qty))}${props([['ВидНоменклатуры', 'Товар'], ['ТипНоменклатуры', 'Товар']])}</Товар>`).join('');
    return `<Документ>${t('Ид', o.number)}${t('Номер', o.number)}${t('Дата', date)}${t('ХозОперация', 'Заказ товара')}${t('Роль', 'Продавец')}${t('Валюта', 'RUB')}${t('Курс', '1')}${tag('Сумма', rub(v.items.reduce((a, i) => a + (i.price ?? 0) * i.qty, 0)))}<Контрагенты>${buyer}</Контрагенты>${t('Время', time)}${t('Комментарий', note)}<Товары>${goods}</Товары>`
      + props([['Статус заказа', STATUS[o.status]], ['Статуса заказа ИД', o.status], ['Заказ оплачен', String(o.payment_status === 'paid')], ['Отменен', String(o.status === 'cancelled')], ['Финальный статус', String(['shipped', 'cancelled'].includes(o.status))], ['Дата изменения статуса', msk(o.updated_at).join(' ')], ['Номер по 1С', o.external_id], ['Номер счета', v.invoice?.number]]) + '</Документ>';
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<${ROOT} ВерсияСхемы="2.05" ДатаФормирования="${msk(new Date()).join('T')}">${list.map(doc).join('')}</${ROOT}>`;
}

/* ---------- разбор того, что прислала 1С ---------- */
const reqs = d => new Map([...kids(kid(d, 'ЗначенияРеквизитов'), 'ЗначениеРеквизита')].map(r => [val(r, 'Наименование').toLowerCase(), val(r, 'Значение')]));
const yes = v => /^(true|1|да)$/i.test(v || ''), num = s => { s = String(s).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? +s : NaN; };
const realDate = v => !!v && !/^0001-/.test(v) && !/^01\.01\.0001/.test(v);
const RANK = ['new', 'processing', 'invoiced', 'paid', 'assembling', 'shipped'];
const byName = new Map(Object.entries(STATUS).flatMap(([k, v]) => [[k, k], [v.toLowerCase(), k]]));

export function commerceml({ db, cfg, box, get, all, run, limit, editOrder, updateProducts }) {
  const sessions = new Map(), account = () => sha(cfg.onecLogin + '\0' + cfg.onecPassword);
  const note = (subject, error, to = 'Обмен с сайтом') => box.note('onec', to, subject, error ? 'failed' : 'sent', error && error.slice(0, 1000));
  const few = l => l.slice(0, 20).join(', ') + (l.length > 20 ? ` и ещё ${l.length - 20}` : '');

  /* ---------- вход ---------- */
  function login(req, ip) {
    if (!cfg.onecLogin || !cfg.onecPassword) throw Object.assign(new Bad('Обмен не настроен: задайте логин и пароль в панели менеджера'), { status: 401 });
    limit('cml ' + ip, 600, HOUR);
    const m = /^Basic ([\w+/=]+)$/i.exec(req.headers.authorization || ''), [, l = '', p = ''] = /^([^:]*):([^]*)$/.exec(m ? Buffer.from(m[1], 'base64').toString() : '') || [];
    const a = same(l, cfg.onecLogin), b = same(p, cfg.onecPassword); // обе проверки всегда: время ответа не подскажет, что неверно
    if (!a || !b) { limit('cmlbad ' + ip, 10, HOUR); throw Object.assign(new Bad('Неверный логин или пароль'), { status: 401 }); }
    // Номер сеанса всегда новый и свой: присланный в запросе не берём
    const id = randomBytes(32).toString('hex'), now = Date.now();
    for (const [k, s] of sessions) if (s.until < now) sessions.delete(k); while (sessions.size >= SESSIONS) sessions.delete(sessions.keys().next().value);
    sessions.set(sha(id), { until: now + HOUR, account: account(), files: new Map(), size: 0, types: new Map(), asked: [] });
    return `success\n${COOKIE}\n${id}`;
  }
  function session(req) {
    const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(req.headers.cookie || ''), s = m && sessions.get(sha(m[1]));
    if (!s || s.until < Date.now() || s.account !== account()) throw Object.assign(new Bad('Сеанс не начат или устарел. Сначала mode=checkauth'), { status: 401 });
    s.until = Date.now() + HOUR; return s;
  }

  /* ---------- каталог и цены ---------- */
  function catalog(s, root, file) {
    const list = [], unknown = [], doubt = [], found = new Map(), products = all('SELECT * FROM products'), sku = new Map(products.map(p => [p.sku.toLowerCase(), p])), guid = new Map(products.filter(p => p.external_1c_id).map(p => [p.external_1c_id.toLowerCase(), p]));
    const idOf = x => val(x, 'Ид').split('#')[0], label = x => (val(x, 'Артикул') || val(x, 'Наименование') || val(x, 'Ид')).slice(0, 60);
    const goods = kids(kid(root, 'Каталог', 'Товары'), 'Товар');
    for (const g of goods) {
      const p = sku.get(val(g, 'Артикул').toLowerCase()), id = idOf(g); if (!p || !id) { unknown.push(label(g)); continue; }
      if (found.has(p.sku)) { if (found.get(p.sku) !== id) { doubt.push(`артикул ${p.sku} у нескольких товаров`); found.set(p.sku, null); } } else found.set(p.sku, id);
    }
    const now = new Map(products.map(p => [p.sku, p.external_1c_id])); for (const [k, id] of found) if (id) now.set(k, id);
    for (const [k, id] of found) if (id) { if ([...now].some(([a, b]) => a !== k && b === id)) { doubt.push(`ID товара ${k} уже у другого`); continue; } if (products.find(p => p.sku === k).external_1c_id !== id) list.push([sku.get(k.toLowerCase()), { external_1c_id: id }]); }
    // Виды цен бывают и в каталоге, и в предложениях; помним их весь сеанс
    for (const x of walk(root, 'ТипЦены')) if (val(x, 'Ид')) s.types.set(val(x, 'Ид'), val(x, 'Наименование'));
    const wanted = new Map(TIERS.filter(t => cfg.priceTypes[t]).map(t => [cfg.priceTypes[t].trim().toLowerCase(), t])), offers = [...walk(root, 'Предложение')], prices = new Map(), odd = new Set(); let any = false;
    const linked = new Map([...found].filter(([, id]) => id).map(([k, id]) => [id.toLowerCase(), sku.get(k.toLowerCase())]));
    for (const o of offers) {
      const id = idOf(o).toLowerCase(), p = guid.get(id) || linked.get(id) || sku.get(val(o, 'Артикул').toLowerCase()), list = kids(kid(o, 'Цены'), 'Цена'); if (!p) { unknown.push(label(o)); continue; }
      for (const c of list) {
        const type = (s.types.get(val(c, 'ИдТипаЦены')) || '').trim().toLowerCase(); any = true;
        for (const [name, tier] of wanted) if (name === type) {
          const v = num(val(c, 'ЦенаЗаЕдиницу')), cur = val(c, 'Валюта').toLowerCase().replace(/\.$/, ''), k = `${p.sku} ${tier}`, kop = Math.round(v * 100);
          if (cur && !['rub', 'руб', 'rur', '643', '₽'].includes(cur)) { odd.add(`${p.sku}: валюта ${val(c, 'Валюта').slice(0, 10)}`); continue; }
          if (val(c, 'Коэффициент') && num(val(c, 'Коэффициент')) !== 1) { odd.add(`${p.sku}: цена не за штуку`); continue; }
          if (!(kop > 0 && kop <= 1e11)) { if (v !== 0) odd.add(`${p.sku}: неверная цена`); continue; } // 0 в 1С значит «цены нет»
          if (prices.has(k) && prices.get(k)?.[2] !== kop) { odd.add(`${p.sku}: у характеристик разные цены, ${TIER_NAMES[tier]}`); prices.set(k, null); } else if (!prices.has(k)) prices.set(k, [p, tier, kop]);
        }
      }
    }
    // Две колонки могут брать один вид цен: тогда wanted хранит последнюю, остальные копируем
    for (const x of [...prices.values()]) if (x) for (const t of TIERS) if (t !== x[1] && (cfg.priceTypes[t] || '').trim().toLowerCase() === cfg.priceTypes[x[1]].trim().toLowerCase()) prices.set(`${x[0].sku} ${t}`, [x[0], t, x[2]]);
    for (const x of prices.values()) if (x && x[0][`price_${x[1]}`] !== x[2]) list.push([x[0], { [`price_${x[1]}`]: x[2] }]);
    const changes = updateProducts(list).length, ids = list.filter(x => 'external_1c_id' in x[1]).length;
    const names = new Set([...s.types.values()].map(x => x.trim().toLowerCase())), lost = any ? [...wanted.keys()].filter(x => !names.has(x)) : [];
    const trouble = [unknown.length && `нет в магазине: ${few([...new Set(unknown)])}`, doubt.length && few(doubt), odd.size && few([...odd]), any && !wanted.size && 'цены пропущены: в панели не указаны названия видов цен', lost.length && `в файле нет вида цен: ${few(lost)}`].filter(Boolean).join('; ');
    const text = `${file}: новых ID ${ids}, изменено цен ${changes}`; if (list.length || trouble) note(text, trouble || null, `Каталог, ${file}`); return trouble ? `${text}. ${trouble}` : text;
  }

  /* ---------- заказы из 1С ---------- */
  function documents(root) {
    let done = 0; const trouble = [], docs = kids(root, 'Документ').concat(kids(root, 'Контейнер').flatMap(c => kids(c, 'Документ')));
    for (const d of docs) {
      const r = reqs(d), op = val(d, 'ХозОперация').toLowerCase(), related = /отпуск|отгрузка|реализация/.test(op) ? 'ship' : /оплата|выплата/.test(op) ? 'pay' : '';
      const key = related ? [val(d, 'Основание')] : [val(d, 'Ид'), val(d, 'Номер')], o = key.map(k => k && get('SELECT * FROM orders WHERE number = ? OR external_id = ? ORDER BY number = ? DESC, id DESC LIMIT 1', k, k, k)).find(Boolean), name = (val(d, 'Номер') || val(d, 'Ид')).slice(0, 60);
      if (!o) { trouble.push(`заказ ${name} не найден`); continue; }
      const off = yes(r.get('пометкаудаления')) || yes(r.get('отменен')), held = r.get('проведен') === undefined || yes(r.get('проведен')), b = {}; let next = '';
      if (related) { if (off || !held) continue; const sum = num(val(d, 'Сумма')), total = orderView(db, o, { admin: true }).total; if (related === 'pay') { if (total === null || !(Math.round(sum * 100) >= total)) { trouble.push(`${o.number}: оплата не на всю сумму`); continue; } next = 'paid'; } else next = 'shipped'; }
      else {
        const doc = r.get('номер по 1с'); if (doc) b.external_id = doc;
        const paid = realDate(r.get('дата оплаты по 1с')) || !!r.get('номер оплаты по 1с') || yes(r.get('заказ оплачен')), shipped = realDate(r.get('дата отгрузки по 1с')) || !!r.get('номер отгрузки по 1с');
        const own = byName.get((r.get('статуса заказа ид') || '').toLowerCase()) || byName.get((r.get('статус заказа') || '').toLowerCase());
        next = off || own === 'cancelled' ? 'cancelled' : shipped ? 'shipped' : [paid && 'paid', own].filter(Boolean).sort((x, y) => RANK.indexOf(y) - RANK.indexOf(x))[0] || '';
        if (paid) b.payment_status = 'paid';
      }
      // Статус двигаем только вперёд: 1С возвращает и старые статусы, о которых узнала в прошлый раз
      if (next === 'cancelled' ? ['shipped', 'cancelled'].includes(o.status) : o.status === 'cancelled' || RANK.indexOf(next) <= RANK.indexOf(o.status)) { if (next === 'paid') b.payment_status = 'paid'; next = ''; }
      if (next === 'invoiced' && !o.invoice_file) { trouble.push(`${o.number}: статус «${STATUS.invoiced}» без файла счёта`); next = ''; }
      if (next) b.status = next;
      if (o.status === 'cancelled' && b.payment_status) delete b.payment_status;
      if (!Object.keys(b).length) continue;
      try { db.tx(() => editOrder(o, b, '1С')); if (get('SELECT updated_at u FROM orders WHERE id = ?', o.id).u !== o.updated_at) done++; } catch (e) { if (!e.status) throw e; trouble.push(`${o.number}: ${e.message}`); }
    }
    if (done || trouble.length) note(`Заказы: изменено ${done}`, few(trouble) || null, 'Заказы из 1С');
    return `изменено заказов ${done}${trouble.length ? `. ${few(trouble)}` : ''}`;
  }

  /* ---------- запросы ---------- */
  const load = (s, type, file, buf) => { try { const root = parseXml(decode(buf)); return type === 'sale' ? documents(root) : catalog(s, root, file); } catch (e) { if (e instanceof Bad || e.status) note(`${file}: не загружен`, e.message, `Файл ${file}`); throw e; } };
  const drop = (s, k) => { s.size -= s.files.get(k)?.reduce((n, b) => n + b.length, 0) || 0; s.files.delete(k); };
  const handle = (q, s, raw, method) => {
    const type = q.get('type'), mode = q.get('mode'), file = (q.get('filename') || '').split(/[\\/]/).at(-1).replace(/[^\p{L}\d._ -]/gu, '').slice(0, 80), key = `${type}/${file}`;
    if (mode === 'init') { s.files.clear(); s.size = 0; return `zip=no\nfile_limit=${PART}`; }
    if (mode === 'file') {
      if (method !== 'POST' || !file) throw new Bad('Файл передают методом POST с именем filename');
      if (!/\.xml$/i.test(file)) return 'success'; // картинки и вложения магазину не нужны
      const parts = s.files.get(key) || []; if ((s.size += raw.length) > TOTAL) { s.files.clear(); s.size = 0; throw new Bad(`Файлы больше ${TOTAL >> 20} МБ. Выгружайте только товары магазина`); }
      parts.push(raw); s.files.set(key, parts); if (type === 'catalog') return 'success';
      // Для заказов отдельной команды импорта нет: загружаем, как только файл пришёл целиком
      const all = Buffer.concat(parts), tail = all.subarray(-200), closed = Buffer.from(`</${ROOT}>`); if (!tail.includes(closed) && !new TextDecoder('windows-1251').decode(tail).includes(`</${ROOT}>`)) return 'success';
      drop(s, key); return `success\n${load(s, type, file, all)}`;
    }
    if (mode === 'import') { const parts = s.files.get(key); if (!parts) { if (type === 'sale') return 'success'; throw new Bad(`Файл ${file} не загружен`); } drop(s, key); return `success\n${load(s, type, file, Buffer.concat(parts))}`; }
    if (type === 'sale' && mode === 'query') {
      // Отменённый заказ, о котором 1С не знает, ей не нужен
      const list = all("SELECT * FROM orders WHERE cml_sent IS NULL AND status <> 'cancelled' OR cml_sent < updated_at ORDER BY id LIMIT 500"); s.asked = list.map(o => [o.updated_at, o.id]);
      return { xml: ordersXml(db, list) };
    }
    // Отмечаем то состояние, которое отдали: изменённое после query уйдёт в следующий раз
    if (type === 'sale' && mode === 'success') { db.tx(() => s.asked.forEach(x => run("UPDATE orders SET cml_sent = max(coalesce(cml_sent, ''), ?) WHERE id = ?", ...x))); s.asked = []; return 'success'; }
    if (type === 'catalog' && ['complete', 'deactivate'].includes(mode)) return 'success'; // «убрать лишнее»: магазин ничего не удаляет
    throw new Bad('Неизвестная команда');
  };
  const reply = (status, text, type = 'text/plain') => ({ status, file: Buffer.from(text), type: `${type}; charset=utf-8`, headers: status === 401 ? { 'WWW-Authenticate': 'Basic realm="1C"' } : status === 413 ? { Connection: 'close' } : {} });
  return async ({ req, q, ip, body }) => {
    try {
      if (!['sale', 'catalog'].includes(q.get('type'))) throw new Bad('Неизвестный тип обмена: нужен sale или catalog');
      if (q.get('mode') === 'checkauth') return reply(200, login(req, ip));
      const s = session(req), raw = req.method === 'POST' ? await body(PART + 1024) : null, x = handle(q, s, raw, req.method);
      return x.xml ? reply(200, x.xml, 'text/xml') : reply(200, x);
    } catch (e) {
      if (e instanceof Bad || e.status) return reply(e.status || 200, `failure\n${e.message}`);
      console.error('[1С]', e); return reply(500, 'failure\nОшибка сервера');
    }
  };
}
