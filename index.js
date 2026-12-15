#!/usr/bin/env node
'use strict';
/**
 * StockPilot MCP server (free, MIT).
 * Inventory and order tools for AI assistants: analyze a catalog, find
 * low stock, validate products, check whether an order can be fulfilled,
 * run inventory/order analytics, and draft a reorder plan.
 * Honest limits: read-only computation on the products/orders you pass in
 * (structured data or CSV). No database, accounts, accounting/tax,
 * shipping-carrier or marketplace integrations, and single-currency totals.
 * Warehouses, users, order workflow UI and multi-tenant hosting live in
 * the StockPilot rental: https://stockpilot-demo-2re.pages.dev
 * (from $299/mo, 14-day paid pilot).
 * Zero dependencies; stdio JSON-RPC transport. Logs go to stderr only.
 */
const core = require('./lib/core.js');

const FUNNEL = 'Need warehouses, users, a purchase/sales order workflow and multi-tenant hosting for a whole team? StockPilot rental: https://stockpilot-demo-2re.pages.dev (from $299/mo, 14-day paid pilot credited to month one).';

const productSchema = {
  type: 'object',
  description: 'One product. stock at or below reorderPoint counts as low stock.',
  properties: {
    sku: { type: 'string', description: 'Unique SKU.' },
    name: { type: 'string', description: 'Product name.' },
    barcode: { type: 'string', description: 'Optional barcode (scanner-as-keyboard text).' },
    warehouse: { type: 'string', description: 'Warehouse name. Default Main.' },
    stock: { type: 'number', description: 'Units on hand.' },
    reorderPoint: { type: 'number', description: 'Low-stock threshold.' },
    price: { type: 'number', description: 'Selling price per unit.' },
    cost: { type: 'number', description: 'Unit cost, used for stock value and reorder estimates.' },
  },
  required: ['sku', 'name'],
};
const catalogProps = {
  products: { type: 'array', items: productSchema, description: 'Structured products.' },
  csv: { type: 'string', description: 'Alternatively, products as CSV text with sku,name,barcode,stock,reorder_point,price,cost,warehouse columns.' },
};
const resolveProducts = ({ products, csv }) => csv ? core.productsFromCSV(csv) : (products || []);
const round2 = n => Math.round(n * 100) / 100;

