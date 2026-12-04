import { useCallback, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { bookingSection, formatCountdown, formatEventTime, formatEventWhen, formatPaise } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { TicketQr } from '@/components/ticket-qr';
import { Button, EmptyState, Screen, T } from '@/components/ui';
import { confirmLeaveWaitlist } from '@/components/waitlist';
import { useAuth } from '@/lib/auth';
import { BookingError, cancelHold, cancelRsvp, fetchWallet, openPayPage, useNow, type MyBooking, type Ticket, type Wallet } from '@/lib/booking';
import { placeLabel } from '@/lib/explore';
import { invalidate, useFocusData } from '@/lib/focus-data';
import { showFlash } from '@/lib/flash';
import { formatSavedAt } from '@/lib/offline';
import { fetchMyWaitlist, type MyWaitlistEntry } from '@/lib/waitlist';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';
import { showDialog } from '@/lib/dialog';

function openEvent(slug: string) {
  router.push({ pathname: '/event/[slug]', params: { slug } });
}

const itemsLabel = (b: MyBooking) => b.items.map((i) => `${i.qty} × ${i.name}`).join(', ');

const NO_WALLET: Wallet = { bookings: [], savedAt: null };
/** Past events and refunds pile up over the months: show this many, then "Show more". */
const SHORT_LIST = 10;
const NO_WAITLIST: MyWaitlistEntry[] = [];

/** "Refund of ₹499 on its way (5–7 working days)", "Refunded ₹499" or "Refund delayed, we’re on it". */
function refundLine(b: MyBooking): string | null {
  const paise = b.refund_paise || b.total_paise;
  const amount = paise > 0 ? `${formatPaise(paise)} ` : '';
  if (b.refund_status === 'pending') return `Refund of ${amount}on its way (5–7 working days)`;
  if (b.refund_status === 'processed') return paise > 0 ? `Refunded ${formatPaise(paise)}` : 'Refunded';
  if (b.refund_status === 'failed') return 'Refund delayed, we’re on it';
  return null;
}

/** What happened to a cancelled or refunded booking, and where its money is. */
function cancelledNotes(b: MyBooking): string[] {
  let what: string | null = null;
  if (b.occurrence_status === 'cancelled') what = 'This date was cancelled';
  else if (b.status === 'late_paid') what = 'Paid after your hold ran out and the seats were gone, so a full refund is on its way';
  else if (b.status === 'cancelled') what = 'RSVP cancelled';
  else if (b.status === 'refunded') what = 'Booking cancelled';
  else if (b.status === 'cancel_requested') what = 'Cancellation requested';
  return [what, refundLine(b)].filter((line): line is string => Boolean(line));
}

/** Ticket wallet: unpaid holds, upcoming tickets with their QR codes, waitlists, refunds and past events. */
export default function TicketsScreen() {
  const t = useNiklTheme();
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const load = useCallback(() => (userId ? fetchWallet(userId) : Promise.resolve(NO_WALLET)), [userId]);
  const wallet = useFocusData(userId ? `bookings:${userId}` : null, load);
  const loadWaitlist = useCallback(() => (userId ? fetchMyWaitlist() : Promise.resolve(NO_WAITLIST)), [userId]);
  const waitlist = useFocusData(userId ? `waitlist:${userId}:mine` : null, loadWaitlist);
  const waiting = waitlist.data ?? NO_WAITLIST;
  const { refresh: refreshWallet } = wallet;
  const { refresh: refreshWaitlist } = waitlist;
  const refresh = useCallback(async () => {
    await Promise.all([refreshWallet(), refreshWaitlist()]);
  }, [refreshWallet, refreshWaitlist]);
  const rows = wallet.data?.bookings ?? [];
  const savedAt = wallet.data?.savedAt ?? null;
  const now = useNow(rows.some((b) => b.pay_token));
  const [showAll, setShowAll] = useState({ past: false, other: false });

  if (!authLoading && !session) {
    return (
      <Screen>
        <T variant="title">Tickets</T>
        <EmptyState
          emoji="🎟️"
          title="Your tickets live here"
          body="Log in to book events and keep your tickets in one place."
          action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }}
        />
      </Screen>
    );
  }

  const sections = { in_progress: [] as MyBooking[], upcoming: [] as MyBooking[], past: [] as MyBooking[], other: [] as MyBooking[] };
  for (const b of rows) {
    let section = bookingSection({ ...b, ticket_count: b.tickets.length }, now);
    if (section === 'in_progress' && b.hold_expires_at && new Date(b.hold_expires_at).getTime() <= now.getTime()) continue;
    if (b.occurrence_status === 'cancelled' && section !== 'in_progress') section = 'other';
    sections[section].push(b);
  }
  sections.past.reverse();
  const nothing = rows.length === 0 && waiting.length === 0;

  return (
    <Screen refreshControl={<RefreshControl refreshing={wallet.refreshing || waitlist.refreshing} onRefresh={refresh} tintColor={t.muted} />}>
      <T variant="title">Tickets</T>
      {savedAt && (
        <View style={[styles.notice, { backgroundColor: t.surface2 }]} accessibilityRole="alert">
          <T variant="small" style={{ color: t.ink }}>
            Offline: showing your tickets as of {formatSavedAt(savedAt, now)}. Pull down to refresh.
          </T>
        </View>
      )}
      {wallet.loading ? (
        <ActivityIndicator color={t.muted} accessibilityLabel="Loading your tickets" />
      ) : wallet.failed && nothing ? (
        <EmptyState emoji="📡" title="Couldn’t load your tickets" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: wallet.refresh }} />
      ) : nothing ? (
        <EmptyState
          emoji="🎟️"
          title="No tickets yet"
          body="Events you book or RSVP to show up here."
          action={{ label: 'Find something to do', onPress: () => router.navigate('/explore') }}
        />
      ) : (
        <>
          {sections.in_progress.length > 0 && (
            <Section title="In progress">
              {sections.in_progress.map((b) => (
                <HoldCard key={b.booking_id} booking={b} now={now} onChange={wallet.refresh} />
              ))}
            </Section>
          )}
          <Section title="Upcoming">
            {sections.upcoming.length === 0 ? (
              <T variant="muted">Nothing booked yet. Your next plan shows up here.</T>
            ) : (
              <>
                {sections.upcoming.map((b) => (
                  <TicketCard key={b.booking_id} booking={b} now={now} onChange={wallet.refresh} />
                ))}
                <T variant="small">Show the QR code at the entry. If it won’t scan, the club can type the code instead.</T>
              </>
            )}
          </Section>
          {waiting.length > 0 && (
            <Section title="Waitlist">
              {waiting.map((w) => (
                <WaitlistCard key={w.occurrence_id} entry={w} onChange={waitlist.refresh} />
              ))}
              <T variant="small">When a spot opens up, the next people in line hear first. Booking is first come, first served.</T>
            </Section>
          )}
          {sections.other.length > 0 && (
            <Section title="Refunds and cancellations" quiet>
              {(showAll.other ? sections.other : sections.other.slice(0, SHORT_LIST)).map((b) => (
                <CompactRow key={b.booking_id} booking={b} notes={cancelledNotes(b)} />
              ))}
              {!showAll.other && sections.other.length > SHORT_LIST && (
                <ShowMore count={sections.other.length - SHORT_LIST} onPress={() => setShowAll((s) => ({ ...s, other: true }))} />
              )}
            </Section>
          )}
          {sections.past.length > 0 && (
            <Section title="Past">
              {(showAll.past ? sections.past : sections.past.slice(0, SHORT_LIST)).map((b) => (
                <CompactRow key={b.booking_id} booking={b} notes={b.status === 'checked_in' ? ['Checked in'] : []} />
              ))}
              {!showAll.past && sections.past.length > SHORT_LIST && (
                <ShowMore count={sections.past.length - SHORT_LIST} onPress={() => setShowAll((s) => ({ ...s, past: true }))} />
              )}
            </Section>
          )}
        </>
      )}
    </Screen>
  );
}

