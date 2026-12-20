# Source notes: IDX index levels

- Endpoint: `GET https://www.idx.id/primary/TradingSummary/GetIndexSummary?length=9999&start=0&date=YYYYMMDD` (plain request, JSON, no key). One day per call.
- Fields per index: `IndexCode, Date, Previous, Highest, Lowest, Close, NumberOfStock, Change, Volume, Value, Frequency, MarketCapital`. No name field, so the name is the code. `COMPOSITE` is IHSG.
- Coverage: 46 indices on 2026-12-18 (IHSG, LQ45, IDX30, IDX80, sector, ESG, KOMPAS100, ...); 34 on 2020-01-02. Weekends and holidays answer 0 rows.
- History depth: 2020-01-02 answers, 2019-12-02 and everything earlier answers 0 rows, so history starts about January 2020. A full backfill is `--backfill --from 2020-01-02` (about 1,500 requests at 0.3 s).
- Seeded 2026-11-02..2026-12-18 (35 trading days, 46 indices). IHSG 2026-12-18 = 5191.499, LQ45 = 546.917, IDX30 = 308.626.
