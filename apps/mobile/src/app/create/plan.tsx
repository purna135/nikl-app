import { useState } from 'react';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { ComposerFrame, ComposerGate, composerStyles, EventChoice, leaveComposer, Section } from '@/components/composer';
import { PosterTile } from '@/components/event-card';
import { ActingGate } from '@/components/organize/acting-gate';
import { PostingAs, type ActingState } from '@/components/organize/account-switcher';
import { ClubEventChoice } from '@/components/organize/club-event-choice';
import { StoryCard, type StoryEvent } from '@/components/story-card';
import { Button } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { track } from '@/lib/analytics';
import { postableEvents, useClubHome } from '@/lib/club-home';
import { useExploreEvents, type ExploreEvent } from '@/lib/explore';
import { invalidate } from '@/lib/focus-data';
import { showFlash } from '@/lib/flash';
import { explainPickProblem, pickPhotos, removePhotos, uploadPhoto, type PickedPhoto } from '@/lib/media';
import { createClubStory, OrganizerError, type MyClub } from '@/lib/organizer';
import { friendlyMessage, OFFLINE, useSavedEventIds, useSocial } from '@/lib/social';
import { supabase } from '@/lib/supabase';
import { fontSize, radius, space, useNiklTheme } from '@/theme';

const NOTE_MAX = 100;

function asStoryEvent(e: ExploreEvent): StoryEvent {
  return { title: e.title, category: e.category, posterUrl: e.poster_url, startsAt: e.starts_at, area: e.area, isFree: e.is_free, minPricePaise: e.min_price_paise };
}

/**
 * "Your plans": share an upcoming event you're going to as a 24-hour story, with an optional photo
 * and note. Opened from Home (+) or from an event ("Share to your plans", `event` = its id).
 * While you're using Nikl as one of your clubs (DECISIONS.md P47), it adds a story for the club.
 */
export default function SharePlanScreen() {
  const { event } = useLocalSearchParams<{ event?: string }>();
  return <ComposerGate title="Share your plans">{(userId) => <StoryOrPlan userId={userId} initialEvent={event ?? null} />}</ComposerGate>;
}

/** Your plans as yourself, or a story as the club you're using Nikl as. */
function StoryOrPlan({ userId, initialEvent }: { userId: string; initialEvent: string | null }) {
  return (
    <ActingGate title="New story">
      <StoryOrPlanReady userId={userId} initialEvent={initialEvent} />
    </ActingGate>
  );
}

function StoryOrPlanReady({ userId, initialEvent }: { userId: string; initialEvent: string | null }) {
  const acting = useActingAs();
  if (acting.club) return <ClubStoryComposer key={acting.club.id} userId={userId} club={acting.club} acting={acting} initialEvent={initialEvent} />;
  return <PlanComposer userId={userId} initialEvent={initialEvent} acting={acting} />;
}

