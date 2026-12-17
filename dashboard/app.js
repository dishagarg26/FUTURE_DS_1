(function () {
  "use strict";

  const payload = window.SUPERSTORE_DATA;
  if (!payload || !Array.isArray(payload.rows)) {
    document.body.innerHTML = "<p style='padding:24px;font-family:sans-serif'>Dataset not loaded. Run <code>scripts/prepare_data.ps1</code> first.</p>";
    return;
  }

  // Column indices: ["ym","y","cat","sub","reg","st","seg","ship","discTier","ret","s","p","q","d","oid","prod"]
  const IDX = {
    ym: 0, y: 1, cat: 2, sub: 3, reg: 4, st: 5, seg: 6, ship: 7,
    discTier: 8, ret: 9, s: 10, p: 11, q: 12, d: 13, oid: 14, prod: 15
  };

  const rows = payload.rows;
  const managers = (payload.meta && payload.meta.regional_managers) || {};
  const tooltip = document.getElementById("tooltip");

  const filters = {
    y: document.getElementById("filterYear"),
    reg: document.getElementById("filterRegion"),
    cat: document.getElementById("filterCategory"),
    seg: document.getElementById("filterSegment"),
    ship: document.getElementById("filterShip")
  };

  let activeProductTab = "topSales";

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtMoney(val, compact = true) {
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : "";
    if (compact) {
      if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
      if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(2)}K`;
    }
    return `${sign}$${abs.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function fmtInt(val) {
    return Math.round(val).toLocaleString();
  }

  function fmtPct(val) {
    return `${val.toFixed(2)}%`;
  }

  function populateSelect(selectEl, values, sortNumeric) {
    const sorted = Array.from(values).sort((a, b) => sortNumeric ? a - b : String(a).localeCompare(String(b)));
    for (const v of sorted) {
      const opt = document.createElement("option");
      opt.value = String(v);
      opt.textContent = String(v);
      selectEl.appendChild(opt);
    }
  }

  function initFilters() {
    const sets = { y: new Set(), reg: new Set(), cat: new Set(), seg: new Set(), ship: new Set() };
    for (const r of rows) {
      sets.y.add(r[IDX.y]);
      sets.reg.add(r[IDX.reg]);
      sets.cat.add(r[IDX.cat]);
      sets.seg.add(r[IDX.seg]);
      sets.ship.add(r[IDX.ship]);
    }
    populateSelect(filters.y, sets.y, true);
    populateSelect(filters.reg, sets.reg, false);
    populateSelect(filters.cat, sets.cat, false);
    populateSelect(filters.seg, sets.seg, false);
    populateSelect(filters.ship, sets.ship, false);

    Object.values(filters).forEach((el) => el.addEventListener("change", render));
    document.getElementById("resetFilters").addEventListener("click", () => {
      Object.values(filters).forEach((el) => { el.value = "ALL"; });
      render();
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        activeProductTab = btn.dataset.tab;
        render();
      });
    });

    const dr = payload.meta && payload.meta.date_range;
    if (dr) {
      document.getElementById("dateRangeBadge").textContent = `${dr.min} to ${dr.max}`;
    }
  }

  function getFilteredRows() {
    const yVal = filters.y.value;
    const regVal = filters.reg.value;
    const catVal = filters.cat.value;
    const segVal = filters.seg.value;
    const shipVal = filters.ship.value;

    return rows.filter((r) =>
      (yVal === "ALL" || String(r[IDX.y]) === yVal) &&
      (regVal === "ALL" || r[IDX.reg] === regVal) &&
      (catVal === "ALL" || r[IDX.cat] === catVal) &&
      (segVal === "ALL" || r[IDX.seg] === segVal) &&
      (shipVal === "ALL" || r[IDX.ship] === shipVal)
    );
  }

  function addGroup(map, key, r) {
    let g = map.get(key);
    if (!g) {
      g = { key, sales: 0, profit: 0, qty: 0, discSum: 0, rows: 0, orders: new Set(), returnedOrders: new Set() };
      map.set(key, g);
    }
    g.sales += r[IDX.s];
    g.profit += r[IDX.p];
    g.qty += r[IDX.q];
    g.discSum += r[IDX.d];
    g.rows += 1;
    g.orders.add(r[IDX.oid]);
    if (r[IDX.ret] === 1) g.returnedOrders.add(r[IDX.oid]);
  }

  function nextYearMonth(ym, step) {
    const [yr, mo] = ym.split("-").map(Number);
    const totalMonths = yr * 12 + (mo - 1) + step;
    const ny = Math.floor(totalMonths / 12);
    const nm = (totalMonths % 12) + 1;
    return `${ny}-${String(nm).padStart(2, "0")}`;
  }

  // Linear regression + multiplicative seasonal index forecast for next 6 months
  function computeForecast(monthlySeries, horizon = 6) {
    const n = monthlySeries.length;
    if (n < 3) return [];

    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    for (let i = 0; i < n; i++) {
      const y = monthlySeries[i].sales;
      sumX += i;
      sumY += y;
      sumXY += i * y;
      sumXX += i * i;
    }
    const denom = n * sumXX - sumX * sumX;
    const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
    const intercept = (sumY - slope * sumX) / n;

    // Seasonal indices per calendar month (1..12) if enough history
    const monthRatios = Array.from({ length: 12 }, () => []);
    for (let i = 0; i < n; i++) {
      const trend = Math.max(intercept + slope * i, 1);
      const mIdx = Number(monthlySeries[i].ym.split("-")[1]) - 1;
      monthRatios[mIdx].push(monthlySeries[i].sales / trend);
    }
    const seasonalIdx = monthRatios.map((arr) =>
      arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 1
    );

    // Compute residual std dev for simple uncertainty band
    let sqErr = 0;
    for (let i = 0; i < n; i++) {
      const mIdx = Number(monthlySeries[i].ym.split("-")[1]) - 1;
      const fitted = Math.max((intercept + slope * i) * (n >= 12 ? seasonalIdx[mIdx] : 1), 0);
      const err = monthlySeries[i].sales - fitted;
      sqErr += err * err;
    }
    const stdErr = Math.sqrt(sqErr / Math.max(n - 2, 1));

    const lastYm = monthlySeries[n - 1].ym;
    const out = [];
    for (let k = 1; k <= horizon; k++) {
      const ym = nextYearMonth(lastYm, k);
      const mIdx = Number(ym.split("-")[1]) - 1;
      const base = Math.max(intercept + slope * (n - 1 + k), 0);
      const factor = n >= 12 ? seasonalIdx[mIdx] : 1;
      const pred = Math.max(base * factor, 0);
      out.push({
        ym,
        sales: pred,
        low: Math.max(pred - stdErr, 0),
        high: pred + stdErr
      });
    }
    return out;
  }

  function showTip(evt, html) {
    tooltip.innerHTML = html;
    tooltip.style.display = "block";
    const x = Math.min(evt.clientX + 14, window.innerWidth - 270);
    const y = Math.min(evt.clientY + 14, window.innerHeight - 120);
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
  }

  function hideTip() {
    tooltip.style.display = "none";
  }

  function renderTrendChart(monthlySeries, forecastSeries) {
    const container = document.getElementById("trendChart");
    if (monthlySeries.length === 0) {
      container.innerHTML = "<p class='card-subtitle'>No monthly data for selection.</p>";
      return;
    }

    const W = 760, H = 310;
    const pad = { top: 20, right: 24, bottom: 48, left: 62 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const allPoints = monthlySeries.length + forecastSeries.length;
    const allVals = [
      ...monthlySeries.map((d) => d.sales),
      ...monthlySeries.map((d) => d.profit),
      ...forecastSeries.map((d) => d.high)
    ];
    const minY = Math.min(0, ...allVals);
    const maxY = Math.max(100, ...allVals) * 1.08;

    const xOf = (i) => pad.left + (allPoints <= 1 ? plotW / 2 : (i / (allPoints - 1)) * plotW);
    const yOf = (v) => pad.top + ((maxY - v) / (maxY - minY)) * plotH;

    const salesPts = monthlySeries.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d.sales).toFixed(1)}`).join(" ");
    const profitPts = monthlySeries.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d.profit).toFixed(1)}`).join(" ");

    let forecastLine = "";
    let bandPoly = "";
    if (forecastSeries.length > 0) {
      const lastIdx = monthlySeries.length - 1;
      const lastPt = `${xOf(lastIdx).toFixed(1)},${yOf(monthlySeries[lastIdx].sales).toFixed(1)}`;
      const fPts = forecastSeries.map((d, k) => `${xOf(lastIdx + 1 + k).toFixed(1)},${yOf(d.sales).toFixed(1)}`);
      forecastLine = `<polyline fill="none" stroke="#0ea5e9" stroke-width="2.4" stroke-dasharray="6,4" points="${lastPt} ${fPts.join(" ")}" />`;

      const topPts = [lastPt, ...forecastSeries.map((d, k) => `${xOf(lastIdx + 1 + k).toFixed(1)},${yOf(d.high).toFixed(1)}`)];
      const botPts = [...forecastSeries].reverse().map((d, k) => {
        const idx = lastIdx + forecastSeries.length - k;
        return `${xOf(idx).toFixed(1)},${yOf(d.low).toFixed(1)}`;
      });
      botPts.push(lastPt);
      bandPoly = `<polygon fill="rgba(14,165,233,0.14)" points="${topPts.concat(botPts).join(" ")}" />`;
    }

    // Y gridlines
    let gridHtml = "";
    const ticks = 5;
    for (let t = 0; t <= ticks; t++) {
      const val = minY + ((maxY - minY) * t) / ticks;
      const y = yOf(val);
      gridHtml += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3,3" />`;
      gridHtml += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${fmtMoney(val)}</text>`;
    }

    // Zero baseline if minY < 0
    if (minY < 0) {
      const zy = yOf(0);
      gridHtml += `<line x1="${pad.left}" y1="${zy}" x2="${W - pad.right}" y2="${zy}" stroke="#94a3b8" stroke-width="1" />`;
    }

    // X labels
    const combinedLabels = [...monthlySeries.map((d) => d.ym), ...forecastSeries.map((d) => d.ym)];
    const step = Math.max(1, Math.ceil(combinedLabels.length / 10));
    let xLabelsHtml = "";
    for (let i = 0; i < combinedLabels.length; i += step) {
      const x = xOf(i);
      xLabelsHtml += `<text x="${x}" y="${H - 18}" text-anchor="middle" font-size="10.5" fill="#64748b">${combinedLabels[i]}</text>`;
    }

    // Forecast separator
    let sepHtml = "";
    if (forecastSeries.length > 0) {
      const sx = xOf(monthlySeries.length - 1);
      sepHtml = `<line x1="${sx}" y1="${pad.top}" x2="${sx}" y2="${H - pad.bottom}" stroke="#94a3b8" stroke-dasharray="4,4" />`;
    }

    // Interactive hover circles
    let dotsHtml = "";
    monthlySeries.forEach((d, i) => {
      const cx = xOf(i).toFixed(1);
      const cy = yOf(d.sales).toFixed(1);
      const py = yOf(d.profit).toFixed(1);
      dotsHtml += `<circle cx="${cx}" cy="${cy}" r="4.5" fill="#0f4c81" opacity="0.85" class="trend-dot" data-kind="actual" data-ym="${d.ym}" data-sales="${d.sales}" data-profit="${d.profit}" data-orders="${d.orders.size}" />`;
      dotsHtml += `<circle cx="${cx}" cy="${py}" r="3.5" fill="#059669" opacity="0.85" class="trend-dot" data-kind="actual" data-ym="${d.ym}" data-sales="${d.sales}" data-profit="${d.profit}" data-orders="${d.orders.size}" />`;
    });
    forecastSeries.forEach((d, k) => {
      const cx = xOf(monthlySeries.length + k).toFixed(1);
      const cy = yOf(d.sales).toFixed(1);
      dotsHtml += `<circle cx="${cx}" cy="${cy}" r="4.5" fill="#0ea5e9" stroke="#fff" stroke-width="1.5" class="trend-dot" data-kind="forecast" data-ym="${d.ym}" data-sales="${d.sales}" data-low="${d.low}" data-high="${d.high}" />`;
    });

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly sales and profit trend with forecast">
        ${gridHtml}
        ${sepHtml}
        ${bandPoly}
        <polyline fill="none" stroke="#0f4c81" stroke-width="2.4" points="${salesPts}" />
        <polyline fill="none" stroke="#059669" stroke-width="2.2" points="${profitPts}" />
        ${forecastLine}
        ${dotsHtml}
        ${xLabelsHtml}
      </svg>
    `;

    container.querySelectorAll(".trend-dot").forEach((el) => {
      el.addEventListener("mousemove", (evt) => {
        const kind = el.dataset.kind;
        if (kind === "actual") {
          const s = Number(el.dataset.sales);
          const p = Number(el.dataset.profit);
          const m = s !== 0 ? (p / s) * 100 : 0;
          showTip(evt, `<strong>${el.dataset.ym} (Actual)</strong><br>Sales: ${fmtMoney(s, false)}<br>Profit: ${fmtMoney(p, false)} (${fmtPct(m)})<br>Orders: ${el.dataset.orders}`);
        } else {
          showTip(evt, `<strong>${el.dataset.ym} (Forecast)</strong><br>Projected Sales: ${fmtMoney(Number(el.dataset.sales), false)}<br>Band: ${fmtMoney(Number(el.dataset.low))} – ${fmtMoney(Number(el.dataset.high))}`);
        }
      });
      el.addEventListener("mouseleave", hideTip);
    });
  }

  function renderSubCategoryChart(subList) {
    const container = document.getElementById("subCategoryChart");
    if (subList.length === 0) {
      container.innerHTML = "<p class='card-subtitle'>No sub-category data for selection.</p>";
      return;
    }

    const rowH = 25;
    const pad = { top: 14, right: 86, bottom: 26, left: 108 };
    const W = 620;
    const H = pad.top + pad.bottom + subList.length * rowH;
    const plotW = W - pad.left - pad.right;

    const minP = Math.min(0, ...subList.map((d) => d.profit));
    const maxP = Math.max(100, ...subList.map((d) => d.profit));
    const span = Math.max(maxP - minP, 1);
    const zeroX = pad.left + ((0 - minP) / span) * plotW;
    const xOf = (v) => pad.left + ((v - minP) / span) * plotW;

    let bars = "";
    subList.forEach((d, idx) => {
      const y = pad.top + idx * rowH + 4;
      const bh = rowH - 8;
      const xVal = xOf(d.profit);
      const bx = Math.min(zeroX, xVal);
      const bw = Math.max(Math.abs(xVal - zeroX), 2);
      const color = d.profit >= 0 ? "#059669" : "#dc2626";
      const margin = d.sales !== 0 ? (d.profit / d.sales) * 100 : 0;

      bars += `<text x="${pad.left - 8}" y="${y + bh - 3}" text-anchor="end" font-size="11.5" fill="#0f172a">${esc(d.key)}</text>`;
      bars += `<rect x="${bx.toFixed(1)}" y="${y}" width="${bw.toFixed(1)}" height="${bh}" rx="3" fill="${color}" opacity="0.9" class="sub-bar" data-sub="${esc(d.key)}" data-sales="${d.sales}" data-profit="${d.profit}" data-margin="${margin}" data-qty="${d.qty}" />`;
      const labelX = d.profit >= 0 ? xVal + 6 : zeroX + 6;
      bars += `<text x="${labelX.toFixed(1)}" y="${y + bh - 3}" font-size="10.5" font-weight="600" fill="${color}">${fmtMoney(d.profit)}</text>`;
    });

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sub-category profit bar chart">
        <line x1="${zeroX.toFixed(1)}" y1="${pad.top}" x2="${zeroX.toFixed(1)}" y2="${H - pad.bottom}" stroke="#94a3b8" stroke-width="1.2" />
        ${bars}
      </svg>
    `;

    container.querySelectorAll(".sub-bar").forEach((el) => {
      el.addEventListener("mousemove", (evt) => {
        showTip(evt, `<strong>${esc(el.dataset.sub)}</strong><br>Sales: ${fmtMoney(Number(el.dataset.sales), false)}<br>Profit: ${fmtMoney(Number(el.dataset.profit), false)} (${Number(el.dataset.margin).toFixed(2)}%)<br>Units: ${fmtInt(Number(el.dataset.qty))}`);
      });
      el.addEventListener("mouseleave", hideTip);
    });
  }

  function renderTables(catMap, discMap, regMap, stateMap, prodMap) {
    // Category table
    const cats = Array.from(catMap.values()).sort((a, b) => b.sales - a.sales);
    const totalSales = cats.reduce((s, c) => s + c.sales, 0) || 1;
    document.getElementById("categoryTableWrap").innerHTML = `
      <table>
        <thead><tr><th>Category</th><th class="num">Sales</th><th class="num">Share</th><th class="num">Profit</th><th class="num">Margin</th></tr></thead>
        <tbody>
          ${cats.map((c) => {
            const m = c.sales ? (c.profit / c.sales) * 100 : 0;
            const cls = m >= 10 ? "pos" : m > 0 ? "warn" : "neg";
            return `<tr>
              <td><strong>${esc(c.key)}</strong></td>
              <td class="num">${fmtMoney(c.sales)}</td>
              <td class="num">${fmtPct((c.sales / totalSales) * 100)}</td>
              <td class="num">${fmtMoney(c.profit)}</td>
              <td class="num"><span class="pill ${cls}">${fmtPct(m)}</span></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    `;

    // Discount tiers table
    const tierOrder = ["No Discount (0%)", "Moderate (1-20%)", "High (>20%)"];
    const tiers = tierOrder.filter((k) => discMap.has(k)).map((k) => discMap.get(k));
    document.getElementById("discountTableWrap").innerHTML = `
      <table>
        <thead><tr><th>Discount Tier</th><th class="num">Lines</th><th class="num">Sales</th><th class="num">Net Profit</th><th class="num">Margin</th></tr></thead>
        <tbody>
          ${tiers.map((t) => {
            const m = t.sales ? (t.profit / t.sales) * 100 : 0;
            const cls = t.profit >= 0 ? "pos" : "neg";
            return `<tr>
              <td><strong>${esc(t.key)}</strong></td>
              <td class="num">${fmtInt(t.rows)}</td>
              <td class="num">${fmtMoney(t.sales)}</td>
              <td class="num"><span class="pill ${cls}">${fmtMoney(t.profit)}</span></td>
              <td class="num">${fmtPct(m)}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    `;

    // Regional table (with People managers + Return Rate)
    const regs = Array.from(regMap.values()).sort((a, b) => b.sales - a.sales);
    document.getElementById("regionTableWrap").innerHTML = `
      <table>
        <thead><tr><th>Region</th><th>Manager</th><th class="num">Sales</th><th class="num">Profit</th><th class="num">Margin</th><th class="num">Return %</th></tr></thead>
        <tbody>
          ${regs.map((g) => {
            const m = g.sales ? (g.profit / g.sales) * 100 : 0;
            const rr = g.orders.size ? (g.returnedOrders.size / g.orders.size) * 100 : 0;
            return `<tr>
              <td><strong>${esc(g.key)}</strong></td>
              <td>${esc(managers[g.key] || "—")}</td>
              <td class="num">${fmtMoney(g.sales)}</td>
              <td class="num">${fmtMoney(g.profit)}</td>
              <td class="num"><span class="pill ${m >= 10 ? "pos" : "warn"}">${fmtPct(m)}</span></td>
              <td class="num">${fmtPct(rr)}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    `;

    // Top 3 Profitable vs Bottom 3 Loss States
    const states = Array.from(stateMap.values());
    const topStates = [...states].sort((a, b) => b.profit - a.profit).slice(0, 3);
    const botStates = [...states].sort((a, b) => a.profit - b.profit).slice(0, 3).filter((s) => s.profit < 0);
    const combinedStates = [...topStates, ...botStates];

    document.getElementById("stateTableWrap").innerHTML = `
      <table>
        <thead><tr><th>Key States (Top 3 &amp; Bottom Losses)</th><th class="num">Sales</th><th class="num">Profit</th><th class="num">Margin</th></tr></thead>
        <tbody>
          ${combinedStates.map((st) => {
            const m = st.sales ? (st.profit / st.sales) * 100 : 0;
            const cls = st.profit >= 0 ? "pos" : "neg";
            return `<tr>
              <td><strong>${esc(st.key)}</strong></td>
              <td class="num">${fmtMoney(st.sales)}</td>
              <td class="num"><span class="pill ${cls}">${fmtMoney(st.profit)}</span></td>
              <td class="num">${fmtPct(m)}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    `;

    // Product Leaderboard
    const prods = Array.from(prodMap.values());
    let picked;
    if (activeProductTab === "topSales") {
      picked = [...prods].sort((a, b) => b.sales - a.sales).slice(0, 10);
    } else if (activeProductTab === "topProfit") {
      picked = [...prods].sort((a, b) => b.profit - a.profit).slice(0, 10);
    } else {
      picked = [...prods].sort((a, b) => a.profit - b.profit).slice(0, 10);
    }

    document.getElementById("productTableWrap").innerHTML = `
      <table>
        <thead><tr><th>#</th><th>Product Name</th><th class="num">Orders</th><th class="num">Units</th><th class="num">Sales</th><th class="num">Profit</th><th class="num">Margin</th></tr></thead>
        <tbody>
          ${picked.map((pr, idx) => {
            const m = pr.sales ? (pr.profit / pr.sales) * 100 : 0;
            const cls = pr.profit >= 0 ? "pos" : "neg";
            return `<tr>
              <td>${idx + 1}</td>
              <td>${esc(pr.key)}</td>
              <td class="num">${fmtInt(pr.orders.size)}</td>
              <td class="num">${fmtInt(pr.qty)}</td>
              <td class="num">${fmtMoney(pr.sales, false)}</td>
              <td class="num"><span class="pill ${cls}">${fmtMoney(pr.profit, false)}</span></td>
              <td class="num">${fmtPct(m)}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    `;
  }

  function renderInsights(filtered, subList, discMap, forecastSeries) {
    const ul = document.getElementById("insightsList");
    if (filtered.length === 0) {
      ul.innerHTML = "<li>No transactions match the current filter combination.</li>";
      return;
    }

    const totalSales = filtered.reduce((s, r) => s + r[IDX.s], 0);
    const totalProfit = filtered.reduce((s, r) => s + r[IDX.p], 0);
    const lossSubs = subList.filter((s) => s.profit < 0);
    const bestSub = subList[0];
    const highDisc = discMap.get("High (>20%)");
    const forecastTotal = forecastSeries.reduce((s, f) => s + f.sales, 0);

    const bullets = [];
    if (bestSub) {
      bullets.push(`<strong>Top Profit Driver:</strong> <em>${esc(bestSub.key)}</em> leads profitability at <strong>${fmtMoney(bestSub.profit)}</strong> (${fmtPct(bestSub.sales ? (bestSub.profit / bestSub.sales) * 100 : 0)} margin).`);
    }
    if (lossSubs.length > 0) {
      const lossNames = lossSubs.slice(-3).reverse().map((s) => `${esc(s.key)} (${fmtMoney(s.profit)})`).join(", ");
      bullets.push(`<strong>Unprofitable Sub-Categories:</strong> ${lossNames} are net loss-makers under the active filter.`);
    } else {
      bullets.push(`<strong>Profitability Health:</strong> Overall margin is <strong>${fmtPct(totalSales ? (totalProfit / totalSales) * 100 : 0)}</strong> with no loss-making sub-categories in this slice.`);
    }
    if (highDisc) {
      bullets.push(`<strong>Discount Risk (&gt;20%):</strong> ${fmtInt(highDisc.rows)} discounted line items generated <strong>${fmtMoney(highDisc.profit)}</strong> net profit (${fmtPct(highDisc.sales ? (highDisc.profit / highDisc.sales) * 100 : 0)} margin).`);
    }
    if (forecastSeries.length > 0) {
      bullets.push(`<strong>6-Month Sales Forecast:</strong> Projected revenue over ${forecastSeries[0].ym} to ${forecastSeries[forecastSeries.length - 1].ym} is <strong>${fmtMoney(forecastTotal)}</strong>.`);
    }
    ul.innerHTML = bullets.map((b) => `<li>${b}</li>`).join("");
  }

  function render() {
    const filtered = getFilteredRows();
    document.getElementById("rowCountBadge").textContent = `${fmtInt(filtered.length)} line items`;

    let totalSales = 0, totalProfit = 0, totalQty = 0, discSum = 0, highDiscProfit = 0;
    const orders = new Set();
    const returnedOrders = new Set();
    const monthMap = new Map();
    const catMap = new Map();
    const subMap = new Map();
    const regMap = new Map();
    const stateMap = new Map();
    const discMap = new Map();
    const prodMap = new Map();

    for (const r of filtered) {
      totalSales += r[IDX.s];
      totalProfit += r[IDX.p];
      totalQty += r[IDX.q];
      discSum += r[IDX.d];
      if (r[IDX.d] > 0.2) highDiscProfit += r[IDX.p];
      orders.add(r[IDX.oid]);
      if (r[IDX.ret] === 1) returnedOrders.add(r[IDX.oid]);

      addGroup(monthMap, r[IDX.ym], r);
      addGroup(catMap, r[IDX.cat], r);
      addGroup(subMap, r[IDX.sub], r);
      addGroup(regMap, r[IDX.reg], r);
      addGroup(stateMap, r[IDX.st], r);
      addGroup(discMap, r[IDX.discTier], r);
      addGroup(prodMap, r[IDX.prod], r);
    }

    const marginPct = totalSales ? (totalProfit / totalSales) * 100 : 0;
    const aov = orders.size ? totalSales / orders.size : 0;
    const avgDisc = filtered.length ? (discSum / filtered.length) * 100 : 0;
    const retRate = orders.size ? (returnedOrders.size / orders.size) * 100 : 0;

    document.getElementById("kpiSales").textContent = fmtMoney(totalSales);
    document.getElementById("kpiAov").textContent = `Avg Order Value: ${fmtMoney(aov, false)}`;
    document.getElementById("kpiProfit").textContent = fmtMoney(totalProfit);
    document.getElementById("kpiMargin").textContent = `Profit Margin: ${fmtPct(marginPct)}`;
    document.getElementById("kpiOrders").textContent = fmtInt(orders.size);
    document.getElementById("kpiQty").textContent = `Units Sold: ${fmtInt(totalQty)}`;
    document.getElementById("kpiDiscount").textContent = fmtPct(avgDisc);
    document.getElementById("kpiHighDisc").textContent = `>20% Disc Profit: ${fmtMoney(highDiscProfit)}`;
    document.getElementById("kpiReturnRate").textContent = fmtPct(retRate);
    document.getElementById("kpiReturnedOrders").textContent = `Returned Orders: ${fmtInt(returnedOrders.size)}`;

    const monthlySeries = Array.from(monthMap.values()).sort((a, b) => a.key.localeCompare(b.key)).map((m) => ({
      ym: m.key, sales: m.sales, profit: m.profit, orders: m.orders
    }));
    const forecastSeries = computeForecast(monthlySeries, 6);
    const subList = Array.from(subMap.values()).sort((a, b) => b.profit - a.profit);

    renderTrendChart(monthlySeries, forecastSeries);
    renderSubCategoryChart(subList);
    renderTables(catMap, discMap, regMap, stateMap, prodMap);
    renderInsights(filtered, subList, discMap, forecastSeries);
  }

  initFilters();
  render();
})();
