# Get Trained (`/get-trained/`): review sheet

Checked 2026-11-18 against each school's or program's own page. **On the page now (29):** see `data/training.json`.

Costs and lengths are copied from the official page as published. Tech colleges post new-year tuition around June, so re-check every figure each **July** and update `checked` and each `verified`.

**Not yet run:** the link checker (`node scripts/check-links.mjs`). This research was done from a sandbox that can't reach these sites directly, so run the "Link check" workflow by hand once this is merged.

## Fast certificates

| Listing | URL | What the page says (Nov 2026) |
|---|---|---|
| Davis Tech: Composites | https://www.davistech.edu/programs/composites | 25 credits, ~13 months at 15 hrs/wk, bi-weekly starts; adult est. $2,574 incl. tuition, fees, materials; ACMA Certified Composites Technician available |
| Davis Tech: Welding Technology | https://www.davistech.edu/programs/welding-technology | 24 credits, 12 months @ 15 hrs/wk; adult $2,774 est.; AWS Certified Welder |
| Davis Tech: Machining Technology | https://www.davistech.edu/programs/machining-technology | 25 credits, 10 months @ 15 hrs/wk; adult $2,558 est. |
| Davis Tech: Automation Technology | https://www.davistech.edu/programs/automation-technology/ | 30 credits, 15 months @ 15 hrs/wk; adult $3,432 est. |
| Davis Tech: Control Systems and Robotics | https://www.davistech.edu/programs/control-systems-and-robotics/ | 20 credits, 10 months @ 15 hrs/wk, monthly starts; adult $2,006 est. |
| Davis Tech: HVACR Technician | https://www.davistech.edu/programs/hvacr-technician/ | 21 credits, 12 months @ 15 hrs/wk; adult $2,733 est. |
| OTECH: Non-Destructive Inspection | https://www.otech.edu/program/non-destructive-inspection/ | $3,200 tuition, ~$780 materials, 32 credits; grads "qualified as a trainee" under ASNT SNT-TC-1A, CP189, NAS-410; five methods |
| OTECH: Composites | https://www.otech.edu/program/composites/ | $2,000 tuition, $190 materials, 20 credits |
| OTECH: Welding Technology | https://www.otech.edu/program/welding-technology/ | $2,700 tuition, $440 materials, 27 credits |
| OTECH: Machining Technology | https://www.otech.edu/program/machining-technology/ | $3,000 tuition, $1,590 materials, 30 credits |
| OTECH: CNC Machine Operator | https://www.otech.edu/program/cnc-machine-operator/ | $600 tuition, 6 credits. "Pre-requisite for the Machining Technology Program": https://www.otech.edu/high-school-students/program-guidelines-for-high-school/ |
| OTECH: Automation Technology | https://www.otech.edu/program/automation-technology/ | $3,000 tuition, 30 credits (materials not listed in what was read) |
| OTECH: Control Systems and Robotics | https://www.otech.edu/program/control-systems-and-robotics/ | $4,800 tuition, $370 materials, 48 credits |

"About 1 credit a week" full-time at OTECH: https://www.otech.edu/future-students/tuition/ (30 credits per 30-week academic year; $100 per credit, effective July 1, 2026).

## Apprenticeships

