import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../checks.mjs';
import { REQ, INN } from './helpers.mjs';

// Открытые реквизиты настоящих организаций: Сбербанк, Альфа-Банк, ВТБ, Т-Банк, Газпром, Яндекс
const REAL = [['7707083893', '1027700132195', '044525225', '30101810400000000225'], ['7728168971', '1027700067328', '044525593', '30101810200000000593'], ['7702070139', '1027739609391', '044525187', '30101810700000000187'], ['7710140679', '1027739642281', '044525974', '30101810145250000974'], ['7736050003', '1027700070518'], ['7736207543', '1027700229193']];
const spoil = (s, i = s.length - 1) => s.slice(0, i) + (+s[i] + 1) % 10 + s.slice(i + 1);

test('настоящие ИНН, ОГРН и корсчета проходят, с опечаткой нет', () => {
  for (const [inn, ogrn, bik, corr] of REAL) {
    assert.ok(c.inn(inn)); assert.ok(!c.inn(spoil(inn)));
    assert.ok(c.ogrn(ogrn)); assert.ok(!c.ogrn(spoil(ogrn)));
    if (bik) { assert.ok(c.corrAccount(corr, bik)); for (let i = 0; i < 20; i++) assert.ok(!c.corrAccount(spoil(corr, i), bik)); }
  }
  assert.ok(c.inn('500100732259')); assert.ok(!c.inn(spoil('500100732259')));
  assert.ok(c.ogrn('304500116000157')); assert.ok(!c.ogrn(spoil('304500116000157')));
});
test('нули, пробелы и не строки не проходят', () => {
  for (const x of ['0000000000', '000000000000', '', '770708389', ' 7707083893', 7707083893, null, undefined, {}, ['7707083893']]) assert.ok(!c.inn(x));
  assert.ok(!c.ogrn('0000000000000')); assert.ok(!c.account('0'.repeat(20), '044525000'));
});
test('реквизиты: ошибка у того поля, которое надо исправить', () => {
  assert.deepEqual(c.requisites(REQ, INN), {});
  assert.deepEqual(Object.keys(c.requisites({}, INN)).sort(), Object.keys(REQ).sort());
  for (const k of ['account', 'corr_account', 'ogrn']) assert.deepEqual(Object.keys(c.requisites({ ...REQ, [k]: spoil(REQ[k]) }, INN)), [k]);
  // у предпринимателя нет КПП, ОГРНИП 15 цифр
  assert.deepEqual(c.requisites({ ...REQ, kpp: '', ogrn: '304500116000157' }, '500100732259'), {});
  assert.deepEqual(Object.keys(c.requisites(REQ, '500100732259')), ['ogrn']);
  // казначейские счета считаются по другим правилам, проверяем только длину
  assert.deepEqual(c.requisites({ ...REQ, bik: '017003983', account: '03100643000000017300', corr_account: '40102810445370000059' }, INN), {});
});
test('почта', () => {
  for (const x of ['a@b.ru', 'info@почта.рф', 'a+b@mail.co.uk']) assert.ok(c.email(x), x);
  for (const x of ['a@b', 'a b@c.ru', 'a@b.ru,c@d.ru', 'x:a@b.ru', 'a@b..ru.', '"a"@b.ru', 'a@b.ru\nBcc: c@d.ru', null]) assert.ok(!c.email(x), String(x));
});