function PlanComposer({ userId, initialEvent, acting }: { userId: string; initialEvent: string | null; acting: ActingState }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const saves = useSavedEventIds();
  const explore = useExploreEvents();
  const social = useSocial();
  const [eventId, setEventId] = useState<string | null>(initialEvent);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Your saved upcoming events, plus the one you came from (you needn't save it to share it).
  const choices = explore.rows.filter(
    (e) => e.event_id === initialEvent || social.isSaved(e.event_id, saves.data?.has(e.event_id) ?? false, saves.fetchedAt),
  );
  const chosen = choices.find((e) => e.event_id === eventId) ?? null;
  const trimmed = note.trim();
  const reviewed = photo !== null || trimmed.length > 0;
  const previewWidth = Math.min(width * 0.5, 220);
  const dirty = chosen !== null && (reviewed || eventId !== initialEvent);

  async function addPhoto() {
    const result = await pickPhotos(1);
    if (result.status !== 'picked') return explainPickProblem(result);
    setPhoto(result.photos[0] ?? null);
  }

  async function share() {
    if (!supabase || !chosen) return;
    const client = supabase;
    setBusy(true);
    setProblem(null);
    let path: string | null = null;
    if (photo) {
      try {
        path = await uploadPhoto(client, userId, photo);
      } catch {
        setBusy(false);
        setProblem('Couldn’t upload your photo. Check your internet connection and try again.');
        return;
      }
    }
    let failed: string | null = null;
    let storyId: string | null = null;
    try {
      const { data, error } = await client.rpc('create_user_story', {
        p_event_id: chosen.event_id,
        ...(path ? { p_media_path: path } : {}),
        ...(trimmed ? { p_note: trimmed } : {}),
      });
      if (error) failed = friendlyMessage(error);
      else storyId = data;
    } catch {
      failed = OFFLINE;
    }
    if (failed || !storyId) {
      await removePhotos(client, userId, [path]);
      setBusy(false);
      setProblem(failed ?? OFFLINE);
      return;
    }
    const { data: made } = await client.from('stories').select('moderation_status').eq('id', storyId).maybeSingle();
    invalidate('home:');
    track('story_shared', { event_id: chosen.event_id, with_photo: path !== null, with_note: Boolean(trimmed) });
    showFlash(
      made?.moderation_status === 'approved' || !reviewed
        ? 'Added to your plans. It’s up for 24 hours.'
        : 'Added to your plans — your followers will see it once Nikl has checked your photo and note, usually within a few hours.',
    );
    leaveComposer();
  }

  const footer = (
    <>
      {problem && (
        <Text style={[composerStyles.error, { color: t.like }]} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      )}
      <Button label={chosen ? 'Share to your plans' : 'Pick an event to share'} onPress={share} disabled={!chosen} busy={busy} />
    </>
  );

  return (
    <ComposerFrame title="Share your plans" dirty={dirty} busy={busy} footer={footer}>
      <PostingAs state={acting} dirty={dirty} verb="Sharing" />
      <View
        style={[styles.preview, { width: previewWidth, height: (previewWidth * 16) / 9, backgroundColor: t.surface2 }]}
        accessible
        accessibilityLabel={chosen ? `Preview: you’re going to ${chosen.title}` : 'Preview. Pick an event first'}>
        {chosen ? (
          <StoryCard event={asStoryEvent(chosen)} kicker="Going" note={trimmed || null} photoUri={photo?.uri ?? null} small />
        ) : (
          <Text style={[styles.previewEmpty, { color: t.muted }]}>Pick an event below</Text>
        )}
      </View>

      <Section title="Which event are you going to?" hint="Your saved upcoming events. Your followers see it for 24 hours.">
        <EventChoice
          events={choices}
          selected={eventId}
          onSelect={setEventId}
          allowNone={false}
          loading={saves.loading || explore.loading}
          empty="Save an upcoming event (tap its bookmark) to share it here."
        />
      </Section>

      <Section title="Add a photo (optional)">
        <View style={styles.photoRow}>
          <View style={styles.grow}>
            <Button label={photo ? 'Change photo' : 'Choose a photo'} kind="secondary" onPress={addPhoto} disabled={busy} />
          </View>
          {photo && (
            <Pressable onPress={() => setPhoto(null)} disabled={busy} accessibilityRole="button" accessibilityLabel="Remove the photo" style={styles.link}>
              <Text style={[styles.linkText, { color: t.accent }]}>Remove</Text>
            </Pressable>
          )}
        </View>
      </Section>

      <Section title="Add a note (optional)">
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Who’s coming? 🙌"
          placeholderTextColor={t.muted}
          maxLength={NOTE_MAX}
          editable={!busy}
          accessibilityLabel="Note"
          style={[composerStyles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.surface }]}
        />
        <Text style={[composerStyles.counter, { color: t.muted }]} accessibilityLabel={`${NOTE_MAX - note.length} characters left`}>
          {note.length}/{NOTE_MAX}
        </Text>
      </Section>

      <Text style={[styles.info, { color: t.muted }]}>
        {reviewed
          ? 'With a photo or note, Nikl checks your story before your followers see it (usually within a few hours).'
          : 'Just the event card goes up straight away.'}
      </Text>
    </ComposerFrame>
  );
}

/**
 * A 24-hour story for the club (like the website's "New story"): a photo, an event with a Book
 * button, or both. The photo goes to your own post-media folder first.
 */
