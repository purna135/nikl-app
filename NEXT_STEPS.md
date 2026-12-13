# Nikl: Next Steps (who does what)

> Status on **4 Dec 2026**: weeks 1–10 of development done. Week 10 is the **feature freeze**: account deletion, data download, privacy notice, terms and refund policy, spam limits, an overselling test, crash screens and an accessibility and speed pass on the app. Next: the release check on phones ([docs/QA_CHECKLIST.md](docs/QA_CHECKLIST.md)), live payments when Razorpay is ready, then the closed beta (week 11). See [DEV_PLAN.md](DEV_PLAN.md) §7, [docs/FEATURES.md](docs/FEATURES.md) for what works today, and [docs/DEVELOPING.md](docs/DEVELOPING.md) for developers.
> Tick the boxes as you go. Prices and timelines are what we know today, so check them when you sign up.

## The short version

**Claude can do:** all the code for weeks 2–12, the database, tests, CI, docs, and drafts of legal pages, store listings and outreach messages. Claude can also connect each service once you've created the account, and create the GitHub repository and push code when you say so (your GitHub CLI is already signed in).

**You need to do:** anything that needs **your identity, money, signature or login**: creating accounts, payments and KYC, registering the business, legal review, talking to organizers and testers, hiring.

### Rules for sharing keys

| Fine to paste in chat | **Never** paste in chat |
|---|---|
| Supabase project URL and **publishable** key, Mapbox **public** token (`pk.…`), Sentry DSN, PostHog project key | Supabase **secret / service_role** key, database password, Razorpay **key secret**, Anthropic API key, MSG91 auth key, AWS secret keys, any password or OTP |

Secrets go in your **password manager** and the service's own settings page (Supabase secrets, Vercel environment variables, GitHub Actions secrets). For local testing, Claude tells you which git-ignored file to paste them into yourself.

---

## Try it yourself (weeks 2–10 are done)

**Starting everything** (PowerShell, in the project folder; one tab each):

| What | Command | When |
|---|---|---|
| Database | Open **Docker Desktop**, then `pnpm db:start` | Once after starting the computer (it says "already running" otherwise) |
| Phone app | `pnpm dev:mobile:go`, then scan the QR code with Expo Go | Every time; on a new Wi-Fi, just restart it and scan again |
| Website (also the pay page) | `pnpm dev:web`, then http://localhost:3000 | When you use the website, or pay from the phone |
| Payments and refunds | `pnpm dev:payments` | Only to try paying or refunds |

