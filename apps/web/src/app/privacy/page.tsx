import type { Metadata } from "next";
import Link from "next/link";
import { GrievanceContact, LegalPage } from "@/components/legal-page";
import { WHO } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy notice" };

/** Plain-language privacy notice (DPDP Act 2023 notice; DECISIONS.md P43). */
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy notice"
      intro={`What ${WHO} collects about you, why, who sees it, and how to see, change or delete it.`}
    >
      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>To log you in:</strong> your phone number. We text you a code; there&apos;s no password.
        </li>
        <li>
          <strong>Your profile:</strong> name, username, birth year (only to check you&apos;re 18 or older), area, interests,
          and a photo and bio if you add them.
        </li>
        <li>
          <strong>What you do on Nikl:</strong> who and which clubs you follow, what you like and save, posts and stories you
          share, reports you make and people you block.
        </li>
        <li>
          <strong>Bookings:</strong> the tickets you book, check-ins at the door, and payment status. Card and UPI details go
          straight to Razorpay, our payment company. We never see or keep them, only Razorpay&apos;s reference numbers.
        </li>
        <li>
          <strong>Women-only events:</strong> when you book one, that you confirmed you&apos;re a woman. Nothing else.
        </li>
        <li>
          <strong>Your phone:</strong> a notification token if you allow notifications. The camera only when a club&apos;s organizer
          scans tickets, and photos only when you pick them. Nikl doesn&apos;t use your location.
        </li>
        <li>
          <strong>Anonymous usage:</strong> which screens and buttons get used, with a random id for your phone or browser. It
          never includes your name, number or anything you type. You can switch it off.
        </li>
      </ul>

      <h2>Why</h2>
      <ul>
        <li>To run your account and show you events, clubs and people.</li>
        <li>To book tickets, let you in at the door and send refunds.</li>
        <li>To send the notifications you chose (you can change them any time).</li>
        <li>To keep Nikl safe: checking posts and photos, handling reports and stopping spam.</li>
        <li>To learn what works (anonymous usage only) and to keep the records the law asks for.</li>
      </ul>
      <p>
        We use your data only for these reasons, because you agreed to it when you signed up or because the law needs it. We
        don&apos;t sell it and we don&apos;t show ads.
      </p>

      <h2>Who sees what</h2>
      <ul>
        <li>
          <strong>Everyone:</strong> your name, username, photo, bio, posts, followers and following, what you liked, and your
          City Passport (how many events and clubs you&apos;ve been to, and your badges).
        </li>
        <li>
          <strong>People who follow you:</strong> the events you&apos;re going to (&ldquo;friends going&rdquo;), unless you
          switch that off in Settings.
        </li>
        <li>
          <strong>Clubs you book with:</strong> your name, your tickets and check-ins for their events, and the women-only
          confirmation for their women-only events. Never your phone number.
        </li>
        <li>
          <strong>Companies that run parts of Nikl for us:</strong> Supabase (database and photo storage), Razorpay (payments),
          our SMS company (login codes), Expo and Google (notifications), Mapbox (maps) and PostHog (anonymous usage). They may
          use the data only to do that work for us.
        </li>
        <li>
          <strong>The police or courts</strong> when Indian law requires it.
        </li>
      </ul>

      <h2>How long we keep it</h2>
      <ul>
        <li>Your profile, posts and follows: until you delete them or your account.</li>
        <li>Activity items: 90 days. Event page view counts: 180 days. Stories: 24 hours.</li>
        <li>
          Bookings, tickets and payments: as long as tax and accounting law requires (up to 8 years), even after you delete
          your account. They then show as &ldquo;Deleted account&rdquo;.
        </li>
      </ul>

      <h2>Your rights</h2>
      <ul>
        <li>
          <strong>See your data:</strong> &ldquo;Download my data&rdquo; on your <Link href="/account">account page</Link> or in
          the app&apos;s Settings gives you everything we keep about you.
        </li>
        <li>
          <strong>Correct it:</strong> edit your profile any time.
        </li>
        <li>
          <strong>Delete it:</strong> <Link href="/account/delete">delete your account</Link> in the app or on the website.
        </li>
        <li>
          <strong>Change your mind:</strong> switch off notifications, &ldquo;friends going&rdquo; or anonymous usage in
          Settings.
        </li>
        <li>
          <strong>Name someone</strong> to use these rights for you if you can&apos;t (for example, in case of death or
          illness): write to us.
        </li>
        <li>
          <strong>Complain:</strong> write to our grievance officer (below). If you&apos;re not happy with the answer, you can
          complain to the Data Protection Board of India.
        </li>
      </ul>

      <h2>Age</h2>
      <p>Nikl is for people 18 and older. We don&apos;t knowingly collect data from anyone younger.</p>

      <h2>Keeping it safe</h2>
      <p>
        Data is encrypted on the way and access is limited to what each person or club needs. If something goes wrong, we
        tell the Data Protection Board and the people affected, as the law requires.
      </p>

      <h2>Changes</h2>
      <p>If we change this notice in a way that matters, we&apos;ll tell you in the app before it applies.</p>

      <h2>Contact</h2>
      <GrievanceContact />
    </LegalPage>
  );
}
