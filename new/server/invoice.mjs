// Счёт на оплату в PDF с платёжным QR по ГОСТ Р 56042-2014. Один код для сервера и для демо в браузере.
// Правится здесь: tools/build.mjs кладёт его в server/invoice.mjs и assets/invoice.js (window.DTInvoice), там же рядом шрифты.
// makeInvoice({ seller, buyer, order, number, date, font, fontBold, deflate }) -> Uint8Array
//   seller: name, inn, kpp, ogrn, address, bank, bik, account, corr_account, director, accountant, vat, payment_days
//   buyer: name, inn, kpp, legal_address (order.buyer); order: number, items [{ sku, name, qty, price в копейках }]
//   date: 'ГГГГ-ММ-ДД'; font, fontBold: байты TTF; deflate(байты): сжатие zlib, без него файл просто больше
export const invoice = (() => {
const VAT = [['none', 'Без НДС'], ['5', 'НДС 5 % в цене'], ['7', 'НДС 7 % в цене'], ['10', 'НДС 10 % в цене'], ['20', 'НДС 20 % в цене'], ['22', 'НДС 22 % в цене']];
const utf8 = s => new TextEncoder().encode(s);
const latin = s => Uint8Array.from(s, c => c.charCodeAt(0));
const join = list => { const out = new Uint8Array(list.reduce((n, b) => n + b.length, 0)); let p = 0; for (const b of list) { out.set(b, p); p += b.length; } return out; };
const money = k => { const s = String(Math.abs(k)).padStart(3, '0'); return s.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ' ') + ',' + s.slice(-2); };
const day = d => d.split('-').reverse().join('.');
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const longDay = d => { const [y, m, n] = d.split('-'); return `${+n} ${MONTHS[m - 1]} ${y} г.`; };
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

// Чего не хватает продавцу для счёта. Пустой массив: можно выставлять
const missing = s => [['name', 'название'], ['inn', 'ИНН'], ...(String(s.inn || '').length === 12 ? [] : [['kpp', 'КПП']]), ['address', 'адрес'], ['bank', 'банк'], ['bik', 'БИК'], ['account', 'расчётный счёт'], ['corr_account', 'корреспондентский счёт'], ['vat', 'ставка НДС']].filter(([k]) => !s[k]);

/* ---------- сумма прописью ---------- */
const plural = (n, [one, few, many]) => n % 100 > 10 && n % 100 < 20 ? many : n % 10 === 1 ? one : n % 10 > 1 && n % 10 < 5 ? few : many;
const UNITS = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
const TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'], HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];
const SCALE = [null, ['тысяча', 'тысячи', 'тысяч'], ['миллион', 'миллиона', 'миллионов'], ['миллиард', 'миллиарда', 'миллиардов'], ['триллион', 'триллиона', 'триллионов']];
function words(kop) {
  const rub = Math.floor(kop / 100), out = [];
  for (let i = 4; i >= 0; i--) {
    const n = Math.floor(rub / 1000 ** i) % 1000; if (!n) continue;
    const t = n % 100, u = t < 20 ? t : t % 10;
    out.push(HUNDREDS[Math.floor(n / 100)], t < 20 ? '' : TENS[Math.floor(t / 10)], i === 1 && u === 1 ? 'одна' : i === 1 && u === 2 ? 'две' : UNITS[u], i ? plural(n, SCALE[i]) : '');
  }
  const s = out.filter(Boolean).join(' ') || 'ноль';
  return `${s[0].toUpperCase()}${s.slice(1)} ${plural(rub % 1000, ['рубль', 'рубля', 'рублей'])} ${String(kop % 100).padStart(2, '0')} ${plural(kop % 100, ['копейка', 'копейки', 'копеек'])}`;
}
// НДС внутри цены; null: без НДС
const vatOf = (total, vat) => vat === 'none' ? null : Math.round(total * vat / (100 + +vat));

/* ---------- платёжная строка ---------- */
// ST, версия 0001, кодировка 2 (UTF-8), разделитель. Если он встретился в тексте, стандарт велит взять другой
function payment(s, sum, purpose) {
  const cut = (v, n) => String(v).replace(/\s+/g, ' ').trim().slice(0, n);
  const f = [['Name', cut(s.name, 160)], ['PersonalAcc', s.account], ['BankName', cut(s.bank, 45)], ['BIC', s.bik], ['CorrespAcc', s.corr_account], ['PayeeINN', s.inn], ...(s.kpp && s.inn.length === 10 ? [['KPP', s.kpp]] : []), ['Sum', String(sum)], ['Purpose', cut(purpose, 210)]];
  const sep = [...'|~^#;'].find(c => !f.some(([, v]) => v.includes(c))) || '|';
  return `ST00012${sep}` + f.map(([k, v]) => `${k}=${v.replaceAll(sep, ' ')}`).join(sep);
}

/* ---------- QR: байтовый режим, уровень M ---------- */
// Байт коррекции на блок и число блоков, версии 1-40
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
const aligns = v => { if (v === 1) return []; const n = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6]; for (let p = v * 4 + 10; r.length < n; p -= step) r.splice(1, 0, p); return r; };
const capacity = v => { let n = (16 * v + 128) * v + 64; if (v > 1) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v > 6) n -= 36; } return n; }; // модулей под данные
const mul = (a, b) => { let r = 0; for (let i = 7; i >= 0; i--) { r = r << 1 ^ (r >> 7) * 0x11d; r ^= (b >> i & 1) * a; } return r; };
function qr(text) {
  const data = utf8(text); let v = 1; const room = v => (capacity(v) >> 3) - ECC[v - 1] * BLOCKS[v - 1], head = v => v < 10 ? 8 : 16;
  while (v <= 40 && room(v) * 8 < 4 + head(v) + data.length * 8) v++;
  if (v > 40) throw new Error('Слишком много данных для QR');
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >>> i & 1); };
  put(4, 4); put(data.length, head(v)); data.forEach(b => put(b, 8));
  const max = room(v) * 8; put(0, Math.min(4, max - bits.length)); put(0, -bits.length & 7);
  for (let p = 0xec; bits.length < max; p ^= 0xfd) put(p, 8);
  const code = Array.from({ length: max / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a << 1 | b, 0));
  // Рид-Соломон: блоки, затем чередование байтов
  const deg = ECC[v - 1], nb = BLOCKS[v - 1], all = capacity(v) >> 3, short = nb - all % nb, len = Math.floor(all / nb);
  const gen = Array(deg).fill(0); gen[deg - 1] = 1; for (let i = 0, root = 1; i < deg; i++, root = mul(root, 2)) for (let j = 0; j < deg; j++) { gen[j] = mul(gen[j], root); if (j + 1 < deg) gen[j] ^= gen[j + 1]; }
  const blocks = []; for (let i = 0, k = 0; i < nb; i++) {
    const d = code.slice(k, k += len - deg + (i < short ? 0 : 1)), r = Array(deg).fill(0);
    for (const b of d) { const f = b ^ r.shift(); r.push(0); gen.forEach((g, j) => { r[j] ^= mul(g, f); }); }
    blocks.push([d, r]);
  }
  const stream = []; for (const part of [0, 1]) for (let i = 0; i <= len; i++) for (const b of blocks) if (i < b[part].length) stream.push(b[part][i]);
  // Рисунок
  const n = v * 4 + 17, m = Array.from({ length: n }, () => Array(n).fill(0)), fix = m.map(r => r.slice());
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = on ? 1 : 0; fix[y][x] = 1; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [x, y] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const d = Math.max(Math.abs(i), Math.abs(j)); set(x + i, y + j, d !== 2 && d !== 4); }
  const al = aligns(v), last = al.length - 1; al.forEach((x, i) => al.forEach((y, j) => { if (i === 0 && (j === 0 || j === last) || i === last && j === 0) return; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) set(x + a, y + b, Math.max(Math.abs(a), Math.abs(b)) !== 1); }));
  const format = mask => {
    let r = mask; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >> 9) * 0x537; const f = (mask << 10 | r) ^ 0x5412, b = i => f >> i & 1; // уровень M: 00
    for (let i = 0; i < 6; i++) set(8, i, b(i)); set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, b(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, b(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, b(i)); set(8, n - 8, 1);
  };
  format(0);
  if (v > 6) { let r = v; for (let i = 0; i < 12; i++) r = r << 1 ^ (r >> 11) * 0x1f25; const f = v << 12 | r; for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, b = Math.floor(i / 3); set(a, b, f >> i & 1); set(b, a, f >> i & 1); } }
  let at = 0; for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) { const x = right - j, y = right + 1 & 2 ? k : n - 1 - k; if (!fix[y][x] && at < stream.length * 8) { m[y][x] = stream[at >> 3] >> 7 - (at & 7) & 1; at++; } } }
  const MASK = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  const flip = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fix[y][x] && MASK[k](x, y) === 0) m[y][x] ^= 1; };
  const penalty = () => {
    let p = 0, dark = 0; const lines = [...m, ...m[0].map((_, x) => m.map(r => r[x]))].map(r => r.join(''));
    for (const l of lines) { for (const r of l.match(/0{5,}|1{5,}/g) || []) p += r.length - 2; for (let i = 0; i + 11 <= n; i++) { const s = l.slice(i, i + 11); if (s === '10111010000' || s === '00001011101') p += 40; } }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += m[y][x]; if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) p += 3; }
    return p + 10 * Math.floor(Math.abs(dark * 20 / (n * n) - 10));
  };
  let best = 0, least = Infinity; for (let k = 0; k < 8; k++) { flip(k); format(k); const p = penalty(); if (p < least) { least = p; best = k; } flip(k); }
  flip(best); format(best); return m;
}

