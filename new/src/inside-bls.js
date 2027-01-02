/* Замена батарейки через боковую заглушку и устройство узла питания ДУТ BLS */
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
const key = light(0xffffff, 3.4, 80, 180, 130);
light(0x9ed2dc, 1.2, -120, 50, -90);
light(0x47d7c8, 2.8, 70, 70, -130);
light(0xbbddff, 1.4, 0, -110, 60);
key.castShadow = true;
key.shadow.mapSize.setScalar(small ? 1024 : 2048);
Object.assign(key.shadow.camera, { left: -160, right: 160, top: 180, bottom: -180, far: 500 });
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

const LAYER_MAP = { endcap: 'plug', plug: 'sleeve', sleeve: 'sleeve', bat: 'bat', cap: 'housing', screw: 'housing', base: 'housing', seal: 'housing', probe: 'housing' };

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
    x.save(); x.translate(150 + n * 340, 140); x.rotate(Math.PI / 2);
    x.fillStyle = '#28c4b8'; x.font = 'bold 56px Arial'; x.fillText('DuoTEC', 0, 0);
    x.fillStyle = '#e7edf0'; x.font = 'bold 34px Arial'; x.fillText('ER14505  3.6V', 0, 48);
    x.restore();
  }
});

// Обёртка для вращения заглушки и внутренней стенки вокруг оси бокового канала (X=0, Y=12.5+35, Z=...)
const PORT_Y = 12.5 + 35;
const meshes = [];
const raw = Uint8Array.from(atob(D.bin), c => c.charCodeAt(0)).buffer;
const [mx, my, mz] = D.min, [sx, sy, sz] = D.span;
let o = 0;

for (const [partType, color, nv, nf] of D.parts) {
  const V = new Uint16Array(raw, o, nv * 3); o += nv * 6;
  const N = new Int8Array(raw, o, nv * 3); o += nv * 3 + (nv * 3) % 2;
  const F = new Uint16Array(raw, o, nf * 3); o += nf * 6;

  const isRotPart = partType === 'plug' || partType === 'sleeve';
  const P = new Float32Array(nv * 3), Q = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i += 3) {
    const x = mx + (V[i] / 65535) * sx;
    const y = my + (V[i + 1] / 65535) * sy;
    const z = mz + (V[i + 2] / 65535) * sz;
    // Центрируем plug и sleeve относительно оси канала (X=0, Y=PORT_Y) для точного выкручивания
    P[i] = x;
    P[i + 1] = (z + 35) - (isRotPart ? PORT_Y : 0);
    P[i + 2] = -y;
    Q[i] = N[i] / 127; Q[i + 1] = N[i + 2] / 127; Q[i + 2] = -N[i + 1] / 127;
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(P, 3));
  geo.setAttribute('normal', new T.BufferAttribute(Q, 3));
  geo.setIndex(new T.BufferAttribute(F, 1));

  let mat;
  if (partType === 'cap' || partType === 'base') {
    mat = new T.MeshPhysicalMaterial({ color: 0x1e232b, roughness: 0.44, metalness: 0.08, clearcoat: 0.18, clearcoatRoughness: 0.42, envMapIntensity: 0.68, side: T.DoubleSide });
  } else if (partType === 'probe') {
    mat = new T.MeshStandardMaterial({ color: 0xc2cbd4, roughness: 0.25, metalness: 0.86, envMapIntensity: 1.25, side: T.DoubleSide });
  } else if (partType === 'seal') {
    mat = new T.MeshStandardMaterial({ color: 0xd92b2b, roughness: 0.5, metalness: 0.02, envMapIntensity: 0.5, side: T.DoubleSide });
  } else if (partType === 'plug') {
    mat = new T.MeshStandardMaterial({ color: 0xd99b38, roughness: 0.26, metalness: 0.85, envMapIntensity: 1.2, side: T.DoubleSide });
  } else if (partType === 'sleeve') {
    mat = new T.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.3, metalness: 0.78, envMapIntensity: 1.15, side: T.DoubleSide });
  } else if (partType === 'bat') {
    mat = new T.MeshStandardMaterial({ color: 0x28c4b8, roughness: 0.34, metalness: 0.25, envMapIntensity: 0.9, side: T.DoubleSide });
  } else {
    mat = new T.MeshStandardMaterial({ color: 0x525b66, roughness: 0.28, metalness: 0.85, envMapIntensity: 1.1, side: T.DoubleSide });
  }

  const m = new T.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  if (isRotPart) m.position.y = PORT_Y;
  m.userData = { part: partType, l: LAYER_MAP[partType], baseY: isRotPart ? PORT_Y : 0, o: 1 };
  root.add(m);
  meshes.push(m);
}

