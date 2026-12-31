// Объявления: сроки, порядок, ссылки, экранирование. node --test tools/test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const w = {}; new Function('window', readFileSync(new URL('../../src/notices.js', import.meta.url), 'utf8'))(w); const N = w.DTNotices;
const at = s => Date.parse(s), n = o => ({ id: 1, title: 'Акция', text: '', place: 'top', tone: 'promo', enabled: true, ...o });

test('сроки в московском времени, граница ровно в полночь', () => {
  const x = n({ from: '2027-01-10', to: '2027-01-12' });   // с 10 января по 12 января включительно
  assert.equal(N.live(x, at('2027-01-09T23:59:59+03:00')), false); assert.equal(N.live(x, at('2027-01-10T00:00:00+03:00')), true);
  assert.equal(N.live(x, at('2027-01-09T21:00:00Z')), true); assert.equal(N.live(x, at('2027-01-12T23:59:59+03:00')), true); assert.equal(N.live(x, at('2027-01-13T00:00:00+03:00')), false);
  const utc = n({ from: '2027-01-09T21:00:00.000Z', to: '2027-01-12T21:00:00.000Z' }); assert.equal(N.live(utc, at('2027-01-10T00:00:00+03:00')), true); assert.equal(N.live(utc, at('2027-01-13T00:00:00+03:00')), false);
  assert.equal(N.time('2027-01-10T00:00'), at('2027-01-09T21:00:00Z')); assert.equal(N.time('2027-01-09 21:00:00+00'), at('2027-01-09T21:00:00Z'));
});
test('выключенное, пустое и с непонятной датой не показываем', () => { assert.equal(N.live(n({ enabled: false })), false); assert.equal(N.live(n({ title: '', text: '' })), false); assert.equal(N.live(n({ from: 'завтра' })), false); assert.equal(N.live(n({ to: '32.13.2027' })), false); assert.equal(N.live(n({})), true); });
test('порядок: сначала больший sort, потом более новое', () => { assert.deepEqual(N.order([n({ id: 1, sort: 1 }), n({ id: 2, sort: 5, from: '2027-01-01' }), n({ id: 3, sort: 5, from: '2027-02-01' })]).map(x => x.id), [3, 2, 1]); });
test('ссылка: https или путь внутри сайта', () => {
  assert.equal(N.url('https://docs.duotec.ru/a?b=1'), 'https://docs.duotec.ru/a?b=1'); assert.equal(N.url('/catalog/dtm-sc/', '../'), '../catalog/dtm-sc/'); assert.equal(N.url('catalog/', ''), './catalog/');
  for (const u of ['javascript:alert(1)', ' JavaScript:alert(1)', 'http://a.ru', '//evil.com', '/\\evil.com', 'data:text/html,1', 'https://a b', 'java\nscript:1', '', null]) assert.equal(N.url(u, '../'), '', String(u));
});
test('текст экранируется, без подписи ссылки нет', () => {
  const h = N.html(n({ id: '"><i>', title: '<img src=x onerror=1>', text: 'a & "b"', link: { label: '<b>', url: '/kit/' }, tone: 'x" onclick="1', closable: true }), 'top', { root: './' });
  assert.doesNotMatch(h, /<img|<i>|onclick="1"/); assert.match(h, /&lt;img/); assert.match(h, /class="nt nt-info"/); assert.match(h, /href="\.\/kit\/"/); assert.match(h, /aria-label="Закрыть объявление"/);
  assert.doesNotMatch(N.html(n({ link: { label: '', url: '/kit/' } }), 'catalog'), /<a /); assert.doesNotMatch(N.html(n({ closable: true }), 'top', { still: 1 }), /button/);
});
