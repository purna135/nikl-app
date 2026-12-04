import { useCallback, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Linking, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { bookingSection, formatCountdown, formatEventDay, formatEventTime, formatEventWhen, formatPaise, relativeDay } from '@nikl/utils';
import { SegmentedFilter } from '@/components/chip';
import { PosterTile } from '@/components/event-card';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { TicketQr } from '@/components/ticket-qr';
import { TicketViewer } from '@/components/ticket-viewer';
import { Button, EmptyState, Screen, T } from '@/components/ui';
import { confirmLeaveWaitlist } from '@/components/waitlist';
import { useAuth } from '@/lib/auth';
import { BookingError, cancelHold, cancelRsvp, fetchWallet, openPayPage, useNow, type MyBooking, type Wallet } from '@/lib/booking';
import { showDialog } from '@/lib/dialog';
import { placeLabel } from '@/lib/explore';
import { showFlash } from '@/lib/flash';
import { invalidate, useFocusData } from '@/lib/focus-data';
import { formatSavedAt } from '@/lib/offline';
import { shareEvent } from '@/lib/social';
import { fetchMyWaitlist, type MyWaitlistEntry } from '@/lib/waitlist';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

function openEvent(slug: string) {
  router.push({ pathname: '/event/[slug]', params: { slug } });
}

/** Directions by the venue's name and area (bookings don't carry a map pin). */
function openDirections(b: MyBooking) {
  const query = [b.venue_name, b.area, 'Bhubaneswar'].filter(Boolean).join(', ');
  Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`).catch(() =>
    showDialog('Couldn’t open Maps', 'Try searching for the venue in your maps app.'),
  );
}

const itemsLabel = (b: MyBooking) => b.items.map((i) => `${i.qty} × ${i.name}`).join(', ');

const NO_WALLET: Wallet = { bookings: [], savedAt: null };
/** Past events and refunds pile up over the months: show this many, then "Show more". */
const SHORT_LIST = 10;
const NO_WAITLIST: MyWaitlistEntry[] = [];
const HOUR_MS = 60 * 60 * 1000;
/** From this long before it starts, a ticket's QR code shows on the card, ready at the door. */
const DOOR_READY_MS = 6 * HOUR_MS;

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

/** "Happening now", "Today", "Tomorrow", "In 3 days" or the date. */
function whenChip(b: { starts_at: string; ends_at: string | null }, now: Date): string {
  const start = new Date(b.starts_at).getTime();
  const end = b.ends_at ? new Date(b.ends_at).getTime() : start + 2 * HOUR_MS;
  if (start <= now.getTime() && now.getTime() < end) return 'Happening now';
  return relativeDay(b.starts_at, now);
}

type Tab = 'upcoming' | 'past';

/**
 * Tickets (founder, 4 Dec 2026; D17). Upcoming: unpaid holds, your tickets as ticket stubs (the QR
 * opens full screen; on the day it's right on the card), and waitlists. Past: events you went to,
 * and refunds and cancellations. Works offline with the last tickets saved on the phone.
 */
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
  const [tab, setTab] = useState<Tab>('upcoming');
  const [showAll, setShowAll] = useState({ past: false, other: false });
  const [viewing, setViewing] = useState<MyBooking | null>(null);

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
  const upcomingCount = sections.in_progress.length + sections.upcoming.length + waiting.length;
  const pastCount = sections.past.length + sections.other.length;
  const nothing = rows.length === 0 && waiting.length === 0;

  let body: ReactNode;
  if (wallet.loading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading your tickets" />;
  } else if (wallet.failed && nothing) {
    body = <EmptyState emoji="📡" title="Couldn’t load your tickets" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: wallet.refresh }} />;
  } else if (nothing) {
    body = (
      <EmptyState
        emoji="🎟️"
        title="No tickets yet"
        body="Events you book or RSVP to show up here, with the QR code for the door."
        action={{ label: 'Find something to do', onPress: () => router.navigate('/explore') }}
      />
    );
  } else if (tab === 'upcoming') {
    body = (
      <>
        {sections.in_progress.length > 0 && (
          <Section title="Finish booking">
            {sections.in_progress.map((b) => (
              <HoldCard key={b.booking_id} booking={b} now={now} onChange={wallet.refresh} />
            ))}
          </Section>
        )}
        {sections.upcoming.length === 0 && sections.in_progress.length === 0 && waiting.length === 0 ? (
          <EmptyState emoji="🗓️" title="Nothing coming up" body="Your next plan shows up here." action={{ label: 'Find something to do', onPress: () => router.navigate('/explore') }} />
        ) : (
          sections.upcoming.length > 0 && (
            <Section title="Your tickets">
              {sections.upcoming.map((b) => (
                <TicketStub key={b.booking_id} booking={b} now={now} onShow={() => setViewing(b)} onChange={wallet.refresh} />
              ))}
            </Section>
          )
        )}
        {waiting.length > 0 && (
          <Section title="Waitlist">
            {waiting.map((w) => (
              <WaitlistCard key={w.occurrence_id} entry={w} onChange={waitlist.refresh} />
            ))}
            <T variant="small">When a spot opens up, the next people in line hear first. Booking is first come, first served.</T>
          </Section>
        )}
      </>
    );
  } else {
    body =
      pastCount === 0 ? (
        <EmptyState emoji="🕰️" title="Nothing here yet" body="Events you’ve been to, and any refunds, show up here." />
      ) : (
        <>
          {sections.past.length > 0 && (
            <Section title="Been there">
              {(showAll.past ? sections.past : sections.past.slice(0, SHORT_LIST)).map((b) => (
                <CompactRow key={b.booking_id} booking={b} badge={b.status === 'checked_in' ? 'Checked in' : null} notes={[]} />
              ))}
              {!showAll.past && sections.past.length > SHORT_LIST && (
                <ShowMore count={sections.past.length - SHORT_LIST} onPress={() => setShowAll((s) => ({ ...s, past: true }))} />
              )}
            </Section>
          )}
          {sections.other.length > 0 && (
            <Section title="Refunds and cancellations">
              {(showAll.other ? sections.other : sections.other.slice(0, SHORT_LIST)).map((b) => (
                <CompactRow key={b.booking_id} booking={b} badge={null} notes={cancelledNotes(b)} />
              ))}
              {!showAll.other && sections.other.length > SHORT_LIST && (
                <ShowMore count={sections.other.length - SHORT_LIST} onPress={() => setShowAll((s) => ({ ...s, other: true }))} />
              )}
            </Section>
          )}
        </>
      );
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={wallet.refreshing || waitlist.refreshing} onRefresh={refresh} tintColor={t.muted} />}>
      <T variant="title">Tickets</T>
      {!nothing && (
        <SegmentedFilter
          options={[
            { id: 'upcoming', label: upcomingCount > 0 ? `Upcoming · ${upcomingCount}` : 'Upcoming' },
            { id: 'past', label: pastCount > 0 ? `Past · ${pastCount}` : 'Past' },
          ]}
          value={tab}
          onChange={setTab}
          accessibilityLabel="Upcoming or past tickets"
        />
      )}
      {savedAt && (
        <View style={[styles.notice, { backgroundColor: t.surface2 }]} accessibilityRole="alert">
          <Icon name="cloud-offline-outline" size={18} color={t.ink} />
          <Text style={[styles.noticeText, { color: t.ink }]}>
            Offline: your tickets as of {formatSavedAt(savedAt, now)}. The QR codes still work at the door.
          </Text>
        </View>
      )}
      {body}
      <TicketViewer booking={viewing} onClose={() => setViewing(null)} />
    </Screen>
  );
}

/** "Show 12 more" under a shortened list. */
function ShowMore({ count, onPress }: { count: number; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [styles.showMore, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={[styles.showMoreText, { color: t.ink }]}>Show {count} more</Text>
    </Pressable>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <T variant="heading" accessibilityRole="header">
        {title}
      </T>
      {children}
    </View>
  );
}

/** A small quiet button under a ticket: Directions, Invite friends, Cancel RSVP. */
function StubAction({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  const t = useNiklTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [styles.stubAction, { opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={icon} size={17} color={danger ? t.like : t.ink} />
      <Text style={[styles.stubActionText, { color: danger ? t.like : t.ink }]}>{label}</Text>
    </Pressable>
  );
}

/** The tear line of a ticket stub: a notch on each side and a dashed line between. */
function Perforation() {
  const t = useNiklTheme();
  return (
    <View style={styles.perforation} accessible={false}>
      <View style={[styles.notch, styles.notchLeft, { backgroundColor: t.app, borderColor: t.hair }]} />
      <View style={[styles.dashes, { borderColor: t.line }]} />
      <View style={[styles.notch, styles.notchRight, { backgroundColor: t.app, borderColor: t.hair }]} />
    </View>
  );
}

/**
 * An upcoming booking as a ticket stub: the event on top, a tear line, then the tickets. From six
 * hours before it starts the QR code is right on the card; before that, "Show QR" opens it full screen.
 */
function TicketStub({ booking: b, now, onShow, onChange }: { booking: MyBooking; now: Date; onShow: () => void; onChange: () => Promise<void> }) {
  const t = useNiklTheme();
  const [busy, setBusy] = useState(false);
  const place = placeLabel(b.venue_name, b.area);
  const chip = whenChip(b, now);
  const soon = chip === 'Happening now' || chip === 'Today';
  const valid = b.tickets.filter((tk) => tk.status === 'valid');
  const used = b.tickets.length - valid.length;
  const doorReady = valid.length > 0 && new Date(b.starts_at).getTime() - now.getTime() < DOOR_READY_MS;
  const canCancel = b.status === 'confirmed' && b.total_paise === 0 && new Date(b.starts_at).getTime() > now.getTime();
  const people = b.tickets.reduce((n, tk) => n + tk.admits, 0);
  const summary = [
    `${b.tickets.length} ${b.tickets.length === 1 ? 'ticket' : 'tickets'}${people > b.tickets.length ? ` · ${people} people` : ''}`,
    b.items.length > 0 ? b.items.map((i) => i.name).join(', ') : null,
  ]
    .filter(Boolean)
    .join(' · ');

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
    <View style={[styles.stub, { backgroundColor: t.surface, borderColor: soon ? t.ink : t.hair }]}>
      <Pressable
        onPress={() => openEvent(b.event_slug)}
        accessibilityRole="button"
        accessibilityLabel={[b.event_title, chip, formatEventWhen(b.starts_at), place, b.club_name].filter(Boolean).join(', ')}
        accessibilityHint="Opens the event"
        style={({ pressed }) => [styles.stubTop, { opacity: pressed ? 0.85 : 1 }]}>
        <PosterTile posterUrl={b.poster_url} category={b.category} recyclingKey={b.event_id} style={styles.stubPoster} />
        <View style={styles.stubText}>
          <View style={[styles.chip, { backgroundColor: soon ? t.accent : t.surface2 }]}>
            <Text style={[styles.chipText, { color: soon ? t.onAccent : t.ink }]}>{chip}</Text>
          </View>
          <Text style={[styles.title, { color: t.ink }]} numberOfLines={2}>
            {b.event_title}
          </Text>
          <Text style={[styles.meta, { color: t.muted }]} numberOfLines={1}>
            {`${formatEventDay(b.starts_at)} · ${formatEventTime(b.starts_at)}`}
          </Text>
          {place ? (
            <Text style={[styles.meta, { color: t.muted }]} numberOfLines={1}>
              {place}
            </Text>
          ) : null}
        </View>
      </Pressable>

      <Perforation />

      {doorReady ? (
        <View style={styles.door}>
          <TicketQr occurrenceId={b.occurrence_id} code={valid[0]!.code} size={190} />
          <Text style={[styles.code, { color: t.ink }]} selectable accessibilityLabel={`Ticket code ${valid[0]!.code.split('').join(' ')}`}>
            {valid[0]!.code}
          </Text>
          <Text style={[styles.meta, { color: t.muted, textAlign: 'center' }]}>
            {valid.length > 1 ? `Ticket 1 of ${valid.length}. ` : ''}Show this at the entry. If it won’t scan, the club can type the code.
          </Text>
          {b.tickets.length > 1 && <Button label={`See all ${b.tickets.length} tickets`} kind="secondary" onPress={onShow} />}
        </View>
      ) : (
        <View style={styles.stubBottom}>
          <View style={styles.stubText}>
            <Text style={[styles.summary, { color: t.ink }]} numberOfLines={2}>
              {summary}
            </Text>
            {used > 0 && <Text style={[styles.meta, { color: t.muted }]}>{`${used} checked in`}</Text>}
          </View>
          {b.tickets.length > 0 && (
            <Pressable
              onPress={onShow}
              accessibilityRole="button"
              accessibilityLabel={b.tickets.length > 1 ? `Show ${b.tickets.length} QR codes` : 'Show QR code'}
              style={({ pressed }) => [styles.qrButton, { backgroundColor: t.ink, opacity: pressed ? 0.85 : 1 }]}>
              <Icon name={ICONS.scan} size={18} color={t.app} />
              <Text style={[styles.qrButtonText, { color: t.app }]}>Show QR</Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={[styles.stubActions, { borderTopColor: t.hair }]}>
        {b.venue_name || b.area ? <StubAction icon={ICONS.place} label="Directions" onPress={() => openDirections(b)} /> : null}
        <StubAction
          icon={ICONS.share}
          label="Invite friends"
          onPress={() => shareEvent(b.event_title, b.event_slug, b.event_id, { when: formatEventWhen(b.starts_at), place, club: b.club_name, posterUrl: b.poster_url, category: b.category })}
        />
        {canCancel && (busy ? <ActivityIndicator color={t.muted} /> : <StubAction icon={ICONS.close} label="Cancel RSVP" danger onPress={cancel} />)}
      </View>
    </View>
  );
}

/** The event: poster, when, title and club, tappable. */
function EventLine({ slug, posterUrl, category, recyclingKey, when, title, club }: { slug: string; posterUrl: string | null; category: string; recyclingKey: string; when: string; title: string; club: string }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={() => openEvent(slug)}
      accessibilityRole="button"
      accessibilityLabel={[title, when, club].join(', ')}
      accessibilityHint="Opens the event"
      style={({ pressed }) => [styles.eventLine, { opacity: pressed ? 0.8 : 1 }]}>
      <PosterTile posterUrl={posterUrl} category={category} recyclingKey={recyclingKey} style={styles.poster} />
      <View style={styles.stubText}>
        <Text style={[styles.meta, { color: t.muted, fontWeight: '600' }]}>{when}</Text>
        <Text style={[styles.title, { color: t.ink }]} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.meta, { color: t.muted }]}>{club}</Text>
      </View>
    </Pressable>
  );
}

/** A date you're waiting for: your place in line, or a spot that opened up for you. */
function WaitlistCard({ entry: w, onChange }: { entry: MyWaitlistEntry; onChange: () => Promise<void> }) {
  const t = useNiklTheme();
  const [busy, setBusy] = useState(false);
  const offered = Boolean(w.offered_at && w.free > 0);

  const leave = async () => {
    setBusy(true);
    if (await confirmLeaveWaitlist(w.occurrence_id)) await onChange();
    setBusy(false);
  };
  const bookNow = () => router.push({ pathname: '/book/[slug]', params: { slug: w.event_slug, date: w.occurrence_id } });

  return (
    <View style={[styles.card, { borderColor: offered ? t.accent : t.hair, backgroundColor: t.surface }]}>
      <EventLine
        slug={w.event_slug}
        posterUrl={w.poster_url}
        category={w.category}
        recyclingKey={w.occurrence_id}
        when={formatEventWhen(w.starts_at)}
        title={w.event_title}
        club={w.club_name}
      />
      <View style={[styles.lineBadge, { backgroundColor: offered ? t.accent : t.surface2 }]}>
        <Text style={[styles.chipText, { color: offered ? t.onAccent : t.ink }]} accessibilityLiveRegion="polite">
          {offered ? 'A spot opened! Book it now' : `You’re #${w.my_position} in line`}
        </Text>
      </View>
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button label="Leave" kind="secondary" onPress={leave} busy={busy} />
        </View>
        {offered && (
          <View style={styles.flexMore}>
            <Button label="Book now" onPress={bookNow} disabled={busy} />
          </View>
        )}
      </View>
    </View>
  );
}

