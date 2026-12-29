# Security audit report

Reference: OWASP Top 10 (2021/2025) and ASVS level 1–2 where it applies. Method: a review of every migration (the last definition of each function), server action, route handler, the proxy, and the config. Fixes are retested with the database test suite (290 checks on a local Postgres). No secrets appear in this report, and none were opened during the review.

## Architecture in one paragraph

All writes go through Postgres functions in the `asa` schema (security definer, `search_path = ''`). Every table has row-level security, and grants are explicit. The website's server actions are thin: they pass the user's session to the function, and the function decides. Players register without an account. That goes through a server action with a Cloudflare Turnstile check, then the service-role function. Staff sign in with Supabase Auth (email and password), and their role lives in `public.staff`.

## Findings

| ID | Finding | Risk | Exploit condition | Remediation | Retest |
|---|---|---|---|---|---|
| S1 | Open redirect after sign-in | Medium | Victim follows a crafted sign-in link | `next` must be a site path without `//` or `\` | Fixed: tsc, build |
| S2 | Decision email recipient taken from the form | Low | An approved organizer edits hidden fields | The recipient and text are now read from the database | Fixed |
| S3 | Registration flooding | Medium | A bot that passes the captcha fills places with pending entries and sends mail to any address | 8 registrations per email per day (migration 120). **Still open:** a per-IP limit and email confirmation before a place is held | Partial: DB checks |
| S4 | Petition flooding | Low | Repeat petitions on one registration | One open petition per contact and registration; at most 10 open (migration 120) | Fixed: DB check |
| S5 | Upload type comes from the browser | Low | A non-image file is uploaded to the private bucket | Check the first bytes or re-encode | Open |
| S6 | History log gaps: serve, seed, bulk-schedule detail | Low | Hard to audit those changes | Add log calls | Open |
| S7 | Check-in by viewer-role staff | Low | A viewer changes check-in (it is logged) | `can_manage`, or keep it if door staff need it | Open (your decision) |
| S8 | No Content-Security-Policy | Low | Limits damage if an XSS ever appears (none found) | Start with report-only | Open |
| S9 | User ids visible (`created_by`, `umpire_id`); organizers see all staff emails in the umpire list | Info | - | Accept, or narrow later | Accepted |

No critical or high findings.

## Checked and found sound

- **SQL injection:** all access goes through PostgREST and functions with typed parameters. There is no string-built SQL in the app.
- **XSS:** React escaping everywhere, no `dangerouslySetInnerHTML`, and no HTML is built from user input.
- **CSRF:** Next.js server actions check the origin. There are no cookie-authenticated GET routes that change state.
- **Access control and IDOR:** each write function finds the tournament from the child id (category, entry, match, petition), then calls `_need_manager`. Tests prove that organizer A cannot act on tournament B.
- **Role escalation:** `public.staff` has RLS and no policies. Sign-up only records the role asked for. `decide_staff` blocks self-edits, and a coach cannot make or edit admins or coaches.
- **Score integrity:**
  - Only the assigned umpire or a manager can score.
  - A finished match can only be changed with a correction, which requires a reason.
  - Every score, finish, correction, walkover, reset, umpire assignment and schedule change is logged in `asa.events` with the user and the time. The log is append-only (triggers block update, delete and truncate).
  - Optimistic version checks stop two devices from overwriting each other.
- **Personal data:** birth dates, contacts and photo paths come back only from manager-checked functions. The public sees names and clubs only.
- **Files:** ID photos, proofs and petition pictures are in a private bucket. They are reached through sign-in, then a role check, then a 60-second signed URL. Paths are made on the server with random UUIDs.
- **Secrets:** `.env*` files are git-ignored. The service key is used only in server files, and nothing secret is prefixed `NEXT_PUBLIC_`.
- **Cron:** requires `CRON_SECRET` (fails closed).
- **Turnstile:** fails closed in production.
- **Headers (vercel.json):** HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy are set.
- **Passwords:** handled by Supabase Auth (bcrypt). Sign-up requires 10 or more characters.

## Roles tested (database level)

| Role | Can | Cannot (tested) |
|---|---|---|
| Public | See public tournaments, approved names, draws, scores; register and petition through the website | Read players, payments, petitions; call registration directly |
| Umpire | Score assigned matches | Score others' matches, change finished results, manage tournaments |
| Organizer | Manage their own or assigned tournaments | Touch other organizers' tournaments; make coaches or admins |
| Coach | Manage every tournament; approve staff below coach | Make admins or coaches |
| Admin | Everything, including deleting test registrations | Edit their own staff row |

There are no player or "scorekeeper" accounts. Players need no account, and umpires keep score.

## Recommended next steps

1. Turn on two-factor sign-in for admin and coach accounts: Supabase, then Auth, then MFA (TOTP).
2. A per-IP registration limit: an Upstash Redis free tier, or a small `asa.attempts` table.
3. A report-only CSP for a week, then enforce it.
