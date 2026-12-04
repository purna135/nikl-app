import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TintName } from '@nikl/tokens';
import { ICONS, Icon as NiklIcon } from '@/components/icon';
import { categoryLook } from '@/lib/explore';
import { personPhotoUrl } from '@/lib/social';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** Up to two initials: "Clay & Chai Studio" → "CC". */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => w.length > 0 && !/^[&+\-–—·|/,.]/.test(w));
  return (words.slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase();
}

/** A story ring around an avatar: accent while there are stories you haven't seen, grey once you've seen them all. */
export type StoryRing = boolean | 'unseen' | 'seen';

/** A round photo or initials, with an optional story ring. Ringed or not, it takes the same space. */
function AvatarFrame({ size, ring, photoUrl, initialsText, tint }: { size: number; ring: StoryRing; photoUrl: string | null; initialsText: string; tint: TintName }) {
  const t = useNiklTheme();
  const gap = size >= 56 ? 3 : 2;
  const face = (
    <View style={[styles.face, { width: size, height: size, borderRadius: size / 2, backgroundColor: photoUrl ? t.surface2 : t.tints[tint] }]}>
      {photoUrl ? (
        // Avatars are small and repeat down lists: keep them in memory as well as on disk.
        <Image source={{ uri: photoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={photoUrl} cachePolicy="memory-disk" />
      ) : (
        <Text style={[styles.initials, { color: t.onTint, fontSize: Math.round(size * 0.34) }]}>{initialsText}</Text>
      )}
    </View>
  );
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {ring ? (
        <View style={[styles.ring, { backgroundColor: ring === 'seen' ? t.line : t.accent, borderRadius: size }]}>
          <View style={{ borderWidth: gap, borderColor: t.app, borderRadius: size }}>{face}</View>
        </View>
      ) : (
        <View style={{ padding: 2 + gap }}>{face}</View>
      )}
    </View>
  );
}

/** A club's round logo, or its initials on the soft tint of its category. */
export function ClubAvatar({
  name,
  logoUrl,
  category,
  size,
  ring = false,
}: {
  name: string;
  logoUrl: string | null;
  category: string;
  size: number;
  ring?: StoryRing;
}) {
  return <AvatarFrame size={size} ring={ring} photoUrl={logoUrl} initialsText={initials(name)} tint={categoryLook(category).tint} />;
}

const PERSON_TINTS: TintName[] = ['pink', 'sun', 'mint', 'sky', 'tang', 'grape'];

/** Same person, same colour: a tint picked from their id. */
function personTint(seed: string): TintName {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return PERSON_TINTS[hash % PERSON_TINTS.length]!;
}

/** A person's round photo (only from Nikl's own storage), or their initials on a soft tint. */
export function PersonAvatar({
  name,
  avatarUrl,
  seed,
  size,
  ring = false,
}: {
  name: string;
  avatarUrl: string | null;
  /** Their user id, so the tint stays the same everywhere. */
  seed: string;
  size: number;
  ring?: StoryRing;
}) {
  return <AvatarFrame size={size} ring={ring} photoUrl={personPhotoUrl(avatarUrl)} initialsText={initials(name)} tint={personTint(seed)} />;
}

/** The small ink tick next to verified clubs. */
export function VerifiedTick({ size = 14 }: { size?: number }) {
  const t = useNiklTheme();
  return (
    <View
      style={[styles.tick, { width: size, height: size, borderRadius: size / 2, backgroundColor: t.ink }]}
      accessible
      accessibilityLabel="Verified club">
      <NiklIcon name={ICONS.check} color={t.app} size={Math.round(size * 0.72)} />
    </View>
  );
}

const SMALL_HEIGHT = 34;
const smallSlop = (touchTarget - SMALL_HEIGHT) / 2;

/**
 * Follow / Following. Accent when you can follow, quiet once you do. `name` is the club or person.
 * `label` replaces "Follow" (e.g. "Follow back").
 */
export function FollowButton({
  following,
  onPress,
  name,
  size = 'md',
  label = 'Follow',
}: {
  following: boolean;
  onPress: () => void;
  name: string;
  size?: 'sm' | 'md';
  label?: string;
}) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={size === 'sm' ? { top: smallSlop, bottom: smallSlop } : undefined}
      accessibilityRole="togglebutton"
      accessibilityLabel={`${label} ${name}`}
      accessibilityState={{ checked: following }}
      style={({ pressed }) => [
        size === 'sm' ? styles.followSm : styles.followMd,
        // Ink, not the accent: pink is kept for Book (founder, 4 Dec 2026; D13).
        { backgroundColor: following ? t.surface2 : t.ink, opacity: pressed ? 0.85 : 1 },
      ]}>
      <Text style={[styles.followText, size === 'sm' && styles.followTextSm, { color: following ? t.ink : t.app }]}>
        {following ? 'Following' : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  face: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initials: { fontWeight: '700' },
  ring: { padding: 2 },
  tick: { alignItems: 'center', justifyContent: 'center' },
  followSm: { minHeight: SMALL_HEIGHT, paddingVertical: 4, borderRadius: radius.sm + 1, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  followMd: { minHeight: touchTarget, borderRadius: radius.md, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
  followText: { fontSize: fontSize.md + 1, fontWeight: '600' },
  followTextSm: { fontSize: fontSize.md - 1 },
  small: { minHeight: SMALL_HEIGHT, paddingVertical: 4, borderRadius: radius.sm + 1, paddingHorizontal: space.md + 2, alignItems: 'center', justifyContent: 'center' },
});
