// Резервная копия без остановки сервера и восстановление из неё (сервер перед этим остановить):
//   node backup.mjs [сколько копий хранить, по умолчанию 14]
//   node backup.mjs restore ИМЯ_КОПИИ
import { DatabaseSync } from 'node:sqlite';
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

process.umask(0o077);
const data = process.env.DATA_DIR || './data', root = join(data, 'backups'), file = join(data, 'shop.db'), stamp = () => new Date().toISOString().slice(0, 19).replaceAll(':', '-');
const list = () => existsSync(root) ? readdirSync(root).filter(x => /^\d{4}-/.test(x)).sort() : [];
const die = m => { console.error(m); process.exit(1); };
const whole = f => { const db = new DatabaseSync(f); try { return db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok'; } catch { return false; } finally { db.close(); } };

if (process.argv[2] === 'restore') {
  const name = process.argv[3]; if (!list().includes(name)) die('Нет такой копии. Есть: ' + (list().join(', ') || 'ни одной'));
  if (!whole(join(root, name, 'shop.db'))) die('Копия базы повреждена');
  // Нынешнюю базу не удаляем, а откладываем
  const old = join(data, 'before-restore-' + stamp()); mkdirSync(old);
  for (const x of ['', '-wal', '-shm']) if (existsSync(file + x)) renameSync(file + x, join(old, 'shop.db' + x));
  cpSync(join(root, name, 'shop.db'), file); for (const d of ['invoices', 'photos']) if (existsSync(join(root, name, d))) cpSync(join(root, name, d), join(data, d), { recursive: true });
  console.log(`Восстановлено из ${name}. Прежняя база: ${old}`);
} else {
  const keep = +process.argv[2] || 14, name = stamp(), tmp = join(root, '.tmp');
  if (!existsSync(file)) die('Нет базы ' + file);
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout = 5000'); db.prepare('VACUUM INTO ?').run(join(tmp, 'shop.db')); db.close();
  if (!whole(join(tmp, 'shop.db'))) die('Копия базы повреждена');
  // Счета и фото после базы: лишние файлы сервер удаляет не раньше чем через сутки, поэтому копия цельная
  for (const d of ['invoices', 'photos']) if (existsSync(join(data, d))) cpSync(join(data, d), join(tmp, d), { recursive: true });
  renameSync(tmp, join(root, name));
  list().slice(0, -keep).forEach(x => rmSync(join(root, x), { recursive: true }));
  console.log('Копия готова:', join(root, name));
  // Вместе с базой ключ открыл бы все пароли интеграций, поэтому он хранится отдельно
  if (existsSync(join(data, 'settings.key'))) console.log('Ключ настроек settings.key в копию не входит. Сохраните его отдельно, один раз');
}
