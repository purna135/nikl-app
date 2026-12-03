import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BBSR_AREAS, CATEGORIES, type Area, type CategoryId } from '@nikl/utils';
import { clubFormSchema } from '@nikl/validation';
import { ComposerFrame, ComposerGate, type DiscardCopy } from '@/components/composer';
import { Button, T } from '@/components/ui';
import { useActingAs } from '@/lib/acting';
import { showFlash } from '@/lib/flash';
import { createClub, OrganizerError } from '@/lib/organizer';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

const TITLE = 'Create a club';
const KIND_MAX = 40;
const BIO_MAX = 500;

const DISCARD: DiscardCopy = { title: 'Stop creating your club?', body: 'What you’ve typed won’t be saved.', confirm: 'Stop' };

/** "Patia Pacers & Co" → "patia.pacers.and.co" (same as the website). */
const toHandle = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 30);

/**
 * Create a club page (DECISIONS.md P15, P47), the same form as the website's. Nikl reviews new
 * clubs before they go public; meanwhile the organizer can set up events. Afterwards the app
 * switches to the new club, like adding an account on Instagram.
 */
export default function NewClubScreen() {
  return <ComposerGate title={TITLE}>{() => <NewClubForm />}</ComposerGate>;
}

function NewClubForm() {
  const t = useNiklTheme();
  const { switchTo, refreshClubs } = useActingAs();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [handleTouched, setHandleTouched] = useState(false);
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [area, setArea] = useState<Area | null>(null);
  const [kind, setKind] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = name.trim().length > 0 || handle.trim().length > 0 || category !== null || area !== null || kind.trim().length > 0 || bio.trim().length > 0;

  async function create() {
    if (busy) return;
    const parsed = clubFormSchema.safeParse({
      name,
      handle: handle.replace(/^@/, ''),
      category: category ?? undefined,
      kind: kind.trim() || undefined,
      area: area ?? undefined,
      bio: bio.trim() || undefined,
    });
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const field = first?.path[0];
      setError(field === 'category' ? 'Pick a category.' : field === 'handle' && !handle.trim() ? 'Choose a handle for your club.' : (first?.message ?? 'Check the details.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const clubId = await createClub(parsed.data);
      switchTo({ kind: 'club', clubId });
      void refreshClubs();
      showFlash('Club created. Nikl will review it, usually within a day. You can set up events now.');
      router.dismissTo('/profile');
    } catch (e) {
      setBusy(false);
      setError(e instanceof OrganizerError ? e.message : 'Couldn’t reach Nikl. Check your internet connection and try again.');
    }
  }

  const input = [styles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.surface }];
  const chip = (on: boolean) => [styles.chip, { backgroundColor: on ? t.ink : t.surface2 }];
  const chipText = (on: boolean) => [styles.chipText, { color: on ? t.app : t.ink }];

  const footer = (
    <>
      {error && (
        <Text style={[styles.error, { color: t.like }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
      <Button label="Create club and send for review" onPress={create} busy={busy} />
    </>
  );

  return (
    <ComposerFrame title={TITLE} dirty={dirty} busy={busy} footer={footer} discard={DISCARD}>
      <T variant="muted">
        Your club page is where people follow you and book your events. Nikl checks new clubs before they go public, usually within a day. You can
        set up events straight away; they go live once your club is approved.
      </T>

      <View style={styles.field}>
        <T style={styles.label}>Club or organizer name</T>
        <TextInput
          style={input}
          value={name}
          onChangeText={(v) => {
            setName(v);
            if (!handleTouched) setHandle(toHandle(v));
          }}
          placeholder="Patia Pacers"
          placeholderTextColor={t.muted}
          maxLength={80}
          editable={!busy}
          accessibilityLabel="Club or organizer name"
        />
      </View>

      <View style={styles.field}>
        <T style={styles.label}>Handle</T>
        <View style={[styles.prefixRow, { borderColor: t.line, backgroundColor: t.surface }]}>
          <Text style={[styles.prefix, { color: t.muted }]}>@</Text>
          <TextInput
            style={[styles.prefixInput, { color: t.ink }]}
            value={handle}
            onChangeText={(v) => {
              setHandleTouched(true);
              setHandle(v.toLowerCase());
            }}
            placeholder="patia.pacers"
            placeholderTextColor={t.muted}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
            editable={!busy}
            accessibilityLabel="Handle"
            accessibilityHint="Your club’s page address and @name"
          />
        </View>
        <T variant="small">Your page address and @name. Letters, numbers, dots and underscores.</T>
      </View>

      <View style={styles.field}>
        <T style={styles.label}>Category</T>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {CATEGORIES.map((c) => {
            const on = category === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => setCategory(c.id)}
                style={chip(on)}
                hitSlop={3}
                accessibilityRole="radio"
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

      <View style={styles.field}>
        <T style={styles.label}>
          Area <T variant="small">(optional)</T>
        </T>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {[null, ...BBSR_AREAS].map((a) => {
            const on = area === a;
            const label = a ?? 'Anywhere in Bhubaneswar';
            return (
              <Pressable key={label} onPress={() => setArea(a)} style={chip(on)} hitSlop={3} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                <Text style={chipText(on)}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.field}>
        <T style={styles.label}>
          What kind of group? <T variant="small">(optional)</T>
        </T>
        <TextInput
          style={input}
          value={kind}
          onChangeText={setKind}
          placeholder="Run club, pottery studio, open mic collective"
          placeholderTextColor={t.muted}
          maxLength={KIND_MAX}
          editable={!busy}
          accessibilityLabel="What kind of group? Optional"
        />
      </View>

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <T style={[styles.label, styles.grow]}>
            Short bio <T variant="small">(optional)</T>
          </T>
          {bio.length > BIO_MAX - 100 && (
            <T variant="small" accessibilityLabel={`${bio.length} of ${BIO_MAX} characters`}>
              {bio.length}/{BIO_MAX}
            </T>
          )}
        </View>
        <TextInput
          style={[input, styles.bio]}
          value={bio}
          onChangeText={setBio}
          placeholder="What you do, who it’s for, how often you meet."
          placeholderTextColor={t.muted}
          multiline
          maxLength={BIO_MAX}
          textAlignVertical="top"
          editable={!busy}
          accessibilityLabel="Short bio. Optional"
        />
      </View>
    </ComposerFrame>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  label: { fontWeight: '600' },
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: 50, paddingHorizontal: space.md, fontSize: 16 },
  bio: { minHeight: 110, paddingTop: space.md, paddingBottom: space.md },
  prefixRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.md },
  prefix: { paddingLeft: space.md, fontSize: 16, fontWeight: '600' },
  prefixInput: { flex: 1, minHeight: 50, paddingHorizontal: space.sm, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: touchTarget - 6, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600' },
  error: { fontSize: fontSize.md },
});
