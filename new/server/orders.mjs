// Вид заказа для браузера и для 1С
export const STATUS = { new: 'Новый', processing: 'В обработке', invoiced: 'Счёт выставлен', paid: 'Оплачен', shipped: 'Отгружен', cancelled: 'Отменён' };

// prices: false скрывает деньги (компания заблокирована или снова на проверке)
export function orderView(db, o, { admin = false, prices = true } = {}) {
  const items = db.prepare('SELECT sku, name, qty, price FROM order_items WHERE order_id = ? ORDER BY rowid').all(o.id).map(i => prices ? { ...i } : { ...i, price: null });
  const events = db.prepare(`SELECT status, at${admin ? ', actor' : ''} FROM order_events WHERE order_id = ? ORDER BY id`).all(o.id);
  return {
    id: o.id, number: o.number, status: o.status, comment: o.comment, created_at: o.created_at, items,
    total: items.some(i => i.price === null) ? null : items.reduce((s, i) => s + i.price * i.qty, 0),
    invoice: o.invoice_file && prices ? { number: o.invoice_number, at: o.invoice_at } : null, events,
    ...(prices ? {} : { prices_hidden: true }),
    ...(admin ? { company_id: o.company_id, buyer: JSON.parse(o.buyer), external_id: o.external_id } : {}),
  };
}

// Для 1С: рубли, SKU и код номенклатуры
export function orderExport(db, o) {
  const v = orderView(db, o, { admin: true }), rub = k => k === null ? null : k / 100;
  const code = sku => db.prepare('SELECT code_1c FROM products WHERE sku = ?').get(sku).code_1c;
  return {
    number: v.number, status: v.status, created_at: v.created_at, updated_at: o.updated_at, external_id: v.external_id, comment: v.comment, buyer: v.buyer,
    total: rub(v.total), invoice: v.invoice, items: v.items.map(i => ({ sku: i.sku, code_1c: code(i.sku), name: i.name, qty: i.qty, price: rub(i.price) })),
  };
}