/** "Show 12 more" under a shortened list. */
function ShowMore({ count, onPress }: { count: number; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={8}
      style={({ pressed }) => [styles.showMore, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={[styles.showMoreText, { color: t.accent }]}>Show {count} more</Text>
    </Pressable>
  );
}

function Section({ title, quiet, children }: { title: string; quiet?: boolean; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <T variant={quiet ? 'muted' : 'heading'} style={quiet && { fontWeight: '600' }} accessibilityRole="header">
        {title}
      </T>
      {children}
    </View>
  );
}

function EventLine({ booking: b }: { booking: MyBooking }) {
  const t = useNiklTheme();
  const place = placeLabel(b.venue_name, b.area);
  return (
    <Pressable
      onPress={() => openEvent(b.event_slug)}
      accessibilityRole="button"
      accessibilityLabel={[b.event_title, formatEventWhen(b.starts_at), place].filter(Boolean).join(', ')}
      accessibilityHint="Opens the event"
      style={({ pressed }) => [styles.eventLine, { opacity: pressed ? 0.8 : 1 }]}>
      <PosterTile posterUrl={b.poster_url} category={b.category} recyclingKey={b.event_id} style={styles.poster} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.when, { color: t.muted }]}>{formatEventWhen(b.starts_at)}</Text>
        <Text style={[styles.title, { color: t.ink }]} numberOfLines={2}>
          {b.event_title}
        </Text>
        {place ? <Text style={[styles.meta, { color: t.muted }]}>{place}</Text> : null}
        <Text style={[styles.meta, { color: t.muted }]}>{b.club_name}</Text>
      </View>
    </Pressable>
  );
}

