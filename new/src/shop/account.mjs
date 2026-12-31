// Личный кабинет партнёра. Содержимое рисует src/account.js; пока магазин не подключён, видна только заглушка .ac-off
export const accountPage = ({ kit }) => ({
  path: 'account/', cur: 'account', title: 'Личный кабинет партнёра | DuoTEC', desc: '', js: ['shop-viz', 'account-home', 'account'],
  body: () => `<div class="wrap ph ac-page"><h1>Личный кабинет</h1>
<div class="ac-off"><p class="lead">Кабинет для партнёров подключаем. Скоро здесь будут ваши цены, заказы и счета.</p><p class="note">Заказать оборудование можно уже сейчас: оставьте заявку, менеджер пришлёт коммерческое предложение.</p><div class="acts"><a class="btn pri" href="../about/#contacts" data-ask="оборудование DuoTEC">Запросить КП</a><a class="btn" href="../catalog/">Каталог оборудования</a></div></div>
<div id="account" data-shop-ui></div><script type="application/json" id="ac-kit">${JSON.stringify(kit).replace(/</g, '\\u003c')}</script></div>`,
});
