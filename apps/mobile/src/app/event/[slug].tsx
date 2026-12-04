import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatEventWhen, formatPaise } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { CommentsSheet } from '@/components/comments/comments-sheet';
import { openClub } from '@/components/feed';
import { Icon, ICONS } from '@/components/icon';
import { VerifiedTick } from '@/components/social';
import { Button, EmptyState, goBack, IconAction, T } from '@/components/ui';
import { SpotOpenedNote, WaitlistBox } from '@/components/waitlist';
import { recordEventView, track } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { commentsLabel, type CommentTarget } from '@/lib/comments';
import { useEventEngagement } from '@/lib/event-engagement';
import { spotsLabel, upcomingDates, useEventDetail, type EventDate, type EventDetail } from '@/lib/event-detail';
import { categoryLook } from '@/lib/explore';
import { shareEvent, useSavedEventIds, useSocial } from '@/lib/social';
import { isFull, spotOffered, useWaitlistStatuses, waitingLabel, type WaitlistStatus } from '@/lib/waitlist';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** One event: poster, like / comment / share, dates and tickets, venue, save, and Book / RSVP. */
export default function EventScreen() {
  const t = useNiklTheme();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { status, event, loadedAt, retry } = useEventDetail(slug);
  const saves = useSavedEventIds();
  const social = useSocial();
  const saved = event ? social.isSaved(event.id, saves.data?.has(event.id) ?? false, saves.fetchedAt) : false;

  // One view each time this screen opens (the database counts one per phone per day for the club).
  const eventId = event?.id ?? null;
  useEffect(() => {
    if (!eventId) return;
    recordEventView(eventId);
    track('event_viewed', { event_id: eventId });
  }, [eventId]);

  let body;
  if (status === 'ready' && event && loadedAt) {
    body = <EventBody event={event} now={loadedAt} />;
  } else if (status === 'loading') {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={t.muted} accessibilityLabel="Loading event" />
      </View>
    );
  } else {
    const message =
      status === 'offline'
        ? { emoji: '🔌', title: 'Not connected yet', body: 'This copy of the app isn’t linked to Nikl’s server yet.' }
        : status === 'error'
          ? { emoji: '📡', title: 'Couldn’t load this event', body: 'Check your internet connection and try again.' }
          : { emoji: '🔍', title: 'We couldn’t find this event', body: 'It may have finished, or the club took it down.' };
    body = (
      <View style={styles.pad}>
        <EmptyState
          {...message}
          action={status === 'error' ? { label: 'Try again', onPress: retry } : { label: 'Browse events', onPress: () => router.navigate('/explore') }}
        />
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <View style={styles.topBar}>
        <IconAction icon={ICONS.back} size={26} label="Go back" onPress={() => goBack('/')} />
        {event && (
          <IconAction
            icon={saved ? ICONS.saved : ICONS.save}
            label="Save event"
            on={saved}
            onPress={() => social.setSave(event.id, !saved)}
          />
        )}
      </View>
      {body}
    </SafeAreaView>
  );
}

