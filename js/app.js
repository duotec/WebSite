/**
 * DuoTEC (duotec.ru) — Main Application Controller (v3)
 * Hash router, full RU/EN/ES/KZ i18n, Light/Dark theme,
 * live telemetry simulator, real Equal Earth coverage map,
 * 3-mode comparison studio, interactive connectors, PDP, and global search.
 */
(function () {
  'use strict';

  const D = window.DUOTEC_DATA;
  const I18N = window.DUOTEC_I18N;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const state = {
    lang: 'ru',
    dtmFilter: 'all',
    dtaFilter: 'all',
    newsFilter: 'all',
    compareMode: 'series',
    compareModelSeries: 'all',
    compareCustom: ['dtm-a4-max', 'dtm-b2', 'dtm-mc', 'dtm-mf'],
    diffOnly: false,
    activeRegion: 'all',
    activePlaceId: 'moscow',
    searchIndex: [],
    searchResults: [],
    searchIdx: 0
  };

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('is-show'), 3400);
  }

  function getSpec(p, key) {
    if (!p || !p.specs) return '—';
    const hit = p.specs.find(([k]) => k.toLowerCase() === key.toLowerCase());
    return hit ? hit[1] : '—';
  }

  // ================= HARDWARE SVG VISUALS =================
  function dtaClusterSvg() {
    return `<svg viewBox="0 0 380 200" aria-hidden="true">
      <defs>
        <linearGradient id="dtaS1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/></linearGradient>
        <linearGradient id="dtaAccent" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#10b981"/></linearGradient>
      </defs>
      <path d="M110 105 C140 105, 146 80, 165 80" fill="none" stroke="url(#dtaAccent)" stroke-width="2" stroke-dasharray="5 4"/>
      <path d="M235 80 C254 80, 260 105, 280 105" fill="none" stroke="url(#dtaAccent)" stroke-width="2" stroke-dasharray="5 4"/>
      <rect x="34" y="70" width="76" height="68" rx="14" fill="url(#dtaS1)" stroke="#0ea5e9" stroke-width="2"/>
      <text x="72" y="102" text-anchor="middle" fill="#fff" font-family="JetBrains Mono,monospace" font-size="14" font-weight="700">BCS</text>
      <text x="72" y="119" text-anchor="middle" fill="#7dd3fc" font-family="JetBrains Mono,monospace" font-size="9">CAN 2.0</text>
      <circle cx="198" cy="84" r="36" fill="url(#dtaS1)" stroke="#10b981" stroke-width="2"/>
      <circle cx="198" cy="84" r="27" fill="none" stroke="rgba(16,185,129,.35)" stroke-width="1"/>
      <text x="198" y="82" text-anchor="middle" fill="#fff" font-family="JetBrains Mono,monospace" font-size="13" font-weight="700">BTS v6</text>
      <text x="198" y="98" text-anchor="middle" fill="#6ee7b7" font-family="JetBrains Mono,monospace" font-size="9">±0.3 °C</text>
      <rect x="280" y="54" width="60" height="32" rx="9" fill="url(#dtaS1)" stroke="#0ea5e9" stroke-width="2"/>
      <text x="310" y="74" text-anchor="middle" fill="#fff" font-family="JetBrains Mono,monospace" font-size="12" font-weight="700">HLS</text>
      <rect x="305" y="86" width="10" height="78" rx="4" fill="#334155" stroke="#64748b"/>
      <rect x="308" y="112" width="4" height="48" rx="2" fill="#10b981"/>
    </svg>`;
  }

  function productSvg(key, p) {
    if (D.photos?.product?.[key]) {
      return `<img src="${D.photos.product[key][0]}" alt="${esc(p.name)}" loading="lazy">`;
    }
    if (p.seriesId === 'dtm-m' || key === 'dtm-m') {
      return `<img src="assets/dtm-m-front.webp" alt="${esc(p.name)}" loading="lazy">`;
    }
    const isBeacon = p.seriesId === 'dtm-x' || key === 'dtm-x';
    const isDta = p.type === 'dta';
    const badge = isDta ? 'DTA' : (p.tag || 'DTM');
    if (isBeacon) {
      return `<svg viewBox="0 0 240 150" aria-hidden="true">
        <circle cx="120" cy="75" r="46" fill="#0f172a" stroke="#0ea5e9" stroke-width="2.5"/>
        <circle cx="120" cy="75" r="34" fill="none" stroke="rgba(16,185,129,.45)" stroke-dasharray="4 4"/>
        <text x="120" y="72" text-anchor="middle" fill="#fff" font-family="JetBrains Mono,monospace" font-size="14" font-weight="700">${esc(p.name)}</text>
        <text x="120" y="88" text-anchor="middle" fill="#7dd3fc" font-family="JetBrains Mono,monospace" font-size="9">${esc(badge)}</text>
      </svg>`;
    }
    return `<svg viewBox="0 0 260 150" aria-hidden="true">
      <rect x="44" y="38" width="172" height="74" rx="14" fill="#0f172a" stroke="${isDta ? '#10b981' : '#0ea5e9'}" stroke-width="2.2"/>
      <rect x="56" y="50" width="148" height="50" rx="8" fill="#16233b" stroke="rgba(148,163,184,.22)"/>
      <text x="72" y="76" fill="#fff" font-family="JetBrains Mono,monospace" font-size="14" font-weight="700">${esc(p.name)}</text>
      <text x="72" y="92" fill="${isDta ? '#6ee7b7' : '#7dd3fc'}" font-family="JetBrains Mono,monospace" font-size="9">${esc(badge)}</text>
      <circle cx="182" cy="68" r="3.5" fill="#10b981"/><circle cx="194" cy="68" r="3.5" fill="#0ea5e9"/>
    </svg>`;
  }

  // ================= ROUTING =================
  function showPage(pageId, navKey) {
    const nav = $('#mainNav');
    if (nav) {
      nav.classList.add('is-closing');
      setTimeout(() => nav.classList.remove('is-closing'), 250);
    }
    toggleDrawer(false);

    $$('.page').forEach(p => p.classList.remove('is-active'));
    const target = document.getElementById(pageId);
    if (!target) return;
    target.classList.add('is-active');

    $$('.reveal', target).forEach(el => el.classList.add('is-in'));
    $$('.nav-link[data-nav]').forEach(a => a.classList.toggle('is-active', a.dataset.nav === navKey));
    window.scrollTo(0, 0);

    const meta = D.pages.find(pg => pg.id === pageId.replace('page-', ''));
    if (meta) document.title = `${meta.title} — DuoTEC`;
  }

  function handleRoute() {
    const raw = (window.location.hash || '#home').replace(/^#/, '');
    if (!raw || raw === 'home' || raw === 'home-eco') {
      showPage('page-home', raw === 'home-eco' ? 'eco' : '');
      if (raw === 'home-eco') {
        setTimeout(() => $('#home-eco')?.scrollIntoView({ behavior: 'smooth' }), 60);
      }
      return;
    }
    if (raw === 'catalog' || raw === 'equipment') { renderDtmCatalog(); return showPage('page-catalog', 'catalog'); }
    if (raw === 'catalog/dta' || raw === 'dta') { renderDtaCatalog(); return showPage('page-dta', 'catalog'); }
    if (raw.startsWith('catalog/')) {
      const sid = raw.slice('catalog/'.length);
      if (renderSeriesDetail(sid)) return showPage('page-series', 'catalog');
    }
    if (raw.startsWith('product/')) {
      const pid = raw.slice('product/'.length);
      if (renderProductPage(pid)) return showPage('page-product', 'catalog');
    }
    if (raw === 'compare') { renderCompare(); return showPage('page-compare', 'compare'); }
    if (raw === 'coverage') { renderMapInto('pageMapMount'); return showPage('page-coverage', 'coverage'); }
    if (raw === 'custom' || raw === 'custom-order') return showPage('page-custom', 'catalog');
    if (raw === 'partners') return showPage('page-partners', 'coverage');
    if (raw === 'news') { renderNewsPage(); return showPage('page-news', 'about'); }
    if (raw === 'about') return showPage('page-about', 'about');
    if (raw === 'contacts') return showPage('page-contacts', 'about');
    showPage('page-home', '');
  }

  // ================= I18N & THEME =================
  function applyLang(lang) {
    state.lang = I18N[lang] ? lang : 'ru';
    const dict = I18N[state.lang];
    document.documentElement.lang = state.lang === 'kz' ? 'kk' : state.lang;
    try { localStorage.setItem('duotec-lang', state.lang); } catch (e) {}
    const sel = $('#langSelect');
    if (sel) sel.value = state.lang;

    $$('[data-i18n]').forEach(el => {
      const k = el.dataset.i18n;
      if (dict[k]) el.innerHTML = dict[k];
    });
    $$('[data-i18n-placeholder]').forEach(el => {
      const k = el.dataset.i18nPlaceholder;
      if (dict[k]) el.placeholder = dict[k];
    });
    if ($('#page-compare')?.classList.contains('is-active')) renderCompare();
  }

  function toggleTheme() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const next = isDark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('duotec-theme', next); } catch (e) {}
  }

  function toggleDrawer(open) {
    const d = $('#drawer');
    if (!d) return;
    d.classList.toggle('is-open', open);
    d.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.style.overflow = open ? 'hidden' : '';
  }

  // ================= HERO & LIVE TELEMETRY SIMULATOR =================
  function initHeroParallax() {
    const stage = $('#heroStage');
    if (!stage || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const photos = $$('.hero-photo', stage);
    const tags = $$('.hero-tag', stage);
    stage.addEventListener('mousemove', e => {
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      photos.forEach((p, idx) => {
        const f = idx === 1 ? 14 : 7;
        const rot = p.classList.contains('hero-photo--back') ? ' rotate(8deg)' : p.classList.contains('hero-photo--sim') ? ' rotate(-7deg)' : '';
        p.style.transform = `translate3d(${x * f}px, ${y * f}px, 0)${rot}`;
      });
      tags.forEach((t, idx) => {
        const f = idx % 2 === 0 ? 18 : -14;
        t.style.transform = `translate3d(${x * f}px, ${y * 10}px, 0)`;
      });
    }, { passive: true });
    stage.addEventListener('mouseleave', () => {
      photos.forEach(p => { p.style.transform = ''; });
      tags.forEach(t => { t.style.transform = ''; });
    });
  }

  function initLiveTelemetry() {
    const path = $('#liveRoute');
    const done = $('#liveRouteDone');
    const car = $('#liveCar');
    if (!path || !car || typeof path.getTotalLength !== 'function') return;
    const len = path.getTotalLength();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let prog = 0;
    let tick = 0;
    function step() {
      prog = (prog + 1.3) % len;
      const pt = path.getPointAtLength(prog);
      car.setAttribute('transform', `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
      if (done) done.setAttribute('stroke-dasharray', `${prog.toFixed(1)} ${len.toFixed(1)}`);

      tick++;
      if (tick % 18 === 0) {
        const spd = Math.round(52 + Math.sin(prog * 0.025) * 34);
        const rpm = Math.round(1450 + spd * 24);
        const fuel = (78.2 - (prog / len) * 2.4).toFixed(1);
        const tmp = (-18.4 + Math.sin(prog * 0.02) * 0.6).toFixed(1);
        const lte = -68 - (tick % 9);
        const sats = 11 + (tick % 4);
        $('#gSpeed').innerHTML = `${spd}<span>км/ч</span>`;
        $('#bSpeed').style.width = `${Math.min(100, spd)}%`;
        $('#gRpm').innerHTML = `${rpm}<span>об/м</span>`;
        $('#bRpm').style.width = `${Math.min(100, rpm / 45)}%`;
        $('#gFuel').innerHTML = `${fuel}<span>%</span>`;
        $('#bFuel').style.width = `${fuel}%`;
        $('#gTemp').innerHTML = `${tmp}<span>°C</span>`;
        $('#bTemp').style.width = '64%';
        $('#gLte').innerHTML = `${lte}<span>дБм</span>`;
        $('#bLte').style.width = '78%';
        $('#gGnss').innerHTML = `${sats}<span>сп.</span>`;
        $('#bGnss').style.width = `${(sats / 15) * 100}%`;
        const lat = (55.748 + (pt.y / 380) * 0.015).toFixed(5);
        const lon = (37.592 + (pt.x / 640) * 0.028).toFixed(5);
        $('#liveCoords').textContent = `${lat}, ${lon}`;
      }
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // ================= CATALOG DTM & DTA =================
  function renderDtmCatalog() {
    const grid = $('#dtmSeriesGrid');
    if (!grid) return;
    const list = D.series.filter(s => {
      if (state.dtmFilter === 'all') return true;
      if (state.dtmFilter === '4g') return s.specs['GSM / Связь'].includes('4G');
      if (state.dtmFilter === 'can') return s.specs['CAN / CAN FD'] !== 'Нет';
      if (state.dtmFilter === 'wifi') return s.specs['Wi-Fi'] !== 'Нет';
      if (state.dtmFilter === 'beacon') return s.id === 'dtm-x';
      return true;
    });
    const cnt = $('#dtmCount');
    if (cnt) cnt.textContent = `Показано: ${list.length} из ${D.series.length}`;

    grid.innerHTML = list.map(s => `
      <a class="card card--hover series-card" href="#catalog/${s.id}">
        <div class="media">
          <span class="chip chip--brand badge">${esc(s.badge)}</span>
          ${productSvg(s.id, { name: s.shortName, seriesId: s.id })}
        </div>
        <div class="series-card__body">
          <div class="card-top">
            <span class="card-name">${esc(s.name)}</span>
            <span class="chip">${s.models.length} мод.</span>
          </div>
          <p>${esc(s.summary)}</p>
          <div class="chips">
            <span class="chip ${s.specs['GSM / Связь'].includes('4G') ? 'chip--brand' : ''}">${esc(s.specs['GSM / Связь'])}</span>
            <span class="chip">SIM: ${esc(s.specs['SIM-карты'])}</span>
            ${s.specs['CAN / CAN FD'] !== 'Нет' ? `<span class="chip chip--ok">${esc(s.specs['CAN / CAN FD'])}</span>` : ''}
            ${s.specs['RS-485'] !== 'Нет' ? `<span class="chip">RS-485</span>` : ''}
          </div>
          <div class="card-foot">
            <span class="muted">${esc(s.specs['Статус'])}</span>
            <span class="more">Открыть серию →</span>
          </div>
        </div>
      </a>
    `).join('');
  }

  function renderDtaCatalog() {
    const grid = $('#dtaGrid');
    if (!grid) return;
    const keys = Object.entries(D.products)
      .filter(([, p]) => p.type === 'dta' && (state.dtaFilter === 'all' || p.group === state.dtaFilter))
      .map(([k]) => k);
    const cnt = $('#dtaCount');
    if (cnt) cnt.textContent = `Показано: ${keys.length}`;

    grid.innerHTML = keys.map(k => renderProductCardHtml(k)).join('');
    renderCompatMatrix();
  }

  function renderProductCardHtml(key) {
    const p = D.products[key];
    if (!p) return '';
    const isArch = (p.status || '').toLowerCase().includes('снят');
    const chips = [];
    if (p.type === 'tracker') {
      const gsm = getSpec(p, 'Модуль GSM');
      const can = getSpec(p, 'CAN');
      const rs = getSpec(p, 'RS485');
      if (gsm !== '—') chips.push(`<span class="chip ${gsm.includes('4G') ? 'chip--brand' : ''}">${esc(gsm)}</span>`);
      if (can !== 'Нет' && can !== '—') chips.push(`<span class="chip chip--ok">CAN</span>`);
      if (rs !== 'Нет' && rs !== '—') chips.push(`<span class="chip">RS-485</span>`);
    } else {
      const iface = getSpec(p, 'Интерфейс') !== '—' ? getSpec(p, 'Интерфейс') : (getSpec(p, 'Интерфейсы') !== '—' ? getSpec(p, 'Интерфейсы') : getSpec(p, 'Тип связи'));
      const ip = getSpec(p, 'Защита корпуса');
      if (iface !== '—') chips.push(`<span class="chip chip--brand">${esc(iface.split('(')[0].trim())}</span>`);
      if (ip !== '—') chips.push(`<span class="chip chip--ok">${esc(ip.split('(')[0].trim())}</span>`);
    }
    return `
      <a class="card card--hover product-card ${isArch ? 'card--archived' : ''}" href="#product/${key}">
        <div class="media">
          <span class="chip ${isArch ? 'chip--warn' : 'chip--brand'} badge">${esc(p.tag || p.status || p.category)}</span>
          ${productSvg(key, p)}
        </div>
        <div class="product-card__body">
          <div class="card-top"><span class="card-name">${esc(p.name)}</span></div>
          <p>${esc(p.sub)}</p>
          <div class="chips">${chips.join('')}</div>
          <div class="card-foot">
            <span class="price ${p.price ? '' : 'price--none'}">${esc(p.price || p.status || 'Под заказ')}</span>
            <span class="more">Паспорт →</span>
          </div>
        </div>
      </a>
    `;
  }

  function renderCompatMatrix() {
    const el = $('#compatMatrix');
    if (!el) return;
    const seriesIds = ['dtm-l', 'dtm-a', 'dtm-b', 'dtm-c', 'dtm-c4', 'dtm-m'];
    const dtaKeys = Object.keys(D.compat);
    el.innerHTML = `
      <table class="matrix">
        <thead>
          <tr>
            <th style="text-align:left">Модуль DTA</th>
            ${seriesIds.map(sid => `<th>${esc(D.series.find(s => s.id === sid)?.shortName || sid)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${dtaKeys.map(k => {
            const p = D.products[k];
            const sup = D.compat[k] || [];
            return `
              <tr>
                <th><a href="#product/${k}" style="color:var(--link)">${esc(p.name)}</a><small>${esc(p.tag || '')}</small></th>
                ${seriesIds.map(sid => sup.includes(sid) ? `<td class="yes">✓</td>` : `<td class="no">—</td>`).join('')}
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
      <p style="padding:12px 16px;font-size:12.5px;color:var(--text-3)">${esc(D.compatNote)}</p>
    `;
  }

  // ================= SERIES DETAIL + CONNECTOR =================
  function renderSeriesDetail(seriesId) {
    const s = D.series.find(x => x.id === seriesId);
    const el = $('#page-series');
    if (!s || !el) return false;

    const photos = D.photos?.series?.[seriesId] || [];
    const galleryHtml = photos.length ? `
      <section class="section section--tight">
        <div class="gallery">
          ${photos.map((src, i) => `
            <figure><div class="media"><img src="${src}" alt="${esc(s.name)} фото ${i + 1}" loading="lazy"></div>
            <figcaption>${i === 0 ? 'Лицевая панель' : i === 1 ? 'Корпус и USB Type-C' : 'Лоток nano-SIM'}</figcaption></figure>
          `).join('')}
        </div>
      </section>
    ` : '';

    const conn = D.connectors?.[seriesId];
    const connHtml = conn ? buildConnectorHtml(conn) : '';

    el.innerHTML = `
      <nav class="crumbs" aria-label="Навигация"><a href="#home">Главная</a><span aria-hidden="true">/</span><a href="#catalog">Каталог</a><span aria-hidden="true">/</span><span>${esc(s.name)}</span></nav>
      <header class="page-hero">
        <span class="kicker">${esc(s.badge)}</span>
        <h1>${esc(s.name)}</h1>
        <p class="page-hero__lead">${esc(s.summary)}</p>
        <div class="page-hero__row">
          <div class="chips">
            <span class="chip chip--brand">${esc(s.specs['GSM / Связь'])}</span>
            <span class="chip">${esc(s.specs['Навигация'])}</span>
            <span class="chip chip--ok">${esc(s.specs['Питание'])}</span>
          </div>
          <div class="chips">
            <button type="button" class="btn btn--primary" onclick="app.compareSeries('${s.id}')">Сравнить модели серии →</button>
            <a href="#catalog" class="btn btn--secondary">← Все серии</a>
          </div>
        </div>
        <div class="facts">
          <div class="fact"><small>Связь</small><strong>${esc(s.specs['GSM / Связь'])}</strong></div>
          <div class="fact"><small>Интерфейсы</small><strong>${esc(s.specs['CAN / CAN FD'] !== 'Нет' ? s.specs['CAN / CAN FD'] : s.specs['RS-485'])}</strong></div>
          <div class="fact"><small>Питание</small><strong>${esc(s.specs['Питание'])}</strong></div>
          <div class="fact"><small>Гарантия</small><strong>1000 дней</strong></div>
        </div>
      </header>
      ${galleryHtml}
      <section class="section section--tight">
        <div class="section-head"><span class="kicker">Модели линейки</span><h2>Модификации ${esc(s.shortName)}</h2></div>
        <div class="grid grid--auto">${s.models.map(renderProductCardHtml).join('')}</div>
      </section>
      ${connHtml}
    `;

    if (conn) initConnectorEvents(conn);
    return true;
  }

  function buildConnectorHtml(conn) {
    const usedCats = Array.from(new Set(Object.values(conn.pins).map(p => p.cat)));
    return `
      <section class="section section--tight">
        <div class="section-head"><span class="kicker">Подключение</span><h2>${esc(conn.title)}</h2><p>${esc(conn.sub)}. Нажмите на контакт, чтобы увидеть назначение.</p></div>
        <div class="card pinmap">
          <div class="connector">
            <div class="connector__head"><span>${esc(conn.title)}</span><span>${esc(conn.sub)}</span></div>
            <div class="connector__grid">
              ${conn.layout.map(row => `
                <div class="connector__row" style="grid-template-columns:repeat(${conn.cols}, 1fr)">
                  ${row.map(pid => {
                    const pin = conn.pins[pid];
                    const cat = D.connectorCats[pin.cat] || { color: '#64748b' };
                    return `<button type="button" class="pin" data-pid="${pid}" style="--pin:${cat.color}">${esc(pin.label)}</button>`;
                  }).join('')}
                </div>
              `).join('')}
            </div>
            <div class="legend">
              ${usedCats.map(c => `<span><i style="background:${D.connectorCats[c].color}"></i>${esc(D.connectorCats[c].label)}</span>`).join('')}
            </div>
          </div>
          <div>
            <div class="pin-detail" id="pinDetailBox"><div class="pin-detail__empty">Нажмите на любой контакт разъёма слева</div></div>
            ${conn.note ? `<div class="note"><strong>Внимание:</strong>${esc(conn.note)}</div>` : ''}
          </div>
        </div>
      </section>
    `;
  }

  function initConnectorEvents(conn) {
    $$('.pin', $('#page-series')).forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.pin', $('#page-series')).forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        const pin = conn.pins[btn.dataset.pid];
        const cat = D.connectorCats[pin.cat] || { label: '', color: '#0ea5e9' };
        $('#pinDetailBox').innerHTML = `
          <div class="pin-detail__head">
            <span class="pin-detail__swatch" style="--pin:${cat.color}"></span>
            <div><h3>${esc(pin.label)}</h3><span class="mono" style="font-size:12px;color:${cat.color}">${esc(cat.label)}</span></div>
          </div>
          <dl><dt>Назначение</dt><dd>${esc(pin.desc)}</dd><dt>Применение</dt><dd>${esc(pin.use)}</dd></dl>
        `;
      });
    });
  }

  // ================= PRODUCT DETAIL PAGE =================
  function renderProductPage(key) {
    const p = D.products[key];
    const el = $('#page-product');
    if (!p || !el) return false;

    const photos = D.photos?.product?.[key] || (p.seriesId ? D.photos?.series?.[p.seriesId] : null) || [];
    const parentCrumb = p.type === 'dta'
      ? `<a href="#catalog/dta">Модули DTA</a>`
      : `<a href="#catalog/${p.seriesId}">${esc(p.category)}</a>`;

    const hl = p.type === 'tracker'
      ? [
          ['Связь', getSpec(p, 'Модуль GSM')],
          ['Навигация', getSpec(p, 'Навигация')],
          ['Интерфейсы', getSpec(p, 'CAN') !== 'Нет' ? getSpec(p, 'CAN') : getSpec(p, 'RS485')],
          ['Питание', getSpec(p, 'Питание')],
          ['Память', getSpec(p, 'Память')],
          ['Защита', getSpec(p, 'Защита')]
        ]
      : (p.specs || []).slice(0, 6);

    el.innerHTML = `
      <nav class="crumbs" aria-label="Навигация"><a href="#home">Главная</a><span aria-hidden="true">/</span><a href="#catalog">Каталог</a><span aria-hidden="true">/</span>${parentCrumb}<span aria-hidden="true">/</span><span>${esc(p.name)}</span></nav>
      <div class="pdp">
        <div class="pdp__media">
          <div class="media media--lg" id="pdpMainMedia">${productSvg(key, p)}</div>
          ${photos.length > 1 ? `
            <div class="pdp__thumbs">
              ${photos.map((src, i) => `<button type="button" class="thumb ${i === 0 ? 'is-active' : ''}" data-src="${src}"><img src="${src}" alt="${esc(p.name)} вид ${i + 1}"></button>`).join('')}
            </div>
          ` : ''}
        </div>
        <div class="pdp__info">
          <div class="chips"><span class="chip chip--brand">${esc(p.category)}</span>${p.status ? `<span class="chip chip--ok">${esc(p.status)}</span>` : ''}</div>
          <h1>${esc(p.name)}</h1>
          <p class="pdp__sub">${esc(p.sub)}</p>
          ${p.price ? `<div class="pdp__price"><strong>${esc(p.price)}</strong><span>рекомендованная розничная цена</span></div>` : ''}
          <div class="hl-grid">
            ${hl.map(([k, v]) => `<div class="hl"><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}
          </div>
          <div class="pdp__cta">
            <a href="#contacts" class="btn btn--primary">Запросить счёт / образец</a>
            ${p.type === 'tracker' ? `<button type="button" class="btn btn--secondary" onclick="app.compareWith('${key}')">Сравнить с другими</button>` : ''}
          </div>
        </div>
      </div>

      <div class="tabs" role="tablist">
        <button type="button" class="tab is-active" data-ptab="specs">Характеристики</button>
        <button type="button" class="tab" data-ptab="settings">Настройка и протоколы</button>
        <button type="button" class="tab" data-ptab="scheme">Подключение</button>
        <button type="button" class="tab" data-ptab="docs">Документация</button>
      </div>
      <div class="tabpanel" id="pdpTabBody"></div>
    `;

    const renderTab = tab => {
      const box = $('#pdpTabBody');
      if (tab === 'specs') {
        box.innerHTML = `<table class="spec-table"><tbody>${(p.specs || []).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`;
      } else if (tab === 'settings') {
        box.innerHTML = `<table class="spec-table"><tbody>${(p.settings || []).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
          <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap">
            <a href="${D.config.links.webconfigurator}" target="_blank" rel="noopener" class="btn btn--secondary btn--sm">WebConfigurator (webconfigurator.ru) ↗</a>
            <a href="${D.config.links.hub}" target="_blank" rel="noopener" class="btn btn--secondary btn--sm">DuoTec HUB ↗</a>
          </div>`;
      } else if (tab === 'scheme') {
        box.innerHTML = `<div class="card card__pad"><p class="prose">${esc(p.scheme || 'См. руководство пользователя.')}</p></div>`;
      } else {
        box.innerHTML = `
          ${(p.docs || []).map(d => {
            const [name, meta] = Array.isArray(d) ? d : [d, 'PDF'];
            return `<a class="doc-row" href="${D.config.links.docs}" target="_blank" rel="noopener"><strong>${esc(name)}</strong><span>${esc(meta)} · docs.duotec.ru ↗</span></a>`;
          }).join('')}
        `;
      }
    };

    renderTab('specs');
    $$('.tab', el).forEach(b => b.addEventListener('click', () => {
      $$('.tab', el).forEach(x => x.classList.remove('is-active'));
      b.classList.add('is-active');
      renderTab(b.dataset.ptab);
    }));
    $$('.thumb', el).forEach(b => b.addEventListener('click', () => {
      $$('.thumb', el).forEach(x => x.classList.remove('is-active'));
      b.classList.add('is-active');
      $('#pdpMainMedia').innerHTML = `<img src="${b.dataset.src}" alt="${esc(p.name)}">`;
    }));

    return true;
  }

  // ================= COMPARISON STUDIO =================
  function formatVal(v) {
    const s = String(v ?? '—');
    const low = s.toLowerCase();
    if (low === 'есть' || low.startsWith('есть ') || low.startsWith('да')) return `<span class="v-yes">✓ ${esc(s)}</span>`;
    if (low === 'нет' || s === '—') return `<span class="v-no">${esc(s)}</span>`;
    if (low.includes('опц')) return `<span class="v-opt">${esc(s)}</span>`;
    return esc(s);
  }

  function renderCompare() {
    const sub = $('#cmpSubcontrols');
    const wrap = $('#cmpTableWrap');
    if (!sub || !wrap) return;

    $$('#cmpModes button').forEach(b => b.classList.toggle('is-active', b.dataset.mode === state.compareMode));

    if (state.compareMode === 'series') {
      sub.innerHTML = `<p class="muted" style="font-size:13.5px">Сводная таблица всех ${D.series.length} серий DTM. Нажмите на название серии, чтобы открыть страницу линейки.</p>`;
      const rows = D.seriesCompareKeys.map(k => {
        const vals = D.series.map(s => s.specs[k] || '—');
        const diff = new Set(vals).size > 1;
        if (state.diffOnly && !diff) return '';
        return `<tr class="${diff ? 'is-diff' : ''}"><th>${esc(k)}</th>${vals.map(v => `<td>${formatVal(v)}</td>`).join('')}</tr>`;
      }).join('');
      wrap.innerHTML = `
        <table class="cmp">
          <thead><tr><th>Параметр / Серия</th>${D.series.map(s => `<th><div class="th-model"><a href="#catalog/${s.id}">${esc(s.shortName)}</a><small>${esc(s.badge)} · ${s.models.length} мод.</small></div></th>`).join('')}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
      return;
    }

    const allKeys = Object.entries(D.products).filter(([, p]) => p.type === 'tracker').map(([k]) => k);

    if (state.compareMode === 'models') {
      sub.innerHTML = `
        <div class="chips" style="align-items:center">
          <span class="toolbar__label">Серия:</span>
          <button type="button" class="filter-chip ${state.compareModelSeries === 'all' ? 'is-active' : ''}" onclick="app.setCmpSeries('all')">Все (${allKeys.length})</button>
          ${D.series.map(s => `<button type="button" class="filter-chip ${state.compareModelSeries === s.id ? 'is-active' : ''}" onclick="app.setCmpSeries('${s.id}')">${esc(s.shortName)} (${s.models.length})</button>`).join('')}
        </div>
      `;
      const keys = state.compareModelSeries === 'all' ? allKeys : (D.series.find(s => s.id === state.compareModelSeries)?.models || []);
      wrap.innerHTML = buildCompareTable(keys, false);
      return;
    }

    sub.innerHTML = `
      <div class="chips" style="align-items:center">
        <span class="toolbar__label">Наборы:</span>
        ${D.comparePresets.map(pr => `<button type="button" class="filter-chip" onclick="app.applyPreset('${pr.id}')">${esc(pr.label)}</button>`).join('')}
      </div>
      <div class="picker">
        ${allKeys.map(k => {
          const p = D.products[k];
          const on = state.compareCustom.includes(k);
          return `<label class="pick ${on ? 'is-on' : ''}"><input type="checkbox" ${on ? 'checked' : ''} onchange="app.togglePick('${k}')"><span>${esc(p.name)}<small>${esc(p.category.replace(' Series',''))}</small></span></label>`;
        }).join('')}
      </div>
    `;
    wrap.innerHTML = buildCompareTable(state.compareCustom, true);
  }

  function buildCompareTable(keys, removable) {
    let lastGroup = '';
    const rows = D.compareSpecKeys.map(item => {
      const vals = keys.map(k => getSpec(D.products[k], item.key));
      const diff = new Set(vals).size > 1;
      if (state.diffOnly && !diff) return '';
      let gRow = '';
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        gRow = `<tr class="group"><th colspan="${keys.length + 1}">${esc(item.group)}</th></tr>`;
      }
      return `${gRow}<tr class="${diff ? 'is-diff' : ''}"><th>${esc(item.key)}</th>${vals.map(v => `<td>${formatVal(v)}</td>`).join('')}</tr>`;
    }).join('');

    return `
      <table class="cmp">
        <thead>
          <tr>
            <th>Параметр / Модель</th>
            ${keys.map(k => {
              const p = D.products[k];
              return `<th><div class="th-model"><div class="th-model__top"><a href="#product/${k}">${esc(p.name)}</a>${removable ? `<button type="button" class="th-remove" onclick="app.togglePick('${k}')" aria-label="Убрать">✕</button>` : ''}</div><small>${esc(p.category)}</small></div></th>`;
            }).join('')}
          </tr>
        </thead>
        <tbody>${rows || `<tr><td colspan="${keys.length + 1}" class="empty">Все параметры у выбранных моделей совпадают. Снимите фильтр «Только различия».</td></tr>`}</tbody>
      </table>
    `;
  }

  // ================= REAL EQUAL EARTH COVERAGE MAP =================
  function renderMapInto(mountId) {
    const mount = document.getElementById(mountId);
    if (!mount || !window.DUOTEC_WORLD) return;

    const W = window.DUOTEC_WORLD;
    const proj = window.DUOTEC_PROJECT;
    const cov = D.coverage;
    const reg = cov.regions.find(r => r.id === state.activeRegion) || cov.regions[0];
    const places = state.activeRegion === 'all' ? cov.places : cov.places.filter(p => p.region === state.activeRegion);
    const activePlace = places.find(p => p.id === state.activePlaceId) || places[0] || cov.places[0];

    let vb = W.viewBox;
    if (reg.bbox) {
      const [lo1, la1, lo2, la2] = reg.bbox;
      const pts = [proj(lo1, la1), proj(lo2, la1), proj(lo1, la2), proj(lo2, la2), proj((lo1 + lo2) / 2, la2), proj((lo1 + lo2) / 2, la1)];
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const minX = Math.min(...xs) - 6, maxX = Math.max(...xs) + 6;
      const minY = Math.min(...ys) - 6, maxY = Math.max(...ys) + 6;
      vb = [minX.toFixed(1), minY.toFixed(1), (maxX - minX).toFixed(1), (maxY - minY).toFixed(1)];
    }

    const partnerCountries = new Set(cov.places.map(p => p.country));
    const hq = cov.places.find(p => p.type === 'hq') || cov.places[0];
    const [hqX, hqY] = proj(hq.lon, hq.lat);

    const countriesSvg = Object.entries(W.countries).map(([iso, d]) => {
      const isPartner = partnerCountries.has(iso);
      const isSel = activePlace && activePlace.country === iso;
      return `<path class="country ${isPartner ? 'is-partner' : ''} ${isSel ? 'is-selected' : ''}" d="${d}"/>`;
    }).join('');

    const linksSvg = places.filter(p => p.id !== hq.id).map(p => {
      const [x, y] = proj(p.lon, p.lat);
      const mx = (hqX + x) / 2;
      const my = Math.min(hqY, y) - Math.hypot(x - hqX, y - hqY) * 0.12;
      return `<path class="link-line" d="M${hqX.toFixed(1)},${hqY.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}"/>`;
    }).join('');

    const scaleFactor = Number(vb[2]) / 500;
    const hideLabelsOnWorld = state.activeRegion === 'all';
    const worldHiddenIds = new Set(['spb', 'kazan', 'krasnodar', 'ekb']);
    const labelOffsets = {
      moscow: [-14, -7],
      novosibirsk: [8, -7],
      kz: [12, -6],
      uz: [18, 9],
      am: [-18, 7],
      sa: [14, 5],
      dj: [14, 10],
      br: [0, -7],
      ar: [0, 12]
    };
    const pinsSvg = places.map(p => {
      const [x, y] = proj(p.lon, p.lat);
      const isSel = activePlace && p.id === activePlace.id;
      const r = (p.type === 'hq' ? 4.4 : 3.4) * Math.max(0.55, scaleFactor);
      const fs = Math.max(5.5, 8.2 * scaleFactor);
      const showLabel = !hideLabelsOnWorld || isSel || !worldHiddenIds.has(p.id);
      const [ox, oy] = hideLabelsOnWorld ? (labelOffsets[p.id] || [0, -r - 3 * scaleFactor]) : [0, -r - 3 * scaleFactor];
      return `
        <g class="pin-g ${p.type === 'hq' ? 'pin-g--hq' : ''} ${isSel ? 'is-selected' : ''}"
           transform="translate(${x.toFixed(1)},${y.toFixed(1)})"
           onclick="app.pickPlace('${p.id}','${mountId}')"
           role="button" tabindex="0" aria-label="${esc(p.name)}">
          <circle class="halo" r="${(r * 2.2).toFixed(1)}"/>
          <circle class="dot" r="${r.toFixed(1)}"/>
          ${showLabel ? `<text x="${ox}" y="${oy}" text-anchor="middle" style="font-size:${fs.toFixed(1)}px">${esc(p.name.replace(' и МО',''))}</text>` : ''}
        </g>
      `;
    }).join('');

    mount.innerHTML = `
      <div class="card mapbox">
        <div class="mapbox__stage">
          <div class="mapbox__bar">
            ${cov.regions.map(r => `<button type="button" class="filter-chip ${state.activeRegion === r.id ? 'is-active' : ''}" onclick="app.setRegion('${r.id}','${mountId}')">${esc(r.name)}</button>`).join('')}
          </div>
          <svg viewBox="${vb.join(' ')}" preserveAspectRatio="xMidYMid meet" aria-label="Карта присутствия DuoTEC">
            ${countriesSvg}
            ${linksSvg}
            ${pinsSvg}
          </svg>
        </div>
        <aside class="mapbox__side">
          <div class="place-card">
            <span class="chip ${activePlace.type === 'hq' ? 'chip--ok' : 'chip--brand'}">${esc(cov.countryNames[activePlace.country] || '')} · ${activePlace.type === 'hq' ? 'Производство' : 'Партнёр'}</span>
            <h3>${esc(activePlace.name)}</h3>
            <div class="role">${esc(activePlace.role)}</div>
            <p>${esc(activePlace.detail)}</p>
            <div class="hero__cta">
              <button type="button" class="btn btn--primary btn--sm" onclick="app.requestMontage('${esc(activePlace.name)}')">Заявка на монтаж →</button>
              <a href="#contacts" class="btn btn--secondary btn--sm">Контакты</a>
            </div>
          </div>
          <div class="place-list">
            ${places.map(p => `
              <button type="button" class="place-btn ${p.id === activePlace.id ? 'is-active' : ''}" onclick="app.pickPlace('${p.id}','${mountId}')">
                <span>${esc(p.name)}</span>
                <small>${esc(cov.countryNames[p.country] || '')}</small>
              </button>
            `).join('')}
          </div>
        </aside>
      </div>
      <div class="map-stats">
        <div class="map-stat"><strong>8</strong><span>стран присутствия</span></div>
        <div class="map-stat"><strong>${cov.places.length}</strong><span>городов и представительств</span></div>
        <div class="map-stat"><strong>1000 дн.</strong><span>гарантия на все поставки</span></div>
      </div>
    `;
  }

  // ================= NEWS / ABOUT =================
  function renderNewsCards(items) {
    return items.map(n => `
      <article class="card card--hover news-card">
        <div class="news-card__top"><span class="chip chip--brand">${esc(n.label)}</span><span>${esc(n.date)}</span></div>
        <div class="news-card__body">
          <h3>${esc(n.title)}</h3>
          <p>${esc(n.text)}</p>
          <button type="button" class="more" onclick="app.openArticle(${n.id})">Читать полностью →</button>
        </div>
      </article>
    `).join('');
  }

  function renderNewsPage() {
    const grid = $('#newsGrid');
    if (!grid) return;
    const list = state.newsFilter === 'all' ? D.news : D.news.filter(n => n.type === state.newsFilter);
    grid.innerHTML = renderNewsCards(list);
  }

  function openArticle(id) {
    const n = D.news.find(x => x.id === id);
    if (!n) return;
    $('#articleBody').innerHTML = `
      <div class="chips"><span class="chip chip--brand">${esc(n.label)}</span><span class="chip">${esc(n.date)}</span></div>
      <h2>${esc(n.title)}</h2>
      <div class="prose">
        <p>${esc(n.text)}</p>
        <p>Подробная документация и консультация по внедрению доступны в отделе технической поддержки: <a href="mailto:support@duotec.ru" style="color:var(--link);font-weight:600">support@duotec.ru</a> или в Telegram <a href="https://t.me/DuoTecbot" target="_blank" rel="noopener" style="color:var(--link);font-weight:600">@DuoTecbot</a>.</p>
      </div>
    `;
    $('#articleDialog').classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  // ================= GLOBAL SEARCH =================
  function buildSearchIndex() {
    const items = [];
    D.series.forEach(s => items.push({
      group: 'Серии DTM', title: s.name, sub: s.summary, tag: s.badge,
      text: `${s.name} ${s.badge} ${s.summary} ${Object.values(s.specs).join(' ')}`.toLowerCase(),
      go: () => { location.hash = `#catalog/${s.id}`; }
    }));
    Object.entries(D.products).forEach(([k, p]) => {
      if (p.type === 'series') return;
      items.push({
        group: p.type === 'dta' ? 'Модули DTA' : 'Трекеры DTM', title: p.name, sub: p.sub, tag: p.tag || p.category,
        text: `${p.name} ${p.category} ${p.sub} ${(p.specs || []).flat().join(' ')}`.toLowerCase(),
        go: () => { location.hash = `#product/${k}`; }
      });
    });
    D.coverage.places.forEach(pl => items.push({
      group: 'Карта покрытия', title: pl.name, sub: `${D.coverage.countryNames[pl.country]} · ${pl.role}`, tag: 'Локация',
      text: `${pl.name} ${D.coverage.countryNames[pl.country]} ${pl.role} ${pl.detail}`.toLowerCase(),
      go: () => { state.activeRegion = 'all'; state.activePlaceId = pl.id; location.hash = '#coverage'; }
    }));
    D.pages.forEach(pg => items.push({
      group: 'Разделы', title: pg.title, sub: pg.desc, tag: 'Раздел',
      text: `${pg.title} ${pg.desc}`.toLowerCase(),
      go: () => { location.hash = pg.hash; }
    }));
    state.searchIndex = items;
  }

  function openSearch() {
    $('#searchModal').classList.add('is-open');
    document.body.style.overflow = 'hidden';
    const inp = $('#searchInput');
    inp.value = '';
    runSearch('');
    setTimeout(() => inp.focus(), 40);
  }

  function closeSearch() {
    $('#searchModal').classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function runSearch(raw) {
    const tokens = raw.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = tokens.length
      ? state.searchIndex.filter(x => tokens.every(t => x.text.includes(t))).slice(0, 20)
      : state.searchIndex.filter(x => x.group === 'Серии DTM').slice(0, 4).concat(state.searchIndex.filter(x => x.group === 'Модули DTA').slice(0, 4));
    state.searchResults = list;
    state.searchIdx = 0;

    const box = $('#searchResults');
    if (!list.length) {
      box.innerHTML = `<div class="search__empty">По запросу «<b>${esc(raw)}</b>» ничего не найдено.</div>`;
      return;
    }
    const groups = {};
    list.forEach((it, idx) => { (groups[it.group] ||= []).push({ ...it, idx }); });
    box.innerHTML = Object.entries(groups).map(([g, arr]) => `
      <div class="search__group">${esc(g)}</div>
      ${arr.map(it => `
        <button type="button" class="search__item ${it.idx === 0 ? 'is-active' : ''}" onclick="app.pickSearch(${it.idx})">
          <div><strong>${esc(it.title)}</strong><span>${esc(it.sub)}</span></div>
          <span class="chip chip--brand">${esc(it.tag)}</span>
        </button>
      `).join('')}
    `).join('');
  }

  // ================= FORMS =================
  function initForms() {
    $$('.dropzone input').forEach(inp => inp.addEventListener('change', () => {
      const fn = inp.closest('.dropzone')?.querySelector('.file-name');
      if (fn) fn.textContent = inp.files?.[0] ? `Файл: ${inp.files[0].name}` : '';
    }));

    $$('form[data-mailto]').forEach(form => form.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(form);
      const lines = [];
      for (const [k, v] of fd.entries()) {
        if (v instanceof File) { if (v.name) lines.push(`${k}: ${v.name}`); }
        else if (String(v).trim()) lines.push(`${k}: ${v}`);
      }
      const to = D.config.mailTo[form.dataset.mailto] || D.config.mailTo.sales;
      const subj = encodeURIComponent(form.dataset.subject || 'Заявка с сайта DuoTEC');
      const body = encodeURIComponent(lines.join('\n'));
      window.location.href = `mailto:${to}?subject=${subj}&body=${body}`;
      toast('Открыт почтовый клиент с заполненной заявкой');
      form.reset();
      const fn = form.querySelector('.file-name');
      if (fn) fn.textContent = '';
    }));
  }

  // ================= EFFECTS =================
  function initEffects() {
    const hdr = $('#siteHeader');
    const bar = $('#scrollProgress');
    let ticking = false;
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        if (hdr) hdr.classList.toggle('is-scrolled', window.scrollY > 12);
        if (bar) {
          const max = document.documentElement.scrollHeight - document.documentElement.clientHeight;
          bar.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`;
        }
        ticking = false;
      });
    }, { passive: true });

    document.addEventListener('mousemove', e => {
      const card = e.target.closest('.card--hover');
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    }, { passive: true });

    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver(entries => entries.forEach(en => {
        if (en.isIntersecting) { en.target.classList.add('is-in'); obs.unobserve(en.target); }
      }), { threshold: 0.1 });
      $$('.reveal').forEach((el, i) => { el.style.setProperty('--d', `${Math.min(i * 45, 220)}ms`); obs.observe(el); });
    } else {
      $$('.reveal').forEach(el => el.classList.add('is-in'));
    }
  }

  // ================= PUBLIC API =================
  window.app = {
    compareSeries(sid) { state.compareMode = 'models'; state.compareModelSeries = sid; location.hash = '#compare'; },
    compareWith(key) {
      state.compareMode = 'custom';
      if (!state.compareCustom.includes(key)) state.compareCustom = [key, ...state.compareCustom].slice(0, 5);
      location.hash = '#compare';
    },
    setCmpSeries(sid) { state.compareModelSeries = sid; renderCompare(); },
    applyPreset(id) {
      const pr = D.comparePresets.find(x => x.id === id);
      if (pr) { state.compareCustom = [...pr.models]; renderCompare(); }
    },
    togglePick(key) {
      const i = state.compareCustom.indexOf(key);
      if (i >= 0) {
        if (state.compareCustom.length <= 2) return toast('Минимум 2 модели для сравнения');
        state.compareCustom.splice(i, 1);
      } else {
        if (state.compareCustom.length >= 6) return toast('Максимум 6 моделей одновременно');
        state.compareCustom.push(key);
      }
      renderCompare();
    },
    pickPlace(id, mountId) { state.activePlaceId = id; renderMapInto(mountId); },
    setRegion(reg, mountId) { state.activeRegion = reg; renderMapInto(mountId); },
    requestMontage(city) {
      location.hash = '#partners';
      setTimeout(() => {
        const inp = $('#montageCityInput');
        if (inp) inp.value = city;
        $('#montage-form')?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    },
    openArticle,
    pickSearch(idx) {
      const it = state.searchResults[idx];
      if (it) { closeSearch(); it.go(); }
    }
  };

  // ================= INIT =================
  document.addEventListener('DOMContentLoaded', () => {
    const pDta = $('#pillarDtaMedia');
    if (pDta) pDta.innerHTML = dtaClusterSvg();

    const hNews = $('#homeNewsGrid');
    if (hNews) hNews.innerHTML = renderNewsCards(D.news.slice(0, 3));
    const tl = $('#timelineMount');
    if (tl) tl.innerHTML = D.timeline.map(t => `<div class="tl-item"><div class="tl-year">${esc(t.year)}</div><h4>${esc(t.title)}</h4><p>${esc(t.text)}</p></div>`).join('');
    const pj = $('#projectsMount');
    if (pj) pj.innerHTML = D.projects.map(p => `<article class="card card__pad"><h3>${esc(p.title)}</h3><p class="muted" style="margin-top:8px">${esc(p.text)}</p></article>`).join('');

    renderMapInto('homeMapMount');
    buildSearchIndex();
    initHeroParallax();
    initLiveTelemetry();
    initForms();
    initEffects();

    $('#themeBtn')?.addEventListener('click', toggleTheme);
    $('#langSelect')?.addEventListener('change', e => applyLang(e.target.value));
    $('#openDrawerBtn')?.addEventListener('click', () => toggleDrawer(true));
    $('#closeDrawerBtn')?.addEventListener('click', () => toggleDrawer(false));
    $('#drawer')?.addEventListener('click', e => { if (e.target.id === 'drawer') toggleDrawer(false); });
    $('#openSearchBtn')?.addEventListener('click', openSearch);
    $('#closeSearchBtn')?.addEventListener('click', closeSearch);
    $('#searchModal')?.addEventListener('click', e => { if (e.target.id === 'searchModal') closeSearch(); });
    $('#searchInput')?.addEventListener('input', e => runSearch(e.target.value));
    $$('.search__hints button').forEach(b => b.addEventListener('click', () => { $('#searchInput').value = b.dataset.q; runSearch(b.dataset.q); $('#searchInput').focus(); }));
    $('#closeDialogBtn')?.addEventListener('click', () => { $('#articleDialog').classList.remove('is-open'); document.body.style.overflow = ''; });
    $('#articleDialog')?.addEventListener('click', e => { if (e.target.id === 'articleDialog') { $('#articleDialog').classList.remove('is-open'); document.body.style.overflow = ''; } });

    $$('#dtmFilters button').forEach(b => b.addEventListener('click', () => {
      $$('#dtmFilters button').forEach(x => x.classList.remove('is-active'));
      b.classList.add('is-active');
      state.dtmFilter = b.dataset.dtmFilter;
      renderDtmCatalog();
    }));
    $$('#dtaFilters button').forEach(b => b.addEventListener('click', () => {
      $$('#dtaFilters button').forEach(x => x.classList.remove('is-active'));
      b.classList.add('is-active');
      state.dtaFilter = b.dataset.dtaFilter;
      renderDtaCatalog();
    }));
    $$('#newsFilters button').forEach(b => b.addEventListener('click', () => {
      $$('#newsFilters button').forEach(x => x.classList.remove('is-active'));
      b.classList.add('is-active');
      state.newsFilter = b.dataset.newsFilter;
      renderNewsPage();
    }));
    $$('#cmpModes button').forEach(b => b.addEventListener('click', () => { state.compareMode = b.dataset.mode; renderCompare(); }));
    $('#diffOnlyToggle')?.addEventListener('change', e => { state.diffOnly = e.target.checked; renderCompare(); });
    $('#resetCompareBtn')?.addEventListener('click', () => {
      state.diffOnly = false;
      if ($('#diffOnlyToggle')) $('#diffOnlyToggle').checked = false;
      state.compareModelSeries = 'all';
      state.compareCustom = ['dtm-a4-max', 'dtm-b2', 'dtm-mc', 'dtm-mf'];
      renderCompare();
    });

    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
      if (e.key === 'Escape') {
        closeSearch();
        toggleDrawer(false);
        $('#articleDialog')?.classList.remove('is-open');
        document.body.style.overflow = '';
      }
      if ($('#searchModal')?.classList.contains('is-open') && state.searchResults.length) {
        if (e.key === 'ArrowDown') { e.preventDefault(); state.searchIdx = (state.searchIdx + 1) % state.searchResults.length; $$('.search__item').forEach((x, i) => x.classList.toggle('is-active', i === state.searchIdx)); }
        if (e.key === 'ArrowUp') { e.preventDefault(); state.searchIdx = (state.searchIdx - 1 + state.searchResults.length) % state.searchResults.length; $$('.search__item').forEach((x, i) => x.classList.toggle('is-active', i === state.searchIdx)); }
        if (e.key === 'Enter' && document.activeElement === $('#searchInput')) { e.preventDefault(); app.pickSearch(state.searchIdx); }
      }
    });

    try {
      const savedLang = localStorage.getItem('duotec-lang');
      if (savedLang && I18N[savedLang]) applyLang(savedLang);
    } catch (e) {}

    window.addEventListener('hashchange', handleRoute);
    handleRoute();
  });
})();
