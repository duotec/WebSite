# WebConfigurator в стиле сайта DuoTEC

Подключаемая тема для webconfigurator.ru. Приложение не пересобирается и не меняется: тема ложится поверх штатного CSS. Светлая и тёмная тема, русский и английский, логотип, полоса сервисов, переключатель темы.

## Что в папке

| Файл | Что это |
|---|---|
| `snippet.html` | готовые строки для вставки |
| `duotec/webconfigurator-theme.css` | тема приложения (сама подключает `duotec-ui.css`) |
| `duotec/webconfigurator-theme.js` | логотип, сервисы, переключатель темы, перенос темы и языка |
| `duotec/duotec-ui.css`, `duotec/duotec-ui.js`, `duotec/fonts/` | общий набор DuoTEC, побайтная копия `new/portals/`. Здесь не править |
| `duotec/LICENSE-fonts.txt` | лицензия шрифтов (OFL), должна лежать рядом с ними |

Всё отдаётся с вашего сервера, внешних адресов тема не добавляет.

## Как поставить

1. Сохраните копию текущего `index.html`.
2. Скопируйте папку `duotec` в корень сайта, рядом с `css` и `js`. Должен открываться адрес `https://webconfigurator.ru/duotec/webconfigurator-theme.css`.
3. В `index.html` вставьте перед `</head>`, то есть **после** штатного `<link href="/css/index….css">`:

```html
<link href="/duotec/webconfigurator-theme.css" rel="stylesheet">
<script src="/duotec/duotec-ui.js"></script><script src="/duotec/webconfigurator-theme.js"></script>
```

Скриптам не нужны `defer` и `async`: тема и язык выставляются до запуска приложения, иначе будет вспышка чужой темы.

**Чтобы строки не пропали при следующей сборке**, внесите их в `public/index.html` исходников, а папку `duotec` положите в `public/`. Vue CLI дописывает свой CSS в конец `<head>`, то есть после темы; это не мешает: правила темы сильнее по селектору и от порядка не зависят.

Если на сервере включат Content-Security-Policy, теме достаточно `script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:` (стрелки списков и сортировки заданы как `data:`). Самому приложению нужно больше: карта и встроенный обработчик `onerror` у фото устройства.

## Как откатить

Удалите эти две строки из `index.html`. Папку `duotec` можно оставить: без строк она не работает. В браузерах останутся безвредные записи `dt-theme` и `dt-lang` в localStorage.

## Настройки

- **Тёмная тема по умолчанию.** Сейчас новый посетитель видит светлую, как на сайте, хотя раньше приложение было только тёмным. Чтобы сохранить привычный вид, добавьте атрибут: `<script src="/duotec/webconfigurator-theme.js" data-default="dark"></script>`. Выбор пользователя кнопкой всегда главнее.
- **Ссылки сервисов** лежат в массиве `LINKS` в начале `webconfigurator-theme.js`. При переезде сайта на другой адрес поправьте первую строку.
- **Язык.** Приложение стирает `localStorage.lang` при запуске, и после F5 язык возвращался к русскому. Тема помнит выбор в `dt-lang`. Испанский с сайта открывается как английский, казахский как русский: других языков в приложении нет.

## Почему тема переживёт пересборку

- Селекторы опираются на классы Bootstrap и BootstrapVue, на имена компонентов (`.tree-item-container`, `.settings-container`) и на id таблиц `#device-list`, `#my-table`, `#collector-packet-list`. Хэшей `data-v-…` нет.
- Приставка `:is(#app,body)` поднимает вес правил над вложенными копиями Bootstrap.
- `!important` оставлен только там, где он уже стоит у штатных правил или перебивает `style="…"` в разметке.
- Если в приложении переименуют класс, этот участок вернётся к штатному виду, остальное не пострадает.

Браузеры: Chrome и Edge 88+, Safari 14+, Firefox 78+. В версиях без `:has()` (Chrome до 105, Safari до 15.4, Firefox до 121) возле логотипа останется старый значок, а на телефоне часть колонок не сложится в одну; работа не нарушается.

## Как сделать то же в исходниках

Правильный путь на будущее. По порядку:

1. **Убрать повторный Bootstrap.** В собранном CSS (2,85 МБ) Bootstrap лежит ещё семь раз внутри `<style scoped>` семи компонентов. Найдите `@import` Bootstrap в блоках `<style scoped>` и удалите, оставив один общий. Без этого переменные ниже на эти экраны не подействуют, а файл останется в несколько раз больше нужного.
2. **Подключить переменные** до Bootstrap в общем файле стилей:

