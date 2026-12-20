#!/bin/sh
# Prints key=true|false lines for which scrapers should run.
# Usage: scripts/decide-sources.sh [requested] [YYYY-MM-DD]
set -eu

REQUESTED="${1:-all}"
# Subtract 12 hours when no date is passed so a delayed midnight run still counts as the previous evening.
TODAY="${2:-$(date -u -d '12 hours ago' +%F 2>/dev/null || date -u +%F)}"

weekday=$(date -u -d "$TODAY" +%u)
day_of_month=$(date -u -d "$TODAY" +%-d)

emit() {
  name="$1"
  scheduled="$2"

  if [ "$REQUESTED" = "all" ]; then
    echo "$name=$scheduled"
  elif [ "$REQUESTED" = "$name" ]; then
    echo "$name=true"
  else
    echo "$name=false"
  fi
}

# Daily prices, index levels, and Yahoo history run every day.
emit idx true
emit indices true
emit yahoo true

# Financial reports run weekly on Saturdays (weekday 6) so filings land within a week.
if [ "$weekday" -eq 6 ]; then
  emit financials true
else
  emit financials false
fi

# Shareholders and KSEI monthly investor types run weekly on Sundays (7) or during the 1st-10th of the month.
if [ "$weekday" -eq 7 ] || [ "$day_of_month" -le 10 ]; then
  emit shareholders true
  emit ksei true
else
  emit shareholders false
  emit ksei false
fi
