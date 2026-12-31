import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, ordersXml, parseXml } from '../commerceml.mjs';
import { start, fake, INN, KEY, PDF, SECRET } from './helpers.mjs';

const LOGIN = '1c', PASS = 'exchange-password', basic = (l, p) => 'Basic ' + Buffer.from(`${l}:${p}`).toString('base64');
const doc = body => `<?xml version="1.0" encoding="UTF-8"?>\n<КоммерческаяИнформация ВерсияСхемы="2.05">${body}</КоммерческаяИнформация>`;
// windows-1251 в Node только читают, поэтому кодируем сами
const cp1251 = s => Buffer.from([...s].map(c => { const n = c.codePointAt(0); return n < 128 ? n : c === 'ё' ? 0xb8 : c === 'Ё' ? 0xa8 : n - 0x350; }));
const props = o => `<ЗначенияРеквизитов>${Object.entries(o).map(([k, v]) => `<ЗначениеРеквизита><Наименование>${k}</Наименование><Значение>${v}</Значение></ЗначениеРеквизита>`).join('')}</ЗначенияРеквизитов>`;
async function onec(t, env = {}) {
  const S = await start(t, { ONEC_LOGIN: LOGIN, ONEC_PASSWORD: PASS, ...env });
  S.x = async (q, o = {}) => { const r = await S.call(o.body === undefined ? 'GET' : 'POST', `/1c/exchange?${q}`, o.body, { headers: { ...(o.cookie ? { Cookie: o.cookie } : {}), ...(o.auth ? { Authorization: o.auth } : {}) }, ip: o.ip }); return { status: r.status, text: r.buf.toString(), headers: r.headers }; };
  S.session = async (type = 'sale') => {
    const r = await S.x(`type=${type}&mode=checkauth`, { auth: basic(LOGIN, PASS) }); assert.equal(r.status, 200, r.text); const [ok, name, id, ...rest] = r.text.split('\n'); assert.deepEqual([ok, rest.length], ['success', 0]); const cookie = `${name}=${id}`;
    const go = (mode, o) => S.x(`type=${type}&mode=${mode}`, { cookie, ...o }); go.cookie = cookie; assert.match((await go('init')).text, /^zip=no\nfile_limit=\d+$/); return go;
  };
  S.file = async (type, name, xml) => { const go = await S.session(type), r = await go(`file&filename=${name}`, { body: Buffer.isBuffer(xml) ? xml : Buffer.from(xml) }); return type === 'sale' || !/^success/.test(r.text) ? r.text : (await go(`import&filename=${name}`)).text; };
  S.journal = async () => (await S.ok('GET', '/admin/journal?kind=onec', undefined, { token: S.manager })).rows; S.product = async sku => (await S.state()).products.find(p => p.sku === sku);
  return S;
}

test('CommerceML: вход, сеанс, выключенный обмен', async t => {
  const S = await onec(t), auth = basic(LOGIN, PASS);
  for (const a of [undefined, basic(LOGIN, 'x'), basic('x', PASS), 'Basic !!!', 'Bearer x']) { const r = await S.x('type=sale&mode=checkauth', { auth: a }); assert.equal(r.status, 401); assert.match(r.text, /^failure\n/); assert.match(r.headers.get('www-authenticate'), /Basic/); }
  assert.equal((await S.x('type=sale&mode=query')).status, 401); assert.equal((await S.x('type=sale&mode=query', { auth })).status, 401, 'одного пароля мало, нужен сеанс');
  // присланный номер сеанса не становится рабочим
  const mine = 'a'.repeat(64), r = await S.x('type=sale&mode=checkauth', { auth, cookie: `dtexchange=${mine}` }), id = r.text.split('\n')[2]; assert.notEqual(id, mine); assert.match(id, /^[0-9a-f]{64}$/); assert.equal((await S.x('type=sale&mode=init', { cookie: `dtexchange=${mine}` })).status, 401); assert.equal((await S.x('type=sale&mode=init', { cookie: `a=1; dtexchange=${id}; b=2` })).status, 200);
  assert.match((await S.x('type=nope&mode=checkauth', { auth })).text, /^failure/); const go = await S.session(); assert.match((await go('nope')).text, /^failure/);
  // сменили пароль в панели: прежние сеансы закрыты
  await S.ok('PATCH', '/admin/integrations/onec', { password: 'another-password' }, { token: S.manager }); assert.equal((await go('query')).status, 401); assert.equal((await S.x('type=sale&mode=checkauth', { auth })).status, 401); assert.equal((await S.x('type=sale&mode=checkauth', { auth: basic(LOGIN, 'another-password') })).status, 200);
  let last; for (let i = 0; i < 12; i++) last = await S.x('type=sale&mode=checkauth', { auth, ip: '7.7.7.7' }); assert.equal(last.status, 429);
  const off = await start(t); assert.equal((await off.call('GET', '/1c/exchange?type=sale&mode=checkauth', undefined, { headers: { Authorization: basic('', '') } })).status, 401);
});

