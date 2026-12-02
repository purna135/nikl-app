/**
 * Turns a link into one of the app's own routes. Used for links that open the app (website links,
 * nikl:// links) and for the `path` of Activity items and push notifications, so the app only ever
 * opens screens it knows, whatever a link says.
 *
 * This file is imported by +native-intent, which runs before the app is set up: keep it free of
 * imports (no Supabase, no React).
 */

/** A slug, handle, username or id: letters, digits, dots, dashes and underscores. */
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The path part of a link: "https://nikl.app/e/x?y" → "/e/x", "nikl://e/x" → "e/x", "exp://…/--/e/x" → "e/x". */
function pathPart(link: string): string {
  let rest = link.trim();
  const expo = rest.indexOf('/--/');
  if (expo >= 0) {
    // Expo Go and the dev server: everything after "/--/" is the path.
    rest = rest.slice(expo + 4);
  } else {
    const scheme = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(rest);
    if (scheme) {
      // Web links: drop the domain. App links (nikl://e/x): everything after "://" is the path.
      rest = /^https?$/i.test(scheme[1]) ? scheme[2].replace(/^[^/?#]*/, '') : scheme[2];
    }
  }
  return rest.replace(/[?#].*$/, '');
}

const one = (value: string | undefined, route: string) => (value && SEGMENT.test(value) ? `${route}/${value}` : '/');

/**
 * The app route for a link, or "/" (Home) for anything the app doesn't know.
 * Website paths: /e/<slug> → /event/<slug>, /c/<handle> → /club/<handle>, /u/<username> and /tickets
 * stay. The app's own routes (/event/…, /club/…, /post/…, /profile, …) are kept as they are.
 */
export function appPathForLink(link: string | null | undefined): string {
  if (!link) return '/';
  const [first = '', second] = pathPart(link)
    .split('/')
    .filter((part) => part.length > 0)
    .map(decode);

  switch (first.toLowerCase()) {
    case 'e':
    case 'event':
      return one(second, '/event');
    case 'c':
    case 'club':
      return one(second, '/club');
    case 'u':
      return one(second, '/u');
    case 'post':
      return one(second, '/post');
    case 'tickets':
      return '/tickets';
    case 'explore':
      return '/explore';
    case 'profile':
      return '/profile';
    case 'checkin':
      return '/checkin';
    case 'activity':
      return '/activity';
    default:
      return '/';
  }
}
