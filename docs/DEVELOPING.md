# Developing Nikl

> For a developer joining the project. Matches the code at the end of **week 10 (4 Dec 2026)**.
> What the product does, in plain words: [FEATURES.md](FEATURES.md). Why things are the way they are: [DECISIONS.md](../DECISIONS.md) (IDs like `T24` below point there).

## 1. Quick start

Setup steps live in [README.md](../README.md#setup), so they aren't repeated here. In short: Node 20+ (24 recommended), Docker Desktop, `corepack enable`, `pnpm install`, `pnpm db:start`, then copy the values you need from [`.env.example`](../.env.example) into `apps/web/.env.local` and `apps/mobile/.env`.

**Read these two files before writing code.** Both frameworks are newer than most tutorials:

- [`apps/web/AGENTS.md`](../apps/web/AGENTS.md): this is Next.js 16 with Cache Components. APIs differ from older versions; read the matching guide in `apps/web/node_modules/next/dist/docs/` first.
- [`apps/mobile/AGENTS.md`](../apps/mobile/AGENTS.md): Expo SDK 58. Check the versioned Expo docs, and add packages with `npx expo install`.

### Most-used commands (from the repo root)

| Command | What it does |
|---|---|
| `pnpm dev:web` | Website at http://localhost:3000 |
| `pnpm dev:mobile` | Expo dev server for Nikl's development build (has the map) |
| `pnpm dev:mobile:go` | Same, for Expo Go (no native map: Explore shows the list) |
| `pnpm db:start` / `pnpm db:stop` | Start / stop local Supabase in Docker. Start applies migrations and `seed.sql`. |
| `pnpm db:reset` | Rebuild the local database from migrations and seed |
| `pnpm db:types` | Regenerate `packages/supabase/src/database.types.ts` from the local database |
| `pnpm db:test` | pgTAP database tests in `supabase/tests` |
| `pnpm db:accounts` | Test logins for every kind of account on the local database (see "Test logins" below) |
| `pnpm db:loadtest` | Overselling test (T38): 300 test people, 320 booking attempts from 40 connections at once (pgbench in the database container); local database only, cleans up after itself (`scripts/oversell-test.mjs`) |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Every workspace, through Turborepo |
| `pnpm build` | Production build of the website |
| `pnpm dev:payments` | Run the Edge Functions locally (`supabase functions serve --env-file supabase/functions/.env`), needed for paying, refunds and pushes; see "Testing payments locally" and "Testing push locally" |

Supabase Studio (table viewer and SQL editor) runs at http://127.0.0.1:54323 while the database is up.

### Environment variables (names only; never commit values)

| File (git-ignored) | Variables |
|---|---|
| `apps/web/.env.local` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_MAPBOX_TOKEN` (public `pk.` token), `NEXT_PUBLIC_POSTER_AI_ENABLED`, optional `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST` (analytics, T36; empty = off), optional `NEXT_PUBLIC_APP_STORE_URL` (the Play Store link; when set, **Open app** sends people without the app there; D24) |
| `apps/mobile/.env` | `EXPO_PUBLIC_SUPABASE_URL` (locally `http://localhost:54321`), `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_MAPBOX_TOKEN`, `EXPO_PUBLIC_SITE_URL` (leave empty until the domain is live), `EXPO_PUBLIC_WEB_URL` (the website that hosts the pay page; locally `http://localhost:3000`), optional `EXPO_PUBLIC_POSTHOG_KEY` and `EXPO_PUBLIC_POSTHOG_HOST` (T36). While developing, the app swaps a local address (localhost, 127.0.0.1 or a private Wi-Fi address) for the address the phone used to reach the dev server (`lib/dev-host.ts`, `onDevMachine`), so a new Wi-Fi needs no edit: restart the dev server and scan its new QR code. After editing this file, start the dev server once with `--clear` (values are built into the app). |
| `supabase/functions/.env` | `ANTHROPIC_API_KEY`, or `POSTER_AI_MOCK=true` for sample answers; optional `POSTER_AI_MODEL`, `POSTER_AI_DAILY_LIMIT`. Payments: `PAYMENTS_MODE` (`mock` locally; unset = off), and for `razorpay` mode `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Push: `PUSH_MODE` (`log` locally, `expo` for real; unset = off), `CRON_SECRET` (shared with the database's Vault secret `nikl_cron_secret`), optional `EXPO_ACCESS_TOKEN`. On hosted projects these are Supabase secrets |

Missing values (or the `replace-with-…` placeholders) count as "not connected": public pages and app screens show an empty state, and the login screens say which file to fill in.

### Test logins and admin rights (local only)

- **`pnpm db:accounts`** (`scripts/test-accounts.mjs`) makes the three test logins (user, organizer, Nikl admin) and sample data, on the local database only. It also lays out the sample events from today (`refreshDemoDates`: the `seed.sql` events and Nikl Test Club's, each event's dates moved together, times of day and bookings kept; a few are tonight, the Sunday Flea Market is on right now, the rest run to the weekend after; a date that would already have started goes to the next day), keeps "Last Week's Jam Session" six days ago, moves posts, comments and Moments forward together so the newest of them is an hour old, keeps one copy of each Nikl Test Club event the script made (`tidyTestClub`; events made or duplicated by hand are left alone), and removes test logins earlier versions made. **Run it on the morning of a demo.** The plan of days is `SEED_DAYS` and `TEST_CLUB_DAYS` at the top of the script. Every number's code is **123456** (they're in `supabase/config.toml`, `[auth.sms.test_otp]`; no SMS is sent). Safe to run again; run it after every `pnpm db:reset`. New numbers in `config.toml` need `supabase stop` then `supabase start`.

| Number | Username | What it is |
|---|---|---|
| 70000 00002 | `test.user` | **User**: a paid ticket for Rooftop Indie Night, an RSVP for the Sunrise Run, a past checked-in event (City Passport), saves, follows, a "Your plans" story |
| 70000 00001 | `test.organizer` | **Organizer** of **Nikl Test Club** (7 events: free, paid, weekly, women-only, a draft, a past one; posts and a story) and the sample **Patia Pacers**: switch between them on You |
| 98765 43210 | (yours) | **Nikl admin**: approves clubs, checks posts and profiles, refunds, features events |

- **Three kinds of account (P45): user, organizer, Nikl admin.** One login for all. An **organizer** is a user who is an active member of a club (`club_members`); every organizer can do everything for that club. The database keeps `owner` for the person who created the club (only so they can't be removed) and `admin` for everyone they add; `checkin` is no longer allowed (`club_members_organizers` check). A **Nikl admin** is in `platform_admins`, added by hand. A person with no username hasn't finished sign-up yet. The test numbers (70000 0000x) are kept apart from the ones the database tests use (90000 000xx); 99999 99999 is a spare brand-new number for trying sign-up.
- Making another number a Nikl admin by hand (Studio's SQL editor; Auth stores phones without the `+`): `insert into public.platform_admins (user_id) select id from auth.users where phone = '91XXXXXXXXXX';`

- The review switch (`app_settings.moderation_mode`) starts as `review` after every reset, so people's photo posts wait in `/admin/moderation` until you approve them.

## 2. Repo map

```
apps/web/            Next.js 16 website, organizer dashboard and Nikl admin
apps/mobile/         Expo SDK 58 app (Expo Router), Android first
packages/tokens/     Colours, type, spacing; one accent (Nikl pink)
packages/utils/      Money, IST dates, phones, categories and areas, Explore time windows, map, story-viewer and booking helpers, CSV (guest list export) (+ Vitest)
packages/validation/ Zod schemas for forms (+ Vitest)
packages/supabase/   Client factory, phone-OTP helpers, generated database types
supabase/            config.toml, migrations/, tests/, functions/, seed.sql
prototype/           Clickable HTML prototypes (nikl-social.html is the chosen direction)
docs/                FEATURES.md and DEVELOPING.md (these guides)
.github/workflows/   ci.yml
PLAN.md  DEV_PLAN.md  DECISIONS.md  NEXT_STEPS.md  README.md
```

Shared packages ship TypeScript source with no build step. The web app compiles them (`transpilePackages` in `next.config.ts`); Metro does it for the app. Keep them free of React, Next and Expo imports.

### `apps/web`

`next.config.ts` turns on `cacheComponents` and `partialPrefetching`, and in development allows private addresses (`allowedDevOrigins`: `192.168.*.*`, `10.*.*.*`, `172.*.*.*`) so a phone on the same Wi-Fi or hotspot can open the dev site. `src/proxy.ts` is Next 16's renamed middleware: it only refreshes the Supabase session cookie on `/organizer`, `/admin` and `/account` (and everything under them), `/tickets` and `/e/<slug>/book`. It is not an auth gate; pages check the user themselves.

| Route | Files in `src/app/` | Notes |
|---|---|---|
| `/` | `page.tsx` | Featured row (`getFeatured`: `featured_event_ids` over the cached explore rows; only when something is featured), weekend picks (cached) and category tiles |
| `/explore` | `explore/page.tsx`, `explore-view.tsx` | Server passes cached rows; the client filters, searches and switches Map/Grid |
| `/e/[slug]` | `e/[slug]/page.tsx` | Cached event; `generateStaticParams` prerenders up to 20; Open Graph metadata; Book / RSVP link |
| `/e/[slug]/book` | `e/[slug]/book/page.tsx`, `book-form.tsx`, `waitlist-box.tsx` | `requireUser`; no username or birth year → `/account/setup?next=…`. Client form: date chips, ± per tier, promo, live price (`quote_booking`, debounced), the "I'm a woman" box on women-only events (P28), then `hold_booking` with a fresh idempotency key → `/tickets?booked=1` (free) or `/pay/<token>`. A full date (no spots, or every on-sale ticket type sold out) shows `WaitlistBox` instead: `waitlist_status`, `join_waitlist`, `leave_waitlist` |
| Link previews | `e/[slug]/opengraph-image.tsx`, `c/[handle]/opengraph-image.tsx`, `lib/share-card.tsx` | 1200×630 PNG from `next/og` `ImageResponse` (T35): the poster when it's JPEG or PNG under 4 MB (fetched with a 4 s limit), else a category tile; title, next date, place, club, the Nikl name. Uses the cached `getEventBySlug` / `getClubByHandle` |
| `/pay/[token]` | `pay/[token]/page.tsx`, `pay-view.tsx` | No login (P25). Reads `booking_for_payment`, calls the `payments` function (`start`, then Razorpay Checkout + `verify`, or the mock buttons + `mock_pay`). `?return=` accepts only `nikl://` / `exp(s)://` links (back to the app) |
| `/tickets` | `tickets/page.tsx`, `actions.ts` | `my_bookings`: waiting for payment; upcoming with a QR code per ticket (`components/ticket-qr.tsx`) and **Cancel RSVP** for free bookings (`cancelRsvpAction` → `cancel_rsvp`); cancelled and refunded with the refund state; past |
| `/c/[handle]` | `c/[handle]/page.tsx` | Cached club, its upcoming events and approved posts |
| `/login` | `login/login-form.tsx` | Phone OTP in the browser; `?next=` only accepts same-site paths |
| `/account` | `account/account-view.tsx` | Still reads the session in the browser (T10); links to Tickets and profile set-up; **Your data**: "Download my data" (`my_data` → a JSON file) and a link to delete the account |
| `POST /api/refresh` | `api/refresh/route.ts` | The app calls it after an organizer changes something (P47): checks the bearer login, needs an active club membership, then `revalidateTag("events" and "posts", "max")` |
| `/account/delete` | `account/delete/page.tsx`, `delete-view.tsx` | What's deleted and kept (P41); logged out: a login link back here; logged in: type "delete" → `functions.invoke("account")` → local sign-out → `/account/deleted` |
| `/privacy`, `/terms`, `/refund-policy` | `privacy/page.tsx`, `terms/page.tsx`, `refund-policy/page.tsx` | P43, in `components/legal-page.tsx`; the business name, grievance officer and date are in `lib/legal.ts` |
| Errors | `error.tsx`, `global-error.tsx`, `not-found.tsx` | Calm "Something went wrong" with Try again (details only in the console) |
| `/account/setup` | `account/setup/page.tsx`, `setup-form.tsx` | Web profile set-up: `profileSetupSchema`, then `complete_profile`; `?next=` same-site paths only |
| `/organizer` | `organizer/page.tsx`, `create-club-form.tsx`, `insights-panel.tsx`, `money-panel.tsx`, `team-panel.tsx`, `add-member-form.tsx` | Dashboard: club status, events, Insights (`club_insights`, D23), Money (`club_money`, owners and admins), live stories, posts, Team (`club_members` + `add_club_member` / `remove_club_member`); admin banners (club reviews, refunds needing a look, moderation queue count) |
| `/organizer/events/new` | `organizer/events/new/event-form.tsx`, `events/audience-inputs.tsx` | New event (poster, dates, repeats, venue pin, tickets, age limit and tags) |
| `/organizer/events/[id]` | `page.tsx`, `edit-event-form.tsx`, `edit-date-form.tsx`, `event-pin-form.tsx`, `promo-form.tsx` | Manage one event; **Edit date** per upcoming date (`updateDateAction` → `update_event_date`; tiers as JSON in a hidden field); **Duplicate** (`duplicateEventAction` → `duplicate_event`, then `?copied=1`); "How it's doing" (`event_stats`: views, last 7 days, saves, bookings, check-ins; T37); a guest list link per date; cancelling asks first (`components/confirm-submit.tsx`) because it refunds everyone; Promo codes panel for owners and admins |
| `/organizer/events/[id]/guests/[occurrenceId]` | `page.tsx`, `desk-check-in.tsx`, `message-form.tsx`, `export/route.ts` | Messages (`sendDateMessageAction` → `send_date_message`; `date_messages`), the Waitlist (`waitlist_for_date`), **Download CSV** (`export/route.ts`: GET, `guest_list` → `guestListCsv`, 401 / 403 / 404), `guest_list` grouped by booking, the waitlist size (`waitlist_status`), search (`?q=`), desk check-in by code (`deskCheckInAction` → `check_in`), per-ticket Check in / Undo, Refund or Cancel RSVP for owners and admins (`refundBookingAction` → `refund_booking`, then `kickRefunds`) |
| `/organizer/posts/new` | `organizer/posts/new/post-form.tsx` | New club post |
| `/organizer/stories/new` | `organizer/stories/new/page.tsx`, `story-form.tsx` | New club story: photo to `post-media`, optional event (club's upcoming published events) |
| `/admin/clubs` | `admin/clubs/page.tsx`, `review-club-form.tsx` | Nikl admin review queue for club pages |
| `/admin/moderation` | `admin/moderation/page.tsx`, `moderate-form.tsx` | Review switch, posts and stories to check (with photos), profile photos and bios to check (`pending_profiles`; `moderateAction` → `moderate_profile`, deleting a declined photo), reports about people, clubs and events |
| `/admin/featured` | `admin/featured/page.tsx` | `admin_featured`; feature an upcoming event for 3, 7, 14 or 30 days (`featureEventAction` → `feature_event`), stop featuring (`unfeatureEventAction`); both `updateTag("events")` (P38) |
| `/admin/refunds` | `admin/refunds/page.tsx` | `admin_refunds`; **Send now** (`sendRefundsAction`) and **Send again** for failed ones (`retryRefundAction` → `retry_refund`) |

The admin pages share `components/admin-nav.tsx` ("Club pages" · "Moderation" · "Refunds" · "Featured").

Key modules:

- **`src/lib/public-data.ts`**: server-only, cached public reads with the publishable key and **no cookies**, so the result is the same for everyone. `getUpcomingEvents` (`explore_events`), `getWeekendPicks`, `getEventBySlug`, `getClubByHandle`, plus the prerender lists. Each uses `"use cache"`, `cacheLife("minutes")` and `cacheTag(...)` with the tags `events`, `clubs`, `posts`, `event:<slug>` and `club:<handle>`. Time checks happen inside the cached function, so pages don't read the clock while prerendering.
- **`src/lib/auth.ts`**: `getCurrentUser()` (calls `connection()`, verifies with `auth.getUser()`; call it inside `<Suspense>`), `requireUser(returnTo)` (redirects to `/login?next=…`), `isPlatformAdmin()`.
- **`src/lib/supabase/server.ts`** (cookie-based client for Server Components and actions) and **`client.ts`** (browser client; `null` when env values are missing).
- **`src/app/organizer/actions.ts`**: server actions. `createClubAction` → `create_club`; `createEventAction` (Zod `eventFormSchema`) → `create_event`; `updateEventAction`; `setEventStatusAction` (publish / draft / cancel / restore; cancelling is cascaded to future dates by the `event_cancelled` trigger, restoring brings back future dates; publishing sets `published_at`); `setOccurrenceStatusAction` (cancelling a date refunds its bookings through the `occurrence_cancelled` trigger; both call `kickRefunds`); `deleteDraftAction`; `setEventPinAction` → `set_event_pin`; `createPostAction` → `create_club_post`; `deletePostAction` (also removes the photo files); `createStoryAction` → `create_club_story` (checks the photo path is in the caller's folder first); `deleteStoryAction` (table delete under RLS, then removes the photo); `createPromoAction` (insert into `promo_codes` under RLS; ₹ → paise, end date = 23:59:59 IST) and `setPromoActiveAction` (update `active`). Week 7: `deskCheckInAction`, `checkInTicketAction`, `undoCheckInAction`, `refundBookingAction`, `addTeamMemberAction`, `removeTeamMemberAction`; `describeCheckIn` turns a `check_in` result into the words the door sees. Post and event actions finish with `updateTag("events")` or `updateTag("posts")`, plus `refresh()` where the page stays open. Story actions redirect back to the dashboard (no public web page shows stories).
- **`src/app/admin/actions.ts`**: `reviewClubAction` → `review_club`, then `updateTag("clubs")` and `updateTag("events")`. `moderateAction` → `moderate_content`, then deletes the returned photo paths from `post-media` and calls `updateTag("posts")`. `resolveReportAction` → `resolve_report`. `setModerationModeAction` → `set_moderation_mode`. `sendRefundsAction` and `retryRefundAction` (refunds).
- **`src/lib/analytics.ts`**: the browser's analytics (T36): `deviceId()` (random, `localStorage` key `nikl:device`), `analyticsAllowed()` / `setAnalyticsAllowed()` (`nikl:analytics:off`; the account page's "Share anonymous usage data"), `track(event, props)` (flushes on `pagehide`). `components/event-view.tsx` counts the event page view (`record_event_view`, then `event_viewed`); the Save and Follow buttons, share buttons, booking form and pay page track their events.
- **`src/lib/errors.ts`** (`dbErrorMessage`, `fieldErrorsFrom`, `ActionResult`), **`src/lib/media.ts`** (`postMediaUrl`, `POST_MEDIA_PATH`) and **`src/lib/refunds.ts`** (`kickRefunds`: asks the `payments` function to send queued refunds with the signed-in user's token; failures only log, the refund stays queued).
- **Counts:** the dashboard and Follow button read `follower_count` and `like_count` (one number each) rather than counting rows. Follow and like rows are public again (P19, week 7).
- **Components:** `events-map.tsx` (mapbox-gl; pins are real buttons), `pin-picker.tsx`, `poster-picker.tsx` (uploads to `posters` or `post-media` as `<user id>/<uuid>.<ext>`; used for posters, post photos and story photos), `social-buttons.tsx` (Follow and Save load the viewer's own state and the follower count in the browser, on top of the cached page), `ticket-qr.tsx` (QR code as one SVG path from `qrSvgPath`), `confirm-submit.tsx` (submit button that asks first), `share-button.tsx`, `event-card.tsx`, `organizer-ui.tsx`, `site-header.tsx`, `form-field.tsx`.
- **Phones and laptops (D24):** `components/tab-bar.tsx` (bottom icon tabs on phones; hidden on `/organizer`, `/admin`, `/login`, `/pay`, event pages and account set-up or delete; renders a spacer), `components/open-app.tsx` (`AppBanner`, closable, remembered in `localStorage` `nikl:app-banner-closed`; `OpenAppButton`; both open `nikl://<same path>` and fall back to `NEXT_PUBLIC_APP_STORE_URL` when set). The layout puts `AppBanner` above the page and `TabBar` after it. Phone styles live in the D24 block at the end of `globals.css` (under 768 px: `.hide-sm`, `.feed`, `.cat-chip`, `.book-cta` fixed at the bottom, `.club-profile`); laptops get `.wrap` at 1240 px from 1280 px wide. The site header shows a top menu on laptops and **Open app** on phones.
- **`src/app/globals.css`**: colour values are copied from `packages/tokens` by hand. Change both together.

### `apps/mobile`

`app.json` sets the scheme `nikl`, the Android package `app.nikl`, the config plugins (`expo-router`, `expo-splash-screen`, `expo-sqlite`, `@rnmapbox/maps`, `expo-image-picker` with the photo-permission text, `expo-camera` with the camera text and the microphone off, `expo-notifications` with the accent colour, the `default` channel and the monochrome icon), typed routes, the React Compiler and the EAS project ID. `eas.json` has the **development**, **preview** and **production** build profiles (T26).

Round 19 (D23) added `expo-file-system` (~58.0.16) for the guest list export; Expo Go already contains it. Week 5 added three native libraries: `expo-image-picker`, `expo-image-manipulator` and `expo-crypto`; week 7 added `expo-camera` (~58.0.14), `expo-haptics` (~58.0.8) and `react-native-svg` (15.16.0); week 8 added `expo-notifications` (pinned at 58.1.9: newer patches were under two weeks old, so `expo-doctor` may say it expects ~58.1.11 until then). Expo Go already contains them. A development build made before week 7 doesn't, so it must be rebuilt (T26); `app.json` now also asks for the camera.

Package age rule: pnpm refuses package versions younger than about two weeks (supply-chain safety), so `expo-doctor` may flag fresh Expo patch releases (e.g. expo 58.1.0, expo-crypto 58.0.9 in late Nov 2026). Update them with `npx expo install --fix` once they're old enough; never add `minimumReleaseAgeExclude` entries to get around it.

| Screen | File in `src/app/` | Notes |
|---|---|---|
| Tab bar | `(tabs)/_layout.tsx` → `components/app-tabs.tsx` | Native tabs; `app-tabs.web.tsx` is the web-preview version |
| Home | `(tabs)/index.tsx` | `home_feed`, `story_feed` (stories row), `suggested_clubs`; "+" sheet (New post, Share your plans); the heart with the unread count (`ActivityButton`) opens Activity; ⋯ menu on posts |
| Activity | `activity.tsx` | `my_activity` in pages of 30 (`p_before`), grouped Today / This week / Earlier (IST); unread rows tinted; Follow back; tapping opens the item's route (`openAppPath`); each fresh first page calls `mark_activity_read()` and clears the icon badge |
| Edit profile | `settings/profile.tsx` | Photo (square crop, 640 px; `set_profile_photo`, saved at once), name, username, bio, area, interests (`update_profile`); says when a change waits for Nikl's check; asks before throwing away edits |
| Club home (acting as a club) | `(tabs)/profile.tsx` + `components/organize/club-home.tsx` | P47: header, quick actions, events grouped Drafts / Upcoming / Past (`lib/club-home.ts`). The title (or **Switch**) opens `components/organize/account-switcher.tsx` |
| Create a club | `organize/new-club.tsx` | `create_club` (via `lib/organizer.ts`), then switches to it |
| Organizers / Money | `organize/[clubId]/organizers.tsx`, `organize/[clubId]/money.tsx` | `add_club_member` / `remove_club_member`; `club_money` and the payout account |
| New event / Edit | `organize/event/new.tsx`, `organize/event/[eventId]/edit.tsx` | `create_event` (with the pin, tiers, weekly repeats; checked with `eventFormSchema`), `uploadPoster` to `posters`; edit updates `events` directly (RLS: club admins) |
| Manage an event | `organize/event/[eventId].tsx` | `event_stats`, publish / cancel / restore / delete draft (like the website's `setEventStatusAction`), dates (cancel / restore), map pin (`set_event_pin`; native map only), promo codes (`components/event-form/promo-section.tsx`) |
| Guests of a date | `organize/date/[occurrenceId].tsx` | `guest_list` grouped by booking, search, `refund_booking` (then asks `payments` to send refunds), link to the door scanner; Edit date, **Message guests** (sheet; `send_date_message`, `date_messages`), **Waitlist** (sheet; `waitlist_for_date`), **Export guest list** (`lib/guest-export.ts`: `guestListCsv` written to `Paths.cache` with `expo-file-system`, then `expo-sharing` as `text/csv`) |
| Edit a date | `organize/date/[occurrenceId]/edit.tsx` | D23: `fetchDateForEdit`, then `update_event_date` (time, spots, tiers; a free RSVP sends tiers `null`). Route through `editDateHref` (typed routes) |
| Insights | `organize/[clubId]/insights.tsx` | D23: `club_insights`; a tile on the club's home (`components/organize/club-home.tsx`) |
| Settings | `settings/notifications.tsx` | The five push switches and "Let friends see when I'm going" (`set_notification_settings`, saved at once, undone on failure); this phone's permission with Turn on / Open phone settings; in Expo Go a note that push needs the app build |
| Explore | `(tabs)/explore.tsx` | Map/List; reads `?category=` and `?when=` |
| Tickets | `(tabs)/tickets.tsx` | D17: `fetchWallet` via `useFocusData` (`bookings:<user id>`); Upcoming · Past (`SegmentedFilter`). Upcoming: holds (countdown bar, Finish paying, Cancel → `cancel_hold`), ticket stubs (`relativeDay` label; the QR on the card from 6 h before; Show QR → `components/ticket-viewer.tsx`, a full-screen pager of `TicketQr` cards; Directions, Invite friends, Cancel RSVP → `cancel_rsvp`), waitlist. Past: Been there, Refunds and cancellations. Shows the saved copy offline |
| You | `(tabs)/profile.tsx` | Login prompt, **Door check-in** row (only with `my_checkin_dates`), **Notifications** row, Log out through `logOut()` (removes the push token first), profile header with counts (`user_profile`), your posts grid with Under review / Removed, Saved, log out |
| Door dates | `checkin/index.tsx` | `my_checkin_dates` (saved for offline), "X of Y checked in", scans waiting to sync |
| Door scanner | `checkin/[occurrenceId].tsx` | `expo-camera` QR scanning (a code is read again only after ~3 s out of view), result card (green / amber / red, haptics, screen-reader announcement), Undo, counts, offline banner and sync notices, typed codes, name search; pull to refresh |
| Log in | `login.tsx` | Modal; sends new users to profile set-up |
| Profile set-up | `profile-setup.tsx` | `complete_profile`; swipe-back disabled |
| Event | `event/[slug].tsx` | D13: poster hero with floating back / share / save / ⋯ (report) and a title bar that fades in (`Animated.ScrollView`); like / comment / share; friends going (`friends_going`); facts card (when, where, price); About with Read more; dates and tickets; Mapbox static map; comment preview (`lib/event-page.ts`); Hosted by with Follow; price + Book / RSVP / waitlist footer |
| Links | `+native-intent.tsx` | `redirectSystemPath`: unwraps dev-client launch URLs, then `appPathForLink` (`lib/links.ts`): `/e/<slug>` → `/event/<slug>`, `/c/<handle>` → `/club/<handle>`, `/u/…`, `/post/…`, `/tickets`, `/explore`, `/profile`, `/checkin`, `/activity`; anything else → Home. Never throws |
| Book | `book/[slug].tsx` | Date, ± per tier (`tierAvailability`, `stepQuantity`), promo, live quote, `hold_booking`; free → Tickets, paid → `openPayPage`. Shows an existing hold for the event |
| Club | `club/[handle]/index.tsx` (+ `followers.tsx`) | Stats (`follower_count`), Follow, Posts / Upcoming tabs |
| Person | `u/[username]/index.tsx` (+ `followers.tsx`, `following.tsx`) | `user_profile`, Follow, "Follows you", posts grid; ⋯ report / block; blocked state with Unblock |
| Post | `post/[id].tsx` | One post (from a profile grid): photos, likes (`like_count`), caption, tagged event |
| Stories | `stories.tsx` | Full-screen viewer; `?author=club:<id>` or `user:<id>` picks the starting group |
| New post | `create/post.tsx` | 1–5 photos, caption, saved event, Public / Friends → `create_user_post` |
| Share your plans | `create/plan.tsx` | Event (saved, or `?event=<id>`), optional photo and note → `create_user_story` |

`src/app/_layout.tsx` wraps everything in `AuthProvider` and the theme, registers the stack screens (`(tabs)`, `login`, `profile-setup`, `event/[slug]`, `club/[handle]`, `u/[username]`, `post/[id]`, `book/[slug]` sliding up, `checkin/index` and `checkin/[occurrenceId]`, `stories` as a full-screen fade modal without gestures, and `create/post` / `create/plan` sliding up with swipe-back off so drafts aren't lost), and draws `FlashBanner` above the stack.

Key modules in `src/lib/` and `src/components/`:

- **`lib/dev-host.ts`**: `onDevMachine(url)`. In development only, a local address (localhost, 127.0.0.1, 10.0.2.2 or a private Wi-Fi range) becomes the address the phone reached the dev server on (`Constants.expoConfig.hostUri`). Used for the Supabase URL, the pay page and posters saved as `http://127.0.0.1:54321/…`. Release builds and `--tunnel` leave addresses alone.
- **`lib/supabase.ts`**: the app's client (from `@nikl/supabase`). The session is stored with `expo-sqlite` localStorage under the fixed key `nikl-auth` (T11; the default key would follow the server address, which changes with the Wi-Fi while developing) and only auto-refreshes while the app is in the foreground. `null` when `.env` is missing.
- **`lib/auth.tsx`**: `AuthProvider` / `useAuth()` keep the session in React state. On sign-out it calls `clearSavedOnLogout()`.
- **`lib/push.ts`** (T33): never loads `expo-notifications` in Expo Go (`executionEnvironment === 'storeClient'`) or on the web. In app builds: the Android `default` channel, `getPushPermission`, `turnOnPush` (asks the phone), `askForPushAfterBooking` (once per phone, an in-app question first), `registerPushIfAllowed` (token with the EAS `projectId` → `register_push_token`; on start, login and token change), `logOut` (unregisters the token, gives up after 5 s and then stops pushes on the phone itself, then signs out), `usePushNotifications` (banners while open, taps open `data.path` and mark `data.id` read, also a tap that started the app). Keys `nikl:push:token` / `nikl:push:asked` are per phone.
- **Add a date (D22):** app `organize/event/[eventId]/add-date.tsx` (`addEventDates`; `Stepper` now in `form-bits.tsx`; `istMoment` / `endsAtFor` exported from `lib/event-form.ts`), website `organizer/events/[id]/add-date-form.tsx` + `addDatesAction`.
- **Test data:** `pnpm db:accounts` also adds six sample people (`d1000000-…`, they can't log in) who follow each other and test.user, RSVP, post, share plans, like and comment; posts and stories from the sample clubs; two more Moments; a second date for Rooftop Indie Night; and more featured events. Fixed ids, so it's safe to run again; stories and featured events move forward each run.
- **Organizer tools (D21):** `organize/[clubId]/edit.tsx` (logo via `uploadPhoto`, `ClubFields` from `components/organize/club-fields.tsx`, shared with `new-club.tsx`; `updateClub`), `organize/[clubId]/content.tsx` (`fetchClubContent`, `deleteClubPost`, `deleteClubStory`), `setEventStatus(…, 'draft')`, and `checkInTicket` / `undoCheckIn` on the guest list. `ClubAvatar` shows logos through `personPhotoUrl` (Nikl storage only). `DiscardCopy.onConfirm` tidies up uploads on leaving.
- **Profiles share their parts (D19):** `components/people.tsx` has `ProfileHeader`, `Interests`, `ProfileAction` / `ProfileActions` (the full-width buttons: Edit profile, Your tickets, Follow), `ProfileTabs`, `PersonPostGrid`, `MomentGrid` (your own and other people's Moments), `NewTile`; `/moments?id=` fetches that Moment with `fetchMomentItem` and shows it first; `u/[username]/index.tsx` uses them with `PassportSummary` and Posts / City Passport tabs.
- **People (P53):** `components/people-directory.tsx` (Explore → People: search, suggestions, invite) and `lib/people-search.ts` (`usePeopleSearch` waits 300 ms, `usePeopleSuggestions`); "Let people find me" is the `discoverable` switch in `lib/notification-settings.ts`.
- **Profile (D19):** `ProfileHeader` (`components/people.tsx`) puts the name and counts beside the photo; `(tabs)/profile.tsx` adds `Interests` (category chips → Explore), `SmallAction` buttons, `PassportSummary` (`components/passport.tsx`, opens the Passport tab) and `NewTile` (`components/people.tsx`, first in your grids); `GRID_GAP` is shared; profile, club and organizer counts use `formatCount`.
- **Sharing (D18):** `shareEvent(title, slug, id, details)` opens `ShareHost` (`components/share-sheet.tsx`, in the root layout; store in `lib/share.ts`). The image card is captured with `react-native-view-shot` (`captureRef`, 1080 × 1350) and shared with `expo-sharing`; WhatsApp is `https://wa.me/?text=`; copy is `expo-clipboard`; More is `shareEventNatively`. Analytics: `link_shared` with `via` (image, whatsapp, copy, more), like the website. Pass `posterUrl` and `category` for the card.
- **Dialogs and Moments (D15, D16):** never `Alert.alert` (lint blocks it): `showDialog(title, message?, buttons?)` from `lib/dialog.ts` takes the same arguments and is drawn by `DialogHost` (`components/dialog.tsx`). The root layout has a host, and so does every RN `Modal` (`Sheet`, the comments sheet, the pin picker), because a Modal is its own window; the newest host draws, and a Modal's Back closes an open dialog first (`closeOpenDialog`). `formatCount` (`@nikl/utils`) is the one short-number helper. Moments: `snapToInterval` + `disableIntervalMomentum`, `windowSize` 5, `Image.prefetch` of the next two Moments; `MomentPage` handles tap / double tap / hold, `MomentVideo` draws the progress line from `timeUpdate` (every 0.25 s).
- **Explore and replies (D14, P52, T40):** `(tabs)/explore.tsx` (tabs as title, search + map/list button, When sheet, map card row synced with pins via `scrollToOffset` / `onMomentumScrollEnd`, `SectionList` by day); `components/clubs/club-row.tsx` (`shortCount`); `FollowButton` `sm` is a fixed-width pill (`block` to fill a card); `components/events-map-webview.tsx` loads its page with `baseUrl: https://nikl.app/` (Android refuses Mapbox GL JS's blob workers on the "null" origin), times out after 20 s with Try again, and logs page errors to the Metro terminal in development; replies in `components/comments/comments-sheet.tsx` (`threaded()` in `lib/comments.ts`).
- **Events are posts too (P51, D11):** `lib/event-engagement.ts` (`useEventEngagement(ids)`: `event_engagement` per screen, likes through `useSocial`'s `eventLike` taps, comment counts from `CommentsSheet`'s `onCount`); Home's card `components/event-feed-card.tsx` (`EventFeedCard`, `FeedActions`; double tap to like; calendar tile from `eventDateParts` in `@nikl/utils`); `/event/<slug>?comments=1` opens the comments (`openAppPath` in `lib/activity.ts`); the event screen's like / comment / share row; `SegmentedFilter` (`components/chip.tsx`) for Home's filters; the Featured banners (`components/featured.tsx`, gradient via RN's `backgroundImage`); icon-only tabs (`labelVisibilityMode="unlabeled"`, `Label hidden`).
- **Founder feedback, 4 Dec 2026 (P48–P50, D10, T39):** `components/icon.tsx` (`Icon`, `ICONS`: Ionicons outline for every control), `ui.tsx` adds `TopBar`, `Page`, `IconAction`, `goBack`, `ListGroup`, `ListRow`, `SwitchRow`, `Skeleton`, `SectionLabel`. Home (`(tabs)/index.tsx`, `lib/feed.ts`) is events (no more `home_feed`), Moments (`(tabs)/moments.tsx`, `components/moments/*`, `lib/moments.ts`, `expo-video`; `/moments?id=` opens one), comments (`components/comments/*`, `lib/comments.ts`), the Moment composer (`create/moment.tsx`), Settings (`settings/index.tsx`, `settings/privacy.tsx`, `settings/notifications.tsx`), Explore's clubs (`components/clubs/*`, `lib/clubs.ts`) and the Expo Go map (`components/events-map-webview.tsx`: Mapbox GL JS in a WebView, pins sent by `injectJavaScript`, taps back by `postMessage`, links blocked).
- **Organizers in the app (P47):** `lib/acting.ts` (`useActingAs`: yourself or one of your clubs, remembered per person under `nikl:v1:acting:<user>`; a club you no longer organize falls back to yourself once a list loaded after the switch says so), `lib/organizer.ts` (every organizer call, throwing `OrganizerError` with a message to show; after a change it invalidates `my-clubs:`, `club-home:`, `org-event:`, `org-date:`, `explore`, `home:` and calls the website's `/api/refresh`), `lib/club-home.ts`, `lib/event-form.ts` (IST date helpers, form checks, guest grouping), `components/organize/*`, `components/event-form/*` (pickers built from plain React Native, so Expo Go works; `pin-map-native.tsx` only in the test build). The composers `create/post.tsx` and `create/plan.tsx` post as the club when acting as one (`create_club_post`, `create_club_story`).
- **Week 10:** `lib/web.ts` (`WEB_URL`, `openWebPage` for `/privacy`, `/terms`, `/refund-policy`, `/account/delete`), `lib/account.ts` (`shareMyData` → `my_data` and the share sheet; `deleteMyAccount` → the `account` function), `settings/delete-account.tsx` (type "delete", confirm, `logOut({ accountDeleted: true })`), an `ErrorBoundary` exported from `_layout.tsx`, `P0001` (rate limit) messages shown as they are by every error helper, `useExploreEvents` sharing one load for 30 seconds, FlatList tuning and `expo-image` `cachePolicy`/`recyclingKey` in lists. Light `muted` colour is `#686B75` (4.5:1 on every light background; also in the website's `globals.css`).
- **Week 9:** `lib/analytics.ts` (device id `nikl:device`, opt-out `nikl:analytics:off`, the PostHog client, `recordEventView`: skipped when opted out), `lib/follow-lists.ts` + `components/follow-list.tsx` (followers/following screens with load-more), `lib/passport.ts` + `components/passport.tsx` (counts, 12 stamps, badge grid with a detail sheet), `components/featured.tsx` (Home's Featured strip; `useFeaturedEventIds` in `lib/explore.ts`), `lib/profile.ts` (`fetchEditableProfile` incl. a pending change, `saveProfile`, `setProfilePhoto`), `lib/media.ts` (`pickSquarePhoto`, `uploadPhoto(..., { square, maxWidth })`).
- **`lib/activity.ts`**: `fetchActivity`, `markAllActivityRead`, `useUnreadActivity` (badge; reloads on focus and when a push arrives), `openAppPath`, `groupActivity`. **`lib/links.ts`**: `appPathForLink` (no imports, so `+native-intent` can use it). **`lib/notification-settings.ts`**: `fetchNotificationSettings`, `saveNotificationSetting`. **`lib/waitlist.ts`**: `useWaitlistStatuses` (one `waitlist_status` per date), `fetchMyWaitlist`, `joinWaitlist`, `leaveWaitlist`, `isFull` (no free spots and a ticket type on sale or sold out), `spotOffered`, `waitingLabel`; `components/waitlist.tsx` (`WaitlistBox`, `SpotOpenedNote`); `components/activity.tsx` (`ActivityButton`, the Activity row).
- **`lib/offline.ts`**: saved copies for no-signal moments, in the same expo-sqlite localStorage, keyed `nikl:v1:<kind>:<user id>…`: `readSaved`, `writeSaved`, `removeSaved`, `removeSavedWhere`, `formatSavedAt`. Logging out removes them all except unsent door scans (`door-queue`, codes only).
- **`lib/checkin.ts`**: door check-in (P29, T16). `fetchCheckinDates` (saves the dates; drops saved guest lists of dates no longer listed), `refreshDoor` (sends queued scans, then downloads and saves `guest_list`), `scanAtDoor` (`parseTicketScan`, then `check_in` with a 6 s limit, 2.5 s once offline; no answer, no connection or a 5xx = offline → decided from the saved list, a valid ticket is marked used on the phone and queued), `syncDoor` (sends the queue oldest first with `p_scanned_at`; a refused scan stays queued without holding up the rest; tells the door when someone else got there first or the ticket was refunded), `undoAtDoor`, `useDoor` (a module store per user and date), `doorCounts`.
- **`lib/focus-data.ts`**: `useFocusData(key, load)` loads a screen's data whenever it comes into focus (skipping reloads under 30 seconds old), keeps the last data when a reload fails, and ignores late answers. Put the signed-in user's ID in `key`, so one person never sees another's likes. `invalidate(...prefixes)` makes every screen whose key starts with a prefix reload on its next focus, however fresh; keys in use start with `home:`, `user:` and `post:`.
- **`lib/social.ts`**: `useSocial()` for optimistic follow (clubs and people), like and save (P18). Taps go into a small module-level store, so every screen agrees; the database function is called with the state the person wants; on failure the tap is undone and an alert shown. The store resets when the user changes. Also `forgetFollowUser` (after a block), `adjustCount`, `useSavedEventIds`, `postPhotoUrl` (accepts storage paths only), `personPhotoUrl` (Nikl storage only), `friendlyMessage` / `OFFLINE` (shared error text) and `shareEvent(title, slug, id, details)` / `shareText` (name, when, place, price and club, one per line; adds the link only when `EXPO_PUBLIC_SITE_URL` is an `https://` address).
- **`lib/feed.ts`**: `useHomeFeed` loads `home_feed`, the story groups, `suggested_clubs`, your own profile basics and every photo of people's posts (from `post_media`; the feed row carries only the first). Only the feed must load; the rest fails quietly. `postAuthor()` turns a row into a club or person author.
- **`lib/stories.ts`**: `story_feed` rows grouped per author (`groupStories`) and a module store shared by the row and the viewer (`setStoryGroups`, `useStoryState`). `markSeen` greys a story on the phone at once; `sendSeen` sends them in one `mark_stories_seen` call when a group ends or the viewer closes, and keeps them for the next try on failure. Also `ringFor`, `useViewerGroups` (loads its own groups when the viewer opens before Home), `visibleStoryGroups`, `storyTemplate`. Resets when the user changes.
- **`lib/people.ts`**: `usePersonProfile` (`user_profile`, then the person's posts read from `posts` under RLS) and `usePost` (one post, its author, `like_count` and whether you liked it).
- **`lib/safety.ts`**: `REPORT_REASONS`, `reportContent` → `report_content`, `setBlock` → `set_block`, `deleteMyPost` / `deleteMyStory` (table deletes under RLS; photos are removed only once the row is really gone). A "hidden" store (`useHidden`) makes deleted posts and stories and blocked people vanish from every loaded screen at once.
- **`lib/media.ts`**: `pickPhotos` (system picker; asks for permission only if the phone needs it), `uploadPhoto` (shrinks to 1,080 px wide, JPEG at 0.8, uploads to `post-media/<user id>/<uuid>.jpg`, returns the path), `removePhotos` (own folder only), `explainPickProblem`.
- **`lib/flash.ts`**: `showFlash(text)` for a short message over any screen ("Posted …").
- **`lib/booking.ts`**: `fetchMyBookings`, `fetchWallet` (saves a copy for offline), `quoteBooking`, `holdBooking` (with the women-only declaration), `cancelHold`, `cancelRsvp`, `useQuote`, `useNow`, `bookingMessage`. `openPayPage(token)` opens `EXPO_PUBLIC_WEB_URL/pay/<token>?return=<app link to tickets>` with `expo-web-browser`'s `openAuthSessionAsync`; without that variable, `paymentsConfigured` is false and paid bookings say so (free RSVPs still work).
- **`lib/explore.ts`** (`useExploreEvents`, `matchesQuery`, `categoryLook`, and the `Nullable` helper, because generated RPC types mark every column non-null), **`lib/event-detail.ts`**, **`lib/club.ts`**, **`lib/profile.ts`** (a profile counts as set up once it has a username).
- **`components/events-map*.tsx`**: `events-map.tsx` checks for Mapbox's native module (`NativeModules.RNMBXModule`) and only then `require`s `events-map-native.tsx` (`@rnmapbox/maps`). In Expo Go it exports `null`, and Explore falls back to the list. `events-map.web.tsx` is always `null`; `events-map-types.ts` holds the shared props.
- **Components:** `feed.tsx` (StoriesRow with 74 px circles and the "Your plans" bubble, PostCard for clubs and people, PhotoCarousel, ReviewPill, SuggestedClubs, CaughtUp, `openClub` / `openPerson` / `openEvent` / `openStories`), `story-card.tsx` (StoryCard drawn from data, P9; `storySticker`, `storyAction`), `composer.tsx` (ComposerGate: login and username needed; ComposerFrame: asks before throwing away a draft, Android back too; EventChoice, Segmented), `people.tsx` (ProfileHeader, PersonPostGrid), `safety.tsx` (ContentMenu / `useContentMenu`: the ⋯ sheet), `sheet.tsx` (bottom sheet), `flash.tsx` (FlashBanner), `social.tsx` (IconButton, ClubAvatar, PersonAvatar, `StoryRing` = `'unseen' | 'seen'`, FollowButton, SmallButton, VerifiedTick), `event-card.tsx`, `chip.tsx`, `ui.tsx` (Screen, T, Button, EmptyState, Wordmark). `src/theme.ts` gives `useNiklTheme()` from the tokens.

### `packages`

| Package | What's in it |
|---|---|
| `@nikl/tokens` | Light and dark palettes, fonts, font sizes, spacing, radius, `touchTarget` (44) |
| `@nikl/utils` | `money.ts` (`formatPaise`, `priceSummary`, `BOOKING_FEE_BPS` = 4%, `cartTotals`), `phone.ts` (`normalizeIndianPhone`, `formatIndianPhone`), `dates.ts` (`formatEventDay/Time/When` in IST, `formatTimeAgo`), `categories.ts` (`CATEGORIES`, `BBSR_AREAS`, map centres), `windows.ts` (`TIME_FILTERS`, `inTimeWindow`), `geo.ts` (`stackBySpot`, `stackOffsetPx`), `stories.ts` (`groupInOrder`, `nextStory`, `previousStory`, `firstUnseen`, `shrinkWidth`), `analytics.ts` (`ANALYTICS_EVENTS`, `createAnalytics` for PostHog's `/batch/` API with anonymous events, `cleanProps`, `newDeviceId`), `booking.ts` (`MAX_TICKETS_PER_BOOKING`, `MAX_PER_TIER`, `tierAvailability`, `stepQuantity`, `formatCountdown`, `bookingSection`), `tickets.ts` (`ticketQrPayload`, `parseTicketScan`: mirrors `check_in`'s code rules for offline checks; `qrSvgPath`: uses `qrcode-generator`), `slugify`. Tests: `utils.test.ts`, `booking.test.ts`, `tickets.test.ts`, `analytics.test.ts` |
| `@nikl/validation` | Zod: `phoneSchema`, `otpSchema`, `usernameSchema`, `profileSetupSchema`, `clubFormSchema`, `eventFormSchema`, `ticketTierSchema`. Tests: `validation.test.ts` |
| `@nikl/supabase` | `createNiklClient`, `isConfigured`, `sendPhoneOtp` / `verifyPhoneOtp`, `friendlyAuthError`, and `database.types.ts` (generated: never edit by hand) |

### `supabase`

- `config.toml`: local settings (phone sign-up on, test OTP numbers, analytics off).
- `config.toml` also sets `verify_jwt = false` for `payments` (the pay token and Razorpay signatures prove requests instead), `push` (a shared secret) and `account` (checks the login itself with `auth.getUser`).
- `migrations/`: applied in filename order (28 files).

| Migration | What it adds |
|---|---|
| `20261121000000_schema_v1.sql` | 30 tables, enums, row-level security and policies, permission helpers, column-level grants |
| `20261121010000_phone_e164.sql` | Phones stored as `+91…`, with a check (S3) |
| `20261121020000_club_approval_and_events.sql` | Category check, `platform_admins`, club review status and visibility, `create_club`, `review_club`, `create_event` v1, `posters` bucket |
| `20261121030000_profile_setup.sql` | `complete_profile` (18+) |
| `20261121040000_poster_ai_usage.sql` | `poster_ai_usage` table and `bump_poster_ai_usage` |
| `20261121050000_explore_and_venue_locations.sql` | `venues.lat/lng`, `create_event` v2 (map pin), `explore_events`, `set_event_pin` |
| `20261127000000_social_feed.sql` | `post-media` bucket, `set_follow_club`, `set_like`, `set_save`, `create_club_post`, `home_feed` v1, `suggested_clubs` |
| `20261127010000_stories_user_posts_moderation.sql` | `app_settings` and the review switch; private follow and like lists with count functions; following and blocking people; `user_profile`; people's posts; club and "Your plans" stories; the automatic event story trigger; `story_feed`; `home_feed` v2; reports and the admin moderation functions; admin storage rules on `post-media` |
| `20261128000000_bookings.sql` | `promo_codes`; booking columns (`subtotal_paise`, `discount_paise`, `promo_code_id`, `pay_token`, `confirmed_at`), `tickets.admits`, `payment_events`; pricing, hold, confirm, expiry and payment functions; `my_bookings`; the `nikl-expire-holds` pg_cron job |
| `20261129000000_public_lists_women_only.sql` | Follow and like rows public again (P19 revised); `bookings.women_only_declared`; `hold_booking` gains `p_women_only_ok` (P28) |
| `20261129000100_booking_cancelled_status.sql` | `booking_status` value `cancelled` (its own file: a new enum value can't be used in the transaction that adds it) |
| `20261208000900_organizer_tools.sql` | D23: `events_tags_ok` (`tags_ok`: up to 6 tags of 1 to 24 characters); `update_event_date(occurrence, starts_at, ends_at?, capacity?, tiers jsonb?)` (organizers; not started or cancelled dates; capacity and quantities not below what's taken; tiers kept by id, new ones added, unsold ones removed; a moved time resets `reminded_day_at` / `reminded_soon_at` and sends `date_changed`); `club_messages` (no direct access) with `send_date_message(occurrence, body)` (1 to 500 characters, 5 a day per date; `club_message` to each booked person once) and `date_messages`; `waitlist_for_date`; `duplicate_event(event)` (a draft with one date a week after the latest, rolled into the future, same tiers); `club_insights(club)` (jsonb); `notification_text` and push rules for `club_message` (Reminders setting) and `date_changed` |
| `20261208000800_add_event_date.sql` | D22: `add_event_dates(event, starts_at, ends_at?, capacity?, repeat_weeks)`: organizers only; copies the latest date's ticket types (sold 0); refuses past, duplicate times and cancelled events |
| `20261208000700_club_moments.sql` | D20: `club_moments(handle)`: a club's ready, visible videos for its page |
| `20261208000600_person_moments.sql` | `moments_feed(…, p_item_id)` returns just that item (opening a Moment by link, however old); `person_moments(username)`: a person's ready, visible videos |
| `20261208000500_profile_interests.sql` | D19: `user_profile` also returns `interests` (dropped and re-created, grants restored) |
| `20261208000400_people_search.sql` | P53: `profiles_private.discoverable`; `search_people(query)` (name or username, 2–40 characters, wildcards as plain text, `i_follow`, `follows_me`, `mutuals`); `suggested_people()` (follows you, friends of friends, same public events with `share_going`, same interests and area; with a reason); `my_notification_settings` / `set_notification_settings` gain `discoverable`. Logged-in only; blocked and hidden people left out |
| `20261208000300_comment_replies.sql` | P52: `comments.parent_id` (one level; a reply to a reply joins its thread; cascades); `add_comment(…, p_parent_id)` checks the reply is on the same post, Moment or event and visible, tells the person replied to (`comment` notice with `data.reply`, never twice); `comments_for` returns `parent_id`; `notification_text` says "New reply" |
| `20261208000200_friends_going.sql` | D13: `friends_going(event)`: up to 3 friends (mutual follows) with a confirmed or checked-in booking for the event, newest first, plus the total; respects `share_going` and blocks; logged-in only |
| `20261208000100_event_comment_notices.sql` | P51: `add_comment` tells an event's organizers (`comment` notices with `target_type = 'event'`, the event's title, slug and poster; not their own comments or people they blocked); `notification_text` says "… commented on <event>" and opens `/event/<slug>?comments=1`; `explore_events` adds `club_id` and `club_logo_url` (dropped and re-created, grants restored) |
| `20261208000000_event_engagement.sql` | P51: `event_likes`; `comments.event_id` (one of post, Moment or event); `event_open_for_comments`, `set_event_like`, `event_engagement` (likes, liked, comments for up to 300 events); `add_comment` and `comments_for` take `p_event_id` (last, default null), `delete_comment` lets a club's organizers delete comments on its events; the `event_like` rate limit; the admin queue shows a comment's event; `my_data` and `delete_my_account` know event likes and comments |
| `20261207000100_comments_moments_clubs.sql` | P48–P50: `moderation_mode` → `publish` (pending posts, stories and profile changes made live); `moments`, `moment_likes`, `comments` (no direct app access); `moment_visible`, `can_see_post`; `start_moment`, `moment_video` (service role), `delete_moment`, `moments_feed` (videos + photo posts), `set_moment_like`, `my_moments`; `add_comment`, `delete_comment`, `comments_for`, `comment_counts`; rate limits for comments, Moments and Moment likes; `club_directory`; reports, the admin queue, `moderate_content`, `notification_text` and the push rules know comments and Moments |
| `20261207000000_report_targets.sql` | `report_target` values `comment` and `moment` (own file: new enum values can't be used in the transaction that adds them) |
| `20261206000000_poster_check.sql` | S11 in the database: the `events_poster_check` trigger (`check_event_poster`) refuses a new or changed poster that isn't the person's own file in the `posters` bucket ("Upload the poster again."), on one of Nikl's storage servers (`app_settings` `poster_hosts`: the local ones and the online project; **add staging and production when they're created**); the database's own work isn't checked |
| `20261205000000_organizers.sql` | One organizer role (P45): door staff become organizers, `club_members_organizers` check; `add_club_member(club, username)` for any organizer; `remove_club_member` lets organizers remove each other; the `club_team` notification text; `delete_my_account` refuses only a live club's **only** organizer and hands a club to the longest-serving other organizer |
| `20261204000000_account_data_limits.sql` | `profiles_private.deleted_at`; `delete_my_account`, `my_data`; rate limits (`rate_limit`, `enforce_rate_limit` triggers on posts, stories, follows, likes, saves, reports, bookings and the waitlist, plus their indexes); `price_selection` says "Sold out" when nothing is left |
| `20261203000000_featured_profiles_passport_views.sql` | `featured_events` (admin-only writes) and the featuring functions; `update_profile`, `set_profile_photo` and **no more direct profile updates** (only `is_private`); `follower_list`, `following_list`; the eight badges, `award_badges` (trigger on a ticket being checked in), `city_passport`; `event_views`, `record_event_view`, `event_stats`; `notification_text` and the push rules know the `badge` type; `cleanup_old` also drops old views |
| `20261202000000_activity_push_reminders_waitlist.sql` | `pg_net`; notification push columns and the push rules trigger; `profiles_private.notification_prefs` and `share_going`; booking reminder columns; `push_tokens`; Activity, settings, push queue, waitlist, reminder and auto-story functions; follow, like, new-event, booking-confirmed and seats-freed triggers; the `nikl-push`, `nikl-scheduled` and `nikl-cleanup` pg_cron jobs |
| `20261129000200_checkin_refunds_money.sql` | `tickets.tier_id` (back-filled for single-type bookings) and `checked_in_device`; `bookings.cancelled_at` / `cancel_reason`; refund columns (`requested_by`, `sent_at`, `attempts`, `last_error`, `processed_at`) and one live refund per payment; `confirm_booking` v2; `void_booking`, `cancel_rsvp`, `refund_booking`; the `occurrence_cancelled` and `event_cancelled` triggers; `payment_captured` v2; `guest_list`, `check_in`, `undo_check_in`, `my_checkin_dates`; `add_club_member`, `remove_club_member`; `club_money`; `admin_refunds`, `retry_refund`, `claim_refunds`, `refund_result`; `my_bookings` v2 |

- `tests/`: pgTAP, 387 tests (`event_dates_test.sql` 11, `people_search_test.sql` 16, `event_engagement_test.sql` 39, `comments_moments_test.sql` 34, `poster_check_test.sql` 8, `account_data_limits_test.sql` 37, `profiles_passport_test.sql` 31, `activity_waitlist_test.sql` 39, `club_approval_test.sql` 19, `explore_test.sql` 12, `profile_setup_test.sql` 8, `social_test.sql` 16, `stories_moderation_test.sql` 40, `bookings_test.sql` 29, `checkin_refunds_test.sql` 48).
- `functions/extract-event/index.ts`: poster reading; `functions/payments/index.ts`: payments and refunds; `functions/push/index.ts`: push notifications; `functions/account/index.ts`: deleting an account (all Deno Edge Functions).
- `seed.sql`: fictional Bhubaneswar clubs, venues, events, tiers, posts and stories with fixed IDs. On every reset the sample week moves to the coming Saturday (IST), and the sample stories, plus the automatic ones the trigger makes for sample events, last 14 days.

## 3. How data flows

```
Phone app ─┐                                   ┌─ tables, all with row-level security
           ├─ publishable key + user session ─▶│  database functions (trusted rules)
Website  ──┘                                   └─ Storage: posters, post-media (post and story photos)
  ├─ cached public reads: publishable key, no cookies (lib/public-data.ts)
  └─ server actions: user's cookies → RPC / table update → updateTag(...)
Edge Function extract-event: service role (inside Supabase only) → Claude
Edge Function payments: pay token or Razorpay signature → service role → payment functions → Razorpay
```

1. **Row-level security (RLS) on every table.** The apps only ever hold the publishable key. Policies decide which rows a request can see or change; column grants decide which columns. The service-role key exists only inside Edge Functions, where Supabase provides it.
2. **Rules live in database functions.** Creating clubs, events, posts and stories, approvals and moderation, profile set-up, follow, like, save, block and report all go through functions in `supabase/migrations`, called with `supabase.rpc(...)`. Simple edits (event details, status, single dates, deleting your own posts and stories) are plain table updates or deletes guarded by RLS.
3. **Money and seats are server-only** (S5). Bookings are made only by `hold_booking`; payments are recorded only by the `payments` Edge Function. Apps can't write bookings, payments, refunds, payouts, tickets, the waitlist or the audit log. Seat counters and trust fields (`verified`, `kyc_status`, ratings, `moderation_status`, `moderation_note`) are left out of the column grants; on `posts`, authors may update only `caption` and `visibility`, and stories have no update policy at all.
4. **Visibility follows club approval** (P15). `club_is_live()` and `event_visible()` hide a pending club's events, posts and stories from everyone except its team and Nikl admins. Drafts are visible only to the team.
5. **Private data sits in its own tables** (S4): `profiles_private` (phone, birth year; owner-only) and `club_payout_settings` (admin-only). `profiles` is public.
6. **People's content follows people rules** (P19–P23). The "visible posts" and "visible stories" policies check the moderation status, blocks (`blocked_with_me`), friends (`is_my_friend`, for friends-only posts) and followers (`i_follow`, for people's stories). These viewer-only helpers answer only about the signed-in person; the general `is_follower` / `are_friends` / `is_blocked_between` can't be called by apps. Posts, stories, reports and follows are created only through definer functions (no insert policies for apps, except follows, whose insert policy re-checks blocks and approved clubs); approved posts can't be edited. Follow and like rows are visible only to the people involved; everyone else gets counts from definer functions.

**Security definer or invoker.** Most functions run as the caller (`security invoker`), so RLS still applies. A few run with the owner's rights (`security definer`) because they must do something the caller can't, like insert a club (no insert grant), write `profiles_private`, publish a post or story with a status, count private follow and like rows, write notifications or the audit log. Those functions do every check themselves.

**Errors.** Functions raise short, human messages with these codes: `42501` not allowed, `22023` invalid input, `23505` already taken, `P0001` limit reached, `P0002` not found, `54000` too many today. The web shows them through `dbErrorMessage`; the app through `friendlyMessage` in `lib/social.ts` (used by taps, composers and the ⋯ menu; inline on profile set-up).

### Database functions

"Default" means the migration adds no grant of its own, so Supabase's default applies and anyone, logged out too, can call it. Policies call these helpers, so callers need that right. Most only answer questions about the caller or about public data. The general relationship helpers (`is_follower`, `are_friends`, `is_blocked_between`) take any two user IDs, so execute on them is revoked from apps; row rules use the viewer-only versions (`i_follow`, `is_my_friend`, `blocked_with_me`). "Nobody" means execute is revoked from every app role; only other functions and triggers use it.

| Function | Runs as | Who can call | What it does, and notable checks |
|---|---|---|---|
| `is_club_admin(club)` | definer | default | Caller is an active owner or admin of the club. Used by policies. |
| `is_club_owner(club)` | definer | default | Caller is the club's active owner (manages the team). |
| `is_club_staff(club)` | definer | default | Caller is any active member, including check-in staff. |
| `can_manage_event(ev)` | definer | default | Caller is an admin of the event's club. |
| `event_visible(ev)` | definer | default | Not a draft, public or unlisted, and the club is approved; or the caller manages it; or the caller is a Nikl admin. |
| `occurrence_visible(occ)` / `can_manage_occurrence(occ)` / `can_staff_occurrence(occ)` | definer | default | The same questions for one date of an event. |
| `can_edit_post(p)` | definer | default | Caller wrote the post, or is an admin of the club that posted it. |
| `is_valid_category(c)` | invoker | default | One of the 12 category IDs. Used by check constraints on `clubs` and `events` and by functions. |
| `is_platform_admin()` | definer | default | Caller is in `platform_admins` (a Nikl admin). |
| `club_is_live(club)` | definer | default | The club's review status is `approved`. |
| `is_follower(follower, target_user)` | definer | nobody | `follower` follows the person `target_user`. Used inside definer functions (e.g. `user_profile`). |
| `i_follow(target)` / `is_my_friend(other)` / `blocked_with_me(other)` | definer | anon, authenticated | Viewer-only versions used by the posts and stories policies and `set_follow_user`: they only answer about the signed-in person. |
| `are_friends(a, b)` | definer | nobody | They follow each other. Behind `is_my_friend`. |
| `is_blocked_between(a, b)` | definer | nobody | Either one has blocked the other. Behind `blocked_with_me`. |
| `moderation_default()` | definer | nobody | `approved` when `app_settings.moderation_mode` is `publish`, otherwise `pending`. |
| `valid_media_path(path, owner)` | definer | nobody | `<owner>/<uuid>.(jpg\|png\|webp)` and the file exists in `post-media` (S13). |
| `create_club(name, handle, category, kind, area, bio)` | definer | authenticated | Creates a club page as `pending`; the creator becomes owner (trigger). Checks: logged in, valid category, at most 3 pending pages per person, handle unique ignoring case (stored lowercase). |
| `review_club(club_id, decision, note)` | definer | authenticated | Nikl admins only. Sets `approved`, `rejected` or `suspended` (never `pending`) with a note, and writes `audit_log`. |
| `create_event(club_id, title, category, starts_at, … , venue_lat, venue_lng)` | invoker | authenticated | Event, weekly dates and ticket tiers in one transaction. Checks: club admin, valid category, 1 to 12 weekly repeats, start no more than 1 hour in the past, end after start, capacity at least 1, up to 6 named tiers, pin both-or-neither and inside India. Creates the venue from the typed name; slug = title words + 6 random characters; no tiers means one "Free RSVP" tier per date. |
| `set_event_pin(event_id, lat, lng)` | invoker | authenticated | Club admins add, move or remove a pin. Same pin checks; needs a venue name. Gives the event its own copy of the venue, so shared venues never move. |
| `explore_events(from, to)` | invoker | anon, authenticated | One row per published, public event of an approved club, at its next scheduled date in the window (default: now to 60 days; events in progress count, no end time means 2 hours). Includes more-dates count, venue and pin, cheapest price, free flag, spots left, club. Soonest first, at most 500. |
| `complete_profile(name, username, area, interests, dob_year)` | definer | authenticated | Profile set-up. Name 2 to 60 characters; username 3 to 24 of `a-z 0-9 . _` with no leading, trailing or double dots, unique ignoring case; 18 to 100 by birth year (IST year); 3 to 12 distinct valid interests. Writes `profiles` and the private birth year. |
| `bump_poster_ai_usage(user_id, limit)` | definer | service_role only | Counts one poster read for today (IST). Returns false, without counting, once the daily limit is reached (S10). |
| `follower_count(target_type, target_id)` / `following_count(user_id)` | definer | anon, authenticated | Public counts for clubs and people, since follow rows are private (P19). |
| `like_count(post_id)` | definer | anon, authenticated | Public like count, since like rows are private (P19). |
| `set_follow_club(club_id, on)` | invoker | authenticated | Sets the follow to the wanted state, so retries are safe. Following needs an approved club. |
| `set_follow_user(user_id, on)` | invoker | authenticated | Same pattern for people. Not yourself; the person needs a username; refused while either has blocked the other. |
| `set_block(user_id, on)` | definer | authenticated | Blocks or unblocks; blocking also deletes follows both ways (P23). Not yourself. |
| `set_like(post_id, on)` | invoker | authenticated | Same pattern; only approved posts the caller can see. |
| `set_save(event_id, on)` | invoker | authenticated | Same pattern; only events the caller can see that aren't drafts. |
| `user_profile(username)` | definer | anon, authenticated | A person's public profile, follower and following counts, and `is_me`, `i_follow`, `follows_me`, `blocked_by_me`. Returns nothing if that person blocked the caller. |
| `create_club_post(club_id, caption, event_id, media_paths)` | definer | authenticated | Club admins only. Needs a photo, an event or a caption; caption up to 2,200 characters; up to 5 photos; the event must be this club's and published; each photo must be `<caller id>/<uuid>.(jpg\|png\|webp)` and exist in `post-media` (S13); at most 20 posts per club per 24 hours. Publishes straight away as approved and public (P17). |
| `create_user_post(media_paths, caption, event_id, visibility)` | definer | authenticated | Needs a username; 1 to 5 photos (`valid_media_path`); caption up to 2,200; `public` or `friends`; the event must be one the caller saved and published; at most 10 posts per 24 hours. Status from `moderation_default()` (P20, P21). |
| `create_club_story(club_id, media_path, event_id)` | definer | authenticated | Club admins only. A photo, an event or both; the event must be this club's and published; at most 10 per club per 24 hours. Kind `custom`, approved straight away (P17). Lasts 24 hours (column default). |
| `create_user_story(event_id, media_path, note)` | definer | authenticated | "Your plans". Needs a username; note up to 100 characters; a published, public event of an approved club with a scheduled date that hasn't ended; at most 10 per 24 hours. Kind `your_plan`, template `{"kicker": "Going", "note": …}`. Card only: approved; with a photo or note: `moderation_default()`. |
| `story_feed()` | invoker | anon, authenticated | Live stories, one row per story, ordered by group: your own first, then authors with unseen stories, then followed ones, then newest. Your own show while under review. Event stories only while the event is published and has a scheduled date that hasn't ended. Flags `seen`, `mine`, `following`, `under_review`, plus event card data. At most 300 rows. |
| `mark_stories_seen(story_ids)` | invoker | authenticated | Inserts `story_views` rows for the caller; repeats are ignored. |
| `home_feed(limit)` | invoker | anon, authenticated | The ranked feed, v2 (T28, T29): approved club posts, plus approved posts by people the caller follows and the caller's own (pending or flagged too, as `under_review`). Recency (about 1 point per 2 days), own +4, followed +3, event within 72 hours +2, interests +1, area +1, a little for likes; at most 2 per club or person; last 30 days; club posts about events that are over are hidden, people's posts stay. Limit capped at 100. Returns `author_type`, club or user columns, `mine`, `under_review`, the first photo path, event strip data, like count and liked/saved/following flags. |
| `suggested_clubs(limit)` | invoker | anon, authenticated | Approved clubs the caller doesn't follow or manage, ordered by interest match, area, verified, rating count; follower count from `follower_count`. Limit capped at 30. |
| `report_content(target_type, target_id, reason, details)` | definer | authenticated | Reasons: `spam`, `nudity`, `violence`, `harassment`, `hate`, `scam`, `false_info`, `other`. One open report per person per item (a repeat updates it). When 3 different people have open reports on an approved post or story, it becomes `flagged` (hidden). |
| `moderation_queue()` | definer | authenticated | Nikl admins only. Posts that are pending, flagged or have open reports, and live stories in the same state, with photo paths, caption or note, event title, open report count and reasons. Oldest first. |
| `open_reports()` | definer | authenticated | Nikl admins only. Open reports about people, clubs and events, with a label and the reporter's username. |
| `moderate_content(target_type, target_id, decision, note)` | definer | authenticated | Nikl admins only. `approved` or `rejected` (a note is required to reject). Sets status and `moderation_note`, closes open reports (`actioned` or `dismissed`), writes `audit_log`, notifies the person or the club's owners and admins when the status changes, and returns the photo paths of removed content so the caller deletes the files. |
| `resolve_report(report_id, status, note)` | definer | authenticated | Nikl admins only. Marks an open report `actioned` or `dismissed`; writes `audit_log`. |
| `set_moderation_mode(mode)` | definer | authenticated | Nikl admins only. `review` or `publish`; updates `app_settings` and writes `audit_log`. |
| `booking_fee_paise(amount)` | invoker | default | 4% of the amount after discounts, rounded to the nearest rupee; 0 for 0 or less. Mirrors `bookingFeePaise` in `packages/utils` (S1, P26). |
| `price_selection(occurrence, items, promo, user)` | definer | nobody | Validates and prices a selection (`[{tier_id, qty}]`): published, visible event of a live club; scheduled date not over; age limit; 1 to 10 per tier, each tier once, up to 10 tickets; sale window, tier quantity and date capacity; promo active, in its dates, for this club and event, not used up (counting others' live holds), once per person. Returns subtotal, discount, fee, total, seats, tickets, promo ID. |
| `quote_booking(occurrence, items, promo)` | definer | anon, authenticated | The live price for the booking screens; holds nothing. |
| `ticket_code()` | invoker | nobody | `NKL-` + 6 characters from a 32-letter alphabet (no 0/O, 1/I), from `gen_random_bytes`; retries on a clash. |
| `confirm_booking(booking)` | definer | nobody | Sets `confirmed` and `confirmed_at`, clears the hold, issues one ticket per ticket bought (`admits` = the tier's `seats_per_ticket`), bumps the promo's `used`. Repeats do nothing. |
| `release_booking(booking, status)` | definer | nobody | Gives back `sold` and `seats_taken` of an unpaid booking (`held`, `payment_pending`, `failed`) and sets the status. |
| `hold_booking(occurrence, items, promo, idempotency_key, women_only_ok)` | definer | authenticated | P24. Needs a username and a birth year (18+). Women-only events need `women_only_ok = true` (P28), saved as `women_only_declared`. A known key returns the same booking (not someone else's, not an expired one). Locks the date, then its tiers; releases expired holds on that date and the caller's own unpaid hold; prices with `price_selection`; inserts the booking and items and takes the seats. Paid: `held` for 10 minutes with a 36-hex `pay_token`. Free: confirmed at once, no token. |
| `cancel_hold(booking)` | definer | authenticated | Your own unpaid booking only; releases it as `expired`. |
| `expire_holds()` | definer | nobody | Releases unpaid holds past `hold_expires_at` (skips locked rows). Run every minute by the pg_cron job `nikl-expire-holds` (T31). |
| `booking_for_payment(token)` | definer | anon, authenticated | The pay page's booking by token: event, items, prices, hold time and a ticket **count** (never codes). |
| `start_payment(token, provider, order_id)` | definer | service_role only | Records the provider order (`payments`, `created`) and sets `payment_pending`; the first time, extends the hold to 10 minutes from now but never past 20 minutes from creation. Refuses expired holds. |
| `open_order_for(token)` | definer | service_role only | The booking's latest `created` or `failed` order, so a retry reuses it. |
| `payment_captured(order, payment, method, amount, raw)` | definer | service_role only | Amount must match. Idempotent (an already captured payment returns the booking status). Unpaid hold: `paid`, then confirmed. Expired: re-takes the seats if they fit and the date is still scheduled (`late_paid`, confirmed), else `late_paid` plus a full `pending` refund (P27). A payment for a cancelled or refunded booking queues a refund too (week 7). |
| `payment_failed(order, payment, raw)` | definer | service_role only | Marks the payment `failed` and a `payment_pending` booking `failed`; the hold stays until it runs out. |
| `claim_payment_event(event_id, type)` | definer | service_role only | Inserts into `payment_events`; false if the webhook was seen before. |
| `my_bookings()` | definer | authenticated | The caller's bookings with event, club, venue, `occurrence_id` and its status, items and tickets (code, admits, status, tier, `checked_in_at`), the latest refund's status and the refunded amount, `cancel_reason`; live unpaid holds with their `pay_token`; expired holds left out. Soonest first. |
| `void_booking(booking, reason)` | definer | nobody | Cancels a `confirmed` / `checked_in` booking: gives back `sold` and `seats_taken`, voids its tickets, gives back the promo use, queues a full `pending` refund for each captured payment (`on conflict do nothing`: one live refund per payment), sets `refunded` (paid) or `cancelled` (free). |
| `cancel_rsvp(booking)` | definer | authenticated | Your own free, confirmed booking before the date starts (P30). Paid ones: "Paid bookings can only be refunded by the club." |
| `refund_booking(booking, reason)` | definer | authenticated | The event club's owners and admins, or a Nikl admin. Not after check-in (Nikl admins can). Calls `void_booking`, notifies the guest (`booking_refunded` / `booking_cancelled`), writes `audit_log`. Returns the new status. |
| `guest_list(occurrence)` | definer | authenticated | The club's organizers (`can_staff_occurrence`). Every ticket of the date with its code, type, status, check-in time and who, the booking, the guest's name and username; `total_paise` too (all organizers see money, P45). |
| `check_in(occurrence, code, scanned_at, device)` | definer | authenticated | Club staff. Accepts the QR text `NIKL:<date id>:<code>` or a typed code (any case, with or without `NKL-`). Locks the ticket; first scan wins. Returns `ok`, `already` (with when and by whom), `void`, `wrong_date` (only if the caller staffs that date too) or `not_found`. `scanned_at` (offline scans) is kept within the last day. A booking with a used ticket becomes `checked_in`. |
| `undo_check_in(ticket)` | definer | authenticated | Club staff. Makes a used ticket valid again; the booking goes back to `confirmed` when none of its tickets is used. |
| `my_checkin_dates()` | definer | authenticated | Scheduled dates of published events in clubs where the caller is active staff, from 12 hours after the end to 7 days ahead, with ticket and check-in counts and the caller's role. |
| `add_club_member(club, username)` | definer | authenticated | Any organizer adds another organizer (role `admin`), up to 20 per club. Notifies the person (`club_team`: "You're now an organizer of …"). |
| `remove_club_member(club, user)` | definer | authenticated | Any organizer removes another, and anyone can leave; the person who created the club (`owner`) can't be removed. |
| `club_money(club)` | definer | authenticated | Owners and admins (or Nikl admins). Per non-draft date: bookings, tickets, check-ins, sales (subtotal − discount of confirmed bookings), fees, refunds, and the payout state `upcoming` / `holding` (ended under 24 h ago) / `ready` / `cancelled` with `payout_after` (P31). |
| `admin_refunds()` | definer | authenticated | Nikl admins. Up to 200 refunds, unfinished first, with the event, guest, provider, tries and last error. |
| `retry_refund(refund)` | definer | authenticated | Nikl admins. A `failed` refund is sent again as a **new** refund row (new id, so a new Razorpay idempotency key), unless the payment already has a live refund; the failed row stays as history; writes `audit_log`. |
| `claim_refunds(limit)` | definer | service_role only | Up to 50 `pending` refunds without a provider id, fewer than 5 tries, not sent in the last 30 minutes; marks them sent (`sent_at`, `attempts + 1`, `skip locked`) and returns the provider, payment id and amount. |
| `refund_result(refund, provider_refund_id, status, error, provider_payment_id)` | definer | service_role only | `processed` (payment → `refunded`, guest notified `refund_processed`), `pending` (accepted; saves the provider id), `failed`, or `retry` (couldn't reach the provider; `failed` after the 5th try). Finds the refund by id, by provider refund id, or (webhooks) by the payment's pending refund. Returns `unknown` if none. |
| `ist_when(t)` / `rupees(paise)` | invoker | default | "Sat, 6 Dec · 7:00 PM" (IST) and "₹1,038", for notification text. |
| `free_spots(occurrence)` | definer | nobody | Spots that can still be booked: the smaller of free capacity and what on-sale ticket types have left (no limit = plenty). |
| `notification_text(type, data, actor_type, actor_id, target_type, target_id)` | definer | nobody | Title, body and the app route to open for every notification type (`/event/<slug>`, `/u/<handle>`, `/post/<id>`, `/tickets`, `/profile`, `/checkin`). Used by Activity and pushes. |
| `my_activity(before, limit)` | definer | authenticated | Your notifications, newest first (max 100), with their text, the actor (name, handle, avatar, club category), whether you follow them, and the event poster. Hides people you blocked or who blocked you. |
| `unread_activity_count()` / `mark_activity_read(ids)` | definer | authenticated | The badge count; marks the given items read, or all when `ids` is null. |
| `my_notification_settings()` / `set_notification_settings(prefs, share_going)` | definer | authenticated | Push switches (`reminders`, `friends_going`, `new_events`, `follows`, `likes`; missing = on; booleans only, other keys refused) and "Let friends see when I'm going". |
| `register_push_token(token, platform)` / `unregister_push_token(token)` | definer | authenticated | An Expo push token (`ExponentPushToken[…]`) belongs to whoever registered it last. |
| `claim_pushes(limit)` | definer | service_role only | Due pushes (not more than 6 hours late, fewer than 3 tries, not claimed in the last 5 minutes, the person has a token) with their tokens, text, route and unread count; marks them claimed (`skip locked`). |
| `push_result(notification, ok, error, dead_tokens)` | definer | service_role only | Marks a push sent (or keeps the error) and deletes dead tokens. |
| `kick_push()` | definer | nobody | pg_cron `nikl-push`, every minute: when pushes are due, `net.http_post` to `<nikl_functions_url>/push` with `x-cron-secret` (both from Vault). Does nothing without the Vault secrets. |
| `waitlist_status(occurrence)` | definer | anon, authenticated | How many are waiting, your place (or null), when you were told a spot opened, and `free_spots`. Visible dates only. |
| `join_waitlist(occurrence)` / `leave_waitlist(occurrence)` | definer | authenticated | Join only a full, scheduled, upcoming date you have no tickets for; returns your place (the same place if you're already on it). |
| `my_waitlist()` | definer | authenticated | Your waitlists for upcoming dates, with your place, offer time and free spots. |
| `offer_waitlist(occurrence)` / `offer_waitlists()` | definer | nobody | P36: tells the next people in line (`waitlist_open`), as many as free spots minus offers made in the last 2 hours; the second runs every 10 minutes for all dates. |
| `send_reminders()` | definer | nobody | P35: `reminder_day` (date 20–28 hours ahead, booked over an hour ago) and `reminder_soon` (60–150 minutes ahead, booked over 30 minutes ago), once each per booking (`reminded_day_at`, `reminded_soon_at`). |
| `auto_stories()` | definer | nobody | P37: "Today" and "Last few spots" club stories (`event_auto`, template `{kicker, occurrence}`), once per date each. |
| `featured_event_ids()` | definer | anon, authenticated | Events featured now that anyone can see (published, public, live club, a date ahead), newest featuring first. |
| `feature_event(event, days, note)` / `unfeature_event(event)` / `admin_featured()` | definer | authenticated | Nikl admins only. 1–30 days; published public events only; logged in `audit_log`. |
| `update_profile(name, username, bio, area, interests)` | definer | authenticated | The profile set-up rules plus a bio of up to 300 characters. Returns `live`, or `pending` when a new bio waits in `profiles_private.profile_pending` for a check (review switch on, P20). Profiles can't be updated directly any more (only `is_private`). |
| `set_profile_photo(path)` | definer | authenticated | A photo in your own `post-media` folder (`valid_media_path`): `live`, or `pending` in review mode; null removes the photo at once. |
| `pending_profiles()` / `moderate_profile(user, decision, note)` | definer | authenticated | Nikl admins: profile changes waiting (current and new photo and bio); approve (goes live) or decline (a reason is needed; the person gets a `moderation` notification; returns the declined photo's path for deletion). Logged. |
| `follower_list(target_type, target_id, limit, offset)` / `following_list(user, limit, offset)` | definer | anon, authenticated | Public lists (P19), newest first, with whether you follow each one; people who blocked each other are left out. |
| `award_badges(user)` | definer | nobody | P40: gives the badges earned from checked-in tickets (events, kinds, clubs, early or late starts, two in one weekend) and adds a `badge` Activity item for each. Run by the `tickets_used_badges` trigger. |
| `city_passport(username)` | definer | anon, authenticated | Events and clubs gone to, the categories tried, and every badge with `earned_at` (null when locked). Nothing between people who blocked each other. |
| `record_event_view(event, viewer, source)` | definer | anon, authenticated | One row per event, IST day and random device id (`web` or `app`); ignores bad ids and unpublished events. |
| `event_stats(event)` | definer | authenticated | The club's owners and admins (or Nikl admins): views (all, last 7 days, web, app), saves, bookings, tickets, check-ins. |
| `delete_my_account()` | definer | authenticated | P41. Refuses (22023, with the reason) while the person has a paid ticket for an upcoming date, a hold being paid, or is the only active owner of a live club (approved or suspended, or with any bookings); sole-owned clubs still `pending` or `rejected` are deleted. Cancels upcoming free RSVPs (`void_booking`), deletes posts, stories, follows both ways, likes, saves, story views, tags, waitlist places, badges, push tokens, blocks, club and admin roles, poster AI usage and notifications (theirs and ones they caused); blanks the profile (`username` null, name "Deleted account") and `profiles_private` (phone, birth year, settings; sets `deleted_at`); logs `account.delete`. Returns the person's own `post-media` paths to delete (not ones a club post or story also uses). Safe to run again. Called by the `account` Edge Function. The `profiles_stay_deleted` trigger stops a deleted profile getting a username again (tokens issued before the deletion stay valid up to an hour). |
| `my_data()` | definer | authenticated | P42. One jsonb document with everything kept about the caller (profile, private details, follows, saves, likes, posts, stories, bookings with tickets and payments, waitlists, badges, clubs, blocks, reports made, the last 500 notifications). |
| `rate_limit(kind)` / `enforce_rate_limit()` | definer | nobody | S14. The limits table and the BEFORE INSERT trigger that applies it to signed-in people (`auth.uid()` set). Raises `P0001` "You're doing that a lot…" (hint `rate_limited`). |
| `run_scheduled()` / `cleanup_old()` | definer | nobody | pg_cron `nikl-scheduled` every 10 minutes (reminders, waitlist offers, auto stories) and `nikl-cleanup` nightly (notifications over 90 days, tokens unused for 180 days). |

Triggers:

| Trigger | Function | What it does |
|---|---|---|
| `on_auth_user_created` (after insert on `auth.users`) | `handle_new_user()` | Creates the `profiles` and `profiles_private` rows; adds `+` to the phone (S3) |
| `on_club_created` (after insert on `clubs`) | `handle_new_club()` | Makes the creator the club's owner in `club_members` |
| `on_rejected_club_edited` (before update on `clubs`) | `resubmit_rejected_club()` | When the team edits a rejected club, it goes back to `pending` |
| `occurrence_cancelled` (after update of `status` on `event_occurrences`) | `occurrence_cancelled()` | When a date that hasn't started is cancelled: releases unpaid holds, `void_booking` for every confirmed booking (refunds queued), notifies each guest (`event_cancelled`) |
| `event_cancelled` (after update of `status` on `events`) | `event_cancelled()` | Cancelling an event cancels its scheduled future dates (which fires the trigger above) |
| `notifications_push_rules` (before insert on `notifications`) | `notification_push_rules()` | Sets `push_after` (null = Activity only) from the type, the person's switches, the limits and quiet hours (P33) |
| `follows_notify` (after insert on `follows`) | `follow_notify()` | `follow` for the person followed, at most once a day per follower |
| `likes_notify` (after insert on `likes`) | `like_notify()` | `like` for the author of a person's post; adds to the unread item of the last 24 hours instead of making a new one |
| `events_published_notify` (deferred, after insert or update of `status` on `events`) | `event_published_notify()` | First publish of a public event of a live club: `new_event` for the club's followers (not its own team), with the first date |
| `tickets_used_badges` (after update of `status` on `tickets`, when it becomes `used`) | `ticket_used_badges()` | `award_badges` for the ticket's owner (P40) |
| `bookings_confirmed_effects` (after update of `status` on `bookings`) | `booking_confirmed_effects()` | On confirmation: leaves the waitlist, `booking_confirmed` for paid bookings, `friend_going` for friends of the booker when the event is public and they share it (P34) |
| `occurrence_seats_freed`, `tier_seats_freed` (deferred, after updates that free seats or change capacity) | `seats_changed_offer()` | `offer_waitlist` for that date at the end of the transaction, so a hold replaced in the same step doesn't count |
| `events_auto_story` (after insert or update of `status` on `events`) | `event_auto_story()` | The first time a public event is published (inserted as published, or updated while `published_at` was still empty), adds an approved club story of kind `event_auto`, template `{"kicker": "New"}`. Skipped if one was made in the last 20 hours. Restoring or re-publishing doesn't repeat it. |
| `set_updated_at` (before update, 15 tables) | `set_updated_at()` | Keeps `updated_at` current |

### Policies changed in week 5

| Table | Policy | Who sees which rows |
|---|---|---|
| `follows` | "people see their own follows and followers" (replaces "follows are public") | Logged in only: rows where you are the follower, where you are the person followed, or where the club is one you admin |
| `likes` | "people see their own likes" (replaces "likes are public") | Your own likes only |
| `posts` | "visible posts" (replaces "approved public posts are public") | Approved club posts of live clubs (public visibility); approved people's posts when neither has blocked the other and the post is public, or friends-only and you are friends; your own posts in any status; your club's posts |
| `stories` | "visible stories" (replaces "live approved stories are public") | Approved, unexpired club stories of live clubs; approved, unexpired people's stories if you follow them and there is no block; your own and your club's in any status |
| `app_settings` | "admins read settings" | Nikl admins read; no write policies (only `set_moderation_mode` writes) |

The schema v1 policies for inserting pending posts and stories, deleting your own (or your club's) posts and stories, filing reports and blocking still apply.

### Policies changed in week 7

| Table | Policy | Who |
|---|---|---|
| `follows` | "follows are public" (replaces "people see their own follows and followers") | Anyone (P19 revised) |
| `likes` | "likes are public" (replaces "people see their own likes") | Anyone |

### Policies added in week 6

| Table | Policy | Who |
|---|---|---|
| `promo_codes` | "club admins see / add / change their promo codes" | Owners and admins of that club; inserts need `used = 0`; updates only `active`, `max_uses`, `valid_until` (column grant) |
| `payment_events` | none (RLS on) | Server only |

### Storage buckets

| Bucket | Reading | Limits | Who can write | How it is stored |
|---|---|---|---|---|
| `posters` | Public URL | 5 MB; JPEG, PNG, WebP | Logged-in users upload, replace and delete only inside their own folder, `<user id>/` | Full public URL in `events.poster_url`. The web server actions accept only `…/storage/v1/object/public/posters/<uuid>/<uuid>.(jpg\|png\|webp)` (S11) |
| `post-media` | Public URL | 5 MB; JPEG, PNG, WebP | Same folder rule; owners can also list their own folder (needed to delete). Nikl admins can read and delete any file, so removing content deletes its photos | A path, `<user id>/<uuid>.<ext>`, in `post_media.url` (posts) and `stories.media_url` (stories). The create functions check the shape, the folder and that the file exists (S13). Apps build the public URL (`postMediaUrl`, `postPhotoUrl`) |

Note the difference: post and story photos are checked by the database, posters only by the web app's server actions.

### Edge Function `extract-event`

Reads a poster and returns event fields for the new-event form (on hold, T23).

- `POST { posterPath }`. The caller is verified with Supabase Auth; the path must sit in the caller's own `posters` folder.
- Without `ANTHROPIC_API_KEY` it answers "not configured", or returns sample fields when `POSTER_AI_MOCK=true`.
- Daily limit through `bump_poster_ai_usage` (`POSTER_AI_DAILY_LIMIT`, default 30). Posters over 5 MB are refused.
- Calls Claude (`POSTER_AI_MODEL`, default `claude-haiku-5-5`) with a Zod structured-output schema. Unknown values come back empty, never guessed.
- Errors return HTTP 200 with `{ error, message }` so the form can show the message (401 for no login).
- The web button is hidden unless `NEXT_PUBLIC_POSTER_AI_ENABLED=true`. The category and area lists are copied in the function: keep them in sync with `packages/utils`.

### Edge Function `payments`

All money steps (T30). Runs with `verify_jwt = false`: the pay token (`^[0-9a-f]{36}$`) and Razorpay's signatures prove requests.

- `POST { action: "start", token }`: reuses the open order or creates one (Razorpay `/v1/orders`, or `order_mock_…`), then `start_payment`. Returns `{ mode, orderId, keyId?, amount, currency, title }`, or `{ status: "confirmed" }` if already paid.
- `POST { action: "verify", token, razorpay_order_id, razorpay_payment_id, razorpay_signature }`: Razorpay mode only. Uses the order from `open_order_for`, never the browser's; HMAC-SHA256 of `order|payment` with the key secret, compared in constant time; then `payment_captured`.
- `POST { action: "mock_pay", token, outcome }`: mock mode only; `success` → `payment_captured`, `failure` → `payment_failed`.
- `POST { action: "process_refunds" }` (T32): needs a signed-in user's token (checked with `auth.getUser`). `claim_refunds`, then per refund: mock payments are `processed` at once; Razorpay ones go to `POST /v1/payments/<payment id>/refund` with `{ amount, speed: "normal" }` and the header `X-Refund-Idempotency: <refund id>`; then `refund_result`. HTTP 409, 429 and 5xx (or no connection) → `retry`; other errors → `failed` and a "REFUND NEEDS A LOOK" log. When payments are off it sends nothing.
- **Webhooks** (header `X-Razorpay-Signature`): HMAC of the raw body with `RAZORPAY_WEBHOOK_SECRET`, de-duplicated by `X-Razorpay-Event-Id` through `claim_payment_event`. `payment.captured` / `order.paid` → `payment_captured`; `payment.failed` → `payment_failed`; `refund.processed` / `refund.failed` → `refund_result` (an unknown refund is logged as "REFUND NEEDS A LOOK"). **When setting up the Razorpay webhook, tick `refund.processed` and `refund.failed` as well as the payment events:** a refund Razorpay accepts as pending is finished only by that webhook (there is no polling yet). Only a small summary goes in `raw_webhook`, never card or bank details. Unknown orders and wrong amounts are acknowledged and logged as "PAYMENT NEEDS A LOOK".
- `PAYMENTS_MODE`: `mock` or `razorpay`; anything else or unset = off ("Payments aren't switched on yet"). Friendly database errors (`22023`) go to the payer; others are logged and answered vaguely (HTTP 500).

### Edge Function `account`

Deleting an account (P41). Runs with `verify_jwt = false` and checks the login itself (`auth.getUser` with the bearer token).

- `POST { action: "delete" }` with the person's session: runs `delete_my_account` **as the person** (a client with their token and the request's `apikey`), deletes the returned photo files from `post-media` (only paths in their own folder), then `auth.admin.deleteUser(id, true)` (Supabase's soft delete: the phone or email is scrubbed and sessions end; the `auth.users` row stays so `profiles` and the money records keep their links). Returns `{ deleted: true }`, `{ error: "account", message }` for a refusal (HTTP 200), `{ error: "login" }` (401) or `{ error: "server" }` (500).
- Every step is safe to repeat: if removing the login fails, running it again finishes the job.
- Try it locally with `pnpm dev:payments` running; the website's `/account/delete` calls it with `supabase.functions.invoke("account", …)`.

### Edge Function `moments`

Moments' videos (P49), hosted by Cloudflare Stream. `verify_jwt = false`: logins are checked with `auth.getUser`, webhooks by signature.

- `POST { action: "start", clubId?, eventId?, caption? }`: `start_moment` as the person, then Cloudflare `POST /stream/direct_upload` (`maxDurationSeconds: 60`, `meta.moment_id`) → `{ momentId, uploadUrl }`. The app uploads the file straight to `uploadUrl` (multipart field `file`). Without `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_STREAM_TOKEN` it answers `{ error: "off", message }`.
- `POST { action: "check", momentId }` (only the person who posted it): reads `GET /stream/<uid>` and saves the state with `moment_video` (`ready` with the HLS `playback_url` and thumbnail, `processing`, or `failed`).
- `POST { action: "delete", momentId }`: `delete_moment` as the person, then deletes the video at Cloudflare.
- **Webhook** (header `Webhook-Signature: time=…,sig1=…`, HMAC-SHA256 of `time.body` with `CLOUDFLARE_STREAM_WEBHOOK_SECRET`, within 10 minutes): saves the video's state by `meta.moment_id`.
- Locally, `pnpm db:accounts` adds two `sample` Moments with public test streams.

### Edge Function `push`

Sends due pushes (T33). Runs with `verify_jwt = false`: the caller must send `x-cron-secret` equal to `CRON_SECRET` (compared in constant time); only the database's `kick_push` knows it.

- Up to 5 rounds of `claim_pushes(100)` per call. Each token gets `{ to, title, body, data: { path, id }, sound: "default", badge, channelId: "default", priority: "high" }`, sent to `https://exp.host/--/api/v2/push/send` in batches of 100 (with `EXPO_ACCESS_TOKEN` as a bearer token if set).
- Expo's ticket per message: `ok` marks the notification sent; `DeviceNotRegistered` adds the token to `dead_tokens`; other errors are saved and retried (at most 3 tries). Then `push_result`.
- `PUSH_MODE=log` prints each push instead of sending (local development).

### Testing push locally

1. `supabase/functions/.env` has `PUSH_MODE=log` and a random `CRON_SECRET`. The local database needs the two Vault secrets once (they survive restarts, not `pnpm db:reset`): `select vault.create_secret('http://supabase_kong_nikl:8000/functions/v1', 'nikl_functions_url');` and `select vault.create_secret('<the same CRON_SECRET>', 'nikl_cron_secret');`.
2. Run `pnpm dev:payments`. Within a minute of a notification for someone with a push token, the function log shows `push (log mode) → …`.
3. A real push needs the Nikl test build with Firebase set up (NEXT_STEPS 1.8); Expo Go can't receive pushes.

### Tables at a glance

38 tables in `public` (`featured_events` and `event_views` are new in week 9; `event_views` has no access for apps at all). Several exist ahead of their features (`payouts`, `post_tags`, badges). `notifications` is the Activity list (and the push queue: `push_after`, `push_claimed_at`, `push_attempts`, `push_sent_at`, `push_error`).

- **People:** `profiles` (public), `profiles_private` (owner-only; also `notification_prefs` and `share_going`), `platform_admins`, `push_tokens` (owner reads; written only by functions).
- **Clubs and places:** `clubs`, `club_members` (organizers: `owner` = created the club, `admin` = added later; P45), `club_payout_settings`, `venues` (PostGIS `location`, plus generated `lat` / `lng`).
- **Events:** `events` (the series; `published_at` is set on publish), `event_occurrences` (one row per date), `ticket_tiers` (per date).
- **Money, server-only:** `bookings` (status, prices in paise, `promo_code_id`, `hold_expires_at`, unique `idempotency_key` and `pay_token`, `confirmed_at`), `booking_items`, `payments` (unique `provider_order_id`), `refunds` (one `pending` or `processed` per payment; `sent_at`, `attempts`, `last_error`), `payouts`, `tickets` (`code`, `admits`, `tier_id`, `checked_in_at` / `_by` / `_device`), `waitlist`, `payment_events` (webhook IDs). Plus `promo_codes` (club admins, under RLS).
- **Social:** `follows` (clubs and people), `posts` (`author_type` club or user; `visibility` public or friends; `moderation_status`; `moderation_note`, up to 300 characters, the reason shown to the author), `post_media`, `post_tags`, `likes`, `saves`, `stories` (`kind` `event_auto` / `custom` / `your_plan`; `template` jsonb with `kicker` and `note`; `expires_at` 24 hours; `moderation_note`), `story_views`, `notifications`.
- **Safety, passport, system:** `reports` (unique index `reports_one_open_per_target` on reporter, target type and target ID while `status = 'open'`), `blocks`, `badges`, `user_badges`, `audit_log`, `poster_ai_usage`, `app_settings` (key/value jsonb; `moderation_mode` = `"review"` or `"publish"`; Nikl admins read it).

## 4. Rules and conventions

| Rule | In practice | Decision |
|---|---|---|
| Money is integer paise | `19900` = ₹199. Never floats. Format with `formatPaise` / `priceSummary`. The booking fee is 4% of the amount after discounts, rounded to the nearest rupee: `bookingFeePaise` in utils and `booking_fee_paise` in SQL must match. Prices in the apps are previews; `quote_booking` / `hold_booking` decide. | S1, P26 |
| Seats are held, then released | Only `hold_booking` takes seats (10 minutes, row locks, idempotency key; one fresh 10 minutes when paying starts, 20 at most). `expire_holds` (pg_cron, every minute) and each new hold on the date give unpaid seats back. Never change `sold` / `seats_taken` anywhere else. | P24, T31 |
| Payments only through the `payments` function | Apps never call the payment functions (service_role only) or Razorpay's API; the pay page calls the function, which calls the database. The result comes from `payment_captured`, safe to repeat. | P25, T30 |
| Mock payments never on a real server | `PAYMENTS_MODE=mock` gives free tickets. Use it only in `supabase/functions/.env` on your computer; hosted projects set `razorpay` (test keys, then live) or leave it unset (off). | T30 |
| Times stored in UTC, shown in IST | `timestamptz` columns; `formatEvent*` and `inTimeWindow` work in `Asia/Kolkata`; forms send times with `+05:30`. | S2 |
| Phones are `+91` E.164 | `normalizeIndianPhone`; the signup trigger adds the `+`; a check rejects other formats. The phone lives only in `profiles_private`; organizers never see it. | S3, S4, S8 |
| One categories list | `CATEGORIES` in `packages/utils`, `is_valid_category()` in the database and the copy in `extract-event` must match. Change all three together (the database part through a new migration). | D7, PLAN.md §5 |
| Images only from Nikl storage | Posters: uploads in the `posters` bucket (checked in web actions). Post and story photos: storage paths `<user id>/<uuid>.(jpg\|png\|webp)` in `post-media`, checked by the database. The app shrinks photos and uploads them with `lib/media.ts`; the web uses `poster-picker.tsx`. | S11, S13, T29 |
| Clubs are hidden until approved | Every public read relies on `club_is_live()`; don't bypass it. | P15 |
| Club content publishes straight away | Club posts only through `create_club_post`, club stories through `create_club_story` (plus the automatic event story). | P17, P22 |
| People's content is moderated | Create only through `create_user_post` / `create_user_story`, which take their status from `moderation_default()`. Review and removal only through `moderate_content`; delete the photo paths it returns. Show your own unchecked content as "Under review"; never show it to others. | P20 |
| Follow and like lists are private | Read counts with `follower_count`, `following_count` and `like_count`; never count `follows` or `likes` rows (RLS shows only your own, so the count comes out wrong). Read the viewer's own state by filtering on their user ID. | P19 |
| Blocks hide both ways | The posts and stories policies and `user_profile` handle it; any new read of people's content must check `blocked_with_me` too. In the app, `useHidden()` removes what was blocked or deleted since the screen loaded. | P23 |
| One-tap social | Optimistic UI with rollback; functions take the wanted state (`p_on`), never "toggle". | P18 |
| Public pages are cached | Public reads go in `lib/public-data.ts` with `"use cache"`, `cacheLife` and `cacheTag`, using the publishable key and no cookies. Anything that changes public data calls `updateTag("events" \| "clubs" \| "posts")`. | T24 |
| Schema changes only through migrations | Add a new file; never edit one that has been pushed. Hosted projects get them with `supabase db push`, from a CLI the founder linked with their own login. | T19 |
| No secrets in the repo (it's public) | `.env*` files are git-ignored; only the publishable key and the `pk.` Mapbox token go in `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*`. Never paste secret keys in chat. | T21, S9, S12 |
| AI needs login and a daily limit | Counted server-side. | S10 |
| Keep Expo Go working | Guard native-only libraries the way `events-map.tsx` does (libraries already inside Expo Go, like the week-5 photo ones, need no guard). A new native library means a new development build, made by the founder with EAS. Test locally against the PC before any store build. | T25, T26, T27 |
| Calm, accessible UI | One accent colour, tokens only, every tap target at least 44 px, plain friendly English. | D1, D5, D6 |

## 5. How to add things

### A database change

1. `pnpm exec supabase migration new <short_name>` creates `supabase/migrations/<timestamp>_<short_name>.sql`.
2. Write the SQL. Checklist:
   - New table: `enable row level security`, policies for each role, and `revoke` / `grant` for the columns apps may write.
   - New function: `set search_path = ''` and fully qualified names (`public.`, `extensions.`); `security invoker` unless it truly needs definer rights; `revoke execute … from public, anon` and `grant execute … to authenticated` (or `anon` too, for public reads); raise friendly messages with the codes in section 3. Internal helpers that no policy calls: revoke from `public, anon, authenticated` (policies run as the caller, so helpers they use must stay callable).
   - Changing a function's arguments or return columns: `drop function` the old signature first (see `create_event` v2 and `home_feed` v2).
3. `pnpm db:reset` to apply it with the seed. Update `seed.sql` if sample data should show the feature.
4. Add a pgTAP test in `supabase/tests/<area>_test.sql`. Copy an existing file: `begin;`, `create extension if not exists pgtap with schema extensions;`, `select plan(n);`, insert test `auth.users`, `set local role authenticated;` and `set local request.jwt.claims …` to act as a user, then `lives_ok` / `throws_ok` / `is`, and finally `select * from finish(); rollback;`. Run `pnpm db:test`.
5. Run `pnpm db:types` and commit the regenerated `database.types.ts`.
6. Run the same lint as CI: `pnpm exec supabase db lint --schema public --level warning`.
7. Hosted `nikl-dev` gets it through `supabase db push` (T19).

### A web page

1. Read the relevant guide in `apps/web/node_modules/next/dist/docs/` first.
2. Add `src/app/<route>/page.tsx`. Keep the static shell (header, headings) in the page, and put anything per-request inside `<Suspense>` in an async child: cookies (`requireUser` / `getCurrentUser`), awaited `params` and `searchParams`, the current time. `organizer/page.tsx` is the pattern.
3. Public data: add a function to `lib/public-data.ts` with `"use cache"`, `cacheLife("minutes")` and the right `cacheTag`s. A dynamic route needs `generateStaticParams` returning at least one param (see the placeholder in `e/[slug]/page.tsx`).
4. Changes: a server action in an `actions.ts` with `"use server"`. Validate with `@nikl/validation`, call the database, map errors with `dbErrorMessage`, then `updateTag(...)` for anything public and `refresh()` for the current page.
5. A new signed-in area: add its path to the `proxy.ts` matcher so the session cookie stays fresh.
6. Use `"use client"` only for interactive parts; they get the browser client from `getSupabase()`. Styles go in `globals.css` with the CSS variables.

### An app screen

1. Check the SDK 58 docs (see `apps/mobile/AGENTS.md`).
2. Add a file under `src/app/`. A tab: `(tabs)/<name>.tsx` plus a trigger in `components/app-tabs.tsx` and `app-tabs.web.tsx`. A stack screen: `src/app/<name>.tsx` or `src/app/<folder>/[param].tsx`, then register `<Stack.Screen name="…" />` in `src/app/_layout.tsx` (with `presentation: 'modal'` or other options if needed).
3. Navigate with typed routes, e.g. `router.push({ pathname: '/event/[slug]', params: { slug } })`.
4. Data: a hook in `src/lib/` built on `useFocusData`, with the user ID in its key. Follow, like and save go through `useSocial()`. After a change other screens should see, call `invalidate('<key prefix>')`; confirm it with `showFlash(...)`.
5. Photos: `pickPhotos` and `uploadPhoto` from `lib/media.ts`, then pass the returned path to the database function; on failure, `removePhotos`.
6. UI: `Screen`, `T`, `Button`, `EmptyState` from `components/ui.tsx`, `Sheet` for bottom sheets, colours from `useNiklTheme()`, `touchTarget` for anything tappable. Platform-only files use the `.web.tsx` suffix.
7. Libraries: `npx expo install <pkg>` inside `apps/mobile`. If it has native code and isn't in Expo Go, guard it, and tell the founder a new development build is needed either way.
8. Check: `pnpm typecheck`, `pnpm lint`, and `npx expo-doctor` in `apps/mobile`.

### A shared helper

1. Add it to `packages/utils/src/` (or a schema to `packages/validation/src/index.ts`) and export it from `index.ts`.
2. Add Vitest cases to `utils.test.ts` or `validation.test.ts`; run `pnpm test`.
3. If the database has the same rule (categories, handles, usernames, pin limits), keep both in step and say so in a comment.

## 6. Testing and CI

| What | Tool | Where | Run |
|---|---|---|---|
| Unit tests | Vitest | `packages/utils`, `packages/validation` | `pnpm test` |
| Database rules | pgTAP | `supabase/tests` (387 tests) | `pnpm db:test` (database running) |
| Overselling | pgbench | `scripts/oversell-test.mjs` | `pnpm db:loadtest` (database running) |
| Release check by hand | 6+ Android phones | [QA_CHECKLIST.md](QA_CHECKLIST.md) | Before the beta and each release |
| Types and lint | tsc, ESLint | every workspace | `pnpm typecheck`, `pnpm lint` |
| Web build | `next build` | `apps/web` | `pnpm build` |
| App health | Expo Doctor, Android bundle | `apps/mobile` | `npx expo-doctor`, `npx expo export --platform android` |
| By hand | Browser; phone via Expo Go or the development build | | `pnpm dev:web`, `pnpm dev:mobile(:go)` |

There are no end-to-end tests yet (Maestro and Playwright are planned in DEV_PLAN §8).

### Testing payments locally

1. Put `PAYMENTS_MODE=mock` in `supabase/functions/.env` (git-ignored).
2. With the database up, run `pnpm exec supabase functions serve --env-file supabase/functions/.env` and `pnpm dev:web`.
3. Book a paid event. The pay page shows "Test mode" with **Pretend it worked** / **Pretend it failed**. Check `/tickets` for the codes.
4. App: `EXPO_PUBLIC_WEB_URL=http://localhost:3000` in `apps/mobile/.env` is enough; on the phone it becomes the computer's Wi-Fi address.
5. Expiry without waiting: set a booking's `hold_expires_at` in the past in Studio, then `select public.expire_holds();`.
6. Check-in and refunds: open your club's event in `/organizer`, then **Guest list and check-in →**. Type a ticket code from `/tickets` to check it in; **Refund** sends a pretend refund straight away (see `/admin/refunds`). To try someone else's club, make your test account an admin of it in Studio (`club_members`).
7. Phone on another network: restart `pnpm dev:mobile:go` and scan the new QR code (the app follows the computer's new address by itself). Guest Wi-Fi that keeps devices apart (hotels, cafés) won't work: use the phone's hotspot.

Razorpay test mode needs the founder's test keys ([NEXT_STEPS.md](../NEXT_STEPS.md) 2.4): `PAYMENTS_MODE=razorpay` plus the three `RAZORPAY_*` values.

**CI** ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) runs on every pull request and every push to `main`:

- **Typecheck, lint, test, build:** `pnpm install --frozen-lockfile`, `pnpm turbo run typecheck lint test`, then `pnpm --filter @nikl/web build`.
- **Migrations apply cleanly:** `supabase db start` (migrations and seed), `supabase db lint --schema public --level warning`, `supabase test db`.

CI does not run Expo Doctor or the Android bundle. Run them yourself when you touch `apps/mobile`.

## 7. Team routine

Every chunk of work follows the same order (T20, T22):

1. **Build** the change.
2. **Check:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, plus `pnpm db:test` for database work, `pnpm build` for web work, and `npx expo-doctor` for app work. Try it in the browser or on a phone.
3. **Independent code review:** someone (or an agent) that didn't write the change reviews the diff.
4. **Fix** the findings, or write down why one is left.
5. **Re-check** everything from step 2.
6. **Update the docs:** [DECISIONS.md](../DECISIONS.md) for any new or changed decision (never delete a row: move it to "Replaced or rejected" and add a change-history line), the week status table in [DEV_PLAN.md](../DEV_PLAN.md) §7, **[FEATURES.md](FEATURES.md) and this guide**, plus [NEXT_STEPS.md](../NEXT_STEPS.md) and [README.md](../README.md) when founder steps or setup change.
7. **Commit and push to `main`** in small commits. Never commit `.env` files or keys. When a second developer joins, this moves to branches and pull requests (T20, T22).

## 8. Where to look next

- [PLAN.md](../PLAN.md): the product plan (problem, audience, features, go-to-market).
- [DEV_PLAN.md](../DEV_PLAN.md): stack, architecture, data model, key flows, the 12-week timeline and week-by-week status.
- [DECISIONS.md](../DECISIONS.md): every decision with its reason and when to revisit it, plus open questions.
- [NEXT_STEPS.md](../NEXT_STEPS.md): what the founder does next, and the "Try it yourself" tour.
- [README.md](../README.md): setup and everyday commands.
- [FEATURES.md](FEATURES.md): what the product does today, in plain words.
- [prototype/](../prototype/): `nikl-social.html` (the chosen direction) and `nikl-prototype.html`. Open them in a browser.
