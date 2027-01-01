# Work At Hill — v1 Spec

A one-page directory of employers at Hill Air Force Base, Utah: defense contractors and government employers. Job seekers can see who hires at Hill and go straight to each employer's careers page. The data model supports other depot bases with large civilian workforces (e.g., Tinker AFB, Robins AFB), but v1 shows Hill only.

## 1. Goals

- **The aim (Rob, Jan 1, 2027):** one free place for the jobs, companies, schools and training on and near Hill. Contract data shapes the site (the weekly employer leads, Future Jobs, Building at Hill), but contract winners and values stay off it (§8). Veterans get extra support, because they served: see the veteran Start page (§4b-8).
- A job seeker can find a relevant employer and reach its careers page in under 30 seconds, on a phone.
- The page looks distinctive and specific to Hill's aerospace/depot mission. It should not look like a generic link list.
- Recruiters can request a correction or ask to be added without a GitHub account.
- Links stay accurate with minimal manual effort.
- Adding a second base means adding data, not rewriting code.

## 2. Audience

All four groups are first-class users. Copy and categories should serve each of them:

| Group | What they look for |
|---|---|
| Skilled trades / aircraft maintenance | Depot maintenance, A&P, sheet metal, avionics, electricians |
| Engineers & software | Aerospace, systems, embedded, software (e.g., Sentinel/ICBM, F-35 sustainment) |
| Students / new grads | Internships, entry-level roles (Weber State, USU, U of U) |
| Transitioning military / veterans | Employers near Hill that hire people leaving service |

## 3. Design

**Direction: bold aviation/aerospace.**

