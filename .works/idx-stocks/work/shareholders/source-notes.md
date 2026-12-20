# Shareholders source notes (probed 2026-12-20, plain requests)

- Endpoint: `GET https://www.idx.id/primary/ListedCompany/GetCompanyProfilesDetail?KodeEmiten=BBCA&language=id-id` answers 200 JSON, no block.
- Field `PemegangSaham[]`: `Nama`, `Kategori`, `Jumlah` (shares), `Persentase`, `Pengendali`. No date field anywhere in the response.
- Limit: for BBCA, BBRI, TLKM, ASII, GOTO the list holds ONE row: "Masyarakat Non Warkat" (public, scripless shares; BBCA 42.068%).
  No named holder above 5% (no BDI, no Pemerintah RI) is returned. R1 (major holders) is NOT met by this endpoint.
- Snapshot date: the scraper uses the fetch day (Asia/Jakarta) because IDX gives no publication date.
- Other guessed endpoints (GetShareholders, GetPemegangSaham, GetShareholdersAbove5Percent, GetPemegangSahamUtama) answer 302 (do not exist).
- KSEI: `https://www.ksei.co.id/publications/the-statistics` answers 404 to a plain request; ownership by investor type (R2) not available, not built.
