/* Панель менеджера, раздел «Цены»: таблица, формулы от РРЦ, изменение на процент, загрузка и выгрузка */
(() => {
const M = window.DTManager; if (!M) return;
const { S, $, $$, W, F, plural, rub, fmt, money, esc, msg, say, toast, put, changed, dirty, fields, act, lost } = M;
const short = { installer: 'Монтаж', partner: 'Партнёр' }, COL = [['base', 'РРЦ'], ['installer', 'Монтажная организация'], ['integrator', 'Интегратор'], ['dealer', 'Дилер'], ['partner', 'Партнёр / OEM']], own = t => 'price_' + t, FT = COL.slice(1);
const ROUND = [[100, 'до 1 ₽'], [1000, 'до 10 ₽'], [5000, 'до 50 ₽'], [10000, 'до 100 ₽']];
const ORDER = ['dtm:M', 'dtm:S', 'dtm:X', 'dta', 'special'], rank = c => (ORDER.indexOf(c) + 1 || 9) + c;
const catName = c => c === 'dta' ? 'Модули DTA' : c === 'special' ? 'Спецпроекты' : `DTM ${c.slice(4)} series`;
const cats = l => [...new Set(l.map(p => p.category))].sort((a, b) => rank(a) < rank(b) ? -1 : 1);
const rule = (c, t) => M.D.rules.find(r => r.category === c && r.tier === t);
// Как percentOf в server/prices.mjs
const calc = (base, r) => r && base ? Math.max(1, Math.round(base * (100 + r.percent) / 100 / r.round_to) * r.round_to) : null;
const signed = v => { const s = String(v).replace(/[\s%]/g, '').replace(',', '.').replace('−', '-'); if (!s) return null; return /^[+-]?\d{1,3}(\.\d{1,2})?$/.test(s) ? +s : NaN; };
const pctText = n => String(n).replace('-', '−').replace('.', ',');

/* ---------- таблица ---------- */
const grid = () => {
  const cellP = (p, [t, name]) => { const k = own(t), r = rule(p.category, t); return `<td class="r mg-pc" data-l="${short[t] || name}, ₽"><input data-rub name="${p.sku}:${k}" id="g-${p.sku}-${k}" inputmode="decimal" autocomplete="off" aria-label="${name}, ${esc(p.name)}" value="${fmt(p[k])}">${r ? `<button type="button" class="mg-fb" data-act="byrule" data-to="g-${p.sku}-${k}" title="Вернуть формулу: РРЦ ${pctText(r.percent)} %" aria-label="Вернуть формулу, ${name}, ${esc(p.name)}" hidden>↺</button>` : ''}</td>`; };
  const line = p => `<tr data-sku="${p.sku}"><th scope="row"><b>${esc(p.name)}</b><small>${p.sku}</small></th>${COL.map(c => cellP(p, c)).join('')}<td data-l="ID в 1С"><input name="${p.sku}:external_1c_id" id="g-${p.sku}-c" maxlength="60" autocomplete="off" aria-label="ID в 1С, ${esc(p.name)}" value="${esc(p.external_1c_id)}"></td><td class="mg-on" data-l="В продаже"><label><input type="checkbox" name="${p.sku}:active" id="g-${p.sku}-a" aria-label="В продаже, ${esc(p.name)}"${p.active ? ' checked' : ''}></label></td></tr>`;
  const on = M.D.products.filter(p => p.active), off = M.D.products.filter(p => !p.active), group = (c, l, x = '') => `<tbody${x} data-cat="${c}"><tr class="mg-g"><th colspan="8">${catName(c)}</th></tr>${l.filter(p => p.category === c).map(line).join('')}</tbody>`;
  return `<div class="tw"><table class="mg-t mg-pt"><thead><tr><th>Товар</th>${COL.map(([t, n]) => `<th class="r">${short[t] || n}, ₽</th>`).join('')}<th>ID в 1С</th><th>В продаже</th></tr></thead>${cats(on).map(c => group(c, on)).join('')}${cats(off).map(c => group(c, off, ' data-off')).join('')}</table></div>${off.length ? `<button class="btn sm mg-more" type="button" data-act="off"></button>` : ''}<div class="mg-save" hidden><p data-n></p><button class="btn pri sm" type="submit" id="g-save">Сохранить всё</button><button class="btn sm" type="button" data-act="undo">Отменить правки</button>${msg}</div>`;
};
let showOff = false;
const rowsOf = () => $$('.mg-grid tr[data-sku]').map(tr => {
  const f = fields(tr).filter(changed); return f.length && { sku: tr.dataset.sku, ...Object.fromEntries(f.map(x => [x.name.split(':')[1], x.type === 'checkbox' ? x.checked : 'rub' in x.dataset ? rub(x.value) : x.value.trim() || null])) };
}).filter(Boolean);
const liveGrid = el => {
  const w = $('.mg-save', el), flt = $('[data-cat-flt]').value, hi = [];
  $$('tbody', el).forEach(b => { b.hidden = !!flt && b.dataset.cat !== flt || 'off' in b.dataset && !showOff && !dirty(b); });
  const more = $('.mg-more', el), n = $$('tbody[data-off]', el).filter(b => !flt || b.dataset.cat === flt).flatMap(b => $$('tr[data-sku]', b)).length; if (more) { more.hidden = !n; more.textContent = showOff ? 'Скрыть снятые с продажи' : `Показать снятые с продажи: ${n}`; }
  for (const tr of $$('tr[data-sku]', el)) {
    const p = M.D.products.find(p => p.sku === tr.dataset.sku), base = rub($(`[name$=":price_base"]`, tr).value), eff = {};
    for (const i of fields(tr)) {
      i.closest('td').classList.toggle('mg-ch', changed(i)); if (!('rub' in i.dataset)) continue;
      const t = i.name.split(':price_')[1], v = rub(i.value), r = rule(p.category, t), c = Number.isNaN(base) ? null : calc(base, r);
      i.toggleAttribute('aria-invalid', Number.isNaN(v)); eff[t] = v ?? c;
      i.placeholder = c === null ? 'нет цены' : fmt(c); i.closest('td').classList.toggle('mg-fx', v === null && c !== null); i.title = v === null && c !== null ? `По формуле: РРЦ ${pctText(r.percent)} %` : '';
      const b = $('.mg-fb', i.closest('td')); if (b) b.hidden = v === null || !base;
    }
    const bad = eff.base > 0 && FT.some(([t]) => eff[t] > eff.base); tr.classList.toggle('mg-hi', bad); if (bad) hi.push(p.name);
  }
  const r = rowsOf(); w.hidden = !r.length; $('[data-n]', w).textContent = `Изменено: ${plural(r.length, 'товар', 'товара', 'товаров')}${hi.length ? `. Цена выше РРЦ: ${hi.join(', ')}` : ''}`;
};
F.products = f => {
  const bad = $$('input', f).find(x => 'rub' in x.dataset && Number.isNaN(rub(x.value)));
  if (bad) { bad.focus(); return say(f, `Проверьте цену: ${bad.getAttribute('aria-label')}. Нужно число больше нуля, не больше двух знаков после запятой.`, 'err'); }
  const ids = $$('[name$=":external_1c_id"]', f), two = ids.find((x, i) => x.value.trim() && ids.findIndex(y => y.value.trim() === x.value.trim()) !== i);
  if (two) { two.focus(); return say(f, `ID в 1С ${two.value.trim()} указан у двух товаров`, 'err'); }
  const rows = rowsOf(); act(f, async () => { const r = await S.api('POST', '/admin/prices', { rows }); return `Сохранено: ${plural(r.updated, 'товар', 'товара', 'товаров')}`; });
};
W.undo = () => { const f = $('.mg-grid'); f.innerHTML = ''; f._html = null; put(f, grid()); };
W.byrule = b => { const i = document.getElementById(b.dataset.to); i.value = ''; i.focus(); liveGrid($('.mg-grid')); };
W.off = () => { showOff = !showOff; liveGrid($('.mg-grid')); };
// Снять вписанные цены там, где есть формула: правки остаются в таблице, пока их не сохранят
W.unown = () => { let n = 0; for (const p of M.D.products) for (const [t] of FT) if (p[own(t)] !== null && rule(p.category, t)) { const i = document.getElementById(`g-${p.sku}-${own(t)}`); if (i.value) { i.value = ''; n++; } } openPane(''); liveGrid($('.mg-grid')); toast(`Очищено: ${plural(n, 'цена', 'цены', 'цен')}. Проверьте таблицу и сохраните.`); };

/* ---------- панели над таблицей: открыта одна ---------- */
const PANE = {}, openPane = k => { const el = $('.mg-pane'); el.dataset.k = k; el.hidden = !k; el._html = null; el.innerHTML = ''; $$('[data-act=pane]').forEach(b => b.setAttribute('aria-expanded', b.dataset.k === k)); if (k) { put(el, PANE[k].html()); PANE[k].open?.(el); } };
W.pane = b => { const k = b.dataset.k; if ($('.mg-pane').dataset.k === 'rules' && dirty($('.mg-pane'))) return say($('.mg-pane'), 'Сохраните или отмените формулы', 'err'); openPane($('.mg-pane').dataset.k === k ? '' : k); };
W.unpane = () => openPane('');

PANE.rules = {
  html() {
    const live = cats(M.D.products.filter(p => p.active)), hand = M.D.products.reduce((n, p) => n + FT.filter(([t]) => p[own(t)] !== null && rule(p.category, t)).length, 0);
    const inp = (c, t, n, v) => `<input name="${c}|${t}" id="r-${c}-${t}" inputmode="text" autocomplete="off" aria-label="${n}, ${c === 'all' ? 'все категории' : catName(c)}, % от РРЦ" value="${v}">`;
    return `<form data-form="rules" novalidate><h2>Формулы цен</h2><p>Сколько процентов прибавить к РРЦ. Например, −25 значит «на 25 % дешевле РРЦ». Пустое поле: формулы нет, цену вписывают вручную.</p>
<div class="tw"><table class="mg-t mg-rt"><thead><tr><th>Категория</th>${FT.map(([, n]) => `<th>${n}, %</th>`).join('')}<th>Округлять</th></tr></thead><tbody><tr class="mg-all"><th scope="row">Вписать всем сразу</th>${FT.map(([t, n]) => `<td data-l="${short[t] || n}, %">${inp('all', t, n, '').replace('name=', 'data-all name=')}</td>`).join('')}<td></td></tr>
${live.map(c => { const r0 = M.D.rules.find(r => r.category === c)?.round_to || 100; return `<tr data-cat="${c}"><th scope="row"><b>${catName(c)}</b><small data-ex></small></th>${FT.map(([t, n]) => { const r = rule(c, t); return `<td data-l="${short[t] || n}, %">${inp(c, t, n, r ? pctText(r.percent) : '')}<small data-r="${t}"></small></td>`; }).join('')}<td data-l="Округлять"><select name="${c}|round" aria-label="Округление, ${catName(c)}">${ROUND.map(([v, x]) => `<option value="${v}"${v === r0 ? ' selected' : ''}>${x}</option>`).join('')}</select></td></tr>`; }).join('')}</tbody></table></div>
${hand ? `<p class="mg-row"><span>Вписано вручную: ${plural(hand, 'цена', 'цены', 'цен')}. Формулы такие цены не меняют.</span><button class="btn txt sm" type="button" data-act="unown">Перевести на формулы</button></p>` : ''}<div class="mg-row"><button class="btn pri sm" type="submit" id="r-ok">Сохранить формулы</button><button class="btn txt sm" type="button" data-act="unpane">Закрыть без сохранения</button>${msg}</div></form>`;
  },
  live(el, e) {
    if (e?.matches('[data-all]')) { const t = e.name.split('|')[1]; $$(`tr[data-cat] [name$="|${t}"]`, el).forEach(i => { i.value = e.value; }); }
    for (const tr of $$('tr[data-cat]', el)) {
      const c = tr.dataset.cat, p = M.D.products.find(p => p.category === c && p.active && p.price_base), rt = +$('select', tr).value;
      $('[data-ex]', tr).textContent = p ? `${p.name}: ${money(p.price_base)}` : '';
      for (const [t] of FT) { const i = $(`[name$="|${t}"]`, tr), v = signed(i.value); i.toggleAttribute('aria-invalid', Number.isNaN(v) || v < -99 || v > 500); const s = $(`[data-r=${t}]`, tr); s.textContent = (p && v !== null && !Number.isNaN(v) ? money(calc(p.price_base, { percent: v, round_to: rt })) : '') + (v > 0 ? ' дороже РРЦ' : ''); s.classList.toggle('mg-hl', v > 0); }
    }
  },
};
F.rules = f => {
  const bad = $$('tr[data-cat] [aria-invalid]', f)[0]; if (bad) { bad.focus(); return say(f, 'Процент: число от −99 до 500', 'err'); }
  const shown = new Set($$('tr[data-cat]', f).map(tr => tr.dataset.cat)), rules = M.D.rules.filter(r => !shown.has(r.category)).map(({ category, tier, percent, round_to }) => ({ category, tier, percent, round_to }));
  for (const tr of $$('tr[data-cat]', f)) { const s = $('select', tr); for (const [t] of FT) { const v = signed($(`[name$="|${t}"]`, tr).value); if (v !== null) rules.push({ category: tr.dataset.cat, tier: t, percent: v, round_to: changed(s) ? +s.value : rule(tr.dataset.cat, t)?.round_to || +s.value }); } }
  act(f, async () => { await S.api('PUT', '/admin/rules', { rules }); return 'Формулы сохранены, цены пересчитаны'; });
};

const changes = l => `<div class="tw mg-ch-t"><table class="mg-t"><thead><tr><th>Товар</th><th>Цена</th><th class="r">Было</th><th class="r">Станет</th></tr></thead><tbody>${l.map((x, i) => `<tr><td>${l[i - 1]?.sku === x.sku ? '' : `<b>${esc(x.name)}</b><small>${esc(x.sku)}</small>`}</td><td>${esc(x.what)}</td><td class="r mut">${esc(x.from)}</td><td class="r"><b>${esc(x.to)}</b></td></tr>`).join('')}</tbody></table></div>`;
const pretty = c => ({ ...c, what: COL.find(([t]) => t === c.tier.replace('price_', ''))?.[1] || c.tier, from: c.from === null ? 'нет' : money(c.from), to: c.to === null ? 'нет' : money(c.to) });
const chips = (n, l) => `<div class="mg-chips">${l.map(([k, t]) => `<label><input type="checkbox" name="${n}" value="${k}"><span>${t}</span></label>`).join('')}</div>`;
PANE.bulk = {
  html: () => `<form data-form="bulk" novalidate><h2>Изменить цены на процент</h2><p>Меняются только вписанные цены. Те, что считает формула, пересчитаются сами вслед за РРЦ.</p><fieldset><legend>Что меняем</legend>${chips('cat', cats(M.D.products.filter(p => p.active)).map(c => [c, catName(c)]))}</fieldset><fieldset><legend>Какие столбцы</legend>${chips('tier', COL)}</fieldset>
<div class="mg-row mg-in"><div class="fld"><label for="b-p">На сколько процентов</label><input id="b-p" name="percent" autocomplete="off" placeholder="5 или −3"></div><div class="fld"><label for="b-r">Округлить</label><select id="b-r" name="round">${ROUND.map(([v, x]) => `<option value="${v}">${x}</option>`).join('')}</select></div><button class="btn sm" type="submit">Показать, что изменится</button><button class="btn txt sm" type="button" data-act="unpane">Закрыть</button></div>${msg}<div class="mg-pv" aria-live="polite"></div></form>`,
  live(el, e) { if (e) $('.mg-pv', el).innerHTML = ''; },
};
const bulkBody = f => { const get = n => $$(`[name=${n}]:checked`, f).map(x => x.value); return { categories: get('cat'), tiers: get('tier'), percent: signed(f.elements.percent.value), round_to: +f.elements.round.value }; };
const quiet = async (f, wait, fn) => { say(f, wait, 'wait'); try { await fn(); say(f, ''); } catch (e) { if (!lost(e)) say(f, e.message, 'err'); } };
F.bulk = f => {
  const b = bulkBody(f), err = !b.categories.length ? 'Выберите, что меняем' : !b.tiers.length ? 'Выберите столбцы' : !b.percent || b.percent < -99 || b.percent > 500 ? 'Процент: число от −99 до 500, не ноль' : dirty($('.mg-grid')) ? 'Сначала сохраните или отмените правки в таблице' : '';
  if (err) return say(f, err, 'err');
  quiet(f, 'Считаем…', async () => { const { changes: l } = await S.api('POST', '/admin/prices/bulk', { ...b, dry: true }), n = new Set(l.map(x => x.sku)).size; $('.mg-pv', f).innerHTML = l.length ? `<h3>Изменится: ${plural(l.length, 'цена', 'цены', 'цен')} у ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'товара' : 'товаров'}</h3>${changes(l.map(pretty))}<button class="btn pri sm" type="button" data-act="bulkgo">Применить</button>` : '<p>Менять нечего: в этих столбцах нет вписанных цен.</p>'; $('[data-act=bulkgo]', f)?.scrollIntoView({ block: 'nearest' }); });
};
W.bulkgo = b => { const f = b.closest('form'); act(f, async () => { const { changes: l } = await S.api('POST', '/admin/prices/bulk', { ...bulkBody(f), dry: false }); openPane(''); return `Изменено: ${plural(l.length, 'цена', 'цены', 'цен')}`; }); };

/* ---------- CSV для русского Excel: BOM, «;», запятая в дробях. Ячейку, похожую на формулу, закрывает апостроф ---------- */
const KEYS = ['sku', 'name', 'external_1c_id', ...COL.map(([t]) => own(t)), 'active'], HEADS = ['SKU', 'Наименование', 'ID в 1С', ...COL.map(([, n]) => n), 'В продаже'];
const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
W.export = () => { M.dl(new Blob(['\ufeff' + [HEADS, ...M.D.products.map(p => KEYS.map(k => k === 'active' ? p.active ? 'да' : 'нет' : /^price/.test(k) ? fmt(p[k]).replace(/\s/g, '') : p[k]))].map(r => r.map(cell).join(';')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), `duotec-prices-${new Date().toLocaleDateString('sv')}.csv`); toast(rowsOf().length ? 'Файл скачан. Несохранённые правки в него не вошли.' : 'Файл скачан. Цены по формуле в нём пустые.'); };
const parse = t => {
  const d = t.includes('\t') ? '\t' : ';', out = [[]]; let s = '', q = false; t = t.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c !== '"') s += c; else if (t[i + 1] === '"') { s += c; i++; } else q = false; }
    else if (c === '"' && !s) q = true; else if (c === d || c === '\n') { out.at(-1).push(s.trim()); s = ''; if (c === '\n') out.push([]); } else s += c;
  }
  out.at(-1).push(s.trim()); return out.filter(r => r.some(Boolean));
};
const HEAD = { sku: /^(sku|артикул)/, external_1c_id: /^(id(в)?1с|id1c|external|код|guid)/, price_base: /^(ррц|базов|base|pricebase)/, price_installer: /^(монтаж|install|priceinstall)/, price_integrator: /^(интегр|integr|priceintegr)/, price_dealer: /^(дилер|dealer|pricedealer)/, price_partner: /^(партн|partner|pricepartner|oem)/, active: /^(впродаже|активен|active)/ };
// Разбор на месте: читаем числа и «да/нет», сами изменения цен считает сервер (dry)
const plan = t => {
  const rows = parse(t), out = { rows: [], other: [], bad: [] }; if (!rows.length) return out;
  const h = rows[0].map(c => { const n = c.toLowerCase().replace(/[^a-zа-яё0-9]/g, ''); return KEYS.find(k => HEAD[k]?.test(n)); }), named = h.includes('sku'), cols = named ? h : KEYS, seen = new Set(); if (named) rows.shift();
  if (rows.length && cols.filter((k, i) => k && k !== 'name' && rows.some(r => i < r.length)).length < 2) { out.bad.push('Не нашли столбцы с ценами. Скопируйте таблицу вместе с заголовками.'); return out; }
  for (const r of rows) {
    const get = k => { const i = cols.indexOf(k); return i < 0 ? '' : (r[i] || '').replace(/^'(?=[=+\-@])/, ''); }, p = M.D.products.find(p => p.sku.toLowerCase() === get('sku').toLowerCase()), x = { sku: p?.sku || get('sku') };
    if (seen.has(x.sku)) { out.bad.push(`${x.sku}: строка повторяется, берём первую`); continue; } seen.add(x.sku);
    for (const [k, n] of COL) { const v = rub(get(own(k))); if (Number.isNaN(v)) out.bad.push(`${x.sku}, ${n}: «${get(own(k))}» не похоже на цену, пропускаем`); else if (v !== null) x[own(k)] = v; }
    // Excel срезает ведущие нули в коде: это не новое значение
    const was = p?.external_1c_id || '', id = get('external_1c_id'), a = get('active').toLowerCase(), on = /^(да|1|true|yes|\+)$/.test(a) ? true : /^(нет|0|false|no|-)$/.test(a) ? false : null, diff = (what, from, to) => p && out.other.push({ sku: p.sku, name: p.name, what, from, to });
    if (id && id !== was && id !== was.replace(/^0+/, '')) { x.external_1c_id = id; diff('ID в 1С', was || 'нет', id); }
    if (a && on === null) out.bad.push(`${x.sku}, в продаже: «${get('active')}» не «да» и не «нет», пропускаем`); else if (p && on !== null && on !== !!p.active) { x.active = on; diff('В продаже', p.active ? 'да' : 'нет', on ? 'да' : 'нет'); }
    if (x.sku) out.rows.push(x);
  }
  return out;
};
let pvT, pvN = 0;
const preview = () => {
  const el = $('.mg-pane .mg-pv'), t = $('.mg-pane textarea').value, n = ++pvN; clearTimeout(pvT); if (!t.trim()) { el.innerHTML = ''; return; }
  pvT = setTimeout(async () => {
    const p = plan(t); let r = { changes: [], unknown: [] };
    if (p.rows.length) try { r = await S.api('POST', '/admin/prices', { rows: p.rows, dry: true }); } catch (e) { if (n !== pvN || lost(e)) return; el.innerHTML = `<p class="fe">${esc(e.message)}</p>`; return; }
    if (n !== pvN || !el.isConnected) return;
    const prices = r.changes.filter(c => COL.some(([k]) => k === c.tier || own(k) === c.tier)).map(pretty), l = [...prices, ...p.other].sort((a, b) => a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0), k = new Set(l.map(x => x.sku)).size;
    el.innerHTML = `<h3>${k ? `Изменится: ${plural(k, 'товар', 'товара', 'товаров')}` : 'Менять нечего'}</h3>${r.unknown?.length ? `<p class="mg-hl">Таких SKU нет на сайте, пропустим: ${esc(r.unknown.slice(0, 30).join(', '))}${r.unknown.length > 30 ? ` и ещё ${r.unknown.length - 30}` : ''}</p>` : ''}${p.bad.length ? `<ul class="mg-hl">${p.bad.slice(0, 30).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${k ? `${changes(l)}<div class="mg-row" data-box><button class="btn pri sm" type="button" data-act="csvgo">Применить</button>${msg}</div>` : ''}`;
  }, 250);
};
PANE.csv = {
  html: () => `<h2>Загрузить цены</h2><p>Скопируйте строки в Excel вместе с заголовками и вставьте сюда или выберите файл CSV. Сначала покажем, что изменится.</p><p class="note">Столбцы: ${HEADS.join(', ')}. Лишние не мешают, порядок любой. Без заголовков считаем, что порядок такой же. Пустая ячейка ничего не меняет.</p>
<textarea rows="5" name="csv" aria-label="Строки из Excel" spellcheck="false" placeholder="SKU  РРЦ  Дилер"></textarea><div class="mg-row"><label class="btn sm mg-file"><input type="file" accept=".csv,.txt,text/csv"><span>Выбрать CSV</span></label><button class="btn txt sm" type="button" data-act="unpane">Закрыть</button></div><div class="mg-pv" aria-live="polite"></div>`,
  open(el) {
    const t = $('textarea', el), f = $('[type=file]', el); t.oninput = preview; t.focus({ preventScroll: true });
    const file = async x => { if (!x) return; if (x.size > 2 << 20 || /\.xlsx?$/i.test(x.name)) { $('.mg-pv', el).innerHTML = '<p class="fe">Нужен файл CSV до 2 МБ. Таблицу xlsx откройте в Excel и вставьте строки сюда.</p>'; return; } const b = await x.arrayBuffer(), u = new Uint8Array(b); let s; if (u[0] === 255 && u[1] === 254) s = new TextDecoder('utf-16le').decode(b); else try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { s = new TextDecoder('windows-1251').decode(b); } t.value = s; preview(); };
    f.onchange = () => { file(f.files[0]); f.value = ''; }; el.ondrop = e => { if ($('.mg-pane').dataset.k === 'csv') file(e.dataTransfer.files[0]); };
  },
};
W.csvgo = b => act(b.closest('[data-box]'), async () => { const r = await S.api('POST', '/admin/prices', { rows: plan($('.mg-pane textarea').value).rows, dry: false }); openPane(''); return `Обновлено: ${plural(r.updated, 'товар', 'товара', 'товаров')}`; });

M.X.products = {
  shell: () => `<section data-sec="products" aria-label="Цены"><div class="mg-tools"><select data-cat-flt aria-label="Категория"></select>${[['rules', 'Формулы'], ['bulk', 'Изменить на %'], ['csv', 'Загрузить']].map(([k, t]) => `<button class="btn sm" type="button" data-act="pane" data-k="${k}" aria-expanded="false">${t}</button>`).join('')}<button class="btn sm" type="button" data-act="export">Скачать CSV</button><p class="note mg-lg"><i><span class="mg-fx">2 250</span> считает формула</i> <i><span>2 250</span> вписана вручную</i></p></div><div class="mg-pane" data-k="" hidden></div><form class="mg-grid" data-form="products" novalidate></form></section>`,
  draw(saved) {
    const s = $('[data-cat-flt]'), v = s.value; s.innerHTML = '<option value="">Все категории</option>' + cats(M.D.products).map(c => `<option value="${c}">${catName(c)}</option>`).join(''); s.value = v;
    put($('.mg-grid'), grid(), saved); if ($('.mg-pane').dataset.k === 'rules') put($('.mg-pane'), PANE.rules.html(), saved);
  },
  live(el, e) { if (el.matches('.mg-grid')) liveGrid(el); else if (el.matches('.mg-pane')) PANE[el.dataset.k]?.live?.(el, e); },
  dirty: () => dirty($('.mg-grid')) || $('.mg-pane').dataset.k === 'rules' && dirty($('.mg-pane')),
};
M.root.addEventListener('input', e => {
  if (e.target.matches('[data-cat-flt]')) return liveGrid($('.mg-grid'));
  const el = e.target.closest('.mg-grid,.mg-pane'); if (!el) return; M.X.products.live(el, e.target); say(e.target.closest('form') || el, '');
});
})();
