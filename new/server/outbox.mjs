// Внешние сервисы. Задания лежат в таблице outbox, после сбоя повторяются с растущей паузой.
import { createHmac } from 'node:crypto';
import nodemailer from 'nodemailer';

const MAX = 12, now = () => new Date().toISOString();
const post = async (url, body, headers = {}) => {
  const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers }, body });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.slice(0, 200)}`);
  try { return JSON.parse(text); } catch { return {}; }
};

export function outbox(db, cfg, log = console) {
  const mailer = cfg.smtpUrl ? nodemailer.createTransport(cfg.smtpUrl) : null;
  const add = (kind, payload, companyId = null) => {
    if (kind === 'telegram' && !cfg.tgToken || kind === 'webconf' && !cfg.webconfUrl || kind === 'onec' && !cfg.onecUrl) return;
    db.prepare('INSERT INTO outbox (kind, company_id, payload, next_at) VALUES (?,?,?,?)').run(kind, companyId, JSON.stringify(payload), now());
    setImmediate(() => run());
  };
  const send = {
    async mail(p) {
      if (!mailer) { log.log(`[письмо] ${p.to}: ${p.subject}\n${p.text}`); return; }
      await mailer.sendMail({ from: cfg.mailFrom, to: p.to, subject: p.subject, text: p.text });
    },
    telegram: p => post(`${cfg.tgBase}/bot${cfg.tgToken}/sendMessage`, JSON.stringify({ chat_id: cfg.tgChat, text: p.text, link_preview_options: { is_disabled: true } })),
    // Единственное место, которое знает формат API WebConfigurator
    async webconf(p, row) {
      const c = db.prepare('SELECT c.*, u.name AS person, u.phone, u.email FROM companies c LEFT JOIN users u ON u.company_id = c.id WHERE c.id = ? ORDER BY u.id LIMIT 1').get(row.company_id);
      if (!c || c.webconf_id) return;
      const r = await post(cfg.webconfUrl, JSON.stringify({ name: c.name, inn: c.inn, city: c.city, contact: c.person, phone: c.phone, email: c.email }), { Authorization: `Bearer ${cfg.webconfKey}`, 'Idempotency-Key': `duotec-company-${c.id}` });
      const id = cfg.webconfIdField.split('.').reduce((o, k) => o?.[k], r);
      if (!['string', 'number'].includes(typeof id) || id === '') throw new Error(`В ответе WebConfigurator нет поля ${cfg.webconfIdField}`);
      db.prepare("UPDATE companies SET webconf_id = ?, webconf_state = 'created' WHERE id = ? AND webconf_id IS NULL").run(String(id), c.id);
    },
    onec(p) {
      const body = JSON.stringify(p);
      return post(cfg.onecUrl, body, { 'X-Signature': 'sha256=' + createHmac('sha256', cfg.onecSecret).update(body).digest('hex') });
    },
  };
  let busy = null, again = false;
  const pass = async () => {
    for (const row of db.prepare('SELECT * FROM outbox WHERE failed = 0 AND next_at <= ? ORDER BY id LIMIT 50').all(now())) {
      try { await send[row.kind](JSON.parse(row.payload), row); db.prepare('DELETE FROM outbox WHERE id = ?').run(row.id); }
      catch (e) {
        const n = row.attempts + 1, dead = n >= MAX ? 1 : 0, msg = String(e.cause?.code || e.message).replaceAll(cfg.tgToken || '\0', '***').slice(0, 300);
        db.prepare('UPDATE outbox SET attempts = ?, failed = ?, error = ?, next_at = ? WHERE id = ?').run(n, dead, msg, new Date(Date.now() + Math.min(2 ** (n - 1) * 60e3, 6 * 3600e3)).toISOString(), row.id);
        if (dead && row.kind === 'webconf') db.prepare("UPDATE companies SET webconf_state = 'failed' WHERE id = ? AND webconf_id IS NULL").run(row.company_id);
        log.error(`[${row.kind}] попытка ${n}: ${msg}`);
      }
    }
  };
  const run = () => {
    if (busy) { again = true; return busy; }
    busy = (async () => { do { again = false; await pass(); } while (again); })().finally(() => { busy = null; });
    return busy;
  };
  // Компании, которые ждали подключения API WebConfigurator
  const sweep = () => { if (cfg.webconfUrl) db.prepare("SELECT id FROM companies c WHERE webconf_state = 'pending' AND status IN ('pending','approved') AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.kind = 'webconf' AND o.company_id = c.id)").all().forEach(c => add('webconf', {}, c.id)); };
  return { add, run, sweep };
}
