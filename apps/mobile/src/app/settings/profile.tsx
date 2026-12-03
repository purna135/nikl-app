import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BBSR_AREAS, CATEGORIES, type CategoryId } from '@nikl/utils';
import { profileSetupSchema } from '@nikl/validation';
import { ComposerFrame, type DiscardCopy } from '@/components/composer';
import { PersonAvatar } from '@/components/social';
import { Button, EmptyState, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { showFlash } from '@/lib/flash';
import { invalidate } from '@/lib/focus-data';
import { explainPickProblem, pickSquarePhoto, removePhotos, uploadPhoto } from '@/lib/media';
import { fetchEditableProfile, saveProfile, setProfilePhoto, type EditableProfile } from '@/lib/profile';
import { supabase } from '@/lib/supabase';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

const TITLE = 'Edit profile';
const BIO_MAX = 300;
/** Profile photos are small: shown at most ~100 px wide. */
const PHOTO_WIDTH = 640;

const DISCARD: DiscardCopy = { title: 'Discard your changes?', body: 'Your profile stays as it was.', confirm: 'Discard' };

/** The same rules as profile set-up (without the birth year, which can't change). */
const editSchema = profileSetupSchema.pick({ name: true, username: true, area: true, interests: true });

/** Screens that show your name, username or photo reload the next time they open. */
function profileChanged() {
  invalidate('user:', 'home:', 'follows:', 'passport:');
}

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/profile');
}

