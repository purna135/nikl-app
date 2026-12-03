import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { openClub, openPerson } from '@/components/feed';
import { ClubAvatar, FollowButton, PersonAvatar } from '@/components/social';
import { Button, EmptyState } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  FOLLOW_PAGE,
  fetchFollowList,
  fetchFollowPage,
  type FollowListKind,
  type FollowListOwner,
  type FollowListTarget,
  type FollowRow,
} from '@/lib/follow-lists';
import { useFocusData } from '@/lib/focus-data';
import { useHidden } from '@/lib/safety';
import { useSocial } from '@/lib/social';
import { supabase } from '@/lib/supabase';
import { fontSize, space, touchTarget, useNiklTheme } from '@/theme';

/** Opens a person's or club's followers, or who a person follows. */
export function openFollowList(type: 'user' | 'club', handle: string, kind: FollowListKind) {
  if (type === 'club') router.push({ pathname: '/club/[handle]/followers', params: { handle } });
  else if (kind === 'followers') router.push({ pathname: '/u/[username]/followers', params: { username: handle } });
  else router.push({ pathname: '/u/[username]/following', params: { username: handle } });
}

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** A row and when it was loaded (for lining up follow taps made since). */
type Loaded = { row: FollowRow; at: number };
/** Later pages, loaded while scrolling. They belong to one load of the first page (`base`). */
type More = { base: number; items: Loaded[]; raw: number; done: boolean; failed: boolean };

const rowKey = (row: FollowRow) => `${row.type}:${row.id}`;

/** A followers or following list: people and clubs with Follow buttons, more loading as you scroll. */
export function FollowListScreen({ type, handle: wanted, kind }: { type: FollowListTarget['type']; handle: string; kind: FollowListKind }) {
  const t = useNiklTheme();
  const { loading: authLoading, session } = useAuth();
  const viewer = session?.user.id ?? 'guest';
  const hidden = useHidden();
  const load = useCallback(() => fetchFollowList({ type, handle: wanted }, kind), [type, wanted, kind]);
  const key = supabase && wanted && !authLoading ? `follows:${kind}:${type}:${wanted.toLowerCase()}:${viewer}` : null;
  const first = useFocusData(key, load);
  const [more, setMore] = useState<More | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const owner = first.data?.owner ?? null;
  const base = first.fetchedAt;
  const extra = more && base !== null && more.base === base ? more : null;
  const firstRows = first.data?.rows ?? [];
  const hasMore = owner !== null && firstRows.length >= FOLLOW_PAGE && !extra?.done;

  const loadMore = async () => {
    if (loadingMore || !hasMore || base === null || !owner) return;
    setLoadingMore(true);
    const offset = firstRows.length + (extra?.raw ?? 0);
    try {
      const at = Date.now();
      const next = await fetchFollowPage(owner, kind, offset);
      setMore((prev) => {
        const kept = prev && prev.base === base ? prev : null;
        return {
          base,
          items: [...(kept?.items ?? []), ...next.map((row) => ({ row, at }))],
          raw: (kept?.raw ?? 0) + next.length,
          done: next.length < FOLLOW_PAGE,
          failed: false,
        };
      });
    } catch {
      setMore((prev) => {
        const kept = prev && prev.base === base ? prev : null;
        return { base, items: kept?.items ?? [], raw: kept?.raw ?? 0, done: false, failed: true };
      });
    } finally {
      setLoadingMore(false);
    }
  };

  const title = kind === 'followers' ? 'Followers' : 'Following';
  const handle = owner?.handle ?? wanted;

  let body;
  if (!supabase) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />
      </View>
    );
  } else if (first.loading || authLoading || (first.refreshing && !first.data)) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={t.muted} accessibilityLabel={`Loading ${title.toLowerCase()}`} />
      </View>
    );
  } else if (!first.data || base === null) {
    body = (
      <View style={styles.pad}>
        <EmptyState emoji="📡" title="Couldn’t load this list" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: first.refresh }} />
      </View>
    );
  } else if (!owner) {
    body = (
      <View style={styles.pad}>
        <EmptyState
          emoji="🔍"
          title={type === 'club' ? 'We couldn’t find this club' : 'We couldn’t find this person'}
          body={type === 'club' ? 'It may have changed its name, or it isn’t on Nikl yet.' : 'They may have changed their username, or the account isn’t available.'}
          action={{ label: 'Go to Home', onPress: () => router.navigate('/') }}
        />
      </View>
    );
  } else {
    // Skip repeats (a new follow can push a row onto the next page) and people blocked since loading.
    const seen = new Set<string>();
    const items = [...firstRows.map((row) => ({ row, at: base })), ...(extra?.items ?? [])].filter(({ row }) => {
      const k = rowKey(row);
      if (seen.has(k)) return false;
      seen.add(k);
      return !(row.type === 'user' && hidden.users.has(row.id));
    });
    const footer = loadingMore ? (
      <ActivityIndicator color={t.muted} accessibilityLabel="Loading more" style={styles.more} />
    ) : extra?.failed ? (
      <View style={styles.pad}>
        <Button label="Couldn’t load more. Try again" kind="secondary" onPress={loadMore} />
      </View>
    ) : undefined;

    body = (
      <FlatList
        data={items}
        keyExtractor={({ row }) => rowKey(row)}
        renderItem={({ item }) => <FollowRowView row={item.row} fetchedAt={item.at} followBack={owner.isMe && kind === 'followers'} />}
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
              Couldn’t refresh. Showing what we had.
            </Text>
          ) : undefined
        }
        ListEmptyComponent={<View style={styles.pad}>{emptyState(owner, kind)}</View>}
        ListFooterComponent={footer}
        contentContainerStyle={styles.list}
      />
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: t.app }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [styles.back, { backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[styles.backGlyph, { color: t.ink }]}>←</Text>
        </Pressable>
        <View style={styles.titles} accessible accessibilityRole="header" accessibilityLabel={`${title}, @${handle}`}>
          <Text style={[styles.topTitle, { color: t.ink }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.topSub, { color: t.muted }]} numberOfLines={1}>
            @{handle}
          </Text>
        </View>
      </View>
      {body}
    </SafeAreaView>
  );
}

