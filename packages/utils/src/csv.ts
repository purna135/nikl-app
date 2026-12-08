import { formatEventWhen } from './dates';

type Cell = string | number | null | undefined;

/**
 * One CSV cell: quoted when needed, and a leading = + - @ made harmless so a spreadsheet never runs
 * a guest's name as a formula.
 */
function cell(value: Cell): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const BOM = String.fromCharCode(0xfeff);

/** Rows to CSV text (Excel and Google Sheets open it; the BOM keeps ₹ and names readable in Excel). */
export function toCsv(rows: Cell[][]): string {
  return BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** The guest list fields the export needs (the guest_list database function's row). */
export type GuestCsvRow = {
  booking_id: string;
  guest_name: string | null;
  guest_username: string | null;
  ticket_code: string;
  tier_name: string | null;
  admits: number;
  ticket_status: string;
  checked_in_at: string | null;
  booking_status: string;
  total_paise: number | null;
  booked_at: string | null;
};

const TICKET_STATUS: Record<string, string> = { valid: 'Not in yet', used: 'Checked in', void: 'Not valid' };
const BOOKING_STATUS: Record<string, string> = { confirmed: 'Booked', checked_in: 'Booked', refunded: 'Refunded', cancelled: 'Cancelled' };

/** A date's guest list as CSV, one row per ticket (DECISIONS.md D23). No phone numbers. */
export function guestListCsv(rows: readonly GuestCsvRow[]): string {
  const seen = new Set<string>();
  return toCsv([
    ['Name', 'Username', 'Ticket code', 'Ticket type', 'Admits', 'Ticket', 'Checked in', 'Booking', 'Booking total (₹)', 'Booked'],
    ...rows.map((r) => {
      // The booking total once per booking, so the column adds up.
      const first = !seen.has(r.booking_id);
      seen.add(r.booking_id);
      return [
        r.guest_name ?? 'Guest',
        r.guest_username ?? '',
        r.ticket_code,
        r.tier_name ?? 'Ticket',
        r.admits,
        TICKET_STATUS[r.ticket_status] ?? r.ticket_status,
        r.checked_in_at ? formatEventWhen(r.checked_in_at) : '',
        BOOKING_STATUS[r.booking_status] ?? r.booking_status,
        first && r.total_paise != null ? (r.total_paise / 100).toFixed(2) : '',
        r.booked_at ? formatEventWhen(r.booked_at) : '',
      ];
    }),
  ]);
}

/** "sunday-long-run-6-dec.csv": a file name from the event and day. */
export function csvFileName(title: string, startsAt: string): string {
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }).format(new Date(startsAt));
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  // A title with no Latin letters (an Odia title, say) becomes "event".
  return `${slug(title).slice(0, 50) || 'event'}-${slug(day)}-guests.csv`;
}
