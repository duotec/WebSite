// Рисунок техники с приборами для подбора и отраслевых страниц. Основа та же, что в блоке комплектов на главной (src/fleet)
import V, { cabArt } from '../fleet/vehicles.mjs';
import { P, n1, defs, poly, line, side, box, hull, wheel, cyl } from '../fleet/iso.mjs';

const chip = (x, y, z, w = 18, d = 13, h = 7) => box(x - w / 2, x + w / 2, y - d / 2, y + d / 2, z, z + h);
const dut = (x, y, z, h) => `<g>${line([[x, y, z], [x, y, z - h]], 'pb')}${cyl(x, y, z, z + 4, 8.5)}${cyl(x, y, z + 4, z + 9, 5.5)}</g>`;
const TR = [292, 48, 70];
/* топливозаправщик: рама и кабина те же, вместо кузова цистерна */
const tanker = () => {
  const cy = 51, cz = 98, ry = 49, rz = 45, x0 = 4, x1 = 236, e = (x, k = 1) => Array.from({ length: 40 }, (_, i) => [x, cy + ry * k * Math.cos(i * .15708), cz + rz * k * Math.sin(i * .15708)]);
  const strip = (a, b, c) => poly([[x0, a], [x1, a], [x1, b], [x0, b]].map(([x, t]) => [x, cy + ry * Math.cos(t), cz + rz * Math.sin(t)]), c), rib = x => line([0, .3, .6, .9, 1.2, 1.5, 1.8].map(t => [x, cy + ry * Math.cos(t), cz + rz * Math.sin(t)]), 'dt');
  return poly([[-6, -4, 0], [336, -4, 0], [336, 108, 0], [-6, 108, 0]], 'sh') + wheel(292, 24, 23) + wheel(100, 24, 23) + wheel(44, 24, 23) + box(6, 262, 28, 72, 26, 36, 'fr') +
    box(20, 40, 24, 78, 36, 56, 'mt') + box(190, 210, 24, 78, 36, 56, 'mt') + box(146, 206, 70, 98, 8, 36, 'mt') + side(98, '<rect class="hole" x="151" y="12" width="50" height="20" rx="2"/><rect class="fuel" x="152" y="13" width="48" height="13"/>') +
    hull([...e(x0), ...e(x1)], 'l') + strip(.95, 2.1, 't ns') + [62, 120, 178].map(rib).join('') + hull(e(x1), 'r') + hull(e(x1, .8), 'dt') +
    box(24, 214, 44, 58, cz + rz - 1, cz + rz + 2, 'fr') + [62, 120, 178].map(x => cyl(x, 51, cz + rz + 1, cz + rz + 8, 11)).join('') + '<use href="#cab"/>' + wheel(292, 102, 23) + wheel(100, 102, 23) + wheel(44, 102, 23);
};
// [рисунок датчика, провод, точка провода, место подписи]; у топлива и CAN провод, у остальных Bluetooth
const canS = { d: chip(262, 92, 48, 16, 12, 8), w: [[262, 92, 56], [292, 92, 56], TR], tag: [262, 100, 46], to: [104, 212] };
const from = (k, s, to) => ({ d: V[k].s[s][0], w: V[k].s[s][2], tag: V[k].at[s] || V[k].tag[s], to });
const CARS = {
  reefer: { vb: [-166, -176, 520, 410], art: V.reefer.art, dtm: V.reefer.dtm, trk: TR, at: [286, 6], s: { temp: from('reefer', 'temp', [196, -96]), fuel: from('reefer', 'fuel', [-60, 172]), can: canS } },
  tipper: { vb: [-166, -176, 520, 410], art: V.tipper.art, dtm: V.tipper.dtm, trk: [292, 48, 72], at: [286, 6], s: { tilt: from('tipper', 'tilt', [-72, -122]), fuel: from('tipper', 'fuel', [-44, 184]), can: { ...canS, to: [130, 216] } } },
  tanker: { vb: [-166, -176, 520, 410], art: tanker(), dtm: V.reefer.dtm, trk: TR, at: [286, 6], s: { fuel: { d: dut(176, 84, 37, 24), w: [[176, 84, 41], [176, 60, 41], [292, 60, 41], TR], tag: [176, 98, 20], to: [-50, 176] }, can: canS } },
  car: { vb: [-124, -90, 332, 262], art: V.car.art, dtm: V.car.dtm, trk: V.car.at.trk, at: [44, -72], s: { can: from('car', 'can', [146, -30]), jam: from('car', 'jam', [-52, 118]) } },
  box: { vb: [-166, -176, 520, 410], art: V.box.art, dtm: V.box.dtm, trk: V.box.at.trk, at: [-60, 150], s: {} },
};
export const VEH = { truck: 'reefer', reefer: 'reefer', spec: 'tipper', agro: 'tipper', tanker: 'tanker', car: 'car', box: 'box' };
const NAME = { reefer: 'Грузовик с фургоном', tipper: 'Самосвал с поднятым кузовом', tanker: 'Автоцистерна', car: 'Легковой автомобиль', box: 'Прицеп с контейнером' };
const pos = (vb, [x, y]) => `left:${n1((x - vb[0]) / vb[2] * 100)}%;top:${n1((y - vb[1]) / vb[3] * 100)}%`;
// кабина и колёса рисуются один раз на страницу
export const sceneDefs = () => `<svg width="0" height="0" aria-hidden="true" class="veh k2-d"><defs>${defs()}<g id="cab" class="veh">${cabArt()}</g></defs></svg>`;
/* on: { задача: [подпись, 'w' | 'b'] }; trk: подпись терминала. На подборе всё лишнее скрывает kit-page.js */
export function scene(kind, { trk, on = {}, hidden = false, all = false, id = '' }) {
  const c = CARS[kind], T = P(...c.trk), keys = Object.keys(c.s).filter(k => all || on[k]);
  const wire = k => { const s = c.s[k], b = P(...(k === 'tilt' || k === 'temp' ? s.w : s.w[0])), d = `M${b.join(' ')}Q${n1((b[0] + T[0]) / 2 + 26)} ${n1(Math.min(b[1], T[1]) - 34)} ${T.join(' ')}`, w = Array.isArray(s.w[0]) ? 'M' + s.w.map(p => P(...p).join(' ')).join('L') : d; return [['b', d], ['w', w]].filter(x => all || on[k][1] === x[0]).map(x => `<g class="lk ${x[0]}${on[k]?.[1] === x[0] ? ' on' : ''}" data-g="${k}-${x[0]}"><path class="u" d="${x[1]}"/><path class="o" d="${x[1]}"/></g>`).join(''); };
  const lead = (g, a, b) => `<path class="ld${on[g] || g === "trk" ? " on" : ""}" data-g="${g}" d="M${a.join(' ')}L${b.join(' ')}"/>`;
  return `<div class="k2-p sc" data-v="${kind}"${hidden ? ' hidden' : ''}><svg class="veh" viewBox="${c.vb.join(' ')}" style="aspect-ratio:${c.vb[2]}/${c.vb[3]}" role="img" aria-label="${NAME[kind]}: примерные места приборов">${c.art.replaceAll('cR', 'cR' + id)}${lead('trk', T, c.at)}${keys.map(k => lead(k, P(...c.s[k].tag), c.s[k].to)).join('')}${keys.map(wire).join('')}<g class="tr">${c.dtm}</g>${keys.map(k => `<g class="sn${on[k] ? ' on' : ''}" data-g="${k}">${c.s[k].d}</g>`).join('')}</svg><span class="pl2 trk" style="${pos(c.vb, c.at)}">${trk}</span>${keys.map(k => `<span class="pl2" data-t="${k}" style="${pos(c.vb, c.s[k].to)}"${on[k] ? '' : ' hidden'}><i></i><b>${on[k]?.[0] || ''}</b></span>`).join('')}</div>`;
}
export const legend = '<p class="note k2-n"><span class="kw">по проводу</span><span class="kb2">по Bluetooth</span>Приборы на рисунке увеличены, место установки уточнит монтажник.</p>';
