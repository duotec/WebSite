// Чтение и запись .xlsx без зависимостей. Умеет ровно то, что нужно шаблону DuoTEC: прочитать значения,
// заменить содержимое листов в файле-шаблоне и сохранить его оформление. Формулы не выполняет, только замечает
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

export class XlsxError extends Error {}
const no = m => { throw new XlsxError(m); };
const MAX = { files: 300, part: 8 << 20, rows: 300, cols: 200, text: 32767 }; // text: предел ячейки в самом Excel
const BROKEN = 'Файл повреждён. Откройте его в Excel и сохраните заново';

/* ---------- ZIP ---------- */
function unzip(buf) {
  if (buf.length > 3 && buf.readUInt32BE(0) === 0xd0cf11e0) no('Это старый формат .xls или файл с паролем. Сохраните его как «Книга Excel (.xlsx)» без пароля');
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) no('Это не файл Excel. Нужен .xlsx');
  let e = buf.length - 22; while (e >= 0 && e > buf.length - 65600 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0 || buf.readUInt32LE(e) !== 0x06054b50) no(BROKEN);
  const n = buf.readUInt16LE(e + 10), files = new Map(); let p = buf.readUInt32LE(e + 16);
  if (n > MAX.files) no('В файле слишком много частей. Загрузите книгу по шаблону');
  try {
    for (let i = 0; i < n; i++) {
      if (buf.readUInt32LE(p) !== 0x02014b50) no(BROKEN);
      const nl = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42);
      files.set(buf.toString('utf8', p + 46, p + 46 + nl), { flags: buf.readUInt16LE(p + 8), how: buf.readUInt16LE(p + 10), crc: buf.readUInt32LE(p + 16), len: buf.readUInt32LE(p + 20), size: buf.readUInt32LE(p + 24), at });
      p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    }
  } catch (x) { throw x instanceof XlsxError ? x : new XlsxError(BROKEN); }
  // Распаковываем только то, что читаем, и не больше предела: размер в заголовке может врать
  return {
    names: [...files.keys()],
    has: k => files.has(k),
    get(k) {
      const f = files.get(k); if (!f) no(BROKEN);
      if (f.flags & 1) no('Файл защищён паролем. Сохраните его без пароля');
      if (f.size > MAX.part) no('Файл слишком большой. Загрузите книгу по шаблону');
      let d;
      try {
        const s = f.at + 30 + buf.readUInt16LE(f.at + 26) + buf.readUInt16LE(f.at + 28), raw = buf.subarray(s, s + f.len);
        d = f.how === 8 ? inflateRawSync(raw, { maxOutputLength: MAX.part }) : f.how === 0 ? raw : no(BROKEN);
      } catch (x) { if (x instanceof XlsxError) throw x; no(x.code === 'ERR_BUFFER_TOO_LARGE' ? 'Файл слишком большой. Загрузите книгу по шаблону' : BROKEN); }
      if (crc32(d) !== f.crc) no(BROKEN);
      return d;
    },
  };
}
export function zip(files) {
  const body = [], dir = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), z = deflateRawSync(data), h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0x21, 8); // 1 января 1980: одинаковые данные дают одинаковый файл
    h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(n.length, 22);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6); c.writeUInt32LE(at, 42);
    body.push(Buffer.from('PK\x03\x04'), h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.size, 8); e.writeUInt16LE(files.size, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...body, d, e]);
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
export const colName = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

export function readBook(buf) {
  const z = unzip(buf), str = k => z.get(k).toString('utf8');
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
export function editBook(buf) {
  const book = readBook(buf), files = new Map(book.zip.names.map(n => [n, book.zip.get(n)])), get = k => files.get(k).toString('utf8'), set = (k, s) => files.set(k, Buffer.from(s));
  const fill = (src, { cols, rows }) => {
    const cell = (x, c, r) => !x ? '' : typeof x.v === 'number' ? `<c r="${colName(c)}${r}" s="${x.s}"><v>${x.v}</v></c>` : x.v === '' ? `<c r="${colName(c)}${r}" s="${x.s}"/>` : `<c r="${colName(c)}${r}" s="${x.s}" t="inlineStr"><is><t xml:space="preserve">${xml(x.v)}</t></is></c>`;
    const data = `<sheetData>${rows.map((r, i) => `<row r="${i + 1}" ht="${r.ht}" customHeight="1">${r.cells.map((x, c) => cell(x, c, i + 1)).join('')}</row>`).join('')}</sheetData>`;
    return src.replace(/<dimension [^>]*\/>/, () => `<dimension ref="A1:${colName(cols.length - 1)}${rows.length}"/>`).replace(/<cols>.*?<\/cols>/s, () => `<cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`).replace(/<sheetData>.*?<\/sheetData>|<sheetData\/>/s, () => data);
  };
  const as = new Map();
  return {
    book,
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
      set(path, fill(book.zip.get(book.path(like)).toString('utf8').replace(/ tabSelected="[^"]*"/, ''), d));
      set('[Content_Types].xml', get('[Content_Types].xml').replace('</Types>', () => `<Override PartName="/${path}" ContentType="${main}"/></Types>`));
      set('xl/_rels/workbook.xml.rels', get('xl/_rels/workbook.xml.rels').replace('</Relationships>', () => `<Relationship Id="rIdDuotec" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/${path}"/></Relationships>`));
      set('xl/workbook.xml', get('xl/workbook.xml').replace('</sheets>', w => `<sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" name="${xml(name)}" sheetId="${Math.max(...[...get('xl/workbook.xml').matchAll(/sheetId="(\d+)"/g)].map(m => +m[1])) + 1}" r:id="rIdDuotec"/>${w}`));
    },
    save: () => zip(files),
  };
}
