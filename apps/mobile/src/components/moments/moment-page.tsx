import { useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatTimeAgo } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { openClub, openPerson } from '@/components/feed';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { BookBar, hasBookBar } from '@/components/moments/book-bar';
import { MomentPoster, MomentVideo } from '@/components/moments/moment-video';
import { ClubAvatar, PersonAvatar, VerifiedTick } from '@/components/social';
import type { MomentItem } from '@/lib/moments';
import { adjustCount, postPhotoUrl, useSocial } from '@/lib/social';
import { fontSize, radius, space, touchTarget } from '@/theme';

const WHITE = '#FFFFFF';
const SHADOW = { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 } as const;
/** Captions longer than this start folded to two lines. */
const LONG_CAPTION = 90;

const compact = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

export type MomentPageProps = {
  item: MomentItem;
  width: number;
  height: number;
  /** Space to leave at the top (status bar and the title) and bottom (tab bar). */
  topInset: number;
  bottomInset: number;
  /** Within one page of the visible one: videos mount their player. */
  near: boolean;
  /** Visible, with the tab focused and the app open: the video plays. */
  play: boolean;
  muted: boolean;
  onToggleMute: () => void;
  fetchedAt: number;
  commentCount: number;
  onComments: (item: MomentItem) => void;
  onShare: (item: MomentItem) => void;
  onMore: (item: MomentItem) => void;
};

/**
 * One full-screen Moment: a video or photo post, with like / comment / share / ⋯ down the right,
 * who posted it and the caption at the bottom, and a Book bar when it's about an event to come.
 */
