// Настройки интеграций из панели. Значение из панели важнее .env, пустое возвращает к .env. Действует сразу: меняем тот же cfg, который читают все.
// Секреты лежат в базе зашифрованными (AES-256-GCM) и наружу не отдаются никогда
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as check from './checks.mjs';
import { goodUrl } from './http.mjs';
import { invoice } from './invoice.mjs';
import { TIERS, TIER_NAMES } from './prices.mjs';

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
    { key: 'vat', prop: 'seller.vat', label: 'НДС', hint: 'Спросите бухгалтера. Магазин не меняет цены, а только выделяет налог из них. Пока не выбрано, счета не создаются', type: 'select', options: invoice.VAT, required: true },
    { key: 'payment_days', prop: 'seller.payment_days', label: 'Срок оплаты, дней', hint: 'Пусто: срока в счёте не будет', type: 'number', ok: [v => digits(1, 3)(v) && +v > 0 && +v <= 365, 'Целое число от 1 до 365'] },
    text('prefix', 'seller.prefix', 'Начало номера счёта', 'Например ДТ-. Дальше магазин ставит год и номер по порядку: ДТ-26-0001', { ok: [v => /^[\p{L}\d/_.-]{1,10}$/u.test(v), 'До 10 знаков: буквы, цифры, дефис, точка, косая черта'] }),
    { key: 'auto', prop: 'seller.auto', label: 'Выставлять счёт сразу', hint: 'Если у всех товаров заказа есть цена, счёт уйдёт клиенту без менеджера', type: 'select', options: [['0', 'Нет, счёт создаёт менеджер'], ['1', 'Да, сразу после заказа']] }] },
  { id: 'onec', title: '1С', kinds: ['onec'], fields: [
    url('url', 'onecUrl', 'Адрес HTTP-сервиса 1С', 'Сюда магазин сообщает о заказах. Пусто: 1С забирает заказы сама'),
    secret('secret', 'onecSecret', 'Секрет подписи', 'Им подписаны сообщения магазина, заголовок X-Signature. Тот же секрет укажите в 1С', { ok: KEY32 }),
    secret('integration_key', 'integrationKey', 'Ключ для 1С и ЭДО', 'С ним 1С и шлюз ЭДО обращаются к магазину, заголовок X-Api-Key', { ok: KEY32 }),
    text('login', 'onecLogin', 'Логин обмена с сайтом', 'Для стандартного обмена 1С (CommerceML). Придумайте сами и укажите в настройках обмена в 1С', { ok: [v => /^[\x21-\x39\x3b-\x7e]{3,60}$/.test(v), 'От 3 до 60 латинских букв и цифр, без пробелов и двоеточий'] }),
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
const at = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
const put = (o, p, v) => { const k = p.split('.'), l = k.pop(); k.reduce((x, y) => x[y] ??= {}, o)[l] = v; };

function secretBox(cfg) {
  let raw = cfg.settingsKey; const file = join(cfg.dataDir, 'settings.key');
  if (!raw) {
    if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
    chmodSync(file, 0o600); raw = readFileSync(file, 'utf8').trim();
    if (raw.length < 32) throw new Error('Файл settings.key повреждён. Верните его из копии или удалите и введите ключи интеграций заново');
  }
  const key = createHash('sha256').update('duotec settings ' + raw).digest();
  return {
    // Имя настройки входит в подпись: шифр нельзя переставить в другое поле
    seal(name, v) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(name)), x = Buffer.concat([c.update(v, 'utf8'), c.final()]); return 'v1:' + Buffer.concat([iv, c.getAuthTag(), x]).toString('base64'); },
    open(name, s) { const b = Buffer.from(s.slice(3), 'base64'), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(name)).setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); },
  };
}

