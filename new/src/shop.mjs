// Магазин B2B: разметка, которую вставляет tools/build.mjs. Поведение: src/shop*.js, src/account.js, src/manager.js. Сервер: server/
import { accountPage } from './shop/account.mjs';
import { managerPage } from './shop/manager.mjs';

export const scripts = ['shop-api', 'shop-demo', 'shop', 'shop-viz', 'account-home', 'account', 'manager', 'manager-prices', 'manager-cards', 'manager-home', 'manager-setup', 'manager-grid', 'manager-history', 'manager-table', 'manager-notices', 'manager-news'];
export const styles = ['src/shop.css', 'src/shop-viz.css', 'src/account.css', 'src/manager.css', 'src/manager-table.css', 'src/manager-content.css'];
export const sources = [...scripts.map(f => `src/${f}.js`), ...styles, 'src/excel.mjs', 'src/shop.mjs', 'src/shop/account.mjs', 'src/shop/manager.mjs'];

// SKU присваивается один раз: по нему идут цены, заказы и обмен с 1С. У выпущенных моделей не менять.
// Сборка добавляет сюда SKU новых карточек из панели, если он не равен id
export const SKU = { 'dtm-x-series': 'DTM-X', asn: 'ASN-BG24-M2' };
export const skuOf = id => SKU[id] || id.toUpperCase();
// category: по ней магазин считает цены формулой и меняет их массово. УВЭОС включает в продажу менеджер
const row = (x, kind, active = true) => { const status = x.status || 'active'; return { sku: skuOf(x.id), slug: x.id, kind, category: kind === 'dtm' ? 'dtm:' + x.series : kind, ...(kind === 'dtm' ? { series: x.series } : {}), status, name: x.product || x.name, active: active && status === 'active' }; };
export const products = (models, modules, specials) => [...models.map(m => row(m, 'dtm')), ...modules.map(m => row(m, 'dta')), ...specials.map(x => row(x, 'special', x.id !== 'uveos'))];

// Всё ниже скрыто стилями (src/shop.css), пока на <html> нет класса shop. Его ставит скрипт в <head> (headFlag), чтобы страница не прыгала
export const headFlag = api => `try{var q=/[?&]demo=([^&]*)/.exec(location.search);if(${!!api}||(q?q[1]!='0':localStorage.getItem('dt-demo')=='1'))document.documentElement.className+=' shop${api ? '' : ' demo'}'}catch(e){}`;
// off: модель не выпускают, место появится, только если менеджер вернёт её в продажу
export const buySlot = (id, c = '', off) => `<div class="buy${c ? ' ' + c : ''}" data-buy="${skuOf(id)}"${off ? ' hidden' : ''}></div>`;
const cabinet = (href, cur, s, c) => `<a class="${c}" data-shop-ui href="${href('account/')}"${cur === 'account' ? ' aria-current="page"' : ''}>${s}</a>`;
export const demoStrip = () => '<p class="demo-s" role="note"><span><b>Демо-магазин.</b> Данные остаются в этом браузере, цены вымышленные.</span><button type="button" data-guide>Что посмотреть</button><button type="button" data-enter="client@demo.ru"><i>Войти </i>как клиент</button><button type="button" data-enter="manager@demo.ru"><i>Войти </i>как администратор</button><button type="button" data-share>Поделиться</button><a href="?demo=0">Выйти<i> из демо</i></a></p>';
export const loginButton = ({ href, icon, cur }) => cabinet(href, cur, `${icon('user')}<span>Вход<i> / Регистрация</i> B2B</span>`, 'b2b');
export const cartButton = ({ href, icon }) => `<a class="ib cart" data-shop-ui href="${href('account/')}#cart" aria-label="Корзина">${icon('cart')}<b hidden></b></a>`;
export const menuItem = ({ href, cur }) => `<li class="b2b-m" data-shop-ui>${cabinet(href, cur, 'Вход / Регистрация B2B', 'b2b-t')}</li>`;
export const footerLink = ({ href }) => `<template data-shop-a>${cabinet(href, '', 'Кабинет партнёра&nbsp;B2B', '')}</template>`;
// Какие модули DTA работают с трекерами: подсказка в корзине
export const kit = (models, modules, compat, v) => { const mods = modules.filter(d => (d.status || 'active') === 'active'); return { fit: Object.fromEntries(models.map(m => [skuOf(m.id), mods.filter(d => compat(d, m)).map(d => skuOf(d.id))]).filter(x => x[1].length)), about: Object.fromEntries(mods.map(d => [skuOf(d.id), v(d.values[1])])) }; };
export const pages = o => [accountPage(o), managerPage(o)];
