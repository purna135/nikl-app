import { useCallback, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { clubFormSchema } from '@nikl/validation';
import type { Area, CategoryId } from '@nikl/utils';
import { ComposerFrame, ComposerGate, type DiscardCopy } from '@/components/composer';
import { ClubFields, type ClubFieldValues } from '@/components/organize/club-fields';
import { ClubAvatar } from '@/components/social';
import { Button, EmptyState, T } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { showFlash } from '@/lib/flash';
import { useFocusData } from '@/lib/focus-data';
import { explainPickProblem, pickSquarePhoto, removePhotos, uploadPhoto } from '@/lib/media';
import { fetchClubDetails, OrganizerError, updateClub, type ClubDetails } from '@/lib/organizer';
import { supabase } from '@/lib/supabase';
import { fontSize, radius, space, useNiklTheme } from '@/theme';

const TITLE = 'Edit club';
const LOGO_WIDTH = 640;
const DISCARD: DiscardCopy = { title: 'Stop editing?', body: 'Your changes won’t be saved.', confirm: 'Stop' };

/**
 * Edit your club's page (founder, 4 Dec 2026; D21): logo, name, category, area, kind and bio.
 * The @handle stays (links to the club keep working). Saved for everyone at once; organizers only.
 */
export default function EditClubScreen() {
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  return <ComposerGate title={TITLE}>{(userId) => <EditClubLoader clubId={clubId} userId={userId} />}</ComposerGate>;
}

function EditClubLoader({ clubId, userId }: { clubId: string; userId: string }) {
  const t = useNiklTheme();
  const load = useCallback(() => fetchClubDetails(clubId), [clubId]);
  const club = useFocusData(`club-edit:${clubId}`, load);
  if (club.loading) return <ActivityIndicator color={t.muted} style={{ marginTop: space.xxl }} accessibilityLabel="Loading your club" />;
  if (!club.data) {
    return (
      <View style={{ padding: space.lg }}>
        <EmptyState emoji="📡" title="Couldn’t load your club" body="Check your internet connection and try again." action={{ label: 'Try again', onPress: club.refresh }} />
      </View>
    );
  }
  return <EditClubForm club={club.data} userId={userId} />;
}

function EditClubForm({ club, userId }: { club: ClubDetails; userId: string }) {
  const t = useNiklTheme();
  const { refreshClubs } = useActingAs();
  const [name, setName] = useState(club.name);
  const [logo, setLogo] = useState<string | null>(club.logo_url);
  const [fields, setFields] = useState<ClubFieldValues>({
    category: club.category as CategoryId,
    area: (club.area as Area | null) ?? null,
    kind: club.kind ?? '',
    bio: club.bio ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Logos uploaded on this screen but not saved: removed again if you leave without saving.
  const [uploaded, setUploaded] = useState<string[]>([]);

  const dirty =
    name !== club.name ||
    logo !== club.logo_url ||
    fields.category !== club.category ||
    fields.area !== (club.area ?? null) ||
    fields.kind !== (club.kind ?? '') ||
    fields.bio !== (club.bio ?? '');

  async function changeLogo() {
    if (!supabase || logoBusy) return;
    const result = await pickSquarePhoto();
    if (result.status !== 'picked') return explainPickProblem(result);
    const photo = result.photos[0];
    if (!photo) return;
    setLogoBusy(true);
    setError(null);
    try {
      const path = await uploadPhoto(supabase, userId, photo, { square: true, maxWidth: LOGO_WIDTH });
      setUploaded((list) => [...list, path]);
      setLogo(path);
    } catch {
      setError('Couldn’t upload the logo. Check your internet connection and try again.');
    }
    setLogoBusy(false);
  }

  async function save() {
    if (busy) return;
    const parsed = clubFormSchema.safeParse({
      name,
      handle: club.handle,
      category: fields.category ?? undefined,
      kind: fields.kind.trim() || undefined,
      area: fields.area ?? undefined,
      bio: fields.bio.trim() || undefined,
    });
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      setError(first?.path[0] === 'category' ? 'Pick a category.' : (first?.message ?? 'Check the details.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateClub(club.id, {
        name: parsed.data.name,
        category: parsed.data.category,
        kind: parsed.data.kind ?? null,
        area: parsed.data.area ?? null,
        bio: parsed.data.bio ?? null,
        logo_url: logo,
      });
    } catch (e) {
      setBusy(false);
      setError(e instanceof OrganizerError ? e.message : 'Couldn’t reach Nikl. Check your internet connection and try again.');
      return;
    }
    // Logos replaced along the way (and the old one, if it was ours) aren't needed any more.
    if (supabase) void removePhotos(supabase, userId, [...uploaded.filter((p) => p !== logo), club.logo_url !== logo ? club.logo_url : null]);
    void refreshClubs();
    showFlash('Club page updated');
    router.back();
  }

  const leaveCleanup = () => {
    if (supabase && uploaded.length > 0) void removePhotos(supabase, userId, uploaded);
  };

  const footer = (
    <>
      {error && (
        <Text style={[styles.error, { color: t.like }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      <Button label="Save" onPress={save} busy={busy} disabled={!dirty || logoBusy} />
    </>
  );

  return (
    <ComposerFrame title={TITLE} dirty={dirty} busy={busy} footer={footer} discard={{ ...DISCARD, onConfirm: leaveCleanup }}>
      <View style={styles.logoRow}>
        <ClubAvatar name={name || club.name} logoUrl={logo} category={fields.category ?? club.category} size={84} />
        <View style={styles.logoText}>
          <Pressable onPress={changeLogo} disabled={logoBusy} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [styles.logoButton, { backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 }]}>
            {logoBusy ? <ActivityIndicator color={t.ink} /> : <Text style={[styles.logoButtonText, { color: t.ink }]}>{logo ? 'Change logo' : 'Add a logo'}</Text>}
          </Pressable>
          {logo && !logoBusy && (
            <Pressable onPress={() => setLogo(null)} accessibilityRole="button" hitSlop={6}>
              <Text style={[styles.remove, { color: t.like }]}>Remove logo</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.field}>
        <T style={styles.label}>Club or organizer name</T>
        <TextInput
          style={[styles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.surface }]}
          value={name}
          onChangeText={setName}
          placeholder="Patia Pacers"
          placeholderTextColor={t.muted}
          maxLength={80}
          editable={!busy}
          accessibilityLabel="Club or organizer name"
        />
        <T variant="small">{`Your page address stays @${club.handle}.`}</T>
      </View>

      <ClubFields value={fields} onChange={setFields} busy={busy} />
    </ComposerFrame>
  );
}

const styles = StyleSheet.create({
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  logoText: { flex: 1, gap: space.sm, alignItems: 'flex-start' },
  logoButton: { minHeight: 38, paddingHorizontal: space.md, borderRadius: radius.md, justifyContent: 'center' },
  logoButtonText: { fontSize: fontSize.md, fontWeight: '700' },
  remove: { fontSize: fontSize.sm, fontWeight: '700' },
  field: { gap: space.sm },
  label: { fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: 50, paddingHorizontal: space.md, fontSize: 16 },
  error: { fontSize: fontSize.md },
});
