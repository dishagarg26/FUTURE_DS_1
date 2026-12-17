const assert = require("assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const vm = require("vm");
const { createServer } = require("../server");

const ROOT = path.resolve(__dirname, "..");

function assertExists(relPath) {
  const full = path.join(ROOT, relPath);
  assert.ok(fs.existsSync(full), `Missing required file: ${relPath}`);
}

function httpGet(port, urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port, path: urlPath }, (res) => {
      let body = "";
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
  });
}

async function run() {
  // 1. Required files check
  const required = [
    "README.md",
    "index.html",
    "package.json",
    "server.js",
    ".github/workflows/pages.yml",
    "sales.pbix",
    "salesdata.zip",
    "dashboard/index.html",
    "dashboard/styles.css",
    "dashboard/app.js",
    "dashboard/data.js",
    "data/processed/orders_enriched.csv",
    "data/processed/people.csv",
    "data/processed/returns.csv",
    "data/processed/kpi_summary.json",
    "docs/INSIGHTS.md",
    "powerbi/dax_measures.dax",
    "powerbi/power_query_cleanup.m",
    "powerbi/PBIX_Audit_and_Fix_Guide.md",
    "scripts/prepare_data.ps1"
  ];
  required.forEach(assertExists);

  // 2. Summary JSON & Dashboard payload consistency
  const summary = JSON.parse(fs.readFileSync(path.join(ROOT, "data/processed/kpi_summary.json"), "utf8"));
  assert.strictEqual(summary.row_counts.orders, 9994);
  assert.strictEqual(summary.row_counts.people, 4);
  assert.strictEqual(summary.row_counts.returns, 296);
  assert.strictEqual(summary.kpis.distinct_orders, 5009);

  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "dashboard/data.js"), "utf8"), ctx);
  const payload = ctx.window.SUPERSTORE_DATA;
  assert.ok(payload && Array.isArray(payload.rows), "SUPERSTORE_DATA.rows must be an array");
  assert.strictEqual(payload.rows.length, 9994);
  assert.strictEqual(payload.columns.length, 16);

  const sumSales = payload.rows.reduce((acc, r) => acc + r[10], 0);
  const sumProfit = payload.rows.reduce((acc, r) => acc + r[11], 0);
  assert.ok(Math.abs(sumSales - summary.kpis.total_sales) < 5, `Sales mismatch: ${sumSales} vs ${summary.kpis.total_sales}`);
  assert.ok(Math.abs(sumProfit - summary.kpis.total_profit) < 5, `Profit mismatch: ${sumProfit} vs ${summary.kpis.total_profit}`);

  // 3. HTTP Server integration check
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const rootRes = await httpGet(port, "/");
    assert.strictEqual(rootRes.status, 302);
    assert.strictEqual(rootRes.headers.location, "/dashboard/");

    const dashRes = await httpGet(port, "/dashboard/");
    assert.strictEqual(dashRes.status, 200);
    assert.ok(dashRes.body.includes("Superstore Sales Analytics"), "Dashboard HTML title missing");

    const jsRes = await httpGet(port, "/dashboard/app.js");
    assert.strictEqual(jsRes.status, 200);
    assert.ok(jsRes.body.includes("computeForecast"), "Dashboard JS forecast function missing");

    const missingRes = await httpGet(port, "/nonexistent-file");
    assert.strictEqual(missingRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  console.log("ALL PROJECT CHECKS PASSED (files, KPIs, data.js payload, HTTP server)");
}

run().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
