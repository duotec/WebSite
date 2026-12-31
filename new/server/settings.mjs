// Настройки интеграций из панели. Значение из панели важнее .env, пустое возвращает к .env. Действует сразу: меняем тот же cfg, который читают все.
// Секреты лежат в базе зашифрованными (AES-256-GCM) и наружу не отдаются никогда
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as check from './checks.mjs';
import { integrations } from './groups.mjs';
import { invoice } from './invoice.mjs';
import { TIERS, TIER_NAMES } from './prices.mjs';

const at = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
const put = (o, p, v) => { const k = p.split('.'), l = k.pop(); k.reduce((x, y) => x[y] ??= {}, o)[l] = v; };

function secretBox(cfg) {
  let raw = cfg.settingsKey; const file = join(cfg.dataDir, 'settings.key');
  if (!raw) {
    if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
    chmodSync(file, 0o600); raw = readFileSync(file, 'utf8').trim();
    if (raw.length < 32) throw new Error('Файл settings.key повреждён. Верните его из копии или удалите и введите ключи интеграций заново');
  }
  const key = createHash('sha256').update('duotec settings ' + raw).digest();
  return {
    // Имя настройки входит в подпись: шифр нельзя переставить в другое поле
    seal(name, v) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(name)), x = Buffer.concat([c.update(v, 'utf8'), c.final()]); return 'v1:' + Buffer.concat([iv, c.getAuthTag(), x]).toString('base64'); },
    open(name, s) { const b = Buffer.from(s.slice(3), 'base64'), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(name)).setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); },
  };
}

export function settings({ db, cfg, fail, now }) {
  const { GROUPS, group, review, stateOf, view } = integrations({ check, VAT: invoice.VAT, missing: invoice.missing, TIERS, TIER_NAMES, fail });
  const all = q => db.prepare(q).all(), run = (q, ...a) => db.prepare(q).run(...a), box = secretBox(cfg);
  const base = new Map(GROUPS.flatMap(g => g.fields).map(f => [f.prop, at(cfg, f.prop) || ''])); // что задано в .env
  const panel = new Map(), broken = new Set(), id = (g, f) => `${g.id}.${f.key}`;
  const load = () => {
    panel.clear(); broken.clear(); const rows = new Map(all('SELECT key, value FROM settings').map(r => [r.key, r.value]));
    for (const g of GROUPS) for (const f of g.fields) {
      const k = id(g, f); let v = rows.get(k);
      if (v !== undefined && f.type === 'secret') try { v = box.open(k, v); } catch { broken.add(k); v = undefined; }
      if (v !== undefined) panel.set(k, v);
      put(cfg, f.prop, v ?? base.get(f.prop));
    }
  };
  load(); if (broken.size) console.error(`[настройки] не удалось расшифровать: ${[...broken].join(', ')}. Верните прежний SETTINGS_KEY или файл settings.key либо введите ключи в панели заново`);

  const value = (g, f) => at(cfg, f.prop) || '';
  const values = g => Object.fromEntries(g.fields.map(f => [f.key, value(g, f)]));
  const set = (gid, body, user) => {
    const g = group(gid), changed = review(g, body, values(g), f => base.get(f.prop));
    db.tx(() => {
      for (const [k, v] of changed) {
        const f = g.fields.find(f => f.key === k), key = id(g, f);
        if (!v) run('DELETE FROM settings WHERE key = ?', key);
        else run('INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by', key, f.type === 'secret' ? box.seal(key, v) : v, now(), user);
      }
      if (changed.size) run('DELETE FROM integration_tests WHERE id = ?', g.id); // прежняя проверка была для других значений
    });
    load(); return changed.size > 0;
  };

  const list = () => {
    const stuck = new Map(all('SELECT kind, max(error) error FROM outbox WHERE attempts > 0 GROUP BY kind').map(r => [r.kind, r.error])), tests = new Map(all('SELECT * FROM integration_tests').map(r => [r.id, { at: r.at, ok: !!r.ok, text: r.text }]));
    return { groups: GROUPS.map(g => {
      const lost = g.fields.filter(f => broken.has(id(g, f))), wait = g.kinds.map(k => stuck.get(k)).find(Boolean), bare = g.id === 'onec' && !cfg.apiUrlSet ? 'В файле .env не задан API_URL, поэтому ссылки на счета для 1С не откроются' : null, last = tests.get(g.id) || null;
      const trouble = state => lost.length ? `Не удалось расшифровать: ${lost.map(f => f.label).join(', ')}. Введите заново` : state === 'off' ? null : wait ? `Сообщения не уходят: ${wait}` : last && !last.ok ? last.text : bare;
      return view(g, values(g), { last, trouble, from: f => panel.has(id(g, f)) ? 'panel' : value(g, f) ? 'env' : 'none' });
    }) };
  };
  const remember = (gid, ok, text) => { run('INSERT INTO integration_tests (id, at, ok, text) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET at = excluded.at, ok = excluded.ok, text = excluded.text', gid, now(), ok ? 1 : 0, text); return { ok, text }; };
  return { list, set, remember, group, state: gid => stateOf(group(gid), values(group(gid))) };
}
