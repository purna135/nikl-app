import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, AppState, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View, type ListViewToken } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CommentsSheet } from '@/components/comments/comments-sheet';
import { Icon, ICONS } from '@/components/icon';
import { MomentMenu } from '@/components/moments/moment-menu';
import { MomentPage } from '@/components/moments/moment-page';
import { ContentMenu, useContentMenu } from '@/components/safety';
import { Button } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { showFlash } from '@/lib/flash';
import type { CommentTarget } from '@/lib/comments';
import { shareMomentText, useDeletedMoments, useMoments, type MomentItem } from '@/lib/moments';
import { useHidden } from '@/lib/safety';
import { postPhotoUrl, shareEvent } from '@/lib/social';
import { fontSize, space, touchTarget } from '@/theme';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
/** A Moment counts as the one on screen once most of it is showing. */
const VIEWABILITY = { itemVisiblePercentThreshold: 60 };
/** Room for the title row at the top. */
const HEADER = 48;
/** Opening a Moment by link looks this far back for it (pages of 12). */
const LOOK_BACK = 60;

const itemKey = (item: MomentItem) => `${item.kind}:${item.item_id}`;

/**
 * Moments (founder, 4 Dec 2026): everything people and clubs post, photos and short videos, one
 * full screen at a time, newest first. Swipe up for the next. Only the Moment on screen plays (muted
 * until you tap), and only it and its neighbours keep a video player, so cheap phones stay smooth.
 */
