/* Логика таблицы «Характеристики» без DOM: выделение, буфер обмена, заполнение, черновики, отмена, разница. Экран: manager-table.js, проверка: tools/test/grid.test.mjs.
   Ключ ячейки: «id карточки:строка», строка это номер параметра или поле карточки (name, series, status, replacement) */
(root => {
const clamp = (x, n) => Math.max(0, Math.min(n - 1, x));

/* ---------- значения ---------- */
// Как clean в server/cards.mjs: переносы строк становятся пробелами. Прочерк и пустая ячейка одно и то же
const clean = s => { s = String(s ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029\ue000-\uf8ff]+/g, ' ').trim(); return /^[—–-]$/.test(s) ? '' : s; };
const filled = v => !!v && !/^н\/д$/i.test(v), percent = l => l.length ? Math.round(l.filter(filled).length / l.length * 100) : 100, differs = l => new Set(l).size > 1;
const fold = s => String(s).toLowerCase().replaceAll('ё', 'е'), words = q => fold(q).split(/\s+/).filter(Boolean), match = (q, ...t) => { const x = fold(t.join('\n')); return words(q).every(w => x.includes(w)); };
// Замена в ячейке: null, если искомого нет. $ в новом тексте остаётся знаком $
const swap = (v, find, to, { exact, whole } = {}) => {
  if (!find) return null; const a = exact ? v : fold(v), b = exact ? find : fold(find); if (whole) return a === b ? to : null;
  let r = '', i = 0, k = a.indexOf(b); if (k < 0) return null;
  for (; k >= 0; k = a.indexOf(b, i)) { r += v.slice(i, k) + to; i = k + b.length; }
  return r + v.slice(i);
};
// Что поменялось внутри текста, по словам: [общее начало, было, стало, общий конец]
const split = (a, b) => {
  const x = a.match(/\s+|\S+/g) || [], y = b.match(/\s+|\S+/g) || [], n = Math.min(x.length, y.length); let i = 0, j = 0;
  while (i < n && x[i] === y[i]) i++; while (j < n - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  return [x.slice(0, i), x.slice(i, x.length - j), y.slice(i, y.length - j), x.slice(x.length - j)].map(l => l.join(''));
};

/* ---------- буфер обмена: TSV, каким его пишут Excel и Google Таблицы ---------- */
const quoted = (t, i) => { let v = ''; for (let k = i + 1; k < t.length; k++) { if (t[k] !== '"') v += t[k]; else if (t[k + 1] === '"') { v += '"'; k++; } else return k + 1 === t.length || t[k + 1] === '\t' || t[k + 1] === '\n' ? { v, end: k + 1 } : null; } return null; };
const parse = text => {
  const t = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), rows = [[]]; let i = 0;
  for (;;) {
    const q = t[i] === '"' && quoted(t, i); let v; if (q) { v = q.v; i = q.end; } else { let e = i; while (e < t.length && t[e] !== '\t' && t[e] !== '\n') e++; v = t.slice(i, e); i = e; }
    rows.at(-1).push(v); if (i >= t.length) return rows;
    if (t[i++] === '\n') { if (i >= t.length) return rows; rows.push([]); } // последний перенос строки не новая строка
  }
};
const build = rows => { const t = rows.map(r => r.map(v => /[\t\r\n]|^"/.test(v) ? `"${v.replaceAll('"', '""')}"` : v).join('\t')).join('\n'); return rows.length > 1 && t.endsWith('\n') ? t + '\n' : t; }; // пустая последняя строка тоже строка

/* ---------- выделение: { r, c }, прямоугольник { r0, c0, r1, c1 } ---------- */
const rect = (a, b) => ({ r0: Math.min(a.r, b.r), c0: Math.min(a.c, b.c), r1: Math.max(a.r, b.r), c1: Math.max(a.c, b.c) });
const has = (x, r, c) => r >= x.r0 && r <= x.r1 && c >= x.c0 && c <= x.c1, size = x => (x.r1 - x.r0 + 1) * (x.c1 - x.c0 + 1);
const each = (x, f) => { for (let r = x.r0; r <= x.r1; r++) for (let c = x.c0; c <= x.c1; c++) f(r, c); };
const move = (p, dr, dc, nR, nC) => ({ r: clamp(p.r + dr, nR), c: clamp(p.c + dc, nC) });
// Ctrl+стрелка: до края заполненного куска или до следующего заполненного
const edge = (p, dr, dc, full, nR, nC) => {
  const ok = q => q.r >= 0 && q.c >= 0 && q.r < nR && q.c < nC, next = q => ({ r: q.r + dr, c: q.c + dc }); let q = next(p); if (!ok(q)) return p;
  if (full(p.r, p.c) && full(q.r, q.c)) { while (ok(next(q)) && full(next(q).r, next(q).c)) q = next(q); return q; }
  while (!full(q.r, q.c) && ok(next(q))) q = next(q); return q;
};
// Enter и Tab: по кругу внутри выделения; round = false: за последней ячейкой null
const next = (p, x, down, back, round) => {
  const h = x.r1 - x.r0 + 1, w = x.c1 - x.c0 + 1, n = h * w; let i = down ? (p.c - x.c0) * h + p.r - x.r0 : (p.r - x.r0) * w + p.c - x.c0;
  i += back ? -1 : 1; if (i < 0 || i >= n) { if (!round) return null; i = (i + n) % n; }
  return down ? { r: x.r0 + i % h, c: x.c0 + Math.floor(i / h) } : { r: x.r0 + Math.floor(i / w), c: x.c0 + i % w };
};
// Куда лягут вставленные строки. Одна ячейка или кусок, кратный выделению, размножается; лишнее за краем считаем в cut
const place = (x, data, nR, nC) => {
  const h = data.length, w = Math.max(...data.map(r => r.length)), sh = x.r1 - x.r0 + 1, sw = x.c1 - x.c0 + 1, tile = sh % h === 0 && sw % w === 0, H = tile ? sh : h, W = tile ? sw : w, cells = []; let cut = 0;
  for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) { const v = data[i % h][j % w], r = x.r0 + i, c = x.c0 + j; if (v === undefined) continue; if (r < nR && c < nC) cells.push([r, c, v]); else cut++; }
  return { cells, cut, rect: { r0: x.r0, c0: x.c0, r1: Math.min(nR, x.r0 + H) - 1, c1: Math.min(nC, x.c0 + W) - 1 } };
};
// Заполнение: [строка, столбец, откуда строка, откуда столбец] для ячеек to вне from
const fill = (from, to) => { const h = from.r1 - from.r0 + 1, w = from.c1 - from.c0 + 1, mod = (a, n) => (a % n + n) % n, l = []; each(to, (r, c) => { if (!has(from, r, c)) l.push([r, c, from.r0 + mod(r - from.r0, h), from.c0 + mod(c - from.c0, w)]); }); return l; };
// Маркер заполнения тянет только по одной оси, той, где ушли дальше
const stretch = (x, p) => { const dr = p.r < x.r0 ? p.r - x.r0 : Math.max(0, p.r - x.r1), dc = p.c < x.c0 ? p.c - x.c0 : Math.max(0, p.c - x.c1); return Math.abs(dr) >= Math.abs(dc) ? { ...x, r0: Math.min(x.r0, p.r), r1: Math.max(x.r1, p.r) } : { ...x, c0: Math.min(x.c0, p.c), c1: Math.max(x.c1, p.c) }; };

/* ---------- черновики: { ключ: { v: моё, b: что было на сервере, c?: { v: что там теперь, by, at } } } ---------- */
const key = (id, row) => `${id}:${row}`, unkey = k => { const i = k.indexOf(':'); return [k.slice(0, i), k.slice(i + 1)]; };
const set = (d, k, v, cur) => { const o = d[k]; if (o?.c ? v === o.c.v : v === (o ? o.b : cur)) delete d[k]; else d[k] = { ...o, v, b: o ? o.b : cur }; };
// Пришли свежие карточки. Правка поверх той же основы живёт дальше, иначе это расхождение. curOf вернёт undefined, если ячейки нет: такой черновик не трогаем
const rebase = (d, curOf) => {
  const touched = [];
  for (const [k, o] of Object.entries(d)) { const cur = curOf(k); if (cur === undefined || cur === o.b && !o.c || cur === o.c?.v && cur !== o.v) continue; touched.push(k); if (cur === o.v) delete d[k]; else if (cur === o.b) delete o.c; else o.c = { v: cur }; }
  return touched;
};
// Разрешить расхождение: моё остаётся правкой уже поверх чужого
const settle = (d, k, mine) => { const o = d[k]; if (!o?.c) return; if (mine) d[k] = { v: o.v, b: o.c.v }; else delete d[k]; };
const total = d => { const l = Object.keys(d); return { n: l.length, m: new Set(l.map(k => unkey(k)[0])).size }; };
// Тело PATCH /admin/cards
const patch = (d, byId) => {
  const m = new Map();
  for (const [k, { v }] of Object.entries(d)) { const [id, row] = unkey(k), c = byId(id); if (!c) continue; if (!m.has(id)) m.set(id, { id, rev: c.rev }); const x = m.get(id); if (/^\d+$/.test(row)) (x.cells ??= {})[row] = v || '—'; else x[row] = row === 'replacement' ? v || null : v; }
  return [...m.values()];
};

/* ---------- отмена и повтор. Шаг: [[ключ, было, стало], …]. Помним значения, а не черновики, поэтому отменить можно и сохранённое ---------- */
const history = (max = 200) => {
  const back = [], fwd = [];
  return { push(op) { if (!op.length) return; back.push(op); if (back.length > max) back.shift(); fwd.length = 0; }, undo() { const op = back.pop(); if (op) fwd.push(op); return op?.map(([k, a]) => [k, a]).reverse(); }, redo() { const op = fwd.pop(); if (op) back.push(op); return op?.map(([k, , b]) => [k, b]); }, get can() { return [back.length > 0, fwd.length > 0]; } };
};

// Очевидные ошибки видны до отправки, остальное проверяет сервер. val(карточка, строка) с учётом черновиков
const check = (d, { byId, val, name, all }) => {
  const e = {}, by = (id, row, t) => { e[key(id, row)] ??= t; };
  for (const [k, { v }] of Object.entries(d)) {
    const [id, row] = unkey(k), c = byId(id); if (!c) continue;
    if (v.length > (/^\d+$/.test(row) ? 300 : 60)) by(id, row, `Слишком длинно: ${v.length} знаков`);
    if (row === '1' && !v) by(id, row, `Заполните: этот текст стоит под названием на сайте`);
    if (row === 'name') { if (!v) by(id, row, 'Укажите название'); else if (all.some(x => x.id !== id && x.kind === c.kind && fold(val(x, 'name')) === fold(v))) by(id, row, 'Такое название уже есть'); }
    if (row === 'series' && !/^[A-Z][A-Z0-9]{0,2}$/i.test(v)) by(id, row, 'Латинская буква, можно с цифрой, например M или C4');
    if (row !== 'status' && row !== 'replacement') continue;
    const s = val(c, 'status'), r = val(c, 'replacement'), x = r && byId(r);
    if (!['active', 'support', 'archive'].includes(s)) by(id, 'status', 'Выберите статус из списка');
    else if (s !== 'active') {
      if (r ? !x || x.kind !== c.kind || x.id === id || val(x, 'status') !== 'active' : c.kind === 'dtm') by(id, 'replacement', 'Выберите актуальную модель на замену');
      const used = all.filter(y => y.id !== id && val(y, 'replacement') === id && val(y, 'status') !== 'active'); if (used.length) by(id, 'status', `Её советуют вместо: ${used.map(y => name(y)).join(', ')}. Выберите там другую замену`);
    }
  }
  return e;
};

/* ---------- описание и время ---------- */
// Описание карточки: пустая строка делит абзацы, строки с «- » список. [{ p: [строки] } | { ul: [строки] }]
const blocks = t => { const out = []; let cur = null; for (const s of String(t ?? '').replace(/\r\n?/g, '\n').split('\n').map(x => x.trim())) { const li = /^- +(.+)/.exec(s), k = li ? 'ul' : 'p'; if (!s) { cur = null; continue; } if (!cur?.[k]) out.push(cur = { [k]: [] }); cur[k].push(li ? li[1] : s); } return out; };
// Поле datetime-local показывает московское время, на сервере UTC
const msk = iso => iso ? new Date(+new Date(iso) + 108e5).toISOString().slice(0, 16) : '', utc = s => s ? new Date(s + ':00+03:00').toISOString() : null;

root.DTGrid = { blocks, msk, utc, clean, filled, percent, differs, words, fold, match, swap, split, parse, build, rect, has, size, each, move, edge, next, place, fill, stretch, key, unkey, set, rebase, settle, total, patch, history, check };
})(globalThis);