export function settings({ db, cfg, fail, now }) {
  const all = q => db.prepare(q).all(), run = (q, ...a) => db.prepare(q).run(...a), box = secretBox(cfg);
  const base = new Map(GROUPS.flatMap(g => g.fields).map(f => [f.prop, at(cfg, f.prop) || ''])); // что задано в .env
  const panel = new Map(), broken = new Set(), id = (g, f) => `${g.id}.${f.key}`;
  const group = x => GROUPS.find(g => g.id === x) || fail(404, 'Нет такой интеграции');
  const load = () => {
    panel.clear(); broken.clear(); const rows = new Map(all('SELECT key, value FROM settings').map(r => [r.key, r.value]));
    for (const g of GROUPS) for (const f of g.fields) {
      const k = id(g, f); let v = rows.get(k);
      if (v !== undefined && f.type === 'secret') try { v = box.open(k, v); } catch { broken.add(k); v = undefined; }
      if (v !== undefined) panel.set(k, v);
      put(cfg, f.prop, v ?? base.get(f.prop));
    }
  };
  load(); if (broken.size) console.error(`[настройки] не удалось расшифровать: ${[...broken].join(', ')}. Верните прежний SETTINGS_KEY или файл settings.key либо введите ключи в панели заново`);

  // Что получится после правки: проверки связанных полей
  const cross = (g, v, changed) => {
    const e = {}, put = (k, m) => { e[k] ??= m; };
    if (g.id === 'seller') {
      if (v.bik && v.account && !check.account(v.account, v.bik)) put('account', 'Счёт не подходит к этому БИК');
      if (v.bik && v.corr_account && !check.corrAccount(v.corr_account, v.bik)) put('corr_account', 'Корреспондентский счёт не подходит к этому БИК');
      if (v.inn && v.ogrn && (v.inn.length === 12) !== (v.ogrn.length === 15)) put('ogrn', v.inn.length === 12 ? 'У ИП нужен ОГРНИП: 15 цифр' : 'У компании нужен ОГРН: 13 цифр');
    }
    // Новый адрес не получает прежний ключ молча: его надо ввести ещё раз
    const origin = u => URL.canParse(u || '') ? new URL(u).origin : '';
    for (const [u, k] of Object.entries(g.keep || {})) if (changed.has(u) && v[u] && v[k] && !changed.has(k) && !Object.keys(g.keep).some(x => origin(value(g, field(g, x))) === origin(v[u]))) put(k, 'Адрес сменился. Введите ключ ещё раз');
    return e;
  };
  const field = (g, k) => g.fields.find(f => f.key === k), value = (g, f) => at(cfg, f.prop) || '';
  const values = g => Object.fromEntries(g.fields.map(f => [f.key, value(g, f)]));
  const set = (gid, body, user) => {
    const g = group(gid), e = {}, next = values(g), changed = new Map();
    for (const [k, raw] of Object.entries(body)) {
      const f = field(g, k); if (!f) { e[k] = 'Нет такого поля'; continue; }
      if (f.readonly) { e[k] = 'Задаётся только в файле .env'; continue; }
      if (raw !== null && !['string', 'number'].includes(typeof raw)) { e[k] = 'Неверное значение'; continue; }
      const v = raw === null ? '' : String(raw).trim();
      if (v && (v.length > 500 || /[\u0000-\u001f\u007f]/.test(v))) { e[k] = 'Слишком длинно или есть недопустимые знаки'; continue; }
      if (v && f.type === 'secret' && !/^[\x21-\x7e]+$/.test(v)) { e[k] = 'Ключ состоит из латинских букв, цифр и знаков без пробелов'; continue; }
      if (v && f.type === 'select' && !f.options.some(o => o[0] === v)) { e[k] = 'Выберите из списка'; continue; }
      if (v && f.ok && !f.ok[0](v)) { e[k] = f.ok[1]; continue; }
      changed.set(k, v); next[k] = v || base.get(f.prop);
    }
    if (!Object.keys(e).length) Object.assign(e, cross(g, next, changed));
    if (Object.keys(e).length) fail(422, 'Проверьте выделенные поля', { fields: e });
    db.tx(() => {
      for (const [k, v] of changed) {
        const f = field(g, k), key = id(g, f);
        if (!v) run('DELETE FROM settings WHERE key = ?', key);
        else run('INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by', key, f.type === 'secret' ? box.seal(key, v) : v, now(), user);
      }
      if (changed.size) run('DELETE FROM integration_tests WHERE id = ?', g.id); // прежняя проверка была для других значений
    });
    load(); return changed.size > 0;
  };

  const pair = (a, b) => a && b ? 1 : a || b ? -1 : 0;
  const stateOf = (g, v) => {
    const filled = g.fields.some(f => v[f.key] && f.type !== 'select' && !['id_field', 'inn_field'].includes(f.key));
    if (g.id === 'mail') return cfg.smtpUrl ? 'on' : 'off';
    if (g.id === 'site') return filled ? 'on' : 'off';
    if (g.id === 'seller') return !filled && !v.vat ? 'off' : invoice.missing(v).length ? 'partial' : 'on';
    if (g.id === 'webconf') return ['off', 'on', 'partial'].at(pair(v.url || v.check_url, v.key));
    if (g.id === 'onec') { const p = [pair(v.url, v.secret), pair(v.login, v.password), v.integration_key ? 1 : 0]; return p.includes(-1) || !p.includes(1) && filled ? 'partial' : p.includes(1) ? 'on' : 'off'; }
    return !filled ? 'off' : g.fields.every(f => !f.required || v[f.key]) ? 'on' : 'partial';
  };
  const list = () => {
    const stuck = new Map(all('SELECT kind, max(error) error FROM outbox WHERE attempts > 0 GROUP BY kind').map(r => [r.kind, r.error])), tests = new Map(all('SELECT * FROM integration_tests').map(r => [r.id, { at: r.at, ok: !!r.ok, text: r.text }]));
    return { groups: GROUPS.map(g => {
      const v = values(g), last = tests.get(g.id) || null, lost = g.fields.filter(f => broken.has(id(g, f))), wait = g.kinds.map(k => stuck.get(k)).find(Boolean); let state = stateOf(g, v);
      const error = lost.length ? `Не удалось расшифровать: ${lost.map(f => f.label).join(', ')}. Введите заново` : state === 'off' ? null : wait ? `Сообщения не уходят: ${wait}` : last && !last.ok ? last.text
        : g.id === 'onec' && state !== 'off' && !cfg.apiUrlSet ? 'В файле .env не задан API_URL, поэтому ссылки на счета для 1С не откроются' : null;
      if (error) state = 'error';
      return { id: g.id, title: g.title, state, error, last, fields: g.fields.map(f => ({ key: f.key, label: f.label, hint: f.hint, type: f.type, ...(f.options ? { options: f.options } : {}), value: f.type === 'secret' ? null : v[f.key] || null, set: !!v[f.key], source: panel.has(id(g, f)) ? 'panel' : v[f.key] ? 'env' : 'none', required: !!f.required, ...(f.readonly ? { readonly: true } : {}) })) };
    }) };
  };
  const remember = (gid, ok, text) => { run('INSERT INTO integration_tests (id, at, ok, text) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET at = excluded.at, ok = excluded.ok, text = excluded.text', gid, now(), ok ? 1 : 0, text); return { ok, text }; };
  return { list, set, remember, group, state: gid => stateOf(group(gid), values(group(gid))) };
}
