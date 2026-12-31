/* Журнал обновлений на странице «О компании». Разметка одна для сборки, сайта и предпросмотра в панели. window.DTNews
   Сборка ставит в страницу список из data/journal.json. Есть сервер (shopApi) или демо: берём GET /news и меняем список, только если он другой */
window.DTNews = (() => {
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), TOP = 3;
// https или страница этого сайта; всё остальное не ссылка
const url = (u, root = '') => { u = String(u || '').trim(); return /^https:\/\/[^\s\\]+$/i.test(u) ? u : !u || /[\s\\]|^\/\/|^[a-z][a-z0-9+.-]*:/i.test(u) ? '' : (root || './') + u.replace(/^\/+/, ''); };
const iso = d => /^\d\d\.\d\d\.\d{4}$/.test(d) ? d.split('.').reverse().join('-') : /^\d{4}$/.test(d) ? d : '';
const key = l => { let h = 0; for (const c of JSON.stringify(l.map(x => [x.tag, x.date, x.title, x.text, x.link?.label, x.link?.url]))) h = (h * 31 + c.charCodeAt(0)) | 0; return String(h); };
/* o: { root: путь до корня, loc: вид даты, blank: подпись «в новой вкладке» } */
const item = (x, o = {}) => {
  const h = x.link?.label && url(x.link.url, o.root), out = /^https:/i.test(h || ''), d = iso(x.date || '');
  return `<article>${x.tag || d ? `<p class="bdg">${esc(x.tag)}${d ? `<time datetime="${d}">${esc(o.loc ? o.loc(x.date) : x.date)}</time>` : ''}</p>` : '<p></p>'}<h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>${h ? `<a class="go" href="${esc(h)}"${out ? ' target="_blank" rel="noopener"' : ''}>${esc(x.link.label)}${out ? `<span class="vh"> ${o.blank || '(в новой вкладке)'}</span>` : ''}</a>` : ''}</article>`;
};
const html = (l, o = {}) => { const row = a => `<div class="jr">${a.map(x => item(x, o)).join('')}</div>`; return row(l.slice(0, TOP)) + (l.length > TOP ? `<details class="jr-m"><summary>${o.more || 'Более ранние записи'}</summary>${row(l.slice(TOP))}</details>` : ''); };
const pure = { html, url, key, iso }; if (typeof document === 'undefined') return pure;
document.addEventListener('DOMContentLoaded', async () => {
  const box = document.getElementById('news'), S = window.DTShop; if (!box || !S || !(window.DTNoticeData?.api || document.documentElement.classList.contains('demo'))) return;
  try { const l = (await S.api('GET', '/news')).news; if (!Array.isArray(l) || key(l) === box.dataset.k) return; box.dataset.k = key(l); box.innerHTML = html(l, { root: document.body.dataset.root }); box.closest('section').hidden = !l.length; } catch {}
});
return pure;
})();
