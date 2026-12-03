import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatTimeAgo } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { ClubAvatar, FollowButton, Icon, PersonAvatar } from '@/components/social';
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
      accessibilityHint="Shows follows, likes, reminders and updates"
      style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.6 : 1 }]}>
      <Icon name="heart" color={t.ink} />
      {unread > 0 && (
        <View style={[styles.badge, { backgroundColor: t.accent, borderColor: t.app }]}>
          <Text style={[styles.badgeText, { color: t.onAccent }]}>{count}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Messages from Nikl itself (no person or club behind them). */
const SYSTEM_EMOJI: Record<string, string> = {
  reminder_day: '⏰',
  reminder_soon: '⏰',
  waitlist_open: '🎟️',
  booking_confirmed: '🎉',
  booking_refunded: '💸',
  refund_processed: '💸',
  booking_cancelled: '📅',
  event_cancelled: '📅',
  moderation: '🛡️',
  club_team: '👥',
  new_event: '✨',
  badge: '🏅',
};

const AVATAR = 44;

function ActorAvatar({ item }: { item: ActivityItem }) {
  const t = useNiklTheme();
  const name = item.actor_name ?? item.actor_handle ?? '?';
  if (item.actor_type === 'user' && item.actor_id) {
    return <PersonAvatar name={name} avatarUrl={item.actor_avatar} seed={item.actor_id} size={AVATAR} />;
  }
  if (item.actor_type === 'club' && item.actor_id) {
    return <ClubAvatar name={name} logoUrl={item.actor_avatar} category={item.actor_category ?? 'other'} size={AVATAR} />;
  }
  return (
    <View style={[styles.system, { backgroundColor: t.surface2 }]} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={styles.systemEmoji}>{SYSTEM_EMOJI[item.type] ?? '🔔'}</Text>
    </View>
  );
}

/**
 * One Activity item: who (or a Nikl icon), what happened, when, and the event's poster. Unread ones
 * are softly tinted. New followers you don't follow yet get a "Follow back" button.
 */
export function ActivityRow({ item, now, fetchedAt }: { item: ActivityItem; now: number; fetchedAt: number | null }) {
  const t = useNiklTheme();
  const social = useSocial();
  const ago = formatTimeAgo(item.created_at, new Date(now));
  const canFollowBack = item.type === 'follow' && item.actor_type === 'user' && item.actor_id !== null && !item.i_follow_actor;
  const following = canFollowBack && item.actor_id ? social.isFollowingUser(item.actor_id, false, fetchedAt) : false;

  return (
    <View style={[styles.row, { backgroundColor: item.is_read ? 'transparent' : t.accentSoft }]}>
      <Pressable
        onPress={() => openAppPath(item.path)}
        accessibilityRole="button"
        accessibilityLabel={[item.is_read ? null : 'New', item.title, item.body, ago].filter(Boolean).join('. ')}
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.7 : 1 }]}>
        <ActorAvatar item={item} />
        <View style={styles.text}>
          <Text style={[styles.title, { color: t.ink }]} numberOfLines={2}>
            {item.title}
          </Text>
          {item.body ? (
            <Text style={[styles.body, { color: t.ink }]} numberOfLines={3}>
              {item.body}
            </Text>
          ) : null}
          <Text style={[styles.time, { color: t.muted }]}>{ago}</Text>
        </View>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: touchTarget + 16 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  system: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, margin: 4, alignItems: 'center', justifyContent: 'center' },
  systemEmoji: { fontSize: 20 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: fontSize.md, fontWeight: '700' },
  body: { fontSize: fontSize.md, lineHeight: 19 },
  time: { fontSize: fontSize.sm },
  thumb: { width: 44, height: 55, borderRadius: radius.sm },
  side: { minHeight: 34 },
});
