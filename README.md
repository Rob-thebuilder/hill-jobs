# Work At Hill: daily hiring record

One snapshot per day of every opening near Hill AFB that the workathill.com build read from
USAJOBS and the employers' careers sites. Written automatically by the site's deploy workflow
(scripts/record-history.mjs on the main branch); don't edit by hand.

## Files
- `days/YYYY/YYYY-MM-DD.json`: that day's snapshot. One opening per line, so each commit's diff
  shows which openings appeared and disappeared.
- `daily.csv`: one row per day (openings, new this week, employers hiring, how many sources were read).
- `employers.csv`: one row per employer per day, with how it was read.
- `groups.csv`: openings per job type and per program, per day.
- `past-postings/`: every USAJOBS posting that listed Hill AFB, month by month, back before this
  record started (its own README; written monthly by scripts/record-past-postings.mjs).

## Read status (use it before comparing days)
Each employer has a `status`:
- `read`: read that day.
- `reused`: the careers site refused that day, so the site showed its last good read (`read_on`), up to 3 days old.
- `failed`: couldn't be read and nothing recent to reuse. Its openings count is 0 that day, which
  does **not** mean it stopped hiring.
- `not-read`: the build didn't try (for example no USAJOBS key that run).

For a trend, compare only employers whose status is `read` on both days.

## Notes
- "New" means posted in the last 7 days, or first seen by the build in the last 7 days.
- Pay is only what a posting lists, never estimated.
- No contract awards or contract values are recorded here.
