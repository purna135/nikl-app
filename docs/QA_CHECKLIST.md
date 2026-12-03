# Nikl release check (week 10)

The test pass for the release candidate before the closed beta (DEV_PLAN §7, week 10). Anyone can run it: the founder, a tester or a friend with an Android phone. Tick each box, and for anything that fails write down **the phone, what you did, what you expected and what happened** (a screenshot helps). Send that list to Claude.

## Phones

Try at least **6 Android phones**, mostly cheap ones, because that's what most students in Bhubaneswar use:

| # | Phone (brand, model) | RAM | Android version | Who | Done |
|---|---|---|---|---|---|
| 1 | e.g. Redmi A-series / Realme C-series / Samsung Galaxy A0x | 2–3 GB | | | ☐ |
| 2 | | 2–3 GB | | | ☐ |
| 3 | | 3–4 GB | | | ☐ |
| 4 | | 4 GB | | | ☐ |
| 5 | | 6 GB+ | | | ☐ |
| 6 | | any | Android 10 or older | | ☐ |

**How to install:** the test build from NEXT_STEPS 1.7 (it has the map), or Expo Go for everything except the map. **Until SMS login is set up (NEXT_STEPS 2.3), use your laptop's local server** ("Starting everything" in NEXT_STEPS; phones on the same Wi-Fi, test numbers like 98765 43210 with code 123456). Once SMS works, repeat the pass against the online test server with real numbers.

**Before you start on each phone:** turn on **Settings → Accessibility → Font size: largest** for one round, and turn on **TalkBack** for a few screens (section 9).

## 1. First open and login

- [ ] The app opens in under about 5 seconds on a cheap phone, with the Nikl splash, no white flash.
- [ ] Log in with a phone number: the code arrives, typing it logs you in.
- [ ] Wrong code: a clear message, no crash.
- [ ] The login screen links to **Terms** and **Privacy notice**, and they open.
- [ ] Profile set-up: name, username, area, interests, birth year. Under 18 is refused politely.

## 2. Explore and events

- [ ] **Explore** opens on the map with pins around Bhubaneswar. Moving and zooming the map is smooth.
- [ ] Filters (Tonight, This weekend, Free, a category) and search work; the list view shows the same events.
- [ ] An event page loads its poster, date, place, club and price. **Save** works and shows under your saved events.
- [ ] Sharing an event to WhatsApp shows a preview card; tapping the link on a phone with Nikl opens the event.
- [ ] A **Featured** row shows on Home when something is featured.

## 3. Home, posts and stories

- [ ] Home scrolls smoothly through at least 30 posts without stutters or blank boxes. Photos appear quickly on 4G.
- [ ] Story circles open, tap to go forward, swipe down to close.
- [ ] Post a photo (from the gallery): it says it's being checked; after an admin approves it, followers see it.
- [ ] Like, unlike, follow, unfollow: the counts change at once and stay right after reopening.
- [ ] ⋯ → **Report** and **Block** work; a blocked person disappears.
- [ ] Doing something many times very fast (e.g. following 200 clubs) eventually says "You're doing that a lot…", and nothing breaks.

## 4. Booking and tickets (test payments)

- [ ] **RSVP** to a free event: it's in **Tickets** with a QR code.
- [ ] **Book** a paid event: pick tickets, pay on the pay page in test mode, come back: the ticket is there.
- [ ] Close the app during payment and reopen: the booking is either done or released after 10 minutes, never stuck.
- [ ] A full event says **Sold out** and offers the **waitlist**.
- [ ] Cancel a free RSVP: the spot goes to the waitlist.
- [ ] A women-only event asks you to confirm before booking.

## 5. At the door (club team)

- [ ] You → **Door check-in** → pick a date → scan a ticket's QR: green tick, the name and ticket type.
- [ ] Scan the same ticket again: "already checked in" with the time.
- [ ] **Aeroplane mode** on: scanning still works; turn it off and the check-ins sync.
- [ ] The camera asks for permission once, with a clear reason.

## 6. Activity and notifications

- [ ] Someone follows you, likes your post or books an event: it shows in **Activity** (the heart on Home).
- [ ] Settings → notification switches save and stay saved.
- [ ] (When push is set up, NEXT_STEPS 1.8) a push arrives with the app closed and opens the right screen.

## 7. Profile and City Passport

- [ ] **Edit profile**: change the photo, name, bio; a new photo or bio says it's waiting for a check.
- [ ] Followers / following lists open from the counts.
- [ ] The City Passport shows events and clubs gone to and badges; a badge appears after being checked in at an event.

## 8. Your data and account

- [ ] Settings → **Download my data**: the share sheet opens with your data.
- [ ] Settings → **Privacy notice**, **Terms**, **Refund policy** open.
- [ ] Settings → **Delete my account** on a spare test account: type `delete`, confirm, you're logged out; logging in again with that number starts a fresh account.
- [ ] Deleting an account that owns a club (or has a paid ticket coming up) is refused with a clear reason.

## 9. Accessibility (largest font + TalkBack)

- [ ] With the **largest font**, no text is cut off or overlapping on Home, an event, booking, Tickets and Settings.
- [ ] With **TalkBack** on, every button says what it does (the heart, ⋯, back arrow, share, close), and photos have a description.
- [ ] Everything you can tap is big enough to hit easily with a thumb.
- [ ] Text is readable in bright sunlight, in light and dark mode.

## 10. Slow network and a busy phone

- [ ] On slow 3G or weak 4G (or Settings → Developer options → network throttling), screens show a loading state, then load. No endless spinner.
- [ ] With no internet, screens say so calmly and work again when it's back (pull to refresh).
- [ ] Switch to another app for 10 minutes and come back: Nikl continues where you were (or reloads quickly), still logged in.
- [ ] Use the app for 15 minutes on a 2–3 GB phone: it doesn't get slow, hot or crash.

## 11. Website (on a phone browser and a laptop)

- [ ] The home page, Explore map, an event page and a club page load quickly on a phone browser.
- [ ] Booking and paying work on the website.
- [ ] The footer links (Privacy, Terms, Refunds, Delete your account) work.
- [ ] Account page: **Download my data** downloads a file; **Delete my account** explains and asks to confirm.

## After the pass

- [ ] Every failure is written down and sent to Claude.
- [ ] Once those are fixed, re-check only the failed items on the same phones.
- [ ] Then the release candidate is ready for the closed beta (week 11).
