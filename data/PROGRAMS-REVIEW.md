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
- **Air Force Civilian Service: Students & Graduates** ("Now accepting PCIP Summer 2027"): not Hill-specific, overlaps Pathways, and is already the Air Force card's secondary link. **Rob, 2026-12-24:** worth building into the internships page anyway, national page or not. Done as "Student Programs at Hill" (below).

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

## Added 2026-12-23 (veterans: volunteer on base)

| Listed | Why it's current | Note |
|---|---|---|
| Volunteer At Hill Aerospace Museum (aerospaceutah.org/museum/volunteers/) | Opened 2026-12-23: "Third Quarter 2026" Volunteer of the Quarter; application packet dated Mar 2026 (00_Vol-Packet_Mar26_v6.pdf); 150+ active volunteers including active-duty Air Force; roles: docent, tour guide, facilities, gift shop, education, restoration | Rob's idea (Dec 23), after a talk about veteran volunteering. On the veteran Start page, with the hiring reason: meet people who work at Hill, and federal postings credit volunteer work. Volunteer coordinator Phil Butler, 801-777-2468, as listed on the museum's own page (not shown on the site). The page lists no requirements beyond age; base access isn't mentioned, so the site doesn't claim any. National veteran volunteer groups (Team Rubicon, Team RWB) left off: nothing Hill-specific, and no Davis/Ogden chapter confirmed on their own sites. |


## Student Programs at Hill (`/jobs/internships-entry/`, 2026-12-24)

Rob asked for more on the internships page (Dec 24, 2026), after the weekly competitor review found Weber State's Hill page explains PCIP and SMART. Data: `data/job-types.json` internships-entry `programs`. No pay, stipend or bonus figures (the money rule), and no GPA or other requirements (they vary by posting). **Nothing here is approved until you've checked it.**