| Listing | URL | Evidence |
|---|---|---|
| Union electrician (Inside Wireman) | https://uteta.org/ | OTECH's union page names the Utah Electrical Training Alliance as the Electrical JATC partner, links uteta.org, and says to apply to the JATC first, then enroll at OTECH: https://www.otech.edu/union-apprenticeships/ Opened in the built-in browser 2026-12-24: uteta.org is the Utah Electrical Training Alliance, with Inside Wireman and Telecommunication apprenticeships ("Discover How to Apply"). Confirmed. |
| Union sheet metal (OTECH) | https://www.otech.edu/union-apprenticeships/ | Sheet Metal JATC with the Utah Sheet Metal Education and Training Trust; HVAC ductwork, architectural metal, welding, drafting; college credit possible |
| Utah Career Center (UA Local 140 + UMCA) | https://eastern.usu.edu/ucc/ | Plumbing, pipefitting, welding and HVAC/R; apply in person at 640 N Billy Mitchell Rd, SLC; $638 per course, 270 completion hours each |
| OTECH: Electrical Trades Preparation | https://www.otech.edu/program/electrical-trades-preparation/ | $800 tuition, $430 materials, 8 credits; "can be applied as credit toward state-required electrical apprenticeship schooling" |
| Davis Tech: Electrical Apprenticeship | https://www.davistech.edu/programs/electrical-apprenticeship/ | 24 credits, 48 months; adult $3,208 est.; Davis Tech "does not provide on-the-job training nor act as a sponsor"; Utah requires 576 classroom + 8,000 OJT hours |
| Davis Tech: Plumbing Apprenticeship | https://www.davistech.edu/programs/plumbing-apprenticeship/ | 24 credits, 48 months; adult $3,335 est.; same no-sponsor note; "satisfies the educational requirements to take the State Journeyman Plumber Exam" |
| OTECH: Electrical Apprenticeship | https://www.otech.edu/program/electrical-apprenticeship/ | $2,400 tuition, 24 credits; materials $1,340 per https://www.otech.edu/electrician-apprentice/ ; students must be employed with (or applying for) a DOPL apprentice license |
| OTECH: Plumbing Apprenticeship | https://www.otech.edu/program/plumbing-apprenticeship/ | $2,400 tuition, $900 materials, 24 credits; prepares for the state journey-level plumbing exam |
| Apprenticeship Utah: find openings | https://apprenticeship.utah.gov/future-apprentices/find-opportunities | Search openings with a jobs.utah.gov job seeker account, apply with the employer; pre-apprenticeships (YouthBuild) |
| Isuzu Veterans Apprenticeship Program (IVAP), Kaysville | https://www.isuzuvets.com/ | Added 2027-01-01 at Rob's request (veteran Start page, "Still Serving or Getting Out"). Not a Hill employer: a local trade path for veterans. Opened in the built-in browser 2027-01-01. Program pages isuzuvets.com and /isuzu-ivap.html: for transitioning service members, veterans, Guard and Reserve; "U.S. Department of Labor, and GI Bill®-approved apprenticeship"; jobs are with independently owned Isuzu dealerships. /dealerships.html: veterans "complete a GI Bill®-approved apprenticeship to become certified Isuzu Service Technicians". Kaysville posting on the program's own Workable board (open, published 2026-07-09): https://apply.workable.com/isuzu-veterans-apprenticeship-program/j/18E6A0E71D/ "Diesel Technician Apprentice (Military Veterans)", Young Isuzu Trucks of Kaysville, full-time; lists aircraft and generator maintenance among accepted experience; "Eligible Veterans may apply for and receive GI Bill® benefits during the apprenticeship"; wages set by the dealership (none published, so no cost or pay shown). Length not published. |

## Aircraft mechanic (A&P) schools

| Listing | URL | Evidence |
|---|---|---|
| SLCC Aviation Maintenance Technician | https://www.slcc.edu/satts/programs/aviation-maintenance.aspx | "Our AMT program is FAA approved"; AAS; at the SLC airport. Length and cost not stated on the page. |
| USU Aviation Technology: Maintenance Management | https://www.usu.edu/degrees-majors/aviation-technology-maintenance-management_bs | Follows FAA Part 147, prepares students to test for A&P; Post-9/11 GI Bill at 100% "can cover 100% of the cost". **Logan exception (Rob, Dec 16, 2026):** the site leaves Logan out, but this card stays because it is one of Utah's only two A&P schools; the card's note says so. Source for "only two": SLCC's own program page, "Our program is one of only two Aviation Maintenance schools in the State of Utah" (https://www.slcc.edu/satts/programs/aviation-maintenance.aspx). Watch (with the UTI row): drop "only two" from the note if UTI Salt Lake City's A&P program gets FAA approval (see the UTI row). Dec 20: old qanr.usu.edu page now redirects to the degree page above, which says students complete all courses required for the FAA A&P licenses and can test for them; it doesn't mention Part 147 or the GI Bill, so the card no longer does. |
| SUU Aircraft Maintenance Technician | https://www.suu.edu/aviation/maintenance/ | ~18 months, five semesters; associate degree; eligible for A&P |
| UTI Salt Lake City | https://www.uti.edu/aviation | "Program coming to UTI Salt Lake City pending FAA approval": https://www.uti.edu/programs/aviation/airframe-powerplant/career-outlook Watch (the quarterly Get Trained refresh checks it): drop the "pending" note once approved. Not an unverified claim: the card says "pending", as UTI's page does. |