export function MomentPage({
  item,
  width,
  height,
  topInset,
  bottomInset,
  near,
  play,
  muted,
  onToggleMute,
  fetchedAt,
  commentCount,
  onComments,
  onShare,
  onMore,
}: MomentPageProps) {
  const social = useSocial();
  const [expanded, setExpanded] = useState(false);
  const isVideo = item.kind === 'video';
  const isClub = item.author_type === 'club';
  const handle = item.author_handle ?? 'nikl';
  const name = item.author_name ?? handle;
  const liked = isVideo ? social.isMomentLiked(item.item_id, item.liked, fetchedAt) : social.isLiked(item.item_id, item.liked, fetchedAt);
  const likes = adjustCount(item.like_count, item.liked, liked);
  const following = isClub ? social.isFollowing(item.author_id, item.following, fetchedAt) : social.isFollowingUser(item.author_id, item.following, fetchedAt);
  const toggleLike = () => (isVideo ? social.setMomentLike(item.item_id, !liked) : social.setLike(item.item_id, !liked));
  const follow = () => (isClub ? social.setFollow(item.author_id, true) : social.setFollowUser(item.author_id, true));
  const openAuthor = () => (isClub ? openClub(handle) : openPerson(handle));
  const caption = item.caption?.trim() ?? '';
  const photos = (item.media_paths ?? []).map(postPhotoUrl).filter((u): u is string => u !== null);
  // A post with no photos and no event is just words: the caption fills the page instead.
  const textOnly = !isVideo && photos.length === 0 && !item.poster_url;
  const folded = caption.length > LONG_CAPTION && !expanded;
  const when = formatTimeAgo(item.created_at, new Date(fetchedAt));

  let media;
  if (isVideo && item.playback_url) {
    media = near ? (
      <MomentVideo uri={item.playback_url} thumbnail={item.thumbnail_url} play={play} muted={muted} />
    ) : (
      <MomentPoster thumbnail={item.thumbnail_url} busy={false} />
    );
  } else if (photos.length > 0) {
    media = <PhotoPager urls={photos} width={width} height={height} recyclingKey={item.item_id} topInset={topInset} label={`Photo by ${handle}`} />;
  } else if (item.poster_url) {
    media = (
      <View style={[StyleSheet.absoluteFill, styles.posterBox, { paddingTop: topInset + space.xl, paddingBottom: bottomInset + 170 }]}>
        <PosterTile posterUrl={item.poster_url} category="other" contentFit="contain" recyclingKey={`poster-${item.item_id}`} label={item.event_title ?? `Event from ${name}`} style={styles.posterTile} />
      </View>
    );
  } else {
    media = (
      <View style={[StyleSheet.absoluteFill, styles.textCard, { paddingTop: topInset, paddingBottom: bottomInset + 120 }]}>
        <Text style={styles.textCardBody} numberOfLines={12} adjustsFontSizeToFit minimumFontScale={0.7}>
          {caption || item.event_title || `${name} posted on Nikl`}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.page, { width, height }]}>
      {media}

      {isVideo && (
        // Tap anywhere on the video to turn the sound on or off (the button below says which).
        <Pressable style={StyleSheet.absoluteFill} onPress={onToggleMute} accessible={false} importantForAccessibility="no" />
      )}

      <Scrim height={Math.round(height * 0.45)} />

      {isVideo && (
        <Pressable
          onPress={onToggleMute}
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Turn sound on' : 'Turn sound off'}
          style={[styles.mute, { top: topInset + space.sm }]}>
          <View style={styles.muteDot}>
            <Icon name={muted ? ICONS.muted : ICONS.sound} size={18} color={WHITE} />
          </View>
        </Pressable>
      )}

      <View style={[styles.bottom, { paddingBottom: bottomInset + space.md }]} pointerEvents="box-none">
        <View style={styles.row} pointerEvents="box-none">
          <View style={styles.info} pointerEvents="box-none">
            <View style={styles.authorRow}>
              <Pressable
                onPress={openAuthor}
                accessibilityRole="button"
                accessibilityLabel={`${handle}${isClub && item.author_verified ? ', verified' : ''}. Posted ${when === 'Just now' ? 'just now' : `${when} ago`}`}
                accessibilityHint={isClub ? 'Opens the club’s profile' : 'Opens their profile'}
                style={({ pressed }) => [styles.author, { opacity: pressed ? 0.7 : 1 }]}>
                {isClub ? (
                  <ClubAvatar name={name} logoUrl={item.author_avatar_url} category="other" size={34} />
                ) : (
                  <PersonAvatar name={name} avatarUrl={item.author_avatar_url} seed={item.author_id} size={34} />
                )}
                <Text style={[styles.handle, SHADOW]} numberOfLines={1}>
                  {handle}
                </Text>
                {isClub && item.author_verified && <VerifiedTick size={13} />}
                <Text style={[styles.when, SHADOW]}>· {when}</Text>
              </Pressable>
              {!following && !item.mine && (
                <Pressable onPress={follow} accessibilityRole="button" accessibilityLabel={`Follow ${name}`} hitSlop={{ top: 6, bottom: 6 }} style={styles.follow}>
                  <Text style={styles.followText}>Follow</Text>
                </Pressable>
              )}
            </View>
            {caption && !textOnly ? (
              <Pressable
                onPress={() => setExpanded((v) => !v)}
                disabled={caption.length <= LONG_CAPTION}
                accessibilityRole={caption.length > LONG_CAPTION ? 'button' : 'text'}
                accessibilityLabel={caption}
                accessibilityHint={caption.length > LONG_CAPTION ? (expanded ? 'Folds the caption' : 'Shows the full caption') : undefined}>
                <Text style={[styles.caption, SHADOW]} numberOfLines={folded ? 2 : 8}>
                  {caption}
                </Text>
                {folded && <Text style={[styles.moreText, SHADOW]}>more</Text>}
              </Pressable>
            ) : null}
          </View>

          <View style={styles.rail}>
            <RailButton icon={liked ? ICONS.liked : ICONS.like} color={liked ? '#FF3B6B' : WHITE} count={likes} label="Like" on={liked} onPress={toggleLike} />
            <RailButton icon={ICONS.comment} count={commentCount} label={`Comments, ${commentCount}`} onPress={() => onComments(item)} />
            <RailButton icon={ICONS.share} label="Share" onPress={() => onShare(item)} />
            <RailButton icon={ICONS.more} label="More options" hint={item.mine ? 'Delete' : 'Report or block'} onPress={() => onMore(item)} />
          </View>
        </View>

        {hasBookBar(item) && <BookBar item={item} />}
      </View>
    </View>
  );
}

