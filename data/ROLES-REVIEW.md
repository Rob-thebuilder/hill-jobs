# Roles review sheet

The `roles` lists in `data/employers.json` let job seekers search by trade ("painter", "LO", "networking", "admin"). Researched 2026-11-08. **Nothing here is approved until you've checked it.**

- **Confidence:**
  - **high:** a source shows this exact job at Hill.
  - **medium:** a source shows the job nearby or for this employer's Hill program, but the title is paraphrased.
  - **⚑ uncertain:** inferred, or the source is old or doesn't name Hill.
- **Federal evidence:**
  - Counts like "PAINTER ×3" are postings at Hill AFB in the USAJOBS historic-postings API, Nov 2024–Nov 2026: `https://data.usajobs.gov/api/historicjoa`, by agency code, filtered to Hill AFB, Utah.
  - The 2017 Air Force civilian flyer is [Hill AFB enduring skills (Weber State)](https://www.weber.edu/wsuimages/military-affiliated/PDFs/hill-afb-flyer.pdf).
- **Live titles:** every build also adds the job titles open right now: USAJOBS for federal cards, and each contractor's careers site, limited to Hill AFB and Northern Utah (`data/job-sources.json`, `data/locations.json`). So a current posting is searchable even if it isn't listed here.

## Ask the LO expert

**Answered (2026-11-08): LO is a painting/coating trade.** "LO", "low observable", "stealth coatings", "painter", "paint", "coater" and "coatings" are now one synonym group, so all of them find the same employers.

**Checked Dec 19, 2026:** questions 1–3 are settled by postings (see the rows marked Dec 19, 2026): the Air Force posts LO work at Hill only as PAINTER (WG-4102), so the separate Air Force LO title was removed; no 419th or Air Force posting uses an LO title, so the 419th LO role was removed; Lockheed's F-35 structures posting includes LO coatings. Question 5 moved to the weekly employer scan, which reads every Hill posting. Question 4 answered by Rob Dec 19: RAM, stealth, RCS, primer, sanding and conductive joined the painting/LO group in `data/synonyms.json` (coatings, painter and low observable were already in it). Sealant, depaint and restoration were not added. A&P already finds aircraft mechanic jobs through its own group.

The questions as first asked:

1. **How does the Air Force post LO work at Hill?**
   - The 2017 flyer says "Aerospace Painter/Stealth Coatings Technician (~100 per year)".
   - Two years of USAJOBS postings show only `PAINTER` (WG-4102, ×3) and `COMPOSITE/PLASTIC FABRICATOR` (WG-4352).
   - I listed both "Aircraft painter" and "Stealth coatings (LO) technician" for *Air Force civilian jobs at Hill*. Is that right, and is there a better title?
2. **419th Fighter Wing:** I added "Low observable (LO) technician" because the 419th runs an LO section ([AFRC article](https://www.afrc.af.mil/News/Article-Display/Article/965149/reservists-help-keep-f-35-stealthy/)). Do Air Reserve Technicians do LO work as civilians, and under what title?
3. **Lockheed Martin:**
   - Its Hill F-35 "Structures/Sheet Metal Technician" postings include LO coatings application ([posting](https://www.lockheedmartinjobs.com/job/hill-air-force-base/structures-sheet-metal-technician-f-35-level-4/694/96302247168)).
   - I added "LO coatings technician (F-35)" as a role. Is that a real job there?
4. **Synonym groups** in `data/synonyms.json`:
   - Should "RAM", "sealant", "depaint", "stealth" or "restoration" join the painting/LO group?
   - Should "A&P" match "aircraft mechanic"? A&P is an FAA certificate, not a job title; I added it so A&P holders find mechanic jobs.
5. **Other contractors with LO techs at Hill** that this list is missing.

## Federal employers

### Air Force civilian jobs at Hill (AF1M): 849 Hill postings in 24 months
| Role | Evidence | Confidence |
|---|---|---|
| Aircraft painter | PAINTER ×3 (WG-4102); flyer "Aerospace Painter" | high |
| Stealth coatings (LO) technician | flyer only (2017) | removed Dec 19, 2026: no Hill posting in 2 years of USAJOBS, only PAINTER (WG-4102); "LO" searches still find painters through the LO synonym group |
| Composite/plastic fabricator | ×8 incl. leader/inspector (WG-4352); flyer "Composites Technician" | high |
| Sheet metal mechanic | ×13 (WG-3806) | high |
| Aircraft mechanic | ×12 (WG-8852) | high |
| Pneudraulic systems mechanic | ×17 (WG-8255) | high |
| Electronic integrated systems mechanic | ×18 (WG-2610) | high |
| Electronics mechanic | ×5 (WG-2604) | high |
| Aircraft engine mechanic | ×4 (WG-8602); flyer | high |
| Nondestructive tester (NDI) | flyer only | removed Dec 19, 2026: flyer only, no Hill posting in 2 years of USAJOBS |
| Machinist | ×7 incl. leader | high |
| Electroplater | ELECTROPLATER LEADER ×1; flyer | high (Dec 19, 2026): ELECTROPLATER LEADER was posted at Hill in the 2-year USAJOBS check |
| Powered support systems mechanic | ×7 (WG-5378) | high |
| Engineering technician | ×12 (NJ-0802) | high |
| Electronics technician | ×12 | high |
| Production controller | PRODUCTION CONTROLLER (AIRCRAFT) ×6 | high |
| Equipment specialist | live posting today; flyer | high |
| General engineer | ×18 | high |
| Aerospace engineer | ×6 | high |
| Electronics engineer | ×7 | high |
| Computer scientist | ×6 | high |
| IT specialist (network/infosec) | ×20+ across NETWORK/INFOSEC/SYSADMIN | high |
| Telecommunications specialist | ×7 | high |
| Logistics management specialist | ×19 | high |
| Administrative support specialist | ×2 (NH-0301); also CLERK ×2, SECRETARY (OA) ×3 | high |

**Added 2026-11-30 (job-seeker review: these searches found nothing). Not yet checked against the historic-postings API.** The card's role limit went from 25 to 35 to fit them.

| Role | Evidence | Confidence |
|---|---|---|
| Firefighter | Hill fire recruiting flyer, Sept 2024 (GS-05 to GS-09 firefighter jobs) ([UVU](https://uvu.edu/ufra/docs/job_postings/hill_afb_sept_2024.pdf)); Hill firefighter USAJOBS postings (GS-0081) | high |
| Emergency vehicle dispatcher | same Hill flyer, Sept 2024 (GS-07) | high |
| Police officer (Air Force civilian police) | 75th SFS hires civilian police through the Civilian Defender Program ([Hill AFB](https://www.hill.af.mil/News/Article-Display/Article/3243241/hill-afb-looks-to-hire-more-civilian-defenders)); GS-0083 | high |
| Welder | Hill Direct Hire list, Aug 2017: Welder (WG-3703) ([Hill AFB](https://www.hill.af.mil/News/Article-Display/Article/1275937/hill-afb-to-hire-employees-via-direct-hire-authority/)); 419th Machinist (Welder) ART posting | removed Dec 19, 2026: only the 2017 list, and not in our daily record (Dec 4–19). Never run through the 2-year USAJOBS check; if the Past USAJOBS postings run (36 months) shows a Hill welder posting, it comes back. The 419th "Machinist (Welder)" ART posting is a 419th role, not this card's |
| Aircraft electrician | same 2017 list: Aircraft Electrician (WG-2892) | removed Dec 19, 2026: only the 2017 list, not in our daily record; comes back if the 36-month USAJOBS run shows it |
| HVAC equipment mechanic | same 2017 list: HVAC equipment mechanic | removed Dec 19, 2026: only the 2017 list, not in our daily record; comes back if the 36-month USAJOBS run shows it |
| Facilities maintenance mechanic | 2017 flyer: "Facilities Maintenance Mechanic (~15 per year)" | high (Dec 19, 2026): "Maintenance mechanic" and "Maintenance Mechanic Supervisor" open at Hill in our daily record (Dec 4) |

Dec 19, 2026: welder, aircraft electrician and HVAC were removed until the historic-postings pull confirms them (Rob: Actions → Past USAJOBS postings → months 36).

### 75th Force Support Squadron (AF1M, NAF pay plans NA/NF/CY)
- **Roles, all high:** child and youth program assistant (×13), recreation assistant (×15), guest services representative (×8), cook (×13), food service worker, custodial worker (×5), laborer (×5), automotive mechanic (×2), mobile equipment servicer (×4), office automation clerk (×4), human resources assistant (×6), accounting technician (×5), cashier, library technician.
- Dec 16, 2026: the "View jobs" USAJOBS search was missing pay plan CY (Child and Youth Program), which Hill's Child Development Center and Youth Center assistant jobs use (e.g. usajobs.gov/job/861470500, "CY 1 - 2", Hill AFB, UT; usajobs.gov/job/793620100). CY added, so child care openings now count. Description now names youth centers and recreation (hillfss.com lists child care, youth programs, fitness, golf, bowling, lodging and outdoor recreation).
- Signed off Dec 24, 2026 (Rob): these are Air Force NAF postings at Hill, counted as the 75th FSS. NAF jobs at Hill are almost always FSS, though the postings don't name the squadron.

### Air Force Civilian Career Training (AF1Y): 57 Hill postings
- **Roles, all high:** student trainee (intern), engineer (PALACE Acquire intern), contract specialist, logistics management specialist, inventory management specialist, financial management specialist, cost analyst, acquisition program manager, operations research analyst, computer scientist, data scientist, chemist, mathematician, physicist, occupational safety and health specialist, auditor.

### DLA (DD07): 692 Hill postings
- **Roles, all high:** IT specialist (network/infosec, application software, systems administration; ×200+ IT postings in total), IT project manager, telecommunications specialist, program analyst (×79), inventory management specialist, general supply specialist, supply technician, supply systems analyst, distribution process worker, materials expediter, contract specialist, environmental protection specialist, data scientist.
- ~~Materials handler (forklift operator)~~: **dropped Dec 24, 2026 (Rob's call on the sign-off sheet).** It was one older [USAJOBS listing](https://www.usajobs.gov/job/875064700), not in the 24-month pull, and not in the daily hiring record Dec 4–24 (only "Materials Expediter" was).

### DeCA Commissary (DD34): 64 Hill postings
- **Roles, all high:** store associate, sales store checker, store worker, meatcutter, grocery/meat/produce department manager, store manager, commissary officer, secretary, student trainee.

### Exchange (AAFES): no USAJOBS feed
- **Customer experience associate: high (Dec 24, 2026).** The Exchange's own job search (sjobs.brassring.com, keyword "Hill AFB") lists H-013088-2026 Customer Experience Associate at "Utah Exch/Hill AFB". Rob kept it on the sign-off sheet.
- ~~Roving store worker (cashier), food service worker (Burger King), food service foreman (Charley's)~~: **dropped Dec 24, 2026 (Rob's call).** Not posted at Hill on the Exchange's own board that day; seen only in copies on other job boards. Add back when the Exchange posts them at Hill.
- Sources are aggregator copies of Exchange postings at Hill, e.g. [Food Service Worker](https://thinkbeyondthelabel.dejobs.org/hill-afb-ut/food-service-worker-burger-king-regular-part-time/EEBEF54645734FFA9DC84040E36C0BF3/job) and [Customer Experience Associate](https://amvetsjobs.org/hill-afb-ut/custome-experience-associate/68C0FD74DA7B4C9CAC5518E0F76EB88B/job/).

### 419th Fighter Wing (AF0M): 149 Hill postings
- **Roles, high:** aircraft mechanic (×15, F-35 wing), aircraft ordnance systems mechanic (×26), electronic integrated systems mechanic (×25), aircraft overhaul leader (×12), composite/plastic fabricator (×7), ordnance equipment mechanic (×8), powered support systems mechanic (×7), aircraft engine mechanic, aircraft survival and flight equipment repairer, sheet metal mechanic, human resources specialist (military), training technician, administrative support assistant.
- ~~Low observable (LO) technician~~: removed Dec 19, 2026. No 419th posting in our daily record (Dec 4–19) uses an LO title, and the only source was an AFRC article about the reserve LO section.

### 75th Medical Group (DD83)
- **Roles, all high:** medical technician, nurse (clinical), pharmacy technician, physical therapist, diagnostic radiologic technologist, clinical psychologist, medical support assistant (office automation).
- Dec 24, 2026: the DD83 historic pull hit a server error partway, but the daily hiring record (Dec 4–24) covers it. Industrial hygienist and social worker (mental health) were already listed (high, below). Added **IT specialist (policy and planning, infosec)**: high, from the 75th Medical Group's own USAJOBS posting [897266200](https://www.usajobs.gov/job/897266200), duty location Hill AFB, opened Dec 24, 2026 (closes Jan 6, 2027). Rob approved it on the sign-off sheet.

## Contractors

Sources are job postings at Hill or nearby. Many are aggregator copies, and some have expired; they show the kind of work, not current openings.

| Employer | Roles | Confidence and source |
|---|---|---|
| **Northrop Grumman** | Systems engineer, software engineer, electronic technician, field technician (Sentinel), subcontract technical engineer, industrial engineer, manufacturing engineer | high: Roy postings ([Electronic Technician, Sentinel](https://spacecrew.com/space-jobs/lsk0pkhc-northrop-grumman-sentinel-electronic-technician-field-ops-10629), [Subcontract Technical Engineer](https://www.themuse.com/jobs/northropgrumman/sentinel-subcontract-technical-engineer-5d478b)) |
| | Manufacturing technician, maintenance technician, composite bonder technician, aircraft structures mechanic | high (Dec 19, 2026): on Northrop's own board in our daily record, Dec 4–19 (Composite Bonder Technician 1, Manufacturing Technician levels 1–3, Maintenance Technician Level 3/4, Aircraft Structures Mechanic 1–3). They're Clearfield postings, which the site counts as Hill area; which Northrop business they belong to isn't stated |
| | Engineering intern | high (Dec 19, 2026): "2027 Cyber Systems Engineer Intern - Roy UT", Northrop's own board, daily record Dec 15 |
| **Lockheed Martin** | Structures/sheet metal technician (F-35), NDI inspector, aircraft field support engineer (F-35), research scientist (supportable low observables) | high: Hill postings ([sheet metal](https://www.lockheedmartinjobs.com/job/hill-air-force-base/structures-sheet-metal-technician-f-35-level-4/694/96302247168), [NDI](https://www.lockheedmartinjobs.com/job/hill-air-force-base/nondestructive-testing-ndi-inspector-f-35-level-4/694/93767486720), [field support engineer](https://www.lockheedmartinjobs.com/job/hill-air-force-base/aircraft-field-support-engineer-staff-f-35-level-4/694/96529851168), [LO research scientist](https://www.lockheedmartinjobs.com/job/hill-air-force-base/research-scientist-sr/694/90762224032)) |
| | LO coatings technician (F-35) | high (Dec 19, 2026): LM's own Hill posting, Structures/Sheet Metal Technician F-35 Level 4 (posted Jun 11, 2026), lists "Verifies application/condition of installed LO materials" and "Low Observable Coatings application". LO question 3 answered |
| | Field service engineer | high (Dec 19, 2026): "F-22 Depot Field Service Engineer (Level 3)", Hill AFB, LM's own board, posted Apr 1, 2026 |
| | Logistics analyst, IT systems administrator | logistics analyst removed Dec 19, 2026 (no Hill posting with that title; the closest was a 2025 F-22 supply support liaison). IT systems administrator high: "IMIS System Administrator, F-22 – Level 3", Hill AFB, LM's own board, posted Jun 17, 2026 |
| **Boeing** | Guidance, navigation and control engineer; systems engineer; flight control systems engineer; propulsion systems engineer; early career engineer | high: Hill postings ([GN&C](https://jobs.boeing.com/job/hill-air-force-base/guidance-navigation-and-controls-analysis-engineer/185/96667163712), [systems](https://jobs.boeing.com/job/hill-air-force-base/systems-engineer-associate-or-mid-level/185/101280474416), [flight controls, early career](https://jobs.boeing.com/job/hill-air-force-base/icbm-minuteman-flight-control-systems-engineer-early-career/185/102790580368)) |
| | Test engineer, software engineer | high (Dec 19, 2026): Radiation Environmental Test Engineer, Ogden (Little Mountain), Boeing's own board, Sep 2026 (closed Oct 8); Associate Software Engineer (Strategic Deterrent Systems), Hill AFB on-site, ClearanceJobs copy, closed Jan 12, 2026 |
| **BAE Systems** | Systems engineer, command and launch engineer, systems security engineer, modeling and simulation engineer, flight test engineer, command and control engineer, engineering technician | high: Hill postings ([systems security](https://www.clearancejobs.com/jobs/8985865/systems-security-engineer), [MM III M&S lead](https://www.clearancejobs.com/jobs/9095667/mm-iii-modeling-and-simulation-lead), [junior engineering technician](https://www.clearancejobs.com/jobs/8971389/junior-engineering-technician)) |
| | Program control analyst | replaced Dec 19, 2026 with "Financial analyst": "Senior Financial Analyst" on BAE's own board, Hill area, daily record Dec 4. No program control analyst posting found |
| **Leidos** | Network engineer, SATCOM network engineer, SATCOM IP network support specialist | high: Hill postings ([network engineer](https://careers.gijobs.com/job/technology/network-engineer/5658809/network-engineer), [SATCOM IP support](https://www.clearancejobs.com/jobs/8472952/satcom-ip-network-support-specialist)) |
| | Network operations center (NOC) technician, cybersecurity analyst | high (Dec 19, 2026): MDA NOC Technician III and IV, Unified Capabilities NOC Technician 2, and Cyber Threat Intelligence & SOAR Automation Analyst, Leidos's own board, Hill area, daily record Dec 4–17 |
| **SAIC** | Systems engineer, principal systems engineer, reliability and maintainability engineer, nuclear surety engineer, communications systems engineer, modeling/simulation/analysis engineer, software systems engineer, systems engineering manager | high: Hill Sentinel postings ([principal SE](https://www.clearancejobs.com/jobs/8734721/principal-systems-engineer), [nuclear surety](https://www.clearancejobs.com/jobs/8977028/nuclear-surety-engineer), [SE manager](https://www.clearancejobs.com/jobs/9134602/systems-engineer-manager)) |
| **RTX (Pratt & Whitney)** | F135 field service engineer | high (Dec 19, 2026): "F135 Field Service Engineer – Hill AFB, UT (Onsite)", career.com copy of the posting, posted May 2026, closed Jul 11, 2026 |
| | Field service representative, engine maintenance technician | removed Dec 19, 2026: no posting found |
| **L3Harris (Aerojet Rocketdyne)** | Rocket engine sustainment engineer, field service engineer, systems engineer | replaced Dec 19, 2026 with "Project engineer": "Senior Associate, Project Engineering", Hill AFB (on-site in Clearfield), Aerojet Rocketdyne segment, post-boost vehicle, L3Harris's own board (job 29495, undated). The other three removed. Keep or drop the whole entry (REVIEW.md) is still your call |
| **KIHOMAC** | Composite technician, aerospace coater, sheet metal technician | high: Layton postings ([composite](https://www.clearancejobs.com/jobs/9027567/craftsman-composite-technician), [aerospace coater](https://diversity.usnlx.com/layton-ut/aerospace-coater-2nd-3rd-shift/32931936ED6747B293FB28CA7B45727D/job), [sheet metal](https://clearancejobs.com/jobs/8193565/master-craftsman-sheet-metal-technician)) |
| | Aircraft structural repair technician | removed Dec 19, 2026: KIHOMAC posts "Master Craftsman Sheet Metal Technician", already listed as sheet metal technician |
| | Machinist, structures engineer, logistics specialist, quality inspector | high (Dec 19, 2026) for machinist and quality inspector: Journeyman, Craftsman and Master Craftsman Machinist Technician, Craftsman Quality Inspector Technician, KIHOMAC's own board, daily record Dec 4. Structures engineer renamed "Mechanical engineer" (Senior Mechanical Engineer, Dec 14). Logistics specialist removed |
| **ES3** | Aircraft wing shop technician, sheet metal mechanic (aircraft), F-16 structural repair specialist, aerospace engineer (MRO), aircraft technical support manager | high: Clearfield postings ([wing shop](https://www.career.com/job/es3/aircraft-wing-shop-technician/j202510030810493305667), [structural repair SME](https://career.com/job/es3/subject-matter-expert-f-16-structural-repair/j202502171141406814125), [sheet metal](https://ability.usnlx.com/clearfield-ut/aircraft-sheetmetal-mechanic/797ECDB9FE744C0EBCE12D14186DC72C/job)) |
| | Machine shop technician, materials coordinator, project engineer, network, systems and cybersecurity administrator | high: open on [ES3's own jobs page](https://www.es3inc.com/employment/opportunities/) in December 2026 |
| | Software developer | high (Dec 19, 2026): "Java Web Developer", own board, daily record Dec 4 |
| | Database developer (Oracle) | removed Dec 19, 2026: no posting found |
| **CACI** | Test systems hardware/software engineer, test and evaluation engineer, electronics technician, software engineer | all four removed Dec 19, 2026: no CACI posting names that work at Hill. Replaced with "Operational language analyst" (Operational, Spanish and Chinese Operational Language Analyst, CACI's own board, Hill area, daily record Dec 4). CACI's description still says test equipment: check it |
| **Amentum** | Warehouse specialist, shipper/packer, warehouse team lead | high: Hill postings ([warehouse lead](https://my.recruitmilitary.com/job/43576690/Warehouse-Specialist-2nd-Shift-Amentum-Hill-Air-Force-Base-UT), [shipper/packer](https://amentum.dejobs.org/hill-afb-ut/shipperpacker-pppm-1st-shift/3304DBCE7F3843E0BA006F7F74D06739/job)) |
| | Forklift operator, material handler | removed Dec 19, 2026: no Hill posting found (warehouse specialist and warehouse team lead stay) |
| **STS Systems Defense** | Systems engineer (F-16 design and interface) | high ([posting](https://www.dice.com/job-detail/330d4149-89a0-4ea0-963e-fddf1677b4b4)) |
| | Engineering technician (F-16 avionics), avionics technician | removed Dec 19, 2026: these are STS Systems Support's postings (Dayforce posting 27568), not STS Systems Defense's |
| | Electrical engineer | removed Dec 19, 2026: STS Systems Defense's own board lists no electrical engineer at Hill |
| **E.L. Blake** | Mission planning subject matter expert, MPC team lead, help desk specialist, information assurance manager, configuration manager, technical publications specialist, software security analyst | high: Hill postings ([Tech Ops Lead/SME](https://www.career.com/job/e-l-blake-inc/technical-operations-lead-sme/j202605300815143199473), [Help Desk](https://www.careerbuilder.com/job-details/help-desk-specialist-hill-air-force-base-ut--17d7456d-5590-47f1-ab7a-94a0d1d8c418), [MPC team lead](https://career.com/job/e-l-blake-corp/mpc-team-lead/j202502171354423588656)) |
| **GDIT** (weekly scan, 2026-12-07) | Systems administrator (F-35) | high: GDIT's own board, "Hill AFB, Utah (Onsite Workplace)", open 2026-12-07 ([posting](https://www.gdit.com/careers/job/316d87c05/f-35-systems-administrator-active-secret-clearance/)) |
| | Activity security representative, program security representative, COMSEC manager, COMSEC logistics analyst, information systems security manager (ISSM), information system security engineer (ISSE), asset manager | high for the Hill area (Dec 19, 2026): GDIT's own Ogden postings (ISSM II, COMSEC Manager I) still load; they say Ogden, not Hill AFB by name, and the site counts Ogden as Hill area |
| **DCS Corporation** (scan, 2026-12-12) | Electrical engineer, test engineer, general/interdisciplinary engineer | high: DCS's own Taleo board, all "at Hill AFB in Ogden Utah" for AFLCMC/C3BM, posted Nov 10–24, 2026 ([Electrical Engineer, Senior](https://phh.tbe.taleo.net/phh04/ats/careers/requisition.jsp?org=DCSCORP2&cws=37&rid=8667), [Test Engineer, Principal](https://phh.tbe.taleo.net/phh04/ats/careers/requisition.jsp?org=DCSCORP2&cws=37&rid=8675), [General/Interdisciplinary Engineer, Senior](https://phh.tbe.taleo.net/phh04/ats/careers/requisition.jsp?org=DCSCORP2&cws=37&rid=8717)) |
| **NexOne** (scan, 2026-12-16) | Aircraft equipment specialist, AI specialist, contract program manager | high: NexOne's own board, open 2026-12-16 ([Aircraft Equipment Specialist](https://nexone.applicantpro.com/jobs/4180290), Hill AFB; [Contract Program Manager](https://nexone.applicantpro.com/jobs/4305507), Hill AFB; [AI Specialist](https://nexone.applicantpro.com/jobs/4282310), Clearfield) |
| **TAC Integrated Solutions** (scan, 2026-12-21) | Activity security representative | high: own CATS board, "Activity Security Representative II", "Location: Hill AFB, Utah", Apply Now live 2026-12-21 ([posting](https://tac.catsone.com/careers/127432/jobs/16789140-Activity-Security-Representative-II)) |
| **RedTrace Technologies** (backlog check, 2026-12-24) | Activity security representative | high: own JazzHR board, "Activity Security Representative I (ASR I)", "Location: Hill AFB, UT", read live in the built-in browser 2026-12-24 ([posting](https://redtracetechnologiesinc.applytojob.com/apply/QHUavuCdBM/Activity-Security-Representative-I-ASR-I-Interim-Secret-Or-Higher)) |
| **Solidus Technical Solutions** (backlog check, 2026-12-24) | System safety engineer | high: own SmartSearch board, "System Safety Engineer - Secret Clearance", "Hill Air Force Base, UT", posted 12/17/2026, read live in the built-in browser 2026-12-24 ([posting](https://solidus.smartsearch.jobs/jobdetails.asp?jo_num=5413&apply=yes&)) |
| **Strategic Technology Institute (STi)** (backlog check, 2026-12-24) | Aircraft mechanic II (landing gear and components), maintenance machinist, material expediter, site supervisor | high: own jobs page sti-inc.com/jobs lists "Site Supervisor – Aircraft Component Depot Support", "Aircraft Mechanic II – Depot Landing Gear and Aircraft Components", "Maintenance Machinist – Aircraft Component Depot" and "Material Expediter – Aircraft Component Depot", each "Hill AFB area, UT · Full-time · Active contract", read live 2026-12-24 ([jobs page](https://www.sti-inc.com/jobs/)) |
| **ManTech** (backlog check, 2026-12-24) | Government SAP security officer | high: own careers site, Req R72877, "UT-Hill AFB", posted 12/23/2026, TS/SCI, onsite; no "contingent on award" wording, read live 2026-12-24 ([posting](https://careers.mantech.com/en_US/careers/JobDetail/Government-SAP-Security-Officer/67735)) |
| **Textron Systems** (backlog check, 2026-12-24) | Systems, mechanical, electrical, firmware systems, components and tooling engineers; structural analyst; mechanical designer | high: own careers site careers.textron.com, Utah search shows 13 jobs, at least 10 at "Hill Afb, UT": Components Engineer II/III, Sr Mechanical Designer, Tooling/Mechanical Engineer III, Firmware Systems Engineer II/III, Electrical Systems Engineer II/III, Mechanical Engineer II/III and IV, Systems Engineer II/III, Structural Analyst II/III, Electrical Engineer III. Posting read: "Recruiting Company: Textron Systems", "Weapon Systems business area", Reqid 345594 ([posting](https://careers.textron.com/hill-afb-ut/systems-engineer-iiiii/CAC9231606804F56951C20CCCAE01385/job/)) |
| **Hurricane Consulting (HCI)** (desktop list, 2026-12-25) | Heavy equipment mechanic, general maintenance worker | high: own ADP Workforce Now board, linked from hc-inc.net/Careers, lists "Heavy Equipment Mechanic" (Hill AFB, UT, US, Requisition ID 2120, posted 18 days before Dec 25, no contingent-on-award wording) and "General Maintenance Worker (Mechanical)" (Hill AFB, UT, US), read live in the built-in browser 2026-12-25 ([posting](https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=59be4246-95fc-4a49-ad8f-e7dcec2cf4a6&ccId=19000101_000001&lang=en_US&jobId=698578)) |
| **Sentar** (desktop list, 2026-12-25) | Software engineer, systems engineer, technical expert | high: own ClearCompany board filtered to "Roy, UT" lists Technical Expert, Software Engineer and Systems Engineer; the Software Engineer posting supports the GBSD/Sentinel program, no contingent-on-award wording, read live 2026-12-25 ([Roy jobs](https://apply.clearcompany.com/sentar?noheader=False&location=ROY%7CUT%7CUS), [posting](https://apply.clearcompany.com/sentar?noheader=False&jobId=ba7cfefe-3f05-bf18-45c5-ad0de0369728)). ⚑ The Technical Expert posting says Roy, UT but also "program out of Huntsville, AL"; the Software Engineer posting's body says "Roy, AL" (typo) under a "Roy, UT" location |
| **Auria** (ClearanceJobs lead, 2027-01-01) | Software engineer, systems engineer | high: own Paycor board (the frame on [auria.space/careers](https://www.auria.space/careers/), seen in the built-in browser 2027-01-01) lists "Jr-Mid Software Engineer - Sentinel" and "Mid-Senior Systems Engineer - Sentinel", both Ogden, UT |
| **Blue Rose Consulting Group** (ClearanceJobs lead, 2027-01-01) | Maintenance business architect (Oracle EBS), depot financial management business architect | high: own Rippling board, "MX Business Architect (Ogden, UT)" ([posting](https://ats.rippling.com/blue-rose/jobs/a2c2970c-ca6b-4fdc-b07f-ff964ae454e1)) and "Depot FM Business Architect SME (Ogden, UT)" ([posting](https://ats.rippling.com/blue-rose/jobs/1fa3f587-ebda-4d4c-9c75-d7045751f98b)), read 2027-01-01. Neither names Hill; Rob approved Jan 1 |
| **LightGrid** (ClearanceJobs lead, 2027-01-01) | Network operations center (NOC) technician | high: own Paylocity board, "MDA NOC Technician", Ogden, Utah, published 2026-12-02 ([posting](https://recruiting.paylocity.com/Recruiting/Jobs/Details/4704157)), read 2027-01-01 |
| **LightGrid** | SATCOM IP network specialist | medium: ClearanceJobs listing "SATCOM IP Network Specialist", Ogden, UT (read 2027-01-01); not on its own board that day |
| **PGTEK** (ClearanceJobs lead, 2027-01-01) | ServiceNow administrator, private cloud automation engineer | high: own Workable board, "Senior ServiceNow Administrator" ([7D21F2CCEA](https://apply.workable.com/pgtek/j/7D21F2CCEA/)) and "Private Cloud Automation Engineer" ([30F1165D89](https://apply.workable.com/pgtek/j/30F1165D89/)), location Ogden, read 2027-01-01. Both also list other sites; neither names Hill; Rob approved Jan 1 |
| **PGTEK** | Cloud services engineer | medium: ClearanceJobs listing "Cloud Services Engineer - VMware NSX-T experience", Ogden, UT plus 3 other sites (read 2027-01-01); on its own board the same job shows Mechanicsburg, PA |
| **Ladgov** (scan, 2026-12-21) | Chapel worship leader (Protestant) | high: own JazzHR board, "Protestant Worship Musician / Worship Leader", part time, "lead worship services at Hill Air Force Base Chapel", read 2026-12-21 ([posting](https://httpsladgovcomjobopenings.applytojob.com/apply/jobs/details/1mdgOSOyGI)) |
| | Chapel musician (Protestant), chapel music director (Protestant) | high: "Protestant Musician" and "Protestant Music Director", both Hill AFB, UT, in the same board's job list read 2026-12-21; their detail pages couldn't be opened |
| **Booz Allen Hamilton** (scan, 2026-12-21) | Cryptography engineer and analyst, network infrastructure engineer, network engineer | high (Dec 24, 2026): Booz Allen's own Workday board, which the build reads every day, listed Cryptography Engineer & Analyst, Network Engineer and Network Infrastructure Engineer at Hill in the daily hiring record (Dec 2026). First seen as: Booz Allen postings at "Hill AFB, UT (On-site)" on the [ClearanceJobs Hill AFB list](https://api.clearancejobs.com/jobs/hill-afb-ut), read live 2026-12-21 (posted 3–5 days earlier). Not yet matched on Booz Allen's own board |
| **Astrion** (scan, 2026-12-21) | Information system security officer (ISSO), security assistant | ⚑ medium, not confirmed (Dec 24, 2026): Rob opened Astrion's own board (careers.astrion.us) and it showed no jobs. Astrion's careers page (astrion.us/careers) explains why: its application system is "temporarily unavailable due to a nationwide iCIMS outage", and the live listing couldn't load. ClearanceJobs' Hill list still showed the ISSO and security assistant postings that day. Keep both roles; recheck Astrion's own board once iCIMS is back, and drop them if the board then shows no Hill jobs. First seen as: two "Journeyman Information System Security Officer" and a "Principal Security Assistant" at Hill AFB on the [ClearanceJobs Hill AFB list](https://api.clearancejobs.com/jobs/hill-afb-ut), read live 2026-12-21; the security assistant posting supports "the Aerospace Dominance Enabler Division (AFLCMC/ESDI) at Hill AFB" ([copy](https://api.clearancejobs.com/jobs/8988834/principal-security-assistant)) |
| **Lockheed Martin** (scan, 2026-12-21) | Security representative | high (Dec 24, 2026): Lockheed's own board, read by the build every day, listed "Security Rep Stf - E4" at Hill in the daily hiring record (Dec 2026). First seen as: "Security Rep Stf - E4", Hill AFB, on-site, on the [ClearanceJobs Hill AFB list](https://api.clearancejobs.com/jobs/hill-afb-ut), read live 2026-12-21 |
| **GMRE** (scan, 2026-12-21) | Project management support specialist | high (Dec 24, 2026): GMRE's own Paylocity board lists "Project Management Support Specialist", TMAS 3 – AEDC, Hill AFB, posted 12/14/2026. Rob signed off. First seen as: Hill AFB, on-site, on the [ClearanceJobs Hill AFB list](https://api.clearancejobs.com/jobs/hill-afb-ut), read live 2026-12-21 |
| **Dark Wolf Solutions** (scan, 2026-12-16) | Security control assessor representative, penetration tester | high: own board, open 2026-12-16; the postings say "on Hill Air Force Base" ([SCAR](https://job-boards.greenhouse.io/darkwolfsolutions/jobs/8034445003), [Penetration Tester](https://job-boards.greenhouse.io/darkwolfsolutions/jobs/8196083003)) |
| | Cloud systems engineer, cloud operations support specialist, help desk technician, DevSecOps engineer, test planner and manager | high (Dec 19, 2026): own board, Ogden openings Dec 16 and Dec 19; the postings say Ogden, which the site counts as Hill area |
| | Senior systems test engineer (cloud) | removed Dec 19, 2026: taken off the board |
| **M.C. Dean** (scan, 2026-12-16) | Electrical critical facility technician, mechanical (HVAC) critical facility technician | high (Dec 19, 2026): own board, five Ogden openings Dec 16; ClearanceJobs shows the same Dec 19. The postings say Ogden, not Hill |
| | Facilities engineering manager | removed Dec 19, 2026: only an aggregator copy, which doesn't name Hill |
| **Peerless Technologies** (Rob's check, 2026-12-16) | Senior software engineer (F-22), avionics engineer (F-22) | high: own board, open 2026-12-16, both "located at Hill Air Force Base" ([software](https://epeerless.com/careers/?distance=25mi&jobId=b1d286c4-1c49-a3b1-e39b-cb2b2975a6ba), [avionics](https://epeerless.com/careers/?distance=25mi&jobId=bfcce47f-1431-0c93-1a37-093cf200a30a)) |
| | Senior safety manager (F-22), acquisition program manager (F-22) | senior safety manager high (Dec 19, 2026): jobg8 copy, Ogden, work at Hill AFB (its own board loads by script). Acquisition program manager removed: that posting is in Fairborn, Ohio |
| **Davidson Technologies** (2026-12-16) | Software systems engineer (MBSE), technical expert (software architect) | high: own board, open 2026-12-16, both "onsite in Roy" for Sentinel ([software systems](https://davidsontech.applicantpro.com/jobs/4262339), [architect](https://davidsontech.applicantpro.com/jobs/4277347)) |
| **The JAAW Group** (2026-12-16) | Cloud engineer, information system security officer (ISSO) | high: own board, open 2026-12-16, both at Hill Air Force Base ([cloud](https://thejaawgroup.bamboohr.com/careers/182), [ISSO](https://thejaawgroup.bamboohr.com/careers/170)) |
| **MTSI** (2026-12-16) | System architecture engineer, senior test operations engineer | high: own board, open 2026-12-16, listed for Ogden and Hill AFB ([Ogden search](https://talent.mtsi-va.com/careers?location=Ogden%2C%20UT%2C%20United%20States&domain=mtsi-va.com)) |
| **Boeing** (scan, 2026-12-14) | Electrical/battery engineer | high: Boeing's own board, Hill AFB and Layton, onsite, posted Dec 8, 2026, open until Dec 22 (Minuteman guidance battery, GuSSC) ([posting](https://jobs.boeing.com/job/hill-air-force-base/electrical-battery-engineer-associate-mid-level-or-lead/185/101280474368)) |
| | Customer support service specialist | high (Dec 19, 2026): Boeing's own board, Hill area, daily record Dec 9 |
| **Boeing** (Rob's LinkedIn email, 2026-12-25) | Retrofit and repair technical specialist (F-22); radiation safety officer (radiation effects engineer); quality manager | high: all three on Boeing's own board, read live 2026-12-25: [Retrofit & Repair Tech Spec](https://jobs.boeing.com/job/hill-air-force-base/retrofit-and-repair-tech-spec-retrofit-and-repair/185/104940320384) (Hill Air Force Base, JR2026530151, posted Dec 22, 2026; F-22 Retrofit Team, mod-site support at Ogden Air Logistics Center); [Radiation Effects Engineer, Mid-Career or Senior Level](https://jobs.boeing.com/job/ogden/radiation-effects-engineer-mid-career-or-senior-level/185/103226594480) (Ogden, JR2026529588, posted Nov 12, 2026; Radiation Safety Officer at Little Mountain Test Facility); [Quality Multi-Family Manager](https://jobs.boeing.com/job/layton/quality-multi-family-manager/185/104746185232) (Layton, JR2026526822, posted Dec 18, 2026; first-line quality manager for the Strategic Defense Systems team, with oversight for Ogden and Hill AFB). Lead: LinkedIn job email Rob forwarded. |
| **Lockheed Martin** (scan, 2026-12-14) | Quality assurance inspector (F-35) | high: Hill AFB on-site, supporting the OO-ALC depot ([posting](https://clearancejobs.com/jobs/8224858/quality-assurance-inspector-f-35-level-4)); "Quality Assurance Inspector - Level 4" also on ClearanceJobs' Hill AFB list Dec 14 |
| | Cyber security analyst | high: Lockheed's own board, Hill AFB, posted Apr 27, 2026 ([posting](https://www.lockheedmartinjobs.com/job/hill-air-force-base/cyber-security-analyst-senior-level-3/694/94463156544)) |
| | Electronics engineer | high (Dec 19, 2026): LM's own board, daily record Dec 9 |
| **Booz Allen Hamilton** (scan, 2026-12-14) | ICBM requirements and integration manager | high (Dec 19, 2026): Booz Allen's own board, daily record Dec 4 |
| **Northrop Grumman** (scan, 2026-12-14) | Field engineer | high (Dec 19, 2026): "Principal Field Engineer (Hill AFB)", Northrop's own board, daily record Dec 4 |
| **The Aerospace Corporation** (scan, 2026-12-14) | Sentinel ICBM project leader | high (Dec 19, 2026): Aerospace Corporation's own board, daily record Dec 4 |
| **Astrion** (scan, 2026-12-14) | Test engineer | removed Dec 19, 2026: the Hill "Principal Test Engineer" on ClearanceJobs is McBride Consulting's, not Astrion's |

## What the five example searches return now

These results are from the build on 2026-11-08, with live titles. `node --test` prints the researched-roles-only version every run.

- **painter / coater / LO** (same 5):
  - Air Force civilian jobs at Hill (Aircraft painter)
  - KIHOMAC (Aerospace coater)
  - Lockheed Martin (LO coatings technician, confirmed Dec 19)
  - ~~419th Fighter Wing (Low observable (LO) technician)~~ removed Dec 19
  - Northrop Grumman (open job "Manufacturing Technician - Coatings 2/3", Clearfield)
- **networking** (7):
  - Air Force civilian jobs at Hill and DLA (IT specialist (network/infosec))
  - Leidos (Network engineer)
  - Lockheed Martin (IT systems administrator, confirmed Dec 19)
  - BAE Systems (open job "Cybersecurity Analyst (ISSO)")
  - ES3 (open job "Network, Systems & Cybersecurity Administrator")
  - Northrop Grumman (open job "Sr Principal Cyber Architect")
- **admin** (8):
  - 75th FSS (Office automation clerk)
  - 75th Medical Group (Medical support assistant (office automation))
  - 419th (Administrative support assistant)
  - Air Force civilian jobs at Hill (Administrative support specialist)
  - DeCA (Secretary)
  - BAE Systems (open job "Office Manager / Business Ops Analyst")
  - Northrop Grumman (open job "Sentinel Administrative Assistant 4")
  - Lockheed Martin (open job "… Database Admin Lvl 3"; this matches the word "Admin" literally, but it's an IT job)

## Live contractor titles (build of 2026-11-08)

| Employer | Titles near Hill | Notes |
|---|---|---|
| Northrop Grumman | 529 | Mostly Clearfield (aerostructures/composites) plus Roy (Sentinel) |
| BAE Systems | 46 | Hill AFB |
| KIHOMAC | 21 | Layton |
| Lockheed Martin | 16 | Hill AFB and Clearfield |
| Leidos | 9 | Sunset and Ogden |
| ES3 | 7 | Layton and Clearfield |
| E.L. Blake | 6 | Hill AFB |
| CACI | 2 | Language analysts listing Hill AFB as one location |
| Boeing | 1 | Its search pages are blocked by robots.txt; only its sitemap can be read, and it lists few jobs |
| Systems Implementers | 1 | Clearfield |
| L3Harris | 0 | Its Utah jobs are all in Salt Lake City, which is outside "Northern Utah" |
| SAIC, RTX | not read | The sites refuse automated requests |
| Amentum, STS, Exchange | not read | No usable location filter or public feed (see `data/job-sources.json`) |

## Added December 2026 (employer pages)

| Employer | Roles | Evidence |
|---|---|---|
| **DISA** | IT cybersecurity specialist (data management), IT cybersecurity specialist (systems analysis), IT specialist (network), IT project manager, management analyst | high: DISA titles listing Ogden/Hill in USAJOBS or our own daily record ([data management](https://www.usajobs.gov/job/896577900), [network](https://www.usajobs.gov/job/896563700)) |
| **DLA** | Transportation assistant | high: [USAJOBS 895365900](https://www.usajobs.gov/job/895365900), DLA Distribution Ogden |
| **75th Medical Group** | Industrial hygienist, social worker (mental health) | high: [895193500](https://www.usajobs.gov/job/895193500), [895226100](https://www.usajobs.gov/job/895226100) |
