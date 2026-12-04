import { useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Platform, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatEventWhen } from '@nikl/utils';
import { ActivityButton } from '@/components/activity';
import { SegmentedFilter } from '@/components/chip';
import { CommentsSheet } from '@/components/comments/comments-sheet';
import { ICONS } from '@/components/icon';
import { CreateSheet, type CreatePath } from '@/components/composer';
import { EventFeedCard } from '@/components/event-feed-card';
import { FeaturedRow } from '@/components/featured';
import { CaughtUp, StoriesRow, SuggestedClubs } from '@/components/feed';
import { EmptyState, IconAction, Wordmark } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { useUnreadActivity } from '@/lib/activity';
import { useAuth } from '@/lib/auth';
import type { CommentTarget } from '@/lib/comments';
import { useEventEngagement } from '@/lib/event-engagement';
import { placeLabel, priceLabel, useExploreEvents, useFeaturedEventIds, type ExploreEvent } from '@/lib/explore';
import { HOME_FILTERS, matchesFilter, splitByFollowing, useHomeFeed, type HomeFilter } from '@/lib/feed';
import { useHidden } from '@/lib/safety';
import { shareEvent, useSavedEventIds, useSocial } from '@/lib/social';
import { useStoryState, visibleStoryGroups } from '@/lib/stories';
import { fontSize, space, useNiklTheme } from '@/theme';

type Row =
  | { type: 'heading'; key: string; title: string }
  | { type: 'event'; event: ExploreEvent }
  | { type: 'suggestions' }
  | { type: 'empty' };

/** Where "Clubs you might like" goes: after this many events of the "coming up" part. */
const SUGGESTIONS_AFTER = 3;

const EMPTY_COPY: Record<HomeFilter, { title: string; body: string }> = {
  all: { title: 'Nothing coming up yet', body: 'Clubs around Bhubaneswar are just getting started. Follow a few, and their events show up here first.' },
  today: { title: 'Nothing on today', body: 'Try This weekend, or see everything that’s coming up.' },
  weekend: { title: 'Nothing this weekend yet', body: 'Clubs add events all the time. Check back soon, or see everything that’s coming up.' },
  free: { title: 'No free events right now', body: 'See everything that’s coming up, or check back soon.' },
};

/** Clubs you follow first, then everything else; "Clubs you might like" a few events in. */
function buildRows(events: ExploreEvent[], followed: ReadonlySet<string>, showSuggestions: boolean): Row[] {
  if (events.length === 0) return [{ type: 'empty' }];
  const { following, rest } = splitByFollowing(events, followed);
  const rows: Row[] = [];
  if (following.length > 0) {
    rows.push({ type: 'heading', key: 'h-following', title: 'From clubs you follow' });
    following.forEach((event) => rows.push({ type: 'event', event }));
  }
  if (rest.length > 0) {
    rows.push({ type: 'heading', key: 'h-rest', title: following.length > 0 ? 'More coming up' : 'Coming up in Bhubaneswar' });
    rest.forEach((event, i) => {
      rows.push({ type: 'event', event });
      if (showSuggestions && i === Math.min(SUGGESTIONS_AFTER, rest.length) - 1) rows.push({ type: 'suggestions' });
    });
  } else if (showSuggestions) {
    rows.push({ type: 'suggestions' });
  }
  return rows;
}

const rowKey = (row: Row) => (row.type === 'event' ? row.event.occurrence_id : row.type === 'heading' ? row.key : row.type);

/**
 * Home (founder, 4 Dec 2026): stories, the Featured strip, then events and workshops coming up,
 * clubs you follow first, with a few quick filters. Posts and videos live in Moments.
 */
