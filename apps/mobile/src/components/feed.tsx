import { useRef, useState } from 'react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { Icon, ICONS } from '@/components/icon';
import { ClubAvatar, FollowButton, PersonAvatar, VerifiedTick } from '@/components/social';
import { Button } from '@/components/ui';
import { categoryLook } from '@/lib/explore';
import type { Me, SuggestedClub } from '@/lib/feed';
import { postPhotoUrl, useSocial } from '@/lib/social';
import { ringFor, type StoryGroup } from '@/lib/stories';
import { fontSize, radius, space, useNiklTheme } from '@/theme';

export function openClub(handle: string) {
  router.push({ pathname: '/club/[handle]', params: { handle } });
}

export function openPerson(username: string) {
  router.push({ pathname: '/u/[username]', params: { username } });
}

export function openEvent(slug: string) {
  router.push({ pathname: '/event/[slug]', params: { slug } });
}

/** Opens the story viewer at one author's stories (key "club:<id>" or "user:<id>"). */
export function openStories(author: string) {
  router.push({ pathname: '/stories', params: { author } });
}

/** Story circles: big and easy to tap, like Instagram (founder's request, 27 Nov 2026). */
const STORY_SIZE = 74;

/**
 * The stories row: "Your plans" first (signed in), then one ring per author with live stories.
 * Accent ring while any of their stories is new to you, grey once you've seen them all.
 */
export function StoriesRow({ groups, seen, me, signedIn }: { groups: StoryGroup[]; seen: ReadonlySet<string>; me: Me | null; signedIn: boolean }) {
  const t = useNiklTheme();
  const mine = groups.find((g) => g.mine) ?? null;
  const others = groups.filter((g) => !g.mine);
  if (!signedIn && others.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.storiesScroll, { borderBottomColor: t.hair }]}
      contentContainerStyle={styles.stories}>
      {signedIn && <YourPlansBubble me={me} group={mine} seen={seen} />}
      {others.map((g) => {
        const ring = ringFor(g, seen);
        return (
          <Pressable
            key={g.key}
            onPress={() => openStories(g.key)}
            accessibilityRole="button"
            accessibilityLabel={`${g.name}${g.verified ? ', verified' : ''}. ${ring === 'unseen' ? 'New story' : 'Story, seen'}`}
            accessibilityHint="Opens the story"
            style={({ pressed }) => [styles.story, { opacity: pressed ? 0.8 : 1 }]}>
            {g.authorType === 'club' ? (
              <ClubAvatar name={g.name} logoUrl={g.avatarUrl} category={g.category ?? 'other'} size={STORY_SIZE} ring={ring} />
            ) : (
              <PersonAvatar name={g.name} avatarUrl={g.avatarUrl} seed={g.authorId} size={STORY_SIZE} ring={ring} />
            )}
            <Text style={[styles.storyName, { color: ring === 'unseen' ? t.ink : t.muted }]} numberOfLines={1}>
              {g.handle}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * Your own bubble: tap it to see your stories (or share your plans when you have none); the + is
 * always there to add another (up to 10 a day), like Instagram.
 */
function YourPlansBubble({ me, group, seen }: { me: Me | null; group: StoryGroup | null; seen: ReadonlySet<string> }) {
  const t = useNiklTheme();
  const name = me?.name ?? me?.username ?? 'You';
  const addPlan = () => router.push('/create/plan');
  return (
    <View style={styles.story}>
      <Pressable
        onPress={() => (group ? openStories(group.key) : addPlan())}
        accessibilityRole="button"
        accessibilityLabel={group ? 'Your plans. Your story' : 'Your plans. Share where you’re going'}
        accessibilityHint={group ? 'Opens your story' : 'Pick an event you’re going to and share it for 24 hours'}
        style={({ pressed }) => [styles.yourBubble, { opacity: pressed ? 0.8 : 1 }]}>
        <PersonAvatar name={name} avatarUrl={me?.avatar_url ?? null} seed={me?.id ?? 'me'} size={STORY_SIZE} ring={group ? ringFor(group, seen) : false} />
        <Text style={[styles.storyName, { color: t.ink }]} numberOfLines={1}>
          Your plans
        </Text>
      </Pressable>
      {group && (
        <Pressable
          onPress={addPlan}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Add to your plans"
          accessibilityHint="Share another event you’re going to"
          style={({ pressed }) => [styles.plus, { backgroundColor: t.accent, borderColor: t.app, opacity: pressed ? 0.8 : 1 }]}>
          <Icon name={ICONS.add} size={16} color={t.onAccent} />
        </Pressable>
      )}
      {!group && (
        <View pointerEvents="none" style={[styles.plus, { backgroundColor: t.accent, borderColor: t.app }]}>
          <Icon name={ICONS.add} size={16} color={t.onAccent} />
        </View>
      )}
    </View>
  );
}

/** A person's photos, side by side: swipe between them. One photo is just the photo. */
export function PhotoCarousel({ paths, recyclingKey, label }: { paths: string[]; recyclingKey: string; label: string }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const urls = paths.map(postPhotoUrl).filter((u): u is string => u !== null);
  if (urls.length === 0) return null;
  if (urls.length === 1) {
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={label}>
        <Image source={{ uri: urls[0] }} style={styles.media} contentFit="cover" transition={150} recyclingKey={recyclingKey} cachePolicy="memory-disk" />
      </View>
    );
  }
  const show = (i: number) => {
    const next = Math.max(0, Math.min(urls.length - 1, i));
    scroller.current?.scrollTo({ x: next * width, animated: true });
    setIndex(next);
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`${label}, photo ${index + 1} of ${urls.length}`}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => show(e.nativeEvent.actionName === 'increment' ? index + 1 : index - 1)}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}>
        {urls.map((uri, i) => (
          <Image
            key={`${i}-${uri}`}
            source={{ uri }}
            style={[styles.media, { width }]}
            contentFit="cover"
            transition={150}
            recyclingKey={`${recyclingKey}-${i}`}
            cachePolicy="memory-disk"
          />
        ))}
      </ScrollView>
      <View style={styles.counter}>
        <Text style={styles.counterText}>
          {index + 1}/{urls.length}
        </Text>
      </View>
      <View style={styles.dots}>
        {urls.map((uri, i) => (
          <View key={`${i}-${uri}`} style={[styles.dot, { backgroundColor: i === index ? t.accent : t.line }]} />
        ))}
      </View>
    </View>
  );
}

