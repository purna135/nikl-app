import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { csvFileName, guestListCsv } from '@nikl/utils';
import type { GuestRow } from './organizer';

/**
 * Saves a date's guest list as a CSV file and opens the share sheet (D23), so organizers can send it
 * to themselves, open it in Sheets or Excel, or print it. One row per ticket; no phone numbers.
 * Returns false when this phone can't share files.
 */
export async function shareGuestList(rows: GuestRow[], title: string, startsAt: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = new File(Paths.cache, csvFileName(title, startsAt));
  if (file.exists) file.delete();
  file.create();
  file.write(guestListCsv(rows));
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: `Guest list: ${title}`, UTI: 'public.comma-separated-values-text' });
  return true;
}
