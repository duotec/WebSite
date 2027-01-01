/* Демо магазина: тот же ответ, что у server/app.mjs, но всё хранится в этом браузере. Правила карточек, ролей и интеграций общие с сервером,
   их вставляет `npm run demo` из server/content.mjs и server/groups.mjs. Остальное меняется там и здесь вместе, расхождение ловит server/test/demo-parity.test.mjs.
   Письма, Telegram, 1С, WebConfigurator и ЭДО никуда не уходят: их точные тексты копятся в журнале s.log.
   Не имитируются: ответы 1С (/integration/*), публикация сайта и ограничение частоты запросов. Компании, цены, продавец и реквизиты выдуманы, карточки товаров настоящие, из data/*.json. window.DTDemo */
(() => {
const V = 7, NS = 'dt-demo-', KEY = NS + 'state', PDF = NS + 'pdf-', HINT = 'Демо: введите любые 6 цифр', MANAGER = 'manager@demo.ru';
// Сотрудники демо. Первый как в .env: его доступ в панели не изменить
const STAFF = [[MANAGER, 'Администратор', 'admin', 'env'], ['sales@demo.ru', 'Менеджер', 'manager'], ['editor@demo.ru', 'Редактор', 'editor'], ['author@demo.ru', 'Автор', 'author']];
const TIERS = { base: 'Базовый / РРЦ', installer: 'Монтажная организация', integrator: 'Интегратор', dealer: 'Дилер', partner: 'Партнёр / OEM' };
const TIER = Object.keys(TIERS), ROUND = [100, 1000, 5000, 10000], STATUS = ['new', 'processing', 'invoiced', 'paid', 'assembling', 'shipped', 'cancelled'];
const EDO_OPS = ['Диадок', 'Saby (СБИС)', 'Такском', 'Калуга Астрал', 'Другой']; // как в server/app.mjs
const EDO_ID = /^[\w.@-]{3,100}$/, edoCheck = (b, str, fail) => {
  const operator = str(b.operator, 40), id = str(b.id, 100).replace(/\s/g, ''), e = {};
  if (operator ? !EDO_OPS.includes(operator) : id) e.operator = 'Выберите оператора'; if (id && !EDO_ID.test(id)) e.id = 'Только латинские буквы, цифры, дефис и точка, от 3 знаков';
  if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e }); return { operator, id };
};
const REQ = ['kpp', 'ogrn', 'legal_address', 'bank', 'bik', 'account', 'corr_account'];
const DAY = 864e5, EMPTY = 'Заполните это поле', BAD_CODE = 'Код неверный или устарел. Проверьте его или запросите новый.';

class Fail extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const fail = (...a) => { throw new Fail(...a); };
const now = () => new Date().toISOString(), later = ms => new Date(Date.now() + ms).toISOString();
const text = (v, max) => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const str = (v, max = 200) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const rnd = n => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

/* >>> общий код из server/content.mjs и server/groups.mjs, вставляет `npm run demo`. Здесь не править */
// Содержимое сайта: роли сотрудников, карточки, история, предложения, фото и объявления. Без базы и без HTTP: хранилище D даёт вызывающий.
// Один код для сервера и демо: после правки запустите `npm run demo` в папке server, он вставит файл в ../src/shop-demo.js

/* ---------- роли ---------- */
const access = (() => {
  const ROLES = { author: 'Автор', editor: 'Редактор', manager: 'Менеджер', admin: 'Администратор' };
  const CAN = { author: ['cards.read', 'cards.propose'], editor: ['cards.read', 'cards.propose', 'cards.edit', 'publish', 'notices'], manager: ['cards.read', 'cards.propose', 'shop', 'prices', 'notices'], admin: ['cards.read', 'cards.propose', 'cards.edit', 'publish', 'shop', 'prices', 'notices', 'staff', 'integrations'] };
  const NO = { 'cards.read': 'Карточки видят только сотрудники', 'cards.propose': 'У вас нет права предлагать правки', 'cards.edit': 'Карточки меняет редактор. Вы можете отправить предложение', publish: 'Публикует сайт редактор или администратор', shop: 'Компании и заказы ведёт менеджер', prices: 'Цены и товары ведёт менеджер', notices: 'Объявления ведут редактор, менеджер и администратор', staff: 'Доступ сотрудников настраивает администратор', integrations: 'Настройки меняет администратор' };
  // me: кто меняет, old: запись сотрудника или null, env: роль задана в .env
  const check = ({ email, b, me, old, env, fail, okEmail, str }) => {
    const e = {}, n = { name: b.name === undefined && old ? old.name : str(b.name, 120), role: b.role ?? old?.role, active: b.active ?? old?.active ?? true };
    if (!okEmail(email)) e.email = 'Проверьте адрес, например name@company.ru'; if (!n.name) e.name = 'Заполните это поле';
    if (typeof n.role !== 'string' || !Object.hasOwn(ROLES, n.role)) e.role = 'Выберите роль'; if (typeof n.active !== 'boolean') e.active = 'Да или нет';
    if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
    if (env && (n.role !== old.role || !n.active)) fail(409, 'Этот доступ задан на сервере, в файле .env. Здесь его изменить нельзя');
    if (email === me && (n.role !== old?.role || !n.active)) fail(409, 'Свой доступ изменить нельзя. Попросите другого администратора');
    return n;
  };
  return { ROLES, CAN, NO, check };
})();

/* ---------- текст и названия ---------- */
const wording = (() => {
  const STATE = { active: 'Актуальная', support: 'На поддержке', archive: 'Снята с производства' }, TEXT = 300; // TEXT: предел значения
  // Замены в тексте: те же и в том же порядке, что в tools/import_xlsx.py
  const FIX = [['подъема', 'подъёма'], ['DuoTec', 'DuoTEC'], ['X-Line', 'X series'], ['защиты и температуры', 'защиты и температура'], ['подъёма кузова, стрелы, угла', 'подъёма кузова и стрелы, угла наклона'], ['Беспроводной контроль топлива без кабеля', 'Контроль уровня топлива по Bluetooth, без кабеля'], ['Высокоточный контроль холодовой цепи', 'Точный контроль температуры в холодовой цепи'], ['Детекция помех GPS/ГЛОНАСС', 'Обнаружение помех GPS / ГЛОНАСС'], ['р/сут', 'раза в сутки'], ['2.4 ГГц', '2,4 ГГц']];
  // Служебные символы убираем: сборка сайта прячет в них знаки разметки
  const line = s => String(s ?? '').replace(/(?<! ) *[\u0000-\u001f\u007f\u2028\u2029\ue000-\uf8ff]+ */g, ' ').trim(), clean = s => FIX.reduce((x, [a, b]) => x.replaceAll(a, b), line(s));
  // Описание: абзацы через пустую строку, строки «- » это список
  const area = s => String(s ?? '').replace(/\r\n?|[\u2028\u2029]/g, '\n').split('\n').map(x => clean(x).replace(/^[•–—-]\s+/, '- ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya' };
  const slug = s => s.toLowerCase().replace(/[а-яё]/g, c => LAT[c] ?? '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const NAME = { dtm: [/^DTM [A-Za-z0-9][A-Za-z0-9 .+-]{0,29}$/, 'Название начинается с «DTM», дальше латинские буквы и цифры, например DTM MT'], dta: [/^(DTA|ДУТ) [A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9 .+-]{0,29}$/, 'Название начинается с «DTA» или «ДУТ», дальше буквы и цифры, например DTA BAS'], special: [/^[^<>&"]{2,80}$/, 'Название от 2 до 80 знаков, без < > & и прямых кавычек'] };
  return { STATE, TEXT, SHORT: 160, ABOUT: 4000, line, clean, area, slug, NAME, same: (a, b) => a.toLowerCase() === b.toLowerCase() };
})();

/* ---------- картинки: размер и чистка. bytes: Uint8Array, ответ { type, ext, w, h, data } или null ---------- */
const picture = bytes => {
  const b = bytes, u16 = p => b[p] << 8 | b[p + 1], le = (p, n) => { let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + (b[p + i] ?? 0); return v; }, tag = p => String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
  const join = l => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of l) { o.set(x, p); p += x.length; } return o; };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    // JPEG: оставляем только то, что нужно для показа. EXIF, XMP, комментарии и всё после конца картинки выбрасываем
    const keep = [b.subarray(0, 2)]; let p = 2, w = 0, h = 0, scan = false;
    while (p + 1 < b.length) {
      if (b[p] !== 0xff) return null; while (b[p + 1] === 0xff) p++;
      const m = b[p + 1]; if (m === 0xd9) { keep.push(b.subarray(p, p + 2)); return w && h && scan ? { type: 'image/jpeg', ext: 'jpg', w, h, data: join(keep) } : null; }
      if (m < 0xc0 || m >= 0xd0 && m <= 0xd8 || p + 4 > b.length) return null; const len = u16(p + 2), end = p + 2 + len; if (len < 2 || end > b.length) return null;
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { if (w || len < 8) return null; h = u16(p + 5); w = u16(p + 7); }
      const icc = m === 0xe2 && String.fromCharCode(...b.subarray(p + 4, p + 15)) === 'ICC_PROFILE'; if (!(m >= 0xe1 && m <= 0xed || m === 0xef || m === 0xfe) || icc) keep.push(b.subarray(p, end));
      if (m !== 0xda) { p = end; continue; }
      let q = end; while (q + 1 < b.length && !(b[q] === 0xff && b[q + 1] !== 0 && !(b[q + 1] >= 0xd0 && b[q + 1] <= 0xd7))) q++; if (q + 1 >= b.length) return null;
      keep.push(b.subarray(end, q)); p = q; scan = true;
    }
    return null;
  }
  if (b.length > 30 && tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const end = Math.min(b.length, le(4, 4) + 8), keep = []; let p = 12, w = 0, h = 0, image = false; if (le(4, 4) + 8 > b.length) return null;
    while (p + 8 <= end) {
      const id = tag(p), len = le(p + 4, 4), d = p + 8, next = d + len + (len & 1); if (d + len > end) return null;
      if (id === 'ANIM' || id === 'ANMF') return null;
      if (id === 'VP8X') { if (len < 10) return null; const c = b.slice(p, next); c[8] &= 0x30; w = le(d + 4, 3) + 1; h = le(d + 7, 3) + 1; keep.push(c); } // остаются только прозрачность и профиль цвета
      else if (id === 'VP8 ' || id === 'VP8L') {
        if (image) return null; image = true; let x, y;
        if (id === 'VP8 ') { if (len < 10 || b[d + 3] !== 0x9d || b[d + 4] !== 1 || b[d + 5] !== 0x2a) return null; x = le(d + 6, 2) & 0x3fff; y = le(d + 8, 2) & 0x3fff; } else { if (len < 5 || b[d] !== 0x2f) return null; const v = le(d + 1, 4); x = v % 0x4000 + 1; y = Math.floor(v / 0x4000) % 0x4000 + 1; }
        if (w && (w !== x || h !== y)) return null; w = x; h = y; keep.push(b.subarray(p, next));
      } else if (id === 'ALPH' || id === 'ICCP') keep.push(b.subarray(p, next));
      p = next;
    }
    if (!image || !w || !h) return null; const body = join(keep), n = body.length + 4, head = new Uint8Array([82, 73, 70, 70, n & 255, n >> 8 & 255, n >> 16 & 255, n >> 24 & 255, 87, 69, 66, 80]);
    return { type: 'image/webp', ext: 'webp', w, h, data: join([head, body]) };
  }
  return null;
};

// Загрузка фото: проверенная и очищенная картинка или ошибка
const upload = (bytes, type, fail) => {
  if (bytes.length > upload.MAX) fail(413, upload.BIG);
  if (!['image/webp', 'image/jpeg'].includes(type)) fail(415, 'Подходят только фото WebP и JPEG');
  const p = picture(bytes); if (!p) fail(422, 'Файл не похож на целую картинку WebP или JPEG'); if (p.type !== type) fail(415, 'Содержимое файла не совпадает с его типом');
  if (p.w > 2000 || p.h > 2000) fail(422, `Фото ${p.w} × ${p.h} слишком большое. Длинная сторона: не больше 2000 точек`); return p;
};
upload.MAX = 1.5 * 2 ** 20; upload.BIG = 'Фото больше 1,5 МБ. Уменьшите его и загрузите ещё раз';

