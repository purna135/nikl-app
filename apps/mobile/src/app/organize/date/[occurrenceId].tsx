import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatEventTime, formatEventWhen, formatPaise, formatTimeAgo } from '@nikl/utils';
import { FieldError, Input, Pill, TextButton, formStyles } from '@/components/event-form/form-bits';
import { Sheet, SheetTitle } from '@/components/sheet';
import { Button, EmptyState, goBack, ListGroup, ListRow, T, TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  byBooking,
  doorHref,
  editDateHref,
  fetchDateInfo,
  fetchWaiting,
  guestCounts,
  isPast,
  manageEventHref,
  matchGuests,
  refundQuestion,
  type BookingGroup,
} from '@/lib/event-form';
import { showFlash } from '@/lib/flash';
import { useFocusData } from '@/lib/focus-data';
import { shareGuestList } from '@/lib/guest-export';
import {
  checkInTicket,
  fetchDateMessages,
  fetchGuests,
  fetchWaitlist,
  OrganizerError,
  refundBooking,
  sendDateMessage,
  undoCheckIn,
  type DateMessage,
  type GuestRow,
  type WaitlistRow,
} from '@/lib/organizer';
import { supabase } from '@/lib/supabase';
import { fontSize, radius, space, useNiklTheme } from '@/theme';
import { showDialog } from '@/lib/dialog';

const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';

async function loadDate(occurrenceId: string) {
  const info = await fetchDateInfo(occurrenceId);
  if (!info) return null;
  const [guests, waiting] = await Promise.all([
    fetchGuests(occurrenceId).then(
      (rows) => ({ rows, denied: null as string | null }),
      (e: unknown) => {
        // "Only the club's team can see the guest list" is an answer; no connection is a failure.
        if (e instanceof OrganizerError && !e.message.startsWith('Couldn’t reach') && !e.message.startsWith('Something went wrong')) return { rows: [] as GuestRow[], denied: e.message };
        throw e;
      },
    ),
    fetchWaiting(occurrenceId).catch(() => 0),
  ]);
  return { info, ...guests, waiting };
}

type Loaded = NonNullable<Awaited<ReturnType<typeof loadDate>>>;

/**
 * One date's guest list: who booked, what they paid, who's in; refunds; the door scanner. And the
 * date's tools (D23): change its time, spots and tickets; message everyone booked; the waitlist;
 * export the list as a spreadsheet. Mirrors the website.
 */
