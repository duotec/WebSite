// Поддельные внешние сервисы для разработки и тестов: WebConfigurator, DaData, Telegram, 1С, шлюз ЭДО.
// Один HTTP-сервер, у каждого сервиса свой путь. Проверяют ключи и подписи так же строго, как настоящие
import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { inn as okInn } from './checks.mjs';

export const KEYS = { webconf: 'mock-webconf-key', dadata: 'mock-dadata-token', telegram: '100200:mock-telegram-token', chat: '-1001', onec: 'mock-onec-secret-'.repeat(3), edo: 'mock-edo-gateway-key' };
const ogrnFor = inn => { const s = '1' + inn.padEnd(11, '7').slice(0, 11); return s + Number(BigInt(s) % 11n) % 10; };

// api и integrationKey: если заданы, 1С и ЭДО отвечают магазину сами, как в жизни: номер документа и подпись
export async function mocks({ port = 0, api = '', integrationKey = '', delay = 800 } = {}) {
  const calls = [], companies = new Map(), made = new Map(), orders = new Map(), documents = new Map(), fail = {}, timers = new Set(); let next = 4520;
  const back = (number, body) => { if (!api) return; const t = setTimeout(() => { timers.delete(t); fetch(`${api}/api/integration/orders/${number}`, { method: 'PATCH', headers: { 'X-Api-Key': integrationKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {}); }, delay); timers.add(t); };
  const bearer = (c, k) => c.headers.authorization === `Bearer ${k}` ? null : [401, { error: 'unauthorized' }];
  const service = {
    // Один Idempotency-Key создаёт одну компанию, сколько бы раз ни пришёл запрос
    webconf(c) {
      if (c.method === 'OPTIONS') return [204]; const no = bearer(c, KEYS.webconf); if (no) return no;
      if (c.path === '/webconf/check') { const x = companies.get(c.body.id); return x ? [200, x] : [404, { error: 'not found' }]; }
      const key = c.headers['idempotency-key']; if (!key || !c.body?.inn || !c.body.name) return [422, { error: 'inn, name и Idempotency-Key обязательны' }];
      if (!made.has(key)) { const id = String(++next); made.set(key, id); companies.set(id, { id, inn: c.body.inn, name: c.body.name }); }
      return [200, { id: made.get(key) }];
    },
    dadata(c) {
      if (c.headers.authorization !== `Token ${KEYS.dadata}`) return [403, { message: 'invalid token' }];
      const inn = c.body?.query; if (!okInn(inn)) return [200, { suggestions: [] }];
      const ip = inn.length === 12, address = 'г Москва, ул Тестовая, д 1';
      return [200, { suggestions: [{ value: ip ? 'ИП Тестов Тест Тестович' : `ООО «Тестовая компания ${inn}»`, data: { inn, kpp: ip ? null : inn.slice(0, 4) + '01001', ogrn: ip ? '' : ogrnFor(inn), state: { status: 'ACTIVE' }, address: { value: address, unrestricted_value: '101000, ' + address, data: { city: 'Москва' } } } }] }];
    },
    telegram(c) {
      if (c.path !== `/telegram/bot${KEYS.telegram}/sendMessage`) return [401, { ok: false, description: 'Unauthorized' }];
      if (String(c.body?.chat_id) !== KEYS.chat) return [400, { ok: false, description: 'Bad Request: chat not found' }];
      return [200, { ok: true, result: { message_id: calls.length } }];
    },
    onec(c) {
      if (c.headers['x-signature'] !== 'sha256=' + createHmac('sha256', KEYS.onec).update(c.raw).digest('hex')) return [401, { error: 'bad signature' }];
      if (c.body.event === 'ping') return [200, { ok: true }];
      const { number, external_id: known } = c.body.order; orders.set(number, c.body.order); if (!known) back(number, { external_id: `ТЕСТ-${number.slice(3)}` });
      return [200, { ok: true }];
    },
    edo(c) {
      const no = bearer(c, KEYS.edo); if (no) return no; if (c.body?.event === 'ping') return [200, { ok: true }];
      const { document: d, seller, buyer, order } = c.body || {}; if (!d?.content_base64 || !seller?.participant_id || !buyer?.inn) return [422, { error: 'document, seller, buyer' }];
      const key = c.headers['idempotency-key']; if (!documents.has(key)) { documents.set(key, { number: d.number, order: order.number, sha256: createHash('sha256').update(Buffer.from(d.content_base64, 'base64')).digest('hex') }); back(order.number, { edo_state: 'signed' }); }
      return [200, { state: 'sent' }];
    },
  };
  const server = createServer((q, r) => { const parts = []; q.on('data', d => parts.push(d)).on('end', () => {
    const raw = Buffer.concat(parts), c = { method: q.method, path: q.url.split('?')[0], headers: q.headers, raw }; try { c.body = JSON.parse(raw); } catch {}
    const name = c.path.split('/')[1]; calls.push({ name, ...c }); const [status, body] = fail[name] ? [fail[name], { error: 'сбой по заказу', secret: 'тело ответа наружу не выходит' }] : service[name]?.(c) || [404, {}];
    r.writeHead(status, { 'Content-Type': 'application/json' }).end(body ? JSON.stringify(body) : undefined);
  }); });
  await new Promise(ok => server.listen(port, '127.0.0.1', ok)); const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url, calls, companies, orders, documents, fail, // fail.webconf = 503: сервис отвечает этой ошибкой, delete fail.webconf чинит
    of: name => calls.filter(c => c.name === name),
    env: { WEBCONF_URL: url + '/webconf/companies', WEBCONF_CHECK_URL: url + '/webconf/check', WEBCONF_KEY: KEYS.webconf, DADATA_TOKEN: KEYS.dadata, DADATA_BASE: url + '/dadata', TELEGRAM_BOT_TOKEN: KEYS.telegram, TELEGRAM_CHAT_ID: KEYS.chat, TELEGRAM_API_BASE: url + '/telegram', ONEC_WEBHOOK_URL: url + '/onec/hook', ONEC_WEBHOOK_SECRET: KEYS.onec, EDO_URL: url + '/edo/documents', EDO_KEY: KEYS.edo, EDO_PARTICIPANT: 'TEST-PARTICIPANT' },
    close() { timers.forEach(clearTimeout); server.closeAllConnections(); return new Promise(ok => server.close(ok)); },
  };
}
