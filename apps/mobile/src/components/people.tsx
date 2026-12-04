import type { ReactNode } from 'react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { categoryById, formatCount } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { openFollowList } from '@/components/follow-list';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { PersonAvatar } from '@/components/social';
import { T } from '@/components/ui';
import { openMoment } from '@/lib/activity';
import { postPhotoPaths, type PersonPost, type PersonProfile } from '@/lib/people';
import type { MyMoment } from '@/lib/profile';
import { postPhotoUrl } from '@/lib/social';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** The gap between grid tiles (posts and Moments). */
export const GRID_GAP = 2;

function openPost(id: string) {
  router.push({ pathname: '/post/[id]', params: { id } });
}

/** A count under the photo. With `onPress` (followers, following) it opens the list. */
export function Stat({ value, label, spoken, onPress, hint }: { value: string; label: string; spoken?: string; onPress?: () => void; hint?: string }) {
  const t = useNiklTheme();
  const inner = (
    <>
      <Text style={[styles.statValue, { color: t.ink }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: t.muted }]}>{label}</Text>
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.stat} accessible accessibilityLabel={spoken ?? `${value} ${label}`}>
        {inner}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken ?? `${value} ${label}`}
      accessibilityHint={hint}
      style={({ pressed }) => [styles.stat, styles.statTap, { opacity: pressed ? 0.6 : 1 }]}>
      {inner}
    </Pressable>
  );
}

/**
 * The top of a person's profile, like Instagram (founder, 4 Dec 2026): the photo, and beside it
 * the name, @username · area and posts / followers / following sharing that width; then the bio,
 * `about` (interests) and `children` (Follow, Edit). `followers` includes this phone's own follow tap.
 */
