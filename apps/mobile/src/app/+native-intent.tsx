import { unwrapDevLaunchURL } from 'expo-linking';
import { appPathForLink } from '@/lib/links';

/**
 * Links that open the app (website links, nikl:// links, the pay page sending you back) go to the
 * matching screen: /e/<slug> → the event, /c/<handle> → the club, /u/<username> → the person,
 * /tickets → Tickets. Anything else opens Home. It must never throw, or the app would crash.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  let link = path;
  try {
    // Development builds can wrap the link in a launch URL; use the link inside it.
    link = unwrapDevLaunchURL(path);
  } catch {
    // Not a full URL (already a path): use it as it is.
  }
  try {
    return appPathForLink(link);
  } catch {
    return '/';
  }
}