export default function DateGuestsScreen() {
  const t = useNiklTheme();
  const { occurrenceId } = useLocalSearchParams<{ occurrenceId: string }>();
  const id = typeof occurrenceId === 'string' ? occurrenceId : '';
  const { loading: authLoading, session } = useAuth();
  const load = useCallback(() => loadDate(id), [id]);
  const data = useFocusData(supabase && session && id ? `org-date:${id}:${session.user.id}` : null, load);
  const eventId = data.data?.info.eventId ?? null;

  let body;
  if (!supabase) {
    body = <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />;
  } else if (!authLoading && !session) {
    body = (
      <EmptyState
        emoji="👋"
        title="Log in first"
        body="Use your phone number. We'll text you a 6-digit code, no password needed."
        action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }}
      />
    );
  } else if (authLoading || data.loading) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading the guest list" style={{ marginTop: space.xxl }} />;
  } else if (data.failed && !data.data) {
    body = (
      <EmptyState emoji="📡" title="Couldn’t load the guest list" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: data.refresh }} />
    );
  } else if (!data.data) {
    body = <EmptyState emoji="🔍" title="Date not found" body="It may have been deleted." />;
  } else if (data.data.denied) {
    body = <EmptyState emoji="🔒" title="Guest list" body={data.data.denied} />;
  } else {
    body = <Guests loaded={data.data} fetchedAt={data.fetchedAt ?? 0} refresh={data.refresh} />;
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <TopBar title="Guest list" onBack={() => goBack(eventId ? manageEventHref(eventId) : '/')} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={data.data ? <RefreshControl refreshing={data.refreshing} onRefresh={data.refresh} tintColor={t.muted} /> : undefined}>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

function Guests({ loaded, fetchedAt, refresh }: { loaded: Loaded; fetchedAt: number; refresh: () => Promise<void> }) {
  const t = useNiklTheme();
  const { info, rows, waiting } = loaded;
  const [query, setQuery] = useState('');
  const [refunding, setRefunding] = useState<GuestRow | null>(null);
  const [sheet, setSheet] = useState<'message' | 'waitlist' | null>(null);
  const [exporting, setExporting] = useState(false);

  const exportList = async () => {
    if (rows.length === 0) return showDialog('No guests yet', 'The list can be exported once people book.');
    setExporting(true);
    try {
      if (!(await shareGuestList(rows, info.eventTitle, info.starts_at))) showDialog('Can’t share files here', 'Try again from the website’s guest list.');
    } catch {
      showDialog('Couldn’t export the list', 'Try again in a moment.');
    } finally {
      setExporting(false);
    }
  };

  const counts = guestCounts(rows);
  // Who a message reaches: each person with a booking that still stands, once.
  const messaged = new Set(rows.filter((r) => r.booking_status === 'confirmed' || r.booking_status === 'checked_in').map((r) => r.guest_id)).size;
  const groups = byBooking(matchGuests(rows, query));
  const cancelled = info.status === 'cancelled';
  // Refunds close once the date starts (checked against the time the list was loaded, and again on tap).
  const started = new Date(info.starts_at).getTime() <= fetchedAt;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const askRefund = (g: GuestRow) => {
    if (isPast(info.starts_at)) {
      showDialog('This date has started', 'Refunds close once a date starts.');
      void refresh();
      return;
    }
    setRefunding(g);
  };

  return (
    <>
      <View style={styles.head}>
        <View style={formStyles.grow}>
          <Text style={[styles.title, { color: t.ink }]} accessibilityRole="header">
            {info.eventTitle}
          </Text>
          <T variant="muted">{formatEventWhen(info.starts_at)}</T>
        </View>
        {cancelled ? <Pill tone="bad">Cancelled</Pill> : <Pill tone="good">{`${counts.used} of ${counts.tickets} in`}</Pill>}
      </View>
      <T variant="muted">
        {[
          plural(counts.tickets, 'ticket', 'tickets'),
          plural(counts.people, 'person', 'people'),
          `${counts.peopleIn} checked in`,
          waiting > 0 ? `${waiting} on the waitlist` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </T>

      {!cancelled && (
        <View style={styles.door}>
          <Button label="Open door scanner" onPress={() => router.push(doorHref(info.id))} />
          <T variant="small">Scan tickets at the door, or find guests by name. It works without signal too.</T>
        </View>
      )}

      <ListGroup>
        {!cancelled && !started && (
          <ListRow
            icon="create-outline"
            title="Edit date"
            sub="Time, spots and ticket prices"
            onPress={() => router.push(editDateHref(info.id))}
          />
        )}
        {!cancelled && (
          <ListRow icon="megaphone-outline" title="Message guests" sub="Everyone booked gets it in Activity" onPress={() => setSheet('message')} />
        )}
        <ListRow icon="hourglass-outline" title="Waitlist" sub={waiting > 0 ? `${waiting} waiting` : 'No one yet'} onPress={() => setSheet('waitlist')} />
        <ListRow icon="download-outline" title="Export guest list" sub="A spreadsheet for Sheets or Excel" onPress={() => void exportList()} busy={exporting} />
      </ListGroup>

      <Input
        value={query}
        onChangeText={setQuery}
        placeholder="Search by name, @username or code"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={60}
        returnKeyType="search"
        accessibilityLabel="Search guests"
      />

      {groups.length === 0 ? (
        <EmptyState emoji={query.trim() ? '🔍' : '🎟️'} title={query.trim() ? 'No one matches that' : 'No bookings yet'} body={query.trim() ? 'Try a name, @username or ticket code.' : 'Guests show here as soon as they book.'} />
      ) : (
        <View style={styles.list}>
          {groups.map((g) => (
            <BookingCard
              key={g.first.booking_id}
              group={g}
              canRefund={!started && !cancelled}
              onRefund={() => askRefund(g.first)}
              occurrenceId={info.id}
              onChanged={() => void refresh()}
            />
          ))}
        </View>
      )}

      {!cancelled && (
        <T variant="small">
          {started
            ? 'This date has started, so refunds are closed.'
            : 'Refunds are always in full, booking fee included, and reach people in 5–7 working days. Cancelling the date refunds everyone.'}
        </T>
      )}

      {sheet === 'message' && <MessageSheet occurrenceId={info.id} people={messaged} onClose={() => setSheet(null)} />}
      {sheet === 'waitlist' && <WaitlistSheet occurrenceId={info.id} onClose={() => setSheet(null)} />}

      {refunding && (
        <RefundSheet
          guest={refunding}
          onClose={() => setRefunding(null)}
          onDone={() => {
            setRefunding(null);
            void refresh();
          }}
        />
      )}
    </>
  );
}

function BookingCard({
  group,
  canRefund,
  onRefund,
  occurrenceId,
  onChanged,
}: {
  group: BookingGroup;
  canRefund: boolean;
  onRefund: () => void;
  occurrenceId: string;
  onChanged: () => void;
}) {
  const t = useNiklTheme();
  const [busyTicket, setBusyTicket] = useState<string | null>(null);
  // Check in from the list (a guest without their phone), or undo one made by mistake (D21).
  const checkIn = async (ticketId: string, code: string) => {
    setBusyTicket(ticketId);
    const problem = await checkInTicket(occurrenceId, code);
    setBusyTicket(null);
    if (problem) showDialog('Couldn’t check in', problem);
    else {
      showFlash('Checked in');
      onChanged();
    }
  };
  const undo = (ticketId: string, code: string) =>
    showDialog(`Undo the check-in for ${code}?`, 'The ticket can be scanned again.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Undo check-in',
        style: 'destructive',
        onPress: async () => {
          setBusyTicket(ticketId);
          const problem = await undoCheckIn(ticketId);
          setBusyTicket(null);
          if (problem) showDialog('Couldn’t undo', problem);
          else onChanged();
        },
      },
    ]);
  const { first, tickets } = group;
  const active = first.booking_status === 'confirmed' || first.booking_status === 'checked_in';
  const paid = (first.total_paise ?? 0) > 0;
  const name = first.guest_name ?? 'Guest';
  const sub = [
    first.guest_username ? `@${first.guest_username}` : null,
    first.total_paise != null ? formatPaise(first.total_paise) : null,
    first.booking_status === 'refunded' ? 'Refunded' : first.booking_status === 'cancelled' ? 'Cancelled' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={[formStyles.card, { borderColor: t.line, opacity: active ? 1 : 0.6 }]}>
      <View style={formStyles.row}>
        <View style={formStyles.grow}>
          <Text style={[styles.name, { color: t.ink }]}>{name}</Text>
          {sub ? <Text style={[formStyles.hint, { color: t.muted }]}>{sub}</Text> : null}
        </View>
        {canRefund && first.booking_status === 'confirmed' && (
          <TextButton label={paid ? 'Refund' : 'Cancel RSVP'} a11y={paid ? `Refund ${name}` : `Cancel ${name}’s RSVP`} danger onPress={onRefund} />
        )}
      </View>
      {tickets.map((x) => (
        <View key={x.ticket_id} style={[styles.ticket, { borderTopColor: t.hair }]}>
          <View style={formStyles.grow}>
            <Text style={[styles.code, { color: t.ink }]} selectable>
              {x.ticket_code}
            </Text>
            <Text style={[formStyles.hint, { color: t.muted }]}>
              {x.tier_name ?? 'Ticket'}
              {x.admits > 1 ? ` · admits ${x.admits}` : ''}
            </Text>
          </View>
          {x.ticket_status === 'void' ? (
            <Pill tone="muted">Not valid</Pill>
          ) : x.ticket_status === 'used' ? (
            <View style={styles.ticketSide}>
              <Pill tone="good">{`In${x.checked_in_at ? ` ${formatEventTime(x.checked_in_at)}` : ''}${x.checked_in_by_name ? ` · ${x.checked_in_by_name}` : ''}`}</Pill>
              <TextButton label="Undo" a11y={`Undo the check-in for ${x.ticket_code}`} onPress={() => undo(x.ticket_id, x.ticket_code)} disabled={busyTicket !== null} />
            </View>
          ) : active ? (
            <TextButton
              label={busyTicket === x.ticket_id ? 'Checking in…' : 'Check in'}
              a11y={`Check in ${name}, ticket ${x.ticket_code}`}
              onPress={() => void checkIn(x.ticket_id, x.ticket_code)}
              disabled={busyTicket !== null}
            />
          ) : (
            <Pill tone="muted">Not in yet</Pill>
          )}
        </View>
      ))}
    </View>
  );
}

/** Write to everyone booked on the date (D23): it lands in their Activity and as a notification. */
function MessageSheet({ occurrenceId, people, onClose }: { occurrenceId: string; people: number; onClose: () => void }) {
  const t = useNiklTheme();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(() => fetchDateMessages(occurrenceId), [occurrenceId]);
  const sent = useFocusData<DateMessage[]>(`org-date-messages:${occurrenceId}`, load);

  async function send() {
    if (busy) return;
    if (!body.trim()) return setProblem('Write something first.');
    setBusy(true);
    setProblem(null);
    try {
      const reached = await sendDateMessage(occurrenceId, body);
      showFlash(reached === 1 ? 'Sent to 1 person' : `Sent to ${reached} people`);
      onClose();
    } catch (e) {
      setBusy(false);
      setProblem(e instanceof OrganizerError ? e.message : OFFLINE);
    }
  }

  return (
    <Sheet visible onClose={busy ? () => {} : onClose} label="Message guests">
      <SheetTitle body={`Goes to everyone booked (${people === 1 ? '1 person' : `${people} people`}) in Activity and as a notification. Up to 5 a day.`}>
        Message guests
      </SheetTitle>
      <View style={styles.sheetBody}>
        <Input
          value={body}
          onChangeText={(v) => {
            setBody(v);
            setProblem(null);
          }}
          placeholder="e.g. Doors open at 7. Bring a water bottle."
          multiline
          maxLength={500}
          accessibilityLabel="Message to everyone booked"
        />
        <T variant="small">{`${body.length}/500`}</T>
        <FieldError text={problem} />
        <Button label="Send" onPress={send} busy={busy} disabled={people === 0} />
        {(sent.data ?? []).slice(0, 3).map((m) => (
          <View key={m.id} style={[styles.sentRow, { borderTopColor: t.hair }]}>
            <Text style={[formStyles.hint, { color: t.ink }]} numberOfLines={3}>
              {m.body}
            </Text>
            <Text style={[formStyles.hint, { color: t.muted }]}>{`${formatTimeAgo(m.created_at)} · ${m.recipients} ${m.recipients === 1 ? 'person' : 'people'}${m.sent_by_name ? ` · ${m.sent_by_name}` : ''}`}</Text>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

/** Who is waiting for a spot, in order. When a spot frees up, the first person is offered it automatically. */
function WaitlistSheet({ occurrenceId, onClose }: { occurrenceId: string; onClose: () => void }) {
  const t = useNiklTheme();
  const load = useCallback(() => fetchWaitlist(occurrenceId), [occurrenceId]);
  const list = useFocusData<WaitlistRow[]>(`org-waitlist:${occurrenceId}`, load);
  const rows = list.data ?? [];
  return (
    <Sheet visible onClose={onClose} label="Waitlist">
      <SheetTitle body="When a spot frees up, the next person is offered it and has a little while to book.">Waitlist</SheetTitle>
      <View style={styles.sheetBody}>
        {list.loading ? (
          <ActivityIndicator color={t.muted} accessibilityLabel="Loading the waitlist" />
        ) : list.failed && !list.data ? (
          <FieldError text="Couldn’t load the waitlist. Check your internet connection." />
        ) : rows.length === 0 ? (
          <T variant="muted">No one is waiting.</T>
        ) : (
          rows.map((w) => (
            <View key={w.user_id} style={[formStyles.row, styles.waitRow]}>
              <Text style={[styles.place, { color: t.muted }]}>{w.place}</Text>
              <View style={formStyles.grow}>
                <Text style={[styles.name, { color: t.ink }]}>{w.name ?? 'Someone'}</Text>
                <Text style={[formStyles.hint, { color: t.muted }]}>
                  {[w.username ? `@${w.username}` : null, `joined ${formatTimeAgo(w.joined_at)}`].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {w.offered_at ? <Pill tone="good">Offered</Pill> : null}
            </View>
          ))
        )}
        <Button label="Done" kind="secondary" onPress={onClose} />
      </View>
    </Sheet>
  );
}

/** Confirm a refund (or cancelling a free RSVP), with an optional reason the guest sees. */
function RefundSheet({ guest, onClose, onDone }: { guest: GuestRow; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ask = refundQuestion(guest);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await refundBooking(guest.booking_id, reason.trim().slice(0, 300));
    } catch (e) {
      setBusy(false);
      setProblem(e instanceof OrganizerError ? e.message : OFFLINE);
      return;
    }
    showFlash(ask.done);
    onDone();
  }

  return (
    <Sheet visible onClose={busy ? () => {} : onClose} label={ask.title}>
      <SheetTitle body={ask.body}>{ask.title}</SheetTitle>
      <View style={styles.sheetBody}>
        <Input
          value={reason}
          onChangeText={setReason}
          placeholder="Reason (optional), e.g. Can’t make it"
          maxLength={300}
          accessibilityLabel="Reason, optional. The guest sees it."
        />
        <T variant="small">They get a message with your reason.</T>
        <FieldError text={problem} />
        <Button label={ask.confirm} kind="danger" onPress={confirm} busy={busy} />
        <Button label="Keep the booking" kind="secondary" onPress={onClose} disabled={busy} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, paddingTop: space.xs, gap: space.lg, paddingBottom: space.xxl },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  title: { fontSize: fontSize.xl, fontWeight: '700', letterSpacing: -0.3 },
  door: { gap: space.sm },
  list: { gap: space.sm },
  name: { fontSize: fontSize.md + 1, fontWeight: '700' },
  ticket: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm },
  ticketSide: { alignItems: 'flex-end', gap: 2 },
  code: { fontSize: fontSize.md, fontWeight: '600', fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), letterSpacing: 1 },
  sheetBody: { gap: space.sm, paddingBottom: space.sm, borderRadius: radius.md },
  sentRow: { gap: 2, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm },
  waitRow: { gap: space.md, paddingVertical: space.xs },
  place: { width: 22, fontSize: fontSize.md, fontWeight: '700', textAlign: 'center' },
});
