// Сотрудники: роль из .env или из панели. Права сервер проверяет при каждом запросе, поэтому смена роли действует сразу
import * as check from './checks.mjs';
import { access } from './content.mjs';

const WEEK = 7 * 864e5;
export function staff({ db, cfg, get, all, run, fail, str, now, mail, adminUrl }) {
  // MANAGER_EMAILS без ADMIN_EMAILS это администраторы. Заданное в .env важнее панели
  const envRole = email => cfg.admins.includes(email) ? 'admin' : cfg.managers.includes(email) ? cfg.admins.length ? 'manager' : 'admin' : null;
  const row = email => { const r = get('SELECT * FROM staff WHERE email = ?', email), role = envRole(email); return role ? { email, name: r?.name || access.ROLES[role], role, active: true, source: 'env' } : r && { email, name: r.name, role: r.role, active: !!r.active, source: 'panel' }; };
  const of = email => { const r = email && row(email); return r && r.active ? { ...r, can: access.CAN[r.role] } : null; };
  const everyone = () => [...new Set([...cfg.admins, ...cfg.managers, ...all('SELECT email FROM staff ORDER BY created_at, email').map(r => r.email)])].map(row);
  const list = () => ({ staff: everyone().map(r => ({ ...r, last_at: get('SELECT last_at FROM users WHERE email = ?', r.email)?.last_at ?? null })) });
  const put = (raw, b, me) => {
    const email = str(raw).toLowerCase(), old = row(email), env = old?.source === 'env', n = access.check({ email, b, me, old, env, fail, okEmail: check.email, str });
    db.tx(() => {
      run('INSERT INTO staff (email, name, role, active, created_at, created_by) VALUES (?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET name = excluded.name, role = excluded.role, active = excluded.active', email, n.name, n.role, n.active ? 1 : 0, now(), me);
      if (!n.active) { run('DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)', email); run('DELETE FROM codes WHERE email = ?', email); }
      // Клиент стал сотрудником: его прежний вход живёт не дольше обычного входа сотрудника
      else run('UPDATE sessions SET expires_at = min(expires_at, ?) WHERE user_id = (SELECT id FROM users WHERE email = ?)', new Date(Date.now() + WEEK).toISOString(), email);
      if (!old && n.active) mail(email, 'доступ к панели', `${n.name}, вам открыли доступ к панели DuoTEC. Роль: ${access.ROLES[n.role]}.\n\nВойти: ${adminUrl}\nУкажите эту почту, на неё придёт код.`);
    });
    return { ok: true, ...list() };
  };
  return { of, list, put, judges: () => everyone().filter(r => r.active && access.CAN[r.role].includes('cards.edit')).map(r => r.email) };
}
