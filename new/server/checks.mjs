// Проверка реквизитов: формат и контрольные цифры
const digits = (s, n) => typeof s === 'string' && new RegExp(`^\\d{${n}}$`).test(s);
const sum = (s, w) => w.reduce((a, k, i) => a + k * s[i], 0) % 11 % 10;
export const inn = s => digits(s, 10) ? sum(s, [2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[9]
  : digits(s, 12) && sum(s, [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[10] && sum(s, [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === +s[11];
export const ogrn = s => digits(s, 13) ? Number(BigInt(s.slice(0, 12)) % 11n) % 10 === +s[12]
  : digits(s, 15) && Number(BigInt(s.slice(0, 14)) % 13n) % 10 === +s[14];
export const account = (rs, bik) => digits(rs, 20) && digits(bik, 9) && [...(bik.slice(6) + rs)].reduce((a, c, i) => a + c * [7, 1, 3][i % 3], 0) % 10 === 0;
export const email = s => typeof s === 'string' && s.length < 200 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/.test(s);
export const phone = s => { const n = String(s).replace(/\D/g, '').length; return n >= 7 && n <= 15; };

// Возвращает { поле: 'что исправить' }; пустой объект, если всё верно
export function requisites(r, companyInn) {
  const e = {}, ip = companyInn.length === 12;
  if (!ip && !digits(r.kpp, 9)) e.kpp = 'КПП: 9 цифр';
  if (!ogrn(r.ogrn) || r.ogrn.length !== (ip ? 15 : 13)) e.ogrn = ip ? 'Проверьте ОГРНИП: 15 цифр' : 'Проверьте ОГРН: 13 цифр';
  if ((r.legal_address || '').length < 10) e.legal_address = 'Укажите полный юридический адрес';
  if (!r.bank) e.bank = 'Укажите банк';
  if (!digits(r.bik, 9)) e.bik = 'БИК: 9 цифр';
  else if (!account(r.account, r.bik)) e.account = 'Проверьте расчётный счёт: он не подходит к этому БИК';
  if (!digits(r.corr_account, 20)) e.corr_account = 'Корреспондентский счёт: 20 цифр';
  return e;
}
