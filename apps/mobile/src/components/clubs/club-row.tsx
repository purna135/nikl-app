import { memo } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { ClubAvatar, FollowButton, VerifiedTick } from '@/components/social';
import { T } from '@/components/ui';
import type { DirectoryClub } from '@/lib/clubs';
import { categoryLook } from '@/lib/explore';
import { space, touchTarget, useNiklTheme } from '@/theme';

const count = (n: number) => n.toLocaleString('en-IN');
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/**
 * One club in Explore's Clubs list: logo, name, what and where, followers and upcoming events,
 * and Follow. Tapping the club opens its page. `following` and `followers` already include this
 * phone's own taps.
 */
export const ClubRow = memo(function ClubRow({
  club,
  following,
  followers,
  onFollow,
}: {
  club: DirectoryClub;
  following: boolean;
  followers: number;
  onFollow: (club: DirectoryClub, on: boolean) => void;
}) {
  const t = useNiklTheme();
  const what = [club.kind ?? categoryLook(club.category).name, club.area].filter(Boolean).join(' · ');
  const stats = [plural(followers, 'follower', 'followers'), club.upcoming_events > 0 ? plural(club.upcoming_events, 'upcoming event', 'upcoming events') : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => router.push(`/club/${encodeURIComponent(club.handle)}`)}
        accessibilityRole="link"
        accessibilityLabel={[club.name, club.verified ? 'verified' : null, what, stats].filter(Boolean).join(', ')}
        accessibilityHint="Opens the club’s page"
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.7 : 1 }]}>
        <ClubAvatar name={club.name} logoUrl={club.logo_url} category={club.category} size={52} />
        <View style={styles.text}>
          <View style={styles.nameRow}>
            <T style={styles.name} numberOfLines={1}>
              {club.name}
            </T>
            {club.verified && <VerifiedTick size={14} />}
          </View>
          {what ? (
            <T variant="muted" numberOfLines={1}>
              {what}
            </T>
          ) : null}
          <T variant="small" numberOfLines={1} style={{ color: t.muted }}>
            {stats}
          </T>
        </View>
      </Pressable>
      <FollowButton following={following} name={club.name} size="sm" onPress={() => onFollow(club, !following)} />
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget + space.lg },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
  text: { flex: 1, minWidth: 0, gap: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  name: { fontWeight: '700', flexShrink: 1 },
});
