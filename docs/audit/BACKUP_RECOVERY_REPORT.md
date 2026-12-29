# Backup and recovery report

**Status: BLOCKED.** Verifying backups needs the Supabase dashboard, which this audit could not access. No restore was attempted, and the live database was never touched.

## What exists

- **Database:** Supabase backs up projects daily on paid plans (Pro keeps 7 days). Point-in-time recovery is a paid add-on. The Free plan has no downloadable backups. **Check which plan the project is on.**
- **Schema:** every table, function and permission is in `supabase/migrations/` in git. The schema can be rebuilt from scratch at any time, and the test suite does exactly that on every run.
- **Files:** posters and ID photos are in Supabase Storage and are **not** included in database backups. ID photos are deleted after each event on purpose (privacy). Keep the poster originals.
- **History:** `asa.events` holds every score, correction and decision, so results can be rebuilt from the log if needed.

## How to verify (about 30 minutes)

1. In Supabase, open the project, then Database, then Backups. Note the plan, the last backup time and the retention.
2. Create a **new** project (never restore over the live one) and restore the latest backup into it. Alternatively, run `pg_dump` against live and `psql` into the new project.
3. In the new project's SQL editor, count rows:

   ```sql
   select (select count(*) from asa.tournaments) t, (select count(*) from asa.entries) e,
          (select count(*) from asa.matches) m, (select count(*) from asa.events) ev;
   ```

   Compare with the same query on live.
4. Point a local copy of the site at the new project (`.env.local`) and open a tournament, its draw and Match Control.
5. Write the date and result here. The backup counts as verified only after step 4 works.

## Likely RPO and RTO

| | Daily backups | With point-in-time recovery |
|---|---|---|
| RPO (data that could be lost) | Up to 24 hours | A few minutes |
| RTO (time to be back) | About 1 hour (restore, then point Vercel's environment variables at the new project, then redeploy) | About 1 hour |

## On tournament day

Take a manual backup the evening before and after each playing day:
- `pg_dump`, or the dashboard's backup button;
- or at least export the `asa.matches` and `asa.events` tables as CSV from the Table Editor.

The paper score sheets are the fallback record.
