import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatEventWhen, formatPaise } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { Pill, SectionTitle, TextButton, formStyles } from '@/components/event-form/form-bits';
import { PinField } from '@/components/event-form/pin-field';
import { PromoSection } from '@/components/event-form/promo-section';
import { Button, EmptyState, goBack, T, TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  addDateHref,
  dateHref,
  editEventHref,
  manageEventHref,
  eventStatusLabel,
  fetchEventExtras,
  isPast,
  publicEventHref,
  type Pin,
} from '@/lib/event-form';
import { showFlash } from '@/lib/flash';
import { useFocusData } from '@/lib/focus-data';
import {
  deleteDraft,
  duplicateEvent,
  fetchEvent,
  fetchEventStats,
  fetchPromos,
  OrganizerError,
  setDateStatus,
  setEventPin,
  setEventStatus,
  type ClubEventDate,
  type Promo,
} from '@/lib/organizer';
import { shareEvent } from '@/lib/social';
import { supabase } from '@/lib/supabase';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';
import { showDialog } from '@/lib/dialog';

const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';
const problemText = (e: unknown) => (e instanceof OrganizerError ? e.message : OFFLINE);

async function loadManage(eventId: string) {
  const event = await fetchEvent(eventId);
  if (!event) return null;
  const [extras, stats, promos] = await Promise.all([
    fetchEventExtras(eventId),
    // Like the website: no numbers for a draft (nobody can see it yet).
    event.status !== 'draft' ? fetchEventStats(eventId).catch(() => null) : Promise.resolve(null),
    fetchPromos(event.club_id, eventId).catch((): Promo[] => []),
  ]);
  return { event, extras, stats, promos };
}

type Loaded = NonNullable<Awaited<ReturnType<typeof loadManage>>>;

