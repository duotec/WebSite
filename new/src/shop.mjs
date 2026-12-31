// Магазин B2B: разметка, которую вставляет tools/build.mjs. Поведение: src/shop*.js, src/account.js, src/manager.js. Сервер: server/
import { accountPage } from './shop/account.mjs';
import { managerPage } from './shop/manager.mjs';

export const scripts = ['shop-api', 'shop-demo', 'shop', 'account', 'manager'];
export const styles = ['src/shop.css', 'src/account.css', 'src/manager.css'];
export const sources = [...scripts.map(f => `src/${f}.js`), ...styles, 'src/shop.mjs', 'src/shop/account.mjs', 'src/shop/manager.mjs'];

// SKU присваивается один раз: по нему идут цены, заказы и обмен с 1С. У выпущенных моделей не менять.
const SKU = { 'dtm-x-series': 'DTM-X', asn: 'ASN-BG24-M2' };
export const skuOf = id => SKU[id] || id.toUpperCase();
export const products = (models, modules) => [
  ...models.map(m => ({ sku: skuOf(m.id), slug: m.id, kind: 'dtm', name: m.name, active: m.status === 'active' })),
  ...modules.map(m => ({ sku: skuOf(m.id), slug: m.id, kind: 'dta', name: m.name, active: true })),
  { sku: skuOf('asn'), slug: 'asn', kind: 'asn', name: 'АСН БГ24-АСН-М2', active: true },
];

// Всё ниже скрыто стилями (src/shop.css), пока на <html> нет класса shop. Его ставит скрипт в <head> (headFlag), чтобы страница не прыгала
export const headFlag = api => `try{var q=/[?&]demo=([^&]*)/.exec(location.search);if(${!!api}||(q?q[1]!='0':localStorage.getItem('dt-demo')=='1'))document.documentElement.className+=' shop${api ? '' : ' demo'}'}catch(e){}`;
// off: модель не выпускают, место появится, только если менеджер вернёт её в продажу
export const buySlot = (id, c = '', off) => /^uveos$/.test(id) ? '' : `<div class="buy${c ? ' ' + c : ''}" data-buy="${skuOf(id)}"${off ? ' hidden' : ''}></div>`;
const cabinet = (href, cur, s, c) => `<a class="${c}" data-shop-ui href="${href('account/')}"${cur === 'account' ? ' aria-current="page"' : ''}>${s}</a>`;
export const demoStrip = () => '<p class="demo-s" role="note"><span><b>Демо-магазин.</b> Данные остаются в этом браузере, цены вымышленные.</span><a href="?demo=0">Выйти из демо</a></p>';
export const loginButton = ({ href, icon, cur }) => cabinet(href, cur, `${icon('user')}<span>Вход<i> / Регистрация</i> B2B</span>`, 'b2b');
export const cartButton = ({ href, icon }) => `<a class="ib cart" data-shop-ui href="${href('account/')}#cart" aria-label="Корзина">${icon('cart')}<b hidden></b></a>`;
export const menuItem = ({ href, cur }) => `<li class="b2b-m" data-shop-ui>${cabinet(href, cur, 'Вход / Регистрация B2B', 'b2b-t')}</li>`;
export const footerLink = ({ href }) => cabinet(href, '', 'Кабинет партнёра B2B', '');
export const pages = o => [accountPage(o), managerPage(o)];
