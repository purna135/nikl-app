import qrcode from 'qrcode-generator';

/**
 * Tickets at the door (DECISIONS.md T16 revised). A ticket's QR code holds "NIKL:<date id>:<code>",
 * all upper case so the QR code stays small. The code alone also works: door staff can type it.
 * parseTicketScan() mirrors the database's check_in() so the app can check offline exactly the same way.
 */

const CODE_ALPHABET = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** What a ticket's QR code says. */
export function ticketQrPayload(occurrenceId: string, code: string): string {
  return `NIKL:${occurrenceId}:${code}`.toUpperCase();
}

export type TicketScan = { code: string; occurrenceId: string | null };

/** A scanned QR code or a typed code → the ticket code ("NKL-7K2QX9"), or null if it can't be one. */
export function parseTicketScan(input: string): TicketScan | null {
  let raw = input.trim().toUpperCase();
  let occurrenceId: string | null = null;
  if (raw.startsWith('NIKL:')) {
    const parts = raw.split(':');
    const id = (parts[1] ?? '').toLowerCase();
    occurrenceId = UUID.test(id) ? id : null;
    raw = parts[2] ?? '';
  }
  raw = raw.replace(/[^A-Z0-9]/g, '');
  if (raw.length === 9 && raw.startsWith('NKL')) raw = raw.slice(3);
  if (!CODE_ALPHABET.test(raw)) return null;
  return { code: `NKL-${raw}`, occurrenceId };
}

/**
 * A QR code as one SVG path (one 1×1 square per dark module), so the website (<svg>) and the app
 * (react-native-svg) draw it the same way. `size` includes a 4-module quiet zone on each side.
 */
export function qrSvgPath(text: string): { size: number; path: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text, /^[0-9A-Z $%*+\-./:]*$/.test(text) ? 'Alphanumeric' : 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  let path = '';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
    }
  }
  return { size: count + quiet * 2, path };
}
