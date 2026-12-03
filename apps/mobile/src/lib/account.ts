import { Share } from 'react-native';
import { supabase } from './supabase';

/**
 * Your data and your account (DECISIONS.md P41): download everything Nikl keeps about you, or
 * delete your account. The server explains refusals in plain words; those are shown as they are.
 */

const NOT_CONNECTED = 'This copy of the app isn’t linked to Nikl’s server yet.';
const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';
const GENERIC = 'Something went wrong. Please try again in a minute.';

/**
 * Loads everything Nikl keeps about the signed-in person and opens the phone's share sheet with it
 * (as pretty-printed JSON), so they can save it or send it to themselves. Returns a problem to show, or null.
 */
export async function shareMyData(): Promise<string | null> {
  if (!supabase) return NOT_CONNECTED;
  let text: string;
  try {
    const { data, error } = await supabase.rpc('my_data');
    if (error) return error.code === '42501' ? 'Log in again, then try once more.' : OFFLINE;
    text = JSON.stringify(data, null, 2);
  } catch {
    return OFFLINE;
  }
  try {
    await Share.share({ title: 'Your Nikl data', message: text });
    return null;
  } catch {
    return 'Couldn’t open the share sheet. Try again.';
  }
}

type AccountReply = { deleted?: boolean; error?: string; message?: string } | null;

const messageOf = (body: unknown): string | null =>
  body && typeof body === 'object' && typeof (body as { message?: unknown }).message === 'string' && (body as { message: string }).message
    ? (body as { message: string }).message
    : null;

/**
 * Deletes the signed-in person's account on the server. `ok: true` means the login is gone (log out
 * on this phone next); otherwise `message` says why (e.g. an upcoming paid ticket), ready to show.
 */
export async function deleteMyAccount(): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!supabase) return { ok: false, message: NOT_CONNECTED };
  try {
    const { data, error } = await supabase.functions.invoke<AccountReply>('account', { body: { action: 'delete' } });
    if (error) {
      // The server answered with an error status; its message is written for people.
      // (Checked by name: the app and @nikl/supabase could load separate copies of supabase-js.)
      const response: unknown = (error as { context?: unknown }).context;
      if (error.name === 'FunctionsHttpError' && response instanceof Response) {
        const body: unknown = await response.json().catch(() => null);
        return { ok: false, message: messageOf(body) ?? GENERIC };
      }
      return { ok: false, message: OFFLINE };
    }
    if (data?.deleted === true) return { ok: true };
    return { ok: false, message: messageOf(data) ?? GENERIC };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}
