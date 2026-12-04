import { useCallback, useEffect, useRef, useState } from 'react';
import { useEvent } from 'expo';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { ComposerFrame, ComposerGate, composerStyles, EventChoice, leaveComposer, Section } from '@/components/composer';
import { Icon, ICONS, type IconName } from '@/components/icon';
import { ActingGate } from '@/components/organize/acting-gate';
import { PostingAs } from '@/components/organize/account-switcher';
import { ClubEventChoice } from '@/components/organize/club-event-choice';
import { Button } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { track } from '@/lib/analytics';
import { fetchMyBookings } from '@/lib/booking';
import { postableEvents, useClubHome } from '@/lib/club-home';
import { useExploreEvents } from '@/lib/explore';
import { useFocusData } from '@/lib/focus-data';
import { showFlash } from '@/lib/flash';
import { deleteMoment, markMomentsStale, startMoment, uploadVideo, watchMoment } from '@/lib/moments';
import { useSavedEventIds, useSocial } from '@/lib/social';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';
import { showDialog } from '@/lib/dialog';

/** Moments are short: up to a minute (a little slack for how phones round the length). */
const MAX_SECONDS = 60;
const MAX_MS = MAX_SECONDS * 1000 + 500;
/** The video service takes uploads up to 200 MB this way. */
const MAX_BYTES = 200 * 1024 * 1024;
const CAPTION_MAX = 300;

type PickedVideo = { uri: string; name: string; type: string; durationMs: number | null };

/** Bookings that mean you're going. */
const GOING = new Set(['confirmed', 'paid', 'checked_in', 'late_paid']);

/**
 * New Moment (DECISIONS.md P49): a short video (up to 60 seconds) from your gallery or recorded now,
 * an optional caption and an optional event. As yourself, the event is one you saved or booked; while
 * using Nikl as one of your clubs, one of the club's published events.
 */
export default function NewMomentScreen() {
  return (
    <ComposerGate title="New Moment">
      {(userId) => (
        <ActingGate title="New Moment">
          <MomentComposer userId={userId} />
        </ActingGate>
      )}
    </ComposerGate>
  );
}

