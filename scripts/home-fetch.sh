#!/bin/sh
# Fetch IDX prices and index levels from this box when GitHub's runners are refused by www.idx.id, then push the data.
set -u

cd "$(dirname "$0")/.." || exit 1

if ! git pull --rebase --quiet; then
  echo "home-fetch: git pull failed" >&2
  exit 1
fi

status=0

node scrapers/idx.js || status=$?
node scrapers/indices.js || status=$?

git add data/idx data/indices data/stock-codes.csv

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