1. Make sure **Docker Desktop** is running.
2. In PowerShell in the project folder, run `pnpm dev:web`.
3. Open http://localhost:3000/explore: the map of sample Bhubaneswar events. Try **Tonight**, **This weekend**, **Free**, a category, or search "patia". Tap a pin, then open an event page and press **Save**.
4. Open a club page (e.g. http://localhost:3000/c/patia.pacers) and press **Follow**: you'll be asked to log in with `98765 43210`, code `123456`, then come straight back.

   **Three test logins: user, organizer and admin** (code `123456` for all; `pnpm db:accounts` makes them and fills in sample data; run it again after a database reset, and on the morning of a demo: it puts the sample events on today, tonight and the coming days):

   | Number | Username | What it is |
   |---|---|---|
   | 70000 00002 | `test.user` | **User**: a paid ticket for Rooftop Indie Night, an RSVP for the Sunrise Run, a past checked-in event (City Passport), saves, follows, a "Your plans" story |
   | 70000 00001 | `test.organizer` | **Organizer** of **Nikl Test Club** (7 events: free, paid, weekly, women-only, a draft, a past one; posts and a story) and the sample **Patia Pacers**: switch between them on You |
   | 98765 43210 | (yours) | **Nikl admin**: approves clubs, checks posts and profiles, refunds, features events |

   Use a different browser (or a private window) for each login on the computer, and the phone for another. For example: on the phone log in as `test.user` and open the gig ticket; on the computer log in as `test.organizer` and check them in. To try sign-up from scratch, use `99999 99999` and pick **Host events too**.
5. Open http://localhost:3000/organizer. On your local copy this test account is also a **Nikl admin** (club approvals at http://localhost:3000/admin/clubs, moderation at http://localhost:3000/admin/moderation). A database reset removes that; ask Claude to add it back, or run the SQL in [docs/DEVELOPING.md](docs/DEVELOPING.md).
6. Try: create a club page → add an event and **tap the map to drop the venue pin** → approve the club → press **New post**, add a photo and pick the event → it shows on your club page and in the app's Home feed.
7. On your phone (1.2): **Home** is the social feed: tap a story circle to watch stories, tap **+** to post photos or share your plans, use ⋯ on a post to report or block. Your posts (and whether they're still being checked) are under **You**. Explore shows the list in Expo Go (the map needs the test build, 1.7).
8. Post a photo from the phone, then approve it at http://localhost:3000/admin/moderation: it appears for people who follow you.
9. **Book something**: on an event, tap **Book** (or **RSVP** for free ones), pick tickets, pay with **Pretend it worked** on the pay page (test mode, no money moves), then open **Tickets**. Organizers can add promo codes on an event's page. (Payments need `pnpm dev:payments` running.)
10. **Your ticket's QR code** is on **Tickets** (website and app). As an organizer, open your event in http://localhost:3000/organizer and press **Guest list and check-in →** under a date: type a ticket code to check it in, try it twice, press **Undo**, then **Refund** a booking and see it on http://localhost:3000/admin/refunds and on the guest's Tickets page.
11. **Activity**: tap the heart at the top of Home. Follow your test account from a second test number, like its post or book an event as its friend, and see it arrive. Settings: You → **Notifications**.
12. **Waitlist**: when a date is full, **Join the waitlist**; free a spot (cancel an RSVP) and the first in line is told in Activity.
13. **Door check-in on the phone**: log in on the phone as `test.organizer` (70000 00001), then You → **Door check-in** → pick the date → scan the QR code of `test.user`'s ticket shown on the other screen. Turn on aeroplane mode and scan again: it still works and syncs later. Add more organizers from the dashboard's **Organizers** panel.
14. **Your data**: on http://localhost:3000/account press **Download my data**; read http://localhost:3000/privacy, `/terms` and `/refund-policy` (links in the footer). Try **Delete my account** only with a spare test number (your main test account owns a club, so it's refused with the reason). In the app: You → **Settings**.
15. **Run a club from the phone**: log in on the phone as `test.organizer` (70000 00001), go to **You**, tap your name at the top and pick **Nikl Test Club**. Create an event (poster, date, tickets), open it, look at a date's guest list, add a promo code, post as the club, then tap your name again to switch back to yourself. Sign up with `99999 99999` and pick **Host events too** to create a club from scratch.
16. **Moments, comments and clubs** (after closing and reopening Nikl in Expo Go): open the **Moments** tab and swipe through the photos and the two sample videos; like one and leave a comment. On **Explore**, see the map, then tap **Clubs** and follow one. On **You**, tap the gear for Settings. Home now shows events with Book buttons.
17. **Like and comment on events**: on Home, tap the heart and the speech bubble on **Rooftop Indie Night** (test.user already asked about parking and test.organizer answered). Swipe the **Featured** row if more than one event is featured (feature them at `/admin/featured`). The bottom tabs now show icons only. Then log in as **test.organizer**: Activity has "Riya Test commented on Rooftop Indie Night"; tap it to land on the event's comments. On a Home card, double tap the poster to like it, tap **Follow** on a club you don't follow (the card stays put and says Following), and tap share to see the message with the date, place and price. On Your plans, the + now stays so you can add another story. Then open **Rooftop Indie Night**: scroll the new event page (poster at the top, facts card, map, comments, Hosted by), tap **+2 more** or the venue, and try ⋯ → Report event.
18. **Explore and replies**: reload Expo Go, open **Explore**: the map should load (if it says it isn't available, tap Try again, and send me what the Expo terminal shows after "Explore map:"). Swipe the cards at the bottom and watch the pins follow; tap **Any time ▾**; switch to the list (grouped by day). Tap **Clubs** and follow one. Then open a comment thread and tap **Reply** under a comment.
19. **Moments and dialogs**: on **Moments**, flick up hard (it moves one Moment at a time), double tap to like, tap a video for sound, hold it to pause. Tap ⋯ on a comment: the menu is now a Nikl sheet, not a white box.
20. **Tickets** (log in as test.user): switch **Upcoming · Past**, tap **Show QR** on Rooftop Indie Night and swipe between its tickets, try **Directions** and **Invite friends**; Past shows the checked-in event.
21. **Sharing**: tap share on any event (Home, the event page, Tickets): try **Share as image** to a WhatsApp chat or status, **WhatsApp** and **Copy details**. Links will appear in the message once the website is live on Nikl's domain (2.5).
22. **Your profile** (You tab, as test.user): your name beside your photo, your interests, the small Edit profile and Your tickets buttons, the City Passport card (tap it), and the + tiles in Posts and Moments.
23. **Find people**: Explore → **People** (as test.user): test.organizer is suggested ("Follows you"); search "test"; tap Follow back. Settings → Privacy → **Let people find me**.
24. **Run your club** (as test.organizer, switched to Nikl Test Club): **Edit club** (add a logo, change the bio), **Posts and stories** (delete one), open an event → **Move back to draft** and publish again, and a date's guest list → **Check in** a guest, then **Undo**. Then open the club's page from Explore → Clubs.
25. **Add a date and the new test data**: run `pnpm db:accounts` again. As test.organizer (Nikl Test Club), open an event → **Add a date** (try "Every week"). As test.user: Home has more stories, featured events and posts; Rooftop Indie Night has two dates; Explore → People suggests Meera and Kabir ("Follows you"); Sneha, Rahul and Meera are going to the Sunrise Run ("friends going" on its page).

26. **Organizer tools** (as test.organizer, switched to Nikl Test Club; the same on http://localhost:3000/organizer): open an event → a date → **Edit date**: move it an hour and change a price (test.user gets "Time changed" in Activity). Then **Message guests** ("Gates open at 6"), **Waitlist**, and **Export guest list** (share the file to yourself and open it in Google Sheets; on the website press **Download CSV**). Back on the event, press **Duplicate**: a draft copy opens. Edit an event to add **18+** and the tags "#beginners #weekend". Open **Insights** on the club's home (website: the dashboard).
27. **The website on your phone**: on the same Wi-Fi, open http://<your computer's Wi-Fi address>:3000 in your phone's browser (or make the laptop browser narrow). You should see the bottom icon tabs, the Open in the Nikl app banner (close it; it stays closed), category chips and square cards on Home, an event page with the Book bar at the bottom, and a club page like a profile. (Browsing works this way; logging in from the phone's browser doesn't on a local copy, because the website points it at the computer's own database address. Try logged-in pages in a narrow laptop window.) Then on a laptop, the wider page with the menu at the top and two columns on event pages.

The poster button is hidden while AI poster reading is on hold (your call, 21 Nov 2026).

## What Claude needs next (week 10)

| # | What | Blocking? |
|---|---|---|
| 1 | **Run the release check** ([docs/QA_CHECKLIST.md](docs/QA_CHECKLIST.md)) on 6+ Android phones, mostly cheap ones (friends' phones are fine), and send Claude what failed. | **Yes, for the beta.** Claude fixes what you find. |
| 2 | **Grievance officer and business name** (2.6): tell Claude a name and an email address for complaints (they're public, fine to share in chat), then give `/privacy`, `/terms` and `/refund-policy` to a lawyer. | Before the beta goes beyond friends. |
| 3 | **Razorpay test keys** (2.4), then live keys (2.4b) for the "live payments with small real amounts" step of week 10. | Live payments only. Pretend payments work meanwhile. |
| 4 | **Register the business** (2.1): Razorpay live mode, payouts to clubs, SMS login (2.3) and Google Play all wait on it. | Yes, for launch. |
| 5 | **Firebase for push notifications** (1.8), when you want real pushes. | No: Activity works without it. |
| 6 | **PostHog key** (1.9) for anonymous usage analytics. | No. |
| 6b | **Cloudflare Stream** (1.10) for posting Moments (videos). | Moments posting only. |
| 7 | Two **open questions** in DECISIONS.md: who pays Razorpay's fee on refunds, and whether guests may cancel paid bookings. | No: today Nikl absorbs the fee and only clubs refund. |
| 8 | **Restrict your Mapbox token** (1.5) and decide the **domain** (2.5). | No, but before sharing links widely. |

*Making yourself an admin on the hosted project comes later: phone login there waits for MSG91 (2.3). Then run this once in Supabase → SQL Editor, with your number: `insert into public.platform_admins (user_id) select id from auth.users where phone = '91XXXXXXXXXX';`*

---

## 1. This week: unblocks development (about 45 minutes in total)

### 1.1 Install Docker Desktop (15 min) — ✅ done 21 Nov 2026
- [x] Download **Docker Desktop for Windows** from docker.com (Products → Docker Desktop).
- [x] Run the installer and keep **"Use WSL 2"** ticked. Restart if asked.
- [x] Open Docker Desktop once and wait until it shows **Engine running**.
- [x] Tell Claude **"Docker is installed"**.

*Keep Docker Desktop running while Claude works on the app. It's what runs the local database.*

Claude then: starts the local database, fills in the local env files, tests phone login end to end on the web, and generates the database types.
*Docker Desktop is free for personal use and small businesses (under 250 employees and under $10M revenue).*

### 1.2 Try the app on your phone (5 min) — *optional but recommended*
- [ ] Install **Expo Go** from the Play Store on your Android phone.
- [ ] Keep the phone on the same Wi-Fi as your PC, and keep Docker Desktop running. *Guest Wi-Fi (hotels, homestays, cafés) often keeps devices apart; then connect the PC to your phone's hotspot instead.*
- [ ] In PowerShell in the project folder, run `pnpm dev:mobile:go`, then scan the QR code with Expo Go. *(Expo Go shows Explore as a list. For the map, use the Nikl test build in 1.7.)* **On a new Wi-Fi nothing needs changing**: stop it (Ctrl+C), run it again and scan the new QR code (the old entry under "Recently opened" in Expo Go points at the old address).
- [ ] Go to the **You** tab → **Log in with your phone** → number `98765 43210`, code `123456`.
- [ ] If Windows asks whether to allow access on private networks, click **Allow** (the phone needs to reach the local database).

*The app on your phone talks to the database through your PC's Wi-Fi address (192.168.1.199, set in `apps/mobile/.env`). If your router gives the PC a new address, Claude updates that file.*

### 1.3 GitHub repository (2 min) — ✅ done 21 Nov 2026: https://github.com/purna135/nikl-app
- [x] You created `purna135/nikl-app`. It's **public for now**: anyone can read the code and the plans (PLAN, DEV_PLAN, DECISIONS). No keys or passwords are in the repo.
- [x] Claude pushes each verified commit, and CI runs on every push.
- [ ] Later: make it private (GitHub → repo → **Settings** → **General** → scroll to **Danger Zone** → **Change visibility**). Moving it to a GitHub organization when others join is also easy (**Transfer ownership** in the same place).

### 1.4 Supabase project for development (10 min) — ✅ created 21 Nov 2026 (ref `ypnbsmlvcrbzqpomqlwd`)
- [x] Go to **supabase.com** → Sign up (GitHub login is fine).
- [x] Create an organization called **Nikl**.
- [x] **New project** → name `nikl-dev` → region **South Asia (Mumbai)** → generate a strong database password and **save it in your password manager**.
- [x] Wait about 2 minutes for it to start. Open **Project Settings → API Keys** (or **Data API**).
- [x] Send Claude the **Project URL** and the **publishable key**. **Don't** send the secret/service_role key or the database password.

*The free plan pauses projects after about a week of no activity, which is fine for development. Production will need the paid plan.*

### 1.4b Link the Supabase project so Claude can push the database to it (5 min) — ✅ done 21 Nov 2026
Linking lets Claude copy the tables and sample data to the hosted project, using **your** login. No secret key goes through chat.
- [x] Open **PowerShell** in `D:\Product Development\Club App` (in File Explorer: open the folder, type `powershell` in the address bar, press Enter).
- [x] Run `pnpm exec supabase login`. A browser tab opens. Click **Authorize**, then go back to PowerShell.
- [x] Run `pnpm exec supabase link --project-ref ypnbsmlvcrbzqpomqlwd`. When it asks for the **database password**, paste the one you saved (the screen won't show it as you type).
- [x] Tell Claude **"linked"**. Claude ran `supabase db push`: both migrations and the sample data are now on `nikl-dev`.

**You don't need to share the Supabase secret key.** Server functions get it from Supabase automatically, and CI deploys will use a token you add yourself in GitHub settings.

*Phone login on the hosted project stays off until MSG91 is ready (2.3). Until then, login is tested on the local database with the test numbers.*

### 1.5 Mapbox token (5 min) — ✅ token received 21 Nov 2026; one step left
- [x] **account.mapbox.com** → Sign up.
- [x] Copy the **Default public token** (starts with `pk.`) and send it to Claude. It's in the git-ignored env files, not in the repo.
- [ ] **Restrict it to Nikl's addresses** (2 min), so other websites can't use your free quota:
  1. account.mapbox.com → **Tokens** → click **Create a token** (keep the default one unrestricted for local testing).
  2. Name it `nikl-web`. Leave the default public scopes ticked.
  3. Under **URL restrictions**, add `http://localhost:3000` now, and your real domain (e.g. `https://nikl.app`) once you have it, plus the Vercel address when we set it up.
  4. Click **Create token** and send Claude the new `pk.` token. Claude swaps it in.

*Mapbox's free tier covers 50,000 web map loads a month, plenty for the beta.*

### 1.6 Anthropic API key (10 min) — ⏸ on hold (your call, 21 Nov 2026)
*Skip this for now. When you want poster reading, do these steps and tell Claude; Claude turns the button back on.*
- [ ] **console.anthropic.com** → Sign up → **Billing**: add a small amount of credit.
- [ ] **API Keys** → **Create key** → name it `nikl-dev` → save it in your password manager.
- [ ] **Don't paste it in chat.** Store it yourself:
  - For the hosted project, in PowerShell in the project folder: `pnpm exec supabase secrets set ANTHROPIC_API_KEY=` followed by your key (no spaces).
  - For local testing, create a file `supabase\functions\.env` containing one line: `ANTHROPIC_API_KEY=` followed by your key. Git ignores this file.
- [ ] Tell Claude **"Anthropic key stored"**.

### 1.7 Install the Nikl test build on your Android phone (15 min of yours + about 20 min of cloud build) — *for the phone map*
The phone map uses Mapbox's native code, which Expo Go can't run, so you install Nikl's own **test build** once. After that it loads the latest code from your PC like Expo Go does. You only reinstall when Claude says a new build is needed (new native features).
- [x] Expo account and the **nikl** project created on expo.dev (26 Nov 2026). Claude linked it in the code (`apps/mobile/app.json`), which is all `eas init --id …` does, so skip that command.
  *Skip the other steps on Expo's "get started" page: `create-expo-app` would make a new blank app (Nikl already exists), and "production build" / "submit" come later, once the Play Store account exists (section 3).*
- [x] Logged in to Expo (27 Nov 2026).
- [x] First development build started 27 Nov 2026 (`npx eas-cli@latest build --profile development --platform android`, run from `apps\mobile`). For later builds:
  - If it asks **"Generate a new Android Keystore?"**, answer **Yes**. This is the key that signs the app; Expo stores it safely for you.
  - If it asks which account owns the project, pick yours.
  - The build runs in Expo's cloud (about 15–25 minutes; you can close the window, it continues). It ends with a link and a QR code; the build also appears on expo.dev → your project → **Builds**. The free plan includes a monthly allowance of builds, which is plenty for us.
  - If it stops with an error, copy the last lines into the chat (they contain no passwords). Or run these commands in the Claude app's **Terminal** panel, which Claude can read directly.
- [ ] **If you installed a test build before 27 Nov 2026, build and install it again**: week 5 added photo picking, which needs code that older builds don't have (Expo Go already has it).
- [ ] Open the build link (or scan the QR code) **on your Android phone** → **Install** → download the APK and open it. Android asks to allow installs from your browser: allow it for this once.
- [ ] On your PC (Docker Desktop running, phone on the same Wi-Fi): run `pnpm dev:mobile` in the project folder. Open the **Nikl** app on the phone; it finds your PC, or scan the QR code from the terminal with the phone's camera.
- [ ] Open **Explore**: it starts on the map. Tap a pin for the event card, or switch to **List**.
- [ ] **Week 7–8 added the camera scanner and notifications**, so a test build made before 2 Dec 2026 must be built and installed again (Expo Go already has both, except push notifications).

### 1.8 Push notifications on your phone (Firebase, about 20 min) — *when you want real pushes*
*Activity already works everywhere. Real push notifications need the Nikl test build (not Expo Go) and a free Firebase project, because Android delivers pushes through Google's Firebase.*
- [ ] Go to **console.firebase.google.com** → **Create a project** → name it **Nikl** (Google Analytics: off is fine).
- [ ] In the project: **Add app → Android**. Package name: **`app.nikl`** (exactly). Nickname: Nikl. Skip the other fields → **Register app** → **Download google-services.json**. Put that file in the project folder at **`apps\mobile\google-services.json`** (it's kept out of GitHub). Skip the remaining Firebase steps.
- [ ] **Project settings (⚙) → Service accounts → Generate new private key → Generate key.** A JSON file downloads: this one is **secret**. Don't send it in chat, don't put it in the project folder.
- [ ] Give that key to Expo: in PowerShell, in `apps\mobile`, run `npx eas-cli@latest credentials` → **Android** → **development** → **Google Service Account** → **Manage your Google Service Account Key for Push Notifications (FCM V1)** → **Set up** → **Upload a new service account key** → pick the downloaded file. Then delete the file from your Downloads folder.
- [ ] Tell Claude "Firebase done". Claude then connects the app to it, switches push on for the hosted project, and asks you to make a new test build (1.7).

### 1.9 Usage analytics (PostHog, 5 min) — *optional, before the beta*
*Nikl already records anonymous usage (which screens and steps people use; never names or numbers). It needs a free PostHog account to send it to.*
- [ ] Go to **posthog.com** → **Get started - free** → choose the **EU** cloud (data in Europe) → create an organisation and a project called **Nikl**.
- [ ] Skip the install steps. In **Project settings**, copy the **Project API key** (starts with `phc_`; it's public, fine to send to Claude) and note the host shown (e.g. `https://eu.i.posthog.com`).
- [ ] Send both to Claude; Claude adds them to the app and website settings.

---

### 1.10 Video for Moments (Cloudflare Stream, about 15 minutes) — *needed to post Moments*

You chose a video service for Moments (P49). Until this is done, posting a Moment says it isn't switched on yet; the sample videos still play locally.

1. Go to **dash.cloudflare.com** and sign up (or log in). Add a payment method: Stream costs **$5 for every 1,000 minutes of video stored** and **$1 for every 1,000 minutes watched**, billed monthly.
2. In the left menu open **Stream** and turn it on.
3. Copy your **Account ID** (right side of the Stream page). It isn't secret: you can paste it in chat.
4. **My Profile → API Tokens → Create Token → Custom token**: name it "Nikl Stream", permission **Account · Stream · Edit**, your account only. Copy the token. **This one is secret: don't paste it in chat.**
5. In **Supabase → Project Settings → Edge Functions → Secrets**, add `CLOUDFLARE_ACCOUNT_ID` (the Account ID) and `CLOUDFLARE_STREAM_TOKEN` (the token).
6. Tell Claude it's done. Claude deploys the `moments` function and gives you the webhook address to paste in **Stream → Settings → Webhooks**; Cloudflare then shows a **signing secret**, which you add as the Supabase secret `CLOUDFLARE_STREAM_WEBHOOK_SECRET` (again, not in chat).

## 2. Start now: these take weeks

### 2.1 Register the business — *longest lead time*
Razorpay marketplace payments, the Google Play organisation account, SMS sender registration (DLT) and GST invoices all need a registered business.
- [ ] Talk to a **CA**: Private Limited or LLP, founders and shareholding.
- [ ] Incorporate (MCA SPICe+ for a Pvt Ltd, usually 1–3 weeks), then get the company **PAN** and open a **current bank account**.
- [ ] Ask the CA about **GST registration** and how GST and TCS apply to Nikl's booking fee.

### 2.2 D-U-N-S number (free, can take up to ~30 days) — *needed for Google Play and Apple organisation accounts*
- [ ] After the company is registered, request a D-U-N-S number from **Dun & Bradstreet** (Apple's free D-U-N-S lookup page also works).

### 2.3 SMS for real logins: DLT registration + MSG91 (1–3 weeks)
Indian rules (TRAI) require every business that sends SMS to register on a DLT portal.
- [ ] Register your company as a **Principal Entity** on one DLT portal (e.g. Jio, Airtel, Vodafone Idea, BSNL), with incorporation certificate, PAN and an authorisation letter.
- [ ] Register a 6-letter **sender header** (e.g. `NIKLAP`).
- [ ] Register the **OTP template**: `Your Nikl code is {#var#}. It expires in 10 minutes. Don't share it with anyone.`
- [ ] Create an **MSG91** account and add your DLT entity ID, header and template ID.
- [ ] Tell Claude it's done. Claude connects Supabase login to MSG91. Until then, login uses test numbers.

### 2.4 Razorpay account + Route — **test keys needed now** (booking is built and waiting for them)
*Booking works today with pretend payments on your computer. With test keys, Claude switches it to real Razorpay test payments (UPI test IDs, no real money).*
- [ ] **dashboard.razorpay.com** → Sign up → switch to **Test Mode** (toggle at the top).
- [ ] **Account & Settings → API Keys → Generate Key.** Copy the **Key ID** (starts with `rzp_test_`; fine to send to Claude) and save the **Key Secret** in your password manager (never in chat).
- [ ] In PowerShell, in the project folder, store the secret for the hosted project yourself:
  `pnpm exec supabase secrets set RAZORPAY_KEY_SECRET=` followed by the secret (no spaces). Tell Claude "Razorpay secret stored" and send the Key ID; Claude does the rest (key ID, payment mode, webhook secret, testing).
- [ ] For your local copy, add one line to `supabase\functions\.env` (git-ignored): `RAZORPAY_KEY_SECRET=` + the secret.

**Later (before the beta), the original steps:**

### 2.4b Razorpay live mode and Route (test keys same day; going live takes days to weeks)
- [ ] **dashboard.razorpay.com** → Sign up.
- [ ] In **Test mode** → Settings → **API Keys** → generate a test key. Save the **key secret** in your password manager and don't paste it in chat.
- [ ] Submit **KYC** for live mode: business PAN, bank account, and a website with **Privacy, Terms, Refund and Contact** pages. Claude can draft these pages.
- [ ] Ask Razorpay support to enable **Route** (marketplace / split settlements). Explain that Nikl sells event tickets for many organizers and money is split to each organizer's account.

### 2.5 Protect the name
- [ ] Buy a domain: check **nikl.app**, **nikl.in**, **getnikl.com** at any registrar.
- [ ] Claim **@nikl** (or **@nikl.app** / **@niklbbsr**) on Instagram, X and YouTube.
- [ ] Ask a **trademark agent** to search and file "Nikl" at **IP India** in classes **9** (software), **41** (events) and **42** (online platform). E-filing is about ₹4,500 per class for startups and individuals, about ₹9,000 for other companies.

### 2.6 Legal review
- [x] Claude drafted the **privacy notice**, **terms** and **refund policy** (4 Dec 2026): `/privacy`, `/terms`, `/refund-policy` on the website, linked from the login screens, the footer and the app's Settings. They describe what Nikl actually does today.
- [ ] Appoint a **grievance officer** (you, at first, is fine): tell Claude their **name and an email address** that gets answered. These are public on the privacy page, so they're fine to share in chat. Claude adds them and the business name to `apps/web/src/lib/legal.ts`.
- [ ] A lawyer reviews the three pages (DPDP Act notice, refund rules, liability) and an **organizer agreement** (Claude can draft it). Send Claude their changes.
- [ ] For **Google Play**: the privacy policy link is `https://<your domain>/privacy` and the account deletion link is `https://<your domain>/account/delete`.

---

## 3. Before the beta (weeks 8–11)

| Task | Your steps | Then Claude |
|---|---|---|
| **Web hosting: Vercel** | vercel.com → sign up with GitHub → **Import** the repo → root directory `apps/web`. Commercial use needs the **Pro** plan; Hobby is non-commercial only. | Sets environment variables and configures preview/production deploys. |
| **App builds: Expo / EAS** | Moved up to **1.7** (needed now for the phone map). | Build profiles are ready in `apps/mobile/eas.json`. |
| **Google Play Console** | Create an **organisation** account (needs D-U-N-S), pay the one-time **$25**, complete identity checks, create the app "Nikl". | Drafts the store listing, Data safety answers and screenshots. |
| **Supabase staging + production** | Create `nikl-staging` and `nikl-prod` (Mumbai). Production on the **paid** plan. Add secrets in each project's settings. | Links the projects, runs migrations and sets up deploys. |
| **Sentry + PostHog** | Sign up (free tiers) and create projects. | Adds crash reporting and analytics. Sentry DSN and PostHog key are safe to share. |
| **Google Places API key** | Google Cloud Console → enable **Places API** → add billing → create a key restricted to your domain and app. | Adds venue search for organizers. |
| **AWS (image moderation)** | Create an AWS account (or choose another provider). | Connects image checks for user posts (week 5). |
| **Apple Developer** (for iOS, ~week 13) | Organisation account (needs D-U-N-S), **$99/year**. | Builds and submits to TestFlight and the App Store. |

## 4. Only you can do these

- [ ] **Test the prototype** with 10–15 students and 5 organizers: https://claude.ai/artifact/UbPm4BPf2FcFVg8JyzELv9 (share it from the page's Share menu first). Claude can write the test script and questions.
- [ ] **Line up 30–50 launch partners** (run clubs, studios, cafés, comedy and music collectives, trek groups, college clubs). Claude can write the pitch one-pager, WhatsApp/DM messages and an organizer FAQ.
- [ ] **Decide who builds:** a hired team as in DEV_PLAN §7, or mostly Claude with a smaller team.
- [ ] **Decide the open questions** in [DECISIONS.md](DECISIONS.md#open-questions), starting with company structure (payout timing is now decided: 24 hours after each date, P31).

## 5. What Claude can start right now, without waiting for you

| Work | Needs from you first |
|---|---|
| **Week 2 code:** clubs/venues/events data layer, organizer web dashboard (create/edit events, weekly repeats), server-rendered event and club pages, server-side login on the web | Nothing (testing it live needs 1.1 Docker) |
| **Profile set-up screen** (name, username, area, interests, 18+) | Nothing |
| **Poster-to-event function** (built and tested with a mock) | The Anthropic key (1.6) to run it for real |
| **Draft legal pages** for the website: privacy, terms, refund, contact | Nothing. A lawyer must review them. |
| **Organizer outreach kit** and **prototype test script** | Nothing |
| **App icon and splash screen** with the Nikl wordmark | Nothing |
| **First commit + private GitHub repo + CI** | Your go-ahead (1.3) |
| **End-to-end login test, database types, Supabase CLI upgrade** | Docker (1.1) |
