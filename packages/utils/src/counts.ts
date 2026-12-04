/**
 * Likes, comments and followers the short way, like Instagram: "950", "1.2k", "12k", "1.5M".
 * Rounds down, so a count never looks bigger than it is.
 */
export function formatCount(n: number): string {
  if (n < 1000) return String(Math.max(0, Math.floor(n)));
  if (n < 1_000_000) {
    const k = n / 1000;
    return `${k < 10 ? Math.floor(k * 10) / 10 : Math.floor(k)}k`;
  }
  const m = n / 1_000_000;
  return `${m < 10 ? Math.floor(m * 10) / 10 : Math.floor(m)}M`;
}
