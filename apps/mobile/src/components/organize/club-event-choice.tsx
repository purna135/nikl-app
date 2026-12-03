import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatEventWhen } from '@nikl/utils';
import { PosterTile } from '@/components/event-card';
import type { ClubEventRow } from '@/lib/club-home';
import { fontSize, radius, space, touchTarget, useNiklTheme } from '@/theme';

/** Pick one of the club's published upcoming events (or none) for a post or story. */
export function ClubEventChoice({
  rows,
  selected,
  onSelect,
  loading,
  empty,
}: {
  rows: ClubEventRow[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  loading: boolean;
  empty: string;
}) {
  const t = useNiklTheme();
  if (loading) return <ActivityIndicator color={t.muted} accessibilityLabel="Loading your club’s events" />;
  const options: (ClubEventRow | null)[] = [null, ...rows];
  return (
    <View accessibilityRole="radiogroup" style={styles.choices}>
      {options.map((row) => {
        const id = row?.event.id ?? null;
        const on = selected === id;
        const when = row?.date ? formatEventWhen(row.date.starts_at) : null;
        return (
          <Pressable
            key={id ?? 'none'}
            onPress={() => onSelect(id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={row ? [row.event.title, when].filter(Boolean).join(', ') : 'No event'}
            style={({ pressed }) => [styles.choice, { borderColor: on ? t.accent : t.line, backgroundColor: pressed ? t.surface2 : t.surface }]}>
            {row ? (
              <PosterTile posterUrl={row.event.poster_url} category={row.event.category} emojiSize={18} recyclingKey={row.event.id} style={styles.thumb} />
            ) : (
              <View style={[styles.thumb, styles.noneThumb, { backgroundColor: t.surface2 }]}>
                <Text style={{ color: t.muted, fontSize: 18 }}>–</Text>
              </View>
            )}
            <View style={styles.text}>
              <Text style={[styles.title, { color: t.ink }]} numberOfLines={1}>
                {row ? row.event.title : 'No event'}
              </Text>
              {when ? (
                <Text style={[styles.sub, { color: t.muted }]} numberOfLines={1}>
                  {when}
                </Text>
              ) : null}
            </View>
            <View style={[styles.radio, { borderColor: on ? t.accent : t.line }]}>{on && <View style={[styles.radioDot, { backgroundColor: t.accent }]} />}</View>
          </Pressable>
        );
      })}
      {rows.length === 0 && <Text style={[styles.sub, { color: t.muted }]}>{empty}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { gap: space.sm },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touchTarget + 12, padding: space.sm, borderWidth: 1.5, borderRadius: radius.md },
  thumb: { width: 44, height: 44, borderRadius: radius.sm },
  noneThumb: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: fontSize.md, fontWeight: '600' },
  sub: { fontSize: fontSize.sm, lineHeight: 18 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});
