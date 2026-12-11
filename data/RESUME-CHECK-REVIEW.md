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
- [ ] **A real USAJOBS announcement** in "Federal job" mode. Paste the whole announcement. Does it find the "specialized experience" paragraph?
- [ ] **Paste from a PDF**, not Word. Does it flag garbled text or columns when it should?
- [ ] **On your phone** (iPhone Safari and/or Android Chrome): long pastes, scrolling, the Copy list button.
- [ ] **One or two other people** (a job-hunting friend, a recruiter contact): send them the link.
- [ ] Anything wrong (a junk keyword, a missed requirement, confusing wording): tell Claude, with the posting if you can.

## Privacy

- Everything runs in the visitor's browser. The posting and resume are never uploaded, saved or sent.
- Google Analytics gets one event, `resume_check`, with `mode` = contractor or federal. Running the built-in example doesn't count.
- The privacy page says this (updated Dec 5, 2026).

## Facts on the page, and their sources (checked Dec 5, 2026)

| Fact | Source |
|---|---|
| USAJOBS only accepts resumes of two pages or less, starting September 27, 2025 | [USAJOBS help: page limit](https://usajobshelp.opm.gov/hc/en-us/articles/52879511643411-How-to-add-a-resume-to-your-profile); [OPM press release, Sep 2, 2025](https://piv.opm.gov/news/opm-implements-two-page-resume-standard-to-streamline-federal-hiring); [OPM agency guidance](https://www.opm.gov/policy-data-oversight/hiring-information/merit-hiring-plan-resources/agency-guidance-on-the-two-page-limit-on-resume-length) |
| For each job: start and end dates with month/year, and hours worked per week | OPM "Applicant Guidance on the Two-Page Resume Limit" ([copy on jobs.irs.gov](https://jobs.irs.gov/sites/default/files/2025-12/guidance-for-applicants-on-2-page-resume%20(1).pdf)) |
| HR checks your resume against your questionnaire answers | Hill announcements cited in `GUIDE-SOURCES.md` (885616700, 892425000) |

## What it checks

- **Match score:** share of the posting's key terms found in the resume. Terms in required qualifications count 3×, preferred 1.5×, and wording mismatches count half.
- **Knockouts:** clearance (active vs. able to obtain), U.S. citizenship, years of experience (overlapping jobs counted once, education dates left out), degree level, and required certifications.
- **Keywords:** a dictionary of about 120 Hill and defense terms (F-35, LO, ALIS/ODIN, IMDS, technical orders, Security+, DoD 8140, and more), plus unknown acronyms and repeated phrases from the posting.
- **Federal mode:** the "specialized experience" paragraph word by word, two-page length, month/year dates, and hours per week.
- **Format:** SSN or date of birth on the resume, garbled characters, columns or tables, contact info, section headings, and missing dates.

## Known limits

- Word count stands in for page count (more than about 1,150 words is probably over two pages). People should check the page count in their file.
- Results are estimates, and every employer's ATS is set up differently. The page says so.
