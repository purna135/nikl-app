import { useCallback, useState } from 'react';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { formatTimeAgo } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import { TextButton } from '@/components/event-form/form-bits';
import { OrganizeScreen, organizeStyles, Pill, type PillTone } from '@/components/organize/frame';
import { EmptyState } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { showDialog } from '@/lib/dialog';
import { showFlash } from '@/lib/flash';
import { useFocusData } from '@/lib/focus-data';
import { deleteClubPost, deleteClubStory, fetchClubContent, OrganizerError, type ClubContentPost, type ClubContentStory } from '@/lib/organizer';
import { postPhotoUrl } from '@/lib/social';
import { radius, space, useNiklTheme } from '@/theme';

/** What Nikl did with a post or story, for its label. Posts go live straight away (P48). */
function statusOf(moderation: string): { label: string; tone: PillTone } {
  if (moderation === 'rejected') return { label: 'Removed by Nikl', tone: 'bad' };
  if (moderation === 'flagged') return { label: 'Hidden after reports', tone: 'warn' };
  if (moderation === 'pending') return { label: 'Being checked', tone: 'warn' };
  return { label: 'Live', tone: 'good' };
}

const OFFLINE = 'Couldn’t reach Nikl. Check your internet connection and try again.';

/**
 * Your club's posts and live stories (founder, 4 Dec 2026; D21), like the website's list: each with
 * its status ("Live", "Hidden after reports", "Removed by Nikl" with the reason) and likes, and
 * Delete. New posts and stories are made from Post and Story on the club's home.
 */
export default function ClubContentScreen() {
  const t = useNiklTheme();
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  const { clubs } = useActingAs();
  const club = clubs.find((c) => c.id === clubId) ?? null;
  const load = useCallback(() => fetchClubContent(clubId ?? ''), [clubId]);
  const content = useFocusData(clubId ? `club-home:content:${clubId}` : null, load);
  const [busy, setBusy] = useState<string | null>(null);

  const remove = (what: 'post' | 'story', id: string, action: () => Promise<void>) =>
    showDialog(what === 'post' ? 'Delete this post?' : 'Delete this story?', 'It’s removed for everyone, with its photos. This can’t be undone.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy(id);
          try {
            await action();
            showFlash(what === 'post' ? 'Post deleted' : 'Story deleted');
            await content.refresh();
          } catch (e) {
            showDialog('Couldn’t delete it', e instanceof OrganizerError ? e.message : OFFLINE);
          }
          setBusy(null);
        },
      },
    ]);

  let body;
  if (content.loading) {
    body = <ActivityIndicator color={t.muted} style={{ marginVertical: space.lg }} accessibilityLabel="Loading posts and stories" />;
  } else if (!content.data) {
    body = <EmptyState emoji="📡" title="Couldn’t load your posts" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: content.refresh }} />;
  } else if (content.data.posts.length === 0 && content.data.stories.length === 0) {
    body = (
      <EmptyState
        emoji="📸"
        title="No posts yet"
        body="Share photos from your events, or a story for the next 24 hours. Your followers see them on Home and Moments."
        action={{ label: 'New post', onPress: () => router.push('/create/post') }}
      />
    );
  } else {
    const { posts, stories } = content.data;
    body = (
      <>
        {stories.length > 0 && (
          <View style={organizeStyles.section}>
            <Text style={[organizeStyles.sectionTitle, { color: t.ink }]} accessibilityRole="header">{`Live stories · ${stories.length}`}</Text>
            {stories.map((s) => (
              <StoryRow key={s.id} story={s} now={content.fetchedAt ?? 0} busy={busy === s.id} onDelete={() => remove('story', s.id, () => deleteClubStory(s))} />
            ))}
          </View>
        )}
        {posts.length > 0 && (
          <View style={organizeStyles.section}>
            <Text style={[organizeStyles.sectionTitle, { color: t.ink }]} accessibilityRole="header">{`Posts · ${posts.length}`}</Text>
            {posts.map((p) => (
              <PostRow key={p.id} post={p} busy={busy === p.id} onDelete={() => remove('post', p.id, () => deleteClubPost(p))} />
            ))}
          </View>
        )}
      </>
    );
  }

  return (
    <OrganizeScreen
      title="Posts and stories"
      sub={club?.name}
      refreshControl={<RefreshControl refreshing={content.refreshing} onRefresh={content.refresh} tintColor={t.muted} colors={[t.accent]} />}>
      {body}
    </OrganizeScreen>
  );
}

