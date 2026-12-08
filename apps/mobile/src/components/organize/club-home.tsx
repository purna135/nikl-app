import { useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatCount, formatEventWhen } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { Notice, openOrganize, organizeStyles, Pill } from '@/components/organize/frame';
import { ClubAvatar } from '@/components/social';
import { Stat } from '@/components/people';
import { Button, EmptyState, SectionLabel, Skeleton, T } from '@/components/ui';
import { clubReviewNote, eventStatus, groupClubEvents, useClubHome, type ClubEventRow } from '@/lib/club-home';
import type { MyClub } from '@/lib/organizer';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** How many past events show before "Show all". */
const PAST_SHOWN = 5;


/**
 * The You tab while you're acting as one of your clubs (DECISIONS.md P47): the club's header,
 * its tools, and its events as Drafts / Upcoming / Past. `header` is the account switcher and
 * the Settings gear, the same as on your own profile.
 */
export function ClubHome({ club, header, onRefreshClubs }: { club: MyClub; header: ReactNode; onRefreshClubs: () => void }) {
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
  const groups = home.data ? groupClubEvents(home.data.events) : null;

  let events;
  if (home.loading) {
    events = (
      <View style={styles.skeleton} accessible accessibilityLabel="Loading your club’s events">
        {[0, 1, 2].map((i) => (
          <View key={i} style={styles.skeletonRow}>
            <Skeleton width={56} height={56} />
            <View style={styles.skeletonText}>
              <Skeleton width="70%" height={15} />
              <Skeleton width="45%" height={12} />
            </View>
          </View>
        ))}
      </View>
    );
  } else if (!home.data) {
    events = (
      <EmptyState emoji="📡" title="Couldn’t load your events" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: home.refresh }} />
    );
  } else if (!groups || home.data.events.length === 0) {
    events = (
      <EmptyState
        emoji="🎪"
        title="Create your first event"
        body="Add the poster, date, place and tickets in a couple of minutes."
        action={{ label: 'New event', onPress: newEvent }}
      />
    );
  } else {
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
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={home.refreshing} onRefresh={refresh} tintColor={t.muted} colors={[t.accent]} />}>
        {header}
        <View style={styles.body}>
          <View style={styles.head}>
            <ClubAvatar name={club.name} logoUrl={club.logo_url} category={club.category} size={84} />
            <View style={styles.side}>
              <View>
                <Text style={[styles.name, { color: t.ink }]} numberOfLines={1} accessibilityRole="header">
                  {club.name}
                </Text>
                <Text style={[styles.handle, { color: t.muted }]} numberOfLines={1}>{`@${club.handle}`}</Text>
              </View>
              <View style={styles.stats}>
              <Stat
                value={followers != null ? formatCount(followers) : '–'}
                label={followers === 1 ? 'follower' : 'followers'}
                hint="Opens the list of followers"
                onPress={() => router.push({ pathname: '/club/[handle]/followers', params: { handle: club.handle } })}
              />
              <Stat value={groups ? formatCount(groups.upcoming.length) : '–'} label="upcoming" />
              <Stat value={groups ? formatCount(groups.drafts.length) : '–'} label={groups?.drafts.length === 1 ? 'draft' : 'drafts'} />
              </View>
            </View>
          </View>
          {review && <Notice tone={club.review_status === 'pending' ? 'warn' : 'bad'} title={review.label}>{review.body}</Notice>}

          <Button label="New event" onPress={newEvent} />
          <View style={styles.tiles}>
            <Tile icon={ICONS.image} label="Post" hint="Write a post as your club" onPress={() => router.push('/create/post')} />
            <Tile icon={ICONS.addBox} label="Story" hint="Share a 24-hour story as your club" onPress={() => router.push('/create/plan')} />
            <Tile icon={ICONS.video} label="Moment" hint="Share a short video as your club" onPress={() => router.push('/create/moment')} />
            <Tile icon={ICONS.scan} label="Door check-in" hint="Scan tickets at the door" onPress={() => router.push('/checkin')} />
            <Tile icon="stats-chart-outline" label="Insights" hint="Followers, bookings and views over time" onPress={() => openOrganize(`/organize/${club.id}/insights`)} />
            <Tile icon={ICONS.money} label="Money" hint="Sales, refunds and payouts" onPress={() => openOrganize(`/organize/${club.id}/money`)} />
            <Tile icon={ICONS.people} label="Organizers" hint="Who runs this club with you" onPress={() => openOrganize(`/organize/${club.id}/organizers`)} />
            <Tile icon={ICONS.grid} label="Posts and stories" hint="See and delete your club's posts and stories" onPress={() => openOrganize(`/organize/${club.id}/content`)} />
            <Tile icon={ICONS.edit} label="Edit club" hint="Logo, name, category, area and bio" onPress={() => openOrganize(`/organize/${club.id}/edit`)} />
            <Tile
              icon="eye-outline"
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
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ icon, label, hint, onPress }: { icon: IconName; label: string; hint: string; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={({ pressed }) => [styles.tile, { backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 }]}>
      <Icon name={icon} size={24} />
      <Text style={[styles.tileLabel, { color: t.ink }]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

function EventGroup({ title, rows, live }: { title: string; rows: ClubEventRow[]; live: boolean }) {
  if (rows.length === 0) return null;
  return (
    <View style={organizeStyles.section}>
      <SectionLabel>{`${title} · ${rows.length}`}</SectionLabel>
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
  screen: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: space.xxl },
  body: { paddingHorizontal: space.lg, paddingTop: space.xs, gap: space.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  side: { flex: 1, minWidth: 0, gap: space.xs },
  stats: { flexDirection: 'row' },
  name: { fontSize: fontSize.lg + 2, fontWeight: '800', letterSpacing: -0.3 },
  handle: { fontSize: fontSize.sm + 0.5 },
  skeleton: { gap: space.md },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  skeletonText: { flex: 1, gap: space.xs },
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
  tileLabel: { fontSize: fontSize.sm + 0.5, fontWeight: '600', textAlign: 'center' },
  events: { gap: space.md },
  eventRow: { borderRadius: radius.md, marginHorizontal: -space.xs, paddingHorizontal: space.xs },
  thumb: { width: 56, height: 56, borderRadius: radius.sm },
});