function ClubStoryComposer({ userId, club, acting, initialEvent }: { userId: string; club: MyClub; acting: ActingState; initialEvent: string | null }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const home = useClubHome(club.id);
  const rows = postableEvents(home.data?.events ?? []);
  const [eventId, setEventId] = useState<string | null>(initialEvent);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // An event from elsewhere (e.g. "Share to your plans" on another club's event) isn't offered.
  const chosen = rows.find((r) => r.event.id === eventId) ?? null;
  const ready = photo !== null || chosen !== null;
  const dirty = photo !== null || (chosen !== null && eventId !== initialEvent);
  const previewWidth = Math.min(width * 0.5, 220);
  const live = club.review_status === 'approved';

  async function addPhoto() {
    const result = await pickPhotos(1);
    if (result.status !== 'picked') return explainPickProblem(result);
    setPhoto(result.photos[0] ?? null);
  }

  async function share() {
    if (!supabase || !ready) return;
    const client = supabase;
    setBusy(true);
    setProblem(null);
    let path: string | null = null;
    if (photo) {
      try {
        path = await uploadPhoto(client, userId, photo);
      } catch {
        setBusy(false);
        setProblem('Couldn’t upload your photo. Check your internet connection and try again.');
        return;
      }
    }
    try {
      await createClubStory(club.id, { mediaPath: path, eventId: chosen?.event.id ?? null });
    } catch (e) {
      await removePhotos(client, userId, [path]);
      setBusy(false);
      setProblem(e instanceof OrganizerError ? e.message : OFFLINE);
      return;
    }
    invalidate('home:');
    track('story_shared', { event_id: chosen?.event.id ?? null, with_photo: path !== null, as_club: true });
    showFlash(live ? `Story shared as ${club.name}. It’s up for 24 hours.` : `Story saved. It shows once Nikl approves ${club.name} (stories last 24 hours).`);
    leaveComposer();
  }

  const footer = (
    <>
      {problem && (
        <Text style={[composerStyles.error, { color: t.like }]} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      )}
      <Button label={ready ? 'Share story' : 'Add a photo or pick an event'} onPress={share} disabled={!ready} busy={busy} />
    </>
  );

  let preview;
  if (photo) {
    preview = <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />;
  } else if (chosen) {
    preview = <PosterTile posterUrl={chosen.event.poster_url} category={chosen.event.category} emojiSize={40} recyclingKey={chosen.event.id} style={StyleSheet.absoluteFill} />;
  } else {
    preview = <Text style={[styles.previewEmpty, { color: t.muted }]}>Add a photo or pick an event below</Text>;
  }

  return (
    <ComposerFrame title="New story" dirty={dirty} busy={busy} footer={footer}>
      <PostingAs state={acting} dirty={dirty} verb="Sharing" />
      <View
        style={[styles.preview, { width: previewWidth, height: (previewWidth * 16) / 9, backgroundColor: t.surface2 }]}
        accessible
        accessibilityLabel={photo ? 'Preview of your photo' : chosen ? `Preview: ${chosen.event.title}` : 'Preview. Add a photo or pick an event first'}>
        {preview}
      </View>

      <Section title="Photo" hint="Tall photos (9:16) fill the screen best. Optional if you pick an event.">
        <View style={styles.photoRow}>
          <View style={styles.grow}>
            <Button label={photo ? 'Change photo' : 'Choose a photo'} kind="secondary" onPress={addPhoto} disabled={busy} />
          </View>
          {photo && (
            <Pressable onPress={() => setPhoto(null)} disabled={busy} accessibilityRole="button" accessibilityLabel="Remove the photo" style={styles.link}>
              <Text style={[styles.linkText, { color: t.accent }]}>Remove</Text>
            </Pressable>
          )}
        </View>
      </Section>

      <Section title="Add a Book button for" hint="Optional. People can open and book the event from the story.">
        <ClubEventChoice rows={rows} selected={chosen?.event.id ?? null} onSelect={setEventId} loading={home.loading} empty="Publish an event to add it to a story." />
      </Section>

      <Text style={[styles.info, { color: t.muted }]}>
        {live ? 'Club stories go up straight away and last 24 hours.' : 'Your club is waiting for approval. Stories show up once it’s approved (they last 24 hours).'}
      </Text>
    </ComposerFrame>
  );
}

const styles = StyleSheet.create({
  preview: { alignSelf: 'center', borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  previewEmpty: { fontSize: fontSize.sm, textAlign: 'center', padding: space.md },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grow: { flex: 1 },
  link: { minHeight: 44, minWidth: 44, paddingHorizontal: space.sm, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: fontSize.md, fontWeight: '700' },
  info: { fontSize: fontSize.sm, lineHeight: 18 },
});
