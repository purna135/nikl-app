import { useCallback, useState } from 'react';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatCount, formatEventTime, relativeDay } from '@nikl/utils';
import { bookLabel, EventCard, openBooking, PosterTile } from '@/components/event-card';
import { openEvent } from '@/components/feed';
import { openFollowList } from '@/components/follow-list';
import { ICONS } from '@/components/icon';
import { GRID_GAP, Interests, MomentGrid, ProfileAction, ProfileActions, ProfileTabs, Stat } from '@/components/people';
import { ContentMenu, useContentMenu } from '@/components/safety';
import { ClubAvatar, VerifiedTick } from '@/components/social';
import { EmptyState, IconAction, T, TopBar } from '@/components/ui';
import { setActingAs, useActingAs } from '@/lib/acting';
import { useAuth } from '@/lib/auth';
import { fetchClubMoments, firstPhotoPath, useClubProfile, type ClubData, type ClubPost, type ClubProfile } from '@/lib/club';
import { categoryLook, placeLabel, priceLabel, useExploreEvents, type ExploreEvent } from '@/lib/explore';
import { useFocusData } from '@/lib/focus-data';
import { adjustCount, postPhotoUrl, useSocial } from '@/lib/social';
import { fontSize, radius, space, useNiklTheme } from '@/theme';

/**
 * A club's page (founder, 4 Dec 2026; D20), laid out like a profile: the logo with the name and
 * counts beside it, the bio and category, Follow and Share (Manage club for its organizers), the
 * next event to book, then Events, Posts and Moments. ⋯ reports the club.
 */
export default function ClubScreen() {
  const t = useNiklTheme();
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const { connected, loading, refreshing, data, failed, fetchedAt, refresh } = useClubProfile(handle);
  const menu = useContentMenu();
  const club = data?.club ?? null;

  let body;
  if (!connected) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />
      </View>
    );
  } else if (loading || (refreshing && !data)) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={t.muted} accessibilityLabel="Loading club" />
      </View>
    );
  } else if (!data || fetchedAt === null) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="📡" title="Couldn’t load this club" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: refresh }} />
      </View>
    );
  } else if (!data.club) {
    body = (
      <View style={styles.pad}>
        <EmptyState
          emoji="🔍"
          title="We couldn’t find this club"
          body="It may have changed its name, or it isn’t on Nikl yet."
          action={{ label: 'Browse events', onPress: () => router.navigate('/explore') }}
        />
      </View>
    );
  } else {
    body = <ClubBody club={data.club} data={data} fetchedAt={fetchedAt} failed={failed} refreshing={refreshing} onRefresh={refresh} />;
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <TopBar
        title={club ? club.handle : (handle ?? '')}
        titleExtra={club?.verified ? <VerifiedTick /> : undefined}
        spokenTitle={club ? `${club.handle}${club.verified ? ', verified' : ''}` : undefined}
        right={
          club ? (
            <IconAction
              icon={ICONS.more}
              label="More options"
              hint="Report this club"
              onPress={() => menu.open({ type: 'club', id: club.id, mine: false, handle: club.handle, person: null })}
            />
          ) : undefined
        }
      />
      {body}
      <ContentMenu target={menu.target} onClose={menu.close} />
    </SafeAreaView>
  );
}

type Tab = 'events' | 'posts' | 'moments';
const TABS = [
  { key: 'events', label: 'Upcoming events', icon: 'calendar-outline', iconOn: 'calendar' },
  { key: 'posts', label: 'Posts', icon: 'grid-outline', iconOn: 'grid' },
  { key: 'moments', label: 'Moments', icon: 'play-circle-outline', iconOn: 'play-circle' },
] as const;