/* ---------- шрифт ---------- */
// Читает TTF (cmap формата 4), считает ширины и собирает файл из одних использованных букв.
// Номер в тексте получает каждый знак, даже если буквы нет в шрифте: тогда рисуется пустой квадрат, но копируется верный текст
function face(ttf) {
  ttf = new Uint8Array(ttf); // копия: у Buffer из Node slice() отдаёт ту же память
  const d = new DataView(ttf.buffer, ttf.byteOffset, ttf.byteLength), T = {};
  for (let i = 0; i < d.getUint16(4); i++) { const p = 12 + 16 * i; T[String.fromCharCode(...ttf.subarray(p, p + 4))] = [d.getUint32(p + 8), d.getUint32(p + 12)]; }
  const u16 = (t, p) => d.getUint16(T[t][0] + p), i16 = (t, p) => d.getInt16(T[t][0] + p), em = u16('head', 18), long = i16('head', 50), nh = u16('hhea', 34);
  let sub = 0; for (let i = 0; i < u16('cmap', 2); i++) { const p = T.cmap[0] + 4 + 8 * i; if (d.getUint16(p) === 3 && d.getUint16(p + 2) === 1) sub = T.cmap[0] + d.getUint32(p + 4); }
  const n = d.getUint16(sub + 6) / 2;
  const gid = ch => { for (let i = 0; i < n; i++) if (d.getUint16(sub + 14 + 2 * i) >= ch) { const s = d.getUint16(sub + 16 + 2 * n + 2 * i), delta = d.getUint16(sub + 16 + 4 * n + 2 * i), ro = sub + 16 + 6 * n + 2 * i, r = d.getUint16(ro); if (s > ch) return 0; if (!r) return ch + delta & 0xffff; const g = d.getUint16(ro + r + 2 * (ch - s)); return g && g + delta & 0xffff; } return 0; };
  const loca = g => T.glyf[0] + (long ? d.getUint32(T.loca[0] + 4 * g) : 2 * d.getUint16(T.loca[0] + 2 * g)), glyph = g => ttf.slice(loca(g), loca(g + 1)), adv = g => u16('hmtx', 4 * Math.min(g, nh - 1));
  const used = new Map(), gids = [0], code = ch => { if (!used.has(ch)) { used.set(ch, gids.length); gids.push(ch > 0xffff ? 0 : gid(ch)); } return used.get(ch); };
  const k = 1000 / em, width = (s, size) => { let w = 0; for (const c of s) w += adv(gids[code(c.codePointAt(0))]); return w / em * size; };
  const hex = s => { let r = ''; for (const c of s) r += code(c.codePointAt(0)).toString(16).padStart(4, '0'); return r; };
  const build = () => {
    const list = gids.slice(), glyphs = [];
    for (let i = 0; i < list.length; i++) { // составные буквы (й, ё) тянут за собой части
      const b = glyph(list[i]), v = new DataView(b.buffer); glyphs.push(b); if (!b.length || v.getInt16(0) >= 0) continue;
      for (let p = 10, f = 0x20; f & 0x20; p += 4 + (f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 0x40 ? 4 : f & 0x80 ? 8 : 0)) { f = v.getUint16(p); v.setUint16(p + 2, list.push(v.getUint16(p + 2)) - 1); }
    }
    const raw = t => ttf.slice(T[t][0], T[t][0] + T[t][1]), edit = (t, w) => { const b = raw(t), v = new DataView(b.buffer); for (const [p, x] of w) v.setUint16(p, x); return b; };
    const loc = new DataView(new ArrayBuffer(4 * list.length + 4)), hm = new DataView(new ArrayBuffer(4 * list.length)); let at = 0;
    const glyf = join(glyphs.flatMap((b, i) => { loc.setUint32(4 * i, at); const pad = -b.length & 3; at += b.length + pad; return [b, new Uint8Array(pad)]; })); loc.setUint32(4 * list.length, at);
    list.forEach((g, i) => { hm.setUint16(4 * i, adv(g)); hm.setInt16(4 * i + 2, g < nh ? i16('hmtx', 4 * g + 2) : i16('hmtx', 4 * nh + 2 * (g - nh))); });
    const tabs = Object.entries({ glyf, head: edit('head', [[50, 1]]), hhea: edit('hhea', [[34, list.length]]), hmtx: new Uint8Array(hm.buffer), loca: new Uint8Array(loc.buffer), maxp: edit('maxp', [[4, list.length]]), ...Object.fromEntries(['cvt ', 'fpgm', 'prep'].filter(t => T[t]).map(t => [t, raw(t)])) }).sort((a, b) => a[0] < b[0] ? -1 : 1);
    const h = new DataView(new ArrayBuffer(12 + 16 * tabs.length)), pow = 31 - Math.clz32(tabs.length), body = []; let off = h.byteLength;
    [[4, tabs.length], [6, 16 << pow], [8, pow], [10, 16 * tabs.length - (16 << pow)]].forEach(([p, x]) => h.setUint16(p, x)); h.setUint32(0, 0x10000);
    tabs.forEach(([t, b], i) => {
      const x = new Uint8Array(b.length + 3 & ~3); x.set(b); const v = new DataView(x.buffer); let sum = 0; for (let p = 0; p < x.length; p += 4) sum = sum + v.getUint32(p) >>> 0;
      [...t].forEach((c, j) => h.setUint8(12 + 16 * i + j, c.charCodeAt(0))); [sum, off, b.length].forEach((y, j) => h.setUint32(16 + 16 * i + 4 * j, y)); off += x.length; body.push(x);
    });
    return join([new Uint8Array(h.buffer), ...body]);
  };
  // Таблица «номер -> знак»: по ней PDF ищет и копирует текст
  const unicode = () => {
    const h4 = x => x.toString(16).padStart(4, '0'), l = [...used].map(([ch, c]) => `<${h4(c)}> <${[...String.fromCodePoint(ch)].join('').split('').map(x => h4(x.charCodeAt(0))).join('')}>`), out = [];
    for (let i = 0; i < l.length; i += 100) out.push(`${Math.min(100, l.length - i)} beginbfchar\n${l.slice(i, i + 100).join('\n')}\nendbfchar`);
    return `/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def /CMapType 2 def\n1 begincodespacerange <0000> <ffff> endcodespacerange\n${out.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`;
  };
  return { width, hex, build, unicode, widths: () => gids.map(g => Math.round(adv(g) * k)).join(' '), box: [36, 38, 40, 42].map(p => Math.round(i16('head', p) * k)).join(' '), up: Math.round(i16('hhea', 4) * k), down: Math.round(i16('hhea', 6) * k) };
}

