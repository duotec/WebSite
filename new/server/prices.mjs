// Уровни цен и формулы. Деньги в копейках
export const TIER_NAMES = { base: 'Базовый / РРЦ', installer: 'Монтажная организация', integrator: 'Интегратор', dealer: 'Дилер', partner: 'Партнёр / OEM' };
export const TIERS = Object.keys(TIER_NAMES), ROUND = [100, 1000, 5000, 10000];

// Процент со знаком: -25 значит на четверть дешевле. Округляем до целого шага, но не до нуля
export const percentOf = (price, percent, step = 1) => Math.max(1, Math.round(price * (100 + percent) / 100 / step) * step);
export const badPercent = v => typeof v !== 'number' || !(v >= -99 && v <= 500);

// Цены товара по уровням: своя цена, иначе формула категории от РРЦ, иначе null. rules: строки price_rules
export function effective(p, rules) {
  return Object.fromEntries(TIERS.map(t => {
    const r = p[`price_${t}`] === null && p.price_base && rules.find(r => r.category === p.category && r.tier === t);
    return [t, r ? percentOf(p.price_base, r.percent, r.round_to) : p[`price_${t}`]];
  }));
}

// Цена для компании: спеццена на артикул, скидка компании от РРЦ, уровень
export function priceFor(c, p, rules, fixed) {
  if (c.tier !== 'partner') return effective(p, rules)[c.tier];
  if (fixed.has(p.sku)) return fixed.get(p.sku);
  if (c.discount > 0) return p.price_base && percentOf(p.price_base, -c.discount);
  return effective(p, rules).partner;
}