/** A booking waiting for payment: what's held, a countdown bar, Cancel and Finish paying. */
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
  // How much of the 10-minute hold is left, for the bar.
  const share = b.hold_expires_at ? Math.max(0, Math.min(1, (new Date(b.hold_expires_at).getTime() - now.getTime()) / (10 * 60 * 1000))) : 0;
  return (
    <View style={[styles.card, { borderColor: t.accent, backgroundColor: t.surface }]}>
      <EventLine
        slug={b.event_slug}
        posterUrl={b.poster_url}
        category={b.category}
        recyclingKey={b.event_id}
        when={formatEventWhen(b.starts_at)}
        title={b.event_title}
        club={b.club_name}
      />
      <T variant="muted">
        {itemsLabel(b)} · {formatPaise(b.total_paise)}
      </T>
      {left && (
        <View style={styles.hold}>
          <Text style={[styles.summary, { color: t.ink }]} accessibilityLabel={`Held for ${left} more minutes`}>
            {b.status === 'failed' ? 'Payment didn’t go through. ' : ''}Held for {left}
          </Text>
          <View style={[styles.holdTrack, { backgroundColor: t.surface2 }]}>
            <View style={[styles.holdBar, { backgroundColor: t.accent, width: `${share * 100}%` }]} />
          </View>
        </View>
      )}
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button label="Cancel" kind="secondary" onPress={cancel} busy={busy === 'cancel'} disabled={busy === 'pay'} />
        </View>
        <View style={styles.flexMore}>
          <Button label="Finish paying" onPress={pay} busy={busy === 'pay'} disabled={busy === 'cancel'} />
        </View>
      </View>
    </View>
  );
}

