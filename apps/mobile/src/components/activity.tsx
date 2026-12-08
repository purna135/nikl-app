import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatTimeAgo } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { ClubAvatar, FollowButton, PersonAvatar } from '@/components/social';
import { Skeleton } from '@/components/ui';
import { openAppPath, type ActivityItem } from '@/lib/activity';
import { useSocial } from '@/lib/social';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** Home's heart: opens Activity, with the number of unread items on it. */
export function ActivityButton({ unread }: { unread: number }) {
  const t = useNiklTheme();
  const count = unread > 9 ? '9+' : String(unread);
  return (
    <Pressable
      onPress={() => router.push('/activity')}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Activity, ${unread} new` : 'Activity'}
      accessibilityHint="Shows follows, likes, comments, reminders and updates"
      style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={ICONS.activity} color={t.ink} />
      {unread > 0 && (
        <View style={[styles.badge, { backgroundColor: t.accent, borderColor: t.app }]}>
          <Text style={[styles.badgeText, { color: t.onAccent }]}>{count}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** The small icon for each kind of item: on the avatar for people and clubs, as the avatar for Nikl's own messages. */
const TYPE_ICON: Record<string, IconName> = {
  follow: 'person-add',
  like: 'heart',
  comment: 'chatbubble',
  friend_going: 'ticket',
  new_event: 'sparkles',
  reminder_day: 'alarm-outline',
  reminder_soon: 'alarm-outline',
  waitlist_open: 'ticket-outline',
  booking_confirmed: 'checkmark-circle-outline',
  booking_refunded: 'wallet-outline',
  refund_processed: 'wallet-outline',
  booking_cancelled: 'calendar-clear-outline',
  event_cancelled: 'calendar-clear-outline',
  date_changed: 'time-outline',
  club_message: 'megaphone-outline',
  moderation: 'shield-checkmark-outline',
  club_team: 'people-outline',
  badge: 'ribbon-outline',
};

const AVATAR = 44;

function ActorAvatar({ item }: { item: ActivityItem }) {
  const t = useNiklTheme();
  const name = item.actor_name ?? item.actor_handle ?? '?';
  const icon = TYPE_ICON[item.type];
  let avatar = null;
  if (item.actor_type === 'user' && item.actor_id) {
    avatar = <PersonAvatar name={name} avatarUrl={item.actor_avatar} seed={item.actor_id} size={AVATAR} />;
  } else if (item.actor_type === 'club' && item.actor_id) {
    avatar = <ClubAvatar name={name} logoUrl={item.actor_avatar} category={item.actor_category ?? 'other'} size={AVATAR} />;
  }
  if (!avatar) {
    return (
      <View style={[styles.system, { backgroundColor: t.surface2 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name={icon ?? ICONS.bell} size={22} />
      </View>
    );
  }
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {avatar}
      {icon ? (
        <View style={[styles.typeDot, { backgroundColor: item.type === 'like' ? t.like : t.ink, borderColor: t.app }]}>
          <Icon name={icon} size={11} color={item.type === 'like' ? '#FFFFFF' : t.app} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * One Activity item: who (or an icon for Nikl's own messages), what happened, when, and the post's
 * photo or event's poster. Unread ones have a dot. New followers you don't follow yet get a
 * "Follow back" button. Tapping opens what it's about (a profile, post, Moment, event or Tickets).
 */
export function ActivityRow({ item, now, fetchedAt }: { item: ActivityItem; now: number; fetchedAt: number | null }) {
  const t = useNiklTheme();
  const social = useSocial();
  const ago = formatTimeAgo(item.created_at, new Date(now));
  const canFollowBack = item.type === 'follow' && item.actor_type === 'user' && item.actor_id !== null && !item.i_follow_actor;
  const following = canFollowBack && item.actor_id ? social.isFollowingUser(item.actor_id, false, fetchedAt) : false;

  // From a person or club, the server's line already starts with their name ("Riya liked your post."):
  // show it in one line with the name in bold, like Instagram. Nikl's own messages keep their title.
  const fromSomeone = item.actor_id !== null && item.body !== null;
  const name = item.actor_name ?? '';
  const named = fromSomeone && name !== '' && item.body!.startsWith(name);

  let text;
  if (named) {
    text = (
      <Text style={[styles.body, { color: t.ink }]} numberOfLines={3}>
        <Text style={styles.strong}>{name}</Text>
        {item.body!.slice(name.length)} <Text style={{ color: t.muted }}>{ago}</Text>
      </Text>
    );
  } else {
    text = (
      <>
        <Text style={[styles.body, styles.strong, { color: t.ink }]} numberOfLines={2}>
          {item.title}
        </Text>
        {item.body ? (
          <Text style={[styles.body, { color: t.ink }]} numberOfLines={3}>
            {item.body}
          </Text>
        ) : null}
        <Text style={[styles.time, { color: t.muted }]}>{ago}</Text>
      </>
    );
  }

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => openAppPath(item.path)}
        accessibilityRole="button"
        accessibilityLabel={[item.is_read ? null : 'New', named ? null : item.title, item.body, ago].filter(Boolean).join('. ')}
        style={({ pressed }) => [styles.main, { backgroundColor: pressed ? t.surface2 : 'transparent' }]}>
        <View style={[styles.unread, { backgroundColor: item.is_read ? 'transparent' : t.accent }]} />
        <ActorAvatar item={item} />
        <View style={styles.text}>{text}</View>
        {item.image_url && !canFollowBack ? <PosterTile posterUrl={item.image_url} category="other" style={styles.thumb} /> : null}
      </Pressable>
      {canFollowBack && item.actor_id ? (
        <View style={styles.side}>
          <FollowButton
            size="sm"
            label="Follow back"
            name={item.actor_name ?? item.actor_handle ?? 'this person'}
            following={following}
            onPress={() => social.setFollowUser(item.actor_id!, !following)}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Grey rows while Activity loads. */
export function ActivitySkeleton() {
  return (
    <View style={styles.skeleton} accessible accessibilityLabel="Loading your activity">
      {Array.from({ length: 7 }, (_, i) => (
        <View key={i} style={styles.skeletonRow}>
          <Skeleton width={AVATAR} height={AVATAR} round />
          <View style={styles.text}>
            <Skeleton width={i % 2 ? '80%' : '65%'} height={14} />
            <Skeleton width="35%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  iconButton: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 5,
    right: 3,
    minWidth: 18,
    minHeight: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 10, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: space.lg },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingLeft: space.xs,
    paddingRight: space.sm,
    paddingVertical: space.sm,
    minHeight: touchTarget + 16,
  },
  unread: { width: 8, height: 8, borderRadius: 4 },
  system: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: 'center', justifyContent: 'center' },
  typeDot: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
  strong: { fontWeight: '700' },
  body: { fontSize: fontSize.md, lineHeight: 19 },
  time: { fontSize: fontSize.sm },
  thumb: { width: 44, height: 55, borderRadius: radius.sm },
  side: { minHeight: 34 },
  skeleton: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.lg },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 },
});