/**
 * A small status pill on your own posts and stories that only you can see for now ("Hidden for now"
 * after reports, or "Removed"). Posts and stories go live straight away (DECISIONS.md P48).
 */
export function ReviewPill({ label = 'Hidden for now' }: { label?: string }) {
  const t = useNiklTheme();
  return (
    <View style={[styles.pill, { backgroundColor: t.surface2 }]}>
      <Text style={[styles.pillText, { color: t.warn }]}>{label}</Text>
    </View>
  );
}

/** "Clubs you might like": a sideways rail of clubs with a Follow button each. */
export function SuggestedClubs({ clubs, fetchedAt }: { clubs: SuggestedClub[]; fetchedAt: number }) {
  const t = useNiklTheme();
  const social = useSocial();
  if (clubs.length === 0) return null;
  return (
    <View style={styles.sugg}>
      <Text style={[styles.suggTitle, { color: t.ink }]} accessibilityRole="header">
        Clubs you might like
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
        {clubs.map((c) => {
          // Everything suggested is a club you didn't follow when the list loaded.
          const following = social.isFollowing(c.club_id, false, fetchedAt);
          const kind = c.kind ?? categoryLook(c.category).name;
          return (
            <View key={c.club_id} style={[styles.card, { borderColor: t.line }]}>
              <Pressable
                onPress={() => openClub(c.handle)}
                accessibilityRole="button"
                accessibilityLabel={`${c.name}${c.verified ? ', verified' : ''}, ${kind}`}
                accessibilityHint="Opens the club’s profile"
                style={({ pressed }) => [styles.cardMain, { opacity: pressed ? 0.8 : 1 }]}>
                <ClubAvatar name={c.name} logoUrl={c.logo_url} category={c.category} size={64} />
                <View style={styles.nameRow}>
                  <Text style={[styles.cardHandle, { color: t.ink }]} numberOfLines={1}>
                    {c.handle}
                  </Text>
                  {c.verified && <VerifiedTick />}
                </View>
                <Text style={[styles.cardKind, { color: t.muted }]} numberOfLines={1}>
                  {kind}
                </Text>
              </Pressable>
              <FollowButton size="sm" block following={following} name={c.name} onPress={() => social.setFollow(c.club_id, !following)} />
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** The end of Home's events. */
export function CaughtUp() {
  const t = useNiklTheme();
  return (
    <View style={styles.caught}>
      <View style={[styles.ok, { backgroundColor: t.surface2 }]} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name={ICONS.check} size={26} />
      </View>
      <Text style={[styles.caughtTitle, { color: t.ink }]} accessibilityRole="header">
        That’s everything coming up
      </Text>
      <Text style={[styles.caughtBody, { color: t.muted }]}>New events show up here as clubs add them. Find more on the map in Explore.</Text>
      <View style={styles.caughtAction}>
        <Button label="Open Explore" kind="secondary" onPress={() => router.navigate('/explore')} />
      </View>
    </View>
  );
}

const PAD = space.md + 2;

const styles = StyleSheet.create({
  storiesScroll: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  stories: { gap: space.md, paddingHorizontal: PAD, paddingTop: space.xs, paddingBottom: space.md },
  story: { width: STORY_SIZE + 12, alignItems: 'center', gap: 6 },
  storyName: { fontSize: 12, maxWidth: STORY_SIZE + 12 },
  // On the bottom-right of your avatar (its frame is STORY_SIZE + 10 tall, centred in the bubble).
  plus: { position: 'absolute', top: STORY_SIZE + 10 - 28, right: 3, width: 26, height: 26, borderRadius: 13, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  yourBubble: { alignItems: 'center', gap: 6 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: '100%' },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  pillText: { fontSize: fontSize.xs, fontWeight: '700' },
  media: { width: '100%', aspectRatio: 4 / 5 },
  counter: { position: 'absolute', top: space.md, right: space.md, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 3 },
  counterText: { color: '#FFFFFF', fontSize: fontSize.sm, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 5, paddingTop: space.sm },
  dot: { width: 6, height: 6, borderRadius: 3 },
  sugg: { paddingTop: space.md, paddingBottom: space.md },
  suggTitle: { fontSize: fontSize.md + 1, fontWeight: '700', paddingHorizontal: space.lg, paddingBottom: space.sm + 2 },
  rail: { gap: space.sm + 2, paddingHorizontal: space.lg },
  card: { width: 152, borderWidth: 1, borderRadius: radius.md + 2, paddingTop: space.lg, paddingHorizontal: space.sm + 2, paddingBottom: space.md, gap: space.sm, alignItems: 'center' },
  cardMain: { alignSelf: 'stretch', alignItems: 'center', gap: 4 },
  cardHandle: { fontSize: fontSize.md - 0.5, fontWeight: '700', flexShrink: 1 },
  cardKind: { fontSize: fontSize.sm - 0.5 },
  caught: { alignItems: 'center', gap: space.sm, paddingHorizontal: space.xxl, paddingTop: space.xl + 4, paddingBottom: space.xxl },
  ok: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  caughtTitle: { fontSize: fontSize.lg, fontWeight: '700', textAlign: 'center' },
  caughtBody: { fontSize: fontSize.md, textAlign: 'center', lineHeight: 20 },
  caughtAction: { alignSelf: 'stretch', marginTop: space.xs },
});
