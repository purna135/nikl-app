import Link from "next/link";

const PAGES = [
  { href: "/admin/clubs", label: "Club pages" },
  { href: "/admin/moderation", label: "Moderation" },
  { href: "/admin/refunds", label: "Refunds" },
  { href: "/admin/featured", label: "Featured" },
] as const;

/** The Nikl admin pages' menu. */
export function AdminNav({ current }: { current: (typeof PAGES)[number]["href"] }) {
  return (
    <nav className="club-switch" aria-label="Admin pages" style={{ marginBottom: 16 }}>
      {PAGES.map((p) => (
        <Link key={p.href} href={p.href} aria-current={p.href === current ? "page" : undefined}>
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