/** A date you're waiting for: your place in line, or a spot that opened up for you. */
function WaitlistCard({ entry: w, onChange }: { entry: MyWaitlistEntry; onChange: () => Promise<void> }) {
  const t = useNiklTheme();
  const [busy, setBusy] = useState(false);
  const offered = Boolean(w.offered_at && w.free > 0);
  const when = formatEventWhen(w.starts_at);

  const leave = async () => {
    setBusy(true);
    if (await confirmLeaveWaitlist(w.occurrence_id)) await onChange();
    setBusy(false);
  };
  const bookNow = () => router.push({ pathname: '/book/[slug]', params: { slug: w.event_slug, date: w.occurrence_id } });

  return (
    <View style={[styles.card, { borderColor: offered ? t.accent : t.hair, backgroundColor: t.surface }]}>
      <Pressable
        onPress={() => openEvent(w.event_slug)}
        accessibilityRole="button"
        accessibilityLabel={[w.event_title, when, w.club_name].join(', ')}
        accessibilityHint="Opens the event"
        style={({ pressed }) => [styles.eventLine, { opacity: pressed ? 0.8 : 1 }]}>
        <PosterTile posterUrl={w.poster_url} category={w.category} recyclingKey={w.occurrence_id} style={styles.poster} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.when, { color: t.muted }]}>{when}</Text>
          <Text style={[styles.title, { color: t.ink }]} numberOfLines={2}>
            {w.event_title}
          </Text>
          <Text style={[styles.meta, { color: t.muted }]}>{w.club_name}</Text>
        </View>
      </Pressable>
      <T style={{ fontWeight: '700' }} accessibilityLiveRegion="polite">
        {offered ? 'A spot opened! Book now' : `#${w.my_position} in line`}
      </T>
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}>
          <Button label="Leave" kind="secondary" onPress={leave} busy={busy} />
        </View>
        {offered && (
          <View style={{ flex: 1.4 }}>
            <Button label="Book now" onPress={bookNow} disabled={busy} />
          </View>
        )}
      </View>
    </View>
  );
}

function HoldCard({ booking: b, now, onChange }: { booking: MyBooking; now: Date; onChange: () => Promise<void> }) {
  const t = useNiklTheme();
  const [busy, setBusy] = useState<'pay' | 'cancel' | null>(null);

  const pay = async () => {
    if (!b.pay_token) return;
    setBusy('pay');
    try {
      await openPayPage(b.pay_token);
    } catch (e) {
      showDialog('Couldn’t open payment', e instanceof BookingError ? e.message : 'Try again.');
    }
    await onChange();
    setBusy(null);
  };

  const cancel = () =>
    showDialog('Cancel this booking?', 'Your tickets go back on sale.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel booking',
        style: 'destructive',
        onPress: async () => {
          setBusy('cancel');
          try {
            await cancelHold(b.booking_id);
            showFlash('Booking cancelled');
          } catch (e) {
            showDialog('Couldn’t cancel', e instanceof BookingError ? e.message : 'Try again.');
          }
          await onChange();
          setBusy(null);
        },
      },
    ]);

  const left = b.hold_expires_at ? formatCountdown(b.hold_expires_at, now) : null;
  return (
    <View style={[styles.card, { borderColor: t.accent, backgroundColor: t.surface }]}>
      <EventLine booking={b} />
      <T variant="muted">
        {itemsLabel(b)} · {formatPaise(b.total_paise)}
      </T>
      {left && (
        <T style={{ fontWeight: '600' }} accessibilityLabel={`Held for ${left} more minutes`}>
          {b.status === 'failed' ? 'Payment didn’t go through. ' : ''}Held for {left}
        </T>
      )}
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}>
          <Button label="Cancel" kind="secondary" onPress={cancel} busy={busy === 'cancel'} disabled={busy === 'pay'} />
        </View>
        <View style={{ flex: 1.4 }}>
          <Button label="Finish paying" onPress={pay} busy={busy === 'pay'} disabled={busy === 'cancel'} />
        </View>
      </View>
    </View>
  );
}

