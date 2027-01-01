/* «Что внутри» и замена батарейки для ДУТ BLS на базе реальной STEP-модели */
(() => {
const box = document.getElementById('inside'), T = window.THREE, D = window.DT_BLS;
if (!box || !T || !D || box.dataset.model !== 'bls') return;
const stage = box.querySelector('.in-s'), canvas = stage.querySelector('canvas'), range = box.querySelector('input');
const play = box.querySelector('[data-play]'), batBtn = box.querySelector('[data-bat]'), stepEl = box.querySelector('.in-step');
const items = [...box.querySelectorAll('[data-l]')];

let gl;
try { gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { return; }
const small = innerWidth < 700;
gl.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
gl.setClearColor(0, 0);
gl.outputColorSpace = T.SRGBColorSpace;
gl.toneMapping = T.ACESFilmicToneMapping;
gl.toneMappingExposure = 1.25;
gl.shadowMap.enabled = true;
gl.shadowMap.type = T.PCFSoftShadowMap;

const scene = new T.Scene();
const cam = new T.PerspectiveCamera(34, 1, 1, 1600);
const root = new T.Group();
scene.add(root);

const light = (c, i, x, y, z) => { const l = new T.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); return l; };
scene.add(new T.HemisphereLight(0xe9f4ff, 0x152331, 1.0));
const key = light(0xffffff, 3.4, 80, 180, 110);
light(0x9ed2dc, 1.2, -120, 50, -90);
light(0x47d7c8, 2.8, 70, 70, -130);
light(0xbbddff, 1.4, 0, -110, 60);
key.castShadow = true;
key.shadow.mapSize.setScalar(small ? 1024 : 2048);
Object.assign(key.shadow.camera, { left: -140, right: 140, top: 180, bottom: -180, far: 500 });
key.shadow.bias = -0.0005;
key.shadow.normalBias = 0.035;

const studio = new T.Scene();
studio.background = new T.Color(0.055, 0.068, 0.085);
[[-90, 110, -100, 130, 55, 0xffffff, 11], [-100, 30, 15, 28, 100, 0xaec7dc, 4], [105, 55, -75, 24, 140, 0x55e2d6, 4.2], [35, 130, -45, 100, 30, 0xffffff, 2.2], [35, 20, 120, 45, 90, 0xb7d4e4, 0.6]].forEach(([x, y, z, w, h, c, k]) => {
  const q = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide, toneMapped: false }));
  q.material.color.multiplyScalar(k);
  q.position.set(x, y, z);
  q.lookAt(0, 0, 0);
  studio.add(q);
});
const pm = new T.PMREMGenerator(gl);
scene.environment = pm.fromScene(studio, 0.04, 0.1, 600).texture;
pm.dispose();

// Слои разборки: [начало, конец] и смещение по Y (в мм)
const LAYER_MAP = { cap: 'cap', screw: 'cap', bat: 'bat', holder: 'bat', board: 'board', smd: 'board', base: 'base', seal: 'base', probe: 'probe' };
const WHEN = { cap: [0, 0.65], bat: [0.22, 0.85], board: [0.12, 0.72], base: [0, 1], probe: [0.15, 0.9] };
const UP = { cap: 68, screw: 88, bat: 42, holder: 26, board: 26, smd: 26, base: 0, seal: -14, probe: -28 };

const printTex = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

const batTex = printTex(1024, 512, x => {
  x.fillStyle = '#151c23'; x.fillRect(0, 0, 1024, 512);
  x.fillStyle = '#b4c0cb'; x.fillRect(0, 0, 1024, 78);
  x.fillStyle = '#28c4b8'; x.fillRect(0, 82, 1024, 10);
  for (let n = 0; n < 3; n++) {
    x.save(); x.translate(150 + n * 340, 440); x.rotate(-Math.PI / 2);
    x.fillStyle = '#28c4b8'; x.font = 'bold 54px Arial'; x.fillText('DuoTEC', 0, 0);
    x.fillStyle = '#e7edf0'; x.font = 'bold 34px Arial'; x.fillText('ER14505  3.6V', 0, 48);
    x.restore();
  }
});

const meshes = [];
const raw = Uint8Array.from(atob(D.bin), c => c.charCodeAt(0)).buffer;
const [mx, my, mz] = D.min, [sx, sy, sz] = D.span;
let o = 0;

