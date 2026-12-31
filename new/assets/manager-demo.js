/* Панель менеджера, раздел «Отправки». Есть только в демо: показывает, что рабочий сервер разослал бы по почте, в Telegram, 1С и WebConfigurator */
(() => {
const M = window.DTManager; if (!M || !M.S.demo) return;
const { $, $$, put, esc, when } = M;
const KIND = { mail: 'Письмо', telegram: 'Telegram', onec: '1С', webconf: 'WebConfigurator' };
const EVENT = { 'order.created': 'новый заказ', 'order.updated': 'заказ изменён', 'order.status': 'новый статус заказа' };
const NOTE = { onec: 'Запрос к вашей 1С. Адрес и ключ задаются в настройках сервера.', webconf: 'Формат предварительный, поправим по описанию API WebConfigurator.' };
let flt = '';
const title = x => x.kind === 'mail' ? x.subject.replace('DuoTEC: ', '') : x.kind === 'telegram' ? x.text.split('\n')[0] : x.kind === 'onec' ? `${EVENT[x.subject]} ${JSON.parse(x.text).order.number}` : x.subject;
const item = x => `<details data-fold="log${x.id}"><summary><span class="mg-lk">${KIND[x.kind]}</span><b>${esc(title(x))}</b><span class="mut">${x.kind === 'mail' ? esc(x.to) : ''}</span><time>${when(x.at)}</time></summary>${NOTE[x.kind] ? `<p class="mut">${NOTE[x.kind]}</p>` : ''}<pre tabindex="0">${esc(x.text)}</pre></details>`;
const draw = () => {
  const all = window.DTDemo.log().reverse(), l = all.filter(x => !flt || x.kind === flt);
  put($('.mg-log-f'), ['', ...Object.keys(KIND)].map(k => `<button class="btn sm" type="button" data-act="logk" data-k="${k}" aria-pressed="${k === flt}">${k === 'mail' ? 'Письма' : KIND[k] || 'Все'} (${k ? all.filter(x => x.kind === k).length : all.length})</button>`).join(''));
  put($('.mg-log'), l.map(item).join('') || '<p class="mg-none">Пока ничего не отправляли.</p>');
};
M.W.logk = b => { flt = b.dataset.k; draw(); $$('.mg-log-f button').find(x => x.dataset.k === flt).focus(); };
M.X.log = { draw, shell: () => '<section data-sec="log" aria-label="Отправки"><p class="note mg-log-n">В демо ничего не уходит. Здесь видно, что отправит рабочий сервер: письма клиентам и на sales@duotec.ru, сообщения в Telegram, данные для 1С и WebConfigurator. Письма с кодами входа не показаны. Хранятся последние 60 записей.</p><div class="mg-row mg-log-f"></div><div class="mg-log"></div></section>' };
})();
