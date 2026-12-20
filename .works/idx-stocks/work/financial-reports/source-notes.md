# Source notes: IDX financial reports (probed 2026-12-20)

- List endpoint (plain GET, JSON, no block seen on www.idx.id):
  `https://www.idx.id/primary/ListedCompany/GetFinancialReport?indexFrom=0&pageSize=12&year=<Y>&reportType=rdf&EmitenType=s&periode=<audit|tw1|tw2|tw3>&kodeEmiten=<CODE>&SortColumn=KodeEmiten&SortOrder=asc`
- Answer: `Results[]` with `KodeEmiten`, `File_Modified` (publish time), `Report_Period`, `Report_Year`, `Attachments[]`
  (`File_Name`, `File_Path`, `File_Type`). Attachments hold PDFs and `inlineXBRL.zip` (HTML files with inline XBRL).
- Files are served at `https://www.idx.id` + `File_Path` (URL-encode each segment; the path has `//` and spaces).
- Mapping: tw1=Q1, tw2=Q2 (6 months, cumulative), tw3=Q3 (9 months, cumulative), audit=FY. Quarter figures are year-to-date, not stand-alone.
- Inline XBRL facts (`ix:nonFraction`): `idx-cor:Assets`, `Liabilities`, `Equity` (contextRef `CurrentYearInstant`);
  `ProfitLossAttributableToParentEntity`, `InterestIncome` (banks) / revenue concepts, `BasicEarningsLossPerShareFromContinuingOperations`
  (contextRef `CurrentYearDuration`). Numbers are printed scaled (`scale="6"` = millions); the scraper multiplies back.
  Period end and currency come from `idx-dei:CurrentPeriodEndDate`, `idx-dei:DescriptionOfPresentationCurrency` (file 1000000.html).
- Limits and gaps:
  - EPS printed with `scale="0"` while divided by the statement's unit scale (e.g. BBRI Q3 2025 prints `0.000271` in a `scale="6"` millions report = `271`; TLKM FY 2025 prints `0.00000017983` in a `scale="9"` billions report = `179.83`). The scraper rescales when `scale === 0`, `statementScale >= 6`, and `0 < |value| < 0.01`.
  - `xsi:nil="true"` facts are skipped so empty nil tags do not shadow real values.
  - Non-bank revenue uses `SalesAndRevenue` (verified in TLKM 2025 FY inline XBRL: `146,742` billions).
  - Bulk pagination works: calling `GetFinancialReport` with `kodeEmiten=&pageSize=100&indexFrom=N` lists all filings (~891 for 2025 audit) in ~9 calls instead of ~950.
  - Some reports have no zip or a different file layout (TLKM Q1/Q2 2026): row kept with empty figures, PDF link in `source_url`.
  - Net profit is the parent-entity share. 0.5 s delay per request; concurrency 2 for zip downloads.
- Not probed: GetTradingInfoSS.
