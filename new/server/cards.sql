-- Карточки товаров сайта. После первого запуска источник данных они, а не data/*.json
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,                  -- адрес страницы: dtm-mb, не меняется
  kind TEXT NOT NULL CHECK (kind IN ('dtm','dta','special')),
  sku TEXT NOT NULL UNIQUE REFERENCES products(sku),
  name TEXT NOT NULL,
  series TEXT,                          -- только у DTM
  status TEXT NOT NULL CHECK (status IN ('active','support','archive')),
  replacement TEXT REFERENCES cards(id),
  data TEXT NOT NULL,                   -- JSON: значения ТТХ по порядку или поля спецпроекта
  price TEXT NOT NULL DEFAULT '',       -- цена, которая уже была на странице старой модели
  sort INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
-- Одна строка. rev растёт с каждой правкой карточек; site_rev и site_src: что сейчас на сайте
CREATE TABLE IF NOT EXISTS publish_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rev INTEGER NOT NULL DEFAULT 1, site_rev INTEGER, site_src TEXT,
  at TEXT, error TEXT, warnings TEXT NOT NULL DEFAULT '[]',
  running TEXT, running_rev INTEGER     -- папка и правка, которые публикуются сейчас
);
INSERT OR IGNORE INTO publish_state (id) VALUES (1);
