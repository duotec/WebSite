// Публикация: карточки из базы -> копия исходников сайта -> tools/build.mjs -> SITE_OUT/releases/<время> -> ссылка SITE_OUT/current.
// Ссылка меняется одним действием, поэтому посетитель видит либо старый сайт, либо новый целиком
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, readlinkSync, rmSync } from 'node:fs';
import { chmod, copyFile, cp, mkdir, open, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

const KEEP = 5, PRIVATE = ['src', 'data', 'tools', 'server'], skip = n => n === 'server' || n === 'node_modules' || n.startsWith('.');
const TIMEOUT = 180e3, HASHED = /^[0-9a-f]{32}\.(webp|jpg)$/;
class Told extends Error {} // текст для менеджера

export function publisher({ db, cfg, get, run, now, ready, list, photo, notices, news }) {
  const root = cfg.siteOut, enabled = !!root && ready && existsSync(join(cfg.siteSrc, 'tools/build.mjs')), work = n => join(root, '.work-' + n), cur = join(root, 'current');
  const own = new Map(JSON.parse(readFileSync(new URL('./products.json', import.meta.url), 'utf8')).map(p => [p.slug, p.sku]));
  const live = () => { try { return basename(readlinkSync(cur)); } catch { return null; } };
  // Метка исходников: после обновления сайта разработчиком панель тоже предложит публикацию
  const srcHash = () => { const h = createHash('md5'); const go = d => { for (const e of readdirSync(join(cfg.siteSrc, d), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) { const f = d + '/' + e.name; if (e.isDirectory()) go(f); else h.update(f).update(readFileSync(join(cfg.siteSrc, f))); } }; ['src', 'tools', 'data', 'assets'].filter(d => existsSync(join(cfg.siteSrc, d))).forEach(go); return h.digest('hex'); };
  const src = enabled ? srcHash() : null;
  const S = () => get('SELECT * FROM publish_state WHERE id = 1');
  const done = (s, warnings) => db.tx(() => { run('UPDATE cards SET site_rev = run_rev WHERE run_rev IS NOT NULL'); run('UPDATE publish_state SET site_rev = ?, site_src = ?, at = ?, error = NULL, warnings = ?, running = NULL WHERE id = 1', s.running_rev, src, now(), JSON.stringify(warnings)); });
  const failed = msg => run('UPDATE publish_state SET error = ?, running = NULL WHERE id = 1', msg);
  let child = null, busy = null, stopped = false;

  // Сервер перезапустили посреди публикации: либо ссылка уже новая, либо сайт прежний
  const was = S(); if (was.running) { if (live() === was.running) done(was, []); else failed('Публикацию прервал перезапуск сервера. На сайте прежняя версия, запустите ещё раз'); }
  if (enabled && existsSync(root)) for (const f of readdirSync(root)) if (f.startsWith('.work-')) rmSync(join(root, f), { recursive: true, force: true });

  // Загруженное фото на сайте лежит рядом со страницами, в assets/photos
  const shot = ({ id, alt }) => { const p = photo(id); return { id, src: p.builtin ? p.src : `assets/photos/${id}.${p.ext}`, w: p.w, h: p.h, alt, ...(p.builtin ? { builtin: true } : {}) }; };
  // Поля спецпроекта в том же порядке, что в specials.json; пустых документа и ссылки там нет
  const special = d => Object.fromEntries(['icon', 'title', 'name', 'badge', 'text', 'tags', 'cert', 'docs'].filter(k => d[k] || !['cert', 'docs'].includes(k)).map(k => [k, d[k]]));
  // Файлы данных в том же виде, что в папке сайта: без правок страницы выходят байт в байт те же
  const files = () => {
    const sku = c => (own.get(c.id) ?? c.id.toUpperCase()) === c.sku ? {} : { sku: c.sku }, on = c => c.status === 'active', more = c => ({ ...(c.short ? { short: c.short } : {}), ...(c.about ? { about: c.about } : {}), ...(c.photos.length ? { photos: c.photos.map(shot) } : {}) }), dtm = list('dtm'), old = c => ({ ...(on(c) ? {} : { status: c.status }), ...(c.replacement ? { replacement: c.replacement } : {}) });
    const read = f => JSON.parse(readFileSync(join(cfg.siteSrc, 'data', f), 'utf8')).rows;
    // Счётчик, коды и адрес заявок из настроек панели. Пустые не трогаем: остаётся то, что в config.json
    const set = Object.entries(cfg.site || {}).filter(([, v]) => v), conf = set.length ? { 'config.json': { ...JSON.parse(readFileSync(join(cfg.siteSrc, 'data/config.json'), 'utf8')), ...Object.fromEntries(set) } } : {};
    return {
      ...conf,
      'dtm.json': { rows: read('dtm.json'), models: dtm.filter(on).map(c => ({ id: c.id, name: c.name, series: c.series, values: c.data, ...sku(c), ...more(c) })) },
      'legacy.json': dtm.filter(c => !on(c)).map(c => ({ id: c.id, name: c.name, series: c.series, replacement: c.replacement, price: c.price, values: c.data, ...sku(c), ...more(c), status: c.status })),
      'dta.json': { rows: read('dta.json'), modules: list('dta').map(c => ({ id: c.id, name: c.name, values: c.data, ...sku(c), ...more(c), ...old(c) })) },
      'notices.json': notices(),
      ...(news ? { 'journal.json': news() } : {}),
      'specials.json': list('special').map(c => ({ id: c.id, product: c.name, ...special(c.data), ...sku(c), ...more(c), ...old(c) })),
    };
  };
  // Загруженные фото: только имена по образцу, ничего лишнего. Снятые с карточек на сайт не попадают
  const pictures = async (to, data) => {
    const used = new Set([...data['dtm.json'].models, ...data['legacy.json'], ...data['dta.json'].modules, ...data['specials.json']].flatMap(c => c.photos || []).filter(p => !p.builtin).map(p => basename(p.src)));
    if (existsSync(to)) for (const f of await readdir(to)) if (HASHED.test(f)) await rm(join(to, f), { force: true });
    if (used.size) await mkdir(to, { recursive: true });
    for (const f of used) { if (!HASHED.test(f)) throw new Told(`Непонятное имя фото: ${f}`); await copyFile(join(cfg.dataDir, 'photos', f), join(to, f)).catch(e => { if (e.code !== 'ENOENT') throw e; throw new Told('Файл одного из фото потерялся. Загрузите фото в карточку заново'); }); }
  };
  const build = dir => new Promise((ok, no) => {
    // Окружение пустое, доступ только к своей папке: ключи и база сборке не видны
    const p = child = spawn(process.execPath, ['--permission', `--allow-fs-read=${dir}`, `--allow-fs-write=${dir}`, 'tools/build.mjs', '--publish'], { cwd: dir, env: {}, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '', late = false; const kill = () => p.kill('SIGKILL'), t = setTimeout(() => { late = true; kill(); }, cfg.buildTimeout || TIMEOUT); process.once('exit', kill);
    p.stdout.on('data', d => { if (out.length < 1e6) out += d; }); p.stderr.on('data', d => { if (err.length < 1e5) err += d; });
    p.on('error', no); p.on('close', code => {
      clearTimeout(t); process.removeListener('exit', kill); child = null;
      if (code === 0) return ok(JSON.parse(/^WARNINGS (.*)$/m.exec(out)?.[1] || '[]'));
      console.error('[публикация]', err || out); no(new Told(late ? 'Сборка сайта заняла слишком много времени' : `Сайт не собрался. Передайте разработчику: ${(/^\w*Error.*$/m.exec(err)?.[0] || err.trim().split('\n').at(-1) || `код ${code}`).slice(0, 300)}`));
    });
  });
  // Права для nginx (у сервера umask 077) и запись на диск до переключения ссылки
  const settle = async d => { for (const e of await readdir(d, { withFileTypes: true })) { const f = join(d, e.name); if (e.isDirectory()) await settle(f); else { const h = await open(f, 'r+'); try { await h.chmod(0o644); await h.sync(); } finally { await h.close(); } } } await chmod(d, 0o755); await flush(d); };
  const flush = async d => { const h = await open(d, 'r'); try { await h.sync(); } finally { await h.close(); } };

  async function go(s, data, pages) {
    const tmp = work(s.running), rel = join(root, 'releases');
    let end; // итог пишем последним, когда папка уже прибрана и можно публиковать снова
    try {
      if (await mkdir(rel, { recursive: true })) await chmod(root, 0o755).catch(() => {});
      const from = resolve(cfg.siteSrc); await cp(from, tmp, { recursive: true, dereference: true, filter: f => f === from || !skip(basename(f)) });
      await mkdir(join(tmp, 'data'), { recursive: true }); for (const [f, x] of Object.entries(data)) await writeFile(join(tmp, 'data', f), JSON.stringify(x));
      await pictures(join(tmp, 'assets/photos'), data);
      const warnings = await build(await realpath(tmp));
      for (const f of ['index.html', 'sitemap.xml', 'en/index.html', ...pages]) if (!existsSync(join(tmp, f))) throw new Told(`Сайт собрался не полностью, нет файла ${f}`);
      for (const f of await readdir(tmp)) if (PRIVATE.includes(f) || f.endsWith('.md')) await rm(join(tmp, f), { recursive: true });
      await settle(tmp); if (stopped) throw new Told('остановлено');
      await rename(tmp, join(rel, s.running)); await chmod(rel, 0o755); await flush(rel);
      const next = cur + '.new'; await rm(next, { force: true }); await symlink(join('releases', s.running), next); await rename(next, cur); end = () => done(s, warnings);
      await flush(root);
      const all = (await readdir(rel)).sort(), keep = new Set([...all.slice(-KEEP), live()]); for (const f of all) if (!keep.has(f)) await rm(join(rel, f), { recursive: true, force: true });
    } catch (e) {
      if (!stopped && !(e instanceof Told)) console.error('[публикация]', e);
      // ссылка могла уже смениться, а сбой случился при уборке старых версий
      if (live() !== s.running) end = () => failed(`${e instanceof Told ? e.message : `Не удалось опубликовать: ${e.code || e.message}`}. На сайте прежняя версия`);
    }
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
    if (!stopped) end();
  }
  function start() {
    if (busy || S().running) return false;
    const data = files(); run('UPDATE cards SET run_rev = rev'); run('UPDATE publish_state SET running = ?, running_rev = rev, error = NULL WHERE id = 1', now().replace(/[:.]/g, '-'));
    busy = go(S(), data, [...data['dtm.json'].models, ...data['legacy.json'], ...data['dta.json'].modules].map(c => `catalog/${c.id}/index.html`)).catch(e => console.error('[публикация]', e)).finally(() => { busy = null; });
    return true;
  }
  return {
    enabled,
    touch: () => run('UPDATE publish_state SET rev = rev + 1 WHERE id = 1'),
    state: () => { const s = S(); return { enabled, dirty: s.rev !== s.site_rev || enabled && s.site_src !== src, at: s.at, running: !!s.running, error: s.error, warnings: JSON.parse(s.warnings) }; },
    start,
    // Первая версия сайта собирается сама: иначе открыть панель и нажать «Опубликовать» было бы негде
    first: () => enabled && !live() && !S().error && start(),
    // Перед закрытием базы: сборку прерываем, на сайте остаётся прежняя версия
    async stop() { stopped = true; child?.kill('SIGKILL'); await busy; },
  };
}
