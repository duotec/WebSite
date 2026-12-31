import { fileURLToPath } from 'node:url';

const list = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);
// Для журнала и панели: без ключей, паролей из адресов, почты и телефонов
export const hide = (s, c) => [c.tgToken, c.webconfKey, c.dadataToken, c.integrationKey, c.onecSecret].filter(Boolean).reduce((x, k) => x.replaceAll(k, '***'), String(s).slice(0, 2000)).replace(/(?<![^\s<>"'\/])[^\s<>"'\/@]+@/g, '***@').replace(/\+\d[\d ()-]{8,}\d/g, '+***');
export function config(env = process.env) {
  const c = {
    port: +env.PORT || 8080, dataDir: env.DATA_DIR || './data', siteUrl: (env.SITE_URL || '').replace(/\/?$/, '/'),
    apiUrl: (env.API_URL || `http://localhost:${+env.PORT || 8080}`).replace(/\/$/, ''), origins: list(env.ALLOWED_ORIGINS).map(x => x.replace(/\/$/, '')), trustProxy: env.TRUST_PROXY === '1', dev: env.DEV === '1',
    managers: list(env.MANAGER_EMAILS).map(x => x.toLowerCase()), notifyEmail: env.NOTIFY_EMAIL || 'sales@duotec.ru',
    smtpUrl: env.SMTP_URL || '', mailFrom: env.MAIL_FROM || '',
    tgToken: env.TELEGRAM_BOT_TOKEN || '', tgChat: env.TELEGRAM_CHAT_ID || '', tgBase: (env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/$/, ''),
    dadataToken: env.DADATA_TOKEN || '', dadataBase: (env.DADATA_BASE || 'https://suggestions.dadata.ru/suggestions/api/4_1/rs').replace(/\/$/, ''),
    webconfUrl: env.WEBCONF_URL || '', webconfKey: env.WEBCONF_KEY || '', webconfIdField: env.WEBCONF_ID_FIELD || 'id',
    webconfCheckUrl: env.WEBCONF_CHECK_URL || '', webconfInnField: env.WEBCONF_CHECK_INN_FIELD || 'inn',
    onecUrl: env.ONEC_WEBHOOK_URL || '', onecSecret: env.ONEC_WEBHOOK_SECRET || '', integrationKey: env.INTEGRATION_KEY || '',
    siteSrc: env.SITE_SRC || fileURLToPath(new URL('..', import.meta.url)), siteOut: env.SITE_OUT || '',
  };
  const miss = [];
  if (!c.dev) {
    if (!env.SITE_URL) miss.push('SITE_URL'); if (!c.origins.length) miss.push('ALLOWED_ORIGINS'); if (!c.managers.length) miss.push('MANAGER_EMAILS');
    if (!c.smtpUrl) miss.push('SMTP_URL'); if (!c.mailFrom) miss.push('MAIL_FROM');
  }
  if (c.onecUrl && c.onecSecret.length < 32) miss.push('ONEC_WEBHOOK_SECRET (не короче 32 символов)');
  if ((c.webconfUrl || c.webconfCheckUrl) && !c.webconfKey) miss.push('WEBCONF_KEY');
  if ((c.onecUrl || c.integrationKey) && !env.API_URL && !c.dev) miss.push('API_URL');
  if (c.tgToken && !c.tgChat) miss.push('TELEGRAM_CHAT_ID');
  if (c.integrationKey && c.integrationKey.length < 32) miss.push('INTEGRATION_KEY (не короче 32 символов)');
  for (const [k, v] of [['WEBCONF_URL', c.webconfUrl], ['WEBCONF_CHECK_URL', c.webconfCheckUrl], ['ONEC_WEBHOOK_URL', c.onecUrl]]) { const u = v && URL.canParse(v) ? new URL(v) : null; if (v && (!u || !/^https?:$/.test(u.protocol) || u.username || u.password)) miss.push(k + ' (адрес вида https://…, без логина и пароля внутри)'); }
  if (miss.length) throw new Error('Не заданы настройки: ' + miss.join(', ') + '. Описание в .env.example');
  return c;
}
