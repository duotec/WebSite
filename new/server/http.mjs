// Запросы к внешним сервисам. Адреса могут прийти из панели, поэтому: только http(s), без переадресаций, без служебных адресов облака,
// ответ не длиннее 1 МБ, а его текст не попадает ни в ошибки, ни в панель
import { lookup } from 'node:dns/promises';
import { BlockList } from 'node:net';

const LIMIT = 1 << 20;
// Адрес, который можно сохранить в настройках. Логин и пароль внутри запрещены: адрес видно в панели
export const goodUrl = s => { if (typeof s !== 'string' || s.length > 500 || /[\s"'<>\\]/.test(s) || !URL.canParse(s)) return false; const u = new URL(s); return /^https?:$/.test(u.protocol) && !u.username && !u.password && !u.hash; };
// 169.254.169.254, 100.100.100.200 и их IPv6-соседи отдают ключи облачного сервера любому, кто обратится изнутри
const closed = new BlockList();
closed.addSubnet('169.254.0.0', 16); closed.addSubnet('0.0.0.0', 8); closed.addAddress('100.100.100.200'); closed.addSubnet('fe80::', 10, 'ipv6'); closed.addAddress('fd00:ec2::254', 'ipv6'); closed.addAddress('::', 'ipv6');

const err = (message, extra) => Object.assign(new Error(message), extra);
export async function call(url, { method = 'POST', headers = {}, body, timeout = 15000 } = {}) {
  if (!goodUrl(url)) throw err('Неверный адрес сервиса');
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  if ((await lookup(host, { all: true })).some(a => closed.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'))) throw err('Этот адрес запрещён');
  const r = await fetch(url, { method, redirect: 'manual', signal: AbortSignal.timeout(timeout), headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), Accept: 'application/json', ...headers }, body });
  const parts = []; let n = 0;
  if (r.body) for await (const d of r.body) { if ((n += d.length) > LIMIT) throw err('Слишком большой ответ'); parts.push(d); }
  let json; try { json = JSON.parse(Buffer.concat(parts)); } catch {}
  return { status: r.status, ok: r.ok, json };
}
// То же, но любой ответ кроме 2xx считается ошибкой
export async function post(url, body, headers, timeout) {
  const r = await call(url, { body, headers, timeout });
  if (r.status >= 300 && r.status < 400) throw err(`HTTP ${r.status}: сервис перенаправляет на другой адрес, укажите конечный`, { status: r.status });
  if (!r.ok) throw err(`HTTP ${r.status}`, { status: r.status });
  return r.json ?? {};
}
// Причина сбоя словами, для кнопки «Проверить»
export function why(e) {
  const c = e.cause?.code || e.code || '';
  if (e.status === 401 || e.status === 403) return `Сервис не принял ключ (HTTP ${e.status})`;
  if (e.status === 404) return 'По этому адресу ничего нет (HTTP 404)';
  if (e.name === 'TimeoutError' || /TIMEDOUT|TIMEOUT/.test(c)) return 'Сервис не ответил вовремя';
  if (/ENOTFOUND|EAI_AGAIN/.test(c)) return 'Такого адреса нет. Проверьте домен';
  if (/ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH|UND_ERR_SOCKET/.test(c)) return 'Сервис не отвечает';
  if (/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO/.test(c)) return 'У сервиса неисправен сертификат HTTPS';
  return c || e.message;
}
