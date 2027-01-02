/* Анимированная инструкция замены батарейки ДУТ BLS на базе конструкторских иллюстраций */
(() => {
const box = document.getElementById('inside');
if (!box || box.dataset.model !== 'bls') return;
const stage = box.querySelector('.in-s'), canvas = stage.querySelector('canvas'), range = box.querySelector('input');
const play = box.querySelector('[data-play]'), stepEl = box.querySelector('.in-step');
const items = [...box.querySelectorAll('[data-l]')];
const ctx = canvas.getContext('2d');
if (!ctx) return;

const base = box.dataset.assets || '../../assets/';
const loadImg = name => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = no;
  i.src = `${base}${name}.webp?${box.dataset.v}`;
});

Promise.all([
  loadImg('dut-bls-anim-closed'),
  loadImg('dut-bls-anim-open'),
  loadImg('dut-bls-anim-bat'),
  loadImg('dut-bls-anim-fit'),
  loadImg('dut-bls-anim-plug')
]).then(([imgClosed, imgOpen, imgBat, imgFit, imgPlug]) => {
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const clamp = t => Math.min(1, Math.max(0, t));

  // Координаты в единой сетке 864x1152 (сдвинутой в область 45..825 x 244..1034)
  const OX = 45, OY = 244, SW = 780, SH = 790;
  // Позиции спрайтов в полностью разобранном виде (относительно OX, OY):
  const POS = {
    body: { x: 0, y: 0 },
    bat:  { x: 404 - OX, y: 435 - OY },
    fit:  { x: 572 - OX, y: 550 - OY },
    plug: { x: 712 - OX, y: 645 - OY }
  };
  // Точка входа в торец корпуса (центр резьбового отверстия)
  const PORT = { x: 356 - OX, y: 468 - OY };
  // Векторы смещения от порта к разобранной позиции
  const VEC = {
    bat:  { x: POS.bat.x - (PORT.x - 10),  y: POS.bat.y - (PORT.y - 30) },
    fit:  { x: POS.fit.x - (PORT.x - 18),  y: POS.fit.y - (PORT.y - 25) },
    plug: { x: POS.plug.x - (PORT.x - 8),  y: POS.plug.y - (PORT.y - 12) }
  };

  let v = 0, sel = '', playing = false, t0 = 0, frame = 0;
  const DUR = 7600;

  const STEPS = [
    [0.18, '1/6 · Извлекаем торцевую заглушку ①'],
    [0.36, '2/6 · Отвинчиваем фитинг с резиновым уплотнителем ②'],
    [0.52, '3/6 · Вытаскиваем батарейку DuoTEC 3,6 В ③'],
    [0.70, '4/6 · Вставляем новую батарейку (+ / −)'],
    [0.85, '5/6 · Закручиваем фитинг с резиновым уплотнителем ②'],
    [1.01, '6/6 · Вставляем торцевую заглушку ① — IP68']
  ];

  const badge = (cx, cy, num, active) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fillStyle = active ? '#28c4b8' : '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = active ? '#0f766e' : '#334155';
    ctx.stroke();
    ctx.fillStyle = active ? '#042f2e' : '#0f172a';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(num, cx, cy + 1);
    ctx.restore();
  };

  const paint = now => {
    frame = 0;
    if (playing) {
      v = ((now - t0) % DUR) / DUR;
      range.value = v;
      range.setAttribute('aria-valuetext', Math.round(v * 100) + '%');
    }

    const dpr = Math.min(devicePixelRatio || 1, 2);
    const cw = stage.clientWidth, ch = stage.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);

    const pad = 24;
    const scale = Math.min((cw - pad * 2) / SW, (ch - pad * 2 - 44) / SH);
    const ox = (cw - SW * scale) / 2;
    const oy = (ch - 44 - SH * scale) / 2 + 8;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // Фазы 0..1:
    // 0..0.18: выдвижение заглушки (1)
    // 0.18..0.36: отвинчивание фитинга (2)
    // 0.36..0.52: извлечение батарейки (3)
    // 0.52..0.70: установка новой батарейки (3)
    // 0.70..0.85: закручивание фитинга (2)
    // 0.85..1.00: установка заглушки (1)
    const pPlug = v < 0.5 ? ease(clamp(v / 0.18)) : 1 - ease(clamp((v - 0.85) / 0.15));
    const pFit  = v < 0.5 ? ease(clamp((v - 0.18) / 0.18)) : 1 - ease(clamp((v - 0.70) / 0.15));
    const pBat  = v < 0.5 ? ease(clamp((v - 0.36) / 0.16)) : 1 - ease(clamp((v - 0.52) / 0.18));

    const openBlend = clamp(pPlug * 4);

    // Осевая пунктирная линия при разборке
    if (pPlug > 0.05) {
      ctx.save();
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(PORT.x, PORT.y);
      ctx.lineTo(PORT.x + VEC.plug.x * pPlug + 35, PORT.y + VEC.plug.y * pPlug + 20);
      ctx.stroke();
      ctx.restore();
    }

    // 1. Корпус датчика (плавный переход от закрытого к открытому торцу)
    if (openBlend < 1) {
      ctx.globalAlpha = 1 - openBlend;
      ctx.drawImage(imgClosed, 0, 0);
    }
    if (openBlend > 0) {
      ctx.globalAlpha = openBlend;
      ctx.drawImage(imgOpen, 0, 0);
    }
    ctx.globalAlpha = 1;

    // 2. Батарейка DuoTEC 3.6V (3)
    if (openBlend > 0.15) {
      const bx = (PORT.x - 10) + VEC.bat.x * pBat;
      const by = (PORT.y - 30) + VEC.bat.y * pBat;
      ctx.save();
      ctx.globalAlpha = clamp(pBat * 2.2) * (sel && sel !== 'bat' ? 0.35 : 1);
      ctx.drawImage(imgBat, bx, by);
      if (pBat > 0.6) badge(bx + 108, by - 12, '3', sel === 'bat' || (v >= 0.36 && v < 0.70));
      ctx.restore();
    }

    // 3. Фитинг Camozzi с резиновым уплотнителем (2)
    if (openBlend > 0.1) {
      const fx = (PORT.x - 18) + VEC.fit.x * pFit;
      const fy = (PORT.y - 25) + VEC.fit.y * pFit;
      const spin = (v >= 0.18 && v < 0.36) || (v >= 0.70 && v < 0.85) ? Math.sin(v * Math.PI * 18) * 0.08 : 0;
      ctx.save();
      ctx.globalAlpha = clamp(pFit * 2.4) * (sel && sel !== 'fit' ? 0.35 : 1);
      ctx.translate(fx + 67, fy + 82);
      ctx.rotate(spin);
      ctx.drawImage(imgFit, -67, -82);
      ctx.restore();
      if (pFit > 0.6) badge(fx + 52, fy + 185, '2', sel === 'fit' || (v >= 0.18 && v < 0.36) || (v >= 0.70 && v < 0.85));
    }

    // 4. Торцевая заглушка (1)
    if (openBlend > 0.05) {
      const px = (PORT.x - 8) + VEC.plug.x * pPlug;
      const py = (PORT.y - 12) + VEC.plug.y * pPlug;
      ctx.save();
      ctx.globalAlpha = clamp(pPlug * 2.5) * (sel && sel !== 'plug' ? 0.35 : 1);
      ctx.drawImage(imgPlug, px, py);
      if (pPlug > 0.6) badge(px + 52, py + 140, '1', sel === 'plug' || v < 0.18 || v >= 0.85);
      ctx.restore();
    }

    ctx.restore();

    if (stepEl) {
      if (v > 0.01 && v < 0.99) {
        stepEl.hidden = false;
        stepEl.textContent = (STEPS.find(s => v < s[0]) || STEPS[5])[1];
      } else {
        stepEl.hidden = true;
      }
    }

    if (playing) draw();
  };

  const draw = () => { frame ||= requestAnimationFrame(paint); };
  const setPlay = on => {
    playing = on;
    if (on) t0 = performance.now() - v * DUR;
    if (play) play.textContent = on ? play.dataset.b : play.dataset.a;
    draw();
  };

  if (play) play.addEventListener('click', () => setPlay(!playing));
  range.addEventListener('input', () => { playing = false; if (play) play.textContent = play.dataset.a; v = +range.value; draw(); });

  const STEP_V = { plug: 0.16, fit: 0.34, bat: 0.50 };
  items.forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.l;
    sel = sel === k ? '' : k;
    items.forEach(x => x.setAttribute('aria-pressed', x.dataset.l === sel));
    if (sel) {
      playing = false;
      if (play) play.textContent = play.dataset.a;
      v = STEP_V[sel] ?? 0.5;
      range.value = v;
    }
    draw();
  }));

  new ResizeObserver(() => draw()).observe(stage);
  box.classList.add('on');
  box.querySelector('.in-c').hidden = false;
  paint(performance.now());

  const io = new IntersectionObserver(e => {
    if (e[0].isIntersecting) {
      io.disconnect();
      if (!calm) setTimeout(() => setPlay(true), 350);
    }
  }, { threshold: 0.35 });
  io.observe(stage);
});
})();
