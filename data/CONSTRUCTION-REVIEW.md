# Building at Hill (`/building/`): review sheet

Checked 2026-12-04 from public news and Air Force, Army and company announcements. **On the page now (7):** see `data/construction.json`.

House rules for this page (same as the rest of the site):

- No dollar figures anywhere in this repo, and no contract numbers or contract winners on the page. The build rejects `$`, "million" and "billion" in `construction.json`, and `test/no-contract-dollars.test.mjs` rejects source links whose address states an amount. Builders and contract values can go in the newsletter, typed into beehiiv by hand.
- A company building **its own** office (Northrop Grumman, Draper) is an employer, so it's named.
- Each card says which jobs the project means, in plain words, and links to employers already on the site.

**Not yet run:** the link checker. hill.af.mil is on the skip list (it refuses automated requests), so open those links by hand.

| Project | Facts on the card | Evidence (as published) |
|---|---|---|
| East Campus | Groundbreaking May 18, 2026; utilities, roads, airfield paving; about 1 million sq ft; F-35 and T-7A depot; finished by 2032; grows the Ogden ALC workforce | Hill AFB groundbreaking article (May 18, 2026): five facilities by 2032, utilities for incoming MILCON projects, workforce will increase (no number). Davis Journal (May 19, 2026): 1 million sq ft, 10-year project. USACE Sacramento District statement (Nov 10, 2026, summarized by defconlevel.com): fire suppression, sewer and comms substantially complete; paving, lighting, water, electrical and roads in one package |
| T-7A depot maintenance hangar | Two stories, about 300,000 sq ft, 16 docks, engine/fuel/paint/blast shops; crew of about 250; due August 2029; in design | DoD contract announcement for Sept 29, 2026 (mirrored at globalsecurity.org): design-build hangar maintenance facility at Hill, estimated completion Aug. 11, 2029. HigherGov news summary of the USACE solicitation (Sept 30, 2026; address left out because it states the award amount): about 301,798 sq ft, 16 docks, 250-person crew, engine, fuel dock, paint and blast. USACE Nov 10, 2026: design under way |
| T-7A egress shop | On the East Campus; awarded June 2026; in design | SAM.gov notice W9123825RA009, "T-7A Egress, F-35 East Campus Hill AFB, UT", award notice June 15, 2026 (via govcontractfinder.com). USACE Nov 10, 2026: Egress Facility awarded in 2026, design under way. Egress = ejection seat and canopy systems |
| F-35 maintenance hangar and composite repair shop | Next East Campus buildings; builder to be chosen in fiscal 2027 | USACE Nov 10, 2026: F-35 composite repair and training facility plus F-35 maintenance hangar, combined, progressive design-build, proposals and award planned in FY2027 (Oct 2026–Sep 2027). KSL (May 2026): campus includes maintenance hangar, composite repair, egress and canopy repair for F-35s |
| Northrop Grumman Legacy Building | 200,000 sq ft; 6th major building at the Roy Innovation Center; Sentinel; campus capacity about 5,000; move-in early 2028 | Utah Business press release (July 15, 2026); Davis Journal (July 21, 2026): construction from Aug 2026, initial occupancy early 2028, about 5,000 employees, 1.1M+ sq ft campus; Deseret News and Standard-Examiner (July 14, 2026) |
| Draper building at Falcon Hill | 30,000+ sq ft; Wardleigh Road; Sentinel and AFNWC; 100+ employees; scheduled to finish fall 2026 | Draper news release (Apr 22, 2025): 30,000+ sq ft, future workforce of 100+, completion fall 2026, Falcon Hill Business Park. FFKR Architects project page. **To check:** whether it has opened (no ribbon cutting found Dec 4, 2026). When it opens, set `status` to `open` and `opens` to the month |
| Joint Task Force Castle | USACE + Air Force; run from Hill; Sentinel construction (launch facilities, launch control, utility corridors); activated July 2026 | Army.mil (Aug 26, 2026) and AFMC news "Joint Task Force Castle activated at Hill AFB": activated July 16, 2026 at the Hill Aerospace Museum; Brig. Gen. William C. Hannan Jr. commanding |

## Watching for

- F-35 hangar and composite shop: the builder pick (FY2027). Move the card to `design` when awarded.
- Draper: opening date.
- More Falcon Hill buildings (Woodbury Corporation), and any FY2027 Hill military construction in the defense bill.
- The weekly **Construction watch** issue lists new construction contracts at Hill and news to review.

## Added 2026-12-07 (leads sweep)