// Чёрный резиновый уплотнитель (NBR O-ring) на фитинге Camozzi
const fitRing = new T.Mesh(
  new T.TorusGeometry(9.6, 1.1, 16, 48),
  new T.MeshStandardMaterial({ color: 0x16181d, roughness: 0.65, metalness: 0.05 })
);
fitRing.position.set(0, PORT_Y, 47.2);
fitRing.userData = { part: 'plug', l: 'sleeve', baseY: PORT_Y, baseZ: 47.2, o: 1 };
root.add(fitRing);
meshes.push(fitRing);

// Торцевая заглушка (наружная пробка с внутренним шестигранником)
const endCapGeo = new T.CylinderGeometry(9.8, 9.8, 4.5, 32);
endCapGeo.rotateX(Math.PI / 2);
const endCap = new T.Mesh(
  endCapGeo,
  new T.MeshStandardMaterial({ color: 0x2a303a, roughness: 0.38, metalness: 0.45 })
);
endCap.position.set(0, PORT_Y, 54.5);
endCap.userData = { part: 'endcap', l: 'plug', baseY: PORT_Y, baseZ: 54.5, o: 1 };
root.add(endCap);
meshes.push(endCap);

// Фирменная этикетка DuoTEC на крышке: MAC-адрес, QR-код и полярность батарейки
const lidLabel = new T.Mesh(
  new T.PlaneGeometry(31, 35),
  new T.MeshBasicMaterial({
    transparent: true, depthWrite: false,
    map: printTex(1024, 1024, x => {
      x.fillStyle = '#141920';
      x.beginPath(); x.roundRect(48, 80, 928, 864, 72); x.fill();
      x.strokeStyle = 'rgba(40, 196, 184, 0.16)'; x.lineWidth = 3;
      for (let g = 150; g <= 880; g += 68) {
        x.beginPath(); x.moveTo(80, g); x.lineTo(944, g); x.stroke();
      }
      x.strokeStyle = '#28c4b8'; x.lineWidth = 7;
      x.beginPath(); x.roundRect(48, 80, 928, 864, 72); x.stroke();
      // Логотип и модель
      x.fillStyle = '#28c4b8'; x.font = 'bold 104px Arial'; x.textAlign = 'center'; x.fillText('DuoTEC', 512, 235);
      x.fillStyle = '#ffffff'; x.font = 'bold 118px Arial'; x.fillText('ДУТ BLS', 512, 365);
      x.fillStyle = '#9bb0c4'; x.font = 'bold 40px Arial'; x.fillText('BLE 5.0  ·  IP68', 512, 435);
      // QR-код (слева) и MAC + полярность (справа)
      const qx = 128, qy = 490, qs = 230, cell = 23;
      x.fillStyle = '#ffffff'; x.fillRect(qx - 10, qy - 10, qs + 20, qs + 20);
      x.fillStyle = '#11161d';
      for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) {
        const finder = (r < 3 && c < 3) || (r < 3 && c > 6) || (r > 6 && c < 3);
        if (finder || ((r * 7 + c * 13) % 3 === 0)) x.fillRect(qx + c * cell, qy + r * cell, cell - 1, cell - 1);
      }
      x.textAlign = 'left';
      x.fillStyle = '#28c4b8'; x.font = 'bold 34px Arial'; x.fillText('MAC ADDRESS', 410, 535);
      x.fillStyle = '#ffffff'; x.font = 'bold 38px monospace'; x.fillText('D4:A1:2B:08:4F:1C', 410, 588);
      // Полярность батареи
      x.strokeStyle = '#28c4b8'; x.lineWidth = 4;
      x.strokeRect(410, 625, 480, 96);
      x.fillStyle = '#28c4b8'; x.font = 'bold 52px Arial'; x.fillText('+', 434, 690);
      x.fillStyle = '#e2e8f0'; x.font = 'bold 34px Arial'; x.fillText('ER14505 3.6V', 510, 685);
      x.fillStyle = '#f87171'; x.font = 'bold 56px Arial'; x.fillText('−', 835, 690);
      // Полоса уровня телеметрии
      for (let b = 0; b < 5; b++) {
        x.fillStyle = b < 4 ? '#28c4b8' : 'rgba(40, 196, 184, 0.25)';
        x.fillRect(320 + b * 78, 825, 58, 22);
      }
    })
  })
);
lidLabel.rotation.x = -Math.PI / 2;
lidLabel.position.set(0, 25.55 + 35, 6);
lidLabel.userData = { part: 'cap', l: 'housing', baseY: 25.55 + 35, o: 1, label: 1 };
root.add(lidLabel);
meshes.push(lidLabel);