function EventBody({ event, now }: { event: EventDetail; now: Date }) {
  const t = useNiklTheme();
  const { loading: authLoading, session } = useAuth();
  const look = categoryLook(event.category);
  const dates = upcomingDates(event, now);
  const venue = event.venues;
  const club = event.clubs;
  const hasPin = venue?.lat != null && venue?.lng != null;
  // Events are posts too (P51).
  const engagement = useEventEngagement([event.id]);
  const counts = engagement.view(event.id);
  // A comment notice opens the event with its comments showing ("?comments=1").
  const { comments: openWithComments } = useLocalSearchParams<{ comments?: string }>();
  const [commentsOn, setCommentsOn] = useState<CommentTarget | null>(openWithComments === '1' ? { kind: 'event', id: event.id } : null);
  const openComments = () => setCommentsOn({ kind: 'event', id: event.id });
  const share = () => {
    const prices = dates.flatMap((d) => d.ticket_tiers.map((tier) => tier.price_paise));
    const lowest = prices.length > 0 ? Math.min(...prices) : null;
    shareEvent(event.title, event.slug, event.id, {
      when: dates[0] ? formatEventWhen(dates[0].starts_at) + (dates.length > 1 ? ` (+${dates.length - 1} more)` : '') : null,
      place: [venue?.name, venue?.area].filter(Boolean).join(', ') || null,
      price: lowest === null || lowest === 0 ? 'Free' : prices.some((p) => p !== lowest) ? `From ${formatPaise(lowest)}` : formatPaise(lowest),
      club: club?.name ?? null,
    });
  };

  // "Your plans": share this event as a 24-hour story (needs a login, and an upcoming date).
  const shareToPlans = () => {
    if (authLoading) return;
    if (!session) router.push('/login');
    else router.push({ pathname: '/create/plan', params: { event: event.id } });
  };

  // Free events with free ticket types take an RSVP (a free booking); events without ticket types need nothing.
  const noTickets = dates.length > 0 && dates.every((d) => d.ticket_tiers.length === 0);
  const allFree = dates.every((d) => d.ticket_tiers.every((tier) => tier.price_paise === 0));
  const book = (dateId?: string) => {
    if (authLoading) return;
    if (!session) router.push('/login');
    else router.push({ pathname: '/book/[slug]', params: dateId ? { slug: event.slug, date: dateId } : { slug: event.slug } });
  };

  // Full dates get a waitlist instead of Book. With one date it's right here; with several, the
  // Book screen picks the date.
  const waitlist = useWaitlistStatuses(dates.filter((d) => d.ticket_tiers.length > 0).map((d) => d.id));
  const statuses = waitlist.data ?? {};
  const only = dates.length === 1 ? dates[0] : null;
  const onlyStatus = only ? statuses[only.id] : undefined;
  const allFull = dates.length > 0 && dates.every((d) => isFull(d, statuses[d.id], now));
  const offered = dates.find((d) => spotOffered(statuses[d.id]));

  const openMaps = () => {
    if (!venue || venue.lat == null || venue.lng == null) return;
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${venue.lat},${venue.lng}`).catch(() =>
      Alert.alert('Couldn’t open Maps', 'Try searching for the venue in your maps app.'),
    );
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.content}>
        <PosterTile
          posterUrl={event.poster_url}
          category={event.category}
          contentFit="contain"
          emojiSize={64}
          label={event.poster_url ? `Poster for ${event.title}` : undefined}
          style={[styles.poster, { aspectRatio: event.poster_url ? 4 / 5 : 16 / 9 }]}
        />

        <View style={{ gap: space.sm }}>
          <View style={[styles.tag, { backgroundColor: t.tints[look.tint] }]} accessible accessibilityLabel={look.name}>
            <Text style={[styles.tagText, { color: t.onTint }]}>
              {look.emoji} {look.name}
            </Text>
          </View>
          <T variant="title" accessibilityRole="header">
            {event.title}
          </T>
          {club && (
            <Pressable
              onPress={() => openClub(club.handle)}
              accessibilityRole="button"
              accessibilityLabel={`By ${club.name}${club.verified ? ', verified' : ''}`}
              accessibilityHint="Opens the club’s profile"
              style={({ pressed }) => [styles.clubRow, { opacity: pressed ? 0.7 : 1 }]}>
              <T variant="muted">
                by <Text style={{ color: t.ink, fontWeight: '600' }}>{club.name}</Text>
              </T>
              {club.verified && <VerifiedTick size={18} />}
              <Icon name={ICONS.chevron} size={18} color={t.muted} />
            </Pressable>
          )}
        </View>

        <View style={styles.actions}>
          <IconAction
            icon={counts.liked ? ICONS.liked : ICONS.like}
            size={26}
            color={counts.liked ? t.like : t.ink}
            label="Like"
            on={counts.liked}
            onPress={counts.toggleLike}
          />
          <IconAction icon={ICONS.comment} size={25} label="Comments" onPress={openComments} />
          <IconAction icon={ICONS.share} size={25} label="Share" onPress={share} />
        </View>
        {(counts.likes > 0 || counts.comments > 0) && (
          <View style={styles.countsRow}>
            {counts.likes > 0 && (
              <T style={styles.countText}>
                {counts.likes.toLocaleString('en-IN')} {counts.likes === 1 ? 'like' : 'likes'}
              </T>
            )}
            {counts.comments > 0 && (
              <Pressable onPress={openComments} accessibilityRole="button" hitSlop={8}>
                <T variant="muted">View {commentsLabel(counts.comments)}</T>
              </Pressable>
            )}
          </View>
        )}

        {event.description ? <T style={styles.description}>{event.description}</T> : null}

        <View style={styles.section}>
          <T variant="heading" accessibilityRole="header">
            {dates.length > 1 ? 'Upcoming dates' : 'When'}
          </T>
          {dates.length === 0 ? (
            <T variant="muted">No upcoming dates right now. Check back later.</T>
          ) : (
            dates.map((d) => <DateCard key={d.id} date={d} status={statuses[d.id]} full={isFull(d, statuses[d.id], now)} />)
          )}
        </View>

        <View style={styles.section}>
          <T variant="heading" accessibilityRole="header">
            Where
          </T>
          {venue ? (
            <View style={{ gap: 2 }}>
              <T style={{ fontWeight: '600' }}>{venue.name}</T>
              {venue.address ? <T variant="muted">{venue.address}</T> : null}
              {venue.area ? <T variant="muted">{venue.area}</T> : null}
            </View>
          ) : (
            <T variant="muted">The club will share the venue soon.</T>
          )}
          {hasPin && <Button label="Open in Maps" kind="secondary" onPress={openMaps} />}
        </View>

        {dates.length > 0 && <Button label="Share to your plans" kind="secondary" onPress={shareToPlans} />}
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={[styles.footer, { backgroundColor: t.app, borderTopColor: t.hair }]}>
        {dates.length === 0 ? (
          <Button label="No upcoming dates" onPress={() => {}} disabled />
        ) : noTickets ? (
          <T variant="muted" style={styles.footerNote}>
            Free entry. No booking needed, just turn up.
          </T>
        ) : only && onlyStatus && allFull ? (
          <WaitlistBox occurrenceId={only.id} eventId={event.id} status={onlyStatus} onChanged={waitlist.refresh} />
        ) : allFull ? (
          <Button label="Join the waitlist" onPress={() => book()} />
        ) : (
          <View style={styles.footerStack}>
            {offered && <SpotOpenedNote />}
            <Button label={allFree ? 'RSVP' : 'Book'} onPress={() => book(offered?.id)} />
          </View>
        )}
      </SafeAreaView>
      <CommentsSheet target={commentsOn} onClose={() => setCommentsOn(null)} onCount={engagement.setCommentCount} />
    </>
  );
}

/** Your place on a date's waitlist, how many are waiting, or that a spot opened up for you. */
function waitlistLine(status: WaitlistStatus | undefined, full: boolean): string | null {
  if (!status) return null;
  if (spotOffered(status)) return 'A spot opened up. Book it now';
  if (!full) return null;
  if (status.my_position !== null) return `You’re #${status.my_position} on the waitlist`;
  return waitingLabel(status.waiting);
}

function DateCard({ date, status, full }: { date: EventDate; status: WaitlistStatus | undefined; full: boolean }) {
  const t = useNiklTheme();
  const spots = full ? 'Full' : spotsLabel(date.capacity, date.seats_taken);
  const line = waitlistLine(status, full);
  return (
    <View style={[styles.dateCard, { borderColor: t.hair, backgroundColor: t.surface }]}>
      <View style={styles.dateHead}>
        <T style={{ fontWeight: '700', flex: 1 }}>{formatEventWhen(date.starts_at)}</T>
        {spots && <T variant="small" style={{ color: spots === 'Full' ? t.warn : t.muted, fontWeight: '600' }}>{spots}</T>}
      </View>
      {line && (
        <T variant="small" style={{ color: t.ink, fontWeight: '600' }}>
          {line}
        </T>
      )}
      {date.ticket_tiers.length === 0 ? (
        <T variant="muted">Free entry</T>
      ) : (
        date.ticket_tiers.map((tier) => {
          const soldOut = tier.quantity !== null && tier.sold >= tier.quantity;
          return (
            <View key={`${tier.position}-${tier.name}`} style={styles.tierRow}>
              <T variant="muted" style={{ flex: 1 }}>
                {tier.name}
              </T>
              <T style={{ fontWeight: '600', color: soldOut ? t.muted : t.ink }}>{soldOut ? 'Sold out' : formatPaise(tier.price_paise)}</T>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { paddingHorizontal: space.sm, paddingVertical: space.xs, flexDirection: 'row', justifyContent: 'space-between' },
  content: { padding: space.lg, paddingTop: space.xs, gap: space.xl },
  poster: { width: '100%', borderRadius: radius.lg },
  tag: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs + 2 },
  tagText: { fontSize: fontSize.sm, fontWeight: '600' },
  clubRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget, alignSelf: 'flex-start' },
  description: { lineHeight: 22 },
  section: { gap: space.md },
  actions: { flexDirection: 'row', alignItems: 'center', marginLeft: -space.sm, marginVertical: -space.sm },
  countsRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  countText: { fontWeight: '700' },
  dateCard: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  dateHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  footerNote: { textAlign: 'center', paddingVertical: space.sm },
  footerStack: { gap: space.sm },
  pad: { padding: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
});