## Paying for training

| Listing | URL | Evidence |
|---|---|---|
| DWS training funds (WIOA) | https://jobs.utah.gov/jobseeker/career/index.html | Career and Education Assistance: career counseling and funding for GED, licensing and certification, apprenticeship and college; apply via "How to Apply" or at a DWS office. Moved here 2026-11-30 (old customereducation/services/other/training page now errors) |
| Davis Tech Pell-eligible programs | https://www.davistech.edu/pell-eligible/ | Automation, Composites, Control Systems and Robotics, Machining, Welding, HVACR listed |
| Free tuition for high school students | https://www.davistech.edu/high-school/schedules/ | Davis Tech: tuition free for high school students, fees and materials apply (each program page); 16+ and a junior: https://www.davistech.edu/media/0jyh01qe/a-b-day-hs-sheet.pdf . OTECH: "High schoolers attend OTECH tuition free": https://otech.edu/how-it-works |

## "Hill jobs" search links
A card links to the homepage search only when the term finds employers by their researched roles (the build fails otherwise): composite (4 employers), NDI (2), machinist (2), electronics (4), aircraft mechanic (2). Welding, HVAC, electrician and plumber find no Hill employer roles yet, so those cards have no link.

## Maybe (your call)
- **IEC of Utah** (merit-shop electrical apprenticeship) and **ABC Utah**: their official Utah pages couldn't be confirmed from here. IEC Education of Utah appears in DOPL exam reports; add once you've opened the chapter site.
- **WECA** registered electrical apprenticeship with a training facility in Woods Cross (Davis County), per a 2023 jobs.utah.gov post. Current page not checked.
- **Hill Aerospace Museum aircraft restoration course** (Utah Military Academy students, SLCC concurrent enrollment): only open to that school's students.
- **SMART Local 312** (smart-union.org): a national recruiting form with no local contact; the OTECH union page is the clearer way in.

## Skipped
- Bridgerland, Mountainland and other tech colleges: outside Davis/Weber commuting range for most Hill job seekers.
- OO-ALC skilled-trades Direct Hire Authority: hiring, not training; the hiring guide already covers Direct Hire.

## IT and cybersecurity (added 2026-12-05)

New section `it-cyber` on /get-trained/, plus Air Force COOL under funding. Every figure was read on the school's or agency's own page on 2026-12-05.

