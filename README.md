# Arimao Sports Academy

The website of Arimao Sports Academy (ASA), a badminton academy: the academy's story, its tournaments from registration to champions, live scores, and casual Open Play nights. Players never need an account; staff sign in.

## What it does

**For players, parents and visitors**
- Home, About and Privacy pages, with a gallery of academy moments.
- Tournaments: current and past, each with its categories, draws, group tables, schedule, live scores and champions.
- Online registration: eligibility (age, gender, singles or doubles) is checked as you register; a full category puts you on a waiting list; an email confirms. Optionally an ID photo, whose date of birth is read automatically for the organizer.
- A full-screen TV scoreboard for the venue, and live boards for Open Play.

**For staff** (`/staff`)
- Tournaments: details, registration window, status (draft, upcoming, registration open or closed, ongoing, completed, cancelled).
- Categories: singles or doubles, men, women, mixed or open, levels, ages, places, format (knockout, round robin, or groups then knockout).
- Registrations: approve, reject with a reason, withdraw, seeds, check-in on the day, ID photos.
- Draws: made by the database (seeds first, byes to the top seeds, groups balanced), checked as a draft, adjusted, then published; groups then go into a knockout with teams from one group kept apart.
- Match Control: courts and times (clashes refused), umpires, results, walkovers, retirements, disqualifications, and corrections with a reason.
- Umpires score only the matches assigned to them, on their phones (`/umpire`).
- Team: the administrator and coaches approve new staff accounts.
- Open Play: fair court rotation (fewest games played, then longest wait).

**Rules the database enforces** (so they hold whatever screen is used)
- Standard badminton scoring: best of three games to 21, win by 2, 30 caps. Impossible scores are refused.
- Winners move on by themselves; results never depend on someone's page being open.
- Changing a result that later matches depend on needs confirmation and resets those matches, so a wrong champion cannot appear.
- Every change is written in a history that cannot be edited or deleted, with who, when and why.
- Two people saving at once cannot overwrite each other: the second is told to reload.
- Champions and tables are worked out from the matches, never typed in.

## Technology

Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS 4 and shadcn/ui, Zod, Supabase (Postgres with row-level security, Auth, Storage, Realtime), Cloudflare Turnstile, Resend, Claude (ID photo reading), Vercel.

```
src/app/(site)/        public pages: home, about, tournaments, registration, open play, sign-in
src/app/staff/         staff area: tournaments, categories, Match Control, team, open play
src/app/umpire/        umpire match list and phone scoring screen
src/app/tv/            venue scoreboard
src/components/        shared screens (bracket, tables, match lines, forms) and ui/ (shadcn)
src/lib/               database access, scoring rules, formatting, email, anti-bot, ID check
src/content/gallery.ts the photo gallery on the home page
supabase/migrations/   the whole database in one file
tests/                 scoring rules and database tests
```

## Set up

1. **Supabase.** Create a project. In the SQL Editor, run each file in `supabase/migrations/` in name order (each is safe to run again). Then:
   - Project Settings → Data API → Exposed schemas: add `asa`.
   - Authentication → Users → Add user (tick Auto Confirm User) with your email, then run the lines at the end of the SQL file to make yourself the administrator.
2. **Settings.** Create `.env.local` (git ignores it) with these names. Only the `NEXT_PUBLIC_` values are sent to browsers; the rest stay on the server. Never commit `.env.local` or paste secret keys into chat.
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (Supabase → Project Settings → API Keys)
   - `NEXT_PUBLIC_SITE_URL` (the site address, for links in emails)
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (Cloudflare → Turnstile; required in production)
   - Optional: `RESEND_API_KEY` and `EMAIL_FROM` (emails), `ANTHROPIC_API_KEY` (reading ID photos), `CRON_SECRET` (daily photo clean-up)
3. **Run it.**
   ```
   npm install
   npm run dev        # http://localhost:3000
   npm test           # scoring rules + the database on an in-memory Postgres
   ```
4. **Vercel.** Import the repository, add the same settings under Project → Settings → Environment Variables, and add `CRON_SECRET` (any long random text) for the daily ID photo clean-up.

Optional parts switch off when their setting is empty: Turnstile (forms work without it only in development), Resend (no emails), Claude (ID photos are kept but not read), Sentry.

## Gallery

Put photos in `public/gallery/` (JPG, about 1600 px wide) and write their file names in `src/content/gallery.ts`.

## Security and privacy

- Staff sign in with Supabase Auth; the database checks every action, whatever the screen shows.
- Row-level security on every table. The public sees names, draws and scores only; dates of birth, contact details and ID photos are for the organizers of that tournament.
- ID photos are in a private bucket, opened through 60-second links, and deleted on the date each tournament sets (at most 30 days after the event).
- The secret Supabase key is used only on the server, for public registration (after the anti-bot check), ID photos and their clean-up.
