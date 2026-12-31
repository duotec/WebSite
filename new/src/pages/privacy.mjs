// Политика обработки персональных данных. Текст: data/privacy.md. Страница появляется, когда в data/config.json privacyReady: true и в тексте не осталось [[мест для заполнения]]
export const PRIVACY = 'privacy/';
export const privacyGaps = md => [...md.matchAll(/\[\[(.*?)\]\]/gs)].map(m => m[1].trim());
// хватает заголовков, списков, абзацев, жирного и ссылок
const html = (md, esc) => {
  const line = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(((?:https?:|mailto:|tel:)[^)\s]+)\)/g, '<a href="$2">$1</a>');
  return md.replace(/<!--.*?-->/gs, '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).map(b => /^## /.test(b) ? `<h2>${line(b.slice(3))}</h2>` : /^# /.test(b) ? '' : /^- /.test(b) ? `<ul class="kn-ul">${b.split(/\n(?=- )/).map(x => `<li>${line(x.slice(2).replace(/\n\s*/g, ' '))}</li>`).join('')}</ul>` : `<p>${line(b.replace(/\n/g, ' '))}</p>`).join('\n');
};
export const privacyPage = (c, md) => !md ? [] : [{ path: PRIVACY, title: 'Политика обработки персональных данных | DuoTEC', desc: 'Какие данные сайт DuoTEC получает из форм, зачем они нужны, сколько хранятся и как их удалить.', js: [], trail: [['Политика обработки персональных данных', PRIVACY]],
  body: () => `<div class="wrap ph"><h1>${c.html((/^# (.+)$/m.exec(md) || [, 'Политика обработки персональных данных'])[1])}</h1></div><section class="sec tight"><div class="wrap"><div class="kn-b">${html(md, c.html)}</div></div></section>` }];
