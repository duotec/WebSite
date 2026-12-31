import { readFileSync } from 'node:fs';
import { config } from './config.mjs';
import { openDb } from './db.mjs';
import { outbox } from './outbox.mjs';
import { createApp } from './app.mjs';

process.umask(0o077); // база и счета доступны только пользователю сервера
const cfg = config(), db = openDb(cfg.dataDir, JSON.parse(readFileSync(new URL('./products.json', import.meta.url), 'utf8')));
const box = outbox(db, cfg), { server, clean, firstPublish, stopPublish } = createApp({ db, cfg, box });
const tick = () => { box.sweep(); box.run(); };
box.wake(); clean(); tick(); firstPublish();
const timers = [setInterval(tick, 30e3), setInterval(clean, 3600e3)];
server.listen(cfg.port, () => console.log(`Магазин DuoTEC: порт ${cfg.port}`));
let stopping = false;
const stop = () => {
  if (stopping) return; stopping = true;
  timers.forEach(clearInterval); setTimeout(() => process.exit(0), 8000).unref();
  server.close(async () => { await stopPublish(); await box.stop(); db.close(); process.exit(0); });
};
process.on('SIGTERM', stop); process.on('SIGINT', stop);
