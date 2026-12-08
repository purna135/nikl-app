# Nikl: what works today

> A plain-English tour of every feature that exists right now: what it does, where to find it and who can use it.
> Checked against the code at the end of **week 10 (4 Dec 2026)**. For developers: [DEVELOPING.md](DEVELOPING.md).
> This guide is updated with every chunk of work, before it is committed (see DEVELOPING.md, "Team routine").

## What Nikl is

Nikl is "Instagram for events, activities and clubs" in Bhubaneswar. It is for people aged 18 to 30 who want to find what's on in the city: runs, gigs, workshops, treks, markets, open mics and more. You can see events on a map, follow clubs and people, watch 24-hour stories, post photos from your plans, like and save posts, and book a spot: a one-tap RSVP for free events, or a paid ticket paid with UPI (test payments only, for now). Tickets have QR codes that the club scans at the door. Clubs and organizers get a free page and a dashboard to add events, post updates, share stories, check people in, refund and see their sales. There is a phone app (Android first) and a website. The website is for links people share on WhatsApp, for people without the app, and for organizers who prefer a laptop.

## Who can do what

| Word used below | Meaning |
|---|---|
| **Anyone** | No account needed. |
| **Logged in** | Signed in with a phone number. |
| **User** | Anyone with an account: explore, book, post, follow. |
| **Organizer** (also "club team") | A user who created a club, or was added to one. Every organizer can do everything for that club: events, tickets, money, refunds, posts and check-in at the door (P45). |
| **Nikl admin** | Nikl staff. Added by hand in the database, never through the app. |

There are three kinds of account: **user**, **organizer** and **Nikl admin**, all with the same login. At sign-up people pick **Go to events** (the default) or **Host events too**, which takes them to creating their club; anyone can start a club later too.

How far each feature has been tried:

- **Tried in the browser**: the website feature has been used end to end on a computer.
- **Built, not yet tested on a phone**: the app feature passes all the automatic checks, but nobody has used it on a real phone yet. Phone testing is the founder's next step ([NEXT_STEPS.md](../NEXT_STEPS.md) 1.2 and 1.7).

## Where things are

### The phone app

Four tabs along the bottom:

| Tab | What's there |
|---|---|
| **Home** | Stories (with **Your plans** first), the feed of club posts and posts from people you follow, "Clubs you might like". A **+** button at the top makes a post or shares your plans; the **heart** opens Activity (with a count of new items). |
| **Explore** | Everything on in the next 60 days, on a map or as a list, with filters and search. |
| **Tickets** | Your bookings: **In progress** (unpaid, with a countdown), **Upcoming** with QR codes, **Waitlist**, **Refunds and cancellations**, and **Past**. |
| **You** | Log in, your profile with your counts, your posts, your Saved events, **Door check-in** (only for organizersstaff), **Notifications** (settings), log out. |

Other screens open on top of the tabs: **Log in**, **Set up your profile**, an **event** screen, **Book** (pick tickets), a **club** profile, a **person's** profile, a single **post**, the full-screen **story viewer**, the two composers, **New post** and **Share your plans**, **Activity**, **Notification settings**, and for club teams the **Door check-in** list and scanner.

While the app is being built, there are two ways to run it on a phone:

- **Expo Go**, a free app from the Play Store that loads Nikl from a developer's computer. Everything works except the map: Explore shows the list instead.
- **Nikl's own test build** (called a "development build"), installed once from Expo's build service. Same app, plus the map. Week 5 added photo picking, which needs new parts inside the app, so a test build made before week 5 has to be built again.

### The website

