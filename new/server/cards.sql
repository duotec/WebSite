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
  short TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '',
  photos TEXT NOT NULL DEFAULT '[]',    -- JSON: [{ id, alt }], первое главное
  price TEXT NOT NULL DEFAULT '',       -- цена, которая уже была на странице старой модели
  sort INTEGER NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,       -- растёт с каждой правкой
  site_rev INTEGER, run_rev INTEGER,    -- ревизия на сайте (NULL: карточки там нет) и та, что публикуется сейчас
  updated_at TEXT NOT NULL
);
-- Все правки карточек. По ним же видны расхождения и то, что ещё не опубликовано
CREATE TABLE IF NOT EXISTS history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL, by_email TEXT NOT NULL, by_name TEXT NOT NULL,
  card TEXT NOT NULL REFERENCES cards(id), name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('create','edit','import','restore','proposal')),
  note TEXT NOT NULL DEFAULT '',
  changes TEXT NOT NULL,                -- JSON: [{ field, row?, from, to }]
  rev INTEGER NOT NULL,                 -- ревизия карточки после правки
  decided_by TEXT                       -- JSON { email, name }: кто принял предложение
);
CREATE INDEX IF NOT EXISTS history_card ON history(card, rev);
CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL, by_email TEXT NOT NULL, by_name TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open','accepted','rejected','withdrawn')),
  note TEXT NOT NULL, answer TEXT NOT NULL DEFAULT '',
  decided_by TEXT, decided_at TEXT,
  items TEXT NOT NULL,                  -- JSON: [{ id|null, name, create?, changes, skipped? }]
  mailed INTEGER NOT NULL               -- редакторам ушло письмо
);
CREATE INDEX IF NOT EXISTS proposals_state ON proposals(state, by_email);
-- Фото. Загруженные лежат в DATA_DIR/photos/<id>.<ext>, id: начало SHA-256 файла. builtin: картинки, которые уже есть на сайте
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY, src TEXT NOT NULL, ext TEXT NOT NULL DEFAULT '', w INTEGER NOT NULL, h INTEGER NOT NULL,
  builtin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, created_by TEXT NOT NULL
);
-- Одна строка. rev растёт с каждой правкой карточек; site_rev и site_src: что сейчас на сайте
CREATE TABLE IF NOT EXISTS publish_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rev INTEGER NOT NULL DEFAULT 1, site_rev INTEGER, site_src TEXT,
  at TEXT, error TEXT, warnings TEXT NOT NULL DEFAULT '[]',
  running TEXT, running_rev INTEGER     -- папка и правка, которые публикуются сейчас
);
INSERT OR IGNORE INTO publish_state (id) VALUES (1);