function TicketCard({ booking: b, now, onChange }: { booking: MyBooking; now: Date; onChange: () => Promise<void> }) {
  const t = useNiklTheme();
  const [busy, setBusy] = useState(false);
  const canCancel = b.status === 'confirmed' && b.total_paise === 0 && new Date(b.starts_at).getTime() > now.getTime();

  const cancel = () =>
    showDialog('Cancel your RSVP?', 'Your spot goes back to the club so someone else can come.', [
      { text: 'Keep my spot', style: 'cancel' },
      {
        text: 'Cancel RSVP',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await cancelRsvp(b.booking_id);
            invalidate('bookings:');
            showFlash('RSVP cancelled');
          } catch (e) {
            showDialog('Couldn’t cancel', e instanceof BookingError ? e.message : 'Try again.');
          }
          await onChange();
          setBusy(false);
        },
      },
    ]);

  return (
    <View style={[styles.card, { borderColor: t.hair, backgroundColor: t.surface }]}>
      <EventLine booking={b} />
      {b.items.length > 0 && <T variant="muted">{itemsLabel(b)}</T>}
      {b.tickets.map((tk) => (
        <TicketPass key={tk.code} occurrenceId={b.occurrence_id} ticket={tk} />
      ))}
      {canCancel && <Button label="Cancel RSVP" kind="secondary" onPress={cancel} busy={busy} />}
    </View>
  );
}

/** One ticket: its QR code while it can be used, else when it was checked in. */
function TicketPass({ occurrenceId, ticket: tk }: { occurrenceId: string; ticket: Ticket }) {
  const t = useNiklTheme();
  const kind = [tk.tier, tk.admits > 1 ? `admits ${tk.admits}` : null].filter(Boolean).join(' · ');
  const spelled = tk.code.split('').join(' ');

  if (tk.status !== 'valid') {
    const label =
      tk.status === 'used' ? (tk.checked_in_at ? `Checked in at ${formatEventTime(tk.checked_in_at)}` : 'Checked in') : 'No longer valid';
    return (
      <View
        style={[styles.ticket, { backgroundColor: t.surface2 }]}
        accessible
        accessibilityLabel={[`Ticket ${spelled}`, kind, label].filter(Boolean).join(', ')}>
        <Text style={[styles.usedLabel, { color: t.ink }]}>{label}</Text>
        <Text style={[styles.code, styles.smallCode, { color: t.muted }]}>{tk.code}</Text>
        {kind ? <T variant="small">{kind}</T> : null}
      </View>
    );
  }

  return (
    <View style={[styles.ticket, { backgroundColor: t.surface2 }]}>
      <TicketQr occurrenceId={occurrenceId} code={tk.code} />
      <Text style={[styles.code, { color: t.ink }]} selectable accessibilityLabel={`Ticket code ${spelled}`}>
        {tk.code}
      </Text>
      {kind ? <T variant="small">{kind}</T> : null}
    </View>
  );
}

function CompactRow({ booking: b, notes }: { booking: MyBooking; notes: string[] }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={() => openEvent(b.event_slug)}
      accessibilityRole="button"
      accessibilityLabel={[b.event_title, formatEventWhen(b.starts_at), ...notes].join(', ')}
      style={({ pressed }) => [styles.compact, { borderColor: t.hair, opacity: pressed ? 0.8 : 1 }]}>
      <PosterTile posterUrl={b.poster_url} category={b.category} recyclingKey={b.event_id} emojiSize={20} style={styles.smallPoster} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.meta, { color: t.ink, fontWeight: '600' }]} numberOfLines={1}>
          {b.event_title}
        </Text>
        <Text style={[styles.meta, { color: t.muted }]}>{formatEventWhen(b.starts_at)}</Text>
        {notes.map((note) => (
          <Text key={note} style={[styles.meta, { color: t.muted }]}>
            {note}
          </Text>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  notice: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.md },
  eventLine: { flexDirection: 'row', gap: space.md, minHeight: touchTarget },
  poster: { width: 64, height: 80, borderRadius: radius.md },
  smallPoster: { width: 44, height: 44, borderRadius: radius.sm },
  when: { fontSize: fontSize.sm, fontWeight: '600' },
  title: { fontSize: fontSize.lg, fontWeight: '700', letterSpacing: -0.2 },
  meta: { fontSize: fontSize.sm },
  buttons: { flexDirection: 'row', gap: space.sm },
  ticket: { borderRadius: radius.md, padding: space.md, alignItems: 'center', gap: space.sm },
  code: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 22, fontWeight: '700', letterSpacing: 3 },
  smallCode: { fontSize: fontSize.md, letterSpacing: 2 },
  usedLabel: { fontSize: fontSize.lg, fontWeight: '600' },
  showMore: { alignSelf: 'flex-start', minHeight: touchTarget, justifyContent: 'center' },
  showMoreText: { fontSize: fontSize.md, fontWeight: '600' },
  compact: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: space.sm, minHeight: touchTarget },
});
