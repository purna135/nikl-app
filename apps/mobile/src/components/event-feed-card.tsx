import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { eventDateParts, formatEventTime } from '@nikl/utils';
import { bookLabel, openBooking, PosterTile } from '@/components/event-card';
import { openClub } from '@/components/feed';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { ClubAvatar, VerifiedTick } from '@/components/social';
import { placeLabel, priceLabel, type ExploreEvent } from '@/lib/explore';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** What people can do with an event on Home (P51): events are posts too. */
export type FeedActions = {
  liked: boolean;
  likes: number;
  onLike: () => void;
  comments: number;
  onComment: () => void;
  saved: boolean;
  onSave: () => void;
  onShare: () => void;
  /** Follow / Following in the header, for clubs you didn't follow when the list loaded. */
  follow?: { on: boolean; toggle: () => void };
};

/** Two taps on the poster within this long like the event; one tap opens it after this long. */
const DOUBLE_TAP_MS = 260;

const countText = (n: number) => (n >= 10_000 ? `${Math.floor(n / 1000)}k` : n.toLocaleString('en-IN'));

function openEvent(slug: string) {
  router.push({ pathname: '/event/[slug]', params: { slug } });
}

/** "Only 3 left" / "Full" when it matters. */
function spotsBadge(spotsLeft: number | null): { text: string; full: boolean } | null {
  if (spotsLeft === null) return null;
  if (spotsLeft <= 0) return { text: 'Full · waitlist', full: true };
  if (spotsLeft <= 10) return { text: `Only ${spotsLeft} left`, full: false };
  return null;
}

/** An icon button in the action row, with its count beside it. */
function ActionButton({ icon, color, count, label, on, onPress }: { icon: IconName; color: string; count?: number; label: string; on?: boolean; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={on === undefined ? 'button' : 'togglebutton'}
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { checked: on }}
      style={({ pressed }) => [styles.action, { opacity: pressed ? 0.55 : 1 }]}>
      <Icon name={icon} size={25} color={color} />
      {count !== undefined && count > 0 ? <Text style={[styles.actionCount, { color: t.ink }]}>{countText(count)}</Text> : null}
    </Pressable>
  );
}

/** The date as a small calendar page: "SAT / 21 / Nov". The time is on the event page. */
function DateTile({ startsAt }: { startsAt: string }) {
  const t = useNiklTheme();
  const d = eventDateParts(startsAt);
  return (
    <View style={[styles.dateTile, { backgroundColor: t.surface2 }]} accessible={false} importantForAccessibility="no-hide-descendants">
      <Text style={[styles.dateTop, { color: t.accent }]}>{d.weekday.toUpperCase()}</Text>
      <Text style={[styles.dateDay, { color: t.ink }]}>{d.day}</Text>
      <Text style={[styles.dateBottom, { color: t.muted }]}>{d.month}</Text>
    </View>
  );
}

/** Follow (ink, so it doesn't look like Book) or Following (quiet, with a tick); tap Following to undo. */
function FollowButton({ name, on, onPress }: { name: string; on: boolean; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="togglebutton"
      accessibilityLabel={`Follow ${name}`}
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [styles.follow, { backgroundColor: on ? t.surface2 : t.ink, opacity: pressed ? 0.75 : 1 }]}>
      {on && <Icon name={ICONS.check} size={14} color={t.ink} />}
      <Text style={[styles.followText, { color: on ? t.ink : t.app }]}>{on ? 'Following' : 'Follow'}</Text>
    </Pressable>
  );
}

/**
 * Home's event card, laid out like an Instagram post (founder, 4 Dec 2026):
 * - the club (logo, name, area, Follow)
 * - a square poster (two taps like it, one opens the event), with "Only 3 left" on it when it matters
 * - like, comment, share and save
 * - a calendar tile, then the title, venue, price and who's going, with Book on the right
 *   (the time and other dates are on the event page)
 */
