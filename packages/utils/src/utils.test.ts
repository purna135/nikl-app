import { describe, expect, it } from 'vitest';
import {
  bookingFeePaise,
  csvFileName,
  guestListCsv,
  cartTotals,
  eventDateParts,
  formatCount,
  relativeDay,
  formatEventWhen,
  formatIndianPhone,
  formatTimeAgo,
  formatPaise,
  firstUnseen,
  groupInOrder,
  nextStory,
  normalizeIndianPhone,
  previousStory,
  shrinkWidth,
  inTimeWindow,
  priceSummary,
  slugify,
  stackBySpot,
  stackOffsetPx,
  timeWindow,
} from './index';

describe('money', () => {
  it('formats paise as rupees with Indian grouping', () => {
    expect(formatPaise(0)).toBe('Free');
    expect(formatPaise(0, { zeroAsFree: false })).toBe('₹0');
    expect(formatPaise(19900)).toBe('₹199');
    expect(formatPaise(149900)).toBe('₹1,499');
    expect(formatPaise(12345678)).toBe('₹1,23,456.78');
  });

  it('rejects non-integer or negative amounts', () => {
    expect(() => formatPaise(1.5)).toThrow();
    expect(() => formatPaise(-100)).toThrow();
  });

  it('charges a 4% booking fee rounded to the rupee', () => {
    expect(bookingFeePaise(0)).toBe(0);
    expect(bookingFeePaise(19900)).toBe(800); // 4% of ₹199 = ₹7.96 → ₹8
    expect(bookingFeePaise(69900)).toBe(2800); // ₹27.96 → ₹28
  });

  it('totals a cart', () => {
    expect(cartTotals([{ unitPricePaise: 19900, qty: 1 }])).toEqual({ subtotalPaise: 19900, feePaise: 800, totalPaise: 20700 });
    expect(cartTotals([{ unitPricePaise: 0, qty: 2 }])).toEqual({ subtotalPaise: 0, feePaise: 0, totalPaise: 0 });
    expect(() => cartTotals([{ unitPricePaise: 100, qty: -1 }])).toThrow();
  });
});

