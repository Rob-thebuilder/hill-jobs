# Veteran-owned review sheet

`vetOwned` in `data/employers.json` marks employers that hold an **active SBA veteran certification (VetCert)**. It shows as a "Veteran-Owned" label on cards, a line on the employer page, the home page **Veteran-Owned** button (`?owner=vet`), and the list on the veteran Start page. Added 2026-12-25. **Nothing here is approved until Rob signs off.**

- **Source:** SBA's own certification search, [search.certifications.sba.gov](https://search.certifications.sba.gov/), read 2026-12-25 in a browser. Each record below names the SBA entity, its UEI, and the certificate's end date as SBA shows it.
- **Only SBA certification counts.** A company calling itself veteran-owned (on its site or as a "self-certified" box in SAM) isn't enough. That leaves out **Summit Technologies** (Panama City Beach, FL): its SBA record is self-certified only, with no active VetCert, though its own careers page says it's veteran-owned. Its description still says so, since that comes from its own page.
- **The record has to be the same company we list.** SBA's website for the record must match the careers page we link, or the company's own site must link to it.
- **`until`** is SBA's end date for the certificate. The build drops the label after that date and prints a warning until it's rechecked.
- **Every contractor was searched.** All 78 non-federal employers were run through the same search on 2026-12-25 (by name, then by close variants). Big primes (Boeing, Lockheed Martin and so on) aren't small businesses and have no VetCert. Only the eight below matched.

## Certified (8)

| Employer (id) | SBA record | Cert | Until | Why it's the same company | Confidence |
|---|---|---|---|---|---|
| The JAAW Group (`jaaw-group`) | JAAW GROUP, LLC, THE · Ogden, UT · UEI MQ5KUV3K77G8 · www.thejaawgroup.com | SDVOSB, VOSB | 2029-09-03 | Our careers link is thejaawgroup.bamboohr.com; same name and Ogden address | high |
| GMRE (`gmre`) | GAUSS MANAGEMENT RESEARCH AND ENGINEERING INC · South Ogden, UT · UEI GWK3RNGGFCE6 · www.gmre-inc.com | SDVOSB, VOSB | 2029-02-17 | Our sourceUrl is gmre-inc.com/careers/ | high |
| SierTeK (`siertek`) | SIERTEK, LTD. (dba SIERTEK, LLC) · Beavercreek Township, OH · UEI JCTAHNC3FQ86 · www.siertek.com | SDVOSB, VOSB | 2027-05-11 | Our secondary link is siertek.com/careers | high |
| HX5 (`hx5`) | HX5 LLC · Fort Walton Beach, FL · UEI C134QVM1QLB5 · www.hxfive.com | SDVOSB, VOSB | 2027-03-23 | The only HX5 LLC; hxfive.com lists "Service-Disabled Veteran-Owned (SDVOSB)" and the same Fort Walton Beach headquarters | high |
| Nurses Etc. Staffing (`nurses-etc-staffing`) | DONALD L. MOONEY ENTERPRISES, LLC (dba NURSES ETC. STAFFING) · San Antonio, TX · UEI C8HAGXJ86WL7 · www.nursesetc.net | SDVOSB, VOSB | 2027-09-04 | Our careers link is careerportal.nursesetc.net | high |
| RedTrace Technologies (`redtrace-technologies`) | REDTRACE TECHNOLOGIES INC · Lanham, MD · UEI DR16ALLER8R5 · www.RedTraceTech.com | SDVOSB, VOSB | 2027-11-25 | redtracetech.com/careers/ links to redtracetechnologiesinc.applytojob.com, our careers link; the site shows the SDVOSB logo | high |
| Hurricane Consulting (`hurricane-consulting`) | HURRICANE CONSULTING, INC. · Tampa, FL · UEI GCRTBTLBV1E5 · www.hc-inc.net | SDVOSB, VOSB | 2029-07-26 | hc-inc.net/Careers links to the same ADP board (cid 59be4246-…), and the site says "Service Disabled Veteran Owned Small Business (SDVOSB)" | high |
| Solidus Technical Solutions (`solidus-technical-solutions`) | SOLIDUS TECHNICAL SOLUTIONS, LLC · Leominster, MA · UEI R6S4HSTH4LH7 · www.solidus-ts.com | VOSB | 2030-02-02 | solidus-ts.com's "Join Our Team" links to solidus.smartsearch.jobs, our careers link; the site lists "VOSB" | high |

## Looked at and left off

| Employer | What SBA shows | Why it's off |
|---|---|---|
| KIHOMAC (`kihomac`) | KIHOMAC, INC. records (incl. Layton, UT, UEI QGQ1PMLTGFQ8) have no VetCert. A separate KIHOMAC HOLDING, INC. (Reston, VA, kihomacholding.com) is SDVOSB. | The company we list hires as KIHOMAC, Inc., which isn't certified |
| Summit Technologies (`summit-technologies`) | SUMMIT TECHNOLOGIES, INC., Panama City Beach, FL: self-certified VOSB, no SBA VetCert. A different Summit Technologies LLC (Aldie, VA) is certified. | Not SBA-certified; the certified one is another company |
| SAIC (`saic`) | A small firm, Counter Threat Solutions LLC, lists "SAIC" as a dba | Not the SAIC we list |
| Credence, DCS Corp | Only other companies with similar names are certified | Not the companies we list |

## How to recheck

1. Open [search.certifications.sba.gov](https://search.certifications.sba.gov/) and search the company name.
2. Open the record whose website matches our careers link. Look at **Active SBA certifications** and the certificate's end date.
3. Update `checked` (and `until` if it was renewed). If it's gone, delete `vetOwned`.