/* ---------- PDF ---------- */
function makeInvoice({ seller: s, buyer, order, number, date, font, fontBold, deflate }) {
  const need = missing(s); if (need.length) throw new Error('Не хватает реквизитов продавца: ' + need.map(x => x[1]).join(', '));
  if (!order.items.length || order.items.some(i => i.price == null)) throw new Error('В счёте не у всех товаров есть цена');
  const total = order.items.reduce((a, i) => a + i.price * i.qty, 0), vat = vatOf(total, s.vat);
  if (!Number.isSafeInteger(total)) throw new Error('Слишком большая сумма счёта');
  const purpose = `Оплата по счёту № ${number} от ${day(date)}, заказ ${order.number}. ${vat === null ? 'Без НДС' : `В том числе НДС ${s.vat} % ${money(vat).replace(/ /g, '')} руб.`}`;
  const F = { r: face(font), b: face(fontBold) }, W = 595.28, H = 841.89, L = 40, R = W - 40, BOTTOM = 48, pages = []; let ops, y;
  const num = x => +x.toFixed(2), page = () => { pages.push(ops = []); y = H - 40; };
  const text = (x, y, t, { f = 'r', size = 9, right = false, gray = 0 } = {}) => { t = String(t); if (!t) return; const w = right ? F[f].width(t, size) : 0; ops.push(`BT /${f} ${size} Tf ${gray} g ${num(x - w)} ${num(y)} Td <${F[f].hex(t)}> Tj ET`); };
  const line = (x1, y1, x2, y2, w = .6) => ops.push(`${w} w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`);
  const box = (x, y, w, h) => ops.push(`.6 w ${num(x)} ${num(y)} ${num(w)} ${num(h)} re S`);
  const wrap = (t, w, size = 9, f = 'r') => {
    const out = []; let cur = '';
    for (let word of String(t ?? '').split(/\s+/).filter(Boolean)) {
      if (cur && F[f].width(cur + ' ' + word, size) <= w) { cur += ' ' + word; continue; }
      if (cur) { out.push(cur); cur = ''; }
      while (F[f].width(word, size) > w) { let n = 1; const c = [...word]; while (n < c.length && F[f].width(c.slice(0, n + 1).join(''), size) <= w) n++; out.push(c.slice(0, n).join('')); word = c.slice(n).join(''); if (!word) break; }
      cur = word;
    }
    if (cur) out.push(cur); return out.length ? out : [''];
  };
  // Блок строк; возвращает высоту
  const lines = (x, top, list, o = {}) => { const size = o.size || 9, lh = size * 1.25; list.forEach((t, i) => text(x, top - size - i * lh, t, o)); return list.length * lh; };

  page();
  /* Банк и QR */
  const code = qr(payment(s, total, purpose)), q = 1.2, quiet = 4 * q, side = code.length * q, bankW = R - L - side - 2 * quiet - 8, half = bankW * .58, pad = 4;
  const x1 = L, x2 = L + half, x3 = x2 + 44, top = y, w1 = half - 2 * pad, w3 = L + bankW - x3 - 2 * pad;
  const cell = (list, note) => list.length * 11.25 + (note ? 10 : 0) + 7;
  const bank = wrap(s.bank, w1), who = wrap(s.name, w1), acc = wrap(s.account, w3), corr = wrap(s.corr_account, w3);
  const h1 = Math.max(cell(bank, 1), 18 + corr.length * 11.25 + 7), hi = 18, h2 = Math.max(cell(who, 1), acc.length * 11.25 + 7);
  box(x1, top - h1 - hi - h2, bankW, h1 + hi + h2); line(x1, top - h1, L + bankW, top - h1); line(x1, top - h1 - hi, x2, top - h1 - hi); line(x2, top, x2, top - h1 - hi - h2); line(x3, top, x3, top - h1 - hi - h2); line(x2, top - 18, x3, top - 18);
  lines(x1 + pad, top - 3, bank); text(x1 + pad, top - h1 + 4, 'Банк получателя', { size: 7, gray: .35 });
  text(x2 + pad, top - 12.5, 'БИК'); text(x3 + pad, top - 12.5, s.bik); text(x2 + pad, top - 30, 'Сч. №'); lines(x3 + pad, top - 21, corr);
  const t2 = top - h1; text(x1 + pad, t2 - 12.5, `ИНН ${s.inn}`); if (s.kpp && s.inn.length === 10) { line(x1 + half / 2, t2, x1 + half / 2, t2 - hi); text(x1 + half / 2 + pad, t2 - 12.5, `КПП ${s.kpp}`); }
  text(x2 + pad, t2 - 12.5, 'Сч. №'); lines(x3 + pad, t2 - 3.5, acc); lines(x1 + pad, t2 - hi - 3, who); text(x1 + pad, t2 - hi - h2 + 4, 'Получатель', { size: 7, gray: .35 });
  const qx = R - side - quiet, qy = top - quiet; ops.push('0 g');
  code.forEach((r, i) => { for (let a = 0; a < r.length; a++) if (r[a]) { let b = a; while (r[b + 1]) b++; ops.push(`${num(qx + a * q)} ${num(qy - (i + 1) * q)} ${num((b - a + 1) * q)} ${q} re f`); a = b; } });
  text(qx, qy - side - 10, 'QR для оплаты в банке', { size: 7, gray: .35 });
  y = Math.min(top - h1 - hi - h2, qy - side - 14) - 22;

  /* Заголовок и стороны */
  const title = wrap(`Счёт на оплату № ${number} от ${longDay(date)}`, R - L, 15, 'b'); y -= lines(L, y, title, { f: 'b', size: 15 }) + 4; line(L, y, R, y, 1.4); y -= 8;
  const party = (label, t) => { const l = wrap(t, R - L - 76, 9, 'b'); text(L, y - 9, label); const h = lines(L + 76, y, l, { f: 'b' }); y -= h + 6; };
  const full = (p, address) => [p.name, `ИНН ${p.inn}`, p.kpp && p.inn.length === 10 && `КПП ${p.kpp}`, address].filter(Boolean).join(', ');
  party('Поставщик:', full(s, s.address)); party('Покупатель:', full(buyer, buyer.legal_address)); party('Основание:', `Заказ ${order.number}`); y -= 4;

  /* Товары */
  const C = [['№', 24], ['Артикул', 78], ['Товар', 0], ['Кол-во', 46], ['Ед.', 28], ['Цена, руб.', 72], ['Сумма, руб.', 80]]; C[2][1] = R - L - C.reduce((a, c) => a + c[1], 0);
  const X = C.reduce((a, c) => [...a, a.at(-1) + c[1]], [L]), rightCol = i => i === 0 || i === 3 || i > 4; let start;
  const head = () => { start = y; C.forEach(([t], i) => text(rightCol(i) ? X[i + 1] - 4 : X[i] + 4, y - 12, t, { f: 'b', size: 8.5, right: rightCol(i) })); y -= 18; line(L, y, R, y); };
  const close = () => { line(L, start, R, start, 1); line(L, y, R, y, 1); X.forEach(x => line(x, start, x, y)); };
  head();
  order.items.forEach((it, i) => {
    const cells = [String(i + 1), it.sku, it.name, money(it.qty * 100).slice(0, -3), 'шт.', money(it.price), money(it.price * it.qty)].map((t, k) => wrap(t, C[k][1] - 7, 8.5)), h = Math.max(...cells.map(c => c.length)) * 8.5 * 1.25 + 6;
    if (y - h < BOTTOM) { close(); page(); head(); }
    cells.forEach((c, k) => rightCol(k) ? c.forEach((t, j) => text(X[k + 1] - 4, y - 3 - 8.5 - j * 8.5 * 1.25, t, { size: 8.5, right: true })) : lines(X[k] + 4, y - 3, c, { size: 8.5 }));
    y -= h; line(L, y, R, y, .3);
  });
  close();

  /* Итоги, сроки, подписи: не разрываем */
  const inWords = wrap(words(total), R - L, 10, 'b'), why = wrap(`Назначение платежа: ${purpose}`, R - L), due = +s.payment_days ? `Оплатить до ${day(addDays(date, +s.payment_days))} включительно.` : '';
  const signs = [[s.inn.length === 12 ? 'Предприниматель' : 'Руководитель', s.director], ...(s.accountant ? [['Главный бухгалтер', s.accountant]] : [])].map(([role, n]) => [role, wrap(n || '', 190)]);
  const height = 3 * 15 + 34 + inWords.length * 12.5 + why.length * 11.25 + (due ? 16 : 0) + 30 + signs.reduce((a, [, n]) => a + 28 + n.length * 11.25, 0);
  if (y - height < BOTTOM) page();
  y -= 14; const sum = (t, v, f = 'b') => { text(X[6] - 4, y - 4, t, { f, right: true }); text(R - 4, y - 4, v, { f, right: true }); y -= 15; };
  sum('Итого:', money(total), 'r'); if (vat === null) sum('Без НДС', '—', 'r'); else sum(`В том числе НДС ${s.vat} %:`, money(vat), 'r'); sum('Всего к оплате:', money(total));
  y -= 6; text(L, y - 9, `Всего наименований ${order.items.length}, на сумму ${money(total)} руб.`); y -= 14; y -= lines(L, y, inWords, { f: 'b', size: 10 }) + 6;
  y -= lines(L, y, why) + 5; if (due) { text(L, y - 9, due, { f: 'b' }); y -= 16; }
  y -= 4; line(L, y, R, y, 1.4); y -= 26;
  for (const [role, n] of signs) { text(L, y, role, { f: 'b' }); line(L + 108, y - 2, L + 290, y - 2); text(L + 108, y - 10, 'подпись', { size: 6.5, gray: .35 }); lines(L + 304, y + 9, n); y -= 28 + (n.length - 1) * 11.25; }
  pages.forEach((p, i) => { ops = p; text(R, 26, `Счёт № ${number}, страница ${i + 1} из ${pages.length}`, { size: 7, right: true, gray: .35 }); });

  /* Сборка файла */
  const objs = [], add = b => objs.push(b), stream = (dict, body) => { const z = deflate ? new Uint8Array(deflate(body)) : body; return join([latin(`<< ${dict}${deflate ? ' /Filter /FlateDecode' : ''} /Length ${z.length} >>\nstream\n`), z, latin('\nendstream')]); };
  const u = t => '<feff' + t.split('').map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '>';
  const fonts = Object.entries(F).map(([k, f], i) => {
    const file = f.build(), base = `/DTINV${'AB'[i]}+DuoTECInvoice-${i ? 'Bold' : 'Regular'}`, ff = add(stream(`/Length1 ${file.length}`, file)), un = add(stream('', latin(f.unicode())));
    const ds = add(latin(`<< /Type /FontDescriptor /FontName ${base} /Flags 32 /FontBBox [${f.box}] /ItalicAngle 0 /Ascent ${f.up} /Descent ${f.down} /CapHeight 729 /StemV ${i ? 140 : 80} /FontFile2 ${ff} 0 R >>`));
    const cid = add(latin(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont ${base} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /CIDToGIDMap /Identity /FontDescriptor ${ds} 0 R /W [0 [${f.widths()}]] >>`));
    return `/${k} ${add(latin(`<< /Type /Font /Subtype /Type0 /BaseFont ${base} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${un} 0 R >>`))} 0 R`;
  });
  const tree = objs.length + 2 * pages.length + 1;
  const kids = pages.map(p => { const c = add(stream('', latin(p.join('\n')))); return add(latin(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << ${fonts.join(' ')} >> >> /Contents ${c} 0 R >>`)); });
  add(latin(`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => k + ' 0 R').join(' ')}] >>`));
  const root = add(latin(`<< /Type /Catalog /Pages ${tree} 0 R /Lang (ru-RU) /ViewerPreferences << /DisplayDocTitle true >> >>`)), info = add(latin(`<< /Title ${u(`Счёт № ${number} от ${day(date)}`)} /Author ${u(s.name)} >>`));
  const parts = [latin('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')], offs = []; let at = parts[0].length;
  objs.forEach((b, i) => { offs.push(at); const x = join([latin(`${i + 1} 0 obj\n`), b, latin('\nendobj\n')]); parts.push(x); at += x.length; });
  parts.push(latin(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${at}\n%%EOF\n`));
  return join(parts);
}
return { makeInvoice, missing, words, vatOf, payment, qr, VAT };
})();
