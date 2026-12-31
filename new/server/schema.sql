-- Деньги хранятся целым числом копеек. Время: ISO 8601, UTC.
CREATE TABLE IF NOT EXISTS products (
  sku TEXT PRIMARY KEY,                 -- наш артикул, не меняется
  code_1c TEXT UNIQUE,                  -- код номенклатуры в 1С
  slug TEXT NOT NULL,                   -- карточка на сайте
  kind TEXT NOT NULL CHECK (kind IN ('dtm','dta','asn')),
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  price_base INTEGER CHECK (price_base > 0),
  price_integrator INTEGER CHECK (price_integrator > 0),
  price_dealer INTEGER CHECK (price_dealer > 0)
);
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inn TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  -- unverified: почта не подтверждена; pending: на проверке
  status TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified','pending','approved','blocked')),
  tier TEXT NOT NULL DEFAULT 'base' CHECK (tier IN ('base','integrator','dealer','partner')),
  discount REAL NOT NULL DEFAULT 0 CHECK (discount >= 0 AND discount < 100),
  webconf_id TEXT,
  -- claimed: ID указал клиент; pending: ждёт создания; created: создан через API; failed; duplicate: ИНН уже есть
  webconf_state TEXT NOT NULL CHECK (webconf_state IN ('claimed','linked','pending','created','failed','duplicate')),
  kpp TEXT, ogrn TEXT, legal_address TEXT, bank TEXT, bik TEXT, account TEXT, corr_account TEXT,
  note TEXT NOT NULL DEFAULT '',        -- видит только менеджер
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS companies_inn ON companies(inn);
CREATE TABLE IF NOT EXISTS company_prices (
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  sku TEXT NOT NULL REFERENCES products(sku),
  price INTEGER NOT NULL CHECK (price > 0),
  PRIMARY KEY (company_id, sku)
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,  -- NULL у менеджеров
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS users_company ON users(company_id);
CREATE TABLE IF NOT EXISTS codes (
  email TEXT PRIMARY KEY, hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT UNIQUE,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  request_key TEXT NOT NULL,            -- повторная отправка не создаёт второй заказ
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','processing','invoiced','paid','shipped','cancelled')),
  comment TEXT NOT NULL DEFAULT '',
  buyer TEXT NOT NULL,                  -- JSON: реквизиты и контакт на момент заказа
  external_id TEXT,                     -- номер или GUID документа в 1С
  invoice_file TEXT, invoice_number TEXT, invoice_source TEXT CHECK (invoice_source IN ('manager','1c')), invoice_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (company_id, request_key)
);
CREATE INDEX IF NOT EXISTS orders_updated ON orders(updated_at);
CREATE TABLE IF NOT EXISTS order_items (
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sku TEXT NOT NULL REFERENCES products(sku),
  name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  price INTEGER CHECK (price > 0),      -- NULL: цену уточняет менеджер
  PRIMARY KEY (order_id, sku)
);
CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS order_events_order ON order_events(order_id);
-- Очередь писем, Telegram, WebConfigurator и 1С: сбой внешнего сервиса ничего не теряет
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('mail','telegram','webconf','onec')),
  company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TEXT NOT NULL,
  next_at TEXT NOT NULL,
  expires_at TEXT                       -- письма с кодом входа после этого времени удаляются
);