test('CommerceML: заказы в 1С один раз, отметка только после success', async t => {
  const S = await onec(t); await S.prices(); await S.ok('PATCH', '/admin/products/DTM-MB', { external_1c_id: 'guid-1' }, { token: S.manager }); const a = await S.client('a@a.test', { company: 'ООО «Рога & <Копыта>»' });
  const o = (await S.order(a.token, [{ sku: 'DTM-MB', qty: 2, price: 75000 }, { sku: 'DTM-MC', qty: 1, price: null }], { comment: 'строка 1\nстрока <2>' })).data.order; const gone = (await S.order(a.token)).data.order; await S.ok('PATCH', `/admin/orders/${gone.id}`, { status: 'cancelled' }, { token: S.manager });
  let go = await S.session(); const r = await go('query'); assert.match(r.headers.get('content-type'), /text\/xml/); const root = parseXml(r.text), get = (x, ...p) => p.reduce((e, n) => e.k.find(k => k.n === n), x); assert.equal(root.k.length, 1); const d = root.k[0];
  assert.equal(get(d, 'Номер').t, o.number); assert.equal(get(d, 'Сумма').t, '1500.00'); const c = get(d, 'Контрагенты', 'Контрагент'); assert.equal(get(c, 'Наименование').t, 'ООО «Рога & <Копыта>»'); assert.equal(get(c, 'ИНН').t, INN); assert.equal(get(c, 'РасчетныеСчета', 'РасчетныйСчет', 'Банк', 'БИК').t, '044525225'); assert.match(get(d, 'Комментарий').t, /строка 1\nстрока <2>\nЦены уточняет/);
  const [p, q] = get(d, 'Товары').k; assert.deepEqual(['Ид', 'Артикул', 'Количество', 'ЦенаЗаЕдиницу'].map(n => get(p, n).t), ['guid-1', 'DTM-MB', '2', '750.00']); assert.equal(get(q, 'Ид').t, 'DTM-MC');
  // без success заказ придёт снова; изменился между query и success: тоже
  go = await S.session(); assert.match((await go('query')).text, /DT-00001/); await S.ok('PATCH', `/admin/orders/${o.id}`, { status: 'processing' }, { token: S.manager }); assert.equal((await go('success')).text, 'success');
  go = await S.session(); assert.match((await go('query')).text, /В обработке/); await go('success'); go = await S.session(); assert.doesNotMatch((await go('query')).text, /<Документ>/); assert.equal((await (await S.session())('success')).text, 'success');
  // своя правка 1С обратно не идёт, правка менеджера идёт; после правки 1С по REST то же правило
  await S.file('sale', 'orders.xml', doc(`<Документ><Ид>${o.number}</Ид>${props({ 'Номер по 1С': 'УТ-77' })}</Документ>`)); await S.ok('PATCH', `/integration/orders/${o.number}`, { payment_status: 'paid' }, { key: KEY }); assert.doesNotMatch((await (await S.session())('query')).text, /<Документ>/); assert.equal((await S.state()).orders.find(x => x.id === o.id).external_id, 'УТ-77');
  await S.ok('PATCH', `/admin/orders/${gone.id}`, { external_id: 'x' }, { token: S.manager }); await S.ok('PATCH', `/admin/orders/${o.id}`, { status: 'cancelled' }, { token: S.manager }); assert.match((await (await S.session())('query')).text, /<Наименование>Отменен<\/Наименование><Значение>true/);
});

