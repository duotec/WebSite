// Сборка сайта: node tools/build.mjs   (без зависимостей)
// data/*.json + src/* -> index.html, catalog/, compare/ ... и копии en/ es/ kz/
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { icon, drawing, logo } from '../src/icons.mjs';
import { UI, VAL } from '../src/i18n.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');
const json = f => JSON.parse(read(f));
const cfg = json('data/config.json');
const { rows, models: act } = json('data/dtm.json');
const dta = json('data/dta.json'), places = json('data/places.json'), legacy = json('data/legacy.json'), conn = json('data/connectors.json');
const models = [...act.map(m => ({ ...m, status: 'active' })), ...legacy.map(m => ({ ...m, status: m.series === 'L' ? 'archive' : 'support' }))];
const byId = Object.fromEntries(models.map(m => [m.id, m]));
const LANGS = [['ru', '', 'RU', 'Русский'], ['en', 'en/', 'EN', 'English'], ['es', 'es/', 'ES', 'Español'], ['kk', 'kz/', 'KZ', 'Қазақша']];

/* ---------- перевод ---------- */
const uiMap = new Map(UI.map(r => [r[0], r])), missing = new Set();
const vals = [...VAL].sort((a, b) => b[0].length - a[0].length);
let L = 0;
const t = s => nb(t0(s));
const t0 = s => { if (!L) return s; const r = uiMap.get(s); if (r?.[L]) return r[L]; missing.add(s); return s; };
const v = s => nb(v0(s));
const v0 = s => {   // значения ТТХ: замена известных фраз
  if (!L || !/[А-Яа-я]/.test(s)) return s;
  if (uiMap.get(s)?.[L]) return uiMap.get(s)[L];
  let o = s, slots = [];
  for (const r of vals) while (o.includes(r[0])) { o = o.replace(r[0], `\u0001${slots.length}\u0002`); slots.push(r[L]); }
  if (/[А-Яа-я]/.test(o)) missing.add('ЗНАЧЕНИЕ: ' + s + ' => ' + o);
  return o.replace(/\u0001(\d+)\u0002/g, (_, i) => slots[i]);
};
const nb = s => s.replace(/(\d)–(\d)/g, '$1\u2060–\u2060$2').replace(/(\d|\)) (В|Гц|ГГц|ГБ|мАч|мА|м|мм|°C|V|Hz|GHz|GB|mAh|mA|mm|мАс|Мбит\/с|Mbit\/s)(?![\wа-яё])/g, '$1\u00a0$2').replace(/(\d) (\d{3})/g, '$1\u00a0$2').replace(/× /g, '×\u00a0').replace(/−(\d+)…\+/g, '−$1…+');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- совместимость ---------- */
const compat = (mod, m) => {   // «M, S (SC), B, C»
  const s = mod.values[8];
  if (m.series === 'S' && /S \(SC\)/.test(s)) return m.id === 'dtm-sc';
  return s.replace(/\(.*?\)/g, '').split(',').map(x => x.trim()).includes(m.series);
};
const cats = [['can', 'CAN и защита'], ['fuel', 'Топливо'], ['temp', 'Температура'], ['tilt', 'Наклон']];
const catOf = m => /CAN/.test(m.values[0]) ? 'can' : /топлив/i.test(m.values[0]) ? 'fuel' : /Темп/.test(m.values[0]) ? 'temp' : 'tilt';

/* ---------- общие части ---------- */
let R = '';                     // относительный путь до корня текущего языка
let A = '';                     // до корня сайта
const hash = createHash('md5').update(read('src/site.css') + read('src/site.js') + JSON.stringify([models, dta, places, UI, VAL])).digest('hex').slice(0, 8);
const href = p => (R + p) || './';
const btn = (h, s, c = '') => `<a class="btn ${c}" href="${h}">${s}</a>`;
const ext = (u, s, c = '') => `<a ${c ? `class="${c}" ` : ''}href="${u}" target="_blank" rel="noopener">${s}${icon('out', 'i-s')}</a>`;
const eco = () => [['DuoTec Monitor', cfg.links.monitor, t('Система мониторинга')], ['DuoTec HUB', cfg.links.hub, t('Настройка по USB, BLE и IMEI')], ['WebConfigurator', cfg.links.webconfigurator, t('Конфигуратор в браузере')], [t('Документация'), cfg.links.docs, 'docs.duotec.ru']];
const seriesName = { M: 'DTM M Series', S: 'DTM S Series', X: 'DTM X-Line', A: 'DTM A Series', B: 'DTM B Series', C: 'DTM C Series', C4: 'DTM C4 Series', L: 'DTM L Series' };
const photo = (n, alt, sizes, eager) => `<img src="${A}assets/${n}-640.webp" srcset="${A}assets/${n}-640.webp 640w, ${A}assets/${n}-1300.webp 1300w" sizes="${sizes}" width="1300" height="${{ 'dtm-mf-angle': 918, 'dtm-m-front': 770, 'dtm-mf-sim': 889 }[n]}" alt="${alt}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'}>`;

