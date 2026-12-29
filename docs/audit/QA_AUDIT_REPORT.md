# QA audit report

Date: 29 December 2026. Scope: the whole repository (`jxos26/ASA`) and the live site www.arimaosportsacademy.com.
Skill: the `ponytail` skill was available and was followed (smallest correct fix at the root cause, one test left behind per fix, no rewrites of working code).

## Documents

| Document | Contents |
|---|---|
| [BUG_TRACKER.md](BUG_TRACKER.md) | Every bug: severity, root cause, fix, verification |
| [SECURITY_AUDIT_REPORT.md](SECURITY_AUDIT_REPORT.md) | OWASP review, roles, findings, retests |
| [TOURNAMENT_E2E_TEST_REPORT.md](TOURNAMENT_E2E_TEST_REPORT.md) | The full mock tournament |
| [UI_UX_AUDIT_REPORT.md](UI_UX_AUDIT_REPORT.md) | Visual and usability audit, screenshots |
| [PERFORMANCE_LOAD_TEST_REPORT.md](PERFORMANCE_LOAD_TEST_REPORT.md) | Lighthouse, load-test plan |
| [CODE_REFACTORING_REPORT.md](CODE_REFACTORING_REPORT.md) | Stack inventory, files changed, debt |
| [BACKUP_RECOVERY_REPORT.md](BACKUP_RECOVERY_REPORT.md) | Backup status and restore steps |
| [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) | PASS / FAIL / BLOCKED per criterion |
| [DEPLOYMENT_ROLLBACK_GUIDE.md](DEPLOYMENT_ROLLBACK_GUIDE.md) | Deploy, verify, roll back |

## Baseline (before changes)

- **Tests:** all passing (282 DB checks, plus the scoring, serve and schedule suites). `tsc`, eslint and build were clean.
- **Inventory:**
  - 13 public routes (home, about, privacy, sign-in, sign-up, open play, tournaments list, tournament, register, petition, players, schedule).
  - 11 staff routes (dashboard, tournaments, manage, category, Match Control, registrations, petitions, team, open play).
  - The umpire list and scorer, and TV boards per tournament and per court.
  - Route handlers: ID-photo and petition-photo links, poster upload, and the photo clean-up cron.
- **Roles:** admin, coach, organizer, umpire (staff accounts), plus the public. There are no player accounts or scorekeeper role, by design.
- **Formats:** knockout, round robin, groups then knockout. There is no double elimination or Swiss.
- **Payments:** manual proof of payment, marked by staff. There is no gateway or refund feature.
- **Bugs found:** 23 issues (0 critical, 1 high, 8 medium, 14 low). The high one is Match Control slowing down with hundreds of matches, found in the signed-in review. See BUG_TRACKER.

## Outcome

- **Fixed and verified:** 17 issues, including:
  - the broken registration grouping;
  - the open redirect;
  - group corrections after the knockout;
  - scheduling into the past;
  - registration and petition flooding;
  - accessibility;
  - layout shift;
  - SEO files;
  - the scorer interval prompt;
  - the standings tie highlight;
  - Match Control speed;
  - staff tables on phones;
  - a branded not-found page.
- **Open:** 6 low items, plus the per-IP registration limit.
- **Tests now:** 290 DB checks (+8), plus all other suites. All pass.
- **Blocked:** backup restore and load testing (each needs your access or a staging project). The staff screens were reviewed signed in by the owner.

## Event-day checklist

- [ ] **The week before:** run migrations, deploy, and do one test restore of the backup. Every umpire signs in on their own phone and sees "My matches".
- [ ] **The day before:**
  - Draws published; courts and times filled (auto-schedule); umpires assigned.
  - Manual database backup (or CSV export of matches and events).
- [ ] **Devices:**
  - One laptop for Match Control (organizer).
  - One TV or laptop on `/tv/<slug>` in full screen.
  - Umpire phones charged; power banks and extension cords ready.
- [ ] **Network:** venue Wi-Fi tested from the courts. One phone with mobile data as a hotspot fallback.
- [ ] **Paper:**
  - The draw of every category and the schedule (print the public pages).
  - The player list per category for check-in.
  - Blank score sheets, one per court, plus spares.
- [ ] **If the internet fails:**
  - Umpires score on paper; the paper sheet is the official record.
  - The organizer enters results in Match Control when the connection is back.
  - Announce the next matches by voice from the printed schedule.
- [ ] **Support:** the admin is the single contact for site problems, with Vercel and Supabase logins at hand.
- [ ] **Each evening:** a backup or export; check for open petitions and pending corrections.
