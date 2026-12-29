# Bug tracker

Severity: Critical, High, Medium, Low. Status: Fixed (verified), Open, By design.
"Verified" means a test or a browser check ran after the fix. It never means "looks right".

| ID | Module | Bug | Severity | Root cause | Fix | Status |
|---|---|---|---|---|---|---|
| B1 | Registration form | Every category was grouped as "Other" (e.g. "Other (born 2018 or later)", and all 12 level categories in one "Other" list) | Medium | The split pattern had lost its backslashes (`s+` instead of `\s+`), so no name matched | One shared `splitCategory()` in `lib/format.ts` with the correct pattern, used by the form and the tournament page | Fixed: checked in a browser (local shows U10, U12…, Beginners, Level G…; live still shows "Other" until deploy) |
| B2 | Sign-in | `?next=/\evil.com` redirected to another site after sign-in | Medium | Backslash allowed | Regex refuses `//`, `/\` and any `\` | Fixed: tsc, build |
| B3 | Match Control / engine | Correcting a group result after the knockout was made left the wrong team in the knockout, silently | Medium | No check for an existing knockout | Migration 110: refused unless confirmed; confirm box in Match Control | Fixed: 2 DB checks |
| B4 | Auto-schedule | Re-running "fill" mid-tournament used times already gone, and courts with a match in progress | Medium | Slots started from day 1; in-progress matches ignored | Past slots skipped; in-progress matches hold their court and players | Fixed: schedule test |
| B5 | Registration decision | Staff form fields chose the email recipient and text | Low | Hidden inputs trusted | Read from the database | Fixed: tsc, build |
| B6 | Public registration | Unlimited registrations per email (fake pending entries, mail to strangers) | Medium | No limit beyond the captcha | Migration 120: 8 per email per day | Fixed: 3 DB checks. A per-IP limit is still open |
| B7 | Petitions | The same person could file the same petition again and again | Low | No duplicate check | Migration 120: one open petition per registration per contact, at most 10 open per registration | Fixed: DB check |
| B8 | Group standings | Teams tied at the qualifying cut were all shaded "going through" | Low | Rank-based shading | A tie across the cut is not shaded, with a note "settled by seed, then by lot" | Fixed: tsc, build |
| B9 | Scorer | No prompt at the interval (11) or the end change in the deciding game | Low | Not built | Yellow banner when the leader first reaches 11; "change ends" in the deciding game | Fixed: tsc, build. Needs a real match to see it |
| B10 | Accessibility | Contrast failures (status pills, home tiles), no `<main>`, small footer links | Medium | Colours and markup | See UI_UX_AUDIT_REPORT | Fixed: axe 0 violations |
| B11 | Tournament page | Layout shift 0.29 on phones | Medium | Short loading placeholder | Placeholder fills the screen | Fixed in code; confirm with Lighthouse after deploy |
| B12 | Site | No robots.txt or sitemap | Low | Missing | `app/robots.ts`, `app/sitemap.ts` | Fixed: fetched locally |
| B13 | Category page | Benchmark text ruled out benchmark players themselves | Low | Wording | "above their level" | Fixed |
| B20 | Match Control | With 300 matches the page rendered 11.7 MB of HTML, 29,500 elements and 1,218 dropdowns (about 42 s on a dev server); every live refresh redraws it all | **High** (event day) | Every match row rendered with its own forms, even in collapsed lists | Filter by category and player; 25 rows per list with "show all" | Fixed: measured 5,000 elements and 2 MB (about 14 s on dev); filter checked ("kiara" shows 17 of 278) |
| B21 | Staff category page, Team (phones) | Tables squeezed to one word per line; payment Save and role buttons cut off at the right edge | Medium | 7-column tables at 390 px | Rows stack into cards with column labels on phones (`STACK_CELL`); desktop unchanged | Fixed: checked on a 390 px screen |
| B22 | Whole site | Unknown links showed the plain black Next.js 404 with no way back | Low | No `not-found` page | Branded page with links to Tournaments, Home, Staff | Fixed: checked in a browser |
| B23 | Staff dashboard (phones) | Number cards took the whole first screen | Low | Icons squeezed labels | Icons hidden on phones, tighter padding | Fixed |
| B14 | Auto-schedule | A feeder can land at the same time as a hand-scheduled later-round match | Low | Only forward dependencies checked | - | Open |
| B15 | Auto-schedule | Kept matches make rest stricter than needed | Low | Latest slot per player only | - | Open |
| B16 | History log | Serve, seed and per-match bulk-schedule changes are not logged | Low | Missing log calls | - | Open |
| B17 | Check-in | Viewer-role staff can check players in (logged) | Low | Uses `can_see` | - | Open: confirm whether door staff need it |
| B18 | Headers | No Content-Security-Policy | Low | Not set | - | Open: add as report-only first |
| B19 | Uploads | File type comes from the browser (private files, 60-second links) | Low | No byte check | - | Open |
| B24 | Open Play queue / tests | The DB check "court 1 takes the first four in line" failed once in four runs | Low | Players who join in the same clock tick are ordered by random id. The local test database has a coarse clock; live Postgres timestamps are microseconds apart | - | Open: add a join sequence number as the tie-break. Not hidden: noted here |