function MomentComposer({ userId }: { userId: string }) {
  const t = useNiklTheme();
  const acting = useActingAs();
  const club = acting.club;
  const clubHome = useClubHome(club?.id ?? null);
  const saves = useSavedEventIds();
  const explore = useExploreEvents();
  const social = useSocial();
  const loadBookings = useCallback(() => fetchMyBookings(), []);
  const bookings = useFocusData(club ? null : `moment-bookings:${userId}`, loadBookings);
  const [video, setVideo] = useState<PickedVideo | null>(null);
  const [caption, setCaption] = useState('');
  // The event belongs to whoever you're posting as; switching clears it.
  const asKey = club?.id ?? 'me';
  const [tagged, setTagged] = useState<{ as: string; id: string | null }>({ as: asKey, id: null });
  const eventId = tagged.as === asKey ? tagged.id : null;
  const setEventId = (id: string | null) => setTagged({ as: asKey, id });
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [off, setOff] = useState<string | null>(null);
  // The upload in progress, so Cancel (or leaving the screen) can stop it and tidy up.
  const upload = useRef<{ cancel: () => void } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      upload.current?.cancel();
    };
  }, []);

  const booked = new Set((bookings.data ?? []).filter((b) => GOING.has(b.status)).map((b) => b.event_id));
  const myEvents = explore.rows.filter((e) => booked.has(e.event_id) || social.isSaved(e.event_id, saves.data?.has(e.event_id) ?? false, saves.fetchedAt));
  const clubEvents = club ? postableEvents(clubHome.data?.events ?? []) : [];
  const dirty = video !== null || caption.trim().length > 0 || eventId !== null;

  function takeVideo(asset: ImagePicker.ImagePickerAsset) {
    if (asset.duration !== null && asset.duration !== undefined && asset.duration > MAX_MS) {
      showDialog('That video is longer than a minute', 'Moments can be up to 60 seconds. Trim it in your gallery, or record a shorter one.');
      return;
    }
    if (asset.fileSize && asset.fileSize > MAX_BYTES) {
      showDialog('That video is too big', 'Pick a shorter clip, or record one in a lower quality.');
      return;
    }
    const type = asset.mimeType || (asset.uri.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4');
    const name = asset.fileName || `moment.${type === 'video/quicktime' ? 'mov' : 'mp4'}`;
    setVideo({ uri: asset.uri, name, type, durationMs: asset.duration ?? null });
    setProblem(null);
    setOff(null);
  }

  async function pickFromGallery() {
    const open = () =>
      ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        // iPhone offers its trim screen; Android shows the video as it is.
        allowsEditing: Platform.OS === 'ios',
        videoMaxDuration: MAX_SECONDS,
        quality: 1,
      });
    let result: ImagePicker.ImagePickerResult;
    try {
      result = await open();
    } catch {
      try {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) return explainDenied('videos');
        result = await open();
      } catch {
        return showDialog('Couldn’t open your videos', 'Try again in a moment.');
      }
    }
    if (!result.canceled && result.assets[0]) takeVideo(result.assets[0]);
  }

  async function record() {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return explainDenied('camera');
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['videos'],
        videoMaxDuration: MAX_SECONDS,
        videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
      });
      if (!result.canceled && result.assets[0]) takeVideo(result.assets[0]);
    } catch {
      showDialog('Couldn’t open the camera', 'Try again in a moment.');
    }
  }

  async function post() {
    if (!video || busy) return;
    setBusy(true);
    setProblem(null);
    setOff(null);
    setStage('Getting ready…');
    const start = await startMoment({ clubId: club?.id ?? null, eventId, caption });
    if (start.ok && !mounted.current) {
      void deleteMoment(start.momentId);
      return;
    }
    if (!start.ok) {
      if (!mounted.current) return;
      setBusy(false);
      setStage(null);
      if (start.off) setOff(start.message);
      else setProblem(start.message);
      return;
    }
    setStage('Uploading…');
    setProgress(0);
    const sending = uploadVideo(start.uploadUrl, { uri: video.uri, name: video.name, type: video.type }, (share) => {
      if (mounted.current) setProgress(share);
    });
    upload.current = sending;
    const outcome = await sending.result;
    upload.current = null;
    if (outcome !== 'done') {
      // Tidy up the half-started Moment; nothing was published.
      void deleteMoment(start.momentId);
      if (!mounted.current) return;
      setBusy(false);
      setStage(null);
      setProgress(null);
      if (outcome === 'stalled') setProblem('The upload stopped. Check your internet connection and try again.');
      else if (outcome === 'failed') setProblem('Couldn’t upload your video. Check your internet connection and try again.');
      return;
    }
    watchMoment(start.momentId);
    markMomentsStale();
    track('post_created', { video: true, with_event: Boolean(eventId), as_club: Boolean(club) });
    showFlash('Uploaded. Your Moment is being prepared and will appear in Moments shortly.');
    if (mounted.current) leaveComposer();
  }

  let buttonLabel = 'Share Moment';
  if (!video) buttonLabel = 'Add a video to share';
  else if (progress !== null) buttonLabel = `Uploading… ${Math.round(progress * 100)}%`;

  const footer = (
    <>
      {stage && progress === null && <Text style={[composerStyles.stage, { color: t.muted }]}>{stage}</Text>}
      {progress !== null && (
        <View
          style={[styles.track, { backgroundColor: t.surface2 }]}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Uploading your video"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
          <View style={[styles.fill, { backgroundColor: t.accent, width: `${Math.max(3, Math.round(progress * 100))}%` }]} />
        </View>
      )}
      {off && (
        <View style={[styles.off, { backgroundColor: t.surface2 }]} accessibilityLiveRegion="polite">
          <Icon name={ICONS.info} size={20} color={t.muted} />
          <Text style={[styles.offText, { color: t.ink }]}>{off} Your draft is still here, so you can try again later.</Text>
        </View>
      )}
      {problem && (
        <Text style={[composerStyles.error, { color: t.like }]} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      )}
      <Button label={buttonLabel} onPress={post} disabled={!video} busy={busy && progress === null} />
      {progress !== null && <Button label="Cancel upload" kind="secondary" onPress={() => upload.current?.cancel()} />}
    </>
  );

  return (
    <ComposerFrame title="New Moment" dirty={dirty} busy={busy} footer={footer}>
      <PostingAs state={acting} dirty={false} />

      {video ? (
        <View>
          <VideoPreview uri={video.uri} />
          {!busy && (
            <View style={styles.videoActions}>
              <SmallAction icon={ICONS.image} label="Choose another" onPress={pickFromGallery} />
              <SmallAction icon={ICONS.trash} label="Remove" onPress={() => setVideo(null)} />
            </View>
          )}
        </View>
      ) : (
        <View style={styles.pickRow}>
          <PickTile icon={ICONS.image} title="From your gallery" body="Up to 60 seconds" onPress={pickFromGallery} />
          <PickTile icon={ICONS.video} title="Record now" body="Up to 60 seconds" onPress={record} />
        </View>
      )}

      <Section title="Caption">
        <TextInput
          value={caption}
          onChangeText={setCaption}
          placeholder={club ? 'Soundcheck before tonight 🎶' : 'What’s happening? (optional)'}
          placeholderTextColor={t.muted}
          multiline
          maxLength={CAPTION_MAX}
          editable={!busy}
          accessibilityLabel="Caption, optional"
          style={[composerStyles.input, styles.caption, { borderColor: t.line, color: t.ink, backgroundColor: t.surface }]}
        />
        {caption.length > CAPTION_MAX - 60 && (
          <Text style={[composerStyles.counter, { color: t.muted }]} accessibilityLabel={`${CAPTION_MAX - caption.length} characters left`}>
            {caption.length}/{CAPTION_MAX}
          </Text>
        )}
      </Section>

      {club ? (
        <Section title="About which event?" hint="Optional. People can book straight from your Moment.">
          <ClubEventChoice rows={clubEvents} selected={eventId} onSelect={setEventId} loading={clubHome.loading} empty="Publish an event to add it to a Moment." />
        </Section>
      ) : (
        <Section title="Add an event" hint="Optional. Pick one you saved or booked, and people can book it from your Moment.">
          <EventChoice
            events={myEvents}
            selected={eventId}
            onSelect={setEventId}
            allowNone
            loading={saves.loading || explore.loading || bookings.loading}
            empty="Save or book an event to add it here."
          />
        </Section>
      )}

      <Text style={[styles.note, { color: t.muted }]}>
        Moments go live once the video is ready, usually within a minute. Anything that breaks the community guidelines is removed.
      </Text>
    </ComposerFrame>
  );
}