function ClubBody({
  club,
  data,
  fetchedAt,
  failed,
  refreshing,
  onRefresh,
}: {
  club: ClubProfile;
  data: ClubData;
  fetchedAt: number;
  failed: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const t = useNiklTheme();
  const social = useSocial();
  const explore = useExploreEvents();
  const { width } = useWindowDimensions();
  const { session } = useAuth();
  const { clubs: myClubs } = useActingAs();
  const [tab, setTab] = useState<Tab>('events');

  const following = social.isFollowing(club.id, data.following, fetchedAt);
  const followers = adjustCount(data.followers, data.following, following);
  const events = explore.rows.filter((e) => e.club_handle === club.handle);
  const next = events[0] ?? null;
  const look = categoryLook(club.category);
  const kind = club.kind ?? look.name;
  const rated = club.rating_count > 0 && club.rating_avg !== null;
  const mine = myClubs.some((c) => c.id === club.id);
  const live = club.review_status === 'approved';

  const refreshAll = () => {
    onRefresh();
    explore.refresh();
  };
  const manage = () => {
    if (!session) return;
    setActingAs(session.user.id, { kind: 'club', clubId: club.id });
    router.navigate('/profile');
  };
  const share = () =>
    Share.share({
      message: [`${club.name} on Nikl`, [kind, club.area].filter(Boolean).join(' · '), club.bio?.trim() || null].filter(Boolean).join('\n'),
    }).catch(() => {});

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} tintColor={t.muted} colors={[t.accent]} />}>
      <View style={styles.head}>
        <View style={styles.profRow}>
          <ClubAvatar name={club.name} logoUrl={club.logo_url} category={club.category} size={84} />
          <View style={styles.side}>
            <View>
              <View style={styles.nameRow}>
                <Text style={[styles.name, { color: t.ink }]} numberOfLines={1} accessibilityRole="header">
                  {club.name}
                </Text>
                {club.verified && <VerifiedTick size={15} />}
              </View>
              <Text style={[styles.handle, { color: t.muted }]} numberOfLines={1}>
                {[`@${club.handle}`, club.area].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <View style={styles.stats}>
              <Stat
                value={explore.loading ? '–' : formatCount(events.length)}
                label="upcoming"
                spoken={`${events.length} upcoming ${events.length === 1 ? 'event' : 'events'}`}
              />
              <Stat
                value={formatCount(followers)}
                label={followers === 1 ? 'follower' : 'followers'}
                spoken={`${followers} ${followers === 1 ? 'follower' : 'followers'}`}
                hint="Opens the list of followers"
                onPress={() => openFollowList('club', club.handle, 'followers')}
              />
              {rated ? (
                <Stat value={`${club.rating_avg?.toFixed(1)}★`} label="rating" spoken={`Rated ${club.rating_avg?.toFixed(1)} out of 5`} />
              ) : (
                <Stat value="New" label="on Nikl" />
              )}
            </View>
          </View>
        </View>

        {club.bio ? <T style={styles.bio}>{club.bio}</T> : null}
        <Interests ids={[club.category]} />

        {mine ? (
          <ProfileActions>
            <ProfileAction icon={ICONS.settings} label="Manage club" tone="ink" onPress={manage} spoken={`Manage ${club.name} as its organizer`} />
            <ProfileAction icon={ICONS.share} label="Share" onPress={share} />
          </ProfileActions>
        ) : live ? (
          <ProfileActions>
            <ProfileAction
              icon={following ? ICONS.check : 'person-add-outline'}
              label={following ? 'Following' : 'Follow'}
              tone={following ? 'quiet' : 'ink'}
              toggled={following}
              spoken={`Follow ${club.name}`}
              onPress={() => social.setFollow(club.id, !following)}
            />
            <ProfileAction icon={ICONS.share} label="Share" onPress={share} />
          </ProfileActions>
        ) : null}
        {!live && (
          // Only the club's own organizers see a club that isn't approved yet (DECISIONS.md P15).
          <T variant="small">Waiting for Nikl’s approval. People can follow the club once it’s live.</T>
        )}
        {failed && (
          <T variant="small" style={{ color: t.warn }} accessibilityLiveRegion="polite">
            Couldn’t refresh. Showing what we had.
          </T>
        )}

        {next && <NextUp event={next} />}
      </View>

      <ProfileTabs tabs={[...TABS]} value={tab} onChange={setTab} />

      {tab === 'posts' ? (
        <PostGrid posts={data.posts} />
      ) : tab === 'moments' ? (
        <ClubMoments handle={club.handle} width={width} />
      ) : (
        <View style={styles.events}>
          {explore.loading ? (
            <ActivityIndicator color={t.muted} accessibilityLabel="Loading events" style={styles.spinner} />
          ) : explore.error && explore.rows.length === 0 ? (
            <EmptyState emoji="📡" title="Couldn’t load events" body={explore.error} action={{ label: 'Try again', onPress: explore.refresh }} />
          ) : events.length === 0 ? (
            <T variant="muted" style={styles.none}>
              No upcoming events yet. Follow the club to see new ones on Home.
            </T>
          ) : (
            events.map((e) => <EventCard key={e.event_id} event={e} />)
          )}
        </View>
      )}
    </ScrollView>
  );
}

