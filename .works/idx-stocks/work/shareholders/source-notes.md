# Shareholders source notes (updated 2026-12-20, plain requests)

- IDX profile endpoint: `GET https://www.idx.id/primary/ListedCompany/GetCompanyProfilesDetail?KodeEmiten=BBCA&language=id-id` answers 200 JSON, no block.
  - Field `PemegangSaham[]`: `Nama`, `Kategori`, `Jumlah` (shares), `Persentase`, `Pengendali`. No date field anywhere in the response.
  - Limit: for BBCA, BBRI, TLKM, ASII, GOTO the list holds ONE row: "Masyarakat Non Warkat" (public, scripless shares; BBCA 42.068%). No named holder above 5% is returned by this endpoint.
  - Snapshot date: the scraper uses the fetch day (Asia/Jakarta) because IDX gives no publication date.
  - Bonus: `Dividen[]` in the same response carries official IDX cash dividends (`CashDividenPerSaham`, `TanggalExRegulerDanNegosiasi`, `CashDividenPerSahamMU`). `scrapers/shareholders.js` merges those into `data/corporate-actions/dividends/<CODE>.csv` with `source = 'idx'`.
- KSEI monthly ownership by investor type: `https://www.ksei.co.id/id/publikasi/data-dan-statistik/kepemilikan-efek` answers 200 HTML with plain requests and links monthly archives `https://www.ksei.co.id/storage/Download/BalanceposEfekYYYYMMDD.zip`.
  - Each zip holds a pipe-delimited `.txt` with `EQUITY` rows for all scripless shares: `Local` and `Foreign` totals split across 9 investor types (`IS` insurance, `CP` corporate, `PF` pension fund, `IB` bank, `ID` individual, `MF` mutual fund, `SC` securities company, `FD` foundation, `OT` other).
  - `scrapers/ksei.js` parses these into `data/shareholders/investor-types/<CODE>.csv` (ISO dates, `source = 'KSEI'`).
