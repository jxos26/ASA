# Deployment and rollback guide

Hosting: Vercel (project linked to GitHub `jxos26/ASA`, branch `main`). Database: Supabase (schema `asa`). Domain: www.arimaosportsacademy.com (the bare domain redirects to www).

## Before deploying

1. `npm test`: all suites pass (scoring, serve, schedule, database).
2. `npx tsc --noEmit -p .`, `npx eslint src tests`, `npx next build`: all clean.
3. **Database first.** For each new file in `supabase/migrations/` that is not yet on live, oldest first:
   - Open the Supabase dashboard, then SQL Editor, and paste the whole file. Run it.
   - Every migration here replaces functions or adds columns. None of them deletes data. Old website code keeps working with the new functions, so the SQL can go first while the site is live.
   - For this audit: `20261229110000_group_correction_guard.sql`, then `20261229120000_abuse_limits.sql`.
4. Confirm each one ran, for example:

   ```sql
   select pg_get_functiondef('asa.file_petition(uuid,jsonb)'::regprocedure) like '%already have an open petition%';
   ```

## Deploy

- Merge or push to `main`. Vercel builds and promotes automatically (about 1 to 2 minutes).
- For a preview first, push a branch: Vercel builds a preview URL that uses the same (live) database, so be careful with test data.

## Verify

1. Home, Tournaments, a tournament page (categories grouped), Register (Age group and Level category lists show U10…, Level G…).
2. `/robots.txt` and `/sitemap.xml`.
3. Sign in to Staff: the dashboard, Match Control, a category page.
4. One umpire opens My matches.
5. Vercel, then the project, then Logs: no new errors for 30 minutes.

## Monitoring

- Vercel Logs (function errors) and Supabase Logs (database errors).
- Recommended: turn on Vercel Web Analytics and Speed Insights (free tier) for traffic and Core Web Vitals.

## Rollback

- **Website:** Vercel, then Deployments, then the last good deploy, then the "…" menu, then **Promote to Production**. It takes seconds and needs no rebuild.
- **Database:** these migrations need no rollback, because the old site works with the new functions. If a function itself must be reverted, re-run its previous definition from the older migration file (for example `_set_result` from `20261224000000_asa.sql`).
- **Code:** `git revert <commit>` on `main`, then push.

## Change record for this audit

Branch `audit-2026-12`:
- checkpoint commit `e7db3b5`;
- a follow-up commit with the registration grouping fix, the scorer interval banner, the standings tie fix, abuse limits (migration 120) and these documents.

Nothing is pushed or deployed until you say so.
