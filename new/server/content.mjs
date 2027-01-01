// Содержимое сайта: роли сотрудников, карточки, история, предложения, фото и объявления. Без базы и без HTTP: хранилище D даёт вызывающий.
// Один код для сервера и демо: после правки запустите `npm run demo` в папке server, он вставит файл в ../src/shop-demo.js

/* ---------- роли ---------- */
export const access = (() => {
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
export const wording = (() => {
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
export const picture = bytes => {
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
export const upload = (bytes, type, fail) => {
  if (bytes.length > upload.MAX) fail(413, upload.BIG);
  if (!['image/webp', 'image/jpeg'].includes(type)) fail(415, 'Подходят только фото WebP и JPEG');
  const p = picture(bytes); if (!p) fail(422, 'Файл не похож на целую картинку WebP или JPEG'); if (p.type !== type) fail(415, 'Содержимое файла не совпадает с его типом');
  if (p.w > 2000 || p.h > 2000) fail(422, `Фото ${p.w} × ${p.h} слишком большое. Длинная сторона: не больше 2000 точек`); return p;
};
upload.MAX = 1.5 * 2 ** 20; upload.BIG = 'Фото больше 1,5 МБ. Уменьшите его и загрузите ещё раз';

// Ссылка: https без логина в адресе или путь внутри сайта
export const siteLink = s => { if (/[\s"'<>\\]/.test(s)) return false; if (/^\/(?!\/)/.test(s)) return true; try { const u = new URL(s); return /^https:\/\//i.test(s) && !u.username && !u.password && u.hostname.includes('.'); } catch { return false; } };

/* ---------- объявления ----------
   D: all(), one(id), add(n) → id, put(n), del(id), hit(id, 'views' | 'clicks'), touch() правка меняет файлы сайта, log(почта, строка).
   Вид и правила одни для панели, сайта и файла data/notices.json */
export const notices = ({ D, fail, now, tiers }) => {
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
export const content = ({ D, fail, now, mail, panel }) => {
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
export const news = ({ D, fail, now }) => {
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
