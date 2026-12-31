import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function openDb(dataDir, products) {
  if (dataDir !== ':memory:') mkdirSync(join(dataDir, 'invoices'), { recursive: true });
  const db = new DatabaseSync(dataDir === ':memory:' ? dataDir : join(dataDir, 'shop.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  // Новые модели с сайта добавляются сами; цены, код 1С и видимость, заданные менеджером, не трогаем
  const add = db.prepare('INSERT INTO products (sku, slug, kind, name, active) VALUES (?,?,?,?,?) ON CONFLICT(sku) DO UPDATE SET slug = excluded.slug, name = excluded.name');
  for (const p of products) add.run(p.sku, p.slug, p.kind, p.name, p.active ? 1 : 0);
  db.tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };
  return db;
}
