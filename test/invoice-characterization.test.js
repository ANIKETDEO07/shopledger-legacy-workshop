var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var tax = require('../lib/tax');
var orders = require('../lib/orders');
var invoice = require('../lib/invoice');

function makeOrder(items, coupon) {
  var totals = pricing.computeTotals(items, coupon || '');
  var db = { nextOrderId: 1001, orders: [] };
  var order = orders.add(db, {
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  });
  return { order: order, totals: totals };
}

test('invoice HSN GST and total match the billed order', function () {
  var item = { id: 1, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 2 };
  var built = makeOrder([item]);
  var figures = invoice.computeInvoiceFigures(built.order);

  assert.equal(tax.getRateForItem(item), 0.05);
  assert.equal(built.totals.tax, 10);
  assert.equal(built.totals.total, 210);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.rows[0].lineTax, 10);
  assert.equal(figures.tax, built.totals.tax);
  assert.equal(figures.total, built.totals.total);
  assert.doesNotMatch(invoice.render(built.order), /differs from Order Ledger recorded total/);
});

test('invoice coupon discount and post-discount GST match the billed order', function () {
  var item = { id: 2, name: 'Tea', sku: 'TEA-1', hsn: '0902', price: 100, qty: 1 };
  var built = makeOrder([item], 'WELCOME');
  var figures = invoice.computeInvoiceFigures(built.order);

  assert.equal(built.totals.discount, 5);
  assert.equal(built.totals.tax, 17.1);
  assert.equal(built.totals.total, 112.1);
  assert.equal(figures.discount, built.totals.discount);
  assert.equal(figures.tax, built.totals.tax);
  assert.equal(figures.cgst, built.totals.cgst);
  assert.equal(figures.sgst, built.totals.sgst);
  assert.equal(figures.rows[0].lineTax, built.totals.lines[0].tax);
  assert.equal(figures.total, built.totals.total);
  assert.match(invoice.render(built.order), /Coupon Discount \(WELCOME\)/);
});

test('invoice line tax is calculated on the discounted taxable value', function () {
  var item = { id: 3, name: 'Staples', sku: 'STAP-1', hsn: '1006', price: 100, qty: 1, gstRate: 5 };
  var built = makeOrder([item], 'WELCOME');
  var figures = invoice.computeInvoiceFigures(built.order);

  assert.deepEqual(built.totals.lines[0], {
    id: 3,
    name: 'Staples',
    hsn: '1006',
    gstPercent: 5,
    gross: 100,
    discount: 5,
    taxable: 95,
    tax: 4.75,
    net: 99.75
  });
  assert.equal(figures.rows[0].lineTax, 4.75);
  assert.equal(figures.tax, 4.75);
  assert.equal(figures.discount, 5);
  assert.equal(figures.total, 99.75);
});

test('CURRENT BEHAVIOUR: missing items produce a zero invoice total', function () {
  assert.deepEqual(invoice.computeInvoiceFigures({}), {
    subtotal: 0,
    discount: 0,
    tax: 0,
    cgst: 0,
    sgst: 0,
    total: 0,
    rows: []
  });
});
