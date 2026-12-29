# Сайт DuoTEC

Статический сайт без фреймворков: 38 страниц на четырёх языках (RU, EN, ES, KZ). Готовые страницы лежат в корне репозитория, хостингу нужны только файлы.

## Как обновить

| Что меняем | Где | Что запустить |
|---|---|---|
| Характеристики, модули, города | `data/DuoTEC_Data_Standard_2026.xlsx` | `python3 tools/import_xlsx.py`, затем `node tools/build.mjs` |
| Новый город | лист `3_Карта_покрытия` и координаты в `data/coords.json` | то же |
| Телефон, адрес, ссылки, приём заявок | `data/config.json` | `node tools/build.mjs` |
| Старые модели (A, B, C, C4, L, X2, X3) | `data/legacy.json` | `node tools/build.mjs` |
| Тексты | `tools/build.mjs`, переводы в `src/i18n.mjs` | `node tools/build.mjs` |
| Вид и поведение | `src/site.css`, `src/site.js` | `node tools/build.mjs` |

Нужны Node 18+ и Python 3 с `openpyxl`. Папки `catalog/`, `compare/`, `coverage/`, `development/`, `partners/`, `about/`, `en/`, `es/`, `kz/` сборка пересоздаёт, руками их не правят. Если для строки нет перевода, сборка выведет её и вернёт ошибку.

Новая модель или город из Excel сами появляются в каталоге, поиске, сравнении и на карте.

## Заявки

Пока `formEndpoint` в `data/config.json` пуст, форма открывает готовое письмо на `mail`. Если указать адрес обработчика, заявка уходит туда запросом POST в формате JSON.

## Адрес сайта

`siteUrl` используется в canonical, hreflang и `sitemap.xml`, `basePath` нужен странице 404. Если сайт открывается не с корня домена, поменяйте оба значения.
