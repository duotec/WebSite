/* Панель, раздел «Согласование» и история правок. M.historyOf(карточка, строка?) открывает историю сбоку из любого раздела.
   Данные: GET /admin/history, GET /admin/proposals. Названия строк и значения берёт у таблицы, M.X.table */
(() => {
const M = window.DTManager, G = window.DTGrid; if (!M || !G) return;
const { S, $, $$, W, X, plural, when, esc, msg, say, toast, put, act, lost } = M;
const can = M.can ??= p => !!M.D?.me?.can?.includes(p);
const KIND = { create: 'Новая карточка', edit: 'Правка', import: 'Из Excel', restore: 'Возврат прежнего', proposal: 'Принятое предложение' }, STATE = { open: ['new', 'Ждёт решения'], accepted: ['ok', 'Принято'], rejected: ['off', 'Отклонено'], withdrawn: ['off', 'Отозвано'] };
const dot = ([c, t]) => `<span class="mg-st ${c}">${t}</span>`, who = b => esc(b?.name || b?.email || 'Сервер');

/* ---------- окно сбоку ---------- */
let sid = 0;
M.side = (title, html, sub = '') => {
  const d = document.createElement('dialog'), id = `mt-s${++sid}`; d.className = 'mt-side'; d.setAttribute('aria-labelledby', id);
  d.innerHTML = `<header><div><h2 id="${id}" tabindex="-1" autofocus>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div><button class="ib" type="button" data-close aria-label="Закрыть"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="mt-sb">${html}</div>`;
  let out; d.addEventListener('pointerdown', e => { out = e.target === d; }); d.addEventListener('click', e => { if (e.target.closest('[data-close]') || e.target === d && out) d.close(); }); d.addEventListener('close', () => d.remove());
  M.root.append(d); d.showModal(); return d;
};
const body = d => $('.mt-sb', d);

/* ---------- было и стало ---------- */
M.diff = (from, to) => {
  const cut = (t, end) => t.length < 140 ? t : end ? '… ' + t.slice(-80) : t.slice(0, 80) + ' …', [a0, x, y, b0] = G.split(from, to), a = cut(a0, true), b = cut(b0), side = (tag, word, v, m) => `<${tag}><span class="vh">${word}: </span>${v ? `${esc(a)}${m ? `<mark>${esc(m)}</mark>` : ''}${esc(b)}` : '<i>пусто</i>'}</${tag}>`;
  return `<span class="mt-df">${side('del', 'было', from, x)}<span aria-hidden="true">→</span>${side('ins', 'стало', to, y)}</span>`;
};
// Длинное описание: общий текст вокруг правки сворачиваем. Спецпроект раскладываем по полям
const thumbs = l => (l || []).map(p => `<img src="${esc(M.photo(p))}" alt="${esc(p.alt || 'Фото')}" title="${esc(p.alt || '')}" loading="lazy">`).join('');
const shots = c => { const a = c.from || [], b = c.to || [], ids = l => l.map(p => p.id), add = b.filter(p => !ids(a).includes(p.id)).length, del = a.filter(p => !ids(b).includes(p.id)).length, main = a[0]?.id !== b[0]?.id && b[0] && a[0]; return `<div class="mt-ph2"><div><small>Было</small>${thumbs(a) || '<i>пусто</i>'}</div><div><small>Стало</small>${thumbs(b) || '<i>пусто</i>'}</div><p class="note">${[add ? `добавлено: ${add}` : '', del ? `убрано: ${del}` : '', main ? 'другое главное фото' : '', !add && !del && !main ? 'порядок или подписи' : ''].filter(Boolean).join(', ')}</p></div>`; };
const spread = l => (l || []).flatMap(c => c.field !== 'special' || !(c.from || c.to) ? [c] : [...new Set([...Object.keys(c.from || {}), ...Object.keys(c.to || {})])].filter(k => JSON.stringify(c.from?.[k]) !== JSON.stringify(c.to?.[k])).map(k => ({ field: k === 'name' ? 'full' : k, from: c.from?.[k] ?? '', to: c.to?.[k] ?? '', stale: c.stale })));
const line = (id, c, x = '') => c.field === 'photos' ? `<li><b>Фото</b>${shots(c)}${x}</li>` : `<li><b>${esc(X.table.label(id, c))}</b>${M.diff(X.table.text(id, c, c.from), X.table.text(id, c, c.to))}${x}</li>`;
// Текст ошибки вместе с тем, что именно не сошлось
const why = e => { const l = e.data?.conflicts || e.data?.errors || []; return [e.message, ...l.slice(0, 5).map(c => `${c.name || X.table.nameOf(c.id)}, ${X.table.label(c.id, c)}: ${c.text || `сейчас «${X.table.text(c.id, c, c.theirs) || 'пусто'}»${c.by ? `, ${c.by.name || c.by}` : ''}`}`), ...(l.length > 5 ? [`и ещё ${l.length - 5}`] : [])].join('. ').replaceAll('..', '.'); };
const run = async f => { try { return await f(); } catch (e) { if (e.status !== 401) e.message = why(e); throw e; } };

/* ---------- история карточки или одной ячейки ---------- */
const entry = (r, row, whole) => {
  const l = row === undefined ? spread(r.changes) : r.changes.filter(c => X.table.rowOf(c) === row), undo = can('cards.edit') && r.kind !== 'create' && r.changes.length && row === undefined;
  return `<li class="mt-e" data-box><p class="mt-eh"><b>${who(r.by)}</b><span>${row === undefined ? KIND[r.kind] || '' : ''}</span><time>${when(r.at)}</time></p>${whole ? `<p><a href="#table/${r.card}">${esc(r.name)}</a></p>` : ''}${r.note ? `<p class="mt-nt">${esc(r.note)}</p>` : ''}${l.length ? `<ul class="mt-cl">${l.slice(0, 6).map(c => line(r.card, c)).join('')}</ul>${l.length > 6 ? `<details data-fold="h${r.id}"><summary>Ещё ${l.length - 6}</summary><ul class="mt-cl">${l.slice(6).map(c => line(r.card, c)).join('')}</ul></details>` : ''}` : ''}
${row !== undefined && l[0] && X.table.editable(r.card, row) ? `<button class="btn txt sm" type="button" data-act="hback" data-id="${r.card}" data-row="${row}" data-v="${esc(X.table.raw(l[0].from))}">Вернуть «${esc(X.table.text(r.card, l[0], l[0].from)) || 'пусто'}»</button>` : ''}${undo ? `<button class="btn txt sm" type="button" data-act="hundo" data-id="${r.id}">Вернуть, как было до этой правки</button>` : ''}${msg}</li>`;
};
M.historyOf = async (id, row) => {
  if (row !== undefined) row = String(row); await X.table.data();
  const d = M.side(row === undefined ? 'История модели' : esc(X.table.label(id, { row })), '<p class="mut">Загружаем…</p>', esc(X.table.nameOf(id))), all = []; let done = false;
  const more = async () => {
    const start = all.length; let found = 0;
    // для одной ячейки листаем, пока не найдём хоть что-то
    do { const { rows } = await S.api('GET', `/admin/history?card=${encodeURIComponent(id)}&limit=50${all.length ? `&before=${all.at(-1).id}` : ''}`); all.push(...rows); done = rows.length < 50; found = all.slice(start).filter(r => row === undefined || r.changes.some(c => X.table.rowOf(c) === row)).length; } while (!done && !found);
    const l = row === undefined ? all : all.filter(r => r.changes.some(c => X.table.rowOf(c) === row));
    body(d).innerHTML = (l.length ? `<ol class="mt-el">${l.map(r => entry(r, row)).join('')}</ol>` : `<p class="mg-none">${row === undefined ? 'Модель ещё не меняли.' : 'Это значение ещё не меняли.'}</p>`) + (done ? '' : '<button class="btn sm" type="button" data-more>Показать ещё</button>');
  };
  const go = async () => { try { await more(); } catch (e) { if (!lostSoft(e)) body(d).innerHTML = `<p class="fe">${esc(e.message)}</p>`; else d.close(); } };
  d.addEventListener('click', e => { if (e.target.closest('[data-more]')) go(); }); d.reload = () => { all.length = 0; return go(); };
  await go(); return d;
};
const lostSoft = e => e.status === 401 && lost(e);   // 403: прав нет, но из панели не выгоняем
W.hback = b => { const { id, row, v } = b.dataset; b.closest('dialog')?.close(); X.table.put([[G.key(id, row), v]]); X.table.go(id, row); toast('Значение вернули в черновик. Осталось сохранить.'); };
W.hundo = b => {
  const box = b.closest('[data-box]'), force = b.dataset.force;
  act(box, async () => {
    try { await run(() => S.api('POST', `/admin/history/${b.dataset.id}/undo`, force ? { force: true } : {})); } catch (e) { if (e.status === 409 && !force) { b.dataset.force = 1; b.textContent = 'Всё равно вернуть'; } throw e; }
    const d = b.closest('dialog'); if (d) setTimeout(d.reload); return 'Вернули прежние значения';
  });
};

/* ---------- согласование ---------- */
let tab = 'open', list = null, feed = [], end = false, err = '', seq = 0;
const at = () => location.hash.split('/')[0] === '#review', mine = p => p.by?.email === M.D.me?.email;
const TABS = () => [['open', can('cards.edit') ? 'Ждут решения' : 'Мои предложения'], ...(can('cards.edit') || can('cards.propose') ? [['done', 'Решённые']] : []), ['log', 'Вся история']];
const item = (p, x, i, pick) => {
  const name = x.id ? `<a href="#table/${x.id}">${esc(x.name)}</a>` : esc(x.name), id = `it-${p.id}-${i}`, n = x.create?.values?.filter(v => G.clean(v)).length;
  return `<section class="mr-i">${pick ? `<label class="mr-c"><input type="checkbox" name="it:${p.id}:${i}" id="${id}" value="${i}" checked><b>${esc(x.name)}</b></label>` : `<b>${name}</b>`}${x.create ? `<span class="mut">новая карточка, ${esc(x.create.sku || 'SKU по названию')}${n ? `, заполнено ${plural(n, 'значение', 'значения', 'значений')}` : ''}</span>` : ''}
${x.create ? `${x.create.photos?.length ? `<div class="mt-ph2"><div>${thumbs(x.create.photos)}</div></div>` : ''}${x.create.short ? `<p>${esc(x.create.short)}</p>` : ''}${x.create.about ? `<details data-fold="ab${p.id}-${i}"><summary>Показать описание</summary><p class="mr-ab">${esc(x.create.about)}</p></details>` : ''}${x.create.special ? `<ul class="mt-cl">${spread([{ field: 'special', from: null, to: x.create.special }]).filter(c => c.to?.length).map(c => line(null, c)).join('')}</ul>` : ''}` : ''}${x.create?.values ? `<details data-fold="cr${p.id}-${i}"><summary>Показать характеристики</summary><dl class="mr-dl">${x.create.values.map((v, r) => G.clean(v) ? `<div><dt>${esc(X.table.rowName(x.create.kind, r))}</dt><dd>${esc(v)}</dd></div>` : '').join('')}</dl></details>` : ''}
${x.changes?.length ? `<ul class="mt-cl">${spread(x.changes).map(c => line(x.id, c, c.stale && p.state === 'open' ? `<p class="mr-s">После предложения значение изменили. Сейчас: ${esc(X.table.now(x.id, c)) || 'пусто'}</p>` : '')).join('')}</ul>` : ''}</section>`;
};
const cardOf = p => {
  const own = mine(p), judge = p.state === 'open' && can('cards.edit'), pick = judge && p.items.length > 1, n = p.items.reduce((a, x) => a + (x.changes?.length || 0), 0);
  return `<article class="mr-p" data-box data-id="${p.id}"><header><h3>${own ? 'Ваше предложение' : who(p.by)}</h3>${dot(STATE[p.state] || STATE.open)}<span class="mut">${n ? plural(n, 'значение', 'значения', 'значений') + (p.items.length > 1 ? ` в ${plural(p.items.length, 'модели', 'моделях', 'моделях')}` : '') : ''}</span><time>${when(p.at)}</time></header>${p.note ? `<p class="mg-com">${esc(p.note)}</p>` : ''}
${p.items.map((x, i) => item(p, x, i, pick)).join('')}
${p.state !== 'open' && (p.answer || p.decided_by) ? `<p class="mr-a"><b>${who(p.decided_by)}</b> <time>${p.decided_at ? when(p.decided_at) : ''}</time>${p.answer ? `<br>${esc(p.answer)}` : ''}</p>` : ''}
${judge ? `<div class="fld"><label for="an-${p.id}">Ответ автору</label><textarea id="an-${p.id}" name="ans:${p.id}" rows="2" maxlength="1000" placeholder="При отказе напишите, что исправить"></textarea></div><div class="mg-row"><button class="btn pri sm" type="button" data-act="rok" id="ro-${p.id}">Принять</button><button class="btn sm" type="button" data-act="rno" id="rn-${p.id}">Отклонить</button></div>` : ''}
${own && p.state === 'open' ? `<div class="mg-row"><button class="btn sm" type="button" data-act="redit" id="re-${p.id}">Изменить</button><button class="btn txt sm" type="button" data-act="rback" id="rb-${p.id}">Отозвать</button></div>` : ''}${msg}</article>`;
};
const paint = () => {
  put($('.mr-t'), TABS().map(([k, t]) => `<button type="button" data-act="rtab" data-k="${k}" id="rt-${k}" aria-pressed="${k === tab}">${t}${k === 'open' && M.D.proposals ? ` (${M.D.proposals})` : ''}</button>`).join(''));
  const l = tab === 'open' ? list?.filter(p => p.state === 'open') : list?.filter(p => p.state !== 'open');
  put($('.mr-l'), err ? `<p class="fe">${esc(err)}</p>` : tab === 'log' ? (feed.length ? `<ol class="mt-el">${feed.map(r => entry(r, undefined, true)).join('')}</ol>${end ? '' : '<button class="btn sm" type="button" data-act="rmore" id="r-more">Показать ещё</button>'}` : `<p class="mg-none">${seq ? 'Правок ещё не было.' : 'Загружаем…'}</p>`)
    : !l ? '<p class="mg-none">Загружаем…</p>' : l.map(cardOf).join('') || `<p class="mg-none">${tab === 'done' ? 'Решённых предложений пока нет.' : can('cards.edit') ? 'Всё разобрали. Новые предложения авторов появятся здесь.' : 'Измените значения в разделе <a href="#table">Характеристики</a> и отправьте их: предложение появится здесь.'}</p>`);
  $$('.mr-p').forEach(count);
};
const load = async more => {
  const n = ++seq; await X.table.data();
  try {
    if (tab === 'log') { const { rows } = await S.api('GET', `/admin/history?limit=30${more ? `&before=${feed.at(-1).id}` : ''}`); if (n !== seq) return; feed = more ? [...feed, ...rows] : rows; end = rows.length < 30; }
    else { const r = await S.api('GET', `/admin/proposals?state=${tab === 'open' ? 'open' : 'all'}`); if (n !== seq) return; list = r.proposals; }
    err = '';
  } catch (e) { if (n !== seq || lostSoft(e)) return; err = e.message; }
  if (at()) paint();
};
W.rtab = b => { tab = b.dataset.k; list = null; feed = []; err = ''; paint(); load(); };
W.rmore = () => load(true);
const decide = (b, path, sent, done) => { const box = b.closest('[data-box]'); act(box, () => run(() => S.api('POST', `/admin/proposals/${box.dataset.id}/${path}`, sent)), done); };
const answer = b => $('textarea', b.closest('[data-box]')).value.trim();
W.rok = b => {
  const box = b.closest('[data-box]'), c = $$('[type=checkbox]', box), on = c.filter(x => x.checked).map(x => +x.value); if (c.length && !on.length) return say(box, 'Отметьте модели, которые принимаете', 'err');
  decide(b, 'accept', { ...(answer(b) ? { answer: answer(b) } : {}), ...(on.length < c.length ? { only: on } : {}) }, on.length < c.length ? 'Выбранное принято, карточки обновлены' : 'Принято, карточки обновлены');
};
W.rno = b => { const a = answer(b); if (!a) { $('textarea', b.closest('[data-box]')).focus(); return say(b.closest('[data-box]'), 'Напишите автору, что исправить', 'err'); } decide(b, 'reject', { answer: a }, 'Отклонено, автор получит письмо'); };
W.rback = b => decide(b, 'withdraw', {}, 'Предложение отозвано');
// Правка своего предложения: значения возвращаются в черновик таблицы, фото, тексты и новая карточка в форму карточки
W.redit = b => {
  const box = b.closest('[data-box]'), p = list.find(x => String(x.id) === box.dataset.id);
  act(box, async () => {
    await run(() => S.api('POST', `/admin/proposals/${p.id}/withdraw`, {})); const cells = []; let to = '#table';
    for (const x of p.items) {
      if (x.create) { await X.cards.fill(null, { ...x.create, cells: x.create.values || {} }); to = '#cards/new'; continue; }
      const own = x.changes.some(c => ['short', 'about', 'photos', 'special', 'sort'].includes(c.field)), v = { cells: {} };
      for (const c of x.changes) if (!own || ['status', 'replacement'].includes(c.field)) cells.push([G.key(x.id, X.table.rowOf(c)), X.table.raw(c.to)]); else if (/^\d+$/.test(X.table.rowOf(c))) v.cells[X.table.rowOf(c)] = c.to; else v[c.field] = c.to;
      if (own) { await X.cards.fill(x.id, v); to = `#cards/${x.id}`; }
    }
    X.table.put(cells); location.hash = to; return 'Предложение снова в черновике. Исправьте и отправьте ещё раз.';
  });
};
const count = box => { const l = $$('[type=checkbox]', box), n = l.filter(x => x.checked).length, b = $('[data-act=rok]', box); if (b) b.textContent = n < l.length ? `Принять выбранные (${n})` : 'Принять'; };
M.root.addEventListener('input', e => { if (e.target.closest('.mr-c')) count(e.target.closest('.mr-p')); });
const open = () => { if (at() && M.D) { paint(); load(); } };
addEventListener('hashchange', open);
X.review = { shell: () => '<section class="mr" data-sec="review" aria-label="Согласование" hidden><div class="seg wrapx mr-t" role="group" aria-label="Показать"></div><div class="mr-l"></div></section>', draw: open, dirty: () => $$('.mr textarea').some(t => t.value.trim()) };
})();
