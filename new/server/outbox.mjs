// Внешние сервисы. Задания лежат в таблице outbox, после сбоя повторяются с растущей паузой.
// Доставка «хотя бы один раз»: если сервер упал сразу после отправки, задание уйдёт повторно.
import { createHmac } from 'node:crypto';
import nodemailer from 'nodemailer';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hide } from './config.mjs';
import { call, post, why } from './http.mjs';
import { orderExport } from './orders.mjs';

// Пауза растёт от 1 минуты до 6 часов: 12 попыток занимают сутки, 36 попыток неделю
const MAX = { mail: 36, telegram: 12, webconf: 36, onec: 36, edo: 36 };
const now = () => new Date().toISOString();
const pick = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
const DAY = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date(d));

export function outbox(db, cfg, log = console) {
  const mailer = cfg.smtpUrl ? nodemailer.createTransport({ url: cfg.smtpUrl, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 }) : null;
  const running = new Map(); let stopped = false;
  // Чего не хватает для отправки, то в очередь не ставим. expires: после этого времени отправлять незачем (коды входа)
  const ready = { mail: () => true, telegram: () => cfg.tgToken && cfg.tgChat, webconf: p => cfg.webconfKey && (p.check ? cfg.webconfCheckUrl : cfg.webconfUrl), onec: () => cfg.onecUrl && cfg.onecSecret, edo: () => cfg.edoUrl && cfg.edoKey && cfg.edoParticipant };
  const add = (kind, payload, companyId = null, expires = null) => {
    if (!ready[kind](payload)) return false;
    db.prepare('INSERT INTO outbox (kind, company_id, payload, created_at, next_at, expires_at) VALUES (?,?,?,?,?,?)').run(kind, companyId, JSON.stringify(payload), now(), now(), expires);
    setImmediate(run); return true;
  };
  const orderOf = id => db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  const bearer = key => ({ Authorization: `Bearer ${key}` });
  // Тело подписано целиком: 1С проверяет X-Signature тем же секретом
  const toOnec = (data, timeout) => { const body = JSON.stringify(data); return post(cfg.onecUrl, body, { 'X-Signature': 'sha256=' + createHmac('sha256', cfg.onecSecret).update(body).digest('hex') }, timeout); };
  const toChat = (text, timeout) => post(`${cfg.tgBase}/bot${cfg.tgToken}/sendMessage`, JSON.stringify({ chat_id: cfg.tgChat, text, link_preview_options: { is_disabled: true } }), {}, timeout);
  const send = {
    async mail(p) {
      if (!mailer) { log.log(`[письмо] ${p.to}: ${p.subject}\n${p.text}`); return; }
      await mailer.sendMail({ from: cfg.mailFrom, to: { name: '', address: p.to }, subject: p.subject, text: p.text });
    },
    telegram: p => toChat(p.text),
    // Единственное место, которое знает формат API WebConfigurator
    async webconf(p, row) {
      const c = db.prepare('SELECT c.*, u.name AS person, u.phone, u.email FROM companies c LEFT JOIN users u ON u.company_id = c.id WHERE c.id = ? ORDER BY u.id LIMIT 1').get(row.company_id);
      if (!c) return;
      const key = bearer(cfg.webconfKey);
      // ID, который указал клиент: привязываем, если в WebConfigurator у него тот же ИНН. Иначе решает менеджер
      if (p.check) {
        if (c.webconf_state !== 'claimed') return;
        const r = await post(cfg.webconfCheckUrl, JSON.stringify({ id: c.webconf_id }), key).catch(e => { if (e.status !== 404) throw e; });
        if (String(pick(r, cfg.webconfInnField)) === c.inn) db.prepare("UPDATE companies SET webconf_state = 'linked' WHERE id = ? AND webconf_id = ? AND webconf_state = 'claimed'").run(c.id, c.webconf_id);
        return;
      }
      if (c.webconf_id) return;
      const r = await post(cfg.webconfUrl, JSON.stringify({ name: c.name, inn: c.inn, city: c.city, contact: c.person, phone: c.phone, email: c.email }), { ...key, 'Idempotency-Key': `duotec-company-${c.id}` });
      const id = pick(r, cfg.webconfIdField);
      if (!['string', 'number'].includes(typeof id) || id === '') throw new Error(`В ответе WebConfigurator нет поля ${cfg.webconfIdField}`);
      db.prepare("UPDATE companies SET webconf_id = ?, webconf_state = 'created' WHERE id = ? AND webconf_id IS NULL").run(String(id), c.id);
    },
    // Заказ берём из базы в момент отправки: после сбоя 1С получит свежее состояние, порядок событий не важен
    onec: (p, row) => toOnec({ event: p.event, event_id: row.id, sent_at: now(), order: orderExport(db, orderOf(p.order_id), cfg.apiUrl) }),
    // Формат шлюза ЭДО описан в docs-integrations.md
    async edo(p, row) {
      const o = orderOf(p.order_id); if (o.invoice_file !== p.file) return; // счёт заменили, нужен новый запрос
      const b = JSON.parse(o.buyer), s = cfg.seller, party = x => ({ name: x.name || '', inn: x.inn || '', kpp: x.kpp || '' });
      const r = await post(cfg.edoUrl, JSON.stringify({
        event: 'document.send', event_id: row.id, sent_at: now(),
        document: { type: 'invoice', number: o.invoice_number, date: DAY(o.invoice_at), file_name: `invoice-${o.number}.pdf`, content_type: 'application/pdf', content_base64: readFileSync(join(cfg.dataDir, 'invoices', o.invoice_file)).toString('base64') },
        seller: { ...party(s), participant_id: cfg.edoParticipant }, buyer: { ...party(b), operator: b.edo_operator || '', participant_id: b.edo_id || '', address: b.legal_address || '', contact: b.contact }, order: orderExport(db, o, cfg.apiUrl),
      }), { ...bearer(cfg.edoKey), 'Idempotency-Key': `duotec-edo-${row.id}` });
      db.prepare("UPDATE orders SET edo_state = ? WHERE id = ? AND edo_state IN ('queued','failed')").run(['signed', 'rejected'].includes(r.state) ? r.state : 'sent', o.id);
    },
  };
  const failed = (row, e) => {
    const n = row.attempts + 1, dead = n >= MAX[row.kind] ? 1 : 0;
    const msg = hide(e.cause?.code || e.message, cfg);
    db.prepare('UPDATE outbox SET attempts = ?, failed = ?, error = ?, next_at = ? WHERE id = ?').run(n, dead, msg.slice(0, 300), new Date(Date.now() + Math.min(2 ** (n - 1) * 60e3, 6 * 3600e3)).toISOString(), row.id);
    if (dead && row.kind === 'webconf') db.prepare("UPDATE companies SET webconf_state = 'failed' WHERE id = ? AND webconf_id IS NULL").run(row.company_id);
    if (dead && row.kind === 'edo') db.prepare("UPDATE orders SET edo_state = 'failed' WHERE id = ? AND edo_state = 'queued'").run(JSON.parse(row.payload).order_id);
    log.error(`[${row.kind}] попытка ${n}: ${msg.slice(0, 300)}`);
  };
  /* ---------- журнал ---------- */
  // Кому и о чём, без текста. Коды входа в журнал отправленного не попадают, а в очереди видны без самого кода
  const about = r => {
    const p = JSON.parse(r.payload), no = () => orderOf(p.order_id)?.number || '', host = u => URL.canParse(u) ? new URL(u).host : '';
    if (r.kind === 'mail') return [p.to, r.expires_at ? 'DuoTEC: код для входа' : p.subject];
    if (r.kind === 'telegram') return [`чат ${cfg.tgChat}`, p.text.split('\n')[0]];
    if (r.kind === 'webconf') return [host(p.check ? cfg.webconfCheckUrl : cfg.webconfUrl), p.check ? `Проверить ID компании № ${r.company_id}` : `Создать компанию № ${r.company_id}`];
    return r.kind === 'edo' ? [host(cfg.edoUrl), `Счёт к заказу ${no()}`] : [host(cfg.onecUrl), `${{ 'order.created': 'Новый заказ', 'order.updated': 'Изменён заказ', 'order.status': 'Статус заказа' }[p.event]} ${no()}`];
  };
  const write = (id, kind, to, subject, state, attempts, error) => db.prepare('INSERT INTO journal (id, at, kind, address, subject, state, attempts, error) VALUES (?,?,?,?,?,?,?,?)').run(id, now(), kind, to, String(subject).slice(0, 200), state, attempts, error);
  // Событие без отправки, например загрузка из 1С. Номер берём из общей с outbox нумерации; точный повтор только обновляет время
  const note = (kind, to, subject, state, error = null) => {
    const old = db.prepare('SELECT * FROM journal WHERE kind = ? AND address = ? ORDER BY id DESC LIMIT 1').get(kind, to);
    if (old && old.subject === subject && old.state === state && old.error === error) return void db.prepare('UPDATE journal SET at = ? WHERE id = ?').run(now(), old.id);
    const id = db.prepare("INSERT INTO outbox (kind, payload, failed, created_at, next_at) VALUES (?, '{}', 1, '', '')").run(kind).lastInsertRowid; db.prepare('DELETE FROM outbox WHERE id = ?').run(id); write(id, kind, to, subject, state, 1, error);
  };
  const journal = (kind, limit) => {
    const q = kind ? 'WHERE kind = ?' : '', a = kind ? [kind, limit] : [limit];
    return [...db.prepare(`SELECT * FROM outbox ${q} ORDER BY id DESC LIMIT ?`).all(...a).map(r => { const [to, subject] = about(r); return { id: r.id, at: r.created_at, kind: r.kind, to, subject, state: r.failed ? 'failed' : 'waiting', attempts: r.attempts, error: r.error }; }),
      ...db.prepare(`SELECT id, at, kind, address AS "to", subject, state, attempts, error FROM journal ${q} ORDER BY id DESC LIMIT ?`).all(...a).map(r => ({ ...r }))].sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id).slice(0, limit);
  };

  /* ---------- кнопка «Проверить» ---------- */
  // Настоящий запрос, который у сервиса ничего не меняет. Ответ: понятная строка или ошибка
  const probe = {
    async mail(to) { await send.mail({ to, subject: 'DuoTEC: проверка связи', text: `Почта магазина работает.\n\nDuoTEC\n${cfg.siteUrl}` }); return mailer ? `Письмо отправлено на ${to}. Если его нет, посмотрите в спаме` : 'Почтовый сервер не задан, письмо записано в журнал сервера'; },
    async telegram() { await toChat('Проверка связи', 8000).catch(e => { throw e.status === 400 ? new Error('Telegram не нашёл чат. Проверьте номер и что бот в него добавлен') : [401, 404].includes(e.status) ? new Error('Telegram не принял ключ бота') : e; }); return 'Сообщение «Проверка связи» отправлено в чат'; },
    async dadata() { const r = await party('7707083893', 8000); if (!r) throw new Error('DaData ответила, но не нашла известную компанию'); return 'DaData отвечает, реквизиты по ИНН заполняются'; },
    async webconf() {
      const key = bearer(cfg.webconfKey), out = [];
      if (cfg.webconfCheckUrl) { await post(cfg.webconfCheckUrl, JSON.stringify({ id: 'duotec-ping' }), key, 8000).catch(e => { if (e.status !== 404) throw e; }); out.push('Адрес проверки ID отвечает, ключ подошёл.'); }
      // Компанию не создаём, поэтому о ключе этот запрос говорит не всегда
      if (cfg.webconfUrl) { const r = await call(cfg.webconfUrl, { method: 'OPTIONS', headers: key, timeout: 8000 }); if ([401, 403, 404].includes(r.status) || r.status >= 500) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); out.push('Адрес создания компаний отвечает. Создание и ключ для него проверятся на первой регистрации.'); }
      return out.join(' ');
    },
    async onec() { if (!cfg.onecUrl) return 'Адрес 1С не задан, проверять нечего: 1С обращается к магазину сама'; await toOnec({ event: 'ping', event_id: 0, sent_at: now(), order: null }, 8000); return '1С приняла проверочное событие ping'; },
    async edo() { await post(cfg.edoUrl, JSON.stringify({ event: 'ping', event_id: 0, sent_at: now() }), bearer(cfg.edoKey), 8000); return 'Шлюз ЭДО отвечает, ключ подошёл'; },
    async site() { if (!cfg.site.formEndpoint) return 'Значения записаны. На сайте они появятся после публикации'; const r = await call(cfg.site.formEndpoint, { method: 'OPTIONS', timeout: 8000 }); if (r.status === 404 || r.status >= 500) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); return 'Адрес приёма заявок отвечает. Остальное появится на сайте после публикации'; },
  };
  const test = async (id, email) => { try { return [true, await probe[id](email)]; } catch (e) { return [false, hide(why(e), cfg).slice(0, 300)]; } };
  // Компания по ИНН из DaData; undefined, если не нашлась
  const party = async (inn, timeout = 6000) => (await post(cfg.dadataBase + '/findById/party', JSON.stringify({ query: inn, count: 1, branch_type: 'MAIN' }), { Authorization: 'Token ' + cfg.dadataToken }, timeout)).suggestions?.[0];

  // У каждого сервиса своя очередь: зависший Telegram или 1С не задерживает письма. Коды входа идут первыми
  const lane = async kind => {
    for (;;) {
      db.prepare('DELETE FROM outbox WHERE expires_at <= ?').run(now());
      const row = !stopped && db.prepare('SELECT * FROM outbox WHERE kind = ? AND failed = 0 AND next_at <= ? ORDER BY expires_at IS NULL, id LIMIT 1').get(kind, now());
      if (!row) return;
      try { const p = JSON.parse(row.payload); if (!ready[kind](p)) throw new Error('Интеграция отключена в настройках'); await send[kind](p, row); } catch (e) { failed(row, e); continue; }
      db.tx(() => { if (!db.prepare('DELETE FROM outbox WHERE id = ?').run(row.id).changes || row.expires_at) return; const [to, subject] = about(row); write(row.id, row.kind, to, subject, 'sent', row.attempts + 1, null); });
    }
  };
  // Ждёт, пока в очередях не останется заданий, которым пора уходить
  function run() {
    if (!stopped) for (const kind of Object.keys(MAX)) if (!running.has(kind)) running.set(kind, lane(kind).catch(e => log.error(`[${kind}]`, e)).finally(() => running.delete(kind)));
    return Promise.all(running.values());
  }
  // Компании, которые ждали подключения API WebConfigurator
  const sweep = () => { if (cfg.webconfUrl) db.prepare("SELECT id FROM companies c WHERE webconf_state = 'pending' AND webconf_id IS NULL AND status IN ('pending','approved') AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.kind = 'webconf' AND o.company_id = c.id)").all().forEach(c => add('webconf', {}, c.id)); };
  // При запуске пробуем заново всё, что не ушло: обычно сервер перезапускают после исправления настроек
  const wake = kind => {
    // Настройки одной интеграции сменили в панели: торопим только её очередь
    if (kind) { db.prepare('UPDATE outbox SET failed = 0, attempts = 0, error = NULL, next_at = ? WHERE kind = ?').run(now(), kind); if (kind === 'webconf') { sweep(); wakeChecks(); } return run(); }
    db.prepare('UPDATE outbox SET failed = 0, attempts = 0, next_at = ?').run(now()); wakeChecks();
  };
  // Указанные клиентами ID, которые ещё никто не проверил: проверку могли подключить только сейчас
  const wakeChecks = () => { if (cfg.webconfCheckUrl) db.prepare("SELECT id FROM companies c WHERE webconf_state = 'claimed' AND status IN ('pending','approved') AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.kind = 'webconf' AND o.company_id = c.id)").all().forEach(c => add('webconf', { check: true }, c.id)); };
  // Дать закончить текущую отправку и больше ничего не начинать
  const stop = () => { stopped = true; return Promise.all(running.values()); };
  return { add, run, sweep, wake, stop, note, journal, test, party };
}
