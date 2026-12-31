// Загрузка фото: проверка файла, кто может, хранение, уборка
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { picture } from '../content.mjs';
import { start } from './helpers.mjs';
import { IMG } from './pictures.mjs';

const SITE = new URL('../..', import.meta.url).pathname, WEBP = 'image/webp', JPG = 'image/jpeg';
const open = async t => {
  const S = await start(t, { SITE_SRC: SITE }); S.tok = { root: S.manager }; S.hire = async role => { const e = `${role}@duotec.test`; await S.ok('PUT', `/admin/staff/${e}`, { name: role, role }, { token: S.manager }); S.tok[role] = await S.login(e); };
  S.up = (b, type = WEBP, who = 'root', o = {}) => S.call('POST', '/admin/photos', b, { token: S.tok[who], headers: { 'Content-Type': type }, ...o });
  S.edit2 = (id, b, who = 'root') => S.call('PATCH', '/admin/cards/' + id, b, { token: S.tok[who] }); S.disk = () => readdirSync(join(S.dir, 'photos')).sort();
  S.old = (id, days) => { const at = new Date(Date.now() - days * 864e5); S.db.prepare('UPDATE photos SET created_at = ? WHERE id = ?').run(at.toISOString(), id); for (const f of S.disk()) if (f.startsWith(id)) utimesSync(join(S.dir, 'photos', f), at, at); };
  return S;
};

test('чистка: EXIF, XMP, комментарии и хвост после картинки пропадают, размеры настоящие', () => {
  for (const k of ['jpg', 'webp', 'webp2']) { const p = picture(Buffer.concat([IMG[k], Buffer.from('SECRET<script>')])); assert.deepEqual([p.w, p.h], [12, 8], k); assert.ok(!Buffer.from(p.data).includes('SECRET'), k); assert.deepEqual(Buffer.from(picture(p.data).data), Buffer.from(p.data), k); }
  assert.ok(IMG.jpg.includes('SECRETCAM') && IMG.webp.includes('SECRETXMP')); for (const x of [IMG.anim, IMG.png, Buffer.alloc(0), Buffer.from('<svg onload=alert(1)>'), Buffer.from('GIF89a')]) assert.equal(picture(x), null);
  for (const k of ['jpg', 'webp']) for (let n = 0; n < IMG[k].length - 2; n++) assert.equal(picture(IMG[k].subarray(0, n)), null, `${k} обрезан до ${n}`);
});

test('загрузка: ответ, файл на диске, раздача, та же картинка один раз', async t => {
  const S = await open(t), r = await S.up(IMG.webp), { id } = r.data; assert.equal(r.status, 200); assert.match(id, /^[0-9a-f]{32}$/); assert.deepEqual(r.data, { id, src: '/photos/' + id, w: 12, h: 8 });
  assert.equal((await S.up(IMG.webp)).data.id, id); const j = (await S.up(IMG.jpg, 'image/jpeg; x=1')).data; assert.deepEqual(S.disk(), [`${id}.webp`, `${j.id}.jpg`].sort()); assert.equal(statSync(join(S.dir, 'photos')).isDirectory(), true);
  const g = await S.call('GET', '/photos/' + id); assert.equal(g.status, 200); assert.equal(g.headers.get('content-type'), WEBP); assert.equal(g.headers.get('x-content-type-options'), 'nosniff'); assert.match(g.headers.get('cache-control'), /^public, max-age=31536000, immutable$/); assert.match(g.headers.get('content-security-policy'), /sandbox/); assert.ok(!g.buf.includes('SECRET')); assert.equal((await S.call('GET', '/photos/' + j.id)).headers.get('content-type'), JPG);
  for (const x of ['0'.repeat(32), id + '.webp', '..%2f..%2fshop.db', 'dtm-sc', `..%2fphotos%2f${id}`]) { const n = await S.call('GET', '/photos/' + x); assert.equal(n.status, 404, x); assert.equal(n.headers.get('cache-control'), 'no-store'); }
  // фото появляется в карточке только после правки, лишние поля от браузера не нужны
  const e = await S.edit2('dtm-mc', { photos: [{ id, alt: 'Спереди', src: 'https://evil.test/x', w: 9 }, { id: 'dtm-mf-sim' }] }); assert.equal(e.status, 200); assert.deepEqual(e.data.card.photos[0], { id, src: '/photos/' + id, w: 12, h: 8, alt: 'Спереди' }); assert.equal(e.data.card.photos[1].builtin, true);
  for (const p of [[{ id: 'нет' }], [{ id }, { id }], Array(11).fill({ id }), 'x', [null], [{ id, alt: 'я'.repeat(201) }]]) assert.equal((await S.edit2('dtm-mc', { photos: p })).status, 422, JSON.stringify(p).slice(0, 60));
});

