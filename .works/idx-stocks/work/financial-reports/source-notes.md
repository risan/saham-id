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
  - EPS printed in a scaled unit (BBRI, TLKM) loses its digits (0.0001): the scraper stores EPS only when scale is 0 (BBCA works).
  - Revenue for non-banks: `SalesAndRevenue` guessed; TLKM Q3 2026 gave a value, not checked against the report.
  - Some reports have no zip or a different file layout (TLKM Q1/Q2 2026): row kept with empty figures, PDF link in `source_url`.
  - Net profit is the parent-entity share. 1 s delay per request; 4 list calls + up to 4 zips per code per year.
- Not probed: GetTradingInfoSS.
