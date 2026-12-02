import "server-only";
import { ImageResponse } from "next/og";
import { categoryById } from "@nikl/utils";
import { palette } from "@nikl/tokens";

/** Link previews (WhatsApp, Instagram, X): 1200×630, the wide card those apps show (DECISIONS.md T35). */
export const SHARE_SIZE = { width: 1200, height: 630 };

const light = palette.light;

/**
 * A poster for the card, as a data URL. Only JPEG and PNG (the image renderer can't read WebP) under
 * 4 MB, fetched with a short time limit; anything else falls back to the category tile.
 */
const POSTER_PREFIX = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/posters/`;

export async function posterForCard(url: string | null | undefined): Promise<string | null> {
  // Only Nikl's own poster storage: the server never fetches an address someone typed in (S11).
  if (!url || !process.env.NEXT_PUBLIC_SUPABASE_URL || !url.startsWith(POSTER_PREFIX) || url.includes("..")) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(jpeg|png)/.test(type)) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > 4 * 1024 * 1024) return null;
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:${type.split(";")[0]};base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

/** The card: the poster (or a soft category tile) on the left; title, details and the Nikl name on the right. */
export function shareCard({
  kicker,
  title,
  lines,
  category,
  poster,
}: {
  kicker: string;
  title: string;
  lines: string[];
  category: string;
  poster: string | null;
}) {
  const cat = categoryById(category);
  const tint = light.tints[cat?.tint ?? "pink"];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: light.app, fontFamily: "sans-serif" }}>
        <div style={{ width: 504, height: 630, display: "flex", alignItems: "center", justifyContent: "center", background: tint }}>
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={poster} width={504} height={630} style={{ objectFit: "cover" }} alt="" />
          ) : (
            <div style={{ display: "flex", fontSize: 54, fontWeight: 700, color: light.ink }}>{cat?.short ?? "Nikl"}</div>
          )}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 60px" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: light.accent, textTransform: "uppercase", letterSpacing: 2 }}>
              {kicker}
            </div>
            <div style={{ display: "flex", fontSize: title.length > 40 ? 52 : 62, fontWeight: 800, lineHeight: 1.08, color: light.ink }}>
              {title.length > 80 ? `${title.slice(0, 78)}…` : title}
            </div>
            {lines.filter(Boolean).map((line) => (
              <div key={line} style={{ display: "flex", fontSize: 30, color: light.muted }}>
                {line.length > 60 ? `${line.slice(0, 58)}…` : line}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ display: "flex", fontSize: 44, fontWeight: 800, color: light.ink }}>Nikl</div>
            <div style={{ width: 12, height: 12, borderRadius: 6, background: light.accent, marginTop: 14 }} />
            <div style={{ display: "flex", fontSize: 26, color: light.muted, marginLeft: 18, marginTop: 6 }}>What&apos;s on in Bhubaneswar</div>
          </div>
        </div>
      </div>
    ),
    { ...SHARE_SIZE },
  );
}
