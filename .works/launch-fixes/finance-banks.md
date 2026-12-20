# Q1 2026 financial backfill evidence

Period end is 2026-03-31 for all six rows. The source currency is IDR in each report. Monetary statement values below are converted to full rupiah using each report's stated rounding unit; EPS stays in rupiah per share. `published` is the filing-list date, not the board-letter date.

All source files are direct attachments on `https://www.idx.id`. I fetched the direct XLSX/PDF attachments and checked their contents. A plain request to the IDX financial-list endpoint returned HTTP 403; I did not try alternate headers, cookies, or other access paths. The direct attachments returned HTTP 200 with the expected XLSX/PDF content types.

## BBCA

- Published: 2026-04-23. Direct source: [FinancialStatement-2026-I-BBCA.xlsx](https://www.idx.id/Portals/0/StaticData/ListedCompanies/Corporate_Actions/New_Info_JSX/Jenis_Informasi/01_Laporan_Keuangan/02_Soft_Copy_Laporan_Keuangan//Laporan%20Keuangan%20Tahun%202026/TW1/BBCA/FinancialStatement-2026-I-BBCA.xlsx).
- Workbook `1000000`: rows 22 and 24 show the 2026-04-23 board-statement date and 2026-03-31 period end; rows 29 and 31 state IDR and rounding in millions.
- Workbook `4220000`: row 119 total assets 1,640,830,566; row 188 total liabilities 1,370,360,247; row 237 total equity 259,358,793. Workbook `4322000`: row 7 `Interest income` 24,592,248; row 111 profit attributable to parent 14,684,123; row 118 basic EPS 119. Multiply statement monetary values by 1,000,000.
- The companion IDX PDF, [Lapkeu BCA Mar 26](https://www.idx.id/Portals/0/StaticData/ListedCompanies/Corporate_Actions/New_Info_JSX/Jenis_Informasi/01_Laporan_Keuangan/02_Soft_Copy_Laporan_Keuangan//Laporan%20Keuangan%20Tahun%202026/TW1/BBCA/Lapkeu%20BCA%20Mar%2026.pdf), shows total assets on PDF page 5, liabilities on page 6, total equity on page 7, the income statement on page 8, and parent profit plus EPS on page 9. Page 8 presents the 24,592,248 figure as total interest and sharia income; this matches the historical revenue mapping in the CSV.
- Balance check, in millions: 1,370,360,247 + 259,358,793 + 11,111,526 temporary syirkah deposits = 1,640,830,566.

## BBTN

- Published: 2026-04-17. Direct source: [Lapkeu Publikasi BTN TW I 2026](https://www.idx.id/Portals/0/StaticData/ListedCompanies/Corporate_Actions/New_Info_JSX/Jenis_Informasi/01_Laporan_Keuangan/02_Soft_Copy_Laporan_Keuangan//Laporan%20Keuangan%20Tahun%202026/TW1/BBTN/Lapkeu%20Publikasi%20%20BTN_TW%20I%202026_INDONESIA.pdf). Its PDF creation date is 2026-04-17.
- PDF pages 1–3 state amounts in millions of rupiah and show separate individual and consolidated columns. Values use the consolidated 31 March 2026 column: page 1 total assets 517,542,708; page 2 total liabilities 480,773,649 and total equity 36,769,059; page 3 interest income 8,004,296, net income attributable to owners 1,107,979, and EPS 79. Multiply statement monetary values by 1,000,000.
- Balance check, in millions: 480,773,649 + 36,769,059 = 517,542,708.

## BRIS

- Published: 2026-05-12. Direct source: [FinancialStatement-2026-I-BRIS.xlsx](https://www.idx.id/Portals/0/StaticData/ListedCompanies/Corporate_Actions/New_Info_JSX/Jenis_Informasi/01_Laporan_Keuangan/02_Soft_Copy_Laporan_Keuangan//Laporan%20Keuangan%20Tahun%202026/TW1/BRIS/FinancialStatement-2026-I-BRIS.xlsx).
- Workbook `1000000`: rows 22 and 24 give the board-statement date and period end; rows 29 and 31 state IDR and rounding in millions. Workbook `4220000`: rows 119, 188, 208, and 237 show total assets 460,131,020; total liabilities 110,917,365; temporary syirkah funds 298,444,506; and total equity 50,769,149. Workbook `4312000`: row 9 `Revenue from fund management as mudharib` 7,032,378; row 109 profit attributable to parent 2,200,099; row 116 basic EPS 47.69. Multiply statement monetary values by 1,000,000.
- BRIS is an Islamic bank; its statement's explicit fund-management income is the comparable primary bank revenue line. The workbook does not report a conventional interest-income line.
- Balance check, in millions: 110,917,365 + 50,769,149 + 298,444,506 temporary syirkah funds = 460,131,020.

## ABDA

- Published: 2026-04-30. Direct source: [FinancialStatement-2026-I-ABDA.xlsx](https://www.idx.id/Portals/0/StaticData/ListedCompanies/Corporate_Actions/New_Info_JSX/Jenis_Informasi/01_Laporan_Keuangan/02_Soft_Copy_Laporan_Keuangan//Laporan%20Keuangan%20Tahun%202026/TW1/ABDA/FinancialStatement-2026-I-ABDA.xlsx). The accompanying IDX PDF is [Laporan Keuangan TW I 2026 - ABDA](https://www.idx.id/Portals/0/StaticData/ListedCompanies/Corporate_Actions/New_Info_JSX/Jenis_Informasi/01_Laporan_Keuangan/02_Soft_Copy_Laporan_Keuangan//Laporan%20Keuangan%20Tahun%202026/TW1/ABDA/Laporan%20Keuangan%20TW%20I%202026%20-%20ABDA.pdf).
- Workbook `1000000`: rows 22, 24, 29, and 31 give the board-statement date, period end, IDR currency, and rounding in thousands. Workbook `6220000`: rows 39, 68, and 98 show total assets 2,812,332,281; total liabilities 1,038,859,199; and total equity 1,773,473,082. Workbook `6312000`: row 6 insurance-premium revenue 318,536,549 and row 60 profit attributable to parent 29,632,680. Multiply monetary statement values by 1,000.
- The PDF pages 5–6 corroborate assets, liabilities, and equity; page 7 shows insurance revenue. PDF page 99 (printed page 95) gives basic EPS as 48 Rupiah per share. This resolves the workbook's `0.048` row-67 display against the PDF's explicit “fully amount in Rupiah” label; the CSV stores 48.
- Balance check, in thousands: 1,038,859,199 + 1,773,473,082 = 2,812,332,281.

## LPGI

- Published: 2026-04-30. Direct source: [FinancialStatement-2026-I-LPGI.xlsx](https://www.idx.id/Portals/0/StaticData/ListedCompanies/Corporate_Actions/New_Info_JSX/Jenis_Informasi/01_Laporan_Keuangan/02_Soft_Copy_Laporan_Keuangan//Laporan%20Keuangan%20Tahun%202026/TW1/LPGI/FinancialStatement-2026-I-LPGI.xlsx).
- Workbook `1000000`: row 22 gives the board-statement date 2026-04-28; row 24 gives period end 2026-03-31; rows 29 and 31 state IDR and full-amount rounding. Workbook `6220000`: rows 39, 68, and 98 show total assets 3,593,199,163,477; total liabilities 2,517,048,074,471; and total equity 1,076,151,089,006. Workbook `6312000`: row 6 insurance-premium revenue 1,125,424,126,557; row 60 profit attributable to parent 48,836,221,743; row 67 basic EPS 16.
- Balance check: 2,517,048,074,471 + 1,076,151,089,006 = 3,593,199,163,477.

## RELI

- Published: 2026-04-30. Direct source: [FinancialStatement-2026-I-RELI.xlsx](https://www.idx.id/Portals/0/StaticData/ListedCompanies/Corporate_Actions/New_Info_JSX/Jenis_Informasi/01_Laporan_Keuangan/02_Soft_Copy_Laporan_Keuangan//Laporan%20Keuangan%20Tahun%202026/TW1/RELI/FinancialStatement-2026-I-RELI.xlsx).
- Workbook `1000000`: row 24 gives period end 2026-03-31; rows 29 and 31 state IDR and full-amount rounding. Workbook `5220000`: rows 42, 69, and 94 show total assets 706,394,565,920; total liabilities 175,525,413,373; and total equity 530,869,152,547. Workbook `5311000`: row 49 profit attributable to parent 1,850,824,296 and row 56 basic EPS 1.03.
- `revenue` stays blank: the statement gives separate brokerage, underwriting, client-financing, investment-management, trading-gain, dividend, finance-income, and other-income lines, with no single comparable revenue line. Combining those categories would require a definition the report does not provide.
- Balance check: 175,525,413,373 + 530,869,152,547 = 706,394,565,920.
