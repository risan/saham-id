# Data contract shared by every child (first build, 2026-12-20)

All CSVs: header row, comma separated, `\n` line ends, ISO dates `YYYY-MM-DD`, oldest first, empty cell = missing.
Numbers as plain decimals (no thousands separators). Codes are IDX share codes in upper case (BBCA).
Write with reksadana-id's `writeFileAtomic`; merge with `mergeRowsByDate` (never blank a stored value).

| Path | Header | Owner |
|---|---|---|
| `data/idx/stocks.csv` | `code,name,sector,sub_sector,industry,sub_industry,board,listing_date,listed_shares,status,delisting_date,website` | price-dataset |
| `data/idx/prices/<CODE>.csv` | `date,open,high,low,close,previous,change,volume,value,frequency,foreign_buy,foreign_sell,listed_shares,tradable_shares,bid,offer,non_regular_volume,non_regular_value` | price-dataset |
| `data/stock-codes.csv` | `code,first_published,current_code` (empty `current_code` = excluded) | price-dataset |
| `data/yahoo/prices/<CODE>.csv` | `date,open,high,low,close,adj_close,volume` (Yahoo's close is split-adjusted) | history-and-corporate-actions |
| `data/corporate-actions/dividends/<CODE>.csv` | `ex_date,amount,currency,source` | history-and-corporate-actions |
| `data/corporate-actions/splits/<CODE>.csv` | `date,numerator,denominator,source` | history-and-corporate-actions |
| `data/indices/<id>.csv` + `data/indices/indices.json` | `date,value` + metadata `[{id,code,name,source,start_date}]` | index-levels-and-compare |
| `data/financials/<CODE>.csv` | `period_end,period,currency,revenue,net_profit,total_assets,total_liabilities,total_equity,eps,published,source_url` (`period` = `Q1..Q4` or `FY`) | financial-reports |
| `data/shareholders/<CODE>.csv` | `date,holder,shares,percentage,source` | shareholders |
| `data/shareholders/investor-types/<CODE>.csv` | `date,local_is,local_cp,local_pf,local_ib,local_id,local_mf,local_sc,local_fd,local_ot,local_total,foreign_is,foreign_cp,foreign_pf,foreign_ib,foreign_id,foreign_mf,foreign_sc,foreign_fd,foreign_ot,foreign_total,source` | shareholders |

`status` in `stocks.csv`: `active` or `delisted`. Scrapers: zero npm dependencies, `fetch` + `node:fs`, User-Agent
`Mozilla/5.0 (X11; Linux x86_64) saham-id-scraper`, plain requests only. Never try to get past a block (no headless
browser, no `www.idx.co.id`, which Cloudflare blocks); a blocked source is skipped with a warning.