test('CommerceML: статус, оплата и отгрузка из 1С, только вперёд, без обратного события', async t => {
  const one = await fake(t), S = await onec(t, { ONEC_WEBHOOK_URL: one.url, ONEC_WEBHOOK_SECRET: SECRET }); await S.prices(); const a = await S.client('a@a.test'), o = (await S.order(a.token)).data.order, now = async () => (await S.state()).orders.find(x => x.id === o.id); await S.box.run(); const n = one.calls.length;
  const send = (p, d = '') => S.file('sale', 'documents.xml', doc(`<Документ><Ид>${o.number}</Ид><Номер>${o.number}</Номер><ХозОперация>Заказ товара</ХозОперация>${d}${props(p)}</Документ>`));
  assert.match(await send({ 'Номер по 1С': 'УТ-1', 'Дата по 1С': '2026-02-01', 'Статус заказа': 'В обработке', 'Дата оплаты по 1С': '0001-01-01' }), /^success\nизменено заказов 1/); let x = await now(); assert.deepEqual([x.status, x.external_id, x.payment_status], ['processing', 'УТ-1', 'unpaid']); assert.equal(x.events.at(-1).actor, '1С');
  assert.match(await send({ 'Статус заказа': 'Счёт выставлен' }), /без файла счёта/); assert.equal((await now()).status, 'processing');
  await send({ 'Номер оплаты по 1С': '5', 'Дата оплаты по 1С': '2026-02-02' }); x = await now(); assert.deepEqual([x.status, x.payment_status], ['paid', 'paid']); await send({ 'Статус заказа': 'Новый' }); assert.equal((await now()).status, 'paid', 'назад не двигаем'); assert.match(await send({ 'Статус заказа': 'Новый' }), /изменено заказов 0/);
  await send({ 'Дата отгрузки по 1С': '2026-02-03' }); assert.equal((await now()).status, 'shipped'); await send({ ПометкаУдаления: 'true' }); assert.equal((await now()).status, 'shipped', 'отгруженный не отменяем'); await S.box.run(); assert.equal(one.calls.length, n, '1С не получает обратно свои изменения');
  // отдельные документы оплаты и отгрузки, как в новых версиях обмена
  const p = (await S.order(a.token)).data.order, rel = (op, sum, r = {}) => S.file('sale', 'd.xml', doc(`<Документ><Ид>g</Ид><Номер>9</Номер><ХозОперация>${op}</ХозОперация><Основание>${p.number}</Основание><Сумма>${sum}</Сумма>${props(r)}</Документ>`)), st = async () => (await S.state()).orders.find(x => x.id === p.id);
  assert.match(await rel('Выплата безналичных денег', '10.00'), /не на всю сумму/); assert.equal((await st()).payment_status, 'unpaid'); await rel('Выплата безналичных денег', '1500.00', { Проведен: 'false' }); assert.equal((await st()).status, 'new'); await rel('Выплата безналичных денег', '1 500,00', { Проведен: 'true' }); assert.equal((await st()).status, 'paid'); await rel('Отпуск товара', '1500'); assert.equal((await st()).status, 'shipped');
  const c = (await S.order(a.token)).data.order; await S.file('sale', 'c.xml', doc(`<Документ><Ид>${c.number}</Ид>${props({ Отменен: 'true' })}</Документ>`)); assert.equal((await S.state()).orders.find(x => x.id === c.id).status, 'cancelled'); await S.file('sale', 'c.xml', doc(`<Документ><Ид>${c.number}</Ид>${props({ 'Статус заказа': 'Оплачен' })}</Документ>`)); assert.equal((await S.state()).orders.find(x => x.id === c.id).status, 'cancelled');
  assert.match(await S.file('sale', 'c.xml', doc('<Документ><Ид>чужой</Ид><Номер>777</Номер></Документ>')), /заказ 777 не найден/); assert.ok((await S.journal()).some(r => r.state === 'failed' && /777/.test(r.error)));
});