for (const [partType, color, nv, nf] of D.parts) {
  const V = new Uint16Array(raw, o, nv * 3); o += nv * 6;
  const N = new Int8Array(raw, o, nv * 3); o += nv * 3 + (nv * 3) % 2;
  const F = new Uint16Array(raw, o, nf * 3); o += nf * 6;

  const P = new Float32Array(nv * 3), Q = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i += 3) {
    const x = mx + (V[i] / 65535) * sx;
    const y = my + (V[i + 1] / 65535) * sy;
    const z = mz + (V[i + 2] / 65535) * sz;
    // Z_step -> Y_three (верх = крышка, низ = зонд)
    P[i] = x; P[i + 1] = z + 35; P[i + 2] = -y;
    Q[i] = N[i] / 127; Q[i + 1] = N[i + 2] / 127; Q[i + 2] = -N[i + 1] / 127;
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(P, 3));
  geo.setAttribute('normal', new T.BufferAttribute(Q, 3));
  geo.setIndex(new T.BufferAttribute(F, 1));

  let mat;
  if (partType === 'cap' || partType === 'base') {
    mat = new T.MeshPhysicalMaterial({ color: 0x20252d, roughness: 0.44, metalness: 0.08, clearcoat: 0.18, clearcoatRoughness: 0.42, envMapIntensity: 0.65, side: T.DoubleSide });
  } else if (partType === 'probe') {
    mat = new T.MeshStandardMaterial({ color: 0xc2cbd4, roughness: 0.26, metalness: 0.86, envMapIntensity: 1.25, side: T.DoubleSide });
  } else if (partType === 'seal') {
    mat = new T.MeshStandardMaterial({ color: 0xd92b2b, roughness: 0.5, metalness: 0.02, envMapIntensity: 0.5, side: T.DoubleSide });
  } else if (partType === 'board') {
    mat = new T.MeshStandardMaterial({ color: 0x0d5c36, roughness: 0.42, metalness: 0.12, envMapIntensity: 0.6, side: T.DoubleSide });
  } else if (partType === 'bat') {
    mat = new T.MeshStandardMaterial({ color: 0x28c4b8, roughness: 0.34, metalness: 0.25, envMapIntensity: 0.9, side: T.DoubleSide });
  } else if (partType === 'holder') {
    const isBrass = color[0] > 0.7 && color[1] > 0.45;
    mat = new T.MeshStandardMaterial({ color: isBrass ? 0xd99b38 : 0xb0bac5, roughness: 0.28, metalness: 0.82, envMapIntensity: 1.15, side: T.DoubleSide });
  } else if (partType === 'screw') {
    mat = new T.MeshStandardMaterial({ color: 0x525b66, roughness: 0.28, metalness: 0.85, envMapIntensity: 1.1, side: T.DoubleSide });
  } else {
    mat = new T.MeshStandardMaterial({ color: new T.Color().setRGB(color[0], color[1], color[2], T.SRGBColorSpace), roughness: 0.36, metalness: 0.45, envMapIntensity: 0.85, side: T.DoubleSide });
  }

  const m = new T.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  m.userData = { part: partType, l: LAYER_MAP[partType], up: UP[partType] || 0, o: 1 };
  root.add(m);
  meshes.push(m);
}

// Фирменная этикетка DuoTEC на верхней плоскости крышки
const lidLabel = new T.Mesh(
  new T.PlaneGeometry(36, 36),
  new T.MeshBasicMaterial({
    transparent: true, depthWrite: false,
    map: printTex(512, 512, x => {
      x.fillStyle = 'rgba(20, 26, 34, 0.92)';
      x.beginPath(); x.roundRect(24, 96, 464, 320, 36); x.fill();
      x.strokeStyle = '#28c4b8'; x.lineWidth = 4; x.stroke();
      x.fillStyle = '#28c4b8'; x.font = 'bold 62px Arial'; x.textAlign = 'center'; x.fillText('DuoTEC', 256, 200);
      x.fillStyle = '#ffffff'; x.font = 'bold 64px Arial'; x.fillText('ДУТ BLS', 256, 286);
      x.fillStyle = '#8fa3b8'; x.font = '28px Arial'; x.fillText('BLE 5.0 · ER14505 3.6V', 256, 355);
    })
  })
);
lidLabel.rotation.x = -Math.PI / 2;
lidLabel.position.set(0, 25.55 + 35, 8);
lidLabel.userData = { part: 'cap', l: 'cap', up: UP.cap, o: 1, label: 1 };
root.add(lidLabel);
meshes.push(lidLabel);

