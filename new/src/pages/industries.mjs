// Отрасли. Комплект не пишем руками: его считает src/kit.mjs по полю kit. Факты: data/*.json, страница Monitor и docs.duotec.ru
import { DTKit as K } from '../kit.mjs';
import { scene, sceneDefs, legend, VEH } from './scene.mjs';

const T = { fuel: 'Топливо', can: 'CAN', temp: 'Температура', tilt: 'Подъём кузова', jam: 'Глушение' };
export const INDUSTRIES = [
  { id: 'cargo', name: 'Грузоперевозки', h1: 'Мониторинг грузовиков: маршрут, топливо и стиль вождения', short: 'Маршрут, расход, стиль вождения', mon: ['track', 'Рейс на карте со стоянками и скоростью'],
    lead: 'Видно, где машина, сколько топлива в баках и как водитель ведёт её по трассе. Данные приходят и там, где связь пропадает: терминал хранит точки в памяти.',
    ask: ['Сколько топлива залили и куда оно ушло', 'Где машина стояла и как долго', 'Кто превышает скорость и резко тормозит'], kit: { type: 'truck', tasks: ['fuel', 'can', 'eco'], tanks: 2 },
    see: { trk: 'Путь, стоянки, пробег и скорость. Отчёт по стилю вождения, превышения с порогом, который задаёте вы.', fuel: 'Заправки и сливы на карте и в отчёте: время, объём, уровень до и после.', can: 'Обороты, моточасы и расход из бортовой сети. Состав параметров зависит от модели машины.' },
    note: ['Два бака — два датчика. В настройках у каждого свой номер ячейки, по нему система различает баки.', 'Перед выездом на монтаж найдите машину в базе DuoTEC CAN: там видно, какие параметры отдаёт шина.'], learn: ['fuel', 'can', 'filters'] },
  { id: 'refrigerated', name: 'Рефрижераторы', h1: 'Температура в рефрижераторе под контролем весь рейс', short: 'Температура в кузове, двери, топливо', mon: ['charts', 'Температура, топливо и скорость на одной шкале времени'],
    lead: 'Датчики стоят в кузове и передают температуру по Bluetooth, кабель в кабину тянуть не нужно. Если она вышла за порог, диспетчер узнаёт об этом в рейсе, а не на выгрузке.',
    ask: ['Держит ли установка заданную температуру', 'Одинаково ли холодно у двери и у передней стенки', 'Когда открывали кузов'], kit: { type: 'reefer', tasks: ['temp', 'fuel'], temps: 2 },
    see: { trk: 'Положение машины и передача показаний всех датчиков.', temp: 'График температуры каждого датчика и уведомление, когда значение вышло за порог.', fuel: 'Уровень топлива в баке, заправки и сливы.' },
    note: ['К DTA BTS v6 подключают и выносной термодатчик, и концевик двери: один прибор показывает температуру и открытие кузова. Концевик покупают отдельно.', 'Батарейку датчика отключают на время, пока подсоединяют провода. Напряжение на контакты концевика подавать нельзя.', 'По умолчанию температура передаётся с точностью до градуса. Десятые доли включают в настройках трекера.'], learn: ['temperature', 'fuel', 'power'] },
  { id: 'construction', name: 'Стройка и спецтехника', h1: 'Контроль спецтехники: моточасы, топливо, подъём кузова', short: 'Моточасы, подъём кузова, топливо', mon: ['fuel', 'Отчёт по заправкам и сливам'],
    lead: 'Для стройки важен не пробег, а работа: сколько часов крутился двигатель, где поднимали кузов и сколько солярки ушло.',
    ask: ['Работала техника или стояла с заведённым двигателем', 'Где и когда самосвал поднимал кузов', 'Куда делось топливо на объекте'], kit: { type: 'spec', tasks: ['fuel', 'can', 'tilt'], fuelBy: 'wire', canBy: 'bus', lines: 2 },
    see: { trk: 'Где техника, когда вошла на объект и вышла из него. Обороты и моточасы с двух шин CAN, если машина их отдаёт.', fuel: 'Уровень топлива, заправки и сливы.', tilt: 'Угол наклона. Задайте порог, и Monitor покажет, когда кузов подняли.' },
    note: ['Провод к датчику топлива и шину CAN подключают к одному разъёму, но к разным контактам. У DTM MC на это хватает двух линий CAN и порта RS-485.', 'В пыли и под мойкой пригодится корпус IP67. У M series его делают по заказу.'], learn: ['can', 'inputs', 'fuel'] },
  { id: 'agriculture', name: 'Сельхозтехника', h1: 'Мониторинг сельхозтехники: поле, топливо, моточасы', short: 'Работа в поле, топливо, водители', mon: ['live', 'Весь парк на карте с отбором по состоянию'],
    lead: 'Трекер показывает, где работает машина, кто за рулём и сколько топлива она израсходовала. Поля обводят геозонами, Monitor сам считает время внутри.',
    ask: ['На каком поле техника и сколько времени там провела', 'Кто сегодня работал на этой машине', 'Сколько топлива ушло за смену'], kit: { type: 'agro', tasks: ['fuel', 'can', 'tilt', 'ident'] },
    see: { trk: 'Положение, входы и выходы из геозон. Ключ iButton показывает, кто принял машину.', fuel: 'Заправки и сливы вместе с местом на карте.', can: 'Обороты и моточасы. По ним Monitor напоминает о техобслуживании.', tilt: 'Подъём кузова при выгрузке.' },
    note: ['Там, где сотовой связи нет, терминал копит точки в памяти и отправляет их позже.', 'Считыватель ключей iButton подключают к входу 1-Wire. Подавать на этот вход напряжение нельзя.'], learn: ['fuel', 'inputs', 'choose'] },
  { id: 'fuel-tankers', name: 'Топливозаправщики', h1: 'Топливозаправщики: маршрут, насос и бак машины', short: 'Работа насоса, маршрут, топливо в баке', mon: ['alerts', 'Журнал уведомлений: что сработало и когда'],
    lead: 'Контролируем саму машину: путь, топливо в её баке и включение насоса. Видно, где остановился заправщик и работал ли там насос.',
    ask: ['Где и когда включали насос', 'Где останавливался заправщик и сколько стоял', 'Сколько топлива израсходовала сама машина'], kit: { type: 'tanker', tasks: ['fuel', 'can', 'din'], dins: 2 },
    see: { trk: 'Маршрут, стоянки и состояние входов: насос, крышка или кнопка.', fuel: 'Уровень в баке самой машины, заправки и сливы.', can: 'Обороты и моточасы двигателя.' },
    note: ['Насос, крышку люка или кнопку подключают к дискретным входам. На SC их два.', 'Объём в цистерне этот комплект не измеряет. В характеристиках ДУТ HLS и ДУТ BLS взрывозащиты нет, поэтому для цистерны нужен отдельный проект.', 'Если машина перевозит опасный груз, посмотрите ещё раздел про АСН.'], learn: ['inputs', 'fuel', 'power'], ex: true },
  { id: 'dangerous-goods', name: 'Опасные грузы и автобусы', h1: 'АСН для опасных грузов, автобусов и лесовозов', short: 'Сертифицированная АСН, ЭРА-ГЛОНАСС', mon: ['live', 'Машины с АСН в общем списке парка'], asn: true, kit: { type: 'truck', tasks: ['fuel', 'can'] } },
  { id: 'trailers', name: 'Прицепы и контейнеры', h1: 'Маяк для прицепов и контейнеров без своего питания', short: 'Маяк на батарее до 3–5 лет', mon: ['live', 'Прицепы на той же карте, что и тягачи'],
    lead: 'Прицеп стоит неделями, и бортовой сети у него нет. DTM X series работает на своей батарее, выходит на связь по расписанию и сообщает о движении.',
    ask: ['Где сейчас прицеп', 'Не сдвинули ли его без ведома', 'Сколько он простоял на площадке'], kit: { type: 'box', tasks: [] },
    see: { trk: 'Последнее место, движение и удары. Чем реже связь, тем дольше живёт батарея.' },
    note: ['Маяк ставят на магнитную площадку или ремень, провода не нужны.', 'Команду спящий маяк получит при следующем выходе на связь.', 'Датчики температуры с маяком не работают. В полуприцепе-рефрижераторе их привязывают к терминалу тягача, дальность Bluetooth до 100 м.'], learn: ['choose', 'temperature', 'filters'] },
  { id: 'car-fleets', name: 'Служебные авто и каршеринг', h1: 'Легковой парк: стиль вождения, блокировка, глушилки', short: 'Стиль вождения, блокировка, глушение', mon: ['alerts', 'Правила для скорости, геозон и связи'],
    lead: 'Один небольшой терминал считает пробег, замечает резкие манёвры и глушение GNSS, а по команде включает реле блокировки.',
    ask: ['Как водители обращаются с машинами', 'Не уехала ли машина за границу зоны', 'Не глушат ли сигнал'], kit: { type: 'car', tasks: ['can', 'jam', 'eco', 'block'] },
    see: { trk: 'Стиль вождения, превышения скорости, выход из геозоны, история команд. Терминал сообщает, если спутниковый сигнал глушат.', can: 'Данные двигателя по Bluetooth, до трёх линий CAN.' },
    note: ['Реле блокировки подключают к управляющему выходу. В M series есть режим, который срабатывает только на скорости ниже 5 км/ч.', 'Отдельный модуль DTA JSD нужен не всегда: DTM SC замечает глушение GNSS сам.'], learn: ['inputs', 'can', 'choose'] },
];
export const kitOf = (x, data) => K.kit(x.kit, data);

