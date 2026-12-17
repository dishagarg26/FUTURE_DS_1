<#
.SYNOPSIS
    Extracts superstore.xls from salesdata.zip, cleans and enriches the tables,
    runs data quality checks, and exports CSVs + aggregated JSON for reporting.
#>
[CmdletBinding()]
param(
    [string]$RepoRoot = ""
)

if (-not $RepoRoot) {
    $RepoRoot = Split-Path -Parent $PSScriptRoot
}

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$zipPath = Join-Path $RepoRoot "salesdata.zip"
$rawDir = Join-Path $RepoRoot "data\raw"
$procDir = Join-Path $RepoRoot "data\processed"
$dashDataPath = Join-Path $RepoRoot "dashboard\data.js"

New-Item -ItemType Directory -Force -Path $rawDir, $procDir, (Split-Path -Parent $dashDataPath) | Out-Null

# 1. Extract superstore.xls from salesdata.zip
$xlsPath = Join-Path $rawDir "superstore.xls"
$zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    $entry = $zip.GetEntry("superstore.xls")
    if (-not $entry) { throw "superstore.xls not found inside $zipPath" }
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $xlsPath, $true)
}
finally {
    $zip.Dispose()
}

# 2. Read sheets via ACE OLEDB
$connStr = "Provider=Microsoft.ACE.OLEDB.16.0;Data Source=$xlsPath;Extended Properties='Excel 8.0;HDR=YES;IMEX=1'"
$conn = New-Object System.Data.OleDb.OleDbConnection($connStr)
$conn.Open()

function Read-Sheet($sheetName) {
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "SELECT * FROM [$sheetName]"
    $da = New-Object System.Data.OleDb.OleDbDataAdapter($cmd)
    $dt = New-Object System.Data.DataTable
    [void]$da.Fill($dt)
    return ,$dt
}

try {
    $dtOrders  = Read-Sheet "Orders$"
    $dtPeople  = Read-Sheet "People$"
    $dtReturns = Read-Sheet "Returns$"
}
finally {
    $conn.Close()
}

# 3. Build lookup maps for People (Region -> Manager) and Returns (Order ID -> Yes)
$managerByRegion = @{}
foreach ($r in $dtPeople.Rows) {
    $reg = ([string]$r["Region"]).Trim()
    $mgr = ([string]$r["Person"]).Trim()
    if ($reg) { $managerByRegion[$reg] = $mgr }
}

$returnedOrders = New-Object System.Collections.Generic.HashSet[string]
foreach ($r in $dtReturns.Rows) {
    $oid = ([string]$r["Order ID"]).Trim()
    if ($oid -and ([string]$r["Returned"]).Trim() -eq "Yes") {
        [void]$returnedOrders.Add($oid)
    }
}

# Export clean People & Returns CSVs
$dtPeople | Export-Csv -Path (Join-Path $procDir "people.csv") -NoTypeInformation -Encoding UTF8
$dtReturns | Export-Csv -Path (Join-Path $procDir "returns.csv") -NoTypeInformation -Encoding UTF8

# 4. Clean and enrich Orders
$cleanRows = New-Object System.Collections.Generic.List[object]
$compactRecords = New-Object System.Collections.Generic.List[object]

$nullCount = 0
$negProfitCount = 0
$negProfitSum = 0.0
$highDiscCount = 0
$highDiscProfit = 0.0
$totalSales = 0.0
$totalProfit = 0.0
$totalQty = 0
$totalDiscountSum = 0.0
$distinctOrderIds = New-Object System.Collections.Generic.HashSet[string]
$distinctReturnedInOrders = New-Object System.Collections.Generic.HashSet[string]
$productStats = @{}

