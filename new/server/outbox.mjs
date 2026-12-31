// Внешние сервисы. Задания лежат в таблице outbox, после сбоя повторяются с растущей паузой.
// Доставка «хотя бы один раз»: если сервер упал сразу после отправки, задание уйдёт повторно.
import { createHmac } from 'node:crypto';
import nodemailer from 'nodemailer';
import { orderExport } from './orders.mjs';

// Пауза растёт от 1 минуты до 6 часов: 12 попыток занимают сутки, 36 попыток неделю
const MAX = { mail: 36, telegram: 12, webconf: 36, onec: 36 };
const now = () => new Date().toISOString();
const pick = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
const post = async (url, body, headers = {}) => {
  const r = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers }, body });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}: ${text.slice(0, 200)}`), { status: r.status });
  try { return JSON.parse(text); } catch { return {}; }
};

export function outbox(db, cfg, log = console) {
  const mailer = cfg.smtpUrl ? nodemailer.createTransport({ url: cfg.smtpUrl, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 }) : null;
  const running = new Map(); let stopped = false;
  // expires: после этого времени отправлять незачем (коды входа)
  const add = (kind, payload, companyId = null, expires = null) => {
    if (kind === 'telegram' && !cfg.tgToken || kind === 'webconf' && !(payload.check ? cfg.webconfCheckUrl : cfg.webconfUrl) || kind === 'onec' && !cfg.onecUrl) return;
    db.prepare('INSERT INTO outbox (kind, company_id, payload, created_at, next_at, expires_at) VALUES (?,?,?,?,?,?)').run(kind, companyId, JSON.stringify(payload), now(), now(), expires);
    setImmediate(run);
  };
  const send = {
    async mail(p) {
      if (!mailer) { log.log(`[письмо] ${p.to}: ${p.subject}\n${p.text}`); return; }
      await mailer.sendMail({ from: cfg.mailFrom, to: { name: '', address: p.to }, subject: p.subject, text: p.text });
    },
    telegram: p => post(`${cfg.tgBase}/bot${cfg.tgToken}/sendMessage`, JSON.stringify({ chat_id: cfg.tgChat, text: p.text, link_preview_options: { is_disabled: true } })),
    // Единственное место, которое знает формат API WebConfigurator
    async webconf(p, row) {
      const c = db.prepare('SELECT c.*, u.name AS person, u.phone, u.email FROM companies c LEFT JOIN users u ON u.company_id = c.id WHERE c.id = ? ORDER BY u.id LIMIT 1').get(row.company_id);
      if (!c) return;
      const key = { Authorization: `Bearer ${cfg.webconfKey}` };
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
    onec(p, row) {
      const body = JSON.stringify({ event: p.event, event_id: row.id, sent_at: now(), order: orderExport(db, db.prepare('SELECT * FROM orders WHERE id = ?').get(p.order_id), cfg.apiUrl) });
      return post(cfg.onecUrl, body, { 'X-Signature': 'sha256=' + createHmac('sha256', cfg.onecSecret).update(body).digest('hex') });
    },
  };
  const failed = (row, e) => {
    const n = row.attempts + 1, dead = n >= MAX[row.kind] ? 1 : 0;
    let msg = String(e.cause?.code || e.message); if (cfg.tgToken) msg = msg.replaceAll(cfg.tgToken, '***');
    db.prepare('UPDATE outbox SET attempts = ?, failed = ?, error = ?, next_at = ? WHERE id = ?').run(n, dead, msg.slice(0, 300), new Date(Date.now() + Math.min(2 ** (n - 1) * 60e3, 6 * 3600e3)).toISOString(), row.id);
    if (dead && row.kind === 'webconf') db.prepare("UPDATE companies SET webconf_state = 'failed' WHERE id = ? AND webconf_id IS NULL").run(row.company_id);
    log.error(`[${row.kind}] попытка ${n}: ${msg.slice(0, 300)}`);
  };
  // У каждого сервиса своя очередь: зависший Telegram или 1С не задерживает письма. Коды входа идут первыми
  const lane = async kind => {
    for (;;) {
      db.prepare('DELETE FROM outbox WHERE expires_at <= ?').run(now());
      const row = !stopped && db.prepare('SELECT * FROM outbox WHERE kind = ? AND failed = 0 AND next_at <= ? ORDER BY expires_at IS NULL, id LIMIT 1').get(kind, now());
      if (!row) return;
      try { await send[kind](JSON.parse(row.payload), row); } catch (e) { failed(row, e); continue; }
      db.prepare('DELETE FROM outbox WHERE id = ?').run(row.id);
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
  const wake = () => {
    db.prepare('UPDATE outbox SET failed = 0, attempts = 0, next_at = ?').run(now());
    // Указанные клиентами ID, которые ещё никто не проверил: проверку могли подключить только сейчас
    if (cfg.webconfCheckUrl) db.prepare("SELECT id FROM companies c WHERE webconf_state = 'claimed' AND status IN ('pending','approved') AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.kind = 'webconf' AND o.company_id = c.id)").all().forEach(c => add('webconf', { check: true }, c.id));
  };
  // Дать закончить текущую отправку и больше ничего не начинать
  const stop = () => { stopped = true; return Promise.all(running.values()); };
  return { add, run, sweep, wake, stop };
}