test('загрузка: не картинка, чужой тип, большой файл, большие стороны, лимит', async t => {
  const S = await open(t); for (const [b, type, code] of [[IMG.png, 'image/png', 415], [IMG.png, WEBP, 422], [IMG.jpg, WEBP, 415], [IMG.anim, WEBP, 422], [IMG.wide, WEBP, 422], [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml', 415], [Buffer.alloc(0), WEBP, 422], [IMG.webp, '', 415], [Buffer.alloc(1.5 * 2 ** 20 + 1), WEBP, 413]]) { const r = await S.up(b, type); assert.equal(r.status, code, `${type} ${b.length}: ${JSON.stringify(r.data)}`); assert.ok(r.data.error); }
  assert.deepEqual(S.disk(), []); let last; for (let i = 0; i < 101; i++) last = await S.up(IMG.webp); assert.equal(last.status, 429);
});

test('загрузка: право есть у автора и редактора, нет у клиента и у отключённого', async t => {
  const S = await open(t); for (const r of ['author', 'editor']) await S.hire(r); assert.equal((await S.up(IMG.webp, WEBP, 'nobody')).status, 401); S.tok.client = (await S.client('c@duotec.test')).token; assert.equal((await S.up(IMG.webp, WEBP, 'client')).status, 403);
  for (const r of ['author', 'editor']) assert.equal((await S.up(IMG.webp, WEBP, r)).status, 200); await S.ok('PUT', '/admin/staff/author@duotec.test', { active: false }, { token: S.manager }); assert.equal((await S.up(IMG.webp, WEBP, 'author')).status, 401);
});

test('уборка: ничьи фото живут неделю, держат карточка, история и открытое предложение', async t => {
  const S = await open(t); await S.hire('author'); const a = (await S.up(IMG.webp)).data.id, b = (await S.up(IMG.jpg, JPG)).data.id, c = (await S.up(IMG.webp2)).data.id, has = id => S.disk().some(f => f.startsWith(id));
  await S.edit2('dtm-mc', { photos: [{ id: a, alt: '' }] }); await S.edit2('dtm-mc', { photos: [] }); const p = (await S.edit2('dtm-mb', { photos: [{ id: b, alt: '' }] }, 'author')).data.proposal; assert.equal(p.items[0].changes[0].to[0].src, '/photos/' + b);
  for (const id of [a, b, c]) S.old(id, 6); S.clean(); assert.deepEqual([a, b, c].map(has), [true, true, true]); for (const id of [a, b, c]) S.old(id, 8); S.clean(); assert.deepEqual([a, b, c].map(has), [true, true, false]); assert.equal((await S.call('GET', '/photos/' + c)).status, 404);
  assert.equal((await S.edit2('dtm-mc', { photos: [{ id: c }] })).status, 422); // пропавшее фото просит загрузить ещё раз
  await S.ok('POST', `/admin/proposals/${p.id}/reject`, { answer: 'Другой ракурс' }, { token: S.manager }); S.clean(); assert.equal(has(b), false);
  // историю можно вернуть вместе с фото; недописанные файлы убираются через сутки, чужие и свежие целы
  const h = (await S.ok('GET', '/admin/history', undefined, { token: S.manager })).rows; assert.equal(h[1].changes[0].to[0].src, '/photos/' + a); await S.ok('POST', `/admin/history/${h[0].id}/undo`, {}, { token: S.manager });
  const junk = join(S.dir, 'photos/part.webp.aa'), fresh = junk + 'b', day = new Date(Date.now() - 2 * 864e5); writeFileSync(junk, 'x'); writeFileSync(fresh, 'x'); utimesSync(junk, day, day); S.clean(); assert.deepEqual([existsSync(junk), existsSync(fresh), has(a)], [false, true, true]);
});