function RailButton({
  icon,
  label,
  hint,
  onPress,
  count,
  on,
  color = WHITE,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  onPress: () => void;
  count?: number;
  on?: boolean;
  color?: string;
}) {
  const toggle = on !== undefined;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={toggle ? 'togglebutton' : 'button'}
      accessibilityLabel={count !== undefined && toggle ? `${label}, ${count}` : label}
      accessibilityHint={hint}
      accessibilityState={toggle ? { checked: on } : undefined}
      style={({ pressed }) => [styles.railButton, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={styles.railIcon}>
        <Icon name={icon} size={29} color={color} />
      </View>
      {count !== undefined && count > 0 ? <Text style={[styles.railCount, SHADOW]}>{compact(count)}</Text> : null}
    </Pressable>
  );
}

/** Sideways photos, each fitted to the screen, with dots when there's more than one. */
function PhotoPager({ urls, width, height, recyclingKey, topInset, label }: { urls: string[]; width: number; height: number; recyclingKey: string; topInset: number; label: string }) {
  const [index, setIndex] = useState(0);
  return (
    <View style={StyleSheet.absoluteFill} accessible accessibilityRole="image" accessibilityLabel={urls.length > 1 ? `${label}, photo ${index + 1} of ${urls.length}` : label}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEnabled={urls.length > 1}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}>
        {urls.map((uri, i) => (
          <Image
            key={`${i}-${uri}`}
            source={{ uri }}
            style={{ width, height }}
            contentFit="contain"
            transition={150}
            recyclingKey={`${recyclingKey}-${i}`}
            cachePolicy="memory-disk"
          />
        ))}
      </ScrollView>
      {urls.length > 1 && (
        <View style={[styles.dots, { top: topInset + space.md }]} pointerEvents="none">
          {urls.map((uri, i) => (
            <View key={`${i}-${uri}`} style={[styles.dot, { backgroundColor: i === index ? WHITE : 'rgba(255,255,255,0.4)' }]} />
          ))}
        </View>
      )}
    </View>
  );
}

/** A soft dark fade at the bottom so white text stays readable on bright photos. */
function Scrim({ height }: { height: number }) {
  const steps = [0.04, 0.1, 0.18, 0.28, 0.4, 0.5];
  return (
    <View style={[styles.scrim, { height }]} pointerEvents="none">
      {steps.map((alpha) => (
        <View key={alpha} style={{ flex: 1, backgroundColor: `rgba(0,0,0,${alpha})` }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: '#000000', overflow: 'hidden' },
  posterBox: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, backgroundColor: '#101013' },
  posterTile: { width: '100%', height: '100%', borderRadius: radius.lg, backgroundColor: 'transparent' },
  textCard: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl + space.sm, backgroundColor: '#1A1420' },
  textCardBody: { color: WHITE, fontSize: 26, lineHeight: 34, fontWeight: '700', textAlign: 'center', letterSpacing: -0.3 },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  mute: { position: 'absolute', right: space.sm, width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  muteDot: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.md, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  info: { flex: 1, minWidth: 0, gap: space.sm, paddingBottom: space.xs },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  author: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget, flexShrink: 1 },
  handle: { color: WHITE, fontSize: fontSize.md + 1, fontWeight: '700', flexShrink: 1 },
  when: { color: 'rgba(255,255,255,0.8)', fontSize: fontSize.sm },
  follow: { minHeight: 32, paddingHorizontal: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)', justifyContent: 'center' },
  followText: { color: WHITE, fontSize: fontSize.md - 1, fontWeight: '700' },
  caption: { color: WHITE, fontSize: fontSize.md, lineHeight: 20 },
  moreText: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.md, fontWeight: '600', marginTop: 2 },
  rail: { alignItems: 'center', gap: space.xs },
  railButton: { minWidth: touchTarget + 4, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center', paddingVertical: 2 },
  railIcon: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 1 } },
  railCount: { color: WHITE, fontSize: fontSize.sm, fontWeight: '700', marginTop: 1 },
  dots: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