| Listing | Figures and what the page said | Confidence |
|---|---|---|
| DoD 8140 qualification matrices ([cyberworkforce.mil](https://www.cyberworkforce.mil/DoD-8140/8140-Dashboard/), moved from public.cyber.mil Dec 2026) | Matrices for IT, Cybersecurity and Cyber Enabler work roles, under DoDM 8140.03 (Feb 15, 2023). Each option is mapped to a work role and proficiency level; "consult with a representative from their organization" before enrolling. Who it covers, from the Cyber Exchange FAQ ([public.cyber.mil/?p=53701](https://www.cyberworkforce.mil/DoD-8140/)): "DoD 8140 supports military service member, DoD civilians, and contractor employees performing cyber work". | high |
| Davis Tech: Information Technology ([page](https://www.davistech.edu/information-technology)) | 20 credit hours; 10 months at 15 hrs/wk; adult cost $2,723 incl. tuition, fees and course materials. Certifications listed: CompTIA A+ Essentials and Practical, Network+, Tech+, AZ-900, LPI Linux Essentials. | high |
| Davis Tech: Networking and Cybersecurity ([page](https://www.davistech.edu/cybersecurity)) | 30 credit hours; 15 months at 15 hrs/wk; adult cost $4,285 incl. tuition, fees and course materials. Certifications listed include CompTIA Security+, Network+, CySA+, Cisco CCNA, AWS Cloud Practitioner, AZ-900. Students "are encouraged to complete the Information Technology program prior to enrolling". Hybrid options. | high |
| OTECH: Networking and Cybersecurity ([page](https://www.otech.edu/program/networking-and-cybersecurity/)) | 30 credits (24 core, 6 elective); tuition $3,000; materials subtotal $1,220 in the table (the overview says $1,230), so the card says "about $1,200". Materials include CompTIA A+ Core 1/2, Network+, Security+, CySA+, Linux+. Rolling starts (next Jan 11, 2027). Note: no program length or fees total on the page, so length is left out. | medium-high |
| Weber State: Cybersecurity and Network Management ([page](https://www.weber.edu/cyber)) | AAS, BS (ABET Computing Accreditation Commission), minor and certificates of proficiency; "a mix of online and in-person classes at the Davis campus in Layton, Utah." Cost varies by credit load, so it's left out. Note: the page doesn't mention Security+, so the card doesn't either. | high |
| Air Force COOL ([myairforcebenefits.us.af.mil](https://myairforcebenefits.us.af.mil/Benefit-Library/Federal-Benefits/Air-Force-Credentialing-Opportunities-On-Line-%28AF-COOL%29?serv=22)) | "The AF will pay for the exam(s), books (NTE $500), administrative/application fees, and recertification fees"; one credential at a time; "Funding will not exceed a maximum of $4,500 per lifetime per Air and Space professional"; enlisted Air Force and Space Force; 5-skill level in primary AFSC; supervisor approval; completed while on active duty. | high |

**Left out:** SLCC / Salt Lake Tech programs (Salt Lake County); national online bootcamps; whether a specific certification satisfies a specific Hill job (it depends on the job's work role and level, so the page sends readers to the matrix and the employer).

## For high school students (added 2026-12-12)

Section `high-school` on /get-trained/, outside both paths, before Paying for training. Only programs that take students still in high school. Every card says "high school only" in its name and starts its note with "High school students".

| Listing | Figures and what the page said | Confidence |
|---|---|---|
| Davis Catalyst Center: Cybersecurity (high school only) ([page](https://catalyst.davis.k12.ut.us/o/cace/page/cybersecurity)) | Davis School District career center in Kaysville (1265 Sportsplex Dr.). The course page: computer maintenance, networking, security awareness; students do security audits for local small businesses; ethical hacking with Kali Linux; "The course content is based on and can lead to the CompTIA Security+ certification." Optional Weber State Cybersecurity Essentials Certificate of Proficiency (17 credit hours). Prerequisite: Computer Programming 1 or Computer Science Principles. [Apply Now page](https://catalyst.davis.k12.ut.us/o/cace/page/apply-now): DSD high school students; spring 2027 applications opened Oct 1, 2026. Length and fees not stated, so those fields are blank. | high: the district's own pages. Rob (Dec 12): list it in its own section, clearly marked for high school students |

## Engineering and computer science degrees (added 2026-12-05)

New section `degrees` on /get-trained/ (after IT and cybersecurity), plus the SMART scholarship under funding. Pages read 2026-12-05.

| Listing | What the page said | Confidence |
|---|---|---|
| OPM: federal engineer jobs (0800) ([standard PDF](https://www.opm.gov/policy-data-oversight/classification-qualifications/general-schedule-qualification-standards/0800/files/all-professional-engineering-positions-0800.pdf)) | Basic requirement: a degree that will "(1) lead to a bachelor's degree in a school of engineering with at least one program accredited by ABET; or (2) include differential and integral calculus and courses (more advanced than first-year physics and chemistry) in five of the seven areas of engineering science or physics" (paraphrased on the card as "the calculus and engineering courses OPM lists"). Card links to this PDF directly: it covers every engineering series (0801 General, 0830 Mechanical, 0855 Electronics and others), and the 0801 web page only points to it. | high |
| OPM: computer scientist jobs (1550) ([page](https://www.opm.gov/policy-data-oversight/classification-qualifications/general-schedule-qualification-standards/1500/computer-science-series-1550/)) | "Bachelor's degree in computer science or bachelor's degree with 30 semester hours in a combination of mathematics, statistics, and computer science. At least 15 of the 30 semester hours must have included any combination of statistics and mathematics that included differential and integral calculus." | high |
| Weber State engineering ([EAST](https://www.weber.edu/east), [ECE](https://www.weber.edu/ece/ece_at_weber_state.html), [ME](https://www.weber.edu/me/mechanical-engineering.html)) | EAST: "Our engineering and School of Computing bachelor's programs are ABET-accredited"; ECE (BS EE, BS CE, BS Biomedical, MS EE, MS CE): "Both the electrical engineering and computer engineering B.S. degrees are accredited by ABET-EAC"; ME BS accredited by EAC of ABET; Manufacturing & Systems Engineering AAS/BS/MS. Note: the ECE tuition table is for 2022–23, so no cost is shown. None of these pages mention the Davis campus, so the card says Ogden. | high |
| Weber State Computer Science ([page](https://www.weber.edu/cs)) | AAS, BS, MS CS, MS Data Science, certificates; "The Computer Science BS program is accredited by the Computing Accreditation Commission of ABET"; delivery "face-to-face (FTF), online, hybrid and FLEX". No software engineering emphasis listed. | high |
| ~~Utah State engineering~~ **Removed Dec 16, 2026 (Rob): Logan isn't local, and the A&P exception doesn't cover it.** Was: Utah State engineering ([degrees](https://engineering.usu.edu/explore-degrees/undergraduate/), [catalog](https://catalog.usu.edu/colleges/coe), [ME BS](https://www.usu.edu/degrees-majors/mechanical-engineering_bs)) | Undergraduate: computer engineering, computer science, electrical, mechanical (a "Mechanical Engineering with Aerospace Emphasis" four-year plan) and others; catalog: "The College offers 6 ABET-accredited undergraduate degrees"; ME BS accredited by EAC of ABET. Logan campus. Note: the degrees page doesn't say which six are ABET-accredited, so the card doesn't claim it per degree. | medium-high |
| SMART Scholarship-for-Service ([smartscholarship.org](https://www.smartscholarship.org/smart); evidence: [NRL](https://www.nrl.navy.mil/Careers/Students/SMART-Scholarship-Program/), [USU Today](https://www.usu.edu/today/story/usu-engineering-student-gets-smart-with-prestigious-75000-scholarship)) | NRL (navy.mil): "Scholarship recipients receive full tuition, annual stipends, internships, and guaranteed employment with the DoD after graduation. SMART is a one-for-one commitment; for every year of degree funding, the scholar commits to working for a year with the DoD as a civilian employee." USU Today: a USU SMART scholar's award included "a paid internship and post-graduation employment with Ogden Air Logistics, located on Hill Air Force Base." Dec 24, 2026: smartscholarship.org/smart/en read live in the built-in browser (full tuition, annual stipends, summer internships, guaranteed employment; Hill sponsoring facilities AFLCMC, AFNWC and AFSC). Stipend amounts stay off the site (money rule). | high (benefits), medium (Hill placement: one USU story, date not shown) |

**Left out:** University of Utah (Salt Lake County; add it if you want the full set of Utah ABET programs); Weber State engineering technology programs (OPM accepts engineering technology degrees only in some cases); tuition figures (per-credit and differential tuition make one number misleading).

## VA Veteran Readiness and Employment under funding (added 2026-12-05)

| Listing | What the page said | Confidence |
|---|---|---|
| VA VR&E, Chapter 31 ([program](https://www.va.gov/careers-employment/vocational-rehabilitation/), [eligibility](https://www.va.gov/careers-employment/vocational-rehabilitation/eligibility/)) | "You have a service-connected disability rating of at least 10% from VA"; services include "Post-secondary education and training at a college, vocational, technical, or business school" and "On-the-job training (OJT), apprenticeships, and non-paid work experiences", "Depending on your needs and goals". No cost shown (the card leaves cost blank, like the other funding cards). OTECH lists VR&E among the VA benefits it accepts ([otech.edu](https://www.otech.edu/future-students/veterans-program)). | high |