export default function MomentsScreen() {
  const insets = useSafeAreaInsets();
  const moments = useMoments();
  const focused = useIsFocused();
  const hidden = useHidden();
  const deleted = useDeletedMoments();
  const { loading: authLoading, session } = useAuth();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [comments, setComments] = useState<CommentTarget | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [videoMenu, setVideoMenu] = useState<MomentItem | null>(null);
  const postMenu = useContentMenu();
  // "/moments?id=<id>" (a profile tile or a comment notification) starts at that Moment.
  const { id: linkedId } = useLocalSearchParams<{ id?: string }>();
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  // The list starts again (new key) only when it jumps to a linked Moment; refreshes keep it.
  const [listGen, setListGen] = useState(0);
  const [startIndex, setStartIndex] = useState<number | undefined>(undefined);
  const [missing, setMissing] = useState<{ id: string; failed: boolean } | null>(null);
  if (linkedId && linkedId !== lastLink) {
    setLastLink(linkedId);
    setTarget(linkedId);
    setActiveKey(null);
  }
  // Created once, as FlatList needs: it only ever sets state.
  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable && v.item);
    if (!first?.item) return;
    setActiveKey(itemKey(first.item as MomentItem));
    // The list has used its starting point; a later remount starts at the top.
    setStartIndex(undefined);
  });

  // Videos pause while Nikl is in the background, and carry on when it's back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => sub.remove();
  }, []);

  const rows = moments.rows.filter(
    (m) =>
      !(m.kind === 'video' && deleted.has(m.item_id)) &&
      !(m.kind === 'photo' && hidden.posts.has(m.item_id)) &&
      !(m.author_type === 'user' && hidden.users.has(m.author_id)),
  );
  const targetIndex = target ? rows.findIndex((m) => m.item_id === target) : -1;
  // A linked Moment not loaded yet: look further back (stopping after a failed page).
  const searching =
    target !== null && targetIndex < 0 && !moments.loading && !moments.done && !moments.moreFailed && moments.rows.length < LOOK_BACK;
  if (target !== null && targetIndex >= 0) {
    // Found: start the list at it once, then forget the link.
    const found = rows[targetIndex]!;
    setListGen((g) => g + 1);
    setStartIndex(targetIndex);
    setActiveKey(itemKey(found));
    setTarget(null);
  } else if (target !== null && !moments.loading && !searching && !moments.loadingMore) {
    // Not there (deleted, still being prepared, or older than we look): say so; start at the newest.
    setMissing({ id: target, failed: moments.moreFailed || moments.failed });
    setTarget(null);
  }
  const activeIndex = Math.max(0, activeKey ? rows.findIndex((m) => itemKey(m) === activeKey) : 0);
  // Fetch the next two Moments' photos and thumbnails ahead, so a swipe lands on a ready picture.
  const ahead = rows
    .slice(activeIndex + 1, activeIndex + 3)
    .flatMap((m) => [...(m.media_paths ?? []).map(postPhotoUrl), m.thumbnail_url, m.poster_url])
    .filter((u): u is string => Boolean(u));
  const aheadKey = ahead.join('|');
  useEffect(() => {
    if (aheadKey) void Image.prefetch(aheadKey.split('|'), 'memory-disk').catch(() => false);
  }, [aheadKey]);
  const { loadMore } = moments;
  const loadedCount = moments.rows.length;
  useEffect(() => {
    if (searching) void loadMore();
  }, [searching, loadMore, loadedCount]);
  useEffect(() => {
    if (!missing) return;
    showFlash(
      missing.failed
        ? 'Couldn’t load that Moment. Check your internet connection, then pull down to try again.'
        : 'That Moment isn’t available any more, or it’s still being prepared.',
    );
  }, [missing]);
  // On iPhone the tab bar floats over the page; on Android the page ends above it.
  const bottomInset = Platform.OS === 'ios' ? insets.bottom + 49 : 0;
  const topInset = insets.top + HEADER;

  const openComposer = () => {
    if (authLoading) return;
    if (!session) router.push('/login');
    else router.push('/create/moment');
  };
  const openComments = (item: MomentItem) => setComments({ kind: item.kind === 'video' ? 'moment' : 'post', id: item.item_id });
  const share = (item: MomentItem) => {
    if (item.event_slug && item.event_title) shareEvent(item.event_title, item.event_slug, item.event_id, { posterUrl: item.poster_url, club: item.author_type === 'club' ? item.author_name : null });
    else shareMomentText(item.author_handle ?? 'nikl', item.caption);
  };
  const more = (item: MomentItem) => {
    if (item.kind === 'video') {
      if (!session) router.push('/login');
      else setVideoMenu(item);
      return;
    }
    postMenu.open({
      type: 'post',
      id: item.item_id,
      mine: item.mine,
      person: item.author_type === 'user' && !item.mine && item.author_handle ? { id: item.author_id, handle: item.author_handle } : null,
    });
  };

  let body;
  if (!moments.connected) {
    body = <Message title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet, so there are no Moments to show." />;
  } else if (moments.loading || !size || searching) {
    body = <ActivityIndicator color={WHITE} style={styles.center} accessibilityLabel="Loading Moments" />;
  } else if (rows.length === 0 && moments.failed) {
    body = <Message title="Couldn’t load Moments" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: moments.refresh }} />;
  } else if (rows.length === 0) {
    body = (
      <Message
        title="No Moments yet"
        body="Photos and short videos from clubs and people show up here. Be the first to share one."
        action={{ label: 'Post a Moment', onPress: openComposer }}
      />
    );
  } else {
    const { width, height } = size;
    body = (
      <FlatList
        // Opening a Moment by link starts the list again at it; otherwise the key stays put.
        key={`list-${listGen}`}
        initialScrollIndex={startIndex !== undefined && startIndex < rows.length ? startIndex : undefined}
        data={rows}
        keyExtractor={itemKey}
        renderItem={({ item, index }) => (
          <MomentPage
            item={item}
            width={width}
            height={height}
            topInset={topInset}
            bottomInset={bottomInset}
            near={Math.abs(index - activeIndex) <= 1}
            play={index === activeIndex && focused && appActive}
            muted={muted}
            onToggleMute={() => setMuted((m) => !m)}
            fetchedAt={moments.fetchedAt ?? 0}
            commentCount={counts[itemKey(item)] ?? item.comment_count}
            onComments={openComments}
            onShare={share}
            onMore={more}
          />
        )}
        extraData={`${activeIndex}:${muted}:${focused}:${appActive}`}
        // One Moment per swipe, however hard the flick (smoother than pagingEnabled on Android).
        snapToInterval={height}
        snapToAlignment="start"
        disableIntervalMomentum
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABILITY}
        onEndReached={() => void moments.loadMore()}
        onEndReachedThreshold={2}
        // The page on screen and one ready on each side; videos only keep a player when near.
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        refreshControl={<RefreshControl refreshing={moments.refreshing} onRefresh={moments.refresh} tintColor={WHITE} colors={['#E91E63']} progressViewOffset={topInset} />}
        ListFooterComponent={
          moments.loadingMore ? (
            <ActivityIndicator color={WHITE} style={styles.more} />
          ) : moments.moreFailed ? (
            <View style={styles.retry}>
              <Text style={styles.messageBody}>Couldn’t load older Moments.</Text>
              <Button label="Try again" kind="secondary" onPress={() => void moments.loadMore(true)} />
            </View>
          ) : undefined
        }
      />
    );
  }

  return (
    <View
      style={styles.screen}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (!size || size.width !== width || size.height !== height) setSize({ width, height });
      }}>
      {body}
      <View style={[styles.topShade, { height: insets.top + HEADER + space.xl }]} pointerEvents="none" />
      <View style={[styles.header, { paddingTop: insets.top }]} pointerEvents="box-none">
        <Text style={styles.title} accessibilityRole="header">
          Moments
        </Text>
        <Pressable
          onPress={openComposer}
          accessibilityRole="button"
          accessibilityLabel="Post a Moment"
          accessibilityHint="Share a short video, up to 60 seconds"
          style={({ pressed }) => [styles.camera, { opacity: pressed ? 0.6 : 1 }]}>
          <Icon name={ICONS.camera} size={26} color={WHITE} />
        </Pressable>
      </View>
      <CommentsSheet
        target={comments}
        onClose={() => setComments(null)}
        onCount={(on, count) =>
          setCounts((prev) => ({ ...prev, [`${on.kind === 'moment' ? 'video' : 'photo'}:${on.id}`]: count }))
        }
      />
      <MomentMenu item={videoMenu} onClose={() => setVideoMenu(null)} />
      <ContentMenu target={postMenu.target} onClose={postMenu.close} />
    </View>
  );
}

function Message({ title, body, action }: { title: string; body: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={styles.message}>
      <Text style={styles.messageTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.messageBody}>{body}</Text>
      {action && (
        <View style={styles.messageAction}>
          <Button label={action.label} onPress={action.onPress} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BLACK },
  center: { flex: 1 },
  more: { padding: space.lg },
  retry: { padding: space.lg, gap: space.sm, alignItems: 'stretch' },
  // A soft shade behind the title, so it reads on bright photos.
  topShade: { position: 'absolute', top: 0, left: 0, right: 0, backgroundImage: 'linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 100%)' },
  header: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', minHeight: HEADER, paddingLeft: space.lg, paddingRight: space.sm },
  title: {
    flex: 1,
    color: WHITE,
    fontSize: fontSize.xl,
    fontWeight: '800',
    letterSpacing: -0.4,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  camera: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.xxl },
  messageTitle: { color: WHITE, fontSize: fontSize.xl, fontWeight: '700', textAlign: 'center' },
  messageBody: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.md, lineHeight: 20, textAlign: 'center' },
  messageAction: { alignSelf: 'stretch', marginTop: space.md },
});
