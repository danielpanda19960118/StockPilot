'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { TOOLS, handle } = require('../index.js');

const call = (name, args) => {
  const r = handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  assert.strictEqual(r.result.isError, false, JSON.stringify(r));
  return r.result.structuredContent;
};

const PRODUCTS = [
  { sku: 'SKU-100', name: 'Widget', barcode: '111', warehouse: 'Main', stock: 50, reorderPoint: 10, price: 20, cost: 8 },
  { sku: 'SKU-200', name: 'Gadget', barcode: '222', warehouse: 'Main', stock: 3, reorderPoint: 10, price: 35, cost: 15 },
  { sku: 'SKU-300', name: 'Cable', barcode: '333', warehouse: 'Main', stock: 0, reorderPoint: 5, price: 9, cost: 3 },
];
const CSV = 'sku,name,barcode,stock,reorder_point,price,cost,warehouse\n' +
  'SKU-100,Widget,111,50,10,20,8,Main\nSKU-200,Gadget,222,3,10,35,15,Main';

test('tools/list exposes six documented tools', () => {
  const r = handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.strictEqual(r.result.tools.length, 6);
  assert.strictEqual(TOOLS.length, 6);
  for (const t of r.result.tools) {
    assert.ok(t.description.length > 40, t.name);
    assert.strictEqual(t.annotations.readOnlyHint, true);
  }
});

test('analyze_inventory from products and CSV', () => {
  const a = call('analyze_inventory', { products: PRODUCTS });
  assert.strictEqual(a.skuCount, 3);
  assert.strictEqual(a.units, 53);
  assert.strictEqual(a.stockValue, 50 * 8 + 3 * 15);
  assert.strictEqual(a.lowStockCount, 2);
  assert.ok(/stockpilot-demo-2re/.test(a.note) && /\$299\/mo/.test(a.note));
  const b = call('analyze_inventory', { csv: CSV });
  assert.strictEqual(b.skuCount, 2);
  assert.strictEqual(b.lowStockCount, 1);
});

test('low_stock_alerts + reorder_plan agree', () => {
  const alerts = call('low_stock_alerts', { products: PRODUCTS });
  assert.strictEqual(alerts.alertCount, 2);
  assert.strictEqual(alerts.alerts[0].sku, 'SKU-200'); // shortfall 7 > 5
  assert.strictEqual(alerts.alerts[0].suggestedQty, 17); // 2*10 - 3
  const plan = call('reorder_plan', { products: PRODUCTS, supplier: 'Acme Supply' });
  assert.strictEqual(plan.lineCount, 2);
  assert.strictEqual(plan.estimatedTotal, alerts.estimatedReorderCost);
  assert.ok(/Draft only/.test(plan.note));
});

test('validate_products catches duplicates and bad values', () => {
  const v = call('validate_products', { products: [
    ...PRODUCTS,
    { sku: 'SKU-100', name: 'Widget copy', barcode: '111', stock: -1, price: 20, cost: 8 },
    { sku: '', name: '', stock: 1, price: 1, cost: 1 },
  ] });
  assert.strictEqual(v.valid, false);
  assert.strictEqual(v.duplicateSkus.length, 1);
  assert.strictEqual(v.duplicateBarcodes.length, 1);
  assert.ok(v.issues.length >= 2);
  assert.strictEqual(call('validate_products', { products: PRODUCTS }).valid, true);
});

test('check_order fulfilment, shortage, unknown SKU, no mutation', () => {
  const ok = call('check_order', { products: PRODUCTS, order: {
    type: 'sales', partner: 'Buyer', lines: [{ sku: 'SKU-100', qty: 40, unitPrice: 20 }] } });
  assert.strictEqual(ok.canFulfill, true);
  assert.strictEqual(ok.order.total, 800);
  assert.deepStrictEqual(ok.projectedStock, [{ sku: 'SKU-100', stockAfter: 10 }]);
  const short = call('check_order', { products: PRODUCTS, order: {
    type: 'sales', lines: [{ sku: 'SKU-200', qty: 2 }, { sku: 'SKU-200', qty: 2 },
      { sku: 'NOPE', qty: 1 }] } });
  assert.strictEqual(short.canFulfill, false);
  assert.strictEqual(short.lines.find(l => l.sku === 'SKU-200').shortage, 1);
  assert.strictEqual(short.lines.find(l => l.sku === 'NOPE').known, false);
  assert.strictEqual(PRODUCTS[1].stock, 3); // input untouched
  const po = call('check_order', { csv: CSV, order: {
    type: 'purchase', lines: [{ sku: 'SKU-200', qty: 17, unitPrice: 15 }] } });
  assert.strictEqual(po.canFulfill, true);
  assert.deepStrictEqual(po.projectedStock, [{ sku: 'SKU-200', stockAfter: 20 }]);
});

test('inventory_analytics totals and top sellers', () => {
  const a = call('inventory_analytics', { products: PRODUCTS, orders: [
    { type: 'sales', status: 'shipped', total: 800, lines: [{ sku: 'SKU-100', qty: 40, unitPrice: 20 }] },
    { type: 'sales', status: 'cancelled', total: 999, lines: [{ sku: 'SKU-200', qty: 9 }] },
    { type: 'purchase', status: 'received', total: 255, lines: [{ sku: 'SKU-200', qty: 17, unitPrice: 15 }] },
  ] });
  assert.strictEqual(a.salesTotal, 800);
  assert.strictEqual(a.purchaseTotal, 255);
  assert.strictEqual(a.byStatus.shipped, 1);
  assert.deepStrictEqual(a.topSellers[0], { sku: 'SKU-100', qty: 40 });
});

test('stdio protocol smoke: initialize + tools/list', async () => {
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], { stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = [];
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', d => lines.push(...d.split('\n').filter(Boolean)));
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) + '\n');
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');
  await new Promise(r => setTimeout(r, 800));
  proc.kill();
  const msgs = lines.map(l => JSON.parse(l));
  assert.strictEqual(msgs[0].result.serverInfo.name, 'stockpilot-mcp');
  assert.strictEqual(msgs[1].result.tools.length, 6);
});