/** Manage one event: status, numbers, actions, map pin, dates and promo codes. Mirrors the website's page. */
export default function ManageEventScreen() {
  const t = useNiklTheme();
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const { loading: authLoading, session } = useAuth();
  const id = typeof eventId === 'string' ? eventId : '';
  const load = useCallback(() => loadManage(id), [id]);
  const data = useFocusData(supabase && session && id ? `org-event:${id}:${session.user.id}` : null, load);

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
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading the event" style={{ marginTop: space.xxl }} />;
  } else if (data.failed && !data.data) {
    body = (
      <EmptyState emoji="📡" title="Couldn’t load this event" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: data.refresh }} />
    );
  } else if (!data.data) {
    body = <EmptyState emoji="🔍" title="Event not found" body="It may have been deleted, or it belongs to a club you don’t organize." />;
  } else {
    body = <Manage loaded={data.data} refresh={data.refresh} />;
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <TopBar title="Manage event" onBack={() => goBack('/')} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={data.data ? <RefreshControl refreshing={data.refreshing} onRefresh={data.refresh} tintColor={t.muted} /> : undefined}>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

function Manage({ loaded, refresh }: { loaded: Loaded; refresh: () => Promise<void> }) {
  const t = useNiklTheme();
  const { event, extras, stats, promos } = loaded;
  const [busy, setBusy] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);

  const clubLive = extras.review === 'approved';
  const status = eventStatusLabel(event.status, clubLive);
  const dates = [...event.event_occurrences].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const bookedDates = dates.filter((o) => o.status === 'scheduled' && !isPast(o.starts_at) && o.seats_taken > 0).length;
  const place = [event.venues?.name, event.venues?.area].filter(Boolean).join(', ');

  /** Runs one change, says how it went and reloads the screen. */
  async function run(key: string, change: () => Promise<void>, done: string, after?: () => void) {
    if (busy) return;
    setBusy(key);
    try {
      await change();
    } catch (e) {
      setBusy(null);
      showDialog('That didn’t work', problemText(e));
      return;
    }
    setBusy(null);
    showFlash(done);
    if (after) after();
    else void refresh();
  }

  const publish = () =>
    run(
      'publish',
      () => setEventStatus(event.id, 'published'),
      clubLive ? 'Your event is live.' : 'Event published. It goes live as soon as your club page is approved.',
    );

  const restore = () =>
    showDialog('Bring this event back?', 'Its upcoming dates are back on and people can book again. Earlier bookings stay refunded.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Restore event', onPress: () => void run('restore', () => setEventStatus(event.id, 'published'), 'Event restored.') },
    ]);

  const toDraft = () =>
    showDialog(
      'Move back to draft?',
      bookedDates > 0
        ? 'It disappears from Explore and its page until you publish it again. People who booked keep their tickets.'
        : 'It disappears from Explore and its page until you publish it again.',
      [
        { text: 'Keep it live', style: 'cancel' },
        { text: 'Move to draft', onPress: () => void run('draft', () => setEventStatus(event.id, 'draft'), 'Moved back to draft.') },
      ],
    );

  const cancelEvent = () =>
    showDialog(
      'Cancel this event?',
      bookedDates > 0
        ? 'Everyone who booked an upcoming date gets a full refund and a message. Their bookings can’t be brought back.'
        : 'Its upcoming dates are cancelled.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Cancel event',
          style: 'destructive',
          onPress: () =>
            void run('cancel', () => setEventStatus(event.id, 'cancelled'), bookedDates > 0 ? 'Event cancelled. Everyone booked is refunded.' : 'Event cancelled.'),
        },
      ],
    );

  const removeDraft = () =>
    showDialog('Delete this draft?', 'It’s gone for good. This can’t be undone.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Delete draft',
        style: 'destructive',
        onPress: () => void run('delete', () => deleteDraft(event.id), 'Draft deleted.', () => goBack('/')),
      },
    ]);

  const cancelDate = (o: ClubEventDate) => {
    const when = formatEventWhen(o.starts_at);
    showDialog(
      `Cancel ${when}?`,
      o.seats_taken > 0
        ? `All ${o.seats_taken} people who booked get a full refund and a message. Their bookings can’t be brought back.`
        : 'Nobody has booked this date yet.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Cancel this date',
          style: 'destructive',
          onPress: () => void run(`date:${o.id}`, () => setDateStatus(o.id, 'cancelled'), o.seats_taken > 0 ? 'Date cancelled. Everyone booked is refunded.' : 'Date cancelled.'),
        },
      ],
    );
  };

  const restoreDate = (o: ClubEventDate) =>
    showDialog(`Bring back ${formatEventWhen(o.starts_at)}?`, 'People can book it again. Earlier bookings stay refunded.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Restore', onPress: () => void run(`date:${o.id}`, () => setDateStatus(o.id, 'scheduled'), 'Date restored.') },
    ]);

  const duplicate = () =>
    showDialog('Make a copy of this event?', 'A draft with the same details and tickets, on one date a week after the latest. Check it, then publish.', [
      { text: 'Not now', style: 'cancel' },
      {
        text: 'Make a copy',
        onPress: async () => {
          if (busy) return;
          setBusy('copy');
          try {
            const copyId = await duplicateEvent(event.id);
            setBusy(null);
            showFlash('Copy saved as a draft.');
            router.replace(manageEventHref(copyId));
          } catch (e) {
            setBusy(null);
            showDialog('That didn’t work', problemText(e));
          }
        },
      },
    ]);

  async function savePin(pin: Pin | null) {
    setPinBusy(true);
    try {
      await setEventPin(event.id, pin);
      showFlash(pin ? 'Pin saved. It shows on the map now.' : 'Pin removed.');
      void refresh();
    } catch (e) {
      showDialog('The pin didn’t save', problemText(e));
    } finally {
      setPinBusy(false);
    }
  }

  return (
    <>
      <View style={styles.head}>
        <PosterTile posterUrl={event.poster_url} category={event.category} emojiSize={30} style={[styles.poster, { borderColor: t.line }]} label={event.poster_url ? `Poster for ${event.title}` : undefined} />
        <View style={styles.headText}>
          <Text style={[styles.title, { color: t.ink }]} accessibilityRole="header">
            {event.title}
          </Text>
          <T variant="muted">{[extras.clubName, place].filter(Boolean).join(' · ')}</T>
          <Pill tone={status.tone}>{status.label}</Pill>
        </View>
      </View>

      <View style={styles.actions}>
        {event.status === 'draft' && <Button label="Publish" onPress={publish} busy={busy === 'publish'} disabled={busy !== null} />}
        {event.status === 'cancelled' && <Button label="Restore event" onPress={restore} busy={busy === 'restore'} disabled={busy !== null} />}
        <View style={styles.pair}>
          <View style={styles.grow}>
            <Button label="Edit" kind="secondary" onPress={() => router.push(editEventHref(event.id))} disabled={busy !== null} />
          </View>
          {event.status === 'published' && (
            <View style={styles.grow}>
              <Button label="Share" kind="secondary" onPress={() => shareEvent(event.title, event.slug, event.id, { posterUrl: event.poster_url, category: event.category })} />
            </View>
          )}
        </View>
        {event.status === 'published' && clubLive && (
          <Button label="See public page" kind="secondary" onPress={() => router.push(publicEventHref(event.slug))} />
        )}
        {event.status === 'published' && <TextButton label="Move back to draft" onPress={toDraft} disabled={busy !== null} />}
        {event.status !== 'draft' && event.status !== 'cancelled' && (
          <TextButton label="Cancel event" danger onPress={cancelEvent} disabled={busy !== null} />
        )}
        <TextButton label={busy === 'copy' ? 'Copying…' : 'Duplicate event'} onPress={duplicate} disabled={busy !== null} />
        {event.status === 'draft' && <TextButton label="Delete draft" danger onPress={removeDraft} disabled={busy !== null} />}
        <T variant="small">
          {event.status === 'draft' || !clubLive
            ? 'People can see and share it once it’s live. '
            : ''}
          Cancelling refunds everyone who booked an upcoming date in full (booking fee included) and tells them.
        </T>
      </View>

      {stats && (
        <View style={styles.section}>
          <SectionTitle>How it’s doing</SectionTitle>
          <View style={styles.stats}>
            <Stat label="Views" value={stats.views} />
            <Stat label="Last 7 days" value={stats.views_7d} />
            <Stat label="Saves" value={stats.saves} />
            <Stat label="Bookings" value={stats.bookings} />
            <Stat label="Checked in" value={`${stats.checked_in} of ${stats.tickets}`} />
          </View>
          <T variant="small">
            Views count each phone or browser once a day ({stats.app_views} in the app, {stats.web_views} on the website).
            {stats.views > 0 && stats.bookings <= stats.views ? ` ${Math.round((stats.bookings / stats.views) * 100)}% of views became bookings.` : ''}
          </T>
        </View>
      )}

      {event.venues?.name ? (
        <View style={styles.section}>
          <SectionTitle note={`Events with a pin show on the Explore map. Tap where ${event.venues.name} is.`}>Map pin</SectionTitle>
          <PinField
            value={extras.pin}
            area={event.venues.area}
            venueName={event.venues.name}
            onChange={savePin}
            busy={pinBusy}
            laterNote="Open this event in Nikl’s test build to add or move its map pin (Expo Go has no map)."
          />
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionTitle note="Each date has its own tickets and guest list. Open a date to change its time, spots or prices, or to message its guests.">
          {`Dates (${dates.length})`}
        </SectionTitle>
        {event.status !== 'cancelled' && (
          <Button label="Add a date" kind="secondary" onPress={() => router.push(addDateHref(event.id))} disabled={busy !== null} />
        )}
        {dates.map((o) => (
          <DateRow
            key={o.id}
            date={o}
            open={event.status !== 'draft'}
            busy={busy === `date:${o.id}`}
            disabled={busy !== null}
            onCancel={() => cancelDate(o)}
            onRestore={() => restoreDate(o)}
          />
        ))}
      </View>

      <PromoSection clubId={event.club_id} eventId={event.id} promos={promos} onChanged={() => void refresh()} />
    </>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  const t = useNiklTheme();
  const shown = typeof value === 'number' ? value.toLocaleString('en-IN') : value;
  return (
    <View style={[styles.stat, { backgroundColor: t.surface2 }]} accessible accessibilityLabel={`${label}: ${shown}`}>
      <Text style={[styles.statValue, { color: t.ink }]}>{shown}</Text>
      <Text style={[styles.statLabel, { color: t.muted }]}>{label}</Text>
    </View>
  );
}

function DateRow({
  date: o,
  open,
  busy,
  disabled,
  onCancel,
  onRestore,
}: {
  date: ClubEventDate;
  /** Drafts have no guests yet, so their dates don't open. */
  open: boolean;
  busy: boolean;
  disabled: boolean;
  onCancel: () => void;
  onRestore: () => void;
}) {
  const t = useNiklTheme();
  const past = isPast(o.starts_at);
  const cancelled = o.status === 'cancelled';
  const when = formatEventWhen(o.starts_at);
  const going = `${o.seats_taken} going${o.capacity ? ` of ${o.capacity}` : ''}`;
  const tiers = o.ticket_tiers.map((x) => `${x.name} ${formatPaise(x.price_paise)}${x.quantity ? ` (${x.sold}/${x.quantity})` : ''}`).join(' · ');
  const state = cancelled ? 'Cancelled' : past ? 'Past' : null;

  const main = (
    <>
      <Text style={[styles.when, { color: cancelled ? t.muted : t.ink }, cancelled && styles.struck]}>{when}</Text>
      <Text style={[formStyles.hint, { color: t.muted }]}>{[going, tiers].filter(Boolean).join(' · ')}</Text>
      {open && <Text style={[styles.link, { color: t.accent }]}>Guest list and check-in ›</Text>}
    </>
  );

  return (
    <View style={[formStyles.card, { borderColor: t.line }]}>
      {open ? (
        <Pressable
          onPress={() => router.push(dateHref(o.id))}
          accessibilityRole="button"
          accessibilityLabel={`${when}. ${going}.${state ? ` ${state}.` : ''}`}
          accessibilityHint="Opens the guest list"
          style={({ pressed }) => [styles.dateMain, { opacity: pressed ? 0.7 : 1 }]}>
          {main}
        </Pressable>
      ) : (
        <View style={styles.dateMain}>{main}</View>
      )}
      <View style={formStyles.row}>
        {state && <Pill tone={cancelled ? 'bad' : 'muted'}>{state}</Pill>}
        <View style={formStyles.grow} />
        {busy ? (
          <ActivityIndicator color={t.muted} />
        ) : cancelled ? (
          !past && <TextButton label="Restore" a11y={`Restore ${when}`} onPress={onRestore} disabled={disabled} />
        ) : (
          !past && <TextButton label="Cancel this date" a11y={`Cancel ${when}`} danger onPress={onCancel} disabled={disabled} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, paddingTop: space.xs, gap: space.xl, paddingBottom: space.xxl },
  head: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  poster: { width: 96, aspectRatio: 4 / 5, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  headText: { flex: 1, gap: space.xs },
  title: { fontSize: fontSize.xl, fontWeight: '700', letterSpacing: -0.3 },
  actions: { gap: space.sm },
  pair: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
  section: { gap: space.md },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { flexGrow: 1, flexBasis: '30%', minWidth: 96, borderRadius: radius.md, padding: space.md, gap: 2 },
  statValue: { fontSize: fontSize.xl, fontWeight: '700' },
  statLabel: { fontSize: fontSize.sm },
  dateMain: { gap: 2, minHeight: touchTarget, justifyContent: 'center' },
  when: { fontSize: fontSize.md + 1, fontWeight: '700' },
  struck: { textDecorationLine: 'line-through' },
  link: { fontSize: fontSize.md, fontWeight: '600', marginTop: space.xs },
});