// Фирменная обёртка на батарее ER14505
const batBox = new T.Box3();
meshes.filter(m => m.userData.part === 'bat').forEach(m => batBox.expandByObject(m));
const bc = batBox.getCenter(new T.Vector3()), bsz = batBox.getSize(new T.Vector3());
const batWrap = new T.Mesh(
  new T.CylinderGeometry(7.35, 7.35, Math.max(bsz.x, bsz.z) - 2, 48, 1, true),
  new T.MeshStandardMaterial({ map: batTex, roughness: 0.35, metalness: 0.2, side: T.DoubleSide })
);
batWrap.position.copy(bc);
batWrap.rotation.x = Math.PI / 2;
batWrap.userData = { part: 'bat', l: 'bat', baseX: bc.x, baseY: bc.y, baseZ: bc.z, o: 1 };
root.add(batWrap);
meshes.push(batWrap);

const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const clamp = t => Math.min(1, Math.max(0, t));

let mode = 'swap'; // 'swap' | 'explode'
let v = 0, yaw = 0.58, pitch = 0.34, sel = '', anim = null, frame = 0;

const STEPS = [
  [0.18, '1/6 · Извлекаем торцевую заглушку'],
  [0.36, '2/6 · Отвинчиваем фитинг с резиновым уплотнителем'],
  [0.52, '3/6 · Вытаскиваем батарейку DuoTEC ER14505'],
  [0.70, '4/6 · Вставляем новую батарейку (+ / −)'],
  [0.85, '5/6 · Закручиваем фитинг с резиновым уплотнителем'],
  [1.01, '6/6 · Вставляем торцевую заглушку — IP68']
];

const applySwap = t => {
  // 1) Торцевая заглушка (0..0.18 извлечение, 0.85..1.00 установка обратно)
  const cOut = ease(clamp(t / 0.18));
  const cIn = ease(clamp((t - 0.85) / 0.15));
  const capZ = 48 * (cOut - cIn);
  const capY = -20 * (cOut - cIn);

  // 2) Фитинг с резиновым уплотнителем (0.18..0.36 отвинчивание, 0.70..0.85 закручивание)
  const sOut = ease(clamp((t - 0.18) / 0.18));
  const sIn = ease(clamp((t - 0.70) / 0.15));
  const fitZ = 66 * (sOut - sIn);
  const fitRot = Math.PI * 4 * (sOut - sIn);

  // 3) Батарейка DuoTEC ER14505 (0.36..0.52 вытаскивание, 0.52..0.70 установка новой)
  const bOut = ease(clamp((t - 0.36) / 0.16));
  const bIn = ease(clamp((t - 0.52) / 0.18));
  let batZ = 0, batY = 0, batGlow = 0;
  if (t < 0.52) {
    batZ = 108 * bOut;
    batY = 6 * bOut;
    batGlow = t > 0.36 ? 0.3 : 0;
  } else {
    batZ = 108 * (1 - bIn);
    batY = 6 * (1 - bIn);
    batGlow = t < 0.70 ? 0.55 : 0;
  }

  for (const m of meshes) {
    const p = m.userData.part;
    m.position.set(m === batWrap ? bc.x : 0, m.userData.baseY || 0, m === batWrap ? bc.z : m === lidLabel ? 6 : (m.userData.baseZ || 0));
    m.rotation.set(m === batWrap ? Math.PI / 2 : m === lidLabel ? -Math.PI / 2 : 0, 0, 0);
    if (p === 'endcap') {
      m.position.z += capZ;
      m.position.y += capY;
    } else if (p === 'plug' || p === 'sleeve') {
      m.position.z += fitZ;
      m.rotation.z = fitRot;
    } else if (p === 'bat') {
      m.position.z += batZ;
      m.position.y += batY;
      if (m.material.emissive) m.material.emissive.setHex(batGlow > 0.4 ? 0x168f84 : 0xb45309).multiplyScalar(batGlow);
    }
  }

  if (stepEl) {
    if (t > 0.01 && t < 0.99) {
      stepEl.hidden = false;
      stepEl.textContent = (STEPS.find(s => t < s[0]) || STEPS[5])[1];
    } else {
      stepEl.hidden = true;
    }
  }
};