// Фирменная обёртка на батарее ER14505 для наглядности (поверх геометрии батареи)
const batBox = new T.Box3();
meshes.filter(m => m.userData.part === 'bat').forEach(m => batBox.expandByObject(m));
const bc = batBox.getCenter(new T.Vector3()), bsz = batBox.getSize(new T.Vector3());
const batWrap = new T.Mesh(
  new T.CylinderGeometry(7.35, 7.35, Math.max(bsz.x, bsz.z) - 2, 48, 1, true),
  new T.MeshStandardMaterial({ map: batTex, roughness: 0.35, metalness: 0.2, side: T.DoubleSide })
);
batWrap.position.copy(bc);
if (bsz.z > bsz.x) batWrap.rotation.x = Math.PI / 2; else batWrap.rotation.z = Math.PI / 2;
batWrap.userData = { part: 'bat', l: 'bat', up: UP.bat, o: 1 };
root.add(batWrap);
meshes.push(batWrap);

const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const clamp = t => Math.min(1, Math.max(0, t));

let mode = 'explode'; // 'explode' | 'swap'
let v = 0, yaw = 0.65, pitch = 0.42, sel = '', anim = null, frame = 0;

const STEPS = [
  [0.22, '1/4 · Откручиваем 4 винта и снимаем крышку'],
  [0.48, '2/4 · Извлекаем разряженную батарею ER14505'],
  [0.75, '3/4 · Устанавливаем свежий элемент 3,6 В (до 5 лет)'],
  [1.01, '4/4 · Закрываем крышку — герметизация IP68']
];

const applySwap = t => {
  // Фаза 1 (0..0.22): винты и крышка поднимаются и сдвигаются в сторону
  const kOpen = ease(clamp(t / 0.22));
  const kClose = ease(clamp((t - 0.78) / 0.22));
  const capLift = (kOpen - kClose);
  // Фаза 2 (0.22..0.48): старая батарея выходит вверх и вправо
  const kOut = ease(clamp((t - 0.22) / 0.24));
  // Фаза 3 (0.48..0.76): новая батарея опускается сверху в держатель
  const kIn = ease(clamp((t - 0.50) / 0.25));

  let batY = 0, batX = 0, batGlow = 0;
  if (t < 0.49) {
    batY = 85 * kOut;
    batX = 55 * kOut;
    batGlow = t > 0.22 ? 0.35 : 0;
  } else {
    batY = 85 * (1 - kIn);
    batX = -45 * (1 - kIn);
    batGlow = t < 0.76 ? 0.55 : 0;
  }

  for (const m of meshes) {
    const p = m.userData.part;
    m.position.set(m === batWrap ? bc.x : 0, m === batWrap ? bc.y : m === lidLabel ? 25.55 + 35 : 0, m === batWrap ? bc.z : m === lidLabel ? 8 : 0);
    if (p === 'cap') {
      m.position.y += 72 * capLift;
      m.position.x -= 48 * capLift;
      m.rotation.z = 0.22 * capLift;
    } else if (p === 'screw') {
      m.position.y += 95 * capLift;
      m.position.x -= 48 * capLift;
    } else if (p === 'bat') {
      m.position.y += batY;
      m.position.x += batX;
      if (m.material.emissive) m.material.emissive.setHex(batGlow > 0.4 ? 0x168f84 : 0xb45309).multiplyScalar(batGlow);
    } else {
      m.rotation.set(0, 0, 0);
    }
  }
  if (stepEl) {
    if (t > 0.01 && t < 0.99) {
      stepEl.hidden = false;
      stepEl.textContent = (STEPS.find(s => t < s[0]) || STEPS[3])[1];
    } else {
      stepEl.hidden = true;
    }
  }
};

const applyExplode = t => {
  if (stepEl) stepEl.hidden = true;
  for (const m of meshes) {
    const u = m.userData, [a, b] = WHEN[u.l];
    const dy = u.up * ease(clamp((t - a) / (b - a)));
    const baseY = m === batWrap ? bc.y : m === lidLabel ? 25.55 + 35 : 0;
    const baseX = m === batWrap ? bc.x : 0;
    const baseZ = m === batWrap ? bc.z : m === lidLabel ? 8 : 0;
    m.position.set(baseX, baseY + dy, baseZ);
    m.rotation.set(m === batWrap ? (bsz.z > bsz.x ? Math.PI / 2 : 0) : m === lidLabel ? -Math.PI / 2 : 0, 0, m === batWrap && bsz.z <= bsz.x ? Math.PI / 2 : 0);
    if (m.material.emissive) m.material.emissive.setHex(0);
  }
};

