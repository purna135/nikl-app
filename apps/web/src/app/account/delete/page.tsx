import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { DeleteAccountView } from "./delete-view";

export const metadata: Metadata = {
  title: "Delete your account",
  description: "How to delete your Nikl account, what gets deleted and what Nikl keeps.",
};

/**
 * Deleting an account on the website (DECISIONS.md P41). Google Play asks for a web page like this
 * that works without the app; logged-out visitors see the steps and a login button.
 */
export default function DeleteAccountPage() {
  return (
    <>
      <SiteHeader action="none" />
      <main className="wrap legal">
        <h1>Delete your account</h1>
        <p className="lead">You can delete your Nikl account here or in the app (Settings → Delete my account).</p>
        <h2>What gets deleted</h2>
        <ul>
          <li>Your profile: name, username, photo, bio, phone number, birth year, area and interests.</li>
          <li>Your posts, stories and photos, likes, saves, follows (both ways), badges, waitlist places and notifications.</li>
          <li>RSVPs to upcoming free events are cancelled, so others can have the spots.</li>
        </ul>
        <h2>What Nikl keeps</h2>
        <p>
          Bookings, tickets and payments, because tax and accounting law asks us to keep money records (up to 8 years). They show
          as &ldquo;Deleted account&rdquo;, without your name or number. Reports you made about others stay too, as safety
          records.
        </p>
        <h2>Before you start</h2>
        <ul>
          <li>If you have paid tickets for upcoming events, delete your account after they&apos;re over, or ask the club for a refund first.</li>
          <li>
            If you&apos;re the only organizer of a live club, add another organizer first (they take it over). A club page still
            waiting for approval is removed with your account.
          </li>
          <li>Want a copy of your data? Use &ldquo;Download my data&rdquo; on your account page first.</li>
        </ul>
        <DeleteAccountView />
      </main>
      <SiteFooter />
    </>
  );
}
