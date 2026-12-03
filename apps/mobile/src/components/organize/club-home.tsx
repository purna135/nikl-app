import { useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { formatEventWhen } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { Notice, openOrganize, organizeStyles, Pill } from '@/components/organize/frame';
import { ClubAvatar } from '@/components/social';
import { Button, EmptyState, Screen, T } from '@/components/ui';
import { clubReviewNote, eventStatus, groupClubEvents, useClubHome, type ClubEventRow } from '@/lib/club-home';
import type { MyClub } from '@/lib/organizer';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** How many past events show before "Show all". */
const PAST_SHOWN = 5;

const count = (n: number) => n.toLocaleString('en-IN');

/**
 * The You tab while you're acting as one of your clubs (DECISIONS.md P47): the club's header,
 * its tools, and its events as Drafts / Upcoming / Past. `header` is the account switcher;
 * `footer` keeps Settings and Log out reachable.
 */
export function ClubHome({ club, header, footer, onRefreshClubs }: { club: MyClub; header: ReactNode; footer: ReactNode; onRefreshClubs: () => void }) {
  const t = useNiklTheme();
  const home = useClubHome(club.id);
  const [showAllPast, setShowAllPast] = useState(false);
  const live = club.review_status === 'approved';
  const review = clubReviewNote(club);
  const newEvent = () => openOrganize(`/organize/event/new?club=${club.id}`);

  const refresh = () => {
    void home.refresh();
    onRefreshClubs();
  };

  const followers = home.data?.followers;
  const meta = [`@${club.handle}`, followers != null ? `${count(followers)} ${followers === 1 ? 'follower' : 'followers'}` : null].filter(Boolean).join(' · ');

  let events;
  if (home.loading) {
    events = <ActivityIndicator color={t.muted} accessibilityLabel="Loading your club’s events" style={{ marginVertical: space.lg }} />;
  } else if (!home.data) {
    events = (
      <EmptyState emoji="📡" title="Couldn’t load your events" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: home.refresh }} />
    );
  } else if (home.data.events.length === 0) {
    events = (
      <EmptyState
        emoji="🎪"
        title="Create your first event"
        body="Add the poster, date, place and tickets in a couple of minutes."
        action={{ label: 'New event', onPress: newEvent }}
      />
    );
  } else {
    const groups = groupClubEvents(home.data.events);
    const past = showAllPast ? groups.past : groups.past.slice(0, PAST_SHOWN);
    events = (
      <>
        {home.failed && (
          <Text style={[organizeStyles.hint, { color: t.warn }]} accessibilityLiveRegion="polite">
            Couldn’t refresh. Showing your last list.
          </Text>
        )}
        <EventGroup title="Drafts" rows={groups.drafts} live={live} />
        <EventGroup title="Upcoming" rows={groups.upcoming} live={live} />
        <EventGroup title="Past" rows={past} live={live} />
        {!showAllPast && groups.past.length > PAST_SHOWN && (
          <Button label={`Show all ${groups.past.length} past events`} kind="secondary" onPress={() => setShowAllPast(true)} />
        )}
      </>
    );
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={home.refreshing} onRefresh={refresh} tintColor={t.muted} colors={[t.accent]} />}>
      {header}

      <View style={styles.head}>
        <ClubAvatar name={club.name} logoUrl={club.logo_url} category={club.category} size={76} />
        <View style={styles.headText}>
          <T variant="heading" numberOfLines={2}>
            {club.name}
          </T>
          <T variant="muted">{meta}</T>
        </View>
      </View>
      {review && <Notice tone={club.review_status === 'pending' ? 'warn' : 'bad'} title={review.label}>{review.body}</Notice>}

      <Button label="New event" onPress={newEvent} />
      <View style={styles.tiles}>
        <Tile emoji="📸" label="Post" hint="Write a post as your club" onPress={() => router.push('/create/post')} />
        <Tile emoji="✨" label="Story" hint="Share a 24-hour story as your club" onPress={() => router.push('/create/plan')} />
        <Tile emoji="🎟️" label="Door check-in" hint="Scan tickets at the door" onPress={() => router.push('/checkin')} />
        <Tile emoji="💰" label="Money" hint="Sales, refunds and payouts" onPress={() => openOrganize(`/organize/${club.id}/money`)} />
        <Tile emoji="👥" label="Organizers" hint="Who runs this club with you" onPress={() => openOrganize(`/organize/${club.id}/organizers`)} />
        <Tile
          emoji="👀"
          label="Public page"
          hint="See your club page as others see it"
          onPress={() => router.push({ pathname: '/club/[handle]', params: { handle: club.handle } })}
        />
      </View>

      <View style={styles.events}>
        <T variant="heading" accessibilityRole="header">
          Events
        </T>
        {events}
      </View>

      {footer}
    </Screen>
  );
}

