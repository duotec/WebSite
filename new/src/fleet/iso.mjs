// Мини-движок изометрии сайта: та же проекция, что в icons.mjs. x вправо-вниз (вперёд), y влево-вниз, z вверх.
export const n1 = n => +n.toFixed(1);
export const P = (x, y, z) => [n1((x - y) * .866), n1((x + y) * .5 - z)];
const s = pts => pts.map(p => P(...p).join(' ')).join('L');
export const poly = (pts, c) => `<path class="${c}" d="M${s(pts)}Z"/>`;
export const line = (pts, c) => `<path class="${c}" d="M${s(pts)}"/>`;
export const side = (Y, art) => `<g transform="matrix(.866 .5 0 -1 ${n1(-.866 * Y)} ${n1(.5 * Y)})">${art}</g>`; // координаты x,z
export const front = (X, art) => `<g transform="matrix(-.866 .5 0 -1 ${n1(.866 * X)} ${n1(.5 * X)})">${art}</g>`; // координаты y,z
export const box = (x0, x1, y0, y1, z0, z1, c = '') => poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 't ' + c) + poly([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], 'l ' + c) + poly([[x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0]], 'r ' + c);
export function hull(pts, c) {
  pts = pts.map(p => p.length === 3 ? P(...p) : p).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), h = l => { const r = []; for (const p of l) { while (r.length > 1 && cr(r.at(-2), r.at(-1), p) <= .05) r.pop(); r.push(p); } r.pop(); return r; };
  return `<path class="${c}" d="M${[...h(pts), ...h([...pts].reverse())].map(p => p.join(' ')).join('L')}Z"/>`;
}
const ring = (x, y, z, r, k = 28) => Array.from({ length: k }, (_, i) => [x + r * Math.cos(i / k * 6.2832), y, z + r * Math.sin(i / k * 6.2832)]);
const WH = {};
const wdraw = (r, w, rim) => hull([...ring(0, 0, r, r), ...ring(0, -w, r, r)], 'ty') + side(0, `<circle class="ty2" cy="${r}" r="${r - 1.5}"/><circle class="rim" cy="${r}" r="${n1(r * rim)}"/><circle class="hub" cy="${r}" r="${n1(r * .2)}"/><circle class="nut" cy="${r}" r="${n1(r * .38)}"/>`);
// колесо рисуется один раз, дальше <use>
export const wheel = (x, y, r, w = 22, rim = .58) => { const id = `w${r}-${w}`; WH[id] ??= wdraw(r, w, rim); const [a, b] = P(x, y, 0); return `<use href="#${id}" x="${a}" y="${b}"/>`; };
export const defs = () => Object.entries(WH).map(([k, v]) => `<g id="${k}" class="veh">${v}</g>`).join('');
const vcyl = (x, y, z0, z1, r) => { const a = Array.from({ length: 28 }, (_, i) => [x + r * Math.cos(i * .2244), y + r * Math.sin(i * .2244)]); return [hull([...a.map(q => [...q, z0]), ...a.map(q => [...q, z1])], 'l'), hull(a.map(q => [...q, z1]), 't')]; };
export const cyl = (...a) => vcyl(...a).join('');
// Профиль [x,z] вытянут по y. Рисует видимые грани, рёбра только там, где есть излом.
export function ext(pr, y0, y1, c = '', { crease = 22, sc = c } = {}) {
  const N = pr.length, A = pr.reduce((a, p, i) => { const q = pr[(i + 1) % N]; return a + p[0] * q[1] - q[0] * p[1]; }, 0), sg = A > 0 ? 1 : -1;
  const seg = pr.map((p, i) => { const q = pr[(i + 1) % N], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz), nx = sg * dz / l, nz = -sg * dx / l; return { p, q, nx, nz, v: nx + nz > .02, a: Math.atan2(nz, nx) }; });
  let o = '';
  seg.forEach(g => { if (g.v) o += poly([[g.p[0], y0, g.p[1]], [g.q[0], y0, g.q[1]], [g.q[0], y1, g.q[1]], [g.p[0], y1, g.p[1]]], (g.nz > g.nx ? 't' : 'r') + ' ns ' + c); });
  seg.forEach((g, i) => { const b = seg[(i + N - 1) % N]; let d = Math.abs(g.a - b.a) * 57.3; if (d > 180) d = 360 - d; if ((g.v || b.v) && (g.v !== b.v || d > crease)) o += line([[g.p[0], y0, g.p[1]], [g.p[0], y1, g.p[1]]], 'e'); if (g.v) o += line([[g.p[0], y0, g.p[1]], [g.q[0], y0, g.q[1]]], 'e'); });
  return o + poly(pr.map(p => [p[0], y1, p[1]]), 'l ' + sc);
}
export const rot = (pr, [ox, oz], deg) => pr.map(([x, z]) => { const a = deg / 57.29578; return [n1(ox + (x - ox) * Math.cos(a) - (z - oz) * Math.sin(a)), n1(oz + (x - ox) * Math.sin(a) + (z - oz) * Math.cos(a))]; });