export const industryPages = c => {
  const { href, btn, ext, icon, v, esc, cfg, data, art, mon, crumbs, end } = c, base = 'industries/';
  const lc = s => s.replace(/^\p{Lu}(?=\p{Ll})/u, q => q.toLowerCase());
  const conn = m => /RS-485/.test(m.values[2]) && !/^BLE/.test(m.values[2]) ? /BLE/.test(m.values[2]) ? `Проводом по RS-485, питание ${m.values[6]}. Можно и по Bluetooth.` : `Проводом по RS-485 к терминалу, питание ${m.values[6]}.` : `Без провода, ${m.values[2]}, ${lc(m.values[5])}. ${m.values[6]}.`;
  const kits = INDUSTRIES.map(x => ({ x, k: kitOf(x, data) }));
  const pic = ({ x, k }, trk) => { const on = {}; for (const m of k.modules) if (T[m.task]) on[m.task] = [v(m.module.name), /RS-485/.test(m.module.values[2]) ? 'w' : 'b']; if (x.asn) Object.assign(on, { fuel: ['ДУТ', 'b'], can: ['CAN', 'w'] }); return { kind: x.asn ? 'tanker' : VEH[x.kit.type], trk: trk || (x.asn ? 'АСН' : k.model.name), on }; };
  const shot = (x, eager) => `<a class="win ind-s" href="${href('monitor/')}#mon-${x.mon[0]}">${mon('mon-' + x.mon[0], x.mon[1], eager)}<span>${x.mon[1]}${icon('right', 'i-s')}</span></a>`;
  const others = id => `<section class="sec tight"><div class="wrap"><h2>Другая техника</h2><p class="jump">${shown.map(y => y.x).filter(y => y.id !== id).map(y => `<a href="${href(base + y.id + '/')}">${y.name}</a>`).join('')}</p></div></section>`;
  const learn = l => l.map(s => { const a = art(s); return `<a href="${href(`partners/knowledge/${a.id}/`)}"><b>${a.title}</b><span>${a.short}</span></a>`; }).join('');
  const li = a => `<ul class="ticks">${a.map(s => `<li>${icon('check')}<span>${v(s)}</span></li>`).join('')}</ul>`;
  const ask = (text, n = '') => `${href('about/')}?m=${encodeURIComponent(text)}${n}#contacts`;

  const one = ({ x, k }) => {
    const row = (g, p, use, how, see) => `<li tabindex="0" data-on="${g}"><h3><a href="${href(`catalog/${p.id}/`)}">${v(p.name)}</a>${use[1] > 1 ? ` <small>× ${use[1]}</small>` : ''}</h3><p>${v(use[0])}</p><dl><div><dt>Подключение</dt><dd>${v(how)}</dd></div><div><dt>В Monitor</dt><dd>${v(see)}</dd></div></dl></li>`;
    const own = k.input.type === 'box', q = K.query(x.kit);
    return `${crumbs([['Отрасли', base], [x.name]])}
<section class="hero-s ind-h"><div class="wrap split"><div><h1>${x.h1}</h1><p class="lead">${v(x.lead)}</p><div class="acts">${btn(`${href('kit/')}${q}`, 'Подобрать под свой парк', 'pri')}<a class="btn" href="${ask(`${K.text(k)}, ${x.name}`)}">Запросить КП</a></div></div>${shot(x, 1)}</div></section>
<section class="sec alt"><div class="wrap"><h2>Комплект на одну машину</h2><div class="k2-g ind-k"><div class="k2-s">${sceneDefs()}${scene(pic({ x, k }).kind, pic({ x, k }))}${legend}</div>
<ul class="ind-l">${row('trk', k.model, [k.model.values[1], 1], own ? `Проводов нет. ${k.model.values[24]}, ${lc(k.model.values[26])}.` : `К бортовой сети ${k.model.values[24]}. Связь ${k.model.values[2]}.`, x.see.trk)}${k.modules.map(m => row(m.task, m.module, [m.module.values[1], m.qty], conn(m.module), x.see[m.task])).join('')}</ul></div>
<p class="note">Комплект подобран по таблице характеристик и матрице совместимости. <a href="${href('kit/')}${q}">Открыть его в подборе</a> и изменить задачи.</p></div></section>
<section class="sec"><div class="wrap two tl"><div><h2>На что отвечает мониторинг</h2>${li(x.ask)}</div><div><h2>Что учесть</h2>${li(x.note)}${x.ex ? `<p class="acts">${btn(href('development/'), 'Разработка по ТЗ', 'sm')}${shown.some(y => y.x.asn) ? btn(href(base + 'dangerous-goods/'), 'Раздел про АСН', 'sm') : ''}</p>` : ''}</div></div></section>
<section class="sec alt"><div class="wrap"><h2>Инструкции для монтажа</h2><div class="kit big">${learn(x.learn)}</div></div></section>
${others(x.id)}${end()}`;
  };
  const asn = ({ x }) => {
    const a = c.specials.find(s => s.id === 'asn'); if (!a) return null;
    const D = cfg.links.docs + '99/';
    return `${crumbs([['Отрасли', base], [x.name]])}
<section class="hero-s ind-h"><div class="wrap split"><div><h1>${x.h1}</h1><p class="lead">${v(a.text)}</p><p class="rep"><b>${v(a.cert[0])}</b> ${v(a.cert[1])}</p><div class="acts"><a class="btn pri" href="${ask(a.product)}">Запросить КП</a>${ext(a.docs, 'Документация АСН', 'btn')}</div></div><div class="k2-s">${sceneDefs()}${scene('tanker', pic({ x, k: { modules: [] } }))}</div></div></section>
<section class="sec alt"><div class="wrap"><h2>Куда уходят данные</h2><p class="lead">Передача в «ЭРА-ГЛОНАСС» нужна по закону, а диспетчеру нужны ещё и датчики. Прибор умеет и то и другое.</p><div class="tw" tabindex="0" role="region" aria-label="Способы передачи данных"><table class="ct"><thead><tr><th scope="col">Способ</th><th scope="col">Точка доступа</th><th scope="col">Данные CAN</th><th scope="col">Когда выбирать</th></tr></thead><tbody>
<tr><th scope="row">Напрямую в вашу систему, мульти-APN</th><td>internet</td><td>Передаются</td><td>Рекомендуемый способ. Протокол EGTS, нужны свежие программные модули прибора</td></tr>
<tr><th scope="row">Через АО «ГЛОНАСС», по постановлению</th><td>era</td><td>Нет</td><td>Основные параметры для исполнения постановления</td></tr>
<tr><th scope="row">Через АО «ГЛОНАСС», коммерческая ретрансляция</th><td>internet</td><td>Передаются</td><td>Все параметры, имена начинаются с navitel_</td></tr></tbody></table></div><p class="note">Источник: ${ext(D + 'monitoring.html', 'документация АСН, «Передача данных в системы мониторинга»')}</p></div></section>
<section class="sec"><div class="wrap two tl"><div><h2>Что подключают</h2>${li(['Датчики уровня топлива по RS-485 и Bluetooth. Данные уходят по протоколу EGTS', 'CAN через внешний считыватель DTA по RS-485: настраивать его в приборе не нужно', 'CAN напрямую: интерфейс включают в конфигураторе или по SMS', 'Тревожную кнопку и громкую связь'])}<p class="note">Источники: ${ext(D + 'Introduction.html', 'описание АСН')}, ${ext(D + 'can.html', 'настройка CAN')}</p></div><div><h2>Кому нужна АСН</h2>${li(['Автобусам категорий М2 и М3', 'Машинам с опасными грузами', 'Технике лесного комплекса: данные уходят во ФГИС «Лесной комплекс» через «ЭРА-ГЛОНАСС»'])}<p class="note">Попадает ли ваша машина под требования, проверьте по тексту ПП РФ № 2216 и № 1378 или спросите нас.</p></div></div></section>
<section class="sec alt"><div class="wrap sh"><div><h2>Остальной парк</h2><p class="lead">Машинам без обязательной АСН подойдёт обычный терминал DTM с датчиками.</p></div><div class="acts">${btn(`${href('kit/')}${K.query(x.kit)}`, 'Подобрать комплект', 'pri')}</div></div></section>
${others(x.id)}${end()}`;
  };
  const shown = kits.filter(y => y.k.model && (!y.x.asn || c.specials.some(s => s.id === 'asn')));
  const seen = [...new Set(shown.map(y => pic(y).kind))];
  return [{ path: base, title: 'Мониторинг по отраслям: комплекты DuoTEC для техники', desc: 'Готовые комплекты для грузовиков, рефрижераторов, спецтехники, сельхозмашин, топливозаправщиков, прицепов и легковых парков: приборы, подключение, что видно в Monitor.', js: ['pages'], trail: [['Отрасли', base]],
    body: () => `<div class="wrap ph"><h1>Комплекты под вашу технику</h1><p class="lead">Выберите отрасль: внутри состав комплекта, схема подключения и то, что увидит диспетчер.</p></div>
<section class="sec tight"><div class="wrap ind-g"><ul class="ind-i">${shown.map(y => `<li><a href="${href(base + y.x.id + '/')}" data-v="${y.x.id}"><b>${y.x.name}</b><span>${y.x.short}</span><em>${v(y.x.asn ? 'БГ24-АСН-М2' : K.text(y.k))}</em>${icon('right')}</a></li>`).join('')}</ul>
<div class="k2-s ind-p" aria-hidden="true">${sceneDefs()}${shown.map((y, i) => `<div data-v="${y.x.id}"${i ? ' hidden' : ''}>${scene(pic(y).kind, { ...pic(y), id: i })}</div>`).join('')}</div></div></section>
<section class="sec alt"><div class="wrap sh"><div><h2>Вашей техники нет в списке?</h2><p class="lead">Отметьте в подборе, что нужно контролировать. Он покажет терминал и датчики и объяснит выбор.</p></div><div class="acts">${btn(href('kit/'), 'Подобрать комплект', 'pri')}${btn(href('payback/'), 'Посчитать окупаемость')}</div></div></section>${end()}` },
  ...shown.map(y => ({ path: `${base}${y.x.id}/`, title: `${y.x.name}: ${y.x.asn ? 'АСН по ПП РФ № 2216' : 'комплект мониторинга'} | DuoTEC`, desc: y.x.asn ? 'Сертифицированная аппаратура спутниковой навигации БГ24-АСН-М2 для автобусов, опасных грузов и лесной техники: передача в «ЭРА-ГЛОНАСС» и в вашу систему.' : `${y.x.short}. ${K.text(y.k)}: как подключить приборы и что видно в DuoTEC Monitor.`, js: ['pages'], trail: [['Отрасли', base], [y.x.name, `${base}${y.x.id}/`]], body: () => (y.x.asn ? asn : one)(y) }))];
};
