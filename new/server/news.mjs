// Журнал обновлений: хранение и маршруты. Правила: content.mjs. Первые записи берутся из data/journal.json
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { news } from './content.mjs';

const COLS = ['tag', 'date', 'title', 'text', 'link', 'enabled', 'rev', 'created_by', 'created_at', 'updated_at'];

export function registerNews(on, { db, cfg, fail, run, get, all, now, box, touch }) {
  const read = n => n && { ...n, link: JSON.parse(n.link), created_by: JSON.parse(n.created_by), enabled: !!n.enabled }, row = n => COLS.map(k => ['link', 'created_by'].includes(k) ? n[k] && JSON.stringify(n[k]) : typeof n[k] === 'boolean' ? +n[k] : n[k]);
  const N = news({ fail, now, D: {
    all: () => all('SELECT * FROM news').map(read), one: id => read(get('SELECT * FROM news WHERE id = ?', id)),
    add: n => Number(run(`INSERT INTO news (${COLS}) VALUES (${COLS.map(() => '?')})`, ...row(n)).lastInsertRowid), put: n => run(`UPDATE news SET ${COLS.map(k => `${k} = ?`)} WHERE id = ?`, ...row(n), n.id), del: id => run('DELETE FROM news WHERE id = ?', id),
    touch, log: (email, line) => box.note('notice', email, line, 'sent'),
  } }), tx = fn => x => db.tx(() => fn(x));
  // Один раз: если записей ещё никогда не было. Удалённые записи после перезапуска не возвращаются
  const file = join(cfg.siteSrc, 'data/journal.json'); if (existsSync(file) && !get("SELECT 1 FROM sqlite_sequence WHERE name = 'news'")) db.tx(() => N.seed(JSON.parse(readFileSync(file, 'utf8'))));

  on('notices', 'GET', '/admin/news', () => N.list());
  on('notices', 'POST', '/admin/news', tx(({ b, who }) => N.create(b, who)));
  on('notices', 'PATCH', '/admin/news/:id', tx(({ p, b, who }) => N.edit(p.id, b, who)));
  on('notices', 'DELETE', '/admin/news/:id', tx(({ p, who }) => N.remove(p.id, who)));
  on('any', 'GET', '/news', () => N.shown());
  return N;
}
