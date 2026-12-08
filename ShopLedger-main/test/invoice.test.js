const assert = require('node:assert/strict');
const test = require('node:test');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

function item(name, price, hsn) {
  return { name, sku: name.toUpperCase(), price, qty: 1, hsn, gstRate: null };
}

function checkCurrent(order, expectedInvoice, expectedCheckout) {
  const actualInvoice = invoice.computeInvoiceFigures(order);
  const checkout = pricing.computeTotals(order.items, order.coupon);
  assert.deepEqual({
    subtotal: actualInvoice.subtotal,
    discount: actualInvoice.discount,
    tax: actualInvoice.tax,
    cgst: actualInvoice.cgst,
    sgst: actualInvoice.sgst,
    total: actualInvoice.total,
    rows: actualInvoice.rows.map(({ gstPercent, line, lineTax }) => ({ gstPercent, line, lineTax }))
  }, expectedInvoice);
  assert.deepEqual({
    subtotal: checkout.subtotal,
    discount: checkout.discount,
    tax: checkout.tax,
    total: checkout.total
  }, expectedCheckout);
}

test('CURRENT BEHAVIOUR: #1001 invoice follows mixed HSN slabs', () => {
  checkCurrent({
    id: 1001, coupon: '',
    items: [item('Rice', 100, '1006'), item('Ghee', 100, '0405')]
  }, {
    subtotal: 200, discount: 0, tax: 17, cgst: 8.5, sgst: 8.5, total: 217,
    rows: [
      { gstPercent: 5, line: 100, lineTax: 5 },
      { gstPercent: 12, line: 100, lineTax: 12 }
    ]
  }, { subtotal: 200, discount: 0, tax: 17, total: 217 });
});

test('CURRENT BEHAVIOUR: #1002 invoice discounts subtotal before tax', () => {
  checkCurrent({
    id: 1002, coupon: 'SAVE10',
    items: [item('Rice', 1000, '1006')]
  }, {
    subtotal: 1000, discount: 100, tax: 45, cgst: 22.5, sgst: 22.5, total: 945,
    rows: [{ gstPercent: 5, line: 1000, lineTax: 45 }]
  }, { subtotal: 1000, discount: 100, tax: 45, total: 945 });
});

test('CURRENT BEHAVIOUR: #1004 invoice applies the SAVE10 cap at Rs 2,240', () => {
  checkCurrent({
    id: 1004, coupon: 'SAVE10',
    items: [item('Rice and staples', 2240, '1006')]
  }, {
    subtotal: 2240, discount: 150, tax: 104.5, cgst: 52.25, sgst: 52.25, total: 2194.5,
    rows: [{ gstPercent: 5, line: 2240, lineTax: 104.5 }]
  }, { subtotal: 2240, discount: 150, tax: 104.5, total: 2194.5 });
});

test('CURRENT BEHAVIOUR: #1008 invoice and checkout agree for an 18% item without a coupon', () => {
  checkCurrent({
    id: 1008, coupon: '',
    items: [item('Packaged tea', 1000, '0902')]
  }, {
    subtotal: 1000, discount: 0, tax: 180, cgst: 90, sgst: 90, total: 1180,
    rows: [{ gstPercent: 18, line: 1000, lineTax: 180 }]
  }, { subtotal: 1000, discount: 0, tax: 180, total: 1180 });
});


test('Invoice matches checkout HSN slabs, capped coupon, and totals', () => {
  const cases = [
    {
      id: 1001, coupon: '',
      items: [item('Rice', 100, '1006'), item('Ghee', 100, '0405')]
    },
    {
      id: 1004, coupon: 'SAVE10',
      items: [item('Rice and staples', 2240, '1006')]
    }
  ];

  for (const order of cases) {
    const checkout = pricing.computeTotals(order.items, order.coupon);
    order.total = checkout.total;
    const actual = invoice.computeInvoiceFigures(order);
    assert.deepEqual({
      subtotal: actual.subtotal,
      discount: actual.discount,
      tax: actual.tax,
      cgst: actual.cgst,
      sgst: actual.sgst,
      total: actual.total
    }, {
      subtotal: checkout.subtotal,
      discount: checkout.discount,
      tax: checkout.tax,
      cgst: checkout.cgst,
      sgst: checkout.sgst,
      total: checkout.total
    });
    assert.deepEqual(actual.rows.map(({ gstPercent, line, discount, taxable, lineTax }) =>
      ({ gstPercent, line, discount, taxable, lineTax })), checkout.lines.map(line => ({
        gstPercent: line.gstPercent,
        line: line.gross,
        discount: line.discount,
        taxable: line.taxable,
        lineTax: line.tax
      })));

    const html = invoice.render(order);
    assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
    assert.match(html, /CGST<\/td>/);
    assert.match(html, /SGST<\/td>/);
    assert.match(html, new RegExp(checkout.total.toFixed(2)));
  }
});
