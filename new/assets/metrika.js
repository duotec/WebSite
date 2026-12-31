/* Яндекс Метрика. Файл подключается, только если в data/config.json указан metrika. Счётчик грузится после согласия посетителя, в демо-магазине не работает */
(() => {
const s = document.currentScript, id = +s.dataset.id, KEY = 'dt-metrika', get = () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set = v => { try { localStorage.setItem(KEY, v); } catch {} };
if (!id || window.DTShop?.demo) return;
let on = false;
const start = () => {
  if (on) return; on = true;
  window.ym = window.ym || function () { (window.ym.a = window.ym.a || []).push(arguments); }; window.ym.l = +new Date();
  const e = document.createElement('script'); e.async = true; e.src = 'https://mc.yandex.ru/metrika/tag.js'; document.head.append(e);
  window.ym(id, 'init', { clickmap: false, trackLinks: true, accurateTrackBounce: true, webvisor: false });
};
window.DTGoal = n => { if (on) window.ym(id, 'reachGoal', n); };
const ask = () => {
  if (document.querySelector('.mtk')) return;
  const d = document.createElement('section'); d.className = 'mtk'; d.setAttribute('aria-label', 'Статистика посещений');
  d.innerHTML = `<p>Можно считать посещения через Яндекс Метрику? Так мы видим, какие страницы полезны.${s.dataset.privacy ? ` <a href="${s.dataset.privacy}">Политика обработки данных</a>` : ''}</p><div><button type="button" class="btn sm" data-v="1">Разрешить</button><button type="button" class="btn sm" data-v="0">Не надо</button></div>`;
  d.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; set(b.dataset.v); d.remove(); if (b.dataset.v === '1') start(); else if (on) { document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(n => /^_ym/.test(n)).forEach(n => ['', '; domain=' + location.hostname, '; domain=.' + location.hostname].forEach(h => { document.cookie = `${n}=; max-age=0; path=/${h}`; })); location.reload(); } });
  document.body.append(d); return d;
};
if (get() === '1') start(); else if (get() !== '0') ask();
// передумать можно в любой момент: ссылка в самом низу страницы
const p = document.querySelector('.ftr .legal'); if (p) { const b = document.createElement('button'); b.type = 'button'; b.className = 'mtk-b'; b.textContent = 'Статистика посещений'; b.onclick = () => ask()?.querySelector('button').focus(); p.append(' ', b); }
})();
