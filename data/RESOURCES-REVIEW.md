# Resume help and events: review sheet

Researched 2026-11-08. **You approve every listing before launch.** The rules for listing:
- Free services are listed first, then paid local professionals.
- Every listing carries the same independence disclaimer.
- No paid or featured placement.

## Resume help (`data/resources.json`)

| Listing | Free/Paid | Confidence | Evidence and notes |
|---|---|---|---|
| Hill AFB Military & Family Readiness Center | Free | high | [Hill AFB article](https://www.hill.af.mil/News/Article-Display/Article/397845/employment-help-is-available-at-airman-and-family-readiness-center) on free resume reviews; [Military OneSource page](https://installations.militaryonesource.mil/military-installation/hill-afb/military-and-family-support-center/employment); Bldg 150, 801-777-4681. ⚑ The article is old (2011), and the center has since been renamed. Confirm the services are current. |
| Workforce Services – Clearfield Employment Center | Free | high | [Two-page federal resume workshop](https://lcecon.laytoncityutah.gov/?p=9183) held there; 1290 E 1450 S. Link changed 2026-12-06 to the center's own Workforce Services office page ([detailId=54](https://jobs.utah.gov/office-search/detail?detailId=54&serviceName=All)): address, hours 8–5, job search help, on-site hiring events, coaching, veterans help. The old link (North region workshops page) only says to check the events calendar. |
| Workforce Services – Ogden Employment Center | Free | high | 480 27th St. [DWS press release](https://jobs.utah.gov/department/press/2026/010526.html) mentions coaching, workshops, and resume and interview help. Link changed 2026-12-06 to the center's own office page ([detailId=68](https://jobs.utah.gov/office-search/detail?detailId=68&serviceName=All)), with the same services list. |
| Workforce Services Veteran & Military Employment | Free | high | [jobs.utah.gov/veteran](https://jobs.utah.gov/veteran/): free live online civilian-resume workshops for veterans, service members and spouses |
| Weber State Career Services | Free | high | [weber.edu/careerservices](https://www.weber.edu/careerservices); for students and alumni |
| Davis Tech Career Placement Services | Free | high | [Official page](https://www.davistech.edu/career-placement-services): appointments and walk-ins for resume and cover letter reviews |
| Ogden-Weber Tech Student Success Center | Free | high | [Official page](https://www.otech.edu/current-students/student-success-center/job-coach/): resume review, interview practice, job board |
| ~~Empire Resume~~ | Removed 2026-12-19 | n/a | Taken off the site. Its website now says it is under new ownership as of 2026 and no longer operates as a resume-writing service (articles and free tools only; the new owner isn't named), so the "Ogden-area resume writing service" listing was no longer true. Checked on [empireresume.com/about](https://www.empireresume.com/about/) Dec 19. |
| Notus Human Capital | Paid | ⚑ medium | BBB lists Farmington and Kaysville addresses, A+ rating, "resume services, career counseling". The [website](https://getnotus.com/) presents a career management and outplacement firm. Confirm they write resumes for individuals, not only for companies' outplacement. |

### Online resume builders (added 2026-11-27)

| Listing | Free/Paid | Confidence | Evidence and notes |
|---|---|---|---|
| USAJOBS Resume Builder | Free | high | [USAJOBS help: how to build a resume](https://usajobshelp.opm.gov/hc/en-us/articles/52879511643411-How-to-add-a-resume-to-your-profile): sign in, "Build resume", add each section. [Page-limit FAQ](https://usajobshelp.opm.gov/hc/en-us/articles/52879511643411-How-to-add-a-resume-to-your-profile): "Federal agencies only accept resumes up to two pages", and USAJOBS won't build or upload a longer one. [Military OneSource](https://militaryonesource.mil/education-employment/for-service-members/building-your-federal-resume) also points service members to it. |
| Utah Workforce Services Resume Builder | Free | high | [jobs.utah.gov Job Search Tools](https://jobs.utah.gov/jobseeker/js.html) lists "Resume Builder" (sign-in) plus a resume outline, critique form and examples (PDFs). [mydoorway.utah.gov Job Support](https://mydoorway.utah.gov/job-support): "Create an account or sign in … to access our resume builder tool." Free is not stated on the page; DWS job services are free. |
| CareerOneStop Resume Guide | Free | ⚑ medium | U.S. Department of Labor. The guide ([readable copy](https://cloudfront.careeronestop.org/JobSearch/Resumes/ResumeGuide/Introduction.aspx)) offers "a step-by-step plan for what to include in your resume", tips, samples and templates. It's a guide, not a form that makes the resume for you. ⚑ The listed www.careeronestop.org link blocks automated checks: open it in a browser, and add it to `link-allowlist.json` if the weekly link check flags it. |

**Builders left out:** commercial resume builders (Indeed, Canva, Zety and similar). Most are free to start but push paid plans or collect resumes; add one only if you want to.

**Left out:**
- National firms with "local" landing pages: ARC Resumes, ClearPoint, Snap Editing, TopResume.
- Firms based in Salt Lake City or Utah County: Upword Resume, Wasatch Career Services, Paradise Writing, Five Strengths.
- Fiverr and other freelance marketplaces.

**Ask:** do you know local resume professionals to add, especially ones who write federal and USAJOBS resumes?

## Events (`data/events.json` + calendars in `data/event-sources.json`)

**Read automatically every build.** robots.txt allows all three. Only job-related events (job, career, hiring, resume, interview, networking, meet-and-greet…) at Hill AFB or in Northern Utah are kept.
- [Ogden-Weber Tech events](https://www.otech.edu/events/): its fall career fairs (Nov 2–5, 2026) just passed.
- [Utah Veterans and Military Affairs events](https://veterans.utah.gov/events/): Davis County veteran entrepreneur networking (Nov 20, Kaysville) and monthly Warrior Revival military networking in Ogden.
- [Air Force Civilian Service events](https://afciviliancareers.com/events/): this is where the Hill AFB hiring event is posted. The current listings are online or out of state, so none show yet.

**Curated dated events** (checked 2026-11-25):
- **Utah Statewide Virtual Job Fair, Jan 14, 2027**: listed in Workforce Services' outreach report ([utah.gov PMN PDF](https://www.utah.gov/pmn/files/1497469.pdf), [jobs.utah.gov outreach PDF](https://jobs.utah.gov/workforce/wddoutreach.pdf)). Confidence high.
- **Weber State Spring Career & Internship Fair, Jan 20, 2027, 10 a.m.–2 p.m., Shepherd Union Ballrooms**: [Career Services events](https://www.weber.edu/careerservices/events/). The page's heading still reads "Spring 2026 Events", but the dates on it are 2027. Confidence high.
- **Davis Tech Career Fair, Wed Mar 10, 3:30–6:30 p.m., Davis Tech Main Building, Kaysville**: [career fair page](https://davistech.edu/calendar/career-fair/). The page shows no year. Mar 10 is a Wednesday in 2027 (it was a Tuesday in 2026), and the fall 2026 fair (Oct 14) has already happened. Confidence medium-high; recheck in January.

**Still no 2027 date:** the Hill AFB hiring event (not on afciviliancareers.com or jobs.utah.gov/hillafb yet), the next Ogden Community Job Fair, and the March statewide virtual fair.

Add events to `data/events.json` (or tell me) as they're announced.

**Review, 2026-11-30:**
- Rechecked the three dated events against their sources: DWS virtual job fair Jan 14, 2027 (DWS board report, "What's next"), Weber State spring fair Jan 20, 2027 and Davis Tech Mar 10, 2027 (3:30–6:30 p.m.; its "Tips for Career Fair Success" workshop is announced on the same page). All unchanged.
- **Added: Weber State Summer Job Fair, Feb 24, 2027, 10 a.m.–2 p.m., Shepherd Union Atrium** ([Career Services events](https://www.weber.edu/careerservices/events/)). Confidence high.
- **Added to yearly/recurring: DWS free online workshops.** The DWS events calendar ([jobs.utah.gov/department/events.html](https://jobs.utah.gov/department/events.html), a Timely calendar at calendar.time.ly/m8f731qv) lists "UTAH: Find a Job You Love!" every Tuesday at 1 p.m. and a Virtual Resume Critique and Insight Workshop the first Tuesday of the month at noon (registration through USU's Rural Online Initiative on Eventbrite). DWS says in-person workshops at the Clearfield and Ogden offices are "beginning to happen again"; no north-region schedule is posted yet.
- **Updated 2026-12-23 (Rob: "even the AI events are worth listing").** Read the DWS Timely calendar (calendar.time.ly/m8f731qv, embedded on jobs.utah.gov/department/events.html) for Dec 23 to Mar 8. "Find a Job You Love" no longer appears, so the recurring entry now names "AI Literacy for Job Seekers" (Sessions 1 and 2, virtual, "Register at jobs.utah.gov … sign in to 'My Job Search' … Find the virtual workshop on your calendar"). **Added as a dated event:** Session 1, Tue Dec 29, 10:00 a.m. MT (event 78545806, "UTAH: … Session 1 - Virtual"; no end time listed). Today's 2 p.m. session was too soon to add. **Not added:** Session 2's listed times (Dec 29 1:00 a.m. and Dec 30 2:00 a.m. MST) look like calendar errors, so the card says "Session 2 follows" without a time. **On hold, Rob to decide:** two USU Rural Online Initiative events co-listed on the calendar, "Virtual Resume Critique and Insight Workshop" (first Tuesday at noon, but its own text says "except August and January" while the calendar shows Jan 5; next likely Feb 2) and "AI for Job Seekers" (Jan 19 and Feb 16, noon). Their registration page (Eventbrite, Rural Online Initiative) said "Nothing planned right now" on Dec 23, so neither could be confirmed. **Skipped (outside the area):** Employment Essentials (Logan), 1:1 Career Coaching (Brigham City and Logan), Metro & South County Workshops (Salt Lake County); and the DSDHH community events (ASL classes, socials), which aren't about getting hired.
- **Not posted yet:** the 2027 Hill AFB / OO-ALC hiring event (the Air Force Civilian Service calendar lists only out-of-state events through June 2027), the 2027 MINO, the next Ogden Community Job Fair (last: Jul 14, 2026) and the 2027 Hill AFB Area Veterans Job Fair. The calendar feeds still bring in the monthly Warrior Revival military networking in Ogden.
- **Seen, not added:** a Career & Education Open House in Layton (Mar 26, 2025, with Hill AFB, Northrop Grumman, WSU, USU and Davis Tech) hosted at a church building; one year only, no 2026/2027 date. USU's Career & Internship Fair (Jan 27, 2027, Logan) is a student fair. Acceler8 Wasatch Week (Ogden, May; Hill AFB held a career-awareness event there in 2024) has no 2027 date yet.


**Change, 2026-12-16 (Rob):** Logan isn't local for the site, so the **USU Spring Career and Internship Fair (Jan 27, 2027) was removed**. The **USU Spring STEM Career Fair (Feb 9, 2027) stays as an exception**: it's aimed at science, technology, engineering and math students, and Hill hires hundreds of STEM professionals each year ([Hill AFB, STEM Expo story](https://www.hill.af.mil/News/Article-Display/Article/3212129/stem-expo-highlights-opportunities-at-hill/)). Don't add other Logan events.

**Review, 2026-12-14 (Rob asked to add the USU fairs):**
- **Added: USU Spring Career and Internship Fair, Jan 27, 2027, 11 a.m.–2 p.m., Lounges** and **USU Spring STEM Career Fair, Feb 9, 2027, 3–7 p.m., Ballroom**, both at Utah State University in Logan ([USU Career Design Center](https://www.usu.edu/career-design-center/students/career-fair)). The STEM fair is for technical roles and recruits STEM students and alumni; the page doesn't say whether the public can attend. Confidence high for dates and times. This replaces the Nov 30 "seen, not added" note on the Jan 27 fair.
- **Possible: Hill AFB Area Veterans Job Fair, Sep 9, 2027.** A RecruitMilitary event page with that date turned up in search ([RecruitMilitary](https://my.recruitmilitary.com/events/hill-afb-area-veterans-job-fair-september-9-2027)), but it wouldn't open from the workspace, so the venue and time aren't confirmed. Confirmed and added Dec 15 (see below).
- **Still not posted:** the 2027 Hill AFB / OO-ALC hiring event (jobs.utah.gov/hillafb still shows the Jan 16, 2025 event) and the next Ogden Community Job Fair (last: Jul 14, 2026).

**Review, 2026-12-15 (weekly event-date check):**
- **Added: Hill AFB Area Veterans Job Fair, Thu Sep 9, 2027.** DAV, which runs the fair with RecruitMilitary, lists "Hill AFB Job Fair, September 9, 2027" on its own events calendar ([DAV event page](https://www.dav.org/events-calendar/hill-afb-job-fair-september-9-2027/)), and its "Find out more" button goes to the [RecruitMilitary page](https://my.recruitmilitary.com/events/hill-afb-area-veterans-job-fair-september-9-2027) found Dec 14. That page still wouldn't open from the workspace. Confidence: high for the date. ⚑ No time or venue is posted on the DAV page, so the entry is all-day with "Hill AFB area, UT" and no venue. Past fairs were at the Davis Conference Center; add the time and venue once they're posted.
- **Rechecked, unchanged:** Weber State Jan 20 and Feb 24, 2027; USU Jan 27 and Feb 9, 2027; Davis Tech Wed Mar 10 (the page still shows no year). The statewide virtual job fair calendar entry still points to Jan 7, 2027; the Workforce Services outreach PDF (Aug–Oct 2026 report) still says Jan 14, and the calendar wins per the Dec 6 fix.
- **Still not posted:** the 2027 Hill AFB / OO-ALC hiring event (the Air Force Civilian Service events list shows 10 events, Jan–Jun 2027, none in Utah; its Hill Jobs page and jobs.utah.gov/hillafb still show the Jan 16, 2025 event), the next Ogden Community Job Fair (Compass: "working on planning our next event"; nothing on the Layton calendar for December), a statewide virtual job fair after January, the 2027 MINO, Ogden-Weber Tech fairs (none listed after Nov 5, 2026), Weber State fall 2027 fairs (dates TBD) and a federal resume workshop.
- **Seen, not added:** two more USU fairs on the same page, the Summer Jobs Fair (Feb 16, 2027, 11 a.m.–2 p.m.) and the Education Career Fair (Mar 24, 2027, 3–7 p.m., school districts). Neither is aimed at Hill job seekers; Rob can ask for them.

**Review, 2026-12-23 (Workforce Services flyer):**
- **Statewide Virtual Job Fair, Thu Jan 7, 2027, 10 a.m.–1 p.m.: details added to the card.** A Workforce Services staff member sent Rob the official flyer (Dec 23). It says: "Open to all job seekers, with priority service to veterans, military members and spouses"; register at jobs.utah.gov by signing in to "My Job Search" (indicate military or spouse status) and selecting the event on the dashboard; "Job fair prep workshop available the day before at 10:00 a.m. and 1:00 p.m." The date and time match the card. The [Workforce Services calendar entry](https://calendar.time.ly/m8f731qv/stream;event=78530265;instance=20270107100000?lang=en-US), opened Dec 23, gives the same date and registration steps and mentions the prep workshop, but not its times. Confidence: high for the fair and registration; medium-high for the workshop times (flyer only). ⚑ Rob to OK the workshop times.
- **Seen, not added:** an Amentum recruiting flyer, sent with it ("Your Mission Isn't Over", veterans, Ogden). It's an employer ad, not an event, so it isn't on the Events page. Its QR code opens Amentum's careers search for "wms" (warehouse jobs).

**Yearly events to watch for:** Hill AFB/OO-ALC hiring event, Utah Statewide Virtual Job Fair, DWS free online workshops (weekly), Ogden Community Job Fair, Hill AFB Area Veterans Job Fair, MINO, Davis Tech Career Fair, Weber State fairs, Ogden-Weber Tech career fairs, and the two-page federal resume workshop.
- **Ogden Community Job Fair** (added 2026-11-25): Compass Career Fairs at The Monarch, Ogden. Past dates: Jan 28, 2025, May 6, 2025, Sep 30, 2025, May 2026, and Jul 14, 2026 ([Layton City calendar](https://www.laytoncityutah.gov/LC/CommunityCalendar/Event/5724), [UPR calendar](https://www.upr.org/community-calendar/event/ready-set-hired-ogden-community-job-fair-30-local-companies-20-05-2026-21-11-57)). compasscareerfairs.com couldn't be read by the automated check; open it by hand.
- **Hill AFB Area Veterans Job Fair** (added 2026-11-25): RecruitMilitary + DAV at the Davis Conference Center, Aug 8, 2024 ([RecruitMilitary](https://my.recruitmilitary.com/events/hill-afb-area-veterans-job-fair-august-8-2024)) and Sep 4, 2025 ([DEA listing](https://www.dea.gov/events/2025/2025-09/2025-09-04/recruitmilitary-hill-afb-area-veterans-job-fair)). No 2026 fair found. Next: Sep 9, 2027 (added 2026-12-15).
- **MINO** (added 2026-11-25): Hill M&FRC + Workforce Services, Feb 11, 2025, at The Landing, for service members, spouses and veterans with base access ([Utah Veterans and Military Affairs](https://veterans.utah.gov/event/military-informational-network-outreach-mino-event-hill-afb/)). Only one year confirmed; drop it if no 2027 date appears by March.

**Looked at and left out:**
- Acceler8 Wasatch Week: a business expo; Hill HR ran one career awareness session there in May 2024, and no later Hill session was found.
- Weber State Summer Job Fair: summer and part-time student jobs, and its dates conflict between pages (Feb 24, 2027 vs. Mar 19/26).
- Warrior Revival military networking (monthly, Ogden): already pulled in automatically from the Utah Veterans and Military Affairs calendar.

**Not used:**
- Third-party aggregators (JobFairX, allevents.in, Eventbrite listings). Their organizers and venues couldn't be verified.
- Workforce Services' workshop PDFs, which now require a state login.

## Disability services (added 2026-12-05)

| Listing | Free/Paid | Confidence | Evidence and notes |
|---|---|---|---|
| Utah Vocational Rehabilitation (Davis and Ogden offices) | Free | high | Part of Workforce Services. [How to apply](https://jobs.utah.gov/usor/vr/apply.html): office map or 1-866-454-8397. Nearest offices per the [Dec 2026 roster](https://jobs.utah.gov/usor/vr/roster.pdf): Davis District, 577 N. Lagoon Dr., Suite 500, Farmington, (385) 489-6015; Ogden District, 950 E. 25th St. #200, (801) 395-7020. Choose to Work specialists help with resumes and interviews ([flyer](https://jobs.utah.gov/usor/vr/employer/ctw.pdf)). ⚑ **Waitlist:** the [Order of Selection page](https://jobs.utah.gov/usor/vr/services/order.html) says the Significant Disability and Disability groups are closed; the card says so. Re-check quarterly. New card kind: "Disability services". |

## Veterans (added 2026-12-05)

| Listing | Free/Paid | Confidence | Evidence and notes |
|---|---|---|---|
| VA Veteran Readiness and Employment (VR&E) | Free | high | [Eligibility](https://www.va.gov/careers-employment/vocational-rehabilitation/eligibility/): rating of at least 10%, no dishonorable discharge; no time limit if discharged on or after Jan 1, 2013; service members with a 20% pre-discharge rating. [Services](https://www.va.gov/careers-employment/vocational-rehabilitation/): counseling, job training, resume development, help finding and keeping a job and accommodations, OJT and apprenticeships, college or trade school. National program, listed as "Online (apply at VA.gov)". ⚑ Weber State students can also meet the campus VetSuccess on Campus counselor ([weber.edu contact page](https://www.weber.edu/military-affiliated/contact.html)); not added since it's students only. |

### Content fixes (2026-12-06)
- **Statewide Virtual Job Fair moved from Jan 14 to Jan 7, 2027, 10 a.m.** The Workforce Services events calendar ([calendar entry](https://calendar.time.ly/m8f731qv/stream;event=78530265;instance=20270107100000?lang=en-US)) lists "Statewide Virtual Job Fair, Jan 7 @ 10:00am (MST)", all counties, with the registration steps (sign in to My Job Search at jobs.utah.gov; the fair is on your dashboard). The utah.gov PMN board report still says Jan 14, 2027; the calendar is Workforce Services' own live listing, so it wins. ⚑ If the calendar changes again, follow it. The event card now links to the calendar entry, and the recurring card links to the events calendar page instead of the jobs.utah.gov home page.
- **Two-page federal resume workshop:** link changed from Layton City's job-seeker news tag page to the Workforce Services events calendar (jobs.utah.gov/department/events.html), where the center's workshops are posted. Source stays the Layton article.
- **More calendars list (Events tab):** "Utah Workforce Services" now points to the events calendar page.

## Leads sweep (added 2026-12-07)

Found in the Dec 7 job-search leads sweep (Reddit couldn't be read, so city, county, state, USAJOBS, nonprofit and library sites were used). Rob approved adding them on Dec 7.

| Listing | Free/Paid | Confidence | Evidence and notes |
|---|---|---|---|
| Hire Heroes USA | Free | high | [Our services](https://www.hireheroesusa.org/job-seekers/our-services/): "free, personalized career services" for transitioning service members, veterans and military spouses: a Career Advisor, resume rewriting, LinkedIn guidance, networking and mentoring, workshops, a job board and mock interviews; "not a job placement agency". Registration at mytrak.hireheroesusa.org. National nonprofit, listed like VR&E because veterans are a large share of Hill applicants. Card kind: Veterans, "Online (national)". |
| Resume Engine (Hiring Our Heroes) | Free | high | [VA News](https://news.va.gov/150284/turn-military-experience-civilian-ready-resume/): free online tool from Hiring Our Heroes that uses AI and human expertise; an optional review by a human resume expert is also free. [Hiring Our Heroes digital tools](https://www.hiringourheroes.org/digital-tools/): "Resume translator and builder for veterans and transitioning service members", link resumeengine.org. It makes civilian resumes. Hiring Our Heroes doesn't say whether it handles federal resumes, so the card only suggests the USAJOBS builder for federal jobs (softened Dec 7 at Rob's request). Kept as the veteran-specific builder. Online resume builder (free, as the build requires). |
| Davis County Library | Free | ⚑ medium | [Digital library](https://www.daviscountyutah.gov/library/digital-library): Vocations & Careers (Gale OneFile: research a vocation, find schools, job-search help) and LearningExpress Library (test prep). Launch links go through the library login. No resume builder is named, so the card doesn't promise one. New card kind: "Public library". |
| Weber County Library | Free | ⚑ medium | [Online resources](https://www.weberpl.lib.ut.us/research-learn/online-research-and-learning-resources): LearningExpress Library, described as helping people "find a job, change careers", through the library login. [Get a library card](https://weberpl.lib.ut.us/use-your-library/get-a-library-card): cards are free to residents of Weber and Davis counties (and Morgan, Summit outside Park City, Brigham City, Logan). Expanded Dec 12 (Rob asked): [Computers, print and scan](https://www.weberpl.lib.ut.us/use-your-library/use-computers-print-and-scan): public computers with Microsoft Office, scanners for faxing or emailing documents, staff help and one-on-one tech appointments. [Print from anywhere](https://www.weberpl.lib.ut.us/use-your-library/print-from-anywhere): send from a phone or laptop, same-day pickup at all 5 branches, up to 25 pages; cost not stated, so the card doesn't call printing free. [Test proctoring](https://www.weberpl.lib.ut.us/use-your-library/test-proctoring): "Services are provided free of charge", school exams, appointment by phone, all 5 branches incl. Southwest Branch in Roy. Online resources page: Data Axle (ReferenceUSA) directory of 52M+ U.S. businesses incl. thousands in Weber County. No job board: the library's Employment page is its own jobs (Weber County HR). |

**Event added to "Yearly events to watch for":**
- **IRS Ogden Service Center hiring events** (labeled "near Hill, not on base"). [USAJOBS event 5414](https://www.usajobs.gov/event/5414): Jan 27, 2026, 9 a.m.–1 p.m., Davis Conference Center, Layton, for clerk and tax examiner jobs at the Ogden Service Center; apply first, and qualified applicants get a tentative offer and do fingerprinting on site. Earlier events: Jan 14–15, 2025 (Davis Conference Center, USAJOBS 824339300), Sep 23–24, 2025 (Courtyard by Marriott Ogden, USAJOBS event 5303), May 15, 2026 (Ogden, OTECH job board) and Jun 22–23, 2026 (Davis Conference Center). Card links to [jobs.irs.gov/events](https://www.jobs.irs.gov/events). Not Hill jobs; Rob chose to list it.

**Event status, Dec 7:**
- Statewide Virtual Job Fair: stays **Jan 7, 2027** per the Dec 6 fix above. The calendar entry's own address and image ("Jan 2027") still point to Jan 7.
- Ogden Community Job Fair: compasscareerfairs.com says 2026-and-later events are still being planned and lists support@compasscareerfairs.com and 801-710-3700 for questions. No 2027 date.
- Hill AFB / OO-ALC hiring event: the Air Force Civilian Service events list (checked Dec 7) has 10 events and none in Utah.

**Event hosts and audience, 2026-12-17:**
- Every dated event now has `hostUrl` (the host's own home page). Opened and confirmed: Workforce Services, Weber State Career Services, USU Career Design Center, Davis Tech, Warrior Revival.
- **Military Networking, Dec 27 (Ogden): "Veteran only"**, from [Warrior Revival's events page](https://www.warrior-revival.org/events), which tags it "Veteran Only" without defining the term. Utah Veterans and Military Affairs describes the monthly series as including active-duty members and local businesses, so ask Warrior Revival if it matters. Only Dec 27 is labeled; later dates aren't on the host's page yet.

**Added to "Yearly events to watch for", 2026-12-19 (Rob asked):**
- **Air Force Nuclear Weapons Center (AFNWC) hiring event at Hill, Mar 17–18, 2026.** Two sources agree: [USAJOBS event 5455](https://www.usajobs.gov/Event/5455) ("March 17 – March 18, 2026", 8 a.m.–5 p.m., Building 1955, Hill AFB; invitation only; resumes, two pages max, due March 8; acquisition, engineering, cyber, finance and logistics openings in the ICBM Systems Directorate) and [Hill AFB news, "AFNWC holds hiring event at Hill AFB location"](https://www.hill.af.mil/News/Article-Display/Article/4413609/afnwc-holds-hiring-event-at-hill-afb-location/) (same dates; "invitation-only ... not open to the public"). Confidence high for the 2026 event.
- **Not yet yearly:** only this one AFNWC event at Hill was found, and neither source says it repeats. The card says "The next date isn't posted yet". Its "Where it's announced" link is [AFNWC's jobs page](https://www.afnwc.af.mil/About-Us/Jobs.aspx), which the Hill article points to; no 2027 date there as of Dec 19. The weekly check-in looks for a new date each week; when one is posted, add it as a dated event.

## Dec 20, 2026: Hill hiring event card
- The OO-ALC held a skilled-trades hiring event on Apr 7, 2026 at the Davis Conference Center (walk-ins welcome; electronic mechanic, electrical equipment repairer, sheet metal, electroplating, aircraft painter, composites). Two sources agree on the date: Layton City Economic Development (lcecon.laytoncityutah.gov/career-opportunities-await-at-the-ogden-air-logistics-complex/, read in a browser Dec 20) and OTECH's job board listing (jobs.otech.edu, posted Mar 11, 2026). The card said "last held Jan 16, 2025"; it now names both events. Layton's page says "Monday, April 7", but Apr 7, 2026 was a Tuesday, so the card gives no weekday. The card's sourceUrl now points to the Layton page.

## Dec 23, 2026: Job Fairs resume line
- "Before You Go" on /job-fairs/ said a federal resume is longer and more detailed than a contractor one, which is out of date. It now says to keep it to two pages because USAJOBS won't accept a longer one. Source: [USAJOBS help](https://usajobshelp.opm.gov/hc/en-us/articles/52879511643411-How-to-add-a-resume-to-your-profile): a resume must be "two pages or less", and a built one that runs longer can't be saved to the profile.
