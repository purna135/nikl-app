import { describe, expect, it } from 'vitest';
import { parseTicketScan, qrSvgPath, ticketQrPayload } from './index';

const occ = '8f9ecaaf-debe-47e6-864e-a1996188df2f';

describe('ticket QR codes', () => {
  it('builds an upper-case payload and reads it back', () => {
    const payload = ticketQrPayload(occ, 'NKL-7K2QX9');
    expect(payload).toBe('NIKL:8F9ECAAF-DEBE-47E6-864E-A1996188DF2F:NKL-7K2QX9');
    expect(parseTicketScan(payload)).toEqual({ code: 'NKL-7K2QX9', occurrenceId: occ });
  });
  it('accepts typed codes, like the database does', () => {
    expect(parseTicketScan(' nkl-7k2qx9 ')).toEqual({ code: 'NKL-7K2QX9', occurrenceId: null });
    expect(parseTicketScan('7k2qx9')).toEqual({ code: 'NKL-7K2QX9', occurrenceId: null });
    expect(parseTicketScan('NKLNKL234')).toEqual({ code: 'NKL-NKL234', occurrenceId: null });
    expect(parseTicketScan('NKL234')).toEqual({ code: 'NKL-NKL234', occurrenceId: null });
  });
  it('refuses things that can’t be a code', () => {
    expect(parseTicketScan('')).toBeNull();
    expect(parseTicketScan('hello world')).toBeNull();
    expect(parseTicketScan('NKL-7K2QX0')).toBeNull(); // 0 is never used
    expect(parseTicketScan('https://example.com')).toBeNull();
  });
  it('draws a square QR code with a quiet zone', () => {
    const { size, path } = qrSvgPath(ticketQrPayload(occ, 'NKL-7K2QX9'));
    expect(size).toBeGreaterThanOrEqual(29);
    expect(path.startsWith('M4 4h1v1h-1z')).toBe(true); // finder pattern corner
  });
});
