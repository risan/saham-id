# Q1 2026 financial backfills: six additional codes

## Source handling

The XLSX attachment names and `File_Modified` timestamps below came from the official IDX filing-list response collected by the financials agent. My plain no-header request to the same `www.idx.id` list endpoint returned 403; I did not retry with alternate headers. I fetched each selected attachment directly from `www.idx.id` with a plain GET (HTTP 200). No other host was used.

Dates in CSV `published` use the date portion of IDX `File_Modified`. Each statement identifies the current period as Q1 ended 2026-03-31. All monetary conversions below follow the statement's displayed rounding unit. EPS is per share; it is not multiplied by the statement's money unit unless the existing scraper's explicit scale-zero rule applies.

| Code | Attachment | IDX `File_Modified` | Statement unit |
|---|---|---|---|
| ARCI | `FinancialStatement-2026-I-ARCI.xlsx` | `2026-04-30T18:07:44.067` | USD, full amount |
| UNVR | `FinancialStatement-2026-I-UNVR.xlsx` | `2026-04-30T06:59:17.003` | IDR, millions |
| BSDE | `FinancialStatement-2026-I-BSDE.xlsx` | `2026-06-29T16:05:06.587` | IDR, full amount |
| TLKM | `FinancialStatement-2026-I-TLKM.xlsx` | `2026-05-29T17:05:44.857` | IDR, billions |
| BUMI | `FinancialStatement-2026-I-BUMI.xlsx` | `2026-04-30T13:54:29.317` | USD, full amount |
| POLA | `POLA Laporan Keuangan Triwulanan I Tahun 2026.pdf` | `2026-09-02T13:19:48.047` | IDR, full amount |

## Statement evidence and stored values

- **ARCI** — Workbook `1000000` gives end date 2026-03-31, USD, and full-amount rounding. `1210000` shows total assets 1,061,191,908, total liabilities 668,261,317, total equity 392,930,591. `1311000` shows sales and revenue 136,907,652, profit attributable to parent 29,793,303, and basic EPS 0.0012. Balance check: `668,261,317 + 392,930,591 = 1,061,191,908`.
- **UNVR** — Workbook `1000000` gives IDR and million rounding. `1210000` has assets 20,013,983, liabilities 13,454,042, and equity 6,559,941; `1311000` has sales and revenue 8,442,646, profit attributable to parent 2,140,628, and basic EPS 33.0. The five monetary values are multiplied by 1,000,000 in CSV; EPS is stored as reported. Balance check, in IDR millions: `13,454,042 + 6,559,941 = 20,013,983`.
- **BSDE** — Workbook `1000000` gives IDR and full-amount rounding. `2210000` has assets 80,125,884,896,600, liabilities 27,257,461,881,531, and equity 52,868,423,015,069. `2311000` has sales and revenue 2,368,795,970,407, profit attributable to parent 277,628,647,645, and EPS 13.275159110043212, stored rounded to four decimals as 13.2752. Balance check: `27,257,461,881,531 + 52,868,423,015,069 = 80,125,884,896,600`.
- **TLKM** — Workbook `1000000` gives IDR and billion rounding. `3210000` has assets 289,955, liabilities 134,145, and equity 155,810. Revenue is on the populated `3312000` statement-by-nature sheet: 37,189; the `3311000` by-function row is empty. Profit attributable to parent is 4,344. The XLSX encodes EPS as `4.39e-08` with scale zero, which alone does not establish a per-share unit. Telkom's official [unaudited 1Q 2026 consolidated financial statements](https://www.telkom.co.id/minio/show/data/lampiran/1780050149175_original_TW-I-2026-FS-Konsolidasian-Telkom-Bahasa.pdf) explicitly state on printed page 2 (PDF page 5) that basic EPS is Rp43.90 per share, in full amount. Note 28 on printed page 74 (PDF page 77) states parent profit of Rp4,344 billion, weighted average shares of 98,959,797,679, and EPS of Rp43.90. This directly confirms CSV EPS `43.9`; it is not based on magnitude-only scaling. CSV monetary values are multiplied by 1,000,000,000. Balance check, in IDR billions: `134,145 + 155,810 = 289,955`.
- **BUMI** — Workbook `1000000` gives USD and full-amount rounding. `1210000` has assets 4,461,157,393, liabilities 1,541,319,388, and equity 2,919,838,005. `1321000` has sales and revenue 417,655,285 and profit attributable to parent 24,146,266. Its EPS fact is 0.07 USD. That value implies 344,946,657 shares (`24,146,266 / 0.07`), about 1,075 times below the IDX listed-share count 371,335,392,068. I left CSV EPS blank; the attachment supplies no weighted-share basis that explains the difference, and no multiplier was applied. Balance check: `1,541,319,388 + 2,919,838,005 = 4,461,157,393`.
- **POLA** — The first listed PDF (`Laporan Keuangan 31 Maret 2026 POLA.pdf`) is image-only. The second listed PDF is text-readable and its title identifies PT Pool Advista Finance Tbk's statements as of March 31, 2026. Page 4 gives total assets 230,376,106,005; page 5 gives total liabilities 7,812,107,557 and total equity 222,563,998,448. Page 6 gives total revenues 5,858,578,802. Page 7 gives profit for the year 864,294,731 and basic and diluted EPS 0.26. The equity statement has no separate non-controlling-interest line. Balance check: `7,812,107,557 + 222,563,998,448 = 230,376,106,005`.

## EPS checks and BUMI Q3 currency correction

Reported EPS was not rescaled to match current listed shares. Profit divided by reported EPS implies approximately 24.83 billion shares for ARCI, 20.91 billion for BSDE, 98.95 billion for TLKM, and 3.32 billion for POLA, close to current IDX listed shares. UNVR's directly reported EPS 33.0 implies approximately 64.87 billion shares versus current IDX listed shares 38.15 billion; the attachment does not provide a weighted-average count in the inspected sheets, so the published EPS is retained unchanged without a scale adjustment.

BUMI's Q1 EPS discrepancy is described above and remains blank in CSV. Separately, the existing BUMI Q3 row contained USD statement values with currency marked IDR. A direct GET of its listed `inlineXBRL.zip` confirmed in `1000000m.html` that the versioned `DescriptionOfPresentationCurrency` fact is `Dollar Amerika / USD`; the current-year Assets fact has `unitRef="USD"` and value 4,805,443,957. The Q3 numeric values were already re-scraped by finance before this assignment; this pass corrected only the Q3 currency cell to USD.
