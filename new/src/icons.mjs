// Контурные иконки в сетке 24×24, одна толщина линии
const P = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>', cart: '<path d="M3 4h2.500l2 11h10.500l2-8H6.500"/><circle cx="9" cy="19" r="1.500"/><circle cx="17" cy="19" r="1.500"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  down: '<path d="m7 10 5 5 5-5"/>', right: '<path d="M5 12h14m-5-5 5 5-5 5"/>', out: '<path d="M8 16 17 7M9 7h8v8"/>',
  theme: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  factory: '<path d="M3 20V10l6 4v-4l6 4V5h4l2 15z"/><path d="M8 17h2m4 0h2"/>',
  protocol: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 5l-4 14"/>',
  link: '<rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="13" width="7" height="7" rx="1"/><path d="M10 7.5h7.5V13M14 16.5H6.5V11"/>',
  chain: '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><path d="M7 12h3m4 0h3"/>',
  phone: '<path d="M6 3h4l1.5 5L9 10a12 12 0 0 0 5 5l2-2.5 5 1.5v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  truck: '<path d="M2 6h12v11H2zM14 10h4l4 4v3h-8z"/><circle cx="7" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>',
  crane: '<path d="M3 20h11M5 20v-5h7v5M8 15V9l11-5v7m-2 0h4v3h-4z"/>',
  car: '<path d="M3 17v-4l2-6h14l2 6v4zM3 13h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.7-1.5"/>',
  shield: '<path d="M12 3 5 6v5.5c0 4.3 2.9 7.6 7 9.5 4.1-1.900 7-5.200 7-9.500V6zM9.200 12l2 2 3.6-3.8"/>',
  box: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 5v14l11-7z"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>', print: '<path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z"/>',
  pin: '<path d="M12 21c5-5.5 7-8.5 7-11a7 7 0 0 0-14 0c0 2.5 2 5.5 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  sensor: '<circle cx="12" cy="12" r="3"/><path d="M6.5 6.5a8 8 0 0 0 0 11m11 0a8 8 0 0 0 0-11"/>', chip: '<rect x="6" y="6" width="12" height="12" rx="1.5"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>', chart: '<path d="M4 4v16h16M8 15l3-4 3 2 5-6"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  usb: '<circle cx="12" cy="20" r="2"/><path d="M12 18V3m-3 3 3-3 3 3M12 15l-5-3V9m5 4 5-3V7"/><circle cx="7" cy="8" r="1"/><path d="M16 5h2v2h-2z"/>',
  bt: '<path d="m7 7 10 10-5 4V3l5 4L7 17"/>', cloud: '<path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 10a4 4 0 0 1-.5 8z"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18M9 20V9"/>', route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3.5 3.5 0 0 0 0-7h-4a3 3 0 0 1 0-5h6"/>',
  drop: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>', bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.500 1.500h-15zM10 21h4"/>',
  wrench: '<path d="M14.500 6.500a4.500 4.500 0 0 1 5.500-1l-3 3 1 2 2 .5 1.500-2a4.500 4.500 0 0 1-6.500 4.500L8 20.500 4.500 17l7-7a4.500 4.500 0 0 1 3-3.500z"/>',
  zone: '<circle cx="12" cy="12" r="8" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="2"/>', signal: '<path d="M5 20v-4m5 4v-8m5 8V8m5 12V4"/>',
  sliders: '<path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', term: '<path d="m5 7 5 5-5 5M12 18h7"/>', log: '<path d="M5 4h14v16H5zM8 9h8M8 13h8M8 17h4"/>',
};
export const icon = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

