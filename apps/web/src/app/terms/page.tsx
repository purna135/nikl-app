import type { Metadata } from "next";
import Link from "next/link";
import { GrievanceContact, LegalPage } from "@/components/legal-page";
import { WHO } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms" };

/** Terms of use (DECISIONS.md P43). */
export default function TermsPage() {
  return (
    <LegalPage title="Terms" intro={`The rules for using Nikl, run by ${WHO}. By using Nikl you agree to them.`}>
      <h2>Who can use Nikl</h2>
      <p>
        You must be 18 or older and use your own phone number. One account per person. Keep your phone safe: whoever has it can
        log in.
      </p>

      <h2>What Nikl is</h2>
      <p>
        Nikl helps you find events and clubs in Bhubaneswar and book tickets. <strong>Clubs run their own events</strong>: they
        decide the details, prices, who gets in and how refunds work. Nikl isn&apos;t the organizer, but we check clubs before
        they can sell tickets and step in when something goes wrong.
      </p>

      <h2>Booking and paying</h2>
      <ul>
        <li>Prices are in rupees. Nikl adds a small booking fee, shown before you pay.</li>
        <li>Your spot is held for a few minutes while you pay. Payments go through Razorpay.</li>
        <li>A ticket is for the person who booked it and the guests on it. Show its QR code at the door.</li>
        <li>
          Refunds follow our <Link href="/refund-policy">refund policy</Link> and the club&apos;s policy shown on the event.
        </li>
        <li>
          For women-only events you confirm you&apos;re a woman. Confirming falsely can get your tickets cancelled and your
          account closed.
        </li>
      </ul>

      <h2>Being a good member</h2>
      <p>Don&apos;t post or send anything that:</p>
      <ul>
        <li>harasses, threatens or bullies anyone, or shares someone&apos;s private details;</li>
        <li>shows nudity or sexual content, violence or self-harm;</li>
        <li>attacks people for their religion, caste, gender, sexuality, disability or where they&apos;re from;</li>
        <li>is a scam, spam, fake event or fake ticket, or breaks Indian law;</li>
        <li>uses someone else&apos;s photos or work without permission.</li>
      </ul>
      <p>
        Report anything like this from its ⋯ menu. We check posts and photos, may remove them, and may limit or close accounts
        that break these rules. Using scripts or bots, or trying to get around limits, isn&apos;t allowed.
      </p>

      <h2>What you post</h2>
      <p>
        Your photos and words stay yours. By posting them you let Nikl show them in the app and on the website, and in
        Nikl&apos;s own posts about the event, until you delete them.
      </p>

      <h2>For clubs</h2>
      <ul>
        <li>Give true details about your club and events, and run them safely with any permits needed.</li>
        <li>Honour the tickets you sell and refund people as your event&apos;s policy and our refund policy say.</li>
        <li>Use guests&apos; details only to run your event.</li>
      </ul>

      <h2>When things go wrong</h2>
      <p>
        We work hard to keep Nikl running, but it may sometimes be down or have mistakes. Nikl isn&apos;t responsible for what
        happens at events, which clubs run. As far as the law allows, our responsibility for any loss is limited to the booking
        fees you paid us in the last 12 months.
      </p>

      <h2>Ending</h2>
      <p>
        You can <Link href="/account/delete">delete your account</Link> any time. We may close accounts that break these
        terms, and we&apos;ll tell you why.
      </p>

      <h2>Law</h2>
      <p>These terms follow Indian law. Courts in Bhubaneswar, Odisha, handle any dispute.</p>

      <h2>Contact</h2>
      <GrievanceContact />
    </LegalPage>
  );
}