```scss
@import "duotec-variables";
@import "~bootstrap/scss/bootstrap";
@import "~bootstrap-vue/src/index.scss";
```

3. Удалить свои жёсткие цвета: `.form-control, select { background:#2f3b4a; color:#fff }`, `label { color:#fff }`, `option:first-child { color:#ccc }`, `.b-calendar-grid-body span { color:#fff }` (все с `!important`) и `style="color: white"`, `rgb(220, 53, 69)`, `rgb(40, 167, 69)` в шаблонах.
4. Убрать из разметки постоянные `bg-dark`, `text-light`, `dark` у таблиц: они прибивают тёмный вид.
5. Логотип, меню сервисов и переключатель перенести из `webconfigurator-theme.js` в компонент шапки.

Файл `_duotec-variables.scss` (проверен сборкой с Bootstrap 4.6.2 и BootstrapVue 2.23):

```scss
$blue: #2563eb; $green: #047857; $red: #b91c1c; $yellow: #b45309; $cyan: #0f766e;
$primary: $blue; $success: $green; $danger: $red; $warning: $yellow; $info: $cyan;
$secondary: #475569; $light: #f8fafc; $dark: #0f172a;
$body-bg: #fff; $body-color: #0f172a; $text-muted: #475569; $border-color: #dbe2ea;
$link-color: #1d4ed8; $link-hover-color: #1e40af;
$enable-gradients: false; $enable-shadows: false; $enable-responsive-font-sizes: false;

$font-family-sans-serif: "Golos Text", system-ui, "Segoe UI", Arial, sans-serif;
$font-size-base: .9375rem; $line-height-base: 1.5;
$headings-font-family: "Geologica", $font-family-sans-serif;
$headings-font-weight: 600; $headings-line-height: 1.2;
$h1-font-size: 1.75rem; $h2-font-size: 1.375rem; $h3-font-size: 1.125rem; $h4-font-size: 1rem; $h5-font-size: 1rem;

$border-radius: 6px; $border-radius-sm: 6px; $border-radius-lg: 10px;
$card-border-radius: 10px; $modal-content-border-radius: 12px; $dropdown-border-radius: 10px;
$card-border-color: $border-color; $card-cap-bg: transparent; $card-spacer-x: 1rem; $card-spacer-y: 1rem;

$input-border-color: #64748b; $input-bg: #fff; $input-color: $body-color; $input-placeholder-color: #475569;
$input-focus-border-color: $blue; $input-btn-focus-width: 3px; $input-btn-focus-color: rgba($blue, .35);
$custom-select-bg: #fff; $custom-select-border-color: $input-border-color;
$btn-font-weight: 600; $btn-box-shadow: none; $btn-active-box-shadow: none;

$table-cell-padding: .375rem .5rem; $table-cell-padding-sm: .25rem .5rem;
$table-border-color: $border-color; $table-accent-bg: transparent; $table-hover-bg: #eaf0ff; $table-head-bg: #fff; $table-head-color: $body-color;
// штатные таблицы размечены как dark: делаем их обычными
$table-dark-bg: #fff; $table-dark-color: $body-color; $table-dark-border-color: $border-color; $table-dark-accent-bg: transparent; $table-dark-hover-bg: #eaf0ff; $table-dark-hover-color: $body-color;

$nav-pills-link-active-bg: #eaf0ff; $nav-pills-link-active-color: #1d4ed8;
$dropdown-link-active-bg: #eaf0ff; $dropdown-link-active-color: #1d4ed8; $dropdown-border-color: $border-color;
$pagination-border-width: 0; $pagination-bg: transparent; $pagination-active-bg: $blue;
$modal-backdrop-opacity: .5; $breadcrumb-bg: transparent; $breadcrumb-padding-x: 0;
```

Переменные дают **светлую** тему. Bootstrap 4 вычисляет оттенки при сборке и не принимает `var(--…)`, поэтому тёмную по-прежнему даёт `webconfigurator-theme.css`. После шагов 1–4 из него можно убрать большую часть правил и оставить цвета через `--dt-*`.

Таблицы остаются плотными: строка около 37 px при тексте 14 px (13 px в списке устройств на экранах до 1680 px, чтобы поместились все колонки).