function header(cur, path) {
  const nav = (p, s, k) => `<li><a href="${href(p)}"${cur === k ? ' aria-current="page"' : ''}>${s}</a></li>`;
  const mlist = s => act.filter(m => m.series === s).map(m => `<a href="${href(`catalog/${m.id}/`)}"><b>${m.name}</b><span>${v(m.values[1])}</span></a>`).join('');
  return `<a class="skip" href="#main">${t('К содержанию')}</a>
<div class="top"><div class="wrap">
<a href="tel:${cfg.phone.replace(/[^+\d]/g, '')}">${cfg.phone}</a><a href="mailto:${cfg.mail}">${cfg.mail}</a><a class="m-hide" href="${cfg.links.telegram}" target="_blank" rel="noopener">Telegram</a><a class="m-hide" href="${cfg.links.max}" target="_blank" rel="noopener">MAX</a>
<b class="warr">${t('Гарантия 1000 дней')}</b></div></div>
<header class="hdr"><div class="wrap">
<a class="logo" href="${href('')}" aria-label="DuoTEC, ${t('на главную')}">${logo}DuoTec</a>
<button class="ib burger" type="button" aria-expanded="false" aria-controls="nav" aria-label="${t('Меню')}">${icon('menu')}</button>
<nav id="nav" aria-label="${t('Основное меню')}"><ul>
<li class="sub"><a href="${href('catalog/')}"${cur === 'catalog' ? ' aria-current="page"' : ''}>${t('Каталог')}</a><button type="button" aria-expanded="false" aria-label="${t('Открыть раздел')}: ${t('Каталог')}">${icon('down')}</button>
<div class="drop mega"><div><h3>DTM M Series</h3>${mlist('M')}</div><div><h3>DTM S Series</h3>${mlist('S')}</div><div><h3>DTM X-Line</h3>${mlist('X')}<h3><a href="${href('catalog/')}#support">${t('Поддержка и архив')}</a></h3></div><div><h3>${t('Модули DTA')}</h3>${dta.modules.map(m => `<a href="${href(`catalog/${m.id}/`)}"><b>${v(m.name)}</b></a>`).join('')}</div></div></li>
${nav('compare/', t('Сравнение'), 'compare')}${nav('coverage/', t('Где мы работаем'), 'coverage')}
<li class="sub"><a href="${href('')}#ecosystem">${t('Экосистема')}</a><button type="button" aria-expanded="false" aria-label="${t('Открыть раздел')}: ${t('Экосистема')}">${icon('down')}</button><div class="drop">${eco().map(e => `<a href="${e[1]}" target="_blank" rel="noopener"><b>${e[0]}</b><span>${e[2]}</span></a>`).join('')}</div></li>
${nav('development/', t('Разработка по ТЗ'), 'development')}${nav('partners/', t('Монтаж и партнёрство'), 'partners')}${nav('about/', t('О компании'), 'about')}</ul></nav>
<div class="tools"><button class="srch" type="button" data-search aria-label="${t('Поиск')}">${icon('search')}<span>${t('Поиск')}</span><kbd>Ctrl K</kbd></button>
<div class="lang sub"><button type="button" aria-expanded="false" aria-label="${t('Язык')}">${LANGS[L][2]}${icon('down')}</button><div class="drop">${LANGS.map((l, i) => `<a href="${A}${l[1]}${path}${A || l[1] || path ? '' : './'}" hreflang="${l[0]}" lang="${l[0]}"${i === L ? ' aria-current="true"' : ''} data-lang>${l[3]}</a>`).join('')}</div></div>
<button class="ib" type="button" data-theme-btn aria-label="${t('Светлая или тёмная тема')}">${icon('theme')}</button></div></div></header>`;
}
const footer = () => `<footer class="ftr"><div class="wrap"><div class="f-main"><div><a class="logo" href="${href('')}">${logo}DuoTec</a><p>${t('Терминалы DTM и модули DTA. Разработка, производство и поддержка в одной компании.')}</p><p><b>${t('Гарантия 1000 дней')}</b></p></div>
<div><h2>${t('Оборудование')}</h2><a href="${href('catalog/')}">${t('Трекеры DTM')}</a><a href="${href('catalog/')}#dta">${t('Модули DTA')}</a><a href="${href('compare/')}">${t('Сравнение')}</a><a href="${href('development/')}">${t('Разработка по ТЗ')}</a></div>
<div><h2>${t('Экосистема')}</h2>${eco().map(e => `<a href="${e[1]}" target="_blank" rel="noopener">${e[0]}</a>`).join('')}</div>
<div><h2>${t('Компания')}</h2><a href="${href('about/')}">${t('О компании')}</a><a href="${href('coverage/')}">${t('Где мы работаем')}</a><a href="${href('partners/')}">${t('Монтаж и партнёрство')}</a><a href="${href('about/')}#contacts">${t('Контакты')}</a></div>
<div><h2>${t('Связаться')}</h2><a href="tel:${cfg.phone.replace(/[^+\d]/g, '')}">${cfg.phone}</a><a href="mailto:${cfg.mail}">${cfg.mail}</a><a href="${cfg.links.telegram}" target="_blank" rel="noopener">Telegram @DuoTecbot</a><a href="${cfg.links.max}" target="_blank" rel="noopener">MAX</a></div></div>
<p class="legal">© ${cfg.year} ${t('ООО «ДУОТЭК»')}. ${t('Производитель может изменять характеристики без предварительного уведомления.')}</p></div></footer>`;

const field = (id, label, o = {}) => `<div class="fld${o.wide ? ' wide' : ''}"><label for="${id}">${label}${o.req ? '' : ` <small>${t('необязательно')}</small>`}</label>${o.area ? `<textarea id="${id}" name="${esc(label)}" rows="4"${o.req ? ' required' : ''}></textarea>` : o.opts ? `<select id="${id}" name="${esc(label)}">${o.opts.map(x => `<option>${x}</option>`).join('')}</select>` : `<input id="${id}" name="${esc(label)}" type="${o.type || 'text'}"${o.ac ? ` autocomplete="${o.ac}"` : ''}${o.req ? ' required' : ''}>`}</div>`;
const form = (id, subject, body, cta) => `<form class="form" id="${id}" data-subject="${esc(subject)}">${body}
<label class="chk wide"><input type="checkbox" required> <span>${t('Согласен на обработку персональных данных')}</span></label>
<div class="wide f-end"><button class="btn pri" type="submit">${cta}</button><p class="f-msg" role="status"></p></div></form>`;
const contactF = p => field(p + '-n', t('Имя'), { req: 1, ac: 'name' }) + field(p + '-c', t('Компания'), { ac: 'organization' }) + field(p + '-t', t('Телефон'), { req: 1, type: 'tel', ac: 'tel' }) + field(p + '-e', 'Email', { req: 1, type: 'email', ac: 'email' });

/* ---------- блоки ---------- */
const channels = () => [['speed', t('Скорость'), t('км/ч')], ['rpm', t('Обороты, CAN FD'), t('об/мин')], ['fuel', t('Топливо, ДУТ HLS'), '%'], ['temp', t('Рефрижератор, BTS v6'), '°C'], ['lte', t('Сигнал LTE'), t('дБм')], ['gnss', t('Спутники GNSS'), t('шт.')]];
const live = () => `<section class="live" aria-label="${t('Поток телеметрии в DuoTec Monitor')}"><div class="wrap"><div class="live-h"><span class="dot"></span><h2>LIVE · ${t('Поток телеметрии в DuoTec Monitor')}</h2><span class="demo">${t('демонстрационные данные DTM MF')}</span><output id="pos">55.75338, 37.60445</output><button type="button" class="ib" id="live-btn" aria-label="${t('Пауза')}" data-p="${t('Пауза')}" data-r="${t('Продолжить')}">${icon('pause', 'p')}${icon('play', 'r')}</button></div>
<div class="chs">${channels().map(c => `<div class="ch" data-ch="${c[0]}"><span>${c[1]}</span><p><b>0</b> ${c[2]}</p><svg viewBox="0 0 200 44" preserveAspectRatio="none" aria-hidden="true"><path class="ar"/><path class="ln"/></svg></div>`).join('')}</div></div></section>`;