describe('phone', () => {
  it('normalizes what people type into E.164', () => {
    expect(normalizeIndianPhone('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91-98765-43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('098765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('919876543210')).toBe('+919876543210');
  });

  it('rejects numbers that are not Indian mobiles', () => {
    expect(normalizeIndianPhone('12345 67890')).toBeNull();
    expect(normalizeIndianPhone('98765')).toBeNull();
    expect(normalizeIndianPhone('')).toBeNull();
  });

  it('formats for display', () => {
    expect(formatIndianPhone('+919876543210')).toBe('+91 98765 43210');
  });
});

describe('dates', () => {
  it('shows times in IST regardless of the machine timezone', () => {
    // 14:00 UTC = 7:30 PM IST
    expect(formatEventWhen('2026-11-21T14:00:00Z')).toBe('Sat, 21 Nov · 7:30 PM');
    // 00:30 UTC = 6:00 AM IST
    expect(formatEventWhen('2026-11-22T00:30:00Z')).toBe('Sun, 22 Nov · 6:00 AM');
    // 21 Nov 20:00 UTC is already 1:30 AM on the 22nd in India
    expect(eventDateParts('2026-11-21T20:00:00Z')).toEqual({ weekday: 'Sun', day: '22', month: 'Nov' });
  });

  it('says how long ago a post was made', () => {
    const now = new Date('2026-11-27T12:00:00Z');
    expect(formatTimeAgo('2026-11-27T11:59:30Z', now)).toBe('Just now');
    expect(formatTimeAgo('2026-11-27T12:05:00Z', now)).toBe('Just now'); // phone clock behind
    expect(formatTimeAgo('2026-11-27T11:55:00Z', now)).toBe('5m');
    expect(formatTimeAgo('2026-11-27T10:00:00Z', now)).toBe('2h');
    expect(formatTimeAgo(new Date('2026-11-24T09:00:00Z'), now)).toBe('3d');
    expect(formatTimeAgo('2026-11-13T12:00:00Z', now)).toBe('2w');
    // After 5 weeks: the date in IST (00:30 IST on 1 Oct is still 30 Sep in UTC)
    expect(formatTimeAgo('2026-09-30T19:00:00Z', now)).toBe('1 Oct');
    expect(formatTimeAgo('2025-12-25T06:00:00Z', now)).toBe('25 Dec 2025');
  });
});

describe('slugify', () => {
  it('makes URL-safe slugs', () => {
    expect(slugify('Full Moon 10K: Night Run!')).toBe('full-moon-10k-night-run');
    expect(slugify('Pottery & Chai')).toBe('pottery-and-chai');
  });
});

describe('time windows (IST)', () => {
  // Saturday 21 Nov 2026, 10:00 IST = 04:30 UTC
  const satMorning = new Date('2026-11-21T04:30:00Z');
  // Wednesday 25 Nov 2026, 18:30 IST = 13:00 UTC
  const wedEvening = new Date('2026-11-25T13:00:00Z');

  it('today ends at midnight IST', () => {
    expect(timeWindow('today', satMorning).to?.toISOString()).toBe('2026-11-21T18:30:00.000Z');
  });

  it('tonight starts at 5 PM IST (or now if later)', () => {
    expect(timeWindow('tonight', satMorning).from.toISOString()).toBe('2026-11-21T11:30:00.000Z');
    expect(timeWindow('tonight', wedEvening).from.toISOString()).toBe(wedEvening.toISOString());
  });

  it('this weekend on a Saturday runs from now to Monday 00:00 IST', () => {
    const w = timeWindow('weekend', satMorning);
    expect(w.from.toISOString()).toBe(satMorning.toISOString());
    expect(w.to?.toISOString()).toBe('2026-11-22T18:30:00.000Z');
  });

  it('this weekend on a Wednesday means the coming Saturday and Sunday', () => {
    const w = timeWindow('weekend', wedEvening);
    expect(w.from.toISOString()).toBe('2026-11-27T18:30:00.000Z'); // Sat 28 Nov 00:00 IST
    expect(w.to?.toISOString()).toBe('2026-11-29T18:30:00.000Z');
  });

  it('matches events to filters', () => {
    // Sat 21 Nov 7:30 PM IST
    expect(inTimeWindow('2026-11-21T14:00:00Z', null, 'tonight', satMorning)).toBe(true);
    // Sun 22 Nov 6 AM IST: weekend, not today
    expect(inTimeWindow('2026-11-22T00:30:00Z', null, 'weekend', satMorning)).toBe(true);
    expect(inTimeWindow('2026-11-22T00:30:00Z', null, 'today', satMorning)).toBe(false);
    // Already over
    expect(inTimeWindow('2026-11-21T01:00:00Z', '2026-11-21T02:00:00Z', 'today', satMorning)).toBe(false);
    // Started an hour ago, still going: happening now
    expect(inTimeWindow('2026-11-21T03:30:00Z', '2026-11-21T06:00:00Z', 'now', satMorning)).toBe(true);
  });
});

describe('relativeDay', () => {
  // 21 Nov 2026, 9 PM in India
  const now = new Date('2026-11-21T15:30:00Z');
  it('says how soon, on the India calendar', () => {
    expect(relativeDay('2026-11-21T17:00:00Z', now)).toBe('Today');
    // 22 Nov 00:30 UTC is 6 AM on the 22nd in India
    expect(relativeDay('2026-11-22T00:30:00Z', now)).toBe('Tomorrow');
    // 18:40 UTC on the 21st is already 00:10 on the 22nd in India
    expect(relativeDay('2026-11-21T18:40:00Z', now)).toBe('Tomorrow');
    expect(relativeDay('2026-11-24T10:00:00Z', now)).toBe('In 3 days');
    expect(relativeDay('2026-12-05T10:00:00Z', now)).toBe('Sat, 5 Dec');
    expect(relativeDay('2026-11-20T10:00:00Z', now)).toBe('Fri, 20 Nov');
  });
});

describe('formatCount', () => {
  it('shortens big counts and never rounds up', () => {
    expect(formatCount(0)).toBe('0');
    expect(formatCount(950)).toBe('950');
    expect(formatCount(1000)).toBe('1k');
    expect(formatCount(1290)).toBe('1.2k');
    expect(formatCount(12_999)).toBe('12k');
    expect(formatCount(1_550_000)).toBe('1.5M');
  });
});

describe('priceSummary', () => {
  it('describes free, paid and mixed events', () => {
    expect(priceSummary(true, 0)).toBe('Free');
    expect(priceSummary(false, null)).toBe('Free');
    expect(priceSummary(false, 29900)).toBe('From ₹299');
    expect(priceSummary(false, 0)).toBe('Free + paid');
  });
});

describe('stackBySpot', () => {
  it('numbers events at the same spot and fans them out', () => {
    const r = stackBySpot([
      { id: 'a', lat: 20.35, lng: 85.82 },
      { id: 'b', lat: 20.3, lng: 85.8 },
      { id: 'c', lat: 20.35, lng: 85.82 },
    ]);
    expect(r.map((p) => p.stack)).toEqual([0, 0, 1]);
    expect(stackOffsetPx(0)).toEqual([0, 0]);
    expect(stackOffsetPx(1)).toEqual([0, -30]);
  });
});

describe('stories', () => {
  it('groups stories by author in the order authors first appear', () => {
    const rows = [
      { id: 1, a: 'club:x' },
      { id: 2, a: 'user:y' },
      { id: 3, a: 'club:x' },
    ];
    expect(groupInOrder(rows, (r) => r.a)).toEqual([
      { key: 'club:x', items: [rows[0], rows[2]] },
      { key: 'user:y', items: [rows[1]] },
    ]);
    expect(groupInOrder([], () => 'k')).toEqual([]);
  });

  it('moves to the next story, then the next group, then closes', () => {
    const sizes = [2, 1, 3];
    expect(nextStory(sizes, { group: 0, story: 0 })).toEqual({ group: 0, story: 1 });
    expect(nextStory(sizes, { group: 0, story: 1 })).toEqual({ group: 1, story: 0 });
    expect(nextStory(sizes, { group: 2, story: 2 })).toBeNull();
    // An empty group (every story deleted) is skipped
    expect(nextStory([1, 0, 1], { group: 0, story: 0 })).toEqual({ group: 2, story: 0 });
  });

  it('moves back a story, then to the start of the previous group, and stays at the very start', () => {
    const sizes = [2, 3];
    expect(previousStory(sizes, { group: 1, story: 2 })).toEqual({ group: 1, story: 1 });
    expect(previousStory(sizes, { group: 1, story: 0 })).toEqual({ group: 0, story: 0 });
    expect(previousStory(sizes, { group: 0, story: 0 })).toEqual({ group: 0, story: 0 });
    expect(previousStory([1, 0, 2], { group: 2, story: 0 })).toEqual({ group: 0, story: 0 });
  });

  it('starts a group at the first story you have not seen', () => {
    expect(firstUnseen([true, false, false])).toBe(1);
    expect(firstUnseen([true, true])).toBe(0);
    expect(firstUnseen([])).toBe(0);
  });

  it('shrinks wide photos to 1080 px before upload', () => {
    expect(shrinkWidth(4032)).toBe(1080);
    expect(shrinkWidth(1080)).toBeNull();
    expect(shrinkWidth(800)).toBeNull();
    expect(shrinkWidth(0)).toBe(1080);
    expect(shrinkWidth(2000, 1440)).toBe(1440);
  });
});

describe('guest list CSV (D23)', () => {
  const row = {
    booking_id: 'b1',
    guest_name: '=Riya, "R"',
    guest_username: 'riya',
    ticket_code: 'AB12CD',
    tier_name: 'Regular',
    admits: 1,
    ticket_status: 'used',
    checked_in_at: null,
    booking_status: 'confirmed',
    total_paise: 59800,
    booked_at: null,
  };
  it('quotes, defuses formulas and counts each booking total once', () => {
    const csv = guestListCsv([row, { ...row, ticket_code: 'EF34GH', ticket_status: 'valid' }]);
    const lines = csv.replace('﻿', '').trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe(`"'=Riya, ""R""",riya,AB12CD,Regular,1,Checked in,,Booked,598.00,`);
    expect(lines[2]).toContain('Not in yet,,Booked,,');
  });
  it('names the file after the event and day', () => {
    expect(csvFileName('Sunday Long Run!', '2026-12-06T00:15:00Z')).toBe('sunday-long-run-6-dec-guests.csv');
  });
});

describe('csvFileName (D23)', () => {
  it('falls back to "event" for titles without Latin letters', () => {
    expect(csvFileName('ଓଡ଼ିଆ', '2026-12-06T00:15:00Z')).toBe('event-6-dec-guests.csv');
  });
});
