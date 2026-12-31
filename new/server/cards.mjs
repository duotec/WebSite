// Карточки товаров: хранение и маршруты. Правила: content.mjs, Excel: excel.mjs, публикация сайта: publish.mjs
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { content, upload } from './content.mjs';
import { exportBook, importCards } from './xlsx.mjs';
import { publisher } from './publish.mjs';

const XLSX = 'DuoTEC_Data_Standard_2026.xlsx', J = JSON.stringify;

export function registerCards(on, { db, cfg, fail, run, get, all, now, mail, adminUrl, team, limit, notices, news }) {
  db.exec(readFileSync(new URL('./cards.sql', import.meta.url), 'utf8'));
  const src = f => join(cfg.siteSrc, 'data', f), json = f => JSON.parse(readFileSync(src(f), 'utf8'));
  const ready = ['dtm.json', 'dta.json', 'legacy.json', 'specials.json', XLSX].every(f => existsSync(src(f)));
  if (!ready && !cfg.dev) console.error(`[карточки] нет файлов сайта в ${cfg.siteSrc}, задайте SITE_SRC. Карточки и публикация выключены`);
  const names = ready ? { dtm: json('dtm.json').rows, dta: json('dta.json').rows } : { dtm: [], dta: [] };
  const template = () => readFileSync(src(XLSX));
  const need = () => { if (!ready) fail(409, 'Сервер не нашёл файлы сайта. Администратору: проверьте настройку SITE_SRC'); };

  /* ---------- хранение ---------- */
  const read = c => c && { ...c, data: JSON.parse(c.data), photos: JSON.parse(c.photos) }, list = kind => all('SELECT * FROM cards WHERE kind = ? ORDER BY sort, id', kind).map(read);
  const category = c => c.kind === 'dtm' ? 'dtm:' + c.series : c.kind, person = (email, name) => ({ email, name });
  const past = r => r && { id: r.id, at: r.at, by: person(r.by_email, r.by_name), card: r.card, name: r.name, kind: r.kind, note: r.note, changes: JSON.parse(r.changes), rev: r.rev, decided_by: JSON.parse(r.decided_by) };
  const offer = p => p && { id: p.id, at: p.at, by: person(p.by_email, p.by_name), state: p.state, note: p.note, answer: p.answer, decided_by: JSON.parse(p.decided_by), decided_at: p.decided_at, items: JSON.parse(p.items), mailed: !!p.mailed };
  const insert = c => {
    // Товар мог уже прийти из products.json: тогда его цены и продажа остаются как есть
    run('INSERT INTO products (sku, slug, kind, category, series, status, name, active) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(sku) DO NOTHING', c.sku, c.id, c.kind, category(c), c.series, c.status, c.name, c.active ?? (c.status === 'active' ? 1 : 0));
    run('INSERT INTO cards (id, kind, sku, name, series, status, replacement, data, short, about, photos, price, sort, rev, site_rev, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', c.id, c.kind, c.sku, c.name, c.series, c.status, c.replacement, J(c.data), c.short, c.about, J(c.photos), c.price || '', c.sort, 1, c.site_rev ?? null, now());
  };
  const D = {
    rows: kind => names[kind], card: id => read(get('SELECT * FROM cards WHERE id = ?', id)), cards: kind => kind ? list(kind) : all('SELECT * FROM cards ORDER BY sort, id').map(read), hasSku: sku => !!get('SELECT 1 FROM products WHERE sku = ?', sku),
    addCard: insert,
    putCard(c, old) {
      run('UPDATE cards SET name = ?, series = ?, status = ?, replacement = ?, data = ?, short = ?, about = ?, photos = ?, sort = ?, rev = ?, updated_at = ? WHERE id = ?', c.name, c.series, c.status, c.replacement, J(c.data), c.short, c.about, J(c.photos), c.sort, c.rev, c.updated_at, c.id);
      run('UPDATE products SET name = ?, series = ?, category = ?, status = ? WHERE sku = ?', c.name, c.series, category(c), c.status, c.sku);
      // В продаже только актуальные. Пока статус не меняли, продажу включает и выключает менеджер
      if (c.status !== old.status) run('UPDATE products SET active = ? WHERE sku = ?', c.status === 'active' ? 1 : 0, c.sku);
    },
    product: c => get("SELECT active, price_base, (SELECT count(*) FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.sku = p.sku AND o.status NOT IN ('shipped','cancelled')) orders_open FROM products p WHERE sku = ?", c.sku),
    photo: id => { const p = get('SELECT * FROM photos WHERE id = ?', id); return p && { ...p, src: p.builtin ? p.src : `/photos/${p.id}`, builtin: !!p.builtin }; },
    touch: () => site.touch(),
    addHistory: r => run('INSERT INTO history (at, by_email, by_name, card, name, kind, note, changes, rev, decided_by) VALUES (?,?,?,?,?,?,?,?,?,?)', r.at, r.by.email, r.by.name, r.card, r.name, r.kind, r.note, J(r.changes), r.rev, J(r.decided_by)),
    record: id => past(get('SELECT * FROM history WHERE id = ?', id)),
    // after: ревизия, тогда по возрастанию; иначе свежие сверху
    history: ({ card = null, before = null, after, limit = -1 }) => after !== undefined ? all('SELECT * FROM history WHERE card = ? AND rev > ? ORDER BY rev', card, after).map(past) : all('SELECT * FROM history WHERE (?1 IS NULL OR card = ?1) AND (?2 IS NULL OR id < ?2) ORDER BY id DESC LIMIT ?3', card, before, limit).map(past),
    addProposal: p => Number(run('INSERT INTO proposals (at, by_email, by_name, state, note, items, mailed) VALUES (?,?,?,?,?,?,?)', p.at, p.by.email, p.by.name, p.state, p.note, J(p.items), p.mailed ? 1 : 0).lastInsertRowid),
    putProposal: p => run('UPDATE proposals SET state = ?, answer = ?, decided_by = ?, decided_at = ?, items = ? WHERE id = ?', p.state, p.answer, J(p.decided_by), p.decided_at, J(p.items), p.id),
    proposal: id => offer(get('SELECT * FROM proposals WHERE id = ?', id)),
    proposals: ({ state = null, by = null }) => all('SELECT * FROM proposals WHERE (?1 IS NULL OR state = ?1) AND (?2 IS NULL OR by_email = ?2) ORDER BY id DESC', state, by).map(offer),
    judges: team.judges, active: email => !!team.of(email),
  };
  // Первый запуск: карточки из файлов сайта. Потом файлы только добавляют то, чего в базе нет
  if (ready) db.tx(() => {
    const known = new Map(JSON.parse(readFileSync(new URL('./products.json', import.meta.url), 'utf8')).map(p => [p.slug, p]));
    const add = (kind, x, status, data) => {
      for (const p of x.photos || []) run("INSERT INTO photos (id, src, w, h, builtin, created_at, created_by) VALUES (?,?,?,?,1,?,'сайт') ON CONFLICT(id) DO UPDATE SET src = excluded.src, w = excluded.w, h = excluded.h WHERE builtin = 1", p.id, p.src, p.w, p.h, now());
      if (get('SELECT 1 FROM cards WHERE id = ?', x.id)) return;
      const own = known.get(x.id), sku = x.sku || own?.sku || x.id.toUpperCase(); if (get('SELECT 1 FROM cards WHERE sku = ?', sku)) { console.error(`[карточки] ${x.id}: артикул ${sku} занят, пропущена`); return; }
      insert({ id: x.id, kind, sku, name: kind === 'special' ? x.product : x.name, series: x.series ?? null, status, replacement: x.replacement || null, data, short: x.short || '', about: x.about || '', photos: (x.photos || []).map(({ id, alt }) => ({ id, alt: alt || '' })), price: x.price, sort: (get('SELECT max(sort) n FROM cards WHERE kind = ?', kind).n ?? 0) + 100, active: own && (own.active ? 1 : 0), site_rev: 1 });
    };
    for (const m of json('dtm.json').models) add('dtm', m, 'active', m.values);
    for (const m of json('legacy.json')) add('dtm', m, m.status, m.values);
    for (const m of json('dta.json').modules) add('dta', m, m.status || 'active', m.values);
    for (const { id, product, status, sku, short, about, photos, ...s } of json('specials.json')) add('special', { id, product, sku, short, about, photos }, status || 'active', { cert: null, docs: '', ...s });
  });
  const site = publisher({ db, cfg, get, run, now, ready, list, photo: D.photo, notices, news }), rules = content({ D, fail, now, mail, panel: adminUrl });

  /* ---------- маршруты ---------- */
  const m = (role, method, path, fn) => on(role, method, path, async x => { need(); return fn(x); }), PROPOSE = 'cards.edit|cards.propose', tx = fn => x => db.tx(() => fn(x));
  m('cards.read', 'GET', '/admin/cards', ({ who }) => rules.list(who));
  m('cards.read', 'GET', '/admin/cards.xlsx', () => ({ file: exportBook(template(), list).save(), name: `DuoTEC_Data_Standard_${now().slice(0, 10)}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  m(PROPOSE, 'POST', '/admin/cards', tx(({ b, who }) => rules.create(b, who)));
  m(PROPOSE, 'PATCH', '/admin/cards', tx(({ b, who }) => rules.batch(b, who)));
  m('cards.edit', 'POST', '/admin/cards/import', ({ raw, q, who }) => {
    const dry = q.get('dry') === '1', write = (todo, fresh) => rules.importing(todo, fresh, who);
    // Пробный прогон делает то же самое и откатывает
    const test = (...a) => { const back = new Error(); let r; try { db.tx(() => { r = write(...a); throw back; }); } catch (e) { if (e !== back) throw e; } return r; };
    return importCards(raw, { dry, fail, list, names, template, save: dry ? test : (...a) => db.tx(() => write(...a)) });
  });
  m(PROPOSE, 'PATCH', '/admin/cards/:id', tx(({ p, b, who }) => rules.edit(p.id, b, who)));
  m('cards.read', 'GET', '/admin/history', ({ q }) => rules.history(q));
  m('cards.edit', 'POST', '/admin/history/:id/undo', tx(({ p, b, who }) => rules.undo(p.id, b, who)));
  m(PROPOSE, 'GET', '/admin/proposals', ({ q, who }) => rules.proposals(q, who));
  m('cards.edit', 'POST', '/admin/proposals/:id/accept', tx(({ p, b, who }) => rules.accept(p.id, b, who)));
  m('cards.edit', 'POST', '/admin/proposals/:id/reject', tx(({ p, b, who }) => rules.reject(p.id, b, who)));
  m(PROPOSE, 'POST', '/admin/proposals/:id/withdraw', tx(({ p, who }) => rules.withdraw(p.id, who)));
  /* ---------- фото: файлы в DATA_DIR/photos, имя это начало SHA-256 очищенной картинки ---------- */
  const dir = join(cfg.dataDir, 'photos'), nameOf = p => join(dir, `${p.id}.${p.ext}`), WEEK = 7 * 864e5;
  m(PROPOSE, 'POST', '/admin/photos', async ({ req, raw, user, who }) => {
    limit('photo ' + user.id, 100, 3600e3); const x = upload(raw, String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase(), fail), id = createHash('sha256').update(x.data).digest('hex').slice(0, 32), to = nameOf({ id, ext: x.ext });
    const tmp = `${to}.${randomBytes(6).toString('hex')}`; await writeFile(tmp, x.data, { flag: 'wx', flush: true }); await rename(tmp, to);
    // Та же картинка второй раз: срок хранения начинается заново
    run("INSERT INTO photos (id, src, ext, w, h, created_at, created_by) VALUES (?,'',?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET created_at = excluded.created_at WHERE builtin = 0", id, x.ext, x.w, x.h, now(), who.email);
    const p = D.photo(id); return { id, src: p.src, w: p.w, h: p.h };
  });
  on('any', 'GET', '/photos/:id', async ({ p }) => {
    const x = /^[0-9a-f]{32}$/.test(p.id) && get('SELECT * FROM photos WHERE id = ? AND builtin = 0', p.id), file = x && await readFile(nameOf(x)).catch(() => null); if (!file) fail(404, 'Фото не найдено');
    return { file, type: x.ext === 'webp' ? 'image/webp' : 'image/jpeg', headers: { 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; sandbox" } };
  });
  // Неделю фото ждёт, пока его сохранят в карточке. Дальше держат карточки, история и открытые предложения
  const clean = () => {
    const old = new Date(Date.now() - WEEK).toISOString(), used = rules.usedPhotos();
    db.tx(() => { for (const { id } of all('SELECT id FROM photos WHERE builtin = 0 AND created_at < ?', old)) if (!used.has(id)) run('DELETE FROM photos WHERE id = ?', id); });
    const known = new Set(all('SELECT id, ext FROM photos WHERE builtin = 0').map(nameOf)); for (const f of readdirSync(dir)) { const x = join(dir, f); if (!known.has(x) && statSync(x).mtimeMs < Date.now() - 864e5) unlinkSync(x); }
  };
  m('publish', 'POST', '/admin/publish', () => { if (!site.enabled) fail(409, 'Публикация не настроена. Администратору: задайте SITE_OUT'); if (!site.start()) fail(409, 'Сайт уже публикуется'); return { ok: true, publish: site.state() }; });
  const publish = () => ({ ...site.state(), diff: ready ? rules.unpublished(c => c.site_rev) : [] });
  // Объявления попадают в файлы сайта, только если сайт работает без сервера. Журнал обновлений попадает всегда: его читают поисковики
  const still = !ready || !json('config.json').shopApi, touch = what => { if (what !== 'notices' || still) site.touch(); };
  return { publish, touch, clean, first: site.first, stop: site.stop, count: who => ready ? rules.count(who) : 0 };
}
