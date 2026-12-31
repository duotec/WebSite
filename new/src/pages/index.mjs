// Публичные страницы только на русском: подбор, окупаемость, отрасли, база знаний, политика. Собирает tools/build.mjs
import { toolPages } from './tools.mjs';
import { industryPages, INDUSTRIES } from './industries.mjs';
import { knowledgePages, ARTICLES } from './knowledge.mjs';
import { privacyPage } from './privacy.mjs';
export { VEH } from './scene.mjs';

export const sources = ['index', 'tools', 'scene', 'industries', 'knowledge', 'articles', 'privacy'].map(f => `src/pages/${f}.mjs`).concat(['src/kit.mjs', 'src/payback.mjs', 'src/kit-page.js', 'src/payback-page.js', 'src/pages.js', 'src/metrika.js', 'src/pages.css']);
export const scripts = ['kit-page', 'payback-page', 'pages'];   // src/*.js уходят в assets/ как есть, metrika.js только со счётчиком
export const dirs = ['kit', 'payback', 'industries', 'privacy'];   // папки, которые сборка пересоздаёт; partners/ чистит она же

/* c: { href, btn, ext, icon, v, esc, cfg, data: { models, modules }, specials, mon, end } */
export const pages = (c, privacyText) => {
  const crumbs = l => `<div class="wrap"><nav class="bc" aria-label="Путь">${l.map(x => x[1] ? `<a href="${c.href(x[1])}">${x[0]}</a>` : `<span>${c.v(x[0])}</span>`).join('')}</nav></div>`;
  const o = { ...c, crumbs, art: id => ARTICLES.find(a => a.id === id) };
  const bread = (p, url) => p.trail.length ? [{ '@type': 'BreadcrumbList', itemListElement: [['DuoTEC', ''], ...p.trail].map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x[0], item: c.cfg.siteUrl + (x[1] ?? '') })) }] : [];
  return [...toolPages(o), ...industryPages(o), ...knowledgePages(o), ...privacyPage(o, privacyText)].map(p => ({ ...p, ld: url => [...bread(p, url), ...(p.ld?.(url) || [])] }));
};
/* строки для поиска Ctrl K: [адрес, название, слова] */
export const search = has => [
  ['kit/', 'Подбор комплекта', 'подобрать комплект конфигуратор трекер датчики какой выбрать набор'], ['payback/', 'Калькулятор окупаемости', 'окупаемость экономия расчёт расчет выгода срок roi'], ['industries/', 'Комплекты по отраслям', 'отрасли решения'],
  ...INDUSTRIES.map(x => [`industries/${x.id}/`, x.name, 'отрасль ' + x.short + { cargo: ' грузовик фура тягач логистика', refrigerated: ' реф холодильник', construction: ' экскаватор самосвал кран стройка', agriculture: ' трактор комбайн апк поле', 'fuel-tankers': ' бензовоз цистерна азс', 'dangerous-goods': ' допог лесовоз автобус 2216 1378', trailers: ' полуприцеп маяк', 'car-fleets': ' каршеринг такси прокат корпоративный' }[x.id]]),
  ['partners/knowledge/', 'База знаний монтажника', 'инструкция монтаж помощь статьи'], ...ARTICLES.map(a => [`partners/knowledge/${a.id}/`, a.title, a.short + ' ' + a.desc])].filter(x => has(x[0]));
/* несколько статей на странице «Партнёрам» */
export const articleLinks = (href, ids) => ids.map(id => ARTICLES.find(a => a.id === id)).map(a => `<a href="${href(`partners/knowledge/${a.id}/`)}"><b>${a.title}</b><span>${a.short}</span></a>`).join('');
