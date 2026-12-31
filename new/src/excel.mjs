// Excel по шаблону владельца: чтение и запись .xlsx, выгрузка карточек, разбор загруженной книги. Один код для сервера и для демо в браузере.
// Правится здесь: tools/build.mjs кладёт его в server/excel.mjs и assets/excel.js. Сжатие, crc32 и память под файл (alloc) дают
// server/xlsx.mjs и src/shop-demo.js; inflate(кусок, предел) возвращает null, если распакованное больше предела.
// Умеет ровно то, что нужно шаблону DuoTEC: прочитать значения, заменить содержимое листов и сохранить оформление. Формулы не выполняет, только замечает
export const excel = ({ inflate, deflate, crc32, alloc }) => {
class XlsxError extends Error {}
const no = m => { throw new XlsxError(m); };
const MAX = { files: 300, part: 8 << 20, rows: 300, cols: 200, text: 32767 }; // text: предел ячейки в самом Excel
const BROKEN = 'Файл повреждён. Откройте его в Excel и сохраните заново';

const utf = new TextDecoder('utf-8', { ignoreBOM: true }), str8 = b => utf.decode(b), bytes = s => new TextEncoder().encode(s);

/* ---------- ZIP ---------- */
const view = b => { const d = new DataView(b.buffer, b.byteOffset, b.byteLength); return { u16: p => d.getUint16(p, true), u32: p => d.getUint32(p, true), w16: (v, p) => d.setUint16(p, v, true), w32: (v, p) => d.setUint32(p, v, true) }; };
function unzip(buf) {
  const { u16, u32 } = view(buf);
  if (buf.length > 3 && u32(0) === 0xe011cfd0) no('Это старый формат .xls или файл с паролем. Сохраните его как «Книга Excel (.xlsx)» без пароля');
  if (buf.length < 22 || u32(0) !== 0x04034b50) no('Это не файл Excel. Нужен .xlsx');
  let e = buf.length - 22; while (e >= 0 && e > buf.length - 65600 && u32(e) !== 0x06054b50) e--;
  if (e < 0 || u32(e) !== 0x06054b50) no(BROKEN);
  const n = u16(e + 10), files = new Map(); let p = u32(e + 16);
  if (n > MAX.files) no('В файле слишком много частей. Загрузите книгу по шаблону');
  try {
    for (let i = 0; i < n; i++) {
      if (u32(p) !== 0x02014b50) no(BROKEN);
      const nl = u16(p + 28), at = u32(p + 42);
      files.set(str8(buf.subarray(p + 46, p + 46 + nl)), { flags: u16(p + 8), how: u16(p + 10), crc: u32(p + 16), len: u32(p + 20), size: u32(p + 24), at });
      p += 46 + nl + u16(p + 30) + u16(p + 32);
    }
  } catch (x) { throw x instanceof XlsxError ? x : new XlsxError(BROKEN); }
  // Распаковываем только то, что читаем, и не больше предела: размер в заголовке может врать
  const packed = f => { const s = f.at + 30 + u16(f.at + 26) + u16(f.at + 28); return buf.subarray(s, s + f.len); };
  return {
    names: [...files.keys()],
    has: k => files.has(k),
    // Сжатые куски: браузер распаковывает их заранее, там это можно сделать только с ожиданием
    packed: () => [...files.values()].flatMap(f => { try { return f.how === 8 && !(f.flags & 1) && f.size <= MAX.part ? [packed(f)] : []; } catch { return []; } }),
    get(k) {
      const f = files.get(k); if (!f) no(BROKEN);
      if (f.flags & 1) no('Файл защищён паролем. Сохраните его без пароля');
      if (f.size > MAX.part) no('Файл слишком большой. Загрузите книгу по шаблону');
      let d;
      try {
        d = f.how === 8 ? inflate(packed(f), MAX.part) : f.how === 0 ? packed(f) : no(BROKEN);
      } catch (x) { if (x instanceof XlsxError) throw x; no(BROKEN); }
      if (!d) no('Файл слишком большой. Загрузите книгу по шаблону');
      if (crc32(d) !== f.crc) no(BROKEN);
      return d;
    },
  };
}
function zip(files) {
  const body = [], dir = []; let at = 0;
  const rec = (len, w16, w32) => { const b = new Uint8Array(len), { w16: s, w32: l } = view(b); for (const [p, v] of w16) s(v, p); for (const [p, v] of w32) l(v, p); return b; };
  for (const [name, data] of files) {
    const n = bytes(name), z = deflate(data), crc = crc32(data);
    // 0x21: 1 января 1980. Одинаковые данные дают одинаковый файл
    const h = (sig, len, o, more = [], where = []) => rec(len, [[o, 20], [o + 2, 0x800], [o + 4, 8], [o + 8, 0x21], [o + 22, n.length], ...more], [[0, sig], [o + 10, crc], [o + 14, z.length], [o + 18, data.length], ...where]);
    body.push(h(0x04034b50, 30, 4), n, z); dir.push(h(0x02014b50, 46, 6, [[4, 20]], [[42, at]]), n); at += 30 + n.length + z.length;
  }
  const size = dir.reduce((a, x) => a + x.length, 0), all = [...body, ...dir, rec(22, [[8, files.size], [10, files.size]], [[0, 0x06054b50], [12, size], [16, at]])], out = alloc(at + size + 22);
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

/* ---------- XML ---------- */
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const char = n => n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
const text = s => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, h, w) => d ? char(+d) : h ? char(parseInt(h, 16)) : ENT[w] ?? m);
const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
// Обходит теги за один проход: open(имя, атрибуты, пустой), close(имя), chars(текст). Приставки пространств имён отбрасываем
function walk(src, { open, close = () => {}, chars = () => {} }) {
  for (let i = 0; i < src.length;) {
    const a = src.indexOf('<', i); if (a < 0) break; if (a > i) chars(text(src.slice(i, a)));
    if (src.startsWith('<!--', a)) { i = src.indexOf('-->', a) + 3; if (i < 3) no(BROKEN); continue; }
    if (src.startsWith('<![CDATA[', a)) { const z = src.indexOf(']]>', a); if (z < 0) no(BROKEN); chars(src.slice(a + 9, z)); i = z + 3; continue; }
    if (src.startsWith('<!', a)) no(BROKEN); // DOCTYPE в книге Excel не бывает
    let z = a + 1, q = ''; for (; z < src.length && (q || src[z] !== '>'); z++) if (q ? src[z] === q : src[z] === '"' || src[z] === "'") q = q ? '' : src[z];
    if (z >= src.length) no(BROKEN);
    const t = src.slice(a + 1, z), name = /^[/?]?([^\s/]+)/.exec(t)?.[1].replace(/^.*:/, ''); i = z + 1;
    if (t[0] === '?') continue; if (t[0] === '/') { close(name); continue; }
    const at = {}; for (const m of t.matchAll(/(?<![\w.:-])([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) at[m[1].replace(/^.*:/, '')] = text(m[2] ?? m[3]);
    open(name, at); if (t.endsWith('/')) close(name);
  }
}
// Текст элементов is и si: куски с разным шрифтом склеиваем, подсказки для чтения иероглифов (rPh) пропускаем
const unesc = s => s.replace(/_x([\da-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

/* ---------- книга ---------- */
// Столбцов в Excel не больше трёх букв. Адрес длиннее дал бы бесконечность и зацикливание в colName
const colNo = ref => /^[A-Z]{1,3}\d*$/.test(ref) ? [...ref.replace(/\d.*/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : no(BROKEN);
const colName = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function readBook(buf) {
  const z = unzip(buf), str = k => str8(z.get(k));
  if (!z.has('xl/workbook.xml')) no('Это не книга Excel. Нужен .xlsx по шаблону');
  const rel = {}; walk(str('xl/_rels/workbook.xml.rels'), { open: (n, a) => { if (n === 'Relationship') rel[a.Id] = a.Target.startsWith('/') ? a.Target.slice(1) : 'xl/' + a.Target; } });
  const sheets = []; walk(str('xl/workbook.xml'), { open: (n, a) => { if (n === 'sheet') sheets.push({ name: a.name, path: rel[a.id] }); } });
  let shared, xfs;
  const strings = () => { if (shared) return shared; shared = []; let on = false, ph = false, s = ''; if (z.has('xl/sharedStrings.xml')) walk(str('xl/sharedStrings.xml'), { open: n => { if (n === 'si') s = ''; if (n === 't') on = true; if (n === 'rPh') ph = true; }, chars: t => { if (on && !ph) s += t; }, close: n => { if (n === 't') on = false; if (n === 'rPh') ph = false; if (n === 'si') { if (s.length > MAX.text) no(BROKEN); shared.push(unesc(s)); } } }); return shared; };
  const format = i => {
    if (!xfs) { xfs = []; const own = {}; let on = false; if (z.has('xl/styles.xml')) walk(str('xl/styles.xml'), { open: (n, a) => { if (n === 'numFmt') own[a.numFmtId] = a.formatCode || ''; if (n === 'cellXfs') on = true; if (on && n === 'xf') { const c = (own[a.numFmtId] || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''); xfs.push(DATE.has(+a.numFmtId) || /[dmyhs]/i.test(c.replace(/general/i, '')) ? 'date' : ['9', '10'].includes(a.numFmtId) || c.includes('%') ? 'percent' : ''); } }, close: n => { if (n === 'cellXfs') on = false; } }); }
    return xfs[i] || '';
  };
  const cache = new Map();
  return {
    zip: z, sheets: sheets.map(s => s.name),
    path: name => sheets.find(s => s.name === name).path,
    // Лист: rows[строка][столбец] = { v: текст, s: стиль, ref, bad: 'formula' | 'date' | 'error' }, ht: высоты строк
    sheet(name) {
      if (cache.has(name)) return cache.get(name);
      const rows = [], ht = [], big = () => no(`На листе «${name}» слишком много данных. Загрузите книгу по шаблону`); let r = -1, c = -1, cell = null, on = false, ph = false;
      walk(str(sheets.find(s => s.name === name).path), {
        open(n, a) {
          if (n === 'row') { r = a.r ? a.r - 1 : r + 1; c = -1; if (a.ht && r < MAX.rows) ht[r] = +a.ht; }
          else if (n === 'c') { c = a.r ? colNo(a.r) : c + 1; cell = { v: '', t: a.t || 'n', s: +a.s || 0, ref: colName(c) + (r + 1) }; }
          else if (n === 'f' && cell) cell.bad = 'formula'; else if (n === 'rPh') ph = true; else if ((n === 'v' || n === 't') && cell) on = true;
        },
        chars: t => { if (on && !ph) cell.v += t; },
        close(n) {
          if (n === 'v' || n === 't') on = false; else if (n === 'rPh') ph = false;
          else if (n === 'c' && cell) {
            const x = cell; cell = null;
            if (x.t === 's') x.v = strings()[+x.v] ?? ''; else if (x.t === 'inlineStr' || x.t === 'str') x.v = unesc(x.v); else if (x.t === 'e') x.bad ??= 'error';
            else if (x.t === 'b') x.v = x.v === '1' ? 'Да' : 'Нет'; else if (x.v) { const f = format(x.s), k = Number(x.v); if (f === 'date') x.bad ??= 'date'; x.v = String(+(f === 'percent' ? k * 100 : k).toPrecision(12)).replace('.', ',') + (f === 'percent' ? '%' : ''); }
            delete x.t; if (r >= MAX.rows || c >= MAX.cols) { if (x.v.trim()) big(); return; }
            (rows[r] ??= [])[c] = x;
          }
        },
      });
      const out = { rows: Array.from(rows, x => x || []), ht }; cache.set(name, out); return out;
    },
  };
}

// Правка шаблона: put заменяет данные листа, add добавляет лист с тем же видом. cols: ширины; rows: [{ ht, cells: [{ v, s }] }], число пишется числом
function editBook(buf) {
  const book = readBook(buf), files = new Map(book.zip.names.map(n => [n, book.zip.get(n)])), get = k => str8(files.get(k)), set = (k, s) => files.set(k, bytes(s));
  const fill = (src, { cols, rows }) => {
    const cell = (x, c, r) => !x ? '' : typeof x.v === 'number' ? `<c r="${colName(c)}${r}" s="${x.s}"><v>${x.v}</v></c>` : x.v === '' ? `<c r="${colName(c)}${r}" s="${x.s}"/>` : `<c r="${colName(c)}${r}" s="${x.s}" t="inlineStr"><is><t xml:space="preserve">${xml(x.v)}</t></is></c>`;
    const data = `<sheetData>${rows.map((r, i) => `<row r="${i + 1}" ht="${r.ht}" customHeight="1">${r.cells.map((x, c) => cell(x, c, i + 1)).join('')}</row>`).join('')}</sheetData>`;
    return src.replace(/<dimension [^>]*\/>/, () => `<dimension ref="A1:${colName(cols.length - 1)}${rows.length}"/>`).replace(/<cols>.*?<\/cols>/s, () => `<cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`).replace(/<sheetData>.*?<\/sheetData>|<sheetData\/>/s, () => data);
  };
  const as = new Map();
  return {
    book, files,
    widths: name => { const w = []; walk(get(book.path(name)), { open: (n, a) => { if (n === 'col') for (let i = +a.min; i <= Math.min(+a.max, MAX.cols); i++) w[i - 1] = +a.width; } }); return w; },
    // Копия стиля с форматом «Текстовый»: Excel не превратит «1/2» в дату
    textStyle(i) {
      if (as.has(i)) return as.get(i);
      let n; set('xl/styles.xml', get('xl/styles.xml').replace(/<cellXfs count="\d+">(.*?)<\/cellXfs>/s, (_, x) => { const l = x.match(/<xf\b[^>]*?(?:\/>|>.*?<\/xf>)/gs); n = l.length; const c = l[i].replace(/^<xf\b[^>]*?(?=\/?>)/, t => t.replace(/ (numFmtId|applyNumberFormat)="\d*"/g, '') + ' numFmtId="49" applyNumberFormat="1"'); return `<cellXfs count="${n + 1}">${x}${c}</cellXfs>`; }));
      as.set(i, n); return n;
    },
    put: (name, d) => set(book.path(name), fill(get(book.path(name)), d)),
    add(name, like, d) {
      const path = 'xl/worksheets/sheet_duotec.xml', main = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
      set(path, fill(str8(book.zip.get(book.path(like))).replace(/ tabSelected="[^"]*"/, ''), d));
      set('[Content_Types].xml', get('[Content_Types].xml').replace('</Types>', () => `<Override PartName="/${path}" ContentType="${main}"/></Types>`));
      set('xl/_rels/workbook.xml.rels', get('xl/_rels/workbook.xml.rels').replace('</Relationships>', () => `<Relationship Id="rIdDuotec" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/${path}"/></Relationships>`));
      set('xl/workbook.xml', get('xl/workbook.xml').replace('</sheets>', w => `<sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" name="${xml(name)}" sheetId="${Math.max(...[...get('xl/workbook.xml').matchAll(/sheetId="(\d+)"/g)].map(m => +m[1])) + 1}" r:id="rIdDuotec"/>${w}`));
    },
    save: () => zip(files),
  };
}

/* ---------- карточки ---------- */
const STATE = { active: 'Актуальная', support: 'На поддержке', archive: 'Снята с производства' }, TEXT = 300; // TEXT: предел значения
const SHEETS = { dtm: '1_Трекеры_DTM', dta: '2_Модули_DTA', places: '3_Карта_покрытия', old: '4_Поддержка_и_архив' };
// Замены в тексте: те же и в том же порядке, что в tools/import_xlsx.py
const FIX = [['подъема', 'подъёма'], ['DuoTec', 'DuoTEC'], ['X-Line', 'X series'], ['защиты и температуры', 'защиты и температура'], ['подъёма кузова, стрелы, угла', 'подъёма кузова и стрелы, угла наклона'], ['Беспроводной контроль топлива без кабеля', 'Контроль уровня топлива по Bluetooth, без кабеля'], ['Высокоточный контроль холодовой цепи', 'Точный контроль температуры в холодовой цепи'], ['Детекция помех GPS/ГЛОНАСС', 'Обнаружение помех GPS / ГЛОНАСС'], ['р/сут', 'раза в сутки'], ['2.4 ГГц', '2,4 ГГц']];
// Служебные символы убираем: сборка сайта прячет в них знаки разметки
const clean = s => FIX.reduce((x, [a, b]) => x.replaceAll(a, b), String(s ?? '').replace(/(?<! ) *[\u0000-\u001f\u007f\u2028\u2029\ue000-\uf8ff]+ */g, ' ').trim());
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya' };
const slug = s => s.toLowerCase().replace(/[а-яё]/g, c => LAT[c] ?? '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const NAME = { dtm: [/^DTM [A-Za-z0-9][A-Za-z0-9 .+-]{0,29}$/, 'Название начинается с «DTM», дальше латинские буквы и цифры, например DTM MT'], dta: [/^(DTA|ДУТ) [A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9 .+-]{0,29}$/, 'Название начинается с «DTA» или «ДУТ», дальше буквы и цифры, например DTA BWS'], special: [/^[^<>&"]{2,80}$/, 'Название от 2 до 80 знаков, без < > & и прямых кавычек'] };
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const head = x => clean(x?.v).split('(')[0].trim();
// template: файл владельца, list(вид): карточки по порядку. Возвращает заполненную книгу, её осталось сохранить: save()
function exportBook(template, list) {
  const t = editBook(template), dtm = list('dtm'), act = dtm.filter(c => c.status === 'active'), old = dtm.filter(c => c.status !== 'active'), title = id => dtm.find(c => c.id === id)?.name;
  // from: первый столбец с моделями. Столбцы шаблона остаются на местах, новые модели встают перед столбцом-примером
  const sheet = (name, from, cards, extra, keep = true) => {
    const g = t.book.sheet(name), w = t.widths(name), H = g.rows[0], cols = [], left = new Set(cards);
    for (let i = from; keep && i < H.length; i++) {
      const n = head(H[i]); if (!n) continue;
      const c = cards.find(c => same(c.name, n) || c.id === slug(n)); if (c && left.delete(c)) cols.push([c, same(c.name, n) ? H[i].v : `${c.name} (${extra(c)})`, w[i]]); else if (!c && (n.includes('/') || n.startsWith('Модуль №'))) cols.push([null, i, w[i]]);
    }
    const at = cols.findIndex(x => !x[0]); cols.splice(at < 0 ? cols.length : at, 0, ...[...left].map(c => [c, `${c.name} (${extra(c)})`, 24]));
    return {
      cols: [...w.slice(0, from), ...cols.map(x => x[2] || 24)],
      rows: g.rows.map((r, y) => {
        const cells = r.slice(0, from).map((x, i) => ({ v: !i && y ? y : x.v, s: x.s }));
        for (const [c, h] of cols) cells.push(!c ? { v: r[h]?.v ?? '', s: r[h]?.s ?? 0 } : y ? { v: c.data[y - 1], s: t.textStyle(r[from].s) } : { v: h, s: H[from].s });
        // высоту строк шаблона увеличиваем, только если текст в неё не помещается
        const lines = Math.max(1, ...cells.slice(from).map((x, i) => Math.ceil(String(x.v).length / (cols[i][2] || 24)))); return { ht: Math.max(g.ht[y] || 24, lines > 2 ? lines * 13.5 : 0), cells };
      }),
    };
  };
  const d1 = sheet(SHEETS.dtm, 3, act, c => c.series + '-серия'), d2 = sheet(SHEETS.dta, 2, list('dta'), c => c.data[0]);
  const d4 = sheet(SHEETS.dtm, 3, old, c => `${c.status === 'archive' ? 'архив' : 'поддержка'}, замена ${title(c.replacement) ?? 'не выбрана'}`, false);
  t.put(SHEETS.dtm, d1); t.put(SHEETS.dta, d2); t.add(SHEETS.old, SHEETS.dtm, d4);
  return t;
}
// Разбор книги: { changes, added, errors, warnings } и что записать в базу
function readImport(buf, { template, list, names }) {
  const rowName = (kind, i) => names[kind][i].name ?? names[kind][i];
  const book = readBook(buf), out = { changes: [], added: [], errors: [], warnings: [] }, todo = [], fresh = [], seen = new Map(), E = m => out.errors.push(m), W = m => out.warnings.push(m);
  const find = n => book.sheets.find(s => same(s.trim(), n)), parts = [['dtm', SHEETS.dtm, 3], ['dtm', SHEETS.old, 3], ['dta', SHEETS.dta, 2]].filter(p => find(p[1]));
  if (!parts.length) throw new XlsxError(`В книге нет листов «${SHEETS.dtm}» и «${SHEETS.dta}». Скачайте шаблон кнопкой выгрузки и заполните его`);
  for (const [kind, sheet, from] of parts) {
    const { rows } = book.sheet(find(sheet)), H = rows[0] || [], tab = `Лист «${sheet}»`, at = new Map(), cards = list(kind), before = out.errors.length;
    if (!clean(H[from - 1]?.v).startsWith('Параметр')) { E(`${tab}: в первой строке нет столбца «Параметр». Не меняйте первые столбцы шаблона`); continue; }
    rows.slice(1).forEach((r, y) => {
      const l = clean(r[from - 1]?.v?.slice(0, TEXT)); if (!l) { if (r.some((x, i) => i >= from && x?.v.trim())) E(`${tab}, строка ${y + 2}: нет названия параметра`); return; }
      const i = names[kind].findIndex((_, i) => rowName(kind, i) === l); if (i < 0) E(`${tab}, строка ${y + 2}: параметра «${l.slice(0, 80)}» нет в стандарте`); else if (at.has(i)) E(`${tab}, строка ${y + 2}: параметр «${l}» повторяется`); else at.set(i, r);
    });
    const lost = names[kind].map((_, i) => i).filter(i => !at.has(i)); if (lost.length) E(`${tab}: нет строк ${lost.slice(0, 5).map(i => `«${rowName(kind, i)}»`).join(', ')}${lost.length > 5 ? ` и ещё ${lost.length - 5}` : ''}`);
    if (out.errors.length > before) continue;
    const width = Math.max(H.length, ...rows.map(r => r.length));
    for (let c = from; c < width; c++) {
      const h = clean(H[c]?.v?.slice(0, TEXT)), name = head({ v: h }), col = `${tab}, столбец ${colName(c)}`, cells = names[kind].map((_, i) => at.get(i)[c]);
      if (H[c]?.bad) { E(`${tab}, ячейка ${H[c].ref}: нужно название модели текстом`); continue; }
      if (!name) { if (cells.some(x => x?.v.trim())) W(`${col}: нет названия модели, столбец пропущен`); continue; }
      if (kind === 'dtm' ? name.includes('/') : name.startsWith('Модуль №')) continue; // примеры в шаблоне
      const key = kind + name.toLowerCase(); if (seen.has(key)) { E(`${col}: «${name}» уже есть, ${seen.get(key)}`); continue; } seen.set(key, `столбец ${colName(c)} листа «${sheet}»`);
      const wrong = cells.map(x => x?.bad ? `${tab}, ячейка ${x.ref}: ${{ formula: 'формула. Вставьте значение текстом', date: 'Excel превратил значение в дату. Задайте ячейке формат «Текстовый» и введите его ещё раз', error: 'ошибка формулы. Вставьте значение текстом' }[x.bad]}` : x?.v.length > TEXT ? `${tab}, ячейка ${x.ref}: текст длиннее ${TEXT} знаков` : '').filter(Boolean);
      if (wrong.length) { wrong.slice(0, 10).forEach(E); continue; }
      const v = cells.map(x => clean(x?.v) || '—'), old = cards.find(x => same(x.name, name)), st = kind === 'dtm' && (v[0] === '—' ? 'active' : /^Актуальн/i.test(v[0]) ? 'active' : /поддержк/i.test(v[0]) ? 'support' : /снят|архив/i.test(v[0]) ? 'archive' : null);
      if (st === null) { E(`${col}, ${name}: статус «${v[0].slice(0, 60)}» непонятен. Нужен «${Object.values(STATE).join('», «')}»`); continue; }
      if (!old) {
        if (st && st !== 'active') E(`${col}: новую модель «${name}» можно добавить только актуальной. Снять её с производства и выбрать замену можно потом в карточке`);
        else if (!NAME[kind][0].test(name)) E(`${col}: «${name.slice(0, 60)}». ${NAME[kind][1]}`); else if (v[1] === '—') E(`${col}, ${name}: заполните «${rowName(kind, 1)}»`);
        else { fresh.push({ kind, name, series: kind === 'dtm' ? /\(([A-Z][A-Z0-9]?)-серия/.exec(h)?.[1] : undefined, values: v }); if (cards.some(x => x.status === 'active')) W(`${name}: такой карточки нет, будет создана новая. Если вы переименовали модель, меняйте название в карточке`); }
        continue;
      }
      if (v[1] === '—') { E(`${col}, ${name}: заполните «${rowName(kind, 1)}»`); continue; }
      const patch = { values: v.map((x, i) => x === clean(old.data[i]) ? old.data[i] : x) };
      if (kind === 'dtm') { patch.values[0] = old.data[0]; if (st !== old.status) { if (old.status === 'active') { E(`${name}: снять модель с производства можно в карточке, там выбирают замену`); continue; } patch.status = st; patch.values[0] = STATE[st]; } }
      const ch = patch.values.flatMap((x, i) => x === old.data[i] ? [] : [{ id: old.id, name: old.name, field: rowName(kind, i), from: old.data[i], to: x }]);
      if (ch.length) { out.changes.push(...ch); todo.push([old.id, patch]); }
    }
  }
  if (!parts.some(p => p[1] === SHEETS.dtm)) W(`Листа «${SHEETS.dtm}» нет, эти модели не менялись`); if (!parts.some(p => p[0] === 'dta')) W(`Листа «${SHEETS.dta}» нет, модули не менялись`);
  if (find(SHEETS.places)) { const g = b => JSON.stringify(b.rows.map(r => Array.from(r, x => clean(x?.v))).filter(r => r.some(Boolean)).map(r => r.join('|').replace(/\|+$/, ''))); if (g(book.sheet(find(SHEETS.places))) !== g(readBook(template()).sheet(SHEETS.places))) W(`Лист «${SHEETS.places}» изменён, но города из Excel не загружаются: для нового города нужны координаты. Передайте список разработчику`); }
  return { out, todo, fresh };
}
// Ответ на загрузку. save(todo, fresh) пишет всё или ничего и отдаёт новые карточки. При dry он делает то же самое и откатывает: так найдутся и занятый артикул, и занятый адрес
function importCards(buf, { dry, fail, save, ...from }) {
  let r; try { r = readImport(buf, from); } catch (e) { if (e instanceof XlsxError) fail(422, e.message); throw e; }
  const { out, todo, fresh } = r;
  if (out.errors.length) { if (dry) return { ...out, added: fresh.map(f => ({ id: slug(f.name), name: f.name, kind: f.kind })) }; fail(422, 'Файл не загружен. Исправьте ошибки и загрузите его ещё раз', out); }
  if (!todo.length && !fresh.length) return out;
  try { return { ...out, added: save(todo, fresh).map(({ id, name, kind }) => ({ id, name, kind })) }; } catch (e) { if (dry && e.status) return { ...out, errors: [e.message] }; throw e; }
}

return { XlsxError, colName, unzip, zip, readBook, editBook, exportBook, importCards, clean, slug, NAME, STATE, TEXT };
};