function emptyState(owner: FollowListOwner, kind: FollowListKind) {
  if (owner.type === 'club') {
    return <EmptyState emoji="🌱" title="No followers yet" body={`Be the first to follow ${owner.name}. You’ll see their new events and posts on Home.`} />;
  }
  if (kind === 'followers') {
    return (
      <EmptyState
        emoji="🌱"
        title="No followers yet"
        body={owner.isMe ? 'When people follow you, they’ll show up here.' : `When people follow @${owner.handle}, they’ll show up here.`}
      />
    );
  }
  return owner.isMe ? (
    <EmptyState
      emoji="👋"
      title="You’re not following anyone yet"
      body="Follow clubs and friends to see their posts and plans on Home."
      action={{ label: 'Find something to do', onPress: () => router.navigate('/explore') }}
    />
  ) : (
    <EmptyState emoji="🌱" title="Not following anyone yet" body={`Clubs and people @${owner.handle} follows will show up here.`} />
  );
}

const AVATAR = 48;

/** One person or club: tap to open them; Follow / Following beside them (nothing for yourself). */
function FollowRowView({ row, fetchedAt, followBack }: { row: FollowRow; fetchedAt: number; followBack: boolean }) {
  const t = useNiklTheme();
  const social = useSocial();
  const following = row.type === 'club' ? social.isFollowing(row.id, row.iFollow, fetchedAt) : social.isFollowingUser(row.id, row.iFollow, fetchedAt);
  const toggle = () => (row.type === 'club' ? social.setFollow(row.id, !following) : social.setFollowUser(row.id, !following));
  const open = () => (row.type === 'club' ? openClub(row.handle) : openPerson(row.handle));

  return (
    <View style={styles.row}>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${row.name}, @${row.handle}${row.isMe ? ', you' : ''}`}
        accessibilityHint={row.type === 'club' ? 'Opens the club' : 'Opens their profile'}
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.7 : 1 }]}>
        {row.type === 'club' ? (
          <ClubAvatar name={row.name} logoUrl={row.avatarUrl} category={row.category} size={AVATAR} />
        ) : (
          <PersonAvatar name={row.name} avatarUrl={row.avatarUrl} seed={row.id} size={AVATAR} />
        )}
        <View style={styles.text}>
          <Text style={[styles.name, { color: t.ink }]} numberOfLines={1}>
            {row.name}
          </Text>
          <Text style={[styles.handle, { color: t.muted }]} numberOfLines={1}>
            @{row.handle}
          </Text>
        </View>
      </Pressable>
      {row.isMe ? (
        <Text style={[styles.you, { color: t.muted }]} importantForAccessibility="no" accessibilityElementsHidden>
          You
        </Text>
      ) : (
        <View style={styles.side}>
          <FollowButton
            size="sm"
            name={row.name}
            following={following}
            label={followBack && !row.iFollow ? 'Follow back' : 'Follow'}
            onPress={toggle}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  back: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: 22, fontWeight: '600' },
  titles: { flex: 1 },
  topTitle: { fontSize: fontSize.xl, fontWeight: '700', letterSpacing: -0.3 },
  topSub: { fontSize: fontSize.sm },
  pad: { padding: space.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  list: { paddingBottom: space.xxl },
  note: { paddingHorizontal: space.lg, paddingVertical: space.sm, fontSize: 13 },
  more: { marginVertical: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs, minHeight: touchTarget + 16 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  text: { flex: 1, gap: 1 },
  name: { fontSize: fontSize.md + 1, fontWeight: '600' },
  handle: { fontSize: fontSize.sm + 0.5 },
  side: { minHeight: 34 },
  you: { fontSize: fontSize.md, fontWeight: '600', paddingHorizontal: space.sm },
});
