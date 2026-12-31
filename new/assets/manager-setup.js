/* Панель менеджера, разделы «Доступ», «Интеграции» и «Журнал». Данные приходят при открытии раздела: /admin/staff, /admin/integrations, /admin/journal */
(() => {
const M = window.DTManager; if (!M) return;
const { S, $, $$, X, W, F, put, esc, when, msg, say, act, toast, lost, changed, dirty } = M;
const fresh = e => { if (!lost(e)) return `<p class="mg-hl">${esc(e.message)}</p><button class="btn sm" type="button" data-act="reload">Повторить</button>`; return ''; };
const wait = '<p class="mg-none">Загружаем…</p>';

/* ---------- доступ ---------- */
const ROLES = {
  author: ['Автор', 'Предлагает правки карточек и характеристик. На сайт они попадут после согласования.'],
  editor: ['Редактор', 'Правит карточки, фото и характеристики, согласует предложения, ведёт объявления, публикует сайт.'],
  manager: ['Менеджер', 'Проверяет компании, ведёт заказы, счета, цены и объявления. Карточки видит и может предложить правку.'],
  admin: ['Администратор', 'Может всё, а ещё открывает доступ сотрудникам и подключает сервисы.'],
};
let people = null, staffErr = '';
const roleSel = (id, v, off) => `<select id="${id}" name="role"${off ? ' disabled' : ''}>${Object.entries(ROLES).map(([k, [t]]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
const drawStaff = saved => {
  if (!$('.mg-staff')) return;
  const me = M.D.me.email, person = (p, i) => {
    const id = `sf-${i}`, own = p.email === me, env = p.source === 'env', off = own || env;
    return `<li class="${p.active ? '' : 'off'}"><form data-form="staff" data-email="${esc(p.email)}" novalidate><div class="ms-w"><b>${esc(p.name || p.email)}</b><span class="mut">${esc(p.email)}</span><small>${p.active ? p.last_at ? `Последний вход ${when(p.last_at)}` : 'Входа ещё не было' : 'Доступ закрыт'}${own ? ', это вы' : env ? ', задан на сервере' : ''}</small></div>
<div class="fld"><label class="vh" for="${id}">Роль: ${esc(p.email)}</label>${roleSel(id, p.role, off)}</div><div class="mg-row">${off ? '' : `<button class="btn sm" type="submit" data-save hidden>Сохранить</button><button class="btn txt sm" type="button" data-act="staffon" data-email="${esc(p.email)}">${p.active ? 'Закрыть доступ' : 'Вернуть доступ'}</button>`}${msg}</div></form></li>`;
  };
  put($('.mg-staff'), staffErr || !people ? staffErr || wait : `<form class="mg-b ms-n" data-form="staffnew" novalidate><h3>Открыть доступ сотруднику</h3><div class="mg-3"><div class="fld"><label for="sn-n">Имя</label><input id="sn-n" name="new-name" maxlength="100" autocomplete="off"></div><div class="fld"><label for="sn-e">Рабочая почта</label><input id="sn-e" name="new-email" type="email" maxlength="200" autocomplete="off"></div><div class="fld"><label for="sn-r">Роль</label>${roleSel('sn-r', 'author').replace('name="role"', 'name="new-role"')}</div></div><p class="note" data-role>${ROLES.author[1]}</p><div class="mg-row"><button class="btn pri sm" type="submit">Открыть доступ</button>${msg}</div><p class="note">Сотрудник получит письмо со ссылкой. Пароля нет: при входе приходит код на почту.</p></form>
<ul class="ms-l">${people.map(person).join('')}</ul>
<details class="ms-r" data-fold="roles"><summary>Что может каждая роль</summary><dl class="mg-dl">${Object.values(ROLES).map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl></details>`, saved);
};
const putStaff = (email, b) => S.api('PUT', `/admin/staff/${encodeURIComponent(email)}`, b).then(r => { people = r.staff; });
F.staff = f => { const p = people.find(x => x.email === f.dataset.email), role = f.elements.role.value; act(f, () => putStaff(p.email, { name: p.name, role, active: p.active }), `${p.name || p.email}: ${ROLES[role][0].toLowerCase()}`); };
W.staffon = b => { const p = people.find(x => x.email === b.dataset.email); act(b.closest('form'), () => putStaff(p.email, { name: p.name, role: p.role, active: !p.active }), p.active ? 'Доступ закрыт, сотрудник вышел из панели' : 'Доступ открыт'); };
F.staffnew = f => {
  const g = n => f.elements['new-' + n], email = g('email').value.trim().toLowerCase(), name = g('name').value.trim();
  if (!name) { g('name').focus(); return say(f, 'Укажите имя', 'err'); }
  if (!/^\S+@\S+\.\S+$/.test(email)) { g('email').focus(); return say(f, 'Проверьте почту', 'err'); }
  if (people.some(p => p.email === email)) { g('email').focus(); return say(f, 'Этот сотрудник уже в списке. Смените роль там.', 'err'); }
  act(f, () => putStaff(email, { name, role: g('role').value, active: true }), 'Доступ открыт');
};
X.staff = {
  shell: () => '<section data-sec="staff" class="mg-staff" aria-label="Доступ" hidden></section>', draw: drawStaff, dirty: () => dirty($('.mg-staff')),
  async visit() { try { people = (await S.api('GET', '/admin/staff')).staff; staffErr = ''; } catch (e) { staffErr = people ? '' : fresh(e); } drawStaff(); },
};

/* ---------- интеграции ---------- */
const STATE = { on: ['ok', 'Подключено'], partial: ['mid', 'Заполнено не всё'], off: ['off', 'Не подключено'], error: ['new', 'Есть ошибка'] };
const WHY = { mail: 'Коды входа, письма клиентам и отделу продаж', telegram: 'Мгновенные сообщения менеджерам о заказах и регистрациях', dadata: 'Название и реквизиты заполняются по ИНН', webconf: 'ID новой компании создаётся сам', seller: 'Без этих данных магазин не создаёт счета', onec: 'Заказы уходят в 1С, товары, цены и счета приходят обратно', edo: 'Счёт уходит клиенту через Диадок, СБИС или другого оператора', site: 'Статистика посещений и приём заявок с форм' };
let groups = null, intErr = '';
const input = (g, f) => {
  const id = `in-${g.id}-${f.key}`, a = `id="${id}" name="${g.id}:${f.key}" aria-describedby="${id}-h"${f.readonly ? ' disabled' : ''}`, v = esc(f.value ?? ''), sec = f.type === 'secret';
  return `<div class="mg-f1"><label for="${id}">${esc(f.label)}${f.required ? '' : ' <small class="mut">необязательно</small>'}</label><div>${f.type === 'select' ? `<select ${a}><option value="">Не выбрано</option>${f.options.map(([k, t]) => `<option value="${esc(k)}"${String(f.value ?? '') === String(k) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`
    : `<input ${a} type="${sec ? 'password' : 'text'}" autocomplete="${sec ? 'new-password' : 'off'}" spellcheck="false" maxlength="500"${f.type === 'number' ? ' inputmode="numeric"' : f.type === 'url' ? ' inputmode="url"' : ''} value="${v}"${sec && f.set ? ' placeholder="Сохранён. Чтобы сменить, введите новый"' : ''}>`}<p class="ms-e" id="${id}-e" hidden></p><small id="${id}-h">${esc(f.hint || '')}${f.source === 'env' && !f.readonly ? ' Сейчас взято из файла .env.' : ''}</small>${sec && f.set && f.source === 'panel' ? `<button class="btn txt sm" type="button" data-act="intdel" data-g="${g.id}" data-k="${f.key}">Удалить ключ</button>` : ''}</div></div>`;
};
const drawInt = saved => {
  if (!$('.mg-int')) return;
  put($('.mg-int'), intErr || !groups ? intErr || wait : `<p class="ms-i"><b>Подключено ${groups.filter(g => g.state === 'on').length} из ${groups.length}.</b> Настройки действуют сразу. Ключи хранятся на сервере в зашифрованном виде, прочитать их из панели нельзя.${S.demo ? ' Это демо: наружу ничего не уходит, настоящие ключи не вводите.' : ''}</p>
${groups.map(g => `<details class="ms-g" data-fold="int-${g.id}" id="int-${g.id}"><summary><span><b>${esc(g.title)}</b><small>${WHY[g.id] || ''}</small></span><span class="mg-st ${STATE[g.state][0]}">${STATE[g.state][1]}</span></summary><form data-form="int" data-id="${g.id}" novalidate>${g.error ? `<p class="mg-hl">${esc(g.error)}</p>` : ''}${g.fields.map(f => input(g, f)).join('')}
<div class="mg-row">${g.fields.every(f => f.readonly) ? '' : '<button class="btn pri sm" type="submit">Сохранить</button>'}<button class="btn sm" type="button" data-act="inttest" data-g="${g.id}">${g.id === 'seller' ? 'Проверить реквизиты' : 'Проверить связь'}</button>${msg}</div>${g.last ? `<p class="ms-t ${g.last.ok ? 'ok' : 'bad'}">${when(g.last.at)}: ${esc(g.last.text)}</p>` : ''}</form></details>`).join('')}`, saved);
  open();
};
let opened = '';
const open = () => { const id = /^#integrations\/(\w+)$/.exec(location.hash)?.[1]; if (!id || opened === id) return; const d = $(`#int-${id}`); if (d) { opened = id; d.open = true; d.scrollIntoView({ block: 'start' }); $('input:not(:disabled),select:not(:disabled)', d)?.focus({ preventScroll: true }); } };
addEventListener('hashchange', () => { if (!/^#integrations\//.test(location.hash)) opened = ''; open(); });
const marks = (f, e = {}) => $$('.ms-e', f).forEach(p => { const i = p.previousElementSibling, k = i.name.split(':')[1], t = e[k]; p.hidden = !t; p.textContent = t || ''; if (t) { i.setAttribute('aria-invalid', true); i.setAttribute('aria-describedby', `${p.id} ${i.id}-h`); } else { i.removeAttribute('aria-invalid'); i.setAttribute('aria-describedby', `${i.id}-h`); } });
const patch = (f, b, done) => act(f, async () => { marks(f); try { groups = (await S.api('PATCH', `/admin/integrations/${f.dataset.id}`, b)).groups; } catch (e) { marks(f, e.fields); $('[aria-invalid]', f)?.focus(); e.fields = {}; throw e; } }, done);
F.int = f => { const l = M.fields(f).filter(changed); if (!l.length) return say(f, 'Изменений нет'); patch(f, Object.fromEntries(l.map(i => [i.name.split(':')[1], i.value.trim() || null])), 'Настройки сохранены'); };
W.intdel = b => { const f = b.closest('form'); if (b.dataset.sure) return patch(f, { [b.dataset.k]: null }, 'Ключ удалён'); b.dataset.sure = 1; b.textContent = 'Точно удалить?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Удалить ключ'; } }, 5000); };
W.inttest = b => {
  const f = b.closest('form'); if (dirty(f)) return say(f, 'Сначала сохраните изменения', 'err');
  act(f, async () => { const r = await S.api('POST', `/admin/integrations/${b.dataset.g}/test`); groups = (await S.api('GET', '/admin/integrations')).groups; return r.ok ? 'Проверка пройдена' : 'Проверка не пройдена, причина под кнопкой'; });
};
X.integrations = {
  shell: () => '<section data-sec="integrations" class="mg-int" aria-label="Интеграции" hidden></section>', draw: drawInt, dirty: () => dirty($('.mg-int')),
  async visit() { opened = ''; try { groups = (await S.api('GET', '/admin/integrations')).groups; intErr = ''; } catch (e) { intErr = groups ? '' : fresh(e); } drawInt(); },
};

/* ---------- журнал ---------- */
const KIND = { mail: 'Письма', telegram: 'Telegram', onec: '1С', webconf: 'WebConfigurator', edo: 'ЭДО', notice: 'Объявления' };
const ONE = { ...KIND, mail: 'Письмо', notice: 'Объявление' }, SENT = { sent: ['ok', 'Отправлено'], waiting: ['mid', 'В очереди'], failed: ['new', 'Не ушло'] };
let rows = null, logErr = '', flt = '', seq = 0;
const item = x => {
  const [c, t] = x.kind === 'notice' ? ['ok', 'Сделано'] : SENT[x.state] || ['mid', x.state], head = `<span class="mg-lk">${ONE[x.kind]}</span><b>${esc(String(x.subject).replace('DuoTEC: ', '').replace(/^./, c => c.toUpperCase()))}</b><span class="mut">${esc(x.to)}</span><span class="mg-st ${c}">${t}</span><time>${when(x.at)}</time>`;
  return x.text || x.error ? `<details data-fold="log${x.id}"><summary>${head}</summary>${x.error ? `<p class="mg-hl">${esc(x.error)}. Попыток: ${x.attempts}</p>` : ''}${x.text ? `<pre tabindex="0">${esc(x.text)}</pre>` : ''}</details>` : `<div class="mg-lr">${head}</div>`;
};
const drawLog = () => {
  if (!$('.mg-log')) return;
  put($('.mg-log-f'), ['', ...Object.keys(KIND)].map(k => `<button class="btn sm" type="button" data-act="logk" data-k="${k}" aria-pressed="${k === flt}">${KIND[k] || 'Все'}</button>`).join(''));
  put($('.mg-log'), logErr || (!rows ? wait : rows.map(item).join('') || '<p class="mg-none">Пока ничего не отправляли.</p>'));
};
const loadLog = async () => { const n = ++seq; try { const r = await S.api('GET', `/admin/journal?limit=200${flt ? `&kind=${flt}` : ''}`); if (n !== seq) return; rows = r.rows; logErr = ''; } catch (e) { if (n !== seq) return; logErr = fresh(e); } drawLog(); };
W.logk = b => { flt = b.dataset.k; rows = null; drawLog(); $$('.mg-log-f button').find(x => x.dataset.k === flt).focus(); loadLog(); };
X.log = {
  shell: () => `<section data-sec="log" aria-label="Журнал" hidden><p class="note mg-log-n">${S.demo ? 'В демо ничего не уходит. Нажмите на строку и увидите, что отправил бы рабочий сервер.' : 'Что магазин отправил клиентам, менеджерам, в 1С и другие сервисы. Если не ушло, сервер повторяет отправку сам.'} Письма с кодами входа здесь не показаны.</p><div class="mg-row mg-log-f"></div><div class="mg-log"></div></section>`,
  draw: () => { if (location.hash.startsWith('#log')) loadLog(); }, visit: loadLog,
};

M.root.addEventListener('input', e => {
  const f = e.target.closest('.mg-staff form,.mg-int form'); if (!f) return; say(f, '');
  const s = $('[data-save]', f), r = $('[data-role]', f); if (s) s.hidden = !dirty(f); if (r) r.textContent = ROLES[f.elements['new-role'].value][1];
  const p = $(`#${CSS.escape(e.target.id)}-e`, f); if (p) { p.hidden = true; e.target.removeAttribute('aria-invalid'); }
});
})();