const TOOLS = [
  {
    name: 'analyze_inventory',
    description: 'Analyze a product catalog (structured products or CSV): SKU count, total units, stock value at cost, low-stock count and list, and per-product validation issues. Read-only; single-currency totals.',
    inputSchema: { type: 'object', properties: catalogProps },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: (args) => {
      const products = resolveProducts(args);
      const a = core.analytics(products, []);
      return { skuCount: a.skuCount, units: a.units, stockValue: round2(a.stockValue),
        lowStockCount: a.lowStockCount, lowStock: core.lowStock(products),
        validation: core.validateCatalog(products), note: FUNNEL };
    },
  },
  {
    name: 'low_stock_alerts',
    description: 'List every product at or below its reorder point (structured products or CSV), worst shortfall first, with stock, reorder point, shortfall and a suggested reorder quantity (enough to reach twice the reorder point) plus estimated cost at unit cost.',
    inputSchema: { type: 'object', properties: catalogProps },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: (args) => {
      const alerts = core.reorderSuggestions(resolveProducts(args));
      return { alertCount: alerts.length, alerts,
        estimatedReorderCost: round2(alerts.reduce((s, a) => s + a.estimatedCost, 0)) };
    },
  },
  {
    name: 'validate_products',
    description: 'Validate a product catalog (structured products or CSV): missing SKU/name, negative stock/price/cost, and duplicate SKUs or barcodes. Returns a valid flag, per-product issues, and duplicate groups. Nothing is modified.',
    inputSchema: { type: 'object', properties: catalogProps },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: (args) => core.validateCatalog(resolveProducts(args)),
  },
  {
    name: 'check_order',
    description: 'Check an order against current stock without changing anything: builds the order total, reports per-SKU availability and shortages (sales orders), unknown SKUs, whether it can be fulfilled, and projected stock after shipment (sales) or receipt (purchase). Duplicate lines for one SKU are aggregated before checking.',
    inputSchema: { type: 'object', properties: {
      ...catalogProps,
      order: { type: 'object', description: 'Order to check.',
        properties: {
          type: { type: 'string', enum: ['sales', 'purchase'], description: 'sales deducts stock, purchase adds stock. Default sales.' },
          partner: { type: 'string', description: 'Customer or supplier name.' },
          lines: { type: 'array', description: 'Order lines.',
            items: { type: 'object', properties: {
              sku: { type: 'string' }, qty: { type: 'number' },
              unitPrice: { type: 'number' },
            }, required: ['sku', 'qty'] } },
        }, required: ['lines'] },
    }, required: ['order'] },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: (args) => core.checkOrder(resolveProducts(args), args.order),
  },
  {
    name: 'inventory_analytics',
    description: 'Dashboard analytics over products plus orders: SKU count, units, stock value at cost, low-stock count, sales and purchase totals (cancelled orders excluded), order counts by status, and top sellers by quantity. Orders need type (sales/purchase), status, total and lines with sku/qty.',
    inputSchema: { type: 'object', properties: {
      ...catalogProps,
      orders: { type: 'array', description: 'Sales/purchase orders.',
        items: { type: 'object', properties: {
          type: { type: 'string', enum: ['sales', 'purchase'] },
          status: { type: 'string', description: 'draft, confirmed, picking, shipped, delivered, received or cancelled.' },
          total: { type: 'number' },
          lines: { type: 'array', items: { type: 'object', properties: {
            sku: { type: 'string' }, qty: { type: 'number' },
            unitPrice: { type: 'number' },
          }, required: ['sku', 'qty'] } },
        }, required: ['type', 'lines'] } },
    } },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: (args) => {
      const a = core.analytics(resolveProducts(args), args.orders || []);
      return { ...a, stockValue: round2(a.stockValue),
        salesTotal: round2(a.salesTotal), purchaseTotal: round2(a.purchaseTotal), note: FUNNEL };
    },
  },
  {
    name: 'reorder_plan',
    description: 'Draft a purchase-order plan from low stock (structured products or CSV): one suggested line per low-stock product with quantity to reach twice its reorder point, unit cost and line estimate, plus the plan total. This is a draft for a human to approve; nothing is ordered.',
    inputSchema: { type: 'object', properties: {
      ...catalogProps,
      supplier: { type: 'string', description: 'Optional supplier name for the draft purchase order.' },
    } },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: (args) => {
      const suggestions = core.reorderSuggestions(resolveProducts(args));
      const lines = suggestions.map(s => ({ sku: s.sku, name: s.name, qty: s.suggestedQty,
        unitPrice: s.unitCost, lineTotal: s.estimatedCost }));
      return { supplier: args.supplier || '', lineCount: lines.length, lines,
        estimatedTotal: round2(lines.reduce((s, l) => s + l.lineTotal, 0)),
        note: 'Draft only — review before ordering. ' + FUNNEL };
    },
  },
];

function handle(msg) {
  const { id, method, params } = msg;
  const reply = result => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'stockpilot-mcp', version: '1.0.0' },
        instructions: 'Free inventory and order tools (read-only, products/orders or CSV in). ' + FUNNEL,
      });
    case 'ping': return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS.map(({ run, ...t }) => t) });
    case 'tools/call': {
      const tool = TOOLS.find(t => t.name === params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${params?.name}`);
      try {
        const out = tool.run(params.arguments || {});
        return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out, isError: false });
      } catch (e) {
        return reply({ content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
      }
    }
    default:
      if (id === undefined) return null; // notification
      return fail(-32601, `Method not found: ${method}`);
  }
}

if (require.main === module) {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        const out = handle(JSON.parse(line));
        if (out) process.stdout.write(JSON.stringify(out) + '\n');
      } catch (e) { console.error('stockpilot-mcp:', e.message); }
    }
  });
  console.error('stockpilot-mcp running on stdio');
}

module.exports = { TOOLS, handle };
