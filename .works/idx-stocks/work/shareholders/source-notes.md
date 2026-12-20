# Shareholders source notes (updated 2026-12-20, plain requests)

- IDX profile endpoint: `GET https://www.idx.id/primary/ListedCompany/GetCompanyProfilesDetail?KodeEmiten=BBCA&language=id-id` answers 200 JSON, no block.
  - Field `PemegangSaham[]`: `Nama`, `Kategori`, `Jumlah` (shares), `Persentase`, `Pengendali`. No date field anywhere in the response.
  - Limit: for BBCA, BBRI, TLKM, ASII, GOTO the list holds ONE row: "Masyarakat Non Warkat" (public, scripless shares; BBCA 42.068%). No named holder above 5% is returned by this endpoint.
  - Snapshot date: the scraper uses the fetch day (Asia/Jakarta) because IDX gives no publication date.
  - Bonus: `Dividen[]` in the same response carries official IDX cash dividends (`CashDividenPerSaham`, `TanggalExRegulerDanNegosiasi`, `CashDividenPerSahamMU`). `scrapers/shareholders.js` merges those into `data/corporate-actions/dividends/<CODE>.csv` with `source = 'idx'`.
- KSEI monthly ownership by investor type is published at `https://web.ksei.co.id/archive_download/holding_composition`; the page links monthly `/Download/BalanceposEfekYYYYMMDD.zip` archives.
  - Each zip holds a pipe-delimited `.txt` with `EQUITY` rows for scripless shares: local and foreign totals split across 9 investor types (`IS` insurance, `CP` corporate, `PF` pension fund, `IB` bank, `ID` individual, `MF` mutual fund, `SC` securities company, `FD` foundation, `OT` other).
  - `scrapers/ksei.js` parses these into `data/shareholders/investor-types/<CODE>.csv` (ISO dates, `source = 'KSEI'`).

## Offline coverage and terms review (2026-12-20)

- Saved IDX files contain 1,140 rows across 945 codes, all with the latest snapshot date `2026-12-20`. 937 codes have a `Masyarakat Non Warkat` aggregate row; 27 codes have multiple rows. Counts do not establish major-holder coverage. The sampled BBCA, BBRI, TLKM, ASII, and GOTO responses contain only the public-float aggregate, and the profile response has no publication-date field.
- Saved KSEI investor-type data ends at `2026-11-30`. BBCA's saved local and foreign totals produce 32.1251% and 67.8749%, respectively, which sum to 100%. The data is grouped by investor type and does not identify individual holders.
- IDX's current [terms of use](https://www.idx.id/id/syarat-penggunaan) prohibit web scraping/crawling and require prior written permission for commercial redistribution. The initial offline review made no live requests; the separate project-authorized plain-request checks appear below.
- Yahoo Finance's [data guidance](https://help.yahoo.com/kb/account/SLN2310.html) says its information must not be redistributed. The owner confirmed separate project-specific permission for Yahoo use; downstream users do not inherit those rights.
- The KSEI terms located for this review cover K-CASH, not reuse of the public investor-type statistics. The owner confirmed separate project-specific permission for KSEI use; no identity-level data was requested, and downstream users do not inherit those rights.
- Neither the saved IDX profile response nor the KSEI monthly investor-type files provide major-holder names for the sampled large-cap shares. The current sources do not satisfy the major-holder part of AC14.


## Additional plain-request checks (2026-12-20)

- With the project-specific permissions confirmed, a plain GET to the existing `www.idx.id` company-profile endpoint returned HTTP 200 for BBCA, BBRI, TLKM, ASII, and GOTO. Each response had one `PemegangSaham` row, which was an aggregate public-float row; there were zero non-float rows at or above 5%, and the profile object had no date-like field. No holder names were retained or printed.
- The plain GET to KSEI's public ownership-statistics page timed out. No retry or alternate access method was used. Existing saved KSEI records and the saved archive fixture contain investor-type aggregates, not named holders.
- The permission confirmed for this project does not establish reuse or redistribution rights for downstream users.


## Current IDX announcements and KSEI archive check (2026-12-20)

- The `www.idx.id` announcements page exposes `/primary/NewsAnnouncement/GetAllAnnouncement`; the press-release list is a separate endpoint. Searching the announcements endpoint for `pemegang saham di atas 1%` returned nine matching records. The latest `Peng-LKS` record was published `2026-06-02`; searches for `Peng-LKS` and recent December records found no eligible December 2026 bulletin.
- The latest matched record has two PDF attachments. Its `www.idx.id` `PdfPath` returned HTTP 503; its `FullSavePath` host is `www.idx.co.id`. No request was made to that host and no alternate route was tried. The file could not be ingested through the permitted source path.
- The press-release detail endpoint (`GetPressReleaseDetail`) is distinct from the announcements endpoint and has no downloadable attachment for the March 2026 press release.
- KSEI's `https://web.ksei.co.id/archive_download/holding_composition` page answered HTTP 200 and links to relative `/Download/BalanceposEfekYYYYMMDD.zip` archives. The latest link checked, dated `2026-11-30`, downloaded as a public ZIP and parsed into 1,005 equity codes with the same 22-column aggregate investor-type format as the saved fixture. It contains no named-holder fields.
- No allowed source path produced the latest named major-holder disclosure required by AC14. The current profile API yields only public float for the sampled large-cap shares, and the available KSEI archive is aggregate by investor type.

## Verified BCA issuer snapshot and follow-up checks (2026-12-20)

- BCA's official [9M26 corporate presentation](https://www.bca.co.id/-/media/Feature/Report/File/Berita-Investor/2026/20261027-9m26-corporate-presentation.pdf), published `2026-10-27`, gives a shareholding table on page 32 explicitly dated `2026-09-30`.
- The table reports PT Dwimuria Investama Andalan at 67,729,950,000 shares (54.94%), Public at 55,111,801,300 (44.71%), Treasury Stock at 433,298,700 (0.35%), and total shares of 123,275,050,000 (100.00%). Only the table's holding categories and amounts are stored; the separate natural-person look-through footnote is not ingested.
- These rows use snapshot date `2026-09-30` and source `BCA 9M26`, while the existing IDX public-float row remains dated to its fetch day (`2026-12-20`) and source `IDX`. The verified issuer snapshot is stored once in `data/shareholders/BBCA.csv`; the scraper replaces only rows with a matching source and date, preserving same-date rows from other sources.
- The current plain request to `www.idx.id/primary/NewsAnnouncement/GetAllAnnouncement` returned HTTP 503 for `kepemilikan saham di atas`, `Laporan Bulanan Kegiatan Registrasi Kepemilikan Saham`, `LBRE`, and broad `kepemilikan saham` searches. No retry, alternate host, or bypass was used. Future IDX monthly filing coverage could not be verified in this check.
- No reusable local IDX inline XBRL artifact is available in the worktree. The finance agent's AMIN Q3 inline XBRL ZIP was decoded in memory and discarded without inspecting ownership facts; no additional request was made for this check.
