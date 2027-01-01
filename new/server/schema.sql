-- Деньги хранятся целым числом копеек. Время: ISO 8601, UTC.
CREATE TABLE IF NOT EXISTS products (
  sku TEXT PRIMARY KEY,                 -- наш артикул, не меняется
  external_1c_id TEXT UNIQUE,           -- GUID номенклатуры в 1С
  slug TEXT NOT NULL,                   -- карточка на сайте
  kind TEXT NOT NULL CHECK (kind IN ('dtm','dta','special')),
  category TEXT NOT NULL,               -- для формул и массовых цен: dtm:S, dtm:M, dta, special
  series TEXT,                          -- только у DTM
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','support','archive')),
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  -- NULL: цену считает формула категории, а без неё уточняет менеджер
  price_base INTEGER CHECK (price_base > 0),
  price_installer INTEGER CHECK (price_installer > 0),
  price_integrator INTEGER CHECK (price_integrator > 0),
  price_dealer INTEGER CHECK (price_dealer > 0),
  price_partner INTEGER CHECK (price_partner > 0)
);
CREATE TABLE IF NOT EXISTS price_rules (
  category TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('installer','integrator','dealer','partner')),
  percent REAL NOT NULL CHECK (percent BETWEEN -99 AND 500),   -- от РРЦ, со знаком
  round_to INTEGER NOT NULL CHECK (round_to IN (100,1000,5000,10000)),
  PRIMARY KEY (category, tier)
);
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inn TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  -- unverified: почта не подтверждена; pending: на проверке
  status TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified','pending','approved','blocked')),
  tier TEXT NOT NULL DEFAULT 'base' CHECK (tier IN ('base','installer','integrator','dealer','partner')),
  discount REAL NOT NULL DEFAULT 0 CHECK (discount >= 0 AND discount < 100),
  webconf_id TEXT,
  -- claimed: ID указал клиент; pending: ждёт создания; created: создан через API; failed; duplicate: ИНН уже есть
  webconf_state TEXT NOT NULL CHECK (webconf_state IN ('claimed','linked','pending','created','failed','duplicate')),
  kpp TEXT, ogrn TEXT, legal_address TEXT, bank TEXT, bik TEXT, account TEXT, corr_account TEXT,
  edo_operator TEXT, edo_id TEXT,       -- оператор ЭДО и идентификатор участника, клиент заполняет по желанию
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
  company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,  -- NULL у сотрудников
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  last_at TEXT                          -- последний вход или работа сотрудника, с точностью до часа
);
-- Сотрудники из панели. Кто задан в .env, есть в cfg; здесь для них хранится только имя
CREATE TABLE IF NOT EXISTS staff (
  email TEXT PRIMARY KEY, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('author','editor','manager','admin')),
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, created_by TEXT NOT NULL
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
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','processing','invoiced','paid','assembling','shipped','cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','paid')),
  tracking TEXT NOT NULL DEFAULT 'null',   -- JSON: перевозчик, номер отправления, ссылка
  comment TEXT NOT NULL DEFAULT '',
  buyer TEXT NOT NULL,                  -- JSON: реквизиты и контакт на момент заказа
  external_id TEXT,                     -- номер или GUID документа в 1С
  invoice_file TEXT, invoice_number TEXT, invoice_source TEXT CHECK (invoice_source IN ('manager','1c','auto')), invoice_at TEXT,
  edo_state TEXT CHECK (edo_state IN ('queued','sent','signed','rejected','failed')),
  cml_sent TEXT,                        -- updated_at, с которым 1С уже забрала заказ через CommerceML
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
CREATE INDEX IF NOT EXISTS order_items_sku ON order_items(sku);
CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS order_events_order ON order_events(order_id);
-- Очередь писем, Telegram, WebConfigurator и 1С: сбой внешнего сервиса ничего не теряет
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('mail','telegram','webconf','onec','edo','notice')),
  company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TEXT NOT NULL,
  next_at TEXT NOT NULL,
  expires_at TEXT                       -- письма с кодом входа после этого времени удаляются
);
-- Что уже ушло: без текстов писем и без кодов входа. Номера общие с outbox. Хранится 30 дней
CREATE TABLE IF NOT EXISTS journal (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL, kind TEXT NOT NULL, address TEXT NOT NULL, subject TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('sent','failed')), attempts INTEGER NOT NULL, error TEXT
);
-- Настройки интеграций из панели: «группа.поле». Секреты зашифрованы, см. settings.mjs
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL
);
-- Последняя проверка кнопкой «Проверить»
CREATE TABLE IF NOT EXISTS integration_tests (
  id TEXT PRIMARY KEY, at TEXT NOT NULL, ok INTEGER NOT NULL, text TEXT NOT NULL
);
-- Номера счетов, которые выдал магазин: один заказ держит свой номер, даже если счёт создают заново
CREATE TABLE IF NOT EXISTS invoice_numbers (
  number TEXT PRIMARY KEY, order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS invoice_seq (year INTEGER PRIMARY KEY, last INTEGER NOT NULL);

-- Объявления на сайте. Время в UTC
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, text TEXT NOT NULL,
  link TEXT,                            -- JSON { label, url } или NULL
  place TEXT NOT NULL CHECK (place IN ('top','catalog','account')),
  tone TEXT NOT NULL CHECK (tone IN ('promo','info','warn')),
  audience TEXT NOT NULL,               -- all, guests, clients или уровень цен
  "from" TEXT, "to" TEXT,
  enabled INTEGER NOT NULL, closable INTEGER NOT NULL, sort INTEGER NOT NULL, rev INTEGER NOT NULL,
  created_by TEXT NOT NULL,             -- JSON { email, name }
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0
);
-- Журнал обновлений на странице «О компании»
CREATE TABLE IF NOT EXISTS news (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tag TEXT NOT NULL, date TEXT NOT NULL, -- 31.01.2026, 2026 или пусто
  title TEXT NOT NULL, text TEXT NOT NULL,
  link TEXT,                             -- JSON { label, url } или NULL
  enabled INTEGER NOT NULL, rev INTEGER NOT NULL,
  created_by TEXT NOT NULL,              -- JSON { email, name }
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
