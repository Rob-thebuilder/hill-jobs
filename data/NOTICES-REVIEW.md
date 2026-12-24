# Board notices: review sheet

Evidence for each notice in `data/notices.json`. Remove the notice (and note it here) as soon as the boards load again.

## icims-outage-2026-12 (added Dec 24, 2026, Rob asked for it)

| What | Evidence |
|---|---|
| iCIMS is down | [iCIMS status page](https://statuspage.icims.com/), read in the built-in browser Dec 24: "Major Incident"; every product, Career Sites included, shows "Possible Issue". Dec 17 update: "beginning at 11am ET on 12/17 – we temporarily took all ICIMS products offline" while investigating "a potential security incident involving a third-party authentication service". Dec 24, 5 pm ET update: "customer access will return no earlier than Tuesday, December 29." |
| Employers confirm it | DecisionPoint's careers page (Dec 24): "Our applicant tracking system provider, iCIMS, has taken its entire platform offline". PeopleTec's Current Openings page redirects to "We're Currently Experiencing Technical Difficulties". Neither is listed on the site. |
| Listed employers covered | The six whose View Jobs link goes to an iCIMS board (`*.icims.com`) or SPA's Jibe board (`spa.jibeapply.com`): American Systems, Axient, i2x, Odyssey Systems, Peraton, SPA. Axient's board failed to load in the built-in browser Dec 24; SPA's Jibe board didn't finish loading in 50 seconds. ⚑ Jibe is iCIMS's career-site product, so SPA is included; drop SPA if its board loads while iCIMS is still down. |
| Ends | `until` is 2027-01-05, a week after iCIMS's earliest return date. Check the status page after Dec 29 and remove the notice once these boards load. |