export default function HomeScreen() {
  const t = useNiklTheme();
  const home = useHomeFeed();
  const explore = useExploreEvents();
  const featured = useFeaturedEventIds();
  const saves = useSavedEventIds();
  const social = useSocial();
  const { loading: authLoading } = useAuth();
  const hidden = useHidden();
  const { seen } = useStoryState();
  const unread = useUnreadActivity();
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<HomeFilter>('all');
  const [commentsOn, setCommentsOn] = useState<CommentTarget | null>(null);
  // Events are posts too (P51): likes and comments for every event in the list.
  const engagement = useEventEngagement(explore.rows.map((e) => e.event_id));
  // While you're using Nikl as one of your clubs, "+" posts as the club (DECISIONS.md P47).
  const { club, clubs: myClubs } = useActingAs();

  const refreshAll = () => {
    void home.refresh();
    void explore.refresh();
    void featured.refresh();
    void saves.refresh();
    void engagement.refresh();
  };

  const openCreate = () => {
    if (authLoading) return;
    if (!home.signedIn) router.push('/login');
    else setCreating(true);
  };
  const create = (path: CreatePath) => {
    setCreating(false);
    router.push(path);
  };

  const topBar = (
    <View style={styles.topBar}>
      <Wordmark />
      <View style={styles.grow} />
      {home.connected && <IconAction icon={ICONS.addBox} size={27} label="Create" hint="Make a post, a Moment or share your plans" onPress={openCreate} />}
      {home.connected && <ActivityButton unread={unread} />}
    </View>
  );

  if (!home.connected) {
    return (
      <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
        {topBar}
        <View style={styles.pad}>
          <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet, so there are no events to show." />
        </View>
      </SafeAreaView>
    );
  }

  const groups = visibleStoryGroups(home.data?.stories ?? [], hidden);
  // The order comes from who you followed when Home loaded: following a club from a card keeps the
  // card where it is (founder, 4 Dec 2026); its events move up the next time Home loads.
  const followed = new Set((home.data?.followedClubs ?? []).map((c) => c.handle));
  const now = explore.fetchedAt?.getTime() ?? 0;
  const events = explore.rows.filter((e) => matchesFilter(e, filter, now));
  const showSuggestions = filter === 'all' && (home.data?.suggestions.length ?? 0) > 0;
  const loadingEvents = explore.loading || (explore.refreshing && explore.rows.length === 0 && explore.fetchedAt === null);
  const failedEvents = explore.error !== null && explore.rows.length === 0;
  const rows: Row[] = loadingEvents || failedEvents ? [] : buildRows(events, followed, showSuggestions);
  const savedLoaded = (id: string) => saves.data?.has(id) ?? false;

  const header = (
    <>
      <StoriesRow groups={groups} seen={seen} me={home.data?.me ?? null} signedIn={home.signedIn} />
      <FeaturedRow ids={featured.data ?? []} />
      <View style={styles.filters}>
        <SegmentedFilter options={HOME_FILTERS} value={filter} onChange={setFilter} accessibilityLabel="Quick filters" />
      </View>
      {explore.error && explore.rows.length > 0 && (
        <Text style={[styles.note, { color: t.warn }]} accessibilityLiveRegion="polite">
          Couldn’t refresh. Showing the events you already had.
        </Text>
      )}
      {loadingEvents && <ActivityIndicator color={t.muted} style={styles.spinner} accessibilityLabel="Loading events" />}
      {failedEvents && (
        <View style={styles.pad}>
          <EmptyState emoji="📡" title="Couldn’t load events" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: refreshAll }} />
        </View>
      )}
    </>
  );

  // Clubs you didn't follow when Home loaded get Follow on their cards; after a tap it says
  // Following (tap again to undo). Older saved lists without the club's id can't follow from here.
  const followButton = (e: ExploreEvent) => {
    if (!e.club_id || followed.has(e.club_handle) || myClubs.some((c) => c.id === e.club_id)) return undefined;
    const on = social.isFollowing(e.club_id, false, home.fetchedAt);
    return { on, toggle: () => social.setFollow(e.club_id, !on) };
  };

  const renderRow = ({ item }: { item: Row }) => {
    if (item.type === 'heading') {
      return (
        <Text style={[styles.heading, { color: t.ink }]} accessibilityRole="header">
          {item.title}
        </Text>
      );
    }
    if (item.type === 'suggestions') {
      return home.data && home.fetchedAt !== null ? <SuggestedClubs clubs={home.data.suggestions} fetchedAt={home.fetchedAt} /> : null;
    }
    if (item.type === 'empty') {
      const copy = EMPTY_COPY[filter];
      return (
        <View style={styles.pad}>
          <EmptyState
            emoji="🗓️"
            title={copy.title}
            body={copy.body}
            action={filter === 'all' ? { label: 'Open Explore', onPress: () => router.navigate('/explore') } : { label: 'See everything', onPress: () => setFilter('all') }}
          />
        </View>
      );
    }
    const e = item.event;
    const saved = social.isSaved(e.event_id, savedLoaded(e.event_id), saves.fetchedAt);
    const counts = engagement.view(e.event_id);
    return (
      <View style={styles.card}>
        <EventFeedCard
          event={e}
          actions={{
            liked: counts.liked,
            likes: counts.likes,
            onLike: counts.toggleLike,
            comments: counts.comments,
            onComment: () => setCommentsOn({ kind: 'event', id: e.event_id }),
            saved,
            onSave: () => social.setSave(e.event_id, !saved),
            onShare: () =>
              shareEvent(e.title, e.slug, e.event_id, {
                when: formatEventWhen(e.starts_at),
                place: placeLabel(e.venue_name, e.area),
                price: priceLabel(e),
                club: e.club_name,
                posterUrl: e.poster_url,
                category: e.category,
              }),
            follow: followButton(e),
          }}
        />
      </View>
    );
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      {topBar}
      <FlatList
        data={rows}
        keyExtractor={rowKey}
        renderItem={renderRow}
        ListHeaderComponent={header}
        ListFooterComponent={rows.length > 1 ? <CaughtUp /> : undefined}
        refreshControl={<RefreshControl refreshing={explore.refreshing || home.refreshing} onRefresh={refreshAll} tintColor={t.muted} colors={[t.accent]} />}
        // Cards are tall (a big poster each): a few at a time keeps low-memory Android phones smooth.
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
      />
      <CommentsSheet target={commentsOn} onClose={() => setCommentsOn(null)} onCount={engagement.setCommentCount} />
      <CreateSheet visible={creating} clubName={club?.name ?? null} onClose={() => setCreating(false)} onPick={create} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingLeft: space.lg, paddingRight: space.sm, paddingBottom: space.xs },
  grow: { flex: 1 },
  pad: { padding: space.lg },
  spinner: { marginTop: space.xxl },
  filters: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  note: { paddingHorizontal: space.lg, paddingTop: space.sm, fontSize: 13 },
  heading: { fontSize: fontSize.lg + 1, fontWeight: '700', letterSpacing: -0.2, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm },
  card: { paddingHorizontal: space.lg, paddingBottom: space.lg },
});
