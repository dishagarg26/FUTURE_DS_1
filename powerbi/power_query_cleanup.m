// ============================================================================
// Power Query (M) - Clean Superstore Import Script
// Fixes:
//   1. Removes duplicate "(2)" tables and Excel hidden "*_FilterDatabase" ranges
//   2. Enforces explicit column types (Currency/Decimal, Int64, Date, Text)
//   3. Adds derived analysis columns (Delivery Days, Discount Tier, Profit Flag)
// ============================================================================

let
    // Update this path to point to your local extracted superstore.xls
    Source = Excel.Workbook(File.Contents("data\raw\superstore.xls"), null, true),

    // Keep only real worksheets (exclude *_FilterDatabase hidden named ranges)
    OrdersSheet = Source{[Item="Orders", Kind="Sheet"]}[Data],
    PromotedHeaders = Table.PromoteHeaders(OrdersSheet, [PromoteAllScalars=true]),

    TypedColumns = Table.TransformColumnTypes(PromotedHeaders, {
        {"Row ID", Int64.Type},
        {"Order ID", type text},
        {"Order Date", type date},
        {"Ship Date", type date},
        {"Ship Mode", type text},
        {"Customer ID", type text},
        {"Customer Name", type text},
        {"Segment", type text},
        {"Country", type text},
        {"City", type text},
        {"State", type text},
        {"Postal Code", type text},
        {"Region", type text},
        {"Product ID", type text},
        {"Category", type text},
        {"Sub-Category", type text},
        {"Product Name", type text},
        {"Sales", Currency.Type},
        {"Quantity", Int64.Type},
        {"Discount", Percentage.Type},
        {"Profit", Currency.Type}
    }),

    // Pad 5-digit US Postal Codes
    NormalizedPostal = Table.TransformColumns(TypedColumns, {
        {"Postal Code", each Text.PadStart(Text.From(_), 5, "0"), type text}
    }),

    // Derived helper columns
    AddDeliveryDays = Table.AddColumn(
        NormalizedPostal,
        "Delivery Days",
        each Duration.Days([Ship Date] - [Order Date]),
        Int64.Type
    ),

    AddDiscountTier = Table.AddColumn(
        AddDeliveryDays,
        "Discount Tier",
        each if [Discount] = 0 then "No Discount (0%)"
             else if [Discount] <= 0.20 then "Moderate (1-20%)"
             else "High (>20%)",
        type text
    ),

    AddProfitStatus = Table.AddColumn(
        AddDiscountTier,
        "Profitability",
        each if [Profit] > 0 then "Profitable"
             else if [Profit] < 0 then "Loss"
             else "Break-Even",
        type text
    )
in
    AddProfitStatus