const applyExplode = t => {
  if (stepEl) stepEl.hidden = true;
  const k = ease(clamp(t));
  for (const m of meshes) {
    const p = m.userData.part;
    m.position.set(m === batWrap ? bc.x : 0, m.userData.baseY || 0, m === batWrap ? bc.z : m === lidLabel ? 6 : (m.userData.baseZ || 0));
    m.rotation.set(m === batWrap ? Math.PI / 2 : m === lidLabel ? -Math.PI / 2 : 0, 0, 0);
    if (m.material.emissive) m.material.emissive.setHex(0);
    if (p === 'bat') m.position.z += 36 * k;
    else if (p === 'plug' || p === 'sleeve') m.position.z += 62 * k;
    else if (p === 'endcap') m.position.z += 88 * k;
  }
};

const paint = now => {
  frame = 0; let more = false;
  if (anim) {
    const k = clamp((now - anim.t0) / anim.ms);
    v = anim.from + (anim.to - anim.from) * k;
    if (anim.spin) yaw = 0.58 + Math.sin(k * Math.PI) * 0.25;
    range.value = v;
    range.setAttribute('aria-valuetext', Math.round(v * 100) + '%');
    if (k < 1) more = true; else { anim = null; label(); }
  }

  if (mode === 'swap') applySwap(v); else applyExplode(v);

  for (const m of meshes) {
    const u = m.userData;
    let aim = 1;
    if (sel) {
      if (sel === u.l) aim = 1;
      else if ((sel === 'bat' || sel === 'sleeve') && u.l === 'housing') aim = 0.28;
      else aim = 0.14;
    }
    if (Math.abs(u.o - aim) > 0.01) { u.o += (aim - u.o) * 0.16; more = true; } else u.o = aim;
    const f = u.o < 1, mt = m.material;
    if (!u.label && mt.transparent !== f) { mt.transparent = f; mt.depthWrite = !f; mt.needsUpdate = true; }
    mt.opacity = u.o;
    m.castShadow = !u.label && u.o > 0.6;
  }

  const w = canvas.clientWidth, h = canvas.clientHeight;
  const e = ease(clamp(v));
  const dist = (275 + 70 * e) * Math.max(1, 1.12 / (w / h));
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, 12 + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
  cam.lookAt(0, 8, 25 * e);
  gl.render(scene, cam);
  if (more) draw();
};

const draw = () => { frame ||= requestAnimationFrame(paint); };
const label = () => {
  const open = anim ? anim.to > 0.5 : v > 0.5;
  if (play) play.textContent = mode === 'explode' && open ? play.dataset.b : play.dataset.a;
  if (batBtn) batBtn.setAttribute('aria-pressed', mode === 'swap' && (!!anim || v > 0.01));
};

const go = (to, ms = 2600, spin = true) => {
  anim = { from: v, to, ms: calm ? 1 : Math.max(400, ms * Math.abs(to - v)), t0: performance.now(), spin: spin && !calm };
  label(); draw();
};

const pick = l => {
  mode = 'explode';
  sel = sel === l ? '' : l;
  items.forEach(b => b.setAttribute('aria-pressed', b.dataset.l === sel));
  if (sel && v < 0.99) go(1, 1400, false);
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
  go(1, 8400, true);
});
range.addEventListener('input', () => { anim = null; v = +range.value; label(); draw(); });

let drag = null;
canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); if (anim) anim.spin = false; });
canvas.addEventListener('pointermove', e => { if (!drag) return; yaw -= (e.clientX - drag[0]) * 0.008; if (e.pointerType === 'mouse') pitch = Math.max(-0.5, Math.min(1.3, pitch + (e.clientY - drag[1]) * 0.008)); drag = [e.clientX, e.clientY]; draw(); });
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
    setTimeout(() => { if (v === 0 && !anim && !calm) { mode = 'swap'; go(1, 8400, true); } }, 450);
  }
}, { threshold: 0.45 });
io.observe(stage);
})();
