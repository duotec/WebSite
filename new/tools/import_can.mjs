// Снимок открытого каталога can.duotec.ru → data/can.json. Запуск: node tools/import_can.mjs [папка с сохранёнными ответами]
// Берём только то, что база показывает без входа: марка, модель, годы, номер программы, список параметров.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), dir = process.argv[2], API = 'https://can.duotec.ru/api.php?action=';
const get = async (q, f) => dir ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : (await fetch(API + q)).json();
const BRAND = { Man: 'MAN', 'New holland': 'New Holland', HIGER: 'Higer', HINO: 'Hino', HAMM: 'Hamm', YUTONG: 'Yutong', URAL: 'Ural', OMODA: 'Omoda', Mercedes: 'Mercedes-Benz' };
const list = await get('vehicles', 'vehicles.json'), codes = [], names = {}, v = [];
let skipped = 0;
for (const x of list) {
  const year = /^(19|20)\d\d/.test(x.year || '') ? x.year : '';
  // пробные записи и машины без параметров на сайт не берём
  if (!x.param_count || /^(aaa|Audio|CAN)$/.test(x.brand) || x.year && /^\d+$/.test(x.year) && !year) { skipped++; continue; }
  const d = await get('vehicle&id=' + x.id, `v/${x.id}.json`), ps = d.parameters || [], info = d.info || x.info || '';
  if (!dir) await new Promise(r => setTimeout(r, 250));
  const cmd = /оманд/.test(info) ? [/ЦЗ/, /багажник/i, /гудок/i, /двигател/i].map((r, i) => r.test(info) ? i : -1).filter(i => i >= 0) : [];
  const idx = ps.filter(p => p.is_readable && !/^(val\d*|load_\d|stn)$/i.test(p.code)).map(p => { names[p.code] = [p.name_ru, p.name_en]; let i = codes.indexOf(p.code); if (i < 0) i = codes.push(p.code) - 1; return i; });
  v.push([BRAND[x.brand] || x.brand, x.model === '-' ? '' : x.model, year.replace(/-(?=\d)/, '–'), +x.can_program, x.param_count, (x.has_schema ? 1 : 0) | (x.has_connections ? 2 : 0) | ((d.buses || []).some(b => b.is_fd) ? 4 : 0), Math.max(1, ...ps.map(p => p.bus_no || 1)), idx, ...(cmd.length ? [cmd] : [])]);
}
v.sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }) || a[1].localeCompare(b[1], 'en', { numeric: true }) || a[2].localeCompare(b[2]));
const date = process.argv[3] || new Date().toISOString().slice(0, 10);
writeFileSync(join(ROOT, 'data/can.json'), JSON.stringify({ date, params: codes.map(c => [c, ...names[c]]), v }).replace(/\],\[(?=")/g, '],\n[') + '\n');
console.log(`Машин: ${v.length}, пропущено: ${skipped}, марок: ${new Set(v.map(x => x[0])).size}, программ: ${new Set(v.map(x => x[3])).size}, параметров: ${codes.length}`);