| Address | What's there | Who |
|---|---|---|
| `/` | Home: "This weekend" picks (or "Coming up" when the weekend is empty) and the 12 categories. | Anyone |
| `/explore` | A map (the default) or grid of upcoming events, with filters and search. | Anyone |
| `/e/<event>` | An event page, for example `/e/tuesday-track-intervals`. | Anyone |
| `/e/<event>/book` | Pick a date and tickets, then RSVP or go on to pay. | Logged in, with a finished profile |
| `/pay/<link>` | The pay page, for bookings from the website and the app. | Anyone with the link |
| `/tickets` | Your bookings and entry codes. | Logged in |
| `/c/<club>` | A club page, for example `/c/patia.pacers`. | Anyone |
| `/login` | Phone login. | Anyone |
| `/account` | Your phone number, links to your tickets, your profile and the organizer dashboard, log out. | Logged in |
| `/account/setup` | Set up or edit your profile (needed to book). | Logged in |
| `/organizer` | Organizer dashboard: create a club page, manage events, money, stories, posts and the team. | Logged in (tools need club team) |
| `/organizer/events/new` | New event form. | Club team |
| `/organizer/events/<id>` | Manage one event. | Club team |
| `/organizer/events/<id>/guests/<date>` | Guest list and check-in for one date; refunds. | Organizers |
| `/organizer/posts/new` | New club post. | Club team |
| `/organizer/stories/new` | New club story. | Club team |
| `/admin/clubs` | Review new club pages. | Nikl admin |
| `/admin/moderation` | The review switch, posts and stories to check, profile photos and bios to check, and reports. | Nikl admin |
| `/admin/refunds` | Every refund and its state; send waiting ones; retry failed ones. | Nikl admin |
| `/admin/featured` | Feature events on Home for some days; stop featuring. | Nikl admin |
| `/privacy`, `/terms`, `/refund-policy` | The privacy notice, terms and refund policy (beta versions; a lawyer checks them before launch). | Everyone |
| `/account/delete` | Delete your account (explains what's deleted and kept; logged-out visitors see how). | Everyone (deleting: logged in) |

The website has no social feed, no stories and no posts by people. Those live in the app (decision D9 in [DECISIONS.md](../DECISIONS.md)).

## Features

### 1. Phone login (one-time code)

- **What it does:** You type your Indian mobile number, get a 6-digit code by text message (an "OTP", one-time password), and type it in. No password, no email. Numbers can be typed any common way, like "98765 43210" or "+91-98765-43210".
- **Where:** Both. In the app: You tab, then "Log in with your phone" (it opens as a sheet). On the website: "Log in" in the top bar.
- **Who:** Anyone with an Indian mobile number. By continuing, you confirm you are 18 or older.
- **Good to know:** Your phone number is private. It never appears on your public profile, and organizers never see it. When Nikl asks you to log in (for example after tapping Follow), it brings you back to where you were. Otherwise the website takes you to your account page.
- **Today:** Real text messages are not switched on yet. Login works only with the test numbers on a developer's own computer (see "Try it yourself"). Website: tried in the browser. App: built, not yet tested on a phone.
- **Coming later:** Real text messages through MSG91, once Nikl's business and SMS sender registration are done ([NEXT_STEPS.md](../NEXT_STEPS.md) 2.3).

### 2. Profile set-up (18+)

- **What it does:** After your first login, the app asks for your name, a username, the area of Bhubaneswar you usually hang around, at least 3 interests and the year you were born. You must be 18 or older. Your birth year is private. Your interests and area help order your Home feed.
- **Rules:** Usernames use 3 to 24 letters, numbers, dots or underscores, and must be unique. Interests come from the 12 categories (pick 3 to 12).
- **Where:** Both. In the app it opens after your first login; if you leave it half done, the You tab shows "Finish setting up". On the website it's `/account/setup` (see 27). Posting, sharing your plans and booking need a finished profile.
- **Who:** Logged in.
- **Today:** App: built, not yet tested on a phone. Website: tried in the browser.
- **Coming later:** Adding a profile photo and a bio (there is no screen for them yet). City Passport badges (week 9).

### 3. Browsing without logging in

- **What it does:** You can look around without an account. The Home feed, club stories, Explore, event pages, club pages and people's profiles all work. When you tap Follow, Like, Save, **+** or **⋯**, Nikl asks you to log in first, then brings you back.
- **What's public:** Events, posts and stories of clubs that Nikl has approved, and people's public posts once Nikl has checked them (on their profiles). Drafts are never public. People's stories are only for their followers.
- **Where:** Both.
- **Who:** Anyone.

### 4. Explore: map, list, filters and search

- **What it does:** Shows every public event in the next 60 days, each at its next date. Map pins show the category's emoji. Tap a pin to see the event's card. When several events share a venue, their pins fan out so each one can be tapped. Events without a map pin still appear in the list, and Explore tells you how many.
- **Filters:** Any time, Happening now, Today, Tonight (from 5 PM), This weekend, Next 7 days, plus Free and the 12 categories. All times are India time.
- **Search:** By event name, club, venue or area (try "patia").
- **Where:**
  - Website (`/explore`): opens on the map, with a list beside it. Switch to Grid for a grid of cards. When nothing matches, "Clear filters" resets everything.
  - App (D14, 4 Dec 2026): the tabs **Events · Clubs** are the title. Events has a search box with a map/list button beside it, then a filter row: **When ▾** (Any time, Happening now, Today, Tonight, This weekend, Next 7 days, in a small menu), **Free** and the categories. The **map** (Expo Go too) has a count pill, a refresh button and a **swipeable row of event cards** at the bottom that follows the pins: swipe to move between events, tap a pin to jump to its card, tap a card to open the event. While you type a search the cards step out of sight (they don't ride up with the keyboard) and come back where they were. If the map can't load it says so, with **Try again** and **Show the list**. The **list** is grouped by day (**Today, Tomorrow, Sat, 14 Dec…**) with "Clear filters" when filtering. Pull down to refresh the list.
  - Links can pick a filter: `/explore?category=music` works on both. The app also understands `?when=weekend`.
- **Who:** Anyone.
- **Today:** Website: tried in the browser. App list: built, not yet tested on a phone. App map: built, waiting for the first test build to be installed on a phone.
- **Known limit:** Filters only look at each event's next date. A weekly event whose next date is today won't show under "This weekend", even if it also runs on Saturday. This is an open question in [DECISIONS.md](../DECISIONS.md#open-questions).
- **Coming later:** A "Surprise me" swipe mode (after launch).

### 5. Event pages

- **What you see:** The poster (or a soft coloured tile with the category's emoji), the category, the title and the club (tap to open it). Then the next date and time and how many more dates there are, the venue and address, and the price ("Free", "From ₹199" or "Free + paid"). An age limit or "Women only" shows when the club set one. Below: the description, the refund policy and tags. When an event has several dates, each date is listed with its ticket types and "N left" or "Full".
- **The app's event page** (D13, 4 Dec 2026): the poster fills the top (on a soft blurred copy of itself) with round **back, share, save and ⋯** buttons over it; a bar with the title fades in as you scroll. Then the category (and Women only / age limit), the title, "by" the club, **like, comment and share**, "12 likes · View 3 comments", and **which of your friends are going** (people you follow who follow you back and share that they're going). The key facts sit in one card: **when** (day, start to end time, "+2 more" jumps to the dates), **where** (venue and address; tap for directions) and **price** (with spots left and how many are going). Then **About** (folded after 6 lines, "Read more"), **Dates and tickets**, a **map of the venue** (tap for directions), the **latest two comments** with "Add a comment…", and **Hosted by** (the club's logo, @handle, followers and **Follow**). The bottom bar shows the price and next date with **Book** / **RSVP** / **Join the waitlist**. ⋯ → **Report event**.
- **Venue:** The website shows a small map image when the event has a map pin, and a "Get directions" link that opens Google Maps. The app shows a map image too (Mapbox) and opens directions when tapped.
- **Share:** The website has **Share** (the device's share menu where there is one, otherwise it copies the link) and **WhatsApp**. In the app (D18), Share opens Nikl's share sheet with a preview of an **image card** (the poster, date and time, title, place, price, club and the Nikl name): **Share as image** (for a WhatsApp or Instagram status, a story or a chat), **WhatsApp** (the details as a message), **Copy details** and **More** (the phone's own share menu). The event's web link is added to the text, and "Copy details" becomes "Copy link", once Nikl's website is live (`EXPO_PUBLIC_SITE_URL`, NEXT_STEPS 2.5).
- **Share to your plans** (app): turns the event into a 24-hour "Your plans" story for your followers (see 8). Shown while the event has an upcoming date.
- **Previews:** When a website event link is shared on WhatsApp or found on Google, it shows the title, date, venue, club and poster.
- **Save:** Bookmarks the event (see Saved).
- **Booking:** **Book** (or **RSVP** when every ticket is free) opens the booking page (see 23). In the app, an event with no ticket types at all says "Free entry. No booking needed, just turn up."
- **Special cases:** A cancelled event says so. An event with no dates left says "No upcoming dates right now".
- **Where:** Both. Website: `/e/<event>`. App: tap any event, post, story button or map card.
- **Who:** Anyone. Save and Share to your plans need a login.
- **Today:** Website: tried in the browser. App: built, not yet tested on a phone.
- **Coming later:** "Add to calendar" is planned for launch.

### 6. Club pages and club profiles

- **Website (`/c/<club>`):** The club's emoji avatar, name, a verified tick if Nikl has verified it, its @handle, what kind of group it is ("Run club"), area and rating. Then a **Follow** button with the follower count, the bio, upcoming events, and a grid of the club's posts. Tapping a post about an event opens the event.
- **App** (D20, 4 Dec 2026): laid out like a profile: the logo with the name, tick, @handle · area and three numbers beside it (upcoming events, followers, rating or "New on Nikl"); the bio and its category (tap for Explore); **Follow** and **Share** (organizers of the club see **Manage club**, which switches to the club); a **Next up** card for its soonest event with **Book**; then **Upcoming events**, **Posts** and **Moments** tabs. ⋯ → **Report club**.
- **Good to know:** "Verified" is different from "approved". Every public club was approved by Nikl. The verified tick will need a business check (KYC) when payments arrive. Ratings shown today come from the sample data; Nikl doesn't collect reviews yet. A club's stories show in the Home stories row, not on its profile.
- **Who:** Anyone. Follow needs a login.
- **Today:** Website: tried in the browser. App: built, not yet tested on a phone.
- **Coming later:** Reviews after launch.

### 7. The Home feed (app)

- **Stories row:** At the top (see 8).
- **The + button** (top right): opens a small menu with **New post** (see 9) and **Share your plans** (see 8).
- **Post cards**, like Instagram, from clubs and from people you follow:
  - A header with the avatar (with a story ring when they have a live story), the handle, a verified tick for clubs, a **Follow** link if you don't follow them yet, and **⋯** (report, block, or delete your own; see 14).
  - Club posts: the post's photo, or the event's poster, or a coloured tile with the event's name. People's posts: their photos, swipe for up to 5.
  - An **event strip** with the date, time, area and price, and a **Book** or **RSVP** button. It opens the event page, where you can book. It shows while the event still has an upcoming date.
  - **Like**, **comment**, **share** and **save** buttons. The comment button opens the event for now; comments come after launch.
  - The number of likes ("Be the first to like this" when there are none), the caption (long ones fold, with "more"), and how long ago it was posted.
  - Posts go live straight away (P48). A post hidden by reports says **Hidden for now** to you.
- **"Clubs you might like":** After the second post. Clubs you don't follow yet, best matches for your interests and area first, each with a Follow button.
- **"You're all caught up":** At the end, with a button to Explore.
- **Refreshing:** Pull down. If it fails, you keep the last feed and a short note says so.
- **Whose posts:** Every approved club's posts. People's posts only from people you follow (friends-only posts only if you follow each other), plus your own.
- **How posts are ordered** (decisions T28 and T29): newer posts first, then a boost for your own posts, for clubs and people you follow, events in the next 3 days, your interests, your area, and a little for likes. At most 2 posts from one club or person. Posts older than 30 days are left out, and so are club posts about events that are already over (people's photo posts stay, without the event strip). Up to 40 posts. Once you follow at least one club, posts from other clubs are marked "Suggested for you".
- **Who:** Anyone. Logged out, you see club posts and club stories, without the personal boosts.
- **Today:** Built, not yet tested on a phone.
- **Coming later:** Comments (after launch).

### 8. Stories (app)

- **What they are:** Photos and event cards that disappear after 24 hours, shown as big circles at the top of Home.
- **The row:** When you're logged in, **Your plans** comes first: your own stories, or a **+** to share one. Then one circle per club or person with live stories: those with something you haven't seen first, then those you follow, newest first. A pink ring means something new; it turns grey once you've watched everything.
- **Three kinds:**
  - **Club stories:** a club's team adds a photo, an event card with a Book button, or both, from the website (see 18). They go out straight away.
  - **Automatic "New" stories:** the first time a club publishes an event, Nikl makes a story for it from the event's details (poster, date, area, price). Moving the event back to draft and publishing again, or restoring a cancelled event, doesn't make another one.
  - **"Your plans":** you share an upcoming event you're going to, with an optional photo and a short note (up to 100 characters). Pick from your saved upcoming events, or start from an event's "Share to your plans" button. Only your followers see it. It goes out straight away (P48).
- **The viewer:** Full screen. Each story shows for 5 seconds. Tap the right side for the next one and the left side for the previous one. Hold to pause. Swipe left to skip to the next club or person, swipe right to go back, and swipe down to close. Tap the name to open their profile. Event stories show a sticker (date, area, price) and a **Book** or **RSVP** button that opens the event. **⋯** reports a story, or deletes your own. It pauses for screen readers, and photo stories wait until the photo has loaded.
- **Seen:** Logged in, Nikl remembers which stories you've watched. Logged out, the rings turn grey only until you close the app.
- **Who:** Anyone can watch club stories. People's stories are only for their followers. Sharing your plans needs a login and a finished profile.
- **Good to know:** Stories about an event disappear once the event has no upcoming dates. Up to 10 stories a day for each club and each person.
- **Today:** Built, not yet tested on a phone. Making club stories on the website: tried in the browser.
- **Coming later:** Replies to stories. "Today" and "Last few spots" automatic stories (with notifications, week 8).

### 9. People's posts (app)

- **What it does:** Post photos from the plans you go to: 1 to 5 photos from your gallery, a caption (up to 2,200 characters), and optionally an event you saved, so people can book it from your post. Choose who sees it: **Public** (your followers' Home, and your profile for anyone) or **Friends** (only people who follow you and whom you follow back).
- **Goes live straight away** (decision P48, replacing P20): people's posts, stories, profile photos and bios show at once; only new clubs are reviewed. Three different people reporting a post hides it ("Hidden for now") until a Nikl admin looks; if it's removed, your profile shows "Removed" with Nikl's reason, and its photos are deleted. Nikl admins can still switch on review for everything in an emergency (`/admin/moderation`).
- **Where:** Home, **+**, then **New post**. App only.
- **Who:** Logged in, with a finished profile.
- **Good to know:** Photos are made smaller (1,080 pixels wide) before uploading, to save data. Up to 10 posts a day. Only events you saved can be tagged (decision P21). A post stays after its event is over; the Book button then disappears. If posting fails, the uploaded photos are removed again. Closing the composer with something added asks before throwing the draft away.
- **Today:** Built, not yet tested on a phone.
- **Coming later:** Tagging events you booked (not scheduled yet; today only saved events). Tagging friends and a "Join me" button (not scheduled yet).

### 10. People's profiles and following people (app)

- **What you see:** Their photo (or initials on a soft colour), how many posts, followers and following, their name, @username and area, and bio. **Follow** (or Following), plus "Follows you" when they follow you. Their posts in a grid, three across (a small mark shows posts with several photos). Tap a post to open it on its own, with its photos, likes, caption, tagged event and "Friends only" when it is.
- **Friends:** two people who follow each other. Friends see each other's friends-only posts.
- **Your own profile** is the You tab (D10, D19): your photo, and beside it your **name**, @username · area and posts · followers · following (short, like "1.2k"), like Instagram; then your bio (or **Add a bio**) and **your interests** as chips (each opens Explore on that category); **Edit profile** and **Your tickets** sharing the width; and a **City Passport** card with your round stamps (the ones you've collected first, in colour), "3/12", and your events, clubs and badges (tap for the whole passport). Then tabs for **Posts**, **Moments**, **City Passport** and **Saved** events. Everything else (notifications, privacy, your clubs, door check-in, your data, about, log out) is behind the **gear** at the top right. Tap your name at the top to switch to one of your clubs. Your Posts and Moments grids start with a **+** tile to add another. **Someone else's profile looks the same**: their photo, name and counts, bio and interests, then **Follow** (black "Follow" or "Follow back", then grey "Following ✓") in the same style as Edit profile, with **Follows you** beside it on the same line when they do; their City Passport card; and **Posts**, **Moments** and **City Passport** tabs. Tapping a Moment opens it in the Moments tab, however old. Report and block stay behind ⋯.
- **Where:** App. Tap a person's name on a post or story.
- **Who:** Anyone can look. Following needs a login.
- **Today:** Built, not yet tested on a phone.
- **Coming later:** Private accounts and follow requests (not scheduled yet).

### 11. Follow, like and save

- **What it does:** Each is one tap. The button changes straight away. If it doesn't work (for example, no internet), it quietly switches back and shows a short message.
  - **Follow** clubs: on website club pages, and in the app on posts, club profiles and suggestions.
  - **Follow** people: in the app, on their profile and on their posts.
  - **Like** posts by clubs and people: in the app.
  - **Save** events: on website event pages, and in the app on the event screen and on posts about an event.
- **Who:** Logged in. Taps while logged out open the login.
- **Today:** Website follow and save: tried in the browser. App: built, not yet tested on a phone.

### 12. Saved

- **What it does:** In the app, the You tab has a **Saved** list: the upcoming events you saved, soonest first. Events that are over drop off the list.
- **Where:** App. On the website you can save events, but there's no Saved list there yet.
- **Who:** Logged in.
- **Today:** Built, not yet tested on a phone.

### 13. Privacy: who sees what

- **Follow and like lists are public, like Instagram** (decision P19, the founder's choice): anyone can see who follows a person or club and who liked a post, plus the counts. No screen lists them yet (coming with profile pages).
- **Blocks are private**, and so are **saves**, your phone number and your birth year.
- **People's stories** go to their followers only. **Friends-only posts** go to friends only.
- **Guest lists** are seen only by the club's organizers.
- **Friends going** (decision P34): when you book a public event, your friends (people who follow each other) are told, unless you switch off **Let friends see when I'm going** in the app's notification settings. Nobody else sees your bookings.

### 14. Report, block and delete (app)

- **Where:** The **⋯** button on every post, story and person's profile.
- **Report:** Pick a reason (spam, nudity, violence, bullying or harassment, hate, scam or fraud, false information, something else) and add a note if you like. Reports are private: Nikl doesn't tell anyone who sent them. Reporting the same thing again updates your report instead of adding a second one. After reporting a person, or something they posted, you can block them straight away.
- **Three reports hide it:** when 3 different people report a post or story, it's hidden from everyone until a Nikl admin looks (see 20).
- **Block** (people only, decision P23): you both stop following each other, and you no longer see each other's posts, stories or profile. Nikl doesn't tell them. Their profile then shows "You blocked @name" with an **Unblock** button.
- **Delete** your own post (its photos too; this can't be undone) or story (it disappears straight away).
- **Who:** Logged in. Tapping ⋯ while logged out opens the login.
- **Good to know:** Clubs can't be blocked. Nikl can take reports about clubs and events, but the app has no button for that yet.
- **Today:** Built, not yet tested on a phone.

### 15. Creating a club page, and Nikl's approval

- **What it does:** Anyone logged in can create a club page from the website's organizer dashboard (`/organizer`). You enter the club's name, a handle (your page address and @name, filled in from the name), a category, an area, what kind of group it is and a short bio. Then press "Create page and send for review". Whoever creates the page becomes its owner.
- **Approval** (decision P15): A new page shows **Waiting for approval**. Until a Nikl admin approves it, the club, its events, posts and stories are visible only to its own team and Nikl admins. You can still set up and publish events while you wait. They go live the moment the page is approved.
- **Other statuses:** **Changes needed** shows the admin's note. **Suspended** means the page is switched off.
- **Limits:** Up to 3 pages waiting for approval per person. Handles must be unique.
- **Where:** Website.
- **Who:** Logged in.
- **Today:** Tried in the browser.
- **Not yet:** There is no screen to edit a club page (name, bio, logo) or to add team members.

### 16. Organizer dashboard: events

- **Dashboard (`/organizer`):** Your club's name, handle, follower count and status. A switcher if you run several clubs. Then panels for events, stories and posts. The events list shows each event's next date, "+N more dates", the venue, its status (Draft, Live, Goes live when approved, Cancelled, Ended) and how many people are going.
- **New event (`/organizer/events/new`):**
  - A poster (JPG, PNG or WebP, up to 5 MB), the event name, category and description.
  - Date, start and end time, in India time. An end time before the start means the event ends after midnight.
  - **Repeats every week:** 2 to 12 weeks. Each week becomes its own date with its own tickets.
  - Venue name (required), address and area, and an optional **map pin**: tap the map, then drag to adjust. Pins must be in India. Events without a pin still show in lists.
  - **Tickets:** Free RSVP, or up to 6 paid ticket types (for example Early bird and Regular), each with a price in rupees and an optional quantity. The form notes that attendees will pay a 4% booking fee on top.
  - Total spots (optional).
  - **Save as draft** or **Publish event**. Publishing an event for the first time also adds an automatic "New" story (see 8).
- **Manage an event (`/organizer/events/<id>`):**
  - Edit the name, category, description and poster.
  - Publish, move back to draft, cancel the event, or restore a cancelled one. Delete a draft.
  - Add, move or remove the map pin. Moving a pin never moves other events at the same venue.
  - See every date with how many are going and ticket sales. Cancel or restore a single future date.
  - **Promo codes** (see 26).
  - A link to the public page.
- **Good to know:** Changes show on the public website straight away.
- **Who:** Club team. Check-in staff can see events but not change them.
- **Today:** Tried in the browser.
- **Not yet:** Changing the time or prices of a date that already has bookings (for now, cancel the date and add a new event).
- **Coming later:** Attendee list, check-in and payouts (week 7). Venue search with Google (needs a Google key). Organizer tools inside the app.

### 17. Organizer dashboard: posts

- **New post (`/organizer/posts/new`):** One photo (optional; JPG, PNG or WebP, up to 5 MB), an event (optional; only your club's upcoming published events; people can book from the post) and a caption (up to 2,200 characters). A post needs at least one of the three. Without a photo, the post shows the event's poster.
- **Publishing** (decision P17): Posts by approved clubs go out straight away, without waiting for a check. While your page waits for approval, posts stay hidden. Up to 20 posts per club per day. Like anything on Nikl, a club post can still be hidden by 3 reports or removed by a Nikl admin (see 20).
- **Posts panel** on the dashboard: your last 10 posts with time, event and likes, and a **Delete** button. Deleting also removes the photo file, so old links to it stop working.
- **Where posts appear:** In followers' Home feed (app), and on the club's page (website and app).
- **Who:** Club team (owners and admins).
- **Today:** Posting and deleting: tried in the browser. How posts look in the app: built, not yet tested on a phone.
- **Not yet:** Posting from the app. More than one photo per post.

### 18. Organizer dashboard: stories

- **New story (`/organizer/stories/new`):** A photo (JPG, PNG or WebP, up to 5 MB; tall 9:16 photos fill the screen best), an event to add a **Book** button for (your club's upcoming published events), or both. It goes out straight away and lasts 24 hours. Up to 10 stories per club per day.
- **Stories panel** on the dashboard: your live stories ("Auto story", "Story: <event>" or "Photo story"), when each was added and how many hours are left, and **Delete** (which also deletes the photo).
- **While your page waits for approval:** stories stay hidden, and they still end 24 hours after they were made.
- **Who:** Club team (owners and admins).
- **Today:** Tried in the browser.

### 19. Nikl admin: club review

- **What it does:** `/admin/clubs` lists club pages **waiting for review**, with each club's name, handle, category, kind, area, bio, and when and by whom it was created. An admin can **Approve**, or **Ask for changes** with a note (the note is required). "Recently reviewed" shows recent decisions and their notes.
- **Finding it:** Links at the top of both admin pages switch between **Club pages** and **Moderation**. Admins also see two banners on the organizer dashboard: "N club pages waiting for review" and "N posts or stories to check".
- **Good to know:** Every decision is written to an internal audit log. Approving a club makes its page and events public straight away.
- **Who:** Nikl admins only. Anyone else sees "Only Nikl admins can see this page."
- **Today:** Tried in the browser.
- **Coming later:** Refunds and featured events (week 9). The database can already suspend a club, but there's no Suspend button yet.

### 20. Nikl admin: moderation

- **Why:** Until automatic image and text checks are set up, a person at Nikl checks people's photos and notes (decision P20).
- **The review switch** (`/admin/moderation`): **Checking first** (the default) means people's photos and notes wait for a Nikl admin before others see them. **Publishing straight away** lets them go out at once, for when automatic checks run or there are very few posts. Club posts and stories, and "Your plans" stories with only an event card, never wait.
- **Posts and stories to check:** new posts and stories from people, anything hidden by 3 reports, and live items that someone reported. Each shows who posted it, its status (Waiting, Hidden by reports, or Live, reported), when, the event, how many reports and why, the photos (click for full size) and the caption or note.
- **Approve** makes it live and closes its reports. **Remove** needs a reason (up to 300 characters). It hides the item, deletes its photos and closes its reports. The person (or, for a club's post or story, the club's owners and admins) gets a notification with the reason, and a removed post shows "Removed" and the reason on the person's own profile in the app.
- **Reports about people, clubs and events:** what was reported, the reason, who reported it, when, and their note. Mark each **Handled** or **Dismiss**.
- **Good to know:** Every decision and every flip of the switch is written to the audit log. Stories leave the queue when their 24 hours are up. Notifications are saved but can't be read anywhere until the Activity screen arrives (week 8), and the organizer dashboard doesn't mark removed posts yet.
- **Who:** Nikl admins only.
- **Today:** Tried in the browser.
- **Coming later:** Automatic checks (AWS for images, Claude for text) so only borderline posts need a person.

### 21. AI poster reading (built, on hold, hidden)

- **What it does:** An organizer uploads the event poster and presses "Fill in details from poster". Nikl's AI (Claude) reads the name, category, date, times, venue, area, price and a short description, and fills in the form. The organizer checks everything before publishing.
- **Today:** Built, but on hold (founder's decision, T23). The button is hidden. It has never run with the real AI; on a developer's computer it can return sample details instead. Each person can read up to 30 posters a day.
- **Who:** Club team, once switched on.
- **Coming later:** Switched on when the founder adds the AI key ([NEXT_STEPS.md](../NEXT_STEPS.md) 1.6).

### 22. Sample data

Local copies of Nikl come with fictional Bhubaneswar clubs (Patia Pacers, Clay & Chai Studio, Old Town Mic and others), venues with map pins, events with free and paid tickets, club posts and automatic club stories. There are no sample people or people's posts: log in to make your own. Every time the local database is rebuilt, the sample events move to the coming week so they are always upcoming, and the sample stories stay up for two weeks.

### 23. Booking and RSVP

- **What it does:** Pick a date, then how many of each ticket type (tap − and +), and add a promo code if you have one. The price updates as you go: tickets, discount, the 4% booking fee and the total. Then:
  - **Free** (the total is ₹0): **RSVP** confirms straight away and your ticket appears in Tickets.
  - **Paid:** your seats are held for **10 minutes** while you pay (see 24). Unpaid holds give their seats back automatically.
- **Rules** (decision P24): up to 10 tickets per booking and 10 of one ticket type. Picking again replaces your own unpaid hold for that date. Sold-out ticket types and ones not on sale yet (or any more) can't be picked. Pressing twice or retrying never makes two bookings.
- **Age:** booking needs a finished profile with your birth year, and you must be 18 or older. Events with an age limit (for example 21+) check it.
- **Women-only events** (decision P28) ask you to tick **I'm a woman** before booking. Nikl doesn't ask for gender anywhere else; the booking remembers what you ticked, and the club may still check at the entry.
- **Where:** Both. Website: **Book** or **RSVP** on the event page opens `/e/<event>/book`; without a finished profile it sends you to `/account/setup` first. App: the same button on the event screen opens the Book screen. If you already have seats on hold for that event, it says so and offers to finish paying.
- **Who:** Logged in, 18+, with a finished profile.
- **Today:** Website: tried in the browser (free RSVP, and a paid booking with pretend payments). App: built, not yet tested on a phone.

### 24. Paying

- **One pay page for both** (decision P25): paid bookings are paid on the website at `/pay/<link>`. The app opens it in an in-app browser, and **Back to Nikl** returns you to Tickets. The link is random and long, like a payment link, so the page needs no login.
- **What you see:** the event, your tickets, any discount, the booking fee, the total, and how long your seats stay held. **Pay** opens Razorpay's payment window: UPI (GPay, PhonePe, Paytm), cards or netbanking. Nikl never sees your card or UPI PIN.
- **Time:** starting to pay gives you a fresh 10 minutes once, but a hold never lasts more than 20 minutes in total. If a payment fails, you can try again while the hold lasts. When time runs out the seats go back and you pick again.
- **Late payments** (decision P27): if money arrives after the hold ran out, you still get the seats if they're free. If the event filled up (or the date was cancelled meanwhile), the booking shows as paid and you get a full refund (see 29).
- **Test mode:** on a developer's computer, payments are pretend: the page says "Test mode: no money moves" with **Pretend it worked** and **Pretend it failed** buttons. A server with no payment setting has payments switched off ("Payments aren't switched on yet").
- **Today:** Pretend payments: tried in the browser. Real Razorpay payments: built, never tried (waiting for the founder's Razorpay test keys, [NEXT_STEPS.md](../NEXT_STEPS.md) 2.4). From the app: built, not yet tested on a phone.

### 25. Tickets

- **What it does:** Lists your bookings in groups:
  - **In progress** (app) / **Waiting for payment** (website): unpaid holds, with **Finish paying**. The app shows a countdown and a **Cancel** button; the website shows when the hold ends.
  - **Upcoming:** confirmed bookings, each ticket with its **QR code**, its code (like `NKL-7K2QX9`) and its ticket type. A group ticket (for example "Squad of 4") has one code that admits several people. Show the QR code at the entry; after scanning, the ticket says "Checked in at 7:42 PM". Free RSVPs have **Cancel RSVP** until the event starts.
  - **Cancelled and refunded:** bookings the club refunded, dates that were cancelled, cancelled RSVPs and late payments, each with where the refund is ("A full refund of ₹1,038 is on its way", then "Refunded ₹1,038").
  - **Past:** events that are over.
- **The app's Tickets tab** (D17, 4 Dec 2026): an **Upcoming · Past** switch (with counts). Upcoming: **Finish booking** (unpaid holds, with a countdown bar), **Your tickets** as ticket stubs (poster, a **Today / Tomorrow / In 3 days / Happening now** label, time and place, a tear line, then "2 tickets · General" with **Show QR**), and the **Waitlist** ("You're #3 in line"). **Show QR** opens the tickets full screen: a big QR code on a white card per ticket, "Ticket 1 of 2", swipe between them. **From 6 hours before** an event, the first QR code is right on its card, ready at the door. Each ticket has **Directions** (Google Maps by the venue's name), **Invite friends** (shares the event) and, for free RSVPs, **Cancel RSVP**. Past: **Been there** (with a "Checked in" badge) and **Refunds and cancellations**.
- **Where:** App: the Tickets tab (pull down to refresh). Website: `/tickets`, also linked from your account page. The pay page shows only how many tickets you got, never the codes, because anyone with the link can open it.
- **Who:** Logged in.
- **No signal at the entry?** The app keeps a copy of your tickets, so the QR codes still show ("Offline: showing your tickets as of 6:58 PM"). Logging out removes the copy.
- **Today:** Website (QR codes, refund notes, Cancel RSVP): tried in the browser. App: built, not yet tested on a phone.

### 26. Promo codes (organizers)

- **What it does** (decision P26): on an event's manage page (`/organizer/events/<id>`), the **Promo codes** panel lists the club's codes for that event or for all events (code, % or ₹ off, how often used, end date) with **Switch off** / **Switch on**. Below it, add a code: 3 to 20 letters or numbers (for example `EARLY10`), % off (1 to 100) or ₹ off, an optional use limit, an optional last day (India time), and "Works for all of the club's events".
- **How it works for people:** a code works once per person, only while it's switched on and not used up or past its last day. The 4% booking fee is worked out on the price after the discount. There's no screen to edit a code: switch it off and add a new one.
- **Who:** Organizers.
- **Today:** Making codes: tried in the browser. Booking with a code: built and covered by the automatic tests.

### 27. Website profile set-up

- **What it does:** The same profile as the app (name, username, area, 3 to 12 interests, birth year; 18+), on the website at `/account/setup`. The booking page sends you here when your profile isn't finished, then brings you back. Your account page has **Edit your profile**.
- **Who:** Logged in.
- **Today:** Tried in the browser.

### 28. Check-in at the door

- **What it does** (decisions P29, T16): organizers scan each guest's QR code. The first scan wins:
  - **Green, "Let them in"** with the name, ticket type and how many it admits.
  - **Amber, "Already checked in at 7:42 PM by Ankit"** for a second scan, or **"Ticket for another date"**.
  - **Red** for a refunded or cancelled ticket, or a code that isn't for this event.
  - Mistakes can be undone.
- **No signal at the venue?** The app saves the date's guest list when the scanner opens. Without internet it checks scans against that list, shows "Checked in (offline, will sync)", and sends them when the connection is back. If someone else scanned the same ticket first, or it was refunded meanwhile, it says so after syncing. Logging out removes the saved guest lists from the phone.
- **Where:** App: You → **Door check-in** (shown to organizers), pick the date, then scan, type a code or search by name. Website: on an event's manage page, **Guest list and check-in →** under each date opens `/organizer/events/<id>/guests/<date>`: a box to type a code (a USB QR scanner types into it too), the guest list with search, **Check in** and **Undo** per ticket, and "12 of 40 in".
- **Who:** Organizers.
- **Today:** Website: tried in the browser (typed codes, a repeat scan, undo). App scanner: built, not yet tested on a phone (it needs the camera).

### 29. Refunds and cancellations

- **The rules** (decision P30): refunds are always **in full, booking fee included**, and take 5–7 working days to reach the guest.
  - **The club refunds one booking:** **Refund** on the guest list (owners and admins; not after the guest checked in). Free bookings show **Cancel RSVP** instead.
  - **The club cancels a date, or the whole event:** everyone who booked a date that hasn't started is refunded (or their RSVP cancelled) automatically and gets a message. Unpaid holds are released, and a payment that lands afterwards is refunded too. The buttons ask before doing it, because it can't be undone.
  - **Guests** cancel their own free RSVP from Tickets until the event starts. Paid bookings can't be cancelled by the guest yet; they ask the club.
- **How the money goes back** (decision T32): the database queues the refund and the `payments` server function sends it to Razorpay straight away. Refunds that can't be sent are retried; after 5 tries they wait for a Nikl admin (see 32).
- **Today:** Tried in the browser with pretend payments (refund, then sent, then "Refunded" on the guest's Tickets page). Real Razorpay refunds: built, never tried (needs the test keys, [NEXT_STEPS.md](../NEXT_STEPS.md) 2.4).

### 30. Money (organizers)

- **What it does** (decision P31): the dashboard's **Money** panel shows totals for **Upcoming dates**, **Paid out after 24 h** (the date just ended), **Ready to pay out** and **Refunded**, then each date with bookings: tickets, check-ins, refunds and sales. Sales are ticket prices after promo codes; the 4% booking fee is paid by guests and goes to Nikl.
- **Payouts:** each date's money is paid to the club's bank 24 hours after it ends, through Razorpay Route. **Not switched on yet:** it needs Nikl's company and live Razorpay account, then each club's payout account (set up by Nikl with the club). The panel shows "Payout account: not set up yet" until then.
- **Who:** Club owners and admins.
- **Today:** Tried in the browser.

### 31. The club's organizers

- **What it does** (decision P45, replacing P32's roles): the dashboard's **Organizers** panel lists everyone who runs the club. Any organizer adds another by their Nikl username (up to 20), and they can do everything too. Organizers can remove each other and anyone can **Leave**; the person who created the club can't be removed. People get an Activity message when added.
- **Who:** Organizers.
- **Today:** Built and covered by the automatic tests; the panel shows in the browser.

### 32. Nikl admin: refunds

- **What it does:** `/admin/refunds` lists every refund (amount, event, guest, reason, state, Razorpay's refund id, tries and the last error). **Send now** sends waiting refunds. A refund Razorpay refused shows **Needs a look**: check the payment in the Razorpay dashboard first, then **Send again**. The organizer dashboard's admin links show how many refunds need a look.
- **Who:** Nikl admin.
- **Today:** Tried in the browser (a pretend refund, sent and shown as Refunded).

### 33. Activity (app)

- **What it does** (decision P33): the heart at the top of Home opens **Activity**, with a dot or count for anything new. It lists, newest first (Today, This week, Earlier):
  - new followers (with **Follow back**) and likes (gathered per post: "Asha and 3 others liked your post");
  - new events from clubs you follow, and friends going to events;
  - reminders, a waitlist spot opening, a paid booking confirmed, refunds and cancelled events;
  - Nikl's checks of your posts, and being added to a club's team.
- Tapping an item opens the event, person, post or your tickets. Opening Activity marks everything as read. It keeps 90 days.
- **Who:** Logged in.
- **Today:** Built, not yet tested on a phone. The messages themselves are covered by the automatic tests.

### 34. Push notifications and settings (app)

- **What it does:** most Activity items also arrive as a notification on your phone, with rules (P33):
  - **Quiet hours, 10 PM to 8 AM:** held until 8 AM, except "starting soon", a waitlist spot and a cancelled event.
  - At most 3 "friends going" notifications a day; a club's new events reach your phone at most twice a week (P10).
- **Settings:** You → **Notifications**. Switch off reminders, friends going, new events, follows or likes (ticket, refund and safety messages stay on), and **Let friends see when I'm going**.
- **Who:** Logged in, on the Nikl app build. **Expo Go can't receive push notifications**; Activity still works there.
- **Today:** The sending side is tested on a computer (it prints the notification instead of sending it). **Real notifications on a phone need Firebase** ([NEXT_STEPS.md](../NEXT_STEPS.md) 1.8) and a new test build.

### 35. Reminders

- **What it does** (P35): for every date you booked, a reminder the day before ("Tomorrow: Indie Night · 8:30 PM at Skyline Terrace") and about 2 hours before ("Starting soon … Have your QR code ready"). Not if you booked just before.
- **Today:** Covered by the automatic tests; shows in Activity. Phone notifications need 1.8.

### 36. Waitlist

- **What it does** (P36): when a date is full, **Book** becomes **Join the waitlist** and you see your place ("You're #3 on the waitlist") and how many are waiting. When spots open (a hold runs out, a refund, a cancelled RSVP, more capacity), the next people in line are told, as many as there are spots. Booking is then first come, first served; an offer counts for 2 hours, then the next person is told. Booking takes you off the list; **Leave** any time.
- **Where:** Website booking page; in the app on the event and Book screens and in Tickets (**Waitlist**). Organizers see "12 on the waitlist" on the guest list.
- **Today:** Website: tried in the browser (join, your place, a freed spot telling the first in line). App: built, not yet tested on a phone.

### 37. More automatic stories

- **What it does** (P37): besides "New" when an event is published, clubs automatically get a **"Today"** story on the day of a date (from 8 AM) and a **"Last few spots"** story when a date in the next week is nearly full (at most a tenth, or 3, spots left).
- **Today:** Covered by the automatic tests ("Last few spots").

### 38. Link previews

- **What it does** (T35): links to event and club pages show a wide preview card in WhatsApp, Instagram and other apps: the poster (or a soft category tile), title, next date, place and club, and the Nikl name.
- **Today:** Tried on a computer (the image renders). Emoji in titles show as empty boxes in the card for now.

### 39. Links that open the app

- **What it does** (T34): tapping a notification opens the right screen in the app. Website-style links (`/e/<event>`, `/c/<club>`) also open the matching app screen. Links shared on WhatsApp will open the app directly once Nikl's domain is bought (NEXT_STEPS 2.5).
- **Today:** Built, not yet tested on a phone.

### 40. Featured events

- **What it does** (decision P38): Nikl admins pick events to feature for 3, 7, 14 or 30 days at `/admin/featured`. They show in a **Featured** row at the top of Home, on the website and in the app, until the time is up. Clubs can't feature themselves.
- **Today:** Website: tried in the browser (featured an event; it showed on Home). App row: built, not yet tested on a phone.

### 41. Your profile: photo, bio and follower lists (app)

- **What it does** (P39): **Edit profile** on your profile changes your photo, name, username, bio (up to 300 characters), area and interests. Profiles show the photo and bio. **A new photo or bio is checked by a Nikl admin first** (like posts, P20): until then others see the old one and you see "waiting for a quick check"; admins approve or decline it at `/admin/moderation` (**Profile photos and bios to check**). Removing a photo is immediate. Tap the **followers** or **following** count (people and clubs) to see who; follow or unfollow from the list.
- **Today:** Built, not yet tested on a phone. The rules are covered by the automatic tests.

### 42. City Passport (app)

- **What it does** (P40): your profile (and other people's) shows how many events and clubs you've been to, a stamp for each kind of event you've tried, and badges: **First night out, Regular, Explorer, All-rounder, Club hopper, Early bird, Night owl, Weekend warrior**. You earn them by going: a ticket checked in at the door. New badges show in Activity. Locked badges say how to earn them.
- **Today:** Earning badges is covered by the automatic tests; the profile section is built, not yet tested on a phone.

### 43. How an event is doing (organizers)

- **What it does** (T37): on each event's manage page, **How it's doing** shows views (each phone or browser counted once a day), views in the last 7 days, saves, bookings and check-ins, and how many views became bookings.
- **Today:** Tried in the browser.

### 44. Usage data and privacy

- **What it does** (T36): Nikl records anonymous usage (for example "an event was viewed", "a booking was confirmed") to learn what works. It never includes names, phone numbers or anything you type, and uses a random id per phone or browser. Switch it off with **Share anonymous usage data** (website: account page; app: settings). Then event views aren't counted either.
- **Today:** Built; nothing is sent until Nikl's PostHog account is connected (no key yet). Event views for organizers work already.

### 45. Delete my account

- **What it does** (P41): in the app (**Settings → Delete my account**) or on the website (`/account/delete`, also linked from the footer), you type **delete** and confirm. Your profile, phone number, posts, stories, photos, likes, saves, follows, badges, waitlist places and notifications are deleted, and upcoming free RSVPs are cancelled. Bookings, tickets and payments stay as money records, shown as "Deleted account". You're logged out everywhere and the same number can start a fresh account. It's refused, with the reason, if you have a paid ticket for an upcoming date, are in the middle of paying, or are the only owner of a live club (a club page still waiting for approval goes with the account).
- **Today:** Tried on the website (the refusal for a club's only owner) and end to end with a test account (deleted, logged out, profile blank). App screen: built, not yet tried on a phone.

### 46. Download my data

- **What it does** (P42): **Download my data** gives you everything Nikl keeps about you. Website: a file from the account page. App: Settings → Download my data opens the phone's share sheet.
- **Today:** Tried on the website. App: built, not yet tried on a phone.

### 47. Privacy notice, terms and refund policy

- **What it does** (P43): plain-English pages at `/privacy`, `/terms` and `/refund-policy`, linked from the login screens, the website footer and the app's Settings. They describe what Nikl actually does.
- **Today:** Beta versions. Before launch a lawyer reviews them and the business name and grievance officer's contact are added (NEXT_STEPS 2.6).

### 48. Limits against spam

- **What it does** (S14): doing something far more than a person would (for example following 200 accounts in an hour or reporting 20 things in a day) shows "You're doing that a lot. Take a break and try again a bit later." Normal use never hits it.
- **Today:** Covered by the automatic tests.

### 49. No overselling

- **What it does** (T38): when lots of people book the same event at once, it never gives out more tickets or spots than it has. A full event says **Sold out** and offers the waitlist.
- **Today:** Tested with 320 bookings at the same moment from 300 test people: exactly the 50 tickets and 40 spots there were.

### 50. When something breaks

- **What it does:** if a screen or page fails, Nikl shows a calm "Something went wrong" with **Try again**, instead of a blank or technical screen.
- **Today:** Website: built. App: built, not yet tried on a phone.

### 51. Running your club from the app (organizers)

- **What it does** (P47): everything an organizer does works in the app, with an **Instagram-style switch**. On **You**, tap your name (or **Switch**) to choose yourself or one of your clubs, or **+ Create a club**. As a club, You becomes the club's home:
  - **New event**: poster, title, category, date and time (and end time), repeats weekly (up to 12), venue, area and address, a **map pin** (in the test build; in Expo Go people see the area), **Free RSVP** (optional spots) or **Paid** ticket types, women-only, description, then **Save as draft** or **Publish**.
  - **Each event**: views, saves, bookings and check-ins; publish, edit, share, **move back to draft**, cancel (everyone is refunded) or delete a draft; its dates (cancel or bring back one date, and **Add a date**: a day, start and end time, spots, and optionally every week for up to 12 weeks, with the same ticket types and prices as the latest date; also on the website's event page); **promo codes** (add, switch on or off).
  - **Each date**: the **guest list** with what people paid, search, **Check in** any guest from the list (and **Undo** any check-in), **Refund** (paid) or **Cancel RSVP** (free) before it starts, and **Open door scanner**.
  - **Money** (sales, fees, refunds, payouts per date), **Organizers** (add by username, remove, leave), **Post**, **Story** and **Moment** as the club, **Posts and stories** (each with its status, "Live", "Hidden after reports" or "Removed by Nikl" with the reason, likes, and **Delete**), **Edit club** (logo, name, category, area, kind and bio; the @handle stays), and the club's public page. The club's home has the same header as profiles (D21).
- **Sign-up:** "Host events too" goes straight to creating your club in the app.
- **Today:** Built, not yet tested on a phone. The website keeps the same organizer dashboard; Nikl admin tools are on the website only. Changes made in the app show on the website within a minute or so.

### 52. Home: events and workshops

- **What it does** (P49, P51, D11): Home shows stories at the top, **Featured** (one featured event is a full-width banner; several are a swipeable row of banners with dots), quick filters across the full width (**All · Today · Weekend · Free**), then **every** upcoming event: from clubs you follow first, then everything else coming up. Each card is laid out like an Instagram post (D12): the club's logo, name and area with **Follow** (then **Following**; tap again to undo; the card stays where it is), a square poster (double tap to like; "Only 3 left" on it when it matters), **like, comment, share and save**, then a calendar tile with the title, venue, price and how many are going, and **Book** or **RSVP** on the right. The time is on the event page. **Share** sends the event's name, date and time, place, price and club (and its web link once the website is live). On **Your plans**, the + stays so you can add more than one story. "Clubs you might like" sits among them. The **+** at the top opens Post, Moment or Your plans.
- **Today:** Built, not yet tested on a phone.

### 53. Moments

- **What it does** (P49): the **Moments** tab shows everything people and clubs post: photos and **short videos** (up to a minute), full screen, swipe up for the next one, newest first. Videos play muted (tap to hear), only the one on screen plays. Each has like, comment, share and ⋯ (report, block, delete your own), and a **Book** bar when it's about an event.
- **Like Reels** (D16, 4 Dec 2026): one Moment per swipe (it snaps, however hard you flick), and the next photos load ahead. Tap a video for sound on or off (a speaker flashes); **double tap to like** (a heart pops); **hold a video to pause** it; a thin line at the bottom shows how far the video has played.
- **Posting a Moment:** + → **Moment**: pick or record a video, add a caption and (optionally) an event; people and clubs both can. Videos are processed by Cloudflare Stream and appear a minute or so later.
- **Today:** Built, not yet tested on a phone. Posting Moments needs Nikl's Cloudflare Stream account (NEXT_STEPS 1.10); until then the app says it isn't switched on yet. Locally there are two sample videos.

### 54. Comments

- **Replies** (P52): tap **Reply** under a comment to answer it (your reply starts with their @name and sits under the comment, one level deep like Instagram). The person you replied to is told ("New reply"). Deleting a comment deletes its replies.
- **What it does** (P48, P51): comment on any post, Moment or event you can see (up to 1,000 characters). Delete your own; the person (or club) whose post it is can delete any comment on it; report the rest (three reports hide a comment). The author is told in Activity, and by push with the **Likes and comments** setting.
- **Today:** Built, not yet tested on a phone; the rules are covered by the automatic tests.

### 55. All clubs

- **What it does** (P50, D14): Explore → **Clubs** lists every club on Nikl (most followed first) with search and categories. Each row shows the logo, name and tick, what and where, followers ("1.2k") and upcoming events, and a **Follow** pill of one width (black; **Following ✓** once you follow).
- **Today:** Built, not yet tested on a phone.

### 56. The map in Expo Go

- **What it does** (T39): Explore opens on the map in Expo Go too, using a lighter web map; Nikl's own test build keeps the faster native map. Same pins and event cards.
- **Today:** Built, not yet tested on a phone.

### 57. Activity and settings

- **What it does** (D10): Activity groups items by **Today, This week, Earlier**, with avatars, an icon for each kind, unread dots, **Follow back**, and the new comment notices. Settings is one calm screen behind the gear (Account, Notifications, Privacy, Your clubs, Your data, About, Log out). Every control icon now uses one simple outline style.
- **Today:** Built, not yet tested on a phone.

### 58. Likes and comments on events

- **What it does** (P51): events are posts too. Like an event (the heart), comment on it, share it with friends and save it, from its card on Home or from the event screen ("12 likes · View 3 comments"). The club's **organizers are told about every comment** in Activity (and by push with the likes-and-comments setting); tapping the notice opens the event with its comments. They can delete any comment on their events; you can delete your own and report the rest (three reports hide a comment). Only published events you can see can be liked or commented on.
- **Today:** Built, not yet tested on a phone; the rules are covered by the automatic tests. Locally, `pnpm db:accounts` adds a few likes and a comment thread on Rooftop Indie Night.

### 59. Icon-only tabs

- **What it does** (D11): the bottom tabs show only their icons (Home, Explore, Moments, Tickets, You); screen readers still read their names.
- **Today:** Built, not yet tested on a phone.

### 61. Find people

- **What it does** (P53): Explore → **People**. Search by **name or @username** (never by phone number). With nothing typed, **People you may know**: people who follow you (**Follow back**), friends of friends ("Followed by Riya + 2"), people at the same events ("Went to Rooftop Indie Night", only people who share that they're going) and people with your interests in your area ("Also into Music"). Each has **Follow**. At the end, **Invite friends to Nikl**. Logged-in people only.
- **Privacy:** Settings → Privacy → **Let people find me** (on by default). Off keeps you out of search and suggestions; people can still reach your profile from your posts and lists. Blocked people never show up either way.
- **Today:** Built, not yet tested on a phone; the rules are covered by the automatic tests.

### 60. Nikl's own dialogs

- **What it does** (D15): every question and message in the app ("Delete this comment?", "Cancel this booking?", the ⋯ menu on a comment…) is a Nikl card in the app's colours, in light and dark mode, instead of the phone's plain white box. One or two buttons: a card in the middle, the main button on the right (red when it deletes). Three or more: a sheet from the bottom with Cancel at the end. Tapping outside or Back counts as Cancel.
- **Today:** Built, not yet tested on a phone.

### 62. More organizer tools (app and website)

- **What it does** (D23), for organizers of a club, in the app (switch to the club on **You**) and in the website's dashboard:
  - **Edit a date**: open a date (app: event → a date → **Edit date**; website: the event page → **Edit date** under a date). Change the day and time, the spots, and the ticket types and prices. Spots and ticket quantities can't go below what's booked, and a ticket type with sales can't be removed. New prices are for new bookings; people who already booked keep what they paid. If the time moves, everyone booked gets "Time changed" in Activity and their reminders are sent again.
  - **Message guests**: on a date's guest list, **Message guests** sends a short note (up to 500 characters) to everyone booked on that date. It arrives in Activity (and as a push with the Reminders setting). At most 5 a day per date. Earlier messages are listed.
  - **Waitlist**: on a date's guest list, see who is waiting, in order, and who has been offered a spot.
  - **Export the guest list**: app: **Export guest list** shares a CSV file (to WhatsApp, Drive, email…); website: **Download CSV**. One row per ticket with name, username, ticket code and type, checked in or not, and the booking total once per booking. Opens in Excel and Google Sheets. No phone numbers.
  - **Duplicate an event**: on an event, **Duplicate** makes a draft copy with one date a week after the latest and the same ticket types; edit it and publish.
  - **Insights**: on the club's home (app) and the dashboard (website): followers and new followers per week (8 weeks), live events, upcoming dates, bookings, tickets, check-ins, sales, event views in the last 30 days, and the most booked events.
  - **Who it's for**: an **age limit** (13+, 16+, 18+ or 21+) and up to **6 tags** (like #running or #beginners) on the new-event and edit forms; women-only is also on the website's edit form.
- **Today:** Built on both sides; the rules are covered by the automatic tests. **Not yet tried on a phone.**

### 63. The website on phones and laptops

- **What it does** (D24): people often open a shared Nikl link in their phone's browser before installing the app, so on phones the website looks like the app: **icon tabs at the bottom** (Home, Explore, Tickets, You), category chips and square event cards on Home, the event poster edge to edge with a **Book bar that stays at the bottom**, club pages like profiles (logo, events, posts and rating, then Follow), and an **Open in the Nikl app** banner you can close (and an **Open app** button at the top). On laptops the page is wider, the menu is at the top, and event pages have two columns.
- **Open in the app:** opens the same page in the Nikl app if it's installed. Once the app is on the Play Store, the button can send people without it to the store.
- **Today:** Built and checked in a phone-sized and a laptop-sized browser.

## Try it yourself

The step-by-step tour is in [NEXT_STEPS.md](../NEXT_STEPS.md), section **"Try it yourself"**. You need Docker Desktop running and the website (or the app) started on your computer. On a local copy, `pnpm db:accounts` makes three test logins (user, organizer and Nikl admin) with sample data; all use the code **123456**, and the list is in NEXT_STEPS.md step 4. No real text message is sent. To see people's posts and "Your plans" from both sides, log in with one test number on each of two phones (following people is app-only), follow each other, and approve the posts at `/admin/moderation`. To try booking, the pay page needs the `payments` server function running on your computer (see DEVELOPING.md, "Testing payments locally"); pay with **Pretend it worked**. To try check-in and refunds, open one of your club's events in the organizer dashboard and use **Guest list and check-in →**.

## What's not built yet

From the timeline in [DEV_PLAN.md](../DEV_PLAN.md) §7:

| When (planned) | What |
|---|---|
| Waiting on the founder | Payouts through Razorpay Route (the company's live Razorpay account and each club's payout account); real push notifications (Firebase, NEXT_STEPS 1.8); "open in the app" links from WhatsApp (the domain). |
| Week 10 (now) | The release check on 6+ Android phones ([QA_CHECKLIST.md](QA_CHECKLIST.md)), and live payments once Razorpay is set up. |
| Weeks 11 to 12 | A closed beta, then the Play Store and website launch. |
| Weeks 13 to 15 | The iPhone app. |
| After launch | Squads (group chat, everyone pays their own share), comments, Moments (short videos), memberships, reviews. |

Not on the timeline yet, or waiting on the founder:

- Real text-message login (waits for business registration and MSG91).
- Real payments through Razorpay (test keys needed now, live keys after business registration and KYC).
- Tagging events you booked in your posts.
- Nikl's own web address (the domain isn't bought yet), so app shares have no link.
- Venue search with Google (needs a Google key).
- Automatic image and text checks, to replace the hand check (needs AWS and Anthropic keys).
- Replies to stories, tagging friends in posts, a "Join me" button, private accounts and follow requests.
- Reporting a club or an event from the app.
- Guests cancelling paid bookings themselves (open question), and partial refunds.
- A feed on the website for logged-in people (to be reconsidered after the beta, D9).