const compareBlock = short1 => `<div class="cmp" id="cmp"${short1 ? ' data-short' : ''}><div class="cmp-bar"><div class="seg" role="group" aria-label="${t('Режим сравнения')}"><button type="button" data-mode="series">${t('По сериям')}</button><button type="button" data-mode="models">${t('Внутри серии')}</button><button type="button" data-mode="custom">${t('Свой выбор')}</button></div><label class="sw"><input type="checkbox" id="diff"><i></i>${t('Только различия')}</label><div class="exp"><button class="btn sm" type="button" id="csv">${icon('file')}CSV</button><button class="btn sm" type="button" id="pdf">${icon('print')}PDF</button></div></div><div id="cmp-sub"></div><p class="note" id="cmp-n" role="status"></p><div class="tw" id="cmp-t" tabindex="0" role="region" aria-label="${t('Таблица сравнения')}"></div><noscript>${t('Для сравнения включите JavaScript. Характеристики есть на странице каждой модели.')}</noscript></div>`;

const regions = [...new Set(places.map(p => p.region))];
const mapBlock = () => `<div class="map" id="map" data-cta="${t('Заказать монтаж')}"><div class="map-l"><div class="seg wrapx" role="group" aria-label="${t('Регион')}"><button type="button" data-reg="" aria-pressed="true">${t('Все')}</button>${regions.map(r => `<button type="button" data-reg="${r}" aria-pressed="false">${t(r)}</button>`).join('')}</div>
<label class="q">${icon('search')}<input type="search" id="city-q" placeholder="${t('Город или страна')}" aria-label="${t('Город или страна')}"></label><div class="cities" id="cities">${[...new Set(places.map(p => p.country))].map(c => `<div data-c><h3>${t(c)}</h3>${places.map((p, i) => p.country === c ? `<button type="button" data-i="${i}" data-r="${p.region}"><b>${t(p.city)}</b><span>${t(p.role)}</span></button>` : '').join('')}</div>`).join('')}<div role="status"><div class="empty" hidden><p>${t('В этом городе нас пока нет. Оставьте заявку, подскажем ближайших монтажников.')}</p><a class="btn sm" href="${href('partners/')}#install">${t('Заказать монтаж')}</a></div></div></div></div><div class="map-r"><svg id="world" role="img" aria-label="${t('Карта городов присутствия DuoTEC')}"></svg><div class="tip" id="tip" hidden></div></div></div>`;

const stages = () => [['Анализ ТЗ', 'Изучаем объект, интерфейсы и условия работы. Возвращаемся с вопросами и оценкой.'], ['Прототип и плата', 'Проектируем схему, плату и корпус. Пишем прошивку под ваш протокол.'], ['Пилотная партия', 'Испытываем в климатической камере и на ваших объектах, вносим правки.'], ['Серийный выпуск', 'Собираем на своей линии. Партии от 50 штук.']];
const rdForm = () => form('rd', t('Разработка по ТЗ'), contactF('rd') + `<fieldset class="wide"><legend>${t('Условия эксплуатации')}</legend>${['Стандартный корпус', 'IP67', 'Взрывозащита Ex', '−50…+85 °C'].map(x => `<label class="chk"><input type="checkbox" name="${t('Условия эксплуатации')}" value="${t(x)}"> <span>${t(x)}</span></label>`).join('')}</fieldset>` + field('rd-v', t('Объём партии'), { req: 1, opts: ['Пока не знаю', 'Прототип, до 50 шт.', '50–500 шт.', 'Более 500 шт.'].map(t) }) + field('rd-d', t('Желаемый срок')) + field('rd-m', t('Задача: что измеряете и куда передаёте данные'), { area: 1, wide: 1, req: 1 }), t('Отправить заявку'));
const rd = h => `<section class="rd${h === 'h1' ? ' lite' : ''}" id="rd-block"><div class="wrap"><div class="rd-t"><${h}>${t('Разработаем терминал, датчик или прошивку по вашему ТЗ')}</${h}><p class="lead">${t('Контрактная разработка для задач, под которые нет готового прибора: своя плата, нестандартный корпус IP67 или Ex, работа от −50 до +85 °C, протокол заказчика. Серийные партии от 50 штук.')}</p><ol class="stages">${stages().map(s => `<li><h3>${t(s[0])}</h3><p>${t(s[1])}</p></li>`).join('')}</ol>${h === 'h1' ? `<dl class="figs">${[['50', 'штук, минимальная серия'], ['−50…+85 °C', 'диапазон работы'], ['IP67 / Ex', 'исполнение корпуса']].map(f => `<div><dd>${f[0]}</dd><dt>${t(f[1])}</dt></div>`).join('')}</dl>` : ''}</div><div class="rd-f"><h3>${t('Заявка на расчёт')}</h3>${rdForm()}</div></div></section>`;

const inputs = m => m.values[18] !== '—' ? m.values[18] : m.values.slice(19, 21).filter(x => x !== '—').join(' + ') || '—';
const needs = [['4G', m => /4G/.test(m.values[2])], ['CAN', m => m.values[12] !== '—'], ['CAN FD', m => /FD/.test(m.values[12])], ['RS-485', m => m.values[14] !== '—'], ['RS-232', m => m.values[15] !== '—'], ['Wi-Fi', m => m.values[6] !== '—'], ['IP67', m => /IP67/.test(m.values[27])]];
const pickBar = () => `<div class="need" id="need"><p>${t('Что нужно от терминала')}</p><div class="chips">${needs.map((n, i) => `<button type="button" aria-pressed="false" data-n="${i}">${n[0]}</button>`).join('')}</div><p class="need-r"><span role="status"></span> <a class="btn sm" hidden href="${href('compare/')}">${t('Сравнить подходящие')}</a></p></div>`;
const card = m => `<a class="mc" data-id="${m.id}" data-n="${needs.map((n, i) => n[1](m) ? i : '').join(',')}" href="${href(`catalog/${m.id}/`)}"><h4>${m.name}</h4><p>${v(m.values[1])}</p><dl>${(m.series === 'X' ? [2, 26, 27] : [2, 12, 14, 18]).map(i => `<div><dt>${t(short[i])}</dt><dd>${v(i === 18 ? inputs(m) : m.values[i])}</dd></div>`).join('')}</dl></a>`;
const short = { 2: 'Связь', 11: 'MicroSD', 12: 'CAN', 14: 'RS-485', 18: 'Входы', 26: 'Батарея', 27: 'Корпус' };
const family = (s, title, text, pic) => `<article class="fam fam-${s}"><div class="fam-p">${pic}</div><div class="fam-b"><h3>${title}</h3><p>${text}</p><div class="mcs">${act.filter(m => m.series === s).map(card).join('')}</div></div></article>`;
const families = () => family('M', 'DTM M Series', t('Промышленная платформа: 4G LTE Cat.1, до трёх линий CAN FD, универсальные входы, импульсная защита до 200 В.'), photo('dtm-mf-angle', t('Терминал DTM MF'), '(max-width:900px) 90vw, 520px')) + family('S', 'DTM S Series', t('Для массовых автопарков: от базового 2G до 4G с CAN и RS-485.'), drawing('dtm-s', 'DTM S')) + family('X', 'DTM X-Line', t('Герметичный маяк без подключения к бортсети. Для скрытого контроля машин, прицепов и контейнеров.'), drawing('dtm-x', 'DTM X-Line'));
const modCards = () => `<div class="mods" id="mods">${dta.modules.map(m => `<a class="mod" data-cat="${catOf(m)}" href="${href(`catalog/${m.id}/`)}">${drawing(m.id, m.name)}<div><h3>${v(m.name)}</h3><p>${v(m.values[1])}</p><span>${v(m.values[2])}</span></div></a>`).join('')}<a class="mod all" data-cat="" href="${href('catalog/')}#matrix">${t('Матрица совместимости')}${icon('right')}</a></div><p class="note">${t('Изображения приборов без фото схематичные.')}</p>`;