// Ссылка: https без логина в адресе или путь внутри сайта
const siteLink = s => { if (/[\s"'<>\\]/.test(s)) return false; if (/^\/(?!\/)/.test(s)) return true; try { const u = new URL(s); return /^https:\/\//i.test(s) && !u.username && !u.password && u.hostname.includes('.'); } catch { return false; } };

/* ---------- объявления ----------
   D: all(), one(id), add(n) → id, put(n), del(id), hit(id, 'views' | 'clicks'), touch() правка меняет файлы сайта, log(почта, строка).
   Вид и правила одни для панели, сайта и файла data/notices.json */
const notices = ({ D, fail, now, tiers }) => {
  const { line } = wording, PLACE = ['top', 'catalog', 'account'], TONE = ['promo', 'info', 'warn'], KEYS = ['title', 'text', 'link', 'place', 'tone', 'audience', 'from', 'to', 'enabled', 'closable', 'sort'];
  const NEW = { title: '', text: '', link: null, place: 'top', tone: 'info', audience: 'all', from: null, to: null, enabled: false, closable: true, sort: 0 }, HOLE = /\[[^\]]*\]/g, eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Время без пояса московское, храним UTC
  const goodTime = v => { const m = typeof v === 'string' && /^(20\d\d-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?)(Z|[+-]\d\d:\d\d)?$/.exec(v.trim()), t = m ? Date.parse(m[1] + (m[2] || '+03:00')) : NaN; return isNaN(t) ? undefined : new Date(t).toISOString(); };
  const good = n => {
    const e = {}, o = { ...n }, t = (k, max, v) => { if (typeof v !== 'string') { e[k] = 'Нужен текст'; return ''; } const x = line(v).replace(/ {2,}/g, ' '); if (x.length > max) e[k] = `Не длиннее ${max} знаков, сейчас ${x.length}`; return x; };
    o.title = t('title', 80, n.title ?? ''); o.text = t('text', 200, n.text ?? ''); if (!o.title && !o.text && !e.title && !e.text) e.title = 'Напишите заголовок или текст';
    if (n.link == null) o.link = null; else if (typeof n.link !== 'object' || Array.isArray(n.link)) e.link = 'Ссылка: label и url';
    else { const label = t('link', 40, n.link.label ?? ''), url = t('link', 300, n.link.url ?? ''); o.link = label || url ? { label, url } : null; if (o.link && !e.link) { if (!label) e.link = 'Напишите текст кнопки'; else if (!siteLink(url.replace(HOLE, 'x.x'))) e.link = 'Ссылка: https://… или страница сайта, например /catalog/'; } }
    if (!PLACE.includes(n.place)) e.place = 'Выберите место'; if (!TONE.includes(n.tone)) e.tone = 'Выберите характер'; if (!['all', 'guests', 'clients', ...tiers].includes(n.audience)) e.audience = 'Выберите, кому показать';
    else if (n.place === 'account' && n.audience === 'guests') e.audience = 'В кабинете гостей не бывает. Выберите клиентов или другое место';
    for (const k of ['from', 'to']) { o[k] = n[k] === null || n[k] === '' ? null : goodTime(n[k]); if (o[k] === undefined) e[k] = 'Дата и время вида 2026-01-31T09:00'; }
    if (!e.from && !e.to && o.from && o.to && o.to <= o.from) e.to = 'Конец должен быть позже начала';
    for (const k of ['enabled', 'closable']) if (typeof n[k] !== 'boolean') e[k] = 'Да или нет'; if (!Number.isSafeInteger(n.sort) || Math.abs(n.sort) > 1e6) e.sort = 'Важность: целое число';
    // Подсказки шаблона «[дата]» можно хранить в черновике, но не показывать людям
    if (n.enabled === true) for (const [k, v] of [['title', o.title], ['text', o.text], ['link', o.link && o.link.label + o.link.url]]) if (!e[k] && v && v.search(HOLE) >= 0) e[k] = 'Замените подсказки в квадратных скобках';
    const l = Object.values(e); if (l.length) fail(422, l.length > 1 ? 'Проверьте выделенные поля' : l[0], { fields: e }); return o;
  };
  const state = (n, at = now()) => !n.enabled ? 'draft' : n.to && n.to <= at ? 'ended' : n.from && n.from > at ? 'planned' : 'live';
  const view = n => ({ ...n, state: state(n) }), open = ({ id, rev, title, text, link, place, tone, from, to, closable, sort, updated_at }) => ({ id, rev, title, text, link, place, tone, from, to, closable, sort, updated_at });
  const order = l => l.sort((a, b) => b.sort - a.sort || ((b.from || b.updated_at) > (a.from || a.updated_at) ? 1 : -1));
  // Файлы сайта видят все, поэтому там только то, что и так показывают каждому или гостям
  const still = n => n.enabled && ['all', 'guests'].includes(n.audience) && n.place !== 'account', touch = (...l) => { if (l.some(n => n && still(n))) D.touch(); };
  const pick = b => { const odd = Object.keys(b).find(k => !KEYS.includes(k)); if (odd) fail(422, `Неизвестное поле ${odd.slice(0, 40)}`); return b; }, one = id => (/^\d{1,15}$/.test(id) && D.one(+id)) || fail(404, 'Объявление не найдено'), log = (who, n, what) => D.log(who.email, `Объявление «${n.title || n.text.slice(0, 60)}»: ${what}`);
  return {
    good, state, list: () => ({ notices: order(D.all()).map(view) }),
    create(b, who) {
      if (D.all().length >= 200) fail(409, 'Объявлений уже 200. Удалите старые'); const at = now(), n = { ...good({ ...NEW, ...pick(b) }), rev: 1, created_by: { email: who.email, name: who.name }, created_at: at, updated_at: at, views: 0, clicks: 0 };
      n.id = D.add(n); touch(n); log(who, n, n.enabled ? 'создано и включено' : 'создано'); return { notice: view(D.one(n.id)) };
    },
    edit(id, { rev, ...b }, who) {
      const old = one(id); if (!Number.isSafeInteger(rev)) fail(422, 'Нужна ревизия объявления rev'); if (rev !== old.rev) fail(409, 'Объявление уже изменил другой сотрудник', { notice: view(old) });
      const n = good({ ...old, ...pick(b) }), ch = KEYS.filter(k => !eq(n[k], old[k])); if (!ch.length) return { notice: view(old) };
      Object.assign(n, { rev: old.rev + 1, updated_at: now() }); D.put(n); touch(old, n); log(who, n, [...(ch.includes('enabled') ? [n.enabled ? 'включено' : 'выключено'] : []), ...(ch.some(k => k !== 'enabled') ? ['изменено'] : [])].join(' и ')); return { notice: view(D.one(n.id)) };
    },
    remove(id, who) { const n = one(id); D.del(n.id); touch(n); log(who, n, 'удалено'); return { ok: true }; },
    // Посетитель: гость, клиент с компанией или сотрудник. Уровень цен считаем только у проверенной компании
    shown: ({ user, company }) => ({ notices: order(D.all().filter(n => state(n) === 'live' && (n.audience === 'all' || (n.audience === 'guests' ? !user : !!company && (n.audience === 'clients' || company.status === 'approved' && company.tier === n.audience))))).map(open) }),
    // Только счётчики. Ответ один и тот же, есть такое объявление или нет
    hit(id, kind, count) { if (!['view', 'click'].includes(kind)) fail(422, 'kind: view или click'); const n = /^\d{1,15}$/.test(id) && D.one(+id); if (count && n && state(n) === 'live') D.hit(n.id, kind + 's'); return { ok: true }; },
    files: () => order(D.all().filter(n => still(n) && state(n) !== 'ended')).map(n => ({ ...open(n), audience: n.audience, enabled: true })),
  };
};

/* ---------- карточки ----------
   D: rows(вид), card(id), cards(вид?), addCard(c), putCard(c, прежняя), hasSku(sku), product(c), photo(id), touch(),
   addHistory(r), record(id), history({ card, before, after, limit }), addProposal(p), putProposal(p), proposal(id), proposals({ state, by }), judges() почты, active(почта).
   who: { email, name, can: [] }. Все изменения вызывающий делает одной транзакцией */
const content = ({ D, fail, now, mail, panel }) => {
  const { STATE, TEXT, SHORT, ABOUT, NAME, clean, line, area, slug, same } = wording, EMPTY = 'Заполните это поле', KEYS = ['name', 'series', 'status', 'replacement', 'sort', 'short', 'about', 'photos', 'special', 'cells'];
  const ID = { dtm: /^dtm-[a-z0-9][a-z0-9-]{0,40}$/, dta: /^(dta|dut)-[a-z0-9][a-z0-9-]{0,40}$/, special: /^[a-z][a-z0-9-]{1,40}$/ };
  // Карточка спецпроекта это раздел главной страницы, эти имена на ней и в адресах заняты
  const TAKEN = new Set(['dtm-x-line', 'dta-bws', 'main', 'nav', 'ask', 'bar', 'live', 'live-btn', 'pos', 'map', 'world', 'tip', 'cities', 'cmp', 'cmp-sub', 'compare', 'diff', 'csv', 'pdf', 'rfq', 'cab', 'day', 'day-r', 'ecosystem', 'open', 'special', 'rd', 'rd-block', 'in', 'lg', 'catalog', 'coverage', 'custom', 'partners', 'about', 'news', 'contacts', 'dta', 'equipment', 'custom-order', 'sq', 'k2', 'f1']);
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x), eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), can = (who, p) => who.can.includes(p), person = w => ({ email: w.email, name: w.name });
  const str = (v, max) => typeof v === 'string' ? line(v).slice(0, max) : '', bad = (field, msg) => fail(422, msg, { fields: { [field]: msg } });
  const rowName = (kind, i) => { const r = D.rows(kind)[i]; return r?.name ?? r; };

  /* ---------- вид наружу ---------- */
  const photos = l => l.map(p => { const x = D.photo(p.id); return { id: p.id, src: x?.src ?? '', w: x?.w ?? 0, h: x?.h ?? 0, alt: p.alt, ...(x?.builtin ? { builtin: true } : {}) }; });
  const product = (c, who) => { const p = D.product(c); return { active: !!p.active, has_price: p.price_base !== null, orders_open: p.orders_open, ...(can(who, 'prices') ? { price_base: p.price_base } : {}) }; };
  const view = (c, who) => ({ id: c.id, kind: c.kind, sku: c.sku, name: c.name, ...(c.kind === 'dtm' ? { series: c.series } : {}), status: c.status, replacement: c.replacement, ...(c.kind === 'special' ? { special: c.data } : { values: c.data }), short: c.short, about: c.about, photos: photos(c.photos), sort: c.sort, rev: c.rev, updated_at: c.updated_at, product: product(c, who) });
  // Подсказки к строке: что уже встречается у других моделей
  const rows = kind => {
    const cards = D.cards(kind);
    return D.rows(kind).map((r, i) => {
      const n = new Map(); for (const c of cards) n.set(c.data[i], (n.get(c.data[i]) || 0) + 1);
      const l = [...n].sort((a, b) => b[1] - a[1]), words = l.filter(([v]) => v !== '—').map(x => x[0]), base = typeof r === 'string' ? { group: 'Параметры', name: r } : r;
      return { ...base, type: words.length && words.every(v => /^(да|нет|есть)$/i.test(v)) ? 'bool' : words.length && l.slice(0, 6).reduce((a, x) => a + x[1], 0) >= cards.length * .9 ? 'select' : 'text', options: words.slice(0, 12) };
    });
  };
  const list = who => ({ dtm: { rows: rows('dtm'), cards: D.cards('dtm').map(c => view(c, who)) }, dta: { rows: rows('dta'), cards: D.cards('dta').map(c => view(c, who)) }, special: { cards: D.cards('special').map(c => view(c, who)) } });

  /* ---------- проверка полей ---------- */
  const goodName = (kind, raw) => { const n = clean(raw).replace(/\s+/g, ' '); if (!NAME[kind][0].test(n)) bad('name', NAME[kind][1]); return n; };
  const busyName = n => fail(409, `Карточка «${n}» уже есть`, { fields: { name: 'Такая карточка уже есть' } });
  const goodSeries = s => { const x = str(s, 10).toUpperCase(); if (!/^[A-Z][A-Z0-9]{0,2}$/.test(x)) bad('series', 'Серия: латинская буква, можно с цифрой, например M или C4'); return x; };
  const goodSort = v => { if (!Number.isSafeInteger(v) || Math.abs(v) > 1e9) bad('sort', 'Порядок: целое число'); return v; };
  const goodCell = (kind, i, v) => {
    if (typeof v !== 'string') fail(422, 'Нужен текст'); if (v.length > TEXT) fail(422, `«${rowName(kind, i)}»: не длиннее ${TEXT} знаков`);
    v = clean(v) || '—'; if (i === 1 && v === '—') fail(422, `Заполните «${rowName(kind, 1)}»: этот текст стоит под названием на сайте`); return v;
  };
  const goodValues = (kind, v) => { const n = D.rows(kind).length; if (!Array.isArray(v) || v.length !== n || v.some(x => typeof x !== 'string')) fail(422, `Нужны все параметры: ${n}`); return v.map((x, i) => goodCell(kind, i, x)); };
  const goodText = (key, v, max, fix) => { if (v === null) v = ''; if (typeof v !== 'string') bad(key, 'Нужен текст'); const x = fix(v); if (x.length > max) bad(key, `Не длиннее ${max} знаков, сейчас ${x.length}`); return x; };
  const goodPhotos = v => {
    if (!Array.isArray(v) || v.length > 10) bad('photos', 'Не больше 10 фото');
    const l = v.map(x => { if (!isObj(x) || typeof x.id !== 'string' || !D.photo(x.id)) bad('photos', 'Фото не найдено. Загрузите его ещё раз'); const alt = line(typeof x.alt === 'string' ? x.alt : ''); if (alt.length > 200) bad('photos', 'Подпись к фото не длиннее 200 знаков'); return { id: x.id, alt }; });
    if (new Set(l.map(x => x.id)).size !== l.length) bad('photos', 'Это фото уже есть в карточке'); return l;
  };
  const link = s => { try { const u = new URL(s); return ['http:', 'https:'].includes(u.protocol) && !/[\s"'<>\\]/.test(s) && !u.username; } catch { return false; } };
  const goodSpecial = s => {
    if (!isObj(s)) fail(422, 'Заполните карточку спецпроекта');
    const e = {}, t = (k, max) => { const x = typeof s[k] === 'string' ? clean(s[k]) : ''; if (x.length > max) e[k] = `Не длиннее ${max} знаков`; return x; }, o = { icon: /^[a-z0-9]{0,20}$/.test(s.icon ?? '') ? s.icon ?? '' : '', title: t('title', 80), name: t('name', 200), badge: t('badge', 120), text: t('text', 2000), tags: [], cert: null, docs: t('docs', 500) };
    if (!o.title) e.title = EMPTY; if (!o.name) e.name = EMPTY; if (!o.text) e.text = EMPTY;
    if (s.tags != null) { if (!Array.isArray(s.tags) || s.tags.length > 12 || s.tags.some(x => typeof x !== 'string' || x.length > 60)) e.tags = 'До 12 меток, каждая до 60 знаков'; else o.tags = s.tags.map(clean).filter(Boolean); }
    if (s.cert != null) { const c = Array.isArray(s.cert) ? s.cert.map(x => typeof x === 'string' ? clean(x) : '') : []; if (c.some(x => x.length > 300)) e.cert = 'Не длиннее 300 знаков'; else if (c.length !== 2 || !c[0] !== !c[1]) e.cert = 'Заполните название документа и его номер или оставьте оба поля пустыми'; else if (c[0]) o.cert = c; }
    if (o.docs && !link(o.docs)) e.docs = 'Ссылка должна начинаться с https://';
    if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
    return o;
  };
  // Статус и замена на готовом наборе карточек: в одной правке можно снять модель и сразу переставить тех, у кого она была заменой.
  // Для DTM снятая модель без замены запрещена, у модулей замена по желанию, у спецпроектов её нет
  const goodStatus = (c, all) => {
    if (c.status === 'active' || c.kind === 'special') { c.replacement = null; return; }
    const used = all.filter(x => x.replacement === c.id && x.id !== c.id).sort((a, b) => a.sort - b.sort).map(({ id, name }) => ({ id, name })); if (used.length) fail(409, `${c.name} указана как замена у ${used.map(x => x.name).join(', ')}. Сначала выберите им другую замену`, { fields: { status: `Её советуют вместо: ${used.map(x => x.name).join(', ')}` }, used_by: used });
    const r = c.replacement && all.find(x => x.id === c.replacement);
    if (!r && (c.replacement || c.kind === 'dtm')) bad('replacement', 'Выберите модель на замену');
    if (r && (r.kind !== c.kind || r.id === c.id || r.status !== 'active')) bad('replacement', 'Заменой может быть только другая актуальная модель');
  };
  const state = s => { if (typeof s !== 'string' || !Object.hasOwn(STATE, s)) bad('status', 'Неизвестный статус'); return s; };

  /* ---------- правка ---------- */
  // edits: [[карточка, поля]]. Возвращает новые карточки и все ошибки сразу
  const plan = edits => {
    const next = new Map(D.cards().map(c => [c.id, c])), errs = [], turn = [];
    const at = (c, field, fn, row) => { try { fn(); } catch (e) { if (!e.status) throw e; errs.push({ id: c.id, field, ...(row === undefined ? {} : { row }), text: Object.values(e.extra?.fields || {})[0] || e.message, e }); } };
    for (const [old, b] of edits) {
      const c = { ...old }, set = (k, f) => { if (b[k] !== undefined) at(c, k, () => { c[k] = f(b[k]); }); }; next.set(c.id, c);
      set('name', v => goodName(c.kind, v)); if (c.kind === 'dtm') set('series', goodSeries); set('sort', goodSort);
      set('short', v => goodText('short', v, SHORT, clean)); set('about', v => goodText('about', v, ABOUT, area)); set('photos', goodPhotos);
      if (c.kind === 'special') { if (b.special !== undefined) at(c, 'special', () => { if (!isObj(b.special)) goodSpecial(null); c.data = goodSpecial({ ...c.data, ...b.special }); }); }
      else {
        if (b.values !== undefined) at(c, 'values', () => { c.data = goodValues(c.kind, b.values); if (c.kind === 'dtm') c.data[0] = old.data[0]; });
        if (b.cells !== undefined) { if (!isObj(b.cells)) fail(422, 'cells: номера строк и значения'); c.data = [...c.data]; for (const [k, v] of Object.entries(b.cells)) { const i = /^\d{1,2}$/.test(k) ? +k : -1; at(c, 'cells', () => { if (i < 0 || i >= c.data.length) fail(422, 'Нет такой строки'); if (c.kind === 'dtm' && !i) fail(422, 'Меняется вместе со статусом'); c.data[i] = goodCell(c.kind, i, v); }, i < 0 ? k.slice(0, 20) : i); } }
      }
      if (b.status !== undefined || b.replacement !== undefined) { turn.push(c); at(c, 'status', () => { c.status = state(b.status ?? c.status); if (b.replacement !== undefined) c.replacement = b.replacement === null || b.replacement === '' ? null : str(b.replacement, 80) || '?'; if (c.status === 'active' || c.kind === 'special') c.replacement = null; if (c.kind === 'dtm') c.data = [STATE[c.status], ...c.data.slice(1)]; }); }
    }
    const all = [...next.values()];
    for (const [old] of edits) { const c = next.get(old.id); if (c.name !== old.name && all.some(x => x !== c && x.kind === c.kind && same(x.name, c.name))) at(c, 'name', () => busyName(c.name)); }
    for (const c of turn) if (!errs.some(x => x.id === c.id && x.field === 'status')) { const n = errs.length; at(c, 'status', () => goodStatus(c, all)); if (errs.length > n && errs[n].e.extra?.fields?.replacement) errs[n].field = 'replacement'; }
    return { next, errs };
  };
  // Что изменилось: [{ field, row?, from, to }]. У спецпроекта только изменённые поля
  const diff = (a, b) => {
    const l = ['name', 'series', 'status', 'replacement', 'sort', 'short', 'about', 'photos'].filter(k => !eq(a[k], b[k])).map(field => ({ field, from: a[field], to: b[field] }));
    if (a.kind === 'special') { const k = Object.keys(b.data).filter(k => !eq(a.data[k] ?? null, b.data[k] ?? null)), of = d => Object.fromEntries(k.map(x => [x, d[x] ?? null])); if (k.length) l.push({ field: 'special', from: of(a.data), to: of(b.data) }); }
    else b.data.forEach((v, row) => { if (v !== a.data[row] && (row || a.kind !== 'dtm')) l.push({ field: 'cells', row, from: a.data[row], to: v }); });
    return l;
  };
  const back = (changes, side) => { const b = {}; for (const c of changes) if (c.row === undefined) b[c.field] = c[side]; else (b.cells ??= {})[c.row] = c[side]; return b; };
  const shown = c => c.field === 'photos' ? { ...c, from: photos(c.from), to: photos(c.to) } : c;
  // Что было в поле при ревизии rev и кто менял его после. null: не трогали или вернули как было
  const moved = (c, rev, ch) => {
    const now1 = diffKey(c, ch), log = D.history({ card: c.id, after: rev }).map(r => ({ r, x: r.changes.find(x => x.field === ch.field && x.row === ch.row) })).filter(o => o.x); if (!log.length) return null;
    if (ch.field !== 'special') return eq(log[0].x.from, now1) ? null : { theirs: now1, yours: ch.to, by: log.at(-1).r.by, at: log.at(-1).r.at };
    const k = Object.keys(ch.to).filter(k => { const o = log.find(o => k in o.x.from); return o && !eq(o.x.from[k], now1[k] ?? null); }), of = d => Object.fromEntries(k.map(x => [x, d[x] ?? null])), last = log.findLast(o => k.some(x => x in o.x.to))?.r;
    return k.length ? { theirs: of(now1), yours: of(ch.to), by: last.by, at: last.at } : null;
  };
  const diffKey = (c, ch) => ch.field === 'special' ? c.data : ch.field === 'cells' ? c.data[ch.row] : c[ch.field];
  const clash = (edits, next) => edits.flatMap(([old, , rev]) => diff(old, next.get(old.id)).flatMap(ch => { const m = moved(old, rev, ch); if (!m) return []; const pic = ch.field === 'photos'; return [{ id: old.id, name: old.name, field: ch.field, ...(ch.row === undefined ? {} : { row: ch.row }), yours: pic ? photos(m.yours) : m.yours, theirs: pic ? photos(m.theirs) : m.theirs, by: m.by, at: m.at }]; }));
  const told = l => fail(409, `Пока вы правили, это уже изменили: ${l.slice(0, 3).map(c => `${c.name}, ${c.row === undefined ? { name: 'название', series: 'серия', status: 'статус', replacement: 'замена', sort: 'порядок', short: 'краткое описание', about: 'описание', photos: 'фото', special: 'поля спецпроекта' }[c.field] : rowName(D.card(c.id).kind, c.row)}`).join('; ')}${l.length > 3 ? ` и ещё ${l.length - 3}` : ''}`, { conflicts: l });
  // o: { by, kind, note, decided_by }. Одна запись истории на карточку
  const write = (edits, next, o) => {
    const out = { cards: [], changes: [] };
    for (const [old] of edits) {
      const c = next.get(old.id), ch = diff(old, c); if (!ch.length) continue; c.rev = old.rev + 1; c.updated_at = now(); D.putCard(c, old);
      D.addHistory({ at: c.updated_at, by: person(o.by), card: c.id, name: c.name, kind: o.kind, note: o.note || '', changes: ch, rev: c.rev, decided_by: o.decided_by ? person(o.decided_by) : null });
      out.cards.push(c); out.changes.push(...ch.map(x => ({ id: c.id, name: c.name, ...x })));
    }
    if (out.cards.length) D.touch(); return out;
  };
  const answer = (r, who) => ({ cards: r.cards.map(c => view(c, who)), changes: r.changes.map(shown) });
  const wrong = l => fail(422, l.length > 1 ? `Не сохранили, ошибок: ${l.length}` : l[0].text, { errors: l.map(({ e, ...x }) => x) });

  // Правка из таблицы: несколько моделей, всё или ничего
  const batch = (b, who) => {
    if (!Array.isArray(b.changes) || !b.changes.length || b.changes.length > 300) fail(422, 'Нужен список правок changes: от 1 до 300 моделей');
    const seen = new Set(), errs = [], edits = [], note = str(b.note, 500), force = b.force === true;
    for (const x of b.changes) {
      if (!isObj(x) || typeof x.id !== 'string') fail(422, 'В каждой правке нужен id карточки'); if (seen.has(x.id)) fail(422, `Карточка ${x.id.slice(0, 60)} указана дважды`); seen.add(x.id);
      const { id, rev, ...f } = x, c = D.card(id), odd = Object.keys(f).find(k => !KEYS.includes(k)); if (!c) { errs.push({ id: id.slice(0, 80), field: 'id', text: 'Карточка не найдена' }); continue; }
      if (odd) fail(422, `Неизвестное поле ${odd.slice(0, 40)}`); if (!Number.isSafeInteger(rev) && !force) fail(422, 'Нужна ревизия карточки rev'); edits.push([c, f, rev]);
    }
    const p = plan(edits), bads = [...errs, ...p.errs]; if (bads.length) wrong(bads);
    if (!force) { const l = clash(edits, p.next); if (l.length) told(l); }
    if (b.dry === true) return answer({ cards: edits.map(([o]) => p.next.get(o.id)), changes: edits.flatMap(([o]) => diff(o, p.next.get(o.id)).map(x => ({ id: o.id, name: p.next.get(o.id).name, ...x }))) }, who);
    if (!can(who, 'cards.edit')) return { proposal: propose(edits.map(([o]) => ({ id: o.id, name: o.name, changes: diff(o, p.next.get(o.id)) })).filter(x => x.changes.length), note, who) };
    return answer(write(edits, p.next, { by: who, kind: 'edit', note }), who);
  };
  // Правка одной карточки. rev по желанию: без него работает как раньше, последний прав
  const edit = (id, { rev, note, force, ...b }, who) => {
    const c = D.card(id) || fail(404, 'Карточка не найдена'), edits = [[c, b, rev]], p = plan(edits); if (p.errs.length) throw p.errs[0].e;
    if (rev !== undefined && force !== true) { if (!Number.isSafeInteger(rev)) fail(422, 'rev: целое число'); const l = clash(edits, p.next); if (l.length) told(l); }
    if (!can(who, 'cards.edit')) return { ok: true, proposal: propose([{ id: c.id, name: c.name, changes: diff(c, p.next.get(c.id)) }], str(note, 500), who) };
    write(edits, p.next, { by: who, kind: 'edit', note: str(note, 500) }); return { ok: true, card: view(D.card(id), who) };
  };

  /* ---------- новая карточка ---------- */
  const last = kind => Math.max(0, ...D.cards(kind).map(c => c.sort));
  // Новая модель встаёт после последней актуальной своей серии
  const place = (kind, series) => { const l = D.cards(kind), i = l.findLastIndex(c => c.status === 'active' && c.series === series); if (i < 0) return last(kind) + 100; const a = l[i].sort, b = l[i + 1]?.sort ?? a + 200; return b - a > 1 ? Math.floor((a + b) / 2) : a; };
  const draft = b => {
    const kind = b.kind; if (typeof kind !== 'string' || !Object.hasOwn(NAME, kind)) bad('kind', 'Выберите вид карточки');
    const name = goodName(kind, b.name); if (D.cards(kind).some(c => same(c.name, name))) busyName(name);
    const id = b.id ? str(b.id, 60).toLowerCase() : slug(name); if (!ID[kind].test(id) || TAKEN.has(id)) bad(b.id ? 'id' : 'name', 'Из этого названия не получается адрес страницы. Выберите другое');
    if (D.card(id)) fail(409, `Адрес «${id}» занят другой карточкой`, { fields: { name: 'Адрес страницы занят другой карточкой' } });
    const sku = (str(b.sku, 60) || id).toUpperCase(); if (!/^[A-Z0-9][A-Z0-9._-]{1,39}$/.test(sku)) bad('sku', 'Артикул: латинские буквы, цифры, точка и дефис, от 2 до 40 знаков');
    if (D.hasSku(sku)) fail(409, `Артикул ${sku} уже есть`, { fields: { sku: 'Такой артикул уже есть' } });
    const key = name.replace('DTM ', '').toUpperCase(), series = kind === 'dtm' ? goodSeries(b.series || (key.startsWith('X') ? 'X' : key[0])) : null;
    const c = { id, kind, sku, name, series, status: state(b.status ?? 'active'), replacement: b.replacement ? str(b.replacement, 80) || '?' : null, data: kind === 'special' ? goodSpecial(b.special) : goodValues(kind, b.values), short: goodText('short', b.short ?? '', SHORT, clean), about: goodText('about', b.about ?? '', ABOUT, area), photos: goodPhotos(b.photos ?? []), sort: place(kind, series), rev: 1 };
    goodStatus(c, D.cards()); if (kind === 'dtm') c.data[0] = STATE[c.status]; return c;
  };
  const add = (b, o) => { const c = draft(b); c.updated_at = now(); D.addCard(c); D.addHistory({ at: c.updated_at, by: person(o.by), card: c.id, name: c.name, kind: o.kind, note: o.note || '', changes: [], rev: 1, decided_by: o.decided_by ? person(o.decided_by) : null }); D.touch(); return D.card(c.id); };
  const create = (b, who) => {
    if (can(who, 'cards.edit')) return { card: view(add(b, { by: who, kind: 'create', note: str(b.note, 500) }), who) };
    const c = draft(b); return { proposal: propose([{ id: null, name: c.name, create: { id: c.id, kind: c.kind, sku: c.sku, name: c.name, ...(c.series ? { series: c.series } : {}), status: c.status, replacement: c.replacement, ...(c.kind === 'special' ? { special: c.data } : { values: c.data }), short: c.short, about: c.about, photos: c.photos }, changes: [] }], str(b.note, 500), who) };
  };
  // Загрузка Excel: todo [[id, поля]], fresh новые карточки. Возвращает новые
  const importing = (todo, fresh, who) => { const edits = todo.map(([id, b]) => [D.card(id), b]), p = plan(edits); if (p.errs.length) throw p.errs[0].e; write(edits, p.next, { by: who, kind: 'import' }); return fresh.map(f => add(f, { by: who, kind: 'import' })); };

  /* ---------- история ---------- */
  const num = (v, name, d, max) => { if (v === null || v === undefined || v === '') return d; const n = +v; if (!Number.isSafeInteger(n) || n < 1) fail(422, `${name}: целое число больше нуля`); return max ? Math.min(n, max) : n; };
  const history = q => ({ rows: D.history({ card: q.get('card') || null, before: num(q.get('before'), 'before', null), limit: num(q.get('limit'), 'limit', 50, 200) }).map(({ rev, decided_by, ...r }) => ({ ...r, changes: r.changes.map(shown), ...(decided_by ? { decided_by } : {}) })) });
  const undo = (id, b, who) => {
    const r = D.record(num(id, 'id')) || fail(404, 'Запись не найдена'); if (!r.changes.length) fail(409, 'Создание карточки так не отменить. Переведите её в архив');
    const c = D.card(r.card), edits = [[c, back(r.changes, 'from'), r.rev]], p = plan(edits); if (p.errs.length) wrong(p.errs);
    if (b.force !== true) { const l = clash(edits, p.next); if (l.length) told(l); }
    return answer(write(edits, p.next, { by: who, kind: 'restore' }), who);
  };

  /* ---------- предложения ---------- */
  const HOUR = 36e5, RU = { open: 'ждёт решения', accepted: 'принято', rejected: 'отклонено', withdrawn: 'отозвано' };
  const stale = (p, x) => p.state !== 'open' ? null : ch => { const c = D.card(x.id), v = c && diffKey(c, ch); return !c || (ch.field === 'special' ? Object.keys(ch.from).some(k => !eq(v[k] ?? null, ch.from[k]) && !eq(v[k] ?? null, ch.to[k])) : !eq(v, ch.from) && !eq(v, ch.to)); };
  const proposalView = ({ mailed, ...p }) => ({ ...p, items: p.items.map(x => { const old = stale(p, x); return { ...x, ...(x.create ? { create: { ...x.create, photos: photos(x.create.photos) } } : {}), changes: x.changes.map(ch => ({ ...shown(ch), stale: !!old?.(ch) })) }; }) });
  const count = who => D.proposals({ state: 'open', by: can(who, 'cards.edit') ? null : who.email }).length;
  const propose = (items, note, who) => {
    if (!items.some(x => x.create || x.changes.length)) fail(422, 'Нет изменений: значения уже такие'); const mine = D.proposals({ by: who.email }); if (mine.filter(p => p.state === 'open').length >= 100) fail(409, 'У вас уже 100 предложений без ответа. Дождитесь решения редактора');
    const at = now(), quiet = mine.some(p => p.mailed && Date.parse(at) - Date.parse(p.at) < HOUR), to = quiet ? [] : D.judges().filter(e => e !== who.email);
    const p = { at, by: person(who), state: 'open', note, answer: '', decided_by: null, decided_at: null, items, mailed: to.length > 0 }; p.id = D.addProposal(p);
    for (const e of to) mail(e, 'новое предложение по карточкам', `${who.name} предлагает правки: ${items.slice(0, 10).map(x => x.name).join(', ')}${items.length > 10 ? ` и ещё ${items.length - 10}` : ''}.${note ? `\nПояснение: ${note}` : ''}\n\nПосмотреть и решить: ${panel}#review\n\nО следующих предложениях этого автора напишем не раньше чем через час.`);
    return proposalView(p);
  };
  const proposals = (q, who) => {
    const s = q.get('state') || 'open'; if (!['open', 'all'].includes(s)) fail(422, 'state: open или all');
    return { proposals: D.proposals({ state: s === 'open' ? 'open' : null, by: can(who, 'cards.edit') ? null : who.email }).slice(0, 300).map(proposalView) };
  };
  const openOne = (id, who) => { const p = D.proposal(num(id, 'id')); if (!p || !can(who, 'cards.edit') && p.by.email !== who.email) fail(404, 'Предложение не найдено'); if (p.state !== 'open') fail(409, `Предложение уже ${RU[p.state]}`); return p; };
  const close = (p, state, text, who) => {
    Object.assign(p, { state, answer: text, decided_by: person(who), decided_at: now() }); D.putProposal(p);
    if (p.by.email !== who.email && D.active(p.by.email)) mail(p.by.email, state === 'accepted' ? 'предложение принято' : 'предложение отклонено', `${who.name} ${state === 'accepted' ? 'принимает' : 'отклоняет'} ваше предложение: ${p.items.filter(x => !x.skipped).slice(0, 10).map(x => x.name).join(', ')}.${p.items.some(x => x.skipped) ? `\nНе вошло: ${p.items.filter(x => x.skipped).map(x => x.name).join(', ')}.` : ''}${text ? `\nОтвет: ${text}` : ''}\n\nПодробности: ${panel}#review`);
    return { ok: true, proposal: proposalView(p) };
  };
  const accept = (id, b, who) => {
    const p = openOne(id, who), only = b.only ?? p.items.map((_, i) => i); if (!Array.isArray(only) || !only.length || only.some(i => !Number.isInteger(i) || i < 0 || i >= p.items.length)) fail(422, 'only: номера моделей из предложения');
    const pick = p.items.filter((_, i) => only.includes(i)), o = { by: p.by, decided_by: who, kind: 'proposal', note: p.note };
    for (const x of pick) if (x.create) add(x.create, o);
    const edits = pick.filter(x => !x.create).map(x => [D.card(x.id), back(x.changes, 'to')]), q = plan(edits); if (q.errs.length) wrong(q.errs); write(edits, q.next, o);
    p.items = p.items.map((x, i) => only.includes(i) ? x : { ...x, skipped: true }); return close(p, 'accepted', wordsOf(b.answer), who);
  };
  const wordsOf = v => typeof v === 'string' ? area(v).slice(0, 1000) : '';
  const reject = (id, b, who) => { const p = openOne(id, who), t = wordsOf(b.answer); if (!t) bad('answer', 'Напишите автору, что исправить'); return close(p, 'rejected', t, who); };
  const withdraw = (id, who) => { const p = openOne(id, who); if (p.by.email !== who.email) fail(403, 'Отозвать предложение может только его автор'); Object.assign(p, { state: 'withdrawn', decided_by: person(who), decided_at: now() }); D.putProposal(p); return { ok: true, proposal: proposalView(p) }; };

  // Что изменилось с последней публикации. seen: карточка → ревизия на сайте, новой карточки там нет
  const unpublished = seen => D.cards().flatMap(c => {
    const rev = seen(c); if (rev === c.rev) return []; if (rev === null) return [{ id: c.id, name: c.name, n: 0 }];
    const first = new Map(); for (const r of D.history({ card: c.id, after: rev })) for (const x of r.changes) for (const [k, v] of x.field === 'special' ? Object.entries(x.from) : [[x.row ?? '', x.from]]) { const key = `${x.field}/${k}`; if (!first.has(key)) first.set(key, eq(v, x.field === 'special' ? c.data[k] ?? null : diffKey(c, x))); }
    const n = [...first.values()].filter(same => !same).length; return n ? [{ id: c.id, name: c.name, n }] : [];
  });
  // Файлы, на которые ещё ссылаются карточки, история или открытые предложения
  const usedPhotos = () => new Set([...D.cards().flatMap(c => c.photos), ...D.history({}).flatMap(r => r.changes.filter(x => x.field === 'photos').flatMap(x => [...x.from, ...x.to])), ...D.proposals({ state: 'open' }).flatMap(p => p.items.flatMap(x => [...x.create?.photos || [], ...x.changes.filter(c => c.field === 'photos').flatMap(c => c.to)]))].map(p => p.id));

  return { list, view, batch, edit, create, importing, history, undo, proposals, accept, reject, withdraw, count, unpublished, usedPhotos, photos };
};

/* ---------- журнал обновлений ----------
   Записи на странице «О компании». Сверху самые новые, запись без даты ниже остальных. Файл сайта: data/journal.json */
const news = ({ D, fail, now }) => {
  const { line } = wording, KEYS = ['tag', 'date', 'title', 'text', 'link', 'enabled'], NEW = { tag: '', date: '', title: '', text: '', link: null, enabled: false }, HOLE = /\[[^\]]*\]/g, eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), MAX = { tag: 24, title: 90, text: 400 };
  // 31.01.2026, 2026-01-31 или просто год
  const goodDate = v => { const x = line(v); if (!x || /^20\d\d$/.test(x)) return x; const m = /^(\d\d)\.(\d\d)\.(20\d\d)$/.exec(x), k = m ? `${m[3]}-${m[2]}-${m[1]}` : x, t = /^20\d\d-\d\d-\d\d$/.test(k) ? new Date(k + 'T00:00:00Z') : NaN; return isNaN(t) || t.toISOString().slice(0, 10) !== k ? undefined : k.split('-').reverse().join('.'); };
  const good = n => {
    const e = {}, o = { ...n }; for (const k of Object.keys(MAX)) { if (typeof n[k] !== 'string') { e[k] = 'Нужен текст'; continue; } o[k] = line(n[k]).replace(/ {2,}/g, ' '); if (o[k].length > MAX[k]) e[k] = `Не длиннее ${MAX[k]} знаков, сейчас ${o[k].length}`; }
    if (!o.title && !e.title) e.title = 'Напишите заголовок'; o.date = typeof n.date === 'string' ? goodDate(n.date) : undefined; if (o.date === undefined) e.date = 'Дата вида 31.01.2026 или только год';
    if (n.link == null) o.link = null; else if (typeof n.link !== 'object' || Array.isArray(n.link) || ['label', 'url'].some(k => typeof (n.link[k] ?? '') !== 'string')) e.link = 'Ссылка: label и url';
    else { const label = line(n.link.label), url = line(n.link.url); o.link = label || url ? { label, url } : null; if (o.link) { if (!label) e.link = 'Напишите текст ссылки'; else if (label.length > 40 || url.length > 300) e.link = 'Слишком длинная ссылка'; else if (!siteLink(url.replace(HOLE, 'x.x'))) e.link = 'Ссылка: https://… или страница сайта, например /catalog/'; } }
    if (typeof n.enabled !== 'boolean') e.enabled = 'Да или нет'; else if (n.enabled) { for (const [k, v] of [['tag', o.tag], ['title', o.title], ['text', o.text], ['link', o.link && o.link.label + o.link.url]]) if (!e[k] && v && v.search(HOLE) >= 0) e[k] = 'Замените подсказки в квадратных скобках'; if (!e.text && !o.text) e.text = 'Напишите пару фраз: что изменилось и чем это полезно'; }
    const l = Object.values(e); if (l.length) fail(422, l.length > 1 ? 'Проверьте выделенные поля' : l[0], { fields: e }); return o;
  };
  const view = n => ({ ...n, state: n.enabled ? 'live' : 'draft' }), open = ({ id, tag, date, title, text, link }) => ({ id, tag, date, title, text, link }), when = n => n.date.split('.').reverse().join('-');
  const order = l => l.sort((a, b) => when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id - b.id), live = () => order(D.all().filter(n => n.enabled));
  const touch = (...l) => { if (l.some(n => n.enabled)) D.touch(); }, pick = b => { const odd = Object.keys(b).find(k => !KEYS.includes(k)); if (odd) fail(422, `Неизвестное поле ${odd.slice(0, 40)}`); return b; };
  const one = id => (/^\d{1,15}$/.test(id) && D.one(+id)) || fail(404, 'Запись не найдена'), log = (who, n, what) => D.log(who.email, `Журнал обновлений «${n.title}»: ${what}`);
  const add = (n, by, at = now()) => D.add({ ...n, rev: 1, created_by: by, created_at: at, updated_at: at });
  return {
    good, list: () => ({ news: order(D.all()).map(view) }),
    create(b, who) { if (D.all().length >= 500) fail(409, 'Записей уже 500. Удалите старые'); const n = good({ ...NEW, ...pick(b) }), id = add(n, { email: who.email, name: who.name }); touch(n); log(who, n, n.enabled ? 'добавлено на сайт' : 'сохранён черновик'); return { item: view(D.one(id)) }; },
    edit(id, { rev, ...b }, who) {
      const old = one(id); if (!Number.isSafeInteger(rev)) fail(422, 'Нужна ревизия записи rev'); if (rev !== old.rev) fail(409, 'Запись уже изменил другой сотрудник', { item: view(old) });
      const n = good({ ...old, ...pick(b) }), ch = KEYS.filter(k => !eq(n[k], old[k])); if (!ch.length) return { item: view(old) };
      Object.assign(n, { rev: old.rev + 1, updated_at: now() }); D.put(n); touch(old, n); log(who, n, [...(ch.includes('enabled') ? [n.enabled ? 'показано на сайте' : 'убрано с сайта'] : []), ...(ch.some(k => k !== 'enabled') ? ['изменено'] : [])].join(' и ')); return { item: view(D.one(n.id)) };
    },
    remove(id, who) { const n = one(id); D.del(n.id); touch(n); log(who, n, 'удалено'); return { ok: true }; },
    shown: () => ({ news: live().slice(0, 30).map(open) }),
    // Вид файла data/journal.json: черновики в открытые файлы сайта не попадают
    files: () => live().slice(0, 30).map(n => ({ publish: true, date: n.date, tag: n.tag, title: n.title, text: n.text, ...(n.link ? { link: [n.link.url, n.link.label] } : {}) })),
    seed: (l, at = now()) => l.forEach(x => add(good({ tag: x.tag || '', date: x.date || '', title: x.title, text: x.text, link: x.link ? { url: x.link[0], label: x.link[1] } : null, enabled: !!x.publish }), { email: '', name: 'Из файла сайта' }, at)),
  };
};

// Описание интеграций для панели: поля, подсказки, проверки и состояние. Хранение и шифрование: settings.mjs.
// Один код для сервера и демо, см. content.mjs: после правки `npm run demo`
// Адрес, который можно сохранить в настройках. Логин и пароль внутри запрещены: адрес видно в панели
const goodUrl = s => { if (typeof s !== 'string' || s.length > 500 || /[\s"'<>\\]/.test(s) || !URL.canParse(s)) return false; const u = new URL(s); return /^https?:$/.test(u.protocol) && !u.username && !u.password && !u.hash; };
const integrations = ({ check, VAT, missing, TIERS, TIER_NAMES, fail }) => {
const digits = (n, m = n) => v => new RegExp(`^\\d{${n},${m}}$`).test(v);
const URL_MSG = 'Нужен адрес вида https://…, без логина и пароля внутри', KEY32 = [v => v.length >= 32, 'Не короче 32 символов. Создать: openssl rand -hex 32'];
const url = (key, prop, label, hint, o) => ({ key, prop, label, hint, type: 'url', ok: [goodUrl, URL_MSG], ...o });
const secret = (key, prop, label, hint, o) => ({ key, prop, label, hint, type: 'secret', ...o });
const text = (key, prop, label, hint, o) => ({ key, prop, label, hint, type: 'text', ...o });
// Поле ответа сервиса: company.inn
const PATH = [v => /^[\w-]+(\.[\w-]+)*$/.test(v), 'Латинские буквы, цифры и точка, например data.id'];

// prop: место в cfg. ok: [проверка, что исправить]
const GROUPS = [
  { id: 'mail', title: 'Почта', kinds: ['mail'], fields: [
    text('smtp', 'smtpView', 'Почтовый сервер', 'Задаётся только в файле .env (SMTP_URL): через него приходят коды входа. Пароль здесь не показываем', { readonly: true, required: true }),
    text('mail_from', 'mailFrom', 'От кого письма', 'Задаётся в .env (MAIL_FROM). Адрес должен совпадать с ящиком', { readonly: true, required: true }),
    text('notify_email', 'notifyEmail', 'Куда писать о заказах и регистрациях', 'Ящик отдела продаж', { required: true, ok: [check.email, 'Проверьте адрес, например sales@company.ru'] })] },
  { id: 'telegram', title: 'Telegram', kinds: ['telegram'], fields: [
    secret('token', 'tgToken', 'Ключ бота', 'Напишите @BotFather команду /newbot, он пришлёт ключ вида 123456:ABC…', { required: true, ok: [v => /^[\w:-]{10,100}$/.test(v), 'Ключ выглядит так: 123456789:ABC…'] }),
    text('chat', 'tgChat', 'Номер чата', 'Добавьте бота в рабочий чат, напишите там сообщение и откройте https://api.telegram.org/botКЛЮЧ/getUpdates: нужен chat id, у групп он со знаком минус', { required: true, ok: [v => /^(-?\d{1,20}|@\w{4,40})$/.test(v), 'Число, у групп со знаком минус, или @имя_канала'] })] },
  { id: 'dadata', title: 'DaData: компания по ИНН', kinds: [], fields: [
    secret('token', 'dadataToken', 'API-ключ', 'dadata.ru, личный кабинет, раздел «API-ключи». Секретный ключ не нужен. Без ключа клиент заполняет реквизиты сам', { required: true, ok: [v => /^[\w-]{10,100}$/.test(v), 'Только латинские буквы и цифры, без пробелов'] })] },
  { id: 'webconf', title: 'WebConfigurator', kinds: ['webconf'], fields: [
    url('url', 'webconfUrl', 'Адрес создания компании', 'Даёт разработчик WebConfigurator. Сюда магазин отправляет новую компанию. Пусто: ID вписывает менеджер'),
    secret('key', 'webconfKey', 'Ключ', 'Уходит в заголовке Authorization: Bearer. Один и для создания, и для проверки', { required: true }),
    text('id_field', 'webconfIdField', 'Поле с ID в ответе', 'Где в ответе лежит ID компании. Вложенное пишут через точку: data.id. Обычно id', { ok: PATH }),
    url('check_url', 'webconfCheckUrl', 'Адрес проверки ID', 'По нему магазин проверяет ID, который клиент указал сам. Пусто: проверяет менеджер'),
    text('inn_field', 'webconfInnField', 'Поле с ИНН в ответе', 'Если ИНН совпал, ID привязывается сам. Обычно inn', { ok: PATH })], keep: { url: 'key', check_url: 'key' } },
  { id: 'seller', title: 'Продавец и счета', kinds: [], fields: [
    text('name', 'seller.name', 'Название', 'Как в счёте: ООО «…» или ИП Фамилия Имя Отчество', { required: true }),
    text('inn', 'seller.inn', 'ИНН', '10 цифр у компании, 12 у ИП', { required: true, ok: [check.inn, 'Проверьте ИНН: контрольные цифры не сходятся'] }),
    text('kpp', 'seller.kpp', 'КПП', '9 цифр. У ИП КПП нет', { ok: [v => /^\d{4}[\dA-Z]{2}\d{3}$/.test(v), 'КПП: 9 цифр'] }),
    text('ogrn', 'seller.ogrn', 'ОГРН или ОГРНИП', 'Из выписки. В счёт не попадает, нужен для документов', { ok: [check.ogrn, 'Проверьте ОГРН: 13 цифр, у ИП 15'] }),
    text('address', 'seller.address', 'Юридический адрес', 'С индексом, как в выписке', { required: true, ok: [v => v.length >= 10, 'Укажите полный адрес'] }),
    text('bank', 'seller.bank', 'Банк', 'Полное название, как в реквизитах счёта', { required: true }),
    text('bik', 'seller.bik', 'БИК', '9 цифр', { required: true, ok: [check.bik, 'БИК: 9 цифр, первая 0'] }),
    text('account', 'seller.account', 'Расчётный счёт', '20 цифр', { required: true, ok: [digits(20), 'Расчётный счёт: 20 цифр'] }),
    text('corr_account', 'seller.corr_account', 'Корреспондентский счёт', '20 цифр', { required: true, ok: [digits(20), 'Корреспондентский счёт: 20 цифр'] }),
    text('director', 'seller.director', 'Руководитель', 'Фамилия и инициалы рядом с местом для подписи. Подпись ставят от руки'),
    text('accountant', 'seller.accountant', 'Главный бухгалтер', 'Пусто: строки в счёте не будет'),
    { key: 'vat', prop: 'seller.vat', label: 'НДС', hint: 'Спросите бухгалтера. Магазин не меняет цены, а только выделяет налог из них. Пока не выбрано, счета не создаются', type: 'select', options: VAT, required: true },
    { key: 'payment_days', prop: 'seller.payment_days', label: 'Срок оплаты, дней', hint: 'Пусто: срока в счёте не будет', type: 'number', ok: [v => digits(1, 3)(v) && +v > 0 && +v <= 365, 'Целое число от 1 до 365'] },
    text('prefix', 'seller.prefix', 'Начало номера счёта', 'Например ДТ-. Дальше магазин ставит год и номер по порядку: ДТ-26-0001', { ok: [v => /^[\p{L}\d/_.-]{1,10}$/u.test(v), 'До 10 знаков: буквы, цифры, дефис, точка, косая черта'] }),
    { key: 'auto', prop: 'seller.auto', label: 'Выставлять счёт сразу', hint: 'Если у всех товаров заказа есть цена, счёт уйдёт клиенту без менеджера', type: 'select', options: [['0', 'Нет, счёт создаёт менеджер'], ['1', 'Да, сразу после заказа']] }] },
  { id: 'onec', title: '1С', kinds: ['onec'], fields: [
    url('url', 'onecUrl', 'Адрес HTTP-сервиса 1С', 'Сюда магазин сообщает о заказах. Пусто: 1С забирает заказы сама'),
    secret('secret', 'onecSecret', 'Секрет подписи', 'Им подписаны сообщения магазина, заголовок X-Signature. Тот же секрет укажите в 1С', { ok: KEY32 }),
    secret('integration_key', 'integrationKey', 'Ключ для 1С и ЭДО', 'С ним 1С и шлюз ЭДО обращаются к магазину, заголовок X-Api-Key', { ok: KEY32 }),
    text('login', 'onecLogin', 'Логин обмена с сайтом', 'Для стандартного обмена 1С (CommerceML). Придумайте сами и укажите в настройках обмена в 1С', { ok: [v => /^[\x21-\x39\x3b-\x7e]{2,60}$/.test(v), 'От 2 до 60 латинских букв и цифр, без пробелов и двоеточий'] }),
    secret('password', 'onecPassword', 'Пароль обмена с сайтом', 'От 12 символов латиницей. Адрес обмена: https://адрес-магазина/api/1c/exchange', { ok: [v => /^[\x21-\x7e]{12,100}$/.test(v), 'От 12 до 100 латинских букв, цифр и знаков без пробелов'] }),
    ...TIERS.map(t => text('price_' + t, 'priceTypes.' + t, `Вид цен 1С: ${TIER_NAMES[t]}`, 'Название вида цен точно как в 1С. Пусто: эту колонку из 1С не загружаем'))] },
  { id: 'edo', title: 'ЭДО', kinds: ['edo'], fields: [
    url('url', 'edoUrl', 'Адрес шлюза ЭДО', 'HTTP-шлюз, который принимает счёт и передаёт его оператору. Формат описан в server/docs-integrations.md', { required: true }),
    secret('key', 'edoKey', 'Ключ шлюза', 'Уходит в заголовке Authorization: Bearer', { required: true }),
    text('participant', 'edoParticipant', 'Ваш идентификатор участника ЭДО', 'Выдаёт оператор, виден в его личном кабинете', { required: true, ok: [v => /^[\w.@-]{3,100}$/.test(v), 'Латинские буквы, цифры, дефис и точка'] })], keep: { url: 'key' } },
  { id: 'site', title: 'Сайт: статистика и формы', kinds: [], fields: [
    text('metrika', 'site.metrika', 'Счётчик Яндекс Метрики', 'metrika.yandex.ru: номер счётчика, только цифры. Попадёт на сайт после публикации', { ok: [digits(4, 12), 'Только цифры'] }),
    text('verify_yandex', 'site.verifyYandex', 'Код Яндекс Вебмастера', 'Из мета-тега yandex-verification, только значение content', { ok: [v => /^[\w-]{8,100}$/.test(v), 'Вставьте только код, без тега'] }),
    text('verify_google', 'site.verifyGoogle', 'Код Google Search Console', 'Из мета-тега google-site-verification, только значение content', { ok: [v => /^[\w-]{8,100}$/.test(v), 'Вставьте только код, без тега'] }),
    url('form_endpoint', 'site.formEndpoint', 'Адрес приёма заявок', 'Куда уходят заявки с форм сайта. Пусто: как задано в data/config.json')] },
];
const field = (g, k) => g.fields.find(f => f.key === k);
// Что получится после правки: проверки связанных полей
const cross = (g, v, changed, was, base) => {
  const e = {}, put = (k, m) => { e[k] ??= m; };
  if (g.id === 'seller') {
    if (v.bik && v.account && !check.account(v.account, v.bik)) put('account', 'Счёт не подходит к этому БИК');
    if (v.bik && v.corr_account && !check.corrAccount(v.corr_account, v.bik)) put('corr_account', 'Корреспондентский счёт не подходит к этому БИК');
    if (v.inn && v.ogrn && (v.inn.length === 12) !== (v.ogrn.length === 15)) put('ogrn', v.inn.length === 12 ? 'У ИП нужен ОГРНИП: 15 цифр' : 'У компании нужен ОГРН: 13 цифр');
  }
  // Новый адрес не получает прежний ключ молча: его надо ввести ещё раз. Стёртый ключ уступает место ключу из .env,
  // а тот уходит только на адреса из .env, даже если сам адрес сейчас не меняли
  const origin = u => URL.canParse(u || '') ? new URL(u).origin : '';
  for (const [u, k] of Object.entries(g.keep || {})) {
    const back = changed.get(k) === ''; if (!v[u] || !v[k] || changed.get(k) || !back && !changed.has(u)) continue;
    if (!Object.keys(g.keep).some(x => origin(back ? base(field(g, x)) : was[x]) === origin(v[u]))) put(k, back ? 'Ключ из .env для другого адреса. Введите новый ключ или сотрите и адрес' : 'Адрес сменился. Введите ключ ещё раз');
  }
  return e;
};
// was: значения сейчас, base(поле): что задано в .env. Возвращает Map изменённых полей или отвечает 422
const review = (g, body, was, base) => {
  const e = {}, next = { ...was }, changed = new Map();
  for (const [k, raw] of Object.entries(body)) {
    const f = field(g, k); if (!f) { e[k] = 'Нет такого поля'; continue; }
    if (f.readonly) { e[k] = 'Задаётся только в файле .env'; continue; }
    if (raw !== null && !['string', 'number'].includes(typeof raw)) { e[k] = 'Неверное значение'; continue; }
    const v = raw === null ? '' : String(raw).trim();
    if (v && (v.length > 500 || /[\u0000-\u001f\u007f]/.test(v))) { e[k] = 'Слишком длинно или есть недопустимые знаки'; continue; }
    if (v && f.type === 'secret' && !/^[\x21-\x7e]+$/.test(v)) { e[k] = 'Ключ состоит из латинских букв, цифр и знаков без пробелов'; continue; }
    if (v && f.type === 'select' && !f.options.some(o => o[0] === v)) { e[k] = 'Выберите из списка'; continue; }
    if (v && f.ok && !f.ok[0](v)) { e[k] = f.ok[1]; continue; }
    changed.set(k, v); next[k] = v || base(f);
  }
  if (!Object.keys(e).length) Object.assign(e, cross(g, next, changed, was, base));
  if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
  return changed;
};
const pair = (a, b) => a && b ? 1 : a || b ? -1 : 0;
const stateOf = (g, v) => {
  const filled = g.fields.some(f => v[f.key] && f.type !== 'select' && !['id_field', 'inn_field'].includes(f.key));
  if (g.id === 'mail') return v.smtp ? 'on' : 'off';
  if (g.id === 'site') return filled ? 'on' : 'off';
  if (g.id === 'seller') return !filled && !v.vat ? 'off' : missing(v).length ? 'partial' : 'on';
  if (g.id === 'webconf') return ['off', 'on', 'partial'].at(pair(v.url || v.check_url, v.key));
  if (g.id === 'onec') { const p = [pair(v.url, v.secret), pair(v.login, v.password), v.integration_key ? 1 : 0]; return p.includes(-1) || !p.includes(1) && filled ? 'partial' : p.includes(1) ? 'on' : 'off'; }
  return !filled ? 'off' : g.fields.every(f => !f.required || v[f.key]) ? 'on' : 'partial';
};
// Вид для панели. v: значения, from(поле): откуда взято значение, trouble(состояние): что не так
const view = (g, v, { last, from, trouble }) => {
  let state = stateOf(g, v); const error = trouble(state); if (error) state = 'error';
  return { id: g.id, title: g.title, state, error, last, fields: g.fields.map(f => ({ key: f.key, label: f.label, hint: f.hint, type: f.type, ...(f.options ? { options: f.options } : {}), value: f.type === 'secret' ? null : v[f.key] || null, set: !!v[f.key], source: from(f), required: !!f.required, ...(f.readonly ? { readonly: true } : {}) })) };
};
return { GROUPS, group: x => GROUPS.find(g => g.id === x) || fail(404, 'Нет такой интеграции'), review, stateOf, view };
};
/* <<< общий код */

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
const SKU = { 'dtm-x-series': 'DTM-X', asn: 'ASN-BG24-M2' }, FILES = ['dtm', 'dta', 'legacy', 'specials', 'journal'], category = c => c.kind === 'dtm' ? 'dtm:' + c.series : c.kind;
let loading; const site = () => loading ??= Promise.all(FILES.map(f => fetch(`${document.body.dataset.assets}data/${f}.json?${window.DT.shop.v}`).then(r => { if (!r.ok) throw new Error(f); return r.json(); }))).catch(e => { loading = null; throw e; });
const addCard = (s, c) => {
  s.cards.push({ short: '', about: '', photos: [], rev: 1, site_rev: null, ...c, updated_at: now() });
  if (!bySku(s, c.sku)) s.products.push({ sku: c.sku, external_1c_id: null, slug: c.id, kind: c.kind, category: category(c), series: c.series, status: c.status, name: c.name, active: c.status === 'active' ? 1 : 0, ...Object.fromEntries(TIER.map(t => ['price_' + t, null])) });
};
const lastSort = (s, kind) => Math.max(0, ...s.cards.filter(c => c.kind === kind).map(c => c.sort));
// Новые модели с сайта добавляются сами, правки менеджера остаются
const syncCards = (s, [dtm, dta, legacy, specials, journal]) => {
  const add = (kind, x, status, data, name = x.name) => { if (!cardOf(s, x.id)) addCard(s, { id: x.id, kind, sku: SKU[x.id] || x.id.toUpperCase(), name, series: x.series ?? null, status, replacement: x.replacement || null, data, short: x.short || '', about: x.about || '', photos: (x.photos || []).map(({ id, alt }) => ({ id, alt: alt || '' })), site_rev: 1, sort: lastSort(s, kind) + 100 }); for (const { id, src, w, h } of x.photos || []) { s.photos = s.photos.filter(p => p.id !== id); s.photos.push({ id, src, w, h, builtin: true }); } };
  dtm.models.forEach(m => add('dtm', m, 'active', m.values)); legacy.forEach(m => add('dtm', m, m.status, m.values)); dta.modules.forEach(m => add('dta', m, m.status || 'active', m.values));
  specials.forEach(({ id, product, status, sku, short, about, photos, ...d }) => { const p = !cardOf(s, id); add('special', { id, short, about, photos }, status || 'active', { cert: null, docs: '', ...d }, product); if (p && id === 'uveos') bySku(s, 'UVEOS').active = 0; });
  s.rows = { dtm: dtm.rows, dta: dta.rows }; s.site = window.DT.shop.v; return s;
};

const addCompany = (s, u, c) => {
  const id = ++s.seq.company, at = now();
  s.companies.push({ id, edo_operator: null, edo_id: null, status: 'unverified', tier: 'base', discount: 0, webconf_id: null, webconf_state: 'pending', note: '', prices: {}, created_at: at, ...Object.fromEntries(REQ.map(k => [k, null])), ...c });
  s.users.push({ id: ++s.seq.user, company_id: id, last_at: null, ...u });
  return s.companies.at(-1);
};
const addOrder = (s, c, u, o, at = now()) => {
  const id = ++s.seq.order;
  s.orders.push({ id, number: `DT-${String(id).padStart(5, '0')}`, company_id: c.id, user_id: u.id, status: 'new', payment_status: 'unpaid', tracking: null, external_id: null, invoice_file: null, invoice_number: null, invoice_at: null, edo: null, edo_at: null, created_at: at, events: [{ status: 'new', actor: 'Клиент', at }],
    buyer: { inn: c.inn, name: c.name, city: c.city, ...Object.fromEntries(REQ.map(k => [k, c[k]])), edo_operator: c.edo_operator || null, edo_id: c.edo_id || null, webconf_id: c.webconf_id, contact: { name: u.name, phone: u.phone, email: u.email } }, ...o });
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

// Настройки интеграций: выдуманный продавец, адреса example.com. Секреты не храним, только отметку, что они есть
const SETTINGS = { 'mail.smtp': 'smtp://smtp.example.com', 'mail.mail_from': 'DuoTEC <shop@example.com>', 'mail.notify_email': 'sales@duotec.ru', 'telegram.token': '•', 'telegram.chat': '-1000000000000', 'dadata.token': '•', 'webconf.url': 'https://webconf.example.com/api/companies', 'webconf.key': '•', 'webconf.id_field': 'id', 'webconf.inn_field': 'inn',
  'seller.name': 'ООО «Демо Продавец» (выдуман)', 'seller.inn': '9600006064', 'seller.kpp': '960001001', 'seller.address': '000000, г. Демоград, ул. Примерная, д. 2', 'seller.bank': 'Демо Банк (выдуманный)', 'seller.bik': '040000999', 'seller.account': '40702810000000001008', 'seller.corr_account': '30101810500000000999', 'seller.director': 'Демов Д. Д.', 'seller.vat': 'none', 'seller.payment_days': '5', 'seller.prefix': 'ДЕМО-',
  'onec.url': 'https://1c.example.com/hs/duotec', 'onec.secret': '•', 'onec.integration_key': '•', 'edo.url': 'https://edo.example.com/documents', 'edo.key': '•', 'edo.participant': 'DEMO-0000' };
// Немного прошлого для истории и одно предложение на согласование. Значения карточек остаются настоящими: в истории показано, как их «заполняли»
const edits = s => {
  const by = i => ({ email: s.staff[i].email, name: s.staff[i].name }), past = (id, days, who, kind, note, l) => {
    const c = cardOf(s, id); if (!c) return; const changes = l.filter(i => c.data[i] && c.data[i] !== '—').map(row => ({ field: 'cells', row, from: '—', to: c.data[row] })); if (!changes.length) return;
    c.rev++; c.site_rev = c.rev; c.updated_at = later(-days * DAY); s.history.push({ id: ++s.seq.history, at: c.updated_at, by: by(who), card: id, name: c.name, kind, note, changes, rev: c.rev, decided_by: kind === 'proposal' ? by(2) : null });
  };
  past('dtm-mc', 21, 0, 'import', '', [12, 13, 14]); past('dtm-mb', 12, 2, 'edit', 'Заполнили по таблице характеристик', [5, 6]); past('dta-bas', 5, 3, 'proposal', 'Дописал диапазон и питание', [4, 6]);
  // Программа в нескольких карточках названа сокращённо
  const l = s.cards.filter(c => c.kind === 'dtm' && c.status === 'active' && / · HUB$/.test(c.data[28])).slice(0, 3); if (!l.length) return;
  s.proposals.push({ id: ++s.seq.proposal, at: later(-DAY / 4), by: by(3), state: 'open', note: 'Назовём программу одинаково во всех карточках', answer: '', decided_by: null, decided_at: null, items: l.map(c => ({ id: c.id, name: c.name, changes: [{ field: 'cells', row: 28, from: c.data[28], to: c.data[28].replace(/ · HUB$/, ' · DuoTEC HUB') }] })), mailed: true });
};
// Одно объявление идёт сейчас, второе ждёт своего дня. Акций и дат от имени компании не выдумываем
const posts = s => {
  const add = (days, n) => { const at = later(-days * DAY); s.notices.push({ id: ++s.seq.notice, link: null, tone: 'info', audience: 'all', from: null, to: null, enabled: true, closable: true, sort: 0, rev: 1, created_by: { email: s.staff[2].email, name: s.staff[2].name }, created_at: at, updated_at: at, views: 0, clicks: 0, ...n }); };
  add(2, { title: 'Так выглядит объявление.', text: 'Это пример из демо. Поменяйте текст или выключите его в панели, раздел «Объявления».', link: { label: 'Открыть каталог', url: '/catalog/' }, place: 'top', tone: 'promo' });
  add(1, { title: 'Запланированное объявление', text: 'Пример из демо: через неделю оно само появится в каталоге и ещё через неделю уберётся.', place: 'catalog', from: later(7 * DAY), to: later(14 * DAY) });
};
const seed = files => {
  const s = syncCards({ v: V, seq: { company: 0, user: 0, order: 0, log: 0, history: 0, proposal: 0, notice: 0, news: 0, invoice: {} }, log: [], dirty: false, staff: STAFF.map(([email, name, role, source = 'panel']) => ({ email, name, role, active: true, source })), settings: { ...SETTINGS }, tests: {}, numbers: {}, history: [], proposals: [], photos: [], notices: [], news: [], cards: [], products: [], rules: [], companies: [], users: [], orders: [], codes: {}, sessions: [] }, files); cur = s;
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
  for (const { email, name } of s.staff) s.users.push({ id: ++s.seq.user, company_id: null, email, name, phone: '', last_at: null });
  edits(s); posts(s); paper(s).seed(files[4]);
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
const valid = s => isObj(s) && s.v === V && isObj(s.codes) && isObj(s.rows) && isObj(s.settings) && isObj(s.tests) && isObj(s.numbers) && isObj(s.seq) && isObj(s.seq.invoice) && ['company', 'user', 'order', 'log', 'history', 'proposal', 'notice', 'news'].every(k => Number.isInteger(s.seq[k])) && rows(s.log, x => x.kind) && rows(s.cards, c => c.id && c.sku && c.data && Number.isInteger(c.rev) && Array.isArray(c.photos)) && rows(s.staff, x => x.email && x.role) && rows(s.history, x => x.card && Array.isArray(x.changes)) && rows(s.proposals, x => x.by && Array.isArray(x.items)) && rows(s.photos, x => x.id) && rows(s.notices, x => x.place && x.audience) && rows(s.news, x => x.title && typeof x.date === 'string') && rows(s.products, p => typeof p.sku === 'string') && rows(s.rules, r => r.category) && rows(s.companies, c => c.id && typeof c.inn === 'string' && isObj(c.prices)) && rows(s.users, u => u.id && typeof u.email === 'string' && typeof u.phone === 'string') && rows(s.sessions, x => x.token) && rows(s.orders, o => o.id && rows(o.items, i => i.sku) && rows(o.events, e => e.status) && isObj(o.buyer));
const save = s => {
  const t = JSON.stringify(s); mem = null;
  if (put(KEY, t)) return;
  drop(PDF); if (!put(KEY, t) && !put(KEY, JSON.stringify({ ...s, log: [] }))) mem = t;   // счета, а потом и журнал уступают место данным
};
// Датчик угла раньше назывался DTA BWS: переименовываем в уже сохранённых данных
const bas = t => t.replaceAll('dta-bws', 'dta-bas').replaceAll('DTA-BWS', 'DTA-BAS').replaceAll('DTA BWS', 'DTA BAS');
const stored = () => { try { const s = JSON.parse(bas(mem || read(KEY))); return valid(s) ? s : null; } catch { return null; } };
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

/* ---------- загруженные фото: файлы в IndexedDB, в localStorage только номер и размеры ---------- */
// shots: номер → { blob, url } на время жизни страницы, null: файл потерялся. Нет IndexedDB: фото живут до перезагрузки
const shots = new Map(), idb = (mode, fn) => new Promise((ok, no) => {
  const o = indexedDB.open(NS + 'photos', 1); o.onupgradeneeded = () => o.result.createObjectStore('p'); o.onerror = () => no(o.error);
  o.onsuccess = () => { const db = o.result, tr = db.transaction('p', mode), r = fn(tr.objectStore('p')); tr.oncomplete = () => { db.close(); ok(r?.result); }; tr.onerror = tr.onabort = () => { db.close(); no(tr.error); }; };
});
const keepShot = (id, blob) => shots.set(id, blob && { blob, url: URL.createObjectURL(blob) });
const showPhotos = async () => {
  const lost = (stored()?.photos || []).filter(p => !p.builtin && !shots.has(p.id)); if (!lost.length) return;
  for (const { id } of lost) { const b = await idb('readonly', st => st.get(id)).catch(() => null); if (!shots.has(id)) keepShot(id, b); }
};
const hashOf = async b => { const h = crypto.subtle ? new Uint8Array(await crypto.subtle.digest('SHA-256', b)) : crypto.getRandomValues(new Uint8Array(32)); return Array.from(h, x => x.toString(16).padStart(2, '0')).join('').slice(0, 32); };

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
const companyView = c => ({ id: c.id, inn: c.inn, name: c.name, city: c.city, status: c.status, webconf_id: c.webconf_id, webconf_state: c.webconf_state === 'duplicate' ? 'pending' : c.webconf_state, ...(c.status === 'approved' ? { tier: c.tier, tier_name: TIERS[c.tier] } : {}), edo: { operator: c.edo_operator || '', id: c.edo_id || '' }, requisites: Object.fromEntries(REQ.map(k => [k, c[k] || ''])), requisites_ok: !Object.keys(checkReq(c, c.inn)).length });
const orderView = (o, { admin = false, prices = true } = {}) => { const items = prices ? o.items : o.items.map(i => ({ ...i, price: null })); return { id: o.id, number: o.number, status: o.status, payment_status: o.payment_status, comment: o.comment, created_at: o.created_at, items, total: totalOf({ items }), invoice: o.invoice_file && prices ? { number: o.invoice_number, at: o.invoice_at } : null, tracking: o.tracking, events: o.events.map(e => admin ? e : { status: e.status, at: e.at }), ...(prices ? {} : { prices_hidden: true }), ...(admin ? { company_id: o.company_id, buyer: o.buyer, external_id: o.external_id, edo: edoOf(o) } : {}) }; };
// В демо шлюз «подписывает» счёт через несколько секунд
const edoOf = o => o.edo && (Date.now() - Date.parse(o.edo_at) < 8000 ? 'sent' : 'signed');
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
// pre: что загрузить до чтения данных, чтобы сам обработчик шёл без ожиданий
const R = [], on = (role, method, path, fn, pre) => R.push({ role, method, pre, re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });
on('any', 'GET', '/health', () => ({ ok: true }));
on('any', 'GET', '/inn/:inn', ({ s, p: { inn } }) => {
  if (!okInn(inn)) fail(422, 'Проверьте ИНН: контрольные цифры не сходятся');
  const c = s.companies.find(c => c.inn === inn && c.status !== 'unverified'), { kpp, ogrn, legal_address } = sample(inn);
  return { found: true, name: c?.name || (inn.length === 12 ? 'ИП Примеров Демо Демович' : `ООО «Демо Компания ${inn.slice(-4)}»`), city: c?.city || 'Демоград', closed: false, kpp, ogrn, legal_address };
});

const staffOf = (s, email) => { const x = email && s.staff.find(x => x.email === email && x.active); return x ? { ...x, can: access.CAN[x.role] } : null; };
on('any', 'POST', '/register', ({ s, b }) => {
  const email = str(b.email).toLowerCase(), v = { inn: str(b.inn).replace(/\s/g, ''), name: str(b.company), city: str(b.city, 100), person: str(b.name, 120), phone: str(b.phone, 40), wc: str(b.webconf_id, 60) }, e = {};
  if (!okInn(v.inn)) e.inn = 'Проверьте ИНН: контрольные цифры не сходятся';
  if (!v.name) e.company = EMPTY; if (!v.city) e.city = EMPTY; if (!v.person) e.name = EMPTY;
  if (!okPhone(v.phone)) e.phone = 'Укажите телефон с кодом, 7–15 цифр'; if (!okEmail(email)) e.email = 'Проверьте адрес, например name@company.ru';
  if (b.consent !== true) e.consent = 'Нужно согласие на обработку данных';
  if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
  s.codes[email] = { tries: 0, expires_at: later(6e5) };
  const u = s.users.find(u => u.email === email), old = u && byId(s.companies, u.company_id);
  if (staffOf(s, email) || u && old?.status !== 'unverified') return { ok: true };   // почта уже подтверждена: это просто вход
  if (u) { s.companies = s.companies.filter(c => c !== old); s.users = s.users.filter(x => x !== u); }
  addCompany(s, { email, name: v.person, phone: v.phone }, { inn: v.inn, name: v.name, city: v.city, webconf_id: v.wc || null, webconf_state: v.wc ? 'claimed' : 'pending' });
  return { ok: true };
});
// Вход по почте или телефону: номер подходит, если он в базе у одного человека
const loginOf = b => { const s = str(b.login).toLowerCase(); return s.includes('@') ? okEmail(s) ? s : '' : /^[\d\s()+.-]+$/.test(s) && okPhone(s) ? phoneKey(s) : ''; };
// Кнопка «Войти как клиент» работает и после того, как в кабинете сменили почту: начальные участники записаны первыми
const FIRST = ['client@demo.ru', 'partner@demo.ru', 'new@demo.ru'];
const userOf = (s, login) => { if (login.includes('@')) return s.users.find(u => u.email === login) || byId(s.users, FIRST.indexOf(login) + 1); const l = login ? s.users.filter(u => phoneKey(u.phone) === login && (byId(s.companies, u.company_id)?.status ?? 'unverified') !== 'unverified') : []; return l.length === 1 ? l[0] : undefined; };
on('any', 'POST', '/login', ({ s, b }) => {
  const login = loginOf(b), m = 'Укажите почту или телефон из регистрации'; if (!login) fail(422, m, { fields: { login: m } });
  const x = login.includes('@') && staffOf(s, login); if (x && !s.users.some(u => u.email === login)) s.users.push({ id: ++s.seq.user, company_id: null, email: login, name: x.name, phone: '', last_at: null });
  const u = userOf(s, login); if (u) s.codes[u.email] = { tries: 0, expires_at: later(6e5) };
  return { ok: true };
});
on('any', 'POST', '/code', ({ s, b }) => {
  const u = userOf(s, loginOf(b)), email = u?.email, c = u && s.codes[email];
  if (!u) fail(401, `${BAD_CODE} Демо: такой почты или телефона здесь нет. Зарегистрируйтесь или войдите как client@demo.ru`);
  if (!c || c.expires_at <= now() || c.tries >= 5) fail(401, BAD_CODE);
  if (!/^\d{6}$/.test(str(b.code).replace(/\s/g, ''))) { c.tries++; save(s); fail(401, `${BAD_CODE} ${HINT}`); }
  delete s.codes[email];
  const token = rnd(32); s.sessions = s.sessions.filter(x => x.expires_at > now()); s.sessions.push({ token, user_id: u.id, expires_at: later((staffOf(s, email) ? 7 : 30) * DAY) }); u.last_at = now();
  const x = byId(s.companies, u.company_id);
  if (x?.status === 'unverified') {
    const dup = s.companies.find(y => y !== x && y.inn === x.inn && y.status !== 'unverified');
    x.status = 'pending'; if (x.webconf_id) checkWc(x); else if (dup) x.webconf_state = 'duplicate'; else webconf(x);
    regSent(x, u, dup);
  }
  return { token };
});
on('user', 'POST', '/logout', ({ s, token }) => { s.sessions = s.sessions.filter(x => x.token !== token); return { ok: true }; });

on('any', 'GET', '/catalog', ({ s, user, company }) => ({ access: staffOf(s, user?.email) ? 'manager' : !company ? 'guest' : company.status, items: s.products.filter(p => p.active).map(p => ({ sku: p.sku, slug: p.slug, kind: p.kind, name: p.name, ...(company?.status === 'approved' ? { price: priceFor(s, company, p) } : {}) })) }));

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

on('client', 'PUT', '/me/edo', ({ company, b }) => { const v = edoCheck(b, str, fail); Object.assign(company, { edo_operator: v.operator || null, edo_id: v.id || null }); return { ok: true }; });
const newEmail = (user, b) => { const email = str(b.email).toLowerCase(), bad = !okEmail(email) ? 'Проверьте адрес, например name@company.ru' : email === user.email ? 'Это ваша нынешняя почта' : ''; if (bad) fail(422, bad, { fields: { email: bad } }); return email; };
const taken = (s, email) => !!staffOf(s, email) || s.users.some(u => u.email === email), changeKey = (user, email) => `смена ${user.id} ${email}`;
on('client', 'POST', '/me/email', ({ s, user, b }) => {
  const email = newEmail(user, b);
  if (taken(s, email)) mail(email, 'почта уже используется', 'Эту почту хотели указать в другом кабинете магазина DuoTEC. Она уже занята, поэтому ничего не изменилось. Если это были не вы, просто удалите письмо.');
  else { for (const k of Object.keys(s.codes)) if (k.startsWith(`смена ${user.id} `)) delete s.codes[k]; s.codes[changeKey(user, email)] = { tries: 0, expires_at: later(6e5) }; }
  return { ok: true };
});
on('client', 'POST', '/me/email/code', ({ s, user, b, token }) => {
  const email = newEmail(user, b), key = changeKey(user, email), c = s.codes[key], no = () => fail(422, BAD_CODE, { fields: { code: BAD_CODE } });
  if (!c || c.expires_at <= now() || c.tries >= 5) no(); if (!/^\d{6}$/.test(str(b.code).replace(/\s/g, ''))) { c.tries++; save(s); no(); } if (taken(s, email)) no();
  const old = user.email; delete s.codes[key]; delete s.codes[old]; user.email = email; s.sessions = s.sessions.filter(x => x.user_id !== user.id || x.token === token);
  mail(old, 'почта для входа изменена', `Теперь вход в кабинет магазина и письма о заказах идут на ${email}. Если это сделали не вы, сразу напишите нам: ${s.settings['mail.notify_email']}`);
  return { ok: true };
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
on('team', 'GET', '/admin/state', ({ s, who, rules }) => {
  const shop = who.can.includes('shop'), prices = who.can.includes('prices');
  const cs = s.companies.filter(c => c.status !== 'unverified');
  return {
    me: { email: who.email, name: who.name, role: who.role, admin: who.role === 'admin', can: who.can },
    companies: !shop ? [] : cs.sort((a, b) => (b.status === 'pending') - (a.status === 'pending') || b.id - a.id).map(c => ({ ...companyView(c), webconf_state: c.webconf_state, tier: c.tier, discount: c.discount, note: c.note, created_at: c.created_at, users: s.users.filter(u => u.company_id === c.id).map(({ name, phone, email }) => ({ name, phone, email })), prices: c.prices, same_inn: cs.filter(x => x !== c && x.inn === c.inn).map(x => x.id).sort((a, b) => a - b), orders: s.orders.filter(o => o.company_id === c.id).length })),
    orders: !shop ? [] : s.orders.slice(-1000).reverse().map(o => orderView(o, { admin: true })),
    products: [...s.products].sort((a, b) => b.active - a.active).map(p => prices ? { ...p, effective: effective(s, p) } : { sku: p.sku, slug: p.slug, kind: p.kind, category: p.category, series: p.series, status: p.status, name: p.name, active: p.active }),
    rules: prices ? s.rules : [], publish: { dirty: s.dirty, at: null, running: false, error: null, warnings: [], enabled: false, diff: rules.unpublished(c => cardOf(s, c.id).site_rev) }, proposals: rules.count(who),
    problems: [],
    services: { dadata: true, webconf: true, telegram: true, mail: true, onec: true },
  };
});
const team = s => ({ staff: s.staff.map(({ email, name, role, active, source }) => ({ email, name, role, active, source, last_at: s.users.find(u => u.email === email)?.last_at ?? null })) });
on('staff', 'GET', '/admin/staff', ({ s }) => team(s));
on('staff', 'PUT', '/admin/staff/:email', ({ s, p, b, who }) => {
  const email = str(p.email).toLowerCase(), old = s.staff.find(x => x.email === email), n = access.check({ email, b, me: who.email, old, env: old?.source === 'env', fail, okEmail, str }), u = s.users.find(u => u.email === email);
  if (old) Object.assign(old, n); else s.staff.push({ email, ...n, source: 'panel' });
  if (!n.active) { s.sessions = s.sessions.filter(x => x.user_id !== u?.id); delete s.codes[email]; } else for (const x of s.sessions) if (x.user_id === u?.id && x.expires_at > later(7 * DAY)) x.expires_at = later(7 * DAY);
  if (!old && n.active) mail(email, 'доступ к панели', `${n.name}, вам открыли доступ к панели DuoTEC. Роль: ${access.ROLES[n.role]}.\n\nВойти: ${adminUrl()}\nУкажите эту почту, на неё придёт код.`);
  return { ok: true, ...team(s) };
});
on('shop', 'PATCH', '/admin/companies/:id', ({ s, p, b }) => {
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
on('prices', 'PUT', '/admin/companies/:id/prices/:sku', ({ s, p, b }) => {
  const c = companyOf(s, p.id), v = kop(b.price ?? null); if (!bySku(s, p.sku)) fail(404, 'Товар не найден');
  if (v === null) delete c.prices[p.sku]; else c.prices[p.sku] = v;
  return { ok: true };
});
on('shop', 'POST', '/admin/companies/:id/webconf', ({ s, p }) => { const c = companyOf(s, p.id); if (c.webconf_id) fail(409, 'ID уже привязан'); webconf(c); return { ok: true }; });
on('shop', 'POST', '/admin/companies/:id/merge', ({ s, p, b }) => {
  const c = companyOf(s, p.id), to = companyOf(s, Number.isInteger(b.into) ? b.into : NaN); if (c === to || c.inn !== to.inn) fail(422, 'Объединить можно только компании с одним ИНН');
  if (!to.webconf_id && c.webconf_id) Object.assign(to, { webconf_id: c.webconf_id, webconf_state: c.webconf_state }), checkWc(to);
  if (!to.edo_operator && c.edo_operator) Object.assign(to, { edo_operator: c.edo_operator, edo_id: c.edo_id });
  if (!to.bik && c.bik) for (const k of REQ) to[k] = c[k];
  if (c.note) to.note = [to.note, c.note].filter(Boolean).join('\n');
  for (const u of s.users) if (u.company_id === c.id) u.company_id = to.id;
  for (const o of s.orders) if (o.company_id === c.id) { o.company_id = to.id; o.request_key = `${o.id}-${o.request_key}`; }
  s.companies = s.companies.filter(x => x !== c); return { ok: true };
});
on('shop', 'PATCH', '/admin/orders/:id', ({ s, p, b }) => {
  const o = orderOf(s, p.id);
  if (b.prices != null) {
    if (typeof b.prices !== 'object') fail(422, 'Неверный список цен');
    if (!['new', 'processing'].includes(o.status)) fail(409, 'Цены можно менять до выставления счёта');
    for (const [sku, v] of Object.entries(b.prices)) { const k = kop(v), i = o.items.find(i => i.sku === sku); if (!i) fail(422, `В заказе нет товара ${sku.slice(0, 60)}`); i.price = k; }
  }
  editOrder(o, b, b.prices != null);
  return { ok: true };
});
on('shop', 'PUT', '/admin/orders/:id/invoice', ({ s, p, raw, q }) => {
  const o = orderOf(s, p.id);
  if (String.fromCharCode(...raw.subarray(0, 5)) !== '%PDF-') fail(422, 'Нужен файл счёта в формате PDF');
  if (o.status === 'cancelled') fail(409, 'Заказ отменён');
  saveInvoice(o, raw, q.get('number') || '');
  return { ok: true };
});
on('shop', 'GET', '/admin/orders/:id/invoice', ({ s, p }) => invoice(orderOf(s, p.id)));
on('prices', 'PATCH', '/admin/products/:sku', ({ s, p, b }) => { updateProducts(s, [[bySku(s, p.sku) || fail(404, 'Товар не найден'), b]]); return { ok: true }; });
on('prices', 'POST', '/admin/prices', ({ s, b }) => {
  if (!Array.isArray(b.rows) || b.rows.length > 5000) fail(422, 'Нет строк');
  const unknown = [], list = []; for (const r of b.rows) { const p = bySku(s, str(r?.sku)); if (p) list.push([p, r]); else unknown.push(str(r?.sku, 60)); }
  return { updated: list.length, unknown, changes: updateProducts(s, list, b.dry === true) };
});
const known = s => new Set(s.products.map(p => p.category)), PERCENT = 'Процент от -99 до 500, округление до 1, 10, 50 или 100 ₽';
on('prices', 'POST', '/admin/prices/bulk', ({ s, b }) => {
  const cats = known(s), few = (v, ok) => Array.isArray(v) && v.length && v.every(ok);
  if (!few(b.categories, c => cats.has(c)) || !few(b.tiers, t => TIER.includes(t))) fail(422, 'Выберите категории и уровни цен');
  if (badPercent(b.percent) || !ROUND.includes(b.round_to)) fail(422, PERCENT);
  return { changes: updateProducts(s, s.products.filter(p => b.categories.includes(p.category)).map(p => [p, Object.fromEntries(b.tiers.map(t => `price_${t}`).filter(k => p[k] !== null).map(k => [k, percentOf(p[k], b.percent, b.round_to)]))]), b.dry === true) };
});
on('prices', 'PUT', '/admin/rules', ({ s, b }) => {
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

/* ---------- карточки: хранилище для общих правил ---------- */
const cardOf = (s, id) => s.cards.find(c => c.id === id), listOf = (s, kind) => s.cards.filter(c => !kind || c.kind === kind).sort((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : 1)), copy = x => x && JSON.parse(JSON.stringify(x));
const rulesOf = s => content({ fail, now, mail, panel: adminUrl(), D: {
  rows: kind => s.rows[kind], card: id => copy(cardOf(s, id)), cards: kind => listOf(s, kind).map(copy), hasSku: sku => !!bySku(s, sku), addCard: c => addCard(s, c),
  putCard(c, old) { const x = bySku(s, c.sku); Object.assign(cardOf(s, c.id), c); Object.assign(x, { name: c.name, series: c.series, category: category(c), status: c.status }); if (c.status !== old.status) x.active = c.status === 'active' ? 1 : 0; },
  product: c => { const p = bySku(s, c.sku); return { active: p.active, price_base: p.price_base, orders_open: s.orders.filter(o => !['shipped', 'cancelled'].includes(o.status) && o.items.some(i => i.sku === c.sku)).length }; },
  photo: id => { const p = s.photos.find(p => p.id === id); return p && (p.builtin ? p : { ...p, src: shots.get(id)?.url || '' }); }, touch: () => { s.dirty = true; },
  addHistory: r => { s.history.push(copy({ id: ++s.seq.history, ...r })); if (s.history.length > 500) s.history.shift(); }, record: id => copy(s.history.find(r => r.id === id)),
  history: ({ card = null, before = null, after, limit = Infinity }) => { const l = s.history.filter(r => (!card || r.card === card) && (before === null || r.id < before) && (after === undefined || r.rev > after)).map(copy); return after === undefined ? l.reverse().slice(0, limit) : l; },
  addProposal: p => { s.proposals.push(copy({ id: ++s.seq.proposal, ...p })); return s.seq.proposal; }, putProposal: p => { Object.assign(s.proposals.find(x => x.id === p.id), copy(p)); }, proposal: id => copy(s.proposals.find(p => p.id === id)),
  proposals: ({ state = null, by = null }) => s.proposals.filter(p => (!state || p.state === state) && (!by || p.by.email === by)).map(copy).reverse(),
  judges: () => s.staff.filter(x => x.active && access.CAN[x.role].includes('cards.edit')).map(x => x.email), active: email => !!staffOf(s, email),
} });
const PROPOSE = 'cards.edit|cards.propose';
on('cards.read', 'GET', '/admin/cards', ({ who, rules }) => rules.list(who));
on(PROPOSE, 'POST', '/admin/cards', ({ b, who, rules }) => rules.create(b, who));
on(PROPOSE, 'PATCH', '/admin/cards', ({ b, who, rules }) => rules.batch(b, who));
on(PROPOSE, 'PATCH', '/admin/cards/:id', ({ p, b, who, rules }) => rules.edit(p.id, b, who));
on('cards.read', 'GET', '/admin/history', ({ q, rules }) => rules.history(q));
on('cards.edit', 'POST', '/admin/history/:id/undo', ({ p, b, who, rules }) => rules.undo(p.id, b, who));
on(PROPOSE, 'GET', '/admin/proposals', ({ q, who, rules }) => rules.proposals(q, who));
on('cards.edit', 'POST', '/admin/proposals/:id/accept', ({ p, b, who, rules }) => rules.accept(p.id, b, who));
on('cards.edit', 'POST', '/admin/proposals/:id/reject', ({ p, b, who, rules }) => rules.reject(p.id, b, who));
on(PROPOSE, 'POST', '/admin/proposals/:id/withdraw', ({ p, who, rules }) => rules.withdraw(p.id, who));
on(PROPOSE, 'POST', '/admin/photos', ({ s, got, who, rules }) => {
  if (got.error) throw got.error; const { id, pic } = got, blob = new Blob([pic.data], { type: pic.type }), old = s.photos.find(p => p.id === id && !p.builtin), week = later(-7 * DAY), used = rules.usedPhotos();
  if (old) old.created_at = now(); else s.photos.push({ id, ext: pic.ext, w: pic.w, h: pic.h, created_at: now(), created_by: who.email }); if (!shots.get(id)) keepShot(id, blob);
  const gone = s.photos.filter(p => !p.builtin && p.created_at < week && !used.has(p.id)).map(p => p.id); s.photos = s.photos.filter(p => !gone.includes(p.id)); save(s);
  return idb('readwrite', st => { st.put(blob, id); gone.forEach(x => st.delete(x)); }).catch(() => {}).then(() => ({ id, src: shots.get(id).url, w: pic.w, h: pic.h }));
}, async (raw, type) => { try { const pic = upload(raw, type, fail); return { pic, id: await hashOf(pic.data) }; } catch (error) { return { error }; } });
on('any', 'GET', '/photos/:id', ({ s, p }) => { const x = s.photos.some(x => x.id === p.id && !x.builtin) && shots.get(p.id); if (!x) fail(404, 'Фото не найдено'); return x.blob; });

/* ---------- объявления: хранилище для общих правил ---------- */
const board = s => notices({ fail, now, tiers: TIER, D: {
  all: () => s.notices.map(copy), one: id => copy(s.notices.find(n => n.id === id)), add: n => { s.notices.push(copy({ id: ++s.seq.notice, ...n })); return s.seq.notice; }, put: n => { Object.assign(s.notices.find(x => x.id === n.id), copy(n)); }, del: id => { s.notices = s.notices.filter(n => n.id !== id); },
  hit: (id, k) => { s.notices.find(n => n.id === id)[k]++; }, touch: () => { s.dirty = true; }, log: (to, subject) => send('notice', { to, subject, text: subject }),
} });
on('notices', 'GET', '/admin/notices', ({ s }) => board(s).list());
on('notices', 'POST', '/admin/notices', ({ s, b, who }) => board(s).create(b, who));
on('notices', 'PATCH', '/admin/notices/:id', ({ s, p, b, who }) => board(s).edit(p.id, b, who));
on('notices', 'DELETE', '/admin/notices/:id', ({ s, p, who }) => board(s).remove(p.id, who));
on('any', 'GET', '/notices', ({ s, user, company }) => board(s).shown({ user, company }));
on('any', 'POST', '/notices/:id/hit', ({ s, p, b, user }) => board(s).hit(p.id, b.kind, !staffOf(s, user?.email)));
/* ---------- журнал обновлений: так же ---------- */
const paper = s => news({ fail, now, D: {
  all: () => s.news.map(copy), one: id => copy(s.news.find(n => n.id === id)), add: n => { s.news.push(copy({ id: ++s.seq.news, ...n })); return s.seq.news; }, put: n => { Object.assign(s.news.find(x => x.id === n.id), copy(n)); }, del: id => { s.news = s.news.filter(n => n.id !== id); },
  touch: () => { s.dirty = true; }, log: (to, subject) => send('notice', { to, subject, text: subject }),
} });
on('notices', 'GET', '/admin/news', ({ s }) => paper(s).list());
on('notices', 'POST', '/admin/news', ({ s, b, who }) => paper(s).create(b, who));
on('notices', 'PATCH', '/admin/news/:id', ({ s, p, b, who }) => paper(s).edit(p.id, b, who));
on('notices', 'DELETE', '/admin/news/:id', ({ s, p, who }) => paper(s).remove(p.id, who));
on('any', 'GET', '/news', ({ s }) => paper(s).shown());
on('publish', 'POST', '/admin/publish', () => fail(501, 'В демо сайт не публикуется'));

/* ---------- счёт, ЭДО, журнал, интеграции ---------- */
const once = f => { let p; return () => p ??= f().catch(() => { p = null; fail(503, 'Не удалось загрузить данные демо. Проверьте интернет и повторите.'); }); };
const script = (file, name) => once(() => new Promise((ok, no) => { if (window[name]) return ok(); const el = document.createElement('script'); el.src = `${document.body.dataset.assets}assets/${file}?${window.DT.shop.v}`; el.onload = ok; el.onerror = no; document.head.append(el); }));
const loadInvoice = script('invoice.js', 'DTInvoice');
let fonts; const loadFonts = once(async () => { fonts = await Promise.all(['regular', 'bold'].map(async f => { const r = await fetch(`${document.body.dataset.assets}assets/fonts/invoice-${f}.ttf?${window.DT.shop.v}`); if (!r.ok) throw new Error(r.status); return new Uint8Array(await r.arrayBuffer()); })); });
const groups = () => integrations({ check: { inn: okInn, ogrn: okOgrn, bik: okBik, email: okEmail, account: okAccount, corrAccount: okCorr }, VAT: window.DTInvoice?.VAT || [], missing: window.DTInvoice?.missing || (() => []), TIERS: TIER, TIER_NAMES: TIERS, fail });
const valuesOf = (s, g) => Object.fromEntries(g.fields.map(f => [f.key, s.settings[`${g.id}.${f.key}`] || '']));
const moscow = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());
const numberFor = (s, o, given, prefix) => {
  const busy = n => Object.entries(s.numbers).some(([id, x]) => x === n && +id !== o.id) || s.orders.some(x => x.invoice_number === n && x.id !== o.id);
  if (given) { if (busy(given)) fail(409, `Номер ${given} уже у другого заказа`); return s.numbers[o.id] = given; }
  if (s.numbers[o.id]) return s.numbers[o.id];
  const year = moscow().slice(0, 4); let n; do n = `${prefix}${year % 100}-${String(s.seq.invoice[year] = (s.seq.invoice[year] || 0) + 1).padStart(4, '0')}`; while (busy(n)); return s.numbers[o.id] = n;
};
const saveInvoice = (o, bytes, number) => {
  if (o.invoice_file) dropFile(o.invoice_file); o.edo = o.edo_at = null;
  o.invoice_file = keepFile(bytes); o.invoice_number = str(number, 60) || null; o.invoice_at = now();
  if (['new', 'processing'].includes(o.status)) setStatus(o, 'invoiced'); else mailBuyer(o, 'счёт обновлён', `Мы обновили счёт к заказу ${o.number}. Скачать: ${accountUrl()}`);
};
on('shop', 'POST', '/admin/orders/:id/invoice', ({ s, p, b }) => {
  if (b.number != null && typeof b.number !== 'string') fail(422, 'Номер счёта должен быть строкой');
  const o = orderOf(s, p.id), v = orderView(o, { admin: true }), G = groups(), seller = valuesOf(s, G.group('seller')), I = window.DTInvoice, miss = I.missing(seller); if (o.status === 'cancelled') fail(409, 'Заказ отменён');
  if (miss.length) fail(409, `Заполните данные продавца: ${miss.map(x => x[1]).join(', ')}`, { need: 'seller' }); if (v.total === null) fail(409, 'Сначала укажите цену у каждого товара', { need: 'prices' }); if (!Number.isSafeInteger(v.total)) fail(422, 'Слишком большая сумма заказа');
  const number = numberFor(s, o, str(b.number, 60), seller.prefix); saveInvoice(o, I.makeInvoice({ seller, buyer: v.buyer, order: v, number, date: moscow(), font: fonts[0], fontBold: fonts[1] }), number); return { ok: true, number };
}, () => Promise.all([loadInvoice(), loadFonts()]));
on('shop', 'POST', '/admin/orders/:id/edo', ({ s, p }) => {
  const o = orderOf(s, p.id), G = groups(); if (G.stateOf(G.group('edo'), valuesOf(s, G.group('edo'))) !== 'on') fail(409, 'ЭДО не подключён. Заполните раздел «ЭДО» в настройках', { need: 'edo' });
  if (o.status === 'cancelled') fail(409, 'Заказ отменён'); if (!o.invoice_file) fail(409, 'Сначала нужен счёт'); if (o.edo) fail(409, 'Этот счёт уже отправлен в ЭДО');
  Object.assign(o, { edo: 'sent', edo_at: now() }); send('edo', { subject: `Счёт к заказу ${o.number}`, text: JSON.stringify({ event: 'invoice.send', order: o.number, invoice: o.invoice_number, participant: s.settings['edo.participant'] }, null, 2) }); return { ok: true, edo: 'queued' };
}, loadInvoice);
// Как box.journal в server/outbox.mjs, плюс text: точный текст отправки, его видно только в демо
const EVENTS = { 'order.created': 'Новый заказ', 'order.updated': 'Изменён заказ', 'order.status': 'Статус заказа' }, hostOf = v => { try { return new URL(v).host; } catch { return ''; } };
const logRow = (s, x) => ({ id: x.id, at: x.at, kind: x.kind, to: x.kind === 'mail' || x.kind === 'notice' ? x.to : x.kind === 'telegram' ? `чат ${s.settings['telegram.chat']}` : hostOf(s.settings[x.kind + '.url']), subject: x.kind === 'telegram' ? x.text.split('\n')[0] : x.kind === 'onec' ? `${EVENTS[x.subject]} ${JSON.parse(x.text).order.number}` : x.subject, state: 'sent', attempts: 1, error: null, text: x.text });
on('shop', 'GET', '/admin/journal', ({ s, q }) => {
  const kind = q.get('kind') || '', n = +(q.get('limit') || 100); if (kind && !['mail', 'telegram', 'webconf', 'onec', 'edo', 'notice'].includes(kind)) fail(422, 'Неизвестный вид записи');
  if (!Number.isInteger(n) || n < 1) fail(422, 'limit: целое число от 1 до 500');
  return { rows: s.log.filter(x => !kind || x.kind === kind).sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id).slice(0, Math.min(n, 500)).map(x => logRow(s, x)) };
});
const settingsView = s => { const G = groups(); return { groups: G.GROUPS.map(g => { const last = s.tests[g.id] || null, v = valuesOf(s, g); return G.view(g, v, { last, trouble: state => state !== 'off' && last && !last.ok ? last.text : null, from: f => !v[f.key] ? 'none' : f.readonly ? 'env' : 'panel' }); }) }; };
on('integrations', 'GET', '/admin/integrations', ({ s }) => settingsView(s), loadInvoice);
on('integrations', 'PATCH', '/admin/integrations/:id', ({ s, p, b }) => {
  const G = groups(), g = G.group(p.id), base = f => ['id_field', 'inn_field'].includes(f.key) || f.readonly ? SETTINGS[`${g.id}.${f.key}`] : f.key === 'notify_email' ? SETTINGS['mail.notify_email'] : '', changed = G.review(g, b, valuesOf(s, g), base);
  for (const [k, v] of changed) { const f = g.fields.find(f => f.key === k); s.settings[`${g.id}.${k}`] = v && f.type === 'secret' ? '•' : v || base(f); } if (changed.size) delete s.tests[g.id]; return settingsView(s);
}, loadInvoice);
on('integrations', 'POST', '/admin/integrations/:id/test', ({ s, p }) => {
  const G = groups(), g = G.group(p.id), v = valuesOf(s, g), st = G.stateOf(g, v), keep = (ok, text) => { s.tests[g.id] = { at: now(), ok, text }; return { ok, text }; };
  if (g.id === 'seller') { const m = window.DTInvoice.missing(v); return keep(!m.length, m.length ? `Не хватает: ${m.map(x => x[1]).join(', ')}` : 'Реквизиты сходятся, счета можно выставлять'); }
  if (g.id !== 'mail' && st !== 'on') fail(409, st === 'off' ? 'Сначала заполните и сохраните настройки' : 'Заполнены не все обязательные поля');
  return keep(true, 'Демо: запрос не отправляли. На рабочем сервере здесь будет настоящий ответ сервиса');
}, loadInvoice);

/* ---------- Excel: общий с сервером код из src/excel.mjs, загружается при первом обращении ---------- */
const crc32 = b => { let c = -1; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 && 0xedb88320); } return ~c >>> 0; };
// Сжатие в браузере только асинхронное, поэтому готовим куски заранее. null: распакованное больше предела, как в server/xlsx.mjs
const flate = async (Kind, data, left = Infinity) => {
  const r = new Blob([data]).stream().pipeThrough(new Kind('deflate-raw')).getReader(), out = [];
  try { for (let x; !(x = await r.read()).done;) { out.push(x.value); if ((left -= x.value.length) < 0) { r.cancel().catch(() => {}); return null; } } } catch {}   // порчу заметит проверка crc32
  return new Uint8Array(await new Blob(out).arrayBuffer());
};
let template;
const loadExcel = script('excel.js', 'DTExcel');
const loadTemplate = once(async () => { const r = await fetch(`${document.body.dataset.assets}data/DuoTEC_Data_Standard_2026.xlsx?${window.DT.shop.v}`); if (!r.ok) throw new Error(r.status); template = new Uint8Array(await r.arrayBuffer()); });
const openExcel = async (...books) => {
  await loadExcel(); await loadTemplate();
  const parts = [], E = window.DTExcel({ crc32, alloc: n => new Uint8Array(n), deflate: d => parts.find(p => p.from === d).to, inflate: raw => parts.find(p => p.from.buffer === raw.buffer && p.from.byteOffset === raw.byteOffset && p.from.length === raw.length).to, wording });
  let left = 64 << 20;   // на всю книгу, чтобы вкладке хватило памяти
  for (const b of [template, ...books]) { let l = []; try { l = E.unzip(b).packed(); } catch {} for (const from of l) { const to = await flate(DecompressionStream, from, Math.min(left, 8 << 20)); left -= to?.length || 0; parts.push({ from, to }); } }   // негодный файл объяснит importCards
  return { E, pack: async t => { for (const from of t.files.values()) parts.push({ from, to: await flate(CompressionStream, from) }); return new Blob([t.save()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }); } };
};
// Пока шло ожидание, данные мог поменять соседний запрос: читаем их заново и дальше не ждём
on('cards.read', 'GET', '/admin/cards.xlsx', async () => { const { E, pack } = await openExcel(), s = stored(); return pack(E.exportBook(template, k => listOf(s, k))); });
on('cards.edit', 'POST', '/admin/cards/import', async ({ raw, q, token }) => {
  const { E } = await openExcel(raw), s = cur = stored(), rules = rulesOf(s), who = staffOf(s, whoIs(s, token)?.email), dry = q.get('dry') === '1';
  return E.importCards(raw, { dry, fail, list: k => listOf(s, k), names: s.rows, template: () => template, save: (todo, fresh) => { if (!who?.can.includes('cards.edit')) fail(403, access.NO['cards.edit']); const added = rules.importing(todo, fresh, who); if (!dry) save(s); return added; } });
});

const whoIs = (s, token) => { const x = token && s.sessions.find(x => x.token === token && x.expires_at > now()); return x ? byId(s.users, x.user_id) : null; };
const handle = async (method, path, body, token) => {
  try {
    const url = new URL(path, 'http://x'), bin = typeof body?.arrayBuffer === 'function', raw = bin && body.size <= 10 << 20 ? new Uint8Array(await body.arrayBuffer()) : new Uint8Array();
    let r, m; for (const x of R) if (x.method === method && (m = x.re.exec(url.pathname))) { r = x; break; }
    if (!r) fail(404, 'Нет такого адреса');
    const got = await r.pre?.(raw, bin ? String(body.type).split(';')[0] : ''); await ready(); await showPhotos(); // дальше без ожиданий, чтобы соседний запрос не вклинился между чтением и записью
    const s = cur = stored(), user = whoIs(s, token), who = staffOf(s, user?.email), company = user?.company_id ? byId(s.companies, user.company_id) : null;
    if (r.role !== 'any' && !user) fail(401, 'Войдите в кабинет');
    if (r.role === 'client' && !company) fail(403, 'Это раздел клиента');
    if (!['any', 'user', 'client'].includes(r.role)) { if (!who) fail(403, 'Раздел доступен сотрудникам'); if (r.role !== 'team' && !r.role.split('|').some(x => who.can.includes(x))) fail(403, access.NO[r.role.split('|').at(-1)]); }
    if (bin && body.size > 10 << 20) fail(413, 'Файл или запрос слишком большой');
    // Как по сети: undefined исчезает, объекты копируются
    const b = body && !bin ? JSON.parse(JSON.stringify(body)) : {}; if (!isObj(b)) fail(400, 'Неверный JSON');
    let p; try { p = Object.fromEntries(Object.entries(m.groups || {}).map(([k, v]) => [k, decodeURIComponent(v)])); } catch { fail(400, 'Неверный адрес'); }
    const data = r.fn({ s, p, b, raw, q: url.searchParams, user, company, token, who, got, rules: rulesOf(s) });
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
['Как администратор', MANAGER, [
  ['manager/#home', 'Обзор', 'Что ждёт менеджера, воронка и суммы заказов'],
  ['manager/#companies/3', 'Новая компания', 'Проверьте заявку и назначьте уровень цен'],
  ['manager/#orders/7', 'Новый заказ', 'Укажите цену на АСН и создайте счёт в PDF с QR-кодом'],
  ['manager/#products', 'Цены', 'Формулы «Дилер = РРЦ − 25%» и изменение на процент'],
  ['manager/#cards', 'Карточки товаров', 'Фото, описание, параметры, статус с заменой, Excel'],
  ['manager/#notices', 'Объявления', 'Полоса над шапкой: включите, поставьте срок, посмотрите, как её увидят'],
  ['manager/#news', 'Журнал обновлений', 'Добавьте запись, и она появится на странице «О компании»'],
  ['manager/#table', 'Характеристики', 'Все модели в одной таблице: правка как в Excel, история каждой ячейки'],
  ['manager/#review', 'Согласование', 'Предложение автора ждёт решения'],
  ['manager/#log', 'Журнал', 'Письма, Telegram и данные для 1С после каждого действия'],
  ['manager/#staff', 'Доступ', 'Четыре роли: автор, редактор, менеджер, администратор'],
  ['manager/#integrations', 'Интеграции', 'Куда вводить ключи и реквизиты, проверка связи']]],
['Как автор', 'author@demo.ru', [
  ['manager/#table', 'Предложить правку', 'Измените ячейку и отправьте: редактор увидит, что было и что стало']]],
['Как редактор', 'editor@demo.ru', [
  ['manager/#review', 'Принять или вернуть правку', 'Можно принять всё или только часть']]]];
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

/* ---------- «Поделиться»: свои правки ссылкой или файлом ---------- */
// Передаём только отличия от начального демо: получатель накладывает их на своё. Время начальных записей у каждого своё, поэтому сравниваем со сдвигом
const SKIP = ['v', 'site', 'rows', 'log', 'codes', 'sessions', 'tests', 'request_key', 'last_at', 'views', 'clicks'], ISO = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/, BAD = ['__proto__', 'constructor', 'prototype'];
const keyBy = a => Array.isArray(a) && a.length && ['id', 'sku', 'email'].find(k => a.every(x => isObj(x) && x[k] !== undefined) && new Set(a.map(x => x[k])).size === a.length);
// Ответ: undefined (одинаково), { '=': новое }, { o: { ключ: отличие }, x: [удалённые ключи] } или { k: имя ключа, o, a: [новые записи], x }
const diff = (a, b, shift) => {
  if (a === b) return;
  if (typeof a === 'string' && typeof b === 'string' && ISO.test(a) && ISO.test(b) && Math.abs(new Date(a) - new Date(b) - shift) < 6e4) return;
  const k = keyBy(a), list = k && Array.isArray(b) && (!b.length || b.every(x => isObj(x) && x[k] !== undefined)), out = {};
  if (list) {
    const A = new Map(a.map(x => [String(x[k]), x])), B = new Set(b.map(x => String(x[k]))), o = {}, add = [];
    for (const x of b) { const y = A.get(String(x[k])); if (!y) add.push(x); else { const d = diff(y, x, shift); if (d) o[x[k]] = d; } }
    const gone = [...A.keys()].filter(x => !B.has(x)); if (Object.keys(o).length) out.o = o; if (add.length) out.a = add; if (gone.length) out.x = gone;
    return Object.keys(out).length ? { k, ...out } : undefined;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => !diff(x, b[i], shift))) return;
  if (isObj(a) && isObj(b)) {
    const o = {}, gone = Object.keys(a).filter(x => !SKIP.includes(x) && !(x in b));
    for (const [x, v] of Object.entries(b)) if (!SKIP.includes(x)) { const d = x in a ? diff(a[x], v, shift) : { '=': v }; if (d) o[x] = d; }
    if (Object.keys(o).length) out.o = o; if (gone.length) out.x = gone; return Object.keys(out).length ? out : undefined;
  }
  return JSON.stringify(a) === JSON.stringify(b) ? undefined : { '=': b };
};
const merge = (a, d) => {
  if (!isObj(d)) throw new Error('share'); if ('=' in d) return d['='];
  const o = isObj(d.o) ? d.o : {}, gone = new Set((Array.isArray(d.x) ? d.x : []).map(String));
  if (d.k) return [...(Array.isArray(a) ? a : []).filter(x => !gone.has(String(x[d.k]))).map(x => Object.hasOwn(o, String(x[d.k])) ? merge(x, o[x[d.k]]) : x), ...(Array.isArray(d.a) ? d.a : [])];
  const r = { ...(isObj(a) ? a : {}) }; gone.forEach(k => { delete r[k]; }); for (const [k, v] of Object.entries(o)) r[k] = merge(r[k], v); return r;
};
// Ссылку мог собрать кто угодно: без этих знаков текст не станет разметкой, даже если где-то забыли экранирование
const clean = (x, n = 0) => {
  if (n > 14) throw new Error('share');
  if (typeof x === 'string') return /^[\s\u0000-\u001f]*(javascript|data|vbscript|blob)\s*:/i.test(x) ? '' : x.replace(/</g, '‹').replace(/"([^"]*)"/g, '«$1»').replace(/"/g, '”').replace(/'/g, '’').replace(/`/g, '‘');
  if (Array.isArray(x)) return x.map(v => clean(v, n + 1));
  return isObj(x) ? Object.fromEntries(Object.entries(x).filter(([k]) => !BAD.includes(k)).map(([k, v]) => [clean(k, n + 1), clean(v, n + 1)])) : x;
};
const b64 = u => { let b = ''; for (let i = 0; i < u.length; i += 8192) b += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(b); }, unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const zip = async t => b64(new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unzip = async t => {
  const rd = new Blob([unb64(t.replace(/-/g, '+').replace(/_/g, '/'))]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), dec = new TextDecoder(); let s = '';
  for (;;) { const { done, value } = await rd.read(); if (done) return s + dec.decode(); s += dec.decode(value, { stream: true }); if (s.length > 3e6) { rd.cancel(); throw new Error('share'); } }
};
const OLD = 'Эта версия демо устарела. Попросите коллегу прислать новую ссылку или файл.', BROKEN = 'Не удалось прочитать. Возможно, скопирована не вся ссылка или файл другой.';
// Что передаём: { v, d: отличия, n: [[сколько, что]] }; в файле ещё p: { номер фото: [тип, base64] }
const SUM = { cards: 'карточки товаров', news: 'журнал обновлений', notices: 'объявления', products: 'цены и наличие', rules: 'формулы цен', companies: 'компании', orders: 'заказы', staff: 'доступ сотрудников', proposals: 'предложения правок', settings: 'интеграции' };
const pack = async () => {
  await ready(); const f = await site(), s = stored(), was = cur; let base; try { base = seed(f); } finally { cur = was; }
  const shift = new Date(base.companies[0].created_at) - new Date(s.companies[0].created_at), d = diff(base, s, shift) || { o: {} };
  return { v: V, d, used: s.photos.filter(p => !p.builtin && s.cards.some(c => c.photos.some(x => x.id === p.id))).map(p => p.id) };
};
const parts = d => Object.keys(SUM).filter(k => d.o && Object.hasOwn(d.o, k)).map(k => SUM[k]);
const check = x => { if (!isObj(x) || !isObj(x.d)) fail(422, BROKEN); if (x.v !== V) fail(409, OLD); return x; };
const PIC = { 'image/jpeg': [0xff, 0xd8, 0xff], 'image/webp': [0x52, 0x49, 0x46, 0x46] };
const accept = async x => {
  const f = await site(), was = cur; let s; try { s = seed(f); } finally { cur = was; }
  const { v, site: at, rows: rw, log, codes, sessions, tests } = s; s = { ...merge(s, clean(check(x).d)), v, site: at, rows: rw, log, codes, sessions, tests };
  // Фото есть только в файле. Без файла убираем их из карточек, чтобы не было пустых рамок
  const pics = Object.entries(isObj(x.p) ? x.p : {}).filter(([id, p]) => /^[\da-f]{32}$/.test(id) && Array.isArray(p) && PIC[p[0]] && typeof p[1] === 'string').map(([id, [type, t]]) => [id, type, unb64(t)]).filter(([, type, u]) => PIC[type].every((c, i) => u[i] === c)), have = new Set(pics.map(p => p[0]));
  if (!valid(s)) fail(422, BROKEN);
  s.photos = s.photos.filter(p => p.builtin || /^[\da-f]{32}$/.test(p.id)); s.cards.forEach(c => { c.photos = c.photos.filter(({ id }) => { const p = s.photos.find(p => p.id === id); return p && (p.builtin || have.has(id)); }); });
  window.DTDemo.reset(); for (const [id, type, u] of pics) keepShot(id, new Blob([u], { type }));
  save(s); if (pics.length) await idb('readwrite', st => { for (const [id, type, u] of pics) st.put(new Blob([u], { type }), id); }).catch(() => {});
};
const readShared = async t => { try { return check(JSON.parse(bas(await unzip(t)))); } catch (e) { if (e instanceof Fail) throw e; fail(422, BROKEN); } };

const box = (id, title, html) => { const d = Object.assign(document.createElement('dialog'), { className: 'ask dg' }); d.setAttribute('aria-labelledby', id); d.innerHTML = `<div class="ask-h"><h2 id="${id}">${title}</h2><button class="btn txt sm" type="button" data-x>Закрыть</button></div>${html}<p class="f-msg" role="status"></p>`; document.body.append(d); d.addEventListener('close', () => d.remove()); d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) d.close(); }); d.showModal(); return d; };
const num = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const incoming = async x => {
  const what = parts(x.d), pics = Object.keys(isObj(x.p) ? x.p : {}).length, had = parts((await pack()).d).length > 0;
  const d = box('dg-in', 'Демо от коллеги', `<p>${what.length ? `Изменено: ${what.join(', ')}${pics ? `, ${num(pics, 'фото', 'фото', 'фото')}` : ''}.` : 'В этой версии нет правок, откроется начальное демо.'} Остальное как в обычном демо.</p>${had ? '<p><b>Ваши правки в демо в этом браузере заменятся.</b></p>' : ''}<p class="acts"><button class="btn pri" type="button" data-go="${MANAGER}">Открыть как администратор</button><button class="btn" type="button" data-go="${CLIENT}">Открыть как клиент</button></p>`), m = d.querySelector('.f-msg');
  d.querySelectorAll('[data-go]').forEach(b => { b.onclick = async () => { m.textContent = 'Открываем…'; try { await accept(x); await window.DTShop.enter(b.dataset.go); } catch (e) { m.textContent = e instanceof Fail ? e.message : BROKEN; } }; });
};
const share = async () => {
  const x = await pack(), what = parts(x.d), n = x.used.length, { used, ...send } = x, link = new URL(document.body.dataset.assets, location.href).href + '?demo=1#demo=' + await zip(JSON.stringify(send)), long = link.length > 4000;
  const d = box('dg-sh', 'Поделиться демо', `<p>${what.length ? `Коллега увидит ваши правки: ${what.join(', ')}.` : 'Правок пока нет, коллега увидит начальное демо.'} Это копия на сейчас: после новых правок отправьте ещё раз.</p>
${n ? `<p><b>Есть загруженные фото: ${n}.</b> В ссылку они не помещаются, отправьте файл.</p>` : ''}${long ? '<p><b>Ссылка получилась длинной,</b> мессенджер может её обрезать. Надёжнее отправить файл.</p>' : ''}
<p class="acts"><button class="btn${n || long ? '' : ' pri'}" type="button" data-copy-link>Скопировать ссылку</button><button class="btn${n || long ? ' pri' : ''}" type="button" data-file>Скачать файл</button></p>
<div class="fld" data-manual hidden><label for="dg-l">Скопируйте ссылку вручную</label><input id="dg-l" readonly></div>
<h3>Прислали файл?</h3><p>Откройте его здесь, правки появятся в этом браузере.</p><p class="acts"><button class="btn sm" type="button" data-pick>Открыть файл</button><input type="file" accept=".json,application/json" hidden></p><p class="mut">Не вводите в демо настоящие цены и данные клиентов: их увидит каждый, у кого есть ссылка или файл.</p>`);
  const $ = q => d.querySelector(q), m = $('.f-msg'), pick = $('[type=file]');
  $('[data-copy-link]').onclick = async () => { try { await navigator.clipboard.writeText(link); m.textContent = 'Ссылка скопирована. Вставьте её в письмо или чат.'; } catch { $('[data-manual]').hidden = false; $('#dg-l').value = link; $('#dg-l').select(); } };
  $('[data-file]').onclick = async () => {
    await showPhotos(); const p = {}; for (const id of used) { const b = shots.get(id)?.blob; if (b) p[id] = [b.type, b64(new Uint8Array(await b.arrayBuffer()))]; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify({ ...send, p })], { type: 'application/json' })), download: 'duotec-demo.json' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    m.textContent = 'Файл скачан. Коллега открывает демо, нажимает «Поделиться» и «Открыть файл».';
  };
  $('[data-pick]').onclick = () => pick.click();
  pick.onchange = async () => { const f = pick.files[0]; pick.value = ''; if (!f) return; try { if (f.size > 60e6) fail(422, BROKEN); const x = check(JSON.parse(bas(await f.text()))); d.close(); await incoming(x); } catch (e) { m.textContent = e instanceof Fail ? e.message : BROKEN; } };
};
const openLink = async t => { try { await incoming(await readShared(t)); } catch (e) { box('dg-in', 'Демо от коллеги', `<p>${e instanceof Fail ? e.message : BROKEN}</p>`); } };

window.DTDemo = {
  handle, guide, share, openLink, pack, readShared, accept, zip, hint: HINT, log: () => stored()?.log || [],
  accounts: [['client@demo.ru', 'Интегратор: свои цены, заказы и счёт. Можно войти по телефону +7 000 000-00-01'], ['partner@demo.ru', 'Партнёр: скидка 25 % и спеццена, реквизиты не заполнены'], ['new@demo.ru', 'Новая компания: на проверке, цены скрыты'], [MANAGER, 'Администратор: всё, а ещё доступ и интеграции'], ['sales@demo.ru', 'Менеджер: компании, заказы, цены и объявления'], ['editor@demo.ru', 'Редактор: карточки, согласование и объявления'], ['author@demo.ru', 'Автор: правки карточек уходят на согласование']],
  requisites: sample,   // requisites(инн): выдуманные реквизиты, которые проходят проверку
  // Начальное состояние: вместе с заказами уходят вход и корзина, после вызова страницу нужно перезагрузить
  reset() { mem = null; files.clear(); shots.clear(); drop(NS); try { indexedDB.deleteDatabase(NS + 'photos'); } catch {} },
};
})();