function Thumb({ photo, event, id }: { photo: string | null; event: { poster_url: string | null; category: string } | null; id: string }) {
  const t = useNiklTheme();
  if (photo) return <Image source={{ uri: photo }} style={styles.thumb} contentFit="cover" recyclingKey={id} cachePolicy="memory-disk" />;
  if (event) return <PosterTile posterUrl={event.poster_url} category={event.category} emojiSize={20} recyclingKey={id} style={styles.thumb} />;
  return <View style={[styles.thumb, { backgroundColor: t.surface2 }]} />;
}

function PostRow({ post: p, busy, onDelete }: { post: ClubContentPost; busy: boolean; onDelete: () => void }) {
  const t = useNiklTheme();
  const status = statusOf(p.moderation_status);
  const first = [...p.post_media].sort((a, b) => a.position - b.position)[0];
  const title = p.caption?.trim() || p.events?.title || 'Post';
  return (
    <View style={[styles.row, { borderBottomColor: t.hair }]}>
      <Pressable
        onPress={() => router.push({ pathname: '/post/[id]', params: { id: p.id } })}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${status.label}. ${p.likes} likes`}
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.75 : 1 }]}>
        <Thumb photo={postPhotoUrl(first?.url)} event={p.events} id={p.id} />
        <View style={organizeStyles.rowMain}>
          <Text style={[organizeStyles.rowTitle, { color: t.ink }]} numberOfLines={2}>
            {title}
          </Text>
          <Text style={[organizeStyles.rowSub, { color: t.muted }]}>{`${formatTimeAgo(p.created_at)} · ${p.likes} ${p.likes === 1 ? 'like' : 'likes'}`}</Text>
          {p.moderation_status === 'rejected' && p.moderation_note ? <Text style={[organizeStyles.rowSub, { color: t.like }]}>{p.moderation_note}</Text> : null}
        </View>
      </Pressable>
      <View style={organizeStyles.rowSide}>
        <Pill tone={status.tone}>{status.label}</Pill>
        {busy ? <ActivityIndicator color={t.muted} /> : <TextButton label="Delete" a11y={`Delete the post “${title}”`} danger onPress={onDelete} />}
      </View>
    </View>
  );
}

function StoryRow({ story: s, now, busy, onDelete }: { story: ClubContentStory; now: number; busy: boolean; onDelete: () => void }) {
  const t = useNiklTheme();
  const status = statusOf(s.moderation_status);
  const title = s.events?.title ?? 'Story';
  const hoursLeft = Math.max(1, Math.round((new Date(s.expires_at).getTime() - now) / 3_600_000));
  return (
    <View style={[styles.row, { borderBottomColor: t.hair }]}>
      <View style={styles.main} accessible accessibilityLabel={`Story: ${title}. ${status.label}. Ends in ${hoursLeft} hours`}>
        <Thumb photo={postPhotoUrl(s.media_url)} event={s.events} id={s.id} />
        <View style={organizeStyles.rowMain}>
          <Text style={[organizeStyles.rowTitle, { color: t.ink }]} numberOfLines={2}>
            {title}
          </Text>
          <Text style={[organizeStyles.rowSub, { color: t.muted }]}>{`Ends in ${hoursLeft} ${hoursLeft === 1 ? 'hour' : 'hours'}`}</Text>
        </View>
      </View>
      <View style={organizeStyles.rowSide}>
        <Pill tone={status.tone}>{status.label}</Pill>
        {busy ? <ActivityIndicator color={t.muted} /> : <TextButton label="Delete" a11y={`Delete the story about ${title}`} danger onPress={onDelete} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minWidth: 0 },
  thumb: { width: 56, height: 56, borderRadius: radius.sm },
});
