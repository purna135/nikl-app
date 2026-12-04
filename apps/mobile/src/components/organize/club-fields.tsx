import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BBSR_AREAS, CATEGORIES, type Area, type CategoryId } from '@nikl/utils';
import { T } from '@/components/ui';
import { radius, space, touchTarget, useNiklTheme } from '@/theme';

const KIND_MAX = 40;
const BIO_MAX = 500;

/** What a club page says about itself: the same on Create club and Edit club. */
export type ClubFieldValues = { category: CategoryId | null; area: Area | null; kind: string; bio: string };

/**
 * The category, area, kind and bio fields of a club (DECISIONS.md P15, D21), shared by Create club
 * and Edit club so the two always match.
 */
export function ClubFields({ value, onChange, busy, children }: { value: ClubFieldValues; onChange: (next: ClubFieldValues) => void; busy: boolean; children?: ReactNode }) {
  const t = useNiklTheme();
  const { category, area, kind, bio } = value;
  const setCategory = (c: CategoryId) => onChange({ ...value, category: c });
  const setArea = (a: Area | null) => onChange({ ...value, area: a });
  const setKind = (k: string) => onChange({ ...value, kind: k });
  const setBio = (b: string) => onChange({ ...value, bio: b });
  const input = [styles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.surface }];
  const chip = (on: boolean) => [styles.chip, { backgroundColor: on ? t.ink : t.surface2 }];
  const chipText = (on: boolean) => [styles.chipText, { color: on ? t.app : t.ink }];

  return (
    <>
      {children}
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
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  label: { fontWeight: '600' },
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  input: { borderWidth: 1, borderRadius: radius.md, minHeight: 50, paddingHorizontal: space.md, fontSize: 16 },
  bio: { minHeight: 110, paddingTop: space.md, paddingBottom: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: touchTarget - 6, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600' },
});
