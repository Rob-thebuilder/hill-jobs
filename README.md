# Work At Hill

**[workathill.com](https://workathill.com)** helps people get a job at Hill Air Force Base, Utah. It brings together the contractors on and near the base, the federal employers, their current openings, local job fairs, training programs and a plain guide to how hiring at Hill works.

It's free for job seekers, and every employer is listed free. Links go straight to each employer's own careers site or USAJOBS.

*Work At Hill is an independent directory and is not affiliated with or endorsed by the U.S. Air Force, the Department of Defense, or any listed employer.*

## Contact

- **Employers and recruiters:** add or fix a listing with the [form on the About page](https://workathill.com/about/#update).
- **Newsletter:** new Hill jobs every Tuesday at [workathill.beehiiv.com](https://workathill.beehiiv.com).
- **Anything else:** rob@workathill.com

## How it works

The site is plain HTML, CSS and JavaScript, generated from JSON files by a Node script. There's no server, no database, no user accounts and no npm packages. GitHub Actions builds it, tests it and publishes it to GitHub Pages.

| Folder | What's in it |
|---|---|
| `data/` | Employers, events, training, news and settings (JSON), plus the evidence behind them (`*-REVIEW.md`) |
| `templates/`, `assets/` | Page templates, styles and browser scripts |
| `scripts/` | The build, the readers for careers sites and event calendars, and the checks |
| `test/` | Unit and build tests |
| `.github/workflows/` | Everything that runs automatically |

The `hiring-history` branch holds a separate daily record of openings at Hill, as day-by-day JSON files and CSV summaries.

## What runs on its own

| When | What |
|---|---|
| Three times a day | Rebuilds the site with fresh openings and events, and records the day's openings |
| Daily | Looks for Hill news and rechecks the links on the News page |
| Weekly | Checks outside links, looks for new employers, construction and layoff notices, flags facts due for a recheck, and drafts the newsletter |
| Monthly | Records past USAJOBS postings at Hill |
| Yearly | Runs a deep search for employers not listed yet |
| Every pull request | Validates the data, runs the tests and checks the pages in a phone-size browser. Pull requests that change site files also get before and after pictures |

The checks open issues for a person to review. New employers, news stories and page changes go live only when a pull request is merged.

## Run it on your computer

You need Node 22. There's nothing to install.

```
node scripts/build.mjs --no-careers --no-events
```

That writes the site to `dist/` without reading live openings or calendars. To check a change:

```
node scripts/build.mjs --check
node --test
```

[`SPEC.md`](SPEC.md) describes every page, data file and workflow. [`CLAUDE.md`](CLAUDE.md) is the short list of rules every change follows.

## Reuse

Copyright Work At Hill. All rights reserved. The code and data are public to read, but there's no license to copy or reuse them. Ask first: rob@workathill.com.