/** A past, cancelled or refunded booking: small poster, title, date, a badge and notes. */
function CompactRow({ booking: b, badge, notes }: { booking: MyBooking; badge: string | null; notes: string[] }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={() => openEvent(b.event_slug)}
      accessibilityRole="button"
      accessibilityLabel={[b.event_title, formatEventWhen(b.starts_at), badge, ...notes].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.compact, { borderColor: t.hair, opacity: pressed ? 0.8 : 1 }]}>
      <PosterTile posterUrl={b.poster_url} category={b.category} recyclingKey={b.event_id} emojiSize={20} style={styles.smallPoster} />
      <View style={styles.stubText}>
        <Text style={[styles.meta, { color: t.ink, fontWeight: '700' }]} numberOfLines={1}>
          {b.event_title}
        </Text>
        <Text style={[styles.meta, { color: t.muted }]}>{`${formatEventDay(b.starts_at)} · ${b.club_name}`}</Text>
        {notes.map((note) => (
          <Text key={note} style={[styles.meta, { color: t.muted }]}>
            {note}
          </Text>
        ))}
      </View>
      {badge && (
        <View style={[styles.badge, { backgroundColor: t.surface2 }]}>
          <Icon name={ICONS.check} size={13} color={t.ink} />
          <Text style={[styles.badgeText, { color: t.ink }]}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

const NOTCH = 18;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexMore: { flex: 1.4 },
  section: { gap: space.md },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  noticeText: { flex: 1, fontSize: fontSize.sm },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.md },
  eventLine: { flexDirection: 'row', gap: space.md, minHeight: touchTarget },
  poster: { width: 64, height: 80, borderRadius: radius.md },
  smallPoster: { width: 48, height: 48, borderRadius: radius.sm },
  title: { fontSize: fontSize.lg, fontWeight: '700', letterSpacing: -0.2 },
  meta: { fontSize: fontSize.sm },
  summary: { fontSize: fontSize.md, fontWeight: '700' },
  buttons: { flexDirection: 'row', gap: space.sm },
  // The ticket stub
  stub: { borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' },
  stubTop: { flexDirection: 'row', gap: space.md, padding: space.md },
  stubPoster: { width: 84, height: 105, borderRadius: radius.md },
  stubText: { flex: 1, minWidth: 0, gap: 3 },
  chip: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 3, marginBottom: 2 },
  chipText: { fontSize: fontSize.sm, fontWeight: '700' },
  perforation: { height: NOTCH, justifyContent: 'center' },
  dashes: { marginHorizontal: NOTCH / 2 + space.xs, borderTopWidth: 1.5, borderStyle: 'dashed' },
  notch: { position: 'absolute', width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, borderWidth: 1 },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
  stubBottom: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  qrButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: touchTarget - 4, paddingHorizontal: space.md, borderRadius: radius.pill },
  qrButtonText: { fontSize: fontSize.md, fontWeight: '700' },
  door: { alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, alignSelf: 'stretch' },
  code: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 20, fontWeight: '700', letterSpacing: 3 },
  stubActions: { flexDirection: 'row', gap: space.lg, paddingHorizontal: space.md, paddingVertical: space.xs, borderTopWidth: StyleSheet.hairlineWidth, marginTop: space.xs },
  stubAction: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: touchTarget },
  stubActionText: { fontSize: fontSize.sm, fontWeight: '700' },
  // Holds and waitlists
  hold: { gap: 6 },
  holdTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  holdBar: { height: 6, borderRadius: 3 },
  lineBadge: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  // Past
  compact: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: space.sm, minHeight: touchTarget },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 4 },
  badgeText: { fontSize: fontSize.xs + 1, fontWeight: '700' },
  showMore: { alignSelf: 'flex-start', minHeight: touchTarget, justifyContent: 'center' },
  showMoreText: { fontSize: fontSize.md, fontWeight: '700' },
});