function Tile({ emoji, label, hint, onPress }: { emoji: string; label: string; hint: string; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={({ pressed }) => [styles.tile, { backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 }]}>
      <Text style={styles.tileEmoji} accessibilityElementsHidden importantForAccessibility="no">
        {emoji}
      </Text>
      <Text style={[styles.tileLabel, { color: t.ink }]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

function EventGroup({ title, rows, live }: { title: string; rows: ClubEventRow[]; live: boolean }) {
  const t = useNiklTheme();
  if (rows.length === 0) return null;
  return (
    <View style={organizeStyles.section}>
      <Text style={[styles.groupTitle, { color: t.muted }]} accessibilityRole="header">
        {title} · {rows.length}
      </Text>
      {rows.map((row) => (
        <EventRow key={row.event.id} row={row} live={live} />
      ))}
    </View>
  );
}

function EventRow({ row, live }: { row: ClubEventRow; live: boolean }) {
  const t = useNiklTheme();
  const { event, date } = row;
  const status = eventStatus(event.status, live);
  const paid = (date?.ticket_tiers ?? []).some((tier) => tier.price_paise > 0);
  const when = date ? formatEventWhen(date.starts_at) : 'No dates yet';
  const more = row.moreDates > 0 ? ` · +${row.moreDates} more ${row.moreDates === 1 ? 'date' : 'dates'}` : '';
  const word = paid ? 'sold' : 'going';
  const taken = event.status === 'draft' ? null : row.capacity ? `${row.taken}/${row.capacity} ${word}` : `${row.taken} ${word}`;
  const spoken = [event.title, when, row.moreDates > 0 ? `${row.moreDates} more dates` : null, status.label, taken].filter(Boolean).join(', ');

  return (
    <Pressable
      onPress={() => openOrganize(`/organize/event/${event.id}`)}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint="Opens the event to manage it"
      style={({ pressed }) => [organizeStyles.row, styles.eventRow, { backgroundColor: pressed ? t.surface2 : 'transparent' }]}>
      <PosterTile posterUrl={event.poster_url} category={event.category} emojiSize={22} recyclingKey={event.id} style={styles.thumb} />
      <View style={organizeStyles.rowMain}>
        <Text style={[organizeStyles.rowTitle, { color: t.ink }]} numberOfLines={2}>
          {event.title}
        </Text>
        <Text style={[organizeStyles.rowSub, { color: t.muted }]} numberOfLines={2}>
          {when}
          {more}
        </Text>
      </View>
      <View style={organizeStyles.rowSide}>
        <Pill tone={status.tone}>{status.label}</Pill>
        {taken ? <Text style={[organizeStyles.rowSub, { color: t.muted }]}>{taken}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  headText: { flex: 1, minWidth: 0, gap: 2 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexBasis: '31%',
    flexGrow: 1,
    minHeight: touchTarget + 36,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  tileEmoji: { fontSize: 24 },
  tileLabel: { fontSize: fontSize.sm + 0.5, fontWeight: '600', textAlign: 'center' },
  events: { gap: space.md },
  groupTitle: { fontSize: fontSize.sm, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  eventRow: { borderRadius: radius.md, marginHorizontal: -space.xs, paddingHorizontal: space.xs },
  thumb: { width: 56, height: 56, borderRadius: radius.sm },
});
