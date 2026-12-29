/**
 * DuoTEC (duotec.ru) — Интерактивная логика сайта
 * - Навигация SPA (все страницы и якоря)
 * - Анимация телеметрии на canvas в Hero
 * - Общий мгновенный поиск (Ctrl+K / клик по строке поиска вверху)
 * - 3-режимное сравнение трекеров (по сериям / по моделям / свой выбор)
 * - Интерактивная карта покрытия (легко расширяемый массив COVERAGE_CITIES)
 * - Динамические страницы всех 7 серий + интерактивный 8-пиновый разъём DTM A
 * - Паспорт устройства (модальное окно), новости, монтажники, формы и уведомления
 */

(function () {
  const DATA = window.DUOTEC_DATA;

  const state = {
    page: 'home',
    currentSeriesId: 'dtm-m',
    compareMode: 'series',       // 'series' | 'models' | 'custom'
    compareModelSeries: 'all',   // 'all' | 'dtm-l' | 'dtm-a' | ...
    compareCustom: ['dtm-a4-max', 'dtm-b2', 'dtm-mc', 'dtm-mf'],
    diffOnly: false,
    activeCityId: 'moscow',
    mapDistrict: 'all',
    searchIndex: [],
    searchActiveIdx: 0,
    searchResults: []
  };

  // ================= UTILS =================
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getSpecValue(product, key) {
    if (!product || !product.specs) return '—';
    const row = product.specs.find(([k]) => k.toLowerCase() === key.toLowerCase());
    return row ? row[1] : '—';
  }

  function formatSpecCell(val) {
    const v = String(val ?? '—');
    const low = v.toLowerCase();
    if (low === 'есть' || low.startsWith('есть ') || low.startsWith('да')) {
      return `<span class="val-yes">✓ ${escapeHtml(v)}</span>`;
    }
    if (low === 'нет' || v === '—') {
      return `<span class="val-no">${escapeHtml(v)}</span>`;
    }
    if (low.includes('опц')) {
      return `<span class="val-opt">${escapeHtml(v)}</span>`;
    }
    return escapeHtml(v);
  }

  // ================= NAVIGATION & HASH ROUTING =================
  const PAGE_HASH_MAP = {
    home: 'home',
    equipment: 'catalog',
    dta: 'catalog/dta',
    custom: 'custom',
    compare: 'compare',
    coverage: 'coverage',
    partners: 'partners',
    news: 'news',
    about: 'about',
    contacts: 'contacts'
  };

  function navigate(pageId, pushHash = true) {
    // Auto-close any open hover dropdown immediately on click
    $$('.nav-item').forEach(item => {
      item.classList.add('suppress-dropdown');
      setTimeout(() => item.classList.remove('suppress-dropdown'), 280);
    });
    if (document.activeElement && document.activeElement.closest('.nav-item')) {
      document.activeElement.blur();
    }
    $$('.page-section').forEach(s => s.classList.remove('active'));
    const target = document.getElementById(pageId);
    if (target) {
      target.classList.add('active');
      state.page = pageId;
      $$('.nav-link[data-nav]').forEach(a => {
        a.classList.toggle('active', a.dataset.nav === pageId || (pageId === 'dta' && a.dataset.nav === 'equipment') || (pageId === 'series-detail' && a.dataset.nav === 'equipment'));
      });
      if (pushHash && PAGE_HASH_MAP[pageId]) {
        const nextHash = `#${PAGE_HASH_MAP[pageId]}`;
        if (window.location.hash !== nextHash) {
          history.pushState(null, '', nextHash);
        }
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
      // Ensure sections on the newly active page are never stuck invisible
      $$('.reveal', target).forEach(el => el.classList.add('is-visible'));
      if (pageId === 'compare') renderCompare();
      if (pageId === 'coverage') renderCoverageInto('page-coverage-mount');
      setTimeout(observeReveals, 40);
    }
  }

  function applyHashRoute() {
    const raw = (window.location.hash || '#home').replace(/^#/, '');
    if (!raw || raw === 'home') return navigate('home', false);
    if (raw === 'catalog' || raw === 'equipment') return navigate('equipment', false);
    if (raw === 'catalog/dta' || raw === 'dta') return navigate('dta', false);
    if (raw === 'catalog/custom' || raw === 'custom-order' || raw === 'custom') return navigate('custom', false);
    if (raw.startsWith('catalog/')) {
      const sid = raw.replace('catalog/', '');
      const s = DATA.series.find(x => x.id === sid);
      if (s) return openSeries(sid, false);
    }
    if (['dtm-l','dtm-a','dtm-c4','dtm-b','dtm-c','dtm-m','dtm-x'].includes(raw)) return openSeries(raw, false);
    if (['compare','coverage','partners','news','about','contacts'].includes(raw)) return navigate(raw, false);
    navigate('home', false);
  }

  function navigateSection(pageId, sectionId) {
    navigate(pageId);
    setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        const y = el.getBoundingClientRect().top + window.pageYOffset - 92;
        window.scrollTo({ top: y, behavior: 'smooth' });
      }
    }, 120);
  }

  function openSeries(seriesId, pushHash = true) {
    const s = DATA.series.find(x => x.id === seriesId);
    if (!s) return;
    state.currentSeriesId = seriesId;
    renderSeriesPage(s);
    if (pushHash) history.pushState(null, '', `#catalog/${seriesId}`);
    navigate('series-detail', false);
  }

  function toggleMobileMenu(open) {
    $('#mobileNav')?.classList.toggle('open', open);
    document.body.style.overflow = open ? 'hidden' : '';
  }

  // ================= HERO TELEMETRY CANVAS =================
  function initHeroCanvas() {
    const canvas = $('#heroCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0;
    const nodes = [];
    const COUNT = 34;

    function resize() {
      const rect = canvas.parentElement.getBoundingClientRect();
      w = canvas.width = Math.max(300, rect.width);
      h = canvas.height = Math.max(260, rect.height);
    }

    resize();
    window.addEventListener('resize', resize);

    for (let i = 0; i < COUNT; i++) {
      nodes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        r: Math.random() * 2 + 1.2,
        mint: Math.random() > 0.55
      });
    }

    function draw() {
      ctx.clearRect(0, 0, w, h);

      // Subtle coordinate grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
      ctx.lineWidth = 1;
      const step = 48;
      for (let x = 0; x < w; x += step) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y < h; y += step) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }

      // Connections
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        a.x += a.vx; a.y += a.vy;
        if (a.x < 0 || a.x > w) a.vx *= -1;
        if (a.y < 0 || a.y > h) a.vy *= -1;

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 145) {
            ctx.strokeStyle = `rgba(34, 211, 166, ${(1 - dist / 145) * 0.22})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }

      // Nodes
      nodes.forEach(n => {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.mint ? '#22d3a6' : '#0ea5e9';
        ctx.fill();
      });

      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
  }

  // ================= GLOBAL SEARCH (Ctrl+K) =================
  function buildSearchIndex() {
    const items = [];

    DATA.series.forEach(s => {
      items.push({
        group: 'Серии DTM',
        title: s.name,
        sub: s.summary,
        tag: s.badge,
        search: `${s.name} ${s.badge} ${s.summary} ${Object.values(s.specs).join(' ')}`.toLowerCase(),
        action: () => openSeries(s.id)
      });
    });

    Object.entries(DATA.products).forEach(([key, p]) => {
      if (p.type === 'series') return;
      const specText = (p.specs || []).map(([k, v]) => `${k} ${v}`).join(' ');
      items.push({
        group: p.type === 'dta' ? 'Датчики DTA' : 'Модели трекеров',
        title: p.name,
        sub: p.sub,
        tag: p.tag || p.category,
        search: `${p.name} ${p.category} ${p.sub} ${p.tag || ''} ${specText}`.toLowerCase(),
        action: () => openProduct(key)
      });
    });

    DATA.coverageCities.forEach(c => {
      items.push({
        group: 'Карта покрытия',
        title: c.name,
        sub: `${c.district} · ${c.role}`,
        tag: 'Город',
        search: `${c.name} ${c.district} ${c.role} ${c.detail}`.toLowerCase(),
        action: () => {
          state.activeCityId = c.id;
          state.mapDistrict = 'all';
          navigate('coverage');
        }
      });
    });

    DATA.pages.forEach(pg => {
      items.push({
        group: 'Разделы сайта',
        title: pg.title,
        sub: pg.desc,
        tag: 'Раздел',
        search: `${pg.title} ${pg.desc}`.toLowerCase(),
        action: () => navigate(pg.id)
      });
    });

    DATA.news.forEach(n => {
      items.push({
        group: 'Новости и кейсы',
        title: n.title,
        sub: `${n.date} · ${n.text}`,
        tag: n.label,
        search: `${n.title} ${n.text} ${n.label}`.toLowerCase(),
        action: () => navigate('news')
      });
    });

    state.searchIndex = items;
  }

  function openSearch() {
    $('#searchOverlay').classList.add('open');
    document.body.style.overflow = 'hidden';
    const input = $('#globalSearchInput');
    input.value = '';
    runSearch('');
    setTimeout(() => input.focus(), 40);
  }

  function closeSearch() {
    $('#searchOverlay').classList.remove('open');
    document.body.style.overflow = '';
  }

  function quickSearch(q) {
    const input = $('#globalSearchInput');
    input.value = q;
    runSearch(q);
    input.focus();
  }

  function runSearch(raw) {
    const q = raw.trim().toLowerCase();
    const resEl = $('#globalSearchResults');
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

    let matches;
    if (!tokens.length) {
      matches = [
        ...state.searchIndex.filter(x => x.group === 'Серии DTM').slice(0, 3),
        ...state.searchIndex.filter(x => x.group === 'Модели трекеров' && ['DTM MF', 'DTM MC', 'DTM A4 MAX', 'DTM X3'].includes(x.title)),
        ...state.searchIndex.filter(x => x.group === 'Разделы сайта').slice(0, 4)
      ];
    } else {
      matches = state.searchIndex.filter(item => tokens.every(t => item.search.includes(t))).slice(0, 24);
    }

    state.searchResults = matches;
    state.searchActiveIdx = 0;

    if (!matches.length) {
      resEl.innerHTML = `<div class="search-empty">По запросу «<strong>${escapeHtml(raw)}</strong>» ничего не найдено.<br><span style="font-size:12px">Попробуйте: CAN FD, 4G, RS485, DTA, Екатеринбург</span></div>`;
      return;
    }

    const grouped = {};
    matches.forEach((m, idx) => {
      if (!grouped[m.group]) grouped[m.group] = [];
      grouped[m.group].push({ ...m, idx });
    });

    resEl.innerHTML = Object.entries(grouped).map(([g, list]) => `
      <div class="search-group-label">${escapeHtml(g)}</div>
      ${list.map(item => `
        <button type="button" class="search-item ${item.idx === 0 ? 'active' : ''}" data-idx="${item.idx}" onclick="app.pickSearchResult(${item.idx})">
          <div class="search-item__main">
            <div class="search-item__title">${escapeHtml(item.title)}</div>
            <div class="search-item__sub">${escapeHtml(item.sub)}</div>
          </div>
          <span class="search-item__tag">${escapeHtml(item.tag)}</span>
        </button>
      `).join('')}
    `).join('');
  }

  function pickSearchResult(idx) {
    const item = state.searchResults[idx];
    if (!item) return;
    closeSearch();
    item.action();
  }

  function initSearchListeners() {
    const input = $('#globalSearchInput');
    if (!input) return;

    input.addEventListener('input', e => runSearch(e.target.value));
    input.addEventListener('keydown', e => {
      if (!state.searchResults.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.searchActiveIdx = (state.searchActiveIdx + 1) % state.searchResults.length;
        updateSearchHighlight();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.searchActiveIdx = (state.searchActiveIdx - 1 + state.searchResults.length) % state.searchResults.length;
        updateSearchHighlight();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        pickSearchResult(state.searchActiveIdx);
      }
    });

    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearch();
      } else if (e.key === 'Escape') {
        if ($('#searchOverlay').classList.contains('open')) closeSearch();
        if ($('#productModal').classList.contains('active')) closeProduct();
      }
    });
  }

  function updateSearchHighlight() {
    $$('#globalSearchResults .search-item').forEach(el => {
      const isAct = Number(el.dataset.idx) === state.searchActiveIdx;
      el.classList.toggle('active', isAct);
      if (isAct) el.scrollIntoView({ block: 'nearest' });
    });
  }

  // ================= COVERAGE MAP (INTERACTIVE SVG) =================
  function renderCoverageInto(mountId) {
    const mount = document.getElementById(mountId);
    if (!mount) return;

    const cities = DATA.coverageCities;
    const districts = ['all', ...Array.from(new Set(cities.map(c => c.district)))];
    const filtered = state.mapDistrict === 'all'
      ? cities
      : cities.filter(c => c.district === state.mapDistrict);

    const activeCity = cities.find(c => c.id === state.activeCityId) || filtered[0] || cities[0];
    const hq = cities.find(c => c.status === 'hq') || cities[0];

    const linksSvg = filtered
      .filter(c => c.id !== hq.id)
      .map(c => `<line class="map-link" x1="${hq.x}" y1="${hq.y}" x2="${c.x}" y2="${c.y}"/>`)
      .join('');

    const pinsSvg = filtered.map(c => {
      const isAct = c.id === activeCity.id;
      const isHq = c.status === 'hq';
      const offsets = {
        spb: [0, -12],
        moscow: [-28, -11],
        kazan: [24, -10],
        krasnodar: [-28, 16],
        ekb: [0, -12],
        novosibirsk: [0, -12],
        kz: [18, 18],
        uz: [16, 18],
        am: [-22, 16],
        sa: [26, 4],
        dj: [24, 14],
        br: [0, -12],
        ar: [0, 18]
      };
      const [ox, oy] = offsets[c.id] || [0, -12];
      return `
        <g class="map-pin ${isHq ? 'map-pin--hq' : ''} ${isAct ? 'active' : ''}"
           transform="translate(${c.x},${c.y})"
           onclick="app.selectCity('${c.id}','${mountId}')"
           role="button" tabindex="0" aria-label="${escapeHtml(c.name)}">
          <circle class="pulse" r="${isHq ? 10 : 7}"/>
          <circle class="core" r="${isHq ? 6 : 4.8}"/>
          <text x="${ox}" y="${oy}" text-anchor="middle">${escapeHtml(c.name.replace(' и МО',''))}</text>
        </g>
      `;
    }).join('');

    mount.innerHTML = `
      <div class="coverage-panel">
        <div class="coverage-head">
          <div>
            <span class="kicker kicker--mint">География DuoTEC</span>
            <h2>Международная карта покрытия и партнёров</h2>
            <p>Оборудование DuoTEC работает в России, странах СНГ, на Ближнем Востоке, в Африке и Латинской Америке. Нажмите на точку, чтобы увидеть информацию о хабе.</p>
          </div>
          <div class="coverage-filters">
            ${districts.map(d => `
              <button type="button" class="map-filter-btn ${state.mapDistrict === d ? 'active' : ''}"
                      onclick="app.setMapDistrict('${d}','${mountId}')">
                ${d === 'all' ? 'Все регионы' : escapeHtml(d)}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="coverage-layout">
          <div class="coverage-map-wrap">
            <svg class="coverage-svg" viewBox="0 0 1000 500" aria-label="Международная карта покрытия DuoTEC">
              <!-- Subtle latitude/longitude grid -->
              ${[100,200,300,400].map(y => `<line class="map-grid-line" x1="0" y1="${y}" x2="1000" y2="${y}"/>`).join('')}
              ${[160,320,480,640,800].map(x => `<line class="map-grid-line" x1="${x}" y1="0" x2="${x}" y2="500"/>`).join('')}

              <!-- Stylized crisp world continents -->
              <!-- North America -->
              <path class="map-land" d="M72,96 L158,64 L256,74 L302,118 L272,172 L222,208 L208,242 L182,232 L152,196 L112,176 L86,136 Z"/>
              <!-- Greenland -->
              <path class="map-land" d="M312,48 L368,38 L392,72 L352,96 L316,78 Z"/>
              <!-- South America -->
              <path class="map-land" d="M238,266 L296,256 L342,286 L372,324 L354,376 L320,428 L292,462 L276,442 L268,392 L248,342 L232,298 Z"/>
              <!-- Europe -->
              <path class="map-land" d="M462,102 L528,88 L568,108 L558,152 L526,174 L488,182 L456,162 L448,128 Z"/>
              <!-- UK -->
              <path class="map-land" d="M454,116 L468,112 L472,134 L456,136 Z"/>
              <!-- Africa -->
              <path class="map-land" d="M468,202 L542,198 L592,228 L612,272 L588,332 L552,402 L520,418 L496,386 L486,318 L454,274 L448,232 Z"/>
              <!-- Madagascar -->
              <path class="map-land" d="M602,356 L614,352 L618,392 L604,394 Z"/>
              <!-- Eurasia / Russia / Middle East / Asia -->
              <path class="map-land" d="M562,92 L646,72 L748,74 L848,96 L918,126 L888,158 L848,196 L816,246 L768,274 L732,248 L698,276 L674,242 L636,246 L618,266 L584,248 L572,212 L592,186 L562,158 Z"/>
              <!-- Japan / SE Asia islands -->
              <path class="map-land" d="M846,184 L864,180 L870,212 L852,216 Z"/>
              <path class="map-land" d="M776,292 L826,288 L832,306 L780,310 Z"/>
              <!-- Australia -->
              <path class="map-land" d="M792,352 L872,344 L908,386 L886,434 L824,432 L788,398 Z"/>

              ${linksSvg}
              ${pinsSvg}
            </svg>
          </div>

          <div class="coverage-side">
            <div class="coverage-info-card">
              <div class="coverage-info-card__tag">${escapeHtml(activeCity.district)} · ${activeCity.status === 'hq' ? 'Штаб-квартира и завод' : 'Представительство'}</div>
              <h3>${escapeHtml(activeCity.name)}</h3>
              <div class="role">${escapeHtml(activeCity.role)}</div>
              <p>${escapeHtml(activeCity.detail)}</p>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="button" class="btn btn--primary btn--sm" onclick="app.goToInstallers('${activeCity.id}')">Монтаж в городе →</button>
                <button type="button" class="btn btn--ghost-dark btn--sm" onclick="app.navigateSection('partners','montage-form')">Заявка</button>
              </div>
            </div>

            <div class="coverage-list">
              ${filtered.map(c => `
                <button type="button" class="coverage-city-btn ${c.id === activeCity.id ? 'active' : ''}"
                        onclick="app.selectCity('${c.id}','${mountId}')">
                  <span>${escapeHtml(c.name)}</span>
                  <span class="dist">${escapeHtml(c.district)}</span>
                </button>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="coverage-note">
          Поставляем оборудование и развиваем партнёрскую сеть в России, СНГ, на Ближнем Востоке, в Африке и Латинской Америке.
        </div>
      </div>
    `;
  }

  function selectCity(cityId, mountId) {
    state.activeCityId = cityId;
    renderCoverageInto(mountId);
  }

  function setMapDistrict(district, mountId) {
    state.mapDistrict = district;
    renderCoverageInto(mountId);
  }

  function goToInstallers(cityId) {
    navigateSection('partners', 'installers');
    setTimeout(() => {
      const sel = $('#regionSelect');
      if (sel && sel.querySelector(`option[value="${cityId}"]`)) {
        sel.value = cityId;
        showInstallers();
      }
    }, 180);
  }

  // ================= COMPARISON STUDIO (3 MODES) =================
  function setCompareMode(mode) {
    state.compareMode = mode;
    $$('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    renderCompare();
  }

  function toggleDiffOnly(val) {
    state.diffOnly = val;
    renderCompare();
  }

  function resetCompare() {
    state.diffOnly = false;
    const cb = $('#diffOnlyToggle');
    if (cb) cb.checked = false;
    state.compareModelSeries = 'all';
    state.compareCustom = ['dtm-a4-max', 'dtm-b2', 'dtm-mc', 'dtm-mf'];
    renderCompare();
  }

  function setCompareSeriesFilter(seriesId) {
    state.compareModelSeries = seriesId;
    renderCompare();
  }

  function applyComparePreset(presetId) {
    const preset = DATA.comparePresets.find(p => p.id === presetId);
    if (!preset) return;
    state.compareCustom = [...preset.models];
    renderCompare();
  }

  function toggleCustomModel(modelKey) {
    const idx = state.compareCustom.indexOf(modelKey);
    if (idx >= 0) {
      if (state.compareCustom.length <= 2) {
        toast('Для сравнения выберите минимум 2 модели');
        return;
      }
      state.compareCustom.splice(idx, 1);
    } else {
      if (state.compareCustom.length >= 6) {
        toast('Максимум 6 моделей одновременно для удобства чтения');
        return;
      }
      state.compareCustom.push(modelKey);
    }
    renderCompare();
  }

  function renderCompare() {
    const sub = $('#compareSubcontrols');
    const wrap = $('#compareTableWrap');
    if (!sub || !wrap) return;

    // 1. BY SERIES
    if (state.compareMode === 'series') {
      sub.innerHTML = `
        <div style="font-size:13px;color:var(--text-muted)">
          Обзорное сравнение всех <strong>${DATA.series.length} серий</strong> DTM. Нажмите на название серии в шапке таблицы, чтобы открыть её подробную страницу.
        </div>
      `;

      const rows = DATA.seriesCompareKeys.map(key => {
        const vals = DATA.series.map(s => s.specs[key] || '—');
        const allSame = new Set(vals).size <= 1;
        if (state.diffOnly && allSame) return '';
        return `
          <tr class="${!allSame ? 'diff-row' : ''}">
            <th>${escapeHtml(key)}</th>
            ${vals.map(v => `<td>${formatSpecCell(v)}</td>`).join('')}
          </tr>
        `;
      }).join('');

      wrap.innerHTML = `
        <table class="compare-table">
          <thead>
            <tr>
              <th>Параметр / Серия</th>
              ${DATA.series.map(s => `
                <th>
                  <div class="th-model">
                    <span class="th-model__name" onclick="app.openSeries('${s.id}')">${escapeHtml(s.shortName)}</span>
                    <span class="th-model__sub">${escapeHtml(s.badge)} · ${s.models.length} мод.</span>
                  </div>
                </th>
              `).join('')}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
      return;
    }

    // 2. BY MODELS (series filter or all 20)
    const allTrackerKeys = Object.entries(DATA.products)
      .filter(([, p]) => p.type === 'tracker')
      .map(([k]) => k);

    if (state.compareMode === 'models') {
      sub.innerHTML = `
        <div class="sub-pills">
          <span class="sub-pills__label">Серия:</span>
          <button type="button" class="pill-btn ${state.compareModelSeries === 'all' ? 'active' : ''}" onclick="app.setCompareSeriesFilter('all')">Все (${allTrackerKeys.length})</button>
          ${DATA.series.map(s => `
            <button type="button" class="pill-btn ${state.compareModelSeries === s.id ? 'active' : ''}" onclick="app.setCompareSeriesFilter('${s.id}')">
              ${escapeHtml(s.shortName)} (${s.models.length})
            </button>
          `).join('')}
        </div>
      `;

      const keys = state.compareModelSeries === 'all'
        ? allTrackerKeys
        : (DATA.series.find(s => s.id === state.compareModelSeries)?.models || []);

      wrap.innerHTML = buildModelCompareTable(keys, false);
      return;
    }

    // 3. CUSTOM SELECTION
    sub.innerHTML = `
      <div class="sub-pills">
        <span class="sub-pills__label">Быстрые наборы:</span>
        ${DATA.comparePresets.map(pr => `
          <button type="button" class="pill-btn" onclick="app.applyComparePreset('${pr.id}')">${escapeHtml(pr.label)}</button>
        `).join('')}
      </div>
      <div class="custom-picker-grid">
        ${allTrackerKeys.map(key => {
          const p = DATA.products[key];
          const checked = state.compareCustom.includes(key);
          return `
            <label class="picker-item ${checked ? 'selected' : ''}">
              <input type="checkbox" ${checked ? 'checked' : ''} onchange="app.toggleCustomModel('${key}')">
              <span>${escapeHtml(p.name)}<small>${escapeHtml(p.category.replace(' Series',''))}</small></span>
            </label>
          `;
        }).join('')}
      </div>
    `;
    wrap.innerHTML = buildModelCompareTable(state.compareCustom, true);
  }

  function buildModelCompareTable(modelKeys, removable) {
    let lastGroup = '';
    const bodyHtml = DATA.compareSpecKeys.map(item => {
      const vals = modelKeys.map(k => getSpecValue(DATA.products[k], item.key));
      const allSame = new Set(vals).size <= 1;
      if (state.diffOnly && allSame) return '';

      let groupRow = '';
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        groupRow = `<tr class="group-row"><th colspan="${modelKeys.length + 1}">${escapeHtml(item.group)}</th></tr>`;
      }

      return `${groupRow}
        <tr class="${!allSame ? 'diff-row' : ''}">
          <th>${escapeHtml(item.key)}</th>
          ${vals.map(v => `<td>${formatSpecCell(v)}</td>`).join('')}
        </tr>
      `;
    }).join('');

    return `
      <table class="compare-table">
        <thead>
          <tr>
            <th>Параметр / Модель</th>
            ${modelKeys.map(k => {
              const p = DATA.products[k];
              return `
                <th>
                  <div class="th-model">
                    <div class="th-model__top">
                      <span class="th-model__name" onclick="app.openProduct('${k}')">${escapeHtml(p.name)}</span>
                      ${removable ? `<button type="button" class="th-remove" title="Убрать из сравнения" onclick="app.toggleCustomModel('${k}')">✕</button>` : ''}
                    </div>
                    <span class="th-model__sub">${escapeHtml(p.category)} · ${escapeHtml(p.status || 'В линейке')}</span>
                  </div>
                </th>
              `;
            }).join('')}
          </tr>
        </thead>
        <tbody>
          ${bodyHtml || `<tr><td colspan="${modelKeys.length + 1}" style="padding:30px;text-align:center;color:var(--text-dim)">Все параметры у выбранных моделей совпадают. Снимите галочку «Только различия».</td></tr>`}
        </tbody>
      </table>
    `;
  }

  // ================= SERIES DETAIL PAGE =================
  function renderSeriesPage(series) {
    const el = $('#series-detail');
    const seriesOverviewKey = `${series.id}-series`;
    const isSeriesA = series.id === 'dtm-a';
    const isSeriesM = series.id === 'dtm-m';

    const galleryHtml = isSeriesM ? `
      <div class="series-gallery">
        <div class="series-gallery__item">
          <img src="assets/device-2.png" alt="DTM M series — лицевая панель">
          <span>Лицевая панель · схема 24 PIN</span>
        </div>
        <div class="series-gallery__item">
          <img src="assets/device-1.png" alt="DTM MF — корпус и USB Type-C">
          <span>USB Type-C · корпус 91×56×20 мм</span>
        </div>
        <div class="series-gallery__item">
          <img src="assets/device-3.png" alt="DTM MF — лоток nano-SIM">
          <span>2× nano-SIM · АКБ Li-Po 800 мА·ч</span>
        </div>
      </div>
    ` : '';

    const pinoutHtml = isSeriesA ? `
      <div class="pinout">
        <span class="kicker">Интерактивная схема</span>
        <h2 style="margin-bottom:6px">Разъём устройства DTM A Series</h2>
        <p style="color:var(--text-muted);font-size:14px">8 контактов (2 × 4). Нажмите на любой контакт, чтобы увидеть назначение и применение.</p>
        <div class="pinout-layout">
          <div class="connector">
            <div class="connector__head"><span>DTM A Series</span><span>8 PIN</span></div>
            <div class="connector__socket">
              <div class="connector__row">
                ${[8,7,6,5].map(n => `<button type="button" class="pin" data-pin="${n}" onclick="app.showPin(${n},this)"><span class="pin__num">${n}</span><span class="pin__label">${DATA.pins[n].name}</span></button>`).join('')}
              </div>
              <div class="connector__row">
                ${[4,3,2,1].map(n => `<button type="button" class="pin" data-pin="${n}" onclick="app.showPin(${n},this)"><span class="pin__num">${n}</span><span class="pin__label">${DATA.pins[n].name}</span></button>`).join('')}
              </div>
            </div>
            <div class="connector__leds">
              <span class="led"><i style="background:#f59e0b"></i>POWER</span>
              <span class="led"><i style="background:#0ea5e9"></i>GSM</span>
              <span class="led"><i style="background:#22d3a6"></i>NAV</span>
              <span class="led"><i style="background:#a855f7"></i>BLE</span>
            </div>
          </div>
          <div class="pin-detail" id="pinDetail">
            <div class="pin-detail__empty">Нажмите на контакт разъёма,<br>чтобы увидеть назначение и применение</div>
          </div>
        </div>
        <div class="pinout-note"><strong>Внимание:</strong>Питание подключается в последнюю очередь через предохранитель 1–2 А. Трекер размещать логотипом вверх, вдали от нагревающихся деталей.</div>
      </div>
    ` : '';

    el.innerHTML = `
      <div class="page-hero">
        <span class="kicker">${escapeHtml(series.badge)}</span>
        <h1>${escapeHtml(series.name)}</h1>
        <p>${escapeHtml(series.summary)}</p>
        <div class="page-hero__actions">
          <button type="button" class="btn btn--primary" onclick="app.compareSeriesModels('${series.id}')">Сравнить модели серии</button>
          <button type="button" class="btn btn--ghost" onclick="app.openProduct('${seriesOverviewKey}','specs')">Паспорт серии</button>
          <button type="button" class="btn btn--ghost" onclick="app.navigate('equipment')">← Все серии</button>
        </div>
      </div>

      <div class="doc-links">
        <div class="doc-link" onclick="app.openProduct('${seriesOverviewKey}','specs')"><h3>Характеристики</h3><p>Сводная таблица серии</p><span class="doc-link__arrow">ОТКРЫТЬ →</span></div>
        <div class="doc-link" onclick="app.openProduct('${seriesOverviewKey}','settings')"><h3>Настройки</h3><p>Протоколы и серверы</p><span class="doc-link__arrow">ОТКРЫТЬ →</span></div>
        <div class="doc-link" onclick="app.openProduct('${seriesOverviewKey}','scheme')"><h3>Схема подключения</h3><p>Монтаж и распиновка</p><span class="doc-link__arrow">ОТКРЫТЬ →</span></div>
        <div class="doc-link" onclick="app.openProduct('${seriesOverviewKey}','docs')"><h3>Документация</h3><p>Паспорт, руководство, сертификат</p><span class="doc-link__arrow">СКАЧАТЬ →</span></div>
      </div>

      ${galleryHtml}
      ${pinoutHtml}

      <h2 style="font-size:24px;margin-bottom:16px">Модели линейки ${escapeHtml(series.shortName)}</h2>
      <div class="series-models-grid series-models-grid--${Math.min(Math.max(series.models.length, 2), 4)}">
        ${series.models.map(mk => renderProductCard(mk)).join('')}
      </div>
    `;
  }

  function compareSeriesModels(seriesId) {
    state.compareMode = 'models';
    state.compareModelSeries = seriesId;
    navigate('compare');
    $$('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === 'models'));
  }

  function showPin(num, btn) {
    $$('.pin').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    const p = DATA.pins[num];
    if (!p) return;
    $('#pinDetail').innerHTML = `
      <div class="pin-detail__head">
        <span class="pin-detail__num">${num}</span>
        <div>
          <strong style="font-size:18px;display:block">${escapeHtml(p.name)}</strong>
          <span style="font-family:'JetBrains Mono',monospace;font-size:11px;color:${p.color};font-weight:700">${escapeHtml(p.cat)}</span>
        </div>
      </div>
      <div class="pin-detail__row"><b>Назначение</b><span>${escapeHtml(p.desc)}</span></div>
      <div class="pin-detail__row"><b>Применение</b><span>${escapeHtml(p.use)}</span></div>
    `;
  }

  // ================= PRODUCT CARDS & MODAL =================
  function renderProductCard(key) {
    const p = DATA.products[key];
    if (!p) return '';
    const chips = [];
    if (p.type === 'tracker') {
      const gsm = getSpecValue(p, 'Модуль GSM');
      const can = getSpecValue(p, 'CAN');
      const rs = getSpecValue(p, 'RS485');
      const wifi = getSpecValue(p, 'WiFi');
      if (gsm && gsm !== '—') chips.push(`<span class="spec-chip ${gsm.includes('4G') ? 'spec-chip--cyan' : ''}">${escapeHtml(gsm)}</span>`);
      if (can && can.toLowerCase() !== 'нет' && can !== '—') chips.push(`<span class="spec-chip spec-chip--mint">CAN</span>`);
      if (rs && rs.toLowerCase() !== 'нет' && rs !== '—') chips.push(`<span class="spec-chip">RS-485</span>`);
      if (wifi && wifi.toLowerCase() !== 'нет' && wifi !== '—') chips.push(`<span class="spec-chip">Wi-Fi</span>`);
    } else if (p.type === 'dta') {
      const iface = getSpecValue(p, 'Интерфейс') !== '—' ? getSpecValue(p, 'Интерфейс') : (getSpecValue(p, 'Интерфейсы') !== '—' ? getSpecValue(p, 'Интерфейсы') : getSpecValue(p, 'Тип связи'));
      const ip = getSpecValue(p, 'Защита корпуса');
      const acc = getSpecValue(p, 'Точность измерения') !== '—' ? getSpecValue(p, 'Точность измерения') : getSpecValue(p, 'Погрешность');
      if (iface && iface !== '—') chips.push(`<span class="spec-chip spec-chip--cyan">${escapeHtml(iface.split('(')[0].trim())}</span>`);
      if (acc && acc !== '—') chips.push(`<span class="spec-chip">${escapeHtml(acc)}</span>`);
      if (ip && ip !== '—') chips.push(`<span class="spec-chip spec-chip--mint">${escapeHtml(ip.split('(')[0].trim())}</span>`);
    }
    return `
      <article class="product-card" onclick="app.openProduct('${key}')">
        <div class="product-card__cat">${escapeHtml(p.tag || p.category)}</div>
        <h3>${escapeHtml(p.name)}</h3>
        <p>${escapeHtml(p.sub)}</p>
        ${chips.length ? `<div class="spec-chips">${chips.join('')}</div>` : ''}
        <div class="product-card__meta">
          <span class="product-card__price">${escapeHtml(p.price || p.status || 'Под заказ')}</span>
          <span class="product-card__more">Подробнее →</span>
        </div>
      </article>
    `;
  }

  function openProduct(key, tab = 'specs') {
    const p = DATA.products[key];
    if (!p) return;
    $('#modalCategory').textContent = p.category;
    $('#modalTitle').textContent = p.name;
    $('#modalSub').textContent = p.sub || '';
    $('#pMac').textContent = p.mac || '—';
    $('#pImei').textContent = p.imei || '—';
    $('#pId').textContent = p.id || '—';
    $('#pTos').textContent = p.tos || '—';
    $('#pSts').textContent = p.sts || '—';

    $('#tab-specs').innerHTML = `<ul class="spec-list">${(p.specs || []).map(([k, v]) => `<li><span>${escapeHtml(k)}</span><span>${escapeHtml(v)}</span></li>`).join('')}</ul>`;
    $('#tab-settings').innerHTML = `<ul class="spec-list">${(p.settings || []).map(([k, v]) => `<li><span>${escapeHtml(k)}</span><span>${escapeHtml(v)}</span></li>`).join('')}</ul>`;
    $('#tab-scheme').innerHTML = `<div style="padding:36px 20px;border:1.5px dashed var(--line-strong);border-radius:14px;text-align:center;color:var(--text-dim);font-family:'JetBrains Mono',monospace;font-size:12px;margin-bottom:14px">Схема подключения — см. PDF-документацию</div><p style="font-size:14px;color:var(--text-muted)">${escapeHtml(p.scheme || '')}</p>`;
    $('#tab-docs').innerHTML = (p.docs || []).map(d => {
      const [name, meta] = Array.isArray(d) ? d : [d, 'PDF'];
      return `<div class="doc-item" onclick="app.toast('Файл «${escapeHtml(name)}» будет подключён при публикации')"><div class="doc-item__name">${escapeHtml(name)}</div><div class="doc-item__meta">${escapeHtml(meta)} · Скачать</div></div>`;
    }).join('');

    $$('.modal-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
    $$('.tab-pane').forEach(pane => pane.classList.remove('active'));
    $(`#tab-${tab}`)?.classList.add('active');

    $('#productModal').classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeProduct() {
    $('#productModal').classList.remove('active');
    document.body.style.overflow = '';
  }

  function switchModalTab(tabId, btn) {
    $$('.modal-tab').forEach(t => t.classList.remove('active'));
    $$('.tab-pane').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $(`#tab-${tabId}`)?.classList.add('active');
  }

  // ================= NEWS, DTA, EQUIPMENT, INSTALLERS, FORMS =================
  function renderEquipmentSeries() {
    const grid = $('#equipmentSeriesGrid');
    if (!grid) return;
    grid.innerHTML = DATA.series.map(s => `
      <div class="series-card" onclick="app.openSeries('${s.id}')">
        <div class="series-card__top">
          <span class="series-card__name">${escapeHtml(s.name)}</span>
          <span class="series-card__badge">${escapeHtml(s.badge)}</span>
        </div>
        <p>${escapeHtml(s.summary)}</p>
        <div class="spec-chips">
          <span class="spec-chip ${s.specs['GSM / Связь'].includes('4G') ? 'spec-chip--cyan' : ''}">${escapeHtml(s.specs['GSM / Связь'])}</span>
          <span class="spec-chip">SIM: ${escapeHtml(s.specs['SIM-карты'])}</span>
          ${s.specs['CAN / CAN FD'] !== 'Нет' ? `<span class="spec-chip spec-chip--mint">${escapeHtml(s.specs['CAN / CAN FD'])}</span>` : ''}
          ${s.specs['RS-485'] !== 'Нет' ? `<span class="spec-chip">RS-485</span>` : ''}
        </div>
        <div class="series-card__foot">
          <span>${s.models.length} мод.</span>
          <span>Открыть →</span>
        </div>
      </div>
    `).join('');
  }

  function renderDta(group = 'all') {
    const keys = Object.entries(DATA.products)
      .filter(([, p]) => p.type === 'dta' && (group === 'all' || p.group === group))
      .map(([k]) => k);
    const grid = $('#dtaGrid');
    if (grid) grid.innerHTML = keys.map(renderProductCard).join('');
  }

  function filterDta(group, btn) {
    $$('#dtaFilters .pill-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderDta(group);
  }

  function renderNews(items, targetId) {
    const el = document.getElementById(targetId);
    if (!el) return;
    el.innerHTML = items.map(n => `
      <article class="news-card">
        <div class="news-card__head">
          <span class="news-card__badge">${escapeHtml(n.label)}</span>
          <span class="news-card__date">${escapeHtml(n.date)}</span>
        </div>
        <div class="news-card__body">
          <h3>${escapeHtml(n.title)}</h3>
          <p>${escapeHtml(n.text)}</p>
          <a href="#news" class="news-card__link" onclick="app.openNewsArticle(${n.id});return false;">Читать далее →</a>
        </div>
      </article>
    `).join('');
  }

  function filterNews(type, btn) {
    $$('#newsFilters .pill-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const items = type === 'all' ? DATA.news : DATA.news.filter(n => n.type === type);
    renderNews(items, 'newsGrid');
  }

  function showInstallers() {
    const city = $('#regionSelect')?.value;
    const list = $('#installerList');
    if (!list) return;
    if (!city) {
      list.innerHTML = '<p style="color:var(--text-dim);font-size:13px">Выберите город из списка выше.</p>';
      return;
    }
    const items = DATA.installers[city] || [];
    if (!items.length) {
      list.innerHTML = '<p style="color:var(--text-dim);font-size:13px">В этом городе пока нет указанных монтажников.</p>';
      return;
    }
    list.innerHTML = items.map(i => `
      <div class="installer-card">
        <h4>${escapeHtml(i.name)}</h4>
        <p>${escapeHtml(i.addr)}</p>
        <p><a href="tel:${i.phone.replace(/[^\d+]/g, '')}" style="color:var(--accent);font-weight:600">${escapeHtml(i.phone)}</a></p>
      </div>
    `).join('');
  }

  function updateFileName(input) {
    const nameEl = input.closest('.file-upload')?.querySelector('.file-name');
    if (!nameEl) return;
    nameEl.textContent = input.files?.[0] ? `Файл: ${input.files[0].name}` : '';
  }

  function handleFormSubmit(e, msg) {
    e.preventDefault();
    toast(msg || 'Заявка отправлена!');
    e.target.reset();
    const fn = e.target.querySelector('.file-name');
    if (fn) fn.textContent = '';
  }

  function openNewsArticle(id) {
    const n = DATA.news.find(x => x.id === id);
    if (!n) return;
    $('#modalCategory').textContent = n.label;
    $('#modalTitle').textContent = n.title;
    $('#modalSub').textContent = `${n.date} · Журнал DuoTEC`;
    $('#pMac').textContent = 'NEWS';
    $('#pImei').textContent = `#${n.id}`;
    $('#pId').textContent = n.type.toUpperCase();
    $('#pTos').textContent = 'DUOTEC';
    $('#pSts').textContent = 'PUBLISHED';
    $('#tab-specs').innerHTML = `<p style="font-size:15px;line-height:1.7;color:var(--text)">${escapeHtml(n.text)}</p><p style="font-size:13.5px;line-height:1.65;color:var(--text-muted);margin-top:14px">Полный материал и технические файлы доступны по запросу в отделе техподдержки: <a href="mailto:support@duotec.ru" style="color:var(--accent);font-weight:600">support@duotec.ru</a>.</p>`;
    $('#tab-settings').innerHTML = `<p style="color:var(--text-muted);font-size:13.5px">Для статей и новостей раздел настроек не применяется.</p>`;
    $('#tab-scheme').innerHTML = `<p style="color:var(--text-muted);font-size:13.5px">Схемы подключения доступны в паспорте соответствующего терминала.</p>`;
    $('#tab-docs').innerHTML = `<div class="doc-item" onclick="app.closeProduct();app.navigate('equipment')"><div class="doc-item__name">Перейти к каталогу оборудования DTM</div><div class="doc-item__meta">Открыть →</div></div>`;
    $$('.modal-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'specs'));
    $$('.tab-pane').forEach(pane => pane.classList.remove('active'));
    $('#tab-specs')?.classList.add('active');
    $('#productModal').classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  // ================= ALWAYS-VISIBLE STICKY HEADER =================
  function initSmartHeader() {
    const header = $('.header');
    if (!header) return;
    let ticking = false;
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        header.classList.remove('is-hidden');
        header.classList.toggle('is-scrolled', window.scrollY > 10);
        ticking = false;
      });
    }, { passive: true });
  }

  // ================= LIGHT / DARK THEME =================
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('duotec-theme', theme); } catch (e) {}
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // ================= MULTI-LANGUAGE (RU / EN / ES / KZ) =================
  const I18N = {
    ru: {
      warranty: 'Гарантия 1000 дней', orderPrice: 'Заказать / Прайс', searchPlaceholder: 'Поиск по сайту…',
      heroBadge: 'Российский разработчик и производитель',
      heroTitle: 'Спутниковый мониторинг <span class="grad">нового поколения</span>',
      heroLead: 'Навигационные терминалы DTM и экосистема датчиков DTA для транспорта, спецтехники, контроля топлива и стационарных объектов. Собственное производство полного цикла в Московской области.',
      ctaCatalog: 'Смотреть оборудование', ctaCompare: 'Сравнить трекеры', ctaCustom: 'Разработка по ТЗ',
      navCatalog: 'Каталог', navCompare: 'Сравнение', navCoverage: 'Покрытие', navEco: 'Экосистема', navCompany: 'Компания',
      megaDtm: 'DTM · Навигационные трекеры', megaDta: 'DTA · Модули расширения',
      megaCompare: 'Сравнение 3 в 1 →', megaCustom: 'Разработка по ТЗ →',
      advKicker: 'Преимущества', advTitle: 'Инженерный подход в каждой детали',
      ecoKicker: 'Единая экосистема DuoTEC', ecoTitle: 'От датчика до аналитики — всё своё',
      ecoLead: 'Полная технологическая цепочка собственного производства: периферия, трекеры, облачная настройка и система спутникового мониторинга в одном контуре.',
      cmpKicker: '03 / Подбор оборудования', cmpTitle: 'Сравнение трекеров в 3 режимах',
      cmpLead: 'Сопоставьте серии, модели внутри линейки или соберите собственную таблицу с фильтром различий.',
      rdKicker: 'R&D · Контрактная разработка', rdTitle: 'Индивидуальная разработка <span class="grad">по вашему ТЗ</span>',
      rdLead: 'Не нашли подходящее серийное решение? Спроектируем терминал, датчик или прошивку под специфику вашего проекта — от прототипа и испытаний до серийного выпуска на нашем заводе.',
      kpi1Val: '1000 дней', kpi1Lbl: 'официальной гарантии', kpi2Val: '7 серий', kpi2Lbl: 'терминалов DTM', kpi3Val: '20 моделей', kpi3Lbl: '+ 8 датчиков DTA', kpi4Val: 'с 2015', kpi4Lbl: 'опыт разработки',
      adv1T: 'Своё производство', adv1P: 'Полный цикл разработки и сборки на собственной линии в России.',
      adv2T: 'Гарантия 1000 дней', adv2P: 'Расширенная заводская гарантия и прямая техподдержка производителя.',
      adv3T: 'Открытый протокол', adv3P: 'DTM, EXTERNAL, USER_AG, EGTS — быстрая интеграция в любые системы.',
      adv4T: 'Совместимость', adv4P: 'Работает с ведущими платформами мониторинга: Wialon, ГЛОНАССSoft, СКАУТ, 1С.',
      adv5T: 'Единая экосистема', adv5P: 'Терминалы DTM, датчики DTA и облачный конфигуратор DuoTec HUB.',
      cmpBtn: 'Открыть сравнение →', rdBtn1: 'Отправить ТЗ на расчёт →', rdBtn2: 'Связаться с инженером',
      newsKicker: 'Журнал', newsTitle: 'Новости и кейсы', solKicker: 'Отрасли', solTitle: 'Решения для вашего бизнеса',
      footerTag: 'Российская разработка и производство оборудования для спутникового мониторинга и телеметрии.'
    },
    en: {
      warranty: '1000-day Warranty', orderPrice: 'Order / Price List', searchPlaceholder: 'Search site…',
      heroBadge: 'Russian Developer & Manufacturer',
      heroTitle: 'Next-Generation <span class="grad">Satellite Monitoring</span>',
      heroLead: 'DTM navigation terminals and DTA expansion sensor ecosystem for fleets, heavy machinery, fuel monitoring, and stationary assets. Full-cycle in-house manufacturing.',
      ctaCatalog: 'Explore Equipment', ctaCompare: 'Compare Trackers', ctaCustom: 'Custom R&D',
      navCatalog: 'Catalog', navCompare: 'Compare', navCoverage: 'Coverage', navEco: 'Ecosystem', navCompany: 'Company',
      megaDtm: 'DTM · Navigation Trackers', megaDta: 'DTA · Expansion Modules',
      megaCompare: '3-Mode Compare →', megaCustom: 'Custom R&D →',
      advKicker: 'Advantages', advTitle: 'Precision engineering in every detail',
      ecoKicker: 'Unified DuoTEC Ecosystem', ecoTitle: 'From sensor to analytics — all in-house',
      ecoLead: 'A complete vertically integrated stack: sensors, trackers, cloud configuration, and satellite monitoring platform in one unified contour.',
      cmpKicker: '03 / Selection Tool', cmpTitle: 'Compare trackers in 3 modes',
      cmpLead: 'Compare entire series, models within a line, or build a custom matrix with a differences-only filter.',
      rdKicker: 'R&D · Contract Engineering', rdTitle: 'Custom hardware <span class="grad">to your spec</span>',
      rdLead: 'Need a tailored device? We design custom terminals, sensors, and firmware — from prototype and testing to mass production at our facility.',
      kpi1Val: '1000 days', kpi1Lbl: 'factory warranty', kpi2Val: '7 series', kpi2Lbl: 'DTM trackers', kpi3Val: '20 models', kpi3Lbl: '+ 8 DTA sensors', kpi4Val: 'since 2015', kpi4Lbl: 'R&D experience',
      adv1T: 'In-house production', adv1P: 'Full-cycle design and assembly on our own manufacturing line.',
      adv2T: '1000-day Warranty', adv2P: 'Extended factory warranty and direct engineering support.',
      adv3T: 'Open protocols', adv3P: 'DTM, EXTERNAL, USER_AG, EGTS — fast integration with any platform.',
      adv4T: 'Compatibility', adv4P: 'Works with leading fleet platforms: Wialon, GLONASSsoft, SCOUT, 1C.',
      adv5T: 'Unified ecosystem', adv5P: 'DTM trackers, DTA sensors, DuoTec HUB, and DuoTec Monitor.',
      cmpBtn: 'Open comparison →', rdBtn1: 'Send your spec →', rdBtn2: 'Contact engineer',
      newsKicker: 'Journal', newsTitle: 'News & Case Studies', solKicker: 'Industries', solTitle: 'Solutions for your business',
      footerTag: 'Development and manufacturing of satellite monitoring and telemetry hardware.'
    },
    es: {
      warranty: 'Garantía de 1000 días', orderPrice: 'Solicitar / Precios', searchPlaceholder: 'Buscar en el sitio…',
      heroBadge: 'Desarrollador y fabricante ruso',
      heroTitle: 'Monitoreo satelital <span class="grad">de nueva generación</span>',
      heroLead: 'Terminales de navegación DTM y ecosistema de sensores DTA para flotas, maquinaria pesada, control de combustible y objetos fijos. Producción propia de ciclo completo.',
      ctaCatalog: 'Ver equipos', ctaCompare: 'Comparar modelos', ctaCustom: 'Desarrollo a medida',
      navCatalog: 'Catálogo', navCompare: 'Comparar', navCoverage: 'Cobertura', navEco: 'Ecosistema', navCompany: 'Empresa',
      megaDtm: 'DTM · Terminales de navegación', megaDta: 'DTA · Módulos de expansión',
      megaCompare: 'Comparación 3 en 1 →', megaCustom: 'Desarrollo a medida →',
      advKicker: 'Ventajas', advTitle: 'Ingeniería de precisión en cada detalle',
      ecoKicker: 'Ecosistema unificado DuoTEC', ecoTitle: 'Del sensor a la analítica — todo propio',
      ecoLead: 'Cadena tecnológica completa de fabricación propia: periféricos, terminales, configuración en la nube y plataforma de monitoreo satelital.',
      cmpKicker: '03 / Selección', cmpTitle: 'Comparación en 3 modos',
      cmpLead: 'Compare series completas, modelos dentro de una línea o cree su propia tabla con filtro de diferencias.',
      rdKicker: 'I+D · Ingeniería a medida', rdTitle: 'Desarrollo personalizado <span class="grad">según sus requisitos</span>',
      rdLead: 'Diseñamos terminales, sensores y firmware específicos para su proyecto: desde el prototipo hasta la producción en serie.',
      kpi1Val: '1000 días', kpi1Lbl: 'garantía de fábrica', kpi2Val: '7 series', kpi2Lbl: 'terminales DTM', kpi3Val: '20 modelos', kpi3Lbl: '+ 8 sensores DTA', kpi4Val: 'desde 2015', kpi4Lbl: 'experiencia I+D',
      adv1T: 'Producción propia', adv1P: 'Ciclo completo de diseño y ensamblaje en nuestra propia fábrica.',
      adv2T: 'Garantía de 1000 días', adv2P: 'Garantía extendida y soporte directo de ingeniería.',
      adv3T: 'Protocolos abiertos', adv3P: 'DTM, EXTERNAL, USER_AG, EGTS — integración rápida en cualquier sistema.',
      adv4T: 'Compatibilidad', adv4P: 'Compatible con Wialon, GLONASSsoft, SCOUT, 1C y más.',
      adv5T: 'Ecosistema unificado', adv5P: 'Terminales DTM, sensores DTA, DuoTec HUB y DuoTec Monitor.',
      cmpBtn: 'Abrir comparación →', rdBtn1: 'Enviar especificaciones →', rdBtn2: 'Contactar ingeniero',
      newsKicker: 'Revista', newsTitle: 'Noticias y casos', solKicker: 'Sectores', solTitle: 'Soluciones para su negocio',
      footerTag: 'Desarrollo y fabricación de equipos de monitoreo satelital y telemetría.'
    },
    kz: {
      warranty: '1000 күн кепілдік', orderPrice: 'Тапсырыс / Баға', searchPlaceholder: 'Сайт бойынша іздеу…',
      heroBadge: 'Ресейлік әзірлеуші және өндіруші',
      heroTitle: 'Жаңа буын <span class="grad">спутниктік мониторинг</span>',
      heroLead: 'Көлік, арнайы техника, отын бақылауы және стационарлық нысандарға арналған DTM навигациялық терминалдары мен DTA кеңейту модульдері. Толық циклді өз өндірісі.',
      ctaCatalog: 'Жабдықты көру', ctaCompare: 'Трекерлерді салыстыру', ctaCustom: 'ТТ бойынша әзірлеу',
      navCatalog: 'Каталог', navCompare: 'Салыстыру', navCoverage: 'Қамту', navEco: 'Экожүйе', navCompany: 'Компания',
      megaDtm: 'DTM · Навигациялық трекерлер', megaDta: 'DTA · Кеңейту модульдері',
      megaCompare: '3 режимде салыстыру →', megaCustom: 'ТТ бойынша әзірлеу →',
      advKicker: 'Артықшылықтар', advTitle: 'Әр бөлшекте инженерлік дәлдік',
      ecoKicker: 'Бірыңғай DuoTEC экожүйесі', ecoTitle: 'Датчиктен аналитикаға дейін — бәрі өзіміздікі',
      ecoLead: 'Өз өндірісіміздің толық технологиялық тізбегі: периферия, трекерлер, бұлтты баптау және спутниктік мониторинг жүйесі.',
      cmpKicker: '03 / Таңдау', cmpTitle: 'Трекерлерді 3 режимде салыстыру',
      cmpLead: 'Серияларды, модельдерді салыстырыңыз немесе айырмашылықтар сүзгісі бар өз кестеңізді жинаңыз.',
      rdKicker: 'R&D · Келісімшарттық әзірлеу', rdTitle: 'Сіздің ТТ бойынша <span class="grad">жеке әзірлеу</span>',
      rdLead: 'Дайын сериялық шешім табылмады ма? Прототиптен сериялық өндіріске дейін арнайы терминал, датчик немесе бағдарламалық жасақтама жасаймыз.',
      kpi1Val: '1000 күн', kpi1Lbl: 'зауыт кепілдігі', kpi2Val: '7 серия', kpi2Lbl: 'DTM трекерлері', kpi3Val: '20 модель', kpi3Lbl: '+ 8 DTA датчигі', kpi4Val: '2015-тен', kpi4Lbl: 'өндіріс тәжірибесі',
      adv1T: 'Өз өндірісі', adv1P: 'Толық циклді әзірлеу және өз желімізде құрастыру.',
      adv2T: '1000 күн кепілдік', adv2P: 'Кеңейтілген зауыт кепілдігі және тікелей инженерлік қолдау.',
      adv3T: 'Ашық хаттама', adv3P: 'DTM, EXTERNAL, USER_AG, EGTS — кез келген жүйемен интеграция.',
      adv4T: 'Үйлесімділік', adv4P: 'Wialon, ГЛОНАССSoft, СКАУТ, 1С платформаларымен жұмыс істейді.',
      adv5T: 'Бірыңғай экожүйе', adv5P: 'DTM трекерлері, DTA датчиктері, HUB және Monitor.',
      cmpBtn: 'Салыстыруды ашу →', rdBtn1: 'ТТ жіберу →', rdBtn2: 'Инженермен байланысу',
      newsKicker: 'Журнал', newsTitle: 'Жаңалықтар мен кейстер', solKicker: 'Салалар', solTitle: 'Бизнесіңізге арналған шешімдер',
      footerTag: 'Спутниктік мониторинг және телеметрия жабдығын әзірлеу және өндіру.'
    }
  };

  function setLang(lang) {
    const dict = I18N[lang] || I18N.ru;
    document.documentElement.lang = lang === 'kz' ? 'kk' : lang;
    try { localStorage.setItem('duotec-lang', lang); } catch (e) {}
    const sel = $('#langSelect');
    if (sel) sel.value = lang;
    $$('[data-i18n]').forEach(el => {
      const k = el.dataset.i18n;
      if (dict[k]) el.innerHTML = dict[k];
    });
    // Also update top-level nav labels cleanly
    const navMap = {
      equipment: dict.navCatalog,
      compare: dict.navCompare,
      coverage: dict.navCoverage,
      about: dict.navCompany
    };
    $$('.nav-link[data-nav]').forEach(link => {
      const label = navMap[link.dataset.nav];
      if (!label) return;
      const svg = link.querySelector('svg');
      link.innerHTML = svg ? `${label} ${svg.outerHTML}` : label;
    });
    const ecoLink = $('.nav-link[href="#ecosystem"]');
    if (ecoLink) {
      const svg = ecoLink.querySelector('svg');
      ecoLink.innerHTML = svg ? `${dict.navEco} ${svg.outerHTML}` : dict.navEco;
    }
  }

  // ================= PUBLIC API =================
  window.app = {
    navigate,
    navigateSection,
    openSeries,
    toggleMobileMenu,
    openSearch,
    closeSearch,
    quickSearch,
    pickSearchResult,
    selectCity,
    setMapDistrict,
    goToInstallers,
    setCompareMode,
    toggleDiffOnly,
    resetCompare,
    setCompareSeriesFilter,
    applyComparePreset,
    toggleCustomModel,
    compareSeriesModels,
    showPin,
    openProduct,
    closeProduct,
    switchModalTab,
    filterNews,
    filterDta,
    openNewsArticle,
    showInstallers,
    updateFileName,
    handleFormSubmit,
    toggleTheme,
    setLang,
    toast
  };

  // ================= MODERN MOTION EFFECTS =================
  function initScrollProgress() {
    const bar = $('#scrollProgress');
    if (!bar) return;
    let ticking = false;
    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const doc = document.documentElement;
        const max = doc.scrollHeight - doc.clientHeight;
        const pct = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
        bar.style.transform = `scaleX(${pct})`;
        ticking = false;
      });
    }, { passive: true });
  }

  let revealObserver = null;
  function observeReveals() {
    const els = $$('.reveal:not(.is-visible)');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) {
      els.forEach(el => el.classList.add('is-visible'));
      return;
    }
    if (!revealObserver) {
      revealObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12 });
    }
    els.forEach((el, idx) => {
      el.style.setProperty('--reveal-delay', `${Math.min(idx * 55, 240)}ms`);
      revealObserver.observe(el);
    });
  }

  function initSpotlight() {
    const selectors = '.spotlight, .adv-card, .bento-card, .hub-card, .dev-step, .solution-card, .series-card, .product-card';
    document.addEventListener('mousemove', e => {
      const card = e.target.closest(selectors);
      if (!card) return;
      card.classList.add('spotlight');
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      card.style.setProperty('--my', `${e.clientY - rect.top}px`);
    }, { passive: true });
  }

  function initHeroParallax() {
    const stage = $('.hero-device-stage');
    if (!stage || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const front = $('.device-img--front', stage);
    const back = $('.device-img--back', stage);
    const side = $('.device-img--side', stage);
    const chips = $$('.hero-chip:not(.hero-chip--action)', stage);

    stage.addEventListener('mousemove', e => {
      const r = stage.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      if (front) front.style.transform = `translate(calc(-50% + ${nx * 14}px), calc(-48% + ${ny * 10}px))`;
      if (back) back.style.transform = `translate3d(${nx * 6}px, ${ny * 5}px, 0) rotate(10deg)`;
      if (side) side.style.transform = `translate3d(${nx * 9}px, ${ny * 7}px, 0) rotate(-10deg)`;
      chips.forEach((c, i) => {
        const mult = i % 2 === 0 ? 16 : -14;
        c.style.transform = `translate3d(${nx * mult}px, ${ny * 10}px, 0)`;
      });
    }, { passive: true });

    stage.addEventListener('mouseleave', () => {
      if (front) front.style.transform = '';
      if (back) back.style.transform = '';
      if (side) side.style.transform = '';
      chips.forEach(c => { c.style.transform = ''; });
    });
  }

  function initLiveCockpit() {
    const pktEl = $('#livePackets');
    const satEl = $('#liveSats');
    if (!pktEl || !satEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let packets = 1428;
    setInterval(() => {
      packets += 1;
      pktEl.textContent = packets.toLocaleString('ru-RU');
      if (packets % 4 === 0) {
        satEl.textContent = String(11 + (packets % 4));
      }
    }, 1500);
  }

  function populateInstallerSelect() {
    const sel = $('#regionSelect');
    if (!sel) return;
    sel.innerHTML = `<option value="">— Выберите город —</option>` +
      DATA.coverageCities.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
  }

  // ================= INIT =================
  document.addEventListener('DOMContentLoaded', () => {
    try {
      const savedTheme = localStorage.getItem('duotec-theme');
      if (savedTheme) applyTheme(savedTheme);
      const savedLang = localStorage.getItem('duotec-lang');
      if (savedLang) setLang(savedLang);
    } catch (e) {}
    initSmartHeader();
    buildSearchIndex();
    initSearchListeners();
    initHeroCanvas();
    initScrollProgress();
    initSpotlight();
    initHeroParallax();
    initLiveCockpit();
    populateInstallerSelect();
    renderEquipmentSeries();
    renderDta();
    renderNews(DATA.news.slice(0, 3), 'homeNewsGrid');
    renderNews(DATA.news, 'newsGrid');
    renderCoverageInto('home-coverage-mount');
    renderCoverageInto('page-coverage-mount');
    renderCompare();
    observeReveals();
    window.addEventListener('hashchange', applyHashRoute);
    if (window.location.hash && window.location.hash !== '#home') applyHashRoute();
  });
})();
