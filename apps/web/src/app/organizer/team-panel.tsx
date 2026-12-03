import type { NiklClient } from "@nikl/supabase";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { Pill } from "@/components/organizer-ui";
import { removeTeamMemberAction } from "./actions";
import { AddMemberForm } from "./add-member-form";

/**
 * The club's organizers (DECISIONS.md P45): every organizer can do everything. The person who
 * created the club (role `owner` in the database) can't be removed; that's the only difference.
 */
export async function TeamPanel({ supabase, clubId, myId }: { supabase: NiklClient; clubId: string; myId: string }) {
  const { data } = await supabase
    .from("club_members")
    .select("user_id, role, profiles(username, name)")
    .eq("club_id", clubId)
    .eq("status", "active")
    .order("created_at");
  const members = data ?? [];

  return (
    <section className="panel">
      <h2>Organizers</h2>
      <p className="hint" style={{ margin: 0 }}>
        Everyone here can do everything for this club: events, tickets, money, refunds, posts and check-in at the door.
      </p>
      <ul className="date-list">
        {members.map((m) => (
          <li key={m.user_id}>
            <div className="date-main">
              <strong>
                {m.profiles?.name ?? m.profiles?.username ?? "Organizer"}
                {m.user_id === myId ? " (you)" : ""}
              </strong>
              <span className="muted small">{m.profiles?.username ? `@${m.profiles.username}` : ""}</span>
            </div>
            <span className="date-side">
              {m.role === "owner" ? (
                <Pill tone="muted">Created the club</Pill>
              ) : (
                <form action={removeTeamMemberAction}>
                  <input type="hidden" name="clubId" value={clubId} />
                  <input type="hidden" name="userId" value={m.user_id} />
                  <ConfirmSubmit
                    className="link danger-link"
                    message={m.user_id === myId ? "Stop being an organizer of this club?" : `Remove ${m.profiles?.name ?? "them"} as an organizer?`}>
                    {m.user_id === myId ? "Leave" : "Remove"}
                  </ConfirmSubmit>
                </form>
              )}
            </span>
          </li>
        ))}
      </ul>
      <AddMemberForm clubId={clubId} />
    </section>
  );
}
