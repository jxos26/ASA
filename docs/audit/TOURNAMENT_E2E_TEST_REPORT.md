# End-to-end tournament test report

## How the mock tournament was run

The whole tournament runs in `tests/db.test.mjs`. It loads every migration into a fresh local Postgres (PGlite), creates fictional staff and players, and drives the real database functions as each role would. It never touches the live database. Run it with `npm test`.

Result on 29 December 2026: **290 passed, 0 failed.** The scoring rules (every score up to 30-30), serve rules and auto-schedule tests also pass.

Fictional accounts: an admin, organizer A, organizer B, umpire A, umpire B, and a pending staff member. Players: "Man 1A"…, "Ivy Santos", "Al Reyes" and others. No real person's data is used.

## Workflow and results

| Step | What happened | Result |
|---|---|---|
| Create | Organizer creates "ASA Open 2027" with venue, dates and closing time; edits it; makes it public | Pass |
| Categories | Men's doubles 18+ (5 places), women's singles (round robin), mixed, U9 by birth year, groups-then-knockout, minimum entries, benchmark players | Pass |
| Eligibility | A woman in men's doubles, an under-18, born 2017 in U9, doubles without a partner, mixed with two men: all refused with a clear reason | Pass |
| Duplicates and capacity | The same player twice is refused; the 6th pair in 5 places goes to the waiting list | Pass |
| Flood limit | A 9th registration from one email in a day is refused; other emails are fine; allowed again the next day | Pass |
| Privacy | The public sees no entries before approval and never sees contacts or payments | Pass |
| Decide | Approve and reject with a reason; the waiting list moves up when a place opens | Pass |
| Payment | Organizer marks paid, unpaid or waived after checking the uploaded proof | Pass (no gateway exists) |
| Check-in | Mark arrived and undo | Pass |
| Petitions | Filed by the public through the website; a duplicate is refused; the organizer decides with a note; deadline enforced; picture attached | Pass |
| Draw | Knockout with seeds and byes; round robin; groups (snake by seed) then knockout with group winners kept apart | Pass |
| Umpires | Assigned per match; an umpire can score only their match | Pass |
| Live scoring | Points saved with version checks; a stale device is refused; invalid scores refused (e.g. 23-20) | Pass |
| Wrong score, then correction | Finished match corrected with a reason. If the winner changes and the next match has started, the organizer must confirm, and dependent matches are reset | Pass |
| Group correction after knockout | Refused until confirmed (new) | Pass |
| Walkover, retired, disqualified | Winner advances; games kept or cleared correctly | Pass |
| Advancement | Winners go to the right slot; the final gets both semifinal winners | Pass |
| Results | Standings (wins, head to head, game and point difference); podium with champion and runner-up | Pass |
| Schedule | Playing days, auto-schedule (rest, dependencies, no double booking), publish or hide | Pass |
| Staff dashboard | To-dos only for tournaments you run | Pass |
| Admin delete | Test registration removed completely; refused once it is in the draw | Pass |
| Cancel | A cancelled tournament takes no more results | Pass |

## Not run, and why

| Item | Status | Reason, and how to complete it |
|---|---|---|
| The same flow clicked through in a browser against the live site | Blocked | Creating test accounts on the live database was refused, which is correct. Use a separate Supabase project for staging (a copy of the migrations), or allow one throwaway staff account. The browser script `scratchpad/pw/e2e.cjs` from earlier in the project can then be rerun. |
| Payment sandbox: success, failure, cancel, webhooks, refunds | Not applicable | There is no payment gateway. Players upload proof (GCash or InstaPay QR) and staff mark it paid. Refunds happen outside the site. If a gateway such as PayMongo is added later, it needs webhooks, idempotency and its own tests. |
| Prize calculations and payouts | Not applicable | Prizes are not stored in the system (they are only in the tournament description). |
| Simultaneous devices and reconnection | Partial | Version checks are tested (a second device is refused and told to reload). Real network drops were not simulated. |
| Exports | Not applicable | No export feature. The public pages print cleanly for paper copies. |