const use = () => [['truck', 'Грузоперевозки и рефрижераторы', 'Маршрут, топливо и температура в кузове. Отклонение видно до выгрузки.', ['dtm-mc', 'dta-bts-v6', 'dut-hls']], ['crane', 'Спецтехника и АПК', 'Моточасы и обороты с CAN, подъём кузова и стрелы, заправки и сливы.', ['dtm-mf', 'dta-bcs', 'dta-bws', 'dut-hls']], ['car', 'Каршеринг и корпоративные парки', 'Стиль вождения, блокировка двигателя, обнаружение глушения GNSS.', ['dtm-sc', 'dta-bcs', 'dta-jsd']], ['box', 'Стационарные и автономные активы', 'Контейнеры, прицепы, генераторы. Маяк годами работает от своей батареи.', ['dtm-x-line', 'dtm-sb', 'dta-bts-v5']]];
const nameOf = id => byId[id]?.name || v(dta.modules.find(m => m.id === id).name);

function pinout(key, m) {
  const c = conn[key], noCan = m.id === 'dtm-mb', order = c.layout.flat();
  const off = id => noCan && c.pins[id].cat === 'can';
  return `<section class="sec" id="pinout"><div class="wrap"><h2>${t('Разъём')}</h2><p class="lead">${t('Нажмите на контакт, чтобы увидеть назначение и что к нему подключают.')}</p><div class="pinout" data-pinout><div class="plate c${c.cols}">${order.map(id => `<button type="button" class="pin k-${c.pins[id].cat}" data-pin="${id}"${off(id) ? ' disabled' : ''} aria-pressed="${id === 'vcc' || (key === 'A' && id === 'p5')}" data-d="${esc(t(c.pins[id].desc))}" data-u="${esc(t(c.pins[id].use))}">${c.pins[id].label}</button>`).join('')}</div><div class="pin-i" aria-live="polite"><h3></h3><p class="pd"></p><p class="pu"></p></div><p class="warn">${t(key === 'M' ? 'На вход 1-WIRE запрещено подавать напряжение питания. Он только для цифровых датчиков с подтяжкой к земле.' : 'Питание подключают последним, через предохранитель 1–2 А.')}${noCan ? ' ' + t('Линии CAN в модификации MB недоступны.') : ''}</p></div></div></section>`;
}
const specTable = (names, values, groups) => { let g = ''; return `<table class="spec"><tbody>${names.map((n, i) => { let o = ''; if (groups && groups[i] !== g) { g = groups[i]; o = `<tr class="g"><th colspan="2" scope="colgroup">${t(g)}</th></tr>`; } return o + `<tr${values[i] === '—' ? ' class="no"' : ''}><th scope="row">${t(n)}</th><td>${v(values[i])}</td></tr>`; }).join('')}</tbody></table>`; };

const W1000 = () => `<p class="w1000"><b>1000</b>${t('дней заводской гарантии')}</p>`;

/* ---------- страницы ---------- */
const pages = [];
const page = (path, cur, title, desc, body) => pages.push({ path, cur, title, desc, body });

