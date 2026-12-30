/* «Что внутри»: разборка DTM X series. Геометрия и свет перенесены со страницы test.duotec.ru/x/ */
(() => {
const box = document.getElementById('inside'), T = window.THREE, D = window.DT_X;
if (!box || !T || !D) return;
const stage = box.querySelector('.in-s'), canvas = stage.querySelector('canvas'), range = box.querySelector('input'), play = box.querySelector('[data-play]'), items = [...box.querySelectorAll('[data-l]')];
let gl;
try { gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { return; }
const small = innerWidth < 700;
gl.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2)); gl.setClearColor(0, 0);
gl.outputColorSpace = T.SRGBColorSpace; gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.2;
gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(33, 1, 1, 1200), root = new T.Group(); scene.add(root);
const light = (c, i, x, y, z) => { const l = new T.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); return l; };
scene.add(new T.HemisphereLight(0xe9f4ff, 0x152331, .9));
const key = light(0xffffff, 3.5, 45, 150, 70); light(0x9ed2dc, 1.1, -80, 30, -65); light(0x66ddd4, 3.5, 40, 60, -100); light(0xbbddff, 1.5, 0, -70, 40);
key.castShadow = true; key.shadow.mapSize.setScalar(small ? 1024 : 2048); Object.assign(key.shadow.camera, { left: -100, right: 100, top: 120, bottom: -100, far: 400 }); key.shadow.bias = -.0005; key.shadow.normalBias = .035;
const studio = new T.Scene(); studio.background = new T.Color(.055, .065, .08);
[[-75, 95, -85, 105, 48, 0xffffff, 12], [-85, 25, 10, 22, 85, 0xaec7dc, 4], [90, 50, -65, 20, 130, 0x65e2dc, 4], [30, 110, -40, 90, 25, 0xffffff, 2], [30, 20, 110, 40, 80, 0xb7d4e4, .5]].forEach(([x, y, z, w, h, c, k]) => {
  const q = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, toneMapped: false })); q.material.color.multiplyScalar(k); q.position.set(x, y, z); q.lookAt(0, 0, 0); studio.add(q);
});
const pm = new T.PMREMGenerator(gl); scene.environment = pm.fromScene(studio, .04, .1, 500).texture; pm.dispose();

// слои: [когда начинает подниматься, когда встаёт на место], доли общего хода
const when = { case: [0, .62], ant: [0, .62], board: [.2, .82], bat: [.4, 1], base: [0, 1], mount: [.4, 1] };
const layer = (n, g) => g === 'mount' ? 'mount' : g === 'antenna' ? 'ant' : g === 'electronics' ? 'board' : /battery|contacts/.test(g) ? 'bat' : n === 'base' ? 'base' : 'case';
const meshes = [];
const add = (geo, mat, l, up, y = 0) => { const m = new T.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.userData = { l, up, y }; m.position.y = y; root.add(m); meshes.push(m); return m; };
const raw = Uint8Array.from(atob(D.bin), c => c.charCodeAt(0)).buffer;
let o = 0;
for (const [name, g, color, up, nv, nf] of D.parts) {
  const V = new Uint16Array(raw, o, nv * 3); o += nv * 6;
  const N = new Int8Array(raw, o, nv * 3); o += nv * 3 + nv * 3 % 2;
  const F = new Uint16Array(raw, o, nf * 3); o += nf * 6;
  const P = new Float32Array(nv * 3), Q = new Float32Array(nv * 3), C = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i += 3) {
    const x = V[i] / 500 - 20, y = V[i + 1] / 500 - 20, z = V[i + 2] / 500 - 20;
    P[i] = x - 38; P[i + 1] = z - 13.5; P[i + 2] = 24 - y; Q[i] = N[i] / 127; Q[i + 1] = N[i + 2] / 127; Q[i + 2] = -N[i + 1] / 127;
    // углублённый логотип на крышке темнее самой крышки
    const a = name === 'lid' && x > 8.1 && x < 67.9 && y > 16.35 && y < 31.65 ? z < 26.32 && z > 25.9 ? .16 : z < 26.8 && z > 26.3 ? .66 : 1 : 1;
    C[i] = C[i + 1] = C[i + 2] = a;
  }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('normal', new T.BufferAttribute(Q, 3)); geo.setAttribute('color', new T.BufferAttribute(C, 3)); geo.setIndex(new T.BufferAttribute(F, 1));
  const metal = g === 'contacts' || /positive|negative|rim_|magnet|modem_envelope|sim_holder/.test(name), plastic = g === 'housing';
  add(geo, new T.MeshPhysicalMaterial({ color: new T.Color().setRGB(...color, T.SRGBColorSpace), vertexColors: plastic, side: T.DoubleSide, roughness: metal ? .32 : plastic ? .49 : .6, metalness: metal ? .75 : 0, clearcoat: plastic ? .21 : 0, clearcoatRoughness: .4, envMapIntensity: metal ? 1.1 : .45 }), layer(name, g), g === 'mount' ? -26 : up);
}
const print = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const wrap = print(1024, 512, x => {
  x.fillStyle = '#151c23'; x.fillRect(0, 0, 1024, 512); x.fillStyle = '#a8b4bf'; x.fillRect(0, 0, 1024, 85); x.fillStyle = '#55cbb5'; x.fillRect(0, 90, 1024, 8);
  for (let n = 0; n < 3; n++) { x.save(); x.translate(130 + n * 340, 450); x.rotate(-Math.PI / 2); x.fillStyle = '#e7edf0'; x.font = 'bold 60px Arial'; x.fillText('DuoTEC', 0, 0); x.restore(); }
});
D.cells.forEach((x, i) => { const m = add(new T.CylinderGeometry(8.54, 8.54, 30.7, 96, 1, true), new T.MeshStandardMaterial({ map: wrap, roughness: .37, metalness: .18, side: T.DoubleSide }), 'bat', 18, -3); m.rotation.x = Math.PI / 2; m.rotateY(Math.PI * .6); if (i % 2) m.rotation.z = Math.PI; m.position.x = x - 38; });
const silk = new T.PlaneGeometry(17, 3.2); silk.rotateX(-Math.PI / 2); silk.translate(-22, 7.41, -12);
const sm = add(silk, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: print(1024, 192, x => { x.fillStyle = '#d1e3dd'; x.font = 'bold 70px Arial'; x.fillText('DuoTEC', 5, 82); x.font = '40px Arial'; x.fillText('X series', 7, 143); }) }), 'board', 43); sm.castShadow = false;
meshes.forEach(m => { m.userData.o = 1; });