/** The club's next event, one tap from booking. */
function NextUp({ event: e }: { event: ExploreEvent }) {
  const t = useNiklTheme();
  const when = relativeDay(e.starts_at);
  const place = placeLabel(e.venue_name, e.area);
  const action = bookLabel(e);
  return (
    <View style={[styles.next, { backgroundColor: t.surface, borderColor: t.hair }]}>
      <Pressable
        onPress={() => openEvent(e.slug)}
        accessibilityRole="button"
        accessibilityLabel={`Next up, ${when}: ${e.title}, ${formatEventTime(e.starts_at)}${place ? `, ${place}` : ''}, ${priceLabel(e)}`}
        accessibilityHint="Opens the event"
        style={({ pressed }) => [styles.nextMain, { opacity: pressed ? 0.85 : 1 }]}>
        <PosterTile posterUrl={e.poster_url} category={e.category} emojiSize={24} recyclingKey={`next-${e.event_id}`} style={styles.nextPoster} />
        <View style={styles.nextText}>
          <Text style={[styles.nextLabel, { color: t.accent }]}>{`Next up · ${when}`}</Text>
          <Text style={[styles.nextTitle, { color: t.ink }]} numberOfLines={2}>
            {e.title}
          </Text>
          <Text style={[styles.small, { color: t.muted }]} numberOfLines={1}>
            {[formatEventTime(e.starts_at), place, priceLabel(e)].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={() => openBooking(e.slug)}
        accessibilityRole="button"
        accessibilityLabel={`${action}: ${e.title}`}
        style={({ pressed }) => [styles.book, { backgroundColor: t.accent, opacity: pressed ? 0.85 : 1 }]}>
        <Text style={[styles.bookText, { color: t.onAccent }]}>{action}</Text>
      </Pressable>
    </View>
  );
}

/** The club's Moments, three to a row; tap one to play it. */
function ClubMoments({ handle, width }: { handle: string; width: number }) {
  const t = useNiklTheme();
  const { session } = useAuth();
  const load = useCallback(() => fetchClubMoments(handle), [handle]);
  const moments = useFocusData(`club-moments:${session?.user.id ?? 'guest'}:${handle.toLowerCase()}`, load);
  if (moments.loading) return <ActivityIndicator color={t.muted} style={styles.spinner} accessibilityLabel="Loading Moments" />;
  if (!moments.data) {
    return (
      <View style={styles.pad}>
        <EmptyState emoji="📡" title="Couldn’t load Moments" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: moments.refresh }} />
      </View>
    );
  }
  if (moments.data.length === 0) {
    return (
      <T variant="muted" style={styles.none}>
        No Moments yet.
      </T>
    );
  }
  return (
    <View style={styles.gridTop}>
      <MomentGrid moments={moments.data} width={width} />
    </View>
  );
}

/** Three photos or posters per row, edge to edge. Posts about an event open it. */
function PostGrid({ posts }: { posts: ClubPost[] }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const size = Math.floor((width - GRID_GAP * 2) / 3);

  if (posts.length === 0) {
    return (
      <T variant="muted" style={styles.none}>
        No posts yet.
      </T>
    );
  }

  return (
    <View style={[styles.grid, styles.gridTop]}>
      {posts.map((post) => {
        const photo = postPhotoUrl(firstPhotoPath(post));
        const event = post.events;
        const label = event?.title ?? post.caption ?? 'Post';
        let tile;
        if (photo) {
          tile = <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={post.id} cachePolicy="memory-disk" />;
        } else if (event) {
          tile = <PosterTile posterUrl={event.poster_url} category={event.category} emojiSize={28} recyclingKey={post.id} style={StyleSheet.absoluteFill} />;
        } else {
          tile = (
            <View style={[StyleSheet.absoluteFill, styles.textTile, { backgroundColor: t.surface2 }]}>
              <Text style={[styles.textTileText, { color: t.ink }]} numberOfLines={5}>
                {post.caption}
              </Text>
            </View>
          );
        }
        return (
          <Pressable
            key={post.id}
            onPress={() => (event ? openEvent(event.slug) : router.push({ pathname: '/post/[id]', params: { id: post.id } }))}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={event ? 'Opens the event' : 'Opens the post'}
            style={({ pressed }) => [{ width: size, height: size, opacity: pressed ? 0.85 : 1 }]}>
            {tile}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingBottom: space.xxl },
  head: { paddingHorizontal: space.lg, paddingTop: space.xs, gap: space.md, paddingBottom: space.lg },
  profRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  side: { flex: 1, minWidth: 0, gap: space.xs },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  name: { fontSize: fontSize.lg + 2, fontWeight: '800', letterSpacing: -0.3, flexShrink: 1 },
  handle: { fontSize: fontSize.sm + 0.5 },
  stats: { flexDirection: 'row' },
  bio: { lineHeight: 21 },
  next: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.sm },
  nextMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minWidth: 0 },
  nextPoster: { width: 56, height: 70, borderRadius: radius.md },
  nextText: { flex: 1, minWidth: 0, gap: 2 },
  nextLabel: { fontSize: fontSize.xs + 1, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },
  nextTitle: { fontSize: fontSize.md, fontWeight: '700' },
  small: { fontSize: fontSize.sm },
  book: { minHeight: 38, minWidth: 72, paddingHorizontal: space.md, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  bookText: { fontSize: fontSize.md, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  gridTop: { marginTop: GRID_GAP },
  textTile: { padding: space.sm, justifyContent: 'center' },
  textTileText: { fontSize: fontSize.sm },
  events: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md },
  spinner: { marginTop: space.lg },
  none: { textAlign: 'center', paddingVertical: space.xl, paddingHorizontal: space.lg },
  pad: { padding: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
});