page('', 'home', () => t('DuoTEC: спутниковый мониторинг и телеметрия, терминалы DTM и модули DTA'), () => t('Российский производитель терминалов DTM и модулей DTA. До 3 линий CAN FD, защита 200 В, открытые протоколы, гарантия 1000 дней.'), () => `
<section class="hero"><div class="wrap"><div class="hero-t"><h1>${t('Спутниковый мониторинг и телеметрия нового поколения')}</h1><p class="lead">${t('С 2015 года разрабатываем телематику. Терминалы DTM и модули DTA собираем на своём заводе в Московской области. Они работают с Wialon, ГЛОНАССSoft, 1С и любым сервером по открытым протоколам.')}</p><div class="acts">${btn(href('catalog/'), t('Каталог оборудования'), 'pri')}${btn(href('compare/'), t('Сравнить трекеры'))}${btn(href('development/'), t('Разработка по ТЗ'), 'txt')}</div></div>
<div class="hero-p"><div class="dev">${photo('dtm-mf-angle', t('Навигационный терминал DTM MF, вид сверху под углом'), '(max-width:900px) 94vw, 660px', 1)}<ul class="call"><li class="c1"><b>${t('До 3× CAN FD')}</b><span>${t('защита 200 В')}</span></li><li class="c2"><b>4G LTE Cat.1</b><span>${t('антенны внутри или SMA')}</span></li><li class="c3"><b>USB Type-C</b><span>${t('настройка в DuoTec HUB')}</span></li></ul></div><a class="hero-n" href="${href('catalog/dtm-mf/')}">DTM MF ${icon('right')}</a></div></div></section>
${live()}
<section class="sec adv"><div class="wrap"><div class="big"><p class="n">1000</p><h2>${t('дней заводской гарантии')}</h2><p>${t('На терминалы DTM и модули DTA. Поддержка напрямую от производителя.')}</p></div><ul class="why">${[['factory', 'Собственное производство', 'Схемотехника, прошивка и SMT-сборка в Московской области, полный цикл.'], ['protocol', 'Открытые протоколы', 'DTM, EXTERNAL, USER_AG и EGTS. Интеграция без закрытых шлюзов.'], ['link', 'Работает с вашей платформой', 'DuoTec Monitor, Wialon, ГЛОНАССSoft и 1С.'], ['chain', 'Одна экосистема', 'Датчик, терминал, настройка и мониторинг от одного производителя.']].map(a => `<li>${icon(a[0])}<h3>${t(a[1])}</h3><p>${t(a[2])}</p></li>`).join('')}</ul></div>
<div class="wrap eco" id="ecosystem"><h2>${t('Путь данных: от датчика до отчёта')}</h2><ol>${[['pin', 'DTA', 'Измеряет топливо, температуру и наклон, читает CAN', href('catalog/') + '#dta', 'RS-485 / BLE'], ['truck', 'DTM', 'Собирает данные и передаёт их по 4G или 2G', href('catalog/'), '4G / 2G'], ['file', 'DuoTec Monitor', 'Показывает карту, топливо, отчёты и тревоги', cfg.links.monitor, '']].map((e, i) => `<li>${icon(['sensor', 'chip', 'chart'][i])}${e[4] ? `<em>${e[4]}</em>` : ''}<a href="${e[3]}"${/^http/.test(e[3]) ? ' target="_blank" rel="noopener"' : ''}><b>${e[1]}</b><span>${t(e[2])}</span></a>${i === 1 ? `<a class="hub" href="${cfg.links.hub}" target="_blank" rel="noopener"><b>DuoTec HUB</b><span>${t('Настраивает терминал по USB-C, BLE и удалённо по IMEI')}</span></a>` : ''}</li>`).join('')}</ol></div></section>
<section class="sec alt home-c"><div class="wrap"><div class="sh"><h2>${t('Терминалы DTM')}</h2>${btn(href('catalog/') + '#support', t('Серии A, B, C и архив'), 'txt')}</div>${families()}<div class="sh"><h2>${t('Модули расширения DTA')}</h2></div>${modCards()}</div></section>
<section class="sec" id="compare"><div class="wrap"><h2>${t('Сравнение трекеров')}</h2><p class="lead">${t('30 параметров в одном порядке для каждой модели, включая снятые с производства.')}</p>${compareBlock(1)}</div></section>
${rd('h2')}
<section class="sec"><div class="wrap"><h2>${t('Где работает DuoTEC')}</h2><p class="lead">${places.length} ${t('города в России, СНГ, на Ближнем Востоке, в Африке и Латинской Америке.')}</p>${mapBlock()}</div></section>
<section class="sec alt"><div class="wrap"><h2>${t('Готовые комплекты под задачу')}</h2><div class="use">${use().map(u => `<article>${icon(u[0])}<h3>${t(u[1])}</h3><p>${t(u[2])}</p><div class="kit">${u[3].map(id => `<a href="${href(`catalog/${id}/`)}">${nameOf(id)}</a>`).join('')}</div></article>`).join('')}</div></div></section>
<section class="sec part"><div class="wrap"><div><h2>${t('Работайте с заводом напрямую')}</h2><p class="lead">${t('Прямые цены производителя, инженерная помощь в тендерах, обучение и удалённая настройка через DuoTec HUB.')}</p></div><div class="acts">${btn(href('partners/') + '#partner', t('Стать партнёром'), 'pri')}${btn(href('partners/') + '#install', t('Заказать монтаж'))}</div></div></section>`);

