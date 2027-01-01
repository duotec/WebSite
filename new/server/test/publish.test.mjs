import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { openDb } from '../db.mjs';
import { publisher } from '../publish.mjs';
import { start, until } from './helpers.mjs';
import { IMG } from './pictures.mjs';

const SITE = new URL('../..', import.meta.url).pathname;
const files = (d, p = '') => readdirSync(join(d, p), { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(d, join(p, e.name)) : join(p, e.name)).sort();
const sum = (d, f) => createHash('md5').update(readFileSync(join(d, f))).digest('hex');
// Копия исходников: проверки меняют их, не трогая сайт
const site = t => { const d = mkdtempSync(join(tmpdir(), 'duotec-site-')); t.after(() => rmSync(d, { recursive: true, force: true })); cpSync(SITE, join(d, 'src'), { recursive: true, filter: f => !/node_modules|\/server\//.test(f) }); return { src: join(d, 'src'), out: join(d, 'out') }; };
const open = async (t, env = {}) => {
  const P = env.SITE_OUT ? { src: env.SITE_SRC, out: env.SITE_OUT } : site(t), S = await start(t, { SITE_SRC: P.src, SITE_OUT: P.out, ...env }), M = { token: S.manager };
  S.src = P.src; S.out = P.out; S.live = join(P.out, 'current'); S.go = (m, p, b) => S.call(m, '/admin' + p, b, M); S.state1 = async () => (await S.state()).publish;
  S.must = async (m, p, b) => { const r = await S.go(m, p, b); assert.equal(r.status, 200, `${m} ${p}: ${JSON.stringify(r.data)}`); return r.data; };
  S.publish = async () => { await S.must('POST', '/publish'); await until(async () => !(await S.state1()).running, 'публикация', 30000); return S.state1(); };
  S.page = f => readFileSync(join(S.live, f), 'utf8'); S.values = async id => { const c = await S.must('GET', '/cards'); return [...c.dtm.cards, ...c.dta.cards].find(x => x.id === id).values; };
  return S;
};

test('карточки без правок: сайт байт в байт как после node tools/build.mjs', async t => {
  const S = await open(t); assert.deepEqual(await S.state1(), { enabled: true, dirty: true, at: null, running: false, error: null, warnings: [], diff: [] });
  const r = spawnSync(process.execPath, ['tools/build.mjs'], { cwd: S.src, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  const p = await S.publish(); assert.deepEqual([p.dirty, p.error, p.warnings], [false, null, []]); assert.ok(p.at);
  const want = files(S.src).filter(f => !/^(src|data|tools|server)\/|^[^/]*\.md$/.test(f)); assert.deepEqual(files(S.live), want); assert.ok(want.length > 200);
  for (const f of want) assert.equal(sum(S.live, f), sum(S.src, f), f);
  // собранное лежит в репозитории: оно должно совпадать с исходниками
  for (const f of want) assert.equal(sum(SITE, f), sum(S.src, f), `${f}: запустите node tools/build.mjs`);
  for (const d of [S.out, join(S.out, 'releases'), S.live]) assert.equal(statSync(d).mode & 0o777, 0o755); assert.equal(statSync(join(S.live, 'catalog/index.html')).mode & 0o777, 0o644); assert.match(readlinkSync(S.live), /^releases\//); assert.deepEqual(readdirSync(S.out).sort(), ['current', 'releases']);
});

test('новая модель, новая серия, снятая модель и модуль видны на всех страницах', async t => {
  const S = await open(t), v = await S.values('dtm-mc'), X = '<img src=x onerror=alert(1)>"&';
  const w = [...v]; w[1] = `Терминал ${X}`; await S.must('POST', '/cards', { kind: 'dtm', sku: 'MT-77', name: 'DTM MT', values: w });
  const q = [...v]; q[1] = 'Для тракторов'; await S.must('POST', '/cards', { kind: 'dtm', sku: 'DTM-T1', name: 'DTM T1', values: q });
  const d = await S.values('dta-bas'); d[1] = 'Давление в шинах'; d[0] = 'Давление'; d[8] = 'M, T, S (SC, SB)'; await S.must('POST', '/cards', { kind: 'dta', sku: 'DTA-TPS', name: 'DTA TPS', values: d });
  await S.must('PATCH', '/cards/dtm-mb', { status: 'archive', replacement: 'dtm-mc' }); await S.must('PATCH', '/cards/dta-bts-v5', { status: 'archive', replacement: 'dta-bts-v6' }); await S.must('PATCH', '/cards/dta-jsd', { status: 'support' });
  await S.must('POST', '/cards', { kind: 'special', sku: 'TAHO', name: 'Тахограф', special: { title: 'Т&Т', name: `Проект ${X}`, text: `Описание ${X}`, badge: '', tags: [X], docs: 'https://docs.duotec.ru/?a=1&b=2' } }); await S.must('PATCH', '/cards/uveos', { status: 'archive' });
  const p = await S.publish(); assert.equal(p.error, null); assert.ok(p.warnings.some(x => x.includes('Для тракторов'))); assert.ok(p.warnings.some(x => /DTM MB больше не выпускается/.test(x)));
  const cat = S.page('catalog/index.html'), mt = S.page('catalog/dtm-mt/index.html');
  // нигде нет живой разметки из карточки; JSON разбирается и хранит текст как есть
  for (const f of files(S.live).filter(f => /\.(html|js)$/.test(f))) { const h = S.page(f); assert.ok(!h.includes('<img src=x'), f); assert.ok(!/[\ue000-\ue003]/.test(h), f); for (const j of h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) JSON.parse(j[1]); }
  assert.match(mt, /<p class="lead">Терминал &lt;img src=x onerror=alert\(1\)&gt;&quot;&amp;<\/p>/); assert.ok(JSON.parse(/ld\+json">(.*?)<\/script>/s.exec(mt)[1])['@graph'][0].description.includes(X));
  assert.match(mt, /class="drawing"/); assert.doesNotMatch(mt, /dtm-mf-angle|Подробные параметры DTM M/); assert.match(mt, /data-buy="MT-77"/);
  const g = { window: {} }; vm.runInNewContext(S.page('assets/data.ru.js'), g); const D = g.window.DT, m = id => D.models.find(x => x.id === id); assert.equal(m('dtm-mt').v[1], `Терминал ${X}`); assert.equal(m('dtm-mb').st, 'archive'); assert.equal(D.modules.find(x => x.id === 'dta-bts-v5').st, 'archive');
  // меню, семейство, таблица сравнения, матрица, карта сайта, другие языки
  const menu = /<div class="drop mega">.*?<\/li>/s.exec(cat)[0]; for (const x of ['catalog/dtm-mt/', 'catalog/dtm-t1/', 'DTM T series', 'catalog/dta-tps/', '#tahograf']) assert.ok(menu.includes(x), x); for (const x of ['catalog/dtm-mb/', 'dta-bts-v5', 'dta-jsd', '#uveos']) assert.ok(!menu.includes(x), x);
  assert.match(cat, /fam-M.*data-id="dtm-mt".*fam-S/s); assert.match(cat, /fam-T.*class="drawing".*data-id="dtm-t1"/s); const arch = /id="archive".*?<\/section>/s.exec(cat)[0]; assert.match(arch, /DTM M series<\/h3>.*dtm-mb.*Замена: <a href="\.\.\/catalog\/dtm-mc\/">DTM MC/s);
  const mx = /<table class="mx">.*?<\/table>/s.exec(cat)[0]; assert.deepEqual([...mx.matchAll(/<th scope="col">(.*?)<\/th>/g)].map(x => x[1]), ['Модуль', 'DTM M', 'DTM SC', 'DTM SB', 'DTM SA', 'DTM C4', 'DTM C', 'DTM B', 'DTM T']); assert.ok(mx.includes('dta-tps') && !mx.includes('dta-bts-v5'));
  assert.match(S.page('compare/index.html'), /DTM T1<\/a>|DTM T series<\/a>/); assert.match(S.page('sitemap.xml'), /catalog\/dtm-mt\/.*catalog\/dtm-t1\//s); for (const l of ['en', 'es', 'kz']) { assert.match(S.page(l + '/catalog/dtm-t1/index.html'), /Для(\s|\u00a0)тракторов/); }
  assert.match(S.page('catalog/dtm-mb/index.html'), /Снята с.производства.*Сравнить с.заменой/s); assert.match(S.page('catalog/dta-bts-v5/index.html'), /Модуль снят с.производства.*dta-bts-v6/s); assert.match(S.page('catalog/dta-jsd/index.html'), /Модуль на.поддержке/);
  const eco = S.page('ecosystem/index.html'); assert.doesNotMatch(eco, /value="jam"/); const home = S.page('index.html'); assert.match(home, /<article id="tahograf">/); assert.doesNotMatch(home, /id="uveos"/); assert.match(home, /href="https:\/\/docs\.duotec\.ru\/\?a=1&amp;b=2"/);
});

test('крайние случаи: пустые серии, снятые модели из готовых блоков', async t => {
  const S = await open(t);
  for (const c of (await S.must('GET', '/cards')).dtm.cards) if (c.status !== 'active' && c.replacement !== 'dtm-mc') await S.must('PATCH', `/cards/${c.id}`, { replacement: 'dtm-mc' });
  for (const id of ['dtm-sa', 'dtm-sb', 'dtm-sc', 'dtm-mb', 'dtm-mf', 'dtm-x-series']) await S.must('PATCH', `/cards/${id}`, { status: 'support', replacement: 'dtm-mc' });
  for (const id of ['dta-bcs', 'dta-jsd', 'dta-bts-v5', 'dta-bts-v6', 'dut-hls', 'dut-bls', 'dta-bas']) await S.must('PATCH', `/cards/${id}`, { status: 'archive' });
  const p = await S.publish(); assert.equal(p.error, null); for (const f of files(S.live).filter(f => /\.html$/.test(f))) assert.doesNotMatch(S.page(f), /undefined|\[object|NaN/, f);
  assert.doesNotMatch(S.page('catalog/index.html'), /fam-S|fam-X/);
});

test('сбой сборки оставляет прежний сайт, публикация идёт одна', async t => {
  const S = await open(t); await S.publish(); const was = readlinkSync(S.live), menu = join(S.src, 'src/icons.mjs'), good = readFileSync(menu, 'utf8'); writeFileSync(menu, good + '\nthrow new Error("нет иконки " + JSON.stringify(process.env));');
  const v = await S.values('dtm-mb'); v[4] = 'первая правка'; await S.must('PATCH', '/cards/dtm-mb', { values: v });
  let p = await S.publish(); assert.match(p.error, /Сайт не собрался.*нет иконки \{\}.*прежняя версия/); assert.equal(p.dirty, true); assert.equal(readlinkSync(S.live), was); assert.deepEqual(readdirSync(S.out).sort(), ['current', 'releases']);
  writeFileSync(menu, good); const [a, b] = await Promise.all([S.go('POST', '/publish'), S.go('POST', '/publish')]); assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  // правка во время публикации в неё не попадает и ждёт следующей
  v[4] = 'вторая правка'; await S.must('PATCH', '/cards/dtm-mb', { values: v }); await until(async () => !(await S.state1()).running, 'публикация', 30000); p = await S.state1(); assert.deepEqual([p.error, p.dirty], [null, true]); assert.match(S.page('catalog/dtm-mb/index.html'), /первая правка/);
  p = await S.publish(); assert.equal(p.dirty, false); assert.match(S.page('catalog/dtm-mb/index.html'), /вторая правка/);
  // пустая правка ничего не меняет
  await S.must('PATCH', '/cards/dtm-mb', { values: v }); assert.equal((await S.state1()).dirty, false);
  for (let i = 0; i < 4; i++) await S.publish(); const rel = readdirSync(join(S.out, 'releases')); assert.equal(rel.length, 5); assert.ok(rel.includes(readlinkSync(S.live).slice(9)));
});

test('сборка не видит файлы вне своей папки и не висит вечно', async t => {
  const P = site(t), f = join(P.src, 'tools/build.mjs'), good = readFileSync(f, 'utf8'); writeFileSync(f, `import { readFileSync as r0 } from 'node:fs'; r0('/proc/self/status');\n` + good);
  const S = await open(t, { SITE_SRC: P.src, SITE_OUT: P.out }); assert.match((await S.publish()).error, /ERR_ACCESS_DENIED|Access to this API/);
  writeFileSync(f, 'for (;;);'); S.cfg.buildTimeout = 500; assert.match((await S.publish()).error, /слишком много времени/); assert.ok(!existsSync(S.live));
  // папка для сайта недоступна: ошибка видна менеджеру, сервер работает
  rmSync(P.out, { recursive: true, force: true }); writeFileSync(P.out, 'не папка'); writeFileSync(f, good); assert.match((await S.publish()).error, /Не удалось опубликовать: E(NOTDIR|EXIST)/);
});

test('перезапуск посреди публикации: состояние честное, мусор убран', t => {
  const P = site(t), db = openDb(':memory:', []); t.after(() => db.close()); db.exec(readFileSync(new URL('../cards.sql', import.meta.url), 'utf8'));
  const get = (q, ...a) => db.prepare(q).get(...a), run = (q, ...a) => db.prepare(q).run(...a), make = () => publisher({ db, cfg: { siteSrc: P.src, siteOut: P.out }, get, run, now: () => new Date().toISOString(), ready: true, list: () => [], notices: () => [] });
  mkdirSync(join(P.out, 'releases/2026-a'), { recursive: true }); mkdirSync(join(P.out, '.work-2026-b/src'), { recursive: true }); symlinkSync('releases/2026-a', join(P.out, 'current'));
  run("UPDATE publish_state SET running = '2026-b', running_rev = 1"); let s = make().state(); assert.deepEqual([s.running, s.dirty], [false, true]); assert.match(s.error, /перезапуск/); assert.ok(!existsSync(join(P.out, '.work-2026-b')));
  // ссылка уже переключилась, не успели только записать это в базу
  run("UPDATE publish_state SET running = '2026-a', running_rev = 1"); s = make().state(); assert.deepEqual([s.running, s.dirty, s.error], [false, false, null]);
  writeFileSync(join(P.src, 'src/new.txt'), 'x'); assert.equal(make().state().dirty, true); // разработчик обновил исходники
});

test('без SITE_OUT публикация выключена', async t => {
  const S = await start(t, { SITE_SRC: SITE }), r = await S.call('POST', '/admin/publish', {}, { token: S.manager }); assert.equal(r.status, 409); assert.match(r.data.error, /SITE_OUT/); assert.equal((await S.state()).publish.enabled, false);
});

test('счётчик, коды и адрес заявок из панели попадают в config.json собираемого сайта', async t => {
  const S = await open(t); await S.publish(); assert.equal((await S.state1()).dirty, false);
  // Сборка сама показывает, какой config.json получила
  writeFileSync(join(S.src, 'tools/build.mjs'), readFileSync(join(S.src, 'tools/build.mjs'), 'utf8') + "\nwriteFileSync(join(ROOT, 'config-seen.txt'), read('data/config.json'));\n");
  await S.must('PATCH', '/integrations/site', { metrika: '12345678', verify_yandex: 'abcdef0123', form_endpoint: 'https://forms.test/x' }); assert.equal((await S.state1()).dirty, true); await S.publish(); assert.equal((await S.state1()).error, null);
  const c = JSON.parse(S.page('config-seen.txt')), was = JSON.parse(readFileSync(join(S.src, 'data/config.json'), 'utf8')); assert.deepEqual(c, { ...was, metrika: '12345678', verifyYandex: 'abcdef0123', formEndpoint: 'https://forms.test/x' });
});

test('загруженные фото, описание и объявления попадают на сайт; лишнего там нет', async t => {
  const S = await open(t), up = async b => (await S.call('POST', '/admin/photos', b, { token: S.manager, headers: { 'Content-Type': b === IMG.jpg ? 'image/jpeg' : 'image/webp' } })).data.id, a = await up(IMG.webp), b = await up(IMG.jpg), c = await up(IMG.webp2), pics = () => existsSync(join(S.live, 'assets/photos')) ? readdirSync(join(S.live, 'assets/photos')).sort() : [];
  // чужой файл остаётся, старое фото с именем по образцу убирается
  mkdirSync(join(S.src, 'assets/photos'), { recursive: true }); writeFileSync(join(S.src, `assets/photos/${'a'.repeat(32)}.webp`), 'старое'); writeFileSync(join(S.src, 'assets/photos/readme.txt'), 'x');
  await S.must('PATCH', '/cards/dtm-mc', { short: 'Кратко <b>', about: 'Первый абзац\n\n- пункт', photos: [{ id: a, alt: 'Спереди "&' }, { id: 'dtm-mf-sim', alt: 'SIM' }] }); await S.must('PATCH', '/cards/dta-bas', { photos: [{ id: b, alt: '' }] });
  for (const n of [{ title: 'Всем', enabled: true }, { title: 'Гостям', audience: 'guests', place: 'catalog', enabled: true, from: '2099-01-01T00:00' }, { title: 'Дилерам ТАЙНА', audience: 'dealer', enabled: true }, { title: 'Клиентам ТАЙНА', audience: 'clients', enabled: true }, { title: 'Черновик ТАЙНА' }, { title: 'Прошло ТАЙНА', enabled: true, to: '2020-01-01T00:00' }, { title: 'Кабинет ТАЙНА', place: 'account', enabled: true }]) await S.must('POST', '/notices', n);
  writeFileSync(join(S.src, 'tools/build.mjs'), readFileSync(join(S.src, 'tools/build.mjs'), 'utf8') + "\nwriteFileSync(join(ROOT, 'notices-seen.txt'), read('data/notices.json'));\nwriteFileSync(join(ROOT, 'dtm-seen.txt'), read('data/dtm.json'));\n");
  await S.must('POST', '/news', { title: 'Запись <b>из панели', date: '2099', text: 'x', enabled: true }); await S.must('POST', '/news', { title: 'Черновик ТАЙНА' });
  const p = await S.publish(); assert.equal(p.error, null); assert.deepEqual(pics(), [`${a}.webp`, `${b}.jpg`, 'readme.txt'].sort()); assert.equal(statSync(join(S.live, `assets/photos/${a}.webp`)).mode & 0o777, 0o644);
  const m = JSON.parse(S.page('dtm-seen.txt')).models.find(x => x.id === 'dtm-mc'); assert.deepEqual([m.short, m.about, m.photos[0]], ['Кратко <b>', 'Первый абзац\n\n- пункт', { id: a, src: `assets/photos/${a}.webp`, w: 12, h: 8, alt: 'Спереди "&' }]); assert.equal(m.photos[1].builtin, true);
  const page = S.page('catalog/dtm-mc/index.html'); assert.ok(page.includes(`assets/photos/${a}.webp`)); assert.ok(!page.includes('Кратко <b>')); assert.ok(page.includes('Первый абзац'));
  assert.deepEqual(JSON.parse(S.page('notices-seen.txt')).map(n => n.title).sort(), ['Всем', 'Гостям']); for (const f of files(S.live)) if (/\.(html|js|json|txt)$/.test(f)) assert.ok(!S.page(f).includes('ТАЙНА'), f); assert.ok(!/created_by|views|clicks/.test(S.page('notices-seen.txt')));
  const about = S.page('about/index.html'); assert.match(about, /Запись\s&lt;b&gt;из\sпанели/); assert.ok(!S.page('en/about/index.html').includes('из панели'));
  // объявление не для файлов сайта публикации не требует, для всех требует: этот сайт собран без адреса сервера
  await S.must('POST', '/notices', { title: 'x', audience: 'dealer', enabled: true }); assert.equal((await S.state1()).dirty, false); await S.must('POST', '/notices', { title: 'y', enabled: true }); assert.equal((await S.state1()).dirty, true);
  // фото сняли с карточки: с сайта оно ушло
  await S.must('PATCH', '/cards/dta-bas', { photos: [{ id: c, alt: '' }] }); assert.equal((await S.publish()).error, null); assert.deepEqual(pics(), [`${a}.webp`, `${c}.webp`, 'readme.txt'].sort());
  // файл пропал с диска: на сайте прежняя версия и понятная ошибка
  rmSync(join(S.dir, `photos/${c}.webp`)); await S.must('PATCH', '/cards/dta-bas', { sort: 1 }); assert.match((await S.publish()).error, /фото потерялся.*прежняя версия/); assert.ok(pics().includes(`${c}.webp`));
});