function explainDenied(what: 'camera' | 'videos') {
  showDialog(
    what === 'camera' ? 'Nikl can’t use your camera' : 'Nikl can’t see your videos',
    what === 'camera' ? 'Allow camera access for Nikl in your phone’s Settings, then try again.' : 'Allow photo and video access for Nikl in your phone’s Settings, then try again.',
    [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
    ],
  );
}

/** Kept outside the component: the player is a native object we tell what to do. */
function setPlaying(player: VideoPlayer, on: boolean) {
  if (on) player.play();
  else player.pause();
}

/** The picked video, playing muted on a loop. Tap to pause. */
function VideoPreview({ uri }: { uri: string }) {
  const t = useNiklTheme();
  const { width } = useWindowDimensions();
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const [wantPlay, setWantPlay] = useState(true);
  useEffect(() => {
    setPlaying(player, wantPlay);
  }, [player, wantPlay]);
  const height = Math.min(((width - space.lg * 2) * 16) / 9, 420);
  return (
    <Pressable
      onPress={() => setWantPlay((v) => !v)}
      accessibilityRole="button"
      accessibilityLabel={isPlaying ? 'Pause the preview' : 'Play the preview'}
      style={[styles.preview, { height, backgroundColor: t.surface2 }]}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} accessible={false} />
      {!isPlaying && (
        <View style={styles.playBadge} pointerEvents="none">
          <Icon name={ICONS.play} size={30} color="#FFFFFF" />
        </View>
      )}
    </Pressable>
  );
}

function PickTile({ icon, title, body, onPress }: { icon: IconName; title: string; body: string; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      style={({ pressed }) => [styles.pick, { borderColor: t.line, backgroundColor: pressed ? t.surface2 : t.surface }]}>
      <View style={[styles.pickIcon, { backgroundColor: t.surface2 }]}>
        <Icon name={icon} size={26} />
      </View>
      <Text style={[styles.pickTitle, { color: t.ink }]}>{title}</Text>
      <Text style={[styles.pickBody, { color: t.muted }]}>{body}</Text>
    </Pressable>
  );
}

function SmallAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useNiklTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.small, { backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={18} />
      <Text style={[styles.smallText, { color: t.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pickRow: { flexDirection: 'row', gap: space.md },
  pick: { flex: 1, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: space.xs, paddingVertical: space.xl, paddingHorizontal: space.sm },
  pickIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
  pickTitle: { fontSize: fontSize.md + 1, fontWeight: '700', textAlign: 'center' },
  pickBody: { fontSize: fontSize.sm, textAlign: 'center' },
  preview: { width: '100%', borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  playBadge: { width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  videoActions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  small: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: touchTarget, paddingHorizontal: space.md, borderRadius: radius.pill },
  smallText: { fontSize: fontSize.md, fontWeight: '600' },
  caption: { minHeight: 80 },
  note: { fontSize: fontSize.sm, lineHeight: 18 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  off: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', padding: space.md, borderRadius: radius.md },
  offText: { flex: 1, fontSize: fontSize.md, lineHeight: 20 },
});
