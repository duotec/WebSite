import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function openDb(dataDir, products) {
  if (dataDir !== ':memory:') for (const d of ['invoices', 'photos']) mkdirSync(join(dataDir, d), { recursive: true });
  const db = new DatabaseSync(dataDir === ':memory:' ? dataDir : join(dataDir, 'shop.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  // Новые модели с сайта добавляются сами. То, что уже в базе, меняют в панели менеджера
  const add = db.prepare('INSERT INTO products (sku, slug, kind, category, series, status, name, active) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(sku) DO NOTHING');
  for (const p of products) add.run(p.sku, p.slug, p.kind, p.category, p.series ?? null, p.status, p.name, p.active ? 1 : 0);
  db.tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } };
  return db;
}
