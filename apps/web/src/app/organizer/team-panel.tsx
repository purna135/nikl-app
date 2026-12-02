import type { NiklClient } from "@nikl/supabase";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { Pill } from "@/components/organizer-ui";
import { removeTeamMemberAction } from "./actions";
import { AddMemberForm } from "./add-member-form";

const ROLE = { owner: "Owner", admin: "Admin", checkin: "Door staff" } as const;

/** The club's team: owners and admins run events and money; door staff only check people in (P32). */
export async function TeamPanel({
  supabase,
  clubId,
  myRole,
  myId,
}: {
  supabase: NiklClient;
  clubId: string;
  myRole: "owner" | "admin" | "checkin";
  myId: string;
}) {
  const { data } = await supabase
    .from("club_members")
    .select("user_id, role, profiles(username, name)")
    .eq("club_id", clubId)
    .eq("status", "active")
    .order("created_at");
  const members = data ?? [];
  const canRemove = (role: keyof typeof ROLE, userId: string) =>
    role !== "owner" && (userId === myId || myRole === "owner" || (myRole === "admin" && role === "checkin"));

  return (
    <section className="panel">
      <h2>Team</h2>
      <ul className="date-list">
        {members.map((m) => (
          <li key={m.user_id}>
            <div className="date-main">
              <strong>
                {m.profiles?.name ?? m.profiles?.username ?? "Member"}
                {m.user_id === myId ? " (you)" : ""}
              </strong>
              <span className="muted small">{m.profiles?.username ? `@${m.profiles.username}` : ""}</span>
            </div>
            <span className="date-side">
              <Pill tone={m.role === "checkin" ? "muted" : "good"}>{ROLE[m.role]}</Pill>
              {canRemove(m.role, m.user_id) && (
                <form action={removeTeamMemberAction}>
                  <input type="hidden" name="clubId" value={clubId} />
                  <input type="hidden" name="userId" value={m.user_id} />
                  <ConfirmSubmit
                    className="link danger-link"
                    message={m.user_id === myId ? "Leave this club's team?" : `Remove ${m.profiles?.name ?? "them"} from the team?`}>
                    {m.user_id === myId ? "Leave" : "Remove"}
                  </ConfirmSubmit>
                </form>
              )}
            </span>
          </li>
        ))}
      </ul>
      {myRole !== "checkin" && (
        <>
          <p className="hint" style={{ margin: 0 }}>
            Door staff scan tickets in the Nikl app (You → Door check-in) and see the guest list, but can&apos;t change events, refund or see money.
          </p>
          <AddMemberForm clubId={clubId} canAddAdmins={myRole === "owner"} />
        </>
      )}
    </section>
  );
}