- **Palette:** deep navy background in the hero, an amber/safety-orange accent for calls to action and active chips, and a light neutral surface for the card grid. All text meets WCAG AA contrast (4.5:1 for body text).
- **Hero:** site name "Work At Hill", a one-line value proposition (e.g., "Who's hiring at Hill AFB, and where to apply."), a live count of employers, and the search box placed directly in the hero.
- **Motif:** one subtle aviation element (runway centerline stripes or a faint aircraft silhouette as inline SVG). No photos in v1, and no US Air Force or DoD seals, logos, or insignia.
- **Headlines:** page headlines (H1) are not forced into ALL CAPS; they show in Title Case like every other title (see below). Page titles in search results are unchanged.
- **Calm labels:** small labels are sentence case, never tiny all-caps with wide letter spacing (only the big page titles and the calendar month stay in capitals). Card types (employer, news, event, project, resource) are plain small text, not colored pills.
- **One solid amber button per screen:** solid amber is for the main action (Start Here, Sign Up Free, View Open Jobs on an employer page, Send Message). "View Jobs" on employer cards is outlined (`.btn-quiet`: navy outline in light mode, amber in dark), so a list of cards isn't a column of yellow buttons.
- **Title Case everywhere a title appears** (Rob's rule, Dec 22): buttons, page headlines and section headings (h1–h4), title lines (signup, empty-state, menu heads, labels), the Start Here and Browse menus, breadcrumbs, footer links, the Start pages' step titles and "Other starting points", and the home tagline. Following Rob's examples ("Leaving The Military, or a Veteran", "Who's Hiring At Hill AFB, and Where to Apply", "Get The Tuesday Email"), only a, an, and, but, or, nor, to, of and vs stay lowercase, unless first, last or after a colon; numbers ("75th"), acronyms, brands ("Work At Hill", iCIMS, beehiiv), names with a set spelling ("Latter-day") and web addresses stay as written; hyphenated words capitalize each part ("Entry-Level"). A title doesn't end with a period. `titleCaseHtml()` in `scripts/build.mjs` applies this to every finished page (in `withSecurityMeta`), skipping screen-reader-only text; `titleCase()` is the same rule for single strings, and `resume-check.js` uses it for check titles. `verify-page.mjs` checks every title-like element on 21 pages. Names and labels follow the same rule wherever they appear as a label: employer, job-board and program names are stored in Title Case, the employer-type and category labels in `LABELS` are Title Case, and job-type and program names are Title Cased where they show as buttons, list links and menu options (they stay as stored inside sentences and search-result titles, where the build lowercases their first letter). Running text and links inside sentences stay as written. **When the rule makes a short word stand out mid-title (For, By, On, With, Into), reword the heading rather than change the rule** (Dec 27, 2026; Rob keeps "At"): "How to apply to a federal job", "Visiting Hill to interview", "Job seekers who have a disability", "Training costs and funding", "Or browse programs", "Job types" / "Job types and programs" (footer, menu, breadcrumbs, /jobs/ heading; the `<title>` keeps "Jobs by type or program" for search), "Get trained to work at Hill", "More paths to Hill", "More to explore", "<Program> employers", and three training card names. Names other organizations give their own events or programs stay as written.
- **Even line breaks (Dec 29, 2026):** page titles, subtitles and h2/h3 headings use `text-wrap: balance`, so a heading that wraps splits into lines of similar length and never leaves one word alone on the last line ("step by / step."). `verify-page.mjs` checks the titles and subtitles of 8 pages at 390 and 1280 px.
- **Plain headings:** a heading says what the section is in plain words ("How federal panel interviews work", "Veterans' preference for federal jobs"), not an outline-style "Label: subtitle" ("Veterans: federal jobs"), which reads machine-made (Dec 24, 2026). A colon stays only in a real name ("East Campus: New F-35 and T-7A Depot Campus").
- **Content first:** a page opens with its content. Notes on where the data comes from and when it was checked sit at the bottom of the page or section in one short line, and the newsletter card comes after the content (News, Building at Hill, Job Fairs).
- **One left edge:** on reading pages (employer pages, About, How hiring works, Career moves, Jobs by type, Start pages, Privacy) the 760 px text column starts at the page heading's left edge instead of being centered under a wider header (Dec 24, 2026). An employer page's "View open jobs" button and its small print sit right under the heading on phones. On laptops (1024 px and wider, since Dec 31, 2026) they move into an "At a Glance" box in the right-hand column, which used to be empty, while the text column keeps its 760 px width (§4b-3).
- **Top of every page:** a one-line breadcrumb ("Work At Hill › News", "Work At Hill › Employers › Boeing"). The current page shortens with "…" rather than wrapping on a small phone.
- **Short taglines:** the line under each page title says what the page is for in about one line on a phone ("Federal and contractor jobs at Hill AFB, step by step."). Details belong in the page, not the header. Job type and program pages say "N employers near Hill AFB hire for this work" (or "work on F-35 Lightning II"), without ", Utah", which split the sentence at the comma (Jan 1, 2027).
- **Employer pages:** job categories, job types and programs show as three labeled rows of small tags, not runs of links separated by dots.
- **Buttons:** "View jobs", "Visit website" and the other card buttons are sized to their text, not full width, and repeated buttons (View jobs, Visit website, Event details, Read more) carry no "→". Arrows stay only on a few one-off links like "All events →".
- **Home employer list:** with JavaScript it shows 12 cards and a "Show 12 more (N left)" button; a new search or filter starts over at 12, and search and filters always look at every employer. A link to one card (#e-<id>) opens the list down to it. Without JavaScript every card shows. The result count shows only while searching or filtering (the Employers tab already shows the total); it stays in the page for screen readers.
- **Filters row:** Employer type, Job category and Where (Anywhere / Has an off-base office) are all dropdowns, then one on/off button, Veteran-Owned (§4b-7a), instead of a fourth dropdown.
- **One name for each place:** "Employers" in all navigation (the Employers page keeps its search title, "Hill AFB Contractors and Employers"), and "Resume Help" for the home tab and every link to it, with the heading "Resume Help Near Hill" (Rob's choice: title case for this tab's name).
- **Checked dates:** one "Checked Nov 2026" (or "Checked Nov–Dec 2026") line under each group of cards (Get Trained sections, Resume help groups, More ways, nearby employers), not one per card.
- **Runway under the home hero:** four bars at each end and a dashed centerline. On load the site's jet (the amber logo, turned to face right) rolls from just past the left bars to just before the right bars in 3.2 s, and the dashes slide the same distance with the same timing, so they move together at every screen width (both use container units on `.runway`). With reduced motion nothing moves and the jet sits at its stopping point.
- **Cards:** a responsive grid (1 column on phones, 2 on tablets, 3 on desktop). Each card has strong typography, a type badge, and one prominent "View jobs →" button. Cards carry no category tags: the Category filter covers that, and each employer's own page lists its categories.
- **Type:** a system font stack (no web-font download), with large, heavy headings.
- **Theme:** works in light and dark mode, following `prefers-color-scheme`.
- **Footer links:** every page's footer groups its links into three short columns: **Find jobs** (Home, Employers, Openings, Job types, Jobs by program where shown, Job fairs, More ways on the home page), **Get ready** (How hiring at Hill works, Get Trained, Volunteer, Building at Hill, News) and **About** (About, Sponsor while live, Privacy, Instagram). On phones (under 640 px), Find jobs and Get ready sit side by side and About is one full-width row of links underneath, so the columns line up and leave no empty corner. **Laptops (960 px and wider, Dec 29, 2026):** the footer uses the full width: everything before the links (signup, recruiter link, Contact us, disclaimer) sits in `.foot-main` on the left and the three link groups on the right. With a mouse (`pointer: fine`) footer links are 32 px tall instead of 44 px so the columns look tight; touch screens keep 44 px.
- **Bottom line:** every page's footer ends with "© <year> Work At Hill" above a thin rule. The build adds it (`withFooterBase()`, run from `withSecurityMeta`), taking the year from the build date in Mountain Time, so it changes on its own at the first build in January. Templates don't carry it.
- **Footer fine print:** one paragraph: the disclaimer sentence, then "Free for job seekers. Every employer is listed free, and nobody can pay to rank higher.", then any note that page needs (how Openings are sorted, the resume checker's privacy note…).
- **Event cards:** the kind of event shows only when it isn't a job fair (Workshop, Meet & greet); "Listed by …" is small print, on the same line as "Event details" (link first, Dec 24, 2026; a long host name wraps under it on phones). The About page has no "On this page" box (its four sections are short).
- **Disclaimer (footer, always visible):** "Work At Hill is an independent directory and is not affiliated with or endorsed by the U.S. Air Force, the Department of Defense, or any listed employer."

## 4. Employer listings

### Fields shown on each card
| Field | Notes |
|---|---|
| Name | Required |
| Type | One of: `Prime Contractor`, `Subcontractor / Supplier`, `Federal Civilian`, `Services / Support`. Shown as small text above the name, with a dot: green for federal, blue for contractors. |
| Description | One line (≤ 120 characters) about what they do *at Hill*, not a generic company tagline |
| Matches (only while searching) | "Matches: LO technician": the role, or live USAJOBS job title, that made this card match the search (see §5) |
| Job categories | 1–5 tags from a fixed list: `Trades & Maintenance`, `Engineering`, `Software & IT`, `Logistics & Supply`, `Admin & Business`, `Internships & Entry-Level`, `Base Services` (clinic, commissary, Exchange) |
| Primary link | "View jobs →" pointing to the careers page. If possible, the link is pre-filtered to Utah/Hill. |
| Secondary link (optional) | "Agency hiring page" (federal) or "More openings", in the card's **More** menu |
| Open jobs (USAJOBS entries only) | "23 open jobs · checked Nov 6, 2026" ("1 open job", or "No open jobs right now" at 0), shown above "View jobs". It's fetched at build time and refreshed daily (see §4 *Open-job counts*). |
| More menu | A small "More ▾" beside View Jobs, on the same row so cards stay short (a `<details>` inside `.card-actions`), opening upward over the card: "About this employer" (the employer page), the secondary link if any, "Suggest a change" (the recruiter feedback form, prefilled with the employer name, see §7), and the verified date ("Jobs link checked Nov 2026"). One card menu open at a time; Escape or a click outside closes it. |

**Not shown in v1:** logos, clearance requirements, SkillBridge flags, and headcount (see §10). Since Dec 25, 2026, a small "Veteran-Owned" label follows the type for SBA-certified employers (§4b-7a).

### Federal / government employers
The primary link is a **USAJOBS search pre-filtered to the agency and the Hill AFB location**. The agency's own hiring page is the secondary link when one exists. Confirm the exact USAJOBS query-string format during the build by running the search on usajobs.gov and copying the resulting URL. Don't guess parameter names or agency codes.

### Open-job counts (USAJOBS)
- Each card whose primary link is a USAJOBS search (`https://www.usajobs.gov/search/results/`) shows its current open-job count. The count comes from the official [USAJOBS Search API](https://developer.usajobs.gov/api-reference/get-api-search) (`https://data.usajobs.gov/api/search`).
- **Requests:**
  - Headers: `Host: data.usajobs.gov`, `User-Agent: <USAJOBS_EMAIL>`, `Authorization-Key: <USAJOBS_API_KEY>`.
  - Each card's count is `SearchResult.SearchResultCountAll`, requested with `ResultsPerPage=1`.
- **The count must match the "View jobs" link.**
  - The API query is derived from that same URL: `l` → `LocationName`, `a` → `Organization`, `pp` → `JobGradeCode`. Several values are joined with `;`.
  - If the URL has any other parameter, the card shows **no** count rather than one that could disagree.
  - Checked against the live website on 2026-11-06: all 7 counts matched.
- **Build time only.** The browser never calls the API; the page's only third-party request is Google Analytics (§6).
- **Never breaks the site.** If the key is missing or rejected, the API is down, or a response is malformed, the build continues and those cards simply show no count.
- **The date** is the Mountain Time date the counts were fetched.
- **The API key and email are secrets.** They are never logged, printed or written into the page.
- **No redirects, no huge answers** (Dec 28, 2026): the request never follows a redirect (`redirect: 'error'`), because Node's fetch would send the `Authorization-Key` header to the new host. A response over 8 MB (`MAX_BYTES` in `scripts/lib/usajobs.mjs`) is dropped unread; a Hill search answers in well under 1 MB.

### Data file: `data/employers.json`
```json
{
  "bases": {
    "hill": { "name": "Hill AFB", "state": "UT", "path": "/" }
  },
  "employers": [
    {
      "id": "northrop-grumman",
      "base": "hill",
      "name": "Northrop Grumman",
      "type": "prime",
      "description": "Sentinel ICBM program engineering and integration in Roy and Clearfield.",
      "categories": ["engineering", "software-it", "trades-maintenance"],
      "jobsUrl": "https://…",
      "secondaryUrl": null,
      "verified": "2026-11",
      "sourceUrl": "https://…"
    }
  ]
}
```
- `roles` (required, 1–35 unique job titles in sentence case, each 2–60 characters) lists the common jobs and trades the employer hires for **at Hill**, e.g. "Aircraft painter", "IT specialist (network/infosec)". It's used by search and isn't listed on the card.
- `aliases` (optional, up to 8 short names people type, e.g. "LM", "LMCO" for Lockheed Martin) match in search like the name, but are never shown.
  - Each role needs evidence: USAJOBS postings at Hill (current or historic) for federal employers, or Hill-area job postings for contractors.
  - `data/ROLES-REVIEW.md` records the source and confidence of each role. Uncertain ones are flagged there for you to verify before launch.
- `sourceUrl` is internal and never shown on the page. It links to evidence (news, a contract award, an official page) that the employer has a workforce at Hill. It's required, so every listing can be traced back to its evidence.
- `base` lets one employer appear at several bases as separate records, each with its own local description and pre-filtered link.
- `type` and `categories` use slug values. A single map in the JS turns slugs into display labels.
- A JSON Schema (`data/employers.schema.json`) is checked in CI (see §8). Unknown types or categories, missing fields, and duplicate ids all fail the build.

### Seed data
I will draft ~25–40 employers: federal employers (e.g., Ogden Air Logistics Complex / OO-ALC and other units at Hill that hire civilians), prime contractors (e.g., Northrop Grumman, Boeing, Lockheed Martin, L3Harris), and major subcontractors and services firms. **You approve every entry before launch.** Each entry needs a working link and a Hill-specific description. Drop any employer that has no verifiable Hill/Northern Utah presence.

### Finding more employers (`data/CANDIDATES.md`)
- **Sources, searched systematically:**
  - USAspending.gov contract awards with place of performance at Hill AFB (ZIP 84056), ranked by value over the last 3 years.
  - A separate list for nearby ZIPs (Roy, Clearfield, Sunset, Layton, Kaysville, Ogden), counting only Air Force awards from Hill's contracting offices.
  - Falcon Hill Aerospace Research Park tenants, Utah Defense Alliance members, and on-base support employers.
- **Each candidate records:**
  - a source showing a Hill workforce
  - an official careers link
  - roles with evidence
  - confidence
  - a recommendation
- **Not added:** supply-only contractors (fuel, parts, software licenses) are left out because they have no Hill workforce. Construction contractors are flagged, since their crews are temporary.
- **Approval:** candidates wait in `data/CANDIDATES.md` until you approve them, and only then are they added to `employers.json`.
- **Ongoing checks:**
  - Weekly (Mondays): `.github/workflows/employer-leads.yml` opens or updates the `employer-leads` issue; the "WorkAtHill weekly employer scan" Claude task then researches those leads plus news, DoD contract announcements and job boards, logs a new round in `CANDIDATES.md`, and opens an `employer-scan-YYYY-MM-DD` pull request. Merging that PR is the approval.
  - Yearly (January): `.github/workflows/employer-sweep.yml` runs `find-employers.mjs --sweep` (about 3 years of USAspending data, settings in `data/discovery.json` → `sweep`) and opens an `employer-sweep` issue. The "WorkAtHill annual employer sweep" Claude task works through it a week later, rechecks every listed employer and every earlier maybe, and opens an `employer-sweep-YYYY` pull request.

## 4a. Tabs, resume help and events

The page has three tabs below the hero: **Employers** (the default), **Resume help** and **Events**. Each tab shows a count.

- **Tabs and links:**
  - Without JavaScript, the tabs are plain links to three sections that are all visible.
  - With JavaScript, they're ARIA tabs: arrow keys move between them, and the open tab goes in the URL (`?tab=resume`, `?tab=events`), so Back works and a tab can be shared.
  - Old `#resume-help` / `#events` links open the right tab.
  - The hero search searches employers (and site pages, §5), so typing in it switches to Employers.
  - The count badges (employers, resume resources, events) show at every width, the same as desktop. Under 540 px the tabs and badges get tighter, and under 430, 375 and 340 px a little smaller again, so all three tabs fit on one line down to 320 px, even with a three-digit employer count and two-digit resume and event counts.

### Resume help (`data/resources.json`)
- **Who is listed:**
  - Free help near Hill comes first: the base Military & Family Readiness Center, Utah Workforce Services job centers in Clearfield and Ogden, its veteran services, Weber State, Davis Tech and Ogden-Weber Tech career centers, the Davis and Weber county libraries' free online job tools (kind `library`), and the Latter-day Saint employment centers in Layton and Centerville (kind `community`: free, open to everyone). Free national nonprofits for veterans (VR&E, Hire Heroes USA) are listed too, since veterans are a large share of Hill applicants.
  - Free online resume builders follow under "Build Your Resume Online" (`#resume-builders`): the USAJOBS Resume Builder, the Utah Workforce Services Resume Builder, the CareerOneStop Resume Guide and Hiring Our Heroes' Resume Engine (the veteran-specific option: turns military experience into a civilian resume). A note says federal jobs only accept resumes up to two pages. Builders must be free (the build checks it).
  - Paid local resume professionals in Davis and Weber counties follow, under a note that Work At Hill doesn't endorse them and nobody pays to be listed.
  - National firms with "local" landing pages and Salt Lake County firms are left out.
- **Fields:**
  - `id`, `name`, `cost` (`free`/`paid`), `kind` (Military & family, State job center, Veterans, College career center, Private resume writer, Online resume builder, Disability services, Public library, Community job center), `description` (≤160), `services` (1–6), `who` (eligibility), `city`, `url`, `verified` (YYYY-MM).
  - `sourceUrl` is internal, never shown, and required.
  - Optional `contact` (Dec 25, 2026): how to reach the office, `office`, `address`, `phone` (801-777-4681 form), `email` and `hours`, at least one of phone, email or address. Shown on the card as Office / Call / Email / Hours lines (phone and email are 44 px links) and under the item on Start pages. Taken only from the organization's own current site, with the evidence in `RESOURCES-REVIEW.md`; office-level contacts, not named staff, since staff lists change. Set for the veteran help offices: the base Military & Family Readiness Center, Workforce Services' veteran team (Clearfield office plus utahvets@utah.gov) and VA VR&E (Salt Lake City Regional Benefit Office).
- **Approval:** `data/RESOURCES-REVIEW.md` records evidence and confidence, and you approve every listing.

### Events (`data/events.json`, `data/event-sources.json`)
- **Covers:** job fairs, resume workshops and meet-and-greets at Hill AFB or in Northern Utah (the same `data/locations.json` rule as §6). Types: Job fair, Workshop, Meet & greet.
- **Where events come from:**
  - **Curated events** in `data/events.json`, with `start` as `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM` Mountain Time. An optional `details` line (≤200 characters) shows on the card under the place, for what the host's own page or flyer adds: who can come, how to register, a prep session. Search finds it too.
  - **Calendars read at every build:** public calendars using The Events Calendar REST API (Ogden-Weber Tech, Utah Veterans and Military Affairs, Air Force Civilian Service). An event is kept only if its title or category is job-related (`keywords`) and it's nearby, or its title names Hill AFB.
  - **The same polite reading rules as §6:** robots.txt first, a named user agent, timeouts. A failure only drops that calendar.
  - **Links stay on the calendar's own site** (Dec 28, 2026; `onCalendarHost()` in `scripts/lib/events.mjs`): an event whose link is on another host is skipped, and a "next page" on another host isn't followed. `www.` or not counts as the same site. Titles over 200 characters (`MAX_TITLE`) are skipped. Why: Utah Veterans and Military Affairs has a public "Submit an Event" form, so its calendar can carry events from anyone.
- **What shows:**
  - Past events drop off at each build (the daily deploy).
  - The same event listed twice is shown once.
  - A repeating series shows its next date with "repeats (N more dates)".
- **The Events tab** on the home page lists only the upcoming events, then one link, "Yearly events and N more event calendars", to the Job Fairs page, so the two don't repeat each other.
- **The Job Fairs page** (`/job-fairs/`) lists:
  - upcoming events (date, type, time, place, host, details link)
  - "Yearly events to watch for", folded into one closed bar with its count. A yearly event that already has a date coming up (same id prefix, e.g. `utah-virtual-job-fair-2027-01`, or the same title) shows once, as the dated card, and its `#an-…` link lands on that card. (The `annual` list: the Hill AFB hiring event, Utah's virtual job fair, college fairs, the federal resume workshop, and the IRS Ogden Service Center hiring events, labeled "near Hill, not on base")
  - links to more event calendars, in a one-line "More event calendars" bar that opens to the list
  - when the calendars were last checked
  - When nothing is dated, it says so plainly rather than showing a blank list.
- **"Upcoming Events" billboard (Dec 25, 2026; replaced the one-line bar; brought back Dec 30, 2026 after a Dec 27 still bar, Rob: "It was awesome and lets not get rid of it"):** the Employers tab starts with a small navy board that shows one upcoming event at a time: an amber date block, the title, then day, time, place and type. It moves to the next event every 7 seconds, with Previous, Pause/Play and Next buttons (44 px), "N of M", and "All N events →" to the Events tab. Each event links to its details page (new tab), like the Events tab.
  - **Its count matches the Events tab** (the reason it was briefly removed: it said "1 of 6" while the tab said 7). It shows every upcoming event, up to 12 (`BILLBOARD_MAX`), so "1 of 7" and "All 7 events →" use the tab's number. With more than 12 it says "1 of 12 · next 12 of 15". **Don't replace it with a still bar or remove it in a "calmer pages" cleanup** (Rob, Dec 30): fix its counts, motion or accessibility instead.
  - **It stops** while the pointer or keyboard focus is on it, while it's off screen or the browser tab is hidden, and when Pause is pressed. For visitors who ask for reduced motion it starts paused and changes without fading. Only the event on screen can take focus, and screen readers hear changes only while it's paused.
  - **Without JavaScript** it shows the next event and "All events", with no buttons. With one event there are no buttons; with none it says so and points to the yearly job fairs under Events.
  - Code: `renderNextUp` (`scripts/build.mjs`), the billboard block at the end of `assets/app.js`, `.bb-*` in `assets/styles.css`. While a search is active it's hidden, so results sit closer to the search box.
- **Phone search:** while a search is active, a "See N employers ↓" link appears under the search box. Pressing Search (Enter) closes the keyboard and scrolls the result count into view, below the sticky tabs. A search for "remote" or "telework" that finds nothing says that Hill jobs are rarely remote and points to USAJOBS' remote filter.

## 4b. More ways to find Hill jobs (`data/programs.json`)
- **What's listed:** programs and job boards that cover many employers, for example Pathways searches at Hill on USAJOBS, DoD SkillBridge, the Utah Aerospace and Manufacturing Pathway (renamed from the Utah Aerospace Pathway; link updated Dec 31, 2026), ClearanceJobs' Hill AFB search, and Ogden-Weber Tech's public job board. Also volunteering at the Hill Aerospace Museum (Dec 23, 2026): on base, beside active-duty Airmen, and federal postings credit volunteer work; it's on the veteran Start page too.
- **Where:** a one-line bar at the bottom of the Employers tab, after the employer grid ("More ways to find Hill jobs · 9 programs and job boards: …"). It opens (a `<details>`) to the grouped cards. That keeps three tabs, which all fit at 320 px.
  - It's linked from the search empty state ("More ways to find Hill jobs ↓") and from the footer; both links open the Employers tab at the bar and open it.
  - Without JavaScript, it shows as part of the Employers section.
- **Each entry:** grouped by kind (Programs, Job boards, State services, On-base help, College job boards), A–Z, with a name link (new tab), a one-line "who it's for" (≤100 characters) and the month it was checked.
- **Fields:** `id`, `name`, `kind`, `who`, `url`, `verified` (YYYY-MM), and `sourceUrl`, which is internal and never shown. The build validates them.
- **No duplicates:** offices already on the Resume help tab appear here only for separate *job* help, such as a public job board.
- **Review sheet:** `data/PROGRAMS-REVIEW.md` holds the evidence and the maybe/skip list.

## 4b-2. Employer Directory (`/employers/`)

One shareable page listing every Hill employer, grouped by type (Prime contractors, Subcontractors & suppliers, Federal civilian employers, Services & support), A–Z within each group.

- **Built from `data/employers.json` at deploy time**, with the same cards as the homepage. Editing the JSON and pushing updates both pages. The page works without JavaScript.
- **Search box and an "Employer type: All ▾" dropdown (All plus one per type; it closes after a pick, shows the pick and turns amber while one is on):** `assets/directory.js` runs the shared search in `assets/search.js`. Groups with no matches hide, and the URL keeps `?q=` and `?type=` so a filtered view can be shared.
- **Layout:** one column under 640 px.
- **Linked from:** the homepage hero ("Employer Directory →") and the footer of every page.

## 4b-2a. Aerospace employers near Hill, off base (`data/nearby.json`)
- **What it is:** a short list at the bottom of `/employers/` of aerospace plants in Davis and Weber counties that make or repair aircraft, engine and missile parts, the test equipment for them, or airport equipment (test and airport equipment added Dec 24, Rob), but don't staff Hill itself (Williams International, Parker Aerospace, Barnes Aerospace, Janicki, Apogee Worx, Mission Support, Richard Manufacturing, WesTest Engineering, Design Criteria, Kings Peak Manufacturing, Oshkosh AeroTech, Rantec Power Systems, JD Machine, Borsight, PCC Structurals, LeanWerks, Karman Space & Defense, Dynamic Industries, Camnetics Manufacturing, TORQ Manufacturing, Focus Manufacturing Services, TCR Composites, Cutting Edge CNC, Foremaster Tool, Sharp Tool Manufacturing, Forge Heavy Industries, FoxFab Laser and Machine). They fail the supply-only rule in §4, so they never go in `employers.json`; this section lets people looking for work "around Hill" find them without blurring the main directory.
- **Each entry:** name linked to the company's own careers site (new tab; its own home page when it has no careers page yet, as with Mission Support, and the line says how to ask about jobs; one exception, Camnetics, links its Indeed job listings while its own site has a broken certificate (Rob, Dec 25), and its line says so), city, one line on what they make and who they hire (≤160), and the month it was checked. No cards, no job counts, no employer pages, not in search or the Tuesday email.
- **Fields:** `id`, `name`, `city`, `what`, `url`, `verified` (YYYY-MM) and `sourceUrl` (internal). The build rejects an id that is also in `employers.json`, so a company is listed in one place only. If one later shows a real Hill workforce, it moves to the directory through `CANDIDATES.md` as usual.
- **Kept current:** the weekly link check covers every link, and the freshness check flags entries not re-checked in 12 months. Evidence lives in `CANDIDATES.md` under "Off-base aerospace list".

## 4b-2b. Board notices (`data/notices.json`)
- **What it is:** a short, dated line above an employer's View Jobs button when its job board is down for everyone, so people know the problem isn't on their end. Added Dec 24, 2026 for the iCIMS outage (iCIMS took all its products offline on Dec 17).
- **Where it shows:** every place with that employer's View Jobs button: directory and home cards, job-type and program cards, and the employer page. The line links the page that says the board is down.
- **Fields:** `id`, `text` (≤200), `linkText` (≤40), `employers` (ids in `employers.json`), `sourceUrl` (https, link-checked weekly), `checked` and `until` (YYYY-MM-DD). The build validates them.
- **Ends by itself:** a notice shows from `checked` through `until` (Mountain time) and drops out of the next build after that. Remove it as soon as the boards load again. Evidence goes in `data/NOTICES-REVIEW.md`.

## 4b-3. Employer pages (`/employers/<id>/`)

One page per Hill employer, so each one can be found in search ("Boeing jobs Hill AFB") and shared on its own.

- **Built from `data/employers.json`** by `renderEmployerPage` and `templates/employer.html`, on every deploy (including the daily rebuild). No JavaScript.
- **At a Glance (Dec 31, 2026, Rob's yes):** the apply box (board notice, open-jobs count, hiring record, View Open Jobs, secondary link, "Jobs link checked") and a short fact list share one `<aside class="emp-side">`, placed first so phones still see the button right under the heading. The facts are **Where** (`worksiteText()`, or "Hill AFB"), **Hires for** (up to 3 of the page's job types and programs, one per line, linked) and **Veteran-owned** when the SBA certification is on file. They add nothing the page body doesn't already say, so on phones they're hidden (CSS) and only the apply box shows. From 1024 px the main area becomes two columns: the 760 px text column and a 19rem box that stays in view while you scroll (`position: sticky`). The employer type isn't repeated there, because the badge above the heading shows it.
- **Contents:** breadcrumbs (Home › Employers › name, also as `BreadcrumbList` JSON-LD), type badge, the "View open jobs" button (plus the secondary link), what they do at Hill, kinds of work (`roles`) and category pills that open the home page filtered by that category, recent job titles read at build time (USAJOBS for federal cards, careers sites for contractors; up to 20, with the date checked), "Before you apply" only when there is something true of this employer (its hand-checked `page.tips`, and for federal employers the two-page resume limit), then one line of links: How hiring works · free resume help · trade schools (trade employers) · job fairs. Since Dec 24, 2026 the general advice is that one line, not four bullets repeated on every page, so employer pages don't read as one template; up to 6 similar employers (share a category; same type breaks ties) and "Suggest a change".
- **Hand-checked detail (`page`, optional):** some employers carry extra content that appears only on their own page. `title` (≤60) and `description` (≤160) are what search engines show; `more` (1–4 paragraphs) goes under "What they do at Hill"; `tips` (1–5) make up "Before you apply"; `related` links employers on the same work; `checked` (YYYY-MM) shows as "Details checked". `orgs` (optional, 2–8) lists the organizations that hire under one employer, shown as "Who Hires at Hill" under "What they do at Hill": each has a `name`, `what` (who they are), `how` (how they post jobs) and one https link (`label`, `url`) to where they post; the weekly link check opens each link. First used Dec 24, 2026 on Air Force Civilian Jobs At Hill (depot, 75th ABW, AFLCMC, AFNWC, Air Force Civilian Service), after the weekly competitor review found Weber State's Hill page explains Air Force hiring organization by organization. Job requirements (experience, license, clearance, physical) are never listed, because they vary by position: the page tells people to read the posting. The build rejects unknown employer ids and dollar figures. Evidence and confidence for every fact: `data/EMPLOYER-PAGES-REVIEW.md`. A reminder in `data/freshness.json` brings them up every 6 months.
- **Search description** (Rob, Dec 25, 2026): with openings read, the meta and `og:description` start with the count and the date of the read, "14 openings near Hill AFB as of Dec 25.", then the hand-written `page.description` or the default, clipped to 160 (`employerDescription()`). The count is the openings the page lists, so the two always agree. No openings read, or a board the build doesn't read: the description alone, never "0 openings". Why: Search Console showed several employer pages near page one with impressions and no clicks (Amentum at 9.8, ES3 at 10.6, 75th Medical Group at 7.2, Dec 15), so the line under the title has to give a reason to click. Check the clicks at the Feb 22 pull.
- **Linked from:** every card's name, on the home page and the directory. Listed in `sitemap.xml` and sent to IndexNow after a push.
- **Still no `JobPosting` data:** titles are shown as plain text, never as job postings.
- **Clearance share:** when some current titles mention a clearance (`mentionsClearance()`), the openings section says "N of M current openings mention a security clearance in the title" and links to `/openings/?employer=<id>&clearance=1`. With none, nothing is said: titles alone can't show a job needs no clearance. No hand-entered "typical clearance" labels.
- **Programs:** "Programs at Hill: F-35 jobs · F-16 jobs" links to the program pages that list the employer (§4b-10).
- **Hiring record line** (added Dec 24, 2026): in the "View open jobs" box, e.g. "Hiring record: **24** different Hill-area job titles on their careers site, Dec 4–24, 2026." (federal employers: "on USAJOBS"). Counted from the daily hiring record (§6b) by `scripts/lib/employer-record.mjs`:
  - Window: the last 90 days the record has, up to today. The same title at the same employer counts once.
  - Only days the employer was actually `read` count; `reused` and `failed` days add no titles. When it wasn't read every day, the line adds "Checked on N of those M days."
  - Shown only for employers read on at least 7 days in the window; an employer read every day with nothing listed says "no Hill-area openings".
  - Employers whose boards the build doesn't read (`job-sources.json` "skipped") get no line. That's 44 of 71 contractors on Dec 24, 2026, including most of the thin pages; reading more boards is what would reach them.
  - Data: the deploy's build job clones the public `hiring-history` branch read-only (no credentials) into `.hiring-days/` and passes `--hiring-days .hiring-days`. If the clone fails, the build warns and the pages go out without the line. Local builds have no line unless given a checkout (`git worktree add ../history origin/hiring-history`).

## 4b-4. Jobs by type (`/jobs/` and `/jobs/<id>/`)

One page per kind of work ("Aircraft mechanic jobs at Hill AFB"), so people searching for their trade or field find the site, plus an index at `/jobs/`.

- **Data:** `data/job-types.json`. Each type has an `id`, `name`, `group` (trades, tech, support), a short `intro`, `match`/`exclude` patterns (case-insensitive regular expressions tested against each employer's `roles`), an optional `category` (lists every employer with that category instead), `pay` (wg, gs or mixed, picks the pay tip), `trades` (adds the Get Trained link) and `related` types. The build checks every field, that each pattern compiles, that `related` ids exist and that each type matches at least one employer.
- **Each page:** breadcrumbs (+ `BreadcrumbList` JSON-LD), the intro, a card per employer, A–Z, with its matching roles (or its description for category types), up to 3 matching live job titles ("Open now", from USAJOBS or careers sites, same patterns) and "View jobs"; a dated total of matching openings; the job-type signup card for the Tuesday email (§7a), after the employer cards; "Good to know" tips (pay, federal vs contractor, Get Trained for trades, resume help and job fairs); related job types.
- **Linked from:** the home hero ("Browse jobs by type"), the directory tagline, each employer page ("Browse by job type"), and every page's footer. Listed in `sitemap.xml` and sent to IndexNow after a push.
- **Adding a type:** add an entry to `data/job-types.json` and push. Keep `intro` to facts true for every employer it lists.
- **Programs (optional):** a type may carry `programs` (2–8 items: `name`, `what`, `how`, `label`, an https `url`) and `programsChecked` (YYYY-MM). They show as "Student Programs at Hill" between the employer cards and "Good to know", each with a link to the program's own page and a "Checked" note (`jobTypePrograms()`). The build rejects dollar figures there, and the weekly link check opens each link. Used on Internships & entry-level since Dec 24, 2026 (PCIP, PALACE Acquire and Copper Cap, SMART, Pathways, WRP); evidence in `data/PROGRAMS-REVIEW.md`, yearly reminder `student-programs` in `data/freshness.json`.
- **Index counts:** `/jobs/` shows each type's employer count plus its live openings ("38 openings, 6 new this week": the same matching titles its page counts), dated, and an "Or browse by program" list (§4b-10).

## 4b-5. Openings (`/openings/`)

Every current opening the build can read, on one page, so the site works like a job board without taking applications.

- **Source:** the same build-time reads as the live titles: USAJOBS for federal cards, each contractor's careers site for the rest (§6). Each opening is a job record (`scripts/lib/jobs.mjs`): title, plus where the source gives them a **link** to the posting, its **posted date** and its **pay range**.
  - Links must be https and on the source's own host (USAJOBS links on www.usajobs.gov); anything else is dropped and the row links to the employer's job board instead ("Search their job board").
  - **Money rule (Rob, Dec 17, 2026):** no contract values and no pay tables anywhere on the site. The only dollar figures allowed are pay ranges as listed in an employer's own posting, on that opening.
  - Pay is shown only as posted, never estimated. Hourly pay must be $5–$300 and yearly $10,000–$500,000, or it's left off.
  - **Where pay comes from:** USAJOBS and ApplicantPro give it as data. Boeing, KIHOMAC, Credence, RMC, GMRE and Greenhouse boards state it, if at all, in text we already read. STi and Textron Systems don't list any (checked Dec 31, 2026). Everyone else on Eightfold, Workday, Phenom, ApplicantPro or ES3 states it, if at all, inside each posting, so `scripts/lib/pay.mjs` reads those one by one.
  - **What counts (`payFromText`):** a dollar range labelled as salary, pay, compensation or wage. With no unit stated, $10,000 and up is yearly, and a range like "$18.50 - $33.50" (cents on both ends) is hourly; anything else needs its unit. Bonuses, budgets, per diem and the like don't count, nor does a range whose top is over 5 times its low end.
  - **Right place:** a range the posting ties to another state is dropped. If it lists one per city, the Northern Utah one is used.
  - **More than one range:** shown as one span only when the posting gives one per job level ("$44,400–$87,900 a year, across 2 levels"). Otherwise it's unclear which applies, so none shows.
  - **Polite reading:** each posting is read once and remembered in `.cache/posting-pay.json` (30 days with pay, 14 without; dropped 45 days after the opening goes away). New postings go first. Robots.txt is checked, requests to one site are 2.5 s apart, and a build spends at most 5 minutes on it; the rest wait for the next build. The first "too many requests" gets a one-minute pause; a second one, or 3 failures in a row, stops that site until then. Raise `PAY_VERSION` when the reading rules change. `--no-pay` skips it. The build log lists how many openings have pay, by employer.
  - Field names were checked against each live system in a browser on 2026-11-30 (Eightfold `positionUrl`/`postedTs`, Workday `externalPath`/`postedOn`, Phenom `jobId`/`postedDate`, Workable `url`/`published_on`, ApplicantPro `jobUrl`/`startDateRef`/`minSalary`/`maxSalary`, ES3 and Radancy page links). Greenhouse (`absolute_url`, `first_published`, `content`) added Dec 20, 2026 and checked in its pull request's live build. RMC, Textron Systems, GMRE and STi checked in a browser Dec 31, 2026.
- **"New this week":** posted in the last 7 days, or (with no posted date) first seen by the build in the last 7 days. First-seen dates live in `.cache/title-history.json` (`--history FILE`), which CI restores from the GitHub Actions cache on every run and saves only from main-branch runs. On the history's first day nothing counts as new; titles gone for 45 days are forgotten, so a repost is new again. If the cache is lost, a new history starts the next day.
- **Order:** newest first (posted date, else first-seen date), undated last, then employer A–Z, then title. Nobody can pay to rank.
- **Page:** a filter box (every word must start a word in the title or employer), a job-type menu (types with openings, with counts), an Employer menu (All employers, Federal civilian, Contractors), a pay menu (below), the "New this week" and "Clearance in title" toggles, and `?employer=<id>`. The three menus share one row where they fit (from employer pages). Since Jan 1, 2027 they have one width (14rem from 640 px), so a long job-type option no longer pushes Pay onto a second line. From 768 px each opening's Share and Save buttons sit at its top right, beside the title, instead of on a line of their own, so rows are about a quarter shorter; on phones they stay under the job. Filters go in the URL (`?q=&type=&pay=&new=1&kind=&employer=`). Without JavaScript every opening shows and the filters are hidden.
- **Pay menu:** "Pay listed", then "Reaches $40,000" up to $150,000, with counts. An opening matches when the top of its range reaches the amount. Hourly pay is compared at 2,080 hours a year, for the filter only. While it's on, a note says so and how many more openings list no pay, so nobody mistakes "not listed" for "pays less". The list is never sorted by pay.
- **Elsewhere:** employer pages and job-type pages link live titles to their postings, with New and pay; job-type pages show the pay posted on matching openings ("Pay posted on 3 of these openings: …", plus the median low and high ends once 5 openings post pay the same way) and "See all N →" to `/openings/?type=<id>`; employer pages with more than 20 openings link to `/openings/?employer=<id>`. The home hero has a "Latest openings (N)" button, every footer links Openings, and site search finds it.
- **Share:** `assets/share.js` adds a small, quiet "Share" button (with a share icon) to every opening, next to Save, and shows "Send this page to a friend" on each employer page. It opens the phone's share menu, or copies a link, or falls back to email. A shared opening links to `/openings/?q=<title>&employer=<id>`, so a friend who opens it after the job closes still lands on the other openings. GA4 gets a `share` event with the method and employer, never the recipient.
- **Tuesday email card:** under the list, after "Show more" (so after the first 25 openings with JavaScript), the job-type signup card (§7a). It follows the Job type menu: "Get New Aircraft Mechanic Jobs Every Tuesday" and `utm_campaign=openings-aircraft-mechanic` when a type is picked, "Get New Hill Jobs Every Tuesday" and `openings` otherwise or without JavaScript. Each menu option carries its wording (`data-signup-title`, `data-signup-lead`), and `assets/openings.js` only sets text and an https link. Left off when there are no openings.
- **"Got hired? Help the next person":** a short block on Career moves only (it was also under the Openings list until Dec 27, 2026), offering the Tuesday email and the About form's "I work at Hill and can help a job seeker" choice (the start of the warm-intro volunteer list).
- **Analytics:** title clicks send `view_jobs` with `link_type: posting` (or `jobs` for the board fallback) and `page_type: openings` on this page.
- **Closing dates:** federal openings show "Closes <date>" from the USAJOBS close date (`ApplicationCloseDate`). An opening whose close date has passed never shows, even if a source still lists it (`isClosed()` in `scripts/lib/jobs.mjs`); otherwise a closed posting drops off at the next morning's rebuild, when its source stops listing it.
- **Earlier reads:** when a careers site can't be read and the build shows its openings from an earlier day (up to 3 days), the page says so after the "checked" date: "Openings from <employer> are from <date>, the last time its site could be read."
- **Clearance in title:** a title that says Secret, Top Secret, TS/SCI, SCI, clearance or polygraph (`mentionsClearance()` in `scripts/lib/jobs.mjs`) gets a "Clearance in title" tag and a filter pill (`?clearance=1`). Only the title is checked, and the pages say so: many cleared jobs mention the clearance only inside the posting.

## 4b-5b. Future Jobs (`/future-jobs/`)
Jobs an employer has posted ahead of time (Rob, Dec 31, 2026: future or upcoming contracts go in a separate tab, more like news of jobs to come).
- **What counts (`futureKind()` in `careers.mjs`):** `award`, the posting says it's contingent on a contract award or "Pending award"; `ahead`, the company has the contract but the posting covers "current and future opportunities" (STi). Read from the employer's own posting on every build. When the wording goes away, the job moves to Openings by itself.
- **Kept apart:** `fetchCareers()` returns them in `future`, not `jobs` or `titles`. So they're never in Openings, job counts, "New this week", search by job title, the hiring record or the Tuesday email. They don't count as the open job an employer needs to be listed.
- **Page:** `templates/future-jobs.html`. Openings and Future Jobs share two tabs, **Open Now** and **Future Jobs** (`renderOpeningTabs()`, plain links). One news-style card per employer and reason (`futureCards()`): why it isn't open yet, the titles with links, posted date and posted pay. Newest posting first, then A–Z. A note at the top says these aren't open jobs.
- **Also shown:** a short "Future jobs at Hill" list at the top of News (hidden when there are none), and one line on the employer's page.
- **Never here:** contract names, numbers, values, or who is bidding or won. That's contract watch, which stays off the site.
- **Location:** same filter as Openings. GMRE's "Remote Worker" postings don't say where the work is, so they aren't listed anywhere.

## 4b-5a. Saved jobs and searches (`/saved/`)
- **What:** a Save button on every opening row (Openings, Have a clearance?, program pages) and "Save this search" on the Openings page, for any mix of filters except "New this week". A link shows how many are saved.
- **Where it's kept:** only in the visitor's browser (`localStorage`, key `workathill.saved.v1`). No account, and nothing is sent to the site. Google Analytics counts `save_job`, `save_search` and the matching `unsave_*` events, with no details. Up to 200 jobs and 20 searches.
- **Ids:** each opening has a `data-id`: the first 12 characters of a SHA-256 of its posting link (or employer and title when it has none), so it stays the same from build to build.
- **New since your last look:** a saved search remembers the ids it showed. When the person opens it again, openings it hadn't shown get a "New since your last look" tag, and the list is updated.
- **The Saved page:** noindex and out of the sitemap. It loads `/openings/openings.json` (today's openings, short keys) and runs the same filter rules as the Openings page (`assets/match.js`, shared with the tests). For each search it shows today's count and how many are new; for each job, the title, employer, pay and date saved, or "No longer listed here" once the posting drops off. Without JavaScript, or where the browser won't store anything (some private windows), it says so.
- **Later:** email alerts would reuse the same saved searches and `openings.json` (see the to-do list).

## 4b-6. Have a clearance? (`/cleared/`)

For people who already hold a clearance and want a better job.
- A count and "See all N" (to `/openings/?clearance=1`), the 10 newest openings whose titles mention a clearance, and employers by how many such openings they have right now (then A–Z), each linking to `/openings/?employer=<id>&clearance=1`.
- "Before you apply": active vs able to obtain, and that only an employer can request a clearance, linking to the guide's Security clearances section (which links back here).
- "More places to look": ClearanceJobs for Hill (`data/programs.json` id `clearancejobs-hill`), the IT & cyber and Fire, police & security job types, Openings and the Employer Directory.
- With no clearance titles in a build, it says so and keeps the other links. In the sitemap and site search; `page_type: cleared` in analytics.

## 4b-7. Where they work (`worksite`)

- **Data:** optional `worksite` on each employer: `onBase: true`, `falconHill: true` and/or `offBase: ["Clearfield", …]`. Recorded only where the employer's researched description (and source) says so; "at Hill AFB" alone isn't enough. Evidence and the open list are in `data/WORKSITE-REVIEW.md`.
- **Falcon Hill** has buildings inside and outside the base fence, so it's its own value, never counted as off base. Employer pages add "ask whether you'll need base access".
- **Shown:** on employer pages (under "What they do at Hill"), always. On cards, only when there's more than "on base" to say ("On base at Hill AFB · Offices in Roy and Clearfield", "Falcon Hill research park"); a card for an employer that is only on base skips the line (Dec 22, 2026), since most Hill employers are and the line repeated on almost every card.
- **Home pill "Has an off-base office"** (`?where=off`): employers with an `offBase` city. Deliberately not "no gate access needed": contractors with offices in town may still send people onto the base.

## 4b-7a. Veteran-owned (`vetOwned`)

- **Data:** optional `vetOwned` on a contractor: `cert` (`SDVOSB` service-disabled veteran-owned, or `VOSB` veteran-owned), `checked` (YYYY-MM) and `until` (the certificate's end date, YYYY-MM-DD). Only an **active SBA VetCert** found in SBA's own search ([search.certifications.sba.gov](https://search.certifications.sba.gov/)) counts; a company calling itself veteran-owned, or a self-certified box in SAM, doesn't. The SBA record's website must match the careers link we list, or the company's site must link to it. Evidence, the companies left off and how to recheck are in `data/VETERAN-OWNED-REVIEW.md`. Federal employers can't carry it (the build stops).
- **Expiry:** the build takes the label off any employer whose `until` has passed and prints a warning, so the site never shows an ended certificate.
- **Shown:** a "Veteran-Owned" label after the type on the card; a line on the employer page under "Where they work" ("Service-disabled veteran-owned small business, certified by the SBA (checked Dec 2026). Anyone can apply."); a **Veteran-Owned** on/off button in the home filter row (`?owner=vet`), amber when on like a picked menu, with no check mark so its width stays the same and it sits beside "Where" on a 390 px phone; and an A–Z list on the veteran Start page (§4b-8). A separate tab was left out: the site is already busy, and the filter does the same job.
- **Wording:** always "Anyone can apply". The certificate is about who owns the company, not who it hires.

## 4b-8. Start here (`/start/<id>/`)

- **Home button:** under the search box, an amber "Start here" button opens a dropdown of the situations: Separating or a veteran, No degree want a trade, Student or new grad, Have a clearance (straight to `/cleared/`), Already work at Hill, Military spouse, Have a disability. Next to it, a "Latest openings (N)" button, then a "Browse" dropdown holding the other hero links, eight since Dec 30, 2026 (Employers; Job types and programs: F-35, Sentinel → /jobs/; Job fairs and hiring events → /job-fairs/; New to Hill hiring? How it works; Get trained: trades, engineering, IT and cyber → /get-trained/; Volunteer and network: Red Cross, chambers and local groups → /volunteer/ (added Dec 30, 2026); New construction at Hill: future jobs; News from Hill → /news/). Three hero buttons in all: the separate News button was removed Dec 27, 2026, since the Latest News bar sits right below the hero. The dropdowns are `<details>`, so they work without JavaScript; app.js keeps one open at a time and closes them on Escape or an outside click.
- **Data:** `data/paths.json`. Each item is a `ref` to something already on the site (`guide:`, `program:`, `resource:`, `training:`, `training-section:`, `jobtype:`, `openings:<type>`, `employer:`, `page:`), with an optional one-line `note`; without one, the item's own description is used. The build fails if a ref doesn't resolve, so pages can't point at removed data. `"vetOwned": true` on a situation (only the veteran one) adds "Veteran-Owned Companies at Hill" after the items: the SBA-certified employers A–Z, plain links that work without JavaScript, the SBA source and month, and "Show them in the employer list →" (`?owner=vet#results`).
- **Each page:** breadcrumbs, the situation's intro, the numbered items (outside links open in a new tab), and links to the other situations and the guide. An item may carry `"stage"`, a short heading: it starts a new stage, and the items after it belong to that stage until the next one. Then the page shows one headed, numbered list per stage instead of one long list (the first item must have a stage; each heading once). **Veteran page scope (Rob, Jan 1, 2027):** its items may be local help for veterans that isn't tied to a Hill job (benefits, VA claims and ratings, health care, counseling, housing, and local trade paths that take military experience, such as the Isuzu veterans apprenticeship). Local only and first-party sources, like everything else, and kept small. `"helpFirst": true` (veteran page only) adds one closed `<details>` line under the intro, "Need help with benefits, health care, counseling or housing first?", kept quiet on purpose (since Dec 29, 2026 it uses the same right-side arrow as every other drop-down on the site, turning when open, instead of the browser's ▶): inside are the Veterans Crisis Line (988 then 1, text 838255) and up to six local entries from `data/veteran-help.json` (name, one line, contact details, checked month; build-validated like resource contacts; evidence in `data/RESOURCES-REVIEW.md`). Today: Utah Veterans Affairs claims help, the South Ogden Vet Center, the Ogden VA Clinic and Homeless Veterans Fellowship. An entry may add `tip` (≤260 characters) and `tipLink` ({ text, url }), shown as one indented line under it. The state office's tip (Dec 26, 2026) covers rating appeals: free help there, and if someone hires a lawyer or claims agent, VA must accredit them, they can't charge for a first claim, and fees paid from back pay are generally capped at 20%, with a link to VA's accredited-representative search. No law firms are named. It works without JavaScript and isn't in site search. Closed, its text is gray; pointing at it (or tabbing to it) turns the text and border the link color, a quiet "tap to open" cue (Dec 25, 2026). Its last line reads "Last checked Dec 2026" (the oldest `verified` month). A Claude scheduled task rechecks every entry, the crisis line and the veteran office contacts on their own sites every two months (the 10th of Feb, Apr, Jun, Aug, Oct and Dec; Rob changed it from yearly on Dec 26, 2026) and opens a PR; the build also warns about any entry not checked in over 3 months. Since Dec 25, 2026 the veteran page uses three: Still Serving or Getting Out (SkillBridge, the rules by rank and preference), Free Help and Connections (the three help offices with their contact details, and museum volunteering), and Applying and Interviewing (applying, interviews, cleared jobs, openings, getting to work). Pages without stages keep one list. In the sitemap and site search (kind "Start here").

## 4b-9. Career moves (`/career-moves/`)

For people already working at Hill who want a better job. A static, sourced page like the guide (same rules: official .gov pages, quoted in `data/GUIDE-SOURCES.md` section 6, checked by the weekly link check).
- **Already a federal employee:** status candidates, reinstatement, limited areas of consideration, GS time in grade (5 CFR 300.604), ratings and awards on the resume, WL/WS (links to the guide's pay section).
- **Contractor → federal:** "All Sources" means anyone may apply; experience outside the government counts (OPM qualification policies); Direct Hire and the two-page resume (links to the guide).
- **Federal → contractor:** the post-government law doesn't bar taking a private job but limits some contacts (OGE); ask your agency ethics official; contractors set pay.
- **When your contract changes hands:** no right of first refusal (DOL rescinded the rule Dec 22, 2025); Service Contract Act wages still apply, including a predecessor's union-contract rates. No dollar figures on the page.
- Linked from the home "Start here" row ("Already work at Hill"), the guide's tagline, site search, and the sitemap.

## 4b-10. Jobs by program (`/programs/` and `/programs/<id>/`)

One page per aircraft or mission ("F-35 jobs at Hill AFB", "Sentinel & Minuteman III jobs"), for people who search by program rather than by company.
- **No separate index (Dec 24, 2026):** the program list lives on `/jobs/` ("Jobs by type or program"), in the "Or browse programs" section (`#programs`), with each program's employer count, the openings that name it (and how many are new this week) and the note on how employers are matched. `/programs/` is a small noindex page that forwards there (meta refresh plus a plain link, canonical `/jobs/`), so old links and bookmarks still land; it isn't in the sitemap. Program pages' breadcrumbs and footers link to `/jobs/#programs`.
- **Data:** `data/missions.json` (called "missions" in code so it isn't confused with `programs.json`). Each has `id`, `name`, `short`, `intro`, `match`/`exclude` (regular expressions tested against each employer's published `description` and `roles`), `titles` (patterns for live opening titles that name the program) and `related`. The build checks the fields, the patterns, the related ids, that each program lists at least 2 employers, and that no `intro` has a dollar figure.
- **Where the tags come from:** only the employer descriptions and roles already on the site, which come from public sources (`ROLES-REVIEW.md`). Never contract award data: no page names a contract, an awardee list or a value.
- **Each page:** breadcrumbs (+ JSON-LD), the intro, "Openings that name <program>" (titles matching `titles`, from any Hill employer, newest first, up to 25, dated, with New), a note that many program jobs don't name it in the title, a card per employer A–Z showing its description and the roles that name the program, a link to its current openings (all of them, labeled as such) and "View jobs"; tips; related programs.
- **Programs now:** Sentinel & Minuteman III ICBM, F-35, F-16, A-10, the Ogden ALC depot, and networks/data centers.
- **Linked from:** `/jobs/` (Browse menu: "Jobs by type or program"), the Employer Directory tagline, each employer page, `/cleared/` (ICBM and networks), site search (kind "Program") and the sitemap; sent to IndexNow. `page_type: program` in analytics.
- **Later, not yet:** town pages (Clearfield, Layton, Roy, Ogden) wait until every employer's `worksite` is filled in (`WORKSITE-REVIEW.md`), so those pages aren't incomplete.

## 4c. How hiring at Hill works (`/how-hiring-works/`)
- **What it is:** a short, plain-language page (about 850 words) in five sections:
  - federal vs. contractor jobs
  - how pay works: GS ("Rest of U.S." locality), WG (Utah wage area 139), NH pay bands, and Service Contract Act pay for contractors
  - security clearances, including what "required" and "able to obtain" mean in postings
  - getting on base for an interview (REAL ID, plus a link to Hill's own visitor page)
  - SkillBridge (limits by rank, defense company exception), veterans' preference (category rating vs points, documents, Direct Hire), VRA/30%/VEOA, the 180-day rule for military retirees, military spouse hiring, and VEVRAA for contractors
- **Who hires on the federal side:** the first section ("Federal job or contractor job?") ends with "Who Hires on the Federal Side at Hill": one line per `type: "federal"` employer in `data/employers.json`, linked to its `/employers/<id>/` page, with its one-line description (`renderFederalEmployers()`). It's built from the data, so it follows the employer scans with no hand edits, and it adds no new facts (each employer's evidence stays in its review files). Added Dec 24, 2026, after the weekly competitor review found Weber State's Hill page explains Air Force hiring organization by organization.
- **Where:** its own page, built from `templates/guide.html`. Linked from the hero ("New to Hill hiring? How it works →"), the footer and the Resume help tab.
- **Your VA disability rating and Hill jobs** (`#va-rating`, added Dec 26, 2026, Rob's ask): what each rating level opens up (any rating: 10-point preference; 10%+: listed ahead in most hiring and VR&E; 30%+: the noncompetitive authority; Direct Hire caveat), the increase claim vs the three decision reviews with their 1-year windows, free accredited VSO help (Utah numbers from veterans.utah.gov) and the rules for paid lawyers and agents, and the VA civil service preference letter. Preference details stay in "Veterans and military spouses"; this section links there. No law firms named. Evidence: `data/RESOURCES-REVIEW.md` → "Guide: VA disability rating". Linked from the veteran Start page (Free Help and Connections).
- **Layout:** each of the 11 sections is a closed bar (a `<details>`) showing its heading; tapping it opens that section. There's no separate "On this page" list, since the bars are the list. A link to a section or its heading from anywhere (for example `how-hiring-works/#scams`) opens that bar and scrolls to it, through `assets/menus.js`; browsers' find-in-page also opens a closed bar. Printing shows every section.
- **Same pattern elsewhere:** Career moves (4 sections) works the same way. Get Trained keeps its two path headings (Skilled trades; Engineering, IT and cyber) with their intros; under them, and for High school, Paying for training, each section is a closed bar with its name and count ("Fast certificates 13"). Links into a section (`get-trained/#degrees`, `#apprenticeships`, a card's `#t-…`) open it.
- **Employer pages:** "Kinds of work" shows 6 roles and one "Show All N" button when there are more than 9 (`assets/more.js`, `data-more="6" data-more-all`; without JavaScript every role shows). Job types and programs share one "Related jobs" row of tags; the broad categories are left off (the home page's Job Category filter covers them) unless an employer has no job type or program. Each similar employer is one link, its name; the list is grouped under a small heading per type, so a type shows once instead of under every name (Dec 24, 2026). Since Dec 29, 2026 each type is a column of small cards (name and an arrow, the whole card a link, at least 52 px tall): the columns sit side by side when they fit (laptops) and stack on phones.
- **Resume Help tab:** its three groups (Resources, Build your resume online, Resume professionals) are closed bars with their counts; tap one to open its cards. A link to one card or group opens its bar.
- **Building at Hill cards:** the employers and programs a project means jobs for show after "Jobs at:" as one wrapped line of links separated by dots (Dec 24, 2026; it was a row of tags, which stacked one per line on phones). "What it means for jobs" is a plain line with a bold label, not a shaded box; Building, News and the weekly email use the same words (Dec 24, 2026; Building said "Jobs it means").
- **News page:** a story's "Read more on…" link sits inside "Read the rest"; a one-sentence story shows it under the story. With JavaScript the page shows the newest 6 stories and "Show 6 more (N left)" (`assets/more.js`, `data-more="6"`); site announcements stay in the feed. A link to an older story (`#n-…`) opens the list down to it, and without JavaScript every story shows.
- **Federal openings** carry details from documented USAJOBS fields (`fedInfo()` in `scripts/lib/jobs.mjs`): occupational series and its name (JobCategory), pay plan and grade range (JobGrade, LowGrade/HighGrade), schedule and appointment. The row shows the grade ("GS-11–12"), plus "Part-time", "Term" or "Temporary" when it isn't full-time permanent. The series number and name, "gs 11", "general schedule" / "wage grade", schedule and appointment are hidden search words, so "2210", "GS-11", "WG-10", "wage grade", "part time" and "term" find federal openings. Clearance and telework aren't documented response fields, so they aren't used.
- **Searches that find nothing** are sent to Google Analytics as a `search_no_results` event with `search_term` (lowercased, up to 50 characters) and `page` (`home` when a typing burst ends with no employers; `openings` after the box has been still for 1.5 s with no openings). Each term once per page view; never a term with "@" or 5+ digits in a row. The Privacy page says so. A monthly list of these terms feeds new synonyms and missing employers.
- **Accent edges:** cards, one-line bars, Get Trained sections, News stories and list rows have a plain 1px border, no amber or navy stripe. Amber edges stay only on a single callout per page (the employer page's apply box, the signup card, guide notes, the resume checker's honesty note) and the "New" tag on new openings (no amber edge on opening rows). On an opening row the job title is the main link; the employer name has a quiet underline.
- **About page:** "Link to Work At Hill" (the share text, the link HTML and their Copy buttons) is one closed bar, since it's mainly for schools and recruiters; a link to `about/#link-to-us` opens it. The contact and Instagram lines stay outside the bar.
- **News and Building cards:** a news story shows its first sentence and "What it means for jobs"; the rest of the summary is behind "Read the rest ▾" (stories of one sentence have nothing to fold). A Building at Hill card keeps where, when, the first sentence of what it is, "What it means for jobs" and its job tags in view; the rest of the description, the dated timeline, the "Next" step and the latest-news date with its source link fold together behind "Read the rest ▾", the same label as News, with "So far" as the heading inside (Dec 24, 2026; one-sentence cards used to say "So far ▾"). On a phone that keeps the page about 1,000 px shorter than showing them all.
- **Home header:** eyebrow, title, tagline, then the search box. The employer total shows on the Employers tab, not as a separate line.
- **Employers page:** each type (Prime contractors, Subcontractors & suppliers, Federal civilian employers, Services & support) is a closed bar with its count. Searching or picking a type opens every group with a match; clearing both closes them again. The nearby (off-base) list stays open below.
- **Long employer lists:** job-type and program pages with more than 15 employers show 12 and a "Show 12 more (N left)" button (`assets/more.js`, `ul[data-more]`); without JavaScript every employer shows, and a link to one card opens the list down to it.
- **Openings filter box** uses the home page's search rules (`search.js` through `match.js`'s `useSearch()`, with `data/synonyms.json` in the page): short words are whole words ("IT" never matches "item"; "A&P" is one word), endings ("mechanics", "internship", "inspection"), "F35" = "F-35", synonyms ("child care" finds "Child and youth…"), and typo fixes, with the count saying which word it searched ("567 openings for “northrop”"). Saved searches count with the same rules (`openings.json` carries the synonyms). Without JavaScript every opening still shows.
- **Home search links to openings:** while searching, a second link under the search box says "N openings match “welder” →" and opens the Openings page with that search. The count comes from `openings/openings.json` (loaded on the first search) with the Openings page's rules, so both pages agree. It hides when no opening matches.
- **Openings page:** with JavaScript it shows the first 25 matching openings and "Show 25 more (N left)"; changing the search or any filter starts over at 25, and the count above the list always gives the full number of matches. A link to one opening opens the list down to it. Without JavaScript every opening shows. Each posting shows once: when one USAJOBS announcement is read for two employers, its row goes under the more specific one (the employer with fewer openings), so every row has its own Save id.
- **Jobs by type / Jobs by program:** one row per item, name left and employer count right, the whole row a link (at least 44 px tall).
- **Employer pages:** the "View open jobs" box says only "Jobs link checked …" (was "Link verified …" until Dec 31, 2026), plus the Hiring record line where there is one (§4b-3); the apply-on-their-site policy lives on About and in the footer.
- **Official sources only:**
  - Every fact links to a .gov or .mil page, and a test fails if any source link is on another domain.
  - `data/GUIDE-SOURCES.md` records each claim with its source URL and a short quote.
  - Claims without an official source are cut. Sites that block automated reading (hill.af.mil) are linked but not restated.
- **Kept current:**
  - The weekly link check covers every source link.
  - Re-check the facts each January, when the GS pay tables and WG schedules change, and update "Last checked" on the page.

## 4d. Get Trained (`/get-trained/`)
- **What it is:** schools, apprenticeships and funding that lead to trades jobs at Hill, in four sections (Fast certificates, Apprenticeships, Aircraft mechanic (A&P) schools, Paying for training) plus "More paths into Hill", which links to the existing More ways section, Resume Resources tab, hiring guide and Employer Directory instead of repeating them.
- **Where:** its own page, built from `templates/training.html` and `data/training.json`, with no JavaScript. Linked from the hero ("Get trained for a trade →") and every page's footer.
- **Each card:** provider, name, where, length, cost and credential when the school publishes them, an optional one-line note, a "Visit website" link (new tab) and the month it was checked. An optional `search` term adds a "Hill jobs" row to the facts ("Search “…” →"), which opens the homepage search, so the card ends with just "Visit website" and the checked date; the build fails if that term finds no employer by its researched `roles`.
- **Fields:** `id`, `section`, `name`, `provider`, `city`, `length`, `cost`, `credential`, `note`, `search`, `url`, `verified` (YYYY-MM), and `sourceUrl`, which is internal and never shown. `length`, `cost`, `credential`, `note` and `search` may be `null`. A top-level `checked` (YYYY-MM) is shown as "last checked".
- **One card outside Hill work (Rob, Jan 1, 2027):** the Isuzu Veterans Apprenticeship Program (diesel technician, Kaysville) is listed under Apprenticeships and linked from the veteran Start page, because it takes military maintenance experience, aircraft maintenance included. The card says it's a truck dealer job near Hill, not on base.
- **Official sources only:** every figure is copied from the school's or program's own page, and `data/TRAINING-REVIEW.md` records the URL and what it said. Figures that aren't published are left out, never estimated.
- **Kept current:** the weekly link check covers every training link. Re-check costs and lengths each July, when tech colleges publish new-year tuition.

## 4d-2. Building at Hill (`/building/`)
- **What it is:** new buildings and construction programs at and near Hill that point to future jobs: the F-35/T-7A East Campus, Sentinel buildings, Falcon Hill offices. One card per project, newest news first.
- **Where:** its own page, built from `templates/building.html` and `data/construction.json`, with no JavaScript. Linked from the hero ("New construction at Hill: future jobs →"), every page's footer, Start here (`page:building`) and the site search.
- **Each card:** a status badge (Planned, In design, Under construction, Up and running), where (On base, Falcon Hill, Next to the base), place, when it opens, what is being built, **"What it means for jobs"** in plain words, links to the employers and program pages already on the site, the date of the latest news and a "Source" link (new tab), the last two inside the card's fold.
- **Fields:** `id`, `name`, `where`, `city`, `status`, `what`, `jobs`, `opens`, `employers` (employer ids, up to 4), `program` (a missions.json id or `null`), `url` and `sourceLabel` (the source shown), `updated` (YYYY-MM-DD of the latest news), `verified` (YYYY-MM), `sourceUrl` (internal), `timeline` (1–6 steps of `{ date, text }`, oldest first, none later than `updated`) and `next` (the next thing to watch for, or `null`). A top-level `checked` (YYYY-MM) is shown as "last checked". Evidence for every fact is in `data/CONSTRUCTION-REVIEW.md`.
- **No contract values:** the build rejects `$`, "USD", "million" and "billion" in any project text ("million square feet" is allowed), and the page never names a contract number or the company that won a construction contract. A company building its own office (Northrop Grumman, Draper) is an employer, so it's named. Builders and dollar figures may go in the newsletter, typed into beehiiv by hand.
- **Kept current:** the weekly Construction watch issue (section 8) lists news and new construction contracts to review; cards are edited by hand. The weekly link check covers every source link.

- **So far / Next:** each card lists what has happened on the project and what comes next, so people who follow the base (workers, neighbors, local businesses) have a reason to come back. When there's news, add a step, update `next` and set `updated`.

## 4d-3. News (`/news/`)
- **What it is:** short news items about hiring and growth at and around Hill (construction, base programs, hiring, site news), newest first, each saying what it means for jobs. Written in our own words, with a link to the original announcement.
- **Where:** its own page (`templates/news.html`, `data/news.json`, no JavaScript), plus:
  - **News from Hill** in the home page's Browse menu (until Dec 27, 2026 a separate News button in the hero);
  - a **"Latest news" bar** on the home page under Upcoming events: one line with the newest headline, opening to the 3 newest as cards and "All news →". It hides while a search is active, like the events bar;
  - an **RSS feed** at `/news/feed.xml` (linked from the page head and the page);
  - every page's footer, Start here (`page:news`) and the site search.
- **Each story:** a category badge, the date, the headline, a 1–3 sentence summary, an optional "What it means for jobs", an optional "Read more" link to a page on this site (`related`: a Building at Hill card, an employer, program or job-type page, or a main page; the build checks it exists) and the source (new tab).
- **Project updates show once (Dec 24, 2026):** a story whose `related` is a Building at Hill card (`building/#b-…`) is a short card on the News page: badge, date, headline, its first sentence, "See the project on Building at Hill" (in view, not folded) and the source. The rest of the story and "What it means for jobs" stay on the project card, so the same construction story isn't written out twice. The RSS feed and the home page's "Latest news" bar are unchanged.
- **Fields:** `id`, `date` (YYYY-MM-DD), `category` (construction, base, hiring, site), `headline` (≤100), `summary` (≤400), `jobs` (≤200 or null), `related` (or null), `url` and `sourceLabel` (null only together, and only for site news), `sourceUrl` (internal).
- **Same money rule as Building at Hill:** the build rejects dollar figures; no contract numbers or contract winners.
- **Where stories come from:** the **daily News watch** issue (section 8) lists new stories about Hill and its employers, with each link already opened and checked; the weekly Construction watch adds construction stories. A person (or the daily Claude news task, as a pull request Rob merges) writes each one into `news.json` in our own words.
- **No broken links:** a pull request that adds or changes a link in `news.json` re-opens it (`news-links.yml`); a broken link fails the check, and a site that refuses automated checks gets a warning to open it in a browser. The daily News watch re-checks every link already on the page and lists any that broke, plus lines that promised a date that has now passed ("scheduled to finish in fall 2026"), so they can be updated or reworded as history.


## 4d-5. Hill hiring report (`/hiring-report/`)
- **What it is:** once a month, who posted new openings around Hill and in what kind of work. It's for people who follow Hill hiring without job hunting (workers, recruiters, schools, reporters) as well as job seekers.
- **Switch:** `data/site.json` → `hiringReport.status`: `preview` (built, noindex, marked "Test version", linked from nowhere), `live` (sitemap, site search, linked from News and Openings, allowed in the Tuesday email) or `off`.
- **Data:** `node scripts/hiring-report.mjs <hiring-history checkout> --month YYYY-MM` counts the month from the daily record (§6b) into `data/hiring-report.json`. Running it again replaces that month. Rules are in `scripts/lib/hiring-report.mjs`:
  - **New** = first seen during the month, and posted no more than 7 days before that. Counted across the whole month, never as one day minus another, because some careers sites half-answer on some days (Draper went 18 → 8 → 16 → 9 → 18 in December 2026).
  - The same title at the same employer counts once. An employer added mid-month doesn't bring its whole list in as new.
  - An opening that was already listed and gets another posting date is counted apart ("A new date isn't always a new job").
  - Job types are recounted from the titles with today's rules. The record's own `groups.csv` totals jump when those rules change.
  - Months are compared only when both have 25+ recorded days, and an employer is named only if it was read on 60% of the days in both and changed by at least 5 openings and 25%. First possible comparison: January 2027 against December 2026.
- **Wording:** a posting isn't a hire, and fewer postings doesn't say why. The page says both.
- **In the Tuesday email:** an issue in `newsletter-plan.json` with `"hiringReport": "YYYY-MM"` gets a short summary. It's left out, with a warning, until that month is complete and the page is live.

## 4d-4. Job fairs (`/job-fairs/`)
- **What it is:** the Events tab as its own page, titled "Hill AFB Job Fairs and Hiring Events", so searches for Hill job fairs have a page to land on (the Dec 13, 2026 keyword check found "hill afb job fair" is the one broad search a small site can win: Facebook and Instagram posts rank there).
- **Content:** the same upcoming events and yearly events as the tab (`renderEventsPanel` without its intro), the newsletter signup card, and a short "Before you go" list linking the hiring guide, the contractors list, openings and the recruiter form. Its federal resume line says to keep it to two pages, because USAJOBS won't accept a longer one. With no dated events it still lists the yearly events.
- **Width (Dec 29, 2026):** the event cards and the Yearly events and More event calendars bars are 760 px wide at most, the same reading width as News, instead of stretching across a laptop screen. The home Events tab keeps its full-width grid.
- **Search data:** a BreadcrumbList and a schema.org `Event` for each dated event (online events get a `VirtualLocation`; others a `Place` in Utah; start times carry the Mountain Time offset); each `Event` also has a `description` (the host's details, or "<type> hosted by <host> at <place>") and the site's share picture as `image`, added Dec 30, 2026 for Search Console's Events report. `offers`, `performer` and an `endDate` the calendar doesn't give are left out on purpose, so we never claim a price, speaker or end time we don't know).
- **Linked from:** every page's footer ("Job fairs"), the home Events tab intro ("To share this list…"), the Start here and job-type "upcoming job fairs" links, and site search results for events. In the sitemap and IndexNow.
## 4d-6. Volunteer and Network (`/volunteer/`)
- **What it is (Dec 30, 2026, Rob's request):** one page of local volunteer work, plus paid Red Cross jobs nearby. Later the same day Rob added local networking groups ("volunteering groups also are networking groups"), so the page is titled "Volunteer and Network" (heading, `<title>`, breadcrumbs, footer link and Browse menu); its address stays `/volunteer/`. It opens with why it helps a Hill job search: federal postings at Hill count unpaid and volunteer work when the resume gives hours per week and dates (USAJOBS evidence in `GUIDE-SOURCES.md`).
- **Data:** `data/volunteer.json`, evidence in `data/VOLUNTEER-REVIEW.md`. Two groups, in order: **American Red Cross** (helping military families at Hill, volunteering in Northern Utah, with "Volunteer Roles" and "Layton Donation Center" buttons, the second opening the Layton center's own Red Cross page (address, hours, appointments; added Dec 30, 2026, Rob's request), and **Red Cross Jobs Near Hill**, the one paid card, with "Layton Jobs" and "Ogden Jobs" buttons that open the Red Cross job board already searched), and **More Places to Volunteer** (Hill Aerospace Museum, copied from `data/programs.json` by its `program` id, United Way of Northern Utah, Weber Human Services Volunteer Services and JustServe). A third group, **Networking Groups** (`network`), lists 3 to 6 groups where people meet those who work at and around Hill: the Latter-day Saint Employment Center's job search groups in Layton (free), the Top of Utah Military Affairs Committee, the SAME Great Basin Post (engineers and builders) and the two chambers' Women in Business luncheons (card: "Women's Business Luncheons"). Networking groups are `free` or `fee` (dues or event fees, shown as a Fee badge with a hollow gray dot); `fee` is allowed only there and `paid` never is. No dues or ticket figures appear. Held-back candidates (DWS Friday networking, AFCEA Wasatch, AFA Chapter 235, 47G) and why are in `VOLUNTEER-REVIEW.md`. Each item: `group`, `cost` (`free`, `paid` or `fee`, shown as the Free, Paid or Fee badge; Paid has the blue dot), `name`, `org`, `where`, `note`, `url` or 1 to 3 `links`, `verified` (YYYY-MM) and `sourceUrl`. The build validates the file (`validateVolunteer`) and warns when an item is over three months old.
- **Local only:** Hill AFB and the places in `data/locations.json`. Left off on purpose: base programs that need base access, anything in Salt Lake County, staff names, and pay figures (this page lists no openings, so the money rule allows none).
- **Layout:** the same cards as resume help (`res-card`), three across on laptops; a group of exactly four sits two by two. Every link opens the organization's own page in a new tab. The newsletter signup card ends the page.
- **Linked from:** the home page's Browse menu ("Volunteer and Network: Red Cross, Chambers and Local Groups", added Dec 30, 2026 so it's easier to find), every page's footer (Get ready: "Volunteer and Network"), the veteran Start page (`page:volunteer`, which replaced the museum item there), site search (`data/site-pages.json`) and the sitemap.
- **Site search (Dec 30, 2026, Rob's request):** the page's entry in `data/site-pages.json` carries the general words (volunteer, volunteering, volunteer near me, community service, give back, red cross, americorps…), and `data/synonyms.json` has a volunteer group (volunteer, volunteers, volunteering, volunteer work, volunteer opportunities, community service, service hours, give back) and a phlebotomist group. Each card is also its own search result (kind "Volunteer", or "Networking" for networking groups; "Free · org", "Paid · org" or "Fee · org", opening `volunteer/#v-<id>`), found by its name, org, note and its optional `keywords` (up to 8 lowercase). The museum card is found through its program entry instead, so it doesn't show twice. General searches show the page first, and specific ones (phlebotomy, blood drive, americorps, justserve, military families) show the matching card first; `test/site-search.test.mjs` checks both. Networking groups are found by their names and plain words ("meet people", "professional groups", "chamber of commerce", "job search group", or a group's name such as TOUMAC), never by a "network" word, which means IT networking on this site (`data/synonyms.json`); the page's search title avoids it too. The tests check that "networking" and "network engineer" still lead with IT.
- **Upkeep (Rob, Dec 30, 2026):** a monthly scheduled Claude task ("WorkAtHill volunteer and networking check (monthly)", the 20th of each month; it covers networking groups since Dec 30) rechecks every card, networking groups included, on each organization's own site, updates the `verified` months, rechecks the held-back networking candidates, looks for new local opportunities and groups (at most 2 new cards a run; at most 10 volunteer cards and 6 networking groups), logs a dated "Volunteer check" section in `data/VOLUNTEER-REVIEW.md`, and opens one pull request for Rob. The build also warns when an item's `verified` month is more than three months old.

## 4e. About / For recruiters (`/about/`)
- **What it is:** a short page, written in a casual first-person voice, with four sections:
  - **Who's behind this:** Rob Smith, 15+ years in the aviation maintenance world, who built the site to put the Hill job search and its resources in one place. No current employer is named.
  - **How listings work:** free for job seekers, always; every employer listed free, A–Z, and nobody can pay to rank higher in the directory; any future sponsors clearly labeled and kept separate from the listings; links go straight to each employer's site or USAJOBS; the site never takes applications or resumes; only employers with evidence of a Hill workforce; daily USAJOBS refresh and a weekly link check; independent, not affiliated.
  - **For recruiters and employers:** the "Add or fix a listing" form (§7), on a navy panel with the anchor `#update`.
  - **Link to Work At Hill:** a copy-paste blurb with the live employer count and the site URL, for schools, job centers, recruiters and veteran groups.
- **Rob's own words and photo (`data/site.json` "owner", Dec 24, 2026):** so it's plain a real person runs the site. `note` (≤200 characters, Rob's voice) shows under the home page tagline, signed "Rob Smith · About this site" (a 44 px link to `/about/#who`). `photo` (a file in `assets/`, one Rob took where photos are allowed, kept small) with `photoAlt` (required) and an optional `photoCaption` shows on About under "Who's behind this". The photo stays off the home page to keep it under its 100 KB budget. An empty field hides that part, and the build checks the fields (`validateOwner`). Both are empty until Rob fills them in.
- **Where:** its own page, built from `templates/about.html` by `renderAbout`. Linked from every page's footer, and reached from the card and recruiter links (§7). Listed in `sitemap.xml` and tagged for GA4 like the other indexable pages.

## 5. Search and filtering

Everything runs in the browser, with no server.

- **Search box** (in the hero): matches as you type, debounced (~100 ms). Type `/` on desktop to focus it. The rules live in `assets/search.js`, which the page and the tests share.
  - **What it searches:** each employer's name (plus any `aliases`), description, researched `roles`, and the **live job titles** open when the site was built. Federal cards get theirs from USAJOBS; contractors get theirs from their own careers sites, limited to Hill AFB and Northern Utah (§6).
  - **Not searched:** category labels; the category chips do that.
  - **Site pages ("More to explore", "Also on Work At Hill" until Dec 27, 2026):** the same search also runs over the rest of the site and shows up to 5 matches in a box above the employer results (on the homepage and the Employer Directory), with "N more. Add a word to narrow it down." when there are more. It's hidden when nothing matches.
    - **What's in it:** hand-listed pages and sections in `data/site-pages.json` (Get Trained and its sections, Resume Help, Events, More ways, each hiring-guide section, For recruiters), plus every training card, resume resource, program and event, added automatically from their own data files at build time.
    - **Loading (Dec 22, 2026):** this list is not inlined in the page. The build writes it to `search-pages.json` (paths relative to the site root), and each page's search data carries only its address, with a hash of its contents (`pagesUrl: "./search-pages.json?v=…"`) so a new build never gets an old cached copy. `search.js` (`loadPages`, `resolvePages`) fetches it once, the first time someone focuses, points at or types in the search box, or opens a `?q=` link, and the results box fills in when it arrives. If it can't be read, search still finds employers. This keeps about 14 KB (compressed) off the homepage. Employer search data stays inline because the filters use it on every visit.
    - **Matching:** the same rules and synonym groups as employers (title = name, keywords = roles, details = description). Ranked: title match 3, keyword 2 (+1 for an exact keyword), details 1; ties keep data order. Paid resume writers always come after free help.
    - **Links:** on-site links stay on the site (`get-trained/#t-…`, `?tab=resume#r-…`); on the homepage, results inside a tab switch tabs in place and scroll to the card, and arriving at `/?tab=resume#r-…` from another page scrolls to it. Programs link straight to their own site in a new tab.
    - **Checks:** the build validates `site-pages.json`; a test fails if any page link points at an anchor that doesn't exist; the phone checks cover "welder" → welding schools, an in-page resume result, the directory page and contrast.
  - **Normalizing:** case and accents are ignored. "A&P" equals "AP". Other punctuation splits words, and a hyphenated term like "F-35" is matched as one phrase. Letters and digits split too, so "F35", "F-35" and "F 35" are the same search, and "L3" finds "L3Harris".
  - **Word endings:** a last query word longer than 4 letters also tries its stem ("mechanics" → "mechanic", "contracts" → "contract", "internship" → "intern", "welding" → "weld"). A plural of a synonym term uses its group ("painters" = "painter").
  - **Typos:** only when nothing matches, a word of 5+ letters that isn't on the site is swapped for the closest site word (same first letter; 1 edit, or 2 for 8+ letters; swapped letters count as 1) and the search runs again. The count line says so: "1 employer · showing results for “northrop”".
  - **Split names:** if that still finds nothing, neighbouring words are joined when the result (or its typo fix) is a site word, so "lock heed" and "lock head" find Lockheed and "north rop" finds Northrop. Same "showing results for" line.
  - **Whole words for short terms:** a term of 2 letters or fewer must match a whole word, so "LO" never matches "Lockheed" or "logistics", and "IT" never matches "its". Longer terms match the start of a word ("mech" → "mechanic"), never the middle.
  - **Multi-word searches:** every word must match (AND).
  - **Synonyms** (`data/synonyms.json`, editable):
    - Groups of equivalent terms, e.g. painter/paint/coater/coatings/LO/low observable/stealth coatings (LO is a painting/coating trade, so these are one group), networking/network/IT/cyber, admin/administrative/clerk/office/secretary, plus (Nov 2026 audit) developer/programmer, help desk/IT support, HR/human resources, accounting/finance/budget, contracting/contract specialist/procurement, NDI/NDE/NDT/nondestructive, QA/QC, intern/internship/student trainee, driver/CDL, electrician/electrical worker/lineman.
    - Added Nov 30, 2026 (job-seeker review): firefighter/fire protection; police/law enforcement/security guard; HVAC/HVACR/heating/air conditioning; teacher/child care/child and youth. "Security guard" deliberately doesn't match "security officer", because most of those roles are information-system security officers (cyber).
    - Added Dec 24, 2026: warehouse/forklift/forklift operator/material handler. DLA's "Materials handler (forklift operator)" role was dropped (no Hill posting this month), so "forklift" finds warehouse roles and the Logistics & Supply page through this group.
    - A search word in a group matches whole words only (with a plural "s" for terms longer than 2 letters). It also matches the group's other terms, but only in roles and job titles, so "admin" doesn't match "F-16 program office".
  - **Category words** (`categories` in `data/synonyms.json`): plain words that find every employer in a job category, such as "entry level", "no experience" or "first job" for Internships & Entry-level, and "skilled trades" for Trades & Maintenance. They're checked after roles, titles, description and name, and the card says "Matches: Internships & Entry-level".
  - **Type words** (`types` in `data/synonyms.json`, added Dec 28, 2026): the same idea for employer types. "contractor" finds every prime, subcontractor and services employer; "subcontractor" and "supplier" find Subcontractor / Supplier; "federal" and "civilian" find every Federal Civilian employer. The card says "Matches: Prime Contractor" (or the employer's type), unless a role explains the match. Two synonym groups make the phrases one word: contractor / defense contractor / government contractor / private contractor / private company, and federal / civilian / federal civilian / federal government / civil service / GS. So "defense contractor" finds every contractor, while "defense" or "government" alone stays a plain word. Before this, "contractor" found one employer, through a "Contractor program security officer" role. The page's search data carries each employer's `type` and the type words with their labels (`searchData()` in `build.mjs`), and the build checks the `types` keys against the type labels.
  - **"Matches:" line:** while a search is active, each card shows why it matched ("Matches: LO technician", "Matches: open job “Aircraft mechanic”", or "Matches: description"). Name matches need no explanation.
  - **Required example searches:** "painter", "coater", "LO", "networking" and "admin" must each find at least one employer, with a "Matches:" line on every result. "painter" and "coater" must find the same employers. `node --test` prints what each one returns.
- **Filters**, shown below the hero as one row of dropdown buttons (Employer type, Job category), then the "Has an off-base office" toggle and the "Veteran-Owned" button (`?owner=vet`, §4b-7a):
  - **Employer type** (single-select, with "All" as the default; the menu closes after a pick). The button reads "Employer type: All" or the picked type.
  - **Job category** (multi-select; an employer matches if it has *any* selected category; the menu stays open while picking). The button reads "Any", the one category, or "N picked".
  - A button with a filter on turns amber. Escape or a click outside closes the menu.
- Search and chips combine with AND.
- **Result count** is announced live ("12 employers") through an `aria-live="polite"` region.
- **Empty state**, instead of a blank page:
  - It names the search: "No employers list “painter” yet."
  - If the chips are hiding matches, it says so: "3 employers match “painter” if you clear the type and category filters."
  - It offers suggestion buttons (mechanic, engineer, IT, logistics) that run that search.
  - It links to the same keyword search for all federal jobs at Hill on USAJOBS (`https://www.usajobs.gov/search/results/?l=Hill%20AFB%2C%20Utah&k=<query>`; `k` was confirmed on usajobs.gov).
  - A "Clear search and filters" button resets everything.
- **State in the URL:** filters and the search term go in the query string (`?q=boeing&type=prime&cat=engineering`), so a filtered view can be shared or bookmarked. Back/forward should work.
- **Sort order:** alphabetical by name. No paid or featured placement in v1.
- On phones, an open filter menu drops full width under the row of buttons. The page itself never scrolls sideways.

## 6. Build and structure

**Plain HTML/CSS/JS plus JSON. No framework and no npm dependencies.**

```
/
├── index.html              Hill page (generated)
├── assets/
│   ├── styles.css
│   ├── search.js           search rules (shared with the tests)
│   ├── nudge.js            the "came back from a job link" email offer (§7a)
│   └── app.js              search box, filters, URL state
├── data/
│   ├── employers.json
│   ├── employers.schema.json
│   ├── synonyms.json       search synonym groups
│   ├── job-sources.json    contractor careers sites read for live job titles
│   ├── locations.json      what counts as Hill AFB and Northern Utah
│   ├── resources.json      resume help listings (free and paid)
│   ├── events.json         curated events and yearly events to watch for
│   ├── event-sources.json  public event calendars read at build time
│   ├── RESOURCES-REVIEW.md evidence for resume help and events
│   ├── programs.json       "More ways to find Hill jobs" (PROGRAMS-REVIEW.md has the evidence)
│   ├── training.json       Get Trained page (TRAINING-REVIEW.md has the evidence)
│   ├── CANDIDATES.md       employers found but not yet approved
│   ├── discovery.json      settings for the weekly employer leads (sources, ZIPs, name aliases)
│   ├── GUIDE-SOURCES.md    official source and quote for every fact on the hiring guide
│   └── ROLES-REVIEW.md     evidence for each employer's roles
├── scripts/
│   ├── build.mjs           renders cards into the HTML per base, with USAJOBS counts (Node built-ins only)
│   ├── check-links.mjs     link checker (Node built-ins only)
│   ├── find-employers.mjs  weekly employer leads: Hill-area companies not on the site yet
│   ├── verify-page.mjs     automated phone checks in headless Chrome
│   ├── pr-screenshots.mjs  before and after pictures for pull requests
│   ├── verify-usajobs.mjs  compares API counts with the live USAJOBS site (run by hand)
│   ├── weekly-email.mjs    builds the Tuesday email and the beehiiv draft issue
│   └── lib/                usajobs.mjs (USAJOBS counts/titles), careers.mjs (contractor titles), events.mjs (event calendars), newsletter.mjs (weekly email), chrome.mjs (headless Chrome)
├── test/                   node --test unit and build tests
├── templates/base.html, employer.html, jobs.html, job-type.html, privacy.html, guide.html, training.html
└── .github/workflows/
    ├── deploy.yml
    ├── link-check.yml
    ├── pr-screenshots.yml
    └── weekly-email.yml
```

- The generated pages are written to `dist/` (not committed), and that folder is what gets deployed.
- `build.mjs` validates the data, then writes the full card list into static HTML for each base. The directory therefore works **without JavaScript** and search engines can index it; `app.js` only adds search and filtering on top. This is the only build step, and it needs only Node 20+.
- **Contractor job titles at build time:** the build reads open job titles from each contractor's careers site. They're used only for search, and refresh with the daily build.
  - **Sources:** `data/job-sources.json` names each contractor's careers system (Eightfold, Workday, Phenom, Workable, ApplicantPro, Greenhouse, Paylocity, DirectEmployers, an HTML list, or a Radancy sitemap). Greenhouse uses the public board API (`boards-api.greenhouse.io`). iCIMS boards answer robots.txt with an error, which counts as a refusal (checked Dec 20, 2026), so they stay in `skipped`. It also lists the contractors that aren't read, with the reason.
  - **Four readers added Dec 31, 2026:**
    - `workable-company` (RMC): the company's page on jobs.workable.com, through the public JSON that page uses, for companies whose apply.workable.com account name isn't known.
    - `directemployers` (Textron Systems): the search behind careers.textron.com. That site covers every Textron company, so only jobs whose recruiting company is `company` in the source are kept.
    - `paylocity` (GMRE): the board page carries its job list as JSON. Each nearby posting is opened too, for pay and the future-job check below; one that can't be opened is left out of that build. "Remote Worker" entries show the head office's town, not the work site, so they're left out.
    - `sti` (STi): every job sits on sti-inc.com/jobs, and links open that page at the job. STi gives no posting dates.
  - **Future jobs are kept apart** (`futureKind()`): see §4b-5b. It runs in these four readers and the Workable and Greenhouse ones, whose lists carry the whole posting. Eightfold, Workday, Phenom, ApplicantPro, ES3, Radancy and AFCS aren't checked yet.
  - **One federal exception, Air Force Civilian Service's Direct Hire jobs** (`"type": "afcs"`, added Dec 24, 2026): `air-force-civilian-hill` also reads the public Direct Hire ("Hot") list behind afciviliancareers.com/find-a-job/ (`/wp-json/jobs/v1/hot`, the file the page itself loads; robots.txt allows everything). On Dec 24 it listed 21 Direct Hire jobs in Layton and 1 in Ogden, most of them not in USAJOBS' Hill search. Kept: title (a leading "(2)" count is dropped), place, posting date, pay range and pay plan, grade and series as listed. The list has no per-job link, and the page's own detail lookup is locked to the page, so it's never used: every row links to the job map. `jobsByEmployer()` lists USAJOBS openings first, then the AFCS titles USAJOBS doesn't already have (`sameTitle()`: same words, any case or punctuation). The validator allows this type only for federal cards and refuses any other source on a federal card. The "N open jobs" count in the apply box stays USAJOBS's, because that box links to USAJOBS.
  - **Location:** `data/locations.json` defines "Hill AFB and Northern Utah": Hill AFB by name, or a listed Davis/Weber/Box Elder/Cache/Morgan County town together with Utah/UT. Salt Lake County is left out. A job counts if any of its locations qualifies.
  - **Polite reading:**
    - Every request first checks the site's robots.txt, and a disallowed path is never requested. A site that answers robots.txt with 401/403/5xx is skipped.
    - **Pacing and retries:** requests to the same host are spaced out, and all `*.myworkdayjobs.com` tenants count as one host (Cloudflare in front of Workday rate-limits callers across tenants): at least 2.5 s apart. Paylocity gets the same 2.5 s. A 429 or 503 ("slow down") is retried up to 2 more times, after the server's `Retry-After` (capped at 30 s) or else 2 s, then 4 s, plus up to 1 s of jitter. A robots.txt that still answers 429 after that skips the site for this build. Every retry is logged with the request and the server that answered ("…HTTP 429 on GET leidos.wd5.myworkdayjobs.com/robots.txt (server=cloudflare …), retrying in 2.4 s").
    - **Second pass:** sources that still failed with 429 get one more full try after the others, following a 20 s pause, if at least 50 s of the budget is left.
    - **Last good read:** `.cache/careers-last-good.json` (next to the title history, kept in the same Actions cache) holds each site's last successful read. A site that can't be read today shows those openings for up to 3 days, dated with the day they were read (employer pages say "checked Nov 30"), and the build log says so. Older than 3 days, the site's openings drop off until it can be read again.
    - **Time budget:** 10 minutes for all careers-site requests in one build. Past it, no new request or retry wait starts, and the remaining sources are skipped for this build, so a slow day can't hang the daily deploy.
    - Requests identify as `WorkAtHill-JobTitles/1.0 (+https://workathill.com)`, run one at a time, once per build, with a 15 s timeout and a page cap.
    - Only titles and locations are kept, never full postings.
  - **Never breaks the site:** any failure drops that contractor's titles, and the build continues. `--no-careers` skips this step, and the tests use it.
  - **No counts on contractor cards:** each careers site's own filter differs from the Northern Utah rule, so a count could disagree with what "View jobs" shows (the same rule as §4).
- **USAJOBS job titles at build time:** the same API call that gets each count also returns the open job titles (up to 500). The titles are cleaned up (hiring-authority suffixes dropped, ALL-CAPS changed to sentence case) and embedded in the page's search data. They refresh with the daily build.
- **USAJOBS counts at build time:**
  - The build reads `USAJOBS_API_KEY` and `USAJOBS_EMAIL` from the environment: `.env` locally (git-ignored), repo secrets in CI.
  - `--no-counts` skips the fetch.
  - A missing key or a failed API call never fails the build.
- **Page weight budget:** under 100 KB transferred for the site's own files on the Hill page (HTML, CSS, JS, favicon). Google Analytics' gtag.js (about 184 KB compressed) is not counted, so a real visit transfers about 225 KB. The phone checks block GA so test runs never send fake visits.
- **Analytics:** Google Analytics 4 via gtag.js, ID in `data/site.json` → `analyticsId` (`null` = no tag). The tag sits immediately after `<head>` on every indexable page (base pages, `/employers/`, `/how-hiring-works/`, `/privacy/`), never on the noindex `/thanks/`. Don't also add the GTM container (it would double-count). The email signup is a plain link to the beehiiv subscribe page, so it makes no request until someone clicks it (§7a).
- **Meta:** `<title>`, meta description, Open Graph/Twitter tags with a static share image (`og.png`, 1200×630), a favicon, and a canonical URL. No `JobPosting` structured data: the site lists employers, not job postings.
- **Adding a base later:** add an entry to `bases` with a `path` (e.g., `/tinker/`) plus its employers, then run the build. The root stays the Hill page while the site is called Work At Hill.

## 6b. Daily hiring record (`hiring-history` branch)

A permanent day-by-day record of every opening the build reads, for trends ("aircraft mechanic openings up since November"), newsletter numbers, and as an asset in its own right. The title history in the Actions cache can't do this: GitHub can drop the cache, and it forgets titles after 45 days.
- **Where:** the public `hiring-history` branch of this repo, which never merges into main. Rob chose public storage (Dec 4, 2026): anyone can download the history, and each day's openings are already public on the site anyway.
- **How:** `build.mjs --hiring-record FILE` writes today's snapshot (`scripts/lib/snapshot.mjs`). Not `--snapshot`, which is the newsletter's. On main-branch runs (pushes, hand-started runs and the scheduled daily rebuilds), the build job uploads it as an artifact before the phone checks, so a flaky Chrome run doesn't lose the day. Then the `record` job runs `scripts/record-history.mjs` on a checkout of the branch and pushes one commit. `record` is the only job with `contents: write`, it never runs for pull requests, and it only writes that branch.
- **Files on the branch:**
  - `days/YYYY/YYYY-MM-DD.json`: the day's snapshot, one opening per line (employer, title, posted, firstSeen, pay, url, new).
  - `daily.csv`, `employers.csv`, `groups.csv` (job types and programs), rebuilt from all the day files on every run.
  - `README.md`.
- **Read status:** every employer with a source is marked `read`, `reused` (the careers site refused, so its last good read from up to 3 days earlier was used, with `read_on`), `failed`, or `not-read` (e.g. no USAJOBS key that run). Trends must compare only employers marked `read` on both days. Otherwise a refusing site looks like a hiring freeze.
- **Same day twice:** a later build replaces the day's file only if it read at least as many employers. A build that read nothing is not recorded, so the day is left as a gap rather than a row of zeros.
- **Counting:** job types count matching titles from the employers each type lists, the same as `/jobs/<id>/`. Programs count titles that name the program, the same as `/programs/<id>/`. "New" is the site's "New this week".
- **Public fields only (added Dec 25, 2026):** the branch may hold only the fields listed in `PUBLIC_SNAPSHOT_FIELDS` and `PUBLIC_OPENING_FIELDS` (`scripts/lib/snapshot.mjs`). `record-history.mjs` refuses a snapshot with anything else and writes nothing. More detailed posting fields are private (Rob's decision, Dec 25, 2026): keep them in private storage outside this repo, and never in a branch, commit, Actions artifact or log here, because anyone can read those on a public repo.
- **Never recorded:** contract awards or values. Pay is only what a posting lists.
- **Later:** a public trends page and newsletter numbers built from the CSVs, once there are a few weeks of data.
- **Past USAJOBS postings** (`past-postings.yml`, the 3rd of each month, plus a manual run with a `months` input; added Dec 6, 2026):
  - Fills in what Hill posted on USAJOBS before the daily record began, and keeps going monthly. Source: the official USAJOBS Historic JOA API (`data.usajobs.gov/api/historicjoa`), which covers every current and past posting and needs no key. Its robots.txt is aimed at crawlers; this is the documented API, called with the honest User-Agent `WorkAtHill-PastPostings/1.0`, like the build's Search API calls.
  - The API can't filter by place, so `scripts/lib/historic.mjs` pulls each month for the Air Force, Defense agencies and Army (`AF`, `DD`, `AR`) and keeps postings that list Hill AFB, Utah. Each gets a `scope`: `hill` (every location in Utah), `few` (Hill plus up to 9 other places, e.g. AFMC direct-hire postings for 6 test bases or DLA IT jobs at 8 sites) or `nationwide` (11+ places). November 2026: 25 / 56 / 9.
  - `scripts/record-past-postings.mjs` writes `past-postings/YYYY/YYYY-MM.json` (one posting per line) on the `hiring-history` branch and rebuilds `postings.csv`, `SUMMARY.md` (postings per month; the jobs Hill posts again and again, nationwide left out) and a README. Each run pulls the last 2 full months again so statuses settle. A month where any department can't be read is skipped and keeps what was on file. It shares the `hiring-history` concurrency group with the daily record, and only pushes that branch.
  - **Long backfills (changed Dec 25, 2026):** the first 36-month run hit the old 45-minute limit and saved nothing, because it only pushed at the end. Now the workflow works back six months at a time, newest first, and pushes after each batch (limit 120 minutes). A page that times out, answers 429 or 5xx, or isn't JSON is tried 3 more times. Months already on file are skipped, except the last 2, so running it again fetches only what's missing. Two failed months in a row means USAJOBS is down: it stops. Any missing month turns the run red and is named in a warning.
  - **Empty last page:** when a department's count is an exact multiple of the page size, the API links one more page and answers it with HTTP 204 (Army, February 2024: 5,500 postings). That ends the list only if every posting the first page counted was read; otherwise the month isn't recorded.
  - Kept: public announcement facts only (title, series, grades, pay as posted, hiring paths, dates, status, link). Nothing about applicants.

## 7. Recruiter feedback

- **The form:** "Add or fix a listing" on the About page (§4e), sent through the same Web3Forms inbox as Contact Us (§7b), so requests arrive at rob@workathill.com. No Google account or second service is needed. Fields:
  - What's this about? (`request`, required): Add my company / Fix a listing / Remove a listing / List my resume service / Add an event / Link to or partner with the site / Something else
  - Company or organization (`company`, optional)
  - Your name, Your email, Details (required)
  - The email subject reads "Listing request from workathill.com". The form uses the same spam guard and `/thanks/` redirect as Contact Us.
- **Links into it (same tab):**
  - Each card's "Suggest a change" goes to `about/?topic=fix&company=<name>#update`.
  - The "Recruiter? Add or Update Your Company" link (Title Case: `recruiter` is in `TITLE_CLASSES`), at the bottom of the home page (footer, above Contact Us), goes to `about/?topic=add#update`.
  - A short script on the About page reads `topic` and `company` and fills them in. Without JavaScript the form still works; the person picks these fields themselves.
- **Fallback:** if `contact.web3formsKey` isn't set, the links use the optional Google Form in `site.json` → `form` (prefill URL, new tab). If neither is set, the links and the form are left out.
- **Workflow:** a request comes in → you check it → you edit `employers.json` (or ask Claude to) → push → the site redeploys. Nothing updates on the site automatically.

## 7a. The Tuesday email (beehiiv)

Job seekers can sign up for one email a week, sent Tuesdays at 6:00 a.m. Mountain: a short lead story, new jobs near Hill, an employer spotlight, a get-hired tip, a trades & training item, a Building at Hill project and upcoming events. The site itself stores no emails.

- **Email service:** [beehiiv](https://www.beehiiv.com), Free plan to start. It runs the subscribe page, stores the list and sends the email. In beehiiv settings: double opt-in **on**, the publication's mailing address filled in (beehiiv puts it in every email footer, as CAN-SPAM requires; a PO box is fine), 2FA on the account, and its DNS records added before the first send (the domain's DMARC is `p=quarantine`).
- **Settings:** `data/site.json` → `newsletter`:
  - `subscribeUrl`: the beehiiv subscribe page, e.g. `https://workathill.beehiiv.com/subscribe` (https only, on `beehiiv.com` or the site's own domain). Until it's set, the signup is left off the page, no draft issues are opened, and the build prints a warning.
  - `postalAddress` (optional): also shown under Contact on the privacy page.
- **Signup fine print:** the Privacy link gets its 44 px tap area from padding, so it sits on the same line as the sentence instead of pushing the lines apart.
- **Signup:** **"Get the Tuesday email"** sits in the footer on every tab: a "Sign up free" button that opens the beehiiv subscribe page in a new tab, tagged `utm_source=workathill.com&utm_medium=website&utm_campaign=footer` so beehiiv shows where each signup came from. No beehiiv script or iframe runs on the site, so the Content-Security-Policy is unchanged. GA4 records a `newsletter_signup_click` event (with `placement`) from the button's `data-signup` attribute.
  - **One name everywhere (Dec 27, 2026):** every signup card is headed "Get the Tuesday email", like the footer; the privacy page says "The Tuesday email (optional)"; every card's fine print reads "One email a week, on Tuesdays." News, Building at Hill and the Hiring report keep their own lines (a building project first) for people who aren't job hunting, under the same heading. Each line must be something every issue really has. The job-type cards stay "Get New <Type> Jobs Every Tuesday", since they're worded for one kind of work.
  - **Job-type signup** (Rob, Dec 25, 2026): each job-type page and the Openings page carry a card worded for one kind of work, "Get New Aircraft Mechanic Jobs Every Tuesday", with the same button (`renderTypeSignup()`). It's still one email for everyone, so the card promises only what each issue has: the week's new openings, with a link to that type's new jobs whenever there are some ("New jobs by type", below). The UTM campaign names the type (`type-<id>` on job-type pages, `openings-<id>` on Openings), so beehiiv shows what each subscriber was looking for. Job-type lowercasing keeps acronyms ("IT, network…", `lowerFirst()`).
  - **Where job seekers are (Dec 29, 2026).** The audience check found about 26 people a month clicking through to jobs and one real signup in 16 days. Employer pages, where most search visitors land, had no signup at all, and every job link opens a new tab. So:
    - **Employer pages** carry the same card as Openings ("Get New Hill Jobs Every Tuesday", `renderTypeSignup()`), after the open job titles and before "Next steps", tagged `utm_campaign=emp-<id>` (cut to beehiiv's 40 characters).
    - **A real number:** on employer pages and Openings the card adds "<N> new openings near Hill in the last 7 days" (`newOpeningCount()`, the same count as Openings' "New" tags), left out at zero.
    - **The "came back" bar** (`assets/nudge.js`, loaded by `renderNudge()` on the home page, Employers, employer pages, job types, programs, Openings and Cleared): after someone opens any `a[data-employer]` link and comes back to the tab, a small bar at the bottom says "Find something worth a look? Get new Hill jobs every Tuesday. Free, one email a week." with "Sign Up Free" (`utm_campaign=return-prompt`). Once per 30 days per browser (localStorage `wah-signup-nudge`, set when shown); closes with × or Escape; never modal, never on load, nothing without JavaScript. The link comes from the script tag's `data-href`, https only, and the bar is built from text nodes.
    - **Measure:** beehiiv signups by UTM campaign (`emp-*`, `return-prompt`, `openings`, `type-*`, `footer`) and GA4 `newsletter_signup_click` by placement, at the March 2 check.
  - Not offered: per-search email alerts, or one email per job type. beehiiv's Free plan can't build per-subscriber sections (dynamic content and the Send API are on Pro, $95 a month at under 1,000 subscribers, Dec 25, 2026); revisit once the list is big enough to pay for it.
- **Privacy page** (`/privacy/`, from `templates/privacy.html`, filled by `renderPrivacy`):
  - A "Last updated" date (`PRIVACY_UPDATED` in `scripts/build.mjs`; change it whenever the wording changes).
  - Google Analytics (cookies) counts visits and employer-link clicks; nothing is sold; link to Google's opt-out add-on. If `analyticsId` is null, the short version says browsing collects nothing, but the template's GA bullets must be edited by hand.
  - The weekly-email section appears only while signup is live: beehiiv keeps the email address (and the page the signup came from); how to confirm, unsubscribe and ask for deletion.
  - The Contact Us section appears only while the contact form is live (section 7b).
  - Children: meant for adults; nothing knowingly collected from under-13s, and deleted on request.
  - Changes: the page and its date change first; while the weekly email runs, a change that affects subscribers is also mentioned there.
  - Contact: the Contact Us form, plus `postalAddress` if set; a placeholder only if neither is set up.
  - Linked from the footer and the signup.
- **Content plan:** `data/newsletter-plan.json` holds the `tips` and one entry per issue: `sendDate` (a Tuesday), `headline`, `lead`, `spotlight` (an employer id; spotlights go A–Z), `tip` (a tip id), `training` (a `training.json` id) and, optionally, `building` (1–2 `construction.json` ids to feature). The build checks every date and id. Lockheed Martin's spotlight waits for the conflict-of-interest check.
- **The weekly draft** (`.github/workflows/weekly-email.yml`, Mondays 13:00 UTC, plus manual runs). beehiiv's Free plan has no API for creating posts, so the workflow builds the issue and a person pastes it in:
  1. It builds with `--snapshot`: this week's live job titles (USAJOBS and contractors) and upcoming events.
  2. "New jobs" means titles that weren't in last week's snapshot, which is kept as a workflow artifact for 35 days. The snapshot comes from the last successful run on `main` only (`gh run list --branch main`). The first run has no list.
  3. `scripts/weekly-email.mjs` picks the plan entry for the next Tuesday and builds the email: lead, **New jobs by type** (each job type with new titles this week, most first, as "Aircraft Mechanic: 3 new" linking to `/openings/?type=<id>`; counted with the site's own matchers from `data/job-types.json`, so a title can count in two types; left out on the first run and in weeks with nothing new. It links the plain type, not `&new=1`, because the site's "new this week" goes by posted date and could show a different number; the Openings list is newest first anyway), new jobs by employer (up to 8 titles each, then "…and N more"), the spotlight (from `employers.json`), the tip, the training item (from `training.json`), a Building at Hill project (from `construction.json`: the plan's optional `building` list of 1–2 ids, otherwise one project in turn each week; no dollar figures), events in the next month, and a footer with the free-listing policy, the not-affiliated line and the privacy link. A week with no plan entry still gets jobs and events, plus a warning.
  4. The email is kept as the `email-preview` artifact. Once `subscribeUrl` is set, the workflow also opens a **"Newsletter draft"** GitHub issue (label `newsletter-draft`) with the subject, preview text, a paste-and-send checklist and the email, and closes last week's draft issue.
- **Safety:**
  - Job titles, event text and plan text are HTML-escaped, and braces are encoded, so nothing from a careers site can act as markup or template code.
  - The issue title is written by the script to a file, never built in the shell from page text.
  - No API keys are involved.

## 7a-2. Instagram (@workathill)

Two posts a week on Instagram, drawn from the Tuesday email. The site itself only links to the profile (footer and About page).

- **The queue:** `social/posts.json` holds the profile text (bio, links) and every post: `id` (`YYYY-MM-DD-name`), `publishAt` (with its UTC offset), a `card` (kicker, title, lines) for the image, `alt` text and a `caption` (at most 2,200 characters and 5 hashtags). `node --test test/social.test.mjs` checks all of it, including that each image exists.
- **Images:** `scripts/make-social-images.mjs [id...]` renders each card to `assets/social/<id>.jpg` (1080×1350 JPEG, navy and amber, the logo and workathill.com in the footer) with headless Chrome. The site serves them at `/assets/social/<id>.jpg`, which is where Instagram fetches them.
- **The weekly posts** (`.github/workflows/instagram-week.yml`, after each successful Weekly email run, plus manual runs with an optional send date): `scripts/weekly-social.mjs` adds that week's two posts from the same job snapshots and plan entry (`scripts/lib/social.mjs`):
  - **Tuesday noon:** the new job titles since last week (count by employer on the card; up to six titles, one employer at a time, in the caption). With no earlier snapshot or no new titles, the employer spotlight instead.
  - **Friday noon:** the spotlight, tip, training pick or Building at Hill project, in turn by week number, never the same kind as Tuesday.
  - Every word comes from the checked data files or the employers' own job titles. Titles are cleaned (no control characters, no new hashtags or @mentions, 90 characters at most). A week that already has a post in the queue is left alone.
  - It renders the images, runs the queue test and opens a pull request ("Instagram Posts: Week of …") whose body has each time, caption and alt text, so the posts can also be scheduled by hand from there. **Merging is Rob's approval.** If pull requests from Actions are switched off in the repo settings, it pushes the branch and opens an issue with a one-click link instead.
- **Publishing** (`.github/workflows/instagram.yml`, hourly): `scripts/instagram-post.mjs` posts each item whose time has passed, through the Instagram API with Instagram Login. It skips anything more than 36 hours late and anything whose first caption line is already on the account (so posts made by hand aren't doubled). Off until the repo variable `IG_AUTOPOST` is `on`; needs the secret `IG_ACCESS_TOKEN` (60 days; renewed every Monday when `SECRETS_ADMIN_TOKEN` is set). Setup: `social/README.md`.
- **Safety:** the token lives only in repo secrets. Captions and the pull request body are written to files by the scripts, never built in the shell from page text.

## 7b. "Contact Us" contact form

A short form at the bottom of the home page (name, email, message) for questions, ideas and corrections. Messages go to **rob@workathill.com**. Closed, it's one line, "Questions, Ideas or a Correction?" (Title Case: `contact-toggle-text` is in `TITLE_CLASSES`), with a **Contact us** button that opens the form (a `<details>`). Links to `#contact-form` (About page, Privacy page) open it.

- **Form service:** [Web3Forms](https://web3forms.com). It emails each message to the address its access key was created with, so that address never appears in the page. The free plan allows 250 messages a month.
- **Settings:** `data/site.json` → `contact.web3formsKey`. The key is meant to be public: it can only send messages to that one inbox. Until it's set, the form is left off the page and the build prints a warning.
- **How it sends:**
  - With JavaScript, `app.js` posts the message in the background and shows "sent" or "didn't send" under the button.
  - Without JavaScript, it's a plain HTML post, and Web3Forms returns the visitor to `/thanks/` (not indexed by search engines).
- **Spam:** Web3Forms' own filtering, plus a hidden `botcheck` field. If spam becomes a problem, hCaptcha can be added, but it loads a third-party script and the privacy page would need to say so.
- **Privacy:** the privacy page explains what's sent and how it's used, only while the form is live. Messages are never added to the weekly email list.

## 8. Hosting, CI and link upkeep

- **Hosting:** GitHub Pages from this repo, deployed with GitHub Actions on every push to `main` (`deploy.yml`: validate → build → upload artifact → deploy). The site is served at **https://workathill.com** through a custom domain on GitHub Pages:
  - Add a `CNAME` file containing `workathill.com`.
  - At the DNS registrar, point the apex record at GitHub Pages' A/AAAA records and point `www` at `<user>.github.io` with a CNAME.
  - Turn on "Enforce HTTPS" in the repo's Pages settings.
  - Verify the domain in the GitHub account settings so nobody else can claim it.
  - `www.workathill.com` redirects to the apex domain.
- **Sitemap and robots.txt:** the build writes `sitemap.xml` (every base page, `/employers/`, each `/employers/<id>/`, `/jobs/`, each `/jobs/<id>/`, `/how-hiring-works/`, `/privacy/`; not the noindex `/thanks/`; no `<lastmod>` since Dec 30, 2026, because a build date on every page three times a day is one Google learns to ignore) and `robots.txt` (allow all except `/search-pages.json`, the site search's data file, which Search Console listed as "crawled, not indexed"; plus the sitemap URL), both from `siteUrl`.
- **Validation on every push and PR:** schema check, duplicate-id check, all URLs must be `https://`, `node --test`, and the automated phone checks. Any failure blocks the deploy.
- **Before and after pictures on pull requests** (`pr-screenshots.yml`, `scripts/pr-screenshots.mjs`): when a pull request changes site files, it builds `main` and the change the same way (no live openings or calendars), pictures up to 10 changed pages at phone and desktop size, and keeps one comment on the pull request with a link to the result.
  - A change to a shared file (styles or scripts) also pictures the key pages. Other changed pages are listed by name.
  - The link needs a GitHub sign-in and works for 14 days. Fork and Dependabot pull requests get the pictures but no comment.
  - Don't make it a required check: it runs only when site files change, so other pull requests would wait forever.
- **`CLAUDE.md`:** the short list of standing rules that Claude sessions working in this repo load first. Update it when a standing rule changes.
- **`SECURITY.md`:** how to report a security problem privately (GitHub's "Report a vulnerability" on the Security tab, or the Contact Us form), what counts, what's already known and accepted, and a pointer to the job-scam section. Added Dec 28, 2026.
- **`README.md`:** the repo's front page, for employers, partners and anyone else looking at the project. It carries no counts, so it doesn't go stale. Update it when a workflow is added or dropped, or when how the site is built changes.
- **Daily refreshes:** `deploy.yml` also runs three times a day (10:17, 12:17 and 19:17 UTC: about 3 am, 5 am and noon Mountain) to rebuild and redeploy with fresh openings and open-job counts. Three because GitHub starts scheduled runs hours late and skips some. A Claude scheduled task, "WorkAtHill morning rebuild check", starts the rebuild by hand if none has finished by about 6:40 am Mountain.
  - GitHub pauses scheduled workflows in a public repo after 60 days with no repo activity; re-enable it in the Actions tab if that happens.
- **IndexNow (Bing and other engines):** after each successful deploy from `main`, the `indexnow` job runs `scripts/indexnow.mjs`, which posts changed URLs to `https://api.indexnow.org/indexnow` so Bing doesn't have to wait for its next crawl.
  - A push sends every sitemap page; the daily rebuild sends only the home page, where the job counts and events change.
  - The key lives in `data/site.json` → `indexNowKey`. It's public by design: the build writes it to `/<key>.txt` so the engines can confirm the ping came from this site. Set it to `null` to turn IndexNow off.
  - No visitor data is sent, and a failed ping never fails the run. The result shows in the job log: 200/202 means accepted, and 403 means the key file wasn't found.
  - Bing Webmaster Tools was set up on 2026-11-25 by importing the site from Google Search Console.
- **Secrets:** add `USAJOBS_API_KEY` and `USAJOBS_EMAIL` as repository Actions secrets (e.g. `gh secret set USAJOBS_API_KEY`, which prompts for the value).
  - They're passed to the build step only for pushes, scheduled runs and manual runs, never for pull requests. PR builds run without counts.
- **Weekly link check** (`link-check.yml`, cron every Monday plus a manual trigger):
  - Requests every outbound link: each employer's `jobsUrl` and `secondaryUrl`, plus the resume help, "More ways" programs, Get Trained and event links. `--extra FILE` also checks a list under review, such as candidates. Uses HEAD and falls back to GET, follows redirects, and times out after 15 s. Sends a generic User-Agent such as `WorkAtHill-LinkCheck/1.0`.
  - Retries timeouts, 429s and 5xx errors (twice, with a short pause). Settings are in `data/link-check.json`.
  - Each link is **OK**, **Moved** (redirect to another domain: flagged for review, not broken), **Blocked** (bot protection: 401/403/429/999, a timeout after retries, a Cloudflare challenge or a Workday maintenance page), **Skipped** (a domain on the skip list that always blocks bots, e.g. careers.rtx.com, jobs.saic.com, hill.af.mil) or **Broken** (404/410, other 4xx/5xx, or a failed connection). Only Broken counts as a failure. The User-Agent stays the honest `WorkAtHill-LinkCheck/1.0`; it never pretends to be a browser.
  - If anything is Broken, the workflow opens or updates **one** GitHub issue titled "Broken links: <date>" that lists each employer, URL and status, without opening duplicates. When a later check finds nothing broken, it closes that issue with a comment. The run itself stays green either way (it only fails if the checker crashes); the report is also shown on the run's summary page.
  - Blocked and skipped links are listed in the report so they can be opened by hand in a browser now and then. Known false positives that were checked by hand can also go on `data/link-allowlist.json`.
- **New Lead form** (`.github/ISSUE_TEMPLATE/new-lead.yml`): a short issue form for logging an employer, event, news story, training program or site problem from a phone. It opens an issue labeled `new-lead`.
  - The label is separate from `employer-leads` on purpose: that workflow edits and closes the newest issue with its own label.
  - Anyone with a GitHub account can fill it in, so only leads opened by `Rob-thebuilder` are worked. A lead is a tip to research, never proof: the usual rules for adding something still apply.
- **Weekly construction watch** (`construction-watch.yml`, Mondays after the employer leads, plus a manual trigger):
  - Lists new construction at and near Hill for the Building at Hill page and the Tuesday email. It never edits `construction.json`.
  - Sources, all read with the honest User-Agent `WorkAtHill-ConstructionWatch/1.0` after checking robots.txt: the USAspending.gov API (construction contracts, PSC groups Y and Z, performed at ZIP 84056 and started in the window; the issue names the company and links to the contract, which is public record, but neither goes on the site); the SAM.gov Opportunities API (construction notices at Hill: work 1–3 years out; two searches, Utah notices and titles with "Hill", keeping those with Hill's ZIP, city or name, or a Utah place and a contracting office on base), only when the optional `SAM_API_KEY` Actions secret is set, and the key is never printed; and the RSS/Atom news feeds in `data/construction-sources.json`, keeping stories that mention Hill and building something. Settings, including the words that tie a story to a card (`watch`), are in that file.
  - **MIDA board (Falcon Hill), added Dec 26, 2026** (`mida` in the same file): the Military Installation Development Authority runs Falcon Hill, and its board minutes list Falcon Hill buildings before any press release (the Oct 22, 2026 minutes had a 6-story tower at the Roy Innovation Center, Building 1573 and the 1800 North gate). The watch reads the board's page on Utah's Public Notice Website (no feed there), opens each meeting from the last 75 days, and lists a meeting when it or one of its files is new: the agenda lines naming Falcon Hill or a city by the base, links to the new files (audio left out), and up to 10 lines from the Falcon Hill part of Word (.docx) minutes, read with `node:zlib`. The Deer Valley project area that MIDA also runs is left out (`sectionEnd`). PDFs (packets, project area updates, approved minutes) can't be read with Node built-ins, so they're only linked. Only links to utah.gov's notice pages and files are kept. If the page shows no meetings, the source is listed as failed (the page layout may have changed).
  - Dollar amounts are removed from all text, links whose address states an amount are left out, and feed text can't add markup, links or @mentions, because the issue is public.
  - Each item is new only once (a hidden list in the last issue). When something is new, the workflow opens an issue titled "Construction watch: <date>" (label `construction-watch`); earlier ones stay open until you close them. If every source fails, the run fails.
- **Daily news watch** (`news-watch.yml`, daily 14:25 UTC after the morning rebuild, plus a manual trigger; added Dec 16, 2026):
  - Reads the RSS/Atom feeds in `data/news-sources.json` with the honest User-Agent `WorkAtHill-NewsWatch/1.0` after checking robots.txt, and keeps stories from the last 14 days that mention Hill plus jobs, hiring, contracts or construction, or a listed employer plus a nearby place and hiring news. Stories already on the News page are left out.
  - Hill's own releases come from DVIDS (the Hill AFB unit feed, added Dec 18, 2026; the Air Force Nuclear Weapons Center and 419th Fighter Wing feeds, added Dec 27, 2026), because hill.af.mil and other .mil sites refuse automated readers. A feed's optional `linkPattern` keeps only matching links; for DVIDS that's `/news/` stories, not photos, videos or podcasts. The usual story test still applies, so AFNWC stories from Kirtland AFB are left out.
  - Not here on purpose: company newsrooms and the daily DoD contract list. The daily Claude news task sweeps every listed employer's news and the DoD contract list once a week (Mondays). Contract leads go to the private contract-watch notes for the newsletter, never to this public issue or the site.
  - Opens every story's link before listing it (`checkUrl()` and `classify()` from `scripts/check-links.mjs`, with the `data/link-check.json` settings): broken links are left out, and links whose site refuses automated checks are listed separately to open in a browser.
  - Re-checks every link on the News page and flags news lines that looked ahead to a date that has passed. Each story, broken link or passed date is new once (a hidden list in the last issue); broken links and passed dates stay in every report until fixed. When something is new, the workflow opens an issue titled "News watch: <date>" (label `news-watch`). If every feed fails, the run fails. It never edits the site.
  - Feed text can't add markup or @mentions, and characters in a story's link that could end the Markdown link or open a hidden comment (parentheses, angle and square brackets, the pipe, backticks and quotes) are percent-encoded, so the link opens the same page (`mdUrl()` in `scripts/find-construction.mjs`, used by both watches; Dec 28, 2026).
- **Rebuild alerts** (`deploy.yml` job `alert`, after every main-branch build and deploy; added Dec 16, 2026): `scripts/build-health.mjs` reads the day's hiring record and opens **one** issue labeled `site-problem` when the build fails, the deploy fails, USAJOBS wasn't read at all, 3 or more employers couldn't be read with nothing to fall back on, 5 or more are shown from an earlier read, or there are no openings. It comments after each rebuild that still has a problem and closes the issue after the next healthy one.
- **Weekly WARN layoff watch** (`warn-watch.yml`, Mondays 15:00 UTC, plus a manual trigger; added Dec 6, 2026):
  - Reads Utah Workforce Services' WARN notices page (mass layoffs and closings, filed by companies with 100+ workers) with the honest User-Agent `WorkAtHill-WarnWatch/1.0` after checking robots.txt, and lists new notices that matter to Hill job seekers: **Near Hill** (names Hill AFB, a Northern Utah place in `data/locations.json`, or a county around the base), **Hill companies elsewhere** (a company on the site, via `data/discovery.json` aliases, or reviewed in `CANDIDATES.md`) and **Statewide** (no city named). The rest of Utah is listed folded, for context. It never edits the site.
  - Why: a Hill contractor's layoff often means a contract ended or moved, and the winner may hire the same people. Example: Sumaria Systems, Ogden, 59 workers, Jan 13, 2026.
  - Each notice is new once (a hidden list in the last issue); the first run looks back `lookbackDays` (365). When something is new, the workflow opens an issue titled "WARN watch: <date>" (label `warn-watch`). If the page yields no notices at all (layout change), the run fails. Settings: `data/warn-watch.json`.
- **Weekly employer leads** (`employer-leads.yml`, Mondays after the link check, plus a manual trigger):
  - Lists companies with Hill-area activity that aren't on the site yet, for a person to review. It never edits `employers.json`.
  - Sources, all read with the honest User-Agent `WorkAtHill-EmployerLeads/1.0` after checking robots.txt: the Hiring Our Heroes job board (Hill AFB and nearby-town pages; only jobs that mention Hill AFB, HAFB or OO-ALC), Jobs by Workable (added Jan 1, 2027: jobs.workable.com's public search, the one job search across every company that posts on Workable, read for Hill AFB, Clearfield, Layton, Ogden and Roy through its JSON search, `/api/v1/jobs`, which robots.txt doesn't exclude; only Utah jobs that mention Hill AFB, HAFB or OO-ALC; settings in `workable`) and the USAspending.gov public API (service contracts performed at Hill, ZIP 84056, with architect-engineer and construction PSC groups C, Y and Z skipped, and only contracts that started in the window; and subcontracts won by companies based in Hill-area ZIPs). Settings are in `data/discovery.json`.
  - **SAM.gov new registrations** (added Dec 27, 2026; weekly run only, not the yearly sweep; only when the `SAM_API_KEY` Actions secret is set, and the key is never printed): the SAM.gov Entity API lists companies with an active registration that first registered in the last 14 days from a Hill-area ZIP (`sam.zips`), in the industries in `sam.naicsPrefixes` (aerospace parts and repair, instruments, software, engineering, IT, consulting, R&D, base support, security, environmental cleanup). Public data only. Each row gives the industry, town and UEI, and links the company's own site when it's `https://`. Left out: sole proprietors (the name is often a person's), government offices, grants-only registrations and other industries; the report counts them. A SAM.gov registration shows a company that wants federal work, not that it's hiring, so a company reviewed before isn't moved to "hiring again" by it. A public key allows 10 requests a day, shared with the construction watch, so the search reads at most `sam.maxPages` pages of 10.
  - Not used: ClearanceJobs (terms unclear), KSL Jobs (bot check), Utah DWS (login required), JSfirm (listings marked "not to be scraped").
  - Dollar amounts are removed from every name and description before the report is written ("[amount removed]"), because USAspending descriptions sometimes quote a contract ceiling and the issue is public.
  - Outside text can't add markup, links, hidden comments or @mentions (`cell()` in `scripts/find-employers.mjs`, the same rule as the news and WARN watches; Dec 28, 2026), because Claude tasks read these issues and anyone can comment. A source link is kept only when it's `https://` with nothing that could end the link early (`sourceLink()`).
  - Names are matched after dropping punctuation and Inc/LLC-style endings. Each company is **New**, **Reviewed before** (named in `data/CANDIDATES.md` but not on the site), **On the site** or **Ignored** (government offices in `ignore`). `aliases` maps contract-data spellings to an employer already listed.
  - If there are new or returning companies, the workflow opens or updates **one** issue titled "Employer leads: <date>" (label `employer-leads`); otherwise it closes that issue. Review leads the usual way and log the result as a new round in `CANDIDATES.md`, so they move to "Reviewed before".
- **Verified dates:** when you confirm a link, update `verified` in the data. The card shows month and year.

## 9. Accessibility

- Semantic HTML: a single `<h1>`, a `<main>` landmark, cards as `<article>` inside a list, and chips as `<button aria-pressed>`.
- Fully keyboard operable, with visible focus rings and logical tab order.
- Tap targets are at least 44×44 px.
- Respects `prefers-reduced-motion` (no animated motif when it's set).
- Meets WCAG 2.2 AA color contrast in both themes.
- Links that open in a new tab say so for screen readers ("opens in new tab").

## 10. Out of scope for v1

- Other bases' pages, and any base switcher in the UI (the data model is ready for them)
- Company logos and photos
- Clearance-required, SkillBridge, and headcount fields (veteran-owned is in: §4b-7a)
- Hosting job postings or taking applications, job feeds, scraping, or third-party job APIs, **except** these, read at build time only:
  - open-job counts and titles from the official USAJOBS Search API (§4)
  - contractor job titles, and each posting's link, posted date and posted pay where the site gives them, read politely from public careers pages (§6, §4b-5)
  - job-related events from public event calendars (§4a)
- User accounts, saved employers and per-search email alerts (the Tuesday email through beehiiv is in scope, §7a)
- Recruiter self-service editing, a CMS, or automatic updates from form submissions
- Featured, paid, or sponsored placement, for employers, resume professionals or events
- Analytics beyond Google Analytics 4 (§6), and email open/click tracking
- Map view, commute or distance filters
- Languages other than English
- A backend, database, or serverless functions

## 11. Open questions

1. **Name vs. expansion:** "Work At Hill" is specific to Hill. When a second base is added, should it get its own name (e.g., "Work At Tinker") on its own page or domain, or should the umbrella brand change? This doesn't block v1.
2. **Google Form owner:** which Google account owns the form and Sheet? The form's prefill URL is needed before launch.
3. **Repo visibility:** a public repo is needed for free GitHub Pages on a personal account.

**Decided:** the domain is **workathill.com** (see §8).

## 12. Verifying it works on a phone

The site isn't done until every check below passes.

### Automated (run locally and in CI where possible)
- [ ] Lighthouse **mobile** run (Moto G-class emulation, slow 4G) on the deployed URL: Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95
- [ ] No horizontal page scroll at 320, 360, 390, and 414 px widths (Chrome DevTools device mode). Check `document.documentElement.scrollWidth <= window.innerWidth`.
- [ ] Hill page's own files under 100 KB, and no third-party requests besides Google Analytics (DevTools Network tab)
- [ ] With JavaScript disabled, all employers and links are still visible and usable
- [ ] Filtered-out cards are actually hidden on screen (checked by what's visible, not by the `hidden` attribute)
- [ ] The five example searches ("painter", "coater", "LO", "networking", "admin") each show employers with a "Matches:" line, and a nonsense search shows the helpful empty state
- [ ] `node --test` passes (USAJOBS mapping, failure handling, no credential leaks, rendering)
- [ ] `node scripts/verify-usajobs.mjs`: every card's open-job count equals the count on its live "View jobs" USAJOBS page
- [ ] Building without a key (or with a bad one) succeeds and gives the same page, just without counts
- [ ] The build log shows contractor job titles from every source in `data/job-sources.json`, and building with `--no-careers` (or with a careers site down) still succeeds
- [ ] Tabs: Employers, Resume help and Events switch, show in the URL, work with Back and arrow keys, all fit at 320 px, and all three sections show without JavaScript
- [ ] "More ways to find Hill jobs" shows only on the Employers tab, and the empty-state and footer links jump to it
- [ ] Email signup (checked on a `--site` preview build until beehiiv is set up):
  - no signup before setup
  - after setup: the footer "Sign up free" button opens the beehiiv subscribe page with the UTM tags
  - the job-type card on `/jobs/aircraft-mechanic/` tags `utm_campaign=type-aircraft-mechanic`, and on `/openings/` picking a job type rewords the card and retags it `openings-<id>`
  - contrast and 44 px tap targets pass (`VERIFY_DIST=… node scripts/verify-page.mjs`)
  - `node scripts/weekly-email.mjs --current … --send-date 2027-01-05 --out email.html` writes a correct preview
- [ ] The build log shows every event calendar read; past events are gone and a repeating series shows once; `--no-events` still shows curated and yearly events

### On real devices (deployed GitHub Pages URL, not localhost)
Test on at least **one iPhone (Safari)** and **one Android phone (Chrome)**. If you don't have one of them, use BrowserStack's free trial or a friend's phone.

- [ ] Page loads and looks right in portrait and landscape, with no clipped text and no content hidden under the notch or home indicator
- [ ] Tapping the search box opens the keyboard without the page zooming in (input font-size ≥ 16 px), and results update while typing
- [ ] Filter chips scroll sideways with a swipe, toggle on tap, and the result count updates
- [ ] Search and filters combine correctly. Example: type "Boeing", then tap "Engineering": the result shows or hides as expected.
- [ ] Empty state appears for a nonsense search, and "Clear filters" resets everything
- [ ] Opening a shared filtered URL (e.g., `?cat=trades-maintenance`) in a fresh tab shows the same filtered view
- [ ] Back button after changing filters restores the previous view
- [ ] "View jobs →" opens the careers page in a new tab for 5 randomly chosen employers, including at least 1 federal (USAJOBS) employer
- [ ] On a federal card, the "N open jobs" count matches the number of results the "View jobs" page shows
- [ ] "Suggest a change" opens the Google Form with Company prefilled
- [ ] Dark mode on the phone shows the dark theme, and it stays readable
- [ ] With VoiceOver (iOS) or TalkBack (Android) on, you can reach the search box, a chip, and a "View jobs" link, and the result count is announced
- [ ] Sharing the URL in a messaging app shows the Open Graph preview card

### Launch checklist
- [ ] You approved every seed employer entry
- [ ] You checked every role in `data/ROLES-REVIEW.md`, especially the ⚑ ones and the LO questions, and the groups in `data/synonyms.json`
- [ ] You approved every resume help listing and event source in `data/RESOURCES-REVIEW.md`
- [ ] You reviewed `data/TRAINING-REVIEW.md`, opened the ⚑ links in a browser, and decided on the Maybe list
- [ ] You reviewed `data/PROGRAMS-REVIEW.md` and marked each candidate in `data/CANDIDATES.md` add / fix / skip
- [ ] You read the hiring guide against `data/GUIDE-SOURCES.md`, opened the hill.af.mil visitor link in a browser, and replaced "PENDING" in `data/link-allowlist.json` with your name and the date
- [ ] `node scripts/check-links.mjs` passes for every outbound link: employers, resume help, programs and events
- [ ] beehiiv publication set up:
  - double opt-in on, mailing address set, 2FA on, DNS records added
  - `newsletter.subscribeUrl` in `data/site.json` filled in
  - a manual run of the weekly-email workflow opened a "Newsletter draft" issue that you reviewed
  - a test signup from the footer button arrived in beehiiv with `utm_campaign=footer`
- [ ] All links pass the link checker (or are on the reviewed allowlist)
- [ ] Footer disclaimer is present
- [ ] `USAJOBS_API_KEY` and `USAJOBS_EMAIL` repo secrets are set, and a manual deploy run logs `USAJOBS counts: 7/7`
- [ ] Google Form is live, with the prefill link tested
- [ ] Weekly link-check workflow ran at least once by manual trigger and opened a test issue for a deliberately broken URL. Then that test data is removed.