/** Edit profile: photo, name, username, bio, area and interests. Opened from "Edit profile" on the You tab. */
export default function EditProfileScreen() {
  const t = useNiklTheme();
  const { loading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; profile: EditableProfile | null; failed: boolean } | null>(null);
  const key = `${userId ?? ''}#${attempt}`;

  // Load once (not on every focus), so coming back from the photo picker keeps what you typed.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetchEditableProfile(userId).then(
      (profile) => {
        if (active) setLoaded({ key, profile, failed: false });
      },
      () => {
        if (active) setLoaded({ key, profile: null, failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, [userId, key]);

  const current = loaded?.key === key ? loaded : null;

  let body;
  if (!supabase) {
    body = <EmptyState emoji="🔌" title="Not connected yet" body="This copy of the app isn’t linked to Nikl’s server yet." />;
  } else if (!loading && !userId) {
    body = (
      <EmptyState
        emoji="👋"
        title="Log in first"
        body="Use your phone number. We'll text you a 6-digit code, no password needed."
        action={{ label: 'Log in with your phone', onPress: () => router.push('/login') }}
      />
    );
  } else if (loading || !current) {
    body = <ActivityIndicator color={t.muted} accessibilityLabel="Loading your profile" style={{ marginTop: space.xxl }} />;
  } else if (current.failed) {
    body = (
      <EmptyState
        emoji="📡"
        title="Couldn’t load your profile"
        body="Check your internet connection and try again."
        action={{ label: 'Try again', onPress: () => setAttempt((a) => a + 1) }}
      />
    );
  } else if (!current.profile || !userId) {
    body = (
      <EmptyState
        emoji="✍️"
        title="Finish setting up first"
        body="Add your name, a username and what you're into."
        action={{ label: 'Set up my profile', onPress: () => router.replace('/profile-setup') }}
      />
    );
  } else {
    return <ProfileForm userId={userId} initial={current.profile} />;
  }

  return (
    <ComposerFrame title={TITLE} dirty={false} busy={false} footer={null}>
      {body}
    </ComposerFrame>
  );
}

const sameList = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

function ProfileForm({ userId, initial }: { userId: string; initial: EditableProfile }) {
  const t = useNiklTheme();
  const [name, setName] = useState(initial.name);
  const [username, setUsername] = useState(initial.username);
  const [bio, setBio] = useState(initial.bio);
  const [area, setArea] = useState<string | null>(initial.area);
  const [interests, setInterests] = useState<string[]>(initial.interests);
  const [avatar, setAvatar] = useState(initial.avatarPath);
  const [photoBusy, setPhotoBusy] = useState<'upload' | 'remove' | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    name !== initial.name ||
    username !== initial.username ||
    bio !== initial.bio ||
    area !== initial.area ||
    !sameList(interests, initial.interests);

  const toggleInterest = (id: CategoryId) => setInterests((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  // The photo changes straight away (like Instagram); the rest waits for Save.
  async function changePhoto() {
    if (!supabase || photoBusy) return;
    const client = supabase;
    const result = await pickSquarePhoto();
    if (result.status !== 'picked') return explainPickProblem(result);
    const photo = result.photos[0];
    if (!photo) return;
    setPhotoBusy('upload');
    setPhotoProblem(null);
    let path: string;
    try {
      path = await uploadPhoto(client, userId, photo, { square: true, maxWidth: PHOTO_WIDTH });
    } catch {
      setPhotoBusy(null);
      setPhotoProblem('Couldn’t upload your photo. Check your internet connection and try again.');
      return;
    }
    const { problem, pending } = await setProfilePhoto(path);
    setPhotoBusy(null);
    if (problem) {
      await removePhotos(client, userId, [path]);
      setPhotoProblem(problem);
      return;
    }
    setAvatar(path);
    profileChanged();
    // While Nikl checks new photos (P20), others keep seeing the old one until it's approved.
    showFlash(pending ? 'Photo sent for a quick check. Others see it once Nikl approves it.' : 'Profile photo updated');
  }

  function removePhoto() {
    if (photoBusy) return;
    Alert.alert('Remove your profile photo?', 'People will see your initials instead.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setPhotoBusy('remove');
          setPhotoProblem(null);
          const { problem } = await setProfilePhoto(null);
          setPhotoBusy(null);
          if (problem) {
            setPhotoProblem(problem);
            return;
          }
          setAvatar(null);
          profileChanged();
          showFlash('Profile photo removed');
        },
      },
    ]);
  }

  async function save() {
    if (busy) return;
    const parsed = editSchema.safeParse({ name, username, area: area ?? undefined, interests });
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      setError(first?.path[0] === 'area' ? 'Pick the area you usually hang around.' : (first?.message ?? 'Check your details.'));
      return;
    }
    if (bio.trim().length > BIO_MAX) {
      setError(`Keep your bio under ${BIO_MAX} characters.`);
      return;
    }
    setBusy(true);
    setError(null);
    const p = parsed.data;
    const { problem, pending } = await saveProfile({ name: p.name, username: p.username, bio: bio.trim(), area: p.area, interests: p.interests });
    setBusy(false);
    if (problem) {
      setError(problem);
      return;
    }
    profileChanged();
    showFlash(pending ? 'Saved. Your new bio shows once Nikl checks it.' : 'Profile saved');
    leave();
  }

  const input = [styles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.surface }];
  const chip = (on: boolean) => [styles.chip, { backgroundColor: on ? t.ink : t.surface2 }];
  const chipText = (on: boolean) => [styles.chipText, { color: on ? t.app : t.ink }];
  const shownName = name.trim() || initial.name || initial.username;

  const footer = (
    <>
      {error && (
        <Text style={[styles.error, { color: t.like }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      <Button label="Save" onPress={save} busy={busy} disabled={!dirty || photoBusy !== null} />
    </>
  );

  return (
    <ComposerFrame title={TITLE} dirty={dirty} busy={busy} footer={footer} discard={DISCARD}>
      <View style={styles.photoRow}>
        <View>
          <PersonAvatar name={shownName} avatarUrl={avatar} seed={userId} size={88} />
          {photoBusy && (
            <View style={[styles.photoBusy, { backgroundColor: 'rgba(0,0,0,0.35)' }]}>
              <ActivityIndicator color="#FFFFFF" accessibilityLabel={photoBusy === 'upload' ? 'Uploading your photo' : 'Removing your photo'} />
            </View>
          )}
        </View>
        <View style={styles.photoActions}>
          <Button label={avatar ? 'Change photo' : 'Add a photo'} kind="secondary" onPress={changePhoto} disabled={photoBusy !== null} />
          {avatar ? (
            <Pressable
              onPress={removePhoto}
              disabled={photoBusy !== null}
              accessibilityRole="button"
              accessibilityState={{ disabled: photoBusy !== null }}
              style={({ pressed }) => [styles.textButton, { opacity: photoBusy ? 0.5 : pressed ? 0.6 : 1 }]}>
              <Text style={[styles.textButtonLabel, { color: t.like }]}>Remove photo</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {photoProblem && (
        <Text style={[styles.error, { color: t.like }]} accessibilityLiveRegion="polite">
          {photoProblem}
        </Text>
      )}
      {initial.waitingForCheck && (
        <T variant="small">Your new photo or bio is waiting for a quick check by Nikl. Others see it once it&apos;s approved.</T>
      )}

      <View style={styles.field}>
        <T style={styles.label}>Your name</T>
        <TextInput
          style={input}
          value={name}
          onChangeText={setName}
          placeholder="Riya Mohanty"
          placeholderTextColor={t.muted}
          autoComplete="name"
          textContentType="name"
          maxLength={60}
          accessibilityLabel="Your name"
        />
      </View>

      <View style={styles.field}>
        <T style={styles.label}>Username</T>
        <View style={[styles.prefixRow, { borderColor: t.line, backgroundColor: t.surface }]}>
          <Text style={[styles.prefix, { color: t.muted }]}>@</Text>
          <TextInput
            style={[styles.prefixInput, { color: t.ink }]}
            value={username}
            onChangeText={(v) => setUsername(v.toLowerCase())}
            placeholder="riya.nikls"
            placeholderTextColor={t.muted}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={24}
            accessibilityLabel="Username"
          />
        </View>
        {username.trim() !== initial.username && <T variant="small">Your old username stops working, so links to it won’t open your profile.</T>}
      </View>

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <T style={[styles.label, styles.grow]}>Bio</T>
          <T variant="small" style={{ color: bio.length >= BIO_MAX ? t.warn : t.muted }} accessibilityLabel={`${bio.length} of ${BIO_MAX} characters`}>
            {bio.length}/{BIO_MAX}
          </T>
        </View>
        <TextInput
          style={[input, styles.bio]}
          value={bio}
          onChangeText={setBio}
          placeholder="A line or two about you: what you love doing around Bhubaneswar."
          placeholderTextColor={t.muted}
          multiline
          maxLength={BIO_MAX}
          textAlignVertical="top"
          accessibilityLabel="Bio"
          accessibilityHint={`Up to ${BIO_MAX} characters`}
        />
      </View>

      <View style={styles.field}>
        <T style={styles.label}>Area you usually hang around</T>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {BBSR_AREAS.map((a) => (
            <Pressable key={a} onPress={() => setArea(a)} style={chip(area === a)} hitSlop={3} accessibilityRole="radio" accessibilityState={{ checked: area === a }}>
              <Text style={chipText(area === a)}>{a}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <T style={styles.label}>
          What are you into? <T variant="small">(pick 3 or more)</T>
        </T>
        <View style={styles.chips}>
          {CATEGORIES.map((c) => {
            const on = interests.includes(c.id);
            return (
              <Pressable
                  key={c.id}
                  onPress={() => toggleInterest(c.id)}
                  style={chip(on)}
                  hitSlop={3}
                  accessibilityRole="checkbox"
                  accessibilityLabel={c.name}
                  accessibilityState={{ checked: on }}>
                <Text style={chipText(on)}>
                  {c.emoji} {c.short}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </ComposerFrame>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  photoBusy: { position: 'absolute', top: 5, left: 5, right: 5, bottom: 5, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  photoActions: { flex: 1, gap: space.xs, alignItems: 'flex-start' },
  textButton: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: space.xs },
  textButtonLabel: { fontSize: fontSize.md + 1, fontWeight: '600' },
  field: { gap: space.sm },
  label: { fontWeight: '600' },
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: 50, paddingHorizontal: space.md, fontSize: 16 },
  bio: { height: 110, paddingTop: space.md, paddingBottom: space.md },
  prefixRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.md },
  prefix: { paddingLeft: space.md, fontSize: 16, fontWeight: '600' },
  prefixInput: { flex: 1, minHeight: 50, paddingHorizontal: space.sm, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: touchTarget - 6, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600' },
  error: { fontSize: 14 },
});
