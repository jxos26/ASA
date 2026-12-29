# UI/UX audit report

Date: 29 December 2026. Site: Arimao Sports Academy (Next.js 16, Tailwind 4, shadcn). Brand kept as is: navy `#060642`, yellow, red, blue, green, purple; Archivo condensed headings; the court-floor banner. The technical audit is in [QA_AUDIT_REPORT.md](QA_AUDIT_REPORT.md).

## How it was checked

- Every public page screenshotted at **390 px** (phone) and **1440 px** (desktop), signed out, on a local copy of the site.
- **axe-core** (WCAG 2.0/2.1/2.2 A and AA) on every page, plus checks for sideways scrolling and tap targets under 24 px.
- **Lighthouse** (mobile) on the live tournament page.
- Staff, umpire, Match Control and TV pages were reviewed from the code and from earlier screenshots in this project. Fresh signed-in screenshots were **blocked**: creating a temporary admin account on the live database was refused, and that was correct. To capture them, sign in once in a test browser, or allow a throwaway staff account.

## Pages inspected

| Area | Pages |
|---|---|
| Public | Home, About, Tournaments, Privacy, Sign in, Sign up, Open Play |
| Tournament | Details (overview, categories, draw), Register, Find a player, Petition, Schedule |
| Live | TV board, TV per court, umpire scorer (code review) |
| Staff | Dashboard, Tournaments, Tournament manage, Category, Match Control, Registrations, Petitions, Team, Open Play (code review) |

## What already works well

- **Navigation:**
  - A clear public nav and footer.
  - Tournament tabs: Overview, Find a player, Schedule.
  - The staff area has a sidebar on desktop and a bottom bar on phones, with red counters for registrations, petitions and team.
- **Layout:**
  - No page scrolls sideways at 390 px.
  - The TV board fits 10 courts on one 1920 px screen and scrolls on phones.
- **Tournament page:**
  - Date, venue and fee tiles come first, followed by Register and Categories buttons and a countdown.
  - Each category card shows places taken, capacity and the minimum.
  - Benchmark players appear on the category page and the registration form.
- **Scorer:** full screen, big score buttons, undo, a confirmation before finishing, and the version check stops two phones from overwriting each other.
- **Roles:** each role sees only its own menu items, and the database refuses anything else.
- **Accessibility basics:** a skip link, `lang="en"`, labelled form fields, visible focus rings, and alt text on posters.

## Problems found

| # | Severity | Page | Problem | Status |
|---|---|---|---|---|
| U1 | High (a11y) | Tournament page | The status pill in the banner was light green on white (dark-theme colour on a white pill). It failed WCAG contrast. | **Fixed**: navy on white |
| U2 | High (a11y) | Tournament cards | "Registration open" green text on a green tint failed contrast. | **Fixed**: green token darkened to `#2F6317` |
| U3 | High (a11y) | Home gallery | White text on the red and blue tiles failed contrast, and the date line used 80% opacity. | **Fixed**: navy text, full opacity |
| U4 | Medium (a11y) | All public pages | There was no `<main>` landmark (the content was in a `div`). | **Fixed** |
| U5 | Medium (perf/UX) | Tournament page | Layout shift of 0.29 on phones (0.1 or less is good). The footer jumped down when the page finished loading. | **Fixed**: loading placeholders now fill the screen |
| U6 | Medium (mobile) | Footer, Find a player | Links were about 20 px tall, hard to tap. | **Fixed**: 36 to 40 px tap areas |
| U7 | Low (copy) | Category page | "If you play at their level or higher, this is not your category" ruled out the benchmark players themselves. | **Fixed**: "above their level" |
| U8 | Low (SEO) | Site | No `robots.txt` or sitemap (both 404). | **Fixed**: robots keeps out staff and umpire pages; the sitemap lists public tournaments |
| U9 | Medium (mobile) | Page banners | About 250 px of empty navy above the heading on phones (`PageHead`, a deliberate earlier choice). | **Open**: suggest a 360 px minimum on phones; your call |
| U10 | Medium | Tournament page, phones | 32 category cards in one long list. | **Fixed**: grouped under U10, U12, …, Beginners, Level G, …, with short card names ("Boys' Singles") inside each group |
| U11 | Low | Group standings | The "going through" highlight marked every team tied at the cut. | **Fixed**: a tie across the cut is not shaded, with a note "settled by seed, then by lot" |
| U12 | Low | Scorer | No prompt at the interval (11 points) or the end change in the deciding game. | **Fixed**: a yellow banner when the leader first reaches 11, plus "Players change ends now" in the deciding game |
| U15 | Medium | Registration form | Category lists grouped everything as "Other" (a broken pattern). | **Fixed**: U10 (born 2018 or later), …, Beginners, Level G, … (checked in a browser) |
| U13 | Info | Players | There is no player account or player dashboard. Players register without an account, by design. "Find a player" serves as their match lookup. | By design |
| U14 | Info | Staff | There is no separate scorekeeper role. The umpire scores. | By design |

## Verification after the changes

- axe: **0 violations on all 11 public pages**, at both widths. Before: home 1 rule (5 places), tournaments 1, tournament page 1.
- Sideways scrolling: none at 390 px.
- `tsc`, eslint and `next build` are clean. The tests pass (scoring, serve, schedule, 285 database checks).
- Screenshots, before and after: `C:\Users\jexos\AppData\Local\Temp\claude\570f43f990be4cf0\faed4b9c-5ef0-4d8f-99dd-9b8b7f4cce07\scratchpad\ux\before` and `C:\Users\jexos\AppData\Local\Temp\claude\570f43f990be4cf0\faed4b9c-5ef0-4d8f-99dd-9b8b7f4cce07\scratchpad\ux\after`. This is a temporary folder. Copy them out if you want to keep them.

## Before and after: the five key interfaces

| Interface | Before and after | Status |
|---|---|---|
| Tournament listing and details | `before/tournaments-*.png`, `before/t-open-*.png`, `after/t-open-*.png`, `after/categories-phone.png`, `after/register-*-phone.png` | Done |
| Admin dashboard | Captured signed in, at 1440 and 390 px. Phone number cards made compact | Done |
| Tournament management and bracket | Captured. Match Control was very heavy (B20): filter and 25-row cap added. The category page stacks into cards on phones. The management page has no sideways scrolling | Done |
| Staff management and assignments | Captured. The Team page on phones hid the role buttons: it now stacks into cards | Done |
| Referee and live scoring | My matches captured (empty state is clear). The scorer opens only for the assigned umpire, so the interval banner was not seen live. The unknown-match page is now branded | Partial |

Captured on 29 December 2026 with the administrator signed in (by the owner) in a test browser. I only viewed pages: nothing was saved, approved or scored. A leftover "Make the knockout now?" confirmation was dismissed, not accepted.

## Priorities

| Priority | Area | Expected improvement | Status |
|---|---|---|---|
| Critical | Broken workflows | None found in the public flows | - |
| High | Tournament pages | Readable status, contrast | Done (U1-U3) |
| High | Admin dashboard | Fresh signed-in review | Blocked (needs a test login) |
| High | Live scoring | Interval and end-change prompts | Done (U12) |
| Medium | Mobile | Tap targets, layout shift | Done (U5, U6); banner height open (U9) |
| Medium | Accessibility | Landmarks, contrast | Done |
| Medium | Tournament page | Group the 32 categories | Done (U10) |
| Low | Polish | Standings highlight | Done (U11) |
