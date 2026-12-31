
/* ---------- технические блоки: подсветка по кругу и поиск CAN-программы ---------- */
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('[data-dc]').forEach(root => {
    const items = [...root.querySelectorAll('[data-i]')], n = Math.max(...items.map(x => +x.dataset.i)) + 1, btn = root.querySelector('[data-pause]'), rig = root.hasAttribute('data-rig');
    let k = 0, timer, seen = false, paused = still, hold = false;
    const show = i => {
      k = i; items.forEach(x => { const j = +x.dataset.i; x.classList.toggle('on', j === k); if (rig) x.classList.toggle('was', j < k && j >= 6 && k >= 6); });
      root.dataset.k = k;
    };
    const run = () => { clearTimeout(timer); if (seen && !paused && !hold && !document.hidden) timer = setTimeout(() => { show((k + 1) % n); run(); }, rig && k >= 6 ? 1500 : 1900); };
    const label = () => { root.classList.toggle('paused', paused); btn.setAttribute('aria-label', paused ? btn.dataset.r : btn.dataset.p); };
    btn.hidden = false; label(); show(0);
    btn.addEventListener('click', () => { paused = !paused; label(); if (!paused) show((k + 1) % n); run(); });
    root.addEventListener('pointerover', e => { const x = e.pointerType === 'mouse' && e.target.closest('[data-i]'); hold = !!x; if (x) show(+x.dataset.i); run(); });
    root.addEventListener('pointerleave', () => { hold = false; run(); });
    root.querySelectorAll('[data-l][aria-pressed]').forEach(b => b.addEventListener('click', () => {
      root.querySelectorAll('[data-l][aria-pressed]').forEach(x => x.setAttribute('aria-pressed', x === b));
      root.querySelectorAll('p[data-l]').forEach(p => { p.hidden = p.dataset.l !== b.dataset.l; });
      root.querySelector('.rig-w').dataset.w = b.dataset.l;
    }));
    new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; root.classList.toggle('seen', seen); run(); }, { threshold: .2 }).observe(root);
    document.addEventListener('visibilitychange', run);
  });

  const cf = document.getElementById('can-find'); if (!cf) return;
  const $ = s => cf.querySelector(s), T = JSON.parse(cf.dataset.t), brand = $('#cf-b'), q = $('#cf-s'), list = $('.cf-l'), det = $('.cf-d'), cnt = $('.cf-n'), more = $('[data-more]');
  const RU = T.ru, fold = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[–—]/g, '-');
  const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  let data, hits = [], max = 12, cur = -1, wait, auto = true;   // auto: марку для примера подставил сайт, а не посетитель
  const name = x => `${x[0]} ${x[1]}`.trim();
  const card = i => {
    const x = data[i], fit = T.dev.filter(d => d[2] >= x[6] && (!(x[5] & 4) || d[3]));
    det.innerHTML = `<h3>${esc(name(x))}${x[2] ? ` <small>${esc(x[2])}</small>` : ''}</h3><p class="cf-g"><span>${T.prog}</span><b>${x[3]}</b></p>
<h4>${T.reads} <small>${x[4]}</small></h4>${x[7].length ? `<ul class="cf-p">${x[7].map(j => `<li>${T.p[j]}</li>`).join('')}</ul>` : ''}${x[4] > x[7].length ? `<p class="note">${x[7].length ? T.extra.replace('{0}', x[4] - x[7].length) : T.none}</p>` : ''}
${x[8] ? `<h4>${T.cmd}</h4><ul class="cf-p cmd">${x[8].map(j => `<li>${T.c[j]}</li>`).join('')}</ul>` : ''}
<h4>${T.fit}</h4><p class="tags">${fit.map(d => `<a href="${cf.dataset.root}catalog/${d[0]}/">${d[1]}</a>`).join('')}</p>
${x[5] & 3 ? `<p class="cf-s">${x[5] & 1 && x[5] & 2 ? T.both : x[5] & 1 ? T.schema : T.points}</p>` : ''}
<div class="acts"><a class="btn pri" href="${cf.dataset.root}about/?m=${encodeURIComponent(`DuoTEC CAN: ${name(x)} ${x[2]}, ${T.prog.toLowerCase()} ${x[3]}`)}#contacts">${T.ask}</a><a class="btn" href="${T.url}" target="_blank" rel="noopener">${T.open}</a></div>`;
  };
  const draw = () => {
    list.innerHTML = hits.slice(0, max).map(i => { const x = data[i]; return `<li><button type="button" data-v="${i}" aria-pressed="${i === cur}"><b>${esc(name(x))}</b><span>${esc(x[2])}</span><i>${T.no} ${x[3]}</i></button></li>`; }).join('');
    more.hidden = hits.length <= max;
    cnt.textContent = `${T.found}: ${hits.length}`;
  };
  const find = () => {
    const w = fold(q.value).split(/[\s,]+/).filter(Boolean).map(s => [s, ...Object.keys(RU).filter(r => s.length > 1 && r.startsWith(s)).flatMap(r => RU[r].map(fold))]);
    // сначала слова, которые начинаются с запроса, и только потом совпадения внутри слова
    const by = test => data.map((x, i) => i).filter(i => (!brand.value || data[i][0] === brand.value) && w.every(a => a.some(s => test(data[i].s, s))));
    hits = by((t, s) => (' ' + t).includes(' ' + s)); if (!hits.length) hits = by((t, s) => t.includes(s));
    max = 12; if (!hits.includes(cur)) cur = hits.length ? hits[0] : -1;
    draw();
    if (cur >= 0) card(cur); else det.innerHTML = `<h3>${T.empty}</h3><p>${T.log}</p><div class="acts"><a class="btn pri" href="#log">${T.how}</a></div>`;
  };
  const start = () => { if (data) return; data = window.DTCAN.v; data.forEach(x => { x.s = fold(`${x[0]} ${x[1]} ${x[2]}`); }); brand.value = /^(ru|kk)/.test(document.documentElement.lang) ? 'Kamaz' : 'Scania'; if (q.value) brand.value = ''; find(); };
  const load = () => { if (load.on) return; load.on = 1; const s = document.createElement('script'); s.src = cf.dataset.src; s.onload = start; s.onerror = () => { cnt.innerHTML = `<a href="${T.url}">${T.open}</a>`; }; document.head.append(s); };
  brand.addEventListener('change', () => { auto = false; if (data) { cur = -1; find(); } });
  q.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => { if (!data) return; if (auto && q.value.trim()) { brand.value = ''; auto = false; } cur = -1; find(); }, 120); });
  list.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; cur = +b.dataset.v; list.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x === b)); card(cur); if (innerWidth < 901) det.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); });
  more.addEventListener('click', () => { const from = max; max += 24; draw(); list.querySelectorAll('[data-v]')[from]?.focus(); });
  new IntersectionObserver((e, o) => { if (e.at(-1).isIntersecting) { o.disconnect(); load(); } }, { rootMargin: '600px' }).observe(cf);
})();
