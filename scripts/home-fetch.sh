#!/bin/sh
# Fetch IDX prices and index levels from this box when GitHub's runners are refused by www.idx.id, then push the data.
set -u

cd "$(dirname "$0")/.." || exit 1

if [ "${DATA_FETCH_ENABLED:-}" != "true" ]; then
  echo "home-fetch: skipped; set DATA_FETCH_ENABLED=true after data-fetch rights are confirmed"
  exit 0
fi

if ! git pull --rebase --quiet; then
  echo "home-fetch: git pull failed" >&2
  exit 1
fi

if ! git diff --cached --quiet; then
  echo "home-fetch: staged changes exist; refusing to include them" >&2
  exit 1
fi

if [ -n "$(git status --porcelain -- data/idx data/indices data/stock-codes.csv .scrape-state)" ]; then
  echo "home-fetch: IDX data paths are dirty; refusing to include existing changes" >&2
  exit 1
fi

status=0

node scrapers/idx.js || status=$?
node scrapers/indices.js || status=$?

if ! git add data/idx data/indices data/stock-codes.csv; then
  echo "home-fetch: git add failed" >&2
  exit 1
fi

state_changes="$(git status --porcelain -- .scrape-state)"

if [ -n "$state_changes" ] && ! git add .scrape-state; then
  echo "home-fetch: could not stage scraper state" >&2
  exit 1
fi

if ! git diff --cached --quiet; then
  if ! git commit -m "Update IDX data $(date -u +%F) from home"; then
    echo "home-fetch: git commit failed" >&2
    status=1
  else
    pushed=false
    for attempt in 1 2 3; do
      if git pull --rebase --quiet && git push; then
        pushed=true
        break
      fi

      sleep $((attempt * 5))
    done

    if [ "$pushed" != true ]; then
      echo "home-fetch: git push failed" >&2
      status=1
    fi
  fi
fi

exit "$status"
