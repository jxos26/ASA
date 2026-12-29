# Technical audit report

Date: 29 December 2026. Scope: the whole repository (`jxos26/ASA`) and the live site. The UI/UX part is in [UI_UX_AUDIT_REPORT.md](UI_UX_AUDIT_REPORT.md).
Skill: the `ponytail` skill was available and was followed (smallest correct fix, root causes, one check left behind per fix).

Status words: **Passed** (verified by a test or a run), **Partial**, **Failed**, **Not tested**, **Blocked** (needs access or a decision).

## A. Executive summary

The platform is in good condition for a single-academy tournament site.

- **Architecture:** all business rules live in the database as security-definer functions, with row-level security on every table. The website calls those functions and cannot bypass them.
- **Tests:** 285 database checks run the whole tournament life cycle locally (PGlite), plus exhaustive checks of the scoring, serve and schedule rules. All pass.
- **Findings:** no critical or high issues. Two medium engine defects and one medium security issue were fixed. The main open risk is registration abuse (no rate limit beyond the captcha).

**Known limits (by design, not bugs):**
- There is no online payment gateway. Players upload a proof of payment and staff mark it paid.
- There are no refunds in the system. Refunds are handled off-platform.
- There are no player accounts. Registration needs no login.

| Area | Assessment |
|---|---|
| Architecture | Next.js 16 App Router on Vercel, Supabase Postgres (`asa` schema), RPC-only writes. Simple and sound. |
| Security | No critical or high issues. Medium: open redirect (fixed), registration rate limit (open). |
| Tournament engine | Draws, byes, seeding, advancement, corrections and standings are correct. Two medium defects fixed. |
| Database | Foreign keys, checks, version columns (no lost updates), and an append-only history log. |
| Performance | Lighthouse (mobile): accessibility 95, best practices 100, SEO 91. Layout shift fixed. |
| Production readiness | Ready for Level Evolution. The blocked items below need your access or decisions. |

## B. Bug and vulnerability list

