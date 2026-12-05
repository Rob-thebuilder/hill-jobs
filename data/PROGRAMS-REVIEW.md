# "More ways to find Hill jobs": review sheet

Checked 2026-11-09. Every listed link returned HTTP 200 in the link check. **On the page now (6):** see `data/programs.json`.

| Listed | Why it's current | Note |
|---|---|---|
| Pathways jobs for students (USAJOBS, `hp=student`) | 20 open postings, 18 including Hill (e.g., PALACE Acquire intern, open to Sep 2027) | Most are Air Force-wide intern postings that list Hill among many locations. Results load by script, so a non-browser fetch shows "0". |
| Pathways jobs for recent graduates (`hp=graduates`) | 19 open, 18 including Hill | Same note |
| DoD SkillBridge | skillbridge.mil footer © 2026, 2026 documents | No location filter in the URL; it's an on-page map, so the line says "pick Utah" |
| Utah Aerospace Pathway | Lists Davis, Weber and Ogden districts; a 2026 state memo marks its 10th year | The page itself is undated |
| ClearanceJobs: Hill AFB, UT | 181 jobs, newest posted 2026-11-09 | The Hill filter is real: a made-up location gives the generic page |
| Ogden-Weber Tech job board | Public; listings 6 days to 4 weeks old, incl. machining, composites, NDI | The Student Success Center is already on the Resume help tab; this is its separate job board |

## Maybe (your call)
- **Davis Tech Handshake** and **Weber State Handshake**: login-only job boards, reached from offices already on the Resume help tab. Better as a line on those cards than as new entries.
- **Hiring Our Heroes fellowships**: current (2026 cohorts) but national. No Utah or Hill cohort found, and its Hill job board shows mostly generic Ogden and SLC jobs.
- **Military Spouse Employment Partnership (SpouseWorks)**: the page loads but is script-only, so its content and any Utah filter couldn't be checked.
- **Air Force Civilian Service: Students & Graduates** ("Now accepting PCIP Summer 2027"): not Hill-specific, overlaps Pathways, and is already the Air Force card's secondary link.

## Skipped
- **jobs.utah.gov/hillafb**: still advertises a "Thurs. January 16" hiring event, which was in 2025, and its HillJobs link now goes to a generic page.
- **OO-ALC "Find a Career" (hill.af.mil)**: hill.af.mil blocks automated checks (403), so it couldn't be verified. It's also a single employer.
- **Utah Veterans & Military Affairs employment page**: mostly links to Workforce Services, which is already listed.
- **Helmets to Hardhats** and **VA Veteran Readiness & Employment**: national, not Hill-specific.

## Added 2026-12-05 (job seekers with disabilities)

| Listed | Why it's current | Note |
|---|---|---|
| USAJOBS: Hill jobs open to people with disabilities (`hp=disability`) | Same URL pattern as the Pathways entries; DISABILITY is the hiring-path code in the [USAJOBS code list](https://developer.usajobs.gov/api-reference/get-codelist-hiringpaths) | Results load by script, so a non-browser fetch shows "0". Open it in a browser to see the current count. |
| Workforce Recruitment Program (WRP) | [DOL WRP students page](https://www.dol.gov/agencies/odep/wrp/students): fall 2026 cycle; [eligibility](https://www.dol.gov/agencies/odep/wrp/resources/WRP-Applicant-Eligibility) requires Schedule A eligibility | National, not Hill-specific (the Nov 9 rule skipped national programs). Included because it feeds federal internships and hires, Air Force included, and is the main path for students with disabilities. Drop it if you'd rather keep the list Hill-only. |