const goods = l => `<Каталог><Товары>${l.map(([id, sku, name = sku]) => `<Товар><Ид>${id}</Ид>${sku ? `<Артикул>${sku}</Артикул>` : ''}<Наименование>${name}</Наименование></Товар>`).join('')}</Товары></Каталог>`;
const offers = (types, l) => `<ПакетПредложений><ТипыЦен>${types.map(([id, n]) => `<ТипЦены><Ид>${id}</Ид><Наименование>${n}</Наименование><Валюта>RUB</Валюта></ТипЦены>`).join('')}</ТипыЦен><Предложения>${l.map(([id, sku, prices]) => `<Предложение><Ид>${id}</Ид>${sku ? `<Артикул>${sku}</Артикул>` : ''}<Цены>${prices.map(([t, v, cur = 'RUB', k = '1']) => `<Цена><ИдТипаЦены>${t}</ИдТипаЦены><ЦенаЗаЕдиницу>${v}</ЦенаЗаЕдиницу><Валюта>${cur}</Валюта><Коэффициент>${k}</Коэффициент></Цена>`).join('')}</Цены></Предложение>`).join('')}</Предложения></ПакетПредложений>`;

test('CommerceML: каталог и цены, ничего не создаёт и не удаляет', async t => {
  const S = await onec(t), before = (await S.state()).products.length; await S.prices(); await S.ok('PATCH', '/admin/integrations/onec', { price_base: 'Розничная', price_dealer: 'Дилерская' }, { token: S.manager });
  const cat = await S.file('catalog', 'import0_1.xml', doc(goods([['guid-mb', 'dtm-mb'], ['guid-mc', 'DTM-MC'], ['guid-x', 'ЧУЖОЙ-1'], ['guid-y', '', 'Без артикула']]))); assert.match(cat, /^success\n/); assert.match(cat, /новых ID 2/); assert.match(cat, /ЧУЖОЙ-1, Без артикула/);
  assert.equal((await S.product('DTM-MB')).external_1c_id, 'guid-mb'); const types = [['t1', 'Розничная'], ['t2', 'Дилерская'], ['t3', 'Закупочная']];
  const r = await S.file('catalog', 'offers0_1.xml', doc(offers(types, [['guid-mb#char', '', [['t1', '1 234,50'], ['t2', '900.10', 'руб.'], ['t3', '1']]], ['guid-mc', '', [['t1', '0'], ['t2', '50', 'USD']]], ['guid-z', '', [['t1', '5']]]]))); assert.match(r, /изменено цен 2/); assert.match(r, /guid-z/); assert.match(r, /DTM-MC: валюта USD/);
  const p = await S.product('DTM-MB'); assert.deepEqual([p.price_base, p.price_dealer, p.price_integrator], [123450, 90010, 85000]); assert.equal((await S.product('DTM-MC')).price_base, null); assert.equal((await S.state()).products.length, before);
  const j = await S.journal(); assert.ok(j.some(x => x.state === 'failed' && /ЧУЖОЙ-1/.test(x.error))); const n = j.length; await S.file('catalog', 'import0_1.xml', doc(goods([['guid-x', 'ЧУЖОЙ-1']]))); await S.file('catalog', 'import0_1.xml', doc(goods([['guid-x', 'ЧУЖОЙ-1']]))); assert.equal((await S.journal()).length, n + 1, 'повтор не засоряет журнал');
  // характеристики с разной ценой, один артикул у двух товаров, обмен ID
  assert.match(await S.file('catalog', 'offers.xml', doc(offers(types, [['guid-mb#1', '', [['t1', '10']]], ['guid-mb#2', '', [['t1', '20']]]]))), /разные цены/); assert.equal((await S.product('DTM-MB')).price_base, 123450);
  assert.match(await S.file('catalog', 'import.xml', doc(goods([['a', 'DTA-BCS'], ['b', 'DTA-BCS']]))), /у нескольких товаров/); assert.equal((await S.product('DTA-BCS')).external_1c_id, null); await S.file('catalog', 'import.xml', doc(goods([['guid-mc', 'DTM-MB'], ['guid-mb', 'DTM-MC']]))); assert.equal((await S.product('DTM-MB')).external_1c_id, 'guid-mc'); assert.match(await S.file('catalog', 'import.xml', doc(goods([['guid-mc', 'DTA-BCS']]))), /уже у другого/);
  await S.ok('PATCH', '/admin/integrations/onec', { price_base: 'Нет такой', price_dealer: null }, { token: S.manager }); assert.match(await S.file('catalog', 'offers.xml', doc(offers(types, [['guid-mc', '', [['t1', '10']]]]))), /нет вида цен: нет такой/);
});

