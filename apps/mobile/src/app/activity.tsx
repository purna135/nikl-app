import { useCallback, useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Platform, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityRow, ActivitySkeleton } from '@/components/activity';
import { Button, EmptyState, T, TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ACTIVITY_PAGE, fetchActivity, groupActivity, markAllActivityRead, type ActivityItem } from '@/lib/activity';
import { track } from '@/lib/analytics';
import { useFocusData } from '@/lib/focus-data';
import { clearAppBadge } from '@/lib/push';
import { useHidden } from '@/lib/safety';
import { supabase } from '@/lib/supabase';
import { fontSize, space, useNiklTheme } from '@/theme';

/** Older pages, loaded while scrolling. They belong to one load of the first page (`base`). */
type Older = { base: number; items: ActivityItem[]; done: boolean; failed: boolean };

/**
 * Activity: follows, likes, comments, friends going, reminders, refunds… newest first, grouped
 * Today / This week / Earlier. Opening it marks everything read; new items keep their dot until
 * the next load, so you can see what's new.
 */
export default function ActivityScreen() {
  const t = useNiklTheme();
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const hidden = useHidden();
  const load = useCallback(() => fetchActivity(), []);
  const first = useFocusData(supabase && userId ? `activity:${userId}` : null, load);
  const [older, setOlder] = useState<Older | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    track('activity_opened');
  }, []);

  // Each new load of the first page marks everything read, so the badge on Home goes away.
  // The items keep their "new" tint until the next load, so you can see what's new.
  const markedFor = useRef<number | null>(null);
  useEffect(() => {
    const at = first.fetchedAt;
    if (!userId || first.data === null || at === null || first.failed || markedFor.current === at) return;
    markedFor.current = at;
    markAllActivityRead().then(clearAppBadge, () => {
      markedFor.current = null;
    });
  }, [userId, first.data, first.fetchedAt, first.failed]);

  const base = first.fetchedAt;
  const extra = older && base !== null && older.base === base ? older : null;
  // A gathered like moves to the top when someone else likes the post, so it can arrive twice.
  const seen = new Set<string>();
  const loadedItems = [...(first.data ?? []), ...(extra?.items ?? [])].filter((item) => !seen.has(item.id) && Boolean(seen.add(item.id)));
  const hasMore = (first.data?.length ?? 0) >= ACTIVITY_PAGE && !extra?.done;

  const loadMore = async () => {
    const last = loadedItems[loadedItems.length - 1];
    if (loadingMore || !hasMore || base === null || !last) return;
    setLoadingMore(true);
    try {
      const next = await fetchActivity(last.created_at);
      setOlder((prev) => {
        const kept = prev && prev.base === base ? prev.items : [];
        return { base, items: [...kept, ...next], done: next.length < ACTIVITY_PAGE, failed: false };
      });
    } catch {
      setOlder((prev) => ({ base, items: prev && prev.base === base ? prev.items : [], done: false, failed: true }));
    } finally {
      setLoadingMore(false);
    }
  };

  let body;
  if (!supabase) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />
      </View>
    );
  } else if (!authLoading && !userId) {
    body = (
      <View style={styles.pad}>
        <EmptyState
          emoji="❤️"
          title="Your activity lives here"
          body="Log in to see new followers, likes, comments, reminders for your plans and updates about your tickets."
          action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }}
        />
      </View>
    );
  } else if (authLoading || first.loading) {
    body = <ActivitySkeleton />;
  } else if (first.data === null || base === null) {
    body = (
      <View style={styles.pad}>
        <EmptyState
          emoji="📡"
          title="Couldn’t load your activity"
          body="Check your internet connection and try again."
          action={{ label: 'Try again', onPress: first.refresh }}
        />
      </View>
    );
  } else {
    // Skip repeats (a new item can push one onto the next page) and people blocked since loading.
    const seen = new Set<string>();
    const items = loadedItems.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return !(item.actor_type === 'user' && item.actor_id && hidden.users.has(item.actor_id));
    });
    const loadingFooter = loadingMore ? (
      <ActivityIndicator color={t.muted} accessibilityLabel="Loading older activity" style={styles.more} />
    ) : extra?.failed ? (
      <View style={styles.pad}>
        <Button label="Couldn’t load more. Try again" kind="secondary" onPress={loadMore} />
      </View>
    ) : undefined;

    body = (
      <SectionList
        sections={groupActivity(items, base)}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <T variant="heading" accessibilityRole="header" style={styles.sectionTitle}>
            {section.title}
          </T>
        )}
        renderItem={({ item }) => <ActivityRow item={item} now={base} fetchedAt={first.fetchedAt} />}
        refreshControl={<RefreshControl refreshing={first.refreshing} onRefresh={first.refresh} tintColor={t.muted} colors={[t.accent]} />}
        onEndReached={() => {
          if (!extra?.failed) void loadMore();
        }}
        onEndReachedThreshold={0.5}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={11}
        removeClippedSubviews={Platform.OS === 'android'}
        ListHeaderComponent={
          first.failed ? (
            <Text style={[styles.note, { color: t.warn }]} accessibilityLiveRegion="polite">
              Couldn’t refresh. Showing your last activity.
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.pad}>
            <EmptyState
              emoji="🌱"
              title="Nothing here yet"
              body="When people follow you, like or comment on your posts, or friends book events, you’ll see it here. Reminders for your plans too."
              action={{ label: 'Find something to do', onPress: () => router.navigate('/explore') }}
            />
          </View>
        }
        ListFooterComponent={loadingFooter}
        contentContainerStyle={styles.list}
      />
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <TopBar title="Activity" />
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: space.lg },
  list: { paddingBottom: space.xxl },
  sectionTitle: { fontSize: fontSize.lg, fontWeight: '700', paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xs },
  note: { paddingHorizontal: space.lg, paddingVertical: space.sm, fontSize: 13 },
  more: { marginVertical: space.lg },
});
