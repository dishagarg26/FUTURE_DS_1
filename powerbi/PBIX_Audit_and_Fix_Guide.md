# Power BI (`sales.pbix`) Audit & Remediation Guide

This document catalogs every defect identified in the original [`sales.pbix`](../sales.pbix) report layout and data model, along with exact steps to resolve them in Power BI Desktop.

> **Note:** `sales.pbix` is preserved untouched in the repository root because `.pbix` archives contain binary VertiPaq `DataModel` and `SecurityBindings` signatures that must be updated via Power BI Desktop.

---

## 1. Data Model Fixes
1. **Remove duplicate & hidden Excel tables**
   - Original model contained 8 tables: `Orders`, `Orders$FilterDatabase`, `People`, `Returns`, `Orders (2)`, `Orders$FilterDatabase (2)`, `People (2)`, `Returns (2)`.
   - All visuals queried `Orders (2)` exclusively.
   - **Fix:** Apply [`power_query_cleanup.m`](power_query_cleanup.m) so only `Orders`, `People`, and `Returns` are loaded (selecting `Kind = "Sheet"`, never `FilterDatabase` named ranges).
2. **Establish relationships & Date table**
   - Add the `DateTable` calculated table from [`dax_measures.dax`](dax_measures.dax).
   - Create relationships:
     - `Orders[Order Date]` → `DateTable[Date]` (Many-to-One, Single)
     - `Orders[Region]` → `People[Region]` (Many-to-One, Single)
     - `Orders[Order ID]` → `Returns[Order ID]` (Many-to-One or One-to-One depending on deduplicating `Returns` by `Order ID`)

---

## 2. Visual & KPI Bug Fixes

| Visual (Original) | Defect Identified | Required Fix |
|---|---|---|
| Page 1 — Top-left Card (`Count of Sales: 5.825K`) | Used `Count`/`CountDistinct` (`Function: 2`) on `Sales` instead of `Sum` | Bind to `[Total Sales]` (`$2.30M`) |
| Page 1 — Top-right Card (`Sum of Discount: 1.56K`) | Summing discount percentages across rows is meaningless | Bind to `[Avg Discount %]` (`15.62%`) |
| Page 1 — `Count of Ship Mode by Segment` | Counts non-null rows rather than distinct orders | Use `[Order Count]` (`5,009`) or `[Total Sales]` |
| Page 1 — `Sum of Sales and Sum of Profit by Month` | Aggregates `Month` name across all years instead of continuous `Year-Month` | Use `DateTable[YearMonth]` sorted by `DateTable[YearMonthSort]` and enable **Analytics → Forecast** |
| Page 1 — `Sum of Sales by Sub-Category` | Only shows Sales, hiding unprofitable `Tables` (`-$17.73K`) and `Bookcases` (`-$3.47K`) | Add `[Total Profit]` and `[Profit Margin %]` tooltips / conditional formatting |
| Page 1 & 2 — Missing currency/unit formatting | Raw numbers lacked `$` / `%` formatting | Format `[Total Sales]` and `[Total Profit]` as `$#,##0` and margins/discounts as `0.0%` |
| Page 1 & 2 — Zero slicers / filters | Static report with no user filtering | Add slicers for `DateTable[Year]`, `Orders[Region]`, `Orders[Category]`, and `Orders[Segment]` |
| Page 2 — `Average of Sales by Day` | 31-row bar chart by day-of-month (`1–31`) has no actionable signal | Replace with **Top 10 / Bottom 10 Products by Profit** and **Discount Tier Profitability** |
| Page 2 — `Sum of Sales by State` | Bubble size encodes only Sales, masking Texas (`-$25.73K`) and Ohio (`-$16.97K`) losses | Color-code bubbles using diverging conditional formatting on `[Total Profit]` |

---

## 3. Dataset Alignment Note
- `salesdata.zip/superstore.xls` contains order dates from **`2011-01-04` to `2014-12-31`**.
- The original `Screenshot 2025-07-13 170434.png` displays years **`2014–2017`** with identical annual totals, indicating `Orders (2)` inside `sales.pbix` came from a +3-year shifted Superstore file.
- Re-pointing Power Query to `data\raw\superstore.xls` reconciles the `.pbix` report with the committed dataset.
