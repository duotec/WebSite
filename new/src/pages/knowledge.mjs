// База знаний для монтажников и интеграторов: список с отбором и страницы статей
import { ARTICLES, TOPICS } from './articles.mjs';
export { ARTICLES };

const BASE = 'partners/knowledge/';
export const knowledgePages = c => {
  const { href, btn, ext, icon, v, cfg, crumbs, end } = c, topic = Object.fromEntries(TOPICS), plainText = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
  const body = x => typeof x === 'function' ? x({ ...c.data, models: c.data.models.filter(m => (m.status || 'active') === 'active'), modules: c.data.modules.filter(m => (m.status || 'active') === 'active'), href, v }) : v(x);
  const src = l => l.length ? `<p class="kn-s">Источник: ${l.map(([u, n]) => /^http/.test(u) ? ext(u, n) : `<a href="${href(u)}">${n}</a>`).join(', ')}</p>` : '';
  const need = `<section class="sec alt"><div class="wrap sh"><div><h2>Не нашли ответ?</h2><p class="lead">Полные руководства и прошивки лежат на портале документации. По монтажу и настройке отвечает техподдержка.</p></div><div class="acts">${ext(cfg.links.docs, 'Документация', 'btn')}${ext(cfg.links.telegram, 'Telegram', 'btn')}${ext(cfg.links.max, 'MAX', 'btn')}</div></div></section>`;
  const art = (a, n) => {
    const near = [ARTICLES[(n + ARTICLES.length - 1) % ARTICLES.length], ARTICLES[(n + 1) % ARTICLES.length]];
    return `${crumbs([['Партнёрам', 'partners/'], ['База знаний', BASE], [topic[a.topic]]])}
<article class="wrap kn"><header><h1>${v(a.title)}</h1><p class="lead">${v(a.short)}.</p></header><nav class="kn-c" aria-label="Содержание"><b>На странице</b><ol>${a.s.map((s, i) => `<li><a href="#s${i + 1}">${v(s[0])}</a></li>`).join('')}</ol></nav>
<div class="kn-b">${a.s.map((s, i) => `<section id="s${i + 1}"><h2>${v(s[0])}</h2>${body(s[1])}${src(s[2])}</section>`).join('')}${a.kit ? `<p class="acts">${btn(href('kit/'), 'Подобрать комплект', 'pri')}${btn(href('compare/'), 'Сравнить модели')}</p>` : ''}</div></article>
<section class="sec tight"><div class="wrap"><h2 class="vh">Другие статьи</h2><div class="kit big">${near.map(x => `<a href="${href(`${BASE}${x.id}/`)}"><b>${v(x.title)}</b><span>${v(x.short)}</span></a>`).join('')}</div></div></section>${need}`;
  };
  return [{ path: BASE, title: 'База знаний монтажника: терминалы DTM и датчики DTA | DuoTEC', desc: 'Подключение питания, CAN, датчиков топлива и температуры, настройка в HUB, передача в Wialon и Monitor, расшифровка индикаторов. Со ссылками на руководства.', js: ['pages'], trail: [['Партнёрам', 'partners/'], ['База знаний', BASE]],
    body: () => `${crumbs([['Партнёрам', 'partners/'], ['База знаний']])}<div class="wrap ph kn-h"><h1>База знаний монтажника</h1><p class="lead">Короткие инструкции по подключению и настройке. Под каждым разделом стоит ссылка на руководство, из которого он взят.</p></div>
<section class="sec tight"><div class="wrap" id="kn"><div class="kn-f"><div class="seg wrapx" role="group" aria-label="Тема"><button type="button" data-f="" aria-pressed="true">Все</button>${TOPICS.map(t => `<button type="button" data-f="${t[0]}" aria-pressed="false">${t[1]}</button>`).join('')}</div><label class="q">${icon('search')}<input type="search" placeholder="Например, IMEI или RS-485" aria-label="Поиск по статьям"></label></div><p class="vh" role="status"></p>
<ul class="kn-l">${ARTICLES.map(a => `<li data-t="${a.topic}" data-k="${c.esc(plainText([a.title, a.short, topic[a.topic], ...a.s.flatMap(s => [s[0], body(s[1])])].join(' ')).replace(/[\u2060]/g, '').replace(/\u00a0/g, ' '))}"><a href="${href(`${BASE}${a.id}/`)}"><small>${topic[a.topic]}</small><h2>${v(a.title)}</h2><p>${v(a.short)}</p>${icon('right')}</a></li>`).join('')}</ul><p class="kn-0" hidden>Такого в статьях нет. Попробуйте другое слово или спросите поддержку.</p></div></section>${need}` },
  ...ARTICLES.map((a, n) => ({ path: `${BASE}${a.id}/`, title: `${a.title} | DuoTEC`, desc: a.desc, js: a.js ? ['pages'] : [], trail: [['Партнёрам', 'partners/'], ['База знаний', BASE], [a.title, `${BASE}${a.id}/`]], body: () => art(a, n),
    ld: url => [{ '@type': 'TechArticle', headline: a.title, description: a.desc, inLanguage: 'ru', url, mainEntityOfPage: url, articleSection: topic[a.topic], author: { '@id': cfg.siteUrl + '#org', '@type': 'Organization', name: 'DuoTEC', url: cfg.siteUrl }, publisher: { '@id': cfg.siteUrl + '#org', '@type': 'Organization', name: 'DuoTEC', url: cfg.siteUrl }, citation: [...new Set(a.s.flatMap(s => s[2]).map(x => x[0]).filter(u => /^http/.test(u)))] }] }))];
};
