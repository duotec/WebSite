import { readFileSync } from 'node:fs';
import { config } from './config.mjs';
import { openDb } from './db.mjs';
import { outbox } from './outbox.mjs';
import { createApp } from './app.mjs';

const cfg = config(), db = openDb(cfg.dataDir, JSON.parse(readFileSync(new URL('./products.json', import.meta.url), 'utf8')));
const box = outbox(db, cfg), { server, clean } = createApp({ db, cfg, box });
const tick = () => { box.sweep(); box.run(); };
clean(); tick(); setInterval(tick, 30e3); setInterval(clean, 3600e3);
server.listen(cfg.port, () => console.log(`Магазин DuoTEC: порт ${cfg.port}`));
const stop = () => { server.close(() => box.run().finally(() => { db.close(); process.exit(0); })); setTimeout(() => process.exit(0), 8000).unref(); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
