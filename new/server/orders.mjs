// Вид заказа для браузера и для 1С
export const STATUS = { new: 'Новый', processing: 'В обработке', invoiced: 'Счёт выставлен', paid: 'Оплачен', assembling: 'В сборке', shipped: 'Отгружен', cancelled: 'Отменён' };

// prices: false скрывает деньги (компания заблокирована или снова на проверке)
export function orderView(db, o, { admin = false, prices = true } = {}) {
  const items = db.prepare('SELECT sku, name, qty, price FROM order_items WHERE order_id = ? ORDER BY rowid').all(o.id).map(i => prices ? { ...i } : { ...i, price: null });
  const events = db.prepare(`SELECT status, at${admin ? ', actor' : ''} FROM order_events WHERE order_id = ? ORDER BY id`).all(o.id);
  return {
    id: o.id, number: o.number, status: o.status, payment_status: o.payment_status, comment: o.comment, created_at: o.created_at, items,
    total: items.some(i => i.price === null) ? null : items.reduce((s, i) => s + i.price * i.qty, 0),
    invoice: o.invoice_file && prices ? { number: o.invoice_number, at: o.invoice_at } : null, tracking: JSON.parse(o.tracking), events,
    ...(prices ? {} : { prices_hidden: true }),
    ...(admin ? { company_id: o.company_id, buyer: JSON.parse(o.buyer), external_id: o.external_id, edo: o.edo_state } : {}),
  };
}

// Для 1С: рубли, SKU и ID номенклатуры, ссылка на счёт
export function orderExport(db, o, apiUrl) {
  const v = orderView(db, o, { admin: true }), rub = k => k === null ? null : k / 100;
  const guid = sku => db.prepare('SELECT external_1c_id FROM products WHERE sku = ?').get(sku).external_1c_id;
  return {
    number: v.number, status: v.status, payment_status: v.payment_status, created_at: v.created_at, updated_at: o.updated_at, external_id: v.external_id, comment: v.comment, buyer: v.buyer,
    total: rub(v.total), invoice: v.invoice && { ...v.invoice, pdf_url: `${apiUrl}/api/integration/orders/${v.number}/invoice` }, tracking: v.tracking,
    items: v.items.map(i => ({ sku: i.sku, external_1c_id: guid(i.sku), name: i.name, qty: i.qty, price: rub(i.price) })),
  };
}
