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

// Всё ниже скрыто, пока shop.js не узнает, что магазин подключён
export const buySlot = (id, c = '') => /^uveos$/.test(id) ? '' : `<div class="buy${c ? ' ' + c : ''}" data-buy="${skuOf(id)}" hidden></div>`;
export const headerTools = ({ href, icon, cur }) => `<a class="b2b" data-shop-ui hidden href="${href('account/')}"${cur === 'account' ? ' aria-current="page"' : ''}>${icon('user')}<span>Вход / Регистрация B2B</span></a><a class="ib cart" data-shop-ui hidden href="${href('account/')}#cart" aria-label="Корзина">${icon('cart')}<b hidden></b></a>`;
export const pages = o => [accountPage(o), managerPage(o)];