// Схематичные изображения приборов, для которых ещё нет фото
const iso = (w, d, h, cx = 160, cy = 150) => {
  const a = 0.866, b = 0.5, p = (x, y, z) => [cx + (x - y) * a, cy + (x + y) * b - z].map(n => n.toFixed(1)).join(',');
  const W = w / 2, D = d / 2;
  return { p, faces: `<polygon class="d-top" points="${p(-W, -D, h)} ${p(W, -D, h)} ${p(W, D, h)} ${p(-W, D, h)}"/><polygon class="d-l" points="${p(-W, D, h)} ${p(W, D, h)} ${p(W, D, 0)} ${p(-W, D, 0)}"/><polygon class="d-r" points="${p(W, -D, h)} ${p(W, D, h)} ${p(W, D, 0)} ${p(W, -D, 0)}"/>` };
};
const shadow = '<ellipse class="d-sh" cx="160" cy="196" rx="118" ry="26"/>';
const label = (b, h, W, D, txt) => `<polygon class="d-lab" points="${b.p(-W, -D, h)} ${b.p(W, -D, h)} ${b.p(W, D, h)} ${b.p(-W, D, h)}"/><text class="d-t" transform="matrix(.866 .5 -.866 .5 ${b.p(0, 0, h).replace(',', ' ')})" text-anchor="middle" y="6">${txt}</text>`;
const waves = (x, y) => `<path class="d-w" d="M${x} ${y}q8 8 0 18M${x + 9} ${y - 7}q15 15 0 32M${x + 18} ${y - 14}q22 22 0 46"/>`;
const cable = '<path class="d-c" d="M238 178c28 14 40 26 34 46s-40 20-72 14"/>';
const probe = (t, w) => `<ellipse class="d-sh" cx="160" cy="250" rx="60" ry="10"/><rect class="d-m" x="150" y="96" width="20" height="150" rx="3"/><rect class="d-hl" x="154" y="96" width="4" height="150"/><path class="d-l" d="M100 74v16c0 12 27 21 60 21s60-9 60-21V74z"/><ellipse class="d-top" cx="160" cy="74" rx="60" ry="21"/><path class="d-l" d="M124 48v20c0 7 16 12 36 12s36-5 36-12V48z"/><ellipse class="d-top" cx="160" cy="48" rx="36" ry="12"/><text class="d-t" x="160" y="96" text-anchor="middle">${t}</text>${w}`;
export function drawing(id, name) {
  let s;
  const big = (w, d, h, t, extra = '') => { const b = iso(w, d, h); return shadow + extra + b.faces + label(b, h, w / 2 - 12, d / 2 - 12, t); };
  if (/dut-hls/.test(id)) s = probe('HLS', '<path class="d-c" d="M218 84c30 4 46 20 44 48s14 40 30 40"/>' + waves(214, 34));
  else if (/dut-bls/.test(id)) s = probe('BLS', waves(214, 34));
  else if (/bcs/.test(id)) s = '<path class="d-c d-c2" d="M20 96 120 146"/>' + big(92, 70, 40, 'BCS') + waves(246, 76);
  else if (/jsd/.test(id)) s = big(110, 78, 26, 'JSD', cable);
  else if (/bts/.test(id)) s = big(84, 64, 24, id.endsWith('6') ? 'v6' : 'v5') + waves(226, 84);
  else if (/bas/.test(id)) s = big(84, 84, 30, 'BAS') + '<path class="d-w" d="M52 196a110 110 0 0 1 40-108m-12 2 14-4 2 15"/>' + waves(232, 84);
  else if (/dtm-x/.test(id)) s = big(150, 104, 44, name.replace('DTM ', '')) + waves(252, 66);
  else s = big(156, 104, 30, name.replace(' series', ''), cable);
  return `<svg class="drawing" viewBox="20 24 280 236" aria-hidden="true">${s}</svg>`;
}
export const logo = `<svg class="logo-i" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="lg"><stop stop-color="#0ea5e9"/><stop offset=".55" stop-color="#14b8d4"/><stop offset="1" stop-color="#10b981"/></linearGradient></defs><g fill="none" stroke="url(#lg)" stroke-width="4" class="orb"><ellipse cx="50" cy="50" rx="45" ry="17"/><ellipse cx="50" cy="50" rx="45" ry="17" transform="rotate(60 50 50)"/><ellipse cx="50" cy="50" rx="45" ry="17" transform="rotate(-60 50 50)"/></g><circle cx="50" cy="50" r="6" fill="url(#lg)"/></svg>`;
// Фирменное написание DuoTEC, обведено по логотипу с hub.duotec.ru
export const wordmark = `<svg class="wm" viewBox="20 42 560 82" role="img" aria-label="DuoTEC"><g fill="none" stroke-width="13.5" stroke-linecap="round" stroke-linejoin="round"><g stroke="#00b7cb"><path d="M39 55.5H102Q119 55.5 117.500 72L115.500 100Q114 116.500 97 116.500H34Z"/><path d="M136.500 69 133.500 103Q132.500 116.500 146 116.500H182Q195 116.500 196 103L201 69"/><path d="M233 69H271Q285 69 284 83L282 103Q281 116.500 267 116.500H229Q216.500 116.500 217.500 103L219 83Q220 69 233 69Z"/></g><g stroke="#19d1b8"><path d="M297 55.500H377M337 55.500 331.500 116.500"/><path d="M392 56H471M463 84H400Q390 84 389.500 94L387.500 116H467"/><path d="M565.500 67.500Q565 56 550 55.500H503Q488 55.500 486.500 71L482 101Q481 116.500 496 116.500H545Q561 116.500 562.500 104"/></g></g></svg>`;