page('catalog/', 'catalog', () => t('Каталог: терминалы DTM и модули DTA'), () => t('Терминалы DTM M, S и X-Line, серии на поддержке и в архиве, модули расширения DTA и матрица совместимости.'), () => {
  const old = st => { const list = models.filter(m => m.status === st); return [...new Set(list.map(m => m.series))].map(s => `<h3>${seriesName[s]}</h3><div class="old">${list.filter(m => m.series === s).map(m => `<div><a href="${href(`catalog/${m.id}/`)}"><b>${m.name}</b></a><span>${v(m.values[2])} · ${v(m.values[24])}</span><p>${t('Замена')}: <a href="${href(`catalog/${m.replacement}/`)}">${byId[m.replacement].name}</a></p></div>`).join('')}</div>`).join(''); };
  const sers = [['DTM M', 'dtm-mc'], ['DTM SC', 'dtm-sc'], ['DTM SA, SB', 'dtm-sb'], ['DTM C4', 'dtm-c4'], ['DTM C', 'dtm-c1'], ['DTM B', 'dtm-b2']];
  return `<div class="wrap ph"><h1>${t('Каталог оборудования')}</h1><nav class="jump" aria-label="${t('Разделы страницы')}"><a href="#dtm">${t('Трекеры DTM')}</a><a href="#dta">${t('Модули DTA')}</a><a href="#matrix">${t('Матрица совместимости')}</a></nav></div>
<section class="sec tight" id="dtm"><div class="wrap"><div class="seg wrapx" role="tablist" data-tabs>${[['active', 'Актуальные линейки'], ['support', 'На поддержке'], ['archive', 'Сняты с производства']].map((x, i) => `<button type="button" role="tab" id="t-${x[0]}" aria-controls="${x[0]}" aria-selected="${!i}"${i ? ' tabindex="-1"' : ''}>${t(x[1])}</button>`).join('')}</div>
<div id="active" role="tabpanel" aria-labelledby="t-active">${pickBar()}${families()}</div><div id="support" role="tabpanel" aria-labelledby="t-support" hidden><p class="lead">${t('Эти серии выводим из производства, но поддерживаем. Для новых проектов берите замену из серий S, M и X-Line.')}</p>${old('support')}</div><div id="archive" role="tabpanel" aria-labelledby="t-archive" hidden><p class="lead">${t('Сняты с производства. Паспорта и прошивки лежат в документации.')} ${ext(cfg.links.docs, 'docs.duotec.ru')}</p>${old('archive')}</div></div></section>
<section class="sec alt" id="dta"><div class="wrap"><h2>${t('Модули расширения DTA')}</h2><div class="seg wrapx" role="group" data-filter aria-label="${t('Категория')}"><button type="button" data-f="" aria-pressed="true">${t('Все')}</button>${cats.map(c => `<button type="button" data-f="${c[0]}" aria-pressed="false">${t(c[1])}</button>`).join('')}</div>${modCards()}</div></section>
<section class="sec" id="matrix"><div class="wrap"><h2>${t('Матрица совместимости')}</h2><p class="lead">${t('Какие модули DTA работают с какими терминалами DTM.')}</p><div class="tw" tabindex="0" role="region" aria-label="${t('Матрица совместимости')}"><table class="mx"><thead><tr><th scope="col">${t('Модуль')}</th>${sers.map(s => `<th scope="col">${s[0]}</th>`).join('')}</tr></thead><tbody>${dta.modules.map(m => `<tr><th scope="row"><a href="${href(`catalog/${m.id}/`)}">${v(m.name)}</a></th>${sers.map(s => compat(m, byId[s[1]]) ? `<td class="y">${icon('check')}<span class="vh">${t('Есть')}</span></td>` : `<td class="n">—</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></section>`;
});

for (const m of models) page(`catalog/${m.id}/`, 'catalog', () => `${m.name}: ${v(m.values[1])} | DuoTEC`, () => `${m.name}. ${v(m.values[2])}, ${v(m.values[8])}, ${v(m.values[24])}. ${t('Полная таблица характеристик и совместимые модули.')}`, () => {
  const sib = models.filter(x => x.series === m.series && x.id !== m.id), mods = dta.modules.filter(d => compat(d, m));
  const diffs = rows.map((r, i) => i).filter(i => i > 1 && sib.some(s => s.values[i] !== m.values[i]));
  const key = m.series === 'M' ? [2, 12, 18, 25] : m.series === 'X' ? [2, 26, 27, 9] : [2, 12, 14, 24];
  return `<div class="wrap"><nav class="bc" aria-label="${t('Путь')}"><a href="${href('catalog/')}">${t('Каталог')}</a><span>${seriesName[m.series]}</span></nav></div>
${m.replacement ? `<div class="wrap"><p class="rep"><b>${t(m.status === 'archive' ? 'Снята с производства' : 'Серия на поддержке')}.</b> ${t('Для новых проектов советуем')} <a href="${href(`catalog/${m.replacement}/`)}">${byId[m.replacement].name}</a>. <a class="btn sm" href="${href('compare/')}?m=${m.id},${m.replacement}">${t('Сравнить с заменой')}</a></p></div>` : ''}
<section class="pd-h"><div class="wrap"><div class="pd-p">${m.series === 'M' ? `<div class="gal" data-gal>${photo('dtm-mf-angle', m.name, '(max-width:900px) 90vw, 600px', 1)}<div class="th">${[['dtm-mf-angle', 'Вид под углом'], ['dtm-mf-sim', 'Слот SIM']].map((g, i) => `<button type="button" aria-pressed="${!i}" data-src="${g[0]}" aria-label="${t(g[1])}"><img src="${A}assets/${g[0]}-640.webp" alt="" loading="lazy" width="96" height="66"></button>`).join('')}</div></div>${m.id === 'dtm-mf' ? '' : `<p class="note">${t('На фото модификация MF. Корпус у MB, MC и MF одинаковый.')}</p>`}` : `${drawing(m.id, m.name)}<p class="note">${t('Схематичное изображение.')}</p>`}</div>
<div class="pd-t"><h1>${m.name}</h1><p class="lead">${v(m.values[1])}</p><dl class="keys">${key.map(i => `<div><dt>${t(rows[i].name)}</dt><dd>${v(m.values[i])}</dd></div>`).join('')}</dl>${m.price ? `<p class="price">${m.price}</p>` : ''}<div class="acts">${m.status === 'archive' ? '' : btn(`${href('about/')}?m=${encodeURIComponent(m.name)}#contacts`, t(m.price ? 'Запросить счёт' : 'Запросить цену'), 'pri')}${btn(`${href('compare/')}?m=${[m, ...sib].slice(0, 4).map(x => x.id).join(',')}`, t('Сравнить'))}${ext(cfg.links.docs, t('Документация'), 'btn txt')}</div>${m.status === 'archive' ? '' : W1000()}</div></div></section>
${sib.length && m.status === 'active' ? `<section class="sec alt"><div class="wrap"><h2>${t('Чем отличается от соседних моделей')}</h2><div class="tw" tabindex="0" role="region" aria-label="${t('Чем отличается от соседних моделей')}"><table class="ct"><thead><tr><th scope="col">${t('Параметр')}</th><th scope="col" class="me">${m.name}</th>${sib.map(s => `<th scope="col"><a href="${href(`catalog/${s.id}/`)}">${s.name}</a></th>`).join('')}</tr></thead><tbody>${diffs.map(i => `<tr><th scope="row">${t(rows[i].name)}</th><td class="me">${v(m.values[i])}</td>${sib.map(s => `<td>${v(s.values[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></section>` : ''}
${cfg.pinout.includes(m.series) ? pinout(m.series, m) : ''}
<section class="sec"><div class="wrap"><h2>${t('Технические характеристики')}</h2>${specTable(rows.map(r => r.name), m.values, rows.map(r => r.group))}</div></section>
${mods.length ? `<section class="sec alt"><div class="wrap"><h2>${t('Совместимые модули DTA')}</h2><div class="kit big">${mods.map(d => `<a href="${href(`catalog/${d.id}/`)}"><b>${v(d.name)}</b><span>${v(d.values[1])}</span></a>`).join('')}</div></div></section>` : ''}`;
});

for (const m of dta.modules) page(`catalog/${m.id}/`, 'catalog', () => `${v(m.name)}: ${v(m.values[1])} | DuoTEC`, () => `${v(m.name)}. ${v(m.values[1])}. ${v(m.values[3])}, ${v(m.values[2])}.`, () => {
  const ok = models.filter(x => x.status !== 'archive' && compat(m, x));
  return `<div class="wrap"><nav class="bc" aria-label="${t('Путь')}"><a href="${href('catalog/')}#dta">${t('Модули DTA')}</a><span>${v(m.values[0])}</span></nav></div>
<section class="pd-h"><div class="wrap"><div class="pd-p">${drawing(m.id, m.name)}<p class="note">${t('Схематичное изображение.')}</p></div><div class="pd-t"><h1>${v(m.name)}</h1><p class="lead">${v(m.values[1])}</p><dl class="keys">${[2, 3, 4, 6].map(i => `<div><dt>${t(dta.rows[i])}</dt><dd>${v(m.values[i])}</dd></div>`).join('')}</dl><div class="acts">${btn(`${href('about/')}?m=${encodeURIComponent(m.name)}#contacts`, t('Запросить цену'), 'pri')}${ext(cfg.links.docs, t('Документация'), 'btn txt')}</div>${W1000()}</div></div></section>
<section class="sec"><div class="wrap"><h2>${t('Технические характеристики')}</h2>${specTable(dta.rows, m.values)}</div></section>
<section class="sec alt"><div class="wrap"><h2>${t('Совместимые терминалы DTM')}</h2><div class="kit big">${ok.map(x => `<a href="${href(`catalog/${x.id}/`)}"><b>${x.name}</b><span>${v(x.values[1])}</span></a>`).join('')}</div></div></section>`;
});

page('compare/', 'compare', () => t('Сравнение трекеров DTM | DuoTEC'), () => t('Сравнение терминалов DTM по 30 параметрам: по сериям, по моделям или свой набор из 2–6 устройств. Экспорт в CSV и PDF.'), () => `<div class="wrap ph"><h1>${t('Сравнение трекеров')}</h1><p class="lead">${t('30 параметров в одном порядке для каждой модели, включая снятые с производства.')}</p></div><section class="sec tight"><div class="wrap">${compareBlock()}</div></section>`);
page('coverage/', 'coverage', () => t('Карта покрытия и партнёров | DuoTEC'), () => t('Города, где есть монтаж, партнёры и представительства DuoTEC.'), () => `<div class="wrap ph"><h1>${t('Где работает DuoTEC')}</h1><p class="lead">${places.length} ${t('города в России, СНГ, на Ближнем Востоке, в Африке и Латинской Америке.')}</p></div><section class="sec tight"><div class="wrap">${mapBlock()}</div></section>`);
page('development/', 'development', () => t('Разработка терминалов и датчиков по ТЗ | DuoTEC'), () => t('Контрактная разработка электроники для телематики: платы, корпуса IP67 и Ex, прошивки, партии от 50 штук.'), () => rd('h1'));
page('partners/', 'partners', () => t('Монтаж и партнёрство | DuoTEC'), () => t('Прямые заводские цены, инженерная поддержка тендеров, обучение и заявка на монтаж.'), () => `<div class="wrap ph"><h1>${t('Работайте с заводом напрямую')}</h1></div>
<section class="sec tight"><div class="wrap"><ul class="why four">${[['factory', 'Цены производителя', 'Покупаете у завода, без посредников.'], ['file', 'Помощь в тендерах', 'Инженеры подберут модель и подготовят технические ответы.'], ['link', 'Удалённая работа', 'Настройка, прошивка и диагностика по IMEI в DuoTec HUB.'], ['check', 'Обучение и гарантия', 'Учим монтажу и настройке. Гарантия 1000 дней.']].map(a => `<li>${icon(a[0])}<h3>${t(a[1])}</h3><p>${t(a[2])}</p></li>`).join('')}</ul></div></section>
<section class="sec alt"><div class="wrap two"><div id="partner"><h2>${t('Стать партнёром DuoTEC')}</h2>${form('pf', t('Стать партнёром DuoTEC'), contactF('pf') + field('pf-g', t('Город'), { req: 1 }) + field('pf-m', t('Чем занимается компания'), { area: 1, wide: 1 }), t('Отправить заявку'))}</div><div id="install"><h2>${t('Заявка на монтаж оборудования')}</h2>${form('inf', t('Заявка на монтаж оборудования'), contactF('inf') + field('inf-g', t('Город'), { req: 1 }) + field('inf-k', t('Количество объектов'), { type: 'number' }) + field('inf-m', t('Техника и что нужно контролировать'), { area: 1, wide: 1 }), t('Отправить заявку'))}</div></div></section>`);
page('about/', 'about', () => t('О компании и контакты | DuoTEC'), () => t('ООО «ДУОТЭК»: разработка и производство терминалов мониторинга. Телефон, почта и адрес производства.'), () => `<div class="wrap ph ab"><div><h1>${t('Разрабатываем и собираем телематику с 2015 года')}</h1><p class="lead">${t('DuoTEC проектирует схемы и корпуса, пишет прошивки и собирает приборы на своей линии в Московской области. Датчики, терминалы, конфигуратор и система мониторинга сделаны одной командой.')}</p></div>${photo('dtm-mf-angle', t('Терминал DTM MF'), '(max-width:860px) 90vw, 480px', 1)}</div>
<section class="sec tight"><div class="wrap"><ol class="time">${cfg.timeline.map(x => `<li><b>${x[0]}</b><h3>${t(x[1])}</h3><p>${t(x[2])}</p></li>`).join('')}</ol></div></section>
<section class="sec alt" id="contacts"><div class="wrap two"><div><h2>${t('Контакты')}</h2><dl class="cont"><div><dt>${t('Телефон')}</dt><dd><a href="tel:${cfg.phone.replace(/[^+\d]/g, '')}">${cfg.phone}</a></dd></div><div><dt>Email</dt><dd><a href="mailto:${cfg.mail}">${cfg.mail}</a></dd></div><div><dt>${t('Техподдержка')}</dt><dd>${ext(cfg.links.telegram, 'Telegram @DuoTecbot')}</dd></div><div><dt>${t('Адрес')}</dt><dd>${t(cfg.address)}</dd></div></dl></div><div><h2>${t('Запрос цены или консультации')}</h2>${form('cf', t('Запрос с сайта'), contactF('cf') + field('cf-m', t('Модель, количество, вопрос'), { area: 1, wide: 1 }), t('Отправить'))}</div></div></section>`);
page('404.html', '', () => t('Страница не найдена | DuoTEC'), () => '', () => `<div class="wrap ph"><h1>${t('Такой страницы нет')}</h1><p class="lead">${t('Возможно, модель переехала в архив. Попробуйте поиск или каталог.')}</p><div class="acts">${btn(href('catalog/'), t('Каталог'), 'pri')}<button class="btn" type="button" data-search>${t('Поиск')}</button></div></div>`);

/* ---------- запись ---------- */
for (const d of ['catalog', 'compare', 'coverage', 'development', 'partners', 'about', 'en', 'es', 'kz']) rmSync(join(ROOT, d), { recursive: true, force: true });
const out = (f, s) => { const p = join(ROOT, f); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, s); };
const JSUI = ['Подходит моделей', 'Таких моделей нет, снимите одно из условий', 'Возможно, вы искали', 'Выбрано моделей', 'Изменить', 'Найдено', 'Скопировать текст заявки', 'Скопировано', 'Показать все 30 параметров', 'Параметр', 'Выберите от 2 до 6 моделей', 'Убрать', 'Различий нет', 'Строк с различиями', 'из', 'Ничего не найдено. Проверьте написание или спросите инженера:', 'Терминалы', 'Модули', 'Города', 'Разделы', 'Ищут чаще', 'Модель, интерфейс, город', 'Закрыть', 'Поиск', 'Сейчас откроется почтовая программа с готовым письмом: нажмите в ней «Отправить». Если она не открылась, скопируйте текст и отправьте его на', 'Заявка отправлена. Ответим на указанный email.', 'Не удалось отправить. Напишите на', 'Актуальные линейки', 'На поддержке', 'Сняты с производства', 'Интересует', 'Страница'];
const urls = [];
LANGS.forEach((lang, i) => {
  L = i;
  for (const p of pages) {
    if (p.path === '404.html' && i) continue;
    const depth = p.path.endsWith('/') ? p.path.split('/').length - 1 : 0;
    R = '../'.repeat(depth); A = R + (lang[1] ? '../' : '');
    if (p.path === '404.html') { R = A = cfg.basePath; }
    const file = lang[1] + (p.path.endsWith('.html') ? p.path : p.path + 'index.html'), url = cfg.siteUrl + lang[1] + p.path;
    if (p.path !== '404.html') urls.push(url);
    out(file, `<!doctype html>
<html lang="${lang[0]}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title())}</title><meta name="description" content="${esc(p.desc())}">
${cfg.noindex || p.path === '404.html' ? '<meta name="robots" content="noindex">' : ''}${p.path === '404.html' ? '' : `<link rel="canonical" href="${url}">${LANGS.map(l => `<link rel="alternate" hreflang="${l[0]}" href="${cfg.siteUrl}${l[1]}${p.path}">`).join('')}
<meta property="og:title" content="${esc(p.title())}"><meta property="og:description" content="${esc(p.desc())}"><meta property="og:type" content="website"><meta property="og:url" content="${url}"><meta property="og:image" content="${cfg.siteUrl}assets/dtm-mf-angle-1300.webp">`}
<link rel="icon" href="${A}assets/favicon.svg" type="image/svg+xml">
<link rel="preload" href="${A}assets/fonts/geologica-${/ru|kk/.test(lang[0]) ? 'cyrillic' : 'latin'}-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${A}assets/site.css?${hash}">
<script>try{var d=localStorage.getItem('dt-theme');if(d)document.documentElement.dataset.theme=d}catch(e){}${p.path === '' && !i ? `var h=location.hash,o={'#catalog':'catalog/','#compare':'compare/','#coverage':'coverage/','#custom':'development/','#partners':'partners/','#about':'about/','#news':'about/','#contacts':'about/#contacts','#catalog/dta':'catalog/#dta'};if(o[h]&&h!='#compare')location.replace(o[h]);else if(/^#product\\/dtm-/.test(h))location.replace('catalog/'+h.slice(9)+'/');else if(/^#catalog\\/dtm-/.test(h))location.replace('catalog/')` : ''}</script>
</head>
<body data-root="${R}" data-assets="${A}">
${header(p.cur, p.path === '404.html' ? '' : p.path)}
<main id="main">${p.body()}</main>
${footer()}
<script src="${A}assets/data.${lang[0]}.js?${hash}" defer></script><script src="${A}assets/site.js?${hash}" defer></script>
</body></html>
`);
  }
  const data = {
    ui: Object.fromEntries(JSUI.map(s => [s, t(s)])), form: cfg.formEndpoint, mail: cfg.mail, tel: cfg.phone,
    rows: rows.map(r => [t(r.group), t(r.name)]),
    models: models.map(m => ({ id: m.id, n: m.name, s: m.series, st: m.status, v: m.values.map(v0), ru: L ? m.values.join(' ') : undefined })),
    modules: dta.modules.map(m => ({ id: m.id, n: v0(m.name), d: v0(m.values[1]), k: m.values.map(v0).join(' ') + (L ? ' ' + m.values.join(' ') : '') })),
    places: places.map(p => ({ c: t(p.city), n: t(p.country), r: p.region, d: t(p.role), y: p.lat, x: p.lon, k: p.city + ' ' + p.country, hq: /офис|Завод/.test(p.role) ? 1 : 0 })),
    pages: [['catalog/', t('Каталог'), 'оборудование трекеры'], ['catalog/#support', t('Поддержка и архив'), 'архив снятые старые замена серии'], ['catalog/#matrix', t('Матрица совместимости'), ''], ['compare/', t('Сравнение'), ''], ['coverage/', t('Где мы работаем'), 'карта города партнёры'], ['development/', t('Разработка по ТЗ'), 'индивидуальная заказ oem'], ['partners/#install', t('Заказать монтаж'), 'установка'], ['partners/#partner', t('Стать партнёром'), 'дилер тендер опт'], ['about/#contacts', t('Контакты'), 'цена прайс купить телефон адрес почта'], ['about/', t('О компании'), 'гарантия завод производство'], [L ? '#ecosystem' : '#ecosystem', t('Экосистема'), 'wialon глонассsoft 1с egts протокол интеграция'], [cfg.links.docs, t('Документация'), 'docs.duotec.ru прошивки инструкция руководство паспорт сертификат manual firmware'], [cfg.links.monitor, 'DuoTec Monitor', ''], [cfg.links.hub, 'DuoTec HUB', 'настройка прошивка'], [cfg.links.webconfigurator, 'WebConfigurator', 'настройка']],
  };
  out(`assets/data.${lang[0]}.js`, 'window.DT=' + JSON.stringify(data).replace(/</g, '\\u003c') + ';\n');
});
const FR = { cyrillic: 'U+D,U+20,U+A0,U+301,U+401-40C,U+40E-44F,U+451-45C,U+45E-45F,U+490-491,U+4B0-4B1,U+2116', 'cyrillic-ext': 'U+492-49D,U+4A0-4A5,U+4AA-4AB,U+4AE-4AF,U+4B2-4B3,U+4B6-4BB,U+4C0,U+4C3-4C4,U+4C7-4C8,U+4CB-4CC,U+4CF-4DF,U+4E2-4EB,U+4EE-4F5,U+4F8-4F9,U+512-513', latin: 'U+21-7E,U+A1-FF,U+131,U+152-153,U+2BC,U+2C6,U+2DA,U+2DC,U+2009,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+20AC,U+2122,U+2212', 'latin-ext': 'U+100-130,U+132-151,U+154-17F,U+2020,U+20BD,U+20B8,U+2264-2265' };
const faces = [['Geologica', 'geologica', '100 900'], ['Golos Text', 'golos-text', '400 900']].flatMap(f => Object.entries(FR).map(([s, u]) => `@font-face{font-family:"${f[0]}";font-weight:${f[2]};font-display:swap;src:url(fonts/${f[1]}-${s}-wght-normal.woff2) format("woff2");unicode-range:${u}}`)).join('\n');
out('assets/site.css', faces + '\n' + read('src/site.css'));
out('assets/site.js', read('src/site.js'));
out('assets/favicon.svg', logo.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace('<defs><linearGradient id="lg">', '<defs><linearGradient id="lg" gradientUnits="userSpaceOnUse" x2="100">'));
out('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
out('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${cfg.siteUrl}sitemap.xml\n`);
console.log(`Страниц: ${urls.length + 1}`);
if (missing.size) { console.error(`\nНет перевода (${missing.size}):\n` + [...missing].join('\n')); process.exitCode = 1; }
