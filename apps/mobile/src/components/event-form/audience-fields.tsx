import { StyleSheet, Text, View } from 'react-native';
import { AGE_LIMITS, eventTagsSchema, MAX_TAGS, parseTags } from '@nikl/validation';
import { ChoiceChips, Field, Input } from '@/components/event-form/form-bits';
import { fontSize, space, useNiklTheme } from '@/theme';

const AGE_OPTIONS = [{ value: 'all', label: 'All ages' }, ...AGE_LIMITS.map((n) => ({ value: String(n), label: `${n}+`, a11y: `${n} and over` }))];

/** What's wrong with typed tags, in plain words, or null. Same rule as the website and the database. */
export function tagsProblem(text: string): string | null {
  const parsed = eventTagsSchema.safeParse(parseTags(text));
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? `Add up to ${MAX_TAGS} short tags.`);
}

/**
 * Who it's for and how people find it (D23): an age limit (people confirm their age when booking)
 * and up to 6 tags, typed with commas. Shared by the new and edit event screens.
 */
export function AudienceFields({
  ageLimit,
  onAgeLimit,
  tagsText,
  onTagsText,
  tagsError,
}: {
  ageLimit: number | null;
  onAgeLimit: (n: number | null) => void;
  tagsText: string;
  onTagsText: (v: string) => void;
  tagsError?: string;
}) {
  const t = useNiklTheme();
  const tags = parseTags(tagsText);
  return (
    <>
      <Field label="Age limit" hint="People confirm their age when they book. You may check ID at the entry.">
        <ChoiceChips label="Age limit" options={AGE_OPTIONS} value={ageLimit ? String(ageLimit) : 'all'} onChange={(v) => onAgeLimit(!v || v === 'all' ? null : Number(v))} />
      </Field>
      <Field label="Tags" optional hint={`Up to ${MAX_TAGS}, separated by commas. They help people find it in Explore.`} error={tagsError}>
        <Input
          value={tagsText}
          onChangeText={onTagsText}
          placeholder="rooftop, live music, beginners"
          autoCapitalize="none"
          maxLength={200}
          invalid={Boolean(tagsError)}
          accessibilityLabel="Tags, separated by commas. Optional"
        />
      </Field>
      {tags.length > 0 && (
        <View style={styles.tags} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {tags.map((tag) => (
            <Text key={tag} style={[styles.tag, { color: t.ink, backgroundColor: t.surface2 }]}>{`#${tag}`}</Text>
          ))}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: -space.xs },
  tag: { fontSize: fontSize.sm, fontWeight: '600', paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
});