test('CommerceML: части, windows-1251, картинки', async t => {
  const S = await onec(t), xml = cp1251(doc(goods([['guid-1', 'DTM-MB', 'Терминал ёмкий']])).replace('UTF-8', 'windows-1251')); let go = await S.session('catalog');
  for (let i = 0; i < xml.length; i += 100) assert.equal((await go('file&filename=import.xml', { body: xml.subarray(i, i + 100) })).text, 'success'); assert.match((await go('import&filename=import.xml')).text, /новых ID 1/); assert.match((await go('import&filename=import.xml')).text, /^failure/); assert.equal((await go('file&filename=import_files/a.jpg', { body: Buffer.from('x') })).text, 'success');
  await S.prices(); const a = await S.client('a@a.test'), o = (await S.order(a.token)).data.order, d = cp1251(doc(`<Документ><Ид>${o.number}</Ид>${props({ 'Статус заказа': 'В обработке' })}</Документ>`).replace('UTF-8', 'windows-1251')); go = await S.session(); assert.equal((await go('file&filename=o.xml', { body: d.subarray(0, 150) })).text, 'success'); assert.match((await go('file&filename=o.xml', { body: d.subarray(150) })).text, /изменено заказов 1/); assert.equal((await go('import&filename=o.xml')).text, 'success');
});

test('CommerceML: опасные и битые файлы, размер', async t => {
  const S = await onec(t), bad = async (body, re) => { const r = await S.file('catalog', 'x.xml', body); assert.match(r, /^failure\n/); assert.match(r, re); };
  await bad('<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><КоммерческаяИнформация>&x;</КоммерческаяИнформация>', /запрещены/); await bad(doc('<a>&x;</a>'), /сущности/); await bad(doc('<a></b>'), /повреждён/); await bad('<a/>', /не файл CommerceML/); await bad('привет', /повреждён/); await bad('', /повреждён/); await bad(doc('<a>'.repeat(50) + '</a>'.repeat(50)), /слишком большой/); await bad(Buffer.from(doc('<a>я</a>').replace('UTF-8', 'koi8-r')), /Кодировка/); await bad(cp1251(doc('<а>я</а>')), /кодировке/); await bad(doc(`<a ${'x '.repeat(9e3)}/>`), /повреждён/);
  const go = await S.session('catalog'), big = Buffer.alloc(9 << 20, 32); await go('file&filename=a.xml', { body: big }); assert.match((await go('file&filename=a.xml', { body: big })).text, /больше 16 МБ/); const over = await go('file&filename=a.xml', { body: Buffer.alloc(11 << 20) }).catch(() => null); if (over) assert.equal(over.status, 413);
  const at = Date.now(); await bad(doc('<a/>'.repeat(5e5)), /слишком большой/); assert.ok(Date.now() - at < 5000);
  // длинные имена без «=» не держат сервер: разбор идёт за один проход
  const t1 = Date.now(); for (const junk of ['b', '"b"', 'b ']) parseXml(doc(`<a ${junk.repeat(9000 / junk.length)}/>`.repeat(200))); assert.ok(Date.now() - t1 < 3000, `${Date.now() - t1} мс`);
  assert.equal(decode(Buffer.from('\ufeff<a/>')), '<a/>'); const x = parseXml(doc('<a b="1 &gt; &quot;2&quot;">x&#1071;&amp;<![CDATA[<z>]]><!-- <c> --></a>')).k[0]; assert.deepEqual([x.a.b, x.t], ['1 > "2"', 'xЯ&<z>']);
});

test('CommerceML: управляющие знаки в данных не ломают файл', async t => {
  const S = await onec(t); await S.prices(); const a = await S.client('a@a.test'), o = (await S.order(a.token)).data.order; S.db.prepare("UPDATE orders SET comment = ? WHERE id = ?").run('a\u0001\u000b\ufffe]]>&#1;', o.id); await S.ok('PUT', `/integration/orders/${o.number}/invoice?number=5`, PDF, { key: KEY });
  assert.equal(parseXml(ordersXml(S.db, S.db.prepare('SELECT * FROM orders').all())).k[0].k.find(k => k.n === 'Комментарий').t, 'a]]>&#1;');
});