export function EventFeedCard({ event: e, actions }: { event: ExploreEvent; actions?: FeedActions }) {
  const t = useNiklTheme();
  const place = placeLabel(e.venue_name, e.area);
  const spots = spotsBadge(e.spots_left);
  const action = bookLabel(e);
  const price = priceLabel(e);
  const time = formatEventTime(e.starts_at) + (e.more_dates > 0 ? `, +${e.more_dates} more ${e.more_dates === 1 ? 'date' : 'dates'}` : '');
  const going = e.going > 0 ? `${e.going.toLocaleString('en-IN')} going` : null;
  const follow = actions?.follow;

  // Double tap to like, like Instagram: a single tap waits a moment to see if a second one follows.
  const lastTap = useRef(0);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [heart] = useState(() => new Animated.Value(0));
  useEffect(
    () => () => {
      if (openTimer.current) clearTimeout(openTimer.current);
    },
    [],
  );
  const onPosterPress = () => {
    const now = Date.now();
    if (actions && now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      if (openTimer.current) clearTimeout(openTimer.current);
      openTimer.current = null;
      if (!actions.liked) actions.onLike();
      heart.setValue(0);
      Animated.sequence([
        Animated.spring(heart, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 12 }),
        Animated.timing(heart, { toValue: 0, delay: 350, duration: 200, useNativeDriver: true }),
      ]).start();
      return;
    }
    lastTap.current = now;
    if (!actions) {
      openEvent(e.slug);
      return;
    }
    openTimer.current = setTimeout(() => {
      openTimer.current = null;
      openEvent(e.slug);
    }, DOUBLE_TAP_MS);
  };

  const day = eventDateParts(e.starts_at);
  const label = [e.title, `${day.weekday} ${day.day} ${day.month}, ${time}`, place, price, `by ${e.club_name}`, going, spots?.text]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.hair }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => openClub(e.club_handle)}
          accessibilityRole="button"
          accessibilityLabel={`${e.club_name}${e.club_verified ? ', verified' : ''}`}
          accessibilityHint="Opens the club’s profile"
          style={({ pressed }) => [styles.headerClub, { opacity: pressed ? 0.7 : 1 }]}>
          <ClubAvatar name={e.club_name} logoUrl={e.club_logo_url} category={e.category} size={32} />
          <View style={styles.headerText}>
            <View style={styles.row}>
              <Text style={[styles.clubName, { color: t.ink }]} numberOfLines={1}>
                {e.club_name}
              </Text>
              {e.club_verified && <VerifiedTick size={13} />}
            </View>
            {e.area ? (
              <Text style={[styles.small, { color: t.muted }]} numberOfLines={1}>
                {e.area}
              </Text>
            ) : null}
          </View>
        </Pressable>
        {follow && <FollowButton name={e.club_name} on={follow.on} onPress={follow.toggle} />}
      </View>

      <Pressable onPress={onPosterPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens the event">
        <PosterTile posterUrl={e.poster_url} category={e.category} emojiSize={56} recyclingKey={e.event_id} style={styles.poster} />
        {spots && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{spots.text}</Text>
          </View>
        )}
        <Animated.View
          pointerEvents="none"
          style={[styles.burst, { opacity: heart, transform: [{ scale: heart.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
          <Icon name={ICONS.liked} size={96} color="#FFFFFF" />
        </Animated.View>
      </Pressable>

      {actions && (
        <View style={styles.actions}>
          <ActionButton
            icon={actions.liked ? ICONS.liked : ICONS.like}
            color={actions.liked ? t.like : t.ink}
            count={actions.likes}
            label={`Like${actions.likes > 0 ? `, ${actions.likes} ${actions.likes === 1 ? 'like' : 'likes'}` : ''}`}
            on={actions.liked}
            onPress={actions.onLike}
          />
          <ActionButton icon={ICONS.comment} color={t.ink} count={actions.comments} label={actions.comments > 0 ? `Comments, ${actions.comments}` : 'Comment'} onPress={actions.onComment} />
          <ActionButton icon={ICONS.share} color={t.ink} label="Share" onPress={actions.onShare} />
          <View style={styles.grow} />
          <ActionButton
            icon={actions.saved ? ICONS.saved : ICONS.save}
            color={actions.saved ? t.accent : t.ink}
            label="Save event"
            on={actions.saved}
            onPress={actions.onSave}
          />
        </View>
      )}

      <Pressable onPress={() => openEvent(e.slug)} accessible={false} style={styles.body}>
        <DateTile startsAt={e.starts_at} />
        <View style={styles.details}>
          <Text style={[styles.title, { color: t.ink }]} numberOfLines={2}>
            {e.title}
          </Text>
          {e.venue_name ? (
            <Text style={[styles.small, { color: t.muted }]} numberOfLines={1}>
              {e.venue_name}
            </Text>
          ) : null}
          <Text style={[styles.small, { color: t.muted }]} numberOfLines={1}>
            <Text style={[styles.price, { color: t.ink }]}>{price}</Text>
            {going ? `  ·  ${going}` : ''}
          </Text>
        </View>
        <Pressable
          onPress={() => openBooking(e.slug)}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityLabel={`${action}: ${e.title}`}
          style={({ pressed }) => [styles.book, { backgroundColor: t.accent, opacity: pressed ? 0.85 : 1 }]}>
          <Text style={[styles.bookText, { color: t.onAccent }]}>{action}</Text>
        </Pressable>
      </Pressable>
    </View>
  );
}

// One gutter (space.md) on both sides of the header, the action icons and the details.
const GUTTER = space.md;
const ACTION_PAD = 8;

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: GUTTER, minHeight: 54 },
  headerClub: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget, minWidth: 0 },
  headerText: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  clubName: { fontSize: fontSize.md, fontWeight: '700', flexShrink: 1 },
  follow: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: 14, minHeight: 32 },
  followText: { fontSize: fontSize.sm, fontWeight: '700' },
  poster: { width: '100%', aspectRatio: 1 },
  // A dark see-through pill reads on any poster, in light and dark mode.
  badge: { position: 'absolute', left: GUTTER, bottom: GUTTER, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.66)' },
  badgeText: { fontSize: fontSize.sm - 1, fontWeight: '700', color: '#FFFFFF' },
  burst: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  // The icons' own padding brings their edges in line with the gutter.
  actions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: GUTTER - ACTION_PAD, paddingTop: 2 },
  action: { height: touchTarget, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: ACTION_PAD },
  actionCount: { fontSize: fontSize.sm, fontWeight: '600' },
  grow: { flex: 1 },
  body: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: GUTTER, paddingTop: 2, paddingBottom: GUTTER },
  dateTile: { width: 50, borderRadius: radius.md, alignItems: 'center', paddingVertical: 6 },
  dateTop: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  dateDay: { fontSize: 22, fontWeight: '800', lineHeight: 26 },
  dateBottom: { fontSize: 11, fontWeight: '600' },
  details: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: fontSize.md + 1, fontWeight: '700', letterSpacing: -0.2, lineHeight: 21 },
  small: { fontSize: fontSize.sm },
  price: { fontSize: fontSize.sm + 1, fontWeight: '800' },
  book: { minHeight: touchTarget - 6, minWidth: 76, paddingHorizontal: space.lg, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  bookText: { fontSize: fontSize.md, fontWeight: '700' },
});
