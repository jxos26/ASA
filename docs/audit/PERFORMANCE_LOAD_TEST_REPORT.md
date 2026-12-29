# Performance and load test report

## Page loading (measured)

Lighthouse 12 (mobile emulation, throttled), live site, tournament page, 29 December 2026:

| Measure | Result | Target | Notes |
|---|---|---|---|
| CLS | 0.29 | 0.1 or less | Fixed in code (the loading placeholder now fills the screen). Re-measure after deploy |
| Accessibility | 95 | - | The two failing items are fixed |
| Best practices | 100 | - | |
| SEO | 91 | - | robots.txt and sitemap added |

LCP, FCP, TTFB and INP were not captured in this run: the Lighthouse tool used here excludes the performance category. Measure them after deploy in Chrome DevTools (Lighthouse, Performance, Mobile), or in Vercel, then Speed Insights.

## How the site is built for speed

- **Rendering:** Next.js 16 partial prerendering. The page shell is static and served from Vercel's edge; tournament data streams in.
- **Images:** posters use `next/image` (resized, WebP or AVIF, lazy below the fold). Shared-link previews are generated at 1200×630.
- **Live updates:** Supabase Realtime, one channel per open page. A score change refreshes only that page's data.
- **Database:** every list is one or two queries per page (categories, entries and matches for a tournament). The registration-form query was checked: no N+1 queries. Indexes exist on the foreign keys used by the pages (`category_id`, `tournament_id`, `entry ids`).

## Load and concurrency: not tested

| Level | Status |
|---|---|
| 10 / 25 / 50 / 100 / 250 / 500 users | **Not tested** |

**Reason:** load tests must not run against production, and there is no staging copy yet.

**What limits capacity:**
- Vercel scales the website by itself.
- The real ceiling is the Supabase plan: database connections, Realtime concurrent connections (200 on Free, 500 on Pro by default), and egress.
- A full venue with about 200 phones on the live page fits a Pro plan.

**To test properly:**
1. Create a Supabase project for staging, apply the migrations, and seed a tournament with 32 categories.
2. Deploy a Vercel preview pointed at it.
3. Run k6: ramp 10, then 25, 50, 100 and 250 virtual users. The mix: 80% viewing the tournament page and TV board, 15% the schedule, 5% umpire score saves.
4. Record p95 response time, error rate, and Supabase CPU and connections at each step. Report the highest level with p95 under 1 second and errors under 1%.

**Concurrency correctness** is tested, not just assumed:
- Two devices saving the same match: the second is refused (version check).
- Two organizers approving at once: version checks.
- A scoring-rules change waits for in-flight saves (`for share` lock).