export function ProfileHeader({
  profile,
  posts,
  followers,
  about,
  children,
}: {
  profile: PersonProfile;
  posts: number;
  followers: number;
  /** Under the bio (your interests, Add a bio). */
  about?: ReactNode;
  children?: ReactNode;
}) {
  const t = useNiklTheme();
  const name = profile.name ?? profile.username;
  return (
    <View style={styles.head}>
      <View style={styles.profRow}>
        <PersonAvatar name={name} avatarUrl={profile.avatar_url} seed={profile.user_id} size={84} />
        <View style={styles.profSide}>
          <View>
            <Text style={[styles.name, { color: t.ink }]} numberOfLines={1} accessibilityRole="header">
              {name}
            </Text>
            <Text style={[styles.handle, { color: t.muted }]} numberOfLines={1}>
              {[`@${profile.username}`, profile.area].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <View style={styles.stats}>
            <Stat value={formatCount(posts)} label={posts === 1 ? 'post' : 'posts'} spoken={`${posts} ${posts === 1 ? 'post' : 'posts'}`} />
            <Stat
              value={formatCount(followers)}
              label={followers === 1 ? 'follower' : 'followers'}
              spoken={`${followers} ${followers === 1 ? 'follower' : 'followers'}`}
              hint="Opens the list of followers"
              onPress={() => openFollowList('user', profile.username, 'followers')}
            />
            <Stat
              value={formatCount(profile.following)}
              label="following"
              spoken={`Following ${profile.following}`}
              hint="Opens the list of people and clubs followed"
              onPress={() => openFollowList('user', profile.username, 'following')}
            />
          </View>
        </View>
      </View>
      {profile.bio ? <T style={styles.bioText}>{profile.bio}</T> : null}
      {about}
      {children}
    </View>
  );
}

/**
 * What happened to one of your own posts, for the badge on its tile. Posts go live straight away
 * (DECISIONS.md P48); a post enough people reported is hidden until Nikl looks.
 */
function statusBadge(post: PersonPost): { text: string; tone: 'warn' | 'bad' } | null {
  if (post.moderation_status === 'flagged') return { text: 'Hidden for now', tone: 'warn' };
  if (post.moderation_status === 'rejected') return { text: 'Removed', tone: 'bad' };
  return null;
}

/** What you're into (from profile set-up): small chips; each opens Explore on that category. */
export function Interests({ ids }: { ids: string[] }) {
  const t = useNiklTheme();
  const shown = ids.map((id) => categoryById(id)).filter((c): c is NonNullable<ReturnType<typeof categoryById>> => c !== undefined);
  if (shown.length === 0) return null;
  return (
    <View style={styles.interests} accessibilityLabel={`Into ${shown.map((c) => c.name).join(', ')}`}>
      {shown.map((c) => (
        <Pressable
          key={c.id}
          onPress={() => router.navigate({ pathname: '/explore', params: { category: c.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${c.name}. Opens Explore`}
          style={({ pressed }) => [styles.interest, { backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={[styles.interestText, { color: t.ink }]}>{`${c.emoji} ${c.short}`}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * A button under a profile's header (Edit profile, Your tickets, Follow), sharing the width with
 * the others in its row. `tone` "ink" is the main action (Follow); "quiet" the rest.
 */
export function ProfileAction({
  icon,
  label,
  onPress,
  tone = 'quiet',
  toggled,
  spoken,
}: {
  icon?: IconName;
  label: string;
  onPress: () => void;
  tone?: 'quiet' | 'ink';
  /** For toggles (Follow / Following): read out as on or off. */
  toggled?: boolean;
  spoken?: string;
}) {
  const t = useNiklTheme();
  const ink = tone === 'ink';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={toggled === undefined ? 'button' : 'togglebutton'}
      accessibilityState={toggled === undefined ? undefined : { checked: toggled }}
      accessibilityLabel={spoken ?? label}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => [styles.action, { backgroundColor: ink ? t.ink : t.surface2, opacity: pressed ? 0.75 : 1 }]}>
      {icon && <Icon name={icon} size={15} color={ink ? t.app : t.ink} />}
      <Text style={[styles.actionText, { color: ink ? t.app : t.ink }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The row the profile buttons share. */
export function ProfileActions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

function momentNote(m: MyMoment): string | null {
  if (m.moderation_status === 'rejected') return 'Removed';
  if (m.moderation_status === 'flagged') return 'Hidden for now';
  if (m.status === 'failed') return 'Didn’t upload';
  if (m.status !== 'ready') return 'Preparing…';
  return null;
}

function MomentTile({ moment, width }: { moment: MyMoment; width: number }) {
  const t = useNiklTheme();
  const note = momentNote(moment);
  const ready = moment.status === 'ready' && moment.moderation_status !== 'rejected';
  const label = [moment.caption?.trim() || 'Moment', note].filter(Boolean).join(', ');
  const tile = (
    <>
      {moment.thumbnail_url ? (
        <Image source={{ uri: moment.thumbnail_url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={moment.moment_id} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.momentEmpty]}>
          <Icon name={ICONS.video} size={26} color={t.muted} />
        </View>
      )}
      {note ? (
        <View style={styles.momentNote}>
          <Text style={styles.momentNoteText}>{note}</Text>
        </View>
      ) : (
        <View style={styles.momentPlay}>
          <Icon name={ICONS.play} size={14} color="#FFFFFF" />
        </View>
      )}
    </>
  );
  const box = { width, height: Math.round((width * 16) / 9), backgroundColor: t.surface2 };
  if (!ready) {
    return (
      <View style={box} accessible accessibilityLabel={label}>
        {tile}
      </View>
    );
  }
  return (
    <Pressable
      onPress={() => openMoment(moment.moment_id)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Plays the Moment"
      style={({ pressed }) => [box, { opacity: pressed ? 0.85 : 1 }]}>
      {tile}
    </Pressable>
  );
}

/**
 * Moments (short videos), three to a row, tall like the videos. On your own profile `onNew` adds a
 * "+" tile first, and ones still being prepared or removed say so.
 */
export function MomentGrid({ moments, width, onNew }: { moments: MyMoment[]; width: number; onNew?: () => void }) {
  const size = Math.floor((width - GRID_GAP * 2) / 3);
  return (
    <View style={styles.grid}>
      {onNew && <NewTile size={size} height={Math.round((size * 16) / 9)} label="New Moment" onPress={onNew} />}
      {moments.map((m) => (
        <MomentTile key={m.moment_id} moment={m} width={size} />
      ))}
    </View>
  );
}

/** The first tile of your own grid: a quiet "+" to add another (a post, a Moment). */
export function NewTile({ size, height, label, onPress }: { size: number; height?: number; label: string; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.newTile, { width: size, height: height ?? size, backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.newIcon, { borderColor: t.line }]}>
        <Icon name={ICONS.add} size={26} color={t.ink} />
      </View>
      <Text style={[styles.newText, { color: t.muted }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * A person's posts, three to a row. On your own profile (`own`), reported posts say "Hidden for
 * now" and removed ones say "Removed" with Nikl's reason underneath, and `onNew` adds a "+" tile first.
 */
export function PersonPostGrid({ posts, width, own = false, onNew }: { posts: PersonPost[]; width: number; own?: boolean; onNew?: () => void }) {
  const t = useNiklTheme();
  const size = Math.floor((width - GRID_GAP * 2) / 3);
  const removed = own ? posts.filter((p) => p.moderation_status === 'rejected') : [];

  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.grid}>
        {onNew && <NewTile size={size} label="New post" onPress={onNew} />}
        {posts.map((post) => {
          const paths = postPhotoPaths(post);
          // A removed post's photos were deleted by Nikl, so don't try to show them.
          const photo = post.moderation_status === 'rejected' ? null : postPhotoUrl(paths[0]);
          const event = post.events;
          const badge = own ? statusBadge(post) : null;
          const label = [
            post.caption?.trim() || (event ? `Post about ${event.title}` : 'Post'),
            paths.length > 1 ? `${paths.length} photos` : null,
            post.visibility === 'friends' ? 'Friends only' : null,
            badge?.text,
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <Pressable
              key={post.id}
              onPress={() => openPost(post.id)}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint="Opens the post"
              style={({ pressed }) => [{ width: size, height: size, opacity: pressed ? 0.85 : 1, backgroundColor: t.surface2 }]}>
              {photo ? (
                <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={post.id} cachePolicy="memory-disk" />
              ) : event ? (
                <PosterTile posterUrl={event.poster_url} category={event.category} emojiSize={28} recyclingKey={post.id} style={StyleSheet.absoluteFill} />
              ) : null}
              {paths.length > 1 && (
                <View style={styles.multi} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Icon name="copy" size={16} color="#FFFFFF" />
                </View>
              )}
              {badge && (
                <View style={[styles.badge, { backgroundColor: badge.tone === 'bad' ? t.like : 'rgba(0,0,0,0.6)' }]}>
                  <Text style={styles.badgeText}>{badge.text}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
      {removed.map((post) => (
        <Text key={post.id} style={[styles.removed, { color: t.muted }]}>
          <Text style={{ color: t.like, fontWeight: '700' }}>Removed: </Text>
          {post.moderation_note ?? 'It broke the community guidelines.'}
          {post.caption ? ` (“${post.caption.trim().slice(0, 40)}${post.caption.trim().length > 40 ? '…' : ''}”)` : ''}
        </Text>
      ))}
    </View>
  );
}

/**
 * Icon tabs under a profile header (posts, Moments, passport, saved), like Instagram. The current
 * tab is underlined and its icon filled.
 */
export function ProfileTabs<K extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: K; label: string; icon: IconName; iconOn: IconName }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const t = useNiklTheme();
  return (
    <View style={[styles.tabs, { borderBottomColor: t.hair }]} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const on = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [styles.tab, { borderBottomColor: on ? t.ink : 'transparent', opacity: pressed ? 0.6 : 1 }]}>
            <Icon name={on ? tab.iconOn : tab.icon} size={24} color={on ? t.ink : t.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: touchTarget + 4, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 1.5 },
  head: { gap: space.md },
  profRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  profSide: { flex: 1, minWidth: 0, gap: space.xs },
  name: { fontSize: fontSize.lg + 2, fontWeight: '800', letterSpacing: -0.3 },
  handle: { fontSize: fontSize.sm + 0.5 },
  stats: { flexDirection: 'row' },
  stat: { flex: 1, alignItems: 'flex-start', minHeight: touchTarget - 4, justifyContent: 'center' },
  statTap: {},
  statValue: { fontSize: fontSize.lg + 1, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: fontSize.sm },
  bioText: { lineHeight: 21 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  multi: { position: 'absolute', top: 6, right: 6 },
  badge: { position: 'absolute', left: 4, right: 4, bottom: 4, borderRadius: radius.sm, paddingVertical: 3, alignItems: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: fontSize.xs, fontWeight: '700' },
  removed: { fontSize: fontSize.sm, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.md },
  actionText: { fontSize: fontSize.sm + 0.5, fontWeight: '700' },
  interests: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  interest: { borderRadius: radius.pill, paddingHorizontal: space.sm + 2, paddingVertical: 5 },
  interestText: { fontSize: fontSize.sm, fontWeight: '600' },
  momentEmpty: { alignItems: 'center', justifyContent: 'center' },
  momentNote: { position: 'absolute', left: 4, right: 4, bottom: 4, borderRadius: radius.sm, paddingVertical: 3, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
  momentNoteText: { color: '#FFFFFF', fontSize: fontSize.xs, fontWeight: '700' },
  momentPlay: { position: 'absolute', top: 6, right: 6 },
  newTile: { alignItems: 'center', justifyContent: 'center', gap: space.xs },
  newIcon: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  newText: { fontSize: fontSize.sm, fontWeight: '600' },
});
