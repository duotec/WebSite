/* DuoTEC UI: тема и язык переходят между сайтом и порталами вместе с человеком.
   Подключать в <head> без defer, до собственных скриптов портала.
   DuotecUI.from = {theme, lang}: что выбрано там, откуда пришли (только допустимые значения, иначе undefined). */
(function () {
  'use strict';
  var q = new URLSearchParams(location.search), th = q.get('dt-theme'), lg = q.get('dt-lang');
  var ui = window.DuotecUI = { from: { theme: /^(light|dark)$/.test(th) ? th : undefined, lang: /^(ru|en|es|kk)$/.test(lg) ? lg : undefined } };
  if (th || lg) {
    q.delete('dt-theme'); q.delete('dt-lang');
    history.replaceState(history.state, '', location.pathname + (q + '' ? '?' + q : '') + location.hash);
  }
  /* Портал может переопределить: вернуть свои текущие тему и язык */
  ui.now = function () { var d = document.documentElement; return { theme: d.dataset.theme, lang: d.lang }; };
  var HOSTS = /^(hub|monitor|can)\.duotec\.ru$|^webconfigurator\.ru$|^duotec\.github\.io$/;
  function tag(e) {
    var a = e.target.closest && e.target.closest('a[data-dt]');
    if (!a) return;
    var u = new URL(a.href), n = ui.now();
    if (!HOSTS.test(u.hostname) || u.hostname === location.hostname) return;
    if (/^(light|dark)$/.test(n.theme)) u.searchParams.set('dt-theme', n.theme);
    if (/^(ru|en|es|kk)$/.test((n.lang || '').slice(0, 2))) u.searchParams.set('dt-lang', n.lang.slice(0, 2));
    a.href = u;
  }
  document.addEventListener('click', tag, true);
  document.addEventListener('auxclick', tag, true);
  /* Меню сервисов на телефоне: закрыть по Esc и щелчку мимо */
  document.addEventListener('keydown', function (e) {
    var d = e.key === 'Escape' && document.querySelector('.dt-apps[open]');
    if (d) { d.open = false; d.firstElementChild.focus(); }
  });
  document.addEventListener('click', function (e) {
    var d = document.querySelector('.dt-apps[open]');
    if (d && !d.contains(e.target)) d.open = false;
  });
})();
