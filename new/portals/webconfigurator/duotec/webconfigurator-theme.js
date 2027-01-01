/* WebConfigurator в стиле сайта DuoTEC: логотип, полоса сервисов, светлая и тёмная тема, перенос темы и языка.
   Подключать в <head> сразу после duotec-ui.js, без defer: тема и язык нужны до запуска приложения.
   Приложение не меняется. Всё, что добавлено сюда, либо стоит рядом с #app, либо дописано в конец шапки. */
(function () {
  'use strict';
  var html = document.documentElement, from = (window.DuotecUI && DuotecUI.from) || {};
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* хранилище закрыто: работаем без памяти */ } }

  /* ТЕМА: пришедшая с сайта → запомненная → светлая, как на сайте (или data-default="dark" у этого <script>) */
  var def = (document.currentScript && document.currentScript.dataset.default) === 'dark' ? 'dark' : 'light';
  function theme(t, keep) { html.dataset.theme = t; if (keep) set('dt-theme', t); }
  var saved = get('dt-theme');
  theme(from.theme || (/^(light|dark)$/.test(saved) ? saved : def), !!from.theme);
  addEventListener('storage', function (e) { if (e.key === 'dt-theme' && /^(light|dark)$/.test(e.newValue)) theme(e.newValue); });

  /* ЯЗЫК: приложение читает localStorage.lang при старте и сразу стирает его, поэтому помним выбор в dt-lang.
     Испанского и казахского здесь нет: es → en, kk → ru. */
  var lang = { ru: 'ru', en: 'en', es: 'en', kk: 'ru' }[from.lang] || get('lang') || get('dt-lang');
  if (lang === 'ru' || lang === 'en') { set('lang', lang); set('dt-lang', lang); html.lang = lang; }

  /* РАЗМЕТКА из общего набора (strip.html) */
  var LINKS = [['https://duotec.github.io/WebSite/new/', 'site'], ['https://hub.duotec.ru/', 'hub'], ['https://monitor.duotec.ru/', 'monitor'], ['https://can.duotec.ru/', 'can'], ['https://webconfigurator.ru/', 'wc'], ['https://docs.duotec.ru/', 'docs']];
  var T = {
    ru: { site: 'Сайт DuoTEC', docs: 'Документация', apps: 'Сервисы DuoTEC', theme: 'Светлая или тёмная тема' },
    en: { site: 'DuoTEC website', docs: 'Documentation', apps: 'DuoTEC services', theme: 'Light or dark theme' }
  };
  var NAMES = { hub: 'HUB', monitor: 'Monitor', can: 'CAN', wc: 'WebConfigurator' };
  function t(k) { return (T[html.lang] || T.ru)[k] || NAMES[k]; }
  function links() {
    return LINKS.map(function (l) {
      return '<a href="' + l[0] + '" data-dt="' + l[1] + '"' + (l[1] === 'wc' ? ' aria-current="page"' : l[1] === 'docs' ? ' class="r"' : '') + '>' + t(l[1]) + '</a>';
    }).join('');
  }
  var LOGO = '<a class="dt-logo" href="#/" aria-label="DuoTEC WebConfigurator"><svg class="dt-mark" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="dt-lg" gradientUnits="userSpaceOnUse" x2="100"><stop stop-color="#0ea5e9"/><stop offset=".55" stop-color="#14b8d4"/><stop offset="1" stop-color="#10b981"/></linearGradient></defs><g fill="none" stroke="url(#dt-lg)" stroke-width="4"><ellipse cx="50" cy="50" rx="45" ry="17"/><ellipse cx="50" cy="50" rx="45" ry="17" transform="rotate(60 50 50)"/><ellipse cx="50" cy="50" rx="45" ry="17" transform="rotate(-60 50 50)"/></g><circle cx="50" cy="50" r="6" fill="url(#dt-lg)"/></svg><svg class="dt-wm" viewBox="20 42 560 82" aria-hidden="true"><g fill="none" stroke-width="13.5" stroke-linecap="round" stroke-linejoin="round"><g class="d"><path d="M39 55.5H102Q119 55.5 117.500 72L115.500 100Q114 116.500 97 116.500H34Z"/><path d="M136.500 69 133.500 103Q132.500 116.500 146 116.500H182Q195 116.500 196 103L201 69"/><path d="M233 69H271Q285 69 284 83L282 103Q281 116.500 267 116.500H229Q216.500 116.500 217.500 103L219 83Q220 69 233 69Z"/></g><g class="t"><path d="M297 55.500H377M337 55.500 331.500 116.500"/><path d="M392 56H471M463 84H400Q390 84 389.500 94L387.500 116H467"/><path d="M565.500 67.500Q565 56 550 55.500H503Q488 55.500 486.500 71L482 101Q481 116.500 496 116.500H545Q561 116.500 562.500 104"/></g></g></svg><span class="dt-prod">WebConfigurator</span></a>';

  function paint(strip) {
    strip.innerHTML = '<div class="dt-strip-in">' + links() + '<details class="dt-apps"><summary>' + t('apps') + '</summary><nav aria-label="' + t('apps') + '">' + links() + '</nav></details></div>';
  }
  function tools() {
    var d = document.createElement('div');
    d.className = 'wc-tools';
    d.innerHTML = '<details class="dt-apps wc-apps"><summary class="wc-ib" title="' + t('apps') + '" aria-label="' + t('apps') + '"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500"/></svg></summary><nav aria-label="' + t('apps') + '">' + links() + '</nav></details>' +
      '<button class="wc-ib" type="button" title="' + t('theme') + '" aria-label="' + t('theme') + '"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg></button>';
    d.lastChild.addEventListener('click', function () { theme(html.dataset.theme === 'dark' ? 'light' : 'dark', true); });
    return d;
  }

  /* Vue пересоздаёт шапку при входе, выходе и смене языка: возвращаем на место то, чего не хватает */
  var strip, shown;
  function sync() {
    html.classList.toggle('dt-public', /^#\/(login|registration)/.test(location.hash));
    if (shown !== html.lang) { shown = html.lang; paint(strip); var old = document.querySelector('.wc-tools'); if (old) old.remove(); }
    var nav = document.querySelector('#app .navbar');
    if (!nav) return;
    var brand = nav.querySelector(':scope > .navbar-brand');
    if (brand && !brand.querySelector('.dt-logo')) brand.insertAdjacentHTML('beforeend', LOGO);
    if (!nav.querySelector(':scope > .wc-tools')) nav.appendChild(tools());
    /* подписи ссылок на приложения прячутся на узком экране: остаётся подсказка */
    nav.querySelectorAll('.navbar-nav > .navbar-brand:not([title])').forEach(function (a) { a.title = a.textContent.trim(); });
    ['username', 'password'].forEach(function (id) { var f = document.getElementById(id); if (f && f.closest('.login') && f.placeholder) { f.setAttribute('aria-label', f.placeholder); } });
  }
  addEventListener('DOMContentLoaded', function () {
    strip = document.createElement('div');
    strip.className = 'dt-strip';
    document.body.insertBefore(strip, document.body.firstChild);
    sync();
    new MutationObserver(sync).observe(document.body, { childList: true, subtree: true });
    new MutationObserver(sync).observe(html, { attributes: true, attributeFilter: ['lang'] });
    addEventListener('hashchange', sync);
  });
})();
