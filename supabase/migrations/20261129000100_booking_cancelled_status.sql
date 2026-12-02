-- A booking someone cancelled (a free RSVP), or that was cancelled before any payment.
-- Its own migration: a new enum value can only be used after the transaction that adds it.
alter type public.booking_status add value if not exists 'cancelled';
