# Executive Business Insights & Recommendations

Analysis of `salesdata.zip/superstore.xls` (`9,994` order lines, `5,009` distinct orders, `2011-01-04` to `2014-12-31`).

---

## 1. Category & Sub-Category Profitability

| Category | Orders (Lines) | Sales | Profit | Margin | Units |
|---|---:|---:|---:|---:|---:|
| **Technology** | 1,847 | $836,154.03 | $145,454.95 | **17.40%** | 6,939 |
| **Office Supplies** | 6,026 | $719,047.03 | $122,490.80 | **17.04%** | 22,906 |
| **Furniture** | 2,121 | $741,999.80 | $18,451.27 | **2.49%** | 8,028 |

- **Key Finding:** Furniture accounts for **32.3%** of total revenue but only **6.4%** of total profit.
- **Loss-Making Sub-Categories:**
  - `Tables`: **$206,965.53** sales, **-$17,725.48** profit (**-8.56%** margin)
  - `Bookcases`: **$114,880.00** sales, **-$3,472.56** profit (**-3.02%** margin)
  - `Supplies`: **$46,673.54** sales, **-$1,189.10** profit (**-2.55%** margin)
- **Top Profit Engines:** `Copiers` (**$55,617.82**, 37.20% margin), `Phones` (**$44,515.73**, 13.49%), `Accessories` (**$41,936.64**, 25.05%), and `Paper` (**$34,053.57**, 43.39%).

---

## 2. Discounting Impact (Primary Profit Leak)
- **4,798** line items carry `0%` discount.
- **1,871** line items (`18.7%` of all transactions) are unprofitable, losing **-$156,131.29** combined.
- **1,393** line items with `Discount > 20%` generate **-$135,376.06** in net profit—representing **86.7% of total dollar losses** across the business.
- **Recommendation:** Cap promotional discounts at `<= 20%` (especially on Furniture and `Tables`/`Bookcases`) and require manager sign-off for deeper markdowns.

---

## 3. Regional, State & Segment Performance

| Region | Regional Manager | Sales | Profit | Margin |
|---|---|---:|---:|---:|
| **West** | Anna Andreadi | $725,457.82 | $108,418.45 | 14.94% |
| **East** | Chuck Magee | $678,781.24 | $91,522.78 | 13.48% |
| **Central** | Kelly Williams | $501,239.89 | $39,706.36 | 7.92% |
| **South** | Cassandra Brandow | $391,721.91 | $46,749.43 | 11.93% |

- **Central Region Lag:** Central generates $109.5K more sales than South yet delivers **$7.04K less profit** (7.92% vs. 11.93% margin), driven heavily by Texas and Illinois discounting.
- **Top Profitable States:** California (**+$76,381.39**), New York (**+$74,038.55**), Washington (**+$33,402.65**).
- **Bottom Loss States:** Texas (**-$25,729.36** on $170.19K sales), Ohio (**-$16,971.38**), Pennsylvania (**-$15,559.96**), Illinois (**-$12,607.89**), North Carolina (**-$7,490.91**).
- **Customer Segments:** Consumer leads volume (**$1,161.40K**, 11.55% margin), followed by Corporate (**$706.15K**, 13.03%) and Home Office (**$429.65K**, **14.03%** highest margin).

---

## 4. Seasonality & Operational Fulfilment
- **Year-over-Year Growth:** Sales grew from **$484.25K** (2011) → **$470.53K** (2012) → **$608.47K** (2013) → **$733.95K** (2014), a **+51.6%** cumulative expansion from 2011 to 2014.
- **Q4 Peak:** September (**$309.77K**), November (**$349.12K**), and December (**$332.18K**) account for **43.1%** of annual revenue.
- **Shipping Mix & Returns:** Standard Class carries **59.12%** of sales (`$1,358.22K`, 12.08% margin), while First Class achieves the highest margin (**13.93%**). Overall return rate is **5.91%** (`296` of `5,009` distinct orders).
