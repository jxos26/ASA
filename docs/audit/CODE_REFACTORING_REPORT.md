# Code and refactoring report

Approach: the `ponytail` skill (smallest correct change, root causes, no rewrites of working code). The codebase is small (about 4,100 lines of TSX plus SQL migrations) and consistent, so no large refactor was justified.

## Stack inventory

| Layer | What |
|---|---|
| Frontend | Next.js 16.5 App Router (cache components, partial prerendering), React 19.3, Tailwind 4, shadcn/Base UI, lucide icons |
| Backend | Next.js server actions and route handlers (thin), Supabase Postgres `asa` schema with security-definer functions and RLS |
| Auth | Supabase Auth (staff only). Players need no account |
| Storage | Supabase buckets: `posters` (public), `id-photos` (private) |
| Email | Resend |
| Anti-bot | Cloudflare Turnstile |
| AI | Anthropic SDK: advisory check that an ID photo matches the name and birth date |
| Hosting | Vercel (cron for photo clean-up) |
| Tests | Node test scripts: scoring, serve, schedule (pure TS) and `db.test.mjs` (PGlite, every migration) |

## Changes in this audit

| File | Change | Why |
|---|---|---|
| `src/lib/format.ts` | `splitCategory()` | One correct copy of the category-name split (it was broken and private to the registration page) |
| `src/app/(site)/tournaments/[slug]/register/page.tsx` | Uses `splitCategory` | Fixes B1 |
| `src/components/tournament-parts.tsx` | Categories grouped by age group or level, with short names | Long lists on phones |
| `src/components/standings-table.tsx` | Tie at the cut not shaded | B8 |
| `src/app/umpire/[id]/scorer.tsx` | Interval and end-change banner | B9 |
| `src/app/(site)/sign-in/actions.ts` | Stricter `next` check | S1 |
| `src/app/staff/actions.ts` | Decision email from the database; scheduler gets "now" and in-progress matches | S2, B4 |
| `src/lib/schedule.ts` | `from` parameter: never schedule into the past | B4 |
| `src/app/staff/tournaments/[id]/control/page.tsx` | Confirm box for group corrections | B3 |
| `src/app/staff/tournaments/[id]/categories/[cid]/page.tsx` | Two unused hidden fields removed | Dead code after S2 |
| `src/app/(site)/layout.tsx`, `page.tsx`, the tournament pages, `globals.css` | `<main>`, contrast, tap targets, full-height loading placeholders | Accessibility, layout shift |
| `src/app/robots.ts`, `src/app/sitemap.ts` | New | SEO |
| `src/app/staff/tournaments/[id]/control/page.tsx` | Filter and 25-row cap | B20, event-day speed |
| `src/lib/utils.ts` (`STACK_CELL`), the staff category page, `staff/team/page.tsx` | Tables stack into cards on phones | B21 |
| `src/app/not-found.tsx` | New, branded | B22 |
| `src/app/staff/page.tsx` | Compact number cards on phones | B23 |
| `supabase/migrations/20261229110000_group_correction_guard.sql` | `_set_result` guard | B3 |
| `supabase/migrations/20261229120000_abuse_limits.sql` | `register_entry` and `file_petition` limits | S3, S4 |
| `tests/db.test.mjs`, `tests/schedule.test.ts` | +8 checks | Each fix leaves a test behind |

## Quality findings

- **Duplication:** the category split existed only once, but it was broken. It is now shared. No other meaningful duplication was found.
- **Dead code:** two hidden form fields (removed).
- **Dependencies:** current versions, and none unused that I found (`cn` is used, through `src/lib/utils.ts`).
- **Error handling:** database errors come back as readable messages (`explain()`), and the scorer shows "Not saved yet" with a reload button for stale data.
- **Line endings:** the repo mixes CRLF and LF files. Git normalizes them, but a `.gitattributes` with `* text=auto eol=lf` would stop noisy diffs.

## Remaining technical debt

The scheduler edge cases B14 and B15, the history-log gaps S6, a CSP (S8) and the upload byte check (S5). All are low risk and listed in `BUG_TRACKER.md`.