const paint = now => {
  frame = 0; let more = false;
  if (anim) {
    const k = clamp((now - anim.t0) / anim.ms);
    v = anim.from + (anim.to - anim.from) * k;
    if (anim.spin) yaw = 0.65 + Math.sin(k * Math.PI) * 0.45;
    range.value = v;
    range.setAttribute('aria-valuetext', Math.round(v * 100) + '%');
    if (k < 1) more = true; else { anim = null; label(); }
  }

  if (mode === 'swap') applySwap(v); else applyExplode(v);

  for (const m of meshes) {
    const u = m.userData;
    const aim = !sel || sel === u.l ? 1 : 0.1;
    if (Math.abs(u.o - aim) > 0.01) { u.o += (aim - u.o) * 0.16; more = true; } else u.o = aim;
    const f = u.o < 1, mt = m.material;
    if (!u.label && mt.transparent !== f) { mt.transparent = f; mt.depthWrite = !f; mt.needsUpdate = true; }
    mt.opacity = u.o;
    m.castShadow = !u.label && u.o > 0.6;
  }

  const w = canvas.clientWidth, h = canvas.clientHeight;
  const e = mode === 'explode' ? ease(clamp(v)) : 0.35 * Math.sin(clamp(v) * Math.PI);
  const dist = (275 + 145 * e) * Math.max(1, (1.18 - 0.25 * e) / (w / h));
  const cy = mode === 'explode' ? 18 * e - 18 : 8;
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, cy + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
  cam.lookAt(0, cy, 0);
  gl.render(scene, cam);
  if (more) draw();
};

const draw = () => { frame ||= requestAnimationFrame(paint); };
const label = () => {
  const open = anim ? anim.to > 0.5 : v > 0.5;
  if (play) play.textContent = mode === 'explode' && open ? play.dataset.b : play.dataset.a;
  if (batBtn) batBtn.setAttribute('aria-pressed', mode === 'swap' && (!!anim || v > 0.01));
};

const go = (to, ms = 3000, spin = true) => {
  anim = { from: v, to, ms: calm ? 1 : Math.max(400, ms * Math.abs(to - v)), t0: performance.now(), spin: spin && !calm };
  label(); draw();
};

const pick = l => {
  mode = 'explode';
  sel = sel === l ? '' : l;
  items.forEach(b => b.setAttribute('aria-pressed', b.dataset.l === sel));
  if (sel && v < 0.99) go(1, 1500, false);
  if (sel && stage.getBoundingClientRect().bottom < 300) stage.scrollIntoView({ block: 'start' });
  draw();
};

items.forEach(b => b.addEventListener('click', () => pick(b.dataset.l)));
if (play) play.addEventListener('click', () => {
  mode = 'explode';
  if (sel) pick(sel);
  go((anim ? anim.to : v) > 0.5 ? 0 : 1);
});
if (batBtn) batBtn.addEventListener('click', () => {
  if (sel) { sel = ''; items.forEach(b => b.setAttribute('aria-pressed', 'false')); }
  mode = 'swap';
  v = 0;
  go(1, 6800, true);
});
range.addEventListener('input', () => { anim = null; v = +range.value; label(); draw(); });

let drag = null;
canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); if (anim) anim.spin = false; });
canvas.addEventListener('pointermove', e => { if (!drag) return; yaw -= (e.clientX - drag[0]) * 0.008; if (e.pointerType === 'mouse') pitch = Math.max(-0.6, Math.min(1.35, pitch + (e.clientY - drag[1]) * 0.008)); drag = [e.clientX, e.clientY]; draw(); });
['pointerup', 'pointercancel'].forEach(n => canvas.addEventListener(n, () => { drag = null; }));
canvas.addEventListener('webglcontextlost', () => { box.classList.remove('on'); box.querySelector('.in-c').hidden = true; });

new ResizeObserver(() => { gl.setSize(stage.clientWidth, stage.clientHeight, false); draw(); }).observe(stage);
gl.setSize(stage.clientWidth, stage.clientHeight, false);
paint(performance.now());
box.classList.add('on');
box.querySelector('.in-c').hidden = false;

const io = new IntersectionObserver(e => {
  if (e[0].isIntersecting) {
    io.disconnect();
    setTimeout(() => { if (v === 0 && !anim && !calm) { mode = 'swap'; go(1, 6800, true); } }, 450);
  }
}, { threshold: 0.45 });
io.observe(stage);
})();