foreach ($r in $dtOrders.Rows) {
    $rowId = [int]$r["Row ID"]
    $orderId = ([string]$r["Order ID"]).Trim()
    $orderDate = [datetime]$r["Order Date"]
    $shipDate = [datetime]$r["Ship Date"]
    $shipMode = ([string]$r["Ship Mode"]).Trim()
    $customerId = ([string]$r["Customer ID"]).Trim()
    $customerName = ([string]$r["Customer Name"]).Trim()
    $segment = ([string]$r["Segment"]).Trim()
    $country = ([string]$r["Country"]).Trim()
    $city = ([string]$r["City"]).Trim()
    $state = ([string]$r["State"]).Trim()
    $postalCode = if ($r["Postal Code"] -is [DBNull]) { "" } else { ([int]$r["Postal Code"]).ToString("00000") }
    $region = ([string]$r["Region"]).Trim()
    $productId = ([string]$r["Product ID"]).Trim()
    $category = ([string]$r["Category"]).Trim()
    $subCategory = ([string]$r["Sub-Category"]).Trim()
    $productName = ([string]$r["Product Name"]).Trim()
    $sales = [math]::Round([double]$r["Sales"], 4)
    $quantity = [int]$r["Quantity"]
    $discount = [math]::Round([double]$r["Discount"], 4)
    $profit = [math]::Round([double]$r["Profit"], 4)

    $isReturned = $returnedOrders.Contains($orderId)
    $manager = if ($managerByRegion.ContainsKey($region)) { $managerByRegion[$region] } else { "" }
    $deliveryDays = [int]($shipDate - $orderDate).TotalDays
    $marginPct = if ($sales -ne 0) { [math]::Round(($profit / $sales) * 100, 2) } else { 0.0 }
    $discountTier = if ($discount -eq 0) { "No Discount (0%)" } elseif ($discount -le 0.2) { "Moderate (1-20%)" } else { "High (>20%)" }

    [void]$distinctOrderIds.Add($orderId)
    if ($isReturned) { [void]$distinctReturnedInOrders.Add($orderId) }
    $totalSales += $sales
    $totalProfit += $profit
    $totalQty += $quantity
    $totalDiscountSum += $discount
    if ($profit -lt 0) { $negProfitCount++; $negProfitSum += $profit }
    if ($discount -gt 0.2) { $highDiscCount++; $highDiscProfit += $profit }

    if (-not $productStats.ContainsKey($productName)) {
        $productStats[$productName] = [double[]]@(0, 0, 0, 0)
    }
    $productStats[$productName][0] += $sales
    $productStats[$productName][1] += $profit
    $productStats[$productName][2] += $quantity
    $productStats[$productName][3] += 1

    $cleanRows.Add([PSCustomObject]@{
        RowID           = $rowId
        OrderID         = $orderId
        OrderDate       = $orderDate.ToString("yyyy-MM-dd")
        ShipDate        = $shipDate.ToString("yyyy-MM-dd")
        OrderYear       = $orderDate.Year
        OrderMonth      = $orderDate.ToString("yyyy-MM")
        DeliveryDays    = $deliveryDays
        ShipMode        = $shipMode
        CustomerID      = $customerId
        CustomerName    = $customerName
        Segment         = $segment
        Country         = $country
        City            = $city
        State           = $state
        PostalCode      = $postalCode
        Region          = $region
        RegionalManager = $manager
        ProductID       = $productId
        Category        = $category
        SubCategory     = $subCategory
        ProductName     = $productName
        Sales           = $sales
        Quantity        = $quantity
        Discount        = $discount
        DiscountTier    = $discountTier
        Profit          = $profit
        ProfitMarginPct = $marginPct
        IsReturned      = $isReturned
    })

    # Compact array for interactive dashboard: [ym, y, cat, sub, reg, st, seg, ship, discTier, ret, s, p, q, d, oid, prod]
    $compactRecords.Add(@(
        $orderDate.ToString("yyyy-MM"),
        $orderDate.Year,
        $category,
        $subCategory,
        $region,
        $state,
        $segment,
        $shipMode,
        $discountTier,
        $(if ($isReturned) { 1 } else { 0 }),
        [math]::Round($sales, 2),
        [math]::Round($profit, 2),
        $quantity,
        $discount,
        $orderId,
        $productName
    ))
}

$cleanRows | Export-Csv -Path (Join-Path $procDir "orders_enriched.csv") -NoTypeInformation -Encoding UTF8

# 5. Export summary JSON & dashboard/data.js
$summary = [ordered]@{
    generated_at             = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssK")
    source_file              = "salesdata.zip/superstore.xls"
    date_range               = @{
        min = ($cleanRows | Measure-Object -Property OrderDate -Minimum).Minimum
        max = ($cleanRows | Measure-Object -Property OrderDate -Maximum).Maximum
    }
    row_counts               = @{
        orders  = $cleanRows.Count
        people  = $dtPeople.Rows.Count
        returns = $dtReturns.Rows.Count
    }
    kpis                     = @{
        total_sales              = [math]::Round($totalSales, 2)
        total_profit             = [math]::Round($totalProfit, 2)
        profit_margin_pct        = [math]::Round(($totalProfit / $totalSales) * 100, 2)
        total_quantity           = $totalQty
        distinct_orders          = $distinctOrderIds.Count
        avg_discount_pct         = [math]::Round(($totalDiscountSum / $cleanRows.Count) * 100, 2)
        returned_orders          = $distinctReturnedInOrders.Count
        return_rate_pct          = [math]::Round(($distinctReturnedInOrders.Count / $distinctOrderIds.Count) * 100, 2)
        unprofitable_rows        = $negProfitCount
        unprofitable_loss        = [math]::Round($negProfitSum, 2)
        high_discount_rows       = $highDiscCount
        high_discount_net_profit = [math]::Round($highDiscProfit, 2)
    }
    regional_managers        = $managerByRegion
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$summaryJson = $summary | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText((Join-Path $procDir "kpi_summary.json"), $summaryJson, $utf8NoBom)

$dashPayload = [ordered]@{
    meta    = $summary
    columns = @("ym","y","cat","sub","reg","st","seg","ship","discTier","ret","s","p","q","d","oid","prod")
    rows    = $compactRecords.ToArray()
}
Add-Type -AssemblyName System.Web.Extensions
$jsSer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$jsSer.MaxJsonLength = [int]::MaxValue
$dashJs = "window.SUPERSTORE_DATA = " + $jsSer.Serialize($dashPayload) + ";"
[System.IO.File]::WriteAllText($dashDataPath, $dashJs, $utf8NoBom)

Write-Output "Data preparation complete."
Write-Output $summaryJson
