// Проверка реквизитов: формат и контрольные цифры
const digits = (s, n) => typeof s === 'string' && new RegExp(`^\\d{${n}}$`).test(s);
const sum = (s, w) => w.reduce((a, k, i) => a + k * s[i], 0) % 11 % 10;
// Код региона 00 не бывает: без этой проверки «0000000000» сходится по контрольной цифре
export const inn = s => typeof s === 'string' && !s.startsWith('00') && (digits(s, 10) ? sum(s, [2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[9]
  : digits(s, 12) && sum(s, [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[10] && sum(s, [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[11]);
// ОГРН начинается с 1 или 5, ОГРНИП с 3
export const ogrn = s => digits(s, 13) ? /^[15]/.test(s) && Number(BigInt(s.slice(0, 12)) % 11n) % 10 === +s[12]
  : digits(s, 15) && s[0] === '3' && Number(BigInt(s.slice(0, 14)) % 13n) % 10 === +s[14];
// Ключ счёта: 3 цифры из БИК и сам счёт с весами 7, 1, 3. Для корсчёта и счетов в расчётных центрах ЦБ (БИК на 000-002)
// берут «0» и 5-6-ю цифры БИК, для остальных последние три. У казначейства (БИК на 01) правила свои, там только длина
const keyed = (acc, prefix) => [...(prefix + acc)].reduce((a, c, i) => a + c * [7, 1, 3][i % 3], 0) % 10 === 0;
const rkc = bik => '0' + bik.slice(4, 6);
export const bik = s => digits(s, 9) && s[0] === '0';
export const account = (a, b) => digits(a, 20) && bik(b) && +a > 0 && (b.startsWith('01') || keyed(a, /00[0-2]$/.test(b) ? rkc(b) : b.slice(6)));
export const corrAccount = (a, b) => digits(a, 20) && bik(b) && +a > 0 && (b.startsWith('01') || keyed(a, rkc(b)));
export const email = s => typeof s === 'string' && s.length < 200 && /^[^\s@,;:<>()[\]\\"]+@[^\s@,;:<>()[\]\\"]+\.[^\s@.,;:<>()[\]\\"]{2,}$/.test(s);
export const phone = s => { const n = String(s).replace(/\D/g, '').length; return n >= 7 && n <= 15; };
// Один и тот же номер пишут по-разному: +7 900…, 8 (900)…
export const phoneKey = s => String(s).replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7');

// Возвращает { поле: 'что исправить' }; пустой объект, если всё верно
export function requisites(r, companyInn) {
  const e = {}, ip = companyInn.length === 12;
  if (!ip && !/^\d{4}[\dA-Z]{2}\d{3}$/.test(r.kpp || '')) e.kpp = 'КПП: 9 цифр';
  if (!ogrn(r.ogrn) || r.ogrn.length !== (ip ? 15 : 13)) e.ogrn = ip ? 'Проверьте ОГРНИП: 15 цифр' : 'Проверьте ОГРН: 13 цифр';
  if ((r.legal_address || '').length < 10) e.legal_address = 'Укажите полный юридический адрес';
  if (!r.bank) e.bank = 'Укажите банк';
  if (!bik(r.bik)) e.bik = 'БИК: 9 цифр, первая 0';
  if (!digits(r.account, 20)) e.account = 'Расчётный счёт: 20 цифр';
  else if (!e.bik && !account(r.account, r.bik)) e.account = 'Проверьте расчётный счёт: он не подходит к этому БИК';
  if (!digits(r.corr_account, 20)) e.corr_account = 'Корреспондентский счёт: 20 цифр';
  else if (!e.bik && !corrAccount(r.corr_account, r.bik)) e.corr_account = 'Проверьте корреспондентский счёт: он не подходит к этому БИК';
  return e;
}