const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, clamp = t => Math.min(1, Math.max(0, t));
let v = 0, yaw = .75, pitch = .62, sel = '', anim = null, frame = 0;
const paint = now => {
  frame = 0; let more = false;
  if (anim) { const k = clamp((now - anim.t0) / anim.ms); v = anim.from + (anim.to - anim.from) * k; if (anim.spin) yaw = .75 + Math.sin(k * Math.PI) * .55; range.value = v; range.setAttribute('aria-valuetext', Math.round(v * 100) + '%'); if (k < 1) more = true; else anim = null; }
  for (const m of meshes) {
    const u = m.userData, [a, b] = when[u.l], aim = !sel || sel === u.l || sel === 'case' && u.l === 'base' ? 1 : .1;
    m.position.y = u.y + u.up * ease(clamp((v - a) / (b - a)));
    if (Math.abs(u.o - aim) > .01) { u.o += (aim - u.o) * .16; more = true; } else u.o = aim;
    const f = u.o < 1, mt = m.material; if (m !== sm && mt.transparent !== f) { mt.transparent = f; mt.depthWrite = !f; mt.needsUpdate = true; } mt.opacity = u.o; m.castShadow = m !== sm && u.o > .6;
  }
  const w = canvas.clientWidth, h = canvas.clientHeight, e = ease(clamp(v)), dist = (165 + 165 * e) * Math.max(1, (1.25 - .35 * e) / (w / h)), cy = 32 * e;
  cam.aspect = w / h; cam.updateProjectionMatrix();
  cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, cy + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist); cam.lookAt(0, cy, 0);
  gl.render(scene, cam); if (more) draw();
};
const draw = () => { frame ||= requestAnimationFrame(paint); };
const label = () => { const open = anim ? anim.to > .5 : v > .5; play.textContent = open ? play.dataset.b : play.dataset.a; };
const go = (to, ms = 3200, spin = true) => { anim = { from: v, to, ms: calm ? 1 : Math.max(400, ms * Math.abs(to - v)), t0: performance.now(), spin: spin && !calm }; label(); draw(); };
const pick = l => { sel = sel === l ? '' : l; items.forEach(b => b.setAttribute('aria-pressed', b.dataset.l === sel)); if (sel && v < .99) go(1, 1600, false); if (sel && stage.getBoundingClientRect().bottom < 300) stage.scrollIntoView({ block: 'start' }); draw(); };
items.forEach(b => b.addEventListener('click', () => pick(b.dataset.l)));
play.addEventListener('click', () => { if (sel) pick(sel); go((anim ? anim.to : v) > .5 ? 0 : 1); });
range.addEventListener('input', () => { anim = null; v = +range.value; label(); draw(); });
let drag = null;
canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); if (anim) anim.spin = false; });
canvas.addEventListener('pointermove', e => { if (!drag) return; yaw -= (e.clientX - drag[0]) * .008; if (e.pointerType === 'mouse') pitch = Math.max(-.6, Math.min(1.4, pitch + (e.clientY - drag[1]) * .008)); drag = [e.clientX, e.clientY]; draw(); });
['pointerup', 'pointercancel'].forEach(n => canvas.addEventListener(n, () => { drag = null; }));
canvas.addEventListener('webglcontextlost', () => { box.classList.remove('on'); box.querySelector('.in-c').hidden = true; });
new ResizeObserver(() => { gl.setSize(stage.clientWidth, stage.clientHeight, false); draw(); }).observe(stage);
gl.setSize(stage.clientWidth, stage.clientHeight, false); paint(performance.now());
box.classList.add('on'); box.querySelector('.in-c').hidden = false;
// первая разборка запускается сама, когда блок виден
const io = new IntersectionObserver(e => { if (e[0].isIntersecting) { io.disconnect(); setTimeout(() => { if (v === 0 && !anim && !calm) go(1); }, 500); } }, { threshold: .45 }); io.observe(stage);
})();
