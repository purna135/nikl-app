-- Comments and Moments can be reported (DECISIONS.md P48, P49). New enum values get their own
-- migration: they can't be used in the same transaction that adds them.
alter type public.report_target add value if not exists 'comment';
alter type public.report_target add value if not exists 'moment';
