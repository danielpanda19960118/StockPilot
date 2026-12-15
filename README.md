# StockPilot MCP — free inventory & order tools for AI assistants

<!-- mcp-name: io.github.danielpanda19960118/stockpilot-mcp -->

A free, MIT-licensed [Model Context Protocol](https://modelcontextprotocol.io)
server that gives Claude, ChatGPT, Cursor and other MCP clients real
inventory tools. Zero dependencies, runs locally over stdio,
no data leaves your machine.

**Honest limits:** read-only computation on the products and orders you
pass in (structured data or CSV) — there is no database or account system
in this free server, and nothing is stored between calls. No
accounting/tax, shipping-carrier, or marketplace integrations;
single-currency totals; barcodes are plain text fields (a USB/Bluetooth
scanner-as-keyboard works). Reorder quantities are simple
twice-the-reorder-point suggestions for a human to approve, not demand
forecasting.

> Need warehouses, users, a purchase/sales order workflow (draft →
> confirmed → picking → shipped → delivered), CSV import/export UI and
> multi-tenant hosting for a whole team? That's the **StockPilot
> rental**: **https://stockpilot-demo-2re.pages.dev** — from $299/mo,
> with a 14-day paid pilot fully credited toward month one.

## Tools

| Tool | What it does |
|---|---|
| `analyze_inventory` | SKU count, units, stock value at cost, low-stock list, validation issues |
| `low_stock_alerts` | Products at/below reorder point, worst shortfall first, with suggested quantities |
| `validate_products` | Missing SKU/name, negative values, duplicate SKUs/barcodes |
| `check_order` | Can this sales/purchase order be fulfilled? Shortages, unknown SKUs, projected stock |
| `inventory_analytics` | Sales/purchase totals, orders by status, top sellers, stock value |
| `reorder_plan` | Draft purchase-order lines for low stock with estimated total |

All tools accept structured `products` or a `csv` string
(`sku,name,barcode,stock,reorder_point,price,cost,warehouse`).

## Install

```bash
npx -y stockpilot-mcp-server
```

Claude Code:

```bash
claude mcp add --transport stdio stockpilot -- npx -y stockpilot-mcp-server
```

Generic MCP client config:

```json
{
  "mcpServers": {
    "stockpilot": {
      "command": "npx",
      "args": ["-y", "stockpilot-mcp-server"]
    }
  }
}
```

Requires Node.js >= 18. No API keys, no environment variables.

## Example prompts

- "Here is my inventory CSV — what is low on stock and what should I reorder?"
- "Can we fulfil a sales order for 40 × SKU-100 and 5 × SKU-200 from current stock?"
- "Summarize sales, purchases and top sellers from these orders."

## Development

```bash
npm test
```

## License

MIT. The hosted StockPilot product is a separate commercial rental; this
free server is a genuinely useful subset, not a trial that phones home.