| Project | Facts on the card | Evidence (as published) |
|---|---|---|
| Northrop Grumman East Gate 3 (B-21) | Opened Sept 9, 2026 at the East Gate campus in Layton; about 845,000 sq ft; B-21 Raider production; Clearfield–Layton plants now 2M+ sq ft; campus room for 1,500 employees by 2032 | [Northrop Grumman event page](https://www.northropgrumman.com/what-we-do/events/b-21-east-gate-3-grand-opening): "several facilities totaling approximately 845,000 square feet", footprint between Clearfield and Layton "more than two million square feet", East Gate campus "capacity for 1,500 employees by 2032". AIAA news summary of Defense Daily (Sept 22, 2026). `where` is "Next to the base" (Layton borders Hill); Northrop is building its own plant, so it's named. Not tied to a Hill program, so `program` is null. |
| KIHOMAC Layton plant expansion | Expansion of its existing Layton facility; engineering and advanced manufacturing; 177 new jobs expected; no opening date | [Utah Business press release](https://www.utahbusiness.com/press-releases/2026/09/11/kihomac-expands-manufacturing-operation-layton-utah-davis-county/) (Sept 11, 2026): "expected to create 177 new jobs"; GOED calls them "skilled engineering and fabrication jobs"; KIHOMAC's president: "grow our engineering and advanced manufacturing capabilities". Area Development (Sept 13, 2026). The capital figure is left off the page (money rule); it can go in the newsletter. Status "Planned" until a building or move-in date is announced. |

## News items added 2026-12-12 (link-target pass)
Both link to the organization's own announcement, so the source is first-party. Dollar figures in the sources are left off the page (money rule).

| Item | What the page says | Source checked |
|---|---|---|
| Williams International is adding 300+ jobs in Ogden (news, dated 2025-03-12) | 300+ high-wage aerospace jobs added to 900+ local employees, "over the coming years"; in Ogden since 1978 | [Ogden City news release, Mar 12, 2025](https://bids.ogdencity.com/CivicAlerts.asp?AID=880) (the earlier PDF copy, ogdencity.gov/DocumentCenter/View/32956, returned 404 on 2026-12-14) (Ogden City Communications). The investment and incentive amounts are left off. |
| Layton's East Gate business park next to Hill keeps growing (news, dated 2025-06-28) | 55 acres at 3675 N Fairfield Road; 168,000 sq ft finished Jan 2025; two buildings of nearly 500,000 sq ft under construction; about 1 million sq ft through 2028; Northrop Grumman the known tenant; "capacity to support several thousand jobs" | [NUEA post, June 28, 2025](https://nuea.org/2025/06/28/jl-ventures-advances-major-east-gate-development-adjacent-to-hill-air-force-base/). Project cost left off. **Rob confirmed (Dec 12):** same location as the Northrop Grumman East Gate 3 campus, so the item links to that card and the summary says so. |

## Timelines added 2026-12-15

Each card now shows "So far" and "Next". Every step reuses a fact already in the tables above; nothing new was researched. To check when you review:

- **T-7A hangar and egress shop:** "Design under way" (Nov 10, 2026) comes from the same USACE Nov 10 statement as the East Campus card, so `updated` moved to 2026-11-10 for both.
- **"Builder chosen"** is as far as the page goes. No company name, contract number or value.
- **Draper:** "We found no announcement as of December 15, 2026." Recheck in January, then change the text or the date. **Dec 23, 2026 (news task):** still no opening found. Draper's Apr 22, 2025 release (opened today) still says "scheduled for completion in Fall of 2026"; its Aug 8, 2025 release repeats that; web searches found no ribbon cutting. The news item `draper-groundbreaking` now says no opening had been announced as of Dec 23, 2026. The card is unchanged.
- **Northrop Legacy Building:** the Davis Journal's "construction from Aug 2026" is left out, because no source confirms that it started on time.

## Added 2026-12-27 (Building 1515, from the first wider SAM.gov search)

| Project | Facts on the card | Evidence (as published) |
|---|---|---|
| Building 1515 software lab renovation | North half of an occupied 1988 software and lab building; about 101,600 sq ft; new building systems; done in stages while occupied; planned, no start date | [Army Corps of Engineers special notice, Dec 17, 2026](https://sam.gov/workspace/contract/opp/0f48fa51f7c6482295568555d21ffdc9/view), opened and read in full Dec 27, 2026: "occupied software-maintenance and laboratory facility constructed in 1988", "approximately 101,600 gross square feet", builder input due January 4, 2027. It is market research only and "does not obligate the Government to issue a future solicitation". |

- Left off the card on purpose: the funding amounts (money rule), the security construction details, and which software group works there (the notice doesn't say, and no current official page confirmed it).
- The Dec 17 daily news check left this project out because it was market research only and the official notice wouldn't open. The notice now opens in a browser. It is still market research, so the card says "planned" and "no start date yet".
- SAM.gov lists the notice as going inactive on Dec 30, 2026. Check that the link still opens in January.
- Recheck in spring 2027 for a "Request for White Papers". If the project is dropped, remove the card.