| Program | Fact on the page | Source | Confidence |
|---|---|---|---|
| PCIP | Paid 10 to 12 week summer internship; work beside Air Force civilians; fields include science and engineering, cyber and IT, acquisition, contracting, logistics; applications September 1 through mid-December; "Now Accepting PCIP Summer 2027 Applications" | [afciviliancareers.com/currentstudents](https://afciviliancareers.com/currentstudents/), read live in the built-in browser 2026-12-24 | high |
| PCIP | At Hill: Hill hosts PCIP interns and the PCIP symposium | [hill.af.mil: Air Force interns tour Hill](https://www.hill.af.mil/News/Article-Display/Article/1868698/air-force-interns-tour-hill-air-force-base/); [hill.af.mil: PCIP symposium](https://www.hill.af.mil/News/Article-Display/Article/3450629/pcip-symposium-gives-students-valuable-experience/) | high |
| PCIP | Hill's internships are aimed at juniors; summer interns are usually selected in the fall; many interns move into PALACE Acquire after graduating | [Hill STEM Recruiting flyer (PDF)](https://www.hill.af.mil/Portals/58/documents/STEM%20Recruiting.pdf), read in the built-in browser 2026-12-24 (no date on it) | high, undated |
| PALACE Acquire, Copper Cap | Paid trainee programs ending in a permanent job; three-year formal training plan with yearly raises; PAQ covers science and engineering to cyber and IT, Copper Cap trains contract (procurement) specialists | [afciviliancareers.com/currentstudents](https://afciviliancareers.com/currentstudents/); USAJOBS PAQ postings [580014800](https://www.usajobs.gov/job/580014800), [581736000](https://www.usajobs.gov/job/581736000); current Hill PAQ posting [885616700](https://www.usajobs.gov/job/885616700) | high |
| PALACE Acquire | Posted on USAJOBS as Air Force Civilian Career Training; most postings list Hill among many bases | `data/employers.json` af-civilian-career-training (jobsUrl `a=AF1Y`) and the Pathways row above (18 of 20 student postings including Hill, most Air Force-wide) | high |
| SMART | Tuition and a stipend for BS, MS or PhD STEM students; summer internships; DoD civilian job after; one year of work per year funded; Hill's depot has hosted scholars | [afciviliancareers.com/currentstudents](https://afciviliancareers.com/currentstudents/); Hill STEM Recruiting flyer; `data/training.json` smart-scholarship (verified 2026-12) | high |
| Pathways | Jobs for current students and for people who finished a degree or certificate in the last 2 years (6 for veterans) | `data/programs.json` pathways rows; [USAJOBS posting](https://www.usajobs.gov:443/GetJob/PrintPreview/814237400) | high |
| WRP | Labor Department program connecting students and recent graduates with disabilities with federal employers, for temporary jobs that can become permanent; the Air Force takes part | [afciviliancareers.com/currentstudents](https://afciviliancareers.com/currentstudents/); `data/programs.json` workforce-recruitment-program | high |

| PCIP, PAQ, COP | Rob found AFCS's [Force Renewal Programs FAQ (PDF)](https://afciviliancareers.com/studentsandgraduates/AFIntern_FAQ.pdf), read in the built-in browser 2026-12-24: PCIP is a 10 to 12 week paid internship "traditionally accomplished the summer before entering your senior year", then back to school, with the chance to be "non-competitively converted" into PAQ or COP; hiring window September 1 to mid-December; all internships in person; PAQ/COP are two- to three-year programs for people with a bachelor's or master's from the last two years (six if a veteran); COP is for contracting, PAQ for the other fields; the PAQ/COP hiring window is year-round; apply at afintern.com (which now opens AFCS's Students and Graduates page) with a questionnaire, resume and transcripts (unofficial is fine), no cover letter | FAQ PDF above; afintern.com redirect checked in the browser | high |

The FAQ replaced two earlier lines: "a three-year training plan with yearly raises" (from older USAJOBS postings) is now "two- to three-year", and the PCIP link now goes to the Students and Graduates page, where afintern.com leads. GPA, citizenship and credit-hour minimums are in the FAQ but left off the page (requirements vary; people read the program page).

| SMART | Full tuition, annual stipend, summer internships, guaranteed employment after graduation; applications "open annually from August 1 to the first Friday in December"; Hill sponsoring facilities: Air Force Life Cycle Management Center-Hill AFB, Air Force Nuclear Weapons Center-Hill AFB, Air Force Sustainment Center-Hill AFB | Rob pointed to [smartscholarship.org/smart/en](https://www.smartscholarship.org/smart/en); its [Sponsoring Facilities page](https://www.smartscholarship.org/smart/en?id=sponsoring_facilities), both read in the built-in browser 2026-12-24 | high |

| Pathways | Internship Program: paid work for high school, undergraduate and graduate students, and interns "may be converted to a permanent position"; Recent Graduates: "one- to two-year developmental experiences", within 2 years of graduating, up to 6 for veterans kept from applying by their service | [OPM: Students & Recent Graduates](https://www.opm.gov/policy-data-oversight/hiring-information/students-recent-graduates/), 2026-12-24 (stored copy). Rob also sent the State Department's [Pathways internship page](https://careers.state.gov/interns-fellows/pathways-programs/pathways-internship-programs/): it covers State's own internships (D.C. and overseas), not Hill, so it's not linked | high |

| WRP | Run by the Labor Department's ODEP; college, graduate and recent-graduate candidates with disabilities who "represent all majors"; "temporary and permanent employment opportunities"; candidates apply "each fall with support from participating colleges and universities"; the Air Force takes part (afciviliancareers.com/currentstudents) | Rob pointed to [dol.gov/agencies/odep/wrp](https://www.dol.gov/agencies/odep/wrp), read 2026-12-24 | high |

**Left out on purpose:** stipend, bonus and loan-repayment amounts (money rule); GPA minimums; the Hill STEM flyer's recruiting email and sign-up event link (they change; the PCIP page is the stable entry); Presidential Management Fellows (advanced-degree, nothing Hill-specific found).

**Kept current:** reminder `student-programs` in `data/freshness.json`, each August before PCIP opens.