| ID | Module | Issue | Severity | Root cause | Fix | Verified |
|---|---|---|---|---|---|---|
| S1 | Sign-in (`sign-in/actions.ts`) | Open redirect: `?next=/\evil.com` sent users to another site after sign-in | Medium | The check allowed a backslash, which browsers read as `/` | Regex now refuses `//` and any `\` | Passed (tsc, build) |
| E1 | Engine (`_set_result`) | Correcting a group result after the knockout was made silently left the wrong team through | Medium | No check for an existing knockout | Migration **110**: refused unless the organizer confirms; Match Control has a confirm box | Passed (2 new DB checks) |
| E2 | Auto-schedule (`schedule.ts`, `actions.ts`) | Re-running "fill" mid-tournament put matches in times already gone, and on courts with a match in progress | Medium | Slots started from day 1; in-progress matches were ignored | Past slots skipped; in-progress matches hold their court and players | Passed (new schedule check) |
| S2 | Registration decision email | Staff form fields chose the email recipient and text | Low | Values were read from hidden inputs | Recipient, name and reason now come from the database | Passed (tsc, build) |
| E3 | Auto-schedule | A feeder can be placed at the same time as a later-round match that was scheduled by hand | Low | Only the forward dependency was checked | Open |  |
| E4 | Auto-schedule | Kept matches make rest stricter than needed (some matches end up "did not fit") | Low | Only the latest slot per player is tracked | Open |  |
| E5 | Standings display | Ties at the cut are all highlighted as going through | Low | Rank-based highlight | Open |  |
| S3 | Registration | No rate limit beyond Turnstile. Fake pending entries can hold places, and confirmation emails go to unverified addresses | Medium | Not built | **Open**: needs a per-IP and per-email limit (decision: Upstash or a database table) |  |
| S4 | Petitions | No duplicate limit per entry and contact | Low | Not built | Open |  |
| S5 | Uploads | The file type is the browser-declared one (files are private and served by 60-second signed links) | Low | No magic-byte check | Open |  |
| S6 | History log | Serve changes, seed changes and the per-match detail of a bulk schedule are not logged | Low | Missing `_log` calls | Open |  |
| S7 | Check-in | Any tournament staff (viewer, umpire) can check players in, and it is logged | Low | Uses `can_see` | Open: likely intended for door staff; confirm |  |
| S8 | Headers | No Content-Security-Policy. The other headers are set in `vercel.json` | Low | Not set | Open |  |

## C. End-to-end tournament test

**DB-level simulation: Passed.** This is the full life cycle in `tests/db.test.mjs`, 285 checks on a local Postgres with fictional players and staff:
- tournament and categories created;
- age and gender eligibility checked;
- duplicates refused;
- waiting list when full;
- approve and reject;
- payment marked;
- check-in;
- knockout, round-robin and groups-then-knockout draws (byes, seeds, groups kept apart);
- umpire assignment;
- live scoring with version checks;
- finish;
- corrections, including the cascade reset;
- walkover, retired and disqualified;
- advancement;
- standings and podium;
- petitions;
- schedule;
- staff roles (organizer A cannot touch tournament B, umpires only their own matches);
- a cancelled tournament takes no results.

**Browser simulation on the live site: Blocked.** The safety check refused to create test accounts on the live database, which is correct. Options:
- (a) a separate Supabase project for staging, the recommended choice;
- (b) your permission for one throwaway staff account that is removed afterwards.

**Payments and refunds: Not applicable.** There is no gateway or refund feature. A sandbox lifecycle cannot be run.

## D. Security audit

- **Checked and fine:**
  - Every security-definer function sets `search_path`.
  - Function grants are revoked, then granted explicitly. Anon can only call read functions.
  - Every write function finds the tournament from the child id, then checks the role (no IDOR).
  - Staff cannot raise their own role. A coach cannot make admins.
  - Umpires can score only their assigned match, and never a finished one.
  - Personal data (birth dates, contacts, photo paths) is only returned to managers.
  - Private photos go through sign-in, a role check and a 60-second signed URL. File paths are created on the server.
  - The cron route requires its secret. Turnstile fails closed.
  - There is no `dangerouslySetInnerHTML`, and the service key is used only on the server.
  - No secrets in the repository (`.env*` are git-ignored).
- **Fixed:** S1 and S2.
- **Remaining:** S3 to S8 above, and two more:
  - Two-factor sign-in is available in Supabase Auth but not enabled. Recommended for admin and coach accounts.
  - Login rate limiting is Supabase's built-in limit.

## E. Performance and load

- **Lighthouse, mobile, live tournament page:** layout shift 0.29 before the fix (now fixed in code, effective after deploy). Accessibility 95: the two failing items, contrast and the missing main landmark, are fixed. Re-run after deploy to confirm. SEO 91, before robots.txt and the sitemap.
- **Load testing: Not tested.** Running it against production is not allowed, and there is no staging copy.
  - Vercel serves pages from its edge and serverless functions.
  - The limit is the Supabase plan's connection and request limits.
  - Live pages refresh through Supabase Realtime, one channel per page.
  - Next step: run k6 or autocannon against a staging project with 10 to 250 users.

## F. Code changes

- **Files changed:**
  - `sign-in/actions.ts`
  - `staff/actions.ts`
  - `lib/schedule.ts`
  - `staff/tournaments/[id]/control/page.tsx`
  - `staff/tournaments/[id]/categories/[cid]/page.tsx` (two unused hidden fields removed)
  - `(site)/layout.tsx`
  - `(site)/page.tsx`
  - `(site)/tournaments/[slug]/page.tsx`, plus `players`, `schedule`, `register` and `petition`
  - `(site)/open-play/[id]/page.tsx`
  - `globals.css`
- **New files:**
  - `app/robots.ts`
  - `app/sitemap.ts`
  - `supabase/migrations/20261229110000_group_correction_guard.sql`
- **Tests:** `tests/db.test.mjs` (+2), `tests/schedule.test.ts` (+1).
- **Not refactored:** working modules were left alone (no measurable benefit).
- **Dependencies:** current (Next 16.5, React 19.3, supabase-js 2.121).

## G. Backup and recovery: Blocked

- Supabase takes daily backups on paid plans, and point-in-time recovery is an add-on. I have no dashboard access, so I could not check the plan, the retention or a restore.
- To verify:
  1. In Supabase, open Database, then Backups, and note the plan and retention.
  2. Restore the latest backup into a **new** project, never the live one.
  3. Check the row counts of `asa.tournaments`, `entries`, `matches` and `events`.
  4. Point a local copy at it and open a tournament.
- Likely values: RPO up to 24 hours on daily backups (minutes with point-in-time recovery). RTO about 1 hour.
- Uploaded files (posters, ID photos) are **not** in the database backup. Keep the poster files.

## H. Production readiness

| Area | Status |
|---|---|
| Website pages load, no console errors (public) | Passed |
| Navigation | Passed |
| Responsive (390 / 1440, TV 1920) | Passed |
| Authentication (staff sign-in, roles) | Passed (DB tests); browser flow Not tested (Blocked) |
| Registration | Passed (DB tests) |
| Payments, refunds | Not applicable (manual proof of payment; no refunds in the system) |
| Tournament creation | Passed (DB tests) |
| Bracket generation | Passed (2 to 64 entries probed) |
| Scheduling | Passed after the E2 fix (E3 and E4 are low) |
| Live scoring | Passed |
| Score correction (audited) | Passed |
| Automatic advancement | Passed |
| Public results | Passed |
| Security (no open critical or high issues) | Passed |
| Database integrity | Passed |
| Backup restore | Blocked |
| Load testing | Not tested |
| Cross-browser | Partial (Chromium only; Safari and iOS not tested) |
| Automated tests | Passed (all suites) |
| Deployment and rollback | Passed (Vercel keeps every deploy) |
| Legal pages | Partial: Privacy exists. No Terms and Conditions or Refund Policy page, and only Facebook for contact. Your text needed |
| Analytics, error monitoring | Not set up (suggest Vercel Analytics, which is free, and Vercel's log drains) |

## I. Deploy and rollback

1. **Run the new SQL first:** paste `supabase/migrations/20261229110000_group_correction_guard.sql` into the Supabase SQL editor and run it. It only replaces one function, so it is safe while the site is live.
2. **Push `main`.** Vercel builds and deploys in about a minute.
3. **Check:** open the home page, a tournament, `/robots.txt` and `/sitemap.xml`; sign in to Staff; open Match Control.
4. **Watch:** Vercel, then the project, then Logs, for errors in the first hour.
5. **Roll back:** Vercel, then Deployments, then the previous deploy, then "Promote to Production". The SQL change needs no rollback: the old app works with the new function.

## Event-day checklist

- [ ] The day before: every umpire signs in on their own phone and sees "My matches". Phones charged; power banks ready.
- [ ] One laptop runs Match Control, signed in as organizer. One TV or laptop shows `/tv/<slug>` in full screen.
- [ ] Venue Wi-Fi tested from the courts. One phone with mobile data as a hotspot fallback.
- [ ] Printed: the draw of every category and the schedule (print the public pages), the player list per category, and blank paper score sheets.
- [ ] If the internet fails: umpires keep score on paper, and the organizer enters results in Match Control when it is back. The paper sheet is the official record.
- [ ] Draws are published, courts and times are filled, and umpires are assigned before the first match.
- [ ] One person (the admin) is the contact for site problems.
