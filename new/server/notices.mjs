// Объявления: хранение и маршруты. Правила: content.mjs
import { notices } from './content.mjs';

const COLS = ['title', 'text', 'link', 'place', 'tone', 'audience', 'from', 'to', 'enabled', 'closable', 'sort', 'rev', 'created_by', 'created_at', 'updated_at'];

export function registerNotices(on, { db, fail, run, get, all, now, box, team, over, tiers, touch }) {
  const read = n => n && { ...n, link: JSON.parse(n.link), created_by: JSON.parse(n.created_by), enabled: !!n.enabled, closable: !!n.closable }, row = n => COLS.map(k => ['link', 'created_by'].includes(k) ? n[k] && JSON.stringify(n[k]) : typeof n[k] === 'boolean' ? +n[k] : n[k]);
  const N = notices({ fail, now, tiers, D: {
    all: () => all('SELECT * FROM notices').map(read), one: id => read(get('SELECT * FROM notices WHERE id = ?', id)),
    add: n => Number(run(`INSERT INTO notices (${COLS.map(k => `"${k}"`)}) VALUES (${COLS.map(() => '?')})`, ...row(n)).lastInsertRowid), put: n => run(`UPDATE notices SET ${COLS.map(k => `"${k}" = ?`)} WHERE id = ?`, ...row(n), n.id), del: id => run('DELETE FROM notices WHERE id = ?', id),
    hit: (id, k) => run(`UPDATE notices SET ${k} = ${k} + 1 WHERE id = ?`, id), touch, log: (email, line) => box.note('notice', email, line, 'sent'),
  } }), tx = fn => x => db.tx(() => fn(x));

  on('notices', 'GET', '/admin/notices', () => N.list());
  on('notices', 'POST', '/admin/notices', tx(({ b, who }) => N.create(b, who)));
  on('notices', 'PATCH', '/admin/notices/:id', tx(({ p, b, who }) => N.edit(p.id, b, who)));
  on('notices', 'DELETE', '/admin/notices/:id', tx(({ p, who }) => N.remove(p.id, who)));
  on('any', 'GET', '/notices', ({ user, company }) => N.shown({ user, company }));
  // Адрес посетителя нужен только ограничению частоты и живёт в памяти. Сотрудников не считаем
  on('any', 'POST', '/notices/:id/hit', ({ p, b, ip, user }) => N.hit(p.id, b.kind, !team.of(user?.email) && !over('hit ' + ip, 300, 3600e3)));
  return N;
}
