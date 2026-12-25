# Past USAJOBS postings at Hill AFB

Every USAJOBS posting that listed Hill AFB, Utah, month by month, from the official
[USAJOBS Historic JOA API](https://developer.usajobs.gov/api-reference/get-api-historicjoa).
Written by `scripts/record-past-postings.mjs` (workflow "Past USAJOBS postings", early each month);
don't edit by hand.

## Files
- `YYYY/YYYY-MM.json`: postings that **opened** that month (Air Force, Defense agencies and Army),
  one per line. Status is as of the day it was pulled (`pulled`); the last two months are pulled again
  each run, so statuses settle.
- `postings.csv`: every posting on file, one row each.
- `SUMMARY.md`: postings per month, and the jobs Hill posts again and again.

## Notes
- `scope`: `hill` (every location in Utah), `few` (Hill and up to 9 other places) or
  `nationwide` (11+ places; some list 80 bases). Leave nationwide postings out of Hill trends.
- A posting can cover several hires ("openings": "few", "many" or a number); one row is one posting,
  not one hire.
- Pay and grades are only what the posting listed. Nothing about applicants is in this data.
