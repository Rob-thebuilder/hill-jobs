# Resume screen checker: review sheet

Page: `/resume-check/` · Code: `assets/resume-check.js` · Switch: `data/site.json` → `resumeCheck.status`

## Status: preview (Dec 5, 2026)

The page is built and live at https://workathill.com/resume-check/, but in **preview**:
- marked "Test version" at the top
- `noindex`, so search engines leave it out
- not in the sitemap, site search or Resume tab, and no other page links to it

**To launch:** change `"status": "preview"` to `"live"` in `data/site.json`. That one change adds it to the sitemap, adds it to site search, puts a callout on the Resume tab, removes the noindex and the test note, and links it from the privacy page.

**To pull it:** set `"status": "off"`.

## Rob's test checklist (before launch)

- [ ] **Your own resume against a real contractor posting at Hill** (Lockheed, Northrop, Boeing). Do the missing keywords and knockouts make sense? Note any junk keywords.
- [x] **A real USAJOBS announcement** in "Federal job" mode (Claude, Dec 30: see below). Rob: try one GS announcement too.
- [x] **Paste from a PDF**, not Word (Claude, Dec 30: columns, ligatures and bullet glyphs are flagged). Rob: try your own PDF.
- [ ] **On your phone** (iPhone Safari and/or Android Chrome): long pastes, scrolling, the Copy list button.
- [ ] **One or two other people** (a job-hunting friend, a recruiter contact): send them the link.
- [ ] Anything wrong (a junk keyword, a missed requirement, confusing wording): tell Claude, with the posting if you can.

## Claude's test round (Dec 30, 2026)

Tested with real postings and an invented resume (an F-35 crew chief turned contractor mechanic; `test/fixtures/resume-check/resume-crew-chief.txt`).

| Test | Before | After the fixes |
|---|---|---|
| Whole USAJOBS announcement: Aircraft Mechanic WG-10, includes Hill AFB (893069900; `test/fixtures/resume-check/usajobs-893069900.txt`), Federal mode | **18%, "Weak Match: Likely Filtered Out"** for a strong fit. Keywords were paperwork: PCS, TDY, CONUS, SF-50, VEOA, ICTAP, NAF, X-118C, MUST, NOT, JOB, DUTIES, "click", "submit", "resume", "agency". "No specialized experience paragraph found." | **83%, Strong Match.** Keywords come from Duties and Qualifications only (technical orders, hydraulic, landing gear, troubleshooting…). The WG "Job Elements" list is checked in place of a specialized experience paragraph, and everyday words ("whether", "properly") are no longer marked missing. |
| Northrop Grumman Aircraft Structures Mechanic 2/3, Clearfield (posting on the site's Openings page), copied as a whole page, Contractor mode | Recruiter tags (#MPR, #ASMT), comma-glued phrases ("aerospace automotive"), "Top skills"/"Similar jobs" text counted as the posting, "shift", "high school diploma"; clearance shown as "mentioned" because "U.S." broke the pattern | Missing list is the real gaps (Aircraft Structures, micrometers, PPE, assembly, manufacturing); clearance reads "Must be able to get a Secret clearance". 39%, which fits: the sample resume has no structures work. |
| Same resume pasted the way a two-column PDF comes out (ligatures ﬁ/ﬂ, private-use bullet glyphs) | Columns flagged; ligatures and glyphs not | New warning "Some letters came through as special characters"; ligatures are turned back into letters so words still match |
| Phone, 390 and 320 px | — | Results fit with no sideways scrolling |

Locked in by 4 new tests in `test/resume-check.test.mjs` (the Northrop text isn't stored in the repo; a look-alike posting written for the test is).

**Still for Rob:** your own resume against a real posting, one GS announcement, a PDF of your own, an iPhone/Android pass, and one or two outside testers.

## Privacy

- Everything runs in the visitor's browser. The posting and resume are never uploaded, saved or sent.
- Google Analytics gets one event, `resume_check`, with `mode` = contractor or federal. Running the built-in example doesn't count.
- The privacy page says this (updated Dec 5, 2026).

## Facts on the page, and their sources (checked Dec 5, 2026)

| Fact | Source |
|---|---|
| USAJOBS only accepts resumes of two pages or less, starting September 27, 2025 | [USAJOBS help: page limit](https://usajobshelp.opm.gov/hc/en-us/articles/52879511643411-How-to-add-a-resume-to-your-profile); [OPM press release, Sep 2, 2025](https://piv.opm.gov/news/opm-implements-two-page-resume-standard-to-streamline-federal-hiring); [OPM agency guidance](https://www.opm.gov/policy-data-oversight/hiring-information/merit-hiring-plan-resources/agency-guidance-on-the-two-page-limit-on-resume-length) |
| For each job: start and end dates with month/year, and hours worked per week | OPM "Applicant Guidance on the Two-Page Resume Limit" ([copy on jobs.irs.gov](https://jobs.irs.gov/sites/default/files/2025-12/guidance-for-applicants-on-2-page-resume%20(1).pdf)) |
| HR checks your resume against your questionnaire answers | Hill announcements cited in `GUIDE-SOURCES.md` (885616700, 893069900) |

## What it checks

- **Match score:** share of the posting's key terms found in the resume. Terms in required qualifications count 3×, preferred 1.5×, and wording mismatches count half.
- **Knockouts:** clearance (active vs. able to obtain), U.S. citizenship, years of experience (overlapping jobs counted once, education dates left out), degree level, and required certifications.
- **Keywords:** a dictionary of about 120 Hill and defense terms (F-35, LO, ALIS/ODIN, IMDS, technical orders, Security+, DoD 8140, and more), plus unknown acronyms and repeated phrases from the posting.
- **Federal mode:** the "specialized experience" paragraph word by word (or, for trade WG jobs, the "job elements" list), two-page length, month/year dates, and hours per week. A pasted USAJOBS announcement is recognized by its section names, and keywords come only from its Duties and Qualifications.
- **Ignored on purpose:** federal paperwork codes (PCS, TDY, SF-50, VEOA…), all-caps words used for emphasis (MUST, NOT), recruiter tags (#MPR), and the "similar jobs" / "insights" text job sites put under a posting.
- **Format:** SSN or date of birth on the resume, garbled characters, PDF leftovers (ligatures, bullet glyphs), columns or tables, contact info, section headings, and missing dates.

## Known limits

- Word count stands in for page count (more than about 1,150 words is probably over two pages). People should check the page count in their file.
- Results are estimates, and every employer's ATS is set up differently. The page says so.
