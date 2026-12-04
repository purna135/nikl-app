import { useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { ComposerFrame, ComposerGate, composerStyles, EventChoice, leaveComposer, Section, Segmented } from '@/components/composer';
import { Icon, ICONS } from '@/components/icon';
import { ActingGate } from '@/components/organize/acting-gate';
import { PostingAs } from '@/components/organize/account-switcher';
import { ClubEventChoice } from '@/components/organize/club-event-choice';
import { Button } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { track } from '@/lib/analytics';
import { postableEvents, useClubHome } from '@/lib/club-home';
import { useExploreEvents } from '@/lib/explore';
import { invalidate } from '@/lib/focus-data';
import { markMomentsStale } from '@/lib/moments';
import { showFlash } from '@/lib/flash';
import { explainPickProblem, pickPhotos, removePhotos, uploadPhoto, type PickedPhoto } from '@/lib/media';
import { createClubPost, OrganizerError, type MyClub } from '@/lib/organizer';
import { friendlyMessage, OFFLINE, useSavedEventIds, useSocial } from '@/lib/social';
import { supabase } from '@/lib/supabase';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

const MAX_PHOTOS = 5;
const CAPTION_MAX = 2200;

type Audience = 'public' | 'friends';

/**
 * New post: 1–5 photos, a caption, an optional event you saved, and who can see it. While you're
 * using Nikl as one of your clubs (DECISIONS.md P47) it posts as the club instead: photos are
 * optional when there's an event or a caption, the event is one of the club's, and it goes to
 * the club's followers.
 */
export default function NewPostScreen() {
  return (
    <ComposerGate title="New post">
      {(userId) => (
        <ActingGate title="New post">
          <PostComposer userId={userId} />
        </ActingGate>
      )}
    </ComposerGate>
  );
}

function PostComposer({ userId }: { userId: string }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const saves = useSavedEventIds();
  const explore = useExploreEvents();
  const social = useSocial();
  const acting = useActingAs();
  const club = acting.club;
  const clubHome = useClubHome(club?.id ?? null);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [current, setCurrent] = useState(0);
  const [caption, setCaption] = useState('');
  // The tagged event belongs to whoever you're posting as; switching clears it.
  const asKey = club?.id ?? 'me';
  const [tagged, setTagged] = useState<{ as: string; id: string | null }>({ as: asKey, id: null });
  const eventId = tagged.as === asKey ? tagged.id : null;
  const setEventId = (id: string | null) => setTagged({ as: asKey, id });
  const [audience, setAudience] = useState<Audience>('public');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Only events you saved can be tagged (DECISIONS.md P7; booked events join in week 6).
  const saved = explore.rows.filter((e) => social.isSaved(e.event_id, saves.data?.has(e.event_id) ?? false, saves.fetchedAt));
  const clubEvents = club ? postableEvents(clubHome.data?.events ?? []) : [];
  const shown = photos[Math.min(current, photos.length - 1)];
  const dirty = photos.length > 0 || caption.trim().length > 0 || eventId !== null;
  // A club post needs something in it; a personal post needs a photo.
  const canPost = club ? photos.length > 0 || eventId !== null || caption.trim().length > 0 : photos.length > 0;

  async function addPhotos() {
    const result = await pickPhotos(MAX_PHOTOS - photos.length);
    if (result.status !== 'picked') return explainPickProblem(result);
    setPhotos((list) => [...list, ...result.photos].slice(0, MAX_PHOTOS));
    setCurrent(photos.length);
    setProblem(null);
  }

  function removePhoto(i: number) {
    setPhotos((list) => list.filter((_, j) => j !== i));
    setCurrent((c) => Math.max(0, c >= i ? c - 1 : c));
  }

  async function post() {
    if (!supabase || !canPost) return;
    if (club) return postAsClub(club);
    const client = supabase;
    setBusy(true);
    setProblem(null);
    const uploaded: string[] = [];
    try {
      for (let i = 0; i < photos.length; i++) {
        setStage(photos.length === 1 ? 'Uploading your photo…' : `Uploading photo ${i + 1} of ${photos.length}…`);
        uploaded.push(await uploadPhoto(client, userId, photos[i]!));
      }
    } catch {
      await removePhotos(client, userId, uploaded);
      setBusy(false);
      setStage(null);
      setProblem('Couldn’t upload your photos. Check your internet connection and try again.');
      return;
    }

    setStage('Posting…');
    let failed: string | null = null;
    let postId: string | null = null;
    try {
      const { data, error } = await client.rpc('create_user_post', {
        p_media_paths: uploaded,
        p_visibility: audience,
        ...(caption.trim() ? { p_caption: caption.trim() } : {}),
        ...(eventId ? { p_event_id: eventId } : {}),
      });
      if (error) failed = friendlyMessage(error);
      else postId = data;
    } catch {
      failed = OFFLINE;
    }
    if (failed || !postId) {
      await removePhotos(client, userId, uploaded);
      setBusy(false);
      setStage(null);
      setProblem(failed ?? OFFLINE);
      return;
    }

    // Posts go live straight away (DECISIONS.md P48). Only if Nikl turns on its emergency review
    // switch does a new post wait, so say so then.
    const { data: made } = await client.from('posts').select('moderation_status').eq('id', postId).maybeSingle();
    invalidate('home:', 'user:');
    markMomentsStale();
    track('post_created', { photos: uploaded.length, with_event: Boolean(eventId), friends_only: audience === 'friends' });
    showFlash(made && made.moderation_status !== 'approved' ? 'Posted. Others will see it shortly.' : 'Posted. Find it in Moments and on your profile.');
    leaveComposer();
  }

  /** Uploads the photos to your own folder, then posts them as the club. */
  async function postAsClub(as: MyClub) {
    if (!supabase) return;
    const client = supabase;
    setBusy(true);
    setProblem(null);
    const uploaded: string[] = [];
    try {
      for (let i = 0; i < photos.length; i++) {
        setStage(photos.length === 1 ? 'Uploading your photo…' : `Uploading photo ${i + 1} of ${photos.length}…`);
        uploaded.push(await uploadPhoto(client, userId, photos[i]!));
      }
    } catch {
      await removePhotos(client, userId, uploaded);
      setBusy(false);
      setStage(null);
      setProblem('Couldn’t upload your photos. Check your internet connection and try again.');
      return;
    }
    setStage('Posting…');
    try {
      await createClubPost(as.id, { caption, eventId, mediaPaths: uploaded });
    } catch (e) {
      await removePhotos(client, userId, uploaded);
      setBusy(false);
      setStage(null);
      setProblem(e instanceof OrganizerError ? e.message : OFFLINE);
      return;
    }
    invalidate('home:');
    markMomentsStale();
    track('post_created', { photos: uploaded.length, with_event: Boolean(eventId), as_club: true });
    showFlash(as.review_status === 'approved' ? `Posted as ${as.name}.` : `Posted. It shows in your followers’ feed once Nikl approves ${as.name}.`);
    leaveComposer();
  }

  let buttonLabel = 'Post';
  if (!canPost) buttonLabel = club ? 'Add a photo, an event or a caption' : 'Add a photo to post';

  const footer = (
    <>
      {stage && <Text style={[composerStyles.stage, { color: t.muted }]}>{stage}</Text>}
      {problem && (
        <Text style={[composerStyles.error, { color: t.like }]} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      )}
      <Button label={buttonLabel} onPress={post} disabled={!canPost} busy={busy} />
    </>
  );

  return (
    <ComposerFrame title="New post" dirty={dirty} busy={busy} footer={footer}>
      <PostingAs state={acting} dirty={false} />
      {shown ? (
        <View>
          <Image source={{ uri: shown.uri }} style={[styles.preview, { borderRadius: radius.lg }]} contentFit="cover" accessibilityLabel={`Photo ${current + 1} of ${photos.length}`} />
          <Pressable
            onPress={() => removePhoto(Math.min(current, photos.length - 1))}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Remove this photo"
            style={styles.remove}>
            <View style={styles.removeDot}>
              <Icon name={ICONS.close} size={18} color="#FFFFFF" />
            </View>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={addPhotos}
          accessibilityRole="button"
          accessibilityLabel="Add photos"
          accessibilityHint="Opens your gallery. Pick up to 5 photos"
          style={({ pressed }) => [styles.empty, { borderColor: t.line, backgroundColor: pressed ? t.surface2 : t.surface, height: Math.min(width - space.lg * 2, 360) }]}>
          <Icon name={ICONS.image} size={40} color={t.muted} />
          <Text style={[styles.emptyTitle, { color: t.ink }]}>Add photos</Text>
          <Text style={[styles.emptyBody, { color: t.muted }]}>{club ? 'Up to 5 from your gallery (optional with an event)' : 'Up to 5 from your gallery'}</Text>
        </Pressable>
      )}

      {photos.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.roll}>
          {photos.map((p, i) => (
            <Pressable
              key={`${i}-${p.uri}`}
              onPress={() => setCurrent(i)}
              accessibilityRole="button"
              accessibilityLabel={`Photo ${i + 1}`}
              accessibilityState={{ selected: i === current }}
              style={[styles.thumb, { borderColor: i === current ? t.accent : 'transparent' }]}>
              <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
            </Pressable>
          ))}
          {photos.length < MAX_PHOTOS && (
            <Pressable
              onPress={addPhotos}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Add more photos"
              style={[styles.thumb, styles.addThumb, { backgroundColor: t.surface2 }]}>
              <Icon name={ICONS.add} size={28} color={t.muted} />
            </Pressable>
          )}
        </ScrollView>
      )}

      <Section title="Caption">
        <TextInput
          value={caption}
          onChangeText={setCaption}
          placeholder={club ? 'Lineup drop 🎸 three bands, one rooftop.' : 'How was it? Say something about the vibe'}
          placeholderTextColor={t.muted}
          multiline
          maxLength={CAPTION_MAX}
          editable={!busy}
          accessibilityLabel="Caption"
          style={[composerStyles.input, styles.caption, { borderColor: t.line, color: t.ink, backgroundColor: t.surface }]}
        />
        {caption.length > CAPTION_MAX - 200 && (
          <Text style={[composerStyles.counter, { color: t.muted }]}>
            {caption.length}/{CAPTION_MAX}
          </Text>
        )}
      </Section>

      {club ? (
        <Section title="About which event?" hint="Optional. People can book straight from the post.">
          <ClubEventChoice rows={clubEvents} selected={eventId} onSelect={setEventId} loading={clubHome.loading} empty="Publish an event to add it to a post." />
        </Section>
      ) : (
        <>
          <Section title="Tag an event" hint="Only events you saved can be tagged. People can book it from your post.">
            <EventChoice
              events={saved}
              selected={eventId}
              onSelect={setEventId}
              allowNone
              loading={saves.loading || explore.loading}
              empty="Save an event (tap its bookmark) to tag it here."
            />
          </Section>

          <Section title="Who can see this">
            <Segmented<Audience>
              value={audience}
              onChange={setAudience}
              options={[
                { value: 'public', label: 'Public', sub: 'Your followers and your profile' },
                { value: 'friends', label: 'Friends', sub: 'People who follow you and you follow back' },
              ]}
            />
          </Section>
        </>
      )}

      <Text style={[styles.note, { color: t.muted }]}>
        {club
          ? club.review_status === 'approved'
            ? 'Club posts go to your followers’ feed and your club page straight away.'
            : 'Your club is waiting for approval. Posts show up once it’s approved.'
          : 'Posts go live straight away. Anything that breaks the community guidelines is removed.'}
      </Text>
    </ComposerFrame>
  );
}

const styles = StyleSheet.create({
  preview: { width: '100%', aspectRatio: 4 / 5 },
  remove: { position: 'absolute', top: 0, right: 0, width: touchTarget + 8, height: touchTarget + 8, alignItems: 'center', justifyContent: 'center' },
  removeDot: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  empty: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  emptyTitle: { fontSize: fontSize.lg, fontWeight: '700' },
  emptyBody: { fontSize: fontSize.md },
  roll: { gap: space.sm, marginTop: -space.md },
  thumb: { width: 64, height: 64, borderRadius: radius.md, borderWidth: 2.5, overflow: 'hidden' },
  addThumb: { alignItems: 'center', justifyContent: 'center', borderWidth: 0 },
  caption: { minHeight: 96 },
  note: { fontSize: fontSize.sm, lineHeight: 18 },
});
