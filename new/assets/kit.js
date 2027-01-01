// Подбор комплекта: чистая логика без DOM. Одна и та же в сборке, в браузере (assets/kit.js, window.DTKit) и в тестах.
// Правила опираются только на значения таблиц data/dtm.json и data/dta.json и на матрицу совместимости (compat).
window.DTKit = (() => {
// номера строк таблицы DTM; названия строк сверяет tools/test/kit.test.mjs
const I = { net: 2, ble: 5, wifi: 6, mem: 10, sd: 11, can: 12, rs485: 14, rs232: 15, ow: 16, uni: 18, din: 19, ain: 20, dout: 21, accel: 22, jam: 23, volt: 24, bat: 26, ip: 27 };
const D = { cat: 0, use: 1, link: 2, acc: 3, range: 4, fit: 8 };
const has = x => !!x && x !== '—' && x !== 'н/д', num = (s, re) => { const m = re.exec(s || ''); return m ? +m[1].replace(',', '.') : 0; };
const live = x => (x.status || 'active') === 'active';

/* «M, S (SC), B, C»: в скобках модели, если подходит не вся серия */
const compat = (mod, m) => {
  const s = mod.values[D.fit], only = [...s.matchAll(/([A-Z]\w*) \((.*?)\)/g)].find(x => x[1] === m.series);
  if (only) return only[2].split(',').some(x => 'DTM ' + x.trim() === m.name);
  return s.replace(/\(.*?\)/g, '').split(',').map(x => x.trim()).includes(m.series);
};

const TYPES = [
  ['truck', 'Грузовик или фургон', ['fuel', 'can', 'eco']], ['reefer', 'Рефрижератор', ['temp', 'fuel']], ['spec', 'Стройка и спецтехника', ['fuel', 'can', 'tilt']],
  ['agro', 'Сельхозтехника', ['fuel', 'can', 'tilt']], ['tanker', 'Топливозаправщик', ['fuel', 'din']], ['car', 'Легковая', ['eco', 'block']], ['box', 'Прицеп или контейнер', []]];
const TASKS = [
  ['fuel', 'Топливо, заправки и сливы'], ['can', 'Данные двигателя из CAN'], ['temp', 'Температура груза'], ['tilt', 'Подъём кузова, наклон стрелы'], ['jam', 'Глушение спутникового сигнала'],
  ['eco', 'Стиль вождения'], ['block', 'Блокировка двигателя, реле'], ['ident', 'Водитель по ключу iButton'], ['din', 'Дверь, насос, кнопка'], ['serial', 'Прибор с RS-232'], ['beacon', 'Запасной маяк от угона']];
const LIMIT = { tanks: 4, temps: 6, tilts: 4, lines: 3, dins: 4, n: 100000 };
const DEF = { type: 'truck', tasks: ['fuel', 'can', 'eco'], fuelBy: 'ble', canBy: 'bcs', tanks: 1, temps: 1, tilts: 1, lines: 1, dins: 1, v48: false, ip67: false, n: 1 };
// Таблица и руководство расходятся: такую модель под эту задачу сами не предлагаем
const DOUBT = { 'dtm-mb': { bus: 'Подключение DTM MB к шине CAN подтвердите у инженера до заказа.' } };

const clamp = (v, max) => Math.min(max, Math.max(1, Math.floor(+v) || 1));
const norm = o => {
  const x = { ...DEF, ...o }, type = TYPES.some(t => t[0] === x.type) ? x.type : DEF.type;
  return { type, tasks: TASKS.map(t => t[0]).filter(t => (x.tasks || []).includes(t)), fuelBy: x.fuelBy === 'wire' ? 'wire' : 'ble', canBy: x.canBy === 'bus' ? 'bus' : 'bcs', v48: !!x.v48, ip67: !!x.ip67, ...Object.fromEntries(Object.entries(LIMIT).map(([k, m]) => [k, clamp(x[k], m)])) };
};
/* ссылка на подбор: только то, что отличается от обычного */
const query = o => {
  const x = norm(o), p = [['type', x.type], ['task', x.tasks.join('.') || 'none']], on = t => x.tasks.includes(t);
  if (x.type !== 'box') {
    if (on('fuel')) { if (x.fuelBy === 'wire') p.push(['fuel', 'wire']); if (x.tanks > 1) p.push(['tanks', x.tanks]); }
    if (on('can')) { if (x.canBy === 'bus') p.push(['can', 'bus']); if (x.lines > 1) p.push(['lines', x.lines]); }
    for (const [t, k] of [['temp', 'temps'], ['tilt', 'tilts'], ['din', 'dins']]) if (on(t) && x[k] > 1) p.push([k, x[k]]);
    if (x.v48) p.push(['v48', 1]); if (x.ip67) p.push(['ip67', 1]);
  }
  if (x.n > 1) p.push(['n', x.n]);
  return '?' + p.map(a => a.join('=')).join('&');
};
const parse = search => {
  const q = new URLSearchParams(search), type = q.get('type'), t = TYPES.find(x => x[0] === type), o = { type };
  o.tasks = q.has('task') ? q.get('task').split('.') : t ? t[2] : DEF.tasks;
  if (q.has('fuel')) o.fuelBy = q.get('fuel'); if (q.has('can')) o.canBy = q.get('can');
  for (const k of Object.keys(LIMIT)) if (q.has(k)) o[k] = q.get(k);
  o.v48 = q.get('v48') === '1'; o.ip67 = q.get('ip67') === '1';
  return norm(o);
};

const lines = m => has(m.values[I.can]) ? num(m.values[I.can], /^(\d+)×/) || 1 : 0;
const inputs = m => [I.uni, I.din].reduce((s, i) => s + num(m.values[i], /^(\d+)×/), 0);
const bleMax = m => num(m.values[I.ble], /до (\d+) датчик/);
const own = m => /батаре/i.test(m.values[I.volt]);   // питается сама, к бортсети не подключается
const vMax = m => num(m.values[I.volt], /–(\d+) В/);
// чем больше у модели разъёмов и памяти, тем она «старше»: предлагаем самую простую, которой хватает
const rank = m => lines(m) * 2 + inputs(m) + num(m.values[I.ain], /^(\d+)×/) + num(m.values[I.dout], /^(\d+)×/) + bleMax(m) / 2 + [I.rs485, I.rs232, I.wifi, I.ow, I.sd].filter(i => has(m.values[i])).length + num((m.values[I.mem] || '').replace(/ /g, ''), /(\d+)/) / 1e5;

const pickMods = (mods, x) => {
  const a = mods.filter(live), err = m => num(m.values[D.acc], /±\s*([\d,]+)/) || 99, wire = m => /RS-485/.test(m.values[D.link]);
  return {
    fuel: a.find(m => /топлив/i.test(m.values[D.cat]) && wire(m) === (x.fuelBy === 'wire')), can: a.find(m => /CAN/.test(m.values[D.use])),
    temp: a.filter(m => /Темп/.test(m.values[D.cat])).sort((p, q) => err(p) - err(q))[0], tilt: a.find(m => /накл/i.test(m.values[D.cat])), jam: a.find(m => /подавлен/i.test(m.values[D.use])),
  };
};

const kit = (input, data) => {
  const x = norm(input), all = data.models.filter(live), on = t => x.tasks.includes(t), M = pickMods(data.modules, x), beacon = all.find(own) || null;
  const out = { input: x, model: null, reasons: [], modules: [], optional: [], extra: null, others: [], notes: [], fixes: [], skipped: [] };
  if (x.type === 'box') {
    if (!beacon) return out;
    const v = beacon.values;
    return { ...out, model: beacon, skipped: x.tasks, reasons: [['Питание', `${v[I.volt]}, ${v[I.bat].replace(/^До/, 'до')}`], ['Выход на связь', v[9]], ['Связь', v[I.net]], ['Корпус', v[I.ip]], ['Встроенный датчик', v[I.accel]]] };
  }
  // список приборов: [задача, модуль, количество на машину]
  const want = [];
  if (on('fuel')) want.push(['fuel', M.fuel, x.tanks]);
  if (on('can') && x.canBy === 'bcs') want.push(['can', M.can, 1]);
  if (on('temp')) want.push(['temp', M.temp, x.temps]);
  if (on('tilt')) want.push(['tilt', M.tilt, x.tilts]);
  const ble = want.filter(w => w[1] && !/RS-485/.test(w[1].values[D.link])).reduce((s, w) => s + w[2], 0), wired = want.some(w => w[1] && /RS-485/.test(w[1].values[D.link]));
  const bus = on('can') && x.canBy === 'bus', canMax = M.can ? num(M.can.values[D.acc], /(\d+) лини/) : 0;
  // требование: [код, название, проверка, что показать, что изменить, если подходящей модели нет]
  const need = [['net', 'Связь', m => /4G/.test(m.values[I.net]), m => m.values[I.net]]];
  need.push(['volt', 'Питание', m => vMax(m) > (x.v48 ? 48 : 24), m => m.values[I.volt], x.v48 && 'бортовую сеть 48 В']);
  want.forEach(w => need.push(['mod-' + w[0], '', m => !!w[1] && compat(w[1], m), null, { fuel: 'датчик топлива', can: 'модуль CAN', temp: 'датчик температуры', tilt: 'датчик наклона' }[w[0]]]));
  if (ble) need.push(['ble', 'Датчики по Bluetooth', m => bleMax(m) >= ble, m => `${m.values[I.ble]}, в комплекте ${ble}`, 'количество датчиков Bluetooth']);
  if (wired) need.push(['rs485', 'Проводные датчики', m => has(m.values[I.rs485]), m => m.values[I.rs485], 'датчик по RS-485']);
  if (on('can') && x.canBy === 'bcs') need.push(['bcs', '', () => x.lines <= canMax, null, 'считыватель DTA BCS: модуль работает не больше чем с тремя шинами']);
  if (bus) {
    need.push(['bus', 'Шина CAN', m => lines(m) >= x.lines && !DOUBT[m.id]?.bus, m => m.values[I.can], 'количество шин CAN']);
    // третья линия CAN занимает контакты RS-485
    if (wired && x.lines > 2) need.push(['pins', '', m => lines(m) < 3, null, 'проводной датчик топлива: третья шина CAN занимает те же контакты, что RS-485. Возьмите датчик по Bluetooth']);
  }
  if (on('jam')) need.push(['jam', 'Обнаружение глушения', m => has(m.values[I.jam]), m => m.values[I.jam], 'обнаружение глушения']);
  if (on('eco')) need.push(['eco', 'Стиль вождения', m => /Eco/.test(m.values[I.accel]), m => m.values[I.accel], 'стиль вождения']);
  if (on('block')) need.push(['block', 'Управляющий выход', m => has(m.values[I.dout]), m => m.values[I.dout], 'блокировку']);
  if (on('ident')) need.push(['ident', 'Ключ iButton', m => has(m.values[I.ow]), m => `1-Wire: ${m.values[I.ow].replace(/^Есть/, 'есть')}`, 'ключ iButton']);
  if (on('din')) need.push(['din', 'Дискретные входы', m => inputs(m) >= x.dins, m => [m.values[I.uni], m.values[I.din]].filter(has).join(', '), 'количество кнопок и концевиков']);
  if (on('serial')) need.push(['serial', 'Прибор с RS-232', m => has(m.values[I.rs232]), m => m.values[I.rs232], 'прибор с RS-232']);
  if (x.ip67) need.push(['ip', 'Корпус', m => /IP67/.test(m.values[I.ip]), m => m.values[I.ip], 'корпус IP67']);

  const board = all.filter(m => !own(m)).sort((a, b) => rank(a) - rank(b)), ok = (m, skip) => need.every(r => r[0] === skip || r[2](m)), fit = board.filter(m => ok(m));
  if (!fit.length) { out.fixes = need.filter(r => r[4] && board.some(m => ok(m, r[0]))).map(r => r[4]); return out; }
  const m = out.model = fit[0], gain = b => [lines(b) > lines(m) && !DOUBT[b.id]?.bus && b.values[I.can], ...[[I.rs485, ''], [I.rs232, ''], [I.wifi, 'Wi-Fi'], [I.sd, '']].map(([i, n]) => has(b.values[i]) && !has(m.values[i]) && (n || b.values[i])), inputs(b) > inputs(m) && [b.values[I.uni], b.values[I.din]].filter(has).join(', '), bleMax(b) > bleMax(m) && `до ${bleMax(b)} датчиков BLE`, vMax(b) > vMax(m) && b.values[I.volt], b.values[I.mem] !== m.values[I.mem] && b.values[I.mem].replace(/^До/, 'до') + ' в памяти'].filter(Boolean);
  out.reasons = need.filter(r => r[3]).map(r => [r[1], r[3](m)]);
  out.modules = want.map(w => ({ task: w[0], module: w[1], qty: w[2] }));
  if (on('beacon') && beacon) out.extra = beacon;
  if (on('jam') && M.jam && compat(M.jam, m)) out.optional.push({ module: M.jam, why: 'Терминал замечает глушение сам. Отдельный модуль нужен, если помехи важно ловить в другом месте машины.' });
  if (on('can') && x.canBy === 'bus' && x.lines <= canMax && M.can && compat(M.can, m)) out.optional.push({ module: M.can, why: 'Если до терминала удобнее передать данные по Bluetooth.' });
  // подходят тоже: модели богаче и модель попроще, которой не хватает только 4G
  out.others = fit.slice(1).map(b => ({ model: b, why: gain(b).slice(0, 3).join(', ') })).filter(o => o.why).slice(0, 2);
  const g2 = board.find(b => !need[0][2](b) && ok(b, 'net')); if (g2) out.others.push({ model: g2, why: `связь только ${g2.values[I.net]}` });
  if (bus) for (const b of board) if (DOUBT[b.id]?.bus && lines(b) >= x.lines && need.every(r => r[0] === 'bus' || r[2](b))) out.notes.push(DOUBT[b.id].bus);
  if (x.v48 && m.series === 'M') out.notes.push('Для сети 48 В подтвердите исполнение у инженера до заказа.');
  if (x.ip67 && /опц/.test(m.values[I.ip])) out.notes.push('Корпус IP67 делают по заказу, укажите это в запросе.');
  if (x.type === 'tanker' && on('fuel')) out.notes.push('Датчик в комплекте считает топливо в баке самой машины. В характеристиках ДУТ нет взрывозащиты, поэтому измерение в цистерне обсудите с инженером.');
  return out;
};
/* позиции на одну машину: [прибор, количество] */
const items = k => k.model ? [[k.model, 1], ...k.modules.map(m => [m.module, m.qty]), ...(k.extra ? [[k.extra, 1]] : [])] : [];
const text = k => items(k).map(([p, q]) => p.name + (q > 1 ? ` × ${q}` : '')).join(' + ');

/* карточка результата: одна разметка в сборке и в браузере. h: { esc, link(id) } */
const WHY = { fuel: 'Уровень топлива в баке', can: 'Данные двигателя с шины CAN', temp: 'Температура в точке установки', tilt: 'Подъём кузова или стрелы' };
const nbs = s => s.replace(/(\d)–(\d)/g, '$1\u2060–\u2060$2').replace(/(\d) (В|ГГц|м|мАч|лет|датчиков|точек)(?![а-яё])/g, '$1\u00a0$2').replace(/(\d) (\d{3})/g, '$1\u00a0$2').replace(/(DTM|DTA|ДУТ|BTS|CAN|IP67) (?=[A-Zv\d(])/g, '$1\u00a0').replace(/([×±≤]) /g, '$1\u00a0');
const view = (k, h) => {
  const e = s => h.esc(nbs(s)), a = p => `<a href="${h.link(p.id)}">${e(p.name)}</a>`, price = p => `<span class="kp-p" data-sku="${h.esc(p.sku)}"></span>`;
  if (!k.model) return `<h3>Одного терминала не хватит</h3><p>Все условия сразу не закрывает ни одна модель. ${k.fixes.length ? 'Попробуйте изменить:' : 'Опишите задачу инженеру, он предложит схему из нескольких приборов.'}</p>${k.fixes.length ? `<ul class="kp-fix">${k.fixes.map(f => `<li>${e(f)}</li>`).join('')}</ul>` : ''}`;
  return `<ul class="kp-i"><li><b>${a(k.model)}</b>${price(k.model)}<span>${e(k.model.values[1])}</span></li>${k.modules.map(m => `<li><b>${a(m.module)}${m.qty > 1 ? ` <i>× ${m.qty}</i>` : ''}</b>${price(m.module)}<span>${WHY[m.task]}. ${e([m.module.values[D.link], m.module.values[D.acc].replace(/^\p{Lu}(?=\p{Ll})/u, c => c.toLowerCase())].join(', '))}</span></li>`).join('')}${k.extra ? `<li><b>${a(k.extra)}</b>${price(k.extra)}<span>Второй прибор на своей батарее. Работает, даже если основной нашли и отключили.</span></li>` : ''}</ul>
<p class="kp-sum" hidden></p>
<h4>Почему ${e(k.model.name)}</h4><dl class="kp-w">${k.reasons.map(r => `<div><dt>${e(r[0])}</dt><dd>${e(r[1])}</dd></div>`).join('')}</dl>
<p class="note">${k.input.type === 'box' ? 'Маяк сам сообщает место, движение и удары. Внешних датчиков у него нет: Bluetooth нужен только для настройки.' : 'Это самая простая модель, которой хватает на выбранные задачи. Совместимость модулей взята из матрицы каталога.'}</p>
${k.notes.map(n => `<p class="kp-n">${e(n)}</p>`).join('')}
${k.others.length || k.optional.length ? `<h4>Что ещё подойдёт</h4><ul class="kp-o">${k.others.map(o => `<li>${a(o.model)} <span>${e(o.why)}</span></li>`).join('')}${k.optional.map(o => `<li>${a(o.module)} <span>${e(o.why)}</span></li>`).join('')}</ul>` : ''}`;
};
return { I, D, TYPES, TASKS, LIMIT, DEF, DOUBT, compat, norm, query, parse, kit, items, text, view };
})();
window.DTKitData = {"models":[{"id":"dtm-sa","sku":"DTM-SA","name":"DTM SA","series":"S","status":"active","values":["Актуальная","GNSS-трекер с Bluetooth-шлюзом, 2G","2G (GSM/GPRS)","Quad-Band Global","1× nano-SIM","BLE 4.2 (до 4 датчиков)","—","Встроенные","ГЛОНАСС / GPS / BeiDou","До 1 Гц","До 50 000 точек","—","—","—","—","—","—","—","—","1× DIN","1× AIN","1× DOUT","3-осевой (движение, ДТП)","—","9–36 В DC","До 100 В","Li-Pol 170 мАч","IP54 · −40…+85 °C","USB Type-C · DuoTEC HUB","1000 дней"]},{"id":"dtm-sb","sku":"DTM-SB","name":"DTM SB","series":"S","status":"active","values":["Актуальная","GNSS-трекер с Bluetooth-шлюзом, LTE","4G LTE Cat.1 + 2G","EMEA / СНГ","1× nano-SIM","BLE 5.0 (до 4 датчиков)","—","Встроенные","ГЛОНАСС / GPS / BeiDou","До 1 Гц","До 50 000 точек","—","—","—","—","—","—","—","—","1× DIN","1× AIN","1× DOUT","3-осевой (движение, ДТП)","—","9–36 В DC","До 100 В","Li-Pol 170 мАч","IP54 · −40…+85 °C","USB Type-C · DuoTEC HUB","1000 дней"]},{"id":"dtm-sc","sku":"DTM-SC","name":"DTM SC","series":"S","status":"active","values":["Актуальная","LTE-терминал с CAN и RS-485","4G LTE Cat.1 + 2G","EMEA / СНГ (LATAM опц.)","1× nano-SIM + eSIM (опц.)","BLE 5.0 (до 6 датчиков)","—","Встроенные","ГЛОНАСС / GPS / BeiDou / Galileo","До 1 Гц","До 80 000 точек","—","1× CAN 2.0","J1939, FMS, OBD-II","1× RS-485","—","Есть","—","—","2× DIN","1× AIN","1× DOUT","3-осевой (Eco Driving, ДТП)","GNSS","9–45 В DC","До 150 В","Li-Pol 300 мАч","IP54 · −40…+85 °C","USB Type-C · BLE · HUB","1000 дней"]},{"id":"dtm-mb","sku":"DTM-MB","name":"DTM MB","series":"M","status":"active","values":["Актуальная","LTE-терминал с шиной CAN FD","4G LTE Cat.1 + 2G","EMEA / СНГ (LATAM опц.)","1× nano-SIM + eSIM (опц.)","BLE 5.0 (до 8 датчиков)","—","Встроенные","ГЛОНАСС / GPS / BeiDou / Galileo","До 1 Гц","До 100 000 точек","—","1× CAN FD / CAN 2.0","J1939, FMS, J1979, легковые","1× RS-485","—","Есть","—","3× универсальных (0–36 В)","—","—","2× DOUT","3-осевой (Eco Driving, ДТП)","GNSS + GSM","9–90 В DC","Питание до 200 В","Li-Pol 500 мАч","IP54 (опц. IP67) · −40…+85 °C","USB Type-C · BLE · HUB","1000 дней"]},{"id":"dtm-mc","sku":"DTM-MC","name":"DTM MC","series":"M","status":"active","values":["Актуальная","Двухшинный LTE-терминал CAN FD","4G LTE Cat.1 + 2G","EMEA / СНГ (LATAM опц.)","2× nano-SIM","BLE 5.0 (до 8 датчиков)","Есть (2,4 ГГц)","Встроенные","ГЛОНАСС / GPS / BeiDou / Galileo","До 1 Гц","До 150 000 точек","—","2× CAN FD / CAN 2.0","J1939, FMS, J1979, легковые","1× RS-485","1× RS-232","Есть","Modbus RTU","4× универсальных (0–36 В)","—","—","2× DOUT","3-осевой (Eco Driving, наклон)","GNSS + GSM","9–90 В DC","Питание до 200 В","Li-Pol 800 мАч","IP54 (опц. IP67) · −40…+85 °C","USB Type-C · BLE · HUB","1000 дней"]},{"id":"dtm-mf","sku":"DTM-MF","name":"DTM MF","series":"M","status":"active","values":["Актуальная","Мультишинный телематический контроллер, 3× CAN FD","4G LTE Cat.1 + 2G","EMEA / СНГ (LATAM опц.)","1× nano-SIM + eSIM","BLE 5.0 (до 8 датчиков)","Есть (2,4 ГГц)","Внешние (SMA) или встроенные","ГЛОНАСС / GPS / BeiDou / Galileo","До 1 Гц","До 150 000 точек","MicroSD (до 32 ГБ)","3× CAN FD / CAN 2.0","J1939, FMS, J1979, легковые","1× RS-485","1× RS-232","Есть (iButton / термо)","Modbus RTU (Master)","4× универсальных (0–36 В)","—","—","2× DOUT (до 500 мА)","3-осевой (Eco Driving, наклон)","GNSS + GSM","9–90 В DC","Питание до 200 В · Входы 100 В","Li-Pol 800 мАч","IP54 (опц. IP67) · −40…+85 °C","USB Type-C · BLE · DuoTEC HUB","1000 дней"]},{"id":"dtm-x-series","sku":"DTM-X","name":"DTM X series","series":"X","status":"active","values":["Актуальная","Автономный LPWAN-маяк скрытой установки","4G LTE Cat.M1 / NB-IoT / 2G","Global","1× nano-SIM + eSIM","BLE 5.0 (настройка)","—","Встроенные","ГЛОНАСС / GPS / BeiDou","По расписанию (1–24 раза в сутки)","До 10 000 точек","—","—","—","—","—","—","—","—","—","—","—","3-осевой (движение, удар)","—","Встроенная батарея Li-SOCl2","—","До 3–5 лет автономии","IP67 (герметичный) · −40…+85 °C","BLE 5.0 · DuoTEC HUB","1000 дней"]},{"id":"dtm-l1","sku":"DTM-L1","name":"DTM L1","series":"L","status":"archive","replacement":"dtm-sa","values":["Снята с производства","Компактный 2G","2G (GSM/GPRS)","н/д","1× SIM","BLE 4.0 (до 5 датчиков)","—","Встроенные","GPS","н/д","До 12 000 записей","—","—","—","—","—","—","—","—","1 по плюсу, 1 по минусу","—","1 по минусу","Есть","—","8–40 В DC","н/д","250–380 мАч","IP54 · −40…+85 °C","USB Micro · DuoTEC HUB","По паспорту изделия"]},{"id":"dtm-l2","sku":"DTM-L2","name":"DTM L2","series":"L","status":"archive","replacement":"dtm-sa","values":["Снята с производства","Компактный 2G","2G (GSM/GPRS)","н/д","1× SIM","BLE 4.0 (до 5 датчиков)","—","Встроенные","GPS","н/д","До 12 000 записей","—","—","—","—","—","—","—","—","1 по плюсу, 1 по минусу","—","1 по минусу","Есть","—","8–40 В DC","н/д","110–150 мАч","IP54 · −40…+85 °C","USB Micro · DuoTEC HUB","По паспорту изделия"]},{"id":"dtm-l3","sku":"DTM-L3","name":"DTM L3","series":"L","status":"archive","replacement":"dtm-sa","values":["Снята с производства","Компактный 2G","2G (GSM/GPRS)","н/д","1× SIM","BLE 4.0 (до 8 датчиков)","—","Встроенные","GPS","н/д","До 65 000 записей","—","—","—","—","—","—","—","—","2 по плюсу, 3 по минусу","1× AIN","1 по минусу","Есть","—","8–40 В DC","н/д","110–250 мАч","IP54 · −40…+85 °C","USB Type-C · DuoTEC HUB","По паспорту изделия"]},{"id":"dtm-l3r","sku":"DTM-L3R","name":"DTM L3R","series":"L","status":"archive","replacement":"dtm-sc","values":["Снята с производства","Компактный 2G","2G (GSM/GPRS)","н/д","1× SIM","BLE 4.0 (до 8 датчиков)","—","Встроенные","GPS","н/д","До 65 000 записей","—","—","—","1× RS-485","Опция","—","—","—","2 по плюсу, 3 по минусу","1× AIN","1 по минусу","Есть","—","8–40 В DC","н/д","110–250 мАч","IP54 · −40…+85 °C","USB Type-C · DuoTEC HUB","По паспорту изделия"]},{"id":"dtm-a1","sku":"DTM-A1","name":"DTM A1","series":"A","status":"support","replacement":"dtm-sa","values":["Поддержка","Базовый 2G","2G (GSM/GPRS)","н/д","1× SIM","BLE 4.0 (до 5 датчиков)","—","Встроенные","GPS","н/д","До 12 000 записей","—","—","—","—","—","—","—","—","1 по плюсу, 2 по минусу","—","1 по минусу","Есть","—","8–40 В DC","До 100 В","250–1100 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-a2","sku":"DTM-A2","name":"DTM A2","series":"A","status":"support","replacement":"dtm-sc","values":["Поддержка","Базовый 2G","2G (GSM/GPRS)","н/д","1× SIM","BLE 4.0 (до 4 датчиков)","—","Встроенные","GPS","н/д","До 12 000 записей","—","—","—","1× RS-485","Опция","—","—","—","1 по плюсу, 2 по минусу","—","1 по минусу","Есть","—","8–40 В DC","До 100 В","250–1100 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-a3","sku":"DTM-A3","name":"DTM A3","series":"A","status":"support","replacement":"dtm-sc","values":["Поддержка","Базовый 2G","2G (GSM/GPRS)","н/д","1× SIM","BLE 4.0 (до 4 датчиков)","—","Внешние","GPS","н/д","До 12 000 записей","—","—","—","1× RS-485","Опция","—","—","—","1 по плюсу, 2 по минусу","—","1 по минусу","Есть","—","8–40 В DC","До 100 В","250–1100 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-a4w","sku":"DTM-A4W","name":"DTM A4W","series":"C4","status":"support","replacement":"dtm-sc","values":["Поддержка","Компактный с Wi-Fi","2G (GSM/GPRS)","н/д","2× SIM","BLE 5.0 (до 8 датчиков)","Встроенный","Встроенные","GPS","н/д","До 100 000 записей","—","—","—","1× RS-485","Опция","—","—","—","1 по плюсу, 2 по минусу","1× AIN","2 по минусу","Есть","—","9–40 В DC","До 100 В","110–350 мАч","IP54 · −40…+85 °C","USB Type-C · DuoTEC HUB","1000 дней"]},{"id":"dtm-a4-max","sku":"DTM-A4-MAX","name":"DTM A4 MAX","series":"C4","status":"support","replacement":"dtm-sc","values":["Поддержка","Компактный с Wi-Fi","4G","н/д","2× SIM","BLE 5.0 (до 8 датчиков)","Встроенный","Встроенные","GPS","н/д","До 100 000 записей","—","—","—","1× RS-485","Опция","Есть","—","—","2 по плюсу, 4 по минусу","2× AIN","3 по минусу +1 опц.","Есть","—","8–50 В DC","До 100 В","250–1100 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-c4","sku":"DTM-C4","name":"DTM C4","series":"C4","status":"support","replacement":"dtm-sc","values":["Поддержка","Компактный с Wi-Fi","2G (GSM/GPRS)","н/д","2× SIM","BLE 4.0 (до 10 датчиков)","Внешний","Внешние","GPS","н/д","До 100 000 записей","Опция","1× CAN 2.0 (вместо RS-485)","н/д","1× RS-485 (вместо CAN)","Опция","Есть","Есть","—","1 по плюсу, 3 по минусу","1× AIN","2 по минусу","Есть","—","8–50 В DC","До 100 В","250–1100 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-b1","sku":"DTM-B1","name":"DTM B1","series":"B","status":"support","replacement":"dtm-sc","values":["Поддержка","Универсальный 2G","2G (GSM/GPRS)","н/д","2× SIM","BLE 4.0 (до 10 датчиков)","Внешний","Встроенные","GPS","н/д","До 100 000 записей","—","1× CAN 2.0 (вместо RS-485)","н/д","1× RS-485 (вместо CAN)","Опция","Есть","—","—","1 по плюсу, 3 по минусу","1× AIN","2 по минусу","Есть","—","8–50 В DC","До 100 В","250–800 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-b2","sku":"DTM-B2","name":"DTM B2","series":"B","status":"support","replacement":"dtm-mc","values":["Поддержка","Универсальный 2G","2G (GSM/GPRS)","н/д","2× SIM","BLE 4.0 (до 10 датчиков)","—","Встроенные","GPS","н/д","До 400 000 записей","—","1× CAN 2.0","н/д","1× RS-485","1× RS-232","Есть","Есть","—","2 по плюсу, 3 по минусу","2× AIN","3 по минусу +5/12 В","Есть","—","8–50 В DC","До 100 В","250–800 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-c0","sku":"DTM-C0","name":"DTM C0","series":"C","status":"support","replacement":"dtm-mc","values":["Поддержка","2G с RS-232 и RS-485","2G (GSM/GPRS)","н/д","2× SIM","BLE 4.0 (до 10 датчиков)","Внешний","Внешние","GPS","н/д","До 65 000 записей","—","1× CAN 2.0","н/д","1× RS-485","1× RS-232","Есть","—","—","4 по плюсу, 7 по минусу","4× AIN","4 по минусу","Есть","—","8–50 В DC","До 100 В","250–1100 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-c1","sku":"DTM-C1","name":"DTM C1","series":"C","status":"support","replacement":"dtm-mc","values":["Поддержка","2G с RS-232 и RS-485","2G (GSM/GPRS)","н/д","2× SIM","BLE 4.0 (до 10 датчиков)","Опция","Встроенные","GPS","н/д","н/д","—","—","—","1× RS-485","1× RS-232","Есть","—","—","2 по плюсу, 4 по минусу","2× AIN","3 по минусу","Есть","—","8–50 В DC","До 100 В","250–1100 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-c2","sku":"DTM-C2","name":"DTM C2","series":"C","status":"support","replacement":"dtm-mc","values":["Поддержка","2G с RS-232 и RS-485","2G (GSM/GPRS)","н/д","2× SIM","BLE 4.0 (до 10 датчиков)","Встроенный","Встроенные","GPS","н/д","н/д","—","—","—","1× RS-485","1× RS-232","Есть","—","—","2 по плюсу, 4 по минусу","2× AIN","3 по минусу","Есть","—","8–50 В DC","До 100 В","250–1100 мАч","IP54 · −40…+85 °C","USB Mini · DuoTEC HUB","1000 дней"]},{"id":"dtm-x3","sku":"DTM-X3","name":"DTM X3","series":"X","status":"support","replacement":"dtm-x-series","values":["Поддержка","Автономный маяк","2G (GSM/GPRS)","н/д","2× SIM","—","—","Встроенные","GPS / ГЛОНАСС / BeiDou","н/д","До 12 000 записей","—","—","—","—","—","—","—","—","—","—","—","Есть","—","3,6–12 В","н/д","3 × 2600 мАч","IP54 · −40…+85 °C","USB · DuoTEC HUB","1000 дней"]},{"id":"dtm-x2","sku":"DTM-X2","name":"DTM X2","series":"X","status":"support","replacement":"dtm-x-series","values":["Поддержка","Автономный маяк","2G (GSM/GPRS)","н/д","2× SIM","—","—","Встроенные","GPS / ГЛОНАСС","н/д","До 12 000 записей","—","—","—","—","—","—","—","—","—","—","—","Есть","—","3,6–12 В","н/д","2600–5200 мАч","IP54 · −40…+85 °C","USB · DuoTEC HUB","1000 дней"]}],"modules":[{"id":"dta-bcs","sku":"DTA-BCS","name":"DTA BCS","values":["CAN и защита","Беспроводной считыватель данных CAN-шины","BLE / RS-485","До 3 линий CAN одновременно","Скорость шины до 1 Мбит/с","—","9–36 В DC","IP54 · −40…+85 °C","M, S (SC), B, C","1000 дней"]},{"id":"dta-jsd","sku":"DTA-JSD","name":"DTA JSD","values":["CAN и защита","Обнаружение подавления сигналов GNSS","Дискретный / RS-485","Обнаружение помех GPS / ГЛОНАСС","Диапазоны L1 GNSS","—","9–36 В DC","IP54 · −40…+85 °C","M, S (SC), C","1000 дней"]},{"id":"dta-bts-v5","sku":"DTA-BTS-V5","name":"DTA BTS v5","values":["Температура","Контроль температуры грузов и агрегатов","BLE 5.0","±0,5 °C","−40…+85 °C","До 100 м","Батарея (до 3–5 лет)","IP67 · −40…+85 °C","M, S, C4, B, C","1000 дней"]},{"id":"dta-bts-v6","sku":"DTA-BTS-V6","name":"DTA BTS v6","values":["Температура","Точный контроль температуры в холодовой цепи","BLE 5.0","±0,3 °C","−55…+125 °C","До 100 м","Батарея (до 5 лет)","IP67 · −40…+85 °C","M, S, C4, B, C","1000 дней"]},{"id":"dut-hls","sku":"DUT-HLS","name":"ДУТ HLS","values":["Уровень топлива (ДУТ)","Проводной и BLE-контроль уровня топлива","RS-485, частотный, аналоговый, BLE 5.0","Погрешность ≤ 1%","Длина зонда 150–3000 мм","До 100 м","9–36 В DC","IP68 · −40…+85 °C","M, S (SC), C","1000 дней"]},{"id":"dut-bls","sku":"DUT-BLS","name":"ДУТ BLS","values":["Уровень топлива (ДУТ)","Контроль уровня топлива по Bluetooth, без кабеля","BLE 5.0","Погрешность ≤ 1%","Длина зонда 150–3000 мм","До 100 м","Батарея (до 5 лет)","IP68 · −40…+85 °C","M, S, C4, B, C","1000 дней"]},{"id":"dta-bas","sku":"DTA-BAS","name":"DTA BAS","values":["Угол наклона","Контроль подъёма кузова и стрелы, угла наклона","BLE 5.0","Точность угла ±1°","0…360° по осям","До 100 м","Батарея (до 5 лет)","IP67 · −40…+85 °C","M, S, C4, B, C","1000 дней"]}],"veh":{"truck":"reefer","reefer":"reefer","spec":"tipper","agro":"tipper","tanker":"tanker","car":"car","box":"box"}};
