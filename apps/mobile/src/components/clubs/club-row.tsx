import { memo } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, ICONS } from '@/components/icon';
import { ClubAvatar, FollowButton, VerifiedTick } from '@/components/social';
import type { DirectoryClub } from '@/lib/clubs';
import { categoryLook } from '@/lib/explore';
import { fontSize, space, touchTarget, useNiklTheme } from '@/theme';

/** "950", "1.2k", "12k": short, like Instagram. */
export function shortCount(n: number): string {
  if (n < 1000) return n.toLocaleString('en-IN');
  const k = n / 1000;
  return `${k < 10 ? Math.floor(k * 10) / 10 : Math.floor(k)}k`;
}

/**
 * One club in Explore's Clubs list (founder, 4 Dec 2026): logo, name and tick, what and where,
 * followers and upcoming events with small icons, and a Follow pill of one fixed width so the list
 * lines up. Tapping the club opens its page. `following` and `followers` already include this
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
  const look = categoryLook(club.category);
  const what = [club.kind ?? look.name, club.area].filter(Boolean).join(' · ');
  const label = [
    club.name,
    club.verified ? 'verified' : null,
    what,
    `${followers} ${followers === 1 ? 'follower' : 'followers'}`,
    club.upcoming_events > 0 ? `${club.upcoming_events} upcoming ${club.upcoming_events === 1 ? 'event' : 'events'}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={[styles.row, { borderBottomColor: t.hair }]}>
      <Pressable
        onPress={() => router.push(`/club/${encodeURIComponent(club.handle)}`)}
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityHint="Opens the club’s page"
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.7 : 1 }]}>
        <ClubAvatar name={club.name} logoUrl={club.logo_url} category={club.category} size={54} />
        <View style={styles.text}>
          <View style={styles.line}>
            <Text style={[styles.name, { color: t.ink }]} numberOfLines={1}>
              {club.name}
            </Text>
            {club.verified && <VerifiedTick size={14} />}
          </View>
          {what ? (
            <Text style={[styles.small, { color: t.muted }]} numberOfLines={1}>
              {`${look.emoji} ${what}`}
            </Text>
          ) : null}
          <View style={styles.line}>
            <Icon name={ICONS.people} size={13} color={t.muted} />
            <Text style={[styles.small, { color: t.muted }]}>{shortCount(followers)}</Text>
            {club.upcoming_events > 0 && (
              <>
                <Icon name={ICONS.calendar} size={13} color={t.accent} />
                <Text style={[styles.small, { color: t.accent, fontWeight: '600' }]}>
                  {club.upcoming_events} upcoming
                </Text>
              </>
            )}
          </View>
        </View>
      </Pressable>
      <FollowButton following={following} name={club.name} size="sm" onPress={() => onFollow(club, !following)} />
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touchTarget + space.xl, borderBottomWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  text: { flex: 1, minWidth: 0, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { fontSize: fontSize.md + 1, fontWeight: '700', flexShrink: 1 },
  small: { fontSize: fontSize.sm },
});
